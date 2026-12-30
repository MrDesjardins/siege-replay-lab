"""Candidate dense clock for one saved round, on the builds ``builds.READERS`` lists.

The header of a .rec carries a table of (tick, seconds). The tail after the
snapshots carries bounded groups that pair a tick with the countdown in
milliseconds. This module joins the two. It does not replace the playback clock:
production timing still comes from extract.clock_fit, and nothing here has been
checked against video. See docs/research/TICK_CLOCK.md for the interface and
evidence.

Every result is JSON-serialisable. No file paths, player names or profile IDs are
returned. A lookup that cannot be supported says why and leaves values null.
"""

from bisect import bisect_left, bisect_right
import hashlib
import math
import os
from statistics import median
import struct

from clock_sync import OK, UNKNOWN

from . import builds as gates, extract, player_health as hp


VERSION = 2
SIGNATURE = b"dissect\0"
FIELD_COUNT_OFFSET = 35  # observed on the accepted builds
CUSTOM_MATCH_TYPES = frozenset({3, 4})

# Bounds for hostile or damaged input.
MAX_FILE_BYTES = 256 * 1024 * 1024
MAX_STREAM_BYTES = 512 * 1024 * 1024
MAX_HEADER_BYTES = 1024 * 1024  # the key/value section, all tokens together
MAX_TOKEN_BYTES = 65536
MAX_FIELDS = 4096
MAX_ROWS = 2_000_000
MAX_SEGMENTS = 256  # the saved library has at most three per round

# Segment rules.
MAX_ORIGIN_DRIFT_S = 0.5  # further than this from the segment origin starts a new one
ORIGIN_WINDOW = 30  # groups that fix a segment's reference origin
MIN_SEGMENT_GROUPS = 30
# A first 45 s window is prep only if it began this close to the start of the table.
# Saved preps began between -0.50 and +0.07 table seconds.
PREP_ORIGIN_TOLERANCE_S = 1.0
MAX_GROUP_GAP_S = extract.MAX_GAP_SECONDS  # ticks inside a longer hole stay unknown

# First observed countdown of a segment, in milliseconds.
PREP_START_MS = (44_000, 45_000)
ACTION_START_MS = (179_000, 180_000)
CUSTOM_START_MS = (1_700_000, 1_800_000)
SHORT_START_MS = 1_500
PHASE_SECONDS = {"prep": extract.PREP_SECONDS, "action": extract.ACTION_SECONDS,
                 "reset": extract.DEFUSE_SECONDS}

# Header keys that carry no player or profile identity. Anything else is dropped.
METADATA_KEYS = frozenset({
    "additionaltags", "code", "datetime", "endtime", "gamemodeid", "gmsetting", "id",
    "matchresult", "matchtype", "maxnbplayersperteam", "overtimeroundnumber",
    "playlistcategory", "roundnumber", "roundspermatch", "roundspermatchovertime",
    "startingteamscore0", "startingteamscore1", "starttime", "teamscore0",
    "teamscore1", "version", "worldid",
})
INTEGER_FIELDS = {
    "matchType": "matchtype", "roundNumberRaw": "roundnumber",
    "roundsPerMatch": "roundspermatch", "roundsPerMatchOvertime": "roundspermatchovertime",
    "overtimeRoundNumber": "overtimeroundnumber", "matchResult": "matchresult",
    "maxPlayersPerTeam": "maxnbplayersperteam", "startingTeamScore0": "startingteamscore0",
    "startingTeamScore1": "startingteamscore1", "teamScore0": "teamscore0",
    "teamScore1": "teamscore1", "startTimeMs": "starttime", "endTimeMs": "endtime",
    "gameModeId": "gamemodeid", "worldId": "worldid", "playlistCategory": "playlistcategory",
}
TEXT_FIELDS = {"matchId": "id", "datetime": "datetime", "gameVersion": "version"}


class _Rejected(Exception):
    pass


# ---------------------------------------------------------------- header


def read_header(path):
    """Return (info, table). ``table`` is None when ``info['status']`` is unknown.

    ``table[tick]`` is seconds from the start of the file, not of the round.
    ``info['fields']`` keeps allowlisted header entries in file order, repeats
    included. ``info['metadata']['matchId']`` and ``perspectiveKey`` identify a
    match and a recording player: keep them out of logs and tracked files.
    """
    info = _blank_info()
    try:
        with open(path, "rb") as replay:
            table = _parse_header(replay, os.fstat(replay.fileno()).st_size, info)
    except _Rejected as error:
        info["reason"] = str(error)
    except OSError:
        info["reason"] = "unreadable"
    else:
        info.update(status=OK, rows=len(table), durationS=table[-1])
        return info, table
    return info, None


def read_metadata(path):
    """Return header metadata without reading the tick table.

    The same allowlist, build check, row count and table-length bound as
    ``read_header``, but only the first row is read. ``info['rows']`` is the
    header's row count and ``info['durationS']`` stays None, so row order and
    the last table second are not established. Use ``read_header`` when the
    table is needed; this is for cheap scans of a whole library.
    """
    info = _blank_info()
    try:
        with open(path, "rb") as replay:
            _parse_header(replay, os.fstat(replay.fileno()).st_size, info, with_table=False)
    except _Rejected as error:
        info["reason"] = str(error)
    except OSError:
        info["reason"] = "unreadable"
    else:
        info["status"] = OK
    return info


def _blank_info():
    return {"version": VERSION, "status": UNKNOWN, "reason": None, "build": None,
            "rows": 0, "durationS": None, "metadata": {}, "fields": []}


def _parse_header(replay, size, info, *, with_table=True):
    def take(length, reason="truncated_header"):
        value = replay.read(length)
        if len(value) != length:
            raise _Rejected(reason)
        return value

    def number(fmt):
        return struct.unpack(fmt, take(struct.calcsize(fmt)))[0]

    budget = [MAX_HEADER_BYTES]

    def token():
        length = number("<Q")
        if length > MAX_TOKEN_BYTES:
            raise _Rejected("token_too_large")
        budget[0] -= length + 8
        if budget[0] < 0:
            raise _Rejected("header_too_large")
        try:
            return take(length).decode("utf-8")
        except UnicodeDecodeError:
            raise _Rejected("bad_text") from None

    if take(len(SIGNATURE)) != SIGNATURE:
        raise _Rejected("bad_signature")
    replay.seek(FIELD_COUNT_OFFSET)
    count = number("<Q")
    if count > MAX_FIELDS:
        raise _Rejected("field_count")
    pairs = [(token(), token()) for _ in range(count)]
    codes = [value for key, value in pairs if key == "code"]
    info["build"] = codes[0] if len(codes) == 1 else None
    if info["build"] is None or not gates.reads("header", info["build"]):
        raise _Rejected("unsupported_build")
    info["fields"] = [[key, value] for key, value in pairs if key in METADATA_KEYS]
    info["metadata"] = _metadata(pairs)
    _withhold(info)

    take(8)
    rows = number("<I")
    if not 1 < rows <= MAX_ROWS:
        raise _Rejected("row_count")
    if rows * 12 > size - replay.tell():
        raise _Rejected("truncated_table")
    if not with_table:
        tick, seconds = struct.unpack("<Id", take(12, "truncated_table"))
        if tick != 0 or not math.isfinite(seconds) or seconds != 0:
            raise _Rejected("table_bounds")
        info["rows"] = rows
        return None
    table = []
    for index, (tick, seconds) in enumerate(struct.iter_unpack("<Id", take(rows * 12, "truncated_table"))):
        if tick != index or not math.isfinite(seconds) or (table and table[-1] >= seconds):
            raise _Rejected("row_order")
        table.append(seconds)
    if table[0] != 0:
        raise _Rejected("table_bounds")
    return table


# Metadata name and header key of each value with its own gate in ``builds.READERS``.
_GATED_METADATA = {"gmSettings": "gmsetting", "matchResult": "matchresult",
                   "maxPlayersPerTeam": "maxnbplayersperteam"}


def _withhold(info):
    """Null each value that is not read on this build, and drop its raw pairs."""
    hidden = {key for name, key in _GATED_METADATA.items() if not gates.reads(name, info["build"])}
    for name, key in _GATED_METADATA.items():
        if key in hidden:
            info["metadata"][name] = None
    info["fields"] = [pair for pair in info["fields"] if pair[0] not in hidden]
    for found in ("conflicts", "invalid"):
        info["metadata"][found] = [key for key in info["metadata"][found] if key not in hidden]


def _metadata(pairs):
    values = {}
    for key, value in pairs:
        values.setdefault(key, []).append(value)
    conflicts, invalid = [], []

    def single(key):
        found = set(values.get(key, []))
        if len(found) > 1:
            conflicts.append(key)
        return found.pop() if len(found) == 1 else None

    result = {name: single(key) for name, key in TEXT_FIELDS.items()}
    for name, key in INTEGER_FIELDS.items():
        text = single(key)
        try:
            result[name] = None if text is None else int(text)
        except ValueError:
            result[name] = None
            invalid.append(key)
    # One-based round, as the research probes and file names count it.
    raw = result["roundNumberRaw"]
    result["roundNumber"] = None if raw is None else raw + 1
    recorder = single("recordingprofileid")
    result["perspectiveKey"] = (hashlib.sha256(("perspective:" + recorder).encode()).hexdigest()[:16]
                                if recorder else None)
    result["gmSettings"] = list(values.get("gmsetting", []))
    result["additionalTags"] = list(values.get("additionaltags", []))
    result["conflicts"], result["invalid"] = conflicts, invalid
    return result


# ---------------------------------------------------------------- clock


class RoundClock:
    """Lookups over one round. Build with ``build_clock`` or ``open_clock``."""

    def __init__(self, table=None, *, build=None, match_type=None):
        self.table = table
        self.build = None if build is None else str(build)
        self.match_type = match_type
        self.status, self.reason = UNKNOWN, "not_built"
        self.segments = []
        self.coverage = {"groups": 0, "calibratedGroups": 0, "zeroGroups": 0}
        self._groups = []  # (start, end, tick, milliseconds, segment index or None)
        self._starts, self._ticks = [], []

    def to_json(self):
        return {"version": VERSION, "build": self.build, "evidence": "candidate",
                "status": self.status, "reason": self.reason, "matchType": self.match_type,
                "rows": len(self.table) if self.table else 0,
                "durationS": self.table[-1] if self.table else None,
                "coverage": dict(self.coverage),
                "segments": [{key: value for key, value in segment.items() if key != "ticks"}
                             for segment in self.segments]}

    def table_seconds(self, tick):
        """Header seconds for a raw tick, or None. Needs no timer evidence."""
        if not self.table or type(tick) is not int or not 0 <= tick < len(self.table):
            return None
        return self.table[tick]

    def at_tick(self, tick):
        """Time of a raw tick. ``status`` is ok only with a calibrated segment."""
        result = _lookup("tick")
        seconds = self.table_seconds(tick)
        if seconds is None:
            result["reason"] = "invalid_tick" if self.table else (self.reason or "table_unavailable")
            return result
        result.update(tick=tick, tableS=seconds)
        if not self._groups:
            result["reason"] = self.reason or "no_timer_groups"
            return result
        position = bisect_left(self._ticks, tick)
        group = self._groups[position] if position < len(self._ticks) and self._ticks[position] == tick else None
        if group is not None:
            result["countdownMs"] = group[3]
            if group[3] == 0:
                result["reason"] = "countdown_zero"
                return result
            index = group[4]
        else:
            # MAX_SEGMENTS bounds this scan.
            index = next((s["index"] for s in self.segments
                          if s["firstTick"] <= tick <= s["lastTick"]), None)
            if index is None:
                inside = self._ticks[0] < tick < self._ticks[-1]
                result["reason"] = "between_segments" if inside else "outside_groups"
                return result
            ticks = self.segments[index]["ticks"]
            after = bisect_left(ticks, tick)
            if self.table[ticks[after]] - self.table[ticks[after - 1]] > MAX_GROUP_GAP_S:
                result["reason"] = "group_gap"
                return result
        return self._calibrate(result, self.segments[index], seconds)

    def at_offset(self, offset, length=1):
        """Time of a packet at a stream offset, only if one timer group holds all of it."""
        result = _lookup("containing_group")
        if type(offset) is not int or type(length) is not int or offset < 0 or length < 1:
            result["reason"] = "invalid_offset"
            return result
        if not self._groups:
            result["reason"] = self.reason or "no_timer_groups"
            return result
        position = bisect_right(self._starts, offset) - 1
        if position < 0 or offset + length > self._groups[position][1]:
            result["reason"] = "unmatched_packet"
            return result
        found = self.at_tick(self._groups[position][2])
        found["basis"] = "containing_group"
        return found

    def bracket(self, offset, length=1):
        """Ticks of the timer groups around a record, as ``(before, after)``.

        ``before`` is the last group that ends at or before the record and ``after``
        the first that starts at or after its end. This is file order only: it says
        which countdowns surround the bytes, not when they were written. A group
        that holds or overlaps the record is neither (see ``at_offset``). A side
        with no group is None.
        """
        if type(offset) is not int or type(length) is not int or offset < 0 or length < 1:
            return None, None
        before = bisect_right(self._starts, offset) - 1
        if before >= 0 and self._groups[before][1] > offset:
            before -= 1
        after = bisect_left(self._starts, offset + length)
        return (self._groups[before][2] if before >= 0 else None,
                self._groups[after][2] if after < len(self._groups) else None)

    def _calibrate(self, result, segment, seconds):
        result.update(segment=segment["index"], phase=segment["phase"])
        if segment["status"] != OK:
            result["reason"] = segment["reason"]
            return result
        remaining = max(0.0, segment["originTableS"] - seconds)
        duration = PHASE_SECONDS.get(segment["phase"])
        if duration is not None:
            # The origin is a median, so the ends of a phase can overshoot slightly.
            remaining = min(float(duration), remaining)
        result.update(status=OK, remainingS=remaining,
                      phaseElapsedS=None if duration is None else duration - remaining)
        if segment["phase"] == "custom_extended" or self.match_type in CUSTOM_MATCH_TYPES:
            result["roundElapsedReason"] = "custom_unvalidated"
        elif self.match_type is None:
            result["roundElapsedReason"] = "unknown_match_type"
        elif self.match_type not in gates.ROUND_ELAPSED_MATCH_TYPES.get(self.build, ()):
            result["roundElapsedReason"] = "unverified_match_type"
        elif segment["phase"] == "prep":
            result["roundElapsedS"] = result["phaseElapsedS"]
        elif segment["phase"] == "action":
            result["roundElapsedS"] = extract.PREP_SECONDS + result["phaseElapsedS"]
        else:
            result["roundElapsedReason"] = "unanchored_phase"
        return result


def _lookup(basis):
    return {"status": UNKNOWN, "reason": None, "basis": basis, "tick": None, "tableS": None,
            "countdownMs": None, "segment": None, "phase": None, "remainingS": None,
            "phaseElapsedS": None, "roundElapsedS": None, "roundElapsedReason": None}


def build_clock(stream, table, *, build, frames=None, match_type=None):
    """Join one decompressed round to its header table.

    stream     -- extract.load_stream(path)
    table      -- read_header(path)[1] for the same file
    build      -- header or parser codeVersion; a build without the clock gate is rejected
    frames     -- optional extract.find_frames(stream), to avoid finding them twice
    match_type -- header matchtype integer. Only the types checked on this build
                  (builds.ROUND_ELAPSED_MATCH_TYPES) get a round-elapsed estimate.
    """
    clock = RoundClock(build=build, match_type=match_type)

    def reject(reason):
        clock.reason = reason
        return clock

    if not gates.reads("clock", clock.build):
        return reject("unsupported_build")
    checked = gates.CLOCK_MATCH_TYPES.get(clock.build)
    if checked is not None and match_type not in checked:
        return reject("unverified_match_type")
    if (not table or not 1 < len(table) <= MAX_ROWS or table[0] != 0 or not math.isfinite(table[-1])
            or not all(a < b for a, b in zip(table, table[1:]))):
        return reject("table_unavailable")
    clock.table = table
    if len(stream) > MAX_STREAM_BYTES:
        return reject("stream_too_large")
    try:
        frames = extract.find_frames(stream) if frames is None else frames
        if not frames:
            return reject("no_snapshot_frames")
        end = extract.frame_end(stream, frames)
        pairs = hp.countdown_pairs(stream, end)
        found = hp.timer_groups(stream, end, {ref for _, ref, _ in pairs}, {tick for _, tick, _ in frames})
    except (struct.error, ValueError, IndexError):
        return reject("malformed_stream")
    if not found:
        return reject("no_timer_groups")
    clock.coverage["groups"] = len(found)
    if len({hp.object_field(stream, row[2], hp.MILLISECONDS_TAG)[0] for row in found}) > 1:
        return reject("ambiguous_timer")
    previous_end, previous_tick = 0, -1
    for start, stop, _, tick, _, _ in found:
        if start < previous_end:
            return reject("overlapping_groups")
        if tick >= len(table):
            return reject("invalid_group_tick")
        if tick <= previous_tick:
            return reject("non_monotonic_groups")
        previous_end, previous_tick = stop, tick

    drafts = _segments(found, table, clock)
    if drafts is None:
        clock._groups = []
        return reject("too_many_segments")
    clock.segments = [_describe(index, draft, table) for index, draft in enumerate(drafts)]
    _classify(clock.segments)
    clock._starts = [row[0] for row in clock._groups]
    clock._ticks = [row[2] for row in clock._groups]
    clock.coverage["calibratedGroups"] = sum(
        segment["groups"] for segment in clock.segments if segment["status"] == OK)
    if not clock.coverage["calibratedGroups"]:
        return reject("no_calibrated_segment")
    clock.status, clock.reason = OK, None
    return clock


def _segments(found, table, clock):
    """Split where the countdown stops agreeing with the header table.

    A missing run of groups keeps the same origin and stays in one segment. A
    reset, a pause or any other clock change moves the origin and starts another.
    Returns None past MAX_SEGMENTS.
    """
    drafts = []
    for start, stop, _, tick, _, millis in found:
        if not millis:
            clock.coverage["zeroGroups"] += 1
            clock._groups.append((start, stop, tick, millis, None))
            continue
        origin = table[tick] + millis / 1000
        draft = drafts[-1] if drafts else None
        if draft is None or abs(origin - draft["reference"]) > MAX_ORIGIN_DRIFT_S:
            reason = "start" if draft is None else (
                "countdown_jump" if abs(millis - draft["millis"][-1]) > 1000 else "countdown_drift")
            if len(drafts) >= MAX_SEGMENTS:
                return None
            draft = {"startReason": reason, "ticks": [], "millis": [], "origins": [], "reference": origin}
            drafts.append(draft)
        draft["ticks"].append(tick)
        draft["millis"].append(millis)
        draft["origins"].append(origin)
        if len(draft["origins"]) <= ORIGIN_WINDOW:
            draft["reference"] = median(draft["origins"])
        clock._groups.append((start, stop, tick, millis, len(drafts) - 1))
    return drafts


def _describe(index, draft, table):
    origin = median(draft["origins"])
    residuals = sorted(abs(value - origin) * 1000 for value in draft["origins"])
    return {"index": index, "phase": None, "status": UNKNOWN, "reason": None,
            "startReason": draft["startReason"], "firstTick": draft["ticks"][0],
            "lastTick": draft["ticks"][-1], "firstTableS": table[draft["ticks"][0]],
            "lastTableS": table[draft["ticks"][-1]], "groups": len(draft["ticks"]),
            "countdownStartMs": draft["millis"][0], "countdownEndMs": draft["millis"][-1],
            "originTableS": origin, "phaseStartTableS": None,
            "residualMs": {"median": median(residuals), "p95": percentile(residuals, .95),
                           "max": residuals[-1]},
            "ticks": draft["ticks"]}


def percentile(ordered, share):
    """Nearest-rank value of an already sorted, non-empty list."""
    return ordered[min(len(ordered) - 1, int(share * len(ordered)))]


def _classify(segments):
    """Name phases from each segment's first countdown. Never inferred from order alone.

    Prep and the later reset share a window. Prep needs positive support: no earlier
    segment with enough groups to be countdown evidence, and a start at the table start.
    """
    seen = set()
    evidence = False  # an earlier segment had enough groups, whatever its phase
    for segment in segments:
        if segment["groups"] < MIN_SEGMENT_GROUPS:
            segment["reason"] = "too_few_groups"
            continue
        earlier, evidence = evidence, True
        if segment["startReason"] == "countdown_drift":
            segment["reason"] = "countdown_drift"
            continue
        first = segment["countdownStartMs"]
        phase = None
        if PREP_START_MS[0] <= first <= PREP_START_MS[1]:
            # The same window restarts after action; its cause is not decoded.
            if "action" in seen:
                phase = "reset"
            elif not earlier and abs(segment["originTableS"] - extract.PREP_SECONDS) <= PREP_ORIGIN_TOLERANCE_S:
                phase = "prep"
            else:
                segment["reason"] = "unanchored_prep_window"
                continue
        elif ACTION_START_MS[0] <= first <= ACTION_START_MS[1]:
            phase = "action"
        elif CUSTOM_START_MS[0] <= first <= CUSTOM_START_MS[1]:
            phase = "custom_extended"
        if phase is None:
            segment["reason"] = "short_segment" if first <= SHORT_START_MS else "unknown_phase"
            continue
        seen.add(phase)
        segment.update(phase=phase, status=OK)
        if phase in PHASE_SECONDS:
            segment["phaseStartTableS"] = segment["originTableS"] - PHASE_SECONDS[phase]
    # The prep rule admits one prep at most; action has no such anchor.
    actions = [segment for segment in segments if segment["phase"] == "action"]
    if len(actions) > 1:
        for segment in actions:
            segment.update(status=UNKNOWN, reason="ambiguous_phase", phaseStartTableS=None)


def open_clock(path):
    """Read one .rec and return (header info, RoundClock). Never raises for bad data."""
    info, table = read_header(path)
    clock = RoundClock(build=info["build"], match_type=info["metadata"].get("matchType"))
    if table is None:
        clock.reason = info["reason"]
        return info, clock
    clock.table = table
    try:
        if os.path.getsize(path) > MAX_FILE_BYTES:
            clock.reason = "file_too_large"
            return info, clock
        stream = extract.load_stream(path)
    except (OSError, extract.NativeDependencyError, MemoryError):
        clock.reason = "stream_unreadable"
        return info, clock
    return info, build_clock(stream, table, build=info["build"], match_type=clock.match_type)
