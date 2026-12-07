"""Read-only candidate inventory for a controlled Siege wall-state comparison.

This reports changing non-pawn record families, not destruction detections.
Record handles, timings and sizes are structural hints, not object identities.
"""

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import struct
import zlib

from . import extract


def inventory(path):
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    if not frames:
        raise ValueError('No verified snapshot frame chain found')
    by_entity = defaultdict(Counter)
    last_digest = {}
    first_tick = {}
    final_tick = {}
    by_handle = defaultdict(Counter)
    tag = re.compile(re.escape(extract.REC_MAGIC))
    for off, tick, size in frames:
        start, end = off + 14, off + 12 + size
        for match in tag.finditer(stream, start, end):
            i = match.start()
            if i < start + 12:
                continue
            handle, zero, length = struct.unpack_from('<III', stream, i - 12)
            if zero or length < 18 or i + length > end:
                continue
            kind = stream[i + 4:i + 6].hex()
            key = handle, kind
            by_handle[handle][kind] += 1
            counts = by_entity[key]
            counts['records'] += 1
            digest = zlib.crc32(memoryview(stream)[i + 6:i + length])
            if key in last_digest and last_digest[key] != digest:
                counts['payloadChanges'] += 1
            last_digest[key] = digest
            first_tick.setdefault(key, tick)
            final_tick[key] = tick
    pawns = set(extract.pawn_handles(by_handle))
    families = defaultdict(Counter)
    for (handle, kind), counts in by_entity.items():
        if handle in pawns:
            continue
        group = families[kind]
        group.update(counts)
        group['handles'] += 1
        group['changedHandles'] += counts['payloadChanges'] > 0
    tail = len(stream) - extract.frame_end(stream, frames)
    return {'file': path.name, 'frames': len(frames), 'tailBytes': tail, 'pawnHandlesExcluded': len(pawns),
            'families': {key: dict(value) for key, value in families.items()},
            'lateChanging': [dict(handle=f'{key[0]:08x}', family=key[1], firstTick=first_tick[key], lastTick=final_tick[key], **counts)
                             for key, counts in sorted(by_entity.items(), key=lambda item: (-final_tick[item[0]], item[0]))
                             if key[0] not in pawns and counts['payloadChanges']][:60]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rounds', nargs='+', type=Path)
    args = parser.parse_args()
    print(json.dumps([inventory(path) for path in args.rounds], indent=2))


if __name__ == '__main__':
    main()
