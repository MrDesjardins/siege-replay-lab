import { healthAt, type HealthReading } from '../../lib/health.ts';
import type { EngagementActor, PlayableEngagement, TrackSample } from '../types';
import { deathTime, eliminationRecorded, gapThreshold, hasPosition, isSupported, measuredPose, sampleLivePose, type Pose } from './sample.ts';

const EPS = 1e-9;

/**
 * Shared wording for the missing health field. Keep it distinct from "the
 * replay has no such bytes": the decoder has no validated HP value, and
 * absence in raw bytes is not established here.
 */
export const HEALTH_UNAVAILABLE = 'HP unavailable in decoded replay';

export interface ObservedSpan {
  first: number | null;
  last: number | null;
  count: number;
}

export function observedSpan(track: TrackSample[]): ObservedSpan {
  let first: number | null = null;
  let last: number | null = null;
  let count = 0;
  for (const row of track) {
    if (!hasPosition(row) || row[6] !== true) continue;
    first ??= row[0];
    last = row[0];
    count += 1;
  }
  return { first, last, count };
}

function lastObservedAt(track: TrackSample[], t: number): number | null {
  let found: number | null = null;
  for (const row of track) {
    if (row[0] > t + EPS) break;
    if (hasPosition(row) && row[6] === true) found = row[0];
  }
  return found;
}

function nextObservedAfter(track: TrackSample[], t: number): number | null {
  for (const row of track) {
    if (row[0] <= t + EPS) continue;
    if (hasPosition(row) && row[6] === true) return row[0];
  }
  return null;
}

export interface ActorAvailability {
  name: string;
  role: EngagementActor['role'];
  team: number;
  deathT: number | null;
  eliminated: boolean;
  health: HealthReading | null;
  /** Pose drawn at the playhead, last known across a gap; null before the first row or after elimination. */
  pose: Pose | null;
  state: 'tracked' | 'eliminated' | 'reported' | 'gap' | 'before-first' | 'after-last';
  /** The feed records an elimination but no supported replay time places it. */
  reported: boolean;
  lastObservedT: number | null;
  lastObservedAge: number | null;
  nextObservedT: number | null;
  nextObservedAge: number | null;
  /** First raw row after the window, from an additive API field on new imports. */
  nextSampleT: number | null;
  nextSampleAge: number | null;
  nextOutsideWindow: boolean;
  span: ObservedSpan;
}

export function actorAvailability(detail: PlayableEngagement, actor: EngagementActor, t: number): ActorAvailability {
  const deathT = deathTime(detail, actor);
  const reported = eliminationRecorded(detail, actor);
  const eliminated = deathT !== null && t >= deathT;
  const pose = eliminated ? null : sampleLivePose(actor.track, t, deathT, gapThreshold(actor.track));
  const last = lastObservedAt(actor.track, t);
  const later = nextObservedAfter(actor.track, t);
  const next = later !== null && (deathT === null || later < deathT) ? later : null;
  const span = observedSpan(actor.track);
  const supported = actor.track.filter(isSupported);
  const first = supported[0]?.[0];
  const lastRow = supported.at(-1)?.[0];
  const outside = actor.nextObservedT ?? actor.nextSampleT;
  const nextSample = outside != null && outside > t + EPS && (deathT === null || outside < deathT) ? outside : null;
  const state: ActorAvailability['state'] = eliminated ? 'eliminated'
    : reported && deathT === null ? 'reported'
      : pose && pose.positionEvidence !== 'held' ? 'tracked'
        : first === undefined || t < first ? 'before-first'
          : t > (lastRow ?? -Infinity) ? 'after-last' : 'gap';
  return {
    name: actor.name, role: actor.role, team: actor.team, deathT, eliminated, reported, pose, state,
    health: healthAt(actor.health, t, deathT),
    lastObservedT: last,
    lastObservedAge: last === null ? null : t - last,
    nextObservedT: next,
    nextObservedAge: next === null ? null : next - t,
    nextSampleT: nextSample,
    nextSampleAge: nextSample === null ? null : nextSample - t,
    nextOutsideWindow: next === null && nextSample !== null,
    span,
  };
}

export function fighterAvailability(detail: PlayableEngagement, t: number): ActorAvailability[] {
  return detail.actors
    .filter((actor) => actor.role === 'player' || actor.role === 'enemy')
    .map((actor) => actorAvailability(detail, actor, t));
}

export interface FollowViewWindow { t0: number; t1: number }

export interface FollowViewStatus {
  role: 'player' | 'enemy';
  name: string | null;
  /** What the follow camera can actually show at this instant. */
  mode: 'first-person' | 'above' | 'unavailable';
  reason: 'ok' | 'no-heading' | 'gap' | 'before-first' | 'after-last' | 'eliminated' | 'no-actor';
  /** Explicit on-stage explanation whenever this is not first person. */
  banner: string | null;
  /** The recorded gap around the playhead, when one applies. */
  gap: { from: number | null; to: number | null } | null;
  /** First time in the window with a live pose and a recorded yaw, if any. */
  firstUsableT: number | null;
}

function followedActor(detail: PlayableEngagement, role: 'player' | 'enemy') {
  return detail.actors.find((actor) => actor.role === role);
}

/** First replay time in the window where the followed fighter has a live pose with yaw. */
export function firstFollowUsable(detail: PlayableEngagement, role: 'player' | 'enemy', window: FollowViewWindow): number | null {
  const actor = followedActor(detail, role);
  if (!actor) return null;
  const death = deathTime(detail, actor);
  const gap = gapThreshold(actor.track);
  for (const row of actor.track) {
    if (!hasPosition(row) || row[0] < window.t0 - EPS || row[0] > window.t1 + EPS) continue;
    const pose = sampleLivePose(actor.track, row[0], death, gap);
    if (pose && pose.yaw !== null) return row[0];
  }
  return null;
}

/**
 * What the follow camera shows right now. The theater silently falls back to
 * an above shot when the followed fighter has no live pose or recorded
 * heading; this model names that fallback so the stage can say so and switch
 * back to first person as soon as samples resume.
 */
export function followViewStatus(
  detail: PlayableEngagement, role: 'player' | 'enemy', t: number, window?: FollowViewWindow,
): FollowViewStatus {
  const label = role === 'enemy' ? 'Enemy' : 'Player';
  const actor = followedActor(detail, role);
  if (!actor) return { role, name: null, mode: 'unavailable', reason: 'no-actor', banner: `${label} view unavailable: no opponent actor in this encounter.`, gap: null, firstUsableT: null };
  const availability = actorAvailability(detail, actor, t);
  const first = window ? firstFollowUsable(detail, role, window) : null;
  if (availability.eliminated) {
    const at = availability.deathT === null ? '' : ` at ${availability.deathT.toFixed(1)} s`;
    return { role, name: actor.name, mode: 'above', reason: 'eliminated', gap: null, firstUsableT: first,
      banner: `${label} view paused — ${actor.name} was eliminated${at}; showing from above.` };
  }
  if (availability.pose && availability.pose.yaw !== null) {
    const held = availability.pose.positionEvidence === 'held';
    const age = held && availability.lastObservedT !== null ? ` from ${availability.lastObservedT.toFixed(1)} s` : '';
    return { role, name: actor.name, mode: 'first-person', reason: 'ok', gap: null, firstUsableT: first,
      banner: held ? `${label} view held — last known position of ${actor.name}${age}.` : null };
  }
  if (availability.pose) {
    return { role, name: actor.name, mode: 'above', reason: 'no-heading', gap: null, firstUsableT: first,
      banner: `${label} view paused — no recorded heading for ${actor.name} at ${t.toFixed(1)} s; showing from above.` };
  }
  if (availability.state === 'before-first') {
    const from = availability.lastObservedT;
    const to = availability.nextObservedT ?? availability.nextSampleT;
    if (from !== null && to !== null) {
      return { role, name: actor.name, mode: 'above', reason: 'gap', gap: { from, to }, firstUsableT: first,
        banner: `${label} view paused — no recorded position for ${actor.name} (track gap ${from.toFixed(1)}–${to.toFixed(1)} s); showing from above.` };
    }
    return { role, name: actor.name, mode: 'above', reason: 'before-first', gap: { from: null, to }, firstUsableT: first,
      banner: `${label} view paused — no recorded position for ${actor.name} before ${to === null ? 'this time' : `${to.toFixed(1)} s`}; showing from above.` };
  }
  if (availability.state === 'after-last') {
    return { role, name: actor.name, mode: 'above', reason: 'after-last', gap: { from: availability.lastObservedT, to: null }, firstUsableT: first,
      banner: `${label} view paused — no recorded position for ${actor.name} after ${availability.lastObservedT === null ? 'the last sample' : `${availability.lastObservedT.toFixed(1)} s`}; showing from above.` };
  }
  const from = availability.lastObservedT;
  const to = availability.nextObservedT ?? availability.nextSampleT;
  const gap = from !== null && to !== null ? ` (track gap ${from.toFixed(1)}–${to.toFixed(1)} s)` : '';
  return { role, name: actor.name, mode: 'above', reason: 'gap', gap: { from, to }, firstUsableT: first,
    banner: `${label} view paused — no recorded position for ${actor.name}${gap}; showing from above.` };
}

/** Seconds of the window the followed fighter has a live pose and recorded heading. */
export function followCoverage(detail: PlayableEngagement, role: 'player' | 'enemy', window: FollowViewWindow) {
  const actor = followedActor(detail, role);
  const windowSeconds = Math.max(0, window.t1 - window.t0);
  if (!actor || windowSeconds <= 0) return { recordedSeconds: 0, windowSeconds };
  const death = deathTime(detail, actor);
  const gap = gapThreshold(actor.track);
  const step = Math.max(0.05, windowSeconds / 600);
  let count = 0, samples = 0;
  for (let t = window.t0; t <= window.t1 + EPS; t += step) {
    samples += 1;
    const pose = measuredPose(actor.track, t, death, gap);
    if (pose && pose.yaw !== null) count += 1;
  }
  return { recordedSeconds: Math.round((count / Math.max(1, samples)) * windowSeconds * 10) / 10, windowSeconds: Math.round(windowSeconds * 10) / 10 };
}

/** One compact sentence for an actor that has no live pose at `t`. */
export function availabilityDetail(availability: ActorAvailability): string {
  if (availability.eliminated) {
    const at = availability.deathT === null ? '' : ` at ${availability.deathT.toFixed(3)} s`;
    return `was eliminated${at}.`;
  }
  if (availability.state === 'reported') {
    return 'has an elimination recorded, but no supported replay time places it; life state at this time is unknown.';
  }
  if (availability.state === 'tracked') return 'has a supported position at this time.';
  const pieces: string[] = [];
  if (availability.lastObservedT !== null) {
    pieces.push(`last observed ${availability.lastObservedT.toFixed(3)} s (${availability.lastObservedAge!.toFixed(3)} s earlier)`);
  } else {
    pieces.push('no confirmed observed position before this time');
  }
  if (availability.nextObservedT !== null) {
    pieces.push(`next observed row ${availability.nextObservedT.toFixed(3)} s (${availability.nextObservedAge!.toFixed(3)} s later)`);
  } else if (availability.nextOutsideWindow) {
    pieces.push(`a later position row at ${availability.nextSampleT!.toFixed(3)} s is outside this playback window`);
  } else {
    pieces.push('no later observed position identified in this payload');
  }
  return `${availability.pose ? 'shown at the last known position' : 'no live pose here'} — ${pieces.join('; ')}.`;
}

/** Name plus the state sentence, without the HP note (HP renders as its own bar). */
export function availabilitySentence(availability: ActorAvailability): string {
  const detail = availabilityDetail(availability);
  return /^[a-z]/.test(detail) ? `${availability.name}: ${detail}` : `${availability.name} ${detail}`;
}

/** Name, state and the HP-unavailable note in one string (tooltips and prose). */
export function availabilityText(availability: ActorAvailability): string {
  return `${availabilitySentence(availability)}${availability.health ? '' : ` ${HEALTH_UNAVAILABLE}.`}`;
}
