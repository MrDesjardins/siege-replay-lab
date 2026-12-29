/**
 * Calypso Casino top floor, traced on the 1600x900 sheet 3: the billiards room, cigar lounge,
 * kitchen, barista counter, tequila lounge, the atrium over the lobby with its balconies and
 * the pool-themed rooms to the south-west. Room names come from the project's room labels.
 * Red diagonal stripes on the sheet are a marking, not a floor.
 */
import type { FloorPack } from '../../pack.ts';
import { AMBER, COOL, CREAM, ROSE, WARM, WHITE, box, facing, item, onWall, pool, region, textile, wall } from './shared.ts';

const rooms: FloorPack['rooms'] = {
  tequila: [[908, 240], [933, 240], [933, 315], [854, 315], [854, 291], [908, 291]],
  tequilaWest: [[854, 240], [908, 240], [908, 261], [877, 261], [877, 291], [854, 291]],
  teaStore: box(953, 295, 992, 316),
  barista: box(996, 295, 1057, 359),
  poolStore: box(997, 362, 1024, 378),
  kitchen: box(923, 326, 992, 378),
  cigar: box(923, 382, 992, 472),
  poolRoom: [[996, 382], [1028, 382], [1028, 361], [1056, 361], [1056, 472], [996, 472]],
  rope: box(1061, 291, 1116, 322),
  heaven: box(1061, 326, 1169, 389),
  coat: box(1149, 416, 1170, 472),
  mezza: box(1061, 465, 1169, 526),
  credit: box(1019, 477, 1058, 527),
  bridge: box(1019, 531, 1064, 578),
  smoking: box(924, 477, 975, 520),
  ninety: [[856, 477], [918, 477], [918, 524], [979, 524], [979, 477], [1014, 477], [1014, 545], [897, 545], [897, 501], [856, 501]],
  aqua: [[827, 463], [851, 463], [851, 503], [873, 503], [873, 545], [827, 545]],
};

/** A muted carpet with a thin old-gold border, the sheet's pattern read at a distance. */
const carpet = (id: string, room: string, label: string, [x0, y0, x1, y1]: [number, number, number, number],
  confidence: 'traced' | 'inferred', color: string) => [
  textile(id + '-border', room, 'plain', label + ' border', box(x0, y0, x1, y1), confidence, '#8c7444'),
  textile(id, room, 'plain', label, box(x0 + 2.5, y0 + 2.5, x1 - 2.5, y1 - 2.5), confidence, color, 4),
];

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 3, image: '/blueprints/calypso-3.jpg', size: [1600, 900],
    sha256: '91eefdf000a3b5df4f5f324f799a25fe9618979480d4c49873b7d6353fccfa43' },
  rooms,
  regions: [
    region('tequila', 'carpet', '#6c1f3e', [[906, 238], [935, 238], [935, 317], [852, 317], [852, 289], [906, 289]]),
    region('tequilaWest', 'tile', '#355a66', [[852, 238], [906, 238], [906, 263], [879, 263], [879, 289], [852, 289]]),
    region('teaStore', 'tile', '#8a8278', box(951, 293, 994, 318)),
    region('barista', 'parquet', '#6e3a24', box(994, 293, 1059, 361)),
    region('poolStore', 'tile', '#8a8278', box(995, 360, 1026, 380)),
    region('kitchen', 'tile', '#aaa59c', box(921, 324, 994, 380)),
    region('cigar', 'parquet', '#633422', box(921, 380, 994, 474)),
    region('poolRoom', 'stone', '#b9a98a', [[994, 380], [1026, 380], [1026, 359], [1058, 359], [1058, 474], [994, 474]]),
    region('rope', 'carpet', '#6a2028', box(1059, 289, 1118, 324)),
    region('heaven', 'carpet', '#701c20', box(1059, 324, 1171, 381)),
    region('coat', 'carpet', '#31306a', box(1147, 414, 1172, 474)),
    region('mezza', 'carpet', '#701c20', box(1060, 474, 1171, 528)),
    region('credit', 'carpet', '#6a2028', box(1017, 475, 1060, 529)),
    region('bridge', 'stone', '#6e675a', box(1017, 529, 1066, 580)),
    region('smoking', 'carpet', '#6a2228', box(922, 475, 977, 522)),
    region('ninety', 'stone', '#53616c', [[854, 475], [920, 475], [920, 522], [977, 522], [977, 475], [1016, 475], [1016, 547],
      [895, 547], [895, 503], [854, 503]]),
    region('aqua', 'tile', '#4e7482', [[825, 461], [853, 461], [853, 501], [875, 501], [875, 547], [825, 547]]),
  ],
  walls: [
    wall('tequila', 'plaster', '#7a2a50'), wall('tequilaWest', 'tile', '#6a9aa6'), wall('teaStore', 'plaster', '#9a9086'),
    wall('barista', 'panel', '#54301c'), wall('poolStore', 'plaster', '#8a8070'), wall('kitchen', 'tile', '#d8d4ca'),
    wall('cigar', 'panel', '#3e2a14'), wall('poolRoom', 'panel', '#2e3e26'), wall('rope', 'panel', '#5a2a20'),
    wall('heaven', 'plaster', '#c89a70'), wall('coat', 'panel', '#2e2e5a'), wall('mezza', 'plaster', '#c89a70'),
    wall('credit', 'panel', '#5a2a1c'), wall('bridge', 'plaster', '#a09278'), wall('smoking', 'panel', '#46221e'),
    wall('ninety', 'plaster', '#3e5a6a'), wall('aqua', 'tile', '#6a9aa6'),
  ],
  stains: [],
  props: [
    // Billiards room: the table, the long bench, the corner chair.
    item('billiards', 'poolRoom', 'poolTable', 'Billiards table', facing(1018.06, 404.16, 1031.44, 427.84, 'S'), 1.0, 'traced', { replaces: ['green-billiards-table'] }),
    item('billiards-bench', 'poolRoom', 'bench', 'Long bench facing the table', facing(1018.5, 445.52, 1040.5, 450.98, 'N'), .8, 'traced'),
    item('billiards-chair', 'poolRoom', 'armchair', 'Dark chair in the corner', facing(998.29, 384.69, 1007.71, 393.31, 'S'), 1.0, 'traced'),
    item('billiards-cues', 'poolRoom', 'wallRack', 'Cue rack', facing(1053, 446, 1056, 464, 'W'), 1.4, 'inferred', { ...onWall, variant: 1 }),
    item('billiards-settee', 'poolRoom', 'bench', 'Pale bench in the north alcove', facing(1029.5, 373.5, 1044.5, 378.6, 'N'), .85, 'inferred'),

    // Cigar lounge: the corner banquette, the two dark settees, the fire and an armchair.
    item('cigar-banquette-n', 'cigar', 'sofa', 'Banquette, north side', facing(941, 396.5, 962, 404, 'S'), .9, 'inferred'),
    item('cigar-banquette-e', 'cigar', 'sofa', 'Banquette, east side', facing(963, 397, 971, 411.5, 'W'), .9, 'inferred'),
    item('cigar-banquette-e-2', 'cigar', 'sofa', 'Banquette, east side', facing(963, 411.5, 971, 426, 'W'), .9, 'inferred'),
    item('cigar-settee-w', 'cigar', 'sofa', 'Low dark settee', facing(924, 438, 947, 446, 'N'), .8, 'traced'),
    item('cigar-settee-e', 'cigar', 'sofa', 'Low dark settee', facing(975, 443, 991.5, 451, 'N'), .8, 'traced'),
    item('cigar-fire', 'cigar', 'fireplace', 'Fireplace on the west wall', facing(923.5, 397, 929, 413, 'E'), 1.4, 'inferred'),
    item('cigar-armchair', 'cigar', 'armchair', 'Leather armchair', facing(927, 420, 935.5, 429, 'E'), 1.0, 'inferred'),
    item('cigar-side', 'cigar', 'roundTable', 'Side table', facing(930, 431, 936, 437, 'E'), .65, 'inferred'),
    item('cigar-humidor', 'cigar', 'cabinet', 'Red cabinet', facing(923.5, 453, 928.5, 465, 'E'), 1.1, 'traced', { color: '#8a2020' }),
    item('cigar-sconce-a', 'cigar', 'wallLamp', 'Sconce', facing(989.5, 396, 992, 400, 'W'), 2.1, 'inferred', onWall),

    // Kitchen: dark runs along the north and east, the corner units in the south-west.
    item('kitchen-north', 'kitchen', 'kitchenCounter', 'Counter along the north wall', facing(935, 327, 956, 333.5, 'S'), 1.25, 'traced', { variant: 2 }),
    item('kitchen-east-a', 'kitchen', 'kitchenCounter', 'Counter along the east wall', facing(984.88, 329, 991.12, 341, 'W'), 1.25, 'traced', { variant: 2 }),
    item('kitchen-stove', 'kitchen', 'stove', 'Range', facing(984.88, 342, 991.12, 352, 'W'), 1.9, 'inferred', { variant: 2 }),
    item('kitchen-fridge', 'kitchen', 'fridge', 'Tall fridge', facing(924.18, 363, 930.82, 376.5, 'E'), 1.9, 'inferred'),
    item('kitchen-sink', 'kitchen', 'kitchenSink', 'Sink unit', facing(932.5, 370.5, 946, 377, 'N'), 1.2, 'inferred', { variant: 2 }),
    item('kitchen-bin', 'kitchen', 'trashBin', 'Bin', facing(948.5, 361, 954, 366, 'S'), .7, 'traced'),

    // Barista: the counter along the partition and the small table.
    item('espresso-bar', 'barista', 'barCounter', 'Coffee counter along the partition', facing(1027.5, 295.5, 1034, 319, 'E'), 1.4, 'inferred'),
    item('barista-table', 'barista', 'roundTable', 'Small dark table', facing(1018.5, 335.5, 1031, 348, 'S'), .9, 'traced'),
    item('barista-bags', 'barista', 'boxStack', 'Stock by the west wall', facing(997, 329, 1003, 341, 'E'), .7, 'traced'),

    // Tequila lounge: nothing stands on the floor on the sheet; bottle racks and lamps only.
    item('tequila-rack-s', 'tequila', 'wineRack', 'Wall bottle rack', facing(870, 314.5, 900, 318.5, 'N'), 1.6, 'inferred', { ...onWall, variant: 1 }),
    item('tequila-rack-e', 'tequila', 'wineRack', 'Wall bottle rack', facing(932, 250, 936, 280, 'W'), 1.6, 'low', { ...onWall, variant: 1 }),
    item('tequila-neon', 'tequila', 'wallLamp', 'Red tube light', facing(851.5, 300, 854, 304, 'E'), 2.1, 'low', { ...onWall, variant: 2 }),
    item('pool-store-unit', 'poolStore', 'crate', 'Dark unit', facing(1007.1, 365, 1018.9, 374, 'S'), .7, 'traced', { variant: 2 }),

    // The balconies over the lobby: rails on both open edges.
    item('rail-north-w', 'heaven', 'railing', 'Balcony rail', facing(1069, 377.3, 1109, 378.8, 'S'), 1.05, 'inferred', { variant: 1, unscaled: true }),
    item('rail-south-w', 'mezza', 'railing', 'Balcony rail', facing(1069, 476.5, 1109, 478, 'N'), 1.05, 'inferred', { variant: 1, unscaled: true }),
    ...([['nw', 1061.5, 380.5], ['sw', 1061.5, 465.5], ['ne', 1109.5, 378.5], ['se', 1109.5, 466.5]] as const).map(([end, x, y]) =>
      item('pier-' + end, end.startsWith('n') ? 'heaven' : 'mezza', 'column', 'Square pier at the atrium corner',
        facing(x, y, x + 7.4, y + 7.8, 'S'), 3.5, 'traced', { unscaled: true, color: '#c9c1b0' })),
    item('heaven-bar', 'heaven', 'halfRoundBar', 'Half-round bar', facing(1112.5, 327, 1148.5, 346, 'S'), 1.35, 'inferred', { unscaled: true }),
    item('heaven-planter', 'heaven', 'plant', 'Green planter at the west end', facing(1062.5, 364.29, 1070, 373.71, 'E'), 1.2, 'traced'),
    item('heaven-sconce', 'heaven', 'wallLamp', 'Sconce', facing(1169.5, 355, 1172, 359, 'W'), 2.1, 'inferred', onWall),

    item('mezza-counter', 'mezza', 'counter', 'Pale counter', facing(1093.5, 509.5, 1113, 515.5, 'N'), 1.3, 'traced', { replaces: ['pale-fixture'], unscaled: true }),
    item('mezza-return', 'mezza', 'counter', 'Counter return', facing(1087, 509.5, 1093.5, 525, 'W'), 1.05, 'traced', { replaces: ['blue-return'], unscaled: true }),
    item('mezza-stool', 'mezza', 'stool', 'Stool', facing(1107.62, 517.62, 1111.88, 521.88, 'N'), .7, 'traced'),
    item('mezza-planter', 'mezza', 'plant', 'Planter at the west wall', facing(1062.5, 481.29, 1070, 490.71, 'E'), 1.3, 'traced'),
    item('mezza-sconce', 'mezza', 'wallLamp', 'Sconce', facing(1169.5, 498, 1172, 502, 'W'), 2.1, 'inferred', onWall),

    // Cloakroom: rails of coats down both sides of the carpet.
    item('coats-east', 'coat', 'coatRack', 'Coat rail', facing(1162, 420, 1169, 468, 'W'), 1.85, 'inferred'),
    item('coats-west', 'coat', 'coatRack', 'Coat rail', facing(1149.5, 444, 1155.5, 469, 'E'), 1.85, 'traced'),

    // The south rooms.
    item('credit-plant', 'credit', 'plant', 'Potted plants by the west wall', facing(1019.5, 489.79, 1026, 499.21, 'E'), 1.1, 'traced'),
    item('bridge-plant-a', 'bridge', 'plant', 'Corner plant', facing(1020, 570, 1027, 577, 'N'), 1.2, 'traced'),
    item('bridge-plant-b', 'bridge', 'plant', 'Corner plant', facing(1056, 570, 1063, 577, 'N'), 1.2, 'traced'),
    item('bridge-plant-c', 'bridge', 'plant', 'Corner plant', facing(1020, 532.5, 1027, 539.5, 'S'), 1.0, 'traced'),
    item('smoking-bench-w', 'smoking', 'sofa', 'Wall settee', facing(924.5, 478, 932, 493, 'E'), .8, 'inferred'),
    item('smoking-bench-w2', 'smoking', 'sofa', 'Wall settee', facing(924.5, 504, 932, 519.5, 'E'), .8, 'inferred'),
    item('smoking-bench-e', 'smoking', 'bench', 'Wall bench', facing(969.5, 479, 974.5, 498, 'W'), .85, 'inferred'),
    item('ninety-plant-a', 'ninety', 'plant', 'Plants along the water walk', facing(980, 506, 986, 515, 'E'), 1.0, 'traced'),
    item('ninety-plant-b', 'ninety', 'plant', 'Plants along the water walk', facing(1007, 494, 1013.5, 503, 'W'), 1.2, 'traced'),
    item('ninety-plant-c', 'ninety', 'plant', 'Plants along the water walk', facing(1007, 506, 1013.5, 514, 'W'), 1.0, 'traced'),
    item('ninety-lamp', 'ninety', 'wallLamp', 'Lantern', facing(940, 542, 944, 544.5, 'N'), 2.0, 'low', { ...onWall, variant: 1 }),
  ],
  textiles: [
    textile('cigar-band-n', 'cigar', 'plain', 'Green patterned carpet border', box(924, 383, 991, 395.5), 'traced', '#3c4a22'),
    textile('cigar-band-s', 'cigar', 'plain', 'Green patterned carpet border', box(924, 460.5, 991, 471.5), 'traced', '#3c4a22'),
    ...carpet('cigar-carpet', 'cigar', 'Lounge carpet', [930, 397, 987, 459], 'inferred', '#6e2a22'),
    ...carpet('pool-carpet', 'poolRoom', 'Carpet under the table', [1003, 394, 1047, 461], 'traced', '#70241e'),
    ...[[999, 390], [999, 406], [999, 424], [999, 442], [999, 459], [1050, 390], [1050, 406], [1050, 424], [1050, 442], [1050, 459],
      [1014, 388], [1032, 388], [1014, 466], [1032, 466]].map(([x, y], i) => textile('pool-diamond-' + i, 'poolRoom', 'plain', 'Green diamond inlay',
      [[x!, y! - 4], [x! + 3, y!], [x!, y! + 4], [x! - 3, y!]], 'traced', '#3e5a38', 1)),
    ...carpet('heaven-carpet', 'heaven', 'Balcony runner', [1064, 348, 1167, 372], 'inferred', '#661a1c'),
    ...carpet('mezza-carpet', 'mezza', 'Balcony runner', [1072, 484, 1167, 505], 'inferred', '#661a1c'),
    textile('coat-carpet', 'coat', 'persian', 'Blue and gold carpet', box(1152, 420, 1167, 470), 'traced', '#3a3484'),
    textile('bridge-inlay', 'bridge', 'persian', 'Beige inlay', box(1033.5, 542, 1053, 571), 'traced', '#b39c74'),
    textile('tequila-rug', 'tequila', 'persian', 'Lounge rug', box(862, 295, 924, 312), 'low', '#8a2450'),
    textile('walk-a', 'ninety', 'plain', 'Winding dark walk', [[857, 493], [866, 481], [880, 477], [897, 478], [910, 484], [918, 492],
      [918, 508], [908, 508], [904, 497], [893, 492], [879, 492], [870, 500], [857, 500]], 'traced', '#3a3c40'),
    textile('walk-b', 'ninety', 'plain', 'Winding dark walk', [[898, 508], [918, 508], [920, 522], [932, 525], [955, 529], [978, 525],
      [978, 540], [955, 542], [932, 541], [908, 540], [899, 532]], 'traced', '#3a3c40'),
    textile('walk-c', 'ninety', 'plain', 'Winding dark walk', [[978, 525], [988, 518], [986, 506], [981, 498], [984, 489], [993, 485],
      [1004, 489], [1011, 494], [1011, 530], [1004, 540], [978, 540]], 'traced', '#3a3c40'),
  ],
  lights: [
    pool(1025, 416, CREAM, .9, 5), pool(1025, 458, WARM, .6, 4), pool(1025, 370, WARM, .55, 3), pool(958, 420, WARM, .8, 5),
    pool(950, 462, AMBER, .65, 4), pool(930, 405, AMBER, .6, 3), pool(955, 350, WHITE, .8, 5), pool(1025, 325, WARM, .85, 5),
    pool(975, 305, WHITE, .6, 3), pool(890, 302, ROSE, .75, 4.5), pool(917, 260, ROSE, .65, 4), pool(866, 252, COOL, .7, 4),
    pool(1088, 306, WARM, .75, 4.5), pool(1095, 352, CREAM, .8, 5), pool(1140, 362, CREAM, .75, 4.5), pool(1159, 445, WARM, .7, 4),
    pool(1090, 500, CREAM, .8, 5), pool(1140, 500, CREAM, .75, 5), pool(1038, 500, WARM, .75, 4.5), pool(1041, 555, WARM, .7, 4.5),
    pool(950, 498, WARM, .7, 4.5), pool(875, 485, COOL, .7, 4.5), pool(930, 535, COOL, .65, 4.5), pool(998, 505, WARM, .65, 4.5),
    pool(840, 480, COOL, .7, 4), pool(862, 525, COOL, .55, 4),
  ],
  stairwells: [],
  // The published map turns the two eastern piers into slanted lines.
  phantomWalls: [
    { prop: 'pier-ne', a: [1107.6, 380.3], b: [1118.9, 385.6] },
    { prop: 'pier-se', a: [1107.8, 473.3], b: [1119, 466.2] },
  ],
  // The atrium: the lower floor's inlaid lobby shows through on the sheet, up to the west wall, and
  // no saved position is on it.
  voids: [box(1059.5, 381, 1145, 473)],
  suppress: ['south-display'],
  floorScale: 1.01,
};
