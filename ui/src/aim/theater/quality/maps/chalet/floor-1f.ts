/**
 * Chalet 1F, traced on the 1600x900 sheet 2. The red diagonal hatching is the sheet's
 * line-of-sight marking, not a floor finish: floor colours come from the unhatched strips.
 * Positions are read from one overhead sheet; heights and colours are estimates.
 * Decoration only: no cover or sight data.
 */
import type { FloorPack, PropRecord, TextileRecord } from '../../pack.ts';
import { box, facing, onWall, pool, records, region, tilted } from './common.ts';

/** Inner faces of each room and corridor. */
const rooms = {
  trophy: [[849, 42], [961, 42], [961, 82], [886, 82], [886, 88], [967, 88], [967, 42], [1073, 42], [1073, 177], [994, 177],
    [994, 121], [927, 121], [927, 177], [849, 177]],
  kitchenHall: box(930, 125, 990, 306),
  main: [[796, 184], [927, 184], [927, 307], [885, 307], [885, 404], [846, 404], [846, 376], [796, 376]],
  kitchen: box(994, 182, 1121, 374),
  dining: [[890, 312], [989, 312], [989, 381], [1070, 381], [1070, 524], [908, 524], [908, 408], [890, 408]],
  diningHall: [[846, 411], [903, 411], [903, 543], [862, 583], [846, 583]],
  barHall: [[650, 531], [846, 531], [846, 583], [712, 583], [689, 606], [689, 674], [638, 674], [638, 603], [650, 603]],
  libraryStairs: box(547, 531, 650, 603),
  mudroom: box(563, 468, 706, 526),
  gaming: [[547, 608], [634, 608], [634, 677], [685, 677], [685, 807], [547, 807]],
  bar: [[690, 608], [712, 588], [842, 588], [842, 807], [690, 807]],
  fireplace: [[848, 587], [861, 587], [905, 545], [905, 530], [986, 530], [986, 807], [848, 807]],
  barStock: box(547, 813, 718, 857),
  southStairs: box(722, 813, 986, 857),
} satisfies FloorPack['rooms'];

const { item, textile } = records<keyof typeof rooms>();
const hung = { mount: 'ceiling' } as const;
/** The dining chairs keep the pale upholstery the sheet shows. */
const diningChair = (row: number, i: number, x: number): PropRecord => item(`dining-chair-${row}-${i}`, 'dining', 'chair',
  'Pale dining chair', row ? facing(x - 5, 471.5, x + 5, 480.5, 'N') : facing(x - 5, 437, x + 5, 446, 'S'), .95, 'traced',
  { variant: 2, color: '#c9c0ac', replaces: [`dining-seat-${row}-${i}`] });

const props: PropRecord[] = [
  // Bar (bomb site)
  item('bar-counter', 'bar', 'barCounter', 'Long bar counter, mat behind it', facing(719.5, 701, 737.5, 773, 'E'), 1.45, 'traced',
    { replaces: ['pale-shelf'] }),
  item('bar-plant', 'bar', 'plant', 'Potted plant at the end of the bar', facing(719.5, 689, 730, 699.5, 'E'), .9, 'inferred'),
  item('bar-rug', 'bar', 'blockRug', 'Tan block-weave rug', facing(749, 695, 809, 763, 'N'), .11, 'traced'),
  item('bar-sofa-north', 'bar', 'sofa', 'Pale two-seat sofa, turned', tilted(746, 632.5, -.986, .167, 17, 35), .85, 'traced'),
  item('bar-sofa-top', 'bar', 'sofa', 'Sofa facing the low table', facing(806, 616.5, 839, 634.5, 'S'), .85, 'traced', { variant: 1 }),
  item('bar-table', 'bar', 'coffeeTable', 'Low dark table between the sofas', facing(813, 638.5, 828, 655.5, 'W'), .55, 'inferred',
    { variant: 1 }),
  item('bar-sofa-bottom', 'bar', 'sofa', 'Sofa facing the low table', facing(807, 659, 839.5, 677, 'N'), .85, 'traced', { variant: 1 }),
  item('bar-chimney', 'bar', 'stoneChimney', 'Stone back of the chimney', facing(826, 679, 842, 729, 'W'), 2.6, 'inferred',
    { variant: 1, unscaled: true }),
  item('bar-bench', 'bar', 'bench', 'Red bench, turned', tilted(800, 781.5, .906, -.42, 11, 35), .5, 'traced', { variant: 2 }),
  item('bar-jukebox', 'bar', 'jukebox', 'Lit cabinet in the cut corner', tilted(709, 601, .707, .707, 11, 16), 1.45, 'low'),
  item('bar-console', 'bar', 'table', 'Long wooden console on the west wall', { from: [699.5, 628], to: [699.5, 667], width: 15 },
    .9, 'traced'),
  item('bar-shelf', 'bar', 'cabinet', 'Narrow wall unit on the breakable wall', facing(690.5, 750, 696, 783, 'E'), 1.5, 'low',
    { ...onWall, variant: 3, color: '#5e3f28' }),
  item('bar-lamp-west', 'bar', 'wallLamp', 'Lamp on the south ledge', facing(720, 802.5, 725, 807, 'N'), 1.9, 'inferred', onWall),
  item('bar-lamp-east', 'bar', 'wallLamp', 'Lamp on the south ledge', facing(797, 802.5, 802, 807, 'N'), 1.9, 'inferred', onWall),

  // Gaming Room (bomb site)
  item('game-rug', 'gaming', 'curvedRug', 'Patchwork rug in the sofa nook', facing(562, 621, 618, 665, 'N'), .11, 'traced'),
  item('game-sofa', 'gaming', 'sofa', 'Cream sofa along the north wall', facing(586, 611, 619, 627.5, 'S'), .85, 'traced'),
  item('game-armchair', 'gaming', 'armchair', 'Cream armchair by the east wall', facing(618, 631, 633, 649, 'W'), .9, 'traced'),
  item('game-side-table', 'gaming', 'nightstand', 'Corner table with a warm top', facing(623, 613, 633, 624, 'W'), .9, 'inferred'),
  item('game-floor-lamp', 'gaming', 'floorLamp', 'Black round shade over the sofa corner', facing(611.5, 621.5, 621.5, 631.5, 'S'), 1.6,
    'inferred', { variant: 1 }),
  item('game-ledge-west', 'gaming', 'cabinet', 'Low wooden divider', facing(551, 670.5, 573, 677, 'S'), .9, 'traced'),
  item('game-ledge-east', 'gaming', 'cabinet', 'Low wooden divider', facing(614, 670.5, 633, 677, 'S'), .9, 'traced'),
  item('pool-table', 'gaming', 'poolTable', 'Pool table with two lamps over it', { from: [622.5, 711], to: [622.5, 761], width: 28 },
    .9, 'traced'),
  item('pool-lamp-a', 'gaming', 'ceilingLamp', 'Lamp over the table', facing(618, 718, 627, 727, 'S'), 2.6, 'traced', hung),
  item('pool-lamp-b', 'gaming', 'ceilingLamp', 'Lamp over the table', facing(618, 746, 627, 755, 'S'), 2.6, 'traced', hung),
  item('game-stool-a', 'gaming', 'stool', 'Small lit seat by the west wall', facing(553.5, 704, 561, 711.5, 'E'), .7, 'low', { variant: 1 }),
  item('game-stool-b', 'gaming', 'stool', 'Small lit seat by the west wall', facing(555, 719.5, 562.5, 727, 'E'), .7, 'low', { variant: 1 }),
  item('game-cue-rack', 'gaming', 'cueRack', 'Wooden rack on the breakable wall', facing(681, 748, 685, 782, 'W'), 1.35, 'low', onWall),
  item('game-south-case', 'gaming', 'cabinet', 'Dark unit at the west end of the ledge', facing(562, 797.5, 584, 804.5, 'N'), .8,
    'inferred', { variant: 1 }),
  item('game-bench-a', 'gaming', 'bench', 'Long pale bench along the south wall', facing(586, 797.5, 634, 804.5, 'N'), .8, 'inferred',
    { variant: 2 }),
  item('game-bench-b', 'gaming', 'bench', 'Long pale bench along the south wall', facing(635, 797.5, 683, 804.5, 'N'), .8, 'inferred',
    { variant: 2 }),

  // Dining Room (bomb site)
  item('dining-rug', 'dining', 'blockRug', 'Tan block-weave rug under the table', facing(952, 431, 1018.5, 489, 'E'), .11, 'traced'),
  item('dining-table', 'dining', 'longTable', 'Long dining table with a runner and two folded cloths',
    { from: [957.5, 458.7], to: [1015, 458.7], width: 24 }, .9, 'traced', { replaces: ['dining-table'] }),
  diningChair(0, 0, 968), diningChair(0, 1, 984.5), diningChair(0, 2, 1001),
  diningChair(1, 0, 968), diningChair(1, 1, 984), diningChair(1, 2, 1001),
  item('dining-planter', 'dining', 'planter', 'Trough with yellow-green leaves', facing(1043, 424, 1062, 473, 'W'), 1.1, 'traced',
    { variant: 1 }),
  item('dining-chest', 'dining', 'woodChest', 'Large slatted wooden chest', facing(1027, 489, 1058, 520, 'W'), .8, 'low'),
  item('dining-lamp-a', 'dining', 'wallLamp', 'Orange light on the south wall', facing(1004, 517, 1009, 521.5, 'N'), 1.8, 'low', onWall),
  item('dining-lamp-b', 'dining', 'wallLamp', 'Orange light on the south wall', facing(1032, 517, 1037, 521.5, 'N'), 1.8, 'low', onWall),
  item('nook-rug', 'dining', 'curvedRug', 'Patchwork rug at the hallway mouth', facing(905, 357, 949, 406, 'E'), .11, 'traced',
    { variant: 1 }),
  item('nook-planter', 'dining', 'planter', 'Plants along the nook wall', facing(890.5, 332, 899, 398, 'E'), 1, 'traced'),

  item('nook-ledge', 'dining', 'cabinet', 'Low wooden ledge with leaves', facing(954, 368.5, 984, 376, 'N'), .7, 'inferred'),

  // Kitchen (bomb site)
  item('kitchen-island', 'kitchen', 'kitchenIsland', 'Dark island with hob, plate and board',
    facing(1040, 271, 1063, 336, 'W'), 1.05, 'traced'),
  item('island-stool-a', 'kitchen', 'stool', 'Stool at the island', facing(1029, 288, 1037.5, 296.5, 'E'), .7, 'inferred', { variant: 1 }),
  item('island-stool-b', 'kitchen', 'stool', 'Stool at the island', facing(1029, 303, 1037.5, 311.5, 'E'), .7, 'inferred', { variant: 1 }),
  item('island-stool-c', 'kitchen', 'stool', 'Stool at the island', facing(1029, 318, 1037.5, 326.5, 'E'), .7, 'inferred', { variant: 1 }),
  item('kitchen-bench', 'kitchen', 'bench', 'Pale planks beside the island', facing(1031, 249, 1041, 287, 'W'), .45, 'low', { variant: 0 }),
  item('kitchen-stool-north', 'kitchen', 'stool', 'Black round stool', facing(1077.5, 279, 1086, 287.5, 'W'), .7, 'inferred'),
  item('kitchen-stool-south', 'kitchen', 'stool', 'Black round stool', facing(1077.5, 325, 1086, 333.5, 'W'), .7, 'inferred'),
  item('kitchen-flue', 'kitchen', 'copperTank', 'Copper tank and flue', facing(1100, 230, 1112, 255, 'W'), 2.4, 'inferred'),
  item('wood-range', 'kitchen', 'stove', 'Dark iron range with a glowing mouth', facing(1099.5, 257, 1112.5, 276, 'W'), 1.15,
    'inferred', { variant: 1 }),
  item('kitchen-dresser', 'kitchen', 'cabinet', 'Open unit beside the range', facing(1102, 277, 1112, 295, 'W'), 1.5, 'low',
    { variant: 2 }),
  item('kitchen-sink', 'kitchen', 'kitchenSink', 'Steel sink run on the east wall', facing(1099.5, 297, 1112.5, 328, 'W'), 1.2,
    'traced'),
  item('kitchen-stove', 'kitchen', 'stove', 'Cooker with two pots', facing(1099.5, 330, 1112.5, 357, 'W'), 1.1, 'traced', { variant: 0 }),
  item('kitchen-south', 'kitchen', 'kitchenCounter', 'Wooden counter along the south wall', facing(1055, 361.5, 1109, 373.5, 'N'),
    1.25, 'traced', { variant: 1 }),
  item('corner-hutch-a', 'kitchen', 'cabinet', 'Wooden unit across the cut corner', tilted(1076.5, 196.5, -.7, .714, 9, 33), 1.1,
    'low'),
  item('corner-hutch-b', 'kitchen', 'cabinet', 'Wooden unit across the cut corner', tilted(1100, 220, -.7, .714, 9, 33), 1.1, 'low'),

  // Kitchen hallway
  item('hall-console', 'kitchenHall', 'cabinet', 'Thin wooden shelf on the north wall', facing(934, 126, 973, 134, 'S'), .85, 'low'),
  item('hall-lamp', 'kitchenHall', 'wallLamp', 'Lamp at the end of the red hallway', facing(950, 125.2, 955, 129.5, 'S'), 1.9,
    'inferred', onWall),

  // Main hall
  item('main-rug', 'main', 'curvedRug', 'Patchwork rug in the hall', facing(838, 234, 884, 293, 'N'), .11, 'traced'),
  item('main-bench', 'main', 'coffeeTable', 'Red low table on the rug', tilted(861.5, 257, .922, .387, 11, 27), .55, 'traced',
    { variant: 2, color: '#8c3426' }),
  item('main-chest', 'main', 'crate', 'Red box by the west wall', facing(799, 216, 816, 232, 'E'), .6, 'low', { color: '#8c3426' }),
  item('main-lamp', 'main', 'wallLamp', 'Lamp on the north wall', facing(840, 184.5, 845, 189, 'S'), 1.9, 'inferred', onWall),

  // Trophy rooms
  item('trophy-plinth', 'trophy', 'trophyPlinth', 'Square display in the middle', facing(966, 92, 997, 119.5, 'S'), 1.15, 'inferred'),
  item('trophy-stand', 'trophy', 'displayCase', 'Narrow stand above the display', facing(988, 56, 1001, 84, 'W'), 1.2, 'inferred',
    { variant: 2 }),
  item('trophy-shelf', 'trophy', 'bookshelf', 'Ornament shelf along the north wall', facing(970, 43, 1018, 52, 'S'), 1.5, 'inferred'),
  item('trophy-case', 'trophy', 'displayCase', 'Display table with red and white pieces', facing(1035, 128, 1066, 143, 'N'), 1.1,
    'traced', { variant: 2 }),
  item('trophy-head-a', 'trophy', 'antlerMount', 'Mounted head on the east wall', facing(1061, 62, 1073, 78, 'W'), 1.85, 'low', onWall),
  item('trophy-head-b', 'trophy', 'antlerMount', 'Mounted head on the east wall', facing(1061, 118, 1073, 134, 'W'), 1.85, 'low',
    { ...onWall, variant: 1 }),
  item('trophy-head-c', 'trophy', 'antlerMount', 'Mounted head on the east wall', facing(1061, 154, 1073, 170, 'W'), 1.85, 'low', onWall),

  // Mudroom
  item('mud-bench', 'mudroom', 'bench', 'Wooden boot bench on the north wall', facing(614, 470.5, 655, 481.5, 'S'), .85, 'traced'),
  item('mud-shelf', 'mudroom', 'cabinet', 'Low unit in the north-east corner', facing(677, 470.5, 703, 480, 'S'), .8, 'inferred'),
  item('mud-freezer', 'mudroom', 'woodChest', 'Cream chest with a dark lid', facing(671, 485, 704, 515, 'W'), .9, 'low', { variant: 1 }),
  item('mud-boots', 'mudroom', 'boots', 'Boots left on the floor', facing(625, 483, 640, 495, 'E'), .3, 'low'),
  item('mud-rack-a', 'mudroom', 'cabinet', 'Low orange rack on the south wall', facing(631, 519, 648, 525, 'N'), .7, 'low'),
  item('mud-rack-b', 'mudroom', 'cabinet', 'Low orange rack on the south wall', facing(657, 519, 674, 525, 'N'), .7, 'low'),

  // Library stairs and Bar hallway
  item('stairs-planter', 'libraryStairs', 'planter', 'Plants along the west wall', facing(548, 543, 556, 598, 'E'), 1, 'traced'),
  item('hall-armchair', 'barHall', 'armchair', 'Armchair turned out from the cut wall', tilted(696, 587, -.707, -.707, 14, 15), .95,
    'inferred', { variant: 1 }),
  item('hall-radiator', 'barHall', 'radiator', 'Dark unit on the north wall', facing(723, 531.5, 753, 535.5, 'S'), .7, 'low'),
  item('hall-planter', 'barHall', 'planter', 'Leafy trough along the north wall', facing(761, 532, 842, 545, 'S'), 1.1, 'traced'),

  // Dining hallway
  item('dhall-planter', 'diningHall', 'planter', 'Plants along the west wall', facing(847, 449, 861, 541, 'E'), 1, 'traced'),

  // Fireplace Room
  item('fire-chimney', 'fireplace', 'stoneChimney', 'River-stone fireplace on the west wall', facing(848.5, 678, 890, 728, 'E'), 2.6,
    'inferred'),
  item('fire-rug', 'fireplace', 'curvedRug', 'Patchwork rug before the fire', facing(891, 675, 934, 729, 'N'), .11, 'traced'),
  item('fire-sofa-north', 'fireplace', 'sofa', 'Pale sofa, turned toward the fire', tilted(920.7, 631, -.707, .707, 17, 34), .85,
    'traced'),
  item('fire-sofa-east', 'fireplace', 'sofa', 'Long pale sofa facing the fire', facing(937, 676, 956, 729, 'W'), .85, 'traced'),
  item('fire-sofa-south', 'fireplace', 'sofa', 'Pale sofa facing the rug', facing(901, 751, 935, 770, 'N'), .85, 'traced'),
  item('fire-sideboard', 'fireplace', 'cabinet', 'Wooden sideboard on the east wall', facing(973, 566, 983.5, 604, 'W'), 1.25,
    'traced'),
  item('fire-plant-a', 'fireplace', 'plant', 'Small potted plant', facing(870, 582, 880, 592, 'E'), .9, 'inferred'),
  item('fire-plant-b', 'fireplace', 'plant', 'Small potted plant', facing(904, 548, 914, 558, 'E'), .9, 'inferred', { variant: 3 }),
  item('fire-planter', 'fireplace', 'planter', 'Lit plants along the west wall', facing(849, 592, 862, 672, 'E'), 1, 'traced'),
  item('fire-lamp-a', 'fireplace', 'wallLamp', 'Lamp on the east wall', facing(981, 712, 985.5, 717, 'W'), 1.9, 'low', onWall),
  item('fire-lamp-b', 'fireplace', 'wallLamp', 'Lamp on the east wall', facing(981, 793, 985.5, 798, 'W'), 1.9, 'low', onWall),

  // Bar Stock: one shelf run along the south wall.
  item('stock-sack', 'barStock', 'boxStack', 'White sack', facing(580, 843.5, 590, 854, 'N'), .55, 'low'),
  item('stock-cases-a', 'barStock', 'boxStack', 'Pale cases in a row', facing(595, 842.5, 624, 855, 'N'), 1.1, 'traced', { variant: 2 }),
  item('stock-cases-b', 'barStock', 'boxStack', 'Pale cases in a row', facing(625, 842.5, 653, 855, 'N'), .95, 'traced', { variant: 2 }),
  item('stock-crate', 'barStock', 'crate', 'Grey flight case', facing(655, 840, 674, 854, 'N'), .8, 'inferred', { variant: 2 }),
  item('stock-keg-a', 'barStock', 'barrel', 'Keg', facing(676, 840, 685, 849, 'N'), .7, 'inferred', { variant: 1 }),
  item('stock-keg-b', 'barStock', 'barrel', 'Keg', facing(686, 840, 695, 849, 'N'), .7, 'inferred', { variant: 1 }),
  item('stock-bottles', 'barStock', 'crateStack', 'Crates of yellow bottles', facing(697, 842.5, 716, 854.5, 'N'), .85, 'inferred'),

  // Passage under the south stairs: a low ledge the sheet draws.
  item('under-ledge-a', 'southStairs', 'bench', 'Dark low ledge', facing(742, 846, 788, 855, 'N'), .45, 'low', { variant: 1 }),
  item('under-ledge-b', 'southStairs', 'bench', 'Dark low ledge', facing(790, 846, 832, 855, 'N'), .45, 'low', { variant: 1 }),
];

const textiles: TextileRecord[] = [
  textile('hall-runner', 'kitchenHall', 'plain', 'Red runner', box(934, 188, 986, 268), '#53231e'),
  textile('pool-mat', 'gaming', 'plain', 'Warm panel under the pool table', box(596, 705, 654, 769), '#85552e'),
  textile('mud-mat', 'mudroom', 'rubber', 'Grey entrance mat with tracked-in snow', box(584, 471, 616, 520)),
  textile('kitchen-mat', 'kitchen', 'striped', 'Red-striped mat by the counter', box(1070, 302, 1092, 328)),
];

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 2, image: '/blueprints/chalet-2.jpg', size: [1600, 900],
    sha256: 'e226a7de9966f9ca46ec34d9d933e262626a97cbcb0fb995336c3b642a6962ef' },
  rooms,
  regions: [
    region('trophy', 'wood', .25, '#5b4232', box(846, 40, 1077, 179)),
    region('kitchenHall', 'wood', .25, '#584134', box(928, 122, 992, 308)),
    region('main', 'wood', .3, '#544437', [[794, 182], [929, 182], [929, 309], [887, 309], [887, 406], [843, 406], [843, 378], [794, 378]]),
    region('kitchen', 'tile', .35, '#9a8b7c', box(992, 180, 1124, 377)),
    region('dining', 'wood', .25, '#5f5146', [[887, 309], [992, 309], [992, 378], [1073, 378], [1073, 527], [905, 527], [905, 410], [887, 410]]),
    region('diningHall', 'wood', .3, '#4d4240', [[844, 408], [905, 408], [905, 545], [863, 586], [844, 586]]),
    region('barHall', 'wood', .3, '#4a4040', [[648, 528], [848, 528], [848, 586], [713, 586], [692, 607], [692, 677], [635, 677], [635, 601],
      [648, 601]]),
    region('libraryStairs', 'wood', .3, '#4c443f', box(544, 528, 652, 606)),
    region('mudroom', 'tile', .55, '#a9a196', box(560, 465, 708, 528)),
    region('gaming', 'wood', .25, '#634533', [[544, 605], [636, 605], [636, 675], [687, 675], [687, 810], [544, 810]]),
    region('bar', 'wood', .25, '#55463b', [[688, 607], [711, 585], [844, 585], [844, 810], [688, 810]]),
    region('fireplace', 'wood', .2, '#60493a', [[846, 585], [861, 585], [903, 543], [903, 527], [989, 527], [989, 810], [846, 810]]),
    region('barStock', 'concrete', .5, '#8f857a', box(544, 810, 720, 860)),
    region('southStairs', 'wood', .5, '#43342a', box(720, 810, 989, 860)),
  ],
  walls: [
    { room: 'trophy', finish: 'panel', tint: '#6d4a32' },
    { room: 'kitchenHall', finish: 'panel', tint: '#70483a' },
    { room: 'main', finish: 'plank', tint: '#8a6544' },
    { room: 'kitchen', finish: 'plaster', tint: '#c9b89b' },
    { room: 'dining', finish: 'plank', tint: '#8a6343' },
    { room: 'diningHall', finish: 'plank', tint: '#7d5a40' },
    { room: 'barHall', finish: 'plank', tint: '#7d5a40' },
    { room: 'libraryStairs', finish: 'plank', tint: '#76533a' },
    { room: 'mudroom', finish: 'plank', tint: '#9b7a55' },
    { room: 'gaming', finish: 'panel', tint: '#7a4c30' },
    { room: 'bar', finish: 'plank', tint: '#7e5a3e' },
    { room: 'fireplace', finish: 'plank', tint: '#8a6040' },
    { room: 'barStock', finish: 'plaster', tint: '#a2978a' },
    { room: 'southStairs', finish: 'plank', tint: '#5d432f' },
  ],
  stains: [
    { at: [600, 495], radius: [18, 22], strength: .55 }, // snow melt on the mudroom mat
    { at: [1070, 355], radius: [22, 14], strength: .4 },
    { at: [1025, 420], radius: [20, 18], strength: .35 }, // debris by the dining window
    { at: [820, 560], radius: [20, 12], strength: .25 },
  ],
  props,
  textiles,
  lights: [
    // Bar and Gaming
    pool(728, 735, '#ffe2b0', 1.35, 5),
    pool(782, 740, '#ffd6a0', .8, 4.5),
    pool(815, 650, '#ffd2a0', .9, 4.5),
    pool(708, 605, '#8fc4ff', .8, 3),
    pool(760, 800, '#ffc48a', .7, 4),
    pool(622, 736, '#ffae55', 1.6, 4.6),
    pool(600, 640, '#ffd4a0', 1.05, 4.2),
    pool(570, 790, '#ffc080', .6, 4),
    // Dining and Kitchen
    pool(985, 458, '#ffe6c4', 1.35, 5),
    pool(1045, 400, '#cfdcff', .7, 4),
    pool(1030, 505, '#ffa860', .7, 3.6),
    pool(930, 380, '#ffdcae', .8, 4.2),
    pool(1085, 215, '#ffb04a', 1.45, 4),
    pool(1055, 305, '#fff0d8', 1.2, 4.8),
    pool(1010, 250, '#ffd8a8', .6, 4),
    // Trophy, halls, mudroom
    pool(890, 140, '#ffd9ac', 1.05, 4.5),
    pool(985, 90, '#ffd4a0', 1.1, 4),
    pool(1045, 140, '#ffb880', .8, 3.6),
    pool(905, 60, '#bcd0ff', .7, 4),
    pool(958, 210, '#ffc89a', .8, 4),
    pool(860, 250, '#e6e8ff', 1.05, 5),
    pool(855, 345, '#ffd8b0', .7, 4),
    pool(635, 500, '#fff0d4', 1.3, 4),
    pool(600, 565, '#c2d2ff', .9, 4),
    pool(740, 552, '#b8ccff', .8, 4),
    pool(800, 545, '#ffd28a', 1, 3.4),
    pool(665, 640, '#ffdcb4', .7, 4),
    pool(875, 480, '#ffdcae', .9, 4.6),
    // Fireplace room
    pool(893, 704, '#ff7a26', 1.8, 3.6),
    pool(915, 700, '#ffc890', .9, 5),
    pool(915, 620, '#ffd8ae', .9, 4.5),
    pool(970, 625, '#ff9050', .8, 3.5),
    pool(855, 618, '#ffd070', .9, 3),
    pool(940, 560, '#ffd2a4', .6, 4),
    pool(925, 780, '#ffc48c', .7, 4),
    // Stock and stairs
    pool(640, 838, '#ffe0b4', 1, 4.5),
    pool(780, 838, '#ffb478', .6, 3.6),
    pool(900, 838, '#ffa264', .9, 4),
  ],
  /**
   * Mined flights leading up from 1F (research/map3d/stairs/chalet.json), each board the
   * median mined height of its 0.25 m slice. World metres, heights above 1F. The trophy and
   * south flights have treads outside the north and south walls: saved climbs went there, so
   * those boards are drawn too.
   */
  stairwells: [
    { id: 'library', look: 'wood', runs: [
      { box: [-13.625, -12.125, -11.125, -9.625], climb: 'W', heights: [.2, .4, .2, .4, .6, .8, .8, 1, 1.2, 1.4] },
      { box: [-15.375, -12.125, -13.625, -7.375], climb: null, heights: [1.6] },
      { box: [-13.625, -9.875, -9.375, -7.375], climb: 'E', heights: [2, 2.2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.6, 3.8, 4, 4.2, 4.2,
        4.2, 4.4] },
      { box: [-11.625, -10.875, -10.625, -9.625], climb: null, heights: [4] },
    ] },
    { id: 'trophy', look: 'wood', runs: [
      { box: [1.625, 17.875, 4.625, 19.625], climb: 'N', heights: [.2, .2, .2, .4, .6, .8, .8] },
      { box: [1.625, 19.625, 4.375, 21.875], climb: null, heights: [1] },
      { box: [4.375, 19.125, 9.375, 22.125], climb: 'E', heights: [1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.8,
        4, 4.2, 4.2, 4.2, 4.4] },
      { box: [6.375, 22.125, 9.375, 23.125], climb: 'E', heights: [.4, .6, 1, 1.4, 2, 2.4, 2.6, 2.8, 3.2, 3.8, 4, 4.2] },
    ] },
    { id: 'south', look: 'wood', runs: [
      { box: [1.125, -27.125, 7.875, -24.375], climb: 'W', heights: [.2, .2, .4, .6, .8, 1, 1.2, 1.4, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6,
        2.8, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.2, 4.2, 4.4] },
      { box: [.625, -28.125, 3.125, -27.125], climb: 'W', heights: [.8, 1.8, 1.8, 1.8, 1.8, 2, 2.2, 2.6, 2.8, 3] },
      { box: [5.125, -28.375, 5.625, -27.125], climb: null, heights: [.2] },
    ] },
  ],
  /** Print highlights mined as walls where the sheet draws furniture. */
  phantomWalls: [
    { prop: 'bar-counter', a: [737, 714], b: [737, 750] },
    { prop: 'bar-rug', a: [753, 758], b: [771, 758] },
    { prop: 'bar-rug', a: [771, 760], b: [776, 760] },
    { prop: 'bar-rug', a: [764, 728], b: [777, 728] },
    { prop: 'bar-rug', a: [764, 734], b: [777, 734] },
    { prop: 'bar-rug', a: [764, 743], b: [777, 743] },
    { prop: 'bar-rug', a: [775, 702], b: [775, 761] },
    { prop: 'fire-sofa-north', a: [917, 632], b: [927, 647] },
    { prop: 'fire-chimney', a: [849, 678], b: [881, 678] },
    { prop: 'fire-planter', a: [849, 632], b: [851, 609] },
    { prop: 'game-bench-a', a: [585, 799], b: [604, 799] },
    { prop: 'game-south-case', a: [560, 803], b: [604, 803] },
    { prop: 'game-ledge-east', a: [615, 674], b: [632, 674] },
    { prop: 'mud-rack-a', a: [630, 523], b: [648, 523] },
    { prop: 'stock-bottles', a: [701, 848], b: [722, 848] },
  ],
  // The mined flight west of the south stairs climbs outside the wall; the sheet draws a stock room there.
  phantomStairs: [[[540, 812], [728, 812], [728, 862], [750, 862], [750, 900], [540, 900]]],
  // Refit with research/rendering/floor_scale_sweep.mjs; see the placement doc.
  floorScale: 1.02,
};
