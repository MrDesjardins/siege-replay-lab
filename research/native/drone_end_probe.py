"""What do drone-like tracks write once their positions stop? Read only, research only.

Build 10050079. Looks for a record that could mean "destroyed". Run from the repo root:

    python -m research.native.drone_end_probe --parser out/parser-fix/r6d.exe --every 8

Prints counts only: no paths, names, IDs or handles. See docs/research/ENTITY_WORLD_STATE.md.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import struct
import subprocess

import app_paths
from research.native import extract, scene_probe

SMALL = 3  # payload bytes: room for a flag, not for a pose


def tracks(stream, frames, players):
    """(owner, position ticks, small records, last tick) per moving handle with one descriptor owner."""
    positions, descriptors = defaultdict(list), defaultdict(list)
    small, last = defaultdict(list), {}
    for tick, handle, _, record in scene_probe.snapshot_records(stream, frames):
        if len(record) < 6 or record[:4] != extract.REC_MAGIC:
            continue
        kind, last[handle] = record[4:6].hex(), tick
        if kind in extract.GADGET_PREF and len(record) >= 18:
            positions[handle].append((tick, *struct.unpack_from("<3f", record, 6)))
        if kind in extract.DESC_TYPES and 150 <= len(record) <= 400:
            descriptors[handle].append(record)
        if len(record) <= 6 + SMALL:
            small[handle].append((tick, kind, record[6:].hex()))
    for handle, rows in positions.items():
        span = max(max(r[i] for r in rows) - min(r[i] for r in rows) for i in (1, 2))
        owners = {p["username"] for p in players if any(struct.pack("<Q", p["id"]) in d for d in descriptors[handle])}
        if len(rows) >= 10 and span >= 1.5 and len(owners) == 1:
            yield owners.pop(), rows[-1][0], small[handle], last[handle]


def main():
    cli = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    cli.add_argument("--parser", type=Path, default=app_paths.parser_path())
    cli.add_argument("--root")
    cli.add_argument("--every", type=int, default=1, help="read every Nth saved round")
    args = cli.parse_args()
    root, _ = app_paths.resolve_replay_root(args.root)
    rounds, sides, per_owner, seen, later = 0, Counter(), Counter(), defaultdict(lambda: [0, 0, 0]), 0
    for path in sorted(Path(root).rglob("*.rec"))[::args.every]:
        meta = json.loads(subprocess.run([str(args.parser.resolve()), str(path)], capture_output=True, timeout=90).stdout)
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        rate = extract.clock_fit(extract.parse_anchors(stream))["a"]
        side = {p["username"]: meta["teams"][p["teamIndex"]].get("role") for p in meta["players"]}
        rounds, owners = rounds + 1, Counter()
        for owner, stop, small, last in tracks(stream, frames, meta["players"]):
            sides[side[owner]] += 1
            owners[owner] += 1
            later += rate * (last - stop) > 1
            for tick, kind, value in small:
                after = rate * (tick - stop)
                seen[kind, value][0 if after < 0 else 1 if after <= 1 else 2] += 1
        per_owner.update(owners.values())
    print(json.dumps({
        "rounds": rounds, "tracks": sum(sides.values()), "ownerSide": sides, "tracksPerOwner": per_owner,
        "stillWritingOver1sAfterLastPosition": later,
        "smallRecords[before, within 1 s after, later]": {f"{k} {v}": n for (k, v), n in sorted(seen.items(), key=lambda r: -sum(r[1]))[:12]},
    }, indent=1))


if __name__ == "__main__":
    main()
