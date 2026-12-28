/**
 * Reviewed walls, doorways, windows and false breakable strokes, read from the official
 * sheets. The data is in original sheet pixels, keyed by map and sheet, so it
 * works on fitted, approximate and unregistered maps alike. Display only.
 */
import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../types';
import { sheetProjector } from './details/projection.ts';
import {
  SHEET_ADDED_WALLS, SHEET_DROPPED_STROKES, SHEET_FALSE_PANELS, SHEET_OPENINGS, SHEET_SOLID_PANELS,
  type SheetOpeningKind,
} from './sheetReviewData.ts';

export interface SheetOpening { a: Vec2; b: Vec2; thickness: number; kind: SheetOpeningKind }

type Span = Pick<Map3DWall, 'a' | 'b'>;
type Plan = Pick<Map3DFloor, 'walls' | 'windows' | 'hatches'> & {
  rails: Span[]; sills: Span[]; passages: Span[]; doorFrames: Span[]; uncertain: Span[];
};

/** Wall strokes this far to either side of a reviewed opening are its own wall (sheet pixels). */
export const OPENING_REACH_PX = 5;

/** Sheet pixels of a world point, the inverse of `sheetProjector`. */
function sheetPixels(corners: NonNullable<Map3DFloor['imageCorners']>): ((p: Vec2) => Vec2) | null {
  const [tl, tr, , bl] = corners;
  const a = tr[0] - tl[0], b = tr[1] - tl[1], c = bl[0] - tl[0], d = bl[1] - tl[1], det = a * d - b * c;
  if (!det) return null;
  return ([x, y]) => [1600 * (d * (x - tl[0]) - c * (y - tl[1])) / det, 900 * (a * (y - tl[1]) - b * (x - tl[0])) / det];
}

/**
 * The stretch of `a`–`b` (distances along it, pixels) lying inside the opening
 * `from`–`to`, or null when the two are not the same printed wall line.
 */
function covered(a: Vec2, b: Vec2, from: Vec2, to: Vec2): [number, number] | null {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), span = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (!length || !span) return null;
  const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  // About 14 degrees: traced diagonals wobble, but a crossing wall must survive.
  if (Math.abs(ux * (to[0] - from[0]) + uy * (to[1] - from[1])) / span < .97) return null;
  const off = ([x, y]: Vec2) => Math.abs((y - a[1]) * ux - (x - a[0]) * uy);
  if (off(from) > OPENING_REACH_PX || off(to) > OPENING_REACH_PX) return null;
  const along = ([x, y]: Vec2) => (x - a[0]) * ux + (y - a[1]) * uy;
  const start = Math.max(0, Math.min(along(from), along(to))), end = Math.min(length, Math.max(along(from), along(to)));
  return end - start > .5 ? [start, end] : null;
}

export function sheetReview<T extends Plan>(map: Map3D, floor: Map3DFloor, plan: T): T & { openings: SheetOpening[] } {
  const none = { ...plan, openings: [] as SheetOpening[] };
  const key = `${map.map}:${floor.sheet}`;
  const openings = SHEET_OPENINGS[key], panels = SHEET_FALSE_PANELS[key], printed = SHEET_SOLID_PANELS[key];
  const traced = SHEET_ADDED_WALLS[key], replaced = SHEET_DROPPED_STROKES[key];
  if ((!openings && !panels && !printed && !traced && !replaced) || floor.image !== `/blueprints/${map.map}-${floor.sheet}.jpg` || !floor.imageCorners) return none;
  const world = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  const pixel = sheetPixels(floor.imageCorners);
  if (!world || !pixel) return none;

  const near = (p: Vec2, [x, y]: [number, number], reach: number) => Math.hypot(p[0] - x, p[1] - y) < reach;
  const listed = (w: Map3DWall, list: [number, number, number, number][] | undefined, reach = 1.5) => {
    if (!list) return false;
    const a = pixel(w.a), b = pixel(w.b);
    return list.some(([x1, y1, x2, y2]) => (near(a, [x1, y1], reach) && near(b, [x2, y2], reach))
      || (near(a, [x2, y2], reach) && near(b, [x1, y1], reach)));
  };
  const panel = (w: Map3DWall, list: [number, number, number, number][] | undefined) =>
    w.kind === 'breakable' && listed(w, list);

  // Anything already reviewed by hand keeps its own treatment.
  const reviewed = [...plan.passages, ...plan.doorFrames, ...plan.sills, ...plan.rails, ...plan.uncertain]
    .map(({ a, b }) => [pixel(a), pixel(b)] as const);
  const added = (openings ?? []).map(([x1, y1, x2, y2, kind]) => ({ from: [x1, y1] as Vec2, to: [x2, y2] as Vec2, kind }))
    .filter(({ from, to }) => !reviewed.some(([a, b]) => covered(a, b, from, to)));

  const solid = plan.walls.filter(w => w.kind === 'solid');
  const thickness = solid.length ? solid.map(w => w.thickness).sort((a, b) => a - b)[Math.floor(solid.length / 2)] : .2;
  // Printed walls the trace missed or flattened. A doorway below cuts them like any other.
  const extra: Map3DWall[] = (traced ?? [])
    .filter(([x1, y1, x2, y2]) => !reviewed.some(([a, b]) => covered(a, b, [x1, y1], [x2, y2])))
    .map(([x1, y1, x2, y2, kind]) => ({ a: world([x1, y1]), b: world([x2, y2]), kind, thickness }));

  // A stroke on nothing goes; one on a printed white wall is a solid wall.
  let walls = [...plan.walls.filter(w => !panel(w, panels) && !listed(w, replaced, 2.5))
    .map(w => panel(w, printed) ? { ...w, kind: 'solid' as const } : w), ...extra];
  let windows = plan.windows ?? [];
  const cut = (wall: Map3DWall): Map3DWall[] => {
    const a = pixel(wall.a), b = pixel(wall.b), length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const holes = added.map(o => covered(a, b, o.from, o.to)).filter(h => h !== null).sort((x, y) => x[0] - y[0]);
    if (!holes.length) return [wall];
    const at = (s: number): Vec2 => [wall.a[0] + (wall.b[0] - wall.a[0]) * s / length, wall.a[1] + (wall.b[1] - wall.a[1]) * s / length];
    const out: Map3DWall[] = [];
    let from = 0;
    for (const [start, end] of [...holes, [length, length] as [number, number]]) {
      // Stubs under two pixels are tracing noise around the jamb.
      if (start - from > 2) out.push({ ...wall, a: at(from), b: at(start) });
      from = Math.max(from, end);
    }
    return out;
  };
  // Breakable panels are never cut: replay openings are decided on them.
  walls = walls.flatMap(w => w.kind === 'solid' ? cut(w) : [w]);
  windows = windows.flatMap(w => cut({ ...w, kind: 'solid' }).map(({ kind: _kind, ...rest }) => rest));

  const out: SheetOpening[] = [];
  for (const { from, to, kind } of added) {
    const span = { a: world(from), b: world(to), thickness };
    if (kind === 'window') windows.push(span);
    else out.push({ ...span, kind });
  }
  return { ...plan, walls, windows, openings: out };
}
