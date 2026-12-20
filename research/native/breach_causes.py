"""Research tool: what made the hole in each wall a player walked through?

For every saved local round on a fitted map this scans two kinds of wall use:

* a **passage**: one player's 5 Hz track crosses a drawn wall panel, using the
  traversal rules of the recap's ``crossingEstimates``
  (``ui/src/roundRecap/destruction.ts``), mirrored in :func:`passages_through`;
* a **shot cluster**: three or more shots by one owner within 0.9 s whose
  heading ray hits the same breakable panel within 4 m.

For each it lists the object lifetimes (any inventory layout, not just the
shipped breach families) seen near that wall point, and aggregates by layout,
operator and map. Passages through a breakable panel with no observed object are
listed as unexplained, split into panels that were already open, solid-wall
passages and the rest.

Stage 1 (``scan``) decodes a round once with the shipped ``process_round`` and
writes ``out/breach-causes/scans/<stem>.json``. Stage 2 (``analyze``) reads
those scans and the published ``research/map3d/<slug>.json`` and writes JSON
lines. Nothing here changes a cache or the shipped decoder; times are fitted
elapsed seconds and an object's record time is never a detonation time. See
docs/research/GADGET_DISCOVERY.md, "Wall passage cause scan".

    python -m research.native.breach_causes scan  [--replays DIR] [--match MATCH] [--force]
    python -m research.native.breach_causes analyze
"""
import argparse
import json
import math
import struct
import sys
from collections import Counter, defaultdict
from pathlib import Path

from . import extract, gadget_evidence, scene_probe

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "out" / "breach-causes"
SCANS = OUT / "scans"
DEFAULT_REPLAYS = Path(r"C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games"
                       r"\Tom Clancy's Rainbow Six Siege X\MatchReplay")
HEADER_DIRS = (ROOT / "out" / "raw_local", OUT / "headers")
SCHEMA = "breach-causes-scan/2"
MAPS_DIR = ROOT / "research" / "map3d"

INVENTORY_KINDS = (b"\xc0\x1f", b"\xe0\x1f", b"\xf0\x1f")
# Roster ids are searched only in WORLD_POINT_KINDS records of layout handles.
MAX_POINTS = 48

# --- traversal rules (mirror of destruction.ts crossingEstimates) -------------
MAX_SAMPLE_GAP = .32
MAX_SPAN = 1.2
MAX_SPEED = 6.5
END_MARGIN = .65
EDGE_MARGIN = .25
MIN_PANEL = 1.5
Z_SPAN = .32
FLOOR_TOLERANCE = .5
LANE_NEAR = .4


def wall_axis(wall):
    ax, ay = wall["a"]
    dx, dy = wall["b"][0] - ax, wall["b"][1] - ay
    length = math.hypot(dx, dy)
    return length, dx / (length or 1), dy / (length or 1)


def rendered_thickness(wall):
    """``renderedWallThickness`` of destruction.ts."""
    return max(.08, float(wall.get("thickness") or 0))


OWNER_PREV = {
    # kind -> (offset rule, allowed byte before the u64). The byte before the
    # field is a type tag: 2 on the throw forms, 6 on the Clubhouse e500 form,
    # 10 and 14 on others. Values are tallied per layout in the report.
    "c003": (39, (2, 6, 10, 14)),
    "e003": (39, (2, 6, 10, 14)),
}


def owner_key_ok(kind, length, offset, prev):
    """Is a roster id at ``offset`` of a ``kind.length`` record an owner field?

    Pure helper for the tallies: the existing ``gadget_evidence.reference_offset``
    forms plus the ``c003``/``e003`` forms with another type byte and the
    ``c007``/``e007`` forms whose id sits at offset 40 after a 6 or 10.
    """
    if kind in OWNER_PREV and 47 <= length <= 100:
        at, allowed = OWNER_PREV[kind]
        return offset == at and prev in allowed
    if kind in ("c007", "e007") and 48 <= length <= 100:
        return ((offset == length - 13 and prev == 14 and length >= 53) or
                (offset == length - 8 and prev == 2) or (offset == 40 and prev in (6, 10)))
    return False


def owner_offset(r):
    """Offset of the owner's roster id in a position record, or ``None``."""
    kind = r[4:6].hex()
    for offset in (39, 40, len(r) - 13, len(r) - 8):
        if 7 <= offset <= len(r) - 8 and owner_key_ok(kind, len(r), offset, r[offset - 1]):
            return offset
    return None


def _traversals(track, wall, floor, *, margin, dead_at, flag_index):
    length, ux, uy = wall_axis(wall)
    x, y = wall["a"]
    clears = max(.38, rendered_thickness(wall) / 2 + .18)
    zlo, zhi = floor["zBand"]
    base = floor["zBase"]
    pad, face = (.35, .55) if margin == .65 else (.2, .2)
    found = []
    start, previous, along, cross_t = -1, 0.0, None, None
    for i, row in enumerate(track):
        t, px, py, z = row[0], row[1], row[2], row[3]
        if t > dead_at:
            break
        held = len(row) > flag_index and row[flag_index] == "held"
        if (not all(isinstance(v, (int, float)) and math.isfinite(v) for v in (t, px, py, z)) or t < 0
                or held or z < zlo or z >= zhi or abs(z - base) > FLOOR_TOLERANCE):
            start = -1
            continue
        d = (py - y) * ux - (px - x) * uy
        u = (px - x) * ux + (py - y) * uy
        inside = pad <= u <= length - pad
        if abs(d) > 2 or u < 0 or u > length or (not inside and abs(d) < clears):
            start = -1
            continue
        if start >= 0:
            pt, ax, ay = track[i - 1][0], track[i - 1][1], track[i - 1][2]
            if (t - pt > MAX_SAMPLE_GAP or t <= pt or t - track[start][0] > MAX_SPAN + 1e-6
                    or abs(z - track[start][3]) > Z_SPAN
                    or math.hypot(px - ax, py - ay) > MAX_SPEED * (t - pt) + .03):
                start = -1
        if start >= 0 and previous * d <= 0 and d != previous:
            ax, ay = track[i - 1][1], track[i - 1][2]
            before = (ax - x) * ux + (ay - y) * uy
            fraction = previous / (previous - d)
            along = before + (u - before) * fraction
            cross_t = track[i - 1][0] + (t - track[i - 1][0]) * fraction
        if abs(d) >= clears:
            if start >= 0 and along is not None and margin <= along <= length - margin:
                sx, sy = track[start][1], track[start][2]
                if ((sy - y) * ux - (sx - x) * uy) * d < 0:
                    direction = 1 if d > 0 else -1
                    if inside and _through_strip(track, start, i, wall, along, direction, face):
                        found.append(dict(began=track[start][0], exit=t, time=cross_t, along=along,
                                          direction=direction, x=x + ux * along, y=y + uy * along))
            start = i if inside else -1
            along = None
        previous = d
    return found


def passages_through(track, wall, floor, *, dead_at=math.inf, full=False):
    """Traversals of one wall panel by one 5 Hz track, with the UI's rules.

    ``track`` rows are ``[t, x, y, z, heading, flag?]``; a ``held`` flag marks a
    repeated last position and is never evidence. A traversal needs a continuous
    same-floor run (sample gaps <= 0.32 s, <= 1.2 s overall, speed <= 6.5 m/s),
    a crossing inside the panel, a sign change of the perpendicular distance
    beyond the rendered half thickness plus 0.18 m, and a path that stays inside
    the panel strip (``throughPanel``).

    ``tier`` is ``clean`` when the crossing is >= 0.65 m from both panel ends
    (``destruction.ts``: the only kind the recap accepts) and ``edge`` when it
    is >= 0.25 m from an end. An edge crossing can be a person turning round a
    door jamb, so it is kept apart in every table. ``time`` is the interpolated
    moment the centre line was crossed and ``began`` the start of the clean run.
    """
    length = wall_axis(wall)[0]
    if not length >= MIN_PANEL:
        return []
    flag_index = 6 if full else 5
    clean = _traversals(track, wall, floor, margin=END_MARGIN, dead_at=dead_at, flag_index=flag_index)
    edge = _traversals(track, wall, floor, margin=EDGE_MARGIN, dead_at=dead_at, flag_index=flag_index)
    out = [dict(p, tier="clean") for p in clean]
    for p in edge:
        if not any(abs(p["time"] - q["time"]) < .15 and p["direction"] == q["direction"] for q in clean):
            out.append(dict(p, tier="edge"))
    return sorted(out, key=lambda p: p["time"])


def _through_strip(track, start, end, wall, along, direction, end_pad=.55):
    """Port of ``throughPanel``: the whole path stays inside the panel strip."""
    length, ux, uy = wall_axis(wall)
    x, y = wall["a"]
    depth = rendered_thickness(wall) / 2 + .12
    observed, furthest = False, -math.inf
    previous_d = previous_u = 0.0
    for i in range(start, end + 1):
        px, py = track[i][1], track[i][2]
        d = direction * ((py - y) * ux - (px - x) * uy)
        u = (px - x) * ux + (py - y) * uy
        if d < furthest - .10:
            return False
        furthest = max(furthest, d)
        if start < i < end and abs(d) <= depth + .1:
            observed = True
        if i > start and min(previous_d, d) <= depth and max(previous_d, d) >= -depth:
            for face in (-depth, depth):
                tt = (0 if face < 0 else 1) if d == previous_d else max(0, min(1, (face - previous_d) / (d - previous_d)))
                at = previous_u + (u - previous_u) * tt
                if at < end_pad or at > length - end_pad or abs(at - along) > .42:
                    return False
        previous_d, previous_u = d, u
    return observed


def ray_panel(walls, x, y, heading, rng=4.0):
    """First wall surface hit by a heading ray (plan view) within ``rng`` m.

    ``walls`` carry ``kind`` and may include windows (kind ``window``). Returns
    ``(wall, along, distance)`` or ``None``. Unlike the UI's ``actionTarget`` this
    has no incidence, height, pitch or +/-3 degree side-ray gates: a cluster is
    only a hint about where the player looked.
    """
    a = math.radians(heading)
    dx, dy = math.cos(a), math.sin(a)
    best = None
    for wall in walls:
        length, ux, uy = wall_axis(wall)
        cross = dx * uy - dy * ux
        if length < 1e-6 or abs(cross) < 1e-6:
            continue
        ax, ay = wall["a"][0] - x, wall["a"][1] - y
        t = (ax * uy - ay * ux) / cross
        along = (ax * dy - ay * dx) / cross
        if t <= .05 or t > rng or along < 0 or along > length:
            continue
        if best is None or t < best[2]:
            best = (wall, along, t)
    return best


def shot_clusters(shots, walls, floors, alive):
    """>= 3 shots by one owner within 0.9 s whose rays hit one soft panel < 4 m.

    ``walls`` maps floor name -> list of surfaces (soft, solid and windows).
    A shot's ray is cast only against its own floor. A sustained spray at one
    lane is one cluster, emitted at its third shot; it ends when the owner
    shoots another lane or stops for more than 0.9 s. A cluster is evidence of
    aim at a panel, never that the panel was shot through.
    """
    clusters = []
    state = {}
    for shot in sorted(shots, key=lambda s: s["time"]):
        owner, t = shot.get("owner"), shot.get("time")
        heading = shot.get("heading")
        if owner is None or heading is None or t is None or not alive(owner, t):
            state.pop(owner, None)
            continue
        floor = floor_at(floors, shot["z"])
        hit = ray_panel(walls[floor["name"]], shot["x"], shot["y"], heading) if floor else None
        if hit is None or hit[0].get("kind") != "breakable" or hit[0].get("length", 9) < MIN_PANEL:
            state.pop(owner, None)
            continue
        wall, along, dist = hit
        group = state.get(owner)
        if group and (group["wall"] is not wall or abs(group["last"]["along"] - along) > .4
                      or t - group["rows"][-1]["time"] > .9):
            group = None
        if group is None:
            group = state[owner] = dict(wall=wall, rows=[], emitted=False, last=None)
        group["rows"].append(dict(time=t, along=along, x=shot["x"], y=shot["y"], z=shot["z"]))
        group["last"] = group["rows"][-1]
        group["rows"] = [r for r in group["rows"] if t - r["time"] <= .9]
        if len(group["rows"]) >= 3 and not group["emitted"]:
            group["emitted"] = True
            rows = group["rows"]
            clusters.append(dict(owner=owner, time=rows[0]["time"], endTime=t, count=len(rows), wall=wall,
                                 along=sum(r["along"] for r in rows) / len(rows), floor=floor["name"],
                                 x=rows[-1]["x"], y=rows[-1]["y"], z=rows[-1]["z"]))
    return clusters


def floor_at(floors, z):
    for floor in floors:
        band = floor.get("zBand")
        if band and band[0] <= z < band[1] and abs(z - floor["zBase"]) <= FLOOR_TOLERANCE:
            return floor
    return None


# --- stage 1: object lifetimes -------------------------------------------------

def object_lifetimes(records, players):
    """Per-handle lifetimes for every inventory layout, in raw ticks.

    The same lifetime rules as ``gadget_evidence.breach_lifecycles`` (creation
    tag after data starts a new lifetime; flagged lifecycle tags or records after
    the terminal tag void it; points only from ``WORLD_POINT_KINDS`` and away
    from the origin), but for every ``c01f/e01f/f01f`` layout. Also tallies, for
    each record kind/length, every offset at which a roster id appears
    (``refs``), so owner fields can be found without assuming one.
    """
    ids = {}
    counts = Counter(p.get("id") for p in players)
    for slot, p in enumerate(players):
        if type(p.get("id")) is int and p["id"] > 0 and counts[p["id"]] == 1:
            ids[struct.pack("<Q", p["id"])] = slot
    id_ints = {struct.unpack("<Q", k)[0] for k in ids}
    life = defaultdict(lambda: dict(layout=None, init=None, points=[], end=None, refs={}, fields=Counter(),
                                    kinds=Counter()))
    generation, invalid = Counter(), set()
    tally = Counter()   # (kind, len, offset, prev byte) -> records with a roster id there
    seen = Counter()    # (kind, len) -> position records seen on layout handles
    for tick, handle, flags, r in records:
        key = (handle, generation[handle])
        if ((flags and r[:4] == extract.FRAME_RECORD_TAGS[1])
                or (r[:4] == extract.FRAME_RECORD_TAGS[3] and (flags or len(r) != 4))):
            invalid.add(key)
            continue
        if flags or len(r) < 4:
            continue
        if r[:4] == extract.FRAME_RECORD_TAGS[1]:
            item = life.get(key)
            if item and (item["points"] or item["end"] is not None or item["layout"]):
                generation[handle] += 1
            continue
        item = life[key]
        if item["end"] is not None:
            invalid.add(key)
        elif r == extract.FRAME_RECORD_TAGS[3]:
            item["end"] = tick
        elif r[:4] == extract.REC_MAGIC and len(r) >= 18:
            kind = r[4:6]
            if kind in INVENTORY_KINDS and len(r) >= 45:
                layout = f"{kind.hex()}.{len(r)}.{gadget_evidence.subtype(r)}"
                if item["layout"] is not None and item["layout"] != layout:
                    invalid.add(key)
                if item["layout"] is None:
                    item["layout"], item["init"] = layout, tick
                continue
            if item["layout"] is None:
                continue
            if kind in gadget_evidence.WORLD_POINT_KINDS:
                xyz = gadget_evidence.point(r)
                if xyz and abs(xyz[0]) + abs(xyz[1]) > .5:
                    item["points"].append((tick, xyz))
                    item["kinds"][f"{kind.hex()}.{len(r)}"] += 1
                    seen[(kind.hex(), len(r))] += 1
                    for idb, slot in ids.items():
                        at = r.find(idb, 6)
                        while at >= 0:
                            tally[(kind.hex(), len(r), at, r[at - 1])] += 1
                            item["refs"].setdefault(f"{kind.hex()}.{len(r)}@{at}/{r[at - 1]}", set()).add(slot)
                            at = r.find(idb, at + 1)
                    offset = owner_offset(r)
                    if offset is not None:
                        item["fields"]["rule"] += 1
                        if r[offset:offset + 8] in ids:
                            item["fields"]["match"] += 1
                        else:
                            item["fields"]["miss"] += 1
                        if struct.unpack_from("<Q", r, offset - 1)[0] in id_ints:
                            item["fields"]["shifted"] += 1
    return life, invalid, tally, seen, ids


def compress_points(points):
    """Keep moving points (> 5 cm) plus first and last; cap at MAX_POINTS."""
    kept = []
    for p in points:
        if not kept or math.dist(kept[-1][1], p[1]) > .05:
            kept.append(p)
    if points and kept[-1] is not points[-1]:
        kept.append(points[-1])
    if len(kept) > MAX_POINTS:
        step = len(kept) / MAX_POINTS
        kept = [kept[int(i * step)] for i in range(MAX_POINTS - 1)] + [kept[-1]]
    return kept


def fitted_round(rec, rj, number):
    """Run the shipped round decode and capture its clock fit."""
    captured = {}
    original = gadget_evidence.markers

    def spy(hits, round_json, fit):
        captured["fit"] = fit
        return original(hits, round_json, fit)

    gadget_evidence.markers = spy
    try:
        result = extract.process_round(str(rec), rj, number, [])
    finally:
        gadget_evidence.markers = original
    return result, captured.get("fit")


def operator_name(player):
    op = player.get("operator")
    return op.get("name") if isinstance(op, dict) else op


def scan_round(rec, rj, number):
    """Decode one round into the compact scan record stage 2 reads."""
    result, fit = fitted_round(rec, rj, number)
    stream = extract.load_stream(str(rec))
    frames = extract.find_frames(stream)
    usable = bool(fit) and gadget_evidence.usable_fit(fit)
    intervals = list(gadget_evidence.supported_intervals(fit)) if usable else []
    a = fit["a"] if fit else None
    b = fit["b"] if fit else None
    sec = lambda tick: round(a * tick + b, 3)
    inside = lambda tick: any(lo <= tick <= hi for lo, hi in intervals)
    players = rj["players"]
    lives, invalid, tally, seen, ids = object_lifetimes(scene_probe.snapshot_records(stream, frames), players)
    objects = []
    for (handle, gen), item in lives.items():
        if not item["layout"] or not item["points"] or (handle, gen) in invalid:
            continue
        pts = compress_points(item["points"])
        timed = usable and inside(pts[0][0])
        objects.append(dict(
            handle=f"{handle:08x}", gen=gen, layout=item["layout"], timed=bool(timed),
            initAt=sec(item["init"]) if timed and item["init"] is not None else None,
            points=[[sec(t) if usable and inside(t) else None, round(p[0], 3), round(p[1], 3), round(p[2], 3)]
                    for t, p in pts],
            firstAt=sec(item["points"][0][0]) if timed else None,
            endAt=sec(item["end"]) if usable and item["end"] is not None and inside(item["end"]) else None,
            kinds=dict(item["kinds"]), fields=dict(item["fields"]),
            refs={k: sorted(v) for k, v in item["refs"].items()}))
    deaths = {e["victim"]: e["t"] for e in result.get("events", [])
              if e.get("type") == "kill" and e.get("victim") and e.get("t") is not None}
    roster = [dict(name=p.get("username"), operator=operator_name(p), team=p.get("teamIndex"),
                   role=p.get("roleName"), id=p.get("id")) for p in players]
    return dict(
        schema=SCHEMA, file=Path(rec).name, number=number,
        map=(rj.get("map") or {}).get("name"), build=rj.get("codeVersion"),
        sides=result.get("sides"), roster=roster, deaths=deaths, duration=result.get("durationSeconds"),
        clock=dict(usable=usable, a=a, b=b), unsupportedFields=result.get("unsupportedFields"),
        tracks=result.get("tracks"), shots=result.get("shotPositions") or [],
        objects=objects,
        ownerTally=[[*k, v] for k, v in tally.items()],
        positionRecords=[[*k, v] for k, v in seen.items()],
        stats=dict(handles=len(lives), invalid=len(invalid), roster=len(ids)))


def header_for(stem):
    for directory in HEADER_DIRS:
        path = directory / f"{stem}.json"
        if path.exists():
            return path
    return None


def local_rounds(replays):
    for match in sorted(p for p in Path(replays).iterdir() if p.is_dir()):
        for rec in sorted(match.glob("*.rec")):
            yield match.name, rec


def cmd_scan(args):
    SCANS.mkdir(parents=True, exist_ok=True)
    skipped = []
    done = 0
    for match, rec in local_rounds(args.replays):
        if args.match and args.match not in match:
            continue
        dst = SCANS / f"{rec.stem}.json"
        if dst.exists() and not args.force:
            done += 1
            continue
        header = header_for(rec.stem)
        if header is None:
            skipped.append((rec.name, "no r6-dissect header (out/raw_local or out/breach-causes/headers)"))
            continue
        rj = json.loads(header.read_text(encoding="utf-8"))
        number = int(rec.stem.rsplit("-R", 1)[1])
        try:
            scan = scan_round(rec, rj, number)
        except Exception as error:  # keep failures visible
            skipped.append((rec.name, repr(error)[:200]))
            print(json.dumps(dict(file=rec.name, error=repr(error)[:200])), flush=True)
            continue
        scan["match"] = match
        dst.write_text(json.dumps(scan, separators=(",", ":"), default=sorted), encoding="utf-8")
        done += 1
        print(f"{rec.stem}: {scan['map']} {len(scan['objects'])} object lifetimes", flush=True)
    (OUT / "scan-skipped.json").write_text(json.dumps(skipped, indent=1), encoding="utf-8")
    print(f"scanned {done}, skipped {len(skipped)}", file=sys.stderr)


# --- stage 2: analysis ---------------------------------------------------------

# Known non-breach families and reinforcement stay in each candidate list but are never ranked as a cause.
NON_CAUSE = ({layout for layout in gadget_evidence.RULES if layout not in gadget_evidence.BREACH_LAYOUTS}
             | {"e01f.50.cf00"})
KNOWN_BREACH = set(gadget_evidence.BREACH_LAYOUTS)
CANDIDATE_RADIUS = 1.5
CANDIDATE_PERP = .5
KNOWN_RADIUS = 3.0
LANE_WIDTH = .55
CONTROLS_PER_LANE = 4
Z_BELOW, Z_ABOVE = .3, 2.6   # object height window relative to the floor's zBase


def map_slug(label):
    import map3d
    return map3d.slug_for_native(label)


def load_map(slug):
    """Published ``map3d/1`` geometry, or ``None`` unless the fit is registered."""
    path = MAPS_DIR / f"{slug}.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    if (doc.get("registration") or {}).get("status") != "fitted":
        return None
    spans = ((doc["registration"].get("passages") or {}).get("spans")) or []
    floors = []
    for f in doc["floors"]:
        if f["name"] == "Roof" or not f.get("zBand"):
            continue   # destruction.ts skips the roof and bandless floors
        walls = [dict(w, length=wall_axis(w)[0], id=f"{f['name']}#{i}") for i, w in enumerate(f["walls"])]
        windows = [dict(w, kind="window", length=wall_axis(w)[0], id=f"{f['name']}!{i}")
                   for i, w in enumerate(f.get("windows") or [])]
        floors.append(dict(name=f["name"], zBase=f["zBase"], zBand=f["zBand"], walls=walls, windows=windows,
                           spans=[sp for sp in spans if sp["floor"] == f["name"]]))
    return dict(slug=slug, floors=floors)


def near(p, q, tol=.05):
    return abs(p[0] - q[0]) <= tol and abs(p[1] - q[1]) <= tol


def published_open(floor, x, y):
    """Is plan point (x, y) inside an interval the map file lists as already open?

    ``registration.passages.spans`` are long pre-partition traces, so their
    endpoints no longer equal any current wall's (0 of 435 spans do). Test the
    point geometrically: within 0.4 m of the span line and inside its ``open``
    interval (along from the span's ``a``) plus 0.3 m.
    """
    for span in floor["spans"]:
        length, ux, uy = wall_axis(span)
        if length < 1e-6:
            continue
        u = (x - span["a"][0]) * ux + (y - span["a"][1]) * uy
        d = (y - span["a"][1]) * ux - (x - span["a"][0]) * uy
        lo, hi = span["open"]
        if abs(d) <= .4 and lo - .3 <= u <= hi + .3:
            return True
    return False


def segment_distance(p, a, b):
    length, ux, uy = wall_axis(dict(a=a, b=b))
    u = max(0, min(length, (p[0] - a[0]) * ux + (p[1] - a[1]) * uy))
    return math.hypot(p[0] - (a[0] + ux * u), p[1] - (a[1] + uy * u))


def wall_frame(wall, x, y):
    """(u along the wall, d across it) of a plan point."""
    length, ux, uy = wall_axis(wall)
    ax, ay = wall["a"]
    return (x - ax) * ux + (y - ay) * uy, (y - ay) * ux - (x - ax) * uy


WEAK_IDS = frozenset()   # roster ids shared by several usernames across the corpus; set by analyze/report


def owner_of(item, roster):
    """Unique roster owner from accepted fields, else why not.

    Like ``gadget_evidence.breach_objects``, an owner whose header ``roleName``
    disagrees with the parser operator (a repick or naming conflict) is dropped
    (``conflict``). A roster id that belongs to several usernames across the
    corpus is a placeholder, not an identity, and never links (``weak``). A
    missing ``roleName`` is kept and flagged ``noRole``.
    """
    slots, other = set(), set()
    for key, found in (item.get("refs") or {}).items():
        kind, rest = key.split(".", 1)
        length, rest = rest.split("@", 1)
        offset, prev = rest.split("/", 1)
        (slots if owner_key_ok(kind, int(length), int(offset), int(prev)) else other).update(found)
    strong = {slot for slot in slots if roster[slot].get("id") not in WEAK_IDS}
    if slots and not strong:
        return dict(weak=sorted(slots))
    if len(strong) == 1:
        slot = next(iter(strong))
        player = roster[slot]
        role = player.get("role")
        if role and gadget_evidence.normalized(role) != gadget_evidence.normalized(player["operator"] or ""):
            return dict(conflict=slot)
        return dict(slot=slot, name=player["name"], operator=player["operator"], team=player["team"],
                    **({} if role else dict(noRole=True)))
    return dict(ambiguous=sorted(strong)) if strong else (dict(unlinkedRefs=sorted(other)) if other else None)


def pos_at(times, track, t, tol=.25):
    from bisect import bisect_left
    i = bisect_left(times, t)
    best = None
    for j in (i - 1, i):
        if 0 <= j < len(track) and abs(track[j][0] - t) <= tol and (best is None or abs(track[j][0] - t) < abs(track[best][0] - t)):
            best = j
    return track[best] if best is not None else None


class Round:
    """One scanned round on a fitted map, ready for passage queries."""

    def __init__(self, scan, game_map):
        self.scan, self.map = scan, game_map
        self.roster = scan["roster"]
        self.sides = scan.get("sides") or {}
        self.deaths = scan.get("deaths") or {}
        self.tracks = {n: t for n, t in (scan.get("tracks") or {}).items() if t}
        self.times = {n: [r[0] for r in t] for n, t in self.tracks.items()}
        self.by_name = {p["name"]: p for p in self.roster}
        self.objects = [o for o in scan["objects"] if o["timed"]]

    def side(self, name):
        player = self.by_name.get(name)
        return self.sides.get(f"team{player['team']}") if player else None

    def alive(self, name, t):
        return t <= self.deaths.get(name, math.inf)

    def floor_for(self, z):
        return floor_at(self.map["floors"], z)

    def candidates(self, floor, wall, x, y, t_limit, *, radius=CANDIDATE_RADIUS):
        """Object lifetimes seen near plan point (x, y) of ``wall`` before ``t_limit``.

        Matches an object when one timed point lies within ``radius`` m (plan),
        within 0.5 m of the wall line, and between ``zBase - 0.3`` and
        ``zBase + 2.6``. An object floor is not assigned by band: a wall-mounted
        charge sits above the 0.5 m tolerance that player poses use.
        """
        zlo, zhi = floor["zBase"] - Z_BELOW, floor["zBase"] + Z_ABOVE
        length = wall["length"]
        rows = []
        for o in self.objects:
            if o["firstAt"] is None or o["firstAt"] > t_limit:
                continue
            best = None
            for t, px, py, pz in o["points"]:
                if t is None or t > t_limit or not zlo <= pz <= zhi:
                    continue
                dist = math.hypot(px - x, py - y)
                if dist > radius:
                    continue
                u, d = wall_frame(wall, px, py)
                if abs(d) > CANDIDATE_PERP or u < -CANDIDATE_PERP or u > length + CANDIDATE_PERP:
                    continue
                if best is None or dist < best[0]:
                    best = (dist, t, px, py, pz, d)
            if best:
                rows.append((best, o))
        return rows

    def dwell(self, floor, x, y, before, window=10.0, radius=1.0):
        """Longest time one player stood within ``radius`` m of a point in the
        ``window`` s before ``before`` (5 Hz rows, so 0.2 s each). A doorway is
        walked straight through; a hole opened with a weapon or melee needs
        someone to stand and work at it. Returns ``(seconds, name)``."""
        best = (0.0, None)
        for name, track in self.tracks.items():
            n = sum(1 for r in track if before - window <= r[0] < before and floor["zBand"][0] <= r[3] < floor["zBand"][1]
                    and abs(r[3] - floor["zBase"]) <= FLOOR_TOLERANCE and not (len(r) > 5 and r[5] == "held")
                    and math.hypot(r[1] - x, r[2] - y) <= radius)
            if n * .2 > best[0]:
                best = (round(n * .2, 1), name)
        return best

    def describe(self, best, o):
        dist, seen, px, py, pz, d = best
        owner = owner_of(o, self.roster)
        row = dict(layout=o["layout"], handle=o["handle"], dist=round(dist, 2), perp=round(d, 2),
                   z=round(pz, 2), seenAt=seen, firstAt=o["firstAt"], lastAt=o["points"][-1][0],
                   endAt=o["endAt"], x=round(px, 2), y=round(py, 2),
                   nonCause=o["layout"] in NON_CAUSE)
        if owner and "slot" in owner:
            row.update(owner=owner["name"], ownerOperator=owner["operator"],
                       ownerSide=self.sides.get(f"team{owner['team']}"))
        elif owner:
            row["ownerNote"] = owner
        if "owner" not in row:
            row["nearby"] = self.nearby(px, py, seen, pz)
        return row

    def nearby(self, x, y, t, z, radius=6.0):
        """Operators of alive players within ``radius`` m of a point at ``t``."""
        found = []
        for name, track in self.tracks.items():
            if not self.alive(name, t):
                continue
            row = pos_at(self.times[name], track, t)
            if row and abs(row[3] - z) < 3.5 and math.hypot(row[1] - x, row[2] - y) <= radius:
                found.append(f"{self.by_name[name]['operator']}({(self.side(name) or '?')[:1]})")
        return sorted(found)


def lane_key(items, along):
    for index, lane in enumerate(items):
        if abs(lane - along) <= LANE_WIDTH:
            return index
    items.append(along)
    return len(items) - 1


def analyze_round(scan, game_map, rng):
    rnd = Round(scan, game_map)
    meta = dict(match=scan["match"], round=scan["number"], map=scan["map"], slug=game_map["slug"], build=scan["build"])
    passages, clusters, controls = [], [], []
    lanes = defaultdict(list)       # wall id -> lane centres
    by_floor_panels = defaultdict(list)
    for floor in game_map["floors"]:
        for wall in floor["walls"]:
            if wall["length"] >= MIN_PANEL:
                by_floor_panels[floor["name"]].append(wall)
        for name, track in rnd.tracks.items():
            dead = rnd.deaths.get(name, math.inf)
            rows = [r for r in track if floor["zBand"][0] <= r[3] < floor["zBand"][1] and abs(r[3] - floor["zBase"]) <= FLOOR_TOLERANCE]
            if not rows:
                continue
            for wall in by_floor_panels[floor["name"]]:
                ax, ay = wall["a"]
                bx, by = wall["b"]
                lo_x, hi_x = min(ax, bx) - 2.2, max(ax, bx) + 2.2
                lo_y, hi_y = min(ay, by) - 2.2, max(ay, by) + 2.2
                if not any(lo_x <= r[1] <= hi_x and lo_y <= r[2] <= hi_y for r in rows):
                    continue
                for p in passages_through(track, wall, floor, dead_at=dead):
                    lane = lane_key(lanes[wall["id"]], p["along"])
                    passages.append(dict(
                        kind="passage", **meta, floor=floor["name"], zBase=floor["zBase"], wall=wall["id"], wallKind=wall["kind"],
                        a=wall["a"], b=wall["b"], thickness=wall["thickness"], length=round(wall["length"], 2),
                        tier=p["tier"], player=name, operator=rnd.by_name[name]["operator"], side=rnd.side(name),
                        time=round(p["time"], 2), began=round(p["began"], 2), x=round(p["x"], 2), y=round(p["y"], 2),
                        along=round(p["along"], 2), direction=p["direction"], lane=lane,
                        publishedOpen=published_open(floor, p["x"], p["y"]),
                        window=any(segment_distance((p["x"], p["y"]), w["a"], w["b"]) <= .3 for w in floor["windows"]),
                        _floor=floor, _wall=wall))
    passages.sort(key=lambda p: p["time"])
    firsts = {}
    for p in passages:
        key = (p["wall"], p["lane"])
        p["laneFirst"] = key not in firsts
        firsts.setdefault(key, p)
        p["laneIndex"] = sum(1 for q in passages if q is not p and (q["wall"], q["lane"]) == key and q["time"] < p["time"])
    for p in passages:
        rows = rnd.candidates(p["_floor"], p["_wall"], p["x"], p["y"], p["began"])
        rows.sort(key=lambda r: r[0][0])
        p["candidates"] = [rnd.describe(*r) for r in rows[:8]]
        cause = next((c for c in p["candidates"] if not c["nonCause"]), None)
        p["cause"] = cause["layout"] if cause else None
        # A known breach family within 3 m, even when it is not on the panel.
        wider = rnd.candidates(p["_floor"], p["_wall"], p["x"], p["y"], p["began"], radius=KNOWN_RADIUS)
        p["knownNearby"] = sorted({(o["layout"], round(b[0], 1)) for b, o in wider if o["layout"] in KNOWN_BREACH})[:6]
        p["reinforcedBefore"] = any(o["layout"] == "e01f.50.cf00" for b, o in
                                    rnd.candidates(p["_floor"], p["_wall"], p["x"], p["y"], p["began"], radius=1.2))
        if p["laneFirst"] and p["wallKind"] == "breakable":
            for _ in range(CONTROLS_PER_LANE):
                panels = by_floor_panels[p["floor"]]
                wall = rng.choice(panels)
                along = rng.uniform(END_MARGIN, wall["length"] - END_MARGIN) if wall["length"] > 2 * END_MARGIN else wall["length"] / 2
                if wall["kind"] != "breakable" or any(q["wall"] == wall["id"] and abs(q["along"] - along) < 1.2 for q in passages):
                    continue
                ux, uy = wall_axis(wall)[1:]
                cx, cy = wall["a"][0] + ux * along, wall["a"][1] + uy * along
                hits = rnd.candidates(p["_floor"], wall, cx, cy, p["began"])
                controls.append(dict(layouts=sorted({o["layout"] for _, o in hits}), **meta))
    alive = rnd.alive
    surfaces = {f["name"]: f["walls"] + f["windows"] for f in game_map["floors"]}
    for c in shot_clusters(scan["shots"], surfaces, game_map["floors"], alive):
        floor = next(f for f in game_map["floors"] if f["name"] == c["floor"])
        wall = c["wall"]
        ux, uy = wall_axis(wall)[1:]
        hx, hy = wall["a"][0] + ux * c["along"], wall["a"][1] + uy * c["along"]
        rows = sorted(rnd.candidates(floor, wall, hx, hy, c["time"]), key=lambda r: r[0][0])
        later = [q for q in passages if q["wall"] == wall["id"] and abs(q["along"] - c["along"]) <= .8
                 and c["time"] <= q["time"] <= c["time"] + 90]
        candidates = [rnd.describe(*r) for r in rows[:8]]
        cause = next((cd for cd in candidates if not cd["nonCause"]), None)
        clusters.append(dict(kind="shots", **meta, floor=floor["name"], wall=wall["id"], wallKind=wall["kind"],
                             owner=c["owner"], operator=rnd.by_name[c["owner"]]["operator"], side=rnd.side(c["owner"]),
                             time=round(c["time"], 2), endTime=round(c["endTime"], 2), count=c["count"],
                             along=round(c["along"], 2), x=round(hx, 2), y=round(hy, 2),
                             candidates=candidates, cause=cause["layout"] if cause else None,
                             laterPassage=(dict(player=later[0]["player"], time=later[0]["time"], tier=later[0]["tier"])
                                           if later else None),
                             publishedOpen=published_open(floor, hx, hy)))
    by_wall = defaultdict(list)
    for c in clusters:
        by_wall[c["wall"]].append(c)
    for p in passages:
        p["shotsBefore"] = any(c["time"] <= p["began"] and abs(c["along"] - p["along"]) <= .8 for c in by_wall[p["wall"]])
        p["dwellSeconds"], p["dwellPlayer"] = rnd.dwell(p["_floor"], p["x"], p["y"], p["began"])
    for p in passages:
        p.pop("_floor"), p.pop("_wall")
    return passages, clusters, controls, placements(rnd, game_map, passages, meta)


def placements(rnd, game_map, passages, meta):
    """Forward test: for each object resting on a breakable panel, did anyone pass?

    The mirror of the per-lane table: it starts from the object, so a layout that
    is merely common near walls shows a low rate. An object counts as ``onPanel``
    when its last timed point is within 0.5 m of a >= 1.5 m breakable panel of
    its floor (height window as in ``Round.candidates``), and ``followed`` when
    any player's passage of that panel lies within 1.5 m of the point and
    starts after the object was first seen. ``afterEnd`` needs it after the
    object's record ended.
    """
    rows = []
    for o in rnd.objects:
        timed = [pt for pt in o["points"] if pt[0] is not None]
        if not timed:
            continue
        t, x, y, z = timed[-1]
        owner = owner_of(o, rnd.roster)
        found = None
        for floor in game_map["floors"]:
            if not floor["zBase"] - Z_BELOW <= z <= floor["zBase"] + Z_ABOVE:
                continue
            for wall in floor["walls"]:
                if wall["kind"] != "breakable" or wall["length"] < MIN_PANEL:
                    continue
                u, d = wall_frame(wall, x, y)
                if abs(d) <= CANDIDATE_PERP and -CANDIDATE_PERP <= u <= wall["length"] + CANDIDATE_PERP:
                    found = (floor, wall)
                    break
            if found:
                break
        row = dict(layout=o["layout"], onPanel=found is not None, **meta,
                   ownerOperator=owner.get("operator") if owner and "slot" in owner else None,
                   ownerSide=rnd.sides.get(f"team{owner['team']}") if owner and "slot" in owner else None)
        if found:
            floor, wall = found
            after = [q for q in passages if q["wall"] == wall["id"] and q["began"] >= o["firstAt"]
                     and math.hypot(q["x"] - x, q["y"] - y) <= CANDIDATE_RADIUS]
            row["followed"] = bool(after)
            row["afterEnd"] = bool(o["endAt"] is not None and any(q["began"] >= o["endAt"] for q in after))
        rows.append(row)
    return rows


def load_scans():
    for path in sorted(SCANS.glob("*.json")):
        yield json.loads(path.read_text(encoding="utf-8"))


def median(values):
    values = sorted(values)
    return None if not values else values[len(values) // 2] if len(values) % 2 else (values[len(values) // 2 - 1] + values[len(values) // 2]) / 2


def shared_roster_ids():
    """Roster ids that several usernames carry somewhere in the scans."""
    names = defaultdict(set)
    for scan in load_scans():
        for p in scan["roster"]:
            if isinstance(p.get("id"), int):
                names[p["id"]].add(p["name"])
    return frozenset(i for i, n in names.items() if len(n) > 1)


def cmd_analyze(args):
    import random
    global WEAK_IDS
    WEAK_IDS = shared_roster_ids()
    rng = random.Random(20261219)
    maps, skipped = {}, defaultdict(list)
    passages, clusters, controls, rounds_used, placed = [], [], [], [], []
    owner_rows = []
    for scan in load_scans():
        label = scan["map"]
        slug = map_slug(label)
        if slug is None:
            skipped[f"unknown map label {label}"].append(scan["file"])
            continue
        if slug not in maps:
            maps[slug] = load_map(slug)
        if maps[slug] is None:
            skipped[f"map {slug} is not fitted"].append(scan["file"])
            continue
        if not scan["clock"]["usable"]:
            skipped["no usable clock fit"].append(scan["file"])
            continue
        if not scan.get("tracks"):
            skipped["no tracks"].append(scan["file"])
            continue
        scan["match"] = scan.get("match") or scan["file"].rsplit("-R", 1)[0]
        p, c, ctl, pl = analyze_round(scan, maps[slug], rng)
        placed += pl
        passages += p
        clusters += c
        controls += ctl
        rounds_used.append(dict(file=scan["file"], map=slug, build=scan["build"], passages=len(p), clusters=len(c)))
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / "passages.jsonl", "w", encoding="utf-8") as h:
        for row in passages:
            h.write(json.dumps(row) + "\n")
    with open(OUT / "clusters.jsonl", "w", encoding="utf-8") as h:
        for row in clusters:
            h.write(json.dumps(row) + "\n")
    summary = aggregate(passages, clusters, controls, rounds_used, skipped)
    summary["forward"] = forward_table(placed)
    summary["owner"] = owner_report()
    summary["owner"]["weakIds"] = sorted(WEAK_IDS)
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
    print(json.dumps(dict(rounds=len(rounds_used), passages=len(passages), clusters=len(clusters),
                          skipped={k: len(v) for k, v in skipped.items()}), indent=1))


def aggregate(passages, clusters, controls, rounds_used, skipped):
    """Per-layout, per-operator and per-map tables plus the unexplained list."""
    firsts = [p for p in passages if p["laneFirst"]]
    soft = [p for p in firsts if p["wallKind"] == "breakable"]
    solid = [p for p in firsts if p["wallKind"] == "solid"]
    summary = dict(
        schema="breach-causes-summary/1",
        rounds=len(rounds_used), maps=sorted({r["map"] for r in rounds_used}),
        builds=dict(Counter(str(r["build"]) for r in rounds_used)),
        skipped={k: v for k, v in skipped.items()},
        counts=dict(passages=len(passages), lanes=len(firsts), softLanes=len(soft), solidLanes=len(solid),
                    softPassages=sum(p["wallKind"] == "breakable" for p in passages),
                    edgeSoftLanes=sum(p["tier"] == "edge" for p in soft),
                    cleanSoftLanes=sum(p["tier"] == "clean" for p in soft),
                    clusters=len(clusters)))
    # base rate: per layout, share of soft lanes vs share of control points
    pass_layouts, ctl_layouts = Counter(), Counter()
    for p in soft:
        for layout in {c["layout"] for c in p["candidates"]}:
            pass_layouts[layout] += 1
    for c in controls:
        for layout in c["layouts"]:
            ctl_layouts[layout] += 1
    table = {}
    for p in soft:
        for layout in {c["layout"] for c in p["candidates"]}:
            row = table.setdefault(layout, dict(lanes=0, nearest=0, ops=Counter(), nearbyOps=Counter(), maps=Counter(),
                                                sides=Counter(), crossers=Counter(), endToCross=[], obsToEnd=[], perp=[], zrel=[], recToEnd=[],
                                                attackOwned=0, afterEnd=0, beforeEnd=0, actionAttack=0, opMap=Counter(),
                                                obsToCross=[], ownerLinked=0, ownerOps=Counter(), edge=0, reinforced=0))
            row["lanes"] += 1
    for p in soft:
        for layout in {c["layout"] for c in p["candidates"]}:
            row = table[layout]
            cands = [c for c in p["candidates"] if c["layout"] == layout]
            c = cands[0]
            row["maps"][p["slug"]] += 1
            row["crossers"][p["operator"]] += 1
            row["sides"][p["side"] or "?"] += 1
            row["edge"] += p["tier"] == "edge"
            row["reinforced"] += p["reinforcedBefore"]
            row["perp"].append(abs(c["perp"]))
            row["zrel"].append(c["z"] - p["zBase"])
            row["actionAttack"] += p["time"] >= extract.PREP_SECONDS and p["side"] == "Attack"
            if "ownerOperator" in c:
                row["ownerLinked"] += 1
                row["ops"][c["ownerOperator"]] += 1
                row["opMap"][(c["ownerOperator"], p["slug"])] += 1
                row["attackOwned"] += c.get("ownerSide") == "Attack"
            else:
                row["nearbyOps"].update(x.split("(")[0] for x in c.get("nearby", []))
            if c["endAt"] is not None:
                row["recToEnd"].append(round(c["endAt"] - c["lastAt"], 2))
                row["afterEnd"] += p["began"] >= c["endAt"]
                row["beforeEnd"] += p["began"] < c["endAt"]
                row["endToCross"].append(round(p["time"] - c["endAt"], 2))
                row["obsToEnd"].append(round(c["endAt"] - c["firstAt"], 2))
            row["obsToCross"].append(round(p["time"] - c["firstAt"], 2))
        if p["cause"]:
            table[p["cause"]]["nearest"] += 1 if p["cause"] in table else 0
    n_soft, n_ctl = max(len(soft), 1), max(len({id(c) for c in controls}), 1)
    layouts = []
    for layout, row in table.items():
        pr, cr = row["lanes"] / n_soft, ctl_layouts[layout] / n_ctl
        layouts.append(dict(layout=layout, lanes=row["lanes"], rankedFirst=row["nearest"],
                            controlShare=round(cr, 4), laneShare=round(pr, 4),
                            enrichment=round(pr / cr, 2) if cr else None,
                            known=KNOWN_BREACH.__contains__(layout), nonCause=layout in NON_CAUSE,
                            ownerLinked=row["ownerLinked"], ownerOperators=dict(row["ops"].most_common(8)),
                            nearbyOperators=dict(row["nearbyOps"].most_common(8)),
                            crossers=dict(row["crossers"].most_common(6)), maps=dict(row["maps"].most_common(8)),
                            sides=dict(row["sides"]), edgeLanes=row["edge"], reinforcedBefore=row["reinforced"],
                            attackOwned=row["attackOwned"], actionAttackCrossers=row["actionAttack"],
                            perpMedian=median(row["perp"]), zAboveFloorMedian=median(row["zrel"]),
                            recordEndAfterLastPointMedian=median(row["recToEnd"]),
                            crossingAfterEnd=row["afterEnd"], crossingBeforeEnd=row["beforeEnd"],
                            ownerOperatorMaps=[[o, m, n] for (o, m), n in row["opMap"].most_common(25)],
                            endToCrossMedian=median(row["endToCross"]), obsToEndMedian=median(row["obsToEnd"]),
                            obsToCrossMedian=median(row["obsToCross"]), timed=len(row["endToCross"])))
    summary["controls"] = dict(points=len(controls), lanes=len(soft))
    summary["layouts"] = sorted(layouts, key=lambda r: (-r["rankedFirst"], -r["lanes"]))
    # unexplained
    unexplained = [p for p in soft if not p["cause"]]
    lane_rounds = defaultdict(set)
    for p in unexplained:
        lane_rounds[(p["slug"], p["wall"], p["lane"], p["a"][0], p["a"][1])].add((p["match"], p["round"]))
    classes = Counter()
    phases = Counter()
    listing = []
    for p in unexplained:
        key = (p["slug"], p["wall"], p["lane"], p["a"][0], p["a"][1])
        worked = p["dwellSeconds"] >= 2.0 or p["shotsBefore"]
        if p["publishedOpen"]:
            cls = "published-open"
        elif p["window"]:
            cls = "window-vault"
        elif worked:
            cls = "weapon-or-melee?"        # someone stood at it or shot at it first
        elif len(lane_rounds[key]) >= 3:
            cls = "walked-straight-recurrent"   # standing opening or map trace
        else:
            cls = "walked-straight-once"
        classes[cls] += 1
        phase = "prep" if p["time"] < extract.PREP_SECONDS else "action"
        phases[(cls, phase, p["side"] or "?")] += 1
        listing.append(dict(cls=cls, phase=phase, dwellSeconds=p["dwellSeconds"], dwellPlayer=p["dwellPlayer"],
                            shotsBefore=p["shotsBefore"], rawNearest=(p["candidates"][0]["layout"] if p["candidates"] else None),
                            **{k: p[k] for k in ("match", "round", "slug", "floor", "wall", "a", "b", "tier", "player",
                                                 "operator", "side", "time", "x", "y", "along")},
                            knownNearby=p["knownNearby"], reinforcedBefore=p["reinforcedBefore"]))
    groups = defaultdict(lambda: dict(passages=0, rounds=set(), classes=Counter(), crossers=Counter(), times=[]))
    for item in listing:
        g = groups[(item["slug"], item["floor"], tuple(item["a"]), tuple(item["b"]))]
        g["passages"] += 1
        g["rounds"].add((item["match"], item["round"]))
        g["classes"][item["cls"]] += 1
        g["crossers"][item["side"] or "?"] += 1
        g["times"].append(item["time"])
    summary["unexplainedGroups"] = [dict(map=k[0], floor=k[1], a=k[2], b=k[3], lanes=v["passages"], rounds=len(v["rounds"]),
                                         classes=dict(v["classes"]), sides=dict(v["crossers"]), medianTime=median(v["times"]))
                                    for k, v in sorted(groups.items(), key=lambda kv: -len(kv[1]["rounds"]))[:40]]
    summary["unexplained"] = dict(total=len(unexplained), classes=dict(classes),
                                  byPhaseSide={" / ".join(k): v for k, v in sorted(phases.items())},
                                  weaponOperators=dict(Counter(i["operator"] for i in listing if i["cls"] == "weapon-or-melee?").most_common(12)),
                                  withKnownNearby=sum(bool(i["knownNearby"]) for i in listing),
                                  reinforcedBefore=sum(i["reinforcedBefore"] for i in listing))
    (OUT / "unexplained.json").write_text(json.dumps(listing, indent=1), encoding="utf-8")
    summary["solid"] = dict(lanes=len(solid), publishedOpen=sum(p["publishedOpen"] for p in solid),
                            window=sum(p["window"] for p in solid),
                            withObject=sum(bool(p["cause"]) for p in solid),
                            byMap=dict(Counter(p["slug"] for p in solid).most_common()),
                            reinforcedBefore=sum(p["reinforcedBefore"] for p in solid))
    # shot clusters
    shot_rows = Counter(c["cause"] or "none" for c in clusters)
    later = [c for c in clusters if c["laterPassage"]]
    summary["clusters"] = dict(total=len(clusters), withLaterPassage=len(later),
                               causeCounts=dict(shot_rows.most_common(12)),
                               laterNoCause=sum(1 for c in later if not c["cause"]),
                               laterByOperator=dict(Counter(c["operator"] for c in later if not c["cause"]).most_common(10)),
                               softPublishedOpen=sum(c["publishedOpen"] for c in clusters))
    summary["perMap"] = {}
    for slug in summary["maps"]:
        ps = [p for p in soft if p["slug"] == slug]
        summary["perMap"][slug] = dict(rounds=sum(1 for r in rounds_used if r["map"] == slug), softLanes=len(ps),
                                       explained=sum(bool(p["cause"]) for p in ps),
                                       clusters=sum(c["slug"] == slug for c in clusters))
    return summary


def forward_table(placed):
    table = defaultdict(lambda: Counter())
    for row in placed:
        t = table[row["layout"]]
        t["objects"] += 1
        t["onPanel"] += row["onPanel"]
        t["followed"] += bool(row.get("followed"))
        t["afterEnd"] += bool(row.get("afterEnd"))
        if row["ownerSide"] == "Attack":
            t["attackOnPanel"] += row["onPanel"]
            t["attackFollowed"] += bool(row.get("followed"))
        t["linked"] += row["ownerSide"] is not None
    return {k: dict(v) for k, v in sorted(table.items(), key=lambda kv: -kv[1]["followed"]) if v["objects"] >= 5 or v["followed"]}


def owner_report():
    """Owner-field coverage and controls across every scan (all rounds, any map)."""
    keys = Counter()
    seen = Counter()
    fields = Counter()
    layouts = defaultdict(lambda: dict(handles=0, unique=0, ambiguous=0, none=0, weak=0, conflict=0, noRole=0,
                                       ops=Counter(), sides=Counter(),
                                       prev=Counter(), distances=[], nearest=0, compared=0, maps=Counter()))
    for scan in load_scans():
        for k, o, off, pv, n in scan["ownerTally"]:
            keys[(k, o, off, pv)] += n
        for k, ln, n in scan["positionRecords"]:
            seen[(k, ln)] += n
        roster = scan["roster"]
        tracks = scan.get("tracks") or {}
        times = {n: [r[0] for r in t] for n, t in tracks.items() if t}
        sides = scan.get("sides") or {}
        for o in scan["objects"]:
            fields.update(o["fields"])
            row = layouts[o["layout"]]
            row["handles"] += 1
            row["maps"][scan["map"]] += 1
            owner = owner_of(o, roster)
            for key in o["refs"]:
                kind, rest = key.split(".", 1)
                ln, rest = rest.split("@", 1)
                off, prev = rest.split("/", 1)
                if owner_key_ok(kind, int(ln), int(off), int(prev)):
                    row["prev"][int(prev)] += 1
            if not owner:
                row["none"] += 1
            elif "slot" not in owner:
                for why in ("ambiguous", "weak", "conflict"):
                    row[why] += why in owner
                row["none"] += not any(w in owner for w in ("ambiguous", "weak", "conflict"))
            else:
                row["unique"] += 1
                row["noRole"] += bool(owner.get("noRole"))
                row["ops"][owner["operator"]] += 1
                row["sides"][sides.get(f"team{owner['team']}") or "?"] += 1
                if o["firstAt"] is not None and o["timed"]:
                    t0 = o["firstAt"]
                    x, y, z = o["points"][0][1:]
                    dists = {}
                    for name, track in tracks.items():
                        if not track or scan["deaths"].get(name, math.inf) < t0:
                            continue
                        pr = pos_at(times[name], track, t0, .5)
                        if pr and abs(pr[3] - z) < 3.5:
                            dists[name] = math.hypot(pr[1] - x, pr[2] - y)
                    own = dists.get(owner["name"])
                    if own is not None:
                        row["distances"].append(own)
                        others = [d for n, d in dists.items() if n != owner["name"]]
                        if others:
                            row["compared"] += 1
                            row["nearest"] += own <= min(others)
    accepted = {k: v for k, v in keys.items() if owner_key_ok(k[0], k[1], k[2], k[3])}
    other = {k: v for k, v in keys.items() if not owner_key_ok(*k)}
    report = dict(
        rule=dict(fields=dict(fields), acceptedKeys=sum(accepted.values()), otherKeys=sum(other.values())),
        topAccepted=[[*k, n, seen[(k[0], k[1])]] for k, n in sorted(accepted.items(), key=lambda x: -x[1])[:20]],
        topOther=[[*k, n, seen[(k[0], k[1])]] for k, n in sorted(other.items(), key=lambda x: -x[1])[:20]],
        layouts={k: dict(handles=v["handles"], unique=v["unique"], ambiguous=v["ambiguous"], none=v["none"],
                         weakId=v["weak"], roleConflict=v["conflict"], noRole=v["noRole"],
                         ownerOperators=dict(v["ops"].most_common(10)), sides=dict(v["sides"]),
                         prevBytes=dict(v["prev"]), medianOwnerDistance=median(v["distances"]),
                         ownerNearest=f"{v['nearest']}/{v['compared']}") for k, v in layouts.items() if v["handles"] >= 5})
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    scan = sub.add_parser("scan", help="decode rounds into out/breach-causes/scans")
    scan.add_argument("--replays", type=Path, default=DEFAULT_REPLAYS)
    scan.add_argument("--match", help="substring of a match folder name")
    scan.add_argument("--force", action="store_true")
    scan.set_defaults(func=cmd_scan)
    analyze = sub.add_parser("analyze", help="passages, shot clusters and aggregates from the scans")
    analyze.set_defaults(func=cmd_analyze)
    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
