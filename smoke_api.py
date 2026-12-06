"""Exercise an already-running local Replay Lab service against a real match."""

import argparse
import json
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('match', nargs='?', help='Exact saved match folder name')
    parser.add_argument('--url', default='http://127.0.0.1:8765')
    parser.add_argument('--expect-rounds', type=int)
    parser.add_argument('--expect-players', type=int, default=10)
    parser.add_argument('--aim', action='store_true',
                        help='Also check every /api/aim/* route against the stored aim data')
    parser.add_argument('--aim-players', type=int, default=3,
                        help='How many stored players to check in --aim mode (default 3)')
    args = parser.parse_args()
    if not args.match and not args.aim:
        parser.error('give a match folder name and/or --aim')

    def fetch(path, payload=None):
        body = None if payload is None else json.dumps(payload).encode()
        req = Request(args.url.rstrip('/') + path, data=body,
                      headers={'Content-Type': 'application/json'} if body else {})
        with urlopen(req, timeout=180) as response:
            return json.load(response)

    if args.aim:
        smoke_aim(fetch, args.aim_players)
    if not args.match:
        return

    matches = fetch('/api/matches')['matches']
    match = next(m for m in matches if m['name'] == args.match)
    route = '/api/matches/' + quote(match['id'], safe='')
    expected_rounds = args.expect_rounds or len(match['files'])
    partial = fetch(route + '/decode', {'files': [match['files'][0]]})
    assert len(partial['rounds']) == 1, 'Selecting one file should decode one round'
    selected = fetch(route + '/decode', {'files': match['files']})
    assert len(selected['players']) == args.expect_players
    assert len(selected['rounds']) == expected_rounds
    for name in selected['players']:
        review = fetch(route + '/review?' + urlencode({'player': name}))
        assert review['player'] == name
        assert len(review['rounds']) == expected_rounds
        for round_data in review['rounds']:
            events = {e['event_index'] for e in round_data['personal']}
            assert all(i['event_index'] in events for i in round_data['insights'])
    print(f'Passed subset selection and {expected_rounds} rounds for all {len(selected["players"])} players.')


def smoke_aim(fetch, max_players):
    from urllib.error import HTTPError

    status = fetch('/api/aim/status')
    assert not status['importing'], 'an aim import is still running'
    assert status['matchesStored'] > 0, 'nothing imported; POST /api/aim/import {"all": true} first'
    assert isinstance(status['pending'], list) and isinstance(status['lastErrors'], list)
    players = sorted(status['players'], key=lambda p: p['name'] != status['defaultPlayer'])
    kpi_keys = {'duel_win', 'headshot_rate', 'facing_at_death', 'abs_horizontal_error_deg',
                'time_to_align_ms', 'opening_duel_win'}
    checked = 0
    for player in players[:max_players]:
        name = player['name']
        query = urlencode({'player': player['profileId'] or name})
        overview = fetch('/api/aim/overview?' + query)
        assert overview['player'] == name
        assert {k['key'] for k in overview['kpis']} == kpi_keys
        assert all(k['minN'] == overview['thresholds']['kpiMinN'] for k in overview['kpis'])
        assert all(p['n'] <= 20 and p['matchId'] and p['engagementId'] for k in overview['kpis'] for p in k['rolling'])
        for item in overview['recent']:
            detail = fetch('/api/aim/matches/' + quote(item['matchId'], safe='') + '?'
                           + query)
            assert detail['player'] == name
            assert detail['match']['validation'] == item['validation']
            assert all(e['excluded'] == (not r['validated']) for r in detail['rounds'] for e in r['engagements'])
            ids = [e['id'] for r in detail['rounds'] for e in r['engagements']]
            for feedback in detail['feedback']:
                assert set(feedback['engagementIds']) <= set(ids), feedback
            if ids:
                engagement = fetch(f'/api/aim/engagements/{ids[0]}')
                assert engagement['engagement']['id'] == ids[0]
                assert engagement['actors'] and engagement['actors'][0]['role'] == 'player'
                assert {'eventClass', 'playerDeathT', 'enemyDeathT', 'playerProfileId'} <= engagement['engagement'].keys()
            checked += 1
    maps = []
    for slug in ('coastline', 'bank', 'clubhouse', 'chalet', 'kanal', 'oregon', 'lair'):
        try:
            geometry = fetch('/api/aim/map3d/' + slug)
            assert geometry['map'] == slug
            maps.append(slug)
        except HTTPError as exc:
            assert exc.code == 404, f'map3d {slug}: HTTP {exc.code}'
    print(f'Aim: {status["matchesStored"]} stored matches; checked {checked} match views for '
          f'{min(len(players), max_players)} players; map geometry for {maps or "no maps"}.')


if __name__ == '__main__':
    main()
