/**
 * Calypso Casino basement, traced on the 1600x900 sheet 1: the lockers, cash counting and
 * server rooms, the cage with its weapons store, camera room, security checkpoint and two
 * vaults, and the service passages under it. Room names come from the project's room labels.
 * The flights leading up are props: the published map carries no mined stair from this floor.
 */
import type { FloorPack } from '../../pack.ts';
import { COOL, CREAM, WARM, WHITE, box, facing, item, onWall, pool, region, textile, wall } from './shared.ts';

const rooms: FloorPack['rooms'] = {
  greenStairs: [[854, 265], [898, 265], [898, 286], [871, 286], [871, 316], [900, 316], [900, 289], [937, 289], [937, 341], [854, 341]],
  office: box(904, 241, 950, 285),
  cash: [[955, 241], [1012, 241], [1012, 340], [943, 340], [943, 290], [955, 290]],
  lockers: [[1018, 221], [1042, 221], [1042, 240], [1113, 240], [1113, 281], [1018, 281]],
  lockerStairs: box(1043, 221, 1097, 236),
  server: box(1018, 287, 1113, 340),
  weapons: [[890, 346], [913, 346], [913, 402], [937, 402], [937, 437], [890, 437]],
  closet: box(920, 346, 937, 397),
  cctv: box(945, 346, 1011, 457),
  checkpoint: box(1018, 346, 1075, 457),
  vault: box(1082, 346, 1140, 417),
  innerVault: box(1146, 346, 1220, 417),
  ventHall: [[943, 464], [967, 464], [967, 492], [1006, 492], [1006, 464], [1075, 464], [1075, 486], [1065, 486], [1065, 517], [943, 517]],
  storage: box(972, 464, 1001, 488),
  stairHall: [[1079, 464], [1090, 464], [1090, 503], [1139, 503], [1139, 524], [1071, 524], [1071, 488], [1079, 488]],
  tunnel: [[1082, 424], [1168, 424], [1168, 572], [1038, 572], [1038, 523], [1065, 523], [1065, 551], [1099, 551], [1099, 529],
    [1144, 529], [1144, 499], [1094, 499], [1094, 463], [1082, 463]],
  eastRoom: [[1174, 424], [1241, 424], [1241, 509], [1213, 509], [1213, 463], [1174, 463]],
};

export const floorB: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/calypso-1.jpg', size: [1600, 900],
    sha256: '7baea6fc8fe216d88b69381f99601661ce3387c15ea6bc205fe39b9502112ada' },
  rooms,
  regions: [
    region('greenStairs', 'concrete', '#6e6a62', [[852, 263], [900, 263], [900, 288], [873, 288], [873, 314], [902, 314], [902, 287],
      [939, 287], [939, 343], [852, 343]]),
    region('office', 'carpet', '#44504a', box(902, 239, 952, 287)),
    region('cash', 'checker', '#5c5a55', [[953, 239], [1014, 239], [1014, 342], [941, 342], [941, 288], [953, 288]]),
    region('lockers', 'tile', '#66686a', [[1016, 219], [1044, 219], [1044, 238], [1115, 238], [1115, 283], [1016, 283]]),
    region('lockerStairs', 'concrete', '#5a564e', box(1041, 219, 1099, 238)),
    region('server', 'metal', '#3e464c', box(1016, 285, 1115, 342)),
    region('weapons', 'concrete', '#565654', [[888, 344], [915, 344], [915, 400], [939, 400], [939, 439], [888, 439]]),
    region('closet', 'concrete', '#4a4844', box(918, 344, 939, 399)),
    region('cctv', 'tile', '#3c4a44', box(943, 344, 1013, 459)),
    region('checkpoint', 'tile', '#6a6a64', box(1016, 344, 1077, 459)),
    region('vault', 'metal', '#5a5c58', box(1080, 344, 1142, 419)),
    region('innerVault', 'metal', '#6a6450', box(1144, 344, 1222, 419)),
    region('ventHall', 'concrete', '#56544e', [[941, 462], [969, 462], [969, 490], [1004, 490], [1004, 462], [1077, 462], [1077, 488],
      [1067, 488], [1067, 519], [941, 519]]),
    region('storage', 'concrete', '#4c4a44', box(970, 462, 1003, 490)),
    region('stairHall', 'concrete', '#5e5a52', [[1077, 462], [1092, 462], [1092, 501], [1141, 501], [1141, 526], [1069, 526],
      [1069, 486], [1077, 486]]),
    region('tunnel', 'concrete', '#504e48', [[1080, 422], [1170, 422], [1170, 574], [1036, 574], [1036, 521], [1067, 521],
      [1067, 549], [1097, 549], [1097, 527], [1142, 527], [1142, 501], [1092, 501], [1092, 465], [1080, 465]]),
    region('eastRoom', 'concrete', '#5a564c', [[1172, 422], [1243, 422], [1243, 511], [1211, 511], [1211, 465], [1172, 465]]),
  ],
  walls: [
    wall('greenStairs', 'brick', '#7a5444'), wall('office', 'panel', '#6a4a32'), wall('cash', 'plaster', '#8a887e'),
    wall('lockers', 'tile', '#8a9698'), wall('lockerStairs', 'block', '#77736a'), wall('server', 'metal', '#5a646c'),
    wall('weapons', 'metal', '#6a6e6a'), wall('closet', 'block', '#77736a'), wall('cctv', 'panel', '#3a4a48'),
    wall('checkpoint', 'plaster', '#8a8a80'), wall('vault', 'metal', '#80827c'), wall('innerVault', 'metal', '#8a8468'),
    wall('ventHall', 'block', '#726e64'), wall('storage', 'block', '#6a665e'), wall('stairHall', 'block', '#77736a'),
    wall('tunnel', 'block', '#726e64'), wall('eastRoom', 'brick', '#7a5c48'),
  ],
  stains: [],
  props: [
    // Manager's office corner beside the cage.
    item('office-desk', 'office', 'desk', 'Office desk', facing(915.34, 254.33, 923.16, 271.67, 'W'), .78, 'traced'),
    item('office-chair', 'office', 'officeChair', 'Desk chair', facing(906.33, 260.08, 912.17, 265.92, 'E'), 1.0, 'traced'),
    item('office-bin', 'office', 'trashBin', 'Red bin', facing(904.5, 278, 910, 284, 'E'), .6, 'traced', { color: '#8a2a22' }),

    // Cash counting.
    item('cash-counter', 'cash', 'counter', 'Counting counter', facing(961, 242, 985, 249, 'S'), 1.05, 'traced'),
    item('cash-table', 'cash', 'moneyTable', 'Table of banded notes', facing(969.5, 286, 986, 304, 'W'), 1.0, 'traced'),
    item('cash-counter-e', 'cash', 'counter', 'Counter along the east wall', facing(1004.5, 287, 1011.5, 317, 'W'), 1.05, 'inferred'),
    item('cash-machine-a', 'cash', 'kiosk', 'Note counter', facing(1004.5, 320, 1011.5, 333, 'W'), 1.25, 'inferred', { variant: 5 }),
    item('cash-cabinet', 'cash', 'cabinet', 'Low cabinet on the south wall', facing(969.5, 334.22, 986, 339.28, 'N'), .9, 'traced'),

    // Lockers: the long bench and the lockers round the north and east walls.
    item('lockers-bench', 'lockers', 'bench', 'Changing bench', facing(1017.5, 248, 1022, 272, 'E'), .5, 'traced'),
    item('lockers-bench-a', 'lockers', 'bench', 'Bench by the north wall', facing(1051, 242.27, 1064, 247.73, 'S'), .5, 'traced'),
    item('lockers-bench-b', 'lockers', 'bench', 'Bench by the north wall', facing(1086, 243.27, 1098, 248.73, 'S'), .5, 'traced'),
    item('lockers-row-n', 'lockers', 'locker', 'Lockers along the north wall', facing(1065, 241.42, 1085, 246.08, 'S'), 1.9, 'inferred'),
    item('lockers-row-e', 'lockers', 'locker', 'Lockers along the east wall', facing(1106.92, 243, 1111.58, 261, 'W'), 1.9, 'inferred'),
    item('lockers-row-e-2', 'lockers', 'locker', 'Lockers along the east wall', facing(1106.92, 261, 1111.58, 279, 'W'), 1.9, 'inferred'),

    // Server room: the racks the sheet fills white, and a small desk.
    item('server-rack-n', 'server', 'serverRack', 'Server racks', facing(1043.5, 309, 1060, 317, 'N'), 2.1, 'inferred'),
    item('server-rack-n-2', 'server', 'serverRack', 'Server racks', facing(1060, 309, 1076.5, 317, 'N'), 2.1, 'inferred'),
    item('server-rack-s', 'server', 'serverRack', 'Server racks', facing(1044, 333.5, 1060.5, 340, 'N'), 2.1, 'inferred'),
    item('server-rack-s-2', 'server', 'serverRack', 'Server racks', facing(1060.5, 333.5, 1077, 340, 'N'), 2.1, 'inferred'),
    item('server-rack-e', 'server', 'serverRack', 'Server racks on the east wall', facing(1104, 293, 1112, 306.5, 'W'), 2.1, 'inferred'),
    item('server-rack-e-2', 'server', 'serverRack', 'Server racks on the east wall', facing(1104, 306.5, 1112, 320, 'W'), 2.1, 'inferred'),
    item('server-desk', 'server', 'monitorDesk', 'Terminal desk', facing(1022, 288.5, 1037, 296, 'S'), 1.2, 'inferred'),

    // Weapons store and the closet beside it.
    item('weapons-rifles', 'weapons', 'wallRack', 'Rifle rack on the west wall', facing(886.5, 352, 890, 396, 'E'), 1.45, 'inferred', onWall),
    item('weapons-rifles-b', 'weapons', 'wallRack', 'Rifle rack on the west wall', facing(886.5, 402, 890, 430, 'E'), 1.45, 'low', onWall),
    item('weapons-bench', 'weapons', 'moneyTable', 'Weapon bench', facing(916, 420, 928, 434, 'N'), .95, 'inferred', { variant: 2 }),
    item('weapons-cases', 'weapons', 'boxStack', 'Stacked cases', facing(895, 422.1, 912, 433.9, 'N'), .9, 'traced'),
    item('closet-crate', 'closet', 'crate', 'Stores', facing(922.6, 382.6, 934.4, 394.4, 'N'), .9, 'inferred'),

    // Camera room.
    item('cctv-island', 'cctv', 'consoleIsland', 'Surveillance console', facing(971, 386, 980, 426, 'N'), 1.25, 'traced', { replaces: ['tiled-island'] }),
    item('cctv-return', 'cctv', 'counter', 'Console return', facing(980.5, 418, 988, 425, 'N'), 1.0, 'traced'),
    item('cctv-wall', 'cctv', 'monitorWall', 'Wall of camera screens', facing(1011, 379, 1015, 422, 'W'), 1.75, 'inferred', onWall),
    item('cctv-unit', 'cctv', 'cabinet', 'Equipment cabinet', facing(973.47, 346.5, 978.53, 365, 'W'), 1.2, 'inferred'),
    item('cctv-black', 'cctv', 'cabinet', 'Black cabinet on the west wall', facing(946, 418, 951, 437, 'E'), 1.6, 'traced', { color: '#202428' }),

    // Security checkpoint: the baggage scanner and the guard's desk.
    item('checkpoint-scanner', 'checkpoint', 'kiosk', 'Baggage scanner', facing(1024.5, 386, 1035.5, 402.5, 'W'), 1.4, 'inferred', { variant: 4 }),
    item('checkpoint-desk', 'checkpoint', 'monitorDesk', 'Security desk', facing(1046.94, 374, 1055.56, 389, 'W'), 1.2, 'inferred'),
    item('checkpoint-bin', 'checkpoint', 'kiosk', 'White cabinet', facing(1056, 432, 1064, 445, 'W'), 1.1, 'low', { variant: 3 }),

    // Vault: the trolley table, the long counter and loose chips on the floor.
    item('vault-trolley', 'vault', 'moneyTable', 'Vault trolley', facing(1083, 385.5, 1102, 395.5, 'S'), 1.0, 'inferred', { variant: 3 }),
    item('vault-counter', 'vault', 'counter', 'Long counter', facing(1083, 378.5, 1113, 385, 'S'), 1.05, 'traced'),
    item('vault-white', 'vault', 'kiosk', 'White unit beside the trolley', facing(1103.5, 385.5, 1115, 395.5, 'S'), 1.0, 'low', { variant: 3 }),
    item('vault-table', 'vault', 'counter', 'Pale table', facing(1105.09, 363, 1112.91, 375, 'W'), .95, 'low'),
    item('vault-chips', 'vault', 'litter', 'Scattered chips and coins', facing(1081, 397, 1111, 418, 'S'), .06, 'traced', { variant: 0 }),
    item('inner-bags', 'innerVault', 'litter', 'Red money bags', facing(1152, 408, 1173, 415, 'N'), .32, 'inferred', { variant: 1 }),
    item('checkpoint-scatter', 'checkpoint', 'litter', 'Scattered papers and chips', facing(1023.5, 404, 1038, 413, 'S'), .06, 'traced', { variant: 0 }),
    item('vault-crate', 'vault', 'crate', 'Small crate', facing(1121, 349, 1128, 355.5, 'S'), .6, 'traced'),

    // Inner vault: the gold, the cash and the deposit boxes.
    item('inner-gold', 'innerVault', 'moneyTable', 'Table of gold and notes', facing(1171, 377, 1205, 390, 'N'), 1.0, 'traced', { variant: 1 }),
    item('inner-table-a', 'innerVault', 'moneyTable', 'Cash table', facing(1163.5, 349, 1177, 358.5, 'S'), .95, 'traced'),
    item('inner-table-b', 'innerVault', 'moneyTable', 'Cash table', facing(1186, 350, 1196.5, 359, 'S'), .95, 'traced'),
    item('inner-pallet', 'innerVault', 'moneyTable', 'Pallet of gold bars', facing(1205, 351, 1219, 366, 'W'), .8, 'inferred', { variant: 4 }),
    item('inner-boxes-nw', 'innerVault', 'depositWall', 'Deposit boxes', facing(1147, 346.5, 1162, 350.5, 'S'), 2.2, 'inferred'),
    item('inner-boxes-ne', 'innerVault', 'depositWall', 'Deposit boxes', facing(1198, 346.5, 1219, 350.5, 'S'), 2.2, 'inferred'),
    item('inner-boxes-s', 'innerVault', 'depositWall', 'Deposit boxes', facing(1188, 412.5, 1219, 416.5, 'N'), 2.2, 'inferred'),

    // Service rooms under the cage.
    item('vent-generator', 'ventHall', 'generator', 'Generator set', facing(1046.29, 492.5, 1055.71, 505, 'S'), 1.3, 'inferred'),
    item('vent-boxes', 'ventHall', 'boxStack', 'Stacked boxes', facing(1007, 466.6, 1022, 478.4, 'S'), 1.2, 'inferred'),
    item('storage-crates', 'storage', 'crateStack', 'Crates', facing(976, 467.12, 999, 482.88, 'S'), 1.4, 'traced'),
    item('tunnel-crate', 'tunnel', 'crate', 'Crate at the corner', facing(1095.5, 485.6, 1104.5, 497.4, 'W'), .9, 'traced', { replaces: ['corner-bin'] }),

    // Flights up to the ground floor, drawn as steps on the sheet.
    item('up-lockers', 'lockerStairs', 'stairFlight', 'Stairs up from the lockers', facing(1043, 222, 1097, 236, 'E'), 4.5, 'traced', { variant: 3, unscaled: true }),
    item('up-green', 'greenStairs', 'stairFlight', 'Green stairs up', facing(857, 267, 898, 284, 'E'), 4.5, 'traced', { variant: 3, unscaled: true }),
    item('up-yellow', 'stairHall', 'stairFlight', 'Yellow stairs up', facing(1096, 506, 1137, 523, 'E'), 4.5, 'traced', { variant: 3, unscaled: true }),
    item('up-east', 'eastRoom', 'stairFlight', 'East stairs up', facing(1214, 440, 1240, 507, 'S'), 4.5, 'inferred', { variant: 3, unscaled: true }),

    item('green-bench', 'greenStairs', 'bench', 'Dark bench', facing(909.16, 334.77, 932.84, 340.23, 'N'), .5, 'traced'),
    item('green-cabinet', 'greenStairs', 'cabinet', 'Small cabinet', facing(856, 334.97, 870, 340.03, 'N'), .9, 'traced'),
  ],
  textiles: [
    textile('tarp-vent', 'ventHall', 'tarp', 'Dust sheet', [[971, 492], [1002, 493], [1001, 508], [972, 506]], 'traced', '#8a877c'),
    textile('tarp-tunnel-a', 'tunnel', 'tarp', 'Dust sheet', [[1100, 445], [1118, 443], [1122, 474], [1102, 476]], 'traced', '#8a877c'),
    textile('tarp-tunnel-b', 'tunnel', 'tarp', 'Dust sheet', [[1107, 549], [1138, 551], [1139, 565], [1108, 567]], 'traced', '#8a877c'),
    textile('tarp-tunnel-c', 'tunnel', 'tarp', 'Dust sheet', [[1156, 438], [1168, 440], [1167, 453], [1156, 452]], 'inferred', '#8a877c'),
    textile('tarp-east', 'eastRoom', 'tarp', 'Dust sheet', [[1174, 438], [1186, 437], [1187, 452], [1175, 453]], 'inferred', '#8a877c'),
    textile('vault-mat', 'vault', 'rubber', 'Floor mat', box(1088, 397, 1112, 414), 'low', '#2c2e2c'),
    textile('checkpoint-mat', 'checkpoint', 'rubber', 'Scanner mat', box(1024, 404, 1042, 430), 'low', '#2c2e2c'),
  ],
  lights: [
    pool(925, 262, WARM, .7, 4), pool(975, 265, WHITE, .85, 5), pool(975, 320, WHITE, .75, 4.5), pool(1040, 260, COOL, .85, 5),
    pool(1090, 260, COOL, .8, 5), pool(1070, 228, WARM, .6, 4), pool(1032, 318, COOL, .8, 4.5), pool(1092, 318, COOL, .75, 4.5),
    pool(915, 365, WHITE, .75, 4), pool(915, 420, WHITE, .75, 4.5), pool(978, 375, COOL, .85, 5), pool(978, 435, COOL, .7, 4.5),
    pool(1046, 375, WHITE, .85, 5), pool(1046, 435, WHITE, .75, 4.5), pool(1110, 385, CREAM, .85, 5), pool(1182, 368, WARM, .85, 5),
    pool(1182, 405, WARM, .7, 4), pool(960, 505, WARM, .75, 4.5), pool(1030, 480, WARM, .75, 4.5), pool(1105, 515, WARM, .7, 4.5),
    pool(1130, 445, COOL, .7, 4.5), pool(1155, 515, WARM, .65, 4.5), pool(1085, 550, COOL, .65, 4.5), pool(1205, 440, WARM, .7, 4.5),
    pool(1225, 490, WARM, .6, 4), pool(875, 320, WARM, .65, 4.5), pool(920, 320, WARM, .6, 4),
  ],
  stairwells: [],
  // Lines the published map carries along the edges of objects the sheet draws here.
  phantomWalls: [
    { prop: 'checkpoint-scanner', a: [1036, 384], b: [1036, 403] },
    { prop: 'checkpoint-scanner', a: [1024, 383], b: [1024, 402] },
    { prop: 'checkpoint-scanner', a: [1022, 385.5], b: [1038, 385.5] },
    { prop: 'server-rack-n', a: [1043, 312.9], b: [1076, 313] },
    { prop: 'server-rack-s', a: [1043, 340], b: [1077, 339.9] },
    { prop: 'vault-chips', a: [1100, 399], b: [1117, 399] },
    { prop: 'vault-white', a: [1104.2, 389.9], b: [1114.9, 388.5] },
    { prop: 'vault-table', a: [1102.1, 369], b: [1116, 369] },
    { prop: 'vault-table', a: [1110, 361], b: [1110, 376] },
  ],
  floorScale: 1.01,
};
