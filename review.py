"""Analyze your round context and produce a replay watchlist."""

import argparse
from collections import Counter
import json
from pathlib import Path
from subprocess import CalledProcessError, PIPE, run
import sys

from probe import probe_round
from round_outcome import previous_score_round, round_winner


def round_review(round_data, name, *, previous=None):
    roster = {p['username']: p for p in round_data['players']}
    player = roster[name]
    teams = round_data['teams']
    own = player['teamIndex']
    t = teams[own]
    winner = round_winner(round_data, previous)
    alive = set(roster)
    kills = deaths = 0
    opening = death = None
    personal = []
    last_enemy_kill = None
    for event_index, e in enumerate(round_data.get('matchFeedback') or []):
        kind = e['type']['name']
        if kind not in ('Kill', 'Death'):
            # The countdown can reset at a plant. Do not compute deltas across it.
            if kind in ('DefuserPlantComplete', 'DefuserDisableComplete'):
                last_enemy_kill = None
            continue
        killer = e.get('username') if kind == 'Kill' else None
        victim = e.get('target') if kind == 'Kill' else e.get('username')
        if victim not in alive:
            continue
        clock = e.get('timeInSeconds')
        opponents = killer in roster and roster[killer]['teamIndex'] != roster[victim]['teamIndex']
        before = sum(roster[p]['teamIndex'] == own for p in alive)
        event = {'event_index': event_index, 'clock': e.get('time'), 'killer': killer, 'victim': victim,
                 'alive_before': [before, len(alive) - before]}
        if opponents and opening is None:
            opening = event.copy()
        if killer == name and opponents:
            kills += 1
            personal.append(event)
        if victim == name:
            deaths += 1
            death = event
            personal.append(event)
        if opponents and roster[killer]['teamIndex'] == own and clock is not None:
            last_enemy_kill = clock
        if death is not None and 'answered_by' not in death and opponents and victim == death['killer'] and death is not event:
            # Report the later kill and clock, not a spatial trade claim. This is
            # feed order, not a timed trade: the Coaching rule is 5 s and Aim's
            # duel rule is 3 s, and neither is applied here.
            death['answered_by'] = {
                'player': killer,
                'clock': e.get('time'),
                'event_index': event_index,
                'rule': 'feed order; no elapsed-time window',
            }
        if victim == name and last_enemy_kill is not None and clock is not None:
            gap = last_enemy_kill - clock
            if 0 <= gap <= 10:
                event['seconds_since_team_kill'] = gap
        alive.remove(victim)
    # The header's roundNumber already advances through overtime.
    result = {'round': round_data['roundNumber'] + 1,
            'site': round_data.get('site'), 'side': t.get('role') or 'Unknown',
            'operator': player['operator']['name'],
            'attack_spawn': player.get('spawn') if t.get('role') == 'Attack' else None,
            'score': [t['score'], teams[1 - own]['score']],
            'won': winner == own if winner is not None else None,
            'kills': kills, 'deaths': deaths, 'opening': opening, 'personal': personal}
    result['insights'] = encounter_insights(result, name)
    return result


def encounter_insights(round_data, name):
    """Describe verified event context and leave unobserved causes as questions."""
    insights = []
    personal = round_data['personal']
    opening = round_data['opening']
    for event in personal:
        own, opponents = event['alive_before']
        death = event['victim'] == name
        if death and any(k['killer'] == name and k['victim'] == event['killer'] and
                         k['clock'] is not None and k['clock'] == event['clock'] for k in personal):
            code, label = 'mutual_elimination', 'Mutual elimination'
            fact = 'You and this opponent eliminated each other at the same displayed second.'
            question = 'From your POV, what exposed you to return fire and what cover was available?'
        elif opening and event['event_index'] == opening['event_index']:
            code, label = 'opening_duel', 'First enemy elimination'
            fact = f'You {"were the victim of" if death else "secured"} the first enemy elimination ({own}v{opponents} before it).'
            question = 'What confirmed the opponent’s position, and could a teammate cover the same angle?'
        elif death and own > opponents:
            code, label = 'advantage_death', 'Death with a player advantage'
            fact = f'Your team had a {own}v{opponents} advantage immediately before your death.'
            question = 'What did your team need from this fight? Could you hold cover, wait for support, or play the objective?'
        elif not death and opponents == 1:
            code, label = 'last_opponent', 'Last opponent eliminated'
            fact = f'You eliminated the last opponent counted in the feed ({own}v1 before it).'
            question = 'What helped you close the duel? Check what you knew, the angle you held, and how you used cover.'
        else:
            code, label = 'personal_elimination', 'Personal elimination event'
            fact = f'The decoded player count immediately beforehand was {own}v{opponents}.'
            question = 'Check your route, last confirmed intel, and whether a teammate could support the fight.'
        insights.append({'code': code, 'label': label, 'fact': fact, 'review_question': question,
                         'event_index': event['event_index'], 'clock': event['clock'], 'source': 'decoded_kill_feed'})
    return insights


def text_review(name, rounds):
    lines = [f'# Replay review: {name}', '', 'Clocks are the in-game countdown. Player counts come from decoded eliminations.', '']
    for side in dict.fromkeys(r['side'] for r in rounds):
        group = [r for r in rounds if r['side'] == side]
        results = Counter(r['won'] for r in group)
        lines.append(f"- {side}: {sum(r['kills'] for r in group)} kills, {sum(r['deaths'] for r in group)} deaths; "
                     f"round record {results[True]}–{results[False]}" + (f" ({results[None]} unknown)." if results[None] else '.'))
    for r in rounds:
        outcome = {True: 'Won', False: 'Lost', None: 'Outcome unknown'}[r['won']]
        lines.extend(['', f"## R{r['round']} — {r['operator']} · {r['side']} · {r['site']}", '',
                      f"{outcome} · {r['score'][0]}–{r['score'][1]} running score."])
        if r['attack_spawn']:
            lines.append(f"Attack spawn: {r['attack_spawn']}.")
        for e in r['personal']:
            death = e['victim'] == name
            action = f"Died to {e['killer']}" if death and e['killer'] else 'Died' if death else f"Eliminated {e['victim']}"
            own, enemy = e['alive_before']
            lines.append(f"- **{e['clock']}** — {action} ({own}v{enemy} just before).")
            if death:
                if r['opening'] and e['victim'] == r['opening']['victim']:
                    lines.append('  - First enemy elimination. Rewatch your first contact: what info and teammate line of sight did you have?')
                elif any(k['killer'] == name and k['victim'] == e['killer'] and k['clock'] == e['clock'] for k in r['personal']):
                    lines.append('  - Mutual elimination at the same displayed second. Rewatch how you took the fight.')
                elif 'seconds_since_team_kill' in e:
                    lines.append(f"  - Your team had just gained a kill ({e['seconds_since_team_kill']}s earlier on the round clock). Rewatch whether cover or a teammate could have helped here.")
                else:
                    lines.append('  - Rewatch the approach: route, last source of intel, and whether a teammate could cover the fight.')
                if 'answered_by' in e:
                    a = e['answered_by']
                    lines.append(f"  - {a['player']} later killed your killer at {a['clock']}.")
            elif own == 1 and enemy == 1:
                lines.append('  - Last opponents standing in the decoded feed. Rewatch what helped you win the duel.')
    lines.extend(['', 'The kill feed cannot verify routes, crosshair placement, intel use or teammate spacing. Review those from the player POV.'])
    return '\n'.join(lines) + '\n'


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('replay', type=Path, help='Match folder containing .rec files')
    ap.add_argument('--player', help='Exact username (default: recording player)')
    ap.add_argument('--parser', type=Path, default=Path(__file__).with_name('r6d.exe'))
    ap.add_argument('--out', type=Path)
    ap.add_argument('--probe', action='store_true', help='Scan decompressed rounds for research leads')
    args = ap.parse_args()
    files = sorted(p for p in args.replay.glob('*.rec') if p.is_file())
    if not files:
        ap.error('No .rec files found in the match folder')
    if not args.parser.is_file():
        ap.error('Parser not found; see README for build instructions or pass --parser')
    out = args.out or Path(__file__).parent / 'out' / args.replay.name
    out.mkdir(parents=True, exist_ok=True)
    pairs = []
    try:
        for file in files:
            process = run([str(args.parser.resolve()), str(file.resolve())], check=True, stdout=PIPE)
            pairs.append((file, json.loads(process.stdout)))
        first = pairs[0][1]
        profile = first.get('recordingProfileID')
        key = first.get('recordingPlayerID')
        name = args.player or next((p['username'] for p in first['players']
                                    if (profile and profile == p.get('profileID')) or (key and key == p.get('id'))), None)
        if not name:
            ap.error('Recording player is unknown; pass --player')
        absent = [p.name for p, r in pairs if name not in {x['username'] for x in r['players']}]
        if absent:
            ap.error(f'{name} is absent from the decoded roster in: {", ".join(absent)}')
        raw_rounds = [r for _, r in pairs]
        rounds = [round_review(r, name, previous=previous_score_round(r, raw_rounds)) for r in raw_rounds]
        write_json(out / 'match.json', {'rounds': [r for _, r in pairs]})
        write_json(out / 'review.json', {'player': name, 'rounds': rounds})
        (out / 'review.md').write_text(text_review(name, rounds), encoding='utf-8')
        if args.probe:
            inventories = []
            for file, r in pairs:
                print(f'Probing {file.name}', file=sys.stderr)
                inventories.append({'file': file.name, 'code_version': r['codeVersion'],
                                    **probe_round(args.parser.resolve(), file.resolve(), r['players'], out / 'raw')})
            write_json(out / 'probe.json', {'status': 'unverified; byte offsets are not timestamps', 'rounds': inventories})
    except CalledProcessError as exc:
        ap.exit(1, f'Parser exited with status {exc.returncode}.\n')
    except (OSError, ValueError) as exc:
        ap.exit(1, f'{exc}\n')
    print(out / 'review.md')


if __name__ == '__main__':
    main()
