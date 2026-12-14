"""Saved-file evidence audit for build 10050079. No replay writes or player identifiers in output."""
import argparse
from bisect import bisect_right
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess

from research.recording_coverage import count_records

import app_paths
from research.native import extract as ex, player_health as hp, weapon_ammo
from research.replay_inventory import inspect_header


def roster(raw, count):
    teams = raw['teams']
    players = raw['players']
    sides = {p['username']: teams[p['teamIndex']]['role'] for p in players}
    groups = Counter()
    count['strangers'] += bool(ex.feed_strangers(raw))
    count['missingSettings'] += not raw.get('gmSettings')
    for p in players:
        side = sides[p['username']]
        spawn = p.get('spawn')
        count[side + 'Rows'] += 1
        if spawn:
            count[side + 'Labels'] += 1
            count[side + 'Site'] += spawn == raw.get('site')
            if side == 'Attack':
                groups[spawn] += 1
        if p.get('roleName'):
            initial = re.sub('[^a-z0-9]', '', p['roleName'].casefold())
            final = re.sub('[^a-z0-9]', '', p['operator']['name'].casefold())
            count[side+'RoleMismatch'] += initial != final
            count[side+'RoleKnown'] += 1
            count['roleRows'] += 1
            count['roleExact'] += p['roleName'].casefold() == p['operator']['name'].casefold()
    count['multipleSpawnGroups'] += len(groups) > 1
    count['sharedSpawn'] += any(n > 1 for n in groups.values())
    count['attackRound'] += bool(groups)
    gains = [i for i, t in enumerate(teams) if t['score'] > t['startingScore']]
    if len(gains) == 1:
        count['oneGain'] += 1
        count['bothWon'] += all(t['won'] for t in teams)
        for i, team in enumerate(teams):
            if team.get('winCondition'):
                count[team['winCondition'] + ('Agree' if i == gains[0] else 'Conflict')] += 1
    kills, deaths, heads = Counter(), set(), Counter()
    for e in raw.get('matchFeedback') or []:
        kind, actor = e['type']['name'], e.get('username')
        if kind == 'Kill':
            kills[actor] += 1
            heads[actor] += bool(e.get('headshot'))
            deaths.add(e.get('target'))
        elif kind == 'Death':
            deaths.add(actor)
        else:
            count[kind + '.' + str(sides.get(actor))] += 1
    for s in raw['stats'] or []:
        n = s['username']
        count['stats'] += 1
        count['statConflict'] += (kills[n], n in deaths, heads[n]) != (s['kills'], s['died'], s['headshots'])
        if s.get('1vX'):
            count['1vX'] += 1
            count['1vXBothWon'] += all(t['won'] for t in teams)


def native(stream, frames, raw, fit, count):
    players = raw['players']
    names = {p['id']: p['username'] for p in players}
    pos, devices, kinds, votes, desc, yaw, pitch, stance = ex.scan_records(
        stream, frames, pitch=True, stance=True)
    handles = ex.pawn_handles(kinds)
    owners = ex.unique_owner_map(handles, votes, names)
    count['uniquePawns'] += len(owners)
    count['roster'] += len(players)
    count['deviceHandles'] += len(devices)
    count['movingCandidates'] += sum(
        len(rows) >= 10 and any(max(col) - min(col) >= 1.5 for col in zip(*[r[1:3] for r in rows]))
        for rows in devices.values())
    for h in owners:
        count['stancePawns'] += any(v is not None for v in stance.get(h, {}).values())
    count['strict'] += ex.clock_validated(fit)
    if not {'prep', 'action'}.issubset(fit['phase']) or ex.has_extended_custom_clock(stream, raw, fit['anchors']):
        return
    count['pairedPhases'] += 1
    def sec(t):
        return t * fit['a'] + fit['b']
    for h in owners:
        track = [(sec(t), *xyz) for t, *xyz in ex.merge_poses(pos.get(h, []), ex.PAWN_PREF)]
        headings = [(sec(t), *v) for t, v in yaw.get(h, {}).items()]
        angles = {sec(t): v for t, v in pitch.get(h, {}).items()}
        full = ex.full_rate(track, headings, angles)
        for key, total, col in [('pitch', sum(t >= 0 for t in angles), 7),
                                ('yaw', sum(row[0] >= 0 for row in headings), 4)]:
            missing = total - sum(row[col] is not None for row in full)
            count[key] += total
            count[key + 'Lost'] += missing
            count[key + 'Affected'] += missing > 0
        count['testedPawns'] += 1
    for row in hp.inspect(stream, frames, players):
        if row['region'] == 'tail':
            count['hpTail'] += 1
            count['hpOwned'] += row['player'] is not None
            count['hpJoined'] += row['player'] is not None and 'snapshotTick' in row
    coverage = weapon_ammo.tracks(stream, frames, raw, time_for_tick=sec, anchors=fit['anchors'])['coverage']
    for key in ('entities', 'owned', 'samples'):
        count['counter.' + key] += coverage[key]


def compare_feed(raw, stream, frames, groups, anchors, times, count):
    packets = ex.parse_feed(stream, frames, [p['username'] for p in raw['players']])
    starts = [g[0] for g in groups]
    differences = []
    for _, event, kind, _, _, off, _ in ex.death_feed(raw.get('matchFeedback') or [], packets):
        if kind != 'kill':
            continue
        count['kills'] += 1
        if off is None:
            continue
        count['matched'] += 1
        bracket = ex.packet_bracketed(off, anchors)
        count['bracket'] += bracket
        i = bisect_right(starts, off)-1
        if i < 0 or off + len(ex.FEED_MAGIC) > groups[i][1]:
            continue
        count['insideGroup'] += 1
        _, _, _, tick, _, ms = groups[i]
        count['labelEqual'] += event.get('timeInSeconds') == ms//1000
        if bracket:
            estimated = ex.tick_at_offset(anchors, off)
            if estimated is not None and 0 <= estimated <= len(times)-1:
                lo = int(estimated)
                hi = min(lo+1, len(times)-1)
                projected = times[lo] + (estimated-lo)*(times[hi]-times[lo])
                differences.append(abs(projected-times[tick]))
    return differences


def audit(job):
    path, parser, deep = job
    fields, times = inspect_header(path)
    result = subprocess.run([parser, path], capture_output=True, timeout=90)
    raw = json.loads(result.stdout) if result.returncode == 0 else None
    stream = ex.load_stream(path)
    frames = ex.find_frames(stream)
    anchors = ex.parse_anchors(stream)
    fit = ex.clock_fit(anchors)
    count = Counter(files=1, parsed=int(bool(raw)), anchors=len(anchors), frames=len(frames))
    if raw:
        roster(raw, count)
        if deep and frames:
            native(stream, frames, raw, fit, count)
    tail = ex.frame_end(stream, frames)
    if deep:
        types, sizes = Counter(), Counter()
        for offset, _, size in frames:
            n, covered, overlap = count_records(stream, offset+14, offset+12+size, types, sizes)
            count['payload'] += size - 2
            count['envelopes'] += n
            count['covered'] += covered
            count['overlap'] += overlap
        count.update({'type.'+k: v for k, v in sizes.items()})
        tags = Counter(m[1].hex() for m in re.finditer(
            rb'\x23.{4}\x00{4}(.{4})\x04.{4}', stream[tail:], re.S))
        count.update({'tag.'+k: v for k, v in tags.items()})
    pairs = hp.countdown_pairs(stream, tail)
    groups = hp.timer_groups(stream, tail, {r for _, r, _ in pairs}, {t for _, t, _ in frames})
    for label, hexcode in [('opSwap', '22a9260be4'), ('score', 'ecda4f80'),
                           ('assists', '4d737f9e'), ('scoreKills', '1cd2b19d')]:
        count['signature.' + label] = stream.count(bytes.fromhex(hexcode))
    differences = compare_feed(raw, stream, frames, groups, anchors, times, count) if raw else []
    count['msGroups'] = len(groups)
    count['msExact'] = sum(t == snap for _, _, _, t, snap, _ in groups)
    count['tailBytes'] = len(stream) - tail
    count['streamBytes'] = len(stream)
    duration = (int(fields['endtime'][0]) - int(fields['starttime'][0])) / 1000
    return dict(mode=fields['matchtype'][0], split=hashlib.sha256(fields['id'][0].encode()).digest()[0] % 3,
                packetDifferences=differences, rows=len(times), drift=duration-times[-1], counts=count,
                valid=ex.clock_validated(fit), reset=fit['reset'],
                anchors=[[t, s, times[t], phase] for (_, t, s), phase in zip(anchors, fit['phase'])],
                groups=[[t, ms, times[t], times[snap]] for _, _, _, t, snap, ms in groups])


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--root', type=Path, default=app_paths.resolve_replay_root()[0])
    cli.add_argument('--parser', type=Path, default=app_paths.parser_path())
    cli.add_argument('--deep', action='store_true')
    cli.add_argument('--workers', type=int, default=2)
    args = cli.parse_args()
    paths = sorted(args.root.rglob('*.rec')) if args.root.is_dir() else [args.root]
    with ProcessPoolExecutor(args.workers) as pool:
        for row in pool.map(audit, [(p, args.parser.resolve(), args.deep) for p in paths]):
            print(json.dumps(row, separators=(',', ':')), flush=True)
