/**
 * Lair 1F, traced on the 1600x900 sheet 2. The red diagonal bands are the sheet's
 * sightline-floor marking, so objects under them were read from the green channel and are
 * not tinted red. Blue, green and yellow edge trim is carried into those hallways' walls.
 * Room names follow ui/src/lib/roomLabelData.ts.
 */
import { STAIRS_1F } from './stairs.ts';
import type { FloorPack } from '../../pack.ts';
import { angled, box, COOL, facing, item, onWall, pool, roomSet, stain, TEAL, textile, WARM, WHITE } from './shared.ts';

const SLATE = '#7f8b96', PALE = '#9badb8', STEEL_WALL = '#7b8792';

const set = roomSet({
  // Outdoor and tunnel ground inside the plan, listed first so the rooms paint over it.
  westRocks: { outline: [[767, 455], [767, 418], [775, 398], [790, 380], [808, 376], [806, 318], [815, 312], [850, 312], [868, 306], [895, 345], [890, 370], [884, 400], [822, 400], [800, 420], [797, 455]], floor: ['asphalt', '#656d70', .65], wall: ['block', '#6c7377'] },
  northWalk: { outline: box(876, 345, 1000, 401), floor: ['concrete', '#6d767c', .55], wall: ['block', '#6c7377'] },
  pipeBridge: { outline: box(1006, 277, 1038, 296), floor: ['metal', '#858d92', .4], wall: ['block', '#6c7377'] },
  westPath: { outline: [[773, 498], [797, 498], [797, 570], [846, 570], [846, 590], [785, 590], [773, 578]], floor: ['asphalt', '#656d70', .65], wall: ['block', '#6c7377'] },
  southWestWalk: { outline: [[835, 592], [892, 592], [892, 660], [914, 660], [914, 698], [835, 698]], floor: ['concrete', '#7b8387', .65], wall: ['block', '#6c7377'] },
  eastDrop: { outline: [[1045, 400], [1092, 400], [1092, 595], [1019, 595], [1019, 500], [1063, 500], [1063, 434], [1045, 434]], floor: ['concrete', '#424a50', .6], wall: ['block', '#6c7377'] },
  southStairDeck: { outline: box(985, 595, 1000, 720), floor: ['metal', '#6c757c', .45], wall: ['block', '#6c7377'] },
  blueHall: { outline: [[822, 402], [842, 402], [842, 419], [856, 419], [856, 436], [887, 436], [887, 402], [902, 402], [902, 466],
    [885, 466], [885, 450], [845, 450], [845, 468], [822, 468]], floor: ['concrete', '#8195a8', .2], wall: ['panel', '#4a7ab0'] },
  blueStairs: { outline: box(843, 419, 856, 436), floor: ['concrete', PALE, .2], wall: ['panel', '#4a7ab0'] },
  blueAlcove: { outline: box(856, 419, 885, 434), floor: ['metal', '#8fa0b0', .2], wall: ['metal', '#5c7590'] },
  armory: { outline: [[846, 451], [883, 451], [883, 470], [906, 470], [906, 517], [846, 517]],
    floor: ['concrete', PALE, .35], wall: ['block', STEEL_WALL] },
  booth: { outline: box(822, 470, 843, 517), floor: ['concrete', PALE, .25], wall: ['panel', '#5d7894'] },
  exit: { outline: [[798, 519], [843, 519], [843, 565], [813, 565], [813, 549], [798, 549]],
    floor: ['concrete', SLATE, .45], wall: ['block', STEEL_WALL] },
  weapon: { outline: box(846, 520, 906, 565), floor: ['concrete', PALE, .4], wall: ['block', STEEL_WALL] },
  medical: { outline: [[909, 470], [957, 470], [957, 517], [941, 517], [941, 497], [909, 497]],
    floor: ['tile', '#b4c4cc', .25], wall: ['tile', '#d3dcde'] },
  medicalHall: { outline: box(903, 453, 957, 466), floor: ['concrete', SLATE, .25], wall: ['plaster', '#9aabb4'] },
  entrance: { outline: [[908, 500], [938, 500], [938, 519], [957, 519], [957, 565], [908, 565]],
    floor: ['concrete', '#8a949c', .35], wall: ['metal', '#6f7b85'] },
  cctv: { outline: box(960, 501, 1016, 546), floor: ['concrete', PALE, .3], wall: ['panel', '#586a78'] },
  briefing: { outline: [[961, 435], [990, 435], [990, 462], [1002, 472], [1016, 472], [1016, 498], [961, 498]],
    floor: ['concrete', '#94a6b0', .2], wall: ['panel', '#4f7a68'] },
  bunks: { outline: [[995, 435], [1063, 435], [1063, 498], [1019, 498], [1019, 470], [1003, 470], [995, 462]],
    floor: ['concrete', '#93a3af', .2], wall: ['panel', '#5a6c7c'] },
  greenHall: { outline: [[944, 401], [1045, 401], [1045, 415], [1029, 415], [1029, 432], [958, 432], [958, 466], [944, 466]],
    floor: ['concrete', '#85949b', .2], wall: ['panel', '#4f9078'] },
  greenStairs: { outline: [[973, 383], [1004, 383], [1004, 409], [992, 409], [992, 399], [973, 399]],
    floor: ['concrete', PALE, .2], wall: ['panel', '#4f9078'] },
  yellowHall: { outline: [[961, 549], [1018, 549], [1018, 571], [1006, 573], [1006, 590], [993, 590], [993, 567], [961, 567]],
    floor: ['concrete', '#87909a', .25], wall: ['panel', '#a8a64e'] },
  yellowLanding: { outline: box(1006, 573, 1021, 590), floor: ['metal', '#566069', .4], wall: ['metal', '#8a8a4c'] },
  yellowStairs: { outline: box(1021, 545, 1037, 589), floor: ['metal', '#566069', .4], wall: ['metal', '#8a8a4c'] },
  mainStairs: { outline: [[909, 569], [958, 569], [958, 590], [922, 590], [922, 576], [909, 576]],
    floor: ['concrete', '#8a96a0', .3], wall: ['block', STEEL_WALL] },
  droneVent: { outline: box(960, 569, 991, 590), floor: ['metal', '#77838c', .4], wall: ['block', STEEL_WALL] },
  southYard: { outline: [[893, 592], [984, 592], [984, 785], [915, 785], [915, 660], [893, 660]],
    floor: ['concrete', '#8d9497', .7], wall: ['block', '#8a9094'] },
  // Floor under the 2F lift-room opening; the sheet shows two pale strips and no furniture.
  liftRoom: { outline: box(745, 455, 820, 498), floor: ['concrete', PALE, .35], wall: ['metal', '#6f7b85'] },
  southDeck: { outline: box(923, 786, 973, 821), floor: ['concrete', '#77808a', .7], wall: ['block', '#8a9094'] },
  northTerrace: { outline: [[889, 204], [951, 204], [951, 245], [984, 245], [984, 270], [1006, 281], [1006, 297], [977, 343],
    [890, 343], [868, 312], [884, 262]], floor: ['concrete', '#8b959c', .6], wall: ['block', '#868e93'] },
});

export const floor1: FloorPack = {
  source: { floor: '1F', sheet: 2, image: '/blueprints/lair-2.jpg', size: [1600, 900],
    sha256: '43d9f30c2e183adae6978413001a2e4f82729add89b88f3095d67f991c43feca' },
  ...set,
  stains: [
    stain(871, 548, 14, 8, .45), stain(893, 530, 8, 10, .35), stain(933, 540, 14, 12, .25), stain(822, 545, 10, 9, .3),
    stain(938, 640, 24, 16, .5), stain(952, 730, 20, 36, .45), stain(940, 300, 26, 20, .4),
  ],
  props: [
    // Blue Hallway: empty on the sheet apart from floor light spots and two wall marks.
    item('blue-wall-lamp-a', 'blueHall', 'wallLamp', 'Dark fitting on the alcove wall', facing(860.8, 436.4, 863, 437.8, 'S'), 1.7, 'low', { ...onWall, variant: 1 }),
    item('blue-wall-lamp-b', 'blueHall', 'wallLamp', 'Dark fitting on the alcove wall', facing(865, 436.4, 867.2, 437.8, 'S'), 1.7, 'low', { ...onWall, variant: 1 }),
    item('blue-extinguisher', 'blueHall', 'extinguisher', 'Small dot by the west wall', facing(825.3, 453.2, 827.7, 455.8, 'E'), .65, 'low'),
    item('blue-pipes', 'blueHall', 'pipeRun', 'Pipes along the west wall (dressing)', facing(821.6, 421, 822.8, 459, 'E'), 1.9, 'low', onWall),

    // Armory.
    item('armory-rack-north', 'armory', 'weaponRack', 'Rack on the north wall', facing(848, 452, 859.5, 456.5, 'S'), 1.5, 'traced'),
    item('armory-locker', 'armory', 'locker', 'Dark unit on the west wall', facing(846.4, 465, 849.4, 478, 'E'), 1.9, 'inferred', { variant: 1 }),
    item('armory-rack-west', 'armory', 'weaponRack', 'Long dark bar on the west wall', facing(846, 496, 850, 509, 'E'), 1.5, 'traced'),
    item('armory-rack-middle', 'armory', 'weaponRack', 'Long rack under the sightline marking', facing(860.5, 470.5, 865.5, 491, 'W'), 1.5, 'inferred'),
    item('armory-gun-table', 'armory', 'weaponTable', 'Gun table under the sightline marking', facing(866.5, 471, 876.5, 494, 'E'), 1.1, 'inferred'),
    item('armory-crates', 'armory', 'crateStack', 'Dark stack in the east bay', facing(886.5, 472, 897, 481, 'S'), 1.3, 'inferred', { variant: 1 }),
    item('armory-shelf-east', 'armory', 'openShelving', 'Dark strip on the east wall', facing(901.2, 498.5, 905.4, 514.5, 'W'), 1.8, 'inferred', { variant: 0 }),

    // Booth.
    item('booth-desk-north', 'booth', 'monitorDesk', 'Console desk on the west wall', facing(824, 481.5, 829.3, 489.5, 'E'), 1.3, 'inferred', { variant: 2 }),
    item('booth-desk-south', 'booth', 'monitorDesk', 'Console desk on the west wall', facing(824, 491.5, 829.3, 499.5, 'E'), 1.3, 'inferred', { variant: 2 }),
    item('booth-chair-north', 'booth', 'officeChair', 'Operator chair', facing(830.4, 483.8, 833.8, 487.2, 'W'), 1.05, 'low'),
    item('booth-chair-south', 'booth', 'officeChair', 'Operator chair', facing(830.4, 493.8, 833.8, 497.2, 'W'), 1.05, 'low'),

    // Exit.
    item('exit-gear', 'exit', 'canisters', 'Cluster of cans and gear in the corner', facing(801, 540.5, 812, 548, 'N'), .9, 'inferred'),
    item('exit-extinguisher', 'exit', 'extinguisher', 'Red mark on the wall', facing(813.9, 550.3, 816.5, 553.1, 'E'), .65, 'traced'),
    item('exit-case', 'exit', 'crate', 'Small dark item in the south corner', facing(813.5, 558, 818.5, 563, 'N'), .6, 'low', { variant: 1 }),

    // Weapon Maintenance.
    item('wm-bench-north', 'weapon', 'workbench', 'Work bench with parts', facing(851, 536, 861, 540.8, 'N'), 1.2, 'traced', { variant: 1 }),
    item('wm-bench-south', 'weapon', 'workbench', 'Second bench, back to back', facing(852.4, 541.2, 861.8, 546, 'S'), 1.1, 'traced', { variant: 2 }),
    item('wm-drawers', 'weapon', 'toolChest', 'Drawer unit beside the benches', facing(848, 535.5, 851, 541, 'W'), 1, 'traced', { variant: 1 }),
    item('wm-drum', 'weapon', 'barrel', 'Round dark drum', facing(861.5, 535.8, 866.5, 541.2, 'E'), .9, 'inferred', { variant: 3 }),
    item('wm-beam-east', 'weapon', 'hazardBeam', 'Yellow striped bar', angled(877.4, 535.1, 1, -.55, 11.5, 2.4), .8, 'traced'),
    item('wm-beam-south', 'weapon', 'hazardBeam', 'Yellow striped bar', angled(870.7, 543.5, .35, 1, 13, 2.4), .8, 'traced'),
    item('wm-bench-east', 'weapon', 'weaponTable', 'L-shaped gun bench, long leg', facing(896.5, 521.5, 905.4, 541.5, 'W'), 1.1, 'traced'),
    item('wm-bench-arm', 'weapon', 'cabinet', 'L-shaped bench, short leg', facing(888.5, 536.6, 896, 539.6, 'N'), .95, 'traced', { variant: 1, replaces: ['short-case'] }),
    item('wm-chest-red', 'weapon', 'toolChest', 'Dark red items on the south wall', facing(855.3, 559.1, 864.3, 562.1, 'N'), 1.1, 'inferred', { variant: 0 }),
    item('wm-case', 'weapon', 'crate', 'Pale box on the south wall', facing(871, 558.8, 878.3, 563.6, 'N'), .7, 'traced', { variant: 2 }),
    item('wm-chest-black', 'weapon', 'toolChest', 'Black box on the south wall', facing(881.6, 558.6, 888, 561.6, 'N'), 1, 'traced', { variant: 1 }),

    // Medical: three cots with folding screens between them.
    item('med-cot-west', 'medical', 'bed', 'Medical cot', facing(913.8, 483.8, 919.2, 495.2, 'N'), .8, 'traced', { variant: 2 }),
    item('med-cot-middle', 'medical', 'bed', 'Medical cot', facing(921.4, 483.8, 926.4, 495.2, 'N'), .8, 'traced', { variant: 2 }),
    item('med-cot-east', 'medical', 'bed', 'Medical cot', facing(928.4, 483.8, 933, 495.2, 'N'), .8, 'traced', { variant: 2 }),
    item('med-screen-a', 'medical', 'medScreen', 'Screen between cots', facing(919.6, 483.6, 921, 496, 'E'), 1.6, 'traced'),
    item('med-screen-b', 'medical', 'medScreen', 'Screen between cots', facing(926.6, 483.6, 928, 496, 'E'), 1.6, 'traced'),
    item('med-screen-c', 'medical', 'medScreen', 'Screen beside the cots', facing(933.3, 483.6, 934.7, 496, 'E'), 1.6, 'traced'),
    item('med-wall-cabinet', 'medical', 'cabinet', 'Dark strip on the north wall', facing(926.5, 468.8, 938, 470.8, 'S'), 1.5, 'inferred', { ...onWall, variant: 3 }),
    item('med-shelf', 'medical', 'openShelving', 'Supplies in the side bay', facing(951.5, 499.5, 955.9, 512, 'W'), 1.7, 'inferred', { variant: 0 }),
    item('med-supplies', 'medical', 'canisters', 'Pale bottles on the floor', facing(946.5, 499.5, 951, 505.5, 'W'), .5, 'inferred'),
    item('med-hall-light', 'medicalHall', 'wallLamp', 'Emergency light (dressing)', facing(928, 451.8, 931.5, 453.2, 'S'), 1.9, 'low', { ...onWall, variant: 3 }),

    // Main Entrance: the diagonal desk under the sightline marking.
    item('entrance-desk', 'entrance', 'counter', 'Diagonal guard desk', angled(937.5, 527.5, -.62, .78, 4.8, 18.5), 1.35, 'traced', { variant: 1 }),
    item('entrance-chair', 'entrance', 'officeChair', 'Guard chair', angled(940.9, 523.3, -.62, .78, 3.2, 3.2), 1.05, 'inferred'),
    item('entrance-lamp', 'entrance', 'wallLamp', 'Wall lantern (dressing)', facing(907.8, 530, 909.2, 533.5, 'E'), 1.8, 'low', { ...onWall, variant: 1 }),

    // CCTV.
    item('cctv-console', 'cctv', 'console', 'Diagonal console under the sightline marking', angled(967.3, 529, .7, -.7, 5, 13.5), 1.25, 'inferred'),
    item('cctv-chair', 'cctv', 'officeChair', 'Operator chair', angled(972.3, 524.5, -.7, .7, 3.2, 3.2), 1.05, 'low'),
    item('cctv-cabinet', 'cctv', 'cabinet', 'Dark box on the north wall', facing(1005, 501.6, 1013.5, 504.6, 'S'), 1.3, 'traced', { variant: 1 }),
    item('cctv-screens', 'cctv', 'tv', 'Wall screen on the east side', facing(1015.8, 505, 1017.6, 515.6, 'W'), 1.5, 'low', { ...onWall, variant: 1 }),

    // Briefing.
    item('briefing-table', 'briefing', 'table', 'Small pale unit left of the pillar', facing(965.8, 454.8, 972.3, 467.4, 'S'), 1, 'inferred', { variant: 3 }),
    item('briefing-pillar', 'briefing', 'pillar', 'Square pillar', facing(973.2, 461, 979, 467.6, 'S'), 2.35, 'traced'),
    item('briefing-bench-north', 'briefing', 'bench', 'Dark strip along the east wall', facing(986.4, 437, 989.6, 449.5, 'W'), .8, 'inferred', { variant: 2 }),
    item('briefing-bench-south', 'briefing', 'bench', 'Dark strip along the east wall', facing(986.4, 450.3, 989.6, 460.5, 'W'), .8, 'inferred', { variant: 2 }),
    item('briefing-chair-a', 'briefing', 'chair', 'Folding chair', facing(976, 439.5, 979, 442.5, 'W'), .9, 'low', { variant: 3 }),
    item('briefing-chair-b', 'briefing', 'chair', 'Folding chair', facing(979.5, 445.5, 982.5, 448.5, 'W'), .9, 'low', { variant: 3 }),
    item('briefing-chair-c', 'briefing', 'chair', 'Folding chair', facing(975.5, 451, 978.5, 454, 'W'), .9, 'low', { variant: 3 }),
    // The user says a rocket stands upright on this floor; the lit object here is the best match on the sheet.
    item('rocket-upright', 'briefing', 'rocketUpright', 'Rocket standing on its launch table', facing(980.5, 480, 993.5, 491, 'E'), 2.8, 'low'),
    item('briefing-board', 'briefing', 'painting', 'Map board (dressing)', facing(960, 476, 960.6, 486, 'E'), 1.6, 'low', { ...onWall, variant: 3 }),

    // Bunks.
    item('bunk-north', 'bunks', 'bed', 'Bunk bed on the east wall', facing(1049.5, 443, 1056.5, 454.2, 'S'), 1.6, 'inferred', { variant: 3 }),
    item('bunk-south', 'bunks', 'bed', 'Bunk bed on the east wall', facing(1049.5, 461.6, 1056.5, 472.8, 'S'), 1.6, 'inferred', { variant: 3 }),
    item('bunk-bay', 'bunks', 'bed', 'Bunk bed in the south bay', facing(1049.5, 479.6, 1056.5, 490.8, 'S'), 1.6, 'inferred', { variant: 3 }),
    item('bunks-black-block', 'bunks', 'cargo', 'Large black block', facing(996.4, 443.4, 1007.6, 456, 'E'), 1.2, 'low', { variant: 1 }),
    item('bunks-side-table', 'bunks', 'table', 'Table with items beside the block', facing(1008.4, 442.4, 1012.4, 454.4, 'S'), 1.05, 'inferred', { variant: 1 }),
    item('bunks-lockers-west', 'bunks', 'locker', 'Lockers on the north wall', facing(999, 436, 1009.5, 438.9, 'S'), 1.9, 'inferred', { variant: 1 }),
    item('bunks-lockers-east', 'bunks', 'locker', 'Dark green unit on the north wall', facing(1028, 436, 1038, 438.9, 'S'), 1.9, 'traced', { variant: 1 }),
    item('bunks-footlocker', 'bunks', 'crate', 'Red and black box', facing(1043, 483, 1048, 490, 'W'), .6, 'traced', { variant: 1 }),

    // Green Hallway.
    item('green-pillar', 'greenHall', 'pillar', 'Square pillar', facing(958.2, 413, 969, 423, 'S'), 2.35, 'traced'),
    item('green-planter', 'greenHall', 'plant', 'Dark cluster at the east end', facing(1021, 419.4, 1026.4, 425.4, 'W'), 1.1, 'low'),
    item('green-light', 'greenHall', 'wallLamp', 'Fitting on the north wall', facing(959, 400.4, 963, 402, 'S'), 1.9, 'traced', { ...onWall, variant: 3 }),

    // Yellow Hallway and its stairs.
    item('yellow-extinguisher', 'yellowHall', 'extinguisher', 'Dark mark on the south wall', facing(966.6, 564, 969.4, 566.6, 'N'), .65, 'low'),
    item('yellow-lamp', 'yellowHall', 'wallLamp', 'Wall light (dressing)', facing(977, 565.6, 981, 567, 'N'), 1.8, 'low', { ...onWall, variant: 1 }),
    item('yellow-post-a', 'yellowLanding', 'floorLamp', 'Round light on the landing', facing(1008.6, 575.6, 1011.8, 578.8, 'S'), 1.3, 'traced', { variant: 2 }),
    item('yellow-post-b', 'yellowStairs', 'floorLamp', 'Round light by the stairs', facing(1027.4, 575.6, 1030.6, 578.8, 'S'), 1.3, 'traced', { variant: 2 }),

    // South yard: three dark boxes, broken ground and blue gear.
    item('yard-container-a', 'southYard', 'cargo', 'Dark container', angled(936, 644.5, .84, -.54, 29, 14.5), 2.2, 'inferred', { variant: 1 }),
    item('yard-container-b', 'southYard', 'cargo', 'Dark container', angled(939.2, 670.8, .6, -.8, 28, 14), 2.2, 'inferred', { variant: 1 }),
    item('yard-container-c', 'southYard', 'cargo', 'Dark container', angled(963, 678, .3, -.95, 27.5, 14), 2.2, 'inferred', { variant: 1 }),
    item('yard-rubble-west', 'southYard', 'rubble', 'Broken rock', angled(911, 645.5, .7, .7, 27, 7), .45, 'traced'),
    item('yard-rubble-east', 'southYard', 'rubble', 'Broken rock', angled(972.5, 646.5, .2, -1, 20, 6), .45, 'traced'),
    item('yard-blue-case', 'southYard', 'cargo', 'Blue box', facing(974.8, 606.6, 981.8, 613.6, 'W'), 1.1, 'traced', { variant: 0 }),
    item('yard-drum-north', 'southYard', 'barrel', 'Small blue item', facing(978.4, 740.4, 982.4, 744.6, 'S'), .95, 'inferred', { variant: 0 }),
    item('yard-drum-south', 'southDeck', 'barrel', 'Small blue item', facing(966.4, 800.4, 970.6, 804.6, 'S'), .95, 'inferred', { variant: 0 }),

    // North terrace.
    item('terrace-containers', 'northTerrace', 'cargo', 'Blue boxes against the rock', facing(955.6, 245.5, 981.8, 261.5, 'W'), 1.6, 'traced', { variant: 0 }),
    item('terrace-boulder', 'northTerrace', 'rubble', 'Boulder on the bare ground', facing(952, 302, 978, 321, 'E'), 1.3, 'traced', { variant: 1 }),
  ],
  textiles: [
    textile('lift-strip-a', 'liftRoom', 'plain', 'Pale floor strip', box(791, 470.7, 814, 472.9), 'traced', '#c9d0d5'),
    textile('lift-strip-b', 'liftRoom', 'plain', 'Pale floor strip', box(791, 479.8, 814, 481.3), 'traced', '#c9d0d5'),
    textile('bunks-rug-north', 'bunks', 'plain', 'Brown floor panel', box(1034, 443, 1048, 460), 'traced', '#6e6051'),
    textile('bunks-rug-south', 'bunks', 'plain', 'Brown floor panel', box(1031, 461, 1048, 473.5), 'traced', '#6e6051'),
    textile('medical-bay-mat', 'medical', 'plain', 'Brown floor in the side bay', box(941.5, 497, 956, 515), 'traced', '#6d645a'),
    textile('vent-grate-west', 'droneVent', 'plain', 'Vent cover', box(962.5, 571, 969.5, 586), 'inferred', '#4a555d'),
    textile('yard-grate-west', 'southYard', 'plain', 'Floor grate', box(928, 713, 937, 753), 'traced', '#3c454d'),
    textile('yard-grate-east', 'southYard', 'plain', 'Floor grate', box(954, 713, 963, 753), 'traced', '#3c454d'),
    textile('terrace-soil', 'northTerrace', 'plain', 'Bare ground around the boulder',
      [[945, 298], [952, 295], [974, 294], [983, 302], [994, 304], [978, 328], [970, 340], [960, 339.5], [951, 326], [950, 316], [945, 309]], 'traced', '#56544a'),
  ],
  lights: [
    pool(832, 423, WHITE, .9, 3), pool(832, 451, WHITE, .9, 3), pool(858, 443, WHITE, .9, 3), pool(884, 443, WHITE, .8, 3),
    pool(894, 420, COOL, .8, 4), pool(856, 472, WHITE, 1, 5), pool(888, 490, WHITE, 1, 5), pool(874, 510, WHITE, .9, 4),
    pool(833, 474, WARM, 1, 4), pool(832, 500, COOL, .8, 4), pool(822, 540, COOL, .9, 5), pool(870, 529, '#dfe6ff', 1.2, 6),
    pool(893, 552, WHITE, .9, 4), pool(921, 484, WHITE, .9, 4), pool(948, 505, WARM, .8, 4), pool(920, 459, COOL, .8, 4),
    pool(922, 515, COOL, 1, 5), pool(940, 545, WHITE, 1, 5), pool(975, 525, COOL, 1, 5), pool(1003, 518, COOL, .8, 4),
    pool(975, 448, WHITE, 1, 5), pool(995, 485, COOL, .9, 5), pool(1028, 457, WARM, 1.1, 5), pool(1045, 486, WARM, .8, 4),
    pool(960, 409, TEAL, .6, 4), pool(997, 424, WHITE, .8, 4), pool(1030, 409, TEAL, .6, 4), pool(951, 447, TEAL, .5, 3),
    pool(988, 392, WHITE, .8, 4), pool(980, 558, '#f0f3b0', .9, 4), pool(1000, 580, '#f0f3b0', .8, 4), pool(1029, 565, COOL, .7, 5),
    pool(933, 582, COOL, .8, 4), pool(975, 580, COOL, .7, 4), pool(935, 625, WARM, .9, 9), pool(950, 700, COOL, .8, 9),
    pool(948, 805, COOL, .7, 6), pool(920, 250, COOL, .8, 9), pool(940, 310, COOL, .7, 9),
  ],
  stairwells: STAIRS_1F,
  voids: [
    // Down to the basement's east store: its outline and corner marks show through.
    box(905, 421, 939, 449),
    // Hole over the lower stair: one saved player falls through it.
    box(859.5, 569, 880.5, 582.5),
  ],
  phantomWalls: [],
  // The thin green line is the Yellow Hallway's floor trim, not a fixture.
  suppress: ['green-linear-fixture'],
};
