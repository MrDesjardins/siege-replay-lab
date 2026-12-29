/**
 * Straight flights redrawn from the mined stair cells (research/map3d/stairs/consulate.json):
 * each run's profile is the median mined height of every 0.25 m slice. The two curved
 * flights in the north bay are props (spiral.ts): the contract has no curved tread.
 */
import type { StairRun, Stairwell } from '../../pack.ts';

const run = (box: StairRun['box'], climb: StairRun['climb'], heights: number[]): StairRun => ({ box, climb, heights });

export const STAIRS_B: Stairwell[] = [
  { id: 'yellow-lower', look: 'wood', runs: [
    run([-15.125, 24.375, -12.375, 27.125], 'E', [0, .2, .2, .4, .6, .8, 1, 1, 1.2, 1.4, 1.6]),
    run([-12.375, 21.875, -11.125, 26.625], null, [1.6]),
    run([-15.125, 20.875, -12.375, 23.125], 'W', [2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.2]),
  ] },
  { id: 'server-lower', look: 'concrete', runs: [
    run([11.125, 4.625, 16.625, 6.125], 'W',
      [.2, .2, .2, .4, .6, .6, .8, 1, 1.2, 1.4, 1.6, 1.8, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3, 3.2, 3.2]),
  ] },
];

export const STAIRS_1F: Stairwell[] = [
  { id: 'yellow-upper', look: 'wood', runs: [
    run([-14.875, 24.625, -12.125, 26.125], 'E', [.2, .2, .4, .6, .8, 1, 1.2, 1.2, 1.4, 1.6, 1.6]),
    run([-12.125, 24.625, -10.875, 26.125], null, [1.6]),
    run([-12.125, 22.875, -10.625, 24.625], 'S', [2, 2, 2.2, 2.4, 2.6, 2.8, 2.8]),
    run([-12.125, 20.375, -9.875, 22.875], null, [3]),
    run([-15.125, 20.375, -12.125, 22.875], 'W', [3, 3.2, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.2, 4.2, 4.4]),
  ] },
  { id: 'server-upper', look: 'concrete', runs: [
    run([12.125, 3.625, 18.875, 6.125], 'W',
      [0, .2, .4, .6, .6, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.4]),
  ] },
];
