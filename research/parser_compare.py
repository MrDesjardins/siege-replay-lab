"""Compare two parser builds on saved replays. Read only; prints counts, never names or paths.

    python -m research.parser_compare --baseline r6d.exe --candidate out\\parser\\r6d.exe
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import struct
import subprocess

import app_paths
from research.replay_cases import CASES
from research.replay_inventory import inspect_header


def parse(exe, path):
    """``(payload, None)`` or ``(None, kind of failure)``."""
    try:
        run = subprocess.run([str(exe), str(path)], capture_output=True, timeout=300)
    except subprocess.TimeoutExpired:
        return None, 'timeout'
    if run.returncode:
        return None, 'index panic' if b'index out of range' in run.stderr else 'error'
    try:
        return json.loads(run.stdout), None
    except ValueError:
        return None, 'invalid JSON'


def differences(before, after, path='', out=None):
    """Count changed values by JSON path, with list positions collapsed to []."""
    out = Counter() if out is None else out
    if type(before) is not type(after):
        kind = 'null to value' if before is None else 'value to null' if after is None else 'type'
        out[f'{path} {kind}'] += 1
    elif isinstance(before, dict):
        for key in sorted(set(before) | set(after)):
            if key not in before:
                out[f'{path}.{key} added'] += 1
            elif key not in after:
                out[f'{path}.{key} removed'] += 1
            else:
                differences(before[key], after[key], f'{path}.{key}', out)
    elif isinstance(before, list):
        if len(before) != len(after):
            out[f'{path} length'] += 1
        for old, new in zip(before, after):
            differences(old, new, f'{path}[]', out)
    elif before != after:
        out[path] += 1
    return out


def facts(raw):
    """Outcome, attribution and coverage counts for one parsed round."""
    teams = raw['teams']
    names = {p['username'] for p in raw['players']}
    count = Counter(players=len(raw['players']))
    count['two winners'] = int(all(t['won'] for t in teams))
    count['no winner'] = int(not any(t['won'] for t in teams))
    gains = [t['score'] - t.get('startingScore', t['score']) for t in teams]
    if sorted(gains) == [0, 1]:
        count['unique score gain'] = 1
        count['winner against score'] = int([t['won'] for t in teams] != [g == 1 for g in gains])
    for team in teams:
        if team.get('winCondition'):
            count['winCondition ' + team['winCondition']] += 1
    kills, deaths, heads, strangers = Counter(), set(), Counter(), set()
    for event in raw.get('matchFeedback') or []:
        kind, actor = event['type']['name'], event.get('username')
        if kind == 'Kill':
            kills[actor] += 1
            heads[actor] += bool(event.get('headshot'))
            deaths.add(event.get('target'))
            strangers |= {actor, event.get('target')} - names
        elif kind == 'Death':
            deaths.add(actor)
            strangers |= {actor} - names
        elif kind.startswith('Defuser') and kind.endswith('Complete'):
            count[kind + ('' if actor else ' without actor')] += 1
    count['off-roster feed names'] = len(strangers)
    count['stats null'] = int(raw.get('stats') is None)
    for row in raw.get('stats') or []:
        name = row['username']
        count['stat rows'] += 1
        count['stat rows against feed'] += (kills[name], name in deaths, heads[name]) != (
            row['kills'], row['died'], row['headshots'])
        count['1vX rows'] += bool(row.get('1vX'))
    for key, value in (raw.get('partial') or {}).items():
        count[f'partial.{key}' + ('' if isinstance(value, int) else f'={value}')] += 1
    return count


def case_number(path):
    try:
        fields, times = inspect_header(path)
        key = (int(fields['matchtype'][0]), int(fields['roundnumber'][0]) + 1)
    except (OSError, ValueError, IndexError, KeyError, struct.error):
        return None
    return len(times) if CASES.get(len(times), ())[:2] == key else None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--baseline', type=Path, required=True)
    cli.add_argument('--candidate', type=Path, required=True)
    cli.add_argument('--root', type=Path)
    cli.add_argument('--workers', type=int, default=4)
    args = cli.parse_args()
    root, _ = app_paths.resolve_replay_root(args.root)
    if root is None or not root.is_dir():
        cli.error('No replay folder available. Pass --root.')
    paths = sorted(root.rglob('*.rec'))
    exes = {'baseline': args.baseline.resolve(), 'candidate': args.candidate.resolve()}
    for exe in exes.values():
        if not exe.is_file():
            cli.error(f'parser not found: {exe.name}')

    def work(path):
        return case_number(path), {name: parse(exe, path) for name, exe in exes.items()}

    with ThreadPoolExecutor(args.workers) as pool:
        results = list(pool.map(work, paths))

    print('files attempted', len(paths))
    for name in exes:
        errors = Counter(parsed[name][1] for _, parsed in results if parsed[name][1])
        print(f'{name}: parsed {len(paths) - sum(errors.values())}, rejected {sum(errors.values())}', dict(errors))

    total, files, both, identical = Counter(), Counter(), 0, 0
    for _, parsed in results:
        before, after = parsed['baseline'][0], parsed['candidate'][0]
        if before is None or after is None:
            continue
        both += 1
        found = differences(before, after)
        identical += not found
        total.update(found)
        files.update(found.keys())
    print(f'\nparsed by both {both}, identical {identical}')
    for key in sorted(total):
        print(f'  {key}: {total[key]} values in {files[key]} files')

    for name in exes:
        values, rounds = Counter(), Counter()
        for _, parsed in results:
            if parsed[name][0] is not None:
                count = facts(parsed[name][0])
                values.update(count)
                rounds.update(key for key, value in count.items() if value)
        print(f'\n{name} (values / files)')
        for key in sorted(values):
            if values[key]:
                print(f'  {key}: {values[key]} / {rounds[key]}')

    print('\ncase rounds')
    for case, parsed in sorted((r for r in results if r[0] is not None), key=lambda r: r[0]):
        for name in exes:
            raw, error = parsed[name]
            if raw is None:
                print(f'  {case} {name}: {error}')
                continue
            count = facts(raw)
            print(f"  {case} {name}: events {len(raw.get('matchFeedback') or [])}, players {count['players']}, "
                  f"won {[t['won'] for t in raw['teams']]}, winCondition {[t.get('winCondition') for t in raw['teams']]}, "
                  f"stats {'null' if raw.get('stats') is None else len(raw['stats'])}, "
                  f"stat rows against feed {count['stat rows against feed']}, partial {raw.get('partial')}")


if __name__ == '__main__':
    main()
