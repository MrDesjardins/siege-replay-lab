"""Regression tests for the coaching bugs and gap rule from review 1.

Every case is synthetic: it reproduces the geometry or feed order that produced
a wrong card, then asserts the corrected contract.
"""

import unittest

import coaching
import native_tracks
from research.native import extract


FLOORS = [
    {"name": "Outside", "zMin": -1.0, "zMax": 1.0},
    {"name": "1F", "zMin": 1.0, "zMax": 5.0},
    {"name": "2F", "zMin": 5.0, "zMax": 9.0},
    {"name": "Roof", "zMin": 9.0, "zMax": 14.0},
]


def player(name, team, side, operator="Ash"):
    return {"name": name, "team": team, "side": side, "operator": operator}


def static(t0, t1, x, y, z=2.0, step=1.0):
    out = []
    t = t0
    while t <= t1 + 1e-9:
        out.append([round(t, 2), x, y, z, 0.0])
        t += step
    return out


def kill(t, killer, victim):
    return {
        "t": t, "clock": "1:00", "phase": "action", "type": "kill", "label": "Kill",
        "killer": killer, "victim": victim, "headshot": False,
        "killerTeam": 0 if killer.startswith("A") else 1,
        "victimTeam": 0 if victim.startswith("A") else 1,
    }


def make_round(players, tracks, events, *, number=1, winner=0, sides=None,
               duration=240.0):
    return {
        "number": number,
        "site": "Site",
        "winner": winner,
        "sides": sides or {"team0": "Attack", "team1": "Defense"},
        "players": players,
        "tracks": tracks,
        "gadgets": [],
        "events": events,
        "validation": {
            "pawnsMapped": 10, "deathsWithin2s": 1.0,
            "killsUnder45m": 1.0, "headingWithin30Pct": 1.0,
        },
        "durationSeconds": duration,
        "prepSeconds": 45,
    }


class TempoCoverageRegressionTest(unittest.TestCase):
    def test_late_entry_is_unknown_with_single_sample_or_disconnected_runs(self):
        for track in ([[165.9, 0, 0, 2]],
                      static(45, 102, 60, 60) + static(115, 165, 60, 60) + [[165.9, 0, 0, 2]]):
            with self.subTest(samples=len(track)):
                raw = make_round([player('A0', 0, 'Attack'), player('D0', 1, 'Defense')],
                                 {'A0': track, 'D0': static(0, 45, 0, 0)}, [])
                result = coaching.tempo_metrics(raw, FLOORS, coaching.roster_of(raw), None)
                self.assertEqual(result['entryT'], 165.9)
                self.assertFalse(result['coverageThroughCheckpoint'])
                self.assertEqual(result['verdict'], 'coverage unavailable')
                self.assertIsNone(result['slow'])


class MovementCoverageRegressionTest(unittest.TestCase):
    def test_speed_does_not_extrapolate_and_uses_last_observed_interval(self):
        track = coaching.clean_track([[10.0, 0, 0, 2], [10.5, 1, 0, 2]])
        self.assertIsNone(coaching.speed_at(track, 9.9))
        self.assertEqual(coaching.speed_at(track, 10.5), 2.0)
        self.assertIsNone(coaching.speed_at(track, 10.6))

    def test_single_fix_is_not_a_zero_distance_measurement(self):
        report = coaching.track_metrics([[55.0, 1, 1, 2]], FLOORS, None, 80)
        self.assertIsNone(report['distanceM'])
        self.assertIsNone(report['speedByPhase']['action']['distanceM'])


class IsolationBugTest(unittest.TestCase):
    def _round(self, victim_z=6.0, teammate_z=2.0):
        players = [
            player("A0", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"),
            player("D1", 1, "Defense", "Bandit"),
            player("D2", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 40, 40),
            "D0": static(0, 240, 0, 0, z=victim_z),
            # D1 dies before the kill: a corpse 2 m away must not count.
            "D1": static(0, 99, 2, 0, z=teammate_z),
            # D2 is alive but 20 m away on the victim's floor.
            "D2": static(0, 240, 20, 0, z=victim_z),
        }
        events = [kill(99, "A0", "D1"), kill(101, "A0", "D0")]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        deaths = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )
        return next(death for death in deaths if death["victim"] == "D0")

    def test_dead_teammate_is_not_the_nearest_living_teammate(self):
        death = self._round()
        self.assertEqual(death["nearestTeammate"], "D2")
        self.assertAlmostEqual(death["nearestDistance"], 20.0, places=2)
        self.assertTrue(death["isolated"] is True)

    def test_same_floor_and_overall_distances_are_separate(self):
        players = [
            player("A0", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"),
            player("D1", 1, "Defense", "Bandit"),
            player("D2", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 40, 40),
            "D0": static(0, 240, 0, 0, z=6.0),          # 2F
            "D1": static(0, 240, 0, 3.27, z=10.0),      # Roof, horizontally close
            "D2": static(0, 240, 26.81, 0, z=6.0),      # 2F, far
        }
        events = [kill(101, "A0", "D0")]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        death = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )[0]
        self.assertEqual(death["victimFloor"], "2F")
        self.assertEqual(death["nearestTeammate"], "D1")
        self.assertEqual(death["nearestFloor"], "Roof")
        self.assertAlmostEqual(death["nearestDistance"], 3.27, places=2)
        self.assertEqual(death["nearestSameFloorTeammate"], "D2")
        self.assertAlmostEqual(death["nearestSameFloorDistance"], 26.81, places=2)
        self.assertTrue(death["isolated"] is True)

        built = coaching.build_round(round_record, FLOORS)
        card = next(item for item in built["findings"] if item["category"] == "isolated_death")
        self.assertIn("died on 2F", card["title"])
        self.assertIn("nearest living teammate overall was D1 on Roof", card["title"])
        self.assertIn("no trade within 5 s", card["title"])

    def test_missing_victim_position_is_unknown_not_isolated(self):
        players = [
            player("A0", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"),
            player("D1", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 40, 40),
            "D0": static(0, 90, 0, 0),   # victim track ends before the kill
            "D1": static(0, 240, 2, 0),
        }
        events = [kill(100, "A0", "D0")]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        death = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )[0]
        self.assertIsNone(death["isolated"])
        self.assertIn("position unavailable", death["unknownReason"])


class ManAdvantageStateTest(unittest.TestCase):
    def test_first_peak_and_final_keep_their_own_timestamps(self):
        players = [player(f"A{i}", 0, "Attack") for i in range(5)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {f"A{i}": static(46, 240, 40 + i, 40) for i in range(5)}
        tracks.update({f"D{i}": static(0, 240, 2 + i, 2) for i in range(5)})
        events = [
            kill(50, "A0", "D0"),   # 5v4
            kill(60, "A1", "D1"),   # 5v3
            kill(70, "D2", "A2"),   # 4v3
            kill(80, "D3", "A3"),   # 3v3
        ]
        round_record = make_round(players, tracks, events, winner=1)
        roster = coaching.roster_of(round_record)
        simulation = coaching.simulate_round(
            round_record, coaching.kill_list(round_record, roster), roster
        )
        attack = next(team for team in simulation["teams"] if team["team"] == 0)
        advantage = attack["manAdvantage"]
        self.assertEqual(advantage["first"]["score"], "5v4")
        self.assertEqual(advantage["first"]["t"], 50.0)
        self.assertEqual(advantage["peak"]["score"], "5v3")
        self.assertEqual(advantage["peak"]["t"], 60.0)
        # "final" is the last state in which this team still had an advantage,
        # after every elimination for both teams; the later 3v3 kill does not
        # belong to the attack advantage record.
        self.assertEqual(advantage["final"]["score"], "4v3")
        self.assertEqual(advantage["final"]["t"], 70.0)


class TempoFootprintTest(unittest.TestCase):
    def _round(self):
        players = [player(f"A{i}", 0, "Attack") for i in range(5)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {f"A{i}": static(46, 240, 60, 60) for i in range(5)}
        tracks["A0"] = [[46, 60, 60, 2], [104.1, 60, 60, 2], [104.2, 0, 0, 2], [240, 0, 0, 2]]
        for i in range(5):
            tracks[f"D{i}"] = static(0, 240, 2 + i, 2)
        return make_round(players, tracks, [])

    def test_match_wide_footprint_is_used(self):
        round_record = self._round()
        roster = coaching.roster_of(round_record)
        # The round's own preparation cells do not contain the entry cell; the
        # match footprint does.  Tempo must use the documented match base.
        footprint = set(coaching.defender_prep(round_record, FLOORS, roster)["cells"])
        footprint.add(("1F", 0, 0))
        tempo = coaching.tempo_metrics(
            round_record, FLOORS, roster, None,
            footprint_cells=footprint, objective=None, footprint_source="match",
        )
        self.assertIsNotNone(tempo["entryT"])
        self.assertEqual(tempo["footprintSource"], "match")
        self.assertEqual(tempo["verdict"], "on pace")

    def test_no_attacker_coverage_is_not_a_slow_entry(self):
        players = [player("A0", 0, "Attack")]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(4)]
        tracks = {"A0": [], **{f"D{i}": static(0, 240, 2 + i, 2) for i in range(4)}}
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertEqual(tempo["verdict"], "no coverage")
        self.assertIsNone(tempo["slow"])


class ClockTest(unittest.TestCase):
    def test_plant_resets_the_hud_clock_to_the_defuse_timer(self):
        self.assertEqual(native_tracks.clock_label(158.99, 158.99), "0:45")
        self.assertEqual(native_tracks.clock_label(160.0, 158.99), "0:44")
        self.assertEqual(native_tracks.clock_label(120.0, 158.99), "1:45")

    def test_postplant_finding_is_labelled_postplant(self):
        players = [player("A0", 0, "Attack") for _ in range(1)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(4)]
        tracks = {"A0": static(46, 240, 40, 40)}
        tracks.update({f"D{i}": static(0, 240, 2 + i, 2) for i in range(4)})
        tracks["D0"] = static(0, 240, 40, 0)   # roamer dies after the plant
        events = [
            {"t": 160.0, "clock": "0:45", "phase": "postplant", "type": "plant",
             "label": "Plant", "killer": "A0", "victim": None},
            kill(170, "A0", "D0"),
        ]
        round_record = make_round(players, tracks, events)
        built = coaching.build_round(round_record, FLOORS)
        self.assertEqual(built["tempo"]["plantClock"], "0:45")
        postplant = [item for item in built["findings"] if item["phase"] == "postplant"]
        self.assertTrue(postplant)
        self.assertTrue(all(item["clock"] and item["clock"] != "0:00" for item in postplant))

    def test_kost_objective_credit_is_marked_unverified(self):
        players = [player("A0", 0, "Attack")]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(4)]
        tracks = {"A0": static(46, 240, 40, 40)}
        tracks.update({f"D{i}": static(0, 240, 2 + i, 2) for i in range(4)})
        events = [{"t": 160.0, "clock": "0:45", "phase": "postplant", "type": "plant",
                   "label": "Plant", "killer": "A0", "victim": None}]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        trades = coaching.analyze_trades(kills, roster)
        plants = [event for event in events if coaching._is_objective_event(event)]
        kost = coaching._kost(round_record, roster, kills, trades, plants)
        self.assertTrue(kost["A0"]["objective"])
        self.assertFalse(kost["A0"]["objectiveVerified"])
        self.assertIn("unverified", kost["A0"]["objectiveNote"].lower())


class TradeBugTest(unittest.TestCase):
    def setUp(self):
        self.roster = {
            "A0": {"name": "A0", "team": 0, "side": "Attack", "operator": "Ash"},
            "A1": {"name": "A1", "team": 0, "side": "Attack", "operator": "Ash"},
            "A2": {"name": "A2", "team": 0, "side": "Attack", "operator": "Ash"},
            "D0": {"name": "D0", "team": 1, "side": "Defense", "operator": "Bandit"},
        }

    def test_one_avenging_kill_trades_one_death(self):
        kills = [kill(10, "D0", "A0"), kill(12, "D0", "A1"), kill(14, "A2", "D0")]
        trades = coaching.analyze_trades(kills, self.roster)
        self.assertEqual(trades["A2"]["tradeKills"], 1)
        self.assertEqual(trades["A0"]["tradedDeaths"], 1)
        self.assertEqual(trades["A1"]["tradedDeaths"], 0)
        self.assertEqual(trades["A1"]["untraded"], 1)

    def test_same_tick_kills_keep_feed_order(self):
        events = [kill(10, "D0", "A1"), kill(10, "A0", "D0")]
        round_record = make_round(
            [player("A0", 0, "Attack"), player("A1", 0, "Attack"),
             player("D0", 1, "Defense")],
            {}, events,
        )
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        self.assertEqual([(item["killer"], item["victim"]) for item in kills],
                         [("D0", "A1"), ("A0", "D0")])


class ClutchUnknownTest(unittest.TestCase):
    def test_unknown_outcome_is_neutral(self):
        players = [player(f"A{i}", 0, "Attack") for i in range(4)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {f"A{i}": static(46, 240, 40 + i, 40) for i in range(4)}
        tracks.update({f"D{i}": static(0, 240, 2 + i, 2) for i in range(5)})
        events = [kill(50, "D0", "A0"), kill(55, "D1", "A1"), kill(60, "D2", "A2")]
        round_record = make_round(players, tracks, events, winner=None)
        built = coaching.build_round(round_record, FLOORS)
        categories = {item["category"] for item in built["findings"]}
        self.assertIn("clutch_unknown", categories)
        self.assertNotIn("clutch_loss", categories)
        card = next(item for item in built["findings"] if item["category"] == "clutch_unknown")
        self.assertEqual(card["severity"], "info")


class RoamRotationTest(unittest.TestCase):
    def test_dead_defender_is_not_a_late_rotation(self):
        players = [player("A0", 0, "Attack")]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {"A0": static(46, 240, 40, 40)}
        tracks["D0"] = static(0, 240, 2, 0)     # site anchor, dies
        tracks["D1"] = static(0, 84, 60, 0)     # dies away before the checkpoint
        # D2 is near the site during preparation, then rotates out: alive and
        # away at the site checkpoint, so it is a late rotation.
        tracks["D2"] = [[0, 2, 0, 2, 0], [45, 2, 0, 2, 0]] + static(46, 240, 60, 0)
        tracks["D3"] = static(0, 240, 2, 0)
        tracks["D4"] = static(0, 240, 2, 0)
        events = [kill(85, "A0", "D1"), kill(90, "A0", "D0")]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        prep = coaching.defender_prep(round_record, FLOORS, roster)
        roam = coaching.roam_metrics(round_record, FLOORS, roster, kills, None, prep["objective"])
        late = [item["player"] for item in roam["lateRotations"]]
        self.assertIn("D2", late)
        self.assertNotIn("D1", late)


class GapRuleTest(unittest.TestCase):
    def test_interp_never_bridges_a_ten_second_gap(self):
        track = coaching.clean_track(
            [[0, 0, 0, 2], [5, 0, 0, 2], [15, 30, 0, 2], [20, 30, 0, 2]]
        )
        self.assertIsNone(coaching.interp(track, 10.0, FLOORS))
        self.assertIsNotNone(coaching.interp(track, 5.0, FLOORS))
        self.assertIsNone(coaching.interp_clamped(track, 10.0, FLOORS, tolerance=1.5))

    def test_resample_keeps_a_gap_instead_of_bridging_it(self):
        track = [[0.0, 0, 0, 2], [0.1, 0, 0, 2], [10.1, 30, 0, 2],
                 [10.2, 30, 0, 2], [10.3, 30, 0, 2]]
        out = extract.downsample(track, [], 0.2, False)
        times = [sample[0] for sample in out]
        # Nothing is invented inside [0.2, 10.0]; the observed gap survives.
        self.assertFalse(any(1.0 < t < 10.0 for t in times))
        self.assertTrue(any(sample[1] > 1 for sample in out))
        self.assertGreater(max(b - a for a, b in zip(times, times[1:])), 1.5)

class KostConfirmedTest(unittest.TestCase):
    def test_unverified_objective_does_not_count_as_confirmed_kost(self):
        players = [player("A0", 0, "Attack")]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(4)]
        tracks = {"A0": static(46, 240, 40, 40)}
        tracks.update({f"D{i}": static(0, 240, 2 + i, 2) for i in range(4)})
        events = [
            {"t": 160.0, "clock": "0:45", "phase": "postplant", "type": "plant",
             "label": "Plant", "killer": "D0", "victim": None},
            kill(150, "A0", "D0"),
        ]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        trades = coaching.analyze_trades(kills, roster)
        plants = [event for event in events if coaching._is_objective_event(event)]
        kost = coaching._kost(round_record, roster, kills, trades, plants)
        # A0 survived, so A0 has confirmed KOST through survival. A defender
        # named as the planter must not gain confirmed credit.
        self.assertFalse(kost["D0"]["kost"])
        self.assertFalse(kost["D0"]["kostConfirmed"])
        self.assertFalse(kost["D0"]["objectiveVerified"])


class SiteSetupGeometryTest(unittest.TestCase):
    def test_site_floor_not_match_wide_floor_drives_pressure_and_roam(self):
        players = [player(f"A{i}", 0, "Attack") for i in range(5)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {f"A{i}": static(46, 240, 70 + i, 70) for i in range(5)}
        # Four defenders prepare upstairs; only D0 prepares on the 1F site.
        for i in range(1, 5):
            tracks[f"D{i}"] = static(0, 240, 100 + i, 100, z=6.4)
        tracks["D0"] = [[0, 0, 0, 2, 0], [45, 0, 0, 2, 0]] + static(46, 240, 0, 20, z=2.0)
        tracks["A0"] = [[46, 70, 70, 2], [49, 70, 70, 2], [50, 5, 0, 2], [240, 5, 0, 2]]
        events = [{
            "t": 100.0, "clock": "2:05", "phase": "action", "type": "kill", "label": "Kill",
            "killer": "A0", "victim": "D0", "headshot": False,
            "killerTeam": 0, "victimTeam": 1, "victimPos": [0, 20, 2.0],
        }]
        round_record = make_round(players, tracks, events)
        round_record["site"] = "1F Kitchen, 1F Service Entrance"
        roster = coaching.roster_of(round_record)
        built = coaching.build_round(round_record, FLOORS)
        self.assertEqual(built["tempo"]["objective"]["floor"], "1F")
        self.assertEqual(built["roam"]["objective"]["floor"], "1F")
        self.assertEqual(built["tempo"]["firstNearPlayer"], "A0")
        self.assertEqual(built["tempo"]["nearObjectiveT"], 50.0)
        death = next(item for item in built["roam"]["deaths"] if item["player"] == "D0")
        self.assertAlmostEqual(death["distance"], 20.0, places=2)


class AliveCountTest(unittest.TestCase):
    def test_final_advantage_updates_when_the_trailing_team_kills(self):
        players = [player(f"D{i}", 0, "Defense", "Bandit") for i in range(4)]
        players += [player(f"A{i}", 1, "Attack") for i in range(2)]
        tracks = {f"D{i}": static(0, 240, 2 + i, 2, z=2.0) for i in range(4)}
        tracks.update({f"A{i}": static(46, 240, 20 + i, 20, z=6.4) for i in range(2)})
        events = [kill(10, "D0", "A1"), kill(20, "A0", "D1")]
        round_record = make_round(players, tracks, events, winner=0)
        roster = coaching.roster_of(round_record)
        simulation = coaching.simulate_round(
            round_record, coaching.kill_list(round_record, roster), roster
        )
        defense = next(team for team in simulation["teams"] if team["team"] == 0)
        self.assertEqual(defense["manAdvantage"]["first"]["score"], "4v1")
        self.assertEqual(defense["manAdvantage"]["final"]["score"], "3v1")
        self.assertEqual(defense["manAdvantage"]["final"]["t"], 20.0)

    def test_teamkill_removes_the_victim_from_their_own_team(self):
        players = [player(f"D{i}", 0, "Defense", "Bandit") for i in range(5)]
        players += [player(f"A{i}", 1, "Attack") for i in range(3)]
        tracks = {f"D{i}": static(0, 240, 2 + i, 2, z=2.0) for i in range(5)}
        tracks.update({f"A{i}": static(46, 240, 20 + i, 20, z=6.4) for i in range(3)})
        events = [kill(30, "A0", "A1")]
        round_record = make_round(players, tracks, events, winner=0)
        roster = coaching.roster_of(round_record)
        simulation = coaching.simulate_round(
            round_record, coaching.kill_list(round_record, roster), roster
        )
        attack = next(team for team in simulation["teams"] if team["team"] == 1)
        self.assertEqual(attack["aliveAtEnd"], 2)
        self.assertIsNone(attack["manAdvantage"])

    def test_post_plant_1v0_is_not_a_playable_man_advantage(self):
        players = [player("D0", 0, "Defense", "Bandit"), player("A0", 1, "Attack")]
        tracks = {"D0": static(0, 240, 2, 2, z=2.0), "A0": static(46, 240, 20, 20, z=6.4)}
        events = [
            {"t": 100.0, "clock": "2:05", "phase": "postplant", "type": "plant",
             "label": "Plant", "killer": "D0", "victim": None},
            kill(120, "D0", "A0"),
        ]
        round_record = make_round(players, tracks, events, winner=0)
        roster = coaching.roster_of(round_record)
        simulation = coaching.simulate_round(
            round_record, coaching.kill_list(round_record, roster), roster
        )
        defense = next(team for team in simulation["teams"] if team["team"] == 0)
        self.assertEqual(defense["aliveAtEnd"], 1)
        self.assertIsNone(defense["manAdvantage"])
        self.assertIsNone(defense["converted"])


class ClockReferenceTest(unittest.TestCase):
    def test_post_plant_card_uses_the_same_computed_clock_as_the_hud(self):
        item = coaching.finding(
            "untraded_death", 1, 167.63, "0:38", None, ["derekisalright", "shootusbootus"],
            "untraded death", {}, plant_t=158.99,
        )
        self.assertEqual(item["clock"], "0:36")
        self.assertEqual(item["phase"], "postplant")

    def test_a_first_kill_after_the_plant_is_a_postplant_opening(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        tracks = {"A0": static(46, 240, 20, 20, z=6.4), "D0": static(0, 240, 2, 2, z=2.0)}
        events = [
            {"t": 100.0, "clock": "2:05", "phase": "postplant", "type": "plant",
             "label": "Plant", "killer": "A0", "victim": None},
            kill(120, "A0", "D0"),
        ]
        round_record = make_round(players, tracks, events)
        built = coaching.build_round(round_record, FLOORS)
        opening = next(item for item in built["findings"] if item["category"] == "opening_death")
        self.assertEqual(opening["phase"], "postplant")


class MissingDataTest(unittest.TestCase):
    def test_empty_track_reports_unavailable_movement(self):
        metrics = coaching.track_metrics([], FLOORS, None, 240)
        self.assertIsNone(metrics["distanceM"])
        self.assertIsNone(metrics["stationaryS"])
        self.assertIsNone(metrics["avgSpeed"])

    def test_a_ten_second_gap_does_not_lower_average_speed(self):
        track = [[0, 0, 0, 2], [1, 10, 0, 2], [11, 10, 0, 2], [12, 10, 0, 2]]
        metrics = coaching.track_metrics(track, FLOORS, None, 240)
        self.assertAlmostEqual(metrics["distanceM"], 10.0, places=2)
        self.assertAlmostEqual(metrics["avgSpeed"], 5.0, places=2)

    def test_a_round_that_ends_before_the_checkpoint_is_not_slow(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        tracks = {"A0": static(46, 94, 60, 60), "D0": static(0, 94, 2, 2)}
        round_record = make_round(players, tracks, [], duration=94.0)
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertEqual(tempo["verdict"], "checkpoint not reached")
        built = coaching.build_round(round_record, FLOORS)
        categories = {item["category"] for item in built["findings"]}
        self.assertIn("checkpoint_not_reached", categories)
        self.assertNotIn("slow_entry", categories)

    def test_attacker_coverage_that_stops_early_is_not_slow(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        # One attacker sample near the start and nothing near the checkpoint.
        tracks = {"A0": static(46, 47, 60, 60), "D0": static(0, 220, 2, 2)}
        round_record = make_round(players, tracks, [], duration=220.0)
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertEqual(tempo["verdict"], "coverage unavailable")
        self.assertIsNone(tempo["slow"])
        built = coaching.build_round(round_record, FLOORS)
        categories = {item["category"] for item in built["findings"]}
        self.assertNotIn("slow_entry", categories)
        self.assertIn("no_coverage", categories)

    def test_registration_gap_is_not_proof_of_slow_entry(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        tracks = {"A0": static(45, 220, 2, 2, z=6), "D0": static(0, 220, 2, 2, z=4)}
        raw = make_round(players, tracks, [], duration=220.0)
        bands = [{"name": "2F", "zMin": 3, "zMax": 5.6}, {"name": "Roof", "zMin": 9, "zMax": 12}]
        result = coaching.tempo_metrics(raw, bands, coaching.roster_of(raw), None)
        self.assertGreater(result["footprintCells"], 0)
        self.assertEqual(result["verdict"], "coverage unavailable")
        self.assertFalse(result["coverageThroughCheckpoint"])
        self.assertIsNone(result["slow"])

    def test_no_entry_with_full_coverage_is_slow(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        tracks = {"A0": static(46, 220, 60, 60), "D0": static(0, 220, 2, 2)}
        round_record = make_round(players, tracks, [], duration=220.0)
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertEqual(tempo["verdict"], "slow")
        self.assertTrue(tempo["coverageThroughCheckpoint"])
        self.assertIsNone(tempo["entryT"])
        built = coaching.build_round(round_record, FLOORS)
        slow = next(item for item in built["findings"] if item["category"] == "slow_entry")
        self.assertEqual(slow["evidence"]["entryT"], None)
        self.assertEqual(slow["t"], tempo["checkpointT"])


class EventPoseTest(unittest.TestCase):
    def test_event_pose_is_preferred_and_held_age_is_reported(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit"),
                   player("D1", 1, "Defense", "Bandit")]
        tracks = {
            "A0": static(46, 240, 40, 40),
            "D0": [[0, 10, 0, 2, 0], [98, 10, 0, 2, 0]],
            "D1": [[99, 12, 0, 2, 0], [100, 18, 0, 2, 0]],
        }
        events = [{
            "t": 100.0, "clock": "2:05", "phase": "action", "type": "kill", "label": "Kill",
            "killer": "A0", "victim": "D0", "headshot": False,
            "killerTeam": 0, "victimTeam": 1, "victimPos": [10, 0, 2.0], "victimPosT": 99.0,
        }]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        death = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )[0]
        self.assertEqual(death["position"]["source"], "event")
        self.assertEqual(death["position"]["x"], 10.0)
        self.assertEqual(death["victimPoseAgeS"], 1.0)
        self.assertEqual(death["nearestDistance"], 2.0)
        self.assertEqual(death["spacingSampleT"], 99.0)
        self.assertAlmostEqual(death["victimTrackPoseAgeS"], 2.0, places=2)
        events[0].pop("victimPosT")
        old = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )[0]
        self.assertIsNone(old["victimPoseAgeS"])
        self.assertIsNone(old["nearestDistance"])
        events[0]["victimPos"] = None
        missing = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )[0]
        self.assertIsNone(missing["position"])
        self.assertIsNone(missing["isolated"])
        events[0].pop("victimPos")
        legacy = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )[0]
        self.assertEqual(legacy["spacingSampleT"], 98.0)


if __name__ == "__main__":
    unittest.main()
