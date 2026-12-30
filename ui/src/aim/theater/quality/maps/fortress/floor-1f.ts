/**
 * Fortress ground floor, traced on the 1600x900 sheet 1: the hammam and sitting room and the
 * kitchen, cafeteria and waiting room (bomb sites), the courtyard fountain, private dining,
 * music room, lobby, infirmary, showers, laundry and the south porch. Room names come from the
 * project's room labels (research/map3d/rooms/room_labels.json).
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, hung, item, pool, textile } from './shared.ts';
import { STAIRS_1F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  museumStair: [[853, 390], [877, 390], [877, 414], [861, 414], [861, 405], [870, 405], [870, 400], [853, 400]],
  lobby: box(879, 402, 915, 437),
  reception: box(920, 401, 942, 415),
  passage: box(917, 418, 947, 426),
  northTerrace: box(950, 413, 991, 425),
  towerNE: box(996, 408, 1018, 423),
  music: box(854, 418, 875, 450),
  sitting: [[851.5, 455], [875, 455], [875, 468], [878, 464], [878, 439], [890, 439], [890, 481], [851.5, 481]],
  gallery: box(892, 439, 901, 481),
  pantry: box(904, 439, 915, 473),
  dining: box(920, 429, 945, 474),
  courtyard: box(949, 429, 1007, 474),
  eastWalk: box(1012, 429, 1023, 471),
  stallWest: box(851, 484, 874, 499),
  stallMid: box(875, 484, 891, 499),
  stallEast: box(892, 484, 907, 499),
  centralHall: [[902, 477], [920, 477], [920, 537], [911, 537], [911, 486], [902, 486]],
  kitchen: [[924, 477], [966, 477], [966, 514], [942, 514], [942, 500], [924, 500]],
  servery: [[942, 519], [968, 519], [968, 537], [955, 537], [955, 529], [942, 529]],
  waiting: box(969, 477, 997, 490),
  cafeteria: box(969, 494, 997, 537),
  infirmary: [[1000, 477], [1028, 477], [1028, 526], [1010, 526], [1010, 519], [1000, 519]],
  centralStair: box(922, 503, 940, 531),
  hammam: [[851.5, 503], [897, 503], [908, 514], [908, 538], [898, 548], [877, 548], [875, 550], [875, 566], [851.5, 566]],
  showers: box(877, 551, 926, 566),
  mainHall: [[911, 537], [953, 537], [953, 542], [997, 542], [997, 521], [1009, 521], [1009, 560], [966, 560], [966, 549], [911, 549]],
  oldStair: box(1009, 529, 1029, 551),
  laundry: [[1012, 553], [1031, 553], [1031, 545], [1044, 545], [1044, 573], [1012, 573]],
  balcony: box(966, 566, 1006, 576),
  porch: [[893, 571], [929, 571], [929, 556], [962, 556], [962, 596], [893, 596]],
};

const CHECK = 'checker';

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 1, image: '/blueprints/fortress-1.jpg', size: [1600, 900], sha256: 'a7f2cb8052690bf47111678fbc3f6bc245ff436e3030243b67e46e358646088c' },
  floorScale: 1.02,
  rooms,
  regions: [
    { room: 'museumStair', finish: 'stone', grime: .3, tint: '#b7a183', polygon: box(851, 388, 879, 416) },
    { room: 'lobby', finish: 'stone', grime: .25, tint: '#b39a78', polygon: box(877, 400, 917, 439) },
    { room: 'reception', finish: 'tile', grime: .3, tint: '#9a9184', polygon: box(918, 397, 944, 417) },
    { room: 'passage', finish: 'stone', grime: .3, tint: '#8f8272', polygon: box(915, 416, 949, 428) },
    { room: 'northTerrace', finish: 'tile', grime: .25, tint: '#d0b592', polygon: box(947, 409, 994, 428) },
    { room: 'towerNE', finish: 'stone', grime: .35, tint: '#6f6a60', polygon: box(994, 406, 1020, 425) },
    { room: 'music', finish: 'wood', grime: .25, tint: '#7a4a2c', polygon: box(852, 416, 877, 452) },
    { room: 'sitting', finish: 'tile', grime: .2, tint: '#b36f4c', polygon: box(852, 437, 892, 483) },
    { room: 'gallery', finish: 'stone', grime: .3, tint: '#7d8288', polygon: box(890, 437, 903, 483) },
    { room: 'pantry', finish: 'stone', grime: .35, tint: '#8c765c', polygon: box(902, 437, 917, 475) },
    { room: 'dining', finish: 'wood', grime: .2, tint: '#6e4a30', polygon: box(918, 427, 947, 476) },
    { room: 'courtyard', finish: CHECK, grime: .15, tint: '#d9c9ae', polygon: box(947, 427, 1009, 476) },
    { room: 'eastWalk', finish: 'stone', grime: .35, tint: '#8a6a4c', polygon: box(1010, 427, 1025, 473) },
    { room: 'stallWest', finish: 'tile', grime: .3, tint: '#6d8791', polygon: box(849, 482, 874.5, 501) },
    { room: 'stallMid', finish: 'tile', grime: .3, tint: '#6d8791', polygon: box(874.5, 482, 891.5, 501) },
    { room: 'stallEast', finish: 'tile', grime: .3, tint: '#5d737c', polygon: box(891.5, 482, 909, 501) },
    { room: 'centralHall', finish: 'stone', grime: .3, tint: '#9a7c64', polygon: box(900, 475, 922, 539) },
    { room: 'kitchen', finish: 'tile', grime: .35, tint: '#a5694c', polygon: box(922, 475, 968, 516) },
    { room: 'servery', finish: 'tile', grime: .35, tint: '#a58a68', polygon: box(940, 517, 969, 539) },
    { room: 'waiting', finish: CHECK, grime: .3, tint: '#c4b6a0', polygon: box(967, 475, 999, 492) },
    { room: 'cafeteria', finish: 'stone', grime: .35, tint: '#8c8068', polygon: box(967, 492, 999, 539) },
    { room: 'infirmary', finish: CHECK, grime: .3, tint: '#bcb3a4', polygon: box(998, 475, 1030, 528) },
    { room: 'centralStair', finish: 'stone', grime: .25, tint: '#97806c', polygon: box(920, 501, 942, 533) },
    { room: 'hammam', finish: 'tile', grime: .15, tint: '#cbb89a', polygon: box(851, 501, 910, 568) },
    { room: 'showers', finish: 'tile', grime: .3, tint: '#a9b4b2', polygon: box(875, 549, 928, 568) },
    { room: 'mainHall', finish: 'stone', grime: .3, tint: '#8d7260', polygon: box(909, 519, 1011, 562) },
    { room: 'oldStair', finish: 'stone', grime: .3, tint: '#9a8a70', polygon: box(1009, 527, 1031, 553) },
    { room: 'laundry', finish: 'stone', grime: .35, tint: '#a48c6c', polygon: box(1010, 543, 1046, 575) },
    { room: 'balcony', finish: 'tile', grime: .3, tint: '#8a5848', polygon: box(964, 564, 1008, 578) },
    { room: 'porch', finish: 'tile', grime: .2, tint: '#a9664a', polygon: box(891, 554, 964, 598) },
  ],
  walls: [
    { room: 'museumStair', finish: 'plaster', tint: '#cdb48e' },
    { room: 'lobby', finish: 'plaster', tint: '#d2bb94' },
    { room: 'reception', finish: 'plaster', tint: '#c3b59a' },
    { room: 'passage', finish: 'plaster', tint: '#c2a882' },
    { room: 'northTerrace', finish: 'plaster', tint: '#d9c39c' },
    { room: 'towerNE', finish: 'block', tint: '#a79a84' },
    { room: 'music', finish: 'plaster', tint: '#a9603f' },
    { room: 'sitting', finish: 'plaster', tint: '#b8684a' },
    { room: 'gallery', finish: 'plaster', tint: '#cbb38c' },
    { room: 'pantry', finish: 'plaster', tint: '#bfa47c' },
    { room: 'dining', finish: 'panel', tint: '#6a4128' },
    { room: 'courtyard', finish: 'plaster', tint: '#e6d9bd' },
    { room: 'eastWalk', finish: 'block', tint: '#b09a78' },
    { room: 'stallWest', finish: 'tile', tint: '#86a3aa' },
    { room: 'stallMid', finish: 'tile', tint: '#86a3aa' },
    { room: 'stallEast', finish: 'tile', tint: '#7b9096' },
    { room: 'centralHall', finish: 'plaster', tint: '#c7a983' },
    { room: 'kitchen', finish: 'tile', tint: '#d8c7a4' },
    { room: 'servery', finish: 'plaster', tint: '#cdb690' },
    { room: 'waiting', finish: 'plaster', tint: '#d6c6a6' },
    { room: 'cafeteria', finish: 'plaster', tint: '#bda780' },
    { room: 'infirmary', finish: 'tile', tint: '#d5ddd6' },
    { room: 'centralStair', finish: 'plaster', tint: '#c2a580' },
    { room: 'hammam', finish: 'tile', tint: '#8fb0ac' },
    { room: 'showers', finish: 'tile', tint: '#a8c0bd' },
    { room: 'mainHall', finish: 'plaster', tint: '#c3a27c' },
    { room: 'oldStair', finish: 'block', tint: '#b7a586' },
    { room: 'laundry', finish: 'plaster', tint: '#cbb794' },
    { room: 'balcony', finish: 'plaster', tint: '#d4bb93' },
    { room: 'porch', finish: 'plaster', tint: '#e0cba4' },
  ],
  stains: [
    { at: [951, 492], radius: [7, 6], strength: .3 }, { at: [1024, 562], radius: [8, 6], strength: .25 },
    { at: [982, 516], radius: [8, 9], strength: .2 }, { at: [900, 559], radius: [9, 5], strength: .2 },
  ],
  props: [
    // Courtyard: the fountain with its channel, planters and potted citrus.
    item('courtyard-fountain', 'courtyard', 'courtFountain', 'Star fountain with a tiled channel and west basin',
      { from: [961, 450], to: [992, 450], width: 15 }, .9, 'traced', { replaces: ['pale-table'] }),
    item('courtyard-planter-east', 'courtyard', 'planterBed', 'Low planter south of the pool', facing(995, 460.5, 1003, 464, 'N'), .7, 'inferred'),
    item('courtyard-citrus-nw', 'courtyard', 'plant', 'Dark twin shrubs in the north-west corner', facing(958.75, 437, 963.25, 441.5, 'S'), 1.5, 'inferred', { variant: 2 }),
    item('courtyard-pot-a', 'courtyard', 'jarCluster', 'Coloured pot on the north side', facing(982, 431, 986, 435, 'S'), .6, 'low'),
    item('courtyard-pot-b', 'courtyard', 'jarCluster', 'Coloured pot on the north side', facing(992, 431, 996, 435, 'S'), .6, 'low'),
    item('courtyard-citrus-ne', 'courtyard', 'plant', 'Orange pot in the north-east corner', facing(1000.5, 431, 1005, 435.5, 'S'), 1.3, 'inferred'),

    // Private dining: the framed carpet with a long laid table.
    item('banquet-table', 'dining', 'banquetTable', 'Long low table set for a meal on the framed carpet',
      { from: [925, 450], to: [937, 450], width: 21 }, .7, 'inferred', { replaces: ['west-island'] }),
    item('dining-sideboard', 'dining', 'cabinet', 'Small dark chest at the south wall', facing(927, 471, 936, 473.5, 'N'), 1, 'inferred'),
    hung('dining-arms', 'dining', 'armsDisplay', 'Shield and blades', 'E', 947, 440, 5, 1.8),
    hung('dining-lantern-west', 'dining', 'wallLamp', 'Lantern', 'W', 918, 450, 1.5, 1.9),

    // Lobby: the dark divan along the north face of the stub wall.
    item('lobby-divan', 'lobby', 'divan', 'Dark red bench against the stub wall', facing(890, 420, 906, 424.5, 'N'), .9, 'traced'),
    item('lobby-lantern-west', 'lobby', 'brassLantern', 'Standing lantern', facing(881, 433, 884.5, 436.5, 'N'), 1.1, 'low'),
    item('lobby-lantern-east', 'lobby', 'brassLantern', 'Standing lantern', facing(910, 433, 913.5, 436.5, 'N'), 1.1, 'low'),
    item('lobby-jars', 'lobby', 'jarCluster', 'Tall jars in the north-east corner', facing(908, 404, 913, 410, 'W'), 1, 'low'),

    // Reception office.
    item('reception-desk', 'reception', 'desk', 'Desk under the grey shape', facing(925, 408.2, 930, 412, 'N'), 1.2, 'inferred'),
    item('reception-files', 'reception', 'filingCabinet', 'Files along the west wall', facing(920.5, 403.2, 923.3, 409.3, 'E'), 1.3, 'low'),
    hung('passage-lantern', 'passage', 'wallLamp', 'Lantern under the bright spot', 'N', 933, 416.9, 1.5, 2, 'inferred'),
    item('tower-ne-crates', 'towerNE', 'crateStack', 'Stores in the dark tower room', facing(998, 410, 1008, 417.6, 'S'), 1.2, 'low'),
    item('terrace-bench', 'northTerrace', 'bench', 'Pale oblong on the north terrace', facing(972.25, 417.5, 983.75, 420.2, 'S'), .46, 'traced', { replaces: ['north-bench'] }),
    item('east-walk-jars', 'eastWalk', 'jarCluster', 'Pots along the dark walk', facing(1014, 441, 1020, 462, 'W'), .8, 'low'),

    // Music room: goblet drums and a floor cushion where the red shapes are.
    item('music-drums', 'music', 'drumSet', 'Drums under the red round shape', facing(861, 421, 869, 429, 'S'), .75, 'inferred'),
    item('music-divan', 'music', 'divan', 'Cushioned seat by the pink spot', facing(855, 436, 861, 447, 'E'), .85, 'low', { color: '#2e5c5a' }),
    item('music-tea', 'music', 'teaTable', 'Small round table', facing(865, 438, 870, 443, 'W'), .7, 'low'),
    hung('music-arms', 'music', 'painting', 'Framed hanging', 'S', 862, 451.1, 6, 1.7, 'low', {}, .38),

    // Sitting room, a bomb site: divans, tea table and the dark octagonal tray table.
    item('sitting-divan-west', 'sitting', 'divan', 'Long divan along the west wall', facing(854.5, 457, 860.5, 478, 'E'), .9, 'inferred'),
    item('sitting-divan-north', 'sitting', 'divan', 'Divan along the north wall', facing(862, 456, 873, 461.5, 'S'), .9, 'low', { color: '#2e3f6e' }),
    item('sitting-tray-table', 'sitting', 'teaTable', 'Dark octagonal table', facing(880.5, 462.5, 888.5, 473, 'W'), .7, 'traced'),
    item('sitting-lantern', 'sitting', 'brassLantern', 'Lantern at the bright dot', facing(878.5, 440.5, 882.5, 444.5, 'S'), 1.1, 'inferred'),
    hung('sitting-wall-arms', 'sitting', 'armsDisplay', 'Shield and blades', 'W', 851.3, 460, 5, 2),
    hung('gallery-lantern', 'gallery', 'wallLamp', 'Lantern', 'W', 892.9, 474.7, 1.5, 2),

    // Pantry: the dark run of shelving on its east wall.
    item('pantry-shelves-north', 'pantry', 'openShelving', 'Pots and crockery', facing(911.5, 440, 914.5, 452, 'W'), 1.7, 'traced', { variant: 3 }),
    item('pantry-shelves-south', 'pantry', 'openShelving', 'Stores', facing(911.5, 452.5, 914.5, 465, 'W'), 1.7, 'traced'),
    item('pantry-jars', 'pantry', 'jarCluster', 'Jars at the south end', facing(905, 465, 910, 472, 'N'), .9, 'low'),

    // Washrooms above the hammam.
    item('stall-west-bench', 'stallWest', 'bench', 'Changing bench', facing(869.4, 486, 872, 497, 'W'), .46, 'low', { variant: 1 }),
    item('stall-mid-toilet', 'stallMid', 'toilet', 'Toilet', facing(881.85, 485, 884.15, 488, 'S'), .8, 'low'),
    item('stall-east-toilet', 'stallEast', 'toilet', 'Toilet', facing(898.85, 485, 901.15, 488, 'S'), .8, 'low'),

    // Hammam, a bomb site: the heated slab, the diagonal bench and marble fountains.
    item('hammam-slab', 'hammam', 'hammamSlab', 'Octagonal marble slab with bowls and buckets',
      { from: [871, 525.5], to: [903, 525.5], width: 30 }, .35, 'traced'),
    // Saved matches stand 0.8 m up south-west of the diagonal the sheet draws: a raised floor and its step.
    item('hammam-platform', 'hammam', 'bathPlatform', 'Raised bathing floor with steps',
      facing(851.5, 536.5, 873, 566, 'N'), .82, 'inferred', { unscaled: true }),
    item('hammam-bench-west', 'hammam', 'tiledBench', 'Bench along the west wall', facing(854, 508, 858, 529, 'E'), .48, 'low'),
    item('hammam-fountain-sw', 'hammam', 'raisedBasin', 'Marble fountain at a bright spot', facing(854, 551, 858.5, 557, 'E'), 1.35, 'inferred'),
    item('hammam-fountain-s', 'hammam', 'raisedBasin', 'Marble fountain at a bright spot', facing(864, 560.5, 870, 565, 'N'), 1.35, 'inferred'),
    item('hammam-jars', 'hammam', 'raisedJars', 'Water jars in the south-west corner', facing(854, 560, 860, 565.5, 'E'), .8, 'low'),

    // Showers.
    item('shower-west', 'showers', 'shower', 'Stall west of the dividers', facing(878.75, 559, 884.75, 565, 'N'), 2, 'inferred', { variant: 2 }),
    item('shower-east', 'showers', 'shower', 'Stall east of the dividers', facing(911.75, 559, 917.75, 565, 'N'), 2, 'inferred', { variant: 2 }),
    item('shower-bench', 'showers', 'bench', 'Bench between the stalls', facing(894, 562.4, 905, 565, 'N'), .46, 'low', { variant: 1 }),

    // Kitchen.
    item('kitchen-hearth', 'kitchen', 'hearth', 'Framed range and bread oven', facing(945, 479.5, 954, 493, 'W'), 1.5, 'inferred'),
    item('kitchen-prep-north', 'kitchen', 'workBlock', 'Pale block', facing(930.5, 480.5, 936, 484.5, 'E'), 1, 'traced'),
    item('kitchen-prep-south', 'kitchen', 'workBlock', 'Pale block', facing(930.5, 486, 936, 490, 'E'), 1, 'traced'),
    item('kitchen-fridge', 'kitchen', 'fridge', 'Blue-white unit in the north-east corner', facing(961.3, 478.5, 964.5, 483, 'W'), 1.9, 'inferred'),
    item('kitchen-counter', 'kitchen', 'kitchenCounter', 'Long pale counter', facing(946, 510, 963, 513, 'N'), 1.25, 'traced', { variant: 1 }),
    item('kitchen-jars', 'kitchen', 'jarCluster', 'Oil jars', facing(957, 495, 964, 500, 'W'), .9, 'low'),
    item('servery-shelves', 'servery', 'openShelving', 'Stores along the east wall', facing(964, 521, 967, 534, 'W'), 1.8, 'inferred'),
    item('servery-sacks', 'servery', 'pallet', 'Sacks', facing(944, 521, 949.7, 527, 'E'), .7, 'low', { variant: 2 }),

    // Waiting room and cafeteria, the other bomb site.
    item('waiting-bench', 'waiting', 'divan', 'Waiting seat along the north wall', facing(971, 478, 981, 480.6, 'S'), .85, 'low', { color: '#6d5a3a' }),
    item('waiting-table', 'waiting', 'teaTable', 'Low table', facing(988, 483, 993, 488, 'W'), .7, 'low'),
    item('mess-table-north', 'cafeteria', 'messTable', 'Table under the pale shape', facing(973.5, 497.5, 984.5, 504.5, 'S'), 1.05, 'inferred'),
    item('mess-table-south', 'cafeteria', 'messTable', 'Table under the light shape', facing(977, 521.5, 988, 529.5, 'S'), 1.05, 'inferred'),
    item('cafeteria-barrels', 'cafeteria', 'barrel', 'Water barrels', facing(990, 496, 995.5, 501.5, 'W'), 1, 'low'),

    // Infirmary.
    // The drawn frame (x 1007-1027, y 514-526) is wider than one cot: read as two side by side.
    item('infirmary-bed', 'infirmary', 'bed', 'Cot in the drawn frame', { from: [1013, 524.5], to: [1013, 515.5], width: 7 }, .9, 'inferred'),
    item('infirmary-bed-east', 'infirmary', 'bed', 'Cot in the drawn frame', { from: [1022, 524.5], to: [1022, 515.5], width: 7 }, .9, 'inferred'),
    item('infirmary-cabinet-east', 'infirmary', 'cabinet', 'Medical cabinets along the east wall', facing(1024, 495, 1026.5, 504, 'W'), 1.6, 'inferred', { variant: 1 }),
    item('infirmary-red-case', 'infirmary', 'cabinet', 'Red case', facing(1024, 482, 1026.5, 489, 'W'), .9, 'inferred', { variant: 1, color: '#a4332c' }),
    item('infirmary-stool', 'infirmary', 'stool', 'Small dark stool', facing(1014.4, 499.95, 1016.5, 502.05, 'W'), .5, 'traced', { variant: 2 }),

    // Central and main halls.
    hung('central-lantern-north', 'centralHall', 'wallLamp', 'Lantern', 'E', 921.1, 490, 1.5, 2, 'inferred'),
    hung('central-lantern-south', 'centralHall', 'wallLamp', 'Lantern', 'W', 911, 514, 1.5, 2, 'inferred'),
    item('hall-bench', 'mainHall', 'divan', 'Dark shape along the south wall', facing(968, 555, 977, 559, 'N'), .8, 'inferred', { color: '#5a4632' }),
    item('hall-chest', 'mainHall', 'cabinet', 'Dark chest along the south wall', facing(981, 556.5, 990, 559, 'N'), .9, 'inferred'),
    item('hall-jars', 'mainHall', 'jarCluster', 'Pots at the south-east', facing(999, 554.5, 1006, 559, 'N'), .8, 'inferred'),

    // Laundry.
    item('laundry-trough', 'laundry', 'washTrough', 'Washing troughs along the south wall', facing(1014, 566, 1031, 571.5, 'N'), .95, 'inferred'),
    item('laundry-baskets', 'laundry', 'boxStack', 'Folded linen', facing(1034, 565.8, 1042, 571.5, 'N'), .8, 'low'),
    item('laundry-tub', 'laundry', 'barrel', 'Green tub', facing(1019, 558, 1024, 563, 'N'), .7, 'inferred', { variant: 0, color: '#4f7a45' }),
    item('laundry-shelves', 'laundry', 'openShelving', 'Linen shelves', facing(1039.5, 547.25, 1043, 560.75, 'W'), 1.6, 'low'),

    // South porch and balcony: horseshoe arches on the drawn pillars.
    item('porch-arch-west', 'porch', 'horseshoeArch', 'Arch between drawn pillars', { from: [900.5, 590.5], to: [900.5, 593], width: 8.5 }, 2.6, 'inferred', { unscaled: true }),
    item('porch-arch-middle', 'porch', 'horseshoeArch', 'Arch between drawn pillars', { from: [916, 590.5], to: [916, 593], width: 9 }, 2.6, 'inferred', { unscaled: true }),
    item('porch-arch-east', 'porch', 'horseshoeArch', 'Arch between drawn pillars', { from: [940.8, 590.5], to: [940.8, 593], width: 10 }, 2.6, 'inferred', { unscaled: true }),
    item('porch-bench', 'porch', 'divan', 'Porch seat', facing(933, 558, 952, 563, 'S'), .85, 'low', { color: '#8c2b24' }),
    item('porch-plant-west', 'porch', 'plant', 'Potted palm', facing(894.5, 574, 899, 578.5, 'E'), 1.6, 'low'),
    item('porch-plant-east', 'porch', 'plant', 'Potted palm', facing(955.5, 559.25, 960, 563.75, 'W'), 1.6, 'low'),
    item('porch-lantern-a', 'porch', 'brassLantern', 'Lantern at a warm glow', facing(915, 583, 919, 587, 'N'), 1.1, 'inferred'),
    item('porch-lantern-b', 'porch', 'brassLantern', 'Lantern at a warm glow', facing(944, 583, 948, 587, 'N'), 1.1, 'inferred'),
    item('balcony-jars', 'balcony', 'jarCluster', 'Jars on the balcony', facing(969, 568, 977, 573, 'S'), .8, 'low'),
  ],
  textiles: [
    textile('dining-carpet', 'dining', 'persian', 'Framed carpet under the table', box(922, 438, 940, 461.5), 'traced', '#6a2f28'),
    textile('lobby-carpet', 'lobby', 'persian', 'Entry carpet', box(886, 409, 908, 418), 'low', '#7a3a2c'),
    textile('sitting-carpet', 'sitting', 'persian', 'Red carpet', box(860.5, 463, 874, 479), 'inferred', '#8a3428'),
    textile('music-carpet', 'music', 'persian', 'Carpet', box(857, 420, 873, 447), 'low', '#7c4a2e'),
    textile('waiting-runner', 'waiting', 'striped', 'Woven runner', box(973, 484, 987, 488.5), 'low', '#8a6a44'),
    textile('hall-runner', 'mainHall', 'striped', 'Long runner', box(930, 543, 962, 547.5), 'low', '#8a3a30'),
    textile('central-runner', 'centralHall', 'striped', 'Runner', box(913, 482, 918, 532), 'low', '#8a3a30'),
    textile('porch-carpet', 'porch', 'persian', 'Porch carpet', box(908, 575, 938, 584), 'low', '#8a3428'),
  ],
  lights: [
    pool(978, 449, '#fff0d0', 1.25, 9), pool(933, 452, '#ffd9a0', 1.05, 5.5), pool(897, 418, '#ffdcae', 1, 6),
    pool(866, 401, '#ffd39a', .8, 3.5), pool(931, 408, '#ffe2bc', .8, 4), pool(864, 434, '#ffcf94', .95, 4.5),
    pool(866, 468, '#ffc98a', 1, 5), pool(884, 455, '#ffd9a8', .7, 4), pool(897, 460, '#ffe0b8', .7, 3.5),
    pool(909, 456, '#ffd8a8', .75, 3.5), pool(887, 525, '#fff0d4', 1.2, 8), pool(864, 558, '#ffdcae', .9, 4),
    pool(901, 559, '#ffe6c4', .9, 4.5), pool(862, 492, '#d6e6f0', .75, 3.5), pool(883, 492, '#d6e6f0', .7, 3),
    pool(899, 492, '#d6e6f0', .65, 3), pool(915, 497, '#ffcf96', .85, 4), pool(915, 525, '#ffcf96', .8, 4),
    pool(948, 487, '#ffd39a', 1.1, 6), pool(933, 488, '#ffdcae', .8, 4), pool(954, 528, '#ffd39a', .8, 4),
    pool(982, 483, '#fff0d2', .95, 4.5), pool(982, 501, '#ffe2ba', 1, 5), pool(983, 523, '#ffe2ba', 1, 5),
    pool(1013, 498, '#f2f6f4', 1.1, 6), pool(1018, 520, '#f2f6f4', .7, 3.5), pool(931, 543, '#ffd09a', .8, 4.5),
    pool(985, 551, '#ffd09a', .85, 5), pool(1027, 562, '#ffe2bc', 1, 5), pool(1008, 414, '#ffd8a8', .6, 3.5),
    pool(933, 422, '#ffe8c8', .9, 3.5), pool(978, 420, '#fff0d4', .8, 5), pool(916, 582, '#ffbf78', 1.1, 5),
    pool(945, 582, '#ffbf78', 1.1, 5), pool(945, 563, '#ffd09a', .8, 4), pool(986, 571, '#ffcf96', .7, 4),
    pool(1018, 450, '#ffd8a8', .7, 4), pool(1019, 540, '#ffd8a8', .7, 3.5), pool(931, 516, '#ffd8a8', .7, 3.5),
  ],
  stairwells: STAIRS_1F,
  phantomWalls: [
    // Edges of the drawn pool platform read as walls; the sheet shows an open courtyard.
    { prop: 'courtyard-fountain', a: [958, 435.5], b: [993.8, 435.5] },
    { prop: 'courtyard-fountain', a: [962, 437], b: [987, 437] },
    { prop: 'courtyard-fountain', a: [995.5, 427], b: [995.5, 449] },
    { prop: 'courtyard-fountain', a: [993.5, 449], b: [993.5, 462] },
    // A mark on the hammam slab read as a wall.
    { prop: 'hammam-slab', a: [887, 522.1], b: [887, 532] },
  ],
  // The west exterior climb: cells over the terrace and the hammam's west side.
  phantomStairs: [box(830, 512, 866, 556)],
  // The porch reaches past the published footprint on its east side.
  extraFloor: [box(891, 554, 964, 598)],
};
