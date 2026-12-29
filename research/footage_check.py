"""Compare footage labels with the values decoded from one saved round.

    python -m research.footage_check labels.csv --rec <round.rec> [--parser r6d.exe] [--round N]
    python -m research.footage_check labels.csv --payload <full-rate native payload.json> [--round N]

You record and label in-game footage; this script reads your CSV (template:
``research/footage_labels_template.csv``) and prints, per check, whether each
label agrees with the decoded value at the same elapsed time. It never fills in
a missing decode: a label with nothing decoded around it is reported as
``no decoded value``. Output holds no paths. The ``--rec`` path decodes into a
temporary cache and removes it, so it never touches production native caches;
keep label files, footage and `.rec` files out of Git (use the ignored ``out/``
folder). Player names in a labels file stay local.

Columns (header row required, extra columns ignored):

    check      anchor | clock_event | pitch | hp | stance
    round      decoded header round number, 1-based (not the .rec filename, which is used only if the header has none; blank only in a single-round labels file)
    video_s    seconds into the footage, decimal (required for anchor rows)
    hud_clock  the HUD countdown as shown, m:ss
    phase      prep | action | postplant (required whenever hud_clock is given)
    player     the player's name as in the roster (required for kill clock_event and
               for hp, pitch and stance rows)
    value      anchor: blank. clock_event: kill | plant.  pitch: level | up | down.
               hp: the integer on the HUD.  stance: standing | crouched | prone
    note       free text, ignored

Three times stay separate (see docs/research/TICK_CLOCK.md): the HUD clock you
read, the video time, and the decoded elapsed seconds since prep began. Anchor
rows tie the first two together and must be ``prep`` or ``action``; they must
be distinct and chronologically consistent (video time and elapsed both rise).
Offsets that disagree beyond the HUD's one-second resolution keep their
residuals and held-out error, but video-based verdicts are withheld; HUD-only
prep/action checks still run.
``elapsed_from_hud`` ties the HUD to elapsed for a **standard** clock only
(45 s prep, 180 s action). A Custom match with the extended countdown is not
supported. The ``postplant`` HUD is the 45 s defuse countdown, not round elapsed:
a postplant row with only ``hud_clock`` has no elapsed time and is reported as
``no decoded value``. Give ``video_s`` and at least two prep/action anchors to
place a postplant label on the round clock. Labels that name a round must match
the decoded header round number (the decode's round, not the .rec filename); a
labels file cannot be compared across rounds.

What agreement means, and what it does not:

* clock_event: decoded event ``t`` minus the elapsed time. Kill rows name the
  victim and match decoded ``kill`` events or a trusted standalone ``death``
  event for that victim. A named kill wins over a death for the same victim;
  identical duplicate events are collapsed and conflicting timed events are
  reported as ambiguous. Plant rows use the decoded plant event only when its
  timing source is ``clock_reset``; a ``feed_clock`` plant time is reported as a
  feed comparison, not an agree/disagree verdict. The HUD shows
  whole seconds, so the default tolerance is one second; the raw difference is
  compared before display rounding and the signed differences are printed so a
  constant offset can be told from noise.
* hp: the decoded value in force at the label's elapsed time (HP is written when
  it changes), or any value in force within the tolerance window. A sample marked
  ``onlyAt`` is valid only at its exact row; an untimed change follows it, so it
  is not carried into the gap before the next timed sample.
* pitch: the sign convention is not established, so labels are not classified.
  The script reports the median decoded pitch per label group and whether
  ``up > level > down`` (as decoded), reversed, or neither. Observed pitch is
  read from full-rate ``tracks`` rows and from ``rotationOnly`` rows, so a
  stationary hold whose rotation has no position row is still decoded. Samples
  within the tolerance window (default one second, the HUD's resolution) are
  used.
* stance: 0 standing, 1 crouched, 2 prone. Only timed transitions are compared;
  a round that exposes raw ticks only has no decoded value here.

Nothing printed here is "verified against footage" unless the labels were made
independently of this decode; the report states how many labels it used.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import statistics
import sys
import tempfile
from bisect import bisect_right
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

PREP_SECONDS = 45.0
ACTION_SECONDS = 180.0
HUD_RESOLUTION_S = 1.0
DEFAULT_TOLERANCE_S = 1.0
PARSER_TIMEOUT_S = 120.0
PHASES = ("prep", "action", "postplant")
STANCE_VALUES = {"standing": 0, "crouched": 1, "prone": 2}
CHECKS = ("anchor", "clock_event", "pitch", "hp", "stance")
PITCH_GROUPS = ("up", "level", "down")


class LabelError(ValueError):
    """A labels row that cannot be used. The message names the row, never a value of a player."""


class SourceError(ValueError):
    """A label source that cannot be decoded. The message never contains a path or command."""


def parse_hud_clock(text: str) -> float:
    """``2:15`` or ``0:07`` to remaining seconds."""
    parts = str(text).strip().split(":")
    if len(parts) != 2 or not all(p.strip().isdigit() for p in parts):
        raise ValueError("expected m:ss")
    minutes, seconds = int(parts[0]), int(parts[1])
    if seconds >= 60:
        raise ValueError("seconds must be below 60")
    return float(minutes * 60 + seconds)


def elapsed_from_hud(phase: str, remaining_s: float, *, prep_s: float = PREP_SECONDS,
                     action_s: float = ACTION_SECONDS) -> float | None:
    """Elapsed seconds since prep began for a standard-clock HUD reading.

    ``prep``: prep length minus the countdown. ``action``: prep plus the action
    length minus the countdown. ``postplant`` is the 45 s defuse countdown that
    restarts after the plant; its start in the round is not decoded, so it has
    no elapsed value here.
    """
    if phase == "prep":
        return prep_s - remaining_s if 0 <= remaining_s <= prep_s else None
    if phase == "action":
        return prep_s + action_s - remaining_s if 0 <= remaining_s <= action_s else None
    return None


def read_labels(path: Path | str) -> list[dict[str, Any]]:
    """Parse a labels CSV. Raises LabelError naming the row number for a bad row."""
    rows: list[dict[str, Any]] = []
    with open(path, newline="", encoding="utf-8-sig") as stream:
        reader = csv.DictReader(stream)
        missing = {"check"} - set(reader.fieldnames or ())
        if missing:
            raise LabelError("labels file needs a header row with a 'check' column")
        for number, raw in enumerate(reader, start=2):
            raw = {k.strip(): (v or "").strip() for k, v in raw.items() if k}
            if not any(raw.values()):
                continue
            check = raw.get("check", "").lower()
            if check not in CHECKS:
                raise LabelError(f"row {number}: check must be one of {', '.join(CHECKS)}")
            row: dict[str, Any] = {"line": number, "check": check, "player": raw.get("player", ""),
                                   "value": raw.get("value", "").lower(), "phase": raw.get("phase", "").lower(),
                                   "round": None, "video_s": None, "remaining_s": None}
            if row["phase"] and row["phase"] not in PHASES:
                raise LabelError(f"row {number}: phase must be one of {', '.join(PHASES)}")
            for key in ("round", "video_s"):
                if raw.get(key):
                    try:
                        row[key] = int(raw[key]) if key == "round" else float(raw[key])
                    except ValueError:
                        raise LabelError(f"row {number}: {key} is not a number") from None
            if row["round"] is not None and row["round"] <= 0:
                raise LabelError(f"row {number}: round must be a positive integer")
            if row["video_s"] is not None and not math.isfinite(row["video_s"]):
                raise LabelError(f"row {number}: video_s must be finite")
            if raw.get("hud_clock"):
                try:
                    row["remaining_s"] = parse_hud_clock(raw["hud_clock"])
                except ValueError as error:
                    raise LabelError(f"row {number}: hud_clock {error}") from None
            if row["remaining_s"] is not None and not row["phase"]:
                raise LabelError(f"row {number}: rows with hud_clock need a phase")
            if check == "anchor" and (row["remaining_s"] is None or row["phase"] not in ("prep", "action")):
                raise LabelError(f"row {number}: anchor rows need hud_clock and phase prep or action")
            if check == "anchor" and row["video_s"] is None:
                raise LabelError(f"row {number}: anchor rows need video_s")
            if check == "clock_event" and (row["remaining_s"] is None and row["video_s"] is None):
                raise LabelError(f"row {number}: clock_event rows need hud_clock or video_s")
            if check != "anchor" and row["remaining_s"] is None and row["video_s"] is None:
                raise LabelError(f"row {number}: give hud_clock (with phase) or video_s")
            if check in ("pitch", "hp", "stance") and not row["player"]:
                raise LabelError(f"row {number}: {check} rows need a player")
            if check == "clock_event" and row["value"] not in ("kill", "plant"):
                raise LabelError(f"row {number}: clock_event value must be kill or plant")
            if check == "clock_event" and row["value"] == "kill" and not row["player"]:
                raise LabelError(f"row {number}: kill clock_event rows need the victim's player name")
            if check == "clock_event" and row["value"] == "plant" and row["phase"] == "prep":
                raise LabelError(f"row {number}: plant clock_event rows need phase action or postplant")
            if check == "hp":
                try:
                    row["hp"] = int(row["value"])
                except ValueError:
                    raise LabelError(f"row {number}: hp value must be an integer") from None
            if check == "pitch" and row["value"] not in PITCH_GROUPS:
                raise LabelError(f"row {number}: pitch value must be up, level or down")
            if check == "stance" and row["value"] not in STANCE_VALUES:
                raise LabelError(f"row {number}: stance value must be standing, crouched or prone")
            rows.append(row)
    return rows


def validate_rounds(labels: Sequence[Mapping[str, Any]], record_number: Any) -> None:
    """Refuse a labels file that names another round or mixes named and blank rounds."""
    explicit = [row for row in labels if row.get("round") is not None]
    if not explicit:
        return
    if record_number is None:
        raise LabelError("decoded round has no round number; pass --round N matching the labels")
    try:
        decoded = int(record_number)
    except (TypeError, ValueError):
        raise LabelError("decoded round number is not an integer") from None
    for row in labels:
        if row.get("round") is None:
            raise LabelError(f"row {row['line']}: round is blank while other rows name round {decoded}")
        if row["round"] != decoded:
            raise LabelError(f"row {row['line']}: round {row['round']} does not match decoded round {decoded}")


def align_video(anchors: Sequence[Mapping[str, Any]],
                resolution_s: float = HUD_RESOLUTION_S) -> dict[str, Any]:
    """Video seconds to elapsed seconds from distinct, chronological anchors.

    Video runs in real time, so the map is ``elapsed = video - offset`` with the
    offset the median of ``video - elapsed`` over the anchors. Anchors must be
    distinct and chronological: sorting by video time, both video time and
    elapsed must rise strictly. Each anchor is also predicted from the offset of
    the others (leave one out). With only two anchors the offset is fitted but
    the held-out error is unmeasured. Offsets that spread beyond the HUD
    resolution keep their residuals and held-out error, but mark video timing
    unusable so video-based verdicts are withheld.
    """
    points = []
    for row in anchors:
        elapsed = elapsed_from_hud(row["phase"], row["remaining_s"])
        if elapsed is not None and row.get("video_s") is not None:
            points.append((row["video_s"], elapsed, row["line"]))
    if len(points) < 2:
        return {"status": "unknown", "reason": "needs at least two anchors with a valid HUD reading",
                "anchors": len(points), "offset": None, "residuals": [], "heldOutError": None,
                "videoUsable": False}
    ordered = sorted(points)
    if len({v for v, _, _ in ordered}) != len(ordered) or len({e for _, e, _ in ordered}) != len(ordered):
        return {"status": "unknown", "reason": "anchors must be distinct in video_s and HUD reading",
                "anchors": len(ordered), "offset": None, "residuals": [], "heldOutError": None,
                "videoUsable": False}
    if any(b[0] <= a[0] + 1e-9 or b[1] <= a[1] + 1e-9 for a, b in zip(ordered, ordered[1:])):
        return {"status": "unknown", "reason": "anchors must be chronologically consistent (video_s and elapsed both rise)",
                "anchors": len(ordered), "offset": None, "residuals": [], "heldOutError": None,
                "videoUsable": False}
    offsets = [v - e for v, e, _ in ordered]
    offset = statistics.median(offsets)
    residuals = [round(v - e - offset, 3) for v, e, _ in ordered]
    held = None
    if len(ordered) >= 3:
        held = [round(abs(offsets[i] - statistics.median(offsets[:i] + offsets[i + 1:])), 3)
                for i in range(len(ordered))]
    raw_spread = max(offsets) - min(offsets)
    usable = raw_spread <= resolution_s + 1e-9
    spread = round(raw_spread, 3)
    reason = None if usable else (
        f"anchor offsets disagree by {spread:g} s, beyond the {resolution_s:g} s HUD resolution; video timing withheld")
    return {"status": "ok" if usable else "inconsistent", "reason": reason, "anchors": len(ordered),
            "offset": round(offset, 3), "residuals": residuals, "videoUsable": usable,
            "offsetSpread": spread, "heldOutError": None if held is None else
            {"max": max(held), "median": round(statistics.median(held), 3), "values": held},
            "note": "two anchors fit the offset but leave the held-out error unmeasured" if held is None else None}


def _video_usable(alignment: Mapping[str, Any]) -> bool:
    return alignment.get("videoUsable") is True and alignment.get("offset") is not None


def label_elapsed(row: Mapping[str, Any], alignment: Mapping[str, Any]) -> tuple[float | None, str]:
    """Prefer aligned video time when comparing states or a post-plant event."""
    if (row.get("check") != "clock_event" and row.get("video_s") is not None
            and _video_usable(alignment)):
        return row["video_s"] - alignment["offset"], "video"
    if row.get("remaining_s") is not None and row.get("phase") in ("prep", "action"):
        elapsed = elapsed_from_hud(row["phase"], row["remaining_s"])
        if elapsed is not None:
            return elapsed, "hud"
    if row.get("video_s") is not None and _video_usable(alignment):
        return row["video_s"] - alignment["offset"], "video"
    return None, "none"


def elapsed_missing_reason(row: Mapping[str, Any], alignment: Mapping[str, Any]) -> str:
    """Why a row has no elapsed time, without inventing a postplant mapping."""
    if row.get("remaining_s") is not None and row.get("phase") == "postplant":
        if row.get("video_s") is None:
            return "postplant HUD is the 45 s defuse countdown; add video_s with at least two anchors"
        if not _video_usable(alignment):
            detail = alignment.get("reason") or "needs at least two valid anchors"
            return f"postplant HUD is the 45 s defuse countdown; video alignment withheld ({detail})"
        return "no elapsed time for the label"
    if row.get("video_s") is not None and not _video_usable(alignment):
        return alignment.get("reason") or "video alignment unavailable"
    if row.get("remaining_s") is not None and row.get("phase") in ("prep", "action"):
        return "HUD reading outside the phase"
    return "no elapsed time for the label"


def _event_time(event: Mapping[str, Any]) -> float | None:
    value = event.get("t")
    if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value)):
        return float(value)
    return None


def _feed_order(event: Mapping[str, Any], index: int) -> tuple[Any, int]:
    order = event.get("feedIndex")
    return (order if isinstance(order, int) and not isinstance(order, bool) else index, index)


def _one_timed_event(events: Sequence[Mapping[str, Any]], kind: str) -> tuple[Mapping[str, Any] | None, str | None]:
    """One timed event after deduplication, or an ambiguity reason."""
    timed = [event for event in events if _event_time(event) is not None]
    if not timed:
        return None, f"no timed decoded {kind} event"
    times = sorted({round(_event_time(event), 3) for event in timed})
    if len(times) > 1:
        return None, f"ambiguous decoded {kind} events"
    ordered = sorted(enumerate(timed), key=lambda pair: _feed_order(pair[1], pair[0]))
    return ordered[0][1], None


def decoded_eliminations(events: Sequence[Mapping[str, Any]]) -> dict[str, tuple[Mapping[str, Any] | None, str | None]]:
    """One trusted elimination per victim.

    A named ``kill`` beats a standalone ``death`` for the same victim. Identical
    timed duplicates collapse; conflicting times for the same victim are
    rejected as ambiguous rather than picking one.
    """
    by_victim: dict[str, list[Mapping[str, Any]]] = {}
    for event in events:
        if not isinstance(event, Mapping):
            continue
        kind = event.get("type")
        if (kind not in ("kill", "death") or event.get("timestampSource") != "packet"
                or event.get("packetBracketed") is False):
            continue
        victim = event.get("victim")
        if not victim:
            continue
        by_victim.setdefault(str(victim), []).append(event)
    result: dict[str, tuple[Mapping[str, Any] | None, str | None]] = {}
    for victim, found in by_victim.items():
        named = [event for event in found if event.get("type") == "kill"]
        pool = named or found
        event, reason = _one_timed_event(pool, "elimination")
        if event is None and reason == "no timed decoded elimination event" and named:
            # Use the timed death as the timing event when the kill has no time.
            event, reason = _one_timed_event(found, "elimination")
        result[victim] = (event, reason)
    return result


def decoded_plant(events: Sequence[Mapping[str, Any]]) -> tuple[Mapping[str, Any] | None, str | None]:
    """A timed plant event timed by the decoded clock reset, never a feed clock."""
    plants = [event for event in events if isinstance(event, Mapping) and event.get("type") == "plant"
              and event.get("timestampSource") == "clock_reset"]
    return _one_timed_event(plants, "clock_reset plant")


def feed_plant(events: Sequence[Mapping[str, Any]]) -> tuple[Mapping[str, Any] | None, str | None]:
    """A timed plant event from the feed clock, used only for feed comparison."""
    plants = [event for event in events if isinstance(event, Mapping) and event.get("type") == "plant"
              and event.get("timestampSource") == "feed_clock"]
    return _one_timed_event(plants, "feed_clock plant")


def _verdict(kind: str, row: Mapping[str, Any], **fields: Any) -> dict[str, Any]:
    return {"check": row["check"], "line": row["line"], "result": kind, **fields}


def check_clock_events(rows: Iterable[Mapping[str, Any]], record: Mapping[str, Any],
                       alignment: Mapping[str, Any], tolerance: float) -> list[dict[str, Any]]:
    out = []
    events = [e for e in record.get("events", ()) if isinstance(e, Mapping)]
    eliminations = decoded_eliminations(events)
    plant, plant_reason = decoded_plant(events)
    feed_plant_event, _feed_reason = feed_plant(events)
    for row in rows:
        elapsed, basis = label_elapsed(row, alignment)
        if elapsed is None:
            out.append(_verdict("no decoded value", row, labeledElapsed=None, basis=basis,
                                reason=elapsed_missing_reason(row, alignment)))
            continue
        if row["value"] == "kill":
            event, reason = eliminations.get(row["player"], (None, "no packet-timed elimination for that victim"))
        else:
            event, reason = plant, plant_reason
        if event is None:
            if row["value"] == "plant" and feed_plant_event is not None:
                decoded_t = _event_time(feed_plant_event)
                if decoded_t is not None:
                    raw_diff = decoded_t - elapsed
                    out.append(_verdict("feed comparison", row, labeledElapsed=round(elapsed, 3), basis=basis,
                                        decodedT=decoded_t, differenceS=round(raw_diff, 3),
                                        timestampSource="feed_clock", eventType="plant",
                                        withinTolerance=abs(raw_diff) <= tolerance,
                                        reason="plant time is feed_clock, not clock_reset; feed comparison only"))
                    continue
            out.append(_verdict("no decoded value", row, labeledElapsed=round(elapsed, 3), basis=basis,
                                reason=reason))
            continue
        decoded_t = _event_time(event)
        raw_diff = decoded_t - elapsed
        diff = round(raw_diff, 3)
        out.append(_verdict("agree" if abs(raw_diff) <= tolerance else "disagree", row,
                            labeledElapsed=round(elapsed, 3), basis=basis, decodedT=decoded_t,
                            differenceS=diff, timestampSource=event.get("timestampSource"),
                            eventType=event.get("type")))
    return out


def hp_in_force(samples: Sequence[Sequence[Any]], t: float, tolerance: float) -> tuple[list[int], str | None]:
    """HP values decoded as in force at any time in ``[t - tolerance, t + tolerance]``.

    HP is recorded when it changes, so a sample without ``onlyAt`` is in force
    until the next sample. A sample flagged ``onlyAt`` is valid only at its
    exact row: an untimed change follows it, so the value is not carried into
    the gap before the next timed sample. Returns ``([], reason)`` when no
    sample is in force in the window.
    """
    timed = []
    for sample in samples:
        if len(sample) >= 2 and isinstance(sample[0], (int, float)) and isinstance(sample[1], (int, float)) \
                and not isinstance(sample[0], bool) and not isinstance(sample[1], bool):
            timed.append((float(sample[0]), int(sample[1]), bool(sample[3]) if len(sample) >= 4 else False))
    if not timed:
        return [], "no health samples"
    timed.sort(key=lambda row: row[0])
    start, end = t - tolerance, t + tolerance
    values = []
    for index, (at, value, only_at) in enumerate(timed):
        if only_at:
            if start <= at <= end:
                values.append(value)
            continue
        next_at = timed[index + 1][0] if index + 1 < len(timed) else None
        if at <= end and (next_at is None or next_at > start):
            values.append(value)
    if values:
        return values, None
    if timed[0][0] > end:
        return [], "first decoded sample is after the label"
    return [], "no decoded value in force in the window (an untimed change follows the earlier sample)"


def check_hp(rows: Iterable[Mapping[str, Any]], record: Mapping[str, Any], alignment: Mapping[str, Any],
             tolerance: float) -> list[dict[str, Any]]:
    out = []
    health = record.get("health") or {}
    for row in rows:
        elapsed, basis = label_elapsed(row, alignment)
        samples = (health.get(row["player"]) or {}).get("samples")
        if elapsed is None or not samples:
            out.append(_verdict("no decoded value", row, basis=basis,
                                reason=elapsed_missing_reason(row, alignment) if elapsed is None
                                else "no decoded health for that player"))
            continue
        values, reason = hp_in_force(samples, elapsed, tolerance)
        if not values:
            out.append(_verdict("no decoded value", row, labeledElapsed=round(elapsed, 3), basis=basis, reason=reason))
            continue
        out.append(_verdict("agree" if row["hp"] in values else "disagree", row, labeledElapsed=round(elapsed, 3),
                            basis=basis, labeledHp=row["hp"], decodedHp=values))
    return out


def pitch_observations(record: Mapping[str, Any], player: str) -> list[tuple[float, float]]:
    """Observed pitch ``(elapsed, degrees)`` from full-rate tracks and rotationOnly rows."""
    found: list[tuple[float, float]] = []
    for row in (record.get("tracks") or {}).get(player) or []:
        if len(row) >= 8 and isinstance(row[0], (int, float)) and isinstance(row[7], (int, float)) \
                and not isinstance(row[0], bool) and not isinstance(row[7], bool):
            found.append((float(row[0]), float(row[7])))
    rotation = record.get("rotationOnly") or {}
    columns = rotation.get("columns") or []
    if "t" in columns and "pitch" in columns:
        t_index, pitch_index = columns.index("t"), columns.index("pitch")
    else:
        t_index, pitch_index = 1, 5
    for row in ((rotation.get("players") or {}).get(player) or {}).get("rows") or []:
        if len(row) > max(t_index, pitch_index) and isinstance(row[t_index], (int, float)) \
                and isinstance(row[pitch_index], (int, float)) \
                and not isinstance(row[t_index], bool) and not isinstance(row[pitch_index], bool):
            found.append((float(row[t_index]), float(row[pitch_index])))
    return found


def pitch_near(observations: Sequence[tuple[float, float]], t: float,
               window: float = DEFAULT_TOLERANCE_S) -> list[float]:
    """Observed pitch degrees within ``window`` of ``t``."""
    return [value for at, value in observations if abs(at - t) <= window]


def check_pitch(rows: Iterable[Mapping[str, Any]], record: Mapping[str, Any], alignment: Mapping[str, Any],
                tolerance: float = DEFAULT_TOLERANCE_S) -> dict[str, Any]:
    per_label = []
    groups: dict[str, list[float]] = {name: [] for name in PITCH_GROUPS}
    for row in rows:
        elapsed, basis = label_elapsed(row, alignment)
        observations = pitch_observations(record, row["player"])
        values = pitch_near(observations, elapsed, window=tolerance) if elapsed is not None else []
        if not values:
            reason = (elapsed_missing_reason(row, alignment) if elapsed is None
                      else "no observed pitch near the label (needs a full-rate payload)")
            per_label.append(_verdict("no decoded value", row, labeledElapsed=None if elapsed is None else round(elapsed, 3),
                                      basis=basis, reason=reason))
            continue
        median = round(statistics.median(values), 2)
        groups[row["value"]].append(median)
        per_label.append(_verdict("decoded", row, labeledElapsed=round(elapsed, 3), basis=basis,
                                  labeled=row["value"], medianPitchDeg=median, samples=len(values)))
    medians = {name: (round(statistics.median(v), 2) if v else None) for name, v in groups.items()}
    if all(medians[name] is not None for name in PITCH_GROUPS):
        up, level, down = (medians[n] for n in PITCH_GROUPS)
        order = ("up > level > down" if up > level > down else
                 "reversed (down > level > up)" if down > level > up else "neither")
    else:
        order = "unknown (need decoded values for up, level and down)"
    return {"labels": per_label, "medianPitchDegByLabel": medians, "decodedOrdering": order,
            "decodedGroupSizes": {name: len(v) for name, v in groups.items()}}


def stance_at(timed: Sequence[Sequence[Any]], t: float) -> tuple[int | None, str | None]:
    """The decoded stance value in force at ``t`` from timed ``[t, value]`` transitions."""
    clean = sorted((float(r[0]), r[1]) for r in timed if len(r) >= 2 and isinstance(r[0], (int, float)))
    times = [c[0] for c in clean]
    index = bisect_right(times, t) - 1
    if index < 0:
        return None, "before the first decoded transition (initial stance is not decoded)"
    value = clean[index][1]
    if value is None:
        return None, "unknown coverage boundary"
    return int(value), None


def check_stance(rows: Iterable[Mapping[str, Any]], record: Mapping[str, Any], alignment: Mapping[str, Any]) -> list[dict[str, Any]]:
    out = []
    stance = record.get("stance") or {}
    for row in rows:
        elapsed, basis = label_elapsed(row, alignment)
        entry = stance.get(row["player"]) or {}
        timed = entry.get("timed")
        if elapsed is None or not timed:
            out.append(_verdict("no decoded value", row, basis=basis,
                                reason=elapsed_missing_reason(row, alignment) if elapsed is None else
                                ("no timed stance (raw ticks only, clock not validated)" if entry else "no decoded stance for that player")))
            continue
        value, reason = stance_at(timed, elapsed)
        if value is not None and basis == "hud":
            prior, _ = stance_at(timed, elapsed - 1)
            if prior != value or any(
                len(row) >= 2 and isinstance(row[0], (int, float))
                and elapsed - 1 < row[0] <= elapsed + 1 and row[1] != value
                for row in timed
            ):
                value, reason = None, "stance changes within the HUD timing window; use an aligned video label"
        if value is None:
            out.append(_verdict("no decoded value", row, labeledElapsed=round(elapsed, 3), basis=basis, reason=reason))
            continue
        out.append(_verdict("agree" if value == STANCE_VALUES[row["value"]] else "disagree", row,
                            labeledElapsed=round(elapsed, 3), basis=basis, labeled=row["value"], decoded=value))
    return out


def summarize(results: Iterable[Mapping[str, Any]]) -> dict[str, int]:
    counts = {"agree": 0, "disagree": 0, "no decoded value": 0, "decoded": 0}
    for item in results:
        counts[item["result"]] = counts.get(item["result"], 0) + 1
    return counts


def compare(labels: Sequence[Mapping[str, Any]], record: Mapping[str, Any], *,
            tolerance: float = DEFAULT_TOLERANCE_S) -> dict[str, Any]:
    """Run every check present in ``labels`` against one decoded round record."""
    validate_rounds(labels, record.get("number"))
    if record.get("prepSeconds", PREP_SECONDS) != PREP_SECONDS:
        raise SourceError("the comparison requires the standard 45 s prep clock")
    by_check = {name: [r for r in labels if r["check"] == name] for name in CHECKS}
    alignment = align_video(by_check["anchor"])
    report: dict[str, Any] = {"alignment": alignment, "toleranceS": tolerance,
                              "labelCounts": {name: len(rows) for name, rows in by_check.items()}}
    if by_check["clock_event"]:
        results = check_clock_events(by_check["clock_event"], record, alignment, tolerance)
        report["clock_event"] = {"results": results, "summary": summarize(results)}
    if by_check["hp"]:
        results = check_hp(by_check["hp"], record, alignment, tolerance)
        report["hp"] = {"results": results, "summary": summarize(results)}
    if by_check["pitch"]:
        pitch = check_pitch(by_check["pitch"], record, alignment, tolerance)
        report["pitch"] = {**pitch, "summary": summarize(pitch["labels"])}
    if by_check["stance"]:
        results = check_stance(by_check["stance"], record, alignment)
        report["stance"] = {"results": results, "summary": summarize(results)}
    return report


def load_record(args: argparse.Namespace) -> Mapping[str, Any]:
    """The decoded round record from a payload file or by decoding one .rec at full rate."""
    if args.payload:
        try:
            payload = json.loads(Path(args.payload).read_text(encoding="utf-8"))
        except FileNotFoundError:
            raise SourceError("payload file not found") from None
        except OSError as error:
            raise SourceError(f"could not read payload ({type(error).__name__})") from None
        except ValueError:
            raise SourceError("payload is not valid JSON") from None
        if not isinstance(payload, Mapping):
            raise SourceError("payload is not a JSON object")
        rounds = payload.get("rounds", [])
    else:
        import subprocess

        import native_tracks

        rec = Path(args.rec)
        try:
            completed = subprocess.run([str(args.parser), str(rec)], capture_output=True, check=True,
                                       timeout=PARSER_TIMEOUT_S)
        except subprocess.TimeoutExpired:
            raise SourceError(f"parser timed out after {PARSER_TIMEOUT_S:g} s") from None
        except subprocess.CalledProcessError:
            raise SourceError("parser failed (CalledProcessError)") from None
        except OSError as error:
            raise SourceError(f"could not run parser ({type(error).__name__})") from None
        try:
            raw = json.loads(completed.stdout)
        except ValueError:
            raise SourceError("parser output is not valid JSON") from None
        if not isinstance(raw, dict):
            raise SourceError("parser output is not a JSON object")
        raw.setdefault("matchFeedback", [])
        try:
            with tempfile.TemporaryDirectory(prefix="footage-check-") as cache:
                payload = native_tracks.build_payload(rec.parent, [raw], round_pairs=[(rec, raw)],
                                                      match_id=rec.parent.name, rate="full", cache_dir=cache)
        except native_tracks.UnsupportedRoundClock:
            raise SourceError("extended Custom Match countdown is not supported by this comparison") from None
        except Exception as error:  # keep messages free of parser paths and private values
            raise SourceError(f"could not decode round ({type(error).__name__})") from None
        rounds = payload.get("rounds", [])
    if not isinstance(rounds, list) or any(not isinstance(row, Mapping) for row in rounds):
        raise SourceError("payload rounds must be an array of objects")
    if args.round is not None:
        rounds = [r for r in rounds if r.get("number") == args.round]
    if len(rounds) != 1:
        raise SourceError(f"expected exactly one round, found {len(rounds)}; pass --round N")
    return rounds[0]


def main(argv: list[str] | None = None) -> int:
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("labels", type=Path)
    source = cli.add_mutually_exclusive_group(required=True)
    source.add_argument("--rec", type=Path, help="one saved round; decoded at full rate with the parser")
    source.add_argument("--payload", type=Path, help="a saved full-rate native payload (JSON)")
    cli.add_argument("--parser", type=Path, default=Path(__file__).resolve().parents[1] / "r6d.exe")
    cli.add_argument("--round", type=int)
    cli.add_argument("--tolerance", type=float, default=DEFAULT_TOLERANCE_S, help="seconds (default 1.0, the HUD's resolution)")
    cli.add_argument("--json", action="store_true", help="print the whole report as JSON")
    args = cli.parse_args(argv)
    root = Path(__file__).resolve().parents[1]
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    try:
        labels = read_labels(args.labels)
        report = compare(labels, load_record(args), tolerance=args.tolerance)
    except OSError as error:
        cli.error(f"could not read labels ({type(error).__name__})")
    except (UnicodeError, csv.Error):
        cli.error("labels must be a valid UTF-8 CSV")
    except (LabelError, SourceError) as error:
        cli.error(str(error))
    if args.json:
        print(json.dumps(report, indent=2))
        return 0
    align = report["alignment"]
    print(f"labels: {report['labelCounts']}")
    if align.get("offset") is None:
        print(f"video alignment: {align['status']} ({align['reason']})")
    else:
        line = (f"video alignment: {align['status']}, offset {align['offset']} s, "
                f"residuals {align['residuals']}, held-out {align['heldOutError']}")
        if align.get("reason"):
            line += f" ({align['reason']})"
        print(line)
    for name in ("clock_event", "hp", "pitch", "stance"):
        if name in report:
            print(f"{name}: {report[name]['summary']}")
            if name == "pitch":
                print(f"  median decoded pitch by label: {report[name]['medianPitchDegByLabel']}; ordering {report[name]['decodedOrdering']}")
            rows = report[name].get("results") or report[name].get("labels")
            for item in rows:
                detail = {k: v for k, v in item.items() if k not in ("check", "line", "result")}
                print(f"  line {item['line']}: {item['result']} {detail}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
