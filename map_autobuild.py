"""Build or re-fit a map's 3D geometry when a match on it is imported.

The server's aim import calls :meth:`MapAutoBuilder.on_import` after a match was
stored. That step is cheap and never raises: it caches the match's positions
(5 Hz, ``out/map3d/tracks/<match>.json``, the format of
``research/map3d/collect_tracks.py``) from the payload the import already
decoded, then queues a build when the map needs one:

* no published ``research/map3d/<slug>.json``, or only an ``unregistered``
  (extraction-only) one: build it from the cached matches of that map;
* a registration from a single match, and this match is not part of it:
  re-fit with both (cheap enough: one background build of a few minutes).

Builds run one at a time on a daemon thread, each in a child process
(``build_map3d.py <slug> --no-scan --trial <staging dir>``), so the CPU-bound
fit never holds the server's GIL. The result is published (JSON and preview
replaced atomically, overlays copied) unless it would replace a ``fitted``
registration with a worse one. Build state is kept in memory for the API:
``queued``, ``building``, ``failed`` (with the reason) or ``ready``.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from collections import deque
from pathlib import Path
from typing import Any, Callable, Mapping

import app_paths
import map3d

ROOT = Path(__file__).resolve().parent
BUILD_SCRIPT = ROOT / "research" / "map3d" / "build_map3d.py"
STAIRS_SCRIPT = ROOT / "research" / "map3d" / "stairs.py"
TRACK_CACHE = app_paths.track_cache_dir()
DEBUG_DIR = app_paths.map3d_debug_dir()
BUILD_TIMEOUT_S = 45 * 60
UNAVAILABLE_REASON = (
    "Map auto-build is unavailable in the installed app. Bundled map geometry "
    "is used when present."
)
_STATUS_RANK = {"unregistered": 0, "approximate": 1, "fitted": 2}


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def track_cache_doc(payload: Mapping[str, Any], match_name: str, slug: str | None = None) -> dict:
    """The map3d track-cache document for a native payload (any track rate).

    Full-rate tracks are thinned to one sample per 0.2 s, matching the 5 Hz
    payloads ``collect_tracks`` caches. ``slug`` records an identification made
    from bomb-site names when r6-dissect only reports ``Map(<id>)``.
    """
    full = payload.get("trackRate") == "full"
    rounds = []
    for record in payload.get("rounds", []):
        players = {p.get("name"): p.get("side") for p in record.get("players", [])}
        tracks = {}
        for name, samples in (record.get("tracks") or {}).items():
            rows, last_bucket = [], None
            for s in samples:
                if len(s) < 4:
                    continue
                if full:
                    bucket = round(float(s[0]) * 5)
                    if bucket == last_bucket:
                        continue
                    last_bucket = bucket
                rows.append([round(s[0], 2), round(s[1], 2), round(s[2], 2), round(s[3], 2)])
            tracks[name] = rows
        rounds.append({"round": record.get("round"), "players": players, "tracks": tracks})
    doc = {"match": match_name, "map": (payload.get("match") or {}).get("map"), "rounds": rounds}
    if slug:
        doc["slug"] = slug
    return doc


def write_track_cache(payload: Mapping[str, Any], match_name: str, slug: str | None = None,
                      cache_dir: Path = TRACK_CACHE) -> Path:
    target = Path(cache_dir) / f"{match_name}.json"
    _atomic_write(target, json.dumps(track_cache_doc(payload, match_name, slug), separators=(",", ":")))
    return target


def build_reason(slug: str, match_name: str | None, geometry: Mapping[str, Any] | None) -> str | None:
    """Why ``slug`` needs a (re)build after importing ``match_name``, or ``None``."""
    if geometry is None:
        return "first match on this map"
    reg = geometry.get("registration") or {}
    if reg.get("status") == "unregistered":
        return "first match on this map"
    used = reg.get("matches") or []
    if len(used) == 1 and match_name and match_name not in used:
        return "second match on this map: re-fit"
    return None


def run_build(slug: str, staging: Path) -> None:
    """Default runner: the build script in a child process, outputs in ``staging``."""
    cmd = [sys.executable, str(BUILD_SCRIPT), slug, "--no-scan", "--trial", str(staging)]
    flags = (getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
             | getattr(subprocess, "CREATE_NO_WINDOW", 0))
    proc = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=BUILD_TIMEOUT_S, creationflags=flags,
                          env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    (staging / "build.log").write_text(proc.stdout + proc.stderr, encoding="utf-8")
    if proc.returncode != 0:
        tail = [line for line in (proc.stderr or proc.stdout).splitlines() if line.strip()]
        raise RuntimeError(tail[-1] if tail else f"build exited with code {proc.returncode}")


def run_stairs(slug: str, geometry_path: Path, cache_dir: Path, out_dir: Path) -> None:
    """Re-mine a published map's stair sidecar from the cached tracks.

    ``geometry_path`` is the geometry just published, so the miner never falls
    back to whichever file the global ``map_path`` resolves.
    """
    cmd = [sys.executable, str(STAIRS_SCRIPT), slug, "--cache", str(cache_dir),
           "--out", str(out_dir), "--geometry", str(geometry_path)]
    flags = (getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
             | getattr(subprocess, "CREATE_NO_WINDOW", 0))
    proc = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=BUILD_TIMEOUT_S, creationflags=flags,
                          env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    if proc.returncode != 0:
        tail = [line for line in (proc.stderr or proc.stdout).splitlines() if line.strip()]
        raise RuntimeError(tail[-1] if tail else f"stairs exited with code {proc.returncode}")


class MapAutoBuilder:
    """Queue of background map builds triggered by imports (see module doc)."""

    def __init__(self, *, runner: Callable[[str, Path], None] = run_build,
                 stairs_runner: Callable[[str, Path, Path, Path], None] = run_stairs,
                 data_dir: Path | None = None, cache_dir: Path = TRACK_CACHE,
                 debug_dir: Path = DEBUG_DIR, loader: Callable[[str], dict | None] | None = None,
                 log: Callable[[str], None] | None = None, available: bool | None = None,
                 unavailable_reason: str | None = None) -> None:
        self.runner = runner
        self.stairs_runner = stairs_runner
        default_data = app_paths.writable_map3d_dir() if app_paths.is_frozen() else map3d.DATA_DIR
        self.data_dir = Path(data_dir) if data_dir is not None else default_data
        self.cache_dir = Path(cache_dir)
        self.debug_dir = Path(debug_dir)
        self.loader = loader or self._load
        self.log = log or (lambda msg: print(f"[map3d] {msg}", file=sys.stderr, flush=True))
        self.available = (not app_paths.is_frozen()) if available is None else available
        self.unavailable_reason = unavailable_reason or UNAVAILABLE_REASON
        self._lock = threading.Lock()
        self._queue: deque[str] = deque()
        self._state: dict[str, dict[str, Any]] = {}
        self._rerun: set[str] = set()
        self._thread: threading.Thread | None = None
        self._idle = threading.Event()
        self._idle.set()

    def _load(self, slug: str) -> dict | None:
        if self.data_dir in (map3d.DATA_DIR, map3d.WRITABLE_DATA_DIR):
            return map3d.load_map(slug)
        path = self.data_dir / f"{slug}.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        return data if isinstance(data, dict) and data.get("schema") == map3d.SCHEMA else None

    # -- hook -------------------------------------------------------------

    def on_import(self, slug: str | None, match_name: str, payload: Mapping[str, Any] | None) -> str | None:
        """Cache the match's positions and queue a build if needed. Never raises.

        Returns the build reason when a build was queued.
        """
        if not self.available:
            return None
        try:
            if not slug or slug not in map3d.MAPS:
                return None
            if payload is not None:
                write_track_cache(payload, match_name, slug, self.cache_dir)
            reason = build_reason(slug, match_name, self.loader(slug))
            if reason:
                self.enqueue(slug, reason)
            return reason
        except Exception:  # noqa: BLE001 - a map build must never fail an import
            self.log(f"auto-build hook failed for {slug}: {traceback.format_exc(limit=3)}")
            return None

    def enqueue(self, slug: str, reason: str) -> None:
        if not self.available:
            with self._lock:
                self._state[slug] = {
                    "state": "unavailable",
                    "reason": self.unavailable_reason,
                    "since": time.time(),
                }
            return
        with self._lock:
            current = self._state.get(slug, {}).get("state")
            if current == "queued":
                return
            if current == "building":
                self._rerun.add(slug)  # new data arrived mid-build: build again after
                return
            self._state[slug] = {"state": "queued", "reason": reason, "since": time.time()}
            self._queue.append(slug)
            self._idle.clear()
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(target=self._work, name="map3d-autobuild", daemon=True)
                self._thread.start()

    # -- status -----------------------------------------------------------

    def status(self, slug: str) -> dict[str, Any] | None:
        if not self.available:
            return {"state": "unavailable", "reason": self.unavailable_reason}
        with self._lock:
            state = self._state.get(slug)
            return dict(state) if state else None

    def wait(self, timeout: float | None = None) -> bool:
        return self._idle.wait(timeout)

    # -- worker -----------------------------------------------------------

    def _work(self) -> None:
        while True:
            with self._lock:
                if not self._queue:
                    self._idle.set()
                    self._thread = None
                    return
                slug = self._queue.popleft()
                reason = self._state[slug].get("reason")
                self._state[slug] = {"state": "building", "reason": reason, "since": time.time()}
            try:
                outcome = self._build(slug)
                new_state = {"state": "ready", "reason": outcome}
            except Exception as exc:  # noqa: BLE001 - report, keep serving
                self.log(f"build of {slug} failed: {exc}")
                new_state = {"state": "failed", "reason": f"the build failed: {exc}"}
            with self._lock:
                self._state[slug] = {**new_state, "since": time.time()}
                if slug in self._rerun:
                    self._rerun.discard(slug)
                    self._state[slug] = {"state": "queued", "reason": "more matches arrived", "since": time.time()}
                    self._queue.append(slug)

    def _publish_stairs(self, slug: str, staging: Path) -> str:
        """Mine stairs into ``staging``, validate, then atomically replace the sidecar.

        A missing/empty/invalid result raises or reports that the existing
        sidecar was kept; nothing is removed on failure.
        """
        out = staging / "stairs"
        geometry = self.data_dir / f"{slug}.json"
        self.stairs_runner(slug, geometry, self.cache_dir, out)
        source = out / f"{slug}.json"
        try:
            data = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise RuntimeError(f"the stair miner wrote no sidecar ({exc})") from exc
        if not isinstance(data, dict) or data.get("schema") != map3d.STAIRS_SCHEMA:
            raise RuntimeError("the stair miner wrote an unexpected schema")
        flights = data.get("flights")
        if not isinstance(flights, list):
            raise RuntimeError("the stair miner wrote no flights list")
        if not flights:
            return "stairs kept (the miner found no new flights)"
        try:
            published = json.loads(geometry.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise RuntimeError(f"the published geometry is unreadable ({exc})") from exc
        accepted = map3d.validated_stairs(data, published.get("floors") or [])
        if accepted is None or len(accepted["flights"]) != len(flights):
            raise RuntimeError("the stair miner wrote flights rejected by the runtime contract")
        target = self.data_dir / "stairs" / f"{slug}.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}.tmp")
        try:
            shutil.copyfile(source, tmp)
            os.replace(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)
        return f"stairs regenerated ({len(flights)} flights)"

    def _build(self, slug: str) -> str:
        with tempfile.TemporaryDirectory(prefix=f"map3d-{slug}-") as tmp:
            staging = Path(tmp)
            self.runner(slug, staging)
            built = staging / f"{slug}.json"
            try:
                doc = json.loads(built.read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                raise RuntimeError(f"the build wrote no geometry ({exc})") from exc
            if doc.get("schema") != map3d.SCHEMA:
                raise RuntimeError("the build wrote an unexpected schema")
            new = (doc.get("registration") or {}).get("status", "unregistered")
            old_doc = self.loader(slug)
            old = (old_doc.get("registration") or {}).get("status") if old_doc else None
            if old == "fitted" and _STATUS_RANK.get(new, 0) < _STATUS_RANK["fitted"]:
                return f"kept the published fitted geometry; the re-fit was only {new}"
            self.data_dir.mkdir(parents=True, exist_ok=True)
            preview = staging / f"preview_{slug}.svg"
            if preview.is_file():
                _atomic_write(self.data_dir / preview.name, preview.read_text(encoding="utf-8"))
            _atomic_write(self.data_dir / f"{slug}.json", built.read_text(encoding="utf-8"))
            self.debug_dir.mkdir(parents=True, exist_ok=True)
            for png in staging.glob("*.png"):
                shutil.copyfile(png, self.debug_dir / png.name)
            self.log(f"published {slug}: {new}")
            try:
                stair_note = self._publish_stairs(slug, staging)
            except Exception as exc:  # noqa: BLE001 - stairs are display-only, never fail the publish
                self.log(f"stairs regeneration failed for {slug}: {exc}")
                return f"built from your replays: {new}; stairs not regenerated ({exc})"
            return f"built from your replays: {new}; {stair_note}"
