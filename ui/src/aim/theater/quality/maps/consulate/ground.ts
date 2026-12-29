/**
 * Entrance-floor and office models particular to Consulate. Local frame: +X front, +Y left,
 * +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder } from '../../props/kit.ts';

const STONE = '#b9ad93', STONE_DARK = '#8d8270', BRASS = '#b9954f', WOOD = '#6b3f24', WOOD_DARK = '#452717', MARBLE = '#d8cfbd';

const leafGeometry = () => new THREE.IcosahedronGeometry(.5, 0);

/** The round indoor garden in the stair bay: stone curb, soil and clumps of leaves. */
export const planter: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2, curb = Math.min(.55, H * .4);
  prop.lathe('matte', STONE, [0, 0, 0], [[r - .28, 0], [r, 0], [r, curb - .08], [r + .02, curb - .06], [r + .02, curb], [r - .26, curb], [r - .26, curb - .12]], 40);
  prop.lathe('matte', '#4a3626', [0, 0, 0], [[0, curb - .08], [r - .26, curb - .1]], 40);
  const greens = ['#3f6b34', '#4f8240', '#2f5530', '#5d8f49'];
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, d = (r - .4) * Math.sqrt((i + .5) / 90);
    const size = .28 + noise(i, 1) * .3, tall = curb + (1 - d / r) * (H - curb - .4) * (.5 + noise(i, 2) * .5);
    prop.instance('consulate-leaf', leafGeometry, 'matte', greens[i % greens.length],
      matrix(Math.cos(a) * d, Math.sin(a) * d, tall, noise(i, 3) * 6, noise(i, 4), 0, [size, size, size * .7]));
  }
  prop.rod('wood', WOOD_DARK, [0, 0, curb - .1], [0, 0, H - .3], .06, .04, 8);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    prop.instance('consulate-leaf', leafGeometry, 'matte', greens[(i + 1) % greens.length],
      matrix(Math.cos(a) * .3, Math.sin(a) * .3, H - .24, a, .5, 0, [.52, .24, .14]));
  }
};

/** A counter with a glazed screen, brass posts and pass-through trays. Customer side +X. */
export const tellerCounter: Builder = (prop, { L, W, H }) => {
  const top = Math.min(1.05, H - .35);
  prop.box('wood', WOOD_DARK, [0, 0, .05], [L - .14, W - .06, .1], .01);
  prop.box('wood', WOOD, [-.02, 0, top / 2], [L - .14, W - .02, top - .08], .015);
  const bays = Math.max(2, Math.round(W / 1.1));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays;
    prop.box('wood', WOOD_DARK, [L / 2 - .075, y, top * .52], [.025, W / bays - .16, top * .6], .008);
    prop.box('glass', '#a9ccd6', [.02, y, (top + H) / 2], [.025, W / bays - .1, H - top - .12], .004);
    prop.box('metal', BRASS, [L * .28, y, top + .012], [.2, .3, .016], .004);
    prop.box('metal', '#24262a', [-L * .28, y, top + .02], [.2, .26, .03], .006);
    prop.box('paint', '#e8e4da', [-L * .28, y + .24, top + .008], [.22, .16, .008], .001);
  }
  prop.box('matte', MARBLE, [0, 0, top - .015], [L, W, .06], .012);
  for (let i = 0; i <= bays; i++) {
    const y = -W / 2 + i * (W - .08) / bays + .04;
    prop.rod('metal', BRASS, [.02, y, top], [.02, y, H - .03], .022);
  }
  prop.box('metal', BRASS, [.02, 0, H - .025], [.06, W, .05], .01);
};

/** Queue barrier: brass posts joined by a red rope, along the longer side. */
export const queueRope: Builder = (prop, { L, W, H }) => {
  const long = Math.max(L, W), alongY = W >= L;
  const n = Math.max(2, Math.round(long / 1.4) + 1), step = (long - .26) / (n - 1);
  const at = (s: number, z: number): [number, number, number] => alongY ? [0, s, z] : [s, 0, z];
  for (let i = 0; i < n; i++) {
    const s = -long / 2 + .13 + i * step, p = at(s, 0);
    prop.lathe('metal', BRASS, p, [[0, 0], [.13, 0], [.12, .03], [.03, .06], [.022, H - .08], [.045, H - .05], [.035, H], [0, H]], 14);
    if (i < n - 1) {
      prop.tube('matte', '#8f1f22', [at(s, H - .09), at(s + step * .25, H - .2), at(s + step * .5, H - .24),
        at(s + step * .75, H - .2), at(s + step, H - .09)], .022, .12, 8);
    }
  }
};

/** A stone balustrade fragment around the sunken lounge: plinth, balusters and a cap. */
export const loungeKerb: Builder = (prop, { L, W, H }) => {
  const long = Math.max(L, W), thick = Math.min(L, W), alongY = W >= L;
  const size = (a: number, b: number, c: number): [number, number, number] => alongY ? [b, a, c] : [a, b, c];
  const at = (s: number, z: number): [number, number, number] => alongY ? [0, s, z] : [s, 0, z];
  prop.box('matte', STONE_DARK, at(0, .08), size(long, thick, .16), .015);
  prop.box('matte', MARBLE, at(0, H - .045), size(long, thick, .09), .02);
  const n = Math.max(3, Math.round(long / .42));
  for (let i = 0; i < n; i++) {
    const s = -long / 2 + (i + .5) * long / n;
    prop.lathe('matte', STONE, at(s, .16), [[0, 0], [.04, 0], [.05, (H - .25) * .3], [.028, (H - .25) * .75], [.04, H - .25], [0, H - .25]], 8);
  }
};
