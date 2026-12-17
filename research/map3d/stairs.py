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
import os
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import map3d  # noqa: E402

SCHEMA = "map3d-stairs/1"
AUDIT_SCHEMA = "map3d-stairs-audit/1"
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
        # A pair must be adjacent storeys. Labelling a climb 2F->Roof because 3F
        # has no elevation band would claim a stair through an unbanded floor.
        if b != a + 1:
            continue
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
        # Cache documents have no decoded round number (``round`` is null), so
        # identity must come from the source document plus the round's ordinal.
        # Otherwise the same player climbing in several rounds collapses into one
        # climb and evidence is undercounted. This never claims the round number.
        source = doc.get("_source") or doc.get("match")
        for round_index, rnd in enumerate(doc.get("rounds") or []):
            for name, track in (rnd.get("tracks") or {}).items():
                climb_base = (source, round_index, name)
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
        # Outback's roof band also captures exterior ascents and short
        # furniture hops. Only repeated 1F–2F runs near both landings have
        # been reviewed here (see docs/research/map-detail/outback.md).
        if geometry.get("map") == "outback" and (
                pair != (0, 1) or len(climbs) < 2 or
                min(zs) > geometry["floors"][0]["zBase"] + .5 or
                max(zs) < geometry["floors"][1]["zBase"] - .5):
            continue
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
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(doc, dict):
            continue
        if (doc.get("slug") or map3d.slug_for_native(doc.get("map"))) == slug:
            # Filename is the stable per-document identity; decoded ``round`` is null.
            docs.append({**doc, "_source": path.stem})
    return docs


def _totals(flights: list) -> dict:
    climbs = cells = counted = 0
    pairs: dict[str, dict] = {}
    for flight in flights or []:
        if not isinstance(flight, dict):
            continue
        raw_cells = flight.get("cells")
        count = len(raw_cells) if isinstance(raw_cells, list) else 0
        evidence = flight.get("evidence")
        raw_climbs = evidence.get("climbs") if isinstance(evidence, dict) else 0
        climb_count = raw_climbs if isinstance(raw_climbs, int) and not isinstance(raw_climbs, bool) and raw_climbs >= 0 else 0
        counted += 1
        climbs += climb_count
        cells += count
        key = f"{flight.get('from')}->{flight.get('to')}"
        pair = pairs.setdefault(key, {"pair": key, "flights": 0, "climbs": 0, "cells": 0})
        pair["flights"] += 1
        pair["climbs"] += climb_count
        pair["cells"] += count
    return {"flights": counted, "climbs": climbs, "cells": cells,
            "pairs": [pairs[key] for key in sorted(pairs)]}


def _signature(flights: list):
    """Order-independent identity of the display geometry and its evidence.

    Evidence is included so a sidecar whose counts no longer match the current
    cache is reported stale even when the painted cells are unchanged.
    """
    rows = []
    for flight in flights or []:
        if not isinstance(flight, dict):
            return None
        cells = flight.get("cells")
        if not isinstance(flight.get("from"), int) or not isinstance(flight.get("to"), int) or not isinstance(cells, list):
            return None
        if not all(isinstance(cell, list) and len(cell) == 3 and all(_is_number(value) for value in cell)
                   for cell in cells):
            return None
        evidence = flight.get("evidence") or {}
        if not isinstance(evidence, dict):
            return None
        counts = []
        for key in ("climbs", "players", "rounds", "matches"):
            value = evidence.get(key)
            if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                return None
            counts.append((key, value))
        rows.append((flight["from"], flight["to"], tuple(
            tuple(round(float(value), 3) for value in cell) for cell in cells), tuple(counts)))
    return tuple(sorted(rows))


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value


def _read_sidecar(path: Path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return None, f"sidecar is unreadable ({exc.__class__.__name__})"
    if not isinstance(data, dict):
        return None, "sidecar is not a JSON object"
    flights = data.get("flights")
    if not isinstance(flights, list):
        return None, "sidecar has no flights list"
    return data, None


def _contract_problems(data: dict, floors: list) -> list[str]:
    """The checks the runtime ``map3d.load_stairs`` applies, with reasons."""
    problems = []
    if data.get("schema") != map3d.STAIRS_SCHEMA:
        problems.append(f"schema is {data.get('schema')!r}, not {map3d.STAIRS_SCHEMA!r}")
    cell = data.get("cell")
    if not _is_number(cell) or not math.isfinite(cell) or cell <= 0:
        problems.append("cell is not a positive finite number")
    names = [floor.get("name") for floor in floors]
    flights = data.get("flights")
    if not isinstance(flights, list):
        problems.append("no flights list")
        return problems
    for index, flight in enumerate(flights):
        label = f"flight {index}"
        if not isinstance(flight, dict):
            problems.append(f"{label} is not an object")
            continue
        start, end = flight.get("from"), flight.get("to")
        if (not isinstance(start, int) or isinstance(start, bool)
                or not isinstance(end, int) or isinstance(end, bool)):
            problems.append(f"{label} has non-integer floor indices")
            continue
        if not 0 <= start < end < len(floors):
            problems.append(f"{label} floor indices {start}->{end} are outside the geometry")
            continue
        if flight.get("floors") != [names[start], names[end]]:
            problems.append(f"{label} floor names do not match the geometry")
        cells = flight.get("cells")
        if not isinstance(cells, list) or not cells:
            problems.append(f"{label} has no cells")
        elif not all(isinstance(cell_row, list) and len(cell_row) == 3
                     and all(_is_number(value) and math.isfinite(value) for value in cell_row)
                     for cell_row in cells):
            problems.append(f"{label} has a malformed or non-finite cell")
        evidence = flight.get("evidence")
        if not isinstance(evidence, dict):
            problems.append(f"{label} has no evidence object")
            continue
        for key in ("climbs", "players", "rounds", "matches"):
            value = evidence.get(key)
            if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                problems.append(f"{label} evidence.{key} is not a non-negative integer")
    return problems


def _inspect_sidecar(row: dict, path: Path, floors: list):
    """Inspect runtime acceptance even when this map cannot currently be mined."""
    if not path.is_file():
        return None
    data, error = _read_sidecar(path)
    if error:
        row["status"] = "stale"
        row["reason"] = f"invalid sidecar: {error}"
        return None
    raw = data.get("flights") or []
    row["sidecarTotals"] = _totals(raw)
    accepted = map3d.validated_stairs(data, floors)
    row["runtimeFlights"] = len(accepted["flights"]) if accepted else 0
    problems = _contract_problems(data, floors)
    row["problems"] = problems
    if problems:
        row["status"] = "stale"
        row["reason"] = f"invalid sidecar: {problems[0]}"
    return data


def _audit_map(slug: str, cache: Path, sidecar_dir: Path,
               geometry_path: Path | None = None) -> dict:
    geometry_path = geometry_path if geometry_path is not None else map3d.map_path(slug)
    sidecar_path = sidecar_dir / f"{slug}.json"
    row = {
        "map": slug,
        "title": map3d.MAPS[slug].get("title"),
        "geometry": str(geometry_path) if geometry_path else None,
        "sidecar": str(sidecar_path),
        "registration": None,
        "floors": 0,
        "floorBands": 0,
        "cachedMatches": 0,
        "cachedRounds": 0,
        "runtimeFlights": 0,
        "status": "blocked",
        "reason": None,
        "mine": _totals([]),
        "sidecarTotals": _totals([]),
        "problems": [],
        "differences": [],
    }
    if geometry_path is None or not geometry_path.is_file():
        row["reason"] = "no published map geometry"
        return row
    try:
        geometry = json.loads(geometry_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        row["reason"] = f"map geometry is unreadable ({exc.__class__.__name__})"
        return row
    registration = (geometry.get("registration") or {}).get("status")
    rows_floors = geometry.get("floors") or []
    row["registration"] = registration
    row["floors"] = len(rows_floors)
    row["floorBands"] = len(_floors(geometry))
    data = _inspect_sidecar(row, sidecar_path, rows_floors)
    docs = track_docs(slug, cache)
    row["cachedMatches"] = len(docs)
    row["cachedRounds"] = sum(len(doc.get("rounds") or []) for doc in docs)
    if row["status"] == "stale":
        return row
    if registration != "fitted":
        if registration == "approximate":
            row["reason"] = (f"map registration is approximate with {row['floorBands']} elevation band(s); "
                             "slope evidence is not accepted without a fitted registration")
        elif registration == "unregistered":
            row["reason"] = "map registration is unregistered; no fitted geometry to mine"
        else:
            row["reason"] = f"map registration is {registration or 'unknown'}; stairs need a fitted registration"
        return row
    if not docs:
        row["reason"] = "no cached 5 Hz track documents for this map"
        return row
    flights = mine(geometry, docs)
    row["mine"] = _totals(flights)
    if not sidecar_path.is_file():
        if not flights:
            row["reason"] = "no stair-like climb in the cached tracks and no sidecar"
            return row
        row["status"] = "missing"
        row["reason"] = (f"{row['mine']['flights']} supported flights ({row['mine']['climbs']} climbs) "
                         "have no sidecar")
        return row
    data, error = _read_sidecar(sidecar_path)
    if error:
        row["status"] = "stale"
        row["reason"] = f"invalid sidecar: {error}"
        return row
    raw = data.get("flights") or []
    problems = row["problems"]
    if problems:
        row["status"] = "stale"
        row["reason"] = f"invalid sidecar: {problems[0]}"
        return row
    if not flights:
        row["status"] = "stale"
        row["reason"] = "sidecar has flights but the current cache mines no stair-like climb"
        return row
    if not math.isclose(float(data["cell"]), CELL, rel_tol=0, abs_tol=1e-9):
        row["status"] = "stale"
        row["reason"] = f"sidecar cell scale {data['cell']} differs from the miner scale {CELL}"
        return row
    if _signature(raw) != _signature(flights):
        row["status"] = "stale"
        row["reason"] = (f"sidecar has {row['sidecarTotals']['flights']} flights/"
                         f"{row['sidecarTotals']['climbs']} climbs; current cache mines "
                         f"{row['mine']['flights']}/{row['mine']['climbs']}")
        mine_pairs = {pair["pair"]: pair for pair in row["mine"]["pairs"]}
        side_pairs = {pair["pair"]: pair for pair in row["sidecarTotals"]["pairs"]}
        for pair in sorted(set(mine_pairs) | set(side_pairs)):
            a, b = mine_pairs.get(pair), side_pairs.get(pair)
            if a != b:
                row["differences"].append({"pair": pair, "mine": a, "sidecar": b})
        return row
    row["status"] = "current"
    row["reason"] = "sidecar matches the flights and evidence mined from the current cache"
    return row


def audit_report(cache: Path = TRACKS, sidecar_dir: Path = OUT_DIR) -> dict:
    rows = [_audit_map(slug, cache, sidecar_dir) for slug in sorted(map3d.MAPS)]
    counts = {status: sum(1 for row in rows if row["status"] == status)
              for status in ("current", "missing", "stale", "blocked")}
    return {
        "schema": AUDIT_SCHEMA,
        "cache": str(cache),
        "sidecarDir": str(sidecar_dir),
        "summary": {
            "maps": len(rows),
            **counts,
            "supported": sum(1 for row in rows if row["mine"]["flights"] > 0),
            "flights": sum(row["mine"]["flights"] for row in rows),
            "climbs": sum(row["mine"]["climbs"] for row in rows),
        },
        "maps": rows,
    }


def build(slug: str, cache: Path = TRACKS, out_dir: Path = OUT_DIR,
          geometry_path: Path | None = None, min_climbs: int = 1, min_rise: float = 0.0) -> dict | None:
    """Mine one map and publish its sidecar atomically.

    With many matches, rare vaults and rope landings also look like climbs;
    ``min_climbs`` and ``min_rise`` keep only the flights people really use.

    ``geometry_path`` lets a caller (the auto-builder) mine the geometry it just
    published rather than whichever file the global ``map_path`` resolves. An
    empty mine never removes an existing sidecar: absent evidence is not proof
    that the old display geometry is wrong.
    """
    path = geometry_path if geometry_path is not None else map3d.map_path(slug)
    if path is None or not path.is_file():
        return None
    geometry = json.loads(path.read_text(encoding="utf-8"))
    if (geometry.get("registration") or {}).get("status") != "fitted":
        return None
    docs = track_docs(slug, cache)
    flights = [f for f in mine(geometry, docs) if f["evidence"]["climbs"] >= min_climbs
               and f["zRange"][1] - f["zRange"][0] >= min_rise]
    doc = {
        "schema": SCHEMA,
        "map": slug,
        "cell": CELL,
        "method": (f"5 Hz native tracks; windows of {WINDOW_S:g} s with monotone height change, "
                   f"|dz|/path in [{SLOPE[0]:g}, {SLOPE[1]:g}] between adjacent floor levels; "
                   f"corridor +/-{HALF_WIDTH:g} m painted into {CELL:g} m cells; cell height is the median; "
                   f"a flight is kept when {INSIDE_SHARE:.0%} of its cells lie inside the floor footprints or its median "
                   f"distance to a blueprint wall is at most {WALL_DISTANCE:g} m; open outdoor slopes are dropped as terrain."
                   + (f" Flights need {min_climbs} climbs and {min_rise:g} m of rise." if min_climbs > 1 or min_rise else "")),
        "sources": sorted(d.get("match") for d in docs),
        "flights": flights,
        "caveats": [
            "Display geometry mined from saved climbs, not traced from a survey or the game mesh.",
            "Only stairs someone climbed in a saved replay are present; width and step count are schematic.",
        ],
    }
    if not flights:
        return doc
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"{slug}.json"
    tmp = target.with_name(f".{target.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
    os.replace(tmp, target)
    return doc


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--check", action="store_true",
                    help="audit every map without writing or removing sidecars")
    ap.add_argument("--json", type=Path, dest="json_path", metavar="PATH",
                    help="write the audit report to PATH (the only write in --check)")
    ap.add_argument("--cache", type=Path, default=TRACKS, help=f"cached track documents (default: {TRACKS})")
    ap.add_argument("--out", type=Path, default=OUT_DIR, help=f"sidecar directory (default: {OUT_DIR})")
    ap.add_argument("--geometry", type=Path, metavar="PATH",
                    help="geometry JSON to mine (default: whichever file map_path resolves for the slug)")
    ap.add_argument("--min-climbs", type=int, default=1, help="drop flights with fewer climbs")
    ap.add_argument("--min-rise", type=float, default=0.0, metavar="METRES", help="drop flights with less height change")
    ap.add_argument("--strict", action="store_true", help="fail stale supported sidecars as well as missing ones")
    args = ap.parse_args(argv)
    if args.check:
        report = audit_report(args.cache, args.out)
        for row in report["maps"]:
            mine, side = row["mine"], row["sidecarTotals"]
            print(f"{row['map']:<14} {row['status']:<8} mined {mine['flights']}f/{mine['climbs']}c "
                  f"sidecar {side['flights']}f/{side['climbs']}c runtime {row['runtimeFlights']}f · {row['reason']}")
        summary = report["summary"]
        print(f"summary: {summary['maps']} maps · {summary['supported']} supported · "
              f"{summary['current']} current · {summary['missing']} missing · "
              f"{summary['stale']} stale · {summary['blocked']} blocked · "
              f"{summary['flights']} flights / {summary['climbs']} climbs")
        if args.json_path is not None:
            args.json_path.parent.mkdir(parents=True, exist_ok=True)
            args.json_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        bad = [row for row in report["maps"]
               if row["status"] == "missing" or (args.strict and row["status"] == "stale")]
        if bad:
            print("failed: " + ", ".join(f"{row['map']} ({row['status']})" for row in bad), file=sys.stderr)
            return 1
        return 0
    if args.geometry is not None and len(args.slugs) != 1:
        ap.error("--geometry requires exactly one slug")
    for slug in args.slugs or sorted(map3d.MAPS):
        doc = build(slug, cache=args.cache, out_dir=args.out, geometry_path=args.geometry,
                    min_climbs=args.min_climbs, min_rise=args.min_rise)
        if doc is None:
            continue
        flights = doc["flights"]
        print(f"{slug}: {len(doc['sources'])} matches, {len(flights)} flights "
              + ", ".join(f"{f['from']}->{f['to']} {len(f['cells'])} cells z{f['zRange']} x{f['evidence']['climbs']}"
                          for f in flights))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
