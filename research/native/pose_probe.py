"""Inspect local replay pose evidence in raw ticks, without fitting a clock."""

import argparse
import json
import math
from collections import Counter
from pathlib import Path

from . import builds, extract


MAX_INSPECT_ACTORS = 256
MAX_INSPECT_ROWS = 100_000


class UnsupportedInspection(ValueError):
    """No bounded, supported raw pose view can be made from this round."""


def _scan_poses(stream, build):
    frames = extract.find_frames(stream)
    if not frames:
        raise UnsupportedInspection("no supported snapshot frames were found")
    positions, gadgets, types, id_votes, _, yaws, pitches, stances = extract.scan_records(
        stream, frames, pitch=builds.supports("pitch", build),
        stance=extract.stance_supported(build),
    )
    return frames, positions, gadgets, types, pitches, id_votes, yaws, stances


def inspect(stream, *, build, players=None, recorder_id=None):
    """Candidate poses on the original snapshot ticks, without a clock fit."""
    frames, positions, gadgets, types, pitches, id_votes, yaws, stances = _scan_poses(stream, build)
    actors = []
    optional_headings = {}
    row_count = 0
    gaps = extract._frame_gap_ticks([frame[1] for frame in frames])
    pawns = set(extract.pawn_handles(types))
    named = [p for p in players or [] if p.get("username")]
    # An id several players share names none of them.
    counts = Counter(p.get("id") for p in named)
    identities = {p["id"]: p for p in named if p.get("id") is not None and counts[p["id"]] == 1}
    names_by_id = {pid: p["username"] for pid, p in identities.items()}
    ids_by_name = {name: pid for pid, name in names_by_id.items()}
    mapped = extract.map_handles(pawns, id_votes, names_by_id, names=[p["username"] for p in named])

    def add_actor(kind, handle, rows, pitch_by_tick, preference, stance_by_tick=None):
        nonlocal row_count
        if not rows and not pitch_by_tick and not stance_by_tick:
            return
        selected = extract.merge_poses([row for row in rows if row[1:4] != (0.0, 0.0, -100.0)], preference)
        if not selected and not pitch_by_tick and not stance_by_tick:
            return
        headings = [[tick, extract.signed_deg(angle, 2)] for tick, (angle, _, _) in sorted(yaws.get(handle, {}).items())] if kind == "operator" else []
        # Keep raw stance by handle even when the pawn has no decoded XYZ, and
        # preserve an explicit ``None`` unknown boundary as null. An assessable
        # snapshot-coverage gap adds a null boundary too.
        merged = dict(stance_by_tick or {})
        if merged:
            for gap_tick in gaps:
                merged.setdefault(gap_tick, None)
        stance_rows = [[int(tick), None if value is None else int(value)]
                       for tick, value in sorted(merged.items())]
        row_count += len(selected) + len(pitch_by_tick) + len(stance_rows)
        if len(actors) >= MAX_INSPECT_ACTORS or row_count > MAX_INSPECT_ROWS:
            raise UnsupportedInspection("the round exceeds the raw pose inspection response limit")
        actor = {
            "id": f"{kind}-{handle:08x}",
            "kind": kind,
            "positions": selected,
            "pitch": sorted(pitch_by_tick.items()),
            "recordTypes": sorted({row[4] for row in rows}),
        }
        if stance_rows:
            actor["stance"] = stance_rows
        pid = ids_by_name.get(mapped.get(handle)) if kind == "operator" else None
        if pid is not None and id_votes.get(handle, {}).get(pid):
            profile = identities[pid]
            actor.update(name=profile["username"], operator=(profile.get("operator") or {}).get("name"), recorder=pid == recorder_id)
        if headings:
            optional_headings[actor["id"]] = headings
        actors.append(actor)

    for handle in sorted(pawns | stances.keys()):
        add_actor("operator", handle, positions.get(handle, ()), pitches.get(handle, {}), extract.PAWN_PREF,
                  stances.get(handle, {}))
    for handle, rows in sorted(gadgets.items()):
        if handle not in pawns and handle not in stances:
            add_actor("gadget", handle, rows, {}, extract.GADGET_PREF)
    # Optional orientation must not make a previously viewable position track fail.
    if row_count + sum(map(len, optional_headings.values())) <= MAX_INSPECT_ROWS:
        for actor in actors:
            if actor["id"] in optional_headings:
                actor["heading"] = optional_headings[actor["id"]]
    result = {"timebase": "raw_ticks", "ticks": [frames[0][1], frames[-1][1]], "actors": actors,
              "stanceUncertainty": extract.STANCE_UNCERTAINTY}
    if players:
        from . import player_health

        health = player_health.tracks(stream, frames, {"codeVersion": build, "players": players}, time_for_tick=lambda tick: tick)
        if health:
            result["health"] = health
    return result


def summarize(stream, *, build):
    frames, positions, gadgets, types, pitches, _, _, stances = _scan_poses(stream, build)
    gaps = extract._frame_gap_ticks([frame[1] for frame in frames])
    pawns = set(extract.pawn_handles(types))

    def span(rows):
        return [rows[0][0], rows[-1][0]] if rows else None

    def stance_rows(handle):
        by_tick = dict(stances.get(handle) or {})
        if by_tick:
            for gap in gaps:
                by_tick.setdefault(gap, None)
        return [[int(tick), None if value is None else int(value)]
                for tick, value in sorted(by_tick.items())]

    def xyz_summary(rows):
        rows = sorted(rows)
        gap = max(zip(rows, rows[1:]), key=lambda pair: pair[1][0] - pair[0][0], default=None)
        return {
            "rows": len(rows), "ticks": span(rows),
            "zRangeM": [min(row[3] for row in rows), max(row[3] for row in rows)] if rows else None,
            "longestGapTicks": [gap[0][0], gap[1][0]] if gap else None,
            "gapEndpointDistanceM": math.dist(gap[0][1:4], gap[1][1:4]) if gap else None,
        }

    return {
        "timebase": "raw snapshot ticks; no HUD or elapsed-time alignment",
        "frames": len(frames), "ticks": [frames[0][1], frames[-1][1]],
        "clockAnchorCount": len(extract.parse_anchors(stream)),
        "pawnCandidates": [
            {"handle": f"{handle:08x}", **xyz_summary(positions.get(handle, [])),
             "pitchDegByTick": sorted(pitches.get(handle, {}).items()),
             "stanceByTick": stance_rows(handle)}
            for handle in sorted(pawns | stances.keys())
        ],
        "gadgetCandidates": [
            {"handle": f"{handle:08x}", **xyz_summary(rows), "recordTypes": sorted({row[4] for row in rows})}
            for handle, rows in sorted(gadgets.items()) if handle not in pawns and handle not in stances
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("round", type=Path)
    parser.add_argument("--build", help="Replay codeVersion, required to decode build-gated pitch and stance")
    args = parser.parse_args()
    print(json.dumps(summarize(extract.load_stream(args.round), build=args.build), indent=2))


if __name__ == "__main__":
    main()
