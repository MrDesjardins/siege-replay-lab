#!/usr/bin/env python
"""Extract a compact replay data model from Rainbow Six Siege (dissect) .rec files.

Usage:
    python tools/extract.py "<match folder>" data/r6dissect_match.json data/match_data.json
"""

import sys, os, re, json, math, struct, bisect, collections, itertools, statistics

try:
    import zstandard
except ImportError:  # pragma: no cover
    zstandard = None

if __package__:
    from . import builds
else:  # direct script invocation puts this folder on the path
    import builds

ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
REC_MAGIC = bytes.fromhex("607385fe")
# Other first-record tags observed at snapshot frame boundaries. These are
# structural evidence only; scan_records still decodes only REC_MAGIC.
FRAME_RECORD_TAGS = tuple(bytes((tag,)) + REC_MAGIC[1:] for tag in range(0x60, 0x64))
FRAME_TAG_PATTERN = re.compile(rb"[\x60-\x63]\x73\x85\xfe")
FRAME_HEADER = struct.Struct("<IIIH")
RECORD_HEADER = struct.Struct("<III")
FRAME_START_MAX_SIZE = 200_000
FRAME_CONFIRMATION_WINDOW = 8
CHECK_EVERY_FRAMES = 4096
CLOCK_MAGIC = bytes.fromhex("1f07efc904")
ANCHOR_MAGIC = bytes.fromhex("b6f474a304")
FEED_MAGIC = bytes.fromhex("5934e58b04")

PAWN_TYPES = ("b803", "b001", "b801")
PAWN_POS_TYPES = (*PAWN_TYPES, "b003", "b807", "bc03")
PAWN_PREF = {typ: rank for rank, typ in enumerate(PAWN_POS_TYPES)}
# Offsets are relative to the first byte after hash + type.
PAWN_YAW_OFFSETS = {"b803": 16, "b003": 16, "b807": 16, "bc03": 16,
                    "b802": 0, "b002": 0}
VIEW_TAG = bytes.fromhex("01a5f3b2a501000000")
PITCH_CODE_VERSION = 10050079
PITCH_VIEW_MASK = b"\x02\x00\x00\x00"
# Skopos plays two shells. Their records set other type bits than a pawn's; each
# live type decodes like the pawn type it maps to here.
SHELL_TYPES = {"dc03": "b803", "d803": "b803", "d801": "b801", "dc01": "b001"}
# First record an entity writes once its player dies, followed by the corpse
# settling. Its position is the corpse, so it is never added to a track.
PAWN_DEATH_TYPE, SHELL_DEATH_TYPE = "9801", "cc01"
# Skopos plays two shells. A set of records is only merged as hers when it has
# the shell body record and no more handles than that.
SHELL_BODY_TYPE, MAX_SHELLS = "dc03", 2
# A death record sat at most 0.96 m from the victim's last recorded pose in 321
# deaths in 50 saved rounds; a track with its ending cut off sits metres away.
DEATH_RECORD_MAX_MOVE_M = 1.0
# Header player ids, shells, holograms and death records are checked on these
# builds only. Other builds keep the parser's ids and the movement rule.
CHECKED_PAWN_BUILDS = frozenset({"10079330"})
# In a player's block before the first snapshot, this property holds the id that
# their pawn records end with. The parser's players[].id is wrong for some.
PLAYER_ID_TAG = bytes.fromhex("22eed445c808")
PLAYER_BLOCK_BYTES = 400
ID_RECORD_MIN_BYTES = 150
GADGET_TYPES = ("e003", "c001")
GADGET_PREF = {"e003": 0, "c001": 1}
DESC_TYPES = ("f81f", "fe1f", "e01f", "fc1f", "ec07", "f807", "3c06", "bc02")
# Candidate stance field: an exact suffix on occasional 3806/3808 pawn records.
# Two layouts were observed on build 10050079; both end in a little-endian u16.
STANCE_RECORD_TYPES = ("3806", "3808")
STANCE_BASE_PAYLOAD = {"3806": 1084, "3808": 1260}
STANCE_LAYOUT_SUFFIXES = (
    bytes.fromhex("00400000"),
    bytes.fromhex("0040080030fe44a600000000"),
)
# A record is a stance candidate only at one of the observed extension lengths.
# Other 3806/3808 variants carry different fields and are left alone.
STANCE_EXTENSIONS = tuple(len(marker) + 2 for marker in STANCE_LAYOUT_SUFFIXES)
STANCE_VALUES = {0: "standing", 1: "crouched", 2: "prone"}
# possibleProne is a separate hypothesis, only decoded on builds whose snapshot
# stream layout was checked. Older public builds share byte lengths but are not
# supported here.
POSSIBLE_PRONE_BUILDS = frozenset({"10050079", "10079330"})
POSSIBLE_PRONE_LENGTHS = frozenset({1030, 1043})
POSSIBLE_PRONE_MIN_TICKS = 4
POSSIBLE_PRONE_MAX_GAP_SECONDS = .2
STANCE_UNCERTAINTY = (
    "Candidate stance from the two exact observed 3806/3808 payload layouts on build 10050079. "
    "Initial stance, coverage between transitions, prep values and rendered pose timing still need "
    "independently labeled footage; this field is not eye height or proof of a pose."
)


def stance_supported(build):
    """The stance field is only decoded on builds it was checked on."""
    return builds.supports("stance", build)

PREP_SECONDS = 45
ACTION_SECONDS = 180
DEFUSE_SECONDS = 45
ROUND_SECONDS = PREP_SECONDS + ACTION_SECONDS
# A jump longer than this between two observed poses is a gap. Resampling,
# trails, interpolation and coaching all use this same threshold.
MAX_GAP_SECONDS = 1.5
MAX_AIM_POSITION_GAP_SECONDS = 0.5
# Position records are written while a pawn moves. A silence between two records
# at the same spot is a player standing still: see docs/research/STILL_POSITIONS.md.
STILL_MAX_MOVE_M = 0.5
STILL_MIN_GAP_SECONDS = 0.15
STILL_STEP_SECONDS = 0.12
STILL = "still"    # added between two records at the same spot
STEADY = "steady"  # yaw record type of a facing added between two matching records
HELD = "held"      # last known value kept without a matching later record; display only
# Facing records are also written on change: the same page has the check.
HELD_FACING_MAX_DEG = 2.0
# Full-rate side channel for yaw/pitch ticks that have no position support.
ROTATION_ONLY_SCHEMA = "rotation-only/1"
ROTATION_ONLY_COLUMNS = ("tick", "t", "yaw", "yawType", "yawField", "pitch", "reason")
# The same bound as ``aim_engine.ANCHOR_MAX_S``.
DEATH_ANCHOR_MAX_SECONDS = 2.0
# Bomb, Secure Area and Hostage are played 5v5: ten players are expected.
FIVE_V_FIVE_MODES = frozenset({"bomb", "securearea", "hostage"})


class NativeDependencyError(ImportError):
    """Native replay decompression is unavailable."""


class UnsupportedRoundClock(ValueError):
    """The replay's clock cannot be put on the standard playback timebase."""


# ---------------------------------------------------------------- container


def find_all(hay, needle, start=0):
    out = []
    i = hay.find(needle, start)
    while i != -1:
        out.append(i)
        i = hay.find(needle, i + 1)
    return out


CHUNK_TAG = b"200VRPMC"


def opens_chunk(data, offset):
    """Whether a container chunk header precedes the frame magic at ``offset``.

    Every frame the container writes has one; a chance magic inside compressed
    data does not. A frame is never joined across a tagged magic.
    """
    return offset >= 16 and data[offset - 16:offset - 8] == CHUNK_TAG


def load_stream(path):
    """Decompress every zstd frame in a .rec and concatenate the results.

    Frames are found by their magic, which can also occur by chance inside
    compressed data. A frame left unfinished at the next magic is therefore fed
    the following chunks until it ends, stopping at a magic that has its own
    chunk header (``opens_chunk``). If it does not end, only the first chunk
    is kept and the scan carries on from the next magic.
    """
    if zstandard is None:
        raise NativeDependencyError("Native replay decoding requires zstandard; run python -m pip install -r requirements.txt")
    with open(path, "rb") as replay:
        data = replay.read()
    offs = find_all(data, ZSTD_MAGIC)
    ends = [*offs[1:], len(data)]
    dec = zstandard.ZstdDecompressor()
    view = memoryview(data)  # chunk slices without copying the file again
    parts = []
    k = 0
    while k < len(offs):
        chunk = view[offs[k]:ends[k]]
        following = k + 1
        try:
            obj = dec.decompressobj()
            part = obj.decompress(chunk)
        except Exception:
            try:
                parts.append(dec.decompress(chunk))
            except Exception:
                pass
        else:
            joined = [part]
            j = following
            try:
                while not obj.eof and j < len(offs) and not opens_chunk(data, offs[j]):
                    joined.append(obj.decompress(view[offs[j]:ends[j]]))
                    j += 1
            except Exception:
                pass
            if obj.eof:
                parts.extend(joined)
                following = j
            else:
                parts.append(part)
        k = following
    return b"".join(parts)


def _snapshot_chain(stream, start, check=None):
    frames = []
    p = start
    previous_tick = -1
    supporting_frames = []
    while p + 30 <= len(stream):
        if check is not None and not len(frames) % CHECK_EVERY_FRAMES:
            check()
        tick, size, zero, count = FRAME_HEADER.unpack_from(stream, p)
        end = p + 12 + size
        if zero or size < 18 or end > len(stream) or tick <= previous_tick or not count:
            break
        _, record_field, length = RECORD_HEADER.unpack_from(stream, p + 14)
        # 14 bytes inside size for the count and first envelope; each later
        # record requires at least a 12-byte envelope and a 4-byte tag.
        remaining = size - 14 - length
        if (length < 4 or remaining < 16 * (count - 1) or (count == 1 and remaining)
                or not stream.startswith(FRAME_RECORD_TAGS, p + 26)):
            break
        # Corroborate the start across distinct frames using the same known
        # envelope constraints as scan_records. Some early snapshots instead
        # begin with alternate tags or nonzero envelope fields.
        if (len(frames) < FRAME_CONFIRMATION_WINDOW and record_field == 0 and length >= 18
                and stream.startswith(REC_MAGIC, p + 26)):
            supporting_frames.append(len(frames))
        frames.append((p, tick, size))
        if len(frames) == FRAME_CONFIRMATION_WINDOW and len(supporting_frames) < 2:
            return []
        previous_tick = tick
        p = end
    # The final frame determines where tail event parsing starts. Do not let a
    # plausible first envelope absorb a tail packet masquerading as a later record.
    while frames and not _complete_frame_records(stream, frames[-1]):
        if check is not None and not len(frames) % CHECK_EVERY_FRAMES:
            check()
        frames.pop()
    return frames if sum(index < len(frames) for index in supporting_frames) >= 2 else []


def _complete_frame_records(stream, frame):
    off, _, size = frame
    count = FRAME_HEADER.unpack_from(stream, off)[3]
    p, end = off + 14, off + 12 + size
    for _ in range(count):
        if p + 16 > end or not stream.startswith(FRAME_RECORD_TAGS, p + 12):
            return False
        length = RECORD_HEADER.unpack_from(stream, p)[2]
        if length < 4 or p + 12 + length > end:
            return False
        p += 12 + length
    return p == end


def find_frames(stream, *, check=None):
    """Locate one contiguous, record-supported snapshot frame chain.

    ``check`` is called now and then and may raise to stop a long walk. Damaged
    input can make several start points walk one chain again.
    """
    magic = stream.find(REC_MAGIC)
    if magic == -1:
        return []
    best = []
    skip_until = 0
    for match in FRAME_TAG_PATTERN.finditer(stream, max(0, magic - FRAME_START_MAX_SIZE),
                                          magic + FRAME_START_MAX_SIZE):
        p = match.start() - 26
        if p < skip_until:
            continue
        if p >= 0:
            tick, size, _, _ = FRAME_HEADER.unpack_from(stream, p)
            if tick < 50 and size < FRAME_START_MAX_SIZE:
                frames = _snapshot_chain(stream, p, check)
                if frames:
                    skip_until = frame_end(stream, frames)
                    if len(frames) > len(best):
                        best = frames
    return best


def frame_end(stream, frames):
    if not frames:
        return len(stream)
    off, _t, sz = frames[-1]
    return off + 12 + sz


# ---------------------------------------------------------------- clock


def parse_anchors(stream):
    """Clock packets + tick anchors: [(offset, tick, displayed_seconds), ...]."""
    out = []
    for off in find_all(stream, CLOCK_MAGIC):
        if off + 9 > len(stream):
            continue
        # The nearest anchor magic at or before the clock packet must be exactly
        # 64 bytes back; looking there avoids a second pass over the stream.
        anchor = off - 64
        if (anchor < 0 or not stream.startswith(ANCHOR_MAGIC, anchor)
                or stream.find(ANCHOR_MAGIC, anchor + 1, off + len(ANCHOR_MAGIC)) != -1):
            continue
        tick = struct.unpack_from("<I", stream, anchor + 21)[0]
        secs = struct.unpack_from("<I", stream, off + 5)[0]
        out.append((off, tick, secs))
    return out


def has_extended_custom_clock(stream, round_json, anchors=()):
    """Recognize the extended Custom countdown without assigning snapshot times.

    Require a structurally paired timer field or two descending values on
    the same timer object with an extended maximum.
    Unlike parse_anchors, this does not require a nearby snapshot tick tag.
    """
    match_type = round_json.get("matchType")
    name = match_type.get("name") if isinstance(match_type, dict) else match_type
    if name not in {"CustomGameLocal", "CustomGameOnline"}:
        return False
    if any(ROUND_SECONDS < seconds <= 3600 for _, _, seconds in anchors):
        return True
    previous = {}
    for off in find_all(stream, CLOCK_MAGIC):
        if off < 9 or off + 9 > len(stream) or stream[off - 9] != 0x23:
            continue
        handle = stream[off - 8:off - 4]
        seconds = struct.unpack_from("<I", stream, off + 5)[0]
        prior = previous.get(handle, 0)
        if (ROUND_SECONDS < seconds <= 3600 and stream.startswith(b"\x22\x18\x37\x46\x6c\x04", off + 9)
                and off + 19 <= len(stream)) or (ROUND_SECONDS < prior <= 3600 and 0 < prior - seconds <= 5):
            return True
        previous[handle] = seconds
    return False


def clock_fit(anchors):
    """Fit tick -> elapsed seconds (since prep start). Detect plant timer reset."""
    if len(anchors) < 4:
        return {"a": 1.0 / 220.0, "b": 0.0, "tps": 220.0, "anchors": anchors,
                "phase": [], "reset": None, "med_rate": 220.0}

    rates = []
    for i in range(len(anchors) - 1):
        t1, s1 = anchors[i][1], anchors[i][2]
        t2, s2 = anchors[i + 1][1], anchors[i + 1][2]
        if t2 > t1 and s1 > s2:
            rates.append((t2 - t1) / (s1 - s2))
    med = statistics.median(rates) if rates else 220.0
    if med <= 0:
        med = 220.0

    groups = []
    for a in anchors:
        if not groups or a[2] > groups[-1][-1][2]:
            groups.append([])
        groups[-1].append(a)
    prep = groups[0]
    # A late plant raises the clock. Grouping by increases puts its first
    # sample in group 3, so scanning only group 2 misses that reset entirely.
    action = groups[1] if len(groups) > 1 else []
    if len(groups) > 2:
        post = groups[2]
        if (post[0][2] <= DEFUSE_SECONDS and post[0][1] > action[-1][1]
                and any(t > post[0][1] and 0 <= s < post[0][2] for _, t, s in post[1:])):
            action = action + post

    reset = None
    for i in range(len(action) - 1):
        t1, s1 = action[i][1], action[i][2]
        t2, s2 = action[i + 1][1], action[i + 1][2]
        if t2 <= t1:
            continue
        if (s1 < s2 <= DEFUSE_SECONDS or
                (s1 > s2 and (s1 - s2) > (t2 - t1) / med + 5.0)):
            reset = i + 1
            break

    pts = [(a[1], PREP_SECONDS - a[2]) for a in prep]
    for a in (action[:reset] if reset is not None else action):
        pts.append((a[1], ROUND_SECONDS - a[2]))
    if len(pts) < 3:
        return {"a": 1.0 / med, "b": 0.0, "tps": med, "anchors": anchors,
                "phase": [], "reset": reset, "med_rate": med}

    n = len(pts)
    sx = sum(p[0] for p in pts)
    sy = sum(p[1] for p in pts)
    sxx = sum(p[0] * p[0] for p in pts)
    sxy = sum(p[0] * p[1] for p in pts)
    den = n * sxx - sx * sx
    a = (n * sxy - sx * sy) / den if den else 1.0 / med
    b = (sy - a * sx) / n
    if a <= 0:
        a, b = 1.0 / med, 0.0

    phase = []
    for idx, anch in enumerate(anchors):
        if idx < len(prep):
            phase.append("prep")
        elif reset is not None and idx >= len(prep) + reset:
            phase.append("postplant")
        else:
            phase.append("action")

    return {"a": a, "b": b, "tps": 1.0 / a, "anchors": anchors, "phase": phase,
            "reset": reset, "med_rate": med}


def plant_tick_from_reset(fit):
    reset = fit["reset"]
    if reset is None:
        return None
    anchors = fit["anchors"]
    action_start = sum(1 for p in fit["phase"] if p == "prep")
    if action_start + reset - 1 < 0 or action_start + reset >= len(anchors):
        return None
    prev = anchors[action_start + reset - 1]
    post = anchors[action_start + reset]
    tick = post[1] - (DEFUSE_SECONDS - post[2]) * fit["tps"]
    if not (prev[1] - fit["tps"] <= tick <= post[1] + fit["tps"]):
        tick = (prev[1] + post[1]) / 2.0
    return tick


def fmt_clock(secs):
    secs = max(0, int(round(secs)))
    return "%d:%02d" % (secs // 60, secs % 60)


# ---------------------------------------------------------------- records


def _body_heading_at(stream, start, end, typ):
    """Body yaw of the record payload ``stream[start:end]``, read in place."""
    off = PAWN_YAW_OFFSETS.get(typ)
    if off is not None and start + off + 16 <= end:
        x, y, z, w = struct.unpack_from("<4f", stream, start + off)
        if x == y == 0 and abs(math.hypot(z, w) - 1.0) <= 0.01:
            return 2.0 * math.atan2(z, w) + math.pi / 2.0, "body"
    return None


def _tagged_view_at(stream, start, end):
    """``tagged_view`` of the record payload ``stream[start:end]``, read in place."""
    tag = stream.rfind(VIEW_TAG, start, end)
    if tag < 0 or tag + 33 > end or not stream[tag + 13] & 2:
        return None
    q = struct.unpack_from("<4f", stream, tag + 17)
    if abs(math.hypot(*q) - 1.0) <= 0.01:
        return q, stream[tag + 13:tag + 17]
    return None


def _view_heading(view):
    (x, y, z, w), _ = view
    return math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) + math.pi / 2.0, "view"


def pawn_heading(payload, typ):
    """Return (yaw in radians, field); only call on a known pawn handle."""
    found = _body_heading_at(payload, 0, len(payload), typ)
    if found is not None:
        return found

    # b801 and the 38xx variants can omit the body rotation but carry the
    # tagged view quaternion. Its first mask byte has bit 1 set when present.
    if typ != "b801" and typ not in PAWN_YAW_OFFSETS and not typ.startswith("38"):
        return None
    view = tagged_view(payload)
    return None if view is None else _view_heading(view)


def tagged_view(payload):
    return _tagged_view_at(payload, 0, len(payload))


def pawn_pitch(payload):
    """Positive-up pitch in degrees from an observed absolute view rotation.

    The plain rotation mask has independent facing evidence. Do not compose or
    carry forward values from unverified extended/delta layouts or body yaw.
    """
    return _pitch_from_view(tagged_view(payload))


def _pitch_from_view(view):
    if view is None or view[1] != PITCH_VIEW_MASK:
        return None
    q, _ = view
    norm = math.hypot(*q)
    x, y, z, w = (v / norm for v in q)
    fx = 2 * (x * y - w * z)
    fy = 1 - 2 * (x * x + z * z)
    fz = 2 * (y * z + w * x)
    return math.degrees(math.atan2(fz, math.hypot(fx, fy)))


def pawn_stance(payload, typ):
    """Return the candidate stance value from an exact observed 3806/3808 suffix.

    Only the two byte layouts already checked against the saved Oregon control
    are accepted. A different suffix resolves to unknown rather than a guess.
    """
    if typ not in STANCE_RECORD_TYPES:
        return None
    base = STANCE_BASE_PAYLOAD[typ]
    for marker in STANCE_LAYOUT_SUFFIXES:
        if len(payload) != base + len(marker) + 2:
            continue
        start = len(payload) - len(marker) - 2
        if payload[start:-2] != marker:
            continue
        value = struct.unpack_from("<H", payload, len(payload) - 2)[0]
        if value in STANCE_VALUES:
            return value
    return None


def stance_candidate(payload, typ):
    """Whether a record is structurally a stance candidate (known layout length).

    Only a record whose extension matches an observed layout *length* is a
    stance candidate; a 3806/3808 variant with a different length is a different
    field and is ignored. A known-length record that does not match an observed
    marker/value is a known-unsupported sample and becomes an unknown boundary.
    """
    if typ not in STANCE_RECORD_TYPES:
        return False
    return len(payload) - STANCE_BASE_PAYLOAD[typ] in STANCE_EXTENSIONS


def _merge_stance(by_tick, tick, value):
    """Record one stance sample; conflicting values at one tick become unknown."""
    if tick in by_tick and by_tick[tick] != value:
        by_tick[tick] = None
    elif tick not in by_tick:
        by_tick[tick] = value


def _frame_gap_ticks(frame_ticks, factor=8):
    """First missing ticks of assessable snapshot-coverage breaks.

    Snapshot frames are normally contiguous; a large jump means the replay did
    not record the intervening ticks. The returned tick marks where the held
    stance may no longer be assumed, so callers can insert an unknown boundary.
    """
    ticks = sorted({int(t) for t in frame_ticks or ()})
    if len(ticks) < 3:
        return []
    deltas = [b - a for a, b in zip(ticks, ticks[1:]) if b > a]
    if not deltas:
        return []
    limit = max(factor * statistics.median(deltas), factor)
    return [a + 1 for a, b in zip(ticks, ticks[1:]) if b - a > limit]


def stance_tracks(pawn_stances, handle_to_name, to_sec=None, clock_validated=False,
                  frame_ticks=None):
    """Per-player raw tick transitions, plus elapsed transitions only when validated.

    Raw transitions are independent of XYZ: a tick is kept even when the pawn
    has no position sample there. A transition value of ``None`` is an explicit
    unknown boundary (conflicting or unsupported samples, or an assessable
    coverage break). Consecutive equal values collapse to one transition. No
    initial value is invented before the first observed record.
    """
    gaps = _frame_gap_ticks(frame_ticks)
    out = {}
    for handle, name in handle_to_name.items():
        by_tick = dict(pawn_stances.get(handle) or {})
        if by_tick:
            for tick in gaps:
                by_tick.setdefault(tick, None)
        if not by_tick:
            continue
        raw = []
        previous = object()
        for tick in sorted(by_tick):
            value = by_tick[tick]
            if value == previous and type(value) is type(previous):
                continue
            previous = value
            raw.append([int(tick), None if value is None else int(value)])
        if not raw:
            continue
        timed = None
        if clock_validated and to_sec is not None:
            timed = [[round(to_sec(tick), 3), value] for tick, value in raw]
        entry = {
            "raw": raw,
            "timed": timed,
            "clockValidated": bool(timed is not None),
            "source": "candidate pawn record extension",
            "valueScale": "0=standing,1=crouched,2=prone,null=unknown boundary",
            "uncertainty": STANCE_UNCERTAINTY,
        }
        out[name] = entry
    return out


def _phase_anchors(anchors, phases, label):
    return [a for a, p in zip(anchors, phases) if p == label]


def _strictly_rising(values):
    return all(b > a for a, b in zip(values, values[1:]))


def _strictly_falling(values):
    return all(b < a for a, b in zip(values, values[1:]))


def clock_validated(fit, transitions=None, tolerance=0.75, min_anchors=6, min_share=0.9,
                    max_median=0.6):
    """Whether a tick->elapsed fit is good enough to expose timed stance.

    This is deliberately conservative and does not replace the playback clock.
    It requires distinct monotonic anchors in both prep and action phases, an
    unambiguous prep-to-full-action reset, a close phase-aware fit, and (when
    transitions are given) that every transition is bracketed by anchors of its
    own phase. Post-plant transitions may be validated by their own bracketed
    post-plant anchors even when the prep/action fit fails. Otherwise timed
    stance stays unknown; raw ticks remain available.
    """
    anchors = list(fit.get("anchors") or [])
    phases = list(fit.get("phase") or [])
    a, b = fit.get("a"), fit.get("b")
    if len(anchors) < min_anchors or not isinstance(a, (int, float)) or not isinstance(b, (int, float)):
        return False
    if isinstance(a, bool) or isinstance(b, bool):
        return False
    if not (math.isfinite(a) and math.isfinite(b)) or not (1.0 / 600.0 <= a <= 1.0 / 40.0):
        return False

    prep = _phase_anchors(anchors, phases, "prep")
    action = _phase_anchors(anchors, phases, "action")
    post = _phase_anchors(anchors, phases, "postplant")
    prep_ticks = [row[1] for row in prep]
    action_ticks = [row[1] for row in action]
    post_ticks = [row[1] for row in post]
    global_ok = len(prep) >= 2 and len(action) >= 2
    if global_ok:
        # Distinct, strictly monotonic anchors. Duplicated anchors cannot publish.
        if not _strictly_rising(prep_ticks + action_ticks):
            global_ok = False
        if not _strictly_falling([row[2] for row in prep]):
            global_ok = False
        if not _strictly_falling([row[2] for row in action]):
            global_ok = False
        # Unambiguous prep -> full action reset: prep reaches zero and action starts full.
        if prep[-1][2] > 2 or action[0][2] < ACTION_SECONDS - 2:
            global_ok = False
    prep_errors = [abs(a * tick + b - (PREP_SECONDS - seconds)) for _, tick, seconds in prep]
    action_errors = [abs(a * tick + b - (ROUND_SECONDS - seconds)) for _, tick, seconds in action]
    residuals = prep_errors + action_errors
    if len(residuals) < min_anchors:
        global_ok = False
    elif global_ok:
        close = sum(1 for value in residuals if value <= tolerance + 1e-9) / len(residuals)
        if not (close >= min_share and statistics.median(residuals) <= max_median + 1e-9):
            global_ok = False
    post_ok = []
    plant_t = None
    if post:
        post_secs = [row[2] for row in post]
        post_valid = (_strictly_rising(prep_ticks + action_ticks + post_ticks)
                      and not any(b > a for a, b in zip(post_secs, post_secs[1:]))
                      and all(0 <= seconds <= DEFUSE_SECONDS for seconds in post_secs))
        if post_valid:
            plant_tick = plant_tick_from_reset(fit)
            if plant_tick is not None:
                plant_t = a * plant_tick + b
                post_errors = [abs(a * tick + b - (plant_t + DEFUSE_SECONDS - seconds))
                               for _, tick, seconds in post]
                post_ok = [tick for tick, error in zip(post_ticks, post_errors)
                           if error <= tolerance + 1e-9]

    if not transitions:
        return global_ok
    prep_ok = [tick for tick, error in zip(prep_ticks, prep_errors) if error <= tolerance + 1e-9]
    action_ok = [tick for tick, error in zip(action_ticks, action_errors) if error <= tolerance + 1e-9]
    for tick in transitions:
        elapsed = a * tick + b
        if elapsed <= PREP_SECONDS:
            if not global_ok or len(prep_ok) < 2 or not (prep_ok[0] <= tick <= prep_ok[-1]):
                return False
        elif plant_t is not None and elapsed >= plant_t:
            if len(post_ok) < 2 or not (post_ok[0] <= tick <= post_ok[-1]):
                return False
        else:
            if not global_ok or len(action_ok) < 2 or not (action_ok[0] <= tick <= action_ok[-1]):
                return False
    return True




def _crawl_between(samples, start, end, seconds_per_tick):
    """Require sustained slow travel, not just two nearby endpoints."""
    duration = (end - start) * seconds_per_tick
    if not 1 <= duration <= 12:
        return False
    previous = start
    last = None
    distance = 0.0
    for tick, x, y, z, _ in samples:
        if not start <= tick <= end:
            continue
        dt = (tick - previous) * seconds_per_tick
        if not 0 <= dt <= .35:
            return False
        point = (x, y, z)
        if last is not None:
            step = math.dist(last, point)
            if step > dt + .01:
                return False
            distance += step
        previous, last = tick, point
    return (end - previous) * seconds_per_tick <= .35 and .35 <= distance / duration <= .8


def _gap_between(start, end, gaps):
    return any(start < gap <= end for gap in gaps)


def _stance_conflicts(entry, start_tick, end_tick):
    """Whether verified stance evidence contradicts a possible-prone interval."""
    rows = entry.get("raw") if isinstance(entry, dict) else entry
    if not rows:
        return False
    current = None
    for tick, value in sorted(rows, key=lambda row: int(row[0])):
        tick = int(tick)
        if tick < start_tick:
            current = value
            continue
        if tick > end_tick:
            break
        if value is None or value != 2:
            return True
    return current is not None and current != 2


def possible_prone_runs(stream, frames, owners, fit, plant_t=None, pawn_samples=None, *,
                        build=None, frame_ticks=None, stance=None, death_limits=None):
    """Bounded 3005 observations in any phase, separate from decoded stance.

    Only exact 1030/1043-byte, zero-flag records on unique roster owners count.
    A burst needs four distinct ticks no more than 0.2 s apart, a validated
    clock bracket, no snapshot coverage gap, and no verified upright/crouched
    or conflicting stance evidence. An untimed death withholds the player;
    timed deaths cap the span. Crawl extension remains between sustained bursts
    on continuous slow travel and cannot cross a coverage gap or death.
    """
    if str(build) not in POSSIBLE_PRONE_BUILDS:
        return {}
    from .scene_probe import snapshot_records
    a, b = fit.get("a"), fit.get("b", 0.0)
    if (not isinstance(a, (int, float)) or isinstance(a, bool)
            or not isinstance(b, (int, float)) or isinstance(b, bool)
            or not math.isfinite(a) or a <= 0 or not math.isfinite(b)):
        return {}
    frame_gaps = _frame_gap_ticks(frame_ticks) if frame_ticks else []
    ticks_by_handle = collections.defaultdict(list)
    for tick, handle, flags, record in snapshot_records(stream, frames):
        if (handle not in owners or flags or len(record) not in POSSIBLE_PRONE_LENGTHS
                or record[:6] != REC_MAGIC + b"\x30\x05"):
            continue
        ticks_by_handle[handle].append(tick)
    out = {}
    for handle, name in owners.items():
        death_cutoff = (death_limits or {}).get(name, math.inf)
        if death_cutoff is None:
            continue
        raw_ticks = sorted(set(ticks_by_handle.get(handle, ())))
        if not raw_ticks:
            continue
        groups = []
        for tick in raw_ticks:
            if a * tick + b >= death_cutoff:
                break
            if (not groups or (tick - groups[-1][-1]) * a > POSSIBLE_PRONE_MAX_GAP_SECONDS
                    or _gap_between(groups[-1][-1], tick, frame_gaps)):
                groups.append([])
            groups[-1].append(tick)
        groups = [g for g in groups if len(g) >= POSSIBLE_PRONE_MIN_TICKS]
        if not groups:
            continue
        stance_entry = (stance or {}).get(name)
        spans = []
        for i, group in enumerate(groups):
            if not clock_validated(fit, group):
                continue
            if _stance_conflicts(stance_entry, group[0], group[-1]):
                continue
            end = group[-1]
            if i + 1 < len(groups):
                # Repeated prone observations can stop during movement. The
                # next burst supports continuity, even beyond the last HUD
                # anchor, but never extend display past the bracketed clock.
                following = groups[i + 1][0]
                if _crawl_between(pawn_samples.get(handle, ()) if pawn_samples else (),
                                  end, following, a):
                    limit = min(following, fit["anchors"][-1][1])
                    if (limit > end and not _gap_between(end, limit, frame_gaps)
                            and not _stance_conflicts(stance_entry, end, limit)
                            and clock_validated(fit, [end, limit], tolerance=1.0)):
                        end = limit
            start_s = round(a * group[0] + b, 6)
            end_s = round(a * end + b, 6)
            if end_s <= start_s:
                continue
            if spans and start_s <= spans[-1][1] + 1e-9:
                spans[-1][1] = max(spans[-1][1], end_s)
            else:
                spans.append([start_s, end_s])
        if spans:
            out[name] = spans
    return out


def possible_prone_deaths(recorded, events):
    """Per-victim possible-prone cutoff: time, or None for an untimed death."""
    deaths = collections.defaultdict(list)
    for event in events:
        if event.get("type") in ("kill", "death") and event.get("victim"):
            deaths[event["victim"]].append(event)
    result = {}
    for name, found in deaths.items():
        found.sort(key=lambda e: e.get("feedIndex", 0))
        chosen = next((e for e in found if e["type"] == "kill" and e.get("killer")), found[0])
        at = chosen.get("t")
        if at is None:
            at = next((e["t"] for e in found if e.get("t") is not None), None)
        if at is not None:
            observed = [row[0] for row in recorded.get(name) or () if row[0] <= at]
            if observed:
                last = max(observed)
                if at - last <= DEATH_ANCHOR_MAX_SECONDS + 1e-9:
                    at = last
        result[name] = at
    return result


def header_player_ids(stream, frames, players):
    """``{username: id}`` from each player's block before the first snapshot.

    A block starts at the player's profile id and must hold exactly one id
    property before the next player's. An id that the parser gives to a
    different player means the blocks were misread, so nothing is returned.
    """
    if not frames:
        return {}
    prefix = stream[:frames[0][0]]
    profiles = {p["profileID"]: p["username"] for p in players if p.get("profileID")}
    marks = sorted((offset, profile) for profile in profiles
                   for offset in find_all(prefix, profile.encode("utf-8")))
    tags = find_all(prefix, PLAYER_ID_TAG)
    found = collections.defaultdict(set)
    for index, (offset, profile) in enumerate(marks):
        end = next((at for at, other in marks[index + 1:] if other != profile), len(prefix))
        end = min(end, offset + PLAYER_BLOCK_BYTES)
        inside = tags[bisect.bisect_right(tags, offset):bisect.bisect_left(tags, end)]
        if len(inside) == 1 and inside[0] + len(PLAYER_ID_TAG) + 8 <= len(prefix):
            value = struct.unpack_from("<Q", prefix, inside[0] + len(PLAYER_ID_TAG))[0]
            if value:
                found[profiles[profile]].add(value)
    ids = {name: next(iter(values)) for name, values in found.items() if len(values) == 1}
    owners = collections.defaultdict(set)
    for p in players:
        owners[p.get("id")].add(p["username"])
    if len(set(ids.values())) != len(ids) or any(owners.get(v, {n}) - {n} for n, v in ids.items()):
        return {}
    return ids


def with_header_ids(stream, frames, round_json):
    """A copy of ``round_json`` whose player ids are the ones pawn records use."""
    if str(round_json.get("codeVersion")) not in CHECKED_PAWN_BUILDS:
        return round_json
    players = round_json.get("players") or []
    ids = header_player_ids(stream, frames, players)
    if not ids:
        return round_json
    return {**round_json,
            "players": [{**p, "id": ids.get(p["username"], p.get("id"))} for p in players]}


_REC_MAGIC_PATTERN = re.compile(re.escape(REC_MAGIC))
_XYZ = struct.Struct("<3f")
_U64 = struct.Struct("<Q")
# Two record-type bytes read as a little-endian integer -> the hex name used as key.
_TYPE_HEX = [f"{value & 255:02x}{value >> 8:02x}" for value in range(65536)]


def _type_id(typ):
    """Little-endian integer for a two-byte record type written as hex."""
    return int(typ[0:2], 16) | int(typ[2:4], 16) << 8


_PAWN_POS_IDS = frozenset(_type_id(typ) for typ in PAWN_POS_TYPES)
_GADGET_IDS = frozenset(_type_id(typ) for typ in GADGET_TYPES)
_DESC_IDS = frozenset(_type_id(typ) for typ in DESC_TYPES)
_STANCE_IDS = frozenset(_type_id(typ) for typ in STANCE_RECORD_TYPES)
# Types whose payload may carry a heading: body yaw layouts, b801 and every 38xx.
_YAW_IDS = (frozenset(_type_id(typ) for typ in (*PAWN_YAW_OFFSETS, "b801"))
            | frozenset(0x38 | second << 8 for second in range(256)))


def scan_records(stream, frames, *, pitch=False, stance=False, extras=None):
    """Collect poses, ids and descriptor payloads in one pass.

    ``extras`` (from ``new_extras``) also receives death records and, for the
    ids it names, the records of shell entities.
    """
    pawn_samples = collections.defaultdict(list)    # handle -> [(tick,x,y,z,type)]
    gadget_samples = collections.defaultdict(list)
    pawn_yaws = collections.defaultdict(dict)       # handle -> tick -> (radians,type,field)
    pawn_pitches = collections.defaultdict(dict)    # handle -> tick -> pitch degrees
    pawn_stances = collections.defaultdict(dict)    # handle -> tick -> value or None boundary
    type_counts = collections.defaultdict(collections.Counter)
    id_votes = collections.defaultdict(collections.Counter)
    descriptors = collections.defaultdict(list)

    magic = _REC_MAGIC_PATTERN
    unpack_header = RECORD_HEADER.unpack_from
    unpack_xyz = _XYZ.unpack_from
    unpack_id = _U64.unpack_from
    isfinite = math.isfinite

    for off, tick, sz in frames:
        # Search the frame body in place; offsets are absolute in the stream. The
        # declared end is clamped so a truncated frame behaves like a slice did.
        base, end = off + 14, min(off + 12 + sz, len(stream))
        for m in magic.finditer(stream, base, end):
            i = m.start()
            if i - base < 12:
                continue
            h, z, ln = unpack_header(stream, i - 12)
            if z != 0 or ln < 18 or i + ln > end:
                continue
            ti = stream[i + 4] | stream[i + 5] << 8
            typ = _TYPE_HEX[ti]
            type_counts[h][typ] += 1
            if ln >= 200:
                pid = unpack_id(stream, i + ln - 8)[0]
                id_votes[h][pid] += 1
            if ti in _DESC_IDS and 150 <= ln <= 400:
                if len(descriptors[h]) < 2:
                    descriptors[h].append(stream[i:i + ln])
            if extras is not None:
                _scan_extra(extras, h, typ, stream, i, ln, tick, pitch)
            if ti in _PAWN_POS_IDS or ti in _GADGET_IDS:
                x, y, zz = unpack_xyz(stream, i + 6)
                if (isfinite(x) and isfinite(y) and isfinite(zz)
                        and abs(x) < 1000 and abs(y) < 1000 and abs(zz) < 1000):
                    samples = gadget_samples if ti in _GADGET_IDS else pawn_samples
                    samples[h].append((tick, x, y, zz, typ))
            if stance and ti in _STANCE_IDS:
                payload = stream[i + 6:i + ln]
                value = pawn_stance(payload, typ)
                if value is not None:
                    _merge_stance(pawn_stances[h], tick, value)
                elif stance_candidate(payload, typ):
                    # Structurally a stance record but not an observed layout:
                    # keep an explicit unknown boundary rather than a guess.
                    _merge_stance(pawn_stances[h], tick, None)
            if ti in _YAW_IDS:
                # One tagged-view lookup serves both the heading and the pitch.
                start, stop = i + 6, i + ln
                old = pawn_yaws.get(h, {}).get(tick)
                view = None
                view_done = False
                if old is None or old[2] != "body":
                    found = _body_heading_at(stream, start, stop, typ)
                    if found is None:
                        view = _tagged_view_at(stream, start, stop)
                        view_done = True
                        if view is not None:
                            found = _view_heading(view)
                    if found is not None:
                        angle, field = found
                        pawn_yaws[h][tick] = angle, typ, field
                if pitch:
                    if not view_done:
                        view = _tagged_view_at(stream, start, stop)
                    value = _pitch_from_view(view)
                    if value is not None:
                        pawn_pitches[h][tick] = value

    return pawn_samples, gadget_samples, type_counts, id_votes, descriptors, pawn_yaws, pawn_pitches, pawn_stances


def new_extras(shell_ids=()):
    return {
        "shell_ids": set(shell_ids),
        "deaths": {},                                 # (handle, type) -> first (tick, xyz)
        "bodies": set(),                              # handles with a shell body record
        "shell_owners": {},                           # handle -> player id
        "poses": collections.defaultdict(list),       # handle -> [(tick,x,y,z,type)]
        "yaws": collections.defaultdict(dict),
        "pitches": collections.defaultdict(dict),
    }


def _scan_extra(extras, h, typ, seg, i, ln, tick, pitch):
    if typ in (PAWN_DEATH_TYPE, SHELL_DEATH_TYPE) and (h, typ) not in extras["deaths"]:
        xyz = struct.unpack_from("<3f", seg, i + 6) if ln >= 18 else None
        if xyz and not all(math.isfinite(v) and abs(v) < 1000 for v in xyz):
            xyz = None
        extras["deaths"][h, typ] = tick, xyz
    if not extras["shell_ids"]:
        return
    # A second shell's id record is shorter than the ones used for pawn votes.
    if ln >= ID_RECORD_MIN_BYTES:
        pid = struct.unpack_from("<Q", seg, i + ln - 8)[0]
        if pid in extras["shell_ids"]:
            extras["shell_owners"][h] = pid
    if typ not in SHELL_TYPES:
        return
    if typ == SHELL_BODY_TYPE:
        extras["bodies"].add(h)
    xyz = struct.unpack_from("<3f", seg, i + 6)
    if all(math.isfinite(v) and abs(v) < 1000 for v in xyz):
        extras["poses"][h].append((tick, *xyz, SHELL_TYPES[typ]))
    payload = seg[i + 6:i + ln]
    found = pawn_heading(payload, SHELL_TYPES[typ])
    if found is not None:
        extras["yaws"][h][tick] = found[0], SHELL_TYPES[typ], found[1]
    if pitch and (value := pawn_pitch(payload)) is not None:
        extras["pitches"][h][tick] = value


def shell_switches(samples):
    """One player's shells as one path, and where each shell takes over.

    ``samples`` are time-sorted ``(handle, sample)``. A tick two shells both
    write keeps the one already being played. Returns the kept samples and the
    ``(tick, handle)`` that starts each run, the first run included.
    """
    out, runs = [], []
    for tick, group in itertools.groupby(samples, key=lambda row: row[1][0]):
        rows = list(group)
        handle = runs[-1][1] if runs and any(h == runs[-1][1] for h, _ in rows) else rows[0][0]
        if not runs or handle != runs[-1][1]:
            runs.append((tick, handle))
        out.extend(sample for h, sample in rows if h == handle)
    return out, runs


def map_bodies(handles, id_votes, name_by_id, players, shells, unmerged):
    """``map_handles`` for the ordinary pawns, then add the merged shells.

    A player whose shells were not merged stays unmapped: neither an id vote nor
    elimination may hand them another body, and a pawn whose winning vote is
    theirs is dropped so that elimination cannot give it to someone else.
    """
    def voted(handle):
        named = [(n, name_by_id[pid]) for pid, n in id_votes.get(handle, {}).items() if pid in name_by_id]
        return max(named, key=lambda item: item[0])[1] if named else None

    handles = [h for h in handles if voted(h) not in unmerged]
    h2n = map_handles(handles, id_votes, {pid: name for pid, name in name_by_id.items() if name not in unmerged},
                      names=[p["username"] for p in players
                             if p["username"] not in shells.values() and p["username"] not in unmerged])
    h2n.update(shells)
    return h2n


def merge_shells(extras, name_by_id, pawn_samples, pawn_yaws, pawn_pitches, players=()):
    """Fold one player's shells into a single handle.

    Only the shell being played writes positions, so the union is the player's
    path; yaw and pitch come from the shell that owns each stretch. The handle
    with the most poses carries it. Returns ``{handle: name}``, ``{handle:
    switch ticks}`` and the names left unmapped: any of ``players`` (everyone
    who plays shells) with none, and anyone whose records are not recognisably
    at most ``MAX_SHELLS`` shells.
    """
    owned = collections.defaultdict(list)
    for h, pid in extras["shell_owners"].items():
        if extras["poses"].get(h):
            owned[name_by_id[pid]].append(h)
    result, cuts, rejected = {}, {}, set()
    for name, shells in owned.items():
        if len(shells) > MAX_SHELLS or not extras["bodies"].intersection(shells):
            rejected.add(name)
            continue
        shells.sort(key=lambda h: (-len(extras["poses"][h]), h))
        primary = shells[0]
        pawn_samples[primary], runs = shell_switches(
            sorted(((h, s) for h in shells for s in extras["poses"][h]), key=lambda row: row[1][0]))
        starts = [tick for tick, _ in runs]
        for target, key in ((pawn_yaws, "yaws"), (pawn_pitches, "pitches")):
            target[primary] = {
                tick: value for h in shells for tick, value in extras[key].get(h, {}).items()
                if runs[max(0, bisect.bisect_right(starts, tick) - 1)][1] == h}
        result[primary] = name
        if starts[1:]:
            cuts[primary] = starts[1:]
        # An idle shell's record says nothing about her: keep only the record of
        # the shell she was playing last.
        record = extras["deaths"].get((runs[-1][1], SHELL_DEATH_TYPE))
        extras["deaths"].pop((primary, SHELL_DEATH_TYPE), None)
        if record:
            extras["deaths"][primary, SHELL_DEATH_TYPE] = record
    return result, cuts, rejected | set(players) - set(result.values())


def split_rows(rows, cuts):
    """``rows`` (time first, sorted) split before each cut time."""
    times = [row[0] for row in rows]
    edges = [0, *(bisect.bisect_left(times, cut) for cut in cuts), len(rows)]
    return [rows[a:b] for a, b in zip(edges, edges[1:])]


def switch_times(cut_times, tracks, digits):
    """``{name: [t]}``: the output time of each incoming shell's first row.

    Readers must not measure movement across one; ``digits`` matches the rounding
    of the rows.
    """
    found = {name: [round(t, digits) for t in cuts if t > 0]
             for name, cuts in cut_times.items() if name in tracks}
    return {name: times for name, times in found.items() if times}


def same_shell(rows, cuts, t):
    """The time-sorted ``rows`` of whichever shell was being played at ``t``."""
    return split_rows(rows, cuts)[bisect.bisect_right(cuts, t)] if cuts else rows


def switch_breaks(track, cuts):
    """``(last pose, first pose)`` around each switch in a time-sorted track."""
    times = [row[0] for row in track]
    found = []
    for cut in cuts:
        k = bisect.bisect_left(times, cut)
        if 0 < k < len(times):
            found.append((times[k - 1], times[k]))
    return found


def in_break(breaks, t):
    """Whether ``t`` falls between two shells, where no position is known."""
    return any(a + 1e-9 < t < b - 1e-9 for a, b in breaks)


def position_at(track, breaks, t, **limits):
    """``interp_pos``, but None when ``t`` falls between two shells."""
    return None if in_break(breaks, t) else interp_pos(track, t, **limits)


def fill_runs(track, cuts, tps, gap_ticks=(), hold_after=None):
    """``fill_still`` on each side of a switch, never across one.

    With ``hold_after`` the outgoing shell's last position is also held, tagged
    ``HELD``, up to but not including the incoming shell's first pose.
    """
    parts = split_rows(track, cuts)
    step = max(1, int(STILL_STEP_SECONDS * tps))
    out = []
    for index, part in enumerate(parts):
        filled = fill_still(part, tps, gap_ticks, hold_after)
        if hold_after is not None and filled and index + 1 < len(parts) and parts[index + 1]:
            last = filled[-1]
            filled = filled + [(tick, *last[1:4], HELD)
                               for tick in range(int(last[0]) + step, int(parts[index + 1][0][0]), step)]
        out.extend(filled)
    return out


def downsample_runs(track, yaw, cuts, step, heading_check):
    """``downsample`` each shell on its own, so no row mixes the two."""
    if not cuts:
        return downsample(track, yaw, step, heading_check)
    out = []
    for part, facing in zip(split_rows(track, cuts), split_rows(yaw, cuts)):
        if not part or part[-1][0] < 0.0:
            continue  # over before the round clock starts
        rows = downsample(part, facing, step, heading_check)
        while out and rows and out[-1][0] >= rows[0][0]:
            out.pop()
        out.extend(rows)
    return out


def full_rate_runs(track, yaw, cuts, pitch):
    """``full_rate`` each shell on its own: no row lies between two shells."""
    if not cuts:
        return full_rate(track, yaw, pitch)
    pitch_rows = sorted((pitch or {}).items())
    out = []
    for part, facing, tilt in zip(split_rows(track, cuts), split_rows(yaw, cuts), split_rows(pitch_rows, cuts)):
        out.extend(full_rate(part, facing, dict(tilt)))
    return out


def holograms(handles, id_votes, name_by_id, pawn_samples, names):
    """Extra pawns carrying the id of a player in ``names`` (Iana).

    The body is the handle that both appears first and has the most poses; when
    no single handle does, nothing is dropped and the player stays unmapped.
    """
    claims = collections.defaultdict(list)
    for h in handles:
        named = [(n, pid) for pid, n in id_votes.get(h, {}).items() if name_by_id.get(pid) is not None]
        if named:
            claims[name_by_id[max(named)[1]]].append(h)
    drop = set()
    for name in names:
        found = claims.get(name, [])
        if len(found) < 2 or not all(pawn_samples.get(h) for h in found):
            continue
        first = min(found, key=lambda h: min(s[0] for s in pawn_samples[h]))
        if first == max(found, key=lambda h: len(pawn_samples[h])):
            drop.update(h for h in found if h != first)
    return drop


def death_stop_ok(stop, death, record=None, last=None):
    """Whether a victim's pawn agrees with the feed death at ``death`` seconds.

    ``stop`` is its last movement, ``record`` its first death record as
    ``(seconds, xyz)`` and ``last`` the position of its last recorded pose. A
    pawn that moves more than the limit after the death always fails. One that
    stopped earlier writes nothing while standing still, so it passes only when
    its own death record is near the death in time and near that pose in space;
    a track with its ending missing is not. A victim who stood still through a
    missing ending cannot be told apart and passes.
    """
    if stop is None or stop - death > DEATH_ANCHOR_MAX_SECONDS + 1e-9:
        return False
    if death - stop <= DEATH_ANCHOR_MAX_SECONDS + 1e-9:
        return True
    if record is None or record[1] is None or last is None:
        return False
    return (abs(record[0] - death) <= DEATH_ANCHOR_MAX_SECONDS + 1e-9
            and math.dist(record[1], last) <= DEATH_RECORD_MAX_MOVE_M)


def roster_expected(round_json):
    """Players a round should have: 10 in a 5v5 mode, else the header count."""
    mode = (round_json.get("gamemode") or {}).get("name") if isinstance(round_json.get("gamemode"), dict)         else round_json.get("gamemode")
    key = re.sub(r"[^a-z]", "", str(mode or "").casefold())
    return 10 if key in FIVE_V_FIVE_MODES else len(round_json.get("players") or [])


def feed_strangers(round_json):
    """Kill-feed names that the round header does not list."""
    roster = {p.get("username") for p in round_json.get("players") or []}
    names = set()
    for event in round_json.get("matchFeedback") or []:
        if event.get("type", {}).get("name", "").lower() in ("kill", "death"):
            names.update(n for n in (event.get("username"), event.get("target")) if n)
    return sorted(names - roster)


def pawn_handles(type_counts):
    out = []
    for h, counts in type_counts.items():
        if any(counts.get(t, 0) > 50 for t in PAWN_TYPES):
            out.append(h)
    return out


def map_handles(handles, id_votes, name_by_id, names=None):
    """Map pawn handles to usernames; last-8-byte id rule + elimination.

    ``names`` is every player still to be placed. It defaults to the names in
    ``name_by_id``, which misses players whose ids collide.
    """
    mapping = {}
    for h in handles:
        best_name, best_n = None, 0
        for pid, n in id_votes.get(h, {}).items():
            nm = name_by_id.get(pid)
            if nm is not None and n > best_n:
                best_name, best_n = nm, n
        if best_name is not None:
            mapping[h] = best_name

    counts = collections.Counter(mapping.values())
    mapping = {h: name for h, name in mapping.items() if counts[name] == 1}
    wanted = dict.fromkeys(name_by_id.values() if names is None else names)
    missing = [nm for nm in wanted if nm not in mapping.values()]
    mapless = sorted(h for h in handles if h not in mapping)
    if len(mapless) == len(missing) == 1:
        mapping[mapless[0]] = missing[0]

    return mapping


def unique_owner_map(handles, id_votes, name_by_id):
    """Map handles to names only from a unique direct roster-owner vote.

    Only player ids that name a roster profile count. The handle must have one
    clearly winning roster id (no tie) and that name must not be shared with
    another handle. Unlike :func:`map_handles` there is no last-resort fallback,
    so an ambiguous pawn keeps its raw stance by handle (Custom inspection)
    rather than acquiring a guessed name.
    """
    direct = {}
    for h in handles:
        votes = id_votes.get(h) or {}
        named = [(pid, count) for pid, count in votes.items() if name_by_id.get(pid) is not None]
        if not named:
            continue
        named.sort(key=lambda item: item[1], reverse=True)
        if len(named) > 1 and named[0][1] == named[1][1]:
            continue
        direct[h] = name_by_id[named[0][0]]
    counts = collections.Counter(direct.values())
    return {h: name for h, name in direct.items() if counts[name] == 1}


def merge_poses(samples, pref):
    """Merge position records, keeping one pose per tick."""
    by_tick = {}
    for tick, x, y, z, typ in samples:
        cur = by_tick.get(tick)
        if cur is None or pref.get(typ, 9) < pref.get(cur[3], 9):
            by_tick[tick] = (x, y, z, typ)
    return [(tick, v[0], v[1], v[2]) for tick, v in sorted(by_tick.items())]


def gadget_player_ids(players, shared):
    """``(packed id, name)`` pairs to look for in gadget records.

    An id in ``shared`` belongs to several players, so it names none of them.
    """
    return [(struct.pack("<Q", p["id"]), p["username"]) for p in players if p["id"] not in shared]


def owner_of(handle, descriptors, player_ids, name_by_id):
    votes = collections.Counter()
    for payload in descriptors.get(handle, []):
        for pid, nm in player_ids:
            if payload.find(pid) != -1:
                votes[nm] += 1
    if not votes:
        return None
    return votes.most_common(1)[0][0]


# ---------------------------------------------------------------- geometry


def _has_hole(holes, left, right):
    return bisect.bisect_left(holes, right) > bisect.bisect_right(holes, left)


def fill_still(track, tps, gap_ticks=(), hold_after=None):
    """Fill silences in a merged ``(tick, x, y, z)`` track.

    Between two records at the same spot the player stood still, unless the
    recording has a hole there: added rows end in ``STILL``. With
    ``hold_after`` seconds, any longer silence keeps the last recorded position
    instead, in rows that end in ``HELD``. Recorded rows stay four wide.
    """
    out = []
    holes = sorted(gap_ticks)
    step = max(1, int(STILL_STEP_SECONDS * tps))
    for left, right in zip(track, track[1:]):
        out.append(left)
        gap = (right[0] - left[0]) / tps
        still = (gap > STILL_MIN_GAP_SECONDS
                 and math.hypot(right[1] - left[1], right[2] - left[2]) <= STILL_MAX_MOVE_M
                 and abs(right[3] - left[3]) <= STILL_MAX_MOVE_M
                 and not _has_hole(holes, left[0], right[0]))
        if not still and (hold_after is None or gap <= hold_after):
            continue
        for tick in range(int(left[0]) + step, int(right[0]), step):
            f = (tick - left[0]) / (right[0] - left[0]) if still else 0
            out.append((tick, *(left[i] + (right[i] - left[i]) * f for i in (1, 2, 3)),
                        STILL if still else HELD))
    out.extend(track[-1:])
    return out


def hold_until(track, end):
    """Keep the last position in a ``(seconds, x, y, z)`` track until ``end``."""
    if not track or end is None:
        return track
    last = track[-1]
    count = math.ceil((end - last[0]) / STILL_STEP_SECONDS - 1e-9)
    return track + [(min(last[0] + i * STILL_STEP_SECONDS, end), *last[1:4], HELD)
                    for i in range(1, count + 1)]


def fill_facing(yaw, hole_times=(), hold=False):
    """Repeat a facing across silences that end within ``HELD_FACING_MAX_DEG`` of it.

    ``yaw`` holds ``(seconds, radians, record type, field)`` rows. Added rows
    carry the facing recorded before the silence and the record type ``STEADY``.
    With ``hold`` every silence keeps the last facing (``HELD``).
    """
    out = []
    holes = sorted(hole_times)
    for left, right in zip(yaw, yaw[1:]):
        out.append(left)
        gap = right[0] - left[0]
        if gap <= STILL_MIN_GAP_SECONDS:
            continue
        steady = (ang_diff_deg(left[1], right[1]) <= HELD_FACING_MAX_DEG
                  and not _has_hole(holes, left[0], right[0]))
        if not (steady or hold):
            continue
        count = math.ceil(gap / STILL_STEP_SECONDS - 1e-9) - 1
        out.extend((left[0] + i * STILL_STEP_SECONDS, left[1], STEADY if steady else HELD, None)
                   for i in range(1, count + 1))
    out.extend(yaw[-1:])
    return out


def row_tag(track, times, t):
    """``STILL``/``HELD`` when ``t`` falls on or next to an added row, else None."""
    k = bisect.bisect_right(times, t)
    if k and times[k - 1] == t:
        row = track[k - 1]
        if len(row) <= 4:
            return None
        return HELD if row[4] == HELD else STILL
    left = track[k - 1] if k > 0 else None
    right = track[k] if k < len(track) else None
    left_tagged = left is not None and len(left) > 4
    right_tagged = right is not None and len(right) > 4
    if (left_tagged and left[4] == HELD) or (right_tagged and right[4] == HELD):
        return HELD
    return STILL if left_tagged or right_tagged else None


def interp_pos(track, t, times=None, *, max_gap=None, max_edge=None):
    if not track:
        return None
    if t <= track[0][0]:
        return track[0][1:4] if max_edge is None or track[0][0] - t <= max_edge else None
    if t >= track[-1][0]:
        return track[-1][1:4] if max_edge is None or t - track[-1][0] <= max_edge else None
    k = bisect.bisect_right(times if times is not None else [p[0] for p in track], t)
    a, b = track[k - 1], track[k]
    dt = b[0] - a[0]
    if dt <= 1e-9 or t == a[0]:
        return a[1], a[2], a[3]
    if max_gap is not None and dt > max_gap + 1e-9:
        return None
    f = (t - a[0]) / dt
    return (a[1] + (b[1] - a[1]) * f,
            a[2] + (b[2] - a[2]) * f,
            a[3] + (b[3] - a[3]) * f)


def heading_at(yaw, t, max_age=0.5, future_age=0.25, times=None):
    """Use the last yaw at or before t; only fall back a little forward.

    Kill-feed packets can trail the shot by a fraction of a second, and b803
    records have gaps on some entities, so a short lookahead is tolerated.
    ``times`` is the precomputed ``[p[0] for p in yaw]``; pass it when calling
    in a loop so the list is not rebuilt per call.
    """
    if not yaw:
        return None
    ts = times if times is not None else [p[0] for p in yaw]
    k = bisect.bisect_right(ts, t) - 1
    cand = None
    if k >= 0 and t - ts[k] <= max_age:
        cand = yaw[k]
    elif k + 1 < len(yaw) and ts[k + 1] - t <= future_age:
        cand = yaw[k + 1]
    if cand is None:
        return None
    return cand[1]


def ang_diff_deg(a, b):
    return abs(math.degrees((a - b + math.pi) % (2.0 * math.pi) - math.pi))


def signed_deg(rad, digits):
    value = round((math.degrees(rad) + 180) % 360 - 180, digits)
    return 180.0 if value == -180 else value


def pitch_at(series, t, max_age=0.25, future_age=0.1, times=None):
    """Observed view pitch (degrees, positive up) at ``t`` from ``[(t, value)]``, or None.

    Same window rule as ``heading_at``: the last reading at or before ``t``
    inside ``max_age``, else a reading at most ``future_age`` after it.
    ``times`` is the precomputed ``[row[0] for row in series]``; callers that
    look up many shots for one owner pass it so the list is built once.
    """
    if not series:
        return None
    if times is None:
        times = [row[0] for row in series]
    k = bisect.bisect_right(times, t) - 1
    if k >= 0 and t - series[k][0] <= max_age:
        return series[k][1]
    if k + 1 < len(series) and series[k + 1][0] - t <= future_age:
        return series[k + 1][1]
    return None


def shot_positions(tracks, ammo, time_for_tick, yaws, pitches=None, cuts=None):
    """Sparse activity anchors from accepted pawn poses, with no endpoint hold.

    ``heading`` is the direction the player was recorded facing at the shot, in
    track degrees, or null. ``pitch`` is the observed view pitch in degrees,
    positive looking up, or null when the build is unchecked or no reading is
    near the shot. The upward sign was checked against kills with the victim
    above the shooter; no kill with the victim clearly below existed in the saved
    matches, so the downward sign is unverified (docs/research/REPLAY_SCENES.md,
    ``research/native/shot_pitch_check.py``). Neither value is a bullet path.
    ``pitches`` maps owner to a time-sorted ``[(seconds, degrees)]``. ``cuts``
    maps owner to the times of a change of shell; a heading or pitch is never
    taken from the other side of one.
    """
    pitches = pitches or {}
    pitch_times = {owner: [row[0] for row in series] for owner, series in pitches.items()}
    yaw_times = {}
    out = []
    times = {}
    for weapon in ammo["weapons"]:
        owner = weapon.get("owner")
        track = tracks.get(owner)
        if not track or not weapon.get("ownerBasis"):
            continue
        if owner not in times:
            times[owner] = [p[0] for p in track]
        for drop in weapon["shots"]:
            tick, start = drop.get("tick"), drop.get("fromT")
            if (tick is None or start is None or drop.get("timeUnknown")
                    or drop.get("timeBasis") != "group_tick" or drop.get("rounds", 0) <= 0):
                continue
            # The counter is written when it changes, so the age of the previous
            # reading says nothing about when this drop happened.
            # Assess *unrounded* elapsed time so an exact group match next to a
            # gap can never be mistaken for interpolation into that gap.
            t = time_for_tick(tick)
            if t is None or not 0 <= start < t:
                continue
            pos = interp_pos(track, t, times[owner], max_gap=.32, max_edge=0)
            if pos is not None:
                x, y, z = (round(v, 3) for v in pos)
                cut = (cuts or {}).get(owner)
                rows = same_shell(yaws.get(owner) or [], cut, t)
                if not cut and owner not in yaw_times:
                    yaw_times[owner] = [row[0] for row in rows]
                facing = heading_at(rows, t, max_age=.25, future_age=.1,
                                    times=None if cut else yaw_times[owner])
                series = same_shell(pitches.get(owner) or [], cut, t)
                out.append({"owner": owner, "time": round(t, 6), "x": x, "y": y, "z": z,
                            "heading": signed_deg(facing, 1) if facing is not None else None,
                            "pitch": (round(tilt, 1) if (tilt := pitch_at(series, t, times=None if cut else pitch_times.get(owner))) is not None else None)})
    return out


def downsample(track, yaw, step, heading_check):
    """Resample to ``step`` seconds without ever bridging an observed gap.

    A grid point that falls strictly inside a pose gap longer than
    ``MAX_GAP_SECONDS`` is omitted.  The surviving samples keep their real
    timestamps, so downstream interpolation can see the gap and refuse to draw
    a straight line across it. ``fill_still`` rows close a gap; grid points that
    exist only because of them carry its tag as a sixth value.
    """
    if not track:
        return []
    t0 = max(0.0, track[0][0])
    t1 = track[-1][0]
    if t1 - t0 < 1e-6:
        return [[round(max(0.0, track[0][0]), 2), round(track[0][1], 2),
                 round(track[0][2], 2), round(track[0][3], 2), None]]
    times = [p[0] for p in track]
    yaw_times = [p[0] for p in yaw] if yaw else None
    recorded = [p[0] for p in track if len(p) < 5]
    out = []
    n = int(math.floor((t1 - t0) / step))
    for i in range(n + 1):
        t = t0 + i * step
        right_index = bisect.bisect_right(times, t)
        left = times[max(0, min(right_index - 1, len(times) - 1))]
        right = times[min(right_index, len(times) - 1)]
        if right - left > MAX_GAP_SECONDS and left < t < right:
            continue
        p = interp_pos(track, t, times)
        head = heading_at(yaw, t, max_age=2.0, times=yaw_times) if heading_check else None
        hd = None
        if head is not None:
            hd = signed_deg(head, 1)
        row = [round(t, 2), round(p[0], 2), round(p[1], 2), round(p[2], 2), hd]
        k = bisect.bisect_right(recorded, t)
        if k == len(recorded) and t > recorded[-1]:
            row.append(HELD)
        elif k < len(recorded) and recorded[k] - recorded[k - 1] > MAX_GAP_SECONDS and t > recorded[k - 1]:
            row.append(row_tag(track, times, t))
        out.append(row)
    return out


def full_rate(track, yaw, pitch=None):
    """Time-union of positions and observed yaw/pitch; only position interpolates.

    Extra columns carry the yaw record type and whether XYZ was observed
    (``STILL`` inside a silence closed by ``fill_still``).
    Yaw-only samples never extend a position track past its observed bounds.
    """
    if not track:
        return []
    yaw_by_t = {t: (angle, typ) for t, angle, typ, _field in yaw}
    pitch_by_t = pitch or {}
    xyz_by_t = {row[0]: row[1:4] for row in track}
    times = list(xyz_by_t)
    track = [row for row in track if xyz_by_t[row[0]] == row[1:4]] if len(times) != len(track) else track
    yaw_times = [row[0] for row in yaw]
    out = []
    rotation_times = yaw_by_t.keys() | pitch_by_t.keys()
    for t in sorted(xyz_by_t.keys() | {t for t in rotation_times if times[0] <= t <= times[-1]}):
        if t < 0.0:
            continue
        xyz = xyz_by_t.get(t)
        pos = xyz if xyz is not None else interp_pos(track, t, times, max_gap=MAX_AIM_POSITION_GAP_SECONDS)
        if pos is None:
            continue
        x, y, z = pos
        angle, typ = yaw_by_t.get(t, (None, None))
        tilt = pitch_by_t.get(t)
        if angle is None and tilt is not None:
            # A pitch row inside a steady silence shares its facing.
            k = bisect.bisect_right(yaw_times, t)
            if 0 < k < len(yaw) and STEADY in (yaw[k - 1][2], yaw[k][2]):
                angle, typ = yaw[k - 1][1], STEADY
        hd = signed_deg(angle, 2) if angle is not None else None
        out.append([round(t, 3), round(x, 3), round(y, 3), round(z, 3),
                    hd, typ, row_tag(track, times, t) or xyz is not None, round(tilt, 2) if tilt is not None else None])
    return out


def death_cutoffs(tracks, events):
    """Per-victim limit for rotation-only rows, matching the Aim death anchor.

    ``tracks`` are full-rate rows. The death event is the victim's first named
    kill in feed order, else the first death; an untimed one borrows a timed
    duplicate. The limit is the last observed pose at or before that time and
    at most ``DEATH_ANCHOR_MAX_SECONDS`` earlier, else the event time itself.
    ``None`` means the victim's death has no time.
    """
    deaths = collections.defaultdict(list)
    for event in events:
        if event.get("type") in ("kill", "death") and event.get("victim"):
            deaths[event["victim"]].append(event)
    result = {}
    for name, found in deaths.items():
        found.sort(key=lambda e: e.get("feedIndex", 0))
        chosen = next((e for e in found if e["type"] == "kill" and e.get("killer")), found[0])
        at = chosen.get("t")
        if at is None:
            at = next((e["t"] for e in found if e.get("t") is not None), None)
        if at is not None:
            observed = [row[0] for row in tracks.get(name) or [] if row[6]]
            k = bisect.bisect_right(observed, at) - 1
            if k >= 0 and at - observed[k] <= DEATH_ANCHOR_MAX_SECONDS + 1e-9:
                at = observed[k]
        result[name] = at
    return result


def rotation_only(poses, yaws, pitches, to_sec, *, died=False, cutoff=None, breaks=()):
    """Observed yaw/pitch ticks that ``full_rate`` leaves out for lack of a position.

    ``poses`` is the merged ``(tick, x, y, z)`` track, ``yaws`` maps tick to
    ``(radians, record type, field)`` and ``pitches`` maps tick to degrees.
    Rows follow ``ROTATION_ONLY_COLUMNS``. Nothing is held or interpolated and
    no position is attached. Rows later than a victim's ``cutoff`` are only
    counted. With ``died`` and no ``cutoff`` (untimed death) rows that have no
    later observed pose are counted the same way. Returns ``None`` if nothing
    was left out.
    """
    track = [(to_sec(row[0]), *row[1:4]) for row in poses]
    times = [row[0] for row in track]
    observed = set(times)
    rows, gaps, after_death = [], [], 0
    for tick in sorted(yaws.keys() | pitches.keys()):
        t = to_sec(tick)
        if t < 0.0 or t in observed:
            continue
        if not track:
            reason = "no_pose_track"
        elif t < times[0]:
            reason = "before_first_pose"
        elif t > times[-1]:
            reason = "after_last_pose"
        elif in_break(breaks, t) or interp_pos(track, t, times, max_gap=MAX_AIM_POSITION_GAP_SECONDS) is None:
            reason = "pose_gap"
        else:
            continue
        if died and (round(t, 3) > cutoff + 1e-9 if cutoff is not None
                     else reason in ("after_last_pose", "no_pose_track")):
            after_death += 1
            continue
        if reason == "pose_gap":
            k = bisect.bisect_right(times, t)
            gap = [poses[k - 1][0], poses[k][0]]
            if not gaps or gaps[-1] != gap:
                gaps.append(gap)
        angle, typ, field = yaws.get(tick, (None, None, None))
        tilt = pitches.get(tick)
        rows.append([int(tick), round(t, 3),
                     signed_deg(angle, 2) if angle is not None else None, typ, field,
                     round(tilt, 2) if tilt is not None else None, reason])
    if not rows and not after_death:
        return None
    return {
        "rows": rows,
        "poseTicks": [poses[0][0], poses[-1][0]] if poses else None,
        "poseGapTicks": gaps,
        "deathCutoffT": cutoff,
        "omittedAfterDeath": after_death,
    }


def prep_poses(tracks, yaws, ammo):
    """Keep original heading timestamps near timed prep updates for 5 Hz clients.

    The display grid can hold a heading for two seconds. Never use it as
    evidence of direction at an update. Keep only simultaneous observed XYZ.
    """
    times = collections.defaultdict(list)
    for entity in ammo.get("weapons", []):
        name = entity.get("owner")
        if not name or not entity.get("ownerBasis"):
            continue
        for update in entity.get("shots", []):
            t = update.get("t")
            if (t is not None and 0 <= t < PREP_SECONDS and not update.get("timeUnknown")
                    and update.get("timeBasis") == "group_tick"):
                times[name].append(t)
    result = {}
    for name, updates in times.items():
        updates.sort()
        positions = {t: (x, y, z) for t, x, y, z in tracks.get(name, []) if 0 <= t < PREP_SECONDS}
        rows = []
        for t, angle, *_ in yaws.get(name, []):
            if t not in positions:
                continue
            at = round(t, 3)
            i = bisect.bisect_left(updates, at)
            if i < len(updates) and updates[i] - at <= .15:
                rows.append([at, *(round(v, 3) for v in positions[t]), signed_deg(angle, 2)])
        if rows:
            result[name] = rows
    return result


def death_feed(feedback, feed):
    """Join a packet only to its exact JSON pair; retain the JSON feed order."""
    packets = collections.defaultdict(collections.deque)
    for offset, killer, victim in feed:
        packets[killer, victim].append(offset)
    planted = False
    for index, event in enumerate(feedback):
        kind = event.get("type", {}).get("name", "").lower()
        if kind == "defuserplantcomplete":
            planted = True
        if kind not in ("kill", "death"):
            continue
        killer = event.get("username") if kind == "kill" else None
        victim = event.get("target") if kind == "kill" else event.get("username") or event.get("target")
        offsets = packets[killer, victim] if kind == "kill" else None
        yield index, event, kind, killer, victim, offsets.popleft() if offsets else None, planted


# ---------------------------------------------------------------- feed


_FEED_MAGIC_PATTERN = re.compile(re.escape(FEED_MAGIC))
_FEED_NAME_PATTERN = re.compile(rb'([\x20-\x7e]{3,})"')


def parse_feed(stream, frames, player_names):
    names = set(player_names)
    end = frame_end(stream, frames)
    packets = []
    for m in _FEED_MAGIC_PATTERN.finditer(stream, end):
        off = m.start()
        raw = stream[off:off + 160]
        found = [t.decode("latin1") for t in _FEED_NAME_PATTERN.findall(raw)]
        found = [q for q in found if q in names]
        if len(found) >= 2:
            packets.append((off, found[0], found[1]))
    # kill-feed packets repeat earlier entries; keep the first occurrence of a pair
    seen = set()
    deduped = []
    for p in packets:
        key = (p[1], p[2])
        if key in seen:
            continue
        seen.add(key)
        deduped.append(p)
    return deduped


def tick_at_offset(anchors, off):
    """Tick at a stream offset, interpolated between clock anchors.

    Needs two anchors at distinct offsets; returns ``None`` otherwise (a single
    anchor gives no rate, and no anchor gives no tick at all).
    """
    usable = []
    for anchor in sorted(anchors, key=lambda a: a[0]):
        if not usable or anchor[0] != usable[-1][0]:
            usable.append(anchor)
    if len(usable) < 2:
        return None
    ao = [a[0] for a in usable]
    k = max(0, min(bisect.bisect_right(ao, off) - 1, len(usable) - 2))
    (o1, t1, _s1), (o2, t2, _s2) = usable[k], usable[k + 1]
    return t1 + (t2 - t1) * (off - o1) / (o2 - o1)


def event_time(off, secs, planted, anchors, a, b, plant_t):
    """Timing of one feed event: ``(t, tick, timestampSource)``.

    An exact packet match uses two usable clock anchors; packet timing outside
    those anchors is extrapolated. Without two anchors fall back to the feed
    clock, or leave the time unknown.
    """
    if off is not None:
        tick = tick_at_offset(anchors, off)
        if tick is not None:
            return a * tick + b, tick, "packet"
    if secs is None or (planted and plant_t is None):
        return None, None, "unknown"
    t = plant_t + DEFUSE_SECONDS - secs if planted and plant_t is not None else ROUND_SECONDS - secs
    return t, (t - b) / a, "feed_clock"


def feedback_elapsed(secs, kind, after_plant, plant_t, action_seen):
    """Resolve a feedback countdown without defaulting missing clocks to zero."""
    if type(secs) not in (int, float) or not math.isfinite(secs) or secs < 0:
        return None
    if after_plant:
        return plant_t + DEFUSE_SECONDS - secs if plant_t is not None and secs <= DEFUSE_SECONDS else None
    if kind == "locateobjective" and not action_seen and secs <= PREP_SECONDS:
        return PREP_SECONDS - secs
    return ROUND_SECONDS - secs if secs <= ACTION_SECONDS else None


def plant_elapsed_from_feedback(feedback):
    for event in feedback:
        if event.get("type", {}).get("name", "").lower() != "defuserplantcomplete":
            continue
        secs = event.get("timeInSeconds")
        # A value in the defuse-clock range may already be after the reset.
        if type(secs) in (int, float) and DEFUSE_SECONDS < secs <= ACTION_SECONDS:
            return ROUND_SECONDS - secs
    return None


def packet_bracketed(off, anchors):
    """Whether the packet is inside the span of two distinct clock offsets."""
    if off is None or not anchors:
        return False
    first = min(anchor[0] for anchor in anchors)
    last = max(anchor[0] for anchor in anchors)
    return first < last and first <= off <= last


# ---------------------------------------------------------------- floors


def cluster_floors(zs):
    """Cluster pawn z over all rounds into floor bands.

    The density peaks are roughly ground floor, a second floor and Roof; low
    samples can be attacker spawns outside the building (Coastline exterior),
    so the lowest band is labelled Outside when the map sits near z = 0.  A map
    whose observations are already elevated (Lair runs about 27-41 m) has no
    Outside band: its lowest cluster is a basement.

    Band edges are the density valleys between those peaks.  The histogram is
    never capped at a fixed height: clamping z to 20 m collapsed Lair's whole
    range into one band.  The valley windows are shifted with the data so the
    same method works for ground-level and elevated maps.
    """
    if not zs:
        return []
    width = 0.25
    lo = max(-5.0, min(zs))
    hi = max(zs)
    if hi <= lo:
        hi = lo + width
    nbins = max(1, int((hi - lo) / width) + 1)
    hist = [0] * nbins
    for z in zs:
        b = int((z - lo) / width)
        if 0 <= b < nbins:
            hist[b] += 1
    smooth = [sum(hist[max(0, i - 2):min(nbins, i + 3)]) for i in range(nbins)]

    def valley(za, zb):
        ia = max(0, int((za - lo) / width))
        ib = min(nbins - 1, int((zb - lo) / width))
        if ia > ib:
            return (za + zb) / 2.0
        j = min(range(ia, ib + 1), key=lambda k: smooth[k])
        return lo + (j + 0.5) * width

    # Keep the original windows for a map whose base is near z = 0; move them
    # with an elevated map so they still bracket the real valleys.
    bottom = min(zs)
    # Ignore a sparse, detached low tail when anchoring the valley windows.
    # Its poses still contribute to the lowest band and its extent.
    if len(zs) >= 8:
        supported = sorted(zs)[max(1, len(zs) // 100)]
        if supported - bottom > 2.0:
            bottom = supported
    shift = 0.0 if bottom < 3.0 else bottom - 0.5
    b1 = valley(shift + 2.0, shift + 3.2)
    b2 = valley(shift + 4.2, shift + 6.0)
    b3 = valley(shift + 8.0, shift + 9.8)
    low, high = min(zs), max(zs)
    edges = [low, *(min(high, max(low, round(b, 2))) for b in (b1, b2, b3)), high]
    # Only a map with low samples near ground level has an Outside band.
    names = ["Outside" if bottom < 3.0 else "B", "1F", "2F", "Roof"]
    if low == high:
        return [{"name": names[0], "zMin": low, "zMax": high}]

    floors = []
    for idx in range(4):
        z0, z1 = edges[idx], edges[idx + 1]
        if idx < 3 and z1 <= z0:
            continue
        # The first band to reach the observed ceiling owns the upper edge.
        n = sum(1 for z in zs if z0 <= z < z1 or z == z1 == high)
        if n == 0:
            continue
        floors.append({"name": names[idx], "zMin": z0, "zMax": z1})
        if z1 == high:
            break
    return floors or [{"name": names[0], "zMin": low, "zMax": high}]


# ---------------------------------------------------------------- round


def process_round(rec_path, round_json, round_number, caveats, full=False):
    """Decode one round.  ``full=True`` keeps every pose sample (see ``full_rate``)
    instead of the default 5 Hz resample and adds ``rotationOnly`` (see
    ``rotation_only``); everything else is identical."""
    stream = load_stream(rec_path)
    anchors = parse_anchors(stream)
    if has_extended_custom_clock(stream, round_json, anchors):
        raise UnsupportedRoundClock(f"Round {round_number}: extended Custom Match countdown is not calibrated for native playback.")
    frames = find_frames(stream)
    if not frames:
        raise RuntimeError("no snapshot frames in %s" % rec_path)

    fit = clock_fit(anchors)
    a, b, tps = fit["a"], fit["b"], fit["tps"]
    to_sec = lambda tick: a * tick + b

    # Require a checked build from the paired metadata; all other builds leave
    # pitch and stance null, even if their payload happens to contain the tags.
    build = round_json.get("codeVersion")
    pitch_checked = builds.supports("pitch", build)
    pitch_supported = full and pitch_checked
    stance_scope = stance_supported(build)
    checked_pawns = str(build) in CHECKED_PAWN_BUILDS
    round_json = with_header_ids(stream, frames, round_json)
    players = round_json["players"]
    operator = {p["username"]: (p.get("operator") or {}).get("name") for p in players}
    # An id the parser repeats across players names nobody.
    shared = {pid for pid, count in collections.Counter(p["id"] for p in players).items() if count > 1}
    name_by_id = {p["id"]: p["username"] for p in players if p["id"] not in shared}
    # The recorder's roster id in r6-dissect's players[] can differ from the
    # profile id written in its descriptor records; recordingPlayerID carries
    # the descriptor id. Add it only as an alias for the matching profile.
    recording_id = round_json.get("recordingPlayerID")
    recording_profile = round_json.get("recordingProfileID")
    if recording_id is not None and recording_profile:
        for player in players:
            if player.get("profileID") == recording_profile:
                name_by_id.setdefault(recording_id, player["username"])
                break
    extras = new_extras(pid for pid, name in name_by_id.items()
                        if checked_pawns and operator.get(name) == "Skopos")
    pawn_samples, gadget_samples, type_counts, id_votes, descriptors, pawn_yaws, pawn_pitches, pawn_stances = scan_records(
        stream, frames, pitch=pitch_checked, stance=stance_scope, extras=extras)
    handles = pawn_handles(type_counts)

    player_ids = gadget_player_ids(players, shared)
    shells, shell_cuts, unmerged = merge_shells(
        extras, name_by_id, pawn_samples, pawn_yaws, pawn_pitches,
        [name for name, op in operator.items() if checked_pawns and op == "Skopos"])
    extra_bodies = holograms(handles, id_votes, name_by_id, pawn_samples,
                             [name for name, op in operator.items() if checked_pawns and op == "Iana"])
    h2n = map_bodies([h for h in handles if h not in extra_bodies and h not in shells
                      and not (h in extras["shell_owners"] and h in extras["poses"])], id_votes, name_by_id,
                     players, shells, unmerged)
    n2h = {v: k for k, v in h2n.items()}
    stance_owners = unique_owner_map(handles, id_votes, name_by_id) if stance_scope else {}
    frame_ticks = [frame[1] for frame in frames]
    raw_stance = stance_tracks(pawn_stances, stance_owners, frame_ticks=frame_ticks)
    stance_transitions = [row[0] for entry in raw_stance.values() for row in entry["raw"]]
    stance_timed = stance_scope and clock_validated(fit, stance_transitions)

    teams = round_json["teams"]

    # merge pose tracks and convert ticks to seconds
    tracks = {}
    pose_ticks = {}
    recorded = {}  # real position records only
    facings = {}   # yaws with steady silences filled; at 5 Hz every silence
    frame_gaps = _frame_gap_ticks(frame_ticks)
    yaws = {}
    end_t = {}
    cut_times = {}  # where a player changes shell, in seconds
    breaks = {}
    for h, name in h2n.items():
        track = merge_poses(pawn_samples.get(h, []), PAWN_PREF)
        recorded[name] = [(to_sec(p[0]), p[1], p[2], p[3]) for p in track]
        # Full rate feeds aim metrics, so it never carries a merely held value.
        cuts = shell_cuts.get(h, [])
        track = fill_runs(track, cuts, tps, frame_gaps, None if full else MAX_GAP_SECONDS)
        pose_ticks[name] = track
        track = [(to_sec(p[0]), *p[1:]) for p in track]
        yaw = [(to_sec(t), *heading) for t, heading in sorted(pawn_yaws.get(h, {}).items())]
        tracks[name] = track
        yaws[name] = yaw
        cut_times[name] = [to_sec(tick) for tick in cuts]
        breaks[name] = switch_breaks(recorded[name], cut_times[name])
        holes = [to_sec(tick) for tick in frame_gaps]
        parts = split_rows(yaw, cut_times[name])
        for index, part in enumerate(parts):
            facing = fill_facing(part, holes, hold=not full)
            if not full and facing and index + 1 < len(parts):
                end = cut_times[name][index]
                if end > facing[-1][0]:
                    facing = fill_facing([*facing, (end, facing[-1][1], HELD, None)], hold=True)[:-1]
            parts[index] = facing
        facings[name] = [row for part in parts for row in part]
        end_t[name] = track[-1][0] if track else 0.0

    # plant timing
    feedback = round_json.get("matchFeedback") or []
    plant_tick = plant_tick_from_reset(fit)
    plant_timestamp_source = "clock_reset" if plant_tick is not None else None
    if plant_tick is None:
        fallback_plant_t = plant_elapsed_from_feedback(feedback)
        if fallback_plant_t is not None:
            plant_tick = (fallback_plant_t - b) / a
            plant_timestamp_source = "feed_clock"
    plant_t = to_sec(plant_tick) if plant_tick is not None else None

    # classify anchor phases relative to the plant tick (for clock strings)
    phases = list(fit["phase"])
    if plant_tick is not None and fit["reset"] is None:
        phases = []
        prep_count = sum(1 for p in fit["phase"] if p == "prep")
        for idx, anch in enumerate(anchors):
            if idx < prep_count:
                phases.append("prep")
            elif anch[1] >= plant_tick:
                phases.append("postplant")
            else:
                phases.append("action")

    def event_phase(t):
        if t < PREP_SECONDS:
            return "prep"
        if plant_t is not None and t >= plant_t:
            return "postplant"
        return "action"

    def clock_at(tick, phase):
        best, best_dt = None, 1e18
        for idx, anch in enumerate(anchors):
            if idx >= len(phases) or phases[idx] != phase:  # sparse anchors have no phases
                continue
            dt = abs(anch[1] - tick)
            if dt < best_dt:
                best_dt, best = dt, anch[2]
        if best is not None:
            return fmt_clock(best)
        t = to_sec(tick)
        if phase == "prep":
            return fmt_clock(PREP_SECONDS - t)
        if phase == "postplant" and plant_t is not None:
            return fmt_clock(plant_t + DEFUSE_SECONDS - t)
        return fmt_clock(ROUND_SECONDS - t)

    # ---- events
    feed = parse_feed(stream, frames, [p["username"] for p in players])
    kill_events = []
    for index, je, kind, killer, victim, off, planted in death_feed(round_json.get("matchFeedback") or [], feed):
        # Preserve the feed identity even if neither packet nor clock timing exists.
        t, tick, source = event_time(off, je.get("timeInSeconds"), planted, anchors, a, b, plant_t)
        phase = event_phase(t) if t is not None else None
        kill_events.append({
            "t": round(t, 3) if t is not None else None,
            "clock": je.get("time") or (clock_at(tick, phase) if phase else None),
            "phase": phase,
            "type": kind,
            "label": kind.title(),
            "feedIndex": index,
            "timestampSource": source,
            "packetBracketed": packet_bracketed(off, anchors) if source == "packet" else None,
            "killer": killer,
            "victim": victim,
            "headshot": je.get("headshot") if type(je.get("headshot")) is bool else None,
            "killerPos": None, "victimPos": None, "distance": None, "killerHeadingErrorDeg": None,
        })

    # plant event (time from the clock reset when available; the r6dissect time is
    # unreliable on this version)
    plant_events = []
    for e in (round_json.get("matchFeedback") or []):
        nm = e.get("type", {}).get("name", "")
        if nm.lower() != "defuserplantcomplete":
            continue
        t = plant_t
        phase = "postplant"
        planter = e.get("username")
        pp = position_at(tracks.get(planter), breaks.get(planter, ()), t) if t is not None else None
        plant_events.append({
            "t": round(t, 2) if t is not None else None,
            "clock": fmt_clock(DEFUSE_SECONDS) if t is not None else e.get("time"),
            "phase": phase if t is not None else None,
            "type": "plant",
            "label": nm,
            "timestampSource": plant_timestamp_source,
            "killer": planter,
            "victim": None,
            "headshot": None,
            "killerPos": [round(v, 2) for v in pp] if pp else None,
            "victimPos": None,
            "distance": None,
            "killerHeadingErrorDeg": None,
        })

    # any other feedback types
    other_events = []
    planted = False
    action_seen = False
    for index, e in enumerate(feedback):
        nm = e.get("type", {}).get("name", "")
        kind = nm.lower()
        if kind == "defuserplantcomplete":
            planted = True
        if kind in ("kill", "death") or "plant" in kind:
            action_seen = True
            continue
        secs = e.get("timeInSeconds")
        t = feedback_elapsed(secs, kind, planted, plant_t, action_seen)
        if t is not None and t >= PREP_SECONDS:
            action_seen = True
        typ = "locate" if "locate" in kind else "other"
        other_events.append({
            "t": round(t, 2) if t is not None else None,
            "clock": e.get("time") or (fmt_clock(secs) if t is not None else None),
            "phase": event_phase(t) if t is not None else None,
            "type": typ, "label": nm, "killer": e.get("username"), "victim": e.get("target"),
            "feedIndex": index, "timestampSource": "feed_clock" if t is not None else "unknown",
            "headshot": None, "killerPos": None, "victimPos": None,
            "distance": None, "killerHeadingErrorDeg": None,
        })

    events = sorted(kill_events + plant_events + other_events, key=lambda e: (e["t"] is None, e["t"]))

    # ---- validation
    def effective_end(name, kill_t):
        """When a pawn entity lingers as a static corpse, report when it stopped."""
        track = tracks.get(name) or []
        if not track:
            return None
        tail = [p for p in track if p[0] >= kill_t - 0.5]
        if len(tail) < 2:
            return track[-1][0]
        last_move = tail[0][0]
        for a, bb in zip(tail, tail[1:]):
            if math.dist(a[1:4], bb[1:4]) > 0.05:
                last_move = bb[0]
        return last_move

    death_records = {}
    if checked_pawns:
        for h, name in h2n.items():
            tick = extras["deaths"].get((h, SHELL_DEATH_TYPE if h in shells else PAWN_DEATH_TYPE))
            if tick is not None:
                death_records[name] = to_sec(tick[0]), tick[1]

    deaths_ok = 0
    deaths_n = 0
    deaths_by_record = 0
    dist_ok = 0
    dist_n = 0
    head_ok = 0
    head_n = 0
    anchors_by_victim = {}
    failures = {"death": [], "distance": [], "heading": []}
    team_by_player = {p["username"]: p["teamIndex"] for p in players}
    for ev in kill_events:
        victim, t = ev["victim"], ev["t"]
        if t is None or victim not in team_by_player or victim in anchors_by_victim:
            continue
        poses = tracks.get(victim) or []
        k = bisect.bisect_right(poses, t, key=lambda p: p[0]) - 1
        anchors_by_victim[victim] = (poses[k][0] if k >= 0 and t - poses[k][0] <= 2.0 + 1e-9 else t)
    checked_victims = set()
    for ev in kill_events:
        victim = ev["victim"]
        killer, t = ev["killer"], ev["t"]
        if victim not in team_by_player or victim in checked_victims:
            continue
        checked_victims.add(victim)
        if victim in end_t or t is None:
            deaths_n += 1
            ee = effective_end(victim, t) if t is not None else None
            record = death_records.get(victim)
            last = recorded[victim][-1][1:4] if recorded.get(victim) else None
            if ee is not None and death_stop_ok(ee, t, record, last):
                deaths_ok += 1
                deaths_by_record += not death_stop_ok(ee, t)
            else:
                failures["death"].append(f"{victim}: no stop time" if ee is None else f"{victim}: stop {ee - t:+.2f}s from feed")
        anchor = anchors_by_victim.get(victim)
        if anchor is None:
            continue
        def pose(name, at):
            return position_at(tracks.get(name), breaks.get(name, ()), at,
                               max_gap=MAX_AIM_POSITION_GAP_SECONDS, max_edge=0.15)
        kp = pose(killer, anchor)
        vp = position_at(tracks.get(victim), breaks.get(victim, ()), anchor,
                         max_gap=MAX_AIM_POSITION_GAP_SECONDS, max_edge=0)
        ev["killerPos"] = [round(v, 2) for v in kp] if kp else None
        ev["victimPos"] = [round(v, 2) for v in vp] if vp else None
        if vp is not None:
            ev["victimPosT"] = min(t, round(anchor, 6))
        ev["distance"] = round(math.dist(kp, vp), 2) if kp and vp else None
        if (killer not in team_by_player or team_by_player[killer] == team_by_player[victim]
                or anchors_by_victim.get(killer, math.inf) < anchor - 1e-9):
            continue
        if ev["distance"] is not None:
            dist_n += 1
            if ev["distance"] < 45.0:
                dist_ok += 1
            else:
                failures["distance"].append(f"{killer} → {victim}: {ev['distance']:.1f}m")
        # At the packet the shooter can already have turned away. Check the
        # latest fresh heading at the victim's own pre-packet pose, and evaluate
        # bearing at that same sample time. A stale heading isn't evidence.
        ys = same_shell(yaws.get(killer) or [], cut_times.get(killer), anchor)
        k = bisect.bisect_right(ys, anchor + 1e-9, key=lambda p: p[0]) - 1
        if k >= 0 and anchor - ys[k][0] <= 0.10 + 1e-9:
            yt, head, typ, field = ys[k]
            yp, ye = pose(killer, yt), pose(victim, yt)
            if yp is None or ye is None:
                continue
            err = ang_diff_deg(head, math.atan2(ye[1] - yp[1], ye[0] - yp[0]))
            ev["killerHeadingErrorDeg"] = round(err, 1)
            head_n += 1
            if err <= 30.0:
                head_ok += 1
            else:
                failures["heading"].append(f"{killer} → {victim}: {err:.1f}° ({typ}/{field})")

    validation = {
        "pawnsMapped": sum(bool(track) for track in tracks.values()),
        "pawnsExpected": len(players),
        # Roster completeness is separate from mapping: a header that drops a
        # player would otherwise validate its own shortened roster.
        "rosterSize": len(players),
        "rosterExpected": roster_expected(round_json),
        # Pawn bodies: a hologram is not one, and a player's shells are one.
        "pawnHandles": len({h for h in handles
                            if h not in extra_bodies and h not in extras["shell_owners"]} | set(shells)),
        "feedStrangers": feed_strangers(round_json),
        "pawnsMissing": [p["username"] for p in players if not tracks.get(p["username"])],
        "deathsWithin2s": round(deaths_ok / deaths_n, 3) if deaths_n else None,
        # Victims whose pawn stopped early and passed on its own death record.
        "deathsByRecord": deaths_by_record,
        "killsUnder45m": round(dist_ok / dist_n, 3) if dist_n else None,
        "headingWithin30Pct": round(head_ok / head_n, 3) if head_n else None,
        "counts": {"death": [deaths_ok, deaths_n], "distance": [dist_ok, dist_n], "heading": [head_ok, head_n]},
        "failures": failures,
    }

    # ---- output players / tracks
    round_players = []
    for p in players:
        name = p["username"]
        team = p["teamIndex"]
        side = teams[team].get("role") if team < len(teams) else None
        h = n2h.get(name)
        round_players.append({
            "name": name,
            "profileId": p.get("profileID") or None,
            "team": team,
            "side": side,
            "operator": p.get("operator", {}).get("name"),
            "handle": hex(h) if h is not None else None,
        })

    round_end = to_sec(frames[-1][1])
    deaths = {}
    for event in events:
        if event.get("type") in ("kill", "death") and event.get("victim"):
            deaths.setdefault(event["victim"], []).append(event.get("t"))
    if not full:
        for name, track in tracks.items():
            # An untimed death leaves no safe moment to hold to.
            times = deaths.get(name, [round_end])
            end = None if None in times else min(round_end, *times)
            tracks[name] = hold_until(track, end)
            if facings[name] and end is not None and end > facings[name][-1][0]:
                last = facings[name][-1]
                facings[name] = fill_facing([*facings[name], (end, last[1], HELD, None)], hold=True)
    out_tracks = {}
    for p in round_players:
        name = p["name"]
        if name in tracks:
            if full:
                pitches = {to_sec(t): v for t, v in pawn_pitches.get(n2h[name], {}).items()}
                out_tracks[name] = full_rate_runs(tracks[name], facings[name], cut_times[name], pitches)
            else:
                out_tracks[name] = downsample_runs(tracks[name], facings[name], cut_times[name], 0.2, True)

    # ---- gadgets
    gadgets = []
    for h, samples in gadget_samples.items():
        if len(samples) < 10:
            continue
        track = merge_poses(samples, GADGET_PREF)
        if len(track) < 10:
            continue
        xs = [p[1] for p in track]
        ys = [p[2] for p in track]
        zs = [p[3] for p in track]
        if max(xs) - min(xs) < 1.5 and max(ys) - min(ys) < 1.5:
            continue
        if any(abs(v) > 1000 for v in (min(xs), max(xs), min(ys), max(ys))) or min(zs) < -90:
            continue
        owner = owner_of(h, descriptors, player_ids, name_by_id)
        if owner is None:
            continue
        track = [(to_sec(p[0]), p[1], p[2], p[3]) for p in track]
        out = downsample(track, [], 0.5, False)
        if len(out) < 3:
            continue
        gadgets.append({"owner": owner, "kind": "drone/gadget (inferred)", "track": out,
                        "observedTrack": [[round(t, 6), round(x, 3), round(y, 3), round(z, 3), None]
                                          for t, x, y, z in track if t >= 0]})

    # ---- winner from running score (spec: r6dissect `won` is unreliable)
    result = {
        "number": round_number,
        "site": round_json.get("site"),
        "winner": None,  # filled by caller from score deltas
        "sides": {
            "team0": teams[0].get("role") if len(teams) > 0 else None,
            "team1": teams[1].get("role") if len(teams) > 1 else None,
        },
        "ticksPerSecond": round(tps, 2),
        "prepSeconds": PREP_SECONDS,
        "durationSeconds": round(to_sec(frames[-1][1]), 2),
        "players": round_players,
        "tracks": out_tracks,
        "stance": stance_tracks(pawn_stances, stance_owners, to_sec, stance_timed,
                                frame_ticks=frame_ticks),
        "gadgets": gadgets,
        "events": events,
        "validation": validation,
        "_z_samples": [p[3] for tr in recorded.values() for p in tr],
        "build": str(build) if build is not None else None,
        "unsupportedFields": builds.unsupported_fields(build),
    }
    switched = switch_times(cut_times, out_tracks, 3 if full else 2)
    if switched:
        result["shellSwitches"] = switched
    if full:
        result["trackRate"] = "full"
        result["pitchSupported"] = pitch_supported
        # A separate key: null positions inside ``tracks`` would read as gaps.
        cutoffs = death_cutoffs(out_tracks, kill_events)
        rotation = {}
        for name in out_tracks:
            h = n2h[name]
            entry = rotation_only(pose_ticks[name], pawn_yaws.get(h, {}), pawn_pitches.get(h, {}),
                                  to_sec, died=name in cutoffs, cutoff=cutoffs.get(name),
                                  breaks=breaks.get(name, ()))
            if entry:
                rotation[name] = entry
        result["rotationOnly"] = {
            "schema": ROTATION_ONLY_SCHEMA,
            "columns": list(ROTATION_ONLY_COLUMNS),
            "timeBasis": "same tick-to-elapsed fit as tracks",
            "samplingBasis": "observed record ticks; no hold, interpolation or position",
            "recordingGapTicks": _frame_gap_ticks(frame_ticks),
            "players": rotation,
        }
    if __package__:
        from . import gadget_evidence, plant_evidence, player_health, weapon_ammo

        # Observed object points linked to a roster slot, kept apart from the
        # moving ``gadgets`` above. Empty or unsupported builds add no key.
        candidates = gadget_evidence.timed_candidates(stream, frames, round_json, fit)
        if candidates:
            result["gadgetCandidates"] = candidates
            # Preserve endpoint precision when rounding to centiseconds would
            # put the final observation outside playback.
            if candidates[-1]["time"] > result["durationSeconds"]:
                result["durationSeconds"] = round(to_sec(frames[-1][1]), 6)
        breach = gadget_evidence.breach_objects(stream, frames, round_json, fit)
        if breach is not None:
            # Lifecycles of SELMA, charge stages, batteries, claws and possible
            # reinforcements. Record ends are not causes.
            result["breachObjects"] = {"schema": gadget_evidence.BREACH_SCHEMA, "objects": breach}
        if planted and plant_timestamp_source == "clock_reset" and fit["reset"] is not None and plant_t is not None:
            defuser = plant_evidence.planted_defuser(stream, frames, round_json, fit, plant_t, handles)
            if defuser:
                result["plantedDefuser"] = defuser
        if build is not None and str(build) in POSSIBLE_PRONE_BUILDS:
            owners = unique_owner_map(handles, id_votes, name_by_id)
            try:
                runs = possible_prone_runs(
                    stream, frames, owners, fit, plant_t=plant_t, pawn_samples=pawn_samples,
                    build=build, frame_ticks=frame_ticks, stance=raw_stance,
                    death_limits=possible_prone_deaths(recorded, kill_events),
                )
            except (ValueError, struct.error):
                # A malformed snapshot invalidates this optional observation only.
                runs = {}
            if runs:
                result["possibleProne"] = runs
        # Health and ammo read the same properties and timer groups; scan once.
        shared = {}
        health = player_health.tracks(stream, frames, round_json, time_for_tick=to_sec,
                                      shared=shared)
        if health:
            result["health"] = health
        ammo = weapon_ammo.tracks(stream, frames, round_json, time_for_tick=to_sec,
                                  anchors=anchors, shared=shared)
        if ammo["weapons"]:
            indices = {event.get("feedIndex") for event in kill_events
                       if event.get("feedIndex") is not None}
            times = weapon_ammo.packet_elimination_times(
                stream, round_json, indices, anchors=anchors, frames=frames, fit=fit, feed=feed)
            ammo["kills"] = weapon_ammo.kill_summaries(
                [{"feedIndex": event.get("feedIndex"), "killer": event.get("killer"),
                  "victim": event.get("victim"),
                  "t": (times.get(event.get("feedIndex")) or {}).get("t"),
                  "tick": (times.get(event.get("feedIndex")) or {}).get("tick"),
                  "timeBasis": (times.get(event.get("feedIndex")) or {}).get("timeBasis")}
                 for event in kill_events],
                ammo["weapons"])
            result["ammo"] = ammo
            shot_pitches = {name: sorted((to_sec(t), v) for t, v in pawn_pitches.get(handle, {}).items())
                            for name, handle in n2h.items()} if pitch_checked else {}
            result["shotPositions"] = [
                shot for shot in shot_positions(tracks, ammo, to_sec, facings, shot_pitches, cut_times)
                if not in_break(breaks.get(shot["owner"], ()), shot["time"])]
            if not full:
                poses = prep_poses(recorded, yaws, ammo)
                if poses:
                    result["prepPoses"] = poses
    return result


# ---------------------------------------------------------------- main


def main():
    # Keep direct script invocation working alongside python -m.
    if not __package__:
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    from round_outcome import previous_score_round, round_winner

    if len(sys.argv) < 4:
        raise SystemExit("usage: extract.py <match folder> <r6dissect.json> <out.json>")
    match_dir = sys.argv[1]
    dissect_path = sys.argv[2]
    out_path = sys.argv[3]

    dissect = json.load(open(dissect_path, "r", encoding="utf-8"))
    rounds_json = dissect["rounds"]

    recs = sorted(
        os.path.join(match_dir, f)
        for f in os.listdir(match_dir)
        if f.lower().endswith(".rec") and "-r0" in f.lower()
    )
    if not recs:
        recs = sorted(os.path.join(match_dir, f) for f in os.listdir(match_dir)
                      if f.lower().endswith(".rec"))

    caveats = [
        "Map id 436375283234 is unknown to r6-dissect; map inferred as Coastline from the bomb sites "
        "(Hookah Lounge / Billiards Room, Kitchen / Service Entrance, Penthouse / Theater).",
        "r6-dissect `won` flags are unreliable on this version; round winners are derived from the "
        "running team score delta instead.",
        "r6-dissect plant attribution is wrong on this version (it names a defender as planter); the "
        "planter name is surfaced as-is and the plant time is taken from the replay clock reset where "
        "the reset is visible, otherwise from the reported plant clock.",
        "r6-dissect reports a plant timestamp inconsistent with the replay clock on this version "
        "(round 1 says 0:44 but the clock reset places the plant with about 1:04 left on the action clock).",
        "r6-dissect operator id 444310693746 (wash3d... in round 5) is unknown to the parser.",
        "r6-dissect assists are always 0 on this version.",
        "Pawn heading comes from explicit rotation records or a tagged view quaternion. Position-only "
        "records do not establish yaw on their own.",
        "Gadget/prop ownership is inferred by matching embedded player u64 ids in entity descriptor "
        "records; the entity kind is a guess (drone/gadget).",
        "Kill-feed packets can trail the shot by up to about a second; event t comes from the packet "
        "tick while the clock string is taken from r6-dissect matchFeedback (the HUD clock).",
        "One victim entity (round 3, RandomGamezs) persists as a static corpse for about 2.7 s after "
        "death; the death check uses the last movement time, not the last emitted sample.",
        "Three kills are ability/behind-cover kills whose killer heading is not aligned with the "
        "victim bearing (round 3 seqzro->RandomGamezs 98.7 deg, round 4 seqzro->derekisalright "
        "158.8 deg, round 6 WamaiAssSweat->wash3d... 50.6 deg); they are reported, not hidden.",
        "Attacker pawn entities are not replicated during prep on this version; their tracks begin at "
        "the action-phase start (about 46 s), so attacker pre-action positions are absent.",
    ]

    rounds = []
    for idx, rec_path in enumerate(recs):
        rj = rounds_json[idx]
        rounds.append(process_round(rec_path, rj, idx + 1, caveats))

    # winners from score deltas; an ambiguous round stays unresolved
    decoded_headers = rounds_json[:len(rounds)]
    for r, rj in zip(rounds, decoded_headers, strict=True):
        r["winner"] = round_winner(rj, previous_score_round(rj, decoded_headers))

    # match-level data
    last = rounds_json[-1]
    first = rounds_json[0]
    recorder_id = first.get("recordingPlayerID")
    recorder = None
    for p in last["players"]:
        if p["id"] == recorder_id:
            recorder = p
            break
    if recorder is None:
        for p in first["players"]:
            if p["id"] == recorder_id:
                recorder = p
                break
    if recorder is not None:
        rec_team = recorder["teamIndex"]
        recorder_name = recorder["username"]
    else:
        rec_team, recorder_name = 1, None
    final = [int(t.get("score", 0)) for t in last["teams"]]
    other = 1 - rec_team if rec_team in (0, 1) else 1
    final_score = {"us": final[rec_team] if rec_team < len(final) else 0,
                   "them": final[other] if other < len(final) else 0}

    team_names = [t.get("name") for t in last["teams"]]

    top_players = []
    seen = set()
    for p in last["players"]:
        nm = p["username"]
        if nm in seen:
            continue
        seen.add(nm)
        top_players.append({
            "name": nm,
            "team": p["teamIndex"],
            "isRecorder": bool(recorder_name == nm),
        })

    match = {
        "id": last.get("matchID"),
        "map_guess": "Coastline (inferred from bomb sites; map id 436375283234 unknown to parser)",
        "version": "%s (code %s)" % (last.get("gameVersion"), last.get("codeVersion")),
        "recordingPlayer": recorder_name,
        "finalScore": final_score,
        "teamNames": team_names,
    }

    zs = []
    xs, ys = [], []
    for r in rounds:
        zs.extend(r.pop("_z_samples", []))
        for name, tr in r["tracks"].items():
            for p in tr:
                xs.append(p[1])
                ys.append(p[2])

    bounds = {
        "x": [round(min(xs), 1), round(max(xs), 1)] if xs else [0, 0],
        "y": [round(min(ys), 1), round(max(ys), 1)] if ys else [0, 0],
        "floors": cluster_floors(zs),
    }

    result = {
        "match": match,
        "players": top_players,
        "rounds": rounds,
        "bounds": bounds,
        "caveats": caveats,
    }

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    text = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(text)

    js_path = os.path.splitext(out_path)[0] + ".js"
    with open(js_path, "w", encoding="utf-8") as f:
        f.write("window.MATCH_DATA = ")
        f.write(text)
        f.write(";\n")

    print("wrote %s (%.2f MB) and %s" % (out_path, len(text) / 1e6, js_path))


if __name__ == "__main__":
    main()
