"""Repeatable possibleProne coverage check across saved replays.

    python -m research.native.prone_coverage <path> [<path> ...]
        [--parser r6d.exe] [--raw-dir out/raw] [--workers 6] [--details] [--json]

Read only. Runs the verified native extractor on each .rec with r6-dissect
metadata and summarizes emitted ``possibleProne`` spans by build, map, phase,
plant presence and overlapping players. This is a saved-file coverage check,
not footage verification.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import json
import hashlib
import tempfile
import math
from pathlib import Path
import re
import subprocess
import sys

from . import extract

BUNDLED_PARSER = Path(__file__).resolve().parents[2] / "r6d.exe"
PREP_SECONDS = extract.PREP_SECONDS
ROUND_RE = re.compile(r"-r(\d+)\.rec$", re.I)


def _round_number(path):
    match = ROUND_RE.search(Path(path).name)
    return int(match.group(1)) if match else None


def _digest(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.digest()


def _raw_json(path, raw_dir, parser):
    path = Path(path)
    if parser is None or not Path(parser).is_file():
        return None, 'parser unavailable'
    if raw_dir is not None:
        key = hashlib.sha256(_digest(path) + _digest(parser)).hexdigest()
        cached = Path(raw_dir) / (key + '.json')
        if cached.is_file():
            try:
                return json.loads(cached.read_text(encoding="utf-8-sig")), None
            except (OSError, ValueError) as error:
                return None, f"raw cache unreadable: {type(error).__name__}"
    try:
        result = subprocess.run([str(Path(parser).resolve()), str(path)], capture_output=True,
                                timeout=120)
    except (OSError, subprocess.SubprocessError) as error:
        return None, f"parser failed: {type(error).__name__}"
    if result.returncode != 0:
        return None, f"parser exit {result.returncode}"
    try:
        raw = json.loads(result.stdout.decode("utf-8-sig", errors="replace"))
    except ValueError as error:
        return None, f"parser json invalid: {type(error).__name__}"
    if raw_dir is not None:
        cached.parent.mkdir(parents=True, exist_ok=True)
        try:
            with tempfile.NamedTemporaryFile('w', dir=cached.parent, delete=False, encoding='utf-8') as handle:
                temporary = Path(handle.name)
                json.dump(raw, handle)
            temporary.replace(cached)
        except OSError:
            pass
    return raw, None


def scan_round(task):
    path, raw_dir, parser = task
    raw, error = _raw_json(path, raw_dir, parser)
    if error:
        return {"file": str(path), "error": error}
    try:
        result = extract.process_round(str(path), raw, _round_number(path) or 1, [])
    except extract.UnsupportedRoundClock:
        return {"file": str(path), "build": raw.get("codeVersion"), "map": _map_name(raw),
                "skipped": "unsupported_clock"}
    except Exception as error:
        return {"file": str(path), "build": raw.get("codeVersion"), "map": _map_name(raw),
                "error": type(error).__name__}
    plant_t = next((event.get("t") for event in result.get("events") or []
                    if event.get("type") == "plant" and isinstance(event.get("t"), (int, float))
                    and math.isfinite(event["t"])), None)
    spans = []
    for name, pairs in (result.get("possibleProne") or {}).items():
        for pair in pairs:
            if not (isinstance(pair, (list, tuple)) and len(pair) == 2):
                continue
            start, end = pair
            if not all(isinstance(value, (int, float)) and math.isfinite(value)
                       for value in (start, end)):
                continue
            phase = ("prep" if start < PREP_SECONDS
                     else "postplant" if plant_t is not None and start >= plant_t
                     else "action")
            spans.append({"player": name, "start": start, "end": end, "phase": phase})
    return {
        "file": str(path),
        "build": str(raw.get("codeVersion")),
        "map": _map_name(raw),
        "plant": any(event.get('type') == 'plant' for event in result.get('events') or []),
        "plant_t": None if plant_t is None else round(plant_t, 3),
        "spans": spans,
    }


def _map_name(raw):
    value = raw.get("map")
    if isinstance(value, dict):
        return value.get("name") or value.get("id")
    return value


def _overlap(round_result):
    edges = [(s[key], delta, s['player']) for s in round_result.get('spans', [])
             for key, delta in [('start', 1), ('end', -1)]]
    active = Counter()
    max_players = 0
    for _, delta, player in sorted(edges):
        active[player] += delta
        if active[player] == 0:
            del active[player]
        max_players = max(max_players, len(active))
    return max_players > 1, max_players


def summarize(results):
    by_build = defaultdict(lambda: {"rounds": 0, "failed": 0, "skipped": 0,
                                    "withSpans": 0, "spans": 0, "prep": 0, "action": 0,
                                    "postplant": 0, "plantRounds": 0, "nonplantRounds": 0,
                                    "nonplantWithSpans": 0, "maps": Counter(),
                                    "mapsWithSpans": Counter(), "overlapRounds": 0,
                                    "maxOverlapPlayers": 0})
    total = {"rounds": len(results), "failed": 0, "skipped": 0, "withSpans": 0, "spans": 0,
             "overlapRounds": 0}
    for result in results:
        build = str(result.get("build") or "unknown")
        row = by_build[build]
        row["rounds"] += 1
        if result.get("error"):
            row["failed"] += 1
            total["failed"] += 1
            continue
        if result.get("skipped"):
            row["skipped"] += 1
            total["skipped"] += 1
            continue
        map_name = str(result.get("map") or "unknown")
        row["maps"][map_name] += 1
        spans = result.get("spans") or []
        if result.get("plant"):
            row["plantRounds"] += 1
        else:
            row["nonplantRounds"] += 1
        if spans:
            row["withSpans"] += 1
            row["mapsWithSpans"][map_name] += 1
            total["withSpans"] += 1
            if not result.get("plant"):
                row["nonplantWithSpans"] += 1
        row["spans"] += len(spans)
        total["spans"] += len(spans)
        for span in spans:
            row[span["phase"]] += 1
        overlap, players = _overlap(result)
        if overlap:
            row["overlapRounds"] += 1
            row["maxOverlapPlayers"] = max(row["maxOverlapPlayers"], players)
            total["overlapRounds"] += 1
    return {"total": total, "builds": by_build}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("paths", nargs="+", type=Path)
    parser.add_argument("--parser", type=Path, default=BUNDLED_PARSER)
    parser.add_argument("--raw-dir", type=Path, default=None)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--details", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    files = []
    for path in args.paths:
        if path.is_dir():
            files.extend(sorted(path.rglob("*.rec")))
        elif path.is_file() and path.suffix.lower() == ".rec":
            files.append(path)
    if not files:
        parser.error("no .rec files found")
    tasks = [(str(path), args.raw_dir, args.parser) for path in files]
    if args.workers > 1:
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            results = list(pool.map(scan_round, tasks))
    else:
        results = [scan_round(task) for task in tasks]
    summary = summarize(results)
    if args.json:
        payload = summary
        if args.details:
            payload["rounds"] = results
        print(json.dumps(payload, indent=2, default=dict, ensure_ascii=False))
        return
    total = summary["total"]
    print(f"{total['rounds']} rounds, {total['failed']} failed, {total['skipped']} unsupported clock")
    for build, row in sorted(summary["builds"].items()):
        print(f"\nbuild {build}: {row['rounds']} rounds, {row['withSpans']} with possibleProne, "
              f"{row['spans']} spans ({row['prep']} prep, {row['action']} action, "
              f"{row['postplant']} postplant)")
        print(f"  plant rounds {row['plantRounds']}, nonplant rounds {row['nonplantRounds']} "
              f"({row['nonplantWithSpans']} nonplant with spans)")
        print(f"  overlap rounds {row['overlapRounds']} (max {row['maxOverlapPlayers']} players)")
        if row["mapsWithSpans"]:
            print("  maps with spans: " + ", ".join(
                f"{name} {count}" for name, count in row["mapsWithSpans"].most_common()))
    if args.details:
        for result in results:
            if result.get("spans"):
                print(f"\n{Path(result['file']).name} {result.get('build')} {result.get('map')} "
                      f"plant={result.get('plant')}")
                for span in result["spans"]:
                    print(f"  {span['player']} {span['start']:.3f}-{span['end']:.3f} {span['phase']}")


if __name__ == "__main__":
    main()
