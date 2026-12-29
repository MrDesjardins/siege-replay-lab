/**
 * Oregon 2F, traced on the 1600x900 sheet 3: Kids' Dorms, Dorms Main Hall, Master, Trophy,
 * Armory, Attic, Tower Stairs, the Small Tower, the Office and the roof terrace between
 * them. The red diagonal bands are the sheet's line-of-sight floor marking, not carpet; the
 * furniture under them was read after averaging the hatch out, so it is less certain.
 */
import type { Vec2 } from '../../../../types';
import type { FloorPack } from '../../pack.ts';
import { COOL, GREEN, NEUTRAL, WARM, box, facing, item, onWall, outline, pool, region, textile } from './shared.ts';

/** The roof terrace, west of the dorms and around the Small Tower and Office. */
const terrace: Vec2[] = [[453, 415], [635, 415], [635, 666], [453, 666], [453, 592], [568, 592], [568, 469], [453, 469]];

const rooms: FloorPack['rooms'] = {
  smallTower: box(372, 479, 488, 584),
  office: box(492, 479, 560, 584),
  terrace,
  kidsDorms: box(643, 441, 783, 531),
  dormsMain: box(643, 535, 768, 630),
  whiteStairs: box(643, 636, 762, 674),
  dormNook: box(772, 573, 859, 630),
  dormAlcove: box(812, 636, 859, 667),
  dormHall: box(787, 499, 859, 569),
  landing: box(787, 441, 863, 495),
  attic: box(866, 317, 915, 495),
  towerStairs: [[861, 216], [970, 216], [970, 312], [806, 312], [806, 272], [861, 272]],
  trophy: box(866, 499, 929, 569),
  master: box(866, 573, 929, 667),
  armoryCorridor: box(933, 499, 961, 682),
  armory: box(966, 537, 1047, 631),
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 3, image: '/blueprints/oregon-3.jpg', size: [1600, 900],
    sha256: '5182ea2d437998b3a4f903248a4acd698296326009f8eb59f96db58a02169c06' },
  rooms,
  regions: [
    region('smallTower', 'concrete', .6, '#7a7164', box(370, 477, 490, 586)),
    region('office', 'wood', .5, '#72604c', box(490, 477, 562, 586)),
    region('terrace', 'concrete', .35, '#99968d', terrace),
    region('kidsDorms', 'wood', .35, '#7c5a42', box(641, 439, 785, 533)),
    region('dormsMain', 'wood', .35, '#74503a', box(641, 533, 770, 632)),
    region('dormsMain', 'wood', .35, '#74503a', box(768, 533, 787, 571)),
    region('whiteStairs', 'wood', .45, '#63483a', box(641, 634, 764, 676)),
    region('dormNook', 'wood', .35, '#6d4c38', box(770, 571, 861, 632)),
    region('dormAlcove', 'wood', .4, '#62442f', box(810, 634, 861, 669)),
    region('dormHall', 'wood', .35, '#77563e', box(785, 497, 861, 571)),
    region('landing', 'concrete', .55, '#8d8472', box(785, 439, 866, 497)),
    region('attic', 'concrete', .65, '#857a68', box(864, 315, 917, 497)),
    region('towerStairs', 'wood', .55, '#5f6148', [[859, 214], [972, 214], [972, 314], [804, 314], [804, 270], [859, 270]]),
    region('trophy', 'wood', .4, '#6a4532', box(864, 497, 931, 571)),
    region('master', 'wood', .35, '#70503a', box(864, 571, 931, 669)),
    region('armoryCorridor', 'wood', .45, '#765a42', box(931, 497, 963, 684)),
    region('armory', 'wood', .45, '#634a39', box(964, 535, 1049, 633)),
  ],
  walls: [
    { room: 'smallTower', finish: 'block', tint: '#9a9182' },
    { room: 'office', finish: 'plaster', tint: '#b0a38a' },
    { room: 'kidsDorms', finish: 'plaster', tint: '#b59f86' },
    { room: 'dormsMain', finish: 'plaster', tint: '#ab9880' },
    { room: 'whiteStairs', finish: 'plank', tint: '#d5cdba' },
    { room: 'dormNook', finish: 'plaster', tint: '#ab9880' },
    { room: 'dormAlcove', finish: 'plaster', tint: '#ab9880' },
    { room: 'dormHall', finish: 'plank', tint: '#8a6c4c' },
    { room: 'landing', finish: 'plaster', tint: '#b8ad94' },
    { room: 'attic', finish: 'plank', tint: '#80694b' },
    { room: 'towerStairs', finish: 'plank', tint: '#77724f' },
    { room: 'trophy', finish: 'panel', tint: '#75503a' },
    { room: 'master', finish: 'panel', tint: '#76583e' },
    { room: 'armoryCorridor', finish: 'plank', tint: '#80603f' },
    { room: 'armory', finish: 'plank', tint: '#6d5036' },
  ],
  stains: [
    { at: [890, 430], radius: [16, 28], strength: .4 },
    { at: [830, 465], radius: [20, 14], strength: .35 },
    { at: [520, 560], radius: [20, 14], strength: .35 },
    { at: [590, 500], radius: [18, 30], strength: .2 },
  ],
  props: [
    // Kids' Dorms: four small beds and a low dresser.
    item('kid-bed-n', 'kidsDorms', 'kidBed', 'Child bed', facing(702, 444, 718, 464, 'S'), .75, 'inferred', { variant: 0 }),
    item('kid-bed-mid', 'kidsDorms', 'kidBed', 'Child bed', facing(688, 489, 714, 505, 'E'), .75, 'traced', { variant: 1 }),
    item('kid-bed-w', 'kidsDorms', 'kidBed', 'Child bed', facing(645, 462, 664, 476, 'E'), .75, 'low', { variant: 2 }),
    item('kid-bed-e', 'kidsDorms', 'kidBed', 'Child bed', facing(767, 481, 782, 506, 'S'), .75, 'inferred', { variant: 3 }),
    item('kid-dresser', 'kidsDorms', 'dresser', 'Low drawers', facing(755, 483, 764, 503, 'W'), .9, 'inferred', { variant: 1 }),
    item('kid-papers', 'kidsDorms', 'litter', 'Drawings on the floor', facing(724, 508, 750, 526, 'S'), .08, 'low'),

    // Dorms Main Hall: two cabin bunks, night table, dresser, table and shelves.
    item('bunk-w', 'dormsMain', 'bunkBed', 'Bunk bed', facing(657, 575, 672, 601, 'S'), 1.6, 'inferred', { variant: 0 }),
    item('bunk-e', 'dormsMain', 'bunkBed', 'Bunk bed', facing(673.5, 575, 688.5, 601, 'S'), 1.6, 'inferred', { variant: 1 }),
    item('bunk-stand', 'dormsMain', 'nightstand', 'Night table with a lamp', facing(667, 560, 680, 571, 'S'), .9, 'inferred',
      { variant: 0 }),
    item('dorm-dresser', 'dormsMain', 'dresser', 'Dresser on the north wall', facing(710, 536.5, 729, 547, 'S'), 1.1, 'inferred',
      { variant: 0, replaces: ['striped-unit'] }),
    item('dorm-table', 'dormsMain', 'table', 'Table with things on it', facing(707, 596, 729, 615, 'S'), 1, 'inferred', { variant: 0 }),
    item('dorm-shelf', 'dormsMain', 'bookshelf', 'Shelves on the stub wall', facing(757, 573, 767, 599, 'W'), 1.8, 'inferred',
      { variant: 0 }),
    item('dorm-bench-w', 'whiteStairs', 'bench', 'Low bench along the south wall', facing(694, 663, 724, 672, 'N'), .45, 'low',
      { variant: 0 }),
    item('dorm-bench-e', 'whiteStairs', 'bench', 'Low bench along the south wall', facing(727, 663, 757, 672, 'N'), .45, 'low',
      { variant: 0 }),
    item('nook-bed', 'dormNook', 'kidBed', 'Small bed', facing(815, 586, 842, 601, 'W'), .75, 'inferred', { variant: 0 }),
    item('nook-shelf', 'dormNook', 'openShelving', 'Dark shelf', facing(844, 603, 855, 624, 'W'), 1.2, 'low', { variant: 1 }),
    item('alcove-table', 'dormAlcove', 'table', 'Small table', facing(825, 642, 842, 655, 'S'), .65, 'low', { variant: 0 }),
    item('hall-stool', 'dormHall', 'stool', 'Stool', facing(813, 528, 821, 536, 'S'), .5, 'low', { variant: 1 }),
    item('hall-papers', 'dormHall', 'litter', 'Scraps', facing(828, 540, 852, 562, 'S'), .08, 'low'),

    // Landing and Attic: a fallen mattress, boxes, loose boards.
    item('landing-boards', 'landing', 'lumber', 'Loose boards', facing(826, 471, 850, 490, 'S'), .3, 'inferred', { variant: 2 }),
    item('attic-box', 'attic', 'boxStack', 'Box', facing(869, 344, 882, 360, 'E'), .7, 'traced'),
    item('attic-mattress', 'attic', 'oldMattress', 'Bare mattress', { from: [881, 434], to: [897, 409], width: 18 }, .2, 'inferred'),
    item('attic-boards', 'attic', 'lumber', 'Loose boards', facing(886, 452, 908, 488, 'N'), .3, 'inferred', { variant: 2 }),
    item('attic-picture', 'attic', 'painting', 'Framed board on the east wall', facing(912, 353, 914.5, 370, 'W'), 1.6, 'low', onWall),

    // Tower Stairs: crates, sacks and casks either side of the well.
    item('tower-cabinet', 'towerStairs', 'cabinet', 'Pale shelf unit', facing(949, 259, 961, 269, 'W'), .9, 'inferred',
      { variant: 1, replaces: ['tower-shelf'] }),
    item('tower-casks', 'towerStairs', 'barrel', 'Casks on the east side', facing(945, 236, 960, 256, 'W'), .95, 'traced', { variant: 1 }),
    item('tower-junk', 'towerStairs', 'lumber', 'Boards and scrap', facing(942, 270, 961, 285, 'W'), .35, 'inferred', { variant: 2 }),
    item('tower-crate-s', 'towerStairs', 'crate', 'Brown crate', facing(944, 287, 960, 300, 'W'), .6, 'traced', { variant: 0 }),
    item('tower-crate-n', 'towerStairs', 'crate', 'Box by the stairs', facing(910, 219, 922, 232, 'S'), .5, 'inferred', { variant: 0 }),
    item('tower-orange', 'towerStairs', 'crateStack', 'Orange crates', facing(828, 275, 848, 286, 'S'), .8, 'traced',
      { variant: 0, color: '#b5651f' }),
    item('tower-sacks', 'towerStairs', 'pallet', 'Sacks on a pallet', facing(812, 288, 838, 303, 'S'), .6, 'inferred', { variant: 2 }),

    // Trophy room: a long dark outline pushed askew, boards and a box.
    item('trophy-table', 'trophy', 'table', 'Long table standing askew', { from: [869, 547], to: [904, 531], width: 21 }, .76,
      'inferred', { variant: 3 }),
    item('trophy-boards', 'trophy', 'lumber', 'Loose sticks and boards', facing(871, 501, 912, 516, 'E'), .25, 'inferred', { variant: 2 }),
    item('trophy-box', 'trophy', 'crate', 'Brown box', facing(908, 533, 920, 544, 'S'), .4, 'inferred', { variant: 0 }),

    // Master: the big bed, its night table and a wardrobe.
    item('master-bed', 'master', 'bed', 'Double bed', facing(878, 621, 905, 646, 'W'), 1.05, 'traced', { variant: 1 }),
    item('master-stand', 'master', 'nightstand', 'Night table', facing(906, 610, 916, 620, 'W'), .9, 'inferred', { variant: 2 }),
    item('master-wardrobe', 'master', 'wardrobe', 'Wardrobe', facing(917, 577, 927, 602, 'W'), 2.1, 'inferred', { variant: 2 }),

    // Armory: racks on the east wall, the weapon table and a case on the floor.
    item('weapon-bench', 'armory', 'weaponBench', 'Table of weapons and ammunition', facing(984, 555, 1011, 586, 'W'), 1.15, 'traced'),
    item('rack-n', 'armory', 'weaponRack', 'Weapon rack', facing(1033, 543, 1046, 576, 'W'), 1.9, 'inferred'),
    item('rack-s', 'armory', 'weaponRack', 'Weapon rack', facing(1033, 596, 1046, 629, 'W'), 1.9, 'inferred'),
    item('rifle-case', 'armory', 'rifleCase', 'Long case on the floor', facing(976, 616, 1005, 626, 'N'), .18, 'traced'),

    item('corridor-rail', 'armoryCorridor', 'railing', 'Rail at the head of the stairs', facing(934, 596, 957, 599, 'N'), 1, 'inferred',
      { variant: 0 }),
    item('corridor-scraps', 'armoryCorridor', 'litter', 'Scraps', facing(937, 505, 957, 535, 'S'), .08, 'low'),

    // Office.
    item('office-desk', 'office', 'desk', 'Desk with papers', facing(496, 536, 519, 551, 'S'), 1.2, 'traced', { variant: 1 }),
    item('office-chair', 'office', 'officeChair', 'Chair at the desk', facing(503, 553, 512, 562, 'N'), 1, 'inferred', { variant: 3 }),
    item('office-boxes', 'office', 'boxStack', 'Boxes', facing(536, 557, 556, 572, 'S'), .8, 'inferred'),
    item('office-shelf', 'office', 'cabinet', 'Low shelf on the south wall', facing(505, 575, 540, 582, 'N'), .8, 'low', { variant: 1 }),
    item('office-papers', 'office', 'litter', 'Papers', facing(520, 520, 552, 550, 'S'), .08, 'traced'),

    // Roof terrace: plant, pallet and building debris.
    item('terrace-unit', 'terrace', 'generator', 'Roof plant unit', facing(484, 441, 499, 468, 'S'), .9, 'inferred', { variant: 1 }),
    item('terrace-pallet', 'terrace', 'pallet', 'Pallet', facing(506, 625, 533, 650, 'S'), .3, 'traced', { variant: 0 }),
    item('terrace-planks', 'terrace', 'lumber', 'Loose planks', facing(552, 620, 592, 660, 'S'), .3, 'traced', { variant: 2 }),
    item('terrace-beam', 'terrace', 'lumber', 'Yellow and black beam', { from: [553, 596], to: [562, 612], width: 4 }, .14,
      'traced', { variant: 1 }),
    item('terrace-timber', 'terrace', 'lumber', 'Timber lying', { from: [575, 463], to: [590, 453], width: 4 }, .12, 'traced',
      { variant: 0 }),
  ],
  textiles: [
    textile('kids-rug', 'kidsDorms', 'persian', 'Rug by the north beds', box(722, 448, 761, 480), 'low', '#5d4450'),
    textile('landing-tarp', 'landing', 'tarp', 'Blue tarp', box(826, 445, 861, 466), 'traced', '#33548a'),
    textile('tower-mat', 'smallTower', 'rubber', 'Dark mat on the walkway', box(461, 519, 484, 566), 'traced', '#232526'),
    textile('mark-n-1', 'terrace', 'plain', 'Yellow roof marking', box(527, 448, 551, 449.5), 'traced', '#c2a12c'),
    textile('mark-n-2', 'terrace', 'plain', 'Yellow roof marking', box(527, 468.5, 551, 470), 'traced', '#c2a12c'),
    textile('mark-n-3', 'terrace', 'plain', 'Yellow roof marking', box(527, 449.5, 528.5, 468.5), 'traced', '#c2a12c'),
    textile('mark-n-4', 'terrace', 'plain', 'Yellow roof marking', box(549.5, 449.5, 551, 468.5), 'traced', '#c2a12c'),
    textile('mark-s-1', 'terrace', 'plain', 'Yellow roof marking', box(457, 592.5, 479, 594), 'traced', '#c2a12c'),
    textile('mark-s-2', 'terrace', 'plain', 'Yellow roof marking', box(457, 602.5, 479, 604), 'traced', '#c2a12c'),
    textile('mark-s-3', 'terrace', 'plain', 'Yellow roof marking', box(477.5, 594, 479, 602.5), 'traced', '#c2a12c'),
  ],
  lights: [
    pool(410, 540, WARM, 1, 3.5), pool(468, 540, NEUTRAL, 1.1, 3.5), pool(525, 510, WARM, 1.1, 3.5), pool(530, 560, WARM, .9, 3),
    pool(590, 450, NEUTRAL, .8, 5), pool(540, 630, NEUTRAL, .8, 5), pool(600, 560, NEUTRAL, .7, 5),
    pool(700, 480, WARM, 1.5, 5), pool(755, 500, WARM, .9, 3.5),
    pool(680, 570, WARM, 1.3, 4.5), pool(740, 585, WARM, 1.3, 4), pool(720, 655, WARM, .9, 3),
    pool(815, 600, WARM, 1.1, 3.5), pool(835, 650, WARM, .8, 3), pool(823, 535, WARM, 1.1, 4),
    pool(826, 470, NEUTRAL, 1.2, 4), pool(890, 355, NEUTRAL, 1, 3.5), pool(890, 440, WARM, 1, 4),
    pool(935, 255, GREEN, 1.6, 4), pool(830, 292, WARM, 1.4, 3.5), pool(885, 295, GREEN, .9, 3),
    pool(897, 535, WARM, 1.3, 4), pool(897, 625, WARM, 1.4, 4),
    pool(947, 540, COOL, .9, 3.5), pool(1000, 570, WARM, 1.5, 4.5), pool(1025, 610, NEUTRAL, 1, 3.5),
  ],
  stairwells: [],
  // The floor-hatch outline in the Armory, published as walls.
  phantomWalls: outline('rifle-case', [[[1005.1, 603.1], [1005.1, 620]], [[1026.5, 602], [1026.5, 620.1]],
    [[1006.9, 600.5], [1025, 600.5]], [[1007.1, 622.1], [1025, 622.1]]]),
  // Open to the floor below: the Small Tower, and the three stairs that arrive on this floor.
  voids: [
    [[373, 479], [430, 479], [430, 505], [445, 505], [445, 584], [373, 584]],
    box(863, 218, 905, 270),
    box(643, 636, 690, 674),
    box(933, 601, 961, 682),
  ],
  // The published footprint leaves out the roof terrace and the two rooms west of it.
  extraFloor: [terrace, box(370, 477, 490, 586), box(490, 477, 562, 586)],
};
