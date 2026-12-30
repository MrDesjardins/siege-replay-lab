/**
 * The order a floor's furnishings appear in. The first step is everything the floor cannot be
 * shown without, so walls, stairs and lights never change in a later one; then large pieces,
 * then small ones. Records that stand in for the same published piece arrive together.
 */
import type { Projector } from '../details/projection.ts';
import type { Vec2 } from '../../types';
import type { FloorPack, PropRecord } from './pack.ts';
import { placeProp } from './props/build.ts';

/** A piece is large from this footprint (square metres) or this height (metres). */
const LARGE_AREA = .6, LARGE_HEIGHT = 1.4;

const box = (points: Vec2[]) => {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
};

/** `data` is the floor as drawn; `records` those of its props that will be built. Always three lists. */
export function propStages(data: FloorPack, records: PropRecord[], project: Projector): [PropRecord[], PropRecord[], PropRecord[]] {
  // A record that hides published walls, or draws stair cells the floor stops painting.
  const walls = new Set(data.phantomWalls.map(wall => wall.prop));
  const stairs = (data.modelledStairs ?? []).map(box);
  const drawsStairs = ({ from, to, width }: PropRecord) => {
    const [x0, y0, x1, y1] = box([from, to]);
    const half = width / 2;
    return stairs.some(([a, b, c, d]) => x0 - half <= c && x1 + half >= a && y0 - half <= d && y1 + half >= b);
  };
  const stage = records.map((record): number => {
    if (walls.has(record.id) || drawsStairs(record)) return 0;
    const at = placeProp(record, project);
    return at.length * at.width >= LARGE_AREA || record.height >= LARGE_HEIGHT ? 1 : 2;
  });
  // Everything sharing a replaced piece takes the earliest step among them.
  const earliest = new Map<string, number>();
  for (let changed = true; changed;) {
    changed = false;
    records.forEach((record, i) => {
      for (const id of record.replaces ?? []) stage[i] = Math.min(stage[i]!, earliest.get(id) ?? 2);
      for (const id of record.replaces ?? []) {
        if (stage[i]! < (earliest.get(id) ?? 3)) { earliest.set(id, stage[i]!); changed = true; }
      }
    });
  }
  return [0, 1, 2].map(step => records.filter((_, i) => stage[i] === step)) as [PropRecord[], PropRecord[], PropRecord[]];
}
