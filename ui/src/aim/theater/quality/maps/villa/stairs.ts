/**
 * Villa flights for Detailed, read from the mined cells in research/map3d/stairs/villa.json
 * (world metres, heights above the floor the flight starts on). Each climbing run takes the
 * median mined height of every 0.25 m slice; turns are level landings.
 */
import type { Stairwell } from '../../pack.ts';

// B to 1F: the back stair in the north-west, the red stair and the pantry stair.
const backLower: Stairwell = { id: 'back-b', look: 'concrete', runs: [
  { box: [53.375, 7.125, 56.125, 10.375], climb: 'N',
    heights: [.2, .2, .2, .4, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.8, 1.8] },
  { box: [53.375, 10.375, 60.125, 11.875], climb: null,
    heights: [2] },
  { box: [56.125, 7.125, 60.125, 10.375], climb: 'S',
    heights: [2.2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 3.8, 4] },
] };

const redLower: Stairwell = { id: 'red-b', look: 'wood', runs: [
  { box: [63.125, -15.375, 67.125, -12.625], climb: 'E',
    heights: [.2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6] },
  { box: [67.125, -18.125, 68.625, -12.625], climb: null,
    heights: [2.8] },
  { box: [65.375, -18.125, 67.125, -15.375], climb: 'W',
    heights: [3.2, 3.4, 3.6, 3.6, 3.8, 4, 4] },
] };

const pantryLower: Stairwell = { id: 'pantry-b', look: 'concrete', runs: [
  { box: [77.375, 10.875, 79.875, 12.875], climb: null,
    heights: [.4] },
  { box: [77.375, 9.375, 81.625, 10.875], climb: null,
    heights: [.6] },
  { box: [78.875, 7.875, 81.625, 9.375], climb: 'S',
    heights: [1.2, 1.4, 1.6, 1.6, 1.8, 2] },
  { box: [79.625, 5.625, 81.625, 7.875], climb: null,
    heights: [2] },
  { box: [75.875, 5.375, 79.625, 8.125], climb: 'W',
    heights: [2, 2, 2.2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 3.8, 4] },
] };

// 1F to 2F: the main stair in the south, the astronomy stair and the red stair.
const mainUpper: Stairwell = { id: 'main-1f', look: 'wood', runs: [
  { box: [48.625, -40.875, 51.375, -36.625], climb: 'S',
    heights: [.6, .6, .6, .6, .6, .6, .6, .8, 1, 1.2, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.2] },
  { box: [44.375, -42.875, 50.125, -41.125], climb: null,
    heights: [2.6] },
  { box: [44.375, -41.125, 47.125, -38.125], climb: 'N',
    heights: [3, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.4, 4.4, 4.4, 4.6] },
  { box: [47.125, -41.625, 48.625, -40.375], climb: null,
    heights: [3.2] },
  { box: [47.125, -40.375, 47.875, -40.125], climb: null,
    heights: [2.8] },
] };

const astroUpper: Stairwell = { id: 'astro-1f', look: 'wood', runs: [
  { box: [55.125, 9.875, 61.875, 12.875], climb: 'E',
    heights: [1, 1, 1, 1, 1, 1.2, 1.2, 1.4, 1.6, 1.8, 2, 2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4.2, 4.2, 4.4, 4.4, 4.6] },
] };

const redUpper: Stairwell = { id: 'red-1f', look: 'wood', runs: [
  { box: [63.125, -12.375, 65, -11.125], climb: 'S',
    heights: [.2, .2, .4, .4, .4] },
  { box: [63.125, -18.125, 65, -12.375], climb: null,
    heights: [.6] },
  { box: [65, -15.625, 68.125, -12.625], climb: 'E',
    heights: [1, 1, 1.2, 1.4, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.6] },
  { box: [68.125, -18.375, 69.625, -13.875], climb: null,
    heights: [2.6] },
  { box: [64.625, -18.375, 68.125, -15.625], climb: 'W',
    heights: [2.6, 2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4.2, 4.4, 4.4, 4.4] },
] };

export const STAIRS_B: Stairwell[] = [backLower, redLower, pantryLower];
export const STAIRS_1F: Stairwell[] = [mainUpper, astroUpper, redUpper];
