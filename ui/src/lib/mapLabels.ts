// Map display titles, shared by Match Review and Aim. Titles match map3d.py MAPS.

export const MAP_LABELS: Record<string, string> = {
  coastline: 'Coastline',
  bank: 'Bank',
  clubhouse: 'Clubhouse',
  chalet: 'Chalet',
  kanal: 'Kanal',
  oregon: 'Oregon',
  lair: 'Lair',
  nighthaven: 'Nighthaven Labs',
  consulate: 'Consulate',
  border: 'Border',
  calypso: 'Calypso Casino',
  closequarter: 'Close Quarter',
  emeraldplains: 'Emerald Plains',
  favela: 'Favela',
  fortress: 'Fortress',
  hereford: 'Hereford Base',
  house: 'House',
  kafe: 'Kafe Dostoyevsky',
  outback: 'Outback',
  plane: 'Presidential Plane',
  skyscraper: 'Skyscraper',
  stadiumalpha: 'Stadium Alpha',
  stadiumbravo: 'Stadium Bravo',
  themepark: 'Theme Park',
  tower: 'Tower',
  villa: 'Villa',
  yacht: 'Yacht',
};

/** r6-dissect numeric ids identified from bomb-site names (docs/research/MAP3D.md). */
export const MAP_ID_SLUGS: Record<string, string> = {
  '436375283234': 'coastline',
  '441408792952': 'kanal',
  '434715462383': 'oregon',
  '419965653950': 'calypso',
  // Named by the recording player (a Quick Match on build Y11S4 with no bomb site).
  '447445273533': 'stadiumalpha',
  // Outback on build Y11S4, named by the recording player (its sites agree).
  '441825219764': 'outback',
  // Villa on build Y11S4, from its bomb sites (Aviator Room).
  '409325881472': 'villa',
  // Fortress in the September 2026 league archives.
  '398899676157': 'fortress',
};

/** Ids identified by the player rather than from bomb sites. */
export const MAP_ID_PLAYER_LABELLED = new Set(['447445273533', '441825219764']);

const SLUG_ALIASES: Record<string, string> = {
  calypsocasino: 'calypso', herefordbase: 'hereford', kafedostoyevsky: 'kafe',
  nighthavenlabs: 'nighthaven', presidentialplane: 'plane', stadium: 'stadiumalpha',
};

/** Slug form of a map label: build suffix, spacing and punctuation removed. */
export function mapKey(label: string): string {
  const normalized = label.toLowerCase().replace(/y\d+$/, '').replace(/[^a-z]/g, '');
  return SLUG_ALIASES[normalized] ?? normalized;
}

/** Slug for a title, slug or parser label (``ChaletY10``, ``Map(<id>)``); null when unknown. */
export function knownMapSlug(label: string | null | undefined): string | null {
  const value = label?.trim();
  if (!value) return null;
  const id = /^Map\((\d+)\)$/.exec(value)?.[1];
  const slug = id ? MAP_ID_SLUGS[id] : mapKey(value);
  return slug && Object.hasOwn(MAP_LABELS, slug) ? slug : null;
}

/** Display title for any known map label; null when the map is not recognized. */
export function knownMapName(label: string | null | undefined): string | null {
  const slug = knownMapSlug(label);
  return slug ? MAP_LABELS[slug] : null;
}
