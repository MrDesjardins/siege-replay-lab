/**
 * Typical setups: tentative gadget observations pooled from public league
 * rounds (`GET /api/setups`). Pure helpers for the page; nothing here names a
 * gadget kind with certainty or recommends a setup.
 */
export type SetupSide = 'attack' | 'defense' | null;
export type SetupPhase = 'prep' | 'action';

export interface SetupPoint {
  round: number;
  label: string;
  operator: string;
  side: SetupSide;
  site: string | null;
  phase: SetupPhase;
  t: number;
  x: number;
  y: number;
  z: number;
  floor: string | null;
  /** Sheet pixels (1600 × 900); null when no registered floor holds the point. */
  u: number | null;
  v: number | null;
}

export interface SetupsIndex {
  schema: string;
  status: 'ready' | 'stale' | 'unavailable';
  code?: string;
  reason?: string;
  builtAt?: string;
  source?: string;
  limits: string[];
  cellMetres?: number;
  totals?: { attempted: number; rounds: number; failed: number; duplicate: number; points: number };
  failures?: Record<string, number>;
  maps: { slug: string; title: string; rounds: number; timedRounds: number; roundsWithPoints: number; points: number }[];
}

export interface SetupBuildCoverage {
  rounds: number;
  timedRounds: number;
  roundsWithPoints: number;
  points: number;
}

export interface SetupsMap {
  schema: string;
  status: 'ready' | 'stale' | 'unavailable';
  code?: string;
  reason?: string;
  builtAt?: string;
  source?: string;
  limits: string[];
  cellMetres?: number;
  totals?: { attempted: number; rounds: number; failed: number; duplicate: number; points: number };
  failures?: Record<string, number>;
  slug: string;
  title: string;
  rounds?: number;
  timedRounds?: number;
  roundsWithPoints?: number;
  sites?: Record<string, number>;
  sides?: Record<string, number>;
  builds?: Record<string, SetupBuildCoverage>;
  floors?: string[];
  points?: SetupPoint[];
}

export interface SetupFilters {
  labels: ReadonlySet<string>; // empty = every label
  side: SetupSide | 'any';
  phase: SetupPhase | 'any';
  site: string | 'any';
  floor: string | null; // null = every floor, '' = unplaced
}

export const NO_FILTERS: SetupFilters = { labels: new Set(), side: 'any', phase: 'any', site: 'any', floor: null };

export const UNPLACED = '';

/** A point is on a floor only when it also has a sheet pixel; otherwise it is Off plan. */
export function pointFloor(p: SetupPoint): string | null {
  return p.floor !== null && p.u !== null && p.v !== null ? p.floor : null;
}

export function isOffPlan(p: SetupPoint): boolean {
  return pointFloor(p) === null;
}

/** The floor to open on: busiest registered floor with points, else Off plan when points exist. */
export function defaultFloor(points: readonly SetupPoint[], floors: readonly string[]): string | null {
  const counts = new Map<string, number>(floors.map(name => [name, 0]));
  let offPlan = 0;
  for (const p of points) {
    const name = pointFloor(p);
    if (name !== null && counts.has(name)) counts.set(name, (counts.get(name) ?? 0) + 1);
    else offPlan++;
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const name of floors) {
    const count = counts.get(name) ?? 0;
    if (count > bestCount) { best = name; bestCount = count; }
  }
  return best ?? (offPlan > 0 ? UNPLACED : null);
}

export function filterPoints(points: readonly SetupPoint[], f: SetupFilters): SetupPoint[] {
  return points.filter(p =>
    (!f.labels.size || f.labels.has(p.label))
    && (f.side === 'any' || p.side === f.side)
    && (f.phase === 'any' || p.phase === f.phase)
    && (f.site === 'any' || p.site === f.site)
    && (f.floor === null || (pointFloor(p) ?? UNPLACED) === f.floor));
}

export interface Spot {
  key: string;
  floor: string | null;
  x: number;
  y: number;
  u: number | null;
  v: number | null;
  count: number;
  /** Distinct round files. A restart or a second recording of one match still counts as a file. */
  rounds: number;
  label: string;
  labels: Record<string, number>;
  operators: Record<string, number>;
  points: SetupPoint[];
}

const top = (counts: Record<string, number>) =>
  Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '';

/**
 * Group points into grid cells of `cell` metres on each floor and rank them by
 * the number of distinct rounds that put something there. A cell is a reading
 * aid: two neighbouring cells can be one spot.
 */
export function spots(points: readonly SetupPoint[], cell = 2): Spot[] {
  const cells = new Map<string, SetupPoint[]>();
  for (const p of points) {
    const key = `${pointFloor(p) ?? UNPLACED}|${Math.floor(p.x / cell)}|${Math.floor(p.y / cell)}`;
    const list = cells.get(key);
    if (list) list.push(p); else cells.set(key, [p]);
  }
  const out: Spot[] = [];
  for (const [key, list] of cells) {
    const labels: Record<string, number> = {}, operators: Record<string, number> = {};
    for (const p of list) {
      labels[p.label] = (labels[p.label] ?? 0) + 1;
      operators[p.operator] = (operators[p.operator] ?? 0) + 1;
    }
    const placed = list.filter(p => pointFloor(p) !== null);
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    out.push({
      key, floor: pointFloor(list[0]), x: mean(list.map(p => p.x)), y: mean(list.map(p => p.y)),
      u: placed.length ? mean(placed.map(p => p.u as number)) : null,
      v: placed.length ? mean(placed.map(p => p.v as number)) : null,
      count: list.length, rounds: new Set(list.map(p => p.round)).size,
      label: top(labels), labels, operators, points: list,
    });
  }
  return out.sort((a, b) => b.rounds - a.rounds || b.count - a.count || a.key.localeCompare(b.key));
}

export function labelCounts(points: readonly SetupPoint[], selected: ReadonlySet<string> = new Set()): [string, number][] {
  const counts = Object.fromEntries([...selected].map(label => [label, 0]));
  for (const p of points) counts[p.label] = (counts[p.label] ?? 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const sortedCounts = (counts: Record<string, number>): [string, number][] =>
  Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** Observation counts grouped by side; missing or conflicting sides stay `unknown`. */
export function sideCounts(points: readonly SetupPoint[]): [string, number][] {
  const counts: Record<string, number> = {};
  for (const p of points) {
    const key = p.side ?? 'unknown';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return sortedCounts(counts);
}

/** Observation counts grouped by bomb site; a missing site stays `unknown`. */
export function siteCounts(points: readonly SetupPoint[]): [string, number][] {
  const counts: Record<string, number> = {};
  for (const p of points) {
    const key = p.site ?? 'unknown';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return sortedCounts(counts);
}

/** "37 observations in 21 of 53 round files": the denominator is every file read for the map. */
export function sampleText(points: readonly SetupPoint[], rounds: number | undefined): string {
  const files = new Set(points.map(p => p.round)).size;
  const noun = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  return `${noun(points.length, 'observation', 'observations')} in ${files.toLocaleString('en-US')}`
    + (rounds ? ` of ${noun(rounds, 'round file', 'round files')}` : ' round files');
}

export const SETUPS_HREF = '#setups';

export function isSetupsHash(hash: string): boolean {
  return /^#setups(?:[/?]|$)/.test(hash);
}

/** `#setups?map=villa` */
export function setupsHref(map?: string | null): string {
  return map ? `${SETUPS_HREF}?map=${encodeURIComponent(map)}` : SETUPS_HREF;
}

export function parseSetupsHash(hash: string): { map: string | null } {
  const query = hash.indexOf('?');
  const params = new URLSearchParams(query < 0 ? '' : hash.slice(query + 1));
  const map = params.get('map');
  return { map: map && /^[a-z0-9-]{1,40}$/.test(map) ? map : null };
}
