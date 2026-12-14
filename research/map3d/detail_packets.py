"""Make ignored, local review packets for the tasks in docs/research/map-detail.

Uses published geometry only. No replay cache, refit, renderer or network.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import map3d  # noqa: E402

CARDS = ROOT / "docs/research/map-detail"
SHEETS = ROOT / "ui/public/blueprints"
OUT = ROOT / "out/map-detail"
SIZE = (1600, 900)
SCALE = 4
COLORS = {"solid": "#35ecff", "breakable": "#ffb219", "window": "#f881ff", "hatch": "#ff6259"}
STAIR_RAMP = ((59, 107, 255), (119, 214, 120), (255, 84, 59))


def tasks(slug):
    """Read only task rows. Fail on missing, duplicate or misnumbered floors."""
    expected = {f"{n}{letter}": (n, name) for n, name in map3d.MAPS[slug]["sheets"] for letter in "AB"}
    rows = {}
    card = (CARDS / f"{slug}.md").read_text(encoding="utf-8")
    section = card.partition("\n## Inspection areas\n")[2].partition("\n## ")[0]
    for line in section.splitlines():
        if not re.match(r"^\|\s*\d", line):
            continue
        key, floor, coords, action = (part.strip() for part in line.strip("|").split("|"))
        if key in rows or key not in expected or floor != expected[key][1] or not action:
            raise ValueError(f"Invalid task in {slug}: {line}")
        x, y, w, h = map(int, coords.split(","))
        if not (0 <= x < x+w <= SIZE[0] and 0 <= y < y+h <= SIZE[1]):
            raise ValueError(f"Bad crop in {slug}/{key}")
        rows[key] = dict(sheet=expected[key][0], floor=floor, box=[x, y, w, h], action=action)
    if rows.keys() != expected.keys():
        raise ValueError(f"Missing tasks in {slug}: {expected.keys() - rows.keys()}")
    return rows


def crosses(a, b, box):
    """Clip the centerline against a closed rectangle, including point contacts."""
    x, y, w, h = box
    start, end = 0.0, 1.0
    for p, q, lo, hi in zip(a, b, (x, y), (x+w, y+h)):
        if p == q:
            if p < lo or p > hi:
                return False
        else:
            u, v = sorted(((lo-p)/(q-p), (hi-p)/(q-p)))
            start, end = max(start, u), min(end, v)
            if start > end:
                return False
    return True


def stair_color(z, zmin, zmax):
    """Blue at the low end, green mid, red at the top of one flight."""
    t = 0.5 if zmax <= zmin else min(1.0, max(0.0, (z - zmin) / (zmax - zmin)))
    if t < 0.5:
        a, b, u = STAIR_RAMP[0], STAIR_RAMP[1], t * 2
    else:
        a, b, u = STAIR_RAMP[1], STAIR_RAMP[2], (t - 0.5) * 2
    return "#%02x%02x%02x" % tuple(round(lo + (hi - lo) * u) for lo, hi in zip(a, b))


def geometry(model, floor, box):
    matrix = map3d.invert(model["registration"]["pixelToWorld"])

    def pixel(x, y):
        return map3d.pixel_to_world(matrix, x, y)

    spans, hatches, flights = {}, {}, {}
    for field, prefix in (("walls", "W"), ("windows", "V")):
        for i, entry in enumerate(floor.get(field, [])):
            a, b = pixel(*entry["a"]), pixel(*entry["b"])
            if crosses(a, b, box):
                spans[f"{prefix}{i}"] = dict(kind=entry.get("kind", "window"), a=a, b=b,
                                            thicknessM=entry["thickness"])
    for i, hatch in enumerate(floor["hatches"]):
        cx, cy = hatch["center"]
        w, h = hatch["size"]
        corners = [pixel(cx+u*w/2, cy+v*h/2) for u, v in [(-1,-1), (1,-1), (1,1), (-1,1)]]
        if crosses(pixel(cx, cy), pixel(cx, cy), box) or any(
                crosses(a, b, box) for a, b in zip(corners, corners[1:]+corners[:1])):
            hatches[f"H{i}"] = corners
    x, y, w, h = box
    for i, flight in enumerate(model.get("stairs", {}).get("flights", [])):
        if floor["name"] not in flight["floors"]:
            continue
        cells = []
        for wx, wy, z in flight["cells"]:
            u, v = pixel(wx, wy)
            if x <= u < x+w and y <= v < y+h:
                cells.append([u, v, z])
        if cells:
            flights[f"F{i}"] = dict(levels=flight["floors"], climbs=flight["evidence"]["climbs"],
                                    zRange=[min(c[2] for c in cells), max(c[2] for c in cells)],
                                    cellsPxZ=cells)
    return dict(spans=spans, hatches=hatches, flights=flights)


def draw_packet(directory, source, packet):
    from PIL import Image, ImageDraw

    directory.mkdir(parents=True, exist_ok=True)
    x, y, w, h = packet["box"]
    clean = source.crop((x, y, x+w, y+h)).resize((w*SCALE, h*SCALE), Image.Resampling.NEAREST)
    clean.save(directory / "clean.png")
    draw = ImageDraw.Draw(clean)

    def point(u, v):
        return round((u-x)*SCALE), round((v-y)*SCALE)

    for flight in packet["flights"].values():
        zmin, zmax = flight["zRange"]
        for u, v, z in flight["cellsPxZ"]:
            px, py = point(u, v)
            draw.ellipse((px-SCALE, py-SCALE, px+SCALE, py+SCALE), fill=stair_color(z, zmin, zmax))
    for corners in packet["hatches"].values():
        draw.polygon([point(*c) for c in corners], outline=COLORS["hatch"], width=3)
    for span in packet["spans"].values():
        draw.line([point(*span["a"]), point(*span["b"])], fill=COLORS[span["kind"]], width=3)
    if packet["flights"]:
        width, height = 14, 56
        x0, y0 = clean.size[0] - width - 10, clean.size[1] - height - 10
        for i in range(height):
            color = stair_color(1 - i / (height - 1), 0, 1)
            draw.line([(x0, y0 + i), (x0 + width, y0 + i)], fill=color)
        draw.rectangle((x0, y0, x0 + width, y0 + height), outline="#ffffff")
    clean.save(directory / "overlay.png")
    (directory / "packet.json").write_text(json.dumps(packet, indent=2, allow_nan=False)+"\n", encoding="utf8")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def prepare(slug, only=None):
    from PIL import Image

    rows = tasks(slug)
    if only and only not in rows:
        raise ValueError(f"Unknown task {slug}/{only}. Choose from {', '.join(rows)}")
    model = map3d.load_map(slug)
    if not model or model["map"] != slug:
        raise ValueError(f"No matching geometry for {slug}")
    floors = {f["sheet"]: f for f in model["floors"]}
    stairs = HERE / "stairs" / f"{slug}.json"
    hashes = dict(geometry=digest(HERE / f"{slug}.json"), stairs=digest(stairs) if stairs.exists() else None)
    for key, task in rows.items():
        if only and only != key:
            continue
        floor = floors[task["sheet"]]
        path = SHEETS / f"{slug}-{task['sheet']}.jpg"
        if floor["image"] != f"/blueprints/{path.name}" or floor["name"] != task["floor"]:
            raise ValueError(f"Sheet mismatch: {slug}/{key}")
        with Image.open(path) as sheet:
            if sheet.size != SIZE:
                raise ValueError(f"Expected {SIZE} for {path}")
            packet = dict(map=slug, task=key, image=path.name, registration=model["registration"]["status"],
                          sha256=dict(**hashes, image=digest(path)), scale=SCALE, **task,
                          **geometry(model, floor, task["box"]))
            draw_packet(OUT / slug / key, sheet.convert("RGB"), packet)
        print(f"{slug}/{key}: {len(packet['spans'])} spans, {len(packet['hatches'])} hatches, "
              f"{len(packet['flights'])} fragments")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("map", choices=sorted(map3d.MAPS) + ["all"])
    parser.add_argument("--task", help="One sheet number and task letter, e.g. 2A")
    args = parser.parse_args()
    if args.map == "all" and args.task:
        parser.error("Choose a single map with --task")
    try:
        for name in sorted(map3d.MAPS) if args.map == "all" else [args.map]:
            prepare(name, args.task)
    except (OSError, ValueError, ImportError) as error:
        parser.error(str(error))
