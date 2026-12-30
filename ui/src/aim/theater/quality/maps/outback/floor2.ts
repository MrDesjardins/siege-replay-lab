/**
 * Outback 2F, traced on the 1600x900 sheet 2: motel hallway, dorms, laundry, showers, piano
 * room, games room, terrace, mechanical bull hall, shark stair, party room, office, supplies
 * and the lounge above the garage. Room names follow lib/roomLabelData.ts. The red diagonal
 * bands are the sheet's line of sight marking, not carpet. The garage and most of the shark
 * room are open to 1F, and what the sheet draws in them belongs to 1F.
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, oval, pool, textile } from './shared.ts';
import { STAIRS_2F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  motelHall: [[557, 216], [744, 216], [744, 249], [648, 249], [648, 273], [557, 273]],
  dorms: box(557, 279, 648, 389),
  laundry: box(654, 256, 744, 336),
  showers: box(654, 342, 781, 387),
  closet: box(751, 310, 782, 335),
  piano: box(751, 214, 853, 302),
  games: [[788, 310], [852, 310], [852, 355], [871, 355], [871, 417], [788, 417]],
  terrace: box(861, 255, 926, 348),
  sharkRoom: box(934, 235, 1039, 347),
  restaurantLobby: box(934, 354, 1021, 387),
  nook: box(1028, 393, 1060, 437),
  bullHall: box(877, 357, 927, 475),
  partyRoom: box(933, 393, 1023, 476),
  office: box(861, 482, 1023, 546),
  supplies: [[1029, 444], [1061, 444], [1061, 480], [1063, 480], [1063, 547], [1029, 547]],
  lounge: [[861, 553], [1062, 553], [1062, 589], [1034, 589], [1034, 645], [861, 645]],
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 2, image: '/blueprints/outback-2.jpg', size: [1600, 900],
    sha256: 'ea7ce05c9f9b5acff086574a1007d2a11c9733cf043927d576e9e20f4d29da72' },
  rooms,
  regions: [
    { room: 'motelHall', finish: 'concrete', grime: .35, tint: '#a39c92',
      polygon: [[555, 214], [746, 214], [746, 251], [650, 251], [650, 275], [555, 275]] },
    { room: 'dorms', finish: 'wood', grime: .4, tint: '#9a7652', polygon: box(555, 277, 650, 391) },
    { room: 'laundry', finish: 'tile', grime: .35, tint: '#9a9c9a', polygon: box(652, 254, 746, 338) },
    { room: 'showers', finish: 'concrete', grime: .4, tint: '#a8a49c', polygon: box(652, 340, 783, 389) },
    { room: 'closet', finish: 'concrete', grime: .3, tint: '#8f8a82', polygon: box(749, 308, 784, 337) },
    { room: 'piano', finish: 'wood', grime: .25, tint: '#8c6444', polygon: box(749, 212, 855, 304) },
    { room: 'games', finish: 'wood', grime: .3, tint: '#9c7a56',
      polygon: [[786, 308], [854, 308], [854, 353], [873, 353], [873, 419], [786, 419]] },
    { room: 'terrace', finish: 'concrete', grime: .4, tint: '#6e4a4a', polygon: box(859, 253, 928, 350) },
    { room: 'sharkRoom', finish: 'stone', grime: .35, tint: '#8d8378', polygon: box(932, 233, 1041, 350) },
    { room: 'restaurantLobby', finish: 'wood', grime: .35, tint: '#8a6a4c', polygon: box(932, 352, 1023, 389) },
    { room: 'nook', finish: 'wood', grime: .5, tint: '#4c2e26', polygon: box(1026, 391, 1062, 439) },
    { room: 'bullHall', finish: 'wood', grime: .35, tint: '#8a6a48', polygon: box(875, 355, 929, 477) },
    { room: 'partyRoom', finish: 'wood', grime: .3, tint: '#6b4a3a', polygon: box(931, 391, 1025, 478) },
    { room: 'office', finish: 'wood', grime: .3, tint: '#8c6b4a', polygon: box(859, 480, 1025, 548) },
    { room: 'supplies', finish: 'concrete', grime: .45, tint: '#7d726a',
      polygon: [[1027, 442], [1063, 442], [1063, 478], [1065, 478], [1065, 549], [1027, 549]] },
    { room: 'lounge', finish: 'tile', grime: .45, tint: '#3f5558',
      polygon: [[859, 551], [1064, 551], [1064, 591], [1036, 591], [1036, 647], [859, 647]] },
  ],
  walls: [
    { room: 'motelHall', finish: 'plaster', tint: '#b9ab98' },
    { room: 'dorms', finish: 'plank', tint: '#8a6a4a' },
    { room: 'laundry', finish: 'tile', tint: '#c4c8c4' },
    { room: 'showers', finish: 'tile', tint: '#bdb6aa' },
    { room: 'closet', finish: 'plaster', tint: '#a59a8a' },
    { room: 'piano', finish: 'panel', tint: '#6f4a34' },
    { room: 'games', finish: 'panel', tint: '#6a4230' },
    { room: 'terrace', finish: 'plank', tint: '#6c3a38' },
    { room: 'sharkRoom', finish: 'plaster', tint: '#8c6660' },
    { room: 'restaurantLobby', finish: 'plaster', tint: '#8a7a58' },
    { room: 'nook', finish: 'plank', tint: '#4a2c26' },
    { room: 'bullHall', finish: 'plank', tint: '#6e4a30' },
    { room: 'partyRoom', finish: 'plaster', tint: '#6a5668' },
    { room: 'office', finish: 'panel', tint: '#6e5a46' },
    { room: 'supplies', finish: 'block', tint: '#8c847a' },
    { room: 'lounge', finish: 'plaster', tint: '#5a6668' },
  ],
  stains: [
    { at: [700, 232], radius: [28, 9], strength: .35 },
    { at: [684, 353], radius: [7, 6], strength: .5 },
    { at: [722, 372], radius: [30, 8], strength: .35 },
    { at: [905, 600], radius: [26, 17], strength: .3 },
    { at: [1040, 520], radius: [9, 14], strength: .5 },
  ],
  props: [
    // Motel hallway and the head of the yellow stair
    item('hall-rail-north', 'motelHall', 'railing', 'Rail over the stair opening', facing(574, 245, 592, 248, 'N'), 1, 'traced'),
    item('hall-rail-east', 'motelHall', 'railing', 'Rail beside the stair opening', facing(573, 248, 576, 271, 'E'), 1, 'traced'),
    item('hall-cabinet', 'motelHall', 'cabinet', 'Dark sideboard with a white box', facing(606, 264, 640, 272.5, 'N'), .9, 'traced',
      { variant: 0 }),
    item('hall-plant-west', 'motelHall', 'plant', 'Small potted plant', facing(558.5, 219, 566, 226, 'S'), .7, 'inferred'),
    item('hall-plant-east', 'motelHall', 'plant', 'Small potted plant', facing(636, 217, 644, 224, 'S'), .7, 'inferred'),
    item('hall-art', 'motelHall', 'painting', 'Framed picture (dressing)', facing(696, 215, 714, 216, 'S'), 1.7, 'low',
      { ...onWall, variant: 0 }),

    // Dorms
    item('dorm-bunks', 'dorms', 'dormBunk', 'Pair of steel bunk frames', facing(574.5, 316.5, 605, 340.5, 'S'), 1.75, 'traced',
      { replaces: ['wood-case'] }),
    item('dorm-cot', 'dorms', 'bed', 'Faint cot frame on the east side', facing(629, 325.5, 646, 348, 'N'), .6, 'low', { variant: 3 }),
    item('dorm-locker-west', 'dorms', 'locker', 'Grey lockers in the north west corner', facing(559, 280, 574, 288, 'S'), 1.8, 'inferred',
      { variant: 1 }),
    item('dorm-locker-east', 'dorms', 'locker', 'Grey lockers along the north wall', facing(622, 280, 646, 288, 'S'), 1.8, 'inferred',
      { variant: 1 }),

    // Laundry
    item('wash-island', 'laundry', 'washIsland', 'Long twin trough island', facing(677.5, 279, 712.5, 299.5, 'S'), 1.2, 'inferred',
      { replaces: ['piano-top'] }),
    item('wash-basket', 'laundry', 'boxStack', 'Basket by the south wall', facing(682, 324, 694, 334, 'N'), .55, 'low', { color: '#a58a62' }),
    item('wash-pipes', 'laundry', 'pipeRun', 'Pipes along the west wall (dressing)', facing(654.5, 264, 656.5, 296, 'E'), 1.9, 'low',
      { ...onWall, variant: 0 }),
    item('wash-shelf', 'laundry', 'cabinet', 'Wall cupboard (dressing)', facing(720, 256.5, 741, 260, 'S'), 1.8, 'low',
      { ...onWall, variant: 3 }),
    item('wash-shelf-west', 'laundry', 'cabinet', 'Wall cupboard (dressing)', facing(656.5, 256.5, 677, 260, 'S'), 1.8, 'low',
      { ...onWall, variant: 3 }),
    item('wash-pipes-east', 'laundry', 'pipeRun', 'Pipes along the east wall (dressing)', facing(741.5, 306, 743.5, 330, 'W'), 1.6, 'low',
      { ...onWall, variant: 0 }),

    // Showers
    item('shower-stalls', 'showers', 'showerStalls', 'Row of shower stalls', facing(677, 371, 748, 386.5, 'N'), 2.1, 'inferred'),

    // Closet

    // Piano room
    item('upright-piano', 'piano', 'piano', 'Upright piano, keys to the south', facing(764, 238, 786.5, 258, 'S'), 1.25, 'traced',
      { variant: 1, replaces: ['dark-top'] }),
    item('piano-sofa', 'piano', 'sofa', 'Dark blue couch', facing(793, 270.5, 807, 295, 'E'), .85, 'traced',
      { color: '#2e3f63', replaces: ['games-side'] }),
    item('piano-unit', 'piano', 'cabinet', 'Pale unit on the north wall', facing(795.5, 221, 808.5, 231, 'S'), 1.2, 'inferred',
      { color: '#c4c2bc' }),

    // Games room
    item('games-table', 'games', 'cardTable', 'Card table on the north rug', facing(800, 325.5, 820, 340.5, 'S'), .95, 'inferred',
      { replaces: ['green-case'] }),
    item('games-darts', 'games', 'dartboard', 'Dartboard (dressing)', facing(787.5, 348, 789, 360, 'E'), 1.7, 'low', onWall),
    item('games-chair', 'games', 'armchair', 'Pale armchair on the south rug', facing(798, 367, 810, 385, 'E'), .9, 'inferred',
      { variant: 2, color: '#cfc5a8', replaces: ['inset-chair'] }),
    item('games-pinball', 'games', 'arcade', 'Small game machine', facing(822, 394, 837, 412, 'N'), 1.6, 'low', { variant: 2 }),
    item('games-shelf', 'games', 'bookshelf', 'Long dark shelving on the east wall', facing(845, 312, 851.5, 353, 'W'), 1.9, 'inferred',
      { variant: 2 }),
    item('games-case', 'games', 'displayCase', 'Long pale framed display', facing(860, 357.5, 870, 395, 'W'), 1.2, 'inferred'),

    // Terrace
    item('terrace-table', 'terrace', 'table', 'Low slatted table', facing(872, 288, 890, 308, 'S'), .65, 'inferred'),
    item('terrace-cooler', 'terrace', 'crate', 'Blue lidded box', facing(874.5, 311, 889, 324, 'S'), .5, 'traced',
      { color: '#3c67a8', variant: 2 }),
    item('terrace-unit', 'terrace', 'cabinet', 'Small unit on the east wall', facing(914, 267.5, 923, 281, 'W'), 1, 'inferred'),
    item('terrace-pots', 'terrace', 'plant', 'Pots in the south east corner', facing(911, 317, 924, 331, 'W'), 1, 'low', { variant: 0 }),
    item('terrace-drum', 'terrace', 'barrel', 'Blue drum', facing(913, 334, 923, 345, 'W'), .8, 'low', { variant: 0 }),

    // Shark room: the walkway and landing; the rest is open to 1F.
    item('hung-shark', 'sharkRoom', 'shark', 'Great white shark hung over the stair', { from: [994.5, 271], to: [977, 338], width: 32 },
      2.6, 'traced', { unscaled: true }),
    item('shark-rail-west', 'sharkRoom', 'railing', 'Red rail along the walkway', facing(964.5, 292, 967.5, 343, 'E'), 1, 'traced',
      { variant: 0, color: '#9a3a32' }),
    item('shark-rail-north', 'sharkRoom', 'railing', 'Timber rail above the stair', facing(953, 260.5, 1012, 263.5, 'N'), 1, 'traced'),
    item('shark-jaws', 'sharkRoom', 'displayCase', 'Display with white and brown specimens', facing(945, 278, 964, 290, 'S'), 1.1,
      'inferred'),
    item('shark-bench', 'sharkRoom', 'bench', 'Dark red bench at the end of the walkway', facing(957, 342, 964.5, 347, 'N'), .5, 'low',
      { color: '#6e2622' }),
    item('shark-art-north', 'sharkRoom', 'painting', 'Framed picture on the red wall', facing(1039.5, 240, 1040.5, 251, 'W'), 1.8,
      'inferred', { ...onWall, variant: 1 }),
    item('shark-art-south', 'sharkRoom', 'painting', 'Framed picture on the red wall', facing(1039.5, 265, 1040.5, 276, 'W'), 1.8,
      'inferred', onWall),

    // Restaurant lobby
    item('lobby-bench', 'restaurantLobby', 'bench', 'Dark red bench on the north side', facing(957, 354.5, 984, 363, 'S'), .85, 'inferred',
      { variant: 2, color: '#6e2622' }),
    item('lobby-cabinet', 'restaurantLobby', 'cabinet', 'Green cabinet on the east wall', facing(1011, 358, 1021, 384, 'W'), 1.3,
      'inferred', { color: '#5c6a42' }),

    // Mechanical bull hall
    item('bull', 'bullHall', 'mechanicalBull', 'Mechanical bull in its padded ring', facing(878, 394, 903.5, 446.5, 'S'), 1.55, 'traced'),
    item('bull-lamp', 'bullHall', 'floorLamp', 'Red lamp by the north wall', facing(881, 361, 891, 371, 'S'), 1.6, 'low',
      { color: '#c25048' }),
    item('bull-trophy-a', 'bullHall', 'painting', 'Trophy board on the east wall', facing(926, 402, 927, 420, 'W'), 1.8, 'low', onWall),
    item('bull-trophy-b', 'bullHall', 'painting', 'Trophy board on the east wall', facing(926, 426, 927, 444, 'W'), 1.8, 'low',
      { ...onWall, variant: 1 }),

    // Party room
    item('dj-deck', 'partyRoom', 'djDeck', 'DJ bench with decks and a speaker', facing(946, 394.5, 977, 409, 'S'), 1.4, 'inferred'),
    item('dance-floor', 'partyRoom', 'danceFloor', 'Lit dance floor', facing(955.5, 418, 983.5, 443, 'S'), .11, 'traced'),
    item('party-couch', 'partyRoom', 'sofa', 'Blue grey couch', facing(947, 436, 962, 459, 'E'), .85, 'inferred', { color: '#56637c' }),
    item('party-couch-red', 'partyRoom', 'sofa', 'Dark red couch on the east side', facing(998, 438, 1013.5, 460, 'W'), .85, 'inferred',
      { variant: 3, color: '#6c2733' }),

    // Office
    item('office-table', 'office', 'table', 'Long pale table', facing(940.5, 505, 976, 517.5, 'E'), .76, 'traced',
      { variant: 0, color: '#d4d0c6', replaces: ['office-table'] }),
    item('office-desk-west', 'office', 'table', 'Grey desk', facing(898, 499.5, 925, 516.5, 'E'), 1.1, 'inferred', { variant: 1, color: '#6b6f74' }),
    item('office-cabinet-north', 'office', 'filingCabinet', 'Dark filing cabinets', facing(897, 483, 910, 497, 'E'), 1.3, 'inferred', { variant: 0, color: '#2e3034' }),
    item('office-cabinet-south', 'office', 'filingCabinet', 'Dark filing cabinets', facing(897, 527, 910, 545, 'E'), 1.3, 'inferred',
      { variant: 0, color: '#2e3034', replaces: ['dark-box'] }),
    item('office-shelf', 'office', 'bookshelf', 'Shelves and pinboard on the east wall', facing(1006.5, 484, 1014.5, 525, 'W'), 1.9,
      'traced', { variant: 3 }),
    item('office-desk-east', 'office', 'desk', 'Desk in the south east corner', facing(991, 533, 1013, 545.5, 'N'), 1.2, 'traced'),
    item('office-return', 'office', 'cabinet', 'Return of the corner desk', facing(1011, 527.5, 1021, 544, 'W'), .76, 'inferred'),

    // Supplies
    item('supply-shelf', 'supplies', 'openShelving', 'Shelving with a grey box', facing(1046, 449, 1060, 476, 'W'), 1.8, 'inferred'),
    item('supply-unit', 'supplies', 'cabinet', 'Grey unit with two round knobs', facing(1044, 515, 1061, 541, 'W'), 1.1, 'traced'),

    // Lounge above the garage
    item('lounge-settee', 'lounge', 'sofa', 'Long blue settee', facing(923, 572, 961, 585, 'S'), .85, 'traced', { color: '#3d5f8a' }),
    item('lounge-settee-return', 'lounge', 'sofa', 'Short return of the settee', facing(961.5, 573, 969.5, 592, 'W'), .8, 'traced',
      { color: '#3d5f8a' }),
    item('lounge-bench', 'lounge', 'bench', 'Long dark blue bench', facing(922.5, 610.5, 969, 620, 'N'), .8, 'traced',
      { variant: 2, color: '#2c3f5e' }),
    item('lounge-tv-north', 'lounge', 'tv', 'Lit screen', facing(1005, 588.5, 1013, 600, 'W'), 1.2, 'traced', { variant: 0 }),
    item('lounge-tv-south', 'lounge', 'tv', 'Lit screen', facing(1005, 601, 1013, 613, 'W'), 1.2, 'traced', { variant: 0 }),
    item('lounge-chair', 'lounge', 'chair', 'Dark chair by the screens', facing(1013, 603, 1022, 612, 'W'), .9, 'low'),
    item('lounge-rail', 'lounge', 'railing', 'Rail beside the stair', facing(886.5, 592, 889.5, 636, 'E'), 1, 'traced', { variant: 1 }),
  ],
  textiles: [
    textile('dorm-rug', 'dorms', 'striped', 'Worn mat between the bunks', box(606, 318, 626, 344), 'low', '#8a6a55'),
    textile('piano-rug', 'piano', 'persian', 'Blue rug', oval(752, 262, 789, 300), 'traced', '#35476e'),
    textile('games-rug-north', 'games', 'plain', 'Round green rug', oval(796, 319, 823, 346), 'traced', '#4c6a42'),
    textile('games-rug-south', 'games', 'plain', 'Round green rug', oval(792, 363, 818, 390), 'traced', '#4c6a42'),
    textile('terrace-mat', 'terrace', 'plain', 'Red matting by the east wall', box(913, 284, 924, 314), 'low', '#7e3530'),
    textile('shark-mat', 'sharkRoom', 'cardboard', 'Tan slatted mat on the walkway', box(949, 306, 964, 320), 'traced', '#b89560'),
    textile('nook-slats', 'nook', 'striped', 'Dark red slats', box(1029, 395, 1058, 436), 'low', '#5a2a24'),
    textile('office-stripe', 'office', 'striped', 'Red and yellow striped object', [[919, 521], [934, 515], [936, 519], [921, 526]],
      'low', '#b8542c'),
    textile('lounge-paper', 'lounge', 'plain', 'Loose papers', box(1018, 616, 1023, 626), 'low', '#c9ccc4'),
  ],
  lights: [
    pool(590, 232, '#ffe6c4', .8, 4), pool(690, 232, '#eef2f4', .9, 4.5),
    pool(584, 305, '#ffdcb0', 1, 4.5), pool(628, 355, '#ffdcb0', .9, 4.5), pool(590, 372, '#ffe0b8', .6, 3.5),
    pool(695, 290, '#eef6ff', 1.1, 5), pool(720, 320, '#e8f0f4', .6, 4), pool(684, 360, '#f0f4f4', .8, 4), pool(735, 366, '#f0f4f4', .8, 4),
    pool(767, 322, '#ffe0b4', .6, 2.5),
    pool(775, 240, '#ffd6a0', 1, 4), pool(825, 270, '#ffdcae', .9, 4.5), pool(770, 285, '#c8d8ff', .7, 3.5),
    pool(810, 333, '#f4f0c8', .9, 3.5), pool(805, 378, '#ffe0a8', 1, 3.5), pool(845, 390, '#ffd8b0', .8, 4),
    pool(885, 280, '#e0d0e8', .8, 4), pool(900, 325, '#ffc0a8', .8, 4),
    pool(950, 250, '#f0e8e0', .7, 4.5), pool(950, 310, '#ffe4c8', .9, 4.5), pool(990, 300, '#dce8f4', 1.1, 5.5), pool(1025, 265, '#ffb098', .7, 3.5),
    pool(970, 370, '#ffd8a8', .9, 4.5), pool(1043, 415, '#ffb890', .5, 3),
    pool(890, 372, '#ff8870', .8, 3.5), pool(892, 420, '#d8e0ff', 1.1, 4), pool(895, 462, '#ffd4a0', .8, 4),
    pool(961, 403, '#c8a0ff', .9, 3.5), pool(970, 430, '#ff90b8', 1, 4), pool(1000, 455, '#ffb0c0', .7, 3.5),
    pool(905, 512, '#ffe0b0', .9, 4.5), pool(958, 511, '#fff0d8', 1.1, 4.5), pool(1003, 505, '#ffc890', .9, 4),
    pool(1045, 465, '#e8ecf0', .7, 3.5), pool(1045, 525, '#ffd8a8', .8, 3.5),
    pool(880, 590, '#a8c8e0', .8, 4), pool(945, 595, '#a8d4dc', 1.1, 5.5), pool(1005, 600, '#c0f0ff', 1, 4), pool(960, 630, '#b0c8d8', .7, 4),
  ],
  stairwells: STAIRS_2F,
  // The garage, the shark stairwell and the two stair openings are seen through to 1F.
  voids: [box(894, 647, 1034, 721), box(968, 264, 1030, 346), box(557, 249, 572, 272), box(861, 594, 885, 634)],
  floorScale: 1.04,
  phantomWalls: [],
};
