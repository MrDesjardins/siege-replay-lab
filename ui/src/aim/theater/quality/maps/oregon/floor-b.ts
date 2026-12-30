/**
 * Oregon basement, traced on the 1600x900 sheet 1: Tower Stairs, Pillar, Blue, Basement
 * Corridor, Supply Room, Laundry Room, Freezer and the stair rooms. The solid red floor of
 * the Supply Room is real paint on the sheet, not the hatch overlay of the upper floors.
 */
import type { FloorPack } from '../../pack.ts';
import { COOL, NEUTRAL, WARM, box, facing, item, onWall, pool, region, textile } from './shared.ts';
import { STAIRS_B } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  towerStairs: box(835, 219, 893, 296),
  pillarRoom: [[791, 300], [933, 300], [933, 345], [880, 345], [880, 387], [791, 387]],
  cubby: box(882, 349, 933, 388),
  blueRoom: [[937, 298], [1013, 298], [1013, 389], [1001, 389], [1001, 486], [937, 486]],
  basementCorridor: box(791, 394, 836, 517),
  supply: [[840, 392], [933, 392], [933, 515], [894, 515], [894, 477], [840, 477]],
  closet: box(840, 481, 890, 515),
  laundry: [[791, 522], [946, 522], [946, 570], [903, 570], [903, 593], [791, 593]],
  southStore: box(846, 597, 903, 675),
  armoryStairs: box(907, 574, 935, 675),
  freezer: [[642, 516], [747, 516], [747, 433], [787, 433], [787, 581], [642, 581]],
  whiteStairs: [[642, 583], [691, 583], [691, 615], [716, 615], [716, 651], [642, 651]],
};

export const floorB: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/oregon-1.jpg', size: [1600, 900],
    sha256: '42d692423cf49f9f72bf61a56f2c5f90bc421ced6210b619a888e1360b97e36d' },
  rooms,
  regions: [
    region('towerStairs', 'concrete', .55, '#6f7678', box(833, 217, 895, 298)),
    region('pillarRoom', 'concrete', .65, '#706557', [[789, 298], [935, 298], [935, 347], [882, 347], [882, 389], [789, 389]]),
    region('cubby', 'concrete', .6, '#765f4c', box(880, 347, 935, 390)),
    region('blueRoom', 'concrete', .7, '#66686a', [[935, 296], [1015, 296], [1015, 391], [1003, 391], [1003, 488], [935, 488]]),
    region('basementCorridor', 'concrete', .7, '#7a6a52', box(789, 392, 838, 519)),
    region('supply', 'carpet', .45, '#6e3328', [[838, 390], [935, 390], [935, 517], [892, 517], [892, 479], [838, 479]]),
    region('closet', 'concrete', .5, '#857c6c', box(838, 479, 892, 517)),
    region('laundry', 'parquet', .4, '#80603f', [[789, 520], [948, 520], [948, 572], [905, 572], [905, 595], [789, 595]]),
    region('southStore', 'parquet', .55, '#72513a', box(844, 595, 905, 677)),
    region('armoryStairs', 'wood', .5, '#66503c', box(905, 572, 937, 677)),
    region('freezer', 'concrete', .6, '#4c5455', [[640, 514], [745, 514], [745, 431], [789, 431], [789, 583], [640, 583]]),
    region('whiteStairs', 'concrete', .55, '#5d6467', [[640, 581], [693, 581], [693, 613], [718, 613], [718, 653], [640, 653]]),
  ],
  walls: [
    { room: 'towerStairs', finish: 'block', tint: '#7f8a8d' },
    { room: 'pillarRoom', finish: 'block', tint: '#877b69' },
    { room: 'cubby', finish: 'block', tint: '#877b69' },
    { room: 'blueRoom', finish: 'block', tint: '#77838a' },
    { room: 'basementCorridor', finish: 'brick', tint: '#8c7256' },
    { room: 'supply', finish: 'plaster', tint: '#a08670' },
    { room: 'closet', finish: 'plaster', tint: '#a89a82' },
    { room: 'laundry', finish: 'plaster', tint: '#ab9675' },
    { room: 'southStore', finish: 'plank', tint: '#80603f' },
    { room: 'armoryStairs', finish: 'plank', tint: '#6f5338' },
    { room: 'freezer', finish: 'metal', tint: '#77807f' },
    { room: 'whiteStairs', finish: 'block', tint: '#81898c' },
  ],
  stains: [
    { at: [850, 370], radius: [20, 12], strength: .45 },
    { at: [975, 455], radius: [18, 22], strength: .5 },
    { at: [812, 470], radius: [14, 24], strength: .4 },
    { at: [705, 550], radius: [30, 14], strength: .4 },
    { at: [820, 560], radius: [22, 14], strength: .25 },
  ],
  props: [
    // Pillar room: the dark unit by the tarps and boards along the east wall.
    item('dark-unit', 'pillarRoom', 'generator', 'Dark unit beside the tarps', facing(809, 335, 835, 359, 'S'), 1, 'inferred',
      { variant: 1, replaces: ['dark-island'] }),
    item('pillar-shelf', 'pillarRoom', 'openShelving', 'Timber shelves on the east side', facing(922, 306, 932, 342, 'W'), 1.6,
      'inferred', { variant: 1 }),
    item('partition-timber', 'pillarRoom', 'lumber', 'Timber by the partition', facing(866, 351, 875, 378, 'N'), .35, 'inferred',
      { variant: 0 }),
    item('pillar-scraps', 'pillarRoom', 'litter', 'Card scraps', facing(838, 358, 862, 372, 'S'), .08, 'low'),

    // Blue room: a grey cabinet, a small one on the east wall, cans and papers.
    item('blue-cabinet', 'blueRoom', 'locker', 'Grey cabinet', facing(986, 394, 997, 431, 'W'), 1.8, 'inferred', { variant: 1 }),
    item('blue-sideboard', 'blueRoom', 'cabinet', 'Small cabinet on the east wall', facing(1001, 343, 1011, 358, 'W'), .9,
      'low', { variant: 1 }),
    item('blue-cans', 'blueRoom', 'jerrycans', 'Paint cans', facing(958, 301, 983, 309, 'S'), .35, 'inferred', { variant: 1 }),
    item('blue-papers', 'blueRoom', 'litter', 'Papers by the north wall', facing(978, 309, 1000, 325, 'S'), .08, 'traced'),

    // Basement Corridor.
    item('corridor-bench', 'basementCorridor', 'bench', 'Dark bench on the east side', facing(825, 430, 835, 459, 'W'), .45,
      'low', { variant: 1 }),
    item('corridor-pail', 'basementCorridor', 'trashBin', 'Pail', facing(808, 493, 816, 501, 'S'), .4, 'low', { variant: 0 }),

    // Supply Room and its closet.
    item('supply-drums', 'supply', 'barrel', 'Blue drums', facing(911, 401, 929, 420, 'S'), .95, 'traced', { variant: 0 }),
    item('supply-shelf', 'supply', 'openShelving', 'Stocked shelf', facing(882, 430, 929, 440, 'S'), 1.2, 'traced', { variant: 0 }),
    item('supply-crates', 'supply', 'crateStack', 'Crates and boxes', facing(843, 456, 870, 474, 'S'), .9, 'traced', { variant: 3 }),
    item('supply-wardrobe', 'supply', 'wardrobe', 'Brown cupboard', facing(921, 483, 931, 512, 'W'), 1.9, 'inferred', { variant: 0 }),
    item('closet-boxes', 'closet', 'boxStack', 'Blue boxes', facing(842, 482.5, 856, 490, 'S'), .4, 'inferred'),
    item('closet-shelf', 'closet', 'openShelving', 'Closet shelf', facing(879, 488, 888.5, 510, 'W'), 1.6, 'inferred', { variant: 2 }),

    // Laundry Room: the folding table, the washers and the shelf along the south wall.
    item('folding-table', 'laundry', 'foldingTable', 'Folding table with linen', facing(825, 542, 863, 566, 'S'), 1, 'traced',
      { replaces: ['work-end'] }),
    item('washers', 'laundry', 'washers', 'Washing machines', facing(894, 551, 924, 568, 'S'), 1.05, 'inferred'),
    item('laundry-board', 'laundry', 'table', 'Table turned against the washers', facing(878, 558, 892, 589, 'W'), .76, 'inferred',
      { variant: 0 }),
    item('laundry-shelf', 'laundry', 'cabinet', 'Dark shelf along the south wall', facing(825, 584, 858, 592, 'N'), .9, 'low',
      { variant: 1 }),
    item('laundry-lamp', 'laundry', 'wallLamp', 'Wall lamp', facing(943.5, 534, 946, 540, 'W'), 2.1, 'low', { ...onWall, variant: 1 }),

    // Freezer: white chest freezers, one dragged into the room, and cardboard.
    item('freezer-a', 'freezer', 'chestFreezer', 'Chest freezer', facing(663, 519, 683, 534, 'S'), .95, 'traced'),
    item('freezer-b', 'freezer', 'chestFreezer', 'Chest freezer', facing(699, 519, 721, 531, 'S'), .95, 'traced'),
    item('freezer-loose', 'freezer', 'chestFreezer', 'Freezer pulled into the room', facing(694, 560, 719, 576, 'S'), .95, 'traced'),
    item('freezer-boxes', 'freezer', 'boxStack', 'Cardboard boxes', facing(645, 537, 664, 561, 'E'), .9, 'traced'),
    item('freezer-crate', 'freezer', 'crate', 'Case by the passage', facing(732, 519, 745, 532, 'S'), .45, 'low', { variant: 2 }),
    item('freezer-scraps', 'freezer', 'litter', 'Scraps', facing(752, 470, 782, 500, 'S'), .08, 'low'),
    item('stair-whites', 'whiteStairs', 'crate', 'White box by the stairs', facing(668, 584, 686, 594.5, 'S'), .5, 'inferred',
      { variant: 2, color: '#d9d8d0' }),

    // South store.
    item('store-box', 'southStore', 'boxStack', 'Box by the door', facing(874, 599, 893, 608, 'S'), .7, 'inferred'),
    item('store-scraps', 'southStore', 'litter', 'Scraps', facing(852, 620, 872, 650, 'S'), .08, 'low'),
  ],
  textiles: [
    textile('tarp-long', 'pillarRoom', 'tarp', 'Blue tarp', box(828, 304, 866, 348), 'traced', '#33548a'),
    textile('tarp-short', 'pillarRoom', 'tarp', 'Blue tarp', [[870, 314], [914, 311], [915, 336], [871, 339]], 'traced', '#33548a'),
    textile('blue-tarp-n', 'blueRoom', 'tarp', 'Blue tarp', [[940, 304], [964, 305], [971, 318], [969, 348], [940, 348]], 'traced', '#33548a'),
    textile('blue-tarp-mid', 'blueRoom', 'tarp', 'Blue tarp', box(951, 350, 994, 388), 'traced', '#2e4f86'),
    textile('blue-tarp-s', 'blueRoom', 'tarp', 'Blue strip', box(970, 390, 983, 432), 'traced', '#2e4f86'),
    textile('black-square', 'blueRoom', 'rubber', 'Black rectangle, unidentified', box(939, 394, 966, 433), 'low', '#090909'),
  ],
  lights: [
    pool(863, 245, COOL, 1.2, 3.5), pool(862, 280, COOL, .9, 3),
    pool(850, 335, WARM, 1.3, 4.5), pool(905, 320, WARM, 1, 3.5), pool(905, 370, WARM, .9, 3),
    pool(975, 330, NEUTRAL, 1.4, 4.5), pool(970, 450, COOL, 1.3, 4),
    pool(812, 420, WARM, 1.7, 3.5), pool(812, 485, WARM, 1.7, 3.5),
    pool(910, 405, '#ffb48c', 1.7, 4), pool(880, 450, '#ffcba8', 1.2, 4), pool(865, 498, WARM, 1, 2.5),
    pool(850, 552, WARM, 1.6, 4.5), pool(915, 560, WARM, 1.1, 3),
    pool(680, 535, COOL, 1.6, 4), pool(730, 560, NEUTRAL, 1.1, 4), pool(768, 455, COOL, 1, 3.5),
    pool(675, 620, COOL, 1.2, 4), pool(872, 630, WARM, 1.3, 4), pool(920, 620, WARM, 1, 3),
  ],
  stairwells: STAIRS_B,
  phantomWalls: [],
};
