"""Typical setups: where gadget placements were observed in public league rounds.

A per-map aggregate of the roster-linked gadget observations that
``research/native/gadget_evidence.py`` reads from saved rounds. The public
league collection is local-only and large, so the aggregate is built offline
into the app cache and the API only ever reads that file::

    python typical_setups.py build            # scans out/public-replays/MatchReplay
    python typical_setups.py build --root <folder of Match-*/*.rec> --jobs 4

Every number is an observation count from saved public rounds, not a recipe
and not a verified gadget kind: labels are tentative (``Claymore?``), a point
is where a roster-linked object record first carried a position, and a missing
point means "no record read", not "nothing placed". The file holds no replay
paths, hashes, player names or match keys.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import time

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

import aim_engine  # noqa: E402
import app_paths  # noqa: E402
import map3d  # noqa: E402
from research.native import extract, gadget_evidence as ge, scene_probe  # noqa: E402

SCHEMA = "typical-setups/1"
CACHE_NAME = "typical-setups"
# Folder of a public source whose files crash the parser (docs/research/PUBLIC_REPLAYS.md).
REJECTED_FOLDERS = frozenset({"Match-2026-06-21_16-36-16-29796"})
UNKNOWN_MAP = "unknown"
CELL_METRES = 2.0
SHEET = (1600, 900)
LIMITS = [
    "Tentative observations: a label names a roster-linked object layout, not a verified gadget kind.",
    "A point is the first recorded position of an object, at a clock-fit estimate of elapsed time. "
    "It is not proof the device stood there until the round ended, was active, or was seen.",
    "Public league rounds only: pro-league play, not your own matches, and not a recommended setup.",
    "Only the supported game builds are read for observations; other builds still count as round files "
    "with no point. Side comes from the team role of the roster slot and stays unknown when missing or conflicting.",
    "A round file with no point can have unused equipment, unrecognised records, a role conflict or "
    "an unusable clock. Counts are lower bounds on use.",
]


def public_root() -> Path:
    """Folder with ``Match-*/*.rec`` league files (``SRL_PUBLIC_REPLAYS`` overrides)."""
    override = os.environ.get("SRL_PUBLIC_REPLAYS")
    return Path(override).expanduser() if override else _HERE / "out" / "public-replays" / "MatchReplay"


def cache_file(cache_dir: os.PathLike[str] | str) -> Path:
    return Path(cache_dir) / CACHE_NAME / "typical-setups-1.json"


def rules_digest() -> str:
    """Changes whenever the label rules, cohorts, supported builds or marker resolution change."""
    data = json.dumps([ge.RULES, {k: sorted(v) for k, v in ge.COHORTS.items()}, sorted(ge.BUILDS),
                       ge.MARKER_VERSION], sort_keys=True, default=list)
    return hashlib.sha256(data.encode()).hexdigest()[:12]


# ---------------------------------------------------------------- per round


def scan_round(job):
    """One league file -> its timed, roster-linked observations (no paths, no names)."""
    parser, path = job
    try:
        digest = hashlib.sha256()
        with open(path, "rb") as handle:
            for chunk in iter(lambda: handle.read(1 << 20), b""):
                digest.update(chunk)
        meta = json.loads(subprocess.run([parser, str(path)], capture_output=True, timeout=90, check=True).stdout)
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return dict(sha=digest.hexdigest(), error="no frames")
        anchors = extract.parse_anchors(stream)
        fit = extract.clock_fit(anchors)
        timed = bool(fit["phase"]) and not extract.has_extended_custom_clock(stream, meta, anchors)
        points = []
        if timed and meta.get("codeVersion") in ge.BUILDS:
            hits, _ = ge.observations(scene_probe.snapshot_records(stream, frames), meta["players"],
                                      build=meta["codeVersion"])
            points = ge.markers(hits, meta, fit)
        return dict(sha=digest.hexdigest(), **round_row(meta, points, timed))
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError,
            RuntimeError, struct.error) as exc:
        return dict(error=type(exc).__name__)


def side_lookup(meta):
    """Normalised operator or header role -> attack/defense, or None when ambiguous."""
    teams = meta.get("teams") or []
    def side_of(player):
        index = player.get("teamIndex")
        role = (teams[index].get("role") or "") if isinstance(index, int) and 0 <= index < len(teams) else ""
        return {"a": "attack", "d": "defense"}.get(role[:1].lower())
    names = {}
    for player in meta.get("players") or []:
        side = side_of(player)
        for value in ((player.get("operator") or {}).get("name"), player.get("roleName")):
            if not isinstance(value, str):
                continue
            key = ge.normalized(value)
            if key:
                names.setdefault(key, set()).add(side)
    # An operator on both teams, or one side missing, cannot be told apart by name.
    return {key: next(iter(sides)) if len(sides) == 1 else None for key, sides in names.items()}


def round_row(meta, points, timed):
    """Join markers with the side of the player who owns the operator. Pure function, tested."""
    sides = side_lookup(meta)
    map_info = meta.get("map") or {}
    map_name = map_info.get("name") if isinstance(map_info, dict) else None
    site = meta.get("site") or None
    return dict(
        map=aim_engine.map_slug(map_name, [site]) or UNKNOWN_MAP, build=meta.get("codeVersion"),
        site=site, timed=bool(timed),
        points=[dict(t=p["time"], x=p["x"], y=p["y"], z=p["z"], label=p["label"], operator=p["operator"],
                     side=sides.get(ge.normalized(p["operator"]))) for p in points])


# ---------------------------------------------------------------- aggregate


def aggregate(rows, *, now=None):
    """Combine per-round rows. Duplicate recordings (same SHA-256) count once."""
    seen, failures = set(), Counter()
    maps = {}
    totals = Counter()
    for row in rows:
        if "error" in row:
            failures[row["error"]] += 1
            continue
        if row.get("sha") in seen:
            totals["duplicate"] += 1
            continue
        seen.add(row.get("sha"))
        entry = maps.setdefault(row["map"], dict(rounds=0, timedRounds=0, sites=Counter(), builds={},
                                                 points=[], roundsWithPoints=0, sides=Counter()))
        index = entry["rounds"]
        entry["rounds"] += 1
        build = entry["builds"].setdefault(
            str(row["build"]), dict(rounds=0, timedRounds=0, roundsWithPoints=0, points=0))
        build["rounds"] += 1
        if row.get("site"):
            entry["sites"][row["site"]] += 1
        if row["timed"]:
            entry["timedRounds"] += 1
            build["timedRounds"] += 1
        if row["points"]:
            entry["roundsWithPoints"] += 1
            build["roundsWithPoints"] += 1
        for p in row["points"]:
            entry["sides"][p["side"] or "unknown"] += 1
            entry["points"].append(dict(
                round=index, label=p["label"], operator=p["operator"], side=p["side"], site=row.get("site"),
                phase="prep" if p["t"] < extract.PREP_SECONDS else "action",
                t=round(p["t"], 1), x=round(p["x"], 2), y=round(p["y"], 2), z=round(p["z"], 2)))
        build["points"] += len(row["points"])
    out_maps = {}
    for slug, entry in sorted(maps.items()):
        out_maps[slug] = dict(
            title=map3d.MAPS[slug]["title"] if slug in map3d.MAPS else "Unrecognised map",
            rounds=entry["rounds"], timedRounds=entry["timedRounds"],
            roundsWithPoints=entry["roundsWithPoints"], sites=dict(sorted(entry["sites"].items())),
            sides=dict(sorted(entry["sides"].items())),
            builds=dict(sorted(entry["builds"].items())), points=entry["points"])
    totals["rounds"] = sum(e["rounds"] for e in out_maps.values())
    totals["points"] = sum(len(e["points"]) for e in out_maps.values())
    return dict(
        schema=SCHEMA, rules=rules_digest(), builtAt=now or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        source="public league replays (local collection)", limits=LIMITS, cellMetres=CELL_METRES,
        totals=dict(totals), failures=dict(failures), maps=out_maps)


def build(root, parser, cache_dir, *, jobs=4, progress=None):
    root = Path(root)
    paths = sorted(p for p in root.glob("Match-*/*.rec") if p.parent.name not in REJECTED_FOLDERS)
    if not paths:
        raise ValueError("no round files in the public replay folder")
    with ProcessPoolExecutor(jobs) as pool:
        rows = []
        for i, row in enumerate(pool.map(scan_round, [(str(parser), p) for p in paths], chunksize=4), 1):
            rows.append(row)
            if progress and i % 50 == 0:
                progress(i, len(paths))
    data = aggregate(rows)
    write(cache_dir, data)
    return data


def write(cache_dir, data):
    path = cache_file(cache_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf8", dir=path.parent, delete=False) as handle:
        json.dump(data, handle, allow_nan=False, separators=(",", ":"))
        temp = Path(handle.name)
    try:
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


# ---------------------------------------------------------------- reading


def empty_state(reason, code):
    return dict(schema=SCHEMA, status="unavailable", code=code, reason=reason, limits=LIMITS, maps={})


def load(cache_dir):
    """The aggregate with ``status``: ``ready``, ``stale`` (older rules) or ``unavailable``."""
    path = cache_file(cache_dir)
    try:
        data = json.loads(path.read_text(encoding="utf8"))
    except FileNotFoundError:
        return empty_state(
            "No typical-setups file has been built yet. It needs the local public league replay collection "
            "(docs/research/PUBLIC_REPLAYS.md) and is built once with `python typical_setups.py build`.",
            "not_built")
    except (OSError, ValueError):
        return empty_state("The typical-setups file could not be read. Rebuild it with "
                           "`python typical_setups.py build`.", "unreadable")
    if not isinstance(data, dict) or data.get("schema") != SCHEMA or not isinstance(data.get("maps"), dict):
        return empty_state("The typical-setups file is from another version. Rebuild it with "
                           "`python typical_setups.py build`.", "wrong_schema")
    stale = data.get("rules") != rules_digest()
    data["status"] = "stale" if stale else "ready"
    if stale:
        data["reason"] = "Built with older gadget label rules. Rebuild for current labels."
    return data


def index(data):
    """Everything but the points: the map list and counts."""
    maps = [dict(slug=slug, title=m["title"], rounds=m["rounds"], timedRounds=m["timedRounds"],
                 roundsWithPoints=m["roundsWithPoints"], points=len(m["points"]))
            for slug, m in data.get("maps", {}).items()]
    maps.sort(key=lambda m: (-m["points"], m["title"]))
    return {k: v for k, v in data.items() if k != "maps"} | dict(maps=maps)


def project(slug, points):
    """Floor name and sheet pixel (1600 x 900) of each point, from the current published geometry.

    Done per request so a map re-fit applies without rebuilding. A point with no
    floor band or outside the sheet keeps its world position and gets ``None``.
    """
    geometry = map3d.load_map(slug) if slug in map3d.MAPS else None
    floors = [f["name"] for f in (geometry or {}).get("floors", []) if f.get("zBand")]
    out = []
    for p in points:
        floor = map3d.floor_for_z(geometry, p["z"]) if geometry else None
        u = v = None
        if floor:
            try:
                u, v = (round(c, 1) for c in map3d.world_to_pixel(map3d.floor_matrix(geometry, floor), p["x"], p["y"]))
            except (KeyError, TypeError, ValueError):
                u = v = None
            if u is not None and not (0 <= u <= SHEET[0] and 0 <= v <= SHEET[1]):
                u = v = None
        out.append(dict(p, floor=floor["name"] if floor else None, u=u, v=v))
    return floors, out


def map_view(data, slug):
    """One map's payload, or ``None`` when the aggregate has no such map."""
    entry = data.get("maps", {}).get(slug)
    if entry is None:
        return None
    floors, points = project(slug, entry["points"])
    head = {k: v for k, v in data.items() if k not in ("maps", "totals", "failures")}
    body = {k: v for k, v in entry.items() if k not in ("points", "floors")}
    return head | dict(slug=slug, **body, points=points, floors=floors, sheet=list(SHEET))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="command", required=True)
    b = sub.add_parser("build", help="scan the public league replays and write the app cache file")
    b.add_argument("--root", type=Path, default=public_root())
    b.add_argument("--parser", type=Path, default=app_paths.parser_path())
    b.add_argument("--cache-dir", type=Path, default=app_paths.cache_dir())
    b.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args(argv)
    if not args.root.is_dir():
        ap.error(f"no public replay folder at {args.root}. See docs/research/PUBLIC_REPLAYS.md.")
    data = build(args.root, args.parser.resolve(strict=True), args.cache_dir, jobs=args.jobs,
                 progress=lambda done, total: print(f"{done}/{total}", flush=True))
    print(json.dumps(dict(totals=data["totals"], failures=data["failures"]), indent=1))


if __name__ == "__main__":
    main()
