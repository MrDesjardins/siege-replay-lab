"""Offline cross-check of roster-linked object records. Run from the repository root."""
import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from contextlib import contextmanager
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
from tempfile import NamedTemporaryFile

from . import extract, scene_probe
from .gadget_evidence import candidate_label, markers, normalized, observations

BAD_FOLDER = "Match-2026-06-21_16-36-16-29796"
VILLA = 409325881472
WINDOW = (40.51, -17.97, 10.62)
SCAN_SCHEMA = "gadget-audit/1"


def inspect(job):
    parser, path, source, group = job
    base = dict(source=source, group=group)
    try:
        data = subprocess.run([parser, path], capture_output=True, timeout=90, check=True)
        meta = json.loads(data.stdout)
        players = meta["players"]
        operators = [(p.get("operator") or {}).get("name") or "?" for p in players]
        conflicts = [i for i, p in enumerate(players) if p.get("roleName")
                     and normalized(p["roleName"]) != normalized(operators[i])]
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return dict(base, error="no frames")
        anchors = extract.parse_anchors(stream)
        fit = extract.clock_fit(anchors)
        timed = bool(fit["phase"]) and not extract.has_extended_custom_clock(stream, meta, anchors)
        map_id = meta["map"]["id"]
        nearby = 0
        poses, votes = defaultdict(list), defaultdict(Counter)
        slots = {p["id"]: i for i, p in enumerate(players)}

        def records():
            nonlocal nearby
            for tick, handle, flags, r in scene_probe.snapshot_records(stream, frames):
                if not flags and len(r) >= 18 and r.startswith(extract.REC_MAGIC):
                    if r[4:6].hex() in extract.PAWN_POS_TYPES:
                        poses[handle].append((tick, struct.unpack_from("<3f", r, 6)))
                    if len(r) >= 200:
                        votes[handle][struct.unpack_from("<Q", r, len(r) - 8)[0]] += 1
                if (map_id == VILLA and len(r) >= 18 and r[:6] == extract.REC_MAGIC + b"\xc0\x03"
                        and math.dist(struct.unpack_from("<3f", r, 6), WINDOW) < .05):
                    nearby += 1
                yield tick, handle, flags, r

        layouts = Counter()
        hits, controls = observations(records(), players, build=meta["codeVersion"], layout_counts=layouts)
        activity = markers(hits, meta, fit) if timed else []
        owners = extract.unique_owner_map([h for h, ps in poses.items() if len(ps) > 50], votes, slots)
        for hit in hits:
            distances = {}
            for h, slot in owners.items():
                ps = poses[h]
                ix = bisect_right(ps, hit["tick"], key=lambda pair: pair[0]) - 1
                if timed and ix >= 0 and (hit["tick"] - ps[ix][0]) * fit["a"] <= .5:
                    distance = math.dist(ps[ix][1], hit["xyz"])
                    if math.isfinite(distance):
                        distances[slot] = round(distance, 2)
            hit["linkedDistance"] = distances.get(hit["slot"])
            hit["otherDistance"] = min((d for s, d in distances.items() if s != hit["slot"]), default=None)
            hit["operator"] = operators[hit["slot"]]
            hit["xyz"] = [round(x, 3) for x in hit["xyz"]]
            hit["elapsed"] = round(fit["a"] * hit["tick"] + fit["b"], 3) if timed else None
            hit["endEstimate"] = (round(fit["a"] * hit["end"] + fit["b"], 3)
                                  if timed and hit["end"] is not None else None)
        return dict(base, build=meta["codeVersion"], map=map_id, operators=operators,
                    roleDifferences=conflicts, hits=hits, layouts=layouts, controls=controls, activity=activity,
                    windowMatches=nearby if map_id == VILLA else None)
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError,
            RuntimeError, struct.error) as exc:
        return dict(base, error=type(exc).__name__)


def inventory(roots, parser):
    jobs, seen, skipped = [], set(), Counter()
    for source, root in roots:
        paths = sorted(root.glob("Match-*/*.rec"))
        if not paths:
            raise ValueError(f"No round files in {source} root")
        groups = {}
        for path in paths:
            if source == "league" and path.parent.name == BAD_FOLDER:
                skipped["rejected8539"] += 1
                continue
            hasher = hashlib.sha256()
            with path.open("rb") as f:
                while chunk := f.read(1024 * 1024):
                    hasher.update(chunk)
            digest = hasher.digest()
            if digest in seen:
                skipped["duplicate"] += 1
                continue
            seen.add(digest)
            jobs.append((parser, path, source, groups.setdefault(path.parent, len(groups))))
    return jobs, skipped


def summarize(rows):
    """Sparse operator-by-signature tables with round denominators and controls."""
    failures, controls = Counter(), Counter()
    strata = {}
    for row in rows:
        if "error" in row:
            failures[row["error"]] += 1
            continue
        controls.update(row["controls"])
        ops = set(row["operators"])
        hits = row["hits"]
        for key in ("all", row["source"], f'{row["source"]}/{row["build"]}/{row["map"]}'):
            table = strata.setdefault(key, dict(rounds=0, picked=Counter(), signatures={}, layouts={},
                                                hypotheses=Counter(), roleDifferences=0,
                                                timedFiles=0, timedObjects=Counter()))
            table["rounds"] += 1
            if row.get("activity"):
                table["timedFiles"] += 1
                table["timedObjects"].update(item["label"] for item in row["activity"])
            table["picked"].update(ops)
            table["roleDifferences"] += len(row["roleDifferences"])
            for layout, count in row["layouts"].items():
                entry = table["layouts"].setdefault(layout, dict(handles=0, rounds=0, present=Counter()))
                entry["handles"] += count
                entry["rounds"] += 1
                entry["present"].update(ops)
            seen = defaultdict(set)
            labels = set()
            for hit in hits:
                sig = hit["signature"] if hit["placeholder"] else "other:" + hit["signature"]
                if "/e007." in sig or "/c007." in sig:
                    sig += f'@{hit["tail"]}'
                entry = table["signatures"].setdefault(sig, dict(
                    objects=0, rounds=0, present=Counter(), linked=Counter(), conflicts=0,
                    endTags=0, recentPose=0, within3m=0, closerThanOthers=0, comparable=0))
                entry["objects"] += 1
                entry["endTags"] += int(hit["end"] is not None)
                linked = seen[sig]
                if hit["slot"] in row["roleDifferences"]:
                    entry["conflicts"] += 1
                    continue
                linked.add(hit["operator"])
                label = candidate_label(hit, hit["operator"], row["build"])
                if label:
                    labels.add(label)
                d, other = hit["linkedDistance"], hit["otherDistance"]
                if d is not None:
                    entry["recentPose"] += 1
                    entry["within3m"] += int(d < 3)
                    if other is not None:
                        entry["comparable"] += 1
                        entry["closerThanOthers"] += int(d < other)
            table["hypotheses"].update(labels)
            for sig, linked in seen.items():
                entry = table["signatures"][sig]
                entry["rounds"] += 1
                entry["linked"].update(linked)
                entry["present"].update(ops)
    return dict(failures=failures, controls=controls, strata=strata)


@contextmanager
def atomic_output(path):
    """Keep the previous file intact if the producer stops between rows."""
    stream = NamedTemporaryFile(mode="w", encoding="utf8", dir=path.parent, delete=False)
    temp = Path(stream.name)
    try:
        with stream:
            yield stream
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def write_scan(path, rows, expected):
    with atomic_output(path) as f:
        print(json.dumps(dict(schema=SCAN_SCHEMA, expected=expected)), file=f)
        count = 0
        for row in rows:
            print(json.dumps(row, allow_nan=False), file=f)
            count += 1
        if not expected or count != expected:
            raise ValueError(f"Incomplete scan ({count}/{expected} rows). Rescan the replay roots.")


def read_scan(path):
    try:
        with path.open(encoding="utf8") as f:
            header = json.loads(f.readline())
            if not isinstance(header, dict) or header.get("schema") != SCAN_SCHEMA:
                raise ValueError("unsupported scan format")
            expected = header.get("expected")
            rows = [json.loads(line) for line in f]
        if type(expected) is not int or not rows or len(rows) != expected:
            raise ValueError("missing or incomplete scan rows")
        if any(not isinstance(row, dict) or ("error" not in row and "layouts" not in row) for row in rows):
            raise ValueError("unsupported scan rows")
        return rows
    except (OSError, ValueError) as exc:
        raise ValueError(f"Cannot use saved scan ({exc}). Rescan without --summarize.") from exc


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--parser", type=Path, default=Path("out/parser-fix/r6d.exe"))
    ap.add_argument("--league", type=Path, default=Path("out/public-replays/MatchReplay"))
    ap.add_argument("--local", type=Path)
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--summarize", action="store_true", help="Recompute tables from saved rounds only")
    args = ap.parse_args()
    out = Path("out/gadget-audit")
    out.mkdir(parents=True, exist_ok=True)
    rounds = out / "rounds.jsonl"
    try:
        if not args.summarize:
            scan(args, rounds)
        report = summarize(read_scan(rounds))
    except ValueError as exc:
        ap.error(str(exc))
    with atomic_output(out / "summary.json") as f:
        json.dump(report, f, indent=2, sort_keys=True)
    if report["failures"]:
        raise SystemExit(f'Incomplete scan: {report["failures"]}')


def scan(args, rounds):
    roots = [("league", args.league)]
    if args.local:
        roots.append(("local", args.local))
    jobs, skipped = inventory(roots, args.parser.resolve(strict=True))
    with ProcessPoolExecutor(args.jobs) as pool:
        write_scan(rounds, pool.map(inspect, jobs), len(jobs))
    print(len(jobs), "unique inputs", dict(skipped))


if __name__ == "__main__":
    main()
