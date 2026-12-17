"""Collect native replay positions for map3d registration (build-time tool).

For every match folder under the replay root, run r6d.exe on each .rec file,
decode native tracks with ``native_tracks.build_payload`` and keep a compact
position cache in ``out/map3d/tracks/<match>.json``:

    {"match": id, "map": "Coastline", "rounds": [{"round": n,
      "players": {name: side}, "tracks": {name: [[t, x, y, z], ...]}}]}

The replay root is read-only; all outputs go under ``out/``.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

DEFAULT_REPLAYS = Path(r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games"
                       r"\Tom Clancy's Rainbow Six Siege X\MatchReplay")
CACHE = ROOT / "out" / "map3d" / "tracks"
SCHEMA = "map3d-track-cache/2"


def read_round(rec: Path, parser: Path) -> dict:
    proc = subprocess.run([str(parser), str(rec)], check=True, capture_output=True,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return json.loads(proc.stdout)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def replay_folders(root: Path):
    return sorted(p for p in root.iterdir() if p.is_dir() and any(
        rec.is_file() for rec in p.glob("*.rec"))) if root.is_dir() else []


def source_manifest(match_dir: Path, parser: Path, *, parser_hash: str | None = None) -> dict:
    import native_tracks

    records = [{"name": rec.name, "size": rec.stat().st_size, "sha256": _sha256(rec)}
               for rec in sorted(match_dir.glob("*.rec")) if rec.is_file()]
    return {"extractor": native_tracks.EXTRACTOR, "rate": "5hz", "parser": str(parser.resolve()),
            "parserSha256": parser_hash or _sha256(parser), "records": records}


def current_cache(doc: dict, match: str, source: dict) -> bool:
    rows = doc.get("roundCoverage")
    return (doc.get("schema") == SCHEMA and doc.get("match") == match and doc.get("source") == source
            and isinstance(doc.get("rounds"), list) and isinstance(rows, list)
            and all(isinstance(row, dict) for row in rows)
            and [row.get("file") for row in rows] == [rec["name"] for rec in source["records"]])


def collect(match_dir: Path, parser: Path, force: bool = False, *, cache: Path | None = None,
            source: dict | None = None) -> Path:
    cache = CACHE if cache is None else cache
    target = cache / f"{match_dir.name}.json"
    import native_tracks  # noqa: E402  (heavy import, build time only)

    if not parser.is_file():
        raise FileNotFoundError(parser)
    source = source if source is not None else source_manifest(match_dir, parser)
    if target.is_file() and not force:
        try:
            cached = json.loads(target.read_text(encoding="utf-8"))
            if isinstance(cached, dict) and current_cache(cached, match_dir.name, source):
                return target
        except (OSError, ValueError):
            pass
    rounds, coverage = [], []
    map_name = None
    for entry in source["records"]:
        rec = match_dir / entry["name"]
        stage = "parser"
        try:
            raw = read_round(rec, parser)
            label = raw.get("map")
            map_name = map_name or (label.get("name") if isinstance(label, dict) else label)
            if raw.get("matchFeedback") is None:
                raw["matchFeedback"] = []
            stage = "extractor"
            payload = native_tracks.build_payload(match_dir, [raw], round_pairs=[(rec, raw)],
                                                  match_id=match_dir.name)
            map_name = payload["match"].get("map") or map_name
            record, = payload["rounds"]
            players = {p.get("name"): p.get("side") for p in record.get("players", [])}
            tracks = {name: [[round(v, 2) for v in s[:4]] for s in native_tracks.recorded_rows(record, name) if len(s) >= 4]
                      for name in record.get("tracks", {})}
            rounds.append({"file": rec.name, "round": record.get("round"), "players": players, "tracks": tracks})
            positioned = any(x or y for track in tracks.values() for _, x, y, _ in track)
            coverage.append({"file": rec.name, "status": "decoded" if positioned else "no tracks"})
        except subprocess.CalledProcessError as exc:
            stderr = exc.stderr.decode("utf-8", errors="replace") if exc.stderr else ""
            detail = [line.strip() for line in stderr.splitlines()
                      if line.startswith("panic:") or ".PlayerStats(" in line]
            coverage.append({"file": rec.name, "status": "parser failed",
                             "error": "; ".join([f"exit {exc.returncode}", *detail])})
        except Exception as exc:
            coverage.append({"file": rec.name, "status": f"{stage} failed", "error": str(exc)})
    doc = {"schema": SCHEMA, "match": match_dir.name,
           "map": map_name, "source": source, "rounds": rounds, "roundCoverage": coverage}
    cache.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    tmp.replace(target)
    return target


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--replays", type=Path, default=DEFAULT_REPLAYS)
    ap.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args(argv)
    for match_dir in replay_folders(args.replays):
        t0 = time.time()
        try:
            path = collect(match_dir, args.parser, args.force)
            doc = json.loads(path.read_text(encoding="utf-8"))
            print(f"{match_dir.name}: {doc['map']} {len(doc['rounds'])} rounds ({time.time()-t0:.0f}s)", flush=True)
        except Exception as exc:  # keep going; report
            print(f"{match_dir.name}: FAILED {exc!r}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
