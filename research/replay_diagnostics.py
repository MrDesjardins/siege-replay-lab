"""Run the decode diagnostics over every saved round and print aggregates only.

Checks that the bounded loader returns the same bytes as ``extract.load_stream``,
counts section statuses and objective observations, looks for private values in
the payloads, and shows the documented case rounds. No paths, names or IDs are
printed. See docs/DECODE_DIAGNOSTICS.md.

    python -m research.replay_diagnostics --parser out\\parser\\r6d.exe
"""

import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
import time

import app_paths
import decode_diagnostics
from research.native import extract
from research.replay_cases import locate

CASES = (32498, 17222, 22548, 19090, 40916, 34013, 74450, 68985)


def leaks(body, raw, path):
    text = json.dumps(body).casefold()
    private = [player.get("profileID") for player in raw.get("players") or []]
    private += [raw.get("matchID"), str(path.parent), path.name]
    return sum(bool(value) and str(value).casefold() in text for value in private)


def placement(row, key):
    point = row[key]
    return "none" if point is None else f"{point['phase']} {point['countdownMs']} @ {point['tableS']:.3f}"


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--root", type=Path)
    cli.add_argument("--parser", type=Path, default=app_paths.parser_path())
    cli.add_argument("--timeout", type=float, default=120, help="seconds per parser call")
    args = cli.parse_args()
    root, _ = app_paths.resolve_replay_root(args.root)
    if root is None or not root.is_dir():
        cli.error("No replay folder available. Pass --root or use synthetic tests.")
    paths = sorted(root.rglob("*.rec"))
    found, _ = locate(paths)
    case_of = {rows[0]: size for size, rows in found.items() if size in CASES and len(rows) == 1}

    totals, cases, slowest, largest = Counter(), {}, 0.0, 0
    for path in paths:
        stream, _ = decode_diagnostics.load_bounded(path, time.monotonic() + 600)
        largest = max(largest, len(stream))
        totals["loader equal" if stream == extract.load_stream(path) else "loader DIFFERS"] += 1
        try:
            run = subprocess.run([str(args.parser.resolve()), str(path)], capture_output=True,
                                 timeout=args.timeout)
            raw = json.loads(run.stdout) if run.returncode == 0 else None
        except subprocess.TimeoutExpired:
            raw = None
        if not isinstance(raw, dict):
            totals["parser failed"] += 1
            continue
        started = time.perf_counter()
        body = decode_diagnostics.build(path, raw)
        slowest = max(slowest, time.perf_counter() - started)
        totals["private values in payloads"] += leaks(body, raw, path)
        for section in ("stream", "scoreboard", "clock", "feedComparison"):
            totals[f"{section} {body[section]['status']} {body[section]['reason'] or ''}".strip()] += 1
        totals["parser reported partial"] += body["parser"]["partialReported"]
        objective = body["objective"]
        totals["timer resets"] += len(objective["timerResets"])
        totals["unclassified windows"] += len(objective["unclassifiedWindows"])
        totals["unjoined fourth writes"] += objective["counter"]["unjoinedTotal"]
        totals["unjoined nonzero fourth writes"] += len(objective["counter"]["unjoined"])
        for row in objective["counter"]["changes"]:
            totals[f"fourth change {row['side']} {row['to'] - row['from']:+d}, "
                   f"write {row['write']['reason'] or 'timed'}, "
                   f"then {row['nextResetReason'] or 'reset'}"] += 1
        if any(event["kind"] == "DefuserDisableComplete" for event in objective["feedEvents"]):
            sides = ",".join(sorted(str(row["side"]) for row in objective["counter"]["changes"])) or "none"
            totals[f"feed disable round: fourth changes by {sides}; "
                   f"{len(objective['timerResets'])} timer resets"] += 1
        if path in case_of:
            cases[case_of[path]] = body

    print(f"{len(paths)} files; largest stream {largest} bytes; slowest diagnostics {slowest:.2f} s")
    for key, count in sorted(totals.items()):
        print(f"{count:6}  {key}")
    for size in CASES:
        body = cases.get(size)
        if body is None:
            print(f"case {size}: not run (missing, ambiguous or parser failure)")
            continue
        objective, parser = body["objective"], body["parser"]
        print(f"case {size}: type {body['matchType']}; scoreboard {body['scoreboard']['status']} "
              f"{body['scoreboard']['joinedPlayers']}/{body['scoreboard']['rosterPlayers']}; "
              f"comparison {body['feedComparison']['status']}; clock {body['clock']['status']}; "
              f"winners {parser['winnerFlags']}; partial {parser['partial'] or parser['partialReported']}")
        for row in objective["counter"]["changes"]:
            print(f"    {row['side']} {row['from']}->{row['to']}; before {placement(row, 'previousGroup')}; "
                  f"after {placement(row, 'nextGroup')}; next reset {row['nextResetReason'] or 'found'}")
        for event in objective["feedEvents"]:
            print(f"    feed {event['kind']}: actor reported {event['actorReported']}, "
                  f"side conflict {event['actorSideConflicts']}")


if __name__ == "__main__":
    main()
