import { eventFamily } from './replay';

/**
 * Resolve a decoded feed event to the one native event it can honestly mean.
 *
 * A feed jump may only move the native playhead when the match is unambiguous.
 * Direction matters: a kill and the reverse kill in the same second are two
 * different events. Originals and resolves therefore require the same killer,
 * the same victim and the same timestamp. Anything less specific returns null,
 * and the caller leaves the playhead alone.
 */

export interface FeedEventRef {
  kind?: string | null;
  actor?: string | null;
  target?: string | null;
  clock?: string | null;
  seconds?: number | null;
}

export interface NativeEventRef {
  type?: string | null;
  t?: number | null;
  clock?: string | null;
  killer?: string | null;
  victim?: string | null;
}

/** ROUND_SECONDS in `nativeTracks.ts`; feed seconds count down from the action whistle. */
export const DEFAULT_ROUND_END_SECONDS = 225;
/** Feed clocks lag the shot packet; 2.5 s covers rounding plus kill-packet lag. */
export const TIMESTAMP_TOLERANCE_SECONDS = 2.5;

function clean(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

interface Direction {
  type: 'kill' | 'plant';
  killer: string;
  victim: string;
}

function directionOf(source: FeedEventRef): Direction | null {
  const family = eventFamily(source.kind);
  if (family === 'plant') {
    const planter = clean(source.actor);
    return planter ? { type: 'plant', killer: planter, victim: '' } : null;
  }
  if (family !== 'elimination') return null;
  const actor = clean(source.actor);
  const target = clean(source.target);
  if (!actor || !target) return null;
  // "Death" rows name the victim in `actor`; orient them before matching.
  if ((source.kind ?? '').toLowerCase().includes('death')) {
    return { type: 'kill', killer: target, victim: actor };
  }
  return { type: 'kill', killer: actor, victim: target };
}

function finiteT(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function matchNativeEvent<T extends NativeEventRef>(
  events: readonly T[],
  source: FeedEventRef,
  roundEndSeconds = DEFAULT_ROUND_END_SECONDS,
  tolerance = TIMESTAMP_TOLERANCE_SECONDS,
): T | null {
  const direction = directionOf(source);
  if (!direction) return null;
  const candidates = events.filter((event) => (
    event.type === direction.type
    && finiteT(event.t)
    && clean(event.killer) === direction.killer
    && clean(event.victim) === direction.victim
  ));
  if (candidates.length === 0) return null;

  const clock = clean(source.clock);
  const seconds = source.seconds;
  const derivedT = finiteT(seconds) && Number.isFinite(roundEndSeconds)
    ? roundEndSeconds - seconds
    : null;

  const sameClock = clock
    ? candidates.filter((event) => clean(event.clock) === clock)
    : [];
  const sameTime = derivedT === null
    ? []
    : candidates.filter((event) => Math.abs((event.t as number) - derivedT) <= tolerance);

  const both = sameClock.filter((event) => sameTime.includes(event));
  if (both.length === 1) return both[0];
  if (both.length > 1) return null;
  if (sameClock.length === 1) return sameClock[0];
  if (sameClock.length > 1) return null;
  if (sameTime.length === 1) return sameTime[0];
  return null;
}

/** Killer first, then victim; unique names only, for map highlighting. */
export function involvedPlayers(event: NativeEventRef | null): string[] {
  if (!event) return [];
  const names = [event.killer, event.victim]
    .map(clean)
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)];
}
