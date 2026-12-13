import { fightRange } from '../aim/format.ts';
import type { AimMatch, EngagementSummary } from '../aim/types';
import type { LiveAimState, LiveReviewRound, RoundDeath } from '../types';
import { reviewHref } from './reviewLink.ts';

export interface AimStatusLine {
  text: string;
  tone: 'ready' | 'busy' | 'warn';
}

/** Small Live Review status for the latest round's Aim index. */
export function aimStatusText(aim: LiveAimState): AimStatusLine {
  switch (aim.state) {
    case 'indexed': return { text: '3D fights ready', tone: 'ready' };
    case 'importing':
    case 'queued': return { text: 'Preparing 3D fights…', tone: 'busy' };
    case 'failed': return { text: `3D fights unavailable: ${aim.reason ?? 'the Aim import failed'}`, tone: 'warn' };
    default: return { text: `3D fights unavailable: ${aim.reason ?? 'the Aim service is not available'}`, tone: 'warn' };
  }
}

/** Aim index facts for one death, only when exactly one row matches. */
export interface AimDeathFacts {
  distanceM: number | null;
  /** `nearby_shared`/`nearby_killer_pose` distances are estimates. */
  distanceSource: string | null;
  distanceKind: '3d' | 'planar' | null;
  facingKiller: boolean | null;
  facingKillerErrorDeg: number | null;
  timeToAlignMs: number | null;
  traded: boolean;
  /** `fallback` means no contact was detected and the window starts 2 s before the kill. */
  contactSource: 'detected' | 'fallback' | null;
  /** Server-computed: an actual playback window and usable position tracks. */
  playable: boolean;
}

/** Neutral Aim facts wording; never claims a shot, crosshair or reaction time. */
export function aimFactsText(facts: AimDeathFacts): string {
  const parts: string[] = [];
  if (facts.distanceM !== null) {
    parts.push(fightRange({ distanceM: facts.distanceM, distanceSource: facts.distanceSource,
      distanceKind: facts.distanceKind }));
  }
  if (facts.facingKiller === null) parts.push('heading relative to killer unknown');
  else {
    const error = facts.facingKillerErrorDeg;
    // The heading is sampled within 100 ms of the 0.5 s-before-death reference,
    // so the moment itself is approximate.
    parts.push(`${facts.facingKiller ? 'heading within 30° of killer' : 'heading over 30° from killer'} about ½ s before death${error === null ? '' : ` (${error >= 0 ? '+' : ''}${error.toFixed(1)}°)`}`);
  }
  if (facts.timeToAlignMs !== null) {
    const basis = facts.contactSource === 'fallback' ? 'from the 2 s fallback start'
      : facts.contactSource === 'detected' ? 'from detected contact' : 'from contact';
    parts.push(`${Math.round(facts.timeToAlignMs)} ms to align ${basis}`);
  }
  if (facts.traded) parts.push('Aim outcome: traded');
  return `Aim index: ${parts.join(' · ')}`;
}

export interface TeamDeaths {
  deaths: RoundDeath[];
  /** The recorder's team index, or null when no team could be established. */
  team: number | null;
}

function samePlayer(left: string | null | undefined, right: string | null | undefined): boolean {
  return Boolean(left && right && left.toLowerCase() === right.toLowerCase());
}

function clockSeconds(clock: string | null | undefined): number | null {
  const pair = /^(\d+):([0-5]\d)$/.exec(clock?.trim() ?? '');
  return pair ? Number(pair[1]) * 60 + Number(pair[2]) : null;
}

function teamOf(round: LiveReviewRound, name: string | null): number | null {
  if (!name) return null;
  const index = round.teams.findIndex((team) => team.players.includes(name));
  return index >= 0 ? index : null;
}

/** Recorder first, then the selected player. Never guess a team from a side. */
export function recorderTeam(round: LiveReviewRound, selectedPlayer: string | null): number | null {
  return teamOf(round, round.recordingPlayer) ?? teamOf(round, selectedPlayer);
}

/**
 * Deaths for the recorder's team. With no known team, every feed elimination
 * is returned and the caller must show the unknown-team note. A death whose
 * victim is not in the roster has no team and is not attributed to one.
 */
export function teamDeaths(round: LiveReviewRound, selectedPlayer: string | null): TeamDeaths {
  const team = recorderTeam(round, selectedPlayer);
  const deaths = round.deaths ?? [];
  return {
    team,
    deaths: team === null ? [...deaths] : deaths.filter((death) => death.victimTeam === team),
  };
}

/** Elapsed order; untimed deaths stay last and keep their feed order. */
export function sortDeaths(deaths: readonly RoundDeath[]): RoundDeath[] {
  const time = (death: RoundDeath) => typeof death.t === 'number' && Number.isFinite(death.t) ? death.t : null;
  return [...deaths].sort((left, right) => {
    const a = time(left);
    const b = time(right);
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a - b;
  });
}

function replyInFeedOrder(death: RoundDeath, all: readonly RoundDeath[]): RoundDeath | undefined {
  if (!death.killer || death.victimTeam === null) return undefined;
  // A reply is the next feed entry (by index) whose victim is the original
  // killer and whose killer is on the original victim's team. Search the full
  // feed, not the team-filtered panel rows.
  return [...all]
    .sort((left, right) => left.index - right.index)
    .find((other) => other.index > death.index
      && other.victim === death.killer
      && other.killer !== null
      && other.killerTeam === death.victimTeam);
}

/**
 * A short neutral description from decoded facts only. Feed-order replies are
 * labelled as feed order; no 3 s/5 s trade window is applied here.
 */
export function deathHow(death: RoundDeath, all: readonly RoundDeath[] = []): string {
  const own = death.victimTeam;
  const other = own === null ? null : 1 - own;
  const beforeOwn = own === null ? null : death.before[own];
  const beforeOther = other === null ? null : death.before[other];
  const afterOwn = own === null ? null : death.after[own];
  const afterOther = other === null ? null : death.after[other];
  if (death.insight === 'mutual_elimination') {
    return 'Mutual elimination at the same displayed second.';
  }
  if (death.insight === 'opening_duel') {
    return 'Opening kill of the round.';
  }
  const reply = replyInFeedOrder(death, all);
  if (reply) {
    return `Feed-order reply: ${reply.killer} eliminated ${reply.victim} next (feed order, not a timed trade).`;
  }
  if (beforeOwn !== null && beforeOther !== null && afterOwn !== null && afterOther !== null) {
    if (beforeOwn > beforeOther) {
      return `Died with the team up ${beforeOwn}v${beforeOther} → ${afterOwn}v${afterOther}.`;
    }
    return `Died at ${beforeOwn}v${beforeOther}.`;
  }
  return 'Team counts unknown.';
}

/** Aim 3D link for the victim's view of this death; hidden without a killer or for a team kill. */
export function deathAimHref(round: LiveReviewRound, death: RoundDeath): string | null {
  if (!death.killer) return null;
  if (death.killerTeam !== null && death.victimTeam !== null && death.killerTeam === death.victimTeam) return null;
  return reviewHref({
    matchId: round.matchId,
    round: round.number,
    player: death.victim,
    file: round.file,
    revision: round.fileRevision,
    mapView: 'aim',
    eventIndex: death.index,
    t: death.t ?? undefined,
  });
}

function isDeathRow(row: EngagementSummary): boolean {
  const died = row.playerDied === true
    || (row.playerDied == null && (row.outcome === 'lost' || row.outcome === 'traded'));
  return row.excluded !== true && row.confidence === 'kill_anchored' && died;
}

function finite(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Join one death to the Aim index when the match is already indexed. The feed
 * clock and participants must match exactly one kill-anchored, non-excluded
 * death row; zero or several matches stay unknown. Never triggers an import.
 */
export function aimDeathFacts(
  match: AimMatch, roundNumber: number, death: RoundDeath,
): AimDeathFacts | null {
  if (!death.killer) return null;
  const wanted = clockSeconds(death.clock);
  if (wanted === null) return null;
  const rounds = match.rounds.filter((round) => round.round === roundNumber);
  if (rounds.length !== 1) return null;
  const rows = rounds[0].engagements.filter((row) => row.round === roundNumber
    && (!row.player || samePlayer(row.player, death.victim))
    && samePlayer(row.enemy, death.killer)
    && clockSeconds(row.clock) === wanted
    && isDeathRow(row));
  if (rows.length !== 1) return null;
  const row = rows[0];
  const contactSource = row.contactSource === 'detected' || row.contactSource === 'fallback'
    ? row.contactSource : null;
  return {
    distanceM: finite(row.distanceM),
    distanceSource: row.distanceSource ?? null,
    distanceKind: row.distanceKind ?? null,
    facingKiller: row.facingKiller ?? null,
    facingKillerErrorDeg: finite(row.facingKillerErrorDeg),
    timeToAlignMs: finite(row.timeToAlignMs),
    traded: row.outcome === 'traded',
    contactSource,
    // Use the engine's gate (window + position tracks), not endT/contact alone.
    playable: row.playable === true,
  };
}
