"""Check the build-gated fields of one game build against matched null controls.

    python -m research.native.build_check <match folder> [<match folder> ...]

Read only. Decodes every round at full rate with the build gates opened in
memory, then asks whether each field still carries its known signal:

- ammo: the killer's own weapon counter drops in [-3, +0.5] s around a kill.
  Nulls: the same player 20 s earlier, and another living player at that moment.
- health: the victim reaches 0 HP in [-3, +2] s around the death.
  Null: another living player at that moment.
- pitch: view pitch matches the elevation to a victim at least 8 degrees above or
  below. Null: assuming a level view.
- stance: a prone value is followed within 2 s by a prone record (type 3005).
  Null: standing and crouched values. Needs enough prone samples to judge.

Run it on an accepted build and on the new one and compare. It is a saved-file
consistency check, not a comparison with footage. Prints no player names.
"""

import argparse
import bisect
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import statistics
import struct
import subprocess

from . import builds, extract, weapon_ammo

BUNDLED_PARSER = Path(__file__).resolve().parents[2] / "r6d.exe"
NULL_SHIFT_S = 20
PRONE_RECORD = "3005"


def _prone_record_ticks(stream, frames):
    ticks = defaultdict(list)
    for off, tick, size in frames:
        seg = stream[off + 14:off + 12 + size]
        for i in extract.find_all(seg, extract.REC_MAGIC):
            if i < 12:
                continue
            handle, zero, length = struct.unpack_from("<III", seg, i - 12)
            if not zero and 6 <= length <= len(seg) - i and seg[i + 4:i + 6].hex() == PRONE_RECORD:
                ticks[handle].append(tick)
    return ticks


def check_round(path, raw, number, counts, values):
    rnd = extract.process_round(str(path), raw, number, [], full=True)
    counts["rounds"] += 1
    kills = [e for e in rnd["events"] if e.get("type") == "kill" and e.get("packetBracketed")
             and e.get("killer") and e.get("victim") and e["killer"] != e["victim"] and e.get("t") is not None]
    deaths = {e["victim"]: e["t"] for e in kills}
    names = sorted(rnd["tracks"])
    weapons = defaultdict(list)
    for weapon in (rnd.get("ammo") or {}).get("weapons", []):
        counts["weapons"] += 1
        if weapon["owner"]:
            counts["owned weapons"] += 1
            weapons[weapon["owner"]].append(weapon)

    def fired(name, t):
        return any(weapon_ammo.correlation_drops(weapon, t) for weapon in weapons[name])

    health = rnd.get("health") or {}
    counts["hp players"] += len(health)

    def zeroed(name, t):
        return any(row[1] == 0 and t - 3 <= row[0] <= t + 2 for row in health[name]["samples"])

    for number_in_round, event in enumerate(kills):
        t, killer, victim = event["t"], event["killer"], event["victim"]
        others = [n for n in names if n not in (killer, victim) and deaths.get(n, math.inf) > t + 3]
        if weapons[killer]:
            counts["ammo kill n"] += 1
            counts["ammo kill hit"] += fired(killer, t)
            if t - NULL_SHIFT_S > extract.PREP_SECONDS:
                counts["ammo earlier n"] += 1
                counts["ammo earlier hit"] += fired(killer, t - NULL_SHIFT_S)
            armed = [n for n in others if weapons[n]]
            if armed:
                counts["ammo other n"] += 1
                counts["ammo other hit"] += fired(armed[number_in_round % len(armed)], t)
        if victim in health:
            counts["hp victim n"] += 1
            counts["hp victim hit"] += zeroed(victim, t)
            alive = [n for n in others if n in health]
            if alive:
                counts["hp other n"] += 1
                counts["hp other hit"] += zeroed(alive[number_in_round % len(alive)], t)
        if event.get("killerPos") and event.get("victimPos"):
            x, y, z = (b - a for a, b in zip(event["killerPos"], event["victimPos"]))
            elevation = math.degrees(math.atan2(z, math.hypot(x, y)))
            rows = [row for row in rnd["tracks"].get(killer, []) if row[7] is not None and abs(row[0] - t) <= .15]
            if abs(elevation) >= 8 and rows:
                row = min(rows, key=lambda row: abs(row[0] - t))
                if row[4] is not None and abs((row[4] - math.degrees(math.atan2(y, x)) + 180) % 360 - 180) <= 10:
                    values["pitch error"].append(abs(row[7] - elevation))
                    values["level error"].append(abs(elevation))
    for track in rnd["tracks"].values():
        counts["track rows"] += len(track)
        counts["track rows with pitch"] += sum(row[7] is not None for row in track)

    stream = extract.load_stream(str(path))
    prone = _prone_record_ticks(stream, extract.find_frames(stream))
    handles = {p["name"]: int(p["handle"], 16) for p in rnd["players"] if p.get("handle")}
    for name, entry in (rnd.get("stance") or {}).items():
        counts["stance players"] += 1
        raw_spans = [row[:2] for row in entry.get("raw") or []]
        counts["stance transitions"] += len(raw_spans)
        ticks = sorted(prone.get(handles.get(name), []))
        for tick, value in raw_spans:
            if value is None:
                continue
            i = bisect.bisect_left(ticks, tick)
            key = "stance prone" if value == 2 else "stance upright"
            counts[f"{key} n"] += 1
            counts[f"{key} hit"] += i < len(ticks) and ticks[i] - tick <= 2 * rnd["ticksPerSecond"]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("matches", nargs="+", type=Path)
    parser.add_argument("--parser", type=Path, default=BUNDLED_PARSER)
    args = parser.parse_args()
    if not any(True for folder in args.matches for _ in folder.glob("*.rec")):
        parser.error("no .rec files found")
    counts, values = defaultdict(Counter), defaultdict(lambda: defaultdict(list))
    original = builds.supports
    builds.supports = lambda field, build: True
    try:
        for folder in args.matches:
            for number, path in enumerate(sorted(folder.glob("*.rec")), 1):
                try:
                    raw = json.loads(subprocess.run([str(args.parser.resolve()), str(path)], check=True,
                                                    capture_output=True, timeout=120).stdout)
                    build = str(raw.get("codeVersion"))
                    check_round(path, raw, number, counts[build], values[build])
                except (subprocess.SubprocessError, ValueError, RuntimeError) as error:
                    counts["failed"][type(error).__name__] += 1
    finally:
        builds.supports = original
    for build in sorted(values.keys() | counts.keys()):
        count = counts[build]
        print(f"\n{build}: {dict(count) if build == 'failed' else str(count['rounds']) + ' rounds'}")
        for key in sorted(count):
            if key.endswith(" n"):
                hit, total = count[key[:-2] + " hit"], count[key]
                print(f"  {key[:-2]:16} {hit}/{total} = {hit / total:.1%}")
            elif not key.endswith(" hit") and build != "failed":
                print(f"  {key:16} {count[key]}")
        for key, found in sorted(values[build].items()):
            print(f"  {key:16} median {statistics.median(found):.2f} (n={len(found)})")


if __name__ == "__main__":
    main()
