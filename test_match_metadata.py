"""Synthetic controls for research/native/match_metadata.py. No saved replays."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from research.native import match_metadata, tick_clock
import test_tick_clock as ticks

BUILD = "10050079"
FOLDER = "Match-2026-12-05_21-39-48-1000"


def epoch_ms(text):
    return int(datetime.fromisoformat(text).replace(tzinfo=timezone.utc).timestamp() * 1000)


BASE = {
    "id": "native-match-1",
    "matchtype": "2",
    "roundnumber": "0",
    "roundspermatch": "6",
    "roundspermatchovertime": "3",
    "overtimeroundnumber": "0",
    "maxnbplayersperteam": "5",
    "datetime": "2026-12-05-21-40-53",
    "starttime": str(epoch_ms("2026-12-05T13:40:53+00:00")),
    "endtime": str(epoch_ms("2026-12-05T14:10:00+00:00")),
    "recordingprofileid": "profile-secret",
}


def pairs(*extra, **overrides):
    fields = {**BASE, **{key: str(value) for key, value in overrides.items()}}
    return [("code", BUILD), *fields.items(), *extra]


def replay_bytes(*extra, seconds=None, **overrides):
    return ticks.header(pairs(*extra, **overrides), seconds or [0, 0.05, 0.1])


def info(**overrides):
    base = {
        "status": "ok", "matchKey": "k1", "round": 1, "perspectiveKey": "p1",
        "gmSettings": [], "additionalTags": [], "metadataConflicts": [],
        "metadataInvalid": [],
    }
    base.update(overrides)
    return base


class FileInfoTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)

    def write(self, data, name="R01.rec"):
        path = self.dir / name
        path.write_bytes(data)
        return path

    def test_new_build_is_read_without_unchecked_settings(self):
        data = replay_bytes(("gmsetting", "9"))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "R01.rec"
            path.write_bytes(data.replace(b"10050079", b"10079330"))
            new = match_metadata.file_info(path)
            path.write_bytes(data)
            old = match_metadata.file_info(path)
        self.assertEqual((new["status"], new["build"], new["gmSettings"]), ("ok", "10079330", None))
        self.assertEqual(old["gmSettings"], ["9"])
        self.assertEqual({**new, "build": None, "gmSettings": None},
                         {**old, "build": None, "gmSettings": None})

    def test_round_format_time_and_order(self):
        path = self.write(replay_bytes(
            ("gmsetting", "9"), ("gmsetting", "4"), ("additionaltags", "tag-b"),
            ("additionaltags", "tag-a"),
        ))
        result = match_metadata.file_info(path)
        self.assertEqual((result["status"], result["reason"], result["build"]),
                         ("ok", None, BUILD))
        self.assertEqual((result["matchType"], result["mode"]), (2, "standard"))
        self.assertEqual((result["round"], result["overtimeRound"]), (1, 0))
        self.assertEqual((result["roundsPerMatch"], result["overtimeRounds"]), (6, 3))
        self.assertEqual(result["formatLabel"], "6 rounds + 3 overtime")
        self.assertEqual(result["roundLabel"], "Round 1 of 9")
        self.assertEqual((result["startedAt"], result["headerDateTime"]),
                         ("2026-12-05T13:40:53+00:00", "2026-12-05-21-40-53"))
        self.assertEqual(result["utcOffsetMinutes"], 480)
        self.assertEqual(result["gmSettings"], ["9", "4"])
        self.assertEqual(result["additionalTags"], ["tag-b", "tag-a"])
        self.assertEqual(len(result["matchKey"]), 16)
        self.assertEqual(len(result["perspectiveKey"]), 16)
        self.assertNotEqual(result["matchKey"], "native-match-1")
        text = json.dumps(result)
        for private in ("native-match-1", "profile-secret"):
            self.assertNotIn(private, text)
        self.assertNotIn("maxPlayersPerTeam", result)

    def test_custom_mode_and_other_round_formats(self):
        custom = self.write(replay_bytes(matchtype=3, roundspermatch=4,
                                         roundspermatchovertime=1), "custom.rec")
        result = match_metadata.file_info(custom)
        self.assertEqual(result["mode"], "custom")
        self.assertEqual(result["formatLabel"], "4 rounds + 1 overtime")
        self.assertEqual(result["roundLabel"], "Round 1 of 5")

        single = self.write(replay_bytes(roundspermatch=1, roundspermatchovertime=0), "one.rec")
        result = match_metadata.file_info(single)
        self.assertEqual(result["formatLabel"], "1 round")
        self.assertEqual(result["roundLabel"], "Round 1 of 1")

        ninth = self.write(replay_bytes(roundnumber=8), "nine.rec")
        result = match_metadata.file_info(ninth)
        self.assertEqual(result["roundLabel"], "Round 9 of 9")

    def test_offset_is_inferred_from_the_header_not_fixed(self):
        start = epoch_ms("2026-12-05T13:40:53+00:00")
        west = self.write(replay_bytes(datetime="2026-12-05-08-40-53",
                                       starttime=start), "west.rec")
        self.assertEqual(match_metadata.file_info(west)["utcOffsetMinutes"], -300)

    def test_out_of_range_header_numbers_are_unknown(self):
        huge = self.write(replay_bytes(starttime="1" + "0" * 400, roundnumber="9" * 4300,
                                       roundspermatch=2 ** 60, matchtype=-1), "huge.rec")
        result = match_metadata.file_info(huge)
        self.assertEqual(result["status"], "ok")
        for field in ("startedAt", "utcOffsetMinutes", "round", "roundsPerMatch",
                      "matchType", "mode", "roundLabel", "formatLabel"):
            self.assertIsNone(result[field], field)
        json.dumps(result)

        # A start time days away from the wall text is not a time zone.
        wrong = self.write(replay_bytes(starttime=epoch_ms("2026-12-01T00:00:00+00:00")),
                           "wrong.rec")
        result = match_metadata.file_info(wrong)
        self.assertIsNone(result["utcOffsetMinutes"])
        self.assertEqual(result["startedAt"], "2026-12-01T00:00:00+00:00")

    def test_damaged_headers_never_raise(self):
        good = replay_bytes(("gmsetting", "9"))
        path = self.dir / "damaged.rec"
        cases = [good[:length] for length in range(len(good))]
        cases += [good[:at] + bytes([good[at] ^ 0xFF]) + good[at + 1:] for at in range(len(good))]
        for data in cases:
            path.write_bytes(data)
            json.dumps(match_metadata.file_info(path))

    def test_conflict_and_invalid_header_stay_unknown(self):
        conflict = self.write(replay_bytes(("matchtype", "3")), "conflict.rec")
        result = match_metadata.file_info(conflict)
        self.assertEqual(result["status"], "ok")
        self.assertIsNone(result["matchType"])
        self.assertIsNone(result["mode"])
        self.assertEqual(result["metadataConflicts"], ["matchtype"])

        garbage = self.write(b"R6REC R01", "garbage.rec")
        result = match_metadata.file_info(garbage)
        self.assertEqual((result["status"], result["reason"]), ("unknown", "bad_signature"))
        self.assertIsNone(result["mode"])
        self.assertIsNone(result["formatLabel"])
        self.assertEqual((result["gmSettings"], result["additionalTags"]), ([], []))

        missing = match_metadata.file_info(self.dir / "missing.rec")
        self.assertEqual((missing["status"], missing["reason"]), ("unknown", "unreadable"))


class MatchContextTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)

    def record(self, name, data):
        path = self.dir / name
        path.write_bytes(data)
        return {"name": name, **match_metadata.file_info(path)}

    def test_folder_time_compares_the_earliest_header_only(self):
        first = self.record("R01.rec", replay_bytes())
        # 24 minutes after round 1: inside the match, nowhere near folder time.
        second = self.record("R02.rec", replay_bytes(
            roundnumber=1, datetime="2026-12-05-22-05-00",
            starttime=epoch_ms("2026-12-05T14:05:00+00:00")))
        context = match_metadata.match_context([first, second], folder=FOLDER)
        self.assertEqual((context["status"], context["rounds"]), ("ok", 2))
        self.assertFalse(context["timeConflict"])
        self.assertEqual(context["playedAt"], "2026-12-05T13:40:53+00:00")

        context = match_metadata.match_context([first], folder="Match-2026-12-05_21-55-00-1")
        self.assertTrue(context["timeConflict"])
        self.assertIn("folder_time", context["reasons"])

        # Without round 1 the gap says nothing about the folder name.
        context = match_metadata.match_context([second], folder=FOLDER)
        self.assertFalse(context["timeConflict"])

        # A 65 s gap is the normal creation-to-first-round delay.
        context = match_metadata.match_context([first], folder=FOLDER)
        self.assertFalse(context["timeConflict"])

    def test_dst_offsets_are_kept_and_not_flattened(self):
        # 2026-03-08 spring forward: 01:30 at UTC+1, 03:30 at UTC+2.
        first = self.record("R01.rec", replay_bytes(
            datetime="2026-03-08-01-30-00",
            starttime=epoch_ms("2026-03-08T00:30:00+00:00")))
        second = self.record("R02.rec", replay_bytes(
            roundnumber=1, datetime="2026-03-08-03-30-00",
            starttime=epoch_ms("2026-03-08T01:30:00+00:00")))
        context = match_metadata.match_context([first, second],
                                               folder="Match-2026-03-08_01-29-00-1")
        self.assertEqual(context["utcOffsets"], [60, 120])
        self.assertFalse(context["timeConflict"])
        self.assertNotIn(480, context["utcOffsets"])

    def test_partial_reads_and_conflicting_identity_are_explicit(self):
        first = self.record("R01.rec", replay_bytes())
        broken = self.record("R02.rec", b"R6REC R02")
        context = match_metadata.match_context([first, broken], folder=FOLDER)
        self.assertEqual(context["status"], "partial")
        self.assertEqual(context["reasons"], ["some_files_unreadable"])
        self.assertEqual(context["mode"], "standard")

        other = self.record("R03.rec", replay_bytes(id="native-match-2", roundnumber=1))
        context = match_metadata.match_context([first, other], folder=FOLDER)
        self.assertIn("match_id", context["reasons"])

        context = match_metadata.match_context([broken], folder=FOLDER)
        self.assertEqual((context["status"], context["reasons"]), ("unknown", ["bad_signature"]))
        self.assertIsNone(context["mode"])

    def test_perspectives_overtime_and_conflicting_format(self):
        first = self.record("R01.rec", replay_bytes(roundnumber=7, overtimeroundnumber=1))
        second = self.record("R02.rec", replay_bytes(
            recordingprofileid="profile-other", roundnumber=7, overtimeroundnumber=1))
        context = match_metadata.match_context([first, second], folder=FOLDER)
        self.assertEqual((context["perspectives"], context["overtime"],
                          context["overtimeRoundsSeen"]), (2, True, 1))
        self.assertEqual(context["files"][0]["roundLabel"], "Round 8 of 9")

        different = self.record("R03.rec", replay_bytes(roundnumber=8, roundspermatch=4))
        context = match_metadata.match_context([first, different], folder=FOLDER)
        self.assertIn("round_format", context["reasons"])
        self.assertIsNone(context["label"])


class PublicViewTests(unittest.TestCase):
    def test_context_and_duplicates_carry_labels_instead_of_keys(self):
        records = [{"name": name, **info(matchKey="native-hash", perspectiveKey=key,
                                         headerDateTime=None, startedAt=None, matchType=2,
                                         roundsPerMatch=6, overtimeRounds=3, overtimeRound=0,
                                         utcOffsetMinutes=None, build=BUILD)}
                   for name, key in (("a", "hash-one"), ("b", "hash-two"), ("c", "hash-one"))]
        labels = match_metadata.perspective_labels(records)
        context = match_metadata.match_context(records, labels=labels)
        found = match_metadata.duplicates(
            [{"match": "m", "file": record["name"], "path": record["name"], "info": record}
             for record in records], hasher=lambda path: "0" * 64, labels=labels)

        self.assertEqual([entry["perspective"] for entry in context["files"]], ["P1", "P2", "P1"])
        self.assertEqual(context["perspectives"], 2)
        self.assertEqual([entry["perspective"] for entry in found["groups"][0]["perspectives"]],
                         ["P1", "P2"])
        self.assertEqual(found["groups"][0]["group"], "D1")
        text = json.dumps([context, found])
        for private in ("native-hash", "hash-one", "hash-two", "matchKey", "perspectiveKey"):
            self.assertNotIn(private, text)
        # The server's cached records are left alone for the next scan.
        self.assertEqual(records[0]["perspectiveKey"], "hash-one")


class DuplicateTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self.hashes = {
            "a1": hashlib.sha256(b"bytes-1").hexdigest(),
            "a2": hashlib.sha256(b"bytes-1").hexdigest(),
            "a3": hashlib.sha256(b"bytes-2").hexdigest(),
            "b1": hashlib.sha256(b"bytes-b").hexdigest(),
        }
        self.calls = []

    def hasher(self, path):
        name = Path(path).name
        self.calls.append(name)
        return self.hashes[name]

    def rec(self, folder, file, key="a1", *, matchKey="m1", round=1, perspectiveKey="p1",
            status="ok"):
        return {"match": folder, "file": file, "path": file,
                "info": info(status=status, matchKey=matchKey, round=round,
                             perspectiveKey=perspectiveKey)}

    def test_copied_folders_and_renamed_files_are_identical_copies(self):
        records = [
            self.rec("folder-A", "a1"),
            self.rec("folder-B", "a2"),
            self.rec("folder-C", "a2"),
            self.rec("folder-D", "a3", round=2),
        ]
        result = match_metadata.duplicates(records, hasher=self.hasher)
        self.assertTrue(result["suspected"])
        self.assertEqual(len(result["groups"]), 1)
        group = result["groups"][0]
        self.assertEqual((group["round"], group["identical"], group["changed"],
                          group["duplicatePerspectives"], group["matches"]),
                         (1, True, False, 1, ["folder-A", "folder-B", "folder-C"]))
        self.assertEqual(group["perspectives"][0]["files"][0]["revision"],
                         self.hashes["a1"][:16])
        self.assertEqual(sorted(self.calls), ["a1", "a2", "a2"])
        expected = {"folder-A": ["a1"], "folder-B": ["a2"], "folder-C": ["a2"]}
        for folder, files in expected.items():
            view = match_metadata.for_match(result, folder)
            self.assertTrue(view["suspected"])
            self.assertEqual(view["files"], files)
        self.assertFalse(match_metadata.for_match(result, "folder-D")["suspected"])

    def test_changed_bytes_inside_one_perspective_are_flagged_not_resolved(self):
        records = [self.rec("folder-A", "a1"), self.rec("folder-B", "a3")]
        result = match_metadata.duplicates(records, hasher=self.hasher)
        group = result["groups"][0]
        self.assertEqual((group["identical"], group["changed"], group["duplicatePerspectives"]),
                         (False, True, 1))
        self.assertTrue(result["suspected"])
        view = match_metadata.for_match(result, "folder-B")
        self.assertEqual((view["suspected"], view["files"]), (True, ["a3"]))

    def test_distinct_perspectives_are_not_duplicates_and_are_not_hashed(self):
        records = [
            self.rec("folder-A", "a1", perspectiveKey="p1"),
            self.rec("folder-B", "b1", perspectiveKey="p2"),
        ]
        result = match_metadata.duplicates(records, hasher=self.hasher)
        self.assertEqual(result, {"suspected": False, "unidentified": 0, "groups": []})
        self.assertEqual(self.calls, [])
        self.assertEqual(match_metadata.for_match(result, "folder-A")["suspected"], False)

    def test_mixed_group_flags_only_the_duplicated_perspective(self):
        records = [
            self.rec("folder-A", "a1", perspectiveKey="p1"),
            self.rec("folder-B", "a2", perspectiveKey="p1"),
            self.rec("folder-C", "b1", perspectiveKey="p2"),
        ]
        result = match_metadata.duplicates(records, hasher=self.hasher)
        group = result["groups"][0]
        self.assertEqual(group["duplicatePerspectives"], 1)
        self.assertEqual([entry["duplicate"] for entry in group["perspectives"]],
                         [True, False])
        self.assertEqual(sorted(self.calls), ["a1", "a2"])
        self.assertFalse(match_metadata.for_match(result, "folder-C")["suspected"])
        self.assertEqual(match_metadata.for_match(result, "folder-C")["files"], [])
        self.assertTrue(match_metadata.for_match(result, "folder-A")["suspected"])

    def test_missing_identity_and_unknown_bytes_stay_unresolved(self):
        records = [
            self.rec("folder-A", "a1", matchKey=None),
            self.rec("folder-B", "b1", round=None),
            self.rec("folder-C", "a2", status="unknown"),
            self.rec("folder-F", "a2", perspectiveKey=None),
            self.rec("folder-D", "a3"),
            self.rec("folder-E", "a2"),
        ]
        result = match_metadata.duplicates(records, hasher=self.hasher)
        self.assertEqual(result["unidentified"], 4)
        self.assertTrue(result["suspected"])
        self.assertEqual(result["groups"][0]["matches"], ["folder-D", "folder-E"])
        self.assertTrue(result["groups"][0]["changed"])

        class Unreadable:
            def __call__(self, path):
                raise OSError("gone")

        result = match_metadata.duplicates([self.rec("folder-A", "a1"),
                                            self.rec("folder-B", "a2")],
                                           hasher=Unreadable())
        self.assertFalse(result["groups"][0]["changed"])
        self.assertFalse(result["groups"][0]["identical"])
        self.assertIsNone(result["groups"][0]["perspectives"][0]["files"][0]["revision"])

    def test_one_unknown_copy_is_never_reported_identical(self):
        result = match_metadata.duplicates(
            [self.rec("folder-A", "a1"), self.rec("folder-B", "a2")],
            hasher=lambda path: self.hashes["a1"] if path == "a1" else None)
        group = result["groups"][0]
        self.assertEqual((group["identical"], group["changed"]), (False, False))

    def test_content_hash_reads_the_whole_file(self):
        path = Path(self._tmp.name) / "whole.rec"
        path.write_bytes(b"abc")
        self.assertEqual(match_metadata.content_hash(path),
                         hashlib.sha256(b"abc").hexdigest())

    def test_folder_datetime(self):
        self.assertEqual(match_metadata.folder_datetime(FOLDER),
                         datetime(2026, 12, 5, 21, 39, 48))
        self.assertIsNone(match_metadata.folder_datetime("Custom night"))
        self.assertIsNone(match_metadata.folder_datetime("Match-2026-99-99_99-99-99-1"))


if __name__ == "__main__":
    unittest.main()
