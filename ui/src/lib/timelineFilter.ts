import type { DecodeEvent, RoundPlayer } from '../types';
import { eventFamily, isInvolved, type EventLink } from './replay';

/**
 * Timeline filtering and navigation.
 *
 * Filters never renumber or reorder the decoded stream: every match carries its
 * original zero-based source index, so selection, links and encounter references
 * keep pointing at the same event. Positions are derived only for layout.
 *
 * Teammate labels use the decoded round roster, including team kills and
 * players with no personal eliminations. Missing assignments remain unknown.
 */

export type TimelineFilter = 'all' | 'personal' | 'teammate' | 'objective';

export type TeamRelation = 'ally' | 'enemy';

export interface TimelineFilterOption {
  id: TimelineFilter;
  label: string;
  hint: string;
}

export const TIMELINE_FILTER_OPTIONS: readonly TimelineFilterOption[] = [
  { id: 'all', label: 'All', hint: 'Every decoded event, in source order.' },
  { id: 'personal', label: 'Personal', hint: 'Events involving the selected player.' },
  {
    id: 'teammate',
    label: 'Teammates',
    hint: 'Eliminations involving a teammate from the decoded round roster.',
  },
  { id: 'objective', label: 'Objective', hint: 'Plant and defuse events.' },
];

export interface TimelineModel {
  /** Original source indices of the matching events, in source order. */
  matches: number[];
  counts: Record<TimelineFilter, number>;
  /** Original source index -> position in the filtered layout. */
  positionByIndex: Map<number, number>;
  /** A displayed match whose preceding displayed match is separated by a clock reset. */
  resetBefore: Set<number>;
  team: Map<string, TeamRelation>;
  allyCount: number;
  enemyCount: number;
}

function cleanName(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function rosterTeams(
  roster: RoundPlayer[] | string[] | undefined,
  player: string | null,
): Map<string, TeamRelation> {
  const team = new Map<string, TeamRelation>();
  const subject = cleanName(player);
  if (!subject) return team;
  const members = (roster ?? []).filter((member): member is RoundPlayer => typeof member !== 'string');
  const own = members.find(member => cleanName(member.name) === subject)?.teamIndex;
  if (own !== 0 && own !== 1) return team;
  for (const member of members) {
    if (member.teamIndex === 0 || member.teamIndex === 1) {
      team.set(cleanName(member.name), member.teamIndex === own ? 'ally' : 'enemy');
    }
  }
  return team;
}

function involvesTeammate(
  event: DecodeEvent,
  player: string | null,
  team: Map<string, TeamRelation>,
): boolean {
  if (eventFamily(event.kind) !== 'elimination') return false;
  const subject = cleanName(player);
  const ally = (name: string | null | undefined) => {
    const clean = cleanName(name);
    return Boolean(clean) && clean !== subject && team.get(clean) === 'ally';
  };
  return ally(event.actor) || ally(event.target);
}

export interface TimelineClassification {
  personal: boolean;
  teammate: boolean;
  objective: boolean;
}

export function classifyEvent(
  event: DecodeEvent,
  link: EventLink | undefined,
  player: string | null,
  team: Map<string, TeamRelation>,
): TimelineClassification {
  const family = eventFamily(event.kind);
  return {
    personal: Boolean(link?.personal) || isInvolved(event, player),
    teammate: involvesTeammate(event, player, team),
    objective: family === 'plant' || family === 'defuse',
  };
}

function selectedMatches(
  classification: TimelineClassification,
  filter: TimelineFilter,
): boolean {
  if (filter === 'all') return true;
  return classification[filter];
}

export function buildTimelineModel(
  events: DecodeEvent[],
  links: EventLink[],
  resets: Set<number>,
  player: string | null,
  filter: TimelineFilter,
  roster?: RoundPlayer[] | string[],
): TimelineModel {
  const team = rosterTeams(roster, player);
  const counts: Record<TimelineFilter, number> = {
    all: events.length,
    personal: 0,
    teammate: 0,
    objective: 0,
  };
  const matches: number[] = [];

  events.forEach((event, index) => {
    const classification = classifyEvent(event, links[index], player, team);
    if (classification.personal) counts.personal += 1;
    if (classification.teammate) counts.teammate += 1;
    if (classification.objective) counts.objective += 1;
    if (selectedMatches(classification, filter)) matches.push(index);
  });

  const positionByIndex = new Map<number, number>();
  matches.forEach((index, position) => positionByIndex.set(index, position));

  const resetBefore = new Set<number>();
  for (let position = 1; position < matches.length; position += 1) {
    const previous = matches[position - 1];
    const current = matches[position];
    for (let index = previous + 1; index <= current; index += 1) {
      if (resets.has(index)) {
        resetBefore.add(current);
        break;
      }
    }
  }

  let allyCount = 0;
  let enemyCount = 0;
  for (const relation of team.values()) {
    if (relation === 'ally') allyCount += 1;
    else enemyCount += 1;
  }

  return {
    matches,
    counts,
    positionByIndex,
    resetBefore,
    team,
    allyCount,
    enemyCount,
  };
}

/** Next/previous matching source index without wrapping. */
export function stepMatch(
  matches: number[],
  currentIndex: number | null,
  delta: -1 | 1,
): number | null {
  if (matches.length === 0) return null;
  if (currentIndex === null) return delta > 0 ? matches[0] : matches[matches.length - 1];
  if (delta > 0) {
    for (const index of matches) if (index > currentIndex) return index;
    return null;
  }
  for (let cursor = matches.length - 1; cursor >= 0; cursor -= 1) {
    if (matches[cursor] < currentIndex) return matches[cursor];
  }
  return null;
}

/** Closest matching source index in either direction, preferring the next one. */
export function nearestMatch(matches: number[], currentIndex: number | null): number | null {
  if (matches.length === 0) return null;
  if (currentIndex === null) return matches[0];
  let previous: number | null = null;
  for (const index of matches) {
    if (index === currentIndex) return currentIndex;
    if (index > currentIndex) {
      if (previous === null) return index;
      return currentIndex - previous < index - currentIndex ? previous : index;
    }
    previous = index;
  }
  return previous;
}

/**
 * The selection a filter change should keep. A null selection stays null so the
 * component never invents a selection before the app has chosen one; a visible
 * selection is kept, and a filtered-out selection reconnects to its nearest match.
 */
export function reconnectSelection(
  matches: number[],
  currentIndex: number | null,
): number | null {
  if (currentIndex === null) return null;
  if (matches.includes(currentIndex)) return currentIndex;
  return nearestMatch(matches, currentIndex);
}
