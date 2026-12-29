/**
 * Dock, silo and yard models: the two rockets, inflatable boats, ribbed cargo
 * containers, the warehouse machine pit, yellow drums, dock lamps and rock.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const DARK = '#23272e', STEEL = '#8b949c', ALLOY = '#c0c7cc', BLACK = '#111215', YELLOW = '#d8a81c', RUBBER = '#2b3035';

const ballShape = () => new THREE.SphereGeometry(1, 16, 10);
const ball = (prop: Prop, finish: 'paint' | 'rubber' | 'glow' | 'metal', color: string, at: P3, scale: P3) =>
  prop.instance('lair-ball', ballShape, finish, color, matrix(at[0], at[1], at[2], 0, 0, 0, scale));

/** A missile lying on two cradles, nose toward +X (the basement Rocket Room). */
export const rocket: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.42, W * .24, H * .3), z = Math.max(r + .34, H - r - .05);
  const tail = -L / 2 + .14, shoulder = L / 2 - r * 3.2;
  prop.rod('paint', '#dfe2df', [tail, 0, z], [shoulder, 0, z], r, r, 24);
  prop.rod('paint', '#e8e9e4', [shoulder, 0, z], [L / 2 - r * 1.1, 0, z], r, r * .55, 24);
  prop.rod('paint', '#b3251d', [L / 2 - r * 1.1, 0, z], [L / 2, 0, z], r * .55, .02, 24);
  for (const [x, tone] of [[tail + L * .12, '#b3251d'], [tail + L * .16, '#22262c'], [shoulder - L * .1, '#b3251d']] as const) {
    prop.rod('paint', tone, [x, 0, z], [x + L * .03, 0, z], r * 1.02, r * 1.02, 24);
  }
  prop.rod('metal', '#4a4f56', [tail - .14, 0, z], [tail, 0, z], r * .55, r * .8, 20);
  for (let i = 0; i < 4; i++) {
    const roll = Math.PI / 4 + i * Math.PI / 2;
    prop.box('paint', '#b3251d', [tail + .24, Math.cos(roll) * r * 1.45, z + Math.sin(roll) * r * 1.45], [.44, r * 1.1, .04], .008, 0, 0, roll);
  }
  for (const x of [-L * .24, L * .2]) {
    const y = Math.min(W / 2 - .07, r * 1.7);
    for (const s of [-1, 1]) {
      prop.rod('metal', YELLOW, [x, s * y, 0], [x, s * r * .8, z - r * .6], .055, .05, 8);
      prop.box('metal', DARK, [x, s * y, .03], [.34, .13, .06], .012);
    }
    prop.box('metal', YELLOW, [x, 0, z - r - .05], [.16, r * 1.8, .09], .02);
    prop.rod('metal', YELLOW, [x, -y * .7, z * .3], [x, y * .7, z * .3], .035, .035, 8);
  }
  for (let i = 0; i < 4; i++) prop.box('metal', STEEL, [-L * .12 + i * L * .1, 0, z + r], [.1, .09, .03], .006);
};

/** A missile standing on a launch table, nose up, with a service mast at -X. */
export const rocketUpright: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.3, W * .24, L * .16), x = L * .1, base = .42, shoulder = H - r * 3.4;
  const body = (from: number, to: number, tone: string, r0 = r, r1 = r) => prop.rod('paint', tone, [x, 0, from], [x, 0, to], r0, r1, 24);
  prop.rod('metal', DARK, [x, 0, 0], [x, 0, .1], r * 1.9, r * 1.8, 24);
  prop.rod('metal', YELLOW, [x, 0, .1], [x, 0, .14], r * 1.8, r * 1.8, 24);
  prop.rod('metal', '#4a4f56', [x, 0, base - .2], [x, 0, base], r * .85, r * .55, 20);
  body(base, shoulder, '#dfe2df');
  body(shoulder, H - r * 1.1, '#e8e9e4', r, r * .55);
  body(H - r * 1.1, H, '#b3251d', r * .55, .02);
  for (const [at, tone] of [[base + .5, '#b3251d'], [base + .6, '#22262c'], [shoulder - .22, '#b3251d']] as const) body(at, at + .08, tone, r * 1.02, r * 1.02);
  for (let i = 0; i < 4; i++) {
    const turn = Math.PI / 4 + i * Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn);
    prop.box('paint', '#b3251d', [x + c * r * 1.4, s * r * 1.4, base + .24], [r * 1.0, .035, .46], .008, 0, 0, turn);
    prop.rod('metal', STEEL, [x + c * r * 1.5, s * r * 1.5, .1], [x + c * r * .8, s * r * .8, base + .02], .035, .03, 8);
  }
  // Service mast: two rails, rungs, and two arms that hold the body.
  const mast = x - r * 2.5, half = Math.min(W / 2 - .04, .2), top = shoulder - .1;
  prop.box('metal', DARK, [mast, 0, .04], [.34, half * 2 + .08, .08], .012);
  for (const y of [-half, half]) prop.box('metal', YELLOW, [mast, y, top / 2], [.07, .06, top], .01);
  for (let z = .3; z < top; z += .3) prop.rod('metal', STEEL, [mast, -half, z], [mast, half, z], .016, .016, 6);
  for (const z of [base + .85, top - .15]) {
    prop.box('metal', STEEL, [(mast + x - r) / 2, 0, z], [x - r - mast, .09, .07], .01);
    body(z - .035, z + .035, '#4a4f56', r * 1.06, r * 1.06);
  }
  prop.tube('rubber', BLACK, [[mast, half * .5, top - .4], [mast + r * .8, half * .7, top - .62], [x - r * .9, half * .3, top - .5]], .025, 16, 6);
};

/** Inflatable boat, bow toward +X, with a wooden transom and an outboard motor at -X. */
export const rib: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.3, W * .17, H * .42), half = W / 2 - r, stern = -L / 2 + .34, bow = L / 2 - r;
  const z = r + .02;
  const hull: P3[] = [[stern, half, z], [L * .12, half, z], [bow - half * .55, half * .72, z + .03], [bow, 0, z + .08],
    [bow - half * .55, -half * .72, z + .03], [L * .12, -half, z], [stern, -half, z]];
  prop.tube('rubber', RUBBER, hull, r, r * 3.2, 14);
  prop.tube('rubber', '#c4cbd0', hull.map(([x, y, h]): P3 => [x, y * 1.02, h + r * .92]), .018, r * 3, 5);
  for (const y of [-half, half]) ball(prop, 'rubber', RUBBER, [stern, y, z], [r * 1.35, r * 1.02, r * 1.02]);
  prop.slab('matte', '#4b535a', [[stern, half], [L * .12, half], [bow - half * .7, half * .55], [bow - r, 0],
    [bow - half * .7, -half * .55], [L * .12, -half], [stern, -half]], .03, r * .8);
  prop.box('wood', '#6d5238', [stern + .02, 0, z], [.08, W - r * 1.6, r * 1.5], .02);
  for (const x of [-L * .1, L * .16]) prop.box('paint', '#8c959c', [x, 0, z + r * .25], [.22, W - r * 2.2, .06], .015);
  prop.box('paint', '#31363c', [L * .03, 0, z + r * .5], [.32, half * .7, r * 1.2], .05);
  prop.box('glass', '#6fb6cc', [L * .03 + .17, 0, z + r * 1.25], [.03, half * .6, r * .5], .006, 0, -.35);
  prop.box('paint', '#16181b', [stern - .16, 0, z + r * .9], [.24, .3, .34], .07);
  prop.box('metal', '#c7362a', [stern - .16, 0, z + r * .9 + .09], [.25, .31, .03], .004);
  prop.rod('metal', STEEL, [stern - .16, 0, z + r * .4], [stern - .2, 0, .06], .045, .03, 8);
  for (const x of [-L * .24, L * .28]) for (const s of [-1, 1]) prop.box('rubber', BLACK, [x, s * half, z + r - .005], [.3, .09, .02], .006);
};

/** Ribbed freight container, doors at +X. Variant 0 blue, 1 slate, 2 teal. */
export const cargo: Builder = (prop, { L, W, H, variant }) => {
  const [body, rib_, frame] = [['#3a72c4', '#2c5c9f', '#23497f'], ['#46586a', '#374654', '#27333e'], ['#2f7f80', '#256667', '#1b4d4e']][variant % 3];
  prop.box('paint', body, [0, 0, H / 2 + .02], [L - .08, W - .08, H - .1], .015);
  for (const x of [-L / 2 + .06, L / 2 - .06]) for (const y of [-W / 2 + .06, W / 2 - .06]) {
    prop.box('metal', frame, [x, y, H / 2], [.12, .12, H], .016);
  }
  for (const z of [.08, H - .06]) {
    for (const y of [-W / 2 + .05, W / 2 - .05]) prop.box('metal', frame, [0, y, z], [L - .14, .1, .12], .012);
    for (const x of [-L / 2 + .05, L / 2 - .05]) prop.box('metal', frame, [x, 0, z], [.1, W - .14, .12], .012);
  }
  const ribs = Math.max(2, Math.floor((L - .3) / .34));
  for (let i = 0; i < ribs; i++) {
    const x = -L / 2 + .2 + (L - .4) * (i + .5) / ribs;
    for (const y of [-1, 1]) prop.box('paint', rib_, [x, y * (W / 2 - .025), H / 2], [.14, .045, H - .26], .01);
    prop.box('paint', rib_, [x, 0, H - .012], [.13, W - .24, .024], .006);
  }
  for (const y of [-W * .24, -W * .06, W * .06, W * .24]) {
    prop.rod('metal', ALLOY, [L / 2 - .015, y, .14], [L / 2 - .015, y, H - .14], .016, .016, 6);
    prop.box('metal', ALLOY, [L / 2 - .012, y, H * .46], [.02, .1, .045], .006);
  }
};

/** A framed pit holding a horizontal machine with glowing ends; long axis along +X. */
export const machinePit: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#0c1417', [0, 0, .015], [L, W, .03], .004);
  for (const y of [-W / 2 + .06, W / 2 - .06]) {
    prop.box('paint', YELLOW, [0, y, .09], [L, .12, .12], .02);
    for (let x = -L / 2 + .3; x < L / 2 - .2; x += .55) prop.box('matte', BLACK, [x, y, .153], [.2, .11, .006], .001, .5);
  }
  for (const x of [-L / 2 + .06, -L * .18, L * .18, L / 2 - .06]) prop.box('paint', YELLOW, [x, 0, .1], [.09, W - .14, .08], .016);
  const r = Math.min(W * .26, H * .42), z = r + .1;
  prop.rod('metal', '#40515c', [-L * .36, 0, z], [L * .24, 0, z], r, r, 22);
  for (let i = 0; i < 6; i++) {
    const x = -L * .32 + i * L * .1;
    prop.rod('metal', i % 3 ? STEEL : '#b9772c', [x, 0, z], [x + .09, 0, z], r * 1.14, r * 1.14, 22);
  }
  prop.rod('metal', DARK, [L * .24, 0, z], [L * .38, 0, z], r, r * .5, 22);
  prop.rod('metal', DARK, [-L * .42, 0, z], [-L * .36, 0, z], r * .6, r, 22);
  for (const x of [-L * .44, L * .42]) {
    ball(prop, 'glow', '#38f0d2', [x, -W * .26, .13], [.14, .14, .1]);
    ball(prop, 'glow', '#38f0d2', [x, W * .26, .13], [.09, .09, .07]);
  }
  for (const y of [-W * .34, W * .34]) prop.tube('metal', '#6e7b84', [[-L * .3, y, .06], [-L * .3, y * .6, z], [L * .16, y * .6, z], [L * .24, y, .06]], .05);
};

/** Yellow chemical drums with black bands, filling the footprint. */
export const yellowDrums: Builder = (prop, { L, W, H }) => {
  const d = Math.min(.66, Math.max(.45, Math.min(L, W) * .62));
  const nx = Math.max(1, Math.floor(L / d)), ny = Math.max(1, Math.floor(W / d));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = -L / 2 + L * (i + .5) / nx + (noise(i, j) - .5) * .05, y = -W / 2 + W * (j + .5) / ny + (noise(j, i) - .5) * .05;
    const r = Math.min(d / 2 - .03, L / nx / 2 - .02, W / ny / 2 - .02), h = H * (noise(i, j, 2) > .75 ? .86 : 1);
    prop.lathe('paint', '#e2b51e', [x, y, 0], [[0, 0], [r, 0], [r, h - .02], [r * .93, h], [r * .88, h - .035], [0, h - .035]], 18);
    for (const z of [h * .3, h * .66]) prop.lathe('paint', BLACK, [x, y, z], [[r * 1.03, 0], [r * 1.03, .07], [r, .07]], 18);
    prop.rod('metal', DARK, [x + r * .4, y, h - .035], [x + r * .4, y, h - .005], .05, .05, 10);
  }
};

/** Low dock or quay lamp: a teal lens on a stubby post. */
export const dockLight: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2;
  prop.lathe('metal', DARK, [0, 0, 0], [[0, 0], [r, 0], [r * .8, .06], [r * .45, H * .6], [0, H * .6]], 12);
  ball(prop, 'glow', '#4ff5da', [0, 0, H * .72], [r * .62, r * .62, H * .28]);
  prop.lathe('metal', STEEL, [0, 0, H * .86], [[r * .5, 0], [r * .3, H * .14], [0, H * .14]], 12);
};

const rockShape = () => { const g = new THREE.DodecahedronGeometry(.5, 0); g.computeVertexNormals(); return g; };

/** A few large broken blocks, partly sunk, strung along the footprint; variant 1 has one large boulder. */
export const rubble: Builder = (prop, { L, W, H, variant }) => {
  const rock = (x: number, y: number, sx: number, sy: number, sz: number, seed: number) =>
    prop.instance('lair-rock', rockShape, 'matte', ['#8b9096', '#6a7076', '#9a958c', '#54595e'][Math.floor(noise(seed, 1) * 4)],
      matrix(x, y, sz * .22, noise(seed, 2) * 3, noise(seed, 3) * .8 - .4, noise(seed, 4) * .8 - .4, [sx, sy, sz]));
  if (variant === 1) {
    rock(0, 0, L * .62, W * .62, H, 3);
    rock(L * .24, W * .18, L * .34, W * .38, H * .7, 9);
    rock(-L * .24, -W * .16, L * .36, W * .32, H * .55, 15);
  }
  const long = Math.max(L, W), short = Math.min(L, W);
  const n = variant === 1 ? 5 : Math.min(9, Math.max(6, Math.round(long * 1.7)));
  for (let i = 0; i < n; i++) {
    // Sizes run from a hand's width to most of a metre, big and small mixed along the run.
    const s = Math.min(short, .3 + .6 * noise(i, 5) ** 1.5);
    const along = ((i + .5) / n - .5 + (noise(i, 6) - .5) * .7 / n) * Math.max(0, long - s);
    const across = (noise(i, 7) - .5) * Math.max(0, short - s);
    const [x, y] = L >= W ? [along, across] : [across, along];
    rock(x, y, s, s * (.6 + noise(i, 8) * .4), Math.min(H, s * (.45 + noise(i, 9) * .35)), i + 20);
  }
};
