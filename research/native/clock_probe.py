"""Compare stored countdown milliseconds with snapshot tick anchors (read only).

Only pairs with the exact adjacent timer fields are used. The leave-one-out
fit is a diagnostic for a single uninterrupted countdown; it is not a
replacement for phase-aware playback calibration.
"""

import argparse
import json
from pathlib import Path
import statistics
import struct

from . import extract

MS_TAG = bytes.fromhex('221837466c04')


def holdout_errors(pairs):
    """Absolute prediction error in seconds for each omitted (tick, ms) pair."""
    if len(pairs) < 4:
        return []
    errors = []
    for index, (tick, ms) in enumerate(pairs):
        training = pairs[:index] + pairs[index + 1:]
        mean_tick = statistics.mean(x for x, _ in training)
        mean_ms = statistics.mean(y for _, y in training)
        var = sum((x - mean_tick) ** 2 for x, _ in training)
        if not var:
            return []
        slope = sum((x - mean_tick) * (y - mean_ms) for x, y in training) / var
        errors.append(abs(ms - (mean_ms + slope * (tick - mean_tick))) / 1000)
    return errors


def analyze(path, *, minimum_seconds):
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    if not frames:
        raise ValueError('No snapshot frames found')
    tail = extract.frame_end(stream, frames)
    paired = {}
    for offset in extract.find_all(stream, extract.CLOCK_MAGIC):
        if offset < tail or offset + 19 > len(stream) or not stream.startswith(MS_TAG, offset + 9):
            continue
        seconds = struct.unpack_from('<I', stream, offset + 5)[0]
        ms = struct.unpack_from('<I', stream, offset + 15)[0]
        if minimum_seconds <= seconds <= 3600 and ms // 1000 == seconds:
            paired[offset] = ms
    # Reset or increasing tick anomalies must not be fitted as one phase.
    phases = []
    for offset, tick, _ in extract.parse_anchors(stream):
        if offset not in paired:
            continue
        ms = paired[offset]
        if not phases or tick <= phases[-1][-1][0] or ms > phases[-1][-1][1]:
            phases.append([])
        phases[-1].append((tick, ms))
    fits = []
    for phase in phases:
        errors = holdout_errors(phase)
        fits.append({'anchors': len(phase), 'first': phase[0], 'last': phase[-1],
                     'medianErrorS': round(statistics.median(errors), 3) if errors else None,
                     'maxErrorS': round(max(errors), 3) if errors else None})
    return {'file': path.name, 'countdownPairs': len(paired), 'phases': fits}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rounds', nargs='+', type=Path)
    parser.add_argument('--minimum-countdown', type=int, default=extract.ROUND_SECONDS + 1,
                        help='Limit the fit to the extended Custom countdown (default: above the standard round timer)')
    args = parser.parse_args()
    if not extract.ROUND_SECONDS < args.minimum_countdown <= 3600:
        parser.error('minimum countdown must exceed the standard round timer and be at most 3600')
    print(json.dumps([analyze(path, minimum_seconds=args.minimum_countdown) for path in args.rounds], indent=2))


if __name__ == '__main__':
    main()
