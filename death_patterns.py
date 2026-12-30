"""Recurring deaths across saved matches, as observation only.

"Rewind the setup" (``ui/src/lib/setupReview.ts``) lists up to three earlier
placements within 5 m of one death. This module is the cross-match version: it
finds the same placements for every eligible death of every player in a decoded
match, and groups one player's deaths by map, floor and side, and again by
nearby printed room name. A group is not a spot: its deaths, and the placements
beside them, can be far apart. Nothing here says a gadget caused a death: a pattern row means
"near an earlier placement" or "near a printed room name", never more.

``find_setups`` mirrors ``findSetups`` and ``observedVictimPoint`` in
``setupReview.ts`` rule for rule, and both are exercised against the same
fixture, ``fixtures/setup_review_cases.json``. Change one, change both.

Nothing is read from replay files here. Inputs are the native payload rounds
(``native_tracks``) and the registered floor bands the replay map uses.
"""

from __future__ import annotations

import hashlib
import json
import math
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

import map3d

ALGORITHM = "death-patterns/4"
SCHEMA = "death-patterns/1"

# Horizontal distance for "near an earlier placement" (setupReview.SETUP_RADIUS).
SETUP_RADIUS = 5.0
# One gap rule for tracks (nativeTracks.MAX_GAP_SECONDS, native_tracks.MAX_GAP_SECONDS).
MAX_GAP_SECONDS = 1.5
MAX_SETUPS_PER_DEATH = 3
# A death is "near a printed room name" only inside this horizontal distance of
# the label's centre. Labels are points, not room outlines.
ROOM_RADIUS = 4.0
# A pattern needs at least this many deaths across at least this many matches.
MIN_DEATHS = 3
MIN_MATCHES = 2
# Placement-capable labels: exactly the ``placement: true`` entries in
# ``ui/src/lib/gadgetIcons.ts`` (a test reads that file and compares).
PLACEMENT_LABELS = frozenset({
    "Claymore?", "EDD?", "Volcán?", "Jammer?", "Battery?", "ADS?", "Banshee?",
})
OUTSIDE_BANDS = "Outside bands"
ROOM_LABELS_PATH = map3d.BUNDLED_DATA_DIR / "rooms" / "room_labels.json"

REASON_NO_POSITION = "No timed position for this event."
REASON_NO_FLOOR = "No supported floor for this event."
REASON_NOT_IN_ROSTER = "The player is not in this match's roster."
REASON_UNTIED_NAME = "This display name is in the roster, but the replay does not tie it to the same account."


def _finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def parse_json_number(value: Any) -> Any:
    """Fixture JSON spells non-finite numbers as strings; real payloads never carry them."""
    if value in ("NaN", "Infinity", "-Infinity"):
        return float(value.lower().replace("infinity", "inf"))
    return value


# -- eligibility, mirrored from nativeTracks.ts / setupReview.ts ----------


def clean_track(track: Any) -> list[Sequence[Any]]:
    """``sampleTrack``: finite t/x/y/z and strictly increasing time only."""
    if not isinstance(track, (list, tuple)):
        return []
    out: list[Sequence[Any]] = []
    last_t = -math.inf
    for sample in track:
        if not isinstance(sample, (list, tuple)) or len(sample) < 4:
            continue
        if not all(_finite(sample[index]) for index in range(4)):
            continue
        if sample[0] <= last_t:
            continue
        out.append(sample)
        last_t = sample[0]
    return out


def _held(sample: Sequence[Any]) -> bool:
    return len(sample) > 5 and sample[5] == "held"


def floor_for_z(z: Any, floors: Sequence[Mapping[str, Any]]) -> str | None:
    """First band containing ``z``, bounds inclusive (``floorForZ``)."""
    if not _finite(z):
        return None
    for band in floors:
        if band["zMin"] <= z <= band["zMax"]:
            return band["name"]
    return None


def round_duration(round_record: Mapping[str, Any]) -> float:
    duration = round_record.get("durationSeconds")
    if _finite(duration) and duration > 0:
        return float(duration)
    end = 225.0
    for track in (round_record.get("tracks") or {}).values():
        if track and isinstance(track[-1], (list, tuple)) and track[-1] and _finite(track[-1][0]):
            end = max(end, float(track[-1][0]))
    return end


def is_trusted_elimination_time(event: Mapping[str, Any]) -> bool:
    return (_finite(event.get("t")) and event.get("timestampSource") == "packet"
            and event.get("packetBracketed") is not False)


def _sample_at(track: list[Sequence[Any]], t: float) -> dict[str, Any] | None:
    """``sampleAt``/``inside``: interpolate inside the observed track, never across a gap."""
    if not track or t < track[0][0] or t > track[-1][0]:
        return None
    lo, hi = 0, len(track) - 1
    while lo < hi:
        mid = (lo + hi) >> 1
        if track[mid][0] < t:
            lo = mid + 1
        else:
            hi = mid
    right = track[lo]
    left = track[max(0, lo - 1)]
    span = right[0] - left[0]
    if span > MAX_GAP_SECONDS and t > left[0] + 1e-9 and t < right[0] - 1e-9:
        return None
    exact = abs(left[0] - t) <= 1e-9 or abs(right[0] - t) <= 1e-9
    index = lo if abs(right[0] - t) <= 1e-9 else max(0, lo - 1)
    if _held(track[index] if exact else left) or (not exact and _held(right)):
        return {"x": left[1], "y": left[2], "z": left[3], "held": True}
    f = 0.0 if span <= 1e-9 else (t - left[0]) / span
    return {"x": left[1] + (right[1] - left[1]) * f, "y": left[2] + (right[2] - left[2]) * f,
            "z": left[3] + (right[3] - left[3]) * f, "held": False}


def elimination_point(round_record: Mapping[str, Any], event: Mapping[str, Any],
                      floors: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    """``eliminationPoint(round, event, 'victim', floors)``.

    A key that is absent is the legacy path (an in-track sample); a present
    ``None`` is an explicitly unavailable position.
    """
    if not is_trusted_elimination_time(event):
        return None
    if "victimPos" in event:
        position = event["victimPos"]
        if not isinstance(position, (list, tuple)) or not position or not all(_finite(v) for v in position):
            return None
        x, y, z = (list(position) + [None, None, None])[:3]
        return {"x": x, "y": y, "z": z, "floor": floor_for_z(z, floors), "held": False}
    name = event.get("victim")
    if not name:
        return None
    sample = _sample_at(clean_track((round_record.get("tracks") or {}).get(name)), event["t"])
    if sample is None:
        return None
    return {**sample, "floor": floor_for_z(sample["z"], floors)}


def observed_victim_point(round_record: Mapping[str, Any], event: Mapping[str, Any],
                          point: Mapping[str, Any]) -> bool:
    """``observedVictimPoint``: a held or stale victim pose is not evidence."""
    if point.get("held"):
        return False
    if "victimPos" not in event:
        return True
    if not event.get("victim"):
        return False
    track = clean_track((round_record.get("tracks") or {}).get(event["victim"]))
    if not track:
        return False
    at = event.get("victimPosT")
    if at is None:
        at = event["t"]
    last_observed = None
    for row in track:
        if row[0] > at + 1e-9:
            break
        if not _held(row):
            last_observed = row
    return bool(last_observed is not None and at - last_observed[0] <= MAX_GAP_SECONDS + 1e-9)


def find_setups(round_record: Mapping[str, Any], event: Mapping[str, Any],
                floors: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Earlier placements within 5 m on the victim's floor (``findSetups``).

    Returns ``{"reason", "choices", "count", "floor", "point"}``. A distance is
    horizontal proximity, never a blast radius or a cause. ``reason`` is set
    when the event is not eligible or no placement qualified.
    """
    def unavailable(reason: str) -> dict[str, Any]:
        return {"reason": reason, "choices": [], "count": 0, "floor": None, "point": None}

    if not isinstance(event, Mapping):
        return unavailable("No matching event in this replay revision.")
    duration = round_duration(round_record)
    point = elimination_point(round_record, event, floors)
    t = event.get("t")
    if event.get("type") not in ("kill", "death") or not _finite(t) or t < 0 or t > duration:
        return unavailable(REASON_NO_POSITION)
    if point is None or not all(_finite(point.get(axis)) for axis in ("x", "y", "z")):
        return unavailable(REASON_NO_POSITION)
    if "victimPosT" in event:
        at = event["victimPosT"]
        if not _finite(at) or at < 0 or at > t or t - at > MAX_GAP_SECONDS:
            return unavailable(REASON_NO_POSITION)
    if not observed_victim_point(round_record, event, point):
        return unavailable(REASON_NO_POSITION)
    floor = point["floor"]
    if not floor or floor == OUTSIDE_BANDS:
        return unavailable(REASON_NO_FLOOR)
    players = round_record.get("players") or []
    operators = {player.get("operator") for player in players if isinstance(player, Mapping)}
    choices = []
    for candidate in round_record.get("gadgetCandidates") or []:
        if not isinstance(candidate, Mapping) or candidate.get("label") not in PLACEMENT_LABELS:
            continue
        if not all(_finite(candidate.get(key)) for key in ("x", "y", "z", "time")):
            continue
        if candidate["time"] < 0 or candidate["time"] >= t or floor_for_z(candidate["z"], floors) != floor:
            continue
        # A header-role operator differs from the parser's roster label by design.
        operator = candidate.get("operator")
        if not operator or not (players if candidate.get("basis") == "header role" else operator in operators):
            continue
        distance = math.hypot(point["x"] - candidate["x"], point["y"] - candidate["y"])
        if distance <= SETUP_RADIUS:
            choices.append({"candidate": candidate, "distance": distance, "age": t - candidate["time"]})
    choices.sort(key=lambda item: (item["distance"], item["age"]))
    return {"reason": None if choices else f"No earlier placements within {SETUP_RADIUS:g} m on this floor.",
            "choices": choices[:MAX_SETUPS_PER_DEATH], "count": len(choices),
            "floor": floor, "point": point}


# -- printed room names ----------------------------------------------------


class RoomResolver:
    """Nearest printed room name on a fitted map, as a labelled approximation.

    The names come from RainbowReplays (docs/research/ROOM_LABELS.md) and are
    points on official sheets, not room outlines, so the answer is "near
    <name>" inside ``ROOM_RADIUS``, never "inside the room".
    """

    def __init__(self, slug: str | None, labels_path: Path = ROOM_LABELS_PATH):
        self.points: dict[str, list[tuple[str, float, float]]] = {}
        self.stamp = geometry_stamp(slug)
        if not slug:
            return
        try:
            geometry = map3d.load_map(slug)
            data = json.loads(Path(labels_path).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        entry = (data.get("maps") or {}).get(slug)
        if not geometry or not entry or (geometry.get("registration") or {}).get("status") != "fitted":
            return
        sheets = {floor.get("sheet"): floor for floor in geometry.get("floors") or []}
        for source in entry.get("floors") or []:
            floor = sheets.get(source.get("sheet"))
            if not floor:
                continue
            try:
                matrix = map3d.floor_matrix(geometry, floor)
                world = [(room["name"], *map3d.pixel_to_world(matrix, *room["at"]))
                         for room in source.get("rooms") or []]
            except (KeyError, TypeError, ValueError):
                continue
            self.points[str(floor.get("name"))] = world

    def near(self, floor: str, x: float, y: float) -> tuple[str, float] | None:
        best = None
        for name, wx, wy in self.points.get(floor, ()):
            distance = math.hypot(x - wx, y - wy)
            if distance <= ROOM_RADIUS and (best is None or distance < best[1]):
                best = (name, distance)
        return best


def geometry_stamp(slug: str | None) -> str:
    """A cheap fingerprint of the files a record's floors and rooms came from."""
    parts = []
    for path in (map3d.map_path(slug) if slug else None, ROOM_LABELS_PATH):
        try:
            stat = Path(path).stat() if path else None
        except OSError:
            stat = None
        parts.append(f"{stat.st_size}:{stat.st_mtime_ns}" if stat else "-")
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:16]


# -- per-match extraction -------------------------------------------------


def _round(value: float | None, digits: int = 2) -> float | None:
    return None if value is None else round(float(value), digits)


def _roster_for_round(round_record: Mapping[str, Any]):
    """Distinct roster pairs for storage plus every player row for victim lookup.

    The pair list preserves same-name players with different profile ids. The
    per-name lookup keeps duplicate rows so an event naming that display name
    is treated as ambiguous instead of being assigned to the first entry.
    """
    roster: dict[tuple[str, str | None], dict[str, Any]] = {}
    by_name: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for player in round_record.get("players") or []:
        if not isinstance(player, Mapping):
            continue
        name = player.get("name")
        if not isinstance(name, str) or not name:
            continue
        raw_profile = player.get("profileId")
        profile = raw_profile if isinstance(raw_profile, str) and raw_profile else None
        entry = {"name": name, "profileId": profile, "side": player.get("side"),
                 "operator": player.get("operator")}
        by_name[name].append(entry)
        roster.setdefault((name, profile), {"name": name, "profileId": profile})
    return roster, by_name


def _event_victim_name(event: Mapping[str, Any]) -> str | None:
    kind = event.get("type")
    if kind not in ("kill", "death"):
        return None
    name = event.get("victim")
    return name if isinstance(name, str) and name else None


def _select_death_event(round_record: Mapping[str, Any], events: Sequence[tuple[int, Mapping[str, Any]]],
                        victim_name: str, floors: Sequence[Mapping[str, Any]]):
    """One event per victim in a round, preferring trustworthy positioned kills.

    A kill with a trusted packet time and an observed victim point wins over a
    standalone supported death. The remaining events are kept only so an
    ineligible death still reports one reason instead of two.
    """
    best = None
    for event_index, event in events:
        result = find_setups(round_record, event, floors)
        point = result.get("point")
        positioned = bool(point and all(_finite(point.get(axis)) for axis in ("x", "y", "z")))
        kind = event.get("type")
        named_kill = (kind == "kill" and event.get("victim") == victim_name
                      and is_trusted_elimination_time(event) and positioned)
        supported_death = kind == "death" and result.get("floor") not in (None, OUTSIDE_BANDS)
        category = 2 if named_kill else 1 if supported_death else 0
        t = event.get("t")
        time_rank = float(t) if _finite(t) else math.inf
        rank = (-category, 0 if kind == "kill" else 1, time_rank, event_index)
        if best is None or rank < best[0]:
            best = (rank, event_index, event, result)
    return best


def extract_match(payload: Mapping[str, Any], rounds: Sequence[Mapping[str, Any]],
                  files: Sequence[tuple[str, str]], floors: Sequence[Mapping[str, Any]],
                  *, slug: str | None, registered: bool, resolver: RoomResolver | None = None,
                  keys: Sequence[Mapping[str, str]] | None = None) -> dict[str, Any]:
    """Per-death rows for every player of one decoded match.

    ``files`` pairs each round with its (name, revision), in round order.
    ``keys`` optionally carries private real-match/round keys used only for
    server-side deduplication across replay perspectives. Ineligible deaths are
    counted once per victim and round by reason. ``registered`` says whether
    the floors are a registered map's bands, which are comparable across
    matches; decoded bands are per-match clusters and are not aggregated.
    """
    resolver = resolver or RoomResolver(slug if registered else None)
    if keys is not None and len(keys) != len(rounds):
        raise ValueError("the round keys and replay files disagree on the round count")
    deaths: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    sources: list[dict[str, Any]] = []
    counts: dict[str, int] = defaultdict(int)
    roster: dict[tuple[str, str | None], dict[str, Any]] = {}
    played: dict[str, int] = defaultdict(int)
    for index, round_record in enumerate(rounds):
        name, revision = files[index]
        key = keys[index] if keys is not None else None
        round_pairs, by_name = _roster_for_round(round_record)
        for pair_key, pair in round_pairs.items():
            roster.setdefault(pair_key, pair)
        for entries in by_name.values():
            for entry in entries:
                played[entry["name"]] += 1
        if key is not None:
            sources.append({"file": name, "revision": revision, "round": round_record.get("number"),
                            "realMatch": key.get("realMatch"), "realRound": key.get("realRound")})
        groups: dict[Any, list[tuple[int, Mapping[str, Any]]]] = {}
        for event_index, event in enumerate(round_record.get("events") or []):
            if not isinstance(event, Mapping) or event.get("type") not in ("kill", "death"):
                continue
            victim_name = _event_victim_name(event)
            group_key = ("name", victim_name) if victim_name is not None else ("event", event_index)
            groups.setdefault(group_key, []).append((event_index, event))
        for group_key, group_events in groups.items():
            counts["deaths"] += 1
            if group_key[0] != "name":
                counts["victimNotInRoster"] += 1
                continue
            victim_name = group_key[1]
            candidates = by_name.get(victim_name) or []
            if len(candidates) > 1:
                counts["ambiguousVictim"] += 1
                continue
            if not candidates:
                counts["victimNotInRoster"] += 1
                continue
            victim = candidates[0]
            selected = _select_death_event(round_record, group_events, victim_name, floors)
            if selected is None:
                counts["victimNotInRoster"] += 1
                continue
            _, event_index, event, result = selected
            if result["floor"] is None:
                code = "noTimedPosition" if result["reason"] == REASON_NO_POSITION else "noSupportedFloor"
                counts[code] += 1
                skipped.append({"player": victim["name"], "profileId": victim.get("profileId"), "reason": code,
                                "file": name, "round": round_record.get("number"),
                                **({"_realMatch": key.get("realMatch"), "_realRound": key.get("realRound")}
                                   if key is not None else {})})
                continue
            point = result["point"]
            room = resolver.near(result["floor"], point["x"], point["y"]) if registered else None
            counts["eligible"] += 1
            feed_index = event.get("feedIndex")
            deaths.append({
                "round": round_record.get("number"), "file": name, "revision": revision,
                "eventIndex": event_index,
                "feedIndex": feed_index if isinstance(feed_index, int) and not isinstance(feed_index, bool) else None,
                "t": _round(event["t"], 3), "clock": event.get("clock"),
                "phase": event.get("phase"), "player": victim["name"], "profileId": victim.get("profileId"),
                "side": victim.get("side"), "operator": victim.get("operator"),
                "floor": result["floor"], "point": [_round(point["x"]), _round(point["y"]), _round(point["z"])],
                "room": room[0] if room else None, "roomDistance": _round(room[1]) if room else None,
                "setupCount": result["count"],
                "setups": [{
                    "label": item["candidate"]["label"], "operator": item["candidate"]["operator"],
                    "distance": _round(item["distance"]), "age": _round(item["age"], 1),
                    # Exact payload values: the viewer matches a placement by them.
                    "time": item["candidate"]["time"],
                    "point": [item["candidate"]["x"], item["candidate"]["y"], item["candidate"]["z"]],
                    **({"basis": item["candidate"]["basis"]} if item["candidate"].get("basis") else {}),
                } for item in result["choices"]],
                **({"_realMatch": key.get("realMatch"), "_realRound": key.get("realRound")}
                   if key is not None else {}),
            })
    return {
        "schema": SCHEMA, "algorithm": ALGORITHM, "map": {"slug": slug, "registered": bool(registered)},
        "rounds": len(rounds), "roster": list(roster.values()), "roundsPlayed": dict(played),
        "counts": dict(counts), "skipped": skipped, "deaths": deaths, "_sources": sources,
    }


# -- aggregation across matches ---------------------------------------------


def resolve_identity(records: Iterable[Mapping[str, Any]], player: str,
                     profile: str | None = None) -> dict[str, Any]:
    """Resolve a query to one profile, a name-only identity, or fail closed.

    Multiple distinct profile ids for one display name are ambiguous and never
    unioned. A supplied profile is accepted only when the analysed rosters pair
    it with the requested display name. When a profile is resolved, name-only
    roster entries are deliberately left out.
    """
    requested = player.strip() if isinstance(player, str) else ""
    wanted = requested.casefold()
    supplied = profile.strip() if isinstance(profile, str) and profile.strip() else None
    pairs: list[tuple[str, str | None]] = []
    for record in records:
        for entry in record.get("roster") or []:
            if not isinstance(entry, Mapping):
                continue
            name = entry.get("name")
            if not isinstance(name, str) or not name:
                continue
            raw = entry.get("profileId")
            pairs.append((name, raw if isinstance(raw, str) and raw else None))
    matching_profile = [(name, pid) for name, pid in pairs if pid == supplied] if supplied else []
    if supplied is not None and not matching_profile:
        if any(pid and name.casefold() == wanted for name, pid in pairs):
            return {"status": "ambiguous", "profiles": set(), "name": None,
                    "message": "The selected profile could not be verified against the analysed matches."}
        supplied = None  # nothing analysed contradicts it yet; resolve by name
    if supplied is not None:
        named = [name for name, _ in matching_profile if name.casefold() == wanted]
        if not named:
            return {"status": "ambiguous", "profiles": set(), "name": None,
                    "message": "The analysed matches know this account only under another name. "
                               "If matches are still pending, analyse them."}
        return {"status": "profile", "profiles": {supplied}, "name": named[0], "message": None}
    matching = [(name, pid) for name, pid in pairs if name.casefold() == wanted]
    profile_ids = sorted({pid for _, pid in matching if pid})
    if len(profile_ids) > 1:
        return {"status": "ambiguous", "profiles": set(), "name": None,
                "message": "More than one account has this display name in the analysed matches. "
                           "Open a decoded match for this player so the verified profile can narrow the query."}
    if len(profile_ids) == 1:
        chosen = profile_ids[0]
        name = next(name for name, pid in matching if pid == chosen)
        return {"status": "profile", "profiles": {chosen}, "name": name, "message": None}
    name = matching[0][0] if matching else requested
    return {"status": "name", "profiles": set(), "name": name, "message": None}


def resolve_profiles(records: Iterable[Mapping[str, Any]], player: str,
                     profile: str | None = None) -> tuple[set[str], str | None]:
    """One resolved profile id behind ``player`` plus the display name, or empty.

    Ambiguous same-name identities fail closed with no profile and no name
    instead of unioning several accounts.
    """
    identity = resolve_identity(records, player, profile)
    if identity["status"] == "profile":
        return set(identity["profiles"]), identity["name"]
    if identity["status"] == "name":
        return set(), identity["name"]
    return set(), None


def _is_player(entry: Mapping[str, Any], name: str, profiles: set[str]) -> bool:
    profile = entry.get("profileId")
    if profiles:
        return isinstance(profile, str) and profile in profiles
    if profile:
        return False
    return str(entry.get("name", "")).casefold() == name.casefold()


def canonical_sources(matches: Sequence[Mapping[str, Any]]) -> dict[str, tuple[str, str]]:
    """One readable source per real round across match folders and perspectives.

    Preference is the first copy by played time, match id, source order and file
    name. Only sources from records that actually decoded are present, so an
    excluded or unreadable preferred copy never suppresses another copy.
    """
    best: dict[str, tuple[tuple, tuple[str, str]]] = {}
    for match in matches:
        record = match.get("record") or {}
        match_id = match.get("matchId")
        played = match.get("playedAt") or ""
        for order, source in enumerate(record.get("_sources") or []):
            if not isinstance(source, Mapping):
                continue
            real_round, file = source.get("realRound"), source.get("file")
            if not isinstance(real_round, str) or not isinstance(file, str):
                continue
            rank = (played, str(match_id or ""), order, file)
            if real_round not in best or rank < best[real_round][0]:
                best[real_round] = (rank, (match_id, file))
    return {key: value[1] for key, value in best.items()}


def _source_allowed(row: Mapping[str, Any], match_id: Any, canonical: Mapping[str, tuple[str, str]]) -> bool:
    real_round = row.get("_realRound")
    if isinstance(real_round, str) and real_round in canonical:
        return canonical[real_round] == (match_id, row.get("file"))
    return True


def aggregate(matches: Sequence[Mapping[str, Any]], player: str, *, min_deaths: int = MIN_DEATHS,
              min_matches: int = MIN_MATCHES, profile: str | None = None) -> dict[str, Any]:
    """Group one player's eligible deaths into recurring patterns.

    ``matches`` are ``{"matchId", "name", "playedAt", "record"}`` with a record
    from :func:`extract_match`. A pattern needs ``min_deaths`` deaths across
    ``min_matches`` distinct real matches; the setup rows count only deaths with
    an earlier placement within 5 m. A row whose private real match is None came
    from an unidentified recording: it may be a copy of another, so it is only
    counted in ``deaths.unidentified``.
    """
    entries = list(matches)
    identity = resolve_identity((m["record"] for m in entries), player, profile)
    if identity["status"] == "ambiguous":
        return {"player": player, "identity": {"status": "ambiguous", "message": identity["message"]},
                "matchesConsidered": 0, "excludedMatches": [],
                "deaths": {"eligible": 0, "noTimedPosition": 0, "noSupportedFloor": 0,
                           "onUnregisteredMaps": 0, "unidentified": 0, "total": 0},
                "patterns": []}
    profiles, name = identity["profiles"], identity["name"] or player
    canonical = canonical_sources(entries)
    considered_real: set[str] = set()
    excluded: list[dict[str, Any]] = []
    rows: list[dict[str, Any]] = []
    totals = defaultdict(int)
    for match in entries:
        record = match["record"]
        match_id = match["matchId"]
        mine = [entry for entry in record.get("roster") or [] if _is_player(entry, name, profiles)]
        if not mine:
            same_name = any(str(entry.get("name", "")).casefold() == name.casefold()
                            for entry in record.get("roster") or [])
            excluded.append({"matchId": match_id, "name": match.get("name"),
                             "reason": REASON_UNTIED_NAME if same_name else REASON_NOT_IN_ROSTER})
            continue
        sources = [source for source in record.get("_sources") or [] if isinstance(source, Mapping)]
        if sources:
            considered_real.update(s["realMatch"] for s in sources if isinstance(s.get("realMatch"), str))
        else:
            considered_real.add(match.get("_realMatch") or match_id)
        own = [d for d in record["deaths"]
               if _source_allowed(d, match_id, canonical)
               and _is_player({"profileId": d.get("profileId"), "name": d.get("player")}, name, profiles)]
        for item in record.get("skipped") or []:
            if (_source_allowed(item, match_id, canonical)
                    and _is_player({"profileId": item.get("profileId"), "name": item["player"]}, name, profiles)):
                totals["unidentified" if _unidentified(item) else item["reason"]] += 1
        for death in own:
            if _unidentified(death):
                totals["unidentified"] += 1
                continue
            rows.append({**death, "matchId": match_id, "matchName": match.get("name"),
                         "playedAt": match.get("playedAt"), "mapSlug": record["map"]["slug"],
                         "registered": record["map"]["registered"], "mapName": record["map"].get("name")})
    comparable = [row for row in rows if row["registered"] and row["mapSlug"]]
    skipped_map_deaths = len(rows) - len(comparable)
    patterns = _patterns(comparable, min_deaths, min_matches)
    # "eligible" counts only deaths on registered floors, the ones patterns can
    # use. Deaths on unregistered maps are counted separately, never dropped.
    return {"player": name, "identity": {"status": identity["status"]},
            "matchesConsidered": len(considered_real), "excludedMatches": excluded,
            "deaths": {"eligible": len(comparable), "noTimedPosition": totals["noTimedPosition"],
                       "noSupportedFloor": totals["noSupportedFloor"],
                       "onUnregisteredMaps": skipped_map_deaths, "unidentified": totals["unidentified"],
                       "total": len(rows) + totals["noTimedPosition"] + totals["noSupportedFloor"]
                       + totals["unidentified"]},
            "patterns": patterns}


def _unidentified(row: Mapping[str, Any]) -> bool:
    """Extracted with a private key, but the header did not say which match."""
    return "_realMatch" in row and not row["_realMatch"]


def _public(row: Mapping[str, Any]) -> dict[str, Any]:
    out = {key: value for key, value in row.items()
           if not str(key).startswith("_")
           and key not in ("profileId", "registered", "mapName", "mapSlug")}
    out["setups"] = list(row.get("setups") or [])
    return out


def _group(rows: Sequence[Mapping[str, Any]], key: Any) -> dict[tuple, list[Mapping[str, Any]]]:
    groups: dict[tuple, list[Mapping[str, Any]]] = defaultdict(list)
    for row in rows:
        groups[key(row)].append(row)
    return groups


def _pattern(kind: str, key: tuple, deaths: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    slug, floor, side, area = key
    ordered = sorted(deaths, key=lambda d: (d.get("playedAt") or "", d["matchId"], d["round"] or 0, d["t"] or 0))
    return {
        "id": hashlib.sha1(json.dumps([kind, *key]).encode()).hexdigest()[:12],
        "kind": kind, "map": slug, "mapName": ordered[0].get("mapName"), "floor": floor, "side": side, "area": area,
        "deaths": len(ordered), "matches": len({d.get("_realMatch") or d["matchId"] for d in ordered}),
        "nearSetup": sum(1 for d in ordered if d["setupCount"]),
        "rows": [_public(d) for d in ordered],
    }


def _patterns(rows: Sequence[Mapping[str, Any]], min_deaths: int, min_matches: int) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    def keep(kind: str, groups: Mapping[tuple, Sequence[Mapping[str, Any]]]) -> None:
        for key, deaths in groups.items():
            if (len(deaths) >= min_deaths
                    and len({d.get("_realMatch") or d["matchId"] for d in deaths}) >= min_matches):
                out.append(_pattern(kind, key, deaths))

    floor_key = lambda r: (r["mapSlug"], r["floor"], r["side"], None)  # noqa: E731
    keep("area", _group(rows, floor_key))
    keep("setup", _group([r for r in rows if r["setupCount"]], floor_key))
    keep("room", _group([r for r in rows if r["room"]],
                        lambda r: (r["mapSlug"], r["floor"], r["side"], r["room"])))
    kind_order = {"setup": 0, "room": 1, "area": 2}
    out.sort(key=lambda p: (-p["deaths"], -p["matches"], kind_order[p["kind"]], p["map"], p["floor"]))
    return out


__all__ = ["ALGORITHM", "MIN_DEATHS", "MIN_MATCHES", "PLACEMENT_LABELS", "ROOM_RADIUS", "RoomResolver",
           "SETUP_RADIUS", "aggregate", "canonical_sources", "elimination_point", "extract_match", "find_setups",
           "geometry_stamp", "observed_victim_point", "parse_json_number", "resolve_identity", "resolve_profiles"]
