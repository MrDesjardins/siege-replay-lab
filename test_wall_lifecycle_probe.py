"""Synthetic tests for research/native/wall_lifecycle_probe.py (no replay needed)."""
import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent
sys.path.insert(0, str(REPO / "research" / "map3d"))

from research.native import extract  # noqa: E402
from research.native import wall_lifecycle_probe as probe  # noqa: E402
import audit_alignment as audit  # noqa: E402


class CorrelationTests(unittest.TestCase):
    def test_spearman_of_a_monotone_and_a_reversed_series(self):
        xs = [1, 2, 3, 4, 5, 6]
        self.assertAlmostEqual(probe.spearman(xs, [10, 20, 30, 40, 50, 60]), 1.0)
        self.assertAlmostEqual(probe.spearman(xs, [6, 5, 4, 3, 2, 1]), -1.0)

    def test_constant_series_has_no_correlation(self):
        self.assertIsNone(probe.spearman([1, 2, 3, 4], [5, 5, 5, 5]))
        self.assertIsNone(probe.spearman([1, 2], [1, 2]))

    def test_ties_get_average_ranks(self):
        self.assertEqual(probe.ranks([5, 1, 5, 9]), [2.5, 1.0, 2.5, 4.0])

    def test_permutation_p_is_small_for_a_clear_trend_and_large_for_noise(self):
        xs = list(range(20))
        self.assertLess(probe.permutation_p(xs, xs, 1.0, runs=500), 0.01)
        noise = [3, 9, 1, 7, 5, 2, 8, 4, 6, 0, 9, 1, 5, 3, 7, 2, 8, 0, 6, 4]
        rho = probe.spearman(xs, noise)
        self.assertGreater(probe.permutation_p(xs, noise, rho, runs=500), 0.05)

    def test_analyse_refuses_a_small_or_constant_sample(self):
        few = [{"panels": i, "counts": {"born": i}, "duration": 100, "samples": 10} for i in range(5)]
        self.assertEqual(probe.analyse(few)["status"], "unknown")
        flat = [{"panels": 0, "counts": {"born": i}, "duration": 100, "samples": 10} for i in range(20)]
        self.assertEqual(probe.analyse(flat)["status"], "unknown")
        failed = [{"failed": "error.OSError"}] * 30
        self.assertEqual(probe.analyse(failed)["rounds"], 0)

    def test_analyse_reports_a_tracking_count_and_a_flat_one(self):
        rows = [{"panels": i % 5, "counts": {"born": i % 5, "gone": 3}, "duration": 150, "samples": 100 + i} for i in range(30)]
        table = probe.analyse(rows)["againstPanelsCrossed"]
        self.assertAlmostEqual(table["born"]["rho"], 1.0)
        self.assertIsNone(table["gone"]["rho"])

    def test_analyse_reports_unassessable_rounds_separately_and_excludes_them(self):
        rows = [{"panels": i % 5, "steps": 10, "breakableSpans": 3,
                 "counts": {"born": i % 5, "gone": 3}, "duration": 150, "samples": 100 + i} for i in range(30)]
        rows += [{"panels": 0, "steps": 0, "breakableSpans": 3,
                  "counts": {"born": 0, "gone": 0}, "duration": 50, "samples": 1},
                 {"panels": 0, "steps": 10, "breakableSpans": 0,
                  "counts": {"born": 1, "gone": 1}, "duration": 50, "samples": 1}]
        report = probe.analyse(rows)
        self.assertEqual(report["status"], "ok")
        self.assertEqual(report["rounds"], 30)
        self.assertEqual(report["unassessable"],
                         {"rounds": 2, "noEligibleSteps": 1, "noBreakableSpans": 1})
        self.assertEqual(report["eligibleSteps"]["rounds"], 30)
        self.assertEqual(report["eligibleSteps"]["total"], 300)
        self.assertEqual(report["eligibleSteps"]["median"], 10)
        self.assertAlmostEqual(report["againstPanelsCrossed"]["born"]["rho"], 1.0)


class GeometryTests(unittest.TestCase):
    FLOORS = [{"zBand": [0, 4], "walls": [{"a": [0, 0], "b": [0, 10], "kind": "solid"},
                                           {"a": [5, 0], "b": [5, 10], "kind": "breakable"}]}]

    def crossings(self, tracks):
        return probe.breakable_panels_crossed(
            tracks, self.FLOORS, audit.band_index, audit.step_ok,
            lambda p, q, r, s: audit.segments_properly_cross(p, q, r, s))

    def test_only_a_level_step_across_a_breakable_span_counts_once(self):
        walk = [[0.0, 4.0, 5.0, 1.0], [0.2, 4.8, 5.0, 1.0], [0.4, 5.6, 5.0, 1.0], [0.6, 6.4, 5.0, 1.0]]
        back = [[1.0, 6.4, 5.0, 1.0], [1.2, 5.6, 5.0, 1.0], [1.4, 4.8, 5.0, 1.0]]
        self.assertEqual(self.crossings({"a": walk + back}), (1, 5))       # same panel twice is one panel
        self.assertEqual(self.crossings({"a": [[0.0, -1.0, 5.0, 1.0], [0.2, 0.2, 5.0, 1.0]]}), (0, 1))   # solid wall
        self.assertEqual(self.crossings({"a": [[0.0, 4.0, 5.0, 1.0], [0.2, 6.0, 5.0, 6.0]]}), (0, 0))    # leaves the band
        # A jump in time, a tiny hop and a cross-floor step are not eligible.
        self.assertEqual(self.crossings({"a": [[0.0, 4.0, 5.0, 1.0], [1.0, 6.0, 5.0, 1.0]]}), (0, 0))
        self.assertEqual(self.crossings({"a": [[0.0, 4.0, 5.0, 1.0], [0.2, 4.01, 5.0, 1.0]]}), (0, 0))
        self.assertEqual(self.crossings({"a": [[0.0, 4.0, 5.0, 1.0], [0.2, 6.0, 5.0, 5.0]]}), (0, 0))

    def test_lifecycle_counts_skip_pawns_and_split_by_class(self):
        handles = {1: {"types": {"b803": 3}, "first": 0, "last": 100},
                   2: {"types": {"3801": 1}, "first": 40, "last": 100, "cls": "unpositioned_changing"},
                   3: {"types": {"8003": 5}, "first": 0, "last": 60, "cls": "stationary"},
                   4: {"types": {"c003": 2}, "first": 0, "last": 100, "cls": "moving"}}
        counts = probe.lifecycle_counts(handles, 0, 100, {1}, lambda e: e["cls"])
        self.assertEqual(counts["handles"], 3)
        self.assertEqual(counts["born"], 1)
        self.assertEqual(counts["born.unpositioned_changing"], 1)
        self.assertEqual(counts["gone"], 1)
        self.assertEqual(counts["gone.stationary"], 1)

    def test_pawn_exclusion_matches_the_entity_probe_screen(self):
        handles = {
            1: {"types": {"b803": 51}, "first": 0, "last": 100, "cls": "x"},
            2: {"types": {"b803": 50}, "first": 0, "last": 100, "cls": "x"},
            3: {"types": {"b003": 100}, "first": 0, "last": 100, "cls": "x"},
            4: {"types": {"b003": 1, "b801": 51}, "first": 0, "last": 100, "cls": "x"},
        }
        pawns = set(extract.pawn_handles({h: e["types"] for h, e in handles.items()}))
        self.assertEqual(pawns, {1, 4})
        self.assertEqual(probe.lifecycle_counts(handles, 0, 100, pawns, lambda e: e["cls"])["handles"], 2)


class FolderTests(unittest.TestCase):
    def test_map_detection_tries_the_next_file_after_a_bad_first(self):
        recs = [Path("first.rec"), Path("second.rec")]
        bad = subprocess.CalledProcessError(2, "r6d.exe")
        good = mock.Mock(stdout=json.dumps({"map": {"name": "Kanal"}}).encode())
        with mock.patch.object(probe.subprocess, "run", side_effect=[bad, good]) as run:
            slug = probe.map_slug(recs, Path("r6d.exe"))
        self.assertEqual(slug, "kanal")
        self.assertEqual(run.call_count, 2)

    def test_map_detection_skips_non_object_parser_output(self):
        bad = mock.Mock(stdout=b"null")
        good = mock.Mock(stdout=b'{"map":{"name":"Kanal"}}')
        with mock.patch.object(probe.subprocess, "run", side_effect=[bad, good]):
            self.assertEqual(probe.map_slug([Path("first.rec"), Path("second.rec")], Path("r6d.exe")), "kanal")

    def test_all_readable_rounds_of_a_folder_are_queued_after_a_bad_first(self):
        captured = []

        class Pool:
            def __init__(self, *args, **kwargs):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def map(self, fn, work):
                captured.extend(work)
                return []

        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "Match-test"
            folder.mkdir()
            (folder / "Match-test-R01.rec").write_bytes(b"bad")
            (folder / "Match-test-R02.rec").write_bytes(b"good")
            with mock.patch.object(probe, "map_slug", return_value="kanal"), \
                    mock.patch.object(probe, "ProcessPoolExecutor", Pool), \
                    redirect_stdout(io.StringIO()):
                code = probe.main(["--root", tmp, "--parser", "r6d.exe", "--jobs", "1"])
        self.assertEqual(code, 0)
        self.assertEqual(len(captured), 2)
        self.assertEqual([item[0].name for item in captured], ["Match-test-R01.rec", "Match-test-R02.rec"])


if __name__ == "__main__":
    unittest.main()
