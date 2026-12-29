/**
 * Clubhouse 1F (sheet 2). Traced on the 1600x900 sheet and cross-read against saved
 * tracks; kitchen, garage and bar identities are partly from a public video (identity
 * only). Coordinates are the drawn pixels; `floorScale` moves floor things to where they
 * stand. Heights are estimates. The covered porch south of the bar lies outside the
 * published footprint and is left bare. Decoration only.
 */
import type { FloorPack } from '../../pack.ts';
import { facing, item, onCeiling, onWall, rect, textile } from './helpers.ts';

const rooms: FloorPack['rooms'] = {
  washroom: [[781, 64], [857, 64], [857, 116], [781, 116]],
  kitchen: [[783, 147], [818, 147], [818, 120], [865, 120], [865, 104], [950, 104], [950, 240], [783, 240]],
  northstair: [[697, 121], [778, 121], [778, 243], [697, 243]],
  corridor: [[697, 244], [950, 244], [950, 288], [697, 288]],
  toilets: [[562, 222], [693, 222], [693, 288], [562, 288]],
  westhall: [[512, 222], [557, 222], [557, 294], [642, 294], [642, 337], [620, 337], [620, 367], [578, 367], [578, 337],
    [557, 337], [557, 410], [512, 410]],
  pool: [[580, 373], [624, 373], [624, 343], [649, 343], [682, 377], [682, 500], [580, 500]],
  bar: [[649, 293], [830, 293], [830, 470], [686, 470], [686, 376], [649, 340]],
  stock: [[836, 293], [971, 293], [971, 430], [945, 430], [905, 470], [836, 470]],
  passage: [[905, 470], [945, 432], [972, 432], [972, 570], [905, 570]],
  east: [[978, 308], [1030, 308], [1030, 295], [1168, 295], [1194, 320], [1194, 357], [1148, 357], [1148, 421], [978, 421]],
  eaststair: [[1150, 360], [1192, 360], [1192, 481], [1150, 481]],
  storage: [[978, 427], [1148, 427], [1148, 522], [1114, 522], [1114, 552], [978, 552]],
  annex: [[1198, 386], [1286, 386], [1286, 521], [1198, 521]],
  garage: [[978, 557], [1108, 557], [1108, 583], [1112, 583], [1112, 530], [1148, 530], [1148, 709], [1170, 709], [1170, 753],
    [1148, 753], [1148, 783], [978, 783]],
  green: [[312, 416], [384, 416], [384, 528], [312, 528]],
  stage: [[389, 417], [575, 417], [575, 503], [597, 503], [597, 604], [476, 604], [476, 622], [389, 622]],
  southwest: [[335, 628], [470, 628], [470, 678], [405, 678], [405, 692], [335, 692]],
  office: [[477, 610], [597, 610], [597, 678], [477, 678]],
};

const PROPS: FloorPack['props'] = [
  // Bar
  item('u-bar', 'bar', 'clubBar', 'U-shaped bar lit red', facing(751, 320, 821, 366, 'S'), 1.08, 'traced'),
  item('bar-sofa', 'bar', 'sofa', 'Low seat pushed out south of the bar', facing(776, 446, 806, 463, 'N'), .82, 'inferred'),
  item('bar-table', 'bar', 'coffeeTable', 'Small low table', facing(728, 450, 750, 463, 'N'), .45, 'low'),
  item('bar-bin', 'bar', 'trashBin', 'Pale cans by the south wall', facing(809, 453, 820, 464, 'N'), .65, 'low'),
  item('bar-shelf', 'bar', 'bottleShelf', 'Bottle shelf on the east divider', facing(819, 339, 828, 385, 'W'), 1.8, 'inferred'),
  item('bar-neon', 'bar', 'wallLamp', 'Red light on the north wall', facing(762, 294.5, 770, 299.5, 'S'), 2.1, 'traced', onWall),
  item('bar-neon-2', 'bar', 'wallLamp', 'Red light on the north wall', facing(806, 293, 814, 298, 'S'), 2.1, 'inferred', onWall),
  ...[[776, 372], [790, 372], [806, 372]].map(([x, y], i) =>
    item('bar-stool-' + i, 'bar', 'stool', 'Bar stool', facing(x - 4, y - 4, x + 4, y + 4, 'N'), .76, 'low')),
  item('bar-sign', 'bar', 'neonBar', 'Neon bar sign on the west wall', facing(687.5, 448, 690.5, 470, 'E'), 2.05, 'low', onWall),
  item('bar-tv', 'bar', 'tv', 'Screen on the south wall', facing(700, 466.5, 722, 470, 'N'), 1.75, 'low', { ...onWall, variant: 1 }),
  item('bar-darts', 'bar', 'dartboard', 'Dart board on the south wall', facing(732, 466.5, 742, 470, 'N'), 1.7, 'low', onWall),
  item('bar-banner-w', 'bar', 'banner', 'Striped supporters banner', facing(685.5, 384, 688.5, 408, 'E'), 1.85, 'low', onWall),
  item('bar-banner-s', 'bar', 'banner', 'Striped supporters banner', facing(760, 466.5, 786, 470, 'N'), 1.85, 'low', { ...onWall, variant: 1 }),

  // Pool room
  item('pool-table', 'pool', 'poolTable', 'Pool table with a racked triangle', facing(605, 414, 631, 460, 'S'), .82, 'inferred'),
  item('pool-bench', 'pool', 'bench', 'Red padded bench on the angled wall', { from: [661.5, 362.5], to: [657, 367], width: 34 }, .8, 'inferred', { variant: 2 }),
  item('pool-lamp', 'pool', 'ceilingLamp', 'Lamp over the pool table', facing(612, 431, 624, 443, 'S'), 2.6, 'inferred', onCeiling),
  item('pool-lamp-n', 'pool', 'wallLamp', 'Yellow wall light', facing(675.5, 403, 680.5, 411, 'W'), 1.9, 'inferred', onWall),
  item('pool-lamp-s', 'pool', 'wallLamp', 'Yellow wall light', facing(675.5, 452, 680.5, 460, 'W'), 1.9, 'inferred', onWall),

  // Stage room
  item('pole-stage', 'stage', 'poleStage', 'Octagonal lit stage with a pole', facing(426, 521, 468, 563, 'S'), .4, 'inferred'),
  item('stage-counter', 'stage', 'stageCounter', 'Purple-rimmed counter, north arm', facing(431, 472, 505, 489, 'S'), 1.05, 'traced', { replaces: ['corner-long'] }),
  item('stage-counter-east', 'stage', 'stageCounter', 'Purple-rimmed counter, east arm', facing(506, 472, 523, 563, 'W'), 1.05, 'traced', { replaces: ['corner-east'] }),
  item('counter-box', 'stage', 'appliance', 'Pale unit standing at the counter', facing(470, 452, 498, 471, 'S'), .95, 'inferred'),
  item('stage-sofa', 'stage', 'purpleSofa', 'Long purple sofa on the south wall', facing(391, 603, 467, 621, 'N'), .82, 'traced'),
  item('stage-arcade', 'stage', 'arcade', 'Lit machine near the east wall', facing(560, 494, 574, 522, 'W'), 1.7, 'inferred'),
  ...[[452, 498], [478, 498], [496, 522], [496, 546]].map(([x, y], i) =>
    item('stool-' + i, 'stage', 'stool', 'Bar stool', facing(x - 4, y - 4, x + 4, y + 4, 'S'), .76, 'low')),
  item('stage-high-table', 'stage', 'roundTable', 'Small round table by the west wall', facing(395, 503, 410, 520, 'S'), .95, 'low', { variant: 1 }),
  item('stage-stool-a', 'stage', 'stool', 'Stool at the small table', facing(399, 489, 407, 497, 'S'), .76, 'low'),
  item('stage-stool-b', 'stage', 'stool', 'Stool at the small table', facing(399, 525, 407, 533, 'N'), .76, 'low'),
  item('stage-bottles', 'stage', 'debris', 'Bottles and glass beside the stage', facing(410, 547, 424, 568, 'E'), .09, 'inferred', { variant: 1 }),
  item('stage-sign', 'stage', 'neonClub', 'Neon sign on the north wall', facing(470, 417, 520, 420, 'S'), 2.25, 'low', onWall),
  item('stage-speaker-w', 'stage', 'speaker', 'Wall speaker', facing(389, 420, 397, 432, 'E'), 2.2, 'low', { ...onWall, variant: 1 }),
  item('stage-speaker-e', 'stage', 'speaker', 'Wall speaker', facing(545, 415, 555, 423, 'S'), 2.2, 'low', { ...onWall, variant: 1 }),
  item('stage-poster', 'stage', 'painting', 'Poster on the east wall', facing(594, 545, 596.5, 578, 'W'), 1.65, 'low', { ...onWall, variant: 2 }),
  item('stage-light', 'stage', 'ceilingLamp', 'Blue lamp over the stage', facing(441, 536, 453, 548, 'S'), 3.0, 'inferred', onCeiling),

  // Green room
  item('green-counter', 'green', 'counter', 'Pale counter along the east wall', facing(368, 421, 383, 478, 'W'), .92, 'traced'),
  item('green-crate', 'green', 'crate', 'Yellowish box', facing(348, 506, 364, 522, 'N'), .45, 'inferred'),
  item('green-lamp', 'green', 'ceilingLamp', 'Bare lamp', facing(336, 452, 346, 462, 'S'), 2.8, 'inferred', onCeiling),

  // South-west room and office
  item('sw-red', 'southwest', 'redChair', 'Red frame chair', facing(400, 629, 413, 642, 'S'), .9, 'inferred'),
  item('sw-bench', 'southwest', 'bench', 'Long dark bench on the south wall', facing(408, 666, 466, 677, 'N'), .5, 'inferred'),
  item('sw-lamp', 'southwest', 'wallLamp', 'Dim wall light', facing(330, 650, 335, 658, 'E'), 1.9, 'low', onWall),
  item('office-desk', 'office', 'desk', 'Lit desk with papers', facing(508, 652, 545, 668, 'N'), .76, 'inferred'),
  item('office-chair', 'office', 'officeChair', 'Desk chair', facing(520, 638, 532, 650, 'S'), 1.0, 'inferred'),
  item('office-lamp', 'office', 'tableLamp', 'Desk lamp', facing(535, 655, 543, 663, 'N'), 1.2, 'inferred', onWall),
  item('office-shelf', 'office', 'openShelving', 'Dark shelving on the east wall', facing(584, 634, 596, 674, 'W'), 1.8, 'inferred'),

  // Toilets
  item('stall-a', 'toilets', 'toiletStall', 'Toilet cubicle', facing(563, 223, 583, 252, 'S'), 2.0, 'traced'),
  item('stall-b', 'toilets', 'toiletStall', 'Toilet cubicle', facing(584, 223, 604, 252, 'S'), 2.0, 'traced'),
  item('stall-c', 'toilets', 'toiletStall', 'Toilet cubicle', facing(605, 223, 627, 252, 'S'), 2.0, 'traced'),
  item('toilet-basin', 'toilets', 'washbasin', 'Basin on the south wall', facing(564, 277, 586.5, 288, 'N'), .9, 'inferred'),
  item('toilet-lamp', 'toilets', 'wallLamp', 'Cold light', facing(684.5, 232, 689.5, 240, 'W'), 2.1, 'low', onWall),

  // West hall and corridor
  item('west-pipe', 'westhall', 'pipeRun', 'Pipe on the west wall', facing(512.5, 240, 515.5, 330, 'E'), 2.2, 'low', onWall),
  item('west-lamp', 'westhall', 'wallLamp', 'Blue light by the south door', facing(545, 406, 553, 411, 'N'), 2.0, 'inferred', onWall),
  item('corridor-lamp', 'corridor', 'wallLamp', 'Wall light', facing(794, 244, 802, 249, 'S'), 1.9, 'inferred', onWall),

  // Washroom annex
  item('wash-tub', 'washroom', 'bathtub', 'White tub in the north-west', facing(804, 66, 824, 80, 'S'), .55, 'low'),
  item('wash-basin', 'washroom', 'washbasin', 'Wood-topped basin unit', facing(826, 65, 848, 75, 'S'), .9, 'inferred'),
  item('wash-toilet', 'washroom', 'toilet', 'Toilet', facing(842, 92, 856, 104, 'W'), .8, 'low'),
  item('wash-bin', 'washroom', 'trashBin', 'Orange debris bin', facing(784, 93, 796, 104, 'N'), .5, 'low'),

  // Kitchen
  item('island', 'kitchen', 'kitchenIsland', 'White island with wine bottles', facing(871, 159, 886, 201, 'W'), .92, 'traced', { replaces: ['red-case'] }),
  item('range', 'kitchen', 'stove', 'Gas range', facing(930, 168, 949, 190, 'W'), .94, 'inferred'),
  item('fridge', 'kitchen', 'fridge', 'Tall fridge in the north-east corner', facing(932, 105, 949, 126, 'W'), 1.85, 'inferred'),
  item('counter-e-north', 'kitchen', 'kitchenCounter', 'Kitchen counter', facing(930, 133, 949, 167, 'W'), .92, 'traced'),
  item('counter-e-south', 'kitchen', 'kitchenCounter', 'Kitchen counter', facing(930, 191, 949, 227, 'W'), .92, 'traced'),
  item('sink', 'kitchen', 'kitchenSink', 'Sink under the north wall', facing(896, 105, 926, 121, 'S'), .92, 'inferred'),
  item('counter-south', 'kitchen', 'kitchenCounter', 'Counter on the south wall', facing(846, 228, 912, 239, 'N'), .92, 'traced'),
  item('kitchen-crate', 'kitchen', 'crate', 'Orange box in the south-west corner', facing(785, 227, 803, 239, 'N'), .5, 'inferred'),
  item('kitchen-lamp', 'kitchen', 'ceilingLamp', 'Kitchen lamp', facing(874, 172, 886, 184, 'S'), 3.0, 'inferred', onCeiling),

  // Stock room
  item('chair-stack', 'stock', 'chairStack', 'Stacked red chairs', facing(867, 324, 889, 364, 'E'), 1.1, 'inferred'),
  item('stock-box-a', 'stock', 'boxStack', 'Pale cartons', facing(890, 340, 908, 356, 'S'), .75, 'traced'),
  item('stock-box-b', 'stock', 'boxStack', 'Stacked cartons on the east side', facing(924, 338, 946, 362, 'S'), 1.25, 'traced', { variant: 1 }),
  item('stock-box-c', 'stock', 'boxStack', 'Cartons', facing(928, 364, 946, 380, 'W'), .7, 'inferred', { variant: 2 }),
  item('stock-unit', 'stock', 'arcade', 'Bright unit on the east wall', facing(957, 338, 969, 366, 'W'), 1.75, 'low'),
  item('stock-shelf', 'stock', 'openShelving', 'Racking on the north wall', facing(905, 295, 945, 307, 'S'), 1.9, 'low'),
  item('stock-crates', 'stock', 'crateStack', 'Crates in the south-west', facing(838, 448, 862, 468, 'N'), 1.0, 'low'),

  // Passage
  item('passage-lamp', 'passage', 'wallLamp', 'Wall light', facing(906, 520, 911, 528, 'E'), 1.9, 'low', onWall),

  // East room
  item('long-bench', 'east', 'table', 'Long wooden counter table', facing(1028, 350, 1087, 364, 'S'), .9, 'traced'),
  item('plank-shelf', 'east', 'clutterShelf', 'Long plank shelf on the north wall', facing(1034, 304, 1116, 312, 'S'), 1.2, 'traced'),
  item('east-drum', 'east', 'barrel', 'Dark drum', facing(1094, 305, 1110, 320, 'S'), .9, 'traced'),
  item('east-sink', 'east', 'kitchenSink', 'White sink unit on the east side', facing(1128, 376, 1146, 418, 'W'), .92, 'inferred'),
  item('east-white', 'east', 'cabinet', 'White unit beside the sink', facing(1132, 362, 1146, 374, 'W'), .9, 'inferred', { variant: 1 }),
  item('east-lamp', 'east', 'ceilingLamp', 'Lamp', facing(1064, 350, 1076, 362, 'S'), 2.9, 'low', onCeiling),

  // Storage behind the east room
  item('store-shelf', 'storage', 'openShelving', 'Dark shelving on the west wall', facing(979, 506, 991, 548, 'E'), 1.8, 'inferred'),
  item('store-boxes', 'storage', 'boxStack', 'Yellow boxes', facing(1080, 502, 1098, 524, 'W'), .7, 'inferred'),
  item('store-crate', 'storage', 'crate', 'Dark case', facing(1077, 533, 1096, 550, 'N'), .6, 'inferred', { variant: 2 }),
  item('store-bench', 'storage', 'bench', 'Red-brown bench on the north wall', facing(980, 428, 1018, 438, 'S'), .5, 'inferred', { variant: 0 }),

  // Garage
  item('bike-north', 'garage', 'motorcycle', 'Motorcycle on a stand', { from: [1024, 605], to: [1062, 605], width: 14 }, 1.15, 'traced'),
  item('bike-south', 'garage', 'motorcycle', 'Second motorcycle', { from: [1013, 656], to: [1056, 656], width: 14 }, 1.15, 'traced', { variant: 1 }),
  item('grate-a', 'garage', 'floorGrate', 'Floor grate', facing(1006, 621, 1030, 648, 'S'), .04, 'traced'),
  item('grate-b', 'garage', 'floorGrate', 'Floor grate', facing(1037, 621, 1062, 648, 'S'), .04, 'traced'),
  item('grate-c', 'garage', 'floorGrate', 'Floor grate', facing(1067, 621, 1092, 648, 'S'), .04, 'traced'),
  item('grate-d', 'garage', 'floorGrate', 'Long grate platform', facing(1044, 688, 1092, 715, 'S'), .04, 'traced'),
  item('tool-table', 'garage', 'workbench', 'Work table with tools and a bar', facing(1007, 688, 1038, 716, 'S'), 1.15, 'traced', { variant: 1 }),
  item('garage-chest', 'garage', 'toolChest', 'Red tool chest on the north wall', facing(1080, 558.5, 1098, 574, 'S'), 1.1, 'inferred', { variant: 0 }),
  item('garage-cab-n', 'garage', 'cabinet', 'Dark unit on the east wall', facing(1124, 611, 1146, 636, 'W'), 1.1, 'inferred', { variant: 1 }),
  item('garage-pallet', 'garage', 'crate', 'Wooden box', facing(1127, 640, 1146, 664, 'W'), .7, 'traced'),
  item('garage-cab-s', 'garage', 'toolChest', 'Blue tool cabinet', facing(1124, 666, 1146, 690, 'W'), 1.15, 'inferred', { variant: 2 }),
  item('garage-drum', 'garage', 'barrel', 'Red drum in the south-west corner', facing(980, 765, 993, 779, 'E'), .9, 'inferred', { variant: 2 }),
  item('garage-rail', 'garage', 'clutterShelf', 'Low shelf of parts along the south wall', facing(1099, 773, 1124, 782, 'N'), .8, 'inferred'),
  item('garage-jerry', 'garage', 'jerryCans', 'Yellow fuel cans by the stair', facing(1122, 589, 1141, 608, 'W'), .4, 'inferred'),
  item('garage-tyres-e', 'garage', 'tyres', 'Stacked tyres in the east niche', facing(1117, 534, 1133, 550, 'W'), .6, 'low'),
  item('garage-tools', 'garage', 'toolBoard', 'Tool board on the south wall', facing(1145, 670, 1148.5, 700, 'W'), 1.65, 'low', onWall),
  item('garage-mural', 'garage', 'mural', 'Painted emblem on the east wall', facing(1145, 632, 1148.5, 668, 'W'), 2.0, 'low', onWall),
  item('garage-lamp', 'garage', 'ceilingLamp', 'Cold lamp', facing(1024, 570, 1036, 582, 'S'), 3.2, 'inferred', onCeiling),

  // East annex
  item('annex-rack', 'annex', 'openShelving', 'Racking with parts', facing(1265, 442, 1280, 505, 'W'), 1.8, 'traced'),
  item('annex-crate', 'annex', 'crate', 'Box in the south-east corner', facing(1268, 503, 1283, 518, 'W'), .5, 'low'),
  item('annex-barrel', 'annex', 'barrel', 'Drum by the north wall', facing(1262, 388, 1274, 400, 'S'), .85, 'low'),
  item('annex-lamp', 'annex', 'wallLamp', 'Wall light', facing(1279, 450, 1285, 458, 'W'), 1.9, 'inferred', onWall),
];

export const floor1f: FloorPack = {
  source: {
    floor: '1F', sheet: 2, image: '/blueprints/clubhouse-2.jpg', size: [1600, 900],
    sha256: 'b49ac4a702c897242e887c91cad84bd175f8dc24f90f9ef85fdc685fea7f3c6d',
  },
  rooms,
  floorScale: 1.02,
  // The published footprint stops short of these rooms; painted in Detailed only.
  extraFloor: [
    [[509, 219], [560, 219], [560, 290], [645, 290], [645, 340], [622, 340], [622, 370], [576, 370], [576, 340], [560, 340], [560, 413], [509, 413]], // westhall
    [[576, 370], [622, 370], [622, 340], [650, 340], [685, 376], [685, 503], [576, 503]], // pool
    rect(309, 413, 386, 531), // green
    [[386, 414], [578, 414], [578, 500], [600, 500], [600, 607], [479, 607], [479, 625], [386, 625]], // stage
    [[332, 625], [473, 625], [473, 681], [408, 681], [408, 695], [332, 695]], // southwest
  ],
  regions: [
    { room: 'washroom', finish: 'tile', grime: .3, polygon: rect(778, 61, 860, 119), tint: '#98a09c' },
    { room: 'kitchen', finish: 'wood', grime: .21, polygon: [[780, 144], [818, 144], [818, 119], [862, 119], [862, 101], [953, 101], [953, 243], [780, 243]], tint: '#8f6c48' },
    { room: 'northstair', finish: 'wood', grime: .3, polygon: rect(694, 118, 780, 243), tint: '#6e4a30' },
    { room: 'corridor', finish: 'wood', grime: .3, polygon: rect(694, 243, 953, 290), tint: '#6a4230' },
    { room: 'toilets', finish: 'tile', grime: .39, polygon: rect(560, 219, 694, 290), tint: '#8d918c' },
    { room: 'westhall', finish: 'wood', grime: .33, polygon: [[509, 219], [560, 219], [560, 290], [645, 290], [645, 340], [622, 340], [622, 370], [576, 370], [576, 340], [560, 340], [560, 413], [509, 413]], tint: '#6b332c' },
    { room: 'pool', finish: 'carpet', grime: .18, polygon: [[576, 370], [622, 370], [622, 340], [650, 340], [685, 376], [685, 503], [576, 503]], tint: '#7c7a58' },
    { room: 'bar', finish: 'wood', grime: .3, polygon: [[645, 290], [833, 290], [833, 473], [684, 473], [684, 376], [645, 340]], tint: '#5c3a2c' },
    { room: 'stock', finish: 'concrete', grime: .36, polygon: rect(833, 290, 974, 473), tint: '#66655a' },
    // The published label is "Stage": saved positions on this east side sit 1 m above the west side,
    // at the plan's floor level, so it is finished as boards rather than raised.
    { room: 'stock', finish: 'wood', grime: .3, polygon: [[920, 296], [974, 296], [974, 430], [945, 430], [920, 455]], tint: '#8f7450' },
    { room: 'passage', finish: 'wood', grime: .33, polygon: [[903, 473], [945, 430], [975, 430], [975, 573], [903, 573]], tint: '#75563a' },
    { room: 'east', finish: 'concrete', grime: .3, polygon: [[975, 305], [1027, 305], [1027, 292], [1170, 292], [1197, 319], [1197, 358], [1149, 358], [1149, 424], [975, 424]], tint: '#77706a' },
    { room: 'eaststair', finish: 'wood', grime: .3, polygon: rect(1149, 358, 1195, 484), tint: '#7b5638' },
    { room: 'storage', finish: 'concrete', grime: .33, polygon: rect(975, 424, 1149, 555), tint: '#6e6f6c' },
    { room: 'annex', finish: 'concrete', grime: .36, polygon: rect(1195, 383, 1288, 524), tint: '#85807a' },
    { room: 'garage', finish: 'concrete', grime: .3, polygon: [[975, 555], [1110, 555], [1110, 527], [1151, 527], [1151, 707], [1173, 707], [1173, 755], [1151, 755], [1151, 786], [975, 786]], tint: '#8a8b87' },
    { room: 'green', finish: 'tile', grime: .33, polygon: rect(309, 413, 386, 531), tint: '#6f8a68' },
    { room: 'stage', finish: 'carpet', grime: .15, polygon: [[386, 414], [578, 414], [578, 500], [600, 500], [600, 607], [479, 607], [479, 625], [386, 625]], tint: '#5a2630' },
    { room: 'southwest', finish: 'concrete', grime: .39, polygon: [[332, 625], [473, 625], [473, 681], [408, 681], [408, 695], [332, 695]], tint: '#6c6658' },
    { room: 'office', finish: 'wood', grime: .27, polygon: rect(474, 607, 600, 681), tint: '#80603e' },
  ],
  walls: [
    { room: 'washroom', finish: 'tile', tint: '#8fa09c' },
    { room: 'kitchen', finish: 'brick', tint: '#96503c' },
    { room: 'northstair', finish: 'brick', tint: '#7d4636' },
    { room: 'corridor', finish: 'panel', tint: '#6a3128' },
    { room: 'toilets', finish: 'tile', tint: '#8c9690' },
    { room: 'westhall', finish: 'plaster', tint: '#7a332e' },
    { room: 'pool', finish: 'plaster', tint: '#6e7a5a' },
    { room: 'bar', finish: 'brick', tint: '#74382c' },
    { room: 'stock', finish: 'block', tint: '#5f6c62' },
    { room: 'passage', finish: 'brick', tint: '#80503c' },
    { room: 'east', finish: 'brick', tint: '#855444' },
    { room: 'eaststair', finish: 'brick', tint: '#855444' },
    { room: 'storage', finish: 'block', tint: '#85878a' },
    { room: 'annex', finish: 'metal', tint: '#77726a' },
    { room: 'garage', finish: 'block', tint: '#b6b6b0' },
    { room: 'green', finish: 'tile', tint: '#63805c' },
    { room: 'stage', finish: 'panel', tint: '#56222c' },
    { room: 'southwest', finish: 'plaster', tint: '#6f6a58' },
    { room: 'office', finish: 'panel', tint: '#8a5a34' },
  ],
  stains: [
    { at: [628, 262], radius: [40, 20], strength: .2 },
    { at: [1040, 640], radius: [34, 40], strength: .22 },
    { at: [900, 440], radius: [30, 22], strength: .18 },
  ],
  props: PROPS,
  textiles: [
    textile('stock-card-a', 'stock', 'cardboard', 'Flattened carton', rect(911, 376, 929, 393), 'traced'),
    textile('stock-card-b', 'stock', 'cardboard', 'Flattened carton', [[930, 398], [948, 394], [952, 414], [934, 418]], 'traced'),
    textile('annex-card', 'annex', 'cardboard', 'Flattened carton', rect(1242, 396, 1257, 414), 'inferred'),
    textile('garage-card', 'garage', 'cardboard', 'Cardboard on the floor', [[991, 667], [1008, 664], [1010, 678], [993, 681]], 'traced'),
    // Tracks walk straight across this red shape, so it is drawn flat rather than as a unit.
    textile('stair-red', 'northstair', 'plain', 'Red patch at the foot of the stair', rect(761, 217, 775, 242), 'low', { color: '#96302a' }),
    // Saved positions walk straight across this one, so it is drawn flat.
    textile('kitchen-runner', 'kitchen', 'plain', 'Red runner in the kitchen', rect(831, 159, 844, 196), 'low', { color: '#9a2a24' }),
    textile('lift-stand-n', 'garage', 'plain', 'Red lift stand under the motorcycle', rect(1022, 599, 1064, 612), 'inferred', { color: '#8e2a22' }),
    textile('lift-stand-s', 'garage', 'plain', 'Red lift stand under the motorcycle', rect(1011, 649, 1058, 663), 'inferred', { color: '#8e2a22' }),
    textile('office-rug', 'office', 'plain', 'Dark rug before the desk', rect(498, 618, 556, 636), 'low', { color: '#6b3426' }),
  ],
  lights: [
    { at: [786, 312], color: '#ff5a48', intensity: 1.9, radius: 4.5 },
    { at: [786, 350], color: '#ff6a40', intensity: 1.0, radius: 3.2 },
    { at: [800, 450], color: '#6fb4d8', intensity: .9, radius: 3.2 },
    { at: [714, 340], color: '#d89070', intensity: .6, radius: 4 },
    { at: [620, 438], color: '#dff2c0', intensity: 1.5, radius: 4.2 },
    { at: [660, 380], color: '#ffd8a0', intensity: .7, radius: 3 },
    { at: [447, 542], color: '#9ec0ff', intensity: 2.4, radius: 5.5 },
    { at: [470, 445], color: '#b05a8a', intensity: .8, radius: 4 },
    { at: [540, 590], color: '#8a4aa0', intensity: .7, radius: 4 },
    { at: [340, 456], color: '#c8ffc0', intensity: 1.6, radius: 3.5 },
    { at: [520, 662], color: '#ffb060', intensity: 1.9, radius: 3.8 },
    { at: [370, 652], color: '#c8d0b0', intensity: .8, radius: 3 },
    { at: [536, 390], color: '#6a90e0', intensity: 1.2, radius: 3 },
    { at: [535, 270], color: '#d0705a', intensity: .7, radius: 4 },
    { at: [620, 255], color: '#e8f0ec', intensity: 1.1, radius: 4 },
    { at: [820, 82], color: '#e0f4f0', intensity: 1.1, radius: 3 },
    { at: [880, 175], color: '#ffe8cc', intensity: 1.6, radius: 5 },
    { at: [820, 262], color: '#ff9a70', intensity: .7, radius: 4 },
    { at: [736, 200], color: '#e8b488', intensity: .7, radius: 4 },
    { at: [900, 360], color: '#b8d0c0', intensity: .7, radius: 4.5 },
    { at: [935, 520], color: '#ffc890', intensity: .7, radius: 3.5 },
    { at: [1070, 360], color: '#ffe0b8', intensity: 1.1, radius: 5 },
    { at: [1176, 440], color: '#ffc080', intensity: .9, radius: 3 },
    { at: [1040, 490], color: '#d8e0e8', intensity: .8, radius: 4.5 },
    { at: [1245, 455], color: '#ffe4c0', intensity: 1.2, radius: 4 },
    { at: [1025, 575], color: '#eef6ff', intensity: 1.6, radius: 5 },
    { at: [1070, 700], color: '#e8eef4', intensity: 1.0, radius: 5 },
    { at: [1150, 735], color: '#ffd0a0', intensity: .7, radius: 3 },
  ],
  // World metres on the mined cell edges (stair sidecar F21, F25, F26).
  stairwells: [
    { id: 'north', look: 'wood', runs: [
      { box: [-81.125, 100.375, -78.625, 102.375], climb: 'N', heights: [.1, .2, .4, .6, .8, .9, 1.1, 1.3] },
      { box: [-81.125, 102.375, -78.125, 103.125], climb: null, heights: [1.4] },
      { box: [-80.375, 103.125, -76.375, 104.125], climb: null, heights: [1.4] },
      { box: [-78.125, 102.625, -75.625, 103.125], climb: null, heights: [1.4] },
      { box: [-78.125, 98.625, -75.375, 102.625], climb: 'S',
        heights: [1.6, 1.8, 1.9, 2.1, 2.3, 2.5, 2.6, 2.8, 3, 3.2, 3.3, 3.5, 3.6, 3.7, 3.8, 3.8] },
    ] },
    { id: 'garage', look: 'concrete', runs: [
      { box: [-60.875, 61.875, -54.625, 64.375], climb: 'W',
        heights: [.2, .2, .2, .4, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 3.8] },
      { box: [-59.625, 64.375, -58.375, 65.375], climb: null, heights: [3.4] },
    ] },
    { id: 'east', look: 'wood', runs: [
      { box: [-50.875, 86.375, -48.125, 90.875], climb: 'N',
        heights: [.1, .2, .3, .5, .6, .9, 1, 1.2, 1.4, 1.6, 1.8, 1.9, 2.1, 2.3, 2.5, 2.7, 2.8, 2.9] },
      { box: [-51.625, 90.875, -48.125, 91.625], climb: null, heights: [3] },
      { box: [-50.625, 91.625, -49.625, 93.375], climb: null, heights: [3] },
      { box: [-52.875, 91.375, -50.625, 94.125], climb: 'W', heights: [3, 3, 3.1, 3.2, 3.3, 3.4, 3.6, 3.7, 3.8] },
    ] },
  ],
  // Outlines of the lamp and the island that the published plan reads as walls.
  phantomWalls: [
    { prop: 'pool-table', a: [608, 425], b: [624, 425] },
    { prop: 'pool-table', a: [624, 427.5], b: [627, 427.5] },
    { prop: 'pool-table', a: [621, 420], b: [621, 433] },
    { prop: 'island', a: [882.3, 164], b: [882.3, 173.9] },
    { prop: 'island', a: [882.3, 173.9], b: [882.3, 195] },
  ],
};
