"""Explain which saved rounds fail track validation, and why.

Decodes one round at a time in this process. Output carries no player names,
match folder names or paths: players are ``P1/<operator>`` within a round and a
round is identified by the SHA-256 prefix of its replay file, so two runs over
the same files can be compared.

    python -m research.validation_probe <replay root> --parser <r6d.exe> [--out out/validation.json]

For each failed death check it reports the feed time's packet bracketing, the
victim's last HP zero relative to the feed, and whether the death record used
by the check exists. For failed heading and distance checks it reports the
kills concerned.
"""

from __future__ import annotations

import argparse
import collections
import gc
import json
from pathlib import Path
import tempfile

import app_paths
import native_tracks
from research.native import extract
from server import ReplayLibrary


def _labels(raw):
    ordered = sorted(raw.get("players") or [], key=lambda p: p.get("username") or "")
    return {p["username"]: f"P{index + 1}/{(p.get('operator') or {}).get('name')}"
            for index, p in enumerate(ordered) if p.get("username")}


def describe(record, raw):
    """Anonymous validation evidence for one decoded round."""
    label = _labels(raw)
    verdict = native_tracks.validate_round(record)
    validation = record.get("validation") or {}
    failed = [check["name"] for check in verdict["checks"] if not check["pass"]]
    row = {
        "build": record.get("build"),
        "mode": (raw.get("gamemode") or {}).get("name"),
        "seconds": record.get("durationSeconds"),
        "failed": failed,
        "rosterListed": validation.get("rosterSize"),
        "rosterExpected": validation.get("rosterExpected"),
        "missing": [label.get(name, "unlisted") for name in validation.get("pawnsMissing") or []],
        "deathsByRecord": validation.get("deathsByRecord", 0),
        "counts": validation.get("counts"),
        "kills": [],
    }
    if not failed:
        return row
    health = record.get("health") or {}
    death_names = {text.split(":")[0] for text in (validation.get("failures") or {}).get("death", [])}
    for event in record.get("events") or ():
        if event.get("type") not in ("kill", "death") or event.get("t") is None:
            continue
        victim = event.get("victim")
        reasons = []
        if victim in death_names:
            reasons.append("death")
        if (event.get("killerHeadingErrorDeg") or 0) > 30:
            reasons.append("heading")
        if (event.get("distance") or 0) >= native_tracks.DISTANCE_MAX_M:
            reasons.append("distance")
        if not reasons:
            continue
        rows = (record.get("tracks") or {}).get(victim) or []
        zeros = [s[0] for s in (health.get(victim) or {}).get("samples", []) if s[1] == 0]
        row["kills"].append({
            "reasons": reasons,
            "killer": label.get(event.get("killer")),
            "victim": label.get(victim),
            "t": event["t"],
            "packetBracketed": event.get("packetBracketed"),
            "lastPoseMinusFeed": round(rows[-1][0] - event["t"], 2) if rows else None,
            "hpZeroMinusFeed": round(zeros[-1] - event["t"], 2) if zeros else None,
            "distance": event.get("distance"),
            "headingError": event.get("killerHeadingErrorDeg"),
        })
    return row


def scan(root, parser=None):
    parser_path = Path(parser).resolve() if parser else app_paths.parser_path().resolve()
    rounds, errors = [], collections.Counter()
    with tempfile.TemporaryDirectory() as cache:
        library = ReplayLibrary(Path(root), parser=parser_path, cache_dir=Path(cache) / "library")
        for match in library.matches():
            try:
                selected, raws = library.parse_match(match)
            except Exception as exc:  # noqa: BLE001 - messages can carry paths and names
                errors["match:" + type(exc).__name__] += 1
                continue
            for item, raw in zip(selected, raws, strict=True):
                try:
                    number = native_tracks.round_number(raw, item.path)
                    record = extract.process_round(item.path, raw, number, [], full=True)
                    row = describe(record, raw)
                    row["round"] = native_tracks.file_digest(item.path)[:16]
                    rounds.append(row)
                    del record
                except Exception as exc:  # noqa: BLE001
                    errors["round:" + type(exc).__name__] += 1
                gc.collect()
            del selected, raws
    return {
        "extractor": native_tracks.EXTRACTOR,
        "rounds": len(rounds),
        "passed": sum(not row["failed"] for row in rounds),
        "failedChecks": dict(sorted(collections.Counter(n for row in rounds for n in row["failed"]).items())),
        "deathsByRecord": sum(row["deathsByRecord"] for row in rounds),
        "errors": dict(errors),
        "details": rounds,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("replay_root", type=Path)
    parser.add_argument("--parser", type=Path, default=None, help="r6d executable (default: app parser path)")
    parser.add_argument("--out", type=Path, default=None, help="write per-round evidence as JSON")
    args = parser.parse_args()
    result = scan(args.replay_root, args.parser)
    if args.out:
        args.out.write_text(json.dumps(result), encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "details"}))


if __name__ == "__main__":
    main()
