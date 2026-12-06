import type { DecodeEvent, Insight, PersonalEvent } from '../types';

export type EventFamily = 'elimination' | 'plant' | 'defuse' | 'other';

export function eventFamily(kind: string | null | undefined): EventFamily {
  const value = (kind ?? '').toLowerCase();
  if (value.includes('kill') || value === 'death' || value.includes('elimination')) {
    return 'elimination';
  }
  if (value.includes('plant')) return 'plant';
  if (value.includes('defuse') || value.includes('disable')) return 'defuse';
  return 'other';
}

export type EventTone = 'kill' | 'death' | 'neutral' | 'plant' | 'defuse' | 'other';

export function eventTone(event: DecodeEvent, player: string | null): EventTone {
  const family = eventFamily(event.kind);
  if (family === 'elimination') {
    if (!player) return 'neutral';
    // "Death" events carry the dead player in `username`; "Kill" events carry
    // the killer there. Tone them from the player's perspective.
    if ((event.kind ?? '').toLowerCase() === 'death') {
      if (event.actor === player) return 'death';
      if (event.target === player) return 'kill';
      return 'neutral';
    }
    if (event.actor === player) return 'kill';
    if (event.target === player) return 'death';
    return 'neutral';
  }
  return family === 'other' ? 'other' : family;
}

export function isInvolved(event: DecodeEvent, player: string | null): boolean {
  if (!player) return false;
  return event.actor === player || event.target === player;
}

export interface EventLink {
  personal?: PersonalEvent;
  insight?: Insight;
}

export interface PersonalLink {
  personal: PersonalEvent;
  insight?: Insight;
  /** Index into the decoded event array, when a confident link exists. */
  eventIndex: number | null;
}

const EMPTY_LINK: EventLink = {};

function sameClock(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = a || null;
  const right = b || null;
  return left !== null && left === right;
}

function signatureMatches(event: DecodeEvent, personal: PersonalEvent): boolean {
  if (!sameClock(event.clock, personal.clock)) return false;
  const eventActor = event.actor || null;
  const eventTarget = event.target || null;
  const direct = eventActor === (personal.killer || null) && eventTarget === (personal.victim || null);
  const reversed =
    eventActor === (personal.victim || null) && eventTarget === (personal.killer || null);
  return direct || reversed;
}

/**
 * Link the decoded stream to the player's review events.
 *
 * Prefer the published `event_index`. Otherwise match on clock and actor/victim
 * names in source order. A failed link is reported, never guessed spatially.
 */
export function linkEvents(
  events: DecodeEvent[],
  personalEvents: PersonalEvent[],
  insights: Insight[],
): { links: EventLink[]; personalLinks: PersonalLink[] } {
  const links: EventLink[] = events.map(() => EMPTY_LINK);
  const insightByIndex = new Map<number, Insight>();
  for (const insight of insights) insightByIndex.set(insight.event_index, insight);

  const positionByEventIndex = new Map<number, number>();
  events.forEach((event, position) => {
    if (typeof event.event_index === 'number') {
      positionByEventIndex.set(event.event_index, position);
    }
  });

  const usedPositions = new Set<number>();
  let cursor = 0;
  const personalLinks: PersonalLink[] = [];

  for (const personal of personalEvents) {
    const insight = insightByIndex.get(personal.event_index);
    let position = positionByEventIndex.get(personal.event_index);

    if (position === undefined) {
      for (let i = cursor; i < events.length; i += 1) {
        if (!usedPositions.has(i) && signatureMatches(events[i], personal)) {
          position = i;
          break;
        }
      }
    }

    if (position !== undefined && !usedPositions.has(position)) {
      usedPositions.add(position);
      links[position] = { personal, insight };
      cursor = position + 1;
      personalLinks.push({ personal, insight, eventIndex: position });
    } else {
      personalLinks.push({ personal, insight, eventIndex: null });
    }
  }

  return { links, personalLinks };
}

/**
 * Indices where the displayed countdown jumped backwards in event order, e.g.
 * a plant resetting the clock. The timeline is ordinal and these are labels,
 * so resets are annotated rather than treated as elapsed time.
 */
export function findClockResets(events: DecodeEvent[]): Set<number> {
  const resets = new Set<number>();
  let previous: number | null = null;
  events.forEach((event, index) => {
    const seconds = typeof event.seconds === 'number' ? event.seconds : null;
    if (seconds === null) return;
    if (previous !== null && seconds > previous + 1) {
      resets.add(index);
    }
    previous = seconds;
  });
  return resets;
}
