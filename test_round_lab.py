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

    def test_deaths_include_untagged_kills_with_operator_and_team(self):
        raw = round_fixture([event('A', 'X', 120), event('B', 'Y', 90)])
        raw['players'] += [{'username': 'C', 'teamIndex': 0, 'operator': {'name': 'C'}},
                           {'username': 'Z', 'teamIndex': 1, 'operator': {'name': 'Z'}}]
        lab = build_round_lab(raw)
        # B's kill is 3v2 -> 3v1: not first pick, not evened, not last.
        self.assertEqual(lab['moments'][1]['tags'], [])
        self.assertEqual([death['index'] for death in lab['deaths']], [0, 1])
        first, second = lab['deaths']
        self.assertEqual((first['victim'], first['victimOperator'], first['victimTeam']), ('X', 'X', 1))
        self.assertEqual((first['killer'], first['killerOperator'], first['killerTeam']), ('A', 'A', 0))
        self.assertEqual((second['victim'], second['killer']), ('Y', 'B'))
        self.assertEqual((second['before'], second['after']), ([3, 2], [3, 1]))
        self.assertEqual(second['tags'], [])
        self.assertEqual(first['insight'], 'opening_duel')
        self.assertEqual(second['insight'], 'personal_elimination')

    def test_standalone_death_has_no_killer_and_keeps_elapsed_time(self):
        raw = round_fixture([{'type': {'name': 'Death'}, 'username': 'B', 'time': '1:30', 'timeInSeconds': 90}])
        death = build_round_lab(raw)['deaths'][0]
        self.assertEqual((death['victim'], death['clock'], death['t']), ('B', '1:30', 135.0))
        self.assertIsNone(death['killer'])
        self.assertIsNone(death['killerOperator'])
        self.assertIsNone(death['killerTeam'])
        self.assertEqual(death['before'], [2, 2])

    def test_off_roster_names_keep_one_row_and_leave_team_unknown(self):
        raw = round_fixture([event('A', 'guest-rsvt2265', 120), event('guest-rsvt2265', 'B', 90)])
        lab = build_round_lab(raw)
        victim, killer = lab['deaths']
        self.assertEqual(victim['victim'], 'guest-rsvt2265')
        self.assertIsNone(victim['victimOperator'])
        self.assertIsNone(victim['victimTeam'])
        self.assertIsNone(victim['insight'])
        self.assertEqual(victim['killer'], 'A')
        self.assertEqual(killer['victim'], 'B')
        self.assertEqual(killer['killer'], 'guest-rsvt2265')
        self.assertIsNone(killer['killerOperator'])
        self.assertIsNone(killer['killerTeam'])
        # A Kill and a Death event for the same feed name are one elimination.
        raw['matchFeedback'].append({'type': {'name': 'Death'}, 'username': 'guest-rsvt2265', 'timeInSeconds': 88})
        self.assertEqual(len(build_round_lab(raw)['deaths']), 2)

    def test_headshot_flag_passes_through_and_missing_flag_stays_unknown(self):
        raw = round_fixture([
            {'type': {'name': 'Kill'}, 'username': 'A', 'target': 'X', 'time': '2:00', 'timeInSeconds': 120, 'headshot': True},
            {'type': {'name': 'Kill'}, 'username': 'B', 'target': 'Y', 'time': '1:30', 'timeInSeconds': 90, 'headshot': False},
            {'type': {'name': 'Death'}, 'username': 'B', 'time': '1:00', 'timeInSeconds': 60},
        ])
        self.assertEqual([death['headshot'] for death in build_round_lab(raw)['deaths']], [True, False, None])

    def test_a_later_named_kill_replaces_a_standalone_death_row(self):
        # The feed reports a standalone Death first, then the named Kill. Aim's
        # rule prefers the named Kill whatever the order; the row must carry
        # its feed index, killer and headshot, and moments stay unchanged.
        raw = round_fixture([
            {'type': {'name': 'Death'}, 'username': 'B', 'time': '1:30', 'timeInSeconds': 90},
            {'type': {'name': 'Kill'}, 'username': 'A', 'target': 'B', 'time': '1:30',
             'timeInSeconds': 90, 'headshot': True},
        ])
        lab = build_round_lab(raw)
        self.assertEqual(len(lab['deaths']), 1)
        death = lab['deaths'][0]
        self.assertEqual((death['victim'], death['index']), ('B', 1))
        self.assertEqual((death['killer'], death['killerOperator'], death['killerTeam']), ('A', 'A', 0))
        self.assertEqual(death['headshot'], True)
        self.assertEqual([moment['index'] for moment in lab['moments']], [0])

    def test_duplicate_death_does_not_rewrite_after_counts(self):
        # Kill(X, A), Kill(Y, B), then a duplicate Death(A). A's row was created
        # by the first event, so it keeps 2v2 -> 1v2 rather than adopting the
        # later 1v1 counts.
        raw = round_fixture([
            event('X', 'A', 130),
            event('Y', 'B', 120),
            {'type': {'name': 'Death'}, 'username': 'A', 'time': '1:30', 'timeInSeconds': 90},
        ])
        lab = build_round_lab(raw)
        death = next(row for row in lab['deaths'] if row['victim'] == 'A')
        self.assertEqual((death['before'], death['after']), ([2, 2], [1, 2]))
        other = next(row for row in lab['deaths'] if row['victim'] == 'B')
        self.assertEqual((other['before'], other['after']), ([1, 2], [0, 2]))

    @staticmethod
    def spawns(raw):
        return {p['name']: p['attackSpawn'] for p in build_round_lab(raw)['players']}

    @staticmethod
    def with_spawns(labels, roles=('Attack', 'Defense')):
        raw = round_fixture([])
        for team, role in zip(raw['teams'], roles):
            team['role'] = role
        for player in raw['players']:
            if player['username'] in labels:
                player['spawn'] = labels[player['username']]
        return raw

    def test_attackers_can_share_a_spawn_label_and_defender_text_is_dropped(self):
        # The parser puts the site in a defender's spawn field. Other defender
        # text is dropped too: only a known Attack role makes it a spawn choice.
        raw = self.with_spawns({'A': 'North Gate', 'B': 'North Gate', 'X': 'Site', 'Y': 'South Yard'})
        self.assertEqual(self.spawns(raw), {'A': 'North Gate', 'B': 'North Gate', 'X': None, 'Y': None})

    def test_attackers_keep_separate_spawn_labels(self):
        raw = self.with_spawns({'A': 'North Gate', 'B': '  South Yard  '})
        self.assertEqual(self.spawns(raw), {'A': 'North Gate', 'B': 'South Yard', 'X': None, 'Y': None})

    def test_unknown_side_has_no_spawn_label(self):
        labels = {'A': 'North Gate', 'X': 'South Yard'}
        self.assertEqual(set(self.spawns(self.with_spawns(labels, (None, None))).values()), {None})
        raw = self.with_spawns(labels)
        del raw['teams'][0]['role']
        self.assertEqual(set(self.spawns(raw).values()), {None})

    def test_missing_or_empty_spawn_text_is_null(self):
        for label in (None, '', '   ', 7):
            raw = self.with_spawns({'A': label})
            self.assertIsNone(self.spawns(raw)['A'], repr(label))
        # No spawn key at all: the field is still present and null.
        self.assertEqual(set(self.spawns(round_fixture([])).values()), {None})

    def test_spawn_labels_follow_the_attack_role_across_a_side_swap(self):
        labels = {'A': 'North Gate', 'B': 'South Yard', 'X': 'East Dock', 'Y': 'East Dock'}
        first = self.spawns(self.with_spawns(labels, ('Attack', 'Defense')))
        self.assertEqual(first, {'A': 'North Gate', 'B': 'South Yard', 'X': None, 'Y': None})
        swapped = self.spawns(self.with_spawns(labels, ('Defense', 'Attack')))
        self.assertEqual(swapped, {'A': None, 'B': None, 'X': 'East Dock', 'Y': 'East Dock'})

    def test_untimed_death_keeps_a_null_elapsed_value(self):
        raw = round_fixture([{'type': {'name': 'Kill'}, 'username': 'A', 'target': 'X', 'time': '2:00'}])
        death = build_round_lab(raw)['deaths'][0]
        self.assertEqual(death['clock'], '2:00')
        self.assertIsNone(death['t'])
