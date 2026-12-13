"""Ubisoft map sheets and operator icons: bundled copy plus an optional download.

Since 2026-12-12 the release build fetches the artwork with :func:`fetch_all`
and ships it inside the installed app (``app_paths.bundled_assets_dir``), so an
installed app starts complete. A file missing from the bundle (for example a
map added after the release) can still be downloaded: the UI asks with an
explicit POST, and one background thread fetches into a staging directory
inside the writable assets directory and atomically moves each completed file
into place. A downloaded copy wins over the bundled one when both exist.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable, Sequence

import app_paths
import map3d
from research import fetch_blueprints, fetch_operator_icons

InstallOne = Callable[..., object]


def blueprint_filenames() -> tuple[str, ...]:
    """Every sheet the UI may request, from the shared map catalogue."""
    return tuple(
        f'{slug}-{sheet}.jpg'
        for slug, meta in map3d.MAPS.items()
        for sheet, _ in meta['sheets']
    )


def _slug_for(filename: str) -> str:
    return filename.rsplit('-', 1)[0]


def _within(base: Path, target: Path) -> bool:
    try:
        base_n = os.path.normcase(os.path.realpath(os.fspath(base)))
        target_n = os.path.normcase(os.path.realpath(os.fspath(target)))
        return os.path.commonpath([base_n, target_n]) == base_n
    except (OSError, ValueError):
        return False


def _count(directory: Path, names: Iterable[str]) -> int:
    return sum(1 for name in names if (directory / name).is_file())


class AssetInstaller:
    """Single-run installer for ``<assets>/blueprints`` and ``<assets>/operators``."""

    def __init__(self, directory: Path | None = None, *,
                 blueprint_installer: InstallOne | None = None,
                 operator_installer: InstallOne | None = None,
                 blueprint_files: Sequence[str] | None = None,
                 operator_slugs: Sequence[str] | None = None,
                 downloader: Callable[..., bytes] | None = None,
                 blueprints_dirname: str = 'blueprints',
                 operators_dirname: str = 'operators',
                 bundled_directory: Path | None = None,
                 extra_directories: Sequence[Path] | None = None):
        self.directory = Path(directory) if directory is not None else app_paths.assets_dir()
        # Read-only copy shipped with the app; counts as installed.
        self.bundled_directory = (Path(bundled_directory) if bundled_directory is not None
                                  else app_paths.bundled_assets_dir())
        # Development-only extra sources (for example ui/public artwork).
        self.extra_directories = tuple(Path(entry) for entry in (extra_directories or ()))
        self.blueprints_dirname = blueprints_dirname
        self.operators_dirname = operators_dirname
        self.blueprint_files = tuple(blueprint_files) if blueprint_files is not None else blueprint_filenames()
        self.operator_slugs = tuple(operator_slugs) if operator_slugs is not None else fetch_operator_icons.OPERATOR_SLUGS
        self._blueprint_installer = blueprint_installer or fetch_blueprints.install
        self._operator_installer = operator_installer or fetch_operator_icons.install
        self._downloader = downloader
        self._lock = threading.RLock()
        self._thread: threading.Thread | None = None
        self._done = 0
        self._current: str | None = None
        self._errors: list[str] = []
        self._last_run: str | None = None

    # -- read-only state ---------------------------------------------------

    def _have(self, dirname: str, name: str) -> bool:
        return any((base / dirname / name).is_file()
                   for base in (self.directory, self.bundled_directory, *self.extra_directories))

    def _counts(self) -> tuple[int, int]:
        blueprints = sum(1 for name in self.blueprint_files if self._have(self.blueprints_dirname, name))
        operators = sum(1 for slug in self.operator_slugs if self._have(self.operators_dirname, f'{slug}.png'))
        return blueprints, operators

    def _downloading(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def status(self) -> dict:
        with self._lock:
            have_bp, have_op = self._counts()
            expected_bp, expected_op = len(self.blueprint_files), len(self.operator_slugs)
            complete = have_bp == expected_bp and have_op == expected_op
            downloading = self._downloading()
            errors = list(self._errors)
            if downloading:
                state = 'downloading'
            elif complete:
                state = 'ready'
            elif errors:
                state = 'partial' if (have_bp or have_op) else 'error'
            elif not have_bp and not have_op:
                state = 'missing'
            else:
                state = 'partial'
            error = '; '.join(errors) if errors else None
            done = self._done if (downloading or self._last_run is not None) else have_bp + have_op
            return {
                'state': state,
                'blueprints': {'have': have_bp, 'expected': expected_bp},
                'operators': {'have': have_op, 'expected': expected_op},
                'progress': {
                    'done': done,
                    'total': expected_bp + expected_op,
                    'current': self._current,
                },
                'error': error,
                'lastRun': self._last_run,
            }

    # -- start -------------------------------------------------------------

    def start(self) -> dict:
        """Start the download if it is not already running (idempotent)."""
        with self._lock:
            if self._downloading():
                return self.status()
            self._errors = []
            self._done = 0
            self._current = None
            thread = threading.Thread(target=self._run, name='srl-assets', daemon=True)
            self._thread = thread
            thread.start()
        return self.status()

    # -- worker ------------------------------------------------------------

    def _call(self, installer: InstallOne, slug: str, output: Path) -> object:
        if self._downloader is not None:
            return installer(slug, output, downloader=self._downloader)
        return installer(slug, output)

    def _move(self, source: Path, target: Path) -> None:
        target.parent.mkdir(parents=True, exist_ok=True)
        os.replace(source, target)

    def _run(self) -> None:
        staging: Path | None = None
        try:
            self.directory.mkdir(parents=True, exist_ok=True)
            staging = Path(tempfile.mkdtemp(prefix='.staging-', dir=self.directory))
            self._install_blueprints(staging)
            self._install_operators(staging)
        except Exception as exc:  # noqa: BLE001 - keep the app running with a readable state
            with self._lock:
                self._errors.append(str(exc) or exc.__class__.__name__)
        finally:
            if staging is not None:
                shutil.rmtree(staging, ignore_errors=True)
            with self._lock:
                self._current = None
                self._last_run = datetime.now(timezone.utc).isoformat(timespec='seconds')
                self._thread = None

    def _install_blueprints(self, staging: Path) -> None:
        by_slug: dict[str, list[str]] = {}
        for name in self.blueprint_files:
            by_slug.setdefault(_slug_for(name), []).append(name)
        staging_bp = staging / self.blueprints_dirname
        final_bp = self.directory / self.blueprints_dirname
        for slug, names in by_slug.items():
            missing = [name for name in names if not self._have(self.blueprints_dirname, name)]
            if not missing:
                with self._lock:
                    self._done += len(names)
                continue
            try:
                self._call(self._blueprint_installer, slug, staging_bp)
                for name in names:
                    source = staging_bp / name
                    if not source.is_file() or not _within(staging, source):
                        raise ValueError(f'{slug}: download did not produce {name}')
                    with self._lock:
                        self._current = name
                    self._move(source, final_bp / name)
                    with self._lock:
                        self._done += 1
            except Exception as exc:  # noqa: BLE001 - record and continue with the next map
                with self._lock:
                    self._errors.append(f'{slug}: {exc}')

    def _install_operators(self, staging: Path) -> None:
        staging_op = staging / self.operators_dirname
        final_op = self.directory / self.operators_dirname
        for slug in self.operator_slugs:
            name = f'{slug}.png'
            if self._have(self.operators_dirname, name):
                with self._lock:
                    self._done += 1
                continue
            try:
                self._call(self._operator_installer, slug, staging_op)
                source = staging_op / name
                if not source.is_file() or not _within(staging, source):
                    raise ValueError(f'{slug}: download did not produce {name}')
                with self._lock:
                    self._current = name
                self._move(source, final_op / name)
                with self._lock:
                    self._done += 1
            except Exception as exc:  # noqa: BLE001 - record and continue with the next operator
                with self._lock:
                    self._errors.append(f'{slug}: {exc}')


def fetch_all(directory: Path) -> AssetInstaller:
    """Download every map sheet and operator icon into ``directory`` (blocking).

    Used by the release build to bundle the artwork. Ignores any bundled copy so
    the result is complete on its own.
    """
    installer = AssetInstaller(directory, bundled_directory=Path(directory))
    installer._run()  # noqa: SLF001 - synchronous use of the same worker
    return installer


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--fetch', type=Path, required=True,
                        help='directory to fill with blueprints/ and operators/')
    args = parser.parse_args(argv)
    status = fetch_all(args.fetch).status()
    print(f"blueprints {status['blueprints']['have']}/{status['blueprints']['expected']}, "
          f"operators {status['operators']['have']}/{status['operators']['expected']}")
    if status['state'] != 'ready':
        print(f"incomplete: {status['error'] or status['state']}", file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
