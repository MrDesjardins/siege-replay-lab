"""Measure structural byte coverage of a saved Rainbow Six Siege replay library."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import struct

if __package__:
    from .native import extract
else:
    from native import extract


SNAPSHOT_HEADER_BYTES = 14
SNAPSHOT_SIZE_BASE = 12
RECORD_HEADER = struct.Struct("<III")
RECORD_MAGIC = re.compile(re.escape(extract.REC_MAGIC))
HEADER_SIGNATURE = b"dissect\0"
HEADER_FIELD_COUNT_OFFSET = 35  # observed on build 10050079 and 10079330
HEADER_MAX_FIELDS = 4096
HEADER_MAX_TOKEN = 65536
HEADER_MAX_BYTES = 1 << 20

LIMITS = (
    "Original .rec sizes and native load_stream output sizes describe different byte spaces. "
    "The loader can silently skip zstd chunks; this audit does not verify container or "
    "decompression completeness. Percentages use decompressed bytes or snapshot payload "
    "bytes, as labeled. Snapshot and record detection are heuristic; candidate envelopes "
    "are not semantically decoded bytes. Uncovered bytes can still contain data used by "
    "other parsers or by the native clock/feed decoder. No caches are used."
)


def count_records(stream, start, end, types, type_bytes):
    """Apply extract.scan_records envelope checks and count each covered byte once."""
    covered = claimed = count = 0
    covered_end = start
    for match in RECORD_MAGIC.finditer(stream, start, end):
        magic = match.start()
        header = magic - RECORD_HEADER.size
        if header < start:
            continue
        _handle, zero, size = RECORD_HEADER.unpack_from(stream, header)
        record_end = magic + size
        if zero != 0 or size < 18 or record_end > end:
            continue

        count += 1
        code = stream[match.end():match.end() + 2].hex()
        types[code] += 1
        type_bytes[code] += record_end - header
        claimed += record_end - header
        # Starts come in order, but nested candidates can end before covered_end.
        if record_end > covered_end:
            covered += record_end - max(header, covered_end)
            covered_end = record_end
    return count, covered, claimed - covered


def validate(totals):
    if (totals["stream"] != sum(totals[key] for key in ("prefix", "snapshots", "tail", "unframed"))
            or totals["snapshots"] != totals["snapshot_headers"] + totals["payload"]
            or totals["payload"] != totals["candidate_bytes"] + totals["uncovered_payload"]
            or any(value < 0 for value in totals.values())):
        raise ValueError("Byte totals do not reconcile")


def audit_round(path, types, type_bytes):
    totals = Counter(rounds=1, original=path.stat().st_size)
    stream = extract.load_stream(path)
    totals["stream"] = len(stream)
    totals["empty_streams"] = int(not stream)
    frames = extract.find_frames(stream)
    if not frames:
        totals["rounds_without_chain"] = 1
        totals["unframed"] = len(stream)
        validate(totals)
        return totals

    totals["prefix"] = end = frames[0][0]
    totals["frames"] = len(frames)
    for offset, _tick, size in frames:
        payload_start = offset + SNAPSHOT_HEADER_BYTES
        frame_end = offset + SNAPSHOT_SIZE_BASE + size
        if offset != end or not 0 <= offset < payload_start <= frame_end <= len(stream):
            raise ValueError("Snapshot chain has invalid boundaries")

        count, covered, overlap = count_records(stream, payload_start, frame_end, types, type_bytes)
        totals["candidates"] += count
        totals["candidate_bytes"] += covered
        totals["overlap_bytes"] += overlap
        totals["snapshots"] += frame_end - offset
        totals["snapshot_headers"] += SNAPSHOT_HEADER_BYTES
        totals["payload"] += frame_end - payload_start
        totals["uncovered_payload"] += frame_end - payload_start - covered
        end = frame_end

    totals["tail"] = len(stream) - end
    validate(totals)
    return totals


def build_label(value):
    """Canonical build number as text (``"017"`` becomes ``"17"``), else ``unknown``."""
    if isinstance(value, bool) or (isinstance(value, int) and not 0 <= value < 10 ** 18):
        return "unknown"
    text = str(value).strip() if isinstance(value, (int, str)) else ""
    if not (text.isascii() and text.isdigit() and len(text) <= 18):
        return "unknown"
    return str(int(text))


def read_build(path):
    """Return the single numeric ``code`` field in the replay header, else None.

    This reads only the uncompressed dissect header, not r6d metadata. A bad
    header, missing field, duplicate field or non-numeric value is unknown.
    """
    try:
        with open(path, "rb") as replay:
            def take(length):
                if replay.tell() + length > HEADER_MAX_BYTES:
                    raise ValueError("header too large")
                value = replay.read(length)
                if len(value) != length:
                    raise ValueError("truncated header")
                return value

            def number(fmt):
                return struct.unpack(fmt, take(struct.calcsize(fmt)))[0]

            def token():
                length = number("<Q")
                if length > HEADER_MAX_TOKEN:
                    raise ValueError("header token too large")
                return take(length).decode("utf-8")

            if take(len(HEADER_SIGNATURE)) != HEADER_SIGNATURE:
                raise ValueError("bad header signature")
            replay.seek(HEADER_FIELD_COUNT_OFFSET)
            count = number("<Q")
            if count > HEADER_MAX_FIELDS:
                raise ValueError("too many header fields")
            codes = [value for key, value in ((token(), token()) for _ in range(count)) if key == "code"]
    except (OSError, ValueError, struct.error, UnicodeDecodeError):
        return None
    label = build_label(codes[0]) if len(codes) == 1 else "unknown"
    return None if label == "unknown" else label


def audit(root):
    totals = Counter()
    types = Counter()
    type_bytes = Counter()
    by_build = {}
    for folder in sorted(root.iterdir()):
        if not folder.is_dir():
            continue
        rounds = sorted(path for path in folder.iterdir() if path.suffix.lower() == ".rec" and path.is_file())
        if not rounds:
            continue
        folder_builds = set()
        for path in rounds:
            build = read_build(path) or "unknown"
            folder_builds.add(build)
            entry = by_build.setdefault(build, {
                "totals": Counter(), "types": Counter(), "type_bytes": Counter(),
            })
            round_types, round_type_bytes = Counter(), Counter()
            try:
                round_totals = audit_round(path, round_types, round_type_bytes)
            except extract.NativeDependencyError:
                raise
            except (OSError, ValueError, struct.error) as exc:
                raise ValueError(f"Could not audit round file {totals['rounds'] + 1} ({type(exc).__name__})") from exc
            totals.update(round_totals)
            types.update(round_types)
            type_bytes.update(round_type_bytes)
            entry["totals"].update(round_totals)
            entry["types"].update(round_types)
            entry["type_bytes"].update(round_type_bytes)
        totals["matches"] += 1
        for build in folder_builds:
            by_build[build]["totals"]["matches"] += 1
    if not totals["rounds"]:
        raise ValueError("No .rec files found in immediate match subfolders")
    for label, entry in [("overall", {"totals": totals, "types": types, "type_bytes": type_bytes}),
                         *by_build.items()]:
        build_totals = entry["totals"]
        validate(build_totals)
        if sum(entry["types"].values()) != build_totals["candidates"]:
            raise ValueError(f"Candidate type counts do not reconcile for {label}")
        if sum(entry["type_bytes"].values()) != build_totals["candidate_bytes"] + build_totals["overlap_bytes"]:
            raise ValueError(f"Candidate type byte totals do not reconcile for {label}")
    for key, value in totals.items():
        if key == "matches":
            continue
        if sum(entry["totals"].get(key, 0) for entry in by_build.values()) != value:
            raise ValueError(f"Per-build totals do not reconcile for {key}")
    return totals, types, type_bytes, by_build


def share(value, total):
    return f"{value / total:.2%}" if total else "n/a"


def families(types, type_bytes):
    return {kind: {"count": count, "envelopeBytesBeforeOverlapRemoval": type_bytes[kind]}
            for kind, count in types.items()}


def print_totals(totals, types, type_bytes):
    print(f"Matches: {totals['matches']:,}; round files: {totals['rounds']:,}; "
          f"without a snapshot chain: {totals['rounds_without_chain']:,} "
          f"(including {totals['empty_streams']:,} empty decompressed streams)")
    print(f"Original .rec bytes: {totals['original']:,}")
    print(f"Decompressed stream bytes: {totals['stream']:,}")
    for key, label in (
        ("prefix", "Before the snapshot chain"),
        ("snapshots", f"Snapshot chain ({totals['frames']:,} frames)"),
        ("snapshot_headers", "  Snapshot headers"),
        ("payload", "  Snapshot payload"),
        ("candidate_bytes", "    Candidate record envelopes (union)"),
        ("uncovered_payload", "    Snapshot payload outside candidate envelopes"),
        ("tail", "After the snapshot chain"),
        ("unframed", "In rounds without a snapshot chain"),
    ):
        value = totals[key]
        detail = f"{share(value, totals['stream'])} of stream"
        if key in {"candidate_bytes", "uncovered_payload"}:
            detail += f"; {share(value, totals['payload'])} of snapshot payload"
        print(f"  {label}: {value:,} bytes ({detail})")
    print(f"Candidate envelopes: {totals['candidates']:,}; "
          f"overlapping bytes excluded from summed spans: {totals['overlap_bytes']:,}")
    if types:
        top = sorted(types.items(), key=lambda item: (-item[1], item[0]))[:10]
        print(f"Top candidate type codes by count ({len(types):,} distinct): "
              + ", ".join(f"{code}={count:,}" for code, count in top))
        top_bytes = sorted(type_bytes.items(), key=lambda item: (-item[1], item[0]))[:10]
        claimed = sum(type_bytes.values())
        print("Top candidate type codes by summed envelope bytes (before overlap removal): "
              + ", ".join(f"{code}={size:,} ({share(size, claimed)})" for code, size in top_bytes))


def report(totals, types, type_bytes, by_build):
    print_totals(totals, types, type_bytes)
    for build in sorted(by_build, key=lambda item: (item == "unknown", item)):
        entry = by_build[build]
        print(f"\nBuild {build}:")
        print_totals(entry["totals"], entry["types"], entry["type_bytes"])
    print(f"\n{LIMITS}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, epilog=LIMITS)
    parser.add_argument("replay_root", type=Path, help="directory containing match subfolders with .rec files")
    parser.add_argument("--json", action="store_true", help="Print reconciled byte and record-family totals without replay names")
    args = parser.parse_args()
    if not args.replay_root.is_dir():
        parser.error("Replay root must be a directory")
    try:
        result = audit(args.replay_root)
    except OSError as exc:
        parser.error(f"could not read the replay folder ({type(exc).__name__})")
    except (ValueError, extract.NativeDependencyError) as exc:
        parser.error(str(exc))
    if args.json:
        totals, types, type_bytes, by_build = result
        print(json.dumps({
            "totals": totals,
            "recordFamilies": families(types, type_bytes),
            "builds": {
                build: {"totals": entry["totals"],
                        "recordFamilies": families(entry["types"], entry["type_bytes"])}
                for build, entry in by_build.items()
            },
            "limitations": LIMITS,
        }, sort_keys=True))
    else:
        report(*result)


if __name__ == "__main__":
    main()
