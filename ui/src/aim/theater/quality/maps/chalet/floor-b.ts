/**
 * Chalet floor B, traced on the 1600x900 floor-B sheet. Coordinates are sheet pixels;
 * the renderer projects them through the floor's own image corners. Positions are read
 * from one overhead sheet, heights are estimates unless saved tracks show players
 * standing on the item. Finishes and lamp colours are art direction.
 * Decoration only: no cover or sight data.
 */
import type { Vec2 } from '../../../../types';
import type { Confidence, FloorPack, LightPool, PropRecord, Stairwell, TextileRecord } from '../../pack.ts';

/** Inner faces of each room, used to clip textiles and to check placements. */
const rooms = {
  garage: [[845, 54], [1002, 54], [1002, 151], [1023, 151], [1023, 276], [845, 276]],
  side: [[1006, 54], [1067, 54], [1067, 148], [1006, 148]],
  hall: [[923, 280], [988, 280], [988, 411], [1112, 411], [1112, 457], [889, 457], [889, 416], [923, 416]],
  east: [[1067, 456], [1112, 456], [1112, 609], [1067, 609]],
  cellar: [[866, 461], [1063, 461], [1063, 677], [986, 677], [986, 686], [866, 686]],
  snow: [[733, 615], [862, 615], [862, 690], [897, 690], [897, 850], [733, 850]],
  south: [[901, 690], [982, 690], [982, 806], [901, 806]],
  west: [[814, 458], [862, 458], [862, 611], [731, 611], [731, 637], [646, 637], [646, 605], [563, 605], [563, 527],
    [639, 527], [639, 564], [814, 564]],
} satisfies Record<string, Vec2[]>;

type Face = 'N' | 'S' | 'E' | 'W';
/** An axis-aligned traced box whose front faces `face` (sheet up = N). */
function facing(x0: number, y0: number, x1: number, y1: number, face: Face): Pick<PropRecord, 'from' | 'to' | 'width'> {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (face === 'E') return { from: [x0, cy], to: [x1, cy], width: y1 - y0 };
  if (face === 'W') return { from: [x1, cy], to: [x0, cy], width: y1 - y0 };
  if (face === 'S') return { from: [cx, y0], to: [cx, y1], width: x1 - x0 };
  return { from: [cx, y1], to: [cx, y0], width: x1 - x0 };
}

function item(id: string, room: keyof typeof rooms, kind: string, label: string, shape: Pick<PropRecord, 'from' | 'to' | 'width'>,
  height: number, confidence: Confidence, extra: Partial<PropRecord> = {}): PropRecord {
  return { id, room, kind, label, ...shape, height, heightFrom: 'estimate', confidence, mount: 'floor', ...extra };
}
const wall = { mount: 'wall' } as const;

const props: PropRecord[] = [
  // Car Garage
  item('suv', 'garage', 'chaletCar', 'Estate SUV, hood east', { from: [866.5, 156.4], to: [945, 156.4], width: 30.4 }, 1.86, 'traced', { replaces: ['white-unit'] }),
  item('green-bench', 'garage', 'greenBench', 'Pale green bench with round tin', facing(888, 61, 920, 77, 'S'), .78, 'traced', { replaces: ['narrow-table'] }),
  item('garage-sink', 'garage', 'garageSink', 'Small wash basin', facing(920.5, 60, 932.5, 72, 'S'), .9, 'inferred'),
  item('green-chest', 'garage', 'greenChest', 'Dark green unit', facing(933, 60, 958, 72, 'S'), .88, 'inferred'),
  item('red-can', 'garage', 'jerryCan', 'Small red can', facing(881, 65, 887.5, 74, 'S'), .46, 'inferred'),
  item('north-shelf', 'garage', 'wallShelf', 'Wall shelf with tins', facing(961, 55, 996, 61, 'S'), 1.75, 'inferred', wall),
  item('north-frame', 'garage', 'wallFrame', 'Wall frame', facing(862, 54, 876, 56.5, 'S'), 1.7, 'low', wall),
  item('workbench', 'garage', 'chaletWorkbench', 'Lit workbench with tools', facing(999.75, 159, 1013.75, 192, 'W'), .85, 'traced', { heightFrom: 'tracks' }),
  item('tool-chest', 'garage', 'chaletToolChest', 'Red tool chest', facing(1005, 193, 1013.5, 210, 'W'), 1.02, 'traced'),
  item('red-vise', 'garage', 'viseStand', 'Red vise stand', facing(1004, 212.5, 1016, 228, 'W'), 1.05, 'inferred'),
  item('small-cabinet', 'garage', 'smallCabinet', 'Small dark cabinet by the step', facing(985, 142, 996, 156, 'W'), .95, 'inferred'),
  item('dark-case', 'garage', 'hardCase', 'Dark case south of the car', { from: [923, 210.6], to: [947.5, 213], width: 13.6 }, .4, 'traced', { replaces: ['dark-case'] }),
  item('sw-pipes', 'garage', 'chaletPipeRun', 'Floor pipe loop in the south-west corner', facing(847, 233, 886.5, 275, 'N'), .34, 'traced'),
  item('sw-clutter', 'garage', 'clutter', 'Orange and yellow clutter', facing(850, 249, 870, 272.5, 'N'), .55, 'inferred'),
  item('paint-cans', 'garage', 'paintCans', 'Cans along the south wall', facing(887, 266.5, 905, 274.5, 'N'), .34, 'inferred'),
  item('round-pots', 'garage', 'pots', 'Round pots', facing(908, 267, 924, 275, 'N'), .3, 'inferred'),
  item('hose-reel', 'garage', 'hoseReel', 'Coiled hose on a stand', facing(999, 251, 1009, 261, 'W'), .75, 'low'),
  item('east-rail', 'garage', 'wallPipe', 'Pipe run on the east wall', facing(1018.5, 224, 1022.5, 272, 'W'), 1.2, 'inferred', wall),

  // Side room north-east of the garage
  item('red-table', 'side', 'redTable', 'Red table with round white dish', facing(1042, 85, 1058, 115, 'W'), .76, 'traced'),
  item('side-pipes', 'side', 'chaletPipeRun', 'Pipe elbows', facing(1008, 121.5, 1029, 131.5, 'N'), .3, 'inferred', { variant: 1 }),

  // Snowmobile Garage
  item('snowmobile', 'snow', 'snowmobile', 'Snowmobile, skis south-west', { from: [869.5, 756.2], to: [824.7, 779], width: 19 }, 1.22, 'traced'),
  item('fuel-can', 'snow', 'jerryCan', 'Red fuel can on the tarp', facing(832, 787.5, 839.5, 796.5, 'N'), .4, 'traced', { variant: 1 }),
  item('tarp-coil', 'snow', 'hoseReel', 'Coiled strap on the tarp', facing(851.5, 770, 859.5, 777.5, 'N'), .05, 'low', { variant: 1 }),
  item('row-boat', 'snow', 'boat', 'Row boat with outboard, bow south', { from: [751.7, 618], to: [751.7, 704], width: 28.5 }, 1.12, 'traced'),
  item('snow-bench', 'snow', 'greyBench', 'Grey bench below the bow', facing(735, 730.5, 766, 742, 'E'), .5, 'inferred'),
  item('bow-drum', 'snow', 'drum', 'Small drum under the bow', facing(735, 705, 744, 714, 'E'), .45, 'low'),
  item('wood-bench', 'snow', 'woodBench', 'Wooden cabinet with orange item', facing(810, 616, 842, 633, 'S'), .8, 'traced', { heightFrom: 'tracks' }),
  item('red-case', 'snow', 'ledCase', 'Red case', facing(778.5, 789.5, 793.5, 799.5, 'N'), .32, 'traced'),
  item('yellow-case', 'snow', 'ledCase', 'Yellow case', facing(794, 789.5, 807, 802, 'N'), .36, 'traced', { variant: 1 }),

  // Wine Cellar: rack identity is inferred, no reference showed the stock.
  item('rack-west', 'cellar', 'wineRack', 'West wall wine rack', facing(866.5, 507, 880.5, 565, 'E'), 1.9, 'inferred'),
  item('rack-alcove-north', 'cellar', 'wineRack', 'Alcove wine rack, north', facing(965, 543, 984, 569.5, 'W'), 1.8, 'inferred', { variant: 1 }),
  item('cellar-sink', 'cellar', 'sinkUnit', 'Pale counter with sink', facing(961, 570, 983, 600, 'W'), .92, 'traced', { heightFrom: 'tracks' }),
  item('rack-alcove-south', 'cellar', 'wineRack', 'Alcove wine rack, south', facing(965, 600.5, 984, 628.5, 'W'), 1.8, 'inferred', { variant: 2 }),
  item('rack-east', 'cellar', 'wineRack', 'East wall wine rack beside the rug', facing(1049, 466, 1062.5, 504, 'W'), 1.9, 'inferred', { variant: 3 }),
  item('tasting-table', 'cellar', 'tastingTable', 'Long dark table with lamp', facing(942.6, 512.9, 997.9, 536.7, 'S'), .8, 'traced', { heightFrom: 'tracks' }),
  item('west-sideboard', 'cellar', 'sideboard', 'Dark low unit on the west wall', facing(866.5, 586, 879, 610, 'E'), .98, 'inferred'),
  item('armchair', 'cellar', 'chaletArmchair', 'Dark armchair by the north-east rug', facing(1041, 508, 1062, 529.5, 'W'), .96, 'inferred'),
  item('radiator', 'cellar', 'chaletRadiator', 'Radiator on the short wall', facing(1027, 531.5, 1047, 537.5, 'N'), .66, 'inferred'),
  item('red-bench', 'cellar', 'redBench', 'Red item on the north wall', facing(888, 461.5, 909, 469.5, 'S'), .5, 'low'),
  // A ring in the brightest patch of the room, drawn like the wall lanterns: read as a lamp overhead.
  item('ceiling-lamp', 'cellar', 'hangingLamp', 'Hanging lamp', facing(941, 586, 949.5, 594.5, 'N'), 2.08, 'inferred', { mount: 'ceiling' }),
  item('corner-cabinet', 'cellar', 'sideboard', 'Brown unit at the rug room corner', facing(972, 669, 980, 683, 'W'), .9, 'inferred', { variant: 1 }),
  item('east-ledge', 'cellar', 'wallTrim', 'Pale ledge on the breakable wall', facing(1055, 546, 1060.5, 602, 'W'), .14, 'low'),
  item('east-cabinet', 'cellar', 'sideboard', 'Brown cabinet by the south-east wall', facing(1050.5, 607, 1061.5, 629, 'W'), .9, 'inferred', { variant: 1 }),
  item('east-jars', 'cellar', 'crockery', 'Two pale crocks', facing(1046, 655, 1054, 670, 'W'), .55, 'low'),
  item('vent-a', 'cellar', 'wallVent', 'Pale wall panel', facing(998, 675, 1011, 677, 'N'), 1.45, 'low', wall),
  item('vent-b', 'cellar', 'wallVent', 'Pale wall panel', facing(1024, 675, 1036, 677, 'N'), 1.45, 'low', wall),
  item('vent-c', 'cellar', 'wallVent', 'Pale wall panel', facing(1040, 675, 1050, 677, 'N'), 1.45, 'low', wall),
  item('lantern-nw', 'cellar', 'lantern', 'Wall lantern', facing(870, 461, 877, 467, 'S'), 1.75, 'traced', wall),
  item('lantern-ne', 'cellar', 'lantern', 'Wall lantern', facing(991, 461, 998, 467, 'S'), 1.75, 'traced', wall),
  item('lantern-w', 'cellar', 'lantern', 'Wall lantern', facing(866, 564, 872, 571, 'E'), 1.75, 'traced', wall),
  item('lantern-s', 'cellar', 'lantern', 'Wall lantern', facing(953.5, 680, 960.5, 686, 'N'), 1.75, 'traced', wall),
  item('lantern-e', 'cellar', 'lantern', 'Wall lantern', facing(1042.5, 542, 1049.5, 548, 'S'), 1.75, 'traced', wall),

  // South small room
  item('drawer-pile', 'south', 'drawerPile', 'Low scattered drawer fronts in a shallow frame', facing(930.5, 721, 974, 747, 'W'), .18, 'inferred'),
  item('drawer-chest', 'south', 'drawerChest', 'Chest of drawers tipped on its back', facing(965, 710, 974, 729, 'W'), .55, 'inferred'),
  item('south-shelving', 'south', 'chaletShelving', 'Shelving on the east wall', facing(975.5, 748, 981.5, 796, 'W'), 1.65, 'inferred'),

  // Connecting hall
  item('hall-stack', 'hall', 'chaletBoxStack', 'Stacked papers, boxes and rolls', facing(964, 332, 985, 390, 'W'), .88, 'traced'),
  item('hall-shelf', 'hall', 'chaletShelving', 'Narrow shelving', facing(981.5, 290, 988, 326, 'W'), 1.6, 'inferred', { variant: 1 }),
  item('hall-card', 'hall', 'cardboard', 'Flattened cardboard', facing(993, 416, 1024, 437, 'S'), .05, 'low'),

  // East exterior corridor
  item('east-crates', 'east', 'crates', 'Crates by the south end', facing(1092, 577, 1107, 600, 'W'), .85, 'traced'),
  item('east-barrel', 'east', 'chaletBarrel', 'Dark drum', facing(1068, 478, 1080, 492, 'E'), .9, 'low'),
  item('east-lamp', 'east', 'chaletWallLamp', 'Red wall lamp', facing(1106, 510, 1111.5, 526, 'W'), 1.6, 'traced', wall),
  item('east-pipe', 'east', 'wallPipe', 'Pipe on the east wall', facing(1107, 478, 1111.5, 600, 'W'), 1.9, 'inferred', { ...wall, variant: 1 }),
  item('east-extinguisher', 'east', 'extinguisher', 'Small cylinder on the wall', facing(1104, 548, 1111, 560, 'W'), 1.1, 'low', wall),

  // West corridor
  item('west-pipes', 'west', 'wallPipe', 'Low pipes on the south wall', facing(648, 631, 728, 636, 'N'), .45, 'inferred', { ...wall, variant: 2 }),
];

const textile = (id: string, room: keyof typeof rooms, kind: TextileRecord['kind'], label: string, polygon: Vec2[], layer = 0,
  confidence: Confidence = 'traced'): TextileRecord => ({ id, room, kind, label, polygon, layer, confidence });

const textiles: TextileRecord[] = [
  textile('tarp-garage-north', 'garage', 'tarp', 'Blue tarp by the north bench', [[883, 73.6], [935.7, 77.4], [945.7, 87.4], [941.4, 135.7], [877.9, 130]]),
  textile('tarp-garage-south', 'garage', 'tarp', 'Blue tarp south-east of the car', [[959, 212], [1007.5, 212], [1008, 274], [951, 274], [951, 222.5]]),
  textile('mat-garage', 'garage', 'striped', 'Striped mat by the bench', [[982.5, 192.5], [994, 183], [1005.6, 208], [994, 213]], 1),
  textile('mat-side', 'side', 'striped', 'Striped mat', [[1006.5, 69], [1016, 70], [1016, 90], [1012, 94], [1006.5, 94]]),
  textile('tarp-snow', 'snow', 'tarp', 'Blue tarp under the snowmobile', [[813.5, 745], [865, 740.5], [877, 747.5], [880, 796], [816.5, 800]]),
  textile('tarp-west-a', 'west', 'tarp', 'Blue tarp, north run', [[820, 477], [851, 478], [852.5, 539], [821.5, 538]]),
  textile('tarp-west-b', 'west', 'tarp', 'Blue tarp, middle run', [[821, 543], [853, 542], [856, 604], [825, 604.5]], 1),
  textile('tarp-west-c', 'west', 'tarp', 'Blue tarp, west run', [[754.5, 576], [815, 570], [817.5, 599], [757, 605]]),
  textile('rug-south', 'cellar', 'persian', 'Red patterned rug, east-west', [[873, 637], [951.4, 637], [951.4, 678], [873, 678]]),
  textile('rug-northeast', 'cellar', 'persian', 'Red patterned rug, north-south', [[1050, 464], [1050, 540], [1011.6, 540], [1011.6, 464]]),
  textile('mat-hall', 'hall', 'striped', 'Striped mat', [[956.6, 331], [970, 331], [970, 358], [956.6, 358]]),
  textile('mat-east', 'east', 'striped', 'Striped mat by the crates', [[1083, 570], [1096, 570], [1096, 599], [1083, 599]], 0),
];

/**
 * Published wall segments that cross a traced prop on the sheet and have no wall
 * drawn there (the car's roof edge and the hall paper stack). Detailed stops
 * painting them once the named prop is built; ray tests still see them.
 */
const phantomWalls: FloorPack['phantomWalls'] = [
  { prop: 'suv', a: [877, 148], b: [919, 148] },
  { prop: 'suv', a: [893, 148], b: [909, 148] },
  { prop: 'hall-stack', a: [967, 353], b: [979, 364] },
];

/** Extends each room to its wall centres, so a material changes under a wall or in a doorway. */
const regions: FloorPack['regions'] = [
  { room: 'garage', finish: 'concrete', grime: .5, polygon: rooms.garage },
  { room: 'side', finish: 'tile', grime: .55, polygon: rooms.side },
  { room: 'hall', finish: 'tile', grime: .4, polygon: [[922, 278], [990, 278], [990, 409], [1114, 409], [1114, 459], [887, 459], [887, 414], [922, 414]] },
  { room: 'east', finish: 'concrete', grime: .65, polygon: [[1065, 456], [1114, 456], [1114, 611], [1065, 611]] },
  { room: 'cellar', finish: 'stone', grime: .35, polygon: [[864, 459], [1065, 459], [1065, 679], [986, 679], [986, 688], [864, 688]] },
  { room: 'snow', finish: 'concrete', grime: .45, polygon: rooms.snow },
  { room: 'south', finish: 'concrete', grime: .7, polygon: rooms.south },
  { room: 'west', finish: 'concrete', grime: .55, polygon: rooms.west },
];

/** Coursed stone faces the cellar; every other room keeps plaster. */
const walls: FloorPack['walls'] = [{ room: 'cellar', finish: 'block' }];

/** Dark patches where the sheet shows spills or heavy wear: centre and radii in sheet pixels. */
const stains: FloorPack['stains'] = [
  { at: [858, 130], radius: [13, 40], strength: .75 }, // along the garage door
  { at: [905, 168], radius: [30, 13], strength: .55 }, // under the car
  { at: [981, 108], radius: [13, 12], strength: .8 },
  { at: [872, 248], radius: [24, 20], strength: .5 },
  { at: [945, 590], radius: [13, 13], strength: .6 }, // cellar drain
  { at: [800, 752], radius: [34, 22], strength: .45 },
  { at: [1090, 560], radius: [16, 44], strength: .5 },
  { at: [950, 352], radius: [20, 34], strength: .35 },
];

const pool = (x: number, y: number, color: string, intensity: number, radius: number): LightPool => ({ at: [x, y], color, intensity, radius });

/** Light pools placed from the lamps and bright patches on the sheet. */
const lights: LightPool[] = [
  // Car garage: neutral-warm centre, warm south wall, cool strip over the workbench.
  pool(915, 140, '#ffe4c4', 1.15, 7.5),
  pool(905, 225, '#ffd2a0', .65, 5.5),
  pool(996, 176, '#b4e4ff', 1.35, 3.6),
  pool(925, 82, '#ffe8d0', .5, 4),
  pool(1046, 100, '#ffb088', .75, 3.6),
  // Hallway and landings.
  pool(955, 330, '#d8e4ff', .7, 4.6),
  pool(955, 432, '#ffdcae', .7, 4.2),
  pool(1060, 432, '#a8c4ff', .55, 4),
  // Wine cellar: warm centre and the five lanterns, pulled clear of their walls.
  pool(925, 560, '#ffcf98', 1.4, 6.2),
  pool(968, 500, '#ffbe80', .6, 4.2),
  pool(876, 468, '#ff8c2e', 1.8, 3.2),
  pool(993, 468, '#ff8c2e', 1.8, 3.2),
  pool(873, 567, '#ff8c2e', 1.6, 3.2),
  pool(956, 678, '#ff8c2e', 1.6, 3.2),
  pool(1046, 550, '#ff8c2e', 1.35, 3),
  pool(910, 650, '#ffc58c', .65, 4.2),
  // Blue spill in the alcove and west corridor, red lamp in the east corridor.
  pool(1040, 562, '#4f8cff', 1.1, 3.4),
  pool(1020, 645, '#6f9cff', .7, 4.2),
  pool(849, 600, '#4a86ff', 1.5, 3.4),
  pool(838, 500, '#9ab8ff', .55, 4),
  pool(770, 590, '#ffd9ac', .6, 4.6),
  pool(690, 622, '#cfdcff', .45, 4),
  pool(603, 565, '#ffdcae', .65, 4.4),
  pool(1100, 517, '#ff3420', 1.9, 4.2),
  pool(1090, 585, '#ff7a50', .5, 3),
  // Snowmobile and south rooms.
  pool(810, 722, '#ffe2bc', 1.15, 7.5),
  pool(752, 632, '#e4f0ff', 1.05, 3.4),
  pool(775, 815, '#ffc690', .6, 4.6),
  pool(870, 790, '#ffd8ac', .45, 4),
  pool(942, 705, '#ffcc98', .6, 4),
  pool(945, 790, '#ffb478', .65, 3.6),
];

/**
 * Tidy basement flights. Each run's profile is the median mined height of every 0.25 m
 * slice along its climb (research/map3d/stairs/chalet.json), so figures, which stand on
 * the mined cells, stand on these boards. World metres; heights above floor B.
 */
const stairwells: Stairwell[] = [
  { id: 'west-u', look: 'wood', runs: [
    { box: [-13.375, -12.125, -10.625, -9.625], climb: 'W', heights: [.2, .2, .2, .4, .6, .8, 1, 1.2, 1.2, 1.4, 1.6] },
    { box: [-14.375, -12.125, -13.375, -9.625], climb: null, heights: [1.8] },
    { box: [-15.625, -12.125, -14.375, -7.375], climb: null, heights: [1.8] },
    { box: [-14.375, -9.625, -10.875, -7.375], climb: 'E', heights: [1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.6, 3.8] },
  ] },
  { id: 'snow-l', look: 'wood', runs: [
    { box: [-5.375, -24.375, -2.375, -22.375], climb: 'S', heights: [.2, .2, .4, .4, .6, .8, .8, .8] },
    { box: [-5.125, -25.625, -4.125, -24.375], climb: null, heights: [1] },
    { box: [-4.125, -27.125, -2.375, -24.375], climb: null, heights: [1.2] },
    { box: [-2.375, -27.125, 1.875, -24.375], climb: 'E', heights: [1.4, 1.6, 1.8, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.4, 3.6, 3.6, 3.6, 3.8] },
  ] },
  { id: 'hall', look: 'wood', runs: [
    { box: [1.625, -.125, 4.375, 5.375], climb: 'N',
      heights: [.6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.6, 3.8, 3.8] },
    { box: [1.875, -1.375, 4.375, -.125], climb: null, heights: [.6] },
    // The two entry steps from the east, and the landing's tail to the south.
    { box: [4.375, -2.875, 5.125, -.125], climb: 'W', heights: [.2, .2, .4] },
    { box: [3.625, -2.875, 4.375, -1.375], climb: 'W', heights: [.4, .4, .6] },
  ] },
  { id: 'east-l', look: 'concrete', runs: [
    { box: [18.375, .625, 21.125, 3.375], climb: 'N', heights: [.2, .2, .4, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6] },
    { box: [18.875, 3.375, 21.125, 4.625], climb: null, heights: [1.6] },
    { box: [21.125, 3.125, 25.375, 5.875], climb: 'E',
      heights: [1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.6, 2.8, 3, 3.2, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4] },
  ] },
];

export const floorB: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/chalet-1.jpg', size: [1600, 900],
    sha256: '314279faea65f3e853e352ad554ea11a69287f94528125b69a7bbea6ebf0e0e3' },
  rooms, regions, walls, stains, props, textiles, lights, stairwells, phantomWalls,
  // The sheet is a perspective view; fitted to saved tracks (research/rendering/floor_scale_sweep.mjs).
  floorScale: 1.02,
};
