import type { Map3DFloor, Map3DWall, Vec2 } from '../../types';

export function pointInPolygon(polygon: Vec2[], [x, y]: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

type FloorGeometry = Pick<Map3DFloor, 'walls' | 'windows' | 'hatches'>;

/**
 * Display-only suppression of printed non-geometry. Never feed the result back
 * into the published map JSON, replay metrics or floor assignment.
 */
export function suppressFloor(floor: FloorGeometry, polygons: Vec2[][]): FloorGeometry {
  if (!polygons.length) return { walls: floor.walls, windows: floor.windows, hatches: floor.hatches };
  const inside = ([x, y]: Vec2) => polygons.some(polygon => pointInPolygon(polygon, [x, y]));
  const contained = ({ a, b }: Pick<Map3DWall, 'a' | 'b'>) => polygons.some(polygon => pointInPolygon(polygon, a) && pointInPolygon(polygon, b));
  return {
    walls: floor.walls.filter(wall => !contained(wall)),
    windows: floor.windows?.filter(window => !contained(window)),
    hatches: floor.hatches.filter(hatch => !inside(hatch.center)),
  };
}
