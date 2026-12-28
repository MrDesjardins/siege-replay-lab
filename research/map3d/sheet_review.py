"""Propose printed walls the plans lack, doorways and windows, and unsupported breakable strokes.

    cd ui && node --experimental-strip-types scripts/export-plan-geometry.mjs --base && cd ..
    PYTHONPATH=out/fitlibs python research/map3d/sheet_review.py [--write]

``--write`` produces ``ui/src/aim/theater/sheetReviewData.ts``. Nothing in the published
map JSON changes. Hand decisions live in ``review/openings.json``, kept out of the map JSON folder, and are
matched by sheet coordinates, never by wall index.

Cues, on the official 1600x900 sheet:
- a wall line is bright white; a doorway is one dark core inside it or a clean gap, a
  window two dark cores;
- a real breakable wall alternates yellow and black along its own line.
Missing walls come from ``wall_additions.py``: a second-drawing line on the sheet's
own ink, or a hand trace in ``review/walls.json``. There ``drop`` names a drawn
stroke that a traced polyline replaces, ``reject`` a proposal the print does not support.
Printed stairs are hand readings only, ``review/stairs.json``; ``--write`` checks them and
produces ``sheetReviewStairs.ts``. They carry no height or climb direction.
An automatic opening also needs a second cue from the RainbowReplays drawing (a barricade
mark, a window, or a gap between collinear walls). That drawing states no game build and
omits real structures. Nothing here was checked against in-game footage.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from pathlib import Path

import imaging
import audit_alignment as audit
import plan_scoreboard as scoreboard
import room_labels
import wall_additions as walls_added

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = ROOT / "ui/src/aim/theater/sheetReviewData.ts"
BASE = ROOT / "out/plans/geometry-base.json"
REVIEW = HERE / "review/openings.json"
TRACES = HERE / "review/walls.json"
STAIRS = HERE / "review/stairs.json"
CROSSINGS = HERE / "review/crossings.json"
COVERAGE = HERE / "review/coverage.json"
DATA_INPUTS = (REVIEW, TRACES, CROSSINGS)
TRACKS = HERE / "tracks"
STAIRS_OUT = ROOT / "ui/src/aim/theater/sheetReviewStairs.ts"

OPENING_M = (.7, 3.2)
LANE_M = .5              # saved crossing or destruction this close keeps an amber span
DOUBLE_M = .6             # solid wall this close alongside already draws the line
DASH_MIN, SWITCH_MIN = .15, .07
HATCH_PAD = 5
WHITE_SHARE = .6           # this much printed wall under an amber stroke makes it solid
THIN_WALL_SCALE = .15      # m/px above which walls are printed thin (Kafe, Hereford, Plane)
CLOSEQUARTER_SCALE = .065  # no published scale; from the 30-39 px floor hatches
REACH = 7                  # pixels looked at either side of a wall line
THIN_SHARE = .2            # thin white over more of a stretch than this is printed wall, not a gap
PURE, LIGHT, BLACK = 210, 95, 30  # least channel of printed wall white, of a light edge, of a black slot


def colour(r: int, g: int, b: int, white: int = 170, tinted: bool = False) -> str:
    """One pixel: ``Y`` hazard yellow, ``W`` wall white, ``D`` dark, else neither.

    ``tinted`` adds ``d``, a slot seen through the red line-of-sight hatching. Walls
    under the hatching are dimmer, hence the second, lower ``white``.
    """
    if r > 140 and g > 100 and b < .65 * r and b < .7 * g:
        return "Y"
    if min(r, g, b) >= white:
        return "W"
    if max(r, g, b) < 150:
        return "D"
    return "d" if tinted and min(r, g, b) < 150 else "."


def dim_hazard(r: int, g: int, b: int) -> bool:
    """Hazard yellow as the small thin-wall sheets print it, darker and olive."""
    return r >= 100 and g >= 100 and g >= .8 * r and min(r, g) - b >= 65


def tone(value: int) -> str:
    """One pixel's least channel: ``P`` wall white, ``g`` lighter than floor, ``k`` black, else ``.``."""
    return "P" if value >= PURE else "g" if value >= LIGHT else "k" if value < BLACK else "."


def thin_wall(tones: str) -> bool:
    """Whether one cut, in ``tone`` letters, is a thin printed wall: pure white with only
    antialiasing beside it and no black slot core nearby. A door or window slot is a wider
    light-grey or black strip."""
    centre = len(tones) // 2
    # A short black run with light beside it, clear of the window's edge, is a slot core.
    # Black floor beyond the white runs on to the edge.
    window = tones[centre - 5:centre + 6]
    for m in re.finditer("k+", window):
        if 0 < m.start() and m.end() < len(window) and m.end() - m.start() <= 4 \
                and set("Pg") & {window[m.start() - 1], window[m.end()]}:
            return False
    near = [m.span() for m in re.finditer("[Pg]+", tones) if m.start() <= centre + 2 and m.end() > centre - 2]
    return any("P" in tones[a:b] and tones[a:b].count("g") <= 2 for a, b in near)


def classify_profile(row: str, solid: int = 4, tones: str | None = None) -> str:
    """One cut across a wall line, as ``colour`` letters.

    ``W`` solid wall, ``1`` one dark core between white (door slot), ``2`` two or more
    (window strip), ``B`` hazard paint, ``t`` pure white thinner than a wall, which is
    printed all the same and so is never a gap, ``0`` no wall printed here (light-grey
    and black slots are ``0`` too). ``tones`` (the same cut in ``tone`` letters) tells
    ``t`` from a slot; without it any thin white is ``t``.
    """
    centre = len(row) // 2
    # Yellow beside a broad white run is floor or furniture next to a wall.
    painted = "Y" in row[centre - 3:centre + 4] and "WWWW" not in row[centre - 6:centre + 7]
    if painted:
        return "B"
    faint = lambda bare: bare if tones is None or not thin_wall(tones) else "t"
    whites = [m.span() for m in re.finditer("W+", row)]
    if not whites:
        return "0"
    # The white runs that belong to this line: chained across cores of up to 4 px.
    groups = [[whites[0]]]
    for run in whites[1:]:
        if run[0] - groups[-1][-1][1] <= 4:
            groups[-1].append(run)
        else:
            groups.append([run])
    group = min(groups, key=lambda g: max(g[0][0] - centre, centre - g[-1][1] + 1, 0))
    if max(group[0][0] - centre, centre - group[-1][1] + 1, 0) > 3:
        return "0"
    cores = sum(bool(set("Dd") & set(row[a[1]:b[0]])) for a, b in zip(group, group[1:]))
    if cores:
        return "1" if cores == 1 else "2"
    return "W" if max(b - a for a, b in group) >= solid else faint("0")


def openings_in(labels: str, short: float, long: float, flank: int = 3) -> list[tuple[int, int, str]]:
    """``(start, end, kind)`` for stretches with solid wall on both sides.

    Jamb ticks and grain break a stretch for a few pixels, so only ``flank`` solid
    samples in a row end one. ``kind`` is the label most of the stretch carries.
    """
    solid = [m.span() for m in re.finditer("[WB]{%d,}" % flank, labels)]
    out = []
    for (_, start), (end, _) in zip(solid, solid[1:]):
        if not short <= end - start <= long:
            continue
        inner = labels[start:end]
        kind = max("012", key=inner.count)
        if (inner.count(kind) >= .6 * len(inner) and inner.count("B") <= .1 * len(inner)
                and inner.count("t") <= THIN_SHARE * len(inner)):
            out.append((start, end, kind))
    return out


def dash_stats(row: str) -> tuple[float, float]:
    """``(balance, switches)`` of one line of ``colour`` letters: the smaller of the
    yellow and dark shares, and yellow-to-dark changes per pixel."""
    n = max(1, len(row))
    marks = [c for c in row if c in "YD"]
    switches = sum(a != b for a, b in zip(marks, marks[1:]))
    return min(row.count("Y"), row.count("D")) / n, switches / n


def is_hazard(rows: list[str]) -> bool:
    return any(balance >= DASH_MIN and switches >= SWITCH_MIN for balance, switches in map(dash_stats, rows))


def hazard_along(sheet: "Sheet", span) -> bool:
    """Alternating hazard dashes on or within 5 px beside a stroke."""
    return is_hazard([sheet.along(span, d) for d in range(-5, 6)])


def in_hatch(span, hatches, pad: float = HATCH_PAD) -> bool:
    return any(all(u - pad <= x <= u + w + pad and v - pad <= y <= v + h + pad
                   for x, y in (span[:2], span[2:])) for u, v, w, h in hatches)


def printed_share(sheet: "Sheet", span) -> float:
    """How much of a stroke lies on a printed wall line (white, or a slot in one)."""
    ax, ay, bx, by = span
    length = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / length, (by - ay) / length
    labels = [classify_profile(sheet.profile(ax + ux * s, ay + uy * s, -uy, ux), sheet.solid)
              for s in range(int(length) + 1)]
    return sum(label in "W12" for label in labels) / len(labels)


def doubles(span, walls, reach: float) -> bool:
    """Whether drawn solid wall already runs alongside (almost) the whole stroke."""
    along = [w for w in walls if parallel(span, w)]
    points = list(scoreboard.points([span], 2))
    return bool(along) and sum(scoreboard.distance(along, x, y) <= reach for x, y in points) >= .8 * len(points)


def near_any(span, points, reach: float) -> bool:
    return any(scoreboard.distance([span], x, y) <= reach for x, y in points)


def merge_lines(spans, reach: float, gap: float):
    """Collinear spans as ``(origin, direction, start, end)``; gaps up to ``gap`` join."""
    lines = []
    for ax, ay, bx, by in sorted(spans, key=lambda s: -math.hypot(s[2] - s[0], s[3] - s[1])):
        length = math.hypot(bx - ax, by - ay)
        if length < 1:
            continue
        ux, uy = (bx - ax) / length, (by - ay) / length
        for line in lines:
            (ox, oy), (dx, dy) = line["o"], line["d"]
            if abs(ux * dx + uy * dy) < .995:
                continue
            if max(abs((x - ox) * dy - (y - oy) * dx) for x, y in ((ax, ay), (bx, by))) > reach:
                continue
            t = sorted(((x - ox) * dx + (y - oy) * dy) for x, y in ((ax, ay), (bx, by)))
            line["parts"].append(tuple(t))
            break
        else:
            if ux < -1e-9 or (abs(ux) <= 1e-9 and uy < 0):
                ux, uy, ax, ay, bx, by = -ux, -uy, bx, by, ax, ay
            lines.append({"o": (ax, ay), "d": (ux, uy), "parts": [(0, length)]})
    for line in lines:
        runs = []
        for start, end in sorted(line["parts"]):
            if runs and start - runs[-1][1] <= gap:
                runs[-1][1] = max(runs[-1][1], end)
            else:
                runs.append([start, end])
        for start, end in runs:
            yield line["o"], line["d"], start, end


# Two readings of the same print: each finds openings the other misses.
READINGS = ((170, False), (160, True))


class Sheet:
    reading = READINGS[0]
    solid = 4            # white pixels across a solid wall; small-scale sheets print 2-3
    dim = False          # also read dim hazard paint (wall additions on thin sheets)

    def __init__(self, path: Path, pixels=None):
        """``pixels`` is ``(width, height, red, green, blue)`` in place of a sheet file."""
        if pixels is None and not path.is_file():
            raise SystemExit(f"missing official sheet {path}; fetch it with research/map3d/fetch_blueprints.py")
        self.w, self.h, *self.rgb = pixels or imaging.decode_rgb(path)

    def at(self, x: float, y: float) -> str:
        u, v = int(x + .5), int(y + .5)
        if not (0 <= u < self.w and 0 <= v < self.h):
            return "."
        i = v * self.w + u
        r, g, b = self.rgb[0][i], self.rgb[1][i], self.rgb[2][i]
        return "Y" if self.dim and dim_hazard(r, g, b) else colour(r, g, b, *self.reading)

    def tones(self, x, y, nx, ny) -> str:
        """The same cut as ``profile``, in ``tone`` letters."""
        out = []
        for d in range(-REACH, REACH + 1):
            u, v = int(x + nx * d + .5), int(y + ny * d + .5)
            i = v * self.w + u
            out.append(tone(min(self.rgb[0][i], self.rgb[1][i], self.rgb[2][i])) if 0 <= u < self.w and 0 <= v < self.h else ".")
        return "".join(out)

    def profile(self, x, y, nx, ny) -> str:
        return "".join(self.at(x + nx * d, y + ny * d) for d in range(-REACH, REACH + 1))

    def along(self, span, offset: float) -> str:
        ax, ay, bx, by = span
        length = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax) / length, (by - ay) / length
        return "".join(self.at(ax + ux * s - uy * offset, ay + uy * s + ux * offset) for s in range(int(length) + 1))


def flanked(span, walls, step: float = 5, reach: float = 4) -> bool:
    """Whether drawn wall carries on along the same line past both ends of a gap.

    Without this, a cut across a corridor reads its two side walls as jambs.
    """
    length = math.hypot(span[2] - span[0], span[3] - span[1])
    ux, uy = (span[2] - span[0]) / length, (span[3] - span[1]) / length
    along = [w for w in walls if parallel(span, w)]
    return all(scoreboard.distance(along, x, y) <= reach
               for x, y in ((span[0] - ux * step, span[1] - uy * step), (span[2] + ux * step, span[3] + uy * step)))


def scan(sheet: Sheet, spans, scale: float, found: list | None = None):
    """Stretches of printed wall lines that read as openings: ``(span, kind)``."""
    short, long = OPENING_M[0] / scale, OPENING_M[1] / scale
    found = [] if found is None else found
    for (ox, oy), (ux, uy), start, end in merge_lines(spans, 4, long):
        first = int(start - long)
        samples = range(first, int(end + long) + 1)
        labels = "".join(classify_profile(sheet.profile(ox + ux * s, oy + uy * s, -uy, ux), sheet.solid,
                                          sheet.tones(ox + ux * s, oy + uy * s, -uy, ux)) for s in samples)
        for a, b, kind in openings_in(labels, short, long):
            # Only between or beside drawn wall, not somewhere along the extension.
            if first + b < start - long / 2 or first + a > end + long / 2:
                continue
            span = (ox + ux * (first + a), oy + uy * (first + a), ox + ux * (first + b), oy + uy * (first + b))
            mid = ((span[0] + span[2]) / 2, (span[1] + span[3]) / 2)
            if not any(math.hypot(mid[0] - (f[0] + f[2]) / 2, mid[1] - (f[1] + f[3]) / 2) < short / 2
                       for f, _ in found):
                found.append((span, kind))
    return found


def printed_openings(sheet: "Sheet", span, scale: float) -> list[tuple[float, float]]:
    """Doorways and windows the sheet prints along one stroke, as distances from its start."""
    found: list = []
    for sheet.reading in READINGS:
        scan(sheet, [span], scale, found)
    sheet.reading = READINGS[0]
    length = math.hypot(span[2] - span[0], span[3] - span[1])
    ux, uy = (span[2] - span[0]) / length, (span[3] - span[1]) / length
    out = []
    for (ax, ay, bx, by), _ in found:
        start, end = sorted(((x - span[0]) * ux + (y - span[1]) * uy) for x, y in ((ax, ay), (bx, by)))
        if start > 0 and end < length:
            out.append((start, end))
    return out


def parallel(a, b) -> bool:
    ax, ay, bx, by = a[2] - a[0], a[3] - a[1], b[2] - b[0], b[3] - b[1]
    n = math.hypot(ax, ay) * math.hypot(bx, by)
    return bool(n) and abs(ax * bx + ay * by) / n > .9


def second_cue(span, ref: dict) -> str | None:
    """What the second drawing shows where the print reads an opening."""
    scale = ref["scale"]
    mid = ((span[0] + span[2]) / 2, (span[1] + span[3]) / 2)
    for name, spans in (("barricade", ref["doors"]), ("window", ref["windows"])):
        if any(parallel(span, s) and scoreboard.distance([s], *mid) <= .6 * scale for s in spans):
            return name
    walls = ref["walls"] + ref["soft"]
    length = math.hypot(span[2] - span[0], span[3] - span[1])
    ux, uy = (span[2] - span[0]) / length, (span[3] - span[1]) / length
    ends = [(span[0] - ux * .2 * scale, span[1] - uy * .2 * scale), (span[2] + ux * .2 * scale, span[3] + uy * .2 * scale)]
    middle = [(span[0] + (span[2] - span[0]) * t, span[1] + (span[3] - span[1]) * t) for t in (.4, .5, .6)]
    if all(scoreboard.distance(walls, *p) > .3 * scale for p in middle) and all(scoreboard.distance(walls, *p) <= scoreboard.TOL * scale for p in ends):
        return "gap"
    return None


def exterior(span, rings, offset: float) -> bool:
    length = math.hypot(span[2] - span[0], span[3] - span[1])
    nx, ny = -(span[3] - span[1]) / length, (span[2] - span[0]) / length
    mid = ((span[0] + span[2]) / 2, (span[1] + span[3]) / 2)
    return not all(scoreboard.inside(rings, mid[0] + nx * d, mid[1] + ny * d) for d in (-offset, offset))


def snap(span, walls, reach: float = 5):
    """Lay a span on the drawn wall it overlaps most, so the cut and its jambs share a line."""
    best, most = None, 0.0
    for w in walls:
        length = math.hypot(w[2] - w[0], w[3] - w[1])
        if not length or not parallel(span, w):
            continue
        ux, uy = (w[2] - w[0]) / length, (w[3] - w[1]) / length
        ends = [((x - w[0]) * ux + (y - w[1]) * uy, abs((x - w[0]) * uy - (y - w[1]) * ux))
                for x, y in (span[:2], span[2:])]
        overlap = min(length, max(e[0] for e in ends)) - max(0, min(e[0] for e in ends))
        if all(off <= reach for _, off in ends) and overlap > most:
            best, most = (w[0] + ux * ends[0][0], w[1] + uy * ends[0][0],
                          w[0] + ux * ends[1][0], w[1] + uy * ends[1][0]), overlap
    return best or tuple(span)


def distinct(openings, reach: float = 8) -> list:
    """One entry per printed opening: a later one on top of an earlier one is dropped.

    The two readings and a double-lined print can each report the same slot.
    """
    kept: list = []
    for entry in openings:
        a = entry[:4]
        length = math.hypot(a[2] - a[0], a[3] - a[1])
        ux, uy = (a[2] - a[0]) / length, (a[3] - a[1]) / length
        for other in kept:
            b = other[:4]
            if not parallel(a, b):
                continue
            points = (b[:2], b[2:4])
            if max(abs((y - a[1]) * ux - (x - a[0]) * uy) for x, y in points) > reach:
                continue
            start, end = sorted((x - a[0]) * ux + (y - a[1]) * uy for x, y in points)
            if min(length, end) - max(0, start) > .3 * min(length, math.hypot(b[2] - b[0], b[3] - b[1])):
                break
        else:
            kept.append(entry)
    return kept


def anchored(openings, walls, reach: float = 10) -> list:
    """Openings with drawn wall, or another opening, beside at least one end.

    A doorway whose walls were never traced would float alone on the plan.
    """
    def beside(entry):
        # A stroke inside the opening is what gets cut, so it holds nothing up.
        rest = [w for w in walls if not all(scoreboard.distance([entry[:4]], *p) <= 5 for p in (w[:2], w[2:4]))]
        near = rest + [other[:4] for other in openings if other is not entry]
        return bool(near) and min(scoreboard.distance(near, *p) for p in (entry[:2], entry[2:4])) <= reach

    return [entry for entry in openings if beside(entry)]


def decide(kind: str, cue: str, outside: bool) -> str | None:
    """Sheet reading plus second cue -> ``door``, ``window``, ``opening`` or nothing.

    ``kind`` is ``0`` clean gap, ``1`` one dark core, ``2`` two. Indoors a slot or gap
    is a doorway. In an exterior wall a double line is a window and anything else
    stays ``opening``: exterior doors and windows print too alike to tell apart, and
    an automatic ``door`` there was wrong on upper floors.
    """
    if not outside:
        if kind == "2":
            return "window" if cue == "window" else None
        return "door" if cue in ("gap", "barricade") else None
    if kind == "2":
        return "window"
    if cue == "gap":
        return "opening" if kind == "0" else None
    return "opening" if cue in ("barricade", "window") else None


def review_key(row) -> str:
    return f"{row['map']}:{row['sheet']}"


def matches(a, b, tol: float = 8) -> bool:
    return any(math.dist(a[:2], p) <= tol and math.dist(a[2:], q) <= tol
               for p, q in ((b[:2], b[2:]), (b[2:], b[:2])))


def hatches() -> dict[str, list]:
    text = (ROOT / "ui/src/lib/planSheetData.ts").read_text(encoding="utf8")
    body = text.split("PLAN_HATCHES", 1)[1].split("};", 1)[0]
    return {key: json.loads(value) for key, value in re.findall(r'"([^"]+)": (\[.*\])', body)}


def scales() -> dict[str, float]:
    text = (ROOT / "ui/src/lib/planSheetData.ts").read_text(encoding="utf8")
    body = text.split("APPROXIMATE_SCALE", 1)[1].split("};", 1)[0]
    return {key: float(value) for key, value in re.findall(r'"([^"]+)": ([\d.]+)', body)}


def crossings(docs: dict) -> dict[tuple[str, str], list]:
    """Saved crossing and destruction points per (map, floor), in sheet pixels."""
    import plan_camera
    out: dict[tuple[str, str], list] = {}
    for name, points in load(CROSSINGS).items():
        if name == "_about":
            continue
        slug, floor_name = name.split("/", 1)
        doc = docs.setdefault(slug, json.loads((HERE / f"{slug}.json").read_text(encoding="utf8")))
        floor = next((f for f in doc["floors"] if f["name"] == floor_name), None)
        if floor and floor.get("imageCorners"):
            inverse = plan_camera.floor_inverse(doc, floor)
            out[(slug, floor_name)] = [inverse(point) for point in points]
    return out


def pixel_frame(corners):
    """World point to sheet pixels, the inverse of the display's ``sheetProjector``."""
    (tx, ty), (rx, ry), _, (bx, by) = corners
    a, b, c, d = rx - tx, ry - ty, bx - tx, by - ty
    det = a * d - b * c
    return lambda x, y: (1600 * (d * (x - tx) - c * (y - ty)) / det, 900 * (a * (y - ty) - b * (x - tx)) / det)


def fitted(slug: str) -> bool:
    path = HERE / f"{slug}.json"
    return path.is_file() and json.loads(path.read_text(encoding="utf8"))["registration"]["status"] == "fitted"


def coverage(saved: dict) -> dict[str, list[int]]:
    """``[matches, rounds]`` of saved positions per fitted map, the maps the veto judges."""
    return {slug: [len(found), sum(len(match["rounds"]) for match in found)]
            for slug, found in sorted(saved.items()) if fitted(slug)}


def write_blockers(contacts: Path, unresolved: list, have: dict, minimum: dict) -> list[str]:
    """Why the saved tracks are too thin to regenerate the committed data from."""
    out = []
    if not any(contacts.glob("*.json")):
        out.append(f"no collected tracks under {contacts} (run research/map3d/wall_contacts.py)")
    out += [f"track archive {name} names no known map" for name in unresolved]
    for slug, need in sorted(minimum.items()):
        got = have.get(slug, [0, 0])
        if slug != "_about" and (got[0] < need[0] or got[1] < need[1]):
            out.append(f"{slug}: {got[0]} matches / {got[1]} rounds of saved positions, "
                       f"{COVERAGE.name} records {need[0]} / {need[1]}")
    return out


def saved_steps(docs: dict, saved: dict) -> dict[tuple[str, str], walls_added.Evidence]:
    """Saved same-floor steps of every fitted map, in its own sheet pixels."""
    rows: dict[tuple[str, str], list] = {}
    for slug, matches in sorted(saved.items()):
        if not (HERE / f"{slug}.json").is_file():
            continue
        doc = docs.setdefault(slug, json.loads((HERE / f"{slug}.json").read_text(encoding="utf8")))
        if doc["registration"]["status"] != "fitted":
            continue
        floors = doc["floors"]
        frames = [pixel_frame(f["imageCorners"]) if f.get("imageCorners") else None for f in floors]
        for match in matches:
            # Saved rounds carry no number, so a round is its place in the match.
            for ordinal, rnd in enumerate(match["rounds"]):
                for player, track in rnd["tracks"].items():
                    for p, q in zip(track, track[1:]):
                        if not audit.step_ok(*p[:4], *q[:4], floors):
                            continue
                        index = audit.band_index(q[3], floors)
                        if frames[index]:
                            rows.setdefault((slug, floors[index]["name"]), []).append(
                                (match["match"], ordinal, player,
                                 frames[index](p[1], p[2]), frames[index](q[1], q[2])))
    if not rows:
        raise SystemExit("no saved wall-contact tracks; new walls cannot be judged safely")
    return {key: walls_added.Evidence(steps) for key, steps in rows.items()}


def shell_gaps(listed, walls, traced, scale: float) -> list:
    """The gap a traced wall leaves where the second drawing lists an exterior opening.

    Small sheets print a shell too thin for ``scan`` to find wall beside its gaps.
    Both sides must be drawn wall on one line, and one of them newly traced.
    """
    short, long = OPENING_M[0] / scale, OPENING_M[1] / scale
    out = []
    for door in listed:
        mid = ((door[0] + door[2]) / 2, (door[1] + door[3]) / 2)
        best = None
        for base in walls:
            length = math.hypot(base[2] - base[0], base[3] - base[1])
            # A stub's direction is too rough to measure a line by.
            if length < 10 or not parallel(door, base):
                continue
            ux, uy = (base[2] - base[0]) / length, (base[3] - base[1]) / length
            # Closer than ``parallel``: a corner piece 16 degrees off is another wall.
            if abs(ux * (door[2] - door[0]) + uy * (door[3] - door[1])) < .97 * math.hypot(door[2] - door[0], door[3] - door[1]):
                continue
            along = lambda p: (p[0] - base[0]) * ux + (p[1] - base[1]) * uy
            across = lambda p: (p[1] - base[1]) * ux - (p[0] - base[0]) * uy
            offset, at = abs(across(mid)), along(mid)
            if offset > .9 / scale or (best and offset >= best[0]):
                continue
            # A short corner piece can pass through the gap at an angle: collinear walls only.
            line = [(*sorted((along(w[:2]), along(w[2:4]))), w) for w in walls
                    if abs(across(w[:2])) <= 3 and abs(across(w[2:4])) <= 3 and along(w[:2]) != along(w[2:4])]
            if any(a - 1 < at < b + 1 for a, b, _ in line):
                continue
            left = max((entry for entry in line if entry[1] <= at), key=lambda e: e[1], default=None)
            right = min((entry for entry in line if entry[0] >= at), key=lambda e: e[0], default=None)
            if not (left and right and short <= right[0] - left[1] <= long):
                continue
            if left[2] not in traced and right[2] not in traced:
                continue
            best = offset, (base[0] + ux * left[1], base[1] + uy * left[1],
                            base[0] + ux * right[0], base[1] + uy * right[0])
        if best:
            out.append(best[1])
    return out


def gap_result(sheet: "Sheet", span) -> str | None:
    """``window`` or ``opening`` for an exterior gap, None where the sheet prints wall."""
    length = math.hypot(span[2] - span[0], span[3] - span[1])
    ux, uy = (span[2] - span[0]) / length, (span[3] - span[1]) / length
    solid, sheet.solid = sheet.solid, 2
    kinds = [classify_profile(sheet.profile(span[0] + ux * s, span[1] + uy * s, -uy, ux), 2)
             for s in range(2, int(length) - 1)]
    sheet.solid = solid
    if not kinds or kinds.count("W") >= .5 * len(kinds):
        return None
    return "window" if kinds.count("2") >= .5 * len(kinds) else "opening"


def reference_for(slug: str) -> dict:
    return {r["sheet"]: r for r in scoreboard.reference(slug)} if slug in room_labels.PAGES else {}


def sheet_for(slug: str, sheet: int) -> "Sheet":
    return Sheet(ROOT / "ui/public/blueprints" / f"{slug}-{sheet}.jpg")


def review(rows: list, decisions: dict, traces: dict, lanes: dict, steps: dict, hatch: dict, scale_of: dict,
           sheet_for=sheet_for, reference_for=reference_for, maps: list[str] | None = None
           ) -> tuple[dict, dict, dict, dict, dict, list, list]:
    """Openings, removed and solidified amber, added walls, dropped strokes, the log,
    and ``problems``: hand entries that did nothing."""
    refs: dict = {}
    openings: dict[str, list] = {}
    added: dict[str, list] = {}
    dropped: dict[str, list] = {}
    amber: dict[str, list] = {}
    solid: dict[str, list] = {}
    log: list = []
    problems: list[str] = []
    seen = set()
    for row in rows:
        slug, key = row["map"], review_key(row)
        if maps and slug not in maps:
            continue
        if slug not in refs:
            refs[slug] = reference_for(slug)
        ref = refs[slug].get(row["sheet"])
        scale = 1 / ref["scale"] if ref else row.get("metresPerPixel") or scale_of.get(slug) or CLOSEQUARTER_SCALE
        if not (row["solid"] or row["breakable"] or key in traces):
            continue
        seen.add(key)
        sheet = sheet_for(slug, row["sheet"])
        sheet.solid = 2 if scale > THIN_WALL_SCALE else 4
        hand = decisions.get(key, {})
        kept_amber, rejected, rejects_hit = set(), hand.get("reject", []), set()

        def refused(span, tol: float = 8) -> bool:
            hits = {i for i, s in enumerate(rejected) if matches(span, s, tol)}
            rejects_hit.update(hits)
            return bool(hits)

        for span in row["breakable"]:
            length = math.hypot(span[2] - span[0], span[3] - span[1])
            if length < 3:
                continue
            kept = {i for i, s in enumerate(hand.get("keepAmber", [])) if matches(span, s)}
            if kept:
                kept_amber.update(kept)
                continue
            points = list(scoreboard.points([span], 2))
            drawn_by = lambda kind, share: ref and sum(scoreboard.distance(ref[kind], *p) <= scoreboard.TOL * ref["scale"]
                                                       for p in points) >= share * len(points)
            # The second drawing's breakable line always keeps a stroke. Then: hazard
            # paint stays (a floor hatch border is not hazard paint); a printed white
            # wall is solid; a wall only the second drawing has is ambiguous and stays.
            # A stroke beside solid wall that is already drawn is furniture along it,
            # so it goes rather than doubling the wall.
            if drawn_by("soft", .5):
                continue
            if not in_hatch(span, hatch.get(key, [])) and hazard_along(sheet, span):
                continue
            white = printed_share(sheet, span) >= WHITE_SHARE
            # ...unless it is the only thing covering a second-drawing wall.
            sole = ref and any(scoreboard.distance([span], x, y) <= scoreboard.TOL * ref["scale"]
                               and scoreboard.distance(row["solid"], x, y) > scoreboard.TOL * ref["scale"]
                               for x, y in scoreboard.points(ref["walls"], 2))
            twin = (white or not sole) and doubles(span, row["solid"], DOUBLE_M / scale)
            if not (white or twin) and drawn_by("walls", .25):
                continue
            if near_any(span, lanes.get((slug, row["floor"]), []), LANE_M / scale):
                log.append((key, "amber-kept-replay", span))
                continue
            (solid if white and not twin else amber).setdefault(key, []).append(span)

        # Walls the print carries and the plan lacks, on what the removals leave.
        traced = traces.get(key, {})
        drop = traced.get("drop", [])
        dropping = lambda s: any(matches(s, d, 2.5) for d in drop)
        false_amber = amber.get(key, []) + solid.get(key, [])
        replaced = [s for name in ("solid", "breakable") for s in row[name] if dropping(s)]
        for listed in drop:
            if not any(matches(s, listed, 2.5) for s in replaced):
                problems.append(f"walls.json {key}: drop {listed} matches no drawn stroke")
        remaining = [s for s in row["solid"] if not dropping(s)] + solid.get(key, []) \
            + [s for s in row["breakable"] if not dropping(s) and not any(matches(s, a) for a in false_amber)]
        ink = walls_added.Ink(sheet, scale, classify_profile,
                              lambda span, s=sheet, m=scale: printed_openings(s, span, m),
                              lambda span, s=sheet: hazard_along(s, span))
        sheet.dim = sheet.solid == 2
        blocked_by: set = set()
        new, notes, stay = walls_added.additions(ink, row, remaining + row["windows"], ref, traced,
                                                 steps.get((slug, row["floor"])), hatch.get(key, []), replaced,
                                                 blocked_by)
        problems.extend(f"walls.json {key}: reject {s} blocks no proposal"
                        for i, s in enumerate(traced.get("reject", [])) if i not in blocked_by)
        sheet.dim = False
        for note in notes:
            note["savedDestruction"] = sum(near_any(note["span"], [point], LANE_M / scale)
                                           for point in lanes.get((slug, row["floor"]), []))
        log.extend((key, "wall", note) for note in notes)
        log.extend((key, "replacement-not-drawn", list(s)) for s in stay)
        added[key] = [wall[:5] for wall in new]
        gone = [s for s in replaced if tuple(s) not in stay]
        dropped[key] = gone
        stroke = lambda s: s in gone
        solid_now = [s for s in row["solid"] if not stroke(s)] + solid.get(key, [])
        breakable_now = [s for s in row["breakable"]
                         if not stroke(s) and not any(matches(s, a) for a in false_amber)]
        new_solid = [wall[:4] for wall in new if wall[4] == "solid"]
        new_breakable = [wall[:4] for wall in new if wall[4] == "breakable"]

        rings = ref["outline"] if ref else [row["footprint"]] if row["footprint"] else []
        drawn = [s for s in row["solid"] + row["windows"] + row["breakable"] if not stroke(s)] + new_solid + new_breakable
        found: list = []
        for sheet.reading in READINGS:
            scan(sheet, drawn, scale, found)
        sheet.reading = READINGS[0]
        for span, kind in found:
            if refused(span, .5 / scale):
                continue
            # Breakable wall is never cut.
            mid = ((span[0] + span[2]) / 2, (span[1] + span[3]) / 2)
            if scoreboard.distance(breakable_now + new_breakable, *mid) <= .3 / scale:
                continue
            cue = second_cue(span, ref) if ref else None
            # A barricade mark is its own evidence; a bare gap needs both jambs.
            if kind == "0" and cue != "barricade" and not flanked(span, drawn):
                continue
            outside = bool(rings) and exterior(span, rings, .9 / scale)
            result = decide(kind, cue, outside) if cue else None
            # A published window is only retyped indoors, where it is a doorway.
            if result and any(scoreboard.distance([w], *mid) <= .5 / scale and parallel(span, w) for w in row["windows"]):
                if result != "door" or outside:
                    log.append((key, f"window-kept sheet={kind} second={cue}", span))
                    continue
            log.append((key, f"{result or 'left'} sheet={kind} second={cue} {'out' if outside else 'in'}", span))
            if result:
                openings.setdefault(key, []).append((*snap(span, solid_now + new_solid + row["windows"]), result))
        for span in shell_gaps(ref["doors"] if ref else [], drawn, new_solid + new_breakable, scale):
            if refused(span, .5 / scale):
                continue
            result = gap_result(sheet, span)
            log.append((key, f"{result or 'left'} shell gap", span))
            if result:
                openings.setdefault(key, []).append((*span, result))
        by_hand: list = []
        for entry in hand.get("add", []):
            span = entry[:4]
            rest = [o for o in openings.get(key, []) if not matches(span, o[:4], .5 / scale)]
            by_hand.append((*snap(span, solid_now + new_solid + row["windows"]), entry[4]))
            openings[key] = [by_hand[-1]] + rest
        if key in openings:
            # Again on the final, snapped spans: snapping can move one past the first check.
            # A hand entry is its own decision: a reject beside it is about an automatic reading.
            openings[key] = [o for o in openings[key] if o in by_hand or not refused(o[:4])]
            openings[key] = anchored(distinct(openings[key]), solid_now + new_solid + row["windows"] + breakable_now + new_breakable)
        problems.extend(f"openings.json {key}: add {list(entry)} did not reach the plan"
                        for entry, placed in zip(hand.get("add", []), by_hand) if placed not in openings.get(key, []))
        problems.extend(f"openings.json {key}: reject {s} matches no reading"
                        for i, s in enumerate(rejected) if i not in rejects_hit)
        problems.extend(f"openings.json {key}: keepAmber {s} matches no breakable stroke"
                        for i, s in enumerate(hand.get("keepAmber", [])) if i not in kept_amber)
    problems.extend(f"{name} {key}: this floor has no plan to apply it to"
                    for name, data in (("openings.json", decisions), ("walls.json", traces))
                    for key in data if key not in seen and (not maps or key.split(":")[0] in maps))
    prune = lambda data: {key: rows for key, rows in data.items() if rows}
    return openings, amber, solid, prune(added), prune(dropped), log, problems


def digest(*texts: str) -> str:
    """Line-ending independent, so a CRLF checkout hashes like the LF one."""
    return hashlib.sha256("\0".join(t.replace("\r\n", "\n") for t in texts).encode("utf8")).hexdigest()


def stamp_problems(path: Path, inputs) -> list[str]:
    """Why a generated file is not what ``--write`` makes from the current hand inputs."""
    _, _, rest = path.read_text(encoding="utf8").replace("\r\n", "\n").partition("\n")
    given, _, rest = rest.partition("\n")
    body_line, _, body = rest.partition("\n")
    out = []
    if given != f"// inputs sha256 {digest(*(p.read_text(encoding='utf8') for p in inputs))}":
        out.append(f"{path.name}: hand inputs changed since it was generated; run sheet_review.py --write")
    if body_line != f"// body sha256 {digest(body)}":
        out.append(f"{path.name}: edited by hand; run sheet_review.py --write")
    return out


def stamp(inputs, body: str) -> str:
    """``body`` under a header a test can check without sheets or saved tracks."""
    return ("// Generated by research/map3d/sheet_review.py --write; do not edit.\n"
            f"// inputs sha256 {digest(*(path.read_text(encoding='utf8') for path in inputs))}\n"
            f"// body sha256 {digest(body)}\n" + body)


def render(openings: dict, amber: dict, solid: dict, added: dict, dropped: dict) -> str:
    def table(name: str, kind: str, data: dict) -> str:
        lines = [f"export const {name}: Record<string, {kind}[]> = {{"]
        for key in sorted(data):
            rows = sorted([[*(round(v) for v in row[:4]), *row[4:]] for row in data[key]])
            lines.append(f"  {json.dumps(key)}: {json.dumps(rows, separators=(',', ':'))},")
        return "\n".join(lines + ["};"])
    return stamp(DATA_INPUTS, "\n".join([
        "// Display only, in 1600x900 official-sheet pixels: the published map JSON is unchanged.",
        "",
        "export type SheetOpeningKind = 'door' | 'window' | 'opening';",
        table("SHEET_OPENINGS", "[number, number, number, number, SheetOpeningKind]", openings),
        table("SHEET_FALSE_PANELS", "[number, number, number, number]", amber),
        table("SHEET_SOLID_PANELS", "[number, number, number, number]", solid),
        table("SHEET_ADDED_WALLS", "[number, number, number, number, 'solid' | 'breakable']", added),
        table("SHEET_DROPPED_STROKES", "[number, number, number, number]", dropped),
        "",
    ]))


def map_sheets() -> dict[str, set[int]]:
    """The sheet numbers each published map draws a floor from."""
    docs = (json.loads(path.read_text(encoding="utf8")) for path in HERE.glob("*.json"))
    return {doc["map"]: {f["sheet"] for f in doc["floors"] if f.get("sheet")}
            for doc in docs if isinstance(doc, dict) and doc.get("map") and isinstance(doc.get("floors"), list)}


def number(value, top: float) -> bool:
    return type(value) in (int, float) and 0 <= value <= top


def load(path: Path) -> dict:
    if not path.is_file():
        raise SystemExit(f"missing hand input {path}")
    return json.loads(path.read_text(encoding="utf8"))


OPENING_FIELDS = {"add", "reject", "keepAmber"}
WALL_FIELDS = {"solid", "asTraced", "breakable", "breakableAsTraced", "drop", "reject"}
KINDS = ("door", "window", "opening")


def hand_problems(decisions: dict, traces: dict, sheets: dict[str, set[int]]) -> list[str]:
    """Malformed or contradictory entries of ``openings.json`` and ``walls.json``."""
    known = {f"{slug}:{sheet}" for slug, ids in sheets.items() for sheet in ids}
    on_sheet = lambda v: all(number(x, 1600) for x in v[::2]) and all(number(y, 900) for y in v[1::2])
    span = lambda v: isinstance(v, list) and len(v) == 4 and on_sheet(v) and math.dist(v[:2], v[2:]) >= 1
    out = []
    for name, data, fields in (("openings.json", decisions, OPENING_FIELDS), ("walls.json", traces, WALL_FIELDS)):
        for key, entry in data.items():
            if key == "_about":
                continue
            if key not in known:
                out.append(f"{name} {key}: no such map and sheet")
                continue
            if not isinstance(entry, dict) or set(entry) - fields:
                out.append(f"{name} {key}: unknown field")
                continue
            for field, rows in entry.items():
                for row in rows:
                    if field == "add":
                        good = isinstance(row, list) and len(row) == 5 and span(row[:4]) and row[4] in KINDS
                    elif field in ("drop", "reject", "keepAmber"):
                        good = span(row)
                    else:
                        good = isinstance(row, list) and len(row) >= 4 and not len(row) % 2 and on_sheet(row)
                    if not good:
                        out.append(f"{name} {key}: malformed {field} {row}")
    for key, entry in decisions.items():
        if key != "_about" and isinstance(entry, dict):
            out += [f"openings.json {key}: {row[:4]} is in both add and reject"
                    for row in entry.get("add", []) if any(matches(row[:4], s, 3) for s in entry.get("reject", []))]
    return out


def printed_stairs(data: dict, sheets: dict[str, set[int]]) -> dict[str, list]:
    """The runs of ``review/stairs.json`` by ``map:sheet``. ``ValueError`` on anything unexpected,
    so a typo cannot silently lose a flight and no direction or height can slip in."""
    known = {f"{slug}:{sheet}" for slug, ids in sheets.items() for sheet in ids}
    unknown = [key for key in data.get("_checked", []) if key not in known]
    if unknown:
        raise ValueError(f"stairs: no such map and sheet: {unknown}")
    out = {}
    for key, entry in data.items():
        if key in ("_about", "_checked"):
            continue
        if key not in known:
            raise ValueError(f"stairs {key}: no such map and sheet")
        if not isinstance(entry, dict) or not entry or set(entry) - {"runs", "rejected"}:
            raise ValueError(f"stairs {key}: expected runs and/or rejected")
        for run in entry.get("runs", []):
            path = run.get("path") if isinstance(run, dict) and set(run) == {"path", "width"} else None
            if not (isinstance(path, list) and len(path) >= 2 and number(run["width"], 80) and run["width"] > 0
                    and all(isinstance(p, list) and len(p) == 2 and number(p[0], 1600) and number(p[1], 900) for p in path)
                    and all(math.dist(a, b) >= 1 for a, b in zip(path, path[1:]))):
                raise ValueError(f"stairs {key}: malformed run {run}")
        for note in entry.get("rejected", []):
            if not (isinstance(note, list) and len(note) == 3 and number(note[0], 1600) and number(note[1], 900)
                    and isinstance(note[2], str) and note[2]):
                raise ValueError(f"stairs {key}: malformed rejection {note}")
        if entry.get("runs"):
            out[key] = entry["runs"]
    return out


def render_stairs(stairs: dict) -> str:
    rows = "".join(f"  {json.dumps(key)}: {json.dumps(stairs[key], separators=(',', ':'))},\n" for key in sorted(stairs))
    return stamp((STAIRS,), ("// Stair runs the official sheets print, hand read, in 1600x900 sheet pixels. Display only:\n"
            "// `path` is the centre line and `width` lies across it. No height, no climb direction.\n\n"
            "export const SHEET_STAIRS: Record<string, { path: [number, number][]; width: number }[]> = {\n"
            f"{rows}}};\n"))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("maps", nargs="*")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--log", type=Path, default=ROOT / "out/map-accuracy/sheet_review.json")
    args = parser.parse_args()
    if args.write and args.maps:
        parser.error("--write needs every map")
    def stop(problems):
        if problems:
            raise SystemExit("nothing written:\n  " + "\n  ".join(problems))

    # Checked first: a bad reading should fail before the slow part.
    decisions, traces = load(REVIEW), load(TRACES)
    sheets = map_sheets()
    stop(hand_problems(decisions, traces, sheets))
    stairs = printed_stairs(load(STAIRS), sheets)
    print(f"printed stairs: {sum(map(len, stairs.values()))} runs on {len(stairs)} sheets")
    import plan_camera
    unresolved: list = []
    saved = walls_added.saved_matches(plan_camera.CONTACTS, TRACKS, unresolved)
    blockers = write_blockers(plan_camera.CONTACTS, unresolved, coverage(saved), load(COVERAGE))
    if args.write:
        stop(blockers)
    for blocker in blockers:
        print("warning (--write would refuse):", blocker)
    entries = lambda data: {key: value for key, value in data.items() if key != "_about"}
    openings, amber, solid, added, dropped, log, problems = review(
        load(BASE), entries(decisions), entries(traces), crossings({}), saved_steps({}, saved), hatches(), scales(),
        maps=args.maps or None)
    stop(problems)
    args.log.parent.mkdir(parents=True, exist_ok=True)
    args.log.write_text(json.dumps({"openings": openings, "amber": amber, "solid": solid, "added": added,
                                    "dropped": dropped, "log": log}), encoding="utf8")
    count = lambda kind: sum(o[4] == kind for rows in openings.values() for o in rows)
    print(f"openings: {count('door')} door, {count('window')} window, {count('opening')} opening;",
          f"false amber {sum(map(len, amber.values()))} removed, {sum(map(len, solid.values()))} made solid;",
          f"amber kept for saved replay evidence {sum(entry[1] == 'amber-kept-replay' for entry in log)}")
    walls = [wall for rows in added.values() for wall in rows]
    print(f"added walls: {sum(w[4] == 'solid' for w in walls)} solid, {sum(w[4] == 'breakable' for w in walls)} breakable;",
          f"replaced strokes {sum(map(len, dropped.values()))};",
          f"saved-track refusals {sum(e[1] == 'wall' and e[2]['result'] == 'refused' for e in log)}")
    if args.write:
        OUT.write_text(render(openings, amber, solid, added, dropped), encoding="utf8", newline="\n")
        STAIRS_OUT.write_text(render_stairs(stairs), encoding="utf8", newline="\n")
        print("wrote", OUT.relative_to(ROOT), "and", STAIRS_OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
