/**
 * Outback flights for Detailed, read from the mined cells in research/map3d/stairs/outback.json
 * (world metres, heights above 1F). Each run's profile is the median mined height of every
 * 0.25 m slice along its climb. All five flights run 1F to 2F; two of them are outside the walls.
 */
import type { Stairwell } from '../../pack.ts';

/** Outside the west wall, one straight run. */
const westOutside: Stairwell = { id: 'west-outside', look: 'wood', runs: [
  { box: [16.625, 25.375, 19.125, 32.375], climb: 'S',
    heights: [0, 0, .1, .2, .3, .7, .9, 1.1, 1.2, 1.4, 1.5, 1.8, 1.9, 2.1, 2.2, 2.4, 2.6, 2.7, 2.9, 3.1, 3.3, 3.5, 3.7, 3.8,
      4, 4.1, 4.2, 4.2] },
] };

/** The yellow stair in the west strip: north up, turn on the landing, east up. */
const yellow: Stairwell = { id: 'yellow-l', look: 'wood', runs: [
  { box: [19.375, 28.375, 22.375, 33.125], climb: 'N',
    heights: [0, 0, .2, .2, .4, .6, .8, .9, 1.1, 1.3, 1.4, 1.6, 1.8, 1.9, 2.1, 2.3, 2.5, 2.6, 2.8] },
  { box: [19.375, 33.125, 22.625, 36.125], climb: null, heights: [3.1] },
  { box: [22.625, 33.125, 24.625, 36.125], climb: 'E', heights: [3.4, 3.6, 3.8, 3.9, 4.1, 4.2, 4.3, 4.4] },
] };

/** The garage stair off the bike room. */
const garage: Stairwell = { id: 'garage-l', look: 'wood', runs: [
  { box: [49.375, -4.875, 52.625, -.375], climb: 'N',
    heights: [0, .1, .1, .3, .4, .6, .8, .9, 1.1, 1.3, 1.5, 1.7, 1.8, 1.9, 2.2, 2.4, 2.6, 2.7] },
  { box: [49.375, -.375, 52.625, 2.625], climb: null, heights: [2.9] },
  { box: [52.625, -.375, 54.875, 2.625], climb: 'E', heights: [3.1, 3.3, 3.5, 3.6, 3.8, 4, 4.1, 4.3, 4.4] },
  { box: [52.625, -4.375, 54.125, -3.125], climb: null, heights: [.4] },
] };

/** Outside the north wall, above the porch. */
const northOutside: Stairwell = { id: 'north-outside', look: 'wood', runs: [
  { box: [53.625, 34.625, 60.875, 38.375], climb: 'W',
    heights: [0, .1, .2, .3, .6, .7, .9, 1.1, 1.3, 1.4, 1.6, 1.8, 2, 2.1, 2.3, 2.5, 2.7, 2.8, 3.1, 3.2, 3.4, 3.5, 3.7, 3.9,
      4, 4.2, 4.2, 4.3, 4.4] },
  { box: [56.125, 37.125, 56.875, 38.375], climb: null, heights: [3.5] },
] };

/** Shark stairs, north east: north up, turn, west up under the shark. */
const shark: Stairwell = { id: 'shark-l', look: 'wood', runs: [
  { box: [64.875, 28.625, 67.625, 31.625], climb: 'N', heights: [.1, .2, .3, .5, .8, .9, 1.1, 1.2, 1.4, 1.6, 1.7, 1.8] },
  { box: [64.625, 31.625, 67.625, 34.625], climb: null, heights: [1.9] },
  { box: [61.125, 31.625, 64.625, 34.625], climb: 'W',
    heights: [2.2, 2.4, 2.6, 2.8, 2.9, 3.1, 3.3, 3.4, 3.6, 3.8, 3.9, 4.1, 4.2, 4.3] },
] };

export const STAIRS_1F: Stairwell[] = [westOutside, yellow, garage, northOutside, shark];
export const STAIRS_2F: Stairwell[] = [];
