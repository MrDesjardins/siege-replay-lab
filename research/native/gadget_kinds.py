"""B4 statistics from a ``setup_scan`` file: kind signatures against operator rosters. Research only.

    python -m research.native.gadget_kinds out/gadgets/scan2.jsonl > out/gadgets/kinds.json

Reads counts only (no names, paths or keys). The external claymore list in
``gadget_loadouts.json`` is a recollection, not a fetched source; every number
here is consistency with it, never accuracy.
"""
import json
from collections import Counter, defaultdict
from pathlib import Path
import sys

from . import gadget_evidence as ge

LOADOUTS = json.loads((Path(__file__).with_name("gadget_loadouts.json")).read_text(encoding="utf8"))
norm = ge.normalized
CLAYMORE = {norm(n) for n in LOADOUTS["claymore"]["operators"]}
CLAYMORE_LAYOUT = "c01f.46.cc00"


def load(path):
    with open(path, encoding="utf8") as f:
        header = json.loads(f.readline())
        return header, [row for row in map(json.loads, f) if "error" not in row]


def conflict(player):
    return bool(player["role"]) and player["role"] != norm(player["op"] or "")


def role_vs_parser(rows):
    """How often the parser operator and the header role differ, by side and build."""
    table = Counter()
    for r in rows:
        for p in r["players"]:
            table[(r["source"], p["side"], "differs" if conflict(p) else "same")] += 1
    return {"/".join(map(str, k)): v for k, v in sorted(table.items(), key=str)}


def exclusive_calibration(rows):
    """In slots where the labels differ, which label names the operator of a one-operator layout?"""
    expected = {k: norm(v[0]) for k, v in ge.RULES.items() if v[0]}
    out = Counter()
    for r in rows:
        for h in r["hits"]:
            base = h["sig"].split("/")[0]
            if base not in expected or not h["ph"]:
                continue
            p = r["players"][h["slot"]]
            key = "differs" if conflict(p) else "same"
            out[(key, "links")] += 1
            out[(key, "parser operator is the layout's operator")] += norm(p["op"] or "") == expected[base]
            out[(key, "header role is the layout's operator")] += p["role"] == expected[base]
    return {"/".join(k): v for k, v in sorted(out.items())}


def claymore_consistency(rows):
    out = Counter()
    base = Counter()
    for r in rows:
        for p in r["players"]:
            if p["side"] == "A":
                key = "differs" if conflict(p) else "same"
                base[(key, "attacker slots")] += 1
                base[(key, "parser operator in claymore list")] += norm(p["op"] or "") in CLAYMORE
                base[(key, "header role in claymore list")] += p["role"] in CLAYMORE
        for h in r["hits"]:
            if h["sig"] != CLAYMORE_LAYOUT + "/c003.47" or not h["ph"]:
                continue
            p = r["players"][h["slot"]]
            key = "differs" if conflict(p) else "same"
            out[(key, "claymore-layout links")] += 1
            out[(key, "on an attacker")] += p["side"] == "A"
            out[(key, "parser operator in claymore list")] += norm(p["op"] or "") in CLAYMORE
            out[(key, "header role in claymore list")] += p["role"] in CLAYMORE
    flat = lambda c: {"/".join(k): v for k, v in sorted(c.items())}  # noqa: E731
    return dict(links=flat(out), allAttackerSlots=flat(base))


def claymore_presence(rows):
    """Rounds with the layout and no listed operator on the roster, and the reverse."""
    out = Counter()
    for r in rows:
        listed = any(p["role"] in CLAYMORE or norm(p["op"] or "") in CLAYMORE for p in r["players"] if p["side"] == "A")
        seen = any(h["sig"] == CLAYMORE_LAYOUT and h["placeholder"] for h in r["handles"])
        out[("layout present" if seen else "layout absent", "claymore operator on roster" if listed else "none on roster")] += 1
    return {"/".join(k): v for k, v in sorted(out.items())}


def new_layouts(rows, minimum_rounds=1):
    """One-operator concentration for layouts that have no rule, by header role, per source."""
    stat = defaultdict(lambda: dict(rounds=Counter(), roleLinks=defaultdict(Counter), absent=Counter()))
    for r in rows:
        roster = {p["role"] for p in r["players"] if p["role"]} | {norm(p["op"] or "") for p in r["players"]}
        seen = set()
        for h in r["handles"]:
            if not h["placeholder"]:
                continue
            s = stat[h["sig"]]
            if h["sig"] not in seen:
                seen.add(h["sig"])
                s["rounds"][r["source"]] += 1
            if h["ref"] not in (None, -1):
                p = r["players"][h["ref"]]
                s["roleLinks"][r["source"]][p["role"] or norm(p["op"] or "")] += 1
    out = []
    for sig, s in stat.items():
        if sig in ge.RULES or "?" in sig.split(".")[-1]:
            continue
        league, local = s["roleLinks"]["league"], s["roleLinks"]["local"]
        if not league:
            continue
        role, n = league.most_common(1)[0]
        total = sum(league.values())
        out.append(dict(layout=sig, leagueRounds=s["rounds"]["league"], localRounds=s["rounds"]["local"], topRole=role,
                        leagueShare=round(n / total, 3), leagueLinks=total, localLinksSameRole=local.get(role, 0),
                        localLinks=sum(local.values())))
    return sorted(out, key=lambda x: -x["leagueRounds"])


def stationary(rows):
    out = Counter()
    for r in rows:
        stat = [t for t in r["tracks"] if t["range"] < 1.5]
        out["rounds"] += 1
        out["tracks (10+ samples)"] += len(r["tracks"])
        out["stationary tracks"] += len(stat)
        out["stationary with a descriptor owner"] += sum(t["owner"] is not None for t in stat)
        out["stationary owned within 1.5 m of a pawn"] += sum(t["owner"] is not None and t["nearestPawn"] is not None
                                                              and t["nearestPawn"] < 1.5 for t in stat)
        out["rounds with a stationary owned track"] += any(t["owner"] is not None for t in stat)
    return dict(out)


def main(path):
    header, rows = load(path)
    league = [r for r in rows if r["source"] == "league"]
    print(json.dumps(dict(
        files=dict(all=len(rows), league=len(league), local=len(rows) - len(league)),
        roleVsParser=role_vs_parser(rows), exclusiveCalibration=exclusive_calibration(rows),
        claymore=claymore_consistency(rows), claymorePresence=claymore_presence(rows),
        newLayouts=new_layouts(rows), stationary=stationary(rows)), indent=1))


if __name__ == "__main__":
    main(sys.argv[1])
