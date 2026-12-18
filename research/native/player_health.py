"""Decode build-gated player HP observations in saved replays."""

from bisect import bisect_left
from collections import Counter, defaultdict
import re
import struct

from . import builds, extract


BUILD = 10050079  # where the layout was found; builds.py lists every accepted build
CURRENT_TAG = bytes.fromhex("25 26 76 c9 04")
BASELINE_COMPANION = bytes.fromhex("22 11 49 a6 72 04")
PROFILE_TAG = bytes.fromhex("8a 50 9b d0 24")
PROFILE_FIELD = re.compile(re.escape(PROFILE_TAG) + rb"([0-9a-fA-F-]{36})")
MILLISECONDS_TAG = bytes.fromhex("18 37 46 6c 04")
OBJECT_FIELD = struct.Struct("<B8s5sI")
TAG_OFFSET = 9
GROUP_HEADER = struct.Struct("<III")
GROUP_TIMER_OFFSET = 34
GROUP_TIMER_PREFIX = bytes.fromhex("17 84 e4 09")


def object_field(stream, offset, tag):
    if offset < 0 or offset + OBJECT_FIELD.size > len(stream):
        return None
    marker, ref, found, value = OBJECT_FIELD.unpack_from(stream, offset)
    if marker == 0x23 and ref[4:] == bytes(4) and found == tag:
        return int.from_bytes(ref[:4], "little"), value
    return None


def current_properties(stream):
    for offset in extract.find_all(stream, CURRENT_TAG):
        start = offset - TAG_OFFSET
        field = object_field(stream, start, CURRENT_TAG)
        if field is not None:
            yield start, *field


def prefix_owners(stream, snapshot_start, prefix, players):
    """Join only a unique tagged roster profile within each prefix property block."""
    roster = {p["profileID"].casefold(): p["username"] for p in players if p.get("profileID")}
    refs = defaultdict(set)
    for index, (offset, ref, _) in enumerate(prefix):
        start = offset + OBJECT_FIELD.size
        if not stream.startswith(BASELINE_COMPANION, start):
            continue
        end = prefix[index + 1][0] if index + 1 < len(prefix) else snapshot_start
        profiles = {match[1].decode("ascii").lower() for match in PROFILE_FIELD.finditer(stream, start, end)}
        refs[ref].update(profiles)
    seen = Counter(profile for profiles in refs.values() for profile in profiles)
    return {ref: roster[profile] for ref, profiles in refs.items()
            if len(profiles) == 1 for profile in profiles if seen[profile] == 1 and profile in roster}


def countdown_pairs(stream, snapshot_end):
    pairs = []
    for offset in extract.find_all(stream, extract.CLOCK_MAGIC, snapshot_end + TAG_OFFSET):
        start = offset - TAG_OFFSET
        if start < snapshot_end:
            continue
        seconds = object_field(stream, start, extract.CLOCK_MAGIC)
        companion = offset + 9
        if seconds is None or not stream.startswith(b"\x22" + MILLISECONDS_TAG, companion):
            continue
        value_at = companion + 6
        if value_at + 4 > len(stream):
            continue
        millis = struct.unpack_from("<I", stream, value_at)[0]
        if 0 <= seconds[1] <= 3600 and millis // 1000 == seconds[1]:
            pairs.append((start, seconds[0], seconds[1]))
    return pairs


def timer_groups(stream, snapshot_end, timers, ticks):
    """Find bounded timer-bearing groups whose header tick matches a snapshot."""
    groups = []
    shift = GROUP_TIMER_OFFSET + TAG_OFFSET
    for offset in extract.find_all(stream, MILLISECONDS_TAG, snapshot_end + shift):
        timer_start = offset - TAG_OFFSET
        start = timer_start - GROUP_TIMER_OFFSET
        if start < snapshot_end:
            continue
        timer = object_field(stream, timer_start, MILLISECONDS_TAG)
        if timer is None or timer[0] not in timers or timer[1] > 3_600_000:
            continue
        tick, size, zero = GROUP_HEADER.unpack_from(stream, start)
        end = start + GROUP_HEADER.size + size
        if (zero or end > len(stream) or end < timer_start + OBJECT_FIELD.size
                or stream[start + 12] != 4 or stream[start + 17] != 0x18
                or not stream.startswith(GROUP_TIMER_PREFIX, start + 26)):
            continue
        snapshot_tick = tick if tick in ticks else tick + 1 if tick + 1 in ticks else None
        if snapshot_tick is not None:
            groups.append((start, end, timer_start, tick, snapshot_tick, timer[1]))
    return groups


def inspect(stream, frames, players, *, shared=None):
    if not frames:
        raise ValueError("No snapshot frame chain")
    snapshot_start = frames[0][0]
    snapshot_end = extract.frame_end(stream, frames)
    if shared is None:
        properties = list(current_properties(stream))
        countdowns = countdown_pairs(stream, snapshot_end)
        groups = timer_groups(stream, snapshot_end, {ref for _, ref, _ in countdowns},
                              {tick for _, tick, _ in frames})
    else:
        properties = shared.get("properties")
        if properties is None:
            properties = shared["properties"] = list(current_properties(stream))
        countdowns = shared.get("countdowns")
        if countdowns is None:
            countdowns = shared["countdowns"] = countdown_pairs(stream, snapshot_end)
        groups = shared.get("groups")
        if groups is None:
            groups = shared["groups"] = timer_groups(
                stream, snapshot_end, {ref for _, ref, _ in countdowns},
                {tick for _, tick, _ in frames})
    prefix = [row for row in properties if row[0] < snapshot_start]
    owner = prefix_owners(stream, snapshot_start, prefix, players)
    offsets = [offset for offset, _, _ in countdowns]
    group_starts = [group[0] for group in groups]

    for offset, ref, value in properties:
        region = "prefix" if offset < snapshot_start else "snapshot" if offset < snapshot_end else "tail"
        row = {"offset": offset, "ref": f"{ref:08x}", "player": owner.get(ref), "value": value, "region": region}
        capacity_at = offset + OBJECT_FIELD.size + len(BASELINE_COMPANION)
        if region == "prefix" and stream.startswith(BASELINE_COMPANION, offset + OBJECT_FIELD.size) and capacity_at + 4 <= snapshot_start:
            row["capacity"] = struct.unpack_from("<I", stream, capacity_at)[0]
        if region == "tail":
            index = bisect_left(offsets, offset)
            previous = countdowns[index - 1] if index else None
            following = countdowns[index] if index < len(countdowns) else None
            preceding = object_field(stream, offset - OBJECT_FIELD.size, MILLISECONDS_TAG)
            group_index = bisect_left(group_starts, offset) - 1
            if group_index >= 0:
                _, end, timer_start, tick, snapshot_tick, millis = groups[group_index]
                if timer_start + OBJECT_FIELD.size <= offset and offset + OBJECT_FIELD.size <= end:
                    row.update({"groupTick": tick, "snapshotTick": snapshot_tick, "groupCountdownMs": millis})
            row.update({
                "previousCountdownS": previous[2] if previous else None,
                "nextCountdownS": following[2] if following else None,
                "adjacentCountdownMs": preceding[1] if preceding and previous and preceding[0] == previous[1] else None,
            })
        yield row


def tracks(stream, frames, raw, *, time_for_tick, shared=None):
    """Project snapshot-matched observations onto the caller's playback axis."""
    if not builds.supports("health", raw.get("codeVersion")) or not frames:
        return {}
    rows_by_player = defaultdict(list)
    for row in inspect(stream, frames, raw.get("players") or [], shared=shared):
        if row["player"] is not None:
            rows_by_player[row["player"]].append(row)

    result = {}
    for name, rows in rows_by_player.items():
        samples = []
        capacities = {row["capacity"] for row in rows if 0 < row.get("capacity", 0) <= 150}
        for row in rows:
            if row["region"] == "prefix":
                continue
            tick = row.get("snapshotTick")
            at = time_for_tick(tick) if tick is not None else None
            hp = row["value"]
            if at is None or not 0 <= hp <= 150:
                if samples:
                    # An intervening change with unknown time invalidates carry-forward
                    # until a later timed observation comes into effect.
                    samples[-1][3] = True
                continue
            if at < 0:
                continue
            sample = [round(at, 3), hp, row["groupCountdownMs"], False]
            if samples and sample[0] < samples[-1][0]:
                # Conflicting source order cannot define a state timeline.
                samples = []
                break
            if samples and sample[0] == samples[-1][0]:
                samples[-1] = sample
            else:
                samples.append(sample)
        if samples:
            scale = next(iter(capacities)) if len(capacities) == 1 else 150
            result[name] = {"scale": max(scale, *(row[1] for row in samples)), "samples": samples}
    return result


def live_moments(stream, raw, moments):
    """Link saved-round health to the same packet-gated elimination moments as Replay."""
    anchors = extract.parse_anchors(stream)
    if len(anchors) < 4 or extract.has_extended_custom_clock(stream, raw, anchors):
        return {}, moments
    fit = extract.clock_fit(anchors)
    frames = extract.find_frames(stream)

    def to_time(tick):
        return fit["a"] * tick + fit["b"]

    health = tracks(stream, frames, raw, time_for_tick=to_time)
    if not health:
        return {}, moments
    players = [p["username"] for p in raw["players"]]
    feed = extract.parse_feed(stream, frames, players)
    times = {}
    for index, _, _, _, _, offset, _ in extract.death_feed(raw.get("matchFeedback") or [], feed):
        if extract.packet_bracketed(offset, anchors):
            tick = extract.tick_at_offset(anchors, offset)
            if tick is not None:
                times[index] = round(to_time(tick), 3)
    return health, [{**moment, "t": times[moment["index"]]} if moment["index"] in times else moment for moment in moments]
