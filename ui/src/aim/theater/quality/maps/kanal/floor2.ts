/**
 * Kanal 2F on sheet 3: radio room, coast guard meeting and lounge in the west building, the
 * bridge, and the map, projector, security, kitchen, model and museum rooms in the east one.
 * The sheet's red hatching marks floors that can be shot through, not a red floor, and its
 * yellow squares are floor traps: furniture is kept off them.
 */
import type { FloorPack } from '../../pack.ts';
import { box, COOL, facing, item, onWall, PALE, pool, rooms, textile, WARM } from './shared.ts';
import { STAIRS_2F } from './stairs.ts';

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 3, image: '/blueprints/kanal-3.jpg', size: [1600, 900], sha256: '34b4b0ccf99c4a43ab151dbe017bfa606ad110edcb031c651785c5d1ad916ca4' },
  ...rooms({
    upperHall: {
      outline: [[842, 387], [969, 387], [969, 419], [953, 419], [953, 404], [936, 404], [936, 420], [910, 420], [910, 471], [893, 471], [893, 402], [856, 402], [856, 412], [842, 412]],
      floor: ['concrete', .45, '#8a8a82'], wall: ['plaster', '#b9bcb0'],
    },
    radio: { outline: [[842, 413], [856, 413], [856, 404], [891, 404], [891, 473], [876, 493], [842, 493]], floor: ['wood', .35, '#7a5638'], wall: ['panel', '#6d5a46'] },
    meeting: { outline: [[842, 496], [877, 496], [894, 473], [909, 473], [909, 553], [842, 553]], floor: ['carpet', .2, '#536272'], wall: ['panel', '#72604b'] },
    archives: { outline: box(842, 556, 909, 584), floor: ['wood', .45, '#70503a'], wall: ['plaster', '#b0a48d'] },
    reception: { outline: box(913, 556, 969, 584), floor: ['stone', .25, '#a69d8c'], wall: ['panel', '#7d6248'] },
    meetingHall: { outline: [[913, 455], [928, 455], [928, 535], [969, 535], [969, 554], [913, 554]], floor: ['tile', .3, '#8d8f8c'], wall: ['plaster', '#c0beb3'] },
    whiteStairs: { outline: box(929, 502, 969, 533), floor: ['concrete', .4, '#9a978e'], wall: ['plaster', '#c0beb3'] },
    lounge: { outline: [[913, 421], [969, 421], [969, 500], [930, 500], [930, 453], [913, 453]], floor: ['parquet', .25, '#8d6540'], wall: ['plaster', '#c4b497'] },
    bridge: { outline: box(970, 535, 1032, 556), floor: ['metal', .35, '#8e9599'], wall: ['metal', '#9aa3a8'] },
    projector: { outline: box(1035, 421, 1069, 469), floor: ['carpet', .2, '#5a5f66'], wall: ['panel', '#5f5349'] },
    mapRoom: { outline: [[1071, 421], [1132, 421], [1132, 499], [1091, 499], [1091, 469], [1071, 469]], floor: ['parquet', .25, '#93724e'], wall: ['panel', '#66553f'] },
    security: { outline: box(1035, 472, 1068, 532), floor: ['carpet', .25, '#6b4a48'], wall: ['plaster', '#a9a398'] },
    vestibule: { outline: box(1071, 471, 1089, 499), floor: ['tile', .35, '#6f7172'], wall: ['plaster', '#b7b4a9'] },
    kitchen: { outline: box(1134, 421, 1172, 499), floor: ['tile', .3, '#bdb3a0'], wall: ['tile', '#ddd8c8'] },
    greenStairs: { outline: [[1175, 421], [1190, 421], [1190, 480], [1204, 480], [1204, 499], [1175, 499]], floor: ['concrete', .5, '#7d7a72'], wall: ['block', '#98948a'] },
    mapCorridor: { outline: [[1087, 501], [1189, 501], [1189, 549], [1174, 549], [1174, 519], [1087, 519]], floor: ['stone', .3, '#a9a294'], wall: ['plaster', '#c6c0ae'] },
    modelHall: { outline: box(1071, 501, 1086, 536), floor: ['stone', .3, '#a9a294'], wall: ['plaster', '#c6c0ae'] },
    museum: { outline: [[1122, 521], [1173, 521], [1173, 549], [1134, 549], [1134, 570], [1122, 570]], floor: ['parquet', .2, '#8a623f'], wall: ['panel', '#5e4a39'] },
    redStairs: { outline: box(1087, 520, 1119, 549), floor: ['concrete', .45, '#8c847a'], wall: ['block', '#9d948a'] },
    model: { outline: [[1036, 535], [1071, 535], [1071, 536], [1085, 536], [1085, 566], [1036, 566]], floor: ['wood', .3, '#80593a'], wall: ['panel', '#6b5138'] },
  }),
  props: [
    // North corridor and radio hallway.
    item('hall-light', 'upperHall', 'wallLamp', 'Lamp on the north wall', facing(902, 387, 906.5, 388.6, 'S'), 2.2, 'traced', { ...onWall, variant: 3 }),
    item('hall-pipes', 'upperHall', 'pipeRun', 'Radio cabling', facing(908, 424, 910, 456, 'W'), 2.4, 'low', { ...onWall, variant: 2 }),
    // Radio room.
    item('radio-desk', 'radio', 'consoleBank', 'Radio desk with its white screen board', facing(862, 424.5, 877, 445, 'W'), 1.3, 'inferred'),
    item('radio-chair', 'radio', 'officeChair', 'Operator chair', facing(855.5, 431, 860, 435.5, 'E'), 1.05, 'low'),
    item('radio-rack-a', 'radio', 'serverRack', 'Dark radio cabinet on the west wall', facing(843.5, 430, 847.5, 441.5, 'E'), 1.8, 'inferred', { variant: 2 }),
    item('radio-rack-b', 'radio', 'filingCabinet', 'Dark cabinet on the west wall', facing(843.5, 450.5, 848, 460, 'E'), 1.3, 'inferred', { variant: 2 }),
    item('radio-map', 'radio', 'painting', 'Coast chart on the north wall', facing(859, 403.2, 873, 403.75, 'S'), 1.7, 'inferred', { ...onWall, variant: 3 }),
    item('radio-crate', 'radio', 'crate', 'Tan box', facing(880, 461.5, 889, 468, 'N'), .7, 'traced', { color: '#a58a5c' }),
    item('radio-mast', 'radio', 'antennaStand', 'Dark cross-shaped stand', facing(851.5, 478, 860.5, 489, 'E'), 1.9, 'low'),
    // Coast guard meeting (bomb site).
    item('cg-table', 'meeting', 'briefingTable', 'Round table with the sector chart', facing(872.5, 510, 894, 532, 'N'), 1.05, 'traced'),
    item('cg-side-table', 'meeting', 'table', 'Small table on the west wall', facing(844.5, 504, 857, 510.5, 'E'), .95, 'inferred', { variant: 3 }),
    item('cg-drum', 'meeting', 'trashBin', 'Dark round item by the west wall', facing(843.5, 532, 847.5, 537, 'E'), .8, 'low'),
    item('cg-cabinet-n', 'meeting', 'cabinet', 'Dark unit on the east wall', facing(903.5, 497, 907.5, 504.5, 'W'), 1.1, 'inferred', { variant: 1 }),
    item('cg-cabinet-s', 'meeting', 'cabinet', 'Pale cabinet on the east wall', facing(903.5, 541.5, 907.5, 551, 'W'), 1.2, 'traced', { variant: 0 }),
    item('cg-chair', 'meeting', 'chair', 'Spare chair', facing(862, 542, 866, 546, 'N'), .92, 'inferred', { variant: 2 }),
    item('cg-ring', 'meeting', 'lifeRing', 'Coast guard lifebuoy', facing(908.6, 529, 910, 534, 'W'), 1.6, 'low', { ...onWall }),
    // Archives.
    item('archive-shelf-a', 'archives', 'bookshelf', 'Archive shelving on the south wall', facing(844, 579, 858.5, 582.5, 'N'), 2.1, 'traced', { variant: 2 }),
    item('archive-shelf-b', 'archives', 'bookshelf', 'Archive shelving on the south wall', facing(859, 579, 873.5, 582.5, 'N'), 2.1, 'traced', { variant: 2 }),
    item('archive-cabinet', 'archives', 'filingCabinet', 'Cabinet block', facing(884, 572.5, 888.5, 582, 'W'), 1.32, 'traced'),
    item('archive-boxes', 'archives', 'boxStack', 'Boxes of files', facing(862, 558, 869.5, 562.5, 'S'), .9, 'inferred', { variant: 1 }),
    item('archive-west', 'archives', 'filingCabinet', 'Cabinet on the west wall', facing(843.5, 562, 847.5, 571, 'E'), 1.32, 'inferred', { variant: 2 }),
    item('archive-east-shelf', 'archives', 'openShelving', 'Archive boxes on the east wall', facing(902, 562, 907, 580, 'W'), 2, 'low', { variant: 2 }),
    // Reception.
    item('reception-desk', 'reception', 'counter', 'Dark curved desk', facing(924, 561.5, 941.5, 567.5, 'N'), 1.25, 'traced', { variant: 0 }),
    item('reception-chair', 'reception', 'officeChair', 'Desk chair', facing(930, 569, 934, 573.5, 'N'), 1.05, 'low', { variant: 2 }),
    item('reception-bench', 'reception', 'bench', 'Waiting bench', facing(964, 562, 967.5, 576, 'W'), .85, 'low', { variant: 2 }),
    item('reception-plant', 'reception', 'plant', 'Potted plant', facing(915, 576, 920, 581, 'N'), 1.3, 'low'),
    item('reception-ring', 'reception', 'lifeRing', 'Lifebuoy', facing(961, 582.6, 966, 584, 'N'), 1.6, 'low', { ...onWall }),
    // Meeting hallway and bridge.
    item('hall-board', 'meetingHall', 'painting', 'Notice board', facing(913, 520, 913.55, 532, 'E'), 1.6, 'low', { ...onWall, variant: 3 }),
    item('bridge-rail-light-a', 'bridge', 'wallLamp', 'Bridge lamp', facing(984, 555, 986, 556.4, 'N'), 2.1, 'low', { ...onWall, variant: 1 }),
    item('bridge-rail-light-b', 'bridge', 'wallLamp', 'Bridge lamp', facing(1000, 533, 1002, 534.4, 'S'), 2.1, 'low', { ...onWall, variant: 1 }),
    // Lounge (bomb site).
    item('lounge-pool', 'lounge', 'poolTable', 'Green table read as a pool table', facing(935, 435, 948, 444.5, 'E'), .9, 'inferred', { replaces: ['green-table'] }),
    item('lounge-sofa', 'lounge', 'sofa', 'Pale seat along the west side', facing(919.5, 428, 926.5, 444, 'E'), .85, 'inferred', { replaces: ['pale-bank'], variant: 2 }),
    item('lounge-cabinet', 'lounge', 'cabinet', 'Dark unit on the east wall', facing(963, 477.5, 967, 485.5, 'W'), 1.1, 'inferred'),
    item('lounge-bar', 'lounge', 'barCounter', 'Bar shelf under the white items', facing(914.3, 429, 918.5, 443, 'E'), 1.4, 'low'),
    item('lounge-tv', 'lounge', 'tv', 'Wall screen', facing(966.4, 431, 967.8, 443, 'W'), 1.6, 'low', { ...onWall, variant: 1 }),
    item('lounge-armchair', 'lounge', 'armchair', 'Armchair', facing(950, 486, 956, 492, 'N'), .95, 'low', { variant: 2 }),
    item('lounge-plant', 'lounge', 'plant', 'Potted plant', facing(961, 489, 966, 494, 'N'), 1.4, 'low', { variant: 1 }),
    // Projector room.
    item('proj-table', 'projector', 'projectorTable', 'Table with the projector', facing(1044, 440.5, 1055, 457.5, 'N'), 1.05, 'inferred', { replaces: ['west-case'] }),
    item('proj-screen', 'projector', 'projectionScreen', 'Projection screen', facing(1041, 421, 1063, 423, 'S'), 1.8, 'low', { ...onWall }),
    item('proj-shelf', 'projector', 'bookshelf', 'Shelf in the north east corner', facing(1063.5, 424, 1067, 431, 'W'), 1.8, 'low', { variant: 3 }),
    item('proj-chair-a', 'projector', 'chair', 'Audience chair', facing(1039, 444, 1043, 448, 'E'), .92, 'low', { variant: 1 }),
    item('proj-chair-b', 'projector', 'chair', 'Audience chair', facing(1040, 460, 1044, 464, 'N'), .92, 'low', { variant: 1 }),
    item('proj-chair-c', 'projector', 'chair', 'Audience chair', facing(1051, 460, 1055, 464, 'N'), .92, 'low', { variant: 1 }),
    // Map room (bomb site).
    item('map-table', 'mapRoom', 'chartTable', 'Large sea chart table', facing(1081, 440, 1108, 455, 'S'), 1.2, 'traced'),
    item('map-screens', 'mapRoom', 'monitorWall', 'Dark unit with a lit screen on the east side', facing(1124, 438, 1130, 456, 'W'), 1.9, 'inferred'),
    item('map-drawers', 'mapRoom', 'filingCabinet', 'Chart drawers', facing(1103, 422.5, 1112.5, 427, 'S'), 1.1, 'traced', { variant: 1 }),
    item('map-crate', 'mapRoom', 'crate', 'Box in the north west corner', facing(1073, 422.5, 1079, 428, 'S'), .6, 'traced'),
    item('map-desk', 'mapRoom', 'table', 'Orange-brown table in the south bay', facing(1104, 473, 1112, 485, 'N'), .76, 'inferred'),
    item('map-globe', 'mapRoom', 'floorGlobe', 'Globe', facing(1122, 488, 1128.5, 494.5, 'W'), 1.3, 'low'),
    item('map-wall-chart', 'mapRoom', 'painting', 'Chart on the north wall', facing(1084, 421, 1098, 421.55, 'S'), 1.7, 'low', { ...onWall, variant: 3 }),
    // Security room (bomb site).
    item('security-desk', 'security', 'monitorDesk', 'Security console', facing(1053.5, 481.5, 1060, 496.5, 'W'), 1.35, 'traced', { variant: 2 }),
    item('security-chair', 'security', 'officeChair', 'Console chair', facing(1047, 486, 1051.5, 490.5, 'E'), 1.05, 'inferred'),
    item('security-wall', 'security', 'monitorWall', 'Monitor strip along the east wall', facing(1060, 500, 1065.5, 527, 'W'), 1.9, 'inferred'),
    // Kitchen.
    item('kitchen-fridge', 'kitchen', 'fridge', 'Fridge', facing(1141, 422, 1148.5, 427, 'S'), 1.85, 'inferred'),
    item('kitchen-run-n', 'kitchen', 'kitchenCounter', 'Counter on the east wall', facing(1166, 428, 1170.5, 450, 'W'), 1.25, 'traced', { variant: 2 }),
    item('kitchen-sink', 'kitchen', 'kitchenSink', 'Sink', facing(1166, 450.5, 1170.5, 462, 'W'), 1.2, 'inferred', { variant: 2 }),
    item('kitchen-stove', 'kitchen', 'stove', 'Range', facing(1166, 462.5, 1170.5, 471, 'W'), 1.1, 'inferred'),
    item('kitchen-run-s', 'kitchen', 'kitchenCounter', 'Counter on the east wall', facing(1166, 471.5, 1170.5, 488, 'W'), 1.25, 'inferred', { variant: 2 }),
    item('kitchen-chair-a', 'kitchen', 'chair', 'Chair', facing(1136, 445, 1140, 449, 'E'), .92, 'traced', { variant: 1 }),
    item('kitchen-chair-b', 'kitchen', 'chair', 'Chair', facing(1136, 473.5, 1140, 477.5, 'E'), .92, 'traced', { variant: 1 }),
    item('kitchen-table', 'kitchen', 'roundTable', 'Cafe table', facing(1143.5, 457, 1151.5, 465, 'E'), .95, 'low', { variant: 1 }),
    // Map corridor.
    item('corridor-bench-a', 'mapCorridor', 'bench', 'Bench along the partition', facing(1131, 513.5, 1148, 517.5, 'N'), .8, 'traced', { variant: 1 }),
    item('corridor-bench-b', 'mapCorridor', 'bench', 'Bench along the partition', facing(1151, 513.5, 1168, 517.5, 'N'), .8, 'traced', { variant: 1 }),
    item('corridor-rail', 'mapCorridor', 'pipeRun', 'Pale run on the east wall', facing(1186.6, 505, 1188.6, 534, 'W'), 2.2, 'inferred', { ...onWall }),
    // Museum.
    item('museum-case-model', 'museum', 'displayCase', 'Blue and white exhibit under the partition', facing(1131, 522.5, 1143, 527.5, 'S'), 1.25, 'inferred', { variant: 0 }),
    item('museum-case-medals', 'museum', 'displayCase', 'Exhibit case', facing(1149, 522.5, 1163, 527, 'S'), 1.2, 'inferred', { variant: 2 }),
    item('museum-case-a', 'museum', 'displayCase', 'Long case on the south wall', facing(1137, 542.5, 1152, 547, 'N'), 1.2, 'traced', { variant: 1 }),
    item('museum-case-b', 'museum', 'displayCase', 'Long case on the south wall', facing(1154, 542.5, 1169, 547, 'N'), 1.2, 'traced', { variant: 0 }),
    item('museum-nook', 'museum', 'bookshelf', 'Brown unit in the south nook', facing(1122.5, 551, 1126, 567, 'E'), 1.9, 'inferred', { variant: 2 }),
    // Model room.
    item('model-ship', 'model', 'shipModel', 'Model cutter in its case', facing(1045.5, 544.5, 1062, 554.5, 'E'), 1.55, 'inferred'),
    item('model-case-n', 'model', 'displayCase', 'Tall case on the east side', facing(1079, 537, 1083.5, 549, 'W'), 1.9, 'inferred', { variant: 2 }),
    item('model-case-s', 'model', 'displayCase', 'Case on the east side', facing(1079, 550, 1083.5, 562, 'W'), 1.9, 'inferred', { variant: 2 }),
    item('model-globe', 'model', 'floorGlobe', 'Pale round object', facing(1070, 553.5, 1077, 560.5, 'W'), 1.2, 'low'),
    item('model-painting', 'model', 'painting', 'Seascape', facing(1036, 544, 1036.55, 558, 'E'), 1.7, 'low', { ...onWall }),
  ],
  textiles: [
    textile('lounge-rug', 'lounge', 'plain', 'Pale rug under the green table', box(933, 428, 966, 459), 'traced', '#a59a86'),
    textile('cg-rug', 'meeting', 'plain', 'Carpet inset under the table', box(866, 503, 901, 540), 'low', '#3f4c5c'),
    textile('projector-rug', 'projector', 'plain', 'Carpet runner', box(1041, 436, 1058, 462), 'low', '#484d55'),
    textile('model-rug', 'model', 'persian', 'Runner under the model', box(1040, 540, 1068, 559), 'low', '#6e3b34'),
  ],
  lights: [
    pool(860, 395, WARM, .9, 4), pool(902, 398, COOL, 1, 5), pool(902, 450, COOL, .9, 4), pool(945, 395, COOL, .9, 4),
    pool(866, 430, WARM, 1.2, 5), pool(866, 472, WARM, .9, 4.5),
    pool(883, 520, PALE, 1.3, 5.5), pool(854, 540, WARM, .8, 4), pool(898, 490, WARM, .8, 4),
    pool(866, 570, WARM, 1.1, 4.5), pool(896, 570, WARM, .8, 3.5), pool(940, 570, WARM, 1.2, 5),
    pool(920, 485, PALE, .9, 4), pool(920, 540, PALE, .9, 4), pool(948, 516, PALE, .9, 4),
    pool(942, 440, WARM, 1.2, 5.5), pool(950, 484, WARM, 1, 4.5), pool(1000, 546, COOL, 1, 6),
    pool(1050, 446, PALE, .9, 4.5), pool(1095, 444, PALE, 1.3, 5.5), pool(1110, 484, WARM, 1, 4),
    pool(1052, 490, COOL, 1.1, 5), pool(1052, 520, COOL, .8, 4), pool(1080, 486, PALE, .8, 3.5),
    pool(1154, 446, COOL, 1.2, 5.5), pool(1154, 484, COOL, .9, 4.5), pool(1182, 490, PALE, .9, 4),
    pool(1110, 510, PALE, .9, 4.5), pool(1150, 510, PALE, 1, 5), pool(1180, 535, PALE, .8, 4), pool(1078, 515, PALE, .8, 4),
    pool(1140, 536, WARM, 1.1, 4.5), pool(1163, 536, WARM, .9, 4), pool(1103, 535, PALE, .8, 4),
    pool(1054, 550, WARM, 1.2, 5),
  ],
  stains: [{ at: [920, 500], radius: [6, 30], strength: .2 }, { at: [1000, 545], radius: [22, 6], strength: .25 }],
  stairwells: STAIRS_2F,
  phantomWalls: [],
  floorScale: 1.03,
};
