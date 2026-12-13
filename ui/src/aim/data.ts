import {
  ApiError,
  fetchAimEngagement,
  fetchAimMatch,
  fetchAimOverview,
  fetchAimStatus,
  fetchMap3D,
  startAimImport,
} from '../api';
import type {
  AimMatch,
  AimOverview,
  AimStatus,
  EngagementDetail,
  Map3D,
  OverviewFilters,
} from './types';

/**
 * Data source for the Aim hub. Production talks to /api/aim/*; `?aimFixtures=1`
 * enables a synthetic demo in Vite development mode only.
 */
const FIXTURE_PARAM = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('aimFixtures') : null;
export const FIXTURE_MODE = FIXTURE_PARAM === '1' || FIXTURE_PARAM === 'import';
/** `?aimFixtures=import` starts from an empty store and simulates the import flow. */
const FIXTURE_IMPORT = FIXTURE_PARAM === 'import';
let simulatedImportStart: number | null = null;

export async function getStatus(): Promise<AimStatus> {
  if (import.meta.env.DEV && FIXTURE_MODE) {
    const { status, match } = await import('./fixtures');
    if (!FIXTURE_IMPORT) return status;
    if (simulatedImportStart === null) return { ...status, matchesStored: 0, players: [], pending: [{ ...match.match, reason: 'new' }] };
    const done = Date.now() - simulatedImportStart >= 850 ? status.matchesStored : 0;
    return { ...status, matchesStored: done, importing: !done, progress: { done, total: status.matchesStored, current: done ? null : match.match.name } };
  }
  return fetchAimStatus();
}

export function importMatches(body: Parameters<typeof startAimImport>[0]): Promise<AimStatus> {
  if (import.meta.env.DEV && FIXTURE_MODE) {
    if (FIXTURE_IMPORT) simulatedImportStart ??= Date.now();
    return getStatus();
  }
  return startAimImport(body);
}

export async function getOverview(filters: OverviewFilters): Promise<AimOverview> {
  if (import.meta.env.DEV && FIXTURE_MODE) {
    const { fixtureOverview } = await import('./fixtures');
    const overview = fixtureOverview(filters.player);
    const recent = overview.recent.filter((m) => (!filters.map || m.map === filters.map) && (!filters.since || m.playedAt >= filters.since));
    return recent.length ? { ...overview, recent, plot: recent.length === overview.recent.length ? overview.plot : undefined }
      : { ...overview, recent, plot: undefined, totals: { matches: 0, rounds: 0, engagements: 0, kills: 0, deaths: 0 }, kpis: [], breakdowns: [], focus: [] };
  }
  return fetchAimOverview(filters);
}

export async function getMatch(matchId: string, player?: string | null,
  fingerprint?: string | null): Promise<AimMatch> {
  if (import.meta.env.DEV && FIXTURE_MODE) {
    const match = (await import('./fixtures')).fixtureMatch(matchId, player);
    if (!match) throw new ApiError('Demo match not found.', 404);
    return match;
  }
  return fetchAimMatch(matchId, player, fingerprint);
}

export async function getEngagement(id: number): Promise<EngagementDetail> {
  if (import.meta.env.DEV && FIXTURE_MODE) {
    const { engagements } = await import('./fixtures');
    const detail = engagements.get(id);
    if (!detail) throw new ApiError('Demo engagement not found.', 404);
    return detail;
  }
  return fetchAimEngagement(id);
}

const mapCache = new Map<string, Promise<Map3D | null>>();

/** Map geometry or `null` when none exists (404). Other errors propagate. */
export function getMap3D(slug: string | null): Promise<Map3D | null> {
  if (!slug || slug === 'unknown') return Promise.resolve(null);
  const cached = mapCache.get(slug);
  if (cached) return cached;
  const load = async (): Promise<Map3D | null> => {
    if (import.meta.env.DEV && FIXTURE_MODE) return slug === 'coastline' ? (await import('./fixtures')).demoMap : null;
    try {
      return await fetchMap3D(slug);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  };
  const promise = load();
  mapCache.set(slug, promise);
  const evict = () => { if (mapCache.get(slug) === promise) mapCache.delete(slug); };
  // An Aim import can generate geometry for a map that was unregistered when
  // Match Review first opened it. Cache only usable registrations.
  void promise.then((map) => {
    if (map?.registration.status !== 'fitted' && map?.registration.status !== 'approximate') evict();
  }, evict);
  return promise;
}

export function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
