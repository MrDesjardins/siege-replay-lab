/**
 * Upper-floor and workshop models: the guard station's security desk and armory racks, the
 * fallen truss and the Ventilation Room plant. Local frame as in checkpoint.ts.
 */
import * as THREE from 'three';
import { noise, type Builder, type P3 } from '../../props/kit.ts';

const STEEL = '#aab1b6', STEEL_DARK = '#4b5157', IRON = '#1c1e21', BLACK = '#141517', WHITE = '#dcdbd4';

/**
 * The white L-shaped security desk of 2F: a long arm on the -Y side and a second arm up the
 * -X end, with monitors turned towards the operator inside the L. Built facing east.
 */
export const securityConsole: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.82, H - .45), deep = Math.min(L, W) * .27;
  const south: [number, number, number, number] = [0, -W / 2 + deep / 2, L, deep];
  const west: [number, number, number, number] = [-L / 2 + deep / 2, deep / 2, deep, W - deep];
  for (const [x, y, sx, sy] of [south, west]) {
    prop.box('matte', '#6d7276', [x, y, (top - .05) / 2], [sx - .12, sy - .12, top - .05], .02);
    prop.box('paint', WHITE, [x, y, top - .025], [sx, sy, .055], .014);
  }
  const screen = (x: number, y: number, yaw: number, on: string) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    prop.rod('metal', STEEL_DARK, [x, y, top], [x, y, top + .2], .025);
    prop.box('matte', IRON, [x, y, top + .012], [.18, .26, .024], .006, yaw);
    prop.box('paint', BLACK, [x, y, top + .34], [.05, .56, .34], .012, yaw, -.12);
    prop.box('glow', on, [x + c * .03, y + s * .03, top + .34], [.008, .5, .28], .002, yaw, -.12);
    // Keyboard between the screen and the operator.
    prop.box('matte', '#26282b', [x + c * .34, y + s * .34, top + .012], [.16, .44, .024], .004, yaw);
  };
  const colours = ['#5f9fbe', '#4f8a74', '#8aa4b8', '#3f6f8f'];
  const along = Math.max(2, Math.round((L - deep) / .85));
  for (let i = 0; i < along; i++) screen(-L / 2 + deep + (i + .5) * (L - deep) / along, -W / 2 + deep * .22, Math.PI / 2, colours[i % 4]);
  const up = Math.max(2, Math.round((W - deep) / .95));
  for (let i = 0; i < up; i++) screen(-L / 2 + deep * .22, -W / 2 + deep + (i + .5) * (W - deep) / up, 0, colours[(i + 2) % 4]);
  // Radio handsets, papers and a mug on the corner.
  prop.box('matte', BLACK, [-L / 2 + deep * .5, -W / 2 + deep * .5, top + .035], [.22, .3, .06], .012, .6);
  prop.rod('matte', BLACK, [-L / 2 + deep * .4, -W / 2 + deep * .4, top + .06], [-L / 2 + deep * .4, -W / 2 + deep * .4, H], .012);
  for (let i = 0; i < 4; i++) prop.box('matte', '#cfccbf', [L * (.1 + i * .08), -W / 2 + deep * .72, top + .008 + i * .002], [.21, .29, .01], .002, noise(i, 31) * 2);
  prop.lathe('paint', '#a4382c', [L * .42, -W / 2 + deep * .6, top], [[0, 0], [.04, 0], [.045, .1], [.036, .1], [.034, .015], [0, .015]], 10);
};

/** Wall rack of long guns over ammunition tins. Back at -X, guns stand along W. */
export const rifleRack: Builder = (prop, { L, W, H }) => {
  const back = -L / 2 + .03;
  prop.box('metal', '#3f474a', [back, 0, H / 2], [.05, W, H], .01);
  for (const side of [-1, 1]) prop.box('metal', '#2f3538', [0, side * (W / 2 - .03), H / 2], [L, .06, H], .012);
  prop.box('metal', '#565f63', [0, 0, .04], [L, W, .08], .012);
  prop.box('wood', '#6b4a2c', [.02, 0, .46], [L - .06, W - .1, .06], .01);
  prop.box('wood', '#6b4a2c', [back + .09, 0, H * .66], [.12, W - .1, .05], .008);
  prop.box('metal', '#565f63', [0, 0, H - .03], [L, W, .06], .012);
  const n = Math.max(3, Math.floor((W - .16) / .22));
  const top = Math.min(H - .14, 1.56);
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + .08 + (i + .5) * (W - .16) / n;
    const x = L * .1;
    // Stock, receiver, magazine, barrel.
    prop.box('wood', i % 3 === 1 ? '#7a5030' : '#1f2123', [x, y, .66], [.09, .075, .36], .02, 0, -.08);
    prop.box('metal', BLACK, [x - .03, y, .99], [.075, .06, .34], .012, 0, -.08);
    prop.box('metal', '#26282b', [x + .06, y, .94], [.1, .04, .14], .008, 0, .3);
    prop.rod('metal', '#222427', [x - .045, y, 1.14], [x - .09, y, top], .016);
  }
  const tins = Math.max(2, Math.floor((W - .1) / .34));
  for (let i = 0; i < tins; i++) {
    const y = -W / 2 + .05 + (i + .5) * (W - .1) / tins;
    prop.box('paint', i % 2 ? '#4d5a33' : '#5d6238', [.03, y, .21], [L * .7, (W - .1) / tins - .06, .24], .025);
    prop.box('metal', STEEL_DARK, [.03, y, .345], [L * .4, .05, .03], .006);
  }
};

/** An aluminium lattice truss lying on the floor, along X. */
export const truss: Builder = (prop, { L, W, H }) => {
  const half = W / 2 - .05, high = Math.max(.08, H - .03);
  const rails: P3[] = [[0, -half, .035], [0, half, .035], [0, -half * .35, high], [0, half * .35, high]];
  for (const [, y, z] of rails) prop.rod('metal', '#c2bca6', [-L / 2, y, z], [L / 2, y, z], .03, .03, 8);
  const bays = Math.max(3, Math.round(L / .42));
  for (let i = 0; i <= bays; i++) {
    const x = -L / 2 + i * L / bays;
    prop.rod('metal', '#a9a28c', [x, -half, .035], [x, half, .035], .018, .018, 6);
    prop.rod('metal', '#a9a28c', [x, -half * .35, high], [x, half * .35, high], .015, .015, 6);
    if (i < bays) {
      const next = x + L / bays, s = i % 2 ? 1 : -1;
      prop.rod('metal', '#a9a28c', [x, -s * half, .035], [next, s * half, .035], .016, .016, 6);
      prop.rod('metal', '#b5ae98', [x, -half, .035], [next, -half * .35, high], .014, .014, 6);
      prop.rod('metal', '#b5ae98', [x, half, .035], [next, half * .35, high], .014, .014, 6);
    }
  }
};

/** Ventilation plant: a sheet-metal unit with two fan grilles and a duct elbow. Front +X. */
export const airHandler: Builder = (prop, { L, W, H }) => {
  const body = H - .16;
  prop.box('metal', '#8c969b', [0, 0, body / 2 + .08], [L, W, body], .04);
  for (const side of [-1, 1]) {
    prop.box('metal', STEEL_DARK, [side * (L / 2 - .1), 0, .04], [.12, W, .08], .01);
    const y = side * W * .24, z = body + .085, r = Math.min(L * .36, W * .2);
    prop.lathe('metal', STEEL, [0, y, z], [[r * .86, 0], [r, 0], [r, .07], [r * .86, .07], [r * .86, 0]], 20);
    prop.lathe('matte', BLACK, [0, y, z], [[0, 0], [r * .86, 0], [r * .86, .012], [0, .012]], 20);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      prop.box('metal', '#6f777c', [Math.cos(a) * r * .42, y + Math.sin(a) * r * .42, z + .028], [r * .7, r * .24, .012], .003, a + .5);
    }
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) prop.box('metal', STEEL, [0, y, z + .068], [r * 1.9, .022, .016], .004, a);
  }
  for (let i = 0; i < 6; i++) prop.box('metal', STEEL_DARK, [L / 2 + .006, -W * .3 + i * W * .12, body * .5], [.012, .04, body * .55], .002);
  prop.tube('metal', '#b9c0c3', [[-L * .1, -W / 2 + .1, body * .6], [-L * .1, -W / 2 - .12, body * .6], [-L * .1, -W / 2 - .12, .12]], .11, .16, 10);
};

/** Coiled flexible duct lying on the floor. */
export const hoseCoil: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2 - .08, thick = Math.min(.075, H / 3);
  for (let k = 0; k < 2; k++) {
    const points: P3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = i / 16 * Math.PI * 2, rr = r - k * .09;
      points.push([Math.cos(a) * rr * L / Math.min(L, W), Math.sin(a) * rr, thick + k * thick * 1.7]);
    }
    prop.tube('rubber', k ? '#8d9296' : '#73787c', points.slice(0, 16), thick, .2, 8, true);
  }
  const geometry = new THREE.TorusGeometry(r * .45, thick * .8, 6, 18).translate(0, 0, thick);
  prop.add('rubber', '#62676b', geometry);
};

/** An exterior window on a wall face: daylit panes in a timber frame, sill about waist high. */
export const wallWindow: Builder = (prop, { L, W, H }) => {
  const sill = .9, mid = (sill + H) / 2, tall = H - sill;
  prop.box('glow', '#b9d2dc', [-L * .2, 0, mid], [L * .3, W - .1, tall - .1], .004);
  for (const y of [-W / 2 + .035, 0, W / 2 - .035]) prop.box('wood', '#4a3422', [0, y, mid], [L * .8, .07, tall], .008);
  for (const z of [sill + .035, H - .035]) prop.box('wood', '#4a3422', [0, 0, z], [L * .8, W, .07], .008);
  prop.box('wood', '#6b4a2c', [L * .2, 0, sill], [L, W + .12, .05], .008);
};
