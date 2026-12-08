"""Compare candidate view masks against nearby verified pitch on the same pawn.

This is a read-only correlation check, not independent camera ground truth.
Candidates get no decoder approval from this diagnostic.
"""

import argparse
import bisect
from collections import defaultdict
import json
import math
from pathlib import Path
import statistics
import struct

from . import extract
from .pitch_probe import axes


def mask_samples(stream, frames, pawns):
    samples = defaultdict(list)
    for offset, tick, size in frames:
        frame = stream[offset + 14:offset + 12 + size]
        for pos in extract.find_all(frame, extract.REC_MAGIC):
            if pos < 12:
                continue
            handle, zero, length = struct.unpack_from('<III', frame, pos - 12)
            if handle not in pawns or zero or length < 18 or pos + length > len(frame):
                continue
            tagged = extract.tagged_view(frame[pos + 6:pos + length])
            if not tagged:
                continue
            q, mask = tagged
            norm = math.hypot(*q)
            x, y, z = axes(tuple(component / norm for component in q))[1]
            kind = frame[pos + 4:pos + 6].hex()
            if mask == extract.PITCH_VIEW_MASK and not (kind in extract.PAWN_YAW_OFFSETS or kind == 'b801' or kind.startswith('38')):
                continue
            samples[handle].append((tick, mask, math.degrees(math.atan2(z, math.hypot(x, y)))))
    return samples


def residuals(samples, max_gap):
    results = defaultdict(lambda: {'total': 0, 'errors': []})
    for rows in samples.values():
        known = dict((tick, pitch) for tick, mask, pitch in rows if mask == extract.PITCH_VIEW_MASK)
        ticks = sorted(known)
        for tick, mask, pitch in rows:
            result = results[mask.hex()]
            result['total'] += 1
            if mask == extract.PITCH_VIEW_MASK:
                continue
            index = bisect.bisect_left(ticks, tick)
            if index == 0 or index == len(ticks):
                continue
            lo, hi = ticks[index - 1], ticks[index]
            if hi == tick or hi - lo > max_gap:
                continue
            estimate = known[lo] + (known[hi] - known[lo]) * (tick - lo) / (hi - lo)
            result['errors'].append(abs(pitch - estimate))
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rounds', nargs='+', type=Path)
    parser.add_argument('--max-gap', default=44, type=int, help='Maximum bracketing gap in raw ticks')
    args = parser.parse_args()
    for path in args.rounds:
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        pawns = set(extract.pawn_handles(extract.scan_records(stream, frames)[2]))
        samples = mask_samples(stream, frames, pawns)
        report = {}
        for mask, data in residuals(samples, args.max_gap).items():
            errors = sorted(data['errors'])
            report[mask] = {'rows': data['total'], 'bracketed': len(errors),
                            'medianErrorDeg': round(statistics.median(errors), 3) if errors else None,
                            'p90ErrorDeg': round(errors[math.ceil(0.9 * len(errors)) - 1], 3) if errors else None}
        print(json.dumps({'file': path.name, 'maxGapTicks': args.max_gap, 'masks': report}))


if __name__ == '__main__':
    main()
