/**
 * The floor-scale correction. Sheets are perspective views registered on wall tops, so
 * things on the floor are drawn closer to the image centre than they stand. Floor props,
 * textiles, light pools and stains move outward about the sheet centre, keeping their
 * size, and stop before they would cross their room's outline or a published wall face. Rooms, regions, walls,
 * wall and ceiling items stay where they were traced. One function, shared by the
 * renderer, the track audit and the fit sweep.
 */
import type { Map3DWall, Vec2 } from '../../types';
import type { Projector } from '../details/projection.ts';
import { renderedWallThickness } from '../../../roundRecap/destruction.ts';
import type { FloorPack, PropRecord } from './pack.ts';

/** A published wall on the sheet: its centre line and half its thickness, in pixels. */
export interface SheetWall { a: Vec2; b: Vec2; half: number }

/** The published walls in sheet pixels, by inverting the floor's own (affine) projector. */
export function sheetWalls(project: Projector, walls: Map3DWall[]): SheetWall[] {
  const o = project([0, 0]), east = project([1, 0]), south = project([0, 1]);
  const [ax, ay] = [east[0] - o[0], east[1] - o[1]], [bx, by] = [south[0] - o[0], south[1] - o[1]];
  const det = ax * by - ay * bx;
  const back = ([x, y]: Vec2): Vec2 => [((x - o[0]) * by - (y - o[1]) * bx) / det, ((y - o[1]) * ax - (x - o[0]) * ay) / det];
  const perPixel = Math.hypot(ax, ay);
  return walls.map(wall => ({ a: back(wall.a), b: back(wall.b), half: renderedWallThickness(wall) / 2 / perPixel }));
}

function inside(point: Vec2, polygon: Vec2[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > point[1]) !== (by > point[1]) && point[0] < ax + (point[1] - ay) / (by - ay) * (bx - ax)) hit = !hit;
  }
  return hit;
}

function edgeDistance([px, py]: Vec2, polygon: Vec2[]) {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j], dx = polygon[i][0] - ax, dy = polygon[i][1] - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return best;
}

/** How deep the points reach into a wall, in sheet pixels. */
function intrusion(points: Vec2[], walls: SheetWall[]) {
  return walls.reduce((worst, { a, b, half }) => points.reduce((deep, p) => Math.max(deep, half - edgeDistance(p, [a, b])), worst), 0);
}

/** Points along a closed outline, close enough that a wall corner cannot slip between them. */
function perimeter(polygon: Vec2[], step = 2): Vec2[] {
  if (polygon.length < 2) return polygon;
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n }, (_, k): Vec2 => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  });
}

/** How far the outline reaches outside the room, in sheet pixels. */
export function overhang(points: Vec2[], room: Vec2[]) {
  return points.reduce((worst, p) => inside(p, room) ? worst : Math.max(worst, edgeDistance(p, room)), 0);
}

/**
 * The part of the move `delta` that keeps `outline` from reaching further out of `room`,
 * or further into a wall, than it already did (plus half a pixel). Each axis is limited
 * on its own, so a thing against one wall can still slide along it.
 */
export function keptMove(outline: Vec2[], delta: Vec2, room: Vec2[] | undefined, walls: SheetWall[] = []): Vec2 {
  if (!room && !walls.length) return delta;
  const points = perimeter(outline);
  // Only walls the move could reach.
  const reach = Math.hypot(...delta) + 8;
  const near = walls.filter(({ a, b, half }) => points.some(p => edgeDistance(p, [a, b]) < half + reach));
  const out = (moved: Vec2[]) => room ? overhang(moved, room) : 0;
  const outLimit = out(points) + .5, inLimit = intrusion(points, near) + .5;
  const fits = (dx: number, dy: number) => {
    const moved = points.map((p): Vec2 => [p[0] + dx, p[1] + dy]);
    return out(moved) <= outLimit && intrusion(moved, near) <= inLimit;
  };
  const furthest = (ok: (t: number) => boolean) => {
    if (ok(1)) return 1;
    let low = 0, high = 1;
    for (let i = 0; i < 12; i++) { const mid = (low + high) / 2; if (ok(mid)) low = mid; else high = mid; }
    return low;
  };
  const x = delta[0] * furthest(t => fits(delta[0] * t, 0));
  const y = delta[1] * furthest(t => fits(x, delta[1] * t));
  return [x, y];
}

/** Footprint corners in sheet pixels. */
export function sheetFootprint({ from, to, width }: Pick<PropRecord, 'from' | 'to' | 'width'>): Vec2[] {
  const dx = to[0] - from[0], dy = to[1] - from[1], run = Math.hypot(dx, dy) || 1;
  const nx = -dy / run * width / 2, ny = dx / run * width / 2;
  return [[from[0] + nx, from[1] + ny], [to[0] + nx, to[1] + ny], [to[0] - nx, to[1] - ny], [from[0] - nx, from[1] - ny]];
}

const mean = (points: Vec2[]): Vec2 => [
  points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length];
const shift = (p: Vec2, d: Vec2): Vec2 => [p[0] + d[0], p[1] + d[1]];

/** The floor as it is drawn: `floor` itself when it carries no correction. */
export function arrangeFloor(floor: FloorPack, walls: SheetWall[] = [], scale = floor.floorScale ?? 1): FloorPack {
  if (scale === 1) return floor;
  const centre: Vec2 = [floor.source.size[0] / 2, floor.source.size[1] / 2];
  const outward = (p: Vec2): Vec2 => [(p[0] - centre[0]) * (scale - 1), (p[1] - centre[1]) * (scale - 1)];
  const moved = (p: Vec2) => {
    const room = Object.values(floor.rooms).find(polygon => inside(p, polygon));
    return shift(p, keptMove([p], outward(p), room, walls));
  };
  return {
    ...floor,
    floorScale: 1,
    props: floor.props.map(prop => {
      if (prop.mount !== 'floor' || prop.unscaled) return prop;
      const d = keptMove(sheetFootprint(prop), outward(mean([prop.from, prop.to])), floor.rooms[prop.room], walls);
      return { ...prop, from: shift(prop.from, d), to: shift(prop.to, d) };
    }),
    textiles: floor.textiles.map(textile => {
      if (textile.unscaled) return textile;
      const d = keptMove(textile.polygon, outward(mean(textile.polygon)), floor.rooms[textile.room]);
      return { ...textile, polygon: textile.polygon.map(p => shift(p, d)) };
    }),
    lights: floor.lights.map(light => ({ ...light, at: moved(light.at) })),
    stains: floor.stains.map(stain => ({ ...stain, at: moved(stain.at) })),
  };
}
