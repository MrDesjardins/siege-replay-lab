"""Score every displayed floor plan against the second drawing and its own sheet.

Reads ``out/plans/geometry.json`` (ui/scripts/export-plan-geometry.mjs) and the
cached RainbowReplays pages and per-floor fits from room_labels.py. Reports, per
floor, in metres of wall at the second source's scale:

* ``missing``  second-source walls with no displayed wall or window within TOL
* ``extra``    displayed walls with no second-source line within TOL
* ``outside``  displayed walls outside the second source's building outline
* ``amberUnsupported``  breakable walls with no second-source ``soft`` line within TOL
* ``openDoors``, ``windows``, ``unknownOpenings``  displayed doorways, windows and
  openings whose type the sheet does not say (every floor's own data)
* ``exteriorMarked``  second-source exterior openings with a displayed door, window
  or opening within TOL, by kind
* ``doors``    the same marks as shown, left as a plain gap, or blocked by a wall
* ``missingCut``  the part of ``missing`` inside a marked doorway or opening

Caveats. The second drawing is a reference, not ground truth: it states no game
build, simplifies some rooms and omits real structures (Lair's outdoor tunnels are
printed on the official sheet, so a high ``outside`` there is not an error). Its
``barricade`` marks are only exterior barricadable openings, door or window, so it
cannot check interior doorway types. Its ``soft`` lines omit some printed hazard
dashes. Hereford and Close Quarter have no second drawing and are not scored. The
official sheet is the primary evidence, and nothing here was checked in game.
Use the numbers to rank floors for review and to compare before with after.
Nothing is published.

    node --experimental-strip-types ui/scripts/export-plan-geometry.mjs
    python research/map3d/plan_scoreboard.py --json out/plans/score.json --overlays out/plans/overlay
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import room_labels

ROOT = Path(__file__).resolve().parents[2]
TOL = .45  # metres between matching lines
STEP = .1


def reference(slug: str) -> list[dict]:
    """The second drawing's floors in our sheet pixels."""
    page = room_labels.CACHE / "html" / (room_labels.PAGES[slug] + ".html")
    floors = room_labels.parse_page(page.read_text(encoding="utf8"))
    fit = json.loads((room_labels.CACHE / "fits" / f"{slug}.json").read_text(encoding="utf8"))
    out = []
    for floor, fitted in zip(floors, fit["floors"], strict=True):
        if not fitted.get("ours"):
            continue
        scale, angle, tx, ty = fitted["v"]
        u, v = scale * math.cos(angle), scale * math.sin(angle)
        dx, dy = floor["shift"]
        px = lambda x, y: (tx + u * x - v * y, ty + v * x + u * y)
        move = lambda s: (*px(s[0], s[1]), *px(s[2], s[3]))
        shifted = lambda s: move((s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy))
        out.append({
            "site": fitted["site"], "sheet": fitted["sheet"], "scale": scale,
            "walls": [move(s) for s in floor["walls"]], "soft": [move(s) for s in floor["soft"]],
            "windows": [move(s) for s in floor["windows"]],
            "doors": [shifted(s) for d in floor["paths"].get("barricade", []) for s in room_labels.segments(d)],
            "outline": [[px(x + dx, y + dy) for x, y in ring]
                        for d in floor["paths"].get("area", []) for ring in room_labels.path_points(d)],
        })
    return out


def inside(rings, x, y) -> bool:
    hit = False
    for ring in rings:
        for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
            if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                hit = not hit
    return hit


def points(spans, step):
    for ax, ay, bx, by in spans:
        n = max(1, math.ceil(math.hypot(bx - ax, by - ay) / step))
        for i in range(n):
            t = (i + .5) / n
            yield ax + (bx - ax) * t, ay + (by - ay) * t


def distance(spans, x, y) -> float:
    best = math.inf
    for ax, ay, bx, by in spans:
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / length)) if length else 0
        best = min(best, math.hypot(x - ax - t * dx, y - ay - t * dy))
    return best


def score(ours: dict, ref: dict) -> dict:
    scale, step = ref["scale"], STEP * ref["scale"]
    tol = TOL * scale
    drawn = ours["solid"] + ours["breakable"]
    lines = ref["walls"] + ref["soft"] + ref["windows"]
    metres = lambda hits: round(sum(hits) * STEP, 1)
    far = lambda spans, others: metres(distance(others, x, y) > tol for x, y in points(spans, step))
    openings = ours.get("openings", [])
    kinds = {kind: [o["span"] for o in openings if o["kind"] == kind] for kind in ("door", "opening")}
    doorways = ours["doors"] + kinds["door"]
    cut = doorways + kinds["opening"]
    doors = {"shown": 0, "gap": 0, "blocked": 0}
    marked = {"door": 0, "window": 0, "opening": 0}
    for ax, ay, bx, by in ref["doors"]:
        x, y = (ax + bx) / 2, (ay + by) / 2
        hit = next((kind for kind, spans in (("door", doorways), ("window", ours["windows"]), ("opening", kinds["opening"]))
                    if distance(spans, x, y) <= tol), None)
        if hit:
            marked[hit] += 1
            doors["shown"] += 1
        elif distance(drawn, x, y) <= .25 * scale:
            doors["blocked"] += 1
        else:
            doors["gap"] += 1
    walls = ref["walls"] + ref["soft"]
    gone = [(x, y) for x, y in points(walls, step) if distance(drawn + ours["windows"], x, y) > tol]
    return {
        "map": ours["map"], "floor": ours["floor"], "sheet": ours["sheet"], "status": ours["status"],
        "length": metres(1 for _ in points(drawn, step)),
        "missing": metres(1 for _ in gone),
        # The part of ``missing`` that a marked doorway or opening accounts for.
        "missingCut": metres(distance(cut, x, y) <= tol for x, y in gone),
        "extra": far(drawn, lines + ref["doors"]),
        "outside": metres(not inside(ref["outline"], x, y) and distance(lines, x, y) > 1.5 * scale
                          for x, y in points(drawn, step)),
        "amber": metres(1 for _ in points(ours["breakable"], step)),
        "amberUnsupported": far(ours["breakable"], ref["soft"]),
        "openDoors": len(doorways), "windows": len(ours["windows"]), "unknownOpenings": len(kinds["opening"]),
        "refWindows": len(ref["windows"]), "refExterior": len(ref["doors"]), "exteriorMarked": marked,
        "doors": doors, "stairs": ours["stairs"],
    }


def overlay(ours: dict, ref: dict | None, path: Path) -> None:
    """Displayed plan over its sheet. Ours: cyan solid, amber breakable, blue window, white door,
    yellow unknown opening. Second source: magenta wall, pink soft, violet window, green barricade."""
    from PIL import Image, ImageDraw
    z = 2
    sheet = Image.open(ROOT / "ui/public/blueprints" / f"{ours['map']}-{ours['sheet']}.jpg").convert("RGB")
    image = sheet.resize((1600 * z, 900 * z)).point(lambda v: v * 6 // 10)
    draw = ImageDraw.Draw(image)

    def lines(spans, color, width):
        for span in spans:
            draw.line([v * z for v in span], fill=color, width=width)
    if ref:
        lines(ref["walls"], "#ff40d0", 2)
        lines(ref["soft"], "#ff9090", 2)
        lines(ref["windows"], "#7070ff", 3)
        lines(ref["doors"], "#40ff40", 4)
    lines(ours["solid"], "#00e5ff", 2)
    lines(ours["breakable"], "#ffb000", 2)
    lines(ours["windows"], "#3080ff", 5)
    lines(ours["doors"] + [o["span"] for o in ours.get("openings", []) if o["kind"] == "door"], "#ffffff", 5)
    lines([o["span"] for o in ours.get("openings", []) if o["kind"] == "opening"], "#ffff30", 5)
    xs = [v * z for s in ours["solid"] for v in (s[0], s[2])]
    ys = [v * z for s in ours["solid"] for v in (s[1], s[3])]
    if xs:
        image = image.crop((int(max(0, min(xs) - 40)), int(max(0, min(ys) - 40)),
                            int(min(1600 * z, max(xs) + 40)), int(min(900 * z, max(ys) + 40))))
    image.save(path)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("maps", nargs="*")
    parser.add_argument("--geometry", type=Path, default=ROOT / "out/plans/geometry.json")
    parser.add_argument("--json", type=Path)
    parser.add_argument("--overlays", type=Path, help="also write sheet overlays to this folder")
    args = parser.parse_args()
    rows = []
    cache: dict[str, dict] = {}
    for ours in json.loads(args.geometry.read_text(encoding="utf8")):
        slug = ours["map"]
        if args.maps and slug not in args.maps:
            continue
        if slug not in cache:
            cache[slug] = {r["sheet"]: r for r in reference(slug)} if slug in room_labels.PAGES else {}
        ref = cache[slug].get(ours["sheet"])
        if ref:
            rows.append(score(ours, ref))
        if args.overlays:
            args.overlays.mkdir(parents=True, exist_ok=True)
            overlay(ours, ref, args.overlays / f"{slug}-{ours['sheet']}.png")
    rows.sort(key=lambda r: -(r["missing"] + r["extra"]))
    print(f"{'floor':22}{'status':>13}{'drawn':>8}{'missing':>8}{'cut':>6}{'extra':>7}{'outside':>8}{'amber':>7}{'unsup':>6}"
          f"{'door/win/unk':>14}  exterior marked  doors shown/gap/blocked  stairs")
    for r in rows:
        d, e = r["doors"], r["exteriorMarked"]
        print(f"{r['map'] + ' ' + r['floor']:22}{r['status']:>13}{r['length']:8}{r['missing']:8}{r['missingCut']:6}{r['extra']:7}"
              f"{r['outside']:8}{r['amber']:7}{r['amberUnsupported']:6}"
              f"{str(r['openDoors']) + '/' + str(r['windows']) + '/' + str(r['unknownOpenings']):>14}"
              f"  {str(sum(e.values())) + '/' + str(r['refExterior']):<15}  {d['shown']}/{d['gap']}/{d['blocked']:<18}{r['stairs']}")
    total = lambda key: round(sum(r[key] for r in rows), 1)
    exterior = {k: sum(r["exteriorMarked"][k] for r in rows) for k in ("door", "window", "opening")}
    print(f"{len(rows)} floors: drawn {total('length')} m, missing {total('missing')} ({total('missingCut')} in marked openings),",
          f"extra {total('extra')}, outside {total('outside')}, amber {total('amber')} ({total('amberUnsupported')} unsupported);")
    print(f"shown doors {total('openDoors')}, windows {total('windows')}, unknown openings {total('unknownOpenings')};",
          f"exterior marks {sum(exterior.values())}/{total('refExterior')} {exterior};",
          "doors shown/gap/blocked", "/".join(str(sum(r["doors"][k] for r in rows)) for k in ("shown", "gap", "blocked")))
    if args.json:
        args.json.write_text(json.dumps(rows, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
