"""Inventory non-pawn entity candidates in saved rounds and test them against known events.

Read only, research only. Build 10050079. Run from the repo root:

    python -m research.native.entity_probe --parser out/parser-fix/r6d.exe \
        --controls out/h-controls.json > out/h-entity.json

Output holds counts and record family codes only: no paths, names, IDs or handles.
Handles are local to one round. A position is three floats read at byte 6 of a
few observed record families, so every class below is a candidate, not a decoded
object. The probe reads no floor plan, mesh or other static geometry. See
docs/research/ENTITY_WORLD_STATE.md.
"""

import argparse
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import math
from pathlib import Path
from statistics import median
import struct
import subprocess
import time
import zlib

import app_paths
from research.native import builds, extract, scene_probe, tick_clock


GADGET_FAMILIES = extract.GADGET_TYPES
SCENE_FAMILIES = tuple(sorted(scene_probe.POSITION_RECORDS - set(GADGET_FAMILIES)))
# Pawn layouts on a handle that did not pass the pawn screen.
POSITION_FAMILIES = frozenset((*GADGET_FAMILIES, *SCENE_FAMILIES, *extract.PAWN_POS_TYPES))

MIN_MOVING_ROWS = 10
MOVING_SPAN_M = 1.5          # horizontal, the screen the native gadget export uses
STATIONARY_SPAN_M = 0.1      # every axis
BASELINE_S = 5.0             # first record within this of the first snapshot
ARENA_MARGIN_M = (10.0, 3.0)  # horizontal and vertical, around observed pawn positions
NEAR_M = (1.5, 2.0)          # horizontal and vertical
PAWN_AGE_S = 2.0
FOLLOW_AGE_S = 0.5
FOLLOW_SHARE = 0.8

# Seconds around the event time. Stated before the first run and not tuned.
WINDOWS = {"plantComplete": ((-2.0, 2.0), "plant"), "plantStart": ((-9.0, -5.0), "plant"),
           "disableComplete": ((-2.0, 2.0), "disable"), "kill": ((-0.5, 2.0), "kill")}
SHIFT_S = {"plant": 20.0, "disable": 20.0, "kill": 15.0}
ACTOR_SIDE = {"plant": "Attack", "disable": "Defense"}
# Chosen AFTER the first library run, because it stood out in the plantStart window.
# Its counts are exploratory and need a labelled capture.
MARKER_SIGNATURE = "c003"
MARKER_WINDOW = WINDOWS["plantStart"][0]
# A second post-hoc split, by whether the marker handle also wrote this record.
MARKER_FAMILY = "e001"

# Control labels are a fixed vocabulary so that no private text reaches the output.
CONTROL_LABELS = ("lair_wall_intact", "lair_wall_open", "lair_wall_hatch", "lair_hardwall_paper",
                  "lair_movement", "lair_pitch", "lair_drone", "chalet_barrier")


# ---------------------------------------------------------------- records


def collect(stream, frames):
    """Walk declared snapshot envelopes. Returns ({handle: entry}, counters)."""
    handles, counts = {}, Counter()
    for tick, handle, flags, record in scene_probe.snapshot_records(stream, frames):
        counts["envelopes"] += 1
        if flags or len(record) < 18 or record[:4] != extract.REC_MAGIC:
            counts["otherEnvelopes"] += 1
            continue
        kind = record[4:6].hex()
        entry = handles.get(handle)
        if entry is None:
            entry = handles[handle] = {"first": tick, "last": tick, "types": Counter(), "crc": {},
                                       "changed": False, "positions": {}, "descriptors": [],
                                       "tailIds": Counter(), "shape": False}
        entry["last"] = tick
        entry["types"][kind] += 1
        digest = zlib.crc32(record[6:])
        entry["changed"] |= entry["crc"].setdefault(kind, digest) != digest
        entry["crc"][kind] = digest
        if len(record) >= 200:
            entry["tailIds"][struct.unpack_from("<Q", record, len(record) - 8)[0]] += 1
        if kind in extract.DESC_TYPES and 150 <= len(record) <= 400 and len(entry["descriptors"]) < 2:
            entry["descriptors"].append(record)
        if scene_probe.shape_points(record):
            entry["shape"] = True
        if kind in POSITION_FAMILIES:
            xyz = struct.unpack_from("<3f", record, 6)
            # Near-zero triples are what unrelated bytes read as; they are not places.
            if all(math.isfinite(v) and abs(v) < 1000 for v in xyz) and max(map(abs, xyz)) >= 0.01:
                held = entry["positions"].get(tick)
                if held is None or (kind in GADGET_FAMILIES and held[3] not in GADGET_FAMILIES):
                    entry["positions"][tick] = (*xyz, kind)
    return handles, counts


def spans(points):
    return tuple(max(p[axis] for p in points) - min(p[axis] for p in points) for axis in range(3))


def classify(entry):
    points = list(entry["positions"].values())
    if not points:
        return "unpositioned_changing" if entry["changed"] else "unpositioned_constant"
    x, y, z = spans(points)
    if len(points) >= MIN_MOVING_ROWS and max(x, y) >= MOVING_SPAN_M:
        return "moving"
    if max(x, y, z) < STATIONARY_SPAN_M:
        return "stationary" if len(points) > 1 else "single_observation"
    return "other_positioned"


def signature(entry):
    """Position families seen on the handle, as a stable label."""
    return "+".join(sorted({p[3] for p in entry["positions"].values()})) or "none"


def vote_status(votes):
    """(status, winner) for roster votes: none, unique, majority or tied."""
    ranked = votes.most_common()
    if not ranked:
        return "none", None
    if len(ranked) == 1:
        return "unique", ranked[0][0]
    if ranked[0][1] == ranked[1][1]:
        return "tied", None
    return "majority", ranked[0][0]


def owners(entry, players):
    """Two independent weak owner signals: descriptor bytes and record suffixes."""
    descriptor, tail = Counter(), Counter()
    for player in players:
        key = struct.pack("<Q", player["id"])
        descriptor[player["username"]] += sum(key in payload for payload in entry["descriptors"])
        tail[player["username"]] += entry["tailIds"].get(player["id"], 0)
    return vote_status(+descriptor), vote_status(+tail)


# ---------------------------------------------------------------- pawns


class Pawns:
    """Observed pawn positions by roster name, queried at raw ticks."""

    def __init__(self, handles, table, players):
        type_counts = {h: e["types"] for h, e in handles.items()}
        self.handles = set(extract.pawn_handles(type_counts))
        named = extract.unique_owner_map(
            sorted(self.handles), {h: handles[h]["tailIds"] for h in self.handles},
            {p["id"]: p["username"] for p in players})
        self.table = table
        self.tracks = {}
        for handle, name in named.items():
            rows = [(t, *p) for t, p in sorted(handles[handle]["positions"].items())
                    if p[3] in extract.PAWN_POS_TYPES]
            if rows:
                self.tracks[name] = ([r[0] for r in rows], rows)
        points = [p for h in self.handles for p in handles[h]["positions"].values()]
        self.box = None
        if points:
            pad = (ARENA_MARGIN_M[0], ARENA_MARGIN_M[0], ARENA_MARGIN_M[1])
            self.box = [(min(p[i] for p in points) - pad[i], max(p[i] for p in points) + pad[i])
                        for i in range(3)]
        self.longest_gap = self._longest_gap(handles)

    def _longest_gap(self, handles):
        best = None
        for handle in self.handles:
            ticks = sorted(t for t, p in handles[handle]["positions"].items()
                           if p[3] in extract.PAWN_POS_TYPES)
            for a, b in zip(ticks, ticks[1:]):
                if best is None or b - a > best[1] - best[0]:
                    best = a, b
        return best

    def inside(self, point):
        return bool(self.box) and all(low <= point[i] <= high for i, (low, high) in enumerate(self.box))

    def near(self, point, tick, age=PAWN_AGE_S):
        """Names whose latest position at or before ``tick`` is close to ``point``."""
        found = set()
        if tick >= len(self.table):
            return frozenset()
        for name, (ticks, rows) in self.tracks.items():
            i = bisect_right(ticks, tick) - 1
            if i < 0 or self.table[tick] - self.table[ticks[i]] > age:
                continue
            x, y, z = rows[i][1:4]
            if math.hypot(point[0] - x, point[1] - y) <= NEAR_M[0] and abs(point[2] - z) <= NEAR_M[1]:
                found.add(name)
        return frozenset(found)


def followed(positions, pawns):
    """The pawn that stays beside a moving candidate for most of its samples, or None."""
    hits = Counter()
    for tick, point in positions.items():
        hits.update(pawns.near(point, tick, FOLLOW_AGE_S))
    if not hits:
        return None
    name, count = hits.most_common(1)[0]
    return name if count >= FOLLOW_SHARE * len(positions) else None


def motion_interval(positions):
    """Ticks holding the middle 90% of the path length, so a spawn settle does not stretch it."""
    rows = sorted(positions.items())
    travelled = [0.0]
    for (_, a), (_, b) in zip(rows, rows[1:]):
        travelled.append(travelled[-1] + math.dist(a[:3], b[:3]))
    total = travelled[-1]
    if not total:
        return rows[0][0], rows[-1][0]
    low = bisect_right(travelled, 0.05 * total)
    high = bisect_left(travelled, 0.95 * total)
    return rows[min(low, len(rows) - 1)][0], rows[min(high, len(rows) - 1)][0]


# ---------------------------------------------------------------- one round


def event_times(raw, clock, stream, frames):
    """Feed events on the header table axis. Missing evidence is counted, never filled."""
    events, counts = [], Counter()
    resets = [s for s in clock.segments if s["phase"] == "reset" and s["status"] == "ok"]
    reset = resets[0] if len(resets) == 1 else None
    feedback = raw.get("matchFeedback") or []
    kinds = [(e.get("type") or {}).get("name") for e in feedback]
    if "DefuserPlantComplete" in kinds:
        counts["feedPlants"] += 1
        if reset:
            events.append(("plant", reset["phaseStartTableS"], None))
        else:
            counts["feedPlantsUntimed"] += 1
    elif reset:
        counts["resetWithoutFeedPlant"] += 1
        events.append(("resetOnly", reset["phaseStartTableS"], None))
    for event, kind in zip(feedback, kinds):
        if kind != "DefuserDisableComplete":
            continue
        counts["feedDisables"] += 1
        left = event.get("timeInSeconds")
        if reset and type(left) in (int, float) and 0 <= left <= extract.DEFUSE_SECONDS:
            events.append(("disable", reset["originTableS"] - left, None))
        else:
            counts["feedDisablesUntimed"] += 1
    packets = extract.parse_feed(stream, frames, [p["username"] for p in raw.get("players") or []])
    for _, _, kind, _, victim, offset, _ in extract.death_feed(feedback, packets):
        if kind != "kill":
            continue
        counts["feedKills"] += 1
        found = clock.at_offset(offset, len(extract.FEED_MAGIC)) if offset is not None else {}
        if found.get("tableS") is None:
            counts["feedKillsUntimed"] += 1
        else:
            events.append(("kill", found["tableS"], victim))
    action = [s for s in clock.segments if s["phase"] == "action" and s["status"] == "ok"]
    span = (action[0]["phaseStartTableS"], action[0]["lastTableS"]) if action else None
    return events, span, bool(reset), counts


def summarize(raw, stream, frames, table, clock, info):
    """Counts and anonymous per-handle rows for one round."""
    handles, counts = collect(stream, frames)
    players = (raw or {}).get("players") or []
    sides = {}
    if raw:
        teams = raw.get("teams") or []
        sides = {p["username"]: teams[p["teamIndex"]].get("role") for p in players
                 if 0 <= p.get("teamIndex", -1) < len(teams)}
    pawns = Pawns(handles, table, players)
    counts.update(rounds=1, frames=len(frames), pawnHandles=len(pawns.handles),
                  handles=len(handles) - len(pawns.handles))
    first_tick = frames[0][1]
    start_s = table[first_tick] if first_tick < len(table) else None
    custom = info["metadata"].get("matchType") in tick_clock.CUSTOM_MATCH_TYPES
    rows, recurrence = [], []
    for handle, entry in handles.items():
        if handle in pawns.handles:
            continue
        kind = classify(entry)
        counts["class." + kind] += 1
        positions = entry["positions"]
        first = entry["first"]
        first_s = table[first] if first < len(table) else None
        late = None if first_s is None or start_s is None else first_s - start_s > BASELINE_S
        inside = None
        if positions:
            inside = all(pawns.inside(p) for p in positions.values())
            where = "Inside" if inside else "Outside"
            counts[f"positioned.{where}.{kind}"] += 1
            counts[f"signature.{kind}.{signature(entry)}"] += 1
        if late is not None:
            counts[f"firstRecord.{'late' if late else 'baseline'}.{kind}"] += 1
        counts["endsEarly." + kind] += entry["last"] < frames[-1][1]
        # Timing coverage: header table, then a calibrated countdown segment.
        lookup = clock.at_tick(first)
        counts["timing.tableSeconds." + kind] += first_s is not None
        calibrated = lookup["status"] == "ok"
        counts["timing.calibrated." + kind] += calibrated
        counts["timing.roundElapsed." + kind] += lookup["roundElapsedS"] is not None
        if kind == "moving":
            counts["movingPhase." + (lookup["phase"] if calibrated else "unknown")] += 1
        if entry["shape"]:
            counts["shapeLayout." + kind] += 1
        positioned_tick = min(positions) if positions else None
        first_point = positions[positioned_tick][:3] if positions else None
        if players and positions and inside:
            (descriptor, named), (tail, tail_named) = owners(entry, players)
            counts[f"owner.descriptor.{kind}.{descriptor}"] += 1
            counts[f"owner.suffix.{kind}.{tail}"] += 1
            if named is not None and tail_named is not None:
                counts[f"owner.{'agree' if named == tail_named else 'disagree'}.{kind}"] += 1
            if kind == "moving":
                beside = followed(positions, pawns)
                if beside is None:
                    counts["moving.independent"] += 1
                else:
                    counts["moving.followsPawn"] += 1
                    counts["moving.followsPawn.owner" + (
                        "Unknown" if named is None else "Same" if named == beside else "Other")] += 1
                began = clock.at_tick(motion_interval(positions)[0])
                if began["status"] == "ok" and began["phase"] == "prep":
                    counts["prepMovingOwnerSide." + str(sides.get(named, "unknown"))] += 1
        if not custom and positions and inside and kind in ("stationary", "single_observation"):
            key = (info["metadata"].get("worldId"), signature(entry),
                   *(round(v * 20) for v in first_point))
            recurrence.append((hashlib.sha256(repr(key).encode()).digest()[:12],
                               f"{kind}.{signature(entry)}", bool(late)))
        positioned_s = (table[positioned_tick]
                        if positioned_tick is not None and positioned_tick < len(table) else None)
        rows.append({"firstS": first_s, "posS": positioned_s if inside else None,
                     "signature": signature(entry),
                     "kind": kind, "families": tuple(sorted(entry["types"])),
                     "near": pawns.near(first_point, positioned_tick)
                     if inside and positioned_s is not None else frozenset()})
    result = {"counts": counts, "recurrence": recurrence, "rows": [], "events": [],
              "actionSpan": None, "hasReset": False, "sides": sides, "standard": False}
    if raw and info["metadata"].get("matchType") in builds.ROUND_ELAPSED_MATCH_TYPES.get(info.get("build"), ()):
        events, span, has_reset, event_counts = event_times(raw, clock, stream, frames)
        counts.update(event_counts)
        counts["standardRounds"] += 1
        feed_plant = event_counts["feedPlants"] > 0
        result.update(rows=rows, events=events, actionSpan=span, standard=True,
                      hasReset=has_reset or feed_plant)
    return result, handles, pawns


def control_report(label, handles, pawns, frames, table):
    """Per-capture inventory for one labelled control."""
    out = {"frames": len(frames), "pawnHandles": len(pawns.handles)}
    classes, moving, families, shapes = Counter(), [], Counter(), Counter()
    gap = pawns.longest_gap
    for handle, entry in handles.items():
        if handle in pawns.handles:
            continue
        kind = classify(entry)
        classes[kind] += 1
        for family in entry["types"]:
            families[family] += 1
        if entry["shape"]:
            shapes[kind] += 1
        if kind != "moving":
            continue
        start, end = motion_interval(entry["positions"])
        point = entry["positions"][min(entry["positions"])]
        horizontal = spans(list(entry["positions"].values()))[:2]
        moving.append({"signature": signature(entry), "rows": len(entry["positions"]),
                       "insideArena": all(pawns.inside(p) for p in entry["positions"].values()),
                       "horizontalRangeM": round(max(horizontal), 2),
                       "startTableS": round(table[start], 2) if start < len(table) else None,
                       "endTableS": round(table[end], 2) if end < len(table) else None,
                       "firstZ": round(point[2], 1),
                       "insideLongestPawnGap": bool(gap and gap[0] <= start and end <= gap[1])})
    moving.sort(key=lambda m: (m["signature"], m["startTableS"] or 0))
    out.update(classes=dict(classes), moving=moving, shapeLayout=dict(shapes),
               longestPawnGapS=round(table[gap[1]] - table[gap[0]], 2)
               if gap and gap[1] < len(table) else None)
    return out, families


def compare_controls(families):
    """Record families new against the intact round, checked against the no-break shots."""
    baseline = families.get("lair_wall_intact")
    if baseline is None:
        return {}
    result = {}
    for label in ("lair_wall_open", "lair_wall_hatch", "lair_hardwall_paper"):
        if label in families:
            result[label] = sorted(set(families[label]) - set(baseline))
    openings = [set(result[k]) for k in ("lair_wall_open", "lair_wall_hatch") if k in result]
    if openings:
        shared = set.intersection(*openings)
        result["newInEveryOpening"] = sorted(shared)
        if "lair_hardwall_paper" in result:
            result["newInEveryOpeningAndNotInNoBreak"] = sorted(shared - set(result["lair_hardwall_paper"]))
    return result


# ---------------------------------------------------------------- events


def actors(sides, event, victim):
    if event == "kill":
        return {victim}
    return {name for name, side in sides.items() if side == ACTOR_SIDE[event]}


def first_near_offset(round_, event, time_s, window, victim):
    """Seconds from the event to the earliest new candidate beside the named player."""
    wanted = actors(round_["sides"], event, victim)
    return min(row["posS"] for row in round_["rows"]
               if row["posS"] is not None and time_s + window[0] <= row["posS"] <= time_s + window[1]
               and row["near"] & wanted) - time_s


def window_hits(rows, sides, event, time_s, window, victim):
    """Which candidate kinds first appear in one window. Each key is at most True."""
    low, high = time_s + window[0], time_s + window[1]
    hits = set()
    wanted = actors(sides, event, victim)
    for row in rows:
        if row["firstS"] is not None and low <= row["firstS"] <= high:
            hits.add("anyNewHandle")
            hits.update("family." + f for f in row["families"])
        if row["posS"] is None or not low <= row["posS"] <= high:
            continue
        hits.add("anyNewPositioned")
        hits.add("positioned." + row["kind"])
        hits.add("signature." + row["signature"])
        # Specificity: did something appear beside a player the event does not name?
        if row["near"] - wanted and not row["near"] & wanted:
            hits.add("nearOtherPlayer.any")
        if row["near"] & wanted:
            hits.add("nearActor.any")
            hits.add("nearActor." + row["kind"])
            hits.add("nearActor.signature." + row["signature"])
    return hits


def evaluate(rounds):
    """Hits in event windows, against shifted windows and rounds without a plant."""
    plain = [r for r in rounds if r["standard"] and not r["hasReset"] and r["actionSpan"]]
    report = {}
    for name, (window, event) in WINDOWS.items():
        tallies = {"event": Counter(), "shifted": Counter(), "noPlantRound": Counter()}
        trials, offsets = Counter(), []
        for round_ in rounds:
            for kind, time_s, victim in round_["events"]:
                if kind != event:
                    continue
                trials["event"] += 1
                found = window_hits(round_["rows"], round_["sides"], event, time_s, window, victim)
                tallies["event"].update(found)
                if "nearActor.any" in found:
                    offsets.append(first_near_offset(round_, event, time_s, window, victim))
                earlier = time_s - SHIFT_S[event]
                floor = round_["actionSpan"][0] if round_["actionSpan"] else None
                if floor is not None and earlier + window[0] >= floor:
                    trials["shifted"] += 1
                    tallies["shifted"].update(window_hits(round_["rows"], round_["sides"], event,
                                                          earlier, window, victim))
                if event != "plant" or not round_["actionSpan"]:
                    continue
                offset = time_s - round_["actionSpan"][0]
                for other in plain:
                    at = other["actionSpan"][0] + offset
                    if at + window[1] > other["actionSpan"][1]:
                        continue
                    trials["noPlantRound"] += 1
                    tallies["noPlantRound"].update(window_hits(other["rows"], other["sides"], event,
                                                               at, window, None))
        keys = set().union(*tallies.values())
        # Keep every pooled measure; keep a family or signature only if events reach it.
        floor = max(3, trials["event"] // 4)
        keys = sorted(k for k in keys if not k.startswith(("family.", "signature.", "nearActor.signature."))
                      or tallies["event"][k] >= floor)
        offsets.sort()
        report[name] = {"trials": dict(trials), "minimumEventHitsToList": floor,
                        "nearActorOffsetS": {"n": len(offsets), "min": round(offsets[0], 2),
                                             "median": round(median(offsets), 2),
                                             "max": round(offsets[-1], 2)} if offsets else None,
                        "hits": {k: {arm: tallies[arm][k] for arm in tallies if trials[arm]}
                                 for k in keys}}
    return report


def recurrence_counts(rounds):
    """Whether a resting position repeats in another round on the same map, to 5 cm."""
    seen = Counter(key for r in rounds for key in {key for key, _, _ in r["recurrence"]})
    out = {}
    for r in rounds:
        for key, group, late in r["recurrence"]:
            tally = out.setdefault(group, Counter())
            arm = "late" if late else "baseline"
            tally[arm] += 1
            tally[arm + "SamePlaceInAnotherRound"] += seen[key] > 1
    # Rare families are pooled so the report stays readable.
    pooled = {}
    for group, tally in out.items():
        name = group if sum(tally[arm] for arm in ("baseline", "late")) >= 20 else group.split(".")[0] + ".rare"
        pooled.setdefault(name, Counter()).update(tally)
    return {name: dict(tally) for name, tally in sorted(pooled.items())}


def marker_report(rounds):
    """Every post-hoc plant marker in standard rounds, not only those near a plant."""
    counts, offsets = Counter(), []
    for round_ in rounds:
        if not round_["standard"] or not round_["actionSpan"]:
            continue
        attackers = {name for name, side in round_["sides"].items() if side == "Attack"}
        marks = [row for row in round_["rows"]
                 if row["kind"] == "single_observation" and row["signature"] == MARKER_SIGNATURE
                 and row["posS"] is not None and row["near"] & attackers]
        times = {kind: t for kind, t, _ in round_["events"] if kind in ("plant", "resetOnly")}
        group = ("feedPlant" if "plant" in times else "resetOnly" if "resetOnly" in times
                 else "plantUntimed" if round_["hasReset"] else "noPlant")
        counts[group + ".rounds"] += 1
        counts[group + ".roundsWithMarker"] += bool(marks)
        anchor = times.get("plant", times.get("resetOnly"))
        in_window = []
        for row in marks:
            layout = "with" if MARKER_FAMILY in row["families"] else "without"
            inside = anchor is not None and MARKER_WINDOW[0] <= row["posS"] - anchor <= MARKER_WINDOW[1]
            counts[f"{'inWindow' if inside else 'outsideWindow'}.{layout}{MARKER_FAMILY}"] += 1
            start, end = round_["actionSpan"]
            phase = "beforeAction" if row["posS"] < start else "action" if row["posS"] <= end else "afterAction"
            counts[f"{group}.markers.{phase}"] += 1
            if inside:
                in_window.append(round(row["posS"] - anchor, 2))
        if anchor is not None:
            counts[group + ".roundsWithMarkerInWindow"] += bool(in_window)
            counts[group + ".markersInWindow"] += len(in_window)
            offsets += in_window if group == "feedPlant" else []
    offsets.sort()
    return {"signature": MARKER_SIGNATURE, "chosenAfterFirstRun": True, "windowS": list(MARKER_WINDOW),
            "splitFamily": MARKER_FAMILY, "counts": dict(sorted(counts.items())),
            "feedPlantOffsetS": {"n": len(offsets), "min": offsets[0], "median": median(offsets),
                                 "max": offsets[-1]} if offsets else None}


# ---------------------------------------------------------------- driver


def scan(job):
    path, parser, label = job
    try:
        info, table = tick_clock.read_header(path)
        if table is None:
            return {"failed": "header." + str(info["reason"])}
        completed = subprocess.run([str(parser), str(path)], capture_output=True, timeout=90)
        raw = json.loads(completed.stdout) if completed.returncode == 0 else None
        stream = extract.load_stream(path)
        frames = extract.find_frames(stream)
        if not frames:
            return {"failed": "no_snapshot_frames"}
        clock = tick_clock.build_clock(stream, table, build=info["build"], frames=frames,
                                       match_type=info["metadata"].get("matchType"))
        result, handles, pawns = summarize(raw, stream, frames, table, clock, info)
        result["counts"]["parsed"] += raw is not None
        result["counts"]["clock." + (clock.status if clock.status == "ok" else clock.reason)] += 1
        result["counts"]["matchType." + str(info["metadata"].get("matchType"))] += 1
        result["counts"]["streamBytes"] += len(stream)
        if label:
            result["control"] = label, *control_report(label, handles, pawns, frames, table)
        return result
    except (OSError, ValueError, KeyError, IndexError, struct.error, subprocess.TimeoutExpired) as error:
        # Error text can quote a path or a name, so only the type is kept.
        return {"failed": "error." + type(error).__name__}


def combine(results):
    totals, rounds, controls, families = Counter(), [], {}, {}
    for result in results:
        if "failed" in result:
            totals["failed." + result["failed"]] += 1
            continue
        totals.update(result["counts"])
        rounds.append(result)
        if "control" in result:
            label, report, found = result["control"]
            controls[label], families[label] = report, found
    return {"totals": dict(sorted(totals.items())), "events": evaluate(rounds),
            "plantMarker": marker_report(rounds),
            "restingRecurrence": recurrence_counts(rounds), "controls": controls,
            "controlFamiliesNewVsIntact": compare_controls(families)}


def load_controls(path):
    if path is None:
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if set(data) - set(CONTROL_LABELS):
        raise ValueError("Unknown control label; use: " + ", ".join(CONTROL_LABELS))
    return {Path(value).resolve(): label for label, value in data.items()}


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--root", type=Path, help="MatchReplay folder; detected when omitted")
    cli.add_argument("--parser", type=Path, default=app_paths.parser_path(), help="r6d executable")
    cli.add_argument("--controls", type=Path, help="JSON object of control label to local .rec path")
    cli.add_argument("--workers", type=int, default=3)
    cli.add_argument("--limit", type=int, help="scan only the first N files in path order, plus controls")
    args = cli.parse_args()
    root, _ = app_paths.resolve_replay_root(args.root)
    if root is None or not root.is_dir():
        cli.error("No replay folder available. Pass --root or run the synthetic tests.")
    if not args.parser.is_file():
        cli.error("Parser executable not found")
    try:
        labels = load_controls(args.controls)
    except (OSError, ValueError) as error:
        cli.error(f"Could not read the control list ({type(error).__name__})")
    paths = sorted(path.resolve() for path in root.rglob("*.rec"))
    selected = paths[:args.limit] if args.limit else paths
    selected += [path for path in labels if path not in selected and path.is_file()]
    started = time.monotonic()
    jobs = [(path, args.parser.resolve(), labels.get(path)) for path in selected]
    with ProcessPoolExecutor(args.workers) as pool:
        report = combine(pool.map(scan, jobs))
    report["run"] = {
        "filesAvailable": len(paths), "filesAttempted": len(jobs), "workers": args.workers,
        "wallSeconds": round(time.monotonic() - started, 1),
        "parserSha256": hashlib.sha256(args.parser.read_bytes()).hexdigest()[:16],
        "controlsRequested": len(labels), "controlsRead": len(report["controls"]),
    }
    print(json.dumps(report, indent=1, sort_keys=True, allow_nan=False))


if __name__ == "__main__":
    main()
