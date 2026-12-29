/**
 * Kafe Dostoyevsky 1F, traced on the 1600x900 sheet 1. Room names follow the repo's
 * room labels (RainbowReplays, see src/lib/roomLabelData.ts). Where saved tracks cross a
 * dark patch at floor height it is drawn as a mat, not as furniture.
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, pool, textile } from './shared.ts';
import { STAIRS_1F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  smallBakery: box(911, 451, 959, 481),
  bakery: [[911, 483], [959, 483], [959, 547], [931, 547], [931, 576], [911, 576]],
  prep: box(933, 549, 989, 576),
  cookingStorage: box(989, 549, 1017, 576),
  kitchenCooking: box(961, 487, 1017, 548),
  kitchenService: [[1019, 499], [1085, 499], [1085, 535], [1050, 535], [1050, 576], [1019, 576]],
  freezer: box(1051, 537, 1085, 576),
  bakeryCorridor: [[961, 463], [1035, 463], [1035, 497], [1019, 497], [1019, 485], [961, 485]],
  redStairs: box(961, 425, 987, 463),
  coat: box(989, 425, 1017, 461),
  reception: box(1019, 425, 1067, 461),
  northStairs: box(1069, 425, 1103, 447),
  dining: [[1036, 463], [1069, 463], [1069, 447], [1104, 447], [1104, 497], [1036, 497]],
  restaurant: box(1105, 425, 1135, 485),
  vip: box(1105, 488, 1135, 547),
  vipCorridor: box(1087, 499, 1104, 549),
  whiteStairs: box(1087, 549, 1135, 594),
};

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 1, image: '/blueprints/kafe-1.jpg', size: [1600, 900],
    sha256: '9f39f521ab15320826bc76cae13e73d645a84a5b6eab4ebc0963a482f81e7040' },
  rooms,
  regions: [
    { room: 'smallBakery', finish: 'tile', grime: .35, tint: '#a9743c', polygon: box(910, 450, 960, 482) },
    { room: 'bakery', finish: 'tile', grime: .45, tint: '#a9743c',
      polygon: [[910, 482], [960, 482], [960, 548], [932, 548], [932, 577], [910, 577]] },
    { room: 'prep', finish: 'tile', grime: .55, tint: '#a9a8a2', polygon: box(932, 548, 989, 577) },
    { room: 'cookingStorage', finish: 'concrete', grime: .55, tint: '#77756f', polygon: box(989, 548, 1018, 577) },
    { room: 'kitchenCooking', finish: 'tile', grime: .45, tint: '#9c9b96', polygon: box(960, 486, 1018, 548) },
    { room: 'kitchenService', finish: 'tile', grime: .4, tint: '#b4b2ac',
      polygon: [[1018, 498], [1086, 498], [1086, 536], [1050, 536], [1050, 577], [1018, 577]] },
    { room: 'freezer', finish: 'wood', grime: .4, tint: '#7b5132', polygon: box(1050, 536, 1086, 577) },
    { room: 'bakeryCorridor', finish: 'parquet', grime: .25, tint: '#9a6a3c',
      polygon: [[960, 462], [1036, 462], [1036, 498], [1018, 498], [1018, 486], [960, 486]] },
    { room: 'redStairs', finish: 'wood', grime: .25, tint: '#7a3a26', polygon: box(960, 424, 988, 462) },
    { room: 'coat', finish: 'wood', grime: .35, tint: '#6e4428', polygon: box(988, 424, 1018, 462) },
    { room: 'reception', finish: 'parquet', grime: .2, tint: '#8c4a2c', polygon: box(1018, 424, 1068, 462) },
    { room: 'northStairs', finish: 'wood', grime: .25, tint: '#6a2f24', polygon: box(1068, 424, 1104, 447) },
    { room: 'dining', finish: 'tile', grime: .25, tint: '#c59a5c',
      polygon: [[1035, 462], [1068, 462], [1068, 447], [1104, 447], [1104, 498], [1035, 498]] },
    { room: 'restaurant', finish: 'stone', grime: .25, tint: '#b79c77', polygon: box(1104, 424, 1136, 486) },
    { room: 'vip', finish: 'parquet', grime: .2, tint: '#a9793f', polygon: box(1104, 486, 1136, 548) },
    { room: 'vipCorridor', finish: 'stone', grime: .3, tint: '#8e7a60', polygon: box(1086, 498, 1105, 550) },
    { room: 'whiteStairs', finish: 'stone', grime: .35, tint: '#7d6a55', polygon: box(1086, 550, 1136, 595) },
  ],
  walls: [
    { room: 'smallBakery', finish: 'brick', tint: '#8f4a34' },
    { room: 'bakery', finish: 'brick', tint: '#8f4a34' },
    { room: 'prep', finish: 'tile', tint: '#d9d6cc' },
    { room: 'cookingStorage', finish: 'tile', tint: '#c9c6bc' },
    { room: 'kitchenCooking', finish: 'tile', tint: '#d9d6cc' },
    { room: 'kitchenService', finish: 'tile', tint: '#d9d6cc' },
    { room: 'freezer', finish: 'metal', tint: '#aab2b4' },
    { room: 'bakeryCorridor', finish: 'panel', tint: '#5b3322' },
    { room: 'redStairs', finish: 'panel', tint: '#6b2a20' },
    { room: 'coat', finish: 'panel', tint: '#4c2f20' },
    { room: 'reception', finish: 'panel', tint: '#6b3424' },
    { room: 'northStairs', finish: 'panel', tint: '#5b2a1f' },
    { room: 'dining', finish: 'panel', tint: '#6a3c24' },
    { room: 'restaurant', finish: 'plaster', tint: '#c9b08a' },
    { room: 'vip', finish: 'panel', tint: '#6a3c24' },
    { room: 'vipCorridor', finish: 'plaster', tint: '#bfa985' },
    { room: 'whiteStairs', finish: 'plaster', tint: '#cfc6b4' },
  ],
  stains: [
    { at: [983, 532], radius: [14, 8], strength: .4 },
    { at: [1000, 558], radius: [9, 8], strength: .6 },
    { at: [956, 561], radius: [11, 5], strength: .45 },
    { at: [1040, 520], radius: [12, 14], strength: .3 },
    { at: [1068, 562], radius: [10, 10], strength: .35 },
    { at: [928, 560], radius: [12, 12], strength: .35 },
  ],
  props: [
    // Kitchen Cooking: two units with a walkway between them that players use.
    item('range', 'kitchenCooking', 'kitchenRange', 'Black cooking range with burners', facing(970.5, 503.5, 987.3, 529.5, 'W'), .92, 'traced'),
    item('pass-counter', 'kitchenCooking', 'steelIsland', 'Steel pass counter east of the walkway', facing(994.6, 503.5, 1002.6, 529.5, 'E'), .92, 'traced'),
    item('corner-cabinet', 'kitchenCooking', 'cabinet', 'Dark unit in the north-west corner', facing(961.3, 488, 964.8, 498, 'E'), 1.8, 'low'),
    item('gold-cart', 'kitchenCooking', 'kitchenCart', 'Brass trolley in the north-east corner', facing(1007, 488.5, 1015, 493.5, 'S'), .9, 'low'),
    item('pot-rail', 'kitchenCooking', 'potRail', 'Pot rail on the north wall', facing(1004, 486.6, 1015, 487.8, 'S'), 1.9, 'low', onWall),

    // Kitchen Service
    item('service-rack-west', 'kitchenService', 'openShelving', 'Kitchen rack', facing(1038, 501, 1043, 519, 'W'), 1.2, 'traced', { variant: 3 }),
    item('service-rack-east', 'kitchenService', 'openShelving', 'Kitchen rack', facing(1044.6, 501, 1049.6, 519, 'W'), 1.2, 'traced', { variant: 3 }),
    item('service-sink', 'kitchenService', 'kitchenSink', 'Dark sink run with hose', facing(1062, 515.3, 1075, 519.3, 'S'), .92, 'inferred'),
    item('service-shelf', 'kitchenService', 'openShelving', 'Shelving on the east wall', facing(1080, 501, 1084.5, 519, 'W'), 1.8, 'inferred'),
    item('service-can', 'kitchenService', 'trashBin', 'Small dark canister', facing(1078, 524.5, 1083, 529.5, 'W'), .6, 'low'),
    item('service-box', 'kitchenService', 'crate', 'Dark box at the freezer corner', facing(1040, 536.5, 1047, 541.5, 'S'), .5, 'low'),
    item('oven', 'kitchenService', 'deckOven', 'Deck oven with two white knobs', facing(1021, 551, 1032.5, 568.5, 'N'), 1.35, 'inferred'),
    item('oven-shelf', 'kitchenService', 'breadRack', 'Cooling rack behind the oven', facing(1021, 570, 1034, 575.5, 'N'), 1.6, 'low'),

    // Freezer
    item('freezer-crates', 'freezer', 'crateStack', 'Pale stacked stock', facing(1053.5, 553.5, 1064.5, 559, 'N'), .8, 'inferred'),
    item('freezer-shelf', 'freezer', 'openShelving', 'Pale shelf on the south wall', facing(1063, 571, 1076, 575.5, 'N'), 1.6, 'inferred'),
    item('freezer-boxes', 'freezer', 'boxStack', 'Dark stock in the north-east corner', facing(1078, 538.5, 1084, 546, 'W'), .9, 'low'),

    // Prep: the dark rectangle in the middle is walked over, so it is a mat.
    item('prep-north', 'prep', 'kitchenCounter', 'Short counter on the north wall', facing(951, 549.3, 962.5, 553.6, 'S'), .92, 'inferred',
      { replaces: ['end-case'] }),
    item('prep-south', 'prep', 'kitchenCounter', 'Long dark counter on the south wall', facing(951, 571, 972, 575.2, 'N'), .92, 'traced'),
    item('prep-produce', 'prep', 'produceCrates', 'Two red crates', facing(971.5, 561, 977.5, 572, 'W'), .4, 'inferred'),

    // Cooking storage: walked through the middle, shelves on two sides.
    item('store-shelf-south', 'cookingStorage', 'openShelving', 'Storage shelving, south wall', facing(991, 570.7, 1009, 575.5, 'N'), 1.8, 'inferred'),
    item('store-shelf-east', 'cookingStorage', 'openShelving', 'Storage shelving, east wall', facing(1011.7, 551, 1016.5, 567, 'W'), 1.8, 'inferred'),

    // Bakery: narrow sales counter; players stand in the dark staff strip east of it.
    item('bakery-counter', 'bakery', 'bakeryCounter', 'Long bakery counter with bread', facing(937.3, 495.5, 942.3, 527.5, 'W'), 1.05, 'traced'),
    item('bakery-rack-north', 'bakery', 'breadRack', 'Bread rack on the west wall', facing(911.3, 488, 916.3, 505, 'E'), 1.9, 'inferred'),
    item('bakery-rack-south', 'bakery', 'breadRack', 'Bread rack on the west wall', facing(911.3, 527, 916.3, 544, 'E'), 1.9, 'inferred'),
    item('bakery-sacks', 'bakery', 'flourSacks', 'Sacks in the south-west corner', facing(911.5, 569, 920, 575.5, 'N'), .65, 'low'),

    // Small Bakery: red-clothed stands.
    item('stand-north', 'smallBakery', 'breadTable', 'Red bread stand on the north side', facing(925, 452.5, 940, 459, 'S'), .85, 'traced'),
    item('stand-west', 'smallBakery', 'breadTable', 'Red bread stand on the west wall', facing(911.5, 463, 919.5, 478.5, 'E'), .85, 'traced'),

    // Bakery Corridor
    item('corridor-board-west', 'bakeryCorridor', 'cabinet', 'Dark sideboard under the runner', facing(962, 481, 975, 484.5, 'N'), .9, 'inferred'),
    item('corridor-board-east', 'bakeryCorridor', 'cabinet', 'Dark sideboard under the runner', facing(1004, 481, 1017, 484.5, 'N'), .9, 'inferred'),
    item('corridor-sconce', 'bakeryCorridor', 'wallLamp', 'Wall lamp', facing(1013, 462.1, 1016, 463.9, 'S'), 2, 'low', onWall),
    item('dining-art', 'dining', 'painting', 'Framed picture (dressing)', facing(1040, 462.15, 1049, 462.65, 'S'), 1.7, 'low', onWall),

    // Coat
    // The pale bar on the sheet is walked straight through, so it is read as an overhead light.
    item('coat-light', 'coat', 'ceilingLamp', 'Overhead light strip', facing(993.5, 442.5, 1000.5, 446, 'E'), 3, 'inferred', { mount: 'ceiling', variant: 1 }),
    item('coat-rail-north', 'coat', 'coatRack', 'Coat rail on the north wall', facing(991, 427, 1003, 431, 'S'), 1.7, 'low'),
    item('coat-cabinet', 'coat', 'cabinet', 'Dark unit by the door', facing(1012.5, 449.5, 1016, 459.5, 'W'), 1.1, 'low'),

    // Reception
    item('reception-desk', 'reception', 'receptionDesk', 'Red-topped reception desk', facing(1049, 447, 1058, 455.5, 'W'), 1.05, 'low'),
    item('window-bench', 'reception', 'bench', 'Red bench under the north wall', facing(1021, 427, 1034, 430.8, 'S'), .8, 'inferred'),
    item('reception-banquette', 'reception', 'banquette', 'Banquette along the east wall', facing(1060, 428, 1065, 444, 'W'), 1.05, 'low'),
    item('reception-art', 'reception', 'painting', 'Framed picture (dressing)', facing(1019.1, 437, 1019.6, 446, 'E'), 1.7, 'low', onWall),

    // Dining: the counter with white crockery, bottles on the wall behind it.
    item('dining-counter-west', 'dining', 'barCounter', 'Red counter with crockery', facing(1041, 479.5, 1060.5, 485.5, 'N'), 1.1, 'traced', { replaces: ['back-counter'] }),
    item('dining-counter-east', 'dining', 'barCounter', 'Red counter with crockery', facing(1060.5, 479.5, 1080, 485.5, 'N'), 1.1, 'traced'),
    item('dining-back-bar', 'dining', 'backBar', 'Bottle shelves behind the counter', facing(1048, 495.1, 1078, 497.9, 'N'), 2.1, 'low', onWall),

    // Restaurant: two set tables against a long cushioned banquette.
    item('booth-table-north', 'restaurant', 'cafeTable', 'Set table with candle lamp', facing(1117.5, 430, 1128.3, 442.5, 'W'), .76, 'traced'),
    item('booth-table-south', 'restaurant', 'cafeTable', 'Set table with candle lamp', facing(1117.5, 456, 1128.3, 470.5, 'W'), .76, 'traced'),
    item('restaurant-banquette', 'restaurant', 'banquette', 'Cushioned banquette along the east wall', facing(1129, 427, 1134.6, 483, 'W'), 1.1, 'traced'),

    // VIP
    item('vip-table', 'vip', 'coffeeTable', 'Dark low piece on the patterned rug', { from: [1120, 516.7], to: [1123.6, 513.3], width: 5.5 }, .45, 'inferred'),
    item('vip-sofa', 'vip', 'curvedSofa', 'Curved red sofa south of the rug', facing(1108, 532.5, 1133, 541.5, 'N'), .85, 'inferred'),
    item('vip-lamp', 'vip', 'floorLamp', 'Standing lamp in the corner', facing(1130.3, 542.5, 1133.5, 545.7, 'W'), 1.6, 'low'),
    item('vip-art', 'vip', 'painting', 'Framed picture (dressing)', facing(1134.3, 506.5, 1134.8, 515.5, 'W'), 1.7, 'low', onWall),

    // VIP Corridor
    item('vip-corridor-sconce', 'vipCorridor', 'wallLamp', 'Wall lamp', facing(1086.2, 506, 1088.2, 509, 'E'), 2, 'low', onWall),
  ],
  textiles: [
    textile('corridor-runner', 'bakeryCorridor', 'plain', 'Red runner', box(961.5, 466.5, 1032, 476.8), 'traced', '#7a201c'),
    textile('reception-rug', 'reception', 'persian', 'Cream patterned rug', box(1021, 433, 1054, 455), 'traced', '#c2a878'),
    textile('vip-rug', 'vip', 'persian', 'Square rug set at an angle', [[1112.5, 499], [1131, 503.5], [1126, 524.5], [1107, 519.5]], 'traced', '#8a3a1e'),
    textile('kitchen-walkway', 'kitchenCooking', 'plain', 'Rubber mat in the walkway', box(987.6, 504, 994.3, 529), 'inferred', '#6c6e6b'),
    textile('range-patch', 'kitchenCooking', 'plain', 'Dark patch beside the range', box(962, 511, 969.5, 522), 'low', '#55585a'),
    textile('service-grate', 'kitchenService', 'plain', 'Floor grate players walk over', box(1054, 504, 1077, 514.5), 'inferred', '#7d7f7c'),
    textile('prep-mat', 'prep', 'plain', 'Dark floor mat', box(946.5, 556, 968, 566.5), 'traced', '#66696a'),
    textile('store-mat', 'cookingStorage', 'plain', 'Dark floor mat', box(991.5, 551.5, 1009, 566.5), 'traced', '#62666a'),
    textile('bakery-mat', 'bakery', 'plain', 'Staff mat behind the counter', box(943, 496, 954.5, 527), 'traced', '#6b3226'),
    textile('freezer-card', 'freezer', 'cardboard', 'Flattened cardboard', box(1066, 551, 1076, 560), 'low'),
  ],
  lights: [
    pool(989, 512, '#e6eeff', 1.05, 6),
    pool(985, 540, '#fff0d8', .55, 3.5),
    pool(1050, 515, '#e6eeff', 1, 5.5),
    pool(1032, 560, '#ffd9a8', .7, 3.5),
    pool(1068, 556, '#a8c8ff', .7, 3.5),
    pool(960, 561, '#eaf2ff', .9, 4),
    pool(1002, 560, '#c8d4e8', .5, 3),
    pool(930, 510, '#ffbe78', 1.1, 5),
    pool(928, 560, '#ffbe78', .7, 3.5),
    pool(933, 466, '#ffc888', .9, 4),
    pool(985, 472, '#ffb46a', .65, 3.5),
    pool(1020, 472, '#ffb46a', .65, 3.5),
    pool(1003, 440, '#ffc890', .45, 2.5),
    pool(1040, 443, '#ffd09a', .9, 4.5),
    pool(1062, 482, '#ffbe72', .9, 4),
    pool(1085, 465, '#ffd8a0', 1, 5),
    pool(1122, 436, '#ff9e48', 1.1, 2.6),
    pool(1122, 463, '#ff9e48', 1.1, 2.6),
    pool(1118, 512, '#ffc078', .95, 4.5),
    pool(1095, 530, '#ffd8b0', .5, 3),
    pool(1112, 578, '#cfdcff', .7, 4),
    pool(975, 445, '#ff6a40', .6, 3),
  ],
  stairwells: STAIRS_1F,
  phantomWalls: [],
};
