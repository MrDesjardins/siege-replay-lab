/**
 * Lair flights for Detailed, read from the mined cells in research/map3d/stairs/lair.json
 * (world metres, heights above the floor the flight starts on). Each run's profile is the
 * median mined height of every 0.25 m slice along its climb. Every mined flight the viewer
 * draws has a run here except one: the slanting climb outside the north wall, where neither
 * sheet draws steps and there is only one saved climb, so it is left unpainted (still ray
 * tested). The north terrace flight is kept and is the least certain.
 */
import type { Vec2 } from '../../../../types';
import type { Stairwell } from '../../pack.ts';

/** North-west corner, B to 1F: up north, turn on the landing, east. */
const northWest: Stairwell = { id: 'north-west', look: 'concrete', runs: [
  { box: [41.625, 16.125, 43.625, 17.125], climb: 'N',
    heights: [.2, .2, .2, .4] },
  { box: [41.625, 17.125, 43.625, 19.375], climb: null,
    heights: [.8] },
  { box: [43.625, 17.125, 47.875, 19.875], climb: 'E',
    heights: [1, 1.4, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3, 3.2, 3.4, 3.6, 3.8, 3.8] },
] };

/** South-west room, B to 1F, climbing west. */
const southWest: Stairwell = { id: 'lower-south-west', look: 'concrete', runs: [
  { box: [44.125, -18.125, 48.875, -16.625], climb: 'W',
    heights: [.2, .2, .4, .6, .8, .8, 1.2, 1.2, 1.4, 1.6, 1.8, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 2.8, 3] },
] };

/** South-east L, B to 1F: south, landing, west. */
const southEast: Stairwell = { id: 'south-east-l', look: 'concrete', runs: [
  { box: [78.625, -12.625, 79.875, -11.375], climb: 'S',
    heights: [.2, .2, .2, .4, .6] },
  { box: [77.875, -14.125, 79.375, -12.625], climb: 'S',
    heights: [.8, 1, 1.2, 1.2, 1.4, 1.6] },
  { box: [77.375, -16.375, 79.375, -14.125], climb: null,
    heights: [1.6] },
  { box: [74.125, -16.625, 77.375, -14.375], climb: 'W',
    heights: [1.8, 2, 2.2, 2.4, 2.6, 2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 3.8] },
] };

/** East corner, B to 1F, climbing north. */
const eastCorner: Stairwell = { id: 'east-corner', look: 'concrete', runs: [
  { box: [83.875, -17.875, 86.375, -15.125], climb: 'N',
    heights: [.6, .8, .8, 1, 1.2, 1.4, 1.4, 1.6, 1.8, 2, 2.2] },
  { box: [84.125, -15.125, 86.125, -12.625], climb: 'N',
    heights: [2.4, 2.6, 2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8] },
] };

/** Blue Stairs, 1F to 2F, climbing east. */
const blue: Stairwell = { id: 'blue', look: 'concrete', runs: [
  { box: [41.875, 14.375, 48.375, 17.125], climb: 'E',
    heights: [.2, .2, .4, .6, .6, .8, 1, 1.2, 1.4, 1.6, 1.8, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.4, 3.6, 3.8, 4, 4, 4.2] },
] };

/** South-west flight, 1F to 2F, climbing west. */
const southWestUpper: Stairwell = { id: 'south-west', look: 'concrete', runs: [
  { box: [42.625, -18.625, 49.375, -15.625], climb: 'W',
    heights: [.2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4, 4.2] },
] };

/** North terrace flight, 1F to 2F, climbing west. */
const northTerrace: Stairwell = { id: 'north-terrace', look: 'concrete', runs: [
  { box: [44.125, 21.375, 49.375, 23.125], climb: 'W',
    heights: [.2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.2] },
] };

/** Yellow Stairs, 1F to 2F: east, landing, north. */
const yellow: Stairwell = { id: 'yellow-l', look: 'concrete', runs: [
  { box: [59.875, -16.125, 63.375, -14.125], climb: 'E',
    heights: [.2, .2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.8, 1.8, 2] },
  { box: [63.375, -16.125, 66.375, -14.375], climb: null,
    heights: [2.2] },
  { box: [63.875, -14.375, 66.375, -11.125], climb: 'N',
    heights: [2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4, 4.2, 4.2] },
] };

/** Green Stairs, 1F to 2F: up north, landing, west. */
const green: Stairwell = { id: 'green-l', look: 'concrete', runs: [
  { box: [65.375, 20.875, 69.375, 23.625], climb: 'W',
    heights: [2, 2.2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 3.8, 4, 4, 4.2, 4.2] },
  { box: [69.375, 21.125, 70.375, 22.625], climb: null,
    heights: [1.8] },
  { box: [69.375, 17.875, 71.875, 21.125], climb: 'N',
    heights: [.2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.6, 1.8, 1.8] },
] };

export const STAIRS_B: Stairwell[] = [northWest, southWest, southEast, eastCorner];
/** Sheet 1 pixels around the mined climb outside the north wall (world x 67.4 to 73.9 m). */
export const PHANTOM_STAIRS_B: Vec2[][] = [[[973, 373], [1009, 373], [1009, 392], [973, 392]]];
export const STAIRS_1F: Stairwell[] = [blue, southWestUpper, northTerrace, yellow, green];
/** No mined flight from 2F is drawn. */
export const STAIRS_2F: Stairwell[] = [];
