/**
 * Detailed scene pack for Kanal: B, B1, 1F and 2F on their own official sheets. File and
 * stair-constant names floor1/floor2/floor3 and STAIRS_1F/2F predate the rename of sheets 2-4.
 * Decoration only. See docs/research/maps/KANAL_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { acUnit, antennaStand, briefingTable, chartTable, consoleBank, floorGlobe, lifeRing, lumberStack, monitorWall,
  printStation, projectionScreen, projectorTable, radarConsole, satDish, shipModel } from './builders-ops.ts';
import { floorPipe, gearBench, kayakRack, pressureTank, tankRack, ventDuct, wetsuitRack } from './builders-water.ts';
import { floorB } from './floorB.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { floor3 } from './floor3.ts';

const pack: ScenePack = {
  map: 'kanal',
  builders: {
    kayakRack, tankRack, gearBench, wetsuitRack, pressureTank, floorPipe, ventDuct, briefingTable, chartTable, radarConsole,
    consoleBank, monitorWall, shipModel, floorGlobe, projectorTable, projectionScreen, lifeRing, printStation, antennaStand,
    lumberStack, acUnit, satDish,
  },
  floors: [floorB, floor1, floor2, floor3],
};

export default pack;
