"""Inspect saved snapshot records for the Chalet scene investigation.

The 36-transform layout and selected handles are research candidates. The
report does not assign a gadget class, wall state, or collision geometry.
"""

import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import struct

from . import extract


SHAPE_HEADER = bytes.fromhex('900401010100012400')
SHAPE_RECORD_LENGTH = 1490
SHAPE_POINTS = 36
SHAPE_FIRST_XYZ = 17
SHAPE_POINT_STRIDE = 41
POSITION_RECORDS = {'8003', 'e007', 'c003', 'c00b', 'c01f'}


def snapshot_records(stream, frames):
    """Walk the declared envelopes, including the alternate frame tags."""
    frame_header = extract.FRAME_HEADER.unpack_from
    record_header = extract.RECORD_HEADER.unpack_from
    tags = extract.FRAME_RECORD_TAGS
    for start, tick, size in frames:
        count = frame_header(stream, start)[3]
        offset, end = start + 14, start + 12 + size
        for _ in range(count):
            if offset + 16 > end or not stream.startswith(tags, offset + 12):
                raise ValueError(f'Unrecognized record envelope at tick {tick}, offset {offset}')
            handle, flags, length = record_header(stream, offset)
            next_offset = offset + 12 + length
            if length < 4 or next_offset > end:
                raise ValueError(f'Invalid record length at tick {tick}, offset {offset}')
            yield tick, handle, flags, stream[offset + 12:next_offset]
            offset = next_offset
        if offset != end:
            raise ValueError(f'Snapshot count does not reach the end of frame at tick {tick}')


def shape_points(record):
    if len(record) != SHAPE_RECORD_LENGTH or record[4:13] != SHAPE_HEADER:
        return None
    points = [struct.unpack_from('<3f', record, SHAPE_FIRST_XYZ + index * SHAPE_POINT_STRIDE)
              for index in range(SHAPE_POINTS)]
    if not all(math.isfinite(value) for point in points for value in point):
        return None
    return points


def report(path, handles):
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    if not frames:
        raise ValueError('No verified snapshot frame chain found')
    end = extract.frame_end(stream, frames)
    anchors = extract.parse_anchors(stream)
    fit = extract.clock_fit(anchors)

    def instant(tick):
        elapsed = round(fit['a'] * tick + fit['b'], 3) if fit['phase'] else None
        return {'tick': tick, 'elapsedEstimate': elapsed}

    shapes = []
    selected = defaultdict(lambda: defaultdict(list))
    envelopes = 0
    for tick, handle, flags, record in snapshot_records(stream, frames):
        envelopes += 1
        if flags == 0 and record[:4] == extract.REC_MAGIC and (points := shape_points(record)):
            shapes.append(dict(handle=f'{handle:08x}', **instant(tick), points=points))
        if handle in handles:
            selected[handle][(record[:4].hex(), record[4:6].hex(), flags)].append((tick, record))

    def describe(tick, record):
        data = dict(**instant(tick), length=len(record))
        if len(record) >= 18 and record[4:6].hex() in POSITION_RECORDS:
            xyz = struct.unpack_from('<3f', record, 6)
            if all(math.isfinite(value) for value in xyz):
                data['prefixXYZ'] = xyz
        # Keep the complete bytes of short state records and the ends of
        # longer payloads for matching distinct objects and roster references.
        if len(record) <= 64:
            data['payloadHex'] = record[6:].hex()
        else:
            data['payloadSuffix'] = record[-16:].hex()
        return data

    def families(records):
        return [dict(tag=tag, type=kind, flags=flags, count=len(rows),
                     samples=[describe(tick, record) for tick, record in
                              (rows if len(rows) <= 3 else [rows[0], rows[-1]])])
                for (tag, kind, flags), rows in records.items()]

    return {'file': path.name, 'frames': len(frames), 'envelopes': envelopes, 'clockAnchors': len(anchors),
            'tailBytes': len(stream) - end,
            'tailSnapshotTags': {tag.hex(): stream.count(tag, end) for tag in extract.FRAME_RECORD_TAGS},
            'shapes': shapes,
            'selectedHandles': {f'{handle:08x}': families(selected[handle]) for handle in sorted(handles)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rounds', nargs='+', type=Path)
    parser.add_argument('--handle', action='append', default=[], type=lambda value: int(value, 16),
                        help='Round-local handle to trace in hexadecimal. Can be repeated.')
    args = parser.parse_args()
    print(json.dumps([report(path, set(args.handle)) for path in args.rounds], indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
