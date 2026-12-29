/**
 * Flights leading up from the ground floor, read from the mined cells in
 * research/map3d/stairs/calypso.json (world metres, heights above the floor). Each climbing
 * run takes the median mined height of every 0.25 m slice; turns are level landings.
 * The lobby staircase has no drawable mined flight and is a prop instead.
 */
import type { Stairwell } from '../../pack.ts';

/** The exterior stair on the west side. */
const west: Stairwell = { id: 'west-1f', look: 'concrete', runs: [
  { box: [-40.625, -15.625, -37.625, -14.125], climb: 'E', heights: [.2, .2, .2, .4, .6, .8, 1, 1, 1, 1.2, 1.2, 1.2] },
  { box: [-39.875, -14.125, -36.625, -13.875], climb: null, heights: [1.2] },
  { box: [-39.125, -13.875, -36.125, -8.375], climb: 'N',
    heights: [1.2, 1.4, 1.8, 2, 2, 2.4, 2.4, 2.6, 2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 3.8, 4, 4.2, 4.4, 4.4, 4.4, 4.4] },
] };

/** The U-shaped Aqua stair. */
const aqua: Stairwell = { id: 'aqua-1f', look: 'concrete', runs: [
  { box: [-30.125, -14.875, -27.625, -11.875], climb: 'S', heights: [.2, .2, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2] },
  { box: [-30.125, -15.375, -27.625, -14.875], climb: null, heights: [2.2] },
  { box: [-30.125, -16.625, -24.625, -15.375], climb: null, heights: [2.4] },
  { box: [-27.625, -15.375, -26.875, -14.625], climb: null, heights: [2.8] },
  { box: [-26.875, -15.375, -24.625, -11.875], climb: 'N',
    heights: [2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4.2, 4.4, 4.4, 4.4, 4.4] },
] };

/** The Green stair in the north-west. */
const green: Stairwell = { id: 'green-1f', look: 'wood', runs: [
  { box: [-27.875, 17.875, -20.375, 20.625], climb: 'E', heights: [.2, .2, .4, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.6, 1.8, 2,
    2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4.2, 4.4, 4.4, 4.4, 4.4] },
] };

export const STAIRS_1F: Stairwell[] = [west, aqua, green];
