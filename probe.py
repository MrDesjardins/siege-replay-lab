"""Inventory player-linked byte patterns in a decompressed Siege replay."""

from collections import Counter
from pathlib import Path
from math import isfinite
import re
import struct


PLAYER = bytes.fromhex('2207949bdc')
HANDLE = bytes.fromhex('33d83d4f23')
CLOCK = bytes.fromhex('1f07efc904')  # countdown field tag + 4-byte length


def inventory(data, players):
    clocks = [m.start() for m in re.finditer(re.escape(CLOCK), data) if m.end() + 4 <= len(data)]
    result = {'bytes': len(data), 'clock_signature_hits': len(clocks),
              'last_clock_signature_offset': clocks[-1] if clocks else None, 'players': []}
    for player in players:
        name = player['username']
        encoded = name.encode('utf-8')
        handles = set()
        if len(encoded) <= 255:
            signature = PLAYER + bytes([len(encoded)]) + encoded
            for m in re.finditer(re.escape(signature), data):
                # Bounded search; never associate a handle from the next player record.
                end = min(len(data), m.end() + 1024)
                next_player = data.find(PLAYER, m.end(), end)
                if next_player != -1:
                    end = next_player
                offset = data.find(HANDLE, m.end(), end)
                if offset != -1 and offset + len(HANDLE) + 4 <= end:
                    start = offset + len(HANDLE)
                    handles.add(data[start:start + 4])
        patterns = {}
        if len(handles) == 1 and next(iter(handles)) != b'\0' * 4:
            patterns['player_record_handle'] = next(iter(handles))
        if player.get('id'):
            patterns['roster_id_le'] = struct.pack('<Q', player['id'])
        if player.get('profileID'):
            patterns['profile_text'] = player['profileID'].encode('ascii')
        entry = {'player': name, 'patterns': {}}
        for label, pattern in patterns.items():
            prefixes = Counter()
            suffixes = Counter()
            bins = [0] * 8
            for m in re.finditer(re.escape(pattern), data):
                pos = m.start()
                bins[pos * len(bins) // len(data)] += 1
                prefixes[data[max(0, pos - 5):pos].hex()] += 1
                suffixes[data[m.end():m.end() + 4].hex()] += 1
            entry['patterns'][label] = {'hex': pattern.hex(), 'hits': sum(bins),
                                        'byte_offset_bins': bins,
                                        'leading_bytes': prefixes.most_common(8),
                                        'following_bytes': suffixes.most_common(8)}
        # Hypothesis only: tail snapshots can contain a vector-like field followed
        # by 1.0f and the full roster ID. Nothing here identifies the entity type.
        tail = len(data) * 7 // 8
        roster = patterns.get('roster_id_le')
        entry['unverified_tail_vectors'] = []
        if roster:
            pattern = re.compile(re.escape(b'\x00\x00\x80\x3f' + roster))
            for m in pattern.finditer(data, tail):
                offset = m.start() - 12
                if offset < 0 or m.end() + 4 > len(data):
                    continue
                values = struct.unpack_from('<3f', data, offset)
                if all(isfinite(v) and (v == 0 or 0.001 <= abs(v) <= 1000) for v in values) and any(values):
                    entry['unverified_tail_vectors'].append({
                        'byte_offset': offset, 'float32': list(values),
                        'following_tag': data[m.end():m.end() + 4].hex()})
        result['players'].append(entry)
    return result


def probe_round(parser, replay, players, dump_dir):
    from subprocess import run
    dump_dir = Path(dump_dir)
    dump_dir.mkdir(parents=True, exist_ok=True)
    raw = dump_dir / (replay.stem + '.bin')
    # Decode into a temporary file, so failed parser runs never leave a final dump.
    from tempfile import TemporaryDirectory
    with TemporaryDirectory(dir=dump_dir) as tmp:
        output = Path(tmp) / 'round.bin'
        run([str(parser), '-p', '-o', str(output), str(replay)], check=True)
        output.replace(raw)
    return inventory(raw.read_bytes(), players)
