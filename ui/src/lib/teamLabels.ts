import type { NativePayload } from '../types';

/** Team index of the recording player, or null when the payload does not say. */
export function recorderTeam(payload: NativePayload | null | undefined): number | null {
  if (!payload) return null;
  const flagged = payload.players?.find((player) => player.isRecorder)?.team;
  if (typeof flagged === 'number') return flagged;
  const name = payload.match?.recordingPlayer;
  if (name) {
    const known = payload.players?.find((player) => player.name === name)?.team;
    if (typeof known === 'number') return known;
  }
  return null;
}

/** Official team name from the native match metadata, if it has one. */
export function teamName(payload: NativePayload | null | undefined, team: number | null | undefined): string | null {
  if (team === null || team === undefined) return null;
  const name = payload?.match?.teamNames?.[team];
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

export function isYourTeam(payload: NativePayload | null | undefined, team: number | null | undefined): boolean {
  const yours = recorderTeam(payload);
  return yours !== null && team !== null && team !== undefined && team === yours;
}

export function teamRelation(payload: NativePayload | null | undefined, team: number | null | undefined): string {
  if (team === null || team === undefined) return 'Unknown team';
  const name = teamName(payload, team);
  const yours = recorderTeam(payload);
  if (yours === null) return name ?? `Team ${team}`;
  if (team === yours) return name ? `Your team (${name})` : 'Your team';
  if (team === 0 || team === 1) return name ? `Enemy (${name})` : 'Enemy';
  return name ?? 'Unknown team';
}

/** "Your team (YOUR TEAM) · attack" for headers and legends. */
export function teamLabel(
  payload: NativePayload | null | undefined,
  team: number | null | undefined,
  side?: string | null,
): string {
  const relation = teamRelation(payload, team);
  return side ? `${relation} · ${side.toLowerCase()}` : relation;
}

/** Rewrite generated findings titles that still say "Team 0 (Attack)". */
export function relativeFindingTitle(title: string, payload: NativePayload | null | undefined): string {
  const yours = recorderTeam(payload);
  return title.replace(/Team\s+([01])\s*\((Attack|Defense)\)/gi, (_match, index: string, side: string) => {
    const team = Number(index);
    const relation = yours === null ? `Team ${team}` : team === yours ? 'Your team' : 'Enemy';
    return `${relation} (${side.toLowerCase()})`;
  });
}
