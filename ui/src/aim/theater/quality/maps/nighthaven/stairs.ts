/**
 * Nighthaven Labs stairs. A flight's outlines are world metres on mined cell edges and its
 * heights are metres above the floor it starts on: the median mined height of each 0.25 m
 * slice along the climb (research/map3d/stairs/nighthaven.json). The six flights are the ones
 * the sheets show and the app draws. The phantom polygons are the other twelve mined groups
 * (window vaults and climbs onto furniture), as whole cells in from-floor sheet pixels.
 */
import type { Vec2 } from '../../../../types';
import type { Stairwell } from '../../pack.ts';

export const STAIRS_B: Stairwell[] = [
  { id: 'cargo', look: 'concrete', runs: [
      { box: [30.125, 4.875, 36.875, 8.125], climb: 'W', heights: [0.2, 0.2, 0.4, 0.6, 0.8, 0.9, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 3.8, 4, 4.2, 4.4, 4.4] },
  ] },
  { id: 'vending-u', look: 'concrete', runs: [
      { box: [58.125, -9.125, 60.625, -5.625], climb: 'S', heights: [0.2, 0.4, 0.4, 0.8, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.1, 2.2, 2.4] },
      { box: [58.125, -10.625, 63.125, -9.125], climb: null, heights: [2.4] },
      { box: [60.625, -9.125, 63.125, -5.625], climb: 'N', heights: [2.4, 2.6, 2.8, 3, 3.1, 3.2, 3.4, 3.6, 3.8, 4, 4.1, 4.2, 4.4, 4.4] },
  ] },
];

export const STAIRS_1F: Stairwell[] = [
  { id: 'west-flight', look: 'concrete', runs: [
      { box: [18.625, 1.125, 21.375, 2.625], climb: 'S', heights: [0.2, 0.2, 0.4, 0.4, 0.6, 0.8] },
      { box: [19.875, -3.875, 21.375, 1.125], climb: 'S', heights: [1, 1.2, 1.4, 1.4, 1.8, 1.8, 2, 2.2, 2.4, 2.4, 2.8, 3, 3.2, 3.2, 3.4, 3.6, 3.8, 4, 4, 4.3] },
  ] },
  { id: 'warehouse-l', look: 'concrete', runs: [
      { box: [23.375, -19.375, 26.375, -16.125], climb: 'W', heights: [0.2, 0.2, 0.2, 0.4, 0.6, 0.8, 1, 1, 1.2, 1.4, 1.6, 1.8] },
      { box: [21.375, -19.375, 23.375, -16.125], climb: null, heights: [1.8] },
      { box: [21.375, -16.125, 24.375, -12.125], climb: 'N', heights: [2, 2.2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 3.8, 4, 4.2, 4.2, 4.3] },
  ] },
  { id: 'north-flight', look: 'concrete', runs: [
      { box: [30.375, 7.875, 37.125, 10.875], climb: 'W', heights: [0.2, 0.2, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.2] },
  ] },
  { id: 'lobby-flight', look: 'concrete', runs: [
      { box: [53.625, 20.625, 60.625, 23.125], climb: 'E', heights: [0.2, 0.2, 0.2, 0.4, 0.6, 1, 1, 1.2, 1.4, 1.6, 1.8, 1.9, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.5, 3.6, 3.8, 4, 4.2, 4.2, 4.4, 4.4] },
  ] },
];

export const PHANTOM_STAIRS_B: Vec2[][] = [
  [[869.49, 547.17], [900.53, 547.17], [900.53, 573.05], [869.49, 573.05]], // climb onto the Assembly parts table
  [[934.88, 555.77], [950.44, 555.77], [950.44, 569.61], [934.88, 569.61]], // climb in the south east of Exosuit
  [[1038.14, 461.12], [1055.42, 461.12], [1055.42, 478.4], [1038.14, 478.4]], // vault at the Exosuit east wall
];

export const PHANTOM_STAIRS_1F: Vec2[][] = [
  [[751.15, 425.16], [764.07, 425.16], [764.07, 434.41], [751.15, 434.41]], // vault through the west hall window
  [[995.24, 438.01], [1008.16, 438.01], [1008.16, 465.61], [995.24, 465.61]], // climb between Control and the room north of it
  [[1026.43, 491.23], [1039.35, 491.23], [1039.35, 507.82], [1026.43, 507.82]], // climb in the south of the cafeteria
  [[1041.12, 403.14], [1052.2, 403.14], [1052.2, 417.89], [1041.12, 417.89]], // climb onto the cafe counter
  [[1057.63, 406.81], [1072.39, 406.81], [1072.39, 423.4], [1057.63, 423.4]], // climb onto the kitchen island
];

export const PHANTOM_STAIRS_2F: Vec2[][] = [
  [[908.87, 462.71], [928.6, 462.71], [928.6, 488.34], [908.87, 488.34]], // climb onto the server console
  [[956.05, 539.37], [971.85, 539.37], [971.85, 565.01], [956.05, 565.01]], // 3.4 m climb through the connector wall
  [[1066.13, 411.6], [1076.04, 411.6], [1076.04, 427.4], [1066.13, 427.4]], // vault at the electrical room doorway
  [[1075.96, 342.79], [1087.83, 342.79], [1087.83, 352.7], [1075.96, 352.7]], // vault through the meeting room window
];
