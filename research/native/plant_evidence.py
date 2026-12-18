"""Estimated planted-defuser position from the objective handle's snapshot lifecycle.

The observation time is when the position was recorded before completion. It does
not identify a planter, carrier, planting start or device state.
"""

import math
import struct

from . import extract, scene_probe

BUILDS = frozenset({10050079, 10079330})
POSITION_WINDOW = (-8.0, -3.5)
STATE_WINDOW = (0.5, 1.5)
POSITION_LAYOUTS = {("c003", 47), ("8003", 38)}
ZERO_SLICE = slice(18, 28)
ZERO_BYTES = bytes(10)
STATE_PREFIX = bytes.fromhex("01020200000002000000")
STATE_SUFFIX = bytes.fromhex("080300")


def point(record):
    if len(record) < 18:
        return None
    xyz = struct.unpack_from("<3f", record, 6)
    if all(math.isfinite(value) and abs(value) < 1000 for value in xyz) and xyz[2] > -90 and any(xyz):
        return xyz
    return None


def position_layout(record):
    return (record[4:6].hex(), len(record)) in POSITION_LAYOUTS and record[18:28] == ZERO_BYTES


def activation_state(record):
    kind = record[4:6].hex()
    payload = record[6:]
    if kind == "8014" and len(record) == 16 and payload == STATE_PREFIX:
        return True
    if kind == "a014" and len(record) == 19 and payload == STATE_PREFIX + STATE_SUFFIX:
        return True
    if (kind == "e014" and len(record) == 28 and payload[:10] == STATE_PREFIX
            and payload[10] == 4 and payload[19:] == STATE_SUFFIX):
        return True
    return False


def verified_reset(fit, plant_t):
    if not isinstance(plant_t, (int, float)) or not math.isfinite(plant_t):
        return False
    if not extract.PREP_SECONDS <= plant_t <= extract.ROUND_SECONDS:
        return False
    reset = fit.get("reset")
    anchors = fit.get("anchors") or []
    phases = fit.get("phase") or []
    if not isinstance(reset, int) or reset < 0 or len(anchors) != len(phases) or not anchors:
        return False
    prep = sum(1 for phase in phases if phase == "prep")
    index = prep + reset
    if index <= 0 or index >= len(anchors):
        return False
    if phases[index] != "postplant" or phases[index - 1] != "action":
        return False
    _, post_tick, post_seconds = anchors[index]
    _, previous_tick, _ = anchors[index - 1]
    return post_tick > previous_tick and 0 < post_seconds <= extract.DEFUSE_SECONDS


def planted_defuser(stream, frames, round_json, fit, plant_t, pawn_handles=()):
    if round_json.get("codeVersion") not in BUILDS:
        return None
    if not verified_reset(fit, plant_t):
        return None
    pawns = set(pawn_handles or ())
    records = {}
    boundaries = {}
    lifecycle_tags = (extract.FRAME_RECORD_TAGS[1], extract.FRAME_RECORD_TAGS[3])
    try:
        for order, (tick, handle, flags, record) in enumerate(scene_probe.snapshot_records(stream, frames)):
            if handle not in pawns and record[:4] in lifecycle_tags:
                boundaries.setdefault(handle, []).append((order, record[:4], flags))
            if flags or handle in pawns or len(record) < 4 or record[:4] != extract.REC_MAGIC:
                continue
            kind = record[4:6].hex()
            if kind in ("e001", "e01f"):
                records.setdefault(handle, []).append((tick, kind, len(record), record, order))
            elif kind in ("c003", "8003"):
                if position_layout(record):
                    records.setdefault(handle, []).append((tick, kind, len(record), record, order))
            elif kind in ("8014", "a014", "e014"):
                if activation_state(record):
                    records.setdefault(handle, []).append((tick, kind, len(record), record, order))
    except (ValueError, struct.error):
        return None

    anchored = [handle for handle, rows in records.items()
                if any(kind == "e001" and length == 34 for _, kind, length, _, _ in rows)]
    if len(anchored) != 1:
        return None
    rows = records[anchored[0]]
    anchors = [(tick, order) for tick, kind, length, _, order in rows if kind == "e001" and length == 34]
    if not anchors or any(kind == "e001" and length != 34 for _, kind, length, _, _ in rows):
        return None
    e001_tick, e001_order = anchors[0]
    if any(length != 48 or tick >= e001_tick for tick, kind, length, _, _ in rows if kind == "e01f"):
        return None

    positions = []
    for tick, kind, _, record, _ in rows:
        if kind not in ("c003", "8003") or tick <= e001_tick:
            continue
        observed = fit["a"] * tick + fit["b"]
        if observed < 0 or observed >= plant_t:
            continue
        positions.append((tick, observed, point(record)))
    if not positions:
        return None
    latest_tick = max(row[0] for row in positions)
    latest = {(observed, xyz) for tick, observed, xyz in positions if tick == latest_tick}
    if len(latest) != 1:
        return None
    observed, xyz = latest.pop()
    if xyz is None or not POSITION_WINDOW[0] <= observed - plant_t <= POSITION_WINDOW[1]:
        return None

    completed = False
    for tick, kind, _, _, order in rows:
        if kind not in ("8014", "a014", "e014"):
            continue
        state_time = fit["a"] * tick + fit["b"]
        if STATE_WINDOW[0] <= state_time - plant_t <= STATE_WINDOW[1]:
            lifecycle = [row for row in boundaries.get(anchored[0], ()) if row[0] < order]
            # At most one initial creation. A terminal or later creation means
            # these observations cannot establish one continuous object.
            if lifecycle and (len(lifecycle) != 1 or lifecycle[0][0] > e001_order
                              or lifecycle[0][1] != lifecycle_tags[0] or lifecycle[0][2]):
                return None
            completed = True
            break
    if not completed:
        return None

    x, y, z = xyz
    return {
        "x": round(x, 3),
        "y": round(y, 3),
        "z": round(z, 3),
        "observedAt": round(observed, 3),
        "source": "plant_snapshot",
    }
