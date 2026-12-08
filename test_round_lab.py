import unittest

from round_lab import build_round_lab, review_round
from test_review import event, round_fixture


class RoundLabTest(unittest.TestCase):
    def test_all_roster_members_and_turning_point_source_links(self):
        plant = {'type': {'name': 'DefuserPlantComplete'}, 'username': 'X', 'time': '0:45'}
        raw = round_fixture([event('A', 'X', 120), event('Y', 'B', 100), plant, event('A', 'Y', 35)])
        lab = build_round_lab(raw)
        self.assertEqual([p['name'] for p in lab['players']], ['A', 'B', 'X', 'Y'])
        self.assertEqual([t['won'] for t in lab['teams']], [True, False])
        self.assertEqual([m['index'] for m in lab['moments']], [0, 1, 2, 3])
        self.assertEqual(lab['moments'][1]['tags'], ['Numbers evened'])
        self.assertEqual(lab['moments'][1]['after'], [1, 1])
        self.assertIsNone(lab['moments'][2]['actor'])
        self.assertEqual(lab['moments'][3]['tags'], ['Last opponent eliminated'])
        self.assertEqual([i['event_index'] for i in lab['players'][0]['insights']], [0, 3])

    def test_moments_convert_the_countdown_and_plant_reset_to_elapsed_time(self):
        plant = {'type': {'name': 'DefuserPlantComplete'}, 'username': 'X', 'time': '2:15', 'timeInSeconds': 135}
        raw = round_fixture([event('A', 'X', 150), plant, event('A', 'Y', 30)])
        lab = build_round_lab(raw)
        self.assertEqual([m.get('t') for m in lab['moments']], [75.0, 90.0, 105.0])

    def test_missing_starting_score_keeps_summary_but_result_unknown(self):
        raw = round_fixture([event('A', 'X', 120)])
        del raw['teams'][0]['startingScore']
        self.assertEqual([t['won'] for t in build_round_lab(raw)['teams']], [None, None])
        self.assertEqual(review_round(raw, 'A')['kills'], 1)
        self.assertIsNone(review_round(raw, 'A')['won'])
        self.assertNotIn('startingScore', raw['teams'][0])
