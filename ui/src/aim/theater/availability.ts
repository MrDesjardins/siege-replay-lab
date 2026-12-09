import { healthAt, type HealthReading } from '../../lib/health.ts';
import type { EngagementActor, PlayableEngagement, TrackSample } from '../types';
import { deathTime, eliminationRecorded, gapThreshold, hasPosition, sampleLivePose, type Pose } from './sample.ts';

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
  /** Live pose at the playhead; null across a gap or after elimination. */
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
  const supported = actor.track.filter(hasPosition);
  const first = supported[0]?.[0];
  const lastRow = supported.at(-1)?.[0];
  const outside = actor.nextObservedT ?? actor.nextSampleT;
  const nextSample = outside != null && outside > t + EPS && (deathT === null || outside < deathT) ? outside : null;
  const state: ActorAvailability['state'] = eliminated ? 'eliminated'
    : reported && deathT === null ? 'reported'
      : pose ? 'tracked'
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

/** One compact sentence for an actor that has no live pose at `t`. */
export function availabilityText(availability: ActorAvailability): string {
  if (availability.eliminated) {
    const at = availability.deathT === null ? '' : ` at ${availability.deathT.toFixed(3)} s`;
    return `${availability.name} was eliminated${at}.${availability.health ? '' : ` ${HEALTH_UNAVAILABLE}.`}`;
  }
  if (availability.state === 'reported') {
    return `${availability.name} has an elimination recorded, but no supported replay time places it; life state at this time is unknown.${availability.health ? '' : ` ${HEALTH_UNAVAILABLE}.`}`;
  }
  if (availability.state === 'tracked') return `${availability.name} has a supported position at this time.`;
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
  return `${availability.name}: no live pose here — ${pieces.join('; ')}.`;
}
