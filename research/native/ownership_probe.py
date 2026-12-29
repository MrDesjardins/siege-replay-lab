"""Can an object's owner be read from the data? Probe only (B6). No footage, no claims.

For every non-pawn object handle that has an initial ``c01f``/``e01f``/``f01f``
record of at least 45 bytes (the inventory layout, without checking its origin
position) and a later valid ``c003``/``e003``/``c007``/``e007`` position, compare
the independent candidate owner signals:

* ``link``: the roster ID inside the positioned record (``gadget_evidence`` layout); may be absent, unmatched or conflicting,
* ``near``: the player whose last pose (within 0.5 s) is closest to the first
  position, and whether that is unique within 3 m,
* ``vote``: a roster ID inside a descriptor-sized record of the same handle,
* ``order``: the player whose pawn handle number is closest to the object's.

Agreement between signals is consistency, not proof: none is checked against
footage. Counts only; rows hold no names, paths or handles.

    python -m research.native.ownership_probe --parser out/gadgets/r6d.exe --jobs 6 \
        --league <league MatchReplay> --local <game MatchReplay> --out out/gadgets/ownership.jsonl
"""
import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import json
import math
from pathlib import Path
import struct
import subprocess

from . import extract, gadget_evidence as ge, scene_probe
from .setup_scan import inventory, read_scan, write_scan

SCHEMA = "ownership-scan/1"
NEAR_WINDOW_S = .5
NEAR_RADIUS_M = 3.0


def link_status(refs):
    """Return (link, rawRef) for a handle's raw reference slots.

    Unmatched references (slot -1) are recorded as rawRef only; they are not
    several conflicting links. ``many`` means multiple distinct matched slots.
    """
    refs = set(refs)
    matched = sorted(slot for slot in refs if slot >= 0)
    link = matched[0] if len(matched) == 1 else ("many" if len(matched) > 1 else None)
    return link, bool(refs) and not matched


def _scan_row(row):
    if "error" in row:
        return isinstance(row.get("error"), str)
    return isinstance(row.get("objects"), list)


def load_scan(path):
    """Read a complete scan, retaining explicit error rows for summarize()."""
    _, rows = read_scan(path, schema=SCHEMA, row_valid=_scan_row)
    return rows


def inspect(job):
    parser, path, source, group = job
    base = dict(source=source, group=group)
    try:
        meta = json.loads(subprocess.run([parser, path], capture_output=True, timeout=90, check=True).stdout)
        players = meta["players"]
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return dict(base, error="no frames")
        fit = extract.clock_fit(extract.parse_anchors(stream))
        if not fit["phase"]:
            return dict(base, error="no clock")
        slots = {p["id"]: i for i, p in enumerate(players)}
        name_by_id = {p["id"]: p["username"] for p in players}
        slot_by_name = {p["username"]: i for i, p in enumerate(players)}
        records = list(scene_probe.snapshot_records(stream, frames))
        pawn_samples, _, type_counts, id_votes, _, *_ = extract.scan_records(stream, frames)
        pawns = [h for h, ss in pawn_samples.items() if len(ss) > 50]
        owners = extract.unique_owner_map(pawns, id_votes, name_by_id)  # pawn handle -> name
        poses = {}
        for h in pawns:
            if h in owners:
                ss = sorted(pawn_samples[h])
                poses[h] = ([s[0] for s in ss], ss)
        init, first, link, vote = {}, {}, defaultdict(set), defaultdict(Counter)
        for tick, handle, flags, r in records:
            if flags or r[:4] != extract.REC_MAGIC or len(r) < 6:
                continue
            kind = r[4:6]
            if kind in (b"\xc0\x1f", b"\xe0\x1f", b"\xf0\x1f") and len(r) >= 45 and handle not in init:
                init[handle] = (kind.hex(), len(r), ge.subtype(r))
            if kind.hex() in ("c003", "e003", "c007", "e007") and handle not in first:
                xyz = ge.point(r)
                if xyz:
                    first[handle] = (tick, xyz)
            offset = ge.reference_offset(r)
            if offset is not None:
                link[handle].add(slots.get(struct.unpack_from("<Q", r, offset)[0], -1))
            if len(r) >= 150:
                for pid, slot in slots.items():
                    if struct.pack("<Q", pid) in r:
                        vote[handle][slot] += 1
        out = []
        for handle, (tick, xyz) in first.items():
            if handle not in init or handle in pawns:
                continue
            link_value, raw_ref = link_status(link.get(handle, ()))
            near = {}
            for ph, (ticks, ss) in poses.items():
                i = bisect_right(ticks, tick) - 1
                if i >= 0 and (tick - ss[i][0]) * fit["a"] <= NEAR_WINDOW_S:
                    near[slot_by_name[owners[ph]]] = math.dist(ss[i][1:4], xyz)
            ranked = sorted(near.items(), key=lambda kv: kv[1])
            nearest = ranked[0][0] if ranked and ranked[0][1] <= NEAR_RADIUS_M else None
            unique = nearest is not None and (len(ranked) == 1 or ranked[1][1] > ranked[0][1] + 1.0)
            voted = vote[handle].most_common(2)
            order = min(((abs(handle - ph), slot_by_name[owners[ph]]) for ph in poses), default=(None, None))
            out.append(dict(
                sig=f"{init[handle][0]}.{init[handle][1]}.{init[handle][2]}",
                link=link_value, rawRef=raw_ref, near=nearest, nearUnique=unique,
                nearDist=round(ranked[0][1], 2) if ranked else None,
                vote=voted[0][0] if voted and (len(voted) == 1 or voted[0][1] > voted[1][1]) else None,
                orderSlot=order[1], orderGap=order[0]))
        return dict(base, build=meta["codeVersion"], objects=out, owned=len(owners), pawns=len(pawns))
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError,
            RuntimeError, struct.error) as exc:
        return dict(base, error=type(exc).__name__)


def _stats(objects):
    c = Counter()
    for o in objects:
        c["objects"] += 1
        unique = o.get("link") not in (None, "many")
        c["unique link"] += unique
        c["many link"] += o.get("link") == "many"
        c["raw reference only"] += bool(o.get("rawRef"))
        if o.get("near") is not None:
            c["near"] += 1
            c["near unique"] += bool(o.get("nearUnique"))
        c["vote"] += o.get("vote") is not None
        c["order slot"] += o.get("orderSlot") is not None
        if unique:
            if o.get("near") is not None:
                c["link+near"] += 1
                c["link=near"] += o["link"] == o["near"]
                if o.get("nearUnique"):
                    c["link+nearUnique"] += 1
                    c["link=nearUnique"] += o["link"] == o["near"]
            if o.get("vote") is not None:
                c["link+vote"] += 1
                c["link=vote"] += o["link"] == o["vote"]
            if o.get("orderSlot") is not None:
                c["link+order"] += 1
                c["link=order"] += o["link"] == o["orderSlot"]
        if o.get("near") is not None and o.get("vote") is not None:
            c["near+vote"] += 1
            c["near=vote"] += o["near"] == o["vote"]
    return dict(c)


def summarize(rows):
    """Agreement between owner signals. Consistency is not proof; no footage was checked."""
    ok = [r for r in rows if "error" not in r]
    errors = Counter(r.get("error") for r in rows if "error" in r)
    by_source = {}
    for source in sorted({r.get("source", "?") for r in ok}):
        files = [r for r in ok if r.get("source") == source]
        by_source[source] = dict(_stats([o for r in files for o in r.get("objects", [])]), files=len(files))
    return dict(
        files=dict(all=len(rows), parsed=len(ok), errors=dict(errors)),
        overall=_stats([o for r in ok for o in r.get("objects", [])]),
        bySource=by_source)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--parser", type=Path)
    ap.add_argument("--league", type=Path)
    ap.add_argument("--local", type=Path)
    ap.add_argument("--exclude-match", action="append", default=[])
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--summarize", type=Path, help="print agreement counts for an existing JSONL scan")
    args = ap.parse_args()
    if args.summarize:
        try:
            rows = load_scan(args.summarize)
        except ValueError as exc:
            ap.error(str(exc))
        print(json.dumps(summarize(rows), indent=1))
        return
    if not (args.parser and args.league and args.out):
        ap.error("--parser, --league and --out are required unless --summarize is given")
    roots = [("league", args.league)] + ([("local", args.local)] if args.local else [])
    parser = str(args.parser.resolve(strict=True))
    jobs = [(parser, str(p), s, g) for p, s, g in inventory(roots) if p.parent.name not in args.exclude_match]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(args.jobs) as pool:
        write_scan(args.out, pool.map(inspect, jobs, chunksize=4), len(jobs), schema=SCHEMA)
    print(len(jobs), "inputs")


if __name__ == "__main__":
    main()
