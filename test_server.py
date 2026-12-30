"""Tests for the Siege Replay Lab local service.

Run with ``python -m unittest -v test_server``.  Tests use a temporary replay
root and a tiny stand-in parser, so they never touch a real match or r6d.exe.
"""

import json
import os
import struct
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))

import server
from research.native import extract, match_metadata, pose_probe, tick_clock
import test_match_metadata as native

FAKE_PARSER = '''
import json
import os
import pathlib
import sys
import time

record = pathlib.Path(sys.argv[-1])
log = pathlib.Path(__file__).with_name("calls.log")
# Parsers can run side by side, and Windows appends are not atomic.
lock = log.with_name("calls.lock")
while True:
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        break
    except OSError:
        time.sleep(0.005)
with log.open("a", encoding="utf-8") as handle:
    handle.write(record.name + "\\n")
os.close(fd)
os.remove(lock)
sys.stdout.write(record.with_suffix(".json").read_text(encoding="utf-8"))
'''


def round_payload(number, *, site, score=(1, 0), recording_profile="pA"):
    players = [
        {"username": "Alice", "teamIndex": 0, "operator": {"name": "Ash"},
         "profileID": "pA", "id": 1},
        {"username": "Bob", "teamIndex": 0, "operator": {"name": "Thermite"},
         "profileID": "pB", "id": 2},
        {"username": "Cara", "teamIndex": 1, "operator": {"name": "Valkyrie"},
         "profileID": "pC", "id": 3},
        {"username": "Dan", "teamIndex": 1, "operator": {"name": "Mute"},
         "profileID": "pD", "id": 4},
    ]
    teams = [
        {"name": "Alpha", "role": "Attack", "score": score[0], "startingScore": 0},
        {"name": "Bravo", "role": "Defense", "score": score[1], "startingScore": 0},
    ]
    if number == 1:
        feedback = [
            {"type": {"name": "Kill", "id": 0}, "username": "Alice", "target": "Cara",
             "time": "2:00", "timeInSeconds": 120, "headshot": True},
            {"type": {"name": "Kill", "id": 0}, "username": "Dan", "target": "Alice",
             "time": "1:00", "timeInSeconds": 60, "headshot": False},
            {"type": {"name": "Kill", "id": 0}, "username": "Bob", "target": "Dan",
             "time": "0:50", "timeInSeconds": 50, "headshot": False},
        ]
    else:
        feedback = [
            {"type": {"name": "Kill", "id": 0}, "username": "Alice", "target": "Cara",
             "time": "1:30", "timeInSeconds": 90, "headshot": True},
        ]
    return {
        "roundNumber": number - 1,
        "overtimeRoundNumber": 0,
        "site": site,
        "map": {"name": "Test Map", "id": 1},
        "gameVersion": "test-build",
        "recordingProfileID": recording_profile,
        "recordingPlayerID": None,
        "teams": teams,
        "players": players,
        "matchFeedback": feedback,
    }


class ParseManyTest(unittest.TestCase):
    """Several parsers may run at once; order and errors stay as before."""

    ITEMS = ["R01", "R02", "R03"]

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.library = server.ReplayLibrary(Path(temp.name), cache_dir=Path(temp.name) / "cache")

    def parse_many(self, parse, items=None, threads=3):
        with mock.patch.object(server, "PARSER_THREADS", threads):
            return self.library._parse_many(items or self.ITEMS, parse)

    def test_closing_cancels_the_files_not_yet_started(self):
        started, release, outcome = [], threading.Event(), []

        def parse(item):
            started.append(item)
            release.wait(10)
            return {}

        def run():
            try:
                outcome.append(self.parse_many(parse, threads=2))
            except server.ApiError as exc:
                outcome.append(exc.status)

        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        deadline = time.monotonic() + 10
        while len(started) < 2 and time.monotonic() < deadline:
            time.sleep(0.01)
        self.library.close_parsers()
        release.set()
        thread.join(timeout=10)
        self.assertEqual(sorted(started), ["R01", "R02"])
        self.assertEqual(outcome, [503])
        with self.assertRaises(server.ApiError):
            self.parse_many(parse, threads=2)
        self.assertEqual(len(started), 2)

    def test_results_keep_file_order_whatever_finishes_first(self):
        def parse(item):
            time.sleep(0.05 if item == "R01" else 0)
            return {"roundNumber": item}

        self.assertEqual([row["roundNumber"] for row in self.parse_many(parse)], self.ITEMS)

    def test_the_earliest_failing_file_decides_the_error(self):
        def parse(item):
            if item == "R03":
                raise server.ApiError(502, "parser failed on R03")
            if item == "R02":
                time.sleep(0.05)
                raise server.ApiError(502, "parser failed on R02")
            return {}

        with self.assertRaises(server.ApiError) as caught:
            self.parse_many(parse)
        self.assertEqual(caught.exception.message, "parser failed on R02")

    def test_one_thread_or_one_file_parses_in_the_calling_thread(self):
        seen = []

        def parse(item):
            seen.append(threading.current_thread())
            return {}

        self.parse_many(parse, threads=1)
        self.parse_many(parse, items=self.ITEMS[:1])
        self.assertEqual(set(seen), {threading.current_thread()})

    def test_an_error_returns_without_waiting_for_later_running_parsers(self):
        release = threading.Event()
        self.addCleanup(release.set)

        def parse(item):
            if item == "R02":
                raise server.ApiError(502, "parser failed on R02")
            if item == "R03":
                release.wait(5)
            return {}

        started = time.perf_counter()
        with self.assertRaises(server.ApiError):
            self.parse_many(parse)
        self.assertLess(time.perf_counter() - started, 2)


class ServerTestBase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        self.root = self.temp / "root"
        self.root.mkdir()
        self.parser = self.temp / "fake_parser.py"
        self.parser.write_text(FAKE_PARSER, encoding="utf-8")
        self.calls = self.temp / "calls.log"
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

        self.match_a = self._write_match(
            "Match-A",
            {
                "R01": round_payload(1, site="1F Test"),
                "R02": round_payload(2, site="2F Test", score=(0, 1)),
            },
        )
        self.match_b = self._write_match(
            "Match-B", {"R01": round_payload(1, site="B Site")}
        )
        self.srv, self.port = self._serve(self.root, None)

    # -- fixtures ---------------------------------------------------------

    def _write_match(self, name, rounds):
        directory = self.root / name
        directory.mkdir()
        for stem, payload in rounds.items():
            record = directory / f"{stem}.rec"
            record.write_bytes(("R6REC " + stem).encode("ascii"))
            record.with_suffix(".json").write_text(json.dumps(payload), encoding="utf-8")
        return directory

    def _serve(self, root, ui_dir):
        library = server.ReplayLibrary(
            root, parser=self.parser, cache_dir=self.temp / "cache"
        )
        instance = server.create_server("127.0.0.1", 0, library, ui_dir)
        instance.quiet = True
        thread = threading.Thread(target=instance.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self._close, instance, thread)
        return instance, instance.server_address[1]

    @staticmethod
    def _close(instance, thread):
        instance.shutdown()
        instance.server_close()
        thread.join(timeout=5)

    # -- helpers ----------------------------------------------------------

    def _request(self, method, path, body=None, headers=None):
        data = None
        extra = dict(headers or {})
        if body is not None:
            if isinstance(body, (bytes, bytearray)):
                data = bytes(body)
            else:
                data = json.dumps(body).encode("utf-8")
                extra.setdefault("Content-Type", "application/json")
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=data, method=method, headers=extra
        )
        try:
            with self.opener.open(request, timeout=20) as response:
                return (
                    response.status,
                    {key.lower(): value for key, value in response.headers.items()},
                    response.read(),
                )
        except urllib.error.HTTPError as exc:
            return (
                exc.code,
                {key.lower(): value for key, value in exc.headers.items()},
                exc.read(),
            )

    def _json(self, method, path, body=None, headers=None):
        status, response_headers, raw = self._request(method, path, body, headers)
        return status, response_headers, json.loads(raw) if raw else None

    def _call_count(self):
        if not self.calls.exists():
            return 0
        return len(self.calls.read_text(encoding="utf-8").splitlines())

    def _matches(self):
        status, _, payload = self._json("GET", "/api/matches")
        self.assertEqual(status, 200)
        return {match["name"]: match for match in payload["matches"]}




class ParallelParseWiringTest(ServerTestBase):
    """Whole-match paths share one parser limit; an automatic import stays single."""

    def library(self):
        return self.srv.library

    def watch(self, library):
        calls = []
        real = library._parse

        def parse(item, **kwargs):
            calls.append((item.name, threading.current_thread()))
            return real(item, **kwargs)

        patcher = mock.patch.object(library, "_parse", parse)
        patcher.start()
        self.addCleanup(patcher.stop)
        return calls

    def test_decode_parses_each_file_once_and_keeps_round_order(self):
        library = self.library()
        calls = self.watch(library)
        match = next(match for match in library.matches() if match.name == "Match-A")
        with mock.patch.object(server, "PARSER_THREADS", 4):
            library.decode(match.id)
            library.decode(match.id)
        self.assertEqual(sorted(name for name, _ in calls), ["R01.rec", "R02.rec"])
        snapshot = library._last[match.id]
        self.assertEqual([raw["roundNumber"] for raw in snapshot.raw_rounds], [0, 1])

    def test_an_automatic_parse_stays_on_the_calling_thread(self):
        library = self.library()
        calls = self.watch(library)
        match = next(match for match in library.matches() if match.name == "Match-A")
        expected = {item.name.casefold(): (item.size, item.mtime_ns) for item in match.files}
        with mock.patch.object(server, "PARSER_THREADS", 4):
            _, automatic = library.parse_match(match, expected=expected)
            self.assertEqual({thread for _, thread in calls}, {threading.current_thread()})
            calls.clear()
            _, manual = library.parse_match(match)
        self.assertNotIn(threading.current_thread(), {thread for _, thread in calls})
        self.assertEqual(automatic, manual)


class ApiTest(ServerTestBase):
    def test_matches_lists_saved_matches(self):
        matches = self._matches()
        self.assertEqual(set(matches), {"Match-A", "Match-B"})
        self.assertEqual(matches["Match-A"]["files"], ["R01.rec", "R02.rec"])
        self.assertEqual(matches["Match-B"]["files"], ["R01.rec"])
        self.assertRegex(matches["Match-A"]["id"], r"^[0-9a-f]{16}$")

    def test_match_list_adds_decoded_metadata_and_leaves_unknowns_explicit(self):
        before = self._matches()["Match-A"]
        self.assertIsNone(before["mapName"])
        self.assertIsNone(before["mode"])
        self.assertIsNone(before["players"])
        self.assertEqual(before["reviewRounds"], 0)

        meta = self._write_match("Custom-Meta", {
            "R01": {**round_payload(1, site="1F Meta"), "matchType": {"name": "CustomGameLocal"}},
        })
        match_id = self._matches()[meta.name]["id"]
        status, _, _ = self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        after = self._matches()[meta.name]
        self.assertEqual(after["mapName"], "Test Map")
        self.assertEqual(after["mode"], "custom")
        self.assertEqual(after["players"], ["Alice", "Bob", "Cara", "Dan"])
        self.assertEqual(after["reviewRounds"], 1)
        self.assertEqual(after["decodedFiles"], ["R01.rec"])

    def test_decode_subset_is_cached_and_all_files_are_selectable(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}/decode"

        status, _, payload = self._json("POST", route, {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        self.assertFalse(payload["cached"])
        self.assertEqual(payload["id"], match_id)
        self.assertEqual(payload["name"], "Match-A")
        self.assertEqual(payload["files"], ["R01.rec"])
        self.assertEqual(payload["recordingPlayer"], "Alice")
        self.assertEqual(payload["coverage"], {"positions": False, "visibility": False})
        self.assertEqual(payload["players"], ["Alice", "Bob", "Cara", "Dan"])
        self.assertEqual(len(payload["rounds"]), 1)
        self.assertEqual(self._call_count(), 1)

        round_data = payload["rounds"][0]
        self.assertEqual(round_data["number"], 1)
        self.assertEqual(round_data["site"], "1F Test")
        self.assertEqual(round_data["score"], {"own": 1, "enemy": 0})
        self.assertEqual(
            [(event["kind"], event["clock"], event["seconds"], event["actor"], event["target"])
             for event in round_data["events"]],
            [("Kill", "2:00", 120, "Alice", "Cara"),
             ("Kill", "1:00", 60, "Dan", "Alice"),
             ("Kill", "0:50", 50, "Bob", "Dan")],
        )
        self.assertEqual(
            [event["event_index"] for event in round_data["events"]], [0, 1, 2]
        )
        self.assertEqual(
            {(player["name"], player["side"], player["operator"])
             for player in round_data["players"]},
            {("Alice", "Attack", "Ash"), ("Bob", "Attack", "Thermite"),
             ("Cara", "Defense", "Valkyrie"), ("Dan", "Defense", "Mute")},
        )

        status, _, cached = self._json("POST", route, {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        self.assertTrue(cached["cached"])
        self.assertEqual(self._call_count(), 1, "a repeated identical decode must not rerun the parser")
        self.assertEqual(self._matches()["Match-A"]["decodedFiles"], ["R01.rec"])

        status, _, whole = self._json("POST", route, {})
        self.assertEqual(status, 200)
        self.assertFalse(whole["cached"])
        self.assertEqual([round_data["number"] for round_data in whole["rounds"]], [1, 2])
        self.assertEqual(self._call_count(), 2, "only the additional round needs parsing")
        self.assertEqual(self._matches()["Match-A"]["decodedFiles"], ["R01.rec", "R02.rec"])

        status, _, again = self._json("POST", route)
        self.assertEqual(status, 200)
        self.assertTrue(again["cached"])
        self.assertEqual(self._call_count(), 2)

    def test_open_current_scope_uses_only_the_latest_verified_snapshot(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}/decode"
        one, two = ["R01.rec"], ["R02.rec"]
        self.assertEqual(self._json("POST", route, {"files": one, "currentOnly": True})[0], 409)
        self.assertEqual(self._call_count(), 0)
        self.assertEqual(self._json("POST", route, {"files": one + two})[0], 200)
        self.assertEqual(self._call_count(), 2)
        status, _, opened = self._json("POST", route, {"files": two, "currentOnly": True})
        self.assertEqual(status, 200)
        self.assertEqual(opened["files"], two)
        self.assertEqual(opened["readyFiles"], one + two)
        self.assertEqual(self._call_count(), 2)
        self.assertEqual(self._matches()["Match-A"]["decodedFiles"], one + two)
        status, _, review = self._json("GET", f"/api/matches/{match_id}/review?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual(list(review["fileRevisions"]), two)
        # The verified full snapshot stays ready and reopens without reparsing.
        status, _, full = self._json("POST", route, {"files": one + two, "currentOnly": True})
        self.assertEqual(status, 200)
        self.assertTrue(full["cached"])
        self.assertEqual(full["files"], one + two)
        self.assertEqual(self._call_count(), 2)
        self.assertEqual(self._json("POST", route, {"files": two, "currentOnly": True})[0], 200)
        (self.match_a / two[0]).write_bytes(b"R6REC R02 replaced")
        self.assertEqual(self._json("POST", route, {"files": two, "currentOnly": True})[0], 409)
        self.assertEqual(self._matches()["Match-A"]["changedFiles"], two)
        self.assertEqual(self._call_count(), 2)

    def test_revision_bound_round_preserves_multifile_scope_and_rejects_replacement(self):
        match = self._matches()["Match-A"]
        route = f"/api/matches/{match['id']}/decode"
        files = ["R01.rec", "R02.rec"]
        target = {"files": files, "revisionFile": files[1], "revision": match["fileRevisions"][files[1]]}
        status, _, payload = self._json("POST", route, target)
        self.assertEqual(status, 200)
        self.assertEqual(payload["files"], files)
        self.assertEqual(payload["rounds"][1]["fileRevision"], target["revision"])
        self.assertEqual(self._json("POST", route, {**target, "files": [files[0]]})[0], 400)
        self.assertEqual(self._json("POST", route, {**target, "files": [*files, "R99.rec"]})[0], 400)
        (self.match_a / files[1]).write_bytes(b"R6REC R02 replaced")
        self.assertEqual(self._json("POST", route, target)[0], 409)
        self.assertEqual(self._call_count(), 2)

    def test_decode_revision_binds_the_exact_file(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}/decode"
        match = next(item for item in self.srv.library._scan() if item.id == match_id)
        item = next(file for file in match.files if file.name == "R01.rec")
        revision = server._inspection_revision(item)

        status, _, payload = self._json(
            "POST", route, {"files": ["R01.rec"], "revision": revision}
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["files"], ["R01.rec"])

        status, _, payload = self._json(
            "POST", route, {"files": ["R01.rec"], "revision": "0" * 64}
        )
        self.assertEqual(status, 409)
        self.assertIn("changed", payload["error"])

        status, _, payload = self._json("POST", route, {"revision": revision})
        self.assertEqual(status, 400)
        self.assertIn("exactly one", payload["error"])

        (self.match_a / "R01.rec").write_bytes(b"R6REC R01 replaced")
        status, _, payload = self._json(
            "POST", route, {"files": ["R01.rec"], "revision": revision}
        )
        self.assertEqual(status, 409)
        self.assertIn("changed", payload["error"])

    def test_decode_rejects_stale_unknown_and_escaping_files(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}/decode"
        before = self._call_count()

        for body in (
            {"files": ["../secret.rec"]},
            {"files": ["..\\secret.rec"]},
            {"files": ["C:\\Windows\\win.ini"]},
            {"files": ["R99.rec"]},
            {"files": []},
            {"files": "R01.rec"},
            {"files": [7]},
        ):
            status, _, payload = self._json("POST", route, body)
            self.assertEqual(status, 400, body)
            self.assertIn("error", payload)

        status, _, payload = self._json("POST", route, b"{not json")
        self.assertEqual(status, 400)
        self.assertIn("error", payload)

        self.assertEqual(self._call_count(), before, "invalid selections must never reach the parser")

    def test_cross_origin_api_requests_are_rejected(self):
        match_id = self._matches()["Match-A"]["id"]
        before = self._call_count()
        status, _, payload = self._json(
            "POST",
            f"/api/matches/{match_id}/decode",
            {"files": ["R01.rec"]},
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(status, 403)
        self.assertIn("error", payload)
        self.assertEqual(self._call_count(), before)

    def test_unknown_match_ids_do_not_escape_the_root(self):
        for identifier in ("deadbeef", quote("../Match-A", safe=""), quote("..\\..\\x", safe="")):
            status, _, payload = self._json("POST", f"/api/matches/{identifier}/decode", {})
            self.assertEqual(status, 404)
            self.assertIn("error", payload)
            status, _, payload = self._json(
                "GET", f"/api/matches/{identifier}/review?player=Alice"
            )
            self.assertEqual(status, 404)
            self.assertIn("error", payload)

    def test_review_works_for_any_player_from_the_latest_decode(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}/review"

        status, _, payload = self._json("GET", route + "?player=Alice")
        self.assertEqual(status, 409)
        self.assertIn("error", payload)

        self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})

        status, _, alice = self._json("GET", route + "?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual(alice["player"], "Alice")
        self.assertEqual(alice["stats"]["schema"], "siege-match-stats/1")
        team = alice["teamReview"]["rounds"][0]
        self.assertEqual(team["openingSide"], "own")
        self.assertEqual(team["opening"]["event_index"], 0)
        self.assertIn("Alice", {member["name"] for member in team["ownRoster"]})
        self.assertEqual(len(alice["rounds"]), 1)
        review = alice["rounds"][0]
        self.assertEqual(review["round"], 1)
        self.assertEqual(review["side"], "Attack")
        self.assertEqual(review["operator"], "Ash")
        self.assertTrue(review["won"])
        self.assertEqual(review["kills"], 1)
        self.assertEqual(review["deaths"], 1)
        self.assertEqual([event["event_index"] for event in review["personal"]], [0, 1])
        self.assertEqual(
            review["personal"][1]["answered_by"],
            {"player": "Bob", "clock": "0:50", "event_index": 2,
             "rule": "feed order; no elapsed-time window"},
        )
        self.assertEqual(
            [insight["event_index"] for insight in review["insights"]], [0, 1]
        )

        status, _, cara = self._json("GET", route + "?player=Cara")
        self.assertEqual(status, 200)
        self.assertFalse(cara["rounds"][0]["won"])
        self.assertEqual(cara["rounds"][0]["deaths"], 1)

        status, _, unknown = self._json("GET", route + "?player=Nobody")
        self.assertEqual(status, 404)
        self.assertIn("error", unknown)

        status, _, missing = self._json("GET", route)
        self.assertEqual(status, 400)
        self.assertIn("error", missing)

        # The latest successful decode, not the first, is what review follows.
        self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R02.rec"]})
        status, _, latest = self._json("GET", route + "?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual([round_data["round"] for round_data in latest["rounds"]], [2])
        self.assertFalse(latest["rounds"][0]["won"])

        # The earlier subset is still cached independently.
        status, _, cached = self._json(
            "POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]}
        )
        self.assertEqual(status, 200)
        self.assertTrue(cached["cached"])

    def test_file_changes_invalidate_decode_and_review(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}/decode"
        review_route = f"/api/matches/{match_id}/review"

        self._json("POST", route, {"files": ["R01.rec"]})
        self.assertEqual(self._call_count(), 1)

        changed = self.match_a / "R01.rec"
        changed.write_bytes(changed.read_bytes() + b"x")
        payload = round_payload(1, site="1F Changed")
        (self.match_a / "R01.json").write_text(json.dumps(payload), encoding="utf-8")

        status, _, stale = self._json("GET", review_route + "?player=Alice")
        self.assertEqual(status, 409)
        self.assertIn("error", stale)

        status, _, refreshed = self._json("POST", route, {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        self.assertFalse(refreshed["cached"])
        self.assertEqual(refreshed["rounds"][0]["site"], "1F Changed")
        self.assertEqual(self._call_count(), 2)

        status, _, review = self._json("GET", review_route + "?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual(review["rounds"][0]["site"], "1F Changed")

    def test_deleted_file_makes_subset_and_review_stale(self):
        match_id = self._matches()["Match-A"]["id"]
        self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})
        (self.match_a / "R01.rec").unlink()

        status, _, payload = self._json(
            "GET", f"/api/matches/{match_id}/review?player=Alice"
        )
        self.assertEqual(status, 409)
        self.assertIn("error", payload)

        status, _, payload = self._json(
            "POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]}
        )
        self.assertEqual(status, 400)
        self.assertIn("error", payload)

    def test_symlinked_replay_outside_root_is_not_listed_or_decodable(self):
        outside = self.temp / "outside.rec"
        outside.write_bytes(b"secret")
        link = self.match_a / "Evil.rec"
        try:
            os.symlink(outside, link)
        except (OSError, NotImplementedError):
            self.skipTest("creating symlinks is not permitted on this host")

        self.assertNotIn("Evil.rec", self._matches()["Match-A"]["files"])
        match_id = self._matches()["Match-A"]["id"]
        status, _, payload = self._json(
            "POST", f"/api/matches/{match_id}/decode", {"files": ["Evil.rec"]}
        )
        self.assertEqual(status, 400)
        self.assertIn("error", payload)


class NativeMetadataTest(ServerTestBase):
    def _write_native(self, folder, files):
        directory = self.root / folder
        directory.mkdir()
        for name, data in files.items():
            (directory / name).write_bytes(data)
        return directory

    def test_list_matches_exposes_bounded_header_context(self):
        folder = "Match-2026-12-05_21-39-48-9000"
        name = "Match-2026-12-05_21-39-48-9000-R08.rec"
        data = native.replay_bytes(("gmsetting", "9"), ("gmsetting", "4"),
                                   roundnumber=7, overtimeroundnumber=1)
        self._write_native(folder, {name: data})

        match = self._matches()[folder]
        context = match["context"]
        self.assertEqual((context["status"], context["mode"], context["label"]),
                         ("ok", "standard", "6 rounds + 3 overtime"))
        self.assertEqual((context["perspectives"], context["overtime"],
                          context["overtimeRoundsSeen"]), (1, True, 1))
        self.assertFalse(context["timeConflict"])
        self.assertEqual(context["playedAt"], "2026-12-05T13:40:53+00:00")
        entry = context["files"][0]
        self.assertEqual(entry["name"], name)
        self.assertEqual(entry["roundLabel"], "Round 8 of 9")
        self.assertEqual(entry["gmSettings"], ["9", "4"])
        self.assertEqual(entry["utcOffsetMinutes"], 480)
        self.assertEqual(match["playedAt"], "2026-12-05T13:40:53+00:00")
        self.assertEqual(match["mode"], "standard")
        self.assertFalse(match["duplicates"]["suspected"])
        text = json.dumps(match)
        for private in ("native-match-1", "profile-secret"):
            self.assertNotIn(private, text)

        # A second scan is served from the revision caches with the same shape.
        self.assertEqual(self._matches()[folder], match)

    def test_header_hashes_never_reach_the_client(self):
        data = native.replay_bytes()
        self._write_native("Copy-A", {"R01.rec": data})
        self._write_native("Copy-B", {"R01.rec": data})
        private = match_metadata.file_info(self.root / "Copy-A" / "R01.rec")

        status, _, body = self._request("GET", "/api/matches")
        self.assertEqual(status, 200)
        text = body.decode("utf-8")
        for value in ("native-match-1", "profile-secret", private["matchKey"],
                      private["perspectiveKey"], "matchKey", "perspectiveKey"):
            self.assertNotIn(value, text)
        self.assertIn('"perspective": "P1"', json.dumps(json.loads(text)))

    def test_one_bad_header_does_not_fail_the_list(self):
        good = native.replay_bytes()
        self._write_native("Mixed", {
            "R01.rec": good,
            "R02.rec": good[:60],
            "R03.rec": good.replace(b"10050079", b"10050080"),
            "R04.rec": b"not a replay",
            "R05.rec": native.replay_bytes(starttime="1" + "0" * 400, roundnumber="9" * 4300),
        })

        context = self._matches()["Mixed"]["context"]
        self.assertEqual(context["status"], "partial")
        self.assertEqual([entry["reason"] for entry in context["files"]],
                         [None, "truncated_header", "unsupported_build", "bad_signature", None])
        self.assertIsNone(context["files"][2]["formatLabel"])

    def test_listing_does_not_wait_for_a_running_decode(self):
        self._write_native("Copy-A", {"R01.rec": native.replay_bytes()})
        self._write_native("Copy-B", {"R01.rec": native.replay_bytes()})
        library = self.srv.library
        held, release = threading.Event(), threading.Event()

        def decoding():  # decode parses every file while holding this lock
            with library._lock:
                held.set()
                release.wait(30)

        holder = threading.Thread(target=decoding, daemon=True)
        holder.start()
        self.addCleanup(holder.join, 5)
        self.addCleanup(release.set)
        self.assertTrue(held.wait(5))
        result = []
        listing = threading.Thread(target=lambda: result.append(library.list_matches()), daemon=True)
        listing.start()
        listing.join(10)
        self.assertFalse(listing.is_alive(), "list_matches waited for the decode lock")
        self.assertEqual(len(result), 1)

    def test_changed_file_is_reread_and_a_failed_open_is_not_cached(self):
        folder = self._write_native("Copy-A", {"R01.rec": native.replay_bytes()})

        def locked(path):
            info = tick_clock._blank_info()
            info["reason"] = "unreadable"
            return info

        with mock.patch.object(tick_clock, "read_metadata", locked):
            self.assertEqual(self._matches()["Copy-A"]["context"]["status"], "unknown")
        # Same size and time: the next scan must try again.
        self.assertEqual(self._matches()["Copy-A"]["context"]["status"], "ok")

        (folder / "R01.rec").write_bytes(native.replay_bytes(roundspermatch=4,
                                                             seconds=[0, 0.05, 0.1, 0.15]))
        self.assertEqual(self._matches()["Copy-A"]["context"]["label"], "4 rounds + 3 overtime")

    def test_duplicate_comparison_reads_a_bounded_number_of_bytes(self):
        data = native.replay_bytes()
        self._write_native("Copy-A", {"R01.rec": data})
        self._write_native("Copy-B", {"R01.rec": data})

        def group():
            return self._matches()["Copy-A"]["duplicates"]["groups"][0]

        with mock.patch.object(server, "MAX_HASH_BYTES_PER_LIST", len(data)):
            first = group()
            self.assertEqual((first["identical"], first["changed"]), (False, False))
            # The first digest is cached, so the next list can afford the second.
            second = group()
            self.assertEqual((second["identical"], second["changed"]), (True, False))

    def test_copied_folders_are_flagged_and_distinct_perspectives_are_not(self):
        original = native.replay_bytes()
        self._write_native("Copy-A", {"RoundOne.rec": original})
        self._write_native("Copy-B", {"Renamed.rec": original})
        self._write_native("Copy-C", {"RoundOne.rec": native.replay_bytes(
            recordingprofileid="profile-other")})

        matches = self._matches()
        self.assertTrue(matches["Copy-A"]["duplicates"]["suspected"])
        self.assertEqual(matches["Copy-A"]["duplicates"]["files"], ["RoundOne.rec"])
        self.assertTrue(matches["Copy-B"]["duplicates"]["suspected"])
        self.assertEqual(matches["Copy-B"]["duplicates"]["files"], ["Renamed.rec"])
        group = matches["Copy-A"]["duplicates"]["groups"][0]
        self.assertEqual((group["identical"], group["changed"]), (True, False))
        self.assertEqual(group["duplicatePerspectives"], 1)
        self.assertEqual(len(group["perspectives"]), 2)
        self.assertFalse(matches["Copy-C"]["duplicates"]["suspected"])

    def test_changed_bytes_for_the_same_perspective_are_not_reported_identical(self):
        self._write_native("Copy-A", {"R01.rec": native.replay_bytes()})
        self._write_native("Copy-B", {"R01.rec": native.replay_bytes(seconds=[0, 0.06, 0.1])})

        matches = self._matches()
        group = matches["Copy-A"]["duplicates"]["groups"][0]
        self.assertEqual((group["identical"], group["changed"]), (False, True))
        self.assertTrue(matches["Copy-A"]["duplicates"]["suspected"])
        self.assertTrue(matches["Copy-B"]["duplicates"]["suspected"])


class StaticAndCorsTest(ServerTestBase):
    def setUp(self):
        super().setUp()
        self.ui = self.temp / "ui-dist"
        (self.ui / "assets").mkdir(parents=True)
        (self.ui / "index.html").write_text("<!doctype html><title>lab shell</title>", encoding="utf-8")
        (self.ui / "assets" / "app.js").write_text("console.log('lab');", encoding="utf-8")
        self.static_srv, self.static_port = self._serve(self.root, self.ui)

    def _static(self, method, path, headers=None):
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.static_port}{path}",
            data=None,
            method=method,
            headers=dict(headers or {}),
        )
        try:
            with self.opener.open(request, timeout=20) as response:
                return (
                    response.status,
                    {key.lower(): value for key, value in response.headers.items()},
                    response.read(),
                )
        except urllib.error.HTTPError as exc:
            return (
                exc.code,
                {key.lower(): value for key, value in exc.headers.items()},
                exc.read(),
            )

    def test_serves_compiled_ui_and_spa_fallback(self):
        status, headers, body = self._static("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers["content-type"])
        self.assertIn(b"lab shell", body)

        status, headers, body = self._static("GET", "/assets/app.js")
        self.assertEqual(status, 200)
        self.assertIn("javascript", headers["content-type"])
        self.assertEqual(headers["cache-control"], "public, max-age=31536000, immutable")
        self.assertIn(b"console.log", body)

        status, headers, body = self._static("GET", "/round/2")
        self.assertEqual(status, 200)
        self.assertIn(b"lab shell", body)

        status, _, body = self._static("GET", "/assets/missing.js")
        self.assertEqual(status, 404)
        self.assertIn("error", json.loads(body))

        status, _, body = self._static("GET", "/api/nope")
        self.assertEqual(status, 404)
        self.assertIn("error", json.loads(body))

    def test_static_path_traversal_is_rejected(self):
        for path in ("/%2e%2e/server.py", "/..%5cserver.py", "/assets/%2e%2e/%2e%2e/server.py"):
            status, _, body = self._static("GET", path)
            self.assertEqual(status, 404, path)
            self.assertIn("error", json.loads(body))

    def test_loopback_cors_and_preflight(self):
        status, headers, _ = self._static(
            "OPTIONS", "/api/matches", {"Origin": "http://localhost:5173"}
        )
        self.assertEqual(status, 204)
        self.assertEqual(headers["access-control-allow-origin"], "http://localhost:5173")
        self.assertIn("POST", headers["access-control-allow-methods"])

        status, headers, _ = self._static(
            "OPTIONS", "/api/matches", {"Origin": "https://evil.example"}
        )
        self.assertEqual(status, 204)
        self.assertNotIn("access-control-allow-origin", headers)

        status, headers, _ = self._static(
            "GET", "/api/matches", {"Origin": "http://127.0.0.1:5173"}
        )
        self.assertEqual(status, 200)
        self.assertEqual(headers["access-control-allow-origin"], "http://127.0.0.1:5173")

    def test_head_returns_headers_without_body(self):
        status, headers, body = self._static("HEAD", "/api/matches")
        self.assertEqual(status, 200)
        self.assertEqual(body, b"")
        self.assertGreater(int(headers["content-length"]), 0)

    def test_missing_ui_reports_helpful_error(self):
        _, port = self._serve(self.root, self.temp / "does-not-exist")
        request = urllib.request.Request(f"http://127.0.0.1:{port}/")
        try:
            self.opener.open(request, timeout=20)
            self.fail("expected a 404 when ui/dist is missing")
        except urllib.error.HTTPError as exc:
            self.assertEqual(exc.code, 404)
            payload = json.loads(exc.read())
            self.assertIn("UI is not built", payload["error"])


class NativeApiTest(ServerTestBase):
    def _decode(self, name="Match-A", files=None):
        match_id = self._matches()[name]["id"]
        status, _, _ = self._json(
            "POST", f"/api/matches/{match_id}/decode",
            {"files": files} if files is not None else {},
        )
        self.assertEqual(status, 200)
        return match_id

    def _fake_native(self):
        return {
            "schema": "native/1",
            "match": {"id": "fake", "recordingPlayer": "Alice"},
            "players": [{"name": name} for name in ("Alice", "Bob", "Cara", "Dan")],
            "rounds": [{"number": 1, "site": "1F Test"}, {"number": 2, "site": "2F Test"}],
            "bounds": {"floors": []},
            "validation": {"status": "validated"},
            "cacheKey": "abc",
            "cached": False,
        }

    def test_native_requires_a_decode_then_serves_the_versioned_payload(self):
        match_id = self._matches()["Match-A"]["id"]
        status, _, payload = self._json("GET", f"/api/matches/{match_id}/native")
        self.assertEqual(status, 409)
        self.assertIn("error", payload)

        self._decode()
        with mock.patch.object(
            server.native_tracks, "build_payload", return_value=self._fake_native()
        ):
            status, _, payload = self._json(
                "GET", f"/api/matches/{match_id}/native?round=2"
            )
            self.assertEqual(status, 200)
            self.assertEqual(payload["schema"], "native/1")
            self.assertEqual(payload["activeRound"], 2)
            self.assertEqual(payload["active"]["number"], 2)
            self.assertEqual(payload["validation"]["status"], "validated")
            self.assertEqual(len(payload["rounds"]), 2)

            status, _, payload = self._json(
                "GET", f"/api/matches/{match_id}/native?round=9"
            )
            self.assertEqual(status, 404)

    def _fake_native_for(self, *args, **kwargs):
        pairs = kwargs.get("round_pairs") or []
        payload = self._fake_native()
        payload["rounds"] = [{"number": int(raw.get("roundNumber") or 0) + 1} for _, raw in pairs]
        return payload

    def test_narrowed_decode_does_not_hide_rounds_already_decoded(self):
        match_id = self._decode()
        with mock.patch.object(server.native_tracks, "build_payload",
                               side_effect=self._fake_native_for) as build:
            status, _, payload = self._json("GET", f"/api/matches/{match_id}/native?round=1")
            self.assertEqual(status, 200)
            self.assertEqual([item["number"] for item in payload["rounds"]], [1, 2])

            # A later decode of only round 2 narrows the active scope.
            status, _, _ = self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R02.rec"]})
            self.assertEqual(status, 200)
            status, _, payload = self._json("GET", f"/api/matches/{match_id}/native?round=1")
            self.assertEqual(status, 200)
            self.assertEqual(payload["activeRound"], 1)
            self.assertEqual(payload["active"]["number"], 1)
            status, _, payload = self._json("GET", f"/api/matches/{match_id}/native?round=2")
            self.assertEqual(status, 200)
            self.assertEqual(payload["active"]["number"], 2)
            status, _, _ = self._json("GET", f"/api/matches/{match_id}/native?round=9")
            self.assertEqual(status, 404)
            self.assertGreaterEqual(build.call_count, 1)

    def test_narrowed_decode_only_serves_decoded_rounds_without_a_full_decode(self):
        match_id = self._decode(files=["R02.rec"])
        with mock.patch.object(server.native_tracks, "build_payload",
                               side_effect=self._fake_native_for):
            status, _, payload = self._json("GET", f"/api/matches/{match_id}/native?round=2")
            self.assertEqual(status, 200)
            self.assertEqual([item["number"] for item in payload["rounds"]], [2])
            status, _, _ = self._json("GET", f"/api/matches/{match_id}/native?round=1")
            self.assertEqual(status, 404)

    def _scoped_revisions(self, match_id, route, files):
        query = "&".join(f"file={name}" for name in files)
        status, _, payload = self._json("GET", f"/api/matches/{match_id}/{route}{'?' if '?' not in route else '&'}{query}")
        self.assertEqual(status, 200, payload)
        return payload

    def test_native_and_coaching_serve_the_exact_decode_scope_the_client_holds(self):
        match_id = self._decode()  # full decode first: R01 + R02
        fake_coaching = {"schema": "siege-coaching/1", "rounds": [{"number": 1}, {"number": 2}],
                         "recorderFocus": {"doWell": [], "fix": []}}
        with mock.patch.object(server.native_tracks, "build_payload", side_effect=self._fake_native_for), \
                mock.patch.object(server, "build_coaching", return_value=fake_coaching):
            full = self._scoped_revisions(match_id, "native", ["R01.rec", "R02.rec"])
            self.assertEqual(sorted(full["fileRevisions"]), ["R01.rec", "R02.rec"])
            self.assertEqual([item["number"] for item in full["rounds"]], [1, 2])

            # full -> narrow: the active decode is now R02 only.
            status, _, _ = self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R02.rec"]})
            self.assertEqual(status, 200)
            # A client still holding the full decode keeps getting both rounds
            # (base behavior served only the narrowed _last here).
            for route in ("native", "coaching?player=Alice"):
                payload = self._scoped_revisions(match_id, route, ["R01.rec", "R02.rec"])
                self.assertEqual(sorted(payload["fileRevisions"]), ["R01.rec", "R02.rec"], route)
            # The client that opened R02 gets exactly R02. The current diff's
            # "most files wins" rule answered with both files here.
            for route in ("native", "coaching?player=Alice"):
                payload = self._scoped_revisions(match_id, route, ["R02.rec"])
                self.assertEqual(sorted(payload["fileRevisions"]), ["R02.rec"], route)
            # Review evidence follows the same scope.
            for files, expected in ((["R01.rec", "R02.rec"], ["R01.rec", "R02.rec"]), (["R02.rec"], ["R02.rec"])):
                payload = self._scoped_revisions(match_id, "review?player=Alice", files)
                self.assertEqual(sorted(payload["fileRevisions"]), expected)
            # Without a scope the active decode answers.
            status, _, payload = self._json("GET", f"/api/matches/{match_id}/native")
            self.assertEqual(sorted(payload["fileRevisions"]), ["R02.rec"])

            # narrow -> full again, then the narrow client is still served.
            self.assertEqual(self._json("POST", f"/api/matches/{match_id}/decode", {})[0], 200)
            payload = self._scoped_revisions(match_id, "native", ["R02.rec"])
            self.assertEqual(sorted(payload["fileRevisions"]), ["R02.rec"])
            payload = self._scoped_revisions(match_id, "coaching?player=Alice", ["R01.rec", "R02.rec"])
            self.assertEqual(sorted(payload["fileRevisions"]), ["R01.rec", "R02.rec"])
            # round + scope together stay inside the scope
            status, _, _ = self._json("GET", f"/api/matches/{match_id}/native?file=R02.rec&round=1")
            self.assertEqual(status, 404)

            # A scope nothing holds is a 409, never a different decode.
            status, _, payload = self._json("GET", f"/api/matches/{match_id}/native?file=R01.rec")
            self.assertEqual(status, 409)
            self.assertIn("reopen", payload["error"])

    def test_alternating_native_scopes_reuse_their_built_payloads(self):
        match_id = self._decode()
        self.assertEqual(self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R02.rec"]})[0], 200)
        with mock.patch.object(server.native_tracks, "build_payload",
                               side_effect=self._fake_native_for) as build:
            for files in (["R01.rec", "R02.rec"], ["R02.rec"]) * 3:
                self._scoped_revisions(match_id, "native", files)
            self.assertEqual(build.call_count, 2)
            self._scoped_revisions(match_id, "native", ["R02.rec"])
            self.assertEqual(build.call_count, 2)

    def test_alternating_scopes_reuse_built_coaching_rounds(self):
        match_id = self._decode()
        self.assertEqual(self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R02.rec"]})[0], 200)
        fake = {"schema": "siege-coaching/1", "rounds": [{"number": 1}, {"number": 2}],
                "recorderFocus": {"doWell": [], "fix": []}}
        with mock.patch.object(server.native_tracks, "build_payload", side_effect=self._fake_native_for), \
                mock.patch.object(server, "build_coaching", return_value=fake), \
                mock.patch.object(server, "build_coaching_rounds", return_value=()) as built:
            for files in (["R01.rec", "R02.rec"], ["R02.rec"]) * 3:
                self._scoped_revisions(match_id, "coaching?player=Alice", files)
            self.assertEqual(built.call_count, 2)

    def test_unsupported_custom_clock_leaves_feed_review_available(self):
        match_id = self._decode()
        with mock.patch.object(
            server.native_tracks, "build_payload",
            side_effect=server.native_tracks.UnsupportedRoundClock("Custom countdown is not calibrated"),
        ):
            for route in ("native", "coaching"):
                status, _, payload = self._json("GET", f"/api/matches/{match_id}/{route}")
                self.assertEqual(status, 422)
                self.assertIn("not calibrated", payload["error"])
            status, _, _ = self._json("GET", f"/api/matches/{match_id}/review?player=Alice")
            self.assertEqual(status, 200)

    def test_registered_floor_bands_replace_collapsed_clusters(self):
        if not server.map3d.load_map("lair"):
            self.skipTest("Lair map geometry is not available")
        payload = {"match": {"map": "LairY11"}, "bounds": {"floors": [{"name": "B", "zMin": 30, "zMax": 40}]}}
        coaching = server.ReplayLibrary._coaching_payload(payload)
        self.assertEqual(coaching["coachingFloorRegistration"], "lair")
        bands = coaching["bounds"]["floors"]
        self.assertEqual([band["name"] for band in bands], ["Roof", "2F", "1F", "B"])
        self.assertLess(bands[-1]["zMin"], 28)
        self.assertEqual(server.native_tracks.floor_for_z(36, bands), "2F")
        self.assertEqual(server.ReplayLibrary._registered_floor_bands(
            {"match": {"map": "Map(999999999999)"}}), [])

    def test_coaching_keeps_samples_in_a_registration_gap(self):
        match_id = self._decode()
        native = self._fake_native()
        native["match"]["map"] = "Oregon"
        native["rounds"][0]["players"] = [{"name": "Alice", "team": 0, "side": "Attack"}]
        native["rounds"][0]["tracks"] = {"Alice": [[46, 10, 10, 5], [46.2, 10, 10, 7]]}
        geometry = {"registration": {"status": "fitted"},
                    "floors": [{"name": "2F", "zBand": [3, 5.6]}, {"name": "Roof", "zBand": [9, 12]}]}
        with mock.patch.object(server.native_tracks, "build_payload", return_value=native), \
                mock.patch.object(server.map3d, "slug_for_native", return_value="oregon"), \
                mock.patch.object(server.map3d, "load_map", return_value=geometry):
            status, _, response = self._json("GET", f"/api/matches/{match_id}/coaching?player=Alice&round=1")
        self.assertEqual(status, 200, response)
        cells = response["rounds"][0]["heatmaps"]["Alice"]
        self.assertEqual(response["heatmapRegistration"], "oregon")
        self.assertEqual({cell["floor"]: cell["count"] for cell in cells}, {"2F": 1, "Outside bands": 1})

    def test_coaching_validates_player_and_selects_round(self):
        match_id = self._decode()
        fake = {
            "schema": "siege-coaching/1",
            "rounds": [{"number": 1}, {"number": 2}],
            "recorderFocus": {"doWell": [], "fix": []},
        }
        with mock.patch.object(
            server.native_tracks, "build_payload", return_value=self._fake_native()
        ), mock.patch.object(server, "build_coaching", return_value=fake):
            status, _, payload = self._json(
                "GET", f"/api/matches/{match_id}/coaching?player=Alice&round=2"
            )
            self.assertEqual(status, 200)
            self.assertEqual(payload["activeRound"], 2)
            status, _, payload = self._json(
                "GET", f"/api/matches/{match_id}/coaching?player=Nobody"
            )
            self.assertEqual(status, 404)
            status, _, payload = self._json(
                "GET", f"/api/matches/{match_id}/coaching?round=2"
            )
            self.assertEqual(status, 200)

    def test_coaching_rounds_are_built_once_per_match_until_inputs_change(self):
        match_id = self._decode()
        native = self._fake_native()
        for round_record in native["rounds"]:
            round_record["players"] = [{"name": "Alice", "team": 0}, {"name": "Bob", "team": 1}]
        geometry = {"registration": {"status": "fitted"},
                    "floors": [{"name": "1F", "zBand": [0, 3]}, {"name": "2F", "zBand": [3, 6]}]}
        route = f"/api/matches/{match_id}/coaching"
        with mock.patch.object(server.native_tracks, "build_payload", return_value=native), \
                mock.patch.object(server, "build_coaching_rounds",
                                  wraps=server.build_coaching_rounds) as built:
            players = []
            for name in ("Alice", "Bob", "Alice"):
                status, _, payload = self._json("GET", f"{route}?player={name}&round=1")
                self.assertEqual(status, 200, payload)
                players.append(payload["player"])
            self.assertEqual(players, ["Alice", "Bob", "Alice"])
            self.assertEqual(built.call_count, 1)

            # New floor bands (a map re-fit) rebuild instead of serving old floors.
            with mock.patch.object(server.map3d, "slug_for_native", return_value="oregon"), \
                    mock.patch.object(server.map3d, "load_map", return_value=geometry):
                status, _, payload = self._json("GET", f"{route}?player=Bob")
            self.assertEqual(status, 200, payload)
            self.assertEqual(payload["heatmapRegistration"], "oregon")
            self.assertEqual(built.call_count, 2)

            # A changed replay file is a new decode with new revisions.
            changed = self.match_a / "R01.rec"
            changed.write_bytes(changed.read_bytes() + b"changed")
            self._decode()
            status, _, payload = self._json("GET", f"{route}?player=Bob")
            self.assertEqual(status, 200, payload)
            self.assertEqual(built.call_count, 3)

    def test_derived_evidence_reports_the_exact_scope_and_current_file_stamps(self):
        match_id = self._matches()["Match-A"]["id"]
        route = f"/api/matches/{match_id}"

        def decode(files, **target):
            status, _, data = self._json("POST", route + "/decode", {"files": files, **target})
            self.assertEqual(status, 200, data)
            self.assertEqual(data["files"], [name.upper().replace(".REC", ".rec") for name in files])
            return data, {name: entry["fileRevision"] for name, entry in zip(data["files"], data["rounds"], strict=True)}

        def check_evidence(expected):
            for endpoint in ("review?player=Alice", "native", "coaching?player=Alice"):
                status, _, payload = self._json("GET", f"{route}/{endpoint}")
                self.assertEqual(status, 200, payload)
                self.assertEqual(payload["fileRevisions"], expected, endpoint)

        with mock.patch.object(server.native_tracks, "build_payload", return_value=self._fake_native()), \
                mock.patch.object(server, "build_coaching", side_effect=lambda *_, **__: {"schema": "siege-coaching/1", "rounds": []}):
            data, single = decode(["r01.REC"])
            check_evidence(single)
            exact, _ = decode(["r01.rec"], revision=single["R01.rec"])
            self.assertEqual(exact["revisionFile"], data["files"][0])
            multi, expanded = decode(["R01.rec", "r02.rec"], revision=single["R01.rec"], revisionFile="r01.REC")
            self.assertEqual(multi["revisionFile"], "R01.rec")
            self.assertEqual(expanded["R01.rec"], single["R01.rec"])
            check_evidence(expanded)
            self.assertEqual(self._json("POST", route + "/decode", {
                "files": ["R02.rec"], "revision": single["R01.rec"], "revisionFile": "r01.REC",
            })[0], 400)

            changed = self.match_a / "R01.rec"
            changed.write_bytes(changed.read_bytes() + b"changed")
            self.assertEqual(self._json("POST", route + "/decode", {
                "files": ["R01.rec", "R02.rec"], "revision": expanded["R01.rec"], "revisionFile": "r01.rec",
            })[0], 409)
            _, refreshed = decode(["R01.rec", "R02.rec"])
            self.assertNotEqual(refreshed["R01.rec"], expanded["R01.rec"])
            self.assertEqual(refreshed["R02.rec"], expanded["R02.rec"])
            check_evidence(refreshed)

    def test_calibration_round_trip_and_validation(self):
        match_id = self._decode()
        route = (
            f"/api/matches/{match_id}/calibration"
            "?map=coastline&build=test-build&sheet=1"
        )
        status, _, payload = self._json("GET", route)
        self.assertEqual(status, 404)

        body = {"world": [[0.0, 0.0], [100.0, 0.0]], "pixels": [[0.1, 0.9], [0.9, 0.9]]}
        status, _, saved = self._json("POST", route, body)
        self.assertEqual(status, 200)
        self.assertEqual(saved["schema"], "blueprint-calibration/1")
        self.assertEqual(saved["world"], body["world"])
        self.assertEqual(saved["method"], "manual two-point (scale + offset, north-up assumption)")

        status, _, loaded = self._json("GET", route)
        self.assertEqual(status, 200)
        self.assertEqual(loaded["pixels"], body["pixels"])
        self.assertTrue((self.temp / "cache" / "calibrations").is_dir())

        status, _, payload = self._json(
            "POST",
            f"/api/matches/{match_id}/calibration?map=../evil&build=x&sheet=1",
            body,
        )
        self.assertEqual(status, 400)
        status, _, payload = self._json(
            "POST",
            f"/api/matches/{match_id}/calibration?map=coastline&build=x&sheet=1",
            {"world": [[0.0, 0.0], [0.0, 0.0]], "pixels": body["pixels"]},
        )
        self.assertEqual(status, 400)


class CustomInspectApiTest(ServerTestBase):
    def _custom_match(self):
        first = round_payload(1, site="1F Test")
        second = round_payload(2, site="B Test")
        second.update(matchType={"name": "CustomGameLocal"}, map={"name": "LairY10"},
                      codeVersion=extract.PITCH_CODE_VERSION)
        directory = self._write_match("Custom", {"R01": first, "R02": second})
        return directory, f"/api/matches/{self._matches()['Custom']['id']}"

    @staticmethod
    def _pose_stream():
        def record(handle, typ, x, tail=b"", *, y=2, z=3):
            payload = extract.REC_MAGIC + bytes.fromhex(typ) + struct.pack("<3f", x, y, z) + tail
            return struct.pack("<III", handle, 0, len(payload)) + payload

        def frame(tick, *records):
            data = b"".join(records)
            return struct.pack("<IIIH", tick, 2 + len(data), 0, len(records)) + data

        level = extract.VIEW_TAG + bytes(4) + extract.PITCH_VIEW_MASK + struct.pack("<4f", 0, 0, 0, 1)
        pawns = [frame(tick, record(1, "b803", 1, level if tick == 7 else b""))
                 for tick in range(7, 57)]
        pawns.extend((frame(100, record(2, "c001", 10), record(2, "e003", 0, y=0, z=-100)), frame(101, record(2, "e003", 11)),
                      frame(1000, record(1, "b803", 4))))
        return b"".join(pawns)

    def test_inspects_only_the_selected_custom_round_and_keeps_raw_gaps(self):
        directory, base = self._custom_match()
        status, _, decoded = self._json("POST", base + "/decode")
        self.assertEqual(status, 200)
        self.assertIs(decoded["rounds"][0]["customInspection"], False)
        self.assertIs(decoded["rounds"][1]["customInspection"], True)
        revision = decoded["rounds"][1]["inspectionRevision"]
        with mock.patch.object(extract, "load_stream", return_value=self._pose_stream()) as load:
            self.assertEqual(self._json("GET", base + "/custom-inspect?round=2&revision=older")[0], 409)
            status, _, data = self._json("GET", base + f"/custom-inspect?round=2&revision={revision}")
            self.assertEqual(status, 200)
            load.assert_called_once_with((directory / "R02.rec").resolve())
            self.assertEqual(set(data), {"round", "ticks", "floorMap", "actors", "timebase", "stanceUncertainty"})
            self.assertEqual((data["round"], data["ticks"], data["floorMap"], data["timebase"]),
                             (2, [7, 1000], "lair", "raw_ticks"))
            pawn, gadget = data["actors"]
            self.assertEqual(pawn, {
                "id": "operator-00000001", "kind": "operator", "recordTypes": ["b803"],
                "positions": [[tick, 1, 2, 3] for tick in range(7, 57)] + [[1000, 4, 2, 3]],
                "pitch": [[7, 0]],
                "heading": [[7, 90]],
            })
            self.assertEqual(gadget, {
                "id": "gadget-00000002", "kind": "gadget", "recordTypes": ["c001", "e003"],
                "positions": [[100, 10, 2, 3], [101, 11, 2, 3]], "pitch": [],
            })

    def test_requires_a_fresh_decode_and_rejects_unselected_or_non_custom_rounds(self):
        directory, base = self._custom_match()
        route = base + "/custom-inspect"
        with mock.patch.object(extract, "load_stream") as load:
            self.assertEqual(self._json("GET", route)[0], 400)
            self.assertEqual(self._json("GET", route + "?round=2")[0], 409)
            self.assertEqual(self._json("POST", base + "/decode", {"files": ["R01.rec"]})[0], 200)
            self.assertEqual(self._json("GET", route + "?round=2")[0], 404)
            self.assertEqual(self._json("GET", route + "?round=1")[0], 422)
            (directory / "R01.rec").write_bytes(b"changed")
            self.assertEqual(self._json("GET", route + "?round=1")[0], 409)
            load.assert_not_called()

    def test_returns_unsupported_for_missing_evidence_or_over_limit(self):
        _, base = self._custom_match()
        status, _, decoded = self._json("POST", base + "/decode")
        self.assertEqual(status, 200)
        route = base + f"/custom-inspect?round=2&revision={decoded['rounds'][1]['inspectionRevision']}"
        with mock.patch.object(extract, "load_stream", return_value=b""):
            status, _, data = self._json("GET", route)
            self.assertEqual(status, 422)
            self.assertIn("no supported snapshot frames", data["error"])
        with mock.patch.object(extract, "load_stream", return_value=self._pose_stream()), \
                mock.patch.object(pose_probe, "MAX_INSPECT_ROWS", 50):
            status, _, data = self._json("GET", route)
            self.assertEqual(status, 422)
            self.assertIn("response limit", data["error"])

    def test_keeps_snapshot_tick_range_when_no_actor_can_be_classified(self):
        _, base = self._custom_match()
        status, _, decoded = self._json("POST", base + "/decode")
        self.assertEqual(status, 200)
        revision = decoded["rounds"][1]["inspectionRevision"]
        # The same envelopes are still recognized with an unclassified record type.
        unknown = self._pose_stream().replace(extract.REC_MAGIC + bytes.fromhex("b803"),
                                              extract.REC_MAGIC + bytes.fromhex("0000"))
        unknown = unknown.replace(extract.REC_MAGIC + bytes.fromhex("c001"),
                                  extract.REC_MAGIC + bytes.fromhex("0000")).replace(
                                      extract.REC_MAGIC + bytes.fromhex("e003"),
                                      extract.REC_MAGIC + bytes.fromhex("0000"))
        with mock.patch.object(extract, "load_stream", return_value=unknown):
            status, _, data = self._json("GET", base + f"/custom-inspect?round=2&revision={revision}")
            self.assertEqual(status, 200)
            self.assertEqual(data["ticks"], [7, 1000])
            self.assertEqual(data["actors"], [])

    def test_redecode_rejects_the_previous_replay_revision(self):
        directory, base = self._custom_match()
        status, _, before = self._json("POST", base + "/decode")
        self.assertEqual(status, 200)
        old = before["rounds"][1]["inspectionRevision"]
        path = directory / "R02.rec"
        path.write_bytes(path.read_bytes() + b"\n")
        status, _, after = self._json("POST", base + "/decode")
        self.assertEqual(status, 200)
        new = after["rounds"][1]["inspectionRevision"]
        self.assertNotEqual(old, new)
        route = base + "/custom-inspect?round=2&revision="
        with mock.patch.object(extract, "load_stream", return_value=self._pose_stream()) as load:
            self.assertEqual(self._json("GET", route + old)[0], 409)
            load.assert_not_called()
            self.assertEqual(self._json("GET", route + new)[0], 200)


class ParserWindowTest(unittest.TestCase):
    def test_parser_runs_without_a_console_window(self):
        import subprocess
        from unittest import mock
        with tempfile.TemporaryDirectory() as tmp:
            parser = Path(tmp) / "r6d.exe"
            parser.write_bytes(b"")
            replay = Path(tmp) / "R01.rec"
            replay.write_bytes(b"x")
            library = server.ReplayLibrary(Path(tmp), parser=parser, cache_dir=Path(tmp) / "c")
            calls = []

            class FakeParser:
                returncode = 0

                def __init__(self, command, **kwargs):
                    calls.append(kwargs)

                def __enter__(self):
                    return self

                def __exit__(self, *exc):
                    return False

                def communicate(self, timeout=None):
                    return b"{}", b""

            item = server.ReplayFile(name="R01.rec", path=replay, size=1, mtime_ns=0)
            with mock.patch.object(server.subprocess, "Popen", FakeParser):
                library._parse(item)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["creationflags"], server.NO_WINDOW_FLAGS)
        self.assertIs(calls[0]["stdin"], subprocess.DEVNULL)
        if os.name == "nt":
            self.assertTrue(server.NO_WINDOW_FLAGS & subprocess.CREATE_NO_WINDOW)


class ParserProcessTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        parser = root / "slow_parser.py"
        parser.write_text("import time\ntime.sleep(60)\n", encoding="utf-8")
        replay = root / "R01.rec"
        replay.write_bytes(b"x")
        self.item = server.ReplayFile(name="R01.rec", path=replay, size=1, mtime_ns=0)
        self.library = server.ReplayLibrary(root, parser=parser, cache_dir=root / "c")

    def test_a_parser_past_its_timeout_is_killed_and_forgotten(self):
        with self.assertRaises(server.ApiError) as caught:
            self.library._parse(self.item, timeout=0.3)
        self.assertEqual(caught.exception.status, 504)
        self.assertEqual(self.library._parser_processes, set())

    def test_closing_kills_a_running_parser_and_starts_no_other(self):
        outcome = []

        def run():
            try:
                self.library._parse(self.item)
            except server.ApiError as exc:
                outcome.append(exc.status)

        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        deadline = time.monotonic() + 10
        while not self.library._parser_processes and time.monotonic() < deadline:
            time.sleep(0.01)
        process, = self.library._parser_processes
        self.assertEqual(self.library.close_parsers(), 0)
        self.assertIsNotNone(process.poll())
        thread.join(timeout=10)
        self.assertEqual(outcome, [503])  # not reported as a parser failure
        with mock.patch.object(server.subprocess, "Popen") as popen:
            with self.assertRaises(server.ApiError):
                self.library._parse(self.item)
        popen.assert_not_called()


class PathSafetyTest(unittest.TestCase):
    def test_within_rejects_siblings_and_accepts_descendants(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "root"
            (root / "match").mkdir(parents=True)
            sibling = Path(tmp) / "root-sibling"
            sibling.mkdir()
            self.assertTrue(server._within(root, root / "match" / "R01.rec"))
            self.assertFalse(server._within(root, sibling))
            self.assertFalse(server._within(root, Path(tmp)))
            self.assertTrue(server._within(root, root))

    def test_within_is_case_insensitive_on_windows(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "RootDir"
            child = root / "child"
            child.mkdir(parents=True)
            if os.name == "nt":
                self.assertTrue(server._within(root, Path(str(child).upper())))
            else:
                self.assertTrue(server._within(root, child))


if __name__ == "__main__":
    unittest.main()


class DisplayMapNameTest(unittest.TestCase):
    def test_numeric_map_ids_use_the_identified_title(self):
        self.assertEqual(server._display_map_name("Map(419965653950)"), "Calypso Casino")
        self.assertEqual(server._display_map_name("Map(447445273533)"), "Stadium Alpha")
        self.assertEqual(server._display_map_name("Map(441825219764)"), "Outback")
        self.assertEqual(server._display_map_name("Map(409325881472)"), "Villa")
        self.assertEqual(server._display_map_name("Map(398899676157)"), "Fortress")
        self.assertEqual(server._display_map_name("ClubHouseY10"), "Clubhouse")
        self.assertEqual(server._display_map_name("Map(1)"), "Map(1)")
        # An unlisted build suffix is named like the UI does, without selecting geometry.
        self.assertEqual(server._display_map_name("TowerY11"), "Tower")
        self.assertIsNone(server.map3d.slug_for_native("TowerY11"))
        self.assertEqual(server._display_map_name("HouseboatY11"), "HouseboatY11")
        self.assertIsNone(server._display_map_name(None))
