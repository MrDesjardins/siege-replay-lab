import { sheetProjector } from './details/projection.ts';
import type { Map3D, Map3DFloor, Vec2 } from '../types';
import { suppressFloor } from './details/filter.ts';
import { reviewedPlan } from './reviewedPlan.ts';
import { sheetHatches } from './sheetHatches.ts';

/**
 * The one plan every view draws and every breach estimate reads: the floor without
 * its scenery masks, then the hand-reviewed and sheet-reviewed corrections.
 * `masks` are the floor's detail outlines; `sheet` swaps the traced hatches for the
 * checker squares printed on the sheet (3D, breach estimates).
 */
export function displayedPlan(map: Map3D, floor: Map3DFloor, masks: Vec2[][], sheet = false) {
  const suppressed = suppressFloor(sheet ? { ...floor, hatches: sheetHatches(map, floor) } : floor, masks);
  return { suppressed, shown: reviewedPlan(map, floor, suppressed) };
}

// Only dress existing, unclassified sheet openings. The analysis plan, door
// classifications and original map data stay untouched. See WINDOW_REVIEW.md.
const windowSpans: Record<string, [number, number, number, number][]> = {
  'kafe:1': [[940, 450, 947, 450], [1108, 424, 1121, 424]],
  'kafe:3': [[1152, 527, 1152, 534]],
  'border:1': [[479, 369, 500, 369], [563, 180, 581, 180]],
  'border:2': [[519, 540, 519, 556]],
  'fortress:2': [[910, 535, 910, 542]],
  'outback:2': [[680, 212, 697, 212], [790, 420, 807, 420]],
};

export function withWindowFrames(map: Map3D, floor: Map3DFloor, shown: ReturnType<typeof displayedPlan>['shown']) {
  const spans = windowSpans[map.map + ':' + floor.sheet];
  if (!spans || floor.image !== `/blueprints/${map.map}-${floor.sheet}.jpg`) return shown;
  const project = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  if (!project) return shown;
  const near = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .01;
  const windows = [...(shown.windows ?? [])];
  const openings = shown.openings.filter(({ a, b, kind, thickness }) => {
    if (kind !== 'opening' || !spans.some(([x, y, u, v]) =>
      near(a, project([x, y])) && near(b, project([u, v])))) return true;
    windows.push({ a, b, thickness });
    return false;
  });
  return { ...shown, windows, openings };
}
