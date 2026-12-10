import { useEffect, useState } from 'react';
import { MAX_COMPARE_PLAYERS } from './compare.ts';
import type { EngagementDetail } from './types';

export type AimRange = 'all' | '30' | '7';
export type AimMatchFilter = 'losses' | 'fights' | 'contacts' | 'all';

const MATCH_FILTERS: readonly AimMatchFilter[] = ['losses', 'fights', 'contacts', 'all'];

/**
 * Only in-app Aim hashes are valid return targets. A match return must point at
 * the same match, round scope and player as the engagement being opened; a
 * teammate return must point at the recorded source engagement. Values that do
 * not establish the same identity are dropped, and legacy links without a
 * `return` parameter keep working.
 */
function validReturnHash(back: string, origin: {
  matchId?: string; round?: number; player?: string | null; from?: number;
}): boolean {
  if (!back || back.length > 4096) return false;
  if (origin.from !== undefined) {
    const prefix = `#aim/engagement/${origin.from}`;
    if (!back.startsWith(prefix)) return false;
    const rest = back.slice(prefix.length);
    if (rest && !/^\/(?:all|contacts)(?:\?|$)/.test(rest) && !rest.startsWith('?')) return false;
    const queryStart = back.indexOf('?');
    const params = new URLSearchParams(queryStart < 0 ? '' : back.slice(queryStart + 1));
    if (origin.matchId !== undefined && params.has('match') && params.get('match') !== origin.matchId) return false;
    if (origin.round !== undefined && params.has('round') && Number(params.get('round')) !== origin.round) return false;
    return true;
  }
  if (!back.startsWith('#aim/match/')) return false;
  const parsed = parseAimHash(back);
  if (parsed.view !== 'match' || !origin.matchId) return false;
  return parsed.matchId === origin.matchId
    && (parsed.round ?? undefined) === (origin.round ?? undefined)
    && (parsed.player ?? null) === (origin.player ?? null);
}

/** Lightweight hash routes so Aim views are refreshable and shareable. */
export type AimRoute =
  | { view: 'home'; player?: string | null; map?: string | null; range?: AimRange; tab?: string; compare?: readonly string[] }
  | { view: 'match'; matchId: string; round?: number; player?: string | null; filter?: AimMatchFilter; focus?: number }
  | { view: 'engagement'; id: number; browse?: 'contacts' | 'all'; player?: string | null; matchId?: string; round?: number; from?: number; chosen?: boolean; at?: number; returnTo?: string }
  | { view: 'invalid' };

/** Old ID-only links work; explicit scope must agree with the fetched row. */
export function engagementMatchesRoute(detail: EngagementDetail, route: {
  id: number; matchId?: string; round?: number; player?: string | null;
}): boolean {
  const e = detail.engagement;
  if (e.id !== route.id || (route.matchId !== undefined && e.matchId !== route.matchId)
    || (route.round !== undefined && e.round !== route.round)) return false;
  if (!route.player) return true;
  const actor = detail.actors.find((a) => a.role === 'player');
  const key = route.player.trim().toLowerCase();
  return Boolean(key) && [e.player, detail.player, actor?.name, e.playerProfileId, detail.playerProfileId, actor?.profileId]
    .some((value) => value?.trim().toLowerCase() === key);
}

export function isAimHash(hash = window.location.hash): boolean {
  return /^#aim(?:[/?]|$)/.test(hash);
}

export function parseAimHash(hash = window.location.hash): AimRoute {
  try {
    const queryStart = hash.indexOf('?');
    const path = queryStart < 0 ? hash : hash.slice(0, queryStart);
    const query = queryStart < 0 ? '' : hash.slice(queryStart + 1);
    // URLSearchParams replaces invalid escapes rather than rejecting them.
    decodeURIComponent(query);
    const params = new URLSearchParams(query);
    const player = params.get('player');
    const rangeParam = params.get('range');
    const range = rangeParam === 'all' || rangeParam === '30' || rangeParam === '7' ? rangeParam : undefined;
    const map = params.get('map');
    const tab = params.get('tab');
    const parts = path.split('/').map(decodeURIComponent);
    if (path === '#aim' || path === '#aim/') {
      const compare = compareTokens(params.getAll('compare'), player);
      return { view: 'home', player, map, range, tab: tab ?? undefined, ...(compare.length ? { compare } : {}) };
    }
    if (parts[1] === 'match' && parts[2] && parts.length <= 4 && (!parts[3] || /^r[1-9]\d*$/.test(parts[3]))) {
      const round = parts[3] ? Number(parts[3].slice(1)) : undefined;
      const filterValue = params.get('filter');
      const filter = MATCH_FILTERS.includes(filterValue as AimMatchFilter) ? filterValue as AimMatchFilter : undefined;
      const focusValue = params.get('focus');
      const focus = focusValue && /^[1-9]\d*$/.test(focusValue) && Number.isSafeInteger(Number(focusValue))
        ? Number(focusValue) : undefined;
      return { view: 'match', matchId: parts[2], round, player, filter, focus };
    }
    if (parts[1] === 'engagement' && /^[1-9]\d*$/.test(parts[2] ?? '') && Number.isSafeInteger(Number(parts[2])) && parts.length <= 4) {
      const browse = parts[3] === 'contacts' || parts[3] === 'all' ? parts[3] : undefined;
      if (parts[3] && !browse) return { view: 'invalid' };
      const r = params.get('round');
      const round = r && /^[1-9]\d*$/.test(r) && Number.isSafeInteger(Number(r)) ? Number(r) : undefined;
      const source = params.get('from');
      const from = source && /^[1-9]\d*$/.test(source) && Number.isSafeInteger(Number(source)) ? Number(source) : undefined;
      const time = params.get('at');
      const at = time && /^-?\d+(\.\d{1,3})?$/.test(time) && Number.isFinite(Number(time)) ? Number(time) : undefined;
      const matchId = params.get('match') || undefined;
      const back = params.get('return');
      const returnTo = back && validReturnHash(back, { matchId, round, player, from }) ? back : undefined;
      return { view: 'engagement', id: Number(parts[2]), browse, player, matchId, round,
        ...(from ? { from, chosen: params.get('chosen') === '1', at } : {}), ...(returnTo ? { returnTo } : {}) };
    }
  } catch {
    // A hand-edited or truncated link should be recoverable in the Aim hub.
  }
  return { view: 'invalid' };
}

function compareTokens(tokens: readonly string[], player?: string | null): string[] {
  const seen = new Set(['', player?.trim().toLowerCase() ?? '']);
  return tokens.map(token => token.trim()).filter(token => {
    const key = token.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_COMPARE_PLAYERS);
}

export function aimHref(route: AimRoute): string {
  if (route.view === 'invalid') return '#aim';
  const query = new URLSearchParams();
  if (route.player) query.set('player', route.player);
  if (route.view === 'home' && route.map) query.set('map', route.map);
  if (route.view === 'home' && route.range) query.set('range', route.range);
  if (route.view === 'home' && route.tab) query.set('tab', route.tab);
  if (route.view === 'home') for (const token of compareTokens(route.compare ?? [], route.player)) query.append('compare', token);
  if (route.view === 'engagement' && route.matchId) query.set('match', route.matchId);
  if (route.view === 'engagement' && route.round) query.set('round', String(route.round));
  if (route.view === 'match' && route.filter) query.set('filter', route.filter);
  if (route.view === 'match' && route.focus) query.set('focus', String(route.focus));
  if (route.view === 'engagement' && route.from) {
    query.set('from', String(route.from));
    if (route.chosen) query.set('chosen', '1');
    if (route.at !== undefined && Number.isFinite(route.at)) query.set('at', route.at.toFixed(3));
  }
  if (route.view === 'engagement' && route.returnTo && route.returnTo.length <= 4096) {
    query.set('return', route.returnTo);
  }
  const suffix = query.size ? `?${query}` : '';
  if (route.view === 'match') {
    return `#aim/match/${encodeURIComponent(route.matchId)}${route.round ? `/r${route.round}` : ''}${suffix}`;
  }
  if (route.view === 'engagement') return `#aim/engagement/${route.id}${route.browse ? `/${route.browse}` : ''}${suffix}`;
  return `#aim${suffix}`;
}

export function navigateAim(route: AimRoute) {
  const href = aimHref(route);
  if (window.location.hash !== href) window.location.hash = href;
}

export function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}
