"""Probe saved scoreboard records against the feed and next-round baselines. Aggregate output only."""
import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess

import app_paths
from research.native import extract, player_health as hp
from research.replay_inventory import inspect_header

TAGS = dict(kills='1cd2b19d', deaths='cd9c5d72', assists='4d737f9e',
            fourth='31a3d4d2', score='ecda4f80')
FIELDS = {bytes.fromhex(v+'04'): k for k, v in TAGS.items()}
BASE = re.compile(rb'\x23(.{4})\x00{4}' + b'\x22'.join(
    re.escape(tag) + rb'(.{4})' for tag in FIELDS), re.S)
UPDATE = re.compile(rb'\x23(.{4})\x00{4}(' + b'|'.join(map(re.escape, FIELDS)) + rb')(.{4})', re.S)


def probe(job):
    path, parser = job
    header, times = inspect_header(path)
    split = hashlib.sha256(header['id'][0].encode()).digest()[0] % 3
    result = subprocess.run([parser, path], capture_output=True, timeout=90)
    if result.returncode:
        return split, {}, None, None, {}
    raw = json.loads(result.stdout)
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    start = frames[0][0]
    end = extract.frame_end(stream, frames)
    players = raw['players']
    profiles = {p['username']: p.get('profileID') for p in players}
    prefix = [row for row in hp.current_properties(stream) if row[0] < start]
    owners = hp.prefix_owners(stream, start, prefix, players)
    c = Counter(rounds=1, players=len(players))
    baselines = {}
    for i, (offset, ref, _) in enumerate(prefix):
        limit = prefix[i+1][0] if i+1 < len(prefix) else start
        blocks = list(BASE.finditer(stream, offset, limit))
        if len(blocks) != 1 or ref not in owners:
            c['rejectedBlocks'] += 1
            continue
        m = blocks[0]
        name = owners[ref]
        key = m[1]
        if key in baselines:
            raise ValueError('Duplicate scoreboard reference')
        base = dict(zip(TAGS, (int.from_bytes(x,'little') for x in m.groups()[1:])))
        baselines[key] = (name, base, base.copy())
        c['joined'] += 1
        c['adjacentRef'] += int.from_bytes(key,'little') + 1 == ref
        op = list(re.finditer(rb'\x22\xa9\x26\x0b\xe4\x08(.{8})', stream[offset:limit], re.S))
        if len(op) == 1:
            p = next(p for p in players if p['username'] == name)
            side = raw['teams'][p['teamIndex']]['role']
            c['operatorBase'] += 1
            c[side+'OperatorChanged'] += int.from_bytes(op[0][1],'little') != p['operator']['id']
    pairs = hp.countdown_pairs(stream, end)
    groups = hp.timer_groups(stream, end, {r for _,r,_ in pairs}, {t for _,t,_ in frames})
    starts = [g[0] for g in groups]
    resets = [b[0] for a,b in zip(groups, groups[1:]) if 44000 <= b[5] <= 45000
              and abs(b[5]-a[5]) > 1000 and times[b[3]] > 50]
    objectives = [e['type']['name'] for e in raw.get('matchFeedback') or []
                  if e['type']['name'] in ('DefuserPlantComplete','DefuserDisableComplete')]
    sides = {p['username']:raw['teams'][p['teamIndex']]['role'] for p in players}
    fourth = []
    for idx in extract.find_all(stream, bytes.fromhex('31a3d4d204')):
        if idx > end:
            c['fourthMarker.'+hex(stream[idx-1])] += 1
    for m in UPDATE.finditer(stream, end):
        field = FIELDS[m[2]]
        if m[1] not in baselines:
            c['unknown.'+field] += 1
            continue
        name, base, last = baselines[m[1]]
        value = int.from_bytes(m[3], 'little')
        group = bisect_right(starts,m.start())-1
        if group >= 0 and m.end() <= groups[group][1]:
            c['timed.'+field] += 1
        if field == 'fourth':
            fourth.append(name)
            if group >= 0 and group+1 < len(groups):
                after = groups[group+1]
                c['nextIsReset'] += after[0] in resets
                c['bracketedReset'] += (after[0] in resets and
                                        times[after[3]] - times[groups[group][3]] <= 1)
            elif group >= 0:
                c['noLaterGroup'] += 1
            c['fourth.'+sides[name]] += 1
            if resets and group >= 0:
                c['fourthNearReset'] += abs(times[groups[group][3]] - times[groups[bisect_right(starts,resets[0])-1][3]]) < 1
        c['updates.'+field] += 1
        c['decreasing.'+field] += value < last[field]
        c['unit.'+field] += value == last[field]+1
        last[field] = value
    c[f'fourth={len(fourth)}.plant={len(resets)}.feed={len(objectives)}'] += 1
    if fourth:
        c['fourthAlive'] += not any(e.get('target')==fourth[0] and e['type']['name']=='Kill'
                                    for e in raw.get('matchFeedback') or [])
    kills, deaths = Counter(), Counter()
    for e in raw.get('matchFeedback') or []:
        if e['type']['name'] == 'Kill':
            kills[e['username']] += 1
            deaths[e.get('target')] += 1
        elif e['type']['name'] == 'Death':
            deaths[e['username']] += 1
    c['teamKills'] += sum(e['type']['name']=='Kill' and sides.get(e.get('target'))==sides.get(e.get('username'))
                         for e in raw.get('matchFeedback') or [])
    c['strangers'] += len(extract.feed_strangers(raw)) > 0
    rows = {}
    for name, base, last in baselines.values():
        profile = profiles[name]
        if not profile or profile in rows or len(profiles) != len(players):
            raise ValueError('Ambiguous profile')
        rows[profile] = (base, last)
        for field, labels in [('kills', kills), ('deaths', deaths)]:
            delta = last[field] - base[field]
            if field == 'kills' and delta != labels[name]:
                c['mismatch.'+str(bool(c['teamKills']))+'.'+str(bool(c['strangers']))] += 1
            c['agree.'+field] += delta == labels[name]
            c['positive.'+field] += delta > 0
            c['positiveAgree.'+field] += delta > 0 and delta == labels[name]
        for field in TAGS:
            c['changed.'+field] += last[field] != base[field]
            c['delta.'+field] += last[field]-base[field]

    disable = 'DefuserDisableComplete' in objectives
    roles = {profiles[n]: side for n, side in sides.items() if profiles[n]}
    return split, c, raw['matchID'], raw['roundNumber'], (rows, roles, disable)


def compare_adjacent(current, following, counts):
    """Compare exact profile joins to all other shared profiles in the same pair."""
    rows, roles, disable = current
    next_rows = following[0]
    shared = rows.keys() & next_rows.keys()
    counts['pairs'] += 1
    counts['pairsWithDisable'] += disable
    for player in shared:
        base, last = rows[player]
        target = next_rows[player][0]
        counts['links'] += 1
        if last['fourth'] != target['fourth']:
            counts['fourthGap.' + str(target['fourth'] - last['fourth'])] += 1
            counts[f'fourthGap.{roles[player]}.disable={disable}'] += 1
        if last['score'] != target['score']:
            counts['scoreGap.' + str(target['score'] - last['score'])] += 1
        for field in TAGS:
            counts['carry.' + field] += last[field] == target[field]
            if last[field] == base[field]:
                continue
            counts['testChange.' + field] += 1
            counts['carryChange.' + field] += last[field] == target[field]
            # Limit both arms to the same eligible rows. Solo Custom pairs
            # have no incorrect partner and contribute only to carry above.
            if len(shared) > 1:
                counts['eligible.' + field] += 1
                counts['correct.' + field] += last[field] == target[field]
                for other in shared - {player}:
                    counts['wrongPairs.' + field] += 1
                    counts['coincidence.' + field] += last[field] == next_rows[other][0][field]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--root', type=Path, default=app_paths.resolve_replay_root()[0])
    cli.add_argument('--parser', type=Path, default=app_paths.parser_path())
    args = cli.parse_args()
    totals = defaultdict(Counter)
    rounds = {}
    paths = sorted(args.root.rglob('*.rec')) if args.root.is_dir() else [args.root]
    with ProcessPoolExecutor(3) as pool:
        for split, counts, match, number, rows in pool.map(probe, [(p,args.parser.resolve()) for p in paths]):
            if match is None:
                totals['test' if split == 0 else 'development']['parserFailures'] += 1
                continue
            key = 'test' if split == 0 else 'development'
            totals[key].update(counts)
            if (match, number) in rounds:
                raise ValueError('Duplicate round')
            rounds[match, number] = key, rows
    for (match, number), (key, rows) in rounds.items():
        if (match, number+1) not in rounds:
            continue
        compare_adjacent(rows, rounds[match, number+1][1], totals[key])
    for label, counts in totals.items():
        print(label, counts)


if __name__ == '__main__':
    main()
