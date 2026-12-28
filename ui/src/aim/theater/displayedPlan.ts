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
