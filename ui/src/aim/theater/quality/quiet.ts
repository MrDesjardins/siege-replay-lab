/**
 * What a Detailed view leaves out or draws quietly. Display only: every mesh the published
 * view ray tests keeps its geometry and its material flags.
 */
import type { Vec2 } from '../../types';
import type { BlueprintStair } from '../mapSurfaces.ts';
import type { PropRecord } from './pack.ts';

/** How near an outline a stair cell still counts as on the floor, in metres. */
const REACH = .5;

function distance([px, py]: Vec2, polygon: Vec2[]) {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j]!, dx = polygon[i]![0] - ax, dy = polygon[i]![1] - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return best;
}

function inside([x, y]: Vec2, polygon: Vec2[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i]!, [bx, by] = polygon[j]!;
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) hit = !hit;
  }
  return hit;
}

/**
 * For a mined flight that meets the floor at `floorZ`: the cells to leave unpainted, or null
 * to draw it all. A flight leads into the floor when at least half of its cells at that
 * level stand on or within REACH of the outlines; otherwise only its cells inside them are drawn.
 */
export function strayCells(stair: BlueprintStair, floorZ: number, outlines: Vec2[][]): ((x: number, y: number) => boolean) | null {
  if (!stair.columns.length) return null;
  const within = (x: number, y: number) => outlines.some(polygon => inside([x, y], polygon));
  const on = (x: number, y: number) => within(x, y) || outlines.some(polygon => distance([x, y], polygon) < REACH);
  const gap = (column: BlueprintStair['columns'][number]) => Math.abs(column.top - floorZ);
  const nearest = stair.columns.reduce((best, column) => Math.min(best, gap(column)), Infinity);
  const meeting = stair.columns.filter(column => gap(column) < nearest + stair.rise * 1.5);
  return meeting.filter(column => on(column.x, column.y)).length * 2 >= meeting.length ? null : (x, y) => !within(x, y);
}

/**
 * A hung lamp with a round, caged or branched body. Cutaway views have no ceiling, so it reads as a
 * disc floating in the room: it is not drawn, and the pack's light pool stays. Strip
 * fittings (`ceilingLamp` variant 1) are kept.
 */
export const pendant = (record: Pick<PropRecord, 'kind' | 'mount' | 'variant'>) =>
  record.mount === 'ceiling' && (record.kind === 'hangingLamp' || record.kind === 'chandelier'
    || record.kind === 'ceilingLamp' && (record.variant ?? 0) % 3 !== 1);
