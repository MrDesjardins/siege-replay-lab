"""Decode build-gated per-weapon ammunition observations in saved replays.

The saved stream carries a per-weapon magazine counter as a standard 18-byte
property record, the same shape as the confirmed player-HP property::

    [0x23][weapon entity u32 LE][00 00 00 00][77 CA 96 DE][04][value u32 LE]

One decrement is observed per shot; an upward jump is a reload or a pickup.
A decrement that arrives in a multi-field update whose running total is
unchanged is a magazine/reserve transfer, not fire. The counter is real and
correlates with the killer's weapon at an elimination (see
``docs/research/AMMO.md``). Its exact field name (magazine vs. loaded
magazine + chamber) and the weapon's identity are not decoded on this build.

Owner join (inferred, build 10050079): each player's prefix block enumerates
persistent entity refs, and the same refs recur exactly 20 or 27 bytes before
that player's weapon-init blocks. A ref that occurs in exactly one player's
prefix block names the weapon entity. Two refs at those offsets that name
different players make the weapon unowned. This is inferred from the byte
stream; it is not checked against independent footage.

Timing reuses the player-HP join: an observation inside a snapshot-matched
timer group takes that group's snapshot tick (``group_tick``); otherwise the
existing clock anchors interpolate a tick (``clock_anchor``) only when the
observation is bracketed by anchors. Observations outside that span stay
untimed and invalidate carry-forward freshness. Deltas are derived in source
byte order; a transition whose projected time is non-monotonic keeps its
value change but loses its time.

This module only reports recorded values. It never invents a magazine, a shot
or a reload, and a ``reload`` is labelled "reload or pickup".
"""

from bisect import bisect_right
from collections import defaultdict
import re
import struct
import time

from . import extract, player_health

BUILD = 10050079
AMMO_TAG = bytes.fromhex("77 ca 96 de 04")
INIT_MAGIC = bytes.fromhex("5f 85 cc 85")
OWNER_REF_OFFSETS = (20, 27)
OWNER_SCAN_RADIUS = 64
MAX_COUNTER = 250
BEFORE_S = 3.0
AFTER_S = 5.0
CORRELATION_AFTER_S = 0.5
MID_RELOAD_S = 2.5
FRESH_S = 3.0
LOW_AMMO = 3
PROFILE_RE = re.compile(rb"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}"
                        rb"-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
AMMO_FIELD_SIZE = player_health.OBJECT_FIELD.size


class DeadlineReached(Exception):
    """Optional work exceeded the caller's wall-clock budget."""


def _valid_counter(value):
    return 0 <= value <= MAX_COUNTER


def ammo_records(stream):
    """Yield ``(offset, weapon_entity, value)`` for owned ammo property records.

    ``value`` is ``None`` for an implausible counter (above 250, including
    ``0xffffffff``); the caller keeps the observation so freshness cannot
    silently bridge a rejected value.
    """
    for offset in extract.find_all(stream, AMMO_TAG):
        start = offset - player_health.TAG_OFFSET
        field = player_health.object_field(stream, start, AMMO_TAG)
        if field is None:
            continue
        ref, value = field
        if ref >> 24 != 0xF0:
            continue
        yield start, ref, value if _valid_counter(value) else None


def update_fields(stream, start):
    """Extra ``(hash, value)`` fields carried after an ammo property record."""
    fields = []
    position = start + AMMO_FIELD_SIZE
    for _ in range(8):
        if (position + 10 > len(stream) or stream[position] not in (0x22, 0x23)
                or stream[position + 5] != 0x04):
            break
        fields.append((struct.unpack_from("<I", stream, position + 1)[0],
                       struct.unpack_from("<I", stream, position + 6)[0]))
        position += 10
    return fields


def _running_total(fields, value):
    """The observed magazine+reserve total in an update, when it carries one.

    The hash labels are inconsistent on this build, so the total is taken from
    the largest extra value at least as large as the magazine value. A firing
    packet that only repeats the magazine has no total.
    """
    candidates = [field_value for _hash, field_value in fields
                  if field_value >= value]
    return max(candidates) if candidates else None


def weapon_inits(stream, entities):
    """First init-block offset for each ammo weapon entity.

    ``5F 85 CC 85`` is a weapon-init block; the kind byte at +4 selects the
    entity field layout. Only observed kinds with an entity are accepted:
    ``0x1A`` stores it at +9, ``0x22`` at +16.
    """
    entities = set(entities)
    inits = {}
    position = stream.find(INIT_MAGIC)
    while position != -1:
        kind = stream[position + 4] if position + 4 < len(stream) else None
        entity = None
        if kind == 0x1A and position + 13 <= len(stream):
            entity = struct.unpack_from("<I", stream, position + 9)[0]
        elif kind == 0x22 and position + 20 <= len(stream):
            entity = struct.unpack_from("<I", stream, position + 16)[0]
        if entity in entities and entity not in inits:
            inits[entity] = position
        position = stream.find(INIT_MAGIC, position + 1)
    return inits


def _nearby_refs(stream, init_offset):
    """Refs at the observed -20/-27 owner layouts, plus a research distance map."""
    observed = {}
    research = defaultdict(list)
    for back in OWNER_REF_OFFSETS:
        position = init_offset - back
        if position < 0:
            continue
        value = struct.unpack_from("<I", stream, position)[0]
        if value >> 24 == 0xF0:
            observed[back] = value
    lo = max(0, init_offset - OWNER_SCAN_RADIUS)
    hi = min(len(stream) - 4, init_offset + OWNER_SCAN_RADIUS)
    for position in range(lo, hi):
        value = struct.unpack_from("<I", stream, position)[0]
        if value >> 24 == 0xF0:
            research[value].append(abs(position - init_offset))
    return observed, research


def owner_map(stream, frames, players, entities, *, deadline=None):
    """Weapon entity -> inferred owner from unique persistent prefix refs.

    Only the observed ``-20`` and ``-27`` layouts name an owner. Other
    distances stay research counters and never create a join. Two layouts
    naming different players make the weapon unowned.
    """
    if not frames:
        return {}
    snapshot_start = frames[0][0]
    properties = list(player_health.current_properties(stream))
    prefix = [row for row in properties if row[0] < snapshot_start]
    roster = {player["profileID"].casefold(): player["username"]
              for player in players if player.get("profileID")}
    inits = weapon_inits(stream, entities)
    if not inits:
        return {}

    observed_refs = {}
    for entity, offset in inits.items():
        observed, _research = _nearby_refs(stream, offset)
        observed_refs[entity] = observed

    candidates = {value for observed in observed_refs.values()
                  for value in observed.values()}

    block_players = defaultdict(set)
    for index, (offset, _ref, _value) in enumerate(prefix):
        if deadline is not None and index % 64 == 0 and time.monotonic() > deadline:
            raise DeadlineReached
        end = prefix[index + 1][0] if index + 1 < len(prefix) else snapshot_start
        names = {roster.get(match.group().decode("ascii").casefold())
                 for match in PROFILE_RE.finditer(stream, offset, end)} - {None}
        if len(names) != 1:
            continue
        name = next(iter(names))
        for position in range(offset, end - 4):
            value = struct.unpack_from("<I", stream, position)[0]
            if value in candidates:
                block_players[value].add(name)
    unique = {value: next(iter(names)) for value, names in block_players.items()
              if len(names) == 1}

    result = {}
    for entity, observed in observed_refs.items():
        matches = [(back, unique[value]) for back, value in observed.items()
                   if value in unique]
        names = {name for _back, name in matches}
        if len(names) == 1:
            result[entity] = {"player": next(iter(names)),
                              "distance": min(back for back, _name in matches),
                              "basis": "prefix-ref inferred"}
    return result


def _anchor_interpolator(anchors):
    """One sorted, de-duplicated anchor index shared by every observation."""
    usable = []
    for anchor in sorted(anchors or (), key=lambda item: item[0]):
        if not usable or anchor[0] != usable[-1][0]:
            usable.append(anchor)
    if len(usable) < 2:
        return lambda offset: None
    offsets = [anchor[0] for anchor in usable]

    def at(offset):
        index = max(0, min(bisect_right(offsets, offset) - 1, len(usable) - 2))
        (o1, t1, _s1), (o2, t2, _s2) = usable[index], usable[index + 1]
        return t1 + (t2 - t1) * (offset - o1) / (o2 - o1)

    return at


def timed_rows(stream, frames, *, time_for_tick, anchors=None, deadline=None):
    """Yield timed ammo observations with their timing basis."""
    if not frames:
        return
    snapshot_end = extract.frame_end(stream, frames)
    frame_ticks = {tick for _, tick, _ in frames}
    countdowns = player_health.countdown_pairs(stream, snapshot_end)
    timers = {ref for _, ref, _ in countdowns}
    groups = player_health.timer_groups(stream, snapshot_end, timers, frame_ticks)
    group_starts = [group[0] for group in groups]
    anchor_at = _anchor_interpolator(anchors) if anchors else None

    for index, (offset, ref, value) in enumerate(ammo_records(stream)):
        if deadline is not None and index % 256 == 0 and time.monotonic() > deadline:
            raise DeadlineReached
        tick = None
        basis = None
        if offset >= snapshot_end:
            group_index = bisect_right(group_starts, offset) - 1
            if group_index >= 0:
                start, end, timer_start, _tick, snapshot_tick, _ms = groups[group_index]
                if timer_start + AMMO_FIELD_SIZE <= offset <= end:
                    tick, basis = snapshot_tick, "group_tick"
        if tick is None and anchor_at is not None and extract.packet_bracketed(offset, anchors):
            candidate = anchor_at(offset)
            if candidate is not None:
                tick, basis = candidate, "clock_anchor"
        at = time_for_tick(tick) if tick is not None else None
        if at is not None and at < 0:
            at = None
        yield {"offset": offset, "entity": ref, "value": value,
               "t": float(at) if at is not None else None,
               "tick": tick if at is not None else None,
               "timeBasis": basis if at is not None else None,
               "fields": update_fields(stream, offset)}


def series_from_rows(rows):
    """Aggregate observations in source byte order into samples and transitions."""
    by_entity = defaultdict(list)
    for row in rows:
        by_entity[row["entity"]].append(row)

    weapons = []
    for entity, items in by_entity.items():
        items.sort(key=lambda row: (row["offset"]))
        samples = []
        unsupported = []
        shots = []
        reloads = []
        transfers = []
        last_timed_t = None
        last_value = None
        last_total = None
        for row in items:
            value = row["value"]
            if value is None:
                unsupported.append(row["offset"])
                continue
            fields = row.get("fields") or []
            total = _running_total(fields, value)
            projected_at = row.get("t")
            at = projected_at
            conflict = False
            if projected_at is not None and last_timed_t is not None and projected_at < last_timed_t - 1e-9:
                at = None
                conflict = True
            if projected_at is None:
                unsupported.append(row["offset"])
            elif conflict:
                unsupported.append(row["offset"])
            else:
                last_timed_t = at
                samples.append({"t": round(at, 3), "tick": row.get("tick"),
                                "value": value,
                                "timeBasis": row.get("timeBasis"),
                                "offset": row["offset"]})
            # A globally untimed observation still moves the state forward, but
            # its transition has no place on the playback axis. Keep only the
            # non-monotonic source-order transitions the caller can flag.
            if last_value is not None and projected_at is not None:
                event = {"t": round(at, 3) if at is not None else None,
                         "offset": row["offset"],
                         "timeBasis": row.get("timeBasis") if at is not None else None,
                         "timeUnknown": conflict}
                if value < last_value:
                    event.update({"from": last_value, "to": value})
                    transfer = (len(fields) >= 2 and total is not None
                                and last_total is not None and total == last_total)
                    if transfer:
                        transfers.append(event)
                    else:
                        event["rounds"] = last_value - value
                        shots.append(event)
                elif value > last_value:
                    event.update({"from": last_value, "to": value})
                    reloads.append(event)
            last_value = value
            if total is not None:
                last_total = total
        weapons.append({"entity": f"{entity:08x}", "samples": samples,
                        "unsupported": sorted(unsupported),
                        "shots": shots, "shotCount": len(shots),
                        "reloads": reloads, "reloadCount": len(reloads),
                        "transfers": transfers, "transferCount": len(transfers)})
    weapons.sort(key=lambda weapon: weapon["entity"])
    return weapons


def tracks(stream, frames, raw, *, time_for_tick, anchors=None, deadline=None):
    """Per-round weapon ammunition series with inferred owners.

    Returns ``{"weapons": [...], "coverage": {...}}``. Each weapon carries
    ``entity``, ``owner`` (player name or null), ``ownerBasis``,
    ``ownerRefDistance``, ``samples`` and the derived ``shots`` / ``reloads``.
    """
    empty = {"weapons": [], "coverage": {"entities": 0, "owned": 0, "samples": 0,
                                         "shots": 0, "reloads": 0,
                                         "transfers": 0}}
    if str(raw.get("codeVersion")) != str(BUILD) or not frames:
        return empty
    rows = list(timed_rows(stream, frames, time_for_tick=time_for_tick,
                           anchors=anchors, deadline=deadline))
    weapons = [weapon for weapon in series_from_rows(rows)
               if weapon["samples"]
               or any(event.get("t") is not None
                      for event in weapon["shots"] + weapon["reloads"])]
    if not weapons:
        return empty
    entities = {int(weapon["entity"], 16) for weapon in weapons}
    owners = owner_map(stream, frames, raw.get("players") or [], entities,
                       deadline=deadline)
    for weapon in weapons:
        info = owners.get(int(weapon["entity"], 16))
        weapon["owner"] = info["player"] if info else None
        weapon["ownerBasis"] = info["basis"] if info else None
        weapon["ownerRefDistance"] = info["distance"] if info else None
    coverage = {
        "entities": len(weapons),
        "owned": sum(1 for weapon in weapons if weapon["owner"] is not None),
        "samples": sum(len(weapon["samples"]) for weapon in weapons),
        "shots": sum(weapon["shotCount"] for weapon in weapons),
        "reloads": sum(weapon["reloadCount"] for weapon in weapons),
        "transfers": sum(weapon["transferCount"] for weapon in weapons),
    }
    return {"weapons": weapons, "coverage": coverage}


def _fresh_sample(weapon, t):
    """Latest supported counter at or before ``t`` inside the freshness bound."""
    if weapon is None:
        return None, None, "weapon owner not resolved"
    samples = weapon.get("samples") or []
    if not samples:
        return None, None, "no timed counter"
    index = bisect_right([sample["t"] for sample in samples], t + 1e-9) - 1
    if index < 0:
        return None, None, "no counter before the elimination"
    sample = samples[index]
    age = round(t - sample["t"], 3)
    if age > FRESH_S + 1e-9:
        return None, None, f"counter older than {FRESH_S:g} s"
    bound = samples[index + 1]["offset"] if index + 1 < len(samples) else None
    for offset in weapon.get("unsupported") or ():
        if offset > sample["offset"] and (bound is None or offset < bound):
            return None, None, "intervening untimed counter"
    return sample, age, None


def correlation_drops(weapon, t):
    """Research-only correlation statistic: the probe's asymmetric window.

    This is not a user-facing fired count. The reported killer count uses
    drops strictly before the kill; this helper retains ``[-3, +0.5]`` so the
    saved-corpus correlation can still be reproduced.
    """
    return [shot for shot in weapon.get("shots") or []
            if shot["t"] is not None
            and t - BEFORE_S - 1e-9 <= shot["t"] <= t + CORRELATION_AFTER_S + 1e-9]


def _pick_weapon(weapons, t):
    """The weapon most likely in hand at ``t``; drops after death never count."""
    best = None
    for weapon in weapons:
        drops = [shot for shot in weapon["shots"]
                 if shot["t"] is not None
                 and t - BEFORE_S - 1e-9 <= shot["t"] < t - 1e-9]
        sample, age, _reason = _fresh_sample(weapon, t)
        if drops:
            score = (0, -max(shot["t"] for shot in drops))
        elif sample is not None:
            score = (1, age)
        else:
            continue
        if best is None or score < best[0]:
            best = (score, weapon)
    return best[1] if best is not None else None


def _mag_field(weapon, t):
    sample, age, reason = _fresh_sample(weapon, t)
    if sample is None:
        return None, None, reason
    return sample["value"], age, None


def _mid_reload(weapon, t):
    """Conservative reload-in-progress: a fresh low counter and a later jump.

    Absence of an upward jump stays unknown; the replay cannot show that a
    reload was not in progress.
    """
    sample, _age, _reason = _fresh_sample(weapon, t)
    if sample is None or sample["value"] > LOW_AMMO:
        return None
    if any(reload["t"] is not None
           and t < reload["t"] <= t + MID_RELOAD_S + 1e-9
           for reload in weapon["reloads"]):
        return True
    return None


def _empty_summary(kill, reason):
    return {
        "feedIndex": kill.get("feedIndex"),
        "killer": kill.get("killer"),
        "victim": kill.get("victim"),
        "t": None,
        "timeBasis": None, "tick": None,
        "killerWeapon": None, "killerOwnerBasis": None,
        "killerShotsBefore": None, "killerRoundsBefore": None,
        "killerMagAtKill": None, "killerMagAgeS": None,
        "killerReloadedAfter": None, "killerKnown": False,
        "victimWeapon": None, "victimOwnerBasis": None,
        "victimMagAtDeath": None, "victimMagAgeS": None,
        "victimMidReload": None, "victimKnown": False,
        "killerReason": None, "victimReason": None,
        "known": False, "reason": reason,
    }


def kill_summaries(kills, weapons):
    """Per-elimination ammunition summary from the decided ammunition series.

    ``kills`` must carry a packet-bracketed elimination ``t`` (``timeBasis ==
    "packet_bracketed"``). Anything else leaves the ammo-at-death fields null
    with reason ``no packet-timed elimination``. A side without a resolved,
    fresh counter keeps null fields and a reason; nothing is guessed.
    """
    by_owner = defaultdict(list)
    for weapon in weapons:
        if weapon.get("owner") is not None:
            by_owner[weapon["owner"]].append(weapon)

    summaries = []
    for kill in kills:
        t = kill.get("t")
        if t is None or kill.get("timeBasis") != "packet_bracketed":
            summaries.append(_empty_summary(kill, "no packet-timed elimination"))
            continue
        t = float(t)
        summary = _empty_summary(kill, None)
        summary.update({"t": round(t, 3), "timeBasis": "packet_bracketed",
                        "tick": kill.get("tick")})

        killer_weapons = by_owner.get(kill.get("killer"), [])
        killer_weapon = _pick_weapon(killer_weapons, t)
        if killer_weapon is not None:
            drops = [shot for shot in killer_weapon["shots"]
                     if shot["t"] is not None
                     and t - BEFORE_S - 1e-9 <= shot["t"] < t - 1e-9]
            mag, age, mag_reason = _mag_field(killer_weapon, t)
            later = [sample for sample in killer_weapon["samples"]
                     if sample["t"] > t + AFTER_S + 1e-9]
            reloaded = any(reload["t"] is not None
                           and t < reload["t"] <= t + AFTER_S + 1e-9
                           for reload in killer_weapon["reloads"])
            summary.update({
                "killerWeapon": killer_weapon["entity"],
                "killerOwnerBasis": killer_weapon.get("ownerBasis"),
                "killerShotsBefore": len(drops),
                "killerRoundsBefore": sum(shot["rounds"] for shot in drops),
                "killerMagAtKill": mag,
                "killerMagAgeS": age,
                "killerReloadedAfter": True if reloaded else (False if later else None),
                "killerKnown": bool(drops or mag is not None),
                "killerReason": mag_reason if mag is None else None,
            })
        elif killer_weapons:
            reasons = [reason for weapon in killer_weapons
                       for reason in (_fresh_sample(weapon, t)[2],) if reason]
            summary["killerReason"] = (reasons[0] if reasons
                                       else "no fresh killer counter near the elimination")
        else:
            summary["killerReason"] = "killer weapon owner not resolved"

        victim_weapon = _pick_weapon(by_owner.get(kill.get("victim"), []), t)
        if victim_weapon is not None:
            mag, age, mag_reason = _mag_field(victim_weapon, t)
            summary.update({
                "victimWeapon": victim_weapon["entity"],
                "victimOwnerBasis": victim_weapon.get("ownerBasis"),
                "victimMagAtDeath": mag,
                "victimMagAgeS": age,
                "victimMidReload": _mid_reload(victim_weapon, t),
                "victimKnown": mag is not None,
                "victimReason": mag_reason,
            })
        elif by_owner.get(kill.get("victim")):
            reasons = [reason for weapon in by_owner[kill["victim"]]
                       for reason in (_fresh_sample(weapon, t)[2],) if reason]
            summary["victimReason"] = (reasons[0] if reasons
                                       else "no fresh victim counter near the elimination")
        else:
            summary["victimReason"] = "victim weapon owner not resolved"

        summary["known"] = summary["killerKnown"] or summary["victimKnown"]
        if not summary["known"]:
            summary["reason"] = (summary["killerReason"]
                                 or summary["victimReason"])
        elif not summary["killerKnown"]:
            summary["reason"] = "killer counter not resolved"
        elif not summary["victimKnown"]:
            summary["reason"] = "victim counter not resolved"
        summaries.append(summary)
    return summaries


def packet_elimination_times(stream, raw, indices, *, anchors=None, frames=None,
                             fit=None):
    """Feed index -> packet-bracketed elimination time.

    Only an exact kill-feed packet inside the clock-anchor span defines an
    elimination time here. Both Live and native ammo summaries use this same
    mapping so one feed index cannot resolve to two different times.
    """
    if str(raw.get("codeVersion")) != str(BUILD):
        return {}
    anchors = extract.parse_anchors(stream) if anchors is None else anchors
    if len(anchors) < 4 or extract.has_extended_custom_clock(stream, raw, anchors):
        return {}
    frames = extract.find_frames(stream) if frames is None else frames
    if not frames:
        return {}
    fit = extract.clock_fit(anchors) if fit is None else fit
    names = [player["username"] for player in raw.get("players") or []]
    feed = extract.parse_feed(stream, frames, names)
    wanted = set(indices)
    times = {}
    for index, _event, _kind, _killer, _victim, offset, _planted in extract.death_feed(
            raw.get("matchFeedback") or [], feed):
        if index not in wanted or offset is None:
            continue
        if not extract.packet_bracketed(offset, anchors):
            continue
        tick = extract.tick_at_offset(anchors, offset)
        if tick is None:
            continue
        times[index] = {"t": round(fit["a"] * tick + fit["b"], 3),
                        "tick": tick, "timeBasis": "packet_bracketed"}
    return times


def summaries_for_deaths(stream, raw, deaths, *, deadline=None):
    """Ammunition summaries for round_lab deaths, keyed by feed index.

    Shared by the Live Review payload and tests. Returns ``{}`` when the build
    is unsupported, the clock is an extended Custom countdown, or no verified
    anchors exist. It never fabricates a time from the feed label.
    """
    if str(raw.get("codeVersion")) != str(BUILD):
        return {}
    anchors = extract.parse_anchors(stream)
    if len(anchors) < 4 or extract.has_extended_custom_clock(stream, raw, anchors):
        return {}
    frames = extract.find_frames(stream)
    if not frames:
        return {}
    fit = extract.clock_fit(anchors)
    to_time = lambda tick: fit["a"] * tick + fit["b"]
    ammo = tracks(stream, frames, raw, time_for_tick=to_time, anchors=anchors,
                  deadline=deadline)
    if not ammo["weapons"]:
        return {}
    indices = {death.get("index") for death in deaths
               if death.get("index") is not None}
    times = packet_elimination_times(stream, raw, indices, anchors=anchors,
                                     frames=frames, fit=fit)
    kills = []
    for death in deaths:
        info = times.get(death.get("index")) or {}
        kills.append({"feedIndex": death.get("index"),
                      "killer": death.get("killer"),
                      "victim": death.get("victim"),
                      "t": info.get("t"), "tick": info.get("tick"),
                      "timeBasis": info.get("timeBasis")})
    return {row["feedIndex"]: row for row in kill_summaries(kills, ammo["weapons"])
            if row["feedIndex"] is not None}
