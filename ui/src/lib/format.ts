import type { DecodeEvent, RoundPlayer, RoundScore } from '../types';

export function formatSeconds(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return null;
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

export function clockLabel(
  clock: string | null | undefined,
  seconds: number | null | undefined,
): string {
  return clock || formatSeconds(seconds) || '—';
}

export function sideLabel(side: string | null | undefined): string {
  if (!side) return 'Unknown side';
  const value = side.toLowerCase();
  if (value.startsWith('atk') || value.startsWith('attack')) return 'Attack';
  if (value.startsWith('def') || value.startsWith('defense') || value.startsWith('defence')) {
    return 'Defense';
  }
  return side;
}

export type SideTone = 'attack' | 'defense' | 'unknown';

export function sideTone(side: string | null | undefined): SideTone {
  const label = sideLabel(side);
  if (label === 'Attack') return 'attack';
  if (label === 'Defense') return 'defense';
  return 'unknown';
}

export function resultLabel(won: boolean | null | undefined): string {
  if (won === true) return 'Round won';
  if (won === false) return 'Round lost';
  return 'Outcome unknown';
}

export type ResultTone = 'win' | 'loss' | 'unknown';

export function resultTone(won: boolean | null | undefined): ResultTone {
  if (won === true) return 'win';
  if (won === false) return 'loss';
  return 'unknown';
}

export function scoreLabel(score: RoundScore | [number, number] | null | undefined): string | null {
  if (!score) return null;
  if (Array.isArray(score)) {
    if (score.length < 2) return null;
    return `${score[0]}–${score[1]}`;
  }
  if (typeof score.own === 'number' && typeof score.enemy === 'number') {
    return `${score.own}–${score.enemy}`;
  }
  if (typeof score.own === 'number') return `${score.own}–?`;
  if (typeof score.enemy === 'number') return `?–${score.enemy}`;
  return null;
}

export function aliveLabel(alive: [number, number] | undefined): string {
  if (!alive) return 'Player count unknown';
  return `${alive[0]}v${alive[1]}`;
}

export function operatorLabel(operator: string | null | undefined): string {
  return operator || 'Unknown operator';
}

export function normalizePlayers(
  players: RoundPlayer[] | string[] | undefined,
): RoundPlayer[] {
  if (!players) return [];
  return players.map((player) =>
    typeof player === 'string' ? { name: player } : { ...player },
  );
}

const KIND_LABELS: Record<string, string> = {
  Kill: 'Elimination',
  Death: 'Death',
  DefuserPlantComplete: 'Plant complete',
  DefuserPlantStart: 'Plant started',
  DefuserDisableComplete: 'Defuse complete',
  DefuserDisableStart: 'Defuse started',
};

export function kindLabel(kind: string | null | undefined): string {
  const value = kind ?? '';
  if (KIND_LABELS[value]) return KIND_LABELS[value];
  const spaced = value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return spaced || 'Event';
}

export function eventHeadline(event: DecodeEvent): string {
  const label = kindLabel(event.kind).toLowerCase();
  const actor = event.actor || 'Unknown actor';
  const target = event.target || 'unknown target';

  if (label === 'elimination') return `${actor} eliminated ${target}`;
  if (label === 'death') return `${event.target || event.actor || 'A player'} died`;
  if (label.includes('plant')) return `${actor} planted the defuser`;
  if (label.includes('defuse') || label.includes('disable')) {
    return `${actor} disabled the defuser`;
  }
  if (event.actor && event.target) return `${label}: ${actor} → ${target}`;
  if (event.actor) return `${label}: ${actor}`;
  return kindLabel(event.kind);
}

export function fileNameLabel(file: string): string {
  return file.split(/[\\/]/).pop() || file;
}
