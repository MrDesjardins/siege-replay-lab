"""Live Review's automatic Aim import scheduling.

Run with ``python -m unittest -v test_live_index``. The scheduling tests use a
fake store and a stubbed ``import_match`` so no replay or r6d.exe is touched.
The response test exercises the real Live Review read with the same fake store.
"""

import json
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import server
from test_server import FAKE_PARSER, round_payload


class FakeStore:
    """Only what AimService's scheduling path touches."""

    def __init__(self):
        self.fingerprints: dict[str, str | None] = {}
        self.stamps: dict[str, dict[str, tuple[int, int]]] = {}
        self.errors: list[tuple[str, str]] = []

    def list_matches(self):
        return [{"match_id": key, "fingerprint": value}
                for key, value in self.fingerprints.items()]

    def fingerprint(self, match_id):
        return self.fingerprints.get(match_id)

    def file_stamps(self, match_id):
        return self.stamps.get(match_id)

    def record_import_error(self, match_id, name, error):
        self.errors.append((match_id, error))

    def players(self):
        return []

    def last_errors(self):
        return []


def _record(store, match, fingerprint):
    store.fingerprints[match.id] = fingerprint
    store.stamps[match.id] = {item.name: (item.size, item.mtime_ns)
                              for item in match.files}


def _match(name="Match-A", *, mtime_ns=1000, size=10):
    directory = Path("C:/fake") / name
    files = (server.ReplayFile("R01.rec", directory / "R01.rec", size, mtime_ns),)
    return server.Match(id=name.lower(), name=name, directory=directory, files=files)


class LiveIndexSchedulingTest(unittest.TestCase):
    def setUp(self):
        self.store = FakeStore()
        self.library = type("FakeLibrary", (), {"parser_ok": True, "cache_dir": Path(".")})()
        self.aim = server.AimService(self.library, ":memory:", store=self.store)
        self.match = _match()
        self.calls: list[str] = []

    def _succeeding(self):
        def import_match(match, force=False, *, automatic=False):
            self.calls.append(match.id)
            _record(self.store, match, self.aim._fingerprint(match))
            return True
        self.aim.import_match = import_match

    def test_fresh_match_is_not_imported(self):
        self._succeeding()
        self.aim._indexed[self.match.id] = self.aim._fingerprint(self.match)
        state = self.aim.live_round(self.match, {})
        self.assertEqual(state["state"], "indexed")
        self.assertEqual(state["fingerprint"], self.aim._fingerprint(self.match))
        self.aim.wait(5)
        self.assertEqual(self.calls, [])

    def test_a_new_revision_is_imported_once_then_reported_indexed(self):
        self._succeeding()
        self.assertEqual(self.aim.live_round(self.match, {})["state"], "importing")
        self.aim.wait(5)
        self.assertEqual(self.calls, [self.match.id])
        state = self.aim.live_round(self.match, {})
        self.assertEqual(state["state"], "indexed")
        self.assertEqual(state["fingerprint"], self.aim._fingerprint(self.match))
        self.aim.wait(5)
        self.assertEqual(self.calls, [self.match.id], "a fresh match must not import again")

    def test_a_running_import_queues_each_match_once(self):
        first = _match("Match-A")
        second = _match("Match-B")
        entered = threading.Event()
        release = threading.Event()

        def import_match(match, force=False, *, automatic=False):
            self.calls.append(match.id)
            if match.id == first.id:
                entered.set()
                if not release.wait(5):
                    raise AssertionError("test did not release the import")
            _record(self.store, match, self.aim._fingerprint(match))
            return True
        self.aim.import_match = import_match

        self.assertEqual(self.aim.live_round(first, {})["state"], "importing")
        self.assertTrue(entered.wait(5))
        self.assertEqual(self.aim.live_round(second, {})["state"], "queued")
        self.assertEqual(self.aim.live_round(second, {})["state"], "queued")
        self.assertEqual(self.calls, [first.id])
        release.set()
        self.aim.wait(5)
        self.assertEqual(self.calls, [first.id, second.id])

    def test_failure_is_not_retried_until_the_fingerprint_changes(self):
        def failing(match, force=False, *, automatic=False):
            self.calls.append(match.id)
            raise RuntimeError("parser boom")
        self.aim.import_match = failing
        quiet = mock.patch.object(server.traceback, "print_exc")
        quiet.start()
        self.addCleanup(quiet.stop)

        self.assertEqual(self.aim.live_round(self.match, {})["state"], "importing")
        self.aim.wait(5)
        failed = self.aim.live_round(self.match, {})
        self.assertEqual(failed["state"], "failed")
        self.assertIn("parser boom", failed["reason"])
        self.assertEqual(len(self.calls), 1, "the same fingerprint must not retry")

        changed = _match(mtime_ns=2000)
        self.assertEqual(self.aim.live_round(changed, {})["state"], "importing")
        self.aim.wait(5)
        self.assertEqual(len(self.calls), 2, "a new revision retries once")

    def test_automatic_import_refuses_a_failed_fingerprint(self):
        self.library.matches = lambda: [self.match]
        self.library.live_verified_files = lambda match: match.files
        fingerprint = self.aim._fingerprint(self.match)
        self.aim._failed[self.match.id] = {"fingerprint": fingerprint, "reason": "parser boom",
                                            "files": ["R01.rec"], "name": self.match.name}
        with self.assertRaises(server.ApiError) as raised:
            self.aim.start_import({"matches": [self.match.id], "auto": True})
        self.assertEqual(raised.exception.status, 409)
        self.assertEqual(raised.exception.extra["code"], "aim_auto_failed")
        self.assertIn("parser boom", raised.exception.message)
        self.assertFalse(self.aim._importing)

        self._succeeding()
        self.aim.start_import({"matches": [self.match.id]})
        self.aim.wait(5)
        self.assertEqual(self.calls, [self.match.id], "an explicit retry still runs")
        self.assertNotIn(self.match.id, self.aim._failed)

    def test_thread_start_failure_rolls_back_and_reports_failed(self):
        self.library.matches = lambda: [self.match]
        with mock.patch.object(server.threading.Thread, "start", side_effect=RuntimeError("no thread")):
            state = self.aim.live_round(self.match, {})
        self.assertEqual(state["state"], "failed")
        self.assertIn("no thread", state["reason"])
        self.assertFalse(self.aim._importing)
        self.assertEqual(self.aim._running, {})
        self.assertEqual(self.aim._queued, {})

        self._succeeding()
        self.aim.start_import({"matches": [self.match.id]})
        self.aim.wait(5)
        self.assertEqual(self.calls, [self.match.id], "the service is usable after rollback")

    def test_newer_revision_is_imported_after_a_running_one(self):
        first = _match("Match-A", mtime_ns=1000)
        second = _match("Match-A", mtime_ns=2000)
        library_matches = [first]
        self.library.matches = lambda: list(library_matches)
        entered = threading.Event()
        release = threading.Event()

        def import_match(match, force=False, *, automatic=False):
            self.calls.append(self.aim._fingerprint(match))
            if match.files[0].mtime_ns == 1000:
                entered.set()
                if not release.wait(5):
                    raise AssertionError("test did not release the import")
            _record(self.store, match, self.aim._fingerprint(match))
            return True
        self.aim.import_match = import_match

        self.assertEqual(self.aim.live_round(first, {})["state"], "importing")
        self.assertTrue(entered.wait(5))
        library_matches[:] = [second]
        self.assertEqual(self.aim.live_round(second, {})["state"], "queued")
        release.set()
        self.aim.wait(5)
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(self.calls[-1], self.aim._fingerprint(second))
        state = self.aim.live_round(second, {})
        self.assertEqual(state["state"], "indexed")
        self.assertEqual(state["fingerprint"], self.aim._fingerprint(second))

    def test_queued_live_item_does_not_replace_a_newer_full_index(self):
        r1 = _match("Match-A", mtime_ns=1000)
        r2_file = server.ReplayFile("R02.rec", r1.directory / "R02.rec", 20, 2000)
        full = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                            files=(r1.files[0], r2_file))
        self.library.matches = lambda: [full]
        _record(self.store, full, self.aim._fingerprint(full))
        self._succeeding()

        self.aim._process([r1], False, True)
        self.assertEqual(self.calls, [], "a stale one-round snapshot must not replace a two-round index")
        self.assertEqual(self.store.fingerprints[r1.id], self.aim._fingerprint(full),
                         "the two-round index must remain stored")

        # A watcher snapshot with only R01 while R03 is still settling must not
        # drop R02 from the index after the wider import finished.
        r3_file = server.ReplayFile("R03.rec", r1.directory / "R03.rec", 30, 3000)
        current = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                               files=(r1.files[0], r2_file, r3_file))
        self.library.matches = lambda: [current]
        self.aim._process([r1], False, True)
        self.assertEqual(self.calls, [], "a narrower automatic job is already covered")
        self.assertEqual(self.store.fingerprints[r1.id], self.aim._fingerprint(full))

    def test_running_full_import_keeps_r02_when_a_narrow_snapshot_was_queued(self):
        r1 = _match("Match-A", mtime_ns=1000)
        r2 = server.ReplayFile("R02.rec", r1.directory / "R02.rec", 20, 2000)
        full = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                            files=(r1.files[0], r2))
        r3 = server.ReplayFile("R03.rec", r1.directory / "R03.rec", 30, 3000)
        current = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                               files=(r1.files[0], r2, r3))
        self.library.matches = lambda: [current]
        self.library.live_verified_files = lambda match: (r1.files[0], r2)
        narrow = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                              files=(r1.files[0],))
        entered = threading.Event()
        release = threading.Event()
        imported: list[tuple[str, ...]] = []

        def import_match(match, force=False, *, automatic=False):
            imported.append(tuple(item.name for item in match.files))
            entered.set()
            if not release.wait(5):
                raise AssertionError("test did not release the import")
            _record(self.store, full, self.aim._fingerprint(full))
            return True
        self.aim.import_match = import_match

        self.assertEqual(self.aim.live_round(full, {})["state"], "importing")
        self.assertTrue(entered.wait(5))
        self.assertEqual(self.aim.live_round(narrow, {})["state"], "queued")
        release.set()
        self.aim.wait(5)

        self.assertEqual(imported, [("R01.rec", "R02.rec")],
                         "the queued R01-only snapshot must not be imported")
        self.assertEqual(self.store.fingerprints[r1.id], self.aim._fingerprint(full),
                         "R02 must remain indexed")

    def test_stale_queued_error_is_not_recorded_after_files_return(self):
        old = _match("Match-A", mtime_ns=1000)
        changed = _match("Match-A", mtime_ns=2000)
        current = [changed]
        self.library.matches = lambda: list(current)

        def failing(match, force=False, *, automatic=False):
            self.calls.append(match.id)
            # The file returns to the already-indexed revision mid-import.
            current[:] = [old]
            self.store.fingerprints[old.id] = self.aim._fingerprint(old)
            raise RuntimeError("boom")
        self.aim.import_match = failing
        quiet = mock.patch.object(server.traceback, "print_exc")
        quiet.start()
        self.addCleanup(quiet.stop)

        self.aim._process([changed], False)
        self.assertEqual(self.calls, [changed.id])
        self.assertEqual(self.store.errors, [])
        self.assertNotIn(old.id, self.aim._failed)

    def test_readiness_uses_coverage_for_a_narrower_live_scope(self):
        r1 = _match("Match-A", mtime_ns=1000)
        r2 = server.ReplayFile("R02.rec", r1.directory / "R02.rec", 20, 2000)
        full = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                            files=(r1.files[0], r2))
        scope = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                             files=(r1.files[0],))
        self.library.matches = lambda: [full]
        self.library.live_verified_files = lambda match: (r1.files[0],)
        self._succeeding()
        self.aim._process([full], False, True)
        self.assertEqual(self.calls, [r1.id])

        first = self.aim.live_round(scope, {})
        second = self.aim.live_round(scope, {})
        self.assertEqual((first["state"], second["state"]), ("indexed", "indexed"))
        self.assertEqual(self.aim.status()["pending"], [])
        self.aim.wait(2)
        self.assertEqual(self.calls, [r1.id], "no skipped batch should loop")

    def test_automatic_import_fails_closed_without_a_verified_scope(self):
        self.library.matches = lambda: [self.match]
        self.library.live_verified_files = lambda match: ()
        with self.assertRaises(server.ApiError) as raised:
            self.aim.start_import({"matches": [self.match.id], "auto": True})
        self.assertEqual(raised.exception.status, 409)
        self.assertEqual(raised.exception.extra["code"], "aim_auto_unverified")
        self.assertFalse(self.aim._importing)
        self.assertEqual(self.calls, [])

    def test_busy_import_names_the_busy_kind(self):
        self.library.matches = lambda: [self.match]
        self.aim._importing = True
        with self.assertRaises(server.ApiError) as raised:
            self.aim.start_import({"matches": [self.match.id]})
        self.assertEqual(raised.exception.status, 409)
        self.assertEqual(raised.exception.extra["code"], "aim_busy")

    def test_manual_import_accepts_an_explicit_file_scope(self):
        r1 = _match("Match-A", mtime_ns=1000)
        r2 = server.ReplayFile("R02.rec", r1.directory / "R02.rec", 20, 2000)
        full = server.Match(id=r1.id, name=r1.name, directory=r1.directory,
                            files=(r1.files[0], r2))
        self.library.matches = lambda: [full]
        self.library._select = lambda match, names: [item for item in match.files
                                                     if item.name in names]
        captured: list[tuple[str, ...]] = []

        def import_match(match, force=False, *, automatic=False):
            captured.append(tuple(item.name for item in match.files))
            _record(self.store, match, self.aim._fingerprint(match))
            return True
        self.aim.import_match = import_match

        self.aim.start_import({"matches": [full.id], "files": ["R02.rec"]})
        self.aim.wait(5)
        self.assertEqual(captured, [("R02.rec",)])

    def test_forced_rebuild_failure_is_an_error_not_a_skip(self):
        r1 = _match("Match-A", mtime_ns=1000)
        _record(self.store, r1, self.aim._fingerprint(r1))
        self.library.matches = lambda: [r1]

        def failing(match, force=False, *, automatic=False):
            self.calls.append(match.id)
            raise RuntimeError("rebuild boom")
        self.aim.import_match = failing
        quiet = mock.patch.object(server.traceback, "print_exc")
        quiet.start()
        self.addCleanup(quiet.stop)

        self.aim._process([r1], True)
        self.assertEqual(self.calls, [r1.id])
        self.assertEqual(self.store.errors, [(r1.id, "RuntimeError: rebuild boom")])
        self.assertIn({"match": r1.name, "error": "RuntimeError: rebuild boom"},
                      self.aim.status()["progress"]["errors"])
        self.assertEqual(self.store.fingerprints[r1.id], self.aim._fingerprint(r1),
                         "the old index stays intact")

    def test_stale_verified_stamp_aborts_without_publishing(self):
        library = type("StampLibrary", (), {
            "parser_ok": True, "cache_dir": Path("."),
            "matches": lambda self: [self._match],
            "live_verified_files": lambda self, match: match.files,
            "parse_match": lambda self, match, *, expected=None: (
                (_ for _ in ()).throw(server._StaleRevision("changed"))),
        })()
        library._match = self.match
        aim = server.AimService(library, ":memory:", store=FakeStore())
        aim._process([self.match], False, True)
        self.assertEqual(aim.status()["progress"]["skipped"], [self.match.name])
        self.assertEqual(aim.status()["progress"]["errors"], [])
        self.assertIsNone(aim.store.fingerprint(self.match.id))

    def test_parse_match_rejects_a_changed_verified_stamp(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "root"
            match_dir = root / "Match-2026-12-12_20-00-00-1"
            match_dir.mkdir(parents=True)
            (match_dir / "R01.rec").write_bytes(b"R6REC R01")
            parser = Path(temp) / "parser.py"
            parser.write_text(FAKE_PARSER, encoding="utf-8")
            library = server.ReplayLibrary(root, parser=parser, cache_dir=Path(temp) / "cache")
            match = library.matches()[0]
            item = match.files[0]
            expected = {item.name.casefold(): (item.size, item.mtime_ns + 1)}
            with self.assertRaises(server._StaleRevision):
                library.parse_match(match, expected=expected)

    def test_missing_parser_is_unavailable_without_scheduling(self):
        self._succeeding()
        self.library.parser_ok = False
        state = self.aim.live_round(self.match, {})
        self.assertEqual(state["state"], "unavailable")
        self.assertIn("parser", state["reason"].lower())
        self.aim.wait(5)
        self.assertEqual(self.calls, [])


class LiveIndexResponseTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        self.root = self.temp / "root"
        self.root.mkdir()
        parser = self.temp / "fake_parser.py"
        parser.write_text(FAKE_PARSER, encoding="utf-8")
        match_dir = self.root / "Match-2026-12-12_20-00-00-1"
        match_dir.mkdir()
        (match_dir / "R01.rec").write_bytes(b"R6REC R01")
        (match_dir / "R01.json").write_text(json.dumps(round_payload(1, site="1F Test")),
                                            encoding="utf-8")
        stamp = time.time() - 60
        os.utime(match_dir / "R01.rec", (stamp, stamp))
        self.library = server.ReplayLibrary(self.root, parser=parser, cache_dir=self.temp / "cache")
        self.store = FakeStore()
        self.aim = server.AimService(self.library, ":memory:", store=self.store)
        self.library.live_index = self.aim.live_round
        self.captured: list[tuple[str, ...]] = []
        self.aim.import_match = self._import
        container = mock.patch.object(server, "_live_container_complete", return_value=True)
        container.start()
        self.addCleanup(container.stop)

    def _import(self, match, force=False, *, automatic=False):
        self.captured.append(tuple(item.name for item in match.files))
        _record(self.store, match, self.aim._fingerprint(match))
        return True

    def test_live_review_reports_importing_then_indexed(self):
        first = self.library.live_review()
        self.assertEqual(first["state"], "ready")
        self.assertEqual(first["aim"]["state"], "importing")
        self.assertRegex(first["aim"]["fingerprint"], r"^[0-9a-f]{64}$")
        self.aim.wait(5)
        second = self.library.live_review()
        self.assertEqual(second["aim"]["state"], "indexed")
        self.assertEqual(second["aim"]["fingerprint"], first["aim"]["fingerprint"])
        self.assertEqual(second["source"] if "source" in second else None, None)

    def test_readable_round_with_settling_sibling_indexes_only_the_readable_file(self):
        match_dir = self.root / "Match-2026-12-12_20-00-00-1"
        sibling = match_dir / "R02.rec"
        sibling.write_bytes(b"")  # zero-byte: still saving
        first = self.library.live_review()
        self.assertEqual(first["state"], "settling")
        self.assertEqual(first["round"]["file"], "R01.rec")
        self.assertEqual(first["aim"]["state"], "importing")
        self.aim.wait(5)
        self.assertEqual(self.captured, [("R01.rec",)],
                         "a settling sibling must never reach the parser")
        self.assertEqual(self.library.live_review()["aim"]["state"], "indexed")
        # Readiness for the displayed round uses the same readable scope, so a
        # settling sibling does not keep the match pending.
        self.assertEqual(self.aim.status()["pending"], [])

        sibling.write_bytes(b"R6REC R02")
        (match_dir / "R02.json").write_text(
            json.dumps(round_payload(2, site="2F Test", score=(0, 1))), encoding="utf-8")
        old = time.time() - 60
        os.utime(sibling, (old, old))
        third = self.library.live_review()
        self.assertEqual(third["round"]["file"], "R02.rec")
        self.assertEqual(third["aim"]["state"], "importing")
        self.aim.wait(5)
        self.assertEqual(self.captured[-1], ("R01.rec", "R02.rec"))
        self.assertEqual(self.library.live_review()["aim"]["state"], "indexed")

    def test_no_round_response_still_reports_aim(self):
        empty = self.temp / "empty"
        empty.mkdir()
        library = server.ReplayLibrary(empty, parser=self.temp / "fake_parser.py",
                                       cache_dir=self.temp / "empty-cache")
        aim = server.AimService(library, ":memory:", store=FakeStore())
        library.live_index = aim.live_round
        result = library.live_review()
        self.assertEqual(result["state"], "waiting")
        self.assertEqual(result["aim"]["state"], "unavailable")
        self.assertIn("No readable round", result["aim"]["reason"])

    def test_stale_source_response_still_reports_aim(self):
        first = self.library.live_review()
        self.assertEqual(first["aim"]["state"], "importing")
        self.aim.wait(5)
        (self.root / "Match-2026-12-12_20-00-00-1" / "R01.rec").unlink()
        stale = self.library.live_review()
        self.assertEqual(stale["source"]["state"], "removed")
        self.assertEqual(stale["aim"]["state"], "unavailable")
        self.assertIn("no longer current", stale["aim"]["reason"])

    def test_concurrent_poll_keeps_the_aim_state(self):
        first = self.library.live_review()
        self.assertEqual(first["aim"]["state"], "importing")
        self.library._live_lock.acquire()
        try:
            concurrent = self.library.live_review()
        finally:
            self.library._live_lock.release()
        self.assertEqual(concurrent["state"], "checking")
        self.assertEqual(concurrent["aim"]["state"], "importing")


if __name__ == "__main__":
    unittest.main()
