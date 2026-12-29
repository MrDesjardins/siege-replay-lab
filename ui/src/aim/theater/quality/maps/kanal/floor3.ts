/**
 * Kanal 3F on sheet 4: control, radar and server rooms of the east building, the upper
 * bridge and the west building's flat roof with its plant, which players walk. The roof is
 * outside the published footprint, so it is painted as extraFloor.
 */
import type { FloorPack } from '../../pack.ts';
import { box, COOL, facing, item, onWall, PALE, pool, rooms, textile, WARM } from './shared.ts';
import type { Vec2 } from '../../../../types';

const ROOF: Vec2[] = [[840, 384], [920, 384], [920, 450], [973, 450], [973, 499], [916, 499], [916, 535], [973, 535], [973, 586], [840, 586]];
const ROOF_WALK = box(975, 537, 1041, 555);

export const floor3: FloorPack = {
  source: { floor: '3F', sheet: 4, image: '/blueprints/kanal-4.jpg', size: [1600, 900], sha256: '6c789ae36e7a5688238015cf674ff8cfcb3f137f23d6c1f2e4c9de9f6d4c112d' },
  ...rooms({
    roofDeck: { outline: ROOF, floor: ['concrete', .7, '#aa9e88'], wall: ['block', '#b4aa96'] },
    bridgeRoof: { outline: ROOF_WALK, floor: ['concrete', .6, '#96918a'], wall: ['metal', '#9aa3a8'] },
    blueStairs: { outline: box(926, 386, 970, 420), floor: ['concrete', .45, '#8a8a82'], wall: ['plaster', '#b9bcb0'] },
    printer: { outline: box(926, 421, 970, 448), floor: ['tile', .3, '#9c968a'], wall: ['plaster', '#bdb8aa'] },
    upperBridge: { outline: box(973, 407, 1032, 432), floor: ['metal', .35, '#8e9599'], wall: ['metal', '#9aa3a8'] },
    whiteStairs: { outline: box(917, 501, 973, 534), floor: ['concrete', .45, '#8d857b'], wall: ['plaster', '#b8b2a4'] },
    control: { outline: [[1033, 403], [1099, 403], [1099, 448], [1043, 448], [1043, 433], [1033, 433]], floor: ['metal', .25, '#7b8388'], wall: ['panel', '#4f5a62'] },
    radar: { outline: [[1044, 451], [1099, 451], [1099, 479], [1122, 479], [1122, 500], [1044, 500]], floor: ['tile', .25, '#6f787e'], wall: ['panel', '#505c66'] },
    server: { outline: [[1101, 420], [1165, 420], [1165, 499], [1124, 499], [1124, 478], [1101, 478]], floor: ['tile', .2, '#858d92'], wall: ['metal', '#7d878e'] },
    serverCorridor: { outline: [[1167, 420], [1199, 420], [1199, 482], [1182, 482], [1182, 520], [1167, 520]], floor: ['concrete', .45, '#72706a'], wall: ['block', '#918d84'] },
    radarCorridor: { outline: [[1100, 501], [1166, 501], [1166, 521], [1100, 521]], floor: ['tile', .35, '#8e8779'], wall: ['plaster', '#b6b0a0'] },
    roofEntry: { outline: [[1092, 521], [1128, 521], [1128, 554], [1092, 554]], floor: ['concrete', .45, '#8c847a'], wall: ['block', '#9d948a'] },
    renovations: { outline: box(1043, 502, 1072, 535), floor: ['concrete', .7, '#8b7d68'], wall: ['block', '#a39a88'] },
    closet: { outline: box(1074, 502, 1090, 535), floor: ['concrete', .5, '#7f776b'], wall: ['plaster', '#aaa497'] },
  }),
  extraFloor: [ROOF, box(974.5, 536.5, 1041.5, 555.5), box(917, 501, 973, 534)],
  props: [
    // West roof plant.
    item('roof-ac-nw', 'roofDeck', 'acUnit', 'Three-fan unit', facing(880, 425, 896, 444, 'E'), 1.2, 'traced'),
    item('roof-ac-mid', 'roofDeck', 'acUnit', 'Three-fan unit', facing(937.5, 486.5, 959, 498, 'S'), 1.2, 'traced'),
    item('roof-ac-sw', 'roofDeck', 'acUnit', 'Three-fan unit', facing(860, 522.5, 874, 540, 'E'), 1.2, 'traced'),
    item('roof-ac-s', 'roofDeck', 'acUnit', 'Three-fan unit', facing(913.5, 553.5, 932, 567.5, 'S'), 1.2, 'traced'),
    item('roof-box-a', 'roofDeck', 'acUnit', 'Pale roof box', facing(887, 453.5, 896, 470, 'E'), .8, 'traced'),
    item('roof-box-b', 'roofDeck', 'acUnit', 'Low roof box', facing(909, 476, 927, 482, 'S'), .7, 'traced'),
    item('roof-duct-ew', 'roofDeck', 'ventDuct', 'Grey duct run', facing(864, 548, 911, 555, 'E'), .55, 'traced'),
    item('roof-duct-ns', 'roofDeck', 'ventDuct', 'Grey duct run', facing(861.5, 541, 867.5, 547.5, 'S'), .55, 'traced'),
    item('roof-vent-a', 'roofDeck', 'crate', 'Small roof vent', facing(872, 487.5, 878, 495, 'E'), .6, 'traced', { variant: 2, color: '#c9c6ba' }),
    item('roof-vent-b', 'roofDeck', 'crate', 'Small roof vent', facing(881, 505, 887.5, 512.5, 'E'), .6, 'traced', { variant: 2, color: '#c9c6ba' }),
    item('roof-dish', 'roofDeck', 'satDish', 'Round equipment at the north end', facing(877, 399, 895, 417, 'E'), 1.6, 'inferred'),
    // Printer room.
    item('print-bench', 'printer', 'printStation', 'Dark bench on the south wall', facing(940, 440, 960, 446, 'N'), 1.15, 'inferred'),
    item('print-shelf', 'printer', 'openShelving', 'Paper stores', facing(928, 424, 932.5, 440, 'E'), 2, 'low', { variant: 2 }),
    item('print-cabinet', 'printer', 'filingCabinet', 'Cabinet', facing(960.5, 423, 966, 427, 'S'), 1.32, 'low'),
    // Upper bridge.
    item('bridge-box', 'upperBridge', 'crate', 'Small dark item by the south wall', facing(1000, 423.5, 1008.5, 429, 'N'), .5, 'inferred', { variant: 1 }),
    item('bridge-lamp', 'upperBridge', 'wallLamp', 'Bridge lamp', facing(990, 407, 992, 408.4, 'S'), 2.1, 'low', { ...onWall, variant: 1 }),
    // Control room.
    item('control-north', 'control', 'consoleBank', 'Grey bank along the north wall', facing(1047, 406.5, 1091, 413, 'S'), 1.35, 'inferred'),
    item('control-west', 'control', 'consoleBank', 'West arm of the grey bank', facing(1044, 414, 1051, 429, 'E'), 1.3, 'inferred'),
    item('control-east', 'control', 'consoleBank', 'East arm of the grey bank', facing(1086, 414, 1093, 429, 'W'), 1.3, 'inferred'),
    item('control-chair-a', 'control', 'officeChair', 'Console chair', facing(1060, 414.5, 1064.5, 419, 'N'), 1.05, 'low'),
    item('control-chair-b', 'control', 'officeChair', 'Console chair', facing(1076, 414.5, 1080.5, 419, 'N'), 1.05, 'low'),
    item('control-rail', 'control', 'pipeRun', 'Grey run down the east wall', facing(1097, 405, 1099, 431, 'W'), 1.9, 'inferred', { ...onWall }),
    // Radar room (bomb site).
    item('radar-console', 'radar', 'radarConsole', 'Radar island with round scopes', facing(1058, 468.5, 1076, 488, 'E'), 1.45, 'traced', { replaces: ['center-desk'] }),
    item('radar-chair-w', 'radar', 'officeChair', 'Operator chair', facing(1051.5, 475, 1056, 479.5, 'E'), 1.05, 'low'),
    item('radar-chair-e', 'radar', 'officeChair', 'Operator chair', facing(1078, 479, 1082.5, 483.5, 'W'), 1.05, 'low'),
    item('radar-plot', 'radar', 'monitorWall', 'Plot screens on the west wall', facing(1044.5, 455, 1048.5, 476, 'E'), 1.9, 'low'),
    item('radar-rack', 'radar', 'serverRack', 'Signal cabinet', facing(1110, 493.5, 1120, 498.5, 'N'), 2, 'low', { variant: 1 }),
    // Server room (bomb site).
    item('server-row-n', 'server', 'serverRack', 'Racks along the east side', facing(1153.5, 423, 1160.5, 437.5, 'W'), 2.1, 'traced'),
    item('server-row-n2', 'server', 'serverRack', 'Racks along the east side', facing(1153.5, 438, 1160.5, 452.5, 'W'), 2.1, 'traced', { variant: 2 }),
    item('server-row-s', 'server', 'serverRack', 'Racks along the east side', facing(1153.5, 468, 1160.5, 482, 'W'), 2.1, 'traced'),
    item('server-row-s2', 'server', 'serverRack', 'Racks along the east side', facing(1153.5, 482.5, 1160.5, 496.5, 'W'), 2.1, 'traced', { variant: 2 }),
    item('server-north', 'server', 'serverRack', 'Grey cabinet beside the floor trap', facing(1120, 421.5, 1129.5, 429, 'S'), 2, 'traced', { variant: 1 }),
    item('server-terminal', 'server', 'monitorDesk', 'Dark desk with a pale unit', facing(1121, 449, 1137, 456, 'S'), 1.3, 'traced', { variant: 2, replaces: ['short-grey-case'] }),
    item('server-case', 'server', 'crate', 'Angled grey case', { from: [1123, 474], to: [1131, 469.5], width: 5 }, .7, 'inferred', { variant: 2 }),
    // Corridors.
    item('server-hall-pipes', 'serverCorridor', 'pipeRun', 'Cable run', facing(1196.8, 430, 1198.8, 478, 'W'), 2.3, 'inferred', { ...onWall }),
    item('radar-hall-lamp', 'radarCorridor', 'wallLamp', 'Emergency light', facing(1147, 519, 1149, 520.6, 'N'), 2.2, 'low', { ...onWall, variant: 3 }),
    // Renovations and closet.
    item('reno-lumber', 'renovations', 'lumberStack', 'Long stripes read as stacked timber and poles', facing(1055, 505.5, 1067, 531, 'S'), .9, 'inferred'),
    item('reno-sacks', 'renovations', 'pallet', 'Bagged material', facing(1046, 519.5, 1053.5, 530, 'E'), .7, 'low', { variant: 2 }),
    item('reno-bucket', 'renovations', 'barrel', 'Paint drum', facing(1063, 526, 1066.5, 530, 'W'), .7, 'low', { variant: 0 }),
    item('closet-shelf', 'closet', 'openShelving', 'Shelving', facing(1084, 507, 1089, 528, 'W'), 2, 'inferred', { variant: 2 }),
  ],
  textiles: [
    textile('roof-patch-n', 'roofDeck', 'rubber', 'Blue roof patch', box(850, 410, 874, 431), 'traced', '#8a96a4'),
    textile('roof-patch-s', 'roofDeck', 'rubber', 'Blue roof patch', box(877, 558, 901, 569), 'traced', '#8a96a4'),
    textile('reno-tarp', 'renovations', 'tarp', 'Dust sheet', [[1045, 517], [1064, 516], [1067, 534], [1045, 533]], 'low', '#6f8a96'),
  ],
  lights: [
    pool(870, 420, PALE, .9, 6), pool(930, 465, PALE, .9, 6), pool(875, 510, PALE, .9, 6), pool(930, 565, PALE, .9, 6), pool(875, 565, PALE, .8, 5),
    pool(1008, 546, PALE, .8, 6),
    pool(948, 400, COOL, .9, 4), pool(948, 436, WARM, 1.1, 4.5), pool(1002, 420, COOL, 1, 6), pool(945, 518, PALE, 1, 5),
    pool(1070, 424, COOL, 1.2, 5.5), pool(1050, 420, COOL, .8, 4),
    pool(1067, 478, COOL, 1.2, 5.5), pool(1090, 492, COOL, .8, 4), pool(1112, 490, COOL, .8, 3.5),
    pool(1133, 440, COOL, 1.2, 5.5), pool(1140, 482, COOL, 1.1, 5), pool(1182, 460, PALE, .9, 4.5), pool(1175, 505, PALE, .8, 4),
    pool(1125, 511, WARM, 1, 5), pool(1108, 537, WARM, .9, 4), pool(1058, 515, WARM, 1.1, 4.5), pool(1082, 516, WARM, .8, 3.5),
  ],
  stains: [
    { at: [890, 470], radius: [16, 12], strength: .3 }, { at: [935, 525], radius: [14, 10], strength: .3 }, { at: [870, 560], radius: [14, 9], strength: .35 },
    { at: [1056, 518], radius: [12, 14], strength: .4 },
  ],
  stairwells: [],
  phantomWalls: [],
  floorScale: 1.02,
};
