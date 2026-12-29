"""Second-generation gadget scan for the B4/B5/B6 studies. Research only.

``gadget_probe`` keeps only roster-linked observations. This scan also keeps what
it drops: every object handle that carried the inventory placeholder (linked or
not), the moving and stationary ``e003``/``c001`` tracks the app's drone rule
sees, the side and header role of each roster slot, and the bomb site. It
writes counts and coordinates only: no paths, no names, no match keys.

    python -m research.native.setup_scan --parser out/gadgets/r6d.exe --jobs 4 \
        --league C:/code/siege-replay-lab/out/public-replays/MatchReplay \
        --local "<game MatchReplay folder>" --out out/gadgets/scan2.jsonl

Rows are written in input order. The local root can be omitted. A row with
``error`` is an explicit failure, never silently skipped.
"""
import argparse
from bisect import bisect_right
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess

from . import extract, gadget_evidence as ge, scene_probe
from .gadget_probe import BAD_FOLDER, atomic_output, normalized

SCHEMA = "setup-scan/1"
POSITION_KINDS = ("c003", "e003", "c007", "e007", "c001", "8003")
INVENTORY_KINDS = (b"\xc0\x1f", b"\xe0\x1f", b"\xf0\x1f")
# Same rule as extract.process_round: 10 samples and 1.5 m before a track counts.
MOVE_M = 1.5


def write_scan(path, rows, expected, *, schema=SCHEMA):
    """Write a JSONL scan atomically; a short or empty result keeps the old file."""
    with atomic_output(path) as f:
        print(json.dumps(dict(schema=schema, expected=expected)), file=f)
        count = 0
        for row in rows:
            print(json.dumps(row, allow_nan=False), file=f)
            count += 1
        if not expected or count != expected:
            raise ValueError(f"Incomplete scan ({count}/{expected} rows). Rescan the replay roots.")


def read_scan(path, *, schema=SCHEMA, row_valid=None):
    """Read a scan only when its header and expected row count are complete.

    Error rows are retained as rows so summaries can report them.
    """
    try:
        with open(path, encoding="utf8") as f:
            header = json.loads(f.readline())
            if not isinstance(header, dict) or header.get("schema") != schema:
                raise ValueError("unsupported scan format")
            expected = header.get("expected")
            rows = []
            for line in f:
                if not line.strip():
                    continue
                rows.append(json.loads(line))
    except (OSError, ValueError) as exc:
        raise ValueError(f"Cannot use saved scan ({exc}). Rescan without --summarize.") from exc
    if type(expected) is not int or not expected or len(rows) != expected:
        raise ValueError("missing or incomplete scan rows; rescan without --summarize")
    if any(not isinstance(row, dict) for row in rows):
        raise ValueError("unsupported scan rows")
    if row_valid is not None and any(not row_valid(row) for row in rows):
        raise ValueError("unsupported scan rows")
    return header, rows


def horizontal_range(points):
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return max(max(xs) - min(xs), max(ys) - min(ys))


def inspect(job):
    parser, path, source, group = job
    base = dict(source=source, group=group)
    try:
        meta = json.loads(subprocess.run([parser, path], capture_output=True, timeout=90, check=True).stdout)
        players = meta["players"]
        teams = meta["teams"]
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return dict(base, error="no frames")
        anchors = extract.parse_anchors(stream)
        fit = extract.clock_fit(anchors)
        timed = bool(fit["phase"]) and not extract.has_extended_custom_clock(stream, meta, anchors)
        build = meta["codeVersion"]
        slots = {p["id"]: i for i, p in enumerate(players)}
        records = list(scene_probe.snapshot_records(stream, frames))
        hits, _ = ge.observations(records, players, build=build)
        activity = ge.markers(hits, meta, fit) if timed else []

        def elapsed(tick):
            return round(fit["a"] * tick + fit["b"], 3) if timed else None

        # One handle walk for everything the display rules do not keep.
        init, positions, refs, ends = {}, defaultdict(list), defaultdict(list), {}
        for tick, handle, flags, r in records:
            if flags:
                continue
            # The canonical terminal tag is a four-byte record; check it before
            # skipping short payloads so handle endings are not lost.
            if r == extract.FRAME_RECORD_TAGS[3]:
                ends[handle] = tick
                continue
            if len(r) < 6:
                continue
            if r[:4] != extract.REC_MAGIC:
                continue
            kind = r[4:6]
            if kind in INVENTORY_KINDS and len(r) >= 45 and handle not in init:
                init[handle] = (kind.hex(), len(r), ge.subtype(r), r[6:18] == struct.pack("<3f", 0, 0, -100))
            if kind.hex() in POSITION_KINDS and len(r) >= 18:
                xyz = ge.point(r)
                if xyz:
                    positions[handle].append((tick, kind.hex(), xyz))
            offset = ge.reference_offset(r)
            if offset is not None:
                ref = struct.unpack_from("<Q", r, offset)[0]
                refs[handle].append(slots.get(ref, -1))
        linked = {(h["slot"], h["tick"], tuple(round(v, 3) for v in h["xyz"])) for h in hits}
        handles = []
        for handle, (kind, size, code, placeholder) in init.items():
            rows = positions.get(handle, [])
            first = next(((t, k, xyz) for t, k, xyz in rows if k in ("c003", "e003", "c007", "e007")), None)
            slot = next((s for s in refs.get(handle, []) if s >= 0), None)
            if first is None and handle not in refs:
                continue
            handles.append(dict(
                sig=f"{kind}.{size}.{code}", placeholder=placeholder,
                kinds=sorted({k for _, k, _ in rows}), n=len(rows),
                tick=first[0] if first else None, elapsed=elapsed(first[0]) if first else None,
                xyz=[round(v, 3) for v in first[2]] if first else None,
                range=round(horizontal_range([p[2] for p in rows]), 2) if rows else None,
                ref=slot if slot is not None else (-1 if refs.get(handle) else None),
                end=elapsed(ends[handle]) if handle in ends else None,
                linked=bool(first and slot is not None and
                            (slot, first[0], tuple(round(v, 3) for v in first[2])) in linked)))

        # The app's drone rule, with the tracks it drops kept visible.
        pawn_samples, gadget_samples, _, id_votes, descriptors, *_ = extract.scan_records(stream, frames)
        pawn_ticks = {h: [s[0] for s in ss] for h, ss in pawn_samples.items() if len(ss) > 50}
        player_ids = [(struct.pack("<Q", p["id"]), p["username"]) for p in players]
        slot_by_name = {p["username"]: i for i, p in enumerate(players)}
        tracks = []
        for handle, samples in gadget_samples.items():
            if len(samples) < 10:
                continue
            track = extract.merge_poses(samples, extract.GADGET_PREF)
            if len(track) < 10:
                continue
            xs, ys, zs = ([p[i] for p in track] for i in (1, 2, 3))
            if any(abs(v) > 1000 for v in (min(xs), max(xs), min(ys), max(ys))) or min(zs) < -90:
                continue
            owner = extract.owner_of(handle, descriptors, player_ids, None)
            nearest = None
            tick, x, y, z = track[0]
            for ph, ps in pawn_samples.items():
                if ph not in pawn_ticks:
                    continue
                i = bisect_right(pawn_ticks[ph], tick) - 1
                if i >= 0 and (tick - ps[i][0]) * fit["a"] <= .5:
                    d = math.dist((x, y, z), ps[i][1:4])
                    nearest = d if nearest is None else min(nearest, d)
            tracks.append(dict(
                n=len(track), range=round(max(max(xs) - min(xs), max(ys) - min(ys)), 2),
                owner=slot_by_name.get(owner) if owner else None, xyz=[round(x, 3), round(y, 3), round(z, 3)],
                elapsed=elapsed(tick), nearestPawn=None if nearest is None else round(nearest, 2),
                end=elapsed(track[-1][0])))
        sides = {i: (teams[p["teamIndex"]].get("role") or "?")[:1] for i, p in enumerate(players)
                 if p.get("teamIndex") in (0, 1)}
        return dict(base, build=build, map=meta["map"]["id"], mapName=meta["map"].get("name"), site=meta.get("site"),
                    timed=timed, roundEnd=elapsed(frames[-1][1]),
                    players=[dict(op=(p.get("operator") or {}).get("name"),
                                               role=normalized(p.get("roleName") or ""), side=sides.get(i))
                                          for i, p in enumerate(players)],
                    hits=[dict(slot=h["slot"], sig=h["signature"], ph=h["placeholder"], tail=h["tail"],
                               tick=h["tick"], elapsed=elapsed(h["tick"]), xyz=[round(v, 3) for v in h["xyz"]],
                               end=elapsed(h["end"]) if h["end"] is not None else None) for h in hits],
                    activity=activity, handles=handles, tracks=tracks)
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError,
            RuntimeError, struct.error) as exc:
        return dict(base, error=type(exc).__name__)


def inventory(roots):
    jobs, seen = [], set()
    for source, root in roots:
        groups = {}
        for path in sorted(Path(root).glob("Match-*/*.rec")):
            if source == "league" and path.parent.name == BAD_FOLDER:
                continue
            digest = hashlib.sha256(path.read_bytes()).digest()
            if digest in seen:
                continue
            seen.add(digest)
            jobs.append((path, source, groups.setdefault(path.parent, len(groups))))
    return jobs


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--parser", type=Path, required=True)
    ap.add_argument("--league", type=Path, required=True)
    ap.add_argument("--local", type=Path)
    ap.add_argument("--exclude-match", action="append", default=[], help="folder names to leave out (kept off Git)")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    roots = [("league", args.league)] + ([("local", args.local)] if args.local else [])
    parser = str(args.parser.resolve(strict=True))
    jobs = [(parser, str(p), s, g) for p, s, g in inventory(roots) if p.parent.name not in args.exclude_match]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(args.jobs) as pool:
        write_scan(args.out, pool.map(inspect, jobs, chunksize=4), len(jobs))
    print(len(jobs), "inputs")


if __name__ == "__main__":
    main()
