import type { NativeEvent, NativeFloor, NativeGadgetCandidate, NativeRound, NativeSample } from '../types';
import { eliminationPoint, floorForZ, MAX_GAP_SECONDS, projectBounds, roundDuration, sampleTrack } from './nativeTracks.ts';
import { gadgetIcon } from './gadgetIcons.ts';

export const SETUP_RADIUS = 5;
export interface Setup {
  event: NativeEvent;
  point: { x: number; y: number; z: number };
  floor: string;
  candidate: NativeGadgetCandidate;
  distance: number;
  age: number;
}

/** A held or stale victim pose is not evidence for where the elimination was. */
function observedVictimPoint(
  round: NativeRound, event: NativeEvent,
  point: NonNullable<ReturnType<typeof eliminationPoint>>,
) {
  if ('positionSource' in point && point.positionSource === 'held') return false;
  if (event.victimPos === undefined) return true;
  if (!event.victim) return false;
  const track = sampleTrack(round.tracks?.[event.victim]);
  if (!track.length) return false;
  const at = event.victimPosT ?? event.t;
  let lastNonHeld: NativeSample | null = null;
  for (const row of track) {
    if (row[0] > at + 1e-9) break;
    if (row[5] !== 'held') lastNonHeld = row;
  }
  // The anchor needs a real record within the accepted gap. A later held row
  // (kept until the death) does not make an observed anchor stale.
  return Boolean(lastNonHeld && at - lastNonHeld[0] <= MAX_GAP_SECONDS + 1e-9);
}

/** The event and candidates must both belong to this exact decoded round.
 * A distance is horizontal proximity, never a blast radius or a cause. */
export function findSetups(round: NativeRound, event: NativeEvent | null, floors: NativeFloor[],
  revision: string | undefined, expectedRevision: string | undefined) {
  const unavailable = (reason: string) => ({ reason, choices: [] as Setup[], allChoices: [] as Setup[], count: 0 });
  if (!revision || revision !== expectedRevision || !event || !round.events.includes(event))
    return unavailable('No matching event in this replay revision.');
  const duration = roundDuration(round);
  const point = eliminationPoint(round, event, 'victim', floors);
  if (!['kill', 'death'].includes(event.type) || event.t < 0 || event.t > duration ||
    !point || ![point.x, point.y, point.z].every(Number.isFinite) ||
    (event.victimPosT !== undefined && (!Number.isFinite(event.victimPosT) || event.victimPosT < 0 ||
      event.victimPosT > event.t || event.t - event.victimPosT > MAX_GAP_SECONDS)) ||
    !observedVictimPoint(round, event, point))
    return unavailable('No timed position for this event.');
  const floor = point.floor;
  if (!floor || floor === 'Outside bands') return unavailable('No supported floor for this event.');
  const choices: Setup[] = [];
  for (const candidate of round.gadgetCandidates ?? []) {
    const headerRole = candidate?.basis === 'header role';
    const operatorKnown = Boolean(candidate?.operator) && (headerRole
      ? round.players.length > 0
      : round.players.some(p => p.operator === candidate.operator));
    if (!candidate || !gadgetIcon(candidate.label).placement ||
      ![candidate.x, candidate.y, candidate.z, candidate.time].every(Number.isFinite) ||
      candidate.time < 0 || candidate.time >= event.t || floorForZ(candidate.z, floors) !== floor ||
      !operatorKnown) continue;
    const distance = Math.hypot(point.x - candidate.x, point.y - candidate.y);
    if (distance <= SETUP_RADIUS) choices.push({ event, point, floor, candidate, distance, age: event.t - candidate.time });
  }
  choices.sort((a, b) => a.distance - b.distance || a.age - b.age);
  return { choices: choices.slice(0, 3), allChoices: choices, count: choices.length,
    reason: choices.length ? null : 'No earlier placements within ' + SETUP_RADIUS + ' m on this floor.' };
}

/** A world-space frame shared by both instants, independent of moving players. */
export function setupProjection({ point: p, candidate: c }: Setup, width: number, height: number) {
  return projectBounds({
    x: [Math.min(p.x, c.x) - 3, Math.max(p.x, c.x) + 3],
    y: [Math.min(p.y, c.y) - 3, Math.max(p.y, c.y) + 3],
  }, width, height, 18);
}

export interface SetupComparison {
  pair: Setup;
  start: number;
  end: number;
  time: number;
  floor: string | null;
  view: { k: number; dx: number; dy: number };
  fit: 'floor' | 'all';
  eventIndex?: number | null;
  active: boolean;
}

/** The same earlier placement, even after the map geometry recomputes its choices. */
export function sameSetup(a: Setup, b: Setup) {
  return a.floor === b.floor &&
    a.event.feedIndex === b.event.feedIndex && a.event.type === b.event.type &&
    a.event.t === b.event.t && a.event.victim === b.event.victim &&
    a.candidate.time === b.candidate.time && a.candidate.x === b.candidate.x &&
    a.candidate.y === b.candidate.y && a.candidate.z === b.candidate.z &&
    a.candidate.label === b.candidate.label && a.candidate.operator === b.candidate.operator;
}

/** The comparison is locked only while its mode is active inside its window. */
export function activeSetupPair(
  state: SetupComparison | null, choices: readonly Setup[] | undefined,
  time: number, floor: string | null,
): Setup | null {
  const match = state?.active && choices?.find(choice => sameSetup(choice, state.pair));
  if (!match || floor !== match.floor) return null;
  return time >= state.start - 1e-4 && time <= state.end + 1e-4 ? match : null;
}

/** A comparison started while one is open or left keeps the view it will return
 * to: the floor on screen by then is the earlier comparison's, not the viewer's.
 * Time and event stay with the new one, like the history entry it opened. */
export function inheritSetupReturnView(previous: SetupComparison | null, next: SetupComparison): SetupComparison {
  return previous ? { ...next, floor: previous.floor, view: previous.view, fit: previous.fit } : next;
}

/** A manual seek leaves comparison framing but keeps its return point. */
export function exitSetupComparison(state: SetupComparison | null): SetupComparison | null {
  return state && state.active ? { ...state, active: false } : state;
}

/** An event change or hidden Activity drops only the pair/framing, never the return point. */
export function reconcileSetupComparison(
  state: SetupComparison | null,
  choices: readonly Setup[] | undefined,
): SetupComparison | null {
  if (!state || !state.active) return state;
  const match = choices?.find(choice => sameSetup(choice, state.pair));
  if (!match) return exitSetupComparison(state);
  return match === state.pair ? state : { ...state, pair: match };
}

/** Ordinary scrubs keep playback; only an active comparison or approach interrupts it. */
export function manualSeekInterruptsPlayback(approachActive: boolean, comparisonActive: boolean) {
  return approachActive || comparisonActive;
}

export interface SetupCueCandidate {
  time: number;
  x: number;
  y: number;
  z: number;
  /** Present on new cues; older cues only stored time and position. */
  label?: string;
  operator?: string;
}

/** A saved cue names its placement exactly; a finding that only names the
 * death starts with the nearest earlier placement instead. Never both. */
export function pickSetupChoice(
  choices: readonly Setup[],
  wanted: SetupCueCandidate | null,
): Setup | null {
  if (!wanted) return choices[0] ?? null;
  const spatial = choices.filter(choice => choice.candidate.time === wanted.time &&
    choice.candidate.x === wanted.x && choice.candidate.y === wanted.y && choice.candidate.z === wanted.z);
  if (!spatial.length) return null;
  if (typeof wanted.label === 'string' && wanted.label.length > 0 &&
      typeof wanted.operator === 'string' && wanted.operator.length > 0) {
    return spatial.find(choice => choice.candidate.label === wanted.label &&
      choice.candidate.operator === wanted.operator) ?? null;
  }
  // An older cue named only time and position. Two co-located observations
  // with different labels or operators cannot be told apart, so refuse it.
  return spatial.length === 1 ? spatial[0] : null;
}

/** A setup-cue seed only applies to the visit, perspective and revision that opened it. */
export function setupCueRouteMatches(
  seed: { matchId: string; round: number; eventIndex: number | null; entry?: string; player?: string | null; revision?: string | null },
  link: { matchId: string; round: number | null; workspace: string | null; eventIndex: number | null;
    recap?: boolean; mapView?: string | null; player?: string | null; revision?: string | null } | null,
  entryId?: string | null,
) {
  if (!link || link.matchId !== seed.matchId || link.round !== seed.round) return false;
  if (seed.entry !== undefined && entryId !== seed.entry) return false;
  if (seed.player !== undefined && (link.player ?? null) !== seed.player) return false;
  if (seed.revision !== undefined && (link.revision ?? null) !== seed.revision) return false;
  if (link.recap || link.mapView === 'aim' || (link.workspace !== null && link.workspace !== 'replay')) return false;
  return seed.eventIndex === null || link.eventIndex === seed.eventIndex;
}

/** Whether a waiting cue seed should be dropped. The route decides until the
 * target round is loaded; before that, loaded state still describes the
 * previous view and must not cancel a cross-match or undecoded-round cue. */
export function setupCueSeedStale(
  seed: { matchId: string; round: number; eventIndex: number | null; entry: string; player: string | null; revision: string },
  link: Parameters<typeof setupCueRouteMatches>[1],
  entryId: string | null,
  loaded: { matchId: string | null; round: number | null; revision: string | null; player: string | null },
) {
  if (!setupCueRouteMatches(seed, link, entryId)) return true;
  if (loaded.matchId !== seed.matchId || loaded.round !== seed.round || !loaded.revision) return false;
  return loaded.revision !== seed.revision || loaded.player !== seed.player;
}

interface ReturnRound { number?: number | null; fileRevision?: string | null }

/** What to do with the view saved for the 3D cut. Browser Back changes the URL
 * before the workspace, and then re-decodes, so the snapshot is held through
 * both; it is restored only on the entry and perspective it came from. */
export function setupReturnStep(
  saved: { entry: string; recapEntry: string; player: string | null; matchId: string; round: ReturnRound },
  view: {
    workspace: 'recap' | 'replay' | 'other'; leftViaRecap: boolean; entryId: string | null;
    player: string | null; matchId: string | null; round: ReturnRound | null | undefined;
  },
): 'hold' | 'wait' | 'restore' | 'drop' {
  if (view.workspace === 'other') return 'drop';
  if (view.workspace === 'recap') {
    const expected = view.entryId === saved.recapEntry || view.entryId === saved.entry;
    return expected && view.player === saved.player ? 'hold' : 'drop';
  }
  if (!view.leftViaRecap) return 'drop';
  if (!view.round) return 'wait';
  return view.entryId === saved.entry && view.player === saved.player && view.matchId === saved.matchId &&
    view.round.number === saved.round.number && Boolean(view.round.fileRevision) &&
    view.round.fileRevision === saved.round.fileRevision ? 'restore' : 'drop';
}

/** A cue saved before labels and operators were stored belongs to this pair
 * only when its time and position name exactly one eligible choice. */
export function isLegacySetupCueFor(pair: Setup, choices: readonly Setup[]) {
  const { time, x, y, z } = pair.candidate;
  const match = pickSetupChoice(choices, { time, x, y, z });
  return Boolean(match && sameSetup(match, pair));
}

/** A finding can start Rewind only from a timed kill or death in the feed. */
export function setupTargetForEvent(event: NativeEvent | null | undefined) {
  if (!event || !['kill', 'death'].includes(event.type) || !Number.isInteger(event.feedIndex) ||
      (event.feedIndex as number) < 0 || !Number.isFinite(event.t) || event.t < 0) return null;
  return { eventIndex: event.feedIndex as number, eventT: event.t };
}

export function setupComparisonReturn(state: SetupComparison | null) {
  return state ? { time: state.time, floor: state.floor, view: state.view, fit: state.fit } : null;
}

export function onSheet(corners: readonly (readonly number[])[] | undefined | null, point: { x: number; y: number }) {
  if (corners?.length !== 4) return false;
  const cross = corners.map(([x,y], i) => {
    const [u,v] = corners[(i+1)%4];
    return (u-x)*(point.y-y) - (v-y)*(point.x-x);
  });
  return cross.some(n => n !== 0) && (cross.every(n => n >= 0) || cross.every(n => n <= 0));
}
