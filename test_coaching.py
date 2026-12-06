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
        "killerPos": killer_pos, "victimPos": victim_pos,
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
        self.assertTrue(any(item["player"] == "D1" for item in roam["lateRotations"]))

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


if __name__ == "__main__":
    unittest.main()
