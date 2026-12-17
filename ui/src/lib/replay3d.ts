import type { AimMatch, EngagementActor, EngagementDetail, EngagementSummary, PlayableEngagement } from '../aim/types';
import type { DecodeEvent } from '../types';

export type Replay3DChoice = { engagement: EngagementSummary; reason: 'selected event' | 'death' | 'elimination' | 'close contact' };

export function samePlayer(left: string | null | undefined, right: string | null | undefined): boolean {
  return Boolean(left && right && left.toLowerCase() === right.toLowerCase());
}

function clockSeconds(clock: string | null | undefined): number | null {
  const pair = /^(\d+):([0-5]\d)$/.exec(clock?.trim() ?? '');
  return pair ? Number(pair[1]) * 60 + Number(pair[2]) : null;
}

function isDeath(engagement: EngagementSummary): boolean {
  return engagement.playerDied ?? (engagement.outcome === 'lost' || engagement.outcome === 'traded');
}

function isContact(engagement: EngagementSummary): boolean {
  return engagement.eventClass === 'contact' || engagement.confidence === 'proximity_only';
}

export function replay3DChoices(
  match: AimMatch, matchId: string, round: number, player: string, event: DecodeEvent | undefined,
): Replay3DChoice[] {
  if (match.match.matchId !== matchId) return [];
  const matchingRounds = match.rounds.filter((item) => item.round === round);
  const rows = (matchingRounds.length === 1 ? matchingRounds[0].engagements : [])
    .filter((entry) => entry.matchId === matchId && entry.round === round
      && Number.isSafeInteger(entry.id) && entry.id > 0
      && (!entry.player || samePlayer(entry.player, player)));

  // These feeds use distinct IDs and time bases. Link only an unambiguous
  // elimination with the same participants, direction and recorded clock.
  const selectedClock = clockSeconds(event?.clock);
  const eventKind = event?.kind.toLowerCase();
  const exact = event && selectedClock !== null && (eventKind === 'kill' || eventKind === 'death' || eventKind === 'elimination')
    ? rows.filter((entry) => !isContact(entry) && clockSeconds(entry.clock) === selectedClock
      && (eventKind === 'death' ? samePlayer(event.target || event.actor, player) && isDeath(entry) && !entry.enemy
      : ((samePlayer(event.target, player) && samePlayer(event.actor, entry.enemy) && isDeath(entry))
        || (samePlayer(event.actor, player) && samePlayer(event.target, entry.enemy)
          && (entry.playerKilled ?? (entry.outcome === 'won' || entry.outcome === 'traded'))))))
    : [];

  return [...rows].sort((a, b) => a.t - b.t || a.id - b.id)
    .map((engagement): Replay3DChoice => ({ engagement, reason:
      exact.length === 1 && exact[0] === engagement ? 'selected event' :
        isContact(engagement) ? 'close contact' : isDeath(engagement) ? 'death' : 'elimination',
    }))
    .sort((a, b) => rank[a.reason] - rank[b.reason]);
}

const rank: Record<Replay3DChoice['reason'], number> = { 'selected event': 0, death: 1, elimination: 2, 'close contact': 3 };

/** An explicit request never falls through to the automatic selection. */
export function resolveReplay3DChoice(choices: readonly Replay3DChoice[], selected: number | 'invalid' | null, hasEvent: boolean) {
  if (selected !== null) {
    const matching = choices.filter(entry => entry.engagement.id === selected);
    return matching.length === 1 ? matching[0] : undefined;
  }
  return hasEvent ? choices.find(entry => entry.reason === 'selected event') : choices[0];
}

export function movingActors(detail: EngagementDetail): string[] {
  const window = detail.window;
  if (!window || !Number.isFinite(window.t0) || !Number.isFinite(window.t1) || window.t0 >= window.t1) return [];
  return detail.actors.filter((actor) => {
    const death = (actor.role === 'player' ? detail.engagement?.playerDeathT : actor.role === 'enemy' ? detail.engagement?.enemyDeathT : undefined) ?? actor.deathT ?? Infinity;
    return actor.track.some((row, i) => {
      const next = actor.track[i + 1];
      return next && row[6] !== 'held' && row.slice(0, 4).every(Number.isFinite) && next.slice(0, 4).every(Number.isFinite)
        && next[0] - row[0] <= 0.5 + 1e-9 && Math.min(next[0], window.t1, death) > Math.max(row[0], window.t0);
    });
  }).map((actor) => actor.name);
}

export type TeammateEncounter = { detail: PlayableEngagement; match: AimMatch; player: string };

function isActor(name: string | null | undefined, profile: string | null | undefined, actor: EngagementActor): boolean {
  return profile && actor.profileId ? profile.toLowerCase() === actor.profileId.toLowerCase() : samePlayer(name, actor.name);
}

/** Scope the chooser even when timing is inconclusive. Never substitute another opponent. */
export function teammateRows(match: AimMatch, source: EngagementSummary, teammate: EngagementActor): EngagementSummary[] {
  if (match.match.matchId !== source.matchId || teammate.role !== 'teammate' || !source.enemy) return [];
  const rounds = match.rounds.filter((round) => round.round === source.round);
  if (rounds.length !== 1) return [];
  return rounds[0].engagements.filter((row) => row.matchId === source.matchId && row.round === source.round
    && Number.isSafeInteger(row.id) && row.id > 0 && row.id !== source.id && Number.isFinite(row.t)
    && isActor(row.player, row.playerProfileId, teammate) && samePlayer(row.enemy, source.enemy))
    .sort((a, b) => Math.abs(a.t - source.t) - Math.abs(b.t - source.t) || a.t - b.t || a.id - b.id);
}

/** Native elapsed times share a basis within a round; countdown strings do not establish a match. */
export function isSameEncounterMoment(source: PlayableEngagement, row: EngagementSummary): boolean {
  const { t0, t1, killT, contactT } = source.window;
  const sourceRow = source.engagement;
  if (!Number.isFinite(row.t) || row.t < t0 || row.t > t1) return false;
  // A shared enemy elimination has the same victim track anchor in both perspectives.
  const enemyDeath = sourceRow.enemyDeathT ?? source.actors.find((a) => a.role === 'enemy')?.deathT;
  if (enemyDeath != null && (row.playerKilled ?? row.outcome === 'won') && row.enemyDeathT != null
    && Math.abs(row.t - enemyDeath) <= 0.15 && Math.abs(row.enemyDeathT - enemyDeath) <= 0.15) return true;
  // Require a nearby actual anchor within the encounter, not just the padded playback window.
  const anchor = killT ?? sourceRow.t;
  const start = contactT != null && (isContact(sourceRow) || sourceRow.contactSource === 'detected') ? contactT : anchor;
  return Number.isFinite(start) && Number.isFinite(anchor) && Math.abs(row.t - anchor) <= 1
    && row.t >= Math.min(start, anchor) - 0.15 && row.t <= Math.max(start, anchor) + 0.25;
}

/** Detail can go stale while the index is being rebuilt: confirm both fighters and the indexed time. */
export function playableTeammate(detail: EngagementDetail, row: EngagementSummary, source: PlayableEngagement, teammate: EngagementActor): PlayableEngagement | null {
  const { engagement: current, window, actors } = detail;
  const player = actors.find((actor) => actor.role === 'player');
  const enemy = actors.find((actor) => actor.role === 'enemy');
  const sourceEnemy = source.actors.find((actor) => actor.role === 'enemy');
  if (current.id !== row.id || current.id === source.engagement.id || current.matchId !== source.engagement.matchId || current.round !== source.engagement.round
    || !Number.isFinite(current.t) || Math.abs(current.t - row.t) > 0.002 || !samePlayer(current.enemy, source.engagement.enemy)
    || !isActor(current.player ?? detail.player ?? player?.name, current.playerProfileId ?? detail.playerProfileId, teammate)
    || !player || !isActor(player.name, player.profileId, teammate)
    || !enemy || (sourceEnemy ? !isActor(enemy.name, enemy.profileId, sourceEnemy) : !samePlayer(enemy.name, current.enemy))
    || !window || !movingActors({ ...detail, actors: [player, enemy] }).length) return null;
  return { ...detail, window };
}
