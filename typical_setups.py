"""Typical setups: where gadget placements were observed in public league rounds.

A per-map aggregate of the roster-linked gadget observations that
``research/native/gadget_evidence.py`` reads from saved rounds. The public
league collection is local-only and large, so the aggregate is built offline
into the app cache and the API only ever reads that file::

    python typical_setups.py build            # scans out/public-replays/MatchReplay
    python typical_setups.py build --root <folder of Match-*/*.rec> --jobs 4

The builder refuses any ``.rec`` that is not in the committed manifest of
catalogue-verified public downloads (``research/public_rounds.json``), so a
relocated public corpus works by content hash while local or personal files
cannot be labelled public. The cache holds no replay paths, individual replay hashes, player
names or match keys.

Every number is an observation count from saved public rounds, not a recipe
and not a verified gadget kind: labels are tentative (``Claymore?``), a point
is the first positioned record whose reference resolved to one roster slot, and a missing
point means "no record read", not "nothing placed". The file holds no replay
paths, individual replay hashes, player names or match keys.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import math
import os
from pathlib import Path
import re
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

SCHEMA = "typical-setups/2"
CACHE_NAME = "typical-setups"
CACHE_FILE = "typical-setups-2.json"
AGGREGATE_VERSION = 3
SIDE_JOIN_VERSION = 2
PHASE_RULE_VERSION = 1
FILTER_FIELDS = ("label", "operator", "side", "site", "phase", "t", "x", "y", "z", "basis")
MANIFEST_SCHEMA = "public-round-manifest/1"
MANIFEST_PATH = app_paths.resource_dir() / "research" / "public_rounds.json"
CATALOG_PATH = app_paths.resource_dir() / "research" / "public_replays.json"
UNKNOWN_MAP = "unknown"
CELL_METRES = 2.0
SHEET = (1600, 900)
LIMITS = [
    "Tentative observations: a label names a roster-linked object layout, not a verified gadget kind.",
    "A point is the first positioned record whose reference resolved to one roster slot, at a clock-fit estimate of elapsed time. "
    "It is not proof the device stood there until the round ended, was active, or was seen.",
    "Public league rounds only: pro-league play, not your own matches, and not a recommended setup.",
    "Only the supported game builds are read for observations; other builds still count as round files "
    "with no point. Side comes from the team role of the roster slot joined with the same resolved operator and basis "
    "as the marker, and stays unknown when missing or conflicting.",
    "A round file with no point can have unused equipment, unrecognised records, a role conflict or "
    "an unusable clock. Counts are lower bounds on use. Failed files stay in the attempted total and are not assigned to a map.",
]


def public_root() -> Path:
    """Folder with ``Match-*/*.rec`` league files (``SRL_PUBLIC_REPLAYS`` overrides)."""
    override = os.environ.get("SRL_PUBLIC_REPLAYS")
    return Path(override).expanduser() if override else _HERE / "out" / "public-replays" / "MatchReplay"


def cache_file(cache_dir: os.PathLike[str] | str) -> Path:
    return Path(cache_dir) / CACHE_NAME / CACHE_FILE


def _sha256_path(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_manifest(path: os.PathLike[str] | str | None = None) -> dict:
    """Load and match the committed manifest of verified public round files.

    Fail-closed: a missing/unreadable manifest, a schema mismatch, a catalogue
    digest mismatch or malformed hash entries raise ``ValueError``. Membership
    is by file SHA-256, so a relocated public corpus still verifies.
    """
    target = Path(path) if path is not None else MANIFEST_PATH
    try:
        raw = target.read_bytes()
    except OSError as exc:
        raise ValueError("trusted public round manifest is missing or unreadable") from exc
    try:
        data = json.loads(raw.decode("utf8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise ValueError("trusted public round manifest is not valid JSON") from exc
    if not isinstance(data, dict) or data.get("schema") != MANIFEST_SCHEMA:
        raise ValueError("trusted public round manifest has an unsupported schema")
    if data.get("catalog") != "research/public_replays.json":
        raise ValueError("trusted public round manifest names another catalogue")
    try:
        catalog_digest = _sha256_path(CATALOG_PATH)
    except OSError as exc:
        raise ValueError("public replay catalogue is missing; cannot verify the round manifest") from exc
    if data.get("catalogSha256") != catalog_digest:
        raise ValueError("trusted public round manifest does not match the current public replay catalogue")
    rounds, rejected = data.get("rounds"), data.get("rejected", [])
    if not isinstance(rounds, list) or not rounds or not isinstance(rejected, list):
        raise ValueError("trusted public round manifest has no round list")
    if data.get("count") is not None and data.get("count") != len(rounds):
        raise ValueError("trusted public round manifest count does not match its round list")
    if data.get("rejectedCount") is not None and data.get("rejectedCount") != len(rejected):
        raise ValueError("trusted public round manifest rejected count does not match its list")
    pattern = re.compile(r"^[0-9a-f]{64}$")
    if any(not isinstance(value, str) or not pattern.fullmatch(value) for value in [*rounds, *rejected]):
        raise ValueError("trusted public round manifest has an invalid content hash")
    if len(set(rounds)) != len(rounds) or len(set(rejected)) != len(rejected):
        raise ValueError("trusted public round manifest repeats a content hash")
    if set(rounds) & set(rejected):
        raise ValueError("trusted public round manifest lists a rejected round as accepted")
    return dict(rounds=frozenset(rounds), rejected=frozenset(rejected),
                digest=hashlib.sha256(raw).hexdigest())


def verify_corpus(root: os.PathLike[str] | str, manifest: dict) -> list[Path]:
    """Every ``.rec`` under root must be in the trusted manifest; return scanned paths."""
    root = Path(root)
    if not root.is_dir():
        raise ValueError("no public replay folder at the requested root")
    if not isinstance(manifest, dict) or not manifest.get("rounds"):
        raise ValueError("trusted public round manifest is missing")
    rejected = manifest.get("rejected", frozenset())
    allowed = manifest["rounds"] | rejected
    files = sorted(path for path in root.rglob("*.rec") if path.is_file())
    if not files:
        raise ValueError("no round files in the public replay folder")
    paths = []
    for path in files:
        try:
            digest = _sha256_path(path)
        except OSError as exc:
            raise ValueError(f"round file {path.name} could not be read for verification") from exc
        if digest not in allowed:
            raise ValueError(f"round file {path.name} is not in the trusted public round manifest; refusing to label it public")
        if digest not in rejected:
            paths.append(path)
    if not paths:
        raise ValueError("no round files in the public replay folder")
    return paths


def rules_digest(manifest_digest: str | None = None) -> str:
    """Changes whenever labels, cohorts, builds, calibration, side/phase/filter or corpus rules change."""
    if manifest_digest is None:
        manifest_digest = load_manifest()["digest"]
    calibration = {f"{build}/{layout}": list(counts)
                   for (build, layout), counts in sorted(ge.HEADER_ROLE_CALIBRATION.items())}
    data = json.dumps([
        SCHEMA, AGGREGATE_VERSION, SIDE_JOIN_VERSION, PHASE_RULE_VERSION, list(FILTER_FIELDS),
        ge.RULES, {key: sorted(value) for key, value in ge.COHORTS.items()}, sorted(ge.BUILDS),
        ge.MARKER_VERSION, ge.CALIBRATION_VERSION, ge.CALIBRATION_MIN_LINKS, calibration,
        extract.PREP_SECONDS, CELL_METRES, SHEET, LIMITS, manifest_digest,
    ], sort_keys=True, default=list)
    return hashlib.sha256(data.encode()).hexdigest()[:12]


# ---------------------------------------------------------------- per round


def scan_round(job):
    """One league file -> its timed, roster-linked observations (no paths, no names)."""
    parser, path = job
    sha = None
    try:
        digest = hashlib.sha256()
        with open(path, "rb") as handle:
            for chunk in iter(lambda: handle.read(1 << 20), b""):
                digest.update(chunk)
        sha = digest.hexdigest()
        meta = json.loads(subprocess.run([parser, str(path)], capture_output=True, timeout=90, check=True).stdout)
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return dict(sha=sha, error="no frames")
        anchors = extract.parse_anchors(stream)
        fit = extract.clock_fit(anchors)
        timed = ge.usable_fit(fit) and not extract.has_extended_custom_clock(stream, meta, anchors)
        points = []
        if timed and meta.get("codeVersion") in ge.BUILDS:
            hits, _ = ge.observations(scene_probe.snapshot_records(stream, frames), meta["players"],
                                      build=meta["codeVersion"])
            points = ge.markers(hits, meta, fit)
        return dict(sha=sha, **round_row(meta, points, timed))
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError,
            RuntimeError, struct.error) as exc:
        return dict(error=type(exc).__name__, **({"sha": sha} if sha else {}))


def side_lookup(meta):
    """Map normalised parser operator and header role to attack/defense separately.

    The two namespaces stay separate because a marker carries the basis that
    says whether its operator came from the parser label or the header role.
    """
    teams = meta.get("teams") or []

    def side_of(player):
        index = player.get("teamIndex")
        role = (teams[index].get("role") or "") if isinstance(index, int) and 0 <= index < len(teams) else ""
        return {"a": "attack", "d": "defense"}.get(role[:1].lower())

    maps = {"parser": defaultdict(set), "role": defaultdict(set)}
    for player in meta.get("players") or []:
        side = side_of(player)
        operator = (player.get("operator") or {}).get("name")
        if isinstance(operator, str) and operator.strip():
            maps["parser"][ge.normalized(operator)].add(side)
        role = player.get("roleName")
        if isinstance(role, str) and role.strip():
            maps["role"][ge.normalized(role)].add(side)
    return {name: {key: next(iter(sides)) if len(sides) == 1 else None for key, sides in values.items()}
            for name, values in maps.items()}


def point_side(p, sides):
    operator = p.get("operator")
    key = ge.normalized(operator) if isinstance(operator, str) and operator.strip() else ""
    if not key:
        return None
    source = "role" if p.get("basis") == ge.HEADER_ROLE else "parser"
    return sides[source].get(key)


def round_row(meta, points, timed):
    """Join markers with the side of the player who owns the resolved operator. Pure function, tested."""
    sides = side_lookup(meta)
    map_info = meta.get("map") or {}
    map_name = map_info.get("name") if isinstance(map_info, dict) else None
    site = meta.get("site") or None
    rows = []
    for p in points:
        item = dict(t=p["time"], x=p["x"], y=p["y"], z=p["z"], label=p["label"],
                    operator=p["operator"], side=point_side(p, sides))
        if p.get("basis"):
            item["basis"] = p["basis"]
        rows.append(item)
    return dict(
        map=aim_engine.map_slug(map_name, [site]) or UNKNOWN_MAP, build=meta.get("codeVersion"),
        site=site, timed=bool(timed), points=rows)


# ---------------------------------------------------------------- aggregate


def aggregate(rows, *, now=None, manifest_digest=None):
    """Combine per-round rows. Duplicate recordings (same SHA-256) count once."""
    if manifest_digest is None:
        manifest_digest = load_manifest()["digest"]
    seen, failures = set(), Counter()
    maps = {}
    totals = Counter({"duplicate": 0, "attempted": 0, "rounds": 0, "failed": 0, "points": 0})
    for row in rows:
        sha = row.get("sha")
        if sha is not None and sha in seen:
            totals["duplicate"] += 1
            continue
        if sha is not None:
            seen.add(sha)
        totals["attempted"] += 1
        if "error" in row:
            failures[row["error"]] += 1
            totals["failed"] += 1
            continue
        totals["rounds"] += 1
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
            item = dict(
                round=index, label=p["label"], operator=p["operator"], side=p["side"], site=row.get("site"),
                phase="prep" if p["t"] < extract.PREP_SECONDS else "action",
                t=round(p["t"], 1), x=round(p["x"], 2), y=round(p["y"], 2), z=round(p["z"], 2))
            if p.get("basis"):
                item["basis"] = p["basis"]
            entry["points"].append(item)
        build["points"] += len(row["points"])
    out_maps = {}
    for slug, entry in sorted(maps.items()):
        out_maps[slug] = dict(
            title=map3d.MAPS[slug]["title"] if slug in map3d.MAPS else "Unrecognised map",
            rounds=entry["rounds"], timedRounds=entry["timedRounds"],
            roundsWithPoints=entry["roundsWithPoints"], sites=dict(sorted(entry["sites"].items())),
            sides=dict(sorted(entry["sides"].items())),
            builds=dict(sorted(entry["builds"].items())), points=entry["points"])
    totals["points"] = sum(len(e["points"]) for e in out_maps.values())
    return dict(
        schema=SCHEMA, aggregate=AGGREGATE_VERSION, rules=rules_digest(manifest_digest),
        manifest=manifest_digest, builtAt=now or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        source="verified public league replays (local collection)", limits=LIMITS, cellMetres=CELL_METRES,
        totals=dict(totals), failures=dict(failures), maps=out_maps)


def build(root, parser, cache_dir, *, jobs=4, progress=None, manifest=None):
    manifest_info = load_manifest(manifest)
    paths = verify_corpus(root, manifest_info)
    with ProcessPoolExecutor(jobs) as pool:
        rows = []
        for i, row in enumerate(pool.map(scan_round, [(str(parser), p) for p in paths], chunksize=4), 1):
            rows.append(row)
            if progress and i % 50 == 0:
                progress(i, len(paths))
    data = aggregate(rows, manifest_digest=manifest_info["digest"])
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


def _count(value):
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def _valid_point(p):
    return (isinstance(p, dict) and _count(p.get("round"))
            and isinstance(p.get("label"), str) and isinstance(p.get("operator"), str)
            and p.get("side") in (None, "attack", "defense")
            and (p.get("site") is None or isinstance(p.get("site"), str))
            and p.get("phase") in ("prep", "action")
            and all(isinstance(p.get(key), (int, float)) and not isinstance(p.get(key), bool)
                    and math.isfinite(p.get(key)) for key in ("t", "x", "y", "z"))
            and (p.get("basis") is None or isinstance(p.get("basis"), str)))


def _valid_cache(data):
    if any(key in data and not isinstance(data[key], str) for key in ("builtAt", "source")):
        return False
    if not isinstance(data.get("totals"), dict) or not isinstance(data.get("failures"), dict):
        return False
    if not all(_count(data["totals"].get(key)) for key in ("attempted", "rounds", "failed", "duplicate", "points")):
        return False
    if not all(isinstance(key, str) and _count(value) for key, value in data["failures"].items()):
        return False
    if not isinstance(data.get("rules"), str) or not isinstance(data.get("manifest"), str):
        return False
    if not isinstance(data.get("limits"), list) or not all(isinstance(item, str) for item in data["limits"]):
        return False
    maps = data.get("maps")
    if not isinstance(maps, dict):
        return False
    for slug, entry in maps.items():
        if not isinstance(slug, str) or not slug or not isinstance(entry, dict):
            return False
        if not isinstance(entry.get("title"), str):
            return False
        if not all(_count(entry.get(key)) for key in ("rounds", "timedRounds", "roundsWithPoints")):
            return False
        for key in ("sites", "sides"):
            if not isinstance(entry.get(key), dict) or not all(
                    isinstance(name, str) and _count(value) for name, value in entry[key].items()):
                return False
        builds = entry.get("builds")
        if not isinstance(builds, dict) or not all(
                isinstance(build, str) and isinstance(coverage, dict)
                and all(_count(coverage.get(key)) for key in ("rounds", "timedRounds", "roundsWithPoints", "points"))
                for build, coverage in builds.items()):
            return False
        points = entry.get("points")
        if not isinstance(points, list) or not all(_valid_point(point) for point in points):
            return False
    return True


def load(cache_dir):
    """The aggregate with ``status``: ``ready``, ``stale`` (older rules/corpus) or ``unavailable``."""
    try:
        manifest_info = load_manifest()
    except ValueError as exc:
        return empty_state(f"The trusted public round manifest is unavailable ({exc}). "
                           "The typical-setups cache cannot be verified.", "manifest_unavailable")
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
    if not isinstance(data.get("manifest"), str) or not re.fullmatch(r"[0-9a-f]{64}", data["manifest"]):
        return empty_state("The typical-setups file was not built against the trusted public round manifest. "
                           "Rebuild it with `python typical_setups.py build`.", "unverified")
    if not _valid_cache(data):
        return empty_state("The typical-setups file is malformed. Rebuild it with "
                           "`python typical_setups.py build`.", "malformed")
    stale = data.get("manifest") != manifest_info["digest"] or data.get("rules") != rules_digest(manifest_info["digest"])
    data["status"] = "stale" if stale else "ready"
    if stale:
        data["reason"] = "Built with older gadget rules, aggregate/filter settings or public corpus manifest. Rebuild for current data."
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
    floor band, no usable geometry or outside the sheet keeps its world position
    and gets ``floor=None`` with ``u=None`` and ``v=None`` (the Off plan tab).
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
                floor, u, v = None, None, None
            if floor and (u is None or v is None or not (0 <= u <= SHEET[0] and 0 <= v <= SHEET[1])):
                floor, u, v = None, None, None
        out.append(dict(p, floor=floor["name"] if floor else None, u=u, v=v))
    return floors, out


def map_view(data, slug):
    """One map's payload, or ``None`` when the aggregate has no such map."""
    entry = data.get("maps", {}).get(slug)
    if entry is None:
        return None
    floors, points = project(slug, entry["points"])
    head = {k: v for k, v in data.items() if k != "maps"}
    body = {k: v for k, v in entry.items() if k not in ("points", "floors")}
    return head | dict(slug=slug, **body, points=points, floors=floors, sheet=list(SHEET))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="command", required=True)
    b = sub.add_parser("build", help="scan the verified public league replays and write the app cache file")
    b.add_argument("--root", type=Path, default=public_root())
    b.add_argument("--parser", type=Path, default=app_paths.parser_path())
    b.add_argument("--cache-dir", type=Path, default=app_paths.cache_dir())
    b.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args(argv)
    if not args.root.is_dir():
        ap.error(f"no public replay folder at {args.root}. See docs/research/PUBLIC_REPLAYS.md.")
    try:
        data = build(args.root, args.parser.resolve(strict=True), args.cache_dir, jobs=args.jobs,
                     progress=lambda done, total: print(f"{done}/{total}", flush=True))
    except ValueError as exc:
        ap.error(str(exc))
    print(json.dumps(dict(totals=data["totals"], failures=data["failures"]), indent=1))


if __name__ == "__main__":
    main()
