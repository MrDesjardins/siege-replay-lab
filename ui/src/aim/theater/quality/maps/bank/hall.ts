/**
 * Banking hall models: marble columns, cash machines, planters, the curved teller counter,
 * scattered paper and fallen timber. Local frame: +X front, +Y left, +Z up, origin on the
 * floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3 } from '../../props/kit.ts';
import { CURVE_HEIGHTS } from './stairs.ts';

const MARBLE = '#dcd6c8', MARBLE_DARK = '#a49b8a', WOOD = '#5c3a22', WOOD_LIGHT = '#8a5e37', BRASS = '#b99248',
  STEEL = '#8f989f', NAVY = '#26333f', IRON = '#222428';

const leafGeometry = () => new THREE.IcosahedronGeometry(.5, 0);
const slipGeometry = () => new THREE.BoxGeometry(1, 1, 1);

/** Round marble column, cut at the model's height, with a darker cap so it reads from above. */
export const lobbyColumn: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2;
  prop.lathe('paint', MARBLE_DARK, [0, 0, 0], [[0, 0], [r, 0], [r, .12], [r * .86, .18], [0, .18]], 20);
  prop.lathe('paint', MARBLE, [0, 0, .17], [[0, 0], [r * .8, 0], [r * .74, H - .4], [r * .9, H - .3], [0, H - .3]], 20);
  prop.lathe('paint', MARBLE_DARK, [0, 0, H - .14], [[0, 0], [r * .94, 0], [r * .94, .09], [0, .09]], 20);
  prop.lathe('paint', MARBLE, [0, 0, H - .06], [[0, 0], [r * .66, 0], [r * .66, .06], [0, .06]], 20);
};

/** Square marble pier. The shared square column carries hazard stripes, which a bank hall has not. */
export const squarePier: Builder = (prop, { L, W, H }) => {
  const slab = (color: string, inset: number, z0: number, z1: number) =>
    prop.box('paint', color, [0, 0, (z0 + z1) / 2], [L - inset, W - inset, z1 - z0], .015);
  slab(MARBLE_DARK, 0, 0, .16);
  slab(MARBLE, .1, .16, H - .16);
  slab(MARBLE_DARK, 0, H - .16, H - .06);
  slab(MARBLE, .16, H - .06, H);
};

/** A bank of cash machines side by side, screens and keypads facing +X. */
export const atmRow: Builder = (prop, { L, W, H }) => {
  const n = Math.max(1, Math.round(W / .72)), bay = W / n;
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + (i + .5) * bay, w = bay - .04;
    prop.box('metal', NAVY, [-.03, y, (H - .14) / 2], [L - .06, w, H - .14], .03);
    prop.box('metal', STEEL, [-.03, y, H - .09], [L - .06, w, .1], .03);
    prop.box('glow', '#2f6fc4', [L / 2 - .075, y, H - .09], [.02, w * .86, .07], .004);
    prop.box('metal', IRON, [L / 2 - .07, y, H - .34], [.03, w * .78, .32], .008);
    prop.box('glow', i % 2 ? '#8fd0f0' : '#b9e3f5', [L / 2 - .05, y, H - .34], [.012, w * .62, .24], .003);
    // Keypad shelf, proud of the case, with the card and cash slots under it.
    prop.box('metal', STEEL, [L / 2 - .08, y, H - .6], [.16, w * .86, .06], .012, 0, .22);
    for (let k = 0; k < 9; k++) {
      prop.box('matte', IRON, [L / 2 - .1 + (k % 3) * .035, y - .05 + Math.floor(k / 3) * .05, H - .565 - (k % 3) * .008],
        [.025, .035, .012], .003, 0, .22);
    }
    prop.box('glow', '#57c98a', [L / 2 - .045, y + w * .26, H - .74], [.02, w * .28, .03], .004);
    prop.box('matte', IRON, [L / 2 - .045, y - w * .2, H - .82], [.02, w * .4, .025], .004);
  }
};

/** A stone trough full of clipped shrub; the long side is the width. */
export const planter: Builder = (prop, { L, W, H }) => {
  const rim = Math.min(.4, H * .45);
  prop.box('matte', '#8d8272', [0, 0, rim / 2], [L, W, rim], .03);
  prop.box('matte', '#2d2419', [0, 0, rim + .006], [L - .08, W - .08, .012], .002);
  const across = Math.max(1, Math.round((L - .12) / .2)), along = Math.max(1, Math.round((W - .12) / .2));
  const tones = ['#4f6a2e', '#647d34', '#3d5526', '#758b3a'];
  for (let i = 0; i < across; i++) for (let j = 0; j < along; j++) {
    const seed = i * 41 + j, size = Math.min(.3, (L - .04) / across * 1.35, (W - .04) / along * 1.35);
    prop.instance('bank-leaf', leafGeometry, 'matte', tones[Math.floor(noise(seed, 2) * tones.length)],
      matrix(-L / 2 + .06 + (i + .5) * (L - .12) / across, -W / 2 + .06 + (j + .5) * (W - .12) / along,
        rim + (H - rim) * (.3 + noise(seed, 5) * .25), noise(seed, 3) * 6, noise(seed, 4) * 2, 0,
        [size, size, (H - rim) * (.7 + noise(seed, 6) * .3)]));
  }
};

/** Loose paper over the footprint. variant 0: forms and folders; 1: banknotes; 2: rubble. */
export const paperScatter: Builder = (prop, { L, W, variant }) => {
  const kind = variant % 3;
  const tones = [['#c9c4b4', '#b9b3a2', '#7d9aa8', '#a8524a', '#b6a478', '#d2cdbf'], ['#a9c4a4', '#93b394', '#c3d4bc', '#e4e0d2'],
    ['#8d867a', '#a8a194', '#6f685e', '#c4bdae']][kind];
  const count = Math.min(70, Math.max(8, Math.round(L * W * (kind === 2 ? 14 : 13))));
  const [sx, sy, sz] = kind === 1 ? [.17, .08, .006] : kind === 2 ? [.11, .09, .05] : [.17, .12, .006];
  for (let i = 0; i < count; i++) {
    // Denser towards the middle, so a scatter does not read as a rectangle.
    const u = (noise(i, 1, L) + noise(i, 2, W)) / 2 - .5, v = (noise(i, 3, W) + noise(i, 4, L)) / 2 - .5;
    prop.instance('bank-slip', slipGeometry, 'matte', tones[Math.floor(noise(i, 7) * tones.length)],
      matrix(u * (L - sx * 1.5), v * (W - sx * 1.5), sz / 2 + noise(i, 8) * .012, noise(i, 9) * 6.3, 0, 0,
        [sx * (.6 + noise(i, 5) * .6), sy * (.6 + noise(i, 6) * .6), sz]));
  }
};

/** Fallen boards lying crossways in the footprint. */
export const fallenTimber: Builder = (prop, { L, W, H }) => {
  const tones = ['#b08a58', '#96724a', '#c39d68'];
  for (let i = 0; i < 3; i++) {
    const tilt = (noise(i, 11) - .5) * .25, z = .04 + i * Math.max(0, H - .1) / 3;
    prop.box('wood', tones[i], [(i - 1) * L * .24, (noise(i, 12) - .5) * W * .1, z], [L * .24, W * .86, .07], .012, tilt);
    for (const y of [-.3, .3]) prop.box('wood', '#5e452c', [(i - 1) * L * .24, y * W, z + .04], [L * .2, .05, .012], .003, tilt);
  }
};

/**
 * One chord of the teller counter. +X is the customer side: a wooden front under a marble
 * top, brass-framed screen posts, and drawers, keyboards and trays on the staff side.
 */
export const tellerCounter: Builder = (prop, { L, W, H }) => {
  const top = Math.min(1.05, H - .02);
  prop.box('wood', WOOD, [L * .2, 0, (top - .08) / 2], [L * .5, W, top - .08], .02);
  prop.box('wood', WOOD_LIGHT, [L / 2 - .02, 0, .08], [.04, W, .12], .006);
  prop.box('paint', MARBLE, [0, 0, top - .03], [L, W, .06], .014);
  const bays = Math.max(1, Math.round(W / .85)), bay = W / bays;
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * bay;
    prop.box('wood', WOOD_LIGHT, [L / 2 - .045, y, top * .48], [.02, bay - .16, top * .58], .008);
    prop.box('wood', '#3c2414', [-L * .22, y, top - .26], [L * .3, bay - .12, .28], .01);
    prop.box('metal', IRON, [-L * .2, y - bay * .14, top + .02], [.14, bay * .34, .025], .004);
    prop.box('matte', '#8fa98c', [-L * .15, y + bay * .2, top + .012], [.1, .17, .022], .003, noise(i, 3) - .5);
  }
  for (let i = 0; i <= bays; i++) {
    const y = -W / 2 + .03 + i * (W - .06) / bays;
    prop.rod('metal', BRASS, [L * .18, y, top], [L * .18, y, H], .022, .022, 8);
  }
  if (H > top + .2) prop.rod('metal', BRASS, [L * .18, -W / 2 + .03, H - .02], [L * .18, W / 2 - .03, H - .02], .016, .016, 8);
};

/** Brushed elevator handrail and call panel on the back wall of a cab. Wall item: back at -X. */
export const cabRail: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#aeb4b8', [-L / 2 + .02, 0, H], [.03, W, .5], .006);
  prop.rod('metal', '#d5d9dc', [L / 2 - .04, -W / 2 + .06, H], [L / 2 - .04, W / 2 - .06, H], .028, .028, 10);
  for (const y of [-W / 2 + .12, 0, W / 2 - .12]) prop.rod('metal', '#8c9296', [-L / 2 + .02, y, H], [L / 2 - .04, y, H], .016, .016, 8);
  prop.box('metal', IRON, [-L / 2 + .045, W / 2 - .2, H + .42], [.03, .22, .36], .006);
  for (let i = 0; i < 4; i++) prop.box('glow', '#f3c76a', [-L / 2 + .065, W / 2 - .2, H + .3 + i * .08], [.012, .045, .045], .006);
};

/**
 * The runner, stone steps and balustrades of the curved Lobby stair, laid over its mined
 * blocks. The footprint is the square of the quarter turn: the centre of the curve is its
 * +X/+Y corner, the foot is on the -X side and the head on the -Y side.
 */
export const curvedStairTrim: Builder = (prop, { L, W }) => {
  const R = Math.min(L, W), outer = R * .93, inner = R * .6, n = CURVE_HEIGHTS.length;
  const at = (angle: number, radius: number): [number, number] => [L / 2 + Math.cos(angle) * radius, W / 2 + Math.sin(angle) * radius];
  const sector = (a0: number, a1: number, r0: number, r1: number): [number, number][] => {
    const mid = (a0 + a1) / 2;
    return [at(a0, r0), at(a0, r1), at(mid, r1), at(a1, r1), at(a1, r0), at(mid, r0)];
  };
  const step = Math.PI / 2 / n;
  CURVE_HEIGHTS.forEach((height, i) => {
    const a0 = Math.PI + i * step, a1 = a0 + step;
    prop.slab('paint', i % 2 ? '#d8cfbd' : '#cfc5b1', sector(a0, a1, inner, outer), height - .05, height + .012, .006);
    prop.slab('matte', i % 2 ? '#9c3026' : '#8b2a22', sector(a0, a1 - step * .08, inner + R * .055, outer - R * .055),
      height + .012, height + .032, .004);
    prop.slab('metal', '#b99248', sector(a0, a0 + step * .09, inner + R * .055, outer - R * .055), height + .032, height + .044, .002);
  });
  for (const radius of [inner + .08, outer - .08]) {
    const rail: P3[] = [];
    CURVE_HEIGHTS.forEach((height, i) => {
      const [x, y] = at(Math.PI + (i + .5) * step, radius);
      rail.push([x, y, height + .9]);
      if (i % 2 === 0 || i === n - 1) {
        prop.rod('paint', '#e6dfcf', [x, y, height], [x, y, height + .88], .045, .035, 8);
      }
    });
    prop.tube('wood', '#6b4326', rail, .045, .2, 6);
    const [fx, fy] = at(Math.PI + step * .2, radius);
    prop.lathe('paint', '#eee8da', [fx, fy, 0], [[0, 0], [.17, 0], [.17, .12], [.11, .18], [.1, 1.12], [.15, 1.18], [.09, 1.3], [0, 1.3]], 14);
  }
};

/** The compass rose set into the stone floor: a ring, eight points and a hub. Flat and walkable. */
export const medallion: Builder = (prop, { L, W }) => {
  const r = Math.min(L, W) / 2;
  const disc = (radius: number, z: number, color: string) =>
    prop.lathe('paint', color, [0, 0, 0], [[0, 0], [radius, 0], [radius, z], [0, z]], 32);
  disc(r, .006, '#4a3b2c');
  disc(r * .9, .009, '#cbb690');
  disc(r * .78, .011, '#8c7556');
  disc(r * .74, .013, '#cbb690');
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, long = i % 2 ? r * .48 : r * .7, half = i % 2 ? r * .08 : r * .12;
    const at = (radius: number, turn: number): [number, number] => [Math.cos(a + turn) * radius, Math.sin(a + turn) * radius];
    prop.slab('paint', i % 2 ? '#8c5a36' : '#3d3024', [at(half, -Math.PI / 2), at(long, 0), at(half, Math.PI / 2)], .012, .017, .001);
  }
  disc(r * .12, .02, '#b99248');
};
