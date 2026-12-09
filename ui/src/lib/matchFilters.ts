import type { MatchSummary } from '../types';

export type ModeFilter = 'all' | 'standard' | 'custom' | 'unknown';
export type IndexFilter = 'all' | 'indexed' | 'pending' | 'unindexed';
export type CoverageFilter = 'all' | 'reviewed' | 'partial' | 'none' | 'aim-validated' | 'aim-excluded';

export interface LibraryFilters {
  text: string;
  map: string;
  mode: ModeFilter;
  from: string;
  to: string;
  player: string;
  /** "Played with": comma-separated partial names; every name must match someone in the roster. */
  people: string;
  indexed: IndexFilter;
  coverage: CoverageFilter;
}

export const EMPTY_LIBRARY_FILTERS: LibraryFilters = {
  text: '', map: '', mode: 'all', from: '', to: '', player: '', people: '', indexed: 'all', coverage: 'all',
};

function localDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  // Reject dates the engine rolled over (2026-02-30 -> 2026-03-02).
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return null;
  }
  return parsed;
}

function validTime(value: string, endOfDay = false): number | null {
  const start = localDay(value);
  if (!start) return null;
  if (!endOfDay) return start.getTime();
  // The next local midnight, not a fixed 24 hours: DST days are 23 or 25 h.
  const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return next.getTime() - 1;
}

/** Lower-cased, de-duplicated name fragments from a "Played with" query. */
export function peopleTerms(query: string): string[] {
  return [...new Set(query.split(',').map(term => term.trim().toLocaleLowerCase()).filter(Boolean))];
}

/**
 * Roster names that satisfy a "Played with" query, or null when any term has
 * no match. A match without a decoded roster can never be shown as a match.
 */
export function matchedPeople(match: Pick<MatchSummary, 'players'>, query: string): string[] | null {
  const terms = peopleTerms(query);
  if (!terms.length) return [];
  const roster = match.players ?? [];
  const found = new Set<string>();
  for (const term of terms) {
    const hits = roster.filter(name => name.toLocaleLowerCase().includes(term));
    if (!hits.length) return null;
    for (const name of hits) found.add(name);
  }
  return [...found];
}

function playedTime(match: MatchSummary): number | null {
  const parsed = match.playedAt ? Date.parse(match.playedAt) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function filterMatches(matches: MatchSummary[], filters: LibraryFilters): MatchSummary[] {
  const needle = filters.text.trim().toLocaleLowerCase();
  const from = validTime(filters.from);
  const to = validTime(filters.to, true);
  const map = filters.map.trim().toLocaleLowerCase();
  const player = filters.player.trim().toLocaleLowerCase();
  return matches.filter((match) => {
    if (needle) {
      const haystack = [match.name, match.mapName ?? '', ...(match.players ?? [])]
        .join(' ').toLocaleLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    if (map === 'unknown' ? Boolean(match.mapName) : map && (match.mapName ?? '').toLocaleLowerCase() !== map) {
      return false;
    }
    if (filters.mode !== 'all') {
      if (filters.mode === 'unknown' ? match.mode != null : match.mode !== filters.mode) return false;
    }
    if (from !== null || to !== null) {
      const stamp = playedTime(match);
      // A missing date cannot be proven inside or outside the range.
      if (stamp === null) return false;
      if (from !== null && stamp < from) return false;
      if (to !== null && stamp > to) return false;
    }
    if (player) {
      if (!match.players?.some((name) => name.toLocaleLowerCase() === player)) return false;
    }
    if (filters.people && matchedPeople(match, filters.people) === null) return false;
    if (filters.indexed !== 'all') {
      if (filters.indexed === 'indexed' && match.aimIndexed !== true) return false;
      if (filters.indexed === 'pending' && match.aimIndexed !== false) return false;
      if (filters.indexed === 'unindexed' && match.aimIndexed !== undefined) return false;
    }
    const reviewed = match.reviewRounds ?? match.decodedFiles?.length ?? 0;
    const validation = match.aimValidation;
    if (filters.coverage === 'reviewed' && reviewed === 0) return false;
    if (filters.coverage === 'partial' && !(reviewed > 0 && reviewed < match.files.length)) return false;
    if (filters.coverage === 'none' && reviewed > 0) return false;
    if (filters.coverage === 'aim-validated') {
      // "Validated" is the decoder gate, not merely a stored Aim row: the
      // server only marks a fresh index, and an unverified extractor or a
      // partial/excluded round never qualifies.
      if (!validation || validation.unverified) return false;
      if (validation.status !== 'validated') return false;
      if (validation.rounds === null || validation.excludedRounds === null) return false;
      if (validation.rounds <= 0 || validation.excludedRounds > 0) return false;
    }
    if (filters.coverage === 'aim-excluded' && !(validation && (validation.excludedRounds ?? 0) > 0)) {
      return false;
    }
    return true;
  });
}

export function libraryFacets(matches: MatchSummary[]) {
  const maps = new Set<string>();
  let unknownMap = false;
  const players = new Set<string>();
  for (const match of matches) {
    if (match.mapName) maps.add(match.mapName);
    else unknownMap = true;
    for (const name of match.players ?? []) players.add(name);
  }
  return {
    maps: [...maps].sort((a, b) => a.localeCompare(b)),
    unknownMap,
    players: [...players].sort((a, b) => a.localeCompare(b)),
  };
}

/** Compact, truthful coverage labels for the match row. */
export function matchCoverage(match: MatchSummary) {
  const reviewed = match.reviewRounds ?? match.decodedFiles?.length ?? 0;
  const review = reviewed === 0 ? 'not decoded' : reviewed === match.files.length
    ? 'all rounds decoded' : `${reviewed}/${match.files.length} rounds decoded`;
  const validation = match.aimValidation;
  const aim = match.aimIndexed === true
    ? validation?.status
      ? `Aim ${validation.status}`
      : 'Aim indexed'
    : match.aimIndexed === false ? 'Aim update pending' : 'Aim not indexed';
  return { review, aim };
}
