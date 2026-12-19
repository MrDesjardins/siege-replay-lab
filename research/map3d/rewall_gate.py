"""Accept or reject re-extracted wall geometry map by map.

Compares candidate geometry (``--candidates DIR``, one ``<slug>.json`` per map)
with the published ``research/map3d/<slug>.json`` on three measures:

* **wall recall** (``wall_recall.py``): share of thin line-shaped wall ink on
  the official sheet covered by an emitted wall. Must not fall.
* **replay crossings** per 1,000 cached track steps (``passages.crossing_rate``).
  May rise by at most ``--max-crossing-rise`` (new true walls also intercept
  some jittery samples beside doors). Publication needs at least two saved
  matches, so a single fixture cannot decide whether a map is ready.
* **published openings**: every span the published plan opened from replays
  (``registration.passages.spans``) must not be closed in the candidate unless
  it was already closed by this point test in the published plan.

    python research/map3d/rewall_gate.py --candidates out/map3d/rewall-all --json out/map3d/rewall-gate.json
    python research/map3d/rewall_gate.py --candidates out/map3d/rewall-all --publish   # copy accepted maps

``--publish`` copies only accepted maps over the published files; Git keeps
the replaced versions.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [p for p in (str(ROOT), str(HERE)) if p not in sys.path]

import map3d  # noqa: E402
import passages  # noqa: E402
import plan_camera  # noqa: E402
import wall_recall  # noqa: E402


def _seg_dist(p, a, b):
    (ax, ay), (bx, by), (px, py) = a, b, p
    dx, dy = bx - ax, by - ay
    length2 = dx * dx + dy * dy
    t = 0.0 if length2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def closed(doc, span, fraction=0.5) -> bool:
    a, b = span["a"], span["b"]
    length = math.dist(a, b)
    lo, hi = span["open"]
    t = (lo + (hi - lo) * fraction) / length if length else 0.0
    p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    floor = next((f for f in doc["floors"] if f["name"] == span["floor"]), None)
    return bool(floor) and any(_seg_dist(p, w["a"], w["b"]) <= max(0.1, w["thickness"] / 2) for w in floor["walls"])


def wall_update(candidate, published):
    """Apply interior walls only, in the same floor coordinate frame."""
    updated = copy.deepcopy(published)
    replacements = {f["name"]: f for f in candidate["floors"]}
    for floor in updated["floors"]:
        if floor["name"] == "Roof":
            continue
        new = replacements[floor["name"]]
        if (new.get("sheet"), map3d.floor_matrix(candidate, new)) != (
            floor.get("sheet"), map3d.floor_matrix(published, floor)
        ):
            raise ValueError(f"{published['map']}/{floor['name']}: candidate changed its sheet or transform")
        floor["walls"] = new["walls"]
    return updated


def recall(slug, doc):
    rows = wall_recall.measure(slug, doc)
    ink = sum(r["ink"] for r in rows)
    return (sum(r["covered"] for r in rows) / ink) if ink else None, ink


def evaluate(slug: str, candidate: dict, published: dict, max_rise: float) -> dict:
    before, ink = recall(slug, published)
    after, _ = recall(slug, candidate)
    row = {"map": slug, "recallBefore": before, "recallAfter": after, "ink": ink}
    matches = plan_camera.load_matches(slug)
    if matches:
        row["matches"] = len(matches)
        row["crossingsBefore"] = passages.crossing_rate(published, matches)
        row["crossingsAfter"] = passages.crossing_rate(candidate, matches)
    spans = (published.get("registration", {}).get("passages") or {}).get("spans") or []
    samples = (0.25, 0.5, 0.75)
    row["openingSpans"] = len(spans)
    row["newlyClosed"] = [
        span for span in spans if any(
            closed(candidate, span, fraction) and not closed(published, span, fraction)
            for fraction in samples
        )
    ]
    reasons = []
    if before is None or after is None:
        reasons.append("no measured blueprint ink")
    elif after + 1e-9 < before:
        reasons.append("recall fell")
    if len(matches) < 2:
        reasons.append("fewer than two saved matches with replay tracks")
    if "crossingsAfter" in row and row["crossingsAfter"] - row["crossingsBefore"] > max_rise:
        reasons.append(f"crossings rose by {row['crossingsAfter'] - row['crossingsBefore']:.2f}/1000")
    if row["newlyClosed"]:
        reasons.append(f"{len(row['newlyClosed'])} published openings closed")
    row["accepted"] = not reasons
    row["reasons"] = reasons
    row["replayChecked"] = "crossingsAfter" in row
    return row


def main(argv=None) -> int:
    cli = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    cli.add_argument("maps", nargs="*")
    cli.add_argument("--candidates", type=Path, required=True)
    cli.add_argument("--max-crossing-rise", type=float, default=0.5)
    cli.add_argument("--json", type=Path)
    cli.add_argument("--publish", action="store_true")
    args = cli.parse_args(argv)
    rows = []
    for slug in args.maps or sorted(map3d.MAPS):
        path = args.candidates / f"{slug}.json"
        if not path.is_file():
            continue
        candidate = json.loads(path.read_text(encoding="utf-8"))
        published = json.loads((HERE / f"{slug}.json").read_text(encoding="utf-8"))
        candidate = wall_update(candidate, published)
        row = evaluate(slug, candidate, published, args.max_crossing_rise)
        rows.append(row)
        def fmt(value):
            return "  n/a" if value is None else f"{100 * value:5.1f}%"
        cross = (f"{row['crossingsBefore']:6.2f} -> {row['crossingsAfter']:6.2f}" if row["replayChecked"]
                 else "   no tracks     ")
        print(f"{slug:14} recall {fmt(row['recallBefore'])} -> {fmt(row['recallAfter'])}  crossings {cross}  "
              f"{'ACCEPT' if row['accepted'] else 'REJECT ' + '; '.join(row['reasons'])}", flush=True)
        if args.publish and row["accepted"]:
            (HERE / f"{slug}.json").write_text(json.dumps(candidate, separators=(",", ":")), encoding="utf-8")
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    if not rows:
        cli.error("no candidate geometry found")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
