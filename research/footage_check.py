"""Compare footage labels with the values decoded from one saved round.

    python -m research.footage_check labels.csv --rec <round.rec> [--parser r6d.exe] [--round N]
    python -m research.footage_check labels.csv --payload <full-rate native payload.json> [--round N]

You record and label in-game footage; this script reads your CSV (template:
``research/footage_labels_template.csv``) and prints, per check, whether each
label agrees with the decoded value at the same elapsed time. It never fills in
a missing decode: a label with nothing decoded around it is reported as
``no decoded value``. Read only; output holds no paths. Keep label files, footage
and `.rec` files out of Git (use the ignored ``out/`` folder). Player names in a
labels file stay local.

Columns (header row required, extra columns ignored):

    check      anchor | clock_event | pitch | hp | stance
    round      round number in the file name, 1-based (blank when the file is a single round)
    video_s    seconds into the footage, decimal (required for anchor rows)
    hud_clock  the HUD countdown as shown, m:ss (required for anchor and clock_event rows)
    phase      prep | action | postplant (the HUD phase the clock belongs to)
    player     the player's name as in the roster (victim for a kill clock_event)
    value      anchor: blank. clock_event: kill | plant.  pitch: level | up | down.
               hp: the integer on the HUD.  stance: standing | crouched | prone
    note       free text, ignored

Three times stay separate (see docs/research/TICK_CLOCK.md): the HUD clock you
read, the video time, and the decoded elapsed seconds since prep began. Anchor
rows tie the first two together; ``elapsed_from_hud`` ties the HUD to elapsed
for a **standard** clock only (45 s prep, 180 s action). A Custom match with the
extended countdown is not supported.

What agreement means, and what it does not:

* clock_event: decoded event ``t`` minus the elapsed the HUD implies. The HUD
  shows whole seconds, so the default tolerance is one second; the signed
  differences are printed so a constant offset can be told from noise.
* hp: the decoded value in force at the label's elapsed time (HP is written when
  it changes), or any value in force within the tolerance window. A sample marked
  ``onlyAt`` is valid only at its exact row; an untimed change follows it, so it
  is not carried into the gap before the next timed sample.
* pitch: the sign convention is not established, so labels are not classified.
  The script reports the median decoded pitch per label group and whether
  ``up > level > down`` (as decoded), reversed, or neither. Observed pitch is
  read from full-rate ``tracks`` rows and from ``rotationOnly`` rows, so a
  stationary hold whose rotation has no position row is still decoded.
* stance: 0 standing, 1 crouched, 2 prone. Only timed transitions are compared;
  a round that exposes raw ticks only has no decoded value here.

Nothing printed here is "verified against footage" unless the labels were made
independently of this decode; the report states how many labels it used.
"""
from __future__ import annotations

import argparse
import csv
import json
import statistics
import sys
from bisect import bisect_right
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

PREP_SECONDS = 45.0
ACTION_SECONDS = 180.0
DEFAULT_TOLERANCE_S = 1.0
PITCH_WINDOW_S = 0.25
STANCE_VALUES = {"standing": 0, "crouched": 1, "prone": 2}
CHECKS = ("anchor", "clock_event", "pitch", "hp", "stance")
PITCH_GROUPS = ("up", "level", "down")


class LabelError(ValueError):
    """A labels row that cannot be used. The message names the row, never a value of a player."""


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
            for key in ("round", "video_s"):
                if raw.get(key):
                    try:
                        row[key] = int(raw[key]) if key == "round" else float(raw[key])
                    except ValueError:
                        raise LabelError(f"row {number}: {key} is not a number") from None
            if raw.get("hud_clock"):
                try:
                    row["remaining_s"] = parse_hud_clock(raw["hud_clock"])
                except ValueError as error:
                    raise LabelError(f"row {number}: hud_clock {error}") from None
            if check in ("anchor", "clock_event") and (row["remaining_s"] is None or row["phase"] not in ("prep", "action")):
                raise LabelError(f"row {number}: {check} rows need hud_clock and phase prep or action")
            if check == "anchor" and row["video_s"] is None:
                raise LabelError(f"row {number}: anchor rows need video_s")
            if check != "anchor" and row["remaining_s"] is None and row["video_s"] is None:
                raise LabelError(f"row {number}: give hud_clock (with phase) or video_s")
            if check in ("pitch", "hp", "stance") and not row["player"]:
                raise LabelError(f"row {number}: {check} rows need a player")
            if check == "hp":
                try:
                    row["hp"] = int(row["value"])
                except ValueError:
                    raise LabelError(f"row {number}: hp value must be an integer") from None
            if check == "pitch" and row["value"] not in PITCH_GROUPS:
                raise LabelError(f"row {number}: pitch value must be up, level or down")
            if check == "stance" and row["value"] not in STANCE_VALUES:
                raise LabelError(f"row {number}: stance value must be standing, crouched or prone")
            if check == "clock_event" and row["value"] not in ("kill", "plant"):
                raise LabelError(f"row {number}: clock_event value must be kill or plant")
            rows.append(row)
    return rows


def align_video(anchors: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Video seconds to elapsed seconds, from at least two anchors, with a held-out error.

    Video runs in real time, so the map is ``elapsed = video - offset`` with the
    offset the median of ``video - elapsed`` over the anchors. Each anchor is
    also predicted from the offset of the others (leave one out). With only two
    anchors the offset is fitted but the held-out error is unmeasured.
    """
    points = []
    for row in anchors:
        elapsed = elapsed_from_hud(row["phase"], row["remaining_s"])
        if elapsed is not None and row.get("video_s") is not None:
            points.append((row["video_s"], elapsed, row["line"]))
    if len(points) < 2:
        return {"status": "unknown", "reason": "needs at least two anchors with a valid HUD reading",
                "anchors": len(points), "offset": None, "residuals": [], "heldOutError": None}
    offsets = [v - e for v, e, _ in points]
    offset = statistics.median(offsets)
    residuals = [round(v - e - offset, 3) for v, e, _ in points]
    held = None
    if len(points) >= 3:
        held = [round(abs(offsets[i] - statistics.median(offsets[:i] + offsets[i + 1:])), 3)
                for i in range(len(points))]
    return {"status": "ok", "reason": None, "anchors": len(points), "offset": round(offset, 3),
            "residuals": residuals, "heldOutError": None if held is None else
            {"max": max(held), "median": round(statistics.median(held), 3), "values": held},
            "note": "two anchors fit the offset but leave the held-out error unmeasured" if held is None else None}


def label_elapsed(row: Mapping[str, Any], alignment: Mapping[str, Any]) -> tuple[float | None, str]:
    """Elapsed seconds for a label and the basis: ``hud`` (preferred), ``video`` or ``none``."""
    if row.get("remaining_s") is not None and row.get("phase") in ("prep", "action"):
        elapsed = elapsed_from_hud(row["phase"], row["remaining_s"])
        if elapsed is not None:
            return elapsed, "hud"
    if row.get("video_s") is not None and alignment.get("offset") is not None:
        return row["video_s"] - alignment["offset"], "video"
    return None, "none"


def _verdict(kind: str, row: Mapping[str, Any], **fields: Any) -> dict[str, Any]:
    return {"check": row["check"], "line": row["line"], "result": kind, **fields}


def check_clock_events(rows: Iterable[Mapping[str, Any]], record: Mapping[str, Any],
                       tolerance: float) -> list[dict[str, Any]]:
    out = []
    events = [e for e in record.get("events", ()) if isinstance(e, Mapping)]
    for row in rows:
        want = elapsed_from_hud(row["phase"], row["remaining_s"])
        kind = "kill" if row["value"] == "kill" else "plant"
        pool = [e for e in events if e.get("type") == kind and
                (kind != "kill" or not row["player"] or e.get("victim") == row["player"])]
        timed = [e for e in pool if isinstance(e.get("t"), (int, float)) and not isinstance(e.get("t"), bool)]
        if want is None or not timed:
            out.append(_verdict("no decoded value", row, labeledElapsed=want,
                                reason="no timed decoded event of that type" if want is not None else "HUD reading outside the phase"))
            continue
        best = min(timed, key=lambda e: abs(e["t"] - want))
        diff = round(best["t"] - want, 3)
        out.append(_verdict("agree" if abs(diff) <= tolerance else "disagree", row, labeledElapsed=round(want, 3),
                            decodedT=best["t"], differenceS=diff, timestampSource=best.get("timestampSource")))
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
            out.append(_verdict("no decoded value", row, reason="no elapsed time for the label" if elapsed is None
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
               window: float = PITCH_WINDOW_S) -> list[float]:
    """Observed pitch degrees within ``window`` of ``t``."""
    return [value for at, value in observations if abs(at - t) <= window]


def check_pitch(rows: Iterable[Mapping[str, Any]], record: Mapping[str, Any], alignment: Mapping[str, Any]) -> dict[str, Any]:
    per_label = []
    groups: dict[str, list[float]] = {name: [] for name in PITCH_GROUPS}
    for row in rows:
        elapsed, basis = label_elapsed(row, alignment)
        observations = pitch_observations(record, row["player"])
        values = pitch_near(observations, elapsed) if elapsed is not None else []
        if not values:
            per_label.append(_verdict("no decoded value", row, labeledElapsed=None if elapsed is None else round(elapsed, 3),
                                      reason="no observed pitch near the label (needs a full-rate payload)"))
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
            out.append(_verdict("no decoded value", row, reason="no elapsed time for the label" if elapsed is None else
                                ("no timed stance (raw ticks only, clock not validated)" if entry else "no decoded stance for that player")))
            continue
        value, reason = stance_at(timed, elapsed)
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
    by_check = {name: [r for r in labels if r["check"] == name] for name in CHECKS}
    alignment = align_video(by_check["anchor"])
    report: dict[str, Any] = {"alignment": alignment, "toleranceS": tolerance,
                              "labelCounts": {name: len(rows) for name, rows in by_check.items()}}
    if by_check["clock_event"]:
        results = check_clock_events(by_check["clock_event"], record, tolerance)
        report["clock_event"] = {"results": results, "summary": summarize(results)}
    if by_check["hp"]:
        results = check_hp(by_check["hp"], record, alignment, tolerance)
        report["hp"] = {"results": results, "summary": summarize(results)}
    if by_check["pitch"]:
        pitch = check_pitch(by_check["pitch"], record, alignment)
        report["pitch"] = {**pitch, "summary": summarize(pitch["labels"])}
    if by_check["stance"]:
        results = check_stance(by_check["stance"], record, alignment)
        report["stance"] = {"results": results, "summary": summarize(results)}
    return report


def load_record(args: argparse.Namespace) -> Mapping[str, Any]:
    """The decoded round record from a payload file or by decoding one .rec at full rate."""
    if args.payload:
        payload = json.loads(Path(args.payload).read_text(encoding="utf-8"))
        rounds = payload.get("rounds") or []
    else:
        import subprocess

        import native_tracks

        rec = Path(args.rec)
        raw = json.loads(subprocess.run([str(args.parser), str(rec)], capture_output=True, check=True).stdout)
        raw.setdefault("matchFeedback", [])
        payload = native_tracks.build_payload(rec.parent, [raw], round_pairs=[(rec, raw)], match_id=rec.parent.name,
                                              rate="full")
        rounds = payload.get("rounds") or []
    if args.round is not None:
        rounds = [r for r in rounds if r.get("number") == args.round]
    if len(rounds) != 1:
        raise SystemExit(f"expected exactly one round, found {len(rounds)}; pass --round N")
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
    except LabelError as error:
        cli.error(str(error))
    if args.round is not None:
        labels = [r for r in labels if r["round"] in (None, args.round)]
    report = compare(labels, load_record(args), tolerance=args.tolerance)
    if args.json:
        print(json.dumps(report, indent=2))
        return 0
    align = report["alignment"]
    print(f"labels: {report['labelCounts']}")
    print(f"video alignment: {align['status']}" + (f" ({align['reason']})" if align["reason"] else
          f", offset {align['offset']} s, residuals {align['residuals']}, held-out {align['heldOutError']}"))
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
