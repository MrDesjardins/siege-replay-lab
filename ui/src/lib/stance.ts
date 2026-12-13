/**
 * Candidate stance from the build-10050079 pawn-record extension, plus an
 * optional annotation-supplied stance.
 *
 * The extractor keeps raw snapshot ticks always and elapsed transitions only
 * when its conservative clock check passes. This resolver is the single reader
 * for 2D, 3D, Aim, Recap, Custom and annotation surfaces. It never invents an
 * initial stance or interpolates between transitions. A recorded state is held,
 * however long, until the next transition, an explicit `null` or death. The
 * extractor (research/native/extract.py `stance_tracks`) writes those `null`
 * boundaries for unsupported or conflicting samples and for breaks in snapshot
 * coverage; a gap in one player's position track alone does not end the hold.
 */

export type Stance = 'standing' | 'crouched' | 'prone';
export type StanceValue = 0 | 1 | 2;
/** `[time, value]` in either elapsed seconds or raw snapshot ticks; null = unknown boundary. */
export type StanceTransition = [number, number | null];

export interface StanceReading {
  stance: Stance;
  label: string;
  value: StanceValue;
  /** Time of the transition that produced this state. */
  t: number;
  ageS: number;
  /** This channel is a candidate field unless it came from an annotation. */
  candidate: boolean;
  /** Where the reading came from, so annotation evidence stays distinct. */
  source: 'candidate' | 'annotation';
  /** True when the value is inferred from an earlier transition, not observed exactly at t. */
  held: boolean;
  uncertainty: string;
}

export const STANCE_UNCERTAINTY =
  'Candidate stance from an observed 3806/3808 pawn-record extension on build 10050079. '
  + 'Initial stance, gaps between transitions, prep values and rendered-pose timing still need '
  + 'independently labeled footage. This is not eye height or proof of a pose.';

export const ANNOTATION_UNCERTAINTY =
  'Stance supplied by the encounter annotation, not decoded from the replay. It is shown only at '
  + 'its own recorded samples and is not interpolated or inferred between them.';

export const STANCE_LABEL: Record<Stance, string> = {
  standing: 'Standing',
  crouched: 'Crouched',
  prone: 'Prone',
};

export const STANCE_GLYPH: Record<Stance, string> = {
  standing: '\u2191',
  crouched: '\u2304',
  prone: '\u2014',
};

const STANCE_BY_VALUE: Record<StanceValue, Stance> = {
  0: 'standing',
  1: 'crouched',
  2: 'prone',
};

const STANCE_BY_NAME: Record<string, Stance> = {
  standing: 'standing',
  crouched: 'crouched',
  prone: 'prone',
};

/** Label/health anchor heights above recorded feet, in native metres. */
export const STANCE_ANCHOR_HEIGHT: Record<Stance, number> = {
  standing: 1.82,
  crouched: 1.22,
  prone: 0.62,
};

/** A strict numeric stance value: booleans, strings and fractions are rejected. */
export function stanceValue(value: unknown): StanceValue | null {
  return typeof value === 'number' && Number.isInteger(value) && (value === 0 || value === 1 || value === 2)
    ? value as StanceValue
    : null;
}

function normalizeMs(t: number): number {
  return Math.round(t * 1000) / 1000;
}

const CLEANED = new WeakMap<readonly StanceTransition[], readonly StanceTransition[]>();

/**
 * Sort, drop malformed rows, and collapse repeated states. Conflicting values at
 * one time become an explicit unknown boundary, so input order cannot decide.
 */
export function cleanStance(rows: readonly StanceTransition[] | null | undefined): readonly StanceTransition[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const cached = CLEANED.get(rows);
  if (cached) return cached;
  const byTime = new Map<number, number | null>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const rawT = row[0];
    if (typeof rawT !== 'number' || !Number.isFinite(rawT)) continue;
    const t = normalizeMs(rawT);
    let value: number | null | undefined;
    if (row[1] === null) value = null;
    else value = stanceValue(row[1]) ?? undefined;
    if (value === undefined) continue;
    if (byTime.has(t) && byTime.get(t) !== value) byTime.set(t, null);
    else if (!byTime.has(t)) byTime.set(t, value);
  }
  const out: StanceTransition[] = [];
  const sentinel = Symbol('none');
  let previous: number | null | typeof sentinel = sentinel;
  for (const t of [...byTime.keys()].sort((a, b) => a - b)) {
    const value = byTime.get(t)!;
    if (value === previous) continue;
    previous = value;
    out.push([t, value]);
  }
  CLEANED.set(rows, out);
  return out;
}

/** Value of an explicit row (used to read a boundary without resolving a stance). */
function rowValue(value: number | null | undefined): StanceValue | null {
  return value == null ? null : stanceValue(value);
}

/**
 * The recorded state at `t`. Unknown before the first transition, at an explicit
 * boundary, or at/after `deathT` (a body rule shared by every surface).
 */
export function stanceAt(
  rows: readonly StanceTransition[] | null | undefined,
  t: number,
  deathT: number | null = null,
): StanceReading | null {
  if (typeof t !== 'number' || !Number.isFinite(t)) return null;
  const at = normalizeMs(t);
  if (deathT != null && Number.isFinite(deathT) && at >= normalizeMs(deathT)) return null;
  const clean = cleanStance(rows);
  if (!clean.length || at < clean[0][0]) return null;
  let lo = 0;
  let hi = clean.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (clean[mid][0] <= at) { found = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  const [rowT, rawValue] = clean[found];
  const value = rowValue(rawValue);
  if (value === null) return null;
  const stance = STANCE_BY_VALUE[value];
  return {
    stance,
    label: STANCE_LABEL[stance],
    value,
    t: rowT,
    ageS: Math.max(0, at - rowT),
    held: at > rowT,
    candidate: true,
    source: 'candidate',
    uncertainty: STANCE_UNCERTAINTY,
  };
}

/** Gate a decoded track: an explicit `clockValidated: false` is never used. */
export function timedStance(
  track: { timed?: readonly StanceTransition[] | null; clockValidated?: boolean } | null | undefined,
): readonly StanceTransition[] {
  if (!track || track.clockValidated === false || !Array.isArray(track.timed)) return [];
  return track.timed;
}

/** A numeric candidate value already resolved at a published time. */
export function candidateStance(value: unknown, t?: number | null, observedT?: number): StanceReading | null {
  const parsed = stanceValue(value);
  if (parsed === null || t == null || observedT == null || observedT > t) return null;
  return stanceAt([[observedT, parsed]], t);
}

/** A value already attached to an annotation sample; unknown is not guessed. */
export function stanceFromValue(value: unknown, t = Number.NaN): StanceReading | null {
  let stance: Stance | null = null;
  if (typeof value === 'string') stance = STANCE_BY_NAME[value.trim().toLowerCase()] ?? null;
  else {
    const parsed = stanceValue(value);
    if (parsed !== null) stance = STANCE_BY_VALUE[parsed];
  }
  if (stance === null) return null;
  return {
    stance,
    label: STANCE_LABEL[stance],
    value: stance === 'standing' ? 0 : stance === 'crouched' ? 1 : 2,
    t,
    ageS: 0,
    held: false,
    candidate: false,
    source: 'annotation',
    uncertainty: ANNOTATION_UNCERTAINTY,
  };
}

export function stanceText(reading: StanceReading | null | undefined): string {
  if (!reading) return 'Stance unknown';
  const source = reading.source === 'annotation' ? 'annotation' : 'candidate';
  return `${reading.label} · ${source}${reading.held ? ' · held' : ''}`;
}

/** Visual orientation only. A prone body can reuse its last recorded heading
 * during the same stance run without treating it as current aim evidence. */
export function bodyHeading(
  current: number | null | undefined, stance: StanceReading | null, time: number,
  samples: readonly (readonly [number, ...unknown[]])[] | undefined, column: 1 | 4,
  seedLookback: number,
): number | null {
  if (typeof current === 'number' && Number.isFinite(current)) return current;
  if (stance?.stance !== 'prone' || !samples?.length) return null;
  let lo = 0, hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid][0] <= time) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo - 1; i >= 0 && samples[i][0] >= stance.t - seedLookback; i--) {
    const value = samples[i][column];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

export function stanceTitle(reading: StanceReading | null | undefined, timebase: 'elapsed' | 'raw_ticks' = 'elapsed'): string {
  if (!reading) return 'No stance evidence for this player at this time.';
  const source = reading.source === 'annotation' ? 'annotation' : 'candidate';
  const age = timebase === 'raw_ticks' ? `${reading.ageS} raw ticks` : `${reading.ageS.toFixed(1)} s`;
  const held = reading.held ? `, inferred/held ${age} after the last recorded change` : '';
  return `${reading.label} (${source} stance${held}). ${reading.uncertainty}`;
}
