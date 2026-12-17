"""Synthetic tests for research/map3d/floor_names_probe.py (no replay needed)."""
import importlib.util
import io
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location(
    "floor_names_probe", REPO / "research" / "map3d" / "floor_names_probe.py")
probe = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(probe)

DOC = {"floors": [{"name": "B", "zBand": [-3.7, -1.6]}, {"name": "B1", "zBand": [-1.6, 1.5]},
                  {"name": "2F", "zBand": [5.9, 9.7]}, {"name": "Roof", "zBand": None}]}


class FloorNamesProbeTests(unittest.TestCase):
    def record(self):
        return {"prepSeconds": 45,
                "players": [{"name": "d1", "side": "Defense"}, {"name": "a1", "side": "Attack"}],
                "tracks": {"d1": [[1.0, 5, 5, 7.4], [30.0, 5, 6, 7.5], [44.0, 5, 6, 7.4],
                                  [20.0, 5, 6, 0.6, None, "still"],   # added still row: ignored
                                  [25.0, 5, 6, 0.6, None, "held"],    # added held row: ignored
                                  [46.0, 5, 6, 0.6],        # after prep: ignored
                                  [10.0, 0, 0, 7.4],        # no position: ignored
                                  [11.0, 5, 5, None]],      # no height: ignored
                           "a1": [[1.0, 9, 9, 0.6]]}}        # attacker: ignored

    def test_only_positioned_defender_prep_samples_count(self):
        self.assertEqual(sorted(probe.defender_prep_heights(self.record())), [7.4, 7.4, 7.5])

    def test_summary_reports_median_and_bins_and_unknown_when_empty(self):
        info = probe.summarize(probe.defender_prep_heights(self.record()))
        self.assertEqual(info["samples"], 3)
        self.assertEqual(info["median"], 7.4)
        self.assertEqual(info["bins"][0], (7.5, 3))
        self.assertEqual(probe.summarize([]), {"samples": 0, "median": None, "bins": []})

    def test_band_name_and_site_prefix(self):
        self.assertEqual(probe.band_name(DOC, 7.4), "2F")
        self.assertEqual(probe.band_name(DOC, 0.6), "B1")
        self.assertIsNone(probe.band_name(DOC, 4.0))      # between published bands
        self.assertIsNone(probe.band_name(DOC, None))
        self.assertEqual(probe.site_floor_prefix("B1 Kayaks, B1 Supply Room"), "B1")
        self.assertIsNone(probe.site_floor_prefix(""))
        self.assertIsNone(probe.site_floor_prefix(None))

    def test_an_unreadable_round_is_reported_and_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            match = Path(tmp) / "Match-test"
            match.mkdir()
            (match / "Match-test-R01.rec").write_bytes(b"not a replay")
            output = io.StringIO()
            with mock.patch.object(probe.subprocess, "run", side_effect=subprocess.CalledProcessError(2, "r6d.exe")), \
                    redirect_stdout(output):
                code = probe.main(["Match-test", "--root", tmp, "--parser", "r6d.exe", "--slug", "kanal"])
        self.assertEqual(code, 0)
        self.assertIn("Match-test-R01.rec: unreadable (CalledProcessError)", output.getvalue())

    def test_an_extractor_failure_is_reported_and_the_next_round_runs(self):
        with tempfile.TemporaryDirectory() as tmp:
            match = Path(tmp) / "Match-test"
            match.mkdir()
            (match / "Match-test-R01.rec").write_bytes(b"bad")
            (match / "Match-test-R02.rec").write_bytes(b"good")
            good = {"number": 2, "site": "B1 Kayaks, B1 Supply Room", "prepSeconds": 45,
                    "players": [{"name": "d1", "side": "Defense"}],
                    "tracks": {"d1": [[1.0, 5, 5, 0.6]]}}
            completed = mock.Mock(stdout=b'{"players": [], "matchFeedback": []}')
            output = io.StringIO()
            with mock.patch.object(probe.subprocess, "run", return_value=completed), \
                    mock.patch.object(probe.native_tracks, "build_payload",
                                      side_effect=[RuntimeError("extended"), {"rounds": [good]}]), \
                    redirect_stdout(output):
                code = probe.main(["Match-test", "--root", tmp, "--parser", "r6d.exe", "--slug", "kanal"])
        self.assertEqual(code, 0)
        text = output.getvalue()
        self.assertIn("Match-test-R01.rec: unreadable (RuntimeError)", text)
        self.assertIn("Match-test R2 site='B1 Kayaks, B1 Supply Room'", text)
        self.assertIn("floor=B1", text)


if __name__ == "__main__":
    unittest.main()
