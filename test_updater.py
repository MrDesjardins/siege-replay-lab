"""Tests for the GitHub Releases updater: version comparison, release and
asset selection, the offline feed override, download/checksum handling, the
launch contract, throttling/caching and the token-guarded HTTP routes.

No test performs a network request: feeds and assets are local ``file://``
URLs, or the opener is injected.
"""

import hashlib
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import server
import updater

INSTALLER = b"a tiny fake installer payload"


def _write_release(directory: Path, *, tag="v0.3.0", body="Release notes.",
                   with_installer=True, with_checksums=True, installer_bytes=INSTALLER,
                   checksum=None, name_override=None):
    directory.mkdir(parents=True, exist_ok=True)
    installer_name = updater.installer_name_for_tag(tag)
    asset_name = name_override or installer_name
    installer_path = directory / asset_name
    installer_path.write_bytes(installer_bytes)
    digest = hashlib.sha256(installer_bytes).hexdigest()
    if checksum is not None:
        digest = checksum
    sums_path = directory / "SHA256SUMS.txt"
    sums_path.write_text(f"{digest}  {asset_name}\n", encoding="utf-8")
    assets = []
    if with_installer:
        assets.append({"name": asset_name,
                       "browser_download_url": installer_path.as_uri()})
    if with_checksums:
        assets.append({"name": "SHA256SUMS.txt",
                       "browser_download_url": sums_path.as_uri()})
    feed = {
        "tag_name": tag,
        "name": tag,
        "body": body,
        "published_at": "2026-12-11T00:00:00Z",
        "html_url": f"https://github.com/MrDesjardins/siege-replay-lab/releases/tag/{tag}",
        "draft": False,
        "prerelease": False,
        "assets": assets,
    }
    feed_path = directory / "feed.json"
    feed_path.write_text(json.dumps(feed), encoding="utf-8")
    return feed_path, installer_path, sums_path, feed


def _feed_env(feed_path: Path, *, dev=False, allow_install=False):
    environ = {"SRL_UPDATE_FEED": str(feed_path)}
    if dev:
        environ["SRL_UPDATE_FORCE_CHECK"] = "1"
        if allow_install:
            environ["SRL_UPDATE_ALLOW_DEV_INSTALL"] = "1"
    return environ


class SemverTest(unittest.TestCase):
    def test_parses_tags_with_and_without_v(self):
        self.assertIsNotNone(updater.parse_version("v0.2.0"))
        self.assertIsNotNone(updater.parse_version("0.2.0"))
        self.assertIsNotNone(updater.parse_version("0.2.0-rc.1"))
        self.assertIsNotNone(updater.parse_version("v1.2.3+build.5"))
        self.assertIsNone(updater.parse_version("nightly"))
        self.assertIsNone(updater.parse_version("v0.2"))
        self.assertIsNone(updater.parse_version(None))

    def test_release_sorts_above_prereleases(self):
        self.assertTrue(updater.is_newer("0.2.0", "0.2.0-rc.1"))
        self.assertTrue(updater.is_newer("0.2.0-rc.2", "0.2.0-rc.1"))
        self.assertFalse(updater.is_newer("0.2.0-rc.1", "0.2.0"))
        self.assertTrue(updater.is_newer("0.10.0", "0.9.9"))

    def test_prerelease_identifiers_follow_numeric_ordering(self):
        self.assertTrue(updater.is_newer("1.0.0-rc.10", "1.0.0-rc.2"))
        self.assertTrue(updater.is_newer("1.0.0-alpha", "1.0.0-1"))

    def test_dev_build_is_below_every_release(self):
        self.assertTrue(updater.is_newer("0.2.0", "0.0.0-dev"))
        self.assertFalse(updater.is_newer("0.0.0-dev", "0.2.0"))
        self.assertTrue(updater.is_dev_build("0.0.0-dev"))
        self.assertFalse(updater.is_dev_build("0.2.0"))

    def test_installer_name_matches_the_release_contract(self):
        self.assertEqual(updater.installer_name_for_tag("v0.2.0"),
                         "SiegeReplayLab-Setup-0.2.0.exe")
        self.assertEqual(updater.installer_name_for_tag("0.3.0-rc.1"),
                         "SiegeReplayLab-Setup-0.3.0-rc.1.exe")


class UpdateServiceBase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.temp = Path(self._tmp.name)
        self.data = self.temp / "data"

    def service(self, feed_path, *, current="0.1.0", dev=False, allow_install=False,
                launcher=None, shutdown=None, shutdown_delay=0.0, opener=None,
                clock=None, max_installer_bytes=updater.DEFAULT_MAX_INSTALLER_BYTES):
        return updater.UpdateService(
            self.data,
            current_version=current,
            environ=_feed_env(feed_path, dev=dev, allow_install=allow_install),
            launcher=launcher,
            shutdown=shutdown,
            shutdown_delay=shutdown_delay,
            opener=opener,
            clock=clock,
            max_installer_bytes=max_installer_bytes,
        )


class UpdateCheckTest(UpdateServiceBase):
    def test_dev_build_is_disabled_by_default(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        calls = []

        def opener(request, timeout=5):
            calls.append(request.full_url)
            return urllib.request.urlopen(request, timeout=timeout)

        service = updater.UpdateService(self.data, current_version="0.0.0-dev",
                                        environ={"SRL_UPDATE_FEED": str(feed_path)},
                                        opener=opener)
        self.assertEqual(service.status()["state"], "disabled_dev")
        self.assertEqual(service.status()["updateCheck"], "disabled_dev")
        service.maybe_check_on_startup()
        time.sleep(0.05)
        self.assertEqual(calls, [])

    def test_force_check_lets_a_dev_build_see_the_release(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        service = self.service(feed_path, current="0.0.0-dev", dev=True)
        status = service.force_check()
        self.assertEqual(status["state"], "available")
        self.assertEqual(status["latest"]["version"], "0.3.0")

    def test_missing_installer_is_not_installable(self):
        feed_path, _, _, _ = _write_release(self.temp / "release", with_installer=False)
        service = self.service(feed_path)
        status = service.force_check()
        self.assertEqual(status["state"], "up_to_date")
        self.assertIn("SiegeReplayLab-Setup-0.3.0.exe", status["error"])

    def test_missing_checksums_is_not_installable(self):
        feed_path, _, _, _ = _write_release(self.temp / "release", with_checksums=False)
        service = self.service(feed_path)
        status = service.force_check()
        self.assertEqual(status["state"], "up_to_date")
        self.assertIn("SHA256SUMS.txt", status["error"])

    def test_release_notes_are_trimmed_and_plain(self):
        feed_path, _, _, _ = _write_release(self.temp / "release", body="x" * 5000)
        service = self.service(feed_path)
        status = service.force_check()
        self.assertLessEqual(len(status["latest"]["notes"]), updater.NOTES_LIMIT)

    def test_prerelease_is_skipped_as_no_update(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        feed = json.loads(feed_path.read_text(encoding="utf-8"))
        feed["prerelease"] = True
        feed_path.write_text(json.dumps(feed), encoding="utf-8")
        service = self.service(feed_path)
        status = service.force_check()
        self.assertEqual(status["state"], "up_to_date")
        self.assertIn("prerelease", status["error"])

    def test_invalid_tag_reports_an_error(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        feed = json.loads(feed_path.read_text(encoding="utf-8"))
        feed["tag_name"] = "nightly"
        feed_path.write_text(json.dumps(feed), encoding="utf-8")
        service = self.service(feed_path)
        status = service.force_check()
        self.assertEqual(status["state"], "error")
        self.assertIn("not a version", status["error"])

    def test_rate_limit_and_offline_errors_are_readable(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")

        def rate_limited(request, timeout=5):
            raise urllib.error.HTTPError(request.full_url, 403, "rate limit", {}, None)

        service = self.service(feed_path, opener=rate_limited)
        status = service.force_check()
        self.assertEqual(status["state"], "error")
        self.assertIn("rate limit", status["error"].lower())

        def offline(request, timeout=5):
            raise urllib.error.URLError("no network")

        service = self.service(feed_path, opener=offline)
        status = service.force_check()
        self.assertEqual(status["state"], "error")
        self.assertIn("could not reach", status["error"].lower())

    def test_host_allowlist_when_there_is_no_override(self):
        for allowed in ("https://github.com/a/b",
                        "https://objects.githubusercontent.com/a",
                        "https://release-assets.githubusercontent.com/a"):
            self.assertEqual(updater.validate_download_url(allowed), allowed)
        for rejected in ("https://evil.example/file.exe",
                         "http://github.com/a",
                         "ftp://github.com/a",
                         "file:///C:/x.exe"):
            with self.assertRaises(updater.UpdateError):
                updater.validate_download_url(rejected)

    def test_override_allows_local_file_assets(self):
        local = (self.temp / "x.exe").as_uri()
        self.assertEqual(updater.validate_download_url(local, allow_override=True), local)
        with self.assertRaises(updater.UpdateError):
            updater.validate_download_url("gopher://x", allow_override=True)

    def test_non_github_asset_url_is_rejected_without_override(self):
        service = updater.UpdateService(self.data, current_version="0.1.0", environ={})
        release = {
            "tag_name": "v0.3.0",
            "name": "v0.3.0",
            "assets": [
                {"name": "SiegeReplayLab-Setup-0.3.0.exe",
                 "browser_download_url": "https://evil.example/setup.exe"},
                {"name": "SHA256SUMS.txt",
                 "browser_download_url": "https://evil.example/SHA256SUMS.txt"},
            ],
        }
        with self.assertRaises(updater.UpdateError):
            service._normalise_release(release)


class InstallTest(UpdateServiceBase):
    def _ready(self, **kwargs):
        feed_path, installer, sums, feed = _write_release(self.temp / "release", **kwargs)
        launched = []
        shutdown = threading.Event()
        service = self.service(
            feed_path,
            launcher=lambda command: launched.append(command),
            shutdown=shutdown.set,
        )
        status = service.force_check()
        self.assertEqual(status["state"], "available")
        return service, launched, shutdown, installer

    def test_successful_install_launches_the_exact_command_and_shuts_down(self):
        service, launched, shutdown, installer = self._ready()
        service.start_install()
        service.wait(5)
        final = self.data / "updates" / installer.name
        self.assertTrue(final.is_file())
        self.assertFalse((self.data / "updates" / f"{installer.name}.part").exists())
        self.assertEqual(len(launched), 1)
        self.assertEqual(launched[0], [str(final), *updater.INSTALLER_ARGS])
        self.assertTrue(shutdown.wait(2))
        status = service.status()
        self.assertEqual(status["state"], "launching")
        self.assertIsNone(status["error"])

    def test_install_is_idempotent_while_it_is_running(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        launched = []
        started = threading.Event()
        release = threading.Event()

        def launcher(command):
            launched.append(command)
            started.set()
            release.wait(3)

        service = self.service(feed_path, launcher=launcher)
        self.assertEqual(service.force_check()["state"], "available")
        first = service.start_install()
        self.assertIn(first["state"], ("downloading", "verifying", "launching"))
        self.assertTrue(started.wait(5))
        second = service.start_install()
        self.assertIn(second["state"], ("downloading", "verifying", "launching"))
        release.set()
        service.wait(5)
        self.assertEqual(len(launched), 1)

    def test_checksum_mismatch_deletes_the_file_and_never_launches(self):
        service, launched, shutdown, installer = self._ready(checksum="0" * 64)
        service.start_install()
        service.wait(5)
        status = service.status()
        self.assertEqual(status["state"], "error")
        self.assertIn("sha-256", status["error"].lower())
        self.assertEqual(launched, [])
        self.assertFalse(shutdown.is_set())
        self.assertFalse((self.data / "updates" / installer.name).exists())
        self.assertFalse((self.data / "updates" / f"{installer.name}.part").exists())

    def test_size_cap_aborts_the_download(self):
        feed_path, _, _, _ = _write_release(self.temp / "release",
                                            installer_bytes=b"0123456789")
        launched = []
        shutdown = threading.Event()
        service = self.service(feed_path, launcher=launched.append,
                               shutdown=shutdown.set, max_installer_bytes=4)
        self.assertEqual(service.force_check()["state"], "available")
        service.start_install()
        service.wait(5)
        status = service.status()
        self.assertEqual(status["state"], "error")
        self.assertIn("larger", status["error"].lower())
        self.assertEqual(launched, [])
        self.assertFalse(shutdown.is_set())

    def test_dev_install_is_refused_without_the_override(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        launched = []
        service = updater.UpdateService(
            self.data,
            current_version="0.0.0-dev",
            environ=_feed_env(feed_path, dev=True),
            launcher=launched.append,
        )
        self.assertEqual(service.force_check()["state"], "available")
        with self.assertRaises(updater.UpdateError) as caught:
            service.start_install()
        self.assertIn("development build", str(caught.exception))
        self.assertEqual(launched, [])

    def test_dev_install_is_allowed_with_the_override(self):
        feed_path, installer, _, _ = _write_release(self.temp / "release")
        launched = []
        service = updater.UpdateService(
            self.data,
            current_version="0.0.0-dev",
            environ=_feed_env(feed_path, dev=True, allow_install=True),
            launcher=launched.append,
            shutdown=lambda: None,
            shutdown_delay=0,
        )
        self.assertEqual(service.force_check()["state"], "available")
        service.start_install()
        service.wait(5)
        self.assertEqual(service.status()["state"], "launching")
        self.assertEqual(len(launched), 1)

    def test_install_when_no_newer_release_is_refused(self):
        feed_path, _, _, _ = _write_release(self.temp / "release", tag="v0.1.0")
        service = self.service(feed_path, current="9.0.0")
        self.assertEqual(service.force_check()["state"], "up_to_date")
        with self.assertRaises(updater.UpdateError) as caught:
            service.start_install()
        self.assertIn("no newer", str(caught.exception).lower())

    def test_install_before_a_check_is_refused(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        service = self.service(feed_path)
        with self.assertRaises(updater.UpdateError):
            service.start_install()


class ThrottleAndCacheTest(UpdateServiceBase):
    def test_automatic_check_is_throttled_and_cached(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")
        now = [1000.0]
        calls = []

        def opener(request, timeout=5):
            calls.append(request.full_url)
            return urllib.request.urlopen(request, timeout=timeout)

        service = self.service(feed_path, opener=opener, clock=lambda: now[0])
        service.maybe_check_on_startup()
        service.wait(5)
        self.assertEqual(len(calls), 1)
        self.assertEqual(service.status()["state"], "available")

        service.maybe_check_on_startup()
        service.wait(5)
        self.assertEqual(len(calls), 1)

        now[0] += updater.CHECK_INTERVAL_SECONDS + 1
        service.maybe_check_on_startup()
        service.wait(5)
        self.assertEqual(len(calls), 2)

        now[0] += updater.MANUAL_CHECK_INTERVAL_SECONDS + 1
        service.force_check()
        self.assertEqual(len(calls), 3)
        service.force_check()
        self.assertEqual(len(calls), 3)

    def test_cached_result_survives_a_restart_without_network(self):
        feed_path, _, _, _ = _write_release(self.temp / "release")

        def opener(request, timeout=5):
            return urllib.request.urlopen(request, timeout=timeout)

        first = self.service(feed_path, opener=opener)
        self.assertEqual(first.force_check()["state"], "available")
        self.assertTrue((self.data / "update-check.json").is_file())

        def must_not_run(request, timeout=5):
            raise AssertionError("a cached check should not hit the network")

        second = self.service(feed_path, opener=must_not_run)
        status = second.status()
        self.assertEqual(status["state"], "available")
        self.assertEqual(status["latest"]["version"], "0.3.0")


class UpdateHttpTest(UpdateServiceBase):
    def setUp(self):
        super().setUp()
        self.servers = []

    def tearDown(self):
        for instance, thread in self.servers:
            if thread.is_alive():
                instance.shutdown()
            instance.server_close()
            thread.join(timeout=5)
        super().tearDown()

    def _start(self, feed_path):
        parser = self.temp / "fake_parser.py"
        parser.write_text("import sys\nprint('{}')\n", encoding="utf-8")
        library = server.ReplayLibrary(None, parser=parser, cache_dir=self.data / "cache")
        app = server.AppRuntime(library, token="test-token", config_path=self.data / "config.json",
                                data_dir=self.data, log_file=None)
        launched = []
        service = updater.UpdateService(
            self.data,
            current_version="0.1.0",
            environ={"SRL_UPDATE_FEED": str(feed_path)},
            launcher=launched.append,
            shutdown=lambda: None,
            shutdown_delay=0,
        )
        instance = server.create_server("127.0.0.1", 0, library, None, None, app,
                                        None, updates=service)
        instance.quiet = True
        thread = threading.Thread(target=instance.serve_forever, daemon=True)
        thread.start()
        self.servers.append((instance, thread))
        return instance.server_address[1], service, launched

    def _request(self, port, method, path, headers=None):
        request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method,
                                         data=b"{}" if method == "POST" else None,
                                         headers={"Content-Type": "application/json",
                                                  **(headers or {})})
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(request, timeout=20) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read())

    def test_status_check_and_install_routes(self):
        feed_path, installer, _, _ = _write_release(self.temp / "release")
        port, service, launched = self._start(feed_path)

        status, payload = self._request(port, "GET", "/api/app/update")
        self.assertEqual(status, 200)
        self.assertEqual(payload["currentVersion"], "0.1.0")
        self.assertIn(payload["state"], ("idle", "up_to_date"))

        status, _ = self._request(port, "POST", "/api/app/update/check")
        self.assertEqual(status, 403)
        status, _ = self._request(port, "POST", "/api/app/update/install")
        self.assertEqual(status, 403)

        status, payload = self._request(port, "POST", "/api/app/update/check",
                                        {"X-SRL-Token": "test-token"})
        self.assertEqual(status, 202)
        self.assertEqual(payload["state"], "available")
        self.assertEqual(payload["latest"]["version"], "0.3.0")

        status, payload = self._request(port, "POST", "/api/app/update/install",
                                        {"X-SRL-Token": "test-token"})
        self.assertEqual(status, 202)
        self.assertIn(payload["state"], ("downloading", "verifying", "launching"))
        service.wait(5)
        self.assertEqual(len(launched), 1)
        self.assertTrue((self.data / "updates" / installer.name).is_file())

        status, payload = self._request(port, "GET", "/api/app/status")
        self.assertEqual(status, 200)
        self.assertEqual(payload["update"]["latestVersion"], "0.3.0")

    def test_install_route_refuses_when_nothing_is_available(self):
        feed_path, _, _, _ = _write_release(self.temp / "release", tag="v0.1.0")
        port, _, _ = self._start(feed_path)
        self._request(port, "POST", "/api/app/update/check",
                      {"X-SRL-Token": "test-token"})
        status, payload = self._request(port, "POST", "/api/app/update/install",
                                        {"X-SRL-Token": "test-token"})
        self.assertEqual(status, 409)
        self.assertIn("no newer", payload["error"].lower())


if __name__ == "__main__":
    unittest.main()
