"""Synthetic structural-coverage checks, grouped by the replay header build."""

import struct
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from research import field_coverage, recording_coverage


def token(value):
    data = value.encode("utf-8")
    return struct.pack("<Q", len(data)) + data


def header(pairs):
    body = b"".join(token(key) + token(value) for key, value in pairs)
    return (b"dissect\0" + bytes(27) + struct.pack("<Q", len(pairs)) + body)


class BuildCoverageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self._write("Match-A", {"R01": [("code", "10050079")],
                                "R02": [("code", "10050079")]})
        self._write("Match-B", {"R01": [("code", "10079330")],
                                "R02": [("code", "10050079")]})
        self._write("Match-C", {"R01": [("matchtype", "2")],
                                "R02": [("code", "10050079"), ("code", "10050079")]})

    def _write(self, folder, files):
        match_dir = self.root / folder
        match_dir.mkdir()
        for name, pairs in files.items():
            (match_dir / f"{name}.rec").write_bytes(header(pairs))

    def test_builds_group_rounds_and_matches_with_unknown_fallback(self):
        totals, _types, _type_bytes, by_build = recording_coverage.audit(self.root)
        self.assertEqual((totals["matches"], totals["rounds"]), (3, 6))
        self.assertEqual(set(by_build), {"10050079", "10079330", "unknown"})
        old = by_build["10050079"]["totals"]
        new = by_build["10079330"]["totals"]
        unknown = by_build["unknown"]["totals"]
        self.assertEqual((old["matches"], old["rounds"]), (2, 3))
        self.assertEqual((new["matches"], new["rounds"]), (1, 1))
        self.assertEqual((unknown["matches"], unknown["rounds"]), (1, 2))
        for entry in by_build.values():
            self.assertEqual(entry["totals"]["rounds_without_chain"], entry["totals"]["rounds"])
        self.assertEqual(recording_coverage.read_build(self.root / "Match-A" / "R01.rec"), "10050079")
        self.assertIsNone(recording_coverage.read_build(self.root / "Match-C" / "R01.rec"))
        self.assertIsNone(recording_coverage.read_build(self.root / "Match-C" / "R02.rec"))
        (self.root / "broken.rec").write_bytes(b"not a header")
        self.assertIsNone(recording_coverage.read_build(self.root / "broken.rec"))

    def test_build_label_accepts_only_plain_numbers(self):
        label = recording_coverage.build_label
        self.assertEqual((label("017"), label(10079330)), ("17", "10079330"))
        for value in (None, True, -1, 10 ** 5000, "1.5", "\u00b9", "9" * 40):
            self.assertEqual(label(value), "unknown", value)

    def test_failed_match_adds_no_counts_and_leaks_no_details(self):
        parser = self.root / "r6d.exe"
        parser.write_bytes(b"")
        item = SimpleNamespace(path=parser)
        library = mock.Mock()
        library.matches.return_value = [SimpleNamespace(id="secret-match", directory=self.root)]
        library.parse_match.return_value = ([item, item], [{"codeVersion": 1}, {"codeVersion": 1}])
        calls = []

        def add_round(bucket, *_args):
            calls.append(1)
            bucket["rounds"] += 1
            if len(calls) == 2:
                raise RuntimeError("PlayerName C:/private/secret-match.rec")

        with mock.patch.object(field_coverage, "ReplayLibrary", return_value=library), \
                mock.patch.object(field_coverage.native_tracks, "build_payload",
                                  return_value={"rounds": [{}, {}]}), \
                mock.patch.object(field_coverage, "_add_round", add_round):
            with self.assertRaises(ValueError) as raised:
                field_coverage.audit(self.root, parser=parser)
        self.assertNotIn("secret", str(raised.exception))

    def test_successful_match_keeps_its_counts_when_another_fails(self):
        parser = self.root / "r6d.exe"
        parser.write_bytes(b"")
        item = SimpleNamespace(path=parser)
        library = mock.Mock()
        library.matches.return_value = [SimpleNamespace(id=name, directory=self.root) for name in ("ok", "bad")]
        library.parse_match.return_value = ([item], [{"codeVersion": 1}])

        def add_round(bucket, round_record, *_args):
            bucket["rounds"] += 1
            if round_record.get("fail"):
                raise RuntimeError("PlayerName")

        with mock.patch.object(field_coverage, "ReplayLibrary", return_value=library), \
                mock.patch.object(field_coverage.native_tracks, "build_payload",
                                  side_effect=[{"rounds": [{}]}, {"rounds": [{"fail": True}]}]), \
                mock.patch.object(field_coverage, "_add_round", add_round):
            result = field_coverage.audit(self.root, parser=parser)
        self.assertEqual((result["builds"]["1"]["matches"], result["builds"]["1"]["rounds"]), (1, 1))
        self.assertEqual(result["skippedMatches"], {"RuntimeError": 1})
        self.assertNotIn("PlayerName", str(result))


if __name__ == "__main__":
    unittest.main()
