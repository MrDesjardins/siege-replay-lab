/**
 * Detailed scene pack for Fortress. Decoration only.
 * See docs/research/maps/FORTRESS_PLACEMENT.md for sources and limits.
 */
import type { ScenePack } from '../../pack.ts';
import { armsDisplay, commandDesk, dome, horseshoeArch, mapTable, parapet, towerStair } from './builders-garrison.ts';
import { banquetTable, brassLantern, divan, drumSet, hearth, jarCluster, messTable, planterBed, teaTable, towelRail, workBlock } from './builders-house.ts';
import { bathPlatform, courtFountain, hammamSlab, lifted, tiledBench, wallBasin, washTrough } from './builders-water.ts';
import { floor1 } from './floor-1f.ts';
import { floor2 } from './floor-2f.ts';

const pack: ScenePack = {
  map: 'fortress',
  builders: {
    courtFountain, hammamSlab, tiledBench, wallBasin, washTrough, bathPlatform,
    raisedBasin: lifted(wallBasin), raisedJars: lifted(jarCluster),
    banquetTable, brassLantern, divan, drumSet, hearth, jarCluster, messTable, planterBed, teaTable, towelRail, workBlock,
    armsDisplay, commandDesk, dome, horseshoeArch, mapTable, parapet, towerStair,
  },
  floors: [floor1, floor2],
};

export default pack;
