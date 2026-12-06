import type { AimMatch, EngagementDetail, EngagementSummary } from '../aim/types';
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
  const rows = (match.rounds.find((item) => item.round === round)?.engagements ?? [])
    .filter((entry) => entry.matchId === matchId && entry.round === round
      && Number.isSafeInteger(entry.id) && entry.id > 0
      && (!entry.player || samePlayer(entry.player, player)));

  // These feeds use distinct IDs and time bases. Link only an unambiguous
  // elimination with the same participants, direction and recorded clock.
  const selectedClock = clockSeconds(event?.clock);
  const eventKind = event?.kind.toLowerCase();
  const exact = event && selectedClock !== null && (eventKind === 'kill' || eventKind === 'elimination')
    ? rows.filter((entry) => !isContact(entry) && clockSeconds(entry.clock) === selectedClock
      && ((samePlayer(event.target, player) && samePlayer(event.actor, entry.enemy) && isDeath(entry))
        || (samePlayer(event.actor, player) && samePlayer(event.target, entry.enemy)
          && (entry.playerKilled ?? (entry.outcome === 'won' || entry.outcome === 'traded')))))
    : [];

  return [...rows].sort((a, b) => a.t - b.t || a.id - b.id)
    .map((engagement): Replay3DChoice => ({ engagement, reason:
      exact.length === 1 && exact[0] === engagement ? 'selected event' :
        isContact(engagement) ? 'close contact' : isDeath(engagement) ? 'death' : 'elimination',
    }))
    .sort((a, b) => rank[a.reason] - rank[b.reason]);
}

const rank: Record<Replay3DChoice['reason'], number> = { 'selected event': 0, death: 1, elimination: 2, 'close contact': 3 };

export function movingActors(detail: EngagementDetail): string[] {
  const window = detail.window;
  if (!window || !Number.isFinite(window.t0) || !Number.isFinite(window.t1) || window.t0 >= window.t1) return [];
  return detail.actors.filter((actor) => {
    const validTimes = new Set(actor.track.filter(([t, x, y, z]) => Number.isFinite(t)
      && t >= window.t0 && t <= window.t1 && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))
      .map(([t]) => t));
    return validTimes.size >= 2;
  }).map((actor) => actor.name);
}
