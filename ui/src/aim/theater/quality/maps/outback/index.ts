/**
 * Detailed scene pack for Outback: 1F and 2F on their own official sheets. Decoration only.
 * See docs/research/maps/OUTBACK_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { dinerBooth, danceFloor, djDeck, kitchenIsland, litCounter, receptionCounter } from './diner.ts';
import { mechanicalBull, shark, terrarium } from './displays.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { quiltBed, cardTable, compressor, dartboard, dormBunk, gasTanks, lanternStand, partsRack, rallyCar, showerStalls,
  washIsland } from './workshop.ts';

const pack: ScenePack = {
  map: 'outback',
  builders: {
    shark, mechanicalBull, terrarium, rallyCar, compressor, dinerBooth, receptionCounter, kitchenIsland, litCounter,
    danceFloor, djDeck, washIsland, showerStalls, dormBunk, gasTanks, lanternStand, partsRack, cardTable, dartboard, quiltBed,
  },
  floors: [floor1, floor2],
};

export default pack;
