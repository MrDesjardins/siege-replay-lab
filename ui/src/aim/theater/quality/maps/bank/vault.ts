/**
 * Basement models: the vault door and deposit boxes, gold, the armoured trucks and the
 * garage and tunnel fittings. Local frame: +X front, +Y left, +Z up, origin on the floor at
 * the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const STEEL = '#9aa2a8', STEEL_DARK = '#5d666d', BRASS = '#c39b45', GOLD = '#e0b53c', IRON = '#232528', CREAM = '#e9ddba',
  RED = '#8e1f1c', WHITE = '#dcdcd6', YELLOW = '#d9a520', TYRE = '#17181a', CONCRETE = '#8d8a83';

const cube = () => new THREE.BoxGeometry(1, 1, 1);
const rock = () => { const g = new THREE.DodecahedronGeometry(.5, 0); g.computeVertexNormals(); return g; };
/** A cast bar: a box with sloped sides. */
const bar = () => {
  const g = new THREE.CylinderGeometry(.62, .72, 1, 4, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 4);
  g.computeVertexNormals();
  return g;
};

function goldBar(prop: Prop, x: number, y: number, z: number, yaw: number, seed: number) {
  prop.instance('bank-bar', bar, 'metal', noise(seed, 3) > .5 ? GOLD : '#c99a2e', matrix(x, y, z + .03, yaw, 0, 0, [.24, .1, .06]));
}

/** Safe deposit boxes: a steel case whose +X face is a grid of small doors with brass locks. */
export const depositWall: Builder = (prop, { L, W, H }) => {
  prop.box('metal', STEEL_DARK, [-.02, 0, H / 2], [L - .04, W, H], .016);
  prop.box('metal', BRASS, [0, 0, H - .02], [L, W, .04], .008);
  const cols = Math.max(2, Math.round(W / .3)), rows = Math.max(2, Math.round((H - .12) / .24));
  const w = (W - .06) / cols, h = (H - .12) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const y = -W / 2 + .03 + (i + .5) * w, z = .06 + (j + .5) * h;
    const open = noise(i, j, W) > .94;
    prop.instance('bank-unit', cube, 'metal', open ? IRON : (i + j) % 2 ? STEEL : '#8b9399',
      matrix(L / 2 - .03, y, z, 0, 0, 0, [.02, w - .025, h - .025]));
    prop.instance('bank-unit', cube, 'metal', BRASS, matrix(L / 2 - .012, y + w * .22, z, 0, 0, 0, [.012, .035, .035]));
  }
};

/** The round vault door, standing open: a thick steel disc with bolts and a spoked wheel. */
export const vaultDoor: Builder = (prop, { L, W, H }) => {
  const r = Math.min(W / 2 - .04, H / 2 - .02), t = Math.min(.26, L * .55), z = r + .03, x = -L / 2 + t / 2 + .04;
  prop.rod('metal', STEEL_DARK, [x - t / 2, 0, z], [x + t / 2, 0, z], r, r, 32);
  prop.rod('metal', STEEL, [x + t / 2, 0, z], [x + t / 2 + .04, 0, z], r * .9, r * .9, 32);
  prop.rod('metal', '#b9c0c5', [x + t / 2 + .04, 0, z], [x + t / 2 + .07, 0, z], r * .55, r * .55, 28);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7;
    prop.rod('metal', BRASS, [x + t / 2, Math.cos(a) * r * .76, z + Math.sin(a) * r * .76],
      [x + t / 2 + .09, Math.cos(a) * r * .76, z + Math.sin(a) * r * .76], .05, .04, 10);
  }
  const hub = x + t / 2 + .14, ring: P3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    ring.push([hub, Math.cos(a) * r * .34, z + Math.sin(a) * r * .34]);
    if (i % 4 === 0) prop.rod('metal', '#d5d9dc', [hub, 0, z], [hub, Math.cos(a) * r * .46, z + Math.sin(a) * r * .46], .024, .024, 8);
  }
  prop.tube('metal', '#d5d9dc', ring, .032, .05, 6, true);
  prop.rod('metal', IRON, [x + t / 2, 0, z], [hub + .03, 0, z], .09, .07, 12);
  // Hinge post on the +Y side.
  prop.rod('metal', IRON, [x, r + .02, .02], [x, r + .02, z + r * .7], .045, .045, 10);
  for (const k of [.45, 1.5]) prop.box('metal', STEEL_DARK, [x, r * .8, z * k], [t + .06, r * .42, .12], .02);
};

/** A pale display table with a brass edge. variant 0: a dark holdall and a few notes; 1: banknote bundles. */
export const vaultTable: Builder = (prop, { L, W, H, variant }) => {
  const top = Math.min(.85, H - .12);
  prop.box('paint', '#b79f68', [0, 0, (top - .08) / 2], [L - .14, W - .14, top - .08], .03);
  prop.box('metal', BRASS, [0, 0, top - .06], [L, W, .05], .012);
  prop.box('paint', CREAM, [0, 0, top - .015], [L - .07, W - .07, .045], .014);
  if (variant % 2) {
    for (let i = 0; i < 22; i++) {
      const x = (noise(i, 31) - .5) * (L - .3), y = (noise(i, 32) - .5) * (W - .35);
      prop.box('matte', i % 2 ? '#86a67f' : '#a5bd97', [x, y, top + .032 + (i % 3) * .03], [.17, .085, .045], .006, noise(i, 33) * 3);
    }
    return;
  }
  prop.box('matte', IRON, [.02, W * .18, top + .1], [L * .34, W * .3, .18], .07, .5);
  prop.tube('rubber', '#111214', [[-L * .08, W * .12, top + .17], [0, W * .18, top + .25], [L * .1, W * .24, top + .17]], .016, .06, 6);
  for (let i = 0; i < 6; i++) goldBar(prop, (noise(i, 1) - .5) * L * .5, -W * .2 + (noise(i, 2) - .5) * W * .2, top + .01, noise(i, 4) * 3, i);
};

/** Open steel rack of gold bars, stock facing +X. */
export const goldRack: Builder = (prop, { L, W, H }) => {
  for (const x of [-L / 2 + .03, L / 2 - .03]) for (const y of [-W / 2 + .03, 0, W / 2 - .03]) {
    prop.box('metal', STEEL_DARK, [x, y, H / 2], [.05, .05, H], .008);
  }
  for (let level = 0; level < 3; level++) {
    const z = .18 + level * (H - .3) / 2;
    prop.box('metal', STEEL, [0, 0, z], [L, W, .035], .006);
    const n = Math.floor((W - .12) / .15), deep = Math.max(1, Math.floor((L - .06) / .28));
    for (let i = 0; i < n; i++) for (let k = 0; k < deep; k++) {
      if (noise(i, k, level) < .2) continue;
      const y = -W / 2 + .1 + (i + .5) * (W - .2) / n, x = -L / 2 + .04 + (k + .5) * (L - .08) / deep;
      goldBar(prop, x, y, z + .02, 0, i + k * 17);
      if (noise(i, k, level + 5) > .5) goldBar(prop, x, y, z + .085, 0, i + 90);
    }
  }
};

/** A pallet of stacked bars. */
export const goldStack: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#8a6a42', [0, 0, .06], [L, W, .12], .012);
  const layers = Math.max(2, Math.floor((H - .12) / .062));
  for (let level = 0; level < layers; level++) {
    const nx = Math.max(1, Math.floor((L - .06 - level * .04) / .26)), ny = Math.max(1, Math.floor((W - .06 - level * .04) / .12));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      goldBar(prop, (i - (nx - 1) / 2) * .26, (j - (ny - 1) / 2) * .12, .12 + level * .06, 0, i * 7 + j + level);
    }
  }
};

/** Bars and notes spilled over the floor. */
export const goldScatter: Builder = (prop, { L, W }) => {
  const count = Math.min(60, Math.max(10, Math.round(L * W * 10)));
  for (let i = 0; i < count; i++) {
    const u = (noise(i, 1, L) + noise(i, 2, W)) / 2 - .5, v = (noise(i, 3, W) + noise(i, 4, L)) / 2 - .5;
    goldBar(prop, u * (L - .3), v * (W - .3), noise(i, 6) * .03, noise(i, 5) * 6.3, i);
  }
};

/** An armoured cash truck: white cab at +X, red box body behind it. */
export const boxTruck: Builder = (prop, { L, W, H }) => {
  const cab = Math.min(1.8, L * .3), body = L - cab - .08, floor = .55;
  prop.box('metal', IRON, [-.05, 0, floor - .1], [L - .2, W * .62, .22], .03);
  prop.box('paint', RED, [-L / 2 + body / 2, 0, (floor + H) / 2], [body, W - .08, H - floor], .08);
  prop.box('paint', '#a12a24', [-L / 2 + body / 2, 0, H + .012], [body - .16, W - .26, .03], .012);
  for (let i = 1; i < 4; i++) prop.box('metal', '#6e1a17', [-L / 2 + i * body / 4, 0, H + .02], [.05, W - .2, .035], .008);
  for (const y of [-W / 2 + .03, W / 2 - .03]) prop.box('paint', CREAM, [-L / 2 + body / 2, y, floor + (H - floor) * .55], [body - .2, .012, .22], .003);
  prop.side('paint', WHITE, [[L / 2 - cab, floor - .1], [L / 2, floor - .1], [L / 2, floor + .55], [L / 2 - .38, H - .25],
    [L / 2 - cab, H - .2]], W - .14, .09);
  prop.box('glass', '#2b3d4a', [L / 2 - .24, 0, (floor + .55 + H - .25) / 2 + .02], [.04, W - .36, (H - floor - .85)], .006, 0, -.45);
  prop.box('paint', WHITE, [L / 2 - cab / 2 - .2, 0, H - .14], [cab - .5, W - .24, .06], .02);
  for (const x of [-L / 2 + .75, L / 2 - .75]) for (const y of [-1, 1]) {
    prop.rod('rubber', TYRE, [x, y * (W / 2 - .28), .42], [x, y * (W / 2 - .02), .42], .42, .42, 18);
    prop.rod('metal', STEEL, [x, y * (W / 2 - .02), .42], [x, y * (W / 2 - .005), .42], .2, .2, 14);
  }
  for (const y of [-1, 1]) {
    prop.box('glow', '#ffe9b0', [L / 2 - .006, y * (W / 2 - .35), floor + .12], [.01, .22, .12], .002);
    prop.box('glow', '#d93227', [-L / 2 + .006, y * (W / 2 - .2), floor + .15], [.012, .1, .2], .002);
    prop.box('matte', IRON, [L / 2 - cab + .05, y * (W / 2 - .05), H * .6], [.08, .09, .28], .02);
  }
};

/** A garage column with its hazard-painted foot, cut at the model height. */
export const garageColumn: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2;
  prop.lathe('matte', CONCRETE, [0, 0, 0], [[0, 0], [r * .82, 0], [r * .82, H], [0, H]], 18);
  prop.lathe('paint', '#d9822b', [0, 0, 0], [[0, 0], [r, 0], [r, .5], [r * .84, .55], [0, .55]], 18);
  prop.lathe('paint', IRON, [0, 0, .55], [[0, 0], [r * .85, 0], [r * .85, .16], [0, .16]], 18);
  prop.lathe('metal', STEEL_DARK, [0, 0, H - .05], [[0, 0], [r * .9, 0], [r * .9, .05], [0, .05]], 18);
};

/** Yellow concrete barrier blocks end to end along the width. */
export const yellowBarrier: Builder = (prop, { L, W, H }) => {
  const n = Math.max(1, Math.round(W / .72)), bay = W / n;
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + (i + .5) * bay, w = bay - .08;
    prop.box('paint', YELLOW, [0, y, H * .5], [L * .72, w, H], .06);
    prop.box('paint', YELLOW, [0, y, H * .2], [L, w, H * .4], .05);
    prop.box('matte', IRON, [0, y, H * .72], [L * .74, w * .3, H * .1], .004);
  }
};

/** A parking gate: post and striped arm along the width. */
export const gateArm: Builder = (prop, { L, W, H }) => {
  prop.box('paint', YELLOW, [0, -W / 2 + .14, H / 2], [Math.min(L, .26), .26, H], .03);
  const n = Math.max(3, Math.round((W - .3) / .35)), step = (W - .3) / n;
  for (let i = 0; i < n; i++) {
    prop.box('paint', i % 2 ? '#c0392b' : WHITE, [0, -W / 2 + .3 + (i + .5) * step, H - .1], [.07, step, .1], .008);
  }
  prop.box('matte', IRON, [0, W / 2 - .06, (H - .15) / 2], [.08, .08, H - .15], .012);
};

/** Broken masonry and earth. */
export const rubble: Builder = (prop, { L, W, H }) => {
  const count = Math.min(70, Math.max(12, Math.round(L * W * 7)));
  const tones = ['#7d7468', '#968b7a', '#5e564c', '#a2907a', '#6f5944'];
  for (let i = 0; i < count; i++) {
    const u = (noise(i, 1, L) + noise(i, 2, W)) / 2 - .5, v = (noise(i, 3, W) + noise(i, 4, L)) / 2 - .5;
    const size = Math.min(H * 1.3, .12 + noise(i, 5) * .34);
    prop.instance('bank-rock', rock, 'matte', tones[i % tones.length],
      matrix(u * (L - size), v * (W - size), size * .25, noise(i, 6) * 6, noise(i, 7) * .5, 0, [size, size * (.7 + noise(i, 8) * .4), size * .55]));
  }
};

/** A large round access shaft lid ring set in the tunnel floor. */
export const pipeMouth: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2 - .06, ring: P3[] = [];
  for (let i = 0; i < 20; i++) ring.push([Math.cos(i * Math.PI / 10) * r, Math.sin(i * Math.PI / 10) * r, H - .07]);
  prop.tube('metal', '#c9c2b2', ring, .06, .1, 8, true);
  prop.lathe('metal', STEEL_DARK, [0, 0, 0], [[r - .02, 0], [r + .03, 0], [r + .03, H - .08], [r - .02, H - .08]], 24);
  prop.lathe('matte', '#16130f', [0, 0, .02], [[0, 0], [r - .03, 0], [r - .03, .02], [0, .02]], 20);
  for (let i = -2; i <= 2; i++) prop.box('metal', IRON, [0, i * r * .34, .08], [r * 1.5, .05, .04], .006);
};

/** Lift guide rails and cross beams on the shaft walls; the long side is the width. */
export const liftGuides: Builder = (prop, { L, W, H }) => {
  for (const y of [-W / 2 + .08, 0, W / 2 - .08]) {
    prop.box('metal', '#77858c', [0, y, H / 2], [Math.min(L, .16), .09, H], .012);
    for (let k = 1; k < 4; k++) prop.box('metal', IRON, [0, y, k * H / 4], [L, .16, .05], .006);
  }
  for (const z of [.12, H * .55]) prop.box('metal', '#8a5a34', [0, 0, z], [.07, W - .1, .1], .012);
};
