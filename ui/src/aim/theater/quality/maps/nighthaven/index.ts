/** Nighthaven Labs for Detailed: decoration only, see docs/research/maps/NIGHTHAVEN_PLACEMENT.md. */
import type { ScenePack } from '../../pack.ts';
import {
  animusBed, blueCase, blueConsole, blueMachine, cables, cryoUnit, curvedCounter, daybed, exoPod, labBench, labRail, loungeSeat,
  meetingTable, oliveModules, orangeTop, pillarBox, planter, robotArm, screenBank, serverConsole, slatBench, testTank, whiteCase, yTable,
  lightCounter, labCounter, techCabinet, lowConsole, wallTerminal, litCrate, trayStack, applianceUnit, switchPanel,
  wallVent, studRail, prepCounter, whiteCylinder, hardCases, hazardSign,
} from './builders.ts';
import { BASEMENT } from './b.ts';
import { FIRST } from './f1.ts';
import { SECOND } from './f2.ts';

const pack: ScenePack = {
  map: 'nighthaven',
  builders: {
    planter, curvedCounter, daybed, yTable, cables, loungeSeat, blueCase, oliveModules, blueMachine, orangeTop,
    screenBank, serverConsole, blueConsole, meetingTable,
    testTank, labBench, cryoUnit, robotArm, exoPod, labRail, animusBed, pillarBox, whiteCase, slatBench,
    lightCounter, labCounter, techCabinet, lowConsole, wallTerminal, litCrate, trayStack, applianceUnit, switchPanel,
    wallVent, studRail, prepCounter, whiteCylinder, hardCases, hazardSign,
  },
  floors: [BASEMENT, FIRST, SECOND],
};

export default pack;
