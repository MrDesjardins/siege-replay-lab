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
        self.errors: list[tuple[str, str]] = []

    def list_matches(self):
        return [{"match_id": key, "fingerprint": value}
                for key, value in self.fingerprints.items()]

    def fingerprint(self, match_id):
        return self.fingerprints.get(match_id)

    def record_import_error(self, match_id, name, error):
        self.errors.append((match_id, error))

    def players(self):
        return []

    def last_errors(self):
        return []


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
        def import_match(match, force=False):
            self.calls.append(match.id)
            self.store.fingerprints[match.id] = self.aim._fingerprint(match)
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

        def import_match(match, force=False):
            self.calls.append(match.id)
            if match.id == first.id:
                entered.set()
                if not release.wait(5):
                    raise AssertionError("test did not release the import")
            self.store.fingerprints[match.id] = self.aim._fingerprint(match)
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
        def failing(match, force=False):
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
        fingerprint = self.aim._fingerprint(self.match)
        self.aim._failed[self.match.id] = (fingerprint, "parser boom")
        with self.assertRaises(server.ApiError) as raised:
            self.aim.start_import({"matches": [self.match.id], "auto": True})
        self.assertEqual(raised.exception.status, 409)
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

        def import_match(match, force=False):
            self.calls.append(self.aim._fingerprint(match))
            if match.files[0].mtime_ns == 1000:
                entered.set()
                if not release.wait(5):
                    raise AssertionError("test did not release the import")
            self.store.fingerprints[match.id] = self.aim._fingerprint(match)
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
        self.store.fingerprints[r1.id] = self.aim._fingerprint(full)
        self._succeeding()

        self.aim._process([r1], False)
        self.assertEqual(self.calls, [], "a stale one-round snapshot must not replace a two-round index")

    def test_stale_queued_error_is_not_recorded_after_files_return(self):
        old = _match("Match-A", mtime_ns=1000)
        changed = _match("Match-A", mtime_ns=2000)
        current = [changed]
        self.library.matches = lambda: list(current)

        def failing(match, force=False):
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

    def _import(self, match, force=False):
        self.captured.append(tuple(item.name for item in match.files))
        self.store.fingerprints[match.id] = self.aim._fingerprint(match)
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
