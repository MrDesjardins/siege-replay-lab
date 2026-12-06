"""Tier A aim demo: real replay -> kill-anchored engagements -> aim store -> report + 3D page.

Usage:
    python aim_demo.py "<MatchReplay match folder>" [--player NAME] [--db out/aim.sqlite]

This is a test harness for docs/AIM_ANALYSIS_PLAN.md, not the final WP2.1/WP3.1 code:
* engagements are kill-anchored only (no proximity-only contacts yet);
* tracks are the 5 Hz native tracks, so timing metrics (time-to-align, flick) are
  reported as None with a reason instead of being guessed;
* this 5 Hz demo only plots horizontal placement. Use the Aim workspace for
  pitch from supported full-rate tracks and estimated vertical placement.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import aim_engine
import aim_stats
import native_tracks
from aim_store import AimStore

HERE = Path(__file__).resolve().parent
HEAD_WIDTH_M = 0.25
MAX_SAMPLE_GAP_S = 0.25  # 5 Hz track: accept the nearest heading within 250 ms
METRIC_VERSION = "aim_demo/1"


def _bands(distance: float | None) -> str | None:
    if distance is None:
        return None
    for hi, label in ((5, "0-5 m"), (10, "5-10 m"), (20, "10-20 m"), (40, "20-40 m")):
        if distance < hi:
            return label
    return "40+ m"


def _sample_at(track: list[list[float]], t: float) -> list[float] | None:
    best = None
    for s in track:
        if s[0] <= t + 1e-6:
            best = s
        else:
            break
    if best is None or t - best[0] > MAX_SAMPLE_GAP_S:
        return None
    return best


def _heading_at(track, t):
    """Nearest sample with a heading at or before t, within the gap limit."""
    for s in reversed([s for s in track if s[0] <= t + 1e-6]):
        if t - s[0] > MAX_SAMPLE_GAP_S:
            return None
        if s[4] is not None:
            return s
    return None


def _signed_error(me: list[float], other_xy: tuple[float, float]) -> float:
    """Signed horizontal error (deg), same convention as docs/AIM_API.md:
    positive = crosshair RIGHT of the target, negative = LEFT."""
    return aim_engine.horizontal_error(me[1], me[2], me[4], other_xy[0], other_xy[1])


def _speed(track, t, window=0.4):
    pts = [s for s in track if t - window - 1e-6 <= s[0] <= t + 1e-6]
    if len(pts) < 2 or pts[-1][0] - pts[0][0] <= 0:
        return None
    a, b = pts[0], pts[-1]
    return math.hypot(b[1] - a[1], b[2] - a[2]) / (b[0] - a[0])


def _min_abs_error_before(track, other_track, t, window=2.0):
    errs = []
    for s in track:
        if t - window <= s[0] <= t and s[4] is not None:
            o = _sample_at(other_track, s[0])
            if o:
                errs.append(abs(_signed_error(s, (o[1], o[2]))))
    return min(errs) if errs else None


def build_engagements(payload: dict) -> tuple[list[dict], list[dict]]:
    floors = payload["bounds"]["floors"]
    engagements, rounds = [], []
    for rnd in payload["rounds"]:
        ops = {p["name"]: p for p in rnd["players"]}
        rounds.append({"round_no": rnd["number"], "site": rnd.get("site"), "won": None, "side_of_player": None})
        for ev in rnd["events"]:
            if ev.get("type") != "kill" or not ev.get("killer") or not ev.get("victim"):
                continue
            t = ev["t"]
            for player, enemy, outcome in ((ev["killer"], ev["victim"], "won"), (ev["victim"], ev["killer"], "lost")):
                if player == enemy or player not in ops or enemy not in ops:
                    continue
                if ops[player]["team"] == ops[enemy]["team"]:
                    continue  # team kill: not an aim duel
                tr, otr = rnd["tracks"].get(player, []), rnd["tracks"].get(enemy, [])
                # The kill-feed packet trails the death by up to ~2 s, and the victim's track stops at
                # death. Anchor on the victim's last tracked moment when it is within 2 s of the packet.
                vtrack = otr if outcome == "won" else tr
                last = [s[0] for s in vtrack if s[0] <= t + 0.1]
                probe_t = last[-1] if last and t - last[-1] <= 2.0 else t
                me, them = _heading_at(tr, probe_t), _sample_at(otr, probe_t)
                metrics: dict[str, Any] = {}
                reasons: dict[str, str] = {}
                dist = ev.get("distance")
                if me and them:
                    err = _signed_error(me, (them[1], them[2]))
                    d = math.hypot(them[1] - me[1], them[2] - me[2])
                    metrics["horizontal_error_deg"] = round(err, 2)
                    metrics["horizontal_error_head"] = round(math.tan(math.radians(err)) * d / HEAD_WIDTH_M, 2) if abs(err) < 80 else None
                    metrics["abs_horizontal_error_deg"] = round(abs(err), 2)
                    dist = dist or round(d, 2)
                else:
                    reasons["horizontal_error_deg"] = (
                        "no position for one player near the kill" if not them or not _sample_at(tr, probe_t)
                        else "no yaw sample within 250 ms (position-only records)")
                metrics["min_abs_error_2s_deg"] = _min_abs_error_before(tr, otr, probe_t)
                if outcome == "lost":
                    e = metrics.get("abs_horizontal_error_deg")
                    metrics["facing_killer"] = None if e is None else e <= 30
                sp = _speed(tr, probe_t)
                metrics["speed_mps"] = None if sp is None else round(sp, 2)
                metrics["motion"] = None if sp is None else ("moving" if sp > 1.5 else "slow" if sp > 0.4 else "planted")
                metrics["time_to_align_ms"] = None
                reasons["time_to_align_ms"] = "needs ~27 Hz yaw; demo uses 5 Hz tracks"
                metrics["distance_band"] = _bands(dist)
                metrics["reasons"] = reasons
                pz = them and me and (me[3], them[3])
                if pz:
                    fp, fe = native_tracks.floor_for_z(pz[0], floors), native_tracks.floor_for_z(pz[1], floors)
                    names = [f["name"] for f in floors]
                    elev = "same floor" if fp == fe else ("above" if names.index(fp) > names.index(fe) else "below") if fp in names and fe in names else None
                else:
                    elev = None
                window = [s for s in tr if probe_t - 4 <= s[0] <= t + 0.5]
                owindow = [s for s in otr if probe_t - 4 <= s[0] <= t + 0.5]
                engagements.append({
                    "round_no": rnd["number"], "player": player, "enemy": enemy,
                    "t_start": round(t - 3, 2), "t_end": t, "outcome": outcome,
                    "confidence": "kill_anchored", "role": None,
                    "distance_m": dist, "elevation_rel": elev,
                    "player_op": ops[player]["operator"], "enemy_op": ops[enemy]["operator"],
                    "player_weapon": None, "enemy_weapon": None, "player_stance": None, "enemy_stance": None,
                    "phase": ev.get("phase"), "headshot": ev.get("headshot") if outcome == "won" else None,
                    "extractor_version": payload.get("extractor"), "metric_version": METRIC_VERSION,
                    "metrics": metrics,
                    "samples": {"player": window, "enemy": owindow, "kill_t": probe_t, "packet_t": t, "clock": ev.get("clock"),
                                "player_side": ops[player]["side"], "enemy_side": ops[enemy]["side"]},
                })
    return engagements, rounds


def _fmt(v, nd=1, suffix=""):
    return "—" if v is None else f"{v:.{nd}f}{suffix}"


def report(store: AimStore, player: str, match_id: str) -> str:
    rows = store.query_engagements(player)
    lines = [f"# Aim report: {player}", ""]
    lines.append(f"Match {match_id}: {len(rows)} kill-anchored engagements (Tier A: horizontal only).")
    lines.append("")
    lines.append("| Rnd | Clock | vs | Result | Dist | Floor | Aim error (°) | Head-widths | Best in 2 s (°) | Motion | HS |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|")
    for r in sorted(rows, key=lambda r: (r["round_no"], r["t_end"])):
        m = r["metrics"]
        lines.append(
            f"| {r['round_no']} | {r['metrics'].get('clock') or ''} | {r['enemy']} ({r['enemy_op']}) | {r['outcome']} | "
            f"{_fmt(r['distance_m'])} m | {r['elevation_rel'] or '—'} | {_fmt(m.get('horizontal_error_deg'))} | "
            f"{_fmt(m.get('horizontal_error_head'))} | {_fmt(m.get('min_abs_error_2s_deg'))} | {m.get('motion') or '—'} | "
            f"{'yes' if r['headshot'] else ('no' if r['headshot'] is False else '—')} |"
        )
    won = [r for r in rows if r["outcome"] == "won"]
    deaths = [r for r in rows if r["outcome"] == "lost"]
    lines += ["", "## Rates (with 90% intervals)"]
    wr = aim_stats.rate_interval(len(won), len(rows))
    known = [r for r in won if r["headshot"] is not None]
    hs = aim_stats.rate_interval(sum(bool(r["headshot"]) for r in known), len(known))
    fk = [r["metrics"].get("facing_killer") for r in deaths if r["metrics"].get("facing_killer") is not None]
    lines.append(f"- Duel win rate: {len(won)}/{len(rows)} (estimate {_fmt(100*wr['mean'],0,'%')}, 90% interval [{_fmt(100*wr['lo'],0)}–{_fmt(100*wr['hi'],0)}%])")
    lines.append(f"- Headshots: {hs['successes']}/{len(known)} known flags ({len(won)} total kills)" +
                 (f" (estimate {_fmt(100*hs['mean'],0,'%')}, 90% interval [{_fmt(100*hs['lo'],0)}–{_fmt(100*hs['hi'],0)}%])"
                  if known else ""))
    if fk:
        fr = aim_stats.rate_interval(sum(fk), len(fk))
        lines.append(f"- Facing the killer (≤30°) at death: {sum(fk)}/{len(fk)} (estimate {_fmt(100*fr['mean'],0,'%')}, 90% interval [{_fmt(100*fr['lo'],0)}–{_fmt(100*fr['hi'],0)}%])")
    hv = [r["metrics"].get("horizontal_error_head") for r in rows]
    bv = aim_stats.bias_verdict(hv, axis="horizontal")
    lines += ["", "## Horizontal bias", f"- Verdict: **{bv['verdict']}** — {bv.get('reason','')}"]
    lines += ["", "## Weakest contexts (needs n ≥ 10 per group)"]
    weak = aim_stats.weakness_ranking(rows, group_keys=("distance_band", "elevation_rel", "enemy_op", "motion"), min_n=10)
    lines += [f"- {w}" for w in weak] or ["- Not enough engagements yet: one match is too small. Import more matches."]
    lines += ["", "This 5 Hz demo does not measure vertical aim. Use Aim for full-rate pitch where available; stance, weapon, and shots/hits are not verified."]
    return "\n".join(lines)


def write_viewer(payload: dict, engagements: list[dict], player: str, path: Path) -> None:
    data = {
        "player": player,
        "floors": payload["bounds"]["floors"],
        "bounds": {"x": payload["bounds"]["x"], "y": payload["bounds"]["y"]},
        "engagements": [
            {k: e[k] for k in ("round_no", "player", "enemy", "outcome", "distance_m", "elevation_rel",
                               "player_op", "enemy_op", "headshot", "metrics", "samples")}
            for e in engagements if player in (e["player"],)
        ],
    }
    template = (HERE / "research" / "aim_viewer_template.html").read_text(encoding="utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    script_json = (json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
                   .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    path.write_text(template.replace("/*__DATA__*/null", script_json), encoding="utf-8")


def main() -> None:
    import sys
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("match_dir")
    ap.add_argument("--player", help="defaults to the recording player")
    ap.add_argument("--db", default=str(HERE / "out" / "aim.sqlite"))
    ap.add_argument("--no-open", action="store_true", help="do not open the 3D viewer in the browser")
    ap.add_argument("--dissect", help="r6-dissect match.json (default out/<match>/match.json)")
    args = ap.parse_args()

    match_dir = Path(args.match_dir)
    name = match_dir.name
    dissect = Path(args.dissect) if args.dissect else HERE / "out" / name / "match.json"
    rj = json.loads(dissect.read_text(encoding="utf-8"))
    rj = rj["rounds"] if isinstance(rj, dict) else rj
    payload = native_tracks.build_payload(match_dir, rj, match_id=name)
    player = args.player or payload["match"]["recordingPlayer"]

    engagements, rounds = build_engagements(payload)
    for e in engagements:
        e["metrics"]["clock"] = e["samples"]["clock"]
    store = AimStore(args.db)
    store.import_match(
        {"match_id": name, "map": payload["match"].get("map"), "game_version": payload["match"].get("version"),
         "recording_player": payload["match"].get("recordingPlayer")},
        rounds, engagements,
    )
    # surface the HUD clock in the table
    text = report(store, player, name).replace("| {r['metrics'].get('clock') or ''} |", "")
    for r in store.query_engagements(player):
        pass
    out_dir = HERE / "out" / "aim"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{name}-{player}.md").write_text(text, encoding="utf-8")
    viewer = out_dir / f"{name}-{player}.html"
    write_viewer(payload, engagements, player, viewer)
    store.close()
    print(text)
    if not args.no_open:
        import webbrowser
        webbrowser.open(viewer.resolve().as_uri())
    print(f"\nReport: {out_dir / f'{name}-{player}.md'}\n3D viewer: {viewer}\nDatabase: {args.db}")


if __name__ == "__main__":
    main()
