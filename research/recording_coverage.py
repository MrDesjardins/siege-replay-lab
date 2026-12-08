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


def audit(root):
    totals = Counter()
    types = Counter()
    type_bytes = Counter()
    for folder in sorted(root.iterdir()):
        if not folder.is_dir():
            continue
        rounds = sorted(path for path in folder.iterdir() if path.suffix.lower() == ".rec" and path.is_file())
        if not rounds:
            continue
        totals["matches"] += 1
        for path in rounds:
            try:
                totals.update(audit_round(path, types, type_bytes))
            except extract.NativeDependencyError:
                raise
            except (OSError, ValueError, struct.error) as exc:
                raise ValueError(f"Could not audit round file {totals['rounds'] + 1} ({type(exc).__name__})") from exc
    if not totals["rounds"]:
        raise ValueError("No .rec files found in immediate match subfolders")
    validate(totals)
    if sum(types.values()) != totals["candidates"]:
        raise ValueError("Candidate type counts do not reconcile")
    if sum(type_bytes.values()) != totals["candidate_bytes"] + totals["overlap_bytes"]:
        raise ValueError("Candidate type byte totals do not reconcile")
    return totals, types, type_bytes


def share(value, total):
    return f"{value / total:.2%}" if total else "n/a"


def report(totals, types, type_bytes):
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
    except (OSError, ValueError, extract.NativeDependencyError) as exc:
        parser.error(str(exc))
    if args.json:
        totals, types, type_bytes = result
        print(json.dumps({"totals": totals, "recordFamilies": {kind: {"count": count, "envelopeBytesBeforeOverlapRemoval": type_bytes[kind]}
                          for kind, count in types.items()}, "limitations": LIMITS}, sort_keys=True))
    else:
        report(*result)


if __name__ == "__main__":
    main()
