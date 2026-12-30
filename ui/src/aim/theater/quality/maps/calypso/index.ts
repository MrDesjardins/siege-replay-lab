/** Calypso Casino: basement, ground floor and top floor. */
import type { ScenePack } from '../../pack.ts';
import { blackjackTable, oddsBoard, pokerTable, rouletteTable, slotMachine } from './builders-gaming.ts';
import { barColumn, coatRack, consoleIsland, depositWall, halfRoundBar, kiosk, litter, moneyTable, monitorWall, stairFlight,
  wallRack, wineRack } from './builders-house.ts';
import { floor1 } from './floor-1f.ts';
import { floor2 } from './floor-2f.ts';
import { floorB } from './floor-b.ts';

const pack: ScenePack = {
  map: 'calypso',
  builders: { rouletteTable, blackjackTable, pokerTable, slotMachine, oddsBoard, stairFlight, wineRack, barColumn,
    halfRoundBar, moneyTable, depositWall, monitorWall, consoleIsland, wallRack, coatRack, kiosk, litter },
  floors: [floorB, floor1, floor2],
};

export default pack;
