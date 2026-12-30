/**
 * Bank 2F, traced on the 1600x900 sheet 2. Room names follow the repo's room labels
 * (RainbowReplays, see src/lib/roomLabelData.ts). The floor holds one bomb site pair:
 * CEO Office / Executive Lounge. The lobby west of the ring corridor and the middle of the
 * four-pillar atrium are open to 1F on the sheet, so nothing is placed in them.
 */
import type { FloorPack } from '../../pack.ts';
import { along, box, cutShape, facing, item, onWall, pool, textile } from './shared.ts';

const rooms: FloorPack['rooms'] = {
  execHall: [[795, 335], [738, 335], [705, 345], [674, 367], [656, 394], [645, 430], [644, 486], [673, 486], [674, 440],
    [682, 406], [699, 386], [724, 372], [759, 363], [795, 362]],
  vestibule: box(800, 335, 881, 362),
  lounge: box(778, 370, 881, 478),
  ceoOffice: box(890, 335, 1003, 478),
  meeting: box(737, 489, 881, 560),
  janitor: [[890, 489], [1001, 489], [1001, 522], [962, 561], [890, 561]],
  frontDesk: [[679, 430], [690, 401], [709, 381], [739, 372], [773, 370], [773, 478], [729, 478], [729, 560], [705, 560],
    [679, 533]],
  atrium: box(1010, 335, 1182, 503),
  southHall: [[645, 486], [673, 486], [673, 544], [699, 570], [964, 570], [1001, 533], [1006, 505], [1040, 505], [1044, 543],
    [987, 599], [987, 642], [861, 642], [861, 604], [822, 604], [822, 612], [757, 612], [757, 605], [645, 605]],
  mainStairs: box(757, 612, 822, 695),
  elevatorWest: box(640, 613, 690, 673),
  elevatorEast: box(701, 613, 748, 673),
  stock: box(843, 650, 978, 723),
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 2, image: '/blueprints/bank-2.jpg', size: [1600, 900],
    sha256: '0f1cf9265477a95decb4976eb2c4ffe490be6f93bd1920f899c2585c20eeeb2c' },
  // Fitted against the saved match on file (see the placement notes).
  floorScale: 1.05,
  rooms,
  regions: [
    { room: 'execHall', finish: 'carpet', grime: .25, tint: '#97301f', polygon: rooms.execHall },
    { room: 'vestibule', finish: 'carpet', grime: .25, tint: '#97301f', polygon: rooms.vestibule },
    { room: 'lounge', finish: 'parquet', grime: .25, tint: '#7a4a31', polygon: rooms.lounge },
    { room: 'ceoOffice', finish: 'parquet', grime: .25, tint: '#7a4a31', polygon: rooms.ceoOffice },
    { room: 'meeting', finish: 'stone', grime: .25, tint: '#bfa383', polygon: rooms.meeting },
    { room: 'janitor', finish: 'tile', grime: .45, tint: '#a39a86', polygon: rooms.janitor },
    { room: 'frontDesk', finish: 'checker', grime: .3, tint: '#b09c7c', polygon: rooms.frontDesk },
    { room: 'atrium', finish: 'stone', grime: .3, tint: '#a8967c', polygon: rooms.atrium },
    { room: 'southHall', finish: 'stone', grime: .25, tint: '#bd9a72', polygon: rooms.southHall },
    { room: 'mainStairs', finish: 'wood', grime: .4, tint: '#8a6540', polygon: rooms.mainStairs },
    { room: 'elevatorWest', finish: 'metal', grime: .35, tint: '#80868a', polygon: rooms.elevatorWest },
    { room: 'elevatorEast', finish: 'metal', grime: .25, tint: '#a7adb0', polygon: rooms.elevatorEast },
    { room: 'stock', finish: 'tile', grime: .25, tint: '#bcb5a5', polygon: rooms.stock },
  ],
  walls: [
    { room: 'execHall', finish: 'panel', tint: '#9a6b40' },
    { room: 'vestibule', finish: 'panel', tint: '#8a5a36' },
    { room: 'lounge', finish: 'panel', tint: '#6a422c' },
    { room: 'ceoOffice', finish: 'panel', tint: '#5e3924' },
    { room: 'meeting', finish: 'panel', tint: '#8c6340' },
    { room: 'janitor', finish: 'plaster', tint: '#b3a892' },
    { room: 'frontDesk', finish: 'panel', tint: '#9b7148' },
    { room: 'atrium', finish: 'plaster', tint: '#c4b08e' },
    { room: 'southHall', finish: 'panel', tint: '#a47a4e' },
    { room: 'mainStairs', finish: 'plaster', tint: '#ad8f6a' },
    { room: 'elevatorWest', finish: 'metal', tint: '#6b7a80' },
    { room: 'elevatorEast', finish: 'metal', tint: '#8a969c' },
    { room: 'stock', finish: 'plaster', tint: '#cfc8b6' },
  ],
  stains: [
    { at: [700, 540], radius: [20, 18], strength: .4 },
    { at: [672, 625], radius: [12, 10], strength: .4 },
    { at: [798, 672], radius: [20, 16], strength: .3 },
  ],
  props: [
    // Executive lounge: two dark sofas turned to each other around a small round table.
    item('lounge-sofa-west', 'lounge', 'sofa', 'Dark leather sofa', along([815, 397], [809, 428], 12, [850, 425]), .85, 'traced', { variant: 1 }),
    item('lounge-sofa-south', 'lounge', 'sofa', 'Dark leather sofa', along([835.5, 450], [844.5, 478], 11.5, [812, 472]), .85, 'traced', { variant: 1 }),
    item('lounge-table', 'lounge', 'roundTable', 'Small round side table', facing(844, 389.5, 858, 403.5, 'S'), .65, 'traced'),

    // CEO office.
    item('ceo-desk', 'ceoOffice', 'desk', 'Executive desk with papers', facing(940, 390, 952, 417, 'E'), 1.2, 'traced', { variant: 1 }),
    item('ceo-desk-end', 'ceoOffice', 'cabinet', 'Dark end of the long desk run', facing(944, 378, 951.5, 389.5, 'E'), .9, 'inferred'),
    item('ceo-chair', 'ceoOffice', 'officeChair', 'Leather chair behind the desk', facing(955, 400, 964, 409, 'W'), 1.2, 'inferred', { variant: 1 }),
    item('ceo-armchair', 'ceoOffice', 'armchair', 'Black seat at the foot of the desk', facing(942, 419, 954, 434, 'E'), .9, 'inferred'),
    item('ceo-sofa-north', 'ceoOffice', 'sofa', 'Dark sofa near the north windows', facing(914, 336, 925, 359, 'E'), .8, 'inferred', { variant: 1 }),
    item('ceo-sofa-south', 'ceoOffice', 'sofa', 'Dark leather sofa', along([913, 428], [908, 456.5], 12.5, [950, 450]), .85, 'traced', { variant: 1 }),
    item('ceo-fireplace', 'ceoOffice', 'fireplace', 'Mantel with a pale surround on the east wall', facing(989, 394, 1000, 424, 'W'), 2.2, 'inferred', { variant: 2 }),
    item('ceo-cabinet-north', 'ceoOffice', 'cabinet', 'Dark cabinet beside the mantel', facing(992, 379, 1000, 393, 'W'), 1.5, 'inferred'),
    item('ceo-cabinet-south', 'ceoOffice', 'cabinet', 'Dark cabinet beside the mantel', facing(992, 425, 1000, 439, 'W'), 1.5, 'inferred'),

    // Meeting room: the angled boardroom table with chairs down both sides.
    item('meeting-table', 'meeting', 'boardTable', 'Long boardroom table', along([781.5, 528.5], [857.5, 515.5], 17.5, [820, 560]), .9, 'traced'),
    ...[[813, 509.5], [823, 507.8], [833, 506], [843, 504.3]].map(([x, y], i) =>
      item(`meeting-chair-n${i + 1}`, 'meeting', 'officeChair', 'Boardroom chair, north side',
        along([x - 4.5, y + .9], [x + 4.5, y - .9], 9, [x + 2, y + 10]), 1.1, 'inferred',
        { variant: 1, ...(i === 1 ? { replaces: ['conference-bench'] } : {}) })),
    ...[[813, 536.5], [823.5, 534.7], [834, 532.9], [844.5, 531]].map(([x, y], i) =>
      item(`meeting-chair-s${i + 1}`, 'meeting', 'officeChair', 'Boardroom chair, south side',
        along([x - 4.5, y + .9], [x + 4.5, y - .9], 9, [x - 2, y - 10]), 1.1, 'inferred', { variant: 1 })),
    item('meeting-sideboard-north', 'meeting', 'cabinet', 'Sideboard along the east wall', facing(871, 496, 879, 525, 'W'), .9, 'traced'),
    item('meeting-sideboard-south', 'meeting', 'cabinet', 'Sideboard along the east wall', facing(871, 527, 879, 556, 'W'), .9, 'traced'),

    // Janitor: a long pale stack, the cleaner's trolley in the east corner.
    // The long pale item runs across the floor hatch on the sheet; only the parts beside it stand here.
    // Traced at the hatch's edge; floorScale would push it over the opening.
    item('janitor-stack-west', 'janitor', 'boxStack', 'Long pale stack, west end', facing(895, 509, 904, 520, 'S'), .8, 'low', { unscaled: true }),
    item('janitor-stack-east', 'janitor', 'boxStack', 'Long pale stack, east end', facing(937, 509, 954, 520, 'S'), .8, 'low'),
    item('janitor-cart', 'janitor', 'janitorCart', "Cleaner's trolley in the corner", facing(987, 505, 998, 521, 'W'), 1.2, 'inferred'),

    // Front desk: rug, the L-shaped reception counter and what lies around it.
    item('front-counter-leg', 'frontDesk', 'counter', 'L-shaped reception counter, long side', facing(727, 450, 736.5, 477, 'W'), 1.35, 'traced'),
    item('front-counter-arm', 'frontDesk', 'counter', 'L-shaped reception counter, end', facing(727, 441, 746, 450, 'N'), 1.35, 'traced'),
    item('front-cabinet', 'frontDesk', 'cabinet', 'Dark cabinet by the rug', facing(764, 373, 772, 389, 'W'), 1.1, 'traced'),
    item('front-case', 'frontDesk', 'crate', 'Small case lying on the rug', along([714, 418], [719, 406], 8, [700, 405]), .35, 'low'),
    item('front-box', 'frontDesk', 'crate', 'Small pale box behind the counter', facing(744, 469, 753, 478, 'S'), .35, 'low'),
    item('front-papers', 'frontDesk', 'paperScatter', 'Loose paper by the entrance', facing(687, 429, 714, 462, 'S'), .05, 'traced'),
    item('front-seat-a', 'frontDesk', 'armchair', 'Dark seat in the corner', along([681, 530], [690, 539], 11, [700, 520]), .9, 'low'),
    item('front-seat-b', 'frontDesk', 'armchair', 'Dark seat in the corner', along([693, 543], [702, 552], 11, [712, 532]), .9, 'low'),

    // Atrium: rails on three sides of the opening, pillars, planters and benches. The treads, the
    // north hedge and the dark line under them are 1F seen through the opening, so nothing stands there.
    item('atrium-pier-nw', 'atrium', 'squarePier', 'Square pillar beside the void', facing(1049.5, 366, 1061.5, 378, 'S'), 2.35, 'traced', cutShape),
    item('atrium-pier-ne', 'atrium', 'squarePier', 'Square pillar beside the void', facing(1122.5, 366, 1134.5, 378, 'S'), 2.35, 'traced', cutShape),
    item('atrium-pier-sw', 'atrium', 'squarePier', 'Square pillar beside the void', facing(1049.5, 436.5, 1061.5, 448.5, 'S'), 2.35, 'traced', cutShape),
    item('atrium-pier-se', 'atrium', 'squarePier', 'Square pillar beside the void', facing(1122.5, 436.5, 1134.5, 448.5, 'S'), 2.35, 'traced', cutShape),
    item('atrium-rail-south', 'atrium', 'railing', 'Rail on the south side of the void', facing(1049.5, 443, 1107, 444.5, 'S'), 1.05, 'traced'),
    item('atrium-rail-west', 'atrium', 'railing', 'Rail on the west side of the void', facing(1041, 382, 1042.5, 436, 'E'), 1.05, 'traced'),
    item('atrium-rail-east', 'atrium', 'railing', 'Rail on the east side of the void', facing(1114.5, 382, 1116, 436, 'W'), 1.05, 'traced'),
    item('atrium-bench-west', 'atrium', 'bench', 'Carved bench west of the void, drawn like the lobby benches', facing(1029, 393, 1037, 417, 'E'), .85, 'inferred', { variant: 2 }),
    item('atrium-shrub-south', 'atrium', 'planter', 'Shrubs in the south edge of the atrium', facing(1076, 445, 1101, 453, 'S'), .8, 'traced'),
    item('atrium-shrub-east', 'atrium', 'planter', 'Shrub against the east side', facing(1159, 400, 1170, 422, 'W'), .9, 'traced'),
    item('atrium-bench', 'atrium', 'bench', 'Tan bench below the south-west pillar', facing(1044, 450, 1062, 456.5, 'S'), .45, 'traced'),
    item('atrium-rose', 'atrium', 'medallion', 'Compass rose in the floor', facing(1124, 342, 1144, 362, 'N'), .05, 'traced'),
    item('atrium-lamp-north', 'atrium', 'floorLamp', 'Lamp on the east side', facing(1166, 364, 1171, 369, 'W'), 1.8, 'low'),
    item('atrium-lamp-south', 'atrium', 'floorLamp', 'Lamp on the east side', facing(1166, 452, 1171, 457, 'W'), 1.8, 'low'),

    // South hall: compass roses, console tables, lamps and framed pictures.
    item('hall-rose-west', 'southHall', 'medallion', 'Compass rose in the floor', facing(644, 490, 667, 513, 'N'), .05, 'traced'),
    item('hall-rose-mid', 'southHall', 'medallion', 'Compass rose in the floor', facing(767.5, 572, 800.5, 605, 'N'), .05, 'traced'),
    item('hall-console-west', 'southHall', 'cabinet', 'Console table with a vase', facing(678, 597, 699, 605, 'N'), .85, 'traced'),
    item('hall-lamp-west', 'southHall', 'floorLamp', 'Post lamp by the west lift', facing(649, 599, 654, 604, 'N'), 1.7, 'inferred'),
    item('hall-lamp-mid', 'southHall', 'floorLamp', 'Post lamp by the east lift', facing(745, 599, 750, 604, 'N'), 1.7, 'inferred'),
    item('hall-console-north', 'southHall', 'cabinet', 'Dark half-round table under the north wall', facing(873, 571, 890, 575.5, 'S'), .85, 'inferred'),
    item('hall-console-east', 'southHall', 'cabinet', 'Panelled unit against the east wall', facing(977, 612, 985, 636, 'W'), 1.1, 'traced'),
    item('hall-flowers', 'southHall', 'plant', 'Flowers at the east corner', facing(964, 603, 970, 609, 'W'), .9, 'low'),
    item('hall-picture-a', 'southHall', 'painting', 'Framed picture on the angled wall', along([993, 590], [1002, 581], 1.2, [985, 570]), 1.6, 'inferred', onWall),
    item('hall-picture-b', 'southHall', 'painting', 'Framed picture on the angled wall', along([1009, 574], [1018, 565], 1.2, [1001, 556]), 1.6, 'inferred', { ...onWall, variant: 1 }),

    // Ring corridor and vestibule: paper only, as drawn.
    item('vestibule-papers', 'vestibule', 'paperScatter', 'Loose paper in the passage', facing(822, 340, 862, 357, 'S'), .05, 'traced'),

    // Main stair head.
    item('stair-rail-head', 'mainStairs', 'railing', 'Rail across the west half of the stair head', facing(757.5, 622, 787, 624, 'S'), 1.05, 'traced'),
    item('stair-lamp', 'mainStairs', 'wallLamp', 'Lamp on the east wall', facing(817, 655, 821.5, 661, 'W'), 2.2, 'inferred', onWall),

    // Lift cars.
    item('lift-west-rail', 'elevatorWest', 'cabRail', 'Lift car handrail and buttons', facing(640.5, 640, 644, 668, 'E'), 1, 'inferred', onWall),
    item('lift-east-rail', 'elevatorEast', 'cabRail', 'Lift car handrail and buttons', facing(743.5, 640, 747, 668, 'W'), 1, 'inferred', onWall),
    // Traced beside the hatch; floorScale would slide it over the opening.
    item('lift-west-debris', 'elevatorWest', 'paperScatter', 'Debris in the west car', facing(662, 614, 682, 624, 'S'), .05, 'traced',
      { variant: 2, unscaled: true }),

    // Stock: two pale work tables with screens. The strips along the window wall and the south
    // wall on the sheet read as the walls' own faces, so nothing stands there.
    item('stock-desk-west', 'stock', 'whiteDesk', 'Pale work table, west of the pair', facing(877, 661, 893, 695, 'W'), 1.1, 'traced'),
    item('stock-desk-mid', 'stock', 'whiteDesk', 'Pale work table, east of the pair', facing(895, 661, 909, 695, 'E'), 1.1, 'traced'),
    item('stock-desk-east', 'stock', 'whiteDesk', 'Single pale work table', facing(929, 659, 944, 694, 'E'), 1.1, 'traced'),
  ],
  textiles: [
    textile('front-rug', 'frontDesk', 'persian', 'Large red rug', box(701, 389, 762, 431), 'traced', '#6e2c22'),
    textile('meeting-runner', 'meeting', 'plain', 'Dark patch under the table', box(786, 498, 860, 545), 'low', '#8a6b4e'),
  ],
  lights: [
    pool(655, 420, '#ffc890', .7, 5), pool(720, 350, '#ffc890', .7, 5), pool(840, 348, '#ffd8a8', .7, 4),
    pool(830, 424, '#ffdcb0', 1, 6), pool(945, 400, '#ffe2b8', 1.1, 7), pool(930, 465, '#dce8ff', .6, 4),
    pool(815, 522, '#fff0d8', 1.1, 6), pool(945, 525, '#e8eeff', .8, 4), pool(725, 420, '#ffd0a0', .9, 5),
    pool(700, 520, '#ffc890', .6, 5), pool(1035, 420, '#fff4e0', .9, 6), pool(1140, 420, '#fff4e0', .9, 6),
    pool(1090, 480, '#e8f0ff', .8, 6), pool(1140, 350, '#ffd8a8', .7, 4), pool(680, 580, '#ffd8a8', 1, 6),
    pool(785, 590, '#ffd8a8', .8, 6), pool(910, 610, '#e8f0ff', 1, 7), pool(798, 660, '#ffc890', .7, 5),
    pool(673, 650, '#b8c8d8', .5, 3), pool(733, 650, '#d8e8f8', .7, 3), pool(910, 690, '#eef4ff', 1.1, 7),
  ],
  stairwells: [],
  // The plan traced furniture, hatch and pillar outlines as short walls; the sheet draws no wall there.
  phantomWalls: [
    { prop: 'janitor-stack-east', a: [933, 518.9], b: [933, 543.1] },
    { prop: 'janitor-stack-west', a: [908, 512.1], b: [925.9, 512.1] },
    { prop: 'janitor-stack-west', a: [909.9, 515.5], b: [930, 515.5] },
    { prop: 'janitor-cart', a: [987, 506], b: [987, 533.9] },
    { prop: 'stock-desk-west', a: [871, 681.9], b: [871, 704.9] },
    { prop: 'stock-desk-west', a: [874.6, 685.5], b: [875.7, 694.5] },
    { prop: 'atrium-pier-nw', a: [1048.9, 370], b: [1062, 370] },
    { prop: 'atrium-pier-nw', a: [1049.1, 377], b: [1062, 377] },
    { prop: 'atrium-pier-nw', a: [1055, 365], b: [1055, 379] },
    { prop: 'atrium-pier-ne', a: [1122, 377], b: [1134.9, 377] },
    { prop: 'atrium-pier-ne', a: [1129, 364.9], b: [1129, 379] },
    { prop: 'atrium-pier-se', a: [1129.1, 436.1], b: [1129.1, 449] },
  ],
  // Drawn on the sheet's lower floor, seen through the two openings: no model on this floor.
  suppress: ['north-bench', 'square-island'],
  // Where 2F is open. Voids are never scaled, so edges that are floor-level lines on the sheet
  // (the atrium rails, the stair head's rail) are written where those rails are drawn.
  voids: [
    // Lobby, ATMs and loan office, seen from above.
    [[468, 169], [543, 169], [543, 187], [717, 187], [717, 169], [791, 169], [791, 328], [732, 327], [702, 334],
      [670, 353], [648, 379], [636, 411], [633, 442], [633, 629], [468, 629]],
    // Atrium void and the stair strip north of it.
    box(1055, 332, 1131, 443),
    // Main stair coming up from 1F.
    [[757, 633], [787, 633], [787, 624], [822, 624], [822, 690], [757, 690]],
  ],
};
