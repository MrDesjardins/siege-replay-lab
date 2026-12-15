"""Read the checkered hatch symbol from the official sheets and audit map scale with it.

The extractor's ``hatches`` include furniture and miss some real hatches, so this
finds the yellow/black checker itself. It writes display-only hatch positions and
approximate scales for the vector plans and reports what each sheet cue (hatch,
window, doorway gap) implies about metres per pixel. It never changes the
published map JSON.

    python research/map3d/scale_audit.py            # print the audit
    python research/map3d/scale_audit.py --write    # also write ui/src/lib/planSheetData.ts
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

from imaging import Raster, comp_area, comp_bbox

ROOT = Path(__file__).resolve().parents[2]
MAPS = ROOT / "research" / "map3d"
SHEETS = ROOT / "ui" / "public" / "blueprints"
PLAN_DATA = ROOT / "ui" / "src" / "lib" / "planSheetData.ts"
DEFAULT_M_PER_PX = 0.08
# The printed legend (its sample hatch symbol) sits in this bottom-right box.
LEGEND = (1140, 720, 1600, 900)


def find_hatches(image: Image.Image) -> list[list[int]]:
    """``[u, v, width, height]`` of each checkered square in sheet pixels, centre first."""
    r, g, b = image.convert("RGB").split()

    def over(channel: Image.Image, level: int) -> Image.Image:
        return channel.point(lambda v: 255 if v > level else 0)

    def both(*masks: Image.Image) -> Image.Image:
        out = masks[0]
        for mask in masks[1:]:
            out = ImageChops.darker(out, mask)
        return out

    yellow = both(over(r, 150), over(g, 110), over(ImageChops.invert(b), 135),
                  over(ImageChops.subtract(r, b), 70), over(ImageChops.subtract(g, b), 50))
    dark = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v < 80 else 0)
    w, h = image.size
    raster = Raster(w, h)
    bits = yellow.point(lambda v: 1 if v else 0).tobytes()
    # Closing fills the dark diamonds into one solid square; opening drops thin ink.
    solid = raster.to_bytes(raster.open_sq(raster.close_sq(raster.to_int(bits), 4), 3))
    found = []
    for comp in raster.components(solid):
        x0, y0, x1, y1 = comp_bbox(comp)
        width, height = x1 - x0, y1 - y0
        u, v = (x0 + x1) / 2, (y0 + y1) / 2
        if LEGEND[0] <= u <= LEGEND[2] and LEGEND[1] <= v <= LEGEND[3]:
            continue
        # Breakable walls are long and thin; hatches are filled squares.
        if not (9 <= width <= 60 and 9 <= height <= 60 and max(width, height) <= 1.45 * min(width, height)):
            continue
        area = width * height
        gold = yellow.crop((x0, y0, x1, y1)).histogram()[255] / area
        black = dark.crop((x0, y0, x1, y1)).histogram()[255] / area
        # A checker carries both inks; solid yellow art and furniture do not.
        if comp_area(comp) < .8 * area or not (.3 <= gold <= .8) or black < .18:
            continue
        found.append([round(u), round(v), width, height])
    return sorted(found)


def same_size(found: dict[str, list[list[int]]]) -> dict[str, list[list[int]]]:
    """Keep one map's largest group of like-sized squares; a sheet set draws one hatch size.

    Stray stubs of breakable-wall ink are a different size. A tie takes the
    smaller group.
    """
    sides = sorted((w + h) / 2 for items in found.values() for _, _, w, h in items)
    if not sides:
        return found
    centre = max(sides, key=lambda c: (sum(.8 * c <= s <= 1.25 * c for s in sides), -c))
    return {key: [item for item in items if .8 * centre <= (item[2] + item[3]) / 2 <= 1.25 * centre]
            for key, items in found.items()}


def window_px(floor: dict, metres_per_pixel: float) -> list[float]:
    return [math.dist(w["a"], w["b"]) / metres_per_pixel for w in floor.get("windows", [])]


def gap_px(floor: dict, metres_per_pixel: float) -> list[float]:
    """Clear distances between collinear solid-wall ends that face each other (doorway-like)."""
    ends = []
    for index, wall in enumerate(w for w in floor["walls"] if w["kind"] == "solid"):
        (ax, ay), (bx, by) = wall["a"], wall["b"]
        length = math.hypot(bx - ax, by - ay)
        if length < 1e-6:
            continue
        ux, uy = (bx - ax) / length, (by - ay) / length
        ends += [(ax, ay, -ux, -uy, index), (bx, by, ux, uy, index)]
    gaps = []
    for x, y, ux, uy, index in ends:
        best = None
        for x2, y2, vx, vy, other in ends:
            if index == other or ux * vx + uy * vy > -.97:
                continue
            dx, dy = x2 - x, y2 - y
            along, across = dx * ux + dy * uy, abs(dy * ux - dx * uy)
            if 4 * metres_per_pixel < along < 40 * metres_per_pixel and across < 2.5 * metres_per_pixel:
                best = along if best is None else min(best, along)
        if best is not None:
            gaps.append(best / metres_per_pixel)
    return gaps


def approximate_scales(rows: list[dict], cues: dict) -> dict[str, float]:
    """Metres per sheet pixel for unregistered maps where the hatch and doorway cues agree."""
    hatch, gap = cues["hatch"]["referenceMetres"], cues["gap"]["referenceMetres"]
    scales = {}
    for row in rows:
        if row["status"] != "unregistered" or not row["hatchPx"] or not row["gapPx"] or not hatch or not gap:
            continue
        estimate = hatch / row["hatchPx"]
        # The doorway cue is itself only good to about a quarter.
        if abs(estimate / (gap / row["gapPx"]) - 1) <= .25:
            scales[row["map"]] = round(estimate, 4)
    return scales


def plan_data(hatches: dict[str, list[list[int]]], scales: dict[str, float]) -> str:
    def block(values: dict) -> str:
        return "".join(f"  {json.dumps(key)}: {json.dumps(values[key], separators=(',', ':'))},\n" for key in sorted(values))

    return ("// Generated by research/map3d/scale_audit.py --write from the official sheets; do not edit.\n"
            "// Display only: the published map JSON is unchanged.\n\n"
            "/** `[u, v, width, height]` of each printed checker square, centre first, by `slug:sheet`. */\n"
            "export const PLAN_HATCHES: Record<string, [number, number, number, number][]> = {\n"
            f"{block(hatches)}}};\n\n"
            "/** Rough metres per sheet pixel for unregistered maps whose hatch and doorway cues agree. */\n"
            "export const APPROXIMATE_SCALE: Record<string, number> = {\n"
            f"{block(scales)}}};\n")


def audit(maps: Path = MAPS, sheets: Path = SHEETS) -> tuple[dict, list[dict]]:
    """Display hatches per ``slug:sheet`` and one scale row per map."""
    hatches: dict[str, list[list[int]]] = {}
    rows = []
    for path in sorted(maps.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if "floors" not in data:
            continue
        slug, registration = data["map"], data["registration"]
        scale = registration.get("metersPerPixel") or DEFAULT_M_PER_PX
        found: dict[str, list[list[int]]] = {}
        windows: list[float] = []
        gaps: list[float] = []
        for floor in data["floors"]:
            windows += window_px(floor, scale)
            gaps += gap_px(floor, scale)
            sheet = sheets / f"{slug}-{floor['sheet']}.jpg"
            if not sheet.is_file():
                continue
            with Image.open(sheet) as image:
                found[f"{slug}:{floor['sheet']}"] = find_hatches(image)
        found = same_size(found)
        hatches.update(found)
        sides = [(w + h) / 2 for items in found.values() for _, _, w, h in items]
        rows.append({
            "map": slug, "status": registration["status"], "metresPerPixel": round(scale, 5),
            "hatches": len(sides), "hatchPx": statistics.median(sides) if sides else None,
            "windows": len(windows), "windowPx": round(statistics.median(windows), 1) if windows else None,
            "gaps": len(gaps), "gapPx": round(statistics.median(gaps), 1) if gaps else None,
        })
    return hatches, rows


def leave_one_out(rows: list[dict], cue: str, count: str, minimum: int) -> dict:
    """Predict each fitted map's scale from the cue's real size on the other fitted maps."""
    fitted = [r for r in rows if r["status"] == "fitted" and r[count] >= minimum]
    sizes = {r["map"]: r[cue] * r["metresPerPixel"] for r in fitted}
    errors = {}
    for row in fitted:
        others = [size for name, size in sizes.items() if name != row["map"]]
        if others:
            errors[row["map"]] = statistics.median(others) / row[cue] / row["metresPerPixel"] - 1
    return {
        "referenceMetres": round(statistics.median(sizes.values()), 3) if sizes else None,
        "medianAbsError": round(statistics.median(map(abs, errors.values())), 3) if errors else None,
        "errors": {name: round(value, 3) for name, value in errors.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--write", action="store_true", help="write the display data for the vector plans")
    args = parser.parse_args()
    hatches, rows = audit()
    if not hatches:
        raise SystemExit("no official sheets found; run research/fetch_blueprints.py first")
    cues = {
        "hatch": leave_one_out(rows, "hatchPx", "hatches", 2),
        "window": leave_one_out(rows, "windowPx", "windows", 8),
        "gap": leave_one_out(rows, "gapPx", "gaps", 8),
    }
    scales = approximate_scales(rows, cues)
    print(f"{'map':<14}{'status':<13}{'m/px':>8}{'hatch px':>10}{'n':>4}{'window px':>11}{'gap px':>8}"
          f"{'m/px hatch':>12}{'window':>8}{'gap':>8}")
    for r in rows:
        implied = [f"{cues[cue]['referenceMetres'] / r[key]:.4f}" if r[key] else "-"
                   for cue, key in (("hatch", "hatchPx"), ("window", "windowPx"), ("gap", "gapPx"))]
        print(f"{r['map']:<14}{r['status']:<13}{r['metresPerPixel']:>8}{r['hatchPx'] or '-':>10}{r['hatches']:>4}"
              f"{r['windowPx'] or '-':>11}{r['gapPx'] or '-':>8}{implied[0]:>12}{implied[1]:>8}{implied[2]:>8}")
    print(json.dumps(cues, indent=1))
    print("approximate scales:", scales)
    if args.write:
        PLAN_DATA.write_text(plan_data(hatches, scales), encoding="utf-8", newline="\n")
        print(f"wrote {PLAN_DATA.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
