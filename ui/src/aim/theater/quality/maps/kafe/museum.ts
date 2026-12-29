/**
 * Exhibit and service models: the Mining and Train rooms and the laundry. Local frame:
 * +X front, +Y left, +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, section, type Builder, type Prop } from '../../props/kit.ts';

const OAK = '#6e4527', OAK_DARK = '#35200f', BRASS = '#b99248', IRON = '#26272a', STEEL = '#aab6c2', BLUE = '#5b7291',
  WHITE = '#dfe0dc';

// Polyhedron geometry is already flat-shaded (non-indexed).
const rockGeometry = () => new THREE.DodecahedronGeometry(.5, 0);

function rock(prop: Prop, x: number, y: number, z: number, size: number, seed: number) {
  const tones = ['#5d5a55', '#7b6a52', '#3f4045', '#c39a3c', '#6f8f86', '#8a4b35'];
  const geometry = () => { const g = rockGeometry(); g.computeVertexNormals(); return g; };
  prop.instance('kafe-rock', geometry, 'matte', tones[Math.floor(noise(seed, 1) * tones.length)],
    matrix(x, y, z + size * .3, noise(seed, 2) * 6, noise(seed, 3), 0, [size, size * (.7 + noise(seed, 4) * .5), size * .65]));
}

function track(prop: Prop, along: number, gauge: number, z: number) {
  for (let x = -along / 2 + .06; x < along / 2; x += .16) prop.box('wood', OAK_DARK, [x, 0, z + .012], [.07, gauge * 1.55, .024], .006);
  for (const y of [-gauge / 2, gauge / 2]) prop.box('metal', '#9aa0a6', [0, y, z + .036], [along, .026, .026], .006);
}

function wheel(prop: Prop, x: number, y: number, z: number, r: number) {
  prop.rod('metal', IRON, [x, y - .025, z + r], [x, y + .025, z + r], r, r, 14);
  prop.rod('metal', BRASS, [x, y - .03, z + r], [x, y + .03, z + r], r * .3, r * .3, 8);
}

/** Glass-edged display table: a length of mine track with a tub, and labelled ore samples. */
export const oreDisplay: Builder = (prop, { L, W, H }) => {
  // The long axis of this exhibit runs across +X.
  prop.box('wood', OAK_DARK, [0, 0, (H - .12) / 2], [L - .2, W - .25, H - .12], .025);
  prop.box('wood', OAK, [0, 0, H - .08], [L, W, .1], .025);
  prop.box('matte', '#2b2621', [0, 0, H - .022], [L - .14, W - .14, .02], .004);
  for (const x of [-L / 2 + .04, L / 2 - .04]) prop.box('metal', BRASS, [x, 0, H + .01], [.05, W - .02, .05], .012);
  for (const y of [-W / 2 + .04, W / 2 - .04]) prop.box('metal', BRASS, [0, y, H + .01], [L - .02, .05, .05], .012);
  for (let i = 0; i < 16; i++) {
    const y = -W / 2 + .22 + (i % 8) * (W - .44) / 7, x = (i < 8 ? -1 : 1) * L * .28 + (noise(i, 8) - .5) * .12;
    rock(prop, x, y, H - .012, .14 + noise(i, 9) * .13, i);
    prop.box('paint', WHITE, [x + L * .11, y, H - .008], [.05, .14, .008], .002);
  }
  for (const x of [-.11, .11]) prop.box('metal', '#8c9298', [x, 0, H + .002], [.025, W - .3, .02], .004);
  for (let y = -W / 2 + .2; y < W / 2 - .15; y += .17) prop.box('wood', OAK_DARK, [0, y, H - .008], [.34, .07, .012], .003);
  prop.box('metal', '#6a4a33', [0, W * .12, H + .16], [.34, .48, .18], .04);
  prop.box('matte', '#151412', [0, W * .12, H + .252], [.28, .42, .012], .004);
  for (let i = 0; i < 7; i++) rock(prop, (noise(i, 1) - .5) * .18, W * .12 + (noise(i, 2) - .5) * .28, H + .24, .1, i + 30);
  for (const x of [-.13, .13]) for (const y of [W * .12 - .16, W * .12 + .16]) {
    prop.rod('metal', IRON, [x - .02, y, H + .06], [x + .02, y, H + .06], .055, .055, 12);
  }
};

/** A tabletop model steam locomotive and tender on a short length of track. +X is the smokebox. */
export const trainTable: Builder = (prop, { L, W, H }) => {
  for (const x of [-L / 2 + .2, L / 2 - .2]) for (const y of [-W / 2 + .2, W / 2 - .2]) {
    prop.box('wood', OAK_DARK, [x, y, (H - .1) / 2], [.12, .12, H - .1], .022);
  }
  prop.box('wood', OAK_DARK, [0, 0, H - .13], [L - .2, W - .2, .1], .016);
  prop.box('wood', '#2a1a10', [0, 0, H - .04], [L, W, .08], .025);
  prop.box('matte', '#2f4a2c', [0, 0, H + .004], [L - .16, W - .16, .008], .002);
  const z = H + .008;
  const table = prop.parts.length, stock = prop.instances.length;
  track(prop, L - .24, .3, z);
  const base = z + .05, r = .09;
  const front = L * .34;
  for (const [x, k] of [[front - .1, .72], [front - .32, 1], [front - .56, 1], [front - .8, 1]] as const) {
    for (const y of [-.17, .17]) wheel(prop, x, y, base, r * k);
  }
  prop.box('metal', IRON, [front - .42, 0, base + .2], [1.05, .3, .06], .012);
  prop.rod('metal', '#1d3a30', [front - .7, 0, base + .39], [front + .02, 0, base + .39], .17, .17, 18);
  prop.rod('metal', IRON, [front + .02, 0, base + .39], [front + .14, 0, base + .39], .18, .18, 18);
  for (const x of [front - .5, front - .24]) prop.rod('metal', BRASS, [x, 0, base + .39], [x + .03, 0, base + .39], .178, .178, 18);
  prop.lathe('metal', IRON, [front + .02, 0, base + .54], [[.05, 0], [.04, .14], [.07, .2], [0, .2]], 12);
  prop.lathe('metal', BRASS, [front - .34, 0, base + .53], [[.075, 0], [.075, .07], [.04, .11], [0, .115]], 12);
  prop.box('metal', '#1d3a30', [front - .84, 0, base + .46], [.3, .38, .46], .03);
  prop.box('metal', IRON, [front - .84, 0, base + .72], [.38, .44, .05], .016);
  for (const y of [-.194, .194]) prop.box('glass', '#e5c778', [front - .84, y, base + .55], [.16, .012, .14], .003);
  prop.box('metal', '#8c2b22', [front + .17, 0, base + .2], [.08, .34, .1], .02);
  const tender = front - 1.38;
  prop.box('metal', '#1d3a30', [tender, 0, base + .28], [.52, .34, .24], .025);
  for (const x of [tender - .16, tender + .16]) for (const y of [-.17, .17]) wheel(prop, x, y, base, r * .8);
  for (let i = 0; i < 12; i++) rock(prop, tender + (noise(i, 3) - .5) * .36, (noise(i, 4) - .5) * .22, base + .38, .1, i + 2);
  prop.box('paint', BRASS, [0, -W / 2 + .14, z + .03], [.42, .11, .06], .008);
  // A scale model: shrink everything above the cloth toward the table top.
  const shrink = new THREE.Matrix4().makeTranslation(0, 0, z).scale(new THREE.Vector3(.8, .7, .45))
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, -z));
  for (const part of prop.parts.slice(table)) part.geometry.applyMatrix4(shrink);
  for (const entry of prop.instances.slice(stock)) entry.matrix.premultiply(shrink);
};

/**
 * Low walk-on display, `H` high: a timber plinth with a long silver and blue train let into
 * its top and a rounded end toward +X. Saved tracks stand on it at this height.
 */
export const trainPlatform: Builder = (prop, { L, W, H }) => {
  const straight = L / 2 - W / 2;
  const outline = (k: number): [number, number][] => {
    const out: [number, number][] = [[-L / 2 + k, -W / 2 + k]];
    for (let i = 0; i <= 14; i++) {
      const a = -Math.PI / 2 + i / 14 * Math.PI;
      out.push([straight + Math.cos(a) * (W / 2 - k), Math.sin(a) * (W / 2 - k)]);
    }
    out.push([-L / 2 + k, W / 2 - k]);
    return out;
  };
  prop.slab('wood', OAK_DARK, outline(.08), 0, H - .13);
  prop.slab('wood', OAK, outline(0), H - .13, H - .06, .014);
  const run = L - W * .85, x0 = -L / 2 + .18, cars = 4, car = run / cars;
  const rail = Math.min(W * .34, .42);
  for (let x = x0; x < x0 + run; x += .24) prop.box('wood', '#1f150c', [x, 0, H - .052], [.09, rail * 2.5, .016], .004);
  for (const y of [-rail, rail]) prop.box('metal', '#8d949b', [x0 + run / 2, y * 1.12, H - .038], [run, .05, .026], .008);
  for (let c = 0; c < cars; c++) {
    const cx = x0 + (c + .5) * car, len = car - .14;
    prop.box('metal', BLUE, [cx, 0, H - .045], [len, rail * 1.9, .045], .012);
    prop.loft('metal', c === cars - 1 ? '#c3ced9' : STEEL, [section(cx - len / 2, rail * .84, H - .04, H - .004, .6),
      section(cx - len / 2 + .12, rail * .84, H - .04, H + .012, .8), section(cx + len / 2 - .12, rail * .84, H - .04, H + .012, .8),
      section(cx + len / 2, rail * .84, H - .04, H - .004, .6)]);
    for (let i = 0; i < 6; i++) {
      const x = cx - len / 2 + .16 + i * (len - .32) / 5;
      prop.box('glass', '#22384e', [x, 0, H + .013], [len / 11, rail * .5, .008], .002);
      for (const side of [-1, 1]) prop.box('glass', '#ffd58a', [x, side * rail * .96, H - .045], [len / 10, .012, .026], .002);
    }
  }
  prop.tube('metal', BRASS, outline(.035).map(([x, y]) => [x, y, H - .055] as [number, number, number]), .018, .05, 6, true);
};

/** Two front-loading washers with a basket of linen on one. `W` runs across both. */
export const washer: Builder = (prop, { L, W, H }) => {
  const each = W / 2;
  for (const [i, y] of [-each / 2, each / 2].entries()) {
    prop.box('paint', WHITE, [0, y, H / 2], [L - .04, each - .05, H], .035);
    prop.rod('metal', '#9aa2a8', [L / 2 - .025, y, H * .45], [L / 2 + .012, y, H * .45], each * .3, each * .29, 22);
    prop.rod('glass', '#33475a', [L / 2 - .01, y, H * .45], [L / 2 + .024, y, H * .45], each * .22, each * .19, 22);
    prop.box('paint', '#b9bfc2', [L / 2 - .015, y, H * .87], [.02, each - .14, H * .14], .006);
    prop.rod('metal', IRON, [L / 2 - .02, y + each * .25, H * .87], [L / 2 + .03, y + each * .25, H * .87], .035, .035, 12);
    prop.box('paint', '#b9bfc2', [-.05, y, H + .006], [L * .4, each - .14, .012], .004);
    if (!i) continue;
    prop.lathe('wood', '#a67c46', [0, y, H], [[0, .005], [.18, .005], [.23, .2], [.255, .21], [.215, .22], [.17, .05], [0, .05]], 14);
    for (let k = 0; k < 5; k++) {
      prop.box('matte', k % 2 ? '#e9e6de' : '#8fa6bd', [(noise(k, 1) - .5) * .16, y + (noise(k, 2) - .5) * .16, H + .08 + k * .028],
        [.22, .18, .05], .024, noise(k, 3) * 3);
    }
  }
};
