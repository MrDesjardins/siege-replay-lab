/**
 * Consulate B, traced on the 1600x900 sheet 1. Room names follow the repo's room labels
 * (RainbowReplays, see src/lib/roomLabelData.ts). The garage floor is about 0.9 m below the
 * rest of B in saved tracks; packs cannot express floor height, so it is drawn at B level.
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, pool, textile, turned } from './shared.ts';
import { STAIRS_B } from './stairs.ts';

const rooms: FloorPack['rooms'] = {
  curve: [[928, 464], [928, 458], [934, 446], [942, 438], [951, 434], [960, 433], [970, 435], [980, 440], [987, 447], [992, 456], [993, 475],
    [975, 475], [975, 462], [973, 457], [968, 452], [960, 450], [953, 452], [948, 457], [945, 464]],
  neck: box(970, 474, 998, 506),
  yellowStairs: [[816, 461], [872, 461], [872, 506], [840, 506], [840, 532], [847, 532], [847, 549], [816, 549]],
  garageNorth: [[840, 506], [902, 506], [902, 549], [847, 549], [847, 532], [840, 532]],
  garage: [[832, 549], [902, 549], [902, 634], [874, 634], [874, 618], [868, 618], [868, 634], [832, 634]],
  garageWest: box(778, 549, 832, 622),
  lockers: [[902, 506], [1033, 506], [1033, 530], [924, 530], [924, 569], [902, 569]],
  cctv: box(924, 530, 991, 568),
  cafeteria: box(904, 569, 964, 634),
  coffee: box(991, 530, 1032, 555),
  storage: box(991, 555, 1032, 598),
  construction: [[964, 568], [991, 568], [991, 598], [1004, 598], [1004, 616], [1052, 616], [1052, 634], [964, 634]],
  serverStairs: box(1004, 598, 1050, 616),
  servers: [[1032, 522], [1044, 522], [1044, 508], [1078, 508], [1078, 522], [1090, 522], [1090, 508], [1118, 508], [1118, 568],
    [1124, 568], [1124, 598], [1097, 598], [1097, 590], [1052, 590], [1052, 598], [1032, 598]],
  serverNook: box(1052, 590, 1096, 611),
  serverHall: [[1052, 611], [1096, 611], [1096, 598], [1120, 598], [1120, 636], [1052, 636]],
  electrical: [[1087, 464], [1145, 464], [1145, 568], [1118, 568], [1118, 508], [1096, 508], [1096, 480], [1087, 480]],
};

export const basement: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/consulate-1.jpg', size: [1600, 900],
    sha256: 'eabbe7e402a03a8dbf58d7bcaa71b65c2e32c53d29d1df02214dcff7a2b40e86' },
  floorScale: 1.015,
  rooms,
  regions: [
    { room: 'curve', finish: 'stone', grime: .45, tint: '#9c978c', polygon: rooms.curve },
    { room: 'neck', finish: 'parquet', grime: .3, tint: '#a5743f', polygon: rooms.neck },
    { room: 'yellowStairs', finish: 'concrete', grime: .5, tint: '#8d8b86', polygon: rooms.yellowStairs },
    { room: 'garageNorth', finish: 'concrete', grime: .65, tint: '#7a746b', polygon: rooms.garageNorth },
    { room: 'garage', finish: 'concrete', grime: .6, tint: '#8a857d', polygon: rooms.garage },
    { room: 'garageWest', finish: 'concrete', grime: .6, tint: '#8f8b84', polygon: rooms.garageWest },
    { room: 'lockers', finish: 'stone', grime: .35, tint: '#a3a19b', polygon: rooms.lockers },
    { room: 'cctv', finish: 'tile', grime: .35, tint: '#c7bca6', polygon: rooms.cctv },
    { room: 'cafeteria', finish: 'tile', grime: .3, tint: '#b79565', polygon: rooms.cafeteria },
    { room: 'coffee', finish: 'parquet', grime: .25, tint: '#a98663', polygon: rooms.coffee },
    { room: 'storage', finish: 'wood', grime: .35, tint: '#b0712f', polygon: rooms.storage },
    { room: 'construction', finish: 'concrete', grime: .55, tint: '#98928a', polygon: rooms.construction },
    { room: 'serverStairs', finish: 'concrete', grime: .4, tint: '#6f6258', polygon: rooms.serverStairs },
    { room: 'servers', finish: 'stone', grime: .3, tint: '#8f7966', polygon: rooms.servers },
    { room: 'serverNook', finish: 'wood', grime: .35, tint: '#9a5f30', polygon: rooms.serverNook },
    { room: 'serverHall', finish: 'wood', grime: .4, tint: '#8c6a43', polygon: rooms.serverHall },
    { room: 'electrical', finish: 'concrete', grime: .45, tint: '#9a9c9d', polygon: rooms.electrical },
  ],
  walls: [
    { room: 'curve', finish: 'block', tint: '#a8a398' },
    { room: 'neck', finish: 'plaster', tint: '#c59a62' },
    { room: 'yellowStairs', finish: 'block', tint: '#a9a59a' },
    { room: 'garageNorth', finish: 'block', tint: '#97928a' },
    { room: 'garage', finish: 'block', tint: '#9d988f' },
    { room: 'garageWest', finish: 'block', tint: '#a4a097' },
    { room: 'lockers', finish: 'plaster', tint: '#c3c4bf' },
    { room: 'cctv', finish: 'plaster', tint: '#cfc7b4' },
    { room: 'cafeteria', finish: 'plaster', tint: '#d3b98e' },
    { room: 'coffee', finish: 'plaster', tint: '#c9ab8c' },
    { room: 'storage', finish: 'plaster', tint: '#c48a4c' },
    { room: 'construction', finish: 'block', tint: '#a49f95' },
    { room: 'serverStairs', finish: 'block', tint: '#8b8177' },
    { room: 'servers', finish: 'plaster', tint: '#b59f88' },
    { room: 'serverNook', finish: 'panel', tint: '#6f4528' },
    { room: 'serverHall', finish: 'panel', tint: '#7c5a38' },
    { room: 'electrical', finish: 'metal', tint: '#8e969b' },
  ],
  stains: [
    { at: [849, 519], radius: [9, 10], strength: .2 },
    { at: [884, 540], radius: [9, 6], strength: .25 },
    { at: [803, 580], radius: [15, 18], strength: .2 },
    { at: [846, 600], radius: [14, 9], strength: .25 },
    { at: [852, 566], radius: [10, 8], strength: .2 },
    { at: [975, 612], radius: [10, 12], strength: .2 },
    { at: [1001, 570], radius: [9, 9], strength: .2 },
  ],
  props: [
    // Mined world geometry, not a traced floor object: mounted 'ceiling' so floor scaling leaves it.
    item('spiral-lower', 'curve', 'curvedStair', 'Curved stair up to 1F', facing(932.9, 437.57, 989.45, 494.11, 'E'), 3.4, 'traced', { mount: 'ceiling', variant: 0 }),
    // Curved passage: the three bright spots on the sheet.
    item('curve-lamp-west', 'curve', 'wallLamp', 'Wall light in the curved passage', { from: [938.6, 442], to: [940.2, 443.6], width: 2.6 }, 1.9, 'inferred', onWall),
    item('curve-lamp-north', 'curve', 'wallLamp', 'Wall light in the curved passage', facing(961.6, 434, 964.4, 436, 'S'), 1.9, 'inferred', onWall),
    item('curve-lamp-east', 'curve', 'wallLamp', 'Wall light in the curved passage', { from: [983.3, 443.7], to: [981.7, 445.3], width: 2.6 }, 1.9, 'inferred', onWall),
    item('neck-lamp', 'neck', 'wallLamp', 'Wall light', facing(971, 488, 972.8, 491, 'E'), 1.9, 'low', onWall),

    // Yellow stair room: the flight itself is a stairwell; only wall fittings here.
    item('stair-pipes', 'yellowStairs', 'pipeRun', 'Wall pipes', facing(817, 515, 818.8, 545, 'E'), 2.1, 'low', onWall),
    item('stair-box', 'yellowStairs', 'cabinet', 'Small wall box', facing(817, 478.5, 819.8, 486, 'E'), 1.5, 'inferred', { mount: 'wall', variant: 3 }),

    // North end of the garage.
    item('gar-tank', 'garageNorth', 'generator', 'Dark engine set with an orange stripe', facing(865.5, 517, 873, 531.5, 'N'), 1.15, 'inferred', { variant: 1 }),
    item('gar-pallet', 'garageNorth', 'pallet', 'Grey slatted pallet', facing(876, 524, 885.5, 530, 'W'), .16, 'low'),
    item('gar-crate', 'garageNorth', 'crate', 'Small crate at the ramp', facing(861.5, 542.5, 867, 548.2, 'N'), .55, 'low', { variant: 1 }),
    item('gar-north-lamp', 'garageNorth', 'wallLamp', 'Lamp on the north wall', facing(888.5, 506.3, 891.5, 508.1, 'S'), 2, 'low', onWall),

    // Garage: red car in the sunken bay; the dark box on the orange strip is never walked.
    item('red-car', 'garage', 'car', 'Red car', facing(834, 594.5, 860, 607.5, 'E'), 1.65, 'traced', { variant: 1, replaces: ['red-body'] }),
    item('gar-yellow', 'garage', 'generator', 'Yellow machine in the corner', facing(839.5, 550.8, 845.5, 556.8, 'S'), .85, 'inferred', { variant: 0 }),
    item('gar-boxes', 'garage', 'boxStack', 'Stock against the south wall', facing(836, 624.6, 848, 632, 'N'), 1, 'low'),
    item('gar-sacks', 'garage', 'pallet', 'Sacks on a pallet', facing(851, 624.6, 860.5, 632, 'N'), .7, 'low', { variant: 2 }),
    item('strip-bench', 'garage', 'workbench', 'Dark bench on the raised strip', facing(875, 592.3, 881.2, 608.8, 'W'), 1, 'inferred', { variant: 1, replaces: ['east-shelf'] }),
    item('strip-drum', 'garage', 'barrel', 'Blue drum beside the pillar', facing(877, 572.5, 884, 579.5, 'W'), .9, 'traced', { variant: 0 }),

    // West bay: a white vehicle parked diagonally that nobody walks through.
    item('white-van', 'garageWest', 'van', 'White van parked at an angle', { from: [807.5, 604], to: [796.5, 571], width: 12.5 }, 2.2, 'inferred', { variant: 0 }),
    item('blue-chest', 'garageWest', 'toolChest', 'Blue tool bench', facing(785.5, 590, 795.5, 594.2, 'N'), 1.1, 'low', { variant: 2 }),
    item('red-chest-west', 'garageWest', 'toolChest', 'Red tool chest', facing(809.5, 612, 816.5, 616.4, 'N'), 1.05, 'traced', { variant: 0 }),
    item('red-chest-east', 'garageWest', 'toolChest', 'Red tool chest', facing(817.5, 612, 828, 616.4, 'N'), 1.2, 'traced', { variant: 0 }),
    item('west-shelving', 'garageWest', 'boxStack', 'Dark stock on the east wall', facing(824, 597, 830.3, 610.5, 'W'), 1.2, 'low', { variant: 1 }),
    item('west-tube', 'garageWest', 'wallLamp', 'Red tube light', facing(785, 550.4, 790, 552.2, 'S'), 2, 'low', { mount: 'wall', variant: 2 }),
    item('west-lamp', 'garageWest', 'wallLamp', 'Wall light', facing(818, 551, 821, 552.8, 'S'), 2, 'low', onWall),

    // Lockers corridor: thin dark run along the north wall.
    item('lockers-west', 'lockers', 'locker', 'Lockers', facing(909, 507, 927.5, 510.5, 'S'), 1.9, 'inferred', { variant: 1 }),
    item('lockers-middle', 'lockers', 'locker', 'Lockers', facing(928.2, 507, 946.7, 510.5, 'S'), 1.9, 'inferred', { variant: 0 }),
    item('lockers-east', 'lockers', 'locker', 'Lockers', facing(947.4, 507, 965.9, 510.5, 'S'), 1.9, 'inferred', { variant: 1 }),
    item('lockers-lamp', 'lockers', 'wallLamp', 'Wall light', facing(1002, 506.4, 1005, 508.2, 'S'), 2, 'low', onWall),

    // CCTV: L-shaped desk, a monitor console and dark shelving.
    item('cctv-desk', 'cctv', 'monitorDesk', 'Security desk, long side of the L', facing(944.2, 547.5, 961, 554.5, 'S'), 1.3, 'traced', { variant: 2 }),
    item('cctv-return', 'cctv', 'cabinet', 'Dark return of the L desk', facing(957, 555.2, 961, 566, 'W'), .9, 'traced', { variant: 1 }),
    item('cctv-south', 'cctv', 'cabinet', 'Dark unit on the south wall', facing(945, 562.5, 955.5, 566.5, 'N'), .9, 'inferred', { variant: 1 }),
    item('cctv-console', 'cctv', 'monitorDesk', 'Monitor console on the north wall', facing(968.5, 532, 984, 537.6, 'S'), 1.3, 'inferred', { variant: 2 }),
    item('cctv-shelves', 'cctv', 'openShelving', 'Equipment shelving on the east wall', facing(983, 539, 988.6, 556, 'W'), 1.9, 'inferred', { variant: 2 }),
    item('cctv-speaker', 'cctv', 'cabinet', 'Small dark cabinet', facing(933.2, 532, 937.4, 536.2, 'S'), 1, 'traced', { variant: 1 }),
    item('cctv-chair', 'cctv', 'officeChair', 'Chair at the console', facing(972.5, 540, 976.8, 544.3, 'N'), 1.1, 'low'),

    // Cafeteria: long serving counter, red sideboard, screen and the south appliances.
    item('serving-counter', 'cafeteria', 'servingCounter', 'Long serving counter with two food wells', facing(920, 606.3, 954, 613.7, 'N'), 1.35, 'traced'),
    item('red-sideboard', 'cafeteria', 'cabinet', 'Red-brown sideboard', facing(946.5, 570.4, 961.8, 574.6, 'S'), 1, 'traced', { variant: 0 }),
    item('cafe-screen', 'cafeteria', 'screenPanel', 'Thin standing screen', turned(921.6, 589.6, 3, 15.6, 17), 1.7, 'traced'),
    item('cafe-table', 'cafeteria', 'table', 'Pale table beside the screen', facing(925.6, 582.4, 933.8, 589.6, 'S'), .8, 'inferred', { variant: 1 }),
    item('cafe-fridge', 'cafeteria', 'fridge', 'White appliance on the south wall', facing(916, 626.2, 924.4, 631.4, 'N'), 1.85, 'inferred', { variant: 1 }),
    item('cafe-kitchen', 'cafeteria', 'kitchenCounter', 'Kitchen counter on the south wall', facing(925.5, 626.4, 944, 631.4, 'N'), 1.25, 'inferred', { variant: 0 }),
    item('cafe-return', 'cafeteria', 'counter', 'Pale return of the south counter', facing(946, 619.5, 952.3, 631.4, 'W'), .95, 'traced', { variant: 1 }),

    // Coffee
    item('coffee-station', 'coffee', 'coffeeStation', 'Coffee machine on a cupboard', facing(1012.8, 547.4, 1021, 553.4, 'N'), 1.35, 'inferred'),
    item('coffee-sink', 'coffee', 'kitchenSink', 'White unit on the east wall', facing(1023.5, 537.5, 1028.5, 548, 'W'), 1.15, 'inferred', { variant: 1 }),

    // Storage
    item('store-divider', 'storage', 'openShelving', 'Shelf run from the north wall', facing(1008.6, 558, 1012.6, 569, 'E'), 1.8, 'traced', { variant: 0 }),
    item('store-west', 'storage', 'openShelving', 'Dark shelf on the west wall', facing(992.8, 557.6, 996, 567, 'E'), 1.8, 'inferred', { variant: 2 }),
    item('store-crate', 'storage', 'crate', 'Stock near the south wall', facing(1006.5, 585.5, 1012.5, 592, 'N'), .6, 'inferred'),
    item('store-south', 'storage', 'openShelving', 'Low shelving on the south wall', facing(1000, 589.5, 1022, 593.9, 'N'), 1.3, 'inferred', { variant: 1 }),
    item('store-boxes', 'storage', 'boxStack', 'Boxes in the north-east corner', facing(1018, 557.5, 1029.5, 563.5, 'S'), 1.1, 'low'),

    // Construction: tarp (textile), a loaded pallet and planks.
    item('work-pallet', 'construction', 'pallet', 'Pale loaded pallet with red items', facing(992.8, 601, 1001.6, 613, 'E'), .95, 'traced', { variant: 1 }),
    item('lumber', 'construction', 'lumberStack', 'Stacked planks', { from: [973.6, 631], to: [973.6, 616], width: 5.6 }, .35, 'traced'),

    // Servers: two rack blocks under two column heads, joined by a cabled bench.
    item('rack-west-a', 'servers', 'serverRack', 'Server rack, west block', facing(1046.5, 553, 1052.5, 568.6, 'W'), 1.9, 'traced', { replaces: ['dark-case'] }),
    item('rack-west-b', 'servers', 'serverRack', 'Server rack, west block', facing(1052.5, 553, 1058.5, 568.6, 'E'), 1.9, 'traced', { variant: 2 }),
    item('rack-east-a', 'servers', 'serverRack', 'Server rack, east block', facing(1083.5, 553, 1089.3, 568.6, 'W'), 1.9, 'traced', { variant: 2, replaces: ['east-case'] }),
    item('rack-east-b', 'servers', 'serverRack', 'Server rack, east block', facing(1089.3, 553, 1095, 568.6, 'E'), 1.9, 'traced'),
    item('column-west', 'servers', 'column', 'Square column above the west racks', facing(1049.3, 545.6, 1055.7, 552, 'S'), 2.35, 'traced'),
    item('column-east', 'servers', 'column', 'Square column above the east racks', facing(1087.3, 545.6, 1093.7, 552, 'S'), 2.35, 'traced'),
    item('cable-bench', 'servers', 'cableBench', 'Cabled equipment bench between the columns', facing(1056.4, 546, 1086.6, 551.6, 'N'), 1.1, 'inferred'),
    item('wall-racks-north', 'servers', 'serverRack', 'Rack row on the east wall', facing(1109.6, 511, 1116.4, 524.6, 'W'), 2.1, 'inferred', { variant: 1 }),
    item('wall-racks-middle', 'servers', 'serverRack', 'Rack row on the east wall', facing(1109.6, 525.2, 1116.4, 538.8, 'W'), 2.1, 'inferred', { variant: 2 }),
    item('wall-racks-south', 'servers', 'serverRack', 'Rack row on the east wall', facing(1109.6, 539.4, 1116.4, 551.8, 'W'), 2.1, 'inferred'),
    item('server-cabinet-a', 'servers', 'cabinet', 'Pale cabinet by the south-east door', facing(1118.4, 571, 1122.4, 583, 'W'), 1, 'traced', { variant: 0 }),
    item('server-cabinet-b', 'servers', 'cabinet', 'Pale cabinet by the south-east door', facing(1118.4, 583.6, 1122.4, 595.4, 'W'), 1, 'traced', { variant: 0 }),

    // Server nook
    item('nook-west', 'serverNook', 'openShelving', 'Dark shelving, west side', facing(1053.6, 593, 1058, 606, 'E'), 1.9, 'traced', { variant: 2 }),
    item('nook-east', 'serverNook', 'openShelving', 'Dark shelving, east side', facing(1089.6, 593, 1094.4, 606, 'W'), 1.9, 'traced', { variant: 2 }),
    item('nook-south', 'serverNook', 'openShelving', 'Low shelving on the south wall', facing(1062.4, 605.6, 1084.8, 609.8, 'N'), 1.3, 'inferred', { variant: 0 }),

    // Server Hallway
    item('hall-bench', 'serverHall', 'bench', 'Long orange-lit bench', facing(1060, 615.2, 1078, 618.8, 'S'), .85, 'inferred', { variant: 0 }),
    item('hall-cabinet', 'serverHall', 'cabinet', 'Dark cabinet on the north wall', facing(1084, 613.4, 1095, 617.4, 'S'), 1.1, 'inferred', { variant: 1 }),
    item('hall-locker', 'serverHall', 'locker', 'Orange unit on the east wall', facing(1114.8, 611, 1118.4, 624, 'W'), 1.9, 'inferred', { variant: 2 }),
    item('hall-south-bench', 'serverHall', 'bench', 'Bench in the south-east corner', facing(1100, 627, 1114, 630.8, 'N'), .85, 'inferred', { variant: 0 }),

    // Electrical
    item('electric-unit', 'electrical', 'generator', 'Black electrical unit', { from: [1124.6, 535], to: [1124.6, 523.6], width: 6 }, 1.4, 'inferred', { variant: 1 }),
    item('electric-pipes', 'electrical', 'pipeRun', 'Pipes along the east wall', facing(1140.6, 486, 1142.4, 536, 'W'), 2.2, 'inferred', onWall),
    item('electric-panel', 'electrical', 'cabinet', 'Wall cupboard', facing(1139.4, 545, 1142.4, 556, 'W'), 1.5, 'low', { mount: 'wall', variant: 3 }),
  ],
  textiles: [
    textile('orange-strip', 'garage', 'plain', 'Painted raised strip players walk on', box(873.6, 550, 884.6, 631), 'traced', '#6f5026'),
    textile('garage-drain', 'garage', 'plain', 'Square floor plate', box(850.6, 574.6, 856, 580), 'traced', '#8d8880'),
    textile('work-tarp', 'construction', 'tarp', 'Blue tarp', box(966.4, 571, 988.4, 598), 'traced', '#2b5b9c'),
    textile('work-debris', 'construction', 'cardboard', 'Wood offcuts', box(985, 627.5, 1000, 632), 'low', '#8a6234'),
    textile('cctv-papers-a', 'cctv', 'cardboard', 'Scattered papers', [[965, 538.5], [970, 537.8], [971, 542], [966, 543]], 'traced', '#5f8c84'),
    textile('cctv-papers-b', 'cctv', 'cardboard', 'Scattered papers', [[975.5, 538], [982, 540], [980, 543], [974, 542]], 'traced', '#8a5048'),
    textile('cctv-papers-c', 'cctv', 'cardboard', 'Scattered papers', [[938, 551], [942, 550], [943.5, 554], [939, 555]], 'low', '#c9c2ae'),
    textile('storage-card', 'storage', 'cardboard', 'Cardboard sheet', [[996, 566], [1004, 565], [1005, 577], [997, 578]], 'low', '#b9823f'),
    textile('server-papers-a', 'servers', 'cardboard', 'Scattered papers and parts', [[1054.2, 528.5], [1058.7, 527.9], [1059.8, 531.8], [1055.3, 532.9]], 'traced', '#b9b2a0'),
    textile('server-papers-b', 'servers', 'cardboard', 'Scattered papers and parts', [[1063.5, 535.9], [1067.9, 534.2], [1069.5, 538.1], [1065.1, 539.8]], 'traced', '#7f9a8c'),
    textile('server-papers-c', 'servers', 'cardboard', 'Scattered papers and parts', [[1057.7, 540.8], [1060.4, 539.7], [1062.1, 543], [1058.8, 543.5]], 'traced', '#a8584a'),
    textile('server-papers-d', 'servers', 'cardboard', 'Scattered papers', [[1054.7, 512.8], [1060.8, 512.2], [1061.3, 517.2], [1055.2, 517.8]], 'traced', '#a9793c'),
  ],
  lights: [
    pool(938, 452, '#f4efe4', .8, 3), pool(962, 440, '#f4efe4', .8, 3), pool(980, 455, '#f4efe4', .8, 3),
    pool(984, 490, '#ffb366', .8, 3),
    pool(928, 519, '#eef2ff', .9, 4.5), pool(963, 519, '#eef2ff', 1, 4.5), pool(1001, 519, '#eef2ff', .9, 4.5), pool(914, 552, '#e6ecfa', .7, 3.5),
    pool(827, 482, '#f0f2f8', .9, 4.5), pool(828, 530, '#e6e8f0', .7, 4),
    pool(870, 522, '#ffc58a', .8, 4.5),
    pool(850, 612, '#fff0dc', 1.1, 6), pool(852, 562, '#ffd2a0', .8, 5),
    pool(804, 580, '#fff4e6', 1.2, 6), pool(792, 594, '#8fb8ff', .5, 2.5),
    pool(945, 543, '#fff5e6', 1, 5), pool(976, 548, '#f4ead8', .7, 3.5),
    pool(928, 599, '#ffdcaa', 1.1, 6), pool(950, 620, '#ffd098', .6, 3.5),
    pool(1004, 543, '#ffd9b0', .8, 3.5), pool(1006, 576, '#ff9c3e', .9, 4.5),
    pool(976, 608, '#e2e9ff', .8, 5), pool(1020, 624, '#aebbd0', .5, 4), pool(1025, 606, '#d8c8b8', .5, 3.5),
    pool(1070, 556, '#fff0dc', 1, 5), pool(1098, 535, '#fff0dc', .9, 4.5), pool(1105, 580, '#ffd8ac', .7, 4), pool(1062, 515, '#ffb060', .6, 3),
    pool(1073, 600, '#ffac60', .7, 3),
    pool(1078, 624, '#ffc070', .9, 4.5), pool(1108, 618, '#ffb060', .7, 3.5),
    pool(1122, 505, '#e8eeff', .9, 4.5), pool(1128, 550, '#e8eeff', .9, 4.5),
  ],
  stairwells: STAIRS_B,
  phantomWalls: [],
  // The mined cells of the curved flight; its treads are the spiral-lower prop.
  modelledStairs: [[[928, 430], [998, 430], [998, 506], [928, 506]]],
};
