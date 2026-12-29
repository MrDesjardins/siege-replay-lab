/**
 * Detailed scene pack for Bank: B, 1F and 2F on their own official sheets.
 * Decoration only. See docs/research/maps/BANK_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { floorB } from './floorB.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { atmRow, cabRail, curvedStairTrim, fallenTimber, lobbyColumn, medallion, paperScatter, planter, squarePier, tellerCounter } from './hall.ts';
import { archiveRack, boardTable, cubicle, flatSteps, janitorCart, sortingTable, switchboard, tellerDesk, whiteBlock, whiteDesk } from './office.ts';
import { boxTruck, depositWall, garageColumn, gateArm, goldRack, goldScatter, goldStack, liftGuides, pipeMouth, rubble, vaultDoor,
  vaultTable, yellowBarrier } from './vault.ts';

const pack: ScenePack = {
  map: 'bank',
  builders: {
    lobbyColumn, squarePier, atmRow, planter, paperScatter, fallenTimber, tellerCounter, cabRail, curvedStairTrim,
    cubicle, archiveRack, sortingTable, tellerDesk, whiteBlock, switchboard, flatSteps,
    depositWall, vaultDoor, vaultTable, goldRack, goldStack, goldScatter, boxTruck, garageColumn, yellowBarrier, gateArm,
    rubble, pipeMouth, liftGuides, medallion, boardTable, whiteDesk, janitorCart,
  },
  floors: [floorB, floor1, floor2],
};

export default pack;
