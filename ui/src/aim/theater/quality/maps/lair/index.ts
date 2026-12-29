/**
 * Detailed scene pack for Lair: B, 1F and 2F on their own official sheets.
 * Decoration only. See docs/research/maps/LAIR_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { canisters, filterTank, fumeHood, labBench, medScreen, recliner, toxinRig } from './builders-lab.ts';
import { console_, extinguisher, hazardBeam, holoTable, pillar, switchgear, weaponRack, weaponTable } from './builders-ops.ts';
import { cargo, dockLight, machinePit, rib, rocket, rocketUpright, rubble, yellowDrums } from './builders-yard.ts';
import { floor1 } from './floor-1f.ts';
import { floor2 } from './floor-2f.ts';
import { floorB } from './floor-b.ts';

const pack: ScenePack = {
  map: 'lair',
  builders: {
    canisters, filterTank, fumeHood, labBench, medScreen, recliner, toxinRig,
    console: console_, extinguisher, hazardBeam, holoTable, pillar, switchgear, weaponRack, weaponTable,
    cargo, dockLight, machinePit, rib, rocket, rocketUpright, rubble, yellowDrums,
  },
  floors: [floorB, floor1, floor2],
};

export default pack;
