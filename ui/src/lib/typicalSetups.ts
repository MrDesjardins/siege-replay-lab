/**
 * Typical setups: gadget records seen per map across the saved replays
 * (`GET /api/setups`, docs/TYPICAL_SETUPS.md). Pure helpers for the
 * page; nothing here names a gadget kind with certainty or recommends a setup.
 */
import { gadgetIcon } from './gadgetIcons.ts';

export type SetupSide = 'attack' | 'defense' | null;
export type SetupPhase = 'prep' | 'action';

export interface SetupPoint {
  /** Index of the real round in this response. */
  round: number;
  /** Index of the real match in this response. */
  match: number;
  label: string;
  operator: string;
  side: SetupSide;
  /** `header role` when the operator comes from the header role, not the parser label. */
  basis?: string;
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

export interface SetupCounts {
  rounds: number;
  readRounds: number;
  unsupportedBuild: number;
  unreadable: number;
  matches: number;
}

export interface SetupsJob {
  state: 'idle' | 'running' | 'done';
  done: number;
  total: number;
  errors: { matchId: string; name: string; reason: string }[];
  errorCount?: number;
}

export interface SetupsOverview {
  schema: string;
  job: SetupsJob;
  limits: string[];
  maps: (SetupCounts & { slug: string; title: string; points: number; placements: number })[];
  matches: { total: number; analysed: number; pending: number; excluded: { matchId: string; name: string; reason: string }[] };
  rounds: SetupCounts & { unmapped: number };
  unidentified: { files: { matchId: string; name: string; file: string }[]; pending: number };
  excludedFiles: { matchId: string; name: string; file: string; reason: string }[];
}

export interface SetupsMap extends SetupCounts {
  schema: string;
  slug: string;
  title: string;
  limits: string[];
  /** Read rounds per bomb site, by the parser's site text. */
  sites: Record<string, number>;
  builds: Record<string, { rounds: number; readRounds: number; points: number }>;
  registration: 'fitted' | 'approximate' | null;
  floors: string[];
  points: SetupPoint[];
}

export interface SetupFilters {
  labels: ReadonlySet<string>; // empty = every label
  side: SetupSide | 'any';
  phase: SetupPhase | 'any';
  site: string | 'any';
  floor: string | null; // null = every floor, '' = off plan
  /** Also show thrown items, whose first position may be the thrower's hand. */
  thrown: boolean;
}

export const NO_FILTERS: SetupFilters = {
  labels: new Set(), side: 'any', phase: 'any', site: 'any', floor: null, thrown: false,
};

export const UNPLACED = '';

export const isPlacement = (label: string): boolean => Boolean(gadgetIcon(label).placement);

/** A point is on a floor only when it also has a sheet pixel; otherwise it is off plan. */
export function pointFloor(p: SetupPoint): string | null {
  return p.floor !== null && p.u !== null && p.v !== null ? p.floor : null;
}

export function filterPoints(points: readonly SetupPoint[], f: SetupFilters): SetupPoint[] {
  return points.filter(p =>
    (f.thrown || isPlacement(p.label))
    && (!f.labels.size || f.labels.has(p.label))
    && (f.side === 'any' || p.side === f.side)
    && (f.phase === 'any' || p.phase === f.phase)
    && (f.site === 'any' || p.site === f.site)
    && (f.floor === null || (pointFloor(p) ?? UNPLACED) === f.floor));
}

/** The floor to open on: the busiest one, else off plan when there are points, else the first floor. */
export function defaultFloor(points: readonly SetupPoint[], floors: readonly string[]): string {
  let best: string | null = null;
  let bestCount = 0;
  for (const name of floors) {
    const count = points.filter(p => pointFloor(p) === name).length;
    if (count > bestCount) { best = name; bestCount = count; }
  }
  if (best !== null) return best;
  return points.length || !floors.length ? UNPLACED : floors[0];
}

export interface Spot {
  key: string;
  floor: string | null;
  u: number | null;
  v: number | null;
  count: number;
  /** Distinct real rounds and matches with something in this cell. */
  rounds: number;
  matches: number;
  /** The label seen in the most rounds here, and that number of rounds. */
  label: string;
  labelRounds: number;
  /** Distinct rounds per label; a cell can hold more than one. */
  labels: Record<string, number>;
  operators: Record<string, number>;
  points: SetupPoint[];
}

const tally = (values: readonly string[]) => {
  const out: Record<string, number> = {};
  for (const value of values) out[value] = (out[value] ?? 0) + 1;
  return out;
};

export const sortedCounts = (counts: Record<string, number>): [string, number][] =>
  Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** `Ace*` marks an operator taken from the header role, as elsewhere in the app. */
export const operatorText = (p: Pick<SetupPoint, 'operator' | 'basis'>): string =>
  p.basis === 'header role' ? `${p.operator} *` : p.operator;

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
  const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  return [...cells].map(([key, list]) => {
    const floor = pointFloor(list[0]);
    const labels = tally([...new Map(list.map(p => [`${p.round}|${p.label}`, p.label])).values()]);
    const [label, labelRounds] = sortedCounts(labels)[0];
    return {
      key, floor,
      u: floor === null ? null : mean(list.map(p => p.u as number)),
      v: floor === null ? null : mean(list.map(p => p.v as number)),
      count: list.length,
      rounds: new Set(list.map(p => p.round)).size,
      matches: new Set(list.map(p => p.match)).size,
      label, labelRounds, labels,
      operators: tally(list.map(operatorText)), points: list,
    };
  }).sort((a, b) => b.rounds - a.rounds || b.matches - a.matches || b.count - a.count || a.key.localeCompare(b.key));
}

export const isMixed = (spot: Pick<Spot, 'labels'>): boolean => Object.keys(spot.labels).length > 1;

/** A spot's count, never crediting one label with another label's rounds. */
export function spotText(spot: Pick<Spot, 'label' | 'labelRounds' | 'labels' | 'rounds'>, total: number): string {
  return isMixed(spot)
    ? `Mixed: ${spot.label} in ${spot.labelRounds}, any record in ${spot.rounds} of ${total} rounds`
    : `${spot.label} · ${spot.rounds} of ${total} rounds`;
}

export function labelCounts(points: readonly SetupPoint[], selected: ReadonlySet<string> = new Set()): [string, number][] {
  const counts = tally(points.map(p => p.label));
  for (const label of selected) counts[label] ??= 0;
  return sortedCounts(counts);
}

/** How many read rounds the current site filter leaves: the denominator of every count. */
export function readRounds(map: Pick<SetupsMap, 'readRounds' | 'sites'>, site: string | 'any'): number {
  return site === 'any' ? map.readRounds : map.sites[site] ?? 0;
}

const noun = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function sampleText(points: readonly SetupPoint[], rounds: number): string {
  const seen = new Set(points.map(p => p.round)).size;
  return `${noun(points.length, 'point')} in ${seen.toLocaleString('en-US')} of ${noun(rounds, 'read round')}`;
}

/** Everything the library holds that no count includes, in plain words. */
export function gapNotes(overview: SetupsOverview): string[] {
  const { rounds, unidentified, matches, excludedFiles } = overview;
  const notes: string[] = [];
  if (matches.pending) notes.push(`${noun(matches.pending, 'match', 'matches')} not analysed yet`);
  if (rounds.unsupportedBuild) notes.push(`${noun(rounds.unsupportedBuild, 'round')} on a game build with no gadget reader`);
  if (rounds.unreadable) notes.push(`${noun(rounds.unreadable, 'round')} with no usable clock or records`);
  if (rounds.unmapped) notes.push(`${noun(rounds.unmapped, 'round')} on an unrecognised map`);
  if (unidentified.files.length) notes.push(`${noun(unidentified.files.length, 'recording')} not identified, so counted nowhere`);
  if (matches.excluded.length) notes.push(`${noun(matches.excluded.length, 'match folder')} left out`);
  if (excludedFiles.length) notes.push(`${noun(excludedFiles.length, 'file')} left out or counted once`);
  return notes;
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

/**
 * One request at a time for a polled value. A `load` while one is in flight does nothing, so a slow answer is
 * applied rather than overtaken; `load(true)` replaces it, and `cancel` drops it.
 */
export function singleFlight<T>(
  request: () => Promise<T>, apply: (value: T) => void, fail: (failure: unknown) => void,
) {
  let latest = 0;
  let pending = false;
  return {
    async load(force = false): Promise<void> {
      if (pending && !force) return;
      const ticket = ++latest;
      pending = true;
      try {
        const value = await request();
        if (ticket === latest) apply(value);
      } catch (failure) {
        if (ticket === latest) fail(failure);
      } finally {
        if (ticket === latest) pending = false;
      }
    },
    cancel(): void {
      latest += 1;
      pending = false;
    },
  };
}
