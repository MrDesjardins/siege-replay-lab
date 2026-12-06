import type { EngagementActor, EngagementDetail, Map3D, PositionSample, SeriesPoint, TrackSample } from '../types';

export const EYE_HEIGHT = 1.6; // assumed standing: stance isn't decoded
export const HEAD_WIDTH = 0.25;

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** degrees, math convention (0 = +x, CCW) */
  yaw: number | null;
  /** Degrees above level; unavailable between widely spaced observations. */
  pitch: number | null;
  /** true when the pose is between samples rather than on one */
  interpolated: boolean;
  /** true when the yaw comes from a sample older than the gap threshold */
  yawGap: boolean;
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
 * - between two observations of one run: live when they are at most `gap` apart, otherwise held;
 * - after the last observation of a run: live for `gap / 2`, then held up to `gap` (the hold tolerance);
 * - before the first observation, after a break row and past the hold tolerance: unknown.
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
  const trail = (from: number, limit: number) => {
    push(from, Math.min(from + gap * 0.5, limit), false);
    push(Math.min(from + gap * 0.5, limit), Math.min(from + gap, limit), true);
  };
  let prev: number | null = null;
  for (const row of track) {
    if (!hasPosition(row)) {
      if (prev !== null) trail(prev, row[0]);
      prev = null;
      continue;
    }
    if (row[4] === null) continue;
    if (prev !== null) push(prev, row[0], row[0] - prev > gap);
    prev = row[0];
  }
  if (prev !== null) trail(prev, Infinity);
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
  if (t > span.b) return 'unknown';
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

export function samplePose(track: TrackSample[], t: number, gap = 0.15): Pose | null {
  if (track.length === 0) return null;
  const i = lowerIndex(track, t);
  if (i < 0) return null;
  const a = track[i];
  const b = track[i + 1];
  // Match the aim engine position gate; thinned teammate/opponent tracks are still usable.
  if (!hasPosition(a) || (t > a[0] && (!hasPosition(b) || b[0] - a[0] > 0.5 + 1e-9))) return null;
  let x = a[1];
  let y = a[2];
  let z = a[3];
  let interpolated = Math.abs(t - a[0]) > 0.019;
  if (hasPosition(b) && b[0] > a[0]) {
    const f = (t - a[0]) / (b[0] - a[0]);
    x += (b[1] - a[1]) * f;
    y += (b[2] - a[2]) * f;
    z += (b[3] - a[3]) * f;
    if (Math.abs(t - b[0]) <= 0.019) interpolated = false;
  }
  // Yaw is never projected backward from a later sample: before the first observation of a run
  // and past the hold tolerance it is unknown (see knownYawSpans).
  const state = yawStateAt(track, t, gap);
  let yaw: number | null = null;
  let ya = i;
  while (hasPosition(track[ya]) && track[ya][4] === null) ya -= 1;
  const sa = track[ya];
  if (state !== 'unknown' && hasPosition(sa)) {
    let yb = i + 1;
    while (hasPosition(track[yb]) && track[yb][4] === null) yb += 1;
    const sb = track[yb];
    if (state === 'live' && hasPosition(sb) && sb[0] - sa[0] <= gap) {
      const f = (t - sa[0]) / (sb[0] - sa[0] || 1);
      yaw = wrap((sa[4] as number) + wrap((sb[4] as number) - (sa[4] as number)) * f);
    } else {
      yaw = sa[4];
    }
  }
  let pitch: number | null = null;
  let pa = i;
  while (hasPosition(track[pa]) && track[pa][5] == null && t - track[pa][0] <= 0.15) pa -= 1;
  const recent = track[pa];
  if (hasPosition(recent) && recent[5] != null && t - recent[0] <= 0.15) {
    if (t === recent[0]) pitch = recent[5];
    else {
      let pb = i + 1;
      while (hasPosition(track[pb]) && track[pb][5] == null && track[pb][0] - recent[0] <= 0.15) pb += 1;
      const following = track[pb];
      if (hasPosition(following) && following[5] != null && following[0] - recent[0] <= 0.15 && following[0] > recent[0]) {
        pitch = recent[5] + (following[5] - recent[5]) * (t - recent[0]) / (following[0] - recent[0]);
      }
    }
  }
  return { x, y, z, yaw, pitch, interpolated, yawGap: yaw !== null && state === 'held' };
}

export function bearing(from: { x: number; y: number }, to: { x: number; y: number }): number {
  return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
}

/** Signed horizontal error, positive = crosshair right of the target. */
export function yawError(me: Pose, target: Pose): number | null {
  if (me.yaw === null) return null;
  return wrap(bearing(me, target) - me.yaw);
}

/** Every span without live yaw (held or unknown), as [start, end] pairs. */
export function yawGaps(track: TrackSample[], t0: number, t1: number, gap = gapThreshold(track)): [number, number][] {
  return yawSpans(track, t0, t1, gap).map((s) => [s.a, s.b]);
}

export function deathTime(detail: EngagementDetail, actor: EngagementActor): number | null {
  const e = detail.engagement;
  const authoritative = actor.role === 'player' ? e.playerDeathT : actor.role === 'enemy' ? e.enemyDeathT : undefined;
  if (authoritative !== undefined) return authoritative;
  if (actor.deathT !== undefined) return actor.deathT;
  const ev = detail.events.find((e) => e.type === 'kill' && e.victim === actor.name);
  const marked = actor.role === 'player' ? e.playerDied : actor.role === 'enemy' ? e.playerKilled : false;
  if (!ev && !marked) return null;
  const last = actor.track[actor.track.length - 1]?.[0];
  return last == null ? ev?.t ?? null : Math.min(ev?.t ?? last, last);
}

/** Use this for POV/telemetry. A dead actor's final position is visualized separately. */
export function sampleLivePose(track: TrackSample[], t: number, deathT: number | null, gap?: number): Pose | null {
  return deathT !== null && t >= deathT ? null : samplePose(track, t, gap);
}

export function deathPose(track: TrackSample[], t: number, gap?: number): Pose | null {
  const atDeath = samplePose(track, t, gap);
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
  for (const row of track) {
    if (!hasPosition(row)) { start ??= last; continue; }
    if (start !== null) gaps.push([start, row[0]]);
    start = null;
    last = row[0];
  }
  if (start !== null) gaps.push([start, t1]);
  return gaps;
}

/** Insert explicit chart breaks for track gaps and stop each live series at death. */
export function liveSeries(points: SeriesPoint[], gaps: [number, number][], end: number | null): SeriesPoint[] {
  const live: SeriesPoint[] = points.filter(([t]) => end === null || t < end)
    .map(([t, v]) => [t, gaps.some(([a, b]) => t > a && t < b) ? null : v]);
  for (const [a, b] of gaps) {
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
