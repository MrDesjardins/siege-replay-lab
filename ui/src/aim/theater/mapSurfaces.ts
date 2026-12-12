import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../types';
import type { FloorMode } from './view';

export const BLUEPRINT_STEPS = 18;

export function actionFloorStates(count: number, mode: FloorMode, indices: readonly number[]): ('active' | 'ghost' | 'hidden')[] {
  return Array.from({ length: count }, (_, index) => {
    if (mode === 'all') return 'active';
    if (typeof mode === 'number') return index === mode ? 'active' : 'hidden';
    if (!indices.length) return 'ghost';
    return indices.includes(index) ? 'active' : 'hidden';
  });
}

export type BlueprintStair = { from: number; to: number; bottom: Vec2; top: Vec2; width: number; opening: Vec2[] };

function sheetPoint([tl, tr, , bl]: NonNullable<Map3DFloor['imageCorners']>, [x, y]: Vec2): Vec2 {
  return [
    tl[0] + (tr[0] - tl[0]) * x / 1600 + (bl[0] - tl[0]) * y / 900,
    tl[1] + (tr[1] - tl[1]) * x / 1600 + (bl[1] - tl[1]) * y / 900,
  ];
}

/** Clubhouse east stair, traced on blueprint sheets 2/3 and checked against a saved climb. */
export function blueprintStairs(map: Map3D): BlueprintStair[] {
  if (map.map !== 'clubhouse' || map.registration.status !== 'fitted') return [];
  const from = map.floors.findIndex(f => f.name === '1F');
  const to = map.floors.findIndex(f => f.name === '2F');
  const corners = map.floors[from]?.imageCorners;
  if (!corners || to < 0) return [];
  const point = (x: number, y: number) => sheetPoint(corners, [x, y]);
  return [{ from, to, bottom: point(1175, 420), top: point(1175, 351), width: 1.35,
    opening: [point(1164, 420), point(1186, 420), point(1186, 355), point(1164, 355)] }];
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
    if (!contains(stair.opening, x, y)) continue;
    // Preserve the recorded vertical movement along the opening while clearing the drawn steps.
    const [ax, ay] = stair.bottom, [bx, by] = stair.top;
    const fraction = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
    const lo = map.floors[stair.from].zBase, hi = map.floors[stair.to].zBase;
    const step = Math.ceil(Math.max(0, Math.min(1, fraction)) * BLUEPRINT_STEPS);
    const top = lo + (hi - lo) * step / BLUEPRINT_STEPS;
    if (z <= top && top - z <= 1.25) return top + 0.025;
    return z;
  }
  const sheet = map.floors[floor];
  const offset = sheet.zBase - z;
  if (offset < 0 || offset > 1.25) return z;
  if (contains(sheet.footprint, x, y)) return sheet.zBase + 0.025;
  const balcony = coastlineBalcony(map, sheet);
  return balcony && contains(balcony.deck, x, y) ? sheet.zBase + 0.025 : z;
}
