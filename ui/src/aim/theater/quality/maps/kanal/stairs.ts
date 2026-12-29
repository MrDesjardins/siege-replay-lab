/**
 * Kanal flights for Detailed, read from the mined cells in research/map3d/stairs/kanal.json
 * (world metres, heights above the floor the flight starts on). Each run follows the mined
 * height of every 0.25 m slice along its climb.
 */
import type { Stairwell } from '../../pack.ts';

/** Outside stair at the south west corner of the west building. */
const south: Stairwell = { id: 'south-outside', look: 'concrete', runs: [
  { box: [-71.38, -133.88, -67.38, -131.38], climb: 'W', heights: [.2, .2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6, 1.8, 2, 2.2, 2.4] },
  { box: [-74.63, -133.88, -71.38, -131.38], climb: null, heights: [2.8] },
  { box: [-74.63, -135.13, -72.13, -133.88], climb: 'S', heights: [3.2, 3.2, 3.4, 3.4, 3.6] },
] };

/** Yellow and Blue stairs, north west. */
const blue: Stairwell = { id: 'blue-u', look: 'concrete', runs: [
  { box: [-74.38, -105.88, -71.63, -102.13], climb: 'N', heights: [.2, .2, .2, .2, .2, .2, .2, .4, .6, .6, .8, 1, 1.2, 1.4, 1.6] },
  { box: [-74.38, -102.13, -71.88, -99.13], climb: null, heights: [1.8] },
  { box: [-71.88, -102.13, -68.88, -99.13], climb: 'E', heights: [1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.4, 3.4, 3.6] },
] };

/** White stairs, 1F to 2F: east, turn, then back west. */
const white1: Stairwell = { id: 'white-u', look: 'concrete', runs: [
  { box: [-60.13, -122.88, -56.13, -120.38], climb: 'E', heights: [.2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6] },
  { box: [-56.13, -122.88, -55.13, -120.38], climb: null, heights: [2.6] },
  { box: [-57.13, -120.38, -55.13, -117.88], climb: null, heights: [2.6] },
  { box: [-59.13, -120.38, -57.13, -117.88], climb: 'W', heights: [2.8, 2.8, 3, 3.2, 3.4, 3.4, 3.4, 3.6] },
] };

/** Green stairs, east end. */
const green1: Stairwell = { id: 'green', look: 'concrete', runs: [
  { box: [-18.13, -113.63, -16.13, -108.38], climb: 'S', heights: [.2, .2, .4, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.4, 3.4] },
] };

/** White stairs, 2F to 3F. */
const white2: Stairwell = { id: 'white-u2', look: 'concrete', runs: [
  { box: [-58.88, -122.88, -56.38, -120.63], climb: 'E', heights: [.2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.4] },
  { box: [-56.38, -122.88, -54.88, -120.63], climb: null, heights: [1.6] },
  { box: [-58.88, -120.63, -54.88, -118.38], climb: 'W', heights: [1.6, 1.6, 1.6, 1.6, 1.8, 1.8, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.4] },
] };

/** Blue stairs, 2F to 3F. */
const blue2: Stairwell = { id: 'blue-u2', look: 'concrete', runs: [
  { box: [-58.63, -101.88, -56.13, -99.38], climb: 'E', heights: [.2, .2, .4, .6, .8, 1, 1, 1.2, 1.4, 1.6] },
  { box: [-56.13, -101.88, -53.63, -99.38], climb: null, heights: [1.6] },
  { box: [-56.63, -104.63, -53.63, -101.88], climb: 'S', heights: [1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3, 3.2, 3.4, 3.4] },
] };

/** Red stairs, 2F to 3F: south, turn, then back north. */
const red2: Stairwell = { id: 'red-u', look: 'concrete', runs: [
  { box: [-32.13, -123.38, -29.88, -119.88], climb: 'S', heights: [.2, .2, .2, .2, .4, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6, 1.6] },
  { box: [-35.13, -124.63, -29.88, -123.38], climb: null, heights: [1.6] },
  { box: [-35.13, -123.38, -32.13, -119.88], climb: 'N', heights: [1.6, 1.8, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.2, 3.4] },
] };

/** Green stairs, 2F to 3F. */
const green2: Stairwell = { id: 'green2', look: 'concrete', runs: [
  { box: [-21.13, -113.88, -18.38, -108.38], climb: 'N', heights: [.2, .2, .4, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.4] },
] };

export const STAIRS_1F: Stairwell[] = [south, blue, white1, green1];
export const STAIRS_2F: Stairwell[] = [white2, blue2, red2, green2];
