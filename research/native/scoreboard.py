"""Read candidate scoreboard counters from one saved round.

Each field is read only on the builds ``builds.READERS`` lists for it, and on the
header match types ``builds.SCOREBOARD_MATCH_TYPES`` lists for that build. A field
left out is named in ``gatedFields`` and never appears in a row or a write count.

Pure functions over bytes and parser JSON: no files, no parser calls, no app state.
Every result is JSON-serialisable. Profile IDs, usernames and entity references
stay inside this module; rows are keyed by index into the caller's player list.
All five fields are candidates. None has been checked against a visible
scoreboard. See docs/research/SCOREBOARD_READER.md for the interface and evidence.
"""

from collections import Counter, defaultdict
import re

from . import builds as gates, extract, player_health as hp


VERSION = 2
TAGS = dict(kills="1cd2b19d", deaths="cd9c5d72", assists="4d737f9e",
            fourth="31a3d4d2", score="ecda4f80")
# Tag plus its observed width byte (little-endian uint32), in baseline wire order.
FIELDS = {bytes.fromhex(tag + "04"): name for name, tag in TAGS.items()}
_ANY_FIELD = b"|".join(map(re.escape, FIELDS))
BASE = re.compile(rb"\x23(.{4})\x00{4}" + b"\x22".join(
    re.escape(tag) + rb"(.{4})" for tag in FIELDS), re.S)
# A record head names its reference. Further fields of the same record follow 22.
UPDATE = re.compile(rb"\x23(.{4})\x00{4}(" + _ANY_FIELD + rb")(.{4})", re.S)
CHAINED = re.compile(rb"\x22(" + _ANY_FIELD + rb")(.{4})", re.S)
_BASE_HEAD = re.compile(rb"\x23.{4}\x00{4}" + re.escape(next(iter(FIELDS))), re.S)

# Guards for hostile or damaged input. Scans are linear in the stream length.
MAX_STREAM_BYTES = 512 * 1024 * 1024
MAX_WRITES = 4096  # stored per player and field; counts and last value stay exact
MAX_UNJOINED = 512  # stored per round; per-field counts stay exact


def _roster(players):
    """Per index: casefolded profile, username, and why it cannot be joined.

    A profile that is not a string counts as missing.
    """
    profiles = [value.casefold() if isinstance(value := p.get("profileID"), str) else ""
                for p in players]
    names = [p.get("username") or "" for p in players]
    profile_count, name_count = Counter(profiles), Counter(names)
    reasons = {}
    for index, (profile, name) in enumerate(zip(profiles, names)):
        if not profile:
            reasons[index] = "no_profile"
        elif profile_count[profile] > 1:
            reasons[index] = "ambiguous_profile"
        elif name and name_count[name] > 1:
            reasons[index] = "ambiguous_name"
    return profiles, names, reasons


def _baselines(stream, snapshot_start, players, reasons):
    """Join one complete baseline block per eligible player through the HP blocks."""
    prefix = [row for row in hp.current_properties(stream) if row[0] < snapshot_start]
    # The roster index stands in for the username, so names never enter the join.
    owners = hp.prefix_owners(stream, snapshot_start, prefix, [
        {"profileID": p["profileID"], "username": index}
        for index, p in enumerate(players) if index not in reasons])
    found, incomplete = defaultdict(list), set()
    for position, (offset, ref, _) in enumerate(prefix):
        if ref not in owners:
            continue
        limit = prefix[position + 1][0] if position + 1 < len(prefix) else snapshot_start
        blocks = list(BASE.finditer(stream, offset, limit))
        found[owners[ref]] += blocks
        if not blocks and _BASE_HEAD.search(stream, offset, limit):
            incomplete.add(owners[ref])

    references = Counter(match[1] for match in BASE.finditer(stream, 0, snapshot_start))
    owned, joined = set(owners.values()), {}
    for index in range(len(players)):
        if index in reasons:
            continue
        blocks = found.get(index, [])
        if index not in owned:
            reasons[index] = "no_identity_block"
        elif len(blocks) > 1:
            reasons[index] = "multiple_baselines"
        elif not blocks:
            reasons[index] = "incomplete_baseline" if index in incomplete else "missing_baseline"
        elif references[blocks[0][1]] > 1:
            reasons[index] = "duplicate_reference"
        else:
            joined[blocks[0][1]] = (index, blocks[0])
    return joined, sum(references.values())


def _records(stream, start):
    """Yield (reference, offset, field, value, chained) for explicit tail writes."""
    for head in UPDATE.finditer(stream, start):
        yield head[1], head.start(), FIELDS[head[2]], int.from_bytes(head[3], "little"), False
        position = head.end()
        while (more := CHAINED.match(stream, position)):
            yield head[1], position, FIELDS[more[1]], int.from_bytes(more[2], "little"), True
            position = more.end()


def read_scoreboard(stream, players, *, build, match_type=None, frames=None):
    """Decode one decompressed round.

    stream  -- extract.load_stream(path)
    players -- the parser's players list for the same file (may be partial)
    build   -- the parser's codeVersion; a build with no accepted field is rejected
    match_type -- header match type. On a build in builds.SCOREBOARD_MATCH_TYPES any
              other type, or none, reads no field: players are joined but every
              field is gated and ``gatedReason`` is ``unverified_match_type``
    frames  -- optional extract.find_frames(stream), to avoid finding them twice

    status is "ok" (every listed player joined), "partial" or "rejected". A
    round-level rejection has no player rows, except "no_joined_players".
    """
    accepted = [field for field in TAGS if gates.reads(field, build)]
    checked = gates.SCOREBOARD_MATCH_TYPES.get(str(build))
    wrong_type = bool(accepted) and checked is not None and match_type not in checked
    enabled = [] if wrong_type else accepted
    result = {"version": VERSION, "build": str(build), "evidence": "candidate",
              "status": "rejected", "reason": None, "players": [],
              "gatedFields": [field for field in TAGS if accepted and field not in enabled],
              "gatedReason": "unverified_match_type" if wrong_type else None,
              "unjoinedWrites": [], "coverage": {}}

    def reject(reason):
        result["reason"] = reason
        return result

    if not accepted:
        return reject("unsupported_build")
    if len(stream) > MAX_STREAM_BYTES:
        return reject("stream_too_large")
    players = list(players or [])
    if not players:
        return reject("empty_roster")
    if frames is None:
        frames = extract.find_frames(stream)
    if not frames:
        return reject("no_snapshot_frames")
    start, end = frames[0][0], extract.frame_end(stream, frames)

    reasons = _roster(players)[2]
    joined, baseline_blocks = _baselines(stream, start, players, reasons)
    rows = {}
    for index, block in joined.values():
        rows[index] = {"playerIndex": index, "status": "ok", "reason": None,
                       "baselineOffset": block.start(), "fields": {
                           field: {"baseline": value, "last": value, "delta": 0,
                                   "writeCount": 0, "chainedWrites": 0, "decreases": 0,
                                   "writes": [], "writesTruncated": False}
                           for field, value in zip(TAGS, (int.from_bytes(raw, "little")
                                                          for raw in block.groups()[1:]))
                           if field in enabled}}

    direct = chained_total = 0
    unjoined, groups = Counter(), {}
    for reference, offset, field, value, chained in _records(stream, end):
        chained_total += chained
        direct += not chained
        write = {"offset": offset, "value": value, "chained": chained}
        if reference not in joined:
            unjoined[field] += 1
            if field in enabled and len(result["unjoinedWrites"]) < MAX_UNJOINED:
                # A round-local ordinal keeps writes groupable without the reference.
                group = groups.setdefault(reference, len(groups))
                result["unjoinedWrites"].append({"group": group, "field": field, **write})
            continue
        if field not in enabled:
            continue
        state = rows[joined[reference][0]]["fields"][field]
        state["decreases"] += value < state["last"]
        state["last"] = value
        state["delta"] = value - state["baseline"]
        state["writeCount"] += 1
        state["chainedWrites"] += chained
        if len(state["writes"]) < MAX_WRITES:
            state["writes"].append(write)
        else:
            state["writesTruncated"] = True

    for index in range(len(players)):
        result["players"].append(rows.get(index) or {
            "playerIndex": index, "status": "rejected", "reason": reasons[index],
            "baselineOffset": None, "fields": None})
    result["coverage"] = {
        "rosterPlayers": len(players), "joinedPlayers": len(rows),
        "baselineBlocks": baseline_blocks, "unjoinedBaselineBlocks": baseline_blocks - len(rows),
        "directWrites": direct, "chainedWrites": chained_total,
        "unjoinedWrites": {field: n for field, n in unjoined.items() if field in enabled},
        "unjoinedWritesTruncated": sum(n for field, n in unjoined.items() if field in enabled)
                                   > len(result["unjoinedWrites"]),
        # Tail tag bytes that no record shape above accounts for: a lost-write signal.
        "uncapturedTagHits": sum(stream.count(tag, end) for tag in FIELDS) - direct - chained_total,
    }
    if not rows:
        return reject("no_joined_players")
    result["status"] = "ok" if len(rows) == len(players) else "partial"
    return result


def feed_differences(result, raw):
    """Compare joined kill and death deltas with the parser feed of the same round.

    raw["players"] must be the list given to read_scoreboard. A difference is a
    disagreement between two sources, not proof that either one is wrong.
    """
    out = {"reason": None, "comparedPlayers": 0, "uncomparedPlayers": 0,
           "unrosteredFeedKills": 0, "differences": []}
    if result["status"] == "rejected":
        out["reason"] = result["reason"]
        return out
    players = raw.get("players") or []
    names = [p.get("username") or "" for p in players]
    name_count = Counter(names)
    teams = {name: p.get("teamIndex") for name, p in zip(names, players) if name}
    kills, deaths, team_kills = Counter(), Counter(), Counter()
    for event in raw.get("matchFeedback") or []:
        kind = (event.get("type") or {}).get("name")
        actor, target = event.get("username"), event.get("target")
        if kind == "Kill":
            kills[actor] += 1
            deaths[target] += 1
            out["unrosteredFeedKills"] += actor not in teams
            team_kills[actor] += teams.get(actor) is not None and teams.get(actor) == teams.get(target)
        elif kind == "Death":
            deaths[actor] += 1
    for row in result["players"]:
        index = row["playerIndex"]
        name = names[index]
        if row["status"] != "ok" or not name or name_count[name] > 1:
            out["uncomparedPlayers"] += 1
            continue
        out["comparedPlayers"] += 1
        for field, feed in (("kills", kills[name]), ("deaths", deaths[name])):
            if field not in row["fields"]:
                continue
            delta = row["fields"][field]["delta"]
            if delta != feed:
                out["differences"].append({
                    "playerIndex": index, "field": field, "scoreboard": delta, "feed": feed,
                    "teamKills": team_kills[name] if field == "kills" else 0})
    return out


def adjacent_gaps(first, first_raw, second, second_raw):
    """Compare last observed values with the next round's baselines, by profile.

    Takes two read_scoreboard results with their parser rounds. Refuses rounds
    that are not consecutive rounds of one native match. A player absent or
    rejected in either round is not linked.
    """
    out = {"reason": None, "linkedPlayers": 0, "gaps": []}
    numbers = first_raw.get("roundNumber"), second_raw.get("roundNumber")
    if (not first_raw.get("matchID") or first_raw.get("matchID") != second_raw.get("matchID")
            or None in numbers or numbers[1] != numbers[0] + 1):
        out["reason"] = "not_adjacent"
        return out
    if "rejected" in (first["status"], second["status"]):
        out["reason"] = "rejected_round"
        return out

    def by_profile(result, raw):
        profiles = _roster(raw.get("players") or [])[0]
        return {profiles[row["playerIndex"]]: row for row in result["players"] if row["status"] == "ok"}

    following = by_profile(second, second_raw)
    for profile, row in by_profile(first, first_raw).items():
        other = following.get(profile)
        if other is None:
            continue
        out["linkedPlayers"] += 1
        for field in (name for name in TAGS if name in row["fields"] and name in other["fields"]):
            last, baseline = row["fields"][field]["last"], other["fields"][field]["baseline"]
            if last != baseline:
                out["gaps"].append({"playerIndex": row["playerIndex"],
                                    "nextPlayerIndex": other["playerIndex"], "field": field,
                                    "last": last, "nextBaseline": baseline, "gap": baseline - last})
    return out
