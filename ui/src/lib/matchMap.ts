import type { NativePayload } from '../types';

export interface MatchMap {
  name: string;
  slug: string | null;
  inferred: boolean;
  note: string | null;
}

const ID_GUESSES: Record<string, { name: string; slug: string }> = {
  '436375283234': { name: 'Coastline', slug: 'coastline' },
  '441408792952': { name: 'Kanal', slug: 'kanal' },
  '434715462383': { name: 'Oregon', slug: 'oregon' },
};

const SITE_GUESSES: { pattern: RegExp; name: string; slug: string }[] = [
  { pattern: /hookah lounge|billiards room|penthouse.*theater|service entrance/i, name: 'Coastline', slug: 'coastline' },
  { pattern: /hookah|billiards/i, name: 'Coastline', slug: 'coastline' },
];

/** Resolve the match map without inventing an r6-dissect id mapping. */
export function matchMap(payload: NativePayload | null | undefined): MatchMap {
  const meta = payload?.match;
  const guess = meta?.map_guess;
  if (guess?.name) {
    return {
      name: guess.name,
      slug: guess.slug ?? null,
      inferred: true,
      note: guess.source === 'bomb sites' ? 'inferred from bomb sites' : null,
    };
  }
  const label = meta?.map?.trim();
  if (label) {
    const id = /^Map\((\d+)\)$/.exec(label)?.[1];
    if (!id) {
      return { name: label, slug: label.toLowerCase().replace(/y\d+$/, '').replace(/[^a-z]/g, '') || null, inferred: false, note: null };
    }
    const known = ID_GUESSES[id];
    if (known) return { ...known, inferred: true, note: 'inferred from bomb sites' };
  }
  const sites = (payload?.rounds ?? []).map((round) => round.site ?? '').join(' · ');
  for (const hint of SITE_GUESSES) {
    if (hint.pattern.test(sites)) {
      return { name: hint.name, slug: hint.slug, inferred: true, note: 'inferred from bomb sites' };
    }
  }
  return { name: label ?? 'Map unknown', slug: null, inferred: false, note: null };
}
