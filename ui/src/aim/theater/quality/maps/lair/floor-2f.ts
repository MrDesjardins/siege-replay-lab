/**
 * Lair 2F, traced on the 1600x900 sheet 3. The red diagonal bands are the sheet's
 * sightline-floor marking; the shapes under them are faint, so identities there are
 * guesses. Room names follow ui/src/lib/roomLabelData.ts; the western rooms, the atrium
 * and the eastern decks carry no published name.
 */
import { STAIRS_2F } from './stairs.ts';
import type { FloorPack } from '../../pack.ts';
import { angled, box, COOL, facing, item, onWall, pool, RED, roomSet, stain, TEAL, textile, WARM, WHITE } from './shared.ts';

const HALL = '#788793', ROOM = '#8794a0', CONCRETE = '#82909a', WALL = '#64737f';

const set = roomSet({
  // Outdoor and tunnel ground inside the plan, listed first so the rooms paint over it.
  westRocks: { outline: [[700, 412], [722, 356], [752, 340], [764, 340], [768, 346], [808, 346], [846, 336], [846, 450], [716, 450], [713, 420]], floor: ['asphalt', '#656d70', .65], wall: ['block', '#6c7377'] },
  pipeWalk: { outline: [[846, 345], [868, 345], [880, 322], [884, 340], [868, 373], [846, 398]], floor: ['metal', '#7f878c', .4], wall: ['block', '#6c7377'] },
  westLink: { outline: box(821, 450, 843, 520), floor: ['concrete', '#767f85', .5], wall: ['block', '#6c7377'] },
  liftSide: { outline: box(722, 453, 739, 503), floor: ['metal', '#6d767d', .45], wall: ['block', '#6c7377'] },
  bridge: { outline: [[887, 383], [975, 383], [975, 399], [903, 399], [903, 433], [887, 433]], floor: ['metal', HALL, .3], wall: ['metal', WALL] },
  blueStairs: { outline: box(844, 400, 885, 433), floor: ['metal', '#68747e', .35], wall: ['panel', '#4a7ab0'] },
  westRooms: { outline: box(843, 436, 903, 515), floor: ['concrete', '#9aadb9', .25], wall: ['block', '#7d8c97'] },
  operational: { outline: box(847, 518, 903, 567), floor: ['carpet', '#4f6c83', .2], wall: ['panel', '#4f6272'] },
  atrium: { outline: box(905, 401, 943, 449), floor: ['metal', '#343d46', .4], wall: ['metal', '#48545f'] },
  northCorridor: { outline: [[945, 401], [961, 401], [961, 468], [924, 468], [924, 482], [905, 482], [905, 451], [945, 451]],
    floor: ['concrete', HALL, .3], wall: ['block', WALL] },
  office: { outline: [[905, 485], [925, 485], [925, 470], [962, 470], [962, 460], [980, 460], [980, 515], [905, 515]],
    floor: ['parquet', '#8a6a52', .2], wall: ['panel', '#5d4a40'] },
  storageHall: { outline: [[964, 401], [975, 401], [975, 417], [1009, 417], [1009, 401], [1045, 401], [1045, 413], [1030, 414], [1030, 431], [964, 431]],
    floor: ['concrete', HALL, .3], wall: ['block', WALL] },
  sixHall: { outline: box(1013, 431, 1030, 458), floor: ['concrete', HALL, .3], wall: ['block', WALL] },
  storage: { outline: box(964, 434, 1011, 458), floor: ['concrete', ROOM, .35], wall: ['block', WALL] },
  r6: { outline: [[983, 461], [1028, 461], [1028, 473], [1063, 473], [1063, 498], [983, 498]], floor: ['carpet', '#6b5560', .2], wall: ['panel', '#5a4a58'] },
  server: { outline: box(983, 502, 1030, 535), floor: ['metal', '#6f7d88', .2], wall: ['metal', '#4f5d68'] },
  gallery: { outline: [[1034, 503], [1063, 503], [1063, 550], [1050, 550], [1050, 537], [1034, 537]], floor: ['parquet', '#7d6450', .2], wall: ['plaster', '#8d8a86'] },
  serverHall: { outline: box(983, 539, 1047, 550), floor: ['metal', HALL, .3], wall: ['metal', WALL] },
  bathroom: { outline: box(983, 553, 1047, 577), floor: ['tile', '#a9bac4', .3], wall: ['tile', '#c4d0d5'] },
  southCorridor: { outline: box(983, 580, 1048, 594), floor: ['concrete', HALL, .35], wall: ['block', WALL] },
  mezzanine: { outline: [[906, 519], [980, 519], [980, 566], [965, 566], [965, 534], [924, 534], [924, 566], [906, 566]],
    floor: ['metal', '#7a8894', .2], wall: ['metal', WALL] },
  shaft: { outline: box(926, 537, 961, 590), floor: ['metal', '#525d67', .4], wall: ['metal', '#57636e'] },
  poolRoom: { outline: [[1050, 399], [1089, 399], [1089, 469], [1034, 469], [1034, 420], [1050, 420]], floor: ['concrete', CONCRETE, .3], wall: ['block', WALL] },
  eastDeck: { outline: [[1067, 470.5], [1108, 470.5], [1108, 513], [1098, 515], [1098, 547], [1108, 548], [1108, 596], [1050, 596], [1050, 553], [1067, 553]],
    floor: ['concrete', CONCRETE, .45], wall: ['block', WALL] },
  liftRoom: { outline: box(741, 453, 820, 501), floor: ['metal', '#5d6973', .35], wall: ['metal', '#5a6772'] },
  westTerrace: { outline: box(725, 360, 840, 448), floor: ['concrete', CONCRETE, .6], wall: ['block', WALL] },
});

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 3, image: '/blueprints/lair-3.jpg', size: [1600, 900],
    sha256: 'de82c136911bf432c48d8f016cead491c3a425d54cc9894a96431cdaf553faeb' },
  ...set,
  stains: [
    stain(1090, 580, 14, 9, .25), stain(1036, 566, 8, 8, .25), stain(790, 415, 22, 14, .25), stain(950, 410, 6, 14, .2),
    stain(1080, 500, 10, 12, .2),
  ],
  props: [
    // Operational: a lit hexagonal table with a console desk each side behind it.
    item('oper-table', 'operational', 'holoTable', 'Central lit table', facing(866, 544.6, 882, 557, 'N'), 1.3, 'inferred'),
    item('oper-desk-west', 'operational', 'monitorDesk', 'Angled desk, west', angled(865.5, 528, 1, -.25, 5, 13), 1.3, 'inferred', { variant: 2 }),
    item('oper-desk-east', 'operational', 'monitorDesk', 'Angled desk, east', angled(881.4, 527, -1, -.25, 5, 12.5), 1.3, 'inferred', { variant: 2 }),

    // Master Office and Mask.
    item('office-table-north', 'office', 'table', 'Long dark table, north half', facing(938, 474.6, 944.6, 486, 'S'), .95, 'inferred', { variant: 3 }),
    item('office-table-south', 'office', 'table', 'Long dark table, south half', facing(938, 486.4, 944.6, 498, 'S'), .95, 'inferred', { variant: 3 }),
    item('office-chair-west', 'office', 'officeChair', 'Chair at the table', facing(933.2, 483, 936.8, 486.6, 'E'), 1.15, 'low', { variant: 1 }),
    item('office-chair-east', 'office', 'officeChair', 'Chair at the table', facing(945.8, 483, 949.4, 486.6, 'W'), 1.15, 'low', { variant: 1 }),
    item('office-desk-south', 'office', 'desk', 'Desk on the south wall', facing(950.5, 507.6, 961.5, 512.6, 'N'), 1.2, 'inferred', { variant: 1 }),
    item('office-chair-south', 'office', 'officeChair', 'Desk chair', facing(954.2, 501.6, 958, 505.4, 'S'), 1.15, 'low', { variant: 1 }),
    item('office-board', 'office', 'painting', 'Map board (dressing)', facing(948, 470.2, 958, 470.8, 'S'), 1.6, 'low', { ...onWall, variant: 3 }),

    // Northern corridors and Storage.
    item('corridor-cabinet', 'northCorridor', 'cargo', 'Black box on the east wall', facing(952.4, 408.6, 958, 420.2, 'W'), 1.6, 'traced', { variant: 1 }),
    item('corridor-table', 'northCorridor', 'table', 'Small table with a lamp and items', facing(948.6, 461.2, 958.4, 466.4, 'E'), 1.05, 'traced', { variant: 1 }),
    item('storage-shelf', 'storage', 'openShelving', 'Items on the south wall', facing(966, 452.2, 977, 456.6, 'N'), 1.8, 'inferred', { variant: 2 }),

    // R6 Room: angled screen consoles read from the small bright marks.
    item('r6-console-west', 'r6', 'console', 'Angled console, west', angled(995, 475.5, .7, .7, 5, 13), 1.35, 'inferred', { variant: 1 }),
    item('r6-console-south', 'r6', 'console', 'Angled console, south', angled(1023, 488.4, -.83, .55, 5, 12), 1.35, 'inferred', { variant: 1 }),
    item('r6-chair-west', 'r6', 'officeChair', 'Operator chair', angled(999, 479.6, -.7, -.7, 3.2, 3.2), 1.05, 'low'),
    item('r6-chair-south', 'r6', 'officeChair', 'Operator chair', angled(1018.4, 491.6, .83, -.55, 3.2, 3.2), 1.05, 'low'),
    item('r6-screen', 'r6', 'tv', 'Wall screen on the east end (dressing)', facing(1062, 480, 1063.8, 490.4, 'W'), 1.55, 'low', { ...onWall, variant: 1 }),

    // Server: racks along the east wall and two free-standing units.
    item('rack-north', 'server', 'serverRack', 'Free-standing rack', facing(993, 511.8, 1005, 517.8, 'S'), 2, 'inferred', { variant: 1 }),
    item('rack-south', 'server', 'serverRack', 'Free-standing rack', facing(999.6, 527, 1010.6, 533, 'N'), 2, 'inferred', { variant: 2 }),
    item('rack-wall-north', 'server', 'serverRack', 'Racks on the east wall', facing(1023.8, 511, 1028.2, 522.8, 'W'), 2, 'traced', { variant: 0 }),
    item('rack-wall-south', 'server', 'serverRack', 'Racks on the east wall', facing(1023.8, 523.4, 1028.2, 532.4, 'W'), 2, 'traced', { variant: 0 }),

    // Gallery: the room is bare on the sheet; framed works give it its name (dressing).
    item('gallery-art-a', 'gallery', 'painting', 'Framed work', facing(1063.9, 506, 1064.4, 515, 'W'), 1.6, 'low', { ...onWall, variant: 0 }),
    item('gallery-art-b', 'gallery', 'painting', 'Framed work', facing(1063.9, 520, 1064.4, 529, 'W'), 1.6, 'low', { ...onWall, variant: 2 }),
    item('gallery-art-c', 'gallery', 'painting', 'Framed work', facing(1063.9, 535, 1064.4, 544, 'W'), 1.6, 'low', { ...onWall, variant: 1 }),

    // Bathroom.
    item('bath-toilet', 'bathroom', 'toilet', 'White toilet', facing(1015.3, 557.8, 1018.3, 561.4, 'S'), .8, 'traced'),
    item('bath-partition', 'bathroom', 'medScreen', 'Partition beside the toilet', facing(1010.2, 554.4, 1012.4, 564, 'E'), 1.6, 'traced'),
    item('bath-vanity', 'bathroom', 'washbasin', 'Vanity along the south wall', facing(996.6, 571.4, 1006.6, 574.8, 'N'), 1.8, 'traced', { variant: 0 }),
    item('bath-shower', 'bathroom', 'shower', 'Shower in the textured bay', facing(1031, 557, 1039, 565, 'W'), 2.1, 'inferred', { variant: 2, replaces: ['narrow-rack'] }),
    item('bath-tub', 'bathroom', 'bathtub', 'Tub in the textured bay', facing(1037.3, 566.4, 1042.9, 575.4, 'N'), .85, 'low'),

    // Eastern decks and the western terrace.
    item('pool-post-north', 'poolRoom', 'column', 'Pale post', facing(1060.7, 404, 1064.9, 408.2, 'S'), 2.35, 'traced', { variant: 0 }),
    item('pool-post-south', 'poolRoom', 'column', 'Pale post', facing(1060.7, 463.6, 1064.9, 467.8, 'S'), 2.35, 'traced', { variant: 0 }),
    item('deck-post-a', 'eastDeck', 'column', 'Pale post', facing(1067.8, 470.8, 1072, 475, 'S'), 2.35, 'traced', { variant: 0 }),
    item('deck-post-b', 'eastDeck', 'column', 'Pale post', facing(1067.8, 510.7, 1072, 514.9, 'S'), 2.35, 'traced', { variant: 0 }),
    item('deck-post-c', 'eastDeck', 'column', 'Pale post', facing(1067.8, 548.4, 1072, 552.6, 'S'), 2.35, 'traced', { variant: 0 }),
    item('deck-post-d', 'eastDeck', 'column', 'Pale post', facing(1102, 470.8, 1106.2, 475, 'S'), 2.35, 'traced', { variant: 0 }),
    item('deck-unit', 'eastDeck', 'switchgear', 'Black unit with two lamps', facing(1076, 515.6, 1084.6, 529, 'W'), 1.2, 'inferred'),
    item('deck-platform', 'eastDeck', 'cargo', 'Pale raised platform', facing(1077.4, 531.6, 1096.6, 545, 'W'), .5, 'inferred', { variant: 1 }),
    item('terrace-rail', 'westTerrace', 'railing', 'Diagonal rail', angled(762.5, 440.9, .37, .93, .9, 27), 1, 'traced', { variant: 1 }),
    // Bare rooms: pipes, cable ducts, signs and lights on solid walls only. Dressing, not traced.
    item('dress-bridge-pipes', 'bridge', 'pipeRun', 'Wall pipes (dressing)', facing(908, 397.4, 944, 398.8, 'N'), 2.4, 'low', { ...onWall, variant: 0 }),
    item('dress-bridge-sign', 'bridge', 'painting', 'Sign board (dressing)', facing(895, 381.4, 901, 381.9, 'S'), 1.6, 'low', { ...onWall, variant: 3 }),
    item('dress-blue-pipes-2f', 'blueStairs', 'pipeRun', 'Wall pipes (dressing)', facing(848, 400.2, 880, 401.6, 'S'), 2.3, 'low', { ...onWall, variant: 0 }),
    item('dress-blue-light', 'blueStairs', 'wallLamp', 'Wall light (dressing)', facing(862, 431.6, 865, 432.8, 'N'), 1.9, 'low', { ...onWall, variant: 1 }),
    item('dress-west-duct', 'westRooms', 'pipeRun', 'Cable duct (dressing)', facing(901.4, 440, 902.8, 473, 'W'), 2.5, 'low', { ...onWall, variant: 2 }),
    item('dress-west-light', 'westRooms', 'wallLamp', 'Wall light (dressing)', facing(842.9, 447, 844.4, 450, 'E'), 2.0, 'low', { ...onWall, variant: 1 }),
    item('dress-storage-hall-pipes', 'storageHall', 'pipeRun', 'Wall pipes (dressing)', facing(979, 416, 1007, 417.4, 'S'), 2.4, 'low', { ...onWall, variant: 0 }),
    item('dress-storage-hall-sign', 'storageHall', 'painting', 'Sign board (dressing)', facing(969, 430.3, 975, 430.8, 'N'), 1.6, 'low', { ...onWall, variant: 3 }),
    item('dress-six-duct', 'sixHall', 'pipeRun', 'Cable duct (dressing)', facing(1028.4, 434, 1029.8, 455, 'W'), 2.5, 'low', { ...onWall, variant: 2 }),
    item('dress-server-hall-duct', 'serverHall', 'pipeRun', 'Cable duct (dressing)', facing(1023, 548.4, 1045, 549.8, 'N'), 2.5, 'low', { ...onWall, variant: 2 }),
    item('dress-south-pipes', 'southCorridor', 'pipeRun', 'Wall pipes (dressing)', facing(990, 592.4, 1030, 593.8, 'N'), 2.3, 'low', { ...onWall, variant: 0 }),
    item('dress-south-light', 'southCorridor', 'wallLamp', 'Wall light (dressing)', facing(1036, 592.6, 1039, 593.8, 'N'), 2.1, 'low', { ...onWall, variant: 3 }),
    item('dress-mezz-duct', 'mezzanine', 'pipeRun', 'Cable duct (dressing)', facing(922.4, 538, 923.8, 562, 'W'), 2.5, 'low', { ...onWall, variant: 2 }),
    item('dress-mezz-light', 'mezzanine', 'wallLamp', 'Wall light (dressing)', facing(955, 518, 958, 519.2, 'S'), 1.9, 'low', { ...onWall, variant: 1 }),
    item('dress-pool-sign', 'poolRoom', 'painting', 'Sign board (dressing)', facing(1064, 398.2, 1072, 398.7, 'S'), 1.7, 'low', { ...onWall, variant: 3 }),
    item('dress-pool-light', 'poolRoom', 'wallLamp', 'Wall light (dressing)', facing(1046, 469, 1049, 469.8, 'N'), 2.1, 'low', { ...onWall, variant: 3 }),
    item('dress-deck-pipes', 'eastDeck', 'pipeRun', 'Pipes with risers (dressing)', facing(1066.2, 478, 1067.6, 505, 'E'), 2.2, 'low', { ...onWall, variant: 1 }),
    item('dress-deck-light', 'eastDeck', 'wallLamp', 'Wall light (dressing)', facing(1074, 594.4, 1077, 595.8, 'N'), 2.0, 'low', { ...onWall, variant: 1 }),
    item('dress-terrace-pipes', 'westTerrace', 'pipeRun', 'Pipes with risers (dressing)', facing(839.4, 405, 840.8, 444, 'W'), 2.2, 'low', { ...onWall, variant: 1 }),
    item('dress-north-pipes', 'northCorridor', 'pipeRun', 'Wall pipes (dressing)', facing(960.4, 424, 961.8, 456, 'W'), 2.4, 'low', { ...onWall, variant: 0 }),
  ],
  textiles: [
    // Roof lights let into the floor of the western rooms: flat, and walked over.
    textile('west-skylight-frame', 'westRooms', 'plain', 'Framed roof light', box(848, 437, 873.4, 457), 'traced', '#3b9fd4', 0),
    textile('west-skylight-pane-a', 'westRooms', 'plain', 'Roof light pane', box(849.8, 438.6, 859.8, 455.4), 'traced', '#17263c', 1),
    textile('west-skylight-pane-b', 'westRooms', 'plain', 'Roof light pane', box(862, 438.6, 871.8, 455.4), 'traced', '#17263c', 1),
    textile('west-panel-long', 'westRooms', 'plain', 'Dark floor panel', box(848.6, 459.6, 874.4, 473), 'traced', '#33495f'),
    textile('west-panel-large', 'westRooms', 'plain', 'Dark floor panel',
      [[881, 480.6], [898, 482], [896, 507], [879.4, 505.4]], 'traced', '#2b4156'),
    textile('pool-inset', 'poolRoom', 'plain', 'Dark inset in the floor', box(1055, 413, 1077, 458), 'traced', '#1d304a'),
    textile('pool-inset-inner', 'poolRoom', 'plain', 'Inner panel of the inset', box(1059, 418, 1073, 453), 'inferred', '#2c4566', 1),
    textile('bath-shower-floor', 'bathroom', 'cardboard', 'Textured wet floor', box(1027.6, 554.4, 1044.8, 575.4), 'traced', '#6c7a84'),
  ],
  lights: [
    pool(874, 540, TEAL, 1.2, 5), pool(857, 525, COOL, .9, 4), pool(893, 557, COOL, .9, 4), pool(938, 488, WARM, 1.1, 5),
    pool(956, 505, WARM, .9, 4), pool(915, 503, WARM, .8, 4), pool(972, 478, WARM, .7, 4), pool(995, 476, RED, .9, 4),
    pool(1022, 488, RED, .9, 4), pool(1048, 486, WARM, .8, 4), pool(998, 516, TEAL, 1, 4), pool(1022, 522, COOL, 1, 4),
    pool(1049, 525, WARM, 1, 5), pool(1000, 564, WHITE, 1, 4), pool(1034, 564, WHITE, .9, 4), pool(1015, 544, COOL, .8, 4),
    pool(915, 545, COOL, .8, 4), pool(944, 526, COOL, .8, 4), pool(972, 545, COOL, .8, 4), pool(943, 560, COOL, .7, 4),
    pool(970, 446, COOL, .8, 4), pool(1000, 446, COOL, .7, 4), pool(1022, 445, COOL, .8, 4), pool(985, 424, COOL, .9, 4),
    pool(1033, 406, COOL, .8, 4), pool(953, 420, COOL, .8, 4), pool(915, 459, COOL, .8, 4), pool(914, 391, COOL, .9, 4),
    pool(958, 391, COOL, .9, 4), pool(895, 420, COOL, .8, 4), pool(872, 447, WHITE, .9, 6), pool(872, 493, WHITE, .9, 6),
    pool(1062, 436, COOL, .9, 7), pool(1085, 495, COOL, .9, 7), pool(1085, 575, COOL, .9, 7), pool(1015, 586, COOL, .7, 5),
    pool(785, 477, COOL, .9, 7), pool(780, 405, COOL, .8, 9), pool(924, 425, COOL, .4, 4),
  ],
  stairwells: STAIRS_2F,
  // Openings down to 1F. No saved player is seen walking across one, and each has some mid-storey samples
  // (at the lift room they cross sideways, so its case rests on what the sheet shows below).
  voids: [
    // Atrium: the 1F room walls show through it.
    box(906, 401, 942, 449),
    // Lift room: the 1F floor markings show through it.
    box(744, 454, 820.5, 499.5),
    // Octagon over the main entrance: six rounds drop in from the north rim.
    [[926.2, 545.5], [934.4, 537.5], [948.5, 537.5], [954.7, 544.5], [955.7, 562.5], [926.2, 563.5]],
    // Round opening on the west terrace: solid black on the sheet, and one round drops through.
    [[778.8, 418], [783.8, 419.6], [785.8, 423.4], [783.8, 427.4], [778.8, 429], [774.8, 427], [773.4, 423.4], [775.2, 419.8]],
  ],
  // Rooms the published footprint leaves out: the pool room and the east deck.
  extraFloor: [set.rooms.poolRoom!, set.rooms.eastDeck!, set.rooms.pipeWalk!],
  phantomWalls: [],
  suppress: ['north-counter', 'east-module'],
};
