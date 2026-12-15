import type { Map3D, Map3DFloor, Map3DStairFlight, Map3DWall, Vec2 } from '../types';
import type { FloorMode } from './view';

export function actionFloorStates(count: number, mode: FloorMode, indices: readonly number[]): ('active' | 'ghost' | 'hidden')[] {
  return Array.from({ length: count }, (_, index) => {
    if (mode === 'all') return 'active';
    if (typeof mode === 'number') return index === mode ? 'active' : 'hidden';
    if (!indices.length) return 'ghost';
    return indices.includes(index) ? 'active' : 'hidden';
  });
}

/** Treads are drawn in steps of about this height between the two fitted slabs. */
export const STAIR_RISE = 0.2;

/**
 * A display stair flight mined from saved climbs (`research/map3d/stairs.py`).
 * `treads` maps a source grid cell to its quantized support height; `opening`
 * is the upper-slab hole above the flight's high treads, when one is drawable.
 * Reviewed placement can separate display columns/opening from source support.
 */
export type BlueprintStair = {
  from: number; to: number; cell: number; rise: number;
  columns: { x: number; y: number; bottom: number; top: number; step: number }[];
  treads: Map<string, number>;
  opening: Vec2[] | null;
  evidence: { climbs: number; confidence: string };
};

function sheetPoint([tl, tr, , bl]: NonNullable<Map3DFloor['imageCorners']>, [x, y]: Vec2): Vec2 {
  return [
    tl[0] + (tr[0] - tl[0]) * x / 1600 + (bl[0] - tl[0]) * y / 900,
    tl[1] + (tr[1] - tl[1]) * x / 1600 + (bl[1] - tl[1]) * y / 900,
  ];
}

const cellKey = (i: number, j: number) => `${i},${j}`;

/** Trim visual treads against lower-floor obstructions without changing climb evidence. */
export function clearStairTreads(stair: BlueprintStair, walls: Map3DWall[], height: number,
  props: { outline: Vec2[]; heightM: number }[]): BlueprintStair {
  const halfCell = stair.cell / 2;
  const furniture = props.map(({outline, heightM}) => ({ heightM,
    x0: Math.min(...outline.map(p => p[0])), x1: Math.max(...outline.map(p => p[0])),
    y0: Math.min(...outline.map(p => p[1])), y1: Math.max(...outline.map(p => p[1])),
  }));
  const spans = walls.filter(w => w.kind === 'solid').flatMap(({a, b, thickness}) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (!len) return [];
    return [{ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, u: dx / len, v: dy / len,
      length: len / 2, width: Math.max(.08, thickness) / 2 }];
  });
  const columns = stair.columns.flatMap(column => {
    const bottom = Math.max(column.bottom, column.top - stair.rise);
    if (furniture.some(p => bottom < column.bottom + p.heightM &&
        column.x + halfCell > p.x0 && column.x - halfCell < p.x1 &&
        column.y + halfCell > p.y0 && column.y - halfCell < p.y1)) return [];
    const blocked = bottom < column.bottom + height && spans.some(w => {
      const dx = column.x - w.x, dy = column.y - w.y;
      const padded = halfCell * (Math.abs(w.u) + Math.abs(w.v));
      return Math.abs(dx) < halfCell + w.length * Math.abs(w.u) + w.width * Math.abs(w.v) &&
        Math.abs(dy) < halfCell + w.length * Math.abs(w.v) + w.width * Math.abs(w.u) &&
        Math.abs(dx * w.u + dy * w.v) < w.length + padded &&
        Math.abs(-dx * w.v + dy * w.u) < w.width + padded;
    });
    return blocked ? [] : [{ ...column, bottom }];
  });
  return { ...stair, columns };
}

/** Join identical treads, never spanning a gap, a change in elevation or another flight. */
export function stairBlocks({ columns, cell }: BlueprintStair) {
  type Block = BlueprintStair['columns'][number] & { width: number; depth: number };
  const rows: Block[] = [];
  const adjacent = (distance: number) => Math.abs(distance) < 1e-6;
  for (const column of [...columns].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = rows.at(-1);
    if (last && last.y === column.y && last.step === column.step &&
        adjacent(column.x - last.x - (last.width + cell) / 2)) {
      last.width += cell;
      last.x += cell / 2;
    } else rows.push({ ...column, width: cell, depth: cell });
  }
  const blocks: Block[] = [];
  const previous = new Map<string, Block>();
  for (const row of rows) {
    const key = [row.x.toFixed(6), row.width, row.step].join(',');
    const last = previous.get(key);
    if (last && adjacent(row.y - last.y - (last.depth + cell) / 2)) {
      last.depth += cell;
      last.y += cell / 2;
    } else {
      previous.set(key, row);
      blocks.push(row);
    }
  }
  return blocks;
}

function hull(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [], upper: Vec2[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (const p of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export function overlaps(a: Vec2[], b: Vec2[]): boolean {
  const box = (p: Vec2[]) => [Math.min(...p.map(v => v[0])), Math.min(...p.map(v => v[1])), Math.max(...p.map(v => v[0])), Math.max(...p.map(v => v[1]))];
  const [ax0, ay0, ax1, ay1] = box(a), [bx0, by0, bx1, by1] = box(b);
  return ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1;
}

const STAIRS = new WeakMap<Map3D, BlueprintStair[]>();

/** Player-reviewed display alignment; source treads stay on the recorded climb. */
function reviewedStairPlacement(map: Map3D, flight: Map3DStairFlight, stair: BlueprintStair): BlueprintStair {
  const corners = map.floors[flight.from]?.imageCorners;
  if (map.map !== 'nighthaven' || flight.from !== 1 || flight.to !== 2 || !corners || !flight.cells.length) return stair;
  const xs = flight.cells.map(cell => cell[0]), ys = flight.cells.map(cell => cell[1]);
  const near = (value: number, expected: number) => Math.abs(value - expected) < 1;
  // Identify the southwest Lab flight by its source bounds, never a generated index.
  if (!near(Math.min(...xs), 21.5) || !near(Math.max(...xs), 26.25) ||
      !near(Math.min(...ys), -19.25) || !near(Math.max(...ys), -12.25)) return stair;
  // The reported stair is the L drawn 24 source pixels west on the 1F/2F sheets.
  // Move only visible columns and their slab opening. `treads` deliberately keeps
  // the saved-climb coordinates for foot placement and rappel exclusion.
  const origin = sheetPoint(corners, [0, 0]), shifted = sheetPoint(corners, [-24, 0]);
  const dx = shifted[0] - origin[0], dy = shifted[1] - origin[1];
  return { ...stair,
    columns: stair.columns.map(column => ({ ...column, x: column.x + dx, y: column.y + dy })),
    opening: stair.opening?.map(([x, y]) => [x + dx, y + dy]) ?? null,
  };
}

/**
 * Stair flights for a fitted map, mined from saved climbs. Each cell becomes a
 * column from the lower slab up to its tread, quantized to steps between the
 * fitted slabs. Maps with no saved climb have none. Display only.
 */
export function blueprintStairs(map: Map3D): BlueprintStair[] {
  if (map.registration.status !== 'fitted') return [];
  const cached = STAIRS.get(map);
  if (cached) return cached;
  const cell = map.stairs?.cell ?? 0;
  const out: BlueprintStair[] = [];
  for (const flight of (cell > 0 && map.stairs?.flights) || []) {
    const lower = map.floors[flight.from], upper = map.floors[flight.to];
    if (!lower || !upper || !(upper.zBase > lower.zBase) || !Array.isArray(flight.cells)) continue;
    const lo = lower.zBase, hi = upper.zBase;
    const rise = (hi - lo) / Math.max(1, Math.round((hi - lo) / STAIR_RISE));
    const treads = new Map<string, number>();
    const columns: BlueprintStair['columns'] = [];
    const high: Vec2[] = [];
    for (const [x, y, z] of flight.cells) {
      if (![x, y, z].every(Number.isFinite)) continue;
      const step = Math.max(0, Math.min(Math.round((hi - lo) / rise), Math.round((z - lo) / rise)));
      const top = lo + step * rise;
      treads.set(cellKey(Math.round(x / cell), Math.round(y / cell)), top);
      if (step > 0) columns.push({ x, y, bottom: lo, top, step });
      // Headroom under the upper slab: open the slab above the high treads.
      if (top > hi - 2.2 && top < hi - 0.3) {
        const h = cell / 2;
        high.push([x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]);
      }
    }
    if (!treads.size) continue;
    out.push(reviewedStairPlacement(map, flight, {
      from: flight.from, to: flight.to, cell, rise, columns, treads,
      opening: high.length >= 3 ? hull(high) : null,
      evidence: { climbs: flight.evidence?.climbs ?? 0, confidence: flight.confidence ?? 'observed' },
    }));
  }
  // Slab holes must not overlap or ShapeGeometry cannot triangulate them.
  const kept: BlueprintStair[] = [];
  for (const stair of out) {
    const hole = stair.opening;
    if (!hole) continue;
    if (kept.some(other => other.to === stair.to && overlaps(other.opening!, hole))) stair.opening = null;
    else kept.push(stair);
  }
  STAIRS.set(map, out);
  return out;
}

/** Upper-slab holes above the stairs reaching floor `index`. */
export function stairOpenings(stairs: BlueprintStair[], index: number): Vec2[][] {
  return stairs.filter(stair => stair.to === index && stair.opening).map(stair => stair.opening!);
}

/** Only treads in the upper slab's headroom, without the columns from the lower floor. */
export function upperStairTreads(stair: BlueprintStair, zBase: number): BlueprintStair {
  const columns = stair.columns.filter(({ top }) => top > zBase - 2.2)
    .map(column => ({ ...column, bottom: Math.max(column.bottom, column.top - stair.rise) }));
  return { ...stair, columns };
}

/** Preserve complete flights in a stack, but show just the landing approach from above. */
export function stairDisplayFades(lower: number, upper: number): [number, number] {
  // The variants share tread faces; never render both at once.
  return lower >= upper ? [lower, 0] : [0, upper];
}

/** The tread under `(x, y)` on a flight, or null outside its cells. */
export function stairTread(stair: BlueprintStair, x: number, y: number): number | null {
  return stair.treads.get(cellKey(Math.round(x / stair.cell), Math.round(y / stair.cell))) ?? null;
}

function contains(polygon: Vec2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** The 2F print shows rooms below the west deck. The roof print shows its outdoor surface. */
export function coastlineBalcony(map: Map3D, floor: Map3DFloor) {
  if (map.map !== 'coastline' || map.registration.status !== 'fitted' || floor.name !== '2F' || !floor.imageCorners) return null;
  const image = map.floors.find(level => level.name === 'Roof')?.image;
  if (!image) return null;
  const corners = floor.imageCorners;
  const trace = (points: Vec2[]) => points.map(point => sheetPoint(corners, point));
  const outline = trace([[398, 202], [561, 202], [561, 269], [532, 269], [532, 391], [398, 391]]);
  const deck = trace([[402, 388], [402, 340], [434, 340], [434, 209], [557, 209], [557, 269], [528, 269], [528, 388]]);
  const rails: Map3DWall[] = deck.slice(0, 4).map((a, i) => ({ a, b: deck[i + 1], kind: 'solid', thickness: 0.16 }));
  rails.push({ a: deck[7], b: deck[0], kind: 'solid', thickness: 0.16 });
  const belowDeck = ({ a, b }: Pick<Map3DWall, 'a' | 'b'>) =>
    contains(outline, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  return {
    image, outline, deck, rails, belowDeck,
    walls: floor.walls.filter(wall => !belowDeck(wall)),
    windows: floor.windows?.filter(window => !belowDeck(window)),
  };
}

/** Display-only placement above the fitted slab. Never use it for replay metrics or floor assignment. */
export function visualFootZ(map: Map3D | null, floor: number | null, x: number, y: number, z: number, stairs: BlueprintStair[] = []): number {
  if (!map || map.registration.status !== 'fitted' || floor === null || !map.floors[floor]) return z;
  for (const stair of stairs) {
    const top = stairTread(stair, x, y);
    if (top === null) continue;
    // Place the feet on the recorded support tread when the height is near it.
    if (z - top <= 0.4 && top - z <= 1.25) return top + 0.025;
  }
  const sheet = map.floors[floor];
  const offset = sheet.zBase - z;
  if (offset < 0 || offset > 1.25) return z;
  if (contains(sheet.footprint, x, y)) return sheet.zBase + 0.025;
  const balcony = coastlineBalcony(map, sheet);
  return balcony && contains(balcony.deck, x, y) ? sheet.zBase + 0.025 : z;
}
