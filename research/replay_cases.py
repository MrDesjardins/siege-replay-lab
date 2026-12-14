"""Locate candidate regression rounds by non-identifying header features."""
import argparse
from collections import defaultdict
from pathlib import Path
import struct

import app_paths
from research.replay_inventory import inspect_header


# Table length -> raw match type, one-based round, reason for inspection.
CASES = {
    32761: (1, 3, 'unknown victim'),
    74450: (13, 1, 'unknown victim, changing roster'),
    68985: (13, 1, 'scoreboard shorter than roster'),
    31731: (1, 4, 'unlisted feed name'),
    17088: (1, 5, 'unlisted feed name'),
    34013: (2, 5, 'Nighthaven, conflicting winners, counter before reset'),
    36067: (2, 1, 'header duration outlier'),
    32498: (7, 4, 'timer reset without feed plant'),
    17222: (2, 4, 'Chalet, timer reset without feed plant'),
    22548: (2, 3, 'timer reset without feed plant'),
    19090: (2, 3, 'counter after last timer group'),
    40916: (2, 2, 'counter after last timer group'),
    6517: (3, 1, 'extended Custom without sparse anchors'),
    10233: (3, 1, 'extended Custom with sparse anchors'),
    17737: (3, 1, 'standard Custom transition'),
}


def locate(paths):
    matches = defaultdict(list)
    skipped = 0
    for path in paths:
        try:
            fields, times = inspect_header(path)
            mode = int(fields['matchtype'][0])
            number = int(fields['roundnumber'][0]) + 1
        except (OSError, ValueError, IndexError, KeyError, struct.error):
            skipped += 1
            continue
        if CASES.get(len(times), ())[:2] == (mode, number):
            matches[len(times)].append(path)
    return matches, skipped


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--root', type=Path)
    cli.add_argument('--case', type=int, choices=CASES, help='table length')
    cli.add_argument('--paths', action='store_true', help='print local paths for manual checks')
    args = cli.parse_args()
    root, _ = app_paths.resolve_replay_root(args.root)
    if root is None or not root.is_dir():
        cli.error('No replay folder available. Pass --root or use synthetic tests.')
    paths = sorted(root.rglob('*.rec'))
    matches, skipped = locate(paths)
    print(f'{len(paths)} files, {skipped} unreadable or unsupported headers')
    for size, (_, _, reason) in CASES.items():
        if args.case is not None and size != args.case:
            continue
        found = matches[size]
        status = 'missing' if not found else 'candidate' if len(found) == 1 else 'ambiguous'
        print(f'{size}  {status}  {reason}')
        if args.paths:
            for path in found:
                print('   ', path)


if __name__ == '__main__':
    main()
