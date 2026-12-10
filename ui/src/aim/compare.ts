import type { AimOverview, AimStatus, RecentMatch } from './types';

export const MAX_COMPARE_PLAYERS = 4; // In addition to the primary profile.
const TIME_TO_ALIGN = 'time_to_align_ms';
const DEFAULT_MIN_N = 5;

export type AimProfile = AimStatus['players'][number];
export type CompareCohort = 'shared' | 'all';

export function compareProfileKey(profile: AimProfile): string {
  return profile.profileId || profile.name;
}

const key = (text: string) => text.trim().toLowerCase();

/** Keep a stable order, and resolve aliases without guessing at ambiguous names. */
export function resolveCompare(primary: string | null, tokens: readonly string[], roster: readonly AimProfile[]) {
  const find = (input: string) => {
    const token = key(input);
    if (!token) return undefined;
    const exact = roster.filter(profile => key(compareProfileKey(profile)) === token);
    if (exact.length) return exact.length === 1 ? exact[0] : undefined;
    const matches = roster.filter(profile => [profile.name, ...(profile.aliases ?? [])].some(name => key(name) === token));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const primaryProfile = primary ? find(primary) : undefined;
  const seen = new Set([key(primaryProfile ? compareProfileKey(primaryProfile) : primary ?? '')]);
  const profiles: AimProfile[] = [];
  const unavailable: string[] = [];
  for (const input of tokens) {
    const profile = find(input);
    const id = key(profile ? compareProfileKey(profile) : input);
    if (seen.has(id)) continue;
    seen.add(id);
    if (profile && profiles.length < MAX_COMPARE_PLAYERS) profiles.push(profile);
    else if (!profile) unavailable.push(input.trim());
  }
  return { primaryProfile, profiles, unavailable };
}

export interface ComparePlayer {
  id: string;
  name: string;
  overview?: AimOverview;
  error?: string;
}

export interface AlignCell {
  value: number | null;
  n: number | null;
  state: 'measured' | 'small-sample' | 'no-timed-duels' | 'not-in-history' | 'unavailable';
}

const ms = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

export function buildCompareModel(players: readonly ComparePlayer[], cohort: CompareCohort) {
  const series = players.map(player => {
    const kpi = player.overview?.kpis.find(item => item.key === TIME_TO_ALIGN);
    const minN = player.overview?.thresholds?.kpiMinN ?? kpi?.minN ?? DEFAULT_MIN_N;
    const matches = new Map(player.overview?.recent.map(match => [match.matchId, match]));
    const points = new Map(kpi?.trend.map(item => [item.matchId, item]));
    return { ...player, kpi, minN, matches, points };
  });
  const incomplete = series.some(item => !item.overview);
  const matches = new Map<string, RecentMatch>();
  for (const item of series) for (const [id, match] of item.matches) {
    if (!matches.has(id)) matches.set(id, match);
  }
  const axis = [...matches.values()]
    .filter(match => cohort === 'all' || (!incomplete && series.every(item => item.matches.has(match.matchId))))
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.matchId.localeCompare(b.matchId));

  const rows = axis.map(match => ({ match, cells: series.map((item): AlignCell => {
    if (!item.overview) return { value: null, n: null, state: 'unavailable' };
    if (!item.matches.has(match.matchId)) return { value: null, n: null, state: 'not-in-history' };
    const point = item.points.get(match.matchId);
    if (!point) return { value: null, n: null, state: 'unavailable' };
    const value = ms(point.value);
    const n = Number.isSafeInteger(point.n) && point.n >= 0 ? point.n : null;
    if (n === 0) return { value: null, n, state: 'no-timed-duels' };
    if (value === null || n === null) return { value: null, n, state: 'unavailable' };
    return { value, n, state: n < item.minN ? 'small-sample' : 'measured' };
  }) }));

  const summaries = series.map(({ id, name, error, kpi, matches, overview, minN }) => ({
    id, name, error, minN,
    matches: overview ? matches.size : null,
    value: ms(kpi?.value), lo: ms(kpi?.lo), hi: ms(kpi?.hi), n: kpi?.n ?? null,
    reason: kpi?.reason ?? (!kpi && overview ? 'The index did not return this metric.' : null),
  }));
  return { incomplete, rows, summaries };
}
