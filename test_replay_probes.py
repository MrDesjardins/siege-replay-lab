"""Synthetic controls for the read-only replay research probes."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch
import struct
import subprocess
import tempfile
import unittest

from research.replay_cases import locate
from research.replay_inventory import inspect_header
from research.replay_scoreboard import BASE, FIELDS, UPDATE, TAGS, compare_adjacent
from research import replay_scoreboard_gaps as gaps
from research.replay_timing import phases


class ReplayProbeTests(unittest.TestCase):
    def test_header_bounds(self):
        def token(value):
            return struct.pack('<Q', len(value)) + value

        prefix = b'dissect\0' + bytes(27) + struct.pack('<Q', 3)
        prefix += token(b'code') + token(b'10050079')
        prefix += (token(b'gmsetting') + token(b'9')) * 2 + bytes(8)
        data = prefix + struct.pack('<IIdId', 2, 0, 0, 1, .02)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'test.rec'
            path.write_bytes(data)
            fields, times = inspect_header(path)
            self.assertEqual(fields['gmsetting'], ['9', '9'])
            self.assertEqual(times, [0, .02])
            for bad in (data[:-1], data.replace(b'10050079', b'10050080'),
                        data[:-12] + struct.pack('<Id', 3, .1),
                        data[:-8] + struct.pack('<d', float('nan')),
                        data[:-8] + bytes(8), data[:43] + struct.pack('<Q', 65537)):
                path.write_bytes(bad)
                with self.assertRaises((ValueError, struct.error)):
                    inspect_header(path)

    def test_scoreboard_gap_parser_timeout_is_counted_without_the_path(self):
        def slow(command, **_):
            raise subprocess.TimeoutExpired(command, 90)

        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / 'private-match.rec').write_bytes(b'')
            out = StringIO()
            argv = ['gaps', '--root', folder, '--parser', 'r6d.exe']
            # The argument defaults must not probe this machine for a replay library.
            with patch.object(gaps.subprocess, 'run', side_effect=slow), \
                    patch.object(gaps.app_paths, 'resolve_replay_root', return_value=(None, None)), \
                    patch.object(gaps, 'ProcessPoolExecutor', ThreadPoolExecutor), \
                    patch('sys.argv', argv), redirect_stdout(out):
                gaps.main()
        self.assertIn('parserTimeouts 1', out.getvalue())
        self.assertNotIn('parserFailures', out.getvalue())
        self.assertNotIn('private-match', out.getvalue())

    def test_scoreboard_gap_unreadable_stream_is_counted_without_the_path(self):
        parsed = subprocess.CompletedProcess([], 0, b'{"players": [], "codeVersion": 1}')
        with patch.object(gaps.subprocess, 'run', return_value=parsed), \
                patch.object(gaps.extract, 'load_stream', side_effect=PermissionError('private-match.rec')):
            self.assertEqual(gaps.read(('private-match.rec', 'r6d.exe')), gaps.UNREADABLE)

    def test_case_locator_keeps_duplicates_and_skips_bad_headers(self):
        good = ({'matchtype': ['2'], 'roundnumber': ['4']}, range(34013))
        wrong = ({'matchtype': ['2'], 'roundnumber': ['3']}, range(34013))
        with patch('research.replay_cases.inspect_header',
                   side_effect=[good, wrong, ValueError(), good]):
            matches, skipped = locate(['a', 'b', 'c', 'd'])
        self.assertEqual(dict(matches), {34013: ['a', 'd']})
        self.assertEqual(skipped, 1)

    def test_changed_counters_and_wrong_profile_control(self):
        base = dict.fromkeys(TAGS, 0)
        changed = dict(base, assists=1)
        current = {'a': (base, changed), 'b': (base, base), 'left': (base, changed)}
        following = {'a': (changed, changed), 'b': (base, base), 'new': (changed, changed)}
        counts = Counter()
        compare_adjacent((current, {}, False), (following, {}, False), counts)
        self.assertEqual(counts['links'], 2)
        self.assertEqual(counts['correct.assists'], 1)
        self.assertEqual(counts['wrongPairs.assists'], 1)
        self.assertEqual(counts['coincidence.assists'], 0)
        self.assertEqual(counts['eligible.score'], 0)
        solo = Counter()
        compare_adjacent(({'a': current['a']}, {}, False), (following, {}, False), solo)
        self.assertEqual(solo['carryChange.assists'], 1)
        self.assertEqual(solo['eligible.assists'], 0)

    def test_independent_timer_boundaries(self):
        rows = [(1, 10), (2, 0), (3, 179890), (4, 179820),
                (5, 44820), (6, 44780), (6, 44700)]
        self.assertEqual(phases(rows), [rows[:2], rows[2:4], rows[4:6], rows[6:]])
        self.assertEqual(phases([]), [])

    def test_scoreboard_requires_full_block(self):
        ref = b'\x23abcd' + bytes(4)
        fields = [k + struct.pack('<I', i) for i, k in enumerate(FIELDS)]
        block = ref + b'\x22'.join(fields)
        self.assertEqual(BASE.fullmatch(block)[1], b'abcd')
        self.assertIsNone(BASE.search(block[:-1]))
        self.assertIsNone(BASE.search(block.replace(b'\x22', b'\x23')))
        row = UPDATE.fullmatch(ref + fields[2])
        self.assertEqual(FIELDS[row[2]], 'assists')
        self.assertIsNone(UPDATE.fullmatch(ref[:-1] + b'\x01' + fields[2]))


if __name__ == '__main__':
    unittest.main()
