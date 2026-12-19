"""Solid-wall recall: how much of a sheet's white wall ink the published geometry covers.

The existing soft-wall report (``validate_softwalls.py``) only measures gold
(breakable) ink. This script measures the white lines that the official sheets
use for walls, so a missed interior wall shows up as a number per map and floor.

Ink mask (independent of ``extract.py``'s fixed >= 205 cut-off):
  * a pixel is "light line" ink when its darkest channel is at least ``FLOOR``,
    its chroma (max - min channel) is at most ``CHROMA``, and it is at least
    ``CONTRAST`` brighter than the median of its 7x7 neighbourhood, so thin
    anti-aliased lines over dark floor art count while flat pale areas do not;
  * broad white areas (a 5x5 opening survives) are removed, as in the extractor;
  * only ink inside the published footprint (dilated by ``FOOT_PAD`` px) counts;
  * only line-shaped pieces count: a connected piece must be at least
  ``MIN_LEN`` px long and at most ``MAX_WIDTH`` px wide to reduce contributions
    from furniture edges, lettering and glints.

Thick white strokes (most exterior walls on fine sheets) are removed with the
broad areas, so the score is about thin interior lines, which is where the
extractor fails; it is not an all-wall score.

Recall is the share of that ink within ``TOL`` px of an emitted wall (solid or
breakable), rasterised from the published world coordinates with each floor's
own ``pixelToWorld``. Pale furniture and lettering can still contribute
to the score, and the filter can miss actual walls.

Usage::

    python research/map3d/wall_recall.py                    # all maps, published geometry
    python research/map3d/wall_recall.py kafe --geometry path/to/kafe.json --png out/recall
    python research/map3d/wall_recall.py --json out/map3d/wall-recall.json

Needs Pillow only. Read-only: it never writes geometry.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import map3d  # noqa: E402

BLUEPRINTS = ROOT / "ui" / "public"
FLOOR, CHROMA, CONTRAST = 150, 70, 40
BLOB, FOOT_PAD, TOL = 5, 6, 2
MIN_LEN, MAX_WIDTH = 13, 3


def line_ink(image: Image.Image) -> Image.Image:
    r, g, b = image.split()
    lo = ImageChops.darker(ImageChops.darker(r, g), b)
    hi = ImageChops.lighter(ImageChops.lighter(r, g), b)
    chroma = ImageChops.subtract(hi, lo)
    background = lo.filter(ImageFilter.MedianFilter(7))
    contrast = ImageChops.subtract(lo, background)
    mask = ImageChops.multiply(
        ImageChops.multiply(lo.point(lambda v: 255 if v >= FLOOR else 0),
                            chroma.point(lambda v: 255 if v <= CHROMA else 0)),
        contrast.point(lambda v: 255 if v >= CONTRAST else 0))
    # Thin lines vanish under a BLOB x BLOB opening; broad white areas survive it.
    broad = mask.filter(ImageFilter.MinFilter(BLOB)).filter(ImageFilter.MaxFilter(BLOB + 4))
    return ImageChops.subtract(mask, broad)


def footprint_mask(size, floor, matrix) -> Image.Image | None:
    parts = floor.get("footprintParts") or ([floor["footprint"]] if floor.get("footprint") else [])
    if not parts:
        return None
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    for part in parts:
        pts = [map3d.world_to_pixel(matrix, *p) for p in part]
        if len(pts) >= 3:
            draw.polygon(pts, fill=255)
    return mask.filter(ImageFilter.MaxFilter(2 * FOOT_PAD + 1))


def wall_mask(size, floor, matrix, m_per_px: float) -> Image.Image:
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    for wall in floor.get("walls") or []:
        a = map3d.world_to_pixel(matrix, *wall["a"])
        b = map3d.world_to_pixel(matrix, *wall["b"])
        width = max(1, round((wall.get("thickness") or 0.3) / max(m_per_px, 1e-6)))
        draw.line([a, b], fill=255, width=width)
    return mask.filter(ImageFilter.MaxFilter(2 * TOL + 1))


def line_pieces(mask: Image.Image) -> Image.Image:
    """Keep connected pieces that are long and thin (see MIN_LEN, MAX_WIDTH)."""
    from imaging import Raster, comp_bbox
    w, h = mask.size
    ras = Raster(w, h)
    data = mask.point(lambda v: 1 if v >= 128 else 0).tobytes()
    keep = []
    for comp in ras.components(data):
        x0, y0, x1, y1 = comp_bbox(comp)
        if max(x1 - x0, y1 - y0) >= MIN_LEN and min(x1 - x0, y1 - y0) <= MAX_WIDTH:
            keep += comp
    out = Image.frombytes("L", (w, h), ras.paint(keep))
    return out.point(lambda v: 255 if v else 0)


def count(mask: Image.Image) -> int:
    return mask.histogram()[255] if mask.mode == "L" else 0


def binary(mask: Image.Image) -> Image.Image:
    return mask.point(lambda v: 255 if v >= 128 else 0)


def measure(slug: str, doc: dict, png_dir: Path | None = None) -> list[dict]:
    rows = []
    for floor in doc.get("floors") or []:
        image_path = BLUEPRINTS / str(floor.get("image", "")).lstrip("/")
        if floor.get("name") == "Roof" or not image_path.is_file():
            continue
        image = Image.open(image_path).convert("RGB")
        matrix = map3d.floor_matrix(doc, floor)
        m_per_px = floor.get("metersPerPixel") or doc.get("registration", {}).get("metersPerPixel") or map3d.DEFAULT_M_PER_PX
        foot = footprint_mask(image.size, floor, matrix)
        if foot is None:
            continue
        ink = line_pieces(binary(ImageChops.multiply(line_ink(image), foot)))
        walls = binary(wall_mask(image.size, floor, matrix, m_per_px))
        covered = binary(ImageChops.multiply(ink, walls))
        total, hit = count(ink), count(covered)
        rows.append({"map": slug, "floor": floor.get("name"), "ink": total, "covered": hit,
                     "recall": round(hit / total, 3) if total else None})
        if png_dir is not None:
            png_dir.mkdir(parents=True, exist_ok=True)
            over = image.copy()
            missed = ImageChops.subtract(ink, covered)
            over.paste((0, 255, 0), mask=covered)
            over.paste((255, 0, 255), mask=missed)
            over.save(png_dir / f"recall_{slug}_{floor.get('name')}.png")
    return rows


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("maps", nargs="*")
    parser.add_argument("--geometry", type=Path, help="geometry JSON to measure instead of the published one (one map)")
    parser.add_argument("--json", type=Path)
    parser.add_argument("--png", type=Path, help="write overlays (green = covered ink, magenta = missed ink)")
    args = parser.parse_args(argv)
    slugs = args.maps or sorted(map3d.MAPS)
    if args.geometry and len(slugs) != 1:
        parser.error("--geometry needs exactly one map")
    rows = []
    for slug in slugs:
        if args.geometry:
            doc = json.loads(args.geometry.read_text(encoding="utf-8"))
        else:
            doc = map3d.load_map(slug)
        if not doc:
            continue
        rows.extend(measure(slug, doc, args.png))
    for row in rows:
        recall = "  n/a" if row["recall"] is None else f"{100 * row['recall']:5.1f}%"
        print(f"{row['map']:<14} {row['floor']:<5} recall {recall}  ink {row['ink']:>6} px")
    if rows:
        total = sum(r["ink"] for r in rows)
        hit = sum(r["covered"] for r in rows)
        print(f"overall recall {100 * hit / max(1, total):.1f}% over {len(rows)} floors")
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
