/**
 * Detailed scene pack for Kafe Dostoyevsky: 1F, 2F and 3F on their own official sheets.
 * Decoration only. See docs/research/maps/KAFE_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { floor3 } from './floor3.ts';
import { bakeryCounter, breadRack, breadTable, deckOven, flourSacks, kitchenCart, kitchenRange, potRail, produceCrates,
  steelIsland } from './kitchen.ts';
import { backBar, banquette, banquetTable, cafeTable, chandelier, coatRack, cornerSofa, curvedBar, curvedSofa, humidor, pillar,
  quarterStage, readingTable, receptionDesk } from './lounge.ts';
import { oreDisplay, trainPlatform, trainTable, washer } from './museum.ts';

const pack: ScenePack = {
  map: 'kafe',
  builders: {
    kitchenRange, deckOven, breadRack, bakeryCounter, breadTable, flourSacks, produceCrates, kitchenCart, potRail,
    banquette, cafeTable, curvedBar, backBar, receptionDesk, coatRack, chandelier, cornerSofa, humidor, quarterStage,
    banquetTable, readingTable, oreDisplay, trainTable, trainPlatform, washer, steelIsland, curvedSofa, pillar,
  },
  floors: [floor1, floor2, floor3],
};

export default pack;
