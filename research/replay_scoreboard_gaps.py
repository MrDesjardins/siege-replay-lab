"""Run the scoreboard reader over saved rounds and classify disagreements. Aggregate output only."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess
import time

import app_paths
from research.native import extract, scoreboard
from research.replay_scoreboard import compare_adjacent


TIMEOUT = "timeout"
UNREADABLE = "unreadable"


def read(job):
    path, parser = job
    try:
        completed = subprocess.run([parser, path], capture_output=True, timeout=90)
    except subprocess.TimeoutExpired:
        # The exception text holds the command line, so the replay path: report a count only.
        return TIMEOUT
    if completed.returncode:
        return None
    raw = json.loads(completed.stdout)
    try:
        stream = extract.load_stream(path)
    except OSError:
        # The traceback would show the replay path: report a count only.
        return UNREADABLE
    started = time.perf_counter()
    result = scoreboard.read_scoreboard(stream, raw["players"], build=raw["codeVersion"])
    seconds = time.perf_counter() - started
    # Fourth-field bytes before the tail that no prefix baseline block accounts for.
    frames = extract.find_frames(stream)
    stray = (stream.count(bytes.fromhex(scoreboard.TAGS["fourth"] + "04"), 0,
                          extract.frame_end(stream, frames))
             - result["coverage"].get("baselineBlocks", 0))
    feed = scoreboard.feed_differences(result, raw)
    return raw, result, feed, seconds, len(stream), stray


def ok_rows(result):
    return [row for row in result["players"] if row["status"] == "ok"]


def probe_rows(raw, result):
    """Shape reader rows for the probe's wrong-profile control; keys stay in memory."""
    rows = {raw["players"][r["playerIndex"]]["profileID"]:
            tuple({f: r["fields"][f][end] for f in scoreboard.TAGS} for end in ("baseline", "last"))
            for r in ok_rows(result)}
    roles = {p["profileID"]: raw["teams"][p["teamIndex"]]["role"] for p in raw["players"]}
    disable = any(e["type"]["name"] == "DefuserDisableComplete" for e in raw.get("matchFeedback") or [])
    return rows, roles, disable


def direct_last(row, field):
    """Last value from record heads only: what the older probe observed."""
    state = row["fields"][field]
    return next((w["value"] for w in reversed(state["writes"]) if not w["chained"]), state["baseline"])


def kill_credit(raw, result, window=5000):
    """For each feed kill, find which player's kill counter moved beside the victim's death.

    Pairs the victim's next unit death write with the nearest unused unit kill
    write within window bytes. File adjacency is evidence of credit, not proof.
    """
    out, writes = Counter(), {"kills": [], "deaths": []}
    for row in ok_rows(result):
        for field, rows in writes.items():
            previous = row["fields"][field]["baseline"]
            for write in row["fields"][field]["writes"]:
                if write["value"] == previous + 1:
                    rows.append((write["offset"], row["playerIndex"]))
                previous = write["value"]
    kills, deaths = sorted(writes["kills"]), defaultdict(list)
    for offset, index in sorted(writes["deaths"]):
        deaths[index].append(offset)
    players = raw["players"]
    index = {p["username"]: i for i, p in enumerate(players)}
    used = set()
    for event in raw.get("matchFeedback") or []:
        kind = event["type"]["name"]
        if kind not in ("Kill", "Death"):
            continue
        victim = index.get(event["target"] if kind == "Kill" else event["username"])
        if victim is None or not deaths[victim]:
            out["feedKill.noDeathWrite"] += kind == "Kill"
            continue
        at = deaths[victim].pop(0)
        if kind != "Kill":
            continue
        actor = index.get(event["username"])
        near = min((w for w in kills if w not in used), key=lambda w: abs(w[0] - at), default=None)
        if near is not None and abs(near[0] - at) > window:
            near = None
        if near is not None:
            used.add(near)
        team = None if near is None else players[near[1]]["teamIndex"]
        if actor is None:
            out["feedKill.unrosteredActor." + ("noKillWrite" if near is None else
                "creditedOpponentOfVictim" if team != players[victim]["teamIndex"] else "creditedVictimTeam")] += 1
        elif near is None:
            teamkill = players[actor]["teamIndex"] == players[victim]["teamIndex"]
            out["feedKill.noKillWrite." + ("teamKill" if teamkill else "enemy")] += 1
        elif near[1] == actor:
            out["feedKill.creditedFeedActor"] += 1
        else:
            out["feedKill.credited" + ("Teammate" if team == players[actor]["teamIndex"] else "Opponent")] += 1
    return out


def classify_kills(raw, result, feed):
    """Partition each round's feed kill disagreements by what else the round shows."""
    out = Counter()
    rows = [d for d in feed["differences"] if d["field"] == "kills"]
    if not rows:
        return out
    teams = defaultdict(int)
    for row in rows:
        teams[raw["players"][row["playerIndex"]]["teamIndex"]] += row["scoreboard"] - row["feed"]
    if feed["unrosteredFeedKills"]:
        kind = "unrosteredFeedName"
    elif any(row["teamKills"] for row in rows):
        kind = "teamKill"
    elif not any(teams.values()):
        kind = "sameTeamNetZero"
    else:
        kind = "other"
    out["rounds." + kind] += 1
    out["playerRounds." + kind] += len(rows)
    for row in rows:
        # A team kill explains a row only if not counting it gives the scoreboard value.
        if row["teamKills"]:
            out["teamKillRows.equalsFeedLessTeamKills"] += row["scoreboard"] == row["feed"] - row["teamKills"]
            out["teamKillRows"] += 1
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", type=Path, default=app_paths.resolve_replay_root()[0])
    cli.add_argument("--parser", type=Path, default=app_paths.parser_path())
    args = cli.parse_args()
    paths = sorted(args.root.rglob("*.rec")) if args.root.is_dir() else [args.root]
    counts, rounds = Counter(files=len(paths)), {}
    slowest, largest = 0, 0
    with ProcessPoolExecutor(3) as pool:
        for item in pool.map(read, [(p, args.parser.resolve()) for p in paths]):
            if item in (None, TIMEOUT, UNREADABLE):
                counts[{None: "parserFailures", TIMEOUT: "parserTimeouts",
                        UNREADABLE: "unreadableStreams"}[item]] += 1
                continue
            raw, result, feed, seconds, size, stray = item
            slowest, largest = max(slowest, seconds), max(largest, size)
            counts["parsed"] += 1
            counts["build." + result["build"]] += 1
            if result["gatedFields"]:
                # These totals need all five fields; see research.probe_build_readers.
                counts["skipped.gatedFields"] += 1
                continue
            counts["round." + result["status"] + ("" if result["reason"] is None else "." + result["reason"])] += 1
            for row in result["players"]:
                counts["playerRows." + (row["reason"] or "ok")] += 1
            coverage = result["coverage"]
            for key in ("directWrites", "chainedWrites", "uncapturedTagHits", "unjoinedBaselineBlocks"):
                counts[key] += coverage.get(key, 0)
            for field, number in coverage.get("unjoinedWrites", {}).items():
                counts["unjoined." + field] += number
            # Team score uses the score tag too: compare with the parser's team that gained.
            gains = [t["score"] for t in raw["teams"] if t["score"] > t["startingScore"]]
            for write in result["unjoinedWrites"]:
                if write["field"] == "score" and write["value"]:
                    counts["unjoinedNonzeroScore"] += 1
                    counts["unjoinedScoreEqualsGainingTeam"] += gains == [write["value"]]
            for row in ok_rows(result):
                for field, state in row["fields"].items():
                    counts["decreases." + field] += state["decreases"]
                    counts["chained." + field] += state["chainedWrites"]
            counts["comparedPlayers"] += feed["comparedPlayers"]
            for difference in feed["differences"]:
                counts["feedDifference." + difference["field"]] += 1
            counts.update(classify_kills(raw, result, feed))
            counts.update(kill_credit(raw, result))
            counts["strayFourthTagsBeforeTail"] += stray
            key = raw["matchID"], raw["roundNumber"]
            if key in rounds:
                raise ValueError("Duplicate round")
            rounds[key] = raw, result

    control = defaultdict(Counter)
    for (match, number), (raw, result) in sorted(rounds.items()):
        if (match, number + 1) not in rounds:
            continue
        next_raw, next_result = rounds[match, number + 1]
        split = "test" if hashlib.sha256(match.encode()).digest()[0] % 3 == 0 else "development"
        compare_adjacent(probe_rows(raw, result), probe_rows(next_raw, next_result), control[split])
        counts["pairs"] += 1
        linked = scoreboard.adjacent_gaps(result, raw, next_result, next_raw)
        counts["linkedPlayers"] += linked["linkedPlayers"]
        for gap in linked["gaps"]:
            counts["gap." + gap["field"]] += 1
            row = result["players"][gap["playerIndex"]]
            state = row["fields"][gap["field"]]
            counts[f'gapWithoutWrite.{gap["field"]}'] += state["writeCount"] == 0
        following = {r["playerIndex"]: r for r in ok_rows(next_result)}
        profiles = {p["profileID"]: i for i, p in enumerate(next_raw["players"])}
        for row in ok_rows(result):
            other = following.get(profiles.get(raw["players"][row["playerIndex"]]["profileID"]))
            if other is None:
                continue
            for field in scoreboard.TAGS:
                if direct_last(row, field) != other["fields"][field]["baseline"]:
                    counts["headOnlyGap." + field] += 1
                    counts["headOnlyGapClosedByChained." + field] += \
                        row["fields"][field]["last"] == other["fields"][field]["baseline"]

    for key, value in sorted(counts.items()):
        print(key, value)
    for split, values in sorted(control.items()):
        for field in scoreboard.TAGS:
            print(split, field, "correct", f'{values["correct." + field]}/{values["eligible." + field]}',
                  "wrong", f'{values["coincidence." + field]}/{values["wrongPairs." + field]}')
    print("slowestReaderSeconds", round(slowest, 3), "largestStreamBytes", largest)


if __name__ == "__main__":
    main()
