"""Tests for app_paths: dev/frozen locations, config precedence and replay
folder detection.  Registry and filesystem roots are injected, so the tests
never depend on the host machine."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import app_paths

REPO = Path(app_paths.__file__).resolve().parent


class DevAndFrozenPathsTest(unittest.TestCase):
    def test_dev_paths_keep_every_existing_default(self):
        with mock.patch.object(sys, "frozen", False, create=True):
            with mock.patch.dict(os.environ, {}, clear=True):
                self.assertFalse(app_paths.is_frozen())
                self.assertEqual(app_paths.resource_dir(), REPO)
                self.assertEqual(app_paths.user_data_dir(), REPO / "out")
                self.assertEqual(app_paths.cache_dir(), REPO / "out")
                self.assertEqual(app_paths.aim_db_path(), REPO / "out" / "aim.sqlite")
                self.assertEqual(app_paths.config_path(), REPO / "out" / "config.json")
                self.assertEqual(app_paths.log_file(), REPO / "out" / "logs" / "server.log")
                self.assertEqual(app_paths.assets_dir(), REPO / "out" / "assets")
                self.assertEqual(app_paths.parser_path(), REPO / "r6d.exe")
                self.assertEqual(app_paths.ui_dir(), REPO / "ui" / "dist")
                self.assertEqual(app_paths.bundled_map3d_dir(), REPO / "research" / "map3d")
                self.assertEqual(app_paths.writable_map3d_dir(), REPO / "research" / "map3d")
                self.assertEqual(app_paths.track_cache_dir(), REPO / "out" / "map3d" / "tracks")
                self.assertEqual(app_paths.map3d_debug_dir(), REPO / "out" / "map3d")

    def test_dev_public_artwork_has_its_own_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            public = root / "ui" / "public"
            (public / "blueprints").mkdir(parents=True)
            with mock.patch.object(sys, "frozen", False, create=True), \
                    mock.patch.object(app_paths, "resource_dir", lambda: root):
                self.assertEqual(app_paths.dev_public_assets_dir(), public)
                self.assertEqual(app_paths.bundled_assets_dir(), root / "assets",
                                 'the bundled installer directory is unchanged')

    def test_frozen_paths_use_bundle_for_resources_and_localappdata_for_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            # resource_dir() resolves; the CI temp dir is an 8.3 short path.
            root = Path(tmp).resolve()
            bundle = root / "bundle"
            appdata = root / "LocalAppData"
            executable = root / "Program Files" / "SiegeReplayLab.exe"
            bundle.mkdir()
            executable.parent.mkdir()
            executable.write_text("", encoding="utf-8")
            with mock.patch.object(sys, "frozen", True, create=True), \
                    mock.patch.object(sys, "_MEIPASS", str(bundle), create=True), \
                    mock.patch.object(sys, "executable", str(executable), create=True), \
                    mock.patch.dict(os.environ, {"LOCALAPPDATA": str(appdata)}, clear=True):
                data = appdata / "SiegeReplayLab"
                self.assertTrue(app_paths.is_frozen())
                self.assertEqual(app_paths.resource_dir(), bundle)
                self.assertEqual(app_paths.parser_path(), bundle / "r6d.exe")
                self.assertEqual(app_paths.ui_dir(), bundle / "ui" / "dist")
                self.assertEqual(app_paths.bundled_map3d_dir(), bundle / "research" / "map3d")
                self.assertEqual(app_paths.user_data_dir(), data)
                self.assertEqual(app_paths.cache_dir(), data)
                self.assertEqual(app_paths.aim_db_path(), data / "aim.sqlite")
                self.assertEqual(app_paths.config_path(), data / "config.json")
                self.assertEqual(app_paths.log_file(), data / "logs" / "server.log")
                self.assertEqual(app_paths.assets_dir(), data / "assets")
                self.assertEqual(app_paths.writable_map3d_dir(), data / "map3d")
                self.assertEqual(app_paths.track_cache_dir(), data / "map3d" / "tracks")
                self.assertEqual(app_paths.map3d_debug_dir(), data / "map3d")

    def test_frozen_falls_back_to_executable_dir_without_meipass(self):
        with tempfile.TemporaryDirectory() as tmp:
            # resource_dir() resolves; the CI temp dir is an 8.3 short path.
            root = Path(tmp).resolve()
            executable = root / "SiegeReplayLab.exe"
            executable.write_text("", encoding="utf-8")
            with mock.patch.object(sys, "frozen", True, create=True), \
                    mock.patch.object(sys, "executable", str(executable), create=True), \
                    mock.patch.dict(os.environ, {"LOCALAPPDATA": str(root / "appdata")}, clear=True):
                self.assertFalse(hasattr(sys, "_MEIPASS") and sys._MEIPASS)
                self.assertEqual(app_paths.resource_dir(), executable.parent)

    def test_srl_data_dir_overrides_the_writable_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            override = Path(tmp) / "custom data"
            with mock.patch.object(sys, "frozen", True, create=True), \
                    mock.patch.dict(os.environ, {"SRL_DATA_DIR": str(override.absolute()),
                                                 "LOCALAPPDATA": str(Path(tmp) / "ignored")},
                                    clear=True):
                self.assertEqual(app_paths.user_data_dir(), override.absolute())
                self.assertEqual(app_paths.config_path(), override.absolute() / "config.json")
                self.assertEqual(app_paths.writable_map3d_dir(), override.absolute() / "map3d")


class ConfigTest(unittest.TestCase):
    def test_config_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "nested" / "config.json"
            app_paths.save_config({"replay_root": "C:/Replays"}, target)
            self.assertEqual(app_paths.load_config(target), {"replay_root": "C:/Replays"})
            self.assertEqual(app_paths.load_config(Path(tmp) / "missing.json"), {})

    def test_precedence_cli_then_env_then_config_then_auto(self):
        cli = Path("cli-root")
        env = Path("env-root")
        config = {"replay_root": "config-root"}
        auto = [Path("auto-root")]
        self.assertEqual(
            app_paths.resolve_replay_root(cli, environ={"R6_REPLAY_ROOT": "env-root"},
                                          config=config, candidates=auto),
            (cli, "cli"),
        )
        self.assertEqual(
            app_paths.resolve_replay_root(environ={"R6_REPLAY_ROOT": str(env)},
                                          config=config, candidates=auto),
            (env, "env"),
        )
        self.assertEqual(
            app_paths.resolve_replay_root(environ={}, config=config, candidates=auto),
            (Path("config-root"), "config"),
        )
        self.assertEqual(
            app_paths.resolve_replay_root(environ={}, config={}, candidates=auto),
            (auto[0], "auto"),
        )
        self.assertEqual(app_paths.resolve_replay_root(environ={}, config={}, candidates=[]),
                         (None, None))

    def test_config_file_is_read_through_the_data_dir_override(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "data"
            with mock.patch.dict(os.environ, {"SRL_DATA_DIR": str(data)}, clear=True), \
                    mock.patch.object(sys, "frozen", False, create=True):
                app_paths.save_config({"replay_root": str(Path(tmp) / "Saved")})
                self.assertEqual(app_paths.resolve_replay_root(environ={}, candidates=[]),
                                 (Path(tmp) / "Saved", "config"))


class CandidateDetectionTest(unittest.TestCase):
    def _siege_folder(self, base, name="Tom Clancy's Rainbow Six Siege X"):
        folder = base / name / "MatchReplay"
        folder.mkdir(parents=True)
        return folder

    def test_ubisoft_bases_and_steam_library_vdf(self):
        with tempfile.TemporaryDirectory() as tmp:
            # resource_dir() resolves; the CI temp dir is an 8.3 short path.
            root = Path(tmp).resolve()
            ubisoft_game = self._siege_folder(root / "ubisoft-games")
            legacy_game = self._siege_folder(root / "ubisoft-games",
                                             "Tom Clancy's Rainbow Six Siege")

            steam = root / "Steam"
            (steam / "steamapps").mkdir(parents=True)
            first = self._siege_folder(steam / "steamapps" / "common")
            library = root / "OtherLibrary"
            (library / "steamapps").mkdir(parents=True)
            second = self._siege_folder(library / "steamapps" / "common")
            vdf = steam / "steamapps" / "libraryfolders.vdf"
            vdf.write_text(
                '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"'
                + str(library).replace("\\", "\\\\")
                + '"\n\t}\n}\n',
                encoding="utf-8",
            )

            def registry(key, value):
                if key == app_paths._STEAM_KEY and value == "SteamPath":
                    return str(steam)
                return None

            found = app_paths.detect_replay_roots(
                registry=registry,
                ubisoft_bases=[root / "ubisoft-games"],
                environ={"ProgramFiles(x86)": str(root / "no-program-files")},
            )
            for path in (ubisoft_game, legacy_game, first, second):
                self.assertIn(path, found)
            self.assertEqual(len(found), len(set(os.path.normcase(os.fspath(p)) for p in found)))

    def test_ubisoft_launcher_registry_install_dir_is_used(self):
        with tempfile.TemporaryDirectory() as tmp:
            # resource_dir() resolves; the CI temp dir is an 8.3 short path.
            root = Path(tmp).resolve()
            install = root / "Ubisoft Launcher"
            game = self._siege_folder(install / "games")

            def registry(key, value):
                if key == app_paths._UBISOFT_LAUNCHER_KEY and value == "InstallDir":
                    return str(install)
                return None

            found = app_paths.detect_replay_roots(
                registry=registry,
                steam_libraries=[],
                environ={"ProgramFiles(x86)": str(root / "no-program-files")},
            )
            self.assertEqual(found, [game])

    def test_only_existing_dirs_are_returned_and_duplicates_are_removed(self):
        with tempfile.TemporaryDirectory() as tmp:
            # resource_dir() resolves; the CI temp dir is an 8.3 short path.
            root = Path(tmp).resolve()
            present = self._siege_folder(root / "games")
            missing = root / "games" / "Tom Clancy's Rainbow Six Siege" / "MatchReplay"
            self.assertFalse(missing.exists())
            found = app_paths.detect_replay_roots(
                registry=lambda key, value: None,
                ubisoft_bases=[root / "games", root / "games"],
                steam_libraries=[],
                environ={},
            )
            self.assertEqual(found, [present])


class InstanceMutexTest(unittest.TestCase):
    """The app mutex is only created by a frozen Windows build."""

    def test_dev_build_creates_no_mutex(self):
        with mock.patch.object(app_paths, "is_frozen", return_value=False):
            self.assertIsNone(app_paths.acquire_instance_mutex())

    def test_non_windows_frozen_build_creates_no_mutex(self):
        if os.name == "nt":
            self.skipTest("host is Windows; the non-Windows guard is not exercised")
        with mock.patch.object(app_paths, "is_frozen", return_value=True):
            self.assertIsNone(app_paths.acquire_instance_mutex())

    def test_posix_guard_short_circuits_even_when_frozen(self):
        with mock.patch.object(app_paths.os, "name", "posix"), mock.patch.object(
            app_paths, "is_frozen", return_value=True
        ):
            self.assertIsNone(app_paths.acquire_instance_mutex())

    def test_failure_to_create_the_mutex_is_swallowed(self):
        with mock.patch.object(app_paths.os, "name", "nt"), mock.patch.object(
            app_paths, "is_frozen", return_value=True
        ), mock.patch.dict(sys.modules, {"ctypes": None}):
            self.assertIsNone(app_paths.acquire_instance_mutex())

    @unittest.skipUnless(os.name == "nt", "named mutexes are Windows-only")
    def test_frozen_windows_build_creates_the_named_mutex(self):
        name = f"{app_paths.INSTANCE_MUTEX_NAME}-test-{os.getpid()}"
        with mock.patch.object(app_paths, "is_frozen", return_value=True):
            first = app_paths.acquire_instance_mutex(name)
            second = app_paths.acquire_instance_mutex(name)
        try:
            self.assertTrue(first)
            self.assertTrue(second)
        finally:
            app_paths.release_instance_mutex(first)
            app_paths.release_instance_mutex(second)


if __name__ == "__main__":
    unittest.main()
