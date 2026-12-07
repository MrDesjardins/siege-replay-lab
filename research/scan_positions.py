#!/usr/bin/env python3
"""Scan decompressed Siege (Y11S4) rounds for candidate operator-position records.

This is evidence collection, not a position decoder. It:
  * splits each decompressed round into three regions using the in-game clock
    field (0x1f07efc9, uint32 seconds):
        baseline  - before the first *real* clock update (initial state dump)
        gameplay  - every clock update; the 1 Hz time-indexed stream
        tail      - after the last clock update (end-of-round / summary data)
  * builds the actor table from match.json (u64 Ubisoft ID) and from the ten
    0x33d83d4f23 records (4-byte in-replay "DissectID") in the baseline
  * counts the candidate byte patterns below, per round, per actor, per region:
        P1  <3 * float32> <1.0f> <u64 player id>     (probe.py tail vector)
        P2  <3 * float32> <1.0f>
        P3  <3 * float32> <u64 player id>
        ID8 raw u64 player id
        ID4 raw u32 DissectID
  * validates the clock stream (prep 44..0, action 179..0) as a control that the
    regions are real and ordered.

Every result is written to research/scan_output.json and a compact table is
printed. Read docs/research/FINDINGS.md for interpretation; do not treat a count as a
verified trajectory.

Usage:
    python research/scan_positions.py
    python research/scan_positions.py --match out/Match-... --out research/scan_output.json
"""

from __future__ import annotations

import argparse
import json
import math
import re
import struct
from collections import Counter, defaultdict
from pathlib import Path

CLOCK_TAG = bytes.fromhex("1f07efc9")      # 0x1f + 3-byte key; value: len(4) + uint32le
MS_TAG = bytes.fromhex("221837466c")       # 0x22 + key 1837466c; value: len(4) + uint32le (ms)
SCALE = struct.pack("<f", 1.0)             # 00 00 80 3f
PLAYER_ID_TAG = bytes.fromhex("33d83d4f23")  # type + key; next 4 bytes = DissectID

# Region selectors used only to label results.
BASE, GAME, TAIL = "baseline", "gameplay", "tail"


def f32(data: bytes, off: int) -> float:
    return struct.unpack_from("<f", data, off)[0]


def u64(data: bytes, off: int) -> int:
    return struct.unpack_from("<Q", data, off)[0]


def plausible_pos(vals) -> bool:
    """Generous map-coordinate filter: finite, bounded, not all zero."""
    return (
        all(math.isfinite(v) and abs(v) <= 1000.0 for v in vals)
        and any(abs(v) > 0.001 for v in vals)
    )


def find_clock(data: bytes):
    """Return [(offset, seconds)] for 1f07efc9 records with a 4-byte payload."""
    out = []
    for m in re.finditer(re.escape(CLOCK_TAG), data):
        o = m.start()
        if o + 9 > len(data) or data[o + 4] != 4:
            continue
        out.append((o, struct.unpack_from("<I", data, o + 5)[0]))
    return out


def regions(clock_rows):
    """Use the first and last real clock update. The first hit is often the
    match/header clock (seconds=0) far before the gameplay stream."""
    rows = clock_rows
    if len(rows) < 3:
        return None
    # The real gameplay stream is the dense run. A large gap separates it from
    # any header clock. Find the first index whose gap to the next is < 1 MiB.
    gstart = next(
        (rows[i][0] for i in range(len(rows) - 1) if rows[i + 1][0] - rows[i][0] < 1 << 20),
        rows[0][0],
    )
    gend = rows[-1][0]
    return gstart, gend


def actor_table(match_round):
    """u64 id from match.json; DissectID is filled from the 0x33d83d4f23 records."""
    players = match_round["players"]
    by_id = {}
    for i, p in enumerate(players):
        by_id[i] = {
            "username": p["username"],
            "id_u64": p["id"],
            "operator": p.get("operator", {}).get("name"),
            "teamIndex": p.get("teamIndex"),
            "profileID": p.get("profileID"),
            "dissect_id": None,
        }
    return by_id


def map_dissect_ids(data, actors, gstart):
    """The baseline contains exactly one id record per player, in roster order."""
    hits = []
    for m in re.finditer(re.escape(PLAYER_ID_TAG), data[:gstart]):
        o = m.end()
        if o + 4 <= gstart:
            hits.append((m.start(), data[o:o + 4]))
    # Keep the first ten (the player header block); later hits are noise.
    hits = hits[:10]
    for idx, (_, raw) in enumerate(hits):
        if idx in actors:
            actors[idx]["dissect_id"] = raw.hex()
    return actors, hits


def scan_region(data, a, b, actors, ids_by_actor):
    """Count candidate patterns inside [a, b). Returns per-actor and aggregate."""
    res = {"range": [a, b], "bytes": b - a, "aggregate": {}, "actors": {}}
    # aggregate: any 3-float triple followed by 1.0f
    vec_scale = 0
    examples = []
    for m in re.finditer(re.escape(SCALE), data[a:b]):
        o = a + m.start() - 12
        if o < a:
            continue
        vals = (f32(data, o), f32(data, o + 4), f32(data, o + 8))
        if plausible_pos(vals):
            vec_scale += 1
            if len(examples) < 5:
                examples.append([o, [round(v, 3) for v in vals]])
    res["aggregate"] = {"vec_scale": vec_scale, "vec_scale_examples": examples}

    per = {}
    for name, rid in ids_by_actor.items():
        raw = struct.pack("<Q", rid)
        p = {
            "id8": 0,
            "P1_scale_id": [],
            "P3_vec_id": [],
        }
        for m in re.finditer(re.escape(raw), data[a:b]):
            o = a + m.start()
            p["id8"] += 1
            pre = o - 12
            if pre >= a:
                vals = (f32(data, pre), f32(data, pre + 4), f32(data, pre + 8))
                if plausible_pos(vals):
                    scale = data[o - 4:o]
                    entry = [pre, [round(v, 3) for v in vals]]
                    if scale == SCALE:
                        p["P1_scale_id"].append(entry)
                    p["P3_vec_id"].append(entry)
        if p["id8"] or p["P1_scale_id"]:
            per[name] = p
    res["actors"] = per

    d = actors
    res["aggregate"]["dissect_ids"] = {
        a_["username"]: len(list(re.finditer(re.escape(bytes.fromhex(a_["dissect_id"])), data[a:b])))
        for a_ in d.values()
        if a_.get("dissect_id")
    }
    return res


def scan_ms_clock(data, a, b):
    """The same packet as the seconds clock also carries a millisecond clock
    (0x22 + key 1837466c, len 4). It is a second control on gameplay ordering."""
    out = []
    for m in re.finditer(re.escape(MS_TAG), data[a:b]):
        o = a + m.start()
        if o + 10 <= b and data[o + 5] == 4:
            out.append((o, struct.unpack_from("<I", data, o + 6)[0]))
    if not out:
        return {"n": 0}
    vals = [v for _, v in out]
    return {
        "n": len(vals),
        "first": vals[:5],
        "last": vals[-3:],
        "nonincreasing": all(vals[i] >= vals[i + 1] for i in range(len(vals) - 1)
                             if not (vals[i] < 2000 and vals[i + 1] > 100000)),
    }


def property_schema(data, a, b, max_len=80):
    """Histogram the byte-blob lengths used by 0x22 (global) and 0x23 (per-object)
    records in a region. A world-space float32 vector would show up as len 12/16;
    we treat those as 'vector-shaped' and test the payload for float triples."""
    lens = {"0x22": Counter(), "0x23": Counter()}
    vec_floats = 0
    i = a
    while i < b - 6:
        if data[i] == 0x22:
            ln = data[i + 5]
            if ln <= max_len and i + 6 + ln <= b:
                lens["0x22"][ln] += 1
                if ln in (12, 16):
                    vals = struct.unpack_from("<3f", data, i + 6)
                    if plausible_pos(vals):
                        vec_floats += 1
                i += 6 + ln
                continue
        if data[i] == 0x23 and data[i + 5:i + 9] == b"\x00\x00\x00\x00":
            ln = data[i + 13]
            if ln <= max_len and i + 14 + ln <= b:
                lens["0x23"][ln] += 1
                if ln in (12, 16):
                    vals = struct.unpack_from("<3f", data, i + 14)
                    if plausible_pos(vals):
                        vec_floats += 1
                i += 14 + ln
                continue
        i += 1
    return {
        "lengths_0x22": dict(lens["0x22"].most_common(12)),
        "lengths_0x23": dict(lens["0x23"].most_common(12)),
        "len12_or_16_float_vectors": vec_floats,
        "records": sum(lens["0x22"].values()) + sum(lens["0x23"].values()),
    }


def clock_control(rows):
    vals = [v for _, v in rows]
    prep_end = vals.index(0) if 0 in vals else None
    return {
        "n": len(vals),
        "first": vals[:6],
        "last": vals[-3:],
        "monotone_nonincreasing": all(
            vals[i] >= vals[i + 1] for i in range(len(vals) - 1) if not (vals[i] == 0 and vals[i + 1] > 0)
        ),
        "has_prep_44_to_0": vals[1:2] == [44] and 0 in vals[:60],
        "has_action_179_to_0": 179 in vals and vals[-1] == 0,
    }


def main() -> int:
    here = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--match", type=Path,
                    default=here.parent / "out" / "Match-2026-12-01_19-28-07-25504")
    ap.add_argument("--out", type=Path, default=here / "scan_output.json")
    args = ap.parse_args()

    match = json.loads((args.match / "match.json").read_text(encoding="utf-8"))
    raw_dir = args.match / "raw"
    result = {"match": args.match.name, "rounds": []}

    for i, rnd in enumerate(match["rounds"]):
        bins = sorted(raw_dir.glob(f"*R{i + 1:02d}.bin"))
        if not bins:
            continue
        data = bins[0].read_bytes()
        clock_rows = find_clock(data)
        reg = regions(clock_rows)
        if not reg:
            continue
        gstart, gend = reg
        actors = actor_table(rnd)
        actors, id_hits = map_dissect_ids(data, actors, gstart)
        ids_by_actor = {a["username"]: a["id_u64"] for a in actors.values()}

        out = {
            "file": bins[0].name,
            "bytes": len(data),
            "clock": clock_control(clock_rows),
            "regions": {},
            "dissect_id_hits": len(id_hits),
            "actors": [
                {k: v for k, v in a.items()} for a in actors.values()
            ],
        }
        for label, (a, b) in {
            BASE: (0, gstart),
            GAME: (gstart, gend),
            TAIL: (gend, len(data)),
        }.items():
            out["regions"][label] = scan_region(data, a, b, actors, ids_by_actor)
        out["regions"][GAME]["ms_clock"] = scan_ms_clock(data, gstart, gend)
        out["regions"][GAME]["property_schema"] = property_schema(data, gstart, gend)
        result["rounds"].append(out)

        g = out["regions"][GAME]
        t = out["regions"][TAIL]
        print(f"R{i + 1:02d} {bins[0].name}  bytes={len(data):>10}")
        print(f"  regions: baseline={gstart} gameplay={gend - gstart} tail={len(data) - gend}")
        print(f"  clock: n={out['clock']['n']} prep44={out['clock']['has_prep_44_to_0']} action179={out['clock']['has_action_179_to_0']}")
        print(f"  vec+1.0: baseline={out['regions'][BASE]['aggregate']['vec_scale']} "
              f"gameplay={g['aggregate']['vec_scale']} tail={t['aggregate']['vec_scale']}")
        p1 = sum(len(p["P1_scale_id"]) for p in g["actors"].values())
        p1t = sum(len(p["P1_scale_id"]) for p in t["actors"].values())
        print(f"  P1 <pos><1.0><playerID>: gameplay={p1} tail={p1t}")
        sc = g["property_schema"]
        ms = g["ms_clock"]
        print(f"  gameplay ms-clock: n={ms.get('n')} first={ms.get('first')} last={ms.get('last')} nonincreasing={ms.get('nonincreasing')}")
        print(f"  gameplay property schema: 0x22 lengths={sc['lengths_0x22']} "
              f"0x23 lengths={sc['lengths_0x23']} len12/16 float vectors={sc['len12_or_16_float_vectors']}")

    args.out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(f"\nwrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
