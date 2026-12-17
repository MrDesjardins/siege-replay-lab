import type { Map3D, Map3DFloor, Vec2 } from '../types';
import { PLAN_HATCHES } from '../../lib/planSheetData.ts';
import { sheetProjector } from './details/projection.ts';

type Hatch = Map3DFloor['hatches'][number];
const SHEET = { width: 1600, height: 900 };
const cache = new WeakMap<Map3DFloor, Hatch[]>();

/**
 * Hatches printed as checker squares on the official sheet. The traced
 * `floor.hatches` also hold furniture and stair symbols, so they are only the
 * fallback for a floor without sheet data. The list and its items keep their
 * identity per floor, so an estimated opening can be matched to its hatch.
 */
export function sheetHatches(map: Pick<Map3D, 'map'>, floor: Map3DFloor): Hatch[] {
  const known = cache.get(floor);
  if (known) return known;
  const project = sheetProjector(floor.imageCorners, SHEET);
  const printed = floor.image === `/blueprints/${map.map}-${floor.sheet}.jpg` ? PLAN_HATCHES[`${map.map}:${floor.sheet}`] : undefined;
  const hatches = !project || !printed ? floor.hatches : printed.map(([u, v, w, h]): Hatch => {
    const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => project([u + i * w / 2, v + j * h / 2]));
    const size = ([0, 1] as const).map(k => Math.max(...corners.map(c => c[k])) - Math.min(...corners.map(c => c[k]))) as Vec2;
    return { center: project([u, v]), size };
  });
  cache.set(floor, hatches);
  return hatches;
}
