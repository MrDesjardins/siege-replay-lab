"""Synthetic tests for research/footage_check.py: a labels file and a round record, no replay."""
import argparse
import csv
import io
import json
import subprocess
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import native_tracks
from research import footage_check as fc

HEADER = ["check", "round", "video_s", "hud_clock", "phase", "player", "value", "note"]


def write_labels(directory, rows):
    path = Path(directory) / "labels.csv"
    with open(path, "w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream)
        writer.writerow(HEADER)
        writer.writerows(rows)
    return path


def record():
    """Elapsed t: prep 0-45, action from 45. P1 stands, then crouches at 70 s and goes prone at 120 s."""
    pitch_rows = ([[t / 10, 0, 0, 3, 90.0, "b803", True, 0.5] for t in range(600, 625)]      # ~60 s: level
                  + [[t / 10, 0, 0, 3, 90.0, "b803", True, 38.0] for t in range(800, 825)]   # ~80 s: up
                  + [[t / 10, 0, 0, 3, 90.0, "b803", True, -41.0] for t in range(1000, 1025)])  # ~100 s: down
    return {"number": 3,
            "prepSeconds": 45,
            "tracks": {"P1": pitch_rows},
            "health": {"P1": {"scale": 150, "samples": [[44.7, 100, 10, False], [100.0, 66, 20, False],
                                                        [130.0, 0, 30, False]]}},
            "stance": {"P1": {"raw": [[1, 0]], "timed": [[50.0, 0], [70.0, 1], [120.0, 2], [150.0, None]]},
                       "P2": {"raw": [[1, 0]], "timed": None}},
            "events": [{"type": "kill", "t": 100.4, "victim": "P2", "timestampSource": "packet"},
                       {"type": "kill", "t": 140.0, "victim": "P3", "timestampSource": "feed"},
                       {"type": "plant", "t": None}]}


class ParseTests(unittest.TestCase):
    def test_hud_clock_and_elapsed(self):
        self.assertEqual(fc.parse_hud_clock("2:15"), 135.0)
        self.assertEqual(fc.parse_hud_clock("0:07"), 7.0)
        for bad in ("215", "2:75", "a:10", ""):
            with self.assertRaises(ValueError):
                fc.parse_hud_clock(bad)
        self.assertEqual(fc.elapsed_from_hud("prep", 30), 15.0)
        self.assertEqual(fc.elapsed_from_hud("action", 135), 90.0)    # 45 + 180 - 135
        self.assertIsNone(fc.elapsed_from_hud("action", 181))
        self.assertIsNone(fc.elapsed_from_hud("postplant", 20))

    def test_bad_rows_name_their_line_and_blank_rows_are_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = write_labels(tmp, [["hp", "", "", "2:00", "action", "P1", "abc", ""]])
            with self.assertRaisesRegex(fc.LabelError, "row 2: hp value"):
                fc.read_labels(path)
            path = write_labels(tmp, [["", "", "", "", "", "", "", ""], ["pitch", "", "10", "", "", "P1", "sideways", ""]])
            with self.assertRaisesRegex(fc.LabelError, "row 3: pitch value"):
                fc.read_labels(path)
            path = write_labels(tmp, [["anchor", "", "", "2:00", "action", "", "", ""]])
            with self.assertRaisesRegex(fc.LabelError, "anchor rows need video_s"):
                fc.read_labels(path)

    def test_phase_victim_and_round_are_required(self):
        cases = [
            (["hp", "", "", "0:35", "", "P1", "100", ""], "rows with hud_clock need a phase"),
            (["hp", "", "", "0:35", "lobby", "P1", "100", ""], "phase must be one of"),
            (["clock_event", "", "", "2:05", "action", "", "kill", ""], "victim's player name"),
            (["anchor", "", "40", "0:30", "postplant", "", "", ""], "anchor rows need hud_clock and phase prep or action"),
            (["clock_event", "", "", "0:45", "prep", "", "plant", ""], "plant clock_event rows need phase action or postplant"),
            (["hp", "0", "", "0:35", "prep", "P1", "100", ""], "round must be a positive integer"),
        ]
        for row, message in cases:
            with self.subTest(message=message), tempfile.TemporaryDirectory() as tmp:
                path = write_labels(tmp, [row])
                with self.assertRaisesRegex(fc.LabelError, message):
                    fc.read_labels(path)

    def test_postplant_rows_parse_without_a_phase_clock_mapping(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows = fc.read_labels(write_labels(tmp, [
                ["hp", "", "", "0:30", "postplant", "P1", "100", ""],
                ["clock_event", "", "150", "0:30", "postplant", "", "plant", ""],
            ]))
        self.assertEqual([r["phase"] for r in rows], ["postplant", "postplant"])
        self.assertEqual(rows[1]["video_s"], 150.0)


class AlignmentTests(unittest.TestCase):
    def anchors(self, specs):
        with tempfile.TemporaryDirectory() as tmp:
            rows = [["anchor", "", v, clock, phase, "", "", ""] for v, clock, phase in specs]
            return fc.read_labels(write_labels(tmp, rows))

    def test_two_anchors_fit_but_leave_held_out_unmeasured(self):
        a = fc.align_video(self.anchors([(100.0, "2:30", "action"), (160.0, "1:30", "action")]))
        self.assertEqual(a["status"], "ok")
        self.assertTrue(a["videoUsable"])
        self.assertEqual(a["offset"], 100.0 - 75.0)       # elapsed 75 and 135
        self.assertIsNone(a["heldOutError"])

    def test_held_out_error_flags_a_misread_anchor(self):
        # Four consistent anchors (offset 25) and one read off by 2 s.
        specs = [(100.0, "2:30", "action"), (130.0, "2:00", "action"), (160.0, "1:30", "action"),
                 (190.0, "1:00", "action"), (222.0, "0:30", "action")]
        a = fc.align_video(self.anchors(specs))
        self.assertEqual(a["status"], "inconsistent")
        self.assertFalse(a["videoUsable"])
        self.assertEqual(a["offset"], 25.0)
        self.assertEqual(a["heldOutError"]["max"], 2.0)
        self.assertEqual(a["residuals"][-1], 2.0)
        self.assertEqual(a["offsetSpread"], 2.0)

    def test_fewer_than_two_anchors_is_unknown(self):
        a = fc.align_video(self.anchors([(100.0, "2:30", "action")]))
        self.assertEqual(a["status"], "unknown")
        self.assertFalse(a["videoUsable"])
        self.assertIsNone(a["offset"])

    def test_anchors_must_be_distinct_and_chronological(self):
        duplicate = fc.align_video(self.anchors([(100.0, "2:30", "action"), (100.0, "2:30", "action")]))
        self.assertEqual(duplicate["status"], "unknown")
        self.assertIn("distinct", duplicate["reason"])
        same_video = fc.align_video(self.anchors([(100.0, "2:30", "action"), (100.0, "2:00", "action")]))
        self.assertEqual(same_video["status"], "unknown")
        self.assertIn("distinct", same_video["reason"])
        same_elapsed = fc.align_video(self.anchors([(100.0, "2:30", "action"), (130.0, "2:30", "action")]))
        self.assertEqual(same_elapsed["status"], "unknown")
        self.assertIn("distinct", same_elapsed["reason"])
        backward = fc.align_video(self.anchors([(100.0, "1:30", "action"), (160.0, "2:30", "action")]))
        self.assertEqual(backward["status"], "unknown")
        self.assertIn("chronologically", backward["reason"])
        out_of_order = fc.align_video(self.anchors([(160.0, "1:35", "action"), (100.0, "2:35", "action")]))
        self.assertEqual(out_of_order["status"], "ok")
        self.assertEqual(out_of_order["offset"], 30.0)

    def test_inconsistent_anchors_withhold_video_verdicts_and_keep_hud_checks(self):
        rows = [
            ["anchor", "", "100", "2:30", "action", "", "", ""],
            ["anchor", "", "130", "2:00", "action", "", "", ""],
            ["anchor", "", "160", "1:30", "action", "", "", ""],
            ["anchor", "", "190", "1:00", "action", "", "", ""],
            ["anchor", "", "222", "0:30", "action", "", "", ""],
            ["clock_event", "", "", "2:05", "action", "P2", "kill", ""],
            ["clock_event", "", "100", "", "", "P2", "kill", ""],
            ["hp", "", "110", "1:55", "action", "P1", "66", ""],
            ["clock_event", "", "150", "0:30", "postplant", "", "plant", ""],
        ]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        rec = {**record(), "events": [
            {"type": "kill", "t": 100.4, "victim": "P2", "timestampSource": "packet"},
            {"type": "plant", "t": 150.0, "timestampSource": "clock_reset"},
        ]}
        report = fc.compare(labels, rec)
        align = report["alignment"]
        self.assertEqual(align["status"], "inconsistent")
        self.assertFalse(align["videoUsable"])
        self.assertEqual(align["offset"], 25.0)
        self.assertEqual(align["residuals"][-1], 2.0)
        self.assertEqual(align["heldOutError"]["max"], 2.0)
        events = report["clock_event"]["results"]
        self.assertEqual((events[0]["result"], events[0]["basis"]), ("agree", "hud"))
        self.assertEqual(events[1]["result"], "no decoded value")
        self.assertIn("HUD resolution", events[1]["reason"])
        self.assertEqual(events[2]["result"], "no decoded value")
        self.assertIn("withheld", events[2]["reason"])
        hp = report["hp"]["results"][0]
        self.assertEqual((hp["result"], hp["basis"]), ("agree", "hud"))


class CompareTests(unittest.TestCase):
    def run_compare(self, rows, **kwargs):
        with tempfile.TemporaryDirectory() as tmp:
            return fc.compare(fc.read_labels(write_labels(tmp, rows)), record(), **kwargs)

    def test_clock_event_agrees_within_tolerance_and_reports_unknowns(self):
        report = self.run_compare([
            ["clock_event", "", "", "1:05", "action", "P2", "kill", ""],     # elapsed 160, decoded 100.4
            ["clock_event", "", "", "2:05", "action", "P2", "kill", ""],     # elapsed 100 -> t 100.4
            ["clock_event", "", "", "2:05", "action", "P9", "kill", ""],     # no decoded kill for this victim
            ["clock_event", "", "", "1:45", "action", "", "plant", ""],      # the plant has no decoded time
        ])
        out = report["clock_event"]["results"]
        self.assertEqual([r["result"] for r in out], ["disagree", "agree", "no decoded value", "no decoded value"])
        self.assertEqual(out[1]["differenceS"], 0.4)
        self.assertEqual(report["clock_event"]["summary"]["agree"], 1)

    def test_hp_uses_the_value_in_force_and_never_invents_one(self):
        report = self.run_compare([
            ["anchor", "", "100", "2:05", "action", "", "", ""],             # elapsed 100  -> offset 0
            ["anchor", "", "130", "1:35", "action", "", "", ""],             # elapsed 130
            ["hp", "", "", "2:35", "action", "P1", "100", ""],               # elapsed 70: value in force 100
            ["hp", "", "", "1:55", "action", "P1", "66", ""],                # elapsed 110: 66
            ["hp", "", "", "1:55", "action", "P1", "70", ""],                # wrong value
            ["hp", "", "20", "", "", "P1", "100", ""],                       # video 20 -> elapsed 20: before first sample
            ["hp", "", "", "1:55", "action", "P7", "100", ""],               # no health for P7
        ])
        results = report["hp"]["results"]
        self.assertEqual([r["result"] for r in results],
                         ["agree", "agree", "disagree", "no decoded value", "no decoded value"])
        self.assertEqual(results[0]["basis"], "hud")
        self.assertEqual(results[2]["decodedHp"], [66])
        self.assertEqual(results[3]["basis"], "video")

    def test_pitch_reports_ordering_without_assuming_a_sign(self):
        report = self.run_compare([
            ["pitch", "", "", "2:45", "action", "P1", "level", ""],          # elapsed 60.x
            ["pitch", "", "", "2:25", "action", "P1", "up", ""],             # elapsed 80
            ["pitch", "", "", "2:05", "action", "P1", "down", ""],           # elapsed 100
            ["pitch", "", "", "0:30", "action", "P1", "level", ""],          # elapsed 195: no pitch
        ])
        pitch = report["pitch"]
        self.assertEqual(pitch["decodedOrdering"], "up > level > down")
        self.assertEqual(pitch["medianPitchDegByLabel"], {"up": 38.0, "level": 0.5, "down": -41.0})
        self.assertEqual(pitch["summary"]["no decoded value"], 1)

    def test_pitch_with_a_missing_group_is_unknown(self):
        report = self.run_compare([["pitch", "", "", "2:45", "action", "P1", "level", ""]])
        self.assertTrue(report["pitch"]["decodedOrdering"].startswith("unknown"))

    def test_pitch_reads_rotation_only_rows_for_a_stationary_hold(self):
        stationary = {"tracks": {"P1": [[60.0, 0, 0, 3, 90.0, "b803", True, None]]},
                      "rotationOnly": {"columns": ["tick", "t", "yaw", "yawType", "yawField", "pitch", "reason"],
                                       "players": {"P1": {"rows": [
                                           [1, 60.0, 90.0, "b802", "body", 0.25, "no_position"],
                                           [2, 80.0, 90.0, "b802", "body", 37.5, "no_position"],
                                           [3, 100.0, 90.0, "b802", "body", -39.0, "no_position"]]}}}}
        rows = [["pitch", "", "", "2:45", "action", "P1", "level", ""],
                ["pitch", "", "", "2:25", "action", "P1", "up", ""],
                ["pitch", "", "", "2:05", "action", "P1", "down", ""]]
        with tempfile.TemporaryDirectory() as tmp:
            report = fc.compare(fc.read_labels(write_labels(tmp, rows)), stationary)
        self.assertEqual(report["pitch"]["summary"]["decoded"], 3)
        self.assertEqual(report["pitch"]["medianPitchDegByLabel"], {"up": 37.5, "level": 0.25, "down": -39.0})
        self.assertEqual(report["pitch"]["decodedOrdering"], "up > level > down")

    def test_hp_only_at_sample_is_not_carried_across_an_untimed_change(self):
        values, reason = fc.hp_in_force([[50.0, 100, 0, True], [70.0, 60, 0, False]], 60.0, 1.0)
        self.assertEqual(values, [])
        self.assertIn("untimed change", reason)
        values, reason = fc.hp_in_force([[50.0, 100, 0, True], [70.0, 60, 0, False]], 50.0, 1.0)
        self.assertEqual(values, [100])
        self.assertIsNone(reason)
        values, reason = fc.hp_in_force([[50.0, 100, 0, False], [60.0, 80, 0, True], [70.0, 60, 0, False]], 66.0, 1.0)
        self.assertEqual(values, [])
        self.assertIn("untimed change", reason)
        values, reason = fc.hp_in_force([[50.0, 100, 0, False], [60.0, 80, 0, True], [70.0, 60, 0, False]], 60.0, 1.0)
        self.assertEqual(values, [100, 80])

    def test_stance_prefers_video_and_marks_hud_transition_window_unknown(self):
        rec = {**record(), "stance": {"P1": {"timed": [[58, 0], [60.4, 1]]}}}
        rows = [
            ["anchor", "", "100", "2:05", "action", "", "", ""],
            ["anchor", "", "130", "1:35", "action", "", "", ""],
            ["stance", "", "", "2:45", "action", "P1", "crouched", ""],
            ["stance", "", "60.6", "2:45", "action", "P1", "crouched", ""],
        ]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        results = fc.compare(labels, rec)["stance"]["results"]
        self.assertEqual([(r["basis"], r["result"]) for r in results],
                         [("hud", "no decoded value"), ("video", "agree")])
        with self.assertRaisesRegex(fc.SourceError, "standard 45 s"):
            fc.compare(labels, {**rec, "prepSeconds": 60})

    def test_stance_compares_timed_transitions_only(self):
        report = self.run_compare([
            ["stance", "", "", "2:05", "action", "P1", "crouched", ""],      # elapsed 100: 1 (from 70 s)
            ["stance", "", "", "1:35", "action", "P1", "crouched", ""],      # elapsed 130: prone -> disagree
            ["stance", "", "", "3:00", "action", "P1", "standing", ""],      # elapsed 45: before first transition
            ["stance", "", "", "1:05", "action", "P1", "prone", ""],         # elapsed 160: unknown boundary
            ["stance", "", "", "2:05", "action", "P2", "standing", ""],      # raw ticks only
        ])
        out = report["stance"]["results"]
        self.assertEqual([r["result"] for r in out],
                         ["agree", "disagree", "no decoded value", "no decoded value", "no decoded value"])
        self.assertIn("raw ticks only", out[4]["reason"])
        self.assertIn("initial stance", out[2]["reason"])

    def test_round_mismatch_and_mixed_rounds_are_refused(self):
        rows = [["clock_event", "2", "", "2:05", "action", "P2", "kill", ""]]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        with self.assertRaisesRegex(fc.LabelError, "round 2 does not match decoded round 3"):
            fc.compare(labels, record())
        with tempfile.TemporaryDirectory() as tmp:
            mixed = fc.read_labels(write_labels(tmp, [
                ["anchor", "3", "100", "2:05", "action", "", "", ""],
                ["clock_event", "", "", "2:05", "action", "P2", "kill", ""],
            ]))
        with self.assertRaisesRegex(fc.LabelError, "round is blank"):
            fc.compare(mixed, record())
        no_number = {k: v for k, v in record().items() if k != "number"}
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, [
                ["clock_event", "3", "", "2:05", "action", "P2", "kill", ""]]))
        with self.assertRaisesRegex(fc.LabelError, "decoded round has no round number"):
            fc.compare(labels, no_number)
        matching = self.run_compare([["clock_event", "3", "", "2:05", "action", "P2", "kill", ""]])
        self.assertEqual(matching["clock_event"]["results"][0]["result"], "agree")

    def test_death_is_an_elimination_and_named_kill_wins(self):
        rows = [["clock_event", "", "", "2:05", "action", "P2", "kill", ""]]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))

        def report(events):
            return fc.compare(labels, {**record(), "events": events})["clock_event"]["results"][0]

        standalone = report([{"type": "death", "t": 100.4, "victim": "P2", "timestampSource": "packet"}])
        self.assertEqual(standalone["result"], "agree")
        self.assertEqual(standalone["eventType"], "death")
        for event in [
            {"type": "death", "t": 100.4, "victim": "P2", "timestampSource": "feed_clock"},
            {"type": "kill", "t": 100.4, "victim": "P2", "timestampSource": "packet", "packetBracketed": False},
            {"type": "death", "t": 100.4, "killer": "P2", "timestampSource": "packet"},
        ]:
            self.assertEqual(report([event])["result"], "no decoded value")
        named = report([{"type": "death", "t": 105.0, "victim": "P2", "timestampSource": "packet", "feedIndex": 0},
                        {"type": "kill", "t": 100.4, "victim": "P2", "killer": "P1", "timestampSource": "packet", "feedIndex": 1}])
        self.assertEqual((named["result"], named["eventType"], named["decodedT"]), ("agree", "kill", 100.4))
        duplicate = report([{"type": "kill", "t": 100.4, "victim": "P2", "timestampSource": "packet", "feedIndex": 0},
                            {"type": "kill", "t": 100.4, "victim": "P2", "timestampSource": "packet", "feedIndex": 1}])
        self.assertEqual(duplicate["result"], "agree")
        ambiguous = report([{"type": "kill", "t": 100.4, "victim": "P2", "timestampSource": "packet", "feedIndex": 0},
                            {"type": "kill", "t": 102.0, "victim": "P2", "timestampSource": "packet", "feedIndex": 1}])
        self.assertEqual(ambiguous["result"], "no decoded value")
        self.assertIn("ambiguous", ambiguous["reason"])
        deaths = report([{"type": "death", "t": 100.4, "victim": "P2", "timestampSource": "packet", "feedIndex": 0},
                         {"type": "death", "t": 102.0, "victim": "P2", "timestampSource": "packet", "feedIndex": 1}])
        self.assertEqual(deaths["result"], "no decoded value")
        self.assertIn("ambiguous", deaths["reason"])

    def test_clock_event_compares_before_rounding(self):
        rows = [["clock_event", "", "", "2:05", "action", "P2", "kill", ""]]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        events = [{"type": "kill", "t": 101.0004, "victim": "P2", "timestampSource": "packet"}]
        result = fc.compare(labels, {**record(), "events": events}, tolerance=1.0)["clock_event"]["results"][0]
        self.assertEqual(result["result"], "disagree")
        self.assertEqual(result["differenceS"], 1.0)

    def test_postplant_hud_is_not_given_a_fake_elapsed_time(self):
        rows = [
            ["anchor", "", "100", "2:05", "action", "", "", ""],
            ["anchor", "", "130", "1:35", "action", "", "", ""],
            ["clock_event", "", "150", "0:30", "postplant", "", "plant", ""],
            ["clock_event", "", "", "0:30", "postplant", "", "plant", ""],
            ["hp", "", "", "0:30", "postplant", "P1", "100", ""],
        ]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        rec = {**record(), "events": [{"type": "plant", "t": 150.0, "timestampSource": "clock_reset"}]}
        results = fc.compare(labels, rec)["clock_event"]["results"]
        self.assertEqual(results[0]["result"], "agree")
        self.assertEqual(results[0]["basis"], "video")
        self.assertEqual(results[1]["result"], "no decoded value")
        self.assertIn("postplant HUD", results[1]["reason"])
        hp = fc.compare(labels, rec)["hp"]["results"][0]
        self.assertEqual(hp["result"], "no decoded value")
        self.assertIn("postplant HUD", hp["reason"])

    def test_plant_verdict_requires_clock_reset_and_feed_clock_is_only_a_feed_comparison(self):
        rows = [["clock_event", "", "", "1:45", "action", "", "plant", ""]]     # elapsed 120
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        reset = fc.compare(labels, {**record(), "events": [
            {"type": "plant", "t": 120.4, "timestampSource": "clock_reset"}]})["clock_event"]["results"][0]
        self.assertEqual(reset["result"], "agree")
        self.assertEqual(reset["timestampSource"], "clock_reset")
        feed = fc.compare(labels, {**record(), "events": [
            {"type": "plant", "t": 120.4, "timestampSource": "feed_clock"}]})["clock_event"]
        feed_result = feed["results"][0]
        self.assertEqual(feed_result["result"], "feed comparison")
        self.assertEqual(feed_result["timestampSource"], "feed_clock")
        self.assertEqual(feed_result["eventType"], "plant")
        self.assertEqual(feed_result["differenceS"], 0.4)
        self.assertTrue(feed_result["withinTolerance"])
        self.assertIn("feed_clock", feed_result["reason"])
        self.assertEqual(feed["summary"].get("feed comparison"), 1)
        self.assertEqual(feed["summary"].get("agree", 0), 0)
        far = fc.compare(labels, {**record(), "events": [
            {"type": "plant", "t": 125.0, "timestampSource": "feed_clock"}]})["clock_event"]["results"][0]
        self.assertEqual(far["result"], "feed comparison")
        self.assertFalse(far["withinTolerance"])
        both = fc.compare(labels, {**record(), "events": [
            {"type": "plant", "t": 120.4, "timestampSource": "clock_reset"},
            {"type": "plant", "t": 125.0, "timestampSource": "feed_clock"}]})["clock_event"]["results"][0]
        self.assertEqual((both["result"], both["timestampSource"]), ("agree", "clock_reset"))
        for event in ({"type": "plant", "t": 120.4}, {"type": "plant", "t": None, "timestampSource": "feed_clock"}):
            result = fc.compare(labels, {**record(), "events": [event]})["clock_event"]["results"][0]
            self.assertEqual(result["result"], "no decoded value")

    def test_pitch_uses_the_hud_tolerance_window(self):
        self.assertEqual(fc.pitch_near([(168.5, 30.0)], 168.0), [30.0])
        rec = {**record(), "tracks": {"P1": [[168.5, 0, 0, 3, 90.0, "b803", True, 30.0]]}}
        rows = [["pitch", "", "", "0:57", "action", "P1", "up", ""]]
        with tempfile.TemporaryDirectory() as tmp:
            labels = fc.read_labels(write_labels(tmp, rows))
        result = fc.compare(labels, rec)["pitch"]["labels"][0]
        self.assertEqual(result["result"], "decoded")
        self.assertEqual(result["medianPitchDeg"], 30.0)


class CliTests(unittest.TestCase):
    def write_payload(self, directory, payload):
        path = Path(directory) / "payload.json"
        path.write_text(json.dumps(payload), encoding="utf-8")
        return path

    def test_payload_cli_rejects_invalid_utf8_without_traceback(self):
        with tempfile.TemporaryDirectory() as tmp:
            labels = Path(tmp) / "labels.csv"
            labels.write_bytes(bytes([255]))
            payload = self.write_payload(tmp, record())
            stderr = io.StringIO()
            with redirect_stderr(stderr), self.assertRaises(SystemExit) as stopped:
                fc.main([str(labels), "--payload", str(payload)])
            self.assertEqual(stopped.exception.code, 2)
            self.assertIn("valid UTF-8 CSV", stderr.getvalue())
            self.assertNotIn(str(labels), stderr.getvalue())

    def test_payload_cli_rejects_malformed_rounds(self):
        with tempfile.TemporaryDirectory() as tmp:
            labels = write_labels(tmp, [["clock_event", "3", "", "2:05", "action", "P2", "kill", ""]])
            for rounds in (None, {}, 3, [None], ["round"]):
                with self.subTest(rounds=rounds):
                    payload = self.write_payload(tmp, {"rounds": rounds})
                    stderr = io.StringIO()
                    with redirect_stderr(stderr), self.assertRaises(SystemExit) as stopped:
                        fc.main([str(labels), "--payload", str(payload), "--round", "3"])
                    self.assertEqual(stopped.exception.code, 2)
                    self.assertIn("rounds must be an array of objects", stderr.getvalue())

    def test_payload_cli_round_selection_and_cross_round_refusal(self):
        other = {**record(), "number": 2}
        with tempfile.TemporaryDirectory() as tmp:
            payload = self.write_payload(tmp, {"rounds": [other, record()]})
            labels = write_labels(tmp, [["clock_event", "3", "", "2:05", "action", "P2", "kill", ""]])
            output = io.StringIO()
            with redirect_stdout(output):
                code = fc.main([str(labels), "--payload", str(payload), "--round", "3", "--json"])
            self.assertEqual(code, 0)
            report = json.loads(output.getvalue())
            self.assertEqual(report["clock_event"]["results"][0]["result"], "agree")
            err = io.StringIO()
            with redirect_stderr(err), self.assertRaises(SystemExit) as raised:
                fc.main([str(labels), "--payload", str(payload)])
            self.assertEqual(raised.exception.code, 2)
            self.assertIn("expected exactly one round, found 2", err.getvalue())
            wrong = write_labels(tmp, [["clock_event", "2", "", "2:05", "action", "P2", "kill", ""]])
            err = io.StringIO()
            with redirect_stderr(err), self.assertRaises(SystemExit) as raised:
                fc.main([str(wrong), "--payload", str(payload), "--round", "3"])
            self.assertEqual(raised.exception.code, 2)
            self.assertIn("round 2 does not match decoded round 3", err.getvalue())

    def test_round_number_is_the_decoded_header_round_not_the_filename(self):
        self.assertIn("not the .rec filename", fc.__doc__)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "Match-test"
            folder.mkdir()
            rec = folder / "Match-test-R09.rec"
            rec.write_bytes(b"replay")
            completed = SimpleNamespace(stdout=b'{"players": [], "matchFeedback": []}')

            def build(match_dir, rounds, **kwargs):
                return {"rounds": [{**record(), "number": 5}]}

            wrong_dir = Path(tmp) / "wrong"
            wrong_dir.mkdir()
            wrong = write_labels(wrong_dir, [["clock_event", "9", "", "2:05", "action", "P2", "kill", ""]])
            err = io.StringIO()
            with mock.patch("subprocess.run", return_value=completed), \
                    mock.patch.object(native_tracks, "build_payload", side_effect=build), \
                    redirect_stderr(err), self.assertRaises(SystemExit) as raised:
                fc.main([str(wrong), "--rec", str(rec), "--parser", "fake.exe"])
            self.assertEqual(raised.exception.code, 2)
            self.assertIn("round 9 does not match decoded round 5", err.getvalue())
            right_dir = Path(tmp) / "right"
            right_dir.mkdir()
            right = write_labels(right_dir, [["clock_event", "5", "", "2:05", "action", "P2", "kill", ""]])
            with mock.patch("subprocess.run", return_value=completed), \
                    mock.patch.object(native_tracks, "build_payload", side_effect=build), \
                    redirect_stdout(io.StringIO()):
                code = fc.main([str(right), "--rec", str(rec), "--parser", "fake.exe", "--json"])
            self.assertEqual(code, 0)

    def test_rec_cli_uses_a_temporary_cache_and_bounds_the_parser(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "Match-test"
            folder.mkdir()
            rec = folder / "Match-test-R01.rec"
            rec.write_bytes(b"replay")
            labels = write_labels(tmp, [["clock_event", "1", "", "2:05", "action", "P2", "kill", ""]])
            prod_cache = Path(tmp) / "prod-native"
            prod_cache.mkdir()
            sentinel = prod_cache / "Match-test-full-keep.json"
            sentinel.write_text("keep", encoding="utf-8")
            seen = {}

            def build(match_dir, rounds, **kwargs):
                seen.update(kwargs)
                cache = Path(kwargs["cache_dir"])
                (cache / "temporary.json").write_text("{}", encoding="utf-8")
                return {"rounds": [{**record(), "number": 1}]}

            completed = SimpleNamespace(stdout=b'{"players": [], "matchFeedback": []}')
            with mock.patch("subprocess.run", return_value=completed) as run, \
                    mock.patch.object(native_tracks, "build_payload", side_effect=build), \
                    mock.patch.object(native_tracks, "DEFAULT_CACHE_DIR", prod_cache), \
                    redirect_stdout(io.StringIO()):
                code = fc.main([str(labels), "--rec", str(rec), "--parser", "fake-parser.exe", "--json"])
            self.assertEqual(code, 0)
            self.assertEqual(run.call_args.kwargs["timeout"], fc.PARSER_TIMEOUT_S)
            self.assertTrue(run.call_args.kwargs["check"])
            self.assertNotEqual(Path(seen["cache_dir"]), prod_cache)
            self.assertFalse(Path(seen["cache_dir"]).exists())
            self.assertEqual(list(prod_cache.iterdir()), [sentinel])
            self.assertEqual(sentinel.read_text(encoding="utf-8"), "keep")

    def test_parser_failures_are_sanitized_and_extended_custom_is_explained(self):
        args = argparse.Namespace(payload=None, rec=Path("round.rec"), parser=Path(r"C:\secret\r6d.exe"), round=None)
        bad = subprocess.CalledProcessError(2, r"C:\secret\r6d.exe")
        with mock.patch("subprocess.run", side_effect=bad) as run:
            with self.assertRaises(fc.SourceError) as raised:
                fc.load_record(args)
        self.assertIn("parser failed (CalledProcessError)", str(raised.exception))
        self.assertNotIn("secret", str(raised.exception))
        self.assertEqual(run.call_args.kwargs["timeout"], fc.PARSER_TIMEOUT_S)
        with mock.patch("subprocess.run", side_effect=subprocess.TimeoutExpired("x", 1)):
            with self.assertRaisesRegex(fc.SourceError, "timed out after 120 s"):
                fc.load_record(args)
        with mock.patch("subprocess.run", return_value=SimpleNamespace(stdout=b"not json")):
            with self.assertRaisesRegex(fc.SourceError, "parser output is not valid JSON"):
                fc.load_record(args)
        good = SimpleNamespace(stdout=b'{"players": [], "matchFeedback": []}')
        with mock.patch("subprocess.run", return_value=good), \
                mock.patch.object(native_tracks, "build_payload",
                                  side_effect=native_tracks.UnsupportedRoundClock("Round 1: extended Custom Match")):
            with self.assertRaises(fc.SourceError) as raised:
                fc.load_record(args)
        self.assertIn("extended Custom Match countdown is not supported", str(raised.exception))
        self.assertNotIn("secret", str(raised.exception))
        with mock.patch("subprocess.run", return_value=good), \
                mock.patch.object(native_tracks, "build_payload", side_effect=RuntimeError(r"C:\secret\path")):
            with self.assertRaises(fc.SourceError) as raised:
                fc.load_record(args)
        self.assertEqual(str(raised.exception), "could not decode round (RuntimeError)")
        with tempfile.TemporaryDirectory() as tmp:
            labels = write_labels(tmp, [["clock_event", "", "", "2:05", "action", "P2", "kill", ""]])
            err = io.StringIO()
            with mock.patch("subprocess.run", side_effect=bad), redirect_stderr(err), \
                    self.assertRaises(SystemExit) as raised:
                fc.main([str(labels), "--rec", "round.rec", "--parser", r"C:\secret\r6d.exe"])
            self.assertEqual(raised.exception.code, 2)
            self.assertIn("parser failed (CalledProcessError)", err.getvalue())
            self.assertNotIn("secret", err.getvalue())


if __name__ == "__main__":
    unittest.main()
