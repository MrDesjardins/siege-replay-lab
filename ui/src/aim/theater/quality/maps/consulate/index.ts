/**
 * Detailed scene pack for Consulate: B, 1F and 2F on their own official sheets.
 * Decoration only. See docs/research/maps/CONSULATE_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { basement } from './basement.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { loungeKerb, planter, queueRope, tellerCounter } from './ground.ts';
import { cableBench, coffeeStation, lumberStack, screenPanel, servingCounter } from './service.ts';
import { curvedStair } from './spiral.ts';
import { boardTable, copier, squarePillar } from './upper.ts';

const pack: ScenePack = {
  map: 'consulate',
  builders: {
    servingCounter, screenPanel, coffeeStation, lumberStack, cableBench, planter, tellerCounter, queueRope, loungeKerb, boardTable, copier, squarePillar, curvedStair,
  },
  floors: [basement, floor1, floor2],
};

export default pack;
