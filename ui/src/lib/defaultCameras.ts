import type { Map3D, Map3DFloor, Vec2 } from '../aim/types';
import { sheetProjector } from '../aim/theater/details/projection.ts';

export const DEFAULT_CAMERA_CREDIT = 'https://www.r6calls.com/';

// Consulate, r6calls revision 8. Approximate official-sheet pixel centres;
// exterior cameras use the ground-floor plan. See docs/research/REPLAY_SCENES.md.
const CONSULATE: Record<number, Vec2[]> = {
  1: [[898.9, 535.6], [990.6, 516.0]],
  2: [[962.5, 440.0], [990.2, 537.9], [1114.9, 512.9],
    [925.7, 246.7], [775.8, 725.4], [1274.6, 665.8]],
  3: [[1011.8, 633.5], [867.6, 563.3], [970.4, 436.9]],
};

/** Plan references only: these locations say nothing about a camera's current state. */
export function defaultCameras(map: Map3D | null | undefined, floor: Map3DFloor | null | undefined): Vec2[] {
  if (map?.map !== 'consulate' || !floor || floor.image !== `/blueprints/consulate-${floor.sheet}.jpg`) return [];
  const project = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  return project ? (CONSULATE[floor.sheet] ?? []).map(project) : [];
}
