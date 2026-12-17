"""Synthetic tests for research/footage_check.py: a labels file and a round record, no replay."""
import csv
import tempfile
import unittest
from pathlib import Path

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
    return {"prepSeconds": 45,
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


class AlignmentTests(unittest.TestCase):
    def anchors(self, specs):
        with tempfile.TemporaryDirectory() as tmp:
            rows = [["anchor", "", v, clock, phase, "", "", ""] for v, clock, phase in specs]
            return fc.read_labels(write_labels(tmp, rows))

    def test_two_anchors_fit_but_leave_held_out_unmeasured(self):
        a = fc.align_video(self.anchors([(100.0, "2:30", "action"), (160.0, "1:30", "action")]))
        self.assertEqual(a["status"], "ok")
        self.assertEqual(a["offset"], 100.0 - 75.0)       # elapsed 75 and 135
        self.assertIsNone(a["heldOutError"])

    def test_held_out_error_flags_a_misread_anchor(self):
        # Four consistent anchors (offset 25) and one read off by 2 s.
        specs = [(100.0, "2:30", "action"), (130.0, "2:00", "action"), (160.0, "1:30", "action"),
                 (190.0, "1:00", "action"), (222.0, "0:30", "action")]
        a = fc.align_video(self.anchors(specs))
        self.assertEqual(a["offset"], 25.0)
        self.assertEqual(a["heldOutError"]["max"], 2.0)
        self.assertEqual(a["residuals"][-1], 2.0)

    def test_fewer_than_two_anchors_is_unknown(self):
        a = fc.align_video(self.anchors([(100.0, "2:30", "action")]))
        self.assertEqual(a["status"], "unknown")
        self.assertIsNone(a["offset"])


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


if __name__ == "__main__":
    unittest.main()
