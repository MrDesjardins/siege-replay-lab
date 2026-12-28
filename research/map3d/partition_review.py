"""Find missing static partitions supported by both plans and clear of saved paths.

Run with the cached RainbowReplays pages and per-floor fits from room_labels.py,
official sheets and wall-contact tracks. Writes review candidates to out/ only.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))

import audit_alignment as audit
import map3d
import plan_camera
import room_labels
from rewall_gate import _seg_dist

OUT = ROOT / "out/map3d/partitions"
MIN_LENGTH = 1.4
CLEARANCE = 0.25


def segment_distance(a, b, c, d):
    if audit.segments_properly_cross(a, b, c, d):
        return 0
    return min(_seg_dist(a, c, d), _seg_dist(b, c, d),
               _seg_dist(c, a, b), _seg_dist(d, a, b))


def interpolate(a, b, t):
    return tuple(x + t * (y - x) for x, y in zip(a, b))


def cells(x0, y0, x1, y1, pad=0):
    """One-metre grid cells touching the segment's padded bounding box."""
    for i in range(math.floor(min(x0, x1) - pad), math.floor(max(x0, x1) + pad) + 1):
        for j in range(math.floor(min(y0, y1) - pad), math.floor(max(y0, y1) + pad) + 1):
            yield i, j


def protected_spans(doc, floor):
    # Include the whole opening, even if the previous review only probed its centre.
    for span in doc["registration"].get("passages", {}).get("spans", []):
        if span["floor"] == floor["name"]:
            a, b = span["a"], span["b"]
            yield tuple(interpolate(a, b, s / math.dist(a, b)) for s in span["open"])
    for window in floor.get("windows", []):
        yield window["a"], window["b"]


def wall_ink(r, g, b):
    """A pixel of a printed wall line: bright and unsaturated."""
    return min(r, g, b) >= 176 and max(r, g, b) - min(r, g, b) <= 48


def hazard_ink(r, g, b):
    """A pixel of the yellow in a printed hazard dash."""
    return r >= 115 and g >= 90 and min(r, g) - b >= 48


def fit_stroke(image, segment, transform, soft):
    """Snap a straight reference line to a continuous white or dashed gold stroke."""
    scale, angle, dx, dy = transform
    u, v = scale * math.cos(angle), scale * math.sin(angle)

    def project(x, y):
        return (dx + u*x - v*y, dy + v*x + u*y)

    a, b = project(*segment[:2]), project(*segment[2:])
    vertical = abs(b[1] - a[1]) > abs(b[0] - a[0])
    if vertical:
        a, b = a[::-1], b[::-1]
    if abs(a[1] - b[1]) > 1.5:
        return
    start, end = sorted((round(a[0]), round(b[0])))
    if end - start < max(9, scale * MIN_LENGTH):
        return
    center = round((a[1] + b[1]) / 2)
    width, height = image.size[::-1] if vertical else image.size
    if start < 0 or end >= width or not 4 <= center < height - 4:
        return
    pixels = image.load()

    ink = hazard_ink if soft else wall_ink

    def marked(x, y):
        return ink(*(pixels[y, x] if vertical else pixels[x, y]))

    def score(row):
        return sum(marked(x, row) for x in range(start, end))

    row = max(range(center - 2, center + 3), key=lambda y: (score(y), -abs(y - center)))
    hits = [x for x in range(start, end) if marked(x, row)]
    if len(hits) < (end - start) * (0.28 if soft else 0.85):
        return
    if hits[0] - start > 3 or end - hits[-1] > 4:
        return
    gaps = [q - p - 1 for p, q in zip(hits, hits[1:])]
    if max(gaps) > (5 if soft else 2) or (soft and sum(g > 0 for g in gaps) < 2):
        return
    # Use the official ink extents. Crop to the reference so a neighbouring
    # stroke can never extend the new panel through a printed gap.
    points = [(hits[0], row + .5), (hits[-1] + 1, row + .5)]
    return [p[::-1] if vertical else p for p in points]


def candidates(doc, floor, reference, fit):
    matrix = map3d.floor_matrix(doc, floor)
    image = Image.open(ROOT / "ui/public" / floor["image"].lstrip("/")).convert("RGB")
    reserved = list(protected_spans(doc, floor))
    existing = list(floor["walls"])
    for layer, kind in (("soft", "breakable"), ("walls", "solid")):
        for segment in reference[layer]:
            stroke = fit_stroke(image, segment, fit["v"], layer == "soft")
            if not stroke:
                continue
            a, b = [[round(c, 2) for c in map3d.pixel_to_world(matrix, *p)] for p in stroke]
            if math.dist(a, b) < MIN_LENGTH:
                continue
            midpoint = interpolate(a, b, .5)
            if not audit.point_inside_any(*midpoint, floor.get("footprintParts") or [floor["footprint"]]):
                continue
            if any(_seg_dist(midpoint, w["a"], w["b"]) < .75 for w in existing):
                continue
            if any(segment_distance(a, b, p, q) < CLEARANCE for p, q in reserved):
                continue
            if any(_seg_dist(interpolate(a, b, t), w["a"], w["b"]) < max(.4, w["thickness"])
                   for t in (.18, .35, .5, .65, .82) for w in existing):
                continue
            wall = {"a": a, "b": b, "thickness": .24, "kind": kind}
            existing.append(wall)
            yield {"wall": wall, "sheet": stroke, "floor": floor["name"]}


def scan(doc, matches):
    slug = doc["map"]
    page = room_labels.CACHE / "html" / (room_labels.PAGES[slug] + ".html")
    reference = room_labels.parse_page(page.read_text(encoding="utf8"))
    fit = json.loads((room_labels.CACHE / "fits" / (slug + ".json")).read_text())
    proposals = []
    for source, fitted in zip(reference, fit["floors"], strict=True):
        if source["label"] != fitted["site"]:
            raise ValueError("alternate drawing no longer matches cached fit")
        floor = next(f for f in doc["floors"] if f["name"] == fitted["ours"])
        if floor["sheet"] != fitted["sheet"]:
            raise ValueError("official sheet no longer matches cached fit")
        proposals.extend(candidates(doc, floor, source, fitted))

    # Index candidate spans once, including soft panels. A crossing vetoes
    # the addition even though a soft wall could have been breached.
    grid = defaultdict(list)
    for item in proposals:
        a, b = item["wall"]["a"], item["wall"]["b"]
        for cell in cells(*a, *b, CLEARANCE):
            grid[item["floor"], cell].append(item)

    floors = doc["floors"]
    steps = Counter()
    tracked = Counter()
    for match in matches:
        seen = set()
        for rnd in match["rounds"]:
            for track in rnd["tracks"].values():
                for p, q in zip(track, track[1:]):
                    if not audit.step_ok(*p[:4], *q[:4], floors):
                        continue
                    name = floors[audit.band_index(q[3], floors)]["name"]
                    steps[name] += 1
                    seen.add(name)
                    for cell in cells(p[1], p[2], q[1], q[2]):
                        for item in grid.get((name, cell), ()):
                            w = item["wall"]
                            distance = segment_distance(w["a"], w["b"], p[1:3], q[1:3])
                            if distance < CLEARANCE:
                                item["clearance"] = min(distance, item.get("clearance", CLEARANCE))
        tracked.update(seen)
    for item in proposals:
        item["nearTrack"] = "clearance" in item
        item["floorMatches"] = tracked[item["floor"]]
        item["reviewable"] = not item["nearTrack"] and item["floorMatches"] >= 2
    return {"steps": steps, "matches": len(matches), "rounds": sum(len(m["rounds"]) for m in matches),
            "proposals": proposals}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("maps", nargs="*", metavar="MAP")
    parser.add_argument("--out-dir", type=Path, default=OUT)
    args = parser.parse_args()
    if not args.out_dir.resolve().is_relative_to((ROOT / "out").resolve()):
        parser.error("Write review reports under out/ to keep published plans separate")
    selected = set(args.maps or room_labels.PAGES)
    if unknown := selected.difference(room_labels.PAGES):
        parser.error(f"No alternate plan for {sorted(unknown)}")
    matches = defaultdict(list)
    for path in sorted(plan_camera.CONTACTS.glob("*.json")):
        match = json.loads(path.read_text(encoding="utf8"))
        for slug in {r.get("map") for r in match["rounds"]} & selected:
            rounds = [r for r in match["rounds"] if r.get("map") == slug and r.get("tracks")]
            if rounds:
                matches[slug].append({"rounds": rounds})
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for slug in sorted(matches):
        doc = map3d.load_map(slug)
        if len(matches[slug]) < 2 or doc["registration"]["status"] != "fitted":
            continue
        result = scan(doc, matches[slug])
        (args.out_dir / f"{slug}.json").write_text(json.dumps(result, indent=2), encoding="utf8")
        count = sum(p["reviewable"] for p in result["proposals"])
        print(slug, len(result["proposals"]), "candidates,", count, "for review", flush=True)


if __name__ == "__main__":
    main()
