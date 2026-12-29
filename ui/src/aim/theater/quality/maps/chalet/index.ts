/**
 * Detailed scene pack for Chalet: B, 1F and 2F. See
 * docs/research/CHALET_BASEMENT_PLACEMENT.md (B) and docs/research/maps/CHALET_PLACEMENT.md (1F, 2F).
 */
import type { ScenePack } from '../../pack.ts';
import { car } from '../../props/car.ts';
import { boat } from './boat.ts';
import { snowmobile } from './snowmobile.ts';
import { armchair, crockery, hangingLamp, lantern, radiator, redBench, sideboard, sinkUnit, tastingTable, wallTrim, wallVent, wineRack } from '../../props/cellar.ts';
import { clutter, garageSink, greenBench, greenChest, hardCase, hoseReel, jerryCan, paintCans, pipeRun, pots, redTable, smallCabinet,
  toolChest, viseStand, wallFrame, wallShelf, workbench } from '../../props/garage.ts';
import { barrel, boxStack, cardboard, crates, drawerChest, drawerPile, drum, extinguisher, greyBench, ledCase, openShelving, wallLamp, wallPipe,
  woodBench } from '../../props/storage.ts';
import { floor1 } from './floor-1f.ts';
import { floor2 } from './floor-2f.ts';
import { floorB } from './floor-b.ts';
import { LODGE_BUILDERS } from './lodge.ts';

const pack: ScenePack = {
  map: 'chalet',
  // Keys that would repeat a common kind carry a map prefix.
  builders: {
    chaletCar: car, snowmobile, boat, wineRack, tastingTable, sinkUnit, sideboard, chaletArmchair: armchair, chaletRadiator: radiator,
    lantern, hangingLamp, crockery, redBench, wallTrim, wallVent, greenBench, garageSink, greenChest, jerryCan, wallShelf, wallFrame,
    chaletWorkbench: workbench, chaletToolChest: toolChest, viseStand, smallCabinet, hardCase, chaletPipeRun: pipeRun, clutter,
    paintCans, pots, hoseReel, redTable, woodBench, greyBench, drum, ledCase, drawerPile, drawerChest, chaletShelving: openShelving,
    chaletBoxStack: boxStack, cardboard, crates, chaletBarrel: barrel, chaletWallLamp: wallLamp, extinguisher, wallPipe,
    ...LODGE_BUILDERS,
  },
  floors: [floorB, floor1, floor2],
};

export default pack;
