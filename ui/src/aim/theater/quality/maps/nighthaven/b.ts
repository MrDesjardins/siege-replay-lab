/**
 * Nighthaven basement, traced on nighthaven-1.jpg. Both site diamonds (Tank and
 * Assembly) cover floor; nothing under them is read off the sheet beyond the outline
 * that shows around them. Things players walk under are mounted overhead.
 */
import type { FloorPack } from '../../pack.ts';
import { PHANTOM_STAIRS_B, STAIRS_B } from './stairs.ts';
import { ceiling, item, rect, region, source, textile, wall, walls } from './shared.ts';

const ROOMS: FloorPack['rooms'] = {
  cargoStairs: rect(806, 397, 858, 416),
  cargo: [[806, 418], [857, 418], [857, 398], [886, 398], [886, 450], [866, 461], [806, 461]],
  nanoHall: rect(886, 423, 943.5, 450),
  nanoTech: [[868, 462], [883, 451], [951, 451], [951, 521], [868, 521]],
  tank: [[810, 462], [867, 462], [867, 546], [788, 546], [788, 484], [810, 484]],
  animus: [[810, 547], [848, 547], [848, 561], [867, 561], [867, 602.5], [810, 602.5]],
  alcove: rect(894.5, 521, 925.5, 537),
  assembly: [[869, 522], [894, 522], [894, 538], [926, 538], [926, 522], [952, 522], [952, 602.5], [869, 602.5]],
  exosuit: [[944, 423], [1002, 423], [1002, 546], [953, 546], [953, 450], [944, 450]],
  vendingStairs: [[1002, 445], [1011, 445], [1011, 420], [1045, 420], [1045, 531], [1013, 531], [1013, 473], [1002, 473]],
};

const REGIONS: FloorPack['regions'] = [
  region('cargoStairs', rect(805, 396, 860, 418), 'metal', .4, '#3d4644'),
  region('cargo', [[805, 418], [857, 418], [857, 396], [887, 396], [887, 450], [867, 461.5], [805, 461.5]], 'concrete', .4, '#a48c62'),
  region('nanoHall', rect(886, 422, 944, 450.5), 'metal', .25, '#8d7650'),
  region('nanoTech', [[867.5, 461], [883, 450], [952, 450], [952, 521.5], [867.5, 521.5]], 'tile', .35, '#6b6a55'),
  region('tank', [[810, 461.5], [867.5, 461.5], [867.5, 546], [788, 546], [788, 484], [810, 484]], 'metal', .3, '#45585c'),
  region('animus', [[809, 546.5], [848, 546.5], [848, 561], [867.5, 561], [867.5, 604], [809, 604]], 'tile', .25, '#8b918e'),
  region('alcove', rect(894, 521, 926, 538), 'metal', .35, '#3d5c62'),
  region('assembly', [[868, 521.5], [894, 521.5], [894, 538], [926, 538], [926, 521.5], [952.5, 521.5], [952.5, 604], [868, 604]], 'tile', .3, '#9a9872'),
  region('exosuit', [[943.5, 422], [1002.5, 422], [1002.5, 547], [952, 547], [952, 450], [943.5, 450]], 'concrete', .35, '#33545b'),
  region('vendingStairs', [[1002, 444], [1010.5, 444], [1010.5, 419], [1046, 419], [1046, 532], [1012, 532], [1012, 473], [1002, 473]], 'tile', .3, '#5c7272'),
  region('vendingStairs', rect(1012, 480, 1046, 532), 'tile', .3, '#3c7078'),
];

const WALLS: FloorPack['walls'] = [
  ...walls('plaster', '#aaa998', 'cargo', 'assembly', 'alcove'),
  ...walls('tile', '#aab6b8', 'cargoStairs'),
  ...walls('plaster', '#c9c1ad', 'nanoHall'),
  ...walls('plaster', '#a2b6bb', 'nanoTech', 'tank', 'exosuit'),
  ...walls('tile', '#c3cac7', 'animus'),
  ...walls('plaster', '#aebbb8', 'vendingStairs'),
];

const PROPS: FloorPack['props'] = [
  // Cargo: the floor is open. Only wall fittings and the overhead arm the sheet shows.
  item('cargo-screen', 'cargo', 'tv', 'Wall panel with a cyan glow', [809.8, 423, 812.3, 434], 'E', 1.35, 'inferred', { ...wall, variant: 1 }),
  item('cargo-pipes', 'cargo', 'pipeRun', 'Pipes along the stair wall', [813, 418.8, 838, 421.4], 'S', 1.25, 'inferred', wall),
  item('cargo-arm', 'cargo', 'pipeRun', 'Dark overhead arm with a lit end', [810, 432.5, 831, 435.3], 'S', 2.4, 'low', ceiling),
  item('cargo-lamp-w', 'cargo', 'wallLamp', 'Lamp beside the lower door', [809.8, 449, 811.8, 451.5], 'E', 1.9, 'inferred', { ...wall, variant: 1 }),
  item('cargo-lamp-ne', 'cargo', 'wallLamp', 'Cyan lamp in the north-east corner', [883.5, 401, 885.5, 404], 'W', 2, 'inferred', { ...wall, variant: 2 }),
  item('stair-lamp', 'cargoStairs', 'wallLamp', 'Stair lamp', [832, 400.8, 835, 402.8], 'S', 2, 'inferred', { ...wall, variant: 1 }),

  item('hall-rail-n', 'nanoHall', 'labRail', 'Lit equipment rail, north wall', [889.5, 423.5, 941, 428.5], 'S', 1.2, 'traced', wall),
  item('hall-rail-s', 'nanoHall', 'labRail', 'Lit equipment rail, south wall', [906, 443.5, 942, 448.3], 'N', 1.2, 'traced', wall),

  item('nano-bench-n', 'nanoTech', 'labBench', 'Lit bench with loose tools', [890, 465.5, 921, 477], 'S', .7, 'traced'),
  item('nano-bench-s', 'nanoTech', 'labBench', 'Lit bench with a red console', [890, 487.5, 921, 498.5], 'S', .7, 'traced', { variant: 1 }),
  item('nano-capsule', 'nanoTech', 'cryoUnit', 'Glowing capsule on the east wall', [938, 475.5, 949.5, 502], 'W', 1.4, 'traced', { replaces: ['lit-base'] }),
  item('nano-lamp', 'nanoTech', 'wallLamp', 'Lamp by the north door', [906, 451.8, 909, 453.8], 'S', 2, 'inferred', { ...wall, variant: 3 }),

  item('water-tank', 'tank', 'testTank', 'Lit test tank', [789.5, 486, 837.5, 540], 'E', .9, 'traced'),
  item('tank-rail-n', 'tank', 'railing', 'Rail beside the tank, north', [842, 487, 843.4, 512], 'E', 1.05, 'traced', { variant: 1 }),
  item('tank-rail-s', 'tank', 'railing', 'Rail beside the tank, south', [842, 513, 843.4, 539], 'E', 1.05, 'traced', { variant: 1 }),
  item('tank-box', 'tank', 'crate', 'Grey case on the east wall', [858, 509.5, 866, 517.5], 'W', .7, 'traced', { variant: 2 }),
  item('tank-pipes', 'tank', 'pipeRun', 'Pipes on the west wall', [789.8, 489, 792, 520], 'E', 2.3, 'inferred', wall),
  item('tank-lamp', 'tank', 'wallLamp', 'Lamp over the east walkway', [864, 540, 866.5, 543], 'W', 2, 'inferred', { ...wall, variant: 2 }),

  item('animus', 'animus', 'animusBed', 'Animus couch', [825, 571.5, 842.5, 584], 'E', 1.15, 'traced'),
  item('animus-desk', 'animus', 'desk', 'Desk with papers', [851, 591, 866, 598.5], 'N', 1.2, 'traced'),
  item('animus-case', 'animus', 'crate', 'Dark case', [812.5, 591, 821, 598], 'N', .55, 'low', { variant: 2 }),
  item('animus-frame', 'animus', 'pipeRun', 'Metal frame on the north wall', [828.5, 548.7, 843, 551.3], 'S', 1.9, 'inferred', wall),

  item('asm-bench', 'assembly', 'labBench', 'Parts table', [870, 556.5, 886.5, 569], 'E', .7, 'traced', { variant: 2, heightFrom: 'tracks' }),
  item('asm-chest', 'assembly', 'toolChest', 'Dark tool cabinet', [869.8, 570, 884, 578], 'S', .85, 'inferred', { variant: 1 }),
  item('asm-generator', 'assembly', 'generator', 'Dark machine in the corner', [869.8, 584.5, 883, 599], 'E', 1, 'low', { variant: 1 }),
  item('asm-crate', 'assembly', 'whiteCase', 'Low white case in the middle', [896, 573.5, 915, 581.5], 'S', .7, 'traced', { heightFrom: 'tracks' }),
  item('asm-light', 'assembly', 'ceilingLamp', 'Strip light over the alcove', [896, 541, 920, 544], 'S', 2.6, 'low', { ...ceiling, variant: 1 }),
  item('asm-screen', 'assembly', 'tv', 'Wall screen, east', [948.6, 552, 951.2, 566], 'W', 1.45, 'inferred', { ...wall, variant: 1 }),
  item('asm-pipes-e', 'assembly', 'pipeRun', 'Green-lit strip on the east wall', [948.6, 568, 951.2, 598], 'W', 2.3, 'inferred', wall),
  item('asm-pipes-w', 'assembly', 'pipeRun', 'Pipes on the west wall', [869.3, 542.5, 871.8, 562], 'E', 2.3, 'inferred', wall),
  item('asm-locker', 'assembly', 'locker', 'Tall grey cabinet in the north-east nook', [929, 523, 940, 531], 'S', 1.9, 'inferred', { variant: 1 }),

  item('exo-pod-n', 'exosuit', 'exoPod', 'Suspended exosuit pod, north', [955.5, 472.5, 983, 495], 'E', 3.3, 'low', { ...ceiling, replaces: ['north-pod'] }),
  item('exo-pod-s', 'exosuit', 'exoPod', 'Suspended exosuit pod, south', [955.5, 501.5, 983, 525], 'E', 3.3, 'low', { ...ceiling, replaces: ['south-pod'] }),
  item('exo-console-n', 'exosuit', 'blueConsole', 'Pod console, north', [984, 476.5, 999.8, 490], 'W', 1.2, 'traced'),
  item('exo-console-s', 'exosuit', 'blueConsole', 'Pod console, south', [984, 507, 999.8, 521], 'W', 1.2, 'traced'),
  item('exo-server', 'exosuit', 'serverRack', 'Green-lit cabinet between the consoles', [991, 492, 999.8, 505], 'W', 1.6, 'inferred', { variant: 2 }),
  item('exo-racks', 'exosuit', 'serverRack', 'Rack stack in the south-east corner', [989, 524, 999.8, 544], 'W', 1.9, 'traced', { variant: 1 }),
  item('exo-cabinet', 'exosuit', 'serverRack', 'Tall cabinet with a green strip', [988.5, 424, 999.8, 442], 'W', 2.1, 'traced'),
  item('exo-pillar', 'exosuit', 'pillarBox', 'White shaft', [971.5, 451.5, 983.5, 465], 'S', 2.6, 'traced'),

  item('vend-machine', 'vendingStairs', 'blueMachine', 'Machine by the north wall', [1033, 424, 1044.5, 443], 'W', 1.2, 'low'),
  item('vend-pipes', 'vendingStairs', 'pipeRun', 'Pipes on the east wall', [1041.5, 447, 1044.2, 481], 'W', 2.3, 'traced', wall),
  item('vend-lamp', 'vendingStairs', 'wallLamp', 'Cyan lamp', [1041.5, 483, 1044.2, 486], 'W', 1.8, 'traced', { ...wall, variant: 2 }),
];

const TEXTILES: FloorPack['textiles'] = [
  textile('nano-inset', 'nanoTech', 'plain', 'Teal inset under the benches', [[880, 461], [886, 456], [933, 456], [933, 509], [880, 509]], 'traced', '#365d60'),
  textile('exo-band', 'exosuit', 'plain', 'Tan band across the north end', rect(953, 445, 1002, 471), 'traced', '#7d735c'),
  textile('cargo-lane-n', 'cargo', 'plain', 'Raised lane edge', [[812, 439], [856, 439], [862, 434], [862, 420], [863.6, 420], [863.6, 435], [857, 440.8], [812, 440.8]], 'traced', '#c9ae79'),
  textile('cargo-lane-s', 'cargo', 'plain', 'Raised lane edge', [[821, 449], [857, 449], [869, 439], [869, 420], [870.6, 420], [870.6, 440], [858, 450.8], [821, 450.8]], 'traced', '#c9ae79'),
  textile('cargo-vent', 'cargo', 'rubber', 'Dark vent', rect(842, 420.5, 854, 427.5), 'traced', '#20272b'),
  textile('nano-step', 'nanoTech', 'plain', 'Step plate', rect(896.5, 508.5, 913, 516), 'traced', '#5b5a45'),
  textile('tank-grate', 'tank', 'rubber', 'Floor grating north of the tank', rect(813, 464, 847, 481), 'traced', '#56747b'),
  textile('tank-walk', 'tank', 'rubber', 'East walkway grating', rect(850, 484, 861, 532), 'traced', '#4a5c5f'),
  textile('animus-runner', 'animus', 'plain', 'Dark floor band', rect(811, 566, 866.5, 583), 'traced', '#5d6462'),
  textile('animus-papers', 'animus', 'cardboard', 'Loose sheets', rect(851, 585, 860, 589), 'low', '#e4e0cf', 1),
  textile('alcove-vent', 'alcove', 'rubber', 'Cyan floor vent', rect(897, 523, 923, 536), 'traced', '#3aa9bd'),
  textile('asm-logo', 'assembly', 'plain', 'Painted company mark', [[907.5, 563.5], [911.5, 569], [903.5, 569]], 'traced', '#e9e7da'),
  textile('asm-rail-w', 'assembly', 'plain', 'Floor rail', rect(881, 576, 895, 578.5), 'traced', '#8f9191'),
  textile('asm-rail-e', 'assembly', 'plain', 'Cyan floor rail', rect(917, 575, 943, 578), 'traced', '#2f9cb4'),
  textile('asm-grate', 'assembly', 'rubber', 'Floor grate', rect(925, 580.5, 941.5, 592), 'traced', '#565d4c'),
  textile('exo-walkway', 'exosuit', 'rubber', 'Lit walkway', rect(984, 451.5, 1001, 463.5), 'traced', '#35818f'),
  textile('exo-plate', 'exosuit', 'plain', 'Tan floor plate', rect(963, 452, 970.5, 464.5), 'traced', '#a89068'),
  textile('exo-grate', 'exosuit', 'rubber', 'Grey floor rails', rect(955, 529, 984, 542), 'traced', '#3f545a'),
  textile('vend-mark', 'vendingStairs', 'rubber', 'Landing grating', rect(1014, 478, 1036, 490), 'low', '#2f7f8a'),
];

const STAINS: FloorPack['stains'] = [
  { at: [830, 440], radius: [16, 16], strength: .25 },
  { at: [912, 505], radius: [14, 14], strength: .3 },
  { at: [905, 585], radius: [18, 18], strength: .2 },
  { at: [975, 535], radius: [14, 14], strength: .35 },
  { at: [856, 530], radius: [12, 12], strength: .3 },
];

const LIGHTS: FloorPack['lights'] = [
  { at: [813, 512], color: '#4fe0f2', intensity: 1.2, radius: 5 },
  { at: [840, 474], color: '#4fd4e6', intensity: .6, radius: 3 },
  { at: [856, 530], color: '#7fdde8', intensity: .4, radius: 2.5 },
  { at: [906, 472], color: '#4fdcec', intensity: .9, radius: 3 },
  { at: [906, 493], color: '#4fdcec', intensity: .9, radius: 3 },
  { at: [942, 488], color: '#7aeaf6', intensity: .8, radius: 3 },
  { at: [968, 484], color: '#46cfe4', intensity: .8, radius: 3.5 },
  { at: [968, 513], color: '#46cfe4', intensity: .8, radius: 3.5 },
  { at: [994, 500], color: '#6fe39a', intensity: .35, radius: 1.8 },
  { at: [978, 432], color: '#54b9c9', intensity: .5, radius: 3 },
  { at: [915, 436], color: '#f0d9a4', intensity: .7, radius: 4 },
  { at: [838, 438], color: '#eed6a0', intensity: .8, radius: 4.5 },
  { at: [876, 408], color: '#55d0d8', intensity: .6, radius: 3 },
  { at: [910, 560], color: '#f2e6b4', intensity: .9, radius: 5 },
  { at: [942, 570], color: '#62dcec', intensity: .5, radius: 2.5 },
  { at: [838, 576], color: '#eef4f2', intensity: .7, radius: 3 },
  { at: [1033, 484], color: '#66e4f0', intensity: .6, radius: 3 },
  { at: [1028, 450], color: '#cfe0da', intensity: .4, radius: 3.5 },
];

export const BASEMENT: FloorPack = {
  source: source('B', 1, 'b0a3a387f6dc68ce273ff71010163d992af539cfd8887e1ef7645f61a2e8280a'),
  rooms: ROOMS,
  regions: REGIONS,
  walls: WALLS,
  stains: STAINS,
  props: PROPS,
  textiles: TEXTILES,
  lights: LIGHTS,
  stairwells: STAIRS_B,
  floorScale: 1.025,
  phantomStairs: PHANTOM_STAIRS_B,
  phantomWalls: [
    // Object edges the plan tracer read as walls: the Animus couch and the white shaft.
    { prop: 'animus', a: [826, 578], b: [841, 578] },
    { prop: 'exo-pillar', a: [972.9, 462.8], b: [980.7, 451.9] },
  ],
};
