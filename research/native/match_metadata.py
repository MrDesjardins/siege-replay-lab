"""Per-file and per-match header metadata for the replay library.

Read only on the builds ``builds.READERS["header"]`` lists.

Uses ``tick_clock.read_metadata`` so a library scan reads only each file's
header, never the tick table. Nothing here changes decode, review, coaching,
Live Review, Aim or timing.

``file_info`` records carry ``matchKey`` and ``perspectiveKey``, unsalted hashes
of the native match and recording profile IDs. They are for grouping inside the
server only: ``match_context`` and ``duplicates`` drop them and return labels
such as ``P1`` and ``D1`` that mean something within one response.
Repeated ``gmsetting`` and ``additionaltags`` tokens keep file order. Round
format and overtime come from header fields verbatim: ``roundsPerMatch``
(regulation), ``roundsPerMatchOvertime`` and ``overtimeRoundNumber``. The
capacity field is never treated as attendance.

Duplicate detection groups files by ``matchKey`` + round, then by
``perspectiveKey``, and compares content hashes only inside those groups. A
copied or renamed file with the same bytes is one duplicate; the same
perspective with different bytes is a changed revision; different perspectives
are distinct recordings and are never merged or deleted. Files without a match
ID, round or perspective ID stay unidentified. See docs/research/MATCH_METADATA.md.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import re

from . import builds, tick_clock

VERSION = 2

CUSTOM_MATCH_TYPES = tick_clock.CUSTOM_MATCH_TYPES

# Folder names are Match-YYYY-MM-DD_HH-MM-SS-<pid>. The wall text is the
# machine's local time when the match was created, not a UTC instant.
FOLDER_TIME = re.compile(r"(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})")
HEADER_TIME = "%Y-%m-%d-%H-%M-%S"
# The first saved round began 23-73 s after the folder time on 30 folders of
# 10050079 and 52-110 s on 30 folders of 10079330. Only round 1 is compared:
# a match joined late, or with early rounds deleted, starts long after its folder.
# A larger gap is a renamed, copied or mismatched folder time, never a timezone.
TIME_TOLERANCE_S = 120
HASH_BYTES = 1024 * 1024
PRIVATE_FIELDS = frozenset({"matchKey", "perspectiveKey"})
# A damaged header can hold any digit string. Larger integers would not survive
# JSON in the browser, and offsets outside real time zones are not offsets.
MAX_HEADER_INTEGER = 2 ** 53 - 1
MIN_OFFSET_MINUTES, MAX_OFFSET_MINUTES = -12 * 60, 14 * 60


def folder_datetime(name: str | None) -> datetime | None:
    """The naive local wall time in a ``Match-...`` folder name, or None."""
    match = FOLDER_TIME.search(name or "")
    if match is None:
        return None
    try:
        return datetime(*(int(part) for part in match.groups()))
    except ValueError:
        return None


def _bounded(value):
    return value if value is not None and 0 <= value <= MAX_HEADER_INTEGER else None


def _iso_utc(milliseconds):
    if milliseconds is None:
        return None
    try:
        return datetime.fromtimestamp(milliseconds / 1000, timezone.utc).isoformat()
    except (OSError, OverflowError, ValueError):
        return None


def _header_datetime(text):
    if not isinstance(text, str):
        return None
    try:
        return datetime.strptime(text, HEADER_TIME)
    except ValueError:
        return None


def _offset_minutes(wall, start_ms):
    """Local wall minus the epoch instant, in minutes. Inferred, never converted."""
    if wall is None or start_ms is None:
        return None
    try:
        wall_ms = wall.replace(tzinfo=timezone.utc).timestamp() * 1000
    except (OSError, OverflowError, ValueError):
        return None
    minutes = round((wall_ms - start_ms) / 60000)
    return minutes if MIN_OFFSET_MINUTES <= minutes <= MAX_OFFSET_MINUTES else None


def _plural(count, word):
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def format_label(rounds_per_match, overtime_rounds) -> str | None:
    """``6 rounds + 3 overtime`` from header fields, repeated back verbatim."""
    if rounds_per_match is None:
        return None
    label = _plural(rounds_per_match, "round")
    if overtime_rounds:
        label += f" + {overtime_rounds} overtime"
    return label


def round_label(round_number, rounds_per_match, overtime_rounds) -> str | None:
    if round_number is None:
        return None
    total = None
    if rounds_per_match is not None and overtime_rounds is not None:
        total = rounds_per_match + overtime_rounds
    if total is not None and 0 < round_number <= total:
        return f"Round {round_number} of {total}"
    return f"Round {round_number}"


def file_info(path) -> dict:
    """One file's metadata for server-side use; no path or player name is returned.

    ``matchKey`` and ``perspectiveKey`` must not leave the server (see the module
    docstring). Out-of-range header integers are null.
    """
    info = tick_clock.read_metadata(path)
    values = info["metadata"]
    match_id = values.get("matchId")
    match_type = _bounded(values.get("matchType"))
    rounds_per_match = _bounded(values.get("roundsPerMatch"))
    overtime_rounds = _bounded(values.get("roundsPerMatchOvertime"))
    round_number = _bounded(values.get("roundNumber"))
    start_ms = _bounded(values.get("startTimeMs"))
    wall = _header_datetime(values.get("datetime"))
    started = _iso_utc(start_ms)
    result = {
        "status": info["status"],
        "reason": info["reason"],
        "build": info["build"],
        "matchKey": (hashlib.sha256(("native-match:" + match_id).encode()).hexdigest()[:16]
                     if match_id else None),
        "matchType": match_type,
        "mode": (("custom" if match_type in CUSTOM_MATCH_TYPES else "standard")
                 if match_type is not None else None),
        "round": round_number,
        "overtimeRound": _bounded(values.get("overtimeRoundNumber")),
        "roundsPerMatch": rounds_per_match,
        "overtimeRounds": overtime_rounds,
        "roundLabel": round_label(round_number, rounds_per_match, overtime_rounds),
        "formatLabel": format_label(rounds_per_match, overtime_rounds),
        "startedAt": started,
        "headerDateTime": values.get("datetime"),
        "utcOffsetMinutes": _offset_minutes(wall, start_ms),
        "perspectiveKey": values.get("perspectiveKey"),
        # Null when this build's tokens have nothing to be checked against.
        "gmSettings": (list(values.get("gmSettings") or ())
                       if info["build"] is None or builds.reads("gmSettings", info["build"]) else None),
        "additionalTags": list(values.get("additionalTags") or ()),
        "metadataConflicts": list(values.get("conflicts") or ()),
        "metadataInvalid": list(values.get("invalid") or ()),
    }
    return result


def _agree(records, field):
    found = {record[field] for record in records if record.get(field) is not None}
    return found.pop() if len(found) == 1 else None


def perspective_labels(records) -> dict:
    """``{perspectiveKey: "P1"}`` in first-seen order, one mapping per response."""
    labels = {}
    for record in records:
        key = record.get("perspectiveKey")
        if key is not None and key not in labels:
            labels[key] = f"P{len(labels) + 1}"
    return labels


def _public(record, labels) -> dict:
    view = {key: value for key, value in record.items() if key not in PRIVATE_FIELDS}
    view["perspective"] = labels.get(record.get("perspectiveKey"))
    return view


def match_context(records, *, folder: str | None = None, labels: dict | None = None) -> dict:
    """Summarise one folder's files. ``records`` carry a ``name`` per file.

    Safe to send to the browser. Pass the response-wide ``labels`` so that
    perspective labels agree across folders and with ``duplicates``.
    """
    labels = perspective_labels(records) if labels is None else labels
    readable = [record for record in records if record["status"] == "ok"]
    reasons = []
    if not readable:
        status = "unknown"
    elif len(readable) == len(records):
        status = "ok"
    else:
        status = "partial"
    if not readable:
        first = next((record["reason"] for record in records if record["reason"]), None)
        reasons.append(first or "unreadable")
    elif status == "partial":
        reasons.append("some_files_unreadable")

    for field, reason in (("matchKey", "match_id"), ("matchType", "match_type"),
                          ("roundsPerMatch", "round_format"),
                          ("overtimeRounds", "round_format")):
        if len({record[field] for record in readable if record[field] is not None}) > 1:
            reasons.append(reason)

    match_type = _agree(readable, "matchType")
    rounds_per_match = _agree(readable, "roundsPerMatch")
    overtime_rounds = _agree(readable, "overtimeRounds")
    rounds = {record["round"] for record in readable if record["round"] is not None}
    overtime_rounds_seen = {record["round"] for record in readable
                            if record["round"] is not None and (record["overtimeRound"] or 0) > 0}
    perspectives = {record["perspectiveKey"] for record in readable if record["perspectiveKey"]}
    starts = sorted(record["startedAt"] for record in readable if record["startedAt"])

    walls = sorted(wall for wall in (_header_datetime(record["headerDateTime"]) for record in readable
                                     if record["round"] == 1)
                   if wall is not None)
    folder_wall = folder_datetime(folder)
    time_conflict = False
    if folder_wall is not None and walls:
        gap = (walls[0] - folder_wall).total_seconds()
        if abs(gap) > TIME_TOLERANCE_S:
            time_conflict = True
            reasons.append("folder_time")

    offsets = sorted({record["utcOffsetMinutes"] for record in readable
                      if record["utcOffsetMinutes"] is not None})
    return {
        "status": status,
        "reasons": reasons,
        "build": _agree(readable, "build"),
        "matchType": match_type,
        "mode": (("custom" if match_type in CUSTOM_MATCH_TYPES else "standard")
                 if match_type is not None else None),
        "rounds": len(rounds),
        "overtimeRoundsSeen": len(overtime_rounds_seen),
        "roundsPerMatch": rounds_per_match,
        "overtimeRounds": overtime_rounds,
        "label": format_label(rounds_per_match, overtime_rounds),
        "overtime": bool(overtime_rounds_seen),
        "perspectives": len(perspectives),
        "playedAt": starts[0] if starts else None,
        "utcOffsets": offsets,
        "timeConflict": time_conflict,
        "files": [_public(record, labels) for record in records],
    }


def content_hash(path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as replay:
        for piece in iter(lambda: replay.read(HASH_BYTES), b""):
            digest.update(piece)
    return digest.hexdigest()


def duplicates(records, *, hasher=content_hash, labels: dict | None = None) -> dict:
    """Group duplicate copies across a library.

    ``records`` are dicts with ``match`` (folder id), ``file`` (name), ``path``
    and ``info`` (a ``file_info`` result). A group is returned only when some
    perspective has two or more files: two people recording the same round are
    distinct evidence, not a duplicate. Content hashes are computed only inside
    a (match, round) group with more than one readable file, so a normal library
    reads no extra bytes. A hasher returning None (or raising OSError) marks the
    copy's bytes not compared: its perspective is neither ``identical`` nor
    ``changed`` unless two other copies already differ. The result is safe to send
    to the browser.
    """
    labels = perspective_labels(record["info"] for record in records) if labels is None else labels
    grouped = {}
    unidentified = 0
    for record in records:
        info = record["info"]
        if (info["status"] != "ok" or info["matchKey"] is None
                or info["round"] is None or info["perspectiveKey"] is None):
            unidentified += 1
            continue
        grouped.setdefault((info["matchKey"], info["round"]), []).append(record)

    groups = []
    ordered = sorted(grouped.items(),
                     key=lambda item: (item[0][1], item[1][0]["match"], item[1][0]["file"]))
    for (_, round_number), members in ordered:
        by_perspective = {}
        for record in members:
            by_perspective.setdefault(record["info"]["perspectiveKey"], []).append(record)
        perspectives = []
        for perspective, copies in by_perspective.items():
            duplicate = len(copies) > 1
            hashed = []
            for record in copies:
                digest = None
                if duplicate:
                    try:
                        digest = hasher(record["path"])
                    except OSError:
                        digest = None
                hashed.append((record, digest))
            known = {digest for _, digest in hashed if digest is not None}
            identical = duplicate and len(known) == 1 and all(digest for _, digest in hashed)
            perspectives.append({
                "perspective": labels.get(perspective),
                "duplicate": duplicate,
                "identical": identical,
                "changed": len(known) > 1,
                "files": [{"match": record["match"], "file": record["file"],
                           "revision": digest[:16] if digest else None}
                          for record, digest in hashed],
            })
        repeated = [entry for entry in perspectives if entry["duplicate"]]
        if not repeated:
            continue
        groups.append({
            "group": f"D{len(groups) + 1}",
            "round": round_number,
            "identical": all(entry["identical"] for entry in repeated),
            "changed": any(entry["changed"] for entry in repeated),
            "duplicatePerspectives": len(repeated),
            "perspectives": perspectives,
            "matches": sorted({record["match"] for record in members}),
        })
    return {
        "suspected": bool(groups),
        "unidentified": unidentified,
        "groups": groups,
    }


def for_match(duplicates_result: dict, match_id: str) -> dict:
    """The duplicate groups and files that touch one folder."""
    groups = [
        group for group in duplicates_result["groups"]
        if any(entry["match"] == match_id
               for perspective in group["perspectives"] if perspective["duplicate"]
               for entry in perspective["files"])
    ]
    return {
        "suspected": bool(groups),
        "files": sorted({entry["file"] for group in groups
                         for perspective in group["perspectives"] if perspective["duplicate"]
                         for entry in perspective["files"] if entry["match"] == match_id}),
        "groups": groups,
    }
