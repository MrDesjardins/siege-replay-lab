"""Audit published Map3D registration against every cached local replay track.

The builder fits ``research/map3d/<slug>.json`` from the same native position
cache that this tool reads (``out/map3d/tracks/<match>.json``), so a fit is only
as good as the matches it saw.  This audit measures the *published* artifact on
every cached match of its map, including matches that were recorded after the
fit, and reports where tracks disagree with the blueprint geometry:

* ``crossingsPer1000`` - same-player 5 Hz steps on one published floor band that
  properly cross a published solid wall centerline, per 1000 such steps.
* ``insideRatio`` - defender samples during preparation that land inside their
  floor's published footprint (builder ``metrics()`` semantics: a defender on a
  band with no sheet counts as a miss, roof defenders are excluded).
* ``spawnOutsideRatio`` - attacker samples in the first seconds of the action
  phase that land outside every published footprint.
* ``bandCoverage`` - share of samples at an elevation covered by no published
  floor band, plus per-floor sample counts.
* ``fittedOn`` - whether the match is listed in ``registration.matches``.

The thresholds are fixed constants in this file and are applied unchanged, so a
run with more matches cannot quietly move the goalposts.  Output goes to
``out/map3d/alignment-audit.json`` and ``out/map3d/alignment-audit.md``.

Usage:
    python research/map3d/audit_alignment.py                 # cached tracks only
    python research/map3d/audit_alignment.py --decode        # decode missing replay folders first
    python research/map3d/audit_alignment.py --slug chalet   # one map
"""
from __future__ import annotations

import argparse
import datetime as _dt
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
for p in (str(HERE), str(ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

import map3d  # noqa: E402
import collect_tracks  # noqa: E402
import build_map3d as builder  # noqa: E402

PREP_SECONDS = builder.PREP_SECONDS
SPAWN_SECONDS = builder.SPAWN_SECONDS

AUDIT_SCHEMA = "map3d-alignment-audit/2"
CACHE = collect_tracks.CACHE
OUT_DIR = ROOT / "out" / "map3d"
DEFAULT_REPLAYS = collect_tracks.DEFAULT_REPLAYS

# Step definition.  5 Hz tracks; a longer jump is a gap, never a straight line.
MAX_STEP_SECONDS = 0.5
MIN_STEP_M = 0.02

# Pre-set verdict gates (2026-12-13).  Do not tune these after seeing results.
CROSSINGS_FLAG = 25.0          # crossings per 1000 steps on any match
UNSEEN_RATE_FACTOR = 1.5       # unseen match vs mean of the fitted matches
UNSEEN_RATE_MIN = 15.0         # ... and above this absolute rate
INSIDE_FLAG = 0.90             # defender-preparation insideRatio
MIN_UNSEEN_MATCHES = 2  # comparison cohort when the two fits used different matches
UNBANDED_FLAG = 0.05           # share of samples in no published floor band

WALL_CELL_M = 2.0


# ---------------------------------------------------------------------------
# Pure geometry / filtering helpers (unit-tested without replays)
# ---------------------------------------------------------------------------

def band_index(z: float, floors) -> int | None:
    """Index into ``floors`` whose ``zBand`` contains ``z`` (half-open), else None."""
    for i, floor in enumerate(floors):
        band = floor.get("zBand")
        if band and band[0] is not None and band[1] is not None and band[0] <= z < band[1]:
            return i
    return None


def step_ok(t0: float, x0: float, y0: float, z0: float,
            t1: float, x1: float, y1: float, z1: float, floors,
            *, max_gap: float = MAX_STEP_SECONDS, min_step: float = MIN_STEP_M) -> bool:
    """One countable same-player step: ordered, timely, long enough, same floor."""
    dt = t1 - t0
    if not (0.0 < dt <= max_gap):
        return False
    if math.hypot(x1 - x0, y1 - y0) < min_step:
        return False
    b0 = band_index(z0, floors)
    if b0 is None:
        return False
    return b0 == band_index(z1, floors)


def segments_properly_cross(p, q, r, s, *, eps: float = 1e-9) -> bool:
    """True when open segment pq crosses open segment rs at an interior point.

    Endpoint touches, collinear overlap and a step that merely runs along a wall
    centerline do not count: a crossing is evidence the track moved through the
    wall, whereas a touch is not.
    """
    rx, ry = q[0] - p[0], q[1] - p[1]
    sx, sy = s[0] - r[0], s[1] - r[1]
    denom = rx * sy - ry * sx
    if abs(denom) < eps:
        return False
    qpx, qpy = r[0] - p[0], r[1] - p[1]
    t = (qpx * sy - qpy * sx) / denom
    u = (qpx * ry - qpy * rx) / denom
    return eps < t < 1.0 - eps and eps < u < 1.0 - eps


def _on_segment(x, y, ax, ay, bx, by, eps=1e-9):
    cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
    if abs(cross) > eps:
        return False
    return (min(ax, bx) - eps <= x <= max(ax, bx) + eps
            and min(ay, by) - eps <= y <= max(ay, by) + eps)


def point_in_polygon(x: float, y: float, polygon) -> bool:
    """Even-odd point-in-polygon; a point on the boundary counts as inside."""
    n = len(polygon)
    if n < 3:
        return False
    inside = False
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if _on_segment(x, y, xi, yi, xj, yj):
            return True
        if (yi > y) != (yj > y):
            x_cross = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < x_cross:
                inside = not inside
        j = i
    return inside


def point_inside_any(x: float, y: float, polygons) -> bool:
    return any(point_in_polygon(x, y, poly) for poly in polygons if len(poly) >= 3)


class WallIndex:
    """Solid wall centerlines per floor, with a coarse grid for fast queries."""

    def __init__(self, floors, cell: float = WALL_CELL_M):
        self.cell = cell
        self.floors = []
        self.grids = []
        for floor in floors:
            walls = []
            grid: dict[tuple[int, int], list[int]] = {}
            for wall in floor.get("walls", []):
                if wall.get("kind") != "solid":
                    continue
                ax, ay = wall["a"]
                bx, by = wall["b"]
                entry = (ax, ay, bx, by,
                         min(ax, bx), max(ax, bx), min(ay, by), max(ay, by))
                idx = len(walls)
                walls.append(entry)
                for cx in range(int(math.floor(entry[4] / cell)), int(math.floor(entry[5] / cell)) + 1):
                    for cy in range(int(math.floor(entry[6] / cell)), int(math.floor(entry[7] / cell)) + 1):
                        grid.setdefault((cx, cy), []).append(idx)
            self.floors.append(walls)
            self.grids.append(grid)

    def crosses(self, floor: int, x0, y0, x1, y1) -> bool:
        """True when the step crosses any solid centerline on that floor (counted once)."""
        if not (0 <= floor < len(self.floors)) or not self.floors[floor]:
            return False
        cell = self.cell
        minx, maxx = (x0, x1) if x0 <= x1 else (x1, x0)
        miny, maxy = (y0, y1) if y0 <= y1 else (y1, y0)
        grid = self.grids[floor]
        seen: set[int] = set()
        walls = self.floors[floor]
        for cx in range(int(math.floor(minx / cell)), int(math.floor(maxx / cell)) + 1):
            for cy in range(int(math.floor(miny / cell)), int(math.floor(maxy / cell)) + 1):
                for idx in grid.get((cx, cy), ()):
                    if idx in seen:
                        continue
                    seen.add(idx)
                    ax, ay, bx, by, wx0, wx1, wy0, wy1 = walls[idx]
                    if wx1 < minx or wx0 > maxx or wy1 < miny or wy0 > maxy:
                        continue
                    if segments_properly_cross((x0, y0), (x1, y1), (ax, ay), (bx, by)):
                        return True
        return False


def similarity_from_registration(doc: dict, floor: dict | None = None) -> builder.Similarity:
    """Rebuild the builder's ``Similarity`` from a published ``pixelToWorld``."""
    return builder.similarity_from_published({"registration": {"pixelToWorld": map3d.floor_matrix(doc, floor)}})


class FootprintSet:
    """Published footprints, preferring the builder's own raster masks.

    ``insideRatio`` in the builder samples a 2 px-downsampled footprint mask
    derived from the sheet ink, not the simplified outline polygon stored in the
    artifact.  Testing the polygon near a wall can differ by about a point, which
    matters at the 0.90 gate, so when the blueprint sheets are installed this
    re-extracts them exactly as ``build_map3d`` does.  Without sheets it falls
    back to the published footprint parts and records ``mode: polygon``.
    """

    def __init__(self, slug: str, doc: dict, use_sheets: bool = True):
        self.floors = doc.get("floors", [])
        self.polygons = [floor.get("footprintParts") or [floor.get("footprint", [])]
                         for floor in self.floors]
        self.mode = "polygon"
        self.scorer = None
        self.similarities = []
        if not use_sheets:
            return
        try:
            self._load_sheets(slug, doc)
        except Exception as exc:  # noqa: BLE001 - fall back, and say so in the report
            print(f"  ! {slug}: sheet footprints unavailable ({exc!r}); using polygons", flush=True)

    def _load_sheets(self, slug: str, doc: dict) -> None:
        spec = map3d.MAPS[slug]
        m_per_px = doc["registration"]["metersPerPixel"]
        sheets = []
        for num, _name in spec["sheets"]:
            path = builder.BLUEPRINTS / f"{slug}-{num}.jpg"
            if not path.is_file():
                raise FileNotFoundError(path.name)
            sheet = builder.extract_sheet(
                path, trace_bounds=builder.TRACE_BOUNDS.get((slug, num)), m_per_px=m_per_px)
            if slug in builder.CALIBRATED_STROKES:
                builder.stylize_walls(sheet, *builder.CALIBRATED_STROKES[slug])
            sheets.append(sheet)
        scorer = builder.Scorer(sheets, sheets[0].w, sheets[0].h)
        if len(scorer.foot) != len(self.floors):
            raise ValueError("sheet and published floor counts differ")
        self.similarities = [similarity_from_registration(doc, floor) for floor in self.floors]
        self.scorer = scorer
        self.mode = "sheets"

    def inside(self, floor: int, x: float, y: float) -> bool:
        if self.scorer is not None and 0 <= floor < len(self.scorer.foot):
            u, v = self.similarities[floor].to_px(x, y)
            return bool(self.scorer.inside(self.scorer.foot[floor], u, v))
        return point_inside_any(x, y, self.polygons[floor])

    def outside_union(self, x: float, y: float) -> bool:
        if self.scorer is not None:
            return not any(self.scorer.inside(foot, *similarity.to_px(x, y))
                           for foot, similarity in zip(self.scorer.foot, self.similarities))
        return not any(point_inside_any(x, y, parts) for parts in self.polygons)


# ---------------------------------------------------------------------------
# Per-match audit
# ---------------------------------------------------------------------------

def _valid(sample) -> bool:
    return len(sample) >= 4 and not (sample[1] == 0 and sample[2] == 0)


def _mean(vals):
    return sum(vals) / len(vals) if vals else None


def audit_match(doc: dict, walls: WallIndex, footprints: FootprintSet,
                match_doc: dict, name: str | None = None) -> dict:
    """Measure one cached match against a published geometry document."""
    floors = doc.get("floors", [])
    roof = {i for i, floor in enumerate(floors) if floor.get("name") == "Roof"}

    samples = 0
    band_counts = {floor.get("name"): 0 for floor in floors}
    unbanded = 0
    steps = 0
    crossings = 0
    prep_n = prep_in = 0
    spawn_n = spawn_out = 0

    for rnd in match_doc.get("rounds", []):
        sides = rnd.get("players", {})
        for player, track in rnd.get("tracks", {}).items():
            side = sides.get(player)
            if not track:
                continue
            first_t = track[0][0]
            prev = None
            for sample in track:
                if not _valid(sample):
                    prev = None
                    continue
                t, x, y, z = sample[0], sample[1], sample[2], sample[3]
                samples += 1
                floor = band_index(z, floors)
                if floor is None:
                    unbanded += 1
                else:
                    band_counts[floors[floor].get("name")] = band_counts.get(
                        floors[floor].get("name"), 0) + 1

                if side == "Defense" and t <= PREP_SECONDS:
                    if floor is None:
                        prep_n += 1  # no sheet at this elevation: counts as outside
                    elif floor not in roof:
                        prep_n += 1
                        if footprints.inside(floor, x, y):
                            prep_in += 1
                if (side == "Attack" and t - first_t <= SPAWN_SECONDS
                        and t > PREP_SECONDS - 5.0):
                    spawn_n += 1
                    if footprints.outside_union(x, y):
                        spawn_out += 1

                if prev is not None and step_ok(prev[0], prev[1], prev[2], prev[3],
                                                t, x, y, z, floors):
                    steps += 1
                    b = band_index(z, floors)
                    if b is not None and walls.crosses(b, prev[1], prev[2], x, y):
                        crossings += 1
                prev = (t, x, y, z)

    match_name = name if name is not None else match_doc.get("match")
    return {
        "match": match_name,
        "samples": samples,
        "steps": steps,
        "crossings": crossings,
        "crossingsPer1000": round(1000.0 * crossings / steps, 2) if steps else None,
        "prepSamples": prep_n,
        "insideRatio": round(prep_in / prep_n, 4) if prep_n else None,
        "spawnSamples": spawn_n,
        "spawnOutsideRatio": round(spawn_out / spawn_n, 4) if spawn_n else None,
        "bandCoverage": round(1.0 - unbanded / samples, 4) if samples else None,
        "unbandedSamples": unbanded,
        "bandSamples": band_counts,
    }


# ---------------------------------------------------------------------------
# Verdicts
# ---------------------------------------------------------------------------

def map_verdict(status: str, matches, fitted_on, footprint_mode="sheets") -> dict:
    """Apply the pre-set gates to one map's per-match rows."""
    flags = []
    fitted_rates = [m["crossingsPer1000"] for m in matches
                    if m["match"] in fitted_on and m["crossingsPer1000"] is not None]
    fitted_mean = _mean(fitted_rates)
    for m in matches:
        rate = m["crossingsPer1000"]
        if rate is not None and rate > CROSSINGS_FLAG:
            flags.append({"code": "crossings", "match": m["match"],
                          "detail": f"{rate} > {CROSSINGS_FLAG} crossings/1000"})
        if (rate is not None and m["match"] not in fitted_on and fitted_mean is not None
                and rate > UNSEEN_RATE_FACTOR * fitted_mean and rate > UNSEEN_RATE_MIN):
            flags.append({"code": "unseen-rate", "match": m["match"],
                          "detail": f"{rate} > {UNSEEN_RATE_FACTOR} x fitted mean "
                                    f"{round(fitted_mean, 2)} and > {UNSEEN_RATE_MIN}"})
        inside = m["insideRatio"]
        if inside is not None and inside < INSIDE_FLAG:
            flags.append({"code": "inside", "match": m["match"],
                          "detail": f"{inside} < {INSIDE_FLAG}"})
        coverage = m["bandCoverage"]
        if coverage is not None and coverage < 1.0 - UNBANDED_FLAG:
            flags.append({"code": "band-coverage", "match": m["match"],
                          "detail": f"{(1.0 - coverage) * 100:.2f}% of samples outside every "
                                    f"published floor band"})
    approximate = status != "fitted"
    if approximate:
        flags.append({"code": "status", "match": None,
                      "detail": f"registration status is {status}"})
    gaps = [m["match"] for m in matches if m.get("roundGaps") or any(m[field] is None for field in
            ("crossingsPer1000", "insideRatio", "bandCoverage"))]
    sufficient = bool(matches) and not gaps
    provisional = footprint_mode != "sheets"
    label = "FLAG" if flags else "INSUFFICIENT" if not sufficient else "PROVISIONAL" if provisional else "OK"
    return {
        "label": label,
        "sufficientEvidence": sufficient,
        "incompleteMatches": gaps,
        "provisionalFootprints": provisional,
        "flagged": bool(flags),
        "flags": flags,
        "approximate": approximate,
        "fittedMeanCrossingsPer1000": round(fitted_mean, 2) if fitted_mean is not None else None,
    }


# ---------------------------------------------------------------------------
# Collection
# ---------------------------------------------------------------------------

def _cache_docs(cache: Path):
    docs, skipped = [], []
    for path in sorted(cache.glob("*.json")):
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(doc, dict) or not isinstance(doc.get("match"), str) or not isinstance(doc.get("rounds"), list):
                raise ValueError("expected a track cache with a match name and round list")
            docs.append((path, doc))
        except (OSError, ValueError) as exc:
            skipped.append({"file": path.name, "error": str(exc)})
            print(f"  ! skipping unreadable track cache {path.name}: {exc!r}", flush=True)
    return docs, skipped


def collect_missing(replays: Path, parser: Path, cache: Path):
    """Decode missing or stale folders; return decoded and per-folder failures."""
    decoded, failed = [], []
    if not replays.is_dir():
        return decoded, failed
    existing, _ = _cache_docs(cache)
    docs_by_name = {doc.get("match"): (path, doc) for path, doc in existing}
    folders = collect_tracks.replay_folders(replays)
    try:
        parser_hash = collect_tracks._sha256(parser) if folders else None
    except OSError as exc:
        return decoded, [{"match": folder.name, "error": str(exc)} for folder in folders]
    for match_dir in folders:
        expected = cache / f"{match_dir.name}.json"
        cached = docs_by_name.get(match_dir.name)
        try:
            source = collect_tracks.source_manifest(match_dir, parser, parser_hash=parser_hash)
            if cached and cached[0] == expected and collect_tracks.current_cache(cached[1], match_dir.name, source):
                continue
            target = collect_tracks.collect(match_dir, parser, force=True, cache=cache, source=source)
            if target != expected or not expected.is_file():
                raise OSError(f"decoder did not write {expected}")
            decoded.append(match_dir.name)
        except Exception as exc:  # noqa: BLE001 - report and continue
            failed.append({"match": match_dir.name, "error": repr(exc)})
    return decoded, failed


def build_audit(cache: Path = CACHE, maps_dir: Path = HERE, slug_filter=None,
                 use_sheets: bool = True, replays: Path | None = None, decode_failures=()) -> dict:
    docs, skipped = _cache_docs(cache)
    failed = {item["match"] for item in decode_failures}
    docs = [(path, doc) for path, doc in docs if path.stem not in failed]
    published = {}
    unresolved = []
    for path, track_doc in docs:
        slug = track_doc.get("slug") or map3d.slug_for_native(track_doc.get("map"))
        if slug is None:
            unresolved.append({"match": track_doc.get("match", path.stem),
                               "map": track_doc.get("map"),
                               "decodedRounds": len(track_doc["rounds"])})
            continue
        published.setdefault(slug, []).append((path, track_doc))

    report = {
        "schema": AUDIT_SCHEMA,
        "generated": _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%d"),
        "cache": {"path": str(cache), "exists": cache.is_dir(), "tracks": len(docs),
                  "maps": len(published), "skipped": skipped, "decodeFailures": list(decode_failures),
                  "roundGaps": [{"match": doc["match"], **row} for _, doc in docs
                                for row in doc.get("roundCoverage", []) if row["status"] != "decoded"]},
        "thresholds": {
            "crossingsPer1000": CROSSINGS_FLAG,
            "unseenRateFactor": UNSEEN_RATE_FACTOR,
            "unseenRateMin": UNSEEN_RATE_MIN,
            "insideRatio": INSIDE_FLAG,
            "unbandedShare": UNBANDED_FLAG,
            "maxStepSeconds": MAX_STEP_SECONDS,
            "minStepM": MIN_STEP_M,
        },
        "unresolvedMapLabels": unresolved,
        "maps": {},
    }
    if replays is not None:
        folders = collect_tracks.replay_folders(replays)
        current = {p.name for p in folders}
        cached = {p.stem for p, _ in docs}
        report["replays"] = {"path": str(replays), "exists": replays.is_dir(),
                             "folders": len(folders), "files": sum(
                                 rec.is_file() for p in folders for rec in p.glob("*.rec")),
                             "missingCaches": sorted(current - cached),
                             "unversionedCaches": sorted(p.stem for p, doc in docs
                                                         if p.stem in current and not doc.get("source")),
                             "cacheOnly": sorted(cached - current) if replays.is_dir() else None}

    for slug in sorted(slug_filter or published):
        geometry_path = maps_dir / f"{slug}.json"
        if not geometry_path.is_file():
            report["maps"][slug] = {
                "status": "missing",
                "error": f"no published geometry at {geometry_path.name}",
                "matches": [],
            }
            continue
        doc = json.loads(geometry_path.read_text(encoding="utf-8"))
        reg = doc.get("registration", {})
        fitted_on = list(reg.get("matches") or [])
        walls = WallIndex(doc.get("floors", []))
        footprints = FootprintSet(slug, doc, use_sheets=use_sheets)
        rows = []
        for _path, track_doc in published.get(slug, []):
            row = audit_match(doc, walls, footprints, track_doc)
            row["roundGaps"] = [r["file"] for r in track_doc.get("roundCoverage", []) if r["status"] != "decoded"]
            row["sourceAvailable"] = None if replays is None else _path.stem in current
            row["source"] = track_doc.get("source")
            rows.append(row)
        rows.sort(key=lambda r: r["match"])
        report["maps"][slug] = {
            "status": reg.get("status"),
            "publishedMetrics": reg.get("metrics"),
            "registrationDetails": reg.get("details") or {},
            "publishedMatches": fitted_on,
            "fitSources": reg.get("fitSources") or {},
            "bandedFloors": [floor["name"] for floor in doc["floors"] if floor.get("zBand")],
            "footprintMode": footprints.mode,
            "matches": rows,
            "cohortMeanCrossingsPer1000": _mean([row["crossingsPer1000"] for row in rows
                                                 if row["crossingsPer1000"] is not None]),
            "verdict": map_verdict(reg.get("status"), rows, set(fitted_on), footprints.mode),
        }
    return report


def source_revision(source) -> dict | None:
    """What identifies decoded tracks: replay files, parser and extractor.

    The parser's path and the sampling label differ between an import and a
    direct decode of the same files, so they are left out.
    """
    if not isinstance(source, dict) or not source.get("records"):
        return None
    return {key: source.get(key) for key in ("extractor", "parserSha256", "records")}


def compare_candidate(base: dict, trial: dict) -> dict:
    """Relative gates on an identical match cohort, independent of audit flags.

    Two fits on the same matches are compared on all of them and on one shared
    training-only holdout. Fits on different matches have no shared holdout, so
    the mean is scored only on matches that neither fit used, and at least
    ``MIN_UNSEEN_MATCHES`` of those are required. Per-match regressions count on
    every comparable match in both cases.
    """
    failures = []
    before = {r["match"]: r for r in base.get("matches", [])}
    after = {r["match"]: r for r in trial.get("matches", [])}
    if (not before or before.keys() != after.keys() or len(before) != len(base.get("matches", [])) or
            len(after) != len(trial.get("matches", []))):
        failures.append("missing or different match cohort")
    if base.get("footprintMode") != "sheets" or trial.get("footprintMode") != "sheets":
        failures.append("both artifacts require sheet-backed footprints")
    pairs = []
    fields = ("crossingsPer1000", "insideRatio", "bandCoverage")
    for name in sorted(before.keys() & after.keys()):
        a, b = before[name], after[name]
        if (a.get("roundGaps") or b.get("roundGaps") or
                # The game deletes old replays; hashes recorded at decode time still identify one.
                any(row.get("sourceAvailable") is False and not source_revision(row.get("source")) for row in (a, b)) or
                any(row.get(field) is None for row in (a, b) for field in fields)):
            failures.append(f"{name}: incomplete evidence")
            continue
        pairs.append((a, b))
        if b["crossingsPer1000"] > a["crossingsPer1000"] + 0.5:
            failures.append(f"{name}: crossings rose by more than 0.5/1000")
        if b["insideRatio"] < a["insideRatio"] - 0.002 - 1e-9:
            failures.append(f"{name}: prep containment fell by more than 0.002")
        if b["bandCoverage"] < a["bandCoverage"]:
            failures.append(f"{name}: band coverage fell")
    base_inputs, trial_inputs = (set(entry.get("publishedMatches", [])) for entry in (base, trial))
    unseen_mode = bool(base_inputs) and base_inputs != trial_inputs
    scored = [(a, b) for a, b in pairs
              if not unseen_mode or a["match"] not in base_inputs | trial_inputs]
    if unseen_mode and len(scored) < MIN_UNSEEN_MATCHES:
        failures.append(f"needs at least {MIN_UNSEEN_MATCHES} matches that neither fit used; found {len(scored)}")
    old_mean = _mean([a["crossingsPer1000"] for a, _ in scored])
    new_mean = _mean([b["crossingsPer1000"] for _, b in scored])
    if old_mean is None or new_mean >= old_mean:
        failures.append("mean crossings did not fall on the comparable cohort")
    rank = {"unregistered": 0, "approximate": 1, "fitted": 2}
    if (base.get("status") not in rank or trial.get("status") not in rank or
            rank[trial["status"]] < rank[base["status"]]):
        failures.append("missing or downgraded registration status")
    if not base.get("bandedFloors") or not set(base["bandedFloors"]) <= set(trial.get("bandedFloors", [])):
        failures.append("at least one previously banded floor lost its band")
    for label, entry in (("candidate", trial), ("baseline", base)):
        # With different fits the baseline's match names are enough to exclude its inputs.
        if label == "baseline" and (len(pairs) < 2 or unseen_mode):
            continue
        sources = entry.get("fitSources", {})
        inputs = set(entry.get("publishedMatches", []))
        if not inputs or inputs != sources.keys() or any(
                name not in after or not source_revision(after[name].get("source")) or
                source_revision(sources[name]) != source_revision(after[name]["source"])
                for name in inputs):
            failures.append(f"{label} fit inputs do not match the audited replay revisions")
    if len(pairs) > 1 and not unseen_mode:
        old, new = (entry.get("publishedMetrics") or {} for entry in (base, trial))
        old_details, new_details = (entry.get("registrationDetails", {}) for entry in (base, trial))
        holdout = new_details.get("heldOutMatch")
        score = new.get("heldOutInsideRatio")
        if (holdout not in trial.get("publishedMatches", []) or new_details.get("heldOutMethod") != builder.HOLDOUT_METHOD or
                score is None or score < builder.FITTED_HELD_OUT):
            failures.append("candidate needs a comparable training-only holdout of at least 0.85")
        if (old.get("heldOutInsideRatio") is None or old_details.get("heldOutMethod") != builder.HOLDOUT_METHOD or
                old_details.get("heldOutMatch") != holdout or
                set(base.get("publishedMatches", [])) != set(trial.get("publishedMatches", []))):
            failures.append("baseline needs the same measured training-only holdout")
        elif score is None or score < old["heldOutInsideRatio"]:
            failures.append("holdout containment fell")
    return {"accepted": not failures, "failures": failures, "comparableMatches": [a["match"] for a, _ in pairs],
            "basis": "unseen" if unseen_mode else "shared-holdout", "scoredMatches": [a["match"] for a, _ in scored],
            "meanBefore": old_mean, "meanAfter": new_mean, "absoluteVerdict": trial.get("verdict"),
            "eligibleSteps": [{"match": a["match"], "before": a["steps"], "after": b["steps"]} for a, b in pairs]}


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------

def _fmt(value, digits=4):
    if value is None:
        return "-"
    if isinstance(value, float):
        return f"{value:.{digits}f}"
    return str(value)


def render_markdown(report: dict) -> str:
    lines = [
        "# Map3D alignment audit",
        "",
        f"Generated {report['generated']} against the selected geometry artifacts. Method and gates: "
        "[Map3D](../../docs/research/MAP3D.md#alignment-audit-2026-12-13).",
        "",
    ]
    cache = report.get("cache") or {}
    if cache:
        lines.append(f"Cache `{cache['path']}`: {cache['tracks']} readable files across {cache['maps']} maps.")
        if not cache["exists"]:
            lines.append("- Cache directory does not exist.")
        for item in cache["skipped"]:
            lines.append(f"- Skipped `{item['file']}`: {item['error']}")
        for item in cache.get("decodeFailures", []):
            lines.append(f"- Decode failed for `{item['match']}`: {item['error']}")
        for item in cache["roundGaps"]:
            detail = f": {item['error']}" if item.get("error") else ""
            lines.append(f"- `{item['file']}`: {item['status']}{detail}")
        lines.append("")
    if inventory := report.get("replays"):
        if inventory["exists"]:
            lines.append(f"Replay inventory: {inventory['folders']} folders, {inventory['files']} files; "
                         f"{len(inventory['cacheOnly'])} cache-only matches.")
            for name in inventory["missingCaches"]:
                lines.append(f"- No readable cache for `{name}`.")
            if inventory["unversionedCaches"]:
                lines.append(f"- {len(inventory['unversionedCaches'])} current caches have no source revision.")
        else:
            lines.append("Replay root unavailable; current folder coverage could not be checked.")
        lines.append("")
    if not any(entry.get("matches") for entry in report["maps"].values()):
        lines += ["**Insufficient evidence: no cached matches could be audited for the selected scope.**", ""]
    lines += [
        "## Verdict per map",
        "",
        "| Map | Status | Matches | Fitted on | Footprints | Mean crossings/1000 | Verdict |",
        "|---|---|---:|---:|---|---:|---|",
    ]
    for slug, entry in report["maps"].items():
        if entry.get("error"):
            lines.append(f"| {slug} | missing | 0 | 0 | - | - | {entry['error']} |")
            continue
        rows = entry["matches"]
        verdict = entry["verdict"]
        flags = sorted({f["code"] for f in verdict["flags"]})
        if not verdict["sufficientEvidence"]:
            flags.append("incomplete evidence")
        if verdict["provisionalFootprints"]:
            flags.append("provisional footprints")
        label = verdict["label"] + (f": {', '.join(flags)}" if flags else "")
        mean = entry["cohortMeanCrossingsPer1000"]
        lines.append(
            f"| {slug} | {entry['status']} | {len(rows)} | {len(entry['publishedMatches'])} "
            f"| {entry.get('footprintMode', '-')} | {_fmt(mean, 2)} | {label} |")
    if report["unresolvedMapLabels"]:
        lines += ["", "Unresolved map labels (not audited):", ""]
        for item in report["unresolvedMapLabels"]:
            lines.append(f"- `{item['match']}`: `{item['map']}`")
    lines += ["", "## Per match", "",
              "| Map | Match | Fitted on | Samples | Steps | Crossings/1000 | "
              "Prep inside | Spawn outside | Band coverage |",
              "|---|---|---|---:|---:|---:|---:|---:|---:|"]
    for slug, entry in report["maps"].items():
        for m in entry.get("matches", []):
            fitted = "yes" if m["match"] in entry["publishedMatches"] else "no"
            lines.append(
                f"| {slug} | {m['match']} | {fitted} | {m['samples']} | {m['steps']} "
                f"| {_fmt(m['crossingsPer1000'], 2)} | {_fmt(m['insideRatio'])} "
                f"| {_fmt(m['spawnOutsideRatio'])} | {_fmt(m['bandCoverage'])} |")
    lines += ["", "## Flags", ""]
    any_flag = False
    for slug, entry in report["maps"].items():
        for flag in entry.get("verdict", {}).get("flags", []):
            any_flag = True
            where = flag["match"] or "(map)"
            lines.append(f"- **{slug}** `{where}` {flag['code']}: {flag['detail']}")
    if not any_flag:
        lines.append("- No threshold violations measured; see verdicts for evidence coverage.")
    if comparison := report.get("comparison"):
        lines += ["", "## Candidate comparison", "", "PASS" if comparison["accepted"] else "FAIL"]
        lines += [f"- {reason}" for reason in comparison["failures"]]
    lines.append("")
    return "\n".join(lines)


def write_outputs(report: dict, out_dir: Path = OUT_DIR) -> tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "alignment-audit.json"
    md_path = out_dir / "alignment-audit.md"
    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    md_path.write_text(render_markdown(report), encoding="utf-8")
    return json_path, md_path


def _default_parser() -> Path:
    """The patched parser the local corpus was decoded with, when it exists."""
    fixed = ROOT / "out" / "r6d-fixed.exe"
    return fixed if fixed.is_file() else ROOT / "r6d.exe"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cache", type=Path, default=CACHE)
    ap.add_argument("--replays", type=Path, default=DEFAULT_REPLAYS)
    ap.add_argument("--parser", type=Path, default=_default_parser())
    ap.add_argument("--decode", action="store_true",
                    help="refresh missing, legacy, or stale caches from current replay files first")
    ap.add_argument("--slug", action="append", default=[], metavar="SLUG",
                    help="audit only this map (repeatable)")
    ap.add_argument("--no-sheets", action="store_true",
                    help="test the stored outline polygons instead of re-extracting sheet footprints")
    ap.add_argument("--geometry-dir", type=Path, default=HERE,
                    help="directory holding the <slug>.json artifacts to audit (default: research/map3d)")
    ap.add_argument("--baseline-dir", type=Path,
                    help="compare one --slug against this baseline, using the same cache and sheet masks")
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    args = ap.parse_args(argv)
    if args.baseline_dir and (len(args.slug) != 1 or args.no_sheets or not args.decode or
                              args.baseline_dir.resolve() == args.geometry_dir.resolve()):
        ap.error("comparison requires --decode, one --slug and distinct baseline and geometry directories with sheets")

    if args.decode:
        decoded, failed = collect_missing(args.replays, args.parser, args.cache)
        print(f"decoded {len(decoded)} matches; {len(failed)} failed", flush=True)
        for item in failed:
            print(f"  ! {item['match']}: {item['error']}", flush=True)
    else:
        failed = []

    report = build_audit(args.cache, args.geometry_dir, set(args.slug) or None,
                         use_sheets=not args.no_sheets, replays=args.replays, decode_failures=failed)
    if args.baseline_dir:
        slug, = args.slug
        baseline = build_audit(args.cache, args.baseline_dir, {slug}, replays=args.replays, decode_failures=failed)
        comparison = compare_candidate(baseline["maps"][slug], report["maps"][slug])
        if (failed or not report["replays"]["folders"] or report["replays"]["missingCaches"] or
                report["replays"]["unversionedCaches"] or report["cache"]["skipped"] or
                # A match with no decoded round holds no evidence for any map; the report still lists it.
                any(item["decodedRounds"] for item in report["unresolvedMapLabels"])):
            comparison["failures"].append("current replay cache coverage is unverified or incomplete")
            comparison["accepted"] = False
        report["comparison"] = comparison
    json_path, md_path = write_outputs(report, args.out)
    print(f"wrote {json_path} and {md_path}", flush=True)
    if not any(entry.get("matches") for entry in report["maps"].values()):
        print("Insufficient evidence: no cached matches in scope.")

    print(f"\n{'map':13s} {'status':12s} {'matches':>7s} {'mean/1000':>9s} verdict")
    for slug, entry in report["maps"].items():
        if entry.get("error"):
            print(f"{slug:13s} {'missing':12s} {0:7d} {'-':>9s} {entry['error']}")
            continue
        verdict = entry["verdict"]
        mean = entry["cohortMeanCrossingsPer1000"]
        print(f"{slug:13s} {str(entry['status']):12s} {len(entry['matches']):7d} "
              f"{_fmt(mean, 2):>9s} {verdict['label']}")
    if args.baseline_dir:
        comparison = report["comparison"]
        print(f"Candidate comparison: {'PASS' if comparison['accepted'] else 'FAIL'}")
        for failure in comparison["failures"]:
            print(f"  - {failure}")
        return 0 if comparison["accepted"] else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
