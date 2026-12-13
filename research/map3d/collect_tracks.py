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


def rounds_json_for(match_dir: Path, parser: Path) -> list[dict]:
    known = ROOT / "out" / match_dir.name / "match.json"
    if known.is_file():
        data = json.loads(known.read_text(encoding="utf-8"))
        return list(data["rounds"])
    out = []
    for rec in sorted(p for p in match_dir.glob("*.rec") if p.is_file()):
        proc = subprocess.run([str(parser), str(rec)], check=True, stdout=subprocess.PIPE,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        out.append(json.loads(proc.stdout))
    return out


def collect(match_dir: Path, parser: Path, force: bool = False) -> Path:
    target = CACHE / f"{match_dir.name}.json"
    if target.is_file() and not force:
        return target
    import native_tracks  # noqa: E402  (heavy import, build time only)

    rounds_json = rounds_json_for(match_dir, parser)
    for raw in rounds_json:  # r6d emits null for rounds without a kill feed
        if raw.get("matchFeedback") is None:
            raw["matchFeedback"] = []
    payload = native_tracks.build_payload(match_dir, rounds_json, match_id=match_dir.name)
    rounds = []
    for record in payload["rounds"]:
        players = {p.get("name"): p.get("side") for p in record.get("players", [])}
        tracks = {}
        for name, samples in record.get("tracks", {}).items():
            tracks[name] = [[round(s[0], 2), round(s[1], 2), round(s[2], 2), round(s[3], 2)]
                            for s in samples if len(s) >= 4]
        rounds.append({"round": record.get("round"), "players": players, "tracks": tracks})
    doc = {"match": match_dir.name, "map": payload["match"].get("map"), "rounds": rounds}
    CACHE.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    return target


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--replays", type=Path, default=DEFAULT_REPLAYS)
    ap.add_argument("--parser", type=Path, default=ROOT / "r6d.exe")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args(argv)
    for match_dir in sorted(p for p in args.replays.iterdir() if p.is_dir()):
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
