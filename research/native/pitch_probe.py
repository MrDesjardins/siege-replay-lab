"""Compare the tagged view quaternion against independently located eliminations.

Run with a saved full-rate native payload and its replay directory:
    python -m research.native.pitch_probe <payload.json> <rec-directory>

This is a geometry cross-check, not a camera calibration. Pawn Z is not eye
height, and the event packet can trail the shot.
"""

import argparse
import bisect
import collections
import json
import math
import statistics
import struct
from pathlib import Path

from . import extract


def tagged_views(stream, *, exact_mask=False):
    views = collections.defaultdict(list)
    for off, tick, size in extract.find_frames(stream):
        seg = stream[off + 14:off + 12 + size]
        for i in extract.find_all(seg, extract.REC_MAGIC):
            if i < 12:
                continue
            handle, zero, length = struct.unpack_from('<III', seg, i - 12)
            if zero or not 6 <= length <= len(seg) - i:
                continue
            payload = seg[i + 6:i + length]
            tag = payload.rfind(extract.VIEW_TAG)
            if tag < 0 or tag + 33 > len(payload) or not payload[tag + 13] & 2:
                continue
            if exact_mask and payload[tag + 13:tag + 17] != b'\x02\x00\x00\x00':
                continue
            q = struct.unpack_from('<4f', payload, tag + 17)
            norm = math.hypot(*q)
            if abs(norm - 1) <= 0.01:
                views[handle].append((tick, tuple(value / norm for value in q)))
    return views


def axes(q):
    x, y, z, w = q
    return (
        (1 - 2 * (y*y + z*z), 2 * (x*y + w*z), 2 * (x*z - w*y)),
        (2 * (x*y - w*z), 1 - 2 * (x*x + z*z), 2 * (y*z + w*x)),
    )


def audit(payload, replay_dir, *, exact_mask=False):
    path_by_round = {int(path.stem.rsplit('-R', 1)[1]): path for path in replay_dir.glob('*-R*.rec')}
    errors = collections.defaultdict(list)
    coverage = collections.Counter()
    for rnd in payload['rounds']:
        stream = extract.load_stream(path_by_round[rnd['number']])
        fit = extract.clock_fit(extract.parse_anchors(stream))
        views = tagged_views(stream, exact_mask=exact_mask)
        tracks = {actor['name']: views.get(int(actor['handle'], 16), [])
                  for actor in rnd['players'] if actor.get('handle')}
        times = {actor: [fit['a'] * t + fit['b'] for t, _ in series] for actor, series in tracks.items()}
        for event in rnd['events']:
            if event['type'] != 'kill' or not event.get('killerPos') or not event.get('victimPos'):
                continue
            x, y, z = (b - a for a, b in zip(event['killerPos'], event['victimPos']))
            azimuth = math.degrees(math.atan2(y, x))
            elevation = math.degrees(math.atan2(z, math.hypot(x, y)))
            if abs(elevation) < 8:
                continue
            coverage['elevated'] += 1
            killer, time = event['killer'], event['t']
            ts = times.get(killer, [])
            j = bisect.bisect_left(ts, time)
            nearest = min(range(max(0, j - 1), min(j + 1, len(ts))), key=lambda i: abs(ts[i] - time), default=None)
            if nearest is None or abs(ts[nearest] - time) > 0.15:
                continue
            coverage['with view'] += 1
            q = tracks[killer][nearest][1]
            for index, (fx, fy, fz) in enumerate(axes(q)):
                heading = math.degrees(math.atan2(fy, fx)) + (90 if index == 0 else 0)
                if abs((heading - azimuth + 180) % 360 - 180) > 10:
                    continue
                pitch = math.degrees(math.atan2(fz, math.hypot(fx, fy)))
                for sign in [1, -1]:
                    errors[index, sign].append(abs(elevation - pitch * sign))
                errors[index, 'level'].append(abs(elevation))
                if index == 1:
                    coverage['above' if elevation > 0 else 'below'] += 1
    return coverage, errors


def report(coverage, errors):
    print(dict(coverage))
    for key, values in sorted(errors.items(), key=lambda pair: str(pair[0])):
        print(key, len(values), 'median error (degrees)', round(statistics.median(values), 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('payload', type=Path)
    parser.add_argument('replays', type=Path)
    parser.add_argument('--exact-mask', action='store_true', help='Use only the unextended 02 00 00 00 mask.')
    args = parser.parse_args()
    report(*audit(json.loads(args.payload.read_text(encoding='utf8')), args.replays, exact_mask=args.exact_mask))
