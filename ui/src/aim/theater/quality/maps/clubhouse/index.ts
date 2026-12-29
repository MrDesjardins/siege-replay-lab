/** Clubhouse Detailed pack. See docs/research/maps/CLUBHOUSE_PLACEMENT.md. */
import type { ScenePack } from '../../pack.ts';
import { appliance, boilerShelf, bottleShelf, clubTable, clutterShelf, sheetedTable, trunk } from './builders-den.ts';
import { armsBench, blueCrate, caseRack, caseStack, drawerBank, drillBench, extinguisher, gunBench, gunCabinet, gunWall,
  planks, upperCabinets } from './builders-armory.ts';
import { chairStack, clubBar, floorGrate, kitchenIsland, poleStage, purpleSofa, redChair, stageCounter,
  toiletStall } from './builders-ground.ts';
import { cashStack, cctvDesk, guardRail, redRack, weights } from './builders-upper.ts';
import { banner, dartboard, jerryCans, mural, neonBar, neonClub, speaker, toolBoard, tyres } from './builders-wall.ts';
import { buckets, cashCage, clothesHeap,
  countingBench, debris, ladder, lumber, messyBed, mirror, moneyPallet, reelMachine, showerFitting, studs, towelRail, trestle,
  wallBand, weightBench, weightRack, workLight } from './builders-loft.ts';
import { floorB } from './floor-b.ts';
import { floor1f } from './floor-1f.ts';
import { floor2f } from './floor-2f.ts';

const pack: ScenePack = {
  map: 'clubhouse',
  builders: {
    appliance, armsBench, blueCrate, boilerShelf, bottleShelf, caseRack, caseStack, chairStack, clubBar, clubTable, clutterShelf,
    drawerBank, drillBench, extinguisher, floorGrate, gunBench, gunCabinet, gunWall, kitchenIsland, planks, poleStage, purpleSofa,
    redChair, sheetedTable, stageCounter, toiletStall, trunk, upperCabinets,
    cashStack, cctvDesk, guardRail, redRack, weights,
    buckets, cashCage, clothesHeap,
    countingBench, debris, ladder, lumber, messyBed, mirror, moneyPallet, reelMachine, showerFitting, studs, towelRail, trestle,
    wallBand, weightBench, weightRack, workLight,
    banner, dartboard, jerryCans, mural, neonBar, neonClub, speaker, toolBoard, tyres,
  },
  floors: [floorB, floor1f, floor2f],
};
export default pack;
