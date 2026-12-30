"""Does a drone's handle say it was destroyed? Read only, research only (B5).

``drone_end_probe`` only looked at records of three payload bytes or fewer and
skipped the four-byte terminal tag (``63 73 85 fe``). This probe follows each
moving, descriptor-owned ``e003``/``c001`` track (the app's drone rule) to the end
of its handle and keeps: the last position, every record after it (kind, length,
small payload), the terminal-tag time, the end of the round, and, where the build
decodes ammunition, the recording player's shot times. Rows hold no paths, names or
handles, but ``after`` includes the first 24 bytes of small follow-up record
payloads as hex (raw replay data); keep outputs local in ignored ``out/``.

    python -m research.native.drone_destroy_probe --parser out/gadgets/r6d.exe --jobs 6 \
        --league <league MatchReplay> --local <game MatchReplay> --out out/gadgets/drone-end.jsonl
"""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import json
import math
from pathlib import Path
import struct
import subprocess

from . import extract, scene_probe, weapon_ammo
from .setup_scan import inventory, read_scan, write_scan

SCHEMA = "drone-end-scan/1"
SMALL_PAYLOAD = 24  # keep readable flag-sized payloads; larger ones only by kind and length


def _scan_row(row):
    if "error" in row:
        return isinstance(row.get("error"), str)
    return isinstance(row.get("drones"), list)


def load_scan(path):
    """Read a complete scan, retaining explicit error rows for summarize()."""
    _, rows = read_scan(path, schema=SCHEMA, row_valid=_scan_row)
    return rows


def inspect(job):
    parser, path, source, group = job
    base = dict(source=source, group=group)
    try:
        meta = json.loads(subprocess.run([parser, path], capture_output=True, timeout=90, check=True).stdout)
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return dict(base, error="no frames")
        anchors = extract.parse_anchors(stream)
        fit = extract.clock_fit(anchors)
        if not fit["phase"]:
            return dict(base, error="no clock")
        a, b = fit["a"], fit["b"]
        T = lambda tick: round(a * tick + b, 3)  # noqa: E731
        players = meta["players"]
        teams = meta["teams"]
        records = list(scene_probe.snapshot_records(stream, frames))
        end_tick = frames[-1][1]
        pawn_samples, gadget_samples, _, id_votes, descriptors, *_ = extract.scan_records(stream, frames)
        name_by_id = {p["id"]: p["username"] for p in players}
        pawns = [h for h, ss in pawn_samples.items() if len(ss) > 50]
        owner_name = extract.unique_owner_map(pawns, id_votes, name_by_id)
        side_of = {p["username"]: (teams[p["teamIndex"]].get("role") or "?")[:1] for p in players}
        poses = {h: sorted(pawn_samples[h]) for h in pawns if h in owner_name}
        player_ids = [(struct.pack("<Q", p["id"]), p["username"]) for p in players]
        by_name = {p["username"]: i for i, p in enumerate(players)}
        wanted = {}
        for handle, samples in gadget_samples.items():
            track = extract.merge_poses(samples, extract.GADGET_PREF)
            if len(samples) < 10 or len(track) < 10:
                continue
            xs, ys = [p[1] for p in track], [p[2] for p in track]
            if max(xs) - min(xs) < 1.5 and max(ys) - min(ys) < 1.5:
                continue
            owner = extract.owner_of(handle, descriptors, player_ids, None)
            if owner is None:
                continue
            wanted[handle] = dict(owner=by_name[owner], first=track[0][0], last=track[-1][0], xyz=track[-1][1:4],
                                  n=len(track), travel=round(max(max(xs) - min(xs), max(ys) - min(ys)), 1))
        tails = defaultdict(list)
        ends = {}
        for tick, handle, flags, r in records:
            if handle not in wanted:
                continue
            if r == extract.FRAME_RECORD_TAGS[3]:
                ends[handle] = tick
                continue
            if tick > wanted[handle]["last"]:
                kind = r[4:6].hex() if r[:4] == extract.REC_MAGIC and len(r) >= 6 else "tag" + r[:1].hex()
                payload = r[6:].hex() if len(r) - 6 <= SMALL_PAYLOAD else ""
                tails[handle].append([T(tick), kind, len(r), flags, payload])
        drones = []
        for handle, info in wanted.items():
            role = (teams[players[info["owner"]]["teamIndex"]].get("role") or "?")[:1]
            enemy = None
            for ph, ps in poses.items():
                if side_of[owner_name[ph]] == role:
                    continue
                for pose in ps:
                    if info["last"] <= pose[0] <= info["last"] + 2.5 / a:
                        distance = math.dist(pose[1:3], info["xyz"][:2])
                        if enemy is None or distance < enemy[0]:
                            enemy = (round(distance, 1), round(abs(pose[3] - info["xyz"][2]), 1))
            drones.append(dict(
                enemy=enemy, side=role, first=T(info["first"]), last=T(info["last"]), n=info["n"], travel=info["travel"],
                tag=T(ends[handle]) if handle in ends else None,
                after=tails[handle][:60], afterCount=len(tails[handle])))
        shots, me = [], None
        recording = next((i for i, p in enumerate(players) if p["id"] == meta.get("recordingPlayerID")), None)
        if recording is not None:
            me = (teams[players[recording]["teamIndex"]].get("role") or "?")[:1]
            ammo = weapon_ammo.tracks(stream, frames, meta, time_for_tick=T, anchors=anchors)
            for weapon in ammo["weapons"]:
                if weapon.get("owner") == players[recording]["username"]:
                    shots += [round(s["t"], 3) for s in weapon["shots"] if s.get("t") is not None]
        return dict(base, build=meta["codeVersion"], map=meta["map"]["id"], end=T(end_tick), drones=drones,
                    me=me, shots=sorted(set(shots)))
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError,
            RuntimeError, struct.error) as exc:
        return dict(base, error=type(exc).__name__)


def summarize(rows):
    """Counts for tagged/untagged drone tracks. A terminal tag is not proven destruction."""
    ok = [r for r in rows if "error" not in r]
    errors = Counter(r.get("error") for r in rows if "error" in r)
    c = Counter()
    by_source = defaultdict(Counter)
    after = Counter()
    lags = []
    for r in ok:
        source = r.get("source", "?")
        end = r.get("end")
        me = r.get("me")
        shots = r.get("shots") or []
        for d in r.get("drones", []):
            tagged = d.get("tag") is not None
            group = "tagged" if tagged else "untagged"
            for target in (c, by_source[source]):
                target["drones"] += 1
                target[group] += 1
                if d.get("enemy") is not None:
                    target["enemy within 3 m"] += d["enemy"][0] <= 3
                    target["enemy within 5 m"] += d["enemy"][0] <= 5
                    target["enemy beyond 10 m"] += d["enemy"][0] > 10
                    if tagged:
                        target["tagged enemy within 5 m"] += d["enemy"][0] <= 5
                    else:
                        target["untagged enemy within 5 m"] += d["enemy"][0] <= 5
                if d.get("afterCount", 0):
                    target["records after last position"] += 1
                if not tagged:
                    continue
                target["with terminal tag"] += 1
                if d.get("last") is not None:
                    target["tag before last position"] += d["tag"] < d["last"]
                    if d["tag"] >= d["last"]:
                        lags.append(d["tag"] - d["last"])
                if end is not None:
                    target["tag at round end"] += d["tag"] >= end - 1
                    target["tag before round end"] += d["tag"] < end - 1
                if me and d.get("side") and me != d["side"]:
                    target["recording player is enemy"] += 1
                    near = [s for s in shots if 0 <= d["tag"] - s <= 2.5]
                    target["enemy-player shot within 2.5 s before tag"] += bool(near)
            for record in d.get("after", []):
                after[record[1]] += 1
    lags.sort()
    return dict(
        files=dict(all=len(rows), parsed=len(ok), errors=dict(errors)),
        overall=dict(c), bySource={key: dict(value) for key, value in sorted(by_source.items())},
        taggedLagMedianSeconds=(lags[len(lags) // 2] if lags else None),
        afterKinds=dict(after.most_common(20)))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--parser", type=Path)
    ap.add_argument("--league", type=Path)
    ap.add_argument("--local", type=Path)
    ap.add_argument("--exclude-match", action="append", default=[])
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--summarize", type=Path, help="print counts for an existing JSONL scan")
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
