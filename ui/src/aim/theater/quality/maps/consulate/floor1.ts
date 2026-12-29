/**
 * Consulate 1F, traced on the 1600x900 sheet 2. Most rooms carry the sheet's red "line of
 * sight floor" hatching, which hides detail: identities there are inferred from faint
 * outlines, saved tracks and the room labels. Finishes under the hatching are guesses.
 */
import type { Vec2 } from '../../../../types';
import type { FloorPack, TextileRecord } from '../../pack.ts';
import { box, facing, item, onWall, pool, textile, turned } from './shared.ts';
import { STAIRS_1F } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  statue: [[933, 505], [933, 453], [936, 445], [942, 439], [951, 434], [960, 433], [972, 433], [982, 437], [990, 444], [996, 455],
    [996, 532], [932, 532], [932, 505]],
  yellowStairs: box(818, 461, 873, 508),
  nwHall: box(818, 508, 876, 552),
  pianoHall: box(876, 508, 932, 532),
  piano: [[818, 552], [876, 552], [889, 569], [889, 596], [876, 612], [818, 612]],
  closet: box(818, 612, 856, 636),
  expo: [[876, 532], [932, 532], [932, 636], [856, 636], [856, 612], [876, 612], [889, 596], [889, 569], [876, 552]],
  lounge: box(932, 532, 996, 602),
  lobby: box(932, 602, 996, 644),
  vestibule: box(944, 644, 983, 678),
  tellerHall: box(996, 508, 1055, 532),
  tellers: box(996, 532, 1055, 602),
  visaHall: box(996, 602, 1084, 638),
  visa: [[1055, 508], [1126, 508], [1126, 533], [1139, 547], [1139, 594], [1131, 608], [1084, 608], [1084, 602], [1055, 602]],
  visaEntry: box(1084, 608, 1126, 640),
  emergency: box(1074, 465, 1126, 508),
};

/** Diagonal inlay lines both ways across a rectangle, as thin flat strips. */
function lattice(prefix: string, room: string, [x0, y0, x1, y1]: number[], spacing: number): TextileRecord[] {
  const out: TextileRecord[] = [];
  for (const slope of [1, -1]) {
    // Lines y = slope * x + c.
    const cs = [y0 - slope * x0, y0 - slope * x1, y1 - slope * x0, y1 - slope * x1];
    for (let c = Math.ceil(Math.min(...cs) / spacing) * spacing; c < Math.max(...cs); c += spacing) {
      const a = (y0 - c) / slope, b = (y1 - c) / slope;
      const from = Math.max(x0, Math.min(a, b)), to = Math.min(x1, Math.max(a, b));
      if (to - from < 3) continue;
      const p: Vec2 = [from, slope * from + c], q: Vec2 = [to, slope * to + c];
      const n: Vec2 = [-slope * .42, .42];
      out.push(textile(`${prefix}-${out.length}`, room, 'plain', 'Dark inlay line',
        [[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]], [q[0] - n[0], q[1] - n[1]], [p[0] - n[0], p[1] - n[1]]],
        'traced', '#4a3a28', 1));
    }
  }
  return out;
}

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 2, image: '/blueprints/consulate-2.jpg', size: [1600, 900],
    sha256: 'cadc2aa4f7e2b84a371e3a47496094caac32be06a75ed0a55b026db8639b7a85' },
  floorScale: 1.015,
  rooms,
  regions: [
    { room: 'statue', finish: 'tile', grime: .15, tint: '#cbb58c', polygon: rooms.statue },
    { room: 'yellowStairs', finish: 'wood', grime: .25, tint: '#8a6a45', polygon: rooms.yellowStairs },
    { room: 'nwHall', finish: 'checker', grime: .3, tint: '#c3aa85', polygon: rooms.nwHall },
    { room: 'pianoHall', finish: 'checker', grime: .25, tint: '#cbbfa8', polygon: rooms.pianoHall },
    { room: 'piano', finish: 'parquet', grime: .2, tint: '#72503d', polygon: rooms.piano },
    { room: 'closet', finish: 'tile', grime: .35, tint: '#c2b498', polygon: rooms.closet },
    { room: 'expo', finish: 'parquet', grime: .2, tint: '#8b6c50', polygon: rooms.expo },
    { room: 'lounge', finish: 'stone', grime: .2, tint: '#b9b6ae', polygon: rooms.lounge },
    { room: 'lobby', finish: 'stone', grime: .25, tint: '#b8a582', polygon: rooms.lobby },
    { room: 'vestibule', finish: 'stone', grime: .25, tint: '#c4ad86', polygon: rooms.vestibule },
    { room: 'tellerHall', finish: 'parquet', grime: .25, tint: '#74594a', polygon: rooms.tellerHall },
    { room: 'tellers', finish: 'parquet', grime: .25, tint: '#8e7256', polygon: rooms.tellers },
    { room: 'visaHall', finish: 'parquet', grime: .25, tint: '#7b604e', polygon: rooms.visaHall },
    { room: 'visa', finish: 'stone', grime: .25, tint: '#ab9274', polygon: rooms.visa },
    { room: 'visaEntry', finish: 'stone', grime: .3, tint: '#a18a6e', polygon: rooms.visaEntry },
    { room: 'emergency', finish: 'tile', grime: .3, tint: '#b9b2a4', polygon: rooms.emergency },
  ],
  walls: [
    { room: 'statue', finish: 'plaster', tint: '#d8c7a2' },
    { room: 'yellowStairs', finish: 'panel', tint: '#ab835d' },
    { room: 'nwHall', finish: 'plaster', tint: '#c9b28c' },
    { room: 'pianoHall', finish: 'plaster', tint: '#d3c8b2' },
    { room: 'piano', finish: 'panel', tint: '#945743' },
    { room: 'closet', finish: 'plaster', tint: '#c7bca4' },
    { room: 'expo', finish: 'panel', tint: '#a1664d' },
    { room: 'lounge', finish: 'plaster', tint: '#cfcabd' },
    { room: 'lobby', finish: 'plaster', tint: '#cdb68c' },
    { room: 'vestibule', finish: 'plaster', tint: '#cdb68c' },
    { room: 'tellerHall', finish: 'panel', tint: '#99614a' },
    { room: 'tellers', finish: 'panel', tint: '#a26c50' },
    { room: 'visaHall', finish: 'panel', tint: '#99614a' },
    { room: 'visa', finish: 'plaster', tint: '#c6ab86' },
    { room: 'visaEntry', finish: 'plaster', tint: '#c6ab86' },
    { room: 'emergency', finish: 'plaster', tint: '#c3beb2' },
  ],
  stains: [
    { at: [1092, 522], radius: [8, 7], strength: .2 },
    { at: [838, 622], radius: [8, 6], strength: .2 },
  ],
  props: [
    // Mined world geometry, not a traced floor object: mounted 'ceiling' so floor scaling leaves it.
    item('spiral-upper', 'statue', 'curvedStair', 'Curved stair up to 2F', facing(933.74, 433.21, 994.58, 494.05, 'E'), 4.4, 'traced', { mount: 'ceiling', variant: 1 }),
    // Statue bay: the round garden inside the curved stair, posts and alcove greenery.
    item('round-garden', 'statue', 'planter', 'Round indoor garden with a stone curb', facing(951.5, 454, 975.5, 478, 'S'), 1.7, 'traced'),
    item('stair-posts', 'statue', 'railing', 'White posts at the foot of the curved stair', facing(935, 470.4, 949, 471.6, 'S'), 1.05, 'traced', { variant: 1 }),
    item('statue-cabinet', 'statue', 'cabinet', 'Small dark unit by the stair', facing(977.5, 473.5, 983.5, 477.5, 'S'), .9, 'traced', { variant: 1 }),
    item('alcove-plant', 'statue', 'plant', 'Potted plant in the alcove', facing(979, 518.5, 985.5, 525, 'S'), 1.3, 'traced', { variant: 0 }),
    item('alcove-plant-small', 'statue', 'plant', 'Small plant in the alcove', facing(987, 523, 992, 528, 'S'), .7, 'inferred', { variant: 3 }),
    item('bay-lamp-west', 'statue', 'wallLamp', 'Wall light in the bay', { from: [938.4, 442.6], to: [940, 444.2], width: 2.6 }, 2, 'traced', onWall),
    item('bay-lamp-north', 'statue', 'wallLamp', 'Wall light in the bay', facing(959, 433.6, 962, 435.6, 'S'), 2, 'traced', onWall),
    item('bay-lamp-east', 'statue', 'wallLamp', 'Wall light in the bay', { from: [986.2, 441], to: [984.6, 442.6], width: 2.6 }, 2, 'traced', onWall),

    item('stairs-lamp', 'yellowStairs', 'wallLamp', 'Wall light', facing(818.6, 484, 820.4, 487, 'E'), 2, 'low', onWall),

    // North-west checkered hall: a pillar with potted plants round it.
    item('hall-pillar', 'nwHall', 'squarePillar', 'White pillar', facing(847.8, 531.6, 853.6, 537.2, 'S'), 2.35, 'traced'),
    item('hall-plant-mid', 'nwHall', 'plant', 'Potted plant beside the pillar', facing(838.5, 528.5, 844.5, 534.5, 'S'), 1.1, 'traced', { variant: 0 }),
    item('hall-plant-east', 'nwHall', 'plant', 'Potted plant beside the pillar', facing(855, 528.5, 861, 534.5, 'S'), 1.1, 'traced', { variant: 1 }),
    item('hall-plant-west', 'nwHall', 'plant', 'Potted plant on the west side', facing(820.5, 528.5, 826.5, 534.5, 'E'), 1.1, 'traced', { variant: 2 }),
    item('hall-plant-north', 'nwHall', 'plant', 'Plant in the north-east corner', facing(866.5, 510.5, 872.5, 516.5, 'S'), .9, 'inferred', { variant: 3 }),
    item('hall-stand', 'nwHall', 'cabinet', 'Dark stand by the south wall', facing(835.5, 545, 841.5, 549, 'N'), .9, 'inferred', { variant: 1 }),

    // Piano hallway: empty on the sheet but for greenery.
    item('corridor-plant', 'pianoHall', 'plant', 'Potted plant', facing(882, 524, 888, 529.5, 'N'), 1, 'inferred', { variant: 2 }),
    item('corridor-art', 'pianoHall', 'painting', 'Framed picture (dressing)', facing(901, 508.2, 911, 508.8, 'S'), 1.6, 'low', onWall),

    // Piano room.
    item('grand-piano', 'piano', 'piano', 'Grand piano', facing(835.5, 575, 851, 586, 'W'), 1.15, 'inferred', { variant: 2 }),
    item('piano-stool', 'piano', 'stool', 'Piano stool', facing(831.3, 578.8, 834.5, 582, 'E'), .5, 'low', { variant: 1 }),
    item('window-seat-north', 'piano', 'bench', 'Long pale seat along the west wall', facing(821, 558, 825.5, 577.4, 'E'), .8, 'inferred', { variant: 2 }),
    item('window-seat-south', 'piano', 'bench', 'Long pale seat along the west wall', facing(821, 582.4, 825.5, 601.8, 'E'), .8, 'inferred', { variant: 2 }),
    item('piano-lamp', 'piano', 'floorLamp', 'Standing lamp', facing(853, 554, 857, 558, 'S'), 1.6, 'low'),
    item('piano-chair', 'piano', 'chair', 'Dark chair by the south wall', facing(852, 598, 855.6, 601.6, 'N'), .95, 'low', { variant: 2 }),
    item('piano-plant', 'piano', 'plant', 'Plant in the south-east corner', facing(868, 601, 874, 607, 'W'), 1.2, 'low', { variant: 2 }),
    item('piano-art', 'piano', 'painting', 'Framed picture (dressing)', facing(838, 552.2, 848, 552.8, 'S'), 1.7, 'low', onWall),

    // Closet: cream shelving, a brown carton and dark stock.
    item('closet-shelf', 'closet', 'openShelving', 'Cream shelving on the west wall', facing(820.2, 614.8, 824.4, 627, 'E'), 1.9, 'inferred', { variant: 1 }),
    item('closet-boxes', 'closet', 'boxStack', 'Brown cartons', facing(826, 627.6, 834, 633.6, 'N'), 1, 'traced', { variant: 0 }),
    item('closet-crate', 'closet', 'crate', 'Dark stock', facing(843, 628.5, 849, 633.8, 'N'), .6, 'low', { variant: 1 }),

    // Exposition room: cases on the faint pale shapes.
    item('case-north', 'expo', 'displayCase', 'Display case', facing(900.5, 554.4, 915, 559.6, 'S'), 1.2, 'inferred', { variant: 0 }),
    item('case-east', 'expo', 'displayCase', 'Display case', facing(919.6, 584.8, 925, 595.2, 'W'), 1.2, 'inferred', { variant: 0 }),
    item('case-middle', 'expo', 'displayCase', 'Display case', facing(894.5, 613, 900, 626, 'E'), 1.2, 'inferred', { variant: 2 }),
    item('case-south', 'expo', 'displayCase', 'Display case', facing(880.4, 625, 889.4, 630.6, 'N'), 1.1, 'low', { variant: 1 }),
    item('case-west', 'expo', 'displayCase', 'Display case', facing(883.6, 540, 893.6, 545.2, 'S'), 1.5, 'inferred', { variant: 2 }),
    item('expo-art-west', 'expo', 'painting', 'Exhibit picture', facing(876.6, 537, 877.2, 548, 'E'), 1.6, 'low', onWall),
    item('expo-art-south', 'expo', 'painting', 'Exhibit picture', facing(904, 634.6, 916, 635.2, 'N'), 1.6, 'low', onWall),
    item('expo-art-east', 'expo', 'painting', 'Exhibit picture', facing(931.2, 535, 931.8, 545, 'W'), 1.6, 'low', onWall),

    // Lounge: a kerbed square nobody enters in saved tracks, with seating inside.
    item('kerb-north', 'lounge', 'loungeKerb', 'Stone kerb of the lounge square', facing(946.4, 546.6, 982.6, 548.4, 'S'), .85, 'traced'),
    item('kerb-south', 'lounge', 'loungeKerb', 'Stone kerb of the lounge square', facing(946.4, 586.6, 982.6, 588.4, 'N'), .85, 'traced'),
    item('kerb-west', 'lounge', 'loungeKerb', 'Stone kerb of the lounge square', facing(946.4, 548.8, 948.2, 586.2, 'E'), .85, 'traced'),
    item('kerb-east', 'lounge', 'loungeKerb', 'Stone kerb of the lounge square', facing(980.8, 548.8, 982.6, 586.2, 'W'), .85, 'traced'),
    item('teal-sofa', 'lounge', 'sofa', 'Teal sofa', facing(951.6, 565.4, 958, 583.4, 'E'), .85, 'inferred', { variant: 2 }),
    item('pale-case', 'lounge', 'displayCase', 'Pale glazed bar, read as a display case', facing(956.4, 550.8, 975, 556, 'S'), 1, 'inferred', { variant: 1, replaces: ['inset-desk'] }),
    item('pale-table', 'lounge', 'bench', 'Long pale piece lying at an angle', turned(973, 563.5, 4, 15, 65), .45, 'inferred', { variant: 2 }),
    item('centre-table', 'lounge', 'coffeeTable', 'Red-brown low table', facing(961.8, 565, 967, 571, 'S'), .5, 'traced', { variant: 2 }),
    item('lounge-unit', 'lounge', 'cabinet', 'Small dark unit on the south side', facing(953, 591.5, 961, 595.5, 'N'), .8, 'traced', { variant: 1 }),

    // Lobby: the red reception desk and its chair.
    item('reception-desk', 'lobby', 'counter', 'Red-topped reception desk', facing(956, 613.6, 975, 619.8, 'S'), 1.25, 'traced', { variant: 0 }),
    item('reception-chair', 'lobby', 'officeChair', 'Chair behind the desk', facing(963, 608, 967.2, 612.4, 'S'), 1.1, 'low'),
    item('lobby-bench-west', 'lobby', 'bench', 'Bench by the entrance', facing(937, 633.6, 954, 637.6, 'N'), .8, 'inferred', { variant: 2 }),
    item('lobby-bench-east', 'lobby', 'bench', 'Bench by the entrance', facing(970, 633.6, 988, 637.6, 'N'), .8, 'inferred', { variant: 2 }),
    item('lobby-shelves', 'lobby', 'openShelving', 'Dark unit on the east wall', facing(985.2, 613, 989.4, 628, 'W'), 1.9, 'low', { variant: 2 }),
    item('lobby-lamp', 'lobby', 'wallLamp', 'Wall light', facing(932.8, 640, 934.6, 643, 'E'), 2, 'low', onWall),
    item('vestibule-unit', 'vestibule', 'cabinet', 'Dark unit by the main door', facing(976.6, 654.5, 980.8, 668, 'W'), .9, 'inferred', { variant: 1 }),

    // Tellers hallway: the hatch keeps the middle clear.
    item('teller-hall-north', 'tellerHall', 'cabinet', 'Dark unit at the east end', facing(1049.4, 509.6, 1053.4, 515, 'W'), .9, 'low', { variant: 1 }),
    item('teller-hall-south', 'tellerHall', 'cabinet', 'Dark unit at the east end', facing(1049.4, 525, 1053.4, 530.4, 'W'), .9, 'low', { variant: 1 }),
    item('teller-hall-plant', 'tellerHall', 'plant', 'Potted plant', facing(998.6, 517, 1004, 522.5, 'E'), 1, 'low', { variant: 1 }),
    item('teller-hall-art', 'tellerHall', 'painting', 'Framed picture (dressing)', facing(1004, 508.2, 1014, 508.8, 'S'), 1.6, 'low', onWall),

    // Tellers: a T of counters on the dark strips, staff side to the east.
    item('teller-counter-north', 'tellers', 'tellerCounter', 'Teller counter, short arm', facing(1013, 551.6, 1040, 556.8, 'N'), 1.55, 'inferred'),
    item('teller-counter-west', 'tellers', 'tellerCounter', 'Teller counter, long arm', facing(1022.6, 558, 1028.6, 585, 'W'), 1.55, 'inferred'),
    item('teller-chair-a', 'tellers', 'officeChair', 'Teller chair', facing(1032.5, 562, 1037, 566.5, 'W'), 1.1, 'low'),
    item('teller-chair-b', 'tellers', 'officeChair', 'Teller chair', facing(1032.5, 575, 1037, 579.5, 'W'), 1.1, 'low'),
    item('teller-desk-north', 'tellers', 'desk', 'Desk on the east wall', facing(1046.8, 540, 1052.4, 550, 'W'), 1.2, 'inferred', { variant: 1 }),
    item('teller-desk-south', 'tellers', 'desk', 'Desk on the east wall', facing(1046.8, 561, 1052.4, 571, 'W'), 1.2, 'inferred', { variant: 1 }),
    item('teller-files', 'tellers', 'filingCabinet', 'Filing cabinets on the south wall', facing(1029.6, 594.6, 1040, 599, 'N'), 1.3, 'inferred'),

    // Visa hallway.
    item('visa-rope-hall', 'visaHall', 'queueRope', 'Queue rope at the east end', facing(1076, 610, 1078.4, 630, 'W'), 1, 'inferred'),
    item('hall-art-a', 'visaHall', 'painting', 'Framed picture (dressing)', facing(1022, 635.2, 1032, 635.8, 'N'), 1.6, 'low', onWall),
    item('hall-art-b', 'visaHall', 'painting', 'Framed picture (dressing)', facing(1046, 635.2, 1056, 635.8, 'N'), 1.6, 'low', onWall),
    item('hall-lamp-a', 'visaHall', 'wallLamp', 'Wall light', facing(1003, 635.2, 1006, 637.2, 'N'), 2, 'traced', onWall),

    // Visa: queue line, pillared service counters, clerks' desks in the bay.
    item('visa-queue', 'visa', 'queueRope', 'Long queue barrier', facing(1076.2, 559, 1078.4, 590, 'W'), 1, 'inferred'),
    item('visa-pillar-a', 'visa', 'squarePillar', 'Square pillar', facing(1080.6, 533.2, 1086.8, 539.4, 'S'), 2.35, 'traced'),
    item('visa-pillar-b', 'visa', 'squarePillar', 'Square pillar', facing(1080.6, 550.4, 1086.8, 556.6, 'S'), 2.35, 'traced'),
    item('visa-pillar-c', 'visa', 'squarePillar', 'Square pillar', facing(1104, 539.6, 1109.2, 544.8, 'S'), 2.35, 'traced'),
    item('visa-pillar-d', 'visa', 'squarePillar', 'Square pillar', facing(1104, 559.6, 1109.2, 564.8, 'S'), 2.35, 'traced'),
    item('visa-pillar-e', 'visa', 'squarePillar', 'Square pillar', facing(1104, 584, 1109.2, 589.2, 'S'), 2.35, 'traced'),
    item('visa-window-north', 'visa', 'tellerCounter', 'Glazed service counter', facing(1103.4, 545.4, 1109.4, 559, 'W'), 1.55, 'inferred'),
    item('visa-window-south', 'visa', 'tellerCounter', 'Glazed service counter', facing(1103.4, 565.4, 1109.4, 583.4, 'W'), 1.55, 'inferred'),
    item('clerk-desk-north', 'visa', 'desk', 'Clerk desk in the bay', facing(1120.4, 553, 1126, 563, 'W'), 1.2, 'inferred', { variant: 0 }),
    item('clerk-desk-south', 'visa', 'desk', 'Clerk desk in the bay', facing(1120.4, 573, 1126, 583, 'W'), 1.2, 'inferred', { variant: 0 }),
    item('clerk-chair-north', 'visa', 'officeChair', 'Clerk chair', facing(1128, 556, 1132.4, 560.4, 'W'), 1.1, 'low'),
    item('clerk-chair-south', 'visa', 'officeChair', 'Clerk chair', facing(1128, 576, 1132.4, 580.4, 'W'), 1.1, 'low'),
    item('visa-chair-a', 'visa', 'chair', 'Loose chair by the north pillars', facing(1083, 516, 1086.6, 519.6, 'E'), .9, 'low', { variant: 1 }),
    item('visa-chair-b', 'visa', 'chair', 'Loose chair by the north pillars', facing(1088, 523, 1091.6, 526.6, 'S'), .9, 'low', { variant: 1 }),
    item('visa-art', 'visa', 'painting', 'Framed picture (dressing)', facing(1090, 508.2, 1100, 508.8, 'S'), 1.6, 'low', onWall),
    item('visa-plant', 'visa', 'plant', 'Potted plant', facing(1117, 593, 1123, 599, 'W'), 1.2, 'low', { variant: 0 }),

    // Visa entrance.
    item('entry-bench', 'visaEntry', 'bench', 'Bench on the south wall', facing(1098, 632.4, 1114, 636.4, 'N'), .8, 'low', { variant: 0 }),
    item('entry-unit', 'visaEntry', 'cabinet', 'Unit beside the pillar', facing(1086.4, 608, 1094, 611.2, 'S'), .9, 'low', { variant: 1 }),

    // Emergency room: cots on the blue mat, stores on the east wall.
    item('cot-north', 'emergency', 'bed', 'Cot on the blue mat', facing(1092, 483.6, 1105.4, 489.8, 'E'), .6, 'low', { variant: 2 }),
    item('cot-south', 'emergency', 'bed', 'Cot on the blue mat', facing(1092, 493.4, 1105.4, 499.6, 'E'), .6, 'low', { variant: 2 }),
    item('medical-store', 'emergency', 'cabinet', 'Stores on the east wall', facing(1118.4, 472, 1122.4, 487.6, 'W'), 1.8, 'inferred', { variant: 1 }),
    item('emergency-bench', 'emergency', 'bench', 'Pale bench by the south wall', facing(1082.5, 501.6, 1095.5, 505.6, 'N'), .5, 'traced', { variant: 1 }),
    item('emergency-lamp', 'emergency', 'wallLamp', 'Emergency light', facing(1100, 465.6, 1103, 467.6, 'S'), 2, 'low', { mount: 'wall', variant: 3 }),
  ],
  textiles: [
    ...lattice('inlay-north', 'statue', [936, 482, 987, 500], 11),
    ...lattice('inlay-stem', 'statue', [951, 500, 971, 525], 11),
    textile('piano-rug', 'piano', 'persian', 'Faint square rug under the piano', box(828, 569, 861, 598), 'low', '#7a2f24'),
    textile('expo-runner', 'expo', 'plain', 'Display carpet', box(897, 566, 916, 606), 'low', '#6d2c22'),
    textile('lounge-rug', 'lounge', 'persian', 'Patterned floor inside the kerb', box(949, 549, 980, 586), 'traced', '#a8804c'),
    textile('lounge-papers', 'lounge', 'cardboard', 'Loose papers', [[964.9, 574.6], [970.4, 576.2], [969.3, 578.4], [964.4, 576.8]], 'low', '#b9ae94', 1),
    textile('lounge-band-west', 'lounge', 'plain', 'Dark floor band', box(938, 540, 940.4, 595), 'traced', '#565650'),
    textile('lounge-band-east', 'lounge', 'plain', 'Dark floor band', box(987.6, 540, 990, 595), 'traced', '#565650'),
    textile('lounge-band-north', 'lounge', 'plain', 'Dark floor band', box(938, 538, 990, 540.4), 'traced', '#565650'),
    textile('lounge-band-south', 'lounge', 'plain', 'Dark floor band', box(938, 594.6, 990, 597), 'traced', '#565650'),
    textile('lobby-carpet', 'lobby', 'plain', 'Maroon carpet', box(934.4, 604, 989, 631), 'traced', '#6f1f22'),
    textile('lobby-runner', 'lobby', 'plain', 'Maroon runner to the door', box(955.5, 631, 970.5, 643), 'traced', '#6f1f22'),
    textile('desk-dais', 'lobby', 'plain', 'Pale floor panel behind the desk', box(951, 604.6, 980, 620), 'traced', '#c9b995', 1),
    textile('star-square', 'vestibule', 'plain', 'Inlaid star, square layer', box(950.5, 652.5, 967, 669), 'traced', '#7a5a30'),
    textile('star-turned', 'vestibule', 'plain', 'Inlaid star, turned layer', [[958.8, 649], [970.5, 660.8], [958.8, 672.5], [947, 660.8]], 'traced', '#8d6a38', 1),
    textile('star-eye', 'vestibule', 'plain', 'Star centre', box(956.3, 658.3, 961.3, 663.3), 'traced', '#2e2418', 2),
    textile('teller-papers', 'tellers', 'cardboard', 'Scattered papers', [[1011, 564.1], [1014.9, 565.2], [1016, 571.9], [1012.1, 570.8]], 'traced', '#9d8f74'),
    textile('visa-band', 'visa', 'plain', 'Dark floor line', box(1075.6, 514, 1077, 558), 'traced', '#55402c'),
    textile('visa-bay-carpet', 'visa', 'plain', 'Carpet in the clerks bay', box(1118, 548, 1136, 594), 'low', '#5d2a24'),
    textile('blue-mat', 'emergency', 'plain', 'Blue floor mat', box(1089.5, 480.5, 1115, 502), 'traced', '#2f4f8c'),
  ],
  lights: [
    pool(942, 476, '#ffe0b3', 1.2, 4), pool(975, 476, '#ffe0b3', 1.2, 4), pool(960, 489, '#ffebc6', 1.08, 4.5), pool(962, 442, '#ffeccc', 0.84, 3.5),
    pool(960, 515, '#fff5e3', 0.84, 3.5), pool(985, 520, '#ffdbac', 0.48, 2.5),
    pool(832, 520, '#ffe8c8', 1.2, 4), pool(864, 538, '#ffe8c8', 1.08, 4), pool(832, 544, '#f0ede6', 0.6, 3),
    pool(830, 480, '#ffebcc', 0.84, 4), pool(893, 519, '#fff5e6', 1.2, 5),
    pool(845, 580, '#ffdebc', 1.32, 6), pool(872, 578, '#ffd9b4', 0.72, 3.5),
    pool(836, 622, '#ffefd6', 0.96, 3.5),
    pool(908, 560, '#ffe2c1', 1.08, 5), pool(918, 612, '#ffd6b4', 0.96, 4.5), pool(886, 620, '#ffd6b4', 0.6, 3),
    pool(939, 590, '#b6d0ff', 0.84, 3.5), pool(989, 590, '#b6d0ff', 0.84, 3.5), pool(964, 540, '#f7f5ed', 0.96, 4.5), pool(964, 578, '#f7f5ed', 0.72, 3.5),
    pool(964, 610, '#fff5de', 1.44, 4.5), pool(944, 628, '#ffe2bd', 0.72, 3), pool(984, 628, '#ffe2bd', 0.72, 3),
    pool(964, 660, '#ffe8c8', 1.08, 4),
    pool(1008, 520, '#ffdebc', 0.84, 4), pool(1044, 520, '#ffdebc', 0.96, 4),
    pool(1038, 546, '#ffe0c1', 1.2, 5.5), pool(1012, 580, '#ffd9b7', 0.84, 4.5),
    pool(1020, 612, '#ffd9b7', 0.72, 4), pool(1060, 628, '#ffe3c6', 1.08, 5),
    pool(1066, 560, '#ffebd6', 1.08, 5.5), pool(1095, 572, '#ffe6ce', 0.96, 5), pool(1124, 570, '#ffe6ce', 0.84, 4), pool(1095, 520, '#ffe6ce', 0.84, 4),
    pool(1104, 624, '#ffe6ce', 1.08, 4.5),
    pool(1098, 486, '#edf3ff', 1.08, 5),
  ],
  stairwells: STAIRS_1F,
  // The plan has a short wall where the sheet shows the pale glazed bar in the lounge square.
  // The mined cells of both curved flights; the upper one is the spiral-upper prop.
  modelledStairs: [[[932, 430], [999, 430], [999, 506], [932, 506]]],
  phantomWalls: [{ prop: 'pale-case', a: [954, 551.5], b: [968, 551.5] }],
  suppress: ['island-return'],
};
