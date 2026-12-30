"""Optional diagnostics for one decoded round: scoreboard, clock and objective evidence.

Computed only when the user asks (``POST /api/matches/{id}/diagnostics``). Nothing
here feeds decode, review, coaching, Live Review or Aim. All scoreboard and timer
values are candidates. Nothing names a planter, a carrier, a plant start, an
assist victim or KOST.

The payload carries no path, profile ID, entity reference, byte offset or native
match ID. Every failure is a reason code. See docs/DECODE_DIAGNOSTICS.md.
"""

from __future__ import annotations

from collections import Counter
import re
import time

from research.native import builds, extract, player_health as hp, scoreboard, tick_clock

VERSION = 2

# Bounds for hostile or damaged input. The largest saved file had 21 MB on disk,
# 389 zstd magics, 196 MB decompressed, 940,894 snapshot record tags (14,107
# frames), 12,324 millisecond tags and fewer than 700 hits of every other tag.
MAX_FILE_BYTES = 256 * 1024 * 1024
MAX_STREAM_BYTES = 384 * 1024 * 1024
MAX_CHUNKS = 4096
MAX_TAG_HITS = 200_000
MAX_RECORD_TAGS = 4_000_000  # every snapshot frame holds at least one
TIME_BUDGET_S = 60.0  # checked between steps and inside the frame walk
MAX_ROWS = 64  # players and feed events returned
MAX_CHANGES = 64  # fourth-field candidate rows returned

# Compressed bytes per decompress call. A zstd block is at most 128 KiB from at
# least 4 bytes, so one call adds at most 2 MiB. Larger pieces made a
# decompression bomb slow to refuse (17 s at 1024, 2 s here) with no gain on saves.
_PIECE = 64
_MAX_WINDOW = 1 << 27  # zstd's own default decoder limit, stated so it cannot grow
_RECORD_BYTES = 18  # 23, reference, four zeros, tag, width, value
_CHAINED_BYTES = 10  # 22, tag, width, value
_CLOCK_LABEL = re.compile(r"\d{1,2}:\d{2}(\.\d{1,3})?")
_FIELD_SUMMARY = ("baseline", "last", "delta", "writeCount", "decreases", "chainedWrites")
_SEGMENT_KEYS = ("index", "phase", "status", "reason", "startReason", "firstTick", "lastTick",
                 "firstTableS", "lastTableS", "groups", "countdownStartMs", "countdownEndMs",
                 "originTableS")
_PARTIAL_CODES = {
    "winner": {"no_unique_score_gain", "unresolved"},
    "winCondition": {"objective_actor_unknown", "objective_actor_conflict", "winner_unresolved"},
    "stats": {"scoreboard_roster_mismatch"},
    "oneVx": {"winner_unresolved", "feed_name_off_roster"},
}
_WIN_CONDITIONS = {"DefusedBomb", "DisabledDefuser", "KilledOpponents", "SecuredArea",
                   "ExtractedHostage", "Time"}
_OBJECTIVE_ROLES = {"DefuserPlantStart": "Attack", "DefuserPlantComplete": "Attack",
                    "DefuserDisableStart": "Defense", "DefuserDisableComplete": "Defense"}


class Unavailable(Exception):
    """A bounded step could not run. The message is a reason code."""


def _check(deadline):
    if time.monotonic() > deadline:
        raise Unavailable("time_budget_exceeded")


# ---------------------------------------------------------------- input


def load_bounded(path, deadline):
    """``extract.load_stream`` with a byte budget. Returns (bytes, skipped chunks).

    The split at every zstd magic, the joining of a frame a chance magic cut
    and the skipping of a chunk that fails to decompress are the same, so byte
    offsets match the other native readers.
    """
    if extract.zstandard is None:
        raise Unavailable("zstandard_missing")
    with open(path, "rb") as replay:
        data = replay.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise Unavailable("file_too_large")
    if data.count(extract.ZSTD_MAGIC) > MAX_CHUNKS:
        raise Unavailable("too_many_chunks")
    offsets = extract.find_all(data, extract.ZSTD_MAGIC)
    decompressor = extract.zstandard.ZstdDecompressor(max_window_size=_MAX_WINDOW)
    view = memoryview(data)
    out = bytearray()
    skipped = 0  # a chance magic inside compressed bytes, or damage
    position = 0
    while position < len(offsets):
        start = offsets[position]
        following = position + 1
        kept = len(out)
        try:
            frame = decompressor.decompressobj()
            cursor, upto = start, following
            end = offsets[upto] if upto < len(offsets) else len(data)
            first = None  # output length after the frame's own chunk
            while not frame.eof:  # trailing container bytes are not part of the frame
                if cursor >= end:
                    if first is None:
                        first = len(out)
                    if upto >= len(offsets) or extract.opens_chunk(data, offsets[upto]):
                        break
                    upto += 1  # a chance magic cut the frame; carry on past it
                    end = offsets[upto] if upto < len(offsets) else len(data)
                try:
                    out += frame.decompress(view[cursor:min(cursor + _PIECE, end)])
                except extract.zstandard.ZstdError:
                    if first is None:
                        raise
                    break
                cursor = min(cursor + _PIECE, end)
                if len(out) > MAX_STREAM_BYTES:
                    raise Unavailable("stream_too_large")
                _check(deadline)
            if frame.eof:
                following = upto
            elif first is not None:
                del out[first:]
        except extract.zstandard.ZstdError:
            del out[kept:]
            skipped += 1
        position = following
        _check(deadline)
    view.release()
    del data  # do not hold the input while the output is copied
    return bytes(out), skipped


def _guard_tags(stream):
    """Refuse a stream whose tag counts would make the Python loops run away."""
    tags = (hp.CURRENT_TAG, hp.PROFILE_TAG, hp.MILLISECONDS_TAG, extract.CLOCK_MAGIC,
            *scoreboard.FIELDS)
    if (any(stream.count(tag) > MAX_TAG_HITS for tag in tags)
            or sum(map(stream.count, extract.FRAME_RECORD_TAGS)) > MAX_RECORD_TAGS):
        raise Unavailable("too_many_records")


def _reason(error):
    if isinstance(error, Unavailable):
        return str(error)
    if isinstance(error, OSError):
        return "unreadable"
    if isinstance(error, MemoryError):
        return "out_of_memory"
    return "analysis_failed"


def _text(value):
    return value if isinstance(value, str) else ""


def _sanitized(raw):
    """The parts of parser JSON the readers use, with malformed entries dropped.

    Both scoreboard functions get this one ``players`` list, so ``playerIndex``
    means the same thing in every section.
    """
    players = [{"username": _text(player.get("username")),
                "profileID": _text(player.get("profileID")),
                "teamIndex": player.get("teamIndex") if type(player.get("teamIndex")) is int else None}
               for player in raw.get("players") or [] if isinstance(player, dict)]
    feed = [{"type": {"name": _text((event.get("type") or {}).get("name"))},
             "username": _text(event.get("username")) or None,
             "target": _text(event.get("target")) or None,
             "time": event.get("time")}
            for event in raw.get("matchFeedback") or []
            if isinstance(event, dict) and isinstance(event.get("type") or {}, dict)]
    teams = [team if isinstance(team, dict) else {} for team in raw.get("teams") or []]
    return {"players": players, "matchFeedback": feed, "teams": teams}


def _side(teams, index):
    if type(index) is int and 0 <= index < len(teams):
        role = teams[index].get("role")
        if role in ("Attack", "Defense"):
            return role
    return None


def _label(sanitized, index):
    player = sanitized["players"][index]
    return {"playerIndex": index, "name": player["username"] or None,
            "side": _side(sanitized["teams"], player["teamIndex"])}


# ---------------------------------------------------------------- parser output


def _parser_report(raw, teams):
    partial = raw.get("partial")
    reasons = {}
    if isinstance(partial, dict):
        for key, known in _PARTIAL_CODES.items():
            if (value := partial.get(key)) is not None:
                reasons[key] = value if isinstance(value, str) and value in known else "unrecognized"
        count = partial.get("offRosterNames")
        if type(count) is int and count >= 0:
            reasons["offRosterNames"] = count
    conditions = [team.get("winCondition") for team in teams if team.get("winCondition")]
    return {
        # Without this object an older parser cannot be told apart from a clean round.
        "partialReported": isinstance(partial, dict),
        "partial": reasons,
        "winnerFlags": sum(team.get("won") is True for team in teams),
        "winConditions": [value if isinstance(value, str) and value in _WIN_CONDITIONS else "unrecognized"
                          for value in conditions[:2]],
    }


def _feed_events(sanitized):
    """Objective events from the feed. The actor's name is never passed on."""
    # A name that two players share identifies neither.
    names = Counter(player["username"] for player in sanitized["players"])
    sides = {player["username"]: _side(sanitized["teams"], player["teamIndex"])
             for player in sanitized["players"] if player["username"] and names[player["username"]] == 1}
    events = []
    for event in sanitized["matchFeedback"]:
        kind = event["type"]["name"]
        if kind not in _OBJECTIVE_ROLES or len(events) >= MAX_ROWS:
            continue
        clock = event.get("time")
        side = sides.get(event["username"])
        events.append({
            "kind": kind,
            "clock": clock if isinstance(clock, str) and _CLOCK_LABEL.fullmatch(clock) else None,
            "actorReported": event["username"] is not None,
            "actorSide": side,
            "actorSideConflicts": side is not None and side != _OBJECTIVE_ROLES[kind],
        })
    return events


# ---------------------------------------------------------------- scoreboard


def _scoreboard_report(result, sanitized):
    players = []
    for row in result["players"][:MAX_ROWS]:
        players.append({
            **_label(sanitized, row["playerIndex"]),
            "status": row["status"], "reason": row["reason"],
            "fields": None if row["fields"] is None else {
                name: {key: state[key] for key in _FIELD_SUMMARY}
                for name, state in row["fields"].items()},
        })
    coverage = result["coverage"]
    return {
        "status": result["status"], "reason": result["reason"], "players": players,
        "gatedFields": result["gatedFields"],
        "rosterPlayers": coverage.get("rosterPlayers"),
        "joinedPlayers": coverage.get("joinedPlayers"),
        "unjoinedWrites": coverage.get("unjoinedWrites", {}),
        "uncapturedTagHits": coverage.get("uncapturedTagHits"),
    }


def _empty_scoreboard(reason):
    return {"status": "rejected", "reason": reason, "players": [], "gatedFields": [], "rosterPlayers": None,
            "joinedPlayers": None, "unjoinedWrites": {}, "uncapturedTagHits": None}


def _empty_comparison(status, reason):
    return {"status": status, "reason": reason, "comparedPlayers": 0, "uncomparedPlayers": 0,
            "unrosteredFeedKills": 0, "differences": []}


def _comparison(result, sanitized, match_type, conflict):
    # Counters and the feed disagree widely on type 13, for reasons not known.
    if conflict:
        return _empty_comparison("suppressed", "match_type_conflict")
    if result["gatedReason"] and match_type != 13:
        return _empty_comparison("suppressed", result["gatedReason"])
    if match_type is None:
        return _empty_comparison("suppressed", "match_type_unknown")
    if match_type == 13:
        return _empty_comparison("suppressed", "match_type_13")
    found = scoreboard.feed_differences(result, sanitized)
    if found["reason"]:
        return _empty_comparison("unavailable", found["reason"])
    return {"status": "compared", "reason": None,
            "comparedPlayers": found["comparedPlayers"],
            "uncomparedPlayers": found["uncomparedPlayers"],
            "unrosteredFeedKills": found["unrosteredFeedKills"],
            "differences": [{**_label(sanitized, row["playerIndex"]), "field": row["field"],
                             "scoreboard": row["scoreboard"], "feed": row["feed"],
                             "teamKills": row["teamKills"]}
                            for row in found["differences"][:MAX_ROWS]]}


# ---------------------------------------------------------------- clock and objective


def _empty_clock(reason):
    return {"status": "unknown", "reason": reason, "segments": [], "coverage": {}}


def _clock_report(clock):
    found = clock.to_json()
    return {"status": found["status"], "reason": found["reason"],
            "segments": [{key: segment[key] for key in _SEGMENT_KEYS} for segment in found["segments"]],
            "coverage": found["coverage"]}


def _window(segment):
    return {"segment": segment["index"], "firstTick": segment["firstTick"],
            "firstTableS": segment["firstTableS"], "countdownStartMs": segment["countdownStartMs"],
            "status": segment["status"], "reason": segment["reason"]}


def _reset_windows(clock):
    """Calibrated resets, and 44-45 s windows after action that are not calibrated."""
    resets, unclassified, after_action = [], [], False
    for segment in clock.segments:
        if segment["phase"] == "reset" and segment["status"] == "ok":
            resets.append(_window(segment))
        elif (after_action and segment["status"] != "ok"
              and tick_clock.PREP_START_MS[0] <= segment["countdownStartMs"] <= tick_clock.PREP_START_MS[1]):
            unclassified.append(_window(segment))
        # A countdown that began in the action range, calibrated or not.
        after_action |= (tick_clock.ACTION_START_MS[0] <= segment["countdownStartMs"]
                         <= tick_clock.ACTION_START_MS[1])
    return resets, unclassified


def _point(clock, tick):
    if tick is None:
        return None
    found = clock.at_tick(tick)
    return {key: found[key] for key in ("tick", "tableS", "countdownMs", "segment", "phase", "status", "reason")}


def _placement(clock, offset, chained, resets):
    """Where one write sits in the file, and the next reset after it. Two observations."""
    length = _CHAINED_BYTES if chained else _RECORD_BYTES
    at = clock.at_offset(offset, length)
    before, after = clock.bracket(offset, length)
    following = None
    if clock.status != "ok":
        missing = "clock_unavailable"
    elif after is None:
        missing = "no_subsequent_group"
    else:
        following = next((row["segment"] for row in resets if row["firstTick"] >= after), None)
        missing = None if following is not None else "no_later_reset"
    return {
        "write": {key: at[key] for key in ("status", "reason", "tableS", "phase", "segment")},
        "previousGroup": _point(clock, before),
        "nextGroup": _point(clock, after),
        "nextResetSegment": following,
        "nextResetReason": missing,
    }


def _objective(result, sanitized, clock):
    """Changes of the fourth scoreboard field, and timer resets, kept apart."""
    resets, unclassified = _reset_windows(clock) if clock is not None else ([], [])
    changes, unjoined, total, rejected = [], [], 0, 0
    reason = None if result is not None else "scoreboard_unavailable"
    if result is not None and result["status"] == "rejected":
        reason = result["reason"]
    elif result is not None and "fourth" in result["gatedFields"]:
        reason = result["gatedReason"] or "unverified_on_build"
    elif result is not None:
        found = []
        for row in result["players"]:
            if row["fields"] is None:
                rejected += 1
                continue
            state = row["fields"]["fourth"]
            previous = state["baseline"]
            for write in state["writes"]:
                if write["value"] != previous:
                    found.append((write["offset"], row["playerIndex"], previous, write))
                previous = write["value"]
        total = len(found)
        for offset, index, previous, write in sorted(found, key=lambda item: item[0])[:MAX_CHANGES]:
            changes.append({**_label(sanitized, index), "from": previous, "to": write["value"],
                            "chained": write["chained"],
                            **_placement(clock, offset, write["chained"], resets)})
        for write in result["unjoinedWrites"]:
            # A zero cannot be an increment; saved files carry only zeros here.
            if write["field"] == "fourth" and write["value"] and len(unjoined) < MAX_CHANGES:
                unjoined.append({"value": write["value"], "chained": write["chained"],
                                 **_placement(clock, write["offset"], write["chained"], resets)})
    return {
        "counter": {
            "status": "ok" if reason is None else "unavailable", "reason": reason,
            "changes": changes, "changesTotal": total, "rejectedPlayers": rejected,
            "unjoined": unjoined,
            "unjoinedTotal": 0 if result is None else result["coverage"].get("unjoinedWrites", {}).get("fourth", 0),
        },
        "timerResets": resets,
        "unclassifiedWindows": unclassified,
        "feedEvents": _feed_events(sanitized),
    }


# ---------------------------------------------------------------- build


def build(path, raw, *, time_budget=TIME_BUDGET_S):
    """Diagnostics for one .rec and its parser JSON. Never raises for bad data."""
    deadline = time.monotonic() + time_budget
    code = str(raw.get("codeVersion"))
    sanitized = _sanitized(raw)
    match = raw.get("matchType")
    parsed_type = match.get("id") if isinstance(match, dict) and type(match.get("id")) is int else None
    body = {
        "version": VERSION, "evidence": "candidate",
        "build": code if code.isdigit() else None,
        "matchType": parsed_type,
        "parser": _parser_report(raw, sanitized["teams"]),
        "stream": {"status": "not_read", "reason": None, "skippedChunks": 0},
    }
    result = clock = failure = scoreboard_failure = header_clock_reason = None
    header_type = None
    step = "stream"
    try:
        if not any(builds.reads(reader, code) for reader in ("clock", *scoreboard.TAGS)):
            raise Unavailable("unsupported_build")
        info, table = tick_clock.read_header(path)
        header_type = info["metadata"].get("matchType")
        if info["reason"] == "unsupported_build" or info["build"] not in (None, code):
            raise Unavailable("build_mismatch")
        stream, skipped = load_bounded(path, deadline)
        body["stream"] = {"status": "partial" if skipped else "ok",
                          "reason": "chunks_skipped" if skipped else None, "skippedChunks": skipped}
        _guard_tags(stream)
        step = "frames"
        frames = extract.find_frames(stream, check=lambda: _check(deadline))
        _check(deadline)

        try:  # the clock does not depend on parser JSON, so it still runs
            # Two different match types name none, so a gated build reads no counter.
            types = {header_type, parsed_type} - {None}
            result = scoreboard.read_scoreboard(
                stream, sanitized["players"], build=code, frames=frames,
                match_type=types.pop() if len(types) == 1 else None)
        except Exception as error:  # noqa: BLE001
            scoreboard_failure = _reason(error)
        _check(deadline)

        if table is None:
            header_clock_reason = info["reason"]
        else:
            clock = tick_clock.build_clock(stream, table, build=info["build"], frames=frames,
                                           match_type=header_type)
        _check(deadline)
    except Exception as error:  # noqa: BLE001 - every failure becomes a reason code
        failure = _reason(error)
        if step == "stream":
            body["stream"] = {**body["stream"], "status": "unavailable", "reason": failure}

    match_type = header_type if header_type is not None else parsed_type
    conflict = None not in (header_type, parsed_type) and header_type != parsed_type
    body["matchType"] = match_type
    try:
        body["scoreboard"] = (_empty_scoreboard(scoreboard_failure or failure) if result is None
                              else _scoreboard_report(result, sanitized))
        body["feedComparison"] = (
            _empty_comparison("unavailable", body["scoreboard"]["reason"])
            if result is None or result["status"] == "rejected"
            else _comparison(result, sanitized, match_type, conflict))
        body["clock"] = _empty_clock(failure or header_clock_reason) if clock is None else _clock_report(clock)
        body["objective"] = _objective(result, sanitized,
                                       clock if clock is not None else tick_clock.RoundClock())
    except Exception:  # noqa: BLE001
        body["scoreboard"] = _empty_scoreboard("analysis_failed")
        body["feedComparison"] = _empty_comparison("unavailable", "analysis_failed")
        body["clock"] = _empty_clock("analysis_failed")
        body["objective"] = _objective(None, {"players": [], "matchFeedback": [], "teams": []},
                                       tick_clock.RoundClock())
    return body
