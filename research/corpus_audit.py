"""Audit a saved replay library, retaining partial results when a round fails."""

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import struct
from subprocess import run, SubprocessError
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from probe import inventory
from review import round_review


def audit(root, parser, probe):
    coverage = Counter()
    builds = defaultdict(Counter)
    events = Counter()
    sites = defaultdict(Counter)
    player_sides = defaultdict(Counter)
    errors, matches = [], []
    for folder in sorted(root.iterdir()):
        if not folder.is_dir():
            continue
        files = sorted(p for p in folder.glob('*.rec') if p.is_file())
        if not files:
            continue
        coverage['matches'] += 1
        match = {'folder': folder.name, 'files': len(files), 'rounds': [], 'last_score': None}
        matches.append(match)
        for file in files:
            coverage['round_files'] += 1
            try:
                call = run([str(parser), str(file)], check=True, capture_output=True, timeout=90)
                data = json.loads(call.stdout)
                roster = data['players']
                teams = data['teams']
            except (OSError, ValueError, KeyError, SubprocessError) as exc:
                errors.append({'file': file.name, 'stage': 'decode', 'error': str(exc),
                               'stderr': (getattr(exc, 'stderr', None) or b'').decode(errors='replace')[-1500:]})
                continue
            coverage['decoded'] += 1
            build = f"{data['gameVersion']} / {data['codeVersion']}"
            builds[build]['rounds'] += 1
            builds[build]['ten_player_rounds'] += len(roster) == 10
            code = data['map']['name']
            sites[code][data.get('site') or '(unknown)'] += 1
            event_list = data.get('matchFeedback') or []
            events.update(e['type']['name'] for e in event_list)
            starts = [t['startingScore'] for t in teams]
            ends = [t['score'] for t in teams]
            gains = [end - start for start, end in zip(starts, ends)]
            builds[build]['unambiguous_score_deltas'] += sorted(gains) == [0, 1]
            builds[build]['ambiguous_won_flags'] += sum(bool(t['won']) for t in teams) != 1
            by_name = {p['username']: p for p in roster}
            for e in event_list:
                if e['type']['name'] != 'DefuserPlantComplete':
                    continue
                builds[build]['plant_events'] += 1
                actor = by_name.get(e.get('username'))
                if actor and teams[actor['teamIndex']].get('role') == 'Defense':
                    builds[build]['plants_attributed_to_defender'] += 1
            recorder = next((p for p in roster if data.get('recordingProfileID') and
                             p.get('profileID') == data['recordingProfileID']), None)
            if recorder is None:
                recorder = next((p for p in roster if data.get('recordingPlayerID') and
                                 p.get('id') == data['recordingPlayerID']), None)
            entry = {'file': file.name, 'build': build, 'map_label': code, 'site': data.get('site')}
            match['rounds'].append(entry)
            if recorder:
                name = recorder['username']
                review = round_review(data, name)
                entry['recording_player'] = name
                entry['review'] = review
                last = review['score']
                match['last_score'] = last
                counters = player_sides[(name, review['side'])]
                counters.update({'rounds': 1, 'rounds_with_known_result': review['won'] is not None,
                                 'rounds_won': review['won'] is True,
                                 'kills': review['kills'], 'deaths': review['deaths'],
                                 'opening_kills': bool(review['opening'] and review['opening']['killer'] == name),
                                 'opening_deaths': bool(review['opening'] and review['opening']['victim'] == name),
                                 'opening_pick_rounds_known': bool(review['won'] is not None and review['opening'] and review['opening']['killer'] == name),
                                 'opening_pick_rounds_won': bool(review['won'] and review['opening'] and review['opening']['killer'] == name)})
                for event in review['personal']:
                    if event['victim'] == name:
                        own, enemy = event['alive_before']
                        counters['deaths_while_' + ('ahead' if own > enemy else 'behind' if own < enemy else 'tied')] += 1
            else:
                coverage['unknown_recording_player'] += 1
            if probe and recorder:
                try:
                    with TemporaryDirectory() as tmp:
                        dump = Path(tmp) / 'round.bin'
                        run([str(parser), '-p', '-o', str(dump), str(file)], check=True,
                            capture_output=True, timeout=90)
                        raw = dump.read_bytes()
                    marks = inventory(raw, [recorder])
                    pattern = struct.pack('<fQ', 1.0, recorder['id']) if recorder.get('id') else None
                    first = raw.find(b'\x1f\x07\xef\xc9\x04', 1024)
                    last = marks['last_clock_signature_offset']
                    entry['probe'] = {'clock_hits': marks['clock_signature_hits'],
                                      'tail_candidates': len(marks['players'][0]['unverified_tail_vectors']),
                                      'raw_anchor_hits_between_clock_signatures': (
                                          raw.count(pattern, first, last) if pattern and last and 0 <= first < last else None)}
                except (OSError, SubprocessError) as exc:
                    errors.append({'file': file.name, 'stage': 'probe', 'error': str(exc)})
        print(f"{folder.name}: {len(match['rounds'])}/{len(files)} decoded", file=sys.stderr)
    return {'coverage': dict(coverage), 'builds': dict(builds), 'event_counts': dict(events),
            'map_sites': dict(sites), 'recording_players_by_side': [
                {'player': name, 'side': side, **counts} for (name, side), counts in sorted(player_sides.items())],
            'errors': errors, 'matches': matches}


def main():
    project = Path(__file__).resolve().parents[1]
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('root', type=Path)
    ap.add_argument('--parser', type=Path, default=project / 'r6d.exe')
    ap.add_argument('--out', type=Path, default=project / 'out' / 'corpus_audit.json')
    ap.add_argument('--probe', action='store_true', help='Repeat a limited raw signature check for the recorder')
    args = ap.parse_args()
    if not args.root.is_dir() or not args.parser.is_file():
        ap.error('Replay root or parser was not found')
    report = audit(args.root.resolve(), args.parser.resolve(), args.probe)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(args.out)


if __name__ == '__main__':
    main()
