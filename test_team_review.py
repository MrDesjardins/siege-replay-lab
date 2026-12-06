import unittest

from team_review import build_team_review
from test_review import event, round_fixture


class TeamReviewTest(unittest.TestCase):
    def test_same_round_shows_opponent_view_and_ignores_teamkill_for_first_pick(self):
        raw = round_fixture([event('B', 'A', 160), event('Y', 'B', 132)])
        team = build_team_review([raw], 'A')['rounds'][0]
        enemy = build_team_review([raw], 'X')['rounds'][0]
        self.assertEqual((team['openingSide'], enemy['openingSide']), ('enemy', 'own'))
        self.assertEqual(team['opening']['event_index'], 1)
        self.assertEqual(team['enemyRoster'], enemy['ownRoster'])
        self.assertEqual((team['won'], enemy['won']), (True, False))

    def test_unknown_outcome_and_missing_roster_do_not_become_loss(self):
        absent = round_fixture([])
        absent['players'].pop(0)
        unknown = round_fixture([])
        unknown['roundNumber'] = 7
        unknown['overtimeRoundNumber'] = 1
        unknown['teams'][0]['score'] = 0
        data = build_team_review([absent, unknown], 'A')['rounds']
        self.assertEqual(len(data), 1)
        self.assertEqual((data[0]['roundIndex'], data[0]['number']), (1, 8))
        self.assertIsNone(data[0]['won'])
        self.assertIsNone(data[0]['openingSide'])

    def test_follow_up_preserves_source_order_even_after_clock_reset(self):
        raw = round_fixture([event('A', 'X', 8), {'type': {'name': 'DefuserPlantComplete'}},
                             event('A', 'X', 48), event('Y', 'A', 46)])
        result = build_team_review([raw], 'A')['rounds'][0]
        self.assertEqual(result['followUp'], {'event_index': 3, 'clock': '0:46', 'killer': 'Y',
                                             'victim': 'A', 'side': 'enemy'})
