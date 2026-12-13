"""Live Review exercises saved rounds through the HTTP service and parser."""

import json
import os
import re
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import server
from test_server import ServerTestBase, round_payload


class LiveReviewTest(ServerTestBase):
    def setUp(self):
        super().setUp()
        # The HTTP tests below use the stand-in JSON parser. The archive test
        # exercises the real container verifier and r6-dissect together.
        check_container = mock.patch.object(server, "_live_container_complete", return_value=True)
        check_container.start()
        self.addCleanup(check_container.stop)

    def _stamp(self, path, *, age=60):
        value = time.time_ns() - age * 10**9
        os.utime(path, ns=(value, value))

    def _check(self):
        status, headers, result = self._json("GET", "/api/live-review")
        self.assertEqual(status, 200)
        self.assertEqual(headers["cache-control"], "no-store")
        return result

    def test_uses_header_round_number_and_preserves_match_review_snapshot(self):
        # The newest file belongs to an older match. The newer match's file
        # names and mtimes both misleadingly put round 1 ahead of round 7.
        old = self._write_match("Match-2026-12-01_19-30-00-99", {
            "R09": round_payload(9, site="Older match", score=(1, 0)),
        })
        recent = self._write_match("Match-2026-12-01_20-30-00-10", {
            "R01": {**round_payload(7, site="2F Armory", score=(0, 1)), "matchID": "actual-match"},
            "R99": round_payload(1, site="Earlier round"),
        })
        for path, age in [(old / "R09.rec", 30), (recent / "R01.rec", 90), (recent / "R99.rec", 60)]:
            self._stamp(path, age=age)
        self.match_a.rename(self.temp / self.match_a.name)
        self.match_b.rename(self.temp / self.match_b.name)
        match_id = self._matches()[recent.name]["id"]
        decode = f"/api/matches/{match_id}/decode"
        status, _, _ = self._json("POST", decode, {"files": ["R99.rec"]})
        self.assertEqual(status, 200)

        result = self._check()
        self.assertEqual(result["state"], "ready")
        reviewed = result["round"]
        self.assertEqual((reviewed["matchId"], reviewed["file"], reviewed["number"], reviewed["key"]),
                         (match_id, "R01.rec", 7, "actual-match:7"))
        self.assertEqual(reviewed["winningTeam"], 1)
        self.assertEqual(reviewed["recordingPlayer"], "Alice")
        self.assertEqual(reviewed["moments"][0]["tags"], ["First pick"])
        self.assertEqual(reviewed["moments"][0]["t"], 135.0)
        self.assertRegex(reviewed["fileRevision"], r"^[0-9a-f]{64}$")
        self.assertEqual(reviewed["players"][0]["kills"], 1)

        calls = self._call_count()
        self.assertEqual(self._check(), result)
        self.assertEqual(self._call_count(), calls)
        status, _, review = self._json("GET", f"/api/matches/{match_id}/review?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual([entry["round"] for entry in review["rounds"]], [1])

        next_match = self._write_match("Match-2026-12-01_21-30-00-10", {
            "R01": {**round_payload(1, site="Next match"), "matchID": "next-match"},
        })
        self.assertEqual(self._check(), {"state": "settling", "round": reviewed})
        self._stamp(next_match / "R01.rec")
        self.assertEqual(self._check()["round"]["key"], "next-match:1")

    def test_live_summary_includes_every_elimination(self):
        self.srv, self.port = self._serve(self.match_a, None)
        payload = round_payload(1, site="Deaths", score=(1, 0))
        payload["players"] += [
            {"username": "Eve", "teamIndex": 0, "operator": {"name": "Eve"}, "profileID": "pE", "id": 5},
            {"username": "Fay", "teamIndex": 1, "operator": {"name": "Fay"}, "profileID": "pF", "id": 6},
        ]
        # The second kill is 3v2 -> 3v1: no tag, so it is a death without a
        # turning point. The summary must still list it in `deaths`.
        payload["matchFeedback"] = [
            {"type": {"name": "Kill", "id": 0}, "username": "Alice", "target": "Cara",
             "time": "2:00", "timeInSeconds": 120, "headshot": True},
            {"type": {"name": "Kill", "id": 0}, "username": "Bob", "target": "Dan",
             "time": "1:30", "timeInSeconds": 90, "headshot": False},
        ]
        (self.match_a / "R02.json").write_text(json.dumps(payload))
        self._stamp(self.match_a / "R01.rec", age=120)
        self._stamp(self.match_a / "R02.rec", age=30)
        reviewed = self._check()["round"]
        self.assertEqual((reviewed["number"], reviewed["site"]), (1, "Deaths"))
        self.assertEqual([death["victim"] for death in reviewed["deaths"]], ["Cara", "Dan"])
        first = reviewed["deaths"][0]
        self.assertEqual((first["killer"], first["killerOperator"], first["killerTeam"]), ("Alice", "Ash", 0))
        self.assertEqual((first["victimOperator"], first["victimTeam"]), ("Valkyrie", 1))
        self.assertEqual(first["headshot"], True)
        self.assertEqual(first["t"], 105.0)
        self.assertEqual(reviewed["deaths"][1]["headshot"], False)
        # Moments keep their tag filter; deaths do not. Index 1 is a real
        # elimination with no tagged turning point.
        self.assertEqual([moment["index"] for moment in reviewed["moments"]], [0])
        self.assertEqual([death["index"] for death in reviewed["deaths"]], [0, 1])
        self.assertNotIn(1, [moment["index"] for moment in reviewed["moments"]])

    def _ammo_payload(self, site="Deadline", number=2):
        payload = round_payload(number, site=site, score=(0, 1))
        payload["codeVersion"] = server.weapon_ammo.BUILD
        (self.match_a / f"R{number:02d}.json").write_text(json.dumps(payload))
        (self.match_a / f"R{number:02d}.rec").write_bytes(b"R6REC safe")
        if (self.match_a / "R01.rec").exists():
            self._stamp(self.match_a / "R01.rec", age=120)
        for path in self.match_a.glob("*.rec"):
            if path.name != "R01.rec":
                self._stamp(path, age=30)

    def test_ammo_deadline_publishes_the_feed_with_pending_ammo(self):
        self.srv, self.port = self._serve(self.match_a, None)
        self._ammo_payload()
        with mock.patch.object(server.extract, "load_stream", return_value=b"stream"), \
             mock.patch.object(server.player_health, "live_moments",
                               return_value=({}, [])), \
             mock.patch.object(server.weapon_ammo, "summaries_for_deaths",
                               side_effect=server.weapon_ammo.DeadlineReached):
            result = self._check()
        self.assertEqual(result["state"], "ready")
        self.assertEqual(result["round"]["file"], "R02.rec")
        self.assertEqual(result["round"]["ammoState"], "pending")

    def test_deadline_after_health_still_publishes_a_pending_feed(self):
        self.srv, self.port = self._serve(self.match_a, None)
        for suffix in (".rec", ".json"):
            (self.match_a / f"R01{suffix}").unlink(missing_ok=True)
        self._ammo_payload()
        clock = mock.Mock(return_value=1000.0)

        def health(*_args, **_kwargs):
            clock.return_value = 1006.0  # past the 5 s budget
            return {}, []

        with mock.patch.object(server.time, "monotonic", clock), \
             mock.patch.object(server.extract, "load_stream", return_value=b"stream"), \
             mock.patch.object(server.player_health, "live_moments", side_effect=health), \
             mock.patch.object(server.weapon_ammo, "summaries_for_deaths") as ammo:
            result = self._check()
        self.assertEqual((result["state"], result["round"]["file"]), ("ready", "R02.rec"))
        self.assertEqual(result["round"]["ammoState"], "pending")
        ammo.assert_not_called()

    def test_repeated_ammo_timeouts_keep_publishing_the_feed(self):
        self.srv, self.port = self._serve(self.match_a, None)
        self._ammo_payload()
        with mock.patch.object(server, "LIVE_RETRY_SECONDS", 0), \
             mock.patch.object(server.extract, "load_stream", return_value=b"stream"), \
             mock.patch.object(server.player_health, "live_moments",
                               return_value=({}, [])), \
             mock.patch.object(server.weapon_ammo, "summaries_for_deaths",
                               side_effect=server.weapon_ammo.DeadlineReached) as ammo:
            first = self._check()
            second = self._check()
        self.assertEqual((first["state"], first["round"]["file"]), ("ready", "R02.rec"))
        self.assertEqual((second["state"], second["round"]["file"]), ("ready", "R02.rec"))
        self.assertEqual(second["round"]["ammoState"], "pending")
        self.assertGreaterEqual(ammo.call_count, 2)

    def test_stream_error_is_pending_and_retried(self):
        self.srv, self.port = self._serve(self.match_a, None)
        self._ammo_payload()
        with mock.patch.object(server, "LIVE_RETRY_SECONDS", 0), \
             mock.patch.object(server.extract, "load_stream",
                               side_effect=OSError("file is busy")), \
             mock.patch.object(server.weapon_ammo, "summaries_for_deaths") as ammo:
            result = self._check()
        self.assertEqual((result["state"], result["round"]["file"]), ("ready", "R02.rec"))
        self.assertEqual(result["round"]["ammoState"], "pending")
        self.assertEqual(result["round"]["ammoReason"],
                         "the replay stream could not be read")
        ammo.assert_not_called()

    def test_empty_decode_is_a_final_unavailable_state(self):
        self.srv, self.port = self._serve(self.match_a, None)
        self._ammo_payload()
        with mock.patch.object(server.extract, "load_stream", return_value=b"stream"), \
             mock.patch.object(server.player_health, "live_moments",
                               return_value=({}, [])), \
             mock.patch.object(server.weapon_ammo, "summaries_for_deaths",
                               return_value={}):
            result = self._check()
        self.assertEqual(result["state"], "ready")
        self.assertEqual(result["round"]["ammoState"], "unavailable")

    def test_settling_incomplete_and_locked_rounds_are_retried(self):
        self.srv, self.port = self._serve(self.match_a, None)
        for file in self.match_a.glob("*.rec"):
            self._stamp(file)
        last = self._check()["round"]
        self.assertEqual(last["number"], 2)
        new = self.match_a / "R17.rec"
        new.write_bytes(b"save in progress")
        new.with_suffix(".json").write_text(json.dumps(round_payload(3, site="1F Next", score=(0, 0))))
        calls = self._call_count()
        self.assertEqual(self._check(), {"state": "settling", "round": last})
        self.assertEqual(self._call_count(), calls, "a fresh write should not be parsed")

        self._stamp(new, age=120)  # older mtime than R02, but potentially a newer round
        with mock.patch.object(server, "LIVE_RETRY_SECONDS", 0):
            self.assertEqual(self._check(), {"state": "retrying", "round": last})
            new.with_suffix(".json").write_text(json.dumps(round_payload(3, site="1F Next")))
            parse = self.srv.library._parse

            def locked_once(file, **kwargs):
                if file.name == new.name:
                    raise PermissionError("game still has the file open")
                return parse(file, **kwargs)

            with mock.patch.object(self.srv.library, "_parse", side_effect=locked_once):
                self.assertEqual(self._check(), {"state": "retrying", "round": last})
            self.assertEqual(self._check()["round"]["number"], 3)

    def test_changed_file_is_not_published_and_another_tab_does_not_decode(self):
        self.srv, self.port = self._serve(self.match_a, None)
        for file in self.match_a.glob("*.rec"):
            self._stamp(file)
        last = self._check()["round"]
        file = self.match_a / "R02.rec"
        file.write_bytes(b"replacement")
        self._stamp(file)
        entered = threading.Event()
        release = threading.Event()
        parse = self.srv.library._parse
        responses = []

        def changing(item, **kwargs):
            raw = parse(item, **kwargs)
            entered.set()
            if not release.wait(5):
                raise AssertionError("test did not release the parser")
            file.write_bytes(b"file changed during decode")
            self._stamp(file)
            return raw

        with mock.patch.object(self.srv.library, "_parse", side_effect=changing) as parser:
            worker = threading.Thread(target=lambda: responses.append(self._check()))
            worker.start()
            try:
                self.assertTrue(entered.wait(5))
                self.assertEqual(self._check(), {"state": "checking", "round": last})
                self.assertEqual(parser.call_count, 1)
            finally:
                release.set()
                worker.join(5)

        self.assertEqual(len(responses), 1)
        self.assertEqual((responses[0]["state"], responses[0]["round"]), ("settling", last))
        self.assertEqual(responses[0]["source"]["state"], "changed")
        self.assertEqual(self._check()["state"], "ready")

    def test_empty_inventory_and_missing_replay_root(self):
        empty = self.temp / "empty"
        empty.mkdir()
        self.srv, self.port = self._serve(empty, None)
        self.assertEqual(self._check(), {"state": "waiting", "round": None})
        empty.rmdir()
        status, _, result = self._json("GET", "/api/live-review")
        self.assertEqual(status, 503)
        self.assertIn("unavailable", result["error"])

    def test_removed_newer_match_does_not_restore_old_review(self):
        self.match_a.rename(self.temp / self.match_a.name)
        self.match_b.rename(self.temp / self.match_b.name)
        old = self._write_match("Match-2026-12-01_19-30-00-99", {
            "R09": round_payload(9, site="Older match"),
        })
        recent = self._write_match("Match-2026-12-01_20-30-00-10", {
            "R04": round_payload(4, site="Recent match"),
            "R03": round_payload(3, site="Previous round"),
        })
        for path in [*old.glob("*.rec"), *recent.glob("*.rec")]:
            self._stamp(path)
        previous = self._check()["round"]
        self.assertEqual((previous["matchName"], previous["number"]), (recent.name, 4))

        (recent / "R04.rec").unlink()
        removed = self._check()
        self.assertEqual((removed["state"], removed["round"]), ("ready", previous))
        self.assertEqual(removed["source"]["state"], "removed")
        self.assertIn("removed", removed["source"]["detail"])
        recent.rename(self.temp / recent.name)
        removed_match = self._check()
        self.assertEqual((removed_match["state"], removed_match["round"]), ("ready", previous))
        self.assertEqual(removed_match["source"]["state"], "removed")
        self.assertIn("match folder", removed_match["source"]["detail"])

        (self.temp / recent.name).rename(self.root / recent.name)
        recent = self.root / recent.name
        changed_file = recent / "R04.rec"
        changed_file.write_bytes(b"R6REC R04")
        self._stamp(changed_file, age=120)
        self.assertEqual(self._check()["round"]["number"], 4)
        changed_file.write_bytes(changed_file.read_bytes() + b"appended")
        self._stamp(changed_file, age=120)
        with mock.patch.object(self.srv.library, "_parse",
                               side_effect=server.ApiError(502, "unreadable while checking")):
            changed = self._check()
        self.assertEqual(changed["state"], "retrying")
        self.assertEqual((changed["round"]["matchId"], changed["round"]["file"], changed["round"]["number"]),
                         (previous["matchId"], previous["file"], previous["number"]))
        self.assertEqual(changed["source"]["state"], "changed")
        self.assertIn("changed", changed["source"]["detail"])

        newer = self._write_match("Match-2026-12-01_21-30-00-10", {
            "R01": round_payload(1, site="Newer match"),
        })
        settling = self._check()
        self.assertEqual((settling["state"], settling["round"]["number"]), ("settling", 4))
        self._stamp(newer / "R01.rec", age=120)
        self.assertEqual(self._check()["round"]["matchName"], newer.name)

    def test_unreadable_published_round_stays_visible_when_earlier_round_is_touched(self):
        self.srv, self.port = self._serve(self.match_a, None)
        earlier = self.match_a / "R01.rec"
        latest = self.match_a / "R02.rec"
        self._stamp(earlier)
        self._stamp(latest)
        previous = self._check()["round"]
        self.assertEqual(previous["number"], 2)

        latest.with_suffix(".json").unlink()
        self._stamp(latest, age=120)
        self._stamp(earlier, age=30)
        result = self._check()
        self.assertEqual((result["state"], result["round"]), ("retrying", previous))
        self.assertEqual(result["source"]["state"], "changed")

    def test_retry_does_not_starve_untried_files_and_uses_remaining_budget(self):
        self.srv, self.port = self._serve(self.match_a, None)
        self._stamp(self.match_a / "R01.rec", age=120)
        self._stamp(self.match_a / "R02.rec")
        library = self.srv.library
        clock = mock.Mock(return_value=100.0)
        parse = library._parse
        timeouts = []

        def verify_container(*_):
            clock.return_value += 1.25
            return True

        def parse_with_clock(item, *, timeout):
            timeouts.append((item.name, timeout))
            if item.name == "R02.rec":
                clock.return_value += timeout
                raise server.ApiError(504, "parser timed out")
            return parse(item, timeout=timeout)

        with (mock.patch.object(server, "LIVE_RETRY_SECONDS", 0),
              mock.patch.object(server, "_live_container_complete", side_effect=verify_container),
              mock.patch.object(server.time, "monotonic", clock),
              mock.patch.object(library, "_parse", side_effect=parse_with_clock)):
            self.assertEqual(self._check(), {"state": "retrying", "round": None})
            self.assertEqual(timeouts, [("R02.rec", 3.75)])
            result = self._check()
            self.assertEqual((result["state"], result["round"]["number"]), ("retrying", 1))
            self.assertEqual(timeouts, [("R02.rec", 3.75), ("R01.rec", 3.75), ("R02.rec", 2.5)])


class LiveReviewArchiveTest(unittest.TestCase):
    def test_complete_frame_prefix_is_readable_but_not_publishable(self):
        root = server._default_root()
        folder = "Match-2026-12-05_23-11-40-48640"
        parser = Path(__file__).with_name("r6d.exe")
        if root is None or not parser.is_file():
            self.skipTest("requires the local Siege replay archive and r6-dissect")
        source = root / folder
        prior_file = source / f"{folder}-R03.rec"
        final_file = source / f"{folder}-R04.rec"
        if not prior_file.is_file() or not final_file.is_file():
            self.skipTest("requires the archived Lair rounds 3 and 4")

        full = final_file.read_bytes()
        # Document the real failure: stop exactly at the final zstd chunk's
        # descriptor. All bytes in the header and earlier frames still parse.
        tags = list(re.finditer(rb"200VRPMC.{8}\x28\xb5\x2f\xfd", full, re.DOTALL))
        self.assertGreater(len(tags), 2)
        prefix_end = tags[-1].start()

        with tempfile.TemporaryDirectory() as temp:
            temp_root = Path(temp)
            match = temp_root / folder
            match.mkdir()
            prior = match / prior_file.name
            prior.write_bytes(prior_file.read_bytes())
            stamp = time.time() - 60
            os.utime(prior, (stamp, stamp))
            library = server.ReplayLibrary(temp_root, parser=parser)
            previous = library.live_review()["round"]
            self.assertEqual((previous["map"], previous["number"]), ("Lair", 3))

            candidate = match / final_file.name
            candidate.write_bytes(full[:prefix_end])
            os.utime(candidate, (stamp - 60, stamp - 60))
            raw = library._parse(server.ReplayFile(candidate.name, candidate, *server._file_stamp(candidate)))
            self.assertEqual(raw["roundNumber"], 3)
            self.assertEqual(sorted(team["score"] - team["startingScore"] for team in raw["teams"]), [0, 1])
            with mock.patch.object(library, "_parse", wraps=library._parse) as parse:
                self.assertEqual(library.live_review(), {"state": "retrying", "round": previous})
                parse.assert_not_called()

            with candidate.open("ab") as replay:
                replay.write(full[prefix_end:])
            os.utime(candidate, (stamp - 60, stamp - 60))
            result = library.live_review()
            self.assertEqual((result["state"], result["round"]["number"], result["round"]["winningTeam"]),
                             ("ready", 4, 1))

class LiveEventEvidenceJoinTest(unittest.TestCase):
    def _round(self):
        return {
            "health": {"A": {"scale": 100, "samples": [[90.0, 50, 100000, False]]}},
            "stance": {
                "A": {"timed": [[90.0, 1]], "clockValidated": True},
                "B": {"timed": [[95.0, 2]], "clockValidated": True},
            },
            "events": [
                {"type": "kill", "feedIndex": 1, "t": 100.0, "timestampSource": "packet", "packetBracketed": True,
                 "killer": "A", "victim": "B"},
                {"feedIndex": 2, "t": 50.0, "timestampSource": "feed", "packetBracketed": False,
                 "killer": "B", "victim": "A"},
            ],
        }

    def test_joins_stance_at_the_bracketed_packet_time_not_the_estimated_moment(self):
        moments = [{"index": 1, "t": 101.0}, {"index": 2, "t": 50.0}]
        joined, health, supported = server.join_live_event_evidence(self._round(), moments)
        self.assertTrue(supported)
        self.assertIsNotNone(health)
        first = next(m for m in joined if m["index"] == 1)
        self.assertEqual(first["t"], 100.0)
        self.assertEqual(first["stanceT"], 100.0)
        self.assertEqual(first["stance"], {"A": 1})
        self.assertEqual(first["stanceObservedT"], {"A": 90.0})
        second = next(m for m in joined if m["index"] == 2)
        self.assertEqual(second, {"index": 2, "t": 50.0})

    def test_stance_is_joined_independently_of_health(self):
        native = self._round()
        native.pop("health")
        joined, health, supported = server.join_live_event_evidence(native, [{"index": 1, "t": 101.0}])
        self.assertIsNone(health)
        self.assertTrue(supported)
        self.assertEqual(joined[0]["t"], 101.0)  # no health join moved the moment
        self.assertEqual(joined[0]["stance"], {"A": 1})

    def test_packet_death_stops_stance_even_if_that_kill_is_not_visible(self):
        native = self._round()
        native["events"].append({"type": "kill", "feedIndex": 3, "t": 105.0, "timestampSource": "packet",
                                 "packetBracketed": True, "killer": "B", "victim": "A"})
        joined, _, _ = server.join_live_event_evidence(native, [{"index": 3}])
        self.assertEqual(joined[0]["stance"], {})

    def test_clock_validated_false_is_rejected_and_unknown_stays_visible(self):
        native = self._round()
        native["stance"] = {"A": {"timed": [[90.0, 1]], "clockValidated": False}}
        joined, _, supported = server.join_live_event_evidence(native, [{"index": 1, "t": 101.0}])
        self.assertTrue(supported)
        self.assertEqual(joined[0]["stance"], {})
        native_no_decode = {"events": self._round()["events"]}
        joined, health, supported = server.join_live_event_evidence(native_no_decode, [{"index": 1, "t": 101.0}])
        self.assertIsNone(joined)
        self.assertFalse(supported)
