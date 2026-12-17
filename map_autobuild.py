"""Build or re-fit a map's 3D geometry when a match on it is imported.

Every imported match's positions are also archived in Git-tracked
``research/map3d/tracks/<match>.json.gz``, because the game deletes old replays.
The archive keeps the most complete copy of each match. Maintenance:

    python map_autobuild.py archive   # add the local track caches to the archive
    python map_autobuild.py restore   # recreate missing caches from the archive

The server's aim import calls :meth:`MapAutoBuilder.on_import` after a match was
stored. That step is cheap and never raises: it caches the match's positions
(5 Hz, ``out/map3d/tracks/<match>.json``, the format of
``research/map3d/collect_tracks.py``) from the payload the import already
decoded, then queues a build when the map needs one:

* no published ``research/map3d/<slug>.json``, or only an ``unregistered``
  (extraction-only) one: build it from the cached matches of that map;
* a registration from a single match, and this match is in neither it nor the
  newest saved candidate: re-fit with every cached match of the map.

Builds run one at a time on a daemon thread, each in a child process
(``build_map3d.py <slug> --no-scan --trial <staging dir>``), so the CPU-bound
fit never holds the server's GIL. A result is never published. It is kept as a
candidate in its own new folder,
``research/map3d/candidates/<slug>/<time>-<hash>/``, ready to commit, and no
candidate is overwritten or deleted. Changing the published geometry
takes an alignment audit and a reviewed commit (docs/research/MAP3D.md,
"Saved re-fit candidates"). Build state is kept in memory for the API:
``queued``, ``building``, ``failed`` (with the reason) or ``ready``.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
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
TRACK_ARCHIVE = ROOT / "research" / "map3d" / "tracks"
REFIT_DIR = ROOT / "research" / "map3d" / "candidates"
BUILD_TIMEOUT_S = 45 * 60
UNAVAILABLE_REASON = (
    "Map auto-build is unavailable in the installed app. Bundled map geometry "
    "is used when present."
)


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def import_source(files, parser: Path) -> dict | None:
    """Replay revisions behind an import, or ``None`` if a file has changed since.

    ``files`` are the parsed replay files (``path``, ``size``, ``mtime_ns``). The
    alignment audit matches the records, parser hash and extractor version.
    """
    import native_tracks

    try:
        records = [{"name": Path(item.path).name, "size": item.size, "sha256": _sha256(item.path)}
                   for item in sorted(files, key=lambda item: Path(item.path).name)]
        for item in files:
            info = Path(item.path).stat()
            if (info.st_size, info.st_mtime_ns) != (item.size, item.mtime_ns):
                return None
        return {"extractor": native_tracks.EXTRACTOR, "rate": "full thinned to 5hz",
                "parser": Path(parser).name, "parserSha256": _sha256(parser), "records": records}
    except OSError:
        return None


def _track_size(doc: Mapping[str, Any]) -> tuple[int, int]:
    """Rounds with positions, and position samples."""
    counts = [sum(len(track) for track in (rnd.get("tracks") or {}).values()) for rnd in doc["rounds"]]
    return sum(count > 0 for count in counts), sum(counts)


def _more_useful(new: Mapping[str, Any], old: Mapping[str, Any]) -> bool:
    """Whether ``new`` may replace ``old`` without losing recorded positions."""
    (new_rounds, new_samples), (old_rounds, old_samples) = _track_size(new), _track_size(old)
    if new_rounds != old_rounds:
        return new_rounds > old_rounds
    if bool(new.get("source")) != bool(old.get("source")):
        # Sampling differs by about 5% between an import and a 5 Hz decode.
        return bool(new.get("source")) and new_samples >= 0.9 * old_samples
    return new_samples > old_samples


def read_archive(path: Path) -> dict | None:
    try:
        doc = json.loads(gzip.decompress(Path(path).read_bytes()))
    except (OSError, EOFError, ValueError):
        return None
    return doc if isinstance(doc, dict) and isinstance(doc.get("rounds"), list) else None


def archive_tracks(doc: Mapping[str, Any], archive: Path = TRACK_ARCHIVE) -> bool:
    """Keep ``doc`` if it adds to the archive. Returns whether a file was written."""
    if not _track_size(doc)[1]:
        return False
    target = Path(archive) / f"{doc['match']}.json.gz"
    if target.exists():
        old = read_archive(target)
        if old is None:
            raise OSError(f"unreadable track archive left untouched: {target}")
        if not _more_useful(doc, old):
            return False
    # A fixed mtime keeps identical content byte-identical in Git.
    data = gzip.compress(json.dumps(doc, separators=(",", ":")).encode("utf-8"), 9, mtime=0)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, target)
    return True


def track_cache_doc(payload: Mapping[str, Any], match_name: str, slug: str | None = None,
                    source: Mapping[str, Any] | None = None) -> dict:
    """The map3d track-cache document for a native payload (any track rate).

    Full-rate tracks are thinned to one sample per 0.2 s, matching the 5 Hz
    payloads ``collect_tracks`` caches. ``slug`` records an identification made
    from bomb-site names when r6-dissect only reports ``Map(<id>)``.
    """
    from native_tracks import recorded_rows

    full = payload.get("trackRate") == "full"
    rounds = []
    for record in payload.get("rounds", []):
        players = {p.get("name"): p.get("side") for p in record.get("players", [])}
        tracks = {}
        for name in record.get("tracks") or {}:
            samples = recorded_rows(record, name)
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
    if source:
        doc["source"] = dict(source)
    return doc


def build_reason(slug: str, match_name: str | None, geometry: Mapping[str, Any] | None,
                 candidate: Mapping[str, Any] | None = None,
                 source: Mapping[str, Any] | None = None) -> str | None:
    """Why ``slug`` needs a (re)build after importing ``match_name``, or ``None``.

    ``candidate`` is the newest saved re-fit; a match it already used adds nothing.
    """
    fit = (candidate or {}).get("registration") or {}
    if match_name in (fit.get("matches") or []):
        # A match imported while it was still being played gains rounds later.
        used = (fit.get("fitSources") or {}).get(match_name)
        if not source or not used or used.get("records") == source.get("records"):
            return None
        return "a match in the newest candidate has new rounds: re-fit"
    if geometry is None:
        return "first match on this map"
    reg = geometry.get("registration") or {}
    if reg.get("status") == "unregistered":
        return "first match on this map"
    if reg.get("camera"):
        return None  # placed from many matches by plan_camera.py; the older fit is no improvement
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
    """Mine a map's stair sidecar from the cached tracks.

    ``geometry_path`` is the candidate just built, so the miner never falls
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
                 refit_dir: Path | None = None, cache_dir: Path = TRACK_CACHE,
                 archive_dir: Path = TRACK_ARCHIVE,
                 debug_dir: Path = DEBUG_DIR, loader: Callable[[str], dict | None] | None = None,
                 log: Callable[[str], None] | None = None, available: bool | None = None,
                 unavailable_reason: str | None = None) -> None:
        self.runner = runner
        self.stairs_runner = stairs_runner
        self.refit_dir = Path(refit_dir) if refit_dir is not None else REFIT_DIR
        self.cache_dir = Path(cache_dir)
        self.archive_dir = Path(archive_dir)
        self.debug_dir = Path(debug_dir)
        self.loader = loader or map3d.load_map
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

    def latest_candidate(self, slug: str) -> dict | None:
        """The newest readable candidate geometry saved for ``slug``."""
        for path in sorted((self.refit_dir / slug).glob(f"[0-9]*/{slug}.json"), reverse=True):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if isinstance(data, dict) and data.get("schema") == map3d.SCHEMA:
                return data
        return None

    # -- hook -------------------------------------------------------------

    def on_import(self, slug: str | None, match_name: str, payload: Mapping[str, Any] | None,
                  source: Mapping[str, Any] | None = None) -> str | None:
        """Cache and archive the match's positions and queue a build if needed. Never raises.

        Returns the build reason when a build was queued.
        """
        if not self.available:
            return None
        try:
            known = slug if slug in map3d.MAPS else None
            if payload is not None:
                doc = track_cache_doc(payload, match_name, known, source)
                try:
                    archive_tracks(doc, self.archive_dir)
                except OSError as exc:
                    self.log(f"could not archive {match_name}: {exc}")
                if known:
                    _atomic_write(self.cache_dir / f"{match_name}.json", json.dumps(doc, separators=(",", ":")))
            if not known:
                return None
            reason = build_reason(slug, match_name, self.loader(slug), self.latest_candidate(slug), source)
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

    def _mine_stairs(self, slug: str, staging: Path, floors: list) -> str:
        """Mine the candidate's stairs into ``staging``; drop an unusable sidecar."""
        out = staging / "stairs"
        source = out / f"{slug}.json"
        try:
            self.stairs_runner(slug, staging / f"{slug}.json", self.cache_dir, out)
            data = json.loads(source.read_text(encoding="utf-8"))
            flights = data.get("flights") if isinstance(data, dict) else None
            if not isinstance(flights, list) or data.get("schema") != map3d.STAIRS_SCHEMA:
                raise RuntimeError("the stair miner wrote an unexpected document")
            if not flights:
                raise RuntimeError("the miner found no flights")
            accepted = map3d.validated_stairs(data, floors)
            if accepted is None or len(accepted["flights"]) != len(flights):
                raise RuntimeError("the stair miner wrote flights rejected by the runtime contract")
            return f"{len(flights)} stair flights"
        except Exception as exc:  # noqa: BLE001 - stairs are display-only, never fail the candidate
            self.log(f"stair mining failed for {slug}: {exc}")
            shutil.rmtree(out, ignore_errors=True)
            return f"no stairs ({exc})"

    def _save_candidate(self, slug: str, staging: Path, built: bytes) -> Path:
        """Copy ``staging`` into a folder that did not exist before."""
        stamp = time.strftime("%Y%m%dT%H%M%S") + "-" + hashlib.sha256(built).hexdigest()[:8]
        parent = self.refit_dir / slug
        parent.mkdir(parents=True, exist_ok=True)
        # Hidden until complete, so a partial copy is never read as a candidate.
        partial = Path(tempfile.mkdtemp(prefix=".partial-", dir=parent))
        try:
            shutil.copytree(staging, partial, dirs_exist_ok=True, ignore=shutil.ignore_patterns("*.png"))
            number = 1
            while True:
                target = parent / (stamp if number == 1 else f"{stamp}-{number}")
                if not target.exists():
                    partial.rename(target)
                    return target
                number += 1
        finally:
            shutil.rmtree(partial, ignore_errors=True)

    def _build(self, slug: str) -> str:
        with tempfile.TemporaryDirectory(prefix=f"map3d-{slug}-") as tmp:
            staging = Path(tmp)
            self.runner(slug, staging)
            try:
                built = (staging / f"{slug}.json").read_bytes()
                doc = json.loads(built)
            except (OSError, ValueError) as exc:
                raise RuntimeError(f"the build wrote no geometry ({exc})") from exc
            if not isinstance(doc, dict) or doc.get("schema") != map3d.SCHEMA:
                raise RuntimeError("the build wrote an unexpected schema")
            status = (doc.get("registration") or {}).get("status", "unregistered")
            stair_note = self._mine_stairs(slug, staging, doc.get("floors") or [])
            target = self._save_candidate(slug, staging, built)
            self.debug_dir.mkdir(parents=True, exist_ok=True)
            for png in staging.glob("*.png"):
                shutil.copyfile(png, self.debug_dir / png.name)
            self.log(f"saved {slug} candidate ({status}): {target}")
            return (f"a candidate alignment from your replays was saved for review ({status}; {stair_note}); "
                    "the published map is unchanged")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Maintain the Git-tracked track archive.")
    ap.add_argument("command", choices=("archive", "restore"))
    ap.add_argument("--cache", type=Path, action="append",
                    help="track cache directory (default: the import and audit caches; repeatable)")
    ap.add_argument("--archive", type=Path, default=TRACK_ARCHIVE)
    args = ap.parse_args(argv)
    caches = args.cache or [TRACK_CACHE, DEBUG_DIR / "audit-tracks"]
    count = 0
    if args.command == "archive":
        for cache in caches:
            for path in sorted(cache.glob("*.json")):
                count += archive_tracks(json.loads(path.read_text(encoding="utf-8")), args.archive)
        print(f"archived {count} new or more complete tracks in {args.archive}")
    else:
        for path in sorted(args.archive.glob("*.json.gz")):
            target = caches[0] / path.name.removesuffix(".gz")
            doc = read_archive(path)
            if doc is None:
                print(f"  ! unreadable archive: {path.name}", file=sys.stderr)
            elif not target.exists():
                _atomic_write(target, json.dumps(doc, separators=(",", ":")))
                count += 1
        print(f"restored {count} missing tracks to {caches[0]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
