"""Inspect local replay pose evidence in raw ticks, without fitting a clock."""

import argparse
import json
import math
from pathlib import Path

from . import extract


MAX_INSPECT_ACTORS = 256
MAX_INSPECT_ROWS = 100_000


class UnsupportedInspection(ValueError):
    """No bounded, supported raw pose view can be made from this round."""


def _scan_poses(stream, build):
    frames = extract.find_frames(stream)
    if not frames:
        raise UnsupportedInspection("no supported snapshot frames were found")
    positions, gadgets, types, id_votes, _, yaws, pitches = extract.scan_records(
        stream, frames, pitch=str(build) == str(extract.PITCH_CODE_VERSION),
    )
    return frames, positions, gadgets, types, pitches, id_votes, yaws


def inspect(stream, *, build, players=None, recorder_id=None):
    """Candidate poses on the original snapshot ticks, without a clock fit."""
    frames, positions, gadgets, types, pitches, id_votes, yaws = _scan_poses(stream, build)
    actors = []
    optional_headings = {}
    row_count = 0
    pawns = set(extract.pawn_handles(types))
    identities = {p["id"]: p for p in players or [] if p.get("id") is not None and p.get("username")}
    names_by_id = {pid: p["username"] for pid, p in identities.items()}
    ids_by_name = {name: pid for pid, name in names_by_id.items()}
    mapped = extract.map_handles(pawns, id_votes, names_by_id)

    def add_actor(kind, handle, rows, pitch_by_tick, preference):
        nonlocal row_count
        if not rows and not pitch_by_tick:
            return
        selected = extract.merge_poses([row for row in rows if row[1:4] != (0.0, 0.0, -100.0)], preference)
        if not selected and not pitch_by_tick:
            return
        headings = [[tick, extract.signed_deg(angle, 2)] for tick, (angle, _, _) in sorted(yaws.get(handle, {}).items())] if kind == "operator" else []
        row_count += len(selected) + len(pitch_by_tick)
        if len(actors) >= MAX_INSPECT_ACTORS or row_count > MAX_INSPECT_ROWS:
            raise UnsupportedInspection("the round exceeds the raw pose inspection response limit")
        actor = {
            "id": f"{kind}-{handle:08x}",
            "kind": kind,
            "positions": selected,
            "pitch": sorted(pitch_by_tick.items()),
            "recordTypes": sorted({row[4] for row in rows}),
        }
        pid = ids_by_name.get(mapped.get(handle)) if kind == "operator" else None
        if pid is not None and id_votes.get(handle, {}).get(pid):
            profile = identities[pid]
            actor.update(name=profile["username"], operator=(profile.get("operator") or {}).get("name"), recorder=pid == recorder_id)
        if headings:
            optional_headings[actor["id"]] = headings
        actors.append(actor)

    for handle in sorted(pawns):
        add_actor("operator", handle, positions.get(handle, ()), pitches.get(handle, {}), extract.PAWN_PREF)
    for handle, rows in sorted(gadgets.items()):
        if handle not in pawns:
            add_actor("gadget", handle, rows, {}, extract.GADGET_PREF)
    # Optional orientation must not make a previously viewable position track fail.
    if row_count + sum(map(len, optional_headings.values())) <= MAX_INSPECT_ROWS:
        for actor in actors:
            if actor["id"] in optional_headings:
                actor["heading"] = optional_headings[actor["id"]]
    result = {"timebase": "raw_ticks", "ticks": [frames[0][1], frames[-1][1]], "actors": actors}
    if players:
        from . import player_health

        health = player_health.tracks(stream, frames, {"codeVersion": build, "players": players}, time_for_tick=lambda tick: tick)
        if health:
            result["health"] = health
    return result


def summarize(stream, *, build):
    frames, positions, gadgets, types, pitches, _, _ = _scan_poses(stream, build)
    pawns = set(extract.pawn_handles(types))

    def span(rows):
        return [rows[0][0], rows[-1][0]] if rows else None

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
             "pitchDegByTick": sorted(pitches.get(handle, {}).items())}
            for handle in sorted(pawns)
        ],
        "gadgetCandidates": [
            {"handle": f"{handle:08x}", **xyz_summary(rows), "recordTypes": sorted({row[4] for row in rows})}
            for handle, rows in sorted(gadgets.items()) if handle not in pawns
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("round", type=Path)
    parser.add_argument("--build", help="Replay codeVersion, required to decode build-gated pitch")
    args = parser.parse_args()
    print(json.dumps(summarize(extract.load_stream(args.round), build=args.build), indent=2))


if __name__ == "__main__":
    main()
