/**
 * Clubhouse 2F (sheet 3). Traced on the 1600x900 sheet. Most objects here are only a few
 * blurred pixels, so what they are is inferred or low confidence. Coordinates are the drawn
 * pixels; `floorScale` moves floor things to where they stand. The south-east room is a
 * catwalk around an open garage: `garagevoid` is cut out of the floor, so the dressed 1F
 * shows through when it is drawn. Heights are estimates. Decoration only.
 */
import type { FloorPack } from '../../pack.ts';
import { facing, item, onCeiling, onWall, rect, textile } from './helpers.ts';

const rooms: FloorPack['rooms'] = {
  northstair: [[708, 118], [792, 118], [792, 218], [708, 218]],
  office: [[796, 101], [968, 101], [968, 201], [891, 201], [891, 219], [796, 219]],
  red: [[892, 205], [968, 205], [968, 246], [892, 246]],
  vestibule: [[838, 221], [887, 221], [887, 263], [838, 263]],
  corridor: [[646, 221], [835, 221], [835, 264], [694, 264], [694, 338], [646, 338]],
  bath: [[696, 269], [790, 269], [790, 309], [781, 316], [755, 339], [696, 339]],
  gym: [[646, 344], [739, 344], [739, 478], [646, 478]],
  bedroom: [[795, 268], [887, 268], [887, 380], [871, 380], [871, 478], [745, 478], [745, 345], [758, 342], [784, 320], [795, 310]],
  construction: [[891, 251], [968, 251], [968, 296], [991, 296], [991, 457], [875, 457], [875, 383], [891, 383]],
  cash: [[996, 296], [1110, 296], [1110, 377], [1130, 399], [1130, 456], [1057, 456], [1057, 437], [996, 437]],
  // The flight from 1F takes the north and east of this room; only the floor beside it is listed.
  eaststair: [[1116, 296], [1148, 296], [1148, 345], [1178, 345], [1178, 452], [1134, 452], [1134, 394], [1116, 374]],
  cctv: [[996, 441], [1052, 441], [1052, 465], [1179, 465], [1179, 532], [1170, 532], [1170, 561], [996, 561]],
  // North and west walkways, to where saved positions stop; the thin lip at y 750 carries the rail.
  catwalk: [[996, 567], [1170, 567], [1170, 597], [1022.5, 597], [1022.5, 757], [1086, 757], [1086, 761], [1045, 761], [1045, 798], [996, 798]],
  // Open to the garage below. The sheet draws this rim at x 1018 and y 595 and 750; rooms and floor
  // finishes are not moved by floorScale, so the inner edges are stored where they are (scaled by
  // hand). The outer walls stay as drawn. Saved positions stop short of the opening.
  garagevoid: [[1024.5, 599], [1172, 599], [1172, 798], [1047, 798], [1047, 759], [1024.5, 759]],
};

const PROPS: FloorPack['props'] = [
  // North room with the pale patterned rug
  item('office-console', 'office', 'dresser', 'Dark console on the north wall', facing(853, 101, 885, 108, 'S'), .85, 'inferred', { variant: 2 }),
  item('office-jug-lamp', 'office', 'tableLamp', 'White lamp on the console', facing(875, 101, 882, 108, 'S'), 1.4, 'low', onWall),
  item('office-red-chair', 'office', 'armchair', 'Red-brown chair by the west wall', facing(813, 139, 832, 162, 'E'), .95, 'inferred', { variant: 0 }),
  item('office-tan-seat', 'office', 'armchair', 'Tan seat in the north-east corner', facing(950, 137, 967, 155, 'W'), .9, 'low', { variant: 2 }),
  item('office-side-table', 'office', 'nightstand', 'Side table with a lamp', facing(953, 176, 967, 192, 'W'), .9, 'inferred', { variant: 2 }),
  item('office-pile', 'office', 'boxStack', 'Grey bundle beside the side table', facing(953, 159, 967, 174, 'W'), .45, 'low'),
  item('office-bench', 'office', 'bench', 'Dark slatted bench beside the rug', facing(807, 170, 847, 178, 'S'), .45, 'low', { variant: 0 }),
  item('office-lamp', 'office', 'ceilingLamp', 'Warm lamp over the rug', facing(869, 150, 881, 162, 'S'), 3.0, 'inferred', onCeiling),

  // Small red room
  item('red-rack', 'red', 'redRack', 'Lit red rack on the east wall', facing(954, 209, 967, 243, 'W'), 1.6, 'inferred'),

  // Vestibule and the red passage
  item('vestibule-unit', 'vestibule', 'appliance', 'Pale unit on the east side', facing(876, 234, 887, 257, 'W'), .9, 'low'),
  item('corridor-rack', 'corridor', 'redRack', 'Lit red cabinet at the east end of the passage', facing(820, 228, 834, 260, 'W'), 1.5, 'inferred'),
  item('corridor-poster-a', 'corridor', 'painting', 'Poster on the north wall', facing(702, 221.2, 718, 223, 'S'), 1.6, 'low', { ...onWall, variant: 2 }),
  item('corridor-poster-b', 'corridor', 'painting', 'Poster on the north wall', facing(744, 221.2, 756, 223, 'S'), 1.55, 'low', { ...onWall, variant: 1 }),
  item('corridor-tube', 'corridor', 'wallLamp', 'Red tube light in the passage', facing(782, 222.7, 800, 226, 'S'), 2.0, 'inferred', { ...onWall, variant: 2 }),
  item('passage-lamp', 'corridor', 'wallLamp', 'Wall light in the west passage', facing(647, 296, 652, 304, 'E'), 1.9, 'low', onWall),

  // Washroom
  item('bath-basin', 'bath', 'washbasin', 'Basin and mirror on the north wall', facing(712, 269.5, 740, 275.5, 'S'), 1.8, 'low'),
  item('bath-pipe', 'bath', 'pipeRun', 'Pipework of the walk-in shower', facing(759, 269.5, 788, 272, 'S'), 2.2, 'low', onWall),
  item('bath-shower', 'bath', 'showerFitting', 'Shower head in the niche', facing(768, 269.5, 774, 274, 'S'), 2.0, 'inferred', onWall),
  item('bath-towels', 'bath', 'towelRail', 'Towels on the east side', facing(786.5, 292, 789.5, 308, 'W'), 1.2, 'low', onWall),
  item('bath-toilet', 'bath', 'toilet', 'Toilet against the south wall', facing(713, 322, 724, 337, 'N'), .8, 'inferred'),
  item('bath-bin', 'bath', 'trashBin', 'Dark basket on the south wall', facing(728, 323, 744, 337, 'N'), .55, 'low'),
  item('bath-litter', 'bath', 'debris', 'Litter on the washroom floor', facing(730, 306, 752, 320, 'S'), .09, 'low', { variant: 1 }),
  item('bath-lamp', 'bath', 'ceilingLamp', 'White lamp', facing(720, 296, 732, 308, 'S'), 3.0, 'inferred', onCeiling),

  // Gym
  item('gym-weights', 'gym', 'weights', 'Loose weights beside the mat', facing(684, 383, 714, 404, 'S'), .46, 'inferred'),
  item('gym-rack', 'gym', 'weightRack', 'Dumbbell rack on the west wall', facing(647, 352, 657, 395, 'E'), 1.1, 'inferred'),
  item('gym-bench', 'gym', 'weightBench', 'Bench and bar in the south-west corner', facing(649, 440, 660, 468, 'N'), 1.1, 'low'),
  item('gym-mirror-a', 'gym', 'mirror', 'Mirror on the west wall', facing(646.3, 399, 648.3, 417, 'E'), 1.45, 'low', onWall),
  item('gym-mirror-b', 'gym', 'mirror', 'Mirror on the west wall', facing(646.3, 420, 648.3, 438, 'E'), 1.45, 'low', onWall),
  item('gym-poster', 'gym', 'painting', 'Poster on the north wall', facing(700, 344.2, 720, 346, 'S'), 1.7, 'low', { ...onWall, variant: 2 }),
  item('gym-lamp', 'gym', 'ceilingLamp', 'Bright lamp over the gym floor', facing(686, 386, 698, 398, 'S'), 3.0, 'inferred', onCeiling),

  // Bedroom
  item('bed', 'bedroom', 'messyBed', 'Unmade bed with a yellow cover', facing(781, 429, 819, 475, 'S'), .95, 'inferred'),
  item('bed-coffee', 'bedroom', 'coffeeTable', 'Low table in the middle of the room', facing(822, 328, 833, 352, 'E'), .5, 'low', { variant: 2 }),
  // The sheet shows only a dim shape here; saved positions go round something larger than the table.
  item('bed-sofa', 'bedroom', 'sofa', 'Dark red seat beside the low table', facing(838, 320, 852, 362, 'W'), .85, 'low', { variant: 3 }),
  item('bedroom-run', 'bedroom', 'cabinet', 'Shelf run with the lit lamp on the east wall', facing(865, 312, 874, 347, 'W'), .9, 'inferred', { variant: 0 }),
  item('bedroom-shade', 'bedroom', 'tableLamp', 'Lit lamp on the shelf run', facing(866, 318, 873, 325, 'W'), 1.35, 'inferred', onWall),
  item('bedroom-cabinet', 'bedroom', 'cabinet', 'Dark cabinet below the shelf run', facing(862, 351, 877, 377, 'W'), .9, 'low', { variant: 0 }),
  item('bedroom-wardrobe', 'bedroom', 'wardrobe', 'Tall wooden wardrobe on the east wall', facing(859, 385, 871, 424, 'W'), 2.1, 'inferred', { variant: 0 }),
  item('bedroom-sconce', 'bedroom', 'wallLamp', 'Round lamp on the east wall', facing(865, 438, 871, 446, 'W'), 1.8, 'traced', onWall),
  item('bed-clothes-w', 'bedroom', 'clothesHeap', 'Clothes beside the bed', facing(764, 422, 779, 440, 'S'), .09, 'inferred'),
  item('bed-clothes-e', 'bedroom', 'clothesHeap', 'Clothes beside the bed', facing(825, 436, 841, 452, 'S'), .09, 'inferred'),
  item('bed-litter', 'bedroom', 'debris', 'Bottles and scraps beyond the bed', facing(790, 401, 814, 414, 'S'), .09, 'low', { variant: 1 }),
  item('bed-lamp', 'bedroom', 'ceilingLamp', 'Warm lamp over the bed', facing(790, 426, 802, 438, 'S'), 3.0, 'inferred', onCeiling),

  // Room with tarps, being built
  item('construction-table', 'construction', 'trestle', 'Plank on sawhorses with tins and tools', facing(914, 414, 948, 433, 'S'), .95, 'traced', { replaces: ['office-top'] }),
  item('cons-light', 'construction', 'workLight', 'Work lamp on a tripod', facing(892, 351, 905, 364, 'E'), 1.55, 'low'),
  item('cons-buckets', 'construction', 'buckets', 'Paint buckets on the east side', facing(973, 358, 987, 372, 'W'), .38, 'low'),
  item('cons-ladder', 'construction', 'ladder', 'Ladder against the east wall', facing(983, 297, 991, 312, 'W'), 2.2, 'low', onWall),
  item('cons-studs', 'construction', 'studs', 'Bare framing and propped boards on the east wall', facing(985, 384, 991, 442, 'W'), 2.4, 'inferred', onWall),
  item('cons-lumber', 'construction', 'lumber', 'Short timber in the north-east corner', facing(973, 297, 989, 307, 'S'), .35, 'low'),
  item('cons-pallet', 'construction', 'pallet', 'Pallet on the west side', facing(892, 300, 904, 326, 'E'), .35, 'low', { variant: 0 }),
  item('construction-boxes', 'construction', 'boxStack', 'Small boxes in the south-east corner', facing(979, 446, 990, 456, 'N'), .6, 'low'),
  item('construction-crate', 'construction', 'crate', 'Box on the south wall', facing(893, 449, 909, 457, 'N'), .45, 'low'),
  item('cons-litter-s', 'construction', 'debris', 'Offcuts by the south wall', facing(922, 438, 958, 455, 'S'), .09, 'low'),
  item('cons-litter-n', 'construction', 'debris', 'Offcuts in the north end', facing(952, 258, 966, 284, 'W'), .09, 'low'),
  item('construction-lamp', 'construction', 'ceilingLamp', 'Cool lamp', facing(925, 388, 937, 400, 'S'), 3.0, 'low', onCeiling),

  // Cash room
  item('cash-table', 'cash', 'countingBench', 'Counting table with note counters and bundles', facing(1020, 328, 1069, 346, 'S'), 1.2, 'inferred'),
  item('cash-stacks', 'cash', 'cashStack', 'Stacked note bundles beside the table', facing(1020, 301, 1035, 317, 'S'), .5, 'low'),
  // Saved positions stand about 1.25 m up here; on the sheet the lamp pool washes it out.
  item('cash-pallet', 'cash', 'moneyPallet', 'Wrapped pallet of notes', facing(1025, 373, 1057, 401, 'S'), 1.2, 'low', { heightFrom: 'tracks' }),
  item('cash-blocks', 'cash', 'cashCage', 'Orange cage with sacks and bundles', facing(1095, 398, 1111, 432, 'W'), 1.0, 'traced'),
  item('cash-light', 'cash', 'workLight', 'Work lamp on a tripod', facing(1040, 298, 1052, 311, 'S'), 1.55, 'low'),
  item('cash-litter', 'cash', 'debris', 'Scraps by the south wall', facing(1066, 438, 1090, 452, 'S'), .09, 'low'),
  // The green strip along these walls is walked through in saved positions: it is the lower wall face.
  item('cash-face-e', 'cash', 'wallBand', 'Green lower wall on the east side', facing(1107, 298, 1110, 375, 'W'), 1.2, 'inferred', onWall),
  item('cash-face-angle', 'cash', 'wallBand', 'Green lower wall on the angle', { from: [1120, 388], to: [1117.8, 390], width: 28 }, 1.2, 'inferred', onWall),
  item('cash-face-s', 'cash', 'wallBand', 'Green lower wall below the angle', facing(1127, 400, 1130, 453, 'W'), 1.2, 'inferred', onWall),
  item('cash-lamp', 'cash', 'ceilingLamp', 'Bright work lamp', facing(1032, 358, 1044, 370, 'S'), 3.0, 'inferred', onCeiling),

  // East stair room
  item('stair-lamp', 'eaststair', 'wallLamp', 'Lamp on the west wall', facing(1116, 309, 1121, 317, 'E'), 1.9, 'low', onWall),
  item('stair-tube', 'eaststair', 'wallLamp', 'Red light on the east wall', facing(1171.5, 362, 1175, 392, 'E'), 2.0, 'inferred', { ...onWall, variant: 2 }),
  item('stair-poster', 'eaststair', 'painting', 'Picture on the east wall', facing(1175.5, 414, 1177.3, 430, 'W'), 1.6, 'low', { ...onWall, variant: 0 }),

  // Camera room
  item('cctv-desk', 'cctv', 'cctvDesk', 'Camera monitoring desk', facing(1044, 498, 1111, 515, 'S'), 1.3, 'inferred'),
  item('cctv-white', 'cctv', 'reelMachine', 'Pale machine in the south-east corner', facing(1139, 523, 1162, 553, 'W'), 1.45, 'inferred'),
  item('cctv-case', 'cctv', 'cabinet', 'Dark steel cabinet on the south wall', facing(1001, 545, 1033, 560, 'N'), 1.1, 'inferred', { variant: 1 }),
  item('cctv-board', 'cctv', 'painting', 'Pinboard on the south wall', facing(1003, 560, 1031, 562, 'N'), 1.6, 'low', { ...onWall, variant: 3 }),
  item('cctv-litter', 'cctv', 'debris', 'Scraps before the machine', facing(1090, 528, 1108, 542, 'S'), .09, 'low'),
  item('cctv-face-e', 'cctv', 'wallBand', 'Green lower wall on the east side', facing(1176, 464, 1179, 531, 'W'), 1.2, 'inferred', onWall),
  item('cctv-lamp', 'cctv', 'ceilingLamp', 'Lamp', facing(1070, 480, 1082, 492, 'S'), 3.0, 'low', onCeiling),

  // Catwalk over the garage. The sheet draws the rails as white lines like walls.
  // Two lengths: the published plan has a short wall across the rail's line near its east end.
  item('rail-north', 'catwalk', 'guardRail', 'Catwalk rail, north side', { from: [1079.6, 592.5], to: [1079.6, 594.5], width: 138 }, 1.05, 'inferred'),
  item('rail-north-east', 'catwalk', 'guardRail', 'Catwalk rail, north side', { from: [1155.3, 592.5], to: [1155.3, 594.5], width: 8 }, 1.05, 'inferred'),
  // The two published racks sit inside the garage void and belong to the floor below.
  item('rail-west', 'catwalk', 'guardRail', 'Catwalk rail, west side', { from: [1015, 672], to: [1017.9, 672], width: 152 }, 1.05, 'inferred', { replaces: ['square-rack', 'short-rack'] }),
  item('rail-south', 'catwalk', 'guardRail', 'Catwalk rail, south side', { from: [1052, 751], to: [1052, 748], width: 64 }, 1.05, 'inferred'),

];

export const floor2f: FloorPack = {
  source: {
    floor: '2F', sheet: 3, image: '/blueprints/clubhouse-3.jpg', size: [1600, 900],
    sha256: 'fabacde7be3e8ffea269b430474557f13fcdeed5e245699fbf3b19c2f163fc85',
  },
  rooms,
  floorScale: 1.03,
  // The garage seen from the catwalk. Inner edges are already scaled, as voids are not.
  voids: [[[1024.5, 599], [1172, 599], [1172, 798], [1047, 798], [1047, 759], [1024.5, 759]]],
  // The only drawn mined flight here crosses the rooftop vents west of the gym; no stair is there.
  phantomStairs: [rect(536, 396, 628, 520)],
  regions: [
    { room: 'office', finish: 'wood', grime: .24, polygon: [[794, 99], [970, 99], [970, 203], [893, 203], [893, 221], [794, 221]], tint: '#8a7152' },
    { room: 'red', finish: 'carpet', grime: .24, polygon: rect(890, 203, 970, 249), tint: '#6e2a22' },
    { room: 'vestibule', finish: 'wood', grime: .33, polygon: rect(836, 219, 889, 266), tint: '#6c5a40' },
    { room: 'corridor', finish: 'wood', grime: .3, polygon: [[643, 219], [837, 219], [837, 266], [696, 266], [696, 340], [643, 340]], tint: '#6e4432' },
    { room: 'bath', finish: 'tile', grime: .27, polygon: [[694, 266], [793, 266], [793, 310], [756, 342], [694, 342]], tint: '#b8aca0' },
    { room: 'gym', finish: 'concrete', grime: .36, polygon: rect(643, 342, 742, 481), tint: '#77695a' },
    { room: 'gym', finish: 'tile', grime: .27, polygon: rect(658, 404, 687, 468), tint: '#a8916f' },
    { room: 'bedroom', finish: 'wood', grime: .3, polygon: [[793, 266], [889, 266], [889, 382], [873, 382], [873, 481], [742, 481], [742, 342], [756, 342], [793, 310]], tint: '#705030' },
    { room: 'construction', finish: 'concrete', grime: .39, polygon: [[889, 249], [970, 249], [970, 294], [993, 294], [993, 459], [873, 459], [873, 381], [889, 381]], tint: '#77746a' },
    { room: 'cash', finish: 'parquet', grime: .3, polygon: [[993, 294], [1112, 294], [1112, 376], [1132, 398], [1132, 459], [1055, 459], [1055, 440], [993, 440]], tint: '#8a7a64' },
    { room: 'eaststair', finish: 'wood', grime: .27, polygon: [[1113, 294], [1149, 294], [1149, 343], [1181, 343], [1181, 454], [1132, 454], [1132, 395], [1113, 374]], tint: '#8a6a44' },
    { room: 'cctv', finish: 'wood', grime: .36, polygon: [[993, 439], [1054, 439], [1054, 462], [1181, 462], [1181, 535], [1172, 535], [1172, 563], [993, 563]], tint: '#8a6c4c' },
    { room: 'catwalk', finish: 'metal', grime: .33, polygon: [[993, 565], [1172, 565], [1172, 599], [1024.5, 599], [1024.5, 759], [1047, 759], [1047, 800], [993, 800]], tint: '#5d5a46' },
  ],
  walls: [
    { room: 'northstair', finish: 'brick', tint: '#7d4636' },
    { room: 'office', finish: 'panel', tint: '#6e5238' },
    { room: 'red', finish: 'plaster', tint: '#7e302a' },
    { room: 'vestibule', finish: 'plaster', tint: '#7a6a50' },
    { room: 'corridor', finish: 'brick', tint: '#77483a' },
    { room: 'bath', finish: 'tile', tint: '#c4bcb0' },
    { room: 'gym', finish: 'block', tint: '#6e6c5c' },
    { room: 'bedroom', finish: 'plank', tint: '#6e4c2c' },
    { room: 'construction', finish: 'plaster', tint: '#7d7a70' },
    { room: 'cash', finish: 'plaster', tint: '#8a9488' },
    { room: 'eaststair', finish: 'brick', tint: '#8a5a40' },
    { room: 'cctv', finish: 'panel', tint: '#7a5a3c' },
    { room: 'catwalk', finish: 'block', tint: '#6a664e' },
    { room: 'garagevoid', finish: 'block', tint: '#77766c' },
  ],
  stains: [
    { at: [935, 370], radius: [28, 36], strength: .22 },
    { at: [680, 430], radius: [20, 24], strength: .18 },
    { at: [1045, 380], radius: [30, 30], strength: .16 },
  ],
  props: PROPS,
  textiles: [
    textile('office-rug', 'office', 'persian', 'Pale patterned rug', rect(836, 136, 938, 193), 'traced', { color: '#b7a87c' }),
    textile('gym-mat-frame', 'gym', 'plain', 'Blue frame of the floor mat', rect(686, 406, 731, 466), 'traced', { color: '#3a5272' }),
    textile('gym-mat', 'gym', 'plain', 'Black floor mat', rect(689.5, 409.5, 727.5, 462.5), 'traced', { color: '#14171c', layer: 1 }),
    textile('tarp-dark', 'construction', 'tarp', 'Dark blue tarp', [[925, 273], [950, 272], [948, 330], [921, 329]], 'traced', { color: '#263652' }),
    textile('tarp-blue', 'construction', 'tarp', 'Blue tarp', [[913, 340], [936, 346], [919, 395], [899, 386]], 'traced', { color: '#3d5a8a' }),
    textile('construction-card', 'construction', 'cardboard', 'Flattened card', [[895, 289], [914, 281], [922, 327], [901, 331]], 'traced'),
    textile('construction-sheet', 'construction', 'plain', 'Stacked pale boards lying flat', rect(943, 362, 964, 391), 'traced', { color: '#c4bcae' }),
    textile('construction-dust', 'construction', 'cardboard', 'Torn paper by the trestle', [[950, 420], [968, 416], [973, 436], [955, 442]], 'low'),
    textile('shower-floor', 'bath', 'plain', 'Grey shower floor', rect(759, 272, 788, 292), 'low', { color: '#6e706a' }),
    textile('bath-mat', 'bath', 'striped', 'Striped bath mat', rect(741, 280, 757, 298), 'traced', { color: '#cfc9bc' }),
    textile('bed-board', 'bedroom', 'plain', 'Wooden board at the end of the bed', [[780, 399], [806, 404], [807, 424], [781, 424]], 'low', { color: '#9a7446' }),
    textile('bed-shirt', 'bedroom', 'plain', 'Dropped shirt', [[766, 444], [774, 439], [780, 447], [777, 458], [768, 455]], 'inferred', { color: '#4a5670' }),
    textile('bed-towel', 'bedroom', 'plain', 'Dropped towel', [[822, 420], [833, 416], [838, 427], [828, 433]], 'inferred', { color: '#8a4038' }),
    textile('bed-blanket', 'bedroom', 'plain', 'Blanket trailing off the bed', [[819, 455], [832, 458], [830, 475], [819, 473]], 'low', { color: '#b88a32' }),
    textile('stair-purple', 'eaststair', 'plain', 'Purple mat at the foot of the stair room', rect(1154, 414, 1176, 449), 'low', { color: '#4a2c46' }),
    textile('passage-litter', 'corridor', 'cardboard', 'Scraps by the north wall', [[694, 228], [722, 226], [724, 239], [697, 242]], 'low'),
  ],
  lights: [
    { at: [875, 155], color: '#ffd8a0', intensity: 1.6, radius: 5 },
    { at: [952, 184], color: '#ffc080', intensity: .9, radius: 2.8 },
    { at: [950, 226], color: '#ff5a3c', intensity: 1.6, radius: 3.5 },
    { at: [862, 240], color: '#e8c890', intensity: .7, radius: 2.8 },
    { at: [820, 244], color: '#ff6a40', intensity: 1.3, radius: 3.5 },
    { at: [670, 290], color: '#d8a878', intensity: .7, radius: 4 },
    { at: [728, 298], color: '#fff0e0', intensity: 1.4, radius: 4 },
    { at: [692, 392], color: '#f4f0ff', intensity: 2.0, radius: 4.5 },
    { at: [796, 432], color: '#ffd090', intensity: 1.8, radius: 4.5 },
    { at: [864, 325], color: '#ff9a40', intensity: 1.1, radius: 3 },
    { at: [820, 320], color: '#c89870', intensity: .6, radius: 4 },
    { at: [930, 400], color: '#d8e4f0', intensity: 1.2, radius: 5 },
    { at: [1040, 372], color: '#f0f4e8', intensity: 1.8, radius: 5.5 },
    { at: [1115, 418], color: '#ffc870', intensity: .9, radius: 2.5 },
    { at: [1160, 350], color: '#ffb470', intensity: 1.0, radius: 4 },
    { at: [1075, 495], color: '#ffd8a8', intensity: 1.2, radius: 5 },
    { at: [912, 358], color: '#fff2d8', intensity: 1.6, radius: 3.5 },
    { at: [1046, 326], color: '#f4fff0', intensity: 1.4, radius: 3.2 },
    { at: [1095, 650], color: '#e8f0f4', intensity: 1.1, radius: 5 },
    { at: [1050, 775], color: '#e8d0a0', intensity: .7, radius: 4 },
    { at: [750, 170], color: '#ffc080', intensity: .7, radius: 3.4 },
  ],
  // The flights seen on this floor belong to 1F's stairwells.
  stairwells: [],
  phantomWalls: [
    { prop: 'rail-north', a: [1043.5, 594.5], b: [1172, 594.5] },
    { prop: 'rail-west', a: [1017.9, 653], b: [1017.9, 749] },
    { prop: 'rail-south', a: [1027.5, 747.5], b: [1084, 747.5] },
  ],
};
