"""Synthetic guards for the decode benchmark harness itself."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from research.native import bench_decode


class BenchDecodeHelpersTest(unittest.TestCase):
    def test_failed_parser_marker_excludes_older_output_from_manifest_and_decode(self):
        with tempfile.TemporaryDirectory() as directory:
            replay = Path(directory) / "round.rec"
            replay.write_bytes(b"fixture")
            cache = Path(directory) / "output.json"
            cache.write_text('{"round": 1}', encoding="utf-8")
            task = ("round", "local", str(replay), "5hz")
            with mock.patch.object(bench_decode, "r6d_cache_path", return_value=cache):
                self.assertEqual(bench_decode.r6d_json("local", replay), {"round": 1})
                cache.with_suffix(".fail").write_text("exit 1", encoding="utf-8")
                self.assertIsNone(bench_decode.r6d_json("local", replay))
                self.assertEqual(bench_decode._task_inputs(task)[1], [None])

    def test_canonical_is_strict_json_and_has_no_default_str(self):
        self.assertEqual(bench_decode.canonical({"b": 1, "a": [2]}), b'{"a":[2],"b":1}')
        with self.assertRaises(TypeError):
            bench_decode.canonical({"x": object()})
        with self.assertRaises(ValueError):
            bench_decode.canonical({"x": float("nan")})
        self.assertEqual(bench_decode.strict_json({"a": (1, 2)}), {"a": [1, 2]})

    def test_first_difference_reports_positions_and_hashes_only(self):
        old = {"tracks": {"PrivatePlayer": [[0, 1.0, 2.0]], "Other": []}, "note": "private-value"}
        new = {"tracks": {"PrivatePlayer": [[0, 1.5, 2.0]], "Other": []}, "note": "other-secret"}
        where = bench_decode.first_difference(old, new)
        self.assertIsNotNone(where)
        self.assertTrue(where.startswith("$"))
        self.assertIn("sha256:", where)
        for private in ("PrivatePlayer", "private-value", "other-secret", "1.0", "1.5", "note"):
            self.assertNotIn(private, where)
        self.assertIn("length 1 != 2", bench_decode.first_difference([1], [1, 2]))
        self.assertIn("present in only one", bench_decode.first_difference({"a": 1}, {"b": 1}))

    def test_unit_ids_are_opaque_stable_and_mode_specific(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            match = root / "Match-Private-Name"
            match.mkdir()
            rec = match / "Match-Private-Name-R01.rec"
            rec.write_bytes(b"rec")
            with mock.patch.object(bench_decode, "LOCAL_ROOT", root):
                cache_id = bench_decode.unit_id("local", rec)
                five = bench_decode.task_key(("round", "local", str(rec), "5hz"))
                full = bench_decode.task_key(("round", "local", str(rec), "full"))
                match_key = bench_decode.task_key(("match", "local", str(match), "5hz"))
                self.assertEqual(cache_id, bench_decode.unit_id("local", rec))
                self.assertEqual(five, bench_decode.task_key(("round", "local", str(rec), "5hz")))
                self.assertNotEqual(five, full)
                self.assertNotEqual(five, match_key)
                for value in (cache_id, five, full, match_key):
                    self.assertNotIn("Private", value)
                    self.assertNotIn("Match-", value)

    def test_input_mismatch_is_sanitized_to_index_and_hash_prefix(self):
        expected = {
            "replays": [{"sha256": "a" * 64, "bytes": 10}],
            "parser_outputs": [{"sha256": "b" * 64, "bytes": 5}],
        }
        where = bench_decode._input_mismatch(
            expected,
            [{"sha256": "c" * 64, "bytes": 10}],
            [{"sha256": "b" * 64, "bytes": 5}],
        )
        self.assertEqual(where, "replays[0] sha256 aaaaaaaaaaaa != cccccccccccc")
        self.assertIsNone(bench_decode._input_mismatch(
            expected, expected["replays"], expected["parser_outputs"]))
        self.assertEqual(bench_decode._input_mismatch(
            expected, expected["replays"], [None]),
            "parser_outputs[0] sha256 bbbbbbbbbbbb != missing")

    def test_inventory_differences_report_missing_and_extra(self):
        missing, extra = bench_decode._inventory_differences({"a", "b"}, {"b", "c"})
        self.assertEqual((missing, extra), (["a"], ["c"]))

    def test_reference_header_rejects_changed_harness_parser_and_selection(self):
        harness = bench_decode._harness_meta()
        parser = {"name": "r6d.exe", "bytes": 10, "sha256": "a" * 64}
        selection = bench_decode.selection_meta(0)
        manifest = {"harness": dict(harness), "parser": dict(parser), "selection": dict(selection)}
        with mock.patch.object(bench_decode, "_parser_meta", return_value=parser):
            self.assertIsNone(bench_decode._validate_reference_header(manifest))
            changed = json.loads(json.dumps(manifest))
            changed["harness"]["sha256"] = "0" * 64
            self.assertIn("harness hash", bench_decode._validate_reference_header(changed))
            changed = json.loads(json.dumps(manifest))
            changed["parser"]["sha256"] = "0" * 64
            self.assertIn("parser hash", bench_decode._validate_reference_header(changed))
            changed = json.loads(json.dumps(manifest))
            changed["selection"]["public_per_match"] = 2
            self.assertIn("selection", bench_decode._validate_reference_header(changed))


if __name__ == "__main__":
    unittest.main()
