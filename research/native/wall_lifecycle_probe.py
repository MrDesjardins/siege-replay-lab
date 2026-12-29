"""Does a round's non-pawn record lifecycle track how many breakable panels players cross?

Hypothesis H2 (2026-12-17, build `10050079` and `10079330`): breaking a wall adds
or removes snapshot handles, so per round the number of non-pawn handles that
first appear after the first snapshot (or stop appearing before the last) rises
with the number of breakable panels the tracks cross.

Labels here are **not independent**. The proxy for a breach is "this round's 5 Hz
tracks cross a breakable span of the published plan at level height", which is
the app's own geometry and the app's own tracks. A crossing can also be a
doorway, a window, a vault, a registration error or a traced wall that is not
there. The probe can therefore only show that a lifecycle count does *not*
follow the proxy; a correlation would not establish destruction.

Read only, research only. Output holds counts and rank correlations only: no
paths, names, IDs or handles.

    python -m research.native.wall_lifecycle_probe --parser r6d.exe [--root DIR] [--jobs 3]
        [--out out/research/wall-lifecycle.json]
"""
from __future__ import annotations

import argparse
import json
import math
import random
import statistics
import subprocess
import tempfile
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
for sub in ("research/map3d",):
    if str(ROOT / sub) not in sys.path:
        sys.path.insert(0, str(ROOT / sub))

MIN_ROUNDS = 12          # fewer rounds than this cannot say anything
PERMUTATIONS = 5000
SEED = 20261217


def breakable_panels_crossed(tracks, floors, band_index, step_ok, crosses) -> tuple[int, int]:
    """Distinct (floor, wall) breakable spans crossed and eligible level steps.

    A step is eligible when the shared ``step_ok`` test accepts it: ordered,
    timely, at least the minimum distance and in one published floor band.
    """
    found = set()
    eligible = 0
    soft = [[(i, w) for i, w in enumerate(f.get("walls", ())) if w.get("kind") == "breakable"] for f in floors]
    for rows in tracks.values():
        rows = [r[:4] for r in rows if len(r) >= 4]
        for p, q in zip(rows, rows[1:]):
            if not step_ok(*p, *q, floors):
                continue
            floor = band_index(q[3], floors)
            if floor is None or not soft[floor]:
                continue  # nothing on this floor could have been crossed
            eligible += 1
            for index, wall in soft[floor]:
                if crosses((p[1], p[2]), (q[1], q[2]), tuple(wall["a"]), tuple(wall["b"])):
                    found.add((floor, index))
    return len(found), eligible


def lifecycle_counts(handles, first_tick, last_tick, pawns, classify) -> dict:
    """Counts of non-pawn handles by class, born after the first snapshot and gone before the last.

    ``pawns`` is the handle set excluded by the same screen as ``entity_probe.Pawns``:
    ``extract.pawn_handles`` (more than 50 records of a pawn type), not any
    intersection with ``PAWN_POS_TYPES``.
    """
    out = Counter()
    pawns = set(pawns)
    for handle, entry in handles.items():
        if handle in pawns:
            continue
        kind = classify(entry)
        out["handles"] += 1
        out["class." + kind] += 1
        if entry["first"] > first_tick:
            out["born"] += 1
            out["born." + kind] += 1
        if entry["last"] < last_tick:
            out["gone"] += 1
            out["gone." + kind] += 1
    return dict(out)


def job(args):
    rec, parser, slug = args
    import audit_alignment as audit
    import map3d
    import native_tracks
    from research.native import entity_probe, extract

    try:
        doc = map3d.load_map(slug)
        raw = json.loads(subprocess.run([str(parser), str(rec)], capture_output=True, check=True, timeout=120).stdout)
        raw.setdefault("matchFeedback", [])
        with tempfile.TemporaryDirectory(prefix="srl-research-") as cache:
            payload = native_tracks.build_payload(rec.parent, [raw], round_pairs=[(rec, raw)], cache_dir=Path(cache), match_id=rec.parent.name)
        record, = payload["rounds"]
        tracks = {name: [r[:4] for r in rows] for name, rows in record["tracks"].items()}
        stream = extract.load_stream(rec)
        frames = extract.find_frames(stream)
        if not frames:
            return {"failed": "no_snapshot_frames"}
        handles, _ = entity_probe.collect(stream, frames)
        pawns = set(extract.pawn_handles({handle: entry["types"] for handle, entry in handles.items()}))
        counts = lifecycle_counts(handles, frames[0][1], frames[-1][1], pawns, entity_probe.classify)
        panels, steps = breakable_panels_crossed(tracks, doc["floors"], audit.band_index, audit.step_ok,
                                                 lambda p, q, r, s: audit.segments_properly_cross(p, q, r, s))
        spans = sum(1 for floor in doc["floors"] for wall in floor.get("walls", ())
                    if wall.get("kind") == "breakable")
        return {"slug": slug, "duration": record.get("durationSeconds"), "samples": sum(map(len, tracks.values())),
                "steps": steps, "breakableSpans": spans, "panels": panels,
                "build": record.get("build"), "counts": counts}
    except Exception as error:  # keep the scan going; only the type is kept (messages can quote paths)
        return {"failed": "error." + type(error).__name__}


def ranks(values):
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def spearman(xs, ys):
    """Rank correlation, or None when either side is constant."""
    if len(xs) < 3 or len(set(xs)) < 2 or len(set(ys)) < 2:
        return None
    rx, ry = ranks(xs), ranks(ys)
    mx, my = statistics.fmean(rx), statistics.fmean(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = math.sqrt(sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry))
    return num / den if den else None


def permutation_p(xs, ys, observed, runs=PERMUTATIONS, seed=SEED):
    """Two-sided permutation p-value for ``observed`` rank correlation."""
    if observed is None:
        return None
    rng = random.Random(seed)
    shuffled = list(ys)
    hits = 0
    for _ in range(runs):
        rng.shuffle(shuffled)
        value = spearman(xs, shuffled)
        hits += value is not None and abs(value) >= abs(observed) - 1e-12
    return (hits + 1) / (runs + 1)


def assessable(row) -> bool:
    """Whether the breach proxy could be evaluated at all for this round."""
    return ("steps" not in row or row["steps"] > 0) and (
        "breakableSpans" not in row or row["breakableSpans"] > 0)


def analyse(rows):
    """Rank correlation of each lifecycle count with the breach proxy, beside duration and sample count.

    Parsed rounds with no eligible level steps or no breakable spans on the
    map are reported separately as unassessable and excluded from the
    correlation. Parse/extract failures stay with the caller's failure counts.
    """
    parsed = [r for r in rows if "failed" not in r]
    kept = [r for r in parsed if assessable(r)]
    unassessable = [r for r in parsed if not assessable(r)]
    panels = [r["panels"] for r in kept]
    steps = [r["steps"] for r in kept if "steps" in r]
    report = {"rounds": len(kept), "unassessable": {
                  "rounds": len(unassessable),
                  "noEligibleSteps": sum("steps" in r and r["steps"] <= 0 for r in unassessable),
                  "noBreakableSpans": sum("breakableSpans" in r and r["breakableSpans"] <= 0 for r in unassessable)},
              "eligibleSteps": {"rounds": len(steps), "total": sum(steps),
                                "median": statistics.median(steps) if steps else None},
              "roundsWithAnyPanelCrossed": sum(p > 0 for p in panels),
              "panelsCrossed": {"median": statistics.median(panels) if panels else None, "max": max(panels, default=None)}}
    if len(kept) < MIN_ROUNDS or len(set(panels)) < 2:
        report["status"] = "unknown"
        report["reason"] = f"needs at least {MIN_ROUNDS} assessable rounds and a proxy that varies"
        return report
    keys = sorted({k for r in kept for k in r["counts"]})
    table = {}
    for key in keys + ["duration", "samples"]:
        values = [(r["counts"].get(key, 0) if key in keys else (r.get(key) or 0)) for r in kept]
        rho = spearman(panels, values)
        table[key] = {"rho": None if rho is None else round(rho, 3), "p": None if rho is None else round(permutation_p(panels, values, rho), 4)}
    report["status"] = "ok"
    report["againstPanelsCrossed"] = table
    report["note"] = (f"{len(table)} correlations; a p below {0.05 / len(table):.4f} would be needed to stand out "
                      "of the multiple comparisons, and the proxy is not independent of the app's geometry")
    return report


def map_slug(recs, parser):
    """Map slug from the first readable round in a folder, trying later files after a bad one."""
    import map3d

    for rec in recs:
        try:
            data = json.loads(subprocess.run([str(parser), str(rec)], capture_output=True, check=True,
                                              timeout=120).stdout)
            label = data.get("map") if isinstance(data, dict) else None
        except (subprocess.SubprocessError, ValueError, OSError):
            continue
        name = label.get("name") if isinstance(label, dict) else label
        slug = map3d.slug_for_native(name)
        if slug:
            return slug
    return None


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    cli.add_argument("--root", type=Path)
    cli.add_argument("--jobs", type=int, choices=range(1, 9), default=3)
    cli.add_argument("--out", type=Path)
    args = cli.parse_args(argv)
    import app_paths
    import map3d

    root = args.root or (app_paths.detect_replay_roots() or [None])[0]
    if root is None:
        cli.error("no replay root found; pass --root")
    work = []
    for folder in sorted(p for p in Path(root).iterdir() if p.is_dir()):
        recs = sorted(folder.glob("*.rec"))
        if not recs:
            continue
        slug = map_slug(recs, args.parser)
        doc = map3d.load_map(slug) if slug else None
        if doc and (doc.get("registration") or {}).get("status") in ("fitted", "approximate"):
            work.extend((rec, args.parser, slug) for rec in recs)
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
        rows = list(pool.map(job, work))
    failed = Counter(r["failed"] for r in rows if "failed" in r)
    report = {"files": len(work), "failed": dict(failed), "builds": dict(Counter(r.get("build") for r in rows if "failed" not in r)),
              "maps": dict(Counter(r["slug"] for r in rows if "failed" not in r)), **analyse(rows)}
    text = json.dumps(report, indent=2, sort_keys=True)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text + "\n", encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
