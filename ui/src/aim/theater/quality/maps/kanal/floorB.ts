/** Kanal B: the service tunnel under the west building, sheet 1. */
import type { FloorPack } from '../../pack.ts';
import { box, facing, item, onWall, pool, rooms, textile, WARM } from './shared.ts';

export const floorB: FloorPack = {
  source: { floor: 'B', sheet: 1, image: '/blueprints/kanal-1.jpg', size: [1600, 900], sha256: '3ccd40bc22238357dabf5d0bb2483242b6891f235aadea37c1ee3f7b91516f76' },
  ...rooms({
    tunnel: {
      outline: [[893, 426], [903, 426], [903, 498], [915, 508], [935, 508], [935, 513], [949, 513], [949, 528], [893, 528]],
      floor: ['concrete', .75, '#6f665c'], wall: ['block', '#8d8578'],
    },
  }),
  props: [
    item('tunnel-pipes-north', 'tunnel', 'pipeRun', 'Pipes along the tunnel wall', facing(893, 432, 895, 468, 'E'), 1.9, 'inferred', { ...onWall }),
    item('tunnel-pipes-south', 'tunnel', 'pipeRun', 'Pipes along the tunnel wall', facing(893, 472, 895, 508, 'E'), 1.9, 'inferred', { ...onWall, variant: 1 }),
    item('tunnel-rack', 'tunnel', 'floorPipe', 'Ladder-like pipe bank along the south wall', facing(899, 521.5, 930, 526.5, 'N'), .4, 'inferred'),
    item('tunnel-drum-a', 'tunnel', 'barrel', 'Red drum at the east end', facing(938, 517, 942.5, 521.5, 'N'), .95, 'inferred', { variant: 2 }),
    item('tunnel-drum-b', 'tunnel', 'barrel', 'Red drum at the east end', facing(942.5, 521.5, 947, 526, 'N'), .95, 'inferred', { variant: 2 }),
    item('tunnel-lamp-north', 'tunnel', 'wallLamp', 'Caged lamp', facing(901.5, 446, 903, 448, 'W'), 2.2, 'low', { ...onWall, variant: 1 }),
    item('tunnel-lamp-south', 'tunnel', 'wallLamp', 'Emergency light', facing(915, 527, 917, 528.6, 'N'), 2.2, 'low', { ...onWall, variant: 3 }),
  ],
  textiles: [
    textile('tunnel-mat', 'tunnel', 'rubber', 'Dark walkway', box(895.5, 430, 901.5, 500), 'low', '#3a3733'),
  ],
  lights: [
    pool(898, 440, WARM, 1, 4), pool(898, 468, WARM, .9, 4), pool(900, 500, WARM, 1, 4), pool(920, 520, WARM, 1, 4), pool(942, 520, WARM, .8, 3),
  ],
  stains: [{ at: [898, 485], radius: [4, 9], strength: .4 }, { at: [920, 518], radius: [8, 5], strength: .35 }],
  stairwells: [],
  phantomWalls: [],
  floorScale: 1.03,
};
