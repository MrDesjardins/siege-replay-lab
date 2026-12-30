/**
 * Detailed scene pack for Villa. Decoration only.
 * See docs/research/maps/VILLA_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { artCrate, bottleRack, caskRack, tastingTable, timberFrame, trailer, vaultWall } from './builders-cellar.ts';
import { backBar, canopyBed, clothesRail, horseshoeBar, paperPile, planeParts, planeWing, pokerTable, propeller,
  telescope } from './builders-collection.ts';
import { bootBench, diningTable, drapedStatue, easel, globeStand, kitchenIsland, linenCounter, litVitrine, medallion,
  vaseStand } from './builders-house.ts';
import { floorB } from './floor-b.ts';
import { floor1 } from './floor-1f.ts';
import { floor2 } from './floor-2f.ts';

const pack: ScenePack = {
  map: 'villa',
  builders: {
    artCrate, bottleRack, caskRack, tastingTable, timberFrame, trailer, vaultWall,
    bootBench, diningTable, drapedStatue, easel, globeStand, kitchenIsland, linenCounter, litVitrine, medallion,
    vaseStand,
    backBar, canopyBed, clothesRail, horseshoeBar, paperPile, planeParts, planeWing, pokerTable, propeller, telescope,
  },
  floors: [floorB, floor1, floor2],
};

export default pack;
