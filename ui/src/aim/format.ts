import type { EngagementSummary, Kpi, RateInterval, TrendPoint } from './types';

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

export function mapLabel(slug: string | null | undefined, name?: string | null): string {
  const explicit = name?.trim();
  if (explicit) return explicit;
  const value = slug?.trim();
  if (!value) return 'Unlisted map';
  if (Object.hasOwn(MAP_LABELS, value)) return MAP_LABELS[value];
  // Older API payloads sometimes carry the human label in the map field. Do
  // not key that label as a slug and show "Unlisted map".
  const known = Object.values(MAP_LABELS).find((label) => label.toLocaleLowerCase() === value.toLocaleLowerCase());
  if (known) return known;
  if (/[A-Z\s]/.test(value) && value.toLocaleLowerCase() !== 'unlisted map' && !/^Map\(\d+\)$/.test(value)) return value;
  return 'Unlisted map';
}

/** Blueprint slug for a slug or a human map label, when one is known. */
export function mapSlug(value: string | null | undefined): string | null {
  const key = value?.trim();
  if (!key) return null;
  if (Object.hasOwn(MAP_LABELS, key)) return key;
  const known = Object.entries(MAP_LABELS).find(([, label]) => label.toLocaleLowerCase() === key.toLocaleLowerCase());
  return known?.[0] ?? null;
}

export function mapThumb(slug: string | null | undefined): string {
  const key = mapSlug(slug);
  if (!key) return '/map-topo.svg';
  return `/blueprints/${key}-${key === 'villa' ? 3 : 2}.jpg`;
}

export function pct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function num(value: number | null | undefined, digits = 1, unit = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}${unit}`;
}

export function deg(value: number | null | undefined, digits = 1): string {
  return num(value, digits, '°');
}

/** Contract: positive means the recorded heading is right of the target. */
export function sideOfError(value: number | null | undefined): 'left' | 'right' | 'on' | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (Math.abs(value) < 0.05) return 'on';
  return value > 0 ? 'right' : 'left';
}

export type HeadingKind = 'body-layout' | 'view-layout' | 'unknown';

/**
 * Which pawn record layout supplied a heading (research/native/extract.py
 * `pawn_heading`). b803/b003/b807/bc03/b802/b002 normally carry the body
 * rotation but can fall back to the view rotation, and the stored track keeps
 * only the record name, so a "body-layout record" does NOT establish body yaw.
 * b801 and the 38xx variants are view-layout records. Whether body yaw equals
 * where the camera points is not verified either way.
 */
export function headingKind(record: string | null | undefined): HeadingKind {
  const code = record?.trim().toLowerCase();
  if (!code) return 'unknown';
  if (['b803', 'b003', 'b807', 'bc03', 'b802', 'b002'].includes(code)) return 'body-layout';
  if (code === 'b801' || code.startsWith('38')) return 'view-layout';
  return 'unknown';
}

/** The kill feed's headshot flag for an elimination: an outcome flag, never a hit location. */
export function headshotLabel(headshot: boolean | null | undefined): string {
  return headshot === true ? 'kill feed: headshot' : headshot === false ? 'kill feed: not a headshot' : 'kill feed headshot flag unknown';
}

/** "body-layout record b803", "view-layout record b801" or "heading (record unknown)". */
export function headingSourceText(record: string | null | undefined): string {
  const kind = headingKind(record);
  if (kind === 'unknown') return record ? `heading (record ${record})` : 'heading (record unknown)';
  return `${kind} record ${record}${kind === 'body-layout' ? ' (may hold a view-rotation fallback)' : ''}`;
}

export function signedDeg(value: number | null | undefined): string {
  const side = sideOfError(value);
  if (side === null) return '—';
  if (side === 'on') return '0.0°';
  return `${Math.abs(value!).toFixed(1)}° ${side === 'left' ? 'L' : 'R'}`;
}

export function kpiValue(kpi: Pick<Kpi, 'unit' | 'value'>, value = kpi.value): string {
  if (value === null || value === undefined) return '—';
  if (kpi.unit === '%') return pct(value);
  if (kpi.unit === 'deg') return deg(value);
  if (kpi.unit === 'ms') return `${Math.round(value)} ms`;
  return num(value, 1, ` ${kpi.unit}`);
}

export function intervalText(kpi: Pick<Kpi, 'unit' | 'lo' | 'hi'>): string | null {
  if (kpi.lo === null || kpi.hi === null) return null;
  if (kpi.unit === '%') return `${pct(kpi.lo)}–${pct(kpi.hi)}`;
  if (kpi.unit === 'deg') return `${kpi.lo.toFixed(1)}–${kpi.hi.toFixed(1)}°`;
  if (kpi.unit === 'ms') return `${Math.round(kpi.lo)}–${Math.round(kpi.hi)} ms`;
  return `${kpi.lo.toFixed(1)}–${kpi.hi.toFixed(1)}`;
}

/** Lower is better for error/latency KPIs. */
export function higherIsBetter(key: string): boolean {
  return !(key === 'abs_horizontal_error_deg' || key === 'time_to_align_ms');
}

export function rawRate(rate: RateInterval | null | undefined): number | null {
  const n = rate?.known ?? rate?.n ?? 0;
  if (!rate || n === 0) return null;
  return rate.successes !== undefined ? rate.successes / n : rate.raw ?? rate.mean;
}

export function verticalDeg(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return Math.abs(value) < 0.05 ? '0.0°' : `${Math.abs(value).toFixed(1)}° ${value > 0 ? 'high' : 'low'}`;
}

export function fightRange(e: Pick<EngagementSummary, 'distanceM' | 'distanceSource' | 'distanceKind'>): string {
  if (e.distanceM == null || !Number.isFinite(e.distanceM)) return 'Distance not recorded';
  const nearby = e.distanceSource === 'nearby_shared' || e.distanceSource === 'nearby_killer_pose';
  return `${nearby ? '≈' : ''}${num(e.distanceM, 1, ' m')}${e.distanceKind === 'planar' ? ' on map' : ''}`;
}

export function headshotCoverage(sample: { n: number; known?: number; total?: number } | null | undefined): string | null {
  if (sample?.known == null) return null;
  const total = sample.total ?? sample.n;
  if (sample.known >= total) return null;
  return `${sample.known} of ${total} ${total === 1 ? 'kill had' : 'kills had'} a decoded headshot flag`;
}

export function weightedTrend(points: TrendPoint[]): number | null {
  let total = 0;
  let n = 0;
  for (const point of points) {
    if (point.value == null) continue;
    total += point.value * point.n;
    n += point.n;
  }
  return n > 0 ? total / n : null;
}

/** Keep an empty match slot empty; both the sparkline and chart use this fallback. */
export function matchRolling(points: TrendPoint[]): (number | null)[] {
  return points.map((point, i) => point.value === null ? null : weightedTrend(points.slice(Math.max(0, i - 2), i + 1)));
}

export function dateLabel(iso: string | null | undefined, withTime = false): string {
  if (!iso) return 'Unknown date';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (!withTime) return day;
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

export function relativeDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function outcomeLabel(outcome: string): string {
  if (outcome === 'won') return 'Won';
  if (outcome === 'lost') return 'Lost';
  if (outcome === 'traded') return 'Traded';
  return 'No kill';
}

export function elevationLabel(value: string | null | undefined): string {
  if (value === 'above') return 'Enemy below you';
  if (value === 'below') return 'Enemy above you';
  if (value === 'same floor') return 'Same floor';
  return 'Elevation unknown';
}

/** Short label for elevation chips: from the player's point of view. */
export function elevationShort(value: string | null | undefined): string {
  if (value === 'above') return 'You above';
  if (value === 'below') return 'You below';
  if (value === 'same floor') return 'Same floor';
  return '—';
}

export function motionLabel(value: string | null | undefined): string {
  if (value === 'moving') return 'Moving';
  if (value === 'slow') return 'Slow';
  if (value === 'planted') return 'Planted';
  return '—';
}

export const DISTANCE_BANDS = ['0-5 m', '5-10 m', '10-20 m', '20-40 m', '40+ m'] as const;

/** Near-to-far order; unknown values sort last instead of being dropped. */
export function distanceBandOrder(value: string | null | undefined): number {
  const index = DISTANCE_BANDS.indexOf((value ?? '') as (typeof DISTANCE_BANDS)[number]);
  return index < 0 ? DISTANCE_BANDS.length : index;
}

export function prettyGroupValue(key: string, value: string | null, mapName?: string): string {
  if (!value?.trim()) return 'Unknown';
  if (key === 'map') return mapLabel(value, mapName);
  if (key === 'elevation_rel') return elevationShort(value);
  if (key === 'motion') return motionLabel(value);
  if (key === 'role') return value.replace(/_/g, ' ');
  return value;
}
