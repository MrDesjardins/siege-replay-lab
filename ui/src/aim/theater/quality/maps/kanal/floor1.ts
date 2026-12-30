/** Kanal 1F on sheet 2: the dive and boat rooms of the west building and the red plant deck of the east one. */
import type { FloorPack } from '../../pack.ts';
import { box, COOL, facing, item, onWall, PALE, pool, rooms, textile, WARM } from './shared.ts';
import { STAIRS_1F } from './stairs.ts';

export const floor1: FloorPack = {
  source: { floor: 'B1', sheet: 2, image: '/blueprints/kanal-2.jpg', size: [1600, 900], sha256: 'a087e505ebff1f7d400d3408612597a613adb03e30c0de82150bfb2055189eaa' },
  ...rooms({
    diving: { outline: box(842, 387, 908, 459), floor: ['tile', .35, '#5f8a85'], wall: ['tile', '#b9c9c5'] },
    workshop: { outline: [[911, 387], [965, 387], [965, 458], [930, 458], [930, 439], [911, 439]], floor: ['concrete', .6, '#8a7a66'], wall: ['block', '#a49a89'] },
    corridor: { outline: [[911, 442], [926, 442], [926, 579], [881, 579], [881, 562], [911, 562]], floor: ['concrete', .5, '#8b8985'], wall: ['plaster', '#b9b7b0'] },
    lockers: { outline: box(929, 462, 964, 499), floor: ['tile', .35, '#9d9684'], wall: ['plaster', '#c4bfae'] },
    kayaks: { outline: box(842, 463, 908, 508), floor: ['concrete', .55, '#66666a'], wall: ['metal', '#8b969d'] },
    supply: { outline: box(842, 511, 908, 559), floor: ['concrete', .55, '#77706a'], wall: ['block', '#98928a'] },
    pipes: { outline: box(842, 562, 879, 579), floor: ['concrete', .7, '#5f5b57'], wall: ['metal', '#7e858a'] },
    whiteStairs: { outline: box(929, 501, 964, 531), floor: ['concrete', .4, '#a09c93'], wall: ['plaster', '#c9c6bc'] },
    showers: { outline: box(942, 531, 964, 553), floor: ['tile', .35, '#a8b2b0'], wall: ['tile', '#d5ddda'] },
    bathroom: { outline: box(929, 555, 964, 579), floor: ['tile', .35, '#b0aea2'], wall: ['tile', '#d8d5c8'] },
    plantDeck: { outline: [[1033, 421], [1143, 421], [1143, 447], [1130, 447], [1130, 485], [1108, 485], [1108, 499], [1033, 499]], floor: ['concrete', .45, '#9c4638'], wall: ['block', '#8f8a80'] },
    eastStore: { outline: box(1109, 485, 1150, 508), floor: ['concrete', .5, '#a09a8b'], wall: ['plaster', '#c2bcab'] },
    redStairs: { outline: box(1081, 500, 1109, 547), floor: ['concrete', .5, '#8d8478'], wall: ['block', '#a1978a'] },
    greenStairs: { outline: box(1176, 438, 1198, 480), floor: ['concrete', .5, '#7d7a72'], wall: ['block', '#98948a'] },
  }),
  // The published footprint covers only the west building on this floor.
  extraFloor: [box(911, 387, 965, 459), [[1033, 421], [1143, 421], [1143, 447], [1130, 447], [1130, 485], [1150, 485], [1150, 508], [1109, 508], [1109, 547], [1081, 547], [1081, 499], [1033, 499]], box(1176, 438, 1198, 480)],
  props: [
    // Diving room.
    item('dive-tanks', 'diving', 'tankRack', 'Rack of yellow and black air cylinders', facing(858.5, 406.5, 869, 416.5, 'E'), 1.35, 'traced'),
    item('dive-bench', 'diving', 'gearBench', 'Pale bench with dive kit', facing(884.5, 418, 893, 437, 'W'), .95, 'inferred'),
    item('dive-table', 'diving', 'table', 'Pale green bench top beside the kit', facing(894, 420, 901.5, 427.5, 'W'), .9, 'inferred', { variant: 1 }),
    item('dive-shelf', 'diving', 'openShelving', 'Stores along the north east wall', facing(901.5, 392, 907, 413, 'W'), 2, 'low', { variant: 0 }),
    item('dive-suits', 'diving', 'wetsuitRack', 'Wetsuits on the west wall', facing(843.5, 431, 849, 455, 'E'), 1.8, 'low'),
    item('dive-crate', 'diving', 'crate', 'Small square case by the door', facing(856.5, 449, 865, 457.5, 'N'), .6, 'inferred', { variant: 2 }),
    item('dive-poster', 'diving', 'painting', 'Dive chart on the wall', facing(875, 387, 889, 387.55, 'S'), 1.7, 'low', { ...onWall, variant: 3 }),
    item('dive-ring', 'diving', 'lifeRing', 'Lifebuoy', facing(842, 396, 843.5, 401, 'E'), 1.6, 'low', { ...onWall }),
    // North east room.
    item('shop-unit', 'workshop', 'crate', 'Dark unit in the middle of the room', facing(944, 403, 951, 412, 'S'), .9, 'inferred', { variant: 1 }),
    item('shop-pallets', 'workshop', 'boxStack', 'Pale banded stack', facing(931.5, 440, 940.5, 453, 'E'), 1.1, 'inferred', { variant: 2 }),
    item('shop-grate', 'workshop', 'crate', 'Dark boxed unit', facing(946, 446, 955, 454, 'N'), .8, 'inferred', { variant: 1 }),
    item('shop-bench', 'workshop', 'workbench', 'Bench along the west wall', facing(912, 393, 916.5, 405, 'E'), 1.7, 'low', { variant: 1 }),
    item('shop-drum', 'workshop', 'barrel', 'Drum beside the north door', facing(956, 433, 961, 438, 'N'), .95, 'low', { variant: 3 }),
    item('shop-pipes', 'workshop', 'pipeRun', 'Pipes on the east wall', facing(962.5, 391, 964.5, 424, 'W'), 2.1, 'low', { ...onWall }),
    // Basement corridor.
    item('corridor-pipes-east', 'corridor', 'pipeRun', 'Service pipes', facing(924, 473, 926, 500, 'W'), 2.4, 'low', { ...onWall }),
    item('corridor-light-n', 'corridor', 'wallLamp', 'Emergency light', facing(911, 455, 912.6, 457, 'E'), 2.2, 'low', { ...onWall, variant: 3 }),
    item('corridor-light-s', 'corridor', 'wallLamp', 'Emergency light', facing(924.4, 553, 926, 555, 'W'), 2.2, 'low', { ...onWall, variant: 3 }),
    // Lockers.
    item('locker-crate', 'lockers', 'crate', 'Orange case in the middle of the room', facing(943, 478, 951.5, 485.5, 'S'), .7, 'traced', { color: '#c0752f' }),
    item('locker-row-north', 'lockers', 'locker', 'Lockers on the north wall', facing(931, 463.5, 944, 467, 'S'), 1.9, 'low', { variant: 1 }),
    item('locker-row-east', 'lockers', 'locker', 'Lockers on the east wall', facing(959, 468, 962.5, 486, 'W'), 1.9, 'low', { variant: 0 }),
    // Kayaks.
    item('kayak-rack', 'kayaks', 'kayakRack', 'Two long hulls on a rack', facing(866.5, 473.5, 894.5, 486, 'E'), 1.1, 'traced'),
    item('kayak-case', 'kayaks', 'crate', 'Pale case on the west wall', facing(843.5, 477.5, 852, 484, 'E'), .7, 'traced', { color: '#cbb287' }),
    item('kayak-red', 'kayaks', 'barrel', 'Red item by the west wall', facing(843.5, 486, 847.5, 491, 'E'), .9, 'inferred', { variant: 2 }),
    item('kayak-crates', 'kayaks', 'crate', 'Wooden box in the south west corner', facing(843.5, 497, 852, 505.5, 'E'), .8, 'inferred', { variant: 0 }),
    item('kayak-white', 'kayaks', 'crate', 'White case', facing(877, 497, 884, 505.5, 'N'), .9, 'traced', { variant: 2, color: '#d8dbdc' }),
    item('kayak-suits', 'kayaks', 'wetsuitRack', 'Jackets on the east wall', facing(901, 466, 906.5, 473, 'W'), 1.8, 'low'),
    // Supply room.
    item('supply-crates', 'supply', 'crateStack', 'Long crate with red contents', facing(876.5, 521, 894.5, 528.5, 'S'), 1, 'traced', { variant: 1 }),
    item('supply-sacks', 'supply', 'pallet', 'Pale bundle on the floor', facing(861, 525, 870, 537.5, 'E'), .8, 'inferred', { variant: 2 }),
    item('supply-red', 'supply', 'boxStack', 'Red kit against the west wall', facing(843.5, 525.5, 852, 533, 'E'), .9, 'inferred', { color: '#a8382c' }),
    item('supply-shelf-east', 'supply', 'openShelving', 'Shelving along the east side', facing(898.5, 514, 904, 535, 'W'), 2, 'low', { variant: 2 }),
    item('supply-shelf-south', 'supply', 'openShelving', 'Shelving along the south wall', facing(863, 551.5, 884, 557, 'N'), 2, 'low', { variant: 0 }),
    // Pipes.
    item('pipes-south', 'pipes', 'pipeRun', 'Pipework', facing(848, 576.5, 876, 578.5, 'N'), 1.9, 'inferred', { ...onWall, variant: 1 }),
    item('pipes-west', 'pipes', 'pipeRun', 'Pipework', facing(842, 564, 844, 571, 'E'), 1.4, 'inferred', { ...onWall }),
    item('pipes-pump', 'pipes', 'generator', 'Pump set with the red fitting', facing(844, 571, 851, 576, 'N'), 1, 'inferred', { variant: 2, color: '#a2392d' }),
    item('pipes-manifold', 'pipes', 'floorPipe', 'Manifold on the floor', facing(857, 572, 874, 576, 'N'), .5, 'low'),
    // Showers and bathroom.
    item('shower-a', 'showers', 'shower', 'Shower stall', facing(944, 533.5, 951, 540.5, 'E'), 2.1, 'inferred', { variant: 1 }),
    item('shower-b', 'showers', 'shower', 'Shower stall', facing(944, 544, 951, 551, 'E'), 2.1, 'inferred', { variant: 1 }),
    item('wc-urinals', 'bathroom', 'urinal', 'Row of fittings on the north wall', facing(931, 556, 945, 558.6, 'S'), 1.2, 'inferred'),
    item('wc-basins', 'bathroom', 'washbasin', 'Basins on the east wall', facing(959, 561, 963, 573, 'W'), 1.8, 'inferred', { variant: 0 }),
    item('wc-toilet', 'bathroom', 'toilet', 'Toilet', facing(931.5, 572.5, 934.8, 576.5, 'N'), .8, 'low'),
    // East building: the red plant deck.
    item('plant-tank', 'plantDeck', 'pressureTank', 'Dark cylinder lying at an angle', { from: [1041, 459], to: [1059, 437.5], width: 10.5 }, 1.9, 'traced'),
    item('plant-pipe-a', 'plantDeck', 'floorPipe', 'Black pipe run', facing(1064.5, 423, 1068.5, 442, 'S'), .35, 'traced'),
    item('plant-pipe-b', 'plantDeck', 'floorPipe', 'Black pipe run', facing(1067, 442, 1098, 446, 'E'), .35, 'traced'),
    item('plant-pipe-c', 'plantDeck', 'floorPipe', 'Black pipe run', facing(1070, 451, 1074, 485, 'S'), .35, 'traced'),
    item('plant-pipe-d', 'plantDeck', 'floorPipe', 'Black pipe run', facing(1042, 486, 1070, 490, 'W'), .35, 'traced'),
    item('plant-pipe-e', 'plantDeck', 'floorPipe', 'Black pipe run', facing(1086, 423, 1089.5, 442, 'N'), .35, 'traced'),
    item('plant-duct', 'plantDeck', 'ventDuct', 'Pale curved run', facing(1076, 461.5, 1099, 470, 'W'), .55, 'inferred', { replaces: ['east-pad', 'long-bar'] }),
    item('plant-crate', 'plantDeck', 'crate', 'Small case by the north wall', facing(1112, 422, 1118, 427.5, 'S'), .6, 'inferred'),
    item('plant-unit', 'plantDeck', 'generator', 'Plant unit by the inner wall', facing(1109, 459, 1123, 466, 'W'), 1.2, 'low', { variant: 1 }),
    item('store-boxes-a', 'eastStore', 'boxStack', 'White boxes', facing(1125, 494, 1134, 505, 'E'), 1.1, 'traced', { color: '#d9d8d0' }),
    item('store-boxes-b', 'eastStore', 'crate', 'White box', facing(1136, 494, 1144, 502, 'W'), .7, 'traced', { variant: 2, color: '#e2e1da' }),
    item('stair-drum', 'redStairs', 'barrel', 'Round tank under the stair', facing(1083.5, 519.5, 1093, 528.8, 'E'), 1.3, 'inferred', { variant: 3 }),
  ],
  textiles: [
    textile('kayak-mat-west', 'kayaks', 'rubber', 'Blue floor mat', box(848, 487.5, 866, 505), 'traced', '#35475e'),
    textile('kayak-mat-east', 'kayaks', 'rubber', 'Blue floor mat', box(886, 487.5, 902, 505), 'traced', '#35475e'),
    textile('supply-tarp', 'supply', 'tarp', 'Spread sheet under the bundle', [[858, 523], [868, 521], [873, 536], [862, 540]], 'inferred', '#8b8d8a'),
    textile('shop-plate', 'workshop', 'rubber', 'Square floor plate', box(926.5, 415, 936, 424), 'traced', '#4a4740'),
    textile('dive-mat', 'diving', 'rubber', 'Drain mat', box(876, 444, 882, 457), 'low', '#31403f'),
  ],
  lights: [
    pool(872, 415, COOL, 1.1, 5), pool(890, 448, COOL, .8, 4),
    pool(938, 405, WARM, 1.2, 5), pool(948, 448, WARM, .9, 4),
    pool(919, 462, COOL, .9, 4), pool(919, 500, COOL, .8, 4), pool(919, 545, COOL, .9, 4), pool(898, 570, COOL, .8, 3.5),
    pool(946, 480, PALE, 1.1, 5),
    pool(866, 484, COOL, 1.1, 5), pool(894, 494, PALE, .9, 4.5),
    pool(862, 532, WARM, 1.1, 5), pool(890, 540, WARM, .9, 4.5),
    pool(858, 570, PALE, .9, 3.5), pool(946, 516, PALE, .9, 4), pool(953, 542, COOL, .9, 3), pool(946, 567, COOL, 1, 4),
    pool(1052, 450, PALE, 1.1, 5.5), pool(1095, 440, PALE, 1, 5), pool(1060, 484, PALE, .9, 5), pool(1105, 470, PALE, .9, 4),
    pool(1130, 496, WARM, 1, 4), pool(1095, 525, WARM, .9, 4),
  ],
  stains: [
    { at: [875, 488], radius: [14, 8], strength: .3 }, { at: [856, 571], radius: [8, 5], strength: .5 },
    { at: [918, 520], radius: [5, 26], strength: .25 }, { at: [942, 430], radius: [10, 9], strength: .35 },
  ],
  stairwells: STAIRS_1F,
  phantomWalls: [],
  floorScale: 1.02,
};
