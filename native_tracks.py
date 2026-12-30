"""Native replay tracks as a first-class, versioned source.

This module packages the verified ``research/native/extract.py`` decoder behind a
small, cache-aware contract.  It reads saved ``.rec`` files and the matching
``r6-dissect`` JSON (names, operators, teams, sites, kill feed) exactly like the
research extractor, then emits one round record per replay file:

* ``players``: name, team index, side and operator for all ten actors.
* ``tracks``: 5 Hz ``[t, x, y, z, heading|null]`` samples in metres and seconds
  since preparation started.
* ``gadgets``: inferred drone/gadget tracks (kind is a guess, ownership comes
  from the embedded player id).
* ``gadgetCandidates``: optional roster-linked points with estimated times and
  tentative labels. These carry no device lifetime or effect.
* ``breachObjects``: optional ``breach-objects/1`` lifecycles of SELMA,
  possible charge stages, batteries, Electroclaws, possible reinforcements,
  Thermite charges and generic wall charges (``wall-charge``, owner shared by
  several operators): first and resting positions, fitted times and record
  ends (never causes).
* ``plantedDefuser``: optional estimated objective-handle position from the
  snapshot stream, shown only with a clock reset and no planter identity.
* ``possibleProne``: optional separate hypothesis from bounded 3005 records on
  checked builds and unique owners, across phases and without requiring a plant.
* ``events``: kill / plant / other feedback with round-local time, HUD clock,
  phase and interpolated positions.
* ``validation``: the per-round acceptance numbers from the format spec.

A decoded match also carries match-level metadata, spatial bounds, clustered
floor bands and a match-level validation summary.  Results are cached on disk
under ``out/native`` keyed by the SHA-256 of every selected replay file plus the
decoded round metadata, so a repeat request is a file read instead of a decode.

The native channel is an alternate to imported/annotated tracks.  It never
invents line of sight or utility state; see ``coaching.LIMITS``.
"""

from __future__ import annotations

import atexit
import concurrent.futures
import contextlib
import hashlib
import json
import math
import multiprocessing
import os
import re
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

from research.native import extract as _extract  # noqa: E402
from round_outcome import previous_score_round, round_winner  # noqa: E402

SCHEMA = "native/1"
EXTRACTOR = "native_tracks/39"  # 39: round shellSwitches, unmerged shell player pawns dropped, no plant position between shells; 38: death record must sit near the last pose, shell switches are cuts, no join across a chunk header, shared ids not used for gadgets; 37: join split zstd frames, header player ids, Skopos shells, Iana body, death records; 36: calibrate header-role operator substitutions per build/layout and mark basis; 35: reject conflicting breach layouts within one lifetime; 34: wall charges and Thermite
RATES = ("5hz", "full")
PREP_SECONDS = _extract.PREP_SECONDS
ROUND_SECONDS = _extract.ROUND_SECONDS
DEFUSE_SECONDS = 45
# One gap rule for sampling, trails, interpolation and coaching: a longer jump
# between two observed samples is a gap, never a straight line.
MAX_GAP_SECONDS = 1.5
MAX_AIM_POSITION_GAP_SECONDS = _extract.MAX_AIM_POSITION_GAP_SECONDS
STILL, STEADY, HELD = _extract.STILL, _extract.STEADY, _extract.HELD
NativeDependencyError = _extract.NativeDependencyError
UnsupportedRoundClock = _extract.UnsupportedRoundClock
_CACHE_WRITES = threading.Lock()
CELL_SIZE = 2.0
DEFAULT_CACHE_DIR = _HERE / "out" / "native"

# Thresholds used by docs/research/NATIVE_FORMAT_SPEC.md section 6.
HEADING_MIN_PCT = 0.80
DISTANCE_MAX_M = 45.0
DEATH_MAX_S = 2.0

LIMITATIONS = [
    "Positions come from the native replay snapshot stream; heading comes from the pawn's "
    "body rotation or a tagged view quaternion where available.",
    "Attacker pawns are not replicated during preparation on this build, so attacker tracks begin "
    "at the action phase (about 46 s).",
    "There is no decoded line of sight, smoke/destruction state or utility state. "
    "Proximity is not proof that a trade or a kill was possible.",
    "Stance is a candidate: on build 10050079 two exact 3806/3808 pawn-record extensions report "
    "standing/crouched/prone. Raw snapshot ticks are always kept; elapsed times are exposed only when "
    "the round clock passes a conservative phase-aware check. Initial stance and gaps between "
    "transitions stay unknown, and the field supplies no eye height or rendered-pose timing.",
    "Possible prone is a separate, unverified hypothesis from bounded 3005 records on checked builds; "
    "it never overrides verified stance and stops at death, conflicting stance evidence and coverage gaps.",
    "Weapon ammunition is a recorded magazine-style counter on builds 10050079 and 10079330. One observed decrement "
    "is one shot; an upward jump is a reload or pickup. Weapon identity is not decoded and weapon "
    "ownership is inferred from prefix refs, so per-kill ammo lines can be missing or wrong for a "
    "weapon with no unique ref.",
    "Plant attribution is unreliable on this build; planter names are surfaced as reported.",
    "Floor bands are clustered from observed z values per match and are only as precise as the "
    "sampled z distribution.",
    "Tracks are downsampled to 5 Hz; event times are interpolated from clock anchors and can trail "
    "the shot by up to about one second.",
]


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_digest(path: os.PathLike[str] | str) -> str:
    """SHA-256 of a file's contents, so a cache entry follows the bytes."""
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def find_rec_files(match_dir: os.PathLike[str] | str) -> list[Path]:
    """Return every .rec in round-number order when filenames provide it."""
    directory = Path(match_dir)
    if not directory.is_dir():
        raise ValueError(f"match folder is not a directory: {directory}")
    return sorted((p for p in directory.iterdir() if p.is_file() and p.suffix.lower() == ".rec"),
                  key=rec_sort_key)


def _filename_round(path):
    match = re.search(r"(?:^|-)r(\d+)\.rec$", Path(path).name, re.I)
    return int(match[1]) if match else None


def rec_sort_key(path):
    number = _filename_round(path)
    return number is None, number or 0, Path(path).name.casefold()


def round_number(raw, path=None, fallback=None):
    if raw.get("roundNumber") is not None:
        return int(raw["roundNumber"]) + 1
    return (_filename_round(path) if path is not None else None) or fallback


def _map_label(rounds_json: Sequence[Mapping[str, Any]]) -> str | None:
    for raw in rounds_json:
        value = raw.get("map")
        if isinstance(value, Mapping):
            text = value.get("name")
        else:
            text = value
        if isinstance(text, str) and text.strip():
            return text.strip()
    return None


_MAP_ID_GUESSES = {
    "436375283234": ("Coastline", "coastline", "bomb sites"),
    "441408792952": ("Kanal", "kanal", "bomb sites"),
    "434715462383": ("Oregon", "oregon", "bomb sites"),
    # Quick Match names no bomb site; the recording player named this map.
    "447445273533": ("Stadium Alpha", "stadiumalpha", "player label"),
    # Build Y11S4: the recording player named this Outback; its sites (Laundry,
    # Piano Room, Party Room, Office, Green/Red Bedroom) agree.
    "441825219764": ("Outback", "outback", "player label"),
    # Build Y11S4: "2F Aviator Room, 2F Games Room" (Aviator Room is Villa-only).
    "409325881472": ("Villa", "villa", "bomb sites"),
    # Public league builds 9883691 and 9901603, including Commander's Office.
    "398899676157": ("Fortress", "fortress", "bomb sites"),
}
_MAP_SITE_HINTS = (
    (re.compile(r"hookah lounge|billiards room|penthouse.*theater|service entrance", re.I),
     "Coastline", "coastline"),
)


def _map_guess(rounds_json: Sequence[Mapping[str, Any]]) -> dict | None:
    """Name a map from its bomb sites when r6-dissect leaves only an id."""
    label = _map_label(rounds_json)
    if label:
        match = re.fullmatch(r"Map\((\d+)\)", label)
        if match:
            known = _MAP_ID_GUESSES.get(match.group(1))
            if known:
                return {"name": known[0], "slug": known[1], "source": known[2]}
        else:
            return None
    sites = " · ".join(str(raw.get("site") or "") for raw in rounds_json)
    for pattern, name, slug in _MAP_SITE_HINTS:
        if pattern.search(sites):
            return {"name": name, "slug": slug, "source": "bomb sites"}
    return None


def _version_label(rounds_json: Sequence[Mapping[str, Any]]) -> str | None:
    for raw in rounds_json:
        version, code = raw.get("gameVersion"), raw.get("codeVersion")
        if isinstance(version, str) and version.strip():
            return f"{version.strip()} (code {code})" if code is not None else version.strip()
    return None


def recording_player(rounds_json: Sequence[Mapping[str, Any]]) -> Mapping[str, Any] | None:
    for header, field in (("recordingProfileID", "profileID"), ("recordingPlayerID", "id")):
        for raw in reversed(rounds_json):
            identifier = raw.get(header)
            if identifier:
                for player in raw.get("players") or []:
                    if isinstance(player, Mapping) and player.get(field) == identifier:
                        return player
    return None


def _top_players(rounds_json: Sequence[Mapping[str, Any]], recorder: str | None) -> list[dict]:
    seen: set[str] = set()
    players: list[dict] = []
    for raw in reversed(rounds_json):
        for player in raw.get("players") or []:
            name = player.get("username")
            if not isinstance(name, str) or name in seen:
                continue
            seen.add(name)
            players.append({
                "name": name,
                "profileId": player.get("profileID") or None,
                "team": player.get("teamIndex"),
                "isRecorder": name == recorder,
            })
    return players


def cache_key(
    files: Sequence[Mapping[str, Any]],
    rounds_stamp: str,
    variant: str = "",
) -> str:
    """Stable key over every file hash plus the decoded round metadata.

    ``variant`` folds in anything else that changes the output (extractor
    version, track rate) so a stale or differently sampled cache is never served.
    """
    digest = hashlib.sha256()
    digest.update(rounds_stamp.encode("utf-8"))
    if variant:
        digest.update(b"")
        digest.update(variant.encode("utf-8"))
    for item in files:
        digest.update(b"\x00")
        digest.update(str(item["name"]).casefold().encode("utf-8"))
        digest.update(b"\x00")
        digest.update(str(item["sha256"]).encode("ascii"))
    return digest.hexdigest()


def _fingerprints(recs: Sequence[Path]) -> list[dict]:
    out = []
    for path in recs:
        out.append({
            "name": path.name,
            "size": path.stat().st_size,
            "sha256": file_digest(path),
        })
    return out


def _rounds_stamp(rounds_json: Sequence[Mapping[str, Any]]) -> str:
    text = json.dumps(list(rounds_json), sort_keys=True, default=str, separators=(",", ":"))
    return _sha256_bytes(text.encode("utf-8"))


def _assign_winners(rounds: list[dict], rounds_json: Sequence[Mapping[str, Any]]) -> None:
    for round_record, raw in zip(rounds, rounds_json, strict=True):
        round_record["winner"] = round_winner(raw, previous_score_round(raw, rounds_json))


def _match_meta(rounds_json: Sequence[Mapping[str, Any]], recorder: str | None) -> dict:
    last = rounds_json[-1]
    teams = last.get("teams") or []
    if recorder is not None:
        recorder_team = None
        for player in last.get("players") or []:
            if player.get("username") == recorder:
                recorder_team = player.get("teamIndex")
                break
    else:
        recorder_team = None
    if not isinstance(recorder_team, int) or recorder_team not in (0, 1):
        recorder_team = 1
    final = [int(team.get("score", 0) or 0) for team in teams]
    while len(final) < 2:
        final.append(0)
    other = 1 - recorder_team
    return {
        "id": last.get("matchID"),
        "map": _map_label(rounds_json),
        "map_guess": _map_guess(rounds_json),
        "version": _version_label(rounds_json),
        "recordingPlayer": recorder,
        "finalScore": {
            "us": final[recorder_team] if recorder_team < len(final) else 0,
            "them": final[other] if other < len(final) else 0,
        },
        "teamNames": [team.get("name") for team in teams],
    }


def recorded_rows(round_record: Mapping[str, Any], name: str) -> list:
    """A player's rows without added rows.

    Floor bands, the defender footprint and map fitting count rows, so a player
    holding one spot for a minute must not outweigh the places others walked.
    """
    rows = round_record.get("tracks", {}).get(name) or []
    return [row for row in rows if not any(value in (STILL, HELD) for value in row[5:7])]


def _bounds(rounds: Sequence[dict]) -> dict:
    zs: list[float] = []
    xs: list[float] = []
    ys: list[float] = []
    for round_record in rounds:
        for name in round_record.get("tracks", {}):
            for sample in recorded_rows(round_record, name):
                if len(sample) < 4 or (len(sample) >= 7 and not sample[6]):
                    continue
                xs.append(float(sample[1]))
                ys.append(float(sample[2]))
                zs.append(float(sample[3]))
    return {
        "x": [round(min(xs), 1), round(max(xs), 1)] if xs else [0, 0],
        "y": [round(min(ys), 1), round(max(ys), 1)] if ys else [0, 0],
        "floors": _extract.cluster_floors(zs),
    }


def floor_for_z(z: float | None, floors: Sequence[Mapping[str, Any]]) -> str | None:
    if z is None or not math.isfinite(float(z)):
        return None
    for band in floors:
        try:
            low, high = float(band["zMin"]), float(band["zMax"])
        except (KeyError, TypeError, ValueError):
            continue
        if low <= float(z) <= high:
            return str(band.get("name"))
    return None


def cell_of(x: float, y: float, size: float = CELL_SIZE) -> tuple[int, int]:
    return (math.floor(x / size), math.floor(y / size))


def build_footprint(
    rounds: Sequence[Mapping[str, Any]],
    floors: Sequence[Mapping[str, Any]],
    size: float = CELL_SIZE,
) -> list[dict]:
    """Cells occupied by defenders during preparation, across all rounds.

    The replay does not carry a building mesh, so this observed footprint is the
    only honest base for "inside the building".  ``Outside`` cells are dropped:
    a defender briefly stepping outside would otherwise make an attacker spawn
    read as an entry.
    """
    cells: dict[tuple[str, int, int], int] = {}
    for round_record in rounds:
        defenders = {
            player.get("name")
            for player in round_record.get("players", [])
            if player.get("side") == "Defense"
        }
        for name in defenders:
            for sample in recorded_rows(round_record, name):
                if (len(sample) < 4 or (len(sample) >= 7 and not sample[6])
                        or float(sample[0]) > PREP_SECONDS):
                    continue
                floor = floor_for_z(float(sample[3]), floors)
                if floor is None or floor == "Outside":
                    continue
                cx, cy = cell_of(float(sample[1]), float(sample[2]), size)
                cells[(floor, cx, cy)] = cells.get((floor, cx, cy), 0) + 1
    out = []
    for (floor, cx, cy), count in sorted(cells.items()):
        out.append({
            "floor": floor,
            "cx": cx,
            "cy": cy,
            "x": round(cx * size + size / 2.0, 2),
            "y": round(cy * size + size / 2.0, 2),
            "count": count,
        })
    return out


def validate_round(round_record: Mapping[str, Any]) -> dict:
    """Return one round's validation record with explicit checks."""
    raw = round_record.get("validation") or {}
    checks = []

    def check(name: str, value, threshold, passed: bool, detail: str) -> None:
        checks.append({
            "name": name,
            "value": value,
            "threshold": threshold,
            "pass": bool(passed),
            "detail": detail,
        })

    pawns = raw.get("pawnsMapped")
    expected = raw.get("pawnsExpected", 10)
    missing = ", ".join(raw.get("pawnsMissing") or [])
    check(
        "ten_pawns_mapped",
        pawns,
        expected,
        isinstance(pawns, (int, float)) and pawns == expected and expected > 0,
        f"pawn mapping {pawns if pawns is not None else 'unknown'}/{expected}" + (f"; missing {missing}" if missing else ""),
    )
    roster, roster_expected = raw.get("rosterSize"), raw.get("rosterExpected")
    if isinstance(roster, int) and isinstance(roster_expected, int):
        handles, strangers = raw.get("pawnHandles"), raw.get("feedStrangers") or []
        # A short header passes only when the stream agrees: as many pawn
        # entities as listed players (a genuine 4v5 after a disconnect) and no
        # kill-feed name outside the roster.
        short_but_consistent = handles == roster and not strangers
        note = f"; {handles} pawns in the stream" if handles is not None else ""
        if strangers:
            note += "; feed names outside the roster: " + ", ".join(strangers)
        if roster >= roster_expected:
            detail_text = f"roster {roster}/{roster_expected}"
        elif short_but_consistent:
            detail_text = f"roster {roster}/{roster_expected}: short team, header matches the {handles} pawns in the stream"
        else:
            detail_text = f"roster-incomplete: {roster}/{roster_expected} players in the round header{note}"
        check("roster_complete", roster, roster_expected,
              roster >= roster_expected or short_but_consistent, detail_text)
    events = round_record.get("events")
    kills_known = isinstance(events, list)
    kills = [
        event for event in events or []
        if isinstance(event, dict) and event.get("type") in ("kill", "death")
    ]
    no_kills = kills_known and len(kills) == 0
    counts = raw.get("counts") or {}

    def detail(label, key, value):
        ok, n = counts.get(key, (None, None))
        summary = f"{label} {ok}/{n}" if n is not None else f"{label}: {value}"
        failures = (raw.get("failures") or {}).get(key) or []
        return summary + ("; " + "; ".join(failures) if failures else "")

    deaths = raw.get("deathsWithin2s")
    check(
        "victims_stop_within_2s",
        deaths,
        1.0,
        no_kills or (isinstance(deaths, (int, float)) and deaths >= 1.0),
        "No kill events, so there is no victim track to check."
        if no_kills else detail("deaths within 2 s", "death", deaths),
    )
    distance = raw.get("killsUnder45m")
    check(
        "kills_under_45m",
        distance,
        1.0,
        no_kills or counts.get("distance") == [0, 0]
        or (isinstance(distance, (int, float)) and distance >= 1.0),
        "No opposing kill with a live killer and two positions to check."
        if no_kills or counts.get("distance") == [0, 0] else detail("distances under 45 m", "distance", distance),
    )
    heading = raw.get("headingWithin30Pct")
    check(
        "heading_within_30deg",
        heading,
        HEADING_MIN_PCT,
        no_kills or heading is None
        or (isinstance(heading, (int, float)) and heading >= HEADING_MIN_PCT),
        "No kill events or no valid yaw, so the heading check has no eligible sample."
        if no_kills or heading is None
        else detail("fresh headings within 30°", "heading", heading),
    )
    return {"checks": checks, "pass": all(item["pass"] for item in checks)}


def validation_summary(rounds: Sequence[Mapping[str, Any]]) -> dict:
    """Match-level validation: every check passes for every decoded round."""
    per_round = []
    totals: dict[str, list[float]] = {}
    for round_record in rounds:
        result = validate_round(round_record)
        per_round.append({
            "round": round_record.get("number"),
            "pass": result["pass"],
            "checks": result["checks"],
        })
        for check in result["checks"]:
            value = check.get("value")
            if isinstance(value, (int, float)):
                totals.setdefault(check["name"], []).append(float(value))
    summary = {}
    for name, values in totals.items():
        summary[name] = {
            "min": round(min(values), 4),
            "max": round(max(values), 4),
        }
    passed = sum(item["pass"] for item in per_round)
    status = "unvalidated" if not passed else "validated" if passed == len(per_round) else "partial"
    return {
        "status": status,
        "excludedRounds": [item["round"] for item in per_round if not item["pass"]],
        "reasons": {str(item["round"]): [c["detail"] for c in item["checks"] if not c["pass"]]
                    for item in per_round if not item["pass"]},
        "thresholds": {
            "ten_pawns_mapped": 10,
            "roster_complete": 10,
            "victims_stop_within_2s": 1.0,
            "kills_under_45m": 1.0,
            "heading_within_30deg": HEADING_MIN_PCT,
        },
        "summary": summary,
        "rounds": per_round,
    }


def _caveats() -> list[str]:
    return list(LIMITATIONS)


# ---------------------------------------------------------------- parallel decode

DECODE_WORKERS_ENV = "SRL_DECODE_WORKERS"
# Below this much replay data the process start-up costs more than it saves
# (and unit tests with tiny fixtures keep the plain sequential path).
PARALLEL_MIN_BYTES = 4 * 1024 * 1024
MAX_DECODE_WORKERS = 4  # each worker holds one ~64 MB decompressed stream plus its tables
SHUTDOWN_WAIT_SECONDS = 5.0  # for running rounds to finish before their worker is killed
_POOL: concurrent.futures.ProcessPoolExecutor | None = None
_POOL_WORKERS = 0
_POOL_LOCK = threading.Lock()
_LOCAL = threading.local()
_CLOSING = False  # set for good by shutdown_pool; guarded by _POOL_LOCK


class AppClosing(RuntimeError):
    """The app is closing, so no worker process may be started."""


def _refuse_if_closing() -> None:
    if _CLOSING:
        raise AppClosing("Siege Replay Lab is closing")


def is_closing() -> bool:
    return _CLOSING


def begin_close() -> None:
    """Refuse new pools and jobs from now on. Waits for a submission in progress."""
    global _CLOSING
    with _POOL_LOCK:
        _CLOSING = True


def reopen() -> None:
    """Accept pool work again, for tests that run the app's shutdown in-process."""
    global _CLOSING
    with _POOL_LOCK:
        _CLOSING = False


@contextlib.contextmanager
def sequential_decode():
    """Keep the calling thread's decodes in this process.

    Used by background work that can run while the game is being played.
    """
    previous = getattr(_LOCAL, "sequential", False)
    _LOCAL.sequential = True
    try:
        yield
    finally:
        _LOCAL.sequential = previous


def decode_workers() -> int:
    """Worker processes for decoding the rounds of one match; ``1`` means in-process.

    ``SRL_DECODE_WORKERS`` overrides (``0``/``1`` turn the pool off). The default
    leaves cores free for the rest of the app: at most ``MAX_DECODE_WORKERS``
    and no more than half the logical CPUs.
    """
    if getattr(_LOCAL, "sequential", False):
        return 1
    raw = os.environ.get(DECODE_WORKERS_ENV)
    if raw is not None:
        try:
            return max(1, min(int(raw), 16))
        except ValueError:
            return 1
    return max(1, min(MAX_DECODE_WORKERS, (os.cpu_count() or 1) // 2))


def _exit_with_parent() -> None:
    """Worker initializer: leave when the process that started the pool is gone.

    A killed app must not leave decode workers behind holding its executable.
    """
    parent = multiprocessing.parent_process()
    if parent is None:
        return

    def watch():
        parent.join()
        os._exit(1)

    threading.Thread(target=watch, name="srl-parent-watch", daemon=True).start()


def _decode_round_worker(rec_path, round_json, number, caveats, full):
    return _extract.process_round(rec_path, round_json, number, caveats, full=full)


def _shutdown_pool(expected=None, *, wait: bool = False, cancel_futures: bool = True) -> None:
    """Shut down the global pool, or only ``expected`` if it was already replaced.

    A late failure from an old pool must never discard a newer pool installed by
    another call. Normal worker-count replacement does not cancel the old pool's
    pending futures; only an explicit discard of the current broken pool does.
    """
    global _POOL, _POOL_WORKERS
    with _POOL_LOCK:
        if expected is None or _POOL is expected:
            pool, _POOL = _POOL, None
            _POOL_WORKERS = 0
            current = True
        else:
            pool = expected
            current = False
    if pool is not None:
        pool.shutdown(wait=wait, cancel_futures=cancel_futures and current)


def shutdown_pool(timeout: float = SHUTDOWN_WAIT_SECONDS) -> int:
    """Close the pool for good and stop every decode worker.

    The app calls this before it releases its instance mutex: the workers run
    from its executable, which an update installer is about to replace. No
    pool or job is accepted afterwards. Queued rounds are cancelled, running
    ones get ``timeout`` seconds, then their worker is killed. Returns the
    number of workers still alive, normally 0.
    """
    begin_close()
    _shutdown_pool(wait=False)
    # Every multiprocessing child of the app is a decode worker. This also
    # covers workers of replaced or discarded pools, which _POOL has dropped.
    workers = multiprocessing.active_children()
    deadline = time.monotonic() + timeout
    for worker in workers:
        worker.join(max(0.0, deadline - time.monotonic()))
    for worker in workers:
        if worker.is_alive():
            try:
                worker.kill()
            except OSError:  # one refusal must not skip the other workers
                pass
    for worker in workers:
        worker.join(SHUTDOWN_WAIT_SECONDS)
    return _still_alive(workers)


def _still_alive(workers, settle: float = SHUTDOWN_WAIT_SECONDS) -> int:
    """How many ``workers`` still run, allowing for a late exit status.

    The executor's own thread may collect a killed worker at the same moment,
    and on POSIX that worker reads as alive until the thread records its exit.
    """
    deadline = time.monotonic() + settle
    while (alive := sum(worker.is_alive() for worker in workers)) and time.monotonic() < deadline:
        time.sleep(0.02)
    return alive


def _discard_pool(pool) -> None:
    """Drop ``pool`` without touching a newer global pool or other callers' work."""
    if pool is None:
        return
    global _POOL, _POOL_WORKERS
    with _POOL_LOCK:
        current = _POOL is pool
        if current:
            _POOL = None
            _POOL_WORKERS = 0
    pool.shutdown(wait=False, cancel_futures=False)


def _get_pool(workers: int, info: dict | None = None) -> concurrent.futures.ProcessPoolExecutor:
    """One long-lived spawn pool, so the interpreter start-up is paid once per run.

    The pool is sized by the configured worker count, not by the number of
    rounds in one call, so overlapping matches share it instead of replacing it.
    """
    global _POOL, _POOL_WORKERS
    with _POOL_LOCK:
        _refuse_if_closing()
        if _POOL is None or _POOL_WORKERS != workers:
            old = _POOL
            _POOL = concurrent.futures.ProcessPoolExecutor(
                max_workers=workers, mp_context=multiprocessing.get_context("spawn"),
                initializer=_exit_with_parent)
            _POOL_WORKERS = workers
            if info is not None:
                info["pool_launch"] = True
                info["pool_workers"] = workers
            if old is not None:
                old.shutdown(wait=False, cancel_futures=False)
            else:
                atexit.register(_shutdown_pool)
        elif info is not None:
            info["pool_launch"] = False
            info["pool_workers"] = _POOL_WORKERS
        return _POOL


def _submit(pool, job) -> concurrent.futures.Future:
    # A submission is what starts spawn workers, and the caller may have taken
    # the pool before the app began to close.
    with _POOL_LOCK:
        _refuse_if_closing()
        return pool.submit(_decode_round_worker, *job)


def _decode_in_pool(jobs, workers, info: dict | None = None):
    """Decode ``jobs`` (argument tuples) in order on the pool.

    Returns ``None`` when the pool itself is unusable so the caller can decode in
    this process instead. A decoder exception is re-raised unchanged, for the
    first failing round in file order, exactly like the sequential loop.

    Pool-creation/submission exceptions fall back to the caller. On result
    retrieval only ``BrokenExecutor`` and ``CancelledError`` fall back; any
    other exception from a worker is treated as a decoder error and propagated.
    Once the app is closing, ``AppClosing`` is raised instead of any fallback.
    """
    info = {} if info is None else info
    info.setdefault("pool_entered", False)
    info.setdefault("pool_fallback", False)
    pool = None
    pending = []
    try:
        pool = _get_pool(workers, info)
        for job in jobs:
            pending.append(_submit(pool, job))
            info["pool_entered"] = True
            info["jobs_submitted"] = len(pending)
    except Exception as exc:  # noqa: BLE001 - pool creation/submission fallback
        for future in pending:
            future.cancel()
        _refuse_if_closing()
        if pool is not None and isinstance(
                exc, (OSError, RuntimeError, ImportError, concurrent.futures.BrokenExecutor)):
            _discard_pool(pool)
        info["pool_fallback"] = True
        info["fallback_reason"] = type(exc).__name__
        info["fallback_detail"] = " ".join(str(exc).split())
        return None
    results = []
    try:
        for future in pending:
            results.append(future.result())
            info["jobs_completed"] = len(results)
    except (concurrent.futures.BrokenExecutor, concurrent.futures.CancelledError) as exc:
        _refuse_if_closing()
        info["pool_fallback"] = True
        info["fallback_reason"] = type(exc).__name__
        info["fallback_detail"] = " ".join(str(exc).split())
        _discard_pool(pool)
        return None
    finally:
        for future in pending:
            future.cancel()
    return results


def _log_pool_fallback(info: Mapping[str, Any]) -> None:
    # The installed app points stderr at its log file.
    reason = ": ".join(filter(None, (info.get("fallback_reason"), info.get("fallback_detail"))))
    try:
        print(f"native decode: process pool unavailable ({reason}); decoding rounds in this process",
              file=sys.stderr, flush=True)
    except (OSError, ValueError):
        pass


def build_payload(
    match_dir: os.PathLike[str] | str,
    rounds_json: Sequence[Mapping[str, Any]],
    *,
    cache_dir: os.PathLike[str] | str | None = None,
    match_id: str | None = None,
    match_name: str | None = None,
    decode_rounds: Iterable | None = None,
    rate: str = "5hz",
    round_pairs: Sequence[tuple[Path, Mapping[str, Any]]] | None = None,
    stats: dict | None = None,
) -> dict:
    """Decode (or load) one match folder and return the native payload.

    ``decode_rounds`` is the injectable seam used by tests: a callable
    ``(rec_path, round_json, number, caveats) -> round_record``.  It defaults to
    the verified extractor.

    ``rate="5hz"`` (default) resamples tracks to 5 Hz for map playback.
    ``rate="full"`` keeps every native pose and yaw sample with 3-decimal times.
    Each row adds yaw record type, a flag for observed (rather than interpolated)
    position, and observed tagged view pitch in degrees or null after the five standard fields.
    Extracted rounds also carry ``rotationOnly``: yaw/pitch ticks without
    position support, kept outside ``tracks``.
    A custom ``decode_rounds`` is called with
    ``full=True`` in that mode.

    The default decoder spreads the rounds of a large match over worker
    processes (see ``decode_workers``); the payload is the same either way. When
    ``stats`` is given it is filled with the path taken: ``mode`` (``cache``,
    ``sequential``, ``pool`` or ``pool_fallback``), ``guard``, ``pool_entered``,
    ``pool_launch``/``pool_reused``, requested workers and job counts.
    """
    if rate not in RATES:
        raise ValueError(f"rate must be one of {RATES}")
    full = rate == "full"
    directory = Path(match_dir)
    base_decoder = decode_rounds or _extract.process_round
    if full:
        def round_decoder(rec_path, round_json, number, caveats):
            return base_decoder(rec_path, round_json, number, caveats, full=True)
    else:
        round_decoder = base_decoder
    if round_pairs is None:
        recs = find_rec_files(directory)
        if len(rounds_json) != len(recs):
            raise ValueError(f"{len(recs)} replay files but {len(rounds_json)} decoded round records")
        round_pairs = list(zip(recs, rounds_json, strict=True))
    else:
        round_pairs = list(round_pairs)
    recs = [Path(path) for path, _ in round_pairs]
    if not recs:
        raise ValueError(f"no .rec files found in {directory}")
    rounds_json = [raw for _, raw in round_pairs]

    fingerprints = _fingerprints(recs)
    # Only full-rate payloads carry ``rotationOnly``. Revising its schema here
    # rebuilds them without changing EXTRACTOR, which would also rebuild every
    # 5 Hz cache and mark every Aim match for re-import.
    variant = f"{EXTRACTOR}|{rate}|{_extract.ROTATION_ONLY_SCHEMA}" if full else f"{EXTRACTOR}|{rate}"
    key = cache_key(fingerprints, _rounds_stamp(rounds_json), variant)
    cache_root = Path(cache_dir) if cache_dir is not None else DEFAULT_CACHE_DIR
    cache_root.mkdir(parents=True, exist_ok=True)
    slug = match_id or key[:16]
    cache_path = cache_root / (f"{slug}-full-{key[:24]}.json" if full else f"{slug}-{key[:24]}.json")

    if cache_path.is_file():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            cached = None
        if isinstance(cached, dict) and cached.get("cacheKey") == key:
            # Early /35 caches double-encoded Goyo's label, which is also the
            # icon lookup key. Repair only that display field on read.
            for row in cached.get("rounds", []):
                for point in row.get("gadgetCandidates") or ():
                    if point.get("operator") == "Goyo" and point.get("label") == "Volc\xc3\xa1n?":
                        point["label"] = "Volcán?"
            cached["cached"] = True
            if stats is not None:
                requested = decode_workers() if decode_rounds is None else 1
                stats.clear()
                stats.update({
                    "mode": "cache", "guard": "cache_hit", "cache_hit": True,
                    "rounds": len(recs), "bytes": sum(item["size"] for item in fingerprints),
                    "workers_requested": requested, "workers_configured": requested,
                    "pool_entered": False, "pool_fallback": False, "pool_launch": False,
                    "pool_reused": False, "jobs_submitted": 0, "jobs_completed": 0,
                })
            return cached

    decoded: list[dict] | None = None
    workers = decode_workers() if decode_rounds is None else 1
    total_bytes = sum(item["size"] for item in fingerprints)
    if decode_rounds is not None:
        guard = "custom_decoder"
    elif workers <= 1:
        guard = "workers"
    elif len(recs) <= 1:
        guard = "single_round"
    elif total_bytes < PARALLEL_MIN_BYTES:
        guard = "below_min_bytes"
    else:
        guard = "eligible"
    info = {} if stats is None else stats
    info.clear()
    info.update({
        "mode": "sequential", "guard": guard, "cache_hit": False,
        "rounds": len(recs), "bytes": total_bytes,
        "workers_requested": workers, "workers_configured": workers,
        "pool_entered": False, "pool_fallback": False, "pool_launch": False,
        "pool_reused": False, "jobs_submitted": 0, "jobs_completed": 0,
    })
    if guard == "eligible":
        decoded = _decode_in_pool(
            [(str(rec_path), raw, round_number(raw, rec_path, index + 1), _caveats(), full)
             for index, (rec_path, raw) in enumerate(zip(recs, rounds_json, strict=True))],
            workers, info)
        if decoded is None:
            info["mode"] = "pool_fallback"
            _log_pool_fallback(info)
        else:
            info["mode"] = "pool"
            info["pool_reused"] = not info.get("pool_launch", False)
    if decoded is None:
        decoded = []
        for index, (rec_path, raw) in enumerate(zip(recs, rounds_json, strict=True)):
            decoded.append(round_decoder(rec_path, raw, round_number(raw, rec_path, index + 1), _caveats()))

    if full:
        # z samples are only needed by the research CLI; at full rate they are large.
        for round_record in decoded:
            round_record.pop("_z_samples", None)
    _assign_winners(decoded, rounds_json)
    recording = recording_player(rounds_json) or {}
    recorder = recording.get("username")
    match = _match_meta(rounds_json, recorder)
    match["recordingProfileId"] = recording.get("profileID") or None
    if match_id:
        match["key"] = match_id
    if match_name:
        match["name"] = match_name

    bounds = _bounds(decoded)
    footprint = build_footprint(decoded, bounds["floors"])
    validation = validation_summary(decoded)

    payload = {
        "schema": SCHEMA,
        "extractor": EXTRACTOR,
        "source": "native replay (.rec) — verified snapshot stream",
        "match": match,
        "players": _top_players(rounds_json, recorder),
        "rounds": decoded,
        "bounds": bounds,
        "footprint": footprint,
        "validation": validation,
        "coverage": {
            "positions": True,
            "heading": True,
            "pitch": full and any(sample[7] is not None for rnd in decoded
                                  for track in rnd.get("tracks", {}).values()
                                  for sample in track if len(sample) > 7),
            # `pitch` describes the per-sample pitch column, which only the full
            # rate carries. `shotPitch` says at least one shot row has a pitch
            # reading; it holds at 5 Hz too (the pitch scan feeds shotPositions).
            "shotPitch": any(shot.get("pitch") is not None for rnd in decoded
                             for shot in rnd.get("shotPositions") or []),
            "health": any(rnd.get("health") for rnd in decoded),
            "ammo": any(rnd.get("ammo") for rnd in decoded),
            "stance": any(rnd.get("stance") for rnd in decoded),
            "visibility": False,
            "utility": False,
            "lineOfSight": False,
        },
        "provenance": {
            "source": "native replay (.rec), r6-dissect header/event join",
            "format": "dissect snapshot stream (see docs/research/NATIVE_FORMAT_SPEC.md)",
            "extractor": EXTRACTOR,
            "files": [item["name"] for item in fingerprints],
            "fileHashes": {item["name"]: item["sha256"] for item in fingerprints},
            "roundMetadataHash": _rounds_stamp(rounds_json),
            "builtAt": datetime.now(timezone.utc).isoformat(),
            "matchId": match.get("id"),
            "matchName": match_name,
        },
        "caveats": _caveats() if not full else [
            *_caveats()[:-1],
            "Tracks keep native poses and observed rotations; heading and pitch gaps remain null. "
            "Positions at rotation-only ticks are interpolated inside a valid pose span. Event times "
            "can trail the shot by up to about one second.",
            "View pitch is available only for verified tagged rotation samples on builds 10050079 and 10079330.",
        ],
        "cacheKey": key,
        "cached": False,
    }

    if full:
        payload["trackRate"] = "full"

    temp = None
    try:
        # ``json.dump`` streams through the pure-Python encoder; one ``dumps``
        # call uses the C encoder and writes the same text.
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=cache_root, delete=False) as handle:
            temp = Path(handle.name)
            handle.write(text)
        with _CACHE_WRITES:
            os.replace(temp, cache_path)
            if full and match_id:
                for old in cache_root.glob(f"{slug}-full-*.json"):
                    if old != cache_path:
                        old.unlink(missing_ok=True)
    except OSError:
        # A read-only project folder still yields a usable in-memory payload.
        pass
    finally:
        if temp is not None:
            try:
                temp.unlink(missing_ok=True)
            except OSError:
                pass
    return payload


def clock_label(elapsed: float | None, plant_t: float | None = None) -> str | None:
    """HUD-style label for a round-local second.

    Preparation counts down from 0:45, the action phase from 3:00.  A plant
    resets the displayed clock to the 0:45 defuse countdown, so every consumer
    passes the plant time to get the same phase-aware clock as the game HUD.
    """
    if elapsed is None or not math.isfinite(float(elapsed)):
        return None
    t = float(elapsed)
    if t < PREP_SECONDS:
        remaining = max(0.0, PREP_SECONDS - t)
        return fmt_seconds(remaining)
    if plant_t is not None and math.isfinite(float(plant_t)) and t >= float(plant_t):
        return fmt_seconds(max(0.0, DEFUSE_SECONDS - (t - float(plant_t))))
    if t <= ROUND_SECONDS:
        return fmt_seconds(ROUND_SECONDS - t)
    return fmt_seconds(0)


def fmt_seconds(value: float) -> str:
    seconds = max(0, int(round(value)))
    return f"{seconds // 60}:{seconds % 60:02d}"


def split_payload(payload: Mapping[str, Any], round_number: int | None = None) -> dict:
    """Return a copy with an optional active round selected (all rounds stay)."""
    out = dict(payload)
    if round_number is not None:
        out["activeRound"] = round_number
        out["active"] = next(
            (round_record for round_record in payload.get("rounds", [])
             if round_record.get("number") == round_number),
            None,
        )
    return out


__all__ = [
    "CELL_SIZE",
    "DEFAULT_CACHE_DIR",
    "DEFUSE_SECONDS",
    "EXTRACTOR",
    "LIMITATIONS",
    "MAX_GAP_SECONDS",
    "SCHEMA",
    "build_footprint",
    "build_payload",
    "cache_key",
    "cell_of",
    "clock_label",
    "file_digest",
    "find_rec_files",
    "floor_for_z",
    "fmt_seconds",
    "split_payload",
    "validate_round",
    "validation_summary",
]
