import type { EngagementActor, EngagementDetail, Map3D, PositionSample, SeriesPoint, TrackSample } from '../types';
import { verticalDeg } from '../format.ts';

export const EYE_HEIGHT = 1.6; // assumed standing; candidate stance does not change aim eye height
export const HEAD_WIDTH = 0.25;

export function pitchTelemetryLabel(pose: Pick<Pose, 'pitch' | 'pitchEvidence'>): string {
  if (pose.pitch == null) return 'Pitch unknown';
  const pitch = verticalDeg(pose.pitch);
  return pose.pitchEvidence === 'interpolated' ? `View pitch ${pitch} · interpolated for camera` : `Observed view pitch ${pitch}`;
}

export type PositionEvidence = 'observed' | 'still' | 'held' | 'resampled' | 'interpolated' | 'unknown';
export const POSITION_EVIDENCE_LABEL: Record<PositionEvidence, string> = {
  observed: 'observed XYZ', still: 'standing still between two records', held: 'last known position, held', resampled: 'resampled XYZ', interpolated: 'XYZ interpolated between replay rows', unknown: 'XYZ source unknown',
};

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** degrees, math convention (0 = +x, CCW) */
  yaw: number | null;
  /** Degrees above level; unavailable between widely spaced observations. */
  pitch: number | null;
  pitchEvidence: 'sample' | 'interpolated' | null;
  positionEvidence: PositionEvidence;
  /** true when the yaw is held from an earlier row without a close bracket */
  yawGap: boolean;
  yawEvidence: 'sample' | 'interpolated' | 'held' | null;
  /** Last known pitch at any age. For the camera only; never a reading. */
  lastPitch: number | null;
  /** The position or heading is a last known value: draw it, never measure with it. */
  stale: boolean;
}

export function headingRayStyle(pose: Pick<Pose, 'yawGap' | 'pitch'>): 'held-yaw' | 'unknown-pitch' | 'solid' {
  if (pose.yawGap) return 'held-yaw';
  return pose.pitch == null ? 'unknown-pitch' : 'solid';
}

function lowerIndex(track: TrackSample[], t: number): number {
  let lo = 0;
  let hi = track.length - 1;
  if (hi < 0 || track[0][0] > t) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export const hasPosition = (s: TrackSample | undefined): s is PositionSample => Boolean(s && s[1] !== null);
/** A row that can support a measurement: it has a position that is not merely held. */
export const isSupported = (s: TrackSample | undefined): s is PositionSample => hasPosition(s) && s[6] !== 'held';
const MAX_POSITION_GAP = 0.5 + 1e-9;

/** Unbanded sheets are drawable but have no replay altitude assignment. */
export function floorIndexAt(map: Map3D, z: number | null | undefined): number | null {
  if (z == null) return null;
  const i = map.floors.findIndex(({ zBand }) => zBand != null && z >= zBand[0] && z < zBand[1]);
  return i < 0 ? null : i;
}

const wrap = (d: number) => 180 - (((180 - d) % 360 + 360) % 360);

/** Typical spacing between yaw samples; the gap threshold adapts to the source rate. */
export function yawSpacing(track: TrackSample[]): number {
  const ts = track.filter((s) => s[4] !== null).map((s) => s[0]);
  const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
  return d.length ? d[Math.floor(d.length / 2)] : 0.037;
}

export function gapThreshold(track: TrackSample[]): number {
  return Math.max(0.15, yawSpacing(track) * 1.6);
}

/**
 * Per-actor yaw validity. Yaw is known (live or held) only from a yaw observation onwards:
 * - between close observations of one run: interpolated;
 * - after an observation with no close bracket: the last known yaw is held;
 * - before the first observation: unknown.
 * The beam, the HUD readout, the scrubber hatches and the chart gaps all derive from these spans.
 */
export type YawState = 'live' | 'held' | 'unknown';
export interface YawSpan {
  a: number;
  b: number;
  state: Exclude<YawState, 'live'>;
}
interface KnownSpan {
  a: number;
  b: number;
  held: boolean;
}

const knownCache = new WeakMap<TrackSample[], Map<number, KnownSpan[]>>();

function knownYawSpans(track: TrackSample[], gap: number): KnownSpan[] {
  let byGap = knownCache.get(track);
  if (!byGap) knownCache.set(track, (byGap = new Map()));
  const cached = byGap.get(gap);
  if (cached) return cached;
  const out: KnownSpan[] = [];
  const push = (a: number, b: number, held: boolean) => {
    if (!(b > a)) return;
    const last = out[out.length - 1];
    if (last && last.held === held && a <= last.b + 1e-9) last.b = Math.max(last.b, b);
    else out.push({ a, b, held });
  };
  let prev: number | null = null;
  let prevPosition: number | null = null;
  let broken = false;
  for (const row of track) {
    const t = row[0];
    if (!isSupported(row) || (prevPosition !== null && t - prevPosition > MAX_POSITION_GAP)) broken = true;
    prevPosition = isSupported(row) ? t : null;
    if (!hasPosition(row) || row[4] === null) continue;
    if (prev !== null) push(prev, t, broken || t - prev > gap);
    broken = !isSupported(row);
    prev = t;
  }
  if (prev !== null) push(prev, Infinity, true);
  byGap.set(gap, out);
  return out;
}

export function yawStateAt(track: TrackSample[], t: number, gap: number): YawState {
  const spans = knownYawSpans(track, gap);
  let lo = 0;
  let hi = spans.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].a <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (found < 0) return 'unknown';
  const span = spans[found];
  if (t >= span.b) return 'unknown';
  return span.held ? 'held' : 'live';
}

/** Held and unknown yaw spans clipped to [t0, t1], in time order. */
export function yawSpans(track: TrackSample[], t0: number, t1: number, gap = gapThreshold(track)): YawSpan[] {
  const out: YawSpan[] = [];
  let cursor = t0;
  for (const k of knownYawSpans(track, gap)) {
    if (k.b <= t0) continue;
    if (k.a >= t1) break;
    if (k.a > cursor) out.push({ a: cursor, b: Math.min(k.a, t1), state: 'unknown' });
    if (k.held) out.push({ a: Math.max(k.a, t0), b: Math.min(k.b, t1), state: 'held' });
    cursor = Math.max(cursor, k.b);
  }
  if (cursor < t1) out.push({ a: cursor, b: t1, state: 'unknown' });
  return out.filter((s) => s.b > s.a);
}

/**
 * The pose to draw at `t`. Where the replay has no supporting rows it keeps the last known
 * position and heading, marked `stale`. Nothing is shown before a player's first row.
 */
export function samplePose(track: TrackSample[], t: number, gap = 0.15, deathT = Infinity): Pose | null {
  const pose = supportedPose(track, t, gap, deathT);
  if (pose && pose.yaw !== null && pose.lastPitch !== null) return pose;
  let position: PositionSample | null = null;
  let yaw: number | null = null;
  let lastPitch: number | null = null;
  for (let i = lowerIndex(track, Math.min(t, deathT)); i >= 0; i -= 1) {
    const row = track[i];
    if (!hasPosition(row)) continue;
    position ??= row;
    yaw ??= row[4];
    lastPitch ??= row[5] ?? null;
    if (yaw !== null && lastPitch !== null) break;
  }
  if (pose) {
    return { ...pose, lastPitch: pose.pitch ?? lastPitch, ...(pose.yaw === null && yaw !== null
      ? { yaw, yawGap: true, yawEvidence: 'held' as const, stale: true } : {}) };
  }
  return position && { x: position[1], y: position[2], z: position[3], yaw, pitch: null, pitchEvidence: null,
    positionEvidence: 'held', yawGap: true, yawEvidence: yaw === null ? null : 'held', lastPitch, stale: true };
}

/** A pose backed by rows at or around `t`, or null. Measurements use only these. */
export function measuredPose(track: TrackSample[], t: number, deathT: number | null, gap?: number): Pose | null {
  return deathT !== null && t >= deathT ? null : supportedPose(track, t, gap, deathT ?? Infinity);
}

function supportedPose(track: TrackSample[], t: number, gap = 0.15, deathT = Infinity): Pose | null {
  if (track.length === 0) return null;
  const i = lowerIndex(track, t);
  if (i < 0) return null;
  const a = track[i];
  const b = track[i + 1];
  // Match the aim engine position gate; thinned teammate/opponent tracks are still usable.
  if (!isSupported(a) || (t > a[0] && (!isSupported(b) || b[0] > deathT || b[0] - a[0] > MAX_POSITION_GAP))) return null;
  let x = a[1];
  let y = a[2];
  let z = a[3];
  const positionEvidence = a[6] === 'still' || (t !== a[0] && b?.[6] === 'still') ? 'still' : t !== a[0] ? 'interpolated' : a[6] === true ? 'observed' : a[6] === false ? 'resampled' : 'unknown';
  if (hasPosition(b) && b[0] > a[0]) {
    const f = (t - a[0]) / (b[0] - a[0]);
    x += (b[1] - a[1]) * f;
    y += (b[2] - a[2]) * f;
    z += (b[3] - a[3]) * f;
  }
  // Yaw is never projected backward from a later sample: before the first observation of a run
  // and past the hold tolerance it is unknown (see knownYawSpans).
  const state = yawStateAt(track, t, gap);
  let yaw: number | null = null;
  let yawEvidence: Pose['yawEvidence'] = null;
  let ya = i;
  while (hasPosition(track[ya]) && track[ya][4] === null && hasPosition(track[ya - 1]) &&
    track[ya][0] - track[ya - 1][0] <= MAX_POSITION_GAP) ya -= 1;
  const sa = track[ya];
  if (t === a[0] && a[4] !== null) {
    yaw = a[4];
    yawEvidence = 'sample';
  } else if (state !== 'unknown' && hasPosition(sa) && sa[4] !== null && t - sa[0] <= gap) {
    let yb = i + 1;
    while (hasPosition(track[yb]) && track[yb][4] === null) yb += 1;
    const sb = track[yb];
    if (state === 'live' && hasPosition(sb) && sb[4] !== null && sb[0] < deathT && sb[0] - sa[0] <= gap) {
      const f = (t - sa[0]) / (sb[0] - sa[0] || 1);
      yaw = wrap(sa[4] + wrap(sb[4] - sa[4]) * f);
      yawEvidence = 'interpolated';
    } else {
      yaw = sa[4];
      yawEvidence = 'held';
    }
  }
  let pitch: number | null = null;
  let pitchEvidence: Pose['pitchEvidence'] = null;
  let pa = i;
  while (hasPosition(track[pa]) && track[pa][5] == null && t - track[pa][0] <= 0.15) pa -= 1;
  const recent = track[pa];
  if (hasPosition(recent) && recent[5] != null && t - recent[0] <= 0.15) {
    if (t === recent[0]) {
      pitch = recent[5];
      pitchEvidence = 'sample';
    }
    else {
      let pb = i + 1;
      while (hasPosition(track[pb]) && track[pb][5] == null && track[pb][0] - recent[0] <= 0.15) pb += 1;
      const following = track[pb];
      if (hasPosition(following) && following[5] != null && following[0] < deathT && following[0] - recent[0] <= 0.15 && following[0] > recent[0]) {
        pitch = recent[5] + (following[5] - recent[5]) * (t - recent[0]) / (following[0] - recent[0]);
        pitchEvidence = 'interpolated';
      }
    }
  }
  return { x, y, z, yaw, pitch, pitchEvidence, positionEvidence, yawGap: yawEvidence === 'held', yawEvidence,
    lastPitch: pitch, stale: false };
}

/** Exact replay row matching a timestamp (including millisecond float roundoff). */
export function trackIndexAt(track: TrackSample[], t: number): number {
  const i = lowerIndex(track, t + 1e-9);
  return i >= 0 && Math.abs(track[i][0] - t) <= 1e-9 ? i : -1;
}

export function bearing(from: { x: number; y: number }, to: { x: number; y: number }): number {
  return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
}

/** Signed horizontal error, positive = recorded heading right of the target. */
export function yawError(me: Pose, target: Pose): number | null {
  if (me.yaw === null || me.stale || target.positionEvidence === 'held') return null;
  return wrap(bearing(me, target) - me.yaw);
}

/** Every span without live yaw (held or unknown), as [start, end] pairs. */
export function yawGaps(track: TrackSample[], t0: number, t1: number, gap = gapThreshold(track)): [number, number][] {
  return yawSpans(track, t0, t1, gap).map((s) => [s.a, s.b]);
}

/**
 * A stored elimination event can place a death only when its timing supports it:
 * a legacy snapshot without provenance fields kept the stored anchor, while a
 * bracketed/exact packet is a supported replay time. A feed clock, extrapolated
 * packet, or untimed report stays an elimination without a placed time; the
 * end of an actor's track is never used as an inferred death time.
 */
export function supportedEventTime(ev: EngagementDetail['events'][number]): boolean {
  if (ev.t === null || !Number.isFinite(ev.t)) return false;
  if (ev.anchorMethod === 'victim_last_sample') return true;
  if (ev.packetBracketed === false) return false;
  if (ev.timestampSource == null) return true;
  return ev.timestampSource === 'packet';
}

/** True when the feed or summary records this actor's elimination at any timing quality. */
export function eliminationRecorded(detail: EngagementDetail, actor: EngagementActor): boolean {
  const e = detail.engagement;
  if (actor.role === 'player' && (e.playerDied || e.playerDeathT !== undefined && e.playerDeathT !== null)) return true;
  if (actor.role === 'enemy' && (e.playerKilled || e.enemyDeathT !== undefined && e.enemyDeathT !== null)) return true;
  if (actor.deathT !== undefined && actor.deathT !== null) return true;
  return detail.events.some((ev) => (ev.type === 'kill' || ev.type === 'death') && ev.victim === actor.name);
}

export function storedDeathTime(detail: EngagementDetail, actor: EngagementActor): number | null | undefined {
  const e = detail.engagement;
  const authoritative = actor.role === 'player' ? e.playerDeathT : actor.role === 'enemy' ? e.enemyDeathT : undefined;
  return authoritative !== undefined ? authoritative : actor.deathT;
}

export function deathTime(detail: EngagementDetail, actor: EngagementActor): number | null {
  const stored = storedDeathTime(detail, actor);
  if (stored !== undefined) return stored;
  const ev = detail.events.find((event) =>
    (event.type === 'kill' || event.type === 'death') && event.victim === actor.name && supportedEventTime(event));
  return ev?.t ?? null;
}

/** Use this for POV/telemetry. A dead actor's final position is visualized separately. */
export function sampleLivePose(track: TrackSample[], t: number, deathT: number | null, gap?: number): Pose | null {
  return deathT !== null && t >= deathT ? null : samplePose(track, t, gap, deathT ?? Infinity);
}

/** Explain only a floor supported by the displayed live pose or elimination marker. */
export function encounterActorFloor(detail: EngagementDetail, actor: EngagementActor, map: Map3D | null, t: number) {
  const death = deathTime(detail, actor);
  const eliminated = death !== null && t >= death;
  const gap = gapThreshold(actor.track);
  const pose = eliminated ? deathPose(actor.track, death, gap) : sampleLivePose(actor.track, t, death, gap);
  return { pose, eliminated, floor: pose && map ? floorAt(map, actor.track, t, death, gap) : null };
}

export function deathPose(track: TrackSample[], t: number, gap?: number): Pose | null {
  const atDeath = supportedPose(track, t, gap);
  if (atDeath) return atDeath;
  const i = lowerIndex(track, t);
  const prev = track[i];
  // There is no pose to hold if a recorded break brackets the death.
  if (i !== track.length - 1 || !hasPosition(prev) || t - prev[0] > 0.15) return null;
  return samplePose(track, prev[0], gap);
}

export function positionGaps(track: TrackSample[], t0: number, t1: number): [number, number][] {
  const gaps: [number, number][] = [];
  let start: number | null = null;
  let last = t0;
  let seen = false;
  for (const row of track) {
    if (!hasPosition(row)) { start ??= last; continue; }
    if (start !== null) gaps.push([start, row[0]]);
    else if (seen && row[0] - last > MAX_POSITION_GAP) gaps.push([last, row[0]]);
    start = null;
    last = row[0];
    seen = true;
  }
  if (start !== null) gaps.push([start, t1]);
  return gaps;
}

/** Insert explicit chart breaks for track gaps and stop each live series at death. */
export function liveSeries(points: SeriesPoint[], gaps: [number, number][], end: number | null, preserveSamples = false): SeriesPoint[] {
  const live: SeriesPoint[] = points.filter(([t]) => end === null || t < end)
    .map(([t, v]) => [t, !preserveSamples && gaps.some(([a, b]) => t > a && t < b) ? null : v]);
  if (preserveSamples) {
    const breaks: SeriesPoint[] = [];
    for (let i = 1; i < live.length; i++) {
      const [a, v] = live[i - 1], [b, w] = live[i];
      if (v !== null && w !== null && b > a && gaps.some(([lo, hi]) => hi > a && lo < b)) breaks.push([(a + b) / 2, null]);
    }
    live.push(...breaks);
  }
  for (const [a, b] of preserveSamples ? [] : gaps) {
    const start = a + Math.min(0.001, (b - a) / 2);
    if (b > a && (end === null || start < end)) live.push([start, null]);
  }
  if (end !== null) live.push([end, null]);
  return live.sort((a, b) => a[0] - b[0]);
}

/** Metres a sample must clear a floor band edge by before the floor assignment changes. */
export const FLOOR_MARGIN = 0.15;

/** A floor index when z is clearly inside one band or clearly outside all; `undefined` near any band edge. */
function clearFloor(map: Map3D, z: number, margin: number): number | null | undefined {
  const nearEdge = map.floors.some(({ zBand }) => zBand != null && (Math.abs(z - zBand[0]) < margin || Math.abs(z - zBand[1]) < margin));
  return nearEdge ? undefined : floorIndexAt(map, z);
}

/**
 * The floor an actor stands on at `t`, with hysteresis that depends only on `t` (not on scrub
 * direction): near a band edge it keeps the floor of the last sample that was clearly inside a
 * band. After death it uses the death pose; without a pose (before the first sample or in a break)
 * it uses the nearest clear sample. Unbanded sheets are never assigned.
 */
export function floorAt(map: Map3D, track: TrackSample[], t: number, deathT: number | null, gap?: number, margin = FLOOR_MARGIN): number | null {
  const at = deathT !== null && t >= deathT ? deathT : t;
  const pose = deathT !== null && t >= deathT ? deathPose(track, deathT, gap) : samplePose(track, t, gap);
  const clear = pose ? clearFloor(map, pose.z, margin) : undefined;
  if (clear !== undefined) return clear;
  const start = lowerIndex(track, at);
  for (let i = start; i >= 0; i -= 1) {
    const row = track[i];
    if (!hasPosition(row)) continue;
    const c = clearFloor(map, row[3], margin);
    if (c != null) return c;
  }
  if (pose) return floorIndexAt(map, pose.z);
  // No pose (before the first sample or inside a break): the nearest following clear sample.
  for (let i = start + 1; i < track.length; i += 1) {
    const row = track[i];
    if (!hasPosition(row)) continue;
    const c = clearFloor(map, row[3], margin);
    if (c != null) return c;
  }
  return null;
}
