/**
 * Kafe Dostoyevsky 2F, traced on the 1600x900 sheet 2. The red and olive diagonal bands
 * are the sheet's breakable-floor marking, so those rooms get boards. Where saved tracks
 * walk at floor height through a dark shape it is left flat; where they stand on a shape
 * it gets that height.
 */
import type { FloorPack, LightPool } from '../../pack.ts';
import { box, facing, hung, item, onWall, pool, textile } from './shared.ts';
import { STAIRS_2F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  redStairs: box(966, 428, 990, 460),
  northHall: box(994, 422, 1144, 457),
  redCorridor: box(966, 460, 1027, 476),
  miningRoom: box(966, 479, 1027, 515),
  trainRoom: box(966, 519, 1028, 578),
  redHall: [[1030, 459], [1103, 459], [1103, 481], [1049, 481], [1049, 524], [1103, 524], [1103, 540], [1030, 540]],
  readingRoom: box(1052, 484, 1101, 521),
  readingEast: box(1104, 459, 1143, 521),
  fireplaceHall: box(1032, 542, 1090, 578),
  southCorridor: box(1093, 524, 1111, 578),
  laundry: box(1112, 524, 1143, 550),
  whiteStairs: box(1111, 553, 1143, 578),
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 2, image: '/blueprints/kafe-2.jpg', size: [1600, 900],
    sha256: '68267ef0631359ace505b16dfbacaca961e86537a119373709d83b6d5cd8a169' },
  rooms,
  regions: [
    { room: 'redStairs', finish: 'wood', grime: .2, tint: '#674739', polygon: box(965, 427, 992, 461) },
    { room: 'northHall', finish: 'parquet', grime: .2, tint: '#95825f', polygon: box(992, 421, 1145, 458) },
    { room: 'redCorridor', finish: 'parquet', grime: .25, tint: '#927553', polygon: box(965, 459, 1029, 477) },
    { room: 'miningRoom', finish: 'parquet', grime: .35, tint: '#796245', polygon: box(965, 477, 1029, 517) },
    { room: 'trainRoom', finish: 'parquet', grime: .3, tint: '#987a57', polygon: box(965, 517, 1029, 579) },
    { room: 'redHall', finish: 'parquet', grime: .25, tint: '#5f4937',
      polygon: [[1029, 457], [1103, 457], [1103, 482], [1050, 482], [1050, 523], [1103, 523], [1103, 541], [1029, 541]] },
    { room: 'readingRoom', finish: 'carpet', grime: .25, tint: '#482b28', polygon: box(1050, 482, 1102, 523) },
    { room: 'readingEast', finish: 'carpet', grime: .25, tint: '#3d2421', polygon: box(1102, 458, 1145, 523) },
    { room: 'fireplaceHall', finish: 'parquet', grime: .3, tint: '#745540', polygon: box(1030, 540, 1092, 580) },
    { room: 'southCorridor', finish: 'wood', grime: .3, tint: '#685745', polygon: box(1092, 523, 1111, 580) },
    { room: 'laundry', finish: 'tile', grime: .4, tint: '#cdc6b4', polygon: box(1111, 522, 1145, 552) },
    { room: 'whiteStairs', finish: 'stone', grime: .35, tint: '#6f5a48', polygon: box(1111, 552, 1145, 580) },
  ],
  walls: [
    { room: 'redStairs', finish: 'panel', tint: '#5a3931' },
    { room: 'northHall', finish: 'plaster', tint: '#c7a374' },
    { room: 'redCorridor', finish: 'panel', tint: '#694d3b' },
    { room: 'miningRoom', finish: 'plank', tint: '#6e4a2c' },
    { room: 'trainRoom', finish: 'panel', tint: '#6f5440' },
    { room: 'redHall', finish: 'panel', tint: '#442f27' },
    { room: 'readingRoom', finish: 'panel', tint: '#462e29' },
    { room: 'readingEast', finish: 'panel', tint: '#3a2622' },
    { room: 'fireplaceHall', finish: 'brick', tint: '#7d4630' },
    { room: 'southCorridor', finish: 'plaster', tint: '#c2a680' },
    { room: 'laundry', finish: 'tile', tint: '#e2ddd0' },
    { room: 'whiteStairs', finish: 'plaster', tint: '#cfc6b4' },
  ],
  stains: [
    { at: [995, 497], radius: [16, 9], strength: .3 },
    { at: [1008, 556], radius: [13, 7], strength: .35 },
    { at: [1084, 558], radius: [6, 10], strength: .7 },
    { at: [1130, 538], radius: [11, 8], strength: .4 },
  ],
  props: [
    // Red Stairs
    item('stair-rail', 'redStairs', 'railing', 'Brass rail up the stair', facing(977, 440, 978, 458, 'E'), 1, 'traced'),

    // North hall: two set tables, three square pillars, the north stairwell.
    item('hall-table-west', 'northHall', 'cafeTable', 'Round set table', facing(1023.5, 427, 1032.5, 436, 'S'), .76, 'traced', { variant: 2 }),
    item('hall-table-east', 'northHall', 'cafeTable', 'Round set table', facing(1037, 427, 1046, 436, 'S'), .76, 'traced', { variant: 2 }),
    item('hall-lamp', 'northHall', 'floorLamp', 'Standing lamp with a bright pool', facing(1001.5, 440, 1004.5, 443, 'S'), 1.6, 'inferred'),
    item('pillar-west', 'northHall', 'pillar', 'Square pillar', facing(1024.5, 448.3, 1031.5, 456.8, 'S'), 2.35, 'traced'),
    item('pillar-middle', 'northHall', 'pillar', 'Square pillar', facing(1055.3, 448.8, 1062.7, 456.8, 'S'), 2.35, 'traced'),
    item('pillar-east', 'northHall', 'pillar', 'Square pillar', facing(1086.2, 448.8, 1094, 456.8, 'S'), 2.35, 'traced'),
    item('gold-table', 'northHall', 'roundTable', 'Small round brass table', facing(1071.5, 449, 1080.5, 456.5, 'S'), .75, 'traced'),
    item('pillar-case', 'northHall', 'cabinet', 'Dark piece beside the middle pillar', facing(1047, 453.2, 1054.5, 456.8, 'N'), .95, 'low'),
    item('stairwell-rail', 'northHall', 'railing', 'Red rail beside the stairwell', facing(1098, 425, 1099, 437.5, 'W'), 1, 'inferred'),
    item('hall-plant', 'northHall', 'plant', 'Potted plant in the corner', facing(1130, 425, 1136, 431, 'S'), 1.4, 'traced'),
    item('hall-art', 'northHall', 'painting', 'Framed picture (dressing)', facing(993.1, 436, 993.6, 445, 'E'), 1.7, 'low', onWall),
    item('hall-sconce', 'northHall', 'wallLamp', 'Wall lamp', facing(1113.5, 420.1, 1116.5, 421.9, 'S'), 2, 'low', onWall),

    // Narrow corridor over breakable floor
    item('corridor-sconce', 'redCorridor', 'wallLamp', 'Wall lamp', facing(964.2, 460.5, 966, 463.5, 'E'), 2, 'low', onWall),

    // Mining Room
    item('ore-table', 'miningRoom', 'oreDisplay', 'Long display table with ore samples', facing(983.5, 491, 1002, 503.5, 'S'), .9, 'inferred'),
    item('mining-chandelier', 'miningRoom', 'chandelier', 'Chandelier', facing(1010, 492.5, 1017, 499.5, 'S'), 3, 'inferred', hung),
    item('mine-photo-a', 'miningRoom', 'painting', 'Framed picture (dressing)', facing(964.6, 481.5, 965.1, 490.5, 'E'), 1.7, 'low', onWall),
    item('mine-lamp', 'miningRoom', 'wallLamp', 'Wall lamp', facing(1027.8, 508, 1029.8, 511, 'W'), 2, 'low', onWall),

    // Train Room
    item('train-table', 'trainRoom', 'trainTable', 'Dark table carrying a model locomotive', facing(985.5, 531.5, 1006, 545, 'E'), .75, 'traced'),
    item('train-platform', 'trainRoom', 'trainPlatform', 'Low display with track and train', facing(967, 563.5, 1013, 576.5, 'E'), .4, 'traced',
      { heightFrom: 'tracks', replaces: ['west-banquette'] }),
    item('train-art', 'trainRoom', 'painting', 'Framed picture (dressing)', facing(964.6, 530.5, 965.1, 539.5, 'E'), 1.7, 'low', onWall),

    // Red hall and Reading Corridor: a book cabinet on the Reading Room's outer wall.
    item('hall-bookcase-north', 'redHall', 'bookshelf', 'Cabinet along the Reading Room wall', facing(1045.6, 485, 1048.8, 500, 'W'), 1.8, 'traced'),
    item('hall-bookcase-south', 'redHall', 'bookshelf', 'Cabinet along the Reading Room wall', facing(1045.6, 500, 1048.8, 515, 'W'), 1.8, 'traced'),
    item('hall-vitrine', 'redHall', 'displayCase', 'Pale display on the east side', facing(1095.5, 464, 1100, 479, 'W'), 1.1, 'inferred'),

    // Reading Room
    item('shelf-west-north', 'readingRoom', 'bookshelf', 'Bookshelves on the west wall', facing(1052.2, 486, 1055.4, 502.4, 'E'), 2.4, 'inferred'),
    item('shelf-west-south', 'readingRoom', 'bookshelf', 'Bookshelves on the west wall', facing(1052.2, 502.6, 1055.4, 519, 'E'), 2.4, 'inferred'),
    item('shelf-east-north', 'readingRoom', 'bookshelf', 'Bookshelves by the door', facing(1097.6, 485.5, 1100.8, 494.5, 'W'), 2.4, 'inferred'),
    item('shelf-east-south', 'readingRoom', 'bookshelf', 'Bookshelves by the door', facing(1097.6, 508.5, 1100.8, 520, 'W'), 2.4, 'inferred'),
    item('reading-sofa', 'readingRoom', 'sofa', 'Dark red settee', facing(1059, 496, 1065.5, 510, 'E'), .85, 'low'),
    item('reading-case', 'readingRoom', 'displayCase', 'Small display with a bright object', facing(1083, 491.5, 1088, 500.5, 'W'), 1, 'inferred',
      { replaces: ['short-display'] }),
    item('reading-chair', 'readingRoom', 'armchair', 'Red armchair', facing(1073, 495.8, 1078.6, 501.4, 'W'), .9, 'inferred'),
    item('reading-lamp', 'readingRoom', 'floorLamp', 'Standing lamp', facing(1057.2, 488, 1060.4, 491.2, 'E'), 1.6, 'traced'),
    item('reading-chandelier', 'readingRoom', 'chandelier', 'Chandelier', facing(1081.5, 511, 1089.5, 519, 'S'), 3, 'traced', hung),

    item('library-north-a', 'readingEast', 'bookshelf', 'Long bookshelves on the east wall', facing(1139.2, 460.5, 1142.6, 471.25, 'W'), 2.6, 'traced'),
    item('library-north-b', 'readingEast', 'bookshelf', 'Long bookshelves on the east wall', facing(1139.2, 471.25, 1142.6, 482, 'W'), 2.6, 'traced'),
    item('library-south-a', 'readingEast', 'bookshelf', 'Long bookshelves on the east wall', facing(1139.2, 497.5, 1142.6, 508.75, 'W'), 2.6, 'traced'),
    item('library-south-b', 'readingEast', 'bookshelf', 'Long bookshelves on the east wall', facing(1139.2, 508.75, 1142.6, 520, 'W'), 2.6, 'traced'),
    item('hearth', 'readingEast', 'fireplace', 'Lit fireplace between the shelves', facing(1137.6, 483.5, 1142.6, 496, 'W'), 1.6, 'inferred', { variant: 0 }),
    item('library-table', 'readingEast', 'readingTable', 'Reading table with lamps and books', facing(1123, 478, 1131.5, 493.5, 'W'), .76, 'inferred'),
    item('library-chair', 'readingEast', 'armchair', 'Red seat beside the table', facing(1124, 496, 1129.6, 501.6, 'N'), .9, 'low'),
    item('library-chandelier-a', 'readingEast', 'chandelier', 'Chandelier', facing(1115.5, 469, 1123, 476.5, 'S'), 3, 'traced', hung),
    item('library-chandelier-b', 'readingEast', 'chandelier', 'Chandelier', facing(1115.5, 502.5, 1123, 510, 'S'), 3, 'traced', hung),

    // Fireplace Hall
    item('banquet', 'fireplaceHall', 'banquetTable', 'Laid banquet table', facing(1046, 554, 1061, 562, 'E'), .8, 'traced'),
    item('great-fire', 'fireplaceHall', 'fireplace', 'Fireplace on the east wall', facing(1086, 552, 1090, 565.5, 'W'), 1.7, 'inferred'),
    item('fire-sconce', 'fireplaceHall', 'wallLamp', 'Wall lamp', facing(1051.5, 578.1, 1054.5, 579.9, 'N'), 2, 'low', onWall),

    // Laundry
    item('washer', 'laundry', 'washer', 'Washing machines', facing(1129, 525.5, 1138, 539, 'W'), .9, 'inferred', { replaces: ['east-case'] }),
    item('laundry-shelf', 'laundry', 'openShelving', 'Shelf with bottles on the south wall', facing(1114, 544.5, 1128, 549.3, 'N'), 1.6, 'inferred'),

    // Corridor to White Stairs
    item('corridor-lamp', 'southCorridor', 'wallLamp', 'Small pale fitting on the wall', facing(1092.4, 558.5, 1094.2, 561.5, 'E'), 2, 'inferred', onWall),
    item('stairs-sconce', 'whiteStairs', 'wallLamp', 'Wall lamp beside the stair', facing(1142.9, 571.5, 1144.9, 574.5, 'W'), 2, 'inferred', onWall),
  ],
  textiles: [
    textile('hall-runner', 'northHall', 'plain', 'Red runner', box(1031, 439.8, 1129, 449.2), 'traced', '#761b18'),
    textile('red-runner-north', 'redHall', 'plain', 'Red runner', box(1031.5, 476, 1041.5, 536), 'traced', '#761b18'),
    textile('red-runner-south', 'redHall', 'plain', 'Red runner', box(1041.5, 525, 1090, 536), 'traced', '#761b18'),
    textile('stair-runner', 'redStairs', 'plain', 'Red stair carpet', box(967.5, 431, 988, 458), 'traced', '#861816'),
    textile('reading-rug', 'readingRoom', 'persian', 'Dark red carpet', box(1061, 488, 1095, 516), 'low', '#6a1c18'),
    textile('library-rug', 'readingEast', 'persian', 'Dark red carpet', box(1108, 463, 1134, 518), 'low', '#6a1c18'),
    textile('train-shadow', 'trainRoom', 'plain', 'Dark mat players walk over', box(993, 551, 1018, 561), 'inferred', '#5c4034'),
  ],
  // Fitted outward scale (research/rendering/floor_scale_sweep.mjs); pools raised so the dark rooms read.
  floorScale: 1.01,
  lights: ([
    pool(1004, 441, '#fff2d8', 1.1, 4.5),
    pool(1035, 432, '#ffd09a', .8, 3.5),
    pool(1076, 445, '#ffc488', .8, 4),
    pool(1125, 440, '#ffd8a8', .9, 4.5),
    pool(980, 444, '#ff7a48', .7, 3.5),
    pool(997, 468, '#ff9a60', .5, 3.5),
    pool(1013, 496, '#ffcf8a', 1, 4.5),
    pool(980, 497, '#ffb870', .6, 3.5),
    pool(995, 540, '#ffc888', .9, 4.5),
    pool(985, 570, '#cfe0ff', .8, 3.5),
    pool(1038, 500, '#ffb068', .65, 3.5),
    pool(1065, 530, '#ffb878', .6, 3.5),
    pool(1058, 490, '#ff9a48', .8, 2.5),
    pool(1085, 515, '#ffc888', .9, 3.5),
    pool(1119, 473, '#ffcc90', .9, 3.5),
    pool(1119, 506, '#ffcc90', .9, 3.5),
    pool(1137, 489, '#ff6a20', 1.2, 3),
    pool(1052, 558, '#ffc070', .9, 4),
    pool(1086, 558, '#ff6a20', 1.2, 3.5),
    pool(1128, 535, '#eef4ff', .8, 3.5),
    pool(1100, 560, '#ffd8b0', .6, 4),
    pool(1127, 567, '#cfdcff', .7, 3.5),
  ] satisfies LightPool[]).map(light => ({ ...light, intensity: light.intensity * 1.3 })),
  stairwells: STAIRS_2F,
  phantomWalls: [],
};
