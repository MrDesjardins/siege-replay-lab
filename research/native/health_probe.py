"""Audit reported health-tag candidates in saved replays without assigning HP."""

import argparse
from collections import Counter
import json
import math
from pathlib import Path
import re
import struct

from . import extract


# Candidate identifiers from wnc-replay/replay-tool, documented in the research notes.
HEALTH_TAG = re.compile(re.escape(bytes.fromhex("c3 d3 71 41")))
COMPANION = 0xC2D846F8
PROPERTY = struct.Struct("<8sIf")


def adjacent_properties(stream, start, reference):
    """Yield offsets, tags and values of adjacent properties sharing this reference."""
    for step in (-PROPERTY.size, PROPERTY.size):
        offset = start + step
        while 0 <= offset <= len(stream) - PROPERTY.size:
            ref, tag, number = PROPERTY.unpack_from(stream, offset)
            if ref != reference:
                break
            yield offset, tag, number
            offset += step


def audit_round(path, *, emit_candidates=False):
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    anchors = extract.parse_anchors(stream)
    first_anchor = min((row[0] for row in anchors), default=None)
    last_anchor = max((row[0] for row in anchors), default=None)
    snapshot_start = frames[0][0] if frames else None
    snapshot_end = extract.frame_end(stream, frames) if frames else None
    counts = Counter(rounds=1, framedRounds=int(bool(frames)))

    for match in HEALTH_TAG.finditer(stream):
        offset = match.start()
        counts["tags"] += 1
        if snapshot_start is None:
            region = "WithoutSnapshots"
        elif offset < snapshot_start:
            region = "InPrefix"
        elif offset < snapshot_end:
            region = "InSnapshots"
        else:
            region = "InTail"
        counts[f"tags{region}"] += 1

        if first_anchor is None:
            anchor_side = "WithoutAnchors"
        elif offset < first_anchor:
            anchor_side = "BeforeAnchors"
        elif offset > last_anchor:
            anchor_side = "AfterAnchors"
        else:
            anchor_side = "InsideAnchorSpan"
        counts[f"tags{anchor_side}"] += 1

        property_start = offset - 8
        if property_start < 0 or property_start + PROPERTY.size > len(stream):
            continue
        reference, tag, value = PROPERTY.unpack_from(stream, property_start)
        if 0 <= value <= 100:
            counts["tagsWithFloat0To100"] += 1
        intermediate = 0 < value < 100
        neighbors = list(adjacent_properties(stream, property_start, reference)) if emit_candidates or intermediate else []
        if intermediate:
            counts["intermediates"] += 1
            if any(key == COMPANION and math.isclose(number + value, 100, abs_tol=0.001)
                   for _, key, number in neighbors):
                counts["intermediatesWithComplement"] += 1
        if emit_candidates:
            properties = sorted([*neighbors, (property_start, tag, value)])
            print(json.dumps({
                "file": path.name,
                "candidateTagOffset": offset,
                "referenceBytes": reference.hex(),
                "region": region,
                "anchorRelation": anchor_side,
                "properties": [{"offset": start, "tag": f"0x{key:08x}",
                                "float32": number if math.isfinite(number) else None}
                               for start, key, number in properties],
            }, allow_nan=False))

    counts["roundsWithTags"] = int(counts["tags"] > 0)
    counts["roundsWithIntermediates"] = int(counts["intermediates"] > 0)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", nargs="+", type=Path, help=".rec file, match folder, or replay root")
    parser.add_argument("--per-round", action="store_true", help="Also print the counts for each file")
    parser.add_argument("--candidates", action="store_true", help="Also print raw candidate property groups")
    args = parser.parse_args()
    files = set()
    for source in args.sources:
        if source.is_file() and source.suffix.lower() == ".rec":
            files.add(source.resolve())
        elif source.is_dir():
            files.update(path.resolve() for path in sorted(source.glob("*.rec")) if path.is_file())
            files.update(path.resolve() for path in sorted(source.glob("*/*.rec")) if path.is_file())
        else:
            parser.error(f"expected a replay source: {source}")
    if not files:
        parser.error("no .rec files found")

    total = Counter()
    for path in sorted(files):
        counts = audit_round(path, emit_candidates=args.candidates)
        total.update(counts)
        if args.per_round:
            print(json.dumps({"file": path.name, **counts}, sort_keys=True))
    print(json.dumps(total, sort_keys=True))


if __name__ == "__main__":
    main()
