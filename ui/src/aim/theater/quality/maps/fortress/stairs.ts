/**
 * Fortress flights for Detailed, fitted to the mined cells in research/map3d/stairs/fortress.json
 * (world metres, heights above the floor the flight starts on). The sheet draws no treads, so
 * the shape of every flight comes from the saved climbs alone. Only the three 1F flights are
 * here; the two 2F flights to the roof wind over themselves and are drawn by `towerStair` props.
 */
import type { Stairwell } from '../../pack.ts';

const museum1: Stairwell = { id: 'museum-1f', look: 'concrete', runs: [
  { box: [-93.625, 117.625, -85.375, 120.375], climb: 'W',
    heights: [1, 1, 1, 1, 1, 1.2, 1.2, 1.2, 1.2, 1.2, 1.2, 1.4, 1.6, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.4] },
  { box: [-94.125, 115.875, -91.375, 119.125], climb: 'S',
    heights: [3.6, 3.6, 3.2, 3.2, 3.2, 3.4, 3.6, 3.8, 4, 4, 4.2, 4.2, 4.2] },
  { box: [-87.875, 115.875, -85.375, 117.625], climb: 'N',
    heights: [0.2, 0.2, 0.2, 0.4, 0.6, 0.8, 0.8] },
] };

const central1: Stairwell = { id: 'central-1f', look: 'concrete', runs: [
  { box: [-74.875, 83.625, -69.875, 86.625], climb: 'W',
    heights: [2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 3.8, 4, 4.2, 4.2, 4.2, 4.2] },
  { box: [-74.375, 87.625, -69.875, 90.625], climb: 'E',
    heights: [0.2, 0.2, 0.4, 0.6, 0.8, 1, 1, 1.2, 1.4, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6] },
  { box: [-71.875, 85.625, -69.375, 89.125], climb: 'S',
    heights: [1.6, 1.6, 1.6, 1.6, 1.6, 1.8, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.6, 2.6] },
] };

const old1: Stairwell = { id: 'old-1f', look: 'concrete', runs: [
  { box: [-49.125, 77.625, -46.375, 84.375], climb: 'S',
    heights: [1.4, 1.4, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6, 1.8, 1.8, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.2, 4.2] },
  { box: [-51.375, 79.625, -48.875, 84.375], climb: 'E',
    heights: [0.2, 0.2, 0.4, 0.4, 0.6, 0.8, 0.8, 1, 1.2, 1] },
  { box: [-51.875, 80.625, -48.875, 82.125], climb: 'E',
    heights: [0.2, 0.2, 0.8, 0.8, 0.8, 0.8, 0.6, 0.6, 0.6, 0.6, 0.8, 0.6] },
  { box: [-50.625, 79.125, -49.625, 80.125], climb: null,
    heights: [0.4] },
] };

export const STAIRS_1F: Stairwell[] = [museum1, central1, old1];
/** The roof flights are drawn by `towerStair` props; see `modelledStairs` in floor-2f.ts. */
export const STAIRS_2F: Stairwell[] = [];
