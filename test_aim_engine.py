"""Synthetic tests for aim_engine (WP2.1 engagement builder, WP3.1 Tier A metrics).

Run with ``python -m unittest -v test_aim_engine``.  No replay files needed.
"""

import math
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))

import aim_engine as ae
import native_tracks
from aim_store import AimStore
from research.native import extract

HZ = 27.0


def track(t0, t1, pos, yaw, step=1.0 / HZ, yaw_ok=lambda t: True):
    """Samples ``[t, x, y, z, yaw|None]``; ``pos(t)`` -> (x, y, z), ``yaw(t)`` -> deg."""
    out = []
    n = int(round((t1 - t0) / step))
    for i in range(n + 1):
        t = round(t0 + i * step, 3)
        x, y, z = pos(t)
        out.append([t, x, y, z, (yaw(t) % 360.0) if yaw_ok(t) else None])
    return out


def static(x, y, z=0.0):
    return lambda t: (x, y, z)


def const(deg):
    return lambda t: deg


def player(name, team, op="Op"):
    return {"name": name, "team": team, "side": "Attack" if team == 0 else "Defense", "operator": op}


def kill(t, killer, victim, headshot=False):
    return {"t": t, "type": "kill", "killer": killer, "victim": victim, "headshot": headshot,
            "clock": "1:00", "phase": "action"}


class HelperTests(unittest.TestCase):
    def test_error_sign_positive_means_right_of_target(self):
        # Facing +x; the enemy is at +y (counter-clockwise = to the left in a
        # right-handed frame), so the crosshair sits right of the target.
        err = ae.horizontal_error(0, 0, 0.0, 10, 1)
        self.assertGreater(err, 0)
        self.assertAlmostEqual(err, math.degrees(math.atan2(1, 10)), places=6)
        self.assertAlmostEqual(ae.horizontal_error(0, 0, 359.0, 10, 0), 1.0, places=6)

    def test_facing_slightly_counterclockwise_of_target_is_negative(self):
        shooter = ae.Track(track(0, 2, static(0, 0), const(4.0)))
        target = ae.Track(track(0, 2, static(10, 0), const(180.0)))
        metrics = ae.compute_metrics(shooter, target, 1.0, 1.5)
        self.assertEqual(metrics["horizontal_error_deg"], -4.0)

    def test_bands_and_labels(self):
        self.assertEqual(ae.distance_band(4.9), "0-5 m")
        self.assertEqual(ae.distance_band(39), "20-40 m")
        self.assertEqual(ae.elevation_rel(0.4), "same floor")
        self.assertEqual(ae.elevation_rel(4.0), "above")
        self.assertEqual(ae.elevation_rel(-4.0), "below")
        self.assertEqual(ae.motion_label(2.0), "moving")
        self.assertEqual(ae.motion_label(0.1), "planted")
        self.assertAlmostEqual(ae.head_widths(45.0, 0.25), 1.0)
        self.assertIsNone(ae.head_widths(85.0, 10))

    def test_map_slug_and_played_at(self):
        self.assertEqual(ae.map_slug("BankY10"), "bank")
        self.assertEqual(ae.map_slug("ClubHouseY10"), "clubhouse")
        self.assertEqual(ae.map_slug("Map(436375283234)", [
            "2F Hookah Lounge, 2F Billiards Room", "1F Kitchen, 1F Service Entrance"]), "coastline")
        self.assertEqual(ae.map_slug("Map(441408792952)", ["B1 Kayaks, B1 Supply Room",
                                                         "2F Server Room, 2F Radar Room"]), "kanal")
        self.assertEqual(ae.map_slug("Map(434715462383)", ["2F Kids' Dorms, 2F Dorms Main Hall"]), "oregon")
        self.assertEqual(ae.map_slug("NighthavenLabsY10", ["2F Command Center, 2F Servers"]), "nighthaven")
        self.assertEqual(ae.map_slug("Map(419965653950)", ["2F Cigar Room, 2F Pool"]), "calypso")
        self.assertEqual(ae.map_display("NighthavenLabsY10", None), "Nighthaven Labs")
        self.assertEqual(ae.map_display("ConsulateY10", None), "Consulate")
        self.assertEqual(ae.map_display("Map(419965653950)", None), "Unlisted map")
        raw = [{"map": {"name": "Map(419965653950)"}}, {"map": {"name": "ConsulateY10"}}]
        self.assertEqual(ae.match_record({}, raw, match_id="m", name="m")["map_name"], "Consulate")
        self.assertEqual(ae.played_at_from_name("Match-2026-12-01_19-28-07-25504"), "2026-12-01T19:28:07")
        self.assertIsNone(ae.played_at_from_name("whatever"))

    def test_yaw_gap_includes_window_edges(self):
        tr = ae.Track(track(0, 2, static(0, 0), const(0), yaw_ok=lambda t: not (0.5 < t < 1.0)))
        self.assertGreater(tr.max_yaw_gap_ms(0.6, 0.9), 400)
        self.assertLess(tr.max_yaw_gap_ms(1.2, 1.8), 50)


class ContactTests(unittest.TestCase):
    def facing_window(self, windows):
        return lambda t: 180.0 if any(a <= t <= b for a, b in windows) else 90.0

    def pair(self, windows, *, dz=0.0, dist=20.0):
        a = ae.Track(track(0, 10, static(0, 0), const(90.0)))           # never faces B
        b = ae.Track(track(0, 10, static(dist, 0, dz), self.facing_window(windows)))
        return a, b

    def test_contact_starts_when_approaching_within_30m(self):
        a = ae.Track(track(0, 10, static(0, 0), const(0.0)))
        b = ae.Track(track(0, 10, lambda t: (60 - 5 * t, 0, 0), const(180.0)))
        eps = ae.detect_contacts(a, b, 0, 10)
        self.assertEqual(len(eps), 1)
        self.assertAlmostEqual(eps[0]["start"], 6.0, delta=0.06)
        self.assertAlmostEqual(eps[0]["end"], 10.0, delta=0.06)

    def test_contacts_shorter_than_400ms_are_dropped(self):
        a, b = self.pair([(2.0, 2.35)])
        self.assertEqual(ae.detect_contacts(a, b, 0, 10), [])
        a, b = self.pair([(2.0, 2.6)])
        eps = ae.detect_contacts(a, b, 0, 10)
        self.assertEqual(len(eps), 1)
        self.assertAlmostEqual(eps[0]["start"], 2.0, delta=0.06)

    def test_separation_over_6s_splits_contacts(self):
        a, b = self.pair([(1.0, 2.0), (7.5, 8.5)])
        eps = ae.detect_contacts(a, b, 0, 10)
        self.assertEqual(len(eps), 1)
        self.assertEqual(len(eps[0]["starts"]), 2)
        a, b = self.pair([(1.0, 2.0), (8.5, 9.5)])
        self.assertEqual(len(ae.detect_contacts(a, b, 0, 10)), 2)

    def test_floor_and_distance_gates(self):
        floors = [{"name": "1F", "zMin": -1.0, "zMax": 1.0},
                  {"name": "2F", "zMin": 1.0, "zMax": 5.0}]
        for dz, dist, count in ((4.0, 20.0, 0), (1.3, 20.0, 1), (1.5, 20.0, 0), (0, 30.01, 0)):
            with self.subTest(dz=dz, dist=dist):
                a, b = self.pair([(2.0, 4.0)], dz=dz, dist=dist)
                self.assertEqual(len(ae.detect_contacts(a, b, 0, 10, floors)), count)
        a = ae.Track(track(0, 10, static(0, 0, 2), const(0)))
        b = ae.Track(track(0, 10, static(20, 0, 4), const(180)))
        self.assertEqual(len(ae.detect_contacts(a, b, 0, 10, floors)), 1)

    def test_contacts_require_one_continuously_facing_actor(self):
        a = ae.Track(track(0, 10, static(0, 0), lambda t: 0 if 2 <= t <= 2.25 else 21))
        b = ae.Track(track(0, 10, static(20, 0), self.facing_window([(2.2, 2.45)])))
        self.assertEqual(ae.detect_contacts(a, b, 0, 10), [])

    def test_contact_yaw_does_not_hold_across_gap(self):
        a = ae.Track(track(0, 3, static(0, 0), const(359), yaw_ok=lambda t: t in (0.0, 0.111, 3.0)))
        b = ae.Track(track(0, 3, static(20, 0), const(90)))
        self.assertIsNotNone(a.yaw_bracketed(0.05, ae.FACING_YAW_MAX_GAP_S))
        self.assertIsNone(a.yaw_bracketed(0.15, ae.FACING_YAW_MAX_GAP_S))
        self.assertEqual(ae.detect_contacts(a, b, 0, 3), [])


class MetricTests(unittest.TestCase):
    def test_vertical_placement_and_range_use_distinct_geometry(self):
        # B has an equal-eye sightline 36.87° above A. A aims 8.13° above
        # that point while its planar yaw is ten degrees to the left.
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, 45],
                      [1.2, 0, 0, 0, 10, "b803", True, None],
                      [1.4, 0, 0, 0, 10, "b803", True, 30]])
        e = ae.Track([[1, 4, 0, 3], [1.2, 4, 0, 3], [1.4, 4, 0, 3]])
        m = ae.compute_metrics(p, e, 1, 1.4)
        self.assertEqual((m["pitch_deg"], m["pitch_kill_deg"]), (45, 30))
        self.assertEqual((m["vertical_error_deg"], m["vertical_error_kill_deg"]), (8.13, -6.87))
        self.assertEqual(m["vertical_error_head"], 2.86)
        self.assertEqual(m["plot_vertical_error_head"], 2.86)
        self.assertEqual((m["plot_t"], m["plot_vertical_error_deg"], m["plot_distance_m"], m["plot_yaw_source"]),
                         (1, 8.13, 5, "b803"))
        self.assertEqual((m["distance_m"], m["distance_source"], m["distance_kind"]), (5, "anchor", "3d"))
        self.assertEqual((m["horizontal_error_deg"], m["horizontal_error_head"]), (-10, -2.82))
        self.assertEqual(ae._error_series(p, e, 1, 1.4)["verticalError"], [[1, 8.13], [1.2, None], [1.4, -6.87]])
        at_gap = ae.compute_metrics(p, e, 1.2, 1.2)
        self.assertIsNone(at_gap["pitch_deg"])
        self.assertIsNone(at_gap["vertical_error_kill_deg"])
        self.assertIn("100 ms", at_gap["reasons"]["verticalErrorDeg"])

    def test_pitch_can_be_present_without_a_target_or_future_aim_at_the_end(self):
        p = ae.Track([[1, 0, 0, 0, 0, "b803", True, 8], [1.2, 0, 0, 0, 0, "b803", True, 19]])
        m = ae.compute_metrics(p, ae.Track(None), 1, 1.19)
        self.assertEqual(m["pitch_deg"], 8)
        self.assertIsNone(m["vertical_error_deg"])
        self.assertIsNone(m["pitch_kill_deg"])
        self.assertIn("paired positions", m["reasons"]["verticalErrorDeg"])
        self.assertIsNone(ae.vertical_error((0, 0, 0), (0, 0, 0), 0))

    def test_target_plot_requires_pitch_at_the_horizontal_sample_time(self):
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, None],
                      [1.04, 0, 0, 0, None, None, True, 8],
                      [1.1, 0, 0, 0, 2, "b803", True, 4]])
        e = ae.Track([[1, 5, 0, 0], [1.1, 5, 0, 0]])
        m = ae.compute_metrics(p, e, 1, 1.1)
        self.assertEqual(m["horizontal_error_deg"], -10)
        self.assertEqual(m["vertical_error_deg"], 8)
        self.assertIsNone(m["plot_vertical_error_head"])
        self.assertIn("same yaw sample", m["reasons"]["plotVerticalErrorHead"])

    def test_kill_plot_pairs_heading_and_pitch_at_one_yaw_tick_at_the_end(self):
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, 45],
                      [1.2, 0, 0, 0, 10, "b803", True, None],
                      [1.4, 0, 0, 0, 10, "b803", True, 30],
                      [1.5, 0, 0, 0, None, None, True, None]])
        e = ae.Track([[1, 4, 0, 3], [1.2, 4, 0, 3], [1.4, 4, 0, 3], [1.5, 4, 0, 3]])
        for end_t in (1.4, 1.45, 1.5):
            with self.subTest(end_t=end_t):
                m = ae.compute_metrics(p, e, 1, end_t)
                self.assertEqual((m["plot_kill_t"], m["plot_kill_vertical_error_deg"], m["plot_kill_yaw_source"]),
                                 (1.4, -6.87, "b803"))
                self.assertEqual(m["plot_kill_vertical_error_head"], -2.41)
                self.assertEqual(m["horizontal_error_kill_head"], -2.82)
                self.assertTrue(m["paired_kill_gap_checked"])
                self.assertNotIn("plotKillVerticalErrorHead", m["reasons"])

    def test_kill_plot_is_missing_across_a_position_gap(self):
        p = [[1, 0, 0, 0, 10, "b803", True, 45],
             [1.4, 0, 0, 0, 10, "b803", True, 30],
             [1.45, 0, 0, 0, None, None, True, None]]
        e = [[1, 4, 0, 3], [1.4, 4, 0, 3], [1.45, 4, 0, 3]]
        gap = [[1.42, None, None, None]]
        for player_rows, enemy_rows in ((p[:-1] + gap + p[-1:], e), (p, e[:-1] + gap + e[-1:])):
            with self.subTest(player_has_gap=len(player_rows) > len(p)):
                m = ae.compute_metrics(ae.Track(player_rows), ae.Track(enemy_rows), 1, 1.45)
                self.assertIsNone(m["plot_kill_vertical_error_head"])
                self.assertNotIn("plot_kill_t", m)
                self.assertIn("same yaw sample", m["reasons"]["plotKillVerticalErrorHead"])

    def test_kill_plot_uses_a_steady_facing_only_without_a_recorded_one(self):
        enemy = ae.Track([[1, 4, 0, 3], [1.2, 4, 0, 3], [1.4, 4, 0, 3]])
        steady = [1.35, 0, 0, 0, 10, "steady", True, 30]
        for first, source, tick in (([1, 0, 0, 0, 10, "b803", True, 45], "steady", 1.35),
                                    ([1.32, 0, 0, 0, 10, "b803", True, 45], "b803", 1.32)):
            m = ae.compute_metrics(ae.Track([first, steady, [1.4, 0, 0, 0, None]]), enemy, 1, 1.4)
            self.assertEqual((m["plot_kill_t"], m["plot_kill_yaw_source"]), (tick, source))

    def test_kill_plot_requires_both_positions_at_the_elimination_anchor(self):
        p = [[1, 0, 0, 0, 10, "b803", True, 30]]
        e = [[1, 4, 0, 3]]
        for player_rows, enemy_rows in ((p, e + [[1.05, 4, 0, 3]]), (p + [[1.05, 0, 0, 0, None]], e)):
            m = ae.compute_metrics(ae.Track(player_rows), ae.Track(enemy_rows), 1, 1.05)
            self.assertIsNone(m["plot_kill_vertical_error_head"])
            self.assertIsNone(m["horizontal_error_kill_deg"])
            self.assertEqual(m["reasons"]["plotKillVerticalErrorHead"], "no position for one player at elimination")

    def test_kill_plot_requires_an_exact_pitch_row_at_the_yaw_tick(self):
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, 45],
                      [1.37, 0, 0, 0, None, None, True, 30],
                      [1.4, 0, 0, 0, 10, "b801", True, None]])
        e = ae.Track([[1, 4, 0, 3], [1.37, 4, 0, 3], [1.4, 4, 0, 3]])
        m = ae.compute_metrics(p, e, 1, 1.4)
        self.assertIsNone(m["plot_kill_vertical_error_head"])
        self.assertEqual(m["vertical_error_kill_deg"], -6.87)
        self.assertIn("yaw sample", m["reasons"]["plotKillVerticalErrorHead"])
        # the heading record is still known although the vertical did not pair
        s = ae.engagement_summary({"metrics": m})
        self.assertEqual((s["yawSource"], s["killYawSource"]), ("b803", "b801"))
        # the contact point is unaffected and still pairs at its own tick
        self.assertEqual(m["plot_t"], 1)

    def test_kill_plot_never_uses_a_yaw_tick_after_the_end(self):
        # The victim track is clipped at the death anchor, as in a real round.
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, 45],
                      [1.45, 0, 0, 0, 10, "b803", True, 30]])
        e = ae.Track([[1, 4, 0, 3], [1.4, 4, 0, 3], [1.45, 4, 0, 3]], 1.4)
        m = ae.compute_metrics(p, e, 1, 1.4)
        self.assertNotIn("plot_kill_t", m)
        self.assertIsNone(m["plot_kill_vertical_error_head"])
        self.assertIsNone(m["horizontal_error_kill_deg"])
        self.assertIsNone(m["horizontal_error_kill_head"])
        self.assertEqual(m["reasons"]["horizontalErrorKillDeg"], "no yaw sample within 100 ms at or before elimination")
        self.assertEqual(m["reasons"]["plotKillVerticalErrorHead"], m["reasons"]["horizontalErrorKillDeg"])

    def test_facing_reason_names_the_death_lead_in(self):
        p = ae.Track([[1, 0, 0, 0, None], [1.5, 0, 0, 0, None], [2, 0, 0, 0, None]])
        e = ae.Track([[1, 4, 0, 0], [1.5, 4, 0, 0], [2, 4, 0, 0]])
        m = ae.compute_metrics(p, e, 1, 2, player_died=True, died_to_enemy=True)
        self.assertEqual(m["reasons"]["facingKiller"], "no yaw sample within 100 ms of death − 0.5 s")

    def test_kill_yaw_picks_the_latest_sample_at_or_before_the_end_not_the_nearest(self):
        # The sample at 1.42 is nearer to the kill at 1.4 but lies after the
        # clipped victim track; the earlier 1.33 sample must be used for both
        # the horizontal kill error and the plot point.
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, 45],
                      [1.33, 0, 0, 0, 10, "b803", True, 30],
                      [1.42, 0, 0, 0, 40, "b803", True, 20]])
        e = ae.Track([[1, 4, 0, 3], [1.33, 4, 0, 3], [1.4, 4, 0, 3], [1.42, 4, 0, 3]], 1.4)
        m = ae.compute_metrics(p, e, 1, 1.4)
        self.assertEqual((m["plot_kill_t"], m["plot_kill_vertical_error_deg"]), (1.33, -6.87))
        self.assertEqual((m["horizontal_error_kill_deg"], m["horizontal_error_kill_head"]), (-10, -2.82))
        self.assertEqual(m["plot_kill_vertical_error_head"], -2.41)
        self.assertEqual((m["plot_kill_horizontal_error_head"], m["plot_kill_horizontal_error_deg"]), (-2.82, -10))
        self.assertNotIn("horizontalErrorKillDeg", m["reasons"])
        self.assertNotIn("plotKillVerticalErrorHead", m["reasons"])

    def test_kill_yaw_older_than_100_ms_is_not_used(self):
        p = ae.Track([[1, 0, 0, 0, 10, "b803", True, 45], [1.25, 0, 0, 0, 10, "b803", True, 30],
                      [1.4, 0, 0, 0, None, None, True, None]])
        e = ae.Track([[1, 4, 0, 3], [1.4, 4, 0, 3]], 1.4)
        m = ae.compute_metrics(p, e, 1, 1.4)
        self.assertIsNone(m["horizontal_error_kill_deg"])
        self.assertIn("100 ms", m["reasons"]["horizontalErrorKillDeg"])
        self.assertNotIn("one player", m["reasons"]["horizontalErrorKillDeg"])

    def test_elimination_plot_is_not_produced_for_a_proximity_only_contact(self):
        def pawn(rows):
            return [row + ["b803", True, 0.0] for row in rows]
        rnd = duel_round()
        rnd["tracks"] = {name: pawn(rows) for name, rows in rnd["tracks"].items()}
        engs, _ = ae.build_round_engagements(rnd, {}, contacts_for=["A", "E"])
        prox = [e for e in engs if e["confidence"] == "proximity_only"]
        anchored = [e for e in engs if e["confidence"] == "kill_anchored"]
        self.assertTrue(prox and anchored)
        for e in prox:
            m = e["metrics"]
            self.assertIsNone(m["plot_kill_vertical_error_head"])
            self.assertNotIn("plot_kill_t", m)
            self.assertIn("proximity-only", m["reasons"]["plotKillVerticalErrorHead"])
            s = ae.engagement_summary(e)
            self.assertIsNone(s["plotKillVerticalErrorHead"])
            self.assertIsNone(s["plotKillHorizontalErrorHead"])
        won = next(e for e in anchored if e["player"] == "A" and e["enemy"] == "B")
        self.assertIsNotNone(won["metrics"]["plot_kill_t"])
        self.assertTrue(ae.engagement_summary(won)["killPlotComputed"])

    def flick(self, yaw_ok=lambda t: True, overshoot=False):
        def yaw(t):
            if t < 5.0:
                return 30.0
            if t < 5.2:
                return 30.0 - (35.0 if overshoot else 30.0) * (t - 5.0) / 0.2
            if overshoot and t < 5.4:
                return -5.0 + 5.0 * (t - 5.2) / 0.2
            return 0.0
        player_tr = ae.Track(track(0, 8, static(0, 0), yaw, yaw_ok=yaw_ok))
        enemy_tr = ae.Track(track(0, 8, static(20, 0), const(180.0)))
        return ae.compute_metrics(player_tr, enemy_tr, 5.0, 7.0)

    def test_time_to_align_peak_speed_and_contact_error(self):
        m = self.flick()
        self.assertAlmostEqual(m["horizontal_error_deg"], -30.0, delta=0.5)
        self.assertGreaterEqual(m["time_to_align_ms"], 150)
        self.assertLessEqual(m["time_to_align_ms"], 230)
        self.assertGreater(m["peak_yaw_speed_deg_s"], 120)
        self.assertFalse(m["overshoot"])
        self.assertTrue(m["aligned"])
        self.assertLess(m["max_yaw_gap_ms"], 60)
        self.assertEqual(m["distance_band"], "20-40 m")  # 20 m is the 20-40 band edge
        self.assertEqual(m["elevation_rel"], "same floor")
        self.assertEqual(m["motion"], "planted")
        self.assertEqual(m["role"], "both_static")

    def test_overshoot_detected(self):
        m = self.flick(overshoot=True)
        self.assertTrue(m["overshoot"])
        self.assertGreater(m["overshoot_deg"], 2.0)

    def test_yaw_gap_gate_nulls_timing_metrics_with_reason(self):
        m = self.flick(yaw_ok=lambda t: not (5.0 < t < 5.4))
        self.assertIsNone(m["time_to_align_ms"])
        self.assertTrue(m["reasons"]["timeToAlignMs"].startswith("yaw gap"))
        self.assertIsNone(m["peak_yaw_speed_deg_s"])
        self.assertIn("150 ms", m["reasons"]["peakYawSpeedDegS"])
        self.assertGreaterEqual(m["max_yaw_gap_ms"], 380)

    def test_instant_error_needs_yaw_within_100ms(self):
        m = self.flick(yaw_ok=lambda t: not (4.8 < t < 5.2))
        self.assertIsNone(m["horizontal_error_deg"])
        self.assertIn("100 ms", m["reasons"]["horizontalErrorDeg"])

    def test_never_aligned(self):
        player_tr = ae.Track(track(0, 8, static(0, 0), const(40.0)))
        enemy_tr = ae.Track(track(0, 8, static(20, 0), const(180.0)))
        m = ae.compute_metrics(player_tr, enemy_tr, 5.0, 6.0)
        self.assertIsNone(m["time_to_align_ms"])
        self.assertIn("not confirmed", m["reasons"]["timeToAlignMs"])
        self.assertIsNone(m["aligned"])

    def test_alignment_requires_100ms_after_contact_and_before_end(self):
        p = ae.Track([[t, 0, 0, 0, 0] for t in (4.95, 5.0, 5.05, 5.099, 5.10)])
        e = ae.Track([[5.0, 10, 0, 0, None], [5.1, 10, 0, 0, None]])
        self.assertIsNone(ae.compute_metrics(p, e, 5.0, 5.099)["time_to_align_ms"])
        self.assertIsNone(ae.compute_metrics(p, e, 5.05, 5.1)["time_to_align_ms"])
        self.assertEqual(ae.compute_metrics(p, e, 5.0, 5.1)["time_to_align_ms"], 0)

    def test_exact_yaw_gap_and_no_overshoot_at_wrap_or_outside_flick(self):
        e = ae.Track([[100 + i / 10, 10, 0, 0, None] for i in range(5)])
        p = ae.Track([[100, 0, 0, 0, -179], [100.15, 0, 0, 0, 179]])
        result = ae.compute_metrics(p, e, 100, 100.15)
        self.assertIsNotNone(result["peak_yaw_speed_deg_s"])
        self.assertFalse(result["overshoot"])
        p = ae.Track([[100, 0, 0, 0, 10], [100.151, 0, 0, 0, -10]])
        self.assertIsNone(ae.compute_metrics(p, e, 100, 100.151)["overshoot"])
        p = ae.Track([[100, 0, 0, 0, 10], [100.05, 0, 0, 0, 0], [100.15, 0, 0, 0, 0],
                      [100.4, 0, 0, 0, -20]])
        self.assertFalse(ae.compute_metrics(p, e, 100, 100.4)["overshoot"])

    def test_role_peeker(self):
        player_tr = ae.Track(track(0, 8, lambda t: (3.0 * t, 10, 0), const(-90.0)))
        enemy_tr = ae.Track(track(0, 8, static(10, 0), const(90.0)))
        m = ae.compute_metrics(player_tr, enemy_tr, 3.0, 4.0)
        self.assertEqual(m["role"], "peeker")
        self.assertEqual(m["motion"], "moving")


def duel_round():
    """A (team 0) kills B at ~9.2 s; C (team 1) kills A at ~11.4 s; D never fights.

    B's pawn lingers as a corpse after its death packet; D's track ends early
    with no kill (disconnect)."""
    tracks = {
        "A": track(0, 11.4, static(0, 0), const(0.0)),                       # faces B
        "B": track(0, 14.0, static(15, 0), const(180.0)),                     # corpse after 10.07
        "C": track(0, 20.0, static(0, 20), const(-90.0)),                     # faces A
        "D": track(0, 20.0, static(-200, 0), const(0.0)),
        "E": track(0, 20.0, static(0, -8), const(0.0)),                       # A's teammate
    }
    return {
        "number": 1, "site": "1F Test", "winner": 1,
        "players": [player("A", 0, "Ash"), player("E", 0, "Sledge"), player("B", 1, "Mute"),
                    player("C", 1, "Doc"), player("D", 1, "Rook")],
        "tracks": tracks,
        "events": [kill(10.0, "A", "B", headshot=True), kill(11.5, "C", "A")],
        "validation": {"pawnsMapped": 5, "pawnsExpected": 5, "deathsWithin2s": 1, "killsUnder45m": 1},
    }


class BuilderTests(unittest.TestCase):
    def setUp(self):
        self.rnd = duel_round()
        self.engs, self.report = ae.build_round_engagements(self.rnd, {"extractor": "test"})

    def of(self, who, confidence=None):
        return [e for e in self.engs if e["player"] == who
                and (confidence is None or e["confidence"] == confidence)]

    def test_every_enemy_kill_maps_to_one_kill_anchored_engagement_per_side(self):
        for k in self.rnd["events"]:
            for me, other in ((k["killer"], k["victim"]), (k["victim"], k["killer"])):
                hits = [e for e in self.of(me, "kill_anchored") if e["enemy"] == other
                        and abs(e["metrics"]["packet_t"] - k["t"]) < 1e-6]
                self.assertEqual(len(hits), 1, (me, other))

    def test_anchor_uses_victims_last_sample(self):
        a_death = [e for e in self.of("A", "kill_anchored") if e["enemy"] == "C"][0]
        self.assertAlmostEqual(a_death["t_end"], 11.4, delta=0.04)
        self.assertEqual(a_death["metrics"]["anchor_method"], "victim_last_sample")
        b_death = [e for e in self.of("B", "kill_anchored")][0]
        self.assertLessEqual(b_death["t_end"], 10.1 + 1e-6)

    def test_outcomes_trade_and_flags(self):
        a_vs_b = [e for e in self.of("A", "kill_anchored") if e["enemy"] == "B"][0]
        b_vs_a = self.of("B", "kill_anchored")[0]
        a_vs_c = [e for e in self.of("A", "kill_anchored") if e["enemy"] == "C"][0]
        c_vs_a = [e for e in self.of("C", "kill_anchored") if e["enemy"] == "A"][0]
        self.assertEqual(a_vs_b["outcome"], "traded")   # A died 2.2 s after killing B
        self.assertEqual(b_vs_a["outcome"], "traded")
        self.assertEqual(a_vs_c["outcome"], "lost")
        self.assertEqual(c_vs_a["outcome"], "won")
        self.assertTrue(a_vs_b["metrics"]["player_killed"])
        self.assertTrue(a_vs_b["headshot"])
        self.assertTrue(a_vs_b["metrics"]["opening"])
        self.assertFalse(a_vs_c["metrics"]["opening"])
        self.assertTrue(a_vs_c["metrics"]["player_died"])
        self.assertIsNone(a_vs_c["headshot"])
        self.assertIsNotNone(a_vs_c["metrics"]["facing_killer"])
        self.assertFalse(a_vs_c["metrics"]["facing_killer"])  # A faced B, not C
        self.assertTrue(b_vs_a["metrics"]["facing_killer"])

    def test_no_engagement_crosses_a_death(self):
        deaths = self.report["deaths"]
        for e in self.engs:
            for name in (e["player"], e["enemy"]):
                if name in deaths:
                    self.assertLessEqual(e["t_end"], deaths[name] + 1e-6, e)

    def test_corpse_and_far_players_create_no_contacts(self):
        for e in self.engs:
            if e["confidence"] == "proximity_only":
                self.assertNotIn("B", (e["player"], e["enemy"]))
                self.assertNotIn("D", (e["player"], e["enemy"]))

    def test_contacts_absorbed_by_kills_and_teammate_contact_kept(self):
        # A vs C contact led to the kill: absorbed, never also proximity_only.
        self.assertFalse([e for e in self.of("A", "proximity_only") if e["enemy"] == "C"])
        # E (A's teammate) faces nobody but C faces... C faces -y toward A, and E sits at
        # (0, -8): 28 m away, bearing -90 -> C faces E too: a contact with no kill.
        e_vs_c = [e for e in self.of("E", "proximity_only") if e["enemy"] == "C"]
        self.assertEqual(len(e_vs_c), 1)
        self.assertEqual(e_vs_c[0]["outcome"], "none")

    def test_samples_blob_shape(self):
        e = [e for e in self.of("A", "kill_anchored") if e["enemy"] == "B"][0]
        blob = e["samples"]
        self.assertEqual(set(blob), {"window", "actors", "events", "series"})
        roles = {a["name"]: a["role"] for a in blob["actors"]}
        self.assertEqual(roles["A"], "player")
        self.assertEqual(roles["B"], "enemy")
        self.assertEqual(roles["E"], "teammate")
        self.assertEqual(roles["C"], "opponent")
        actor_a = [a for a in blob["actors"] if a["name"] == "A"][0]
        full = actor_a["track"]
        thin = [a for a in blob["actors"] if a["name"] == "C"][0]["track"]
        self.assertIn("nextSampleT", actor_a)
        self.assertIn("nextObservedT", actor_a)
        self.assertGreater(len(full), 2.5 * len(thin))
        self.assertLessEqual(blob["window"]["t0"], e["t_start"] - 1.5 + 1e-6)
        self.assertTrue(blob["series"]["yawError"])
        self.assertTrue(any(ev["type"] == "kill" for ev in blob["events"]))

    def test_thinned_bystander_keeps_the_native_death_tick_and_position_provenance(self):
        rnd = duel_round()
        rnd["tracks"]["D"] = [
            [9.001, 1, 2, 3, 5, "body", True],
            [9.1, 1.5, 2, 3, 6, "view", False],
            [9.301, 3, 2, 3, None, None, True],
            [9.373, 3.215, 2, 3.42, None, None, True],
            [9.403, 3.337, 2, 3.5, 8, "view", False],
            [9.5, 4, 2, 3.6, 9, "body", True],
        ]
        rnd["events"].append(kill(9.43, "E", "D"))
        engs, _ = ae.build_round_engagements(rnd, {}, contacts_for=[])
        samples = next(e["samples"] for e in engs if (e["player"], e["enemy"]) == ("A", "B"))
        bystander = next(a for a in samples["actors"] if a["name"] == "D")
        self.assertEqual(bystander["role"], "opponent")
        self.assertEqual(bystander["deathT"], 9.373)
        self.assertEqual([row[0] for row in bystander["track"]], [9.001, 9.201, 9.373])
        self.assertEqual([row[6] for row in bystander["track"]], [True, False, True])
        self.assertEqual(bystander["track"][-1], [9.373, 3.215, 2, 3.42, None, None, True])
        self.assertEqual(next(e for e in samples["events"] if e["victim"] == "D")["t"], 9.373)

    def test_thinned_track_cannot_fabricate_a_death_endpoint_across_a_gap(self):
        raw = [[9.001, 1, 2, 3, 5, "body", True], [9.55, 2, 2, 3, 6, "view", False],
               [10.9, 3, 2, 3, 7, "body", True]]
        for cutoff in (9.55, 10.2):  # explicitly resampled tick, then a tick with no row at all
            with self.subTest(cutoff=cutoff):
                rows = ae.Track(raw, cutoff).thinned(9, 11)
                self.assertEqual([row[0] for row in rows if row[1] is not None], [9.001])

    def test_full_track_keeps_source_xyz_flags_and_marks_legacy_rows_unknown(self):
        raw = [[9.001, 1, 2, 3, 5, "body", True, None], [9.1, 2, 2, 3, 6, "view", False, 4],
               [9.201, 3, 2, 3, 7]]
        tr = ae.Track(raw)
        self.assertEqual(tr.window(9, 9.3), [[9.001, 1, 2, 3, 5, None, True],
                                             [9.1, 2, 2, 3, 6, 4, False],
                                             [9.201, 3, 2, 3, 7, None, None]])
        self.assertEqual(tr.yaw_sources(9, 9.3), ["body", "view", None])

    def test_player_filter_and_contacts_for(self):
        only_a, _ = ae.build_round_engagements(self.rnd, {}, player="A")
        self.assertTrue(only_a)
        self.assertTrue(all(e["player"] == "A" for e in only_a))
        no_contacts, _ = ae.build_round_engagements(self.rnd, {}, contacts_for=[])
        self.assertTrue(all(e["confidence"] == "kill_anchored" for e in no_contacts))
        self.assertEqual(len(no_contacts), 4)

    def test_team_kills_are_anchored_once_per_player_without_aim_metrics(self):
        rnd = duel_round()
        rnd["events"].append(kill(12.0, "E", "A"))  # A already dead -> ignored
        rnd["events"].append(kill(13.0, "C", "D"))   # team kill
        engs, report = ae.build_round_engagements(rnd, {})
        self.assertEqual([x["reason"] for x in report["excluded"]], ["team kill"])
        rows = [e for e in engs if {e["player"], e["enemy"]} == {"C", "D"}]
        self.assertCountEqual([e["player"] for e in rows], ["C", "D"])
        self.assertTrue(all(e["confidence"] == "kill_anchored" and not ae._is_duel(e) for e in rows))
        self.assertTrue(all(e["metrics"].get("horizontal_error_deg") is None for e in rows))

    def test_posthumous_trap_kill_is_anchored_but_not_a_duel(self):
        rnd = duel_round()
        # E kills D at 12 s; D is credited with killing E at 16 s (a trap).
        rnd["tracks"]["D"] = track(0, 12.0, static(-20, 0), const(0.0))
        rnd["tracks"]["E"] = track(0, 16.0, static(0, -18), const(90.0))
        rnd["events"] += [kill(12.05, "E", "D"), kill(16.05, "D", "E")]
        engs, report = ae.build_round_engagements(rnd, {})
        reasons = [x["reason"] for x in report["excluded"]]
        self.assertEqual(len(reasons), 1)
        self.assertTrue(reasons[0].startswith("posthumous kill"), reasons)
        rows = [e for e in engs if e["confidence"] == "kill_anchored"
                and abs(e["metrics"]["packet_t"] - 16.05) < 1e-6]
        self.assertCountEqual([e["player"] for e in rows], ["D", "E"])
        self.assertTrue(all(not ae._is_duel(e) and e["t_start"] == e["t_end"] for e in rows))
        self.assertTrue(all(e["samples"]["window"]["killT"] == 16.0 for e in rows))
        for e in engs:
            for actor in e["samples"]["actors"]:
                if actor["deathT"] is not None:
                    self.assertTrue(all(s[0] <= actor["deathT"] + 1e-6 for s in actor["track"]))

    def test_near_simultaneous_events_keep_their_own_death_anchors(self):
        rnd = duel_round()
        rnd["tracks"]["A"] = track(0, 9.8, static(0, 0), const(0.0))
        rnd["tracks"]["B"] = track(0, 10.0, static(15, 0), const(180.0))
        rnd["events"] = [kill(10.0, "A", "B"), kill(10.1, "B", "A")]
        engs, report = ae.build_round_engagements(rnd, {})
        a_kill = [e for e in engs if e["player"] == "A" and e["metrics"]["player_killed"]][0]
        self.assertEqual(a_kill["t_end"], report["deaths"]["B"])
        self.assertEqual(a_kill["metrics"]["event_class"], "posthumous")
        self.assertEqual(a_kill["outcome"], "traded")
        self.assertEqual(len([e for e in engs if e["confidence"] == "kill_anchored"]), 4)

    def test_reciprocal_elimination_does_not_reuse_the_earlier_death_tick(self):
        rnd = duel_round()
        for name, last, x, yaw in (("A", 10, 0, 5), ("B", 10.185, 10, 185)):
            rnd["tracks"][name] = [row + ["b803", True, 3]
                                   for row in track(7, 10, static(x, 0), const(yaw), step=0.05)]
            if last > 10:
                rnd["tracks"][name].append([last, x, 0, 0, yaw, "b803", True, 3])
        rnd["events"] = [kill(10, "B", "A"), kill(10.185, "A", "B")]
        rows, _ = ae.build_round_engagements(rnd, {}, player="A", contacts_for=[])
        first = next(row for row in rows if row["metrics"]["player_died"])
        second = next(row for row in rows if row["metrics"]["player_killed"])
        earlier, later = map(ae.engagement_summary, (first, second))
        self.assertEqual((earlier["endT"], earlier["plotKillT"]), (10, 10))
        self.assertEqual(later["endT"], 10.185)
        self.assertEqual(second["metrics"]["event_class"], "posthumous")
        self.assertIs(later["killPlotComputed"], True)
        for key in ("plotKillT", "plotKillVerticalErrorHead", "plotKillVerticalErrorDeg", "plotKillYawSource",
                    "plotKillHorizontalErrorHead", "plotKillHorizontalErrorDeg",
                    "horizontalErrorKillHead", "horizontalErrorKillDeg", "killYawSource"):
            self.assertIsNone(later[key], key)
        self.assertIn("at elimination", later["reasons"]["plotKillVerticalErrorHead"])
        self.assertIsNotNone(later["plotT"])
        self.assertIsNotNone(later["minAbsError2sDeg"])

    def test_missing_pose_does_not_erase_named_killer_and_standalone_death_clips(self):
        rnd = duel_round()
        rnd["tracks"]["C"] = []
        rnd["events"].append({"type": "death", "victim": "E", "t": 12})
        engs, report = ae.build_round_engagements(rnd, {}, contacts_for=[])
        for name in ("A", "E"):
            death = next(e for e in engs if e["player"] == name and e["metrics"]["player_died"])
            self.assertEqual(death["metrics"]["event_class"], "duel" if name == "A" else "unknown_killer")
            self.assertEqual(death["t_end"], report["deaths"][name])
            self.assertIsNone(death["metrics"].get("horizontal_error_deg"))
            actor = death["samples"]["actors"][0]
            self.assertTrue(all(s[0] <= death["t_end"] for s in actor["track"]))

    def test_mutual_kills_064s_apart_get_two_trade_rows_and_own_anchors(self):
        for stop in (10.0, 10.2):
            with self.subTest(recorder_stop=stop):
                rnd = duel_round()
                rnd["tracks"]["A"] = track(0, stop, static(0, 0), const(0))
                rnd["tracks"]["B"] = track(0, 10.0, static(15, 0), const(180))
                rnd["events"] = [kill(10.34, "A", "B"), kill(10.98, "B", "A")]
                engs, report = ae.build_round_engagements(rnd, player="A", contacts_for=[])
                first = next(r for r in engs if r["metrics"]["player_killed"])
                second = next(r for r in engs if r["metrics"]["player_died"])
                self.assertEqual((first["metrics"]["event_class"], first["outcome"]), ("duel", "traded"))
                self.assertEqual((second["metrics"]["event_class"], second["outcome"]), ("posthumous", "traded"))
                self.assertEqual(first["t_end"], report["deaths"]["B"])
                self.assertEqual(second["t_end"], report["deaths"]["A"])
                self.assertTrue(second["metrics"]["facing_killer"])
                last_pose = second["samples"]["actors"][1]["track"][-1][0]
                self.assertLessEqual(last_pose, report["deaths"]["B"])

    def test_opening_uses_feed_order_and_team_kill_cannot_answer(self):
        rnd = duel_round()
        rnd["events"] = [dict(kill(11, "A", "B"), feedIndex=0),
                         dict(kill(9, "E", "C"), feedIndex=1),
                         dict(kill(11.5, "E", "A"), feedIndex=2)]
        engs, _ = ae.build_round_engagements(rnd, {}, player="A", contacts_for=[])
        first = next(e for e in engs if e["enemy"] == "B")
        self.assertTrue(first["metrics"]["opening"])
        self.assertEqual(first["outcome"], "won")
        self.assertEqual(engs[-1]["metrics"]["event_class"], "team_kill")

    def test_suicide_anchors_once_with_no_aim_metrics(self):
        rnd = duel_round()
        rnd["events"] = [kill(10.0, "A", "A")]
        engs, _ = ae.build_round_engagements(rnd, {}, player="A", contacts_for=[])
        self.assertEqual(len(engs), 1)
        self.assertEqual(engs[0]["confidence"], "kill_anchored")
        self.assertFalse(ae._is_duel(engs[0]))
        self.assertTrue(engs[0]["metrics"]["player_died"])
        self.assertFalse(engs[0]["metrics"]["player_killed"])
        self.assertEqual(engs[0]["samples"]["series"]["yawError"], [])

class FullRateTrackTests(unittest.TestCase):
    """Deliverable 1: opt-in full-rate tracks that leave the 5 Hz default alone."""

    def test_full_rate_joins_yaw_only_samples_without_inventing_yaw(self):
        track_xyz = [(-0.1, 0.0, 0.0, 0.0), (0.0371, 1.0, 2.0, 3.0), (0.0742, 1.5, 2.0, 3.0),
                     (0.1113, 2.0, 2.0, 3.0)]
        yaw = [(0.0371, 0, "b803", "body"), (0.05565, math.pi, "b802", "body"),
               (0.1484, 0, "b802", "body")]  # beyond last XYZ, never extends the track
        out = extract.full_rate(track_xyz, yaw)
        self.assertEqual([s[0] for s in out], [0.037, 0.056, 0.074, 0.111])
        self.assertEqual(out[1], [0.056, 1.25, 2.0, 3.0, 180.0, "b802", False, None])
        self.assertEqual(out[0][5:], ["b803", True, None])
        self.assertIsNone(out[2][4])
        self.assertEqual(ae._kill_anchor(ae.Track(out), -0.04), (-0.04, "kill_packet"))
        self.assertEqual(ae._kill_anchor(ae.Track([[0.037, 0, 0, 0], [2.038, 0, 0, 0]]), 2.037),
                         (0.037, "victim_last_sample"))

    def test_no_interpolation_or_contact_across_position_gap(self):
        p = ae.Track(extract.full_rate([(0, 0, 0, 0), (1, 1, 0, 0)],
                                      [(i / 20, 0, "b802", "body") for i in range(21)]))
        e = ae.Track(track(0, 1, static(10, 0), const(180)))
        self.assertIsNone(p.pos(0.49))
        self.assertIsNone(p.speed(1, 1))
        self.assertEqual(p.window(0, 1)[1], [0.5, None, None, None, None, None])
        self.assertEqual(ae.detect_contacts(p, e, 0, 1), [])
        self.assertIsNone(ae.compute_metrics(p, e, 0.49, 0.51)["horizontal_error_deg"])
        self.assertEqual(ae._error_series(p, e, 0, 1)["distance"][1], [0.5, None])
        short_explicit_gap = ae.Track([[0, 0, 0, 0, 0], [0.1, None, None, None, None], [0.2, 0, 0, 0, 0]])
        self.assertIsNone(short_explicit_gap.pos(0.1))
        self.assertEqual(short_explicit_gap.window(0, 0.2)[1], [0.1, None, None, None, None, None])
        clipped = ae.Track([[0, 0, 0, 0, 0], [1, 1, 0, 0, 0]], 0.1)
        self.assertIsNone(clipped.pos(0.1))
        self.assertTrue(all(row[0] <= 0.1 for row in clipped.window(0, 1)))

    def test_unmatched_feed_does_not_consume_other_kills_packet(self):
        feedback = [{"type": {"name": "Kill"}, "username": "A", "target": "B", "headshot": True},
                    {"type": {"name": "Death"}, "username": "E"},
                    {"type": {"name": "Kill"}, "username": "C", "target": "D", "headshot": False}]
        joined = list(extract.death_feed(feedback, [(123, "C", "D")]))
        self.assertEqual([item[2:6] for item in joined],
                         [("kill", "A", "B", None), ("death", None, "E", None), ("kill", "C", "D", 123)])
        self.assertEqual([item[1].get("headshot") for item in joined], [True, None, False])

    def test_pawn_body_and_tagged_view_layouts(self):
        q = struct.pack("<4f", 0.0, 0.0, math.sin(math.pi / 4), math.cos(math.pi / 4))
        self.assertEqual(extract.pawn_heading(q, "b802"), (math.pi, "body"))
        self.assertEqual(extract.pawn_heading(bytes(16) + q, "b003"), (math.pi, "body"))
        view = bytes(61) + extract.VIEW_TAG + bytes(4)
        body = extract.pawn_heading(view + b"\x02\0\x08\0" + q, "b801")
        self.assertAlmostEqual(body[0], math.pi)
        self.assertEqual(body[1], "view")
        self.assertIsNone(extract.pawn_heading(view + bytes(4) + q, "b801"))
        self.assertIsNone(extract.pawn_heading(view + b"\x02\0\0\0" + q[:-1], "b801"))
        self.assertIsNone(extract.pawn_heading(bytes(16), "b802"))

    def test_absolute_tagged_pitch_with_body_yaw_and_no_delta_or_gap_fill(self):
        # Rotation about X tilts the local +Y view up 30°. +X stays level.
        theta = math.radians(15)
        q = struct.pack("<4f", 0.995 * math.sin(theta), 0, 0, 0.995 * math.cos(theta))
        body = struct.pack("<3f", 1, 2, 3) + bytes(4) + struct.pack("<4f", 0, 0, 0, 1)
        tag = extract.VIEW_TAG + bytes(4)
        absolute = body + tag + b"\x02\0\0\0" + q
        self.assertEqual(extract.pawn_heading(absolute, "b803"), (math.pi / 2, "body"))
        self.assertAlmostEqual(extract.pawn_pitch(absolute), 30, places=5)
        self.assertIsNone(extract.pawn_pitch(body))
        self.assertIsNone(extract.pawn_pitch(absolute[:-1]))
        self.assertIsNone(extract.pawn_pitch(body + tag + b"\x02\0\x08\0" + q))
        self.assertIsNone(extract.pawn_pitch(body + tag + b"\x02\0\0\0" + bytes(16)))
        out = extract.full_rate([(1, 1, 2, 3), (1.2, 1, 2, 3), (2, 1, 2, 3)], [],
                                {1.1: 30, 1.5: 15, 2.1: 20})
        self.assertEqual([(row[0], row[6:]) for row in out],
                         [(1, [True, None]), (1.1, [False, 30]), (1.2, [True, None]), (2, [True, None])])

        # Real record parser and per-round wiring, with only the compressed
        # stream/frame index and HUD clock replaced by in-memory fixtures.
        record = (struct.pack("<III", 7, 0, 6 + len(absolute)) + extract.REC_MAGIC
                  + bytes.fromhex("b803") + absolute)
        frame_size = 14 + len(record)
        stream = (bytes(14) + record) * 51
        frames = [(i * frame_size, i, len(record) + 2) for i in range(51)]
        clock = {"a": 0.04, "b": 0, "tps": 25, "phase": [], "reset": None}
        raw = {"players": [{"id": 42, "username": "A", "teamIndex": 0}], "teams": [{}, {}]}
        with (patch.object(extract, "load_stream", return_value=stream),
              patch.object(extract, "find_frames", return_value=frames),
              patch.object(extract, "clock_fit", return_value=clock)):
            verified = extract.process_round(None, {**raw, "codeVersion": 10050079}, 1, [], full=True)
            unknown = extract.process_round(None, {**raw, "codeVersion": 10050080}, 1, [], full=True)
        self.assertTrue(verified["pitchSupported"])
        self.assertEqual(verified["tracks"]["A"][0][4:], [90, "b803", True, 30])
        self.assertFalse(unknown["pitchSupported"])
        self.assertTrue(all(s[7] is None for s in unknown["tracks"]["A"]))

    def test_build_payload_rate_option_and_cache_key(self):
        calls = []

        def fake(rec_path, round_json, number, caveats, full=False):
            calls.append(full)
            return {"number": number, "site": None, "players": [], "events": [], "gadgets": [],
                    "tracks": {"P": [[0.0, 0.0, 0.0, 0.0, None]]}, "validation": {},
                    "_z_samples": [0.0]}

        with tempfile.TemporaryDirectory() as tmp:
            match = Path(tmp) / "Match-X"
            match.mkdir()
            (match / "Match-X-R01.rec").write_bytes(b"rec")
            rounds = [{"teams": [{"score": 1}, {"score": 0}], "players": []}]
            cache = Path(tmp) / "cache"
            five = native_tracks.build_payload(match, rounds, cache_dir=cache, decode_rounds=fake,
                                               match_id="m")
            full = native_tracks.build_payload(match, rounds, cache_dir=cache, decode_rounds=fake,
                                               match_id="m", rate="full")
            self.assertEqual(calls, [False, True])
            self.assertNotIn("trackRate", five)
            self.assertEqual(full["trackRate"], "full")
            self.assertNotEqual(five["cacheKey"], full["cacheKey"])
            self.assertIn("_z_samples", five["rounds"][0])        # default payload untouched
            self.assertNotIn("_z_samples", full["rounds"][0])
            names = sorted(path.name for path in cache.iterdir())
            self.assertEqual(len(names), 2)
            self.assertTrue(any("-full-" in name for name in names))
            again = native_tracks.build_payload(match, rounds, cache_dir=cache, decode_rounds=fake,
                                                match_id="m", rate="full")
            self.assertTrue(again["cached"])
            self.assertEqual(calls, [False, True])
            with self.assertRaises(ValueError):
                native_tracks.build_payload(match, rounds, cache_dir=cache, decode_rounds=fake,
                                            rate="bogus")
        files = [{"name": "a.rec", "sha256": "00"}]
        self.assertNotEqual(native_tracks.cache_key(files, "s", "native_tracks/2|5hz"),
                            native_tracks.cache_key(files, "s", "native_tracks/2|full"))
        self.assertEqual(native_tracks.cache_key(files, "s"), native_tracks.cache_key(files, "s", ""))


class StanceTests(unittest.TestCase):
    def test_timed_transitions_resolve_conservatively_and_ignore_raw_only_rows(self):
        tracks = ae._stance_tracks({
            "A": {"timed": [[3, 2], [1, 0], [2, 1], [2, 1], [4, 9]]},
            "B": {"raw": [[1, 1]]},
            "C": {"timed": [[0, 4]]},
            "D": {"timed": [[0, 0], [5, 2]]},
        })
        self.assertEqual(tracks["A"], [[1, 0], [2, 1], [3, 2]])
        self.assertNotIn("B", tracks)
        self.assertNotIn("C", tracks)
        self.assertIsNone(ae.stance_at(tracks["A"], 0.999))
        self.assertEqual(ae.stance_at(tracks["A"], 1), 0)
        self.assertEqual(ae.stance_at(tracks["A"], 9), 2)
        self.assertEqual(ae.stance_label(tracks["A"], 2.1), "crouched (candidate)")
        self.assertIsNone(ae.stance_at(None, 2))

    def test_engagement_carries_candidate_stance_and_actor_timed_rows(self):
        rnd = duel_round()
        rnd["events"][0].update(timestampSource="packet", packetBracketed=True)
        rnd["stance"] = {"A": {"timed": [[0, 0]]}, "B": {"timed": [[0, 2]]}}
        engines, _ = ae.build_round_engagements(rnd, {"extractor": "test"})
        fight = next(e for e in engines if e["player"] == "A" and e["enemy"] == "B")
        self.assertEqual(fight["player_stance"], "standing (candidate)")
        self.assertEqual(fight["enemy_stance"], "prone (candidate)")
        actors = {actor["name"]: actor for actor in fight["samples"]["actors"]}
        self.assertEqual(actors["A"]["stance"], [[0, 0]])
        self.assertEqual(actors["B"]["stance"], [[0, 2]])
        self.assertEqual(actors["A"]["stanceTimebase"], "elapsed")
        summary = ae.engagement_summary({
            "player_stance": fight["player_stance"], "enemy_stance": fight["enemy_stance"],
            "metrics": {}, "validation_reasons": [],
        })
        self.assertEqual(summary["playerStance"], "standing (candidate)")
        self.assertEqual(summary["enemyStance"], "prone (candidate)")

    def test_store_persists_candidate_stance_for_the_next_read(self):
        rnd = duel_round()
        rnd["events"][0].update(timestampSource="packet", packetBracketed=True)
        rnd["stance"] = {"A": {"timed": [[0, 0]]}, "B": {"timed": [[0, 2]]}}
        engines, _ = ae.build_round_engagements(rnd, {"extractor": "test"})
        store = AimStore(":memory:")
        store.import_match({"match_id": "m", "played_at": "2026-12-10T00:00:00Z", "map": "oregon",
                            "game_version": "test", "recording_player": "A"},
                           rounds=[{"round_no": 1, "side_of_player": "Attack", "site": None, "won": True,
                                    "validated": True, "validation_reasons": []}],
                           engagements=engines,
                           round_players=[{"round_no": 1, "player": p["name"], "team": p.get("team"),
                                           "side": p.get("side"), "operator": p.get("operator"), "won": True}
                                          for p in rnd["players"]])
        rows = store.query_engagements("A", match_id="m")
        fight = next(row for row in rows if row["enemy"] == "B")
        summary = ae.engagement_summary(fight)
        self.assertEqual(summary["playerStance"], "standing (candidate)")
        self.assertEqual(summary["enemyStance"], "prone (candidate)")

    def test_malformed_encodings_are_rejected_but_null_boundary_is_kept(self):
        tracks = ae._stance_tracks({
            "A": {"timed": [
                [True, 1], [2.0, True], ["3.0", 1], [4.0, "1"], [5.0, 1.5], [None, 1],
                [6.0, None], [7.0, 1], [7.0, 2], [8.0, 2],
            ]},
        })
        self.assertEqual(tracks["A"], [[6.0, None], [8.0, 2]])
        self.assertIsNone(ae.stance_at(tracks["A"], 6.0))
        self.assertIsNone(ae.stance_at(tracks["A"], 7.5))
        self.assertEqual(ae.stance_at(tracks["A"], 8.0), 2)

    def test_explicit_clock_validated_false_is_rejected(self):
        tracks = ae._stance_tracks({
            "A": {"timed": [[1.0, 0]], "clockValidated": False},
            "B": {"timed": [[1.0, 1]], "clockValidated": True},
            "C": {"timed": [[1.0, 2]]},
        })
        self.assertNotIn("A", tracks)
        self.assertEqual(tracks["B"], [[1.0, 1]])
        self.assertEqual(tracks["C"], [[1.0, 2]])

    def test_contact_labels_need_a_published_or_fallback_contact(self):
        rows = [[0.0, 1]]
        self.assertEqual(ae.contact_stance_label(rows, 1.0, contact_source="detected", feed_only=False),
                         "crouched (candidate)")
        self.assertEqual(ae.contact_stance_label(rows, 1.0, contact_source="fallback", feed_only=False,
                                                trusted_fallback=True),
                         "crouched (candidate)")
        self.assertIsNone(ae.contact_stance_label(rows, 1.0, contact_source="fallback", feed_only=False))
        self.assertIsNone(ae.contact_stance_label(rows, 1.0, contact_source=None, feed_only=False))
        self.assertIsNone(ae.contact_stance_label(rows, 1.0, contact_source="detected", feed_only=True))
        self.assertEqual(ae.contact_stance_label(rows, 1.0, contact_source="detected", feed_only=True,
                                                timed_mutual=True), "crouched (candidate)")

    def test_lookup_normalizes_millisecond_bounds(self):
        rows = [[45.9, 0]]
        self.assertEqual(ae.stance_at(rows, 45.9004), 0)
        self.assertIsNone(ae.stance_at(rows, 45.8994))
        self.assertIsNone(ae.stance_at(rows, float("nan")))
        self.assertIsNone(ae.stance_at(rows, None))

    def test_stance_window_includes_unknown_at_the_published_endpoint(self):
        rnd = duel_round()
        rnd["stance"] = {"A": {"timed": [[0, 0], [10.001, None]]}}
        blob = ae._samples_blob(ae._round_context(rnd), "A", "B", 0, 10.0006, None, None)
        self.assertEqual(blob["window"]["t1"], 10.001)
        actor = next(actor for actor in blob["actors"] if actor["name"] == "A")
        self.assertEqual(actor["stance"][-1], [10.001, None])

    def test_untrusted_kill_fallback_does_not_publish_stance(self):
        for source in ("packet", "feed"):
            rnd = duel_round()
            rnd["events"][0].update(timestampSource=source, packetBracketed=False)
            rnd["stance"] = {"A": {"timed": [[0, 0]]}}
            fights, _ = ae.build_round_engagements(rnd, {"extractor": "test"})
            fight = next(e for e in fights if e["player"] == "A" and e["enemy"] == "B")
            self.assertIsNone(fight["player_stance"])


def synthetic_payload():
    rnd = duel_round()
    rnd["players"][0]["profileId"] = "p-A"
    return {"extractor": "test", "match": {"recordingPlayer": "A", "recordingProfileId": "p-A", "version": "t"},
            "rounds": [rnd]}


class ViewTests(unittest.TestCase):
    def setUp(self):
        self.store = AimStore(":memory:")
        payload = synthetic_payload()
        raw = [{"map": {"name": "BankY10"}, "teams": [{"score": 1}, {"score": 4}]}]
        record = ae.match_record(payload, raw, match_id="m1", name="Match-2026-12-01_19-28-07-1",
                                 fingerprint="fp")
        built = ae.build_match(payload, None, ["A"])
        self.store.import_match(record, built["rounds"], built["engagements"], built["round_players"])

    def tearDown(self):
        self.store.close()

    def test_match_record(self):
        m = self.store.get_match("m1")
        self.assertEqual(m["map"], "bank")
        self.assertEqual(m["played_at"], "2026-12-01T19:28:07")
        self.assertEqual(m["meta"]["teamScores"], [1, 4])
        self.assertEqual(self.store.fingerprint("m1"), "fp")

    def test_tied_or_unrecorded_score_is_not_a_loss(self):
        payload = synthetic_payload()
        built = ae.build_match(payload, None, ["A"])
        cases = {
            "tie": ([{"score": 3}, {"score": 3}], {"us": 3, "them": 3}),
            "zero": ([{"score": 0}, {"score": 0}], None),
            "missing": ([{}, {}], None),
            "half": ([{"score": 2}, {}], None),
            "noteams": (None, None),
        }
        for match_id, (teams, score) in cases.items():
            with self.subTest(match_id):
                raw = [{"map": {"name": "BankY10"}, **({"teams": teams} if teams else {})}]
                record = ae.match_record(payload, raw, match_id=match_id, name="Match-2026-12-02_10-00-00-1",
                                         fingerprint=match_id)
                self.store.import_match(record, built["rounds"], built["engagements"], built["round_players"])
                summary = ae.match_summary(self.store, self.store.get_match(match_id), "A")
                self.assertIsNone(summary["won"])
                self.assertEqual(summary["score"], score)
        self.assertEqual(self.store.get_match("missing")["meta"]["teamScores"], [None, None])

    def test_match_detail_shape(self):
        d = ae.match_detail(self.store, "m1", "A")
        self.assertEqual(d["match"]["score"], {"us": 1, "them": 4})
        self.assertFalse(d["match"]["won"])
        self.assertEqual(d["rounds"][0]["operator"], "Ash")
        self.assertEqual(d["summary"]["kills"], 1)
        self.assertEqual(d["summary"]["deaths"], 1)
        es = d["rounds"][0]["engagements"]
        keys = {"id", "matchId", "round", "clock", "t", "enemy", "enemyOp", "playerOp", "outcome",
                "confidence", "distanceM", "elevationRel", "role", "headshot", "motion",
                "horizontalErrorDeg", "horizontalErrorHead", "minAbsError2sDeg", "timeToAlignMs",
                "facingKiller", "maxYawGapMs", "reasons"}
        self.assertTrue(keys <= set(es[0]))
        texts = [f["text"] for f in d["feedback"]]
        self.assertIn("Heading more than 30° off the killer half a second before 1 of 1 measured deaths (round 1)", texts)
        for f in d["feedback"]:
            self.assertIn(f["tone"], ("good", "warn", "info"))
            self.assertTrue(f["engagementIds"])
            self.assertNotRegex(f["text"].lower(), r"\b(high|low|left|right)\b")

    def test_engagement_detail(self):
        eid = self.store.query_engagements("A")[0]["id"]
        d = ae.engagement_detail(self.store, eid)
        self.assertEqual(set(d) >= {"engagement", "map", "window", "actors", "events", "series"}, True)
        self.assertEqual(d["map"], "bank")
        self.assertIsNone(ae.engagement_detail(self.store, 99999))

    def test_engagement_distance_recovery_stays_separate_from_aim_evidence(self):
        kill_event = dict(kill(50.05, "A", "B"), timestampSource="packet", packetBracketed=True)
        rnd = {"number": 1, "players": [player("A", 0), player("B", 1)], "events": [kill_event],
               "tracks": {"A": [[49.1, 0, 0, 0, 0, "b803", True, 20], [50.1, 0, 0, 0, 0, "b803", True, 45]],
                          "B": [[49.8, 4, 0, 3], [50, 4, 0, 3]]}}
        rows, _ = ae.build_round_engagements(rnd, contacts_for=[])
        for row in rows:
            s = ae.engagement_summary(row)
            self.assertEqual((s["distanceM"], s["distanceSource"], s["distanceSampleOffsetMs"]),
                             (5, "nearby_killer_pose", 100))
            self.assertIn("different time", s["reasons"]["distanceM"])
            self.assertIsNone(s["horizontalErrorKillDeg"])
            self.assertIsNone(s["verticalErrorKillDeg"])
            self.assertTrue(all(d is None for _, d in row["samples"]["series"]["distance"]))

        # A feed-clock timestamp is insufficient for the fallback. The native
        # victim anchor itself still exists independently of the fallback.
        for source, bracketed in [("feed_clock", None), ("packet", False), ("packet", None)]:
            with self.subTest(source=source, bracketed=bracketed):
                kill_event.update(timestampSource=source, packetBracketed=bracketed)
                rows, _ = ae.build_round_engagements(rnd, contacts_for=[])
                self.assertIsNone(rows[0]["distance_m"])

    def test_distance_fallback_rejects_unbounded_or_postmortem_geometry(self):
        victim = ae.Track([[49.7, 4, 0, 3], [50, 4, 0, 3]], 50)
        source = [[49.8, 0, 0, 0], [50.16, 0, 0, 0]]
        shared = ae._distance_context(ae.Track(source, 49.8), victim, 50, 50.05, victim)
        self.assertEqual(shared[1:3], ("nearby_shared", -200))
        # With no valid shared sample, the remaining pose is too far away or
        # was excluded by the killer's own death cutoff.
        far = [[49.1, 0, 0, 0], [50.16, 0, 0, 0]]
        self.assertIsNone(ae._distance_context(ae.Track(far), victim, 50, 50.05, victim)[0])
        near = [[49.1, 0, 0, 0], [50.1, 0, 0, 0]]
        self.assertIsNone(ae._distance_context(ae.Track(near, 50.02), victim, 50, 50.05, victim)[0])
        self.assertIsNone(ae._distance_context(ae.Track(near), victim, 50, 51.01, victim)[0])

    def test_match_roster_deduplicates_profiles_and_only_lists_match_participants(self):
        self.store.import_match({"match_id": "elsewhere"}, round_players=[{"round_no": 1, "player": "Z"}])
        self.store.import_match({"match_id": "roster"}, round_players=[
            {"round_no": 1, "player": "A", "profile_id": "p-a"},
            {"round_no": 2, "player": "NewA", "profile_id": "p-a"},
            {"round_no": 1, "player": "B"}, {"round_no": 2, "player": "B"}])
        match = ae.match_detail(self.store, "roster", "NewA", profile_id="p-a")
        self.assertEqual(match["roster"], [{"name": "B", "profileId": None}, {"name": "NewA", "profileId": "p-a"}])

    def test_overview_only_offers_a_playable_duel_in_scope(self):
        store = AimStore(":memory:")
        self.addCleanup(store.close)
        for key in ("bank", "villa"):
            rows = [{"player": "A", "enemy": "B", "round_no": 1, "t_start": i,
                     "confidence": "kill_anchored", "outcome": "won",
                     "metrics": {"event_class": "duel", "player_killed": True,
                                 "playable": key == "villa" and i == 1}} for i in range(3)]
            store.import_match({"match_id": key, "map": key}, [{"round_no": 1, "validated": True}],
                               rows, [{"round_no": 1, "player": "A"}])
        self.assertIsNone(ae.overview(store, "A", map_filter="bank")["playableExample"])
        self.assertIsNone(ae.overview(store, "B")["playableExample"])
        result = ae.overview(store, "A", map_filter="villa")
        self.assertEqual(result["playableExample"]["matchId"], "villa")
        self.assertEqual(result["playableExample"]["engagementId"], result["kpis"][0]["rolling"][1]["engagementId"])
        self.assertEqual([k["eligible"] for k in result["kpis"]], [3, 3, 0, 3, 3, 0])

    def test_overview_playable_example_evaluates_legacy_rows_without_the_flag(self):
        store = AimStore(":memory:")
        self.addCleanup(store.close)
        playable_samples = {"window": {"t0": 0.0, "t1": 2.0},
                            "actors": [{"role": "player", "deathT": None,
                                        "track": [[0.0, 0, 0, 0], [0.2, 1, 1, 1]]}]}
        unplayable_samples = {"window": {"t0": 2.0, "t1": 1.0}, "actors": []}
        rows = [
            {"player": "A", "enemy": "B", "round_no": 1, "t_start": 1,
             "confidence": "kill_anchored", "outcome": "won",
             "metrics": {"event_class": "duel", "player_killed": True},
             "samples": unplayable_samples},
            {"player": "A", "enemy": "B", "round_no": 1, "t_start": 2,
             "confidence": "kill_anchored", "outcome": "won",
             "metrics": {"event_class": "duel", "player_killed": True},
             "samples": playable_samples},
            {"player": "A", "enemy": "B", "round_no": 1, "t_start": 3,
             "confidence": "kill_anchored", "outcome": "won",
             "metrics": {"event_class": "duel", "player_killed": True, "playable": False},
             "samples": playable_samples},
        ]
        store.import_match({"match_id": "legacy", "map": "bank"},
                           [{"round_no": 1, "validated": True}], rows,
                           [{"round_no": 1, "player": "A"}])
        expected = next(row["id"] for row in store.query_engagements("A") if row["t_start"] == 2)
        result = ae.overview(store, "A")
        self.assertEqual(result["playableExample"], {"matchId": "legacy", "engagementId": expected})

    def test_overview_shape(self):
        o = ae.overview(self.store, "A")
        self.assertEqual(o["totals"]["matches"], 1)
        self.assertEqual(o["totals"]["kills"], 1)
        self.assertEqual([k["key"] for k in o["kpis"]],
                         ["duel_win", "headshot_rate", "facing_at_death", "abs_horizontal_error_deg",
                          "time_to_align_ms", "opening_duel_win"])
        self.assertEqual(o["kpis"][3]["label"], "Heading offset at contact")
        duel = o["kpis"][0]
        self.assertIsNone(duel["value"])          # n = 2 < 5
        self.assertIn("not enough evidence", duel["reason"])
        self.assertEqual(duel["trend"][0]["n"], 2)
        self.assertEqual(o["bias"]["horizontal"]["verdict"], "insufficient")
        self.assertEqual(o["bias"]["vertical"]["n"], 0)
        self.assertEqual([b["key"] for b in o["breakdowns"]],
                         ["distance_band", "elevation_rel", "motion", "role", "map", "side", "enemy_op"])
        self.assertEqual(o["focus"], [])
        dist_rows = o["breakdowns"][0]["rows"]
        self.assertTrue(all(r["value"] is not None for r in dist_rows), dist_rows)
        self.assertEqual(sum(r["n"] for r in dist_rows), o["totals"]["engagements"])
        self.assertIn("mean", dist_rows[0]["duelWin"])
        self.assertIn("nTimeToAlign", dist_rows[0])
        self.assertEqual(o["kpis"][0]["reasons"]["value"], o["kpis"][0]["reason"])
        self.assertEqual(o["recent"][0]["map"], "bank")
        self.assertEqual({t["tier"] for t in o["locked"]}, {"C", "D", "E"})
        self.assertEqual(o["plot"]["points"], [])
        self.assertEqual(o["plot"]["coverage"],
                         {"total": o["totals"]["engagements"], "plotted": 0,
                          "missingHorizontal": 1, "missingPaired": 1, "killPlotted": 0, "killNotComputed": 0})

    def test_contact_feedback_names_the_recorded_heading_offset(self):
        row = {"id": 1, "round_no": 2, "metrics": {"event_class": "duel",
               "contact_source": "detected", "abs_horizontal_error_deg": 46}}
        self.assertEqual(ae.match_feedback([row])[0]["text"],
                         "Heading more than 45° off the opponent at contact in 1 duel (round 2)")

    def test_target_paper_plot_is_paired_and_distance_groups_run_near_to_far(self):
        def row(i, band, **metrics):
            return {"player": "A", "enemy": "B", "round_no": 1, "t_start": i,
                    "confidence": "kill_anchored", "outcome": "won",
                    "metrics": {"event_class": "duel", "player_killed": True, "distance_band": band, "distance_kind": "3d", **metrics}}

        rows = [
            row(1, "20-40 m", horizontal_error_head=2.0, plot_vertical_error_head=0.5, paired_contact_gap_checked=True,
                contact_source="detected", player_side="Attack", player_op="Ash", player_team=0,
                plot_t=1.25, plot_vertical_error_deg=2, vertical_error_deg=-5, plot_distance_band="5-10 m",
                plot_distance_m=8, plot_motion="slow", plot_yaw_source="b803",
                horizontal_error_kill_head=0.4, horizontal_error_kill_deg=1.5, paired_kill_gap_checked=True,
                plot_kill_horizontal_error_head=0.4, plot_kill_horizontal_error_deg=1.5,
                kill_t=2.6, plot_kill_t=2.5, plot_kill_vertical_error_head=-0.3, plot_kill_vertical_error_deg=-1.1,
                plot_kill_yaw_source="b801"),
            row(2, "0-5 m", horizontal_error_head=-0.5, plot_vertical_error_head=-1.0, paired_contact_gap_checked=True,
                contact_source="fallback", player_side="Defense", player_op="Doc", player_team=1),
            row(3, "10-20 m", plot_vertical_error_head=0.5, paired_contact_gap_checked=True),
            row(4, "5-10 m", horizontal_error_head=0.8, plot_vertical_error_head=0.2, paired_contact_gap_checked=False),
        ]
        store = AimStore(":memory:")
        self.addCleanup(store.close)
        store.import_match({"match_id": "plot", "map": "bank"}, [{"round_no": 1, "validated": True}],
                           rows, [{"round_no": 1, "player": "A"}])
        o = ae.overview(store, "A")
        plot = o["plot"]
        self.assertEqual(plot["coverage"], {"total": 4, "plotted": 2, "missingHorizontal": 1, "missingPaired": 1,
                                         "killPlotted": 1, "killNotComputed": 3})
        self.assertEqual([(p["distanceBand"], p["horizontalErrorHead"], p["verticalErrorHead"], p["contactSource"])
                          for p in plot["points"]],
                         [("5-10 m", 2.0, 0.5, "detected"), (None, -0.5, -1.0, "fallback")])
        first, legacy = plot["points"]
        self.assertEqual((first["t"], first["verticalErrorDeg"], first["distanceM"], first["motion"], first["yawSource"]),
                         (1.25, 2, 8, "slow", "b803"))
        self.assertIsNone(legacy["t"])
        self.assertIsNone(legacy["verticalErrorDeg"])
        self.assertEqual(first["kill"], {"t": 2.5, "horizontalErrorHead": 0.4, "verticalErrorHead": -0.3,
                                         "horizontalErrorDeg": 1.5, "verticalErrorDeg": -1.1, "yawSource": "b801"})
        self.assertIsNone(legacy["kill"])
        self.assertIsNone(first["headshot"])
        self.assertEqual([r["value"] for r in next(g for g in o["breakdowns"] if g["key"] == "distance_band")["rows"]],
                         ["0-5 m", "5-10 m", "10-20 m", "20-40 m"])

    def test_engagement_summary_exposes_only_gap_checked_elimination_points(self):
        base = {"horizontal_error_head": 2.0, "plot_vertical_error_head": 0.5, "paired_contact_gap_checked": True}
        new = {"metrics": {**base, "horizontal_error_kill_head": 0.4, "horizontal_error_kill_deg": 1.5,
                           "paired_kill_gap_checked": True, "kill_t": 2.6,
                           "plot_kill_t": 2.5, "plot_kill_horizontal_error_head": 0.4,
                           "plot_kill_horizontal_error_deg": 1.5, "plot_kill_vertical_error_head": -0.3,
                           "plot_kill_vertical_error_deg": -1.1, "plot_kill_yaw_source": "b801",
                           "plot_vertical_error_deg": 2, "plot_yaw_source": "b803", "plot_t": 1.25},
               "headshot": 1}
        s = ae.engagement_summary(new)
        self.assertEqual((s["killPlotComputed"], s["plotKillHorizontalErrorHead"], s["plotKillHorizontalErrorDeg"],
                          s["plotKillVerticalErrorHead"], s["plotKillVerticalErrorDeg"], s["plotKillT"],
                          s["plotKillYawSource"], s["horizontalErrorKillHead"]),
                         (True, 0.4, 1.5, -0.3, -1.1, 2.5, "b801", 0.4))
        self.assertEqual((s["plotVerticalErrorDeg"], s["plotYawSource"], s["plotT"]), (2, "b803", 1.25))
        self.assertIs(s["headshot"], True)
        # A tierA/6 row has the raw kill-instant horizontal but no gap-checked plot point.
        old = {"metric_version": "tierA/6",
               "metrics": {**base, "pitch_deg": 2.0, "horizontal_error_kill_head": 0.4, "horizontal_error_kill_deg": 1.5}}
        s = ae.engagement_summary(old)
        self.assertFalse(s["killPlotComputed"])
        self.assertIsNone(s["plotKillHorizontalErrorHead"])
        self.assertIsNone(s["plotKillVerticalErrorHead"])
        self.assertEqual(s["horizontalErrorKillHead"], 0.4)
        self.assertEqual(s["reasons"]["plotKillVerticalErrorHead"],
                         "not computed in this index version (re-import saved matches)")
        # Stray plot_kill values without the gap-check flag are never exposed.
        stray = {"metrics": {**base, "plot_kill_vertical_error_head": -0.3, "plot_kill_horizontal_error_head": 0.4,
                             "plot_kill_t": 2.5, "plot_kill_yaw_source": "b801"}}
        s = ae.engagement_summary(stray)
        self.assertIsNone(s["plotKillVerticalErrorHead"])
        self.assertIsNone(s["plotKillHorizontalErrorHead"])
        self.assertIsNone(s["plotKillT"])
        self.assertIsNone(s["plotKillYawSource"])
        self.assertIn("not computed in this index version", s["reasons"]["plotKillVerticalErrorHead"])

    def test_overview_kill_point_needs_vertical_gap_check_and_carries_the_feed_headshot_flag(self):
        def row(i, headshot, **metrics):
            return {"player": "A", "enemy": "B", "round_no": 1, "t_start": i, "headshot": headshot,
                    "confidence": "kill_anchored", "outcome": "won",
                    "metrics": {"event_class": "duel", "player_killed": True, "distance_band": "5-10 m",
                                "horizontal_error_head": 1.0, "plot_vertical_error_head": 0.5,
                                "paired_contact_gap_checked": True, **metrics}}
        kill_fields = {"horizontal_error_kill_head": 0.4, "horizontal_error_kill_deg": 1.5,
                       "plot_kill_horizontal_error_head": 0.4, "plot_kill_horizontal_error_deg": 1.5,
                       "kill_t": 2.6, "plot_kill_t": 2.5, "plot_kill_vertical_error_deg": -1.1}
        rows = [
            row(1, 1, **kill_fields, paired_kill_gap_checked=True, plot_kill_vertical_error_head=-0.3),
            row(2, 0, **kill_fields, paired_kill_gap_checked=True, plot_kill_vertical_error_head=-0.3),
            row(3, None, **kill_fields, paired_kill_gap_checked=True, plot_kill_vertical_error_head=-0.3),
            row(4, True, **kill_fields, paired_kill_gap_checked=True, plot_kill_vertical_error_head=None),  # vertical missing
            dict(row(5, True, **kill_fields, plot_kill_vertical_error_head=-0.3), metric_version="tierA/6"),
            row(6, True, **kill_fields, paired_kill_gap_checked=False, plot_kill_vertical_error_head=-0.3),
            row(7, True, **kill_fields, paired_contact_gap_checked=False,
                paired_kill_gap_checked=True, plot_kill_vertical_error_head=-0.3),
            row(8, True, horizontal_error_kill_head=0.4, paired_kill_gap_checked=True,
                kill_t=2.6, plot_kill_t=2.5, plot_kill_vertical_error_head=-0.3),  # paired horizontal missing
            row(9, True, **{**kill_fields, "plot_kill_t": None}, paired_kill_gap_checked=True,
                plot_kill_vertical_error_head=-0.3),
            row(10, True, **{**kill_fields, "plot_kill_t": math.inf}, paired_kill_gap_checked=True,
                plot_kill_vertical_error_head=-0.3),
            row(11, True, **{**kill_fields, "kill_t": None}, paired_kill_gap_checked=True,
                plot_kill_vertical_error_head=-0.3),
            row(12, True, **{**kill_fields, "kill_t": 2.685}, paired_kill_gap_checked=True,
                plot_kill_vertical_error_head=-0.3),
        ]
        store = AimStore(":memory:")
        self.addCleanup(store.close)
        store.import_match({"match_id": "k", "map": "bank"}, [{"round_no": 1, "validated": True}],
                           rows, [{"round_no": 1, "player": "A"}])
        o = ae.overview(store, "A")
        points = sorted(o["plot"]["points"], key=lambda p: p["engagementId"])
        self.assertIs(points[0]["headshot"], True)
        self.assertIs(points[1]["headshot"], False)
        self.assertIsNone(points[2]["headshot"])
        self.assertEqual([p["kill"] is not None for p in points],
                         [True, True, True, False, False, False, True, False, False, False, False, False])
        self.assertEqual(points[0]["kill"]["verticalErrorHead"], -0.3)
        self.assertIsNone(points[6]["horizontalErrorHead"])
        self.assertIsNone(points[6]["verticalErrorHead"])
        self.assertEqual(points[6]["kill"]["horizontalErrorHead"], 0.4)
        self.assertEqual(o["plot"]["coverage"]["killPlotted"], 4)
        self.assertEqual(o["plot"]["coverage"]["killNotComputed"], 2)
        self.assertEqual(o["plot"]["coverage"]["plotted"], 11)

    def test_vertical_bias_requires_paired_aim_at_a_detected_contact(self):
        def row(i, **metrics):
            return {"player": "A", "enemy": "B", "round_no": 1, "t_start": i,
                    "confidence": "kill_anchored", "outcome": "won",
                    "metrics": {"event_class": "duel", "player_killed": True,
                                "contact_source": "detected", "horizontal_error_deg": 1, "paired_contact_gap_checked": True,
                                "plot_vertical_error_head": 0.8, **metrics}}

        self.store.import_match({"match_id": "m1", "map": "bank"}, [{"round_no": 1, "validated": True}],
                                [row(i) for i in range(ae.BIAS_MIN_N)] + [
                                    row(30, plot_vertical_error_head=0),
                                    row(31, contact_source="fallback", plot_vertical_error_head=-5),
                                    row(32, horizontal_error_deg=90, plot_vertical_error_head=-5),
                                    row(33, plot_vertical_error_head=None, vertical_error_head=-5),
                                    row(34, paired_contact_gap_checked=False, plot_vertical_error_head=-5),
                                ], [{"round_no": 1, "player": "A"}])
        v = ae.overview(self.store, "A")["bias"]["vertical"]
        self.assertEqual((v["verdict"], v["median"], v["n"]), ("high", 0.8, ae.BIAS_MIN_N + 1))
        self.assertEqual(v["eligible"], ae.BIAS_MIN_N + 3)

    def test_overview_does_not_mix_legacy_planar_distance_into_distance_groups(self):
        def make(i, lost):
            return {"player": "A", "enemy": "B", "round_no": 1, "t_start": i, "distance_m": 7 if lost else 15,
                    "confidence": "kill_anchored", "outcome": "lost" if lost else "won",
                    "metrics": {"event_class": "duel", "player_killed": not lost, "player_died": lost,
                                "distance_band": "5-10 m" if lost else "10-20 m",
                                **({} if lost else {"distance_kind": "3d"})}}
        self.store.import_match({"match_id": "m1", "map": "bank"},
                                [{"round_no": 1, "validated": True}], [make(i, i < 12) for i in range(24)],
                                [{"round_no": 1, "player": "A"}])
        o = ae.overview(self.store, "A")
        self.assertEqual(o["totals"]["engagements"], 24)
        distance = next(g for g in o["breakdowns"] if g["key"] == "distance_band")
        self.assertEqual([(r["value"], r["n"]) for r in distance["rows"]], [("10-20 m", 12)])
        self.assertFalse(any("distance_band" in f["group"] for f in o["focus"]))

    def test_validation_excludes_rounds_from_aggregates_but_not_raw_or_detail(self):
        payload = synthetic_payload()
        bad = duel_round()
        bad["number"] = 2
        bad["validation"]["pawnsMapped"] = 4
        payload["rounds"].append(bad)
        record = ae.match_record(payload, [], match_id="m1", name="Match-2026-12-01_19-28-07-1")
        built = ae.build_match(payload, "A")
        self.store.import_match(record, built["rounds"], built["engagements"], built["round_players"])
        overview = ae.overview(self.store, "A")
        self.assertEqual(overview["totals"]["engagements"], 2)
        self.assertEqual(overview["totals"]["rawKills"], 2)
        self.assertEqual(overview["totals"]["rawDeaths"], 2)
        self.assertEqual(overview["kpis"][0]["n"], 2)
        match = ae.match_detail(self.store, "m1", "A")
        self.assertEqual(match["match"]["validation"]["excludedRounds"], [2])
        self.assertFalse(match["rounds"][1]["validated"])
        excluded = match["rounds"][1]["engagements"][0]
        self.assertTrue(excluded["excluded"])
        self.assertIn("pawn mapping 4/5", excluded["excludedReason"])
        self.assertTrue(ae.engagement_detail(self.store, excluded["id"])["actors"])

    def test_roster_membership_includes_matches_and_rounds_without_events(self):
        self.store.import_match({"match_id": "empty", "map": "bank", "played_at": "2026-12-07"},
                                round_players=[{"round_no": 1, "player": "A"}])
        stats = ae.overview(self.store, "A", since="2026-12-06", map_filter="bank")
        self.assertEqual((stats["totals"]["matches"], stats["totals"]["rounds"]), (1, 1))
        self.assertEqual(stats["recent"][0]["matchId"], "empty")
        self.assertEqual(stats["kpis"][0]["trend"][0]["n"], 0)

    def test_headshot_unknown_is_excluded_and_rolling_counts_the_last_twenty(self):
        def make(i):
            return {"round_no": 1, "player": "A", "enemy": "B", "t_start": i,
                    "confidence": "kill_anchored", "headshot": True if i == 0 else False if i == 1 else None,
                    "metrics": {"player_killed": True, "event_class": "duel"}}
        self.store.import_match({"match_id": "m1", "played_at": "2026-12-01"},
                                [{"round_no": 1, "validated": True}], [make(i) for i in range(22)],
                                [{"round_no": 1, "player": "A"}])
        stats = ae.overview(self.store, "A")
        duel, hs = stats["kpis"][:2]
        self.assertEqual((hs["known"], hs["total"], hs["successes"]), (2, 22, 1))
        self.assertEqual(duel["trend"][0]["successes"], 22)
        self.assertEqual([p["n"] for p in duel["rolling"][-3:]], [20, 20, 20])
        self.assertEqual(duel["rolling"][-1]["engagementId"], self.store.query_engagements("A")[-1]["id"])
        self.assertEqual(duel["rolling"][-1]["matchId"], "m1")
        self.assertEqual(hs["rolling"][-1]["n"], 2)
        self.assertEqual(stats["thresholds"]["kpiMinN"], duel["minN"])
        self.assertEqual(stats["breakdowns"][0]["rows"][0]["headshot"]["n"], 2)
        match = ae.match_detail(self.store, "m1", "A")
        self.assertEqual(match["summary"]["headshot"]["total"], 22)
        self.assertIn("1 of 2 kills with known flags were headshots (20 unknown)", [f["text"] for f in match["feedback"]])

    def test_map_alias_precedes_site_inference(self):
        self.assertEqual(ae.map_slug("Map(436375283234)", ["CCTV", "Cash", "Church"]), "coastline")

    def test_replay_names_are_text_and_embedded_json_is_script_safe(self):
        from aim_demo import write_viewer
        name = "</ScRiPt><img>\u2028\u2029"
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "view.html"
            write_viewer({"rounds": [], "match": {}, "bounds": {"floors": [], "x": [0, 1], "y": [0, 1]}}, [], name, path)
            text = path.read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", text)
        self.assertNotIn("</ScRiPt>", text)
        self.assertNotIn("\u2028", text)
        self.assertNotIn("\u2029", text)
        payload = text.split("const DATA = ", 1)[1].split(";", 1)[0]
        self.assertEqual(json.loads(payload)["player"], name)


def stored(payload, *, match_id="m1", player=None, contacts=("A",)):
    """Import ``payload`` the way ``AimService.import_match`` does."""
    store = AimStore(":memory:")
    record = ae.match_record(payload, [], match_id=match_id, name="Match-2026-12-01_19-28-07-1")
    built = ae.build_match(payload, player, contacts)
    record["meta"]["feedResults"] = built["results"]
    store.import_match(record, built["rounds"], built["engagements"], built["round_players"])
    return store, built


class ReviewRound2Tests(unittest.TestCase):
    """Regressions for the final engine review (findings 1, 2, 3, 4, 10)."""

    # -- finding 1: raw K/D from reconciled feed results ----------------------

    def test_untimed_kill_still_counts_in_raw_kd(self):
        payload = synthetic_payload()
        payload["rounds"][0]["events"].append(kill(None, "E", "D"))
        store, built = stored(payload)
        try:
            self.assertFalse(any({e["player"], e["enemy"]} == {"E", "D"} and e["confidence"] == "kill_anchored"
                                 for e in built["engagements"]))
            self.assertIn({"killer": "E", "victim": "D", "timed": False},
                          [{k: r[k] for k in ("killer", "victim", "timed")} for r in built["results"]])
            self.assertEqual((ae.match_detail(store, "m1", "E")["summary"]["rawKills"],
                              ae.match_detail(store, "m1", "D")["summary"]["rawDeaths"]), (1, 1))
            totals = ae.overview(store, "E")["totals"]
            self.assertEqual((totals["rawKills"], totals["rawDeaths"]), (1, 0))
            totals = ae.overview(store, "A")["totals"]
            self.assertEqual((totals["rawKills"], totals["rawDeaths"]), (1, 1))
        finally:
            store.close()

    def test_named_kill_beats_an_earlier_standalone_death_of_the_same_victim(self):
        payload = synthetic_payload()
        rnd = payload["rounds"][0]
        rnd["events"] = [{"type": "death", "victim": "B", "t": 10.0, "feedIndex": 0},
                         dict(kill(10.0, "A", "B"), feedIndex=1), dict(kill(11.5, "C", "A"), feedIndex=2)]
        store, built = stored(payload)
        try:
            a_kill = [e for e in built["engagements"] if e["player"] == "A" and e["enemy"] == "B"
                      and e["confidence"] == "kill_anchored"]
            self.assertEqual(len(a_kill), 1)
            self.assertEqual(a_kill[0]["metrics"]["event_class"], "duel")
            self.assertTrue(a_kill[0]["metrics"]["player_killed"])
            self.assertEqual([(ev["type"], ev["killer"]) for ev in a_kill[0]["samples"]["events"] if ev["victim"] == "B"],
                             [("kill", "A")])
            summary = ae.match_detail(store, "m1", "A")["summary"]
            self.assertEqual((summary["kills"], summary["rawKills"], summary["rawDeaths"]), (1, 1, 1))
            self.assertEqual(ae.match_detail(store, "m1", "B")["summary"]["rawDeaths"], 1)
        finally:
            store.close()

    def test_untimed_named_kill_takes_timing_from_a_standalone_death(self):
        rnd = duel_round()
        rnd["tracks"]["B"] = [row for row in rnd["tracks"]["B"] if row[0] < 10]
        rnd["events"] = [dict(kill(None, "A", "B", headshot=True), feedIndex=0, timestampSource="unknown"),
                         {"type": "death", "victim": "B", "t": 10.0, "feedIndex": 1,
                           "timestampSource": "feed_clock"}]
        engs, report = ae.build_round_engagements(rnd, {}, contacts_for=[])
        self.assertEqual([(k["killer"], k["victim"]) for k in report["kills"]], [("A", "B")])
        won = next(e for e in engs if e["player"] == "A" and e["enemy"] == "B")
        self.assertEqual(won["metrics"]["timestamp_source"], "feed_clock")
        self.assertEqual(won["metrics"]["event_class"], "duel")
        lost = next(e for e in engs if e["player"] == "B" and e["enemy"] == "A")
        for perspective in (won, lost):
            blob = perspective["samples"]
            self.assertLess(blob["window"]["killT"], 10.0)
            self.assertEqual(blob["events"], [{"type": "kill", "killer": "A", "victim": "B", "headshot": True,
                                               "t": blob["window"]["killT"], "packetT": 10.0, "packetBracketed": None,
                                               "timestampSource": "feed_clock", "anchorMethod": "victim_last_sample"}])

    def test_feed_anchor_without_a_recent_pose_keeps_actual_packet_provenance(self):
        rnd = duel_round()
        rnd["tracks"]["B"] = []
        rnd["events"] = [dict(kill(10, "A", "B"), timestampSource="packet", packetBracketed=True)]
        engs, _ = ae.build_round_engagements(rnd, {}, contacts_for=[])
        event, = engs[0]["samples"]["events"]
        self.assertEqual((event["t"], event["packetT"], event["anchorMethod"]), (10, 10, "kill_packet"))
        self.assertEqual((event["timestampSource"], event["packetBracketed"]), ("packet", True))

    # -- finding 3: no extrapolation before the first observed target sample --

    def test_time_to_align_needs_target_positions_inside_the_observed_span(self):
        shooter = ae.Track([[t, 0.0, 0.0, 0.0, 0.0] for t in (0.0, 0.04, 0.08, 0.12)])
        # first observed target pose at 100 ms; the 70 ms row is an extractor
        # interpolated yaw-only tick (observed flag False) and must not count.
        target = ae.Track([[0.07, 10.0, 0.0, 0.0, 180.0, "view", False]]
                          + [[round(0.1 + 0.04 * i, 3), 10.0, 0.0, 0.0, 180.0, "body", True] for i in range(6)])
        m = ae.compute_metrics(shooter, target, 0.0, 0.12)
        self.assertIsNone(m["time_to_align_ms"])
        self.assertIsNone(m["horizontal_error_deg"])
        self.assertIsNone(target.pos_observed(0.08))
        self.assertIsNotNone(target.pos_observed(0.1))
        # the same input with the target observed from 0 ms aligns at contact
        early = ae.Track([[round(0.04 * i, 3), 10.0, 0.0, 0.0, 180.0, "body", True] for i in range(8)])
        self.assertEqual(ae.compute_metrics(shooter, early, 0.0, 0.12)["time_to_align_ms"], 0)

    def test_aim_series_does_not_extend_past_the_last_observed_target_pose(self):
        shooter = ae.Track(track(0, 2, static(0, 0), const(0.0)))
        target = ae.Track([[round(0.04 * i, 3), 10.0, 0.0, 0.0, 180.0, "body", True] for i in range(26)]
                          + [[1.06, 10.0, 0.0, 0.0, 180.0, "view", False]])
        series = ae._error_series(shooter, target, 0.0, 2.0)
        last = max(t for t, v in series["yawError"] if v is not None)
        self.assertLessEqual(last, 1.0 + 1e-9)

    # -- finding 10: contact source ----------------------------------------------

    def test_contact_source_is_detected_or_fallback(self):
        rnd = duel_round()
        engs, _ = ae.build_round_engagements(rnd, {}, contacts_for=["A", "E"])
        kills = [e for e in engs if e["confidence"] == "kill_anchored"]
        # A and B face each other from 0 s: no contact start in the 3 s lookback
        self.assertEqual({e["metrics"]["contact_source"] for e in kills}, {"fallback"})
        self.assertEqual({ae.engagement_summary(e)["contactSource"] for e in kills}, {"fallback"})
        for e in engs:
            if e["confidence"] == "proximity_only":
                self.assertEqual(ae.engagement_summary(e)["contactSource"], "detected")

        turn = duel_round()
        turn["tracks"]["A"] = track(0, 11.4, static(0, 0), lambda t: 0.0 if t >= 8.0 else 90.0)
        turn["tracks"]["B"] = track(0, 14.0, static(15, 0), const(90.0))
        engs, _ = ae.build_round_engagements(turn, {}, contacts_for=[])
        won = next(e for e in engs if e["player"] == "A" and e["enemy"] == "B")
        self.assertEqual(won["metrics"]["contact_source"], "detected")
        self.assertAlmostEqual(won["t_start"], 8.0, delta=0.06)
        self.assertEqual(ae.engagement_summary(won)["contactSource"], "detected")
        # rows stored before v1.2 said "contact" for a detected start
        self.assertEqual(ae.engagement_summary({"metrics": {"contact_source": "contact"}})["contactSource"],
                         "detected")
        self.assertIsNone(ae.engagement_summary({"metrics": {"contact_source": None}})["contactSource"])

    # -- finding 4: sparse clock anchors --------------------------------------------

    def test_packet_time_needs_two_usable_clock_anchors(self):
        a, b = 1.0 / 200.0, 0.0
        two = [(100, 1000, 140), (300, 3000, 139)]
        self.assertIsNone(extract.tick_at_offset([], 200))
        self.assertIsNone(extract.tick_at_offset(two[:1], 200))
        self.assertIsNone(extract.tick_at_offset([two[0], two[0]], 200))
        self.assertEqual(extract.tick_at_offset(two, 200), 2000)
        for anchors in ([], two[:1]):
            with self.subTest(anchors=len(anchors)):
                t, tick, source = extract.event_time(200, 100, False, anchors, a, b, None)
                self.assertEqual((t, source), (extract.ROUND_SECONDS - 100, "feed_clock"))
                self.assertAlmostEqual(tick, (t - b) / a)
                self.assertEqual(extract.event_time(200, None, False, anchors, a, b, None),
                                 (None, None, "unknown"))
        self.assertEqual(extract.event_time(200, 100, False, two, a, b, None), (10.0, 2000, "packet"))
        self.assertTrue(extract.packet_bracketed(200, two))
        self.assertTrue(extract.packet_bracketed(300, two))
        self.assertFalse(extract.packet_bracketed(99, two))
        self.assertFalse(extract.packet_bracketed(301, two))
        self.assertFalse(extract.packet_bracketed(100, [two[0], two[0]]))
        self.assertEqual(extract.event_time(400, 100, False, two, a, b, None), (20.0, 4000, "packet"))
        planted = extract.event_time(None, 30, True, two, a, b, 120.0)
        self.assertEqual(planted[0], 120.0 + extract.DEFUSE_SECONDS - 30)
        self.assertEqual(planted[2], "feed_clock")

    # -- finding 2: roster completeness ------------------------------------------------

    @staticmethod
    def roster_round(size, handles, strangers=()):
        return {"number": 1, "events": [],
                "validation": {"pawnsMapped": size, "pawnsExpected": size, "rosterSize": size,
                               "rosterExpected": 10, "pawnHandles": handles, "feedStrangers": list(strangers)}}

    def test_short_header_is_partial_unless_the_stream_agrees(self):
        full = native_tracks.validate_round(self.roster_round(10, 10))
        self.assertTrue(full["pass"])
        # the header lists 9 but the stream holds a 10th pawn: incomplete roster
        hidden = native_tracks.validate_round(self.roster_round(9, 10))
        self.assertFalse(hidden["pass"])
        failed = [c for c in hidden["checks"] if not c["pass"]]
        self.assertEqual([c["name"] for c in failed], ["roster_complete"])
        self.assertTrue(failed[0]["detail"].startswith("roster-incomplete: 9/10"))
        strangers = native_tracks.validate_round(self.roster_round(9, 9, ["Ghost"]))
        self.assertFalse(strangers["pass"])
        self.assertIn("Ghost", next(c["detail"] for c in strangers["checks"] if not c["pass"]))
        # a genuine 4v5 (nine pawns in the stream, no stranger in the feed) passes
        self.assertTrue(native_tracks.validate_round(self.roster_round(9, 9))["pass"])
        summary = native_tracks.validation_summary([self.roster_round(10, 10), dict(self.roster_round(9, 10), number=2)])
        self.assertEqual((summary["status"], summary["excludedRounds"]), ("partial", [2]))
        self.assertTrue(summary["reasons"]["2"][0].startswith("roster-incomplete"))

    def test_roster_expectation_comes_from_the_mode_not_the_header(self):
        nine = [{"username": f"p{i}"} for i in range(9)]
        for mode in ("Bomb", "Secure Area", "SecureArea", "Hostage"):
            self.assertEqual(extract.roster_expected({"gamemode": {"name": mode}, "players": nine}), 10)
        self.assertEqual(extract.roster_expected({"gamemode": {"name": "Arcade"}, "players": nine}), 9)
        self.assertEqual(extract.roster_expected({"players": nine}), 9)
        feed = [{"type": {"name": "Kill"}, "username": "p1", "target": "Ghost"},
                {"type": {"name": "DefuserPlantComplete"}, "username": "Other"}]
        self.assertEqual(extract.feed_strangers({"players": nine, "matchFeedback": feed}), ["Ghost"])


class WindowPlayableTest(unittest.TestCase):
    """The server-side Live Review gate matches Replay3D's movingActors rule."""

    @staticmethod
    def blob(**overrides):
        actor = {"role": "player", "deathT": None,
                 "track": [[0.0, 0, 0, 0], [0.2, 1, 1, 1]]}
        data = {"window": {"t0": 0.0, "t1": 2.0}, "actors": [actor]}
        data.update(overrides)
        return data

    def test_requires_a_finite_window_and_consecutive_observed_positions(self):
        self.assertTrue(ae._window_playable(self.blob()))
        self.assertFalse(ae._window_playable(self.blob(window={"t0": 2.0, "t1": 1.0})))
        self.assertFalse(ae._window_playable(self.blob(window=None)))
        gap = {"role": "player", "deathT": None,
               "track": [[0.0, 0, 0, 0], [0.7, 1, 1, 1]]}
        self.assertFalse(ae._window_playable(self.blob(actors=[gap])))
        dead = {"role": "enemy", "deathT": 0.0,
                "track": [[0.0, 0, 0, 0], [0.2, 1, 1, 1]]}
        self.assertFalse(ae._window_playable(self.blob(actors=[dead])),
                         "positions at the death anchor are not a playback window")
        mate = {"role": "teammate", "deathT": None,
                "track": [[0.0, 0, 0, 0], [0.2, 1, 1, 1]]}
        self.assertFalse(ae._window_playable(self.blob(actors=[mate])))

    def test_summary_exposes_the_stored_gate(self):
        summary = ae.engagement_summary({"metrics": {"playable": True}})
        self.assertIs(summary["playable"], True)
        self.assertIsNone(ae.engagement_summary({"metrics": {}})["playable"])


class HeldEvidenceTests(unittest.TestCase):
    """Standing still and steady facing are evidence; a last known value is not."""

    def test_still_rows_close_a_gap_and_recorded_yaw_wins_over_a_filled_one(self):
        rows = [[0.0, 0, 0, 0, 10.0, "b803", True, None]]
        rows += [[round(i * .12, 2), 0, 0, 0, 10.0, "steady", "still", None] for i in range(1, 9)]
        rows += [[1.08, 0, 0, 0, 11.0, "b803", True, 3.0]]
        track = ae.Track(rows)
        self.assertEqual(track.gap_starts, [])
        self.assertEqual(track.yaw_near(.5, .1)[1], 10.0)
        self.assertEqual(track.yaw_near(1.0, .1), (1.08, 11.0))  # 0.96 is closer but filled
        self.assertEqual(track.yaw_at_or_before(.05, .1), (0.0, 10.0))
        self.assertEqual(track.speed(.6, .3), 0)

    def test_window_starts_at_the_last_known_pose_without_measuring_it(self):
        rows = [[0.0, 1, 2, 3, 40.0, "b803", True, None], [5.0, 9, 2, 3, 50.0, "b803", True, None],
                [5.1, 9, 2, 3, 50.0, "b803", True, None]]
        track = ae.Track(rows)
        window, sources = track.window(3, 6), track.yaw_sources(3, 6)
        self.assertEqual(window[0], [3, 1.0, 2.0, 3.0, 40.0, None, "held"])
        self.assertEqual(len(window), len(sources))
        self.assertEqual(track.thinned(3, 6)[0][6], "held")
        self.assertIsNone(track.pos_observed(3))
        # Nothing is shown before the first record, after a death, or when the start is covered.
        self.assertNotEqual((ae.Track(rows[1:]).window(3, 6)[0] + [None])[6], "held")
        self.assertEqual(ae.Track(rows, 1.0).window(3, 6), [])
        self.assertIs(track.window(5, 6)[0][6], True)


if __name__ == "__main__":
    unittest.main()
