"""App consumers of partial parser output. Synthetic rounds only."""
import unittest

import native_tracks
from match_stats import build_match_stats
from round_outcome import STARTING_SCORE_BUILD, previous_score_round, round_winner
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


def legacy_round(number, scores):
    raw = dict(round_fixture([]), codeVersion=7601998, matchID='legacy', roundNumber=number)
    for team, name, score in zip(raw['teams'], ('Blue', 'Orange'), scores):
        team.update(name=name, score=score)
    return raw


class PartialParserOutputTest(unittest.TestCase):
    def assert_unresolved(self, raw):
        self.assertEqual([t['won'] for t in build_round_lab(raw)['teams']], [None, None])
        self.assertIsNone(review_round(raw, 'A')['won'])
        self.assertEqual(build_team_review([raw], 'A')['rounds'][0]['won'], None)
        self.assertIsNone(ReplayLibrary._live_summary(None, None, raw))
        rounds = [{'number': 1}]
        native_tracks._assign_winners(rounds, [raw])
        self.assertIsNone(rounds[0]['winner'])
        self.assertIsNone(round_winner(raw))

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
        self.assertEqual(round_winner(raw), 0)

    def test_legacy_consecutive_scores_reach_match_consumers_even_across_side_swap(self):
        previous, raw = legacy_round(2, (2, 1)), legacy_round(3, (3, 1))
        raw['teams'][0]['role'], raw['teams'][1]['role'] = 'Defense', 'Attack'
        scope = [raw, previous]  # file order need not match the header round order
        rounds = [{}, {}]
        native_tracks._assign_winners(rounds, scope)
        self.assertEqual([r['winner'] for r in rounds], [0, None])
        self.assertEqual([t['won'] for t in _build_rounds(scope, 'A')[0]['roundLab']['teams']],
                         [True, False])
        self.assertTrue(build_team_review(scope, 'A')['rounds'][0]['won'])
        self.assertEqual(build_match_stats(scope, 'A')['summary']['record'],
                         {'wins': 1, 'losses': 0, 'unknown': 1})

    def test_legacy_fallback_rejects_missing_gapped_duplicate_or_unrelated_scores(self):
        previous, raw = legacy_round(2, (2, 1)), legacy_round(3, (3, 1))
        for scope in ([raw], [raw, dict(previous, roundNumber=0)],
                      [raw, previous, previous], [raw, dict(previous, matchID='other')],
                      [raw, dict(previous, codeVersion=7441957)],
                      [dict(raw, matchID=''), dict(previous, matchID='')]):
            with self.subTest(scope=scope):
                rounds = [{} for _ in scope]
                native_tracks._assign_winners(rounds, scope)
                self.assertIsNone(rounds[0]['winner'])
        self.assert_unresolved(legacy_round(3, (1, 0)))
        self.assertIsNone(ReplayLibrary._live_summary(None, None, raw))

    def test_legacy_fallback_rejects_ambiguous_scores_and_team_slots(self):
        raw = legacy_round(3, (3, 1))
        for score in ((0, 0), (3, 1), (2, 0), (2, 2), (None, 1)):
            with self.subTest(score=score):
                self.assertIsNone(round_winner(raw, legacy_round(2, score)))
        swapped = legacy_round(2, (2, 1))
        swapped['teams'][0]['name'], swapped['teams'][1]['name'] = 'Orange', 'Blue'
        self.assertIsNone(round_winner(raw, swapped))

    def test_modern_starts_govern_even_when_zero_or_missing(self):
        previous = dict(legacy_round(0, (1, 0)), codeVersion=STARTING_SCORE_BUILD)
        raw = dict(legacy_round(1, (0, 1)), codeVersion=STARTING_SCORE_BUILD)
        self.assertIsNone(previous_score_round(raw, [previous, raw]))
        self.assertEqual(round_winner(raw, previous), 1)
        raw['teams'][0].update(score=1)
        del raw['teams'][0]['startingScore']
        self.assertIsNone(round_winner(raw, previous))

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
