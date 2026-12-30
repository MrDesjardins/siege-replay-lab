"""Installed-app runtime tests: start without a replay root, the app status
and replay-root routes, the session-token guard, shutdown, and index-token
injection."""

import contextlib
import io
import json
import multiprocessing
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

import server


class AppRuntimeBase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        self.config_path = self.temp / "data" / "config.json"
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self.servers = []

    def _write_match(self, root: Path, name="Match-A"):
        directory = root / name
        directory.mkdir(parents=True)
        (directory / "R01.rec").write_bytes(b"R6REC R01")
        return directory

    def _start(self, root=None, *, parser=None, ui_dir=None, token="test-token",
               source=None, assets=None, updates=None):
        if parser is None:
            parser = self.temp / "fake_parser.py"
            parser.write_text("import sys\nprint('{}')\n", encoding="utf-8")
        library = server.ReplayLibrary(root, parser=parser, cache_dir=self.temp / "cache")
        app = server.AppRuntime(
            library,
            token=token,
            config_path=self.config_path,
            data_dir=self.temp / "data",
            log_file=self.temp / "logs" / "server.log",
            replay_root_source=source,
        )
        instance = server.create_server("127.0.0.1", 0, library, ui_dir, None, app,
                                        assets, updates=updates)
        instance.quiet = True
        thread = threading.Thread(target=instance.serve_forever, daemon=True)
        thread.start()
        self.servers.append((instance, thread))
        return instance, thread, instance.server_address[1], app

    def tearDown(self):
        for instance, thread in self.servers:
            if thread.is_alive():
                instance.shutdown()
            instance.server_close()
            thread.join(timeout=5)

    def _request(self, port, method, path, body=None, headers=None):
        data = None
        extra = dict(headers or {})
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            extra.setdefault("Content-Type", "application/json")
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}{path}", data=data, method=method, headers=extra
        )
        try:
            with self.opener.open(request, timeout=20) as response:
                return response.status, dict(response.headers), response.read()
        except urllib.error.HTTPError as exc:
            return exc.code, dict(exc.headers), exc.read()

    def _json(self, port, method, path, body=None, headers=None):
        status, response_headers, raw = self._request(port, method, path, body, headers)
        return status, response_headers, json.loads(raw) if raw else None


class NoRootStartupTest(AppRuntimeBase):
    def test_status_is_available_without_a_root_and_matches_reports_it(self):
        instance, _, port, _ = self._start(root=None)
        status, _, payload = self._json(port, "GET", "/api/app/status")
        self.assertEqual(status, 200)
        self.assertEqual(payload["version"], "0.0.0-dev")
        self.assertFalse(payload["frozen"])
        self.assertIsNone(payload["replayRoot"])
        self.assertIsNone(payload["replayRootSource"])
        self.assertFalse(payload["replayRootOk"])
        self.assertTrue(payload["parserOk"])
        self.assertEqual(payload["dataDir"], str(self.temp / "data"))
        self.assertEqual(payload["logFile"], str(self.temp / "logs" / "server.log"))
        self.assertIsInstance(payload["candidates"], list)

        status, _, error = self._json(port, "GET", "/api/matches")
        self.assertEqual(status, 409)
        self.assertEqual(error["code"], "replay_root_missing")
        self.assertIn("replay folder", error["error"].lower())

        status, _, error = self._json(port, "GET", "/api/live-review")
        self.assertEqual(status, 503)
        self.assertEqual(error["code"], "replay_root_missing")

    def test_missing_parser_keeps_the_server_up_and_decode_reports_parser_missing(self):
        root = self.temp / "root"
        self._write_match(root)
        parser = self.temp / "no-such-r6d.exe"
        instance, _, port, _ = self._start(root=root, parser=parser)

        status, _, payload = self._json(port, "GET", "/api/app/status")
        self.assertEqual(status, 200)
        self.assertTrue(payload["replayRootOk"])
        self.assertFalse(payload["parserOk"])

        status, _, matches = self._json(port, "GET", "/api/matches")
        self.assertEqual(status, 200)
        match_id = matches["matches"][0]["id"]
        status, _, error = self._json(
            port, "POST", f"/api/matches/{match_id}/decode", {"files": ["R01.rec"]}
        )
        self.assertEqual(status, 503)
        self.assertEqual(error["code"], "parser_missing")

    def test_health_identifies_the_app(self):
        _, _, port, _ = self._start(root=None)
        status, _, payload = self._json(port, "GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["app"], "siege-replay-lab")
        self.assertTrue(payload["bootId"])
        self.assertEqual(payload["bootId"], self._json(port, "GET", "/api/app/status")[2]["bootId"])
        self.assertTrue(server._identifies_replay_lab(port))


class ReplayRootRouteTest(AppRuntimeBase):
    def test_valid_path_is_applied_persisted_and_returned(self):
        real = self.temp / "real-replays"
        self._write_match(real)
        _, _, port, app = self._start(root=None)
        status, _, payload = self._json(
            port, "POST", "/api/app/replay-root", {"path": str(real)},
            {"X-SRL-Token": "test-token"},
        )
        expected = str(server._real(real))
        self.assertEqual(status, 200)
        self.assertTrue(payload["replayRootOk"])
        self.assertEqual(payload["replayRoot"], expected)
        self.assertEqual(payload["replayRootSource"], "config")
        self.assertEqual(json.loads(self.config_path.read_text(encoding="utf-8")),
                         {"replay_root": expected})
        self.assertEqual(app.library.root, server._real(real))

        status, _, matches = self._json(port, "GET", "/api/matches")
        self.assertEqual(status, 200)
        self.assertEqual([m["name"] for m in matches["matches"]], ["Match-A"])

    def test_non_directory_or_missing_path_is_rejected_without_changing_root(self):
        _, _, port, app = self._start(root=None)
        file_path = self.temp / "not-a-folder.txt"
        file_path.write_text("no", encoding="utf-8")
        for value in (str(file_path), str(self.temp / "missing"), ""):
            status, _, error = self._json(
                port, "POST", "/api/app/replay-root", {"path": value},
                {"X-SRL-Token": "test-token"},
            )
            self.assertEqual(status, 400, value)
            self.assertEqual(error["code"], "invalid_path")
        self.assertIsNone(app.library.root)
        self.assertFalse(self.config_path.exists())

    def test_missing_body_path_is_rejected(self):
        _, _, port, _ = self._start(root=None)
        status, _, error = self._json(
            port, "POST", "/api/app/replay-root", {},
            {"X-SRL-Token": "test-token"},
        )
        self.assertEqual(status, 400)
        self.assertEqual(error["code"], "invalid_path")

    def test_quote_only_and_blank_paths_are_rejected(self):
        _, _, port, app = self._start(root=None)
        for value in ('""', "''", '"   "', "   ", "\t"):
            status, _, error = self._json(
                port, "POST", "/api/app/replay-root", {"path": value},
                {"X-SRL-Token": "test-token"},
            )
            self.assertEqual(status, 400, value)
            self.assertEqual(error["code"], "invalid_path")
        self.assertIsNone(app.library.root)
        self.assertFalse(self.config_path.exists())

    def test_unc_and_network_paths_are_rejected_before_filesystem_access(self):
        _, _, port, app = self._start(root=None)
        for value in (r"\\server\share", "//server/share", r"\\?\UNC\server\share",
                      "\\/server/share", "/\\server\\share", r"\\?\server\share",
                      "//./UNC/server/share"):
            with mock.patch.object(server, "_real",
                                   side_effect=AssertionError("filesystem touched")):
                status, _, error = self._json(
                    port, "POST", "/api/app/replay-root", {"path": value},
                    {"X-SRL-Token": "test-token"},
                )
            self.assertEqual(status, 400, value)
            self.assertEqual(error["code"], "invalid_path")
            self.assertIn("network", error["error"].lower())
        self.assertIsNone(app.library.root)

    def test_matching_quotes_and_whitespace_around_a_real_path_are_accepted(self):
        real = self.temp / "quoted-replays"
        self._write_match(real)
        _, _, port, _ = self._start(root=None)
        status, _, payload = self._json(
            port, "POST", "/api/app/replay-root", {"path": f'  "{real}"  '},
            {"X-SRL-Token": "test-token"},
        )
        self.assertEqual(status, 200)
        self.assertTrue(payload["replayRootOk"])
        self.assertEqual(payload["replayRoot"], str(server._real(real)))


class TokenGuardTest(AppRuntimeBase):
    def setUp(self):
        super().setUp()
        self.real = self.temp / "real-replays"
        self.real.mkdir()
        _, _, self.port, _ = self._start(root=None)
        self.body = {"path": str(self.real)}

    def test_missing_and_wrong_token_are_rejected(self):
        status, _, error = self._json(self.port, "POST", "/api/app/replay-root", self.body)
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "token_required")
        status, _, error = self._json(
            self.port, "POST", "/api/app/replay-root", self.body,
            {"X-SRL-Token": "wrong"},
        )
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "token_required")

    def test_wrong_host_is_rejected(self):
        status, _, error = self._json(
            self.port, "POST", "/api/app/replay-root", self.body,
            {"X-SRL-Token": "test-token", "Host": f"evil.example:{self.port}"},
        )
        # The global loopback-Host guard answers 421 before the stricter
        # exact-port token guard would answer 403.
        self.assertIn(status, (403, 421))
        self.assertEqual(error["code"], "host_rejected")

    def test_foreign_origin_is_rejected_even_when_loopback(self):
        status, _, error = self._json(
            self.port, "POST", "/api/app/replay-root", self.body,
            {"X-SRL-Token": "test-token", "Origin": "http://127.0.0.1:1"},
        )
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "origin_rejected")

    def test_matching_token_host_and_origin_succeed(self):
        status, _, payload = self._json(
            self.port, "POST", "/api/app/replay-root", self.body,
            {"X-SRL-Token": "test-token", "Origin": f"http://127.0.0.1:{self.port}"},
        )
        self.assertEqual(status, 200)
        self.assertTrue(payload["replayRootOk"])

    def test_options_advertises_the_token_header(self):
        status, headers, _ = self._request(self.port, "OPTIONS", "/api/app/replay-root")
        self.assertEqual(status, 204)
        allowed = {key.lower(): value for key, value in headers.items()}
        self.assertIn("X-SRL-Token", allowed["access-control-allow-headers"])


class DecodeQueueTokenTest(AppRuntimeBase):
    def setUp(self):
        super().setUp()
        self.root = self.temp / "root"
        self._write_match(self.root)
        _, _, self.port, self.app = self._start(root=self.root)
        status, _, matches = self._json(self.port, "GET", "/api/matches")
        self.assertEqual(status, 200)
        self.match_id = matches["matches"][0]["id"]
        self.body = {"matches": [self.match_id]}

    def test_get_status_is_open_including_from_vite_dev_proxy(self):
        for host in (f"127.0.0.1:{self.port}", "localhost:5173"):
            status, _, payload = self._json(
                self.port, "GET", "/api/matches/decode-queue", headers={"Host": host},
            )
            self.assertEqual(status, 200, host)
            self.assertEqual(payload["entries"], [])
            self.assertFalse(payload["running"])

    def test_missing_and_wrong_token_are_rejected_without_starting_work(self):
        status, _, error = self._json(
            self.port, "POST", "/api/matches/decode-queue", self.body,
        )
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "token_required")
        status, _, error = self._json(
            self.port, "POST", "/api/matches/decode-queue", self.body,
            {"X-SRL-Token": "wrong"},
        )
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "token_required")
        status, _, payload = self._json(self.port, "GET", "/api/matches/decode-queue")
        self.assertEqual(status, 200)
        self.assertEqual(payload["entries"], [])
        self.assertFalse(payload["running"])

    def test_valid_token_starts_the_queue(self):
        status, _, payload = self._json(
            self.port, "POST", "/api/matches/decode-queue", self.body,
            {"X-SRL-Token": "test-token"},
        )
        self.assertEqual(status, 202, payload)
        self.assertEqual([entry["matchId"] for entry in payload["entries"]], [self.match_id])
        self.app.library.wait_decode_queue(10)

    def test_vite_dev_host_cannot_post_a_mutation(self):
        status, _, error = self._json(
            self.port, "POST", "/api/matches/decode-queue", self.body,
            {"X-SRL-Token": "test-token", "Host": "localhost:5173"},
        )
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "host_rejected")


class SingleInstanceBindTest(AppRuntimeBase):
    def test_second_server_cannot_bind_a_port_already_in_use(self):
        # On Windows SO_REUSEADDR would let both listen, defeating the
        # single-instance check; the bind must fail instead.
        instance, _, port, _ = self._start(root=None)
        library = server.ReplayLibrary(None, parser=self.temp / "fake_parser.py",
                                       cache_dir=self.temp / "cache2")
        with self.assertRaises(OSError):
            second = server.create_server("127.0.0.1", port, library, None, None)
            second.server_close()


class PortFallbackTest(unittest.TestCase):
    def setUp(self):
        # main() closes the decode pool for good on its way out
        self.addCleanup(server.native_tracks.reopen)

    def test_skips_ports_held_by_other_programs(self):
        tried = []

        def make(port):
            tried.append(port)
            if port < 8767:
                raise OSError("in use")
            return f"server@{port}"

        outcome, server_obj, port = server._bind_first_free(
            [8765, 8766, 8767, 8768], make, lambda port: False)
        self.assertEqual((outcome, server_obj, port), ("server", "server@8767", 8767))
        self.assertEqual(tried, [8765, 8766, 8767])

    def test_reuses_a_running_instance_on_a_fallback_port(self):
        def make(port):
            raise OSError("in use")

        outcome, server_obj, port = server._bind_first_free(
            [8765, 8766, 8767], make, lambda port: port == 8766)
        self.assertEqual((outcome, server_obj, port), ("existing", None, 8766))

    def test_reports_every_failure_when_nothing_is_free(self):
        def make(port):
            raise OSError(f"busy {port}")

        outcome, server_obj, errors = server._bind_first_free(
            [8765, 8766], make, lambda port: False)
        self.assertEqual(outcome, "failed")
        self.assertIsNone(server_obj)
        self.assertEqual([port for port, _ in errors], [8765, 8766])

    def test_main_falls_back_when_the_default_port_is_taken_by_another_program(self):
        import socket
        holder = socket.socket()
        if os.name == "nt":
            holder.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            holder.bind(("127.0.0.1", 0))
        except OSError:
            holder.close()
            self.skipTest("cannot reserve a port")
        holder.listen(1)
        busy = holder.getsockname()[1]
        self.addCleanup(holder.close)
        bound = []
        real_create = server.create_server

        def fake_create(host, port, *args, **kwargs):
            instance = real_create(host, port, *args, **kwargs)
            bound.append(instance.server_address[1])
            return instance

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, \
                mock.patch.object(server, "DEFAULT_PORT", busy), \
                mock.patch.object(server, "FALLBACK_PORT_COUNT", 3), \
                mock.patch.object(server, "create_server", side_effect=fake_create), \
                mock.patch.object(server.ReplayHTTPServer, "serve_forever",
                                  lambda self, *a, **k: None), \
                mock.patch.dict(os.environ, {"SRL_DATA_DIR": tmp, "R6_REPLAY_ROOT": tmp}):
            code = server.main(["--no-browser", "--cache-dir", tmp])
        self.assertEqual(code, 0)
        self.assertEqual(len(bound), 1)
        self.assertNotEqual(bound[0], busy)
        self.assertIn(bound[0], range(busy + 1, busy + 4))


    def test_main_stops_decode_workers_before_releasing_the_instance_mutex(self):
        order = []
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, \
                mock.patch.object(server.ReplayHTTPServer, "serve_forever",
                                  lambda self, *a, **k: None), \
                mock.patch.object(server.native_tracks, "shutdown_pool",
                                  side_effect=lambda: order.append("workers")), \
                mock.patch.object(server.app_paths, "release_instance_mutex",
                                  side_effect=lambda handle: order.append("mutex")), \
                mock.patch.dict(os.environ, {"SRL_DATA_DIR": tmp, "R6_REPLAY_ROOT": tmp}):
            code = server.main(["--no-browser", "--port", "0", "--cache-dir", tmp])
        self.assertEqual(code, 0)
        self.assertEqual(order, ["workers", "mutex"])


class ShutdownChildProcessTest(unittest.TestCase):
    """The update installer replaces the app's files once the mutex is gone."""

    def test_no_child_process_is_left_when_main_releases_the_instance_mutex(self):
        native_tracks = server.native_tracks
        self.addCleanup(native_tracks.reopen)
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        tmp = Path(temp.name)
        root = tmp / "replays"
        match = root / "Match-2026-12-01_19-28-07-1"
        match.mkdir(parents=True)
        for number in range(1, 6):
            (match / f"R0{number}.rec").write_bytes(b"x")
        marks = tmp / "marks"
        marks.mkdir()
        parser = tmp / "slow_parser.py"
        parser.write_text(
            "import os, pathlib, sys, time\n"
            "pathlib.Path(sys.argv[0]).with_name('marks').joinpath(str(os.getpid())).touch()\n"
            "time.sleep(60)\n", encoding="utf-8")

        parsers, threads, outcome, at_release = [], [], [], {}
        real_popen = subprocess.Popen

        def popen(*args, **kwargs):
            parsers.append(real_popen(*args, **kwargs))
            return parsers[-1]

        def decode(library):
            try:
                library.decode(library.matches()[0].id)
            except server.ApiError as exc:
                outcome.append(("parse", exc.status))

        def build():
            try:
                native_tracks._decode_in_pool([(60,)] * 2, 2)
            except native_tracks.AppClosing:
                outcome.append(("build", "closing"))

        def serve(httpd, *args, **kwargs):
            threads.extend([threading.Thread(target=decode, args=(httpd.library,), daemon=True),
                            threading.Thread(target=build, daemon=True)])
            for thread in threads:
                thread.start()
            deadline = time.monotonic() + 60
            while (len(list(marks.iterdir())) < 2 or len(multiprocessing.active_children()) < 2) \
                    and time.monotonic() < deadline:
                time.sleep(0.02)
            at_release["in flight"] = (len(list(marks.iterdir())), len(multiprocessing.active_children()))

        def released(handle):
            at_release["parsers"] = [process.poll() for process in parsers]
            at_release["workers"] = multiprocessing.active_children()

        with mock.patch.object(server.ReplayHTTPServer, "serve_forever", serve), \
                mock.patch.object(server, "PARSER_THREADS", 2), \
                mock.patch.object(server.subprocess, "Popen", popen), \
                mock.patch.object(native_tracks, "_decode_round_worker", time.sleep), \
                mock.patch.object(native_tracks, "SHUTDOWN_WAIT_SECONDS", 2.0), \
                mock.patch.object(native_tracks.shutdown_pool, "__defaults__", (1.0,)), \
                mock.patch.object(server.app_paths, "release_instance_mutex", side_effect=released), \
                mock.patch.dict(os.environ, {"SRL_DATA_DIR": str(tmp), "R6_REPLAY_ROOT": str(root)}):
            code = server.main(["--no-browser", "--port", "0", "--cache-dir", str(tmp / "cache"),
                                "--parser", str(parser)])
            for thread in threads:
                thread.join(timeout=30)

        self.assertEqual(code, 0)
        self.assertEqual(at_release["in flight"][0], 2)
        self.assertGreaterEqual(at_release["in flight"][1], 2)
        self.assertEqual(len(at_release["parsers"]), 2)
        self.assertNotIn(None, at_release["parsers"], "a parser still ran when the mutex was released")
        self.assertEqual(at_release["workers"], [], "a decode worker outlived the mutex")
        self.assertEqual(sorted(outcome), [("build", "closing"), ("parse", 503)])
        # the three queued files are never parsed, then or later
        time.sleep(0.5)
        self.assertEqual((len(parsers), len(list(marks.iterdir()))), (2, 2))


class HostPolicyTest(AppRuntimeBase):
    def setUp(self):
        super().setUp()
        self.ui = self.temp / "ui"
        self.ui.mkdir()
        (self.ui / "index.html").write_text(
            "<!doctype html><html><head><title>x</title></head><body></body></html>",
            encoding="utf-8",
        )
        self.root = self.temp / "root"
        self._write_match(self.root)
        _, _, self.port, _ = self._start(root=self.root, ui_dir=self.ui)

    def test_foreign_host_is_rejected_on_api_shell_and_inventory(self):
        for path in ("/api/app/status", "/", "/api/matches"):
            status, headers, body = self._request(
                self.port, "GET", path,
                headers={"Host": f"evil.example:{self.port}"},
            )
            self.assertIn(status, (403, 421), path)
            self.assertEqual(json.loads(body)["code"], "host_rejected", path)
            lower = {key.lower(): value for key, value in headers.items()}
            self.assertNotIn("access-control-allow-origin", lower, path)

    def _raw(self, request_bytes: bytes) -> int:
        import socket
        with socket.create_connection(("127.0.0.1", self.port), timeout=10) as sock:
            sock.sendall(request_bytes)
            data = b""
            while b"\r\n" not in data:
                chunk = sock.recv(4096)
                if not chunk:
                    break
                data += chunk
        return int(data.split(b" ", 2)[1])

    def test_duplicate_missing_and_malformed_hosts_are_rejected(self):
        host = f"127.0.0.1:{self.port}".encode()
        cases = {
            "duplicate": b"GET /api/app/status HTTP/1.1\r\nHost: " + host
                         + b"\r\nHost: evil.example\r\nConnection: close\r\n\r\n",
            "missing": b"GET /api/app/status HTTP/1.0\r\n\r\n",
            "empty port": b"GET /api/app/status HTTP/1.1\r\nHost: localhost:\r\n"
                          b"Connection: close\r\n\r\n",
            "absolute form": b"GET http://evil.example/api/app/status HTTP/1.1\r\nHost: "
                             + host + b"\r\nConnection: close\r\n\r\n",
        }
        for label, raw in cases.items():
            self.assertEqual(self._raw(raw), 421, label)
        ok = b"GET /api/app/status HTTP/1.1\r\nHost: " + host + b"\r\nConnection: close\r\n\r\n"
        self.assertEqual(self._raw(ok), 200)

    def test_loopback_hosts_on_other_ports_are_allowed_for_gets(self):
        for host in (f"127.0.0.1:{self.port + 1}", f"localhost:{self.port}", "[::1]:5173"):
            status, _, _ = self._request(self.port, "GET", "/", headers={"Host": host})
            self.assertEqual(status, 200, host)
            status, _, _ = self._request(
                self.port, "GET", "/api/app/status", headers={"Host": host}
            )
            self.assertEqual(status, 200, host)

    def test_framing_headers_and_no_cors_on_the_html_shell(self):
        origin = f"http://127.0.0.1:{self.port}"
        status, headers, _ = self._request(
            self.port, "GET", "/", headers={"Origin": origin}
        )
        self.assertEqual(status, 200)
        lower = {key.lower(): value for key, value in headers.items()}
        self.assertEqual(lower["x-frame-options"], "DENY")
        self.assertEqual(lower["content-security-policy"], "frame-ancestors 'none'")
        self.assertEqual(lower["cache-control"], "no-store")
        self.assertNotIn("access-control-allow-origin", lower)

        status, headers, _ = self._request(
            self.port, "GET", "/api/app/status", headers={"Origin": origin}
        )
        self.assertEqual(status, 200)
        lower = {key.lower(): value for key, value in headers.items()}
        self.assertEqual(lower["access-control-allow-origin"], origin)

    def test_get_and_head_do_not_reach_the_five_mutation_routes(self):
        assets_dir = self.temp / "assets"

        class FakeAssets:
            def __init__(self):
                self.directory = assets_dir
                self.starts = 0

            def start(self):
                self.starts += 1
                return {}

            def status(self):
                return {}

        class FakeUpdates:
            def __init__(self):
                self.checks = 0
                self.installs = 0

            def force_check(self):
                self.checks += 1
                return {}

            def start_install(self):
                self.installs += 1
                return {}

            def status(self):
                return {}

            def summary(self):
                return {}

        assets = FakeAssets()
        updates = FakeUpdates()
        instance, thread, port, app = self._start(
            root=self.root, ui_dir=self.ui, assets=assets, updates=updates
        )
        original_root = app.library.root
        routes = (
            "/api/app/assets/install",
            "/api/app/update/check",
            "/api/app/update/install",
            "/api/app/replay-root",
            "/api/app/shutdown",
        )
        for method in ("GET", "HEAD"):
            for route in routes:
                status, _, _ = self._request(
                    port, method, route, headers={"X-SRL-Token": "test-token"}
                )
                self.assertEqual(status, 405, f"{method} {route}")
        self.assertEqual(assets.starts, 0)
        self.assertEqual(updates.checks, 0)
        self.assertEqual(updates.installs, 0)
        self.assertEqual(app.library.root, original_root)
        self.assertTrue(thread.is_alive())


class ShutdownTest(AppRuntimeBase):
    def test_shutdown_returns_ok_then_stops_serve_forever(self):
        instance, thread, port, _ = self._start(root=None)
        status, _, payload = self._json(
            port, "POST", "/api/app/shutdown", {},
            {"X-SRL-Token": "test-token"},
        )
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        deadline = time.monotonic() + 5
        while thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertFalse(thread.is_alive())

    def test_shutdown_requires_the_token(self):
        _, thread, port, _ = self._start(root=None)
        status, _, error = self._json(port, "POST", "/api/app/shutdown", {})
        self.assertEqual(status, 403)
        self.assertEqual(error["code"], "token_required")
        self.assertTrue(thread.is_alive())


class IndexTokenInjectionTest(AppRuntimeBase):
    def test_index_html_gets_the_token_meta_without_changing_the_file(self):
        ui = self.temp / "ui"
        ui.mkdir()
        index = ui / "index.html"
        index.write_text("<!doctype html><html><head><title>x</title></head>"
                         "<body><div id=root></div></body></html>", encoding="utf-8")
        before = index.read_bytes()
        _, _, port, _ = self._start(root=None, ui_dir=ui)

        status, _, body = self._request(port, "GET", "/")
        self.assertEqual(status, 200)
        text = body.decode("utf-8")
        self.assertIn('<meta name="srl-token" content="test-token">', text)
        self.assertEqual(index.read_bytes(), before)

        status, _, spa = self._request(port, "GET", "/review/anything")
        self.assertEqual(status, 200)
        self.assertIn('name="srl-token"', spa.decode("utf-8"))


class MapAutoBuildCandidateTest(unittest.TestCase):
    def _builder(self, root: Path, stairs_runner):
        from map_autobuild import MapAutoBuilder

        def runner(slug, staging):
            doc = {"schema": "map3d/1", "map": slug,
                   "registration": {"status": "fitted", "method": "test"},
                   "floors": [{"name": "1F", "zBase": 0, "zBand": [0, 3]},
                              {"name": "2F", "zBase": 3, "zBand": [3, 6]}]}
            (staging / f"{slug}.json").write_text(json.dumps(doc), encoding="utf-8")

        return MapAutoBuilder(runner=runner, stairs_runner=stairs_runner, refit_dir=root / "refits", archive_dir=root / "archive",
                              cache_dir=root / "tracks", debug_dir=root / "debug",
                              loader=lambda slug: None, available=True)

    @staticmethod
    def _sidecar_flights(count=1):
        return {"schema": "map3d-stairs/1", "cell": 0.25,
                 "flights": [{"from": 0, "to": 1, "floors": ["1F", "2F"], "cells": [[0.0, 0.0, 0.5]],
                              "evidence": {"climbs": count, "players": 1, "rounds": 1, "matches": 1}}]}

    @staticmethod
    def _candidates(root):
        return sorted((root / "refits" / "villa").iterdir())

    def _write_stairs(self, text):
        def stairs(slug, geometry, cache, out):
            out.mkdir(parents=True, exist_ok=True)
            (out / f"{slug}.json").write_text(text, encoding="utf-8")
        return stairs

    def test_every_refit_is_kept_and_published_geometry_is_never_written(self):
        import map3d

        def snapshot():
            return {path: path.stat().st_mtime_ns for path in map3d.DATA_DIR.rglob("*.json")}

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            before = snapshot()
            builder = self._builder(root, self._write_stairs(json.dumps(self._sidecar_flights())))
            for count in (1, 2, 3):  # identical output within one second must not collide
                builder.enqueue("villa", "test")
                self.assertTrue(builder.wait(5))
                self.assertEqual(len(self._candidates(root)), count)
            self.assertEqual(builder.status("villa")["state"], "ready")
            self.assertIn("published map is unchanged", builder.status("villa")["reason"])
            for folder in self._candidates(root):
                self.assertTrue((folder / "villa.json").is_file())
                self.assertTrue((folder / "stairs" / "villa.json").is_file())
            self.assertEqual(snapshot(), before)

    def test_unusable_stairs_do_not_lose_the_candidate(self):
        bad = {"schema": "map3d-stairs/1", "cell": 0.25}
        for text in (json.dumps({**bad, "flights": [None]}), json.dumps({**bad, "flights": []}), '{"flights": ['):
            with self.subTest(text=text), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                builder = self._builder(root, self._write_stairs(text))
                builder.enqueue("villa", "test")
                self.assertTrue(builder.wait(5))
                self.assertIn("no stairs", builder.status("villa")["reason"])
                folder, = self._candidates(root)
                self.assertEqual([path.name for path in folder.iterdir()], ["villa.json"])

    def test_a_match_already_in_the_newest_candidate_does_not_rebuild(self):
        from map_autobuild import build_reason

        published = {"registration": {"status": "fitted", "matches": ["A"]}}
        candidate = {"registration": {"status": "fitted", "matches": ["A", "B"]}}
        self.assertIsNotNone(build_reason("villa", "B", published))
        self.assertIsNone(build_reason("villa", "B", published, candidate))
        self.assertIsNotNone(build_reason("villa", "C", published, candidate))

    def test_partial_import_rebuilds_once_the_match_has_more_rounds(self):
        from map_autobuild import build_reason

        early, late = {"records": ["R01"]}, {"records": ["R01", "R02"]}
        published = {"registration": {"status": "fitted", "matches": ["A"]}}
        candidate = {"registration": {"matches": ["A", "B"], "fitSources": {"B": early}}}
        self.assertIsNone(build_reason("villa", "B", published, candidate, early))
        self.assertIn("new rounds", build_reason("villa", "B", published, candidate, late))

    def test_archive_never_loses_rounds_and_round_trips(self):
        import map_autobuild as auto

        def doc(rounds, samples, source=None):
            rows = [{"round": n, "players": {}, "tracks": {"p": [[0.2 * i, 1, 2, 3] for i in range(samples)]}}
                    for n in range(rounds)]
            return {"match": "Match-A", "map": "Villa", "rounds": rows, **({"source": source} if source else {})}

        source = {"records": [{"name": "R01.rec"}]}
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "archive"
            target = archive / "Match-A.json.gz"
            full = doc(5, 100)
            self.assertTrue(auto.archive_tracks(full, archive))
            kept = target.read_bytes()
            for lesser in (doc(3, 500, source), doc(5, 50, source), doc(5, 99), full, doc(0, 0)):
                self.assertFalse(auto.archive_tracks(lesser, archive))
                self.assertEqual(target.read_bytes(), kept)
            self.assertTrue(auto.archive_tracks(doc(5, 95, source), archive))  # same rounds, now with hashes
            self.assertFalse(auto.archive_tracks(doc(5, 100), archive))
            self.assertTrue(auto.archive_tracks(doc(6, 100), archive))

            cache = Path(tmp) / "cache"
            with contextlib.redirect_stdout(io.StringIO()):
                auto.main(["restore", "--cache", str(cache), "--archive", str(archive)])
            self.assertEqual(json.loads((cache / "Match-A.json").read_text(encoding="utf-8")), doc(6, 100))

            target.write_bytes(b"damaged")
            with self.assertRaises(OSError):
                auto.archive_tracks(full, archive)
            self.assertEqual(target.read_bytes(), b"damaged")

    def test_import_source_rejects_files_that_changed(self):
        from types import SimpleNamespace
        from map_autobuild import import_source

        with tempfile.TemporaryDirectory() as tmp:
            rec, parser = Path(tmp) / "R01.rec", Path(tmp) / "r6d.exe"
            rec.write_bytes(b"replay")
            parser.write_bytes(b"parser")
            info = rec.stat()
            item = SimpleNamespace(path=rec, size=info.st_size, mtime_ns=info.st_mtime_ns)
            source = import_source([item], parser)
            self.assertEqual([row["name"] for row in source["records"]], ["R01.rec"])
            self.assertNotIn(tmp, json.dumps(source))
            rec.write_bytes(b"replay with more rounds")
            self.assertIsNone(import_source([item], parser))

    def test_real_miner_uses_the_given_geometry_and_cache(self):
        from map_autobuild import run_stairs

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            square = [[100, 100], [120, 100], [120, 120], [100, 120]]
            geometry = {"schema": "map3d/1", "map": "villa",
                        "registration": {"status": "fitted", "method": "test"},
                        "floors": [
                            {"name": "1F", "zBase": 0.0, "zBand": [-1, 2], "footprint": square,
                             "walls": [{"a": [100, 104], "b": [120, 104]}]},
                            {"name": "2F", "zBase": 4.0, "zBand": [2, 6], "footprint": square, "walls": []},
                        ]}
            climb = [[round(i / 5, 2), round(102 + i * 0.24, 3), 105, round(4 * i / 25, 3)]
                     for i in range(26)]
            geometry_path = root / "geometry" / "villa.json"
            geometry_path.parent.mkdir(parents=True)
            geometry_path.write_text(json.dumps(geometry), encoding="utf-8")
            cache = root / "tracks"
            cache.mkdir()
            (cache / "Match-test.json").write_text(json.dumps({
                "match": "Match-test", "map": "Villa", "slug": "villa",
                "rounds": [{"round": None, "tracks": {"p1": climb}}],
            }), encoding="utf-8")
            out = root / "stairs"
            run_stairs("villa", geometry_path, cache, out)
            doc = json.loads((out / "villa.json").read_text(encoding="utf-8"))
            self.assertEqual(doc["schema"], "map3d-stairs/1")
            self.assertEqual(len(doc["flights"]), 1)
            self.assertEqual(doc["flights"][0]["evidence"]["climbs"], 1)


class MapAutoBuildDisabledTest(unittest.TestCase):
    def test_disabled_builder_never_runs_and_reports_a_clear_status(self):
        from map_autobuild import MapAutoBuilder

        calls = []
        builder = MapAutoBuilder(runner=lambda slug, staging: calls.append(slug), available=False)
        self.assertEqual(builder.on_import("clubhouse", "Match-A", {}), None)
        builder.enqueue("clubhouse", "first match on this map")
        status = builder.status("clubhouse")
        self.assertEqual(status["state"], "unavailable")
        self.assertIn("installed app", status["reason"])
        self.assertEqual(calls, [])

    def test_frozen_default_disables_the_builder(self):
        from map_autobuild import MapAutoBuilder

        with mock.patch.object(sys, "frozen", True, create=True):
            builder = MapAutoBuilder()
        self.assertFalse(builder.available)
        self.assertEqual(builder.status("clubhouse")["state"], "unavailable")


if __name__ == "__main__":
    unittest.main()
