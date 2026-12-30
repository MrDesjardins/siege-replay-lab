"""Roster-linked object observations. The record time is not an effect time."""
from collections import Counter, defaultdict
import math
from statistics import median
import struct
import unicodedata

from . import extract, scene_probe

# The two suffix layouts were observed on different build families.
OLD = {9598646, 9625601, 9714772, 9769907, 9785623}
NEW = {9867974, 9879602, 9883691, 9901603, 9918362, 9950954, 10050079, 10079330}
BUILDS = OLD | NEW
# One roster id shared by 56 usernames: a placeholder, never an identity.
PLACEHOLDER_ROSTER_ID = 6366317606386794496

# Shared records have no exclusive operator. Restrict the display to pairings
# seen without a role conflict in the audit. The probe retains unseen pairs.
COHORTS = {
    "c01f.46.cc00": {"Ace", "Ash", "Brava", "Buck", "Capitao", "Flores", "Grim", "Hibana",
                     "Kali", "Maverick", "Striker", "Thatcher", "Twitch", "Zofia"},
    "c01f.45.6400": {"Blackbeard", "Deimos", "Finka", "Gridlock", "IQ", "Jackal", "Lion",
                     "Maverick", "Osa", "Sens", "Sledge", "Striker"},
    "c01f.45.6500": {"Ace", "Amaru", "Buck", "Flores", "Hibana", "Lion", "Maverick",
                     "Nomad", "Ram", "Striker", "Thermite"},
    "c01f.45.6600": {"Blitz", "Dokkaebi", "Glaz", "Kali", "Montagne", "Ram", "Rauora",
                     "Striker", "Thermite", "Twitch", "Ying"},
    "c01f.45.6800": {"Bandit", "Kaid", "Mira", "Mozzie", "Mute", "Pulse", "Rook", "Sentry",
                     "Tubarao", "Valkyrie", "Wamai", "Warden"},
}

# Inventory layout -> (operator constraint, display hypothesis, allowed records).
# Shared equipment is identified by layout, never inferred from a pick alone.
RULES = {
    "c01f.46.cc00": (None, "Claymore?", ("c003.47",)),
    "c01f.46.d300": ("Kapkan", "EDD?", ("c003.47",)),
    "c01f.46.e600": ("Goyo", "Volcán?", ("c003.47",)),
    "c01f.46.cb00": ("Mute", "Jammer?", ("c003.47",)),
    "c01f.46.d100": ("Bandit", "Battery?", ("c003.47",)),
    "e01f.69.d400": ("Jager", "ADS?", ("c003.47", "e003.67")),
    "e01f.84.1702": ("Ace", "SELMA?", ("e007.84", "e007.89")),
    "e01f.66.8400": ("Wamai", "Mag-NET?", ("e007.66", "e007.71")),
    "e01f.68.2102": ("Azami", "Kiba?", ("e007.68", "e007.73")),
    "e01f.76.2002": ("Thorn", "Razorbloom?", ("e007.76", "e007.81")),
    "e01f.65.7300": ("Ela", "Grzmot?", ("e007.65", "e007.70")),
    "e01f.65.7900": ("Lesion", "Gu?", ("e007.65", "e007.70")),
    "e01f.65.8100": ("Kaid", "Electroclaw?", ("e007.65", "e007.70")),
    "e01f.72.8700": ("Fenrir", "Mine?", ("e007.72", "e007.77")),
    "e01f.89.1502": ("Melusi", "Banshee?", ("e003.87", "c003.47")),
    "c01f.45.6a00": ("Smoke", "Gas?", ("c007.48", "c007.53")),
    "c01f.45.6400": (None, "Frag?", ("c007.48", "c007.53")),
    "c01f.45.6500": (None, "Flash?", ("c007.48", "c007.53")),
    "c01f.45.6600": (None, "Smoke?", ("c007.48", "c007.53")),
    "c01f.45.6800": (None, "Nitro?", ("c007.48", "c007.53")),
}


def normalized(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if c.isalnum())


# Operator names the rules can match, keyed by their normalised header-role spelling.
CANONICAL = {normalized(name): name
             for name in {r[0] for r in RULES.values() if r[0]}.union(*COHORTS.values())}
HEADER_ROLE = "header role"
# Bump when marker eligibility or operator resolution changes so offline
# aggregates and caches know stored markers are stale.
MARKER_VERSION = 4
CALIBRATION_VERSION = "header-role-calibration/1"
CALIBRATION_MIN_LINKS = 5

# Independently enumerated per build and layout from the 945 unique saved rounds
# (795 public league + 150 local, 0 errors; counts only, no names or paths).
# Each entry is (differing links, role-only expected matches, parser-only
# expected matches) for placeholder hits whose parser operator and header role
# differ after normalisation. "Expected" is the layout's required operator or
# its observed cohort. Candidate links exclude the shared placeholder roster id,
# the same exclusion as breach ownership. The substitution is allowed only when a build/layout has
# at least CALIBRATION_MIN_LINKS differing links and the header role uniquely
# matches more often than the parser operator; a narrow split can qualify and
# this measures cohort consistency, not per-round correctness. Everything else
# keeps the conservative parser rule (a differing role stays a conflict and no
# operator is invented).
HEADER_ROLE_CALIBRATION = {
    (10050079, 'c01f.45.6400'): (15, 10, 0),
    (10050079, 'c01f.45.6500'): (12, 9, 0),
    (10050079, 'c01f.45.6600'): (9, 4, 3),
    (10050079, 'c01f.46.cc00'): (13, 6, 2),
    (10050079, 'e01f.84.1702'): (3, 3, 0),
    (10079330, 'c01f.45.6400'): (15, 9, 0),
    (10079330, 'c01f.45.6500'): (7, 2, 0),
    (10079330, 'c01f.45.6600'): (5, 3, 0),
    (10079330, 'c01f.46.cc00'): (6, 4, 0),
    (10079330, 'e01f.84.1702'): (1, 1, 0),
    (9598646, 'c01f.45.6400'): (19, 9, 1),
    (9598646, 'c01f.45.6500'): (5, 3, 0),
    (9598646, 'c01f.45.6600'): (5, 2, 1),
    (9625601, 'c01f.45.6400'): (6, 6, 0),
    (9625601, 'c01f.45.6500'): (4, 3, 0),
    (9625601, 'c01f.45.6600'): (3, 0, 0),
    (9625601, 'c01f.46.cc00'): (4, 2, 0),
    (9714772, 'c01f.45.6400'): (21, 14, 0),
    (9714772, 'c01f.45.6500'): (6, 6, 0),
    (9714772, 'c01f.45.6600'): (17, 11, 0),
    (9714772, 'c01f.46.cc00'): (5, 1, 0),
    (9714772, 'e01f.84.1702'): (3, 3, 0),
    (9769907, 'c01f.45.6400'): (9, 7, 0),
    (9769907, 'c01f.45.6500'): (3, 3, 0),
    (9769907, 'c01f.45.6600'): (4, 4, 0),
    (9769907, 'c01f.46.cc00'): (1, 1, 0),
    (9769907, 'e01f.84.1702'): (1, 1, 0),
    (9785623, 'c01f.45.6400'): (53, 28, 0),
    (9785623, 'c01f.45.6500'): (16, 10, 0),
    (9785623, 'c01f.45.6600'): (40, 30, 0),
    (9785623, 'c01f.46.cc00'): (23, 22, 0),
    (9785623, 'e01f.84.1702'): (9, 9, 0),
    (9867974, 'c01f.45.6400'): (10, 3, 0),
    (9867974, 'c01f.45.6500'): (9, 9, 0),
    (9867974, 'c01f.45.6600'): (7, 5, 0),
    (9867974, 'c01f.46.cc00'): (6, 6, 0),
    (9867974, 'e01f.84.1702'): (2, 2, 0),
    (9879602, 'c01f.45.6400'): (19, 12, 1),
    (9879602, 'c01f.45.6500'): (10, 7, 0),
    (9879602, 'c01f.45.6600'): (8, 5, 1),
    (9879602, 'c01f.46.cc00'): (18, 11, 0),
    (9879602, 'e01f.84.1702'): (2, 2, 0),
    (9883691, 'c01f.45.6400'): (40, 27, 1),
    (9883691, 'c01f.45.6500'): (39, 22, 0),
    (9883691, 'c01f.45.6600'): (20, 17, 0),
    (9883691, 'c01f.46.cc00'): (10, 8, 0),
    (9883691, 'e01f.84.1702'): (8, 8, 0),
    (9901603, 'c01f.45.6400'): (74, 50, 0),
    (9901603, 'c01f.45.6500'): (51, 30, 0),
    (9901603, 'c01f.45.6600'): (16, 8, 0),
    (9901603, 'c01f.46.cc00'): (14, 8, 0),
    (9901603, 'e01f.84.1702'): (16, 16, 0),
    (9918362, 'c01f.45.6400'): (18, 12, 0),
    (9918362, 'c01f.45.6500'): (6, 3, 0),
    (9918362, 'c01f.45.6600'): (9, 6, 0),
    (9918362, 'c01f.46.cc00'): (13, 6, 0),
    (9918362, 'e01f.84.1702'): (6, 6, 0),
    (9950954, 'c01f.45.6400'): (137, 92, 5),
    (9950954, 'c01f.45.6500'): (112, 99, 0),
    (9950954, 'c01f.45.6600'): (101, 74, 1),
    (9950954, 'c01f.46.cc00'): (66, 25, 0),
    (9950954, 'e01f.84.1702'): (18, 18, 0),
}


def header_role_allowed(build, layout):
    """True only where the enumerated build/layout calibration supports the role."""
    counts = HEADER_ROLE_CALIBRATION.get((build, layout))
    if not counts:
        return False
    differing, role_only, parser_only = counts
    return differing >= CALIBRATION_MIN_LINKS and role_only > parser_only


def canonical_operator(name):
    """Canonical spelling for a known operator name, or the input unchanged."""
    if not isinstance(name, str) or not name.strip():
        return None
    return CANONICAL.get(normalized(name), name)


def resolved_operator(player, *, build=None, layout=None):
    """Operator for rule matching, and where it came from.

    Equivalent spellings are canonicalised without a basis. A differing header
    role substitutes for the parser operator only where ``header_role_allowed``
    has build/layout calibration coverage, and then carries
    ``basis="header role"``. Calibration compares two available labels, so an
    absent parser operator stays missing. Outside the gate a disagreement
    leaves the operator unresolved. On an allowed layout a differing role that no rule knows
    yields no operator.
    """
    raw_operator = (player.get("operator") or {}).get("name")
    operator = raw_operator if isinstance(raw_operator, str) and raw_operator.strip() else None
    raw_role = player.get("roleName")
    role = raw_role if isinstance(raw_role, str) and raw_role.strip() else None
    op_key = normalized(operator) if operator else None
    role_key = normalized(role) if role else None
    if not role:
        return (canonical_operator(operator) if operator else raw_operator), None
    if not operator:
        return raw_operator, None
    if op_key == role_key:
        return CANONICAL.get(op_key, operator), None
    if not header_role_allowed(build, layout):
        return None, None
    return CANONICAL.get(role_key), HEADER_ROLE


def matched_layout(hit, build):
    """Match the object bytes independently of roster, role and clock."""
    if not hit["placeholder"] or build not in BUILDS:
        return None
    initial, record = hit["signature"].split("/")
    if initial not in RULES:
        return None
    layouts = RULES[initial][2]
    if record not in layouts:
        return None
    if record.startswith(("e007.", "c007.")):
        generation = int(build in NEW)
        if record != layouts[generation] or hit["tail"] != (8, 13)[generation]:
            return None
    return initial


def candidate_label(hit, operator, build):
    initial = matched_layout(hit, build)
    if initial is None or not isinstance(operator, str):
        return None
    required, label, _ = RULES[initial]
    return label if operator in ((required,) if required else COHORTS[initial]) else None


def reference_offset(r):
    """Candidate u64 field, relative to the start of the tagged payload."""
    key = r[4:6].hex()
    if key in ("c003", "e003") and 47 <= len(r) <= 100 and r[38] == 2:
        return 39
    if key in ("c007", "e007") and 48 <= len(r) <= 100 and r[38] == 1:
        if len(r) >= 53 and r[-14] == 14 and r[-1] == 1:
            return len(r) - 13
        if r[-9] == 2:
            return len(r) - 8
    return None


def subtype(r):
    """Two bytes of the inventory record, retained with their layout."""
    if len(r) >= 45 and r[42] == 1:
        return r[43:45].hex()
    if len(r) >= 45 and r[-3] == 1:
        return r[-2:].hex()
    return "?"


def point(r):
    xyz = struct.unpack_from("<3f", r, 6)
    if all(math.isfinite(x) and abs(x) < 1000 for x in xyz) and xyz[2] > -90 and any(xyz):
        return xyz


def observations(records, players, *, build=None, layout_counts=None):
    """Return one roster-linked observation per unambiguous object plus controls.

    Player slots and handles are round-local. Never join across a second creation
    tag or a record after a terminal tag. Keep unresolved layouts in the audit.
    The shared placeholder roster id is never a link.
    """
    counts = Counter(p.get("id") for p in players)
    slots = {p["id"]: i for i, p in enumerate(players)
             if type(p.get("id")) is int and p["id"] > 0 and counts[p["id"]] == 1
             and p["id"] != PLACEHOLDER_ROSTER_ID}
    initial, references, ends = {}, defaultdict(list), {}
    created, invalid = set(), set()
    controls = Counter()
    counted, pending_layouts = set(), set()
    for tick, handle, flags, r in records:
        # Unknown lifecycle variants cannot safely bridge two observations.
        if ((flags and r[:4] == extract.FRAME_RECORD_TAGS[1])
                or (r[:4] == extract.FRAME_RECORD_TAGS[3] and (flags or len(r) != 4))):
            pending_layouts.discard(handle)
            invalid.add(handle)
            continue
        if flags or len(r) < 4:
            continue
        if handle in ends:
            invalid.add(handle)
        if r[:4] == extract.FRAME_RECORD_TAGS[1]:
            pending_layouts.discard(handle)
            if handle in created or handle in initial or handle in references:
                invalid.add(handle)
            created.add(handle)
        elif r == extract.FRAME_RECORD_TAGS[3]:
            pending_layouts.discard(handle)
            ends[handle] = tick
        elif r[:4] == extract.REC_MAGIC and len(r) >= 6:
            if r[4:6] in (b"\xc0\x1f", b"\xe0\x1f", b"\xf0\x1f") and len(r) >= 45:
                if handle in initial or handle in references:
                    invalid.add(handle)
                if layout_counts is not None:
                    pending_layouts.add(handle)
                initial[handle] = (r[4:6].hex(), len(r), subtype(r), r[6:18] == struct.pack("<3f", 0, 0, -100))
            if r[4:6] not in (b"\xc0\x03", b"\xe0\x03", b"\xc0\x07", b"\xe0\x07"):
                continue
            offset = reference_offset(r)
            if offset is None:
                continue
            controls["fields"] += 1
            xyz = point(r)
            tail = len(r) - offset
            if layout_counts is not None and xyz and handle in pending_layouts:
                # An occurrence control, including unmatched IDs and rejected links.
                start, size, code, placeholder = initial[handle]
                signature = f"{start}.{size}.{code}/{r[4:6].hex()}.{len(r)}"
                layout = matched_layout(dict(signature=signature, placeholder=placeholder, tail=tail), build)
                if layout and (handle, layout) not in counted:
                    layout_counts[layout] += 1
                    counted.add((handle, layout))
            slot = slots.get(struct.unpack_from("<Q", r, offset)[0])
            if struct.unpack_from("<Q", r, offset - 1)[0] in slots:
                controls["shifted"] += 1
            if slot is None:
                controls["unmatched"] += 1
                invalid.add(handle)
                continue
            if xyz is None:
                invalid.add(handle)
                continue
            references[handle].append((slot, tick, xyz, r[4:6].hex(), len(r), tail))
    hits = []
    for handle, rows in references.items():
        if handle in invalid or len({row[0] for row in rows}) != 1:
            controls["ambiguous"] += 1
            continue
        slot, tick, xyz, kind, length, tail = rows[0]
        start, size, code, placeholder = initial.get(handle, ("-", 0, "?", False))
        hits.append(dict(slot=slot, tick=tick, xyz=xyz, tail=tail, end=ends.get(handle),
                         signature=f"{start}.{size}.{code}/{kind}.{length}", placeholder=placeholder))
    return hits, controls


def usable_fit(fit):
    anchors = fit.get("anchors") or []
    phases = fit.get("phase") or []
    # Several league recordings fit at ~29.4 ticks/s. Check phase residuals
    # instead of treating the stance decoder's 40 Hz cutoff as universal.
    if (len(anchors) < 4 or len(phases) != len(anchors)
            or not 1/600 <= fit["a"] <= 1/20 or not math.isfinite(fit["b"])):
        return False
    ordered = [name for name in ("prep", "action", "postplant") for _ in range(phases.count(name))]
    if phases != ordered or any(y[1] <= x[1] for x, y in zip(anchors, anchors[1:])):
        return False
    for phase, start in (("prep", extract.PREP_SECONDS), ("action", extract.ROUND_SECONDS)):
        errors = []
        previous = None
        for (_, tick, seconds), name in zip(anchors, phases):
            if name != phase or seconds == previous:
                continue
            if previous is not None and seconds > previous:
                # clock_fit can leave a rising post-plant reset in the action tail.
                break
            previous = seconds
            errors.append(abs(fit["a"] * tick + fit["b"] - (start - seconds)))
        # Keep the original whole-phase quality veto even when a reset or
        # repeated second would otherwise remove a large residual.
        phase_errors = [abs(fit["a"] * tick + fit["b"] - (start - seconds))
                        for (_, tick, seconds), name in zip(anchors, phases) if name == phase]
        if len(errors) < 2 or median(errors) > 3 or median(phase_errors) > 3:
            return False
    return True


def timed_candidates(stream, frames, round_json, fit):
    """Use the native replay's elapsed fit only between observed clock anchors."""
    if round_json.get("codeVersion") not in BUILDS or not usable_fit(fit):
        return []
    try:
        hits, _ = observations(scene_probe.snapshot_records(stream, frames), round_json["players"])
    except (ValueError, struct.error):
        # An unrecognized envelope should not cost the viewer the entire round.
        return []
    return markers(hits, round_json, fit)


# Breach-related object lifecycles (docs/research/GADGET_DISCOVERY.md, breach
# lifecycle check 2026-12-19). Kinds are hypotheses; `charge` and
# `reinforcement?` are unnamed layouts identified by association only.
BREACH_LAYOUTS = {
    "e01f.84.1702": "selma",
    "e01f.93.1802": "charge",
    "c01f.46.d100": "battery",
    "e01f.65.8100": "claw",
    "e01f.50.cf00": "reinforcement?",
    # Wall passage cause scan 2026-12-19 (docs/research/GADGET_DISCOVERY.md): placed
    # on breakable lanes. cd00 had owner Thermite in 41/41 linked handles; e500's
    # owner is shared by six operators, so it is only a generic wall charge.
    "c01f.46.cd00": "thermite",
    "c01f.46.e500": "wall-charge",
}
BREACH_SCHEMA = "breach-objects/1"
# Record kinds whose offset-6 XYZ matched the roster-referenced world position
# on Clubhouse R1-R2 (median 0-3.7 m, max 4.1 m along a SELMA flight). Other
# kinds on these handles (2001, 4004, c006, a008, ...) carry local or unrelated
# values up to 760 m away and are ignored.
WORLD_POINT_KINDS = {b"\xc0\x03", b"\xe0\x03", b"\xc0\x07", b"\xe0\x07", b"\xc0\x01", b"\x80\x03"}
REST_TOLERANCE_M = .05


def breach_owner_offset(r):
    """Owner u64 offset for breach lifecycles: ``reference_offset`` plus the
    ``c003`` length-55 form (type byte 6, id at 39) that carries wall-charge and
    Thermite owners. Evidence paths
    that use ``reference_offset`` directly are unchanged."""
    offset = reference_offset(r)
    if offset is None and r[4:6] == b"\xc0\x03" and len(r) == 55 and r[38] == 6:
        return 39
    return offset


def breach_lifecycles(records, players):
    """Per-handle lifecycle for breach-related layouts, in raw ticks.

    Points within 0.5 m of the origin are placeholders. An unsupported flagged
    lifecycle tag, or records after the terminal tag, void that lifetime. A
    creation tag after data starts a new lifetime on the reused handle; records
    are never joined across it. The owner is the unique
    roster slot referenced by the handle (never the placeholder roster id),
    else ``None``.
    """
    counts = Counter(p.get("id") for p in players)
    slots = {p["id"]: i for i, p in enumerate(players)
             if type(p.get("id")) is int and p["id"] > 0 and counts[p["id"]] == 1
             and p["id"] != PLACEHOLDER_ROSTER_ID}
    life = defaultdict(lambda: {"layout": None, "points": [], "slots": set(), "end": None})
    generation, invalid = Counter(), set()
    for tick, handle, flags, r in records:
        key = (handle, generation[handle])
        if ((flags and r[:4] == extract.FRAME_RECORD_TAGS[1])
                or (r[:4] == extract.FRAME_RECORD_TAGS[3] and (flags or len(r) != 4))):
            invalid.add(key)
            continue
        if flags or len(r) < 4:
            continue
        if r[:4] == extract.FRAME_RECORD_TAGS[1]:
            # A creation tag starts a new lifetime on a reused handle. Never
            # join records across it.
            if life[key]["points"] or life[key]["end"] is not None:
                generation[handle] += 1
            continue
        item = life[key]
        if item["end"] is not None:
            invalid.add(key)
        elif r == extract.FRAME_RECORD_TAGS[3]:
            item["end"] = tick
        elif r[:4] == extract.REC_MAGIC and len(r) >= 18:
            if r[4:6] in (b"\xc0\x1f", b"\xe0\x1f", b"\xf0\x1f") and len(r) >= 45:
                layout = f"{r[4:6].hex()}.{len(r)}.{subtype(r)}"
                if item["layout"] is not None and item["layout"] != layout:
                    invalid.add(key)
                item["layout"] = item["layout"] or layout
                continue
            xyz = point(r) if r[4:6] in WORLD_POINT_KINDS else None
            if xyz and abs(xyz[0]) + abs(xyz[1]) > .5:
                item["points"].append((tick, xyz))
                offset = breach_owner_offset(r)
                if offset is not None:
                    slot = slots.get(struct.unpack_from("<Q", r, offset)[0])
                    if slot is not None:
                        item["slots"].add(slot)
    result = []
    for key, item in life.items():
        kind = BREACH_LAYOUTS.get(item["layout"])
        if not kind or key in invalid or not item["points"]:
            continue
        points = item["points"]
        rest = len(points) - 1
        while rest > 0 and math.dist(points[rest - 1][1], points[-1][1]) <= REST_TOLERANCE_M:
            rest -= 1
        result.append(dict(kind=kind, layout=item["layout"], first=points[0], rest=points[rest],
                           end=item["end"], slot=next(iter(item["slots"])) if len(item["slots"]) == 1 else None))
    return result


def breach_objects(stream, frames, round_json, fit):
    """Timed breach-object lifecycles for playback.

    Returns ``None`` when the build or clock is unsupported, and a possibly
    empty list otherwise, so playback can tell "no objects" from "not decoded".

    Times use the native elapsed fit and are kept only inside supported anchor
    intervals. ``restAt`` is the first observation at the final position. A
    terminal tag time (``endAt``) is a record end, never a cause.
    """
    if round_json.get("codeVersion") not in BUILDS or not usable_fit(fit):
        return None
    try:
        lives = breach_lifecycles(scene_probe.snapshot_records(stream, frames), round_json["players"])
    except (ValueError, struct.error):
        return None
    intervals = list(supported_intervals(fit))
    inside = lambda tick: any(start <= tick <= end for start, end in intervals)
    sec = lambda tick: round(fit["a"] * tick + fit["b"], 6)
    rows = []
    for item in lives:
        (t0, p0), (t1, p1) = item["first"], item["rest"]
        if not inside(t0) or not inside(t1) or sec(t0) < 0:
            continue
        player = round_json["players"][item["slot"]] if item["slot"] is not None else None
        operator = (player.get("operator") or {}).get("name") if player else None
        role = player.get("roleName") if player else None
        if player and role and normalized(role) != normalized(operator or ""):
            player = operator = None  # repick or role conflict: keep the object, drop the owner
        end = item["end"] if item["end"] is not None and inside(item["end"]) else None
        rows.append(dict(kind=item["kind"], layout=item["layout"],
                         owner=player.get("username") if player else None, operator=operator,
                         observedAt=sec(t0), restAt=sec(t1),
                         x=round(p1[0], 3), y=round(p1[1], 3), z=round(p1[2], 3),
                         fromX=round(p0[0], 3), fromY=round(p0[1], 3), fromZ=round(p0[2], 3),
                         endAt=None if end is None else sec(end)))
    return sorted(rows, key=lambda row: (row["observedAt"], row["kind"]))


def supported_intervals(fit):
    """The fitted clock stops at the reset. Check later intervals separately."""
    anchors, phases = fit["anchors"], fit["phase"]
    # A rising countdown can also start a new group still tagged as action.
    reset = next((i for i, phase in enumerate(phases) if phase == "postplant" or
                  (phase == "action" and phases[i-1] == "action" and anchors[i][2] > anchors[i-1][2])),
                 len(anchors))
    yield anchors[0][1], anchors[reset-1][1]
    for i in range(reset, len(anchors) - 1):
        _, t1, s1 = anchors[i]
        _, t2, s2 = anchors[i+1]
        if (phases[i] == phases[i+1] and 0 <= s2 < s1 <= extract.DEFUSE_SECONDS
                and abs((t2 - t1) * fit["a"] - (s1 - s2)) <= 3):
            yield t1, t2


def markers(hits, round_json, fit):
    if not usable_fit(fit):
        return []
    intervals = list(supported_intervals(fit))
    result = []
    for hit in hits:
        player = round_json["players"][hit["slot"]]
        build = round_json.get("codeVersion")
        layout = matched_layout(hit, build)
        if layout is None:
            continue
        operator, basis = resolved_operator(player, build=build, layout=layout)
        label = candidate_label(hit, operator, build)
        if not label:
            continue
        tick = hit["tick"]
        t = fit["a"] * tick + fit["b"]
        if t < 0 or not any(start <= tick <= end for start, end in intervals):
            continue
        x, y, z = hit["xyz"]
        item = dict(time=round(t, 6), operator=operator, label=label,
                    x=round(x, 3), y=round(y, 3), z=round(z, 3))
        if basis:
            item["basis"] = basis
        result.append(item)
    return sorted(result, key=lambda item: item["time"])
