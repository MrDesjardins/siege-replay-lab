"""Register blueprint sheets to the game with one overhead camera per map.

Two facts, both measured from saved replays, replace the old free similarity:

* Game walls are exactly parallel to the world axes (``wall_contacts.py``), so a
  plan is never rotated.
* The sheets are perspective renders from above. A higher floor is closer to
  the camera and drawn larger, so metres per pixel fall steadily with height.

A floor at height ``z`` is therefore placed by four numbers shared by the map::

    m(z) = m0 * (1 - slope * (z - z0))
    world = (X + m(z) * (u - 800), Y - m(z) * (v - 450))

``(800, 450)`` is the image centre. Clubhouse and Oregon need another axis; use
``--free-centre`` only where it wins on held-out matches.

The fit minimises solid-wall crossings per 1,000 steps, rewards walls that lie
where players slid along one, and keeps defenders in preparation indoors.

    python research/map3d/plan_camera.py fit chalet --split source
    python research/map3d/plan_camera.py fit fortress --global-search
    python research/map3d/plan_camera.py apply chalet --out out/map3d/camera

``fit`` reads ``out/map3d/contacts`` and writes ``out/map3d/camera/<slug>.fit.json``
with the held-out checks. ``apply`` writes a candidate geometry; nothing here
replaces a published map.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import random
import sys
from bisect import bisect_left
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
sys.path[:0] = [p for p in (str(ROOT), str(HERE)) if p not in sys.path]

import audit_alignment as audit  # noqa: E402
import map3d  # noqa: E402

CONTACTS = ROOT / "out" / "map3d" / "contacts"
PUBLIC = ROOT / "out" / "public-replays" / "MatchReplay"
OUT = ROOT / "out" / "map3d" / "camera"

CENTRE = (800.0, 450.0)      # image centre of the 1600 x 900 sheets
WALL_OFFSET_M = 0.46         # player centre to wall centreline while sliding
WALL_SIGMA_M = 0.06
MIN_OVERLAP_M = 0.3
CONTACT_WEIGHT = 100.0       # one full unit of wall agreement vs crossings per 1,000
INSIDE_WEIGHT = 300.0
INSIDE_TARGET = 0.97
SPREAD_WEIGHT = 300.0
SPREAD_TARGET = 0.35         # preparation positions span at least this much of the outline
STRAIGHTEN_DEG = 4.0
WALL_MAX_M = 0.45            # a pen stroke on a zoomed-out sheet covers metres; a wall does not
JOIN_M = 0.12                # parallel neighbours closer than this share one line


# --- Camera -----------------------------------------------------------------

def floor_scale(camera, z):
    return camera["m0"] * (1 - camera["slope"] * (z - camera["z0"]))


def floor_matrix(camera, z):
    m = floor_scale(camera, z)
    u0, v0 = camera.get("centre", CENTRE)
    return [[m, 0.0, camera["x"] - m * u0], [0.0, -m, camera["y"] + m * v0]]


def floor_heights(doc):
    return [floor["zBase"] for floor in doc["floors"]]


# --- Straight walls ---------------------------------------------------------

def straighten(walls, *, max_deg=STRAIGHTEN_DEG, join=JOIN_M):
    """Copy of ``walls`` with near-axis walls exactly on an axis.

    Neighbours that overlap or touch end to end within ``join`` across the wall
    move to their length-weighted common line. Diagonal walls are untouched.
    """
    out = [copy.copy(w) for w in walls]
    limit = math.tan(math.radians(max_deg))
    lines = {0: [], 1: []}
    for i, w in enumerate(out):
        dx, dy = w["b"][0] - w["a"][0], w["b"][1] - w["a"][1]
        if max(abs(dx), abs(dy)) < 1e-9:
            continue
        axis = 0 if abs(dx) <= limit * abs(dy) else 1 if abs(dy) <= limit * abs(dx) else None
        if axis is None:
            continue
        c = (w["a"][axis] + w["b"][axis]) / 2
        lo, hi = sorted((w["a"][1 - axis], w["b"][1 - axis]))
        lines[axis].append([c, lo, hi, i])
    for axis, rows in lines.items():
        rows.sort()
        group = list(range(len(rows)))

        def find(k):
            while group[k] != k:
                k = group[k]
            return k

        for p, (c, lo, hi, _) in enumerate(rows):
            for q in range(p + 1, len(rows)):
                c2, lo2, hi2, _ = rows[q]
                if c2 - c > join:
                    break
                a, b = find(p), find(q)
                if a != b and min(hi, hi2) - max(lo, lo2) >= -2 * join:
                    members = [r for k, r in enumerate(rows) if find(k) in (a, b)]
                    if max(r[0] for r in members) - min(r[0] for r in members) <= join:
                        group[b] = a
        groups = defaultdict(list)
        for k, row in enumerate(rows):
            groups[find(k)].append(row)
        for members in groups.values():
            length = sum(hi - lo for _, lo, hi, _ in members)
            line = round(sum(c * (hi - lo) for c, lo, hi, _ in members) / length, 2)
            for *_, i in members:
                a, b = list(out[i]["a"]), list(out[i]["b"])
                a[axis] = b[axis] = line
                out[i].update(a=a, b=b)
    return out


def square_outline(points, *, max_deg=STRAIGHTEN_DEG):
    """Outline with near-axis edges exactly on an axis; other edges keep their slope."""
    limit = math.tan(math.radians(max_deg))
    out = [list(p) for p in points]
    n = len(out)
    for axis in (0, 1):
        shared = list(range(n))
        for i in range(n):
            j = (i + 1) % n
            across, along = (abs(points[j][k] - points[i][k]) for k in (axis, 1 - axis))
            if along > 0 and across <= limit * along:
                a, b = shared[i], shared[j]
                shared = [a if s == b else s for s in shared]
        for root in set(shared):
            members = [i for i in range(n) if shared[i] == root]
            if len(members) > 1:
                value = round(sum(points[i][axis] for i in members) / len(members), 2)
                for i in members:
                    out[i][axis] = value
    return out


# --- Evidence ---------------------------------------------------------------

def floor_inverse(doc, floor):
    matrix = floor.get("pixelToWorld") or doc["registration"]["pixelToWorld"]
    inverse = map3d.invert(matrix)
    return lambda p: map3d.pixel_to_world(inverse, p[0], p[1])


class Sheets:
    """Pixel geometry of a published plan: walls, footprints, bands."""

    def __init__(self, slug, doc):
        self.slug, self.doc, self.floors = slug, doc, doc["floors"]
        pixel = []
        self.lines = []
        for floor in self.floors:
            to_px = floor_inverse(doc, floor)
            walls = [dict(w, a=to_px(w["a"]), b=to_px(w["b"])) for w in floor["walls"]]
            pixel.append({"walls": walls})
            lines = ([], [])
            for w in walls:
                du, dv = abs(w["a"][0] - w["b"][0]), abs(w["a"][1] - w["b"][1])
                if max(du, dv) < 3:
                    continue
                for axis in (0, 1):
                    if (du, dv)[axis] <= 0.1 * (du, dv)[1 - axis]:
                        lines[axis].append(((w["a"][axis] + w["b"][axis]) / 2,
                                            *sorted((w["a"][1 - axis], w["b"][1 - axis]))))
            self.lines.append(lines)
        scale = doc["registration"].get("metersPerPixel") or map3d.DEFAULT_M_PER_PX
        self.index = audit.WallIndex(pixel, cell=2 / scale)
        self.foot = audit.FootprintSet(slug, doc).scorer
        self.z = floor_heights(doc)
        self.extent = []
        for grid in self.foot.foot:
            rows = [y for y in range(self.foot.gh) if any(grid[y * self.foot.gw:(y + 1) * self.foot.gw])]
            cols = [x for x in range(self.foot.gw) if any(grid[x::self.foot.gw])]
            step = audit.builder.FOOT_STEP
            self.extent.append((step * (cols[-1] - cols[0] + 1), step * (rows[-1] - rows[0] + 1)) if rows else None)
        self.roof = {i for i, f in enumerate(self.floors) if f["name"] == "Roof"}
        used = [i for i, f in enumerate(self.floors) if f.get("zBand")]
        self.z0 = round(sum(self.z[i] for i in used) / len(used), 2)
        flat = [[line[0] for i in used for line in self.lines[i][axis]] for axis in (0, 1)]
        self.mid = [sum(v) / len(v) - c for v, c in zip(flat, CENTRE)]


def contact_lines(contacts):
    """Merge runs on one coordinate; repeats and long slides count more."""
    groups = defaultdict(list)
    for axis, fixed, lo, hi, z, *_ in contacts:
        groups[axis, round(fixed / 0.02), round(z)].append((fixed, lo, hi))
    return [(axis, sum(r[0] for r in rows) / len(rows), min(r[1] for r in rows), max(r[2] for r in rows),
             math.sqrt(min(4, len(rows)) * min(4, max(r[2] - r[1] for r in rows))))
            for (axis, *_), rows in groups.items()]


class Evidence:
    """Steps, wall contacts and preparation positions of some matches, per floor."""

    def __init__(self, sheets, matches, cap=None, seed=1):
        self.sheets = sheets
        self.matches = [m["match"] for m in matches]
        rng = random.Random(seed)
        steps, prep, runs = defaultdict(list), defaultdict(list), defaultdict(list)
        for match in matches:
            for rnd in match["rounds"]:
                for run in rnd.get("contacts", ()):
                    floor = audit.band_index(run[4], sheets.floors)
                    if floor is not None:
                        runs[floor].append(run)
                for name, track in rnd["tracks"].items():
                    defender = rnd["players"].get(name) == "Defense"
                    last = None
                    for row in track:
                        row = tuple(row[:4])
                        floor = audit.band_index(row[3], sheets.floors)
                        if floor is None:
                            last = None
                            continue
                        if defender and row[0] <= audit.PREP_SECONDS and floor not in sheets.roof:
                            prep[floor].append(row[1:3])
                        if last and audit.step_ok(*last, *row, sheets.floors):
                            steps[floor].append((*last[1:3], *row[1:3]))
                        last = row
        total = sum(map(len, steps.values()))

        def thin(groups, limit):
            size = sum(map(len, groups.values()))
            if not limit or size <= limit:
                return dict(groups)
            return {k: rng.sample(v, max(1, round(len(v) * limit / size))) for k, v in groups.items()}

        self.steps, self.prep, self.total = thin(steps, cap), thin(prep, cap and cap // 4), total
        self.span = {}
        for floor, points in self.prep.items():
            ordered = [sorted(p[i] for p in points) for i in (0, 1)]
            cut = len(points) // 100
            self.span[floor] = (len(points), *(v[-1 - cut] - v[cut] for v in ordered))
        self.contacts = {}
        for floor, found in runs.items():
            merged = contact_lines(found)
            self.contacts[floor] = [[line[1:] for line in merged if line[0] == axis] for axis in (0, 1)]
        self.weight = sum(line[3] for f in self.contacts.values() for side in f for line in side)

    def crossings(self, camera):
        hits = 0
        for floor, steps in self.steps.items():
            hits += self.floor_hits(floor, floor_matrix(camera, self.sheets.z[floor]), steps)
        return 1000 * hits / max(1, sum(map(len, self.steps.values())))

    def floor_hits(self, floor, matrix, steps):
        m, x0, y0 = matrix[0][0], matrix[0][2], matrix[1][2]
        crosses = self.sheets.index.crosses
        return sum(crosses(floor, (x - x0) / m, (y0 - y) / m, (x1 - x0) / m, (y0 - y1) / m)
                   for x, y, x1, y1 in steps)

    def agreement(self, camera, sigma=WALL_SIGMA_M):
        """Weighted share of contact lines that have a plan wall at wall distance."""
        score = 0.0
        for floor, sides in self.contacts.items():
            matrix = floor_matrix(camera, self.sheets.z[floor])
            for axis in (0, 1):
                k, c = matrix[axis][axis], matrix[axis][2]
                k2, c2 = matrix[1 - axis][1 - axis], matrix[1 - axis][2]
                walls = sorted((k * line + c, min(k2 * a, k2 * b) + c2, max(k2 * a, k2 * b) + c2)
                               for line, a, b in self.sheets.lines[floor][axis])
                keys = [w[0] for w in walls]
                reach = WALL_OFFSET_M + 3 * sigma
                for fixed, lo, hi, weight in sides[axis]:
                    best = 0.0
                    for line, a, b in walls[bisect_left(keys, fixed - reach):bisect_left(keys, fixed + reach)]:
                        if min(b, hi) - max(a, lo) > MIN_OVERLAP_M:
                            best = max(best, math.exp(-((abs(fixed - line) - WALL_OFFSET_M) / sigma) ** 2 / 2))
                    score += best * weight
        return score / max(1e-9, self.weight)

    def inside(self, camera):
        hit = count = 0
        for floor, points in self.prep.items():
            (m, _, x0), (_, _, y0) = floor_matrix(camera, self.sheets.z[floor])
            foot = self.sheets.foot
            hit += sum(bool(foot.inside(foot.foot[floor], (x - x0) / m, (y0 - y) / m)) for x, y in points)
            count += len(points)
        return hit / max(1, count)

    def spread(self, camera):
        """How much of the outline the defenders' preparation positions span.

        Without this a plan drawn far too large wins: everyone fits in one room
        and crosses nothing.
        """
        share = count = 0
        for floor, (n, dx, dy) in self.span.items():
            if self.sheets.extent[floor]:
                m = floor_scale(camera, self.sheets.z[floor])
                w, h = self.sheets.extent[floor]
                share += n * min(dx / (w * m), dy / (h * m))
                count += n
        return share / max(1, count)

    def cost(self, camera, sigma=WALL_SIGMA_M):
        return (self.crossings(camera) - CONTACT_WEIGHT * self.agreement(camera, sigma)
                + INSIDE_WEIGHT * max(0.0, INSIDE_TARGET - self.inside(camera))
                + SPREAD_WEIGHT * max(0.0, SPREAD_TARGET - self.spread(camera)))

    def report(self, camera):
        return {"matches": self.matches, "steps": sum(map(len, self.steps.values())),
                "crossingsPer1000": round(self.crossings(camera), 2),
                "contactAgreement": round(self.agreement(camera), 3),
                "insideRatio": round(self.inside(camera), 4), "spread": round(self.spread(camera), 3),
                "floors": {self.sheets.floors[f]["name"]: round(
                    1000 * self.floor_hits(f, floor_matrix(camera, self.sheets.z[f]), s) / len(s), 1)
                    for f, s in sorted(self.steps.items()) if s}}


# --- Search -----------------------------------------------------------------

def _pack(sheets, p):
    """Search variables hold the middle of the plan still while the scale moves."""
    u, v = p[4:] or CENTRE
    du, dv = sheets.mid[0] + CENTRE[0] - u, sheets.mid[1] + CENTRE[1] - v
    camera = {"m0": p[0], "slope": p[1], "x": p[2] - p[0] * du, "y": p[3] + p[0] * dv, "z0": sheets.z0}
    return {**camera, "centre": [u, v]} if len(p) > 4 else camera


def _unpack(sheets, c):
    u, v = c.get("centre", CENTRE)
    du, dv = sheets.mid[0] + CENTRE[0] - u, sheets.mid[1] + CENTRE[1] - v
    return [c["m0"], c["slope"], c["x"] + c["m0"] * du, c["y"] - c["m0"] * dv, *c.get("centre", ())]


def refine(evidence, camera, shift=0.3):
    sheets = evidence.sheets
    p = _unpack(sheets, camera)
    best = evidence.cost(_pack(sheets, p))
    step = [p[0] * 0.025 * shift, 0.002, shift, shift, *([400 * shift] * 2 if len(p) > 4 else [])]
    while step[2] > 0.006:
        moved = False
        for i in (2, 3, 0, 1, 4, 5)[:len(p)]:
            for sign in (1, -1):
                trial = p[:]
                trial[i] += sign * step[i]
                if not -0.004 <= trial[1] <= 0.03 or any(abs(c - d) > 1500 for c, d in zip(trial[4:], CENTRE)):
                    continue
                cost = evidence.cost(_pack(sheets, trial))
                if cost < best - 1e-9:
                    p, best, moved = trial, cost, True
                    break
        if not moved:
            step = [s / 2 for s in step]
    return best, _pack(sheets, p)


def published_seed(sheets):
    if getattr(sheets, "seed", None):
        return dict(sheets.seed)
    registration = sheets.doc["registration"]
    if registration.get("camera"):
        return dict(registration["camera"])
    (a, b, _), _ = matrix = registration["pixelToWorld"]
    u, v = sheets.mid[0] + CENTRE[0], sheets.mid[1] + CENTRE[1]
    x, y = map3d.pixel_to_world(matrix, u, v)
    return _pack(sheets, [math.hypot(a, b), 0.005, x, y])


def search(evidence, small, *, wide=False, free_centre=False, log=print):
    """Grid over scale, perspective and position, then local refinement."""
    sheets = evidence.sheets
    if wide:
        points = [p for group in small.prep.values() for p in group]
        centre = [sorted(p[i] for p in points)[len(points) // 2] for i in (0, 1)]
        scales = [0.045 * 1.03 ** k for k in range(66)]
        shifts = [1.5 * k for k in range(-5, 6)]
    else:
        seed = _unpack(sheets, published_seed(sheets))
        centre = seed[2:]
        scales = [seed[0] * (1 + k * 0.015) for k in range(-11, 11)]
        shifts = [0.6 * k for k in range(-4, 5)]
    found = []
    for scale in scales:
        for slope in (0.003, 0.009):
            rows = []
            for dx in shifts:
                for dy in shifts:
                    camera = _pack(sheets, [scale, slope, centre[0] + dx, centre[1] + dy])
                    rows.append((small.cost(camera, 0.25), dx, dy, camera))
            rows.sort(key=lambda r: r[0])
            found += rows[:2]
    found.sort(key=lambda r: r[0])
    if wide:
        rough = min((refine(small, row[3], 0.7) for row in found[:30]), key=lambda r: r[0])
        log(f"    global {rough[0]:.2f} at {rough[1]['m0']:.4f} m/px", flush=True)
        sheets.seed = rough[1]
        return search(evidence, small, free_centre=free_centre, log=log)
    local = sorted((refine(small, row[3]) for row in found[:30]), key=lambda r: r[0])
    if free_centre:
        local = sorted((refine(small, {**camera, "centre": list(CENTRE)}) for _, camera in local[:10]),
                       key=lambda r: r[0])
    final = sorted((refine(evidence, camera) for _, camera in local[:5]), key=lambda r: r[0])
    log(f"    best {final[0][0]:.2f}, next " + ", ".join(f"{c:.2f}@{v['m0']:.4f}" for c, v in final[1:]), flush=True)
    return final


def old_crossings(sheets, evidence):
    if sheets.doc["registration"]["status"] == "unregistered":
        return None
    index = audit.WallIndex(sheets.floors)
    hits = sum(index.crosses(f, *s) for f, steps in evidence.steps.items() for s in steps)
    return round(1000 * hits / max(1, sum(map(len, evidence.steps.values()))), 2)


def load_matches(slug, cache=CONTACTS):
    out = []
    for path in sorted(cache.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        rounds = [r for r in doc["rounds"] if r.get("map") == slug and r.get("tracks")]
        if rounds:
            out.append({"match": doc["match"], "rounds": rounds,
                        "builds": sorted({str(r.get("build")) for r in rounds})})
    return out


def split_matches(matches, how):
    if len(matches) == 1:
        rounds = matches[0]["rounds"]
        return [(f"{name} rounds", [{**matches[0], "rounds": part}])
                for name, part in (("even", rounds[::2]), ("odd", rounds[1::2]))]
    public = [m for m in matches if (PUBLIC / m["match"]).is_dir()]
    local = [m for m in matches if m not in public]
    if how == "source" and public and local:
        return [("public", public), ("local", local)]
    return [("even", matches[::2]), ("odd", matches[1::2])] if len(matches) > 1 else []


STOREY_TOP_M = 3.2       # nobody stands this far above a storey's floor and is still on it
MIN_ROOF_ROWS = 200


def place_floors(slug, doc, matches):
    """Give an unregistered plan its floor bands and heights from the tracks."""
    import build_map3d

    doc = copy.deepcopy(doc)
    floors = doc["floors"]
    heights = [row[3] for m in matches for r in m["rounds"] for t in r["tracks"].values() for row in t]
    bands, mapping = build_map3d.calibrated_layout(slug, heights)
    levels = []
    for k, band in enumerate(bands):
        sheet = mapping.get(k)
        levels.append({"z": band["z"], "zBand": [band["lo"], band["hi"]], "samples": band["count"],
                       "sheet": floors[sheet]["sheet"] if sheet is not None else None})
        if sheet is not None:
            floors[sheet].update(zBase=band["z"], zBand=[band["lo"], band["hi"]])
            floors[sheet].pop("reasons", None)
    for low, high in zip(floors, floors[1:]):
        if not high["zBand"]:
            high["zBase"] = round(low["zBase"] + 4.4, 2)
            high["reasons"] = {"zBand": "no native z level observed for this sheet"}
        low["height"] = round(high["zBase"] - low["zBase"], 2)
    spawn = sorted(track[0][3] for m in matches for r in m["rounds"] for name, track in r["tracks"].items()
                   if track and r["players"].get(name) == "Attack")
    doc["outside"] = {"zBase": round(spawn[len(spawn) // 2], 2)}
    doc["registration"]["zLevels"] = levels
    return doc


def split_roof(doc, matches):
    """Give the roof its own level when the top storey's band runs up through it.

    Players on a roof otherwise count as walking through the walls of the storey
    below. Mutates and returns ``doc``.
    """
    floors = doc["floors"]
    roof = next((f for f in floors if f["name"] == "Roof"), None)
    top = next((f for f in reversed(floors) if f is not roof and f.get("zBand")), None)
    if not roof or roof.get("zBand") or not top:
        return doc
    low, high = top["zBand"]
    edge = round(top["zBase"] + STOREY_TOP_M, 2)
    above = sorted(row[3] for m in matches for r in m["rounds"] for t in r["tracks"].values()
                   for row in t if edge <= row[3] < high)
    if edge >= high or len(above) < MIN_ROOF_ROWS:
        return doc
    counts = {}
    for z in above:
        counts[round(z, 1)] = counts.get(round(z, 1), 0) + 1
    level = max(counts, key=lambda z: (counts[z], -z))
    if sum(abs(z - level) <= 0.3 for z in above) < len(above) / 2:
        level = roof["zBase"]  # a pitched roof has no single height: keep the estimate
    top["zBand"] = [low, edge]
    roof.update(zBase=level, zBand=[edge, high])
    roof.pop("reasons", None)
    top["height"] = round(level - top["zBase"], 2)
    levels = doc["registration"].setdefault("zLevels", [])
    for row in levels:
        if row["sheet"] == top["sheet"]:
            row.update(zBand=[low, edge], samples=max(0, row["samples"] - len(above)))
    levels.append({"z": level, "zBand": [edge, high], "samples": len(above), "sheet": roof["sheet"]})
    return doc


def fit(slug, doc, *, how="source", wide=False, free_centre=False, seed=None, cut_doors=True, log=print):
    matches = load_matches(slug)
    if not matches:
        raise SystemExit(f"{slug}: no wall contacts collected")
    if not any(f.get("zBand") for f in doc["floors"]):
        doc = place_floors(slug, doc, matches)
    import passages  # passages builds on this module
    doc = split_roof(copy.deepcopy(doc), matches)
    if cut_doors:
        doc = passages.cut_doors(doc)
    sheets = Sheets(slug, doc)
    if seed:
        sheets.seed = {"m0": seed[0], "slope": 0.005, "x": seed[1], "y": seed[2], "z0": sheets.z0}
    groups = split_matches(matches, how)
    checks, seeds = [], []
    for k, (name, train) in enumerate(groups):
        log(f"  {slug}: fit on {name} ({len(train)})", flush=True)
        final = search(Evidence(sheets, train, 12000), Evidence(sheets, train, 2500, 2), wide=wide,
                       free_centre=free_centre, log=log)
        seeds += [c for _, c in final]
        other, held = groups[1 - k]
        test = Evidence(sheets, held)
        row = {"trainedOn": name, "testedOn": other, "camera": final[0][1],
               "before": old_crossings(sheets, test), **test.report(final[0][1])}
        checks.append(row)
        log("   ", json.dumps({k: v for k, v in row.items() if k != "matches"}), flush=True)
    everything = Evidence(sheets, matches, 24000)
    final = [refine(everything, c) for c in seeds] or search(
        everything, Evidence(sheets, matches, 2500, 2), wide=wide, free_centre=free_centre, log=log)
    cost, camera = min(final, key=lambda r: r[0])
    full = Evidence(sheets, matches)
    result = {"slug": slug, "camera": {k: [round(c, 1) for c in v] if k == "centre" else round(v, 6) for k, v in camera.items()}, "cost": round(cost, 2),
              "matches": [m["match"] for m in matches], "builds": sorted({b for m in matches for b in m["builds"]}),
              "before": old_crossings(sheets, full), "all": full.report(camera), "heldOut": checks}
    log("  final", json.dumps({k: v for k, v in result.items() if k not in ("heldOut", "matches")}), flush=True)
    return result


# --- Candidate geometry -----------------------------------------------------

def traced_outlines(slug, floor, m_per_px):
    """Building outlines of the installed sheet, largest first (sheet pixels)."""
    import build_map3d
    path = build_map3d.BLUEPRINTS / f"{slug}-{floor['sheet']}.jpg"
    if not path.is_file():
        return None
    return build_map3d.extract_sheet(path, trace_bounds=build_map3d.TRACE_BOUNDS.get((slug, floor["sheet"])),
                                     m_per_px=m_per_px).outlines


def reference_sheet(doc):
    """The sheet whose matrix the top-level registration keeps.

    An explicit ``registration.referenceSheet`` wins; otherwise use the floor
    whose published matrix matches the top-level one; otherwise the sheet named
    ``1F``. This keeps a renamed or non-1F reference sheet across a refit.
    """
    registration = doc.get("registration") or {}
    floors = doc.get("floors") or []
    explicit = registration.get("referenceSheet")
    if isinstance(explicit, int) and not isinstance(explicit, bool) \
            and any(floor.get("sheet") == explicit for floor in floors):
        return explicit
    matrix = registration.get("pixelToWorld")
    if matrix is not None:
        for floor in floors:
            if floor.get("pixelToWorld") == matrix:
                return floor.get("sheet")
    floor = next((floor for floor in floors if floor.get("name") == "1F"), floors[0] if floors else None)
    return floor.get("sheet") if floor else None


def apply_camera(doc, result):
    """Move every sheet-derived shape of ``doc`` to the fitted camera."""
    matches = load_matches(result["slug"])
    if not any(f.get("zBand") for f in doc["floors"]):
        doc = place_floors(result["slug"], doc, matches)
    doc = split_roof(copy.deepcopy(doc), matches)
    out = copy.deepcopy(doc)
    camera = result["camera"]
    for floor, old in zip(out["floors"], doc["floors"]):
        to_px = floor_inverse(doc, old)
        matrix = floor_matrix(camera, floor["zBase"])
        before = old.get("metersPerPixel") or doc["registration"]["metersPerPixel"]
        ratio = matrix[0][0] / before

        def move(p):
            x, y = map3d.pixel_to_world(matrix, *to_px(p))
            return [round(x, 2), round(y, 2)]

        for key in ("walls", "windows"):
            floor[key] = [dict(w, a=move(w["a"]), b=move(w["b"]),
                               thickness=round(min(WALL_MAX_M, max(0.05, w["thickness"] * ratio)), 2))
                          for w in old.get(key) or []]
            floor[key] = straighten(floor[key])
        floor["hatches"] = [dict(h, center=move(h["center"]), size=[round(v * ratio, 2) for v in h["size"]])
                            for h in old.get("hatches") or []]
        outlines = traced_outlines(result["slug"], old, before)
        if outlines:
            floor["footprintParts"] = [square_outline([[round(v, 2) for v in map3d.pixel_to_world(matrix, *p)]
                                                       for p in part]) for part in outlines]
            floor["footprint"] = floor["footprintParts"][0]
        elif old.get("footprint"):
            floor["footprint"] = [move(p) for p in old["footprint"]]
            floor["footprintParts"] = [[move(p) for p in part] for part in old.get("footprintParts") or []]
        floor["imageCorners"] = [[round(v, 2) for v in map3d.pixel_to_world(matrix, u, v)]
                                 for u, v in ((0, 0), (1600, 0), (1600, 900), (0, 900))]
        floor["pixelToWorld"] = [[round(v, 6) for v in row] for row in matrix]
        floor["metersPerPixel"] = round(matrix[0][0], 6)
    registration = out["registration"]
    main_sheet = reference_sheet(doc)
    main = next((f for f in out["floors"] if f.get("sheet") == main_sheet), out["floors"][0])
    held = [c for c in result["heldOut"]]
    registration.update(
        status="fitted", pixelToWorld=main["pixelToWorld"], metersPerPixel=main["metersPerPixel"],
        referenceSheet=main.get("sheet"),
        camera=camera, matches=result["matches"],
        method=(f"overhead camera fit, {len(result['matches'])} matches: rotation 0, "
                f"{camera['m0']:.4f} m/px at z {camera['z0']}, {100 * camera['slope']:.2f}% smaller per metre up; "
                "solid-wall crossings, wall-contact lines and preparation containment"),
        metrics={"insideRatio": result["all"]["insideRatio"], "wallHitRatio": None,
                 "heldOutInsideRatio": min((c["insideRatio"] for c in held), default=None),
                 "crossingsPer1000": result["all"]["crossingsPer1000"],
                 "heldOutCrossingsPer1000": max((c["crossingsPer1000"] for c in held), default=None),
                 "contactAgreement": result["all"]["contactAgreement"]})
    registration["details"] = {"heldOut": [{k: v for k, v in c.items() if k != "matches"} for c in held],
                               "builds": result["builds"]}
    for key in ("fitSources", "reasons"):
        registration.pop(key, None)
    out["caveats"] = [
        "Walls are traced from Ubisoft's 2D blueprint sheets and placed with one overhead camera per map; "
        "they are a stylized plan, not the game's collision mesh. Windows have approximate sill and lintel heights.",
        "Wall heights are uniform per floor (next floor's zBase minus this one).",
        "Traced walls that players of at least three matches walked through are opened or dropped.",
    ]
    if len(result["matches"]) == 1:
        out["caveats"][-1] = "Registered from a single match; only its rounds could be held out, and no wall was opened."
    return out


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("command", choices=("fit", "apply"))
    cli.add_argument("slug", choices=sorted(map3d.MAPS))
    cli.add_argument("--geometry", type=Path, help="start from this map3d/1 file instead of the published one")
    cli.add_argument("--split", choices=("source", "alternate"), default="source")
    cli.add_argument("--global-search", action="store_true", help="ignore the current placement")
    cli.add_argument("--free-centre", action="store_true", help="let the camera axis leave the image centre")
    cli.add_argument("--seed", type=float, nargs=3, metavar=("M_PER_PX", "X", "Y"),
                     help="start near this scale and image-centre position, read off the walked area by eye")
    cli.add_argument("--keep-doors", action="store_true",
                     help="fit against the traced walls without cutting printed doors (Outback fits better so)")
    cli.add_argument("--out", type=Path, default=OUT)
    args = cli.parse_args(argv)
    doc = json.loads((args.geometry or HERE / f"{args.slug}.json").read_text(encoding="utf-8"))
    args.out.mkdir(parents=True, exist_ok=True)
    saved = args.out / f"{args.slug}.fit.json"
    if args.command == "fit":
        saved.write_text(json.dumps(fit(args.slug, doc, how=args.split, wide=args.global_search,
                                        free_centre=args.free_centre, seed=args.seed, cut_doors=not args.keep_doors), indent=1))
    else:
        moved = apply_camera(doc, json.loads(saved.read_text(encoding="utf-8")))
        (args.out / f"{args.slug}.json").write_text(json.dumps(moved, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
