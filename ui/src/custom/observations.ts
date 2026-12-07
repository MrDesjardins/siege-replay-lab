export type Point = [number, number, number];
export type Position = [tick: number, ...point: Point];
export type Pitch = [tick: number, degrees: number];
export type ActorKind = 'operator' | 'gadget';
export type Actor = { id: string; kind: ActorKind; positions: Position[]; pitch: Pitch[] };
export type Inspection = {
  round: number;
  ticks: [number, number];
  floorMap: string | null;
  actors: Actor[];
  timebase: 'raw_ticks';
};

// The three Lair controls usually emit positions and moving pitch in 8-tick bursts.
// These display gates are in raw ticks only; they do not establish a time fit.
export const POSITION_GAP = 16;
export const PITCH_GAP = 16;
export const NEAR_TICKS = 4;

/** Lower bound on sorted, unique observations. */
function lowerBound(rows: readonly [number, ...number[]][], tick: number) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid][0] < tick) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function observedAt<T extends [number, ...number[]]>(rows: readonly T[], tick: number, gap: number): T | null {
  const i = lowerBound(rows, tick);
  const left = rows[i - 1], right = rows[i];
  if (right?.[0] === tick) return right;
  // No carry across sparse gaps or outside the recorded interval. For a dense
  // interval, return one actual row, with its own tick, never a synthetic pose.
  if (!left || !right || right[0] - left[0] > gap) return null;
  const a = tick - left[0], b = right[0] - tick;
  return Math.min(a, b) <= NEAR_TICKS ? (a <= b ? left : right) : null;
}

export function splitRuns<T extends [number, ...number[]]>(rows: readonly T[], gap: number): T[][] {
  const runs: T[][] = [];
  let run: T[] | undefined;
  for (const row of rows) {
    if (!run || row[0] - run[run.length - 1][0] > gap) {
      run = [];
      runs.push(run);
    }
    run.push(row);
  }
  return runs;
}

export function sampleStep(ticks: readonly number[], tick: number, dir: -1 | 1): number | null {
  // Ticks are integers. From an exact sample, forward means strictly later.
  let lo = 0, hi = ticks.length;
  const target = dir === 1 ? tick + 1 : tick;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ticks[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return ticks[dir === 1 ? lo : lo - 1] ?? null;
}

export function samplePoint(row: Position): Point {
  return [row[1], row[2], row[3]];
}

/** Observed horizontal travel in contiguous gadget bursts, not camera phases. */
export function gadgetMotion(rows: Position[]) {
  return splitRuns(rows, POSITION_GAP).flatMap(run => {
    let metres = 0;
    for (let i = 1; i < run.length; i++) {
      metres += Math.hypot(run[i][1] - run[i - 1][1], run[i][2] - run[i - 1][2]);
    }
    return metres >= 0.5 ? [{ first: run[0][0], last: run[run.length - 1][0], metres }] : [];
  }).sort((a, b) => b.metres - a.metres).slice(0, 6);
}
