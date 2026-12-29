/**
 * Lair basement, traced on the 1600x900 sheet 1: laboratories, filtration, the rocket
 * room, warehouse and the boat dock. Floor tints are kept well above the sheet's values
 * so the dark rooms stay readable. Room names follow ui/src/lib/roomLabelData.ts; the
 * dock and the east canal carry no published name.
 */
import { PHANTOM_STAIRS_B, STAIRS_B } from './stairs.ts';
import type { FloorPack } from '../../pack.ts';
import { angled, box, COOL, facing, hung, item, onWall, pool, roomSet, stain, TEAL, textile, WARM, WHITE } from './shared.ts';

const DARK_FLOOR = '#75828c', LAB = '#a3b6c3', CONCRETE = '#8b969d', WALL = '#76838e', LAB_WALL = '#9fb1bd';

const set = roomSet({
  // Outdoor and tunnel ground inside the plan, listed first so the rooms paint over it.
  northTunnel: { outline: [[920, 315], [942, 315], [942, 375], [958, 375], [958, 401], [940, 401], [940, 390], [920, 390]], floor: ['concrete', '#66757a', .55], wall: ['block', '#6c7377'] },
  southScrub: { outline: box(985, 598, 1016, 618), floor: ['grass', '#63704f', .5], wall: ['block', '#6c7377'] },
  southTunnel: { outline: [[987, 620], [1012, 620], [1012, 636], [1000, 636], [1000, 722], [987, 722]], floor: ['metal', '#737c83', .45], wall: ['block', '#6c7377'] },
  gardenRock: { outline: box(1122, 562, 1180, 590), floor: ['asphalt', '#747b76', .65], wall: ['block', '#6c7377'] },
  gardenGreen: { outline: box(1180, 562, 1214, 616), floor: ['grass', '#58684a', .5], wall: ['block', '#6c7377'] },
  eastLedge: { outline: box(1104, 495, 1121, 590), floor: ['concrete', '#8a8e88', .5], wall: ['block', '#6c7377'] },
  filtration: { outline: [[846, 423], [901, 423], [901, 450], [884, 450], [884, 470], [846, 470]], floor: ['concrete', DARK_FLOOR, .35], wall: ['block', WALL] },
  filtrationStair: { outline: box(846, 399, 881, 420), floor: ['metal', '#5d6870', .4], wall: ['metal', '#66747f'] },
  poolBay: { outline: box(884, 401, 916, 419), floor: ['tile', '#7fb6cf', .2], wall: ['tile', '#9fc6d6'] },
  eastStore: { outline: box(904, 422, 938, 449), floor: ['concrete', DARK_FLOOR, .3], wall: ['block', WALL] },
  labExit: { outline: box(885, 454, 937, 468), floor: ['concrete', DARK_FLOOR, .3], wall: ['metal', '#66747f'] },
  northHall: { outline: [[941, 403], [978, 403], [978, 465], [956, 465], [956, 451], [941, 451]], floor: ['concrete', CONCRETE, .25], wall: ['block', WALL] },
  gallery: { outline: box(981, 403, 1082, 432), floor: ['concrete', CONCRETE, .25], wall: ['block', WALL] },
  electrical: { outline: box(981, 436, 1017, 462), floor: ['concrete', DARK_FLOOR, .3], wall: ['metal', '#66747f'] },
  pumpRoom: { outline: [[1020, 436], [1053, 436], [1053, 468], [1036, 468], [1036, 463], [1020, 463]], floor: ['concrete', DARK_FLOOR, .3], wall: ['block', WALL] },
  barrels: { outline: box(1057, 436, 1083, 468), floor: ['concrete', DARK_FLOOR, .4], wall: ['block', WALL] },
  labSupport: { outline: box(865, 473, 913, 526), floor: ['tile', LAB, .25], wall: ['tile', LAB_WALL] },
  lab: { outline: box(917, 473, 977, 526), floor: ['tile', LAB, .25], wall: ['tile', LAB_WALL] },
  lockers: { outline: box(982, 468, 1034, 508), floor: ['tile', '#93a7b5', .25], wall: ['panel', '#6f8291'] },
  serviceHall: { outline: box(982, 512, 1034, 526), floor: ['metal', '#6c767e', .35], wall: ['metal', '#66747f'] },
  stock: { outline: box(864, 531, 913, 549), floor: ['concrete', DARK_FLOOR, .4], wall: ['block', WALL] },
  lowerStair: { outline: box(851, 553, 899, 598), floor: ['concrete', '#647079', .45], wall: ['block', '#69757f'] },
  toxin: { outline: box(919, 531, 977, 563), floor: ['tile', '#98adbc', .3], wall: ['tile', LAB_WALL] },
  rocket: { outline: box(982, 531, 1019, 562), floor: ['metal', '#727d86', .35], wall: ['metal', '#5f6c77'] },
  yellowStairs: { outline: [[1024, 531], [1034, 531], [1034, 586], [1006, 586], [1006, 575], [1024, 575]], floor: ['metal', '#687078', .4], wall: ['metal', '#8a8a4c'] },
  warehouseHall: { outline: box(1038, 473, 1054, 562), floor: ['concrete', CONCRETE, .35], wall: ['block', WALL] },
  warehouse: { outline: [[1057, 473], [1097, 473], [1097, 589], [1080, 589], [1080, 562], [1057, 562]], floor: ['concrete', CONCRETE, .4], wall: ['metal', '#647380'] },
  dockStore: { outline: box(1155, 413, 1212, 495), floor: ['concrete', '#a0a49f', .3], wall: ['block', '#8c9294'] },
  dock: { outline: box(1121, 500, 1214, 559), floor: ['concrete', '#959b99', .45], wall: ['block', '#8c9294'] },
  canal: { outline: box(1217, 405, 1265, 635), floor: ['concrete', '#8f9696', .45], wall: ['block', '#8c9294'] },
});

export const floorB: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/lair-1.jpg', size: [1600, 900],
    sha256: '09567326904564a5cc410b6fa147cc73961aca2ee13a244bb6e22ba16dbb4f7b' },
  ...set,
  stains: [
    stain(890, 511, 10, 8, .25), stain(960, 515, 9, 7, .2), stain(1070, 546, 14, 9, .25), stain(876, 571, 12, 10, .25),
    stain(1002, 556, 12, 6, .25), stain(1176, 551, 24, 6, .2),
  ],
  props: [
    // Filtration: the pump unit and three white tanks.
    item('filter-pump', 'filtration', 'generator', 'White pump unit', facing(850.2, 435, 856, 446, 'N'), 1.2, 'traced',
      { variant: 1, replaces: ['small-blue-fixture'] }),
    item('filter-tank-a', 'filtration', 'filterTank', 'White filtration tank', facing(856.4, 436, 862.8, 449.5, 'N'), 1.4, 'traced',
      { replaces: ['long-blue-fixture'] }),
    item('filter-tank-b', 'filtration', 'filterTank', 'White filtration tank', facing(856.4, 453.5, 862.8, 467.5, 'N'), 1.4, 'traced'),
    item('filter-tank-c', 'filtration', 'filterTank', 'White filtration tank', facing(874.6, 452.6, 880.8, 467.5, 'N'), 1.4, 'traced'),
    item('filter-pipes', 'filtration', 'pipeRun', 'Wall pipes (dressing)', facing(844.4, 427, 845.9, 465.5, 'E'), 1.9, 'low', onWall),

    // North gallery: low sacks along the south wall and a cabinet.
    item('gallery-sacks-a', 'gallery', 'pallet', 'Low dark heap', facing(988, 427.6, 996, 431.8, 'N'), .5, 'inferred', { variant: 2 }),
    item('gallery-sacks-b', 'gallery', 'pallet', 'Low dark heap', facing(1002, 427.6, 1011, 431.8, 'N'), .5, 'inferred', { variant: 2 }),
    item('gallery-sacks-c', 'gallery', 'pallet', 'Low dark heap', facing(1017, 427.6, 1025, 431.8, 'N'), .5, 'inferred', { variant: 2 }),
    item('gallery-locker', 'gallery', 'locker', 'Dark upright unit', facing(1072.8, 419.5, 1075.6, 431, 'W'), 1.9, 'traced', { variant: 1 }),

    // Electrical and the pump room.
    item('switchgear', 'electrical', 'switchgear', 'Electrical cabinets', facing(982.5, 440.5, 998.8, 450, 'S'), 1.8, 'traced'),
    item('pump-pipes', 'pumpRoom', 'pipeRun', 'Pipes along the east side', facing(1050.1, 438.5, 1052, 466, 'W'), 1.2, 'inferred', { variant: 1 }),

    // Barrels.
    item('drums-north', 'barrels', 'yellowDrums', 'Yellow drums', facing(1071.5, 439, 1080.3, 451, 'W'), 1, 'inferred'),
    item('drums-south', 'barrels', 'yellowDrums', 'Yellow drums', facing(1069.5, 456.5, 1080, 466.5, 'W'), 1, 'inferred'),

    // Lab Support: a work table with four reclining chairs round it, and a console.
    item('chair-nw', 'labSupport', 'recliner', 'Reclining lab chair', facing(884, 481, 888.6, 493.6, 'S'), 1.15, 'traced'),
    item('chair-ne', 'labSupport', 'recliner', 'Reclining lab chair', facing(890.2, 481, 894.8, 493.6, 'S'), 1.15, 'traced'),
    item('chair-sw', 'labSupport', 'recliner', 'Reclining lab chair', facing(884, 502.5, 888.6, 513.9, 'N'), 1.15, 'traced'),
    item('chair-se', 'labSupport', 'recliner', 'Reclining lab chair', facing(890.2, 502.5, 894.8, 513.9, 'N'), 1.15, 'traced'),
    item('support-console', 'labSupport', 'console', 'Console on the west wall', facing(866.2, 490.8, 875.8, 503, 'E'), 1.3, 'inferred'),
    item('support-lamp', 'labSupport', 'ceilingLamp', 'Fluorescent fitting', facing(901, 487, 903, 493, 'E'), 2.6, 'low', { ...hung, variant: 1 }),

    // Lab: benches in two islands, the north counter and the fume cupboard.
    // The islands are unscaled: moved outward by floorScale they lie across aisles players use,
    // while on the sheet outline they mostly do not.
    item('lab-west-shelf', 'lab', 'labBench', 'Bottle shelf of the west island', facing(929.3, 485, 932.5, 504, 'W'), 1.5, 'traced', { variant: 2, unscaled: true }),
    item('lab-west-bench', 'lab', 'labBench', 'West island bench', facing(932.5, 485.5, 942.5, 503.6, 'E'), 1.4, 'traced', { unscaled: true }),
    item('lab-gas-bench', 'lab', 'labBench', 'Bench with white cylinders', facing(951.8, 486, 960.6, 503.5, 'E'), 1.4, 'traced', { variant: 1, unscaled: true }),
    item('lab-bank-east', 'lab', 'labBench', 'Dark shelf bank', facing(960.9, 485, 965.9, 504, 'W'), 1.5, 'traced',
      { variant: 2, replaces: ['dark-north-bank'], unscaled: true }),
    item('lab-stool', 'lab', 'stool', 'Pale stool', facing(930.5, 504.5, 933.1, 507.1, 'N'), .65, 'inferred', { variant: 2 }),
    item('lab-bin', 'lab', 'trashBin', 'Black square item', facing(953.6, 504.2, 957.4, 509.4, 'N'), .9, 'inferred', { variant: 0 }),
    item('lab-fume-hood', 'lab', 'fumeHood', 'Dark block in the south-west corner', facing(918.2, 514, 932.2, 523.5, 'N'), 1.8, 'inferred'),
    item('lab-fridge', 'lab', 'fridge', 'Pale unit on the east wall', facing(972, 515.5, 975.8, 524, 'W'), 1.8, 'inferred'),
    item('lab-lamp', 'lab', 'ceilingLamp', 'Fluorescent fitting (dressing)', facing(918.5, 477, 920.5, 483, 'E'), 2.6, 'low', { ...hung, variant: 1 }),

    // Lockers.
    item('locker-row-north', 'lockers', 'locker', 'Free-standing locker row', facing(993.6, 468.8, 996.4, 481, 'W'), 1.8, 'traced', { variant: 0 }),
    item('locker-row-south', 'lockers', 'locker', 'Free-standing locker row', facing(993.6, 495, 996.4, 506.4, 'W'), 1.8, 'traced', { variant: 0 }),
    item('locker-island', 'lockers', 'table', 'Central bench with gear', facing(1005.5, 482, 1016, 488, 'E'), 1.05, 'traced', { variant: 1 }),
    item('lockers-east-a', 'lockers', 'locker', 'Lockers on the east wall', facing(1029.6, 469, 1032.4, 480.8, 'W'), 1.9, 'inferred', { variant: 0 }),
    item('lockers-east-b', 'lockers', 'locker', 'Lockers on the east wall', facing(1029.6, 481.6, 1032.4, 493.4, 'W'), 1.9, 'inferred', { variant: 0 }),
    item('lockers-east-c', 'lockers', 'locker', 'Lockers on the east wall', facing(1029.6, 494.2, 1032.4, 506.2, 'W'), 1.9, 'inferred', { variant: 0 }),

    // Service Hallway.
    item('service-pipes', 'serviceHall', 'pipeRun', 'Low pipe along the south side', facing(986, 521.6, 1024, 523.6, 'N'), .45, 'traced', { variant: 0 }),

    // Stock Room.
    item('stock-shelf-west', 'stock', 'openShelving', 'Shelving on the west wall', facing(865, 531.5, 869, 548, 'E'), 1.8, 'traced', { variant: 0 }),
    item('stock-boxes', 'stock', 'boxStack', 'Small items on the north wall', facing(871, 531.8, 881, 536, 'S'), .7, 'inferred'),
    item('stock-drum', 'stock', 'barrel', 'Blue drum', facing(880.4, 543.4, 884.6, 547.6, 'S'), .95, 'traced', { variant: 0 }),
    item('stock-canisters', 'stock', 'canisters', 'Jars and cans', facing(886, 540, 897, 547.5, 'S'), .65, 'traced'),
    item('stock-crate', 'stock', 'crate', 'Item in the north-east corner', facing(907.6, 532, 912, 536.6, 'W'), .7, 'low', { variant: 2 }),
    item('lower-generator', 'lowerStair', 'generator', 'Dark unit with a red light', facing(862, 564.5, 867.2, 576, 'S'), 1.1, 'inferred', { variant: 1 }),

    // Toxin.
    item('toxin-rig', 'toxin', 'toxinRig', 'Toxin apparatus', facing(942.2, 546.5, 950, 561.8, 'N'), 1.5, 'traced'),
    item('toxin-bench-west', 'toxin', 'labBench', 'Bench on the south wall', facing(920.5, 557.8, 935, 562.4, 'N'), 1.3, 'inferred'),
    item('toxin-bench-east', 'toxin', 'labBench', 'Bench on the south wall', facing(958.5, 557.8, 975, 562.4, 'N'), 1.3, 'inferred'),
    item('toxin-cabinet', 'toxin', 'cabinet', 'Small dark equipment', facing(954.6, 534.2, 957.4, 544, 'E'), 1.1, 'inferred', { variant: 1 }),
    item('toxin-lamp', 'toxin', 'ceilingLamp', 'Fluorescent fitting (dressing)', facing(922, 540, 924, 546, 'E'), 2.6, 'low', { ...hung, variant: 1 }),

    // Rocket Room.
    // It stands nose up in the game (stated by the user); the sheet shows it from above.
    item('rocket', 'rocket', 'rocket', 'Rocket standing on its launch table', facing(993.5, 542.4, 1007.5, 552.6, 'E'), 2.8, 'inferred'),
    item('rocket-chest', 'rocket', 'toolChest', 'Red chest on the south wall', facing(993.6, 558.6, 1001, 561.4, 'N'), 1.1, 'traced', { variant: 0 }),
    item('rocket-drum', 'rocket', 'barrel', 'Round item by the east wall', facing(1012.4, 553.8, 1016.8, 558.2, 'W'), .9, 'inferred', { variant: 2 }),
    item('rocket-extinguisher', 'rocket', 'extinguisher', 'Red mark on the north wall', facing(998.6, 531.8, 1001.4, 534.6, 'S'), .65, 'inferred'),

    // Warehouse and its west corridor.
    item('ware-chest-north', 'warehouseHall', 'toolChest', 'Red cabinet by the partition', facing(1050, 508.6, 1053, 516.6, 'W'), 1.2, 'traced', { variant: 0 }),
    item('ware-chest-south', 'warehouseHall', 'toolChest', 'Red cabinet by the partition', facing(1050, 517, 1053, 525, 'W'), 1.2, 'traced', { variant: 0 }),
    item('ware-hall-case', 'warehouseHall', 'crate', 'Pale box at the south end', facing(1044, 555.6, 1051, 561, 'N'), .7, 'traced', { variant: 2 }),
    item('machine-pit', 'warehouse', 'machinePit', 'Machine in a framed pit', facing(1057.6, 520.2, 1084, 535.4, 'E'), 1.2, 'traced'),
    item('ware-teal-box', 'warehouse', 'cargo', 'Teal box', facing(1057.4, 500.5, 1064, 512.5, 'E'), 1.1, 'traced', { variant: 2 }),
    item('ware-bench-north', 'warehouse', 'workbench', 'Bench on the north wall', facing(1058.5, 473.9, 1073, 478.7, 'S'), 1.8, 'inferred', { variant: 1 }),
    item('ware-bench-south', 'warehouse', 'workbench', 'Bench on the south wall', facing(1060, 556.2, 1078, 561, 'N'), 1.2, 'traced', { variant: 2 }),
    item('ware-post', 'warehouse', 'dockLight', 'Small light by the east wall', facing(1089.6, 546.4, 1093, 549.8, 'S'), .5, 'traced'),

    // Dock store (upper annex room).
    item('store-container-west', 'dockStore', 'cargo', 'Blue container', facing(1159.6, 436, 1169.3, 466.5, 'S'), 1.8, 'traced', { variant: 0 }),
    item('store-container-east', 'dockStore', 'cargo', 'Blue container', facing(1169.9, 436, 1179.6, 466.5, 'S'), 1.8, 'traced', { variant: 0 }),
    item('store-case-west', 'dockStore', 'crate', 'White case', facing(1159, 485.6, 1166, 490.8, 'N'), .7, 'traced', { variant: 2 }),
    item('store-case-east', 'dockStore', 'crate', 'White case', facing(1182, 490, 1189, 494.6, 'N'), .7, 'traced', { variant: 2 }),
    item('store-drum-a', 'dockStore', 'yellowDrums', 'Yellow item on the east wall', facing(1200.5, 471, 1206.1, 478, 'W'), 1, 'inferred'),
    item('store-drum-b', 'dockStore', 'barrel', 'Drum on the east wall', facing(1201.5, 485.6, 1205.7, 489.8, 'W'), .95, 'inferred', { variant: 2 }),

    // Dock: two inflatable boats in the slip, blue freight on the quays.
    item('boat-west', 'dock', 'rib', 'Inflatable boat', facing(1143.6, 523.8, 1166.4, 535.2, 'W'), .9, 'traced'),
    item('boat-east', 'dock', 'rib', 'Inflatable boat', facing(1181.1, 524.4, 1203.9, 535.8, 'W'), .9, 'traced'),
    item('dock-container-slip', 'dock', 'cargo', 'Blue container', facing(1119.9, 522.5, 1139.9, 536, 'W'), 1.5, 'traced', { variant: 0 }),
    item('dock-container-south', 'dock', 'cargo', 'Blue container', facing(1164.9, 537.3, 1192, 545, 'E'), 1.3, 'traced', { variant: 0 }),
    item('dock-stack-north', 'dock', 'cargo', 'Blue boxes', facing(1157, 510, 1167, 522, 'S'), 1.2, 'traced', { variant: 0 }),
    item('dock-case-west', 'dock', 'cargo', 'Small blue box', facing(1121.6, 503, 1127.2, 509.6, 'E'), .8, 'traced', { variant: 0 }),
    item('dock-crate', 'dock', 'crate', 'Dark case by the south wall', facing(1198.4, 552.4, 1205.4, 557, 'N'), .7, 'traced', { variant: 1 }),
    item('dock-light-a', 'dock', 'dockLight', 'Teal slip light', facing(1139.3, 531.4, 1143.3, 535.4, 'S'), .5, 'traced'),
    item('dock-light-b', 'dock', 'dockLight', 'Teal slip light', facing(1170.6, 531.4, 1174.6, 535.4, 'S'), .5, 'traced'),
    item('dock-light-c', 'dock', 'dockLight', 'Teal slip light', facing(1202.3, 530.6, 1206.3, 534.6, 'S'), .5, 'traced'),

    // East canal: another boat, quay lights and a rock fall.
    item('canal-boat', 'canal', 'rib', 'Moored boat', facing(1224.7, 532, 1233.5, 557.4, 'N'), .8, 'traced'),
    ...[[1245.7, 412.5], [1246.2, 451.3], [1246.2, 490], [1246.4, 527.6], [1246.4, 606]].map(([x, y], i) => item(`quay-east-light-${i + 1}`, 'canal', 'dockLight', 'Teal quay light',
      facing(x - 2, y - 2, x + 2, y + 2, 'W'), .5, 'traced')),
    ...[[1224.4, 460], [1224.8, 508.5], [1225, 562]].map(([x, y], i) => item(`quay-west-light-${i + 1}`, 'canal', 'dockLight', 'Teal quay light',
      facing(x - 2, y - 2, x + 2, y + 2, 'E'), .5, 'traced')),
    item('canal-rockfall', 'canal', 'rubble', 'Rock fall across the channel', angled(1244.5, 564, .65, .76, 10, 28), .6, 'traced'),
    item('canal-drum', 'canal', 'barrel', 'Small blue item on the east quay', facing(1259.9, 493.4, 1264.1, 497.6, 'W'), .95, 'inferred', { variant: 0 }),
    item('canal-bush-a', 'canal', 'plant', 'Overgrowth', facing(1222.4, 596, 1228, 601.6, 'S'), .9, 'traced'),
    item('canal-bush-b', 'canal', 'plant', 'Overgrowth', facing(1228.4, 606, 1234, 611.6, 'S'), 1.1, 'traced'),
    item('canal-bush-c', 'canal', 'plant', 'Overgrowth', facing(1222.4, 620, 1228, 625.6, 'S'), .8, 'traced'),
  ],
  textiles: [
    // Flat: the sheet shows dark shapes here, but saved players walk across them.
    textile('support-panel', 'labSupport', 'plain', 'Dark floor panel between the chairs', box(877, 493.2, 900, 502.4), 'traced', '#2c343c'),
    textile('lab-north-panel', 'lab', 'plain', 'Dark floor panel on the north side', box(937.5, 473.6, 951.5, 479.6), 'traced', '#39434c'),
    { ...textile('lab-middle-strip', 'lab', 'plain', 'Dark floor strip between the islands', box(946.1, 485, 950.2, 504), 'traced', '#39434c'), unscaled: true },
    textile('barrels-tarp', 'barrels', 'tarp', 'Blue sheet down the middle', [[1064.5, 437], [1071, 437], [1071, 466], [1059, 466], [1059, 457], [1064.5, 457]], 'traced', '#2f63b0'),
    textile('lockers-mat', 'lockers', 'plain', 'Dark floor along the lockers', box(1018.5, 468.6, 1027.6, 507), 'traced', '#4d5861'),
    textile('toxin-strip', 'toxin', 'plain', 'Yellow-green floor strip', box(952.4, 532, 954, 562.6), 'traced', '#8f944e'),
    textile('dock-water', 'dock', 'plain', 'Slip water', box(1139, 521, 1206, 536.5), 'traced', '#0d3a3c'),
    textile('canal-water', 'canal', 'plain', 'Canal water', box(1226.4, 408, 1247.6, 634), 'traced', '#0a2a2e'),
    textile('store-pad', 'dockStore', 'plain', 'Raised grey pad', box(1155, 424, 1193.5, 477), 'traced', '#767e82'),
  ],
  lights: [
    pool(879, 435, WARM, 1.2, 5), pool(857, 455, COOL, 1.1, 4), pool(868, 410, COOL, .8, 4), pool(900, 410, TEAL, .7, 4),
    pool(920, 436, COOL, .8, 4), pool(903, 461, WARM, .9, 4), pool(960, 425, COOL, .8, 5), pool(960, 456, COOL, .7, 4),
    pool(1000, 417, COOL, .9, 6), pool(1050, 417, COOL, .9, 6), pool(995, 448, COOL, 1, 5), pool(1030, 450, WARM, 1.1, 5),
    pool(1068, 450, WARM, .9, 4), pool(882, 490, WHITE, 1, 5), pool(897, 508, WHITE, .9, 4), pool(933, 492, WHITE, 1, 5),
    pool(962, 492, WHITE, 1, 5), pool(942, 516, WHITE, .9, 5), pool(1002, 488, COOL, 1.1, 6), pool(1025, 488, COOL, .8, 4),
    pool(996, 517, WARM, .9, 4), pool(1010, 517, WARM, .9, 4), pool(888, 537, WARM, 1.2, 5), pool(875, 570, COOL, .8, 5),
    pool(928, 547, COOL, 1, 5), pool(967, 547, COOL, 1, 5), pool(946, 555, WARM, .7, 3), pool(1001, 544, WARM, 1.1, 5),
    pool(1028, 560, WARM, .7, 4), pool(1045, 515, WARM, 1, 4), pool(1072, 497, WARM, 1.2, 6), pool(1071, 527, TEAL, 1, 5),
    pool(1071, 546, WARM, 1.1, 6), pool(1185, 452, COOL, .9, 8), pool(1145, 512, COOL, .8, 6), pool(1180, 550, COOL, .8, 6),
    pool(1160, 531, TEAL, .9, 5), pool(1192, 531, TEAL, .9, 5), pool(1228, 464, TEAL, .9, 6), pool(1228, 513, TEAL, .9, 6),
    pool(1228, 562, TEAL, .9, 6), pool(1246, 416, TEAL, .8, 6), pool(1256, 540, COOL, .6, 7),
  ],
  stairwells: STAIRS_B,
  phantomStairs: PHANTOM_STAIRS_B,
  floorScale: 1.015,
  // Rooms the published footprint leaves out: the dock store, the boat dock and the canal.
  extraFloor: [box(1155, 413, 1212, 495), box(1121, 500, 1217, 559), box(1217, 405, 1265, 635), set.rooms.eastLedge!],
  phantomWalls: [],
};
