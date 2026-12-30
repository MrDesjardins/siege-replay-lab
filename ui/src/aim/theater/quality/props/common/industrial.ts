/** Storage yard and plant room: crates, cartons, barrels, pallets, machines and pipes. */
import * as THREE from 'three';
import { noise, type Builder, type P3, type Prop } from '../kit.ts';
import { barrel as cellarBarrel, drum as cellarDrum } from '../storage.ts';
import { variantOf } from './spec.ts';
import { ALLOY, BLACK, BRASS, CARTON, CHROME, DARK, PAPER, STEEL, TAPE, bays, block, chip, clamp, counted,
  mark, pick, reuse, soft, stick } from './util.ts';

/** A box placed by its centre and turned as one piece. */
function turned(x: number, y: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (dx: number, dy: number, z: number): P3 => [x + dx * c - dy * s, y + dx * s + dy * c, z];
}

function plankCrate(prop: Prop, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, seed = 0, open = false) {
  const at = turned(x, y, yaw);
  const tone = pick(['#a98356', '#b59266', '#9a764b'], seed), dark = '#6d4f31';
  const t = clamp(Math.min(sx, sy, sz) * .09, .025, .065);
  if (!open) prop.box('wood', '#4a3522', at(0, 0, z + sz / 2), [sx - t * 2, sy - t * 2, sz - t * 2], .004, yaw);
  else prop.box('wood', '#6d4f31', at(0, 0, z + t), [sx - t, sy - t, t], .004, yaw);
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('wood', dark, at(i * (sx / 2 - t / 2), j * (sy / 2 - t / 2), z + sz / 2), [t, t, sz], .006, yaw);
  const boards = counted(sz, .2, 2, 5), h = sz / boards;
  for (let k = 0; k < boards; k++) for (const i of [-1, 1]) {
    chip(prop, 'wood', tone, at(i * (sx / 2 - t * .3), 0, z + h * (k + .5)), [t * .5, sy - t * 1.6, h - .012], yaw);
    chip(prop, 'wood', tone, at(0, i * (sy / 2 - t * .3), z + h * (k + .5)), [sx - t * 1.6, t * .5, h - .012], yaw);
  }
  if (!open) {
    const lid = counted(sy, .18, 2, 7);
    for (let k = 0; k < lid; k++) chip(prop, 'wood', tone, at(0, -sy / 2 + sy * (k + .5) / lid, z + sz - t * .3), [sx - .008, sy / lid - .012, t * .55], yaw);
    for (const i of [-1, 1]) prop.box('wood', dark, at(i * (sx / 2 - t * .9), 0, z + sz - t * .12), [t, sy - .006, t * .24], .002, yaw);
  } else {
    // Straw packing and a few bottles of something.
    prop.box('matte', '#c8aa62', at(0, 0, z + sz * .45), [sx - t * 2.4, sy - t * 2.4, sz * .35], .01, yaw);
    for (let i = 0; i < 14; i++) prop.box('matte', '#d8bd76', at((noise(seed, i) - .5) * (sx - t * 5), (noise(i, seed) - .5) * (sy - t * 5), z + sz * .65), [.11, .012, .012], 0, noise(i, 3) * 3);
    for (const i of [-1, 1]) for (const j of [-1, 1]) prop.rod('glass', '#2b5a3a', at(i * sx * .18, j * sy * .18, z + sz * .55), at(i * sx * .18, j * sy * .18, z + sz * .86), Math.min(.045, sx * .1), .016, 8);
  }
  // Diagonal brace and stencil on the long faces.
  for (const j of [-1, 1]) {
    const run = sx - t * 2.4;
    prop.box('wood', dark, at(0, j * (sy / 2 - t * .12), z + sz / 2), [Math.hypot(run, sz - t * 2.4), t * .24, t * .8], .002, yaw, -Math.atan2(sz - t * 2.4, run));
  }
  prop.box('matte', '#3a3128', at(sx / 2 - t * .02, 0, z + sz * .62), [t * .1, sy * .34, sz * .12], 0, yaw);
}

function armyCrate(prop: Prop, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, seed = 0) {
  const at = turned(x, y, yaw), body = pick(['#56603a', '#4c5636', '#625f40'], seed);
  prop.box('paint', body, at(0, 0, z + sz * .4), [sx - .03, sy - .03, sz * .8 - .006], .025, yaw);
  prop.box('paint', body, at(0, 0, z + sz * .9), [sx - .008, sy - .008, sz * .2 - .006], .025, yaw);
  prop.box('matte', BLACK, at(0, 0, z + sz * .8), [sx - .06, sy - .06, .016], .002, yaw);
  for (const i of [-1, 1]) {
    for (const j of [-.28, .28]) {
      chip(prop, 'paint', '#3c4429', at(j * sx, i * (sy / 2 - .014), z + sz * .42), [sx * .08, .024, sz * .72], yaw);
      chip(prop, 'metal', '#8a8f86', at(j * sx, i * (sy / 2 - .006), z + sz * .79), [sx * .07, .012, sz * .12], yaw);
    }
    prop.tube('rubber', BLACK, [at(i * (sx / 2 - .02), -sy * .16, z + sz * .6), at(i * (sx / 2 - .012), -sy * .1, z + sz * .52), at(i * (sx / 2 - .012), sy * .1, z + sz * .52), at(i * (sx / 2 - .02), sy * .16, z + sz * .6)], .01, .03, 6);
  }
  prop.box('matte', '#d7cf9a', at(sx / 2 - .0145, 0, z + sz * .32), [.004, sy * .42, sz * .16], 0, yaw);
  prop.box('matte', '#d7cf9a', at(0, -sy * .12, z + sz - .003), [sx * .3, sy * .26, .002], 0, yaw);
}

function flightCase(prop: Prop, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, seed = 0) {
  const at = turned(x, y, yaw), body = pick(['#3b4149', '#475059', '#5c3844'], seed), e = .022;
  prop.box('paint', body, at(0, 0, z + sz / 2), [sx - .02, sy - .02, sz - .02], .006, yaw);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    chip(prop, 'metal', ALLOY, at(i * (sx / 2 - e / 2), j * (sy / 2 - e / 2), z + sz / 2), [e, e, sz], yaw);
    for (const k of [0, 1]) chip(prop, 'metal', CHROME, at(i * (sx / 2 - e), j * (sy / 2 - e), z + e + k * (sz - e * 2)), [e * 2, e * 2, e * 2], yaw);
  }
  for (const h of [e / 2, sz * .68, sz - e / 2]) {
    for (const i of [-1, 1]) {
      chip(prop, 'metal', ALLOY, at(i * (sx / 2 - e / 2), 0, z + h), [e, sy - e, e], yaw);
      chip(prop, 'metal', ALLOY, at(0, i * (sy / 2 - e / 2), z + h), [sx - e, e, e], yaw);
    }
  }
  for (const j of [-.24, .24]) prop.box('metal', CHROME, at(sx / 2 - .008, j * sy, z + sz * .68), [.016, .07, .075], .004, yaw);
  prop.box('matte', PAPER, at(sx / 2 - .009, 0, z + sz * .38), [.003, sy * .26, sz * .18], 0, yaw);
}

const CRATE = [plankCrate, armyCrate, flightCase];

export const crate: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('crate', variant);
  CRATE[v](prop, 0, 0, 0, L, W, H, 0, v + 1);
};

/** Cells of a grid with a stack height in each; the first cell always reaches the top. */
function stacks(L: number, W: number, H: number, unit: number, tall: number, seed: number,
  make: (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, seed: number, top: boolean) => void) {
  const nx = counted(L, unit, 1, 3), ny = counted(W, unit, 1, 4), levels = counted(H, tall, 1, 3);
  const cx = L / nx, cy = W / ny, cz = H / levels;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const s = seed * 97 + i * 13 + j * 7 + 1;
    const count = i === 0 && j === 0 ? levels : Math.max(1, levels - Math.floor(noise(s, 1) * Math.min(levels, 2.6)));
    let z = 0;
    for (let k = 0; k < count; k++) {
      const shrink = .9 + noise(s, k, 2) * .06 - k * .025;
      const yaw = (noise(s, k, 3) - .5) * .14;
      // Keep a turned box inside its cell.
      const fitx = (cx * shrink - Math.abs(Math.sin(yaw)) * cy), fity = (cy * shrink - Math.abs(Math.sin(yaw)) * cx);
      make(-L / 2 + cx * (i + .5), -W / 2 + cy * (j + .5), z, Math.max(cx * .6, fitx), Math.max(cy * .6, fity), cz, yaw, s + k, k === count - 1);
      z += cz;
    }
  }
}

export const crateStack: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('crateStack', variant);
  stacks(L, W, H, .84, .66, v + 2, (x, y, z, sx, sy, sz, yaw, seed, top) => {
    if (v === 3) plankCrate(prop, x, y, z, sx, sy, sz, yaw, seed, top && noise(seed, 4) > .15);
    else CRATE[v](prop, x, y, z, sx, sy, sz, yaw, seed);
  });
};

function carton(prop: Prop, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, seed: number) {
  const at = turned(x, y, yaw), tone = pick([CARTON, '#8c6a45', '#b08657', '#9d7449'], seed);
  prop.box('matte', tone, at(0, 0, z + sz / 2), [sx, sy, sz - .004], .016, yaw);
  prop.box('matte', TAPE, at(0, 0, z + sz - .003), [sx * .97, Math.min(.065, sy * .22), .005], .001, yaw);
  for (const i of [-1, 1]) prop.box('matte', TAPE, at(i * (sx / 2 - .001), 0, z + sz * .86), [.003, Math.min(.065, sy * .22), sz * .26], 0, yaw);
  prop.box('matte', '#ddd7c6', at(sx / 2 + .0005, sy * .14, z + sz * .42), [.003, sy * .34, sz * .26], 0, yaw);
  for (let i = 0; i < 3; i++) prop.box('matte', '#3a332b', at(sx / 2 + .002, sy * .14, z + sz * (.48 - i * .06)), [.002, sy * (.24 - i * .04), sz * .018], 0, yaw);
  prop.box('matte', '#4a3f30', at(sx / 2 + .0005, -sy * .28, z + sz * .24), [.003, sy * .08, sz * .2], 0, yaw);
}

/** A slatted pallet .14 high with its top deck at z + .14. */
function deck(prop: Prop, x: number, y: number, z: number, L: number, W: number, yaw: number, seed: number) {
  const at = turned(x, y, yaw), tone = pick(['#b99a6b', '#a5875c', '#c2a577'], seed);
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) chip(prop, 'wood', '#8a6c45', at(i * (L / 2 - .06), j * (W / 2 - .06), z + .07), [.11, .11, .072], yaw);
  for (const j of [-1, 0, 1]) {
    chip(prop, 'wood', tone, at(0, j * (W / 2 - .06), z + .017), [L, .11, .034], yaw);
    chip(prop, 'wood', tone, at(j * (L / 2 - .06), 0, z + .114), [.11, W, .018], yaw);
  }
  const slats = counted(W, .14, 3, 9);
  for (let i = 0; i < slats; i++) chip(prop, 'wood', tone, at(0, -W / 2 + .05 + (W - .1) * i / (slats - 1), z + .1315), [L, .095, .017], yaw);
}

export const boxStack: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('boxStack', variant);
  if (v === 0) {
    stacks(L, W, H, .52, .38, 5, (x, y, z, sx, sy, sz, yaw, seed, top) => {
      // Some columns are two small cartons side by side.
      if (top && sy > .34 && noise(seed, 6) > .5) {
        for (const s of [-1, 1]) carton(prop, x, y + s * sy * .25, z, sx * .9, sy * .48, sz * (s > 0 ? 1 : .74), yaw, seed + s);
      } else carton(prop, x, y, z, sx, sy, sz, yaw, seed);
    });
  } else if (v === 1) {
    const nx = counted(L, .42, 1, 3), ny = counted(W, .36, 1, 7), nz = counted(H, .3, 1, 6);
    const sx = L / nx - .025, sy = W / ny - .025, sz = H / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const s = i * 11 + j * 5 + 2, count = i === 0 && j === 0 ? nz : Math.max(1, nz - Math.floor(noise(s, 1) * 2.4));
      for (let k = 0; k < count; k++) {
        const x = -L / 2 + L * (i + .5) / nx + (noise(s, k) - .5) * .014, y = -W / 2 + W * (j + .5) / ny + (noise(k, s) - .5) * .014, z = sz * k;
        const tone = pick(['#d8d2c0', '#cfc6ae', '#b9a37c'], s + k);
        block(prop, 'matte', tone, x - sx / 2 + .006, x + sx / 2 - .006, y - sy / 2 + .006, y + sy / 2 - .006, z, z + sz - .05, .008);
        block(prop, 'matte', tone, x - sx / 2, x + sx / 2, y - sy / 2, y + sy / 2, z + sz - .055, z + sz - .003, .008);
        chip(prop, 'matte', BLACK, [x + sx / 2 - .005, y, z + sz * .62], [.004, sy * .3, .028]);
        chip(prop, 'matte', PAPER, [x + sx / 2 - .005, y, z + sz * .3], [.004, sy * .56, sz * .28]);
        chip(prop, 'matte', pick(['#35597d', '#a52c24', '#3d6b4c'], s, k), [x + sx / 2 - .003, y - sy * .14, z + sz * .32], [.002, sy * .18, sz * .08]);
      }
    }
  } else {
    // Shrink-wrapped load on a pallet.
    deck(prop, 0, 0, 0, L, W, 0, 3);
    const nx = counted(L - .02, .4, 1, 3), ny = counted(W - .02, .4, 1, 6), nz = counted(H - .14, .32, 1, 6);
    const sx = (L - .06) / nx, sy = (W - .06) / ny, sz = (H - .146) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      if (k === nz - 1 && i + j > 0 && noise(i * 3 + j, 9) < .3) continue;
      carton(prop, -L / 2 + .03 + sx * (i + .5), -W / 2 + .03 + sy * (j + .5), .14 + sz * k, sx - .012, sy - .012, sz, 0, i + j * 3 + k * 7);
    }
    const top = .14 + sz * Math.max(1, nz - 1) * .92;
    for (const i of [-1, 1]) {
      for (const y of [-W * .3, W * .3]) block(prop, 'rubber', '#2d6fb0', i * (L / 2 - .024) - .004, i * (L / 2 - .024) + .004, y - .018, y + .018, .12, top, .001);
      for (const z of [.34, top * .72]) block(prop, 'glass', '#b9ced6', i * (L / 2 - .026) - .002, i * (L / 2 - .026) + .002, -W / 2 + .03, W / 2 - .03, z - .022, z + .022, .001);
    }
  }
};

export const barrel: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('barrel', variant);
  const nx = Math.max(1, Math.min(3, Math.floor(L / .56))), ny = Math.max(1, Math.min(3, Math.floor(W / .56)));
  const d = Math.min(L / nx, W / ny, .72) - .01, r = d / 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = -L / 2 + L * (i + .5) / nx, y = -W / 2 + W * (j + .5) / ny, s = i * 5 + j * 3 + v;
    const h = i + j === 0 ? H : H * (.9 + noise(s, 2) * .1);
    const from = mark(prop);
    if (v === 0 || v === 2) {
      // The cellar's steel drum or its capped drum, in this variant's colour.
      reuse(prop, v === 0 ? cellarBarrel : cellarDrum, { L: d, W: d, H: h - .045, variant: 0 },
        v === 0 ? { '#23282c': '#27598c', '#4b535a': '#3f77aa', '#69737a': '#9fb2c0' } : { '#3c4650': '#a3322a', '#656e76': '#7e2620', '#d98f86': '#d9d3c4' });
      for (const z of [h * .4, h * .53]) prop.lathe('paint', PAPER, [0, 0, z], [[r * .885, 0], [r * .885, h * .03]], 20);
      chip(prop, 'matte', '#e3b23c', [r * .885, 0, h * .66], [.006, r * .5, r * .5], 0, 0, Math.PI / 4);
    } else if (v === 1) {
      const radius = (t: number) => r * (.82 + .17 * Math.sin(t * Math.PI));
      prop.lathe('wood', '#8a5a33', [0, 0, 0], [[0, 0], ...Array.from({ length: 9 }, (_, k): [number, number] => [radius(k / 8), h * k / 8]), [r * .76, h], [r * .74, h - .035], [0, h - .035]], 24);
      for (const t of [.04, .24, .76, .96]) {
        const z = clamp(h * t, .02, h - .02);
        prop.lathe('metal', '#33363a', [0, 0, z - .022], [[radius((z - .022) / h) + .001, 0], [Math.min(r, radius(z / h) + .008), .022], [radius((z + .022) / h) + .001, .044]], 24);
      }
      for (let k = 0; k < 18; k++) {
        const a = k / 18 * Math.PI * 2;
        for (const [a0, a1] of [[0, .5], [.5, 1]] as const) stick(prop, 'matte', '#4f3019', [Math.cos(a) * radius(a0), Math.sin(a) * radius(a0), h * a0 + .01 * (1 - a0)], [Math.cos(a) * radius(a1), Math.sin(a) * radius(a1), h * a1 - .01 * a1], .004);
      }
      for (let k = -2; k <= 2; k++) chip(prop, 'matte', '#5c3a20', [0, k * r * .27, h - .033], [r * 1.3 * Math.cos(k * .42), .006, .003]);
      prop.lathe('metal', BRASS, [r * .3, 0, h - .035], [[0, 0], [.035, 0], [.03, .018], [0, .018]], 10);
    } else {
      prop.lathe('matte', '#8a4a2c', [0, 0, 0], [[0, 0], [r * .93, 0], [r * .93, h - .02], [r * .97, h - .02], [r * .97, h], [r * .89, h], [r * .87, h - .03], [0, h - .03]], 22);
      for (const z of [h * .3, h * .66]) prop.lathe('metal', '#6d3c26', [0, 0, z], [[r * .93, 0], [r, .02], [r * .93, .04]], 22);
      for (let k = 0; k < 16; k++) {
        const a = noise(s, k) * Math.PI * 2, z = .05 + noise(k, s) * (h - .2);
        chip(prop, 'matte', pick(['#6b7a80', '#b0673a', '#4f2b1a'], s, k), [Math.cos(a) * r * .928, Math.sin(a) * r * .928, z], [.006, .05 + noise(k, 3) * .09, .03 + noise(k, 5) * .1], a);
      }
      prop.lathe('metal', '#55504a', [r * .4, r * .2, h - .03], [[0, 0], [r * .14, 0], [r * .12, .02], [0, .02]], 10);
    }
    const move = new THREE.Matrix4().makeTranslation(x, y, 0);
    for (const part of prop.parts.slice(from[0])) part.geometry.applyMatrix4(move);
    for (const item of prop.instances.slice(from[1])) item.matrix.premultiply(move);
  }
};

export const pallet: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('pallet', variant);
  const nx = counted(W, .9, 1, 2), w = W / nx;
  const loaded = v > 0 && H >= .34;
  bays(nx, W).forEach((y, i) => {
    if (!loaded) {
      const count = clamp(Math.floor(H / .14), 1, i ? 4 : 11);
      for (let k = 0; k < count; k++) deck(prop, 0, y, k * .14, L * (k ? .97 : 1), (w - .02) * (k ? .97 : 1), k ? (noise(k, i) - .5) * .02 : 0, k + i);
      // A thin bare pallet still reaches H.
      return;
    }
    deck(prop, 0, y, 0, L, w - .02, 0, i);
    const room = H - .14;
    if (v === 1) {
      const gx = counted(L - .04, .42, 1, 3), gy = counted(w - .04, .42, 1, 3), gz = counted(room, .36, 1, 4);
      for (let a = 0; a < gx; a++) for (let b = 0; b < gy; b++) {
        const s = a * 7 + b * 3 + i, count = a + b === 0 && i === 0 ? gz : Math.max(1, gz - Math.floor(noise(s, 1) * 2));
        for (let k = 0; k < count; k++) carton(prop, -L / 2 + .02 + (L - .04) * (a + .5) / gx, y - w / 2 + .03 + (w - .06) * (b + .5) / gy, .14 + room * k / gz,
          (L - .04) / gx * .93, (w - .06) / gy * .93, room / gz, (noise(s, k) - .5) * .06, s + k);
      }
    } else {
      const layers = counted(room, .22, 1, 5), h = room / layers;
      for (let k = 0; k < layers; k++) {
        const across = k % 2 === 0, gx = across ? 2 : 3, gy = across ? 2 : 1;
        for (let a = 0; a < gx; a++) for (let b = 0; b < gy; b++) {
          if (k === layers - 1 && a + b > 1 && noise(a, b, i) < .5) continue;
          const sx = (L - .03) / gx, sy = (w - .05) / gy;
          const x = -L / 2 + .015 + sx * (a + .5), yy = y - w / 2 + .025 + sy * (b + .5);
          const tone = pick(['#cbb58a', '#bfa677', '#d4c299'], k + a * 3 + b);
          soft(prop, tone, [x, yy, .14 + h * (k + .5)], [sx * .96, sy * .96, h * .99], h * .42, { puff: h * .16, detail: 0, yaw: (noise(k, a, b) - .5) * .06 });
          chip(prop, 'matte', '#6a7f5a', [x, yy, .14 + h * (k + 1) - .012], [sx * .34, sy * .3, .004]);
        }
      }
    }
  });
  if (!loaded && H < .14) {
    const flat = new THREE.Matrix4().makeScale(1, 1, H / .14);
    for (const part of prop.parts) part.geometry.applyMatrix4(flat);
    for (const item of prop.instances) item.matrix.premultiply(flat);
  }
};

export const generator: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('generator', variant);
  const rear = -L / 2, front = L / 2;
  if (v === 0) {
    const frame = (s: number) => prop.tube('metal', DARK, [[rear + .03, s * (W / 2 - .03), .08], [rear + .03, s * (W / 2 - .03), H - .02], [front - .03, s * (W / 2 - .03), H - .02], [front - .03, s * (W / 2 - .03), .08]], .022, .09, 8, true);
    frame(-1); frame(1);
    for (const x of [rear + .03, front - .03]) for (const z of [H - .02, .08]) stick(prop, 'metal', DARK, [x, -W / 2 + .03, z], [x, W / 2 - .03, z], .02);
    soft(prop, '#e8a81e', [0, 0, H - .06 - H * .11], [L - .14, W - .12, H * .22], Math.min(.07, H * .1), { finish: 'paint' });
    prop.lathe('rubber', BLACK, [rear + L * .3, 0, H - .065], [[0, 0], [.05, 0], [.055, .02], [.04, .035], [0, .035]], 14);
    block(prop, 'metal', '#4a4f55', rear + .14, rear + L * .56, -W * .3, W * .26, .12, H * .66, .03);
    for (let i = 0; i < 7; i++) chip(prop, 'metal', '#6d747a', [rear + .2 + i * L * .045, -W * .02, H * .5], [.014, W * .6, H * .24]);
    prop.rod('metal', '#23262a', [rear + L * .74, -W * .28, H * .36], [rear + L * .74, W * .24, H * .36], Math.min(.17, H * .2), Math.min(.17, H * .2), 18);
    block(prop, 'paint', '#2d3136', front - .12, front - .05, -W * .34, W * .34, H * .34, H * .7, .016);
    for (let i = 0; i < 3; i++) prop.rod('matte', PAPER, [front - .052, -W * .2 + i * W * .2, H * .5], [front - .04, -W * .2 + i * W * .2, H * .5], .032, .032, 14);
    chip(prop, 'glow', '#4fe07a', [front - .045, W * .26, H * .63], [.008, .024, .024]);
    chip(prop, 'paint', '#c0392b', [front - .045, -W * .26, H * .63], [.02, .04, .04]);
    for (const y of [-W / 2 + .05, W / 2 - .05]) {
      prop.rod('rubber', BLACK, [rear + .14, y - .035, .09], [rear + .14, y + .035, .09], .09, .09, 16);
      prop.rod('metal', ALLOY, [rear + .14, y - .037, .09], [rear + .14, y + .037, .09], .035, .035, 10);
      block(prop, 'rubber', BLACK, front - .11, front - .05, y - .04, y + .02, 0, .06, .012);
    }
    prop.tube('metal', STEEL, [[rear + .18, W * .3, H * .5], [rear + .08, W * .3, H * .5], [rear + .08, W * .3, H * .25]], .028, .06, 8);
  } else if (v === 1) {
    const body = H * .8, green = '#4e6355';
    block(prop, 'metal', DARK, rear, front, -W / 2, W / 2, 0, .12, .02);
    block(prop, 'paint', green, rear + .03, front - .03, -W / 2 + .02, W / 2 - .02, .12, body, .035);
    block(prop, 'paint', '#3f5246', rear + .02, front - .02, -W / 2 + .01, W / 2 - .01, body, body + .035, .012);
    const panels = counted(L - .2, .55, 1, 4);
    for (let p = 0; p < panels; p++) {
      const x = rear + .1 + (L - .2) * (p + .5) / panels, w = (L - .2) / panels - .08;
      for (const s of [-1, 1]) {
        for (let k = 0; k < counted(body - .3, .065, 3, 14); k++) chip(prop, 'matte', '#1c2420', [x, s * (W / 2 - .019), .24 + k * .065], [w * .78, .006, .03]);
        chip(prop, 'metal', CHROME, [x + w * .44, s * (W / 2 - .014), body * .6], [.02, .012, .1]);
      }
    }
    block(prop, 'matte', '#2b3034', front - .035, front - .012, -W * .28, W * .28, body * .42, body * .86, .008);
    chip(prop, 'glow', '#59c9a0', [front - .009, 0, body * .74], [.004, W * .24, body * .12]);
    for (let i = 0; i < 4; i++) prop.rod('paint', ['#c0392b', '#3fa05a', PAPER, PAPER][i], [front - .012, -W * .18 + i * W * .12, body * .55], [front - .001, -W * .18 + i * W * .12, body * .55], .024, .02, 10);
    const ex = rear + L * .24;
    prop.rod('metal', '#595f64', [ex, -W * .14, body + .03], [ex, -W * .14, body + .06 + (H - body) * .2], .08, .08, 14);
    prop.tube('metal', '#6b5a4c', [[ex, -W * .14, body], [ex, -W * .14, H - .05], [Math.max(rear + .06, ex - .16), -W * .14, H - .05]], .045, .08, 10);
    for (let k = 0; k < 5; k++) chip(prop, 'matte', '#1c2420', [L * .14 + k * Math.min(.06, L * .065), 0, body + .036], [.025, W * .6, .004]);
    prop.lathe('paint', '#c0392b', [front - .18, W * .24, body + .035], [[0, 0], [.055, 0], [.05, .03], [0, .03]], 12);
  } else {
    // Boiler: insulated tank(s), burner box, gauges and pipework.
    const n = counted(L, 1.1, 1, 2), r = Math.min(W, L / n) / 2 - .06;
    bays(n, L - .04).forEach((x, i) => {
      for (let a = 0; a < 3; a++) prop.rod('metal', DARK, [x + Math.cos(a * 2.09) * r * .7, Math.sin(a * 2.09) * r * .7, .01], [x + Math.cos(a * 2.09) * r * .6, Math.sin(a * 2.09) * r * .6, .14], .03, .03, 8);
      const top = H - .18;
      prop.lathe('paint', i ? '#c9c6ba' : '#a5452f', [x, 0, .1], [[0, 0], [r * .7, .01], [r, .1], [r, top - .2], [r * .75, top - .12], [r * .3, top - .09], [0, top - .09]], 24);
      for (const z of [.3, top * .55, top - .12]) prop.lathe('metal', ALLOY, [x, 0, z], [[r * .995, 0], [r * 1.015, .02], [r * .995, .04]], 24);
      prop.tube('metal', '#8a5a3c', [[x, 0, top], [x, 0, H - .045], [x, W / 2 - .05, H - .045], [x, W / 2 - .05, .3]], .04, .1, 10);
      prop.tube('metal', STEEL, [[x + r * .4, -r * .6, top - .05], [x + r * .4, -W / 2 + .04, top - .05], [x + r * .4, -W / 2 + .04, .032]], .03, .08, 8);
      for (const z of [top * .66, top * .46]) {
        prop.rod('metal', BRASS, [x + r - .01, r * (z > top * .5 ? .18 : -.18), z], [x + r + .035, r * (z > top * .5 ? .18 : -.18), z], .06, .06, 16);
        prop.rod('paint', PAPER, [x + r + .035, r * (z > top * .5 ? .18 : -.18), z], [x + r + .039, r * (z > top * .5 ? .18 : -.18), z], .048, .048, 16);
        stick(prop, 'metal', BLACK, [x + r + .042, r * (z > top * .5 ? .18 : -.18), z], [x + r + .042, r * (z > top * .5 ? .18 : -.18) + .028, z + .022], .004);
      }
      prop.tube('metal', '#c0392b', Array.from({ length: 10 }, (_, k): P3 => [x + Math.cos(k * Math.PI / 5) * .08, W / 2 - .09 + Math.sin(k * Math.PI / 5) * .08, H * .5]), .012, .02, 6, true);
      block(prop, 'paint', '#31363c', x + r * .7, Math.min(front, x + r + .05), -.14, .14, .14, .42, .02);
      chip(prop, 'glow', '#ff8a2a', [Math.min(front, x + r + .05) - .001, 0, .24], [.004, .09, .04]);
    });
  }
};

export const pipeRun: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('pipeRun', variant);
  const alongX = L > W, long = alongX ? L : W, deep = Math.min(alongX ? W : L, .4);
  // s is the distance out from the wall: -X when running along Y, -Y when running along X.
  const wall = -(alongX ? W : L) / 2;
  const at = (u: number, s: number, z: number): P3 => alongX ? [u, wall + s, z] : [wall + s, u, z];
  const cube = (finish: 'metal' | 'paint' | 'matte', color: string, u0: number, u1: number, s0: number, s1: number, z0: number, z1: number, bevel = .006) => {
    const a = at(u0, s0, z0), b = at(u1, s1, z1);
    block(prop, finish, color, Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), z0, z1, bevel);
  };
  const brackets = Math.max(2, Math.round(long / 1.1) + 1);
  const spots = Array.from({ length: brackets }, (_, i) => -long / 2 + .14 + (long - .28) * i / (brackets - 1));
  if (v === 2) {
    const h = Math.min(.3, H), w = deep * .9, z0 = H - h + .06;
    cube('metal', '#9aa2a8', -long / 2, long / 2, deep - w, deep, z0, H + .06, .012);
    for (let u = -long / 2 + .02; u < long / 2; u += Math.max(.5, (long - .06) / counted(long, .9))) cube('metal', '#7d858b', u, Math.min(long / 2, u + .03), deep - w - .008, deep, z0 - .012, H + .072, .004);
    for (const u of long > 1.4 ? [-long * .27, long * .27] : [0]) {
      cube('matte', '#2b2f33', u - .18, u + .18, deep - .006, deep, z0 + h * .2, z0 + h * .8, .002);
      for (let k = 0; k < 4; k++) cube('metal', '#b9c0c5', u - .17, u + .17, deep - .012, deep, z0 + h * (.25 + k * .14), z0 + h * (.25 + k * .14) + .012, .002);
    }
    for (const u of spots) {
      cube('metal', STEEL, u - .015, u + .015, 0, deep - w, z0 + .02, z0 + .06, .003);
      cube('metal', STEEL, u - .015, u + .015, 0, .02, z0 - .05, H + .09, .003);
    }
    return;
  }
  const runs = [{ z: H, r: Math.min(.055, deep * .2), s: deep * .66, color: '#70777d' }, { z: H - .19, r: Math.min(.036, deep * .14), s: deep * .5, color: '#96603c' }];
  runs.forEach(({ z, r, s, color }, i) => {
    const end = long / 2 - r - .024 - i * .1;
    const pts: P3[] = v === 1 ? [at(-end, s, r), at(-end, s, z), at(end, s, z), at(end, s, r)]
      : [at(-long / 2 + r, 0.005 + r, z), at(-long / 2 + r + .08, s, z), at(long / 2 - r - .08, s, z), at(long / 2 - r, .005 + r, z)];
    prop.tube('metal', color, pts, r, .09, 10);
    for (const u of [-long * .22, long * .22]) prop.rod('metal', DARK, at(u - .022, s, z), at(u + .022, s, z), r + .022, r + .022, 16);
    for (const u of spots) {
      cube('metal', DARK, u - .016, u + .016, 0, s, z - .016, z + .016, .003);
      prop.rod('metal', ALLOY, at(u - .024, s, z), at(u + .024, s, z), r + .01, r + .01, 12);
    }
    if (v === 1) for (const e of [-1, 1]) prop.rod('metal', DARK, at(e * end, s, 0), at(e * end, s, .03), r + .022, r + .012, 14);
  });
  // Hand wheel and gauge.
  const { z, r, s } = runs[0], u = long * .06;
  const out = Math.min(deep - .006, s + r + .075);
  prop.rod('metal', BRASS, at(u, s, z), at(u, out, z), .022, .016, 10);
  const R = Math.min(.09, long * .1);
  prop.tube('paint', '#c0392b', Array.from({ length: 12 }, (_, k) => at(u + Math.cos(k * Math.PI / 6) * R, out - .008, clamp(z + Math.sin(k * Math.PI / 6) * R, z - R, H + .108))), .011, .02, 6, true);
  for (let k = 0; k < 3; k++) stick(prop, 'paint', '#c0392b', at(u + Math.cos(k * 1.047) * R, out - .008, z + Math.sin(k * 1.047) * R), at(u - Math.cos(k * 1.047) * R, out - .008, z - Math.sin(k * 1.047) * R), .008);
  const g = -long * .08;
  prop.rod('metal', BRASS, at(g, s, z), at(g, s, z + .06), .012, .012, 8);
  prop.rod('paint', PAPER, at(g, s - .018, z + .066), at(g, s + .018, z + .066), .045, .045, 16);
  if (v === 1 && H >= .75) cube('paint', '#6c747a', long * .22, long * .22 + Math.min(.24, long * .2), 0, Math.min(.12, deep * .6), H - .66, H - .34, .02);
};
