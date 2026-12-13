import type { NativePayload } from '../types';
import { MAP_ID_PLAYER_LABELLED, MAP_ID_SLUGS, MAP_LABELS, mapKey } from './mapLabels.ts';

export interface MatchMap {
  name: string;
  slug: string | null;
  inferred: boolean;
  note: string | null;
}

const SITE_GUESSES: { pattern: RegExp; name: string; slug: string }[] = [
  { pattern: /hookah lounge|billiards room|penthouse.*theater|service entrance/i, name: 'Coastline', slug: 'coastline' },
  { pattern: /hookah|billiards/i, name: 'Coastline', slug: 'coastline' },
];

/** Resolve the match map without inventing an r6-dissect id mapping. */
export function matchMap(payload: { match: NativePayload['match']; rounds?: Pick<NativePayload['rounds'][number], 'site'>[] } | null | undefined): MatchMap {
  const meta = payload?.match;
  const guess = meta?.map_guess;
  if (guess?.name) {
    return {
      name: guess.name,
      slug: guess.slug ?? null,
      inferred: true,
      note: guess.source === 'bomb sites' ? 'inferred from bomb sites'
        : guess.source === 'player label' ? 'identified from a player-labelled match' : null,
    };
  }
  const label = meta?.map?.trim();
  if (label) {
    const id = /^Map\((\d+)\)$/.exec(label)?.[1];
    if (!id) {
      // Parser labels carry build suffixes (``ChaletY10``); only an unknown map keeps the raw label.
      const slug = mapKey(label) || null;
      return { name: (slug && Object.hasOwn(MAP_LABELS, slug) ? MAP_LABELS[slug] : null) ?? label, slug, inferred: false, note: null };
    }
    const known = MAP_ID_SLUGS[id];
    if (known) return { name: MAP_LABELS[known], slug: known, inferred: true,
      note: MAP_ID_PLAYER_LABELLED.has(id) ? 'identified from a player-labelled match' : 'inferred from bomb sites' };
  }
  const sites = (payload?.rounds ?? []).map((round) => round.site ?? '').join(' · ');
  for (const hint of SITE_GUESSES) {
    if (hint.pattern.test(sites)) {
      return { name: hint.name, slug: hint.slug, inferred: true, note: 'inferred from bomb sites' };
    }
  }
  return { name: label ?? 'Map unknown', slug: null, inferred: false, note: null };
}
