/**
 * Oregon 3F, traced on the 1600x900 sheet 4: the tower gallery around an open centre. The
 * sheet shows almost nothing here (the red bands are the line-of-sight marking), so the
 * floor stays bare apart from the tie beam.
 */
import type { FloorPack } from '../../pack.ts';
import { GREEN, NEUTRAL, box, facing, item, pool, region } from './shared.ts';

const rooms: FloorPack['rooms'] = {
  galleryNorth: box(879, 207, 997, 230),
  gallerySouth: box(879, 288, 997, 313),
  galleryWest: box(879, 230, 888, 288),
  galleryEast: box(960, 230, 997, 288),
};

export const floor3: FloorPack = {
  source: { floor: '3F', sheet: 4, image: '/blueprints/oregon-4.jpg', size: [1600, 900],
    sha256: 'bd3c976977d85dce8069f20abbbb21376dc37d9db22902b4f79a5a56b95babb7' },
  rooms,
  regions: [
    region('galleryNorth', 'wood', .55, '#70503a', box(877, 205, 999, 230)),
    region('gallerySouth', 'wood', .55, '#70503a', box(877, 288, 999, 315)),
    region('galleryWest', 'wood', .55, '#70503a', box(877, 230, 890, 288)),
    region('galleryEast', 'wood', .55, '#70503a', box(958, 230, 999, 288)),
  ],
  walls: ['galleryNorth', 'gallerySouth', 'galleryWest', 'galleryEast'].map(room => ({ room, finish: 'plank' as const, tint: '#8a4a38' })),
  stains: [{ at: [975, 260], radius: [10, 30], strength: .3 }],
  props: [
    item('well-beam', 'galleryEast', 'wellBeam', 'Tie beam across the open centre', facing(890, 258, 957, 264, 'N'), .22, 'traced',
      { replaces: ['north-lip'] }),
  ],
  textiles: [],
  lights: [pool(923, 218, NEUTRAL, 1.3, 4.5), pool(978, 260, NEUTRAL, 1.3, 4.5), pool(920, 300, GREEN, 1.2, 4.5),
    pool(884, 260, NEUTRAL, 1, 3)],
  stairwells: [],
  phantomWalls: [],
  voids: [box(890, 230, 958, 288)],
};
