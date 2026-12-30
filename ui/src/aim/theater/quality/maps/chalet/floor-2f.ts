/**
 * Chalet 2F, traced on the 1600x900 sheet 3. The red diagonal hatching is the sheet's
 * line-of-sight marking, not a floor finish. The south-east room is open to the Fireplace
 * Room below, so it is a void and the 1F sofas seen through it are not repeated here.
 * Positions are read from one overhead sheet; heights and colours are estimates.
 * Decoration only: no cover or sight data.
 */
import type { FloorPack, PropRecord, TextileRecord } from '../../pack.ts';
import { box, facing, onWall, pool, records, region, tilted } from './common.ts';

/** Inner faces of each room and corridor. */
const rooms = {
  stairRoom: box(848, 31, 1081, 170),
  master: [[933, 175], [1128, 175], [1128, 379], [995, 379], [995, 245], [933, 245]],
  closet: box(933, 250, 991, 311),
  bathroom: box(794, 175, 927, 310),
  piano: [[795, 315], [992, 315], [992, 376], [904, 376], [904, 529], [795, 529]],
  office: [[908, 381], [1076, 381], [1076, 531], [992, 531], [992, 611], [908, 611]],
  libraryHall: box(540, 533, 904, 611),
  library: [[542, 616], [647, 616], [647, 690], [746, 690], [746, 819], [542, 819]],
  libraryEntry: box(653, 616, 746, 682),
  mezzanine: [[753, 616], [991, 616], [991, 680], [830, 680], [830, 744], [847, 744], [847, 874], [753, 874]],
  chimneyHead: box(832, 683, 892, 742),
  balcony: [[998, 536], [1080, 536], [1080, 625], [1073, 625], [1073, 799], [998, 799]],
} satisfies FloorPack['rooms'];

const { item, textile } = records<keyof typeof rooms>();
const red = '#8c2f2c';

const props: PropRecord[] = [
  // Master Bedroom (bomb site)
  item('bed', 'master', 'bed', 'Bed under a red and cream quilt, head to the east wall', facing(1083, 265, 1119, 299, 'W'), 1.1,
    'traced'),
  item('bed-night-north', 'master', 'nightstand', 'Bedside table with a lamp', facing(1109, 250, 1119, 261.5, 'W'), .95, 'traced'),
  item('bed-night-south', 'master', 'nightstand', 'Bedside table', facing(1109, 303, 1119, 314.5, 'W'), .95, 'traced'),
  item('bed-case', 'master', 'woodChest', 'Low dark case at the foot of the bed', facing(1057, 248, 1074, 271, 'E'), .45, 'low'),
  item('master-sofa', 'master', 'sofa', 'Pale two-seat sofa', facing(957, 202, 992, 221, 'S'), .85, 'traced'),
  item('master-table', 'master', 'coffeeTable', 'Low frame in front of the sofa', facing(960, 222, 986, 232, 'S'), .45, 'inferred',
    { variant: 1 }),
  item('master-desk', 'master', 'dresser', 'Wooden unit across the cut corner', tilted(1101, 204, -.707, .707, 10, 33), 1,
    'inferred'),
  item('master-bench', 'master', 'cabinet', 'Long pale seat under the north window', facing(941, 176, 981, 183, 'S'), .7,
    'inferred', { color: '#a98a60' }),
  item('master-lamp-a', 'master', 'wallLamp', 'Lamp on the east wall', facing(1123, 235, 1128, 240, 'W'), 1.9, 'traced', onWall),
  item('master-lamp-b', 'master', 'wallLamp', 'Lamp on the east wall', facing(1123, 320, 1128, 325, 'W'), 1.9, 'traced', onWall),

  // Office (bomb site)
  item('office-sofa-north', 'office', 'sofa', 'Pale sofa against the north wall', facing(911, 383, 942, 401, 'S'), .85, 'traced'),
  item('office-sofa', 'office', 'sofa', 'Pale sofa, turned', tilted(970, 434, -.25, .97, 19, 35), .85, 'traced', { variant: 0 }),
  item('office-rug', 'office', 'curvedRug', 'Patchwork rug', facing(964, 428, 1011, 486, 'N'), .11, 'traced'),
  item('office-desk', 'office', 'desk', 'Dark desk with scattered papers', facing(1016, 438, 1031, 474, 'E'), 1.2, 'inferred',
    { variant: 1 }),
  item('office-chair', 'office', 'officeChair', 'Chair at the desk', facing(1033, 449, 1044, 460, 'W'), 1.1, 'low', { variant: 1 }),
  item('office-shelf-north', 'office', 'bookshelf', 'Bookcase along the east wall', facing(1064, 420, 1073, 470, 'W'), 1.9,
    'inferred', { variant: 2 }),
  item('office-shelf-south', 'office', 'bookshelf', 'Bookcase along the east wall', facing(1064, 473, 1073, 523, 'W'), 1.9,
    'inferred', { variant: 2 }),
  item('office-bench', 'office', 'cabinet', 'Dark low unit on the south wall', facing(995, 519, 1025, 529, 'N'), .8, 'traced',
    { variant: 1 }),
  item('office-books', 'office', 'papers', 'Books on the floor', facing(918, 471, 936, 495, 'E'), .12, 'traced'),
  item('office-plant', 'office', 'plant', 'Potted plant in the corner', facing(911, 519, 921, 529, 'E'), 1.1, 'traced'),
  item('office-papers', 'office', 'papers', 'Heap of loose papers', facing(956, 556, 978, 606, 'E'), .12, 'traced', { variant: 1 }),
  item('office-hearth', 'office', 'fireplace', 'White surround on the east wall', facing(980, 563, 991, 590, 'W'), 1.05, 'low',
    { variant: 2 }),
  item('office-lamp', 'office', 'wallLamp', 'Lamp on the east wall', facing(1071, 404, 1076, 409, 'W'), 1.9, 'inferred', onWall),

  // Bathroom
  item('bath-tub', 'bathroom', 'cornerTub', 'Large corner bathtub', facing(796, 177, 856, 243, 'S'), .65, 'traced'),
  item('bath-vanity', 'bathroom', 'washbasin', 'Long vanity on the south wall', facing(858, 298, 891, 309, 'N'), 1.8, 'traced',
    { replaces: ['middle-pad'] }),
  item('bath-toilet', 'bathroom', 'toilet', 'Toilet', facing(898.5, 296, 907, 308, 'N'), .8, 'traced'),
  item('bath-basket', 'bathroom', 'trashBin', 'White basket by the vanity', facing(838, 291, 849, 302, 'N'), .65, 'low', { variant: 2 }),
  item('bath-lamp', 'bathroom', 'wallLamp', 'Light above the tub', facing(843, 175, 848, 179.5, 'S'), 1.9, 'inferred', onWall),

  // Piano landing
  item('piano', 'piano', 'piano', 'Grand piano, keys to the south', { from: [837.5, 439], to: [837.5, 479], width: 27 }, 1.1,
    'traced', { variant: 2, replaces: ['long-platform'] }),
  item('piano-rug', 'piano', 'curvedRug', 'Patchwork rug under the piano', facing(809, 424, 855, 483, 'N'), .11, 'traced'),
  item('piano-stool', 'piano', 'bench', 'Piano bench', facing(829, 483.5, 847, 491, 'N'), .5, 'inferred', { variant: 2 }),
  item('piano-sideboard', 'piano', 'cabinet', 'Wooden sideboard on the north wall', facing(845, 316, 878, 326, 'S'), .95, 'traced'),
  item('piano-art-a', 'piano', 'painting', 'Framed cards on the stub wall', facing(801, 388, 813, 390, 'S'), 1.5, 'low', onWall),
  item('piano-art-b', 'piano', 'painting', 'Framed cards on the stub wall', facing(816, 388, 828, 390, 'S'), 1.5, 'low',
    { ...onWall, variant: 1 }),
  item('piano-planter-a', 'piano', 'planter', 'Plants along the east wall', facing(894, 394, 903, 437, 'W'), .9, 'traced'),
  item('piano-planter-b', 'piano', 'planter', 'Plants along the east wall', facing(894, 472, 903, 517, 'W'), .9, 'traced'),
  item('corridor-planter', 'piano', 'planter', 'Plants along the office wall', facing(912, 368, 984, 375.5, 'N'), .8, 'traced'),

  // Library hallway
  item('hall-bench-west', 'libraryHall', 'bench', 'Red bench with papers', facing(686, 537, 718, 548.5, 'S'), .5, 'traced',
    { variant: 2, color: red }),
  item('hall-bench-east', 'libraryHall', 'bench', 'Red bench with papers', facing(772, 537, 804, 548.5, 'S'), .5, 'traced',
    { variant: 2, color: red, replaces: ['inset-case'] }),
  item('hall-planter-west', 'libraryHall', 'planter', 'Plants along the west wall', facing(543, 550, 553, 602, 'E'), .9, 'traced'),
  item('hall-planter-a', 'libraryHall', 'planter', 'Planter by the library door', facing(656, 600, 684, 609, 'N'), .9, 'traced'),
  item('hall-planter-b', 'libraryHall', 'planter', 'Planter between the windows', facing(716, 600, 754, 607, 'N'), .9, 'traced'),
  item('hall-planter-c', 'libraryHall', 'planter', 'Long planter', facing(806, 600, 886, 609, 'N'), .9, 'traced'),

  // Library
  item('lib-rug', 'library', 'curvedRug', 'Patchwork rug', facing(575, 621, 636, 661, 'E'), .11, 'traced'),
  item('lib-globe', 'library', 'globe', 'Round object in the corner, read as a globe', facing(549, 618, 562, 631, 'E'), 1.1, 'low'),
  item('lib-planter', 'library', 'planter', 'Lit plants beside the rug', facing(638, 627, 646, 680, 'W'), .9, 'traced'),
  item('lib-stand-a', 'library', 'readingStand', 'Red-topped stand with a sheet', facing(584, 726, 600, 742, 'S'), 1, 'inferred'),
  item('lib-stand-b', 'library', 'readingStand', 'Red-topped stand with a sheet', facing(636.5, 726, 652, 742, 'S'), 1, 'inferred'),
  item('lib-stand-c', 'library', 'readingStand', 'Red-topped stand with a sheet', facing(681.5, 724.5, 697.5, 741, 'S'), 1, 'inferred'),
  item('lib-case-a-west', 'library', 'bookshelf', 'Free-standing bookcase', facing(581, 779, 589.5, 815, 'W'), 1.9, 'inferred'),
  item('lib-case-a-east', 'library', 'bookshelf', 'Free-standing bookcase', facing(589.5, 779, 598, 815, 'E'), 1.9, 'inferred'),
  item('lib-case-b-west', 'library', 'bookshelf', 'Free-standing bookcase', facing(635, 779, 643.5, 815, 'W'), 1.9, 'inferred'),
  item('lib-case-b-east', 'library', 'bookshelf', 'Free-standing bookcase', facing(643.5, 779, 652, 815, 'E'), 1.9, 'inferred'),
  item('lib-books-west', 'library', 'papers', 'Books and loose pages on the floor', facing(550, 770, 578, 812, 'E'), .12, 'traced'),
  item('lib-books-mid', 'library', 'papers', 'Books and loose pages on the floor', facing(601, 766, 632, 808, 'E'), .12, 'traced',
    { variant: 2 }),
  item('lib-books-rug', 'library', 'papers', 'Pages trailing north', facing(604, 738, 628, 764, 'E'), .12, 'traced', { variant: 3 }),
  item('lib-table', 'library', 'readingTable', 'Long red table with open books', facing(683, 780, 697, 812, 'W'), 1.15, 'traced'),
  item('lib-screen', 'library', 'screenCabinet', 'Wooden unit with a dark screen', facing(706, 788, 740, 813, 'N'), .8, 'low'),
  item('entry-papers', 'libraryEntry', 'papers', 'Papers by the corridor wall', facing(655, 624, 679, 648, 'E'), .12, 'traced',
    { variant: 4 }),
  item('entry-cabinet', 'libraryEntry', 'cabinet', 'Small dark unit', facing(655, 617.5, 663, 627, 'E'), .8, 'low'),

  // Mezzanine
  item('mezz-rug', 'mezzanine', 'curvedRug', 'Patchwork rug', facing(825, 618, 884, 659, 'E'), .11, 'traced', { variant: 1 }),
  item('mezz-sideboard', 'mezzanine', 'cabinet', 'Sideboard against the chimney wall', facing(819, 689, 829, 722, 'W'), .95, 'traced'),
  item('mezz-planter', 'mezzanine', 'planter', 'Planter in the south-west corner', facing(755, 855, 776, 871, 'N'), .9, 'traced'),
  item('mezz-ledge', 'mezzanine', 'bench', 'Low ledge along the south wall', facing(789, 862, 840, 872, 'N'), .45, 'inferred',
    { variant: 1 }),

  // Stone breast continuing up from the fireplace below.
  item('chimney-head', 'chimneyHead', 'stoneChimney', 'Chimney continuing from the fireplace below',
    facing(845, 686, 888, 731, 'E'), 2.3, 'inferred', { variant: 1, unscaled: true }),

  // Top room with the trophy stairs
  item('stair-rail-south', 'stairRoom', 'railing', 'Rail round the stair opening', { from: [893, 119.5], to: [893, 123], width: 92 },
    1.05, 'inferred'),
  item('stair-planter-a', 'stairRoom', 'planter', 'Planter beside the patterned mat', facing(1012, 47, 1019, 84, 'E'), .8, 'traced'),
  item('stair-planter-b', 'stairRoom', 'planter', 'Planter below the patterned mat', facing(1029, 113, 1063, 121, 'N'), .8, 'traced'),
  item('stair-plant-a', 'stairRoom', 'plant', 'Potted plant under the north wall', facing(888, 34, 898, 44, 'S'), 1.1, 'traced'),
  item('stair-plant-b', 'stairRoom', 'plant', 'Potted plant under the north wall', facing(947, 34, 957, 44, 'S'), 1.1, 'traced',
    { variant: 3 }),
  item('stair-plant-c', 'stairRoom', 'plant', 'Potted plant by the window', facing(1001, 34, 1011, 44, 'S'), 1.1, 'traced'),
  item('stair-plant-d', 'stairRoom', 'plant', 'Plant in the west corner', facing(850, 125, 862, 137, 'E'), 1.2, 'traced', { variant: 2 }),
  item('stair-step', 'stairRoom', 'bench', 'Pale low step below the opening', facing(899, 124, 926, 131.5, 'S'), .4, 'low'),

  // East balcony
  item('balcony-bench', 'balcony', 'bench', 'Wooden bench along the rail', facing(1053, 547, 1064, 590, 'W'), .85, 'inferred'),
  item('balcony-box', 'balcony', 'woodChest', 'Wooden box on the balcony', facing(1048, 596, 1069, 621, 'W'), .7, 'inferred'),
  item('balcony-bucket', 'balcony', 'barrel', 'Small red drum', facing(1037, 609, 1046, 619, 'W'), .6, 'low', { variant: 2 }),
  item('balcony-chair-a', 'balcony', 'chair', 'Wooden chair in the snow', facing(1000, 712, 1011, 723, 'E'), .9, 'inferred'),
  item('balcony-chair-b', 'balcony', 'chair', 'Wooden chair in the snow', facing(1000, 729, 1011, 740, 'E'), .9, 'inferred'),
];

const textiles: TextileRecord[] = [
  textile('bed-rug', 'master', 'persian', 'Ochre patterned rug under the bed', box(1053, 243, 1118, 321), '#8a5a24'),
  textile('bath-mat', 'bathroom', 'striped', 'Striped bath mat', [[852, 223], [868, 238], [852, 252], [836, 237]]),
  textile('stair-mat', 'stairRoom', 'persian', 'Pale patterned mat', box(1020, 47, 1064, 112), '#a0705a'),
];

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 3, image: '/blueprints/chalet-3.jpg', size: [1600, 900],
    sha256: '2e10e467624310fdac0f52f55abd50143466d275f32dad31cc91e2879cf1ee8f' },
  rooms,
  regions: [
    region('stairRoom', 'wood', .25, '#564234', box(846, 29, 1084, 173)),
    region('master', 'wood', .2, '#6a4c36', [[931, 173], [1131, 173], [1131, 381], [993, 381], [993, 247], [931, 247]]),
    region('closet', 'wood', .4, '#4c3a2e', box(929, 247, 993, 314)),
    region('bathroom', 'tile', .3, '#a59b92', box(791, 173, 929, 312)),
    region('piano', 'wood', .25, '#453a3c', [[792, 312], [994, 312], [994, 378], [906, 378], [906, 532], [792, 532]]),
    region('office', 'wood', .2, '#634735', [[906, 378], [1078, 378], [1078, 534], [994, 534], [994, 613], [906, 613]]),
    region('libraryHall', 'wood', .3, '#463c3e', box(537, 530, 906, 613)),
    region('library', 'wood', .25, '#5a3f30', [[539, 613], [650, 613], [650, 688], [749, 688], [749, 822], [539, 822]]),
    region('libraryEntry', 'wood', .3, '#453a38', box(650, 613, 749, 685)),
    region('mezzanine', 'wood', .25, '#5c4334', [[749, 613], [994, 613], [994, 683], [832, 683], [832, 743], [849, 743], [849, 877],
      [749, 877]]),
    region('chimneyHead', 'stone', .4, '#6d665e', box(832, 683, 892, 743)),
    region('balcony', 'snow', .2, '#c9cbd0', [[996, 534], [1084, 534], [1084, 628], [1075, 628], [1075, 802], [996, 802]]),
  ],
  walls: [
    { room: 'stairRoom', finish: 'panel', tint: '#6d4a32' },
    { room: 'master', finish: 'plank', tint: '#94694a' },
    { room: 'closet', finish: 'plank', tint: '#7a583c' },
    { room: 'bathroom', finish: 'tile', tint: '#d8d2c6' },
    { room: 'piano', finish: 'plank', tint: '#80593c' },
    { room: 'office', finish: 'panel', tint: '#74472e' },
    { room: 'libraryHall', finish: 'plank', tint: '#7d5a40' },
    { room: 'library', finish: 'panel', tint: '#6a432b' },
    { room: 'libraryEntry', finish: 'plank', tint: '#765238' },
    { room: 'mezzanine', finish: 'plank', tint: '#8a6040' },
    { room: 'chimneyHead', finish: 'block', tint: '#80786e' },
    { room: 'balcony', finish: 'plank', tint: '#8a6d50' },
  ],
  stains: [
    { at: [1025, 690], radius: [14, 40], strength: .3 }, // boards showing through the balcony snow
    { at: [590, 800], radius: [30, 18], strength: .3 },
    { at: [965, 585], radius: [20, 28], strength: .25 },
  ],
  props,
  textiles,
  lights: [
    // Master Bedroom and Office
    pool(1105, 260, '#ffc070', 1.3, 4),
    pool(1105, 320, '#ffb060', .9, 3.4),
    pool(975, 215, '#ffd8ac', 1, 4.5),
    pool(1040, 300, '#ffdcb0', .9, 5),
    pool(1100, 205, '#ffb46a', .9, 3.5),
    pool(985, 450, '#ffdcb4', 1.1, 5),
    pool(1045, 455, '#ffc27a', 1, 4),
    pool(950, 575, '#ffd2a0', .9, 4.5),
    pool(925, 400, '#ffe0bc', .7, 4),
    // Bathroom, stair room
    pool(845, 195, '#fff0d8', 1.3, 4.5),
    pool(875, 280, '#ffe6c8', .9, 4),
    pool(880, 140, '#a8d4e8', .8, 4),
    pool(1040, 80, '#ffd4a0', 1.1, 4.5),
    pool(950, 100, '#ffd0a0', .7, 4),
    // Piano, halls, library
    pool(835, 450, '#e8e4ff', 1.1, 4.5),
    pool(865, 345, '#ffd8b0', .8, 4.5),
    pool(900, 470, '#ffe2a8', .8, 3.4),
    pool(720, 570, '#d8dcff', .9, 4.5),
    pool(830, 595, '#ffd28a', 1, 3.8),
    pool(600, 570, '#c2d2ff', .8, 4),
    pool(605, 645, '#ffb878', 1.1, 4),
    pool(620, 735, '#ffdcb4', 1, 4.5),
    pool(715, 770, '#ffc890', 1.1, 4.5),
    pool(575, 795, '#ffd6ac', .7, 4),
    pool(700, 645, '#cfdcff', .7, 3.6),
    // Mezzanine and balcony
    pool(860, 650, '#ffd8b0', .9, 5),
    pool(800, 760, '#ffcf9c', .9, 5),
    pool(800, 850, '#ffb880', .6, 4),
    pool(865, 710, '#ff9a48', .9, 3.5),
    pool(1030, 600, '#ffe4c4', .7, 4),
    pool(1035, 740, '#d8e4ff', .7, 5),
  ],
  stairwells: [],
  phantomWalls: [
    // The sheet shows seats across these short spans, with continuous floor around them.
    { prop: 'office-sofa-north', a: [920.947, 376.919], b: [920.947, 391.979] },
    { prop: 'office-sofa', a: [961.336, 421.928], b: [974.685, 444.005] },
    { prop: 'office-sofa', a: [974.172, 426.207], b: [984.611, 443.834] },
    // Short mined spans inside the two freestanding library cases.
    { prop: 'lib-case-a-east', a: [590.820, 791.760], b: [596.981, 807.334] },
    { prop: 'lib-case-b-west', a: [638.397, 783.032], b: [638.397, 808.874] },
  ],
  // The climb from 1F through the library window runs outside the wall; the sheet draws a snow roof there.
  phantomStairs: [box(540, 826, 750, 900)],
  // Open to the Fireplace Room below, and over the trophy stairs.
  voids: [
    [[892, 686], [994, 686], [994, 873], [850, 873], [850, 744], [892, 744]],
    [[849, 42], [966, 42], [966, 80], [944, 80], [944, 118], [849, 118]],
  ],
  extraFloor: [box(996, 626, 1074, 801)],
  // The published double seat is a 1F sofa seen through the opening.
  suppress: ['double-seat'],
  floorScale: 1.05,
};
