/**
 * Consulate 2F, traced on the 1600x900 sheet 3. Most rooms carry the sheet's red "line of
 * sight floor" hatching, which hides detail: identities there are inferred from faint
 * outlines, the gaps saved tracks leave and the room labels. Finishes under it are guesses.
 */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, pool, textile, turned } from './shared.ts';

const rooms: FloorPack['rooms'] = {
  topSpiral: [[935, 508], [935, 452], [942, 443], [958, 434], [970, 433], [988, 440], [996, 448], [1002, 456], [1002, 508]],
  yellowStairs: box(816, 461, 877, 508),
  topYellow: box(816, 508, 877, 534),
  bathroom: box(877, 508, 918, 534),
  bathLobby: box(918, 508, 935, 534),
  secretary: [[860, 534], [935, 534], [935, 575], [916, 593], [876, 593], [860, 578]],
  westOffice: box(816, 534, 860, 578),
  consul: [[816, 578], [860, 578], [876, 593], [896, 593], [896, 641], [839, 641], [839, 630], [816, 630]],
  meeting: [[896, 593], [916, 593], [936, 574], [1002, 574], [1002, 641], [983, 641], [983, 623], [936, 623], [936, 641], [896, 641]],
  catering: box(936, 623, 983, 649),
  longDesk: box(935, 508, 1002, 549),
  meetingHall: box(935, 549, 1002, 574),
  breakHallway: [[1002, 508], [1028, 508], [1028, 622], [1053, 622], [1053, 641], [1002, 641]],
  smallStair: box(1028, 605, 1053, 622),
  copy: box(1028, 505, 1090, 542),
  breakRoom: [[1028, 542], [1090, 542], [1090, 586], [1054, 586], [1054, 605], [1028, 605]],
  breakSouth: box(1054, 586, 1090, 643),
  frontOffice: [[1090, 505], [1134, 505], [1134, 544], [1146, 546], [1146, 606], [1134, 610], [1134, 643], [1090, 643]],
};

export const floor2: FloorPack = {
  source: { floor: '2F', sheet: 3, image: '/blueprints/consulate-3.jpg', size: [1600, 900],
    sha256: '7e8c3426b7abddf43143660bb9496f6bc2647b9aba62aac97d286d93277b9c98' },
  floorScale: 1.01,
  rooms,
  regions: [
    { room: 'topSpiral', finish: 'stone', grime: .2, tint: '#bcb6a4', polygon: rooms.topSpiral },
    { room: 'topSpiral', finish: 'wood', grime: .2, tint: '#7a5330', polygon: [[935.5, 469], [936, 458], [940, 447],
      [948, 440], [958, 436], [968, 435.5], [978, 438], [987, 444], [993, 452], [997, 461], [998, 469], [975, 469], [974, 461],
      [970, 455], [963, 451.5], [956, 453], [950, 458], [947.5, 464], [947, 470]] },
    { room: 'yellowStairs', finish: 'stone', grime: .25, tint: '#bdb7b0', polygon: rooms.yellowStairs },
    // The stair well the sheet draws east of the landing.
    { room: 'yellowStairs', finish: 'wood', grime: .3, tint: '#5a381f', polygon: box(843, 464, 875, 506) },
    { room: 'topYellow', finish: 'parquet', grime: .2, tint: '#9a764e', polygon: rooms.topYellow },
    { room: 'bathroom', finish: 'tile', grime: .2, tint: '#b5a585', polygon: rooms.bathroom },
    { room: 'bathLobby', finish: 'wood', grime: .2, tint: '#80542f', polygon: rooms.bathLobby },
    { room: 'secretary', finish: 'stone', grime: .15, tint: '#bdb8ac', polygon: rooms.secretary },
    { room: 'westOffice', finish: 'parquet', grime: .2, tint: '#6c5041', polygon: rooms.westOffice },
    { room: 'consul', finish: 'parquet', grime: .15, tint: '#735140', polygon: rooms.consul },
    { room: 'meeting', finish: 'parquet', grime: .15, tint: '#80634b', polygon: rooms.meeting },
    { room: 'catering', finish: 'tile', grime: .3, tint: '#a98a68', polygon: rooms.catering },
    { room: 'longDesk', finish: 'parquet', grime: .2, tint: '#8a7056', polygon: rooms.longDesk },
    { room: 'meetingHall', finish: 'parquet', grime: .2, tint: '#6b5344', polygon: rooms.meetingHall },
    { room: 'breakHallway', finish: 'checker', grime: .25, tint: '#c6ab7e', polygon: rooms.breakHallway },
    { room: 'smallStair', finish: 'wood', grime: .35, tint: '#53331d', polygon: rooms.smallStair },
    { room: 'copy', finish: 'parquet', grime: .2, tint: '#8d7862', polygon: rooms.copy },
    { room: 'breakRoom', finish: 'parquet', grime: .25, tint: '#927e67', polygon: rooms.breakRoom },
    { room: 'breakSouth', finish: 'parquet', grime: .25, tint: '#776250', polygon: rooms.breakSouth },
    { room: 'frontOffice', finish: 'parquet', grime: .15, tint: '#97795b', polygon: rooms.frontOffice },
  ],
  walls: [
    { room: 'topSpiral', finish: 'plaster', tint: '#d5c6a4' },
    { room: 'yellowStairs', finish: 'panel', tint: '#ab835d' },
    { room: 'topYellow', finish: 'panel', tint: '#c0895d' },
    { room: 'bathroom', finish: 'tile', tint: '#d3c9b2' },
    { room: 'bathLobby', finish: 'panel', tint: '#96674a' },
    { room: 'secretary', finish: 'plaster', tint: '#cfc6b4' },
    { room: 'westOffice', finish: 'panel', tint: '#965b45' },
    { room: 'consul', finish: 'panel', tint: '#94543f' },
    { room: 'meeting', finish: 'panel', tint: '#9c684d' },
    { room: 'catering', finish: 'plaster', tint: '#c3a37c' },
    { room: 'longDesk', finish: 'panel', tint: '#a26c4f' },
    { room: 'meetingHall', finish: 'panel', tint: '#976148' },
    { room: 'breakHallway', finish: 'plaster', tint: '#c9b38a' },
    { room: 'smallStair', finish: 'panel', tint: '#916749' },
    { room: 'copy', finish: 'plaster', tint: '#c7b69a' },
    { room: 'breakRoom', finish: 'plaster', tint: '#c6ac88' },
    { room: 'breakSouth', finish: 'panel', tint: '#9a664a' },
    { room: 'frontOffice', finish: 'plaster', tint: '#cbb392' },
  ],
  stains: [],
  props: [
    // Top of the spiral: the garden seen through the floor opening, a tipped bench and a chair.
    item('garden-well', 'topSpiral', 'planter', 'Garden seen through the floor opening', facing(952, 454, 975.6, 478, 'S'), .6, 'traced'),
    item('spiral-bench', 'topSpiral', 'bench', 'Pale bench lying at an angle', turned(987.5, 494, 4.4, 18, 35), .5, 'traced', { variant: 0 }),
    item('spiral-chair', 'topSpiral', 'armchair', 'Grey chair by the carpet', facing(946.5, 492.5, 953.5, 499.5, 'E'), .95, 'low', { variant: 2 }),

    item('stair-settle', 'yellowStairs', 'bench', 'Brown seat on the west wall', facing(818, 481, 822, 496, 'E'), .85, 'traced', { variant: 0 }),
    item('stair-plant', 'yellowStairs', 'plant', 'Potted plant', facing(819, 498, 826, 505, 'E'), 1.1, 'traced', { variant: 2 }),

    item('yellow-lamp-a', 'topYellow', 'wallLamp', 'Wall light', facing(848, 508.6, 851, 510.6, 'S'), 2, 'traced', onWall),
    item('yellow-art', 'topYellow', 'painting', 'Framed picture (dressing)', facing(840, 533, 852, 533.6, 'N'), 1.6, 'low', onWall),

    // Bathroom: two basins on the north wall, two pans on the east.
    item('basin-west', 'bathroom', 'washbasin', 'Washbasin', facing(884.6, 510, 891, 514, 'S'), 1.8, 'traced'),
    item('basin-east', 'bathroom', 'washbasin', 'Washbasin', facing(892.4, 510, 898.8, 514, 'S'), 1.8, 'traced'),
    item('toilet-north', 'bathroom', 'toilet', 'Toilet', facing(910.5, 519.5, 915.5, 523, 'W'), .8, 'traced'),
    item('toilet-south', 'bathroom', 'toilet', 'Toilet', facing(910.5, 527, 915.5, 530.5, 'W'), .8, 'traced'),
    item('bath-plant', 'bathroom', 'plant', 'Plant in the north-east corner', facing(910, 510, 916, 516, 'W'), 1, 'inferred', { variant: 3 }),

    // Secretary gallery: the rail above the floor opening.
    item('gallery-rail', 'secretary', 'railing', 'Dark gallery rail', facing(878, 555, 915, 556.4, 'N'), 1.05, 'traced', { variant: 1 }),
    item('gallery-lamp-west', 'secretary', 'wallLamp', 'Wall light', facing(860.8, 543, 862.8, 546, 'E'), 2, 'traced', onWall),
    item('gallery-lamp-east', 'secretary', 'wallLamp', 'Wall light', facing(932.4, 543, 934.4, 546, 'W'), 2, 'traced', onWall),
    item('secretary-desk', 'secretary', 'desk', 'Desk by the east wall', facing(926, 561, 932.4, 572, 'W'), 1.2, 'low', { variant: 1 }),

    // West office: the trap keeps the south-west corner clear.
    item('office-desk', 'westOffice', 'desk', 'Desk with papers', facing(839, 539, 853, 545.4, 'S'), 1.2, 'inferred', { variant: 1 }),
    item('office-chair', 'westOffice', 'officeChair', 'Office chair', facing(844, 534.6, 848.4, 538.4, 'S'), 1.1, 'low', { variant: 1 }),
    item('office-books', 'westOffice', 'bookshelf', 'Bookcase on the north wall', facing(820, 535.6, 836, 538.4, 'S'), 2, 'low', { variant: 2 }),

    // Consul office.
    item('consul-desk', 'consul', 'desk', 'Consul’s desk with a lit lamp', facing(861, 627.5, 875.5, 634, 'N'), 1.2, 'inferred', { variant: 1 }),
    item('consul-chair', 'consul', 'officeChair', 'Leather chair behind the desk', facing(866, 635.4, 870.6, 640.2, 'N'), 1.25, 'inferred', { variant: 1 }),
    item('consul-visitor-a', 'consul', 'chair', 'Visitor chair', facing(860.5, 619, 864, 622.5, 'S'), .95, 'low', { variant: 2 }),
    item('consul-visitor-b', 'consul', 'chair', 'Visitor chair', facing(872, 619, 875.5, 622.5, 'S'), .95, 'low', { variant: 2 }),
    item('consul-sofa', 'consul', 'sofa', 'Leather sofa on the west wall', facing(819.4, 603, 825.4, 621, 'E'), .85, 'low', { variant: 1 }),
    item('consul-coffee', 'consul', 'coffeeTable', 'Low table by the sofa', facing(827, 607.5, 831.6, 616.5, 'E'), .55, 'low', { variant: 0 }),
    item('consul-books', 'consul', 'bookshelf', 'Bookcase on the south wall', facing(880, 636.4, 893, 639.2, 'N'), 2.1, 'low', { variant: 2 }),
    item('consul-plant', 'consul', 'plant', 'Potted plant', facing(841, 632, 847, 638, 'E'), 1.3, 'low', { variant: 2 }),
    item('consul-art', 'consul', 'painting', 'Portrait (dressing)', facing(847, 639.8, 857, 640.4, 'N'), 1.7, 'low', { mount: 'wall', variant: 1 }),

    // Meeting room.
    item('meeting-table', 'meeting', 'boardTable', 'Long meeting table', turned(953.5, 599.5, 8.6, 27, 118), .95, 'inferred'),
    item('meeting-chair-a', 'meeting', 'chair', 'Meeting chair', turned(946.5, 591, 3.4, 3.4, 28), .95, 'low', { variant: 2 }),
    item('meeting-chair-b', 'meeting', 'chair', 'Meeting chair', turned(952.5, 588, 3.4, 3.4, 118), .95, 'low', { variant: 2 }),
    item('meeting-chair-c', 'meeting', 'chair', 'Meeting chair', turned(964, 602, 3.4, 3.4, 208), .95, 'low', { variant: 2 }),
    item('meeting-chair-d', 'meeting', 'chair', 'Meeting chair', turned(959.5, 611.5, 3.4, 3.4, 208), .95, 'low', { variant: 2 }),
    item('meeting-sideboard', 'meeting', 'cabinet', 'Sideboard on the south wall', facing(905, 636, 919, 640, 'N'), .9, 'inferred', { variant: 0 }),
    item('meeting-screen', 'meeting', 'tv', 'Wall screen', facing(999, 598, 1000.6, 610, 'W'), 1.5, 'low', { mount: 'wall', variant: 1 }),
    item('meeting-plant', 'meeting', 'plant', 'Potted plant', facing(994, 615, 1000, 621, 'W'), 1.2, 'low', { variant: 0 }),

    // Catering.
    item('catering-counter', 'catering', 'kitchenCounter', 'Serving counter on the east wall', facing(976.5, 627, 981.4, 644, 'W'), 1.25, 'traced', { variant: 1 }),
    item('catering-shelf', 'catering', 'openShelving', 'Stock shelving on the west wall', facing(938, 628, 942, 644, 'E'), 1.8, 'low', { variant: 1 }),

    // Long Desk room.
    item('long-desk', 'longDesk', 'boardTable', 'Long desk', facing(952, 524.5, 983, 533, 'S'), .95, 'inferred'),
    item('long-chair-a', 'longDesk', 'officeChair', 'Desk chair', facing(955, 519, 959, 523.2, 'S'), 1.1, 'low', { variant: 1 }),
    item('long-chair-b', 'longDesk', 'officeChair', 'Desk chair', facing(973, 519, 977, 523.2, 'S'), 1.1, 'low', { variant: 1 }),
    item('long-chair-c', 'longDesk', 'officeChair', 'Desk chair', facing(964, 534.6, 968, 538.8, 'N'), 1.1, 'low', { variant: 1 }),
    item('long-books', 'longDesk', 'bookshelf', 'Bookcase on the east wall', facing(996.6, 530, 999.6, 546, 'W'), 2, 'low', { variant: 3 }),
    item('long-art', 'longDesk', 'painting', 'Framed picture (dressing)', facing(976, 508.6, 988, 509.2, 'S'), 1.6, 'low', onWall),

    // Meeting hallway.
    item('hallway-bench', 'meetingHall', 'bench', 'Seat against the south wall', facing(979, 567, 994, 569.8, 'N'), .85, 'inferred', { variant: 2 }),
    item('hallway-unit', 'meetingHall', 'cabinet', 'Side unit on the north wall', facing(978, 551.4, 990, 555.4, 'S'), .95, 'inferred', { variant: 0 }),
    item('hallway-art', 'meetingHall', 'painting', 'Framed picture (dressing)', facing(960, 550, 970, 550.6, 'S'), 1.6, 'low', onWall),

    // Break hallway: a dark cabinet run and the long rail beside the checkered floor.
    item('corridor-cabinet', 'breakHallway', 'cabinet', 'Dark unit at the north end', facing(1022, 516, 1026.4, 531, 'W'), 1.1, 'traced', { variant: 1 }),
    item('corridor-rail-north', 'breakHallway', 'railing', 'Long dark rail', facing(1020.4, 548, 1021.8, 580, 'W'), 1.05, 'traced', { variant: 0 }),
    item('corridor-rail-south', 'breakHallway', 'railing', 'Long dark rail', facing(1020.4, 581, 1021.8, 613, 'W'), 1.05, 'traced', { variant: 0 }),
    item('corridor-planter', 'breakHallway', 'plant', 'Greenery at the north end', facing(1021, 534, 1027, 541, 'W'), 1, 'inferred', { variant: 0 }),
    item('corridor-lamp', 'breakHallway', 'wallLamp', 'Wall light', facing(1011, 508.6, 1014, 510.6, 'S'), 2, 'traced', onWall),

    // Copy room.
    item('copy-counter', 'copy', 'cabinet', 'Long pale counter on the north wall', facing(1048, 509, 1063, 513.6, 'S'), .95, 'traced', { variant: 0 }),
    item('copy-counter-east', 'copy', 'cabinet', 'Long pale counter on the north wall', facing(1063.6, 509, 1078.6, 513.6, 'S'), .95, 'traced', { variant: 1 }),
    item('copier', 'copy', 'copier', 'Office copier', facing(1032, 519, 1038.4, 528, 'E'), 1.2, 'inferred'),
    item('copy-boxes', 'copy', 'boxStack', 'Paper cartons', facing(1074, 531, 1084, 539, 'W'), .9, 'low', { variant: 1 }),
    item('copy-files', 'copy', 'filingCabinet', 'Filing cabinets on the south wall', facing(1052, 535.6, 1063, 540, 'N'), 1.3, 'inferred'),

    // Break room: the floor trap stays clear.
    item('break-counter', 'breakRoom', 'kitchenCounter', 'Counter on the north wall', facing(1052, 543.6, 1067, 548.4, 'S'), 1.25, 'inferred', { variant: 3 }),
    item('break-fridge', 'breakRoom', 'fridge', 'Refrigerator', facing(1069, 543.6, 1075, 549, 'S'), 1.85, 'low'),
    item('break-table', 'breakRoom', 'roundTable', 'Small round table', facing(1034.5, 586, 1042, 593.5, 'S'), .95, 'low', { variant: 1 }),
    item('break-chair-a', 'breakRoom', 'chair', 'Chair at the table', facing(1043.5, 588, 1047, 591.5, 'W'), .9, 'low', { variant: 1 }),
    item('break-chair-b', 'breakRoom', 'chair', 'Chair at the table', facing(1036.5, 595, 1040, 598.5, 'N'), .9, 'low', { variant: 1 }),

    item('south-boxes', 'breakSouth', 'boxStack', 'Stored cartons', facing(1070, 589, 1079, 597, 'W'), 1.1, 'low', { variant: 0 }),
    item('south-shelf', 'breakSouth', 'openShelving', 'Shelving on the west wall', facing(1055.2, 590, 1059.8, 606, 'E'), 1.9, 'low', { variant: 2 }),

    // Front office.
    item('front-counter', 'frontOffice', 'counter', 'Long pale counter on the north wall', facing(1103, 509.4, 1123, 515.4, 'S'), 1.1, 'traced', { variant: 3 }),
    item('front-desk-north', 'frontOffice', 'desk', 'Desk near the north end', facing(1100, 533, 1114, 539.6, 'S'), 1.2, 'inferred', { variant: 0 }),
    item('front-chair-north', 'frontOffice', 'officeChair', 'Desk chair', facing(1105, 541, 1109.4, 545.4, 'N'), 1.1, 'low'),
    item('front-desk-middle', 'frontOffice', 'desk', 'Large desk in the bay', facing(1113, 565, 1119.5, 579, 'W'), 1.2, 'inferred', { variant: 1 }),
    item('front-chair-middle', 'frontOffice', 'officeChair', 'Desk chair', facing(1123, 570, 1128, 575, 'W'), 1.15, 'low', { variant: 1 }),
    item('bay-books-north', 'frontOffice', 'cabinet', 'Low unit under the bay window', facing(1140, 553, 1144.4, 567, 'W'), .8, 'low', { variant: 0 }),
    item('bay-books-south', 'frontOffice', 'cabinet', 'Low unit under the bay window', facing(1140, 584, 1144.4, 598, 'W'), .8, 'low', { variant: 0 }),
    item('front-lamp-table', 'frontOffice', 'cabinet', 'Side unit with a bright item', facing(1122.6, 617, 1127, 625, 'W'), .8, 'traced', { variant: 0 }),
    item('front-lamp', 'frontOffice', 'tableLamp', 'Lit lamp', facing(1123.2, 619.4, 1126.2, 622.4, 'W'), 1.25, 'traced'),
    item('front-bench', 'frontOffice', 'bench', 'Waiting bench on the south wall', facing(1098, 634, 1114, 638.4, 'N'), .85, 'low', { variant: 2 }),
    item('front-plant', 'frontOffice', 'plant', 'Potted plant', facing(1125, 632, 1131, 638, 'W'), 1.2, 'low', { variant: 2 }),
    item('front-art', 'frontOffice', 'painting', 'Framed picture (dressing)', facing(1133, 515, 1133.6, 527, 'W'), 1.6, 'low', onWall),
    // Wall dressing for the hatched rooms: nothing on the sheet shows it, so all of it is low.
    item('office-art', 'westOffice', 'painting', 'Framed picture (dressing)', facing(818.5, 551, 819.1, 562, 'E'), 1.65, 'low', onWall),
    item('consul-west-art', 'consul', 'painting', 'Framed picture (dressing)', facing(818.5, 606, 819.1, 618, 'E'), 1.7, 'low', onWall),
    item('consul-lamp', 'consul', 'wallLamp', 'Wall light (dressing)', facing(873, 638.6, 876, 640.6, 'N'), 2, 'low', onWall),
    item('meeting-art', 'meeting', 'painting', 'Framed picture (dressing)', facing(906, 639.9, 918, 640.5, 'N'), 1.7, 'low', onWall),
    item('long-lamp', 'longDesk', 'wallLamp', 'Wall light (dressing)', facing(936.6, 536, 938.6, 539, 'E'), 2, 'low', onWall),
    item('hallway-lamp', 'meetingHall', 'wallLamp', 'Wall light (dressing)', facing(936.6, 560, 938.6, 563, 'E'), 2, 'low', onWall),
    item('copy-art', 'copy', 'painting', 'Framed notice (dressing)', facing(1029.6, 512, 1030.2, 522, 'E'), 1.65, 'low', onWall),
    item('break-art', 'breakRoom', 'painting', 'Framed notice (dressing)', facing(1077, 543.6, 1086, 544.2, 'S'), 1.65, 'low', onWall),
    item('south-art', 'breakSouth', 'painting', 'Framed picture (dressing)', facing(1062, 639.9, 1074, 640.5, 'N'), 1.65, 'low', onWall),
    item('front-south-art', 'frontOffice', 'painting', 'Framed picture (dressing)', facing(1109, 639.9, 1121, 640.5, 'N'), 1.7, 'low', onWall),
    item('front-lamp-west', 'frontOffice', 'wallLamp', 'Wall light (dressing)', facing(1090.6, 612, 1092.6, 615, 'E'), 2, 'low', onWall),
    item('front-east-art', 'frontOffice', 'painting', 'Framed picture (dressing)', facing(1133, 618, 1133.6, 630, 'W'), 1.65, 'low', onWall),
  ],
  textiles: [
    textile('spiral-carpet', 'topSpiral', 'plain', 'Red carpet square at the head of the floor', box(961.6, 494, 975, 506.5), 'traced', '#9c2a1c'),
    textile('yellow-runner', 'topYellow', 'plain', 'Pale inset carpet', [[825, 515], [872, 515], [872, 531], [861, 531], [861, 527], [825, 527]], 'traced', '#c9a873'),
    textile('gallery-carpet', 'secretary', 'persian', 'Patterned floor seen below the rail', box(878, 560, 912, 578), 'traced', '#8c6c42'),
    textile('longdesk-papers', 'longDesk', 'cardboard', 'Loose papers', [[944, 514], [952, 513], [953, 518], [945, 519]], 'traced', '#d9d0bc'),
    textile('copy-papers', 'copy', 'cardboard', 'Loose papers', [[1042, 524], [1049, 527], [1046, 533], [1040, 530]], 'traced', '#d9d0bc'),
    textile('break-rug', 'breakRoom', 'plain', 'Floor mat by the counter', box(1052, 550, 1063, 554), 'low', '#4d5a4a'),
  ],
  lights: [
    pool(948, 488, '#ffecce', 1.08, 4), pool(985, 488, '#ffecce', 1.08, 4), pool(962, 443, '#ffecce', 0.84, 3.5),
    pool(828, 482, '#f7f1e6', 0.96, 4), pool(866, 494, '#ffe6c1', 0.72, 3.5),
    pool(849, 516, '#ffdba7', 1.32, 4.5), pool(830, 524, '#ffdba7', 0.72, 3.5),
    pool(895, 520, '#ffedd3', 1.08, 4.5), pool(926, 522, '#ffdbb2', 0.6, 2.5),
    pool(866, 545, '#ffd9aa', 0.96, 3.5), pool(929, 545, '#ffd9aa', 1.08, 3.5), pool(897, 546, '#fff5e6', 0.96, 4.5),
    pool(880, 584, '#ffe6c6', 0.84, 3), pool(912, 584, '#ffe6c6', 0.84, 3),
    pool(838, 548, '#ffd6b4', 1.08, 5),
    pool(868, 624, '#ffd1a2', 1.44, 5), pool(834, 606, '#ffdbbb', 0.96, 5), pool(878, 602, '#ffdbbb', 0.84, 4.5),
    pool(955, 600, '#ffe0c1', 1.32, 6), pool(914, 622, '#ffd9b7', 0.96, 4.5), pool(986, 592, '#ffd9b7', 0.72, 4),
    pool(968, 636, '#ffd1a7', 1.08, 4),
    pool(966, 528, '#ffe0c1', 1.32, 6), pool(966, 561, '#ffd9b7', 0.84, 4.5),
    pool(1012, 518, '#f9ebc1', 1.08, 4), pool(1012, 560, '#ffe8c6', 1.08, 4.5), pool(1012, 600, '#ffe8c6', 1.08, 4.5), pool(1032, 632, '#ffe8c6', 0.84, 3.5),
    pool(1056, 524, '#fff5e6', 1.2, 5.5),
    pool(1046, 570, '#ffe6c9', 1.2, 5.5), pool(1072, 596, '#ffd9b7', 0.72, 3.5), pool(1070, 624, '#ffd9b7', 0.96, 4.5),
    pool(1112, 526, '#ffe8cc', 1.2, 5), pool(1118, 570, '#ffe8cc', 1.2, 6), pool(1112, 622, '#ffdbb7', 1.08, 5),
  ],
  stairwells: [],
  phantomWalls: [],
  // Mined 2F-to-roof samples run along the outside of the north wall; the sheet shows no stair there.
  // The second is the head of the curved flight in the north bay.
  phantomStairs: [[[1012, 498], [1076, 498], [1076, 513], [1012, 513]], [[932, 430], [999, 430], [999, 506], [932, 506]]],
  suppress: ['paired-insets', 'island', 'brown-top'],
};
