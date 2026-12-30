/**
 * Oregon 1F, traced on the 1600x900 sheet 2: Meeting Hall, Rear Stage, Tower, Kitchen,
 * Dining Hall, Small Tower, Showers, Security, Classroom, Lobby and Garage. Room names
 * follow the callouts in lib/roomLabelData.ts; they help read an object, they do not add one.
 */
import type { FloorPack } from '../../pack.ts';
import { COOL, GREEN, NEUTRAL, WARM, box, facing, item, onWall, outline, pool, region, textile } from './shared.ts';
import { STAIRS_1F } from './stairs.ts';

// The fenced apron around the bus, traced to the front of the main building.
const southYard: FloorPack['rooms'][string] = [
  [321, 653], [372, 653], [372, 637], [449, 637], [449, 671], [748, 671],
  [745, 744], [756, 799], [752, 843], [672, 853], [340, 852], [340, 802], [313, 800],
];

const rooms: FloorPack['rooms'] = {
  smallTower: [[372, 475], [458, 475], [458, 422], [490, 422], [490, 631], [372, 631]],
  dining: box(494, 422, 632, 533),
  showers: box(494, 537, 599, 629),
  showerCorridor: [[458, 633], [603, 633], [603, 537], [633, 537], [633, 664], [458, 664]],
  kitchen: box(637, 435, 795, 533),
  security: box(637, 537, 765, 583),
  securityCorridor: [[637, 587], [767, 587], [767, 537], [795, 537], [795, 622], [637, 622]],
  whiteStairs: box(637, 626, 752, 663),
  classroom: box(799, 575, 853, 686),
  lobby: [[797, 537], [948, 537], [948, 572], [916, 572], [916, 686], [857, 686], [857, 572], [797, 572]],
  armoryStairs: box(919, 575, 947, 672),
  garage: box(953, 528, 1031, 648),
  meetingHall: [[799, 362], [851, 362], [851, 317], [948, 317], [948, 533], [918, 533], [918, 492], [821, 492],
    [821, 533], [799, 533]],
  stageNook: box(826, 497, 913, 533),
  kitchenCorridor: [[763, 317], [847, 317], [847, 358], [795, 358], [795, 431], [763, 431]],
  rearStage: [[763, 273], [906, 273], [906, 216], [955, 216], [955, 313], [763, 313]],
  tower: box(848, 216, 902, 273),
  southYard,
};

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 2, image: '/blueprints/oregon-2.jpg', size: [1600, 900],
    sha256: '50a665d265b4a66ad5900640b7b1f0f725223973a0ffda96c2b64ab934f3a89e' },
  floorScale: 1.02,
  rooms,
  regions: [
    region('smallTower', 'tile', .7, '#6f675c', [[370, 473], [456, 473], [456, 420], [492, 420], [492, 633], [370, 633]]),
    region('dining', 'concrete', .35, '#8d857a', box(492, 420, 635, 535)),
    region('showers', 'tile', .65, '#77797a', box(492, 535, 601, 631)),
    region('showerCorridor', 'concrete', .5, '#7d776d', [[456, 631], [601, 631], [601, 535], [635, 535], [635, 667], [456, 667]]),
    region('kitchen', 'checker', .3, '#c9c1ad', box(635, 433, 797, 535)),
    region('security', 'concrete', .45, '#5f7478', box(635, 535, 767, 585)),
    region('securityCorridor', 'parquet', .45, '#7a573c', [[635, 585], [765, 585], [765, 535], [797, 535], [797, 624], [635, 624]]),
    region('whiteStairs', 'wood', .5, '#6d5039', box(635, 624, 754, 667)),
    region('classroom', 'parquet', .4, '#8a6440', box(797, 573, 855, 688)),
    region('lobby', 'parquet', .45, '#6f4f39', [[795, 535], [950, 535], [950, 574], [918, 574], [918, 688], [855, 688],
      [855, 574], [795, 574]]),
    region('armoryStairs', 'wood', .45, '#5f4432', box(917, 573, 949, 674)),
    region('garage', 'concrete', .65, '#63625c', box(951, 526, 1034, 650)),
    region('meetingHall', 'wood', .35, '#6f4f38', [[797, 360], [849, 360], [849, 315], [950, 315], [950, 535], [916, 535],
      [916, 494], [824, 494], [824, 535], [797, 535]]),
    region('stageNook', 'wood', .35, '#5e4330', box(824, 494, 916, 535)),
    region('kitchenCorridor', 'concrete', .5, '#6c7254', [[761, 315], [849, 315], [849, 360], [797, 360], [797, 433], [761, 433]]),
    region('rearStage', 'concrete', .5, '#666e4e', [[761, 271], [904, 271], [904, 214], [957, 214], [957, 315], [761, 315]]),
    region('tower', 'concrete', .4, '#85827a', box(846, 214, 904, 275)),
    region('southYard', 'grass', .6, '#77794a', southYard),
    // Tinted fine grit for the packed dirt, with short grass at the fence.
    region('southYard', 'asphalt', .55, '#80725b', [[323, 655], [374, 655], [453, 671], [744, 671],
      [740, 735], [747, 791], [658, 809], [473, 800], [348, 790], [319, 796]]),
  ],
  walls: [
    { room: 'smallTower', finish: 'block', tint: '#8d8678' },
    { room: 'dining', finish: 'plaster', tint: '#b3a98f' },
    { room: 'showers', finish: 'tile', tint: '#b8bcb4' },
    { room: 'showerCorridor', finish: 'plaster', tint: '#a49a82' },
    { room: 'kitchen', finish: 'tile', tint: '#d5cdb6' },
    { room: 'security', finish: 'block', tint: '#71878b' },
    { room: 'securityCorridor', finish: 'plank', tint: '#80603f' },
    { room: 'whiteStairs', finish: 'plank', tint: '#d8d0bc' },
    { room: 'classroom', finish: 'panel', tint: '#a48058' },
    { room: 'lobby', finish: 'plank', tint: '#80603f' },
    { room: 'armoryStairs', finish: 'plank', tint: '#7a5b3d' },
    { room: 'garage', finish: 'metal', tint: '#7d8078' },
    { room: 'meetingHall', finish: 'plank', tint: '#76553a' },
    { room: 'stageNook', finish: 'plank', tint: '#6d4f37' },
    { room: 'kitchenCorridor', finish: 'plaster', tint: '#8d9272' },
    { room: 'rearStage', finish: 'plaster', tint: '#8d9272' },
    { room: 'tower', finish: 'block', tint: '#9a958a' },
  ],
  stains: [
    { at: [400, 560], radius: [20, 34], strength: .45 },
    { at: [555, 585], radius: [26, 20], strength: .4 },
    { at: [720, 505], radius: [30, 12], strength: .25 },
    { at: [975, 615], radius: [16, 18], strength: .55 },
    { at: [790, 300], radius: [24, 10], strength: .35 },
    { at: [870, 420], radius: [22, 36], strength: .2 },
  ],
  props: [
    // Meeting Hall: the stage at the north end, pews across the hall, two by the east runner.
    item('stage', 'meetingHall', 'stageDeck', 'Low plank stage', facing(853, 320, 937, 358, 'S'), .16, 'inferred'),
    item('lectern', 'meetingHall', 'lectern', 'Lectern on the stage', facing(868, 347, 881, 359, 'S'), 1.2, 'inferred'),
    item('stage-bench', 'meetingHall', 'bench', 'Pale bench along the back of the stage', facing(903, 321.5, 927, 327, 'S'), .55, 'low', { variant: 2 }),
    item('stage-litter', 'meetingHall', 'litter', 'Papers on the stage', facing(860, 324, 898, 345, 'S'), .08, 'low'),
    item('pew-blanket', 'meetingHall', 'coveredPew', 'Pew with a striped blanket', facing(848, 392, 881, 408, 'N'), .9, 'inferred', { variant: 1 }),
    item('pew-fleece', 'meetingHall', 'coveredPew', 'Pew with a sheepskin', facing(839, 436, 878, 454, 'N'), .9, 'traced', { variant: 0 }),
    item('pew-east-1', 'meetingHall', 'pew', 'Pew across the east runner', facing(905, 399, 936, 412, 'N'), .9, 'traced'),
    item('pew-east-2', 'meetingHall', 'pew', 'Pew across the east runner', facing(906, 437, 935, 450, 'N'), .9, 'traced'),
    item('pew-east-3', 'meetingHall', 'pew', 'Short pew by the east wall', facing(923, 451.5, 944, 462, 'N'), .9, 'inferred'),
    item('hall-chair-fallen', 'meetingHall', 'chair', 'Chair pushed askew', { from: [802, 384], to: [814, 394], width: 7 }, .9, 'low', { variant: 0 }),
    item('hall-armchair', 'meetingHall', 'armchair', 'Grey rounded seat by the lamp', facing(820, 469, 834, 485, 'E'), .8, 'low', { variant: 1 }),
    item('hall-radiator-n', 'meetingHall', 'radiator', 'White fitting on the east wall', facing(943, 372, 946.5, 385, 'W'), .9, 'low', onWall),
    item('hall-radiator-s', 'meetingHall', 'radiator', 'White fitting on the east wall', facing(943, 468, 946.5, 483, 'W'), .9, 'low', onWall),
    item('nook-pew', 'stageNook', 'pew', 'Brown bench behind the partition', facing(856, 497.5, 888, 505, 'S'), .85, 'traced'),

    // Kitchen Corridor and Rear Stage.
    item('corridor-rail-n', 'kitchenCorridor', 'wallRail', 'Long timber rail on the corridor wall', facing(785, 362, 794, 394, 'W'), .9, 'inferred'),
    item('corridor-rail-s', 'kitchenCorridor', 'wallRail', 'Long timber rail on the corridor wall', facing(785, 396, 794, 429, 'W'), .9, 'inferred'),
    item('rear-heater', 'rearStage', 'boxHeater', 'White boxed unit', facing(917, 288, 933, 309, 'W'), 1, 'inferred'),
    item('rear-shelf', 'rearStage', 'openShelving', 'Shelves on the east wall', facing(944, 250, 954, 286, 'W'), 1.8, 'inferred', { variant: 1 }),
    item('rear-box', 'rearStage', 'boxStack', 'Box in the corner', facing(929, 219, 940, 230, 'S'), .6, 'low'),
    item('rear-emergency', 'rearStage', 'wallLamp', 'Wall lamp', facing(953, 297, 955.5, 301, 'W'), 2.1, 'low', { ...onWall, variant: 3 }),

    // Tower: the sheet's steps and diagonal rail. Its mined cells are hidden while this stands.
    item('tower-stair', 'tower', 'towerFlight', 'Tower stair', facing(851, 232, 899, 270, 'N'), 3.3, 'inferred'),

    // Kitchen: the L island, a run of counters under the north wall and two along the south.
    item('island', 'kitchen', 'kitchenIsland', 'L-shaped range island', facing(664, 468, 708, 498, 'S'), .92, 'traced',
      { replaces: ['kitchen-island'] }),
    item('counter-nw', 'kitchen', 'kitchenCounter', 'Counter', facing(655, 436, 676, 446, 'S'), 1.25, 'traced', { variant: 1 }),
    item('sink', 'kitchen', 'kitchenSink', 'Sink', facing(677, 436, 697, 446, 'S'), 1.2, 'inferred', { variant: 1 }),
    item('stove', 'kitchen', 'stove', 'Black range', facing(699, 436, 713, 446, 'S'), 1.1, 'inferred', { variant: 1 }),
    item('counter-ne', 'kitchen', 'kitchenCounter', 'Counter', facing(715, 436, 745, 446, 'S'), 1.25, 'traced', { variant: 1 }),
    item('east-table', 'kitchen', 'table', 'Pale work table by the stub wall', facing(761, 462, 786, 473, 'S'), .76, 'traced', { variant: 0 }),
    item('counter-sw', 'kitchen', 'kitchenCounter', 'South counter', facing(693, 520, 733, 532.5, 'N'), 1.25, 'traced', { variant: 1 }),
    item('counter-se', 'kitchen', 'cabinet', 'South sideboard', facing(752, 520, 778, 532.5, 'N'), .9, 'traced', { variant: 0 }),
    item('kitchen-litter', 'kitchen', 'litter', 'Scraps on the floor', facing(722, 494, 740, 510, 'S'), .08, 'low'),

    // Dining Hall: tables on rugs, a slatted crate, the grey bench table by the east side.
    item('dining-table', 'dining', 'table', 'Table with papers', { from: [519, 459], to: [547, 453], width: 19 }, 1, 'traced', { variant: 0 }),
    item('dining-crate', 'dining', 'slatCrate', 'Slatted crate on the rug', facing(533, 499, 550, 529, 'S'), .65, 'inferred'),
    item('dining-long-table', 'dining', 'table', 'Grey table', facing(577, 462, 607, 476, 'E'), .76, 'inferred', { variant: 1 }),
    item('dining-chair', 'dining', 'chair', 'Chair at the grey table', facing(577, 451, 586, 461, 'S'), .92, 'inferred', { variant: 3 }),
    item('dining-wall-cupboard', 'dining', 'cabinet', 'Wall cupboard', facing(627, 500, 632.5, 519, 'W'), 1.5, 'low', { ...onWall, variant: 3 }),
    item('dining-bench', 'dining', 'bench', 'Bench under the north wall', facing(559, 423, 589, 430, 'S'), .45, 'low', { variant: 0 }),
    item('dining-litter-a', 'dining', 'litter', 'Cups and papers', facing(606, 428, 624, 445, 'S'), .08, 'low'),
    item('dining-litter-b', 'dining', 'litter', 'Cups and papers', facing(610, 488, 624, 504, 'S'), .08, 'low'),

    // Small Tower ground room: boards on a blue tarp, offcuts along the west wall.
    item('board-stack', 'smallTower', 'lumber', 'Boards stacked on the tarp', facing(430, 527, 456, 575, 'N'), .45, 'traced', { variant: 0 }),
    item('yellow-post', 'smallTower', 'lumber', 'Yellow and black post', { from: [457, 575], to: [476, 588], width: 4 }, .15, 'traced', { variant: 1 }),
    item('scrap', 'smallTower', 'lumber', 'Loose timber and a shovel', facing(374, 537, 400, 582, 'N'), .35, 'inferred', { variant: 2 }),
    item('supply-case', 'smallTower', 'crate', 'Yellow and white case', facing(406, 520.5, 416, 531, 'E'), .5, 'low', { variant: 2, color: '#c9ab36' }),
    item('dark-crate', 'smallTower', 'crate', 'Dark crate', facing(434, 609, 447, 626, 'N'), .7, 'inferred', { variant: 1 }),
    item('dark-table', 'smallTower', 'crate', 'Flat dark case', facing(449, 606, 481, 621, 'N'), .45, 'low', { variant: 2 }),
    item('red-chest', 'smallTower', 'toolChest', 'Red chest under the window', facing(376, 617, 397, 628, 'N'), .7, 'low', { variant: 0 }),

    // Showers: drying frame, stool, two timber lockers opened like benches.
    item('drying-frame', 'showers', 'dryingRack', 'Drying frame', facing(496, 538.5, 529, 551, 'S'), 1.5, 'inferred'),
    item('shower-stool', 'showers', 'chair', 'White plastic chair', facing(538, 567, 548, 580, 'W'), .85, 'inferred', { variant: 1 }),
    item('shower-rack-n', 'showers', 'slatCrate', 'Timber cubby', facing(577, 584, 598, 604, 'W'), .7, 'inferred'),
    item('shower-rack-s', 'showers', 'slatCrate', 'Timber cubby', facing(577, 606, 598, 627, 'W'), .7, 'inferred'),
    item('shower-box', 'showers', 'boxStack', 'Box by the south wall', facing(545, 615, 561, 627, 'N'), .5, 'inferred'),

    // Security: radio desk on the west wall, the dark strip and cases along the south.
    item('radio-desk', 'security', 'desk', 'Desk with equipment', facing(638, 546, 650, 564, 'E'), 1.15, 'inferred', { variant: 2 }),
    item('security-panel', 'security', 'cabinet', 'Grey box with knobs', facing(637.5, 549, 641, 561, 'E'), 1.7, 'inferred', { ...onWall, variant: 3 }),
    item('security-counter', 'security', 'counter', 'Low counter along the south wall', facing(640, 576, 686, 582.5, 'N'), .95, 'inferred', { variant: 2 }),
    item('security-safe', 'security', 'crate', 'Dark cabinet', facing(689, 569, 704, 582, 'N'), .8, 'inferred', { variant: 2 }),
    item('security-slats', 'security', 'slatCrate', 'Slatted case', facing(716, 570, 729, 582, 'N'), .4, 'low'),

    // Classroom: a work table, two small chairs, books and scattered paper.
    item('class-table', 'classroom', 'table', 'Low table with books', facing(802, 665, 831, 681, 'N'), .72, 'inferred', { variant: 0 }),
    item('class-chair-a', 'classroom', 'chair', 'Small chair', facing(800, 577, 809, 586, 'E'), .8, 'inferred', { variant: 1, color: '#c46b25' }),
    item('class-chair-b', 'classroom', 'chair', 'Small chair', facing(801, 590, 810, 599, 'S'), .8, 'inferred', { variant: 1, color: '#c46b25' }),
    item('class-chair-c', 'classroom', 'chair', 'Small chair at the table', facing(811, 653, 820, 662, 'S'), .8, 'low', { variant: 1, color: '#46766a' }),
    item('class-boxes', 'classroom', 'boxStack', 'Pale boxes by the west wall', facing(800, 621, 812, 637, 'E'), .4, 'low'),
    item('class-papers-a', 'classroom', 'litter', 'Scattered drawings', facing(812, 596, 840, 622, 'S'), .08, 'traced'),
    item('class-papers-b', 'classroom', 'litter', 'Scattered drawings', facing(826, 636, 847, 656, 'S'), .08, 'low'),

    // Lobby and Armory Stairs.
    item('lobby-rail', 'lobby', 'railing', 'Timber rail beside the Armory Stairs', facing(909, 578, 913, 640, 'W'), 1.05, 'inferred', { variant: 0 }),
    item('lobby-bench', 'lobby', 'bench', 'Low bench by the south door', facing(886, 672, 906, 681, 'N'), .45, 'low', { variant: 0 }),

    // Garage: generator on the tarp, shelving, crates and the long bench on the east wall.
    item('garage-generator', 'garage', 'generator', 'White generator on the tarp', facing(970, 558, 988, 572, 'S'), .9, 'inferred', { variant: 0 }),
    item('garage-cans', 'garage', 'jerrycans', 'Cans by the generator', facing(971, 574, 988, 581, 'S'), .45, 'inferred'),
    item('garage-shelf', 'garage', 'openShelving', 'Shelf on the north wall', facing(958, 529.5, 990, 537, 'S'), 1.5, 'inferred', { variant: 0 }),
    item('garage-crates', 'garage', 'crateStack', 'Stacked crates', facing(1008, 543, 1026, 569, 'W'), 1.4, 'inferred', { variant: 0 }),
    item('garage-bench', 'garage', 'workbench', 'Long dark workbench', facing(1018, 585, 1030, 630, 'W'), 1.6, 'traced', { variant: 1 }),
    item('garage-rod', 'garage', 'lumber', 'Bar lying by the south wall', facing(995, 619, 1014, 624, 'E'), .1, 'low', { variant: 1 }),
    item('yard-bus', 'southYard', 'schoolBus', 'Yellow school bus', { from: [479, 768], to: [630, 734], width: 35 },
      3.05, 'traced', { unscaled: true }),
    item('yard-timber', 'southYard', 'lumber', 'Timber pile near the fence', facing(352, 715, 404, 779, 'N'),
      .7, 'inferred', { variant: 2, unscaled: true }),
  ],
  textiles: [
    { ...textile('yard-fabric', 'southYard', 'tarp', 'Blue-grey scrap east of the bus',
      [[632, 778], [647, 774], [656, 786], [640, 795]], 'low', '#647a7d'), unscaled: true },
    // Meeting Hall runners.
    textile('runner-west', 'meetingHall', 'plain', 'Dark runner', box(807, 409, 829, 476), 'traced', '#45473a'),
    textile('runner-west-border', 'meetingHall', 'striped', 'Runner weave', box(810, 413, 826, 472), 'inferred', '#5a5c48', 1),
    textile('runner-east', 'meetingHall', 'plain', 'Dark runner', [[899, 393], [920, 392], [923, 459], [902, 460]], 'traced', '#45473a'),
    textile('runner-east-border', 'meetingHall', 'striped', 'Runner weave', [[902, 397], [917, 396], [920, 455], [905, 456]], 'inferred', '#5a5c48', 1),
    textile('hall-mat', 'meetingHall', 'plain', 'Faded centre mat', box(849, 455, 877, 488), 'low', '#6f543b'),
    textile('nook-runner', 'stageNook', 'striped', 'Long dark rug', box(829, 507, 892, 526), 'traced', '#4a473c'),
    // Dining Hall rugs.
    textile('rug-table', 'dining', 'plain', 'Brown rug under the table', [[514, 434], [554, 445], [545, 470], [507, 461]], 'traced', '#5c3f27'),
    textile('rug-crate', 'dining', 'plain', 'Brown rug under the crate', [[513, 484], [544, 485], [541, 525], [511, 524]], 'traced', '#56391f'),
    // Small Tower.
    textile('blue-tarp', 'smallTower', 'tarp', 'Blue tarp', box(422, 527, 464, 574), 'traced', '#3a587e'),
    textile('frame-n', 'smallTower', 'plain', 'Yellow floor frame', box(377, 587, 399, 589), 'low', '#a98b25'),
    textile('frame-s', 'smallTower', 'plain', 'Yellow floor frame', box(377, 607, 399, 609), 'low', '#a98b25'),
    textile('frame-w', 'smallTower', 'plain', 'Yellow floor frame', box(377, 589, 379, 607), 'low', '#a98b25'),
    textile('frame-e', 'smallTower', 'plain', 'Yellow floor frame', box(397, 589, 399, 607), 'low', '#a98b25'),
    // Showers: the striped cloths dropped across the floor.
    textile('towel-a', 'showers', 'striped', 'Striped towel', [[496, 553], [513, 558], [509, 573], [495, 569]], 'traced', '#d2c6bd'),
    textile('towel-b', 'showers', 'striped', 'Striped towel', box(515, 556, 534, 567), 'traced', '#d2c6bd'),
    textile('towel-c', 'showers', 'striped', 'Striped towel', [[563, 569], [576, 571], [573, 590], [560, 587]], 'traced', '#c9bcb4'),
    textile('towel-d', 'showers', 'striped', 'Striped towel', box(561, 601, 574, 620), 'traced', '#c9bcb4'),
    // Garage.
    textile('garage-tarp', 'garage', 'tarp', 'Blue tarp', [[958, 544], [997, 545], [998, 579], [990, 590], [959, 590]], 'traced', '#2f5a8c'),
    // Lobby.
    textile('lobby-mat', 'lobby', 'rubber', 'Dark mat at the stair foot', box(897, 642, 915, 664), 'low', '#2b2a27'),
  ],
  lights: [
    pool(875, 370, WARM, 1.5, 5), pool(875, 450, WARM, 1.4, 5), pool(869, 515, WARM, .9, 3),
    pool(805, 390, GREEN, 1.1, 3.5), pool(870, 292, NEUTRAL, 1.5, 4), pool(930, 260, GREEN, 1, 3.5), pool(875, 250, NEUTRAL, 1, 3),
    pool(690, 465, NEUTRAL, 1.5, 4.5), pool(755, 500, WARM, 1, 4),
    pool(535, 465, WARM, 1.5, 4.5), pool(600, 480, NEUTRAL, 1, 4.5),
    pool(410, 570, WARM, 1.1, 4), pool(455, 605, WARM, 1.2, 3.5), pool(473, 437, WARM, 1.2, 3),
    pool(545, 590, COOL, 1.4, 4.5), pool(610, 570, NEUTRAL, .9, 3), pool(530, 648, NEUTRAL, 1.1, 3.5),
    pool(670, 560, COOL, 1.2, 4), pool(740, 560, COOL, .8, 3),
    pool(720, 605, WARM, 1.1, 3.5), pool(700, 645, WARM, .9, 3), pool(780, 560, WARM, 1, 3),
    pool(825, 600, WARM, 1.3, 3.5), pool(825, 660, WARM, 1.1, 3.5),
    pool(885, 620, WARM, 1.3, 4), pool(850, 555, WARM, 1, 3.5), pool(932, 620, WARM, .9, 2.5),
    pool(985, 570, NEUTRAL, 1.4, 4.5), pool(995, 625, COOL, .9, 3),
  ],
  stairwells: STAIRS_1F,
  // Floor-hatch outlines and one short stroke published as walls; the sheet draws no wall there.
  phantomWalls: [
    ...outline('stage', [[[884, 365], [884, 381.9]], [[905.5, 364], [905.5, 381.9]], [[886, 362.6], [903.9, 362.6]],
      [[886, 384], [904, 384]], [[879, 324.9], [895.9, 324.9]], [[897, 326.4], [915, 326.4]]]),
    ...outline('security-slats', [[[756.5, 559], [756.5, 576.9]], [[736, 557], [755, 557]]]),
    ...outline('lobby-rail', [[[903.4, 607], [903.4, 625]], [[884, 627], [902.1, 627]]]),
    ...outline('island', [[[662.6, 506.3], [688.8, 506.3]]]),
  ],
  // The tower's mined flight also covers the rear stage, which saved tracks say stands higher
  // than the rest of the floor. The sheet shows no steps there, so it stays level.
  phantomStairs: [[[822, 277], [906, 277], [906, 364], [822, 364]]],
  modelledStairs: [[[822, 222], [906, 222], [906, 277], [822, 277]]],
  extraFloor: [southYard],
};
