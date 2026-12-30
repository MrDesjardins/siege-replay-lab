"""Compare research/native/tick_clock.py with the current clock on saved rounds.

    python -m research.replay_tick_clock [--root DIR] [--parser EXE] [--out FILE]
    python -m research.replay_tick_clock --case 36067

Read only. The JSON lines hold no paths, names or IDs; keep them under out/.
Residuals are against values the replay itself recorded, not against video.

Held-out rows are sparse clock packets with zero-based index % 5 == 2. Every
such packet starts just after a timer group, inside a group that declares the
packet's own tick, so no held packet is inside a timer group and the enclosing
group cannot be scored against it.
"""

import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
import json
from pathlib import Path
from statistics import median
import subprocess

import app_paths
from research.native import extract, player_health as hp, tick_clock
from research.replay_cases import CASES, locate


ADJACENT_GAP = 43  # bytes from a timer group's end to the next clock packet, as observed
LABEL_END = {"prep": extract.PREP_SECONDS, "action": extract.ROUND_SECONDS}


def table_at(table, tick):
    """Header seconds at a fractional tick, or None outside the table."""
    if tick is None or not 0 <= tick <= len(table) - 1:
        return None
    low = int(tick)
    high = min(low + 1, len(table) - 1)
    return table[low] + (tick - low) * (table[high] - table[low])


def groups_of(stream, frames):
    end = extract.frame_end(stream, frames)
    pairs = hp.countdown_pairs(stream, end)
    return hp.timer_groups(stream, end, {ref for _, ref, _ in pairs}, {tick for _, tick, _ in frames})


def segment_of(clock, tick):
    return next((s for s in clock.segments
                 if s["status"] == "ok" and s["firstTick"] <= tick <= s["lastTick"]), None)


def held_anchors(clock, anchors, groups, custom):
    """Residuals per phase for offset interpolation and the adjacent timer group."""
    errors, counts = defaultdict(list), Counter()
    table, starts = clock.table, [g[0] for g in groups]

    def adjacent(offset):
        position = bisect_right(starts, offset) - 1
        if position < 0 or offset - groups[position][1] != ADJACENT_GAP:
            return None
        return table[groups[position][3]]

    retained = [a for j, a in enumerate(anchors) if j % 5 != 2]
    fit = extract.clock_fit(retained)
    # clock_fit returns a placeholder rate when it cannot fit; do not score it.
    fitted = bool(fit["phase"]) and len(retained) >= 6 and not custom
    rows = []
    for index, (offset, tick, seconds) in enumerate(anchors):
        segment = segment_of(clock, tick)
        phase = segment["phase"] if segment else "unassigned"
        rows.append((index % 5 == 2, offset, tick, seconds, phase, segment))
    offsets = defaultdict(list)  # phase -> label minus table seconds, retained rows only
    for held, offset, tick, seconds, phase, _ in rows:
        found = adjacent(offset)
        if not held and found is not None and phase in LABEL_END:
            offsets[phase].append(LABEL_END[phase] - seconds - found)

    for held, offset, tick, seconds, phase, segment in rows:
        if not held:
            continue
        counts[phase + ".held"] += 1
        position = bisect_right(starts, offset) - 1
        counts[phase + ".strictlyInsideTimerGroup"] += position >= 0 and offset < groups[position][1]
        if tick >= len(table):
            continue
        truth = table[tick]
        dense = adjacent(offset)
        estimate = table_at(table, extract.tick_at_offset(retained, offset))
        for name, value in (("interp", estimate), ("dense", dense)):
            if value is None:
                counts[f"{phase}.packet.{name}.missing"] += 1
            else:
                errors[f"{phase}.packet.{name}"].append(abs(value - truth))
        if estimate is not None and dense is not None:
            errors[phase + ".packet.both.interp"].append(abs(estimate - truth))
            errors[phase + ".packet.both.dense"].append(abs(dense - truth))

        if phase not in LABEL_END:
            continue
        label = LABEL_END[phase] - seconds
        if segment:
            elapsed = LABEL_END[phase] - (segment["originTableS"] - truth)
            errors[phase + ".labelMinusDenseMs"].append(label - elapsed)
        tick_guess = extract.tick_at_offset(retained, offset)
        current = fit["a"] * tick_guess + fit["b"] if fitted and tick_guess is not None else None
        table_offset = median(offsets[phase]) if len(offsets[phase]) >= 3 else None
        mapped = None if dense is None or table_offset is None else dense + table_offset
        if current is not None and mapped is not None:
            errors[phase + ".label.both.current"].append(abs(current - label))
            errors[phase + ".label.both.dense"].append(abs(mapped - label))
        counts[phase + ".label.current.missing"] += current is None
        counts[phase + ".label.dense.missing"] += mapped is None
    return errors, counts


def later_groups(clock, groups, anchors, custom):
    """Calibrate on the first third of each segment, test the later milliseconds."""
    errors = defaultdict(list)
    fit = extract.clock_fit(anchors)
    millis = {g[3]: g[5] for g in groups}
    for segment in clock.segments:
        if segment["status"] != "ok":
            continue
        ticks = segment["ticks"]
        split = len(ticks) // 3
        origin = median(clock.table[t] + millis[t] / 1000 for t in ticks[:split])
        for tick in ticks[split:]:
            remaining = millis[tick] / 1000
            errors[segment["phase"] + ".ms.table"].append(abs(origin - clock.table[tick] - remaining))
            if fit["phase"] and not custom and segment["phase"] in LABEL_END:
                predicted = fit["a"] * tick + fit["b"]
                errors[segment["phase"] + ".ms.currentFit"].append(
                    abs(predicted - (LABEL_END[segment["phase"]] - remaining)))
    return errors


def feed_packets(clock, stream, frames, groups, anchors, raw):
    """Kill packets: the containing timer group against offset interpolation."""
    errors, counts = defaultdict(list), Counter()
    packets = extract.parse_feed(stream, frames, [p["username"] for p in raw.get("players") or []])
    for _, event, kind, _, _, offset, _ in extract.death_feed(raw.get("matchFeedback") or [], packets):
        if kind != "kill":
            continue
        counts["all.kills"] += 1
        if offset is None:
            counts["all.noPacket"] += 1
            continue
        found = clock.at_offset(offset, len(extract.FEED_MAGIC))
        phase = found["phase"] or "unassigned"
        counts[phase + ".matched"] += 1
        bracketed = extract.packet_bracketed(offset, anchors)
        counts[phase + ".anchorBracketed"] += bracketed
        inside = found["basis"] == "containing_group" and found["tableS"] is not None
        counts[phase + ".insideTimerGroup"] += inside
        if not inside:
            continue
        counts[phase + ".feedSecondEqual"] += event.get("timeInSeconds") == (found["countdownMs"] or 0) // 1000
        estimate = table_at(clock.table, extract.tick_at_offset(anchors, offset)) if bracketed else None
        if estimate is not None:
            errors[phase + ".feed.interpMinusGroup"].append(abs(estimate - found["tableS"]))
    return errors, counts


def compare(path, parser):
    info, table = tick_clock.read_header(path)
    row = {"build": info["build"], "rows": info["rows"], "mode": info["metadata"].get("matchType"),
           "status": info["status"], "reason": info["reason"]}
    if table is None:
        return row
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    clock = tick_clock.build_clock(stream, table, build=info["build"], frames=frames, match_type=row["mode"])
    anchors = extract.parse_anchors(stream)
    row.update(status=clock.status, reason=clock.reason, anchors=len(anchors),
               segments=clock.to_json()["segments"], coverage=clock.coverage,
               fieldConflicts=info["metadata"]["conflicts"], fieldInvalid=info["metadata"]["invalid"],
               gmSettings=len(info["metadata"]["gmSettings"] or []))
    if clock.status != "ok":
        return row
    custom = row["mode"] in tick_clock.CUSTOM_MATCH_TYPES
    groups = groups_of(stream, frames)
    errors, counts = held_anchors(clock, anchors, groups, custom)
    errors.update(later_groups(clock, groups, anchors, custom))
    row["feed"] = "not_run"
    if parser:
        result = subprocess.run([parser, path], capture_output=True, timeout=90)
        row["feed"] = "parser_failed"
        if result.returncode == 0:
            feed_errors, feed_counts = feed_packets(clock, stream, frames, groups, anchors,
                                                    json.loads(result.stdout))
            errors.update(feed_errors)
            counts.update(feed_counts)
            row["feed"] = "ok"
    row.update(errors={key: [round(v, 6) for v in values] for key, values in errors.items() if values},
               counts=counts)
    return row


def summarise(rows):
    """Median, p95 and maximum in milliseconds, by match type and phase."""
    print("files", len(rows), "builds", dict(Counter(r["build"] for r in rows)))
    print("status", dict(Counter((r["status"], r["reason"]) for r in rows)))
    print("feed", dict(Counter(r.get("feed") for r in rows)))
    print("modes", dict(Counter(r["mode"] for r in rows)))
    segments = Counter((r["mode"], s["phase"], s["status"], s["reason"])
                       for r in rows for s in r.get("segments", []))
    for key, value in sorted(segments.items(), key=str):
        print("segment", key, value)
    errors, counts, files = defaultdict(list), Counter(), Counter()
    for row in rows:
        for mode in ("all", row["mode"]):
            for key, values in row.get("errors", {}).items():
                errors[mode, key] += values
                files[mode, key] += 1
            for key, value in row.get("counts", {}).items():
                counts[mode, key] += value
    for (mode, key), value in sorted(counts.items(), key=str):
        print("count", mode, key, value)
    for (mode, key), values in sorted(errors.items(), key=str):
        values.sort()
        print("ms", mode, key, "n", len(values), "files", files[mode, key],
              *(round(1000 * v, 2) for v in (median(values), tick_clock.percentile(values, .95), values[-1])))


def show_case(root, size):
    matches, _ = locate(sorted(root.rglob("*.rec")))
    if len(matches[size]) != 1:
        print(size, "missing" if not matches[size] else "ambiguous")
        return
    row = compare(matches[size][0], None)
    anchors = row.get("anchors")
    print(size, CASES[size][2], "mode", row["mode"], row["status"], row["reason"], "anchors", anchors,
          "coverage", row.get("coverage"))
    for segment in row.get("segments", []):
        print("  ", segment["phase"], segment["status"], segment["reason"], segment["startReason"],
              "groups", segment["groups"], "table", round(segment["firstTableS"], 2),
              round(segment["lastTableS"], 2), "countdownMs", segment["countdownStartMs"],
              segment["countdownEndMs"], "origin", round(segment["originTableS"], 3),
              "residualMs", {k: round(v, 1) for k, v in segment["residualMs"].items()})
    for key, values in sorted(row.get("errors", {}).items()):
        values.sort()
        print("     ms", key, "n", len(values), round(1000 * median(values), 1), round(1000 * values[-1], 1))


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--root", type=Path)
    cli.add_argument("--parser", type=Path, default=app_paths.parser_path(), help="for feed packets")
    cli.add_argument("--out", type=Path, default=Path("out/tick_clock/compare.jsonl"))
    cli.add_argument("--case", type=int, choices=CASES, action="append", help="table length")
    args = cli.parse_args()
    root, _ = app_paths.resolve_replay_root(args.root)
    if root is None or not root.is_dir():
        cli.error("No replay folder available. Pass --root or use synthetic tests.")
    if args.case:
        for size in args.case:
            show_case(root, size)
        return
    parser = args.parser.resolve() if args.parser and args.parser.is_file() else None
    args.out.parent.mkdir(parents=True, exist_ok=True)
    rows = []
    with args.out.open("w", encoding="utf-8") as out:
        for path in sorted(root.rglob("*.rec")):
            try:
                row = compare(path, parser)
            except (OSError, ValueError, KeyError, IndexError, subprocess.SubprocessError) as error:
                row = {"build": None, "mode": None, "status": "unknown", "reason": type(error).__name__}
            rows.append(row)
            out.write(json.dumps(row, separators=(",", ":")) + "\n")
    summarise(rows)


if __name__ == "__main__":
    main()
