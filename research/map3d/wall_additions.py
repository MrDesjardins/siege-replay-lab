"""Propose printed walls the plans never traced. Used by sheet_review.py.

All coordinates are 1600x900 official-sheet pixels. Two sources of candidates:

* a second-drawing ``walls`` line that lies on printed white wall ink (solid) or a
  ``soft`` line that lies on printed hazard dashes (breakable). The drawing says
  where to look; the sheet's own ink decides where the wall starts and stops, so a
  printed doorway, window or gap always ends it;
* a hand-traced polyline (``solid``, ``breakable`` or ``asTraced``), for what the
  drawing lacks or flattens. Each is a flat ``[x0, y0, x1, y1, ...]`` list in
  ``review/walls.json``. ``solid`` and ``breakable`` segments are nudged onto the
  ink they were read from; ``asTraced`` and ``breakableAsTraced`` are not.

On fitted maps a solid candidate that a saved same-floor step crosses is refused.
A printed breakable panel stays however often it is crossed: teams open the same
panels round after round. Routine crossings only make us look for a printed doorway.
"""
from __future__ import annotations

import gzip
import json
import math

from partition_review import cells, segment_distance

REFERENCE_REACH_M = .45      # how far off a second-drawing line its ink may sit
HAND_REACH_PX = 4            # a hand trace is this close to its ink
EXTEND_M = 1.5               # ink is followed this far past a reference line
MIN_PIECE_M = .55            # shorter leftovers are tracing noise
JOIN_PX = 6                  # beyond the duplicate distance, how far an end may be moved
ROUTINE_MATCHES, ROUTINE_PLAYER_ROUNDS = 3, 6
ROUTINELY_OPENED = "kept: crossed routinely"
END_TRIM_PX = 5              # a crossing this close to an end trims the end instead
DASH_GAP_M = .45             # hazard dashes break this much; a doorway is wider
SOLID_GAP_PX = 2
TILT_COST = .75              # inked samples one pixel of slant must add
SQUARE_PX, SQUARE_LOSS = 10, .1  # slant ironed out of a square line, and the ink it may cost
STAIR_EDGE_PX = 3            # a stairwell's own wall may run along the opening


def saved_matches(contacts, archive, unresolved: list | None = None) -> dict[str, list[dict]]:
    """``slug -> [{"match", "rounds"}]`` for every saved match with positions.

    The contacts cache comes first. ``archive`` holds the committed
    ``<match>.json.gz`` tracks, which include matches the cache never collected.
    An archive without a ``slug`` is resolved from its ``map`` label; one that still
    names no map is listed in ``unresolved``.
    """
    import map3d
    out: dict[str, list[dict]] = {}
    seen = set()

    def take(match, rounds, slug=None):
        by_slug: dict[str, list] = {}
        for rnd in rounds:
            name = rnd.get("map") or slug
            if name and rnd.get("tracks"):
                by_slug.setdefault(name, []).append(rnd)
        for name, kept in by_slug.items():
            out.setdefault(name, []).append({"match": match, "rounds": kept})
            seen.add(match)

    for path in sorted(contacts.glob("*.json")):
        take(path.stem, json.loads(path.read_text(encoding="utf8"))["rounds"])
    for path in sorted(archive.glob("*.json.gz")):
        match = path.name[:-len(".json.gz")]
        if match not in seen:
            with gzip.open(path, "rt", encoding="utf8") as handle:
                doc = json.load(handle)
            slug = map3d.slug_for_native(doc.get("slug")) or map3d.slug_for_native(doc.get("map"))
            if not slug and unresolved is not None:
                unresolved.append(path.name)
            take(match, doc["rounds"], slug)
    return out


def point(span, t: float):
    return span[0] + (span[2] - span[0]) * t, span[1] + (span[3] - span[1]) * t


def length_of(span) -> float:
    return math.hypot(span[2] - span[0], span[3] - span[1])


def unit(span):
    length = length_of(span)
    return (span[2] - span[0]) / length, (span[3] - span[1]) / length


def to_line(x: float, y: float, span):
    """``(along, across)`` of a point in a segment's own frame."""
    ux, uy = unit(span)
    return (x - span[0]) * ux + (y - span[1]) * uy, (y - span[1]) * ux - (x - span[0]) * uy


def shifted(span, start: float, end: float):
    """The span moved sideways by ``start`` at one end and ``end`` at the other."""
    ux, uy = unit(span)
    return (span[0] - uy * start, span[1] + ux * start, span[2] - uy * end, span[3] + ux * end)


def cut_to(span, start: float, end: float):
    """The part of a span between two distances along it (may run past either end)."""
    length = length_of(span)
    return (*point(span, start / length), *point(span, end / length))


class Ink:
    """What one sheet prints across a line, on top of ``sheet_review.Sheet``."""

    def __init__(self, sheet, scale: float, classify, openings=None, hazard=None):
        self.sheet, self.scale, self.classify = sheet, scale, classify
        # ``span -> bool``: alternating hazard dashes. A yellow tint alone is not a panel.
        self.hazard = hazard or (lambda span: True)
        # ``span -> [(start, end)]`` along it: the doorways and windows pass 1 reads.
        self.openings = openings or (lambda span: [])
        self.soft_gap = max(2, round(DASH_GAP_M / scale))
        # Wider white than this is floor, snow or a vehicle rather than a wall.
        self.widest = max(7, round(1.3 / scale))

    def white_run(self, x, y, nx, ny):
        """``(low, high)`` offsets of the white run at or beside this point."""
        at = self.sheet.at
        for start in (0, 1, -1, 2, -2):
            if at(x + nx * start, y + ny * start) != "W":
                continue
            low = high = start
            while low > start - self.widest - 1 and at(x + nx * (low - 1), y + ny * (low - 1)) == "W":
                low -= 1
            while high < start + self.widest + 1 and at(x + nx * (high + 1), y + ny * (high + 1)) == "W":
                high += 1
            return low, high
        return None

    def label(self, x, y, nx, ny, soft: bool) -> str:
        """``k`` wall of the wanted kind, ``s`` a door or window slot, ``f`` broad white, ``.``."""
        kind = self.classify(self.sheet.profile(x, y, nx, ny), self.sheet.solid)
        if soft:
            return "k" if kind == "B" else "s" if kind in "12" else "."
        if kind in "12":
            return "s"
        if kind != "W":
            return "."
        run = self.white_run(x, y, nx, ny)
        if run is None:
            return "."
        return "f" if run[1] - run[0] + 1 > self.widest else "k"

    def hit(self, x, y, nx, ny, soft: bool) -> bool:
        """The cheap test used while searching for the best line."""
        at = self.sheet.at
        if soft:
            return any(at(x + nx * d, y + ny * d) == "Y" for d in (-2, 0, 2))
        return at(x, y) == "W"

    def offset(self, x, y, nx, ny, soft: bool):
        """Distance from this point to the middle of the ink crossing it."""
        if soft:
            marks = [d for d in range(-6, 7) if self.sheet.at(x + nx * d, y + ny * d) == "Y"]
            return sum(marks) / len(marks) if marks else None
        run = self.white_run(x, y, nx, ny)
        if run is None or run[1] - run[0] + 1 > self.widest:
            return None
        return (run[0] + run[1]) / 2


def fit_line(ink: Ink, span, soft: bool, reach: int, tilt: int = 3):
    """The line near ``span`` (any angle) with the most ink, centred on that ink.

    The any-angle counterpart of ``partition_review.fit_stroke``. Returns
    ``(line, share of its length that is inked)``.
    """
    length = length_of(span)
    ux, uy = unit(span)
    nx, ny = -uy, ux
    samples = [s / length for s in range(1, max(2, int(length)), 2)] or [.5]
    best = None
    for start in range(-reach, reach + 1):
        for end in range(max(-reach, start - tilt), min(reach, start + tilt) + 1):
            line = shifted(span, start, end)
            score = sum(ink.hit(*point(line, t), nx, ny, soft) for t in samples)
            # A slant has to earn itself: thin prints score alike across several.
            key = (score - TILT_COST * abs(start - end), -abs(start) - abs(end))
            if best is None or key > best[0]:
                best = key, line
    line = best[1]
    # The search only needs to touch the ink; now sit on its middle.
    for _ in range(2):
        halves = []
        for half in (samples[:(len(samples) + 1) // 2], samples[len(samples) // 2:]):
            moves = sorted(v for t in half if (v := ink.offset(*point(line, t), nx, ny, soft)) is not None)
            halves.append(moves[len(moves) // 2] if moves else 0)
        line = shifted(line, *halves)

    def share(candidate):
        return sum(ink.hit(*point(candidate, t), nx, ny, soft) for t in samples) / len(samples)

    # Sheets are drawn square, so a few pixels of slant on a square line is noise.
    levels = [c for c in squared(span, line) if share(c) >= share(line) - SQUARE_LOSS]
    if levels:
        line = max(levels, key=share)
    return line, share(line)


def squared(like, line):
    """Level versions of a slightly slanted ``line`` when ``like`` runs square to the sheet.

    Listed nearest to ``like`` first: on the traced coordinate, the middle, either end.
    """
    for axis in (0, 1):
        if abs(like[axis] - like[axis + 2]) <= 1 and 0 < abs(line[axis] - line[axis + 2]) <= SQUARE_PX:
            traced = (like[axis] + like[axis + 2]) / 2
            middle = (line[axis] + line[axis + 2]) / 2
            out = []
            for at in sorted((traced, middle, line[axis], line[axis + 2]), key=lambda v: abs(v - traced)):
                level = list(line)
                level[axis] = level[axis + 2] = at
                out.append(tuple(level))
            return out
    return []


def runs(labels: str, gap: int, fat: int):
    """``(start, end)`` of stretches of wall in a string of ``Ink.label`` letters.

    Breaks up to ``gap`` samples are print noise, unless they hold a door or window
    slot. A broad white stretch up to ``fat`` is a junction; longer is not a wall.
    """
    joined: list[list[int]] = []
    start = None
    for i, c in enumerate(labels + "."):
        if c == "k":
            start = i if start is None else start
            continue
        if start is None:
            continue
        if joined:
            between = labels[joined[-1][1]:start]
            junction = between.count("f") > 0 and len(between) <= fat and set(between) <= {"f", "."}
            if between.count("s") < 3 and (len(between) <= gap or junction):
                joined[-1][1] = i
                start = None
                continue
        joined.append([start, i])
        start = None
    return [(a, b) for a, b in joined]


def printed_runs(ink: Ink, line, soft: bool, extend: float, blocked):
    """Stretches of ``line`` (followed ``extend`` past both ends) that print as wall."""
    length = length_of(line)
    ux, uy = unit(line)
    first = -int(extend)
    labels = "".join("." if blocked(*point(line, s / length)) else ink.label(*point(line, s / length), -uy, ux, soft)
                     for s in range(first, int(length + extend) + 1))
    gap = ink.soft_gap if soft else SOLID_GAP_PX
    return [(first + a, first + b - 1) for a, b in runs(labels, gap, ink.widest)]


def duplicate_reach(ink: Ink, line) -> float:
    """How close a drawn stroke may run before the printed wall counts as drawn.

    Thick walls are traced on either face, so half the printed width plus a little.
    """
    ux, uy = unit(line)
    widths = sorted(run[1] - run[0] + 1 for t in (.2, .35, .5, .65, .8)
                    if (run := ink.white_run(*point(line, t), -uy, ux)) and run[1] - run[0] + 1 <= ink.widest)
    return max(5.0, widths[len(widths) // 2] / 2 + 3 if widths else 0)


def uncovered(span, walls, reach: float, minimum: float):
    """Pieces of ``span`` that no drawn stroke already covers."""
    length = length_of(span)
    ux, uy = unit(span)
    near = []
    for w in walls:
        size = length_of(w)
        if not size:
            continue
        vx, vy = unit(w)
        parallel = abs(ux * vx + uy * vy) > .9
        near.append((w, reach if parallel else 2.5))

    def covered(s):
        x, y = point(span, s / length)
        for w, limit in near:
            along, across = to_line(x, y, w)
            over = max(0 - along, along - length_of(w), 0)
            if math.hypot(over, across) <= limit:
                return True
        return False

    pieces, start = [], None
    steps = int(length) + 1
    for i in range(steps + 1):
        s = min(i, length)
        free = i < steps and not covered(s)
        if free and start is None:
            start = s
        elif not free and start is not None:
            end = min(i - 1, length)
            if end - start >= minimum:
                pieces.append(cut_to(span, start, end))
            start = None
    return pieces


def undrawn(span, walls, reach: float = 2.5, minimum: float = 3):
    """``span`` without the stretches that lie on a parallel drawn wall.

    Unlike ``uncovered``, a crossing wall does not split it: junctions stay whole.
    """
    length = length_of(span)
    ux, uy = unit(span)
    covered = []
    for w in walls:
        size = length_of(w)
        if not size or abs(sum(a * b for a, b in zip((ux, uy), unit(w)))) <= .97:
            continue
        ends = [to_line(*end, span) for end in (w[:2], w[2:4])]
        if all(abs(across) <= reach for _, across in ends):
            covered.append(tuple(sorted(along for along, _ in ends)))
    pieces, at = [], 0.0
    for start, end in sorted(covered) + [(length, length)]:
        if min(start, length) - at >= minimum:
            pieces.append(cut_to(span, at, min(start, length)))
        at = max(at, end)
    return pieces


def meet(a, b):
    """Intersection of two infinite lines, or None when near parallel."""
    ax, ay = a[2] - a[0], a[3] - a[1]
    bx, by = b[2] - b[0], b[3] - b[1]
    det = ax * by - ay * bx
    if abs(det) < .26 * math.hypot(ax, ay) * math.hypot(bx, by):
        return None
    t = ((b[0] - a[0]) * by - (b[1] - a[1]) * bx) / det
    return a[0] + ax * t, a[1] + ay * t


def join_end(span, walls, reach: float, inked):
    """Move the far end of ``span`` onto the wall it runs into, so rooms close.

    Only as far as printed ink, or the thickness of a traced face, carries it.
    """
    length = length_of(span)
    ux, uy = unit(span)
    best = None
    for w in walls:
        size = length_of(w)
        if not size:
            continue
        cross = meet(span, w)
        if cross is None:
            # Collinear continuation: close the last few pixels to its end.
            for end in (w[:2], w[2:4]):
                along, across = to_line(*end, span)
                if abs(across) <= 3 and -2 <= along - length <= reach:
                    move = along - length
                    if best is None or abs(move) < abs(best):
                        best = move
            continue
        along, _ = to_line(*cross, span)
        move = along - length
        on_wall = to_line(*cross, w)[0]
        if -reach <= move <= reach and -reach <= on_wall <= size + reach and (best is None or abs(move) < abs(best)):
            best = move
    if best is None or length + best < 3:
        return span
    if best > 3 and not all(inked(*point(span, (length + s) / length)) for s in range(1, int(best) - 2)):
        return span
    return cut_to(span, 0, length + best)


def join(span, walls, reach: float, inked):
    flip = lambda s: (s[2], s[3], s[0], s[1])
    return flip(join_end(flip(join_end(span, walls, reach, inked)), walls, reach, inked))


def polyline(points):
    return [(*p, *q) for p, q in zip(points, points[1:])]


def settle(ink: Ink, points, soft: bool):
    """A hand-traced polyline nudged onto its ink: each segment, then shared corners."""
    traced = polyline(points)
    fitted = []
    for span in traced:
        if length_of(span) < 8:
            fitted.append(span)
            continue
        line, share = fit_line(ink, span, soft, HAND_REACH_PX, tilt=4)
        fitted.append(line if share >= (.45 if soft else .7) else span)

    def corner(before, after, traced_point):
        cross = meet(before, after)
        if cross and math.dist(cross, traced_point) <= 2 * HAND_REACH_PX:
            return cross
        return tuple((a + b) / 2 for a, b in zip(before[2:4], after[:2]))

    corners = [fitted[0][:2]]
    corners += [corner(a, b, p) for a, b, p in zip(fitted, fitted[1:], points[1:-1])]
    corners.append(fitted[-1][2:4])
    if len(traced) > 1 and math.dist(points[0], points[-1]) < .5:
        corners[0] = corners[-1] = corner(fitted[-1], fitted[0], points[0])
    return polyline([tuple(c) for c in corners])


class Evidence:
    """Saved same-floor steps of one fitted floor, in sheet pixels."""

    def __init__(self, steps=()):
        # steps: (match, round, player, (x0, y0), (x1, y1))
        self.grid: dict = {}
        self.matches: set = set()
        for row in steps:
            self.matches.add(row[0])
            for cell in cells(*(v / 20 for v in (*row[3], *row[4]))):
                self.grid.setdefault(cell, []).append(row)

    def crossings(self, span):
        """``(distance along span, match, round, player, step)`` for every step through it."""
        out, seen = [], set()
        for cell in cells(*(v / 20 for v in span), pad=.05):
            for row in self.grid.get(cell, ()):
                if id(row) in seen:
                    continue
                seen.add(id(row))
                p, q = row[3], row[4]
                if segment_distance(span[:2], span[2:4], p, q):
                    continue
                cross = meet(span, (*p, *q))
                out.append((to_line(*cross, span)[0] if cross else 0.0, *row[:3], id(row)))
        return out


def veto(span, kind: str, evidence: Evidence | None, inherited=frozenset()):
    """``(span or None, note or None)`` after the saved paths have had their say.

    ``inherited`` are steps that already cross a stroke this wall replaces: they
    say nothing new about it.
    """
    hits = [h for h in evidence.crossings(span) if h[4] not in inherited] if evidence else []
    if not hits:
        return span, None
    matches = {h[1] for h in hits}
    rounds = {h[1:4] for h in hits}
    routine = len(matches) >= ROUTINE_MATCHES and len(rounds) >= ROUTINE_PLAYER_ROUNDS
    note = {"span": [round(v) for v in span], "kind": kind, "matches": len(matches), "playerRounds": len(rounds),
            "at": sorted({round(h[0]) for h in hits})}
    if kind == "breakable":
        return span, {**note, "result": ROUTINELY_OPENED if routine else "kept: opened walls are crossed"}
    length = length_of(span)
    low = max((h[0] + 1.5 for h in hits if h[0] <= END_TRIM_PX), default=0)
    high = min((h[0] - 1.5 for h in hits if h[0] >= length - END_TRIM_PX), default=length)
    if all(h[0] <= END_TRIM_PX or h[0] >= length - END_TRIM_PX for h in hits) and high - low > 6:
        return cut_to(span, low, high), {**note, "result": "end trimmed"}
    return None, {**note, "result": "refused"}


def split_at_openings(span, hits, openings, slack: float = 4):
    """``span`` without the printed openings that saved players crossed it by,
    or None when no crossing lies on one."""
    used = [(start, end) for start, end in openings if any(start - slack <= h <= end + slack for h in hits)]
    if not used:
        return None
    pieces, at, length = [], 0.0, length_of(span)
    for start, end in sorted(used) + [(length, length)]:
        if start - at >= 1:
            pieces.append(cut_to(span, at, min(start, length)))
        at = max(at, end)
    return pieces


def inside(rings, x, y) -> bool:
    hit = False
    for ring in rings:
        for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
            if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                hit = not hit
    return hit


def edge_distance(ring, x, y) -> float:
    best = math.inf
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy or 1)))
        best = min(best, math.hypot(x - ax - t * dx, y - ay - t * dy))
    return best


def blocker(row, reserved, rejected, used: set | None = None):
    """A point test for everywhere a proposal must not go: scenery, floor hatches,
    stairwells, hand-reviewed passages and rails, and hand-rejected strokes."""
    scenery = row.get("suppress", [])
    boxes = [(min(a, c) - 2, min(b, d) - 2, max(a, c) + 2, max(b, d) + 2) for a, b, c, d in row.get("hatches", [])]
    stairs = row.get("stairHoles", [])

    def blocked(x, y):
        if any(a <= x <= c and b <= y <= d for a, b, c, d in boxes):
            return True
        if any(inside([ring], x, y) for ring in scenery):
            return True
        if any(inside([ring], x, y) and edge_distance(ring, x, y) > STAIR_EDGE_PX for ring in stairs):
            return True
        for spans, limit in ((reserved, 4), (rejected, 7)):
            for index, s in enumerate(spans):
                size = length_of(s)
                if not size:
                    continue
                along, across = to_line(x, y, s)
                if -1 <= along <= size + 1 and abs(across) <= limit:
                    if used is not None and spans is rejected:
                        used.add(index)
                    return True
        return False
    return blocked


def covered_share(span, walls, reach: float = 8) -> float:
    """How much of ``span`` lies beside one of ``walls``."""
    samples = [point(span, (i + .5) / 10) for i in range(10)]

    def beside(x, y):
        for w in walls:
            if length_of(w):
                along, across = to_line(x, y, w)
                if math.hypot(max(-along, along - length_of(w), 0), across) <= reach:
                    return True
        return False

    return sum(beside(*p) for p in samples) / len(samples)


def additions(ink: Ink, row, drawn, ref, hand, evidence, hatch_boxes=(), replaced=(), rejects_hit=None):
    """Walls to add to one floor: ``([(x0, y0, x1, y1, kind, source)], notes, kept)``.

    ``drawn`` is every stroke already shown (walls and windows) after removals.
    ``replaced`` are the drawn strokes a hand trace redraws; ``kept`` lists those
    whose replacement did not land, which stay as they were.
    """
    scale = ink.scale
    reserved = [tuple(s) for s in row.get("passages", [])]
    rejected = [tuple(s) for s in hand.get("reject", [])]
    row = {**row, "hatches": list(row.get("hatches", [])) + [[u, v, u + w, v + h] for u, v, w, h in hatch_boxes]}
    blocked = blocker(row, reserved, rejected, rejects_hit)
    walls = [tuple(s) for s in drawn]
    inherited = frozenset(h[4] for stroke in replaced for h in evidence.crossings(stroke)) if evidence else frozenset()
    added: list = []
    notes: list = []
    minimum = max(7.0, MIN_PIECE_M / scale)

    def keep(span, kind, source):
        for piece in undrawn(span, walls):
            piece = tuple(round(v) for v in piece)
            # The second drawing only says where to look. A hand trace is itself the confirmation,
            # so a faint real panel that fails this goes in ``breakableAsTraced``.
            if kind == "breakable" and source == "drawing" and not ink.hazard(piece):
                notes.append({"span": list(piece), "kind": kind, "result": "refused: no hazard dashes", "source": source})
                continue
            added.append((*piece, kind, source))
            walls.append(piece)

    def admit(span, kind, source):
        # Judge exactly what will be written: whole sheet pixels.
        span = tuple(round(v) for v in span)
        if length_of(span) < 1:
            return
        kept, note = veto(span, kind, evidence, inherited)
        if note and (kept is None or note["result"] != "kept: opened walls are crossed"):
            # A printed doorway or window where players crossed explains the hits.
            pieces = split_at_openings(span, [h[0] for h in evidence.crossings(span) if h[4] not in inherited],
                                       ink.openings(span))
            if pieces is not None:
                notes.append({**note, "result": "split at a printed opening", "source": source})
                for piece in pieces:
                    piece = tuple(round(v) for v in piece)
                    if length_of(piece) >= minimum:
                        admit(piece, kind, source)
                return
        if note:
            notes.append({**note, "source": source})
        if kept is not None:
            keep(tuple(round(v) for v in kept), kind, source)

    # ``solid`` and ``breakable`` polylines are nudged onto their ink; the ``asTraced``
    # lists stay where they are put (a face of a thick wall, faint print, or a
    # hazard panel beside a floor hatch that would pull the nudge onto the hatch).
    for name, kind, settled in (("solid", "solid", True), ("asTraced", "solid", False),
                                ("breakable", "breakable", True), ("breakableAsTraced", "breakable", False)):
        for flat in hand.get(name, []):
            points = list(zip(flat[::2], flat[1::2]))
            for span in settle(ink, points, kind == "breakable") if settled else polyline(points):
                admit(span, kind, "hand")
    # A stroke returns only when the veto refused what was to redraw it.
    refused = [n["span"] for n in notes if n.get("result") == "refused"]
    stay = [tuple(s) for s in replaced
            if covered_share(s, refused) > 0 and covered_share(s, [a[:4] for a in added]) < .5]
    walls.extend(stay)

    if not ref:
        return added, notes, stay
    reach = max(4, min(9, round(REFERENCE_REACH_M / scale)))
    # Solid first, so hazard panels can run into the walls that hold them.
    for layer, kind in (("walls", "solid"), ("soft", "breakable")):
        soft = kind == "breakable"
        proposals = []
        for reference in sorted(ref[layer], key=length_of, reverse=True):
            size = length_of(reference)
            if size < max(6, .5 / scale):
                continue
            line, share = fit_line(ink, reference, soft, reach)
            if share < .25:
                continue
            for start, end in printed_runs(ink, line, soft, EXTEND_M / scale, blocked):
                # Mostly beside the reference line, not somewhere along its extension.
                if min(end, length_of(line)) - max(start, 0) < min(8, .5 * size):
                    continue
                if end - start >= 6:
                    proposals.append(cut_to(line, start, end))
        for span in proposals:
            near = duplicate_reach(ink, span)
            for piece in uncovered(span, walls, near, 6):
                ux, uy = unit(piece)
                inked = lambda x, y, soft=soft, ux=ux, uy=uy: not blocked(x, y) and ink.label(x, y, -uy, ux, soft) in "kf"
                piece = join(piece, walls, near + JOIN_PX, inked)
                joined = sum(any(length_of(w) and abs(to_line(*end, w)[1]) <= near + 1
                                 and -near <= to_line(*end, w)[0] <= length_of(w) + near for w in walls)
                             for end in (piece[:2], piece[2:]))
                if length_of(piece) >= (minimum if joined < 2 else 6):
                    admit(piece, kind, "drawing")
    return added, notes, stay
