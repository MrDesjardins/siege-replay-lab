"""Which published floor holds the defenders when a round's decoded site names a floor?

Read only. For every round of the named saved match folders it parses the .rec
with the local parser, builds the 5 Hz native tracks, takes each defender sample
inside the preparation phase and reports the header site, the median and the
most common 0.5 m height, and the published floor band that height falls in.

The site text names a floor in the game's own words ("B1 Kayaks", "2F Server
Room"), so a published floor name that disagrees with the floor its site's
defenders stand on is a naming error, not a registration error.  Evidence class:
observed on saved matches.  It says nothing about floors that no site names.

    python research/map3d/floor_names_probe.py Match-2026-12-12_21-13-50-72232 \
        --parser r6d.exe [--root <MatchReplay folder>] [--slug kanal]

Written 2026-12-17 for docs/research/MAP3D.md#kanal-floor-names-2026-12-17.
"""
from __future__ import annotations

import argparse
import json
import statistics
import subprocess
import tempfile
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import native_tracks  # noqa: E402

BIN = 0.5  # metres


def defender_prep_heights(record: dict, prep_seconds: float | None = None) -> list[float]:
    """Heights of every positioned recorded defender sample at or before the end of preparation."""
    prep = float(prep_seconds if prep_seconds is not None else (record.get("prepSeconds") or 45))
    names = [p.get("name") for p in record.get("players", ())
             if str(p.get("side", "")).lower().startswith("def")]
    heights: list[float] = []
    for name in names:
        for row in native_tracks.recorded_rows(record, name):
            if len(row) >= 4 and row[3] is not None and row[0] <= prep and (row[1] or row[2]):
                heights.append(float(row[3]))
    return heights


def summarize(heights: list[float]) -> dict:
    """Sample count, median and the most common 0.5 m bins; unknown when there are no samples."""
    if not heights:
        return {"samples": 0, "median": None, "bins": []}
    bins = Counter(round(z / BIN) * BIN for z in heights)
    return {"samples": len(heights), "median": round(statistics.median(heights), 2),
            "bins": [(b, n) for b, n in bins.most_common(4)]}


def site_floor_prefix(site: str | None) -> str | None:
    """The floor word that leads a decoded bomb site, e.g. ``B1`` or ``2F``."""
    if not site or not site.strip():
        return None
    return site.strip().split(" ", 1)[0]


def band_name(doc: dict, z: float | None) -> str | None:
    """The published floor whose elevation band contains ``z``."""
    if z is None:
        return None
    for floor in doc.get("floors", ()):
        band = floor.get("zBand")
        if band and band[0] <= z < band[1]:
            return floor.get("name")
    return None


def main(argv: list[str] | None = None) -> int:
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("match", nargs="+", help="match folder name(s) under the replay root")
    cli.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    cli.add_argument("--root", type=Path, help="MatchReplay folder (default: detected)")
    cli.add_argument("--slug", default="kanal", help="published map whose band names are reported")
    args = cli.parse_args(argv)

    import app_paths
    import map3d
    import native_tracks

    root = args.root or (app_paths.detect_replay_roots() or [None])[0]
    if root is None:
        cli.error("no replay root found; pass --root")
    doc = map3d.load_map(args.slug)
    for name in args.match:
        folder = Path(root) / name
        for rec in sorted(folder.glob("*.rec")):
            try:
                raw = json.loads(subprocess.run([str(args.parser), str(rec)], capture_output=True,
                                                check=True, timeout=120).stdout)
                raw.setdefault("matchFeedback", [])
                with tempfile.TemporaryDirectory(prefix="srl-research-") as cache:
                    payload = native_tracks.build_payload(folder, [raw], round_pairs=[(rec, raw)],
                                                          cache_dir=Path(cache), match_id=folder.name)
                record, = payload["rounds"]
            except Exception as error:  # keep the scan going; only the type is kept (messages can quote paths)
                print(f"{name} {rec.name}: unreadable ({type(error).__name__})", flush=True)
                continue
            info = summarize(defender_prep_heights(record))
            print(f"{name} R{record['number']} site={record.get('site')!r} "
                  f"samples={info['samples']} median_z={info['median']} bins={info['bins']} "
                  f"floor={band_name(doc, info['median'])} site_prefix={site_floor_prefix(record.get('site'))}",
                  flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
