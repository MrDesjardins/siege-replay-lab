import { healthAt, healthLife } from './health.ts';
import type {
  DecodeEvent,
  NativeEvent,
  NativeFloor,
  NativePayload,
  NativePlayer,
  NativeRound,
  NativeSample,
} from '../types';

/** One gap rule for sampling, trails and coaching. See docs/COACHING.md. */
export const MAX_GAP_SECONDS = 1.5;
export const PREP_SECONDS = 45;
export const ROUND_SECONDS = 225;
export const DEFUSE_SECONDS = 45;
/** A yaw observed at the resampled pose itself; anything older is a held heading. */
export const FRESH_HEADING_SECONDS = 0.05;

export interface NativePoint {
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number | null;
  floor: string | null;
  interpolated: boolean;
  /** Last observed pose held inside a real gap; never a straight-line bridge. */
  held?: boolean;
  /** How this point was obtained: exact sample, interpolation, or a held pose. */
  positionSource: 'observed' | 'interpolated' | 'held';
  /** How the heading was obtained; unavailable when no fresh yaw exists. */
  headingSource: 'observed' | 'held' | 'unavailable';
  /** Seconds between the point time and the yaw sample used for the heading. */
  headingAgeS: number | null;
}

export interface NativeProjection {
  px: (x: number) => number;
  py: (y: number) => number;
  scale: number;
  offsetX: number;
  offsetY: number;
  minX: number;
  minY: number;
  spanX: number;
  spanY: number;
}

export function floorForZ(z: number | null | undefined, floors: NativeFloor[]): string | null {
  if (typeof z !== 'number' || !Number.isFinite(z)) return null;
  for (const band of floors) {
    if (z >= band.zMin && z <= band.zMax) return band.name;
  }
  return null;
}

/**
 * Project a native heading through the same XY transform as positions.
 *
 * Native yaw is a world-space angle (0° along +x, counter-clockwise with +y
 * up). `projectBounds` draws world +y up the screen, matching the registered
 * Ubisoft blueprint sheets, so the screen vector is (cos h, -sin h).
 */
export function headingVector(heading: number): { dx: number; dy: number } {
  const radians = (heading * Math.PI) / 180;
  return { dx: Math.cos(radians), dy: -Math.sin(radians) };
}

export function roundDuration(round: NativeRound): number {  if (typeof round.durationSeconds === 'number' && round.durationSeconds > 0) {
    return round.durationSeconds;
  }
  let end = 225;
  for (const track of Object.values(round.tracks ?? {})) {
    const last = track[track.length - 1];
    if (last && Number.isFinite(last[0])) end = Math.max(end, last[0]);
  }
  return end;
}

export function fmtSeconds(value: number): string {
  const seconds = Math.max(0, Math.round(value));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Displayed HUD-style clock: preparation, action, then the defuse window.
 *
 * A plant resets the HUD to the 0:45 defuse countdown.  Every clock in the UI
 * (strip, cards, findings) passes the plant time so they cannot disagree.
 */
export function clockLabel(t: number, plantT: number | null = null): string {
  if (t < PREP_SECONDS) return `P 0:${String(Math.max(0, Math.round(PREP_SECONDS - t))).padStart(2, '0')}`;
  if (plantT !== null && Number.isFinite(plantT) && t >= plantT) {
    return fmtSeconds(Math.max(0, DEFUSE_SECONDS - (t - plantT)));
  }
  if (t <= ROUND_SECONDS) return fmtSeconds(ROUND_SECONDS - t);
  return '0:00';
}

export function phaseLabel(t: number, plantT: number | null): string {
  if (t < PREP_SECONDS) return 'prep';
  if (plantT !== null && Number.isFinite(plantT) && t >= plantT) return 'postplant';
  return 'action';
}

export interface PlantReading {
  t: number;
  /**
   * How the elapsed placement was derived. `clock_reset` is fitted from the
   * round clock reset; `feed_clock` is the fallback countdown value. Null when
   * this payload does not name a source.
   */
  source: 'clock_reset' | 'feed_clock' | null;
}

/**
 * The plant completion observed in the feed and how its elapsed placement was
 * derived. The completion itself is observed; its time on the replay clock is
 * never a decoded stamp.
 */
export function plantReading(round: NativeRound): PlantReading | null {
  for (const event of round.events ?? []) {
    if (event.type !== 'plant' || !Number.isFinite(event.t)) continue;
    const source = event.timestampSource === 'clock_reset' || event.timestampSource === 'feed_clock'
      ? event.timestampSource : null;
    return { t: event.t, source };
  }
  return null;
}

export function plantTime(round: NativeRound): number | null {
  return plantReading(round)?.t ?? null;
}

/** Never use the feed's actor pose as the location of the planted device. */
export function plantedDefuserLocation(round: NativeRound, floors: Parameters<typeof floorForZ>[1]) {
  const location = round.plantedDefuser;
  const plant = plantReading(round);
  if (location?.source !== 'plant_snapshot' || plant?.source !== 'clock_reset'
    || ![location.x, location.y, location.z, location.observedAt].every(finite)
    || location.observedAt < 0 || location.observedAt >= plant.t) return null;
  const floor = floorForZ(location.z, floors);
  if (!floor || floor === 'Outside bands') return null;
  return { x: location.x, y: location.y, floor, t: plant.t };
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

const CLEANED_TRACKS = new WeakMap<NativeSample[], NativeSample[]>();
const MEASURED_TRACKS = new WeakMap<NativeSample[], NativeSample[]>();

/** A track without last-known poses, for statements and cameras that need recorded evidence. */
export function measuredTrack(track: NativeSample[] | undefined): NativeSample[] {
  const samples = sampleTrack(track);
  let measured = MEASURED_TRACKS.get(samples);
  if (!measured) {
    measured = samples.some(sample => sample[5] === 'held') ? samples.filter(sample => sample[5] !== 'held') : samples;
    MEASURED_TRACKS.set(samples, measured);
  }
  return measured;
}

export function sampleTrack(track: NativeSample[] | undefined): NativeSample[] {
  if (!Array.isArray(track)) return [];
  const cached = CLEANED_TRACKS.get(track);
  if (cached) return cached;
  const out: NativeSample[] = [];
  let lastT = -Infinity;
  for (const sample of track) {
    if (!Array.isArray(sample) || sample.length < 4) continue;
    if (![sample[0], sample[1], sample[2], sample[3]].every(finite)) continue;
    if (sample[0] <= lastT) continue;
    out.push(sample);
    lastT = sample[0];
  }
  CLEANED_TRACKS.set(track, out);
  return out;
}

function headingNear(track: NativeSample[], index: number, t: number): {
  heading: number | null;
  age: number | null;
} {
  for (const offset of [0, -1, 1, -2, 2]) {
    const position = index + offset;
    if (position < 0 || position >= track.length) continue;
    const age = Math.abs(track[position][0] - t);
    if (age > MAX_GAP_SECONDS) continue;
    const heading = track[position][4];
    if (typeof heading === 'number' && Number.isFinite(heading)) {
      return { heading, age };
    }
  }
  return { heading: null, age: null };
}

export function eventPosition(
  position: [number, number, number] | null | undefined,
  floors: NativeFloor[],
) {
  if (!position?.every(Number.isFinite)) return null;
  const [x, y, z] = position;
  return { x, y, z, floor: floorForZ(z, floors) };
}

/**
 * The count of poses the map actually paints: alive, with a pose, on the
 * displayed floor. A missing pose is never a visible body.
 */
export function poseRendered(
  point: Pick<NativePoint, 'floor'> | null,
  alive: boolean,
  floor: string | null,
): boolean {
  return Boolean(alive && point && point.floor === floor);
}

function inside(track: NativeSample[], t: number): NativePoint | null {
  let lo = 0;
  let hi = track.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (track[mid][0] < t) lo = mid + 1;
    else hi = mid;
  }
  const right = track[lo];
  const left = track[Math.max(0, lo - 1)];
  const span = right[0] - left[0];
  if (span > MAX_GAP_SECONDS && t > left[0] + 1e-9 && t < right[0] - 1e-9) return null;
  const f = span <= 1e-9 ? 0 : (t - left[0]) / span;
  const x = left[1] + (right[1] - left[1]) * f;
  const y = left[2] + (right[2] - left[2]) * f;
  const z = left[3] + (right[3] - left[3]) * f;
  const exact = Math.abs(left[0] - t) <= 1e-9 || Math.abs(right[0] - t) <= 1e-9;
  const headingIndex = Math.abs(right[0] - t) <= 1e-9 ? lo : Math.max(0, lo - 1);
  const near = headingNear(track, headingIndex, t);
  if ((exact ? track[headingIndex] : left)[5] === 'held' || (!exact && right[5] === 'held')) {
    // The decoder kept the last known pose here; report the time it was recorded.
    let k = headingIndex;
    while (k > 0 && track[k][5] === 'held') k -= 1;
    return { t: track[k][0], x: left[1], y: left[2], z: left[3], heading: near.heading, floor: null,
      interpolated: false, held: true, positionSource: 'held',
      headingSource: near.heading === null ? 'unavailable' : 'held',
      headingAgeS: near.heading === null ? null : t - track[k][0] };
  }
  return {
    t,
    x,
    y,
    z,
    heading: near.heading,
    floor: null,
    interpolated: !exact && span > 1e-9,
    positionSource: exact ? 'observed' : 'interpolated',
    headingSource: near.heading === null
      ? 'unavailable'
      : (near.age ?? 0) <= FRESH_HEADING_SECONDS ? 'observed' : 'held',
    headingAgeS: near.age,
  };
}

/**
 * A pose held at ``at`` keeps the yaw of the pose it copied, so the reported
 * yaw age is measured from ``at``, not from the copied sample. A yaw older than
 * the gap rule is unavailable: an arrow never reaches back across a real gap.
 */
function holdAt(point: NativePoint, at: number): NativePoint {
  const age = point.headingAgeS === null ? null : Math.abs(at - point.t) + point.headingAgeS;
  const heading = point.heading !== null && age !== null && age <= MAX_GAP_SECONDS
    ? point.heading
    : null;
  return {
    ...point,
    heading,
    headingSource: heading === null
      ? 'unavailable'
      : age! <= FRESH_HEADING_SECONDS ? 'observed' : 'held',
    headingAgeS: heading === null ? null : age,
    held: true,
    positionSource: 'held',
  };
}

/** Interpolate inside the observed track only. Never bridges a gap. */
export function sampleAt(
  track: NativeSample[] | undefined,
  t: number,
  floors: NativeFloor[],
): NativePoint | null {
  const samples = sampleTrack(track);
  if (samples.length === 0) return null;
  if (t < samples[0][0] || t > samples[samples.length - 1][0]) return null;
  const point = inside(samples, t);
  if (!point) return null;
  return { ...point, floor: floorForZ(point.z, floors) };
}

/**
 * Turn a body smoothly between two recorded yaws of the 5 Hz track (the
 * shorter way round), like the Aim theater. Only inside one gap-free bracket
 * whose ends both carry a yaw; otherwise the caller keeps the sampled heading.
 */
export function displayHeading(track: NativeSample[], t: number): number | null {
  let lo = 0, hi = track.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (track[mid][0] <= t) lo = mid + 1; else hi = mid;
  }
  const left = track[lo - 1], right = track[lo];
  if (!left || !right) return null;
  const a = left[4], b = right[4];
  const span = right[0] - left[0];
  if (typeof a !== 'number' || typeof b !== 'number' || !(span > 0) || span > MAX_GAP_SECONDS) return null;
  const turn = ((b - a + 540) % 360) - 180;
  return a + turn * ((t - left[0]) / span);
}

/**
 * The one yaw rule for Team Recap bodies, first-person cameras and captions:
 * turn between bracketing samples, else the sampler's recorded yaw (fresh or
 * held within the gap rule). Null stays unknown.
 */
export function recapHeading(track: NativeSample[] | undefined, t: number): number | null {
  return displayHeading(sampleTrack(track), t) ?? sampleAt(track, t, [])?.heading ?? null;
}

/**
 * For an event-anchored body only. A victim's track usually stops shortly before
 * the feed time, so the last yaw it recorded is held for up to the gap rule.
 * For a victim (`upToEvent`), samples after the event are ignored: a yaw recorded
 * after the elimination is not evidence of the facing at it.
 */
export function eventHeading(track: NativeSample[] | undefined, t: number, upToEvent = false): number | null {
  const all = sampleTrack(track);
  const samples = upToEvent ? all.filter(sample => sample[0] <= t + 1e-9) : all;
  const end = samples.at(-1)?.[0];
  if (end === undefined || t <= end) return recapHeading(samples, t);
  for (let i = samples.length - 1; i >= 0 && t - samples[i][0] <= MAX_GAP_SECONDS; i--) {
    const yaw = samples[i][4];
    if (typeof yaw === 'number' && Number.isFinite(yaw)) return yaw;
  }
  return null;
}

/** A null event anchor is explicitly unavailable. Only legacy, absent fields
 * may fall back to an in-track sample. Never hold a position into a kill. */
export function eliminationPoint(round: NativeRound, event: NativeEvent, role: 'killer' | 'victim', floors: NativeFloor[]) {
  if (!isTrustedEliminationTime(event) || !Number.isFinite(event.t)) return null;
  const position = role === 'killer' ? event.killerPos : event.victimPos;
  const name = event[role];
  return position !== undefined ? eventPosition(position, floors)
    : name ? sampleAt(round.tracks[name], event.t, floors) : null;
}

export function nativeEventLocation(round: NativeRound, event: NativeEvent, floors: NativeFloor[]) {
  if (!Number.isFinite(event.t)) return null;
  const isDeath = event.type === 'kill' || event.type === 'death';
  if (isDeath) return eliminationPoint(round, event, 'victim', floors);
  // Plant timestamps can be usable even when the reported planter is wrong.
  if (event.type !== 'locate') return null;
  const target = Boolean(event.victim);
  const name = target ? event.victim : event.killer;
  return eventPosition(target ? event.victimPos : event.killerPos, floors)
    ?? (name ? sampleAt(round.tracks[name], event.t, floors) : null);
}

export function nativeEventLocationLabel(event: NativeEvent): string {
  if (event.type === 'plant') return 'plant location';
  if (event.type === 'locate') {
    const name = event.victim ?? event.killer;
    return name ? `${name}’s position` : 'event location';
  }
  return 'elimination location';
}

/** Join the decoded feed to native timing without picking between ambiguous events. */
export function nativeEventForFeed(round: NativeRound, decoded: DecodeEvent): NativeEvent | null {
  const kind = decoded.kind?.toLowerCase();
  const type = kind?.includes('locate') ? 'locate' : kind?.includes('plant') ? 'plant' : kind;
  if (type !== 'kill' && type !== 'death' && type !== 'plant' && type !== 'locate') return null;
  // The extractor normalizes a standalone death's username into the victim field.
  const actor = type === 'death' ? null : decoded.actor ?? null;
  const target = type === 'death' ? decoded.actor || decoded.target || null : decoded.target ?? null;
  const candidates = (round.events ?? []).filter((event) =>
    event.type === type && (event.killer ?? null) === actor && (event.victim ?? null) === target
    && (type === 'kill' || type === 'death' || event.label?.toLowerCase() === kind));
  const indexed = candidates.filter((event) => event.feedIndex != null && event.feedIndex === decoded.event_index);
  if (indexed.length) return indexed.length === 1 ? indexed[0] : null;
  // Remaining candidates have no feed index. A feed clock is the strongest
  // shared timestamp; the countdown seconds are a fallback for a plant packet,
  // whose native clock is derived from the phase clock and can differ by 1 s.
  const clock = decoded.clock?.trim() ?? '';
  const derivedT = typeof decoded.seconds === 'number' && Number.isFinite(decoded.seconds)
    ? ROUND_SECONDS - decoded.seconds
    : null;
  if (!clock && derivedT === null) return null;
  const timed = candidates.filter((event) => Number.isFinite(event.t));
  const sameClock = clock ? timed.filter((event) => (event.clock ?? '').trim() === clock) : [];
  const sameTime = derivedT === null
    ? []
    : timed.filter((event) => Math.abs(event.t - derivedT) <= 2.5);
  const both = sameClock.filter((event) => sameTime.includes(event));
  if (both.length === 1) return both[0];
  if (both.length > 1) return null;
  if (sameClock.length === 1) return sameClock[0];
  if (sameClock.length > 1) return null;
  if (sameTime.length === 1) return sameTime[0];
  return null;
}

/** Position at a death packet that may trail the last sample by ≤1.5 s. */
export function sampleAtClamped(
  track: NativeSample[] | undefined,
  t: number,
  floors: NativeFloor[],
  tolerance = 1.5,
): NativePoint | null {
  const samples = sampleTrack(track);
  if (samples.length === 0) return null;
  if (t >= samples[0][0] && t <= samples[samples.length - 1][0]) {
    const point = inside(samples, t);
    return point ? { ...point, floor: floorForZ(point.z, floors) } : null;
  }
  if (t < samples[0][0] && samples[0][0] - t <= tolerance) {
    const point = inside(samples, samples[0][0]);
    return point ? { ...holdAt(point, t), floor: floorForZ(point.z, floors) } : null;
  }
  if (t > samples[samples.length - 1][0] && t - samples[samples.length - 1][0] <= tolerance) {
    const point = inside(samples, samples[samples.length - 1][0]);
    return point ? { ...holdAt(point, t), floor: floorForZ(point.z, floors) } : null;
  }
  return null;
}

/**
 * Supported sample, else the last playback sample only when it is within
 * ``tolerance`` seconds.  Used at a death tick to keep the last known body
 * position visible; the point is flagged ``held`` so the UI can draw it as an
 * estimate and never as a straight-line bridge.
 */
export function sampleAtHeld(
  track: NativeSample[] | undefined,
  t: number,
  floors: NativeFloor[],
  tolerance = 3,
): NativePoint | null {
  const exact = sampleAt(track, t, floors);
  if (exact) return { ...exact, held: Boolean(exact.held) };
  const samples = sampleTrack(track);
  if (!samples.length || t < samples[0][0]) return null;
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid][0] < t) lo = mid + 1;
    else hi = mid;
  }
  const left = samples[lo - 1];
  if (!left || t - left[0] > tolerance) return null;
  const point = inside(samples, left[0]);
  return point
    ? { ...holdAt(point, t), floor: floorForZ(point.z, floors) }
    : null;
}

/** Whether a step from `from` to `to` crosses a change of body (`shellSwitches`). */
function crossesSwitch(switches: readonly number[] | undefined, from: number, to: number): boolean {
  return Boolean(switches?.some((at) => from < at - 1e-9 && to >= at - 1e-9));
}

export function speedAt(
  track: NativeSample[] | undefined, t: number, switches?: readonly number[],
): number | null {
  const samples = sampleTrack(track);
  if (samples.length < 2) return null;
  // Outside the observed range there is no interval to measure against, so the
  // speed is unknown; never report the endpoint interval as the current speed.
  if (t < samples[0][0] || t > samples[samples.length - 1][0]) return null;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid][0] < t) lo = mid + 1;
    else hi = mid;
  }
  const left = samples[Math.max(0, lo - 1)];
  const right = samples[lo];
  const dt = right[0] - left[0];
  if (dt <= 0 || dt > 1.2 || crossesSwitch(switches, left[0], right[0])) return null;
  return Math.hypot(right[1] - left[1], right[2] - left[2]) / dt;
}

export function trailPoints(
  track: NativeSample[] | undefined,
  t: number,
  floors: NativeFloor[],
  floor: string | null,
  seconds = 5,
  switches?: readonly number[],
): NativePoint[] {
  return trailSegments(track, t, floors, floor, seconds, switches).flat();
}

/** Trail split at real gaps, floor changes and shell switches, so nothing is drawn across them. */
export function trailSegments(
  track: NativeSample[] | undefined,
  t: number,
  floors: NativeFloor[],
  floor: string | null,
  seconds = 5,
  switches?: readonly number[],
): NativePoint[][] {
  const samples = sampleTrack(track);
  const segments: NativePoint[][] = [];
  let current: NativePoint[] = [];
  let lastT: number | null = null;
  for (const sample of samples) {
    if (sample[0] < t - seconds || sample[0] > t) continue;
    const sampleFloor = floorForZ(sample[3], floors);
    if (floor !== null && sampleFloor !== floor) {
      // A floor change always breaks the trail, even when the player returns
      // within MAX_GAP_SECONDS. A 1F -> 2F -> 1F trip is not a straight line.
      if (current.length > 1) segments.push(current);
      current = [];
      lastT = sample[0];
      continue;
    }
    if (lastT !== null && (sample[0] - lastT > MAX_GAP_SECONDS || crossesSwitch(switches, lastT, sample[0]))) {
      if (current.length > 1) segments.push(current);
      current = [];
    }
    current.push({
      t: sample[0], x: sample[1], y: sample[2], z: sample[3],
      heading: typeof sample[4] === 'number' ? sample[4] : null,
      floor: sampleFloor, interpolated: false,
      positionSource: 'observed',
      headingSource: typeof sample[4] === 'number' ? 'observed' : 'unavailable',
      headingAgeS: typeof sample[4] === 'number' ? 0 : null,
    });
    lastT = sample[0];
  }
  if (current.length > 1) segments.push(current);
  if (segments.length === 0) {
    const point = sampleAt(samples, t, floors);
    if (point && (floor === null || point.floor === floor)) segments.push([point]);
  }
  return segments;
}

export function projectBounds(
  bounds: { x: [number, number]; y: [number, number] },
  width: number,
  height: number,
  padding: number,
): NativeProjection {
  const minX = bounds.x[0];
  const maxX = bounds.x[1];
  const minY = bounds.y[0];
  const maxY = bounds.y[1];
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const scale = Math.min(
    (width - padding * 2) / spanX,
    (height - padding * 2) / spanY,
  );
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  return {
    px: (x: number) => offsetX + (x - minX) * scale,
    // World +y is up on screen, as on the registered blueprint sheets.
    py: (y: number) => offsetY + (maxY - y) * scale,
    scale,
    offsetX,
    offsetY,
    minX,
    minY,
    spanX,
    spanY,
  };
}

/** Stable world bounds for one floor: observed samples plus the footprint cells. */
/** The floor to open on when the followed player's floor is unknown: the round site, then any indoor floor. */
export function fallbackFloor(choices: readonly string[], site: string | null | undefined): string | null {
  const named = site?.trim().split(/\s+/)[0] ?? '';
  return choices.find(name => name === named) ?? choices.find(name => name !== 'Outside' && name !== 'Roof') ?? choices[0] ?? null;
}

export function floorBounds(
  payload: NativePayload,
  round: NativeRound | null,
  floor: string | null,
  bands = payload.bounds.floors ?? [],
): { x: [number, number]; y: [number, number] } {
  if (!floor) return payload.bounds;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const cell of bands === payload.bounds.floors ? payload.footprint ?? [] : []) {
    if (cell.floor === floor) {
      xs.push(cell.x);
      ys.push(cell.y);
    }
  }
  if (round) {
    for (const track of Object.values(round.tracks ?? {})) {
      for (const sample of track) {
        if (floorForZ(sample[3], bands) !== floor) continue;
        xs.push(sample[1]);
        ys.push(sample[2]);
      }
    }
  }
  if (xs.length === 0 || ys.length === 0) return payload.bounds;
  const margin = 4;
  return {
    x: [Math.min(...xs) - margin, Math.max(...xs) + margin],
    y: [Math.min(...ys) - margin, Math.max(...ys) + margin],
  };
}

export function footprintFloors(payload: NativePayload): string[] {
  const names = new Set<string>();
  for (const cell of payload.footprint ?? []) names.add(cell.floor);
  for (const band of payload.bounds?.floors ?? []) {
    if (band.name !== 'Outside') names.add(band.name);
  }
  return [...names];
}

export function availableFloors(payload: NativePayload): string[] {
  const fromBounds = (payload.bounds?.floors ?? []).map((band) => band.name);
  return [...new Set([...fromBounds, ...footprintFloors(payload)])];
}

export function sideOf(round: NativeRound, name: string, player?: NativePlayer): string | null {
  if (player?.side) return player.side;
  return round.players.find((entry) => entry.name === name)?.side ?? null;
}

export function teamOf(round: NativeRound, name: string): number | null {
  return round.players.find((entry) => entry.name === name)?.team ?? null;
}

export const TEAM_COLORS = ['#4cc9f0', '#f5a524'];

export function teamColor(team: number | null): string {
  if (team === 0) return TEAM_COLORS[0];
  if (team === 1) return TEAM_COLORS[1];
  return '#c4b5fd';
}

export function deathTimes(round: NativeRound): Map<string, number> {
  const map = new Map<string, number>();
  for (const event of round.events ?? []) {
    if ((event.type === 'kill' || event.type === 'death') && event.victim && Number.isFinite(event.t)) {
      map.set(event.victim, Math.min(event.t, map.get(event.victim) ?? Infinity));
    }
  }
  return map;
}

export function isAlive(name: string, t: number, deaths: Map<string, number>): boolean {
  const death = deaths.get(name);
  return death === undefined || t < death;
}

/**
 * A packet time places an elimination unless the packet is explicitly
 * extrapolated (`packetBracketed: false`). A missing bracket flag on an older
 * cache stays usable; feed-clock and untimed reports do not place a time.
 */
export function isTrustedEliminationTime(event: NativeEvent): boolean {
  return Number.isFinite(event.t) && event.timestampSource === 'packet' && event.packetBracketed !== false;
}

export type NativeLifeState = 'live' | 'downed' | 'eliminated' | 'reported';

export interface NativeLife {
  state: NativeLifeState;
  /** Earliest trusted elimination time, or null when none is supported. */
  deathT: number | null;
  /** The feed or decoded events record an elimination for this player. */
  reported: boolean;
  /** First HP-0 reading of the current downed run, when downed is inferred. */
  downedSince?: number | null;
  /** First above-0 reading after the last HP-0 run, when revived since. */
  revivedAt?: number | null;
}

/**
 * Roster life state keeps an untimed or extrapolated report visible without
 * promoting its timestamp to an exact death. `deathTimes` stays unchanged for
 * pose suppression, which may use the reported time; this state drives wording.
 */
export function nativeLifeState(round: NativeRound, name: string, t: number): NativeLife {
  const reports = (round.events ?? []).filter((event) =>
    (event.type === 'kill' || event.type === 'death') && event.victim === name);
  if (!reports.length) return { deathT: null, reported: false, ...downedLife(round, name, t) };
  const trusted = reports.filter(isTrustedEliminationTime).map((event) => event.t);
  const untrusted = reports.some((event) => !isTrustedEliminationTime(event));
  const deathT = trusted.length ? Math.min(...trusted) : null;
  if (deathT !== null && t >= deathT) return { state: 'eliminated', deathT, reported: true };
  if (untrusted) return { state: 'reported', deathT, reported: true };
  return { deathT, reported: true, ...downedLife(round, name, t) };
}

/** A 0 HP reading with no trusted elimination at that time is inferred DBNO, not a death. */
function downedLife(round: NativeRound, name: string, t: number): Pick<NativeLife, 'state' | 'downedSince' | 'revivedAt'> {
  const health = healthLife(round.health?.[name], t);
  if (health.downed) return { state: 'downed', downedSince: health.downedSince, revivedAt: null };
  return { state: 'live', downedSince: null, revivedAt: health.revivedAt };
}

export function nativeEventHealth(round: NativeRound | null | undefined, event: NativeEvent | null | undefined, name: string | null | undefined) {
  if (!round || !event || !name || event.t == null || event.timestampSource !== 'packet' || event.packetBracketed !== true) return null;
  const eliminated = nativeLifeState(round, name, event.t).state === 'eliminated';
  return healthAt(round.health?.[name], event.t, eliminated ? event.t : null);
}

export interface NearestTeammate {
  name: string;
  distance: number;
  floor: string | null;
  sameFloor: boolean;
}

export function nearestTeammate(
  round: NativeRound,
  payload: NativePayload,
  name: string,
  t: number,
  deaths: Map<string, number>,
): NearestTeammate | null {
  const floors = payload.bounds.floors ?? [];
  const subject = sampleAt(round.tracks[name], t, floors);
  if (!subject) return null;
  const team = teamOf(round, name);
  let best: NearestTeammate | null = null;
  for (const player of round.players) {
    if (player.name === name || player.team !== team) continue;
    if (!isAlive(player.name, t, deaths)) continue;
    const other = sampleAt(round.tracks[player.name], t, floors);
    if (!other) continue;
    const distance = Math.hypot(subject.x - other.x, subject.y - other.y);
    if (best === null || distance < best.distance) {
      best = {
        name: player.name,
        distance,
        floor: other.floor,
        sameFloor: other.floor === subject.floor,
      };
    }
  }
  return best;
}

export interface TimelineMarker {
  t: number;
  type: 'kill' | 'death' | 'plant' | 'locate';
  killer: string | null;
  victim: string | null;
  event: NativeEvent;
  floor: string | null;
  estimated: boolean;
}

/** Timed replay events with the names and floors used by the selectable timeline. */
export function timelineMarkers(round: NativeRound, floors: NativeFloor[] = []): TimelineMarker[] {
  return (round.events ?? [])
    .filter((event) => event.type === 'kill' || event.type === 'death' || event.type === 'plant' || event.type === 'locate')
    .map((event) => ({
      t: event.t,
      type: event.type as TimelineMarker['type'],
      killer: event.killer ?? null,
      victim: event.victim ?? null,
      event,
      estimated: (event.type === 'kill' || event.type === 'death') && !isTrustedEliminationTime(event),
      floor: floors.length ? nativeEventLocation(round, event, floors)?.floor ?? null : null,
    }))
    .filter((marker) => Number.isFinite(marker.t));
}

export function killMarkers(round: NativeRound): { t: number; type: 'kill' | 'plant' }[] {
  return timelineMarkers(round).flatMap(({ t, type }) => type === 'kill' || type === 'plant' ? [{ t, type }] : []);
}

export function roundPlayer(round: NativeRound, name: string | null): NativePlayer | null {
  if (!name) return null;
  return round.players.find((player) => player.name === name) ?? null;
}
