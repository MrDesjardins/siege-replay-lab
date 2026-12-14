import type { RoundLabData } from '../types';

export interface SpawnGroup {
  /** The recorded spawn name, or null for attackers with none. Not a position. */
  label: string | null;
  players: string[];
}

export type SpawnGroups =
  /** The payload predates the `attackSpawn` field. */
  | { state: 'not_in_data' }
  /** No team is recorded as attacking. */
  | { state: 'side_unknown' }
  | { state: 'ready'; groups: SpawnGroup[] };

/** Attackers grouped by recorded spawn name, in roster order; the unknown group is last. */
export function attackSpawnGroups(data: Pick<RoundLabData, 'teams' | 'players'>): SpawnGroups {
  if (!data.players.some(player => player.attackSpawn !== undefined)) return { state: 'not_in_data' };
  const attackers = data.teams.filter(team => team.side === 'Attack');
  if (!attackers.length) return { state: 'side_unknown' };
  const labels = new Map(data.players.map(player => [player.name, player.attackSpawn?.trim() || null]));
  const groups = new Map<string | null, string[]>();
  for (const name of attackers.flatMap(team => team.players)) {
    const label = labels.get(name) ?? null;
    const players = groups.get(label);
    if (players) players.push(name);
    else groups.set(label, [name]);
  }
  return {
    state: 'ready',
    groups: [...groups].map(([label, players]) => ({ label, players }))
      .sort((a, b) => Number(a.label === null) - Number(b.label === null)),
  };
}
