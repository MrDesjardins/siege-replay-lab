/**
 * Kafe flights for Detailed, read from the mined cells in research/map3d/stairs/kafe.json
 * (world metres, heights above the floor the flight starts on). Each run's profile is the
 * median mined height of every 0.25 m slice along its climb. The 3F flights to the roof
 * lie outside the walls and are left to the published cells.
 */
import type { Stairwell } from '../../pack.ts';

/** White Stairs, south east: east up, turn on the landing, west up. Same shape on 1F and 2F. */
const white: Stairwell = { id: 'white-u', look: 'wood', runs: [
  { box: [1.375, -14.375, 4.625, -11.875], climb: 'E',
    heights: [0, .2, .2, .4, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2] },
  { box: [4.625, -16.375, 6.125, -11.875], climb: null, heights: [2] },
  { box: [1.125, -17.125, 4.625, -14.375], climb: 'W',
    heights: [2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4, 4, 4.2, 4.2, 4.2, 4.4] },
] };

/** Red Stairs, north west. */
const red: Stairwell = { id: 'red-u', look: 'wood', runs: [
  { box: [-22.125, 3.875, -19.625, 7.375], climb: 'N',
    heights: [0, .2, .2, .2, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2] },
  { box: [-24.875, 7.375, -19.875, 8.875], climb: null, heights: [2] },
  { box: [-24.875, 3.875, -22.125, 7.375], climb: 'S',
    heights: [2.4, 2.6, 2.8, 3, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.4, 4.4] },
] };

/** The north stair off the dining room, 1F to 2F. */
const north: Stairwell = { id: 'north-l', look: 'wood', runs: [
  { box: [-.625, 7.125, 1.375, 8.125], climb: 'N', heights: [.4, .4, .6, .8] },
  { box: [-.625, 8.125, 1.375, 10.625], climb: null, heights: [.8] },
  { box: [-5.625, 8.375, -.625, 10.625], climb: 'W',
    heights: [1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 3, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.4] },
] };

export const STAIRS_1F: Stairwell[] = [white, red, north];
export const STAIRS_2F: Stairwell[] = [white, red];
export const STAIRS_3F: Stairwell[] = [];
