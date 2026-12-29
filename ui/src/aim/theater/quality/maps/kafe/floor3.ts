/**
 * Kafe Dostoyevsky 3F, traced on the 1600x900 sheet 3. The red and olive diagonal bands
 * are the sheet's breakable-floor marking, not carpet, so those rooms get plain boards.
 * The solid red strip north of the pillars is a real runner.
 */
import type { FloorPack, LightPool } from '../../pack.ts';
import { box, facing, hung, item, onWall, pool, textile } from './shared.ts';
import { STAIRS_3F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  redStairs: box(969, 429, 995, 483),
  pianoRoom: [[969, 485], [995, 485], [995, 513], [1032, 513], [1032, 581], [969, 581]],
  cigarLounge: [[997, 459], [1012, 459], [1012, 479], [1035, 479], [1035, 511], [997, 511]],
  hatchRoom: box(1013, 459, 1035, 478),
  northWest: box(997, 422, 1044, 457),
  backBar: box(1044, 422, 1113, 457),
  bar: [[1037, 457], [1113, 457], [1113, 511], [1090, 511], [1090, 505], [1068, 505], [1068, 511], [1037, 511]],
  cocktailNorth: box(1113, 422, 1151, 457),
  cocktailLounge: box(1120, 459, 1151, 551),
  loungeAisle: box(1112, 458, 1119.5, 553),
  storage: [[1056, 513], [1069, 513], [1069, 506], [1089, 506], [1089, 513], [1100, 513], [1100, 536], [1056, 536]],
  bathroom: box(1056, 539, 1077, 561),
  utility: box(1079, 539, 1100, 561),
  westCorridor: box(1032, 513, 1054, 581),
  southCorridor: [[1054, 563], [1102, 563], [1102, 513], [1112, 513], [1112, 581], [1054, 581]],
  whiteStairs: box(1112, 553, 1151, 581),
};

export const floor3: FloorPack = {
  source: { floor: '3F', sheet: 3, image: '/blueprints/kafe-3.jpg', size: [1600, 900],
    sha256: '546d5ad579805287533aee491374e1d72d3db7be47372ad9cfd2516d2cbc17cf' },
  rooms,
  regions: [
    { room: 'redStairs', finish: 'wood', grime: .2, tint: '#674739', polygon: box(968, 428, 996, 484) },
    { room: 'pianoRoom', finish: 'parquet', grime: .25, tint: '#664a3a',
      polygon: [[968, 484], [996, 484], [996, 512], [1032, 512], [1032, 582], [968, 582]] },
    { room: 'cigarLounge', finish: 'wood', grime: .35, tint: '#4e3b31',
      polygon: [[996, 458], [1013, 458], [1013, 478], [1036, 478], [1036, 512], [996, 512]] },
    { room: 'hatchRoom', finish: 'wood', grime: .35, tint: '#372922', polygon: box(1013, 458, 1036, 478) },
    { room: 'northWest', finish: 'parquet', grime: .2, tint: '#8e6650', polygon: box(996, 421, 1044, 458) },
    { room: 'backBar', finish: 'wood', grime: .3, tint: '#382a20', polygon: box(1044, 421, 1113, 458) },
    { room: 'bar', finish: 'parquet', grime: .25, tint: '#846249', polygon: box(1036, 458, 1113, 512) },
    { room: 'cocktailNorth', finish: 'parquet', grime: .2, tint: '#745341', polygon: box(1113, 421, 1153, 458) },
    { room: 'cocktailLounge', finish: 'parquet', grime: .2, tint: '#69493b', polygon: box(1119, 458, 1153, 552) },
    { room: 'loungeAisle', finish: 'stone', grime: .3, tint: '#b3a58e', polygon: box(1111, 457, 1120, 512) },
    { room: 'loungeAisle', finish: 'wood', grime: .3, tint: '#66523e', polygon: box(1111, 512, 1120, 553) },
    { room: 'storage', finish: 'parquet', grime: .3, tint: '#977559', polygon: box(1055, 505, 1101, 537) },
    { room: 'bathroom', finish: 'checker', grime: .3, tint: '#d8cdbb', polygon: box(1055, 537, 1078, 562) },
    { room: 'utility', finish: 'concrete', grime: .6, tint: '#6e665c', polygon: box(1078, 537, 1101, 562) },
    { room: 'westCorridor', finish: 'wood', grime: .3, tint: '#6c533f', polygon: box(1032, 512, 1055, 582) },
    { room: 'southCorridor', finish: 'wood', grime: .3, tint: '#8d765e',
      polygon: [[1055, 562], [1101, 562], [1101, 512], [1113, 512], [1113, 582], [1055, 582]] },
    { room: 'whiteStairs', finish: 'stone', grime: .35, tint: '#8a7660', polygon: box(1113, 552, 1153, 582) },
  ],
  walls: [
    { room: 'redStairs', finish: 'panel', tint: '#69453b' },
    { room: 'pianoRoom', finish: 'panel', tint: '#523530' },
    { room: 'cigarLounge', finish: 'panel', tint: '#5c4737' },
    { room: 'hatchRoom', finish: 'panel', tint: '#443429' },
    { room: 'northWest', finish: 'plaster', tint: '#b9946a' },
    { room: 'backBar', finish: 'panel', tint: '#43322a' },
    { room: 'bar', finish: 'panel', tint: '#614937' },
    { room: 'cocktailNorth', finish: 'plaster', tint: '#b9946a' },
    { room: 'cocktailLounge', finish: 'panel', tint: '#5a3a34' },
    { room: 'loungeAisle', finish: 'plaster', tint: '#c2a680' },
    { room: 'storage', finish: 'plaster', tint: '#c2a680' },
    { room: 'bathroom', finish: 'tile', tint: '#e2ddd0' },
    { room: 'utility', finish: 'block', tint: '#9c968a' },
    { room: 'westCorridor', finish: 'panel', tint: '#513c2e' },
    { room: 'southCorridor', finish: 'plaster', tint: '#c2a680' },
    { room: 'whiteStairs', finish: 'plaster', tint: '#cfc6b4' },
  ],
  stains: [
    { at: [1075, 492], radius: [22, 6], strength: .35 },
    { at: [1045, 560], radius: [7, 18], strength: .3 },
    { at: [1090, 548], radius: [10, 10], strength: .55 },
  ],
  props: [
    // Bar: the shallow U on the sheet, open to the south; the bartender side is walkable.
    item('bar-counter', 'bar', 'curvedBar', 'Curved bar counter', facing(1048, 483.5, 1101, 497, 'N'), 1.12, 'traced',
      { replaces: ['center-counter', 'west-return', 'east-return'] }),
    item('bar-stool-west', 'bar', 'stool', 'Bar stool', facing(1056.5, 463.5, 1059.5, 466.5, 'S'), .78, 'low'),
    item('bar-stool-east', 'bar', 'stool', 'Bar stool', facing(1089, 463.5, 1092, 466.5, 'S'), .78, 'low'),
    item('bar-art', 'bar', 'painting', 'Framed picture (dressing)', facing(1036.2, 464.5, 1036.7, 473.5, 'E'), 1.7, 'low', onWall),

    // Back bar, north of the pillars: nobody in the saved tracks gets in here.
    item('pillar-west', 'northWest', 'pillar', 'Square pillar', facing(1028.5, 448, 1036, 456.8, 'S'), 2.35, 'traced'),
    item('pillar-middle', 'backBar', 'pillar', 'Square pillar', facing(1059.5, 448.5, 1067, 456.8, 'S'), 2.35, 'traced'),
    item('pillar-east', 'backBar', 'pillar', 'Square pillar', facing(1091.5, 448.5, 1099, 456.8, 'S'), 2.35, 'traced'),
    item('back-shelves-west', 'backBar', 'backBar', 'Bottle shelves', facing(1047, 424, 1065, 431, 'S'), 2.3, 'inferred'),
    item('back-shelves-east', 'backBar', 'backBar', 'Bottle shelves', facing(1096.5, 424, 1111, 431, 'S'), 2.3, 'inferred'),
    item('back-booth', 'backBar', 'banquette', 'Dark booth between the shelves', facing(1068, 426, 1094, 437, 'S'), 1.2, 'traced',
      { replaces: ['dark-booth'] }),
    item('gold-table', 'backBar', 'roundTable', 'Small round brass table', facing(1071, 449.5, 1080, 457, 'S'), .75, 'traced'),
    item('gold-table-stool', 'backBar', 'stool', 'Stool', facing(1084, 451.5, 1087, 454.5, 'W'), .6, 'low'),

    // North west lounge
    item('nw-armchair', 'northWest', 'armchair', 'Dark armchair in the corner', { from: [1001, 425.5], to: [1005.5, 430], width: 6 }, .9, 'inferred'),
    item('nw-cabinet', 'northWest', 'cabinet', 'Dark sideboard on the north wall', facing(1030, 422.5, 1042, 426, 'S'), .95, 'inferred'),
    item('nw-sconce-a', 'northWest', 'wallLamp', 'Wall lamp', facing(1015.75, 421.6, 1018.75, 423.3, 'S'), 2, 'inferred', onWall),
    item('nw-sconce-b', 'northWest', 'wallLamp', 'Wall lamp', facing(1023.25, 421.6, 1026.25, 423.3, 'S'), 2, 'inferred', onWall),

    // Red Stairs: the brass rail drawn over the stairwell.
    item('stair-rail-long', 'redStairs', 'railing', 'Brass rail along the stair', facing(976, 441, 977, 460, 'E'), 1, 'traced'),
    item('stair-rail-return', 'redStairs', 'railing', 'Brass rail return', facing(977.5, 459.5, 991, 460.5, 'N'), 1, 'traced'),

    // Cigar lounge
    item('cigar-sofa', 'cigarLounge', 'cornerSofa', 'L-shaped leather sofa', facing(1015, 491.5, 1024, 510.5, 'E'), .85, 'traced',
      { replaces: ['short-side-counter'] }),
    item('cigar-table', 'cigarLounge', 'coffeeTable', 'Low table inside the sofa corner', facing(1024.5, 498.5, 1027.5, 507.5, 'W'), .45, 'inferred'),
    item('humidor', 'cigarLounge', 'humidor', 'Cigar cabinet on the east wall', facing(1029, 496.5, 1034.5, 510.5, 'W'), 1.8, 'inferred'),
    item('cigar-sconce', 'cigarLounge', 'wallLamp', 'Wall lamp', facing(997.2, 493, 999.2, 496, 'E'), 2, 'low', onWall),
    item('cigar-art', 'cigarLounge', 'painting', 'Framed picture (dressing)', facing(1021, 511.4, 1030, 511.9, 'N'), 1.7, 'low', onWall),

    // Piano room: quarter-round stage (height from saved tracks), round tables, one dark instrument.
    item('stage', 'pianoRoom', 'quarterStage', 'Quarter-round stage', facing(969.5, 545.5, 998.5, 578, 'E'), .45, 'traced',
      { heightFrom: 'tracks' }),
    item('piano', 'pianoRoom', 'piano', 'Dark instrument against the east divider', facing(1018, 521.5, 1031, 529, 'W'), 1.2, 'low'),
    item('table-west-a', 'pianoRoom', 'cafeTable', 'Small round table', facing(975.5, 521.5, 981.5, 527.5, 'E'), .74, 'traced', { variant: 1 }),
    item('table-west-b', 'pianoRoom', 'cafeTable', 'Small round table', facing(983, 525.5, 989, 531.5, 'W'), .74, 'traced', { variant: 1 }),
    item('table-mid', 'pianoRoom', 'cafeTable', 'Small round table', facing(1011.5, 541, 1017.5, 547, 'S'), .74, 'traced', { variant: 1 }),
    item('chair-mid-west', 'pianoRoom', 'chair', 'Chair', facing(1006.8, 540.7, 1010.4, 544.3, 'E'), .9, 'inferred'),
    item('chair-mid-east', 'pianoRoom', 'chair', 'Chair', facing(1018.2, 546.5, 1021.8, 550.1, 'N'), .9, 'inferred'),
    item('stage-sconce', 'pianoRoom', 'wallLamp', 'Wall lamp', facing(968.6, 551, 970.4, 554, 'E'), 2, 'low', onWall),

    // West landing strip below the red stairs
    item('west-table', 'pianoRoom', 'cabinet', 'Pale cabinet on the west wall', facing(969.5, 496, 973.2, 509.5, 'E'), .9, 'traced'),
    item('west-chairs', 'pianoRoom', 'armchair', 'Seat facing the cabinet', facing(987.5, 496.5, 993.5, 502.5, 'W'), .9, 'inferred'),

    // Cocktail north
    item('ne-counter-a', 'cocktailNorth', 'cabinet', 'Long pale counter under the window', facing(1146.4, 425, 1150, 436, 'W'), 0.9, 'traced'),
    item('ne-counter-b', 'cocktailNorth', 'cabinet', 'Long pale counter under the window', facing(1146.4, 436, 1150, 447, 'W'), 0.9, 'traced'),
    item('ne-lamp', 'cocktailNorth', 'tableLamp', 'Lamp on the counter', facing(1146.6, 439, 1149.2, 441.6, 'W'), 1.35, 'inferred', onWall),
    item('ne-sideboard', 'cocktailNorth', 'cabinet', 'Sideboard with small items', facing(1119, 422.5, 1131, 426, 'S'), .9, 'inferred'),

    // Cocktail lounge: three small tables. Tracks walk the east strip to the wall, so it stays flat.
    item('cocktail-table-a', 'cocktailLounge', 'cafeTable', 'Cocktail table', facing(1134, 472, 1140, 478, 'W'), .72, 'traced', { variant: 1 }),
    item('cocktail-table-b', 'cocktailLounge', 'cafeTable', 'Cocktail table', facing(1134, 495.5, 1140, 501.5, 'W'), .72, 'traced', { variant: 1 }),
    item('cocktail-table-c', 'cocktailLounge', 'cafeTable', 'Cocktail table', facing(1133, 519.5, 1139, 525.5, 'W'), .72, 'traced', { variant: 1 }),
    item('cocktail-art-a', 'cocktailLounge', 'painting', 'Framed picture (dressing)', facing(1150.8, 484, 1151.3, 492, 'W'), 1.7, 'low', onWall),
    item('cocktail-art-b', 'cocktailLounge', 'painting', 'Framed picture (dressing)', facing(1150.8, 511, 1151.3, 519, 'W'), 1.7, 'low', onWall),
    item('cocktail-art-c', 'cocktailLounge', 'painting', 'Framed picture (dressing)', facing(1150.8, 536, 1151.3, 544, 'W'), 1.7, 'low', onWall),
    item('cocktail-light-a', 'cocktailLounge', 'wallLamp', 'Wall lamp by the small tables', facing(1149.3, 474, 1151.3, 477, 'W'), 2, 'traced', onWall),
    item('cocktail-light-b', 'cocktailLounge', 'wallLamp', 'Wall lamp by the small tables', facing(1149.3, 504, 1151.3, 507, 'W'), 2, 'traced', onWall),
    item('cocktail-light-c', 'cocktailLounge', 'wallLamp', 'Wall lamp by the small tables', facing(1149.3, 526, 1151.3, 529, 'W'), 2, 'traced', onWall),

    // Storage room between the bar and the bathrooms: kept open, players run through it.
    item('storage-sconce', 'storage', 'wallLamp', 'Wall lamp', facing(1055.7, 521, 1057.5, 524, 'E'), 2, 'low', onWall),

    // Bathroom and utility
    item('toilet', 'bathroom', 'toilet', 'Toilet with red surround', facing(1072, 547.5, 1076.5, 550.5, 'W'), .8, 'inferred'),
    item('bathroom-basin', 'bathroom', 'washbasin', 'Wash basin', facing(1073, 555, 1076.5, 560, 'W'), .9, 'low'),
    item('utility-shelf', 'utility', 'openShelving', 'Shelving on the east wall', facing(1095, 541, 1099.5, 558, 'W'), 1.8, 'inferred'),
    item('utility-boxes', 'utility', 'boxStack', 'Stacked boxes', facing(1083, 551.5, 1092, 560, 'N'), .9, 'inferred'),

    // Corridors
    item('corridor-unit', 'westCorridor', 'cabinet', 'Dark unit against the divider', facing(1033.5, 530, 1037, 543, 'E'), 1, 'traced'),
    item('corridor-sconce', 'southCorridor', 'wallLamp', 'Wall lamp', facing(1071.5, 579.4, 1074.5, 581.4, 'N'), 2, 'low', onWall),
    item('stairs-sconce', 'whiteStairs', 'wallLamp', 'Wall lamp beside the stair', facing(1149.4, 561.5, 1151.4, 564.5, 'W'), 2, 'inferred', onWall),

    item('bar-pendant-a', 'bar', 'chandelier', 'Brass pendant over the bar', facing(1060, 486, 1066, 492, 'N'), 2.9, 'low', hung),
    item('bar-pendant-b', 'bar', 'chandelier', 'Brass pendant over the bar', facing(1083, 486, 1089, 492, 'N'), 2.9, 'low', hung),
  ],
  textiles: [
    textile('cocktail-border', 'cocktailLounge', 'plain', 'Pale boards along the windows', box(1143.5, 461, 1150.5, 550), 'traced', '#a07a4c'),
    textile('storage-strip', 'storage', 'plain', 'Pale strip players walk over', box(1093.5, 514, 1099, 534), 'low', '#d9d4c6'),
    textile('corridor-tarp', 'southCorridor', 'tarp', 'Blue patch players walk over', box(1102.5, 514.5, 1107.5, 535), 'low', '#2c3a62'),
    textile('back-runner', 'backBar', 'plain', 'Red runner', box(1046, 439.5, 1111, 448.5), 'traced', '#7c1412'),
    textile('landing-mat', 'redStairs', 'plain', 'Pale stair landing', box(970, 470.5, 993, 481), 'traced', '#c9b48c'),
    textile('stair-runner', 'redStairs', 'plain', 'Red stair carpet', box(970, 431, 988, 470), 'traced', '#861816'),
  ],
  // Fitted outward scale (research/rendering/floor_scale_sweep.mjs); pools raised so the dark rooms read.
  floorScale: 1.01,
  lights: ([
    pool(1072, 473, '#ffd09a', 1.15, 6),
    pool(1075, 490, '#ffbe72', .8, 4),
    pool(1078, 432, '#ffb474', .95, 4),
    pool(1076, 453, '#ffb060', .6, 2.5),
    pool(1017, 427, '#fff0d0', .7, 3),
    pool(1015, 440, '#ffc890', .7, 4),
    pool(981, 450, '#ff7a48', .8, 4),
    pool(1012, 495, '#ffb066', 1.05, 4),
    pool(985, 500, '#ffcb94', .95, 4.5),
    pool(984, 562, '#ff4a3a', .9, 4),
    pool(1012, 535, '#ffc28c', 1.15, 5.5),
    pool(982, 528, '#ffb060', .7, 2.5),
    pool(1144, 440, '#ffd9a0', 1, 3.5),
    pool(1144, 476, '#ffcf90', 1, 3),
    pool(1144, 505, '#ffcf90', 1, 3),
    pool(1144, 527, '#ffcf90', 1, 3),
    pool(1067, 548, '#eef4ff', .9, 3),
    pool(1090, 548, '#d8d0c0', .45, 2.5),
    pool(1078, 522, '#ffd8a8', .7, 4),
    pool(1044, 545, '#ffb870', .6, 3.5),
    pool(1085, 573, '#ffd8b0', .6, 4),
    pool(1130, 567, '#cfdcff', .7, 3.5),
  ] satisfies LightPool[]).map(light => ({ ...light, intensity: light.intensity * 1.45 })),
  stairwells: STAIRS_3F,
  // One row of the flight to the roof grazes the piano room's south wall, 1.4 to 2.4 m up.
  // The sheet draws no stair there.
  phantomStairs: [[[964, 580], [987, 580], [987, 587], [964, 587]]],
  phantomWalls: [],
};
