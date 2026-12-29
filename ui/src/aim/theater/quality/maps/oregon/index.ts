/**
 * Detailed scene pack for Oregon: basement, ground floor, dorm floor and tower gallery on
 * their own official sheets. Decoration only. See docs/research/maps/OREGON_PLACEMENT.md.
 */
import type { ScenePack } from '../../pack.ts';
import { boxHeater, coveredPew, kitchenIsland, lectern, pew, stageDeck, towerFlight, wallRail, wellBeam } from './builders-hall.ts';
import { bunkBed, chestFreezer, dryingRack, foldingTable, jerrycans, kidBed, litter, lumber, oldMattress, rifleCase, schoolBus,
  slatCrate, washers, weaponBench, weaponRack } from './builders-rooms.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { floor3 } from './floor3.ts';
import { floorB } from './floor-b.ts';

const pack: ScenePack = {
  map: 'oregon',
  builders: {
    boxHeater, coveredPew, kitchenIsland, lectern, pew, stageDeck, towerFlight, wallRail, wellBeam,
    bunkBed, chestFreezer, dryingRack, foldingTable, jerrycans, kidBed, litter, lumber, oldMattress, rifleCase, schoolBus,
    slatCrate, washers, weaponBench, weaponRack,
  },
  floors: [floorB, floor1, floor2, floor3],
};

export default pack;
