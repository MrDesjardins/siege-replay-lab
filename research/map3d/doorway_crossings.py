"""List candidate walk-throughs of fitted window spans in a local track cache.

Run from the project root with a map slug and optional --cache path. Coordinates
are source sheet pixels. Names are counted locally and never printed. This is a
review aid only. A level crossing does not prove the original state of a wall.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import map3d  # noqa: E402


def crosses(a, b, start, end):
    x, y = start
    dx, dy = end[0] - x, end[1] - y
    side_a = (a[1] - x) * dy - (a[2] - y) * dx
    side_b = (b[1] - x) * dy - (b[2] - y) * dx
    if side_a * side_b >= 0:
        return False
    t = side_a / (side_a - side_b)
    along = ((a[1] + t * (b[1] - a[1]) - x) * dx
             + (a[2] + t * (b[2] - a[2]) - y) * dy)
    return 0 < along < dx * dx + dy * dy


def candidates(geometry, rounds):
    matrix = geometry["registration"]["pixelToWorld"]
    for floor in geometry["floors"]:
        if not floor.get("zBand") or not floor.get("windows"):
            continue
        z = floor["zBase"]
        counts = [Counter() for _ in floor["windows"]]
        for rnd in rounds:
            for name, points in rnd["tracks"].items():
                for a, b in zip(points, points[1:]):
                    if not 0 < b[0] - a[0] <= .32 or max(abs(z - a[3]), abs(z - b[3])) > .22:
                        continue
                    for count, window in zip(counts, floor["windows"]):
                        if crosses(a, b, window["a"], window["b"]):
                            count[name] += 1
        for index, (window, count) in enumerate(zip(floor["windows"], counts)):
            if len(count) >= 2:
                center = [(p + q) / 2 for p, q in zip(window["a"], window["b"])]
                u, v = map3d.world_to_pixel(matrix, *center)
                yield floor["name"], index, round(u, 1), round(v, 1), len(count), sum(count.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("slug", choices=map3d.MAPS)
    parser.add_argument("--cache", type=Path, default=ROOT / "out" / "map3d" / "tracks")
    args = parser.parse_args()
    geometry = json.loads((HERE / f"{args.slug}.json").read_text(encoding="utf-8"))
    if geometry["registration"]["status"] != "fitted":
        parser.error("Requires a fitted plan")
    rounds = []
    for path in sorted(args.cache.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        if (doc.get("slug") or map3d.slug_for_native(doc.get("map"))) == args.slug:
            rounds.extend(doc["rounds"])
    if not rounds:
        parser.error("No cached rounds for the selected map")
    print(f"{len(rounds)} rounds. Floor, window index, sheet x, sheet y, players, crossings")
    for row in candidates(geometry, rounds):
        print(*row)


if __name__ == "__main__":
    main()
