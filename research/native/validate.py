#!/usr/bin/env python
"""Validate data/match_data.json against FORMAT_SPEC.md section 6 checks."""

import sys, os, json, math

DEFAULT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                       "data", "match_data.json")


def effective_end(track, kill_t, threshold=0.05, lookback=0.5):
    if not track:
        return None
    tail = [p for p in track if p[0] >= kill_t - lookback]
    if len(tail) < 2:
        return track[-1][0]
    last_move = tail[0][0]
    for a, b in zip(tail, tail[1:]):
        if math.dist(a[1:4], b[1:4]) > threshold:
            last_move = b[0]
    return last_move


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    data = json.load(open(path, "r", encoding="utf-8"))
    m = data["match"]

    print("=" * 78)
    print("R6 replay extraction validation")
    print("=" * 78)
    print("match:", m.get("id"))
    print("version:", m.get("version"))
    print("map:", m.get("map_guess"))
    print("recorder:", m.get("recordingPlayer"))
    print("final score: us %s - them %s" % (m["finalScore"]["us"], m["finalScore"]["them"]))
    print("team names:", m.get("teamNames"))
    print()

    floors = data["bounds"]["floors"]
    print("z floor bands (clustered over all rounds):")
    for f in floors:
        print("  %-8s z %6.2f .. %6.2f" % (f["name"], f["zMin"], f["zMax"]))
    print()

    # building footprint from all defender spawns (Coastline interior)
    def_start = []
    for r in data["rounds"]:
        for p in r["players"]:
            tr = r["tracks"].get(p["name"])
            if tr and p["side"] == "Defense":
                def_start.append(tr[0])
    if def_start:
        margin = 5.0
        fx0 = min(p[1] for p in def_start) - margin
        fx1 = max(p[1] for p in def_start) + margin
        fy0 = min(p[2] for p in def_start) - margin
        fy1 = max(p[2] for p in def_start) + margin
    else:
        fx0, fx1, fy0, fy1 = 0, 0, 0, 0
    print("inferred building footprint: x %.1f..%.1f  y %.1f..%.1f" % (fx0, fx1, fy0, fy1))
    print()

    failures = 0

    for r in data["rounds"]:
        hi = int(r["number"])
        print("-" * 78)
        print("ROUND %d  site=%s  winner=team%d  sides=%s  tps=%.2f  duration=%.1fs"
              % (hi, r["site"], r["winner"], r["sides"], r["ticksPerSecond"], r["durationSeconds"]))

        names = [p["name"] for p in r["players"]]
        tracks = r["tracks"]
        got = [n for n in names if n in tracks and tracks[n]]
        uniq = len(set(n for n in tracks if tracks[n]))

        # 1. ten pawn tracks, unique usernames
        ok1 = len(got) == 10 and uniq == 10
        print("  [1] pawn tracks: %d players with tracks, %d unique usernames -> %s"
              % (len(got), uniq, "PASS" if ok1 else "FAIL"))
        if not ok1:
            failures += 1

        kills = [e for e in r["events"] if e["type"] == "kill"]

        # 2. victim track ends/stops within 2 s after the kill tick
        bad_deaths = []
        for e in kills:
            tr = tracks.get(e["victim"])
            ee = effective_end(tr, e["t"]) if tr else None
            if ee is None or abs(ee - e["t"]) > 2.0:
                bad_deaths.append((e["killer"], e["victim"], e["t"], ee))
        ok2 = not bad_deaths
        print("  [2] deaths within 2 s: %d/%d -> %s"
              % (len(kills) - len(bad_deaths), len(kills), "PASS" if ok2 else "FAIL"))
        for b in bad_deaths:
            print("        FAIL %s -> %s kill %.2f stop %s" % b)
        if not ok2:
            failures += 1

        # 3a. killer-victim distance < 45 m
        dists = [e["distance"] for e in kills if e["distance"] is not None]
        bad_dist = [e for e in kills if e["distance"] is None or e["distance"] >= 45.0]
        ok3a = not bad_dist and bool(kills)
        print("  [3a] kills under 45 m: %d/%d (max %.1f m) -> %s"
              % (len(dists) - len(bad_dist), len(kills),
                 max(dists) if dists else 0.0, "PASS" if ok3a else "FAIL"))
        if not ok3a:
            failures += 1

        # 3b. killer heading within 30 deg of bearing for >= 80% of valid yaw
        valid = [e["killerHeadingErrorDeg"] for e in kills
                 if e["killerHeadingErrorDeg"] is not None]
        within = [e for e in valid if e <= 30.0]
        pct = (100.0 * len(within) / len(valid)) if valid else None
        ok3b = bool(valid) and pct >= 80.0
        print("  [3b] heading within 30 deg: %d/%d valid (%.0f%%) -> %s"
              % (len(within), len(valid), pct if pct is not None else 0.0,
                 "PASS" if ok3b else "FAIL"))
        for e in kills:
            err = e["killerHeadingErrorDeg"]
            if err is not None and err > 30.0:
                print("        outlier %.1f deg: %s -> %s at %s (%s)"
                      % (err, e["killer"], e["victim"], e["clock"], e["type"]))
        if not ok3b:
            failures += 1

        # 4. defenders spawn inside the building, attackers outside
        inside_bad = []
        outside_bad = []
        floor_names = set(f["name"] for f in floors if f["name"] != "Outside")
        for p in r["players"]:
            tr = tracks.get(p["name"])
            if not tr:
                continue
            x, y, z = tr[0][1], tr[0][2], tr[0][3]
            floor = None
            for f in floors:
                if f["zMin"] <= z <= f["zMax"]:
                    floor = f["name"]
                    break
            in_foot = fx0 <= x <= fx1 and fy0 <= y <= fy1
            if p["side"] == "Defense":
                if not in_foot or floor not in floor_names:
                    inside_bad.append((p["name"], round(x, 1), round(y, 1), round(z, 1), floor))
            else:
                if in_foot:
                    outside_bad.append((p["name"], round(x, 1), round(y, 1), round(z, 1), floor))
        ok4 = not inside_bad and not outside_bad
        print("  [4] defender spawn inside / attacker spawn outside -> %s"
              % ("PASS" if ok4 else "FAIL"))
        for b in inside_bad:
            print("        defender not inside:", b)
        for b in outside_bad:
            print("        attacker inside footprint:", b)
        if not ok4:
            failures += 1

        print("  validation field: %s" % json.dumps(r["validation"]))
        print("  events: %d kills, %d plant, %d other; gadgets: %d"
              % (len(kills),
                 sum(1 for e in r["events"] if e["type"] == "plant"),
                 sum(1 for e in r["events"] if e["type"] not in ("kill", "plant")),
                 len(r["gadgets"])))
        for e in r["events"]:
            print("     %6.2f %5s %-9s %-14s -> %-14s d=%s err=%s"
                  % (e["t"], e["clock"], e["phase"] + "/" + e["type"],
                     e["killer"], e["victim"], e["distance"],
                     e["killerHeadingErrorDeg"]))

    print()
    print("=" * 78)
    if failures:
        print("RESULT: %d check(s) failed" % failures)
    else:
        print("RESULT: all section-6 acceptance checks pass")
    print("=" * 78)
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
