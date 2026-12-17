import type { EngagementSummary, PlayableEngagement, PositionSample, SeriesPoint, TrackSample } from '../types';
import { gapThreshold, isSupported, yawSpans, type YawSpan } from './sample.ts';

const EPS = 1e-9;
const MAX_POSITION_GAP = 0.5 + EPS;

const wrap = (d: number) => 180 - (((180 - d) % 360 + 360) % 360);

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// ---------------------------------------------------------------------------
// Sample-level aim evidence (derived from the stored engagement series).

export interface BestAlignmentSample {
  signedDeg: number;
  absDeg: number;
  time: number;
  /** Inclusive scope that was searched. */
  from: number;
  to: number;
  /** Count of measured heading samples inside the scope. */
  n: number;
}

/** Smallest absolute horizontal error in the last `scopeS` before an anchor. */
export function bestAlignmentSample(points: SeriesPoint[], end: number, windowStart: number, scopeS = 2): BestAlignmentSample | null {
  const from = Math.max(windowStart, end - scopeS);
  let best: BestAlignmentSample | null = null;
  let n = 0;
  for (const [t, value] of points) {
    if (value === null || !Number.isFinite(value) || t < from - EPS || t > end + EPS) continue;
    n += 1;
    if (!best || Math.abs(value) < Math.abs(best.signedDeg) - EPS) {
      best = { signedDeg: value, absDeg: Math.abs(value), time: t, from, to: end, n: 0 };
    }
  }
  if (best) best.n = n;
  return best;
}

export interface AimPoint { t: number; deg: number }

export interface AimProgression {
  /** Alignment threshold in degrees (mirrors `aim_engine.align_threshold_deg`). */
  threshold: number;
  start: number;
  end: number;
  /** Largest observed offset before the start, when one exists. */
  widestBefore: AimPoint | null;
  /** Observed sample nearest the start (within 100 ms). */
  atStart: AimPoint | null;
  /** First observed sample at or after the start within the threshold. */
  firstWithin: AimPoint | null;
  /** Longest gap between heading samples from the start to `firstWithin`, in ms. */
  gapBeforeWithinMs: number | null;
  /** Samples from `firstWithin` to the end. */
  afterWithin: { maxAbsDeg: number; n: number; longestGapMs: number } | null;
  /** Last observed sample at or before the end (within 250 ms). */
  last: AimPoint | null;
}

const ms = (s: number) => Math.round(s * 1000);

/**
 * Summarises how the horizontal heading offset moved from contact (or the assumed
 * start) to the elimination anchor, using only observed series samples. It does
 * not fill gaps: crossing times are bounded by the samples around them.
 */
export function aimProgression(points: SeriesPoint[], start: number, end: number, windowStart: number, threshold: number): AimProgression | null {
  const rows = points
    .filter((p): p is [number, number] => p[1] !== null && Number.isFinite(p[1]) && p[0] >= windowStart - EPS && p[0] <= end + EPS)
    .sort((a, b) => a[0] - b[0]);
  if (!rows.length || end <= start) return null;
  let widestBefore: AimPoint | null = null;
  let atStart: AimPoint | null = null;
  for (const [t, deg] of rows) {
    if (t < start - EPS && (!widestBefore || Math.abs(deg) > Math.abs(widestBefore.deg))) widestBefore = { t, deg };
    if (Math.abs(t - start) <= 0.1 + EPS && (!atStart || Math.abs(t - start) < Math.abs(atStart.t - start))) atStart = { t, deg };
  }
  const scoped = rows.filter(([t]) => t >= start - EPS);
  let firstWithin: AimPoint | null = null;
  let gapBeforeWithinMs: number | null = null;
  let prev: number | null = null;
  let gap = 0;
  for (const [t, deg] of scoped) {
    gap = Math.max(gap, prev === null ? 0 : t - prev);
    prev = t;
    if (Math.abs(deg) <= threshold + EPS) {
      firstWithin = { t, deg };
      gapBeforeWithinMs = ms(gap);
      break;
    }
  }
  let afterWithin: AimProgression['afterWithin'] = null;
  if (firstWithin) {
    const tail = scoped.filter(([t]) => t >= firstWithin!.t - EPS);
    let longest = 0;
    for (let i = 1; i < tail.length; i++) longest = Math.max(longest, tail[i][0] - tail[i - 1][0]);
    longest = Math.max(longest, end - tail[tail.length - 1][0]);
    afterWithin = { maxAbsDeg: round2(Math.max(...tail.map(([, d]) => Math.abs(d)))), n: tail.length, longestGapMs: ms(longest) };
  }
  const lastRow = rows[rows.length - 1];
  const last = lastRow[0] >= start - EPS && end - lastRow[0] <= 0.25 + EPS ? { t: lastRow[0], deg: lastRow[1] } : null;
  return { threshold, start, end, widestBefore, atStart, firstWithin, gapBeforeWithinMs, afterWithin, last };
}

export interface TurnEvidence {
  degPerSecond: number;
  /** Timestamp of the later heading sample in the fastest interval. */
  time: number;
  from: number;
  to: number;
  samples: number;
}

/** Fastest observed heading change between two adjacent yaw samples. */
export function headingTurnEvidence(track: TrackSample[], from: number, to: number): TurnEvidence | null {
  const rows = track
    .filter((row): row is PositionSample => isSupported(row) && row[4] !== null && row[0] >= from - EPS && row[0] <= to + EPS)
    .sort((a, b) => a[0] - b[0]);
  let best: TurnEvidence | null = null;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    const dt = b[0] - a[0];
    if (dt <= EPS) continue;
    const rate = Math.abs(wrap((b[4] as number) - (a[4] as number))) / dt;
    if (!best || rate > best.degPerSecond) {
      best = { degPerSecond: rate, time: b[0], from, to, samples: rows.length };
    }
  }
  return best;
}

/** Mirrors `aim_engine.align_threshold_deg`: half a 0.25 m head width, floor 2°. */
export function alignThresholdDeg(distance: number | null | undefined): number {
  if (distance == null || !Number.isFinite(distance) || distance <= 0) return 2;
  return Math.max(2, (Math.atan(0.125 / distance) * 180) / Math.PI);
}

export type OvershootStatus = 'measured' | 'none' | 'unavailable';

export interface OvershootEvidence {
  status: OvershootStatus;
  /** Peak signed-heading overshoot magnitude in degrees, when measured. */
  overshootDeg: number | null;
  /** Timestamp of the sample where the overshoot was largest. */
  time: number | null;
  over: boolean | null;
  reason: string | null;
  from: number;
  to: number;
}

/**
 * Bounded overshoot over [contact, anchor] from the stored signed error and
 * distance series. A position gap or too few heading samples leaves it unknown.
 */
export function overshootEvidence(yawPoints: SeriesPoint[], distancePoints: SeriesPoint[], from: number, to: number): OvershootEvidence {
  const empty = { overshootDeg: null, time: null, over: null, from, to } as const;
  if (distancePoints.length === 0) return { ...empty, status: 'unavailable', reason: 'no distance series for this index' };
  const inScope = distancePoints
    .filter(([t]) => t >= from - EPS && t <= to + EPS)
    .sort((a, b) => a[0] - b[0]);
  if (!inScope.some(([, value]) => value != null)) return { ...empty, status: 'unavailable', reason: 'no distance sample inside the scope' };
  if (inScope.some(([, value]) => value == null)) return { ...empty, status: 'unavailable', reason: 'position gap during the flick' };
  const distances = inScope as [number, number][];
  const distanceNear = (t: number) => distances.reduce((best, point) =>
    Math.abs(point[0] - t) < Math.abs(best[0] - t) ? point : best, distances[0])[1];
  const points = yawPoints
    .filter(([t]) => t >= from - EPS && t <= to + EPS)
    .sort((a, b) => a[0] - b[0]);
  if (!points.length) return { ...empty, status: 'unavailable', reason: 'no heading sample after contact' };
  const live: { t: number; err: number }[] = [];
  for (const [t, value] of points) {
    if (value === null || !Number.isFinite(value)) continue;
    live.push({ t, err: value });
  }
  if (live.length < 2) return { ...empty, status: 'unavailable', reason: 'fewer than two heading samples after contact' };
  if (Math.abs(live[0].err) < alignThresholdDeg(distanceNear(live[0].t))) {
    return { ...empty, status: 'none', reason: 'already aligned at contact (no flick)' };
  }
  let continuous = live[0].err;
  let previous = continuous;
  const sign0 = continuous > 0 ? 1 : -1;
  let overshootDeg = 0;
  let time = live[0].t;
  for (const point of live.slice(1)) {
    continuous += wrap(point.err - previous);
    previous = point.err;
    const value = -continuous * sign0;
    if (value > overshootDeg) {
      overshootDeg = value;
      time = point.t;
    }
  }
  return {
    status: 'measured',
    overshootDeg: round2(overshootDeg),
    time,
    over: overshootDeg > alignThresholdDeg(distanceNear(live[live.length - 1].t)),
    reason: null,
    from,
    to,
  };
}

// ---------------------------------------------------------------------------
// Timeline coverage strip.

export type PositionCoverageKind = 'observed' | 'still' | 'interpolated' | 'unknown';

export interface PositionCoverageSpan {
  a: number;
  b: number;
  kind: PositionCoverageKind;
}

export interface CoverageReport {
  position: PositionCoverageSpan[];
  positionTicks: number[];
  gaps: [number, number][];
  /** Heading is live where no held or unknown span covers the timeline. */
  yaw: YawSpan[];
  yawLive: { a: number; b: number }[];
  pitchTicks: number[];
  /** Authoritative death cutoff, when inside the window. */
  cutoff: number | null;
  lastPosition: number | null;
}

/** Position, heading, pitch and death coverage for one actor over [t0, t1]. */
export function coverageBands(track: TrackSample[], t0: number, t1: number, death: number | null): CoverageReport {
  const end = Math.max(t0, Math.min(t1, death ?? Infinity));
  const rows = track.filter((row) => row[0] >= t0 - EPS && row[0] <= end + EPS);
  const position: PositionCoverageSpan[] = [];
  const positionTicks: number[] = [];
  let previous: PositionSample | null = null;
  for (const row of rows) {
    if (!isSupported(row)) {
      previous = null;
      continue;
    }
    positionTicks.push(row[0]);
    if (previous && row[0] - previous[0] <= MAX_POSITION_GAP) {
      const observed = previous[6] === true && row[6] === true;
      const still = previous[6] === 'still' || row[6] === 'still';
      const last = position[position.length - 1];
      const kind: PositionCoverageKind = observed ? 'observed' : still ? 'still' : previous[6] == null || row[6] == null ? 'unknown' : 'interpolated';
      if (last && last.kind === kind && previous[0] <= last.b + EPS) last.b = row[0];
      else position.push({ a: previous[0], b: row[0], kind });
    }
    previous = row;
  }
  const gaps: [number, number][] = [];
  let positionCursor = t0;
  for (const span of position) {
    if (span.a > positionCursor + EPS) gaps.push([positionCursor, span.a]);
    positionCursor = Math.max(positionCursor, span.b);
  }
  if (positionCursor < end - EPS) gaps.push([positionCursor, end]);
  const headingRows = track.filter(row => death === null || row[0] < death);
  const yaw = yawSpans(headingRows, t0, end, gapThreshold(track)).flatMap(span => position.flatMap(pose => {
    const a = Math.max(span.a, pose.a), b = Math.min(span.b, pose.b);
    return b > a ? [{ ...span, a, b }] : [];
  }));
  yaw.push(...gaps.map(([a, b]) => ({ a, b, state: 'unknown' as const })));
  yaw.sort((a, b) => a.a - b.a);
  const yawLive: { a: number; b: number }[] = [];
  let cursor = t0;
  for (const span of yaw) {
    if (span.a > cursor + EPS) yawLive.push({ a: cursor, b: Math.min(span.a, end) });
    cursor = Math.max(cursor, span.b);
  }
  if (cursor < end - EPS) yawLive.push({ a: cursor, b: end });
  const pitchTicks = rows.filter((row) => isSupported(row) && row[5] != null && (death === null || row[0] < death)).map((row) => row[0]);
  return {
    position,
    positionTicks,
    gaps,
    yaw,
    yawLive,
    pitchTicks,
    cutoff: death != null && death <= t1 + EPS ? death : null,
    lastPosition: positionTicks[positionTicks.length - 1] ?? null,
  };
}

// ---------------------------------------------------------------------------
// Like-for-like reference classification.

export type ReferenceCriterion = 'side' | 'map' | 'elevation' | 'distance' | 'contact';

export const REFERENCE_CRITERIA: { key: ReferenceCriterion; label: string }[] = [
  { key: 'side', label: 'Side' },
  { key: 'map', label: 'Map' },
  { key: 'elevation', label: 'Elevation' },
  { key: 'distance', label: 'Distance band' },
  { key: 'contact', label: 'Contact type' },
];

export interface ReferenceSubject {
  side: string | null;
  map: string | null;
  mapName?: string | null;
  elevationRel?: string | null;
  distanceM?: number | null;
  distanceKind?: string | null;
  eventClass?: string | null;
  confidence?: string | null;
  contactSource?: string | null;
  excluded?: boolean | null;
}

export interface ReferenceClassification {
  compatible: boolean;
  mismatches: ReferenceCriterion[];
  flags: Record<ReferenceCriterion, boolean>;
  notes: string[];
}

const normalize = (value: string | null | undefined) => value?.trim().toLowerCase() ?? '';

/** Same distance bands the engine uses. */
export function distanceBand(distance: number | null | undefined): string | null {
  if (distance == null || !Number.isFinite(distance)) return null;
  if (distance < 5) return '0-5 m';
  if (distance < 10) return '5-10 m';
  if (distance < 20) return '10-20 m';
  if (distance < 40) return '20-40 m';
  return '40+ m';
}

function eventKind(subject: ReferenceSubject): string {
  if (subject.eventClass) return subject.eventClass;
  if (subject.confidence === 'proximity_only') return 'contact';
  if (subject.confidence && subject.confidence !== 'kill_anchored') return 'unknown';
  return 'duel';
}

function mapMatches(a: ReferenceSubject, b: ReferenceSubject): boolean {
  const known = (value: string | null | undefined) => {
    const key = normalize(value);
    return !key || /^(?:unknown|unlisted|map unknown|unlisted map|map\(\d+\))$/.test(key) ? '' : key;
  };
  const aa = known(a.map), bb = known(b.map);
  if (aa && bb) return aa === bb;
  const an = known(a.mapName), bn = known(b.mapName);
  return Boolean(an && bn && an === bn);
}

function contactProvenance(subject: ReferenceSubject): string | null {
  if (subject.contactSource) return subject.contactSource;
  return eventKind(subject) === 'contact' ? 'detected' : null;
}

/** Compares the current fight with a candidate reference on five evidence axes. */
export function classifyReference(current: ReferenceSubject, candidate: ReferenceSubject): ReferenceClassification {
  const side = Boolean(normalize(current.side)) && normalize(current.side) === normalize(candidate.side);
  const map = mapMatches(current, candidate);
  const elevation = Boolean(current.elevationRel) && current.elevationRel === candidate.elevationRel;
  const band = distanceBand(current.distanceM);
  const candidateBand = distanceBand(candidate.distanceM);
  const kindA = current.distanceKind ?? null;
  const kindB = candidate.distanceKind ?? null;
  const distance = band != null && band === candidateBand
    && Boolean(kindA && kindB && normalize(kindA) === normalize(kindB));
  const kind = eventKind(current);
  const candidateKind = eventKind(candidate);
  const provenance = contactProvenance(current);
  const candidateProvenance = contactProvenance(candidate);
  const contact = kind === candidateKind && provenance != null && provenance === candidateProvenance;
  const flags: Record<ReferenceCriterion, boolean> = { side, map, elevation, distance, contact };
  const notes: string[] = [];
  if (!side) notes.push(current.side && candidate.side ? 'different side' : 'side unavailable');
  if (!map) notes.push(current.map || current.mapName ? 'different or unknown map' : 'map unavailable');
  if (!elevation) notes.push(current.elevationRel && candidate.elevationRel ? 'different elevation' : 'elevation unavailable');
  if (!distance) notes.push(band && candidateBand ? 'different distance band or kind' : 'distance unavailable');
  if (!contact) notes.push(provenance && candidateProvenance ? 'different contact type or provenance' : 'contact provenance unavailable');
  if (kindA != null && kindB != null && normalize(kindA) !== normalize(kindB)) notes.push('legacy versus 3D distance');
  const exclusionMatch = Boolean(current.excluded) === Boolean(candidate.excluded);
  if (!exclusionMatch) notes.push('one fight is excluded from stats');
  return {
    compatible: side && map && elevation && distance && contact && exclusionMatch,
    mismatches: REFERENCE_CRITERIA.filter(({ key }) => !flags[key]).map(({ key }) => key),
    flags,
    notes,
  };
}

/** The comparable evidence axes for an engagement detail. */
export function referenceSubject(detail: PlayableEngagement): ReferenceSubject {
  const e = detail.engagement;
  const actor = detail.actors.find((a) => a.role === 'player');
  return {
    side: actor?.side ?? null,
    map: detail.map,
    mapName: detail.mapName,
    elevationRel: e.elevationRel,
    distanceM: e.distanceM,
    distanceKind: e.distanceKind,
    eventClass: e.eventClass,
    confidence: e.confidence,
    contactSource: e.contactSource,
    excluded: e.excluded,
  };
}

/** Convenience for candidates listed from a round in a match. */
export function candidateSubject(row: EngagementSummary, side: string | null, map: string | null, mapName?: string | null): ReferenceSubject {
  return {
    side,
    map,
    mapName,
    elevationRel: row.elevationRel,
    distanceM: row.distanceM,
    distanceKind: row.distanceKind,
    eventClass: row.eventClass,
    confidence: row.confidence,
    contactSource: row.contactSource,
    excluded: row.excluded,
  };
}
