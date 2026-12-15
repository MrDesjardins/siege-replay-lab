import type { NativePayload } from '../types';
import { teamRelation } from './teamLabels.ts';

const LABELS: Record<string, string> = {
  killer: 'Killer',
  victim: 'Victim',
  avenger: 'Avenged by',
  killerTeam: 'Killer team',
  headshot: 'Headshot',
  traded: 'Traded',
  tradedAt: 'Traded at',
  tradeWindowS: 'Trade window',
  nearestSameFloorTeammate: 'Nearest living teammate on same floor',
  nearestSameFloorDistance: 'Same-floor distance',
  nearestSameFloorFloor: 'Same-floor teammate floor',
  nearestSameFloorPoseAgeS: 'Same-floor pose age',
  nearestTeammate: 'Nearest living teammate',
  nearestDistance: 'Distance',
  nearestFloor: 'Nearest teammate floor',
  nearestPoseSource: 'Nearest pose source',
  nearestPoseAgeS: 'Nearest pose age',
  spacingSampleT: 'Spacing sample (elapsed)',
  nearestPoseUnchangedS: 'Nearest pose unchanged',
  victimFloor: 'Victim floor',
  objectiveFloor: 'Setup centroid floor',
  playerFloor: 'Player floor',
  victimPoseSource: 'Victim pose source (used)',
  victimPoseAgeS: 'Victim pose age (used)',
  victimTrackPoseAgeS: 'Victim resampled pose age',
  victimPoseUnchangedS: 'Victim resampled pose unchanged',
  distance: 'Distance',
  count: 'Kills',
  victims: 'Victims',
  enemies: 'Enemies',
  endT: 'End time',
  endReason: 'End reason',
  killsDuring: 'Kills during the clutch',
  entryT: 'Entry time',
  entryClock: 'Entry clock',
  footprintSource: 'Footprint source',
  attackerSamples: 'Attacker samples',
  objective: 'Objective',
  reason: 'Reason',
  roamDistanceM: 'Roam distance',
  first: 'First advantage',
  peak: 'Peak advantage',
  final: 'Final advantage',
  team: 'Team',
  side: 'Side',
  uncovered: 'Uncovered roles',
  windowS: 'Window',
  peakAdvantage: 'Peak advantage',
  isolatedDistanceM: 'Isolation threshold',
  rushedBeforeElapsedS: 'Rushed entry threshold',
  slowAfterElapsedS: 'Slow entry threshold',
  attackerCoverageS: 'Attacker coverage through the checkpoint',
  checkpointT: 'Tempo checkpoint',
  coverageThroughCheckpoint: 'Coverage through checkpoint',
  multiKillWindowS: 'Multikill window',
};

const THRESHOLD_LABELS: Record<string, string> = {
  isolatedDistanceM: 'Isolation threshold',
  tradeWindowS: 'Trade window',
  roamDistanceM: 'Roam threshold',
  rushedBeforeElapsedS: 'Rushed entry threshold',
  slowAfterElapsedS: 'Slow entry threshold',
  peakAdvantage: 'Peak advantage',
  windowS: 'Window',
  multiKillWindowS: 'Multikill window',
};

const UNIT_KEYS: Record<string, string> = {
  distance: 'm',
  nearestDistance: 'm',
  nearestSameFloorDistance: 'm',
  victimPoseAgeS: 's',
  victimTrackPoseAgeS: 's',
  victimPoseUnchangedS: 's',
  nearestPoseAgeS: 's',
  spacingSampleT: 's',
  nearestPoseUnchangedS: 's',
  nearestSameFloorPoseAgeS: 's',
  isolatedDistanceM: 'm',
  roamDistanceM: 'm',
  tradeWindowS: 's',
  windowS: 's',
  multiKillWindowS: 's',
  rushedBeforeElapsedS: 's',
  slowAfterElapsedS: 's',
  attackerCoverageS: 's',
  checkpointT: 's',
  entryT: 's',
  endT: 's',
  tradedAt: 's',
};

const TEAM_KEYS = new Set(['team', 'killerTeam', 'victimTeam']);

function humanizeKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function evidenceLabel(key: string, threshold = false): string {
  if (threshold) {
    const known = THRESHOLD_LABELS[key];
    if (known) return known;
    return `${humanizeKey(key)} threshold`;
  }
  return LABELS[key] ?? humanizeKey(key);
}

function numberText(value: number, unit = ''): string {
  if (!Number.isFinite(value)) return 'Unavailable';
  const text = Number.isInteger(value)
    ? String(value)
    : String(Number(value.toFixed(2)));
  return unit ? `${text} ${unit}` : text;
}

function snapshotText(value: Record<string, unknown>): string {
  const score = typeof value.score === 'string' ? value.score : null;
  const clock = typeof value.clock === 'string' ? value.clock : null;
  const advantage = typeof value.advantage === 'number' ? value.advantage : null;
  const parts: string[] = [];
  if (score) parts.push(score);
  if (clock) parts.push(clock);
  if (parts.length === 0) parts.push(Object.entries(value).map(([key, item]) => `${humanizeKey(key)}: ${evidenceValue(key, item)}`).join(' · '));
  const text = parts.join(' at ');
  return advantage === null || advantage === 1 ? text : `${text} (${advantage} advantage)`;
}

export function evidenceValue(key: string, value: unknown, payload?: NativePayload | null): string {
  if (value === null || value === undefined) return 'Unavailable';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number' && TEAM_KEYS.has(key)) return teamRelation(payload, value);
  if (typeof value === 'number') return numberText(value, UNIT_KEYS[key] ?? '');
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.length ? value.map((item) => evidenceValue(key, item, payload)).join(', ') : 'None';
  }
  if (typeof value === 'object') {
    if (TEAM_KEYS.has(key) && typeof (value as { team?: unknown }).team === 'number') {
      return teamRelation(payload, (value as { team: number }).team);
    }
    return snapshotText(value as Record<string, unknown>);
  }
  return String(value);
}

export interface EvidenceRow {
  label: string;
  value: string;
}

export function evidenceRows(
  item: { evidence?: Record<string, unknown>; thresholds?: Record<string, unknown> },
  payload?: NativePayload | null,
): EvidenceRow[] {
  const rows: EvidenceRow[] = [];
  const seen = new Set<string>();
  const push = (label: string, value: string) => {
    const key = `${label.toLowerCase()}\u0000${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ label, value });
  };
  for (const [key, value] of Object.entries(item.evidence ?? {})) {
    const label = evidenceLabel(key);
    // Missing measurements are shown explicitly, never dropped or rendered as 0.
    push(label, value === null || value === undefined ? 'Unavailable' : evidenceValue(key, value, payload));
  }
  for (const [key, value] of Object.entries(item.thresholds ?? {})) {
    if (value === null || value === undefined) continue;
    const label = evidenceLabel(key, true);
    // A threshold with the same label as an evidence row (for example
    // "Trade window") is the same fact; do not print it twice.
    if (rows.some((row) => row.label === label)) continue;
    push(label, evidenceValue(key, value, payload));
  }
  return rows;
}
