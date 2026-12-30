"""Synthetic controls for the optional decode diagnostics. No saved replays."""
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import decode_diagnostics as dd
import server
import test_scoreboard as board
import test_tick_clock as ticks
from research.native import extract
from test_server import ServerTestBase, round_payload

zstandard = extract.zstandard
ROWS = 6000
MATCH_ID = "private-native-match"
PREFIX = board.block(0, (0, 0, 0, 0, 100)) + board.block(1, (0, 0, 0, 2, 200))
SNAPSHOT_END = len(PREFIX) + len(board.SNAPSHOT)
FIRST_REF, SECOND_REF = 0x200, 0x201


def fourth(value, ref=FIRST_REF):
    return board.record(ref, ("fourth", value))


def groups(rows):
    return b"".join(ticks.group(*row) for row in rows)


def tail(*parts):
    return ticks.countdown(7, 1) + b"".join(
        part if isinstance(part, bytes) else groups(part) for part in parts)


PLANT_LIKE = tail(ticks.PREP, ticks.ACTION, fourth(1), ticks.RESET)


def recording(data_tail=PLANT_LIKE, *, header_pairs=None):
    header = ticks.header(header_pairs or ticks.PAIRS,
                          [tick / ticks.TICKS_PER_SECOND for tick in range(ROWS)])
    return header + zstandard.ZstdCompressor().compress(PREFIX + board.SNAPSHOT + data_tail)


def parsed(**changes):
    """Parser JSON as the patched parser shapes it, with two players."""
    players = [{**player, "operator": {"name": "Ash"}} for player in board.roster()]
    raw = {
        "codeVersion": "10050079", "matchID": MATCH_ID, "roundNumber": 3,
        "matchType": {"name": "Ranked", "id": 2}, "players": players,
        "teams": [{"role": "Attack", "won": True, "score": 1, "startingScore": 0},
                  {"role": "Defense", "won": False, "score": 0, "startingScore": 0}],
        "matchFeedback": [{"type": {"name": "Kill"}, "username": "fixture-0", "target": "fixture-1"}],
    }
    return {**raw, **changes}


def frames_patch():
    """Stand-in snapshot chain: every tick has a frame and the tail follows the prefix."""
    return patch.multiple(extract,
                          find_frames=lambda stream, **_: [(len(PREFIX), tick, 0) for tick in range(ROWS)],
                          frame_end=lambda stream, frames: SNAPSHOT_END)


class Fixture(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.path = self.folder / "round.rec"

    def build(self, raw=None, data=None, **kwargs):
        self.path.write_bytes(recording() if data is None else data)
        with frames_patch():
            return dd.build(self.path, parsed() if raw is None else raw, **kwargs)

    def assertPrivate(self, body):
        text = json.dumps(body)
        self.assertEqual(json.loads(text), body)
        for private in (*board.PROFILES, MATCH_ID, ticks.PAIRS[-1][1], str(self.folder.name),
                        "round.rec", "profile", "offset", "matchID"):
            self.assertNotIn(private, text)


@unittest.skipIf(zstandard is None, "zstandard is not installed")
class EvidenceTests(Fixture):
    def test_counter_change_and_next_reset_are_two_observations(self):
        body = self.build()
        self.assertEqual((body["stream"]["status"], body["scoreboard"]["status"], body["clock"]["status"]),
                         ("ok", "ok", "ok"))
        row, = body["objective"]["counter"]["changes"]
        self.assertEqual((row["name"], row["side"], row["from"], row["to"]), ("fixture-0", "Attack", 0, 1))
        self.assertEqual(row["write"]["reason"], "unmatched_packet")
        self.assertIsNone(row["write"]["tableS"])
        self.assertEqual(row["previousGroup"]["phase"], "action")
        self.assertEqual(row["nextGroup"]["phase"], "reset")
        self.assertEqual((row["nextResetSegment"], row["nextResetReason"]), (2, None))
        reset, = body["objective"]["timerResets"]
        self.assertEqual((reset["segment"], reset["countdownStartMs"]), (2, 44_800))
        for claim in ("planter", "carrier", "plantStart", "kost", "victim"):
            self.assertNotIn(claim, json.dumps(body))
        self.assertPrivate(body)

    def test_new_build_reports_checked_counters_only(self):
        pairs = [("code", "10079330"), *ticks.PAIRS[1:]]
        body = self.build(parsed(codeVersion="10079330"), recording(header_pairs=pairs))
        self.assertEqual((body["build"], body["scoreboard"]["status"], body["clock"]["status"]),
                         ("10079330", "ok", "ok"))
        self.assertEqual(body["scoreboard"]["gatedFields"], ["assists", "score"])
        for row in body["scoreboard"]["players"]:
            self.assertEqual(list(row["fields"]), ["kills", "deaths", "fourth"])
        self.assertEqual(len(body["objective"]["counter"]["changes"]), 1)
        self.assertPrivate(body)
        # The header and the parser must name the same build.
        mixed = self.build(parsed(codeVersion="10079330"))
        self.assertEqual(mixed["stream"]["reason"], "build_mismatch")

    def test_new_build_reads_no_counter_on_unchecked_match_types(self):
        for match_type, comparison in ((3, "unverified_match_type"), (13, "match_type_13")):
            pairs = [("code", "10079330"), ("matchtype", str(match_type)),
                     *(pair for pair in ticks.PAIRS[1:] if pair[0] != "matchtype")]
            body = self.build(parsed(codeVersion="10079330", matchType={"id": match_type}),
                              recording(header_pairs=pairs))
            board_part = body["scoreboard"]
            self.assertEqual((board_part["status"], board_part["gatedFields"]), ("ok", list(board.NAMES)))
            self.assertEqual([row["fields"] for row in board_part["players"]], [{}, {}])
            self.assertEqual(board_part["unjoinedWrites"], {})
            self.assertEqual((body["feedComparison"]["status"], body["feedComparison"]["reason"]),
                             ("suppressed", comparison))
            counter = body["objective"]["counter"]
            self.assertEqual((counter["status"], counter["reason"], counter["changes"]),
                             ("unavailable", "unverified_match_type", []))
            self.assertEqual(body["clock"]["reason"], "unverified_match_type")
            self.assertPrivate(body)
        # A header and parser that name different match types name neither.
        pairs = [("code", "10079330"), *ticks.PAIRS[1:]]
        mixed = self.build(parsed(codeVersion="10079330", matchType={"id": 3}), recording(header_pairs=pairs))
        self.assertEqual(mixed["scoreboard"]["gatedFields"], list(board.NAMES))
        self.assertEqual(mixed["feedComparison"]["reason"], "match_type_conflict")

    def test_reset_without_a_counter_change_and_unchanged_reemits(self):
        second = dict(ref=SECOND_REF)
        body = self.build(data=recording(tail(ticks.PREP, ticks.ACTION, fourth(0), fourth(2, **second),
                                              ticks.RESET)))
        self.assertEqual(body["objective"]["counter"]["changes"], [])
        self.assertEqual(len(body["objective"]["timerResets"]), 1)

    def test_write_after_the_last_timer_group(self):
        body = self.build(data=recording(tail(ticks.PREP, ticks.ACTION, fourth(1))))
        row, = body["objective"]["counter"]["changes"]
        self.assertIsNone(row["nextGroup"])
        self.assertEqual((row["nextResetSegment"], row["nextResetReason"]), (None, "no_subsequent_group"))
        self.assertEqual(body["objective"]["timerResets"], [])

    def test_interruption_short_window_is_not_a_reset(self):
        body = self.build(data=recording(tail(ticks.PREP, ticks.ACTION, fourth(1),
                                              ticks.run(1800, 44_800, 5))))
        row, = body["objective"]["counter"]["changes"]
        self.assertEqual((row["nextResetSegment"], row["nextResetReason"]), (None, "no_later_reset"))
        self.assertEqual(body["objective"]["timerResets"], [])
        window, = body["objective"]["unclassifiedWindows"]
        self.assertEqual((window["status"], window["reason"]), ("unknown", "too_few_groups"))

    def test_interrupted_action_reports_neither(self):
        """A countdown that only continues: no reset and no counter change."""
        body = self.build(data=recording(tail(ticks.PREP, ticks.ACTION)))
        objective = body["objective"]
        self.assertEqual((objective["counter"]["changes"], objective["timerResets"],
                          objective["unclassifiedWindows"]), ([], [], []))

    def test_disable_control_adds_no_defender_signal(self):
        feed = [{"type": {"name": "DefuserDisableComplete"}, "time": "0:05"}]
        body = self.build(parsed(matchFeedback=feed))
        self.assertEqual([row["side"] for row in body["objective"]["counter"]["changes"]], ["Attack"])
        self.assertEqual(body["objective"]["feedEvents"], [
            {"kind": "DefuserDisableComplete", "clock": "0:05", "actorReported": False,
             "actorSide": None, "actorSideConflicts": False}])

    def test_a_write_inside_a_group_is_timed_and_a_decrease_is_kept(self):
        inside = ticks.group(1700, 139_900, extra=fourth(1))
        body = self.build(data=recording(tail(ticks.PREP, ticks.ACTION[:-1], inside, fourth(0), ticks.RESET)))
        up, down = body["objective"]["counter"]["changes"]
        self.assertEqual((up["write"]["status"], up["write"]["phase"]), ("ok", "action"))
        self.assertEqual(up["write"]["tableS"], 85.0)
        self.assertEqual((down["from"], down["to"]), (1, 0))

    def test_unjoined_writes_stay_unattributed_and_zeros_are_not_listed(self):
        data = recording(tail(ticks.PREP, ticks.ACTION, fourth(0, ref=0x999), fourth(5, ref=0x998), ticks.RESET))
        counter = self.build(data=data)["objective"]["counter"]
        self.assertEqual((counter["changes"], counter["unjoinedTotal"]), ([], 2))
        row, = counter["unjoined"]
        self.assertEqual(row["value"], 5)
        self.assertNotIn("name", row)

    def test_legacy_parser_output_is_not_presented_as_verified(self):
        feed = [{"type": {"name": "DefuserPlantComplete"}, "username": "fixture-1", "time": "0:44"}]
        raw = parsed(matchFeedback=feed, teams=[
            {"role": "Attack", "won": True, "winCondition": "DefusedBomb"},
            {"role": "Defense", "won": True}])
        body = self.build(raw)
        self.assertEqual(body["parser"], {"partialReported": False, "partial": {}, "winnerFlags": 2,
                                          "winConditions": ["DefusedBomb"]})
        event, = body["objective"]["feedEvents"]
        self.assertEqual((event["actorReported"], event["actorSide"], event["actorSideConflicts"]),
                         (True, "Defense", True))
        self.assertNotIn("fixture-1", json.dumps(event))

    def test_a_shared_name_gives_no_actor_side(self):
        players = [{**player, "username": "same"} for player in parsed()["players"]]
        feed = [{"type": {"name": "DefuserPlantComplete"}, "username": "same"}]
        event, = self.build(parsed(players=players, matchFeedback=feed))["objective"]["feedEvents"]
        self.assertEqual((event["actorSide"], event["actorSideConflicts"]), (None, False))

    def test_partial_reasons_pass_through_and_unknown_text_is_dropped(self):
        raw = parsed(partial={"winner": "no_unique_score_gain", "stats": "C:/private/name",
                              "offRosterNames": 2, "extra": "secret"},
                     teams=[{"role": "Attack", "won": False, "winCondition": "secret"}, "broken"])
        body = self.build(raw)
        self.assertEqual(body["parser"]["partial"], {"winner": "no_unique_score_gain",
                                                     "stats": "unrecognized", "offRosterNames": 2})
        self.assertEqual(body["parser"]["winConditions"], ["unrecognized"])
        self.assertNotIn("secret", json.dumps(body))

    def test_partial_roster_names_the_reason(self):
        players = board.roster() + [{"profileID": board.PROFILES[2], "username": "fixture-2", "teamIndex": 1}]
        body = self.build(parsed(players=["broken", *players]))
        self.assertEqual(body["scoreboard"]["status"], "partial")
        missing = body["scoreboard"]["players"][2]
        self.assertEqual((missing["name"], missing["reason"], missing["fields"]),
                         ("fixture-2", "no_identity_block", None))
        self.assertEqual(body["objective"]["counter"]["rejectedPlayers"], 1)

    def test_feed_comparison_and_match_type_suppression(self):
        compared = self.build()["feedComparison"]
        self.assertEqual(compared["status"], "compared")
        self.assertEqual([(row["name"], row["field"], row["scoreboard"], row["feed"])
                          for row in compared["differences"]],
                         [("fixture-0", "kills", 0, 1), ("fixture-1", "deaths", 0, 1)])
        cases = {
            "match_type_13": ([("matchtype", "13")], {"id": 13}),
            "match_type_unknown": ([], None),
            "match_type_conflict": ([("matchtype", "2")], {"id": 7}),
        }
        for reason, (extra, match_type) in cases.items():
            with self.subTest(reason):
                pairs = [pair for pair in ticks.PAIRS if pair[0] != "matchtype"] + extra
                body = self.build(parsed(matchType=match_type), recording(header_pairs=pairs))
                found = body["feedComparison"]
                self.assertEqual((found["status"], found["reason"], found["differences"]),
                                 ("suppressed", reason, []))
                self.assertEqual(body["scoreboard"]["status"], "ok")


@unittest.skipIf(zstandard is None, "zstandard is not installed")
class DamagedInputTests(Fixture):
    def assertUnavailable(self, body, reason):
        self.assertEqual((body["scoreboard"]["status"], body["scoreboard"]["reason"]), ("rejected", reason))
        self.assertEqual(body["clock"]["reason"], reason)
        self.assertEqual(body["feedComparison"]["status"], "unavailable")
        self.assertEqual(body["objective"]["counter"]["status"], "unavailable")
        self.assertEqual(body["objective"]["timerResets"], [])

    def test_other_builds_are_not_read(self):
        with patch.object(dd, "load_bounded") as load:
            body = self.build(parsed(codeVersion="10050080"))
        load.assert_not_called()
        self.assertUnavailable(body, "unsupported_build")

    def test_header_and_parser_builds_must_agree(self):
        pairs = [("code", "10050080"), *ticks.PAIRS[1:]]
        self.assertUnavailable(self.build(data=recording(header_pairs=pairs)), "build_mismatch")

    def test_bounds_give_reasons(self):
        for name, value, reason in (("MAX_FILE_BYTES", 10, "file_too_large"),
                                    ("MAX_CHUNKS", 0, "too_many_chunks"),
                                    ("MAX_STREAM_BYTES", 10, "stream_too_large"),
                                    ("MAX_TAG_HITS", 1, "too_many_records")):
            with self.subTest(reason), patch.object(dd, name, value):
                body = self.build()
                self.assertEqual(body["stream"]["status"], "unavailable")
                self.assertUnavailable(body, reason)
        body = self.build(time_budget=-1)
        self.assertUnavailable(body, "time_budget_exceeded")

    def test_record_tags_are_counted_before_the_frame_walk(self):
        self.path.write_bytes(recording(tail(extract.FRAME_RECORD_TAGS[0] * 3, extract.FRAME_RECORD_TAGS[3] * 3)))
        with patch.object(dd, "MAX_RECORD_TAGS", 5), patch.object(extract, "find_frames") as walk:
            body = dd.build(self.path, parsed())
        walk.assert_not_called()
        self.assertUnavailable(body, "too_many_records")

    def test_the_frame_walk_can_be_stopped(self):
        def frame(tick):
            record = extract.REC_MAGIC + bytes(14)
            return (struct.pack("<IIIH", tick, 14 + len(record), 0, 1)
                    + struct.pack("<III", 0, 0, len(record)) + record)

        chain = b"".join(frame(tick) for tick in range(extract.CHECK_EVERY_FRAMES + 10))
        calls = []
        self.assertEqual(len(extract.find_frames(chain, check=lambda: calls.append(1))),
                         extract.CHECK_EVERY_FRAMES + 10)
        self.assertGreaterEqual(len(calls), 2)

        def stop():
            raise dd.Unavailable("time_budget_exceeded")

        with self.assertRaises(dd.Unavailable):
            extract.find_frames(chain, check=stop)

    def test_missing_file_dependency_and_reader_failure(self):
        with frames_patch():
            body = dd.build(self.folder / "gone.rec", parsed())
        self.assertUnavailable(body, "unreadable")
        with patch.object(extract, "zstandard", None):
            self.assertUnavailable(self.build(data=b"x"), "zstandard_missing")
        with patch.object(dd.scoreboard, "read_scoreboard", side_effect=ValueError("C:/private")):
            body = self.build()
        self.assertEqual(body["scoreboard"]["reason"], "analysis_failed")
        self.assertEqual(body["objective"]["counter"]["status"], "unavailable")
        self.assertEqual(body["clock"]["status"], "ok")  # independent of the parser roster
        self.assertEqual(len(body["objective"]["timerResets"]), 1)
        self.assertNotIn("private", json.dumps(body))

    def test_garbage_and_truncation_never_raise(self):
        good = recording()
        for data in (b"", b"not a replay", good[:60], good[:-40], good + extract.ZSTD_MAGIC + b"\xff" * 32):
            with self.subTest(length=len(data)):
                body = self.build(data=data)
                json.dumps(body)
        self.assertEqual(body["stream"], {"status": "partial", "reason": "chunks_skipped",
                                          "skippedChunks": 1})

    def test_malformed_parser_json_never_raises(self):
        body = self.build({"codeVersion": "10050079", "players": [1, {"username": 4}],
                           "teams": [None], "matchFeedback": [None, {"type": "x"}], "partial": [],
                           "matchType": "Ranked"})
        self.assertEqual(body["parser"]["partialReported"], False)
        self.assertEqual(body["scoreboard"]["status"], "rejected")

    def test_bounded_loader_matches_the_native_loader(self):
        compress = zstandard.ZstdCompressor().compress
        first, second = compress(b"a" * 300_000), compress(bytes(range(256)) * 50)
        unsized = zstandard.ZstdCompressor(write_content_size=False).compress(b"unsized" * 100)
        corrupt = first[:4] + bytes([first[4] ^ 0x1B]) + first[5:]
        data = (b"head" + first + b"between" + second + unsized + second[:-6]
                + corrupt + extract.ZSTD_MAGIC + b"junk" + first)
        self.path.write_bytes(data)
        stream, skipped = dd.load_bounded(self.path, float("inf"))
        self.assertEqual(stream, extract.load_stream(self.path))
        self.assertGreaterEqual(skipped, 1)


@unittest.skipIf(zstandard is None, "zstandard is not installed")
class ApiTests(ServerTestBase):
    def setUp(self):
        super().setUp()
        payload = {**round_payload(1, site="1F"), **parsed()}
        directory = self._write_match("Match-D", {"R01": payload})
        self.replay = directory / "R01.rec"
        self.replay.write_bytes(recording())
        self.match_id = self._matches()["Match-D"]["id"]
        self.route = f"/api/matches/{self.match_id}/diagnostics"
        frames = frames_patch()
        frames.start()
        self.addCleanup(frames.stop)

    def decode(self):
        status, _, body = self._json("POST", f"/api/matches/{self.match_id}/decode", {})
        self.assertEqual(status, 200)
        return body

    def ask(self, body, **headers):
        headers.setdefault("X-SRL-Token", self.srv.app_token)
        status, _, payload = self._json("POST", self.route, body, headers=headers)
        return status, payload

    def request(self, decoded):
        return {"file": "R01.rec", "revision": decoded["rounds"][0]["fileRevision"]}

    def test_on_request_only_cached_and_parser_free(self):
        with patch.object(dd, "build", side_effect=AssertionError("diagnostics ran")) as build:
            decoded = self.decode()
            self.assertEqual(self._json("GET", f"/api/matches/{self.match_id}/review?player=fixture-0")[0], 200)
            self.assertEqual(self._json("GET", "/api/live-review")[0], 200)
            library = self.srv.library
            library.parse_match(library._find(library.matches(), self.match_id))  # the Aim import's read
        build.assert_not_called()
        self.assertNotIn("profileId", json.dumps(decoded))
        self.assertNotIn(board.PROFILES[0], json.dumps(decoded))

        calls = self._call_count()
        status, first = self.ask(self.request(decoded))
        self.assertEqual(status, 200)
        self.assertEqual((first["cached"], first["round"], first["fileRevision"]),
                         (False, 4, decoded["rounds"][0]["fileRevision"]))
        self.assertEqual(len(first["objective"]["counter"]["changes"]), 1)
        with patch.object(dd, "build", side_effect=AssertionError("not cached")):
            status, second = self.ask(self.request(decoded))
        self.assertEqual((status, second["cached"]), (200, True))
        self.assertEqual(self._call_count(), calls)
        text = json.dumps(first)
        for private in (board.PROFILES[0], MATCH_ID, self.temp.name, "R01.rec"):
            self.assertNotIn(private, text)

    def test_token_and_method_guards(self):
        status, _, payload = self._json("POST", self.route, {})
        self.assertEqual((status, payload["code"]), (403, "token_required"))
        status, payload = self.ask({}, Origin="http://localhost:1")
        self.assertEqual((status, payload["code"]), (403, "origin_rejected"))
        self.assertEqual(self._json("GET", self.route)[0], 405)

    def test_requires_the_decoded_revision(self):
        self.assertEqual(self.ask({"file": "R01.rec", "revision": "x"})[0], 409)
        decoded = self.decode()
        self.assertEqual(self.ask({})[0], 400)
        self.assertEqual(self.ask({"file": "../R01.rec", "revision": "x"})[0], 404)
        self.assertEqual(self.ask({"file": "R01.rec", "revision": "x"})[0], 409)
        self.replay.write_bytes(recording() + b"changed")
        self.assertEqual(self.ask(self.request(decoded))[0], 409)

    def test_change_during_a_run_is_refused_and_not_cached(self):
        decoded = self.decode()
        real = dd.build

        def swap(path, raw):
            result = real(path, raw)
            self.replay.write_bytes(recording() + b"changed")
            return result

        with patch.object(dd, "build", side_effect=swap):
            self.assertEqual(self.ask(self.request(decoded))[0], 409)
        self.assertEqual(len(self.srv.library._diagnostics), 0)

    def test_transient_reasons_are_not_cached(self):
        decoded = self.decode()
        with patch.object(dd, "load_bounded", side_effect=MemoryError):
            self.assertEqual(self.ask(self.request(decoded))[1]["stream"]["reason"], "out_of_memory")
        self.assertEqual(self.ask(self.request(decoded))[1]["stream"]["status"], "ok")

    def test_one_run_at_a_time(self):
        decoded = self.decode()
        slot = self.srv.library._diagnostics_slot
        self.assertTrue(slot.acquire(blocking=False))
        try:
            status, payload = self.ask(self.request(decoded))
        finally:
            slot.release()
        self.assertEqual((status, payload["code"]), (429, "diagnostics_busy"))
        self.assertEqual(self.ask(self.request(decoded))[0], 200)

    def test_disabled_server_reads_nothing(self):
        decoded = self.decode()
        self.assertTrue(self._json("GET", "/api/app/status")[2]["diagnosticsEnabled"])
        self.srv.library.diagnostics_enabled = False
        self.assertFalse(self._json("GET", "/api/app/status")[2]["diagnosticsEnabled"])
        with patch.object(dd, "build") as build, patch.object(server.ReplayLibrary, "_scan") as scan:
            status, payload = self.ask(self.request(decoded))
        self.assertEqual((status, payload["code"]), (409, "diagnostics_disabled"))
        build.assert_not_called()
        scan.assert_not_called()


if __name__ == "__main__":
    unittest.main()
