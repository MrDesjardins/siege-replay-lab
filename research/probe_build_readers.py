"""Check the header, candidate clock and candidate scoreboard readers on one game build.

    python -m research.probe_build_readers --parser r6d.exe --build 10079330
    python -m research.probe_build_readers --parser r6d.exe --report-only

One round at a time in one process. The reader gates are opened in memory only, so
the probe shows what a build would give before (or after) it is accepted. Rows go
to ``--out`` (default ``out/build_readers``, ignored by Git). Every run scans the
replay folder again and adds new files to the manifest, skips rounds already
measured and tries failed ones again. Cached parser output and rows are kept per
parser hash, so another parser measures everything again. ``--seconds`` stops
early so a long library can be done in several calls. A measured round is not
measured again after a code change, so use a fresh ``--out`` after editing a
reader or the extractor. The report is aggregate only: no names, IDs, folders or paths.
The cached parser output does hold names, so keep ``--out`` out of Git.
"""

import argparse
from collections import Counter, defaultdict
from datetime import datetime
import hashlib
import json
from pathlib import Path
import re
from statistics import median
import subprocess
import time

import app_paths
from research.native import builds, extract, match_metadata, player_health, scoreboard, tick_clock
from research.replay_scoreboard import compare_adjacent
from research.replay_tick_clock import feed_packets, groups_of, held_anchors, later_groups

SETTLE_S = 600  # a file written this recently may belong to a match still being played
ROUND_FILE = re.compile(r"-R(\d+)\.rec$", re.I)


def digest(*parts):
    return hashlib.sha256("\0".join(map(str, parts)).encode()).hexdigest()[:16]


def open_gates(build):
    """Accept ``build`` for every reader and match type in this process. Nothing is written."""
    builds.READERS = {name: found | {build} for name, found in builds.READERS.items()}
    builds.CLOCK_MATCH_TYPES = {key: found for key, found in builds.CLOCK_MATCH_TYPES.items() if key != build}
    builds.SCOREBOARD_MATCH_TYPES = {key: found for key, found in builds.SCOREBOARD_MATCH_TYPES.items()
                                     if key != build}


def health_for_deaths(stream, frames, raw, differences):
    """For rounds with a death the feed does not list: did each player's HP reach 0?

    HP records are a separate source from both the scoreboard counter and the feed.
    """
    extra = {row["playerIndex"] for row in differences
             if row["field"] == "deaths" and row["scoreboard"] > row["feed"]}
    if not extra:
        return {}
    zero, seen = set(), set()
    for row in player_health.inspect(stream, frames, raw["players"]):
        if row["player"] is not None and row["region"] != "prefix":
            seen.add(row["player"])
            if row["value"] == 0:
                zero.add(row["player"])
    listed = {event.get("target") if event["type"]["name"] == "Kill" else event.get("username")
              for event in raw.get("matchFeedback") or [] if event["type"]["name"] in ("Kill", "Death")}
    out = Counter()
    for index, player in enumerate(raw["players"]):
        name = player["username"]
        kind = "counter only" if index in extra else "feed" if name in listed else "neither"
        out[f"{kind}: " + ("hp reached 0" if name in zero else
                           "hp never 0" if name in seen else "no hp rows")] += 1
    return dict(out)


# ---------------------------------------------------------------- header


def header_checks(path, raw):
    """Field by field against the parser, and the header against itself and the file name."""
    info, table = tick_clock.read_header(path)
    fields = match_metadata.file_info(path)
    out = {"status": info["status"], "reason": info["reason"], "metadataStatus": fields["status"]}
    if table is None:
        return out, info, table
    meta = info["metadata"]
    teams = raw.get("teams") or [{}, {}]
    profile = raw.get("recordingProfileID")

    def parsed(key, inner=None):
        value = raw.get(key)
        return value.get(inner) if inner and isinstance(value, dict) else value

    pairs = {
        "matchId": (meta["matchId"], raw.get("matchID")),
        "build": (info["build"], str(raw.get("codeVersion"))),
        "gameVersion": (meta["gameVersion"], raw.get("gameVersion")),
        "matchType": (meta["matchType"], parsed("matchType", "id")),
        "gameModeId": (meta["gameModeId"], parsed("gamemode", "id")),
        "worldId": (meta["worldId"], parsed("map", "id")),
        "roundNumber": (meta["roundNumberRaw"], raw.get("roundNumber")),
        "roundsPerMatch": (meta["roundsPerMatch"], raw.get("roundsPerMatch")),
        "roundsPerMatchOvertime": (meta["roundsPerMatchOvertime"], raw.get("roundsPerMatchOvertime")),
        "overtimeRoundNumber": (meta["overtimeRoundNumber"], raw.get("overtimeRoundNumber")),
        "playlistCategory": (meta["playlistCategory"], raw.get("playlistCategory")),
        "perspectiveKey": (meta["perspectiveKey"],
                           hashlib.sha256(("perspective:" + str(profile)).encode()).hexdigest()[:16]),
        "additionalTags": (",".join(meta["additionalTags"]), str(raw.get("additionalTags") or "")),
        "gmSettings": ([int(v) for v in meta["gmSettings"]], list(raw.get("gmSettings") or [])),
        "startingScore": ([meta["startingTeamScore0"], meta["startingTeamScore1"]],
                          [t.get("startingScore") for t in teams]),
        "score": ([meta["teamScore0"], meta["teamScore1"]], [t.get("score") for t in teams]),
        "datetime": (meta["datetime"], _wall(raw.get("timestamp"))),
    }
    out["agree"] = {name: ours == theirs for name, (ours, theirs) in pairs.items()}
    out["absent"] = sorted(name for name, (ours, _) in pairs.items() if ours in (None, "", [], [None, None]))
    named = ROUND_FILE.search(path.name)
    out["fileRound"] = None if named is None else meta["roundNumber"] == int(named[1])
    start, end = meta["startTimeMs"], meta["endTimeMs"]
    out["durationExcessS"] = None if None in (start, end) else (end - start) / 1000 - table[-1]
    out["rows"] = len(table)
    out["gmSettings"] = [len(meta["gmSettings"]), len(raw.get("gmSettings") or [])]
    out["conflicts"], out["invalid"] = meta["conflicts"], meta["invalid"]
    out["utcOffsetMinutes"] = fields["utcOffsetMinutes"]
    out["matchType"], out["round"] = meta["matchType"], meta["roundNumber"]
    out["startingScore"], out["teamScore"] = pairs["startingScore"][0], pairs["score"][0]
    folder = match_metadata.folder_datetime(path.parent.name)
    wall = match_metadata._header_datetime(meta["datetime"])
    out["folderGapS"] = None if None in (folder, wall) else (wall - folder).total_seconds()
    return out, info, table


def _wall(timestamp):
    """The parser's timestamp as the header's wall text."""
    try:
        return datetime.fromisoformat(str(timestamp).replace("Z", "+00:00")).strftime(match_metadata.HEADER_TIME)
    except ValueError:
        return None


# ---------------------------------------------------------------- clock


def clock_checks(stream, frames, table, info, raw):
    match_type = info["metadata"].get("matchType")
    clock = tick_clock.build_clock(stream, table, build=info["build"], frames=frames, match_type=match_type)
    out = {"status": clock.status, "reason": clock.reason, "coverage": clock.coverage,
           "segments": [{k: s[k] for k in ("phase", "status", "reason", "startReason", "countdownStartMs",
                                          "originTableS", "groups")} | {"maxResidualMs": s["residualMs"]["max"]}
                        for s in clock.segments]}
    if clock.status != "ok":
        return out, clock
    groups = groups_of(stream, frames)
    anchors = extract.parse_anchors(stream)
    custom = match_type in tick_clock.CUSTOM_MATCH_TYPES
    errors, counts = held_anchors(clock, anchors, groups, custom)
    errors.update(later_groups(clock, groups, anchors, custom))
    feed_errors, feed_counts = feed_packets(clock, stream, frames, groups, anchors, raw)
    errors.update(feed_errors)
    counts.update(feed_counts)
    out["anchors"] = len(anchors)
    out["counts"] = dict(counts)
    out["errors"] = {key: [round(v, 4) for v in values] for key, values in errors.items() if values}
    return out, clock


# ---------------------------------------------------------------- scoreboard


def scoreboard_checks(stream, frames, clock, raw, match_key):
    result = scoreboard.read_scoreboard(stream, raw.get("players") or [], build=str(raw.get("codeVersion")),
                                        frames=frames)
    out = {"status": result["status"], "reason": result["reason"],
           "coverage": result["coverage"], "players": [], "profiles": {}}
    if result["status"] == "rejected":
        return out
    out["feed"] = scoreboard.feed_differences(result, raw)
    out["deathHealth"] = health_for_deaths(stream, frames, raw, out["feed"]["differences"])
    players, teams = raw["players"], raw.get("teams") or []
    stats = {s.get("username"): s for s in raw.get("stats") or []}
    events = [(e.get("type") or {}).get("name") for e in raw.get("matchFeedback") or []]
    planters = [e.get("username") for e in raw.get("matchFeedback") or []
                if (e.get("type") or {}).get("name") == "DefuserPlantComplete"]
    side_of = {p["username"]: p.get("teamIndex") for p in players}
    team_kills = Counter()  # enemy kills per team, for the assist bound
    own_kills = Counter()
    for event in raw.get("matchFeedback") or []:
        if (event.get("type") or {}).get("name") != "Kill":
            continue
        actor, target = event.get("username"), event.get("target")
        if actor in side_of and side_of[actor] != side_of.get(target):
            team_kills[side_of[actor]] += 1
            own_kills[actor] += 1
    feed_count = {"kills": Counter(), "deaths": Counter()}
    for event in raw.get("matchFeedback") or []:
        kind = (event.get("type") or {}).get("name")
        if kind == "Kill":
            feed_count["kills"][event.get("username")] += 1
            feed_count["deaths"][event.get("target")] += 1
        elif kind == "Death":
            feed_count["deaths"][event.get("username")] += 1
    fourth = []
    for row in result["players"]:
        if row["status"] != "ok":
            out["players"].append({"status": row["reason"]})
            continue
        player = players[row["playerIndex"]]
        fields, listed = row["fields"], stats.get(player["username"])
        item = {"status": "ok", "parserStats": listed is not None}
        for key in feed_count:  # counter change and feed count of this player
            item[key] = [fields[key]["delta"], feed_count[key][player["username"]]]
        if listed is not None:
            item["scoreEqualsParser"] = fields["score"]["last"] == listed.get("score")
            item["assistsEqualsParser"] = fields["assists"]["delta"] == listed.get("assists")
            item["killsEqualsParser"] = fields["kills"]["delta"] == listed.get("kills")
            item["deathsEqualsParser"] = fields["deaths"]["delta"] == int(bool(listed.get("died")))
            item["parserScore"], item["parserAssists"] = listed.get("score"), listed.get("assists")
        item["scoreBaseline"], item["scoreLast"] = fields["score"]["baseline"], fields["score"]["last"]
        item["assistDelta"] = fields["assists"]["delta"]
        side = player.get("teamIndex")
        item["assistBounded"] = 0 <= fields["assists"]["delta"] <= team_kills[side] - own_kills[player["username"]]
        out["players"].append(item)
        if fields["fourth"]["delta"]:
            role = teams[side].get("role") if side is not None and side < len(teams) else None
            fourth.append({"role": role, "delta": fields["fourth"]["delta"],
                           "isFeedPlanter": player["username"] in planters})
    gains = [t.get("score") for t in teams if t.get("score", 0) > t.get("startingScore", 0)]
    team_writes = [w["value"] for w in result["unjoinedWrites"] if w["field"] == "score" and w["value"]]
    out["teamGain"] = len(gains) == 1
    out["teamScoreWrites"] = len(team_writes)
    out["teamScoreWritesEqualGain"] = sum(gains == [value] for value in team_writes)
    out["fourth"] = fourth
    out["plantFeed"] = events.count("DefuserPlantComplete")
    out["planterKnown"] = any(planters)
    out["disableFeed"] = events.count("DefuserDisableComplete")
    out["resetSegments"] = 0 if clock is None else sum(
        s["phase"] == "reset" and s["status"] == "ok" for s in clock.segments)
    out["unjoinedFourthNonzero"] = sum(w["field"] == "fourth" and bool(w["value"])
                                       for w in result["unjoinedWrites"])
    # For the next-round check. Keys are hashes; kept under --out only.
    roles = {p["profileID"]: teams[p["teamIndex"]]["role"] for p in players}
    for row in result["players"]:
        if row["status"] == "ok":
            profile = players[row["playerIndex"]]["profileID"]
            out["profiles"][digest(match_key, profile)] = [
                {f: row["fields"][f][end] for f in scoreboard.TAGS} for end in ("baseline", "last")
            ] + [roles[profile]]
    return out


# ---------------------------------------------------------------- run


def parser_key(parser):
    """Part of every cache name, so output of one parser is never read for another."""
    try:
        return hashlib.sha256(Path(parser).read_bytes()).hexdigest()[:12]
    except OSError:
        raise SystemExit("No parser available. Pass --parser.") from None


def rows_path(args, key):
    return args.out / f"rounds-{args.build}-{key}.jsonl"


def scan(root, manifest, now=None):
    """Merge the settled files under ``root`` into the manifest and return all of it."""
    now = time.time() if now is None else now
    known = set(json.loads(manifest.read_text(encoding="utf-8"))) if manifest.exists() else set()
    for path in root.rglob("*.rec"):
        try:
            if now - path.stat().st_mtime > SETTLE_S:
                known.add(str(path))
        except OSError:
            continue  # rotated out while scanning
    manifest.write_text(json.dumps(sorted(known)), encoding="utf-8")
    return [Path(p) for p in sorted(known)]


def read_rows(path):
    """The latest row of each round; a retried round replaces its failed one."""
    if not path.exists():
        return {}
    rows = {}
    with path.open(encoding="utf-8") as lines:
        for line in lines:
            try:
                row = json.loads(line)
            except ValueError:
                continue  # cut off by an interrupted run; that round is measured again
            rows[row["file"]] = row
    return rows


def pending(paths, rows):
    """Files still on disk with no row, or whose parser failed last time."""
    done = {name for name, row in rows.items() if row["parser"] == "ok"}
    return [p for p in paths if p.is_file() and digest(p.parent.name, p.name) not in done]


def measure(path, parser, cache, build):
    name = digest(path.parent.name, path.name)
    stored = cache / f"{name}.json"
    if not stored.exists():
        done = subprocess.run([str(parser), str(path)], capture_output=True, timeout=120)
        if done.returncode:
            return {"file": name, "parser": "failed"}
        partial = stored.with_suffix(".tmp")
        partial.write_bytes(done.stdout)
        partial.replace(stored)
    raw = json.loads(stored.read_bytes())
    row = {"file": name, "parser": "ok", "build": str(raw.get("codeVersion")),
           "match": digest(path.parent.name)}
    if row["build"] != build:
        return row
    row["header"], info, table = header_checks(path, raw)
    if table is None:
        return row
    stream = extract.load_stream(path)
    frames = extract.find_frames(stream)
    row["clock"], clock = clock_checks(stream, frames, table, info, raw)
    row["roundNumber"] = raw.get("roundNumber")
    row["scoreboard"] = scoreboard_checks(stream, frames, clock, raw, row["match"])
    row["streamBytes"] = len(stream)
    return row


def run(args):
    key = parser_key(args.parser)
    cache = args.out / "parser" / key
    cache.mkdir(parents=True, exist_ok=True)
    root, _ = app_paths.resolve_replay_root(args.root)
    if root is None or not root.is_dir():
        raise SystemExit("No replay folder available. Pass --root.")
    paths = scan(root, args.out / "manifest.json")
    measured = rows_path(args, key)
    todo = pending(paths, read_rows(measured))
    if args.sample:
        todo = todo[::max(1, len(todo) // args.sample)][:args.sample]
    started = time.monotonic()
    earlier = measured.read_bytes() if measured.exists() else b""
    cut_off = bool(earlier) and not earlier.endswith(b"\n")
    with measured.open("a", encoding="utf-8") as sink:
        if cut_off:
            sink.write("\n")
        for count, path in enumerate(todo):
            if args.seconds and time.monotonic() - started > args.seconds:
                print(f"stopped after {count} rounds; {len(todo) - count} left")
                return
            try:
                row = measure(path, args.parser.resolve(), cache, args.build)
            except (OSError, ValueError, subprocess.TimeoutExpired, MemoryError) as error:
                # The text of these errors holds the replay path: report the type only.
                print("skipped one round:", type(error).__name__)
                continue
            sink.write(json.dumps(row) + "\n")
            sink.flush()
    print(f"measured {len(todo)} rounds; manifest holds {len(paths)}")


# ---------------------------------------------------------------- report


def stats_ms(values):
    values = sorted(values)
    return (len(values), *(round(1000 * v, 1) for v in
                           (median(values), tick_clock.percentile(values, .95), values[-1])))


def report(args):
    rows = list(read_rows(rows_path(args, parser_key(args.parser))).values())
    count = Counter()
    errors, spans = defaultdict(list), defaultdict(list)
    rounds = {}
    for row in rows:
        count["files", "attempted"] += 1
        count["files", "parser " + row["parser"]] += 1
        if row["parser"] != "ok":
            continue
        count["files", "build " + row["build"]] += 1
        header = row.get("header")
        if header is None:
            continue
        count["header", f'status {header["status"]} {header["reason"] or ""} / metadata {header["metadataStatus"]}'] += 1
        if header["status"] != "ok":
            continue
        kind = header["matchType"]
        count["header", f"matchType {kind}"] += 1
        for name, same in header["agree"].items():
            count["agree", name, "same" if same else "DIFFERS"] += 1
        for name in header["absent"]:
            count["absent", name] += 1
        for name in header["conflicts"] + header["invalid"]:
            count["header", "conflict or invalid " + name] += 1
        count["header", f'file name round matches {header["fileRound"]}'] += 1
        count["header", "header gmsetting tokens"] += header["gmSettings"][0]
        count["header", "parser gmSettings entries"] += header["gmSettings"][1]
        count["header", f'utcOffsetMinutes {header["utcOffsetMinutes"]}'] += 1
        spans["durationExcessS"].append(header["durationExcessS"])
        rounds.setdefault(row["match"], {})[header["round"]] = row

        clock = row["clock"]
        count["clock", f'status {clock["status"]} {clock["reason"] or ""}'] += 1
        origins = {}
        for segment in clock["segments"]:
            count["segment", f'type {kind} {segment["phase"]} {segment["status"]} {segment["reason"] or ""} '
                             f'{segment["startReason"]}'] += 1
            spans["maxResidualMs"].append(segment["maxResidualMs"])
            if segment["status"] == "ok":
                origins.setdefault(segment["phase"], segment["originTableS"])
        if "prep" in origins:
            spans["prepStartTableS"].append(origins["prep"] - extract.PREP_SECONDS)
        if {"prep", "action"} <= origins.keys():
            spans["actionMinusPrepOriginS"].append(origins["action"] - origins["prep"])
        for key, value in clock.get("counts", {}).items():
            count["clockCount", f"type {kind} {key}"] += value
            count["clockCount", f"all {key}"] += value
        for key, values in clock.get("errors", {}).items():
            errors["all " + key] += values
            errors[f"type {kind} " + key] += values

        board = row["scoreboard"]
        count["board", f'status {board["status"]} {board["reason"] or ""}'] += 1
        if board["status"] == "rejected":
            continue
        for key in ("rosterPlayers", "joinedPlayers", "baselineBlocks", "unjoinedBaselineBlocks",
                    "directWrites", "chainedWrites", "uncapturedTagHits"):
            count["board", key] += board["coverage"][key]
        group = "type13" if kind == 13 else "other"
        feed = board["feed"]
        count["board", group + " comparedPlayers"] += feed["comparedPlayers"]
        for difference in feed["differences"]:
            count["board", f'{group} feed differs {difference["field"]}'] += 1
        if group == "other" and feed["differences"]:
            differing = feed["differences"]
            net = sum(r["scoreboard"] - r["feed"] for r in differing if r["field"] == "kills")
            extra = sum(r["field"] == "deaths" for r in differing)
            team = sum(r["teamKills"] for r in differing)
            count["reconcile", "rounds with a difference"] += 1
            count["reconcile", "net kill difference = extra deaths - team kills "
                  + str(net == extra - team + feed["unrosteredFeedKills"])] += 1
            for key, value in board["deathHealth"].items():
                count["deathHealth", key] += value
        count["perType", f"type {kind} rounds"] += 1
        for player in board["players"]:
            for key in ("kills", "deaths"):
                if player["status"] == "ok":
                    counter, listed = player[key]
                    count["perType", f"type {kind} {key} rows"] += 1
                    count["perType", f"type {kind} {key} equal"] += counter == listed
                    if counter or listed:
                        count["perType", f"type {kind} {key} nonzero rows"] += 1
                        count["perType", f"type {kind} {key} nonzero equal"] += counter == listed
        attacker_change = any(c["role"] == "Attack" for c in board["fourth"])
        for key, found in (("plant", board["plantFeed"] > 0), ("reset", board["resetSegments"] > 0),
                           ("disable", board["disableFeed"] > 0)):
            count["perType", f"type {kind} fourth: {key} rounds"] += found
            count["perType", f"type {kind} fourth: {key} rounds with an attacker change"] += (
                found and attacker_change)
        count["perType", f"type {kind} fourth: rounds with an attacker change"] += attacker_change
        for player in board["players"]:
            if player["status"] != "ok":
                count["board", "player " + player["status"]] += 1
                continue
            count["board", "parserStats present" if player["parserStats"] else "parserStats absent"] += 1
            for key in ("score", "assists", "kills", "deaths"):
                name = key + "EqualsParser"
                if name in player:
                    count["stats", f"{group} {key} " + ("same" if player[name] else "DIFFERS")] += 1
            count["stats", "assists within teammates' enemy kills " + str(player["assistBounded"])] += 1
            count["stats", "assist delta > 0"] += player["assistDelta"] > 0
            count["stats", "score changed"] += player["scoreLast"] != player["scoreBaseline"]
            count["stats", "parser score nonzero"] += bool(player.get("parserScore"))
            count["stats", "parser assists nonzero"] += bool(player.get("parserAssists"))
        count["board", "teamScoreWrites"] += board["teamScoreWrites"]
        count["board", "teamScoreWritesEqualGain"] += board["teamScoreWritesEqualGain"]
        count["board", "rounds with one gaining team"] += board["teamGain"]
        count["board", "of those, with a team write equal to the gain"] += bool(board["teamScoreWritesEqualGain"])

        planted, disabled = board["plantFeed"] > 0, board["disableFeed"] > 0
        attack = [c for c in board["fourth"] if c["role"] == "Attack"]
        count["fourth", "rounds"] += 1
        count["fourth", f"plantFeed={planted} attackerChange={bool(attack)}"] += 1
        count["fourth", f"reset={board['resetSegments'] > 0} attackerChange={bool(attack)}"] += 1
        count["fourth", f"plantFeed={planted} reset={board['resetSegments'] > 0}"] += 1
        count["fourth", f"disableFeed={disabled} attackerChange={bool(attack)}"] += disabled
        count["fourth", "changes by defenders"] += sum(c["role"] == "Defense" for c in board["fourth"])
        count["fourth", "attacker rows"] += len(attack)
        count["fourth", "attacker rows not +1"] += sum(c["delta"] != 1 for c in attack)
        if planted and board["planterKnown"]:
            for change in attack:
                count["fourth", f'changer is feed planter {change["isFeedPlanter"]}'] += 1
        count["fourth", "unjoined nonzero"] += board["unjoinedFourthNonzero"]

    controls = Counter()
    for found in rounds.values():
        for number, row in found.items():
            following = found.get(number + 1)
            if following is None:
                continue
            here, there = row["header"], following["header"]
            count["pairs", "next starting score equals this score " +
                  str(there["startingScore"] == here["teamScore"] or there["startingScore"] == here["teamScore"][::-1])] += 1
            first, second = row["scoreboard"]["profiles"], following["scoreboard"]["profiles"]
            compare_adjacent(({k: (v[0], v[1]) for k, v in first.items()},
                              {k: v[2] for k, v in first.items()},
                              row["scoreboard"].get("disableFeed", 0) > 0),
                             ({k: (v[0], v[1]) for k, v in second.items()},), controls)
    for found in rounds.values():
        first = found[min(found)]["header"]
        spans["firstRoundFolderGapS"].append(first["folderGapS"])

    for key, value in sorted(count.items(), key=str):
        print(*key, value)
    for name, values in sorted(spans.items()):
        values = sorted(v for v in values if v is not None)
        if values:
            print("span", name, "n", len(values), "min", round(values[0], 3), "median",
                  round(median(values), 3), "max", round(values[-1], 3))
    for field in scoreboard.TAGS:
        print("continuity", field, "equals next baseline", f'{controls["carry." + field]}/{controls["links"]}',
              "changed rows", f'{controls["carryChange." + field]}/{controls["testChange." + field]}',
              "correct", f'{controls["correct." + field]}/{controls["eligible." + field]}',
              "wrong profile", f'{controls["coincidence." + field]}/{controls["wrongPairs." + field]}')
    for key, values in sorted(errors.items()):
        print("ms", key, "n/median/p95/max", *stats_ms(values))
    if rows:
        print("largestStreamBytes", max(row.get("streamBytes", 0) for row in rows))


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("--root", type=Path)
    cli.add_argument("--parser", type=Path, default=app_paths.parser_path())
    cli.add_argument("--build", default="10079330")
    cli.add_argument("--out", type=Path, default=Path("out") / "build_readers")
    cli.add_argument("--sample", type=int, help="measure only this many rounds, spread over the library")
    cli.add_argument("--seconds", type=float, help="stop after this long; rerun to continue")
    cli.add_argument("--report-only", action="store_true")
    args = cli.parse_args()
    open_gates(args.build)
    if not args.report_only:
        run(args)
    report(args)


if __name__ == "__main__":
    main()
