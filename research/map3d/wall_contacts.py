"""Wall lines measured from players sliding along them.

A player pushed against an axis-aligned wall moves with one coordinate fixed to
the millimetre. Those runs give wall positions that do not depend on any sheet.

    python research/map3d/wall_contacts.py collect --replays <folder> [--jobs 4]

writes ``out/map3d/contacts/<match>.json``: the runs plus 5 Hz tracks in the
``collect_tracks`` format. No player names are kept in the runs.
"""
from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(Path(__file__).resolve().parent)]
CACHE = ROOT / "out" / "map3d" / "contacts"

FIXED_M = 0.002      # the wall coordinate may wander this much
MIN_RUN_M = 0.4      # distance slid along the wall
MIN_ROWS = 5
MAX_STEP_S = 0.12    # consecutive recorded rows of one run
MAX_RISE_M = 0.25    # stairs and drops are not wall contact on one floor


def runs(rows):
    """``(axis, fixed, lo, hi, z)`` runs of recorded ``(t, x, y, z)`` rows."""
    out = []
    for axis in (0, 1):
        fixed, along = 1 + axis, 2 - axis
        start = 0
        for i in range(1, len(rows) + 1):
            if i < len(rows):
                row, first, last = rows[i], rows[start], rows[i - 1]
                if (abs(row[fixed] - first[fixed]) <= FIXED_M and row[0] - last[0] <= MAX_STEP_S
                        and abs(row[along] - last[along]) > 1e-3 and abs(row[3] - first[3]) <= MAX_RISE_M):
                    continue
            run = rows[start:i]
            lo, hi = min(r[along] for r in run), max(r[along] for r in run)
            if len(run) >= MIN_ROWS and hi - lo >= MIN_RUN_M:
                middle = run[len(run) // 2]
                out.append([axis, round(middle[fixed], 3), round(lo, 2), round(hi, 2), round(middle[3], 2)])
            start = i
    return out


def decode(job):
    rec, parser = job
    import collect_tracks
    import map3d
    import map_autobuild
    import native_tracks
    from research.native import extract

    try:
        raw = collect_tracks.read_round(rec, parser)
        raw["matchFeedback"] = raw.get("matchFeedback") or []
        record = extract.process_round(str(rec), raw, raw.get("roundNumber", 0) + 1, [], full=True)
    except Exception as exc:  # a damaged round must not stop the match
        return {"file": rec.name, "error": f"{type(exc).__name__}: {exc}"[:200]}
    contacts = []
    for index, track in enumerate(record["tracks"].values()):
        rows = [row[:4] for row in track if row[6] is True]
        contacts += [[*run, index] for run in runs(rows)]
    doc = map_autobuild.track_cache_doc({"trackRate": "full", "rounds": [record]}, rec.parent.name)
    label = raw.get("map", {}).get("name")
    del native_tracks
    return {"file": rec.name, "map": map3d.slug_for_native(label) or map3d_slug(label, raw.get("site")),
            "label": label, "build": raw.get("codeVersion"), "contacts": contacts, **doc["rounds"][0]}


def map3d_slug(label, site):
    import aim_engine

    return aim_engine.map_slug(label, [site])


def collect(folders, parser, jobs, cache=CACHE, log=print):
    cache.mkdir(parents=True, exist_ok=True)
    todo = [f for f in folders if not (cache / f"{f.name}.json").exists()]
    with ProcessPoolExecutor(max_workers=jobs) as pool:
        for folder in todo:
            rounds = list(pool.map(decode, [(rec, parser) for rec in sorted(folder.glob("*.rec"))]))
            slugs = sorted({r["map"] for r in rounds if r.get("map")})
            (cache / f"{folder.name}.json").write_text(json.dumps({"match": folder.name, "maps": slugs, "rounds": rounds}))
            log(folder.name, slugs, len(rounds), "rounds,", sum(len(r.get("contacts", ())) for r in rounds), "contacts,",
                sum("error" in r for r in rounds), "failed", flush=True)


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = cli.add_subparsers(dest="command", required=True)
    get = sub.add_parser("collect")
    get.add_argument("--replays", type=Path, required=True)
    get.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    get.add_argument("--jobs", type=int, default=4)
    args = cli.parse_args(argv)
    collect(sorted(p for p in args.replays.iterdir() if p.is_dir()), args.parser.resolve(), args.jobs)


if __name__ == "__main__":
    main()
