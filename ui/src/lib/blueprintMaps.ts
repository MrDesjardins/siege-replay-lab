/**
 * Local blueprint catalogue. Mirrors `map3d.MAPS` (the Python source of truth)
 * for the 2D reference viewer: same slugs, native labels, sheet order and floor
 * names. Only maps whose official sheets exist under `ui/public/blueprints`
 * are listed; no artwork is invented here.
 */
export interface BlueprintSheet { sheet: number; floor: string }
export interface BlueprintMap {
  slug: string;
  title: string;
  native: string[];
  sheets: BlueprintSheet[];
  props: boolean;
}

// Official page slugs differ from our local catalogue for several maps. Keep
// this table mirrored to `research/fetch_blueprints.py` so the source link and
// the archived sheet set always point at the same page.
const OFFICIAL_SLUGS: Record<string, string> = {
  calypso: 'calypso-casino',
  closequarter: 'close-quarter',
  emeraldplains: 'emerald-plains',
  hereford: 'hereford-base',
  kafe: 'kafe-dostoyevsky',
  nighthaven: 'nighthaven-labs',
  plane: 'presidential-plane',
  stadiumalpha: 'stadium-alpha',
  stadiumbravo: 'stadium-bravo',
  themepark: 'theme-park',
};

const src = (slug: string) =>
  `https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/maps/${OFFICIAL_SLUGS[slug] ?? slug}`;

const MAPS: BlueprintMap[] = [
  { slug: 'coastline', title: 'Coastline', native: ['CoastlineY10', 'Coastline', 'Map(436375283234)'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'bank', title: 'Bank', native: ['BankY10', 'Bank', 'BankY7'], sheets: [{ sheet: 3, floor: 'B' }, { sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'clubhouse', title: 'Clubhouse', native: ['ClubHouseY10', 'Clubhouse', 'ClubHouse'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'chalet', title: 'Chalet', native: ['ChaletY10', 'Chalet'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'kanal', title: 'Kanal', native: ['KanalY10', 'Kanal', 'Map(441408792952)'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: '3F' }, { sheet: 5, floor: 'Roof' }], props: false },
  { slug: 'oregon', title: 'Oregon', native: ['OregonY10', 'Oregon', 'Map(434715462383)'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: '3F' }, { sheet: 5, floor: 'Roof' }], props: false },
  { slug: 'lair', title: 'Lair', native: ['LairY10', 'Lair'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: true },
  { slug: 'consulate', title: 'Consulate', native: ['ConsulateY10', 'ConsulateY7', 'Consulate'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'nighthaven', title: 'Nighthaven Labs', native: ['NighthavenLabsY10', 'NighthavenLabs'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'calypso', title: 'Calypso Casino', native: ['CalypsoCasino', 'CalypsoCasinoY10', 'Map(419965653950)'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: true },
  { slug: 'border', title: 'Border', native: ['BorderY10', 'Border'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'closequarter', title: 'Close Quarter', native: ['CloseQuarter', 'CloseQuarterY10'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }], props: false },
  { slug: 'emeraldplains', title: 'Emerald Plains', native: ['EmeraldPlains', 'EmeraldPlainsY10'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'favela', title: 'Favela', native: ['Favela', 'FavelaY10'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: '3F' }, { sheet: 5, floor: 'Roof' }], props: false },
  { slug: 'fortress', title: 'Fortress', native: ['Fortress', 'FortressY10'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'hereford', title: 'Hereford Base', native: ['HerefordBase', 'HerefordBaseY10', 'Hereford'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: '3F' }, { sheet: 5, floor: 'Roof' }], props: false },
  { slug: 'house', title: 'House', native: ['House', 'HouseY10'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'kafe', title: 'Kafe Dostoyevsky', native: ['KafeDostoyevskyY10', 'KafeDostoyevsky', 'Kafe'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: '3F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'outback', title: 'Outback', native: ['Outback', 'OutbackY10', 'Map(441825219764)'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'plane', title: 'Presidential Plane', native: ['PresidentialPlane', 'PresidentialPlaneY10', 'Plane'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'skyscraper', title: 'Skyscraper', native: ['Skyscraper', 'SkyscraperY10'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'stadiumalpha', title: 'Stadium Alpha', native: ['Stadium2020', 'StadiumAlpha', 'Stadium', 'Map(447445273533)'], sheets: [{ sheet: 4, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 5, floor: 'Roof' }], props: false },
  { slug: 'stadiumbravo', title: 'Stadium Bravo', native: ['StadiumBravo', 'StadiumBravoY10'], sheets: [{ sheet: 4, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 1, floor: 'Roof' }], props: false },
  { slug: 'themepark', title: 'Theme Park', native: ['ThemePark', 'ThemeParkY10'], sheets: [{ sheet: 1, floor: '1F' }, { sheet: 2, floor: '2F' }, { sheet: 3, floor: 'Roof' }], props: false },
  { slug: 'tower', title: 'Tower', native: ['Tower', 'TowerY10'], sheets: [{ sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: 'Roof' }], props: false },
  { slug: 'villa', title: 'Villa', native: ['Villa', 'VillaY10', 'Map(409325881472)'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 3, floor: '1F' }, { sheet: 4, floor: '2F' }, { sheet: 5, floor: 'Roof' }], props: false },
  { slug: 'yacht', title: 'Yacht', native: ['Yacht', 'YachtY10'], sheets: [{ sheet: 1, floor: 'B' }, { sheet: 2, floor: '1F' }, { sheet: 3, floor: '2F' }, { sheet: 4, floor: '3F' }, { sheet: 5, floor: 'Roof' }], props: false },
];

export const BLUEPRINT_MAPS: readonly BlueprintMap[] = MAPS;
const BY_SLUG = new Map(MAPS.map((map) => [map.slug, map]));
const SITE_HINTS: Record<string, string[]> = {
  coastline: ['hookah lounge', 'penthouse'],
  calypso: ['cigar room', 'pool'],
};

export function blueprintSource(slug: string): string {
  return src(slug);
}

export function blueprintMap(slug: string | null | undefined): BlueprintMap | null {
  return slug ? BY_SLUG.get(slug) ?? null : null;
}

/** Resolve a decoded label (or a bomb-site name) to a local blueprint entry. */
export function resolveBlueprintMap(label?: string | null, site?: string | null): { map: BlueprintMap; inferred: boolean } | null {
  const text = label?.trim();
  if (text) {
    const titled = MAPS.find((map) => map.title.toLowerCase() === text.toLowerCase());
    if (titled) return { map: titled, inferred: false };
    const exact = MAPS.find((map) => map.native.some((native) => native.toLowerCase() === text.toLowerCase()));
    if (exact) return { map: exact, inferred: false };
    const bare = text.toLowerCase().replace(/y\d+$/, '').replace(/[^a-z0-9]/g, '');
    const slugged = MAPS.find((map) => map.slug === bare
      || map.native.some((native) => native.toLowerCase().replace(/y\d+$/, '').replace(/[^a-z0-9]/g, '') === bare));
    if (slugged) return { map: slugged, inferred: false };
  }
  const siteText = (site ?? '').toLowerCase();
  if (siteText) {
    for (const map of MAPS) {
      const hints = SITE_HINTS[map.slug];
      if (hints?.some((hint) => siteText.includes(hint))) return { map, inferred: true };
    }
  }
  return null;
}
