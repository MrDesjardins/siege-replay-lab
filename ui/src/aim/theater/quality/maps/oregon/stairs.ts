/**
 * Oregon flights for Detailed, read from the mined cells in research/map3d/stairs/oregon.json
 * (world metres, heights above the floor the flight starts on). Each run's profile is the
 * median mined height of every 0.25 m slice along its climb. The 1F tower flight is not
 * listed: its cells run over the raised rear stage, so floor1.ts draws it as a prop.
 */
import type { Stairwell } from '../../pack.ts';

/** White Stairs, basement: south down the west side, turn, then east up. */
const basementWhite: Stairwell = { id: 'b-white', look: 'wood', runs: [
  { box: [-24.125, -44.625, -21.375, -42.375], climb: 'S', heights: [.2, .2, .2, .4, .6, .8, 1, 1, 1.2] },
  { box: [-24.125, -46.875, -21.375, -44.625], climb: null, heights: [1.2] },
  { box: [-21.375, -47.375, -17.375, -44.375], climb: 'E',
    heights: [1.4, 1.6, 1.8, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.4, 3.6, 3.6, 3.8] },
] };

/** Tower Stairs, basement: north up the west side, landing, south up the east side. */
const basementTower: Stairwell = { id: 'b-tower', look: 'concrete', runs: [
  { box: [-7.375, -15.625, -4.625, -11.375], climb: 'N',
    heights: [.2, .2, .4, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.8] },
  { box: [-7.375, -11.375, -2.125, -9.125], climb: null, heights: [2.8] },
  { box: [-4.625, -13.125, -2.125, -11.375], climb: 'S', heights: [3, 3.2, 3.4, 3.6, 3.6, 3.8, 3.8] },
] };

/** The south-east flight under the Armory Stairs. */
const basementArmory: Stairwell = { id: 'b-armory', look: 'wood', runs: [
  { box: [-.625, -47.625, 2.125, -41.125], climb: 'N',
    heights: [.2, .2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.4, 3.6, 3.6, 3.6,
      3.6, 3.8] },
  { box: [-2.375, -45.625, -.875, -44.375], climb: null, heights: [3.8] },
] };

/** Small Tower, ground: north up the west wall, landing, then east up. */
const smallTower: Stairwell = { id: 'small-tower', look: 'wood', runs: [
  { box: [-47.625, -36.125, -45.875, -34.125], climb: 'N', heights: [.4, .4, .6, .6, .8, 1, 1.2, 1.4] },
  { box: [-47.625, -34.125, -45.625, -31.875], climb: null, heights: [1.6] },
  { box: [-45.625, -33.625, -42.875, -31.875], climb: 'E', heights: [1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3, 3.2, 3.2, 3.2] },
] };

/** White Stairs, ground: one straight flight east. */
const white: Stairwell = { id: 'white', look: 'wood', runs: [
  { box: [-22.875, -47.125, -17.125, -44.375], climb: 'E',
    heights: [.2, .2, .2, .4, .6, .8, 1, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.4] },
] };

/** Armory Stairs, ground: a short approach, then north up. */
const armory: Stairwell = { id: 'armory', look: 'wood', runs: [
  { box: [-.875, -45.875, 2.125, -41.875], climb: 'N',
    heights: [1, 1.2, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.4] },
  { box: [-1.125, -48.875, 1.375, -45.875], climb: 'N', heights: [.2, .6, .6, .6, .6, .6, .6, .6, .6, .6, .6, .8] },
  { box: [-1.875, -48.875, -1.125, -45.625], climb: null, heights: [.2] },
] };

export const STAIRS_B: Stairwell[] = [basementWhite, basementTower, basementArmory];
export const STAIRS_1F: Stairwell[] = [smallTower, white, armory];
