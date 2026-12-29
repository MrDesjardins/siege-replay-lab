/**
 * Nighthaven 1F, traced on nighthaven-2.jpg. The red diagonal stripes are the sheet's
 * line-of-sight overlay, so floor colours under them are not read from the art. The two
 * site pairs' diamonds hide parts of the Cafeteria, Kitchen, Control and Storage floors;
 * only what shows outside a diamond is modelled. Printed checker traps and the mined
 * stair cells are left clear.
 */
import type { FloorPack } from '../../pack.ts';
import { PHANTOM_STAIRS_1F, STAIRS_1F } from './stairs.ts';
import { item, rect, region, source, textile, wall, walls } from './shared.ts';

const ROOMS: FloorPack['rooms'] = {
  lobbyNorth: rect(956.5, 239, 1061, 280),
  lobbyStair: rect(956.5, 283.5, 1061, 331.5),
  hallway: [[956.5, 336], [979.5, 336], [979.5, 420.5], [860, 420.5], [860, 399.5], [956.5, 399.5]],
  officeNorth: rect(983, 335.5, 1016.5, 395.5),
  officeSouth: rect(983, 399, 1016.5, 452.5),
  eastHall: rect(1019.5, 335.5, 1056, 452.5),
  cafeteria: rect(1057, 335.5, 1119.5, 376.5),
  kitchen: rect(1057.5, 379.5, 1119.5, 453),
  vending: rect(983, 456, 1018.5, 530),
  pantry: [[1021, 456], [1061.5, 456], [1061.5, 530], [1032, 530], [1032, 498.5], [1021, 498.5]],
  closet: rect(1063, 456, 1092.5, 480),
  lounge: rect(893.5, 424, 980, 494),
  storageHall: rect(929, 496, 952.5, 541.5),
  storage: [[875.5, 497.5], [925.5, 497.5], [925.5, 545], [952.5, 545], [952.5, 594.5], [875.5, 594.5]],
  control: rect(786.5, 456, 871.5, 525.5),
  alcove: rect(872.5, 456, 890.5, 494),
  warehouse: rect(757.5, 528.5, 872, 595),
  entrance: rect(757.5, 599, 811.5, 629.5),
  westHall: [[757.5, 399.5], [795.5, 399.5], [795.5, 452.5], [783.5, 452.5], [783.5, 525.5], [757.5, 525.5]],
  cargo: [[798.5, 396.5], [856.5, 396.5], [856.5, 423.5], [890.5, 423.5], [890.5, 452.5], [798.5, 452.5]],
  cargoStairs: rect(822.5, 374, 889.5, 395),
};

const REGIONS: FloorPack['regions'] = [
  region('lobbyNorth', rect(955, 237, 1063, 281.5), 'tile', .25, '#98a19f'),
  region('lobbyStair', rect(955, 281.5, 1063, 334), 'tile', .3, '#909a99'),
  region('hallway', [[955, 334], [981.4, 334], [981.4, 422], [858, 422], [858, 397], [955, 397]], 'metal', .35, '#8f989a'),
  region('officeNorth', rect(981.4, 333.5, 1018, 397), 'tile', .2, '#b39a74'),
  region('officeSouth', rect(981.4, 397, 1018, 454.5), 'concrete', .3, '#8d9291'),
  region('eastHall', rect(1018, 333.5, 1057, 454.5), 'tile', .3, '#878e8c'),
  region('cafeteria', rect(1055.5, 333.5, 1121, 378), 'tile', .3, '#a48861'),
  region('kitchen', rect(1055.5, 378, 1121, 454.5), 'tile', .35, '#858c8a'),
  region('vending', rect(981.4, 454.5, 1020, 532), 'concrete', .45, '#8a8558'),
  region('pantry', [[1020, 454.5], [1063, 454.5], [1063, 532], [1030, 532], [1030, 500], [1020, 500]], 'tile', .35, '#6f8a8c'),
  region('closet', rect(1063, 454.5, 1094, 482), 'tile', .5, '#3f6a68'),
  region('lounge', rect(892, 422, 981.4, 495.9), 'carpet', .2, '#7d7b5e'),
  region('storageHall', rect(927, 495.9, 954, 543), 'concrete', .3, '#8a908d'),
  region('storage', [[874, 495.9], [927, 495.9], [927, 543], [954, 543], [954, 596], [874, 596]], 'concrete', .45, '#8b8a70'),
  region('control', rect(785, 454.5, 873, 527), 'tile', .3, '#8f9491'),
  region('alcove', rect(871, 454.5, 892, 495.9), 'tile', .4, '#8d7440'),
  region('warehouse', rect(756, 527, 874, 596), 'concrete', .45, '#738893'),
  region('entrance', rect(756, 597, 813, 631), 'concrete', .55, '#7f929c'),
  region('westHall', [[756, 398], [797, 398], [797, 454.4], [785, 454.4], [785, 527], [756, 527]], 'concrete', .75, '#7a7a71'),
  region('cargo', [[797, 395], [858, 395], [858, 422], [892, 422], [892, 454.4], [797, 454.4]], 'metal', .4, '#80888a'),
  region('cargoStairs', rect(821, 372, 891, 397), 'metal', .3, '#47848d'),
];

const WALLS: FloorPack['walls'] = [
  // Lab and circulation walls are glazed panels; offices and stores stay matte.
  ...walls('tile', '#dfe6e6', 'lobbyNorth', 'lobbyStair', 'hallway', 'control', 'eastHall'),
  ...walls('tile', '#c3d0d4', 'cargoStairs', 'westHall', 'cargo'),
  ...walls('tile', '#97a7b0', 'warehouse', 'entrance'),
  ...walls('plaster', '#d8d1bf', 'officeNorth', 'officeSouth', 'cafeteria', 'lounge'),
  ...walls('tile', '#cfd6d3', 'kitchen', 'closet', 'pantry'),
  ...walls('plaster', '#bfc2b4', 'vending', 'storage', 'storageHall', 'alcove'),
];

const PROPS: FloorPack['props'] = [
  // North lobby: wall planters and a long low console by the south doors.
  item('lobby-planter-w', 'lobbyNorth', 'planter', 'Wall planter with leaves', [970.5, 242.5, 981.5, 250.5], 'S', .9, 'traced'),
  item('lobby-planter-mid', 'lobbyNorth', 'planter', 'Long planter trough', [1015, 243, 1030.5, 251.5], 'S', .9, 'traced'),
  item('lobby-green-e', 'lobbyNorth', 'planter', 'Green wall bed on the east side', [1048, 259, 1059.5, 276], 'W', .8, 'inferred'),
  item('lobby-green-w', 'lobbyNorth', 'planter', 'Dark green panel bed on the west side', [958, 263, 965.5, 274], 'E', .8, 'low'),
  item('lobby-console', 'lobbyNorth', 'lowConsole', 'Long dark console by the south wall, west half', [989, 275.5, 1008.5, 280], 'N', .75, 'low', { variant: 0 }),
  item('lobby-console-e', 'lobbyNorth', 'lowConsole', 'Long dark console by the south wall, east half', [1008.5, 275.5, 1028, 280], 'N', .75, 'low', { variant: 1 }),

  // Stair room: the recessed bed under the stair.
  item('stair-bed', 'lobbyStair', 'planter', 'Recessed bed below the stair', [971, 309.5, 1016, 319.5], 'S', .25, 'low'),

  // Corridors.
  item('hall-pipes', 'hallway', 'studRail', 'Service rail along the corridor north wall', [887, 400.5, 950, 403.5], 'S', 2.3, 'inferred', { ...wall }),
  item('hall-unit', 'hallway', 'wallTerminal', 'Grey wall unit', [974, 361, 979, 373], 'W', 1.2, 'low', { variant: 0 }),
  item('hall-lamp-n', 'hallway', 'wallLamp', 'Corridor wall light', [957.5, 347, 960, 351], 'E', 2.1, 'inferred', { ...wall, variant: 3 }),
  item('hall-lamp-s', 'hallway', 'wallLamp', 'Corridor wall light', [957.5, 381, 960, 385], 'E', 2.1, 'inferred', { ...wall, variant: 3 }),

  // North office.
  // Saved climbs rise .9 m here, so the case and the dark unit off the Cafeteria are waist high.
  item('office-crate', 'officeNorth', 'hardCases', 'Orange case in the corner', [984.5, 340.5, 991.5, 348], 'S', .9, 'traced', { heightFrom: 'tracks', variant: 0 }),
  item('office-bin', 'officeNorth', 'trashBin', 'Round bin', [999.5, 338.5, 1004.5, 344], 'S', .55, 'inferred'),
  item('office-cabinet', 'officeNorth', 'cabinet', 'Dark brown cabinet', [1006, 382, 1014.5, 394], 'W', .9, 'traced', { variant: 0, color: '#4c3a2a' }),

  // South office.
  item('office-desk-red', 'officeSouth', 'orangeTop', 'Orange topped desk', [999.5, 401, 1006.5, 416.5], 'W', 1.2, 'traced', { variant: 1 }),
  item('office-unit', 'officeSouth', 'techCabinet', 'Dark unit at the south end', [1006, 440.5, 1015, 451], 'W', .9, 'inferred', { variant: 1 }),

  // East hall: desk, the long white counter and the curved reception counter.
  item('east-desk', 'eastHall', 'orangeTop', 'Orange desk with a screen and drawers', [1040, 342, 1055, 363], 'W', 1.2, 'traced', { variant: 1 }),
  // Saved climbs rise about .85 m on this white top, so it is a counter rather than a wall.
  item('white-counter', 'eastHall', 'lightCounter', 'Long white counter', [1042, 383, 1049.75, 414.5], 'W', .95, 'traced', { variant: 0 }),
  item('curved-counter', 'eastHall', 'curvedCounter', 'Curved orange and yellow reception counter', [1035.5, 419, 1049, 450.5], 'W', 1.05, 'traced'),

  // Cafeteria, only what shows beside the diamond.
  item('cafe-counter-top', 'cafeteria', 'orangeTop', 'Orange corner counter, long arm', [1086, 341, 1093.5, 348.5], 'S', .95, 'traced'),
  item('cafe-counter-side', 'cafeteria', 'orangeTop', 'Orange corner counter, side arm', [1094, 341, 1101, 357], 'W', .95, 'traced'),
  item('cafe-cooler', 'cafeteria', 'techCabinet', 'Dark unit on the east wall', [1111.5, 340, 1117, 362], 'W', .9, 'inferred', { variant: 1, heightFrom: 'tracks' }),
  item('cafe-banquette', 'cafeteria', 'oliveModules', 'Olive seat modules right of the doorway', [1098.5, 367.5, 1115, 375.5], 'N', .5, 'low'),

  // A galley: saved positions walk the aisle between the two printed tops, and climbs rise .9 m
  // onto the western one. The eastern run is partly hidden by the diamond.
  item('kitchen-island-w', 'kitchen', 'prepCounter', 'Kitchen island, west run', [1063.5, 398.5, 1069, 423], 'E', .92, 'traced', { heightFrom: 'tracks' }),
  item('kitchen-range', 'kitchen', 'stove', 'Range at the south end of the west run', [1063.5, 423.5, 1069, 431.5], 'E', 1.1, 'inferred'),
  item('kitchen-island-e', 'kitchen', 'kitchenCounter', 'Kitchen island, east run', [1077.2, 399, 1083, 423], 'W', 1.25, 'inferred', { variant: 2 }),
  item('kitchen-rack', 'kitchen', 'openShelving', 'Striped rack at the end of the east run', [1078, 423.5, 1086, 436], 'W', 1.2, 'low', { variant: 3 }),
  item('kitchen-banquette', 'kitchen', 'oliveModules', 'Olive modules on the east wall', [1098, 420, 1116, 430], 'N', .7, 'inferred'),
  item('kitchen-tall', 'kitchen', 'techCabinet', 'Dark tall unit in the south east corner', [1101, 434, 1109, 450], 'W', 1.85, 'inferred', { variant: 1 }),

  // Closet off the kitchen.
  item('closet-drum-red', 'closet', 'barrel', 'Red round object', [1066, 458, 1072, 464], 'S', .75, 'inferred', { variant: 2 }),
  item('closet-drum-olive', 'closet', 'barrel', 'Olive round object', [1066, 466.5, 1072, 472.5], 'S', .75, 'inferred', { variant: 3 }),
  item('closet-rack', 'closet', 'openShelving', 'Louvred rack on the east wall', [1083.5, 458, 1091, 478], 'W', 1.8, 'low'),

  item('pantry-lamp', 'pantry', 'wallLamp', 'Stair lamp', [1032, 512, 1034.4, 515], 'E', 2, 'inferred', { ...wall, variant: 1 }),

  // Vending side of the pantry. The stair cells to the east stay clear.
  item('vending-shelf', 'vending', 'openShelving', 'Olive lit shelving with a white box', [1010.5, 505, 1015, 525], 'W', 1.8, 'inferred', { variant: 2 }),

  // Lounge.
  item('lounge-chair-nw', 'lounge', 'armchair', 'Yellow seat by the north wall', [931, 425.5, 939.5, 433], 'S', .85, 'traced', { variant: 2, color: '#b59c4a', replaces: ['upper-storage'] }),
  item('lounge-plant-n', 'lounge', 'plant', 'Plant between the yellow seats', [940.5, 425.5, 947, 432.5], 'S', 1.1, 'inferred'),
  item('lounge-sofa-n', 'lounge', 'loungeSeat', 'Yellow sofa by the north wall', [948, 425, 962.5, 433], 'S', .8, 'traced'),
  item('lounge-daybed', 'lounge', 'daybed', 'Dark framed seat with yellow slats', [896, 435, 916, 447.5], 'E', .6, 'traced', { replaces: ['yellow-case'] }),
  item('lounge-sofa-l', 'lounge', 'loungeSeat', 'Yellow corner sofa, west run', [895.5, 459.5, 911, 468], 'S', .8, 'traced'),
  item('lounge-corner-table', 'lounge', 'coffeeTable', 'Dark corner table of the sofa', [911.5, 460, 919, 467.5], 'S', .45, 'traced', { variant: 1 }),
  item('lounge-sofa-s', 'lounge', 'loungeSeat', 'Yellow corner sofa, south run', [910.5, 468.5, 919.5, 482], 'W', .8, 'traced'),
  item('lounge-table', 'lounge', 'yTable', 'Glass table on a dark Y shaped frame', [938, 439.5, 953.5, 467.5], 'S', .75, 'traced'),
  item('lounge-chair-s', 'lounge', 'armchair', 'Yellow seat by the south wall', [948, 484.5, 957, 492.5], 'N', .85, 'traced', { variant: 2, color: '#a49945' }),
  item('lounge-plant-s', 'lounge', 'plant', 'Dark leafy plant', [958, 484.5, 966.5, 492.5], 'N', .9, 'inferred'),

  // Yellow lit alcove beside Control.
  item('alcove-white', 'alcove', 'techCabinet', 'White upright unit', [877.5, 457.5, 885, 474], 'E', 1.9, 'inferred', { variant: 2 }),
  item('alcove-yellow', 'alcove', 'hardCases', 'Yellow containers', [877.5, 476.5, 886.5, 488], 'S', .9, 'low', { variant: 1 }),

  // Control room, north and west of the diamond, then the two screen desks.
  item('control-shelf', 'control', 'openShelving', 'Narrow shelf on the west wall', [787.5, 458, 791.5, 474], 'E', 1.8, 'low'),
  item('control-bin', 'control', 'trashBin', 'Round black drum', [795, 457.5, 800.5, 462.5], 'S', .65, 'inferred'),
  item('control-machine', 'control', 'labCounter', 'White instrument bench with a dial', [809.5, 457, 824.5, 465.5], 'S', 1, 'inferred', { variant: 1 }),
  item('control-counter', 'control', 'labCounter', 'Long pale lab counter', [790, 482.5, 809, 489.5], 'S', .95, 'inferred', { variant: 0 }),
  item('control-files', 'control', 'filingCabinet', 'Dark drawers at the west wall', [787.5, 502, 793.5, 517], 'E', 1.2, 'inferred'),
  item('control-desk-n', 'control', 'monitorDesk', 'Screen desk, north', [836.5, 496, 853.5, 504], 'N', 1.3, 'traced', { variant: 2 }),
  item('control-desk-s', 'control', 'monitorDesk', 'Screen desk, south', [834.5, 510, 853.5, 518.5], 'S', 1.3, 'traced', { variant: 2 }),
  item('control-chair', 'control', 'officeChair', 'Console chair', [828.5, 510.5, 833.5, 516], 'E', 1.1, 'low'),

  // West corridor.
  item('west-cases', 'westHall', 'blueCase', 'Blue cases stacked at the north end', [759, 400.5, 777, 409], 'S', 1.3, 'traced'),
  item('west-boxes', 'westHall', 'blueCase', 'Stacked boxes with a green case', [778.5, 400.5, 794, 409.5], 'S', 1.1, 'traced', { variant: 1 }),
  item('west-red', 'westHall', 'toolChest', 'Low red chest', [761, 410.5, 773, 415], 'S', .8, 'inferred'),
  item('west-machine', 'westHall', 'blueMachine', 'Blue topped machine with yellow lamps', [759, 444, 767, 461], 'S', 1, 'inferred'),

  // Cargo: the pale unit beside the stair well.
  item('cargo-unit', 'cargo', 'techCabinet', 'Pale control unit with three dots', [844, 417.5, 853.5, 431], 'W', 1.1, 'inferred', { variant: 3 }),
  item('stair-planter', 'cargoStairs', 'planter', 'Low leafy bed beside the blue stair', [873.5, 378.5, 887.5, 392.5], 'W', .25, 'traced'),

  // Warehouse: blue cases, loose cables and the units on the east side.
  item('wh-case-w', 'warehouse', 'blueCase', 'Blue case, west half', [793.5, 541, 808, 552], 'S', .9, 'traced'),
  item('wh-case-e', 'warehouse', 'blueCase', 'Blue case, east half', [808.5, 541, 823, 552], 'S', .9, 'traced'),
  item('wh-case-s', 'warehouse', 'blueCase', 'Blue box inside the floor markings', [807, 576, 818, 587], 'N', .8, 'traced'),
  item('wh-tank', 'warehouse', 'whiteCylinder', 'White cylinder', [850.5, 534.5, 856, 545], 'S', 1.1, 'inferred'),
  item('wh-locker', 'warehouse', 'locker', 'Blue cabinet at the north east', [864, 530, 869, 550], 'W', 1.9, 'traced'),
  item('wh-console', 'warehouse', 'techCabinet', 'Dark console by the east wall', [861, 569, 870.5, 590], 'W', 1.2, 'traced', { variant: 1 }),
  item('wh-cables-n', 'warehouse', 'cables', 'Loose floor cables', [764, 530.5, 792, 543], 'E', .05, 'traced'),
  item('wh-cables-e', 'warehouse', 'cables', 'Loose floor cables', [838.5, 532, 850, 576], 'S', .05, 'traced', { variant: 1 }),
  item('wh-cables-s', 'warehouse', 'cables', 'Loose floor cables', [793, 560, 822, 573], 'W', .05, 'traced', { variant: 2 }),

  // Warehouse entrance.
  item('entry-cabinet', 'entrance', 'techCabinet', 'Grey cabinet', [758.5, 615, 764.5, 627], 'E', .9, 'inferred', { variant: 1 }),
  item('entry-bench', 'entrance', 'workbench', 'Low brown bench with boxes', [767, 619, 797, 626.5], 'N', .95, 'inferred', { variant: 0 }),

  // Storage around the diamond.
  item('storage-bench', 'storage', 'labCounter', 'Long pale bench', [880, 511.5, 905.5, 518.5], 'S', .9, 'traced', { variant: 2 }),
  item('storage-white', 'storage', 'litCrate', 'White box below the diamond', [891, 560, 901.5, 570], 'S', .9, 'low', { variant: 1 }),
  item('storage-crate', 'storage', 'litCrate', 'Olive crate with a white lid', [923.5, 558.5, 932, 571], 'S', 1, 'traced', { variant: 0 }),
  item('storage-rack-w', 'storage', 'openShelving', 'Dark shelving on the south wall, west', [877, 585.5, 893, 592.5], 'N', 1.8, 'traced'),
  item('storage-rack-e', 'storage', 'openShelving', 'Dark shelving on the south wall, east', [894, 585.5, 910, 592.5], 'N', 1.8, 'traced'),
  item('storage-pallet', 'storage', 'pallet', 'Planks by the south east window', [919, 585, 932, 592.5], 'N', .15, 'inferred'),
  item('storage-locker', 'storage', 'techCabinet', 'Grey green unit on the west wall', [876, 528.5, 880.5, 544.5], 'E', 1.8, 'low', { variant: 0 }),
  item('storage-lamp', 'storage', 'wallLamp', 'Lit wall lamp', [948, 568, 950.5, 573], 'W', 1.9, 'traced', { ...wall }),
  item('storage-sign', 'storageHall', 'hazardSign', 'Yellow hazard sign', [951, 523, 951.8, 531], 'W', 1.6, 'low', { ...wall }),
];

const TEXTILES: FloorPack['textiles'] = [
  // The yellow floor line that boxes in the blue case and runs along the south wall.
  ...([[800, 583.4, 806.6, 584.6], [805.4, 574.6, 806.6, 583.4], [805.4, 573.4, 819.6, 574.6], [818.4, 574.6, 819.6, 583.4],
    [818.4, 583.4, 853.6, 584.6], [852.4, 576, 853.6, 583.4]] as const).map(([x0, y0, x1, y1], i) =>
    textile(`wh-line-${i}`, 'warehouse', 'plain', 'Yellow floor line', rect(x0, y0, x1, y1), 'traced', '#c2a93e')),
  textile('east-inset', 'eastHall', 'plain', 'Tan floor inset', rect(1019.5, 418, 1040, 453), 'traced', '#b39a74'),
  textile('lounge-rails', 'lounge', 'rubber', 'Yellow strips by the east doorway', rect(969.5, 466, 975, 482), 'traced', '#ab9342'),
  textile('office-inlay-n', 'officeNorth', 'plain', 'Pale raised floor panel', rect(985, 351, 1006, 366), 'low', '#d6c29b'),
  textile('office-inlay-s', 'officeNorth', 'plain', 'Pale raised floor panel', rect(997.5, 378, 1005, 394), 'low', '#d6c29b'),
  // The cream rectangle reads like a desk top but saved positions walk over it.
  textile('office-inlay-w', 'officeSouth', 'plain', 'Cream floor panel', rect(1004, 418, 1013.5, 436), 'traced', '#d8c8a4'),
  textile('office-papers-red', 'eastHall', 'cardboard', 'Dropped red folder', rect(1026, 421.5, 1029.5, 424.5), 'inferred', '#b4452f'),
  textile('office-papers-yellow', 'eastHall', 'cardboard', 'Dropped yellow folder', rect(1031.5, 444, 1035.5, 447), 'inferred', '#c9a93a'),
  textile('lounge-mat', 'lounge', 'plain', 'Darker mat inside the corner sofa', rect(896, 468.5, 910, 481), 'low', '#6c6a4c'),
  textile('wh-line', 'warehouse', 'plain', 'Yellow floor marking', rect(800, 584.5, 852, 586), 'traced', '#c3ad4e', 1),
  textile('wh-line-e', 'warehouse', 'plain', 'Yellow floor marking', rect(851, 572, 852.5, 586), 'traced', '#c3ad4e', 1),
];

const STAINS: FloorPack['stains'] = [
  { at: [772, 434], radius: [17, 20], strength: .7 },
  { at: [770, 495], radius: [10, 24], strength: .45 },
  { at: [830, 565], radius: [34, 20], strength: .35 },
  { at: [785, 612], radius: [20, 9], strength: .4 },
  { at: [912, 575], radius: [20, 13], strength: .35 },
  { at: [995, 505], radius: [11, 15], strength: .4 },
];

const LIGHTS: FloorPack['lights'] = [
  { at: [1000, 255], color: '#e8f4ef', intensity: .9, radius: 5.5 },
  { at: [1005, 320], color: '#cfe4e0', intensity: .8, radius: 4.5 },
  { at: [968, 350], color: '#dbe9ef', intensity: .55, radius: 3.2 },
  { at: [869, 411], color: '#eef4ff', intensity: 1, radius: 3 },
  { at: [902, 411], color: '#eef4ff', intensity: 1, radius: 3 },
  { at: [934, 411], color: '#eef4ff', intensity: 1, radius: 3 },
  { at: [1002, 362], color: '#ffe6bf', intensity: .85, radius: 3.6 },
  { at: [1000, 430], color: '#f4ecd8', intensity: .5, radius: 3.4 },
  { at: [1040, 371], color: '#ffd9a0', intensity: 1.2, radius: 3.4 },
  { at: [1032, 435], color: '#ffc86a', intensity: 1, radius: 3.4 },
  { at: [1092, 358], color: '#ffc27a', intensity: .9, radius: 4 },
  { at: [1088, 418], color: '#f1f5ef', intensity: .75, radius: 4.5 },
  { at: [1077, 466], color: '#52c7b4', intensity: .7, radius: 2.4 },
  { at: [1045, 505], color: '#6fc8d8', intensity: .8, radius: 4 },
  { at: [1002, 505], color: '#d9c860', intensity: .75, radius: 3.4 },
  { at: [950, 455], color: '#f4eedc', intensity: .65, radius: 6 },
  { at: [882, 474], color: '#ffb648', intensity: 1.3, radius: 2.6 },
  { at: [845, 505], color: '#9fdcef', intensity: .6, radius: 3.4 },
  { at: [800, 472], color: '#e9efec', intensity: .6, radius: 3.6 },
  { at: [775, 470], color: '#c6d6da', intensity: .45, radius: 4 },
  { at: [838, 440], color: '#dfe8ea', intensity: .45, radius: 4.2 },
  { at: [850, 386], color: '#35c4e8', intensity: 1.1, radius: 4 },
  { at: [810, 560], color: '#9cd0ee', intensity: .7, radius: 6 },
  { at: [860, 545], color: '#7fd4ff', intensity: .7, radius: 2.8 },
  { at: [785, 610], color: '#a8c8e8', intensity: .55, radius: 3.6 },
  { at: [915, 505], color: '#e4f0ea', intensity: .6, radius: 3.4 },
  { at: [946, 570], color: '#ffd59a', intensity: 1.2, radius: 2.8 },
  { at: [910, 575], color: '#e2dfae', intensity: .45, radius: 4.5 },
];

export const FIRST: FloorPack = {
  source: source('1F', 2, '67d4732c1f961e9f376ef081cb655865217be181c3966c5940ea344a5a23923b'),
  rooms: ROOMS,
  regions: REGIONS,
  walls: WALLS,
  stains: STAINS,
  props: PROPS,
  textiles: TEXTILES,
  lights: LIGHTS,
  stairwells: STAIRS_1F,
  floorScale: 1.04,
  phantomStairs: PHANTOM_STAIRS_1F,
  // Published solid spans traced along the white counter, the kitchen island's pale strip
  // and the edge of the white crate lid.
  phantomWalls: [
    { prop: 'white-counter', a: [1047, 384], b: [1047, 414] },
    { prop: 'storage-crate', a: [928, 559], b: [928, 572] },
    { prop: 'kitchen-island-e', a: [1077, 398], b: [1077, 417] },
    // Breakable as traced; the sheet shows only the counter's curved front.
    { prop: 'curved-counter', a: [1038.841, 451.366], b: [1047.944, 427.214] },
  ],
};
