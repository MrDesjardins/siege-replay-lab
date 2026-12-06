#!/usr/bin/env python3
"""Local loopback API and static host for Siege Replay Lab.

Reads saved Rainbow Six Siege replays from a configured root and never writes
to it.  The JSON API follows the phase-one handoff contract in PLAN.md:

    GET  /api/matches
    POST /api/matches/{id}/decode   {"files": [...]?}
    GET  /api/matches/{id}/review?player=NAME
    POST /api/matches/{id}/encounters   <siege-encounter/1 manifest>

Decoding is cached per match and per exact, sorted file selection.  A cache
entry is reused only while every selected file keeps the same size and
modification time; re-requesting the same selection after a file changes
re-decodes it.  Reviews and encounter imports are built from the most recent
*successful* decode.  If any file used by that decode has since changed or
disappeared, those endpoints return 409 asking for a fresh decode instead of
serving stale evidence.  Encounter manifests only carry anchors and calibrated
annotations; the service never reads a host path named by a manifest.

Only the kill feed and objective events are decoded.  Player positions and
line of sight are not available from this decoder, so coverage reports both as
false rather than guessing.

The compiled UI in ``ui/dist`` (or ``--ui``) is served from the same origin.
A Vite dev server can proxy ``/api`` here; loopback origins are also accepted
directly through CORS for convenience.
"""

from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import mimetypes
import os
import subprocess
import sys
import threading
import traceback
from collections import OrderedDict
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Iterable, Sequence
from urllib.parse import parse_qs, unquote, urlsplit

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from review import round_review  # noqa: E402  (existing analysis engine)
from match_stats import build_match_stats
from team_review import build_team_review
from encounter_import import (  # noqa: E402  (versioned encounter import)
    MAX_ENCOUNTER_BYTES,
    EncounterImportError,
    load_encounter,
)

MAX_BODY_BYTES = 1 << 20
MAX_CACHE_ENTRIES = 16
PARSER_TIMEOUT_SECONDS = 180
DEFAULT_PORT = 8765  # matches ui/vite.config.ts proxy target

_COVERAGE = {"positions": False, "visibility": False}



class ApiError(Exception):
    """An error returned to the client as ``{"error": ...}``."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


# ---------------------------------------------------------------------------
# Path safety


def _real(path: os.PathLike[str] | str) -> Path:
    """Return a resolved path, following junctions and symlinks."""
    return Path(os.path.realpath(os.fspath(path)))


def _within(base: os.PathLike[str] | str, target: os.PathLike[str] | str) -> bool:
    """True when *target* resolves inside *base*.

    Both sides are resolved (Windows junctions and symlinks included) and
    case-normalised, so a path that is lexically inside the root but resolves
    elsewhere is rejected.
    """
    try:
        base_n = os.path.normcase(os.path.realpath(os.fspath(base)))
        target_n = os.path.normcase(os.path.realpath(os.fspath(target)))
        return os.path.commonpath([base_n, target_n]) == base_n
    except (OSError, ValueError):
        return False


def _match_id(relative: str) -> str:
    return hashlib.sha256(relative.encode("utf-8")).hexdigest()[:16]


def _file_stamp(path: Path) -> tuple[int, int]:
    info = path.stat()
    return info.st_size, info.st_mtime_ns


# ---------------------------------------------------------------------------
# Replay inventory and decode results


@dataclass(frozen=True)
class ReplayFile:
    name: str
    path: Path
    size: int
    mtime_ns: int

    def fingerprint(self) -> tuple[str, int, int]:
        return self.name, self.size, self.mtime_ns


@dataclass(frozen=True)
class Match:
    id: str
    name: str
    directory: Path
    files: tuple[ReplayFile, ...]


@dataclass
class _Snapshot:
    files: tuple[ReplayFile, ...]
    raw_rounds: tuple[dict, ...]
    result: dict


@dataclass
class _CacheEntry:
    fingerprint: tuple[tuple[str, int, int], ...]
    snapshot: _Snapshot


# ---------------------------------------------------------------------------
# Decode payload helpers


def _round_number(raw: dict):
    try:
        return int(raw.get("roundNumber") or 0) + 1
    except (TypeError, ValueError):
        return None


def _roster_names(raw_rounds: Sequence[dict]) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()
    for raw in raw_rounds:
        for player in raw.get("players") or []:
            if not isinstance(player, dict):
                continue
            name = player.get("username")
            if isinstance(name, str) and name not in seen:
                seen.add(name)
                names.append(name)
    return names


def _find_recording_player(raw_rounds: Sequence[dict]):
    for raw in raw_rounds:
        profile = raw.get("recordingProfileID")
        player_id = raw.get("recordingPlayerID")
        for player in raw.get("players") or []:
            if not isinstance(player, dict):
                continue
            if profile and player.get("profileID") == profile:
                return player.get("username")
            if player_id is not None and player.get("id") == player_id:
                return player.get("username")
    return None


def _map_name(raw_rounds: Sequence[dict]) -> str | None:
    for raw in raw_rounds:
        value = raw.get("map")
        if isinstance(value, dict):
            name = value.get("name")
        else:
            name = value
        if isinstance(name, str) and name.strip():
            return name.strip()
    return None


def _build_label(raw_rounds: Sequence[dict]) -> str | None:
    for raw in raw_rounds:
        for key in ("gameVersion", "codeVersion"):
            value = raw.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
            if isinstance(value, int) and not isinstance(value, bool):
                return str(value)
    return None


def _build_rounds(raw_rounds: Sequence[dict], recording: str | None) -> list[dict]:
    rounds: list[dict] = []
    for raw in raw_rounds:
        teams = raw.get("teams") or []

        def side(team_index):
            if (
                isinstance(team_index, int)
                and 0 <= team_index < len(teams)
                and isinstance(teams[team_index], dict)
            ):
                return teams[team_index].get("role") or "Unknown"
            return "Unknown"

        players = []
        for player in raw.get("players") or []:
            if not isinstance(player, dict):
                continue
            operator = player.get("operator")
            players.append(
                {
                    "name": player.get("username"),
                    "side": side(player.get("teamIndex")),
                    "teamIndex": player.get("teamIndex"),
                    "operator": operator.get("name") if isinstance(operator, dict) else None,
                }
            )

        events = []
        for event_index, event in enumerate(raw.get("matchFeedback") or []):
            if not isinstance(event, dict):
                continue
            kind = event.get("type")
            events.append(
                {
                    "event_index": event_index,
                    "kind": kind.get("name") if isinstance(kind, dict) else None,
                    "clock": event.get("time"),
                    "seconds": event.get("timeInSeconds"),
                    "actor": event.get("username"),
                    "target": event.get("target"),
                }
            )

        score: dict = {}
        if recording:
            for player in raw.get("players") or []:
                if not isinstance(player, dict) or player.get("username") != recording:
                    continue
                own_index = player.get("teamIndex")
                if (
                    isinstance(own_index, int)
                    and 0 <= own_index < len(teams)
                    and isinstance(teams[own_index], dict)
                ):
                    score["own"] = teams[own_index].get("score")
                    other = 1 - own_index
                    if 0 <= other < len(teams) and isinstance(teams[other], dict):
                        score["enemy"] = teams[other].get("score")
                break

        rounds.append(
            {
                "number": _round_number(raw),
                "site": raw.get("site"),
                "players": players,
                "events": events,
                "score": score,
            }
        )
    return rounds


def _build_decode(match: Match, files: Sequence[ReplayFile], raw_rounds: Sequence[dict]) -> dict:
    recording = _find_recording_player(raw_rounds)
    return {
        "id": match.id,
        "name": match.name,
        "players": _roster_names(raw_rounds),
        "recordingPlayer": recording,
        "rounds": _build_rounds(raw_rounds, recording),
        "coverage": dict(_COVERAGE),
        "map": _map_name(raw_rounds),
        "build": _build_label(raw_rounds),
        "files": [item.name for item in files],
    }


def _with_cached(result: dict, cached: bool) -> dict:
    out = dict(result)
    out["cached"] = bool(cached)
    return out


# ---------------------------------------------------------------------------
# Replay library: inventory, cached decode, review


class ReplayLibrary:
    """Read-only view over a configured replay root."""

    def __init__(self, root: os.PathLike[str] | str, parser: os.PathLike[str] | str | None = None):
        self.root = _real(root)
        if not self.root.is_dir():
            raise ValueError(f"replay root is not a directory: {self.root}")
        self.parser = Path(parser) if parser is not None else _HERE / "r6d.exe"
        if not self.parser.is_file():
            raise ValueError(f"parser not found: {self.parser}")
        self._lock = threading.Lock()
        self._cache: OrderedDict[tuple, _CacheEntry] = OrderedDict()
        self._last: dict[str, _Snapshot] = {}

    # -- inventory --------------------------------------------------------

    def _scan(self) -> list[Match]:
        root = self.root
        matches: list[Match] = []
        seen_dirs: set[str] = set()

        for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
            directory = Path(dirpath)
            try:
                resolved_dir = _real(directory)
            except OSError:
                dirnames[:] = []
                continue

            key = os.path.normcase(str(resolved_dir))
            if key in seen_dirs or not _within(root, resolved_dir):
                # Symlink/junction loop or an escape from the configured root.
                dirnames[:] = []
                continue
            seen_dirs.add(key)

            # Do not even descend into children that resolve outside the root.
            kept = []
            for child in dirnames:
                if _within(root, directory / child):
                    kept.append(child)
            dirnames[:] = sorted(kept)

            files: list[ReplayFile] = []
            for name in sorted(filenames):
                if not name.lower().endswith(".rec"):
                    continue
                try:
                    resolved = _real(directory / name)
                    if not resolved.is_file() or not _within(root, resolved):
                        continue
                    if not _within(resolved_dir, resolved):
                        continue
                    size, mtime_ns = _file_stamp(resolved)
                except OSError:
                    continue
                files.append(ReplayFile(name=name, path=resolved, size=size, mtime_ns=mtime_ns))

            if not files:
                continue

            try:
                relative = resolved_dir.relative_to(root).as_posix()
            except ValueError:
                relative = os.path.relpath(str(resolved_dir), str(root)).replace(os.sep, "/")
            matches.append(
                Match(
                    id=_match_id(relative),
                    name=resolved_dir.name or relative,
                    directory=resolved_dir,
                    files=tuple(files),
                )
            )

        matches.sort(key=lambda item: (item.name.casefold(), item.id))
        return matches

    def list_matches(self) -> list[dict]:
        return [
            {"id": match.id, "name": match.name, "files": [item.name for item in match.files]}
            for match in self._scan()
        ]

    @staticmethod
    def _find(matches: Iterable[Match], match_id: str) -> Match:
        for match in matches:
            if match.id == match_id:
                return match
        raise ApiError(404, f"match {match_id!r} was not found")

    # -- decode -----------------------------------------------------------

    def _select(self, match: Match, files) -> list[ReplayFile]:
        if files is None:
            return list(match.files)
        if not isinstance(files, list) or not files:
            raise ApiError(400, "files must be a non-empty array of .rec file names; omit it to decode all")
        if any(not isinstance(name, str) for name in files):
            raise ApiError(400, "every entry in files must be a string")
        by_name = {item.name.casefold(): item for item in match.files}
        requested = set()
        unknown = []
        for name in files:
            key = name.casefold()
            if not name or "\x00" in name or key not in by_name:
                unknown.append(name)
            else:
                requested.add(key)
        if unknown:
            listed = ", ".join(repr(name) for name in unknown)
            raise ApiError(400, f"unknown or unavailable replay file(s): {listed}")
        return [item for item in match.files if item.name.casefold() in requested]

    def _seal(self, match: Match, selected: Sequence[ReplayFile]) -> list[ReplayFile]:
        """Re-resolve the selected files so a swap cannot redirect a decode."""
        sealed = []
        for item in selected:
            try:
                resolved = _real(item.path)
                if (
                    not resolved.is_file()
                    or not _within(match.directory, resolved)
                    or not _within(self.root, resolved)
                ):
                    raise OSError("outside match")
                size, mtime_ns = _file_stamp(resolved)
            except OSError:
                raise ApiError(400, f"replay file {item.name!r} is unavailable or resolves outside the match")
            sealed.append(ReplayFile(name=item.name, path=resolved, size=size, mtime_ns=mtime_ns))
        return sealed

    def _parse(self, item: ReplayFile) -> dict:
        if self.parser.suffix.lower() == ".py":
            command = [sys.executable, str(self.parser), str(item.path)]
        else:
            command = [str(self.parser), str(item.path)]
        try:
            process = subprocess.run(
                command,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=PARSER_TIMEOUT_SECONDS,
            )
        except subprocess.TimeoutExpired:
            raise ApiError(504, f"parser timed out on {item.name}")
        except OSError as exc:
            raise ApiError(500, f"could not run parser: {exc}")
        if process.returncode != 0:
            detail = process.stderr.decode("utf-8", "replace").strip().splitlines()
            suffix = f": {detail[-1]}" if detail else ""
            raise ApiError(502, f"parser failed on {item.name} (exit {process.returncode}){suffix}")
        try:
            data = json.loads(process.stdout)
        except ValueError as exc:
            raise ApiError(502, f"parser returned invalid JSON for {item.name}: {exc}")
        if not isinstance(data, dict):
            raise ApiError(502, f"parser returned non-object JSON for {item.name}")
        return data

    def decode(self, match_id: str, files=None) -> dict:
        with self._lock:
            matches = self._scan()
            match = self._find(matches, match_id)
            selected = self._seal(match, self._select(match, files))
            fingerprint = tuple(item.fingerprint() for item in selected)
            key = (match.id, tuple(item.name for item in selected))

            entry = self._cache.get(key)
            if entry is not None and entry.fingerprint == fingerprint:
                self._cache.move_to_end(key)
                self._last[match.id] = entry.snapshot
                return _with_cached(entry.snapshot.result, True)

            raw_rounds = tuple(self._parse(item) for item in selected)
            result = _build_decode(match, selected, raw_rounds)
            snapshot = _Snapshot(tuple(selected), raw_rounds, result)
            self._cache[key] = _CacheEntry(fingerprint, snapshot)
            self._cache.move_to_end(key)
            while len(self._cache) > MAX_CACHE_ENTRIES:
                self._cache.popitem(last=False)
            self._last[match.id] = snapshot
            return _with_cached(result, False)

    # -- review -----------------------------------------------------------

    def _stale_files(self, match: Match, snapshot: _Snapshot) -> list[str]:
        current = {item.name.casefold(): item for item in match.files}
        changed = []
        for item in snapshot.files:
            latest = current.get(item.name.casefold())
            if latest is None or latest.size != item.size or latest.mtime_ns != item.mtime_ns:
                changed.append(item.name)
        return changed

    def review(self, match_id: str, player: str) -> dict:
        with self._lock:
            matches = self._scan()
            match = self._find(matches, match_id)
            snapshot = self._last.get(match.id)
            if snapshot is None:
                raise ApiError(409, "no successful decode for this match; decode it first")

            changed = self._stale_files(match, snapshot)
            if changed:
                listed = ", ".join(repr(name) for name in changed)
                raise ApiError(
                    409,
                    f"replay file(s) changed since the last decode ({listed}); decode again",
                )

            names = _roster_names(snapshot.raw_rounds)
            canonical = player if player in names else next(
                (name for name in names if name.casefold() == player.casefold()), None
            )
            if canonical is None:
                raise ApiError(404, f"player {player!r} is not in the decoded roster")

            rounds = []
            absent = []
            for raw in snapshot.raw_rounds:
                round_names = {
                    item.get("username")
                    for item in raw.get("players") or []
                    if isinstance(item, dict)
                }
                if canonical not in round_names:
                    absent.append(_round_number(raw))
                    continue
                try:
                    rounds.append(round_review(raw, canonical))
                except (KeyError, TypeError, ValueError) as exc:
                    raise ApiError(500, f"could not review round {_round_number(raw)}: {exc}")
            if not rounds:
                raise ApiError(404, f"player {canonical!r} is absent from every decoded round")

            body = {"player": canonical, "rounds": rounds,
                    "stats": build_match_stats(snapshot.raw_rounds, canonical),
                    "teamReview": build_team_review(snapshot.raw_rounds, canonical)}
            if absent:
                body["absentRounds"] = absent
            return body

    # -- encounter import -------------------------------------------------

    def encounter(self, match_id: str, document: object) -> dict:
        """Analyze a versioned encounter manifest against the latest decode."""
        with self._lock:
            matches = self._scan()
            match = self._find(matches, match_id)
            snapshot = self._last.get(match.id)
            if snapshot is None:
                raise ApiError(409, "no successful decode for this match; decode it first")

            changed = self._stale_files(match, snapshot)
            if changed:
                listed = ", ".join(repr(name) for name in changed)
                raise ApiError(
                    409,
                    f"replay file(s) changed since the last decode ({listed}); decode again",
                )

            recording = _find_recording_player(snapshot.raw_rounds)
            rounds = _build_rounds(snapshot.raw_rounds, recording)
            try:
                return load_encounter(
                    document,
                    match_id=match.id,
                    match_name=match.name,
                    rounds=rounds,
                    decoded_map=_map_name(snapshot.raw_rounds),
                    decoded_build=_build_label(snapshot.raw_rounds),
                )
            except EncounterImportError as exc:
                raise ApiError(exc.status, exc.message)


# ---------------------------------------------------------------------------
# HTTP layer


_MIME = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff2": "font/woff2",
}


def _content_type(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix in _MIME:
        return _MIME[suffix]
    guessed, _ = mimetypes.guess_type(path.name)
    if guessed is None:
        return "application/octet-stream"
    if guessed.startswith("text/") or guessed in (
        "application/javascript",
        "application/json",
        "image/svg+xml",
    ):
        return guessed + "; charset=utf-8"
    return guessed


def _is_loopback_origin(origin: str) -> bool:
    try:
        host = urlsplit(origin).hostname
    except ValueError:
        return False
    if not host:
        return False
    if host in ("localhost", "127.0.0.1", "::1"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


class ReplayHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, library: ReplayLibrary, ui_dir: Path | None):
        super().__init__(address, ReplayRequestHandler)
        self.library = library
        self.ui_dir = ui_dir
        self.quiet = False


class ReplayRequestHandler(BaseHTTPRequestHandler):
    server_version = "SiegeReplayLab/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if getattr(self.server, "quiet", False):
            return
        super().log_message(fmt, *args)

    # -- responses --------------------------------------------------------

    def _cors_headers(self) -> dict[str, str]:
        origin = self.headers.get("Origin")
        if origin and _is_loopback_origin(origin):
            return {"Access-Control-Allow-Origin": origin, "Vary": "Origin"}
        return {}

    def _send_bytes(self, status: int, body: bytes, content_type: str, *, cache_control: str | None = None,
                    extra: dict[str, str] | None = None) -> None:
        self.send_response(status)
        if status not in (204, 304):
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if cache_control:
            self.send_header("Cache-Control", cache_control)
        headers = self._cors_headers()
        if extra:
            headers.update(extra)
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD" and status not in (204, 304) and body:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _send_json(self, status: int, value) -> None:
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send_bytes(status, body, "application/json; charset=utf-8", cache_control="no-store")

    def _error(self, status: int, message: str) -> None:
        self._send_json(status, {"error": message})

    # -- request parsing --------------------------------------------------

    def _read_json(self, limit: int = MAX_BODY_BYTES) -> dict:
        raw_length = self.headers.get("Content-Length")
        try:
            length = int(raw_length) if raw_length is not None else 0
        except ValueError:
            raise ApiError(400, "invalid Content-Length header")
        if length < 0:
            raise ApiError(400, "invalid Content-Length header")
        if length > limit:
            raise ApiError(413, "request body is too large")
        data = self.rfile.read(length) if length else b""
        if not data.strip():
            return {}
        try:
            value = json.loads(data)
        except (ValueError, UnicodeDecodeError):
            raise ApiError(400, "request body must be valid JSON")
        if not isinstance(value, dict):
            raise ApiError(400, "request body must be a JSON object")
        return value

    # -- methods ----------------------------------------------------------

    def do_OPTIONS(self):  # noqa: N802
        try:
            path = urlsplit(self.path).path
            if path == "/api" or path.startswith("/api/"):
                self._send_bytes(
                    204,
                    b"",
                    "application/json",
                    extra={
                        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                        "Access-Control-Allow-Headers": "Content-Type",
                        "Access-Control-Max-Age": "600",
                    },
                )
            else:
                raise ApiError(404, "not found")
        except ApiError as exc:
            self._error(exc.status, exc.message)
        except Exception:
            traceback.print_exc()
            self._error(500, "internal server error")

    def do_GET(self):  # noqa: N802
        self._dispatch("GET")

    def do_HEAD(self):  # noqa: N802
        self._dispatch("HEAD")

    def do_POST(self):  # noqa: N802
        self._dispatch("POST")

    def _dispatch(self, method: str) -> None:
        try:
            url = urlsplit(self.path)
            path = url.path
            segments = [unquote(part) for part in path.split("/") if part]

            if path == "/api" or path.startswith("/api/"):
                origin = self.headers.get("Origin")
                if origin and not _is_loopback_origin(origin):
                    raise ApiError(403, "cross-origin API requests are only allowed from loopback origins")

            if segments[:2] == ["api", "matches"]:
                self._api_matches(method, segments, url.query)
            elif segments == ["api", "health"] and method in ("GET", "HEAD"):
                self._send_json(200, {"ok": True})
            elif path == "/api" or path.startswith("/api/"):
                raise ApiError(404, "not found")
            elif method in ("GET", "HEAD"):
                self._serve_static(path)
            else:
                raise ApiError(405, "method not allowed")
        except ApiError as exc:
            self._error(exc.status, exc.message)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            traceback.print_exc()
            self._error(500, "internal server error")

    def _api_matches(self, method: str, segments: list[str], query: str) -> None:
        if len(segments) == 2:
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            self._send_json(200, {"matches": self.server.library.list_matches()})
            return

        if len(segments) != 4:
            raise ApiError(404, "not found")

        match_id, action = segments[2], segments[3]
        if action == "decode":
            if method != "POST":
                raise ApiError(405, "method not allowed")
            body = self._read_json()
            result = self.server.library.decode(match_id, body.get("files"))
            self._send_json(200, result)
        elif action == "encounters":
            if method != "POST":
                raise ApiError(405, "method not allowed")
            body = self._read_json(MAX_ENCOUNTER_BYTES)
            self._send_json(200, self.server.library.encounter(match_id, body))
        elif action == "review":
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            values = parse_qs(query, keep_blank_values=True).get("player")
            player = values[0] if values else ""
            if not player.strip():
                raise ApiError(400, "query parameter 'player' is required")
            self._send_json(200, self.server.library.review(match_id, player))
        else:
            raise ApiError(404, "not found")

    # -- static UI --------------------------------------------------------

    def _serve_static(self, path: str) -> None:
        ui_dir = self.server.ui_dir
        if ui_dir is None or not ui_dir.is_dir():
            raise ApiError(404, 'UI is not built; run "npm run build" in ui/ or pass --ui')

        relative = unquote(path).lstrip("/")
        if "\x00" in relative:
            raise ApiError(404, "not found")
        parts = [part for part in relative.replace("\\", "/").split("/") if part not in ("", ".")]
        if any(part == ".." for part in parts):
            raise ApiError(404, "not found")

        target = ui_dir.joinpath(*parts)
        if target.is_dir():
            target = target / "index.html"

        if target.is_file() and _within(ui_dir, target):
            cache = "public, max-age=31536000, immutable" if parts[:1] == ["assets"] else "no-cache"
            try:
                data = target.read_bytes()
            except OSError:
                raise ApiError(404, "not found")
            self._send_bytes(200, data, _content_type(target), cache_control=cache)
            return

        # Unknown asset-looking paths are real 404s; other paths get the SPA shell.
        if parts and Path(parts[-1]).suffix:
            raise ApiError(404, "not found")
        index = ui_dir / "index.html"
        if index.is_file() and _within(ui_dir, index):
            try:
                data = index.read_bytes()
            except OSError:
                raise ApiError(404, "not found")
            self._send_bytes(200, data, _content_type(index), cache_control="no-cache")
            return
        raise ApiError(404, "not found")


# ---------------------------------------------------------------------------
# Entry point


def create_server(host: str, port: int, library: ReplayLibrary, ui_dir: Path | None) -> ReplayHTTPServer:
    return ReplayHTTPServer((host, port), library, ui_dir)


def _default_root() -> Path | None:
    configured = os.environ.get("R6_REPLAY_ROOT")
    if configured:
        return Path(configured)
    candidate = Path(
        r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games"
        r"\Tom Clancy's Rainbow Six Siege X\MatchReplay"
    )
    return candidate if candidate.is_dir() else None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Local loopback API and UI host for Siege Replay Lab.")
    parser.add_argument(
        "--root",
        type=Path,
        default=None,
        help="Read-only replay root (default: $R6_REPLAY_ROOT or the installed Siege MatchReplay folder)",
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Port (default: {DEFAULT_PORT})")
    parser.add_argument(
        "--parser",
        type=Path,
        default=_HERE / "r6d.exe",
        help="r6-dissect executable (default: r6d.exe next to this file)",
    )
    parser.add_argument(
        "--ui",
        type=Path,
        default=_HERE / "ui" / "dist",
        help="Compiled UI directory (default: ui/dist)",
    )
    args = parser.parse_args(argv)

    root = args.root or _default_root()
    if root is None:
        parser.error("--root is required (or set R6_REPLAY_ROOT)")

    ui_dir = args.ui if args.ui.is_absolute() else Path.cwd() / args.ui

    try:
        library = ReplayLibrary(root, parser=args.parser)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))

    try:
        server = create_server(args.host, args.port, library, ui_dir.resolve())
    except OSError as exc:
        parser.error(f"could not listen on {args.host}:{args.port}: {exc}")

    shown_host = args.host
    if shown_host in ("0.0.0.0", "::"):
        shown_host = "127.0.0.1"
    ui_state = str(ui_dir) if ui_dir.is_dir() else "not built"
    print(f"replay root: {library.root}")
    print(f"UI: {ui_state}")
    print(f"serving http://{shown_host}:{server.server_address[1]}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
