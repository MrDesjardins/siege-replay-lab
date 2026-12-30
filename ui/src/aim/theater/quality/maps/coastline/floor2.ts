/**
 * Coastline 2F, traced on the 1600x900 sheet 2. The red bands on the sheet mark breakable
 * floor seen as a line of sight, not a floor colour; floor tones are read between them.
 * The west deck and the courtyard are not rooms here: the renderer draws the deck from the
 * roof sheet, and the courtyard is open to the floor below.
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, pool, textile } from './shared.ts';
import { STAIRS_2F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  hookah: box(536, 275, 631, 430),
  billiards: [[536, 437], [621, 437], [621, 541], [588, 573], [536, 573]],
  lounge: box(624, 437, 695, 538),
  aqua: [[536, 578], [589, 576], [624, 543], [695, 543], [695, 649], [536, 649]],
  southDeck: box(536, 656, 695, 677),
  hall: [[636, 232], [695, 232], [695, 387], [848, 387], [848, 431], [636, 431]],
  vip: box(700, 233, 848, 380),
  bath: box(853, 233, 959, 292),
  washroom: box(966, 233, 1042, 292),
  penthouse: [[853, 298], [1042, 298], [1042, 385], [1002, 385], [1002, 431], [903, 431], [903, 380], [853, 380]],
  theater: box(902, 437, 1001, 570),
  tvHall: box(853, 386, 897, 575),
  southEast: [[853, 575], [1001, 575], [1001, 619], [897, 619], [897, 651], [853, 651]],
  seStairs: box(897, 624, 1001, 658),
  luggage: [[699, 576], [848, 576], [848, 659], [774, 659], [774, 620], [699, 620]],
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 2, image: '/blueprints/coastline-2.jpg', size: [1600, 900],
    sha256: '49d9baa8b55c7f355b3ce60eec55306b850c510d8c10c3263d625ad0d624bbea' },
  // The sweep over solid props is shallow here (minimum at 1.02, 1.03 within 4 samples), so this floor takes
  // the factor 1F supports clearly.
  floorScale: 1.03,
  rooms,
  regions: [
    { room: 'hookah', finish: 'wood', grime: .12, tint: '#6b3b2e', polygon: box(534, 272, 634, 433) },
    { room: 'billiards', finish: 'wood', grime: .12, tint: '#b9854f', polygon: [[534, 434], [622, 434], [622, 542], [589, 576], [534, 576]] },
    { room: 'lounge', finish: 'wood', grime: .12, tint: '#8e5138', polygon: box(622, 434, 697, 541) },
    { room: 'aqua', finish: 'wood', grime: .12, tint: '#a9714a', polygon: [[534, 576], [589, 575], [623, 541], [697, 541], [697, 652], [534, 652]] },
    { room: 'southDeck', finish: 'stone', grime: .15, tint: '#d8cdb9', polygon: box(534, 652, 697, 679) },
    { room: 'hall', finish: 'wood', grime: .12, tint: '#9c6c4c', polygon: [[634, 229], [697, 229], [697, 384], [851, 384], [851, 434], [634, 434]] },
    { room: 'vip', finish: 'wood', grime: .12, tint: '#75482f', polygon: box(697, 229, 851, 384) },
    { room: 'bath', finish: 'tile', grime: .08, tint: '#eef0ea', polygon: box(851, 229, 924, 296) },
    { room: 'bath', finish: 'stone', grime: .1, tint: '#d9c49c', polygon: box(924, 229, 963, 296) },
    { room: 'washroom', finish: 'stone', grime: .15, tint: '#bd9670', polygon: box(963, 229, 1045, 296) },
    { room: 'penthouse', finish: 'wood', grime: .1, tint: '#cf9358',
      polygon: [[851, 296], [1045, 296], [1045, 387], [1004, 387], [1004, 434], [901, 434], [901, 383], [851, 383]] },
    { room: 'theater', finish: 'carpet', grime: .1, tint: '#c9a37c', polygon: box(900, 434, 1003, 573) },
    { room: 'tvHall', finish: 'wood', grime: .12, tint: '#8c6148', polygon: box(851, 383, 900, 576) },
    { room: 'southEast', finish: 'stone', grime: .15, tint: '#a3948a', polygon: [[851, 573], [1003, 573], [1003, 622], [897, 622], [897, 653], [851, 653]] },
    { room: 'seStairs', finish: 'tile', grime: .1, tint: '#e6ded0', polygon: box(897, 621, 1003, 661) },
    { room: 'luggage', finish: 'stone', grime: .12, tint: '#e0b59a', polygon: [[697, 573], [773, 573], [773, 622], [697, 622]] },
    { room: 'luggage', finish: 'wood', grime: .15, tint: '#85604e', polygon: box(773, 573, 851, 661) },
  ],
  walls: [
    { room: 'hookah', finish: 'plaster', tint: '#8a2c42' },
    { room: 'billiards', finish: 'panel', tint: '#2f7d84' },
    { room: 'lounge', finish: 'plaster', tint: '#c2604a' },
    { room: 'aqua', finish: 'plaster', tint: '#4a63a8' },
    { room: 'southDeck', finish: 'plaster', tint: '#f0e9da' },
    { room: 'hall', finish: 'plaster', tint: '#eadfca' },
    { room: 'vip', finish: 'plaster', tint: '#684a86' },
    { room: 'bath', finish: 'tile', tint: '#e8f0ee' },
    { room: 'washroom', finish: 'plaster', tint: '#e6d6b4' },
    { room: 'penthouse', finish: 'plaster', tint: '#f2ead8' },
    { room: 'theater', finish: 'plaster', tint: '#eecf9e' },
    { room: 'tvHall', finish: 'plaster', tint: '#e8dcc4' },
    { room: 'southEast', finish: 'plaster', tint: '#f0e9da' },
    { room: 'seStairs', finish: 'plaster', tint: '#f6f1e6' },
    { room: 'luggage', finish: 'plaster', tint: '#e9c9b4' },
  ],
  stains: [
    { at: [665, 410], radius: [16, 7], strength: .12 },
    { at: [875, 560], radius: [8, 12], strength: .1 },
    { at: [795, 640], radius: [14, 9], strength: .12 },
  ],
  props: [
    // Hookah Lounge: the seating the tracks walk around, the low screen beside the hatch.
    item('hookah-set', 'hookah', 'hookahSet', 'Low seating around a hookah table', facing(566, 296, 606, 327, 'E'), .8, 'inferred'),
    item('hookah-screen', 'hookah', 'partition', 'Low screen beside the floor hatch', facing(545, 366, 588, 374, 'S'), 1, 'traced'),
    item('hookah-art-north', 'hookah', 'painting', 'Framed picture (dressing)', facing(534.6, 290, 535.6, 314, 'E'), 1.6, 'low', { ...onWall, variant: 2 }),
    item('hookah-art-south', 'hookah', 'painting', 'Framed picture (dressing)', facing(534.6, 397, 535.6, 421, 'E'), 1.6, 'low', { ...onWall, variant: 2 }),
    item('hookah-sconce-a', 'hookah', 'wallLamp', 'Wall lantern', facing(552, 273.2, 556, 276, 'S'), 2, 'low', { ...onWall, variant: 1 }),
    item('hookah-sconce-b', 'hookah', 'wallLamp', 'Wall lantern', facing(610, 273.2, 614, 276, 'S'), 2, 'low', { ...onWall, variant: 1 }),

    // Billiards Room.
    item('pool-table', 'billiards', 'poolTable', 'Billiard table', facing(565.5, 489, 586.5, 525, 'N'), .9, 'traced', { variant: 2 }),
    item('pool-side', 'billiards', 'coffeeTable', 'Small square table beside the billiards', facing(606, 495, 617, 505, 'W'), .55, 'traced'),
    item('cue-rack', 'billiards', 'cueRack', 'Cue rack (dressing)', facing(534.6, 537, 536.6, 557, 'E'), 1.35, 'low', onWall),
    item('billiards-sconce', 'billiards', 'wallLamp', 'Wall lamp', facing(534.6, 449, 537.6, 453, 'E'), 2, 'low', onWall),

    // The room beside the billiards.
    item('lounge-table', 'lounge', 'table', 'Long low table', facing(660, 489, 672, 521, 'S'), .65, 'traced', { variant: 3 }),
    item('lounge-chair', 'lounge', 'armchair', 'Dark round seat', facing(649.5, 524, 662.5, 536, 'N'), .9, 'inferred'),
    item('lounge-art', 'lounge', 'painting', 'Framed picture (dressing)', facing(636, 537.6, 656, 538.6, 'N'), 1.6, 'low', onWall),
    item('lounge-sconce', 'lounge', 'wallLamp', 'Wall lamp', facing(680, 534.6, 684, 537.6, 'N'), 2, 'low', onWall),

    // Aqua: a teal settee, three tub chairs and a unit the saved players walk around.
    item('aqua-unit', 'aqua', 'counter', 'Dark unit; a gap in the saved tracks, identity unknown', facing(657, 557, 692, 569, 'S'), 1.05, 'low', { variant: 3 }),
    item('aqua-sofa', 'aqua', 'sofa', 'Teal settee', facing(585, 627.5, 617, 640, 'N'), .85, 'traced', { variant: 2, replaces: ['blue-bench'] }),
    item('aqua-chair-a', 'aqua', 'tubChair', 'Pink tub chair', facing(571, 608, 583, 620, 'E'), .8, 'traced'),
    item('aqua-chair-b', 'aqua', 'tubChair', 'Pink tub chair', facing(571, 626, 583, 638, 'E'), .8, 'traced'),
    item('aqua-chair-c', 'aqua', 'tubChair', 'Teal chair', { from: [629.5, 634], to: [621.5, 626], width: 12 }, .8, 'traced', { variant: 1 }),
    item('aqua-coffee', 'aqua', 'coffeeTable', 'Low table inside the seating', facing(592, 613, 608, 623, 'N'), .5, 'low'),
    item('aqua-shelf', 'aqua', 'cabinet', 'Low shelf on the south wall', facing(606, 642.5, 636, 647.5, 'N'), .9, 'inferred'),
    item('aqua-neon', 'aqua', 'neonStrip', 'Violet light on the west wall', facing(534.6, 582, 537, 606, 'E'), 1.5, 'inferred', { ...onWall, variant: 3 }),
    item('aqua-sconce', 'aqua', 'wallLamp', 'Small bright fitting', facing(682, 646, 686, 649, 'N'), 1.9, 'inferred', onWall),

    // South strip: the sheet shows the floor below, so only planters at its ends.
    item('south-plant-west', 'southDeck', 'plant', 'Potted plant (dressing)', facing(538, 668, 545, 675, 'N'), .8, 'low'),
    item('south-plant-east', 'southDeck', 'plant', 'Potted plant (dressing)', facing(686, 668, 693, 675, 'N'), .8, 'low'),

    // Halls and the stair head.
    item('hall-cabinet', 'hall', 'cabinet', 'Dark cabinet on the corridor wall', facing(765, 424, 781, 430, 'N'), .9, 'traced'),
    item('hall-stair-box', 'hall', 'cabinet', 'Dark box beside the stair', facing(688, 369, 695, 384, 'W'), .9, 'low', { variant: 1 }),
    item('hall-art-east', 'hall', 'painting', 'Framed picture (dressing)', facing(798, 430.6, 820, 431.6, 'N'), 1.6, 'low', { ...onWall, variant: 2 }),
    item('hall-sconce-west', 'hall', 'wallLamp', 'Wall lamp', facing(691.6, 322, 694.6, 326, 'W'), 2, 'low', onWall),
    item('hall-sconce-south', 'hall', 'wallLamp', 'Wall lamp', facing(706, 428, 710, 431.6, 'N'), 2, 'low', onWall),

    // VIP: the curved white seat on its raised disc.
    item('vip-sofa', 'vip', 'roundSofa', 'Curved white lounge seat and round table', { from: [799.3, 265.2], to: [759.7, 304.8], width: 56 }, .85, 'traced'),
    item('vip-ottoman', 'vip', 'ottoman', 'Low table seen under the stripes', facing(798, 348, 823, 362, 'N'), .45, 'traced', { variant: 1 }),
    item('vip-screen', 'vip', 'partition', 'Low bar reaching from the west wall', facing(701, 313, 737, 318, 'S'), 1, 'traced'),
    item('vip-cabinet', 'vip', 'cabinet', 'Dark cabinet on the west wall', facing(700.5, 322, 705.5, 345, 'E'), 1.2, 'traced'),
    item('vip-banquette', 'vip', 'bench', 'Banquette on the north wall', facing(803, 234, 838, 241, 'S'), .8, 'inferred', { variant: 2 }),
    item('vip-neon', 'vip', 'neonStrip', 'Pale light strip on the west wall', facing(700.4, 255, 702.8, 308, 'E'), 1.5, 'inferred', { ...onWall, variant: 3 }),
    item('vip-sconce', 'vip', 'wallLamp', 'Wall lamp', facing(844.5, 240, 847.5, 244, 'W'), 2, 'low', onWall),

    // Bathroom and washroom.
    item('bath-bench-west', 'bath', 'bench', 'Timber ledge along the south wall', facing(855, 284, 888, 291.5, 'N'), .45, 'traced'),
    item('bath-bench-east', 'bath', 'bench', 'Timber ledge along the south wall', facing(890, 284, 922, 291.5, 'N'), .45, 'traced'),
    item('bath-towels', 'bath', 'towelRail', 'Towel rail (dressing)', facing(855, 233.2, 886, 236, 'S'), 1.3, 'low', onWall),
    item('toilet', 'washroom', 'toilet', 'Toilet in the corner nook', facing(1021, 235, 1027, 245, 'S'), .8, 'inferred'),
    item('vanity', 'washroom', 'washbasin', 'Basin counter on the east wall', facing(1033.5, 263, 1040.5, 288, 'W'), .9, 'traced'),
    item('nook-side', 'washroom', 'partition', 'Pale wall of the toilet nook', facing(1009, 236, 1013, 254, 'E'), 1.4, 'traced', { variant: 1 }),
    item('nook-front', 'washroom', 'partition', 'Pale wall of the toilet nook', facing(1009, 254, 1031, 258, 'S'), 1.4, 'traced', { variant: 1 }),

    // Penthouse.
    item('pent-daybed', 'penthouse', 'daybed', 'Wide daybed with a patterned throw', facing(867, 347, 896.5, 379, 'N'), 1, 'traced'),
    item('pent-ottoman', 'penthouse', 'ottoman', 'Pale low table', facing(903, 357, 929, 376, 'N'), .45, 'traced'),
    item('pent-sofa', 'penthouse', 'sofa', 'Long grey settee', facing(968, 344, 981, 383, 'E'), .85, 'traced', { variant: 0 }),
    item('pent-sideboard-north', 'penthouse', 'cabinet', 'Sideboard along the east wall', facing(1033, 312, 1041, 341, 'W'), .95, 'traced', { heightFrom: 'tracks' }),
    item('pent-sideboard-south', 'penthouse', 'cabinet', 'Sideboard along the east wall', facing(1033, 343, 1041, 372, 'W'), .95, 'traced', { heightFrom: 'tracks' }),
    item('pent-bench', 'penthouse', 'bench', 'Bench along the east return', facing(993.5, 386, 1001, 420, 'W'), .75, 'traced', { variant: 2 }),
    item('pent-dresser', 'penthouse', 'cabinet', 'Dark cabinet on the north wall', facing(868, 299, 892, 307, 'S'), .9, 'inferred'),
    item('pent-sconce-a', 'penthouse', 'wallLamp', 'Wall lamp', facing(969, 298.2, 973, 301, 'S'), 2, 'low', onWall),
    item('pent-sconce-b', 'penthouse', 'wallLamp', 'Wall lamp', facing(1000.4, 402, 1003.4, 406, 'W'), 2, 'low', onWall),

    // Theater: the middle shows nothing on the sheet and stays bare.
    item('theater-screen', 'theater', 'tv', 'Wall screen (dressing)', facing(996.5, 488, 1000.8, 512, 'W'), 1.6, 'low', { ...onWall, variant: 1 }),
    item('theater-shelf-west', 'theater', 'cabinet', 'Pale low shelf on the south wall', facing(918, 564.5, 942, 569.5, 'N'), .8, 'traced'),
    item('theater-shelf-east', 'theater', 'cabinet', 'Pale low shelf on the south wall', facing(943, 564.5, 967, 569.5, 'N'), .8, 'traced'),
    item('theater-unit', 'theater', 'cabinet', 'Pale unit on the east wall', facing(993.5, 528, 999.5, 554, 'W'), 1, 'inferred'),
    item('theater-sconce-a', 'theater', 'wallLamp', 'Wall lamp', facing(997.6, 439, 1000.6, 443, 'W'), 2, 'low', onWall),
    item('theater-sconce-b', 'theater', 'wallLamp', 'Wall lamp', facing(997.6, 519, 1000.6, 523, 'W'), 2, 'low', onWall),

    item('theater-curtain-north', 'theater', 'curtain', 'Drape (dressing)', facing(996.6, 447, 1000.6, 480, 'W'), 2.1, 'low', { ...onWall, color: '#8a2f3a' }),
    item('theater-curtain-south', 'theater', 'curtain', 'Drape (dressing)', facing(996.6, 556, 1000.6, 568, 'W'), 2.1, 'low', { ...onWall, color: '#8a2f3a' }),
    item('theater-picture-west', 'theater', 'painting', 'Framed picture (dressing)', facing(903, 567.8, 921, 569.4, 'N'), 1.6, 'low', onWall),
    item('theater-picture-east', 'theater', 'painting', 'Framed picture (dressing)', facing(980, 567.8, 998, 569.4, 'N'), 1.6, 'low', onWall),
    item('theater-skirting', 'theater', 'skirting', 'Skirting board (dressing)', facing(998.8, 440, 1000.8, 568, 'W'), .14, 'low', onWall),

    // Penthouse wall dressing.
    item('pent-curtain', 'penthouse', 'curtain', 'Drape (dressing)', facing(896, 297.8, 933, 301.8, 'S'), 2.1, 'low', { ...onWall, color: '#d2604a' }),
    item('pent-picture-north', 'penthouse', 'painting', 'Framed picture (dressing)', facing(1012, 297.8, 1034, 299.4, 'S'), 1.6, 'low', onWall),
    item('pent-picture-south', 'penthouse', 'painting', 'Framed picture (dressing)', facing(862, 380.2, 890, 381.8, 'N'), 1.65, 'low', { ...onWall, variant: 2 }),
    item('pent-picture-west', 'penthouse', 'painting', 'Framed picture (dressing)', facing(903.2, 398, 904.8, 418, 'E'), 1.5, 'low', { ...onWall, variant: 1 }),
    item('pent-skirting', 'penthouse', 'skirting', 'Skirting board (dressing)', facing(855, 297.8, 934, 299.8, 'S'), .14, 'low', { ...onWall, color: '#a98c66' }),

    // Aqua wall dressing.
    item('aqua-curtain-north', 'aqua', 'curtain', 'Drape (dressing)', facing(690.8, 546, 694.8, 573, 'W'), 2.1, 'low', { ...onWall, color: '#6650b0' }),
    item('aqua-curtain-south', 'aqua', 'curtain', 'Drape (dressing)', facing(690.8, 611, 694.8, 645, 'W'), 2.1, 'low', { ...onWall, color: '#6650b0' }),
    item('aqua-picture-north', 'aqua', 'painting', 'Framed picture (dressing)', facing(630, 543.6, 652, 545.2, 'S'), 1.6, 'low', { ...onWall, variant: 2 }),
    item('aqua-picture-west', 'aqua', 'painting', 'Framed picture (dressing)', facing(540, 647.4, 562, 649, 'N'), 1.6, 'low', onWall),
    item('aqua-picture-south', 'aqua', 'painting', 'Framed picture (dressing)', facing(589, 647.4, 613, 649, 'N'), 1.65, 'low', { ...onWall, variant: 2 }),
    item('aqua-skirting', 'aqua', 'skirting', 'Skirting board (dressing)', facing(534.6, 608, 536.6, 648, 'E'), .14, 'low', onWall),

    // TV Hallway: two screens on the west wall.
    item('hall-tv-north', 'tvHall', 'tv', 'Wall screen', facing(852.8, 435, 857, 457, 'E'), 1.6, 'traced', { ...onWall, variant: 1 }),
    item('hall-tv-south', 'tvHall', 'tv', 'Wall screen', facing(852.8, 495, 857, 515, 'E'), 1.6, 'traced', { ...onWall, variant: 1 }),
    item('tv-sconce', 'tvHall', 'wallLamp', 'Wall lamp', facing(852.8, 552, 855.8, 556, 'E'), 2, 'low', onWall),

    // South east.
    item('se-sofa', 'southEast', 'sofa', 'Teal settee', facing(928, 603.5, 960, 616.5, 'N'), .85, 'traced', { variant: 2 }),
    item('se-sconce', 'southEast', 'wallLamp', 'Wall lamp', facing(997.5, 586, 1000.8, 590, 'W'), 2, 'low', onWall),

    // Luggage.
    item('trunk-west', 'luggage', 'trunk', 'Square case, drawn as a travel trunk', facing(762.5, 601, 776, 616, 'N'), .8, 'inferred'),
    item('trunk-middle', 'luggage', 'trunk', 'Square case, drawn as a travel trunk', facing(776.5, 601, 790, 616, 'N'), .8, 'inferred', { variant: 1 }),
    item('trunk-east', 'luggage', 'trunk', 'Square case, drawn as a travel trunk', facing(832, 605, 846, 619, 'N'), .8, 'inferred', { variant: 2 }),
    item('luggage-sconce', 'luggage', 'wallLamp', 'Wall lamp', facing(806, 658.6, 810, 661.6, 'N'), 2, 'low', onWall),
  ],
  textiles: [
    // The glossy surface filling the bathroom's west side, read as a shallow sunken bath. Flat: it is not an obstacle.
    textile('bath-rim', 'bath', 'plain', 'Pale rim of the sunken bath', box(855, 235, 922, 283), 'inferred', '#f6f3ea'),
    textile('bath-water', 'bath', 'plain', 'Water in the sunken bath', box(860, 240, 917, 279), 'inferred', '#9fd3d8', 1),
    textile('hookah-rug', 'hookah', 'persian', 'Rug under the hookah seating', box(558, 289, 615, 334), 'low', '#8c1f3c'),
    textile('hookah-rug-south', 'hookah', 'persian', 'Dark red carpet', box(553, 406, 625, 428), 'inferred', '#7a2430'),
    textile('hall-runner', 'hall', 'plain', 'Darker boards along the corridor', box(642, 391, 838, 417), 'traced', '#6e4634'),
    textile('vip-disc', 'vip', 'plain', 'Raised round floor under the seat',
      Array.from({ length: 24 }, (_, i): [number, number] => [776 + 29 * Math.cos(i * Math.PI / 12), 303 + 29 * Math.sin(i * Math.PI / 12)]), 'traced', '#cdb6de'),
    textile('tv-runner', 'tvHall', 'plain', 'Board runner', box(861, 390, 889, 572), 'traced', '#6c4130'),
    textile('south-mat', 'southDeck', 'plain', 'Dark mat', box(601, 666, 630, 673), 'traced', '#4a2c28'),
  ],
  lights: [
    pool(585, 312, '#ff5a86', 1.1, 3.2),
    pool(590, 405, '#ff9a58', .6, 2.8),
    pool(578, 505, '#fff0c8', 1.1, 4.5),
    pool(660, 490, '#ffb080', .9, 4),
    pool(590, 610, '#ffd0a0', .9, 4.5),
    pool(545, 590, '#9a6cff', .8, 3.5),
    pool(665, 300, '#fff4e0', .8, 4),
    pool(700, 408, '#fff0d8', .8, 4),
    pool(800, 408, '#fff0d8', .8, 4),
    pool(778, 285, '#b886ff', 1.1, 3.8),
    pool(742, 355, '#ffb878', .45, 2.8),
    pool(885, 262, '#f4ffff', 1, 4.5),
    pool(1000, 262, '#ffe0b0', .8, 3.5),
    pool(885, 345, '#ffc880', 1, 4.5),
    pool(975, 345, '#ffc880', .9, 4.5),
    pool(950, 480, '#fff0d0', 1, 5),
    pool(950, 540, '#ffe0b0', .7, 4),
    pool(875, 470, '#fff0d8', .7, 4),
    pool(940, 600, '#dff4ff', .8, 4),
    pool(740, 598, '#ffd8c0', .9, 4),
    pool(815, 630, '#ffd0a0', .7, 4),
    pool(615, 666, '#fff4e0', .8, 4),
  ],
  stairwells: STAIRS_2F,
  // Open to the courtyard below. The west deck's dropped balcony is well clear of it.
  voids: [box(699, 437, 848, 571)],
  phantomWalls: [],
  // The mined climb along the penthouse's east wall: the sheet shows no stair there.
  phantomStairs: [box(1029, 265, 1053, 383)],
  // Printed on the deck from the room below, so there is nothing to stand in for it.
  suppress: ['west-booth'],
};
