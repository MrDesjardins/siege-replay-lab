"""Pure, explicit synchronization from source readings to canonical round time.

Canonical ``t`` is elapsed seconds from the start of the round, including the
preparation phase. A displayed countdown is only a phase-local label: it resets
between phases and after a plant, so it is never treated as a global clock.

The module maps two kinds of explicitly anchored observations:

* ``phase_clock`` segments: a phase label (``prep``, ``action``,
  ``post_plant``, ...) and a displayed clock reading in seconds.
* ``clip`` segments: seconds into a named observer clip or recording.

Every segment is named and independent. Anchors inside a segment must be
strictly ordered in both source and canonical time. Mapping is linear between
anchors and only inside the bracketed range: there is no extrapolation and no
interpolation across a gap, phase change or timer reset. Requests that cannot
be resolved, and segments whose anchors disagree, produce an explicit unknown
result instead of a guess.

Provenance and a stated half-width uncertainty travel with every result. This
module never consumes ordinary event feeds or ordinal event indices; callers
must supply explicit anchors, and event order remains a separate concern.
"""

from __future__ import annotations

from bisect import bisect_right
from collections.abc import Iterable
from dataclasses import dataclass
from math import isfinite
from numbers import Real

__all__ = [
    "Anchor",
    "CLIP",
    "PHASE_CLOCK",
    "ClockSync",
    "ClockSyncError",
    "OK",
    "RoundTrip",
    "Segment",
    "SegmentReport",
    "SyncResult",
    "UNKNOWN",
]

PHASE_CLOCK = "phase_clock"
CLIP = "clip"
_KINDS = frozenset({PHASE_CLOCK, CLIP})

OK = "ok"
UNKNOWN = "unknown"

_DIRECTIONS = frozenset({"down", "up"})
_EPSILON = 1e-9
DEFAULT_RESIDUAL_TOLERANCE = 0.25


class ClockSyncError(ValueError):
    """An anchor set or segment description is structurally invalid."""


def _finite_number(value: object, *, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, Real):
        raise ClockSyncError(f"{field} must be a finite number, got {value!r}")
    number = float(value)
    if not isfinite(number):
        raise ClockSyncError(f"{field} must be finite, got {value!r}")
    return number


def _query_number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, Real):
        return None
    number = float(value)
    return number if isfinite(number) else None


def _provenance(source: str, *items: str) -> tuple[str, ...]:
    ordered: list[str] = []
    for item in (source, *items):
        if item not in ordered:
            ordered.append(item)
    return tuple(ordered)


def _unknown(reason: str, segment: str | None = None) -> "SyncResult":
    return SyncResult(status=UNKNOWN, reason=reason, segment=segment)


@dataclass(frozen=True)
class Anchor:
    """One explicit observation tying a source reading to canonical time.

    ``source_value`` is a displayed phase clock or clip time in seconds.
    ``canonical`` is elapsed seconds from the start of preparation.
    ``uncertainty`` is a stated half-width in canonical seconds.
    ``estimate`` marks a canonical value that is estimated, not measured.
    """

    source_value: float
    canonical: float
    provenance: str
    uncertainty: float = 0.0
    estimate: bool = False

    def __post_init__(self) -> None:
        source = _finite_number(self.source_value, field="anchor source_value")
        canonical = _finite_number(self.canonical, field="anchor canonical")
        if source < 0:
            raise ClockSyncError("anchor source_value must be non-negative")
        if canonical < 0:
            raise ClockSyncError("anchor canonical must be non-negative")
        uncertainty = _finite_number(self.uncertainty, field="anchor uncertainty")
        if uncertainty < 0:
            raise ClockSyncError("anchor uncertainty must be non-negative")
        if not isinstance(self.provenance, str) or not self.provenance.strip():
            raise ClockSyncError("anchor provenance must be a non-empty string")
        if not isinstance(self.estimate, bool):
            raise ClockSyncError("anchor estimate must be a bool")
        object.__setattr__(self, "source_value", source)
        object.__setattr__(self, "canonical", canonical)
        object.__setattr__(self, "uncertainty", uncertainty)


@dataclass(frozen=True)
class Segment:
    """A named, independent stretch with one source axis and ordered anchors.

    ``kind`` is ``"phase_clock"`` or ``"clip"``. A phase clock also needs a
    ``phase`` label and a ``direction``: ``"down"`` for a countdown, ``"up"``
    for elapsed-in-phase seconds. Clip segments use seconds into the clip.
    ``source`` identifies the underlying source (file, hash, phase, ...).

    An inactive segment is explicitly unknown; it may have no anchors so it can
    represent a known gap. An active segment needs at least one anchor.
    """

    name: str
    kind: str
    source: str
    anchors: Iterable[Anchor]
    phase: str | None = None
    direction: str = "down"
    active: bool = True

    def __post_init__(self) -> None:
        if not isinstance(self.name, str) or not self.name.strip():
            raise ClockSyncError("segment name must be a non-empty string")
        if self.kind not in _KINDS:
            raise ClockSyncError(f"segment kind must be {PHASE_CLOCK!r} or {CLIP!r}")
        if not isinstance(self.source, str) or not self.source.strip():
            raise ClockSyncError("segment source must be a non-empty string")
        if not isinstance(self.active, bool):
            raise ClockSyncError("segment active must be a bool")
        if self.kind == PHASE_CLOCK:
            if not isinstance(self.phase, str) or not self.phase.strip():
                raise ClockSyncError("phase_clock segments require a non-empty phase label")
            if self.direction not in _DIRECTIONS:
                raise ClockSyncError("phase_clock direction must be 'down' or 'up'")
        else:
            if self.phase is not None:
                raise ClockSyncError("clip segments must not declare a phase")
            if self.direction != "down":
                raise ClockSyncError("clip segments do not use a direction")
        if isinstance(self.anchors, (str, bytes)):
            raise ClockSyncError("segment anchors must be an iterable of Anchor")
        try:
            anchors = tuple(self.anchors)
        except TypeError as exc:
            raise ClockSyncError("segment anchors must be an iterable of Anchor") from exc
        if not all(isinstance(anchor, Anchor) for anchor in anchors):
            raise ClockSyncError("every segment anchor must be an Anchor")
        if self.active and not anchors:
            raise ClockSyncError("active segment needs at least one anchor")
        object.__setattr__(self, "anchors", anchors)
        if anchors:
            self._validate_order(anchors)

    def _axis(self, source_value: float) -> float:
        if self.kind == PHASE_CLOCK and self.direction == "down":
            return -source_value
        return source_value

    def _validate_order(self, anchors: tuple[Anchor, ...]) -> None:
        previous_axis: float | None = None
        previous_canonical: float | None = None
        for anchor in anchors:
            axis = self._axis(anchor.source_value)
            if previous_axis is not None and axis <= previous_axis:
                raise ClockSyncError(
                    f"segment {self.name!r}: anchors must be strictly ordered by source"
                )
            if previous_canonical is not None and anchor.canonical <= previous_canonical:
                raise ClockSyncError(
                    f"segment {self.name!r}: anchors must be strictly ordered by canonical time"
                )
            previous_axis = axis
            previous_canonical = anchor.canonical


@dataclass(frozen=True)
class SyncResult:
    """Outcome of one mapping request, carrying provenance and uncertainty."""

    status: str
    value: float | None = None
    uncertainty: float | None = None
    provenance: tuple[str, ...] = ()
    estimate: bool = False
    segment: str | None = None
    reason: str | None = None

    @property
    def ok(self) -> bool:
        return self.status == OK


@dataclass(frozen=True)
class SegmentReport:
    """Diagnostics for one segment, including anchor residuals."""

    name: str
    kind: str
    source: str
    phase: str | None
    active: bool
    consistent: bool
    anchors: int
    first_canonical: float | None
    last_canonical: float | None
    rate: float | None
    max_residual: float | None
    residual_limit: float | None
    anchor_residuals: tuple[float, ...]
    notes: tuple[str, ...] = ()


@dataclass(frozen=True)
class RoundTrip:
    """Two mappings that should recover the original coordinate."""

    first: SyncResult
    second: SyncResult
    error: float | None

    @property
    def ok(self) -> bool:
        return self.first.ok and self.second.ok


@dataclass(frozen=True)
class _Compiled:
    segment: Segment
    axes: tuple[float, ...]
    consistent: bool
    rate: float | None
    max_residual: float | None
    residual_limit: float | None
    residuals: tuple[float, ...]
    notes: tuple[str, ...]


def _compile(segment: Segment, tolerance: float) -> _Compiled:
    anchors = segment.anchors
    axes = tuple(segment._axis(anchor.source_value) for anchor in anchors)
    if len(anchors) < 2:
        return _Compiled(segment, axes, True, None, 0.0, tolerance, (0.0,) * len(anchors), ())

    first = anchors[0]
    last = anchors[-1]
    span = axes[-1] - axes[0]
    rate = (last.canonical - first.canonical) / span
    max_residual = 0.0
    residual_limit = tolerance
    residuals = [0.0] * len(anchors)
    notes: list[str] = []

    for index in range(1, len(anchors) - 1):
        anchor = anchors[index]
        weight = (axes[index] - axes[0]) / span
        predicted = first.canonical + (last.canonical - first.canonical) * weight
        residual = abs(anchor.canonical - predicted)
        endpoint_uncertainty = (1.0 - weight) * first.uncertainty + weight * last.uncertainty
        allowed = endpoint_uncertainty + anchor.uncertainty + tolerance
        residuals[index] = residual
        max_residual = max(max_residual, residual)
        residual_limit = max(residual_limit, allowed)
        if residual > allowed:
            notes.append(
                f"anchor {index} ({anchor.provenance!r}) residual "
                f"{residual:.3f}s exceeds {allowed:.3f}s"
            )

    return _Compiled(
        segment,
        axes,
        not notes,
        rate,
        max_residual,
        residual_limit,
        tuple(residuals),
        tuple(notes),
    )


class ClockSync:
    """Resolve explicitly anchored source readings to canonical round time.

    Construction validates structure strictly and raises ``ClockSyncError`` for
    malformed input. Semantic disagreement between anchors does not raise; it
    marks that segment inconsistent so every request against it is unknown,
    with the residual available from :meth:`report`.
    """

    def __init__(
        self,
        segments: Iterable[Segment],
        *,
        residual_tolerance: float = DEFAULT_RESIDUAL_TOLERANCE,
    ) -> None:
        if isinstance(segments, (str, bytes)):
            raise ClockSyncError("segments must be an iterable of Segment")
        try:
            items = tuple(segments)
        except TypeError as exc:
            raise ClockSyncError("segments must be an iterable of Segment") from exc
        if not all(isinstance(segment, Segment) for segment in items):
            raise ClockSyncError("every segment must be a Segment")
        tolerance = _finite_number(residual_tolerance, field="residual_tolerance")
        if tolerance < 0:
            raise ClockSyncError("residual_tolerance must be non-negative")
        names = [segment.name for segment in items]
        if len(set(names)) != len(names):
            raise ClockSyncError("segment names must be unique")

        self._segments = items
        self._by_name = {segment.name: segment for segment in items}
        self._residual_tolerance = tolerance
        self._compiled = {segment.name: _compile(segment, tolerance) for segment in items}

    def __len__(self) -> int:
        return len(self._segments)

    @property
    def segments(self) -> tuple[Segment, ...]:
        return self._segments

    @property
    def names(self) -> tuple[str, ...]:
        return tuple(self._by_name)

    def segment(self, name: str) -> Segment | None:
        return self._by_name.get(name)

    def report(self) -> tuple[SegmentReport, ...]:
        """Return per-segment diagnostics, including anchor residuals."""
        reports: list[SegmentReport] = []
        for compiled in self._compiled.values():
            segment = compiled.segment
            anchors = segment.anchors
            reports.append(
                SegmentReport(
                    name=segment.name,
                    kind=segment.kind,
                    source=segment.source,
                    phase=segment.phase,
                    active=segment.active,
                    consistent=compiled.consistent,
                    anchors=len(anchors),
                    first_canonical=anchors[0].canonical if anchors else None,
                    last_canonical=anchors[-1].canonical if anchors else None,
                    rate=compiled.rate,
                    max_residual=compiled.max_residual,
                    residual_limit=compiled.residual_limit,
                    anchor_residuals=compiled.residuals,
                    notes=compiled.notes,
                )
            )
        return tuple(reports)

    def to_canonical(self, segment: str, source_value: float) -> SyncResult:
        """Map a clip time or phase clock reading to canonical seconds.

        The request must fall inside the segment's anchored range. Values
        outside it, and values that are not finite numbers, are unknown.
        """
        query = _query_number(source_value)
        if query is None:
            return _unknown("invalid_query")
        compiled = self._compiled.get(segment)
        if compiled is None:
            return _unknown("unknown_segment")
        return self._to_canonical(compiled, query)

    def to_source(self, segment: str, canonical: float) -> SyncResult:
        """Map canonical seconds back to a clip time or phase clock reading.

        The returned value is in the segment's source units. Uncertainty is
        converted with the local canonical-to-source rate.
        """
        query = _query_number(canonical)
        if query is None:
            return _unknown("invalid_query")
        compiled = self._compiled.get(segment)
        if compiled is None:
            return _unknown("unknown_segment")
        return self._to_source(compiled, query)

    def from_phase_clock(self, phase: str, clock: float) -> SyncResult:
        """Map an observed phase clock reading to canonical seconds.

        A phase label can describe more than one independent segment when a
        timer resets. A reading that fits more than one active segment is
        reported unknown (ambiguous), never guessed.
        """
        query = _query_number(clock)
        if query is None or not isinstance(phase, str) or not phase.strip():
            return _unknown("invalid_query")
        candidates = [
            compiled
            for compiled in self._compiled.values()
            if compiled.segment.kind == PHASE_CLOCK and compiled.segment.phase == phase
        ]
        return self._resolve(candidates, query, missing_reason="unknown_phase")

    def from_clip_time(self, clip: str, clip_time: float) -> SyncResult:
        """Map seconds into a named clip to canonical seconds.

        ``clip`` matches a clip segment's ``source`` or ``name``. A time that
        fits more than one segment is unknown (ambiguous).
        """
        query = _query_number(clip_time)
        if query is None or not isinstance(clip, str) or not clip.strip():
            return _unknown("invalid_query")
        candidates = [
            compiled
            for compiled in self._compiled.values()
            if compiled.segment.kind == CLIP
            and (compiled.segment.source == clip or compiled.segment.name == clip)
        ]
        return self._resolve(candidates, query, missing_reason="unknown_clip")

    def round_trip(self, segment: str, source_value: float) -> RoundTrip:
        """Map source to canonical and back to source."""
        forward = self.to_canonical(segment, source_value)
        if not forward.ok or forward.value is None:
            return RoundTrip(forward, _unknown("not_mapped", segment), None)
        recovered = self.to_source(segment, forward.value)
        error = abs(recovered.value - source_value) if recovered.ok and recovered.value is not None else None
        return RoundTrip(forward, recovered, error)

    def round_trip_canonical(self, segment: str, canonical: float) -> RoundTrip:
        """Map canonical to source and back to canonical."""
        forward = self.to_source(segment, canonical)
        if not forward.ok or forward.value is None:
            return RoundTrip(forward, _unknown("not_mapped", segment), None)
        recovered = self.to_canonical(segment, forward.value)
        error = abs(recovered.value - canonical) if recovered.ok and recovered.value is not None else None
        return RoundTrip(forward, recovered, error)

    def _resolve(
        self, candidates: list[_Compiled], query: float, *, missing_reason: str
    ) -> SyncResult:
        if not candidates:
            return _unknown(missing_reason)
        matches: list[SyncResult] = []
        reasons: set[str] = set()
        for compiled in candidates:
            result = self._to_canonical(compiled, query)
            if result.ok:
                matches.append(result)
            elif result.reason is not None:
                reasons.add(result.reason)
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            return _unknown("ambiguous")
        if "inconsistent_anchors" in reasons:
            return _unknown("inconsistent_anchors")
        if reasons == {"inactive"}:
            return _unknown("inactive")
        return _unknown("out_of_range")

    @staticmethod
    def _anchor_result(segment: Segment, index: int, *, canonical: bool) -> SyncResult:
        anchor = segment.anchors[index]
        return SyncResult(
            status=OK,
            value=anchor.canonical if canonical else anchor.source_value,
            uncertainty=anchor.uncertainty,
            provenance=_provenance(segment.source, anchor.provenance),
            estimate=anchor.estimate,
            segment=segment.name,
        )

    @staticmethod
    def _local_rate(segment: Segment, left_index: int) -> float:
        left = segment.anchors[left_index]
        right = segment.anchors[left_index + 1]
        return (right.canonical - left.canonical) / (
            segment._axis(right.source_value) - segment._axis(left.source_value)
        )

    def _source_anchor_result(self, compiled: _Compiled, index: int) -> SyncResult:
        segment = compiled.segment
        anchor = segment.anchors[index]
        rate = 1.0 if len(segment.anchors) == 1 else self._local_rate(
            segment, min(index, len(segment.anchors) - 2)
        )
        return SyncResult(
            status=OK,
            value=anchor.source_value,
            uncertainty=anchor.uncertainty / rate,
            provenance=_provenance(segment.source, anchor.provenance),
            estimate=anchor.estimate,
            segment=segment.name,
        )

    def _to_canonical(self, compiled: _Compiled, source_value: float) -> SyncResult:
        segment = compiled.segment
        if not segment.active:
            return _unknown("inactive", segment.name)
        if not compiled.consistent:
            return _unknown("inconsistent_anchors", segment.name)
        anchors = segment.anchors
        if not anchors:
            return _unknown("no_anchors", segment.name)

        axes = compiled.axes
        axis = segment._axis(source_value)
        if len(anchors) == 1:
            if abs(axis - axes[0]) <= _EPSILON:
                return self._anchor_result(segment, 0, canonical=True)
            return _unknown("out_of_range", segment.name)
        if axis < axes[0] - _EPSILON or axis > axes[-1] + _EPSILON:
            return _unknown("out_of_range", segment.name)

        index = bisect_right(axes, axis) - 1
        index = min(max(index, 0), len(axes) - 2)
        if abs(axis - axes[index]) <= _EPSILON:
            return self._anchor_result(segment, index, canonical=True)
        if abs(axis - axes[index + 1]) <= _EPSILON:
            return self._anchor_result(segment, index + 1, canonical=True)

        left, right = anchors[index], anchors[index + 1]
        weight = (axis - axes[index]) / (axes[index + 1] - axes[index])
        value = left.canonical + (right.canonical - left.canonical) * weight
        return SyncResult(
            status=OK,
            value=value,
            uncertainty=max(left.uncertainty, right.uncertainty),
            provenance=_provenance(segment.source, left.provenance, right.provenance),
            estimate=left.estimate or right.estimate,
            segment=segment.name,
        )

    def _to_source(self, compiled: _Compiled, canonical: float) -> SyncResult:
        segment = compiled.segment
        if not segment.active:
            return _unknown("inactive", segment.name)
        if not compiled.consistent:
            return _unknown("inconsistent_anchors", segment.name)
        anchors = segment.anchors
        if not anchors:
            return _unknown("no_anchors", segment.name)

        base_rate = compiled.rate if compiled.rate else 1.0
        if len(anchors) == 1:
            if abs(canonical - anchors[0].canonical) <= _EPSILON:
                return SyncResult(
                    status=OK,
                    value=anchors[0].source_value,
                    uncertainty=anchors[0].uncertainty / base_rate,
                    provenance=_provenance(segment.source, anchors[0].provenance),
                    estimate=anchors[0].estimate,
                    segment=segment.name,
                )
            return _unknown("out_of_range", segment.name)

        times = tuple(anchor.canonical for anchor in anchors)
        if canonical < times[0] - _EPSILON or canonical > times[-1] + _EPSILON:
            return _unknown("out_of_range", segment.name)

        index = bisect_right(times, canonical) - 1
        index = min(max(index, 0), len(times) - 2)
        if abs(canonical - times[index]) <= _EPSILON:
            return self._source_anchor_result(compiled, index)
        if abs(canonical - times[index + 1]) <= _EPSILON:
            return self._source_anchor_result(compiled, index + 1)

        left, right = anchors[index], anchors[index + 1]
        weight = (canonical - times[index]) / (times[index + 1] - times[index])
        rate = self._local_rate(segment, index)
        value = left.source_value + (right.source_value - left.source_value) * weight
        return SyncResult(
            status=OK,
            value=value,
            uncertainty=max(left.uncertainty, right.uncertainty) / rate,
            provenance=_provenance(segment.source, left.provenance, right.provenance),
            estimate=left.estimate or right.estimate,
            segment=segment.name,
        )
