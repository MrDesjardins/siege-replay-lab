#!/usr/bin/env python3
"""Draw the app icon (matching ui/public/favicon.svg) and save a multi-size .ico.

Pillow cannot rasterise SVG, so the same simple shapes are drawn directly:
a rounded dark square, a cyan crosshair ring and a small amber centre dot.
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

_SUPERSAMPLE = 4
_BASE = 256
_SIZES = (16, 24, 32, 48, 64, 128, 256)
_BACKGROUND = (16, 25, 35, 255)
_ACCENT = (76, 201, 240, 255)
_CENTRE = (251, 191, 36, 255)


def draw_icon(size: int = _BASE) -> Image.Image:
    scale = size / 64.0 * _SUPERSAMPLE
    canvas = int(size * _SUPERSAMPLE)
    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    radius = int(14 * scale)
    draw.rounded_rectangle((0, 0, canvas - 1, canvas - 1), radius=radius, fill=_BACKGROUND)

    cx = cy = canvas / 2.0
    ring = 15 * scale
    stroke = max(1, int(round(4 * scale)))
    draw.ellipse(
        (cx - ring, cy - ring, cx + ring, cy + ring),
        outline=_ACCENT,
        width=stroke,
    )
    for dx, dy in ((0, -22), (0, 22), (-22, 0), (22, 0)):
        if dx == 0:
            draw.line(
                (cx, cy + (10 if dy > 0 else -22) * scale, cx, cy + (22 if dy > 0 else -10) * scale),
                fill=_ACCENT,
                width=stroke,
            )
        else:
            draw.line(
                (cx + (10 if dx > 0 else -22) * scale, cy, cx + (22 if dx > 0 else -10) * scale, cy),
                fill=_ACCENT,
                width=stroke,
            )
    dot = 3 * scale
    draw.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=_CENTRE)

    return image.resize((size, size), Image.LANCZOS)


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        print("usage: python scripts/make_icon.py <output.ico>", file=sys.stderr)
        return 2
    target = Path(args[0])
    target.parent.mkdir(parents=True, exist_ok=True)
    icon = draw_icon(_BASE)
    icon.save(target, format="ICO", sizes=[(size, size) for size in _SIZES])
    print(target)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
