/**
 * Nighthaven 2F, traced on nighthaven-3.jpg. The north lobby and most of the south
 * west room are open to 1F: the objects seen down there belong to 1F and are not
 * repeated. The outdoor terraces lie outside the plan footprint and are left alone.
 * Parts of the Command Center and Servers floors are hidden by the site diamonds.
 */
import type { Vec2 } from '../../../../types';
import type { FloorPack } from '../../pack.ts';
import { PHANTOM_STAIRS_2F } from './stairs.ts';
import { item, rect, region, source, textile, wall, walls } from './shared.ts';

const ROOMS: FloorPack['rooms'] = {
  ccStairs: rect(752.5, 372, 894.5, 410.5),
  ccHall: rect(753, 415, 786, 528.5),
  closet: rect(790, 414.5, 818, 469),
  command: [[821, 414.5], [875.5, 414.5], [875.5, 529.5], [790, 529.5], [790, 472.5], [821, 472.5]],
  servers: [[878.5, 415], [938.5, 415], [938.5, 477], [962, 477], [962, 529.5], [878.5, 529.5]],
  it: rect(878.5, 532, 961.5, 578.5),
  connector: [[943.5, 394], [991.5, 394], [991.5, 422.5], [1019.5, 422.5], [1019.5, 470.5], [943.5, 470.5]],
  electrical: rect(964.5, 473.5, 1019.5, 530),
  meetingHall: rect(994.5, 329, 1018.5, 420),
  meeting: rect(1021.5, 328.5, 1077.5, 420),
  landing: rect(968, 299.5, 1077, 325.5),
  // Open to 1F below the north stairs: darkened so it does not read as floor.
  lobbyVoid: rect(968, 222, 1077, 298),
  // The roof terrace west of the meeting hall, inside the plan footprint.
  terrace: rect(940, 344, 992, 386),
  balcony: [[752.5, 532.5], [875.5, 532.5], [875.5, 601.5], [740, 601.5], [736, 592], [738, 545], [746, 532.5]],
};

const REGIONS: FloorPack['regions'] = [
  region('terrace', [[964, 328], [992, 328], [992, 388], [948, 388], [948, 352], [964, 352]], 'stone', .3, '#5f6668'),
  region('ccStairs', rect(751, 370, 896, 412), 'metal', .25, '#39707c'),
  region('ccHall', rect(751, 412, 788, 530.5), 'metal', .3, '#7c878a'),
  region('closet', rect(788, 412, 819.5, 470.5), 'concrete', .5, '#565a58'),
  region('command', [[819.5, 412], [877, 412], [877, 531], [788, 531], [788, 470.5], [819.5, 470.5]], 'tile', .25, '#7f8a8d'),
  region('servers', [[877, 412], [942, 412], [942, 472], [963, 472], [963, 531], [877, 531]], 'metal', .3, '#55696d'),
  region('it', rect(877, 531, 963, 580), 'concrete', .45, '#6d6a5c'),
  region('connector', [[942, 392], [993, 392], [993, 421], [1022, 421], [1022, 472], [942, 472]], 'carpet', .2, '#6b7a80'),
  region('electrical', rect(963, 472, 1022, 531), 'concrete', .45, '#80847f'),
  region('meetingHall', rect(993, 327, 1020.5, 421), 'tile', .2, '#a89473'),
  region('meeting', rect(1020.5, 327, 1079, 421), 'carpet', .15, '#5d6c74'),
  region('landing', rect(966, 298, 1079, 327), 'tile', .3, '#878f8c'),
  // Floor edges move with floorScale but regions do not, so both openings are cut at
  // their placed positions: the balcony floor runs round its opening.
  ...([rect(718, 531, 877, 559.2), rect(718, 591.4, 877, 603), rect(854.9, 559.2, 877, 591.4),
    rect(718, 559.2, 775.7, 579.8), rect(718, 579.8, 753.6, 591.4)]).map(polygon => region('balcony', polygon, 'concrete', .4, '#6c8290')),
  region('lobbyVoid', [[1030, 272.8], [1079, 272.8], [1079, 299], [977.2, 299], [977.2, 289.6], [1030, 289.6]], 'tile', .3, '#878f8c'),
];

const WALLS: FloorPack['walls'] = [
  ...walls('plaster', '#a9b9be', 'ccStairs', 'balcony'),
  // Lab walls are glazed panels.
  ...walls('tile', '#b9cbd0', 'ccHall', 'servers'),
  ...walls('tile', '#dfe6e7', 'command', 'connector', 'meeting'),
  ...walls('tile', '#e2dccb', 'meetingHall', 'landing'),
  ...walls('plaster', '#b9bdb4', 'closet', 'it', 'electrical'),
];

const PROPS: FloorPack['props'] = [
  // Stair balcony above the Cargo stairs: the planted beds.
  item('stairs-bed-s', 'ccStairs', 'planter', 'Planted bed beside the stair', [826, 397, 858, 409], 'S', .45, 'traced'),
  item('stairs-bed-e', 'ccStairs', 'planter', 'Large leafy bed at the east end', [878, 374, 893, 408], 'W', .7, 'traced'),

  // West hallway.
  item('mh-panel', 'meetingHall', 'painting', 'Panel on the east wall face', [1017.4, 368, 1018.2, 386], 'W', 1.5, 'low', { ...wall }),
  item('hall-post-1', 'ccHall', 'wallLamp', 'Small white fitting on the east wall', [782.3, 424.5, 784.5, 427.5], 'W', 1.9, 'inferred', { ...wall }),
  item('hall-post-2', 'ccHall', 'wallLamp', 'Small white fitting on the east wall', [782.3, 454.0, 784.5, 457.0], 'W', 1.9, 'inferred', { ...wall }),
  item('hall-post-3', 'ccHall', 'wallLamp', 'Small white fitting on the east wall', [782.3, 483.5, 784.5, 486.5], 'W', 1.9, 'inferred', { ...wall }),
  item('hall-post-4', 'ccHall', 'wallLamp', 'Small white fitting on the east wall', [782.3, 513.5, 784.5, 516.5], 'W', 1.9, 'inferred', { ...wall }),

  // Closet off Command Center.

  item('terrace-table', 'terrace', 'slatBench', 'Wide timber bench on the terrace', [944, 354, 968, 372], 'E', .5, 'traced', { replaces: ['west-chair'] }),

  // Command Center: screen wall and three operator desks with their chairs south of them.
  item('cc-screens', 'command', 'screenBank', 'Angled screen wall on a pale dais', [830, 417, 868, 441], 'S', 1.9, 'inferred'),
  item('cc-desk-n', 'command', 'monitorDesk', 'Operator desk below the diamond', [832, 459, 856, 469], 'S', 1.25, 'traced', { variant: 2 }),
  item('cc-desk-w', 'command', 'monitorDesk', 'Operator desk, west', [792, 497.5, 813.5, 507], 'S', 1.25, 'traced', { variant: 2 }),
  item('cc-desk-e', 'command', 'monitorDesk', 'Operator desk, east', [833, 497.5, 855, 507], 'S', 1.25, 'traced', { variant: 2 }),
  item('cc-chair-n', 'command', 'officeChair', 'Operator chair', [837.5, 469.5, 842.5, 474.5], 'N', 1.1, 'inferred'),
  item('cc-chair-w', 'command', 'officeChair', 'Operator chair', [796, 507.5, 801.5, 513], 'N', 1.1, 'inferred'),
  item('cc-chair-e', 'command', 'officeChair', 'Operator chair', [838, 507.5, 843.5, 513], 'N', 1.1, 'inferred'),

  // Servers.
  // Saved positions cross the dim strips along both east walls, so they are drawn overhead.
  item('srv-duct-se', 'servers', 'pipeRun', 'Overhead teal services on the far east wall', [956, 481, 961, 508], 'W', 2.4, 'low', { ...wall }),
  item('srv-rack-nw', 'servers', 'serverRack', 'Rack on the west wall', [879.5, 418, 885.5, 436], 'E', 2, 'low', { variant: 1 }),
  item('srv-rack-w', 'servers', 'serverRack', 'Rack on the west wall', [879.5, 438, 885.5, 458], 'E', 2, 'low', { variant: 1 }),
  item('srv-console', 'servers', 'serverConsole', 'Central console with a teal disc', [891, 463, 918.5, 478], 'S', 1.1, 'traced'),
  item('srv-trays', 'servers', 'trayStack', 'Grey tray stack', [928.5, 493, 938.5, 508], 'S', .6, 'inferred', { variant: 0 }),
  item('srv-duct', 'servers', 'pipeRun', 'Low cable tray on the south wall', [906.5, 525.5, 946, 528.5], 'N', .5, 'low', { ...wall }),

  // IT.
  item('it-desk', 'it', 'orangeTop', 'Orange lit desk with a screen', [906, 562, 926, 572], 'N', 1.2, 'traced', { variant: 1 }),
  item('it-lamp', 'it', 'floorLamp', 'Round white lamp', [880, 563, 886, 572], 'N', 1.4, 'inferred'),
  item('it-chair', 'it', 'officeChair', 'Chair beside the lit desk', [926.5, 556, 936, 567], 'W', 1.05, 'inferred'),
  item('it-shelf', 'it', 'openShelving', 'Low shelving on the south wall', [940, 570, 958, 576], 'N', 1.2, 'low'),

  // Connector: the two blue consoles and planting.
  item('con-console-e', 'connector', 'blueConsole', 'Blue curved console, east', [994.5, 424.5, 1009, 449], 'W', 1.15, 'traced'),
  item('con-console-w', 'connector', 'blueConsole', 'Blue console, south west', [947, 448.5, 962.5, 468], 'E', 1.15, 'traced'),
  item('con-planter', 'connector', 'planter', 'Green bed behind the west console', [964.5, 448, 971.5, 468.5], 'W', .7, 'traced'),
  item('con-bed', 'connector', 'planter', 'Low dark bed at the west wall', [944.5, 420.5, 956.5, 427.5], 'S', .35, 'low'),

  // Electrical.
  // Saved positions cross the whole room, including the printed grey block and the white unit.
  item('el-unit', 'electrical', 'applianceUnit', 'White upright unit', [980, 505, 995, 517], 'N', 1.4, 'traced', { variant: 0 }),

  // Meeting hallway.

  // Dark fittings drawn on the electrical room's wall faces.
  item('el-switches', 'electrical', 'switchPanel', 'Wall panel with three white switches', [1016.5, 499, 1019.5, 508], 'W', 1.4, 'low', { ...wall }),
  item('el-vent', 'electrical', 'wallVent', 'Dark vent on the north wall', [975, 473.8, 985, 476.3], 'S', 1.9, 'low', { ...wall }),

  // Meeting room.
  item('meet-table', 'meeting', 'meetingTable', 'Oval meeting table with teal chairs', [1027, 362, 1048.5, 402], 'S', 1, 'traced'),
  item('meet-screen-n', 'meeting', 'tv', 'Framed screen on the east wall', [1071.5, 345, 1076.5, 360], 'W', 1.6, 'inferred', { ...wall, variant: 1 }),
  item('meet-screen-s', 'meeting', 'tv', 'Framed screen on the east wall', [1071.5, 368, 1076.5, 383], 'W', 1.6, 'inferred', { ...wall, variant: 1 }),
  item('meet-sideboard', 'meeting', 'techCabinet', 'Low dark unit on the east wall', [1071, 389, 1076, 405], 'W', .9, 'inferred', { variant: 4 }),
  item('meet-board', 'meeting', 'painting', 'Dark board on the west wall', [1022, 362, 1022.8, 386], 'E', 1.6, 'low', { ...wall, variant: 3 }),

  // North stair landing.
  item('landing-lamp', 'landing', 'wallLamp', 'Landing wall light', [1073.8, 310, 1076.5, 314], 'W', 2.1, 'low', { ...wall }),

  // South west balcony around the opening.
  item('bal-hedge', 'balcony', 'planter', 'Hedge bed at the west end', [740, 547, 751.5, 591], 'E', .8, 'traced'),
  item('bal-rail-n', 'balcony', 'railing', 'Guard rail above the opening, north', [793, 551.5, 854, 553], 'S', 1.05, 'inferred', { variant: 1 }),
  item('bal-rail-e', 'balcony', 'railing', 'Guard rail above the opening, east', [852, 554.5, 853.5, 588], 'W', 1.05, 'inferred', { variant: 1 }),
  item('bal-generator', 'balcony', 'generator', 'Yellow machine on the south ledge', [791.5, 592, 802.5, 600], 'N', .9, 'traced', { variant: 0 }),
];

const TEXTILES: FloorPack['textiles'] = [
  textile('hall-patch', 'ccHall', 'plain', 'Pale floor panel on the west side', rect(754.5, 467, 770, 524), 'traced', '#c9c3b2'),
  textile('closet-cloth', 'closet', 'tarp', 'White cloth heap in the corner', [[791.5, 416], [808, 416], [806, 422], [797, 428], [791.5, 429]], 'low', '#d6d3c8'),
  textile('it-litter', 'it', 'cardboard', 'Flattened cartons by the north wall', rect(896, 534, 912, 540), 'low'),
  textile('el-plate', 'electrical', 'rubber', 'Grey floor plate by the west wall', rect(966, 496, 978, 524), 'low', '#7f8a8e'),
  textile('cc-papers', 'command', 'cardboard', 'Papers by the south wall', rect(792, 522.5, 804, 528), 'low', '#d9d6cc'),
  textile('landing-patch', 'landing', 'plain', 'Warm floor patch on the landing', rect(976, 307, 1016, 323), 'low', '#a8a294'),
  textile('balcony-line', 'balcony', 'plain', 'Yellow floor marking', rect(857, 545, 858.5, 590), 'traced', '#b9a54a'),
];

const STAINS: FloorPack['stains'] = [
  { at: [902, 505], radius: [18, 14], strength: .4 },
  { at: [915, 545], radius: [22, 9], strength: .45 },
  { at: [985, 505], radius: [14, 12], strength: .4 },
  { at: [865, 570], radius: [8, 24], strength: .35 },
  { at: [800, 438], radius: [9, 18], strength: .5 },
];

const LIGHTS: FloorPack['lights'] = [
  { at: [772, 388], color: '#38c6e6', intensity: 1.2, radius: 4 },
  { at: [875, 398], color: '#8fd28a', intensity: .7, radius: 3.4 },
  { at: [771, 427], color: '#eef5ff', intensity: 1.2, radius: 3 },
  { at: [771, 510], color: '#eef5ff', intensity: 1.2, radius: 3 },
  { at: [848, 428], color: '#9bd6e8', intensity: 1, radius: 3.8 },
  { at: [805, 500], color: '#cfe6ee', intensity: .6, radius: 3.6 },
  { at: [850, 505], color: '#cfe6ee', intensity: .6, radius: 3.6 },
  { at: [895, 440], color: '#49c3c9', intensity: .8, radius: 4 },
  { at: [905, 472], color: '#53d2d8', intensity: 1.1, radius: 2.6 },
  { at: [950, 500], color: '#49c3c9', intensity: .9, radius: 3 },
  { at: [915, 563], color: '#ffb23f', intensity: 1.4, radius: 2.8 },
  { at: [895, 545], color: '#f1ead4', intensity: .5, radius: 3.6 },
  { at: [1000, 437], color: '#4fb4ff', intensity: 1, radius: 3 },
  { at: [968, 425], color: '#dcebf2', intensity: .5, radius: 4 },
  { at: [990, 500], color: '#f3f5ee', intensity: .8, radius: 3.6 },
  { at: [1007, 350], color: '#ffd8a0', intensity: .9, radius: 3 },
  { at: [1040, 345], color: '#f2f6fb', intensity: .9, radius: 3.6 },
  { at: [1040, 385], color: '#ffe0b4', intensity: .7, radius: 3.6 },
  { at: [1000, 312], color: '#dbe8ea', intensity: .7, radius: 4.5 },
  { at: [745, 565], color: '#54b6ea', intensity: .9, radius: 3.4 },
  { at: [805, 540], color: '#bcd6e4', intensity: .6, radius: 4.5 },
  { at: [865, 595], color: '#ff8a4a', intensity: .8, radius: 3 },
];

/**
 * Openings down to 1F, as placed pixels: voids are never scaled, so these already include
 * `floorScale`. The floor regions are cut to the same edges and the guard rails stand on
 * them. Both stop short of the slab holes the app already cuts above the 1F flights.
 */
export const OPENINGS_2F: { id: string; room: string; polygon: Vec2[] }[] = [
  { id: 'lobby-opening', room: 'lobbyVoid', polygon: [[977.2, 222], [1077, 222], [1077, 272.8], [1030, 272.8], [1030, 289.6], [977.2, 289.6]] },
  { id: 'balcony-opening', room: 'balcony', polygon: [[775.7, 559.2], [854.9, 559.2], [854.9, 591.4], [753.6, 591.4], [753.6, 579.8], [775.7, 579.8]] },
];

export const SECOND: FloorPack = {
  source: source('2F', 3, '1785c89feb2cc315e254eff5bc923bdca8c336f6838acf1f2e4f1602194165a4'),
  rooms: ROOMS,
  regions: REGIONS,
  walls: WALLS,
  stains: STAINS,
  props: PROPS,
  textiles: TEXTILES,
  lights: LIGHTS,
  stairwells: [],
  floorScale: 1.055,
  // Most of the hall by the command centre, and part of the terrace, are outside the footprint.
  extraFloor: [ROOMS.ccHall!, ROOMS.terrace!],
  voids: OPENINGS_2F.map(opening => opening.polygon),
  phantomStairs: PHANTOM_STAIRS_2F,
  // The terrace table's end was traced into the plan as a wall.
  phantomWalls: [{ prop: 'terrace-table', a: [962.5, 357], b: [962.5, 370] }],
};
