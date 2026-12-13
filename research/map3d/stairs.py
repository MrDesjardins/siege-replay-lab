"""Mine stair flights from saved replay tracks (build-time tool, stdlib only).

Blueprint sheets give each floor but not the stairs between them. Players on a
stair, though, leave a recognisable trace in the 5 Hz native tracks: their
height changes steadily between two adjacent floor levels while they also move
horizontally. Rappelling, ladders and hatch drops are near-vertical; walking on
a floor or a gentle ramp is near-flat. This tool keeps only the stair-like
slopes, paints the corridor each climb covers into a 0.25 m grid and writes the
result to a sidecar next to the map geometry::

    research/map3d/stairs/<slug>.json   (schema "map3d-stairs/1")

The sidecar is merged by ``map3d.load_map`` so the fitted map files and their
registration are never rewritten. Every flight keeps its evidence (climbs,
players, rounds, matches). Cells are display geometry only: they place rendered
feet on a visible tread and never change recorded tracks, floor assignment or
measurements. Maps with no saved climb get no stairs.

Usage (from the repo root)::

    python research/map3d/stairs.py            # every map with a fitted file
    python research/map3d/stairs.py chalet     # one map
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import map3d  # noqa: E402

SCHEMA = "map3d-stairs/1"
TRACKS = ROOT / "out" / "map3d" / "tracks"
OUT_DIR = HERE / "stairs"

CELL = 0.25            # grid cell, metres
HALF_WIDTH = 0.55      # corridor painted either side of a climb
WINDOW_S = 1.0         # slope is measured over about one second of samples
MIN_PATH = 0.5         # metres of horizontal travel in a window
SLOPE = (0.3, 1.3)     # |dz| / horizontal path; stairs are about 0.6
MAX_STEP_DZ = 0.45     # a 5 Hz step with a bigger height change is a drop or a jump
MAX_STEP_XY = 2.0      # ... or a teleport / respawn
GAP_S = 0.5            # a longer gap between samples breaks the track
MIN_RISE = 0.6         # a flight must rise at least this far
MIN_CELLS = 6
LEVEL_MARGIN = 0.8     # a stair sample lies between two floor levels, within this margin
INSIDE_SHARE = 0.5     # a flight mostly inside the floor footprints is a stair ...
WALL_DISTANCE = 1.5    # ... and so is one hugging blueprint walls; open outdoor slopes are terrain


def _floors(geometry: dict) -> list[tuple[int, float]]:
    """(index, zBase) of floors with an elevation band, bottom-up."""
    out = []
    for index, floor in enumerate(geometry.get("floors") or []):
        if floor.get("zBand") and isinstance(floor.get("zBase"), (int, float)):
            out.append((index, float(floor["zBase"])))
    return sorted(out, key=lambda item: item[1])


def _pair_for(z: float, floors: list[tuple[int, float]]) -> tuple[int, int] | None:
    for (a, za), (b, zb) in zip(floors, floors[1:]):
        if za - LEVEL_MARGIN <= z <= zb + LEVEL_MARGIN and za + 0.15 < z < zb - 0.15:
            return a, b
    return None


def _inside(polygon, x: float, y: float) -> bool:
    inside = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[-1:] + polygon[:-1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            inside = not inside
    return inside


def _wall_distance(px: float, py: float, walls) -> float:
    best = math.inf
    for wall in walls:
        (ax, ay), (bx, by) = wall["a"], wall["b"]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = 0.0 if length == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length))
        best = min(best, math.hypot(px - ax - t * dx, py - ay - t * dy))
    return best


def _pieces(track: list[list[float]]):
    """Split a track into continuous pieces without gaps, teleports or drops."""
    piece: list[list[float]] = []
    for sample in track:
        t, x, y, z = sample[:4]
        if x == 0 and y == 0:
            continue
        if piece:
            pt, px, py, pz = piece[-1][:4]
            if (t - pt > GAP_S or math.hypot(x - px, y - py) > MAX_STEP_XY
                    or abs(z - pz) > MAX_STEP_DZ):
                if len(piece) > 1:
                    yield piece
                piece = []
        piece.append([t, x, y, z])
    if len(piece) > 1:
        yield piece


def stair_segments(track: list[list[float]], floors: list[tuple[int, float]]):
    """Yield ``(pair, (x0, y0, z0), (x1, y1, z1))`` for stair-like steps of a track."""
    for piece in _pieces(track):
        marked = [False] * len(piece)
        j = 0
        for i in range(len(piece)):
            j = max(j, i)
            while j + 1 < len(piece) and piece[j + 1][0] - piece[i][0] <= WINDOW_S + 1e-6:
                j += 1
            if j <= i:
                continue
            path = sum(math.hypot(piece[k + 1][1] - piece[k][1], piece[k + 1][2] - piece[k][2])
                       for k in range(i, j))
            rise = abs(piece[j][3] - piece[i][3])
            # The height must change monotonically, not bob up and down.
            steps = [piece[k + 1][3] - piece[k][3] for k in range(i, j)]
            monotone = all(s >= -0.03 for s in steps) or all(s <= 0.03 for s in steps)
            if path >= MIN_PATH and monotone and SLOPE[0] <= rise / path <= SLOPE[1]:
                for k in range(i, j + 1):
                    marked[k] = True
        for k in range(len(piece) - 1):
            if not (marked[k] and marked[k + 1]):
                continue
            a, b = piece[k], piece[k + 1]
            pair = _pair_for((a[3] + b[3]) / 2, floors)
            if pair is not None and math.hypot(b[1] - a[1], b[2] - a[2]) > 0.02:
                yield pair, (a[1], a[2], a[3]), (b[1], b[2], b[3])


def _paint(cells, key_extra, a, b, climb):
    (x0, y0, z0), (x1, y1, z1) = a, b
    length = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    steps = max(1, int(length / 0.08))
    reach = int(math.ceil(HALF_WIDTH / CELL)) + 1
    for s in range(steps + 1):
        f = s / steps
        x, y, z = x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f
        ci, cj = round(x / CELL), round(y / CELL)
        for di in range(-reach, reach + 1):
            for dj in range(-reach, reach + 1):
                cx, cy = (ci + di) * CELL, (cj + dj) * CELL
                # Perpendicular distance to the walking line, along-track within the step.
                along = (cx - x) * ux + (cy - y) * uy
                across = abs(-(cx - x) * uy + (cy - y) * ux)
                if across <= HALF_WIDTH and abs(along) <= CELL * 0.75:
                    cell = cells[(key_extra, ci + di, cj + dj)]
                    cell["z"].append(z)
                    cell["climbs"].add(climb)


def _components(keys: set):
    seen, groups = set(), []
    for key in sorted(keys):
        if key in seen:
            continue
        stack, group = [key], []
        seen.add(key)
        while stack:
            pair, i, j = stack.pop()
            group.append((pair, i, j))
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    other = (pair, i + di, j + dj)
                    if other in keys and other not in seen:
                        seen.add(other)
                        stack.append(other)
        groups.append(group)
    return groups


def mine(geometry: dict, matches: list[dict]) -> list[dict]:
    """Stair flights for one fitted map from cached track documents."""
    floors = _floors(geometry)
    if len(floors) < 2:
        return []
    cells: dict = defaultdict(lambda: {"z": [], "climbs": set()})
    for doc in matches:
        for rnd in doc.get("rounds") or []:
            for name, track in (rnd.get("tracks") or {}).items():
                climb_base = (doc.get("match"), rnd.get("round"), name)
                for pair, a, b in stair_segments(track, floors):
                    _paint(cells, pair, a, b, climb_base)
    flights = []
    for group in _components(set(cells)):
        if len(group) < MIN_CELLS:
            continue
        pair = group[0][0]
        rows, climbs = [], set()
        for key in group:
            zs = sorted(cells[key]["z"])
            rows.append([round(key[1] * CELL, 3), round(key[2] * CELL, 3), round(zs[len(zs) // 2], 2)])
            climbs |= cells[key]["climbs"]
        zs = [row[2] for row in rows]
        if max(zs) - min(zs) < MIN_RISE:
            continue
        shapes = [geometry["floors"][k].get("footprint") or [] for k in pair]
        shapes = [shape for shape in shapes if len(shape) >= 3]
        inside = sum(1 for x, y, _ in rows if any(_inside(shape, x, y) for shape in shapes))
        if inside < INSIDE_SHARE * len(rows):
            walls = [wall for k in pair for wall in geometry["floors"][k].get("walls") or []]
            near = sorted(_wall_distance(x, y, walls) for x, y, _ in rows[::3])
            if not near or near[len(near) // 2] > WALL_DISTANCE:
                continue
        rows.sort()
        flights.append({
            "from": pair[0], "to": pair[1],
            # Names guard the indices: the loader drops a flight whose floors were renumbered by a refit.
            "floors": [geometry["floors"][pair[0]].get("name"), geometry["floors"][pair[1]].get("name")],
            "zRange": [round(min(zs), 2), round(max(zs), 2)],
            "cells": rows,
            "evidence": {
                "climbs": len(climbs),
                "players": len({c[2] for c in climbs}),
                "rounds": len({(c[0], c[1]) for c in climbs}),
                "matches": len({c[0] for c in climbs}),
            },
            "confidence": "observed" if len(climbs) >= 2 else "single-climb",
        })
    flights.sort(key=lambda f: (f["from"], f["cells"][0]))
    return flights


def track_docs(slug: str, cache: Path = TRACKS) -> list[dict]:
    docs = []
    for path in sorted(cache.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        if (doc.get("slug") or map3d.slug_for_native(doc.get("map"))) == slug:
            docs.append(doc)
    return docs


def build(slug: str, cache: Path = TRACKS, out_dir: Path = OUT_DIR) -> dict | None:
    path = map3d.map_path(slug)
    if path is None or not path.is_file():
        return None
    geometry = json.loads(path.read_text(encoding="utf-8"))
    if (geometry.get("registration") or {}).get("status") != "fitted":
        return None
    docs = track_docs(slug, cache)
    flights = mine(geometry, docs)
    doc = {
        "schema": SCHEMA,
        "map": slug,
        "cell": CELL,
        "method": (f"5 Hz native tracks; windows of {WINDOW_S:g} s with monotone height change, "
                   f"|dz|/path in [{SLOPE[0]:g}, {SLOPE[1]:g}] between adjacent floor levels; "
                   f"corridor +/-{HALF_WIDTH:g} m painted into {CELL:g} m cells; cell height is the median; "
                   f"a flight is kept when {INSIDE_SHARE:.0%} of its cells lie inside the floor footprints or its median "
                   f"distance to a blueprint wall is at most {WALL_DISTANCE:g} m; open outdoor slopes are dropped as terrain."),
        "sources": sorted(d.get("match") for d in docs),
        "flights": flights,
        "caveats": [
            "Display geometry mined from saved climbs, not traced from a survey or the game mesh.",
            "Only stairs someone climbed in a saved replay are present; width and step count are schematic.",
        ],
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"{slug}.json"
    if flights:
        target.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
    elif target.is_file():
        target.unlink()
    return doc


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slugs", nargs="*")
    args = ap.parse_args(argv)
    for slug in args.slugs or sorted(map3d.MAPS):
        doc = build(slug)
        if doc is None:
            continue
        flights = doc["flights"]
        print(f"{slug}: {len(doc['sources'])} matches, {len(flights)} flights "
              + ", ".join(f"{f['from']}->{f['to']} {len(f['cells'])} cells z{f['zRange']} x{f['evidence']['climbs']}"
                          for f in flights))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
