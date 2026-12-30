"""Validate breakable ("soft") wall extraction against the published geometry.

Metrics per sheet and map:
* gold-ink coverage: share of line-like gold/amber ink (dashes and dot chains)
  inside the footprint that lies within 1.5 px of an emitted breakable wall;
* length sanity: emitted breakable length versus the length implied by the
  candidate ink area and its median stroke width;
* player-track crossings: consecutive native samples crossing breakable walls
  compared with the solid-wall baseline (cached tracks only).

Run after ``build_map3d.py --keep-registration``::

    python research/map3d/validate_softwalls.py
    python research/map3d/validate_softwalls.py --json out/softwalls/report.json
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
for path in (str(HERE), str(ROOT)):
    if path not in sys.path:
        sys.path.insert(0, path)

import map3d  # noqa: E402
from extract import (LEGEND, DOT_MAX_AREA, DOT_MAX_WIDTH, _hatch_blobs,  # noqa: E402
                     _thresholds, extract_sheet, rasterize_walls)
from imaging import Raster, decode_rgb, encode_png  # noqa: E402

BLUEPRINTS = ROOT / "ui" / "public" / "blueprints"
BASELINE = ROOT / "out" / "softwalls" / "baseline_geometry"
GEOMETRY = HERE
TRACKS = ROOT / "out" / "map3d" / "tracks"
OUT = ROOT / "out" / "softwalls"
OVERLAY_FLOOR_NAMES = ("B", "B1", "1F", "2F", "3F")


def overlay_wanted(rows):
    """Kafe 1F/2F/3F plus the three worst after-coverage maps' banded floors."""
    wanted = [("kafe", 1), ("kafe", 2), ("kafe", 3)]
    low = sorted((r for r in rows if r["inkPixels"] > 500 and r["afterCoverage"] is not None
                  and r["map"] != "kafe"), key=lambda r: r["afterCoverage"])[:3]
    for row in low:
        wanted += [(row["map"], f["floor"]) for f in row["floors"] if f["floor"] in OVERLAY_FLOOR_NAMES]
    return wanted


def _line_ink(path: Path):
    """Line-like gold ink in pixel space: dashes, dot chains, thin runs."""
    w, h, R, G, B = decode_rgb(path)
    ras = Raster(w, h)
    white, bright, gold, strong = _thresholds(R, G, B, ras)
    keep = ras.ones ^ (ras.rect_mask(*LEGEND) | (ras.ones ^ ras.rect_mask(4, 4, w - 4, h - 4)))
    bright &= keep
    gold &= keep
    strong &= keep
    hatch, _items = _hatch_blobs(ras, bright, strong)
    color = (bright | gold) & ~ras.dilate(hatch, 3)

    def line_like(comp):
        area = sum(x1 - x0 for _, x0, x1 in comp)
        if area < 4:
            return False
        x0 = min(r[1] for r in comp)
        x1 = max(r[2] for r in comp)
        y0 = min(r[0] for r in comp)
        y1 = max(r[0] for r in comp) + 1
        ww, hh = x1 - x0, y1 - y0
        if area <= DOT_MAX_AREA and ww <= DOT_MAX_WIDTH and hh <= DOT_MAX_WIDTH:
            return True
        return min(ww, hh) <= 6 and max(ww, hh) >= 8 and max(ww, hh) >= 2 * min(ww, hh)

    runs = [r for comp in ras.components(ras.to_bytes(color)) if line_like(comp) for r in comp]
    candidate = ras.to_int(ras.paint(runs))
    # Drop isolated specks: a dash or dot has a neighbour along the line.
    dots = []
    for comp in ras.components(ras.to_bytes(candidate)):
        area = sum(x1 - x0 for _, x0, x1 in comp)
        if area > DOT_MAX_AREA:
            continue
        cx = sum((r[1] + r[2]) / 2 * (r[2] - r[1]) for r in comp) / max(1, area)
        cy = sum((r[0] + 0.5) * (r[2] - r[1]) for r in comp) / max(1, area)
        dots.append((comp, cx, cy))
    grid = {}
    for k, (_comp, cx, cy) in enumerate(dots):
        grid.setdefault((int(cx) // 12, int(cy) // 12), []).append(k)
    linked_runs = []
    for k, (comp, cx, cy) in enumerate(dots):
        gx, gy = int(cx) // 12, int(cy) // 12
        linked = False
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((gx + dx, gy + dy), ()):
                    if j != k and math.hypot(dots[j][1] - cx, dots[j][2] - cy) <= 12:
                        linked = True
                        break
                if linked:
                    break
            if linked:
                break
        if linked:
            linked_runs += comp
    keep_mask = ras.to_int(ras.paint(linked_runs))
    dot_pixels = ras.to_int(ras.paint([r for comp, _, _ in dots for r in comp]))
    elongated = candidate & ~dot_pixels
    comps_all = [comp for comp in ras.components(ras.to_bytes(keep_mask | elongated))
                 if sum(x1 - x0 for _, x0, x1 in comp) >= 4]
    widths = []
    for comp in comps_all:
        x0 = min(r[1] for r in comp)
        x1 = max(r[2] for r in comp)
        y0 = min(r[0] for r in comp)
        y1 = max(r[0] for r in comp) + 1
        widths.append(max(1, min(x1 - x0, y1 - y0)))
    thick = sorted(widths)[len(widths) // 2] if widths else 2
    return w, h, ras, (keep_mask | elongated), max(1, min(thick, 4))


def _pixel_walls(floor, M, m_per_px, kind):
    """Floor walls of one kind as a pixel-space Sheet for rasterization."""
    from extract import Sheet
    sheet = Sheet(w=0, h=0)
    sheet.segments = []
    for wall in floor["walls"]:
        if wall["kind"] != kind:
            continue
        a = map3d.world_to_pixel(M, *wall["a"])
        b = map3d.world_to_pixel(M, *wall["b"])
        th = max(1, int(round(wall["thickness"] / m_per_px)))
        if abs(a[1] - b[1]) <= max(th, 3):
            y = (a[1] + b[1]) / 2
            sheet.walls.append((int(round(min(a[0], b[0]))), int(round(y - th / 2)),
                                int(round(max(a[0], b[0]))), int(round(y + th / 2)), kind))
        elif abs(a[0] - b[0]) <= max(th, 3):
            x = (a[0] + b[0]) / 2
            sheet.walls.append((int(round(x - th / 2)), int(round(min(a[1], b[1]))),
                                int(round(x + th / 2)), int(round(max(a[1], b[1]))), kind))
        else:
            sheet.segments.append((a[0], a[1], b[0], b[1], th, kind))
    return sheet


def coverage(w, h, ras, foot, cand, floor, M, m_per_px):
    sheet = _pixel_walls(floor, M, m_per_px, "breakable")
    raster = ras.to_int(rasterize_walls(w, h, sheet, ("breakable",)))
    near = ras.dilate(raster, 1)
    ink = cand & foot
    total = bin(ink).count("1")
    hit = bin(ink & near).count("1")
    return total, hit, raster


def breakable_length(floor, m_per_px):
    total = 0.0
    for wall in floor["walls"]:
        if wall["kind"] != "breakable":
            continue
        total += math.dist(wall["a"], wall["b"])
    return total


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def artifact_transform(geometry, floor=None):
    """Project each artifact with its own registration.

    A baseline can be an older, unregistered drawing at its own scale; projecting
    its walls with the new fit's transform lands them in the wrong pixels.
    """
    registration = geometry["registration"]
    return (map3d.floor_matrix(geometry, floor),
            (floor or {}).get("metersPerPixel") or registration.get("metersPerPixel", 1.0))


def track_segments(slug):
    """Consecutive samples from cached tracks, split by floor z band."""
    geometry = load_json(GEOMETRY / f"{slug}.json")
    bands = [(f["name"], f["zBand"]) for f in geometry["floors"] if f.get("zBand")]
    if not bands:
        return None
    out = []
    for path in sorted(TRACKS.glob("*.json")):
        doc = load_json(path)
        if (doc.get("slug") or map3d.slug_for_native(doc.get("map"))) != slug:
            continue
        for rnd in doc["rounds"]:
            for name, track in rnd.get("tracks", {}).items():
                track.sort()
                for (t0, x0, y0, z0), (t1, x1, y1, z1) in zip(track, track[1:]):
                    if t1 - t0 > 0.3 or math.hypot(x1 - x0, y1 - y0) > 1.5:
                        continue
                    if math.hypot(x1 - x0, y1 - y0) < 0.05:
                        continue
                    z = (z0 + z1) / 2
                    floor = next((n for n, band in bands if band[0] <= z < band[1]), None)
                    if floor is not None:
                        out.append((floor, x0, y0, x1, y1))
    return out


def crossings_for(geometry, segs):
    by_floor = {}
    for seg in segs:
        by_floor.setdefault(seg[0], []).append(seg)
    total = brk_c = sol_c = 0
    for floor_name, group in by_floor.items():
        floor = next(f for f in geometry["floors"] if f["name"] == floor_name)
        M, m_per_px = artifact_transform(geometry, floor)
        corners = floor.get("imageCorners") or []
        if not corners:
            continue
        us = [map3d.world_to_pixel(M, *c) for c in corners]
        w = int(round(max(p[0] for p in us)))
        h = int(round(max(p[1] for p in us)))
        brk_sheet = _pixel_walls(floor, M, m_per_px, "breakable")
        sol_sheet = _pixel_walls(floor, M, m_per_px, "solid")
        brk = rasterize_walls(w, h, brk_sheet, ("breakable",))
        sol = rasterize_walls(w, h, sol_sheet, ("solid",))
        for _floor, x0, y0, x1, y1 in group:
            u0, v0 = map3d.world_to_pixel(M, x0, y0)
            u1, v1 = map3d.world_to_pixel(M, x1, y1)
            n = int(max(abs(u1 - u0), abs(v1 - v0))) + 1
            crossed_b = crossed_s = False
            for k in range(n + 1):
                t = k / n
                u, v = u0 + (u1 - u0) * t, v0 + (v1 - v0) * t
                iu, iv = int(u), int(v)
                if 0 <= iu < w and 0 <= iv < h:
                    if brk[iv * w + iu]:
                        crossed_b = True
                    if sol[iv * w + iu]:
                        crossed_s = True
            total += 1
            brk_c += crossed_b
            sol_c += crossed_s
    return total, brk_c, sol_c


def overlay(out_path, image_path, w, h, ras, foot, cand, before, after):
    _w, _h, R, G, B = decode_rgb(image_path)
    img = bytearray(w * h * 3)
    img[0::3] = bytes(v // 3 for v in R)
    img[1::3] = bytes(v // 3 for v in G)
    img[2::3] = bytes(v // 3 for v in B)
    foot_b = ras.to_bytes(foot)
    cand_b = ras.to_bytes(cand)
    for i, (f, c) in enumerate(zip(foot_b, cand_b)):
        if f:
            img[3 * i + 2] = min(255, img[3 * i + 2] + 40)
        if c:
            img[3 * i] = min(255, img[3 * i] + 120)
    for mask, col in ((before, (60, 120, 255)), (after, (40, 255, 60))):
        for i, v in enumerate(ras.to_bytes(mask)):
            if v:
                img[3 * i:3 * i + 3] = bytes(col)
    encode_png(out_path, w, h, img)


def main(argv=None) -> int:
    global BASELINE, GEOMETRY, TRACKS, OUT
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--baseline", type=Path, default=BASELINE)
    ap.add_argument("--geometry", type=Path, default=GEOMETRY)
    ap.add_argument("--tracks", type=Path, default=TRACKS)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--json", type=Path, default=None)
    ap.add_argument("--maps", nargs="*", default=None, help="only these map slugs")
    args = ap.parse_args(argv)
    args.out.mkdir(parents=True, exist_ok=True)

    BASELINE, GEOMETRY, TRACKS, OUT = args.baseline, args.geometry, args.tracks, args.out
    rows = []
    overlays = []
    for slug in (args.maps or list(map3d.MAPS)):
        new = load_json(GEOMETRY / f"{slug}.json")
        old = load_json(BASELINE / f"{slug}.json")
        tot_ink = tot_before = tot_after = 0
        old_len = new_len = ink_area = skeleton_m = 0.0
        per_floor = []
        for floor, old_floor in zip(new["floors"], old["floors"]):
            path = BLUEPRINTS / f"{slug}-{floor['sheet']}.jpg"
            if not path.is_file():
                continue
            M, mpp = artifact_transform(new, floor)
            old_M, old_mpp = artifact_transform(old, old_floor)
            w, h, ras, cand, thick = _line_ink(path)
            sheet = extract_sheet(path, m_per_px=mpp)
            foot = ras.to_int(sheet.footprint)
            total, hit_before, _ = coverage(w, h, ras, foot, cand, old_floor, old_M, old_mpp)
            _total, hit_after, after_mask = coverage(w, h, ras, foot, cand, floor, M, mpp)
            before_mask = ras.to_int(rasterize_walls(
                w, h, _pixel_walls(old_floor, old_M, old_mpp, "breakable"), ("breakable",)))
            tot_ink += total
            tot_before += hit_before
            tot_after += hit_after
            old_len += breakable_length(old_floor, old_mpp)
            new_len += breakable_length(floor, mpp)
            ink_area += total
            skeleton_m += total / max(1, thick) * mpp
            per_floor.append({
                "floor": floor["name"],
                "inkPixels": total,
                "before": round(hit_before / total, 4) if total else None,
                "after": round(hit_after / total, 4) if total else None,
                "breakableMeters": round(breakable_length(floor, mpp), 2),
                "oldBreakableMeters": round(breakable_length(old_floor, old_mpp), 2),
            })
            overlays.append((slug, floor["sheet"], floor["name"], total,
                             hit_after / total if total else 0.0,
                             path, w, h, ras, foot, cand, before_mask, after_mask))
        crossing = None
        segs = track_segments(slug)
        if segs:
            n, b, s = crossings_for(new, segs)
            crossing = {"segments": n, "breakable": b, "solid": s}
        rows.append({
            "map": slug,
            "inkPixels": tot_ink,
            "beforeCoverage": round(tot_before / tot_ink, 4) if tot_ink else None,
            "afterCoverage": round(tot_after / tot_ink, 4) if tot_ink else None,
            "skeletonMeters": round(skeleton_m, 1),
            "newBreakableMeters": round(new_len, 1),
            "oldBreakableMeters": round(old_len, 1),
            "lengthRatio": round(new_len / skeleton_m, 2) if skeleton_m else None,
            "crossing": crossing,
            "floors": per_floor,
        })

    print(f"{'map':14s} {'ink':>7s} {'before':>7s} {'after':>7s} {'old_m':>7s} {'new_m':>7s} {'skel_m':>7s} {'ratio':>6s} crossings")
    for r in rows:
        print(f"{r['map']:14s} {r['inkPixels']:7d} "
              f"{r['beforeCoverage']!s:>7s} {r['afterCoverage']!s:>7s} "
              f"{r['oldBreakableMeters']:7.1f} {r['newBreakableMeters']:7.1f} "
              f"{r['skeletonMeters']:7.1f} {r['lengthRatio']!s:>6s} "
              f"{r['crossing']}")
    if args.json:
        args.json.write_text(json.dumps({"maps": rows}, indent=1), encoding="utf-8")

    # Overlays: Kafe 1F/2F/3F plus the three worst after-coverage maps with ink.
    wanted = overlay_wanted(rows)
    seen = set()
    for slug, sheet, name, total, cov, path, w, h, ras, foot, cand, before, after in overlays:
        key = (slug, sheet)
        match = any((s == slug and (n == name or n == sheet)) for s, n in wanted)
        if not match or key in seen or total < 50:
            continue
        seen.add(key)
        out = args.out / f"softwall_{slug}-{sheet}.png"
        overlay(out, path, w, h, ras, foot, cand, before, after)
        print(f"overlay {out} ({name}, after coverage {cov:.1%})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
