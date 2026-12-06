import type { NativePayload, NativeValidationCheck } from '../types';

export function mappedPawns(native: NativePayload): { count: number; total: number } {
  const rounds = native.validation.rounds ?? [];
  if (rounds.length === 0) return { count: 0, total: 0 };
  let best: { count: number; total: number } | null = null;
  for (const round of rounds) {
    const check = round.checks.find((item) => item.name === 'ten_pawns_mapped');
    if (!check || typeof check.value !== 'number' || !Number.isFinite(check.value)) continue;
    const total = typeof check.threshold === 'number' && check.threshold > 0
      ? check.threshold
      : 10;
    if (best === null || check.value < best.count) best = { count: check.value, total };
  }
  return best ?? { count: 0, total: 10 };
}

export function validationCheck(
  native: NativePayload,
  round: number | null,
  name: string,
): NativeValidationCheck | null {
  const entry = (native.validation.rounds ?? []).find((item) => item.round === round);
  return entry?.checks.find((item) => item.name === name) ?? null;
}

export function validationText(
  native: NativePayload,
  round: number | null,
  name: string,
): string {
  const item = validationCheck(native, round, name);
  if (!item || item.value === null || item.value === undefined) {
    // A check with no eligible sample is "not assessed", not a failure.
    if (name === 'heading_within_30deg' || name === 'victims_stop_within_2s' || name === 'kills_under_45m') {
      return 'not assessed';
    }
    return 'Unavailable';
  }
  if (name === 'ten_pawns_mapped') {
    const total = typeof item.threshold === 'number' && item.threshold > 0 ? item.threshold : 10;
    return `${Number(item.value).toFixed(0)}/${total}`;
  }
  return `${Math.round(Number(item.value) * 100)}%`;
}
