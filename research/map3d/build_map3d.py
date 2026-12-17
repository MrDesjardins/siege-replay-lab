"""Build stylized 3D map geometry from blueprint sheets and register it to native coordinates.

Usage:
    python research/map3d/build_map3d.py            # all maps
    python research/map3d/build_map3d.py coastline  # one map

Steps per map (see README.md):
1. ``collect_tracks`` decodes every local replay of the map (cached in ``out/map3d/tracks``).
2. ``extract.extract_sheet`` turns each blueprint sheet into wall boxes, hatches and a footprint.
3. Floor bands come from peaks of the native z histogram.
4. A similarity transform (8 axis orientations x scale x translation, then small rotation)
   is fitted so defender preparation samples land inside the footprint, attacker spawn
   samples land outside it, and consecutive positions do not cross solid walls.
5. ``research/map3d/<slug>.json`` (schema map3d/1), ``preview_<slug>.svg`` and pixel-space
   overlay PNGs in ``out/map3d/`` are written.

Build-time dependencies: ffmpeg/ffprobe on PATH, r6d.exe (only for matches not cached).

Options for identification and automation:
    --match NAME     use only these cached matches, whatever map label they carry
                     (fit an unidentified ``Map(<id>)`` match against a candidate map)
    --trial DIR      write the JSON, preview and overlays to DIR instead of publishing
    --no-scan        don't decode uncached replays; use the track cache only
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys
import time
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
for p in (str(HERE), str(ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

import map3d  # noqa: E402
import collect_tracks  # noqa: E402
from extract import extract_sheet, rasterize_walls, stylize_walls  # noqa: E402
from windows import wall_spans  # noqa: E402
from imaging import decode_rgb, encode_png  # noqa: E402

BLUEPRINTS = ROOT / "ui" / "public" / "blueprints"
OUT_DIR = HERE
DEBUG_DIR = ROOT / "out" / "map3d"
PREP_SECONDS = 45.0
SPAWN_SECONDS = 6.0
FLOOR_SPACING = 3.5
ROOF_WALL_HEIGHT = 1.2
FOOT_STEP = 2            # footprint lookup grid (px)
COVER_PX = 10            # coverage cell (px)
# Only Kafe has a reported exterior interval supporting this fit term. The
# same motion can occur indoors on other maps (e.g. on a ladder).
CLIMB_FIT_MAPS = {"kafe"}
CLIMB_XY_TOL = 0.05
CLIMB_MIN_SECONDS = 1.5
CLIMB_MIN_RISE = 1.5
CLIMB_TRIM = 0.5          # drop samples within this of the climb's lowest/highest z (ledges)
CLIMB_MAX_GAP = 0.5
CLIMB_WEIGHT = 0.25
FITTED_INSIDE = 0.90
FITTED_WALLHIT = 0.05
FITTED_HELD_OUT = 0.85
HOLDOUT_METHOD = "training-only fit and floor bands"
RNG_SEED = 1234
# Orientation prior.  With the full search (8 orientations, free rotation) every
# map that reached the fitted thresholds (coastline, clubhouse, chalet) landed on
# a mirrored y axis (pixel v grows down, world y grows up) and rotation within
# +-1 deg, which is also 0 within the noise of the fit.  Blueprints and replays
# share one engine convention, so the default build fixes it; --search-orientations
# restores the full search for auditing.
CONVENTION = [(-1, 0)]
ALL_ORIENTATIONS = [(f, q) for f in (1, -1) for q in range(4)]
ORIENTATIONS = CONVENTION
FREE_ROTATION = False
# Wall-stroke width and minimum useful run (sheet pixels). These leave stylized
# wall widths of about 0.34–0.40 m at the observed blueprint scales.
CALIBRATED_STROKES = {
    "bank": (4, 4), "kanal": (5, 2), "lair": (2, 2), "oregon": (4, 4),
    "calypso": (4, 4), "nighthaven": (4, 4), "outback": (4, 4),
}
# On these sheets the same exterior props are rendered as near-white ink on
# successive elevations. Only trace the playable upper tower / harbour blocks.
TRACE_BOUNDS = {
    ("kanal", 1): (830, 380, 1210, 595),
    ("kanal", 5): (830, 380, 1210, 595),
    ("oregon", 4): (820, 165, 1040, 325),
    ("oregon", 5): (820, 165, 1040, 325),
}


# ---------------------------------------------------------------------------
# Native samples
# ---------------------------------------------------------------------------

def load_samples(slug: str, replays: Path | None, parser: Path, only=None, *, cache=None):
    """All cached native positions for ``slug``: list of per-match sample dicts.

    ``only`` (match names) selects those cached matches regardless of their map
    label instead, for fitting an unidentified match against a candidate map.
    """
    matches = []
    cache = collect_tracks.CACHE if cache is None else cache
    failed = set()
    if replays is not None and replays.is_dir() and not only:
        for match_dir in collect_tracks.replay_folders(replays):
            try:
                collect_tracks.collect(match_dir, parser, cache=cache)
            except Exception as exc:  # noqa: BLE001 - report and continue
                failed.add(match_dir.name)
                print(f"  ! could not refresh {match_dir.name}: {exc!r}", flush=True)
    for path in sorted(cache.glob("*.json")):
        if path.stem in failed:
            continue
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            print(f"  ! skipping unreadable cache {path.name}: {exc!r}", flush=True)
            continue
        if not isinstance(doc, dict) or not isinstance(doc.get("rounds"), list):
            continue
        if only:
            if doc.get("match") not in only:
                continue
        elif (doc.get("slug") or map3d.slug_for_native(doc.get("map"))) != slug:
            # ``slug`` is set by the server's auto-build when the map was
            # identified from bomb-site names rather than its native label.
            continue
        pts = []
        for round_index, rnd in enumerate(doc["rounds"]):
            # Older caches can have null round labels; the list still separates
            # rounds. Preserve the existing fit inputs for other maps.
            key = round_index if slug in CLIMB_FIT_MAPS else rnd["round"]
            sides = rnd.get("players", {})
            for name, track in rnd.get("tracks", {}).items():
                side = sides.get(name)
                first = track[0][0] if track else 0.0
                for t, x, y, z in track:
                    if x == 0 and y == 0:
                        continue
                    pts.append((key, name, side, t, x, y, z, t - first))
        if not pts:
            # A cached replay with no usable native position is not a fit input;
            # listing it as a fit match would overstate the evidence.
            continue
        matches.append({"match": doc["match"], "samples": pts, "source": doc.get("source")})
    return matches


def floor_bands(zs: list[float]):
    """Peaks of the z histogram merged within 2 m; edges at density valleys."""
    width = 0.2
    lo = math.floor(min(zs)) - 1.0
    hi = math.ceil(max(zs)) + 1.0
    n = int((hi - lo) / width) + 1
    hist = [0] * n
    for z in zs:
        hist[int((z - lo) / width)] += 1
    smooth = [sum(hist[max(0, i - 2):i + 3]) for i in range(n)]
    total = len(zs)
    peaks = [i for i in range(1, n - 1)
             if smooth[i] >= smooth[i - 1] and smooth[i] > smooth[i + 1] and smooth[i] >= 0.03 * total]
    peaks.sort(key=lambda i: -smooth[i])
    accepted: list[int] = []
    for i in peaks:
        if all(abs(i - j) * width >= 2.0 for j in accepted):
            accepted.append(i)
    accepted.sort()
    # Representative level: the strongest raw bin near the peak (walking surface).
    levels = []
    for i in accepted:
        j = max(range(max(0, i - 3), min(n, i + 4)), key=lambda k: hist[k])
        levels.append(round(lo + (j + 0.5) * width, 2))
    edges = [round(min(zs) - 0.5, 2)]
    for a, b in zip(accepted, accepted[1:]):
        v = min(range(a, b + 1), key=lambda k: (smooth[k], abs(k - (a + b) / 2)))
        edges.append(round(lo + (v + 0.5) * width, 2))
    edges.append(round(max(zs) + 0.5, 2))
    bands = []
    for k, level in enumerate(levels):
        bands.append({"z": level, "lo": edges[k], "hi": edges[k + 1],
                      "count": sum(1 for z in zs if edges[k] <= z < edges[k + 1])})
    return bands


def band_of(z: float, bands) -> int | None:
    for k, b in enumerate(bands):
        if b["lo"] <= z < b["hi"]:
            return k
    return None


def calibrated_layout(slug, zs):
    """Audited sheet assignment for maps whose sparse/split strata need review.

    Elevation cut points reflect the native histogram and blueprint levels; XY
    registration is still learned from the replays. A missing walking surface
    is left unassigned rather than bound to a broad neighbouring band.
    """
    bands = floor_bands(zs)
    n_sheets = len(map3d.MAPS[slug]["sheets"])
    mapping = {k: k for k in range(min(len(bands), n_sheets))}

    def split(lo, hi):
        peaks = Counter(round(z * 5) / 5 for z in zs if lo <= z < hi)
        return {"z": peaks.most_common(1)[0][0], "lo": lo, "hi": hi} if peaks else None

    if slug == "bank" and len(bands) == 4:
        # The lobby and exterior mezzanine paths are not on the 2F sheet.
        bands[1]["hi"] = bands[2]["lo"] = 2.0
    elif slug == "kanal" and len(bands) == 3:
        # The small basement is below the automatic peak threshold. Keep the
        # z≈5.6 landings with the 2F bridge; roof traffic is a separate stratum.
        low, high = bands[0]["lo"], bands[-1]["hi"]
        bands[0]["lo"] = -1.6
        bands[1]["hi"] = bands[2]["lo"] = 5.9
        bands[-1]["hi"] = 9.7
        mapping = {k: k + 1 for k in range(len(bands))}
        if basement := split(low, -1.6):
            # -2.2 m is the more populous outdoor approach; the 3.2 m-below-
            # origin walking surface is the one inside the sheet 1 basement.
            if walking_surface := split(low, -2.6):
                basement["z"] = walking_surface["z"]
            bands.insert(0, basement)
            mapping = {k: k for k in range(len(bands))}
        if roof := split(9.7, high):
            mapping[len(bands)] = 4
            bands.append(roof)
    elif slug == "oregon" and len(bands) == 3:
        # Upper tower/roof and rappel samples are not part of the 2F attic.
        # No reliable interior 3F walking peak appears in this local match.
        high = bands[-1]["hi"]
        bands[-1]["hi"] = 5.6
        if roof := split(9.0, high):
            mapping[len(bands)] = 4
            bands.append(roof)
    elif slug == "outback" and len(bands) == 2 and 35 <= bands[1]["z"] <= 36:
        # The 40.2 m roof peak is too sparse for automatic peak detection.
        # Keep it separate from the 35.7 m Laundry / Piano floor.
        if roof := split(38, bands[-1]["hi"]):
            bands[-1]["hi"] = 38
            mapping[len(bands)] = 2
            bands.append(roof)
    elif slug == "calypso" and len(bands) == 3 and 35 <= bands[1]["z"] <= 36:
        # Cigar Room / Pool is 2F. Defenders prepare there at z≈35.6 in
        # every cached round, with no observed basement walking peak.
        mapping = {k: k + 1 for k in range(len(bands))}
    for band in bands:
        band["count"] = sum(band["lo"] <= z < band["hi"] for z in zs)
    return bands, mapping


# ---------------------------------------------------------------------------
# Transform
# ---------------------------------------------------------------------------

class Similarity:
    """pixel = s * R(theta) * diag(1, f) * world + (tu, tv)."""

    __slots__ = ("s", "theta", "f", "tu", "tv", "a", "b", "c", "d")

    def __init__(self, s, theta, f, tu, tv):
        self.s, self.theta, self.f, self.tu, self.tv = s, theta, f, tu, tv
        ct, st = math.cos(theta), math.sin(theta)
        self.a, self.b = s * ct, -s * st * f
        self.c, self.d = s * st, s * ct * f

    def to_px(self, x, y):
        return self.a * x + self.b * y + self.tu, self.c * x + self.d * y + self.tv

    def world_to_pixel_matrix(self):
        return [[self.a, self.b, self.tu], [self.c, self.d, self.tv]]

    def pixel_to_world_matrix(self):
        return map3d.invert(self.world_to_pixel_matrix())

    def replace(self, **kw):
        vals = dict(s=self.s, theta=self.theta, f=self.f, tu=self.tu, tv=self.tv)
        vals.update(kw)
        return Similarity(**vals)


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

class Scorer:
    def __init__(self, sheets, w, h, *, use_climbs=False):
        self.use_climbs = use_climbs
        self.w, self.h = w, h
        self.gw, self.gh = w // FOOT_STEP, h // FOOT_STEP
        self.foot = []
        self.walls = []
        for sh in sheets:
            grid = bytearray(self.gw * self.gh)
            fp = sh.footprint
            for gy in range(self.gh):
                row = fp[(gy * FOOT_STEP + 1) * w:(gy * FOOT_STEP + 2) * w]
                grid[gy * self.gw:(gy + 1) * self.gw] = row[1::FOOT_STEP][: self.gw]
            self.foot.append(bytes(grid))
            self.walls.append(rasterize_walls(w, h, sh, ("solid",)))
        self.union = bytes(max(vals) for vals in zip(*self.foot)) if self.foot else b""
        # Coarse footprint cells for the coverage term.
        self.cw, self.ch = w // COVER_PX, h // COVER_PX
        self.cover_cells = []
        for sh in sheets:
            fp = sh.footprint
            cells = set()
            for cy in range(self.ch):
                for cx in range(self.cw):
                    if fp[(cy * COVER_PX + COVER_PX // 2) * w + cx * COVER_PX + COVER_PX // 2]:
                        cells.add(cy * self.cw + cx)
            self.cover_cells.append(cells)

    def inside(self, grid, u, v):
        if 0 <= u < self.w and 0 <= v < self.h:
            return grid[int(v) // FOOT_STEP * self.gw + int(u) // FOOT_STEP]
        return 0

    def on_wall(self, sheet, u, v):
        if 0 <= u < self.w and 0 <= v < self.h:
            return self.walls[sheet][int(v) * self.w + int(u)]
        return 0

    def crosses(self, sheet, u0, v0, u1, v1):
        n = int(max(abs(u1 - u0), abs(v1 - v0))) + 1
        wall = self.walls[sheet]
        w, h = self.w, self.h
        for k in range(n + 1):
            t = k / n
            u, v = u0 + (u1 - u0) * t, v0 + (v1 - v0) * t
            if 0 <= u < w and 0 <= v < h and wall[int(v) * w + int(u)]:
                return True
        return False

    def climb_outside(self, T: Similarity, climb) -> int:
        """Rope samples outside the footprint of their own floor's sheet."""
        a, b, c, d, tu, tv = T.a, T.b, T.c, T.d, T.tu, T.tv
        return sum(not self.inside(self.foot[sheet], a * x + b * y + tu, c * x + d * y + tv)
                   for sheet, x, y in climb)

    def score(self, T: Similarity, data, crossing_weight=0.0):
        a, b, c, d, tu, tv = T.a, T.b, T.c, T.d, T.tu, T.tv
        foot, gw, w, h = self.foot, self.gw, self.w, self.h
        ins = 0
        for sheet, x, y in data["prep"]:
            u, v = a * x + b * y + tu, c * x + d * y + tv
            if sheet is not None and 0 <= u < w and 0 <= v < h:
                ins += foot[sheet][int(v) // FOOT_STEP * gw + int(u) // FOOT_STEP]
        out = 0
        union = self.union
        for x, y in data["spawn"]:
            u, v = a * x + b * y + tu, c * x + d * y + tv
            if not (0 <= u < w and 0 <= v < h) or not union[int(v) // FOOT_STEP * gw + int(u) // FOOT_STEP]:
                out += 1
        s = ins / max(1, len(data["prep"])) + out / max(1, len(data["spawn"]))
        if data.get("climb"):
            s += CLIMB_WEIGHT * self.climb_outside(T, data["climb"]) / len(data["climb"])
        if data.get("cover"):
            # Fraction of each indoor footprint reached by some sample (within ~1 cell),
            # which stops the fit from shrinking the tracks into a corner.
            cw, cell = self.cw, COVER_PX
            tot = 0.0
            for sheet, pts in data["cover"].items():
                cells = self.cover_cells[sheet]
                if not cells:
                    continue
                hitc = set()
                for x, y in pts:
                    u, v = a * x + b * y + tu, c * x + d * y + tv
                    if 0 <= u < w and 0 <= v < h:
                        cx, cy = int(u) // cell, int(v) // cell
                        for dy in (-cw, 0, cw):
                            base = cy * cw + cx + dy
                            hitc.add(base - 1)
                            hitc.add(base)
                            hitc.add(base + 1)
                tot += len(hitc & cells) / len(cells)
            s += tot / len(data["cover"])
        if crossing_weight and data["segs"]:
            cr = 0
            for sheet, x0, y0, x1, y1 in data["segs"]:
                if self.crosses(sheet, a * x0 + b * y0 + tu, c * x0 + d * y0 + tv,
                                a * x1 + b * y1 + tu, c * x1 + d * y1 + tv):
                    cr += 1
            s -= crossing_weight * cr / len(data["segs"])
        return s


class CalibrationScorer(Scorer):
    """Use solid-wall occupancy as a direct, sub-floor alignment signal."""

    def score(self, T, data, crossing_weight=0.0):
        a, b, c, d, tu, tv = T.a, T.b, T.c, T.d, T.tu, T.tv
        gw, w, h = self.gw, self.w, self.h
        inside = outside = hits = crossings = 0
        for sheet, x, y in data["prep"]:
            u, v = a * x + b * y + tu, c * x + d * y + tv
            if sheet is not None and 0 <= u < w and 0 <= v < h:
                inside += self.foot[sheet][int(v) // FOOT_STEP * gw + int(u) // FOOT_STEP]
        for x, y in data["spawn"]:
            u, v = a * x + b * y + tu, c * x + d * y + tv
            outside += not self.inside(self.union, u, v)
        for sheet, x, y in data["wallpts"]:
            u, v = a * x + b * y + tu, c * x + d * y + tv
            hits += self.on_wall(sheet, u, v)
        if crossing_weight:
            for sheet, x0, y0, x1, y1 in data["segs"]:
                crossings += self.crosses(sheet, a * x0 + b * y0 + tu, c * x0 + d * y0 + tv,
                                           a * x1 + b * y1 + tu, c * x1 + d * y1 + tv)
        return (inside / max(1, len(data["prep"])) + 0.2 * outside / max(1, len(data["spawn"]))
                - 1.5 * hits / max(1, len(data["wallpts"]))
                - crossing_weight * crossings / max(1, len(data["segs"])))


def climb_runs(samples):
    """Possible attacker rappels: (t, x, y, z) runs with one native axis held.

    A rappelling pawn is pinned to the facade plane: the coordinate normal to an
    axis-aligned facade stays fixed while it slides along the wall and moves up
    or down. A run starts at a sample and extends while every later sample keeps
    x (or y) within ``CLIMB_XY_TOL`` of that anchor, with no gap over
    ``CLIMB_MAX_GAP``. Runs shorter than ``CLIMB_MIN_SECONDS`` or spanning less
    than ``CLIMB_MIN_RISE`` of z are dropped, which leaves out hatch drops
    (under a second) and standing still. Runs with more movement along the wall
    than vertically are dropped to reject typical stairs and ramps; a ladder
    could still match. Only attacker samples in the action phase count.
    """
    tracks: dict = {}
    for rnd, name, side, t, x, y, z, rel in samples:
        if side == "Attack" and t > PREP_SECONDS:
            tracks.setdefault((rnd, name), []).append((t, x, y, z))
    runs = []
    for track in tracks.values():
        track.sort()
        used: set = set()  # a run with both axes held is found twice; keep it once
        for axis in (1, 2):
            other = 3 - axis
            i = 0
            while i < len(track):
                j = i
                anchor = track[i][axis]
                while (j + 1 < len(track) and track[j + 1][0] - track[j][0] <= CLIMB_MAX_GAP
                       and abs(track[j + 1][axis] - anchor) <= CLIMB_XY_TOL):
                    j += 1
                run = track[i:j + 1]
                zs = [p[3] for p in run]
                if run[-1][0] - run[0][0] >= CLIMB_MIN_SECONDS and max(zs) - min(zs) >= CLIMB_MIN_RISE:
                    vertical = sum(abs(q[3] - p[3]) for p, q in zip(run, run[1:]))
                    along = sum(abs(q[other] - p[other]) for p, q in zip(run, run[1:]))
                    fresh = [p for p in run if p[0] not in used]
                    if vertical >= along and fresh:
                        used.update(p[0] for p in fresh)
                        runs.append(fresh)
                i = j + 1
    return runs


def climb_points(matches, bands, band_sheet, roof_sheets):
    """(sheet, x, y) for rope samples on an indoor sheet, ledge ends trimmed."""
    pts = []
    for m in matches:
        for run in climb_runs(m["samples"]):
            lo, hi = min(p[3] for p in run), max(p[3] for p in run)
            for _, x, y, z in run:
                if not (lo + CLIMB_TRIM < z < hi - CLIMB_TRIM):
                    continue
                k = band_of(z, bands)
                sheet = band_sheet.get(k) if k is not None else None
                if sheet is not None and sheet not in roof_sheets:
                    pts.append((sheet, x, y))
    return pts


def build_data(matches, bands, band_sheet, roof_sheets, rng, limit_prep=None, limit_spawn=None, limit_segs=None,
               *, use_climbs=False):
    prep, spawn, segs = [], [], []
    cover: dict[int, list] = {}
    for m in matches:
        by_track: dict = {}
        for rnd, name, side, t, x, y, z, rel in m["samples"]:
            k = band_of(z, bands)
            sheet = band_sheet.get(k) if k is not None else None
            if side == "Defense" and t <= PREP_SECONDS:
                prep.append((sheet, x, y))
            if sheet is not None and sheet not in roof_sheets:
                cover.setdefault(sheet, []).append((x, y))
            if side == "Attack" and rel <= SPAWN_SECONDS and t > PREP_SECONDS - 5:
                spawn.append((x, y))
            by_track.setdefault((rnd, name), []).append((t, x, y, sheet))
        for track in by_track.values():
            track.sort()
            for (t0, x0, y0, s0), (t1, x1, y1, s1) in zip(track, track[1:]):
                if s0 is None or s0 != s1 or s0 in roof_sheets:
                    continue
                if t1 - t0 > 0.3 or math.hypot(x1 - x0, y1 - y0) > 1.5:
                    continue
                if math.hypot(x1 - x0, y1 - y0) < 0.05:
                    continue
                segs.append((s0, x0, y0, x1, y1))

    def cap(seq, n):
        if n is None or len(seq) <= n:
            return seq
        return rng.sample(seq, n)

    ncov = limit_prep or 4000
    return {"prep": cap(prep, limit_prep), "spawn": cap(spawn, limit_spawn), "segs": cap(segs, limit_segs),
            "cover": {k: cap(v, ncov) for k, v in cover.items()},
            "climb": climb_points(matches, bands, band_sheet, roof_sheets) if use_climbs else []}


def percentile(vals, q):
    vals = sorted(vals)
    if not vals:
        return 0.0
    return vals[min(len(vals) - 1, max(0, int(q * (len(vals) - 1))))]


def coarse_fit(scorer: Scorer, sheets, data, main_sheet, orientations):
    """Grid search over axis orientations (f, quarter turns), scale and translation."""
    pts = [(x, y) for s, x, y in data["prep"] if s == main_sheet] or [(x, y) for _, x, y in data["prep"]]
    fp = sheets[main_sheet].footprint
    w = scorer.w
    us, vs = [], []
    for i in range(0, len(fp), 7):
        if fp[i]:
            us.append(i % w)
            vs.append(i // w)
    if not us or not pts:
        return []
    pu = (percentile(us, 0.03), percentile(us, 0.97))
    pv = (percentile(vs, 0.03), percentile(vs, 0.97))
    cu, cv = (pu[0] + pu[1]) / 2, (pv[0] + pv[1]) / 2
    results = []
    for f, quarter in orientations:
        if True:
            theta = quarter * math.pi / 2
            T0 = Similarity(1.0, theta, f, 0.0, 0.0)
            ru = [T0.to_px(x, y)[0] for x, y in pts]
            rv = [T0.to_px(x, y)[1] for x, y in pts]
            wu = percentile(ru, 0.97) - percentile(ru, 0.03)
            wv = percentile(rv, 0.97) - percentile(rv, 0.03)
            s_est = math.sqrt(max(1e-6, (pu[1] - pu[0]) / max(wu, 1e-3)) * max(1e-6, (pv[1] - pv[0]) / max(wv, 1e-3)))
            mu = (percentile(ru, 0.03) + percentile(ru, 0.97)) / 2
            mv = (percentile(rv, 0.03) + percentile(rv, 0.97)) / 2
            best = None
            ns_, nt, tstep = (6, 6, 1.25) if len(orientations) > 1 else (12, 10, 1.0)
            for ks in range(-ns_, ns_ + 1):
                s = s_est * (1.045 ** ks)
                base_u, base_v = cu - s * mu, cv - s * mv
                step = s * tstep  # metres -> pixels
                for iu in range(-nt, nt + 1):
                    for iv in range(-nt, nt + 1):
                        T = Similarity(s, theta, f, base_u + iu * step, base_v + iv * step)
                        sc = scorer.score(T, data)
                        if best is None or sc > best[0]:
                            best = (sc, T)
            results.append(best)
    results.sort(key=lambda r: -r[0])
    return results


def refine(scorer: Scorer, data, T: Similarity, crossing_weight=2.0, max_iter=400, *, free_rotation=None):
    steps = {"ls": 0.02, "theta": math.radians(1.0), "tu": 4.0, "tv": 4.0}
    floor = {"ls": 0.0015, "theta": math.radians(0.05), "tu": 0.25, "tv": 0.25}
    if not (FREE_ROTATION if free_rotation is None else free_rotation):
        del steps["theta"], floor["theta"]
    cur = T
    cur_score = scorer.score(cur, data, crossing_weight)
    it = 0
    while it < max_iter:
        improved = False
        for key in steps:
            for sign in (1, -1):
                it += 1
                if key == "ls":
                    cand = cur.replace(s=cur.s * math.exp(sign * steps["ls"]))
                    # keep the image centre fixed while scaling
                    cu, cv = scorer.w / 2, scorer.h / 2
                    cand = cand.replace(tu=cu + (cur.tu - cu) * cand.s / cur.s,
                                        tv=cv + (cur.tv - cv) * cand.s / cur.s)
                elif key == "theta":
                    dt = sign * steps["theta"]
                    cu, cv = scorer.w / 2, scorer.h / 2
                    ct, st = math.cos(dt), math.sin(dt)
                    ou, ov = cur.tu - cu, cur.tv - cv
                    cand = cur.replace(theta=cur.theta + dt, tu=cu + ct * ou - st * ov, tv=cv + st * ou + ct * ov)
                else:
                    cand = cur.replace(**{key: getattr(cur, key) + sign * steps[key]})
                sc = scorer.score(cand, data, crossing_weight)
                if sc > cur_score + 1e-9:
                    cur, cur_score, improved = cand, sc, True
                    break
        if not improved:
            if all(steps[k] <= floor[k] for k in steps):
                break
            for k in steps:
                steps[k] = max(floor[k], steps[k] / 2)
    return cur, cur_score


def metrics(scorer: Scorer, T: Similarity, matches, bands, band_sheet, roof_sheets):
    prep_in = prep_n = 0
    hit = idx_n = 0
    for m in matches:
        for rnd, name, side, t, x, y, z, rel in m["samples"]:
            k = band_of(z, bands)
            sheet = band_sheet.get(k) if k is not None else None
            if sheet is None or sheet in roof_sheets:
                if side == "Defense" and t <= PREP_SECONDS and sheet is None:
                    prep_n += 1  # an indoor defender sample with no floor counts as outside
                continue
            u, v = T.to_px(x, y)
            inside = scorer.inside(scorer.foot[sheet], u, v)
            if side == "Defense" and t <= PREP_SECONDS:
                prep_n += 1
                prep_in += inside
            if inside:
                idx_n += 1
                hit += scorer.on_wall(sheet, u, v)
    result = {
        "insideRatio": round(prep_in / prep_n, 4) if prep_n else None,
        "wallHitRatio": round(hit / idx_n, 4) if idx_n else None,
        "insideSamples": prep_n,
        "indoorSamples": idx_n,
    }
    if scorer.use_climbs:
        climb = climb_points(matches, bands, band_sheet, roof_sheets)
        result["climbOutsideRatio"] = round(scorer.climb_outside(T, climb) / len(climb), 4) if climb else None
        result["climbSamples"] = len(climb)
    return result


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------

def r2(v):
    return round(v, 2)


def world_pt(M, u, v):
    x, y = map3d.pixel_to_world(M, u, v)
    return [r2(x), r2(y)]


def window_geometry(sheet, M, m_per_px):
    return [{"a": world_pt(M, ax, ay), "b": world_pt(M, bx, by),
             "thickness": r2(max(0.05, th * m_per_px))}
            for ax, ay, bx, by, th in sheet.windows]


def floor_geometry(sheet, M, m_per_px, *, include_windows=True):
    walls = []
    for x0, y0, x1, y1, kind in sheet.walls:
        horizontal = x1 - x0 >= y1 - y0
        start, end, lo, hi = (x0, x1, y0, y1) if horizontal else (y0, y1, x0, x1)
        center = (lo + hi) / 2
        windows = sheet.windows if include_windows and kind == "solid" else ()
        for u, v in wall_spans(start, end, center, horizontal, windows):
            a, b = ((u, center), (v, center)) if horizontal else ((center, u), (center, v))
            walls.append({"a": world_pt(M, *a), "b": world_pt(M, *b),
                          "thickness": r2(max(0.05, (hi - lo) * m_per_px)), "kind": kind})
    for ax, ay, bx, by, th, kind in sheet.segments:
        walls.append({"a": world_pt(M, ax, ay), "b": world_pt(M, bx, by),
                      "thickness": r2(max(0.05, th * m_per_px)), "kind": kind})
    hatches = [{"center": world_pt(M, cx, cy), "size": [r2(w * m_per_px), r2(h * m_per_px)]}
               for cx, cy, w, h in sheet.hatches]
    footprint = [world_pt(M, u, v) for u, v in sheet.outline]
    parts = [[world_pt(M, u, v) for u, v in o] for o in sheet.outlines]
    return walls, hatches, footprint, parts


def write_atomic(path: Path, text: str) -> None:
    """Write ``text`` so readers never see a half-written file."""
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def write_extract_png(path, image, sheet):
    """Sheet dimmed, footprint tinted blue, solid walls white, breakable amber, hatches magenta."""
    w, h, R, G, B = decode_rgb(image)
    img = bytearray(w * h * 3)
    img[0::3] = bytes(v // 3 for v in R)
    img[1::3] = bytes(v // 3 for v in G)
    img[2::3] = bytes(v // 3 for v in B)
    fp = sheet.footprint
    for i in range(w * h):
        if fp and fp[i]:
            img[3 * i + 2] = min(255, img[3 * i + 2] + 70)
    for mask, col in ((rasterize_walls(w, h, sheet, ("solid",)), bytes((255, 255, 255))),
                      (rasterize_walls(w, h, sheet, ("breakable",)), bytes((255, 176, 0)))):
        for i, v in enumerate(mask):
            if v:
                img[3 * i:3 * i + 3] = col
    for cx, cy, hw, hh in sheet.hatches:
        for y in range(int(cy - hh / 2), int(cy + hh / 2) + 1):
            for x in (int(cx - hw / 2), int(cx + hw / 2)):
                if 0 <= x < w and 0 <= y < h:
                    img[3 * (y * w + x):3 * (y * w + x) + 3] = bytes((255, 0, 255))
    encode_png(path, w, h, img)


def write_overlay_png(path, image, T: Similarity, samples):
    w, h, R, G, B = decode_rgb(image)
    img = bytearray(w * h * 3)
    img[0::3] = bytes(v // 2 for v in R)
    img[1::3] = bytes(v // 2 for v in G)
    img[2::3] = bytes(v // 2 for v in B)
    for x, y, col in samples:
        u, v = T.to_px(x, y)
        iu, iv = int(u), int(v)
        if 0 <= iu < w and 0 <= iv < h:
            i = 3 * (iv * w + iu)
            img[i:i + 3] = bytes(col)
    encode_png(path, w, h, img)


def write_svg(path, doc, samples_by_floor):
    xs, ys = [], []
    for fl in doc["floors"]:
        for wall in fl["walls"]:
            xs += [wall["a"][0], wall["b"][0]]
            ys += [wall["a"][1], wall["b"][1]]
    for pts in samples_by_floor.values():
        xs += [p[0] for p in pts]
        ys += [p[1] for p in pts]
    if not xs:
        xs, ys = [0, 1], [0, 1]
    pad = 4
    x0, x1 = min(xs) - pad, max(xs) + pad
    y0, y1 = min(ys) - pad, max(ys) + pad
    palette = ["#4cc9f0", "#f72585", "#b5e48c", "#ffd166", "#c77dff"]
    n = len(doc["floors"])
    cols = min(n, 3)
    rows = (n + cols - 1) // cols
    pw, ph = (x1 - x0), (y1 - y0)
    scale = 900 / max(pw * cols, ph * rows * 0.75)
    W, H = pw * cols * scale, (ph * rows * scale) + 30 * rows
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:.0f}" height="{H:.0f}" '
           f'viewBox="0 0 {W:.0f} {H:.0f}" font-family="sans-serif">',
           f'<rect width="100%" height="100%" fill="#111"/>']
    for k, fl in enumerate(doc["floors"]):
        cx, cy = (k % cols) * pw * scale, (k // cols) * (ph * scale + 30)
        # world y is up: flip vertically
        tr = f'translate({cx:.1f},{cy + 24 + ph * scale:.1f}) scale({scale:.4f},{-scale:.4f}) translate({-x0:.2f},{-y0:.2f})'
        out.append(f'<text x="{cx + 6:.0f}" y="{cy + 18:.0f}" fill="#eee" font-size="14">'
                   f'{doc["map"]} {fl["name"]} (sheet {fl["sheet"]}, z {fl["zBase"]})</text>')
        out.append(f'<g transform="{tr}">')
        for part in fl["footprintParts"]:
            pts = " ".join(f'{p[0]},{p[1]}' for p in part)
            out.append(f'<polygon points="{pts}" fill="#223" stroke="none"/>')
        for wall in fl["walls"]:
            colr = "#e6e6e6" if wall["kind"] == "solid" else "#ffb000"
            out.append(f'<line x1="{wall["a"][0]}" y1="{wall["a"][1]}" x2="{wall["b"][0]}" y2="{wall["b"][1]}" '
                       f'stroke="{colr}" stroke-width="{wall["thickness"]}" stroke-linecap="butt"/>')
        for hatch in fl["hatches"]:
            (hx, hy), (sw, sd) = hatch["center"], hatch["size"]
            out.append(f'<rect x="{hx - sw / 2}" y="{hy - sd / 2}" width="{sw}" height="{sd}" fill="none" stroke="#ffb000" stroke-width="0.15"/>')
        col = palette[k % len(palette)]
        for x, y in samples_by_floor.get(fl["name"], []):
            out.append(f'<circle cx="{x}" cy="{y}" r="0.18" fill="{col}" fill-opacity="0.55"/>')
        out.append('</g>')
    out.append('</svg>')
    Path(path).write_text("\n".join(out), encoding="utf-8")


# ---------------------------------------------------------------------------
# Per-map build
# ---------------------------------------------------------------------------

def fit_map(scorer, sheets, matches, bands, ns, roof_sheets, rng, fixed=None, log=print,
            *, orientations=None, free_rotation=None):
    """Return (best_T, offset, score). ``fixed`` = (offset, orientation T) skips the search."""
    best = None
    offsets = [fixed[0]] if fixed else range(-(len(bands) - 1), ns)
    for off in offsets:
        band_sheet = {k: k + off for k in range(len(bands)) if 0 <= k + off < ns}
        if not band_sheet:
            continue
        indoor = [k for k, s in band_sheet.items() if s not in roof_sheets]
        if not indoor:
            continue
        coarse_data = build_data(matches, bands, band_sheet, roof_sheets, rng, 700, 300, 0,
                                 use_climbs=scorer.use_climbs)
        main_band = max(indoor, key=lambda k: sum(1 for s, _, _ in coarse_data["prep"] if s == band_sheet[k]))
        main_sheet = band_sheet[main_band]
        if fixed:
            T0 = fixed[1]
            cands = [(scorer.score(T0, coarse_data), T0)]
        else:
            cands = coarse_fit(scorer, sheets, coarse_data, main_sheet, orientations or ORIENTATIONS)[:3]
        fine_data = build_data(matches, bands, band_sheet, roof_sheets, rng, 2500, 800, 2500,
                               use_climbs=scorer.use_climbs)
        for sc0, T in cands:
            Tr, sc = refine(scorer, fine_data, T, free_rotation=free_rotation)
            log(f"    offset {off:+d} f={T.f:+.3f} rot={math.degrees(T.theta) % 360:5.1f} coarse {sc0:.3f} "
                f"-> refined {sc:.3f} (m/px {1 / Tr.s:.4f}, rot {math.degrees(Tr.theta) % 360:.2f})")
            if best is None or sc > best[2]:
                best = (Tr, off, sc)
    return best


def fit_calibrated(scorer, sheets, matches, bands, mapping, roof_sheets, log=print):
    # Seed from the envelope, then retain spatially distinct candidates. An
    # occupancy-only maximum often straddles several thick ink traces, and a
    # single local refinement cannot cross the intervening score valleys.
    rng = random.Random(44)
    coarse = build_data(matches, bands, mapping, roof_sheets, rng, 450, 100, 0)
    fine = build_data(matches, bands, mapping, roof_sheets, rng, 2000, 300, 1000)
    points = []
    for m in matches:
        for _, _, side, _, x, y, z, rel in m["samples"]:
            sheet = mapping.get(band_of(z, bands))
            if sheet is not None and sheet not in roof_sheets and (side != "Attack" or rel > SPAWN_SECONDS):
                points.append((sheet, x, y))
    for data, n in ((coarse, 380), (fine, 3000)):
        data["prep"] = [p for p in data["prep"] if p[0] not in roof_sheets]
        data["wallpts"] = rng.sample(points, n) if len(points) > n else points
    counts = Counter(sheet for sheet, _, _ in coarse["prep"] if sheet is not None)
    if not counts:
        return None
    main = counts.most_common(1)[0][0]
    seed = coarse_fit(scorer, sheets, coarse, main, ORIENTATIONS)
    candidates = []
    cu, cv = scorer.w / 2, scorer.h / 2
    for _, T in seed:
        pool = []
        for k in range(-10, 11):
            ratio = 1.04 ** k
            s = T.s * ratio
            u, v = cu + (T.tu - cu) * ratio, cv + (T.tv - cv) * ratio
            for du in range(-6, 7):
                for dv in range(-6, 7):
                    trial = T.replace(s=s, tu=u + du * 2 * s, tv=v + dv * 2 * s)
                    pool.append((scorer.score(trial, coarse), trial))
        distinct = []
        for _, trial in sorted(pool, key=lambda p: -p[0]):
            if all(abs(trial.s - other.s) > 0.06 * trial.s or abs(trial.tu - other.tu) > 20
                   or abs(trial.tv - other.tv) > 20 for other in distinct):
                distinct.append(trial)
                if len(distinct) == 8:
                    break
        candidates.extend([T, *distinct])
    winner, best_score = None, -math.inf
    for candidate in candidates:
        fitted, score = refine(scorer, fine, candidate, 0.5, max_iter=180, free_rotation=True)
        if score > best_score:
            winner, best_score = fitted, score
    log(f"    multi-start fit: {len(candidates)} candidates, score {best_score:.4f}, "
        f"{1 / winner.s:.4f} m/px, rotation {math.degrees(winner.theta):.2f} deg")
    return winner, 0, best_score


def similarity_from_published(doc: dict) -> Similarity:
    """Rebuild the fitted ``Similarity`` from a published ``pixelToWorld``."""
    matrix = map3d.invert(doc["registration"]["pixelToWorld"])
    a, b, tu = matrix[0]
    c, d, tv = matrix[1]
    det = a * d - b * c
    s = math.sqrt(abs(det))
    return Similarity(s, math.atan2(c, a), det / (s * s), tu, tv)


def bands_from_published(slug: str, doc: dict, zs: list[float]):
    """The published z bands and band-to-sheet assignment, with fresh counts."""
    spec = map3d.MAPS[slug]
    levels = doc["registration"].get("zLevels") or []
    if not levels:
        raise SystemExit(f"{slug}: published registration has no zLevels to seed from")
    bands = [{"z": lv["z"], "lo": lv["zBand"][0], "hi": lv["zBand"][1]} for lv in levels]
    for band in bands:
        band["count"] = sum(band["lo"] <= z < band["hi"] for z in zs)
    positions = {num: i for i, (num, _name) in enumerate(spec["sheets"])}
    band_sheet = {k: positions[lv["sheet"]] for k, lv in enumerate(levels)
                  if lv.get("sheet") is not None}
    return bands, band_sheet


def fit_calibrated_seeded(scorer, sheets, matches, bands, mapping, roof_sheets, T: Similarity,
                          log=print):
    """One local refinement from a published transform on the audited bands."""
    rng = random.Random(44)
    fine = build_data(matches, bands, mapping, roof_sheets, rng, 2000, 300, 1000)
    points = []
    for m in matches:
        for _, _, side, _, x, y, z, rel in m["samples"]:
            sheet = mapping.get(band_of(z, bands))
            if sheet is not None and sheet not in roof_sheets and (side != "Attack" or rel > SPAWN_SECONDS):
                points.append((sheet, x, y))
    fine["prep"] = [p for p in fine["prep"] if p[0] not in roof_sheets]
    fine["wallpts"] = rng.sample(points, 3000) if len(points) > 3000 else points
    fitted, score = refine(scorer, fine, T, 0.5, max_iter=180, free_rotation=True)
    log(f"    seeded fit: score {score:.4f}, {1 / fitted.s:.4f} m/px, "
        f"rotation {math.degrees(fitted.theta):.2f} deg")
    return fitted, 0, score


def rebuild_keep_registration(slug: str, log=print) -> dict:
    """Re-extract only the floor geometry and keep the published registration.

    The fitted pixel/world transform, z levels, floor bands and footprint are
    reused byte-for-byte, so a soft-wall correction can be published for every
    map without a local replay cache (and without moving anything).
    """
    spec = map3d.MAPS[slug]
    source = HERE / f"{slug}.json"
    if not source.is_file():
        raise SystemExit(f"no published geometry to keep registration from: {source}")
    published = json.loads(source.read_text(encoding="utf-8"))
    if published["registration"].get("camera"):
        raise SystemExit(f"{slug}: placed by plan_camera.py, with a scale per floor and openings from tracks; "
                         "rebuild it with that tool")
    registration_before = json.dumps(published["registration"], sort_keys=True)
    reg = published["registration"]
    M = reg["pixelToWorld"]
    m_per_px = reg["metersPerPixel"]
    calibrated = slug in CALIBRATED_STROKES
    roof_sheets = {i for i, (_, name) in enumerate(spec["sheets"]) if name == "Roof"}
    sheets = []
    for num, name in spec["sheets"]:
        sh = extract_sheet(BLUEPRINTS / f"{slug}-{num}.jpg",
                           trace_bounds=TRACE_BOUNDS.get((slug, num)), m_per_px=m_per_px)
        if calibrated:
            stylize_walls(sh, *CALIBRATED_STROKES[slug])
        sheets.append(sh)
        log(f"  sheet {num} {name}: {len(sh.walls) + len(sh.segments)} walls, "
            f"{sum(1 for w in sh.walls if w[4] == 'breakable')} breakable, {len(sh.hatches)} hatches")

    floors = []
    for i, ((num, name), old) in enumerate(zip(spec["sheets"], published["floors"])):
        sh = sheets[i]
        walls, hatches, _foot, _parts = floor_geometry(sh, M, m_per_px,
                                                       include_windows=i not in roof_sheets)
        floor = dict(old)
        floor["walls"] = walls
        floor["windows"] = window_geometry(sh, M, m_per_px) if i not in roof_sheets else []
        floor["hatches"] = hatches
        floors.append(floor)

    doc = dict(published)
    doc["floors"] = floors
    for old, new in zip(published["floors"], floors):
        for key in ("zBase", "height", "zBand", "imageCorners", "footprint",
                    "footprintParts", "reasons"):
            assert old.get(key) == new.get(key), (slug, key)

    DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    for i, (num, _name) in enumerate(spec["sheets"]):
        write_extract_png(DEBUG_DIR / f"extract_{slug}-{num}.png",
                          BLUEPRINTS / f"{slug}-{num}.jpg", sheets[i])
    write_svg(OUT_DIR / f"preview_{slug}.svg", doc, {})
    write_atomic(OUT_DIR / f"{slug}.json", json.dumps(doc, separators=(",", ":")))
    after = json.loads((OUT_DIR / f"{slug}.json").read_text(encoding="utf-8"))
    assert json.dumps(after["registration"], sort_keys=True) == registration_before, slug
    log(f"  => kept {reg['status']} registration ({reg['metrics']}); "
        f"geometry rebuilt with {sum(len(f['walls']) for f in floors)} walls")
    return doc


def build_map(slug: str, replays: Path | None, parser: Path, log=print, only=None,
              keep_registration=False, seed_published=False, hold_out=None, *, cache=None) -> dict:
    spec = map3d.MAPS[slug]
    if keep_registration:
        return rebuild_keep_registration(slug, log=log)
    target = OUT_DIR / f"{slug}.json"
    if OUT_DIR.resolve() == HERE.resolve() and target.is_file():
        status = json.loads(target.read_text(encoding="utf-8"))["registration"]["status"]
        if status != "unregistered":
            raise SystemExit(f"{slug}: refits require --trial and a separate acceptance comparison")
    t_start = time.time()
    calibrated = slug in CALIBRATED_STROKES
    # Keep the known validated rotation-capable search for Chalet. Fixing its
    # rotation to zero passes containment but misses the solid-wall threshold.
    orientations = ALL_ORIENTATIONS if slug == "chalet" else ORIENTATIONS
    free_rotation = FREE_ROTATION or slug == "chalet"
    sheet_specs = spec["sheets"]
    ns = len(sheet_specs)
    roof_sheets = {i for i, (_, name) in enumerate(sheet_specs) if name == "Roof"}
    m_hint = map3d.DEFAULT_M_PER_PX
    try:
        m_hint = json.loads((HERE / f"{slug}.json").read_text(encoding="utf-8"))["registration"]["metersPerPixel"]
    except (OSError, ValueError, KeyError):
        pass
    sheets = []
    for num, name in sheet_specs:
        sh = extract_sheet(BLUEPRINTS / f"{slug}-{num}.jpg", trace_bounds=TRACE_BOUNDS.get((slug, num)),
                           m_per_px=m_hint)
        if calibrated:
            stylize_walls(sh, *CALIBRATED_STROKES[slug])
        sheets.append(sh)
        log(f"  sheet {num} {name}: {len(sh.walls) + len(sh.segments)} walls, {len(sh.hatches)} hatches")
    w, h = sheets[0].w, sheets[0].h
    scorer = CalibrationScorer(sheets, w, h) if calibrated else Scorer(sheets, w, h, use_climbs=slug in CLIMB_FIT_MAPS)
    matches = load_samples(slug, replays, parser, only, cache=cache)
    if seed_published and len([s for m in matches for s in m["samples"]]) < 500:
        raise SystemExit(f"--seed-published needs cached native tracks for {slug}")
    if hold_out and not (any(m["match"] == hold_out for m in matches)
                         and any(m["match"] != hold_out for m in matches)):
        raise SystemExit(f"--hold-out {hold_out} needs that match and separate training data")
    caveats = [
        "Walls are traced from Ubisoft's 2D blueprint sheets (white = wall, yellow/black dashed = breakable); "
        "they are a stylized plan, not the game's collision mesh. Detected windows have approximate sill and lintel heights.",
        "Wall heights are uniform per floor (next floor's zBase minus this one); stairs, ramps and props are not modelled.",
    ]
    rng = random.Random(RNG_SEED)
    doc = {"schema": map3d.SCHEMA, "map": slug}
    reasons: dict[str, str] = {}

    zs = [s[6] for m in matches for s in m["samples"]]
    bands, band_sheet = [], {}
    best = None
    if len(zs) >= 500:
        if seed_published:
            source = HERE / f"{slug}.json"
            if not source.is_file():
                raise SystemExit(f"--seed-published needs a published artifact: {source}")
            published = json.loads(source.read_text(encoding="utf-8"))
            T_seed = similarity_from_published(published)
            bands, band_sheet = bands_from_published(slug, published, zs)
            if calibrated:
                best = fit_calibrated_seeded(scorer, sheets, matches, bands, band_sheet,
                                             roof_sheets, T_seed, log=log)
            else:
                offsets = {sheet - band for band, sheet in band_sheet.items()}
                if len(offsets) != 1:
                    raise SystemExit(f"{slug}: published bands do not share one sheet offset")
                offset = offsets.pop()
                best = fit_map(scorer, sheets, matches, bands, ns, roof_sheets, rng,
                               fixed=(offset, T_seed), log=log, orientations=orientations,
                               free_rotation=free_rotation)
        elif calibrated:
            bands, band_sheet = calibrated_layout(slug, zs)
            best = fit_calibrated(scorer, sheets, matches, bands, band_sheet, roof_sheets, log=log)
        else:
            bands = floor_bands(zs)
            best = fit_map(scorer, sheets, matches, bands, ns, roof_sheets, rng, log=log,
                           orientations=orientations, free_rotation=free_rotation)
        log(f"  {len(matches)} matches, {len(zs)} samples, bands: " +
            ", ".join(f"{b['z']} [{b['lo']},{b['hi']}) n={b['count']}" for b in bands))

    if best is None:
        status = "unregistered"
        m_per_px = map3d.DEFAULT_M_PER_PX
        T = Similarity(1 / m_per_px, 0.0, -1, 0.0, 0.0)  # standalone: x right, y up, origin at sheet TL
        band_sheet = {}
        offset = None
        met = {"insideRatio": None, "wallHitRatio": None, "heldOutInsideRatio": None}
        reasons["registration"] = "no local native replay of this map"
        method = "none (standalone drawing at 0.08 m/px)"
        caveats.append("No local replay of this map: geometry is drawn standalone at 0.08 m/px and "
                       "must not be overlaid on player tracks.")
    else:
        T, offset, score = best
        if not calibrated:
            band_sheet = {k: k + offset for k in range(len(bands)) if 0 <= k + offset < ns}
        met = metrics(scorer, T, matches, bands, band_sheet, roof_sheets)
        held = None
        if len(matches) > 1:
            if hold_out:
                test = [m for m in matches if m["match"] == hold_out]
                train = [m for m in matches if m["match"] != hold_out]
                if not test or not train:
                    raise SystemExit(f"--hold-out {hold_out} is not one of this map's matches")
            else:
                train, test = matches[:-1], matches[-1:]
            train_zs = [s[6] for m in train for s in m["samples"]]
            if calibrated and len(train_zs) >= 500:
                train_bands, train_mapping = calibrated_layout(slug, train_zs)
                hb = fit_calibrated(scorer, sheets, train, train_bands, train_mapping, roof_sheets, log=log)
                if hb is not None:
                    held = metrics(scorer, hb[0], test, train_bands, train_mapping, roof_sheets)["insideRatio"]
            elif len(train_zs) >= 500:
                train_bands = floor_bands(train_zs)
                hb = fit_map(scorer, sheets, train, train_bands, ns, roof_sheets, random.Random(RNG_SEED),
                             log=lambda *_: None,
                             orientations=orientations, free_rotation=free_rotation)
                if hb is not None:
                    train_mapping = {k: k + hb[1] for k in range(len(train_bands)) if 0 <= k + hb[1] < ns}
                    held = metrics(scorer, hb[0], test, train_bands, train_mapping, roof_sheets)["insideRatio"]
            if held is None:
                reasons["heldOutInsideRatio"] = "training fit or held-out preparation samples unavailable"
            met["heldOutMatch"] = test[0]["match"]
            met["heldOutMethod"] = HOLDOUT_METHOD
        else:
            reasons["heldOutInsideRatio"] = "only one local match of this map; nothing to hold out"
        met["heldOutInsideRatio"] = held
        m_per_px = 1 / T.s
        fitted = ((met["insideRatio"] or 0) >= FITTED_INSIDE
                  and (met["wallHitRatio"] if met["wallHitRatio"] is not None else 1) <= FITTED_WALLHIT
                  and (held >= FITTED_HELD_OUT if held is not None else not hold_out))
        status = "fitted" if fitted else "approximate"
        flip = "mirrored (det<0)" if T.f * 1 < 0 else "not mirrored (det>0)"
        # det of world->pixel = s^2 * f ; pixel v grows downward so f=-1 means world y is "up" on the sheet.
        search = ("8 axis orientations, free rotation" if free_rotation else
                  "engine convention: y mirrored, rotation 0 (from the full-search fits of coastline/clubhouse/chalet)")
        if calibrated:
            orientation = "orientation audit" if ORIENTATIONS != CONVENTION else "mirrored Y, locally refined rotation"
            search = ("audited floor bands; multi-start scale and translation with direct solid-wall occupancy "
                      f"and crossing penalties; {orientation}")
            caveats.append(f"Wall strokes are traced at up to {CALIBRATED_STROKES[slug][0]} px wide; "
                           "the displayed thickness is stylized, not a measured collision width.")
        else:
            search += "; scale x translation grid, then pattern search with wall-crossing penalty"
            if met.get("climbSamples"):
                search += "; exterior climb term"
        method = (f"track-occupancy fit, {len(matches)} match{'es' if len(matches) != 1 else ''}: similarity transform "
                  f"({search}); "
                  f"{m_per_px:.4f} m/px, rotation {math.degrees(T.theta) % 360:.2f} deg, pixelToWorld {flip}")
        if seed_published:
            method = ("refined from the published transform on the published bands; " + method)
        if not fitted:
            caveats.append(f"Registration is approximate: insideRatio {met['insideRatio']} / wallHitRatio "
                           f"{met['wallHitRatio']} / heldOutInsideRatio {held} do not meet the fitted thresholds "
                           f"(>= {FITTED_INSIDE} / <= {FITTED_WALLHIT} / >= {FITTED_HELD_OUT} when available).")
        if len(matches) == 1:
            caveats.append("Registered from a single local match; no held-out validation.")
        unassigned = [k for k in range(len(bands)) if k not in band_sheet]
        if unassigned:
            caveats.append("Native z levels without a blueprint sheet: " + ", ".join(str(bands[k]["z"]) for k in unassigned))
        unmapped = len(zs) - sum(bands[k]["count"] for k in band_sheet)
        if calibrated and unmapped:
            caveats.append(f"{unmapped} replay samples have no assigned sheet at their elevation.")
    M = T.pixel_to_world_matrix()

    # Floor levels: observed peaks where a band is assigned, else extrapolated.
    zbase = {}
    for k, s in band_sheet.items():
        zbase[s] = bands[k]["z"]
    known = sorted(zbase.items())
    if known:
        spacing = FLOOR_SPACING
        if len(known) >= 2:
            spacing = (known[-1][1] - known[0][1]) / (known[-1][0] - known[0][0])
        for i in range(ns):
            if i not in zbase:
                left = next(((k, z) for k, z in reversed(known) if k < i), None)
                right = next(((k, z) for k, z in known if k > i), None)
                if left and right:
                    zbase[i] = round(left[1] + (i - left[0]) * (right[1] - left[1]) / (right[0] - left[0]), 2)
                else:
                    ref_i, ref_z = left or right
                    zbase[i] = round(ref_z + (i - ref_i) * spacing, 2)
    else:
        for i in range(ns):
            zbase[i] = round(i * FLOOR_SPACING, 2)
        spacing = FLOOR_SPACING

    floors = []
    samples_by_floor: dict[str, list] = {}
    sheet_band = {s: k for k, s in band_sheet.items()}
    for i, (num, name) in enumerate(sheet_specs):
        sh = sheets[i]
        walls, hatches, footprint, parts = floor_geometry(sh, M, m_per_px, include_windows=i not in roof_sheets)
        if i in roof_sheets:
            height = ROOF_WALL_HEIGHT
        elif i + 1 < ns:
            height = round(zbase[i + 1] - zbase[i], 2)
        else:
            height = round(spacing, 2)
        k = sheet_band.get(i)
        zband = [bands[k]["lo"], bands[k]["hi"]] if k is not None else None
        fl = {
            "name": name,
            "sheet": num,
            "image": f"/blueprints/{slug}-{num}.jpg",
            "zBase": zbase[i],
            "height": height,
            "zBand": zband,
            "imageCorners": [world_pt(M, 0, 0), world_pt(M, w, 0), world_pt(M, w, h), world_pt(M, 0, h)],
            "walls": walls,
            "windows": window_geometry(sh, M, m_per_px) if i not in roof_sheets else [],
            "hatches": hatches,
            "footprint": footprint,
            "footprintParts": parts,
        }
        if zband is None:
            fl["reasons"] = {"zBand": "no native z level observed for this sheet" if status != "unregistered"
                             else "map not registered"}
        floors.append(fl)
        samples_by_floor[name] = []

    # Outside ground level: attacker spawn samples.
    spawn_z = [s[6] for m in matches for s in m["samples"] if s[2] == "Attack" and s[7] <= SPAWN_SECONDS]
    outside = {"zBase": round(percentile(spawn_z, 0.5), 2) if spawn_z else None}
    if not spawn_z:
        outside["reasons"] = {"zBase": "no attacker spawn samples"}

    doc.update({
        "registration": {
            "status": status,
            "method": method,
            "matches": [m["match"] for m in matches] if status != "unregistered" else [],
            "fitSources": {m["match"]: m.get("source") for m in matches} if status != "unregistered" else {},
            "metrics": {k: met.get(k) for k in ("insideRatio", "wallHitRatio", "heldOutInsideRatio")},
            "pixelToWorld": [[round(v, 6) for v in row] for row in M],
            "metersPerPixel": round(m_per_px, 5),
            "details": {k: v for k, v in met.items() if k not in ("insideRatio", "wallHitRatio", "heldOutInsideRatio")},
        },
        "floors": floors,
        "outside": outside,
        "caveats": caveats,
    })
    if reasons:
        doc["registration"]["reasons"] = reasons
    if bands:
        doc["registration"]["zLevels"] = [{"z": b["z"], "zBand": [b["lo"], b["hi"]], "samples": b["count"],
                                           "sheet": (sheet_specs[band_sheet[k]][0] if k in band_sheet else None)}
                                          for k, b in enumerate(bands)]

    # Previews
    rng2 = random.Random(7)
    by_sheet: dict[int, list] = {i: [] for i in range(ns)}
    for m in matches:
        for s in m["samples"]:
            k = band_of(s[6], bands) if bands else None
            si = band_sheet.get(k) if k is not None else None
            if si is not None:
                by_sheet[si].append(s)
    DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    for i, (num, name) in enumerate(sheet_specs):
        pts = by_sheet[i]
        sample = rng2.sample(pts, min(len(pts), 2500)) if pts else []
        samples_by_floor[name] = [(r2(s[4]), r2(s[5])) for s in sample]
        if status != "unregistered":
            col = lambda s: (0, 255, 255) if s[2] == "Defense" and s[3] <= PREP_SECONDS else ((255, 60, 60) if s[2] == "Attack" else (60, 255, 60))
            write_overlay_png(DEBUG_DIR / f"overlay_{slug}-{num}.png", BLUEPRINTS / f"{slug}-{num}.jpg", T,
                              [(s[4], s[5], col(s)) for s in rng2.sample(pts, min(len(pts), 20000))])
        write_extract_png(DEBUG_DIR / f"extract_{slug}-{num}.png", BLUEPRINTS / f"{slug}-{num}.jpg", sheets[i])
    write_svg(OUT_DIR / f"preview_{slug}.svg", doc, samples_by_floor if status != "unregistered" else {})
    text = json.dumps(doc, separators=(",", ":"))
    write_atomic(OUT_DIR / f"{slug}.json", text)
    log(f"  => {status} insideRatio={met.get('insideRatio')} wallHitRatio={met.get('wallHitRatio')} "
        f"heldOut={met.get('heldOutInsideRatio')} size={len(text) // 1024} KB ({time.time() - t_start:.0f}s)")
    return doc


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("maps", nargs="*", default=list(map3d.MAPS))
    ap.add_argument("--replays", type=Path, default=collect_tracks.DEFAULT_REPLAYS)
    ap.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    ap.add_argument("--cache", type=Path, default=collect_tracks.CACHE)
    ap.add_argument("--search-orientations", action="store_true",
                    help="search all 8 axis orientations and free rotation instead of the fixed convention")
    ap.add_argument("--match", action="append", default=[], metavar="NAME",
                    help="use only this cached match (repeatable), whatever its map label")
    ap.add_argument("--hold-out", metavar="NAME",
                    help="score the held-out inside ratio on this cached match instead of the last one")
    ap.add_argument("--trial", type=Path, metavar="DIR",
                    help="write outputs to DIR instead of research/map3d and out/map3d")
    ap.add_argument("--no-scan", action="store_true", help="use the track cache only; decode nothing")
    ap.add_argument("--seed-published", action="store_true",
                    help="refine from the published transform and z bands (requires --trial)")
    ap.add_argument("--keep-registration", action="store_true",
                    help="re-extract walls/breakables/hatches/windows only; reuse the published "
                         "pixelToWorld, zLevels, floor heights/bands and footprint (no tracks needed)")
    args = ap.parse_args(argv)
    if (args.seed_published or args.hold_out) and not args.trial:
        ap.error("--seed-published and --hold-out require --trial for audit comparison")
    if args.trial and args.trial.resolve() == HERE.resolve():
        ap.error("--trial must be separate from the published artifact directory")
    if args.keep_registration and (args.seed_published or args.hold_out):
        ap.error("--keep-registration cannot be combined with audit fit options")
    global ORIENTATIONS, FREE_ROTATION, OUT_DIR, DEBUG_DIR
    if args.search_orientations:
        ORIENTATIONS, FREE_ROTATION = ALL_ORIENTATIONS, True
    if args.trial:
        OUT_DIR = DEBUG_DIR = args.trial
        args.trial.mkdir(parents=True, exist_ok=True)
    replays = None if args.no_scan else args.replays
    summary = []
    for slug in args.maps:
        if slug not in map3d.MAPS:
            ap.error(f"unknown map {slug!r}")
        print(f"[{slug}]", flush=True)
        doc = build_map(slug, replays, args.parser, log=lambda *a: print(*a, flush=True),
                        only=set(args.match) or None, keep_registration=args.keep_registration,
                        seed_published=args.seed_published, hold_out=args.hold_out, cache=args.cache)
        reg = doc["registration"]
        summary.append((slug, reg["status"], reg["metrics"], [len(f["walls"]) for f in doc["floors"]]))
    print("\nmap        status        inside  wallHit  heldOut  walls/floor")
    for slug, status, m, counts in summary:
        print(f"{slug:10s} {status:13s} {m['insideRatio']!s:7s} {m['wallHitRatio']!s:8s} {m['heldOutInsideRatio']!s:8s} {counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
