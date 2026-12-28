"""Saved-track crossings of the *displayed* solid walls, before and after a change.

Both inputs are ``out/plans/geometry.json`` files written by
``ui/scripts/export-plan-geometry.mjs`` (sheet pixels per map floor). Keep a copy
of the first one before changing the plan, then run from the repo root:

    python research/map3d/wall_crossings.py before.json out/plans/geometry.json

The number is ``passages.crossing_rate``: saved same-floor steps that cross a
solid wall centreline, per 1,000 steps. Only fitted maps are listed, because an
unfitted map's tracks cannot be laid on its plan.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import passages  # noqa: E402
import plan_camera  # noqa: E402
import wall_additions  # noqa: E402

RISE_LIMIT = 0.1


def world_point(corners, x, y):
    """Sheet pixel (1600 x 900) to world metres, the inverse of ``pixel_frame``."""
    (tx, ty), (rx, ry), _, (bx, by) = corners
    u, v = x / 1600, y / 900
    return [tx + u * (rx - tx) + v * (bx - tx), ty + u * (ry - ty) + v * (by - ty)]


def displayed_doc(doc, rows):
    """``doc`` with each floor's walls replaced by the solid spans in ``rows``."""
    spans = {(row["floor"], row["sheet"]): row["solid"] for row in rows}
    floors = []
    for floor in doc["floors"]:
        corners = floor.get("imageCorners")
        walls = [{"a": world_point(corners, x1, y1), "b": world_point(corners, x2, y2), "kind": "solid"}
                 for x1, y1, x2, y2 in spans.get((floor["name"], floor.get("sheet")), [])] if corners else []
        floors.append({**floor, "walls": walls})
    return {**doc, "floors": floors}


def compare(before, after):
    """``(map, rounds, rate before, rate after)`` for every fitted map with tracks."""
    out = []
    saved = wall_additions.saved_matches(plan_camera.CONTACTS, HERE / "tracks")
    for slug in sorted({row["map"] for row in after if row["status"] == "fitted"}):
        matches = saved.get(slug)
        if not matches:
            continue
        doc = json.loads((HERE / f"{slug}.json").read_text(encoding="utf-8"))
        rates = [passages.crossing_rate(displayed_doc(doc, [r for r in rows if r["map"] == slug]), matches)
                 for rows in (before, after)]
        out.append((slug, sum(len(match["rounds"]) for match in matches), *rates))
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    args = parser.parse_args(argv)
    table = compare(*(json.loads(path.read_text(encoding="utf-8")) for path in (args.before, args.after)))
    if not table:
        raise SystemExit("no saved tracks under out/map3d/contacts or research/map3d/tracks")
    print(f"{'map':12} {'rounds':>6} {'before':>7} {'after':>7} {'change':>7}")
    worst = 0.0
    for slug, rounds, old, new in table:
        worst = max(worst, new - old)
        print(f"{slug:12} {rounds:6} {old:7.2f} {new:7.2f} {new - old:+7.2f}")
    print(f"largest rise {worst:+.2f} (limit {RISE_LIMIT:+.2f})")
    return 0 if worst <= RISE_LIMIT + 1e-9 else 1


if __name__ == "__main__":
    raise SystemExit(main())
