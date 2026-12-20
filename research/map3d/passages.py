"""Open traced walls where players of several matches walk straight through.

The tracer turns some bright floors, rails and door sills into solid walls. A
solid wall in the game cannot be crossed, so a span that different matches pass
through is not a wall. A pass counts only when the player is clearly on one side
(``CLEAR_M``) shortly before and clearly on the other shortly after, at level
height. Slides along a wall and corner cuts therefore do not count.

Some sheets print a door as a thin dark slot inside the white wall, which the
tracer closes. There the print and the replay agree independently, so one clear
pass opens exactly the printed slot.

    python research/map3d/passages.py chalet --geometry out/map3d/camera/chalet.json

rewrites that candidate. Its held-out numbers repeat the whole job on one part of
the matches (camera, openings, clean-up) and count crossings on the other part.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [p for p in (str(ROOT), str(HERE)) if p not in sys.path]

import audit_alignment as audit  # noqa: E402
import imaging  # noqa: E402
import plan_camera  # noqa: E402

CELL_M = 0.25
CLEAR_M = 0.45            # about one body width away from the centreline
LOOK_ROWS = 6             # 5 Hz rows searched on each side of the crossing
LEVEL_M = 0.35            # vaults and drops are not doorways
MIN_MATCHES = 3
MIN_PASSES = 6            # distinct player-rounds through one opening
JAMB_M = 0.3              # the body is this much narrower than the opening
MIN_STUB_M = 0.4
FALSE_WALL_SHARE = 0.5    # mostly open walls are dropped whole
ROOF_MARGIN_M = 3.0
TOUCH_M = 0.45            # strokes this close belong together
SHORT_M = 2.5
DOOR_M = (0.8, 3.2)       # printed door slots, length along the wall
DOOR_TOUCH_M = 0.3        # a pass this close to a slot's end still uses that door
BLUEPRINTS = ROOT / "ui" / "public" / "blueprints"
KEY_BOX = (1180, 710, 1600, 900)  # printed legend, sheet pixels


def passes(doc, matches):
    """``{(floor, wall): [(along, match, player-round), ...]}`` for clear passes."""
    floors = doc["floors"]
    index = audit.WallIndex(floors)
    solid = [[i for i, w in enumerate(f["walls"]) if w["kind"] == "solid"] for f in floors]
    out = defaultdict(list)
    for match in matches:
        for number, rnd in enumerate(match["rounds"]):
            for name, track in rnd["tracks"].items():
                rows = [row[:4] for row in track]
                for i in range(1, len(rows)):
                    p, q = rows[i - 1], rows[i]
                    if not audit.step_ok(*p, *q, floors):
                        continue
                    floor = audit.band_index(q[3], floors)
                    if not index.crosses(floor, p[1], p[2], q[1], q[2]):
                        continue
                    for k, (ax, ay, bx, by, *_) in enumerate(index.floors[floor]):
                        if not audit.segments_properly_cross(p[1:3], q[1:3], (ax, ay), (bx, by)):
                            continue
                        length = math.hypot(bx - ax, by - ay)
                        ux, uy = (bx - ax) / length, (by - ay) / length

                        def side(row):
                            return (row[1] - ax) * -uy + (row[2] - ay) * ux

                        before = next((r for r in reversed(rows[max(0, i - LOOK_ROWS):i])
                                       if abs(side(r)) >= CLEAR_M), None)
                        after = next((r for r in rows[i:i + LOOK_ROWS] if abs(side(r)) >= CLEAR_M), None)
                        if (not before or not after or side(before) * side(after) > 0
                                or abs(before[3] - after[3]) > LEVEL_M or after[0] - before[0] > 2.5):
                            continue
                        a, b = side(p), side(q)
                        t = a / (a - b)
                        x, y = p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t
                        along = (x - ax) * ux + (y - ay) * uy
                        out[floor, solid[floor][k]].append((along, match["match"], (match["match"], number, name)))
    return out


def openings(found, length, *, min_matches=MIN_MATCHES, min_passes=MIN_PASSES):
    """Merged ``(start, end)`` spans along one wall supported by enough passes."""
    cells = defaultdict(list)
    for along, match, who in found:
        cells[int(along // CELL_M)].append((match, who))
    spans, run = [], []
    for cell in sorted(cells) + [None]:
        if run and (cell is None or cell > run[-1] + 2):
            rows = [r for c in run for r in cells[c]]
            if len({m for m, _ in rows}) >= min_matches and len({w for _, w in rows}) >= min_passes:
                start, end = run[0] * CELL_M - JAMB_M, (run[-1] + 1) * CELL_M + JAMB_M
                spans.append((0.0 if start < MIN_STUB_M else start, length if end > length - MIN_STUB_M else end))
            run = []
        if cell is not None:
            run.append(cell)
    merged = []
    for start, end in spans:
        if merged and start - merged[-1][1] < MIN_STUB_M:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    if sum(b - a for a, b in merged) >= FALSE_WALL_SHARE * length:
        return [(0.0, length)]
    return merged


def door_slots(image, a, b, length):
    """``[(start, end), ...]`` metres of dark slots printed inside the white wall a-b.

    ``image`` is ``(width, height, R, G, B)`` and ``a``, ``b`` are sheet pixels. A slot
    has white wall on both sides, so free-standing lines and windows cut right
    through a wall do not qualify.
    """
    w, h, *channels = image
    span = math.dist(a, b)
    if span < 4:
        return []
    ux, uy = (b[0] - a[0]) / span, (b[1] - a[1]) / span

    def white(s, d):
        u, v = int(a[0] + ux * s - uy * d + 0.5), int(a[1] + uy * s + ux * d + 0.5)
        return min(c[v * w + u] for c in channels) if 0 <= u < w and 0 <= v < h else 0

    runs, run = [], None
    for s in range(int(span) + 1):
        row = [white(s, d) for d in range(-5, 6)]  # index 5 is the centreline
        slot = any(row[i] < 150 and max(row[i - 3:i]) > 200 and max(row[i + 1:i + 4]) > 200 for i in range(4, 7))
        if slot and run and s - run[1] <= 3:
            run[1] = s
        elif slot:
            run = [s, s]
            runs.append(run)
    scale = length / span
    return [(s * scale, e * scale) for s, e in runs if DOOR_M[0] <= (e - s) * scale <= DOOR_M[1]]


def printed_doors(doc):
    """Door slots of every solid wall, keyed like ``passes``. Needs the installed sheets."""
    out = {}
    for i, floor in enumerate(doc["floors"]):
        path = BLUEPRINTS / Path(floor.get("image") or "missing").name
        if not path.is_file() or not floor.get("imageCorners"):
            continue
        image, to_px = imaging.decode_rgb(path), plan_camera.floor_inverse(doc, floor)
        for k, wall in enumerate(floor["walls"]):
            if wall["kind"] == "solid":
                slots = door_slots(image, to_px(wall["a"]), to_px(wall["b"]), math.dist(wall["a"], wall["b"]))
                if slots:
                    out[i, k] = slots
    return out


def cut_doors(doc):
    """Copy of ``doc`` without wall at any printed door. For fitting only.

    A closed door pushes the fit away from the place every player walks through.
    """
    out, doors = copy.deepcopy(doc), printed_doors(doc)
    for i, floor in enumerate(out["floors"]):
        walls = []
        for k, wall in enumerate(floor["walls"]):
            length = math.dist(wall["a"], wall["b"])
            walls += pieces(wall, doors.get((i, k), ()), length)
        floor["walls"] = walls
    return out


def pieces(wall, spans, length, min_stub=MIN_STUB_M):
    """The wall without ``spans`` (metres along it); slivers are dropped.

    ``min_stub=0`` keeps every positive stub, for carrying a published opening
    into a new wall without widening it at a short jamb.
    """
    if not spans:
        return [wall]
    (ax, ay), (bx, by) = wall["a"], wall["b"]
    kept, edge = [], 0.0
    for start, end in [*spans, (length, length)]:
        if start - edge >= min_stub and start - edge > 1e-9:
            kept.append(dict(wall, **{key: [round(ax + (bx - ax) * s / length, 2), round(ay + (by - ay) * s / length, 2)]
                                      for key, s in (("a", edge), ("b", start))}))
        edge = end
    return kept


def open_walls(doc, found, doors=None, **limits):
    """``(geometry, report)`` with the supported spans removed from solid walls."""
    out = copy.deepcopy(doc)
    report = []
    for i, floor in enumerate(out["floors"]):
        walls = []
        for k, wall in enumerate(floor["walls"]):
            (ax, ay), (bx, by) = wall["a"], wall["b"]
            length = math.hypot(bx - ax, by - ay)
            rows = found.get((i, k), ())
            spans = openings(rows, length, **limits) if rows and length > 0 else []
            used = [(s, e) for s, e in (doors or {}).get((i, k), ())
                    if any(s - DOOR_TOUCH_M <= x <= e + DOOR_TOUCH_M for x, _, _ in rows)
                    and not any(s < hi and lo < e for lo, hi in spans)]
            printed = set(used)
            spans = sorted(spans + used)
            if not spans:
                walls.append(wall)
                continue
            for start, end in spans:
                report.append({**({"printedDoor": True} if (start, end) in printed else {}), "floor": floor["name"], "a": wall["a"], "b": wall["b"],
                               "open": [round(start, 2), round(end, 2)], "whole": end - start >= length - 1e-6,
                               "passes": len({w for x, _, w in rows if start <= x <= end}),
                               "matches": len({m for x, m, _ in rows if start <= x <= end})})
            walls += pieces(wall, spans, length)
        floor["walls"] = walls
    return out, report


def _distance(p, wall):
    (ax, ay), (bx, by) = wall["a"], wall["b"]
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / max(1e-9, dx * dx + dy * dy)))
    return math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy)


def touch(a, b):
    return (min(_distance(a["a"], b), _distance(a["b"], b), _distance(b["a"], a), _distance(b["b"], a)) <= TOUCH_M
            or audit.segments_properly_cross(a["a"], a["b"], b["a"], b["b"]))


def clear_terrain(doc):
    """Drop roof shapes with no point near the storeys below; mutates ``doc``.

    A roof sheet prints the whole terrain, whose lines trace as walls.
    """
    ends = [w[k] for f in doc["floors"] if f["name"] != "Roof" for w in f["walls"] for k in ("a", "b")]
    if not ends:
        return 0
    box = [(min(p[i] for p in ends) - ROOF_MARGIN_M, max(p[i] for p in ends) + ROOF_MARGIN_M) for i in (0, 1)]

    def near(points):
        return any(all(lo <= v <= hi for v, (lo, hi) in zip(p, box)) for p in points)

    dropped = 0
    for floor in doc["floors"]:
        if floor["name"] != "Roof":
            continue
        for key, points in (("walls", lambda w: (w["a"], w["b"])), ("windows", lambda w: (w["a"], w["b"])),
                            ("hatches", lambda h: (h["center"],)), ("footprintParts", lambda part: part)):
            rows = floor.get(key) or []
            kept = [row for row in rows if near(points(row))]
            dropped += len(rows) - len(kept)
            if len(kept) < len(rows):
                floor[key] = kept
                if key == "footprintParts":
                    floor["footprint"] = kept[0] if kept else []
    return dropped


def tidy(doc, report):
    """Drop strokes that only belong to disproved marks, furniture or the key.

    Removes short solid strokes connected to a disproved wall and to no long
    wall, breakable strokes with both ends in free space, and anything traced
    inside the printed key, or on a roof sheet away from the building. Isolated solid columns stay.
    """
    out = copy.deepcopy(doc)
    counts = {"nearFalse": 0, "floatingBreakable": 0, "key": 0, "terrain": clear_terrain(out)}
    for floor in out["floors"]:
        to_px = plan_camera.floor_inverse(out, floor)
        false = [r for r in report if r["floor"] == floor["name"] and r["whole"]]
        walls, kept = floor["walls"], []
        size = [math.dist(w["a"], w["b"]) for w in walls]
        for i, wall in enumerate(walls):
            ends = [to_px(wall[k]) for k in ("a", "b")]
            if all(KEY_BOX[0] <= u <= KEY_BOX[2] and KEY_BOX[1] <= v <= KEY_BOX[3] for u, v in ends):
                counts["key"] += 1
                continue
            if wall["kind"] == "solid" and size[i] <= SHORT_M and any(touch(wall, f) for f in false):
                if not any(touch(wall, w) for k, w in enumerate(walls) if k != i and size[k] > SHORT_M):
                    counts["nearFalse"] += 1
                    continue
            if wall["kind"] == "breakable":
                others = [w for k, w in enumerate(walls) if k != i and w["kind"] == "solid"]
                if not any(_distance(wall[k], w) <= TOUCH_M for k in ("a", "b") for w in others):
                    # A run of dashes may continue another breakable that is anchored.
                    if not any(touch(wall, w) for k, w in enumerate(walls) if k != i and w["kind"] == "breakable"):
                        counts["floatingBreakable"] += 1
                        continue
            kept.append(wall)
        floor["walls"] = kept
    return out, counts


def crossing_rate(doc, matches):
    index, floors = audit.WallIndex(doc["floors"]), doc["floors"]
    steps = hits = 0
    for match in matches:
        for rnd in match["rounds"]:
            for track in rnd["tracks"].values():
                for p, q in zip(track, track[1:]):
                    if audit.step_ok(*p[:4], *q[:4], floors):
                        steps += 1
                        hits += index.crosses(audit.band_index(q[3], floors), p[1], p[2], q[1], q[2])
    return round(1000 * hits / max(1, steps), 2)


def indoor_wall_hits(doc, matches):
    """Share of indoor samples standing inside a drawn solid wall."""
    floors = doc["floors"]
    grids = []
    for floor in floors:
        grid = defaultdict(list)
        for w in floor["walls"]:
            if w["kind"] == "solid":
                pad = w["thickness"] / 2
                for cx in range(int((min(w["a"][0], w["b"][0]) - pad) // 2), int((max(w["a"][0], w["b"][0]) + pad) // 2) + 1):
                    for cy in range(int((min(w["a"][1], w["b"][1]) - pad) // 2), int((max(w["a"][1], w["b"][1]) + pad) // 2) + 1):
                        grid[cx, cy].append(w)
        grids.append(grid)
    feet = [f.get("footprintParts") or [f["footprint"]] for f in floors]
    count = hits = 0
    for match in matches:
        for rnd in match["rounds"]:
            for track in rnd["tracks"].values():
                for _, x, y, z, *_ in track[::5]:
                    floor = audit.band_index(z, floors)
                    if floor is None or floors[floor]["name"] == "Roof" or not audit.point_inside_any(x, y, feet[floor]):
                        continue
                    count += 1
                    hits += any(_distance((x, y), w) < w["thickness"] / 2 for w in grids[floor][x // 2, y // 2])
    return round(hits / max(1, count), 4)


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("slug")
    cli.add_argument("--geometry", type=Path, required=True)
    cli.add_argument("--base", type=Path, help="plan the candidate was made from (default: the published one)")
    args = cli.parse_args(argv)
    doc = json.loads(args.geometry.read_text(encoding="utf-8"))
    matches = plan_camera.load_matches(args.slug)
    if len(matches) < MIN_MATCHES:
        out, dropped = tidy(doc, [])
        out["registration"]["metrics"]["wallHitRatio"] = indoor_wall_hits(out, matches)
        args.geometry.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
        print(args.slug, json.dumps({"tidied": dropped, "openings": 0, "matches": len(matches)}), flush=True)
        return
    base = json.loads((args.base or HERE / f"{args.slug}.json").read_text(encoding="utf-8"))
    parts = dict(plan_camera.split_matches(matches, "source"))
    rows = doc["registration"]["details"]["heldOut"]
    if any(row["trainedOn"] not in parts or row["testedOn"] not in parts for row in rows):
        # The camera fit used the alternate (even/odd) split, e.g. before any
        # public match of this map was cached.
        parts = dict(plan_camera.split_matches(matches, "alternate"))
    held = []
    for row in doc["registration"]["details"]["heldOut"]:
        train, test = parts[row["trainedOn"]], parts[row["testedOn"]]
        trial = plan_camera.apply_camera(base, {"slug": args.slug, "camera": row["camera"], "matches": [], "builds": [],
                                                "heldOut": [], "all": row})
        placed = crossing_rate(trial, test)
        trial, report = open_walls(trial, passes(trial, train), printed_doors(trial), min_matches=min(MIN_MATCHES, len(train)))
        trial, _ = tidy(trial, report)
        held.append({"trainedOn": row["trainedOn"], "matches": [len(train), len(test)], "published": row["before"],
                     "placed": placed, "opened": crossing_rate(trial, test), "openings": len(report)})
    out, report = open_walls(doc, passes(doc, matches), printed_doors(doc))
    out, dropped = tidy(out, report)
    summary = {"tidied": dropped, "matches": len(matches), "openings": len(report), "dropped": sum(r["whole"] for r in report),
               "before": crossing_rate(doc, matches), "after": crossing_rate(out, matches), "heldOut": held}
    out["registration"]["metrics"]["wallHitRatio"] = indoor_wall_hits(out, matches)
    out["registration"]["passages"] = {**summary, "spans": report}
    args.geometry.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print(args.slug, json.dumps(summary), flush=True)


if __name__ == "__main__":
    main()
