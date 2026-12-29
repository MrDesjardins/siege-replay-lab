/**
 * The three drawn flights from 1F, redrawn from the mined cells
 * (research/map3d/stairs/border.json): each board takes the median mined height of its
 * 0.25 m slice. The other mined 1F-2F clusters are single climbs or vaults that the app
 * does not draw.
 */
import type { StairRun, Stairwell } from '../../pack.ts';

const run = (box: StairRun['box'], climb: StairRun['climb'], heights: number[]): StairRun => ({ box, climb, heights });

export const STAIRS_1F: Stairwell[] = [
  // Main stairs: one straight flight east along the north side, with the turn at the top.
  { id: 'main-stairs', look: 'concrete', runs: [
    run([80.875, -77.625, 87.875, -75.125], 'E', [0, .2, .4, .4, .6, .8, 1, 1.2, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.2, 2.4, 2.6,
      2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4.2, 4.4, 4.4]),
    run([84.875, -78.875, 86.375, -77.375], 'N', [3.4, 3.6, 3.8, 3.8, 4, 4.2]),
  ] },
  // Exterior stairs on the north face, up to the 2F balcony.
  { id: 'north-stairs', look: 'concrete', runs: [
    run([101.625, -63.375, 108.375, -60.875], 'E', [0, .2, .4, .4, .6, .8, 1, 1.2, 1.2, 1.4, 1.6, 1.6, 1.8, 2, 2.2, 2.4,
      2.6, 2.8, 3, 3.2, 3.4, 3.4, 3.6, 3.8, 4, 4.2, 4.4]),
  ] },
  // East Stairs: climbs north along the outer wall.
  { id: 'east-stairs', look: 'concrete', runs: [
    run([111.375, -92.625, 113.875, -85.875], 'N', [.2, .2, .4, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.8, 1.8, 2, 2.2, 2.4, 2.6,
      2.8, 3, 3.2, 3.4, 3.4, 3.6, 3.8, 4, 4.2, 4.4, 4.4]),
  ] },
];
