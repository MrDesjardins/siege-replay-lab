#!/usr/bin/env python3
"""Independent audit of the r6-dissect decompression and round segmentation.

This script does not trust ``r6d.exe -p``.  It reads the original ``.rec``
containers, parses the chunked-zstd framing directly, validates every declared
frame with the Python ``zstandard`` implementation, and compares the exact
concatenation of the frame payloads to the decompressed dump produced by
r6-dissect.

It answers three separate questions:

1. Decompression completeness.  Does the dump contain every decompressed byte
   of every zstd frame in the container?  (Byte equality, all six rounds.)
2. Container information loss.  What does the dump *not* contain?  (The
   uncompressed ``dissect`` header, per-frame descriptors and section-directory
   blocks.  Those are counted but not reconstructed.)
3. In-stream coverage.  Where is the 1 Hz clock region, which frame(s) hold it,
   and what repeated/reset/jumped clock labels occur?  Separately, rank compact
   scalar sequences and test whether any player handle can be joined directly.

Everything it writes goes under ``out/`` (Git-ignored) unless ``--out`` says
otherwise.  It never writes to the replay files.

Usage:
    python research/native_audit.py
    python research/native_audit.py --match out/Match-2026-12-01_19-28-07-25504 \
        --rec-dir "C:\\...\\MatchReplay"
    python research/native_audit.py --out out/native_audit.json --verbose

Requires: Python 3.10+, zstandard (``python -m pip install zstandard``).

Exit codes:
    0  every round reconstructed and compared successfully
    2  at least one round failed validation or byte equality
    3  the original .rec files could not be located
"""

from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import math
import os
import re
import struct
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Iterator

try:
    import zstandard as zstd
except ImportError:  # pragma: no cover - the message is the point
    zstd = None


ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
CHUNK_TAG = b"200VRPMC"          # 8-byte ASCII tag before each compressed frame
CLOCK_TAG = b"\x1f\x07\xef\xc9"    # 0x1f + key; u32 seconds follows a length byte
MS_TAG = b"\x22\x18\x37\x46\x6c"    # 0x22 + key; u32 milliseconds
PLAYER_ID_TAG = b"\x33\xd8\x3d\x4f\x23"  # 0x33 + key; 4-byte DissectID follows
ZERO4 = b"\x00\x00\x00\x00"

# These keys are known clocks/counters.  They are listed in candidates but
# labelled so they are not mistaken for positions.
KNOWN_CLOCK_KEYS = {
    "1f07efc9": "seconds clock (0x1f07efc9)",
    "1837466c": "millisecond tick clock (0x1837466c)",
    "400ac829": "integer countdown",
    "77ca96de": "integer countdown",
}

DEFAULT_REC_DIRS = [
    Path(r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"),
    Path(r"C:\Program Files\Ubisoft\Ubisoft Game Launcher\games\Tom Clancy's Rainbow Six Siege X\MatchReplay"),
]


# ---------------------------------------------------------------------------
# Small helpers


def u32(data: bytes, off: int) -> int:
    return struct.unpack_from("<I", data, off)[0]


def f32(payload: bytes, off: int = 0) -> float:
    return struct.unpack_from("<f", payload, off)[0]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def first_difference(a: bytes, b: bytes) -> int | None:
    n = min(len(a), len(b))
    for i in range(n):
        if a[i] != b[i]:
            return i
    if len(a) != len(b):
        return n
    return None


# ---------------------------------------------------------------------------
# Container parsing


def parse_chunked(rec: bytes) -> tuple[list[dict], dict]:
    """Return validated zstd frames and container accounting.

    A frame is accepted only when the ``200VRPMC`` tag is followed by
    ``dec_size``, ``comp_size`` and a zstd magic, and when independent zstd
    decompression produces exactly ``dec_size`` bytes after consuming exactly
    ``comp_size`` bytes.
    """
    if zstd is None:
        raise RuntimeError("zstandard is required; python -m pip install zstandard")
    dec = zstd.ZstdDecompressor()
    frames: list[dict] = []
    rejected: list[dict] = []

    tag = rec.find(CHUNK_TAG)
    while tag != -1:
        frame_start = tag + 16
        ok_shape = (
            frame_start + 4 <= len(rec)
            and rec[frame_start:frame_start + 4] == ZSTD_MAGIC
            and tag + 16 <= len(rec)
        )
        if not ok_shape:
            tag = rec.find(CHUNK_TAG, tag + 1)
            continue
        declared_decompressed, declared_compressed = struct.unpack_from("<II", rec, tag + 8)
        if declared_compressed == 0 or frame_start + declared_compressed > len(rec):
            rejected.append({"tag": tag, "reason": "declared size outside file"})
            tag = rec.find(CHUNK_TAG, tag + 1)
            continue

        view = memoryview(rec)
        try:
            obj = dec.decompressobj()
            payload = obj.decompress(view[frame_start:])
        except Exception as exc:  # noqa: BLE001 - report, do not abort the round
            rejected.append({"tag": tag, "reason": f"{type(exc).__name__}: {exc}"})
            tag = rec.find(CHUNK_TAG, tag + 1)
            continue
        consumed = len(rec) - frame_start - len(obj.unused_data)
        if not obj.eof or len(payload) != declared_decompressed or consumed != declared_compressed:
            rejected.append({
                "tag": tag,
                "reason": "declared/actual mismatch",
                "declared_decompressed": declared_decompressed,
                "actual_decompressed": len(payload),
                "declared_compressed": declared_compressed,
                "consumed_compressed": consumed,
                "eof": bool(obj.eof),
            })
            tag = rec.find(CHUNK_TAG, tag + 1)
            continue

        frames.append({
            "tag_offset": tag,
            "frame_offset": frame_start,
            "decompressed_size": len(payload),
            "compressed_size": consumed,
            "payload": payload,
        })
        tag = rec.find(CHUNK_TAG, frame_start + consumed)

    magic_positions = [m.start() for m in re.finditer(re.escape(ZSTD_MAGIC), rec)]
    framed_starts = {f["frame_offset"] for f in frames}
    unframed_magic = [p for p in magic_positions if p not in framed_starts]

    starts = [f["frame_offset"] for f in frames]
    gaps = []
    for i in range(1, len(frames)):
        prev_end = frames[i - 1]["frame_offset"] + frames[i - 1]["compressed_size"]
        gaps.append(frames[i]["tag_offset"] - prev_end)

    header_estimate = frames[0]["tag_offset"] - 4 if frames else None
    compressed_payload = sum(f["compressed_size"] for f in frames)
    decompressed_payload = sum(f["decompressed_size"] for f in frames)
    container_overhead = len(rec) - compressed_payload

    info = {
        "mode": "chunked-zstd",
        "bytes": len(rec),
        "frames": len(frames),
        "header_bytes_estimate": header_estimate,
        "first_tag_offset": frames[0]["tag_offset"] if frames else None,
        "compressed_payload_bytes": compressed_payload,
        "decompressed_payload_bytes": decompressed_payload,
        "container_overhead_bytes": container_overhead,
        "zstd_magic_occurrences": len(magic_positions),
        "unframed_zstd_magic_offsets": unframed_magic[:20],
        "rejected_frames": rejected,
        "inter_frame_gaps": {
            "count": len(gaps),
            "min": min(gaps) if gaps else 0,
            "max": max(gaps) if gaps else 0,
            "nonzero": sum(1 for g in gaps if g != 0),
        },
        "frame_gaps": gaps[:20],
    }
    return frames, info


def parse_whole_file_zstd(rec: bytes) -> tuple[list[dict], dict]:
    """Non-chunked replays: one zstd stream, then the dissect header."""
    dec = zstd.ZstdDecompressor()
    obj = dec.decompressobj()
    payload = obj.decompress(rec)
    consumed = len(rec) - len(obj.unused_data)
    return ([{
        "tag_offset": 0,
        "frame_offset": 0,
        "decompressed_size": len(payload),
        "compressed_size": consumed,
        "payload": payload,
    }], {
        "mode": "whole-file-zstd",
        "bytes": len(rec),
        "frames": 1,
        "compressed_payload_bytes": consumed,
        "decompressed_payload_bytes": len(payload),
        "container_overhead_bytes": len(rec) - consumed,
    })


# ---------------------------------------------------------------------------
# In-stream clocks and regions


def clock_rows(data: bytes) -> list[tuple[int, int]]:
    rows = []
    for m in re.finditer(re.escape(CLOCK_TAG), data):
        off = m.start()
        if off + 9 <= len(data) and data[off + 4] == 4:
            rows.append((off, u32(data, off + 5)))
    return rows


def ms_rows(data: bytes, a: int, b: int) -> list[tuple[int, int]]:
    rows = []
    for m in re.finditer(re.escape(MS_TAG), data[a:b]):
        off = a + m.start()
        if off + 10 <= b and data[off + 5] == 4:
            rows.append((off, u32(data, off + 6)))
    return rows


def dense_clock_run(rows: list[tuple[int, int]], gap_limit: int = 1 << 20) -> list[tuple[int, int]]:
    if not rows:
        return []
    runs: list[list[tuple[int, int]]] = [[rows[0]]]
    for row in rows[1:]:
        if row[0] - runs[-1][-1][0] < gap_limit:
            runs[-1].append(row)
        else:
            runs.append([row])
    return max(runs, key=lambda r: r[-1][0] - r[0][0])


def clock_coverage(rows: list[tuple[int, int]]) -> dict:
    vals = [v for _, v in rows]
    segments = []
    start = 0
    for i in range(1, len(vals)):
        if vals[i] != vals[i - 1] - 1:
            segments.append(vals[start:i])
            start = i
    segments.append(vals[start:])

    seg_info = []
    for seg in segments:
        missing = (seg[0] - seg[-1] + 1) - len(seg) if seg[0] >= seg[-1] else None
        seg_info.append({
            "first": seg[0],
            "last": seg[-1],
            "n": len(seg),
            "missing_within_bounds": missing,
            "descending": all(seg[i] - seg[i + 1] == 1 for i in range(len(seg) - 1)),
        })

    labels = Counter(vals)
    return {
        "n": len(vals),
        "first": vals[:6],
        "last": vals[-6:],
        "segments": seg_info,
        "repeated_labels": sorted((v, c) for v, c in labels.items() if c > 1),
        "repeated_label_count": sum(c - 1 for c in labels.values() if c > 1),
    }


def ms_coverage(rows: list[tuple[int, int]]) -> dict:
    """Millisecond clock: -1000 ms per second within a phase, one upward reset
    from the prep clock to the action clock.  Split segments so a phase reset is
    reported as a boundary, not as a missing sample."""
    vals = [v for _, v in rows]
    if not vals:
        return {"n": 0}
    deltas = [vals[i] - vals[i + 1] for i in range(len(vals) - 1)]
    segments: list[list[int]] = [[vals[0]]]
    for i, d in enumerate(deltas):
        # A large negative delta means the next value jumped *up* (phase reset).
        if d < -5000:
            segments.append([vals[i + 1]])
        else:
            segments[-1].append(vals[i + 1])
    seg_info = []
    for seg in segments:
        d = [seg[i] - seg[i + 1] for i in range(len(seg) - 1)]
        seg_info.append({
            "first": seg[0],
            "last": seg[-1],
            "n": len(seg),
            "nonincreasing": all(x >= 0 for x in d),
            "median_delta_ms": sorted(x for x in d if x != 0)[len([x for x in d if x != 0]) // 2]
            if any(x != 0 for x in d) else None,
        })
    within = [d for seg in segments for d in
              (seg[i] - seg[i + 1] for i in range(len(seg) - 1)) if d >= 0]
    return {
        "n": len(vals),
        "first": vals[:5],
        "last": vals[-5:],
        "final_zero": vals[-1] == 0,
        "segments": seg_info,
        "reset_count": len(segments) - 1,
        "nonincreasing_within_segments": all(s["nonincreasing"] for s in seg_info),
        "median_delta_ms": sorted(within)[len(within) // 2] if within else None,
        "min_delta_ms": min(within) if within else None,
        "max_delta_ms": max(within) if within else None,
    }


# ---------------------------------------------------------------------------
# Gameplay property stream


def iter_records(data: bytes, a: int, b: int) -> Iterator[tuple[str, bytes, bytes | None, bytes]]:
    """Yield ('global', key, None, payload) or ('object', handle, key, payload).

    The record layout is the one used by research/scan_positions.py: a 0x22
    global record is tag + 4-byte key + 1-byte length + payload; a 0x23 object
    record is tag + 4-byte handle + 4 zero bytes + 4-byte key + 1-byte length +
    payload.  It is a heuristic walk, not a schema decoder.
    """
    i = a
    while i < b - 6:
        if data[i] == 0x22:
            key = data[i + 1:i + 5]
            ln = data[i + 5]
            if ln <= 64 and i + 6 + ln <= b:
                yield ("global", b"", key, data[i + 6:i + 6 + ln])
                i += 6 + ln
                continue
        if data[i] == 0x23 and i + 14 <= b and data[i + 5:i + 9] == ZERO4:
            handle = data[i + 1:i + 5]
            key = data[i + 9:i + 13]
            ln = data[i + 13]
            if ln <= 64 and i + 14 + ln <= b:
                yield ("object", handle, key, data[i + 14:i + 14 + ln])
                i += 14 + ln
                continue
        i += 1


def parse_gameplay(data: bytes, a: int, b: int) -> dict:
    sequences: dict[tuple[str, bytes, bytes | None], list[bytes]] = defaultdict(list)
    lengths = Counter()
    key_counts: Counter = Counter()
    handle_counts: Counter = Counter()
    handle_keys: dict[bytes, Counter] = defaultdict(Counter)
    records = 0
    for scope, handle, key, payload in iter_records(data, a, b):
        records += 1
        lengths[len(payload)] += 1
        key_counts[key.hex()] += 1
        if scope == "object":
            handle_counts[handle] += 1
            handle_keys[handle][key.hex()] += 1
        sequences[(scope, handle or b"", key)].append(payload)
    return {
        "records": records,
        "payload_lengths": dict(lengths.most_common(16)),
        "top_global_keys": [
            {"key": k, "n": n, "label": KNOWN_CLOCK_KEYS.get(k)}
            for k, n in key_counts.most_common(10)
        ],
        "handles": len(handle_counts),
        "top_handles": [
            {
                "handle": h.hex(),
                "records": n,
                "keys": {k: c for k, c in handle_keys[h].most_common(5)},
            }
            for h, n in handle_counts.most_common(10)
        ],
        "sequences": sequences,
    }


def _smooth(values: list[float], min_n: int = 30, max_ratio: float = 0.02) -> dict | None:
    if len(values) < min_n:
        return None
    finite = [v for v in values if math.isfinite(v)]
    if len(finite) != len(values):
        return None
    rng = max(values) - min(values)
    if rng == 0 or len(set(values)) < 10:
        return None
    steps = [abs(values[i + 1] - values[i]) for i in range(len(values) - 1)]
    steps = sorted(steps)
    median = steps[len(steps) // 2]
    ratio = median / rng
    if ratio > max_ratio:
        return None
    increasing = sum(1 for i in range(len(values) - 1) if values[i + 1] > values[i])
    decreasing = sum(1 for i in range(len(values) - 1) if values[i + 1] < values[i])
    shape = "mixed"
    if increasing >= 0.9 * (len(values) - 1):
        shape = "increasing"
    elif decreasing >= 0.9 * (len(values) - 1):
        shape = "decreasing"
    return {
        "range": rng,
        "median_step": median,
        "median_step_ratio": ratio,
        "distinct": len(set(values)),
        "shape": shape,
        "unit_range": 0.9 <= rng <= 1.1,
    }


def _float_value(payload: bytes) -> float | None:
    if len(payload) != 4:
        return None
    v = f32(payload)
    if not math.isfinite(v):
        return None
    # Denormal / near-zero bit patterns are almost always integer payloads.
    if v == 0.0:
        return 0.0
    if abs(v) < 1e-6 or abs(v) > 1e5:
        return None
    return v


def rank_candidates(sequences: dict, top: int = 10) -> dict:
    floats = []
    short_floats = []
    ints = []
    q15 = []
    for (scope, handle, key), payloads in sequences.items():
        p4 = [p for p in payloads if len(p) == 4]
        if len(p4) < 15:
            continue
        key_hex = key.hex()
        fvals = [_float_value(p) for p in p4]
        if all(v is not None for v in fvals):
            score = _smooth(fvals)
            if score:
                floats.append({
                    "scope": scope,
                    "handle": handle.hex() or None,
                    "key": key_hex,
                    "kind": "f32",
                    "label": KNOWN_CLOCK_KEYS.get(key_hex),
                    "n": len(fvals),
                    "sample": [round(v, 6) for v in fvals[:8]],
                    **score,
                })
            elif len(fvals) < 30:
                short = _smooth(fvals, min_n=15, max_ratio=0.05)
                if short:
                    short_floats.append({
                        "scope": scope,
                        "handle": handle.hex() or None,
                        "key": key_hex,
                        "kind": "f32-short",
                        "label": KNOWN_CLOCK_KEYS.get(key_hex),
                        "n": len(fvals),
                        "sample": [round(v, 6) for v in fvals[:8]],
                        **short,
                    })
            continue

        ivals = [struct.unpack("<i", p)[0] for p in p4]
        score = _smooth([float(v) for v in ivals])
        if score:
            ints.append({
                "scope": scope,
                "handle": handle.hex() or None,
                "key": key_hex,
                "kind": "i32",
                "label": KNOWN_CLOCK_KEYS.get(key_hex),
                "n": len(ivals),
                "sample": ivals[:8],
                **score,
            })

        lo = [struct.unpack("<h", p[:2])[0] for p in p4]
        hi = [struct.unpack("<h", p[2:])[0] for p in p4]
        for comp, vals in (("lo", lo), ("hi", hi)):
            near_q15 = sum(1 for v in vals if 15000 <= abs(v) <= 16800) / len(vals)
            sc = _smooth([float(v) for v in vals], min_n=15, max_ratio=0.05)
            if near_q15 >= 0.8 and sc:
                q15.append({
                    "scope": scope,
                    "handle": handle.hex() or None,
                    "key": key_hex,
                    "kind": f"i16-{comp}-q15",
                    "n": len(vals),
                    "near_q15_fraction": round(near_q15, 3),
                    "sample": vals[:8],
                    **sc,
                })

    def keyfn(item):
        return (item["median_step_ratio"], -item["n"])

    return {
        "note": (
            "Heuristic rankings only; a smooth sequence is not a verified position. "
            "unit_range=True is usually a normalized timer/animation, not a world coordinate."
        ),
        "global_keys_are_not_handle_joined": True,
        "f32_candidates": sorted(floats, key=keyfn)[:top],
        "f32_short_candidates": sorted(short_floats, key=keyfn)[:top],
        "i32_candidates": sorted(ints, key=keyfn)[:top],
        "q15_candidates": sorted(q15, key=keyfn)[:top],
    }


# ---------------------------------------------------------------------------
# Player/handle join evidence


def player_dissect_ids(data: bytes, end: int, limit: int = 10) -> list[str]:
    ids = []
    for m in re.finditer(re.escape(PLAYER_ID_TAG), data[:end]):
        if m.end() + 4 <= end:
            ids.append(data[m.end():m.end() + 4].hex())
        if len(ids) >= limit:
            break
    return ids


def handle_join(data: bytes, gstart: int, gend: int, gameplay: dict) -> dict:
    ids = player_dissect_ids(data, gstart)
    all_handles = {handle for (scope, handle, _key) in gameplay["sequences"] if scope == "object"}
    direct = sorted(set(ids) & {h.hex() for h in all_handles})
    records_by_handle: Counter = Counter()
    keys_by_handle: dict[str, Counter] = defaultdict(Counter)
    for (scope, handle, key), payloads in gameplay["sequences"].items():
        if scope != "object":
            continue
        records_by_handle[handle.hex()] += len(payloads)
        keys_by_handle[handle.hex()][key.hex()] += len(payloads)
    occurrences = {}
    as_object = {}
    matching = {}
    for pid in ids:
        raw = bytes.fromhex(pid)
        occurrences[pid] = data.count(raw, gstart, gend)
        as_object[pid] = data.count(b"\x23" + raw + ZERO4, gstart, gend)
        if pid in direct:
            matching[pid] = {
                "0x23_records": records_by_handle.get(pid, 0),
                "keys": dict(keys_by_handle.get(pid, Counter())),
            }
    clock_handle = max(
        (h for h in gameplay["top_handles"]),
        key=lambda h: h["records"],
        default=None,
    )
    max_records = max((m["0x23_records"] for m in matching.values()), default=0)
    if not direct:
        conclusion = (
            "No direct player-handle equality in this sample; this is negative "
            "evidence only, not a claim that a join is impossible."
        )
    elif max_records <= 2:
        conclusion = (
            "Direct equality exists only as isolated 0x23-prefixed ID/metadata "
            "occurrences (<=2 records). No repeated update series, so this is not "
            "a usable player track; confirm on a control capture."
        )
    else:
        conclusion = (
            "A player DissectID appears as a repeated gameplay handle; inspect the "
            "keys and verify against a control before treating it as that player's track."
        )
    return {
        "player_dissect_ids": ids,
        "gameplay_handles": len(all_handles),
        "direct_handle_matches": direct,
        "matching_handles": matching,
        "player_id_bytes_in_gameplay": occurrences,
        "player_as_0x23_handle": as_object,
        "clock_handle": clock_handle,
        "conclusion": conclusion,
    }


# ---------------------------------------------------------------------------
# Per-round audit


def audit_round(rec_path: Path | None, dump_path: Path, round_index: int, verbose: bool) -> dict:
    dump = dump_path.read_bytes()
    result: dict = {
        "round": round_index,
        "rec": str(rec_path) if rec_path else None,
        "dump": str(dump_path),
        "dump_bytes": len(dump),
        "dump_sha256": sha256(dump),
    }

    if rec_path is None or not rec_path.exists():
        result["error"] = "original .rec not found; cannot audit decompression"
        result["regions"] = audit_regions(dump)
        return result

    rec = rec_path.read_bytes()
    result["rec_bytes"] = len(rec)
    result["rec_sha256"] = sha256(rec)

    if rec[:7] == b"dissect":
        frames, info = parse_chunked(rec)
    elif rec[:4] == ZSTD_MAGIC:
        frames, info = parse_whole_file_zstd(rec)
        # Whole-file zstd includes the dissect header in the payload; r6-dissect
        # strips it before parsing.  We report the raw payload, not equality.
    else:
        result["error"] = "unrecognised container magic"
        result["regions"] = audit_regions(dump)
        return result

    reconstructed = b"".join(f["payload"] for f in frames)
    diff = first_difference(reconstructed, dump)
    result["container"] = {k: v for k, v in info.items() if k != "payload"}
    result["reconstructed_bytes"] = len(reconstructed)
    result["reconstructed_sha256"] = sha256(reconstructed)
    result["dump_equals_reconstructed"] = diff is None
    result["first_difference_offset"] = diff
    result["frames_verified"] = len(frames)
    result["frame_checks"] = {
        "declared_equals_actual": all(
            f["decompressed_size"] == len(f["payload"]) for f in frames
        ),
        "all_zstd_magic_framed": not info.get("unframed_zstd_magic_offsets"),
        "rejected_frames": len(info.get("rejected_frames", [])),
    }

    result["regions"] = audit_regions(dump)
    result["gameplay"] = audit_gameplay(dump, result["regions"], frames)

    if verbose:
        c = result["container"]
        print(
            f"  R{round_index:02d} rec={len(rec):,} dump={len(dump):,} "
            f"frames={c.get('frames')} overhead={c.get('container_overhead_bytes'):,} "
            f"equal={result['dump_equals_reconstructed']}"
        )
    return result


def audit_regions(dump: bytes) -> dict:
    rows = clock_rows(dump)
    dense = dense_clock_run(rows)
    if not dense:
        return {"clock_rows": 0, "dense": None}
    gstart, gend = dense[0][0], dense[-1][0]
    header_rows = [r for r in rows if r[0] < gstart]
    return {
        "clock_rows": len(rows),
        "header_clock_rows": header_rows[:5],
        "gameplay_clock_rows": len(dense),
        "gameplay_start": gstart,
        "gameplay_end": gend,
        "gameplay_bytes": gend - gstart,
        "baseline_bytes": gstart,
        "tail_bytes": len(dump) - gend,
        "clock_coverage": clock_coverage(dense),
        "ms_clock": ms_coverage(ms_rows(dump, gstart, gend)),
    }


def audit_gameplay(dump: bytes, regions: dict, frames: list[dict]) -> dict:
    gstart = regions.get("gameplay_start")
    gend = regions.get("gameplay_end")
    if gstart is None or gend is None:
        return {"error": "no gameplay clock region"}

    # Which frame(s) contain the dense clock run?
    starts = []
    cum = 0
    for i, f in enumerate(frames):
        starts.append(cum)
        cum += f["decompressed_size"]
    span = []
    for label, target in (("start", gstart), ("end", gend)):
        idx = bisect.bisect_right(starts, target) - 1
        span.append({
            "edge": label,
            "frame": idx,
            "frame_start": starts[idx],
            "frame_end": starts[idx] + frames[idx]["decompressed_size"] if idx < len(frames) else None,
        })

    gameplay = parse_gameplay(dump, gstart, gend)
    join = handle_join(dump, gstart, gend, gameplay)
    candidates = rank_candidates(gameplay.pop("sequences"))

    # Clock tag counts per frame; a compact segmentation witness.
    clock_per_frame = []
    for i, f in enumerate(frames):
        c = len(re.findall(re.escape(CLOCK_TAG), f["payload"]))
        m = len(re.findall(re.escape(MS_TAG), f["payload"]))
        if c or m:
            clock_per_frame.append({"frame": i, "clock_tags": c, "ms_tags": m})

    return {
        "region_frames": span,
        "frames_with_clock_tags": clock_per_frame,
        "records": gameplay["records"],
        "payload_lengths": gameplay["payload_lengths"],
        "top_global_keys": gameplay["top_global_keys"],
        "handles": gameplay["handles"],
        "top_handles": gameplay["top_handles"],
        "handle_join": join,
        "candidates": candidates,
    }


# ---------------------------------------------------------------------------
# Main


def find_rec(rec_dir: Path | None, match_name: str, round_index: int) -> Path | None:
    if rec_dir is None:
        return None
    pattern = f"{match_name}-R{round_index:02d}.rec"
    candidates = [rec_dir / pattern, rec_dir / match_name / pattern]
    for c in candidates:
        if c.exists():
            return c
    hits = list(rec_dir.glob(f"*R{round_index:02d}.rec"))
    return hits[0] if len(hits) == 1 else None


def resolve_rec_dir(cli: Path | None, match_dir: Path) -> Path | None:
    candidates = []
    if cli:
        candidates.append(cli)
    candidates.append(match_dir)
    env = os.environ.get("R6_REPLAY_DIR")
    if env:
        candidates.append(Path(env))
    candidates.extend(DEFAULT_REC_DIRS)
    for c in candidates:
        if not c or not c.exists():
            continue
        if list(c.glob("*.rec")) or (c / match_dir.name).exists():
            return c
    return None


def main() -> int:
    repo = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--match", type=Path, default=repo / "out" / "Match-2026-12-01_19-28-07-25504")
    ap.add_argument("--rec-dir", type=Path, default=None)
    ap.add_argument("--out", type=Path, default=repo / "out" / "native_audit.json")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    if zstd is None:
        print("zstandard is required: python -m pip install zstandard", file=sys.stderr)
        return 3

    match_dir: Path = args.match
    match_json = match_dir / "match.json"
    if not match_json.exists():
        print(f"match.json not found: {match_json}", file=sys.stderr)
        return 3
    match = json.loads(match_json.read_text(encoding="utf-8"))
    raw_dir = match_dir / "raw"
    if not raw_dir.exists():
        print(f"decompressed raw/ not found: {raw_dir}", file=sys.stderr)
        return 3

    rec_dir = resolve_rec_dir(args.rec_dir, match_dir)
    if rec_dir is None:
        print(
            "Original .rec files not found. Use --rec-dir or set R6_REPLAY_DIR.",
            file=sys.stderr,
        )

    result = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "match": match_dir.name,
        "rec_dir": str(rec_dir) if rec_dir else None,
        "zstandard": zstd.__version__,
        "rounds": [],
    }

    for i, round_meta in enumerate(match["rounds"], start=1):
        dump_path = raw_dir / f"{match_dir.name}-R{i:02d}.bin"
        if not dump_path.exists():
            print(f"R{i:02d}: dump missing {dump_path}", file=sys.stderr)
            continue
        rec_path = find_rec(rec_dir, match_dir.name, i) if rec_dir else None
        if rec_path is None:
            print(f"R{i:02d}: original .rec not found", file=sys.stderr)
        result["rounds"].append(audit_round(rec_path, dump_path, i, args.verbose))

    rounds = result["rounds"]
    audited = [r for r in rounds if "container" in r]
    result["summary"] = {
        "rounds": len(rounds),
        "rounds_decompressed": len(audited),
        "all_dumps_equal_reconstruction": bool(audited) and all(
            r.get("dump_equals_reconstructed") for r in audited
        ),
        "total_rec_bytes": sum(r.get("rec_bytes", 0) for r in rounds),
        "total_dump_bytes": sum(r.get("dump_bytes", 0) for r in rounds),
        "total_frames": sum(r.get("frames_verified", 0) for r in rounds),
        "total_container_overhead_bytes": sum(
            r.get("container", {}).get("container_overhead_bytes", 0) for r in rounds
        ),
        "unframed_zstd_magic_total": sum(
            len(r.get("container", {}).get("unframed_zstd_magic_offsets", [])) for r in rounds
        ),
        "gameplay_clock_records": [
            r.get("regions", {}).get("gameplay_clock_rows") for r in rounds
        ],
        "direct_handle_matches": [
            r.get("gameplay", {}).get("handle_join", {}).get("direct_handle_matches")
            for r in rounds
        ],
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    print(f"\n{'round':<6}{'rec':>11}{'dump':>11}{'frames':>7}{'overhead':>11}"
          f"{'dump==concat':>14}{'clocks':>8}{'gstart':>11}  join")
    for r in rounds:
        c = r.get("container", {})
        print(
            f"R{r['round']:02d}   {r.get('rec_bytes', 0):>11,}{r.get('dump_bytes', 0):>11,}"
            f"{c.get('frames', 0):>7}{c.get('container_overhead_bytes', 0):>11,}"
            f"{str(r.get('dump_equals_reconstructed')):>14}"
            f"{r.get('regions', {}).get('gameplay_clock_rows', 0):>8}"
            f"{r.get('regions', {}).get('gameplay_start', 0):>11}"
            f"  {r.get('gameplay', {}).get('handle_join', {}).get('direct_handle_matches')}"
        )

    s = result["summary"]
    print(
        f"\nframes={s['total_frames']}  dump==concat for all={s['all_dumps_equal_reconstruction']}  "
        f"unframed_zstd_magic={s['unframed_zstd_magic_total']}"
    )
    print(f"wrote {args.out}")

    ok = all(
        r.get("dump_equals_reconstructed") and r.get("frames_verified")
        for r in audited
    ) and len(audited) == len(rounds)
    return 0 if ok else 2


if __name__ == "__main__":
    raise SystemExit(main())
