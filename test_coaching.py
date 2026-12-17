"""Unit tests for the deterministic coaching core.

Every metric is exercised on small synthetic tracks; nothing here reads a real
replay.  The real-match smoke test lives in ``test_native_tracks.py``.
"""

import unittest

import coaching


FLOORS = [
    {"name": "Outside", "zMin": -1.0, "zMax": 1.0},
    {"name": "1F", "zMin": 1.0, "zMax": 5.0},
    {"name": "2F", "zMin": 5.0, "zMax": 9.0},
]


def player(name, team, side, operator="Ash"):
    return {"name": name, "team": team, "side": side, "operator": operator}


def static(t0, t1, x, y, z=2.0, step=1.0, heading=0.0):
    out = []
    t = t0
    while t <= t1 + 1e-9:
        out.append([round(t, 2), x, y, z, heading])
        t += step
    return out


def line(t0, t1, x0, y0, x1, y1, z=2.0, step=1.0, heading=0.0):
    out = []
    t = t0
    while t <= t1 + 1e-9:
        f = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
        out.append([round(t, 2), round(x0 + (x1 - x0) * f, 3),
                    round(y0 + (y1 - y0) * f, 3), z, heading])
        t += step
    return out


def make_round(players, tracks, events, *, number=1, winner=0, site="Site",
               duration=240.0, sides=None, validation=None):
    return {
        "number": number,
        "site": site,
        "winner": winner,
        "sides": sides or {"team0": "Attack", "team1": "Defense"},
        "players": players,
        "tracks": tracks,
        "gadgets": [],
        "events": events,
        "validation": validation or {
            "pawnsMapped": 10, "deathsWithin2s": 1.0,
            "killsUnder45m": 1.0, "headingWithin30Pct": 1.0,
        },
        "durationSeconds": duration,
        "prepSeconds": 45,
    }


def kill(t, killer, victim, *, clock="1:00", headshot=False, killer_pos=None, victim_pos=None):
    return {
        "t": t, "clock": clock, "phase": "action", "type": "kill", "label": "Kill",
        "killer": killer, "victim": victim, "headshot": headshot,
        "killerTeam": 0 if killer.startswith("A") else 1,
        "victimTeam": 0 if victim.startswith("A") else 1,
        "killerPos": killer_pos,
        **({"victimPos": victim_pos, "victimPosT": t} if victim_pos is not None else {}),
    }


def plant(t, planter, clock="1:00"):
    return {
        "t": t, "clock": clock, "phase": "postplant", "type": "plant",
        "label": "DefuserPlantComplete", "killer": planter, "victim": None,
        "headshot": None, "killerPos": None, "victimPos": None,
    }


def five_v_five():
    players = [player(f"A{i}", 0, "Attack") for i in range(5)]
    players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
    tracks = {}
    for i in range(5):
        tracks[f"A{i}"] = static(46, 240, 40 + i, 40)
    for i in range(5):
        tracks[f"D{i}"] = static(0, 240, 2 + i * 3, 2)
    return players, tracks


class TrackMathTest(unittest.TestCase):
    def test_interp_never_bridges_outside_the_track(self):
        track = coaching.clean_track(static(0, 10, 0, 0))
        self.assertIsNone(coaching.interp(track, -0.1, FLOORS))
        self.assertIsNone(coaching.interp(track, 10.1, FLOORS))
        point = coaching.interp(track, 5.5, FLOORS)
        self.assertIsNotNone(point)
        self.assertAlmostEqual(point["x"], 0.0)
        self.assertAlmostEqual(point["t"], 5.5)

    def test_interp_clamped_only_within_tolerance(self):
        track = coaching.clean_track(static(0, 10, 0, 0))
        self.assertIsNotNone(coaching.interp_clamped(track, 11.0, FLOORS, tolerance=1.5))
        self.assertIsNone(coaching.interp_clamped(track, 12.0, FLOORS, tolerance=1.5))

    def test_distance_stationary_and_heatmap(self):
        track = coaching.clean_track(line(0, 10, 0, 0, 10, 0))
        metrics = coaching.track_metrics(track, FLOORS, None, 240)
        self.assertAlmostEqual(metrics["distanceM"], 10.0, places=1)
        self.assertEqual(metrics["stationaryS"], 0.0)
        self.assertTrue(metrics["heatmap"])
        self.assertTrue(all(cell["floor"] == "1F" for cell in metrics["heatmap"]))

        still = coaching.clean_track(static(0, 10, 0, 0))
        still_metrics = coaching.track_metrics(still, FLOORS, None, 240)
        self.assertAlmostEqual(still_metrics["distanceM"], 0.0)
        self.assertAlmostEqual(still_metrics["stationaryS"], 10.0, places=1)

    def test_held_rows_stay_a_gap(self):
        held = [[t / 5, 10, 0, 0, None, "held"] for t in range(1, 50)]
        track = coaching.clean_track([[0, 10, 0, 0, None], *held, [10, 10, 0, 0, None], [10.2, 10, 0, 0, None, "still"]])
        self.assertEqual([row["t"] for row in track], [0, 10, 10.2])
        self.assertAlmostEqual(coaching.track_metrics(track, FLOORS, None, 240)["stationaryS"], 0.2)

    def test_floor_timeline_records_floor_changes(self):
        track = coaching.clean_track(
            [[0, 0, 0, 2], [1, 0, 0, 2], [2, 0, 0, 6], [3, 0, 0, 6], [4, 0, 0, 2],
             [5, 0, 0, 2]]
        )
        timeline = coaching.floor_timeline(track, FLOORS)
        self.assertEqual([item["floor"] for item in timeline], ["1F", "2F", "1F"])

    def test_speed_by_phase_splits_at_plant(self):
        track = coaching.clean_track(line(0, 240, 0, 0, 24, 0, step=1))
        metrics = coaching.track_metrics(track, FLOORS, 200.0, 240)
        self.assertIn("prep", metrics["speedByPhase"])
        self.assertIn("action", metrics["speedByPhase"])
        self.assertIn("postplant", metrics["speedByPhase"])


class TradeAndMultikillTest(unittest.TestCase):
    def setUp(self):
        self.roster = {
            "A0": {"name": "A0", "team": 0, "side": "Attack", "operator": "Ash"},
            "A1": {"name": "A1", "team": 0, "side": "Attack", "operator": "Ash"},
            "D0": {"name": "D0", "team": 1, "side": "Defense", "operator": "Bandit"},
            "D1": {"name": "D1", "team": 1, "side": "Defense", "operator": "Bandit"},
        }

    def test_trade_within_five_seconds(self):
        kills = [kill(10, "A0", "D0"), kill(15, "D1", "A0"), kill(17, "A1", "D1")]
        trades = coaching.analyze_trades(kills, self.roster)
        self.assertEqual(trades["A0"]["tradedDeaths"], 1)
        self.assertEqual(trades["A1"]["tradeKills"], 1)
        self.assertEqual(trades["A0"]["untraded"], 0)

    def test_no_trade_after_five_seconds(self):
        kills = [kill(10, "A0", "D0"), kill(15, "D1", "A0"), kill(21, "A1", "D1")]
        trades = coaching.analyze_trades(kills, self.roster)
        self.assertEqual(trades["A0"]["tradedDeaths"], 0)
        self.assertEqual(trades["A0"]["untraded"], 1)
        self.assertEqual(trades["A1"]["tradeKills"], 0)

    def test_multikill_clusters_within_window(self):
        kills = [kill(10, "A0", "D0"), kill(15, "A0", "D1"), kill(19, "A0", "D1")]
        # Duplicate victims are unusual but the cluster logic only reads kills.
        multi = coaching.analyze_multikills(kills, self.roster)
        self.assertEqual(len(multi), 1)
        self.assertEqual(multi[0]["count"], 3)

    def test_separated_kills_are_not_a_multikill(self):
        kills = [kill(10, "A0", "D0"), kill(30, "A0", "D1")]
        self.assertEqual(coaching.analyze_multikills(kills, self.roster), [])

    def test_opening_event_is_first_enemy_kill(self):
        kills = [kill(10, "A0", "D0"), kill(12, "D1", "A0")]
        opening = coaching.analyze_opening(kills)
        self.assertEqual(opening["killer"], "A0")
        self.assertEqual(opening["victim"], "D0")


class AliveSimulationTest(unittest.TestCase):
    def test_clutch_and_man_advantage(self):
        players, tracks = five_v_five()
        events = [
            kill(50, "A0", "D0"),
            kill(55, "A1", "D1"),
            kill(60, "A2", "D2"),
            kill(65, "A3", "D3"),
        ]
        round_record = make_round(players, tracks, events, winner=1)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        simulation = coaching.simulate_round(round_record, kills, roster)
        self.assertEqual(len(simulation["clutches"]), 1)
        clutch = simulation["clutches"][0]
        self.assertEqual(clutch["player"], "D4")
        self.assertEqual(clutch["enemies"], 5)
        self.assertTrue(clutch["won"])
        attack = next(team for team in simulation["teams"] if team["team"] == 0)
        self.assertTrue(attack["manAdvantage"])
        self.assertTrue(attack["lostAdvantage"])

    def test_man_advantage_conversion(self):
        players, tracks = five_v_five()
        events = [kill(50, "A0", "D0"), kill(60, "A1", "D1"), kill(70, "A2", "D2")]
        round_record = make_round(players, tracks, events, winner=0)
        roster = coaching.roster_of(round_record)
        simulation = coaching.simulate_round(round_record, coaching.kill_list(round_record, roster), roster)
        attack = next(team for team in simulation["teams"] if team["team"] == 0)
        self.assertTrue(attack["converted"])
        self.assertFalse(attack["lostAdvantage"])


class KostTest(unittest.TestCase):
    def test_kost_flags(self):
        players, tracks = five_v_five()
        events = [
            kill(50, "A0", "D0"),
            kill(55, "D1", "A1"),
            kill(58, "A2", "D1"),
            kill(70, "D2", "A3"),
            plant(90, "A4"),
        ]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        trades = coaching.analyze_trades(kills, roster)
        plants = [event for event in events if coaching._is_objective_event(event)]
        kost = coaching._kost(round_record, roster, kills, trades, plants)
        self.assertTrue(kost["A0"]["kill"])
        self.assertTrue(kost["A0"]["survived"])
        self.assertTrue(kost["A1"]["traded"])
        self.assertFalse(kost["A3"]["traded"])
        self.assertFalse(kost["A3"]["survived"])
        self.assertTrue(kost["A4"]["objective"])
        self.assertTrue(kost["A4"]["kost"])


class SpacingTest(unittest.TestCase):
    def test_isolated_death_geometry(self):
        players = [
            player("A0", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"),
            player("D1", 1, "Defense", "Bandit"),
            player("D2", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 40, 40),
            "D0": static(0, 240, 0, 0),
            "D1": static(0, 240, 3, 0),      # close
            "D2": static(0, 240, 50, 0),     # far
        }
        events = [kill(100, "A0", "D0")]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        deaths = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )
        self.assertEqual(deaths[0]["nearestTeammate"], "D1")
        self.assertFalse(deaths[0]["isolated"])

        tracks["D1"] = static(0, 240, 50, 0)
        tracks["D2"] = static(0, 240, 50, 0)
        deaths = coaching.deaths_with_spacing(
            round_record, FLOORS, roster, coaching.kill_list(round_record, roster)
        )
        self.assertTrue(deaths[0]["isolated"])

    def test_spacing_series_centroid_and_spread(self):
        players = [
            player("A0", 0, "Attack"), player("A1", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"), player("D1", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 0, 0), "A1": static(46, 240, 10, 0),
            "D0": static(0, 240, 0, 0), "D1": static(0, 240, 10, 0),
        }
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        series = coaching.spacing_series(round_record, FLOORS, roster, [], step=10)
        sample = next(item for item in series if item["t"] == 60.0)
        attack = next(team for team in sample["teams"] if team["team"] == 0)
        self.assertEqual(attack["centroid"], [5.0, 0.0])
        self.assertAlmostEqual(attack["spread"], 5.0, places=2)
        self.assertEqual(attack["minPair"], 10.0)
        self.assertEqual(attack["sameFloor"], 2)

    def test_spacing_reports_roster_coverage_and_splits_floor_distances(self):
        players = [
            player("A0", 0, "Attack"), player("A1", 0, "Attack"),
            player("A2", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"), player("D1", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 0, 0, z=2.0),
            "A1": static(46, 240, 4, 0, z=2.0),
            # A2 has no track, so team coverage cannot be assumed complete.
            "D0": static(0, 240, 0, 0, z=2.0),
            "D1": static(0, 240, 3, 0, z=6.0),
        }
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        series = coaching.spacing_series(round_record, FLOORS, roster, [], step=10)
        sample = next(item for item in series if item["t"] == 60.0)
        attack = next(team for team in sample["teams"] if team["team"] == 0)
        defense = next(team for team in sample["teams"] if team["team"] == 1)
        self.assertEqual(attack["rosterCount"], 3)
        self.assertEqual(attack["trackedCount"], 2)
        self.assertEqual(attack["untracked"], ["A2"])
        self.assertEqual(attack["coverage"], 0.667)
        self.assertEqual(attack["sameFloorMinPair"], 4.0)
        self.assertIsNone(attack["crossFloorMinPair"])
        self.assertEqual(defense["crossFloorMinPair"], 3.0)
        self.assertEqual(defense["crossFloorPairs"], 1)
        self.assertEqual(
            {group["floor"] for group in defense["floorGroups"]}, {"1F", "2F"}
        )

    def test_same_floor_and_cross_floor_pairs_are_not_mixed(self):
        players = [
            player("A0", 0, "Attack"), player("A1", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"), player("D1", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 240, 0, 0), "A1": static(46, 240, 10, 0),
            "D0": static(0, 240, 0, 0, z=2.0),
            "D1": static(0, 240, 1, 0, z=6.0),  # close in XY but on another floor
        }
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        sample = next(
            item for item in coaching.spacing_series(round_record, FLOORS, roster, [], step=10)
            if item["t"] == 60.0
        )
        defense = next(team for team in sample["teams"] if team["team"] == 1)
        self.assertIsNone(defense["sameFloorMinPair"])
        self.assertEqual(defense["crossFloorMinPair"], 1.0)
        self.assertEqual(defense["crossFloorPairs"], 1)

    def test_untimed_death_stays_in_feed_order_without_elapsed_time(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        events = [
            {"type": "death", "victim": "D0", "t": None, "clock": None, "feedIndex": 3},
            {"type": "kill", "killer": "A0", "victim": "D0", "t": 50.0,
             "clock": "2:55", "feedIndex": 4},
        ]
        round_record = make_round(players, {}, events)
        roster = coaching.roster_of(round_record)
        feed = coaching.feed_summary(round_record, roster)
        self.assertEqual(feed["kills"], 1)
        self.assertEqual(feed["deaths"], 1)
        self.assertEqual(feed["timed"], 1)
        self.assertEqual(feed["untimed"], 1)
        untimed = feed["untimedRecords"][0]
        self.assertEqual(untimed["feedIndex"], 3)
        self.assertNotIn("t", untimed)
        self.assertEqual(untimed["victim"], "D0")

    def test_three_to_five_second_reply_is_coaching_trade_not_aim_trade(self):
        players = [
            player("A0", 0, "Attack"), player("A1", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"), player("D1", 1, "Defense", "Bandit"),
        ]
        events = [kill(100, "A0", "D0"), kill(103.5, "D1", "A0")]
        round_record = make_round(players, {}, events)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        trades = coaching.analyze_trades(kills, roster)
        record = trades["D0"]["deathTrades"][0]
        self.assertEqual(record["avenger"], "D1")
        self.assertEqual(record["replyAgeS"], 3.5)
        self.assertEqual(record["replyWindowS"], 5.0)
        self.assertEqual(record["responseRule"], "coaching")
        self.assertTrue(record["avengerEventId"].startswith("kill:103.5:D1:A0"))
        self.assertEqual(record["tradedAtClock"], "2:02")
        # The Aim rule is 3 s; the same reply is outside it.
        self.assertGreater(record["replyAgeS"], coaching.RESPONSE_RULES["aim"]["windowS"])
        self.assertLessEqual(record["replyAgeS"], coaching.RESPONSE_RULES["coaching"]["windowS"])

    def test_occupancy_denominators_and_phase_floors(self):
        players = [
            player("A0", 0, "Attack"), player("A1", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 200, 20, 20, z=2.0),
            "A1": static(46, 200, 30, 20, z=6.0),
            "D0": static(0, 200, 2, 2, z=2.0),
        }
        round_record = make_round(players, tracks, [], duration=200)
        roster = coaching.roster_of(round_record)
        occupancy = coaching.occupancy_breakdown(round_record, FLOORS, roster, None, 200)
        attack = next(team for team in occupancy["teams"] if team["team"] == 0)
        prep = attack["phases"]["prep"]
        action = attack["phases"]["action"]
        self.assertEqual(prep["trackedSeconds"], 0.0)
        self.assertEqual(prep["denominatorS"], 45.0 * 2)
        self.assertEqual(prep["coverage"], 0.0)
        self.assertGreater(action["trackedSeconds"], 0)
        self.assertEqual(
            {floor["floor"] for floor in action["floors"]}, {"1F", "2F"}
        )
        self.assertLess(action["coverage"], 1.0)

    def test_plant_splits_postplant_occupancy_and_roam_checkpoint(self):
        players = [
            player("A0", 0, "Attack"),
            player("D0", 1, "Defense", "Bandit"),
            player("D1", 1, "Defense", "Bandit"),
        ]
        tracks = {
            "A0": static(46, 200, 20, 20),
            "D0": static(0, 200, 2, 2),
            "D1": static(0, 200, 60, 60),
        }
        events = [plant(120, "A0")]
        round_record = make_round(players, tracks, events, duration=200)
        roster = coaching.roster_of(round_record)
        occupancy = coaching.occupancy_breakdown(round_record, FLOORS, roster, 120.0, 200)
        self.assertEqual(
            [phase["name"] for phase in occupancy["phases"]],
            ["prep", "action", "postplant"],
        )
        attack = next(team for team in occupancy["teams"] if team["team"] == 0)
        self.assertEqual(attack["phases"]["postplant"]["phaseSeconds"], 80.0)
        self.assertEqual(attack["phases"]["action"]["phaseSeconds"], 75.0)
        prep = coaching.defender_prep(round_record, FLOORS, roster)
        roam = coaching.roam_metrics(round_record, FLOORS, roster,
                                     coaching.kill_list(round_record, roster),
                                     120.0, prep["objective"])
        self.assertTrue(any(rotation["reason"] == "plant completed"
                            and rotation["player"] == "D1"
                            for rotation in roam["lateRotations"]))

    def test_route_bins_omit_missing_samples_and_attacker_prep(self):
        players = [player("A0", 0, "Attack"), player("D0", 1, "Defense", "Bandit")]
        tracks = {
            "A0": static(46, 120, 10, 10),
            "D0": [[0, 0, 0, 2, 0], [15, 1, 0, 2, 0], [60, 2, 0, 2, 0]],
        }
        round_record = make_round(players, tracks, [], duration=120)
        roster = coaching.roster_of(round_record)
        routes = coaching.route_series(round_record, FLOORS, roster, None, 120, step=15)
        attack_times = [bin["t"] for bin in routes["A0"]["bins"]]
        self.assertTrue(all(t >= 46 for t in attack_times))
        defense_times = [bin["t"] for bin in routes["D0"]["bins"]]
        self.assertIn(0.0, defense_times)
        self.assertNotIn(30.0, defense_times)  # inside a 45 s observed gap
        self.assertIn(60.0, defense_times)

    def test_round_story_ranks_supported_spatial_findings_and_spacing_changes(self):
        players = [player("A0", 0, "Attack"), player("A1", 0, "Attack")]
        tracks = {"A0": static(46, 100, 0, 0), "A1": static(46, 100, 0, 0)}
        # A1 jumps away in one sampled second, so the spread change is large.
        tracks["A1"] = static(46, 70, 0, 0) + static(71, 100, 60, 0)
        round_record = make_round(players, tracks, [], duration=100)
        roster = coaching.roster_of(round_record)
        built = coaching.build_round(round_record, FLOORS)
        self.assertTrue(built["spacingChanges"])
        self.assertTrue(built["story"])
        self.assertEqual(built["story"][0]["kind"], "spacing")
        self.assertEqual(built["story"][0]["jump"]["round"], 1)


class TempoAndRoamTest(unittest.TestCase):
    def _defense_site(self):
        players = [player(f"A{i}", 0, "Attack") for i in range(5)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {f"A{i}": static(46, 240, 60, 60) for i in range(5)}
        for i in range(5):
            tracks[f"D{i}"] = static(0, 240, 0 + i, 0)
        return players, tracks

    def test_rushed_entry_before_230(self):
        players, tracks = self._defense_site()
        tracks["A0"] = [[46, 60, 60, 2], [59.8, 60, 60, 2], [60, 0, 0, 2], [240, 0, 0, 2]]
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertEqual(tempo["entryT"], 60.0)
        self.assertTrue(tempo["rushed"])
        self.assertFalse(tempo["slow"])
        self.assertEqual(tempo["verdict"], "rushed")

    def test_late_entry_is_slow(self):
        players, tracks = self._defense_site()
        tracks["A0"] = static(46, 189, 60, 60) + [[190, 0, 0, 2]]
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertTrue(tempo["slow"])
        self.assertEqual(tempo["verdict"], "slow")

    def test_on_pace_entry(self):
        players, tracks = self._defense_site()
        tracks["A0"] = [[46, 60, 60, 2], [119.8, 60, 60, 2], [120, 0, 0, 2], [240, 0, 0, 2]]
        round_record = make_round(players, tracks, [])
        roster = coaching.roster_of(round_record)
        tempo = coaching.tempo_metrics(round_record, FLOORS, roster, None)
        self.assertFalse(tempo["slow"])
        self.assertFalse(tempo["rushed"])
        self.assertEqual(tempo["verdict"], "on pace")

    def test_roam_death_and_late_rotation(self):
        players = [player(f"A{i}", 0, "Attack") for i in range(5)]
        players += [player(f"D{i}", 1, "Defense", "Bandit") for i in range(5)]
        tracks = {f"A{i}": static(46, 240, 40, 40) for i in range(5)}
        tracks["D0"] = static(0, 240, 2, 0)       # site anchor, dies on site
        tracks["D1"] = static(0, 240, 40, 0)      # roaming, still away
        tracks["D2"] = static(0, 240, 2, 0)
        tracks["D3"] = static(0, 240, 2, 0)
        tracks["D4"] = static(0, 240, 2, 0)
        events = [kill(90, "A0", "D0"), kill(100, "A1", "D1")]
        round_record = make_round(players, tracks, events)
        roster = coaching.roster_of(round_record)
        kills = coaching.kill_list(round_record, roster)
        prep = coaching.defender_prep(round_record, FLOORS, roster)
        roam = coaching.roam_metrics(round_record, FLOORS, roster, kills, None, prep["objective"])
        d1 = next(item for item in roam["deaths"] if item["player"] == "D1")
        self.assertTrue(d1["roamDeath"])
        rotation = next(item for item in roam["lateRotations"] if item["player"] == "D1")
        self.assertEqual(rotation["nearestSupport"], "D2")
        self.assertEqual(rotation["nearestSupportDistance"], 38.0)
        self.assertTrue(rotation["supportSameFloor"])

    def test_roam_records_supported_floor_transitions(self):
        players = [player("D0", 1, "Defense", "Bandit"),
                   player("D1", 1, "Defense", "Bandit")]
        tracks = {
            "D0": static(0, 60, 2, 0, z=2.0) + static(61, 120, 2, 0, z=6.0),
            "D1": static(0, 120, 2, 0),
        }
        round_record = make_round(players, tracks, [], duration=120,
                                  sides={"team0": "Attack", "team1": "Defense"})
        roster = coaching.roster_of(round_record)
        prep = coaching.defender_prep(round_record, FLOORS, roster)
        roam = coaching.roam_metrics(round_record, FLOORS, roster, [], None, prep["objective"])
        defender = next(item for item in roam["defenders"] if item["name"] == "D0")
        self.assertEqual(defender["floorTransitions"][0]["from"], "1F")
        self.assertEqual(defender["floorTransitions"][0]["to"], "2F")
        self.assertEqual(defender["floorTransitions"][0]["t"], 61.0)

    def test_operator_gaps(self):
        players = [
            player("A0", 0, "Attack", "Thermite"), player("A1", 0, "Attack", "Thatcher"),
            player("A2", 0, "Attack", "IQ"), player("A3", 0, "Attack", "Ash"),
            player("A4", 0, "Attack", "Nomad"),
            player("D0", 1, "Defense", "Bandit"), player("D1", 1, "Defense", "Mute"),
            player("D2", 1, "Defense", "Doc"), player("D3", 1, "Defense", "Rook"),
            player("D4", 1, "Defense", "Castle"),
        ]
        round_record = make_round(players, {}, [])
        roster = coaching.roster_of(round_record)
        gaps = coaching.operator_gaps(round_record, roster)
        attack = next(item for item in gaps if item["team"] == 0)
        defense = next(item for item in gaps if item["team"] == 1)
        self.assertEqual(attack["uncovered"], [])
        self.assertIn("Information", defense["uncovered"])
        self.assertNotIn("Breach denial", defense["uncovered"])


class PosthumousAndSpacingTest(unittest.TestCase):
    """Synthetic fixture mirroring saved Coastline R6 (match 9dd756bb7b9bef72)."""

    def _round(self, *, killer_alive=False, teammate_distance=4.05, teammate_drop=True):
        players = [
            player("A0", 0, "Attack", "Kapkan"),
            player("D0", 1, "Defense", "Sens"),
            player("D1", 1, "Defense", "Montagne"),
        ]
        tracks = {
            "A0": static(0, 240, 0, 0, z=6.4),
            "D0": static(0, 240, 40, 40, z=6.4),
            "D1": static(0, 240, 40 + teammate_distance, 40, z=6.4),
        }
        events = []
        if not killer_alive:
            died = kill(144.344, "D1", "A0", clock="1:21")
            died.update({"timestampSource": "packet", "packetBracketed": True})
            events.append(died)
        last = kill(191.286, "A0", "D0", clock="0:34")
        last.update({"timestampSource": "packet", "packetBracketed": True})
        events.append(last)
        round_record = make_round(players, tracks, events)
        round_record["health"] = {
            "A0": {"scale": 110, "samples": [] if killer_alive else [
                [118.195, 64, 0, False], [140.718, 19, 0, False], [144.553, 0, 0, False],
            ]},
            "D0": {"scale": 110, "samples": [
                [46.043, 110, 0, False], [151.28, 0, 0, False],
                [163.186, 20, 0, False], [191.094, 0, 0, False],
            ]},
            "D1": {"scale": 125, "samples": [
                [46.043, 125, 0, False], [138.524, 91, 0, False],
                [138.919, 66, 0, False],
                [191.094, 4 if teammate_drop else 66, 0, False],
                [202.343, 0, 0, False],
            ]},
        }
        return round_record

    def test_health_elimination_ignores_a_revived_zero(self):
        self.assertEqual(coaching.health_elimination_time([(100.0, 0.0), (110.0, 50.0)]), None)
        self.assertEqual(coaching.health_elimination_time([(90.0, 40.0), (100.0, 0.0)]), 100.0)

    def test_health_only_elimination_keeps_its_basis(self):
        round_record = self._round(killer_alive=True)
        round_record["health"]["A0"] = {"scale": 110, "samples": [[144.553, 0, 0, False]]}
        eliminations = coaching.trusted_elimination_times(
            round_record, coaching.roster_of(round_record))
        self.assertEqual(eliminations["A0"], {"t": 144.553, "basis": "health 0 (no death event)"})

    def test_posthumous_kill_and_caught_together_fixture(self):
        built = coaching.build_round(self._round(), FLOORS)
        at_kill = [item for item in built["findings"] if item["t"] == 191.29]
        categories = [item["category"] for item in at_kill]
        self.assertIn("killer_already_eliminated", categories)
        self.assertIn("caught_together", categories)
        self.assertNotIn("untraded_death", categories)

        posthumous = next(item for item in at_kill if item["category"] == "killer_already_eliminated")
        self.assertEqual(posthumous["evidence"]["source"], "device or other (weapon not decoded)")
        self.assertEqual(posthumous["evidence"]["killerEliminatedClock"], "1:21")
        self.assertEqual(posthumous["evidence"]["eliminationBasis"], "death event")
        self.assertAlmostEqual(posthumous["evidence"]["delayS"], 46.94, places=2)
        self.assertEqual(posthumous["clock"], "0:34")

        caught = next(item for item in at_kill if item["category"] == "caught_together")
        self.assertEqual(caught["evidence"]["hpLoss"], 62.0)
        self.assertAlmostEqual(caught["evidence"]["distanceM"], 4.05, delta=0.1)
        self.assertEqual(caught["evidence"]["floor"], "2F")
        self.assertTrue(caught["evidence"]["posthumous"])
        self.assertAlmostEqual(caught["evidence"]["teammateT"], 191.094, places=2)
        # Empty subject keeps the cue visible for either player's "For you" scope.
        self.assertEqual(caught["subject"], "")
        self.assertIn("D0", caught["players"])
        self.assertIn("D1", caught["players"])
        self.assertIn("The damage source is not decoded", caught["whyItMatters"])
        # The two readings are 0.19 s apart, so they are not a same tick.
        self.assertIn("within ~0.5 s", caught["title"])
        self.assertNotIn("same tick", caught["title"])
        self.assertNotIn("same instant", caught["whyItMatters"])

    def test_health_only_posthumous_claim_is_hedged_and_names_no_source(self):
        round_record = self._round(killer_alive=True)
        # An earlier, untimed enemy kill means the 0:34 kill is not the opening
        # kill, so this fixture can prove untraded_death stays eligible.
        round_record["events"].insert(0, kill(60, "D1", "A0"))
        round_record["health"]["A0"] = {"scale": 110, "samples": [[144.553, 0, 0, False]]}
        built = coaching.build_round(round_record, FLOORS)
        categories = [item["category"] for item in built["findings"]]
        self.assertIn("killer_already_eliminated", categories)
        # HP-only evidence does not attach the firm posthumous context to the
        # spacing cue; only a packet-timed elimination does.
        caught = next(item for item in built["findings"] if item["category"] == "caught_together")
        self.assertFalse(caught["evidence"]["posthumous"])
        # A hedged posthumous claim is not proof, so the death is still an
        # untraded duel rather than being suppressed.
        self.assertIn("untraded_death", categories)
        posthumous = next(item for item in built["findings"]
                          if item["category"] == "killer_already_eliminated")
        self.assertEqual(posthumous["evidence"]["eliminationBasis"], "health 0 (no death event)")
        self.assertEqual(posthumous["evidence"]["source"], "damage source not decoded")
        text = f"{posthumous['title']} {posthumous['whyItMatters']}"
        self.assertIn("possible posthumous or device kill", text)
        self.assertIn("not a decoded death", text)
        self.assertIn("decodes no damage source", text)
        self.assertNotIn("No gunfight was possible", text)
        self.assertNotIn("this was a device", text.lower())

    def test_caught_together_says_same_recorded_tick_only_for_equal_stamps(self):
        round_record = self._round()
        round_record["health"]["D1"]["samples"] = [
            [46.043, 125, 0, False], [138.524, 91, 0, False],
            [191.286, 4, 0, False], [202.343, 0, 0, False],
        ]
        built = coaching.build_round(round_record, FLOORS)
        caught = next(item for item in built["findings"] if item["category"] == "caught_together")
        self.assertEqual(caught["evidence"]["teammateT"], caught["t"])
        self.assertIn("at the same recorded tick", caught["title"])
        self.assertNotIn("within ~0.5 s", caught["title"])

    def test_a_feed_clock_kill_is_not_a_firm_posthumous_claim(self):
        # Killer packet-eliminated at 144.344 s, credited kill only feed-clock
        # timed: the two times are not equally strong evidence.
        round_record = self._round()
        last = next(event for event in round_record["events"]
                    if event.get("killer") == "A0" and event.get("victim") == "D0")
        last["timestampSource"] = "feed_clock"
        last["packetBracketed"] = None
        built = coaching.build_round(round_record, FLOORS)
        at_kill = [item for item in built["findings"] if item["t"] == 191.29]
        categories = [item["category"] for item in at_kill]
        self.assertIn("killer_already_eliminated", categories)
        # A hedged claim must not suppress the untraded death.
        self.assertIn("untraded_death", categories)
        posthumous = next(item for item in at_kill if item["category"] == "killer_already_eliminated")
        self.assertFalse(posthumous["evidence"]["killTimeTrusted"])
        text = f"{posthumous['title']} {posthumous['whyItMatters']}"
        self.assertIn("possible posthumous kill", text)
        self.assertIn("not packet-timed", text)
        self.assertNotIn("No gunfight was possible", text)
        caught = next((item for item in at_kill if item["category"] == "caught_together"), None)
        if caught is not None:
            self.assertFalse(caught["evidence"]["posthumous"])

    def test_a_packet_death_outranks_an_earlier_zero_hp_run(self):
        round_record = self._round()
        # A terminal zero run at 140 s, but the killer's death packet at
        # 144.344 s is the stronger evidence and must not be masked by it.
        round_record["health"]["A0"] = {"scale": 110, "samples": [[140.0, 0, 0, False]]}
        eliminations = coaching.trusted_elimination_times(
            round_record, coaching.roster_of(round_record))
        self.assertEqual(eliminations["A0"]["basis"], "death event")
        self.assertAlmostEqual(eliminations["A0"]["t"], 144.344, places=3)

    def test_caught_together_compares_unrounded_stamps(self):
        # 191.286 vs 191.289 round to the same two decimals but are not equal
        # recorded ticks, so the cue must not claim a same-tick join.
        round_record = self._round()
        round_record["health"]["D1"]["samples"] = [
            [46.043, 125, 0, False], [138.524, 91, 0, False],
            [138.919, 66, 0, False], [191.289, 4, 0, False], [202.343, 0, 0, False],
        ]
        built = coaching.build_round(round_record, FLOORS)
        caught = next(item for item in built["findings"] if item["category"] == "caught_together")
        self.assertIn("within ~0.5 s", caught["title"])
        self.assertNotIn("same recorded tick", caught["title"])

    def test_an_alive_killer_is_not_posthumous(self):
        built = coaching.build_round(self._round(killer_alive=True), FLOORS)
        categories = [item["category"] for item in built["findings"]]
        self.assertNotIn("killer_already_eliminated", categories)
        # With no earlier death, the kill is an ordinary opening death, not a
        # posthumous one.
        self.assertTrue(any(item["category"] == "opening_death" and item["t"] == 191.29
                            for item in built["findings"]))

    def test_caught_together_needs_distance_and_a_health_drop(self):
        far = coaching.build_round(self._round(teammate_distance=10.0), FLOORS)
        self.assertFalse(any(item["category"] == "caught_together" for item in far["findings"]))
        no_drop = coaching.build_round(self._round(teammate_drop=False), FLOORS)
        self.assertFalse(any(item["category"] == "caught_together" for item in no_drop["findings"]))

    def test_caught_together_compares_at_the_victim_anchor_time(self):
        round_record = self._round()
        death = round_record["events"][-1]
        death.update({"victimPos": [0, 0, 5], "victimPosT": 190.5})
        round_record["tracks"]["D1"] = [[190.5, 1, 0, 5, 0], [death["t"], 20, 0, 5, 0]]
        roster = coaching.roster_of(round_record)
        def caught():
            return coaching.caught_together(round_record, FLOORS, roster, coaching.kill_list(round_record, roster), {})
        self.assertEqual(caught()[0]["distance"], 1.0)
        death["victimPos"] = None
        self.assertEqual(caught(), [])


class BuildCoachingTest(unittest.TestCase):
    def test_recorder_focus_uses_roles_not_shared_player_lists(self):
        players, tracks = five_v_five()
        events = [
            kill(50, "A0", "D0"),      # A0 opening kill (positive for A0)
            kill(55, "D1", "A0"),      # A0 untraded opening-adjacent death
        ]
        round_record = make_round(players, tracks, events, winner=1)
        native = {
            "schema": "native/1",
            "match": {"id": "m", "recordingPlayer": "A0"},
            "bounds": {"floors": FLOORS},
            "rounds": [round_record],
            "validation": {"status": "validated"},
        }
        result = coaching.build_coaching(native, "A0")
        do_well = [item["category"] for item in result["recorderFocus"]["doWell"]]
        fix = [item["category"] for item in result["recorderFocus"]["fix"]]
        self.assertIn("opening_pick", do_well)
        self.assertIn("untraded_death", fix)
        # The opponent's opening death is not A0's fix item.
        opening_death = next(
            item for item in result["rounds"][0]["findings"]
            if item["category"] == "opening_death"
        )
        self.assertEqual(opening_death["subject"], "D0")
        for item in result["recorderFocus"]["doWell"] + result["recorderFocus"]["fix"]:
            self.assertIn("jump", item)
            self.assertEqual(item["jump"]["round"], 1)

    def test_round_payload_shape(self):
        players, tracks = five_v_five()
        events = [kill(50, "A0", "D0"), plant(120, "A1")]
        round_record = make_round(players, tracks, events, winner=0)
        built = coaching.build_round(round_record, FLOORS)
        self.assertEqual(built["number"], 1)
        self.assertEqual(len(built["playerStats"]), 10)
        self.assertEqual(len(built["teamStats"]), 2)
        self.assertTrue(built["spacing"])
        self.assertEqual(set(built["heatmaps"]), {p["name"] for p in players})
        self.assertTrue(built["findings"])
        for key in ("tempo", "roam", "operatorGaps", "positions", "kost", "trades"):
            self.assertIn(key, built)


class LowAmmoDeathTest(unittest.TestCase):
    @staticmethod
    def _round():
        players = [
            player("A0", 0, "Attack", "Kapkan"),
            player("D0", 1, "Defense", "Sens"),
            player("D1", 1, "Defense", "Montagne"),
        ]
        tracks = {
            "A0": static(0, 240, 0, 0, z=6.4),
            "D0": static(0, 240, 40, 40, z=6.4),
            "D1": static(0, 240, 44, 40, z=6.4),
        }
        last = kill(191.286, "A0", "D0", clock="0:34")
        last.update({"timestampSource": "packet", "packetBracketed": True})
        return make_round(players, tracks, [last])

    def _ammo_round(self, *, known=True, mag=2, mid=True, owner=True):
        round_record = self._round()
        round_record["events"][0]["feedIndex"] = 5
        round_record["ammo"] = {
            "weapons": [],
            "kills": [{
                "feedIndex": 5, "killer": "A0", "victim": "D0", "t": 191.286,
                "timeBasis": "packet_bracketed",
                "victimKnown": known, "victimMagAtDeath": mag,
                "victimMidReload": mid if known else None,
                "victimWeapon": "f0000001" if owner else None,
                "victimOwnerBasis": "prefix-ref inferred" if owner else None,
                "victimMagAgeS": 0.1,
            }],
            "coverage": {"entities": 1, "owned": 1 if owner else 0, "samples": 4,
                         "shots": 3, "reloads": 1},
        }
        return round_record

    def test_low_magazine_death_is_reported(self):
        built = coaching.build_round(self._ammo_round(), FLOORS)
        found = [item for item in built["findings"] if item["category"] == "low_ammo_death"]
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["subject"], "D0")
        self.assertEqual(found[0]["evidence"]["magazine"], 2)
        self.assertTrue(found[0]["evidence"]["midReload"])
        self.assertNotIn("likely reload", found[0]["title"])
        self.assertIn("counter read 2", found[0]["title"])

    def test_high_magazine_death_is_not_reported(self):
        built = coaching.build_round(self._ammo_round(mag=18, mid=False), FLOORS)
        self.assertFalse(any(item["category"] == "low_ammo_death" for item in built["findings"]))

    def test_unresolved_owner_is_not_reported(self):
        built = coaching.build_round(self._ammo_round(known=False, owner=False), FLOORS)
        self.assertFalse(any(item["category"] == "low_ammo_death" for item in built["findings"]))

    def test_missing_packet_timed_elimination_is_not_reported(self):
        round_record = self._ammo_round()
        round_record["ammo"]["kills"][0]["timeBasis"] = None
        built = coaching.build_round(round_record, FLOORS)
        self.assertFalse(any(item["category"] == "low_ammo_death" for item in built["findings"]))


if __name__ == "__main__":
    unittest.main()
