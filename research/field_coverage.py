"""Measure decoded field coverage of a replay library, split by game build.

Uses the current extractor and ``ReplayLibrary.parse_match`` with a fresh
temporary cache for every match. The build comes from the parser's
``codeVersion``; missing or malformed values are grouped as ``unknown``. The
script reads saved files only and prints aggregate counts, no player names.
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import tempfile

import app_paths
import decode_diagnostics
import native_tracks
from research.native import extract, match_metadata
from research.recording_coverage import build_label
from server import ReplayLibrary

LIMITS = (
    "These are field-presence counts from decoded saved replays, not accuracy checks and not "
    "percentages of match time. A field can be present and still be a candidate or estimate, "
    "and sampling, rounding, deduplication and build gates limit what each count means. "
    "Header details and decode diagnostics are counted with their current build support; "
    "unsupported rounds report their reason. No result is verified against independent footage."
)

METRIC_KEYS = (
    "rounds",
    "rosterExpected", "rosterListed", "rosterTracked",
    "validationPassed", "validationFailed",
    "trackRows", "xyzObserved", "xyzInterpolated", "xyzStill", "xyzHeld", "xyzOther",
    "yawRows", "yawRecorded", "yawSteady", "yawHeld", "pitchRows",
    "rotationRounds", "rotationRows", "rotationYawRows", "rotationPitchRows",
    "killEvents", "killPacket", "killBracketed", "plantEvents", "otherEvents",
    "healthRounds", "healthPlayers", "healthTrackedPlayers", "healthSamples",
    "ammoRounds", "ammoWeapons", "ammoOwned", "ammoSamples", "ammoShots",
    "ammoReloads", "ammoTransfers", "ammoKillSummaries", "ammoKillKnown",
    "ammoKillerKnown", "ammoVictimKnown",
    "shotRounds", "shotPositions", "shotHeading", "shotPitch",
    "stanceRounds", "stancePlayers", "stanceRawTransitions",
    "stanceTimedPlayers", "stanceTimedTransitions",
    "gadgetRounds", "gadgetTracks", "gadgetTrackPoints", "gadgetObservedPoints",
    "gadgetCandidateRounds", "gadgetCandidates",
    "breachDecodedRounds", "breachObjectRounds", "breachObjects",
    "proneRounds", "pronePlayers", "proneIntervals",
    "plantedDefuserRounds", "plantRounds",
    "pitchSupportedRounds",
    "headerOk",
    "diagnosticsStreamOk", "diagnosticsScoreboardOk", "diagnosticsClockOk",
)


def _bucket():
    return {
        "matches": set(),
        **{key: 0 for key in METRIC_KEYS},
        "headerStatus": Counter(),
        "diagnosticStream": Counter(),
        "diagnosticScoreboard": Counter(),
        "diagnosticClock": Counter(),
        "unsupportedFields": Counter(),
        "validationFailedChecks": Counter(),
    }


def _add_round(bucket, round_record, raw, item):
    bucket["rounds"] += 1
    players = round_record.get("players") or []
    validation = round_record.get("validation") or {}
    bucket["rosterListed"] += len(players)
    expected = validation.get("rosterExpected")
    bucket["rosterExpected"] += expected if isinstance(expected, int) else 0
    tracks = round_record.get("tracks") or {}
    bucket["rosterTracked"] += sum(bool(tracks.get(player.get("name"))) for player in players)
    verdict = native_tracks.validate_round(round_record)
    passed = verdict["pass"]
    bucket["validationFailedChecks"].update(c["name"] for c in verdict["checks"] if not c["pass"])
    bucket["validationPassed" if passed else "validationFailed"] += 1

    for track in tracks.values():
        for row in track or ():
            tag = row[6] if len(row) > 6 else None
            bucket["trackRows"] += 1
            if tag is True:
                bucket["xyzObserved"] += 1
            elif tag is False:
                bucket["xyzInterpolated"] += 1
            elif tag == extract.STILL:
                bucket["xyzStill"] += 1
            elif tag == extract.HELD:
                bucket["xyzHeld"] += 1
            else:
                bucket["xyzOther"] += 1
            if row[4] is not None:
                bucket["yawRows"] += 1
                yaw_type = row[5] if len(row) > 5 else None
                if yaw_type == extract.STEADY:
                    bucket["yawSteady"] += 1
                elif yaw_type == extract.HELD:
                    bucket["yawHeld"] += 1
                else:
                    bucket["yawRecorded"] += 1
            if len(row) > 7 and row[7] is not None:
                bucket["pitchRows"] += 1

    rotation = round_record.get("rotationOnly") or {}
    columns = tuple(rotation.get("columns") or extract.ROTATION_ONLY_COLUMNS)
    yaw_col = columns.index("yaw") if "yaw" in columns else None
    pitch_col = columns.index("pitch") if "pitch" in columns else None
    rotation_rows = 0
    for entry in (rotation.get("players") or {}).values():
        for row in entry.get("rows") or ():
            rotation_rows += 1
            if yaw_col is not None and yaw_col < len(row) and row[yaw_col] is not None:
                bucket["rotationYawRows"] += 1
            if pitch_col is not None and pitch_col < len(row) and row[pitch_col] is not None:
                bucket["rotationPitchRows"] += 1
    if rotation_rows:
        bucket["rotationRounds"] += 1
        bucket["rotationRows"] += rotation_rows

    bucket["plantRounds"] += any(e.get("type") == "plant" for e in round_record.get("events") or ())
    for event in round_record.get("events") or ():
        kind = event.get("type")
        if kind in ("kill", "death"):
            bucket["killEvents"] += 1
            if event.get("timestampSource") == "packet":
                bucket["killPacket"] += 1
            if event.get("packetBracketed") is True:
                bucket["killBracketed"] += 1
        elif kind == "plant":
            bucket["plantEvents"] += 1
        else:
            bucket["otherEvents"] += 1

    health = round_record.get("health") or {}
    if health:
        bucket["healthRounds"] += 1
        bucket["healthPlayers"] += len(health)
        bucket["healthTrackedPlayers"] += sum(bool(tracks.get(name)) for name in health)
        bucket["healthSamples"] += sum(len(entry.get("samples") or ()) for entry in health.values())

    ammo = round_record.get("ammo") or {}
    weapons = ammo.get("weapons") or []
    if weapons:
        bucket["ammoRounds"] += 1
        bucket["ammoWeapons"] += len(weapons)
        bucket["ammoOwned"] += sum(weapon.get("owner") is not None for weapon in weapons)
        bucket["ammoSamples"] += sum(len(weapon.get("samples") or ()) for weapon in weapons)
        bucket["ammoShots"] += sum(weapon.get("shotCount") or 0 for weapon in weapons)
        bucket["ammoReloads"] += sum(weapon.get("reloadCount") or 0 for weapon in weapons)
        bucket["ammoTransfers"] += sum(weapon.get("transferCount") or 0 for weapon in weapons)
    kills = ammo.get("kills") or []
    bucket["ammoKillSummaries"] += len(kills)
    bucket["ammoKillKnown"] += sum(bool(kill.get("known")) for kill in kills)
    bucket["ammoKillerKnown"] += sum(bool(kill.get("killerKnown")) for kill in kills)
    bucket["ammoVictimKnown"] += sum(bool(kill.get("victimKnown")) for kill in kills)

    shots = round_record.get("shotPositions") or []
    if shots:
        bucket["shotRounds"] += 1
        bucket["shotPositions"] += len(shots)
        bucket["shotHeading"] += sum(shot.get("heading") is not None for shot in shots)
        bucket["shotPitch"] += sum(shot.get("pitch") is not None for shot in shots)

    stance = round_record.get("stance") or {}
    if stance:
        bucket["stanceRounds"] += 1
        for entry in stance.values():
            bucket["stancePlayers"] += 1
            bucket["stanceRawTransitions"] += len(entry.get("raw") or ())
            timed = entry.get("timed")
            if timed is not None:
                bucket["stanceTimedPlayers"] += 1
                bucket["stanceTimedTransitions"] += len(timed)

    gadgets = round_record.get("gadgets") or []
    if gadgets:
        bucket["gadgetRounds"] += 1
        bucket["gadgetTracks"] += len(gadgets)
        bucket["gadgetTrackPoints"] += sum(len(gadget.get("track") or ()) for gadget in gadgets)
        bucket["gadgetObservedPoints"] += sum(len(gadget.get("observedTrack") or ()) for gadget in gadgets)

    candidates = round_record.get("gadgetCandidates") or []
    if candidates:
        bucket["gadgetCandidateRounds"] += 1
        bucket["gadgetCandidates"] += len(candidates)

    breach = round_record.get("breachObjects")
    if isinstance(breach, dict):
        bucket["breachDecodedRounds"] += 1
        objects = breach.get("objects") or []
        if objects:
            bucket["breachObjectRounds"] += 1
            bucket["breachObjects"] += len(objects)

    prone = round_record.get("possibleProne") or {}
    if prone:
        bucket["proneRounds"] += 1
        bucket["pronePlayers"] += len(prone)
        bucket["proneIntervals"] += sum(len(spans) for spans in prone.values())
    if round_record.get("plantedDefuser"):
        bucket["plantedDefuserRounds"] += 1
    if round_record.get("pitchSupported") is True:
        bucket["pitchSupportedRounds"] += 1
    for field in round_record.get("unsupportedFields") or ():
        bucket["unsupportedFields"][field] += 1

    info = match_metadata.file_info(item.path)
    bucket["headerStatus"][info["status"] if info["status"] == "ok" else (info["reason"] or "unknown")] += 1
    if info["status"] == "ok":
        bucket["headerOk"] += 1

    diagnostics = decode_diagnostics.build(item.path, raw)
    for key, metric in (("stream", "diagnosticsStreamOk"),
                        ("scoreboard", "diagnosticsScoreboardOk"),
                        ("clock", "diagnosticsClockOk")):
        status = diagnostics.get(key) or {}
        label = status.get("status") or "missing"
        if label != "ok" and status.get("reason"):
            label += ":" + str(status["reason"])
        bucket["diagnostic" + key.title()][label] += 1
        # A scoreboard with its counters gated was not read.
        if status.get("status") == "ok" and "kills" not in status.get("gatedFields", ()):
            bucket[metric] += 1


def _merge(total, part):
    for key, value in part.items():
        if key == "matches":
            total[key] |= value
        elif isinstance(value, Counter):
            total[key].update(value)
        else:
            total[key] += value


def _finish(bucket):
    result = {key: bucket[key] for key in ("matches", *METRIC_KEYS)}
    result["matches"] = len(result["matches"])
    for key in ("headerStatus", "diagnosticStream", "diagnosticScoreboard",
                "diagnosticClock", "unsupportedFields", "validationFailedChecks"):
        result[key] = dict(sorted(bucket[key].items()))
    return result


def audit(root, parser=None):
    root = Path(root)
    if not root.is_dir():
        raise ValueError("Replay root must be a directory")
    parser_path = Path(parser).resolve() if parser else app_paths.parser_path().resolve()
    if not parser_path.is_file():
        raise ValueError("r6d parser not found; pass --parser")
    buckets = {}
    errors = []
    with tempfile.TemporaryDirectory() as cache:
        library = ReplayLibrary(root, parser=parser_path, cache_dir=Path(cache) / "library")
        for match in library.matches():
            try:
                selected, raws = library.parse_match(match)
                with tempfile.TemporaryDirectory() as payload_cache:
                    payload = native_tracks.build_payload(
                        match.directory, list(raws),
                        round_pairs=[(item.path, raw) for item, raw in zip(selected, raws, strict=True)],
                        rate="full", cache_dir=payload_cache,
                    )
                # Count the match into a staging area so a late failure adds nothing.
                staged = {}
                for item, raw, round_record in zip(selected, raws, payload["rounds"], strict=True):
                    bucket = staged.setdefault(build_label(raw.get("codeVersion")), _bucket())
                    bucket["matches"].add(match.id)
                    _add_round(bucket, round_record, raw, item)
            except Exception as exc:  # noqa: BLE001 - report skipped matches, keep other evidence
                # Type only: messages can carry paths, file names and player names.
                errors.append(type(exc).__name__)
            else:
                for build, part in staged.items():
                    _merge(buckets.setdefault(build, _bucket()), part)
    if not buckets:
        raise ValueError("No replay matches decoded")
    return {
        "builds": {build: _finish(bucket) for build, bucket in sorted(buckets.items(),
                                                                     key=lambda item: (item[0] == "unknown", item[0]))},
        "skippedMatches": dict(Counter(errors)),
        "limitations": LIMITS,
    }


def _percent(value, total):
    return f"{100.0 * value / total:.2f}%" if total else "n/a"


def _line(label, value, total=None):
    if total is None:
        return f"  {label}: {value:,}"
    return f"  {label}: {value:,} / {total:,} ({_percent(value, total)})"


def report(result):
    for build, data in result["builds"].items():
        print(f"Build {build}: {data['matches']:,} matches, {data['rounds']:,} rounds")
        print(_line("Roster slots listed / expected", data["rosterListed"], data["rosterExpected"]))
        print(_line("Roster slots with a track / listed", data["rosterTracked"], data["rosterListed"]))
        print(_line("Validation passes", data["validationPassed"], data["rounds"]))
        print(f"  Failed checks (a round can fail several): {data['validationFailedChecks']}")
        rows = data["trackRows"]
        print(_line("Full-rate track rows", rows))
        print(_line("  XYZ observed", data["xyzObserved"], rows))
        print(_line("  XYZ interpolated", data["xyzInterpolated"], rows))
        print(_line("  XYZ filled standing still", data["xyzStill"], rows))
        print(_line("  XYZ held", data["xyzHeld"], rows))
        print(_line("Yaw present", data["yawRows"], rows))
        print(_line("  Yaw from a record", data["yawRecorded"], data["yawRows"]))
        print(_line("  Yaw steady fill", data["yawSteady"], data["yawRows"]))
        print(_line("Pitch present", data["pitchRows"], rows))
        print(_line("Rotation-only rounds", data["rotationRounds"], data["rounds"]))
        print(_line("  Rotation-only rows", data["rotationRows"]))
        print(_line("Kill/death events", data["killEvents"]))
        print(_line("  packet timestamp", data["killPacket"], data["killEvents"]))
        print(_line("  packet-bracketed", data["killBracketed"], data["killEvents"]))
        print(_line("Health rounds", data["healthRounds"], data["rounds"]))
        print(_line("  tracked players with HP", data["healthTrackedPlayers"], data["rosterTracked"]))
        print(_line("  listed players with HP", data["healthPlayers"], data["rosterListed"]))
        print(_line("  HP samples", data["healthSamples"]))
        print(_line("Ammo rounds", data["ammoRounds"], data["rounds"]))
        print(_line("  weapons / owned", data["ammoOwned"], data["ammoWeapons"]))
        print(_line("  counter samples", data["ammoSamples"]))
        print(_line("  counter drops (shots)", data["ammoShots"]))
        print(f"  reload-or-pickup candidates / transfers: {data['ammoReloads']:,} / {data['ammoTransfers']:,}")
        print(_line("  feed rows with killer ammo", data["ammoKillerKnown"], data["killEvents"]))
        print(_line("Shot-position rows", data["shotPositions"]))
        print(_line("  with heading", data["shotHeading"], data["shotPositions"]))
        print(_line("  with pitch", data["shotPitch"], data["shotPositions"]))
        print(_line("Stance rounds", data["stanceRounds"], data["rounds"]))
        print(f"  stance players / transitions: {data['stancePlayers']:,} / {data['stanceRawTransitions']:,}")
        print(_line("Gadget track rounds", data["gadgetRounds"], data["rounds"]))
        print(_line("  moving tracks", data["gadgetTracks"]))
        print(_line("Gadget candidate rounds", data["gadgetCandidateRounds"], data["rounds"]))
        print(_line("  candidate points", data["gadgetCandidates"]))
        print(_line("Breach-object decoded rounds", data["breachDecodedRounds"], data["rounds"]))
        print(_line("  rounds with objects", data["breachObjectRounds"], data["rounds"]))
        print(_line("  objects", data["breachObjects"]))
        print(_line("Possible-prone rounds", data["proneRounds"], data["rounds"]))
        print(f"  players / intervals: {data['pronePlayers']:,} / {data['proneIntervals']:,}")
        print(_line("Planted-defuser estimate, of plant rounds", data["plantedDefuserRounds"], data["plantRounds"]))
        print(_line("Header metadata ok", data["headerOk"], data["rounds"]))
        print(f"  Header statuses: {data['headerStatus']}")
        print(_line("Diagnostics stream ok", data["diagnosticsStreamOk"], data["rounds"]))
        print(f"  Stream statuses: {data['diagnosticStream']}")
        print(f"  Scoreboard statuses: {data['diagnosticScoreboard']}")
        print(f"  Clock statuses: {data['diagnosticClock']}")
        print(f"  Build gates: pitchSupported rounds {data['pitchSupportedRounds']:,}; "
              f"unsupported fields {data['unsupportedFields']}")
        print()
    if result["skippedMatches"]:
        print(f"Skipped matches by error type: {result['skippedMatches']}")
    print(LIMITS)


def main():
    parser = argparse.ArgumentParser(description=__doc__, epilog=LIMITS)
    parser.add_argument("replay_root", type=Path, help="directory containing match subfolders with .rec files")
    parser.add_argument("--parser", type=Path, default=None, help="r6d executable (default: app parser path)")
    parser.add_argument("--json", action="store_true", help="Print aggregate coverage as JSON without player names")
    args = parser.parse_args()
    try:
        result = audit(args.replay_root, parser=args.parser)
    except OSError as exc:
        parser.error(f"could not read local files ({type(exc).__name__})")
    except ValueError as exc:
        parser.error(str(exc))
    if args.json:
        print(json.dumps(result, sort_keys=True))
    else:
        report(result)


if __name__ == "__main__":
    main()
