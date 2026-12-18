"""Re-run the shot-pitch checks cited in docs/research/REPLAY_SCENES.md.

    python -m research.native.shot_pitch_check --match eca59340d997dd74
        [--root REPLAY_ROOT] [--cache-dir DIR] [--json OUT.json]

Decodes the saved match through ``server.ReplayLibrary`` (read-only on the
replay root, native cache in ``--cache-dir``, default ``out/shot-pitch-check``)
and measures, from the ``native/1`` payload alone:

1. **Pitch vs elevation.** For every kill whose killer has a pitched
   ``shotPositions`` row inside the UI's matching window (shot at most 1 s
   before the kill packet or 0.25 s after it, recorded heading within 15 degrees
   of the victim), the shot nearest the kill is compared with the geometric
   elevation from the shooter's muzzle (foot z + 1.4 m) to the victim's centre
   mass (foot z + 1 m). Reports the count, Pearson correlation, mean absolute
   error, and the pitch spread of level kills (|elevation| < 5 degrees).
2. **Ray angle.** For the matched kill with the largest |elevation|, the angle
   between the 3D cue ray (heading and pitch, as ``ui/src/lib/replayActivity.ts``
   ``shotDirection``) and the muzzle-to-victim vector for every pitched shot of
   that killer within the window, next to the angle a level (heading-only) line
   would make.

This is a geometry cross-check against decoded positions, not footage
verification and not proof of the bullet path. Only kills with the victim above
the shooter exist in the saved matches checked so far, so the downward sign is
reported when present and otherwise marked unverified. "Clearly" means an
elevation of at least 10 degrees; the correlation is dominated by those few kills.
"""

import argparse
import json
import math
import statistics
import sys
from pathlib import Path

MUZZLE_HEIGHT = 1.4
TARGET_HEIGHT = 1.0
AFTER_SECONDS = 1.0     # shot at most this long before the kill packet
BEFORE_SECONDS = 0.25   # or this long after it (packets can trail either way)
TOLERANCE_DEGREES = 15.0
LEVEL_DEGREES = 5.0
CLEAR_DEGREES = 10.0  # "clearly above/below": the elevation the sign checks need


def direction(heading_deg, pitch_deg):
    heading, tilt = math.radians(heading_deg), math.radians(pitch_deg or 0.0)
    return (math.cos(tilt) * math.cos(heading), math.cos(tilt) * math.sin(heading), math.sin(tilt))


def angle_between(u, v):
    dot = sum(a * b for a, b in zip(u, v)) / (math.hypot(*u) * math.hypot(*v))
    return math.degrees(math.acos(max(-1.0, min(1.0, dot))))


def pearson(xs, ys):
    if len(xs) < 3:
        return None
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    sx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    sy = math.sqrt(sum((y - my) ** 2 for y in ys))
    return None if not sx or not sy else sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (sx * sy)


def matched_kills(payload):
    """Yield ``(round, kill, shots)`` with the pitched shots of the killer that match the kill."""
    for rnd in payload.get("rounds", []):
        shots = rnd.get("shotPositions") or []
        for kill in rnd.get("events") or []:
            if kill.get("type") != "kill" or not kill.get("killer") or kill.get("t") is None:
                continue
            victim = kill.get("victimPos")
            if not victim or len(victim) != 3:
                continue
            target = (victim[0], victim[1], victim[2] + TARGET_HEIGHT)
            window = []
            for shot in shots:
                gap = kill["t"] - shot["time"]
                if shot["owner"] != kill["killer"] or shot.get("pitch") is None or shot.get("heading") is None:
                    continue
                if gap > AFTER_SECONDS or gap < -BEFORE_SECONDS:
                    continue
                bearing = math.degrees(math.atan2(target[1] - shot["y"], target[0] - shot["x"]))
                if abs((shot["heading"] - bearing + 540) % 360 - 180) > TOLERANCE_DEGREES:
                    continue
                window.append(shot)
            if window:
                yield rnd, kill, target, window


def elevation(shot, target):
    horizontal = math.hypot(target[0] - shot["x"], target[1] - shot["y"])
    return math.degrees(math.atan2(target[2] - (shot["z"] + MUZZLE_HEIGHT), horizontal))


def analyse(payload):
    rows, ray_candidates = [], []
    for rnd, kill, target, window in matched_kills(payload):
        nearest = min(window, key=lambda shot: abs(kill["t"] - shot["time"]))
        row = {"round": rnd.get("number"), "killer": kill["killer"], "victim": kill.get("victim"),
               "killTime": kill["t"], "shotTime": nearest["time"], "pitch": nearest["pitch"],
               "elevation": round(elevation(nearest, target), 2)}
        rows.append(row)
        ray_candidates.append((abs(row["elevation"]), rnd, kill, target, window))
    pitches = [row["pitch"] for row in rows]
    elevations = [row["elevation"] for row in rows]
    level = [row["pitch"] for row in rows if abs(row["elevation"]) < LEVEL_DEGREES]
    above = [row for row in rows if row["elevation"] >= CLEAR_DEGREES]
    below = [row for row in rows if row["elevation"] <= -CLEAR_DEGREES]
    flat = [row for row in rows if abs(row["elevation"]) < CLEAR_DEGREES]
    result = {
        "matchedKills": len(rows),
        "pearson": None if pearson(pitches, elevations) is None else round(pearson(pitches, elevations), 3),
        "meanAbsError": round(statistics.fmean(abs(p - e) for p, e in zip(pitches, elevations)), 2) if rows else None,
        "levelKills": {"n": len(level),
                       "meanPitch": round(statistics.fmean(level), 2) if level else None,
                       "stdevPitch": round(statistics.pstdev(level), 2) if len(level) > 1 else None},
        # The correlation above is carried by the few kills with a clear elevation.
        "victimClearlyAbove": len(above),
        "victimClearlyBelow": len(below),
        "pearsonWithoutClearElevation": None if pearson([r["pitch"] for r in flat], [r["elevation"] for r in flat]) is None
        else round(pearson([r["pitch"] for r in flat], [r["elevation"] for r in flat]), 3),
        "upwardSign": "supported by the kills above" if above else "unverified: no kill with the victim clearly above the shooter",
        "downwardSign": "supported by the kills below" if below else "unverified: no kill with the victim clearly below the shooter",
        "rows": rows,
    }
    if ray_candidates:
        _, rnd, kill, target, window = max(ray_candidates, key=lambda item: item[0])
        ray = []
        for shot in sorted(window, key=lambda s: s["time"]):
            muzzle = (shot["x"], shot["y"], shot["z"] + MUZZLE_HEIGHT)
            to_victim = tuple(t - m for t, m in zip(target, muzzle))
            ray.append({"time": shot["time"],
                        "cueRayDegOff": round(angle_between(direction(shot["heading"], shot["pitch"]), to_victim), 2),
                        "levelLineDegOff": round(angle_between(direction(shot["heading"], None), to_victim), 2)})
        result["ray"] = {"round": rnd.get("number"), "killer": kill["killer"], "victim": kill.get("victim"),
                         "killTime": kill["t"], "shots": ray}
    return result


def build_payload(root, match_id, cache_dir):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import server
    library = server.ReplayLibrary(root, cache_dir=cache_dir)
    library.decode(match_id)
    return library.native(match_id)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--match", default="eca59340d997dd74", help="saved match id")
    parser.add_argument("--root", help="replay root (default: the app's configured root)")
    parser.add_argument("--cache-dir", default=None, help="native cache directory (default out/shot-pitch-check)")
    parser.add_argument("--json", help="write the full result here")
    args = parser.parse_args(argv)
    repo = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(repo))
    import app_paths
    root = Path(args.root) if args.root else app_paths.resolve_replay_root(None)[0]
    if root is None:
        parser.error("no replay root configured; pass --root")
    cache_dir = Path(args.cache_dir) if args.cache_dir else repo / "out" / "shot-pitch-check"
    payload = build_payload(root, args.match, cache_dir)
    result = analyse(payload)
    result["extractor"] = payload.get("extractor")
    result["build"] = sorted({str(r.get("build")) for r in payload.get("rounds", [])})
    summary = {k: v for k, v in result.items() if k not in ("rows",)}
    print(json.dumps(summary, indent=2))
    if args.json:
        Path(args.json).write_text(json.dumps(result, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
