"""Re-extract the walls of a camera-placed map without moving its registration.

``build_map3d.py --keep-registration`` refuses maps placed by ``plan_camera.py``
because each floor there has its own scale. This tool keeps every placement
field of the published geometry (per-floor ``pixelToWorld``, ``zBase``,
``height``, ``zBand``, footprint, image corners, registration) and replaces only
the walls and windows:

1. extract each sheet with the current ``extract.py``;
2. project the walls with that floor's own published ``pixelToWorld``;
3. straighten them as ``plan_camera.apply_camera`` does;

then run ``passages.py`` on the result, which re-applies printed door slots,
replay-proven openings and the tidy step, exactly as for a camera fit.

    python research/map3d/rewall.py kafe --out out/map3d/rewall
    python research/map3d/passages.py kafe --geometry out/map3d/rewall/kafe.json

Hatches are kept from the published file (the UI draws sheet hatches anyway).
Nothing here writes the published geometry.
"""
from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [p for p in (str(ROOT), str(HERE)) if p not in sys.path]

import build_map3d as build  # noqa: E402
import math  # noqa: E402
import passages  # noqa: E402
import map3d  # noqa: E402
import plan_camera  # noqa: E402
from extract import extract_sheet  # noqa: E402

PLACEMENT = ("zBase", "height", "zBand", "imageCorners", "footprint", "footprintParts",
             "pixelToWorld", "metersPerPixel", "sheet", "image", "name")


def rewall(slug: str, doc: dict) -> dict:
    spec = map3d.MAPS[slug]
    out = copy.deepcopy(doc)
    sheets = {name: num for num, name in spec["sheets"]}
    for floor in out["floors"]:
        num = floor.get("sheet") or sheets.get(floor.get("name"))
        if floor.get("name") == "Roof" or num is None:
            continue
        matrix = map3d.floor_matrix(doc, floor)
        m_per_px = floor.get("metersPerPixel") or doc["registration"]["metersPerPixel"]
        sheet = extract_sheet(build.BLUEPRINTS / f"{slug}-{num}.jpg",
                              trace_bounds=build.TRACE_BOUNDS.get((slug, num)), m_per_px=m_per_px)
        if slug in build.CALIBRATED_STROKES:
            build.stylize_walls(sheet, *build.CALIBRATED_STROKES[slug])
        walls, _hatches, _foot, _parts = build.floor_geometry(sheet, matrix, m_per_px)
        for wall in walls:
            wall["thickness"] = round(min(plan_camera.WALL_MAX_M, max(0.05, wall["thickness"])), 2)
        floor["walls"] = plan_camera.straighten(walls)
        floor["windows"] = plan_camera.straighten(build.window_geometry(sheet, matrix, m_per_px))
    for old, new in zip(doc["floors"], out["floors"]):
        for key in PLACEMENT:
            assert old.get(key) == new.get(key), (slug, old.get("name"), key)
    assert json.dumps(doc["registration"], sort_keys=True) == json.dumps(out["registration"], sort_keys=True)
    return out


CARRY_PERP_M = 0.35      # an old opening belongs to a new wall within this of its line
CARRY_ANGLE = 0.17       # radians (~10 deg)


def carry_openings(doc: dict, published: dict) -> tuple[dict, int]:
    """Cut every opening the published geometry already proved into ``doc``.

    ``passages.py`` recomputes openings from the cached tracks, but a newly
    split or shifted wall can miss a span the published plan opened. Each
    published span (``registration.passages.spans``) is re-cut from any new
    wall that runs along it, so replay evidence is never undone.
    """
    out = copy.deepcopy(doc)
    spans = (published.get("registration", {}).get("passages") or {}).get("spans") or []
    cut = 0
    for floor in out["floors"]:
        rows = [s for s in spans if s["floor"] == floor["name"]]
        if not rows:
            continue
        walls = []
        for wall in floor["walls"]:
            (ax, ay), (bx, by) = wall["a"], wall["b"]
            length = math.hypot(bx - ax, by - ay)
            if length <= 0:
                walls.append(wall)
                continue
            ux, uy = (bx - ax) / length, (by - ay) / length
            cuts = []
            for span in rows:
                (sx, sy), (tx, ty) = span["a"], span["b"]
                slen = math.hypot(tx - sx, ty - sy)
                if slen <= 0:
                    continue
                vx, vy = (tx - sx) / slen, (ty - sy) / slen
                if abs(ux * vy - uy * vx) > math.sin(CARRY_ANGLE):
                    continue
                o0, o1 = span["open"]
                ends = [(sx + vx * o, sy + vy * o) for o in (o0, o1)]
                if any(abs((px - ax) * uy - (py - ay) * ux) > max(CARRY_PERP_M, wall.get("thickness", 0.3))
                       for px, py in ends):
                    continue
                along = sorted(((px - ax) * ux + (py - ay) * uy) for px, py in ends)
                lo, hi = max(0.0, along[0]), min(length, along[1])
                if hi > lo:
                    cuts.append((lo, hi))
            if not cuts:
                walls.append(wall)
                continue
            merged = []
            for lo, hi in sorted(cuts):
                if merged and lo <= merged[-1][1]:
                    merged[-1] = (merged[-1][0], max(merged[-1][1], hi))
                else:
                    merged.append((lo, hi))
            cut += len(merged)
            walls += passages.pieces(wall, merged, length, min_stub=0)
        floor["walls"] = walls
    return out, cut


def main(argv=None) -> int:
    cli = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    cli.add_argument("maps", nargs="+")
    cli.add_argument("--out", type=Path, default=ROOT / "out" / "map3d" / "rewall")
    cli.add_argument("--carry", action="store_true",
                     help="only re-cut the published openings into <out>/<slug>.json (run after passages.py)")
    args = cli.parse_args(argv)
    args.out.mkdir(parents=True, exist_ok=True)
    if args.carry:
        for slug in args.maps:
            path = args.out / f"{slug}.json"
            doc, cut = carry_openings(json.loads(path.read_text(encoding="utf-8")),
                                      json.loads((HERE / f"{slug}.json").read_text(encoding="utf-8")))
            path.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
            print(slug, "published openings re-cut:", cut, flush=True)
        return 0
    for slug in args.maps:
        doc = json.loads((HERE / f"{slug}.json").read_text(encoding="utf-8"))
        if not doc["registration"].get("camera"):
            raise SystemExit(f"{slug}: not camera-placed; use build_map3d.py --keep-registration")
        out = rewall(slug, doc)
        (args.out / f"{slug}.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
        counts = [len(f.get("walls") or []) for f in out["floors"]]
        print(slug, "walls/floor", counts, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
