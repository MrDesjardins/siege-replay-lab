/**
 * Villa basement, traced on the 1600x900 sheet 1: the wine cellar, the art storage and old
 * office that make up the bomb site, the tasting rooms and the garage. Room names come from
 * the project's room labels. Black dots with a highlight are read as hung lamps: they are
 * light pools only.
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, pool, textile } from './shared.ts';
import { STAIRS_B } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  backStairs: box(1010, 202, 1048, 261),
  cells: box(1019, 264, 1048, 312),
  passage: box(1051, 267, 1067, 312),
  wine: [[1051, 202], [1159, 202], [1159, 244], [1146, 244], [1146, 219], [1115, 219], [1115, 264], [1051, 264]],
  closet: box(1118, 223, 1142, 244),
  pantryStairs: box(1160, 202, 1186, 244),
  ramp: box(1189, 202, 1213, 247),
  garage: [[1176, 248], [1189, 248], [1189, 247], [1213, 247], [1213, 241], [1228, 241], [1228, 311], [1176, 311]],
  artStudy: box(1070, 267, 1114, 312),
  artStore: box(1070, 317, 1113, 358),
  lowerHall: [[1019, 317], [1066, 317], [1066, 358], [1025, 358], [1025, 340], [1019, 340]],
  tasting: box(1025, 364, 1064, 397),
  redStairs: box(1070, 364, 1113, 397),
  redHall: box(1118, 316, 1140, 355),
  office: box(1118, 249, 1173, 311),
};

export const floorB: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/villa-1.jpg', size: [1600, 900],
    sha256: 'd62fd2da3e48979d45645c4c9b5f809a851278e77b3bf00fbc6f54020a035106' },
  rooms,
  regions: [
    { room: 'backStairs', finish: 'stone', grime: .35, tint: '#8a7660', polygon: box(1008, 199, 1049, 262) },
    { room: 'cells', finish: 'wood', grime: .45, tint: '#6b4a32', polygon: box(1017, 262, 1049, 314) },
    { room: 'passage', finish: 'concrete', grime: .5, tint: '#66635e', polygon: box(1049, 265, 1069, 314) },
    { room: 'wine', finish: 'stone', grime: .4, tint: '#8d7a63',
      polygon: [[1049, 199], [1160, 199], [1160, 245], [1145, 245], [1145, 220], [1116, 220], [1116, 266], [1049, 266]] },
    { room: 'closet', finish: 'stone', grime: .4, tint: '#776550', polygon: box(1116, 220, 1144, 248) },
    { room: 'pantryStairs', finish: 'stone', grime: .35, tint: '#8a7660', polygon: box(1159, 199, 1188, 247) },
    { room: 'ramp', finish: 'concrete', grime: .5, tint: '#83837f', polygon: box(1187, 199, 1215, 248) },
    { room: 'garage', finish: 'concrete', grime: .45, tint: '#a9a9a4',
      polygon: [[1175, 247], [1187, 247], [1187, 248], [1213, 248], [1213, 239], [1232, 239], [1232, 314], [1175, 314]] },
    { room: 'artStudy', finish: 'wood', grime: .35, tint: '#75604a', polygon: box(1068, 265, 1116, 315) },
    { room: 'artStore', finish: 'concrete', grime: .4, tint: '#7d725f', polygon: box(1068, 315, 1115, 360) },
    { room: 'lowerHall', finish: 'concrete', grime: .5, tint: '#66594a', polygon: box(1017, 314, 1068, 360) },
    { room: 'tasting', finish: 'stone', grime: .3, tint: '#8c725a', polygon: box(1022, 360, 1067, 400) },
    { room: 'redStairs', finish: 'carpet', grime: .3, tint: '#5e1f24', polygon: box(1067, 360, 1116, 400) },
    { room: 'redHall', finish: 'wood', grime: .35, tint: '#7a4f33', polygon: box(1116, 314, 1143, 358) },
    { room: 'office', finish: 'parquet', grime: .3, tint: '#73553c', polygon: box(1116, 248, 1175, 314) },
  ],
  walls: [
    { room: 'backStairs', finish: 'plaster', tint: '#bfa888' },
    { room: 'cells', finish: 'plank', tint: '#5b3d28' },
    { room: 'passage', finish: 'block', tint: '#77706a' },
    { room: 'wine', finish: 'brick', tint: '#86604a' },
    { room: 'closet', finish: 'block', tint: '#857662' },
    { room: 'pantryStairs', finish: 'plaster', tint: '#bfa888' },
    { room: 'ramp', finish: 'block', tint: '#8d8c87' },
    { room: 'garage', finish: 'plaster', tint: '#d3c7ae' },
    { room: 'artStudy', finish: 'plaster', tint: '#9c8a70' },
    { room: 'artStore', finish: 'block', tint: '#8f8270' },
    { room: 'lowerHall', finish: 'brick', tint: '#765746' },
    { room: 'tasting', finish: 'brick', tint: '#8c5d45' },
    { room: 'redStairs', finish: 'panel', tint: '#5a2c2a' },
    { room: 'redHall', finish: 'plaster', tint: '#a98a68' },
    { room: 'office', finish: 'panel', tint: '#5c3d2b' },
  ],
  stains: [
    { at: [1196, 268], radius: [8, 5], strength: .6 },
    { at: [1206, 296], radius: [7, 6], strength: .5 },
    { at: [1200, 228], radius: [6, 12], strength: .5 },
    { at: [1080, 228], radius: [14, 9], strength: .3 },
    { at: [1059, 290], radius: [6, 14], strength: .5 },
    { at: [1040, 340], radius: [13, 9], strength: .4 },
  ],
  props: [
    // Wine cellar: casks on the north wall, a rack beside them, the tasting table in the middle.
    item('wine-casks', 'wine', 'caskRack', 'Casks lying along the north wall', facing(1081, 203, 1108, 217, 'S'), 1.2, 'inferred'),
    item('wine-nw-crates', 'wine', 'crateStack', 'Crates and sacks in the north-west corner', facing(1053, 204, 1069, 218, 'S'), 1.3,
      'inferred'),
    item('wine-rack-upright', 'wine', 'bottleRack', 'Dark upright rack beside the corner pile', facing(1071, 205, 1077, 229, 'E'), 1.9,
      'inferred'),
    item('wine-tasting-table', 'wine', 'tastingTable', 'Table with a tray of bottles', facing(1071, 241, 1095, 256, 'S'), 1.2,
      'inferred'),
    item('wine-casks-west', 'wine', 'barrel', 'Dark casks west of the table', facing(1063, 240, 1069, 253, 'E'), .9, 'low'),
    item('wine-case-east', 'wine', 'bottleRack', 'Unit on the east wall, read as a rack', facing(1106, 236, 1113, 262, 'W'), 1,
      'low'),
    item('wine-rack-north', 'wine', 'bottleRack', 'Low bottle rack along the north passage', facing(1117, 202.5, 1143, 207, 'S'), 1.5,
      'low'),
    item('wine-lamp', 'wine', 'wallLamp', 'Cellar lantern', facing(1051.5, 236, 1053.5, 239, 'E'), 2, 'low',
      { ...onWall, variant: 1 }),

    // Wine bays: four compartments split by dark beams.
    item('cells-frame', 'cells', 'timberFrame', 'Timber partition between the bays', facing(1032.3, 265, 1034.7, 311, 'E'), 2.4,
      'traced'),
    item('cells-frame-cross', 'cells', 'timberFrame', 'Cross beam between the west bays', facing(1020, 286.8, 1032, 289.2, 'S'), 2.4,
      'traced'),
    item('cells-casks-north', 'cells', 'caskRack', 'Casks in the north-west bay', facing(1020.5, 266, 1031.5, 286, 'E'), 1.8,
      'inferred', { replaces: ['twin-bank'] }),
    item('cells-casks-south', 'cells', 'caskRack', 'Casks in the south-west bay', facing(1020.5, 290.5, 1031.5, 310, 'E'), 1.8,
      'inferred'),
    item('cells-rack-north', 'cells', 'bottleRack', 'Bottle rack in the north-east bay', facing(1042.5, 268, 1047, 284, 'W'), 1.9,
      'low'),
    item('cells-rack-south', 'cells', 'bottleRack', 'Bottle rack in the south-east bay', facing(1042.5, 292, 1047, 308, 'W'), 1.9,
      'low'),

    // Back stairs and closet
    item('back-lamp', 'backStairs', 'wallLamp', 'Lantern by the stair', facing(1010.5, 248, 1012.5, 251, 'E'), 2, 'low',
      { ...onWall, variant: 1 }),
    item('closet-shelf', 'closet', 'openShelving', 'Pantry shelves', facing(1136.5, 225, 1141.5, 242, 'W'), 1.9, 'inferred'),
    item('closet-boxes', 'closet', 'boxStack', 'Pale cartons', facing(1127, 229, 1135, 239, 'S'), .9, 'inferred'),

    // Ramp and garage
    item('ramp-pipes', 'ramp', 'pipeRun', 'Pale pipe along the ramp wall', facing(1209.5, 207, 1212, 238, 'W'), 1.2, 'inferred',
      { ...onWall, variant: 0 }),
    item('garage-car', 'garage', 'car', 'Silver estate parked at an angle', { from: [1207.5, 253.5], to: [1181.5, 273], width: 12 },
      1.7, 'traced', { color: '#a6abb0', replaces: ['angled-case'] }),
    item('garage-trailer', 'garage', 'trailer', 'Small white covered trailer', { from: [1182, 299], to: [1196, 288], width: 11 },
      1.2, 'inferred'),
    item('garage-lamp', 'garage', 'wallLamp', 'Garage lamp', facing(1176.5, 305, 1178.5, 308, 'E'), 2.2, 'low',
      { ...onWall, variant: 1 }),

    // Art Storage (bomb site): crates with paintings.
    item('art-crate-open', 'artStudy', 'artCrate', 'Open crate with a painting and packing', { from: [1074.5, 292.5], to: [1086.5, 283], width: 12 },
      1.15, 'inferred'),
    item('art-case-east', 'artStudy', 'cabinet', 'Unit on the east wall', facing(1104, 277, 1112, 289, 'W'), .95, 'low'),
    item('art-lamp', 'artStudy', 'floorLamp', 'Small standing lamp', facing(1094, 303, 1099, 308, 'W'), 1.5, 'low'),

    item('store-crate', 'artStore', 'artCrate', 'Shut crate with a painting on the lid', { from: [1087.5, 330], to: [1099, 342], width: 12 },
      .9, 'inferred', { variant: 1 }),
    item('store-crate-small', 'artStore', 'crate', 'Small crate by the north door', facing(1105.5, 318, 1112.5, 325, 'W'), .7, 'low'),
    item('store-boxes', 'artStore', 'boxStack', 'Packing cartons on the south wall', facing(1087, 351, 1100, 357, 'N'), .8, 'low'),

    // Lower hall
    item('hall-case', 'lowerHall', 'cabinet', 'Dark unit on the west wall', facing(1019.5, 326, 1024, 338, 'E'), 1, 'low'),
    item('hall-crate', 'lowerHall', 'crate', 'Object beside the breakable wall', facing(1055.5, 318, 1063, 324, 'S'), .6, 'low'),

    // Tasting room
    item('tasting-table', 'tasting', 'roundTable', 'Small table with a candle', facing(1043, 381, 1053, 391, 'S'), 1, 'inferred'),
    item('tasting-lamp', 'tasting', 'wallLamp', 'Lantern', facing(1025.5, 384, 1027.5, 387, 'E'), 2, 'low', { ...onWall, variant: 1 }),

    // Old Office (bomb site)
    item('office-desk', 'office', 'desk', 'Desk along the east wall', facing(1163, 273, 1172, 291, 'W'), 1.2, 'inferred', { variant: 1 }),
    item('office-chair', 'office', 'officeChair', 'Chair at the desk', facing(1156, 278, 1162, 286, 'E'), 1.1, 'low', { variant: 1 }),
    item('office-bookshelf', 'office', 'bookshelf', 'Shelves of files on the east wall', facing(1168, 293, 1173, 309, 'W'), 2.1,
      'inferred'),
    item('office-lamp-desk', 'office', 'desk', 'Writing desk with a lit lamp', facing(1163, 250, 1172.5, 266, 'W'), 1.2, 'inferred',
      { variant: 1 }),
    item('office-side-table', 'office', 'roundTable', 'Small table with a lamp on the red rug', facing(1127, 290, 1137, 299, 'S'), 1,
      'inferred'),
    item('office-armchair', 'office', 'armchair', 'Dark red seat by the north wall', facing(1126, 254, 1135, 266, 'S'), .95, 'low',
      { variant: 0 }),
  ],
  textiles: [
    textile('art-rug', 'artStudy', 'persian', 'Red patterned carpet', box(1073, 278, 1100, 303), 'traced', '#8a3a2a'),
    textile('tasting-rug', 'tasting', 'persian', 'Patterned carpet', box(1033, 375, 1058, 394), 'traced', '#6c4a34'),
    textile('hall-rug', 'redHall', 'persian', 'Orange carpet', box(1120, 330, 1138, 353), 'traced', '#86482a'),
    textile('office-rug', 'office', 'persian', 'Dark red carpet', box(1119.5, 286, 1143, 309), 'traced', '#62221e'),
    textile('office-rug-east', 'office', 'plain', 'Second carpet', box(1147, 288, 1162, 309), 'inferred', '#54241f'),
    textile('garage-mat', 'garage', 'rubber', 'Dark mat', box(1196, 292, 1214, 310), 'traced', '#3f3b38'),
  ],
  // Fitted outward scale (research/rendering/floor_scale_sweep.mjs).
  floorScale: 1.02,
  lights: [
    pool(1070, 222, '#ffcf94', 1.1, 4),
    pool(1095, 212, '#ffc47e', 1, 3.5),
    pool(1083, 248, '#ffd3a0', 1.3, 4),
    pool(1140, 211, '#ffc88c', .9, 3.5),
    pool(1033, 276, '#ffbf78', .9, 3),
    pool(1033, 300, '#ffbf78', .9, 3),
    pool(1059, 290, '#cfd8e6', .7, 3),
    pool(1022, 240, '#ffd9ae', 1, 4),
    pool(1172, 222, '#ffd9ae', 1, 3.5),
    pool(1200, 225, '#e6ecf4', .9, 4),
    pool(1192, 262, '#fff1dc', 1.3, 5),
    pool(1214, 292, '#ffe3b4', 1.2, 4.5),
    pool(1084, 290, '#ffd39c', 1.4, 4),
    pool(1093, 336, '#ffd9a4', 1.4, 4),
    pool(1129, 236, '#ffc88c', .8, 2.5),
    pool(1130, 274, '#ffc894', .9, 4),
    pool(1165, 258, '#ffb466', 1.2, 3),
    pool(1160, 295, '#ffc894', .9, 3.5),
    pool(1130, 340, '#ffb874', 1, 3.5),
    pool(1045, 336, '#ffc894', .9, 4.5),
    pool(1045, 384, '#ffb872', 1.3, 3.5),
    pool(1092, 380, '#ffb490', .8, 4),
  ],
  stairwells: STAIRS_B,
  phantomWalls: [],
};
