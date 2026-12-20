"""Research probe: breach-related object lifecycles across local rounds.

For each local round with Ace, Bandit, Kaid or Thatcher on the roster, print
the timed ``gadget_evidence.breach_objects`` rows the native cache would carry.
Also print a census of every initial inventory layout with a world position and
its linked owner operators, for discovering unnamed layouts such as an EMP.
Both use the shared decoder rules: world positions only from
``gadget_evidence.WORLD_POINT_KINDS``, origin placeholders skipped, and no join
across a reused handle's creation tag. See docs/research/GADGET_DISCOVERY.md,
breach lifecycle check 2026-12-19.

Writes JSON lines to stdout. Read-only; never changes caches.
"""
import argparse
import json
import struct
from collections import defaultdict
from pathlib import Path

from . import extract, gadget_evidence, scene_probe

ROSTER = {"Ace", "Bandit", "Kaid", "Thatcher"}


def fitted(rec, rj, number):
    """Run the verified round decode and capture its clock fit."""
    captured = {}
    original = gadget_evidence.markers

    def spy(hits, round_json, fit):
        captured["fit"] = fit
        return original(hits, round_json, fit)

    gadget_evidence.markers = spy
    try:
        extract.process_round(str(rec), rj, number, [])
    finally:
        gadget_evidence.markers = original
    return captured.get("fit")


def census(records, players):
    """Initial layouts with a world position, and their linked owner operators."""
    ids = {p["id"]: (p.get("operator") or {}).get("name") for p in players if isinstance(p.get("id"), int)}
    layouts, positioned, owners = {}, set(), defaultdict(set)
    for _, handle, flags, r in records:
        if flags or r[:4] != extract.REC_MAGIC or len(r) < 18:
            continue
        if r[4:6] in (b"\xc0\x1f", b"\xe0\x1f", b"\xf0\x1f") and len(r) >= 45:
            layouts.setdefault(handle, f"{r[4:6].hex()}.{len(r)}.{gadget_evidence.subtype(r)}")
            continue
        if handle not in layouts or r[4:6] not in gadget_evidence.WORLD_POINT_KINDS:
            continue
        xyz = gadget_evidence.point(r)
        if not xyz or abs(xyz[0]) + abs(xyz[1]) <= .5:
            continue
        positioned.add(handle)
        offset = gadget_evidence.reference_offset(r)
        if offset is not None:
            operator = ids.get(struct.unpack_from("<Q", r, offset)[0])
            if operator:
                owners[layouts[handle]].add(operator)
    counts = defaultdict(int)
    for handle in positioned:
        counts[layouts[handle]] += 1
    return {k: dict(handles=n, owners=sorted(owners[k])) for k, n in counts.items()}


def round_rows(rec, rj, number):
    fit = fitted(rec, rj, number)
    stream = extract.load_stream(str(rec))
    frames = extract.find_frames(stream)
    objects = gadget_evidence.breach_objects(stream, frames, rj, fit) if fit else None
    layouts = census(scene_probe.snapshot_records(stream, frames), rj["players"]) if objects is not None else None
    return objects, layouts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("replays", type=Path)
    parser.add_argument("--headers", type=Path, default=Path("out/raw_local"))
    args = parser.parse_args()
    for match in sorted(p for p in args.replays.iterdir() if p.is_dir()):
        for rec in sorted(match.glob("*.rec")):
            header = args.headers / (rec.stem + ".json")
            if not header.exists():
                continue
            rj = json.load(open(header, encoding="utf-8"))
            if not {(p.get("operator") or {}).get("name") for p in rj.get("players", [])} & ROSTER:
                continue
            try:
                objects, layouts = round_rows(rec, rj, int(rec.stem.rsplit("-R", 1)[1]))
            except Exception as error:  # keep failures visible
                print(json.dumps(dict(file=rec.name, error=repr(error)[:200])), flush=True)
                continue
            roster = [dict(name=p.get("username"), operator=(p.get("operator") or {}).get("name"),
                           team=p.get("teamIndex")) for p in rj.get("players", [])]
            print(json.dumps(dict(file=rec.name, map=(rj.get("map") or {}).get("name"), build=rj.get("codeVersion"),
                                  roster=roster, objects=objects, census=layouts)), flush=True)


if __name__ == "__main__":
    main()
