"""Inspect integer player-health candidates and their clock evidence in saved rounds."""

import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess

from . import builds, extract
from .player_health import inspect


BUNDLED_PARSER = Path(__file__).resolve().parents[2] / "r6d.exe"


def audit_round(path, parser, *, trace=False):
    raw = json.loads(subprocess.run([str(parser), str(path)], check=True, capture_output=True, timeout=60).stdout)
    if not builds.supports("health", raw.get("codeVersion")):
        return Counter(otherBuildRounds=1)
    stream = extract.load_stream(path)
    rows = list(inspect(stream, extract.find_frames(stream), raw["players"]))
    counts = Counter(rounds=1, roundsWithCandidates=int(bool(rows)))
    for row in rows:
        counts[row["region"]] += 1
        if row["player"] is not None:
            counts[f"{row['region']}WithRosterOwner"] += 1
        if row.get("previousCountdownS") is not None and row.get("nextCountdownS") is not None:
            counts["withCountdownNeighbors"] += 1
        if row.get("adjacentCountdownMs") is not None:
            counts["withAdjacentCountdownMs"] += 1
        if row.get("groupTick") is not None:
            counts["withSnapshotMatchedGroup"] += 1
        if trace:
            print(json.dumps({"file": path.name, **row}))
    return counts


def main():
    arg_parser = argparse.ArgumentParser(description=__doc__)
    arg_parser.add_argument("sources", nargs="+", type=Path, help=".rec file, match folder or replay root")
    arg_parser.add_argument("--parser", type=Path, default=BUNDLED_PARSER)
    arg_parser.add_argument("--trace", action="store_true", help="Print individual property candidates")
    args = arg_parser.parse_args()
    files = set()
    for source in args.sources:
        candidates = source.glob("**/*.rec") if source.is_dir() else [source]
        files.update(path.resolve() for path in candidates if path.is_file() and path.suffix.lower() == ".rec")
    if not files:
        arg_parser.error("no .rec files found")

    total = Counter()
    for path in sorted(files):
        total.update(audit_round(path, args.parser.resolve(), trace=args.trace))
    print(json.dumps(total, sort_keys=True))


if __name__ == "__main__":
    main()
