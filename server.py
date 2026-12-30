#!/usr/bin/env python3
"""Local loopback API and static host for Siege Replay Lab.

Reads saved Rainbow Six Siege replays from a configured root and never writes
to it. The original phase-one JSON API contract is in docs/archive/PLAN.md:

    GET  /api/matches
    GET  /api/matches/decode-queue
    POST /api/matches/decode-queue  {"all": true} | {"matches": ["<match id>", ...]} (session token)
    GET  /api/live-review          latest readable saved round
    POST /api/matches/{id}/decode   {"files": [...]?}
    POST /api/matches/{id}/diagnostics  {"file", "revision"} (session token; on request only)
    GET  /api/matches/{id}/review?player=NAME&file=R01.rec
    GET  /api/matches/{id}/native?file=R01.rec&file=R02.rec&round=N
    GET  /api/matches/{id}/custom-inspect?round=N
    GET  /api/matches/{id}/coaching?player=NAME&round=N&file=R01.rec
    GET  /api/coaching/death-patterns?player=NAME&profile=ID   recurring deaths across matches (docs/DEATH_PATTERNS.md)
    POST /api/coaching/death-patterns/analyse       start the background walk over the library (session token)
    GET  /api/setups[/SLUG]         gadget records per map across the library (docs/research/TYPICAL_SETUPS.md)
    POST /api/setups/analyse        start the background walk over the library (session token)
    GET|POST /api/matches/{id}/calibration?map=SLUG&build=...&sheet=N
    POST /api/matches/{id}/encounters   <siege-encounter/1 manifest>
    POST /api/app/clips             raw video (session token): save, copy, reveal

    Aim hub (docs/AIM_API.md section 2):
    GET  /api/aim/status
    POST /api/aim/import            {"matches": [...]} | {"all": true}, "force"?
    GET  /api/aim/overview?player=&since=&map=
    GET  /api/aim/matches/{id}?player=
    GET  /api/aim/engagements/{id}
    GET  /api/aim/map3d/{slug}

Decoding is cached per match and per exact, sorted file selection.  A cache
entry is reused only while every selected file keeps the same size and
modification time; re-requesting the same selection after a file changes
re-decodes it.  Reviews, native tracks and encounter imports are built from the
most recent *successful* decode.  If any file used by that decode has since
changed or disappeared, those endpoints return 409 asking for a fresh decode
instead of serving stale evidence.  Encounter manifests only carry anchors and
calibrated annotations; the service never reads a host path named by a manifest.

The event-feed decode reports no positions or visibility.  The separate native
channel decodes verified 5 Hz positions and floors from the snapshot stream and
labels validation explicitly; coaching metrics are derived only from that
evidence.  Neither channel claims line of sight or utility state.

The compiled UI in ``ui/dist`` (or ``--ui``) is served from the same origin.
A Vite dev server can proxy ``/api`` here; loopback origins are also accepted
directly through CORS for convenience.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import contextlib
import functools
import hashlib
import html
import ipaddress
import json
import math
import mimetypes
import multiprocessing
import os
import re
import secrets
import socket
import struct
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import webbrowser
from collections import OrderedDict
from dataclasses import dataclass
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable, Iterable, Mapping, Sequence
from urllib.parse import parse_qs, unquote, urlsplit

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

import app_paths  # noqa: E402  (installed vs. source filesystem locations)
import asset_installer  # noqa: E402  (first-run Ubisoft asset download)
import updater  # noqa: E402  (GitHub Releases update checks and install)
import clip_share  # noqa: E402  (save exported reels for Discord)
from match_stats import build_match_stats
from team_review import build_team_review
from round_lab import build_round_lab, review_round as round_review
from round_outcome import previous_score_round, round_winner
import native_tracks  # noqa: E402  (verified native track decode)
import aim_engine  # noqa: E402  (Tier A engagements, metrics and aim views)
import decode_diagnostics  # noqa: E402  (optional per-round evidence, on request only)
import map3d  # noqa: E402  (map slug registry)
from aim_store import AimStore  # noqa: E402
from coaching import build_coaching, build_coaching_rounds  # noqa: E402  (deterministic coaching core)
from death_pattern_service import DeathPatternService  # noqa: E402  (cross-match death patterns)
from typical_setups import TypicalSetupsService  # noqa: E402  (cross-match gadget records per map)
from encounter_import import (  # noqa: E402  (versioned encounter import)
    MAX_ENCOUNTER_BYTES,
    EncounterImportError,
    load_encounter,
)
from research.native import (  # noqa: E402  (raw replay evidence)
    builds, extract, match_metadata, player_health, pose_probe, weapon_ammo,
)

MAX_BODY_BYTES = 1 << 20
MAX_CACHE_ENTRIES = 16
# Parsed round JSON is shared between foreground and queued decodes so the
# same file revision is never parsed twice concurrently.
MAX_RAW_CACHE_ENTRIES = 64
# Results that a later attempt could change, so they are not cached.
DIAGNOSTICS_RETRY_REASONS = frozenset({"time_budget_exceeded", "out_of_memory", "unreadable"})
PARSER_TIMEOUT_SECONDS = 180


def _parser_threads() -> int:
    """How many r6d.exe processes whole-match decodes may run side by side (``SRL_PARSER_THREADS``)."""
    try:
        return max(1, min(int(os.environ["SRL_PARSER_THREADS"]), 16))
    except (KeyError, ValueError):
        return max(1, min(4, (os.cpu_count() or 1) // 2))


PARSER_THREADS = _parser_threads()
PARSER_STOP_SECONDS = 5.0  # for killed parsers to be gone at exit
DEFAULT_PORT = 8765  # matches ui/vite.config.ts proxy target
# r6d.exe is a console program. The installed app has no console of its own,
# so without this flag Windows opens (and focuses) a terminal window for every
# parsed replay. Zero on non-Windows hosts.
NO_WINDOW_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)
# Without an explicit --port, try the default and then these neighbours, so
# another program on 8765 does not stop the app from starting.
FALLBACK_PORT_COUNT = 10
SOCKET_READ_TIMEOUT_SECONDS = 15
MAX_NATIVE_CACHE_ENTRIES = 8
# Native payloads are kept per match and per verified decode scope, so a client
# alternating between a full decode and a narrowed one does not rebuild (and
# re-hash every .rec) on each request.
MAX_NATIVE_SCOPES_PER_MATCH = 4
# Built coaching rounds are shared by every player of a match and are keyed by
# the decode scope's file revisions, so a few entries cover a match opened at
# two scopes (full and one round) as well as a couple of other recent matches.
MAX_COACHING_CACHE_ENTRIES = 4
MAX_HEADER_CACHE_ENTRIES = 4096
MAX_HASH_CACHE_ENTRIES = 4096
# New bytes one match list may hash to compare duplicate copies. The rest stay
# "not compared" until a later list; cached digests cost nothing.
MAX_HASH_BYTES_PER_LIST = 256 * 1024 * 1024
LIVE_SETTLE_SECONDS = 5
LIVE_RETRY_SECONDS = 10
LIVE_CHECK_BUDGET_SECONDS = 5
MAX_LIVE_DECODES_PER_CHECK = 12
_REC_CHUNK = re.compile(rb"200VRPMC.{8}\x28\xb5\x2f\xfd", re.DOTALL)
_REC_CHUNK_HEADER = 16  # tag + unpacked/packed sizes, before the zstd frame
_REC_PRELUDE_SEPARATOR = b"\x01\x00\x00\x00"
_REC_SECTION_BOUNDARY = 60
_BLUEPRINT_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
_CALIBRATION_SCHEMA = "blueprint-calibration/1"
_ASSET_ROUTES = {
    "blueprints": (re.compile(r"^[a-z0-9][a-z0-9_-]*-\d{1,2}\.jpg$"), "image/jpeg"),
    "operators": (re.compile(r"^[a-z0-9][a-z0-9-]*\.png$"), "image/png"),
}

_COVERAGE = {"positions": False, "visibility": False}



class ApiError(Exception):
    """An error returned to the client as ``{"error": ...}``."""

    def __init__(self, status: int, message: str, extra: dict | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.extra = extra  # additional fields of the error body


class _StaleRevision(Exception):
    """An automatic import's files changed after Live Review verified them.

    Not an error: the job is dropped without publishing and the next Live poll
    schedules a fresh import against the new stamps.
    """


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


def _stamp_map(files: Sequence[ReplayFile]) -> dict[str, tuple[int, int]]:
    """Case-folded ``name -> (size, mtime_ns)`` stamps of some replay files."""
    return {item.name.casefold(): (item.size, item.mtime_ns) for item in files}


def _stamps_json(files: Sequence[ReplayFile]) -> list[dict]:
    """The persistent per-file stamp list for an Aim store row."""
    return [{"name": item.name, "size": item.size, "mtime_ns": item.mtime_ns} for item in files]


def _live_container_complete(path: Path, size: int, deadline: float) -> bool:
    """Check the declared section span and chunk boundaries of Siege X saves.

    The dissect header already contains the final score in truncated copies.
    The container's separate 60-byte prelude/body boundary descriptor declares
    the body offset (including a four-byte section type) and its length twice.
    That span reaches EOF in the audited saves; merely ending on a complete zstd
    frame is insufficient. See docs/research/native_audit.md, Container vs dump.
    """
    with path.open("rb") as replay:
        if replay.read(8) != b"dissect\x00":
            return False  # No verified section layout for legacy/unknown containers.
        # Find the first framed chunk without loading the round into memory.
        suffix = b""
        while time.monotonic() < deadline:
            block = replay.read(1 << 16)
            if not block:
                return False
            search = suffix + block
            first = _REC_CHUNK.search(search)
            if first is not None:
                replay.seek(replay.tell() - len(search) + first.start())
                break
            suffix = search[-(_REC_CHUNK_HEADER + 3):]  # possible split tag/header/magic
        else:
            return False

        in_body = False
        while time.monotonic() < deadline:
            offset = replay.tell()
            header = replay.read(_REC_CHUNK_HEADER + 4)
            if _REC_CHUNK.fullmatch(header) is None:
                return False
            unpacked, packed = struct.unpack_from("<II", header, 8)
            end = offset + _REC_CHUNK_HEADER + packed
            if not unpacked or packed < 4 or end > size:
                return False
            if in_body and end == size:
                return True
            replay.seek(end)
            if not in_body:
                separator = replay.read(4)
                if separator != _REC_PRELUDE_SEPARATOR:
                    return False
                next_tag = replay.read(8)
                if next_tag == b"200VRPMC":
                    replay.seek(-8, os.SEEK_CUR)
                    continue
                # The separator above is the first four bytes of this descriptor
                # when it is followed by section metadata rather than a chunk.
                lead = separator + next_tag
                descriptor = lead + replay.read(_REC_SECTION_BOUNDARY - len(lead))
                if len(descriptor) != _REC_SECTION_BOUNDARY:
                    return False
                start, length, repeated_length = struct.unpack_from("<QQQ", descriptor, 24)
                if (start != end + _REC_SECTION_BOUNDARY - 4 or length != repeated_length
                        or start + length != size
                        or descriptor[-4:] != _REC_PRELUDE_SEPARATOR):
                    return False
                in_body = True
        return False


# ---------------------------------------------------------------------------
# Replay inventory and decode results


@dataclass(frozen=True)
class ReplayFile:
    name: str
    path: Path
    size: int
    mtime_ns: int

    def fingerprint(self) -> tuple[str, Path, int, int]:
        return self.name, self.path, self.size, self.mtime_ns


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
    fingerprint: tuple[tuple[str, Path, int, int], ...]
    snapshot: _Snapshot


@dataclass
class _ParseJob:
    event: threading.Event
    result: dict | None = None
    error: BaseException | None = None


@dataclass
class _LiveEntry:
    file: ReplayFile
    review: dict | None
    state: str
    checked_at: float
    # Parsed feed kept so an ammo retry never re-runs the parser. ``stream`` is
    # reloaded from disk on the retry; only the small JSON is cached.
    raw: dict | None = None
    ammo_pending: bool = False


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
    return (native_tracks.recording_player(raw_rounds) or {}).get("username")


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


def _display_map_name(name: str | None) -> str | None:
    """Human map title for the library, e.g. ``Map(419965653950)`` -> ``Calypso Casino``.

    r6-dissect reports unnamed maps by numeric id. map3d records which ids
    were identified; unknown labels pass through unchanged.
    """
    slug = map3d.slug_for_native(name) or _map_title_slug(name)
    return map3d.MAPS[slug]["title"] if slug else name


def _map_title_slug(name: str | None) -> str | None:
    """Name a map from a label on an unlisted build (``TowerY11``), like the UI's ``mapKey``.

    Coaching also uses this fallback to match the replay map's floor selection.
    """
    def key(label: str) -> str:
        return re.sub(r"[^a-z]", "", re.sub(r"y\d+$", "", label.strip().lower()))

    wanted = key(name or "")
    if wanted == "stadium":
        return "stadiumalpha"
    for slug, spec in map3d.MAPS.items():
        if wanted in (slug, key(spec["title"])):
            return slug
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


def _match_type_name(raw: dict) -> str | None:
    match_type = raw.get("matchType")
    name = match_type.get("name") if isinstance(match_type, dict) else match_type
    return name.strip() if isinstance(name, str) and name.strip() else None


def _is_custom_round(raw: dict) -> bool:
    return _match_type_name(raw) in ("CustomGameLocal", "CustomGameOnline")


def _mode_label(raw_rounds: Sequence[dict]) -> str | None:
    """Custom vs. standard from the decoded header, or ``None`` when unknown."""
    for raw in raw_rounds:
        name = _match_type_name(raw)
        if name is not None:
            return "custom" if name in ("CustomGameLocal", "CustomGameOnline") else "standard"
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
                "customInspection": _is_custom_round(raw),
                "site": raw.get("site"),
                "players": players,
                "events": events,
                "score": score,
                "roundLab": build_round_lab(raw, previous=previous_score_round(raw, raw_rounds)),
            }
        )
    return rounds


def _build_decode(match: Match, files: Sequence[ReplayFile], raw_rounds: Sequence[dict]) -> dict:
    recording = _find_recording_player(raw_rounds)
    rounds = _build_rounds(raw_rounds, recording)
    for item, round_view in zip(files, rounds, strict=True):
        round_view["fileRevision"] = _inspection_revision(item)
        if round_view["customInspection"]:
            round_view["inspectionRevision"] = round_view["fileRevision"]
    return {
        "id": match.id,
        "name": match.name,
        "players": _roster_names(raw_rounds),
        "recordingPlayer": recording,
        "rounds": rounds,
        "coverage": dict(_COVERAGE),
        "map": _map_name(raw_rounds),
        "build": _build_label(raw_rounds),
        "files": [item.name for item in files],
    }


def _inspection_revision(item: ReplayFile) -> str:
    return hashlib.sha256(repr(item.fingerprint()).encode()).hexdigest()


def _with_cached(result: dict, cached: bool, *, revision_file: str | None = None) -> dict:
    out = dict(result)
    out["cached"] = bool(cached)
    if revision_file is not None:
        out["revisionFile"] = revision_file
    return out


def join_live_event_evidence(native_round: dict, moments: Sequence[dict]):
    """Join health and candidate stance at each event's bracketed packet time.

    Returns ``(moments, health, stance_supported)``. Moments keep their estimated
    time except that a health join may replace ``t`` with the bracketed anchor.
    Stance is resolved independently and carries its own ``stanceT`` and
    per-event values; it never uses the generic estimated moment time. With
    neither channel, the moments are returned unchanged (``None``).
    """
    health = native_round.get("health")
    stance_block = native_round.get("stance") or {}
    stance_tracks = aim_engine._stance_tracks(stance_block) if stance_block else {}
    if not health and not stance_block:
        return None, None, False
    by_index = {moment["index"]: moment for moment in moments}
    events = [event for event in native_round.get("events", [])
              if event.get("t") is not None and event.get("timestampSource") == "packet"
              and event.get("packetBracketed") is True]
    deaths = {}
    for event in events:
        if event.get("type") in ("kill", "death") and (victim := event.get("victim")):
            deaths[victim] = min(deaths.get(victim, event["t"]), event["t"])
    for event in events:
        at, index = event.get("t"), event.get("feedIndex")
        if index not in by_index:
            continue
        if health:
            by_index[index] = {**by_index[index], "t": at}
        if stance_block:
            values = {}
            observed = {}
            for name in {event.get("killer"), event.get("victim")}:
                if name in stance_tracks and (name not in deaths or at < deaths[name]):
                    if reading := aim_engine.stance_observation_at(stance_tracks[name], at):
                        observed[name], values[name] = reading
            by_index[index] = {**by_index[index], "stanceT": at, "stance": values, "stanceObservedT": observed}
    return list(by_index.values()), health, bool(stance_block)


# ---------------------------------------------------------------------------
# Replay library: inventory, cached decode, review


class ReplayLibrary:
    """Read-only view over a configured replay root."""

    def __init__(
        self,
        root: os.PathLike[str] | str | None,
        parser: os.PathLike[str] | str | None = None,
        cache_dir: os.PathLike[str] | str | None = None,
    ):
        self.root = _real(root) if root is not None else None
        self.parser = Path(parser) if parser is not None else app_paths.parser_path()
        self.cache_dir = _real(cache_dir) if cache_dir is not None else app_paths.cache_dir()
        self._lock = threading.RLock()
        self._cache: OrderedDict[tuple, _CacheEntry] = OrderedDict()
        self._last: dict[str, _Snapshot] = {}
        # Verified full-match snapshots kept apart from the active foreground
        # scope so gallery readiness and full reopens survive a narrow open and
        # LRU eviction of the general decode cache.
        self._full: dict[str, _Snapshot] = {}
        self._foreground_gen: dict[str, int] = {}
        # Bumped atomically with the root switch; old parses, progress updates
        # and publications are rejected instead of landing in the new root.
        self._generation = 0
        self._raw_cache: OrderedDict[tuple, dict] = OrderedDict()
        self._inflight: dict[tuple, _ParseJob] = {}
        # match id -> {snapshot fingerprint -> native payload}, most recent last.
        self._native: OrderedDict[str, OrderedDict[tuple, dict]] = OrderedDict()
        # Player-independent coaching rounds per match, keyed by the file
        # revisions and the floor bands they were built with. Own lock so a
        # cache hit never waits on a decode holding ``_lock``.
        self._coaching_lock = threading.Lock()
        self._coaching_rounds: OrderedDict[tuple[str, tuple], tuple] = OrderedDict()
        # Header metadata and duplicate content hashes, keyed by the same file
        # fingerprint the rest of the service treats as a revision. Bounded so a
        # large rotating library cannot grow them without limit. They have their
        # own lock because ``_lock`` is held for the length of a decode.
        self._metadata_lock = threading.Lock()
        self._metadata: OrderedDict[tuple, dict] = OrderedDict()
        self._hashes: OrderedDict[tuple, str] = OrderedDict()
        self._live_spatial_story: tuple[object, list] | None = None
        self._live_lock = threading.Lock()
        self._live_cache: dict[tuple[str, str], _LiveEntry] = {}
        self._live_result = {"state": "checking", "round": None}
        self._live_order: tuple[int, str, int] | None = None
        # Fingerprint of the file that produced the displayed round, kept
        # separately from the retry cache (which records the latest attempt).
        self._live_source_file: ReplayFile | None = None
        # Decode diagnostics: on request only, one run at a time.
        self.diagnostics_enabled = True
        self._diagnostics: OrderedDict[tuple[str, str], dict] = OrderedDict()
        self._diagnostics_slot = threading.Semaphore(1)
        # One limit for every whole-match decode, so overlapping requests do not
        # multiply parser processes. Live Review calls ``_parse`` directly and
        # never waits here.
        self._parser_slots = threading.BoundedSemaphore(max(1, PARSER_THREADS))
        # Running parsers and fan-outs, so app exit can stop them. A parser is
        # only started under this lock, and never once ``_closing`` is set.
        self._parser_lock = threading.Lock()
        self._parser_processes: set[subprocess.Popen] = set()
        self._parser_fanouts: set[concurrent.futures.ThreadPoolExecutor] = set()
        self._closing = False
        # Optional Aim hook: given a published Match and round, schedules a
        # background index and returns its state for the response. Wired to
        # AimService by create_server; absent when no Aim store is configured.
        self.live_index: Callable[[Match, dict], dict] | None = None
        # Background review-decode queue. It parses outside ``_lock`` and only
        # publishes under it with a fresh stamp and foreground precedence.
        self._queue_lock = threading.Lock()
        self._queue_entries: dict[str, dict] = {}
        self._queue_sort: dict[str, tuple[float, str]] = {}
        self._queue_order: list[str] = []
        self._queue_running = False
        self._queue_thread: threading.Thread | None = None
        self._queue_active_id: str | None = None
        self._queue_progress = {"done": 0, "total": 0}
        self._batch_id = 0
        self._queue_epoch = 0
        # Cross-match death patterns: background walk plus per-match records.
        self.death_patterns = DeathPatternService(self, _inspection_revision, ApiError)
        # The same walk, keeping gadget records per map.
        self.typical_setups = TypicalSetupsService(self, _inspection_revision, ApiError)

    # -- root/parser state ------------------------------------------------

    @property
    def root_ok(self) -> bool:
        return self.root is not None and self.root.is_dir()

    @property
    def parser_ok(self) -> bool:
        return self.parser.is_file()

    def _require_root(self) -> None:
        if not self.root_ok:
            raise ApiError(
                409,
                "No replay folder is configured. Choose your Siege MatchReplay folder in the app.",
                {"code": "replay_root_missing"},
            )

    def _require_parser(self) -> None:
        if not self.parser_ok:
            raise ApiError(
                503,
                f"The replay parser was not found at {self.parser}. Reinstall the app or pass --parser.",
                {"code": "parser_missing"},
            )

    def set_root(self, root: os.PathLike[str] | str) -> Path:
        """Rebind the replay root and drop every cache tied to the old one.

        The generation and queue epoch are bumped while both locks are held so
        a concurrent decode, raw parse, progress update or queue publication
        cannot observe a half-switched root or publish old-root work into it.
        """
        resolved = _real(root)
        with self._lock:
            with self._queue_lock:
                self._generation += 1
                self._queue_epoch = self._generation
                self.root = resolved
                self._cache.clear()
                self._last.clear()
                self._full.clear()
                self._foreground_gen.clear()
                self._raw_cache.clear()
                self._inflight.clear()
                self._native.clear()
                with self._coaching_lock:
                    self._coaching_rounds.clear()
                with self._metadata_lock:
                    self._metadata.clear()
                    self._hashes.clear()
                self._diagnostics.clear()
                self._live_cache.clear()
                self._live_result = {"state": "checking", "round": None}
                self._live_order = None
                self._live_source_file = None
                self._live_spatial_story = None
                self._queue_entries.clear()
                self._queue_sort.clear()
                self._queue_order.clear()
                self._queue_running = False
                self._queue_thread = None
                self._queue_active_id = None
                self._queue_progress = {"done": 0, "total": 0}
            self.death_patterns.reset()
            self.typical_setups.reset()
        return resolved

    # -- inventory --------------------------------------------------------

    def _scan(self) -> list[Match]:
        root = self.root
        matches: list[Match] = []
        if root is None or not root.is_dir():
            return matches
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
            for name in sorted(filenames, key=native_tracks.rec_sort_key):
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

    def _file_metadata(self, item: ReplayFile) -> dict:
        """Header metadata for one file, cached by the library's revision.

        The record holds private keys; only ``match_metadata``'s views of it may
        be returned to a client.
        """
        key = (str(item.path), item.size, item.mtime_ns)
        with self._metadata_lock:
            info = self._metadata.get(key)
            if info is not None:
                self._metadata.move_to_end(key)
                return info
        info = match_metadata.file_info(item.path)
        info["name"] = item.name
        # A failed open (a file still being written or locked) may succeed later
        # without the size or time changing, so it is not cached.
        if info["reason"] != "unreadable":
            with self._metadata_lock:
                self._metadata[key] = info
                while len(self._metadata) > MAX_HEADER_CACHE_ENTRIES:
                    self._metadata.popitem(last=False)
        return info

    def _content_hash(self, path, budget: list[int]) -> str | None:
        """Full-content hash, cached by the same fingerprint as the decode.

        ``budget`` holds the bytes this request may still read; a file that does
        not fit returns None.
        """
        try:
            size, mtime_ns = _file_stamp(Path(path))
        except OSError:
            return None
        key = (str(path), size, mtime_ns)
        with self._metadata_lock:
            digest = self._hashes.get(key)
            if digest is not None:
                self._hashes.move_to_end(key)
                return digest
        if size > budget[0]:
            return None
        budget[0] -= size
        try:
            digest = match_metadata.content_hash(path)
        except OSError:
            return None
        with self._metadata_lock:
            self._hashes[key] = digest
            while len(self._hashes) > MAX_HASH_CACHE_ENTRIES:
                self._hashes.popitem(last=False)
        return digest

    def list_matches(self) -> list[dict]:
        self._require_root()
        matches = self._scan()
        infos = {match.id: [self._file_metadata(item) for item in match.files] for match in matches}
        labels = match_metadata.perspective_labels(info for found in infos.values() for info in found)
        contexts: dict[str, dict] = {}
        records = []
        for match in matches:
            contexts[match.id] = match_metadata.match_context(
                infos[match.id], folder=match.name, labels=labels)
            for item, info in zip(match.files, infos[match.id], strict=True):
                records.append({"match": match.id, "file": item.name,
                                "path": item.path, "info": info})
        duplicates = match_metadata.duplicates(
            records, labels=labels,
            hasher=functools.partial(self._content_hash, budget=[MAX_HASH_BYTES_PER_LIST]))
        result = []
        for match in matches:
            context = contexts[match.id]
            played = aim_engine.played_at_from_name(match.name) if match.name.startswith("Match-") else None
            snapshot = self._last.get(match.id)
            full = self._full.get(match.id)
            # Pick the snapshot with the most current files; on a tie prefer the
            # foreground one (and a wider snapshot when it knows a changed file).
            # A verified full snapshot wins over an active narrow scope, so the
            # gallery stays ready after opening one exact round.
            best_fresh: list[tuple[ReplayFile, dict]] = []
            best_stale: set[str] = set()
            best_score: tuple[int, int] = (-1, -1)
            for candidate in (snapshot, full):
                if candidate is None:
                    continue
                stale = set(self._stale_files(match, candidate))
                fresh = [(item, raw) for item, raw in zip(candidate.files, candidate.raw_rounds, strict=True)
                         if item.name not in stale]
                score = (len(fresh), len(candidate.files))
                if score > best_score:
                    best_score = score
                    best_fresh = fresh
                    best_stale = stale
            decoded = [item.name for item, _ in best_fresh]
            raw_rounds = tuple(raw for _, raw in best_fresh)
            played_at = context["playedAt"]
            if played_at is None and played:
                played_at = datetime.fromtimestamp(self._live_match_time(match) / 10**9, timezone.utc).isoformat()
            result.append({
                "id": match.id,
                "name": match.name,
                "files": [item.name for item in match.files],
                "decodedFiles": decoded,
                "fileRevisions": {item.name: _inspection_revision(item) for item in match.files},
                "changedFiles": [item.name for item in match.files if item.name in best_stale],
                "playedAt": played_at,
                # Map and roster come only from the in-memory decode snapshot and
                # stay null without one. Mode falls back to the header match
                # type. Nothing is inferred from the folder name.
                "mapName": _display_map_name(_map_name(raw_rounds)) if raw_rounds else None,
                "mode": _mode_label(raw_rounds) if raw_rounds else context["mode"],
                "players": _roster_names(raw_rounds) if raw_rounds else None,
                "reviewRounds": len(decoded),
                # Read-only header evidence: round format, the recording start,
                # ordered settings, inferred UTC offset, folder-time conflict.
                "context": context,
                "duplicates": match_metadata.for_match(duplicates, match.id),
            })
        return result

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
        exact = {item.name: item for item in match.files}
        folded: dict[str, list[ReplayFile]] = {}
        for item in match.files:
            folded.setdefault(item.name.casefold(), []).append(item)
        requested = set()
        unknown = []
        for name in files:
            candidates = folded.get(name.casefold(), [])
            item = exact.get(name) or (candidates[0] if len(candidates) == 1 else None)
            if item is None:
                unknown.append(name)
            else:
                requested.add(item.name)
        if unknown:
            listed = ", ".join(repr(name) for name in unknown)
            raise ApiError(400, f"unknown or unavailable replay file(s): {listed}")
        return [item for item in match.files if item.name in requested]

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

    @property
    def closing(self) -> bool:
        return self._closing

    def _refuse_if_closing(self) -> None:
        if self._closing:
            raise ApiError(503, "Siege Replay Lab is closing")

    def begin_close(self) -> None:
        """Start no more parsers. Waits for a parser that is being started."""
        with self._parser_lock:
            self._closing = True

    def close_parsers(self, timeout: float = PARSER_STOP_SECONDS) -> int:
        """Cancel queued parses and kill running parsers, for good.

        Returns the number of parsers still alive, normally 0.
        """
        self.begin_close()
        with self._parser_lock:
            for fanout in self._parser_fanouts:
                fanout.shutdown(wait=False, cancel_futures=True)
            running = list(self._parser_processes)
        for process in running:
            try:
                process.kill()
            except OSError:
                pass
        deadline = time.monotonic() + timeout
        for process in running:
            try:
                process.wait(max(0.0, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                pass
        return sum(process.poll() is None for process in running)

    def _run_parser(self, command: list[str], timeout: float) -> subprocess.CompletedProcess:
        """``subprocess.run`` for r6d, with the child known to ``close_parsers``."""
        with self._parser_lock:
            self._refuse_if_closing()
            process = subprocess.Popen(
                command,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=NO_WINDOW_FLAGS,
            )
            self._parser_processes.add(process)
        try:
            with process:
                try:
                    stdout, stderr = process.communicate(timeout=timeout)
                except BaseException:
                    process.kill()
                    raise
        finally:
            with self._parser_lock:
                self._parser_processes.discard(process)
        return subprocess.CompletedProcess(command, process.returncode, stdout, stderr)

    def _parse(self, item: ReplayFile, *, timeout: float = PARSER_TIMEOUT_SECONDS) -> dict:
        self._require_parser()
        if self.parser.suffix.lower() == ".py":
            command = [sys.executable, str(self.parser), str(item.path)]
        else:
            command = [str(self.parser), str(item.path)]
        try:
            process = self._run_parser(command, timeout)
        except subprocess.TimeoutExpired:
            raise ApiError(504, f"parser timed out on {item.name}")
        except OSError as exc:
            raise ApiError(500, f"could not run parser: {exc}")
        if process.returncode != 0:
            self._refuse_if_closing()  # killed by close_parsers, not a parser failure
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

    def _parse_in_slot(self, item: ReplayFile) -> dict:
        with self._parser_slots:
            return self._parse(item)

    def _parse_many(self, items: Sequence[ReplayFile], parse) -> list[dict]:
        """``[parse(item) for item in items]`` with up to ``PARSER_THREADS`` at once.

        Results keep the order of ``items``. If several files fail, the error of
        the earliest one in file order is raised, as the sequential loop did. On
        that error, files not yet started are cancelled and this returns without
        waiting for parsers already running (each has its own timeout).
        """
        items = list(items)
        if len(items) < 2 or PARSER_THREADS < 2:
            return [parse(item) for item in items]
        pool = concurrent.futures.ThreadPoolExecutor(
            max_workers=min(PARSER_THREADS, len(items)), thread_name_prefix="srl-r6d")
        try:
            with self._parser_lock:
                self._refuse_if_closing()
                self._parser_fanouts.add(pool)
                pending = [pool.submit(parse, item) for item in items]
            results = [future.result() for future in pending]
        except concurrent.futures.CancelledError:
            self._refuse_if_closing()  # close_parsers cancelled the queued files
            raise
        except BaseException:
            pool.shutdown(wait=False, cancel_futures=True)
            raise
        finally:
            with self._parser_lock:
                self._parser_fanouts.discard(pool)
        pool.shutdown(wait=True)
        return results

    def matches(self) -> list[Match]:
        """Current inventory (fresh scan)."""
        return self._scan()

    def live_verified_files(self, match: Match) -> tuple[ReplayFile, ...]:
        """Inventory files Live Review has decoded as readable.

        Used by automatic imports so a settling or retrying sibling is never
        handed to the parser. Reads the live cache one key at a time; no scan
        or lock is needed and a concurrent clear is harmless.
        """
        scope = []
        for item in match.files:
            entry = self._live_cache.get((match.id, item.name))
            if entry is not None and entry.file == item and entry.review is not None:
                scope.append(item)
        return tuple(scope)

    # -- live review ------------------------------------------------------

    @staticmethod
    def _live_match_time(match: Match) -> int:
        # Native Siege folder names encode match start; touching/copying an
        # older round must not make that match outrank a newer one. For custom
        # folder names, last write is the available recency signal.
        start = aim_engine.played_at_from_name(match.name) if match.name.startswith("Match-") else None
        if start:
            # Match folder names use the machine's wall time; file stamps are epoch time.
            try:
                return int(datetime.fromisoformat(start).timestamp()) * 10**9
            except (OSError, OverflowError, ValueError):
                pass
        return max(item.mtime_ns for item in match.files)

    @staticmethod
    def _live_summary(match: Match, item: ReplayFile, raw: dict) -> dict | None:
        number = raw.get("roundNumber")
        teams = raw.get("teams")
        if type(number) is not int or number < 0 or not isinstance(teams, list) or len(teams) != 2:
            return None
        if not raw.get("players") or not all(isinstance(team, dict) for team in teams):
            return None
        scores = [team.get("score") for team in teams]
        # Container framing establishes completeness. The saved score delta is
        # used only for the outcome. Live publishes independently of other saves.
        winner = round_winner(raw)
        if winner is None:
            return None
        lab = build_round_lab(raw)
        recording = _find_recording_player([raw])
        site = raw.get("site")
        map_name = _map_name([raw])
        map_slug = aim_engine.map_slug(map_name, [site])
        game_match_id = raw.get("matchID")
        return {
            "key": f"{game_match_id or match.id}:{number + 1}",
            "matchId": match.id,
            "matchName": match.name,
            "file": item.name,
            "number": number + 1,
            "map": aim_engine.map_display(map_name, map_slug),
            "site": site,
            "savedAt": datetime.fromtimestamp(item.mtime_ns / 10**9, timezone.utc).isoformat(),
            "recordingPlayer": recording,
            "fileRevision": _inspection_revision(item),
            "winningTeam": winner,
            "teams": [dict(team, score=scores[i]) for i, team in enumerate(lab["teams"])],
            "moments": [moment for moment in lab["moments"] if moment["tags"]],
            "deaths": lab["deaths"],
            "players": lab["players"],
        }

    def _live_enrich(self, match: Match, item: ReplayFile, raw: dict, review: dict,
                     deadline: float) -> tuple[dict | None, str, bool]:
        """Attach health and ammo to a verified feed review.

        The feed review is published regardless of enrichment. An ammo deadline
        or a transient stream error leaves ``ammoState: "pending"`` so a later
        poll retries enrichment (with the cached parse) instead of discarding
        the round; a definitive empty decode marks it ``unavailable``.
        Returns ``(review, state, ammo_pending)``.
        """
        wants_health = builds.supports("health", raw.get("codeVersion"))
        wants_ammo = (builds.supports("ammo", raw.get("codeVersion"))
                      and bool(review.get("deaths")))
        if review.get("deaths") and not wants_ammo:
            review["ammoState"] = "unavailable"
            review["ammoReason"] = f"game build {raw.get('codeVersion') or 'unknown'} is not supported yet"
        if not (wants_health or wants_ammo):
            return review, "ready", False
        # Re-verify the file before reading it: a replacement must not mix a
        # stream from one save with the parsed feed of another.
        sealed = self._seal(match, [item])[0]
        if sealed != item or _real(match.directory / item.name) != item.path:
            return None, "settling", False
        if time.monotonic() >= deadline:
            if wants_ammo:
                review["ammoState"] = "pending"
                return review, "ready", True
            return review, "ready", False
        try:
            stream = extract.load_stream(sealed.path)
        except (OSError, ValueError, struct.error, native_tracks.NativeDependencyError):
            if wants_ammo:
                review["ammoState"] = "pending"
                review["ammoReason"] = "the replay stream could not be read"
                return review, "ready", True
            return review, "ready", False
        if wants_health:
            try:
                health, moments = player_health.live_moments(stream, raw, review["moments"])
            except (OSError, ValueError, struct.error, native_tracks.NativeDependencyError):
                health = {}
            if self._seal(match, [item])[0] != item or _real(match.directory / item.name) != item.path:
                return None, "settling", False
            if health:
                review.update(health=health, moments=moments)
        if wants_ammo:
            if time.monotonic() >= deadline:
                review["ammoState"] = "pending"
                return review, "ready", True
            try:
                ammo = weapon_ammo.summaries_for_deaths(
                    stream, raw, review["deaths"], deadline=deadline)
            except weapon_ammo.DeadlineReached:
                review["ammoState"] = "pending"
                return review, "ready", True
            except (OSError, ValueError, struct.error, native_tracks.NativeDependencyError):
                review["ammoState"] = "pending"
                review["ammoReason"] = "ammo decode failed"
                return review, "ready", True
            if self._seal(match, [item])[0] != item or _real(match.directory / item.name) != item.path:
                return None, "settling", False
            review.pop("ammoReason", None)
            if ammo:
                review["deaths"] = [{**death, **({"ammo": ammo[death["index"]]}
                                                 if death.get("index") in ammo else {})}
                                    for death in review["deaths"]]
                review["ammoState"] = "ready"
            else:
                # Unsupported build/clock, no anchors, no frames or no decodable
                # weapon: a definitive result, not a transient failure.
                review["ammoState"] = "unavailable"
            return review, "ready", False
        return review, "ready", False

    def _live_file(self, match: Match, item: ReplayFile, deadline: float,
                   entry: _LiveEntry | None = None
                   ) -> tuple[dict | None, str, dict | None, bool]:
        # An entry that already has a verified feed only needs enrichment; do
        # not re-run the parser.
        if entry is not None and entry.raw is not None and entry.review is not None:
            review, state, pending = self._live_enrich(
                match, item, entry.raw, entry.review, deadline)
            return review, state, (entry.raw if review is not None else None), pending
        # Seal using the inventoried path, then compare the original directory
        # entry again after parsing to catch replacement as well as append.
        sealed = self._seal(match, [item])[0]
        if sealed != item or _real(match.directory / item.name) != item.path:
            return None, "settling", None, False
        complete = _live_container_complete(sealed.path, sealed.size, deadline)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None, "checking", None, False
        if not complete:
            return None, "retrying", None, False
        raw = self._parse(sealed, timeout=remaining)
        if self._seal(match, [item])[0] != item or _real(match.directory / item.name) != item.path:
            return None, "settling", None, False
        review = self._live_summary(match, item, raw)
        if review is None:
            return None, "retrying", None, False
        review, state, pending = self._live_enrich(match, item, raw, review, deadline)
        return review, state, (raw if review is not None else None), pending

    def _live_source(self, latest: dict, matches: Sequence[Match]) -> dict:
        """How the displayed round's source file stands right now.

        ``removed`` means the match folder or its replay file is gone;
        ``changed`` means the file on disk no longer matches the read that
        produced the displayed round. Both are distinct from "waiting" for a
        new save and from an unreadable file that is still being written.
        """
        match = next((entry for entry in matches if entry.id == latest.get("matchId")), None)
        if match is None:
            return {"state": "removed", "matchId": latest.get("matchId"), "file": latest.get("file"),
                    "detail": "the match folder is no longer in the replay root"}
        item = next((entry for entry in match.files
                     if entry.name.casefold() == str(latest.get("file") or "").casefold()), None)
        if item is None:
            return {"state": "removed", "matchId": match.id, "file": latest.get("file"),
                    "detail": "the replay file was removed from the match folder"}
        displayed = self._live_source_file
        if displayed is not None and displayed != item:
            return {"state": "changed", "matchId": match.id, "file": item.name,
                    "detail": "the replay file changed after the displayed round was read"}
        return {"state": "current", "matchId": match.id, "file": item.name, "detail": None}

    def _live_result_with_source(self, state: str, latest: dict | None, matches: Sequence[Match]) -> dict:
        result = {"state": state, "round": latest}
        if latest is not None:
            source = self._live_source(latest, matches)
            if source["state"] != "current":
                result["source"] = source
            else:
                # Live polling stays feed-first. Reuse spatial analysis only if an
                # already loaded native snapshot includes this exact source file.
                cached = None
                displayed = self._live_source_file
                if self._lock.acquire(blocking=False):
                    try:
                        scopes = self._native.get(latest.get("matchId")) or {}
                        if displayed:
                            for fingerprint, scoped in reversed(scopes.items()):
                                if displayed.fingerprint() in fingerprint:
                                    cached = (fingerprint, scoped)
                                    break
                    finally:
                        self._lock.release()
                if cached and displayed:
                    payload = cached[1]
                    native_round = next((r for r in payload.get("rounds", []) if r.get("number") == latest.get("number")), None)
                    if native_round:
                        key = (latest.get("matchId"), displayed.fingerprint(), payload.get("cacheKey"))
                        if self._live_spatial_story is None or self._live_spatial_story[0] != key:
                            try:
                                spatial = build_coaching(self._coaching_payload({**payload, "rounds": [native_round]}))["rounds"]
                            except (KeyError, TypeError, ValueError):
                                spatial = []
                            self._live_spatial_story = (key, spatial[0].get("story", [])[:3] if spatial else [])
                        extra = {}
                        if story := self._live_spatial_story[1]:
                            extra["story"] = story
                        # Health and candidate stance are joined independently, and
                        # only at an event's bracketed packet time. They never use
                        # the generic estimated moment time.
                        moments, health, stance_supported = join_live_event_evidence(
                            native_round, latest["moments"])
                        if stance_supported:
                            # The block may be raw-only; still show a visible
                            # unknown rather than hiding the channel.
                            extra["stanceSupported"] = True
                        if moments is not None:
                            extra["moments"] = moments
                        if health:
                            extra["health"] = health
                        if extra:
                            result["round"] = {**latest, **extra}
        return result

    def live_review(self) -> dict:
        # One Live Review decode across all tabs; the normal review and Aim
        # stores are independent. A concurrent poll reads the previous result.
        if not self._live_lock.acquire(blocking=False):
            return {**self._live_result, "state": "checking"}
        try:
            if not self.root_ok:
                raise ApiError(503, "The configured replay folder is unavailable.",
                               {"code": "replay_root_missing"})
            matches = self._scan()
            previous = self._live_result["round"]
            if not matches:
                self._live_cache.clear()
                self._live_result = self._with_live_index(
                    self._live_result_with_source("waiting", previous, matches),
                    previous, matches)
                return self._live_result

            # Keep matching order as of publication, even if the directory no
            # longer exists or a custom folder loses its newest file stamp.
            latest = previous
            published_order = latest_order = self._live_order

            def match_order(match):
                if published_order is not None and match.id == published_order[1]:
                    return published_order[:2]
                return self._live_match_time(match), match.id

            def consider(order, review, source: ReplayFile | None = None):
                nonlocal latest, latest_order
                if latest_order is None or order > latest_order or (
                    order == latest_order and latest is not None and review["file"] == latest["file"]
                ):
                    latest, latest_order = review, order
                    if source is not None:
                        self._live_source_file = source

            inventory = {(match.id, item.name) for match in matches for item in match.files}
            self._live_cache = {key: entry for key, entry in self._live_cache.items() if key in inventory}
            cutoff = time.time_ns() - LIVE_SETTLE_SECONDS * 10**9
            now = time.monotonic()
            deadline = now + LIVE_CHECK_BUDGET_SECONDS
            candidates = []
            states = {}
            for match in sorted(matches, key=match_order, reverse=True):
                order = match_order(match)
                if latest_order is not None and order < latest_order[:2]:
                    break
                for item in sorted(match.files, key=lambda f: f.mtime_ns, reverse=True):
                    key = (match.id, item.name)
                    entry = self._live_cache.get(key)
                    if not item.size or item.mtime_ns > cutoff:
                        states[key] = order, "settling"
                    elif entry is not None and entry.file == item and entry.review is not None:
                        # Publish the verified feed immediately; if ammo is
                        # still pending, schedule an enrichment-only retry (no
                        # re-parse) without downgrading the displayed round.
                        consider((*order, entry.review["number"]), entry.review, entry.file)
                        if entry.ammo_pending and now >= entry.checked_at + LIVE_RETRY_SECONDS:
                            candidates.append((entry.checked_at, order, match, item, entry))
                    elif (entry is not None and entry.file == item and entry.state == "retrying"
                          and now < entry.checked_at + LIVE_RETRY_SECONDS):
                        states[key] = order, entry.state
                    else:
                        states[key] = order, "checking"
                        # Force a full parse: a changed file, a missing review
                        # or an exhausted retry window must not reuse the
                        # previously cached parse.
                        candidates.append((entry.checked_at if entry else -math.inf,
                                           order, match, item, None))

            # Within the work cap, check untried files first, then the least
            # recently attempted. Even unchanged, slow failures can't keep
            # consuming the whole budget before other candidates get a turn.
            attempts = 0
            for _, order, match, item, entry in sorted(candidates, key=lambda candidate: candidate[0]):
                if latest_order is not None and order < latest_order[:2]:
                    continue
                if attempts >= MAX_LIVE_DECODES_PER_CHECK or time.monotonic() >= deadline:
                    break
                attempts += 1
                try:
                    review, state, raw, ammo_pending = self._live_file(
                        match, item, deadline, entry)
                except (ApiError, OSError, KeyError, ValueError, TypeError, IndexError):
                    review, state, raw, ammo_pending = None, "retrying", None, False
                key = (match.id, item.name)
                self._live_cache[key] = _LiveEntry(
                    item, review, state, time.monotonic(), raw=raw,
                    ammo_pending=ammo_pending)
                if review is not None:
                    # An enrichment retry was never added to ``states``.
                    states.pop(key, None)
                    consider((*order, review["number"]), review, item)
                else:
                    states[key] = order, state

            # An unreadable or still-writing file in the same or a newer match
            # may be a newer round regardless of its filename or mtime.
            priority = {"checking": 0, "retrying": 1, "settling": 2}
            pending = max(
                ((order, priority[state], state) for order, state in states.values()
                 if latest_order is None or order >= latest_order[:2]),
                default=None,
            )
            self._live_order = latest_order
            self._live_result = self._with_live_index(
                self._live_result_with_source(pending[2] if pending else "ready", latest, matches),
                latest, matches)
            return self._live_result
        finally:
            self._live_lock.release()

    def _live_scope(self, match: Match, latest: dict) -> tuple[ReplayFile, ...]:
        """The published round's file plus earlier settled files only.

        A newer file that is still settling or retrying is excluded so an
        automatic import cannot parse it and fail the whole match. The
        readiness reported for the displayed round uses this same scope.
        """
        published = latest.get("number")
        scope = []
        for item in match.files:
            entry = self._live_cache.get((match.id, item.name))
            if entry is None or entry.file != item or entry.review is None:
                continue
            number = entry.review.get("number")
            if published is not None and number is not None and number > published:
                continue
            scope.append(item)
        published_file = latest.get("file")
        if published_file and not any(item.name == published_file for item in scope):
            item = next((candidate for candidate in match.files if candidate.name == published_file), None)
            if item is not None:
                scope.append(item)
        scope.sort(key=lambda item: item.name.casefold())
        return tuple(scope)

    def _with_live_index(self, result: dict, latest: dict | None, matches: Sequence[Match]) -> dict:
        """Attach the Aim index state for the published round, scheduling a
        background import when the match is not fresh. Never blocks or fails
        the live response: a hook error is logged and an ``unavailable`` Aim
        state is reported instead. Every response carries ``aim`` when the Aim
        service exists, including no-round and stale-source responses.
        """
        hook = self.live_index
        if hook is None:
            return result

        def unavailable(reason: str) -> dict:
            return {**result, "aim": {"state": "unavailable", "reason": reason}}

        if latest is None:
            return unavailable("No readable round to index yet.")
        if result.get("source") is not None:
            return unavailable("The displayed round's source is no longer current.")
        match = next((entry for entry in matches if entry.id == latest.get("matchId")), None)
        if match is None:
            return unavailable("The displayed round's match is no longer in the replay folder.")
        scope = self._live_scope(match, latest)
        if not scope:
            # Fail closed: never hand an unverified/settling sibling to the
            # parser just because no readable file was found.
            return unavailable("Live Review has not verified the readable replay files for this round yet.")
        scoped = Match(id=match.id, name=match.name, directory=match.directory, files=scope)
        try:
            aim = hook(scoped, latest)
        except Exception:  # noqa: BLE001 - status is optional, never break the poll
            traceback.print_exc()
            return unavailable("The Aim index state is unavailable right now.")
        return {**result, "aim": aim} if isinstance(aim, dict) else result

    def parse_match(self, match: Match, *,
                    expected: dict[str, tuple[int, int]] | None = None
                    ) -> tuple[list[ReplayFile], tuple[dict, ...]]:
        """Seal and parse every file of a match with the same r6-dissect path as
        ``decode``, without holding the library lock or touching the decode cache
        (used by the background aim import).

        ``expected`` (case-folded name -> stamp) is the verified snapshot of an
        automatic import. A sealed file whose stamp differs aborts with
        ``_StaleRevision`` before it is parsed.
        """
        self._require_root()
        self._require_parser()
        selected = self._seal(match, list(match.files))
        if expected is not None:
            for item in selected:
                if expected.get(item.name.casefold()) != (item.size, item.mtime_ns):
                    raise _StaleRevision(f"replay file {item.name!r} changed after Live Review verified it")
        # An automatic import can run while the game is being played: one parser at a time.
        if expected is not None:
            return selected, tuple(self._parse(item) for item in selected)
        return selected, tuple(self._parse_many(selected, self._parse_in_slot))

    def _verify_unchanged(self, selected: Sequence[ReplayFile],
                          generation: int | None = None) -> None:
        """Safe stamp: every sealed file must still have its parsed size and mtime."""
        if generation is not None:
            with self._lock:
                if generation != self._generation:
                    raise ApiError(409, "the replay folder changed while decoding; try again")
        for item in selected:
            try:
                unchanged = _real(item.path) == item.path and _file_stamp(item.path) == (item.size, item.mtime_ns)
            except OSError:
                unchanged = False
            if not unchanged:
                raise ApiError(409, f"replay file {item.name!r} changed while it was being decoded; try again")

    def _raw_for(self, item: ReplayFile, generation: int) -> dict:
        """Parse one sealed file outside the library lock, sharing work by stamp.

        Concurrent foreground and background decodes of the same revision wait
        on one parser run instead of spawning duplicates. The root generation
        is part of the key and checked before returning or caching, so work
        started under an old root can never seed the new root's cache.
        """
        key = (generation, item.fingerprint())
        with self._lock:
            if generation != self._generation:
                raise ApiError(409, "the replay folder changed while decoding; try again")
            cached = self._raw_cache.get(key)
            if cached is not None:
                self._raw_cache.move_to_end(key)
                return cached
            job = self._inflight.get(key)
            if job is None:
                job = _ParseJob(threading.Event())
                self._inflight[key] = job
                owner = True
            else:
                owner = False
        if not owner:
            job.event.wait()
            with self._lock:
                if generation != self._generation:
                    raise ApiError(409, "the replay folder changed while decoding; try again")
            if job.error is not None:
                if isinstance(job.error, ApiError):
                    raise ApiError(job.error.status, job.error.message, job.error.extra)
                raise job.error
            return job.result
        try:
            raw = self._parse_in_slot(item)
            # A file replaced during parsing must not enter the shared cache or
            # be published under the old stamp.
            try:
                unchanged = _real(item.path) == item.path and _file_stamp(item.path) == (item.size, item.mtime_ns)
            except OSError:
                unchanged = False
            if not unchanged:
                raise ApiError(409, f"replay file {item.name!r} changed while it was being decoded; try again")
            with self._lock:
                if generation != self._generation:
                    raise ApiError(409, "the replay folder changed while decoding; try again")
                self._raw_cache[key] = raw
                self._raw_cache.move_to_end(key)
                while len(self._raw_cache) > MAX_RAW_CACHE_ENTRIES:
                    self._raw_cache.popitem(last=False)
                if self._inflight.get(key) is job:
                    self._inflight.pop(key, None)
        except BaseException as exc:
            job.error = exc
            with self._lock:
                if self._inflight.get(key) is job:
                    self._inflight.pop(key, None)
            job.event.set()
            raise
        job.result = raw
        job.event.set()
        return raw

    def _snapshot_raws_locked(self, match_id: str) -> dict[tuple, dict]:
        """Raw rounds from current snapshots, keyed by the file's exact stamp."""
        raw: dict[tuple, dict] = {}
        for snapshot in (self._last.get(match_id), self._full.get(match_id)):
            if snapshot is None:
                continue
            for item, round_raw in zip(snapshot.files, snapshot.raw_rounds, strict=True):
                raw[item.fingerprint()] = round_raw
        return raw

    def _match_ready_locked(self, match: Match) -> bool:
        """True when a verified full snapshot covers every current file."""
        names = {item.name for item in match.files}
        for snapshot in (self._full.get(match.id), self._last.get(match.id)):
            if snapshot is None:
                continue
            if names.issubset({item.name for item in snapshot.files}) and not self._stale_files(match, snapshot):
                return True
        return False

    def _decode_queue_order_key(self, match: Match) -> tuple[float, str]:
        """Newest-first key matching the gallery's played-at ordering."""
        infos = [self._file_metadata(item) for item in match.files]
        context = match_metadata.match_context(infos, folder=match.name)
        played_at = context["playedAt"]
        played = aim_engine.played_at_from_name(match.name) if match.name.startswith("Match-") else None
        if played_at is None and played:
            played_at = datetime.fromtimestamp(self._live_match_time(match) / 10**9, timezone.utc).isoformat()
        stamp: float | None = None
        if isinstance(played_at, str) and played_at:
            try:
                stamp = datetime.fromisoformat(played_at.replace("Z", "+00:00")).timestamp()
            except ValueError:
                stamp = None
        return (stamp if stamp is not None else float("-inf"), match.name.casefold())

    def _readiness_locked(self, match: Match) -> tuple[list[str], list[str]]:
        """Current files and changed files from the best verified snapshot.

        A verified full snapshot wins over a narrower active scope, so a list
        or decode response keeps showing the whole match as ready after one
        exact round is opened.
        """
        best_names: list[str] = []
        best_stale: set[str] = set()
        best_score: tuple[int, int] = (-1, -1)
        for candidate in (self._last.get(match.id), self._full.get(match.id)):
            if candidate is None:
                continue
            stale = set(self._stale_files(match, candidate))
            fresh = [item.name for item in candidate.files if item.name not in stale]
            score = (len(fresh), len(candidate.files))
            if score > best_score:
                best_score = score
                best_names = fresh
                best_stale = stale
        changed = [item.name for item in match.files if item.name in best_stale]
        return best_names, changed

    def _decode_response(self, match: Match, result: dict, cached: bool,
                         revision_file: str | None = None) -> dict:
        out = _with_cached(result, cached, revision_file=revision_file)
        ready, changed = self._readiness_locked(match)
        out["readyFiles"] = ready
        out["changedFiles"] = changed
        return out

    def decode(self, match_id: str, files=None, revision: str | None = None,
               *, revision_file: str | None = None, current_only: bool = False) -> dict:
        self._require_root()
        self._require_parser()
        with self._lock:
            generation = self._generation
            matches = self._scan()
            match = self._find(matches, match_id)
            selected = self._seal(match, self._select(match, files))
            source = None
            if revision is not None:
                if revision_file is None:
                    if len(selected) != 1:
                        raise ApiError(400, "revision requires exactly one replay file or a revisionFile in the selected scope")
                    source = selected[0]
                else:
                    source = next((item for item in selected if item.name == revision_file), None)
                    if source is None and isinstance(revision_file, str):
                        same_name = [item for item in selected if item.name.casefold() == revision_file.casefold()]
                        source = same_name[0] if len(same_name) == 1 else None
                if not isinstance(revision, str) or source is None:
                    raise ApiError(400, "revision must identify one selected replay file")
                if _inspection_revision(source) != revision:
                    raise ApiError(
                        409,
                        "the replay file changed since this link was created; reopen the round",
                    )
            fingerprint = tuple(item.fingerprint() for item in selected)
            key = (match.id, tuple(item.name for item in selected))
            reusable = self._snapshot_raws_locked(match.id)
            if current_only and any(item.fingerprint() not in reusable for item in selected):
                raise ApiError(409, "the selected files are no longer review ready; refresh the library and decode them")
            request_id = self._foreground_gen.get(match.id, 0) + 1
            self._foreground_gen[match.id] = request_id
            entry = self._cache.get(key)
            if entry is not None and entry.fingerprint == fingerprint:
                self._cache.move_to_end(key)
                self._last[match.id] = entry.snapshot
                if {item.name for item in match.files}.issubset({item.name for item in entry.snapshot.files}):
                    self._full[match.id] = entry.snapshot
                return self._decode_response(match, entry.snapshot.result, True,
                                             source.name if source else None)
            full = self._full.get(match.id)
            if (full is not None and full.files == tuple(selected)
                    and not self._stale_files(match, full)):
                # The verified full snapshot survives LRU eviction of the
                # general cache, so reopening the whole match never reparses.
                self._cache[key] = _CacheEntry(fingerprint, full)
                self._cache.move_to_end(key)
                while len(self._cache) > MAX_CACHE_ENTRIES:
                    self._cache.popitem(last=False)
                self._last[match.id] = full
                return self._decode_response(match, full.result, True,
                                             source.name if source else None)

        # Parse and build outside the shared lock so review, native and
        # inventory requests keep answering while a replay is decoded.
        missing = [item for item in selected if not reusable.get(item.fingerprint())]
        parsed = iter(self._parse_many(missing, lambda item: self._raw_for(item, generation)))
        raw_rounds = tuple(reusable.get(item.fingerprint()) or next(parsed) for item in selected)
        self._verify_unchanged(selected, generation)
        result = _build_decode(match, selected, raw_rounds)
        snapshot = _Snapshot(tuple(selected), raw_rounds, result)
        with self._lock:
            if generation != self._generation:
                raise ApiError(409, "the replay folder changed while decoding; try again")
            self._verify_unchanged(selected, generation)
            self._cache[key] = _CacheEntry(fingerprint, snapshot)
            self._cache.move_to_end(key)
            while len(self._cache) > MAX_CACHE_ENTRIES:
                self._cache.popitem(last=False)
            # A slower, earlier selection may warm the cache but cannot steal focus.
            if request_id == self._foreground_gen.get(match.id):
                self._last[match.id] = snapshot
            if {item.name for item in match.files}.issubset({item.name for item in selected}):
                self._full[match.id] = snapshot
            return self._decode_response(match, result, False,
                                         source.name if source else None)

    # -- background review-decode queue -----------------------------------

    def _queue_progress_update(self, match_id: str, done: int, total: int,
                               file_name: str | None, epoch: int) -> None:
        with self._queue_lock:
            if epoch != self._queue_epoch:
                return
            entry = self._queue_entries.get(match_id)
            if (entry is not None and entry.get("state") == "running"
                    and entry.get("epoch") == epoch):
                entry["filesDone"] = done
                entry["filesTotal"] = total
                entry["file"] = file_name

    def _decode_queued_match(self, match_id: str, epoch: int) -> str:
        """Decode one full match for the queue without holding the library lock."""
        self._require_root()
        self._require_parser()
        with self._lock:
            if epoch != self._queue_epoch or epoch != self._generation:
                return "skipped"
            matches = self._scan()
            match = self._find(matches, match_id)
            selected = self._seal(match, list(match.files))
            if not selected:
                return "skipped"
            if self._match_ready_locked(match):
                return "skipped"
            fingerprint = tuple(item.fingerprint() for item in selected)
            key = (match.id, tuple(item.name for item in selected))
            reusable = self._snapshot_raws_locked(match.id)
            started_gen = self._foreground_gen.get(match.id, 0)
            entry = self._cache.get(key)
            cached = entry.snapshot if entry is not None and entry.fingerprint == fingerprint else None
        total = len(selected)
        if cached is not None:
            raw_rounds = cached.raw_rounds
            result = cached.result
            snapshot = cached
            self._queue_progress_update(match_id, total, total, None, epoch)
        else:
            rounds: list[dict] = []
            for index, item in enumerate(selected):
                self._queue_progress_update(match_id, index, total, item.name, epoch)
                raw = reusable.get(item.fingerprint())
                if raw is None:
                    raw = self._raw_for(item, epoch)
                rounds.append(raw)
                self._queue_progress_update(match_id, index + 1, total, item.name, epoch)
            raw_rounds = tuple(rounds)
            self._verify_unchanged(selected, epoch)
            result = _build_decode(match, selected, raw_rounds)
            snapshot = _Snapshot(tuple(selected), raw_rounds, result)
        with self._lock:
            if epoch != self._queue_epoch or epoch != self._generation:
                return "skipped"
            self._verify_unchanged(selected, epoch)
            self._cache[key] = _CacheEntry(fingerprint, snapshot)
            self._cache.move_to_end(key)
            while len(self._cache) > MAX_CACHE_ENTRIES:
                self._cache.popitem(last=False)
            # A full-match decode is always the verified full snapshot, even
            # while a narrower foreground scope stays active for review.
            self._full[match.id] = snapshot
            existing = self._last.get(match.id)
            foreground_published = self._foreground_gen.get(match.id, 0) != started_gen
            existing_fresh = existing is not None and not self._stale_files(match, existing)
            if not (foreground_published or existing_fresh):
                self._last[match.id] = snapshot
        return "done"

    def _decode_queue_worker(self, epoch: int) -> None:
        while True:
            with self._queue_lock:
                if epoch != self._queue_epoch:
                    return
                match_id = None
                for candidate in self._queue_order:
                    entry = self._queue_entries.get(candidate)
                    if (entry is not None and entry.get("state") == "queued"
                            and entry.get("epoch") == epoch):
                        match_id = candidate
                        break
                if match_id is None:
                    self._queue_running = False
                    self._queue_active_id = None
                    self._queue_thread = None
                    return
                self._queue_order = [item for item in self._queue_order if item != match_id]
                entry = self._queue_entries[match_id]
                entry["state"] = "running"
                entry["filesDone"] = 0
                entry["file"] = None
                entry["error"] = None
                self._queue_active_id = match_id
            try:
                self._decode_queued_match(match_id, epoch)
            except Exception as exc:  # noqa: BLE001 - one bad match must not stop the queue
                with self._queue_lock:
                    if epoch != self._queue_epoch:
                        return
                    entry = self._queue_entries.get(match_id)
                    if (entry is not None and entry.get("state") == "running"
                            and entry.get("epoch") == epoch):
                        entry["state"] = "failed"
                        entry["error"] = (exc.message if isinstance(exc, ApiError)
                                          else (str(exc) or exc.__class__.__name__))
                        entry["file"] = None
                    self._queue_active_id = None
                    self._queue_progress["done"] += 1
            else:
                with self._queue_lock:
                    if epoch != self._queue_epoch:
                        return
                    entry = self._queue_entries.get(match_id)
                    if entry is not None and entry.get("epoch") == epoch:
                        self._queue_entries.pop(match_id, None)
                        self._queue_sort.pop(match_id, None)
                    self._queue_active_id = None
                    self._queue_progress["done"] += 1

    def _decode_queue_status_locked(self) -> dict:
        entries = []
        current = None
        for match_id, entry in self._queue_entries.items():
            public = {key: entry.get(key) for key in
                      ("matchId", "name", "state", "filesDone", "filesTotal", "file", "error")}
            entries.append(public)
            if entry.get("state") == "running":
                current = {key: public[key] for key in
                           ("matchId", "name", "filesDone", "filesTotal", "file")}
        return {
            "running": self._queue_running,
            "active": self._queue_active_id,
            "progress": dict(self._queue_progress),
            "batchId": self._batch_id,
            "current": current,
            "entries": entries,
            "queued": sum(1 for entry in self._queue_entries.values() if entry.get("state") == "queued"),
            "failed": sum(1 for entry in self._queue_entries.values() if entry.get("state") == "failed"),
        }

    def decode_queue_status(self) -> dict:
        with self._queue_lock:
            return self._decode_queue_status_locked()

    def _start_decode_worker_locked(self, epoch: int) -> None:
        self._queue_running = True
        thread = threading.Thread(target=self._decode_queue_worker, args=(epoch,),
                                  name="srl-decode-queue", daemon=True)
        try:
            thread.start()
        except BaseException as exc:
            self._queue_running = False
            self._queue_thread = None
            for entry in self._queue_entries.values():
                if entry.get("state") == "queued":
                    entry["state"] = "failed"
                    entry["error"] = f"could not start decode worker: {exc}"
            self._queue_order = []
            raise ApiError(500, f"could not start the decode queue: {exc}") from exc
        self._queue_thread = thread

    def start_decode_job(self, body: dict) -> dict:
        """Queue full-match review decodes; coalesce repeats and skip ready matches."""
        self._require_root()
        self._require_parser()
        if not isinstance(body, dict):
            raise ApiError(400, "request body must be a JSON object")
        all_flag = body.get("all", False)
        if type(all_flag) is not bool:
            raise ApiError(400, "all must be a boolean")
        wanted = body.get("matches")
        if all_flag and wanted is not None:
            raise ApiError(400, 'use either {"all": true} or {"matches": [...]}')
        if not all_flag and wanted is None:
            raise ApiError(400, 'body must be {"all": true} or {"matches": ["<match id>", ...]}')
        if wanted is not None:
            if (not isinstance(wanted, list) or not wanted
                    or any(not isinstance(item, str) or not item for item in wanted)):
                raise ApiError(400, "matches must be a non-empty array of match ids")
        with self._lock:
            generation = self._generation
            with self._queue_lock:
                epoch = self._queue_epoch
            inventory = self._scan()
            if all_flag:
                targets = list(inventory)
            else:
                by_id = {match.id: match for match in inventory}
                by_name: dict[str, Match] = {}
                for match in inventory:
                    by_name.setdefault(match.name, match)
                unknown = [item for item in wanted if item not in by_id and item not in by_name]
                if unknown:
                    raise ApiError(404, f"unknown match(es): {', '.join(unknown)}")
                targets = list(dict.fromkeys(by_id.get(item) or by_name[item] for item in wanted))
            needed = [match for match in targets if not self._match_ready_locked(match)]
        if all_flag:
            keys = {match.id: self._decode_queue_order_key(match) for match in needed}
            needed.sort(key=lambda match: keys[match.id], reverse=True)
        else:
            keys = {match.id: self._decode_queue_order_key(match) for match in needed}
        with self._lock:
            with self._queue_lock:
                if generation != self._generation or epoch != self._queue_epoch:
                    raise ApiError(409, "the replay folder changed while the queue was being prepared; try again")
                added = 0
                for match in needed:
                    entry = self._queue_entries.get(match.id)
                    if entry is not None and entry.get("state") in ("queued", "running"):
                        continue
                    self._queue_entries[match.id] = {
                        "matchId": match.id,
                        "name": match.name,
                        "state": "queued",
                        "filesDone": 0,
                        "filesTotal": len(match.files),
                        "file": None,
                        "error": None,
                        "epoch": epoch,
                    }
                    self._queue_sort[match.id] = keys[match.id]
                    added += 1
                if added:
                    queued_ids = [match_id for match_id, entry in self._queue_entries.items()
                                  if entry.get("state") == "queued"]
                    queued_ids.sort(key=lambda match_id: self._queue_sort.get(
                        match_id, (float("-inf"), "")), reverse=True)
                    self._queue_order = queued_ids
                    if self._queue_running:
                        self._queue_progress["total"] += added
                    else:
                        self._queue_progress = {"done": 0, "total": len(queued_ids)}
                        self._batch_id += 1
                        self._start_decode_worker_locked(epoch)
                return self._decode_queue_status_locked()

    def wait_decode_queue(self, timeout: float | None = None) -> None:
        with self._queue_lock:
            thread = self._queue_thread
        if thread is not None:
            thread.join(timeout)

    # -- review -----------------------------------------------------------

    def _stale_files(self, match: Match, snapshot: _Snapshot) -> list[str]:
        current = {item.name: item for item in match.files}
        changed = []
        for item in snapshot.files:
            latest = current.get(item.name)
            if latest is None or latest.path != item.path or latest.size != item.size or latest.mtime_ns != item.mtime_ns:
                changed.append(item.name)
        return changed

    def review(self, match_id: str, player: str, files: Sequence[str] | None = None) -> dict:
        with self._lock:
            matches = self._scan()
            match = self._find(matches, match_id)
            if files is not None:
                snapshot = self._scoped_snapshot(match, files)
            else:
                snapshot = self._require_snapshot(match)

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
                    rounds.append(round_review(raw, canonical,
                                               previous=previous_score_round(raw, snapshot.raw_rounds)))
                except (KeyError, TypeError, ValueError) as exc:
                    raise ApiError(500, f"could not review round {_round_number(raw)}: {exc}")
            if not rounds:
                raise ApiError(404, f"player {canonical!r} is absent from every decoded round")

            body = {"player": canonical, "rounds": rounds,
                    "fileRevisions": {item.name: _inspection_revision(item) for item in snapshot.files},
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

    # -- native tracks and coaching --------------------------------------

    def _require_snapshot(self, match: Match) -> _Snapshot:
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
        return snapshot

    def _scoped_snapshot(self, match: Match, files: Sequence[str]) -> _Snapshot:
        """The fresh snapshot whose file set is exactly ``files``, or a 409."""
        wanted = frozenset(files)
        pool = [self._last.get(match.id), self._full.get(match.id)]
        pool += [entry.snapshot for key, entry in reversed(self._cache.items()) if key[0] == match.id]
        for candidate in pool:
            if (candidate is not None and not self._stale_files(match, candidate)
                    and frozenset(item.name for item in candidate.files) == wanted):
                return candidate
        raise ApiError(409, "the service no longer holds a current decode for exactly those replay files; "
                            "reopen the selected replay files")

    def _native_snapshot(self, match: Match, round_number: int | None,
                         files: Sequence[str] | None = None) -> _Snapshot:
        """Pick the verified snapshot a native request should be served from.

        ``files`` is the exact replay-file scope of the decode the client
        holds. When given, the answer is the fresh snapshot whose file set is
        exactly that scope (the active decode, the verified full one, or a
        cached earlier decode) so a later narrowed or wider decode can neither
        hide rounds from, nor add rounds to, what the client is reviewing. If
        no fresh snapshot has that scope the request fails with 409 and the
        client reopens it. Without ``files`` the active decode (``_last``)
        answers; a requested round may then also come from the verified full
        snapshot when ``_last`` does not contain it (script callers).
        """
        def fresh(item: _Snapshot | None) -> bool:
            return item is not None and not self._stale_files(match, item)

        if files is not None:
            return self._scoped_snapshot(match, files)
        if round_number is not None:
            candidates = [item for item in (self._last.get(match.id), self._full.get(match.id)) if fresh(item)]
            for candidate in candidates:
                if any(_round_number(raw) == round_number for raw in candidate.raw_rounds):
                    return candidate
            if candidates:
                return candidates[0]
        return self._require_snapshot(match)

    def native(self, match_id: str, round_number: int | None = None,
               files: Sequence[str] | None = None) -> dict:
        """Decode or load the verified native track payload for a match."""
        with self._lock:
            matches = self._scan()
            match = self._find(matches, match_id)
            snapshot = self._native_snapshot(match, round_number, files)
            fingerprint = tuple(item.fingerprint() for item in snapshot.files)
            scopes = self._native.get(match.id)
            payload = scopes.get(fingerprint) if scopes is not None else None
            if payload is None:
                try:
                    payload = native_tracks.build_payload(
                        match.directory,
                        snapshot.raw_rounds,
                        cache_dir=self.cache_dir / "native",
                        match_id=match.id,
                        match_name=match.name,
                        round_pairs=list(zip((item.path for item in snapshot.files), snapshot.raw_rounds, strict=True)),
                    )
                except native_tracks.NativeDependencyError as exc:
                    raise ApiError(503, str(exc)) from exc
                except native_tracks.UnsupportedRoundClock as exc:
                    raise ApiError(422, str(exc)) from exc
                except (OSError, ValueError, RuntimeError) as exc:
                    raise ApiError(500, f"native decode failed: {exc}")
                scopes = self._native.setdefault(match.id, OrderedDict())
                scopes[fingerprint] = payload
            scopes.move_to_end(fingerprint)
            while len(scopes) > MAX_NATIVE_SCOPES_PER_MATCH:
                scopes.popitem(last=False)
            self._native.move_to_end(match.id)
            while len(self._native) > MAX_NATIVE_CACHE_ENTRIES:
                self._native.popitem(last=False)
            if round_number is not None:
                numbers = {item.get("number") for item in payload.get("rounds", [])}
                if round_number not in numbers:
                    raise ApiError(404, f"round {round_number} is not in the native payload")
            return {**native_tracks.split_payload(payload, round_number),
                    "fileRevisions": {item.name: _inspection_revision(item) for item in snapshot.files}}

    def custom_inspect(self, match_id: str, round_number: int, revision: str) -> dict:
        """Inspect exactly one decoded Custom round on its snapshot tick axis."""
        with self._lock:
            match = self._find(self._scan(), match_id)
            snapshot = self._require_snapshot(match)
            selected = [(item, raw) for item, raw in zip(snapshot.files, snapshot.raw_rounds, strict=True)
                        if _round_number(raw) == round_number]
            if not selected:
                raise ApiError(404, f"round {round_number} is not in the last decode; decode that round first")
            if len(selected) != 1:
                raise ApiError(409, f"round {round_number} is ambiguous; decode one replay file for that round")
            item, raw = selected[0]
            if not _is_custom_round(raw):
                raise ApiError(422, "raw pose inspection is only available for saved Custom rounds")
            if revision != _inspection_revision(item):
                raise ApiError(409, "this tab's replay revision is no longer decoded; reopen the round")
            current = next(file for file in match.files if file.name == item.name)
            sealed, = self._seal(match, [current])
            if sealed != item:
                raise ApiError(409, "the replay file changed since the last decode; decode again")

        try:
            stream = extract.load_stream(sealed.path)
            if _file_stamp(sealed.path) != (sealed.size, sealed.mtime_ns):
                raise ApiError(409, "the replay file changed during inspection; decode again")
            payload = pose_probe.inspect(stream, build=raw.get("codeVersion"), players=raw.get("players"),
                                         recorder_id=raw.get("recordingPlayerID"))
        except native_tracks.NativeDependencyError as exc:
            raise ApiError(503, str(exc)) from exc
        except pose_probe.UnsupportedInspection as exc:
            raise ApiError(422, f"cannot inspect round {round_number}: {exc}") from exc
        except OSError as exc:
            raise ApiError(409, "the replay file is unavailable for inspection; decode again") from exc
        return {"round": round_number, "floorMap": map3d.slug_for_native(_map_name((raw,))), **payload}

    def diagnostics(self, match_id: str, file: object, revision: object) -> dict:
        """Scoreboard, clock and objective evidence for one decoded file.

        Uses the parser JSON of the last decode and never runs the parser. The
        replay is read without the library lock, so other requests keep going.
        """
        if not self.diagnostics_enabled:
            raise ApiError(409, "decode diagnostics are turned off", {"code": "diagnostics_disabled"})
        if not isinstance(file, str) or not isinstance(revision, str):
            raise ApiError(400, "file and revision are required")
        with self._lock:
            match = self._find(self._scan(), match_id)
            snapshot = self._require_snapshot(match)
            selected = next(((item, raw) for item, raw in zip(snapshot.files, snapshot.raw_rounds, strict=True)
                             if item.name == file), None)
            if selected is None:
                raise ApiError(404, "that replay file is not in the last decode; decode it first")
            item, raw = selected
            if revision != _inspection_revision(item):
                raise ApiError(409, "this tab's replay revision is no longer decoded; decode again")
            current = next(entry for entry in match.files if entry.name == item.name)
            sealed, = self._seal(match, [current])
            if sealed != item:
                raise ApiError(409, "the replay file changed since the last decode; decode again")
            key = (match.id, revision)
            if key in self._diagnostics:
                self._diagnostics.move_to_end(key)
                return {**self._diagnostics[key], "cached": True}

        if not self._diagnostics_slot.acquire(blocking=False):
            raise ApiError(429, "diagnostics are already running for another round; try again shortly",
                           {"code": "diagnostics_busy"})
        try:
            body = decode_diagnostics.build(sealed.path, raw)
        finally:
            self._diagnostics_slot.release()
        try:
            unchanged = _file_stamp(sealed.path) == (sealed.size, sealed.mtime_ns)
        except OSError:
            unchanged = False
        if not unchanged:
            raise ApiError(409, "the replay file changed during diagnostics; decode again")
        result = {**body, "round": _round_number(raw), "fileRevision": revision}
        if not any(body[part]["reason"] in DIAGNOSTICS_RETRY_REASONS for part in ("stream", "scoreboard", "clock")):
            with self._lock:
                self._diagnostics[key] = result
                self._diagnostics.move_to_end(key)
                while len(self._diagnostics) > MAX_CACHE_ENTRIES:
                    self._diagnostics.popitem(last=False)
        return {**result, "cached": False}

    @staticmethod
    def _coaching_map_slug(payload: dict) -> str | None:
        match = payload.get("match") or {}
        guess = match.get("map_guess") or {}
        if guess.get("name"):
            slug = guess.get("slug")
            return slug if slug in map3d.MAPS else None
        label = match.get("map")
        return map3d.slug_for_native(label) or _map_title_slug(label)

    @staticmethod
    def _registered_floor_bands(payload: dict) -> list[dict]:
        """Trusted z bands from the registered map, or [] when none fits.

        The decoded bounds use density clusters that only approximate floors.
        When a map3d registration exists, coaching must use the same bands the
        replay map does, so heatmap cells and floor findings are attributed to
        the same floors the player sees.
        """
        slug = ReplayLibrary._coaching_map_slug(payload)
        if not slug:
            return []
        try:
            geometry = map3d.load_map(slug)
        except Exception:
            return []
        if (not geometry or (geometry.get("registration") or {}).get("status")
                not in {"fitted", "approximate"}):
            return []
        bands = []
        for floor in (geometry or {}).get("floors") or []:
            band = floor.get("zBand")
            if (isinstance(band, (list, tuple)) and len(band) == 2
                    and all(isinstance(value, (int, float)) and not isinstance(value, bool)
                            for value in band)
                    and band[0] < band[1]):
                bands.append({
                    "name": str(floor.get("name")),
                    "zMin": float(band[0]),
                    "zMax": float(band[1]),
                })
        return sorted(bands, key=lambda item: -item["zMin"])

    @classmethod
    def _coaching_payload(cls, payload: dict) -> dict:
        bands = cls._registered_floor_bands(payload)
        if bands:
            # Rebuild the preparation footprint with the same bands; do not keep
            # cells tagged by the coarse decoded clusters.
            payload = dict(payload)
            payload["coachingFloorRegistration"] = cls._coaching_map_slug(payload)
            payload["bounds"] = {**(payload.get("bounds") or {}), "floors": bands}
            payload["footprint"] = native_tracks.build_footprint(
                payload.get("rounds") or [], bands)
        return payload

    def coaching(self, match_id: str, player: str | None = None,
                 round_number: int | None = None, files: Sequence[str] | None = None) -> dict:
        """Deterministic coaching metrics for the native tracks of a match."""
        payload = self._coaching_payload(self.native(match_id, files=files))
        names = [item.get("name") for item in payload.get("players", []) if item.get("name")]
        canonical = None
        if player:
            canonical = player if player in names else next(
                (name for name in names if name.casefold() == player.casefold()), None
            )
            if canonical is None:
                raise ApiError(404, f"player {player!r} is not in the decoded roster")
        try:
            rounds = self._coaching_rounds_for(match_id, payload)
            result = build_coaching(payload, canonical, rounds=rounds)
        except (KeyError, TypeError, ValueError) as exc:
            raise ApiError(500, f"coaching failed: {exc}")
        result["heatmapRegistration"] = payload.get("coachingFloorRegistration")
        result["fileRevisions"] = payload["fileRevisions"]
        if round_number is not None:
            numbers = {item.get("number") for item in result.get("rounds", [])}
            if round_number not in numbers:
                raise ApiError(404, f"round {round_number} is not in the coaching payload")
            result["activeRound"] = round_number
        return result

    def _coaching_rounds_for(self, match_id: str, payload: dict) -> tuple:
        """Built coaching rounds for this payload, from cache when unchanged.

        The key covers everything the round build reads besides the tracks
        themselves: the decoded file revisions (which fix the tracks) and the
        floor bands and registration chosen by ``_coaching_payload``, so a map
        re-fit or a new decode rebuilds instead of serving stale floors.
        """
        key = (
            tuple(sorted((payload.get("fileRevisions") or {}).items())),
            payload.get("coachingFloorRegistration"),
            json.dumps((payload.get("bounds") or {}).get("floors"), sort_keys=True, default=str),
        )
        slot = (match_id, key)
        with self._coaching_lock:
            cached = self._coaching_rounds.get(slot)
            if cached is not None:
                self._coaching_rounds.move_to_end(slot)
                return cached
        rounds = build_coaching_rounds(payload)
        with self._coaching_lock:
            self._coaching_rounds[slot] = rounds
            self._coaching_rounds.move_to_end(slot)
            while len(self._coaching_rounds) > MAX_COACHING_CACHE_ENTRIES:
                self._coaching_rounds.popitem(last=False)
        return rounds

    # -- blueprint calibration -------------------------------------------

    def _calibration_path(self, map_name: str, build: str | None, sheet: int) -> Path:
        slug = map_name.strip().lower()
        if not _BLUEPRINT_SLUG.fullmatch(slug):
            raise ApiError(400, "map must be a short blueprint slug (a-z, 0-9, hyphen)")
        if sheet < 1 or sheet > 12:
            raise ApiError(400, "sheet must be between 1 and 12")
        build_hash = hashlib.sha256((build or "").encode("utf-8")).hexdigest()[:12]
        return self.cache_dir / "calibrations" / f"{slug}-{build_hash}-{sheet}.json"

    @staticmethod
    def _calibration_points(name: str, value) -> list[list[float]]:
        if not isinstance(value, list) or len(value) != 2:
            raise ApiError(400, f"{name} must be two [x, y] points")
        points = []
        for point in value:
            if not isinstance(point, list) or len(point) != 2:
                raise ApiError(400, f"{name} must be two [x, y] points")
            if any(not isinstance(number, (int, float)) or isinstance(number, bool)
                   or not math.isfinite(float(number)) for number in point):
                raise ApiError(400, f"{name} coordinates must be finite numbers")
            points.append([float(point[0]), float(point[1])])
        return points

    def calibration(self, match_id: str, query: dict, document: dict | None = None) -> dict:
        """Read or write a manual two-point blueprint calibration under out/."""
        with self._lock:
            matches = self._scan()
            match = self._find(matches, match_id)
            self._require_snapshot(match)

            values = query.get("map") or [""]
            map_name = values[0]
            build_values = query.get("build") or [""]
            build = build_values[0] or None
            sheet_values = query.get("sheet") or ["1"]
            try:
                sheet = int(sheet_values[0])
            except (TypeError, ValueError):
                raise ApiError(400, "sheet must be an integer")
            path = self._calibration_path(map_name, build, sheet)

            if document is None:
                if not path.is_file():
                    raise ApiError(404, "no saved calibration for this map, build and sheet")
                try:
                    return json.loads(path.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    raise ApiError(500, "saved calibration is unreadable")

            world = self._calibration_points("world", document.get("world"))
            pixels = self._calibration_points("pixels", document.get("pixels"))
            if any(not (0.0 <= coordinate <= 1.0) for point in pixels for coordinate in point):
                raise ApiError(400, "pixel coordinates must be normalized to 0..1")
            if world[0] == world[1] or pixels[0] == pixels[1]:
                raise ApiError(400, "the two calibration points must be distinct")
            record = {
                "schema": _CALIBRATION_SCHEMA,
                "map": map_name.strip().lower(),
                "build": build,
                "sheet": sheet,
                "world": world,
                "pixels": pixels,
                "matchId": match.id,
                "savedAt": datetime.now(timezone.utc).isoformat(),
                "method": "manual two-point (scale + offset, north-up assumption)",
            }
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
            return record


# ---------------------------------------------------------------------------
# Aim hub: background import into the aim store and read-only views


class AimService:
    """Background import (decode -> full-rate native tracks -> engagements ->
    store) plus the JSON views of docs/AIM_API.md section 2."""

    def __init__(self, library: ReplayLibrary, db_path: os.PathLike[str] | str,
                 *, engine=None, store=None, native_builder=None, map_builder=None):
        self.library = library
        # Builds a map's 3D geometry after the first import on it (map_autobuild).
        self.map_builder = map_builder
        self.engine = engine or aim_engine
        self.store = store if store is not None else AimStore(db_path)
        self.native_builder = native_builder or native_tracks.build_payload
        self._state = threading.Lock()
        self._thread: threading.Thread | None = None
        self._progress = {"done": 0, "total": 0, "current": None, "errors": [],
                          "imported": [], "skipped": []}
        self._importing = False
        purge = getattr(self.store, "purge_metric_versions", None)
        if purge is not None:
            # Remove prototype imports; keep prior Tier A rows until a new
            # import replaces them atomically. Their fingerprints remain pending.
            purge("tierA/")
        # Live Review scheduling state. Kept in memory so the hot GET path never
        # waits on the store while an import holds its write lock.
        self._indexed: dict[str, str | None] = {
            row["match_id"]: row.get("fingerprint") for row in self.store.list_matches()}
        self._queued: dict[str, Match] = {}
        self._running: dict[str, str] = {}
        # fingerprint, reason, the files the failed job was scoped to, and name.
        self._failed: dict[str, dict] = {}

    # -- status -----------------------------------------------------------

    def _fingerprint(self, match: Match, files: Sequence[ReplayFile] | None = None) -> str:
        """Engine versions plus the name, size and mtime of ``files`` (default:
        the inventory's files of ``match``)."""
        digest = hashlib.sha256()
        for part in (self.engine.ENGINE_VERSION, self.engine.METRIC_VERSION, native_tracks.EXTRACTOR):
            digest.update(part.encode("utf-8") + b"\x00")
        for item in sorted(match.files if files is None else files, key=lambda f: f.name.casefold()):
            digest.update(f"{item.name}|{item.size}|{item.mtime_ns}".encode("utf-8") + b"\x00")
        return digest.hexdigest()

    @staticmethod
    def _covers(stored: Mapping[str, tuple[int, int]] | None,
                target: Match | Sequence[ReplayFile]) -> bool:
        """True when the stored index covers every target file at the same stamp.

        The stored index may be wider than the target (a full-match index
        covers a narrower verified Live scope). A missing stamp map (an index
        written before per-file stamps, or no index at all) covers nothing.
        """
        if not stored:
            return False
        files = target.files if isinstance(target, Match) else target
        folded = {name.casefold(): stamp for name, stamp in stored.items()}
        return all(folded.get(item.name.casefold()) == (item.size, item.mtime_ns)
                   for item in files)

    def _stored_stamps(self, match_id: str) -> dict[str, tuple[int, int]] | None:
        fn = getattr(self.store, "file_stamps", None)
        if fn is None:
            return None
        try:
            return fn(match_id)
        except Exception:  # noqa: BLE001 - an unreadable stamp map covers nothing
            return None

    def _fingerprint_stamps(self, stamps: Mapping[str, tuple[int, int]]) -> str:
        digest = hashlib.sha256()
        for part in (self.engine.ENGINE_VERSION, self.engine.METRIC_VERSION, native_tracks.EXTRACTOR):
            digest.update(part.encode("utf-8") + b"\x00")
        for name in sorted(stamps, key=str.casefold):
            size, mtime_ns = stamps[name]
            digest.update(f"{name}|{size}|{mtime_ns}".encode("utf-8") + b"\x00")
        return digest.hexdigest()

    def _stored_current(self, match_id: str, target: Match | Sequence[ReplayFile]) -> bool:
        """Covered by the stored index *and* built with the current engine."""
        stamps = self._stored_stamps(match_id)
        if not self._covers(stamps, target):
            return False
        return self._indexed.get(match_id) == self._fingerprint_stamps(stamps)

    def _strict_narrower(self, target: Match) -> bool:
        """True when ``target`` is a strict subset of still-current stored files.

        Used before publishing an automatic import: a narrower file set must
        never replace a wider index whose files are all still on disk at the
        same stamps.
        """
        stored = self._stored_stamps(target.id)
        if not stored:
            return False
        inventory = self._inventory()
        current = inventory.get(target.id) if inventory is not None else None
        if current is None:
            return False
        current_stamps = _stamp_map(current.files)
        still = {name.casefold(): stamp for name, stamp in stored.items()
                 if current_stamps.get(name.casefold()) == stamp}
        if len(target.files) >= len(still):
            return False
        return self._covers(still, target)

    def players(self) -> list[dict]:
        return [{"name": row["name"], "matches": row["matches"],
                 "isRecorder": bool(row.get("recorder_matches")),
                 "profileId": row.get("profileId"), "aliases": row.get("aliases", [])}
                for row in self.store.players()]

    def default_player(self) -> str | None:
        rows = self.store.players()
        recorders = [r for r in rows if r.get("recorder_matches")]
        if not recorders:
            return None
        return recorders[0]["name"]

    def status(self) -> dict:
        try:
            inventory = self.library.matches()
            in_root = len(inventory)
        except OSError:
            inventory = []
            in_root = None
        with self._state:
            progress = {key: (list(value) if isinstance(value, list) else value)
                        for key, value in self._progress.items()}
            importing = self._importing
        rows = self.store.list_matches()
        stored = {m["match_id"]: m["fingerprint"] for m in rows}
        pending = []
        for match in inventory:
            files, scoped = self._target_scope(match)
            target = Match(id=match.id, name=match.name, directory=match.directory, files=files)
            if self._stored_current(match.id, target):
                continue
            # Backward compatibility: an index written before per-file stamps
            # has no coverage proof, but an identical fingerprint still counts
            # when the whole match (not a narrower Live scope) is judged.
            if not scoped and stored.get(match.id) == self._fingerprint(match, files):
                continue
            pending.append({"matchId": match.id, "name": match.name,
                            "reason": "changed" if match.id in stored else "new"})
        with self._state:
            failed = [{"matchId": match_id, "name": item.get("name"),
                       "reason": item["reason"], "fingerprint": item.get("fingerprint"),
                       "files": list(item.get("files") or [])}
                      for match_id, item in self._failed.items()]
        return {
            "matchesInRoot": in_root,
            "matchesStored": len(stored),
            "importing": importing,
            "progress": progress,
            "players": self.players(),
            "defaultPlayer": self.default_player(),
            "pending": pending,
            "failed": failed,
            "lastErrors": self.store.last_errors(),
        }

    def _target_scope(self, match: Match) -> tuple[tuple[ReplayFile, ...], bool]:
        """Files an automatic index would cover, and whether that is a subset.

        When Live Review has verified a subset (a settling sibling is not
        readable), readiness is judged against that same subset so the match
        does not stay pending for a file that cannot be parsed yet. An empty
        verified scope falls back to the whole match for readiness only; an
        automatic import refuses it instead (see ``_automatic_target``).
        """
        scope_fn = getattr(self.library, "live_verified_files", None)
        if scope_fn is not None:
            try:
                files = tuple(scope_fn(match))
            except Exception:  # noqa: BLE001 - readiness is best effort
                files = ()
            if files and len(files) < len(match.files):
                return files, True
        return tuple(match.files), False

    def _target_fingerprint(self, match: Match) -> str:
        files, _ = self._target_scope(match)
        return self._fingerprint(match, files)

    # -- import -----------------------------------------------------------

    def start_import(self, body: dict) -> dict:
        if not isinstance(body, dict):
            raise ApiError(400, "request body must be a JSON object")
        force = body.get("force", False)
        if type(force) is not bool:
            raise ApiError(400, "force must be a boolean")
        auto = body.get("auto", False)
        if type(auto) is not bool:
            raise ApiError(400, "auto must be a boolean")
        wanted_files = body.get("files")
        if wanted_files is not None:
            if auto:
                raise ApiError(400, "files cannot be combined with an automatic import")
            if (not isinstance(wanted_files, list) or not wanted_files
                    or any(not isinstance(name, str) or not name for name in wanted_files)):
                raise ApiError(400, "files must be a non-empty array of replay file names")
        inventory = self.library.matches()
        if body.get("all") is True:
            targets = list(inventory)
        else:
            wanted = body.get("matches")
            if not isinstance(wanted, list) or not wanted or any(not isinstance(x, str) for x in wanted):
                raise ApiError(400, 'body must be {"matches": ["<match id>", ...]} or {"all": true}')
            by_key = {}
            for match in inventory:
                by_key[match.id] = match
                by_key.setdefault(match.name, match)
            unknown = [x for x in wanted if x not in by_key]
            if unknown:
                raise ApiError(404, f"unknown match(es): {', '.join(unknown)}")
            targets = list(dict.fromkeys(by_key[x] for x in wanted))
        if wanted_files is not None:
            # A manual retry may repeat the failed job's verified scope instead
            # of re-importing a wider match with a settling sibling.
            if len(targets) > 1:
                raise ApiError(400, "files may only be given with a single match")
            match = targets[0]
            selected = self.library._select(match, list(wanted_files))
            targets = [Match(id=match.id, name=match.name, directory=match.directory,
                             files=tuple(selected))]
        if auto:
            # An automatic client may only index files Live Review verified;
            # never hand a settling/retrying sibling to the parser. An empty
            # scope is a refusal, never a fallback to the whole inventory.
            resolved = [self._automatic_target(match) for match in targets]
            if any(match is None for match in resolved):
                raise ApiError(
                    409,
                    "Live Review has not verified the readable replay files yet; retry after the next poll.",
                    {"code": "aim_auto_unverified"},
                )
            targets = resolved
        with self._state:
            if self._importing:
                raise ApiError(409, "an import is already running", {"code": "aim_busy"})
            if auto:
                for match in targets:
                    failure = self._failed.get(match.id)
                    if failure is not None and failure.get("fingerprint") == self._fingerprint(match):
                        raise ApiError(
                            409,
                            f"automatic import refused; this revision already failed: {failure['reason']}",
                            {"code": "aim_auto_failed"},
                        )
            self._begin_batch_locked(targets)
            try:
                self._start_thread_locked(targets, force, auto)
            except BaseException as exc:
                raise ApiError(500, f"could not start the Aim import: {exc}")
        return self.status()

    def _automatic_target(self, match: Match) -> Match | None:
        """Restrict an automatic import to Live Review's verified readable files.

        Returns ``None`` when that scope is empty or unavailable: automatic
        imports fail closed instead of falling back to the whole inventory.
        """
        scope_fn = getattr(self.library, "live_verified_files", None)
        if scope_fn is None:
            return None
        try:
            files = tuple(scope_fn(match))
        except Exception:  # noqa: BLE001 - an unverifiable scope fails closed
            return None
        if not files:
            return None
        return Match(id=match.id, name=match.name, directory=match.directory, files=files)

    def _start_thread_locked(self, targets: list[Match], force: bool,
                             automatic: bool = False) -> None:
        """Start the worker; caller holds ``_state``. Rolls back on failure."""
        try:
            thread = threading.Thread(target=self._run, args=(targets, force, automatic),
                                      name="aim-import", daemon=True)
            thread.start()
        except BaseException:
            self._importing = False
            self._running = {}
            self._progress["current"] = None
            raise
        self._thread = thread

    def _begin_batch_locked(self, targets: list[Match]) -> None:
        """Start a batch; caller holds ``_state``."""
        self._importing = True
        self._progress = {"done": 0, "total": len(targets), "current": None, "errors": [],
                          "imported": [], "skipped": []}
        self._running = {match.id: self._fingerprint(match) for match in targets}

    def wait(self, timeout: float | None = None) -> None:
        thread = self._thread
        if thread is not None:
            thread.join(timeout)

    def live_round(self, match: Match, review: dict) -> dict:
        """Aim index state for a round Live Review just published.

        Schedules the existing background importer when the match is not fresh.
        Repeats coalesce, a running import is never interrupted, and a failed
        fingerprint is not retried until the match's files change.
        """
        if not self.library.parser_ok:
            return {"state": "unavailable",
                    "reason": "The replay parser is not available, so the Aim index cannot be built."}
        fingerprint = self._fingerprint(match)
        # Readiness uses coverage, not a fingerprint equality: a full index
        # covers a narrower verified scope for the displayed round.
        if self._indexed.get(match.id) == fingerprint or self._stored_current(match.id, match):
            stored = self._indexed.get(match.id) or self.store.fingerprint(match.id) or fingerprint
            return {"state": "indexed", "fingerprint": stored}
        with self._state:
            failure = self._failed.get(match.id)
            if failure is not None and failure.get("fingerprint") == fingerprint:
                return {"state": "failed", "reason": failure["reason"], "fingerprint": fingerprint}
            if self._running.get(match.id) == fingerprint:
                return {"state": "importing", "fingerprint": fingerprint}
            if self._importing:
                self._queued[match.id] = match
                return {"state": "queued", "fingerprint": fingerprint}
            self._begin_batch_locked([match])
            try:
                self._start_thread_locked([match], False, True)
            except BaseException as exc:
                # Roll back is done; report a recoverable failure for this
                # fingerprint instead of leaving the service permanently busy.
                reason = f"could not start the Aim import: {exc}"
                self._failed[match.id] = {"fingerprint": fingerprint, "reason": reason,
                                          "files": [item.name for item in match.files],
                                          "name": match.name}
                return {"state": "failed", "reason": reason, "fingerprint": fingerprint}
            return {"state": "importing", "fingerprint": fingerprint}

    def _run(self, targets: list[Match], force: bool, automatic: bool = False) -> None:
        try:
            self._process(targets, force, automatic)
            while True:
                with self._state:
                    if not self._queued:
                        # Flip the flag and check the queue under one lock so a
                        # poll that arrives now starts its own batch instead of
                        # being dropped by the tail of this one.
                        self._importing = False
                        self._running = {}
                        self._progress["current"] = None
                        return
                    queued = list(self._queued.values())
                    self._queued.clear()
                    self._begin_batch_locked(queued)
                # Only Live Review queues items, so every queued job is automatic.
                self._process(queued, False, True)
        except BaseException:
            with self._state:
                self._importing = False
                self._running = {}
                self._progress["current"] = None
            raise

    def _inventory(self) -> dict[str, Match] | None:
        scan = getattr(self.library, "matches", None)
        if scan is None:
            return None
        try:
            return {match.id: match for match in scan()}
        except OSError:
            return None

    def _revalidate(self, queued: Match) -> tuple[Match | None, bool]:
        """Recheck a queued snapshot against the current inventory and store.

        Returns ``(target, already_indexed)``. ``target`` is ``None`` when the
        snapshot is stale (a queued file changed or disappeared), so the queued
        item must be skipped rather than overwrite a newer index.
        """
        inventory = self._inventory()
        if inventory is None:
            return queued, self._stored_current(queued.id, queued)
        current = inventory.get(queued.id)
        if current is None:
            return None, False
        by_name = {item.name: item for item in current.files}
        for item in queued.files:
            live = by_name.get(item.name)
            if live is None or live.fingerprint() != item.fingerprint():
                return None, False
        target = current if len(queued.files) == len(current.files) else queued
        # Coverage (not fingerprint equality) catches the narrower-snapshot
        # case: a stored R01-R02 index already covers a queued R01 snapshot.
        if self._stored_current(queued.id, target):
            return target, True
        stored = self.store.fingerprint(queued.id)
        # Backward compatibility for an index without per-file stamps: an
        # exact full-current fingerprint proves the queued subset is indexed.
        return target, stored == self._fingerprint(queued) or stored == self._fingerprint(current)

    def _app_closing(self) -> bool:
        return getattr(self.library, "closing", False) or native_tracks.is_closing()

    def _process(self, targets: list[Match], force: bool, automatic: bool = False) -> None:
        for match in targets:
            if self._app_closing():
                return
            with self._state:
                self._progress["current"] = match.name
            target, already = self._revalidate(match)
            if target is None or (already and not force):
                self._skip_progress(match)
                continue
            if automatic and self._strict_narrower(target):
                # A narrower verified scope must never replace a wider index
                # whose files are all still current.
                self._skip_progress(match)
                continue
            try:
                imported = self.import_match(target, force, automatic=automatic)
                bucket = "imported" if imported else "skipped"
                stored = self.store.fingerprint(match.id)
                with self._state:
                    if stored is not None:
                        self._indexed[match.id] = stored
                    self._failed.pop(match.id, None)
                    self._progress[bucket].append(match.name)
            except _StaleRevision:
                # Files changed after verification. Not an error: the next Live
                # poll reschedules against the new stamps.
                self._skip_progress(match)
            except Exception as exc:  # never let one replay stop the import
                if self._app_closing():
                    return  # stopped by app exit: nothing to record against the replay
                # Revalidate before publishing an error: the queued snapshot
                # may be stale, or the files may be back at the indexed revision.
                retry, already = self._revalidate(match)
                if retry is None or self._fingerprint(retry) != self._fingerprint(match):
                    self._skip_progress(match)
                elif already and not force:
                    self._skip_progress(match)
                else:
                    if isinstance(exc, ApiError):
                        error = exc.message
                    elif isinstance(exc, (native_tracks.NativeDependencyError, native_tracks.UnsupportedRoundClock)):
                        error = str(exc)
                    else:
                        traceback.print_exc()
                        error = f"{type(exc).__name__}: {exc}"
                    self.store.record_import_error(match.id, match.name, error)
                    with self._state:
                        fingerprint = self._running.get(match.id)
                        if fingerprint is not None:
                            self._failed[match.id] = {
                                "fingerprint": fingerprint, "reason": error,
                                "files": [item.name for item in match.files],
                                "name": match.name}
                        self._progress["errors"].append({"match": match.name, "error": error})
            with self._state:
                self._progress["done"] += 1

    def _skip_progress(self, match: Match) -> None:
        with self._state:
            self._progress["skipped"].append(match.name)
            self._running.pop(match.id, None)
            self._progress["done"] += 1

    def import_match(self, match: Match, force: bool = False, *,
                     automatic: bool = False) -> bool:
        """Import one match; returns False when it was unchanged and skipped.

        ``automatic`` enforces that the files still match the verified snapshot
        at parse time and immediately before publish, and refuses to publish a
        job whose stored index already covers it or whose files are a strict
        subset of a wider still-current index.
        """
        fingerprint = self._fingerprint(match)
        expected = _stamp_map(match.files) if automatic else None
        if automatic:
            if self._stored_current(match.id, match) or self._strict_narrower(match):
                return False
        elif not force and self.store.fingerprint(match.id) == fingerprint:
            return False
        files, raw_rounds = self.library.parse_match(match, expected=expected)
        with native_tracks.sequential_decode() if automatic else contextlib.nullcontext():
            payload = self.native_builder(
                match.directory, raw_rounds, cache_dir=self.library.cache_dir / "native",
                match_id=match.id, match_name=match.name, rate="full",
                round_pairs=list(zip((item.path for item in files), raw_rounds, strict=True)))
        if any(_file_stamp(item.path) != (item.size, item.mtime_ns) for item in files):
            if automatic:
                raise _StaleRevision("replay files changed while the automatic import ran")
            raise ApiError(409, "replay files changed during import; retry the import")
        # Re-check coverage/narrower and stamps immediately before publish so a
        # wider index stored during the parse is never overwritten.
        if automatic and (self._stored_current(match.id, match) or self._strict_narrower(match)
                          or self._stored_current(match.id, files)):
            raise _StaleRevision("the stored index already covers this automatic import")
        # Store the fingerprint of the sealed files that were actually parsed,
        # not of the (possibly older) inventory snapshot that queued the import.
        record = self.engine.match_record(payload, raw_rounds, match_id=match.id, name=match.name,
                                          fingerprint=self._fingerprint(match, files))
        record["files"] = _stamps_json(files)
        recorder = record.get("recording_player")
        profile = (record.get("meta") or {}).get("recordingProfileId")
        contacts = {p["name"] for rnd in payload.get("rounds", []) for p in rnd.get("players", [])
                    if (p.get("profileId") == profile if profile else p.get("name") == recorder)}
        built = self.engine.build_match(payload, None, contacts)
        record.setdefault("meta", {})["excludedKills"] = built.get("excluded", [])
        record["meta"]["feedResults"] = built.get("results", [])
        self.store.import_match(record, built["rounds"], built["engagements"], built["round_players"])
        self._after_import(record, match, payload, files)
        return True

    def _after_import(self, record: dict, match: Match, payload: dict, files) -> None:
        """Hand the stored match to the map auto-builder; never fails the import."""
        if self.map_builder is None:
            return
        try:
            from map_autobuild import import_source
            source = import_source(files, self.library.parser) if self.map_builder.available else None
            self.map_builder.on_import(record.get("map"), match.name, payload, source)
        except Exception:  # noqa: BLE001 - geometry is optional
            traceback.print_exc()

    # -- views ------------------------------------------------------------

    def _player(self, query: dict) -> dict:
        values = query.get("player") or [""]
        player = values[0].strip()
        known = self.store.players()
        if not player:
            recorder = next((r for r in known if r["recorder_matches"]), None)
            if recorder is None:
                raise ApiError(404, "no aim data yet; POST /api/aim/import first")
            return recorder
        folded = player.casefold()
        for r in known:
            if (r.get("profileId") or "").casefold() == folded:
                return r
        for r in known:
            if r["name"].casefold() == folded:
                return r
        for r in known:
            if any(alias.casefold() == folded for alias in r.get("aliases", [])):
                return r
        raise ApiError(404, f"player {player!r} is not in the stored roster")

    def overview(self, query: dict) -> dict:
        player = self._player(query)
        since = (query.get("since") or [""])[0].strip() or None
        if since:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?", since):
                raise ApiError(400, "since must be an ISO date or datetime")
            try:
                parsed = datetime.fromisoformat(since.removesuffix("Z") + "+00:00" if since.endswith("Z") else since)
                if parsed.tzinfo is not None:
                    parsed = parsed.astimezone().replace(tzinfo=None)
            except (ValueError, OverflowError, OSError):
                raise ApiError(400, "since must be an ISO date or datetime")
            since = parsed.isoformat()
        map_filter = (query.get("map") or [""])[0].strip() or None
        return self.engine.overview(self.store, player["name"], since=since, map_filter=map_filter,
                                    profile_id=player.get("profileId"))

    def match(self, match_id: str, query: dict) -> dict:
        player = self._player(query)
        if self.store.get_match(match_id) is None:
            raise ApiError(404, f"match {match_id!r} is not in the aim store")
        try:
            detail = self.engine.match_detail(self.store, match_id, player["name"],
                                              profile_id=player.get("profileId"))
        except KeyError:
            raise ApiError(404, f"match {match_id!r} is not in the aim store")
        # A Live Review facts read names the index generation it expects; a
        # response from another generation is discarded (409) rather than shown
        # against a round decoded from different files.
        expected = (query.get("fingerprint") or [""])[0].strip()
        if expected and detail.get("fingerprint") != expected:
            raise ApiError(409, "the Aim index changed since this round was read",
                           {"code": "aim_stale_index"})
        return detail

    def engagement(self, raw_id: str) -> dict:
        try:
            engagement_id = int(raw_id)
        except (TypeError, ValueError):
            raise ApiError(400, "engagement id must be an integer")
        detail = self.engine.engagement_detail(self.store, engagement_id) if 0 < engagement_id <= 2**63 - 1 else None
        if detail is None:
            raise ApiError(404, "engagement not found")
        return detail

    def map_build(self, slug: str, geometry: dict | None) -> dict:
        """The ``build`` block of the map3d response: is the geometry usable yet?"""
        status = self.map_builder.status(slug) if self.map_builder is not None else None
        registered = bool(geometry) and (geometry.get("registration") or {}).get("status") not in (None, "unregistered")
        if status and status["state"] in ("queued", "building"):
            reason = ("queued to build from your replays" if status["state"] == "queued"
                      else "building from your replays now (this takes a few minutes)")
            if registered:
                reason = "building a candidate re-fit with your newest match; the published geometry does not change"
            return {"state": status["state"], "reason": reason}
        if registered:
            return {"state": "ready"}
        if status and status["state"] == "unavailable":
            return {"state": "unavailable", "reason": status.get("reason") or "map auto-build is unavailable"}
        if status and status["state"] == "failed":
            return {"state": "failed", "reason": status.get("reason") or "the build failed"}
        if geometry:
            reason = "no replay on this map has been imported yet, so the blueprint is not aligned to player positions"
            if status and status.get("reason"):
                reason = status["reason"]
            return {"state": "not-built", "reason": reason}
        return {"state": "not-built", "reason": "no geometry has been extracted for this map yet"}

    def map3d(self, slug: str) -> dict:
        if slug not in aim_engine.MAP_SLUGS:
            raise ApiError(404, f"unknown map {slug!r}")
        import importlib
        try:
            module = importlib.import_module("map3d")
        except ImportError:
            raise ApiError(404, "map geometry not built")
        loader = getattr(module, "load_map", None)
        if loader is None:
            raise ApiError(404, "map geometry not built")
        try:
            geometry = loader(slug)
        except (FileNotFoundError, KeyError):
            geometry = None
        except Exception as exc:
            traceback.print_exc()
            raise ApiError(500, f"map geometry failed: {exc}")
        build = self.map_build(slug, geometry)
        if not geometry:
            raise ApiError(404, f"Map not built yet: {build['reason']}", {"build": build})
        return {**geometry, "build": build}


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


_LOOPBACK_HOSTNAMES = frozenset({"localhost", "127.0.0.1", "::1"})


def _is_loopback_host_header(value: str | None) -> bool:
    """True for a Host header naming a loopback host, on any port.

    This is the DNS-rebinding guard applied to every request, not just the
    token-guarded mutations. It accepts ``127.0.0.1:<port>``,
    ``localhost:<port>`` and ``[::1]:<port>``; the port may be any value so a
    Vite dev proxy on another loopback port and the production same-origin
    server both work.
    """
    if not isinstance(value, str):
        return False
    text = value.strip()
    if not text or "@" in text or text.endswith(":"):
        return False
    try:
        parts = urlsplit("//" + text)
        hostname = parts.hostname
        parts.port  # raises ValueError for an invalid or out-of-range port
    except ValueError:
        return False
    if not hostname or parts.path or parts.query or parts.fragment:
        return False
    return hostname.lower() in _LOOPBACK_HOSTNAMES


def _normalise_replay_root_input(value: object) -> str:
    """Clean a replay-root request value before any filesystem access.

    Surrounding whitespace and one matching pair of quotes are removed. Empty
    input, and UNC/network paths that would make Windows contact an SMB server,
    are rejected here rather than by ``Path``/``is_dir``.
    """
    if not isinstance(value, str):
        raise ApiError(400, "A replay folder path is required.",
                       {"code": "invalid_path"})
    text = value.strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'"):
        text = text[1:-1].strip()
    if not text:
        raise ApiError(400, "A replay folder path is required.",
                       {"code": "invalid_path"})
    # Windows treats "/" and "\\" alike, so classify on a single separator to
    # catch mixed spellings such as "\\/server/share" before any I/O.
    unified = text.replace("/", "\\")
    lowered = unified.lower()
    if lowered.startswith("\\\\?\\unc\\") or lowered.startswith("\\\\.\\unc\\"):
        raise ApiError(400, "Network (UNC) replay folders are not supported. "
                            "Choose a folder on this PC.",
                       {"code": "invalid_path"})
    # \\?\C:\... is an extended local path; everything else starting with a
    # double separator is a UNC/network path (\\server\share or //server/share).
    # Only a drive-letter path may follow the extended-length prefix.
    if unified.startswith("\\\\?\\") or unified.startswith("\\\\.\\"):
        rest = unified[4:]
        if len(rest) >= 3 and rest[0].isalpha() and rest[1] == ":" and rest[2] == "\\":
            return text
        raise ApiError(400, "Network (UNC) replay folders are not supported. "
                            "Choose a folder on this PC.",
                       {"code": "invalid_path"})
    if unified.startswith("\\\\"):
        raise ApiError(400, "Network (UNC) replay folders are not supported. "
                            "Choose a folder on this PC.",
                       {"code": "invalid_path"})
    return text


def app_version() -> str:
    try:
        from version import __version__
    except Exception:  # noqa: BLE001 - a missing version module should not block startup
        return "dev"
    return str(__version__)


class AppRuntime:
    """Per-process app state: session token, config and replay-root source."""

    def __init__(self, library: ReplayLibrary, *, token: str | None = None,
                 config_path: Path | None = None, data_dir: Path | None = None,
                 log_file: Path | None = None, replay_root_source: str | None = None,
                 assets_dir: Path | None = None):
        self.library = library
        self.token = token or secrets.token_urlsafe(32)
        self.boot_id = secrets.token_hex(16)
        self.config_path = Path(config_path) if config_path is not None else app_paths.config_path()
        self.data_dir = Path(data_dir) if data_dir is not None else app_paths.user_data_dir()
        self.assets_dir = (Path(assets_dir) if assets_dir is not None
                           else self.data_dir / "assets")
        self.log_file = (Path(log_file) if log_file is not None
                         else (app_paths.log_file() if app_paths.is_frozen() else None))
        self.replay_root_source = replay_root_source
        self.version = app_version()

    def candidates(self) -> list[str]:
        try:
            return [str(path) for path in app_paths.detect_replay_roots()]
        except Exception:  # noqa: BLE001 - detection is best-effort
            return []

    def status(self) -> dict:
        root = self.library.root
        return {
            "version": self.version,
            "bootId": self.boot_id,
            "frozen": app_paths.is_frozen(),
            "replayRoot": str(root) if root is not None else None,
            "replayRootSource": self.replay_root_source,
            "replayRootOk": self.library.root_ok,
            "parserOk": self.library.parser_ok,
            "diagnosticsEnabled": self.library.diagnostics_enabled,
            "candidates": self.candidates(),
            "dataDir": str(self.data_dir),
            "logFile": str(self.log_file) if self.log_file is not None else None,
        }

    def set_replay_root(self, value: str) -> dict:
        text = _normalise_replay_root_input(value)
        try:
            resolved = _real(text)
        except (OSError, ValueError) as exc:
            raise ApiError(400, f"Not a folder: {value}", {"code": "invalid_path"}) from exc
        if not resolved.is_dir():
            raise ApiError(400, f"Not a folder: {resolved}", {"code": "invalid_path"})
        self.library.set_root(resolved)
        self.replay_root_source = "config"
        try:
            config = app_paths.load_config(self.config_path)
            config["replay_root"] = str(resolved)
            app_paths.save_config(config, self.config_path)
        except OSError as exc:
            raise ApiError(500, f"Could not save the replay folder setting: {exc}",
                           {"code": "config_write_failed"}) from exc
        return self.status()


class ReplayHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows SO_REUSEADDR lets a second process listen on a port that is
    # already in use, which silently defeats the single-instance check. Use
    # SO_EXCLUSIVEADDRUSE there instead; POSIX keeps the usual TIME_WAIT reuse.
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
        if os.name == "nt" and exclusive is not None:
            self.socket.setsockopt(socket.SOL_SOCKET, exclusive, 1)
        super().server_bind()

    def __init__(self, address, library: ReplayLibrary, ui_dir: Path | None,
                 aim: "AimService | None" = None, app: AppRuntime | None = None,
                 assets=None, assets_dir: Path | None = None, updates=None):
        super().__init__(address, ReplayRequestHandler)
        self.library = library
        self.ui_dir = ui_dir
        self.aim = aim
        self.app = app if app is not None else AppRuntime(library)
        self.assets = assets
        self.updates = updates
        # Exported reels: saved to Videos, copied as a file, shown in Explorer.
        self.clips = clip_share.ClipShare()
        if assets_dir is not None:
            self.assets_dir = Path(assets_dir)
        elif assets is not None:
            self.assets_dir = Path(assets.directory)
        else:
            self.assets_dir = self.app.assets_dir
        self.app_token = self.app.token
        self.quiet = False


class ReplayRequestHandler(BaseHTTPRequestHandler):
    server_version = "SiegeReplayLab/1.0"
    protocol_version = "HTTP/1.1"
    timeout = SOCKET_READ_TIMEOUT_SECONDS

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
        # The app is never meant to be embedded (DNS rebinding or otherwise).
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        if cache_control:
            self.send_header("Cache-Control", cache_control)
        # CORS is for the JSON API only; the HTML shell and static files must
        # not advertise a cross-origin read grant.
        headers = self._cors_headers() if getattr(self, "_cors_allowed", False) else {}
        if extra:
            headers.update(extra)
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD" and status not in (204, 304) and body:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                pass

    def _send_json(self, status: int, value) -> None:
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send_bytes(status, body, "application/json; charset=utf-8", cache_control="no-store")

    def _error(self, status: int, message: str, extra: dict | None = None) -> None:
        body = json.dumps({**(extra or {}), "error": message}, ensure_ascii=False).encode("utf-8")
        self._send_bytes(status, body, "application/json; charset=utf-8", cache_control="no-store",
                         extra={"Connection": "close"} if status in (408, 413, 421) else None)
        remaining = getattr(self, "_drain_after_error", 0)
        self._drain_after_error = 0
        if remaining:
            try:
                self.wfile.flush()
                self.connection.settimeout(0.5)
                while remaining > 0:
                    chunk = self.rfile.read(min(remaining, 65536))
                    if not chunk:
                        break
                    remaining -= len(chunk)
            except OSError:  # includes socket timeouts: a client that stopped sending
                pass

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
            self.close_connection = True
            # Answer first, then drain (see _error): closing with unread data makes Windows reset
            # the socket, so a client still uploading may never see the 413.
            self._drain_after_error = length if length <= 8 * MAX_BODY_BYTES else 0
            raise ApiError(413, "request body is too large")
        try:
            data = self.rfile.read(length) if length else b""
        except TimeoutError:
            self.close_connection = True
            raise ApiError(408, "request body read timed out")
        if len(data) != length:
            self.close_connection = True
            raise ApiError(400, "incomplete request body")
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

    def _request_target(self):
        url = urlsplit(self.path)
        path = unquote(url.path)
        segments = [part for part in path.split("/") if part]
        return path, segments, url.query

    def _body_length(self) -> int:
        try:
            return max(0, int(self.headers.get("Content-Length") or 0))
        except ValueError:
            return 0

    def _reject_app_token(self, message: str, extra: dict) -> None:
        # Drain an unread request body after a rejection so a client that is
        # still uploading sees the 403 instead of a Windows socket reset.
        length = self._body_length()
        if 0 < length <= 8 * MAX_BODY_BYTES:
            self._drain_after_error = length
        raise ApiError(403, message, extra)

    def _discard_body(self) -> None:
        """Consume a body for mutation routes that do not read it."""
        length = self._body_length()
        if not length:
            return
        try:
            self.rfile.read(length)
        except TimeoutError:
            self.close_connection = True

    def _require_loopback_host(self) -> None:
        """Reject any request whose Host is not a loopback name (any port).

        Exactly one Host header is required, and the request target must be in
        origin form ("/path"): an absolute-form target would carry a second,
        unchecked authority.
        """
        hosts = self.headers.get_all("Host") or []
        if (len(hosts) == 1 and _is_loopback_host_header(hosts[0])
                and (self.path.startswith("/") and not self.path.startswith("//"))):
            return
        self.close_connection = True
        raise ApiError(421, "The Host header is not a local loopback address.",
                       {"code": "host_rejected"})

    def _require_app_token(self) -> None:
        """Strict guard for mutation routes: token, Host and Origin must match."""
        supplied = self.headers.get("X-SRL-Token")
        token = getattr(self.server, "app_token", None)
        if not token or not supplied or not secrets.compare_digest(supplied, token):
            self._reject_app_token("A valid session token is required.",
                                   {"code": "token_required"})
        port = self.server.server_address[1]
        host = self.headers.get("Host")
        allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if host not in allowed_hosts:
            self._reject_app_token("The Host header is not the local app address.",
                                   {"code": "host_rejected"})
        origin = self.headers.get("Origin")
        if origin is not None and origin not in (f"http://127.0.0.1:{port}",
                                                 f"http://localhost:{port}"):
            self._reject_app_token("The Origin header is not the local app origin.",
                                   {"code": "origin_rejected"})

    def do_OPTIONS(self):  # noqa: N802
        try:
            self._cors_allowed = False
            self._require_loopback_host()
            _, segments, _ = self._request_target()
            self._cors_allowed = segments[:1] == ["api"]
            if segments[:1] == ["api"]:
                self._send_bytes(
                    204,
                    b"",
                    "application/json",
                    extra={
                        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                        "Access-Control-Allow-Headers": "Content-Type, X-SRL-Token",
                        "Access-Control-Max-Age": "600",
                    },
                )
            else:
                raise ApiError(404, "not found")
        except ApiError as exc:
            self._error(exc.status, exc.message, exc.extra)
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
            self._cors_allowed = False
            self._require_loopback_host()
            path, segments, query = self._request_target()
            self._cors_allowed = segments[:1] == ["api"]
            if segments[:1] == ["api"]:
                origin = self.headers.get("Origin")
                if origin and not _is_loopback_origin(origin):
                    self.close_connection = True
                    raise ApiError(403, "cross-origin API requests are only allowed from loopback origins")

            if segments[:2] == ["api", "app"]:
                self._api_app(method, segments)
            elif segments[:2] == ["api", "matches"]:
                self._api_matches(method, segments, query)
            elif segments == ["api", "live-review"]:
                if method not in ("GET", "HEAD"):
                    raise ApiError(405, "method not allowed")
                self._send_json(200, self.server.library.live_review())
            elif segments[:2] == ["api", "aim"]:
                self._api_aim(method, segments, query)
            elif segments[:2] == ["api", "coaching"]:
                self._api_coaching(method, segments, query)
            elif segments[:2] == ["api", "setups"]:
                self._api_setups(method, segments)
            elif segments == ["api", "health"] and method in ("GET", "HEAD"):
                self._send_json(200, {
                    "ok": True,
                    "app": "siege-replay-lab",
                    "bootId": getattr(self.server.app, "boot_id", None),
                    "version": getattr(self.server.app, "version", "dev"),
                })
            elif segments[:1] == ["api"]:
                raise ApiError(404, "not found")
            elif method in ("GET", "HEAD") and segments[:1] in (["blueprints"], ["operators"]):
                self._serve_asset(segments)
            elif method in ("GET", "HEAD"):
                self._serve_static(path)
            else:
                raise ApiError(405, "method not allowed")
        except ApiError as exc:
            self._error(exc.status, exc.message, exc.extra)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass
        except Exception:
            traceback.print_exc()
            self._error(500, "internal server error")

    def _api_app(self, method: str, segments: list[str]) -> None:
        if segments == ["api", "app", "status"]:
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            payload = self.server.app.status()
            assets = getattr(self.server, "assets", None)
            if assets is not None:
                payload["assets"] = assets.status()
            updates = getattr(self.server, "updates", None)
            if updates is not None:
                payload["update"] = updates.summary()
            self._send_json(200, payload)
            return
        if segments == ["api", "app", "assets"]:
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            assets = getattr(self.server, "assets", None)
            if assets is None:
                raise ApiError(503, "the asset installer is not available")
            self._send_json(200, assets.status())
            return
        if segments == ["api", "app", "assets", "install"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            self._discard_body()
            assets = getattr(self.server, "assets", None)
            if assets is None:
                raise ApiError(503, "the asset installer is not available")
            self._send_json(202, assets.start())
            return
        if segments == ["api", "app", "update"]:
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            updates = getattr(self.server, "updates", None)
            if updates is None:
                raise ApiError(503, "the update service is not available")
            self._send_json(200, updates.status())
            return
        if segments == ["api", "app", "update", "check"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            self._discard_body()
            updates = getattr(self.server, "updates", None)
            if updates is None:
                raise ApiError(503, "the update service is not available")
            self._send_json(202, updates.force_check())
            return
        if segments == ["api", "app", "update", "install"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            self._discard_body()
            updates = getattr(self.server, "updates", None)
            if updates is None:
                raise ApiError(503, "the update service is not available")
            try:
                self._send_json(202, updates.start_install())
            except updater.UpdateError as exc:
                raise ApiError(409, str(exc), {"code": "update_not_installable"}) from exc
            return
        if segments == ["api", "app", "replay-root"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            body = self._read_json(64 * 1024)
            self._send_json(200, self.server.app.set_replay_root(body.get("path")))
            return
        if segments[:3] == ["api", "app", "clips"]:
            self._api_clips(method, segments)
            return
        if segments == ["api", "app", "shutdown"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            self._discard_body()
            self._send_json(200, {"ok": True, "stopping": True})
            threading.Thread(target=self.server.shutdown, name="srl-shutdown", daemon=True).start()
            return
        raise ApiError(404, "not found")

    def _api_clips(self, method: str, segments: list[str]) -> None:
        """Save an exported reel and hand it to Discord (docs/ROUND_RECAP.md).

        ``POST /api/app/clips`` takes the raw video (``Content-Type: video/mp4``
        or ``video/webm``) and a slug in ``X-SRL-Clip-Name``. ``.../copy`` and
        ``.../reveal`` take ``{"name"}`` of a saved clip.
        """
        if method != "POST":
            raise ApiError(405, "method not allowed")
        # Check the token before reading a body that may be tens of megabytes.
        self._require_app_token()
        clips = self.server.clips
        try:
            if segments == ["api", "app", "clips"]:
                kind = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                ext = {"video/mp4": "mp4", "video/webm": "webm"}.get(kind)
                if ext is None:
                    self._discard_body()
                    raise ApiError(415, "Clips must be sent as video/mp4 or video/webm.")
                length = self._body_length()
                if length <= 0:
                    raise ApiError(400, "The clip is empty.")
                if length > clip_share.MAX_CLIP_BYTES:
                    self.close_connection = True
                    raise ApiError(413, "The clip is too large.")
                try:
                    data = self.rfile.read(length)
                except TimeoutError:
                    self.close_connection = True
                    raise ApiError(408, "request body read timed out")
                if len(data) != length:
                    self.close_connection = True
                    raise ApiError(400, "incomplete request body")
                result = clips.save(data, self.headers.get("X-SRL-Clip-Name"), ext)
            elif segments == ["api", "app", "clips", "copy"]:
                result = clips.copy(self._read_json(4096).get("name"))
            elif segments == ["api", "app", "clips", "reveal"]:
                result = clips.reveal(self._read_json(4096).get("name"))
            else:
                self._discard_body()
                raise ApiError(404, "not found")
        except clip_share.ClipError as exc:
            raise ApiError(400, str(exc)) from exc
        except FileNotFoundError as exc:
            raise ApiError(404, "That clip is no longer in the clips folder.") from exc
        except OSError as exc:
            raise ApiError(500, f"Could not save the clip: {exc.strerror or exc}") from exc
        self._send_json(200, result)

    def _api_matches(self, method: str, segments: list[str], query: str) -> None:
        self.server.library._require_root()
        if segments == ["api", "matches", "decode-queue"]:
            if method in ("GET", "HEAD"):
                self._send_json(200, self.server.library.decode_queue_status())
                return
            if method == "POST":
                self._require_app_token()
                body = self._read_json()
                self._send_json(202, self.server.library.start_decode_job(body))
                return
            raise ApiError(405, "method not allowed")
        if len(segments) == 2:
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            matches = self.server.library.list_matches()
            if self.server.aim is not None:
                indexed = {match["match_id"]: match for match in self.server.aim.store.list_matches()}
                pending = {entry["matchId"] for entry in self.server.aim.status().get("pending", [])}
                by_id = {match.id: match for match in self.server.library.matches()}
                for match in matches:
                    entry = indexed.get(match["id"])
                    if entry is None:
                        continue
                    # A stored Aim row is metadata from an earlier decode. Only
                    # fill gallery fields from it while its fingerprint still
                    # matches the files on disk; otherwise the map name, roster
                    # and validation belong to a replaced recording.
                    live = by_id.get(match["id"])
                    fresh = live is not None and entry.get("fingerprint") == self.server.aim._fingerprint(live)
                    match["aimIndexed"] = fresh and match["id"] not in pending
                    if not fresh:
                        continue
                    match["mapName"] = match.get("mapName") or _display_map_name(entry.get("map_name"))
                    meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
                    validation = meta.get("validation") if isinstance(meta.get("validation"), dict) else None
                    rounds = meta.get("rounds")
                    excluded = validation.get("excludedRounds") if validation else None
                    match["aimValidation"] = {
                        "status": validation.get("status") if validation else None,
                        "rounds": rounds if isinstance(rounds, int) and not isinstance(rounds, bool) else None,
                        "excludedRounds": len(excluded) if isinstance(excluded, list) else None,
                        "unverified": bool(entry.get("extractor_unverified")),
                    }
                    if not match.get("players"):
                        try:
                            names = {row["player"] for row in
                                     self.server.aim.store.round_players(match["id"])}
                            match["players"] = sorted(names)
                        except (AttributeError, KeyError, TypeError, ValueError):
                            pass
            self._send_json(200, {"matches": matches})
            return

        if len(segments) != 4:
            raise ApiError(404, "not found")

        match_id, action = segments[2], segments[3]
        if action == "decode":
            if method != "POST":
                raise ApiError(405, "method not allowed")
            body = self._read_json()
            result = self.server.library.decode(
                match_id, body.get("files"), body.get("revision"),
                revision_file=body.get("revisionFile"), current_only=body.get("currentOnly") is True,
            )
            self._send_json(200, result)
        elif action == "diagnostics":
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            body = self._read_json(4096)
            self._send_json(200, self.server.library.diagnostics(match_id, body.get("file"), body.get("revision")))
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
            files = parse_qs(query, keep_blank_values=True).get("file")
            self._send_json(200, self.server.library.review(match_id, player, files))
        elif action == "native":
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            round_number = self._query_int(query, "round")
            files = parse_qs(query, keep_blank_values=True).get("file")
            self._send_json(200, self.server.library.native(match_id, round_number, files))
        elif action == "custom-inspect":
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            round_number = self._query_int(query, "round")
            if round_number is None or round_number < 1:
                raise ApiError(400, "query parameter 'round' must be a positive round number")
            revision = parse_qs(query).get("revision", [""])[0]
            self._send_json(200, self.server.library.custom_inspect(match_id, round_number, revision))
        elif action == "coaching":
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            values = parse_qs(query, keep_blank_values=True).get("player")
            player = values[0] if values and values[0].strip() else None
            round_number = self._query_int(query, "round")
            files = parse_qs(query, keep_blank_values=True).get("file")
            self._send_json(200, self.server.library.coaching(match_id, player, round_number, files))
        elif action == "calibration":
            parsed = parse_qs(query, keep_blank_values=True)
            if method in ("GET", "HEAD"):
                self._send_json(200, self.server.library.calibration(match_id, parsed))
            elif method == "POST":
                body = self._read_json(64 * 1024)
                self._send_json(200, self.server.library.calibration(match_id, parsed, body))
            else:
                raise ApiError(405, "method not allowed")
        else:
            raise ApiError(404, "not found")

    def _api_coaching(self, method: str, segments: list[str], query: str) -> None:
        """Cross-match coaching views; per-match coaching stays under /api/matches."""
        service = self.server.library.death_patterns
        if segments[2:] == ["death-patterns"]:
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            parsed = parse_qs(query, keep_blank_values=True)
            values = parsed.get("player")
            if not values or not values[0].strip():
                raise ApiError(400, "query parameter 'player' is required")
            profile_values = parsed.get("profile")
            profile = profile_values[0].strip() if profile_values and profile_values[0].strip() else None
            self._send_json(200, service.results(values[0].strip(), profile))
        elif segments[2:] == ["death-patterns", "analyse"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._require_app_token()
            self._discard_body()
            self._send_json(202, service.start())
        else:
            raise ApiError(404, "not found")

    def _api_setups(self, method: str, segments: list[str]) -> None:
        """Gadget records per map across the replay library (docs/research/TYPICAL_SETUPS.md)."""
        service = self.server.library.typical_setups
        if segments == ["api", "setups", "analyse"] and method == "POST":
            self._require_app_token()
            self._discard_body()
            self._send_json(202, service.start())
            return
        if method not in ("GET", "HEAD"):
            raise ApiError(405, "method not allowed")
        if segments == ["api", "setups"]:
            self._send_json(200, service.overview())
            return
        if len(segments) == 3 and segments[2] in map3d.MAPS:
            view = service.map_view(segments[2])
            if view is not None:
                self._send_json(200, view)
                return
        raise ApiError(404, "no analysed rounds for that map")

    def _api_aim(self, method: str, segments: list[str], query: str) -> None:
        aim = getattr(self.server, "aim", None)
        if aim is None:
            raise ApiError(503, "the aim store is not configured on this server")
        parsed = parse_qs(query, keep_blank_values=True)
        rest = segments[2:]
        reading = method in ("GET", "HEAD")
        if rest == ["status"]:
            if not reading:
                raise ApiError(405, "method not allowed")
            self._send_json(200, aim.status())
        elif rest == ["import"]:
            if method != "POST":
                raise ApiError(405, "method not allowed")
            self._send_json(202, aim.start_import(self._read_json()))
        elif rest == ["overview"]:
            if not reading:
                raise ApiError(405, "method not allowed")
            self._send_json(200, aim.overview(parsed))
        elif len(rest) == 2 and rest[0] == "matches":
            if not reading:
                raise ApiError(405, "method not allowed")
            self._send_json(200, aim.match(rest[1], parsed))
        elif len(rest) == 2 and rest[0] == "engagements":
            if not reading:
                raise ApiError(405, "method not allowed")
            self._send_json(200, aim.engagement(rest[1]))
        elif len(rest) == 2 and rest[0] == "map3d":
            if not reading:
                raise ApiError(405, "method not allowed")
            self._send_json(200, aim.map3d(rest[1]))
        else:
            raise ApiError(404, "not found")

    @staticmethod
    def _query_int(query: str, name: str) -> int | None:
        values = parse_qs(query, keep_blank_values=True).get(name)
        if not values or not values[0].strip():
            return None
        try:
            return int(values[0])
        except (TypeError, ValueError):
            raise ApiError(400, f"query parameter {name!r} must be an integer")

    # -- static UI --------------------------------------------------------

    def _serve_asset(self, segments: list[str]) -> None:
        """Serve a validated map sheet or operator icon, installed copy first."""
        if len(segments) != 2:
            raise ApiError(404, "not found")
        kind, name = segments
        pattern, content_type = _ASSET_ROUTES[kind]
        if pattern.fullmatch(name) is None:
            raise ApiError(404, "not found")
        candidates = [self.server.assets_dir / kind, app_paths.bundled_assets_dir() / kind]
        ui_dir = self.server.ui_dir
        if ui_dir is not None:
            candidates.append(ui_dir / kind)
        if not app_paths.is_frozen():
            candidates.append(app_paths.dev_public_assets_dir() / kind)
        for base in candidates:
            target = base / name
            if not target.is_file() or not _within(base, target):
                continue
            try:
                data = target.read_bytes()
            except OSError:
                continue
            self._send_bytes(200, data, content_type, cache_control="no-cache")
            return
        raise ApiError(404, "not found")

    def _serve_static(self, path: str) -> None:
        ui_dir = self.server.ui_dir
        if ui_dir is None or not ui_dir.is_dir():
            raise ApiError(404, 'UI is not built; run "npm run build" in ui/ or pass --ui')

        relative = path.lstrip("/")
        if "\x00" in relative:
            raise ApiError(404, "not found")
        parts = [part for part in relative.replace("\\", "/").split("/") if part not in ("", ".")]
        if any(part == ".." for part in parts):
            raise ApiError(404, "not found")

        target = ui_dir.joinpath(*parts)
        if target.is_dir():
            target = target / "index.html"

        if target.is_file() and _within(ui_dir, target):
            is_index = target.name.lower() == "index.html"
            cache = ("no-store" if is_index else
                     "public, max-age=31536000, immutable" if parts[:1] == ["assets"] else "no-cache")
            try:
                data = target.read_bytes()
            except OSError:
                raise ApiError(404, "not found")
            if is_index:
                data = self._inject_token(data)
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
            # The SPA shell carries the session token, so never cache it.
            self._send_bytes(200, self._inject_token(data), _content_type(index),
                             cache_control="no-store")
            return
        raise ApiError(404, "not found")

    def _inject_token(self, data: bytes) -> bytes:
        """Add the per-process session token to the served index, not the file."""
        token = getattr(self.server, "app_token", None)
        if not token:
            return data
        text = data.decode("utf-8", "replace")
        if 'name="srl-token"' in text:
            return data
        meta = f'<meta name="srl-token" content="{html.escape(token, quote=True)}">'
        if "</head>" in text:
            text = text.replace("</head>", meta + "</head>", 1)
        else:
            text = meta + text
        return text.encode("utf-8")


# ---------------------------------------------------------------------------
# Entry point


def create_server(host: str, port: int, library: ReplayLibrary, ui_dir: Path | None,
                  aim: "AimService | None" = None,
                  app: AppRuntime | None = None,
                  assets=None, assets_dir: Path | None = None, updates=None) -> ReplayHTTPServer:
    if aim is not None:
        # Live Review schedules the same background importer after it publishes
        # a round; the response carries the resulting state.
        library.live_index = aim.live_round
    return ReplayHTTPServer((host, port), library, ui_dir, aim, app, assets, assets_dir, updates)


def _default_root() -> Path | None:
    root, _ = app_paths.resolve_replay_root()
    return root


def _identifies_replay_lab(port: int, timeout: float = 2.0) -> bool:
    """True when a local service on *port* identifies as Siege Replay Lab."""
    url = f"http://127.0.0.1:{port}/api/health"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(url, timeout=timeout) as response:
            payload = json.loads(response.read())
    except (OSError, ValueError, urllib.error.URLError):
        return False
    return isinstance(payload, dict) and payload.get("app") == "siege-replay-lab"


def _bind_first_free(ports, make_server, identifies):
    """Bind the first free port in *ports*, or find a running Siege Replay Lab.

    Returns ``("server", server, port)`` after a successful bind,
    ``("existing", None, port)`` when a port is held by Siege Replay Lab
    (single instance: reuse it), or ``("failed", None, errors)`` with one
    ``(port, exception)`` entry per port when nothing could be used.
    """
    errors = []
    for port in ports:
        try:
            return "server", make_server(port), port
        except OSError as exc:
            if identifies(port):
                return "existing", None, port
            errors.append((port, exc))
    return "failed", None, errors


def _show_error_dialog(message: str) -> None:
    """Show a Windows error box in the installed (windowed) app; else no-op.

    A frozen build has no console, so a startup failure would otherwise be
    invisible to the user.
    """
    if not app_paths.is_frozen() or os.name != "nt":
        return
    try:
        import ctypes

        ctypes.windll.user32.MessageBoxW(None, message, "Siege Replay Lab", 0x10)
    except Exception:  # noqa: BLE001 - the log already has the details
        pass


def _open_browser(url: str, log: Callable[[str], None]) -> None:
    try:
        log(f"opening {url}")
        webbrowser.open(url)
    except Exception as exc:  # noqa: BLE001 - a missing browser must not stop the app
        log(f"could not open the browser: {exc}")


def _stop_child_processes(library: ReplayLibrary, log) -> None:
    """Stop parsers and decode workers, before the instance mutex is released.

    The update installer replaces their files once the mutex is gone.
    """
    library.begin_close()  # both refuse new work before either is waited on
    native_tracks.begin_close()
    for kind, stop in (("parser", library.close_parsers),
                       ("decode worker", native_tracks.shutdown_pool)):
        try:
            left = stop()
        except Exception as exc:  # noqa: BLE001 - still stop the other kind
            log(f"could not stop {kind} processes: {type(exc).__name__}: {exc}")
        else:
            if left:
                log(f"{left} {kind} process(es) still running at exit")
    # Python joins the parser fan-out threads at exit, and one may be waiting for
    # a lock that a running build holds. Wait here, so the mutex outlives them.
    deadline = time.monotonic() + PARSER_STOP_SECONDS
    for thread in threading.enumerate():
        if thread.name.startswith("srl-r6d"):
            thread.join(max(0.0, deadline - time.monotonic()))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Local loopback API and UI host for Siege Replay Lab.")
    parser.add_argument(
        "--root",
        type=Path,
        default=None,
        help="Read-only replay root (default: --root > $R6_REPLAY_ROOT > config.json > auto-detect)",
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument(
        "--port", type=int, default=None,
        help=(f"Port (default: {DEFAULT_PORT}, or the next free one up to "
              f"{DEFAULT_PORT + FALLBACK_PORT_COUNT} when it is taken)"),
    )
    parser.add_argument(
        "--parser",
        type=Path,
        default=app_paths.parser_path(),
        help="r6-dissect executable (default: r6d.exe next to the app)",
    )
    parser.add_argument(
        "--ui",
        type=Path,
        default=app_paths.ui_dir(),
        help="Compiled UI directory (default: ui/dist next to the app)",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=app_paths.cache_dir(),
        help="Cache root for native decodes and calibrations (default: out/ in dev, user data when installed)",
    )
    parser.add_argument(
        "--aim-db",
        type=Path,
        default=None,
        help="Aim store SQLite path (default: <cache-dir>/aim.sqlite)",
    )
    parser.add_argument("--no-diagnostics", action="store_true",
                        help="Turn off the optional decode diagnostics endpoint and its button")
    parser.add_argument("--no-browser", action="store_true",
                        help="Do not open the browser (default: off when installed)")
    parser.add_argument("--open-browser", action="store_true",
                        help="Open the browser even in a source checkout")
    parser.add_argument("--log-file", type=Path, default=None,
                        help="Write startup and error logs here (default: user data when installed)")
    args = parser.parse_args(argv)

    # Frozen Windows builds expose this named mutex so Inno Setup's AppMutex can
    # detect a running app (and a second instance can reuse the existing UI).
    # It is a no-op in development and on non-Windows hosts.
    instance_mutex = app_paths.acquire_instance_mutex()
    mutex_state = {"released": False}
    mutex_lock = threading.Lock()

    def release_mutex() -> None:
        # The update installer waits for this mutex to disappear before it
        # replaces files, so close it deterministically once and only once.
        with mutex_lock:
            if mutex_state["released"]:
                return
            mutex_state["released"] = True
        app_paths.release_instance_mutex(instance_mutex)

    frozen = app_paths.is_frozen()
    log_path = args.log_file
    if log_path is None and frozen:
        log_path = app_paths.log_file()
    log_handle = None
    if log_path is not None:
        try:
            Path(log_path).parent.mkdir(parents=True, exist_ok=True)
            log_handle = open(log_path, "a", encoding="utf-8", buffering=1)
        except OSError:
            log_handle = None
    redirected = sys.stdout is None and log_handle is not None
    if redirected:
        sys.stdout = log_handle
    if sys.stderr is None and log_handle is not None:
        sys.stderr = log_handle

    def log(message: str) -> None:
        if log_handle is not None:
            try:
                log_handle.write(message + "\n")
                log_handle.flush()
            except (OSError, ValueError):
                pass
        if not redirected and sys.stdout is not None:
            try:
                print(message, flush=True)
            except (OSError, ValueError):
                pass

    root, root_source = app_paths.resolve_replay_root(args.root)
    ui_dir = args.ui if args.ui.is_absolute() else Path.cwd() / args.ui
    open_browser = not args.no_browser and (frozen or args.open_browser)

    try:
        library = ReplayLibrary(root, parser=args.parser, cache_dir=args.cache_dir)
        library.diagnostics_enabled = not args.no_diagnostics
        from map_autobuild import MapAutoBuilder
        aim = AimService(
            library,
            args.aim_db or Path(args.cache_dir) / "aim.sqlite",
            map_builder=MapAutoBuilder(
                available=not frozen,
                unavailable_reason="Map auto-build is unavailable in the installed app; bundled map geometry is used when present.",
            ),
        )
    except (OSError, ValueError) as exc:
        log(f"could not start Siege Replay Lab: {exc}")
        _show_error_dialog(f"Siege Replay Lab could not start: {exc}\n\n"
                           f"Details are in the log:\n{log_path}")
        return 1

    app = AppRuntime(library, config_path=app_paths.config_path(),
                     data_dir=app_paths.user_data_dir(), log_file=log_path,
                     replay_root_source=root_source)
    dev_public = app_paths.dev_public_assets_dir()
    dev_sources = [dev_public] if not app_paths.is_frozen() and (
        (dev_public / 'blueprints').is_dir() or (dev_public / 'operators').is_dir()) else []
    assets = asset_installer.AssetInstaller(app.assets_dir, extra_directories=dev_sources)
    server_ref: dict[str, ReplayHTTPServer] = {}

    def request_shutdown() -> None:
        current = server_ref.get("server")
        if current is None:
            release_mutex()
            return

        def stop() -> None:
            # The instance mutex is deliberately NOT released here; main()
            # releases it as its last step, after the server socket and log
            # are closed, just before the process exits.
            current.shutdown()

        threading.Thread(target=stop, name="srl-update-shutdown", daemon=True).start()

    updates = updater.UpdateService(app.data_dir, shutdown=request_shutdown)
    if args.port is not None:
        ports = [args.port]
    else:
        ports = list(range(DEFAULT_PORT, DEFAULT_PORT + FALLBACK_PORT_COUNT + 1))
    outcome, server, detail = _bind_first_free(
        ports,
        lambda port: create_server(args.host, port, library, ui_dir.resolve(), aim, app,
                                   assets, updates=updates),
        _identifies_replay_lab,
    )
    if outcome == "existing":
        log(f"Siege Replay Lab is already running at http://127.0.0.1:{detail}/")
        if open_browser:
            _open_browser(f"http://127.0.0.1:{detail}/", log)
        return 0
    if outcome == "failed":
        for port, exc in detail:
            log(f"could not listen on {args.host}:{port}: {exc}")
        span = (f"port {ports[0]}" if len(ports) == 1
                else f"ports {ports[0]}-{ports[-1]}")
        _show_error_dialog(
            f"Siege Replay Lab could not start because {span} "
            f"{'is' if len(ports) == 1 else 'are'} in use by other programs.\n\n"
            f"Close the program using {span} and try again.\n\n"
            f"Details are in the log:\n{log_path}"
        )
        return 1
    server_ref["server"] = server
    updates.relaunch_port = server.server_address[1]
    if server.server_address[1] != DEFAULT_PORT and args.port is None:
        log(f"port {DEFAULT_PORT} is in use by another program; using "
            f"{server.server_address[1]} instead")

    shown_host = args.host
    if shown_host in ("0.0.0.0", "::"):
        shown_host = "127.0.0.1"
    url = f"http://{shown_host}:{server.server_address[1]}/"
    log(f"Siege Replay Lab {app.version}{' (installed)' if frozen else ''}")
    log(f"replay root: {library.root if library.root is not None else 'not configured'}"
        f"{f' ({root_source})' if root_source else ''}")
    log(f"data: {app.data_dir}")
    log(f"parser: {library.parser}{'' if library.parser_ok else ' (missing)'}")
    log(f"UI: {ui_dir if ui_dir.is_dir() else str(ui_dir) + ' (not built)'}")
    log(f"serving {url}")
    if open_browser:
        _open_browser(url, log)
    updates.maybe_check_on_startup()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    except Exception as exc:  # noqa: BLE001 - log, then exit nonzero
        log(f"server stopped with an error: {exc}")
        log(traceback.format_exc())
        _show_error_dialog(f"Siege Replay Lab stopped with an error.\n\n"
                           f"Details are in the log:\n{log_path}")
        return 1
    finally:
        server.server_close()
        log("stopped")
        if log_handle is not None:
            try:
                log_handle.flush()
            except (OSError, ValueError):
                pass
        try:
            _stop_child_processes(library, log)
        finally:
            release_mutex()
    return 0


if __name__ == "__main__":
    # A frozen build starts decode worker processes from this same executable;
    # without this call each one would run main() and open another server.
    multiprocessing.freeze_support()
    raise SystemExit(main())
