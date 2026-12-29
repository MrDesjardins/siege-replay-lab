/**
 * Calypso Casino ground floor, traced on the 1600x900 sheet 2: the lobby with its split
 * staircase and slot banks, the roulette, blackjack and poker rooms, the bar, betting hall,
 * lounge, cash machines, washrooms, reception and service rooms. Room names come from the
 * project's room labels. Red diagonal stripes on the sheet are a marking, not a floor.
 */
import type { FloorPack } from '../../pack.ts';
import { AMBER, COOL, CREAM, ROSE, WARM, WHITE, box, facing, item, onWall, pool, region, textile, wall } from './shared.ts';
import { STAIRS_1F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  barHallway: [[875, 216], [992, 216], [992, 263], [927, 263], [927, 286], [906, 286], [906, 239], [875, 239]],
  wine: box(996, 216, 1048, 263),
  lockerStairs: [[1051, 216], [1112, 216], [1112, 254], [1072, 254], [1072, 290], [1051, 290]],
  janitor: box(1051, 291, 1112, 324),
  neStore: [[1121, 216], [1168, 216], [1168, 286], [1076, 286], [1076, 259], [1121, 259]],
  greenStairs: box(857, 266, 902, 286),
  plants: [[830, 243], [902, 243], [902, 262], [853, 262], [853, 289], [876, 289], [876, 365], [830, 365]],
  betting: box(880, 289, 952, 365),
  bar: [[930, 267], [1047, 267], [1047, 355], [995, 355], [995, 365], [956, 365], [956, 289], [930, 289]],
  atm: box(997, 360, 1047, 393),
  lobby: [[1116, 292], [1169, 292], [1169, 383], [1149, 383], [1149, 440], [1169, 440], [1169, 501], [1089, 501], [1089, 525],
    [1068, 525], [1068, 468], [1060, 465], [1060, 381], [1051, 381], [1051, 329], [1116, 329]],
  entry: box(1150, 385, 1169, 438),
  yellowStairs: box(1093, 505, 1169, 526),
  elbow: [[831, 369], [895, 369], [895, 459], [870, 459], [870, 397], [831, 397]],
  reception: [[800, 383], [826, 383], [826, 397], [866, 397], [866, 459], [800, 459]],
  bathroom: [[899, 369], [952, 369], [952, 459], [923, 459], [923, 444], [899, 444]],
  stalls: box(899, 447, 921, 459),
  roulette: [[956, 369], [993, 369], [993, 397], [1056, 397], [1056, 459], [956, 459]],
  vending: [[831, 463], [914, 463], [914, 515], [877, 515], [877, 493], [853, 493], [853, 497], [831, 497]],
  aquaStairs: box(831, 497, 873, 544),
  secret: box(878, 519, 914, 582),
  blackjack: box(921, 463, 982, 582),
  poker: [[987, 463], [1056, 463], [1056, 469], [1064, 469], [1064, 545], [987, 545]],
  southDeck: box(989, 551, 1065, 583),
  southEast: box(1072, 531, 1158, 547),
  westStairs: box(758, 444, 787, 545),
};

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 2, image: '/blueprints/calypso-2.jpg', size: [1600, 900],
    sha256: '1c28ad583a910699ba83c32fa6d33ac05f27a61694f2402b8ab73855214d81c1' },
  rooms,
  regions: [
    region('barHallway', 'checker', '#77747a', [[873, 214], [994, 214], [994, 265], [929, 265], [929, 288], [904, 288], [904, 241], [873, 241]]),
    region('wine', 'checker', '#70696a', box(994, 214, 1050, 265)),
    region('lockerStairs', 'checker', '#8b898d', [[1049, 214], [1115, 214], [1115, 256], [1074, 256], [1074, 290], [1049, 290]]),
    region('janitor', 'tile', '#8a7a70', box(1049, 289, 1115, 326)),
    region('neStore', 'wood', '#6e4a30', [[1118, 214], [1170, 214], [1170, 289], [1074, 289], [1074, 257], [1118, 257]], .4),
    region('greenStairs', 'stone', '#8b857a', box(855, 264, 904, 288)),
    region('plants', 'parquet', '#6b3c2c', [[828, 241], [904, 241], [904, 264], [855, 264], [855, 287], [878, 287], [878, 367], [828, 367]]),
    region('betting', 'carpet', '#6a2630', box(878, 287, 954, 367)),
    region('betting', 'stone', '#b9a68c', box(878, 345, 898, 367)),
    region('bar', 'parquet', '#6a3a24', [[928, 265], [1049, 265], [1049, 357], [997, 357], [997, 367], [954, 367], [954, 291], [928, 291]]),
    region('atm', 'stone', '#96704c', box(995, 358, 1049, 395)),
    region('lobby', 'stone', '#cbb08a', [[1114, 290], [1171, 290], [1171, 527], [1066, 527], [1066, 470], [1058, 466], [1058, 383],
      [1049, 383], [1049, 327], [1114, 327]], .12),
    region('entry', 'carpet', '#7a1c20', box(1148, 383, 1171, 440)),
    region('yellowStairs', 'concrete', '#55514c', box(1091, 503, 1171, 528), .4),
    region('elbow', 'wood', '#5a3818', [[829, 367], [897, 367], [897, 461], [868, 461], [868, 399], [829, 399]]),
    region('reception', 'stone', '#b09772', [[798, 381], [828, 381], [828, 395], [868, 395], [868, 461], [798, 461]]),
    region('bathroom', 'tile', '#c4b39a', [[897, 367], [954, 367], [954, 461], [921, 461], [921, 446], [897, 446]]),
    region('stalls', 'tile', '#77706a', box(897, 445, 923, 461), .35),
    region('roulette', 'parquet', '#7a4c2c', [[954, 367], [995, 367], [995, 395], [1058, 395], [1058, 461], [954, 461]]),
    region('vending', 'carpet', '#27404c', [[829, 461], [916, 461], [916, 517], [875, 517], [875, 495], [855, 495], [855, 499], [829, 499]]),
    region('aquaStairs', 'stone', '#607884', box(829, 495, 875, 546)),
    region('secret', 'checker', '#726c6e', box(876, 517, 916, 584)),
    region('blackjack', 'wood', '#7a5436', box(919, 461, 984, 584)),
    region('poker', 'wood', '#70402c', [[985, 461], [1058, 461], [1058, 467], [1066, 467], [1066, 547], [985, 547]]),
    region('southDeck', 'stone', '#9a9080', box(987, 549, 1067, 585), .4),
    region('southEast', 'stone', '#8d8274', box(1070, 529, 1160, 549), .4),
    region('westStairs', 'concrete', '#6e675e', box(756, 442, 789, 547), .4),
  ],
  walls: [
    wall('barHallway', 'plaster', '#8a7868'), wall('wine', 'brick', '#8a4a34'), wall('lockerStairs', 'plaster', '#9a9088'),
    wall('janitor', 'tile', '#b9ae9e'), wall('neStore', 'plank', '#6e4a30'), wall('greenStairs', 'panel', '#2f4a38'),
    wall('plants', 'plaster', '#7a2f52'), wall('betting', 'panel', '#4a261a'), wall('bar', 'panel', '#54281a'),
    wall('atm', 'panel', '#5e3420'), wall('lobby', 'plaster', '#d9bd8c'), wall('entry', 'panel', '#6a3420'),
    wall('yellowStairs', 'block', '#8a7a50'), wall('elbow', 'panel', '#5a3416'), wall('reception', 'plaster', '#c9a678'),
    wall('bathroom', 'tile', '#e0d6c4'), wall('stalls', 'tile', '#c9c0b0'), wall('roulette', 'panel', '#4c2a1c'),
    wall('vending', 'plaster', '#3a5a66'), wall('aquaStairs', 'tile', '#7aa0ac'), wall('secret', 'brick', '#6a4638'),
    wall('blackjack', 'panel', '#3c2a1c'), wall('poker', 'panel', '#52202a'), wall('southDeck', 'plaster', '#b0a088'),
    wall('southEast', 'plaster', '#a89880'), wall('westStairs', 'block', '#8a8076'),
  ],
  stains: [],
  props: [
    // Lobby: the split staircase. The landing and both upper branches follow saved climbs
    // (1.3 m landing); the flight up to the landing is read from the sheet's railed bar.
    item('grand-lower', 'lobby', 'stairFlight', 'Lobby stair to the landing', facing(1091, 421.5, 1121, 432, 'E'), 1.3, 'inferred', { variant: 0, unscaled: true }),
    item('grand-landing', 'lobby', 'stairFlight', 'Lobby stair landing', facing(1121.5, 413, 1143.5, 437, 'E'), 1.3, 'traced', { variant: 2, unscaled: true }),
    item('grand-north', 'lobby', 'stairFlight', 'Lobby stair, north branch', facing(1122.5, 382, 1143, 413, 'N'), 4.5, 'traced', { variant: 1, unscaled: true }),
    item('grand-south', 'lobby', 'stairFlight', 'Lobby stair, south branch', facing(1122.5, 437, 1143, 467, 'S'), 4.5, 'traced', { variant: 1, unscaled: true }),
    // Slot machines: back to back on the planter wall, and along the walls of the hall.
    ...[0, 1, 2].flatMap(i => [
      item('slot-planter-n' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1121.2 + i * 8.4, 343.5, 1127.8 + i * 8.4, 350, 'N'), 1.8, 'inferred', { variant: i, unscaled: true }),
      item('slot-planter-s' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1121.2 + i * 8.4, 355, 1127.8 + i * 8.4, 361.5, 'S'), 1.8, 'inferred', { variant: i + 1, unscaled: true }),
      item('slot-north-' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1129 + i * 7.6, 293, 1135.6 + i * 7.6, 299.5, 'S'), 1.8, 'inferred', { variant: i + 2 }),
      item('slot-arch-' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1089 + i * 7.6, 329.5, 1095.6 + i * 7.6, 336, 'S'), 1.8, 'inferred', { variant: i }),
      item('slot-runner-' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1121 + i * 8.4, 371, 1127.6 + i * 8.4, 377, 'N'), 1.8, 'inferred', { variant: i + 1, unscaled: true }),
      item('slot-south-a' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1121.2 + i * 8.4, 475.5, 1127.8 + i * 8.4, 482, 'S'), 1.8, 'inferred', { variant: i + 2, unscaled: true }),
      item('slot-south-b' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1121.2 + i * 8.4, 494.5, 1127.8 + i * 8.4, 501, 'N'), 1.8, 'inferred', { variant: i, unscaled: true }),
      item('slot-west-n' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1110.8, 397 + i * 6.4, 1116.6, 403 + i * 6.4, 'W'), 1.7, 'inferred', { variant: i, unscaled: true }),
      item('slot-west-s' + i, 'lobby', 'slotMachine', 'Slot machine', facing(1110.8, 438.5 + i * 6.4, 1116.6, 444.5 + i * 6.4, 'W'), 1.7, 'inferred', { variant: i + 1, unscaled: true }),
    ]),
    item('slot-north-3', 'lobby', 'slotMachine', 'Slot machine', facing(1151.8, 293, 1158.4, 299.5, 'S'), 1.8, 'inferred', { variant: 2 }),
    item('planter-west', 'lobby', 'plant', 'Planter at the end of the slot wall', facing(1105, 349, 1111.5, 357, 'S'), 1.3, 'traced', { unscaled: true }),
    item('planter-east', 'lobby', 'plant', 'Planter at the end of the slot wall', facing(1149.5, 349, 1157, 357, 'S'), 1.3, 'traced', { unscaled: true }),
    item('planter-sw', 'lobby', 'plant', 'Planter at the foot of the south slots', facing(1105, 494, 1113, 501, 'N'), 1.2, 'traced'),
    item('lobby-bench', 'lobby', 'bench', 'Bench under the arch', facing(1062, 329.5, 1080, 334, 'S'), .8, 'low'),
    item('lobby-column-n', 'lobby', 'column', 'Lobby column', facing(1060.5, 383, 1067, 389.5, 'S'), 2.8, 'traced', { variant: 1, unscaled: true }),
    item('entry-plant-n', 'entry', 'plant', 'Potted plant by the main door', facing(1150, 403, 1155, 411, 'E'), 1.3, 'traced'),
    item('entry-plant-s', 'entry', 'plant', 'Potted plant by the main door', facing(1150, 426, 1155, 434, 'E'), 1.3, 'traced'),
    item('lobby-sconce-n', 'lobby', 'wallLamp', 'Sconce', facing(1166.5, 318, 1169, 322, 'W'), 2.1, 'inferred', onWall),
    item('lobby-sconce-w', 'lobby', 'wallLamp', 'Sconce', facing(1051, 352, 1053.5, 356, 'E'), 2.1, 'inferred', onWall),

    // Roulette: two wheels and their layouts, traced from the two blue tables.
    item('roulette-east', 'roulette', 'rouletteTable', 'Roulette table', facing(1007, 420.5, 1033.5, 432, 'E'), 1.1, 'traced',
      { replaces: ['checker-top', 'north-bank', 'south-bank'] }),
    item('roulette-west', 'roulette', 'rouletteTable', 'Roulette table', facing(977.5, 413, 990.5, 440, 'N'), 1.1, 'traced', { replaces: ['tall-inset'] }),
    item('roulette-rack', 'roulette', 'cabinet', 'Low chip cabinet', facing(977, 391.5, 990, 396.5, 'S'), .9, 'inferred'),

    // Blackjack: the half-moon table with its straight dealer side to the east.
    item('blackjack-table', 'blackjack', 'blackjackTable', 'Blackjack table', facing(943.5, 517, 962.5, 558, 'W'), 1.15, 'traced'),
    item('blackjack-counter', 'blackjack', 'counter', 'Chip counter', facing(958, 493.5, 980, 500.5, 'S'), 1.25, 'traced'),
    item('blackjack-return', 'blackjack', 'counter', 'Chip counter return', facing(951, 489, 957.5, 500.5, 'W'), 1.05, 'inferred'),
    item('blackjack-cabinet', 'blackjack', 'cabinet', 'Dark cabinet', facing(921.5, 500, 926, 513, 'E'), 1.0, 'inferred'),
    item('blackjack-seat', 'blackjack', 'armchair', 'Chair in the south-west corner', facing(924, 569.19, 933, 577.81, 'N'), 1.0, 'low'),

    // Poker: the long table on the magenta rug.
    item('poker-table', 'poker', 'pokerTable', 'Poker table', facing(1012.5, 497.5, 1027.5, 529, 'N'), 1.1, 'traced'),
    item('poker-counter', 'poker', 'cabinet', 'Pale sideboard at the north wall', facing(1013, 466.22, 1027, 471.28, 'S'), 1.05, 'traced'),
    item('poker-console', 'poker', 'cabinet', 'Long narrow console', facing(1047.47, 477, 1052.53, 491, 'W'), .9, 'traced'),
    item('poker-console-2', 'poker', 'cabinet', 'Long narrow console', facing(1047.47, 491, 1052.53, 505, 'W'), .9, 'traced'),
    item('poker-plant', 'poker', 'plant', 'Potted plant', facing(1057, 487, 1063, 496, 'W'), 1.2, 'traced'),
    item('poker-chips', 'poker', 'litter', 'Spilled chips and coins', facing(988, 534, 998, 544, 'N'), .06, 'low', { variant: 0 }),

    // Bar: the angled brass counter, its rounded column and the bottle shelves.
    item('bar-counter-west', 'bar', 'barCounter', 'Bar counter, west return', facing(968, 297.69, 988, 306.31, 'S'), 1.3, 'traced'),
    item('bar-counter-south', 'bar', 'barCounter', 'Bar counter', facing(990.94, 326, 999.56, 346, 'W'), 1.4, 'traced', { unscaled: true }),
    item('bar-column', 'bar', 'barColumn', 'Rounded bar and bottle column', facing(988, 304.5, 1006, 325.5, 'W'), 2.6, 'inferred', { unscaled: true }),
    item('bar-shelf', 'bar', 'openShelving', 'Back shelf on the north wall', facing(969, 267.73, 996, 274.77, 'S'), 2.0, 'traced', { variant: 1 }),
    item('bar-bottles', 'bar', 'wineRack', 'Liquor cabinet', facing(1033, 267.5, 1046.5, 290, 'W'), 1.9, 'traced'),
    item('bar-settle', 'bar', 'cabinet', 'Low dark unit', facing(1040.22, 344, 1045.28, 354, 'W'), .95, 'low'),

    // Wine store: racks either side of the white block, and along the south wall.
    item('wine-column-w', 'wine', 'wineRack', 'Wine rack against the block', facing(1011, 230, 1017.5, 249, 'W'), 1.9, 'inferred'),
    item('wine-column-e', 'wine', 'wineRack', 'Wine rack against the block', facing(1025, 230, 1031.5, 249, 'E'), 1.9, 'inferred'),
    item('wine-wall-s', 'wine', 'wineRack', 'Wall bottle rack', facing(999, 260, 1018, 264, 'N'), 1.6, 'low', { ...onWall, variant: 1 }),
    item('wine-wall-n', 'wine', 'wineRack', 'Wall bottle rack', facing(999, 214.5, 1018, 218.5, 'S'), 1.6, 'low', { ...onWall, variant: 1 }),

    // Bar hallway: the square steel unit and the stock at the west end.
    item('hall-ice', 'barHallway', 'kiosk', 'Square steel unit', facing(916.5, 247.5, 933, 261.5, 'N'), 1.2, 'inferred', { variant: 3 }),
    item('hall-crates', 'barHallway', 'crateStack', 'Stacked stock', facing(877, 220, 888, 237, 'E'), 1.3, 'traced'),

    // Plants lounge: two facing leather sofas, a table between and greenery.
    item('lounge-sofa-n', 'plants', 'sofa', 'Leather sofa', facing(860.5, 303.5, 875.5, 312, 'S'), .85, 'traced'),
    item('lounge-sofa-s', 'plants', 'sofa', 'Leather sofa', facing(860.5, 324.5, 875.5, 333, 'N'), .85, 'traced'),
    item('lounge-plant', 'plants', 'plant', 'Potted palm', facing(869.5, 336, 876, 344, 'W'), 1.6, 'traced'),
    item('lounge-lamp', 'plants', 'wallLamp', 'Red tube light', facing(828.5, 307, 831, 311, 'E'), 2.0, 'inferred', { ...onWall, variant: 2 }),

    // Betting hall: the brass-topped betting counter, plants and boards of odds.
    item('betting-counter', 'betting', 'counter', 'Betting counter', facing(927.34, 331, 935.16, 365, 'W'), 1.35, 'traced'),
    item('betting-plant', 'betting', 'plant', 'Plant at the end of the counter', facing(925.5, 321, 935, 330, 'S'), 1.5, 'traced'),
    item('betting-plant-n', 'betting', 'plant', 'Potted plant', facing(880.5, 296, 888, 304, 'E'), 1.3, 'traced'),
    item('betting-plant-s', 'betting', 'plant', 'Potted plant', facing(880.5, 308, 887, 316, 'E'), 1.1, 'traced'),
    item('betting-board-e', 'betting', 'oddsBoard', 'Board of odds', facing(952, 298, 954.5, 330, 'W'), 1.9, 'low', onWall),

    // Cash machines.
    item('atm-machine', 'atm', 'kiosk', 'Cash machine', facing(997.5, 378, 1003.5, 390, 'E'), 1.65, 'traced', { variant: 0 }),
    item('atm-plant', 'atm', 'plant', 'Potted plant', facing(998, 364, 1005, 372, 'E'), 1.2, 'traced'),

    // Washroom: the L of basins and two stalls.
    item('basins-a', 'bathroom', 'washbasin', 'Washbasins with mirror', facing(901.72, 410, 906.78, 425, 'E'), 1.85, 'traced'),
    item('basins-b', 'bathroom', 'washbasin', 'Washbasins with mirror', facing(901.72, 426, 906.78, 441, 'E'), 1.85, 'traced'),
    item('basins-corner', 'bathroom', 'counter', 'Corner of the basin counter', facing(899.5, 400.5, 922, 408.5, 'S'), .9, 'traced'),
    item('toilet-w', 'stalls', 'toilet', 'Toilet', facing(901.67, 450.88, 906.33, 457.12, 'N'), .8, 'inferred'),
    item('toilet-e', 'stalls', 'toilet', 'Toilet', facing(913.17, 450.88, 917.83, 457.12, 'N'), .8, 'inferred'),

    // Reception.
    item('reception-desk', 'reception', 'counter', 'Reception desk', facing(840, 431.59, 865, 439.41, 'N'), 1.3, 'traced', { variant: 0 }),
    item('reception-cabinet', 'reception', 'cabinet', 'Dark cabinet', facing(801.22, 437.04, 806.28, 455.96, 'E'), 1.1, 'traced'),
    item('reception-palm', 'reception', 'plant', 'Dark potted palm', facing(804, 425.29, 813, 434.71, 'E'), 1.5, 'inferred'),

    // Elbow corridor, secret room, janitor's closet and the store by the lockers stair.
    item('elbow-sconce-a', 'elbow', 'wallLamp', 'Sconce', facing(892, 405, 894.5, 409, 'W'), 2.1, 'inferred', onWall),
    item('elbow-sconce-b', 'elbow', 'wallLamp', 'Sconce', facing(892, 440, 894.5, 444, 'W'), 2.1, 'inferred', onWall),
    item('janitor-cart', 'janitor', 'kiosk', 'Cleaning cart', facing(1063.5, 316, 1078, 323.5, 'E'), 1.25, 'inferred', { variant: 2 }),
    item('store-chairs-a', 'neStore', 'crate', 'Stacked wooden items', facing(1128, 228, 1135, 238, 'E'), .9, 'traced'),
    item('store-chairs-b', 'neStore', 'crate', 'Stacked wooden items', facing(1128, 242, 1136, 250, 'E'), .7, 'traced'),

    // Vending corner and the outdoor strips.
    item('vending-west', 'vending', 'kiosk', 'Drinks vending machine', facing(876.5, 500, 885, 514, 'N'), 1.9, 'inferred', { variant: 1 }),
    item('vending-east', 'vending', 'kiosk', 'Drinks vending machine', facing(901.5, 500, 913, 514, 'N'), 1.9, 'inferred', { variant: 1 }),
    item('se-crate', 'southEast', 'crate', 'Brown crate', facing(1101.1, 533.6, 1112.9, 545.4, 'N'), .9, 'traced'),
    item('se-boxes', 'southEast', 'boxStack', 'Pale boxes', facing(1116, 533, 1128, 545, 'N'), .8, 'traced'),
  ],
  textiles: [
    // The lobby's inlaid marble: pale water-blue fields and the dark and russet bands.
    textile('water-north', 'lobby', 'plain', 'Pale blue inlay', box(1090, 374, 1117, 419), 'traced', '#7694a0'),
    textile('water-south', 'lobby', 'plain', 'Pale blue inlay', box(1090, 434, 1117, 471), 'traced', '#7694a0'),
    ...([[[1117, 342], [1142, 306], [1151, 306], [1126, 342]], [[1134, 344], [1162, 304], [1169, 306], [1143, 344]],
      [[1089, 362], [1118, 334], [1126, 336], [1096, 364]], [[1092, 392], [1100, 384], [1116, 404], [1112, 408]],
      [[1092, 462], [1100, 468], [1116, 446], [1112, 440]], [[1104, 500], [1118, 468], [1124, 470], [1112, 500]],
      [[1140, 500], [1134, 468], [1141, 468], [1148, 500]], [[1168, 470], [1152, 496], [1160, 500], [1169, 486]]] as const)
      .map((polygon, i) => textile('band-' + i, 'lobby', 'plain', 'Dark marble band', polygon.map(p => [p[0], p[1]]), 'inferred', '#8c8470', 1)),
    ...([[[1131, 340], [1134, 338], [1142, 360], [1139, 361]], [[1070, 332], [1073, 332], [1082, 370], [1079, 370]],
      [[1097, 345], [1100, 344], [1110, 369], [1107, 370]], [[1096, 476], [1099, 476], [1112, 498], [1109, 499]]] as const)
      .map((polygon, i) => textile('vein-' + i, 'lobby', 'plain', 'Russet marble band', polygon.map(p => [p[0], p[1]]), 'inferred', '#966456', 2)),
    textile('runner-west', 'lobby', 'plain', 'Red runner', box(1073, 360, 1088, 523), 'traced', '#63202a', 3),
    textile('runner-north', 'lobby', 'plain', 'Red runner', box(1088, 360, 1168, 372.5), 'traced', '#722622', 3),
    textile('runner-east', 'lobby', 'plain', 'Red runner', box(1151, 372.5, 1168, 383), 'traced', '#722622', 3),
    textile('runner-cross', 'lobby', 'plain', 'Red runner to the stair', box(1088, 420.5, 1091, 433), 'traced', '#63202a', 3),
    textile('entry-runner', 'entry', 'plain', 'Red door mat', box(1151, 388, 1168, 436), 'traced', '#722622', 3),
    // Gaming rugs over tiled borders.
    textile('roulette-tiles', 'roulette', 'plain', 'Patterned tile inset', box(999, 409, 1045, 448), 'traced', '#66503a'),
    textile('roulette-rug', 'roulette', 'persian', 'Blue table rug', box(1004, 414, 1036, 439), 'traced', '#2c4a6e', 3),
    textile('blackjack-tiles', 'blackjack', 'plain', 'Patterned tile inset', box(927, 477, 981, 576), 'traced', '#5c4a34'),
    textile('blackjack-rug', 'blackjack', 'persian', 'Green table rug', box(935, 511, 972, 566), 'traced', '#1f6a50', 3),
    textile('poker-tiles', 'poker', 'plain', 'Patterned tile inset', box(995, 485, 1044, 541), 'traced', '#5a3c36'),
    textile('poker-rug', 'poker', 'persian', 'Magenta table rug', box(1006, 495, 1034, 532), 'traced', '#8d2a6e', 3),
    textile('reception-tiles-n', 'reception', 'plain', 'Patterned tile inset', box(838, 399, 865, 431), 'traced', '#5e4a36'),
    textile('reception-tiles-s', 'reception', 'plain', 'Patterned tile inset', box(811, 431, 864, 456), 'traced', '#5e4a36', 1),
    textile('lounge-rug', 'plants', 'persian', 'Cream lounge carpet', box(849, 294, 875, 357), 'traced', '#c9b294'),
    textile('bar-mat', 'bar', 'persian', 'Bar mat', box(1001, 344, 1043, 354), 'traced', '#a5825a'),
    textile('atm-rug', 'atm', 'persian', 'Cash machine rug', box(1006, 366, 1040, 389), 'traced', '#7a5230'),
    textile('elbow-runner', 'elbow', 'persian', 'Brown corridor runner', box(874, 390, 891, 457), 'traced', '#5c3516'),
    textile('elbow-runner-n', 'elbow', 'persian', 'Brown corridor runner', box(833, 373, 891, 390), 'traced', '#5c3516'),
    textile('store-mat', 'neStore', 'tarp', 'Blue tarp', box(1132, 217, 1164, 232), 'traced', '#2c3f66'),
    // The published blue fixture is a flat tarp on the south deck.
    textile('south-tarp', 'southDeck', 'tarp', 'Blue tarp', [[1049, 555], [1065, 557], [1064, 572], [1048, 569]], 'traced', '#4a5a9a'),
  ],
  lights: [
    pool(1140, 320, WARM, .9, 5), pool(1090, 355, CREAM, .8, 5), pool(1135, 355, CREAM, .75, 4.5), pool(1085, 400, COOL, .7, 4.5),
    pool(1085, 455, COOL, .7, 4.5), pool(1132, 425, WARM, .8, 4), pool(1133, 490, CREAM, .9, 5), pool(1075, 510, WARM, .6, 4),
    pool(1158, 412, WARM, .6, 3),
    pool(976, 420, WARM, .75, 4), pool(1022, 427, CREAM, .9, 4.5), pool(952, 500, WARM, .65, 5), pool(952, 540, CREAM, .85, 4.5),
    pool(1020, 512, ROSE, .85, 5), pool(1035, 478, WARM, .55, 3.5), pool(975, 295, AMBER, .85, 4.5), pool(1025, 300, WARM, .7, 4.5),
    pool(1015, 340, WARM, .65, 4), pool(915, 310, WARM, .7, 4.5), pool(915, 350, AMBER, .6, 4), pool(855, 320, ROSE, .8, 4.5),
    pool(845, 260, ROSE, .6, 3.5), pool(1020, 376, WARM, .75, 3.5), pool(920, 385, WHITE, .7, 4), pool(930, 430, WHITE, .65, 4),
    pool(880, 430, AMBER, .6, 3.5), pool(835, 420, CREAM, .85, 5), pool(860, 385, WARM, .6, 3.5), pool(848, 480, COOL, .75, 3.5),
    pool(900, 485, COOL, .75, 3.5), pool(850, 520, COOL, .6, 3.5), pool(897, 550, WHITE, .7, 4), pool(920, 232, WHITE, .6, 4),
    pool(965, 240, WHITE, .65, 4), pool(1022, 245, AMBER, .7, 3.5), pool(1080, 240, WHITE, .7, 4.5), pool(1080, 308, WHITE, .6, 3.5),
    pool(1140, 240, WARM, .6, 4.5), pool(1125, 275, WARM, .4, 4), pool(880, 276, WHITE, .5, 3), pool(1120, 515, WARM, .45, 3.5),
    pool(1025, 567, WARM, .5, 4), pool(1115, 539, WARM, .5, 4), pool(772, 495, WARM, .5, 4),
  ],
  stairwells: STAIRS_1F,
  // The sheet draws one rounded white block here; the published map carries it as a cross.
  phantomWalls: [
    { prop: 'bar-column', a: [988, 312.9], b: [1004, 313] },
    { prop: 'bar-column', a: [997.1, 304.9], b: [997, 324] },
  ],
  voids: [box(857, 266, 901, 285), box(1056, 221.5, 1097, 238)],
  // The terraces and the outside stair lie beyond the published footprint.
  extraFloor: [box(989, 551, 1065, 583), box(1070, 529, 1160, 549), box(756, 442, 789, 547)],
  suppress: ['blue-fixture-west', 'blue-fixture-middle', 'blue-fixture-east'],
  floorScale: 1.01,
};
