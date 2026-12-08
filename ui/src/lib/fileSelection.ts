import type { MatchSummary } from '../types';

/**
 * Reconcile the round-file checkboxes with the inventory.
 *
 * An empty set is an explicit "None" choice, not an invitation to reselect
 * every file when the match list refreshes asynchronously. Only a previous
 * selection that covered every file of the same match expands to include new
 * files.
 */
export function nextFileSelection(
  previous: ReadonlySet<string>,
  previousMatch: MatchSummary | null | undefined,
  match: MatchSummary | null | undefined,
): Set<string> {
  if (!match) return new Set();
  if (!previousMatch || previousMatch.id !== match.id) return new Set(match.files);
  const wasAll = previous.size > 0 && previousMatch.files.every((file) => previous.has(file));
  return new Set(match.files.filter((file) => wasAll || previous.has(file)));
}
