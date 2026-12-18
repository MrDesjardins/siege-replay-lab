import type { DecodeResponse, MatchSummary, NativeFloor, NativeRound, ReviewResponse } from '../types';
import type { reviewHref } from '../live/reviewLink';
import { normalizePlayers, scoreLabel } from './format.ts';
import { sampleAtHeld } from './nativeTracks.ts';
import { roundFromFile } from './roundReadiness.ts';

/**
 * Pure models for the Match Review information architecture. Kept out of React
 * so the round tabs, floor control, plant window, carrier gate and rail state
 * can be tested with plain Node.
 */

export interface RoundTab {
  /** Decoded round number; falls back to the number inferred from the file name. */
  number: number;
  file: string | null;
  /** Position in the current decode, when this round is decoded. */
  index: number | null;
  decoded: boolean;
  site: string | null;
  side: string | null;
  operator: string | null;
  won: boolean | null;
  score: string | null;
  kills: number | null;
  deaths: number | null;
}

function fileNumber(file: string, fallback: number): number {
  return roundFromFile(file) ?? fallback;
}

/**
 * Round tabs come from the saved replay file inventory, not only the decoded
 * rounds. A decoded tab shows its result and side only when the review knows
 * them; an undecoded tab stays clickable and never invents a result.
 */
export function roundTabs(
  match: Pick<MatchSummary, 'files'> | null,
  decode: DecodeResponse | null,
  review: ReviewResponse | null,
  player: string | null = null,
): RoundTab[] {
  const activePlayer = review?.player ?? player;
  const byNumber = new Map<number, { index: number; round: DecodeResponse['rounds'][number] }>();
  for (let index = 0; index < (decode?.rounds.length ?? 0); index += 1) {
    const round = decode!.rounds[index];
    const number = typeof round.number === 'number' ? round.number : index + 1;
    if (!byNumber.has(number)) byNumber.set(number, { index, round });
  }
  const reviewByNumber = new Map((review?.rounds ?? []).map(round => [round.round, round]));

  const files = match?.files ?? [];
  const tabs: RoundTab[] = files.map((file, order) => {
    const decoded = byNumber.get(fileNumber(file, order + 1));
    const number = decoded ? (typeof decoded.round.number === 'number' ? decoded.round.number : decoded.index + 1)
      : fileNumber(file, order + 1);
    const entry = reviewByNumber.get(number);
    const rosterEntry = decoded ? normalizePlayers(decoded.round.players).find(row => row.name === activePlayer) : null;
    return {
      number,
      file,
      index: decoded?.index ?? null,
      decoded: Boolean(decoded),
      site: entry?.site ?? decoded?.round.site ?? null,
      side: entry?.side ?? rosterEntry?.side ?? null,
      operator: entry?.operator ?? rosterEntry?.operator ?? null,
      won: entry?.won ?? null,
      score: entry?.score ? scoreLabel(entry.score) : null,
      kills: entry ? (entry.kills ?? 0) : null,
      deaths: entry ? (entry.deaths ?? 0) : null,
    };
  });

  // A decode can contain a round that the current inventory no longer lists
  // (for example a newer file outside the linked scope). Keep it reachable.
  for (const [number, { index, round }] of byNumber) {
    if (tabs.some(tab => tab.number === number)) continue;
    const entry = reviewByNumber.get(number);
    const rosterEntry = normalizePlayers(round.players).find(row => row.name === activePlayer);
    tabs.push({
      number,
      file: decode?.files?.[index] ?? null,
      index,
      decoded: true,
      site: entry?.site ?? round.site ?? null,
      side: entry?.side ?? rosterEntry?.side ?? null,
      operator: entry?.operator ?? rosterEntry?.operator ?? null,
      won: entry?.won ?? null,
      score: entry?.score ? scoreLabel(entry.score) : null,
      kills: entry ? (entry.kills ?? 0) : null,
      deaths: entry ? (entry.deaths ?? 0) : null,
    });
  }

  return tabs.sort((a, b) => a.number - b.number);
}

export function nextRoundNumber(tabs: readonly RoundTab[], current: number, direction: 1 | -1): number | null {
  if (!tabs.length) return null;
  const index = tabs.findIndex(tab => tab.number === current);
  const next = (index < 0 ? 0 : index) + direction;
  if (next < 0 || next >= tabs.length) return null;
  return tabs[next].number;
}

// Floor control -----------------------------------------------------------

export const FOLLOW_FLOOR = null;
export interface FloorChoice {
  label: string;
  value: string | null;
}

/**
 * Floor order is the decoded/registered band order, preceded by Follow. `All`
 * is not a floor; it is only offered where the stage can fit every band.
 */
export function floorChoices(bands: readonly string[], includeAll = false): FloorChoice[] {
  const seen = new Set<string>();
  const choices: FloorChoice[] = [{ label: 'Follow', value: null }];
  for (const name of bands) {
    if (!name || name === 'Outside' || name === 'Outside bands' || seen.has(name)) continue;
    seen.add(name);
    choices.push({ label: name, value: name });
  }
  if (includeAll) choices.push({ label: 'All', value: 'all' });
  return choices;
}

/** Map a decoded round site to a floor band. Unknown labels stay unknown. */
export function siteFloor(site: string | null | undefined, bands: readonly string[]): string | null {
  if (!site) return null;
  const text = site.trim().toLowerCase();
  if (!text) return null;
  for (const band of bands) {
    if (band.toLowerCase() === text) return band;
  }
  const aliases: Record<string, string[]> = {
    basement: ['b', 'basement', 'cellar'],
    b: ['b', 'basement', 'cellar'],
    ground: ['1f', 'ground', 'ground floor', 'first floor'],
    '1f': ['1f', 'ground', 'ground floor', 'first floor'],
    '2f': ['2f', 'second floor', 'upper', 'upstairs'],
    '3f': ['3f', 'third floor'],
    roof: ['roof', 'top', 'top floor'],
  };
  const lookup = (label: string): string | null => {
    const wanted = new Set(aliases[label] ?? [label]);
    return bands.find(band => wanted.has(band.toLowerCase())) ?? null;
  };
  const whole = lookup(text);
  if (whole) return whole;
  // Bomb-site labels lead each room with its floor ("B Wine Cellar, B Snowmobile
  // Garage"); map only when every room names the same floor.
  const parts = text.split(/[,/]/).map(part => part.trim()).filter(Boolean);
  const floors = new Set(parts.map(part => lookup(part.split(/\s+/)[0])));
  return parts.length && floors.size === 1 ? [...floors][0] : null;
}

export interface SiteFloorChip {
  site: string;
  floor: string | null;
}

export function siteFloorChip(site: string | null | undefined, bands: readonly string[]): SiteFloorChip | null {
  if (!site || !site.trim()) return null;
  return { site: site.trim(), floor: siteFloor(site, bands) };
}

/** The selected player's observed floor at the shared cursor, held briefly. */
export function playerFloorAt(
  round: NativeRound | null,
  player: string | null,
  t: number,
  bands: readonly NativeFloor[],
): string | null {
  if (!round || !player) return null;
  const point = sampleAtHeld(round.tracks?.[player], t, bands as NativeFloor[]);
  const floor = point?.floor ?? null;
  return floor && floor !== 'Outside' ? floor : null;
}

export function nextFloor(current: string | null, choices: readonly FloorChoice[]): string | null {
  if (!choices.length) return current;
  const index = choices.findIndex(choice => choice.value === current);
  return choices[(index + 1) % choices.length].value;
}

// Plant window ------------------------------------------------------------

/**
 * The game-rule planting duration assumed for the derived timeline band. It is
 * never stored as observed evidence; only a decoded plant-complete time is.
 */
export const PLANT_SECONDS = 7;

export interface PlantWindow {
  start: number;
  end: number;
}

/** The inferred [T−7 s, T] band before a decoded plant completion. */
export function plantWindow(plantT: number | null | undefined): PlantWindow | null {
  if (typeof plantT !== 'number' || !Number.isFinite(plantT) || plantT <= 0) return null;
  return { start: Math.max(0, plantT - PLANT_SECONDS), end: plantT };
}

export interface PlantedBanner {
  t: number;
  label: 'Defuser planted (decoded)';
}

/** Once playback reaches a decoded plant completion, announce it. */
export function plantedBanner(plantT: number | null | undefined, time: number): PlantedBanner | null {
  if (typeof plantT !== 'number' || !Number.isFinite(plantT) || plantT <= 0) return null;
  return time >= plantT ? { t: plantT, label: 'Defuser planted (decoded)' } : null;
}

// Carrier gate ------------------------------------------------------------

export interface CarrierReading {
  /** A name only when a plant-start actor is verifiably on Attack. */
  name: string | null;
  /** Why the carrier is or is not shown. */
  reason: 'reported-start' | 'not-decoded' | 'defender-start' | 'unknown-side';
}

function attackSide(side: string | null | undefined): boolean {
  if (!side) return false;
  const value = side.trim().toLowerCase();
  return value === 'attack' || value === 'atk' || value === 'attacker' || value === 'attackers';
}

/**
 * Defuser carrier is undecoded on current replays. A `DefuserPlantStart` whose
 * actor is on Attack is the only accepted source, and it is still labelled
 * "reported (unverified)". The defender `DefuserPlantComplete` actor is never
 * used as the carrier.
 */
export function reportedCarrier(
  events: readonly { kind?: string; type?: string; actor?: string | null; label?: string | null }[],
  sideOf: (name: string) => string | null,
): CarrierReading {
  for (const event of events) {
    const kind = `${event.kind ?? ''} ${event.type ?? ''} ${event.label ?? ''}`.toLowerCase();
    if (!kind.includes('defuserplantstart') && !kind.includes('plant start') && !kind.includes('plantstart')) continue;
    const actor = event.actor?.trim();
    if (!actor) continue;
    const side = sideOf(actor);
    if (!side) return { name: null, reason: 'unknown-side' };
    return attackSide(side)
      ? { name: actor, reason: 'reported-start' }
      : { name: null, reason: 'defender-start' };
  }
  return { name: null, reason: 'not-decoded' };
}

// Rail state --------------------------------------------------------------

export const RAIL_STORAGE_KEY = 'srl.review.railCollapsed';

export function railCollapsedFrom(storage: Pick<Storage, 'getItem'> | null | undefined, fallback = false): boolean {
  try {
    const stored = storage?.getItem(RAIL_STORAGE_KEY);
    return stored === null || stored === undefined ? fallback : stored === '1';
  } catch {
    return fallback;
  }
}

export function saveRailCollapsed(storage: Pick<Storage, 'setItem'> | null | undefined, collapsed: boolean): void {
  try {
    storage?.setItem(RAIL_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Storage can be unavailable in private mode; the UI still works.
  }
}

export function toggleRailCollapsed(collapsed: boolean): boolean {
  return !collapsed;
}

// Live Review toolbar -----------------------------------------------------

export type LiveToolbarKey = 'replay' | 'recap' | 'aim' | 'coaching' | 'heatmap' | 'deaths';

export interface LiveToolbarTarget {
  key: LiveToolbarKey;
  label: string;
  href: string | null;
  scrollTo: string | null;
  disabled: boolean;
  reason: string | null;
}

export interface LiveToolbarInput {
  matchId: string;
  round: number;
  player: string | null;
  file: string;
  revision: string | null;
  /** The displayed source still matches the file on disk. */
  current: boolean;
  /** The Aim index covers this match and round. */
  aimIndexed: boolean;
}

/**
 * Build the Live Review per-round toolbar. A disabled target always carries a
 * plain-language reason; an in-page anchor has no review href.
 */
export function liveToolbarLinks(input: LiveToolbarInput, hrefFor: typeof reviewHref): LiveToolbarTarget[] {
  const base = {
    matchId: input.matchId,
    round: input.round,
    player: input.player,
    file: input.file,
    revision: input.revision,
  };
  const sourceReason = input.current ? null : 'The displayed round file changed or was removed.';
  const playerReason = input.player ? null : 'Choose a review player.';
  const aimReason = input.aimIndexed ? null : 'Aim is not indexed for this round yet.';
  type HrefInput = Parameters<typeof hrefFor>[0];
  const link = (key: LiveToolbarKey, label: string, extra: Omit<HrefInput, 'matchId' | 'round' | 'player' | 'file' | 'revision'>, reason: string | null,
    scrollTo: string | null = null): LiveToolbarTarget => ({
    key,
    label,
    href: reason ? null : hrefFor({ ...base, ...extra }),
    scrollTo: reason ? null : scrollTo,
    disabled: reason !== null,
    reason,
  });
  return [
    link('replay', '2D replay', {}, sourceReason),
    link('recap', '3D Recap', { workspace: 'recap' }, sourceReason),
    link('aim', '3D & Aim', { workspace: 'aim' }, sourceReason ?? playerReason ?? aimReason),
    link('coaching', 'Coaching', { workspace: 'replay', coach: 'findings' }, sourceReason ?? playerReason),
    link('heatmap', 'Heat map', { workspace: 'replay', coach: 'heatmap' }, sourceReason ?? playerReason),
    {
      key: 'deaths', label: 'Deaths', href: null, scrollTo: sourceReason ? null : '#live-deaths',
      disabled: sourceReason !== null, reason: sourceReason,
    },
  ];
}
