"""Inspect local replay pose evidence in raw ticks, without fitting a clock."""

import argparse
import json
import math
from pathlib import Path

from . import extract


def summarize(stream, *, build):
    frames = extract.find_frames(stream)
    if not frames:
        raise ValueError("no snapshot frames found")
    positions, gadgets, types, _, _, _, pitches = extract.scan_records(
        stream, frames, pitch=str(build) == str(extract.PITCH_CODE_VERSION),
    )
    pawns = set(extract.pawn_handles(types))

    def span(rows):
        return [rows[0][0], rows[-1][0]] if rows else None

    def xyz_summary(rows):
        rows = sorted(rows)
        gap = max(zip(rows, rows[1:]), key=lambda pair: pair[1][0] - pair[0][0], default=None)
        return {
            "rows": len(rows), "ticks": span(rows),
            "zRangeM": [min(row[3] for row in rows), max(row[3] for row in rows)] if rows else None,
            "longestGapTicks": [gap[0][0], gap[1][0]] if gap else None,
            "gapEndpointDistanceM": math.dist(gap[0][1:4], gap[1][1:4]) if gap else None,
        }

    return {
        "timebase": "raw snapshot ticks; no HUD or elapsed-time alignment",
        "frames": len(frames), "ticks": [frames[0][1], frames[-1][1]],
        "clockAnchorCount": len(extract.parse_anchors(stream)),
        "pawnCandidates": [
            {"handle": f"{handle:08x}", **xyz_summary(positions.get(handle, [])),
             "pitchDegByTick": sorted(pitches.get(handle, {}).items())}
            for handle in sorted(pawns)
        ],
        "gadgetCandidates": [
            {"handle": f"{handle:08x}", **xyz_summary(rows), "recordTypes": sorted({row[4] for row in rows})}
            for handle, rows in sorted(gadgets.items()) if handle not in pawns
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("round", type=Path)
    parser.add_argument("--build", help="Replay codeVersion, required to decode build-gated pitch")
    args = parser.parse_args()
    print(json.dumps(summarize(extract.load_stream(args.round), build=args.build), indent=2))


if __name__ == "__main__":
    main()
