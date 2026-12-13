"""Decode build-gated per-weapon ammunition observations in saved replays.

The saved stream carries a per-weapon magazine counter as a standard 18-byte
property record, the same shape as the confirmed player-HP property::

    [0x23][weapon entity u32 LE][00 00 00 00][77 CA 96 DE][04][value u32 LE]

One decrement is observed per shot; an upward jump is a reload or a pickup.
The counter is real and correlates with the killer's weapon at an elimination
(see ``docs/research/AMMO.md``). Its exact field name (magazine vs. loaded
magazine + chamber) and the weapon's identity are not decoded on this build.

Owner join (inferred, build 10050079): each player's prefix block enumerates
persistent entity refs, and those refs recur shortly before that player's
weapon-init blocks. A ref that occurs in exactly one player's prefix block
names the weapon entity. This is inferred from the byte stream; it is not
checked against independent footage. A weapon with no unique ref, or a ref too
far from the init block, stays owner ``None``.

Timing reuses the player-HP join: an observation inside a snapshot-matched
timer group takes that group's snapshot tick (``group_tick``); otherwise the
existing clock anchors interpolate a tick (``clock_anchor``). Elapsed time is
reported separately from any feed clock label, and untimed observations are
not given a time.

This module only reports recorded values. It never invents a magazine, a shot
or a reload, and a ``reload`` is labelled "reload or pickup".
"""

from bisect import bisect_right
from collections import defaultdict
import re
import struct

from . import extract, player_health

BUILD = 10050079
AMMO_TAG = bytes.fromhex("77 ca 96 de 04")
INIT_MAGIC = bytes.fromhex("5f 85 cc 85")
MAX_REF_DISTANCE = 64
INIT_REF_WINDOW = 4000
BEFORE_S = 3.0
AFTER_S = 5.0
MID_RELOAD_S = 2.5
LOW_AMMO = 3
PROFILE_RE = re.compile(rb"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}"
                        rb"-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")


def ammo_records(stream):
    """Yield ``(offset, weapon_entity, value)`` for owned ammo property records."""
    for offset in extract.find_all(stream, AMMO_TAG):
        start = offset - player_health.TAG_OFFSET
        field = player_health.object_field(stream, start, AMMO_TAG)
        if field is None:
            continue
        ref, value = field
        if ref >> 24 != 0xF0:
            continue
        yield start, ref, value


def ammo_packets(stream):
    """Yield ``(offset, weapon_entity, first_valid_value)`` for ammo packets.

    The documented packet is ``77 CA 96 DE`` with the weapon entity at -8 and
    zero padding at -4, followed by ``[0x04][value][0x22|0x23][hash]`` TLVs.
    This also covers the ``0x23`` property records because they share that tag
    region. A ``0x23`` TLV whose value is an F0-prefix entity ref is a
    sub-object reference, not a magazine value, and is skipped.
    """
    start = stream.find(AMMO_TAG[:4])
    while start != -1:
        if start >= 8 and struct.unpack_from("<I", stream, start - 4)[0] == 0:
            entity = struct.unpack_from("<I", stream, start - 8)[0]
            if entity and entity >> 24 == 0xF0:
                position = start + 4
                for _ in range(8):
                    if (position + 9 >= len(stream) or stream[position] != 0x04):
                        break
                    value = struct.unpack_from("<I", stream, position + 1)[0]
                    tag = stream[position + 5]
                    if tag not in (0x22, 0x23):
                        break
                    if tag == 0x22 or struct.unpack_from("<I", stream, position + 6)[0] >> 24 < 0xF0:
                        yield start, entity, value
                        break
                    position += 10
        start = stream.find(AMMO_TAG[:4], start + 1)


def weapon_inits(stream, entities):
    """First init-block offset for each ammo weapon entity.

    ``5F 85 CC 85`` is a weapon-init block; the kind byte at +4 selects the
    entity field layout. Only observed kinds with an entity are accepted.
    """
    entities = set(entities)
    inits = {}
    position = stream.find(INIT_MAGIC)
    while position != -1:
        if position + 20 <= len(stream):
            kind = stream[position + 4]
            entity = None
            if kind == 0x1A:
                entity = struct.unpack_from("<I", stream, position + 9)[0]
            elif kind == 0x22:
                entity = struct.unpack_from("<I", stream, position + 16)[0]
            if entity in entities and entity not in inits:
                inits[entity] = position
        position = stream.find(INIT_MAGIC, position + 1)
    return inits


def owner_map(stream, frames, players, entities):
    """Weapon entity -> inferred owner from unique persistent prefix refs."""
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

    candidates = set()
    for offset in inits.values():
        lo = max(0, offset - INIT_REF_WINDOW)
        hi = min(len(stream), offset + INIT_REF_WINDOW)
        for position in range(lo, hi - 4):
            value = struct.unpack_from("<I", stream, position)[0]
            if value >> 24 == 0xF0:
                candidates.add(value)

    # Match the probe's block attribution: a prefix block names a player only
    # when it carries exactly one roster profile UUID. This is the inferred
    # join; player_health.prefix_owners is the stricter HP-identity path.
    block_players = defaultdict(set)
    for index, (offset, _ref, _value) in enumerate(prefix):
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
    for entity, offset in inits.items():
        lo = max(0, offset - INIT_REF_WINDOW)
        hi = min(len(stream), offset + INIT_REF_WINDOW)
        best = None
        for position in range(lo, hi - 4):
            value = struct.unpack_from("<I", stream, position)[0]
            if value in unique:
                distance = abs(position - offset)
                if best is None or distance < best[0]:
                    best = (distance, unique[value])
        if best is not None and best[0] <= MAX_REF_DISTANCE:
            result[entity] = {"player": best[1], "distance": best[0],
                              "basis": "prefix-ref inferred"}
    return result


def timed_rows(stream, frames, *, time_for_tick, anchors=None):
    """Yield timed ammo observations with their timing basis."""
    if not frames:
        return
    snapshot_end = extract.frame_end(stream, frames)
    frame_ticks = {tick for _, tick, _ in frames}
    countdowns = player_health.countdown_pairs(stream, snapshot_end)
    timers = {ref for _, ref, _ in countdowns}
    groups = player_health.timer_groups(stream, snapshot_end, timers, frame_ticks)
    group_starts = [group[0] for group in groups]

    for offset, ref, value in ammo_records(stream):
        tick = None
        basis = None
        if offset >= snapshot_end:
            index = bisect_right(group_starts, offset) - 1
            if index >= 0:
                start, end, timer_start, _tick, snapshot_tick, _ms = groups[index]
                if timer_start + player_health.OBJECT_FIELD.size <= offset <= end:
                    tick, basis = snapshot_tick, "group_tick"
        if tick is None and anchors:
            candidate = extract.tick_at_offset(anchors, offset)
            if candidate is not None:
                tick, basis = candidate, "clock_anchor"
        if tick is None:
            continue
        at = time_for_tick(tick)
        if at is None or at < 0:
            continue
        yield {"offset": offset, "entity": ref, "value": value,
               "t": float(at), "tick": tick, "timeBasis": basis}


def timed_packet_rows(stream, *, time_for_tick, anchors):
    """Ammo packet observations timed by clock-anchor interpolation."""
    if not anchors:
        return
    for offset, entity, value in ammo_packets(stream):
        tick = extract.tick_at_offset(anchors, offset)
        if tick is None:
            continue
        at = time_for_tick(tick)
        if at is None or at < 0:
            continue
        yield {"offset": offset, "entity": entity, "value": value,
               "t": float(at), "tick": tick, "timeBasis": "clock_anchor"}


def series_from_rows(rows):
    """Aggregate timed observations into per-weapon samples, shots and reloads."""
    by_entity = defaultdict(list)
    for row in rows:
        by_entity[row["entity"]].append(row)

    weapons = []
    for entity, items in by_entity.items():
        items.sort(key=lambda row: (row["t"], row["offset"]))
        samples = []
        for row in items:
            if samples and row["value"] == samples[-1]["value"]:
                continue
            samples.append({"t": round(row["t"], 3), "tick": row["tick"],
                            "value": row["value"], "timeBasis": row["timeBasis"]})
        shots = []
        reloads = []
        previous = None
        for sample in samples:
            if previous is not None:
                if sample["value"] < previous["value"]:
                    shots.append({"t": sample["t"],
                                  "rounds": previous["value"] - sample["value"]})
                elif sample["value"] > previous["value"]:
                    reloads.append({"t": sample["t"], "from": previous["value"],
                                    "to": sample["value"]})
            previous = sample
        weapons.append({"entity": f"{entity:08x}", "samples": samples,
                        "shots": shots, "shotCount": len(shots),
                        "reloads": reloads, "reloadCount": len(reloads)})
    weapons.sort(key=lambda weapon: weapon["entity"])
    return weapons


def tracks(stream, frames, raw, *, time_for_tick, anchors=None):
    """Per-round weapon ammunition series with inferred owners.

    Returns ``{"weapons": [...], "coverage": {...}}``. Each weapon carries
    ``entity``, ``owner`` (player name or null), ``ownerBasis``,
    ``ownerRefDistance``, ``samples`` and the derived ``shots`` / ``reloads``.
    """
    empty = {"weapons": [], "coverage": {"entities": 0, "owned": 0, "samples": 0,
                                         "shots": 0, "reloads": 0}}
    if str(raw.get("codeVersion")) != str(BUILD) or not frames:
        return empty
    rows = list(timed_rows(stream, frames, time_for_tick=time_for_tick, anchors=anchors))
    timed_entities = {row["entity"] for row in rows}
    # Entities that only appear in ammo packets keep the packet's clock-anchor
    # timing; property-record entities keep their group-tick timing.
    rows.extend(row for row in timed_packet_rows(stream, time_for_tick=time_for_tick,
                                                 anchors=anchors)
                if row["entity"] not in timed_entities)
    weapons = series_from_rows(rows)
    if not weapons:
        return empty
    entities = {int(weapon["entity"], 16) for weapon in weapons}
    owners = owner_map(stream, frames, raw.get("players") or [], entities)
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
    }
    return {"weapons": weapons, "coverage": coverage}


def _mag_at(weapon, t):
    """Latest sample at or before ``t`` without bridging a future value."""
    best = None
    for sample in weapon["samples"]:
        if sample["t"] <= t + 1e-9:
            best = sample
        else:
            break
    return best


def _pick_weapon(weapons, t):
    """The weapon most likely in hand at ``t``: nearest drop, else nearest sample."""
    best = None
    for weapon in weapons:
        drops = [shot for shot in weapon["shots"]
                 if t - BEFORE_S - 1e-9 <= shot["t"] <= t + 0.5 + 1e-9]
        if drops:
            score = (0, min(abs(shot["t"] - t) for shot in drops))
        else:
            held = _mag_at(weapon, t)
            if held is not None:
                score = (1, abs(held["t"] - t))
            else:
                nearest = min((abs(sample["t"] - t) for sample in weapon["samples"]),
                              default=None)
                if nearest is None or nearest > AFTER_S:
                    continue
                score = (2, nearest)
        if best is None or score < best[0]:
            best = (score, weapon)
    return best[1] if best is not None else None


def _mag_field(weapon, t):
    sample = _mag_at(weapon, t) if weapon is not None else None
    if sample is None:
        return None, None
    return sample["value"], round(t - sample["t"], 3)


def _mid_reload(weapon, t):
    """Conservative reload-in-progress: low magazine and a reload just after death."""
    if weapon is None:
        return None
    held = _mag_at(weapon, t)
    if held is None:
        return None
    completed = [reload for reload in weapon["reloads"]
                 if t < reload["t"] <= t + MID_RELOAD_S + 1e-9]
    return bool(held["value"] <= LOW_AMMO and completed)


def _empty_summary(kill, reason):
    return {
        "feedIndex": kill.get("feedIndex"),
        "killer": kill.get("killer"),
        "victim": kill.get("victim"),
        "t": None if kill.get("t") is None else round(float(kill["t"]), 3),
        "killerWeapon": None, "killerOwnerBasis": None,
        "killerShotsBefore": None, "killerRoundsBefore": None,
        "killerMagAtKill": None, "killerMagAgeS": None,
        "killerReloadedAfter": None, "killerKnown": False,
        "victimWeapon": None, "victimOwnerBasis": None,
        "victimMagAtDeath": None, "victimMagAgeS": None,
        "victimMidReload": None, "victimKnown": False,
        "known": False, "reason": reason,
    }


def kill_summaries(kills, weapons):
    """Per-elimination ammunition summary from the decided ammunition series.

    ``kills`` are feed rows with ``feedIndex``, ``killer``, ``victim`` and a
    verified round-elapsed ``t``. A side with no resolved owner keeps null
    fields and a reason; nothing is guessed.
    """
    by_owner = defaultdict(list)
    for weapon in weapons:
        if weapon.get("owner") is not None:
            by_owner[weapon["owner"]].append(weapon)

    summaries = []
    for kill in kills:
        t = kill.get("t")
        if t is None:
            summaries.append(_empty_summary(kill, "no verified round time"))
            continue
        t = float(t)
        summary = _empty_summary(kill, None)
        summary["t"] = round(t, 3)

        killer_weapons = by_owner.get(kill.get("killer"), [])
        if killer_weapons:
            # Count drops across every weapon the killer owns; the probe's
            # window test was per player, not per individual weapon entity.
            drops = [shot for weapon in killer_weapons for shot in weapon["shots"]
                     if t - BEFORE_S - 1e-9 <= shot["t"] <= t + 0.5 + 1e-9]
            killer_weapon = _pick_weapon(killer_weapons, t)
            mag, age = _mag_field(killer_weapon, t)
            summary.update({
                "killerWeapon": killer_weapon["entity"] if killer_weapon else None,
                "killerOwnerBasis": (killer_weapon or {}).get("ownerBasis"),
                "killerShotsBefore": len(drops),
                "killerRoundsBefore": sum(shot["rounds"] for shot in drops),
                "killerMagAtKill": mag,
                "killerMagAgeS": age,
                "killerReloadedAfter": any(
                    t < reload["t"] <= t + AFTER_S + 1e-9
                    for weapon in killer_weapons for reload in weapon["reloads"]),
                "killerKnown": True,
            })

        victim_weapon = _pick_weapon(by_owner.get(kill.get("victim"), []), t)
        if victim_weapon is not None:
            mag, age = _mag_field(victim_weapon, t)
            summary.update({
                "victimWeapon": victim_weapon["entity"],
                "victimOwnerBasis": victim_weapon.get("ownerBasis"),
                "victimMagAtDeath": mag,
                "victimMagAgeS": age,
                "victimMidReload": _mid_reload(victim_weapon, t),
                "victimKnown": True,
            })

        summary["known"] = summary["killerKnown"] or summary["victimKnown"]
        if not summary["killerKnown"]:
            summary["reason"] = "killer weapon owner not resolved"
        elif not summary["victimKnown"]:
            summary["reason"] = "victim weapon owner not resolved"
        summaries.append(summary)
    return summaries


def summaries_for_deaths(stream, raw, deaths):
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
    ammo = tracks(stream, frames, raw, time_for_tick=to_time, anchors=anchors)
    if not ammo["weapons"]:
        return {}
    kills = [{"feedIndex": death.get("index"), "killer": death.get("killer"),
              "victim": death.get("victim"), "t": death.get("t")} for death in deaths]
    return {row["feedIndex"]: row for row in kill_summaries(kills, ammo["weapons"])
            if row["feedIndex"] is not None}
