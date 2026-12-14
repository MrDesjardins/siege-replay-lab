"""App consumers of partial parser output. Synthetic rounds only."""
import unittest

import native_tracks
from match_stats import build_match_stats
from research.native.extract import score_winner
from round_lab import build_round_lab, review_round
from server import ReplayLibrary, _build_rounds
from team_review import build_team_review
from test_review import event, round_fixture


def objective(kind, actor=None):
    row = {'type': {'name': kind}, 'time': '0:30', 'timeInSeconds': 30}
    if actor:
        row['username'] = actor
    return row


def unresolved_round(*feed):
    """What the patched parser writes when no team gained exactly one point."""
    raw = round_fixture(list(feed))
    for team in raw['teams']:
        team.update(startingScore=57, score=60, won=False)
    raw['stats'] = None
    raw['partial'] = {'winner': 'no_unique_score_gain', 'stats': 'scoreboard_roster_mismatch'}
    return raw


class PartialParserOutputTest(unittest.TestCase):
    def assert_unresolved(self, raw):
        self.assertEqual([t['won'] for t in build_round_lab(raw)['teams']], [None, None])
        self.assertIsNone(review_round(raw, 'A')['won'])
        self.assertEqual(build_team_review([raw], 'A')['rounds'][0]['won'], None)
        self.assertIsNone(ReplayLibrary._live_summary(None, None, dict(raw, roundNumber=0)))
        rounds = [{'number': 1}]
        native_tracks._assign_winners(rounds, [raw])
        self.assertIsNone(rounds[0]['winner'])
        self.assertIsNone(score_winner(raw, [0, 0]))

    def test_unresolved_round_stays_unknown(self):
        raw = unresolved_round(event('A', 'X', 120))
        self.assert_unresolved(raw)
        record = build_match_stats([raw], 'A')['summary']['record']
        self.assertEqual(record, {'wins': 0, 'losses': 0, 'unknown': 1})

    def test_parser_flags_and_win_condition_cannot_name_a_winner(self):
        raw = unresolved_round(event('A', 'X', 120))
        raw['teams'][1].update(won=True, winCondition='DisabledDefuser')
        self.assert_unresolved(raw)

    def test_score_overrides_contradictory_parser_flags(self):
        raw = round_fixture([])
        raw['teams'][0].update(won=True)
        raw['teams'][1].update(won=True, winCondition='DefusedBomb')
        self.assertEqual([t['won'] for t in build_round_lab(raw)['teams']], [True, False])
        self.assertTrue(review_round(raw, 'A')['won'])
        self.assertEqual(score_winner(raw, [0, 0]), 0)

    def test_extractor_winner_uses_previous_score_without_starting_score(self):
        raw = {'teams': [{'score': 2}, {'score': 3}]}
        self.assertEqual(score_winner(raw, [2, 2]), 1)
        self.assertIsNone(score_winner(raw, [2, 3]))
        self.assertIsNone(score_winner(raw, [1, 2]))

    def test_extractor_winner_ignores_a_zero_starting_score_after_round_one(self):
        # Parser output before Y9S4: startingScore is 0, not missing.
        def scored(first, second):
            return {'teams': [{'score': first, 'startingScore': 0},
                              {'score': second, 'startingScore': 0}]}

        self.assertEqual(score_winner(scored(1, 0), [0, 0]), 0)
        self.assertEqual(score_winner(scored(3, 1), [2, 1]), 0)
        self.assertEqual(score_winner(scored(2, 3), [2, 2]), 1)
        self.assertIsNone(score_winner(scored(3, 2), [2, 1]))
        self.assertIsNone(score_winner(scored(3, 1), [None, None]))
        # A recorded non-zero starting score still wins over the previous round.
        raw = {'teams': [{'score': 3, 'startingScore': 2}, {'score': 1, 'startingScore': 1}]}
        self.assertEqual(score_winner(raw, [0, 0]), 0)

    def test_anonymous_objective_and_strangers_keep_the_feed(self):
        raw = round_fixture([
            objective('DefuserPlantComplete'),
            objective('DefuserDisableComplete'),
            event('A', 'Stranger', 25),
            event('Stranger', 'B', 20),
        ])
        raw['stats'] = None
        raw['partial'] = {'winCondition': 'objective_actor_unknown', 'offRosterNames': 1}
        events = _build_rounds([raw], 'A')[0]['events']
        self.assertEqual([e['actor'] for e in events], [None, None, 'A', 'Stranger'])
        self.assertEqual([e['target'] for e in events], [None, None, 'Stranger', 'B'])
        lab = build_round_lab(raw)
        self.assertEqual([m['actor'] for m in lab['moments'][:2]], [None, None])
        self.assertEqual([d['victimTeam'] for d in lab['deaths']], [None, 0])
        self.assertIsNone(lab['deaths'][1]['killerTeam'])
        self.assertEqual(review_round(raw, 'A')['kills'], 0)
        build_match_stats([raw], 'A')
        build_team_review([raw], 'A')


if __name__ == '__main__':
    unittest.main()
