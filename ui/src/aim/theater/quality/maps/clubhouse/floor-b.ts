/**
 * Clubhouse B (sheet 1). Positions are traced on the 1600x900 sheet and cross-read against
 * saved position tracks; which object is which in the arsenal and church follows a public
 * video (identity only). Heights are estimates. Decoration only.
 */
import type { FloorPack } from '../../pack.ts';
import { facing, item, onCeiling, onWall, rect, textile } from './helpers.ts';

const rooms: FloorPack['rooms'] = {
  stair: [[678, 124], [757, 124], [757, 237], [722, 237], [722, 166], [716, 166], [716, 298], [678, 298]],
  hall: [[722, 243], [949, 243], [949, 283], [769, 283], [769, 381], [722, 381]],
  church: [[776, 289], [949, 289], [949, 476], [826, 476], [826, 380], [776, 380]],
  supply: [[678, 386], [820, 386], [820, 476], [678, 476]],
  arsenal: [[763, 124], [838, 124], [838, 106], [930, 106], [930, 140], [988, 140], [1020, 149], [1089, 149], [1089, 336],
    [955, 336], [955, 237], [763, 237]],
  blue: [[956, 343], [1067, 343], [1067, 476], [956, 476]],
  eaststair: [[1067, 385], [1220, 385], [1220, 461], [1180, 461], [1180, 419], [1067, 419]],
  tunnel: [[1031, 476], [1067, 476], [1067, 618], [1031, 618]],
  bunker: [[972, 623], [1094, 623], [1094, 650], [1083, 650], [1083, 689], [1094, 689], [1094, 718], [972, 718],
    [972, 689], [984, 689], [984, 650], [972, 650]],
};

const PROPS: FloorPack['props'] = [
  // Arsenal, north-west half
  item('gun-bench', 'arsenal', 'gunBench', 'Lit steel table with weapon parts and tins', facing(806, 174, 862, 192, 'S'), .9, 'traced',
    { replaces: ['bright-case', 'dark-case'] }),
  item('nw-cases', 'arsenal', 'caseStack', 'Dark cases in the north-west corner', facing(767, 127, 793, 147, 'S'), 1.1, 'inferred', { variant: 4 }),
  item('niche-counter', 'arsenal', 'kitchenCounter', 'Counter in the north niche', facing(846, 108, 902, 120, 'S'), .92, 'inferred'),
  item('niche-shelf', 'arsenal', 'openShelving', 'Narrow shelving at the niche end', facing(906, 108, 926, 120, 'S'), 1.8, 'low'),
  item('west-rack', 'arsenal', 'openShelving', 'Shelving on the west wall', facing(764, 182, 774, 226, 'E'), 1.9, 'inferred'),

  // Arsenal, east half
  item('case-stack-a', 'arsenal', 'caseStack', 'Stack of hard cases by the generator', facing(923, 180, 946, 209, 'S'), 2.05, 'inferred', { variant: 1 }),
  item('generator', 'arsenal', 'generator', 'Yellow and black unit beside the stack', facing(906, 182, 921, 205, 'W'), 1.0, 'traced', { variant: 0 }),
  item('case-stack-b', 'arsenal', 'caseStack', 'Middle stack of hard cases', facing(973, 214, 999, 243, 'S'), 2.1, 'traced', { variant: 2 }),
  item('case-stack-c', 'arsenal', 'caseStack', 'South stack of hard cases', facing(985, 271, 1016, 296, 'S'), 1.3, 'traced', { variant: 3, heightFrom: 'tracks' }),
  item('case-rack', 'arsenal', 'caseRack', 'Shelving loaded with flight cases', facing(1027, 188, 1047, 214, 'W'), 2.2, 'inferred'),
  item('gun-cabinet', 'arsenal', 'gunCabinet', 'Glass-fronted gun cabinet', facing(1028, 216, 1046, 240, 'W'), 1.9, 'inferred'),
  item('grinder-bench', 'arsenal', 'armsBench', 'Green-topped bench on the north wall', facing(938, 142, 978, 155, 'S'), .92, 'inferred', { variant: 1 }),
  item('blue-box', 'arsenal', 'blueCrate', 'Blue job box', facing(1022, 151, 1038, 166, 'S'), .8, 'inferred'),
  item('planks', 'arsenal', 'planks', 'Boards leaning in the north-east corner', facing(1045, 151, 1068, 163, 'S'), 1.5, 'inferred'),
  item('arms-bench', 'arsenal', 'armsBench', 'Wooden-topped bench with grinder, kettle and radio', facing(1064, 162, 1086, 212, 'W'), .92, 'traced'),
  item('arms-board', 'arsenal', 'gunWall', 'Guns and spanners on a green board', facing(1084.5, 162, 1088.5, 212, 'W'), 2.0, 'inferred', onWall),
  item('arms-cupboards', 'arsenal', 'upperCabinets', 'Cupboards above the bench', facing(1079, 160, 1088.5, 214, 'W'), 2.6, 'inferred', onWall),
  item('drill-bench', 'arsenal', 'drillBench', 'Bench drill on the east wall', facing(1065, 226, 1084, 266, 'W'), 1.55, 'inferred'),
  item('drawer-bank', 'arsenal', 'drawerBank', 'White drawer units', facing(1069, 272, 1087, 328, 'W'), .92, 'traced'),
  item('wall-guns-east', 'arsenal', 'gunWall', 'Second gun board', facing(1084.5, 232, 1088.5, 268, 'W'), 1.9, 'inferred', onWall),
  item('south-extinguisher', 'arsenal', 'extinguisher', 'Fire extinguisher on the west wall', facing(954, 326, 963, 336, 'E'), 1.35, 'low', onWall),
  item('lamp-north', 'arsenal', 'ceilingLamp', 'Cold lamp over the lit table', facing(824, 172, 836, 184, 'S'), 3.0, 'inferred', onCeiling),
  item('lamp-south', 'arsenal', 'ceilingLamp', 'Cold lamp over the east floor', facing(982, 252, 994, 264, 'S'), 3.0, 'inferred', onCeiling),

  // Church
  item('club-table', 'church', 'clubTable', 'The club\'s long meeting table', { from: [874, 415], to: [874, 342], width: 23 }, .8, 'traced', { heightFrom: 'tracks' }),
  // The sheet shows chairs along the west side only.
  ...[351, 366, 381, 396].map((y, i) =>
    item('chair-w' + i, 'church', 'chair', 'Meeting chair, west side', facing(851, y - 4.5, 861, y + 4.5, 'E'), .95, i < 3 ? 'traced' : 'inferred')),
  item('chair-head', 'church', 'armchair', 'Head chair at the south end', facing(866, 418, 882, 430, 'N'), 1.15, 'traced'),
  item('club-trunk', 'church', 'trunk', 'Blue trunk by the north wall', facing(790, 291, 808, 306, 'S'), .7, 'inferred'),
  item('club-keg', 'church', 'barrel', 'Pale keg beside the trunk', facing(810, 290, 819, 299, 'S'), .75, 'low', { variant: 1 }),
  item('north-sideboard', 'church', 'cabinet', 'Long dark sideboard on the north wall', facing(822, 289.5, 870, 301, 'S'), .95, 'traced'),
  item('north-shelf', 'church', 'bottleShelf', 'Shelf unit on the north wall', facing(872, 289.5, 895, 299, 'S'), 1.85, 'inferred'),
  item('east-shelf', 'church', 'bottleShelf', 'Side shelf with bottles and red tins', facing(937, 298, 949, 332, 'W'), 1.6, 'traced'),
  item('east-keg', 'church', 'barrel', 'Dark round stool or keg', facing(922, 336, 939, 352, 'W'), .7, 'traced', { variant: 1 }),
  item('west-cabinet', 'church', 'cabinet', 'Narrow dark stand on the west side', facing(800.5, 352, 808, 378, 'W'), .9, 'inferred'),
  item('door-cabinet', 'church', 'cabinet', 'Black cabinet against the supply wall', facing(826, 381, 836, 408, 'E'), 1.5, 'traced'),
  item('south-sofa', 'church', 'sofa', 'Long leather bench on the south wall', facing(842, 462, 905, 475, 'N'), .85, 'inferred', { variant: 1 }),
  item('corner-table', 'church', 'nightstand', 'Small table with a lamp', facing(919, 458, 937, 473, 'N'), .62, 'inferred'),
  item('corner-lamp', 'church', 'tableLamp', 'Lamp on the corner table', facing(922, 461, 932, 470, 'N'), 1.1, 'inferred', onWall),
  item('table-lamp', 'church', 'ceilingLamp', 'Low warm lamp over the table', facing(866, 368, 882, 384, 'S'), 2.7, 'inferred', onCeiling),
  item('church-lamp-w', 'church', 'wallLamp', 'Wall lamp', facing(776, 318, 780, 326, 'E'), 1.9, 'low', onWall),

  // Supply corridor
  item('hall-shelf', 'hall', 'clutterShelf', 'Narrow shelf of boxes and tins on the church wall', facing(778, 274.5, 884, 283, 'N'), 1.2, 'traced'),
  item('hall-pipes', 'hall', 'pipeRun', 'Pipes on the west wall', facing(722.5, 300, 725.5, 376, 'E'), 2.3, 'inferred', onWall),
  item('hall-lamp', 'hall', 'wallLamp', 'Wall lamp by the stair door', facing(719, 241.5, 725, 246.5, 'S'), 1.9, 'low', onWall),

  // South-west supply room
  item('supply-crate', 'supply', 'crate', 'Crate in the north-east corner', facing(792, 388, 809, 401, 'S'), .65, 'inferred'),
  // The room is published as "Bike"; this dark shape by the south wall is motorcycle sized.
  item('supply-bike', 'supply', 'motorcycle', 'Motorcycle by the south wall', facing(736, 453, 766, 468, 'E'), 1.1, 'low', { variant: 1 }),
  item('supply-shelf-w', 'supply', 'openShelving', 'Dark shelving on the south wall', facing(708, 466, 734, 475, 'N'), 1.4, 'low'),
  item('supply-shelf-e', 'supply', 'openShelving', 'Shelving on the south wall', facing(792, 466, 816, 475, 'N'), 1.4, 'low'),
  item('supply-barrel', 'supply', 'barrel', 'Rusty drum on the west wall', facing(685, 450, 696, 463, 'E'), .9, 'inferred', { variant: 3 }),
  item('supply-lamp-sw', 'supply', 'wallLamp', 'Lit strip on the south wall', facing(688, 470, 706, 476, 'N'), 1.8, 'traced', onWall),
  item('supply-lamp-se', 'supply', 'wallLamp', 'Lit strip on the south wall', facing(769, 470, 789, 476, 'N'), 1.8, 'traced', onWall),
  item('supply-lamp-ne', 'supply', 'wallLamp', 'Lit strip on the east wall', facing(814, 394, 820, 410, 'W'), 1.8, 'traced', onWall),
  item('supply-lamp-e', 'supply', 'wallLamp', 'Lit strip on the east wall', facing(814, 446, 820, 462, 'W'), 1.8, 'traced', onWall),

  // Blue room, tunnel and bunker
  item('sheet-table', 'blue', 'sheetedTable', 'Pale sheeted table with blue tools', facing(980, 374, 1003, 418, 'S'), .85, 'traced'),
  item('white-unit', 'blue', 'appliance', 'White unit on the south wall', facing(957, 459, 987, 475, 'N'), .9, 'traced'),
  item('boiler-shelf', 'blue', 'boilerShelf', 'Cabinet and tins lit orange on the east wall', facing(1054, 348, 1066, 379, 'W'), 1.3, 'inferred'),
  item('blue-lamp', 'blue', 'ceilingLamp', 'Blue light over the room', facing(990, 395, 1000, 405, 'S'), 3.0, 'low', onCeiling),
  item('tunnel-pipe-a', 'tunnel', 'pipeRun', 'Conduit along the tunnel wall', facing(1063, 480, 1066.5, 608, 'W'), 1.6, 'traced', onWall),
  item('tunnel-pipe-b', 'tunnel', 'pipeRun', 'Low conduit along the tunnel wall', facing(1063, 482, 1066.5, 556, 'W'), .7, 'inferred', onWall),
  item('tunnel-lamp', 'tunnel', 'wallLamp', 'Warm lamp on the tunnel wall', facing(1062, 588, 1067, 598, 'W'), 1.9, 'traced', onWall),
  item('bunker-pipe', 'bunker', 'pipeRun', 'Pipe along the north wall', facing(974, 624, 1020, 627, 'S'), 2.2, 'low', onWall),
  item('bunker-lamp-w', 'bunker', 'wallLamp', 'Lamp at the west slope', facing(984, 666, 989, 674, 'E'), 1.9, 'inferred', onWall),
  item('bunker-crate', 'bunker', 'crate', 'Crate in the south-west corner', facing(974, 700, 992, 716, 'N'), .6, 'low'),
];

const CHURCH_RUG = rect(840, 325, 899, 430);

export const floorB: FloorPack = {
  source: {
    floor: 'B', sheet: 1, image: '/blueprints/clubhouse-1.jpg', size: [1600, 900],
    sha256: '8650e51644b081ce26fadd69fb1a71c3323dc1bf4b3de2c97bcf9dee33111485',
  },
  rooms,
  floorScale: 1.01,
  regions: [
    { room: 'stair', finish: 'wood', grime: .36, polygon: rect(675, 121, 760, 300), tint: '#7a5a3a' },
    { room: 'hall', finish: 'checker', grime: .33, polygon: [[719, 240], [952, 240], [952, 286], [772, 286], [772, 383], [719, 383]], tint: '#8f8566' },
    { room: 'church', finish: 'checker', grime: .2, polygon: [[774, 286], [952, 286], [952, 479], [823, 479], [823, 383], [774, 383]], tint: '#8d5b3b' },
    { room: 'supply', finish: 'concrete', grime: .49, polygon: rect(675, 383, 823, 479), tint: '#7d6650' },
    { room: 'arsenal', finish: 'tile', grime: .36, polygon: [[760, 121], [838, 121], [838, 103], [933, 103], [933, 138], [988, 138],
      [1020, 146], [1092, 146], [1092, 339], [952, 339], [952, 240], [760, 240]], tint: '#8f928c' },
    { room: 'blue', finish: 'concrete', grime: .33, polygon: rect(952, 339, 1070, 479), tint: '#76848f' },
    { room: 'eaststair', finish: 'concrete', grime: .33, polygon: [[1067, 382], [1225, 382], [1225, 464], [1177, 464], [1177, 422], [1067, 422]], tint: '#8a8d90' },
    { room: 'tunnel', finish: 'concrete', grime: .42, polygon: rect(1028, 479, 1070, 620), tint: '#6e6a62' },
    { room: 'bunker', finish: 'concrete', grime: .45, polygon: rect(969, 620, 1097, 721), tint: '#5c5a55' },
    { room: 'bunker', finish: 'concrete', grime: .26, polygon: [[986, 652], [1012, 664], [1012, 680], [986, 690]], tint: '#a89a88' },
    { room: 'bunker', finish: 'concrete', grime: .26, polygon: [[1044, 664], [1082, 652], [1082, 690], [1044, 680]], tint: '#a89a88' },
  ],
  walls: [
    { room: 'arsenal', finish: 'block', tint: '#7d8567' },
    { room: 'church', finish: 'panel', tint: '#5d3a2a' },
    { room: 'hall', finish: 'brick', tint: '#8c7a68' },
    { room: 'stair', finish: 'plank', tint: '#6f5238' },
    { room: 'supply', finish: 'brick', tint: '#7a5844' },
    { room: 'blue', finish: 'block', tint: '#8fa0b0' },
    { room: 'eaststair', finish: 'block', tint: '#9aa8b4' },
    { room: 'tunnel', finish: 'block', tint: '#6f747a' },
    { room: 'bunker', finish: 'metal', tint: '#565b60' },
  ],
  stains: [
    { at: [1000, 165], radius: [42, 22], strength: .4 }, // soot and rubble inside the outside door
    { at: [960, 300], radius: [20, 26], strength: .23 },
    { at: [745, 320], radius: [16, 40], strength: .2 },
    { at: [1040, 470], radius: [16, 30], strength: .23 },
  ],
  props: PROPS,
  textiles: [
    textile('church-rug', 'church', 'persian', 'Cream and gold patterned rug under the meeting table', CHURCH_RUG, 'traced', { color: '#b8965c' }),
    textile('supply-tarp', 'supply', 'cardboard', 'Flattened card on the floor', [[742, 405], [772, 402], [775, 425], [745, 428]], 'low'),
    textile('arsenal-card', 'arsenal', 'cardboard', 'Flattened card by the blue box', [[1000, 171], [1020, 168], [1024, 184], [1004, 187]], 'low'),
  ],
  lights: [
    { at: [832, 180], color: '#eef4ff', intensity: 1.7, radius: 5.5 },
    { at: [990, 262], color: '#eef2ff', intensity: 1.5, radius: 5.5 },
    { at: [1040, 170], color: '#ffc68a', intensity: .9, radius: 4 },
    { at: [1072, 232], color: '#ffa85a', intensity: 1.0, radius: 2.8 },
    { at: [874, 372], color: '#ffc27a', intensity: 1.8, radius: 5.2 },
    { at: [800, 320], color: '#ffd0a0', intensity: .7, radius: 4 },
    { at: [935, 460], color: '#8fd0c8', intensity: .9, radius: 3.2 },
    { at: [830, 262], color: '#d8d4b8', intensity: .6, radius: 4.5 },
    { at: [745, 340], color: '#c9d2c0', intensity: .55, radius: 4 },
    { at: [706, 462], color: '#ffa560', intensity: 1.0, radius: 3 },
    { at: [780, 462], color: '#ffb470', intensity: 1.1, radius: 3.2 },
    { at: [806, 405], color: '#ffa560', intensity: .9, radius: 2.8 },
    { at: [995, 392], color: '#7fa8e8', intensity: 1.3, radius: 5 },
    { at: [1140, 402], color: '#a8c4ee', intensity: .8, radius: 4 },
    { at: [1052, 362], color: '#ff9a48', intensity: 1.0, radius: 2.4 },
    { at: [1058, 592], color: '#ffb060', intensity: 1.6, radius: 3.6 },
    { at: [1042, 510], color: '#8c9ab8', intensity: .6, radius: 3 },
    { at: [1034, 672], color: '#ffc890', intensity: .7, radius: 4 },
    { at: [705, 200], color: '#ffc080', intensity: .8, radius: 3.4 },
  ],
  // World metres on the mined cell edges (research/map3d/stairs/clubhouse.json: F2, F14).
  // The sheet also draws a few steps in the tunnel, where mined movement rises 1 m (F9). That
  // is under the share of a storey the app draws a flight for, so none is authored there.
  stairwells: [
    { id: 'north-west', look: 'wood', runs: [
      { box: [-80.875, 99.625, -78.375, 101.875], climb: 'N', heights: [.3, .4, .5, .6, .8, .9, 1.1, 1.3, 1.5] },
      { box: [-80.625, 101.875, -78.375, 102.125], climb: null, heights: [1.7] },
      { box: [-80.625, 102.125, -78.125, 104.125], climb: null, heights: [1.8] },
      { box: [-78.125, 102.625, -75.875, 104.375], climb: null, heights: [1.8] },
      { box: [-78.125, 99.375, -75.625, 102.625], climb: 'S', heights: [2.2, 2.2, 2.2, 2.4, 2.7, 2.9, 3, 3.2, 3.3, 3.5, 3.7, 3.8, 4] },
      { box: [-81.125, 97.375, -75.625, 99.375], climb: null, heights: [4] },
      { box: [-81.125, 99.375, -78.375, 99.625], climb: null, heights: [4.2] },
    ] },
    { id: 'east', look: 'wood', runs: [
      { box: [-50.625, 86.125, -47.875, 88.125], climb: 'E', heights: [.1, .2, .3, .4, .6, .8, .9, 1.1, 1.3, 1.5, 1.6] },
      { box: [-47.875, 86.125, -45.125, 88.125], climb: null, heights: [1.8] },
      { box: [-47.875, 82.375, -45.125, 86.125], climb: 'S',
        heights: [1.8, 1.8, 1.9, 2.1, 2.3, 2.5, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 3.9, 4] },
      { box: [-47.875, 81.125, -44.875, 82.375], climb: null, heights: [4] },
      { box: [-51.125, 83.875, -48.125, 86.625], climb: 'N', heights: [4, 4, 4, 4, 4, 4.1, 4.2, 4.4, 4.5, 4.6, 4.8] },
    ] },
  ],
  phantomWalls: [
    { prop: 'gun-bench', a: [829, 189], b: [851, 189] },
    { prop: 'gun-bench', a: [830, 181], b: [859, 181] },
    { prop: 'gun-bench', a: [843, 174], b: [843, 178] },
    { prop: 'gun-bench', a: [845, 178], b: [845, 191] },
    { prop: 'club-table', a: [864, 363], b: [864, 379] },
  ],
};
