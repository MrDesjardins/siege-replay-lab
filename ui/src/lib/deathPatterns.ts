import type { DeathPattern, DeathPatternRow, DeathPatternsIdentity, NativePayload } from '../types';
import { fmtSeconds } from './nativeTracks.ts';
import { reviewHref } from '../live/reviewLink.ts';
import { knownMapName } from './mapLabels.ts';
import { SETUP_RADIUS } from './setupReview.ts';
import { candidateLabel } from './replayActivity.ts';

/** Wording for cross-match death patterns. Observation only: a death "near an
 * earlier placement" or "near a printed room name", never caused by either. */
export const sideLabel = (side: string | null | undefined) =>
  side === 'Defense' ? 'defence' : side === 'Attack' ? 'attack' : 'side unknown';

const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;

export const patternMap = (pattern: Pick<DeathPattern, 'map' | 'mapName'>) =>
  pattern.mapName || knownMapName(pattern.map) || pattern.map;

export function patternTitle(pattern: DeathPattern): string {
  const place = `${patternMap(pattern)} · ${pattern.floor} · ${sideLabel(pattern.side)}`;
  return pattern.kind === 'room' ? `${place} · near ${pattern.area}` : place;
}

export function patternSummary(pattern: DeathPattern): string {
  const where = `${plural(pattern.deaths, 'death')} in ${plural(pattern.matches, 'match', 'matches')}`;
  if (pattern.kind === 'setup') return `${where}, each within ${SETUP_RADIUS} m of an earlier placement`;
  if (pattern.kind === 'room') return `${where}, near the printed name “${pattern.area}”`;
  return pattern.nearSetup ? `${where}; ${pattern.nearSetup} near an earlier placement` : where;
}

/** What is still to analyse, or null when nothing is. `matches` are identified
 * real matches; unidentified recordings cannot be assigned to one. */
export function pendingNotice(matches: number, unidentified: number): { text: string; button: string } | null {
  if (matches + unidentified <= 0) return null;
  const parts = [matches > 0 ? plural(matches, 'match', 'matches') : '',
    unidentified > 0 ? plural(unidentified, 'unidentified recording') : ''].filter(Boolean);
  const one = matches + unidentified === 1;
  return { text: `${parts.join(' and ')} ${one ? 'is' : 'are'} not fully analysed yet.`,
    button: `Analyse ${one ? 'it' : 'them'}` };
}

/** The placements listed beside one death, nearest first. */
export function setupText(row: DeathPatternRow): string {
  if (!row.setups.length) return `No earlier placement within ${SETUP_RADIUS} m`;
  const first = row.setups[0];
  const more = row.setupCount - 1;
  return `Near an earlier ${candidateLabel(first)} · ${first.distance.toFixed(1)} m, placed ${Math.round(first.age)} s before`
    + (more > 0 ? ` (+${more} more)` : '');
}

export function rowHeading(row: DeathPatternRow): string {
  const when = row.playedAt ? new Date(row.playedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Unknown date';
  return `${when} · R${row.round} · ${row.clock ?? fmtSeconds(row.t)}${row.operator ? ` · ${row.operator}` : ''}`;
}

/** The header profile id behind a display name in one decoded round, so two
 * accounts sharing that name can be told apart. Null unless exactly one has it. */
export function verifiedProfileId(payload: Pick<NativePayload, 'rounds'>, round: number, player: string): string | null {
  const named = payload.rounds.find(entry => entry.number === round)?.players.filter(entry => entry.name === player) ?? [];
  return named.length === 1 ? named[0].profileId || null : null;
}

/** Clear fail-closed wording when a display name matches more than one account. */
export function identityNotice(identity: DeathPatternsIdentity | null | undefined): string | null {
  if (identity?.status !== 'ambiguous') return null;
  return identity.message
    || 'This display name matches more than one account in the analysed matches. Open a decoded match for this player so the verified profile can narrow the query.';
}

/** The exact round and event for a death, as the replay link the Rewind panel opens from. */
export function deathHref(row: DeathPatternRow, player: string | null): string {
  return reviewHref({ matchId: row.matchId, round: row.round, player: row.player || player, file: row.file,
    revision: row.revision, workspace: 'replay', coach: 'patterns', eventIndex: row.feedIndex,
    noEvent: row.feedIndex === null, t: row.t });
}
