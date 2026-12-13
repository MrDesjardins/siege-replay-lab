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
        self.assertEqual(self.aim.live_round(self.match, {}), {"state": "indexed"})
        self.aim.wait(5)
        self.assertEqual(self.calls, [])

    def test_a_new_revision_is_imported_once_then_reported_indexed(self):
        self._succeeding()
        self.assertEqual(self.aim.live_round(self.match, {}), {"state": "importing"})
        self.aim.wait(5)
        self.assertEqual(self.calls, [self.match.id])
        self.assertEqual(self.aim.live_round(self.match, {}), {"state": "indexed"})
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

        self.assertEqual(self.aim.live_round(first, {}), {"state": "importing"})
        self.assertTrue(entered.wait(5))
        self.assertEqual(self.aim.live_round(second, {}), {"state": "queued"})
        self.assertEqual(self.aim.live_round(second, {}), {"state": "queued"})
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

        self.assertEqual(self.aim.live_round(self.match, {}), {"state": "importing"})
        self.aim.wait(5)
        failed = self.aim.live_round(self.match, {})
        self.assertEqual(failed["state"], "failed")
        self.assertIn("parser boom", failed["reason"])
        self.assertEqual(len(self.calls), 1, "the same fingerprint must not retry")

        changed = _match(mtime_ns=2000)
        self.assertEqual(self.aim.live_round(changed, {}), {"state": "importing"})
        self.aim.wait(5)
        self.assertEqual(len(self.calls), 2, "a new revision retries once")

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
        self.aim.import_match = self._import
        container = mock.patch.object(server, "_live_container_complete", return_value=True)
        container.start()
        self.addCleanup(container.stop)

    def _import(self, match, force=False):
        self.store.fingerprints[match.id] = self.aim._fingerprint(match)
        return True

    def test_live_review_reports_importing_then_indexed(self):
        first = self.library.live_review()
        self.assertEqual(first["state"], "ready")
        self.assertEqual(first["aim"], {"state": "importing"})
        self.aim.wait(5)
        second = self.library.live_review()
        self.assertEqual(second["aim"], {"state": "indexed"})
        self.assertEqual(second["source"] if "source" in second else None, None)


if __name__ == "__main__":
    unittest.main()
