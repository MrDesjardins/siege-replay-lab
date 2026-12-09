/** Deterministic choice of the result a match-view 3D action should open. */

export interface SelectableResult {
  id: number;
  round: number;
  outcome: string;
  enemy: string | null;
}

/**
 * Keep a valid focus; otherwise take the first visible result in the order the
 * page lists them. Callers pass the already-filtered list, so the choice stays
 * stable across re-renders and never points at a hidden row.
 */
export function chooseVisibleResult<T extends SelectableResult>(
  results: T[], focus: number | null | undefined,
): T | null {
  if (results.length === 0) return null;
  if (focus !== null && focus !== undefined) {
    const found = results.find((result) => result.id === focus);
    if (found) return found;
  }
  return results[0];
}

export function isVisibleResult<T extends SelectableResult>(
  results: T[], focus: number | null | undefined,
): boolean {
  return focus !== null && focus !== undefined && results.some((result) => result.id === focus);
}

/** Name the round, result and opponent on the 3D action. */
export function resultCtaLabel(
  result: Pick<SelectableResult, 'round' | 'outcome' | 'enemy'> & { kind?: string },
): string {
  const kind = result.kind ?? 'duel';
  const outcome = kind === 'contact' ? 'close contact'
    : kind === 'duel' ? result.outcome
      : kind.replace(/_/g, ' ');
  return `Round ${result.round} · ${outcome} vs ${result.enemy || 'unknown opponent'}`;
}
