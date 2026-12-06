"""Tests for the pure match statistics and pivotal-event selector.

Run with ``python -m unittest -v test_match_stats``.
"""

import json
import unittest
from pathlib import Path

from match_stats import LATE_ROUND_SECONDS, MatchStatsError, build_match_stats

PLAYERS = [
    ('A1', 0),
    ('A2', 0),
    ('A3', 0),
    ('A4', 0),
    ('A5', 0),
    ('X1', 1),
    ('X2', 1),
    ('X3', 1),
    ('X4', 1),
    ('X5', 1),
]


def clock(seconds):
    return f'{seconds // 60}:{seconds % 60:02}'


def kill(actor, victim, seconds=100, headshot=True):
    event = {
        'type': {'name': 'Kill', 'id': 0},
        'username': actor,
        'target': victim,
        'time': clock(seconds),
        'timeInSeconds': seconds,
    }
    if headshot is not None:
        event['headshot'] = headshot
    return event


def planted(seconds=90):
    return {
        'type': {'name': 'DefuserPlantComplete', 'id': 3},
        'time': clock(seconds),
        'timeInSeconds': seconds,
    }


def raw_round(
    events,
    *,
    round_number=0,
    overtime=0,
    site='Site',
    attack_team=0,
    scores=(1, 0),
    players=None,
    operators=None,
):
    players = players or PLAYERS
    operators = operators or {}
    roles = ['Attack', 'Defense'] if attack_team == 0 else ['Defense', 'Attack']
    return {
        'roundNumber': round_number,
        'overtimeRoundNumber': overtime,
        'site': site,
        'map': {'name': 'Fixture Map'},
        'teams': [
            {'role': roles[0], 'startingScore': 0, 'score': scores[0]},
            {'role': roles[1], 'startingScore': 0, 'score': scores[1]},
        ],
        'players': [
            {
                'username': name,
                'teamIndex': team,
                'operator': {'name': operators.get(name, 'Op' + name)},
            }
            for name, team in players
        ],
        'matchFeedback': list(events),
    }


def stats(rounds, player='A1'):
    return build_match_stats(rounds, player)


def candidate_pairs(result):
    return [(item['roundIndex'], item['eventIndex']) for item in result['pivotal']['all']]


class CountingAndRateTest(unittest.TestCase):
    def test_enemy_combat_and_headshot_eligibility(self):
        rounds = [
            raw_round(
                [
                    kill('A1', 'X1', 120, True),
                    kill('A1', 'A2', 110, True),
                    kill('A1', 'X2', 100, False),
                    kill('A1', 'X3', 90, None),
                    kill('X4', 'A1', 80, True),
                ]
            )
        ]
        result = stats(rounds)
        summary = result['summary']
        self.assertEqual(summary['enemyKills'], 3)
        self.assertEqual(summary['enemyDeaths'], 1)
        self.assertEqual(summary['headshots']['count'], 1)
        self.assertEqual(summary['headshots']['denominator'], 2)
        self.assertEqual(summary['headshots']['excludedUnknown'], 1)
        self.assertAlmostEqual(summary['headshots']['value'], 0.5)

    def test_zero_opportunity_rates_are_unavailable_not_zero(self):
        rounds = [raw_round([kill('X1', 'A2', 120, True)], scores=(0, 1))]
        result = stats(rounds)
        summary = result['summary']
        self.assertFalse(summary['opening']['pickConversion']['available'])
        self.assertIsNone(summary['opening']['pickConversion']['value'])
        self.assertFalse(summary['headshots']['available'])
        self.assertIsNone(summary['headshots']['value'])
        for context in ('ahead', 'tied', 'behind'):
            self.assertFalse(summary['deathsByTeamAlive'][context]['available'])
            self.assertIsNone(summary['deathsByTeamAlive'][context]['value'])

    def test_win_rate_excludes_unknown_outcomes_from_denominator(self):
        rounds = [
            raw_round([kill('A1', 'X1', 120, True)], scores=(1, 0)),
            raw_round([kill('A1', 'X2', 120, True)], scores=(0, 0)),
        ]
        summary = stats(rounds)['summary']
        self.assertEqual(summary['record'], {'wins': 1, 'losses': 0, 'unknown': 1})
        self.assertEqual(summary['winRate']['count'], 1)
        self.assertEqual(summary['winRate']['denominator'], 1)
        self.assertEqual(summary['winRate']['excludedUnknown'], 1)
        self.assertEqual(summary['winRate']['value'], 1.0)

    def test_opening_pick_conversion_skips_unknown_outcome(self):
        rounds = [
            raw_round([kill('A1', 'X1', 120, True)], scores=(1, 0)),
            raw_round([kill('A1', 'X1', 120, True)], scores=(0, 0)),
            raw_round([kill('X1', 'A1', 120, True)], scores=(1, 0)),
        ]
        summary = stats(rounds)['summary']
        conversion = summary['opening']['pickConversion']
        self.assertEqual(summary['opening']['kills'], 2)
        self.assertEqual(summary['opening']['deaths'], 1)
        self.assertEqual(conversion['count'], 1)
        self.assertEqual(conversion['denominator'], 1)
        self.assertEqual(conversion['excludedUnknown'], 1)
        self.assertEqual(conversion['value'], 1.0)

    def test_deaths_are_split_by_decoded_team_alive_counts(self):
        ahead = raw_round(
            [
                kill('A2', 'X1', 140),
                kill('A3', 'X2', 130),
                kill('A4', 'X3', 120),
                kill('X4', 'A1', 110),
            ]
        )
        tied = raw_round(
            [
                kill('A2', 'X1', 140),
                kill('X2', 'A2', 130),
                kill('X3', 'A1', 120),
            ],
            round_number=1,
        )
        behind = raw_round(
            [
                kill('X1', 'A2', 140),
                kill('X2', 'A3', 130),
                kill('X3', 'A1', 120),
            ],
            round_number=2,
        )
        result = stats([ahead, tied, behind])
        deaths = result['summary']['deathsByTeamAlive']
        self.assertEqual(deaths['ahead']['count'], 1)
        self.assertEqual(deaths['tied']['count'], 1)
        self.assertEqual(deaths['behind']['count'], 1)
        self.assertEqual(deaths['ahead']['denominator'], 3)
        self.assertAlmostEqual(deaths['ahead']['value'], 1 / 3, places=4)


class SplitAndCohortTest(unittest.TestCase):
    def test_contextual_splits_partition_the_same_rounds(self):
        rounds = [
            raw_round([kill('A1', 'X1', 120)], site='Alpha', attack_team=0),
            raw_round([kill('A1', 'X2', 120)], site='Alpha', attack_team=1),
            raw_round([kill('A1', 'X3', 120)], site='Beta', attack_team=0),
        ]
        result = stats(rounds)
        sides = result['splits']['side']
        operators = result['splits']['operator']
        sites = result['splits']['site']
        self.assertEqual(sides['Attack']['rounds']['recorded'], 2)
        self.assertEqual(sides['Defense']['rounds']['recorded'], 1)
        self.assertEqual(sites['Alpha']['rounds']['recorded'], 2)
        self.assertEqual(sites['Beta']['rounds']['recorded'], 1)
        self.assertEqual(sum(group['enemyKills'] for group in operators.values()), 3)

    def test_player_absent_rounds_are_excluded_and_listed(self):
        present = raw_round([kill('A1', 'X1', 120)])
        absent_players = [item for item in PLAYERS if item[0] != 'A1']
        absent = raw_round([kill('A2', 'X1', 120)], players=absent_players, round_number=1)
        result = stats([present, absent])
        self.assertEqual(result['cohort']['roundsTotal'], 2)
        self.assertEqual(result['cohort']['roundsWithPlayer'], 1)
        self.assertEqual(result['cohort']['absentRounds'], [2])
        self.assertEqual(result['summary']['rounds']['recorded'], 1)

    def test_invalid_rounds_are_reported_not_counted(self):
        valid = raw_round([kill('A1', 'X1', 120)])
        invalid = {
            'roundNumber': 1,
            'players': [{'username': 'A1', 'teamIndex': 0, 'operator': {'name': 'Ash'}}],
            'teams': [],
            'matchFeedback': [],
        }
        result = stats([valid, invalid])
        self.assertEqual(result['cohort']['roundsWithPlayer'], 1)
        self.assertEqual(len(result['cohort']['invalidRounds']), 1)
        self.assertEqual(result['cohort']['invalidRounds'][0]['round'], 2)
        self.assertEqual(result['summary']['rounds']['recorded'], 1)

    def test_non_mapping_round_is_reported_in_invalid_rounds(self):
        result = stats([raw_round([kill('A1', 'X1', 120)]), 'not a round'])
        self.assertEqual(result['cohort']['roundsTotal'], 2)
        self.assertEqual(result['cohort']['roundsWithPlayer'], 1)
        self.assertEqual(result['cohort']['invalidRounds'][0]['roundIndex'], 1)

    def test_player_absent_from_every_round_raises(self):
        absent_players = [item for item in PLAYERS if item[0] != 'A1']
        rounds = [raw_round([kill('A2', 'X1', 120)], players=absent_players)]
        with self.assertRaises(MatchStatsError):
            stats(rounds, 'A1')


class RealEdgeCaseTest(unittest.TestCase):
    def test_countdown_reset_preserves_source_order_and_event_indexes(self):
        rounds = [
            raw_round(
                [
                    kill('A1', 'X1', 120),
                    planted(90),
                    kill('X2', 'A1', 50),
                ]
            )
        ]
        result = stats(rounds)
        summary = result['summary']
        self.assertEqual(summary['enemyKills'], 1)
        self.assertEqual(summary['enemyDeaths'], 1)
        self.assertEqual(sorted(item['eventIndex'] for item in result['pivotal']['all']), [0, 2])
        death = next(item for item in result['pivotal']['all'] if item['eventIndex'] == 2)
        self.assertNotIn('seconds_since_team_kill', death)

    def test_same_second_mutual_elimination_makes_no_trade_claim(self):
        rounds = [raw_round([kill('A1', 'X1', 100, True), kill('X1', 'A1', 100, False)])]
        result = stats(rounds)
        self.assertEqual(result['summary']['enemyKills'], 1)
        self.assertEqual(result['summary']['enemyDeaths'], 1)
        self.assertEqual(sorted(item['eventIndex'] for item in result['pivotal']['all']), [0, 1])
        text = json.dumps(result).lower()
        self.assertNotIn('"trade"', text)
        self.assertNotIn('"clutch"', text)
        self.assertNotIn('"position"', text)

    def test_round_number_already_includes_overtime(self):
        rounds = [raw_round([kill('A1', 'X1', 120)], round_number=8, overtime=2)]
        result = stats(rounds)
        self.assertEqual(result['pivotal']['all'][0]['round'], 9)


class PivotalSelectionTest(unittest.TestCase):
    def _rounds(self):
        opening_death = raw_round([kill('X1', 'A1', 150, True)], round_number=0)
        death_ahead = raw_round(
            [
                kill('A2', 'X1', 140),
                kill('A3', 'X2', 130),
                kill('A4', 'X3', 120),
                kill('X4', 'A1', 110),
            ],
            round_number=1,
        )
        late_finish = raw_round(
            [
                kill('A2', 'X1', 150),
                kill('A1', 'X2', LATE_ROUND_SECONDS),
            ],
            round_number=2,
            scores=(1, 0),
        )
        opening_pick = raw_round([kill('A1', 'X1', 150, True)], round_number=3, scores=(0, 1))
        return [opening_death, death_ahead, late_finish, opening_pick]

    def test_selection_is_deterministic_and_contrasting(self):
        rounds = self._rounds()
        first = stats(rounds)['pivotal']
        second = stats(rounds)['pivotal']
        self.assertEqual(first, second)
        selected = first['selected']
        self.assertEqual(len(selected), 3)
        self.assertEqual(len({item['category'] for item in selected}), 3)
        self.assertEqual(
            [item['code'] for item in selected],
            ['opening_death', 'death_while_ahead', 'late_round_win_finish'],
        )
        self.assertEqual(
            [item['priority'] for item in selected],
            sorted((item['priority'] for item in selected), reverse=True),
        )

    def test_every_candidate_links_to_one_source_event(self):
        rounds = self._rounds()
        result = stats(rounds)
        pairs = candidate_pairs(result)
        self.assertEqual(len(pairs), len(set(pairs)))
        for item in result['pivotal']['all']:
            event = rounds[item['roundIndex']]['matchFeedback'][item['eventIndex']]
            self.assertEqual(event['type']['name'], 'Kill')
            self.assertEqual(item['source'], 'decoded_kill_feed')

    def test_opening_pick_remains_reviewable_even_when_not_selected(self):
        result = stats(self._rounds())
        codes = [item['code'] for item in result['pivotal']['all']]
        self.assertIn('opening_pick', codes)
        self.assertNotIn('opening_pick', [item['code'] for item in result['pivotal']['selected']])

    def test_no_positive_trade_clutch_or_position_claims(self):
        result = stats(self._rounds())
        self.assertTrue(any('not treated as verified trades' in note for note in result['qualifications']))
        self.assertTrue(any('No trade, clutch' in note for note in result['qualifications']))
        for item in result['pivotal']['all']:
            lowered = item['fact'].lower()
            self.assertNotIn(' trade ', lowered)
            self.assertNotIn('clutch', lowered)
            self.assertNotIn('position', lowered)


class RealMatchFixtureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = (
            Path(__file__).with_name('out')
            / 'Match-2026-12-01_19-28-07-25504'
            / 'match.json'
        )
        if not path.is_file():
            raise unittest.SkipTest('real decoded match fixture is not present')
        with path.open(encoding='utf-8') as handle:
            cls.rounds = json.load(handle)['rounds']

    def test_real_player_counts_match_the_decoded_feed(self):
        first = self.rounds[0]
        recorder = next(player['username'] for player in first['players']
                        if player.get('profileID') == first['recordingProfileID'])
        result = build_match_stats(self.rounds, recorder)
        summary = result['summary']
        self.assertEqual(result['cohort']['roundsWithPlayer'], 6)
        self.assertEqual(summary['record'], {'wins': 2, 'losses': 4, 'unknown': 0})
        self.assertEqual(summary['enemyKills'], 2)
        self.assertEqual(summary['enemyDeaths'], 5)
        self.assertEqual(summary['opening']['kills'], 0)
        self.assertEqual(summary['opening']['deaths'], 1)
        self.assertEqual(summary['headshots']['count'], 2)
        self.assertEqual(summary['headshots']['denominator'], 2)
        self.assertEqual(summary['deathsByTeamAlive']['ahead']['count'], 2)
        self.assertEqual(summary['deathsByTeamAlive']['tied']['count'], 1)
        self.assertEqual(summary['deathsByTeamAlive']['behind']['count'], 2)

    def test_every_real_roster_player_produces_json_serializable_stats(self):
        names = []
        for raw in self.rounds:
            for player in raw.get('players') or []:
                name = player.get('username')
                if isinstance(name, str) and name not in names:
                    names.append(name)
        for name in names:
            with self.subTest(player=name):
                result = build_match_stats(self.rounds, name)
                json.dumps(result)
                self.assertEqual(result['player'], name)
                self.assertGreaterEqual(result['cohort']['roundsWithPlayer'], 1)


if __name__ == '__main__':
    unittest.main()
