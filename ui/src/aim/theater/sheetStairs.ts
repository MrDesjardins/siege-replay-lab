/**
 * Stair runs the official sheets print (`research/map3d/review/stairs.json`), as flat tread
 * marks for the 2D plan. The print gives no height and no climb direction, so these have no
 * arrow and stay out of 3D, holes and player support. The spacing is a symbol, not a step count.
 */
import type { Map3D, Map3DFloor, Vec2 } from '../types';
import { sheetProjector } from './details/projection.ts';
import { blueprintStairs, type BlueprintStair } from './mapSurfaces.ts';
import { SHEET_STAIRS } from './sheetReviewStairs.ts';

export type Tread = [Vec2, Vec2];

/** A run with this share of its marks this close to a mined flight is that flight. */
export const SAME_FLIGHT = { reachM: 1.2, share: .34 } as const;

/** Marks across one run, both ends included, about `step` sheet pixels apart. */
export function treadMarks(path: readonly (readonly [number, number])[], width: number, step: number): Tread[] {
  const parts = path.slice(1).map((to, i) => {
    const from = path[i], length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return { from, to, length };
  }).filter(part => part.length > 0);
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  if (!total || !(step > 0)) return [];
  const count = Math.max(1, Math.round(total / step));
  return Array.from({ length: count + 1 }, (_, i): Tread => {
    let left = total * i / count, at = 0;
    while (at < parts.length - 1 && left > parts[at].length) left -= parts[at++].length;
    const { from, to, length } = parts[at];
    const ux = (to[0] - from[0]) / length, uy = (to[1] - from[1]) / length;
    const x = from[0] + ux * left, y = from[1] + uy * left, half = width / 2;
    return [[x + uy * half, y - ux * half], [x - uy * half, y + ux * half]];
  });
}

/** How much of a run lies along a mined flight, in world units. */
export function minedShare(treads: Tread[], flight: Pick<BlueprintStair, 'columns'>, reach: number): number {
  const near = treads.filter(([a, b]) => {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    return flight.columns.some(column => Math.hypot(column.x - x, column.y - y) <= reach);
  });
  return treads.length ? near.length / treads.length : 0;
}

/**
 * Printed runs to draw on `map.floors[index]`, each a list of treads in plan world units.
 * A run that a mined flight from or to this floor already draws is left to that flight.
 * `metre` is world units per real metre.
 */
export function printedStairs(map: Map3D, index: number, metre = 1): Tread[][] {
  const floor: Map3DFloor | undefined = map.floors[index];
  const runs = floor && SHEET_STAIRS[`${map.map}:${floor.sheet}`];
  if (!runs || floor.image !== `/blueprints/${map.map}-${floor.sheet}.jpg` || !floor.imageCorners) return [];
  const world = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  const [tl, tr] = floor.imageCorners;
  const pixel = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) / 1600;
  if (!world || !pixel) return [];
  const mined = blueprintStairs(map).filter(flight => flight.drawFlight && (flight.from === index || flight.to === index));
  return runs.map(({ path, width }) => treadMarks(path, width, .45 * metre / pixel).map(([a, b]): Tread => [world(a), world(b)]))
    .filter(treads => !mined.some(flight => minedShare(treads, flight, SAME_FLIGHT.reachM * metre) >= SAME_FLIGHT.share));
}
