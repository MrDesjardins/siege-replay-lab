import { useEffect, useState } from 'react';

/** Lightweight hash routes so Aim views are refreshable and shareable. */
export type AimRoute =
  | { view: 'home'; player?: string | null }
  | { view: 'match'; matchId: string; round?: number; player?: string | null }
  | { view: 'engagement'; id: number; browse?: 'contacts' | 'all'; player?: string | null; matchId?: string; round?: number }
  | { view: 'invalid' };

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
    const parts = path.split('/').map(decodeURIComponent);
    if (path === '#aim' || path === '#aim/') return { view: 'home', player };
    if (parts[1] === 'match' && parts[2] && parts.length <= 4 && (!parts[3] || /^r[1-9]\d*$/.test(parts[3]))) {
      const round = parts[3] ? Number(parts[3].slice(1)) : undefined;
      return { view: 'match', matchId: parts[2], round, player };
    }
    if (parts[1] === 'engagement' && /^[1-9]\d*$/.test(parts[2] ?? '') && Number.isSafeInteger(Number(parts[2])) && parts.length <= 4) {
      const browse = parts[3] === 'contacts' || parts[3] === 'all' ? parts[3] : undefined;
      if (parts[3] && !browse) return { view: 'invalid' };
      const r = params.get('round');
      const round = r && /^[1-9]\d*$/.test(r) && Number.isSafeInteger(Number(r)) ? Number(r) : undefined;
      return { view: 'engagement', id: Number(parts[2]), browse, player, matchId: params.get('match') || undefined, round };
    }
  } catch {
    // A hand-edited or truncated link should be recoverable in the Aim hub.
  }
  return { view: 'invalid' };
}

export function aimHref(route: AimRoute): string {
  if (route.view === 'invalid') return '#aim';
  const query = new URLSearchParams();
  if (route.player) query.set('player', route.player);
  if (route.view === 'engagement' && route.matchId) query.set('match', route.matchId);
  if (route.view === 'engagement' && route.round) query.set('round', String(route.round));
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
