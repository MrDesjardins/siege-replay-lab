"""Deterministic, evidence-only spatial encounter evaluation.

This is a pure standard-library analysis core over *observed* position samples.
It never reads a replay, a live game process, the network, or the UI.  Its job
is to turn explicit, timestamped samples into inspectable observations about a
bounded encounter window.

Rules encoded here (see ``docs/archive/NEXT.md`` workstream C):

* Every distance requires a declared metric calibration.  Screen-space,
  pixel, normalised, or otherwise unsupported coordinate systems are rejected.
* Samples are used exactly as observed.  Nothing is interpolated or
  extrapolated.  An invalid sample, an unverified source, a floor change, a
  timestamp that does not increase, or a gap longer than the configured limit
  ends a measurable run.  Metrics are never bridged across those boundaries.
* Same-floor teammate spacing is reported only for pairs of observations that
  are close enough in canonical time once both timestamps' stated uncertainty
  is added.
* A measured distance between observed positions is never presented as line of
  sight, a trade, a cause, or evidence of what a player knew.

The module returns frozen dataclasses so callers can inspect the evidence,
the omitted metrics and the coaching questions without parsing prose.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

__all__ = [
    'ActorTrack',
    'AnalysisThresholds',
    'CalibrationError',
    'CoverageReport',
    'EncounterReport',
    'EncounterRequest',
    'FloorTransition',
    'Gap',
    'MetricCalibration',
    'Observation',
    'ObservationValue',
    'Omission',
    'SourceReference',
    'SpatialAnalysisError',
    'SpatialSample',
    'Stop',
    'TeammateSeparation',
    'TimeWindow',
    'evaluate_encounter',
]

_METRES_BY_UNIT = {
    'm': 1.0,
    'meter': 1.0,
    'meters': 1.0,
    'metre': 1.0,
    'metres': 1.0,
    'cm': 0.01,
    'centimeter': 0.01,
    'centimeters': 0.01,
    'centimetre': 0.01,
    'centimetres': 0.01,
    'mm': 0.001,
    'millimeter': 0.001,
    'millimeters': 0.001,
    'millimetre': 0.001,
    'millimetres': 0.001,
}
_SUPPORTED_COORDINATE_SYSTEMS = frozenset({'map_xy'})
_VERIFIED_SOURCES = frozenset({'replay', 'manual', 'synthetic'})
_COVERAGE_GAP_REASONS = frozenset(
    {'time_gap', 'invalid_sample', 'untrusted_source', 'non_increasing_time'}
)


class SpatialAnalysisError(ValueError):
    """Raised when an analysis request cannot be interpreted safely."""


class CalibrationError(SpatialAnalysisError):
    """Raised when the declared frame cannot support metric distances."""


def _finite(value: object) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _integer(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _metres(value: float, places: int = 1) -> str:
    return f'{value:.{places}f} m'


def _seconds(value: float, places: int = 1) -> str:
    return f'{value:.{places}f} s'


STANCE_VALUES = frozenset({'standing', 'crouched', 'prone'})


@dataclass(frozen=True)
class MetricCalibration:
    """A declared, calibrated spatial frame.

    ``units`` names the units of the ``x`` and ``y`` values.  Only metric units
    are accepted; distances are always reported in metres.  ``map_name`` and
    ``build`` are provenance labels and are not interpreted.
    """

    units: str
    coordinate_system: str = 'map_xy'
    map_name: str | None = None
    build: str | None = None

    def scale_to_metres(self) -> float:
        if not _text(self.units):
            raise CalibrationError(
                'A metric unit is required (for example "m", "cm" or "mm").'
            )
        unit = self.units.strip().lower()
        if unit not in _METRES_BY_UNIT:
            raise CalibrationError(
                f'Unsupported units {self.units!r}; distances require metric units.'
            )
        system = (
            self.coordinate_system.strip().lower()
            if _text(self.coordinate_system)
            else ''
        )
        if system not in _SUPPORTED_COORDINATE_SYSTEMS:
            raise CalibrationError(
                f'Unsupported coordinate system {self.coordinate_system!r}; '
                'only calibrated map_xy positions are accepted.'
            )
        if not _text(self.map_name):
            raise CalibrationError(
                'Calibrated coordinates must declare the map they belong to.'
            )
        if not _text(self.build):
            raise CalibrationError(
                'Calibrated coordinates must declare the game build they belong to.'
            )
        return _METRES_BY_UNIT[unit]


@dataclass(frozen=True)
class TimeWindow:
    """Round-local canonical seconds bounding the encounter being reviewed."""

    start_t: float
    end_t: float
    uncertainty_s: float = 0.0

    def __post_init__(self) -> None:
        if not _finite(self.start_t) or not _finite(self.end_t):
            raise SpatialAnalysisError('Window bounds must be finite canonical seconds.')
        if not _finite(self.uncertainty_s) or self.uncertainty_s < 0:
            raise SpatialAnalysisError(
                'Window uncertainty must be a finite non-negative number of seconds.'
            )
        if self.end_t <= self.start_t:
            raise SpatialAnalysisError('Window end_t must be greater than start_t.')

    @property
    def duration_s(self) -> float:
        return self.end_t - self.start_t


@dataclass(frozen=True)
class SpatialSample:
    """One explicit observation, in the declared metric frame.

    ``valid`` follows the spatial contract: ``False`` marks a known gap and is
    never bridged.  Callers must mark death, spectator, or source switches with
    ``valid=False``; the evaluator never infers them.  Invalid samples may carry
    non-finite ``x``/``y`` because only ``t`` and ``floor`` are used to break a
    run.
    """

    t: float
    x: float
    y: float
    floor: int
    source: str
    valid: bool = True
    t_uncertainty: float = 0.0
    stance: str | None = None

    def __post_init__(self) -> None:
        if not _finite(self.t):
            raise SpatialAnalysisError('Sample t must be a finite canonical second.')
        if not _integer(self.floor):
            raise SpatialAnalysisError('Sample floor must be an integer.')
        if not _text(self.source):
            raise SpatialAnalysisError('Sample source must be a non-empty label.')
        if not isinstance(self.valid, bool):
            raise SpatialAnalysisError('Sample valid must be a boolean.')
        if not _finite(self.t_uncertainty) or self.t_uncertainty < 0:
            raise SpatialAnalysisError(
                'Sample t_uncertainty must be finite and non-negative.'
            )
        if self.valid and not (_finite(self.x) and _finite(self.y)):
            raise SpatialAnalysisError('Valid samples require finite x and y coordinates.')
        if self.stance is not None:
            if not isinstance(self.stance, str) or self.stance not in STANCE_VALUES:
                raise SpatialAnalysisError(
                    'Sample stance must be one of standing, crouched or prone, or None.'
                )


@dataclass(frozen=True)
class ActorTrack:
    """One actor's ordered observations plus identity and provenance labels."""

    actor: str
    side: str | None = None
    operator: str | None = None
    samples: Sequence[SpatialSample] = ()

    def __post_init__(self) -> None:
        if not _text(self.actor):
            raise SpatialAnalysisError('ActorTrack.actor must be a non-empty label.')
        if self.side is not None and not isinstance(self.side, str):
            raise SpatialAnalysisError('ActorTrack.side must be text or None.')
        if not isinstance(self.samples, Sequence) or isinstance(self.samples, (str, bytes)):
            raise SpatialAnalysisError(
                'ActorTrack.samples must be a sequence of SpatialSample values.'
            )
        for sample in self.samples:
            if not isinstance(sample, SpatialSample):
                raise SpatialAnalysisError(
                    'ActorTrack.samples must contain SpatialSample values.'
                )
        object.__setattr__(self, 'samples', tuple(self.samples))


@dataclass(frozen=True)
class AnalysisThresholds:
    """Explicit, inspectable thresholds used by the deterministic analysis."""

    max_gap_s: float = 1.0
    stop_speed_mps: float = 0.25
    min_stop_duration_s: float = 1.0
    min_stop_samples: int = 3
    min_metric_samples: int = 2
    separation_time_tolerance_s: float = 0.35
    boundary_tolerance_s: float = 0.25

    def __post_init__(self) -> None:
        for name in (
            'max_gap_s',
            'stop_speed_mps',
            'min_stop_duration_s',
            'separation_time_tolerance_s',
            'boundary_tolerance_s',
        ):
            value = getattr(self, name)
            if not _finite(value) or value < 0:
                raise SpatialAnalysisError(f'{name} must be finite and non-negative.')
        if not _integer(self.min_stop_samples) or self.min_stop_samples < 2:
            raise SpatialAnalysisError('min_stop_samples must be an integer of at least 2.')
        if not _integer(self.min_metric_samples) or self.min_metric_samples < 2:
            raise SpatialAnalysisError('min_metric_samples must be an integer of at least 2.')


@dataclass(frozen=True)
class EncounterRequest:
    """Everything the evaluator needs; nothing is looked up or guessed."""

    source_id: str
    calibration: MetricCalibration
    window: TimeWindow
    subject: ActorTrack
    teammates: Sequence[ActorTrack] = ()
    thresholds: AnalysisThresholds = field(default_factory=AnalysisThresholds)

    def __post_init__(self) -> None:
        if not _text(self.source_id):
            raise SpatialAnalysisError('source_id must identify the evidence source.')
        if not isinstance(self.calibration, MetricCalibration):
            raise SpatialAnalysisError('calibration must be a MetricCalibration.')
        if not isinstance(self.window, TimeWindow):
            raise SpatialAnalysisError('window must be a TimeWindow.')
        if not isinstance(self.subject, ActorTrack):
            raise SpatialAnalysisError('subject must be an ActorTrack.')
        if not isinstance(self.thresholds, AnalysisThresholds):
            raise SpatialAnalysisError('thresholds must be AnalysisThresholds.')
        if not isinstance(self.teammates, Sequence) or isinstance(
            self.teammates, (str, bytes)
        ):
            raise SpatialAnalysisError('teammates must be a sequence of ActorTrack values.')
        for teammate in self.teammates:
            if not isinstance(teammate, ActorTrack):
                raise SpatialAnalysisError('teammates must contain ActorTrack values.')
        object.__setattr__(self, 'teammates', tuple(self.teammates))
        names = [self.subject.actor] + [teammate.actor for teammate in self.teammates]
        if len(set(names)) != len(names):
            raise SpatialAnalysisError(
                'Actor names must be unique across the subject and teammates.'
            )


@dataclass(frozen=True)
class SourceReference:
    """A stable pointer back into the exact input sample that supports a claim."""

    source_id: str
    actor: str
    sample_index: int
    t: float
    source: str

    def describe(self) -> str:
        return f'{self.actor}[{self.sample_index}] t={self.t:.3f}s ({self.source})'


@dataclass(frozen=True)
class Gap:
    """An interval between usable observations that was not measured."""

    reason: str
    before_t: float
    after_t: float
    duration_s: float
    before: SourceReference
    after: SourceReference


@dataclass(frozen=True)
class Stop:
    """A qualifying near-stationary interval inside one continuous run."""

    start_t: float
    end_t: float
    duration_s: float
    floor: int
    sample_count: int
    first: SourceReference
    last: SourceReference


@dataclass(frozen=True)
class FloorTransition:
    """A floor difference between consecutive runs, observed or not."""

    from_floor: int
    to_floor: int
    direction: str
    observed: bool
    before_t: float
    after_t: float
    before: SourceReference
    after: SourceReference
    qualification: str | None = None


@dataclass(frozen=True)
class TeammateSeparation:
    """Closest same-floor, time-aligned spacing observed for one teammate."""

    teammate: str
    closest_m: float | None
    pairs: int
    floor: int | None
    subject_t: float | None
    teammate_t: float | None
    time_delta_s: float | None
    time_allowance_s: float | None
    subject_ref: SourceReference | None
    teammate_ref: SourceReference | None
    floors_observed: tuple[int, ...] = ()
    omitted: str | None = None
    qualifications: tuple[str, ...] = ()


ObservationValue = float | int | str | bool | None


@dataclass(frozen=True)
class Observation:
    """A structured, evidence-linked observation plus an open review question."""

    code: str
    label: str
    fact: str
    sources: tuple[SourceReference, ...] = ()
    qualifications: tuple[str, ...] = ()
    questions: tuple[str, ...] = ()
    values: tuple[tuple[str, ObservationValue], ...] = ()

    def value(self, name: str) -> ObservationValue:
        for key, value in self.values:
            if key == name:
                return value
        return None

    def as_values(self) -> dict[str, ObservationValue]:
        return dict(self.values)


@dataclass(frozen=True)
class Omission:
    """Why one metric or teammate comparison could not be computed."""

    metric: str
    reason: str
    detail: str = ''


@dataclass(frozen=True)
class CoverageReport:
    """What part of the encounter window the subject's samples actually cover."""

    window_start_t: float
    window_end_t: float
    window_duration_s: float
    sample_count: int
    valid_sample_count: int
    first_t: float | None
    last_t: float | None
    observed_duration_s: float
    coverage_ratio: float
    covers_start: bool
    covers_end: bool
    gaps: tuple[Gap, ...]
    qualifications: tuple[str, ...] = ()


@dataclass(frozen=True)
class EncounterReport:
    """The complete, deterministic result of evaluating one encounter window."""

    status: str
    source_id: str
    calibration: MetricCalibration
    window: TimeWindow
    coverage: CoverageReport
    observations: tuple[Observation, ...]
    omissions: tuple[Omission, ...]
    questions: tuple[str, ...]
    stops: tuple[Stop, ...]
    floor_transitions: tuple[FloorTransition, ...]
    separations: tuple[TeammateSeparation, ...]


@dataclass(frozen=True)
class _Point:
    index: int
    sample: SpatialSample


@dataclass(frozen=True)
class _Run:
    points: tuple[_Point, ...]
    start_reason: str | None

    @property
    def floor(self) -> int:
        return self.points[0].sample.floor

    @property
    def first_t(self) -> float:
        return self.points[0].sample.t

    @property
    def last_t(self) -> float:
        return self.points[-1].sample.t

    @property
    def duration_s(self) -> float:
        return self.last_t - self.first_t


def _usable(sample: SpatialSample) -> bool:
    return sample.valid and sample.source.strip().lower() in _VERIFIED_SOURCES


def _segment(
    windowed: Sequence[tuple[int, SpatialSample]], thresholds: AnalysisThresholds
) -> list[_Run]:
    runs: list[_Run] = []
    current: list[_Point] = []
    pending_reason: str | None = None
    previous: _Point | None = None

    def flush(reason: str | None) -> None:
        nonlocal current, pending_reason, previous
        if current:
            runs.append(_Run(points=tuple(current), start_reason=pending_reason))
        current = []
        pending_reason = reason
        previous = None

    for index, sample in windowed:
        if not _usable(sample):
            flush('invalid_sample' if not sample.valid else 'untrusted_source')
            continue
        point = _Point(index=index, sample=sample)
        if previous is None:
            current.append(point)
            previous = point
            continue
        delta = sample.t - previous.sample.t
        if delta <= 0:
            flush('non_increasing_time')
        elif delta > thresholds.max_gap_s:
            flush('time_gap')
        elif sample.floor != previous.sample.floor:
            flush('floor_change')
        current.append(point)
        previous = point

    flush(None)
    return runs


def _reference(
    source_id: str, actor: str, point: _Point
) -> SourceReference:
    sample = point.sample
    return SourceReference(
        source_id=source_id,
        actor=actor,
        sample_index=point.index,
        t=sample.t,
        source=sample.source,
    )


def _distance_m(first: SpatialSample, second: SpatialSample, scale: float) -> float:
    return math.hypot(
        (second.x - first.x) * scale,
        (second.y - first.y) * scale,
    )


def _detect_stops(
    run: _Run,
    scale: float,
    thresholds: AnalysisThresholds,
    make_reference: Callable[[_Point], SourceReference],
) -> list[Stop]:
    stops: list[Stop] = []
    points = run.points
    index = 0
    while index < len(points) - 1:
        end = index
        while end < len(points) - 1:
            first = points[end].sample
            second = points[end + 1].sample
            delta = second.t - first.t
            if delta <= 0:
                break
            if _distance_m(first, second, scale) / delta > thresholds.stop_speed_mps:
                break
            end += 1
        count = end - index + 1
        duration = points[end].sample.t - points[index].sample.t
        if (
            end > index
            and count >= thresholds.min_stop_samples
            and duration >= thresholds.min_stop_duration_s
        ):
            stops.append(
                Stop(
                    start_t=points[index].sample.t,
                    end_t=points[end].sample.t,
                    duration_s=duration,
                    floor=run.floor,
                    sample_count=count,
                    first=make_reference(points[index]),
                    last=make_reference(points[end]),
                )
            )
        index = end if end > index else index + 1
    return stops


def evaluate_encounter(request: EncounterRequest) -> EncounterReport:
    """Evaluate one encounter window from explicit observed samples.

    The result is deterministic for the same input and does not contain any
    inferred sight line, trade, intent, or cause.  Preconditions that make the
    whole frame unusable (unsupported units or coordinate system) raise
    :class:`CalibrationError`; metrics that cannot be measured are returned as
    :class:`Omission` entries instead.
    """

    scale = request.calibration.scale_to_metres()
    window = request.window
    thresholds = request.thresholds
    source_id = request.source_id
    subject = request.subject

    def make_reference(point: _Point) -> SourceReference:
        return _reference(source_id, subject.actor, point)

    windowed = [
        (index, sample)
        for index, sample in enumerate(subject.samples)
        if window.start_t <= sample.t <= window.end_t
    ]
    runs = _segment(windowed, thresholds)

    usable_points = [point for run in runs for point in run.points]
    sample_count = len(windowed)
    valid_sample_count = len(usable_points)
    first_t = runs[0].first_t if runs else None
    last_t = runs[-1].last_t if runs else None
    observed_duration = sum(run.duration_s for run in runs)

    covers_start = any(
        point.sample.t - point.sample.t_uncertainty
        <= window.start_t + thresholds.boundary_tolerance_s
        for point in usable_points
    )
    covers_end = any(
        point.sample.t + point.sample.t_uncertainty
        >= window.end_t - thresholds.boundary_tolerance_s
        for point in usable_points
    )
    coverage_ratio = (
        min(1.0, observed_duration / window.duration_s)
        if window.duration_s > 0
        else 0.0
    )

    gaps: list[Gap] = []
    for previous_run, current_run in zip(runs, runs[1:]):
        reason = current_run.start_reason or 'unknown_break'
        if reason not in _COVERAGE_GAP_REASONS:
            continue
        gaps.append(
            Gap(
                reason=reason,
                before_t=previous_run.last_t,
                after_t=current_run.first_t,
                duration_s=current_run.first_t - previous_run.last_t,
                before=make_reference(previous_run.points[-1]),
                after=make_reference(current_run.points[0]),
            )
        )

    coverage_qualifications: list[str] = []
    if sample_count > valid_sample_count:
        coverage_qualifications.append(
            'Invalid or unverified samples were excluded from measured runs.'
        )
    if gaps:
        coverage_qualifications.append(
            'Measured time excludes intervals with no usable observation.'
        )
    if not covers_start:
        coverage_qualifications.append('The window start is not observed.')
    if not covers_end:
        coverage_qualifications.append('The window end is not observed.')
    if any(point.sample.t_uncertainty for point in usable_points):
        coverage_qualifications.append(
            'Sample timestamps carry stated uncertainty.'
        )
    if window.uncertainty_s:
        coverage_qualifications.append(
            f'Window placement itself carries {window.uncertainty_s:.2f} s of stated uncertainty.'
        )
    if any(len({point.sample.source for point in run.points}) > 1 for run in runs):
        coverage_qualifications.append(
            'Some continuous runs mix evidence sources; each sample source is retained.'
        )

    coverage = CoverageReport(
        window_start_t=window.start_t,
        window_end_t=window.end_t,
        window_duration_s=window.duration_s,
        sample_count=sample_count,
        valid_sample_count=valid_sample_count,
        first_t=first_t,
        last_t=last_t,
        observed_duration_s=observed_duration,
        coverage_ratio=coverage_ratio,
        covers_start=covers_start,
        covers_end=covers_end,
        gaps=tuple(gaps),
        qualifications=tuple(coverage_qualifications),
    )

    observations: list[Observation] = []
    omissions: list[Omission] = []

    coverage_sources = (
        tuple(
            [make_reference(runs[0].points[0]), make_reference(runs[-1].points[-1])]
        )
        if runs
        else ()
    )
    observations.append(
        Observation(
            code='observed_window_coverage',
            label='Observed window coverage',
            fact=(
                f'{valid_sample_count} valid sample(s) cover '
                f'{_seconds(observed_duration)} of the '
                f'{_seconds(window.duration_s)} window '
                f'({coverage_ratio * 100:.0f}%).'
            ),
            sources=coverage_sources,
            qualifications=tuple(coverage_qualifications),
            questions=(
                'Which parts of this window have no observed sample, and what '
                'explains the recording gap?',
            ),
            values=(
                ('sample_count', sample_count),
                ('valid_sample_count', valid_sample_count),
                ('observed_duration_s', observed_duration),
                ('coverage_ratio', coverage_ratio),
                ('covers_start', covers_start),
                ('covers_end', covers_end),
            ),
        )
    )

    measurable_runs = [run for run in runs if len(run.points) >= 2]
    path_length: float | None = None
    if valid_sample_count < thresholds.min_metric_samples or not measurable_runs:
        omissions.append(
            Omission(
                metric='path_length',
                reason='insufficient_continuous_samples',
                detail=(
                    'At least one continuous same-floor run with two or more '
                    'usable samples is required.'
                ),
            )
        )
    else:
        path_length = 0.0
        for run in measurable_runs:
            for first, second in zip(run.points, run.points[1:]):
                path_length += _distance_m(first.sample, second.sample, scale)
        path_qualifications: list[str] = []
        if len(runs) > 1:
            if any(run.start_reason in _COVERAGE_GAP_REASONS for run in runs[1:]):
                path_qualifications.append(
                    'Path excludes unobserved intervals between runs.'
                )
            if any(run.start_reason == 'floor_change' for run in runs[1:]):
                path_qualifications.append(
                    'Path excludes steps across observed floor changes.'
                )
        path_sources = tuple(
            make_reference(point)
            for run in measurable_runs
            for point in (run.points[0], run.points[-1])
        )
        observations.append(
            Observation(
                code='measured_path_length',
                label='Measured path length',
                fact=(
                    f'Measured path length was {_metres(path_length)} across '
                    f'{len(measurable_runs)} continuous same-floor run(s).'
                ),
                sources=path_sources,
                qualifications=tuple(path_qualifications),
                questions=(
                    'Does this measured path match the route you intended to take?',
                    'Where do the observations place your slowest movement?',
                ),
                values=(
                    ('path_length_m', path_length),
                    ('measurable_runs', len(measurable_runs)),
                ),
            )
        )

    displacement: float | None = None
    if valid_sample_count < thresholds.min_metric_samples:
        omissions.append(
            Omission(
                metric='displacement',
                reason='insufficient_samples',
                detail='Two or more usable samples are required.',
            )
        )
    elif len(runs) > 1:
        omissions.append(
            Omission(
                metric='displacement',
                reason='interrupted_observation',
                detail=(
                    'Net displacement is omitted when the window contains a gap '
                    'or floor change, because connecting the endpoints would '
                    'bridge unobserved time.'
                ),
            )
        )
    elif runs and len(runs[0].points) >= 2:
        first = runs[0].points[0]
        last = runs[0].points[-1]
        displacement = _distance_m(first.sample, last.sample, scale)
        observations.append(
            Observation(
                code='net_displacement',
                label='Net displacement',
                fact=(
                    f'Net planar displacement was {_metres(displacement)} over '
                    f'the continuous same-floor observation.'
                ),
                sources=(make_reference(first), make_reference(last)),
                qualifications=(
                    'Net displacement is endpoint separation, not a proof of '
                    'the intended route.',
                ),
                questions=(
                    'Does the net movement match where you meant to end up?',
                ),
                values=(('displacement_m', displacement),),
            )
        )

    stops: list[Stop] = []
    stop_runs = [run for run in runs if len(run.points) >= thresholds.min_stop_samples]
    if not stop_runs:
        omissions.append(
            Omission(
                metric='stops',
                reason='insufficient_continuous_samples',
                detail=(
                    f'At least one run with {thresholds.min_stop_samples} usable '
                    'samples is required to assess stops.'
                ),
            )
        )
    else:
        for run in stop_runs:
            stops.extend(_detect_stops(run, scale, thresholds, make_reference))
        total_stop_time = sum(stop.duration_s for stop in stops)
        if stops:
            fact = (
                f'{len(stops)} stationary interval(s) were detected, totalling '
                f'{_seconds(total_stop_time)}, using a '
                f'{thresholds.stop_speed_mps:.2f} m/s speed threshold and a '
                f'{_seconds(thresholds.min_stop_duration_s)} minimum.'
            )
        else:
            fact = (
                'No qualifying stationary interval was detected in the '
                'measurable runs at the configured thresholds.'
            )
        observations.append(
            Observation(
                code='observed_stops',
                label='Observed stops',
                fact=fact,
                sources=tuple(
                    reference
                    for stop in stops
                    for reference in (stop.first, stop.last)
                ),
                qualifications=(
                    'A stop is a thresholded observation, not proof that an '
                    'actor was stationary between samples.',
                ),
                questions=(
                    'What were you holding during these pauses, and does the '
                    'footage show the same holds?',
                ),
                values=(
                    ('count', len(stops)),
                    ('total_duration_s', total_stop_time),
                    ('stop_speed_mps', thresholds.stop_speed_mps),
                    ('min_stop_duration_s', thresholds.min_stop_duration_s),
                ),
            )
        )

    floor_transitions: list[FloorTransition] = []
    for previous_run, current_run in zip(runs, runs[1:]):
        if previous_run.floor == current_run.floor:
            continue
        reason = current_run.start_reason
        observed = reason == 'floor_change'
        qualification = None
        if not observed:
            qualification = (
                'Floor difference falls across an unobserved interval; the '
                'transition itself was not observed.'
            )
        elif abs(current_run.floor - previous_run.floor) > 1:
            qualification = (
                'Intermediate floors were not observed between these samples.'
            )
        floor_transitions.append(
            FloorTransition(
                from_floor=previous_run.floor,
                to_floor=current_run.floor,
                direction=(
                    'up'
                    if current_run.floor > previous_run.floor
                    else 'down'
                    if current_run.floor < previous_run.floor
                    else 'same'
                ),
                observed=observed,
                before_t=previous_run.last_t,
                after_t=current_run.first_t,
                before=make_reference(previous_run.points[-1]),
                after=make_reference(current_run.points[0]),
                qualification=qualification,
            )
        )

    observed_transitions = [item for item in floor_transitions if item.observed]
    unobserved_transitions = [item for item in floor_transitions if not item.observed]
    floor_qualifications: list[str] = []
    if unobserved_transitions:
        floor_qualifications.append(
            'Some floor differences fall across unobserved intervals and are '
            'not counted as transitions.'
        )
    if any(item.qualification for item in observed_transitions):
        floor_qualifications.append(
            'Some observed floor transitions skip intermediate floors.'
        )
    if not usable_points:
        omissions.append(
            Omission(
                metric='floor_transitions',
                reason='no_valid_samples',
                detail='No usable subject sample falls inside the encounter window.',
            )
        )
    else:
        if observed_transitions:
            up_count = sum(item.direction == 'up' for item in observed_transitions)
            down_count = sum(item.direction == 'down' for item in observed_transitions)
            floor_fact = (
                f'{len(observed_transitions)} floor transition(s) were observed '
                f'({up_count} up, {down_count} down).'
            )
        else:
            floor_fact = 'No floor transition was observed between usable samples.'
        observations.append(
            Observation(
                code='floor_transitions_observed',
                label='Observed floor transitions',
                fact=floor_fact,
                sources=tuple(
                    reference
                    for item in floor_transitions
                    for reference in (item.before, item.after)
                ),
                qualifications=tuple(floor_qualifications),
                questions=(
                    'Were any stairway transitions part of your route, and does '
                    'the footage show them where the samples place them?',
                ),
                values=(
                    ('observed_count', len(observed_transitions)),
                    ('unobserved_count', len(unobserved_transitions)),
                ),
            )
        )

    separations: list[TeammateSeparation] = []
    for teammate in request.teammates:
        teammate_windowed = [
            (index, sample)
            for index, sample in enumerate(teammate.samples)
            if window.start_t <= sample.t <= window.end_t
        ]
        teammate_points = [
            _Point(index=index, sample=sample)
            for index, sample in teammate_windowed
            if _usable(sample)
        ]
        floors_seen = tuple(
            sorted(
                {
                    point.sample.floor
                    for point in usable_points
                    if any(
                        other.sample.floor == point.sample.floor
                        for other in teammate_points
                    )
                }
            )
        )

        if (
            subject.side
            and teammate.side
            and subject.side.strip().lower() != teammate.side.strip().lower()
        ):
            omitted = 'not_a_teammate_side_mismatch'
            separations.append(
                TeammateSeparation(
                    teammate=teammate.actor,
                    closest_m=None,
                    pairs=0,
                    floor=None,
                    subject_t=None,
                    teammate_t=None,
                    time_delta_s=None,
                    time_allowance_s=None,
                    subject_ref=None,
                    teammate_ref=None,
                    floors_observed=floors_seen,
                    omitted=omitted,
                )
            )
            omissions.append(
                Omission(
                    metric=f'separation:{teammate.actor}',
                    reason=omitted,
                    detail='The declared sides differ, so this is not a teammate.',
                )
            )
            continue

        if not usable_points:
            omitted = 'subject_not_observed'
        elif not teammate_points:
            omitted = 'teammate_not_observed'
        else:
            omitted = None

        candidates: list[
            tuple[float, float, int, int, _Point, _Point, float]
        ] = []
        same_floor_time_deltas: list[float] = []
        if omitted is None:
            for subject_point in usable_points:
                for teammate_point in teammate_points:
                    if subject_point.sample.floor != teammate_point.sample.floor:
                        continue
                    delta = abs(subject_point.sample.t - teammate_point.sample.t)
                    same_floor_time_deltas.append(delta)
                    allowance = (
                        thresholds.separation_time_tolerance_s
                        + subject_point.sample.t_uncertainty
                        + teammate_point.sample.t_uncertainty
                    )
                    if delta <= allowance:
                        distance = _distance_m(
                            subject_point.sample,
                            teammate_point.sample,
                            scale,
                        )
                        candidates.append(
                            (
                                distance,
                                delta,
                                subject_point.index,
                                teammate_point.index,
                                subject_point,
                                teammate_point,
                                allowance,
                            )
                        )

        if omitted is None and not candidates:
            omitted = (
                'different_floors_only'
                if not same_floor_time_deltas
                else 'no_time_aligned_observation'
            )

        if omitted is not None:
            detail = {
                'subject_not_observed': 'The subject has no usable sample in the window.',
                'teammate_not_observed': 'The teammate has no usable sample in the window.',
                'different_floors_only': (
                    'No subject and teammate observations share a floor in the window.'
                ),
                'no_time_aligned_observation': (
                    'Same-floor observations exist, but none are close enough in '
                    'canonical time once stated uncertainty is included.'
                ),
            }.get(omitted, '')
            separations.append(
                TeammateSeparation(
                    teammate=teammate.actor,
                    closest_m=None,
                    pairs=0,
                    floor=None,
                    subject_t=None,
                    teammate_t=None,
                    time_delta_s=(
                        min(same_floor_time_deltas)
                        if same_floor_time_deltas
                        else None
                    ),
                    time_allowance_s=(
                        thresholds.separation_time_tolerance_s
                        if same_floor_time_deltas
                        else None
                    ),
                    subject_ref=None,
                    teammate_ref=None,
                    floors_observed=floors_seen,
                    omitted=omitted,
                    qualifications=(
                        'Same-floor spacing requires observations close enough '
                        'in canonical time; no bridge was attempted.',
                    ),
                )
            )
            omissions.append(
                Omission(
                    metric=f'separation:{teammate.actor}',
                    reason=omitted,
                    detail=detail,
                )
            )
            continue

        distance, delta, _, _, subject_point, teammate_point, allowance = min(
            candidates,
            key=lambda item: (item[0], item[1], item[2], item[3]),
        )
        uncertainty = subject_point.sample.t_uncertainty + teammate_point.sample.t_uncertainty
        min_delta, max_delta = max(0.0, delta - uncertainty), delta + uncertainty
        alignment = ('within_tolerance' if max_delta <= thresholds.separation_time_tolerance_s
                     else 'possible_alignment')
        separation = TeammateSeparation(
            teammate=teammate.actor,
            closest_m=distance,
            pairs=len(candidates),
            floor=subject_point.sample.floor,
            subject_t=subject_point.sample.t,
            teammate_t=teammate_point.sample.t,
            time_delta_s=delta,
            time_allowance_s=allowance,
            subject_ref=make_reference(subject_point),
            teammate_ref=_reference(source_id, teammate.actor, teammate_point),
            floors_observed=floors_seen,
            qualifications=(
                'The timestamps may align, but their stated uncertainty does not establish simultaneous spacing.'
                if alignment == 'possible_alignment' else
                'The timestamps are within the configured tolerance even at their maximum plausible separation.',
                'Measured spacing only; it does not establish line of sight, a '
                'trade, or either player knowing the same information.',
            ),
        )
        separations.append(separation)
        observations.append(
            Observation(
                code='same_floor_teammate_separation',
                label=('Possible same-floor teammate alignment' if alignment == 'possible_alignment'
                       else 'Same-floor teammate separation'),
                fact=(
                    f'The closest eligible pair of same-floor samples for you and teammate '
                    f'{teammate.actor!r} were {_metres(distance)} apart '
                    f'(subject t={subject_point.sample.t:.2f} s, teammate '
                    f't={teammate_point.sample.t:.2f} s; plausible time difference '
                    f'{min_delta:.2f}–{max_delta:.2f} s).'
                ),
                sources=(separation.subject_ref, separation.teammate_ref),
                qualifications=separation.qualifications,
                questions=(
                    f'Review the footage around t={subject_point.sample.t:.2f} s: '
                    f'what angle was {teammate.actor} holding, and did either '
                    'player know the other was there?',
                ),
                values=(
                    ('teammate', teammate.actor),
                    ('closest_m', distance),
                    ('pairs', len(candidates)),
                    ('floor', subject_point.sample.floor),
                    ('time_delta_s', delta),
                    ('time_allowance_s', allowance),
                    ('alignment', alignment),
                    ('min_time_delta_s', min_delta),
                    ('max_time_delta_s', max_delta),
                ),
            )
        )

    questions: list[str] = []
    for observation in observations:
        for question in observation.questions:
            if question not in questions:
                questions.append(question)

    fully_covered = (
        covers_start
        and covers_end
        and coverage_ratio >= 1.0 - 1e-9
    )
    if valid_sample_count == 0:
        status = 'empty'
        omissions.append(
            Omission(
                metric='spatial_metrics',
                reason='no_valid_samples',
                detail='No usable subject sample falls inside the encounter window.',
            )
        )
    elif omissions or not fully_covered:
        status = 'partial'
    else:
        status = 'ok'

    return EncounterReport(
        status=status,
        source_id=source_id,
        calibration=request.calibration,
        window=window,
        coverage=coverage,
        observations=tuple(observations),
        omissions=tuple(omissions),
        questions=tuple(questions),
        stops=tuple(stops),
        floor_transitions=tuple(floor_transitions),
        separations=tuple(separations),
    )
