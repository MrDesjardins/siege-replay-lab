/**
 * Detailed scene pack for Coastline: 1F (with the courtyard) and 2F on their own official sheets.
 * Decoration only. See docs/research/maps/COASTLINE_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { barCorner, bottleShelf, lBooth, neonStrip, partition, timberBar } from './bar.ts';
import { globe, ledge, palm, stall } from './court.ts';
import { curtain, skirting } from './dressing.ts';
import { floor1 } from './floor1.ts';
import { floor2 } from './floor2.ts';
import { cueRack, daybed, hookahSet, ottoman, roundSofa, towelRail, trunk, tubChair } from './lounge.ts';

const pack: ScenePack = {
  map: 'coastline',
  builders: {
    lBooth, partition, neonStrip, barCorner, bottleShelf, hookahSet, roundSofa, ottoman, tubChair, daybed, trunk,
    cueRack, towelRail, palm, stall, ledge, globe, timberBar, curtain, skirting,
  },
  floors: [floor1, floor2],
};

export default pack;
