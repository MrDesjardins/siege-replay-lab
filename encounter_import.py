"""Versioned local encounter import tied to a decoded round and source event.

An encounter manifest is a small, self-contained JSON document supplied by the
operator.  It never contains paths: the service reads no file named by the
manifest and never touches the host filesystem on its behalf.  Instead the
manifest supplies explicit clock anchors and calibrated spatial annotations,
which are validated here and then handed to :mod:`clock_sync` and
:mod:`spatial_analysis`.

The import deliberately does **not** claim native replay positions or POV
visibility.  Only calibrated ``manual`` or ``synthetic`` samples are accepted;
``replay`` samples are rejected because this build has not verified native
position decoding.  Visibility was never imported and is reported unavailable.

Validation is strict so malformed or mismatched evidence is rejected rather
than rendered as if it were observed:

* the format and every object's keys are whitelisted (no ``path``/``url`` keys),
* the manifest's build must agree with the decoded build,
* the round, source event index and roster actors must exist in the latest
  decode,
* clock anchors must be explicit and structurally ordered (``clock_sync``
  rules); inconsistent anchors stay an explicit unknown mapping, never a guess,
* the calibration's map/build must agree with the manifest, and its units and
  coordinate system must be metric (``spatial_analysis`` rules).

Successful mapping keeps source clock, canonical seconds, provenance and
uncertainty as separate fields.  Unavailable mappings remain unavailable; the
ordinal event index is always retained.
"""

from __future__ import annotations

import math
from typing import Any

import map3d
from clock_sync import (
    Anchor,
    CLIP,
    ClockSync,
    ClockSyncError,
    PHASE_CLOCK,
    Segment,
)
from spatial_analysis import (
    ActorTrack,
    CalibrationError,
    EncounterRequest,
    MetricCalibration,
    SpatialAnalysisError,
    SpatialSample,
    TimeWindow,
    evaluate_encounter,
)

ENCOUNTER_FORMAT = "siege-encounter/1"
MAX_ENCOUNTER_BYTES = 512 * 1024
MAX_SEGMENTS = 32
MAX_ANCHORS_PER_SEGMENT = 256
MAX_TEAMMATES = 10
MAX_SAMPLES_PER_TRACK = 10_000
MAX_TEXT = 240

_ALLOWED_SAMPLE_SOURCES = frozenset({"manual", "synthetic"})
_STANCE_LABELS = frozenset({"standing", "crouched", "prone"})
_TOP_KEYS = frozenset(
    {"format", "description", "match", "round", "event", "clock", "spatial", "video"}
)
_MATCH_KEYS = frozenset({"id", "map", "build"})
_EVENT_KEYS = frozenset({"sourceIndex", "phase"})
_CLOCK_KEYS = frozenset({"segments"})
_SEGMENT_KEYS = frozenset({"name", "kind", "source", "anchors", "phase", "direction", "active"})
_ANCHOR_KEYS = frozenset({"source", "canonical", "provenance", "uncertainty", "estimate"})
_SPATIAL_KEYS = frozenset({"calibration", "window", "subject", "teammates"})
_CALIBRATION_KEYS = frozenset({"units", "coordinateSystem", "mapName", "build"})
_WINDOW_KEYS = frozenset({"start", "end", "uncertainty"})
_TRACK_KEYS = frozenset({"actor", "side", "operator", "samples"})
_SAMPLE_KEYS = frozenset({"t", "x", "y", "floor", "source", "valid", "tUncertainty", "stance"})
_VIDEO_KEYS = frozenset({"segment", "label", "mimeType"})


class EncounterImportError(ValueError):
    """A manifest is malformed, mismatched or too large for this import."""

    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status = status


# ---------------------------------------------------------------------------
# Strict scalar and container validation


def _object(value: object, field: str, allowed: frozenset[str]) -> dict:
    if not isinstance(value, dict):
        raise EncounterImportError(f"{field} must be a JSON object")
    unknown = sorted(set(value) - allowed)
    if unknown:
        listed = ", ".join(repr(key) for key in unknown)
        raise EncounterImportError(f"{field} has unsupported key(s): {listed}")
    return value


def _array(
    value: object,
    field: str,
    *,
    minimum: int = 0,
    maximum: int | None = None,
) -> list:
    if not isinstance(value, list):
        raise EncounterImportError(f"{field} must be a JSON array")
    if len(value) < minimum:
        raise EncounterImportError(f"{field} must have at least {minimum} entr{'y' if minimum == 1 else 'ies'}")
    if maximum is not None and len(value) > maximum:
        raise EncounterImportError(f"{field} must have at most {maximum} entries")
    return value


def _text(value: object, field: str, *, maximum: int = MAX_TEXT) -> str:
    if not isinstance(value, str):
        raise EncounterImportError(f"{field} must be a string")
    text = value.strip()
    if not text:
        raise EncounterImportError(f"{field} must not be empty")
    if len(text) > maximum:
        raise EncounterImportError(f"{field} must be at most {maximum} characters")
    if "\x00" in text:
        raise EncounterImportError(f"{field} must not contain NUL characters")
    return text


def _optional_text(value: object, field: str, *, maximum: int = MAX_TEXT) -> str | None:
    if value is None:
        return None
    return _text(value, field, maximum=maximum)


def _number(value: object, field: str, *, minimum: float | None = None) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise EncounterImportError(f"{field} must be a number")
    number = float(value)
    if not math.isfinite(number):
        raise EncounterImportError(f"{field} must be finite")
    if minimum is not None and number < minimum:
        raise EncounterImportError(f"{field} must be at least {minimum}")
    return number


def _integer(value: object, field: str, *, minimum: int | None = None) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise EncounterImportError(f"{field} must be an integer")
    if minimum is not None and value < minimum:
        raise EncounterImportError(f"{field} must be at least {minimum}")
    return value


def _boolean(value: object, field: str) -> bool:
    if not isinstance(value, bool):
        raise EncounterImportError(f"{field} must be a boolean")
    return value


# ---------------------------------------------------------------------------
# Clock segment parsing


def _parse_anchor(raw: object, field: str) -> Anchor:
    item = _object(raw, field, _ANCHOR_KEYS)
    for required in ("source", "canonical", "provenance"):
        if required not in item:
            raise EncounterImportError(f"{field}.{required} is required")
    try:
        return Anchor(
            source_value=_number(item["source"], f"{field}.source", minimum=0),
            canonical=_number(item["canonical"], f"{field}.canonical", minimum=0),
            provenance=_text(item["provenance"], f"{field}.provenance"),
            uncertainty=_number(item.get("uncertainty", 0), f"{field}.uncertainty", minimum=0),
            estimate=_boolean(item.get("estimate", False), f"{field}.estimate"),
        )
    except ClockSyncError as exc:
        raise EncounterImportError(f"{field}: {exc}") from exc


def _parse_segment(raw: object, field: str) -> Segment:
    item = _object(raw, field, _SEGMENT_KEYS)
    kind = _text(item.get("kind"), f"{field}.kind")
    phase = _optional_text(item.get("phase"), f"{field}.phase")
    direction = item.get("direction", "down")
    if direction is not None:
        direction = _text(direction, f"{field}.direction")
    active = _boolean(item.get("active", True), f"{field}.active")
    anchors = _array(
        item.get("anchors", []),
        f"{field}.anchors",
        maximum=MAX_ANCHORS_PER_SEGMENT,
    )
    try:
        return Segment(
            name=_text(item.get("name"), f"{field}.name"),
            kind=kind,
            source=_text(item.get("source"), f"{field}.source"),
            anchors=[_parse_anchor(anchor, f"{field}.anchors[{index}]") for index, anchor in enumerate(anchors)],
            phase=phase,
            direction=direction or "down",
            active=active,
        )
    except ClockSyncError as exc:
        raise EncounterImportError(f"{field}: {exc}") from exc


def _parse_clock(raw: object, event_phase: str) -> ClockSync:
    item = _object(raw, "clock", _CLOCK_KEYS)
    segments_raw = _array(
        item.get("segments"),
        "clock.segments",
        minimum=1,
        maximum=MAX_SEGMENTS,
    )
    segments = [
        _parse_segment(segment, f"clock.segments[{index}]")
        for index, segment in enumerate(segments_raw)
    ]
    try:
        sync = ClockSync(segments)
    except ClockSyncError as exc:
        raise EncounterImportError(f"clock: {exc}") from exc
    if not any(
        segment.kind == PHASE_CLOCK and segment.phase == event_phase for segment in segments
    ):
        raise EncounterImportError(
            f"event.phase {event_phase!r} is not declared by any phase_clock segment"
        )
    return sync


# ---------------------------------------------------------------------------
# Spatial annotation parsing


def _canonical_map(label: str) -> str:
    """Map a raw r6-dissect label or blueprint title to one display name."""
    slug = map3d.slug_for_native(label)
    if slug:
        return map3d.MAPS[slug]["title"]
    for spec in map3d.MAPS.values():
        if spec["title"].casefold() == label.casefold():
            return spec["title"]
    return label


def _parse_calibration(raw: object, match_map: str, match_build: str) -> MetricCalibration:
    item = _object(raw, "spatial.calibration", _CALIBRATION_KEYS)
    for required in ("units", "coordinateSystem", "mapName", "build"):
        if required not in item:
            raise EncounterImportError(f"spatial.calibration.{required} is required")
    calibration = MetricCalibration(
        units=_text(item["units"], "spatial.calibration.units"),
        coordinate_system=_text(item["coordinateSystem"], "spatial.calibration.coordinateSystem"),
        map_name=_text(item["mapName"], "spatial.calibration.mapName"),
        build=_text(item["build"], "spatial.calibration.build"),
    )
    try:
        calibration.scale_to_metres()
    except CalibrationError as exc:
        raise EncounterImportError(f"spatial.calibration: {exc}") from exc
    if _canonical_map(calibration.map_name).casefold() != _canonical_map(match_map).casefold():
        raise EncounterImportError(
            "spatial.calibration.mapName must match match.map"
        )
    if calibration.build.casefold() != match_build.casefold():
        raise EncounterImportError(
            "spatial.calibration.build must match match.build"
        )
    return calibration


def _resolve_player(name: str, players: list[dict], field: str) -> dict:
    exact = [player for player in players if player.get("name") == name]
    if len(exact) == 1:
        return exact[0]
    folded = [
        player
        for player in players
        if isinstance(player.get("name"), str) and player["name"].casefold() == name.casefold()
    ]
    if len(folded) == 1:
        return folded[0]
    raise EncounterImportError(
        f"{field}.actor {name!r} is not in the decoded round roster"
    )


def _parse_sample(raw: object, field: str) -> SpatialSample:
    item = _object(raw, field, _SAMPLE_KEYS)
    source = _text(item.get("source"), f"{field}.source")
    if source.casefold() not in _ALLOWED_SAMPLE_SOURCES:
        if source.casefold() == "replay":
            raise EncounterImportError(
                f"{field}.source: native replay positions are not verified; "
                "use calibrated 'manual' or 'synthetic' annotations"
            )
        raise EncounterImportError(
            f"{field}.source must be 'manual' or 'synthetic', got {source!r}"
        )
    valid = _boolean(item.get("valid", True), f"{field}.valid")
    if valid:
        x = _number(item.get("x"), f"{field}.x")
        y = _number(item.get("y"), f"{field}.y")
    else:
        x = _number(item["x"], f"{field}.x") if "x" in item else 0.0
        y = _number(item["y"], f"{field}.y") if "y" in item else 0.0
    stance_raw = item.get("stance")
    if stance_raw is None:
        stance = None
    elif isinstance(stance_raw, str) and stance_raw.strip().casefold() in _STANCE_LABELS:
        # An annotation's own optional stance; absent/unknown stays None and is
        # never interpolated or borrowed from another source.
        stance = stance_raw.strip().casefold()
    else:
        raise EncounterImportError(
            f"{field}.stance must be 'standing', 'crouched', 'prone' or null"
        )
    try:
        return SpatialSample(
            t=_number(item.get("t"), f"{field}.t"),
            x=x,
            y=y,
            floor=_integer(item.get("floor"), f"{field}.floor"),
            source=source,
            valid=valid,
            t_uncertainty=_number(
                item.get("tUncertainty", 0),
                f"{field}.tUncertainty",
                minimum=0,
            ),
            stance=stance,
        )
    except SpatialAnalysisError as exc:
        raise EncounterImportError(f"{field}: {exc}") from exc


def _parse_track(raw: object, field: str, players: list[dict]) -> ActorTrack:
    item = _object(raw, field, _TRACK_KEYS)
    actor_name = _text(item.get("actor"), f"{field}.actor")
    player = _resolve_player(actor_name, players, field)
    actor = player.get("name") or actor_name

    side = _optional_text(item.get("side"), f"{field}.side")
    if side is not None:
        decoded_side = player.get("side")
        if decoded_side and side.casefold() != str(decoded_side).casefold():
            raise EncounterImportError(
                f"{field}.side {side!r} disagrees with the decoded side {decoded_side!r}"
            )
    else:
        side = player.get("side")

    operator = _optional_text(item.get("operator"), f"{field}.operator")
    if operator is not None:
        decoded_operator = player.get("operator")
        if decoded_operator and operator.casefold() != str(decoded_operator).casefold():
            raise EncounterImportError(
                f"{field}.operator {operator!r} disagrees with the decoded operator "
                f"{decoded_operator!r}"
            )
    else:
        operator = player.get("operator")

    samples_raw = _array(
        item.get("samples"),
        f"{field}.samples",
        minimum=1,
        maximum=MAX_SAMPLES_PER_TRACK,
    )
    samples = [
        _parse_sample(sample, f"{field}.samples[{index}]")
        for index, sample in enumerate(samples_raw)
    ]
    try:
        return ActorTrack(actor=actor, side=side, operator=operator, samples=samples)
    except SpatialAnalysisError as exc:
        raise EncounterImportError(f"{field}: {exc}") from exc


def _parse_spatial(
    raw: object,
    players: list[dict],
    match_map: str,
    match_build: str,
) -> tuple[EncounterRequest, Any]:
    item = _object(raw, "spatial", _SPATIAL_KEYS)
    calibration = _parse_calibration(
        item.get("calibration"), match_map, match_build
    )
    window_raw = _object(item.get("window"), "spatial.window", _WINDOW_KEYS)
    for required in ("start", "end"):
        if required not in window_raw:
            raise EncounterImportError(f"spatial.window.{required} is required")
    try:
        window = TimeWindow(
            start_t=_number(window_raw["start"], "spatial.window.start"),
            end_t=_number(window_raw["end"], "spatial.window.end"),
            uncertainty_s=_number(
                window_raw.get("uncertainty", 0),
                "spatial.window.uncertainty",
                minimum=0,
            ),
        )
    except SpatialAnalysisError as exc:
        raise EncounterImportError(f"spatial.window: {exc}") from exc

    subject = _parse_track(item.get("subject"), "spatial.subject", players)

    teammates_raw = _array(
        item.get("teammates", []),
        "spatial.teammates",
        maximum=MAX_TEAMMATES,
    )
    teammates = [
        _parse_track(teammate, f"spatial.teammates[{index}]", players)
        for index, teammate in enumerate(teammates_raw)
    ]
    for teammate in teammates:
        if (
            subject.side
            and teammate.side
            and subject.side.casefold() != teammate.side.casefold()
        ):
            raise EncounterImportError(
                f"spatial teammate {teammate.actor!r} is declared on a different side "
                "than the subject"
            )

    try:
        request = EncounterRequest(
            source_id="pending",
            calibration=calibration,
            window=window,
            subject=subject,
            teammates=teammates,
        )
    except SpatialAnalysisError as exc:
        raise EncounterImportError(f"spatial: {exc}") from exc
    return request, (subject, teammates)


# ---------------------------------------------------------------------------
# Response serialization


def _sync_result(result: Any) -> dict:
    return {
        "status": result.status,
        "value": result.value,
        "uncertainty": result.uncertainty,
        "provenance": list(result.provenance),
        "estimate": bool(result.estimate),
        "segment": result.segment,
        "reason": result.reason,
    }


def _segment_report(report: Any, segment: Segment) -> dict:
    return {
        "name": report.name,
        "kind": report.kind,
        "source": report.source,
        "phase": report.phase,
        "active": report.active,
        "consistent": report.consistent,
        "anchorCount": report.anchors,
        "firstCanonical": report.first_canonical,
        "lastCanonical": report.last_canonical,
        "rate": report.rate,
        "maxResidual": report.max_residual,
        "residualLimit": report.residual_limit,
        "anchorResiduals": list(report.anchor_residuals),
        "notes": list(report.notes),
        "anchors": [
            {
                "source": anchor.source_value,
                "canonical": anchor.canonical,
                "provenance": anchor.provenance,
                "uncertainty": anchor.uncertainty,
                "estimate": anchor.estimate,
            }
            for anchor in segment.anchors
        ],
    }


def _reference(reference: Any) -> dict:
    return {
        "sourceId": reference.source_id,
        "actor": reference.actor,
        "sampleIndex": reference.sample_index,
        "t": reference.t,
        "source": reference.source,
    }


def _observation(observation: Any) -> dict:
    return {
        "code": observation.code,
        "label": observation.label,
        "fact": observation.fact,
        "sources": [_reference(source) for source in observation.sources],
        "qualifications": list(observation.qualifications),
        "questions": list(observation.questions),
        "values": dict(observation.values),
    }


def _omission(omission: Any) -> dict:
    return {
        "metric": omission.metric,
        "reason": omission.reason,
        "detail": omission.detail,
    }


def _gap(gap: Any) -> dict:
    return {
        "reason": gap.reason,
        "beforeT": gap.before_t,
        "afterT": gap.after_t,
        "durationS": gap.duration_s,
        "before": _reference(gap.before),
        "after": _reference(gap.after),
    }


def _stop(stop: Any) -> dict:
    return {
        "startT": stop.start_t,
        "endT": stop.end_t,
        "durationS": stop.duration_s,
        "floor": stop.floor,
        "sampleCount": stop.sample_count,
        "first": _reference(stop.first),
        "last": _reference(stop.last),
    }


def _floor_transition(item: Any) -> dict:
    return {
        "fromFloor": item.from_floor,
        "toFloor": item.to_floor,
        "direction": item.direction,
        "observed": item.observed,
        "beforeT": item.before_t,
        "afterT": item.after_t,
        "before": _reference(item.before),
        "after": _reference(item.after),
        "qualification": item.qualification,
    }


def _separation(item: Any) -> dict:
    return {
        "teammate": item.teammate,
        "closestM": item.closest_m,
        "pairs": item.pairs,
        "floor": item.floor,
        "subjectT": item.subject_t,
        "teammateT": item.teammate_t,
        "timeDeltaS": item.time_delta_s,
        "timeAllowanceS": item.time_allowance_s,
        "subjectRef": _reference(item.subject_ref) if item.subject_ref else None,
        "teammateRef": _reference(item.teammate_ref) if item.teammate_ref else None,
        "floorsObserved": list(item.floors_observed),
        "omitted": item.omitted,
        "qualifications": list(item.qualifications),
    }


def _track(track: ActorTrack) -> dict:
    return {
        "actor": track.actor,
        "side": track.side,
        "operator": track.operator,
        "samples": [
            {
                "t": sample.t,
                "x": sample.x,
                "y": sample.y,
                "floor": sample.floor,
                "source": sample.source,
                "valid": sample.valid,
                "tUncertainty": sample.t_uncertainty,
                "stance": sample.stance,
            }
            for sample in track.samples
        ],
    }


def _spatial_report(report: Any, subject: ActorTrack, teammates: list[ActorTrack]) -> dict:
    coverage = report.coverage
    return {
        "status": report.status,
        "sourceId": report.source_id,
        "calibration": {
            "units": report.calibration.units,
            "coordinateSystem": report.calibration.coordinate_system,
            "mapName": report.calibration.map_name,
            "build": report.calibration.build,
        },
        "window": {
            "start": report.window.start_t,
            "end": report.window.end_t,
            "uncertainty": report.window.uncertainty_s,
        },
        "coverage": {
            "windowStartT": coverage.window_start_t,
            "windowEndT": coverage.window_end_t,
            "windowDurationS": coverage.window_duration_s,
            "sampleCount": coverage.sample_count,
            "validSampleCount": coverage.valid_sample_count,
            "firstT": coverage.first_t,
            "lastT": coverage.last_t,
            "observedDurationS": coverage.observed_duration_s,
            "coverageRatio": coverage.coverage_ratio,
            "coversStart": coverage.covers_start,
            "coversEnd": coverage.covers_end,
            "gaps": [_gap(gap) for gap in coverage.gaps],
            "qualifications": list(coverage.qualifications),
        },
        "observations": [_observation(observation) for observation in report.observations],
        "omissions": [_omission(omission) for omission in report.omissions],
        "questions": list(report.questions),
        "stops": [_stop(stop) for stop in report.stops],
        "floorTransitions": [
            _floor_transition(transition) for transition in report.floor_transitions
        ],
        "separations": [_separation(item) for item in report.separations],
        "tracks": [_track(subject)] + [_track(teammate) for teammate in teammates],
    }


def _event_citation(event: dict, canonical: dict) -> dict:
    kind = event.get("kind") or "Event"
    clock = event.get("clock")
    seconds = event.get("seconds")
    if clock:
        clock_text = str(clock)
    elif isinstance(seconds, (int, float)) and not isinstance(seconds, bool):
        clock_text = f"{seconds}s"
    else:
        clock_text = "unknown clock"
    actor = event.get("actor")
    target = event.get("target")
    if actor and target:
        fact = f"{kind} {actor} -> {target} at {clock_text} (source index {event['event_index']})."
    elif actor:
        fact = f"{kind} {actor} at {clock_text} (source index {event['event_index']})."
    else:
        fact = f"{kind} at {clock_text} (source index {event['event_index']})."
    return {
        "kind": "event",
        "label": "Decoded feed event",
        "fact": fact,
        "sourceEventIndex": event["event_index"],
        "canonical": canonical,
        "sources": [],
        "qualifications": [],
        "questions": [],
        "values": {
            "kind": kind,
            "clock": clock,
            "seconds": seconds,
            "actor": actor,
            "target": target,
            "canonicalStatus": canonical["status"],
        },
    }


# ---------------------------------------------------------------------------
# Entry point


def load_encounter(
    document: object,
    *,
    match_id: str,
    match_name: str,
    rounds: list[dict],
    decoded_map: str | None = None,
    decoded_build: str | None = None,
) -> dict:
    """Validate a manifest against the latest decode and analyze the encounter.

    Raises :class:`EncounterImportError` for malformed or mismatched evidence.
    Semantic clock disagreement is not a parse error: it is returned as an
    explicit unknown mapping so the caller can show an unavailable state.
    """

    manifest = _object(document, "encounter", _TOP_KEYS)
    fmt = _text(manifest.get("format"), "format")
    if fmt != ENCOUNTER_FORMAT:
        raise EncounterImportError(
            f"format must be {ENCOUNTER_FORMAT!r}, got {fmt!r}"
        )
    description = _optional_text(manifest.get("description"), "description", maximum=500)

    match = _object(manifest.get("match"), "match", _MATCH_KEYS)
    declared_id = _optional_text(match.get("id"), "match.id", maximum=128)
    if declared_id is not None and declared_id != match_id:
        raise EncounterImportError("match.id does not identify the requested decoded match")
    match_map = _text(match.get("map"), "match.map")
    match_build = _text(match.get("build"), "match.build")
    if decoded_build and match_build.casefold() != str(decoded_build).casefold():
        raise EncounterImportError(
            f"match.build {match_build!r} does not match the decoded build "
            f"{decoded_build!r}"
        )

    round_number = _integer(manifest.get("round"), "round", minimum=1)
    round_data = next(
        (entry for entry in rounds if entry.get("number") == round_number),
        None,
    )
    if round_data is None:
        raise EncounterImportError(
            f"round {round_number} is not part of the latest decode"
        )
    players = [player for player in round_data.get("players") or [] if isinstance(player, dict)]

    event_raw = _object(manifest.get("event"), "event", _EVENT_KEYS)
    source_index = _integer(event_raw.get("sourceIndex"), "event.sourceIndex", minimum=0)
    event_phase = _text(event_raw.get("phase"), "event.phase")
    event = next(
        (
            item
            for item in round_data.get("events") or []
            if item.get("event_index") == source_index
        ),
        None,
    )
    if event is None:
        raise EncounterImportError(
            f"event.sourceIndex {source_index} is not in decoded round {round_number}"
        )

    sync = _parse_clock(manifest.get("clock"), event_phase)
    request, (subject, teammates) = _parse_spatial(
        manifest.get("spatial"), players, match_map, match_build
    )

    request = EncounterRequest(
        source_id=f"{match_id}:r{round_number}:e{source_index}",
        calibration=request.calibration,
        window=request.window,
        subject=request.subject,
        teammates=request.teammates,
        thresholds=request.thresholds,
    )
    try:
        report = evaluate_encounter(request)
    except (SpatialAnalysisError, CalibrationError) as exc:
        raise EncounterImportError(f"spatial: {exc}") from exc

    mapping = sync.from_phase_clock(event_phase, event.get("seconds"))
    canonical = _sync_result(mapping)

    video_raw = manifest.get("video")
    video: dict | None = None
    if video_raw is not None:
        video_item = _object(video_raw, "video", _VIDEO_KEYS)
        segment_name = _text(video_item.get("segment"), "video.segment")
        segment = sync.segment(segment_name)
        if segment is None:
            raise EncounterImportError(
                f"video.segment {segment_name!r} is not a declared clock segment"
            )
        if segment.kind != CLIP:
            raise EncounterImportError("video.segment must name a clip segment")
        label = _optional_text(video_item.get("label"), "video.label")
        mime_type = _optional_text(video_item.get("mimeType"), "video.mimeType")
        video = {
            "segment": segment_name,
            "label": label,
            "mimeType": mime_type,
            "status": "unavailable",
            "clipTime": None,
            "uncertainty": None,
            "reason": "canonical_time_unavailable",
        }
        if mapping.ok and mapping.value is not None:
            clip = sync.to_source(segment_name, mapping.value)
            if clip.ok and clip.value is not None:
                video.update(
                    status="available",
                    clipTime=clip.value,
                    uncertainty=clip.uncertainty,
                    reason=None,
                )
            else:
                video["reason"] = clip.reason or "clip_unavailable"

    reports = {report_.name: report_ for report_ in sync.report()}
    segments = [
        _segment_report(reports[segment.name], segment)
        for segment in sync.segments
    ]

    observations = [_observation(observation) for observation in report.observations]
    omissions = [_omission(omission) for omission in report.omissions]
    if not mapping.ok:
        omissions.append(
            {
                "metric": "canonical_time",
                "reason": mapping.reason or "unknown",
                "detail": "The event keeps its ordinal source index but has no canonical time.",
            }
        )
    if video is not None and video["status"] != "available":
        omissions.append(
            {
                "metric": "video_playback",
                "reason": video["reason"] or "unavailable",
                "detail": "Playback is unavailable for this phase/segment anchor range.",
            }
        )

    citations = [_event_citation(event, canonical)] + [
        {"kind": "observation", **observation} for observation in observations
    ]

    if mapping.ok and report.status == "ok":
        overall = "ok"
    elif mapping.ok or report.status in ("ok", "partial"):
        overall = "partial"
    else:
        overall = "unavailable"

    notes = [
        "Calibrated annotations only; these are not native replay positions and do not establish POV visibility.",
        "No visibility, camera orientation or line-of-sight channel is imported.",
    ]
    if decoded_map and _canonical_map(decoded_map).casefold() != _canonical_map(match_map).casefold():
        notes.append(
            f"The decoded map label {decoded_map!r} differs from the annotated map "
            f"{match_map!r}; confirm the calibration before trusting distances."
        )

    return {
        "format": ENCOUNTER_FORMAT,
        "id": f"{match_id}:r{round_number}:e{source_index}",
        "matchId": match_id,
        "matchName": match_name,
        "round": round_number,
        "sourceEventIndex": source_index,
        "description": description,
        "event": {
            "sourceIndex": source_index,
            "ordinal": next(
                (
                    index
                    for index, item in enumerate(round_data.get("events") or [])
                    if item.get("event_index") == source_index
                ),
                None,
            ),
            "kind": event.get("kind"),
            "clock": event.get("clock"),
            "seconds": event.get("seconds"),
            "actor": event.get("actor"),
            "target": event.get("target"),
            "canonical": canonical,
        },
        "clock": {"eventPhase": event_phase, "segments": segments},
        "spatial": _spatial_report(report, subject, teammates),
        "video": video,
        "citations": citations,
        "omissions": omissions,
        "status": overall,
        "coverage": {
            "nativePositions": False,
            "povVisibility": False,
            "annotatedPositions": True,
            "sourceKind": "calibrated_annotations",
            "notes": notes,
        },
        "decodedMap": decoded_map,
        "decodedBuild": decoded_build,
    }
