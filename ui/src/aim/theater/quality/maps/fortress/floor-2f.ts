/**
 * Fortress upper floor, traced on the 1600x900 sheet 2: the Commander's Office and bathroom and
 * the dormitory and games room (bomb sites), the bedroom, museum, briefing room, the gallery
 * over the courtyard, the tower stairs and the dome terrace. Room names come from the project's
 * room labels (research/map3d/rooms/room_labels.json).
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, hung, item, pool, textile } from './shared.ts';
import { STAIRS_2F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  towerHall: [[853, 388], [878, 388], [878, 402], [919, 402], [919, 413], [853, 413]],
  towerNorth: box(921, 388, 945, 413),
  museum: box(854, 417, 875, 457),
  office: [[879, 417], [908, 417], [908, 425], [919, 436], [919, 458], [910, 468], [891, 468], [880, 458], [879, 458]],
  officeNiche: [[911, 417], [920, 417], [920, 433], [911, 424]],
  bedroom: box(923, 418, 948, 457),
  alcove: box(854, 461, 877, 479),
  study: [[881, 471], [904, 471], [904, 489], [874, 489], [874, 481]],
  bathroom: [[917, 461], [947, 461], [947, 489], [908, 489], [908, 471]],
  westCorridor: [[874, 492], [953, 492], [953, 476], [962, 476], [962, 501], [874, 501]],
  gallery: [[951, 416], [962, 416], [962, 429], [1012, 429], [1012, 473], [951, 473]],
  towerNE: [[1001, 409], [1027, 409], [1027, 424], [1009, 424], [1009, 429], [1001, 429]],
  briefing: [[964, 476.5], [1000, 476.5], [1000, 491], [1012, 491], [1012, 502], [964, 502]],
  westPassage: [[912, 503], [921, 503], [921, 532], [912, 532]],
  centralStair: box(922, 504, 942, 530),
  dormitory: [[946, 505], [984, 505], [984, 529], [966, 529], [966, 561], [946, 561]],
  lounge: box(988, 505, 1011, 529),
  games: [[970, 532], [1012, 532], [1012, 549], [1002, 561], [970, 561]],
  washroom: box(912, 534, 927, 561),
  closet: box(930, 534, 944, 561),
  southCorridor: [[913, 565], [1003, 565], [1016, 551], [1016, 534], [1030, 534], [1033, 546], [1052, 546], [1052, 574],
    [966, 574], [966, 578], [933, 578], [933, 590], [913, 590]],
  southAlcove: box(935, 580, 964, 591),
  terrace: [[850, 507], [906, 507], [906, 591], [888, 591], [888, 566], [850, 566]],
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 2, image: '/blueprints/fortress-2.jpg', size: [1600, 900],
    sha256: '10f1131fd3e90fe0f492ba334cb1c654d6713681f7a2b5502e8c6daaadce4425' },
  floorScale: 1.02,
  rooms,
  regions: [
    { room: 'towerHall', finish: 'stone', grime: .25, tint: '#c6b394', polygon: box(851, 386, 921, 415) },
    { room: 'towerNorth', finish: 'stone', grime: .35, tint: '#8d8474', polygon: box(919, 386, 947, 415) },
    { room: 'museum', finish: 'wood', grime: .2, tint: '#6a3c28', polygon: box(852, 415, 877, 459) },
    { room: 'office', finish: 'parquet', grime: .2, tint: '#7c4b2e', polygon: box(877, 415, 921, 470) },
    { room: 'officeNiche', finish: 'stone', grime: .3, tint: '#8f8567', polygon: box(909, 415, 922, 434) },
    { room: 'bedroom', finish: 'wood', grime: .2, tint: '#8a5c3a', polygon: box(921, 416, 950, 459) },
    { room: 'alcove', finish: 'wood', grime: .3, tint: '#5f4030', polygon: box(852, 459, 879, 481) },
    { room: 'study', finish: 'wood', grime: .25, tint: '#94583a', polygon: box(872, 469, 906, 491) },
    { room: 'bathroom', finish: 'tile', grime: .3, tint: '#9fa79c', polygon: box(906, 459, 949, 491) },
    { room: 'westCorridor', finish: 'stone', grime: .3, tint: '#8a6a52', polygon: box(872, 474, 964, 503) },
    { room: 'gallery', finish: 'checker', grime: .2, tint: '#d6c6aa', polygon: box(949, 414, 1014, 475) },
    { room: 'towerNE', finish: 'stone', grime: .35, tint: '#726b60', polygon: box(999, 407, 1029, 431) },
    { room: 'briefing', finish: 'stone', grime: .3, tint: '#8c8272', polygon: box(962, 475, 1014, 504) },
    { room: 'westPassage', finish: 'stone', grime: .3, tint: '#b6a58c', polygon: box(910, 501, 923, 534) },
    { room: 'centralStair', finish: 'stone', grime: .25, tint: '#8f7a74', polygon: box(920, 502, 944, 532) },
    { room: 'dormitory', finish: 'stone', grime: .35, tint: '#84796a', polygon: box(944, 503, 986, 563) },
    { room: 'lounge', finish: 'wood', grime: .3, tint: '#6c4a34', polygon: box(986, 503, 1013, 531) },
    { room: 'games', finish: 'wood', grime: .25, tint: '#765036', polygon: box(968, 530, 1014, 563) },
    { room: 'washroom', finish: 'tile', grime: .3, tint: '#a8a08e', polygon: box(910, 532, 929, 563) },
    { room: 'closet', finish: 'tile', grime: .35, tint: '#667868', polygon: box(928, 532, 946, 563) },
    { room: 'southCorridor', finish: 'stone', grime: .3, tint: '#8a7764', polygon: box(911, 532, 1054, 592) },
    { room: 'southAlcove', finish: 'tile', grime: .3, tint: '#a4664a', polygon: box(934, 578, 966, 593) },
    { room: 'terrace', finish: 'tile', grime: .2, tint: '#d8c3a0', polygon: box(848, 505, 908, 593) },
  ],
  walls: [
    { room: 'towerHall', finish: 'plaster', tint: '#dcc9a4' },
    { room: 'towerNorth', finish: 'block', tint: '#b5a68c' },
    { room: 'museum', finish: 'panel', tint: '#6a3b26' },
    { room: 'office', finish: 'plaster', tint: '#b98a62' },
    { room: 'officeNiche', finish: 'plaster', tint: '#c3a77e' },
    { room: 'bedroom', finish: 'plaster', tint: '#d3ae7c' },
    { room: 'alcove', finish: 'plaster', tint: '#a86a4c' },
    { room: 'study', finish: 'plaster', tint: '#b46c48' },
    { room: 'bathroom', finish: 'tile', tint: '#b9c9bf' },
    { room: 'westCorridor', finish: 'plaster', tint: '#c2a079' },
    { room: 'gallery', finish: 'plaster', tint: '#e8dcc0' },
    { room: 'towerNE', finish: 'block', tint: '#a49880' },
    { room: 'briefing', finish: 'plaster', tint: '#aab09a' },
    { room: 'westPassage', finish: 'plaster', tint: '#cbb38e' },
    { room: 'centralStair', finish: 'plaster', tint: '#bfa482' },
    { room: 'dormitory', finish: 'plaster', tint: '#b9b194' },
    { room: 'lounge', finish: 'plank', tint: '#80583a' },
    { room: 'games', finish: 'panel', tint: '#60452e' },
    { room: 'washroom', finish: 'tile', tint: '#cfd4c8' },
    { room: 'closet', finish: 'tile', tint: '#8fa690' },
    { room: 'southCorridor', finish: 'plaster', tint: '#bda27c' },
    { room: 'southAlcove', finish: 'plaster', tint: '#c98e62' },
    { room: 'terrace', finish: 'plaster', tint: '#e6d8b8' },
  ],
  stains: [
    { at: [975, 520], radius: [9, 8], strength: .2 }, { at: [958, 550], radius: [8, 8], strength: .25 },
    { at: [925, 575], radius: [9, 6], strength: .25 }, { at: [933, 398], radius: [7, 7], strength: .3 },
  ],
  props: [
    // Commander's Office, a bomb site: the angled desk with its map, the red carpet and wall arms.
    item('commander-desk', 'office', 'commandDesk', 'Angled pale desk with map and chairs',
      { from: [894.8, 453.2], to: [903.2, 444.8], width: 12 }, 1.2, 'inferred'),
    item('office-shelves', 'office', 'bookshelf', 'Books in the north recess', facing(881, 417.5, 890, 419.8, 'S'), 2, 'low'),
    hung('office-map', 'office', 'painting', 'Campaign map', 'N', 899, 415.9, 9, 1.8, 'low', { variant: 3 }, .38),
    hung('office-arms', 'office', 'armsDisplay', 'Shield and blades', 'W', 877.9, 436, 5, 1.9),
    hung('office-lantern', 'office', 'wallLamp', 'Lantern', 'E', 919.6, 453, 1.5, 2),

    // Bedroom: the drawn bed on its rug.
    item('bed', 'bedroom', 'bed', 'Pale square bed', { from: [946.5, 442], to: [937.5, 442], width: 8.3 }, 1.1, 'traced'),
    item('bed-stand-north', 'bedroom', 'nightstand', 'Bedside table', facing(944.2, 433.9, 946.5, 436.6, 'W'), .9, 'low'),
    item('bed-stand-south', 'bedroom', 'nightstand', 'Bedside table', facing(944.2, 447.4, 946.5, 450.1, 'W'), .9, 'low'),
    item('bedroom-wardrobe', 'bedroom', 'wardrobe', 'Dark run on the north wall', facing(927, 418.5, 938, 421.5, 'S'), 2.1, 'inferred'),
    hung('bedroom-hanging', 'bedroom', 'painting', 'Hanging', 'S', 934, 457, 5, 1.7, 'low', {}, .38),

    // Museum: cases along the walls and arms above them.
    item('museum-case-north', 'museum', 'displayCase', 'Case along the west wall', facing(854.5, 421, 858, 432, 'E'), 1.2, 'low'),
    item('museum-case-south', 'museum', 'displayCase', 'Case along the west wall', facing(854.5, 441, 858, 453, 'E'), 1.2, 'low'),
    hung('museum-arms-north', 'museum', 'armsDisplay', 'Shield and blades', 'E', 876.1, 428, 5, 1.8),
    hung('museum-arms-south', 'museum', 'armsDisplay', 'Shield and blades', 'E', 876.1, 453.4, 5, 1.8),

    item('study-divan', 'study', 'divan', 'Cushioned seat on the south wall', facing(884, 483.5, 897, 488.5, 'N'), .85, 'low', { color: '#2e5c5a' }),
    item('study-stool', 'study', 'stool', 'Small dark object', facing(897.4, 476.95, 899.5, 479.05, 'W'), .45, 'traced'),

    // Bathroom, part of the upper bomb site; the printed floor trap stays clear.
    item('bath-vanity', 'bathroom', 'washbasin', 'Dark vanity along the south', facing(912.55, 486, 920.45, 488.5, 'N'), 1.7, 'inferred'),
    item('bath-toilet', 'bathroom', 'toilet', 'Dark spot by the north-east corner', facing(943.5, 463.85, 946.5, 466.15, 'W'), .8, 'low'),
    hung('bath-towels', 'bathroom', 'towelRail', 'Towel rail, from the room name', 'N', 929, 458.7, 7, 1.35),
    hung('bath-towels-east', 'bathroom', 'towelRail', 'Towel rail, from the room name', 'E', 949.1, 470.2, 6, 1.35),

    hung('west-corridor-lantern-a', 'westCorridor', 'wallLamp', 'Lantern', 'S', 893, 502.6, 1.5, 2, 'inferred'),
    hung('west-corridor-lantern-b', 'westCorridor', 'wallLamp', 'Lantern', 'S', 940, 502.1, 1.5, 2),

    // Gallery: parapets around the open courtyard, a wall fountain and planting.
    item('gallery-parapet-north', 'gallery', 'parapet', 'Parapet over the courtyard', facing(963, 437.5, 1007.8, 440, 'S'), .95, 'traced', { unscaled: true }),
    item('gallery-parapet-south', 'gallery', 'parapet', 'Parapet over the courtyard', facing(963, 458, 1010, 460.5, 'N'), .95, 'traced', { unscaled: true }),
    item('gallery-parapet-west', 'gallery', 'parapet', 'Parapet over the courtyard', facing(963, 440, 965.5, 458, 'E'), .95, 'traced', { unscaled: true }),
    item('gallery-parapet-east', 'gallery', 'parapet', 'Parapet over the courtyard', facing(1010, 440, 1012.5, 458, 'W'), .95, 'traced', { unscaled: true }),
    item('gallery-fountain', 'gallery', 'wallBasin', 'Pale half-round on the west wall', facing(951.5, 446, 953.6, 454, 'E'), 1.35, 'inferred'),
    item('gallery-citrus-nw', 'gallery', 'plant', 'Potted citrus', facing(953, 421.2, 957.6, 425.8, 'E'), 1.4, 'low', { variant: 2 }),
    item('gallery-citrus-se', 'gallery', 'plant', 'Potted citrus', facing(1002.4, 464.2, 1007, 468.8, 'W'), 1.4, 'low', { variant: 2 }),

    item('tower-ne-rack', 'towerNE', 'openShelving', 'Stores in the dark tower room', facing(1006, 409.5, 1018, 413, 'S'), 1.8, 'low', { variant: 0 }),
    item('tower-ne-crates', 'towerNE', 'crateStack', 'Stacked crates', facing(1018.4, 414, 1026, 423, 'W'), 1.1, 'low', { variant: 1 }),
    item('tower-hall-jars', 'towerHall', 'jarCluster', 'Jars in the north-west room', facing(854, 389, 866, 395, 'S'), .9, 'low'),
    item('tower-stair-north', 'towerNorth', 'towerStair', 'Stair winding up to the roof', facing(923, 390, 943, 411, 'S'), 2.6, 'inferred', { unscaled: true }),

    // Briefing room.
    item('briefing-table', 'briefing', 'mapTable', 'Bright square table with a map', facing(967, 480.5, 981, 494.5, 'S'), 1, 'traced'),
    item('briefing-lockers', 'briefing', 'locker', 'Dark run on the east side', facing(1009.15, 492.5, 1011.5, 501, 'W'), 1.9, 'low'),
    item('briefing-crates', 'briefing', 'crateStack', 'Equipment cases', facing(984, 493.5, 993, 501, 'N'), 1, 'low', { variant: 2 }),
    hung('briefing-board', 'briefing', 'painting', 'Operations board', 'N', 973, 475.3, 8, 1.7, 'low', { variant: 3 }, .38),

    // Dormitory, a bomb site: bunks where the bright bedding shows, lockers and footlockers.
    item('bunk-north-a', 'dormitory', 'bed', 'Bunk at the bright bedding', { from: [946.5, 508.5], to: [955, 508.5], width: 5 }, 1.6, 'inferred', { variant: 3 }),
    item('bunk-north-b', 'dormitory', 'bed', 'Bunk at the bright bedding', { from: [946.5, 515.5], to: [955, 515.5], width: 5 }, 1.6, 'inferred', { variant: 3 }),
    item('footlocker-a', 'dormitory', 'crate', 'Footlocker', facing(956, 506.5, 959.5, 511, 'E'), .45, 'low', { variant: 1 }),
    // The south half is walked all over and draws nothing clear: wall pieces only.
    hung('dorm-rifles', 'dormitory', 'armsDisplay', 'Rifle rack, from the room name', 'W', 945, 527, 6, 1.7, 'low'),
    hung('dorm-hanging', 'dormitory', 'painting', 'Framed hanging', 'E', 967, 558, 5, 1.7, 'low', {}, .38),
    hung('dorm-lantern', 'dormitory', 'wallLamp', 'Lantern', 'E', 967, 533, 1.5, 2),
    item('dorm-lockers', 'dormitory', 'locker', 'Lockers on the east wall', facing(963.15, 537.05, 965.5, 548.95, 'W'), 1.9, 'low'),

    // The room between the dormitory and the east wall.
    item('lounge-table', 'lounge', 'table', 'Long wooden top', facing(999, 514.5, 1003.5, 524.5, 'N'), .9, 'traced'),
    item('lounge-crate', 'lounge', 'crate', 'Yellow case', facing(1006, 521.5, 1010, 527, 'W'), .55, 'traced', { color: '#a8933a' }),
    item('lounge-stool', 'lounge', 'stool', 'Stool', facing(995.5, 516.45, 997.6, 518.55, 'E'), .45, 'low'),

    // Games room, a bomb site.
    item('pool-table', 'games', 'poolTable', 'Green table', { from: [978.5, 541], to: [990, 541], width: 6.7 }, .9, 'traced'),
    item('games-armchair', 'games', 'armchair', 'Green seat south of the table', facing(978.5, 554, 982.5, 558, 'N'), .9, 'traced', { color: '#66804a' }),
    item('games-round-table', 'games', 'roundTable', 'Reddish round top', facing(1000, 545, 1005.5, 550.5, 'W'), .9, 'traced'),
    item('games-stool', 'games', 'stool', 'Seat by the round top', facing(999.45, 553.4, 1001.55, 555.5, 'N'), .45, 'inferred'),
    item('games-cabinet', 'games', 'cabinet', 'Pale case in the north-east', facing(1002, 533, 1010, 535.5, 'S'), .95, 'inferred'),
    hung('games-dartboard', 'games', 'painting', 'Dartboard', 'E', 1013.1, 537.9, 3, 1.7, 'low', { variant: 2 }, .38),
    hung('games-cue-rack', 'games', 'painting', 'Cue rack', 'W', 968.9, 546, 4, 1.5, 'low', { variant: 3 }, .38),

    item('wash-basin-a', 'washroom', 'washbasin', 'Basin at a bright spot', facing(913, 539, 915.5, 544.5, 'E'), 1.7, 'inferred', { variant: 1 }),
    item('wash-basin-b', 'washroom', 'washbasin', 'Basin at a bright spot', facing(913, 548.5, 915.5, 554, 'E'), 1.7, 'inferred', { variant: 1 }),
    item('closet-shower', 'closet', 'shower', 'Stall in the green room', facing(932.35, 552.7, 938.65, 559, 'N'), 2, 'low', { variant: 2 }),
    item('closet-toilet', 'closet', 'toilet', 'Toilet', facing(933.85, 535.5, 936.15, 538.5, 'S'), .8, 'low'),

    item('south-bench', 'southCorridor', 'divan', 'Pale shapes on the south wall', facing(1000, 570, 1012, 573.5, 'N'), .8, 'inferred', { color: '#5a4632' }),
    item('south-crates', 'southCorridor', 'crateStack', 'Covered stores on the dark blue shape', facing(915.5, 581.1, 927, 589, 'N'), 1, 'low', { variant: 1 }),
    item('tower-stair-southeast', 'southCorridor', 'towerStair', 'Stair winding up to the roof', facing(1036.8, 547.5, 1051.2, 564, 'S'), 2.6, 'inferred', { unscaled: true }),
    hung('south-lantern', 'southCorridor', 'wallLamp', 'Lantern', 'S', 990, 575.6, 1.5, 2),
    item('alcove-lantern', 'southAlcove', 'brassLantern', 'Lantern in the lit recess', facing(941, 583.5, 945.5, 588, 'N'), 1.1, 'inferred'),
    item('alcove-jars', 'southAlcove', 'jarCluster', 'Jars in the lit recess', facing(950, 581.5, 961, 588.5, 'N'), .9, 'low'),

    // The terrace over the hammam, with its dome.
    item('hammam-dome', 'terrace', 'dome', 'White dome over the hammam', facing(879.5, 515, 902, 536.5, 'S'), 2.4, 'traced', { unscaled: true }),
    item('terrace-hatch', 'terrace', 'crate', 'Grey box on the terrace', facing(887.05, 555.5, 892.95, 561, 'N'), .35, 'inferred', { color: '#8a8a86' }),
    item('terrace-citrus', 'terrace', 'plant', 'Potted citrus', facing(852, 558.2, 856.6, 562.8, 'E'), 1.4, 'low', { variant: 2 }),
  ],
  textiles: [
    // Saved public matches walk over it at floor height: a flat mark, not a table.
    textile('alcove-rug', 'alcove', 'plain', 'Round red shape', [[865.5, 464.5], [869, 464.5], [870.5, 466], [870.5, 469.5], [869, 471], [865.5, 471], [864, 469.5], [864, 466]], 'inferred', '#7d2f2a'),
    textile('bath-mat', 'bathroom', 'plain', 'Bath mat before the basins, from the room name', box(912, 480.5, 921, 484.5), 'low', '#41706c'),
    textile('office-carpet', 'office', 'persian', 'Red carpet', [[897, 426], [909, 427], [917, 437], [916, 449], [897, 447]], 'traced', '#8c3a34'),
    textile('bed-carpet', 'bedroom', 'persian', 'Carpet round the bed', box(930, 432, 947, 453), 'traced', '#8a5a3c'),
    textile('museum-runner', 'museum', 'striped', 'Runner', box(861, 420, 869, 452), 'low', '#7a3a2c'),
    textile('alcove-carpet', 'alcove', 'persian', 'Carpet', box(858, 463, 875, 477), 'low', '#6a2f28'),
    textile('study-carpet', 'study', 'persian', 'Carpet', box(883, 473, 901, 486), 'inferred', '#8a3428'),
    textile('briefing-mat', 'briefing', 'plain', 'Mat under the table', box(964.5, 479, 984, 496), 'low', '#4d5540'),
    textile('south-tarp', 'southCorridor', 'tarp', 'Dark blue cover', box(914, 578, 930, 590), 'inferred', '#3a4a63'),
    textile('southeast-tarp', 'southCorridor', 'tarp', 'Blue shape by the stair', box(1031, 561, 1042, 570), 'low', '#3a4a63'),
    textile('terrace-mat', 'terrace', 'striped', 'Woven mat', box(867, 544, 880, 562), 'low', '#9a5a40'),
  ],
  lights: [
    pool(899, 445, '#ffd9a8', 1.1, 6.5), pool(936, 442, '#ffe6c4', 1.1, 5.5), pool(865, 437, '#ffcf96', .9, 4.5),
    pool(865, 470, '#ffc98a', .8, 4), pool(890, 480, '#ffc98a', 1, 4.5), pool(928, 478, '#f0f2ea', 1, 5),
    pool(866, 397, '#fff0d4', .8, 4), pool(897, 407, '#fff0d4', .8, 4.5), pool(933, 400, '#ffe2ba', .85, 4),
    pool(980, 432, '#fff0d0', 1.1, 7), pool(980, 466, '#fff0d0', .9, 6), pool(956, 447, '#fff0d0', .8, 5),
    pool(1014, 416, '#ffe2ba', .65, 3.5), pool(974, 487, '#fff2d6', 1.2, 5.5), pool(1002, 497, '#ffe2ba', .8, 4),
    pool(957, 495, '#ffd39a', .8, 4), pool(900, 497, '#ffd09a', .8, 4), pool(933, 497, '#ffd09a', .8, 4),
    pool(953, 513, '#f4f0e0', 1.1, 5.5), pool(975, 521, '#ffdcae', 1, 5), pool(956, 545, '#ffe2ba', 1.05, 5.5),
    pool(999, 517, '#ffd9a8', .95, 5), pool(986, 545, '#ffe6c0', 1.15, 6), pool(1001, 553, '#ffd39a', .7, 3.5),
    pool(920, 547, '#fff0d4', .95, 4), pool(937, 547, '#d8e6d4', .8, 3.5), pool(916, 518, '#ffe0b8', .8, 4),
    pool(922, 571, '#ffd9a8', .8, 4), pool(955, 571, '#ffd9a8', .85, 4.5), pool(990, 571, '#ffd9a8', .85, 4.5),
    pool(1025, 562, '#ffe2ba', .9, 5), pool(949, 586, '#ffbf78', 1.2, 4.5), pool(893, 526, '#fff0d4', .9, 7),
    pool(866, 545, '#fff0d4', .7, 6), pool(931, 517, '#ffd8a8', .7, 4),
  ],
  stairwells: STAIRS_2F,
  phantomWalls: [
    // Lines across the open courtyard gallery that the sheet does not draw.
    { prop: 'gallery-parapet-north', a: [964, 433], b: [1001, 433] },
    { prop: 'gallery-parapet-north', a: [969, 433], b: [1008, 433] },
    { prop: 'gallery-parapet-north', a: [1004, 432.2], b: [1004, 442] },
    { prop: 'gallery-parapet-north', a: [973, 440], b: [1008, 440] },
    { prop: 'gallery-parapet-east', a: [992, 443.5], b: [1008, 443.5] },
    { prop: 'gallery-parapet-east', a: [1002, 447], b: [1008, 447] },
    { prop: 'gallery-bench', a: [1007.5, 449], b: [1007.5, 453] },
    // The outline of the printed floor trap, read as walls.
    { prop: 'bath-vanity', a: [916.5, 463], b: [916.5, 484] },
    { prop: 'bath-vanity', a: [906, 481], b: [922, 481] },
  ],
  // Exterior and roof climbs that the sheet does not draw.
  phantomStairs: [box(855, 478, 878, 511), box(959, 412, 993, 429), box(983, 498, 1033, 538)],
  // The two tower stairs to the roof wind over themselves; the props draw them.
  modelledStairs: [box(922, 382, 950, 415), box(1026, 540, 1060, 575)],
  voids: [box(965, 440, 1010, 458)],
  extraFloor: [[[850, 507], [906, 507], [906, 591], [888, 591], [888, 566], [850, 566]]],
  suppress: ['tiled-island', 'north-bench', 'front-pad'],
};
