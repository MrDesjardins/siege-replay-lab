/**
 * Basement and medical models: filtration tanks, lab benches, reclining lab chairs, the
 * fume hood, toxin rig, canisters and privacy screens. Local frame: +X front, +Y left,
 * +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type Prop } from '../../props/kit.ts';

const DARK = '#24282e', STEEL = '#8e979f', ALLOY = '#c3cacf', WHITE = '#e4e8e8', BLUE = '#2f6db5', RED = '#a8322a',
  BLACK = '#121315', LEATHER = '#3b2a22', CURTAIN = '#7f98a6';

const flaskShape = () => new THREE.LatheGeometry([[0, 0], [.07, .004], [.062, .05], [.02, .12], [.02, .17], [0, .17]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 8).rotateX(Math.PI / 2);
const tubeShape = () => new THREE.CylinderGeometry(.016, .016, .16, 6).rotateX(Math.PI / 2).translate(0, 0, .08);
const LIQUIDS = ['#3fd2b4', '#8fd34a', '#e08a2e', '#4f9ee8', '#d9dfe2', '#c4475a'];

export function flask(prop: Prop, x: number, y: number, z: number, seed: number, scale = 1) {
  prop.instance('lair-flask', flaskShape, noise(seed, 4) > .4 ? 'glow' : 'glass', LIQUIDS[Math.floor(noise(seed, 2) * LIQUIDS.length)],
    matrix(x, y, z, noise(seed, 1) * 6, 0, 0, [scale, scale, scale]));
}

function tubeRack(prop: Prop, x: number, y: number, z: number, seed: number) {
  prop.box('metal', ALLOY, [x, y, z + .06], [.09, .3, .012], .003);
  prop.box('metal', ALLOY, [x, y, z + .006], [.09, .3, .012], .003);
  for (let i = 0; i < 5; i++) {
    prop.instance('lair-tube', tubeShape, 'glow', LIQUIDS[Math.floor(noise(seed, i) * LIQUIDS.length)],
      matrix(x, y - .11 + i * .055, z + .006));
  }
}

function microscope(prop: Prop, x: number, y: number, z: number) {
  prop.box('paint', WHITE, [x, y, z + .025], [.18, .14, .05], .012);
  prop.rod('paint', WHITE, [x - .06, y, z + .04], [x - .03, y, z + .28], .025, .022, 8);
  prop.rod('metal', DARK, [x - .03, y, z + .28], [x + .06, y, z + .38], .026, .02, 8);
  prop.box('metal', DARK, [x + .02, y, z + .13], [.1, .1, .014], .003);
}

/** A small screen on a foot, facing +X or (turn = -1) -X. */
function screen(prop: Prop, x: number, y: number, z: number, turn: number, tone = '#5fc0e8') {
  prop.box('metal', DARK, [x, y, z + .008], [.14, .18, .016], .004);
  prop.box('metal', DARK, [x, y, z + .09], [.022, .04, .16], .004);
  prop.box('matte', BLACK, [x, y, z + .27], [.035, .44, .28], .006);
  prop.box('glow', tone, [x + turn * .02, y, z + .27], [.004, .4, .24], .001);
  for (let i = 0; i < 3; i++) prop.box('glow', '#c4ecff', [x + turn * .023, y - .05 + i * .02, z + .33 - i * .055], [.003, .24 - i * .05, .016], .001);
}

/**
 * A lab bench with cabinets, a steel top and glassware. W is its length. Variant 1 is a
 * gas manifold bench with lying white cylinders; variant 2 is a low shelf unit of bottles;
 * variant 3 a plain dark work table with a few papers.
 */
export const labBench: Builder = (prop, { L, W, H, variant }) => {
  const top = Math.min(.9, H - .08);
  if (variant === 3) {
    prop.box('metal', '#3d444c', [0, 0, top - .04], [L, W, .08], .015);
    prop.box('matte', '#2b3037', [0, 0, top + .003], [L - .12, W - .12, .008], .002);
    for (const x of [-L / 2 + .1, L / 2 - .1]) for (const y of [-W / 2 + .1, W / 2 - .1]) {
      prop.box('metal', DARK, [x, y, (top - .08) / 2], [.09, .09, top - .08], .012);
    }
    for (let i = 0; i < 9; i++) {
      prop.box('matte', i % 3 ? '#d8d5c8' : '#7f9fb8', [(noise(i, 1) - .5) * (L - .5), (noise(i, 2) - .5) * (W - .5), top + .012],
        [.22, .3, .006], .002, noise(i, 3) * 3);
    }
    laptopLike(prop, -L * .18, W * .22, top + .008);
    flask(prop, L * .2, -W * .3, top + .008, 41);
    flask(prop, L * .1, -W * .26, top + .008, 42, .8);
    return;
  }
  const body = variant === 2 ? '#4c5560' : '#cfd5d8';
  prop.box('matte', DARK, [0, 0, .05], [L - .14, W - .08, .1], .008);
  prop.box('paint', body, [0, 0, (top - .05 + .1) / 2], [L - .06, W, top - .15], .02);
  const doors = Math.max(2, Math.round(W / .6));
  for (let i = 0; i < doors; i++) {
    const y = -W / 2 + W * (i + .5) / doors;
    for (const side of [-1, 1]) {
      prop.box('paint', variant === 2 ? '#5b6672' : '#dde2e4', [side * (L / 2 - .025), y, (top + .06) / 2], [.012, W / doors - .06, top - .26], .004);
      prop.box('metal', STEEL, [side * (L / 2 - .006), y, top - .2], [.012, W / doors * .5, .02], .003);
    }
  }
  prop.box('metal', variant === 1 ? '#6f7780' : '#aeb8bf', [0, 0, top - .025], [L, W, .05], .012);
  if (variant === 1) {
    const n = Math.max(2, Math.floor(W / .42));
    for (let i = 0; i < n; i++) {
      const y = -W / 2 + W * (i + .5) / n, r = Math.min(.12, W / n / 2.6), len = Math.min(L - .25, .95);
      prop.rod('paint', '#e9ecec', [-len / 2, y, top + r + .03], [len / 2, y, top + r + .03], r, r, 12);
      prop.rod('metal', i % 2 ? BLUE : RED, [len * .18, y, top + r + .03], [len * .26, y, top + r + .03], r * 1.06, r * 1.06, 12);
      prop.rod('metal', STEEL, [len / 2, y, top + r + .03], [len / 2 + .08, y, top + r + .03], r * .3, r * .3, 8);
    }
    prop.tube('metal', ALLOY, [[L * .3, -W / 2 + .2, top + .03], [L * .3, -W / 2 + .2, top + .34], [L * .3, W / 2 - .2, top + .34],
      [L * .3, W / 2 - .2, top + .03]], .022);
    return;
  }
  if (variant === 2) {
    for (const z of [top + .02, top + .3]) {
      prop.box('metal', STEEL, [0, 0, z + .28], [Math.min(L, .5), W - .04, .024], .006);
      for (let i = 0; i < Math.floor(W / .2); i++) {
        flask(prop, (noise(i, z) - .5) * .18, -W / 2 + .14 + i * .2, z + (z > top + .1 ? .0 : .0), i + Math.round(z * 10), 1.1);
      }
    }
    for (const y of [-W / 2 + .04, W / 2 - .04]) prop.box('metal', STEEL, [0, y, top + .3], [.05, .04, .6], .006);
    return;
  }
  // Variant 0: a working bench.
  const bays = Math.max(2, Math.round(W / .75));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + W * (i + .5) / bays, x = (i % 2 ? -1 : 1) * Math.min(.2, L * .18), z = top + .001;
    const what = (i + Math.floor(W * 3)) % 4;
    if (what === 0) screen(prop, -x, y, z, i % 2 ? -1 : 1);
    else if (what === 1) microscope(prop, x, y, z);
    else if (what === 2) tubeRack(prop, x, y, z, i + 3);
    else {
      prop.box('paint', WHITE, [x, y, z + .11], [.32, .34, .22], .03);
      prop.box('glow', '#63d9ff', [x + .17, y, z + .15], [.006, .18, .05], .001);
      prop.rod('metal', DARK, [x, y, z + .22], [x, y, z + .25], .11, .11, 16);
    }
    for (let k = 0; k < 3; k++) flask(prop, -x * .7 + (noise(i, k) - .5) * .16, y + (k - 1) * .11, z, i * 5 + k);
    prop.box('matte', '#d9d6ca', [x * .2, y + .18, z + .006], [.2, .27, .008], .002, noise(i, 9) - .5);
  }
};

function laptopLike(prop: Prop, x: number, y: number, z: number) {
  prop.box('metal', '#70767c', [x, y, z + .01], [.24, .34, .02], .005);
  prop.box('metal', '#565b60', [x - .13, y, z + .12], [.016, .34, .22], .004, 0, -.2);
  prop.box('glow', '#5aa8d8', [x - .12, y, z + .121], [.004, .3, .18], .001, 0, -.2);
}

/** Reclining lab chair. +X is the foot end, so the headrest is at -X. */
export const recliner: Builder = (prop, { L, W, H }) => {
  const seat = Math.min(.5, H * .45);
  prop.lathe('metal', STEEL, [0, 0, 0], [[0, 0], [W * .34, 0], [W * .3, .05], [.09, .09], [.08, seat - .14], [0, seat - .14]], 16);
  prop.box('metal', DARK, [0, 0, seat - .12], [L * .5, W * .55, .08], .02);
  const hip = -L * .08;
  prop.box('matte', LEATHER, [hip + L * .08, 0, seat - .02], [L * .3, W * .62, .13], .04);
  // Back rises towards the head; the leg rest drops a little towards the foot.
  const back = L * .36, rise = Math.min(H - seat - .12, back * .75), tilt = Math.atan2(rise, back);
  prop.box('matte', LEATHER, [hip - L * .07 - back / 2 * Math.cos(tilt), 0, seat + back / 2 * Math.sin(tilt)],
    [back, W * .6, .12], .04, 0, tilt);
  prop.box('matte', '#4a362b', [-L / 2 + .14, 0, seat + rise + .03], [.24, W * .4, .11], .045, 0, tilt);
  const leg = L / 2 - (hip + L * .23);
  prop.box('matte', LEATHER, [hip + L * .23 + leg / 2 - .02, 0, seat - .07], [leg, W * .5, .1], .035, 0, .18);
  prop.box('metal', ALLOY, [L / 2 - .05, 0, seat - .2], [.08, W * .5, .04], .012);
  for (const y of [-1, 1]) {
    prop.box('matte', BLACK, [hip + .02, y * (W * .39), seat + .1], [L * .34, W * .16, .07], .025);
    prop.box('metal', STEEL, [hip + .02, y * (W * .39), seat], [.06, .05, .2], .008);
  }
  // Restraint bands read as straps from above.
  for (const x of [hip + L * .08, hip + L * .31]) prop.box('matte', '#8a8f94', [x, 0, seat + .055], [.07, W * .66, .02], .006);
};

/** Horizontal filtration tank on two saddles; its axis runs along +X. */
export const filterTank: Builder = (prop, { L, W, H }) => {
  const r = Math.min(W * .46, H * .4), z = H - r - .1, half = L / 2 - r * .55;
  prop.rod('paint', WHITE, [-half, 0, z], [half, 0, z], r, r, 24);
  for (const s of [-1, 1]) {
    prop.rod('paint', WHITE, [s * half, 0, z], [s * (half + r * .35), 0, z], s > 0 ? r : r * .7, s > 0 ? r * .7 : r, 24);
    prop.rod('paint', '#c9d1d4', [s * (half + r * .35), 0, z], [s * (L / 2 - .01), 0, z], s > 0 ? r * .7 : r * .2, s > 0 ? r * .2 : r * .7, 24);
    prop.box('metal', DARK, [s * half * .62, 0, (z - r * .7) / 2], [.16, r * 1.7, z - r * .7], .02);
  }
  for (const x of [-half * .7, half * .7]) prop.rod('paint', BLUE, [x - .09, 0, z], [x + .09, 0, z], r * 1.025, r * 1.025, 24);
  prop.rod('metal', STEEL, [-.04, 0, z + r], [-.04, 0, H - .02], .075, .075, 12);
  prop.rod('metal', STEEL, [L * .22, 0, z + r - .02], [L * .22, 0, H], .045, .045, 8);
  prop.rod('paint', RED, [L * .22, 0, H - .045], [L * .22, 0, H - .012], .1, .1, 12);
  prop.box('glow', '#63e7ff', [-L * .17, 0, z + r + .006], [.16, .09, .012], .002);
  prop.tube('metal', ALLOY, [[-half, 0, z + r * .9], [-half, 0, H - .03], [half * .2, 0, H - .03], [half * .2, 0, z + r * .9]], .028);
};

/** Fume cupboard against a wall, glazed front at +X, with vials under a strip light. */
export const fumeHood: Builder = (prop, { L, W, H }) => {
  const bench = .88;
  prop.box('matte', DARK, [0, 0, .05], [L - .1, W - .06, .1], .008);
  prop.box('paint', '#55616a', [0, 0, (bench + .06) / 2], [L, W, bench - .1], .025);
  prop.box('metal', STEEL, [0, 0, bench], [L, W, .05], .01);
  prop.box('paint', '#69757e', [-L / 2 + .04, 0, (bench + H) / 2], [.08, W, H - bench], .012);
  for (const y of [-W / 2 + .04, W / 2 - .04]) prop.box('paint', '#69757e', [-.02, y, (bench + H - .16) / 2], [L - .08, .08, H - .16 - bench], .012);
  prop.box('paint', '#5e6a72', [-.04, 0, H - .09], [L - .08, W, .18], .03);
  prop.box('glow', '#dff6ff', [-.05, 0, H - .185], [L * .5, W * .8, .012], .002);
  prop.rod('metal', ALLOY, [-L * .2, 0, H], [-L * .2, 0, H + .24], .13, .13, 16);
  prop.box('glass', '#7fb8cc', [L / 2 - .09, 0, H - .42], [.014, W - .2, .3], .002);
  prop.box('metal', DARK, [L / 2 - .08, 0, H - .58], [.04, W - .18, .03], .006);
  for (let i = 0; i < Math.floor(W / .2); i++) flask(prop, -L * .12 + (noise(i, 2) - .5) * .25, -W / 2 + .18 + i * .2, bench + .03, i + 70, 1.15);
  for (let i = 0; i < 3; i++) {
    const y = -W / 2 + W * (i + .5) / 3;
    prop.box('metal', ALLOY, [L / 2 + .002, y, bench * .6], [.012, W / 3 - .1, .03], .003);
  }
};

/** The toxin apparatus: two drums, a manifold and a small console on a skid. +X is the front. */
export const toxinRig: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#4a5058', [0, 0, .04], [L, W, .08], .02);
  for (const x of [-L / 2 + .04, L / 2 - .04]) prop.box('metal', '#c9a02c', [x, 0, .09], [.06, W, .03], .006);
  const r = Math.min(L * .34, W * .14);
  for (const [i, y] of [-W * .28, -W * .02].entries()) {
    prop.lathe('paint', i ? '#d9dedf' : '#c6cbc0', [-L * .08, y, .08],
      [[0, 0], [r, 0], [r, H * .62], [r * .85, H * .72], [r * .2, H * .76], [0, H * .76]], 18);
    prop.lathe('paint', RED, [-L * .08, y, H * .34], [[r * 1.03, 0], [r * 1.03, .1], [r, .1]], 18);
    prop.tube('metal', ALLOY, [[-L * .08, y, H * .8], [-L * .08, y, H * .94], [-L * .08, W * .3, H * .94], [-L * .08, W * .3, H * .5]], .024);
    prop.rod('metal', RED, [-L * .08, y, H * .88], [-L * .08 + .07, y, H * .88], .06, .06, 10);
  }
  prop.box('paint', '#59636e', [0, W * .3, H * .28], [L * .7, W * .26, H * .4], .03);
  prop.box('glow', '#7fe05a', [L * .36, W * .3, H * .36], [.006, W * .16, H * .14], .001);
  for (let i = 0; i < 6; i++) {
    prop.box('glow', i % 3 ? '#ffb13c' : '#ff4a3a', [L * .36, W * .22 + i * .05, H * .18], [.006, .028, .028], .001);
  }
  for (let i = 0; i < 5; i++) flask(prop, L * .25 + (noise(i, 6) - .5) * .12, -W * .4 + i * .13, .08, i + 90, 1.3);
};

/** A cluster of small jars, cans and one carboy. */
export const canisters: Builder = (prop, { L, W, H }) => {
  const n = Math.max(5, Math.round(L * W * 7));
  for (let i = 0; i < n; i++) {
    const x = (noise(i, 3) - .5) * (L - .3), y = -W / 2 + .15 + (W - .3) * i / Math.max(1, n - 1);
    const r = .07 + noise(i, 5) * .07, h = H * (.35 + noise(i, 7) * .6);
    const tone = ['#e4e7e6', '#3f7fc4', '#b5453a', '#9aa4ab', '#d8b13c'][Math.floor(noise(i, 9) * 5)];
    prop.lathe('paint', tone, [x, y, 0], [[0, 0], [r, 0], [r, h * .82], [r * .45, h * .92], [r * .45, h], [0, h]], 12);
  }
};

/** Folding privacy screen; W is its run, L only its depth. */
export const medScreen: Builder = (prop, { L, W, H }) => {
  const panels = Math.max(3, Math.round(W / .55)), span = W / panels, sway = Math.max(0, L / 2 - .05);
  const at = (i: number): [number, number] => [(i % 2 ? sway : -sway), -W / 2 + .03 + (W - .06) * i / panels];
  for (let i = 0; i <= panels; i++) {
    const [x, y] = at(i);
    prop.rod('metal', ALLOY, [x, y, 0], [x, y, H], .022, .022, 8);
    prop.box('metal', STEEL, [x, y, .015], [Math.min(L, .2), .05, .03], .006);
  }
  for (let i = 0; i < panels; i++) {
    const [ax, ay] = at(i), [bx, by] = at(i + 1);
    const yaw = Math.atan2(by - ay, bx - ax), length = Math.hypot(bx - ax, by - ay);
    prop.box('matte', CURTAIN, [(ax + bx) / 2, (ay + by) / 2, (H + .28) / 2], [Math.min(length - .03, span + .1), .022, H - .36], .006, yaw);
    prop.rod('metal', ALLOY, [ax, ay, H - .02], [bx, by, H - .02], .016, .016, 6);
  }
};
