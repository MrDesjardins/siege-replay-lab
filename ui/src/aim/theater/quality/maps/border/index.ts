/**
 * Detailed scene pack for Border: 1F with the checkpoint forecourt, and 2F.
 * Decoration only. See docs/research/maps/BORDER_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import {
  baggageScanner, cellBars, cellBench, detectorArch, floorCables, inspectionDesk, litter, passportCounter, seatRow, stallDoor,
  stripedBarrier, suitcases,
} from './checkpoint.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { armoredCarrier, boxTruck, coach, columnRow, container, palmTree, pickup, sedan, wireFence } from './outside.ts';
import { airHandler, hoseCoil, rifleRack, securityConsole, truss, wallWindow } from './station.ts';

const pack: ScenePack = {
  map: 'border',
  builders: {
    baggageScanner, detectorArch, stripedBarrier, passportCounter, seatRow, floorCables, litter, suitcases, cellBars, cellBench,
    inspectionDesk, stallDoor,
    securityConsole, rifleRack, truss, airHandler, hoseCoil, wallWindow,
    sedan, pickup, boxTruck, coach, armoredCarrier, container, palmTree, wireFence, columnRow,
  },
  floors: [floor1, floor2],
};

export default pack;
