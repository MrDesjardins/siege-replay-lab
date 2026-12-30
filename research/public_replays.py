"""Recreate and inspect the public replay collection in ignored local storage.

Run from the project root with python -m research.public_replays --help.
"""
from __future__ import annotations

import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile

from research.map3d import collect_tracks
from research.native.tick_clock import read_metadata

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "out" / "public-replays"
CATALOG = Path(__file__).with_name("public_replays.json")
ROUND = re.compile(r"(Match-\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d-\d+)-R\d{2}\.rec")
MAX_ROUND = 64 * 1024 * 1024


def digest(path):
    # A chunked read, so this also runs on Python 3.10.
    sha = hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            sha.update(chunk)
    return sha.hexdigest()


def verify(path, item):
    if path.stat().st_size != item["bytes"] or digest(path) != item["sha256"]:
        raise ValueError(f"{path.name} differs from the pinned public download")


def download(item, base):
    key = item["id"]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", key):
        raise ValueError("Invalid source key")
    dest = base / (key + (".zip" if item["kind"] == "league" else ".rec"))
    if dest.exists():
        verify(dest, item)
        return dest
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=base) as tmp:
        partial = Path(tmp) / dest.name
        with urllib.request.urlopen(item["url"], timeout=90) as response, partial.open("wb") as out:
            remaining = item["bytes"]
            while chunk := response.read(min(remaining + 1, 1024 * 1024)):
                remaining -= len(chunk)
                if remaining < 0:
                    raise ValueError(f"Oversized download for {key}")
                out.write(chunk)
        verify(partial, item)
        partial.replace(dest)
    return dest


def install_archive(archive, root):
    """Only use canonical round basenames. Never extract an archive-supplied path."""
    paths = []
    with zipfile.ZipFile(archive) as z:
        members = [m for m in z.infolist() if m.filename.lower().endswith(".rec")]
        if not 1 <= len(members) <= 80 or sum(m.file_size for m in members) > 512 * 1024**2:
            raise ValueError("Unexpected replay archive size")
        for member in members:
            name = member.filename.replace("\\", "/").rsplit("/", 1)[-1]
            match = ROUND.fullmatch(name)
            if not match or not 0 < member.file_size <= MAX_ROUND:
                raise ValueError("Invalid round name or size")
            target = root / match[1] / name
            if target in paths:
                raise ValueError(f"Duplicate round {name}")
            paths.append(target)
        root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            for member, target in zip(members, paths):
                temp = Path(tmp) / target.name
                with z.open(member) as src, temp.open("wb") as dst:
                    shutil.copyfileobj(src, dst)
                if target.exists() and digest(target) != digest(temp):
                    raise ValueError(f"Refusing to overwrite different round {target.name}")
            for target in paths:
                if not target.exists():
                    target.parent.mkdir(exist_ok=True)
                    (Path(tmp) / target.name).replace(target)
    return paths


def prepare(items, base, fetch):
    files = {}
    seen = {}
    for item in items:
        key = item["id"]
        league = item["kind"] == "league"
        path = base / (key + (".zip" if league else ".rec"))
        if fetch:
            path = download(item, base)
        else:
            verify(path, item)
        paths = install_archive(path, base / "MatchReplay") if league else [path]
        for rec in paths:
            fingerprint = digest(rec)
            if fingerprint in seen:
                raise ValueError(f"Repeated recording in {seen[fingerprint]} and {key}")
            seen[fingerprint] = key
            files[rec] = item
    return files


def case_tags(raw, record, file_round):
    tags = set()
    if file_round != raw["roundNumber"] + 1:
        tags.add("round-offset")
    if not (raw.get("site") or "").isascii():
        tags.add("localized-site")
    if sum(bool(track) for track in record["tracks"].values()) < 10:
        tags.add("under-ten-tracks")
    if raw.get("roundsPerMatch") and raw.get("roundNumber", 0) >= raw["roundsPerMatch"]:
        tags.add("overtime")
    if record.get("gadgets"):
        tags.add("gadget-candidate")
    if record.get("ammo"):
        tags.add("ammo")
    for event in record["events"]:
        if event["type"] in ("plant", "disable", "defuse"):
            tags.add(event["type"])
            if event["type"] == "plant":
                tags.add("untimed-plant" if event.get("t") is None else "timed-plant")
        if event["type"] == "kill":
            if event.get("killerPos") is None or event.get("victimPos") is None:
                tags.add("missing-anchor")
            if event.get("timestampSource") != "packet":
                tags.add("nonpacket-kill")
    for track in record["tracks"].values():
        if any(b[0] - a[0] > 1.5 for a, b in zip(track, track[1:])):
            tags.add("track-gap")
    return sorted(tags)


def inspect(job):
    import map3d
    import native_tracks

    rec, item, parser = job
    row = dict(source=item["id"], kind=item["kind"], file=rec.relative_to(BASE).as_posix(),
               sha256=digest(rec), tags=[], map=None, build=None, round=None)
    info = read_metadata(rec)
    row["header"] = info["reason"] or info["status"]
    try:
        raw = collect_tracks.read_round(rec, parser)
    except (subprocess.CalledProcessError, ValueError):
        return dict(row, status="rejected" if item["kind"] == "negative" else "parser-failure")
    if item["kind"] == "negative":
        return dict(row, status="unexpected-acceptance")
    label = raw["map"]["name"]
    row.update(map=map3d.slug_for_native(label) or label, build=raw["codeVersion"],
               mode=raw["matchType"]["name"], round=raw["roundNumber"] + 1,
               site=raw.get("site"), feedback=len(raw.get("matchFeedback") or []))
    if item["kind"] == "legacy":
        # Compatibility controls for the upstream parser only.
        return dict(row, status="parser-only")
    if raw.get("matchFeedback") is None:
        raw["matchFeedback"] = []
    try:
        payload = native_tracks.build_payload(rec.parent, [raw], match_id=rec.parent.name,
                                              round_pairs=[(rec, raw)])
        record, = payload["rounds"]
    except Exception as exc:
        return dict(row, status="extractor-failure", error=type(exc).__name__)
    samples = sum(len(t) for t in record["tracks"].values())
    file_round = int(rec.stem.rsplit("-R", 1)[1])
    # Keep the displayed clock separate from elapsed time. Do not record
    # player names or assign a time to an event with no timing evidence.
    moments = []
    for event in record["events"]:
        kind = event["type"]
        if kind == "kill" and (event.get("killerPos") is None or event.get("victimPos") is None):
            kind = "missing-anchor"
        if kind in ("plant", "disable", "defuse", "missing-anchor"):
            moments.append(dict(case=kind, elapsed=event.get("t"), clock=event.get("clock"),
                                basis=event.get("timestampSource")))
    row.update(status="positioned" if samples else "no-tracks", samples=samples,
               tracks=sum(bool(t) for t in record["tracks"].values()),
               events=len(record["events"]), gadgets=len(record.get("gadgets") or []),
               duration=record.get("durationSeconds"), tags=case_tags(raw, record, file_round),
               fileRound=file_round, moments=moments)
    return row


def regressions(items, rows):
    expected = {"league": "positioned", "legacy": "parser-only", "negative": "rejected"}
    for item in items:
        group = [r for r in rows if r["source"] == item["id"]]
        if len(group) != (sum(item["maps"].values()) or 1):
            yield item["id"], "round count"
        if any(r["status"] != expected[item["kind"]] for r in group):
            yield item["id"], "decoder status"
        if Counter(r["map"] for r in group if r["map"]) != item["maps"]:
            yield item["id"], "map coverage"
        if any(r["build"] != item.get("build") for r in group):
            yield item["id"], "build"


def export_csv(rows, target):
    # Only controlled fields. The local JSON retains site text and all moments.
    columns = ["source", "map", "round", "fileRound", "build", "kind", "status",
               "tracks", "samples", "events", "gadgets", "duration", "tags",
               "plantElapsed", "plantBasis", "file", "sha256"]
    with target.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, columns, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            plant = next((m for m in row.get("moments", []) if m["case"] == "plant"), {})
            writer.writerow({**row, "tags": " ".join(row["tags"]),
                             "plantElapsed": plant.get("elapsed"), "plantBasis": plant.get("basis")})


def build_index(files, parser, jobs):
    from concurrent.futures import ProcessPoolExecutor
    import native_tracks

    with ProcessPoolExecutor(max_workers=jobs) as pool:
        rows = list(pool.map(inspect, [(p, item, parser) for p, item in files.items()]))
    results = dict(parserSha256=digest(parser), extractor=native_tracks.EXTRACTOR,
                   catalogSha256=digest(CATALOG), rounds=rows)
    tmp = BASE / "index.tmp"
    tmp.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    tmp.replace(BASE / "index.json")
    export_csv(rows, BASE / "index.csv")
    print("Results", dict(Counter(r["status"] for r in rows)))
    print("Maps", dict(Counter(r["map"] for r in rows if r["status"] == "positioned")))
    print("Cases", dict(Counter(tag for r in rows for tag in r["tags"])))
    errors = list(regressions(json.loads(CATALOG.read_text(encoding="utf-8")), rows))
    for source, reason in errors:
        print("Check failed", source, reason)
    return int(bool(errors))


def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="command", required=True)
    get = sub.add_parser("fetch", help="Download and verify pinned sources, then unpack league rounds")
    get.add_argument("--source", action="append", help="Catalog id, repeatable. Default is the whole set.")
    scan = sub.add_parser("index", help="Verify all cached sources offline and classify every case")
    scan.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    scan.add_argument("--jobs", type=int, choices=range(1, 9), default=3)
    show = sub.add_parser("list", help="Query the local round index")
    show.add_argument("--map")
    show.add_argument("--case")
    show.add_argument("--source")
    args = cli.parse_args(argv)
    if args.command == "list":
        data = json.loads((BASE / "index.json").read_text(encoding="utf-8"))
        if data["catalogSha256"] != digest(CATALOG):
            cli.error("Catalog changed. Run fetch and index again.")
        for r in data["rounds"]:
            if (args.map and r["map"] != args.map) or (args.source and args.source != r["source"]):
                continue
            if args.case and args.case not in r["tags"] and args.case != r["status"]:
                continue
            print(r["source"], r["map"], "R" + str(r["round"] or "?"), r["status"],
                  ",".join(r["tags"]), BASE / r["file"])
        return 0

    items = json.loads(CATALOG.read_text(encoding="utf-8"))
    if args.command == "fetch" and args.source:
        if set(args.source) - {item["id"] for item in items}:
            cli.error("Unknown source id")
        items = [item for item in items if item["id"] in args.source]
    files = prepare(items, BASE, args.command == "fetch")
    print(f"{len(files)} verified files across {len(items)} sources", flush=True)
    if args.command == "index":
        return build_index(files, args.parser.resolve(), args.jobs)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
