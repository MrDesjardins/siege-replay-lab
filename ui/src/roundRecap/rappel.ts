// Inferred rappel pose.
//
// The replay decodes a slow, near-vertical descent next to geometry but does
// not decode a rappel or an inverted pawn flag. This module only classifies a
// recorded run as "Rappelling (inferred)" from motion and height; it never
// claims the player was upside down. Keep every threshold here named and
// documented so the heuristic can be checked against footage later.
import { blueprintStairs, stairTread, type BlueprintStair } from '../aim/theater/mapSurfaces.ts';
import type { Map3D } from '../aim/types';

/** Any replay row with at least t/x/y/z: native tuples and typed Aim tracks. */
export type RappelSample = readonly (number | boolean | string | null | undefined)[];

export const RAPPEL = {
  /** A run of samples this long is considered a sustained pose. */
  minRunSeconds: 1.5,
  /** Fastest horizontal movement still treated as holding station. */
  maxHorizontalSpeed: 0.3,
  /** How far above a floor base the body must sit. */
  minAboveBase: 1.8,
  /** Vertical travel that qualifies without extra height. */
  minVerticalMetres: 0.5,
  /** Nearest wall/footprint edge distance, when geometry is available. */
  maxWallDistance: 1.0,
  /** Never classify a run across a real decoding gap. */
  maxSampleSpanSeconds: 1.5,
  /** Recorded height must agree with the schematic tread to veto a run. */
  maxTreadHeightDelta: 0.4,
} as const;

export const RAPPEL_LABEL = 'Rappelling (inferred)' as const;

export interface RappelFloorBand {
  name?: string;
  zMin: number;
  zMax: number;
  /** The floor's walkable base when known; defaults to zMin. */
  base?: number;
}

export interface RappelWall {
  a: readonly [number, number];
  b: readonly [number, number];
}

export interface RappelContext {
  floors?: RappelFloorBand[];
  walls?: RappelWall[];
  stairs?: readonly BlueprintStair[];
}

export function mapRappelContext(map: Map3D): RappelContext {
  return {
    floors: map.floors.map(floor => ({ name: floor.name, zMin: floor.zBand?.[0] ?? floor.zBase,
      zMax: floor.zBand?.[1] ?? floor.zBase + 4, base: floor.zBase })),
    walls: map.floors.flatMap(floor => floor.walls),
    stairs: blueprintStairs(map),
  };
}

export interface RappelReading {
  label: typeof RAPPEL_LABEL;
  since: number;
  until: number;
  point: [number, number, number];
  /** Nearest wall/footprint edge distance, or null when no geometry was supplied. */
  wallDistance: number | null;
  /** Which part of the rule qualified the run. */
  basis: 'height' | 'vertical';
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function floorBase(bands: RappelFloorBand[] | undefined, z: number): number {
  let best: RappelFloorBand | null = null;
  for (const band of bands ?? []) {
    if (!finite(band.zMin) || !finite(band.zMax) || band.zMin > z) continue;
    if (band.zMax < z) continue;
    if (!best || band.zMin > best.zMin) best = band;
  }
  if (!best) {
    for (const band of bands ?? []) {
      if (!finite(band.zMin) || band.zMin > z) continue;
      if (!best || band.zMin > best.zMin) best = band;
    }
  }
  if (!best) return z;
  return finite(best.base) ? best.base : best.zMin;
}

export function pointToSegmentDistance(x: number, y: number, wall: RappelWall): number {
  const [ax, ay] = wall.a;
  const [bx, by] = wall.b;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq <= 1e-9) return Math.hypot(x - ax, y - ay);
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSq));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

export function nearestWallDistance(x: number, y: number, walls: readonly RappelWall[] | undefined): number | null {
  if (!walls?.length) return null;
  let best = Infinity;
  for (const wall of walls) {
    const d = pointToSegmentDistance(x, y, wall);
    if (d < best) best = d;
  }
  return Number.isFinite(best) ? best : null;
}

interface Run {
  from: number;
  to: number;
  minZ: number;
  maxZ: number;
  mid: [number, number, number];
}

function num(row: RappelSample, index: number): number {
  const value = (row as readonly (number | boolean | string | null | undefined)[])[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN;
}

function runs(track: RappelSample[]): Run[] {
  const out: Run[] = [];
  let current: RappelSample[] = [];
  const flush = () => {
    if (current.length >= 2 && num(current[current.length - 1], 0) - num(current[0], 0) >= RAPPEL.minRunSeconds) {
      const zs = current.map((row) => num(row, 3));
      const midRow = current[Math.floor(current.length / 2)];
      out.push({
        from: num(current[0], 0), to: num(current[current.length - 1], 0),
        minZ: Math.min(...zs), maxZ: Math.max(...zs),
        mid: [num(midRow, 1), num(midRow, 2), num(midRow, 3)],
      });
    }
    current = [];
  };
  for (const row of track) {
    if ([0, 1, 2, 3].some((index) => !Number.isFinite(num(row, index)))) { flush(); continue; }
    // A held pose is not evidence that the player stayed there.
    if (row[5] === 'held' || row[6] === 'held') { flush(); continue; }
    const previous = current[current.length - 1];
    if (!previous) { current = [row]; continue; }
    const dt = num(row, 0) - num(previous, 0);
    // A real decoding gap is not a motion run even when both ends are still.
    if (!(dt > 0) || dt > RAPPEL.maxSampleSpanSeconds) { flush(); current = [row]; continue; }
    const horizontal = Math.hypot(num(row, 1) - num(previous, 1), num(row, 2) - num(previous, 2)) / dt;
    if (horizontal > RAPPEL.maxHorizontalSpeed) { flush(); current = [row]; continue; }
    current.push(row);
  }
  flush();
  return out;
}

/** The inferred rappel containing `time`, from recorded samples only. */
export function inferRappelAt(
  track: RappelSample[] | undefined,
  time: number,
  context: RappelContext = {},
  side?: string | null,
): RappelReading | null {
  if (side === 'Defense' || !Array.isArray(track) || !Number.isFinite(time)) return null;
  for (const run of runs(track)) {
    // The label may follow the run by up to one decoding gap; the last
    // recorded samples still place the body on the wall at the elimination.
    if (time < run.from - 1e-9 || time > run.to + RAPPEL.maxSampleSpanSeconds) continue;
    const base = floorBase(context.floors, run.maxZ);
    const high = run.maxZ >= base + RAPPEL.minAboveBase;
    const vertical = run.maxZ - run.minZ >= RAPPEL.minVerticalMetres;
    if (!high && !vertical) continue;
    const [x, y, z] = run.mid;
    if (context.stairs?.some(stair => {
      const tread = stairTread(stair, x, y);
      return tread !== null && Math.abs(z - tread) <= RAPPEL.maxTreadHeightDelta;
    })) continue;
    const wallDistance = nearestWallDistance(run.mid[0], run.mid[1], context.walls);
    if (context.walls?.length && wallDistance !== null && wallDistance > RAPPEL.maxWallDistance) continue;
    return {
      label: RAPPEL_LABEL,
      since: run.from,
      until: run.to,
      point: run.mid,
      wallDistance,
      basis: high ? 'height' : 'vertical',
    };
  }
  return null;
}
