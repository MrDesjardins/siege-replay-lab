import unittest

from review import round_review


def event(actor, victim, seconds):
    return {'type': {'name': 'Kill'}, 'username': actor, 'target': victim,
            'timeInSeconds': seconds, 'time': f'{seconds // 60}:{seconds % 60:02}'}


def round_fixture(events):
    return {'roundNumber': 0, 'site': 'Site', 'teams': [
        {'role': 'Attack', 'startingScore': 0, 'score': 1, 'won': False},
        {'role': 'Defense', 'startingScore': 0, 'score': 0, 'won': True}],
        'players': [{'username': name, 'teamIndex': team, 'operator': {'name': name}}
                    for name, team in [('A', 0), ('B', 0), ('X', 1), ('Y', 1)]],
        'matchFeedback': events}


class ReviewTest(unittest.TestCase):
    def test_overtime_counter_does_not_skip_round_numbers(self):
        source = round_fixture([])
        for index, overtime, expected in ((6, 0, 7), (7, 1, 8), (8, 2, 9)):
            source.update(roundNumber=index, overtimeRoundNumber=overtime)
            self.assertEqual(round_review(source, 'A')['round'], expected)

    def test_same_round_reframes_evidence_for_each_player(self):
        source = round_fixture([event('X', 'B', 130), event('A', 'X', 110), event('A', 'Y', 100)])
        a = round_review(source, 'A')
        x = round_review(source, 'X')
        self.assertTrue(a['won'])
        self.assertFalse(x['won'])
        self.assertEqual([e['alive_before'] for e in a['personal']], [[1, 2], [1, 1]])
        self.assertEqual(a['insights'][-1]['code'], 'last_opponent')
        self.assertEqual(x['insights'][0]['code'], 'opening_duel')
        self.assertEqual(x['insights'][1]['code'], 'advantage_death')

    def test_encounters_retain_feed_order_when_countdown_resets(self):
        source = round_fixture([event('A', 'Y', 10), {'type': {'name': 'DefuserPlantComplete'}},
                                event('X', 'A', 43), event('B', 'X', 42)])
        r = round_review(source, 'A')
        self.assertEqual([e['event_index'] for e in r['personal']], [0, 2])
        self.assertNotIn('seconds_since_team_kill', r['personal'][1])
        self.assertEqual(
            r['personal'][1]['answered_by'],
            {'player': 'B', 'clock': '0:42', 'event_index': 3,
             'rule': 'feed order; no elapsed-time window'},
        )

    def test_no_spatial_claims_for_mutual_elimination(self):
        r = round_review(round_fixture([event('A', 'X', 100), event('X', 'A', 100)]), 'A')
        self.assertEqual(r['insights'][-1]['code'], 'mutual_elimination')
        self.assertEqual(r['insights'][-1]['source'], 'decoded_kill_feed')


if __name__ == '__main__':
    unittest.main()
