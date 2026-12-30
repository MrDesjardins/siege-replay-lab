"""Background review-decode queue and lock-safe decode tests.

Run with ``python -m unittest -v test_decode_queue``. These use a temporary
replay root and a small gate-able parser; no saved replay or r6d.exe is used.
"""

import json
import shutil
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import server
from test_server import ServerTestBase, round_payload

QUEUE_PARSER = '''
import json
import os
import pathlib
import sys
import time

record = pathlib.Path(sys.argv[-1])
base = pathlib.Path(__file__).parent
log = base / "calls.log"
# Parsers can run side by side, and Windows appends are not atomic.
lock = log.with_name("calls.lock")
while True:
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        break
    except OSError:
        time.sleep(0.005)
with log.open("a", encoding="utf-8") as handle:
    handle.write(record.parent.name + "/" + record.name + "\\n")
os.close(fd)
os.remove(lock)
hold = base / "hold"
if hold.exists():
    target = hold.read_text(encoding="utf-8").strip()
    if record.parent.name + "/" + record.name == target:
        release = base / "release"
        deadline = time.time() + 15
        while not release.exists() and time.time() < deadline:
            time.sleep(0.02)
sys.stdout.write(record.with_suffix(".json").read_text(encoding="utf-8"))
'''

ROOT_SWITCH_PARSER = '''
import json
import os
import pathlib
import sys
import time

record = pathlib.Path(sys.argv[-1])
base = pathlib.Path(__file__).parent
root = record.parent.parent
key = root.name + "/" + record.parent.name + "/" + record.name
log = base / "calls.log"
# Parsers can run side by side, and Windows appends are not atomic.
lock = log.with_name("calls.lock")
while True:
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        break
    except OSError:
        time.sleep(0.005)
with log.open("a", encoding="utf-8") as handle:
    handle.write(key + "\\n")
os.close(fd)
os.remove(lock)
hold = base / "hold"
if hold.exists():
    targets = [line.strip() for line in hold.read_text(encoding="utf-8").splitlines() if line.strip()]
    if key in targets:
        release = base / ("release-" + root.name)
        deadline = time.time() + 15
        while not release.exists() and time.time() < deadline:
            time.sleep(0.02)
sys.stdout.write(record.with_suffix(".json").read_text(encoding="utf-8"))
'''


class DecodeQueueTest(ServerTestBase):
    def setUp(self):
        super().setUp()
        self.parser.write_text(QUEUE_PARSER, encoding="utf-8")
        shutil.rmtree(self.match_a, ignore_errors=True)
        shutil.rmtree(self.match_b, ignore_errors=True)
        if self.calls.exists():
            self.calls.unlink()
        self.addCleanup(self._stop_queue)

    def _stop_queue(self):
        self._release()
        self.srv.library.wait_decode_queue(10)

    def _release(self):
        (self.temp / "release").write_text("1", encoding="utf-8")

    def _hold(self, folder, file_name):
        (self.temp / "hold").write_text(f"{folder}/{file_name}", encoding="utf-8")

    def _unhold(self):
        (self.temp / "hold").unlink(missing_ok=True)

    def _match(self, folder, rounds, *, fail_files=()):
        directory = self._write_match(folder, rounds)
        for name in fail_files:
            (directory / f"{name}.json").unlink()
        return directory

    def _calls(self):
        if not self.calls.exists():
            return []
        return self.calls.read_text(encoding="utf-8").splitlines()

    def _queue(self, body):
        status, _, payload = self._json(
            "POST", "/api/matches/decode-queue", body,
            {"X-SRL-Token": self.srv.app.token},
        )
        self.assertEqual(status, 202, payload)
        return payload

    def _write_root(self, root, folder, rounds):
        directory = root / folder
        directory.mkdir(parents=True)
        for stem, payload in rounds.items():
            record = directory / f"{stem}.rec"
            record.write_bytes(("R6REC " + stem + " " + folder).encode("ascii"))
            record.with_suffix(".json").write_text(json.dumps(payload), encoding="utf-8")
        return directory

    def _wait_idle(self, timeout=15):
        deadline = time.time() + timeout
        while time.time() < deadline:
            status, _, payload = self._json("GET", "/api/matches/decode-queue")
            self.assertEqual(status, 200)
            if not payload["running"] and not any(
                    entry["state"] in ("queued", "running") for entry in payload["entries"]):
                return payload
            time.sleep(0.02)
        self.fail("decode queue did not finish")

    def _wait_call(self, line, timeout=10):
        deadline = time.time() + timeout
        while time.time() < deadline:
            if line in self._calls():
                return
            time.sleep(0.02)
        self.fail(f"parser never started {line}")

    def _wait_running_file(self, file_name, timeout=10):
        deadline = time.time() + timeout
        while time.time() < deadline:
            status, _, payload = self._json("GET", "/api/matches/decode-queue")
            self.assertEqual(status, 200)
            current = payload.get("current")
            if current and current.get("file") == file_name:
                return payload
            time.sleep(0.02)
        self.fail(f"queue never reached {file_name}")

    def test_all_queues_needed_newest_first_skips_ready_and_isolates_failures(self):
        ready = self._match("Match-2026-12-04_10-00-00-00004", {"R01": round_payload(1, site="Ready")})
        newest = self._match("Match-2026-12-03_10-00-00-00003", {"R01": round_payload(1, site="Newest")})
        broken = self._match("Match-2026-12-02_10-00-00-00002", {"R01": round_payload(1, site="Broken")}, fail_files=("R01",))
        oldest = self._match("Match-2026-12-01_10-00-00-00001", {"R01": round_payload(1, site="Oldest")})
        matches = self._matches()
        ready_id = matches[ready.name]["id"]
        broken_id = matches[broken.name]["id"]
        status, _, _ = self._json("POST", f"/api/matches/{ready_id}/decode", {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        if self.calls.exists():
            self.calls.unlink()

        started = self._queue({"all": True})
        self.assertNotIn(ready.name, [entry["name"] for entry in started["entries"]])
        status = self._wait_idle()
        self.assertEqual(status["progress"], {"done": 3, "total": 3})
        self.assertEqual(status["failed"], 1)
        failed = [entry for entry in status["entries"] if entry["state"] == "failed"]
        self.assertEqual([entry["name"] for entry in failed], [broken.name])
        self.assertIn("parser failed", failed[0]["error"])
        self.assertEqual(self._calls(), [
            f"{newest.name}/R01.rec",
            f"{broken.name}/R01.rec",
            f"{oldest.name}/R01.rec",
        ])
        listed = self._matches()
        self.assertEqual(listed[ready.name]["decodedFiles"], ["R01.rec"])
        self.assertEqual(listed[newest.name]["decodedFiles"], ["R01.rec"])
        self.assertEqual(listed[oldest.name]["decodedFiles"], ["R01.rec"])
        self.assertEqual(listed[broken.name]["decodedFiles"], [])

        # A second Decode all retries the one failed match and skips the ready ones.
        self._queue({"all": True})
        status = self._wait_idle()
        self.assertEqual(status["failed"], 1)
        self.assertEqual(len(self._calls()), 4)
        self.assertEqual(self._calls()[-1], f"{broken.name}/R01.rec")

        # Retry the failed match after its data is readable.
        (broken / "R01.json").write_text(json.dumps(round_payload(1, site="Fixed")), encoding="utf-8")
        retried = self._queue({"matches": [broken_id]})
        self.assertEqual([entry["name"] for entry in retried["entries"]], [broken.name])
        status = self._wait_idle()
        self.assertEqual(status["failed"], 0)
        self.assertEqual(self._matches()[broken.name]["decodedFiles"], ["R01.rec"])
        self.assertEqual(self._calls()[-1], f"{broken.name}/R01.rec")
        self.assertEqual(len(self._calls()), 5)

    def test_ready_review_and_foreground_decode_stay_responsive_during_background_parse(self):
        fast = self._match("Match-2026-12-01_10-00-00-00001", {"R01": round_payload(1, site="Fast")})
        slow = self._match("Match-2026-12-05_10-00-00-00005", {
            "R01": round_payload(1, site="Slow one"),
            "R02": round_payload(2, site="Slow two"),
        })
        other = self._match("Match-2026-12-02_10-00-00-00002", {"R01": round_payload(1, site="Other")})
        matches = self._matches()
        fast_id = matches[fast.name]["id"]
        slow_id = matches[slow.name]["id"]
        other_id = matches[other.name]["id"]
        status, _, _ = self._json("POST", f"/api/matches/{fast_id}/decode", {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        if self.calls.exists():
            self.calls.unlink()
        self._hold(slow.name, "R02.rec")
        self._queue({"matches": [slow_id]})
        running = self._wait_running_file("R02.rec")
        current = running["current"]
        self.assertEqual(current["matchId"], slow_id)
        self.assertEqual(current["filesDone"], 1)
        self.assertEqual(current["filesTotal"], 2)
        self.assertEqual(running["entries"][0]["state"], "running")

        fake_native = {
            "schema": "native/1", "match": {"id": "fake", "recordingPlayer": "Alice"},
            "players": [{"name": "Alice"}], "rounds": [{"number": 1, "site": "Fast"}],
            "bounds": {"floors": []}, "validation": {"status": "validated"},
            "cacheKey": "abc", "cached": False,
        }
        started = time.monotonic()
        status, _, review = self._json("GET", f"/api/matches/{fast_id}/review?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual(review["rounds"][0]["site"], "Fast")
        with mock.patch.object(server.native_tracks, "build_payload", return_value=fake_native):
            status, _, native = self._json("GET", f"/api/matches/{fast_id}/native?round=1")
            self.assertEqual(status, 200)
            self.assertEqual(native["schema"], "native/1")
        status, _, listing = self._json("GET", "/api/matches")
        self.assertEqual(status, 200)
        status, _, decoded = self._json("POST", f"/api/matches/{other_id}/decode", {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        self.assertEqual(decoded["rounds"][0]["site"], "Other")
        self.assertLess(time.monotonic() - started, 3.0, "requests waited on the background parser")
        self.assertTrue(self._json("GET", "/api/matches/decode-queue")[2]["running"])

        self._release()
        status = self._wait_idle()
        self.assertEqual(status["failed"], 0)
        self.assertEqual(self._matches()[slow.name]["decodedFiles"], ["R01.rec", "R02.rec"])

    def test_background_publish_keeps_foreground_scope_and_avoids_a_second_parse(self):
        slow = self._match("Match-2026-12-05_10-00-00-00005", {
            "R01": round_payload(1, site="Slow one"),
            "R02": round_payload(2, site="Slow two"),
        })
        match_id = self._matches()[slow.name]["id"]
        self._hold(slow.name, "R02.rec")
        self._queue({"matches": [match_id]})
        self._wait_running_file("R02.rec")

        # The first round's parse is already shared, so this foreground open
        # publishes a one-file snapshot without touching R02 or the parser.
        status, _, subset = self._json("POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]})
        self.assertEqual(status, 200)
        self.assertFalse(subset["cached"])
        self.assertEqual(subset["files"], ["R01.rec"])
        self.assertEqual(self._calls().count(f"{slow.name}/R01.rec"), 1)
        self.assertTrue(self._json("GET", "/api/matches/decode-queue")[2]["running"])

        self._release()
        status = self._wait_idle()
        self.assertEqual(status["failed"], 0)
        # Foreground precedence: review still reads the one-file foreground scope.
        status, _, review = self._json("GET", f"/api/matches/{match_id}/review?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual(list(review["fileRevisions"]), ["R01.rec"])
        # The library still sees the full background snapshot as review ready.
        self.assertEqual(self._matches()[slow.name]["decodedFiles"], ["R01.rec", "R02.rec"])

        calls_before = len(self._calls())
        status, _, full = self._json("POST", f"/api/matches/{match_id}/decode", {})
        self.assertEqual(status, 200)
        self.assertTrue(full["cached"], "the background parse must be reused")
        self.assertEqual(full["files"], ["R01.rec", "R02.rec"])
        self.assertEqual(len(self._calls()), calls_before)
        status, _, review = self._json("GET", f"/api/matches/{match_id}/review?player=Alice")
        self.assertEqual(status, 200)
        self.assertEqual(set(review["fileRevisions"]), {"R01.rec", "R02.rec"})

    def test_changed_file_during_background_parse_is_not_published_and_can_retry(self):
        slow = self._match("Match-2026-12-05_10-00-00-00005", {
            "R01": round_payload(1, site="Before one"),
            "R02": round_payload(2, site="Before two"),
        })
        match_id = self._matches()[slow.name]["id"]
        self._hold(slow.name, "R02.rec")
        self._queue({"matches": [match_id]})
        self._wait_running_file("R02.rec")
        with (slow / "R02.rec").open("ab") as handle:
            handle.write(b"changed")
        (slow / "R02.json").write_text(json.dumps(round_payload(2, site="After two")), encoding="utf-8")
        self._release()
        status = self._wait_idle()
        self.assertEqual(status["failed"], 1)
        self.assertIn("changed", status["entries"][0]["error"])
        self.assertEqual(self._matches()[slow.name]["decodedFiles"], [])

        self._unhold()
        self._queue({"matches": [match_id]})
        status = self._wait_idle()
        self.assertEqual(status["failed"], 0)
        listed = self._matches()[slow.name]
        self.assertEqual(listed["decodedFiles"], ["R01.rec", "R02.rec"])
        self.assertEqual(self._calls().count(f"{slow.name}/R01.rec"), 1,
                         "unchanged R01 was reused on retry")

    def test_late_first_round_does_not_replace_newer_selection(self):
        folder = self._match('Match-A', {'R01': round_payload(1, site='First'), 'R02': round_payload(2, site='Second')})
        match_id = self._matches()[folder.name]['id']
        library = self.srv.library
        self._hold(folder.name, 'R01.rec')
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(1) as pool:
            first = pool.submit(library.decode, match_id, ['R01.rec'])
            try:
                self._wait_call(f'{folder.name}/R01.rec')
                library.decode(match_id, ['R02.rec'])
            finally:
                self._release()
            first.result(timeout=5)
        self.assertEqual([item.name for item in library._last[match_id].files], ['R02.rec'])

    def test_repeated_requests_coalesce_one_running_match(self):
        slow = self._match("Match-2026-12-05_10-00-00-00005", {"R01": round_payload(1, site="Slow")})
        match_id = self._matches()[slow.name]["id"]
        self._hold(slow.name, "R01.rec")
        self._queue({"matches": [match_id]})
        self._wait_running_file("R01.rec")
        self._wait_call(f"{slow.name}/R01.rec")
        again = self._queue({"matches": [match_id]})
        self.assertEqual(len(again["entries"]), 1)
        every = self._queue({"all": True})
        self.assertEqual(len(every["entries"]), 1)
        self.assertEqual(self._calls(), [f"{slow.name}/R01.rec"])
        self._release()
        self._wait_idle()
        self.assertEqual(self._calls(), [f"{slow.name}/R01.rec"])
        self._queue({"all": True})
        status = self._wait_idle()
        self.assertEqual(status["entries"], [])
        self.assertEqual(self._calls(), [f"{slow.name}/R01.rec"])

    def test_full_snapshot_readiness_survives_exact_round_open_and_lru_eviction(self):
        slow = self._match("Match-2026-12-05_10-00-00-00005", {
            "R01": round_payload(1, site="Full one"),
            "R02": round_payload(2, site="Full two"),
        })
        match_id = self._matches()[slow.name]["id"]
        self._queue({"matches": [match_id]})
        self._wait_idle()
        self.assertEqual(self._calls(), [f"{slow.name}/R01.rec", f"{slow.name}/R02.rec"])

        with mock.patch.object(server, "MAX_CACHE_ENTRIES", 1):
            # Opening one exact round activates the narrow scope but keeps the
            # verified full snapshot ready for the gallery and full reopen.
            status, _, opened = self._json(
                "POST", f"/api/matches/{match_id}/decode",
                {"files": ["R01.rec"], "currentOnly": True},
            )
            self.assertEqual(status, 200, opened)
            self.assertEqual(opened["files"], ["R01.rec"])
            self.assertEqual(opened["readyFiles"], ["R01.rec", "R02.rec"])
            self.assertFalse(opened["cached"])
            self.assertEqual(len(self._calls()), 2, "the exact round reused the full parse")
            status, _, review = self._json("GET", f"/api/matches/{match_id}/review?player=Alice")
            self.assertEqual(status, 200)
            self.assertEqual(list(review["fileRevisions"]), ["R01.rec"])
            self.assertEqual(self._matches()[slow.name]["decodedFiles"], ["R01.rec", "R02.rec"])

            # The narrow entry evicted the full cache entry under the one-entry
            # LRU; reopening the full match still reuses the verified snapshot.
            status, _, full = self._json(
                "POST", f"/api/matches/{match_id}/decode",
                {"files": ["R01.rec", "R02.rec"], "currentOnly": True},
            )
            self.assertEqual(status, 200, full)
            self.assertTrue(full["cached"])
            self.assertEqual(full["files"], ["R01.rec", "R02.rec"])
            self.assertEqual(len(self._calls()), 2, "the full reopen must not reparse")
            self.assertEqual(self._matches()[slow.name]["decodedFiles"], ["R01.rec", "R02.rec"])

    def test_root_switch_rejects_old_foreground_work_and_does_not_seed_new_root(self):
        self.parser.write_text(ROOT_SWITCH_PARSER, encoding="utf-8")
        root_a = self.temp / "root-a"
        root_b = self.temp / "root-b"
        self._write_root(root_a, "Match-A", {"R01": round_payload(1, site="Root A")})
        self._write_root(root_b, "Match-A", {"R01": round_payload(1, site="Root B")})
        self.srv.library.set_root(root_a)
        match_id = self._matches()["Match-A"]["id"]
        self._hold("root-a/Match-A", "R01.rec")
        result = {}

        def run():
            result["status"], _, result["payload"] = self._json(
                "POST", f"/api/matches/{match_id}/decode", {},
            )

        thread = threading.Thread(target=run)
        thread.start()
        self._wait_call("root-a/Match-A/R01.rec")
        self.srv.library.set_root(root_b)
        (self.temp / "release-root-a").write_text("1", encoding="utf-8")
        thread.join(10)
        self.assertFalse(thread.is_alive(), "the old foreground decode did not finish")
        self.assertEqual(result["status"], 409, result["payload"])
        self.assertIn("folder changed", result["payload"]["error"])
        self.assertEqual(self._calls(), ["root-a/Match-A/R01.rec"])
        self.assertEqual(self._matches()["Match-A"]["decodedFiles"], [])

        self._unhold()
        status, _, decoded = self._json(
            "POST", f"/api/matches/{match_id}/decode", {},
            {"X-SRL-Token": self.srv.app.token},
        )
        self.assertEqual(status, 200, decoded)
        self.assertEqual(decoded["rounds"][0]["site"], "Root B")
        self.assertEqual(self._calls(), [
            "root-a/Match-A/R01.rec",
            "root-b/Match-A/R01.rec",
        ], "old-root raw output must not seed the new root")

    def test_root_switch_clears_queue_and_rejects_old_worker_progress_and_publication(self):
        self.parser.write_text(ROOT_SWITCH_PARSER, encoding="utf-8")
        root_a = self.temp / "root-a"
        root_b = self.temp / "root-b"
        self._write_root(root_a, "Match-A", {
            "R01": round_payload(1, site="Root A one"),
            "R02": round_payload(2, site="Root A two"),
        })
        self._write_root(root_b, "Match-A", {
            "R01": round_payload(1, site="Root B one"),
            "R02": round_payload(2, site="Root B two"),
        })
        self.addCleanup(lambda: (self.temp / "release-root-a").write_text("1", encoding="utf-8"))
        self.addCleanup(lambda: (self.temp / "release-root-b").write_text("1", encoding="utf-8"))
        self.srv.library.set_root(root_a)
        match_id = self._matches()["Match-A"]["id"]
        (self.temp / "hold").write_text("root-a/Match-A/R02.rec", encoding="utf-8")
        self._queue({"matches": [match_id]})
        self._wait_running_file("R02.rec")
        self._wait_call("root-a/Match-A/R02.rec")
        old_thread = self.srv.library._queue_thread

        self.srv.library.set_root(root_b)
        status, _, cleared = self._json("GET", "/api/matches/decode-queue")
        self.assertEqual(status, 200)
        self.assertEqual(cleared["entries"], [])
        self.assertEqual(cleared["progress"], {"done": 0, "total": 0})
        self.assertFalse(cleared["running"])
        self.assertIsNone(cleared["active"])

        # Start the new root's queue while the old root's parser is still held.
        (self.temp / "hold").write_text(
            "root-a/Match-A/R02.rec\nroot-b/Match-A/R01.rec\n", encoding="utf-8")
        self._queue({"matches": [match_id]})
        self._wait_running_file("R01.rec")
        self._wait_call("root-b/Match-A/R01.rec")
        (self.temp / "release-root-a").write_text("1", encoding="utf-8")
        old_thread.join(10)
        self.assertFalse(old_thread.is_alive(), "the old queue worker did not exit")
        status, _, payload = self._json("GET", "/api/matches/decode-queue")
        self.assertEqual(status, 200)
        self.assertTrue(payload["running"])
        self.assertEqual(payload["progress"], {"done": 0, "total": 1})
        self.assertEqual(payload["current"]["file"], "R01.rec")
        self.assertEqual(payload["current"]["filesDone"], 0)
        self.assertEqual(self._matches()["Match-A"]["decodedFiles"], [])

        (self.temp / "release-root-b").write_text("1", encoding="utf-8")
        status = self._wait_idle()
        self.assertEqual(status["failed"], 0)
        self.assertEqual(self._matches()["Match-A"]["decodedFiles"], ["R01.rec", "R02.rec"])
        self.assertEqual(self._calls(), [
            "root-a/Match-A/R01.rec",
            "root-a/Match-A/R02.rec",
            "root-b/Match-A/R01.rec",
            "root-b/Match-A/R02.rec",
        ])
        status, _, full = self._json(
            "POST", f"/api/matches/{match_id}/decode", {},
            {"X-SRL-Token": self.srv.app.token},
        )
        self.assertEqual(status, 200, full)
        self.assertEqual([round_data["site"] for round_data in full["rounds"]],
                         ["Root B one", "Root B two"])


if __name__ == "__main__":
    unittest.main()
