"""HTTP tests for the aim hub routes (docs/AIM_API.md section 2).

Run with ``python -m unittest -v test_server_aim``.  Uses the fake r6-dissect
parser from ``test_server`` and a stub native builder that returns a synthetic
full-rate payload, so no replay or r6d.exe is touched.
"""

import json
import os
import socket
import sys
import tempfile
import threading
import types
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import server
from aim_store import AimStore
from test_aim_engine import synthetic_payload
from test_server import FAKE_PARSER, round_payload


class AimServerTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        self.root = self.temp / "root"
        self.root.mkdir()
        self.parser = self.temp / "fake_parser.py"
        self.parser.write_text(FAKE_PARSER, encoding="utf-8")
        for name in ("Match-2026-12-01_19-28-07-1", "Match-2026-12-02_20-00-00-1"):
            directory = self.root / name
            directory.mkdir()
            (directory / "R01.rec").write_bytes(b"R6REC R01")
            (directory / "R01.json").write_text(json.dumps(round_payload(1, site="1F Test")),
                                                encoding="utf-8")
        self.builder_calls = []
        self.fail_for = set()
        self.map_name = None
        self.library = server.ReplayLibrary(self.root, parser=self.parser, cache_dir=self.temp / "cache")
        self.db = self.temp / "aim.sqlite"
        self.aim = server.AimService(self.library, self.db, native_builder=self._builder)
        self.addCleanup(self.aim.store.close)
        self.srv = server.create_server("127.0.0.1", 0, self.library, None, self.aim)
        self.srv.quiet = True
        thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self._close, thread)
        self.port = self.srv.server_address[1]
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def _close(self, thread):
        self.srv.shutdown()
        self.srv.server_close()
        thread.join(timeout=5)

    def _builder(self, directory, raw_rounds, **kwargs):
        self.builder_calls.append((Path(directory).name, kwargs.get("rate")))
        if Path(directory).name in self.fail_for:
            raise RuntimeError("synthetic decode failure")
        self.assertTrue(raw_rounds and raw_rounds[0]["players"])
        payload = synthetic_payload()
        if self.map_name:
            raw_rounds[0]["map"] = {"name": self.map_name}
        return payload

    def request(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, method=method,
                                     headers={"Content-Type": "application/json"} if data else {})
        try:
            with self.opener.open(req, timeout=20) as response:
                return response.status, json.loads(response.read() or b"null")
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read() or b"null")

    def import_all(self, **extra):
        status, body = self.request("POST", "/api/aim/import", dict({"all": True}, **extra))
        self.assertEqual(status, 202, body)
        self.aim.wait(20)
        return body

    # -- status and import ---------------------------------------------------

    def test_status_before_import(self):
        status, body = self.request("GET", "/api/aim/status")
        self.assertEqual(status, 200)
        self.assertEqual(body["matchesInRoot"], 2)
        self.assertEqual(body["matchesStored"], 0)
        self.assertFalse(body["importing"])
        self.assertEqual(body["players"], [])
        self.assertIsNone(body["defaultPlayer"])
        self.assertEqual(set(body["progress"]) >= {"done", "total", "current", "errors"}, True)

    def test_import_all_then_skip_unchanged_then_force(self):
        first = self.import_all()
        self.assertTrue(first["importing"])
        self.assertEqual(first["progress"]["total"], 2)
        status, body = self.request("GET", "/api/aim/status")
        self.assertEqual(body["matchesStored"], 2)
        self.assertEqual(body["progress"]["done"], 2)
        self.assertEqual(body["progress"]["errors"], [])
        self.assertEqual(body["defaultPlayer"], "A")
        a = [p for p in body["players"] if p["name"] == "A"][0]
        self.assertEqual(a, {"name": "A", "matches": 2, "isRecorder": True, "profileId": "p-A", "aliases": []})
        self.assertTrue(all(rate == "full" for _, rate in self.builder_calls))

        self.import_all()
        _, body = self.request("GET", "/api/aim/status")
        self.assertEqual(len(body["progress"]["skipped"]), 2)
        self.assertEqual(len(self.builder_calls), 2)

        self.import_all(force=True)
        _, body = self.request("GET", "/api/aim/status")
        self.assertEqual(len(body["progress"]["imported"]), 2)
        self.assertEqual(len(self.builder_calls), 4)

    def test_library_metadata_requires_a_fresh_index(self):
        self.map_name = "BankY10"
        self.import_all()
        _, body = self.request("GET", "/api/matches")
        item = next(row for row in body["matches"] if row["id"] == self.library.list_matches()[0]["id"])
        self.assertEqual(item["mapName"], "Bank")
        self.assertTrue(item["aimIndexed"])
        self.assertIn("aimValidation", item)
        self.assertFalse(item["aimValidation"]["unverified"])

        (self.root / item["name"] / "R01.rec").write_bytes(b"R6REC R01 replaced")
        _, body = self.request("GET", "/api/matches")
        stale = next(row for row in body["matches"] if row["id"] == item["id"])
        self.assertFalse(stale["aimIndexed"])
        self.assertIsNone(stale["mapName"], "a stale index must not supply gallery headers")
        self.assertNotIn("aimValidation", stale)

    def test_import_selected_and_errors_are_recorded(self):
        matches = self.library.list_matches()
        self.fail_for = {matches[1]["name"]}
        status, _ = self.request("POST", "/api/aim/import",
                                 {"matches": [m["id"] for m in matches]})
        self.assertEqual(status, 202)
        self.aim.wait(20)
        _, body = self.request("GET", "/api/aim/status")
        self.assertEqual(body["matchesStored"], 1)
        self.assertEqual(body["progress"]["errors"],
                         [{"match": matches[1]["name"], "error": "RuntimeError: synthetic decode failure"}])

    def test_import_validation(self):
        self.assertEqual(self.request("POST", "/api/aim/import", {})[0], 400)
        self.assertEqual(self.request("POST", "/api/aim/import", {"matches": "x"})[0], 400)
        self.assertEqual(self.request("POST", "/api/aim/import", {"matches": ["nope"]})[0], 404)
        self.assertEqual(self.request("GET", "/api/aim/import")[0], 405)
        self.assertEqual(self.request("POST", "/api/aim/status")[0], 405)
        self.assertEqual(self.request("GET", "/api/aim/unknown")[0], 404)
        for bad in ("false", 1, None):
            self.assertEqual(self.request("POST", "/api/aim/import", {"all": True, "force": bad})[0], 400)
        self.assertEqual(self.request("GET", "/api/aim/engagements/9223372036854775808"),
                         (404, {"error": "engagement not found"}))

    def test_encoded_api_path_is_subject_to_same_origin_guard(self):
        path = f"http://127.0.0.1:{self.port}/%61pi%2faim/status"
        with self.assertRaises(urllib.error.HTTPError) as context:
            self.opener.open(urllib.request.Request(path, headers={"Origin": "https://example.test"}), timeout=3)
        self.assertEqual(context.exception.code, 403)
        context.exception.close()
        self.assertEqual(self.request("GET", "/%61pi%2faim/status")[0], 200)

    def test_oversized_import_returns_413_before_receiving_body(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=2) as conn:
            conn.sendall(f"POST /api/aim/import HTTP/1.1\r\nHost: localhost\r\nContent-Length: {server.MAX_BODY_BYTES + 1}\r\n\r\n".encode())
            with conn.makefile("rb") as reply:
                data = reply.read()
        self.assertIn(b" 413 ", data)
        self.assertIn(b"Connection: close", data)

    def test_stalled_import_body_returns_timeout(self):
        with mock.patch.object(server.ReplayRequestHandler, "timeout", 0.2):
            with socket.create_connection(("127.0.0.1", self.port), timeout=3) as conn:
                conn.sendall(b"POST /api/aim/import HTTP/1.1\r\nHost: localhost\r\nContent-Length: 50\r\n\r\n{")
                with conn.makefile("rb") as reply:
                    data = reply.read()
        self.assertIn(b" 408 ", data)
        self.assertIn(b"Connection: close", data)

    def test_pending_changed_and_errors_persist_after_another_import_and_reopen(self):
        first, second = self.library.matches()
        self.assertEqual([p["reason"] for p in self.aim.status()["pending"]], ["new", "new"])
        self.import_all()
        self.assertEqual(self.aim.status()["pending"], [])
        first.files[0].path.write_bytes(b"changed")
        self.fail_for.add(first.name)
        self.import_all()
        self.assertEqual(self.aim.status()["pending"], [{"matchId": first.id, "name": first.name, "reason": "changed"}])
        self.request("POST", "/api/aim/import", {"matches": [second.id]})
        self.aim.wait(20)
        self.assertFalse(self.aim.status()["progress"]["errors"])
        with AimStore(self.db) as reopened:
            self.assertEqual(reopened.last_errors()[0]["matchId"], first.id)

    def test_prior_aim_snapshot_version_is_pending_and_reimported_without_force(self):
        with mock.patch.object(self.aim.engine, "ENGINE_VERSION", "aim_engine/5"), \
                mock.patch.object(self.aim.engine, "METRIC_VERSION", "tierA/5"):
            self.import_all()
        self.assertEqual([item["reason"] for item in self.aim.status()["pending"]], ["changed", "changed"])
        self.import_all()
        status = self.aim.status()
        self.assertEqual(status["pending"], [])
        self.assertEqual(len(status["progress"]["imported"]), 2)

    def test_tiera6_index_is_pending_with_same_engine_version(self):
        self.assertEqual(self.aim.engine.METRIC_VERSION, "tierA/9")
        with mock.patch.object(self.aim.engine, "METRIC_VERSION", "tierA/6"):
            self.import_all()
        self.assertEqual([item["reason"] for item in self.aim.status()["pending"]], ["changed", "changed"])

    def test_only_a_manual_import_may_use_decode_workers(self):
        seen = []

        def builder(directory, raw_rounds, **kwargs):
            seen.append(server.native_tracks.decode_workers())
            return self._builder(directory, raw_rounds, **kwargs)

        self.aim.native_builder = builder
        first, second = self.library.matches()
        with mock.patch.dict(os.environ, {server.native_tracks.DECODE_WORKERS_ENV: "4"}):
            # an automatic import can run during a match, so it stays in this process
            self.assertTrue(self.aim.import_match(first, automatic=True))
            self.assertTrue(self.aim.import_match(second))
        self.assertEqual(seen, [1, 4])

    def test_an_import_stopped_by_app_exit_records_no_error(self):
        def builder(directory, raw_rounds, **kwargs):
            self.builder_calls.append(Path(directory).name)
            self.library.begin_close()
            raise server.native_tracks.AppClosing("closing")

        self.aim.native_builder = builder
        matches = self.library.matches()
        with self.aim._state:
            self.aim._begin_batch_locked(matches)
        self.aim._run(matches, False)
        self.assertEqual(len(self.builder_calls), 1)
        self.assertEqual(self.aim.store.last_errors(), [])
        self.assertEqual(self.aim._progress["errors"], [])

    def test_fingerprint_follows_the_sealed_files_actually_parsed(self):
        queued = self.library.matches()[0]          # inventory snapshot taken when queued
        queued.files[0].path.write_bytes(b"R6REC R01 rewritten while queued")
        self.assertTrue(self.aim.import_match(queued))
        stored = self.aim.store.fingerprint(queued.id)
        current = next(m for m in self.library.matches() if m.id == queued.id)
        self.assertNotEqual(stored, self.aim._fingerprint(queued))
        self.assertEqual(stored, self.aim._fingerprint(current))
        self.assertNotIn(queued.id, [p["matchId"] for p in self.aim.status()["pending"]])
        # and an unchanged rerun is skipped
        self.assertFalse(self.aim.import_match(current))

    def test_raw_results_include_untimed_kills(self):
        original = synthetic_payload

        def payload():
            p = original()
            p["rounds"][0]["events"].append({"type": "kill", "killer": "E", "victim": "D", "t": None,
                                             "headshot": None, "feedIndex": 9})
            return p

        with mock.patch(f"{__name__}.synthetic_payload", payload):
            self.import_all()
        match_id = self.library.list_matches()[0]["id"]
        status, body = self.request("GET", f"/api/aim/matches/{match_id}?player=E")
        self.assertEqual(status, 200, body)
        self.assertEqual(body["summary"]["rawKills"], 1)
        status, body = self.request("GET", "/api/aim/overview?player=D")
        self.assertEqual((body["totals"]["rawKills"], body["totals"]["rawDeaths"]), (0, 2))

    def test_missing_zstandard_surfaces_in_status_and_native_route(self):
        match = self.library.matches()[0]
        self.aim.native_builder = server.native_tracks.build_payload
        self.library.decode(match.id)
        with mock.patch.object(server.native_tracks._extract, "zstandard", None):
            status, body = self.request("GET", f"/api/matches/{match.id}/native")
            self.assertEqual(status, 503)
            self.assertIn("pip install -r requirements.txt", body["error"])
            self.import_all()
        self.assertEqual(len(self.aim.status()["lastErrors"]), 2)
        self.assertIn("zstandard", self.aim.status()["lastErrors"][0]["error"])

    def test_native_snapshot_preserves_r02_selection_and_lru_eviction(self):
        for n in range(8):
            directory = self.root / f"extra-{n}"
            directory.mkdir()
            (directory / "R02.rec").write_bytes(b"R6REC R02")
            (directory / "R02.json").write_text(json.dumps(round_payload(2, site="R02 only")), encoding="utf-8")
        calls = []

        def builder(directory, raw_rounds, *, round_pairs, **kwargs):
            self.assertEqual(len(round_pairs), 1)
            rec, metadata = round_pairs[0]
            self.assertEqual(metadata, raw_rounds[0])
            calls.append(directory.name)
            return {"rounds": [{"number": int(rec.stem[1:]), "site": metadata["site"]}]}

        matches = self.library.matches()
        match = next(m for m in matches if m.name == "extra-7")
        (match.directory / "R01.rec").write_bytes(b"R6REC R01")
        (match.directory / "R01.json").write_text(json.dumps(round_payload(1, site="wrong round")), encoding="utf-8")
        with mock.patch.object(server.native_tracks, "build_payload", side_effect=builder):
            self.library.decode(match.id, ["R02.rec"])
            selected = self.library.native(match.id, 2)
            self.assertEqual(selected["active"]["site"], "R02 only")
            for m in matches:
                if m == match:
                    continue
                self.library.decode(m.id)
                self.library.native(m.id)
            self.assertEqual(len(self.library._native), 8)
            self.assertNotIn(match.id, self.library._native)
            self.library.native(match.id)
            self.assertEqual(calls.count(match.name), 2)

    def test_renamed_profiles_resolve_from_names_and_id(self):
        self.import_all()
        first = self.library.matches()[0]
        with self.aim.store._lock, self.aim.store.conn:
            self.aim.store.conn.execute("UPDATE round_players SET player = 'Former A' WHERE profile_id = 'p-A' AND match_id = ?", (first.id,))
            self.aim.store.conn.execute("UPDATE engagements SET player = 'Former A' WHERE player_profile_id = 'p-A' AND match_id = ?", (first.id,))
        user = self.aim.status()["players"][0]
        self.assertEqual(user["aliases"], ["Former A"])
        for identifier in ("A", "Former%20A", "p-A"):
            _, view = self.request("GET", "/api/aim/overview?player=" + identifier)
            self.assertEqual(view["totals"]["matches"], 2)
            self.assertEqual(view["totals"]["kills"], 2)
        _, view = self.request("GET", f"/api/aim/matches/{first.id}?player=p-A")
        self.assertEqual(view["rounds"][0]["engagements"][0]["player"], "Former A")

    def test_concurrent_import_is_rejected(self):
        gate = threading.Event()
        original = self._builder

        def slow(*args, **kwargs):
            gate.wait(10)
            return original(*args, **kwargs)

        self.aim.native_builder = slow
        self.assertEqual(self.request("POST", "/api/aim/import", {"all": True})[0], 202)
        status, body = self.request("POST", "/api/aim/import", {"all": True})
        self.assertEqual(status, 409)
        self.assertIn("already running", body["error"])
        gate.set()
        self.aim.wait(20)

    # -- views ---------------------------------------------------------------

    def test_overview(self):
        self.assertEqual(self.request("GET", "/api/aim/overview")[0], 404)  # nothing imported
        self.import_all()
        status, body = self.request("GET", "/api/aim/overview")
        self.assertEqual(status, 200)
        self.assertEqual(body["player"], "A")
        self.assertEqual(set(body) >= {"player", "totals", "kpis", "bias", "plot", "breakdowns", "focus",
                                       "recent", "locked"}, True)
        self.assertEqual(body["totals"]["matches"], 2)
        self.assertEqual(body["totals"]["kills"], 2)
        duel = body["kpis"][0]
        self.assertEqual(duel["key"], "duel_win")
        self.assertEqual([p["playedAt"] for p in duel["trend"]],
                         ["2026-12-01T19:28:07", "2026-12-02T20:00:00"])
        self.assertEqual(body["recent"][0]["playedAt"], "2026-12-02T20:00:00")
        self.assertEqual(self.request("GET", "/api/aim/overview?player=a")[1]["player"], "A")
        self.assertEqual(self.request("GET", "/api/aim/overview?player=p-A")[1]["totals"]["kills"], 2)
        self.assertEqual(self.request("GET", "/api/aim/overview?player=Nobody")[0], 404)
        self.assertEqual(self.request("GET", "/api/aim/overview?since=2026-02-30")[0], 400)
        self.assertEqual(self.request("GET", "/api/aim/overview?since=cantparse")[0], 400)
        since = self.request("GET", "/api/aim/overview?since=2026-12-02")[1]
        self.assertEqual(since["totals"]["matches"], 1)

    def test_match_and_engagement(self):
        self.import_all()
        match_id = self.library.list_matches()[0]["id"]
        status, body = self.request("GET", f"/api/aim/matches/{match_id}?player=A")
        self.assertEqual(status, 200)
        self.assertEqual(body["match"]["matchId"], match_id)
        self.assertEqual(body["match"]["name"], "Match-2026-12-01_19-28-07-1")
        self.assertEqual(body["player"], "A")
        self.assertIn({"name": "A", "profileId": "p-A"}, body["roster"])
        self.assertEqual(body["rounds"][0]["round"], 1)
        self.assertTrue(body["feedback"])
        eng = body["rounds"][0]["engagements"][0]
        status, detail = self.request("GET", f"/api/aim/engagements/{eng['id']}")
        self.assertEqual(status, 200)
        self.assertEqual(detail["engagement"]["id"], eng["id"])
        self.assertEqual(set(detail) >= {"engagement", "map", "window", "actors", "events", "series"}, True)
        self.assertEqual(detail["actors"][0]["role"], "player")
        self.assertEqual(detail["actors"][0]["track"][0][5:], [None, None])  # no pitch or XYZ provenance in the fixture
        self.assertEqual(next(ev for ev in detail["events"] if ev["t"] == detail["window"]["killT"])["anchorMethod"],
                         "victim_last_sample")
        self.assertIsNone(detail["engagement"]["verticalErrorDeg"])
        self.assertIn("verticalError", detail["series"])

        self.assertEqual(self.request("GET", "/api/aim/matches/nope")[0], 404)
        self.assertEqual(self.request("GET", "/api/aim/engagements/abc")[0], 400)
        self.assertEqual(self.request("GET", "/api/aim/engagements/999999")[0], 404)

    def test_match_read_returns_and_checks_the_index_fingerprint(self):
        self.import_all()
        match_id = self.library.list_matches()[0]["id"]
        status, body = self.request("GET", f"/api/aim/matches/{match_id}?player=A")
        self.assertEqual(status, 200)
        fingerprint = body["fingerprint"]
        self.assertRegex(fingerprint, r"^[0-9a-f]{64}$")
        status, again = self.request(
            "GET", f"/api/aim/matches/{match_id}?player=A&fingerprint={fingerprint}")
        self.assertEqual(status, 200)
        self.assertEqual(again["fingerprint"], fingerprint)
        status, stale = self.request(
            "GET", f"/api/aim/matches/{match_id}?player=A&fingerprint={'0' * 64}")
        self.assertEqual(status, 409)
        self.assertEqual(stale["code"], "aim_stale_index")

    def test_aim_views_use_human_name_and_slug_for_nighthaven(self):
        self.map_name = "NighthavenLabsY10"
        self.import_all()
        _, overview = self.request("GET", "/api/aim/overview?map=Nighthaven%20Labs")
        self.assertEqual(overview["totals"]["matches"], 2)
        item = overview["recent"][0]
        self.assertEqual(item["map"], "nighthaven")
        self.assertEqual(item["mapName"], "Nighthaven Labs")
        self.assertEqual(overview["kpis"][0]["trend"][0]["mapName"], "Nighthaven Labs")
        _, detail = self.request("GET", f"/api/aim/matches/{item['matchId']}")
        self.assertEqual(detail["match"]["mapName"], "Nighthaven Labs")

    # -- map geometry ----------------------------------------------------------

    def test_map3d_missing_module_or_geometry(self):
        self.assertEqual(self.request("GET", "/api/aim/map3d/atlantis")[0], 404)
        with mock.patch.dict(sys.modules, {"map3d": None}):
            status, body = self.request("GET", "/api/aim/map3d/coastline")
        self.assertEqual((status, body), (404, {"error": "map geometry not built"}))
        stub = types.ModuleType("map3d")
        stub.load_map = lambda slug: None
        with mock.patch.dict(sys.modules, {"map3d": stub}):
            self.assertEqual(self.request("GET", "/api/aim/map3d/bank")[0], 404)

    def test_map3d_served_from_module(self):
        stub = types.ModuleType("map3d")
        stub.load_map = lambda slug: {"schema": "map3d/1", "map": slug, "floors": []}
        with mock.patch.dict(sys.modules, {"map3d": stub}):
            status, body = self.request("GET", "/api/aim/map3d/coastline")
        self.assertEqual(status, 200)
        self.assertEqual(body["map"], "coastline")


class AimServiceTests(unittest.TestCase):
    def test_legacy_rows_are_purged_on_start(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "aim.sqlite"
            with AimStore(db) as store:
                store.import_match({"match_id": "old"}, [], [
                    {"round_no": 1, "player": "x", "metric_version": "aim_demo/1"}])
            root = Path(tmp) / "root"
            root.mkdir()
            parser = Path(tmp) / "p.py"
            parser.write_text(FAKE_PARSER, encoding="utf-8")
            library = server.ReplayLibrary(root, parser=parser, cache_dir=Path(tmp) / "cache")
            aim = server.AimService(library, db)
            try:
                self.assertIsNone(aim.store.get_match("old"))
                self.assertEqual(aim.store.query_engagements(None, include_unverified=True), [])
            finally:
                aim.store.close()

    def test_routes_without_aim_service_return_503(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "root"
            root.mkdir()
            parser = Path(tmp) / "p.py"
            parser.write_text(FAKE_PARSER, encoding="utf-8")
            library = server.ReplayLibrary(root, parser=parser, cache_dir=Path(tmp) / "cache")
            srv = server.create_server("127.0.0.1", 0, library, None)
            srv.quiet = True
            thread = threading.Thread(target=srv.serve_forever, daemon=True)
            thread.start()
            try:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    opener.open(f"http://127.0.0.1:{srv.server_address[1]}/api/aim/status", timeout=10)
                self.assertEqual(ctx.exception.code, 503)
                ctx.exception.close()
            finally:
                srv.shutdown()
                srv.server_close()
                thread.join(timeout=5)


if __name__ == "__main__":
    unittest.main()
