"""Exercise an already-running local Replay Lab service against a real match."""

import argparse
import json
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('match', help='Exact saved match folder name')
    parser.add_argument('--url', default='http://127.0.0.1:8765')
    parser.add_argument('--expect-rounds', type=int)
    parser.add_argument('--expect-players', type=int, default=10)
    args = parser.parse_args()

    def fetch(path, payload=None):
        body = None if payload is None else json.dumps(payload).encode()
        req = Request(args.url.rstrip('/') + path, data=body,
                      headers={'Content-Type': 'application/json'} if body else {})
        with urlopen(req, timeout=180) as response:
            return json.load(response)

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


if __name__ == '__main__':
    main()
