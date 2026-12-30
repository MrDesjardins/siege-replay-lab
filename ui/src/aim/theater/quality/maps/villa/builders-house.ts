/**
 * Ground-floor models: dining room, kitchen, gallery, library, studio and the hallways.
 * Local frame: +X front, +Y left, +Z up, origin on the floor at the centre of the footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const WALNUT = '#4a2a19', WALNUT_PALE = '#7b4b2a', LINEN = '#e8e2d2', CRIMSON = '#7c1f24', GILT = '#c79a3e',
  MARBLE = '#dedad0', MARBLE_SHADE = '#b9b4a8', IRON = '#232426', CHINA = '#f0ede4', GREEN = '#2f5236', BREAD = '#b9823f',
  CREAM = '#e4d8bc', SAGE = '#8ba08a';

const disc = (radius: number, height: number) => () => new THREE.CylinderGeometry(radius, radius, height, 14).rotateX(Math.PI / 2);

function candelabrum(prop: Prop, x: number, y: number, z: number) {
  prop.lathe('metal', GILT, [x, y, z], [[0, .002], [.08, .002], [.02, .04], [.018, .24], [.035, .26], [0, .26]], 10);
  for (const d of [-.13, 0, .13]) {
    if (d) prop.tube('metal', GILT, [[x, y, z + .14], [x, y + d, z + .17], [x, y + d, z + .26]], .012, .05, 6);
    prop.rod('paint', CHINA, [x, y + d, z + .26], [x, y + d, z + .36], .014, .014, 8);
    prop.lathe('glow', '#ffcc70', [x, y + d, z + .36], [[0, 0], [.018, .02], [0, .065]], 8);
  }
}

/** A carved dining chair whose sitter faces `yaw`. */
function chair(prop: Prop, x: number, y: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u: number, v: number, z: number): P3 => [x + u * c - v * s, y + u * s + v * c, z];
  for (const u of [-.18, .18]) for (const v of [-.18, .18]) prop.box('wood', WALNUT, at(u, v, .22), [.05, .05, .44], .012, yaw);
  prop.box('wood', WALNUT, at(0, 0, .44), [.45, .45, .05], .016, yaw);
  prop.box('matte', CRIMSON, at(.01, 0, .485), [.39, .39, .05], .022, yaw);
  for (const v of [-.18, .18]) prop.box('wood', WALNUT, at(-.2, v, .72), [.045, .05, .55], .012, yaw);
  prop.box('wood', WALNUT, at(-.205, 0, .97), [.05, .45, .12], .03, yaw);
  prop.box('matte', CRIMSON, at(-.2, 0, .72), [.035, .24, .34], .014, yaw);
}

/** A long laid table with a runner, place settings, candelabra and chairs on every side. */
export const diningTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.78, H);
  const long = W >= L;
  const length = long ? W : L, depth = long ? L : W;
  const tableDepth = Math.max(.7, depth - .9), tableLength = length - .9;
  const at = (u: number, v: number, z: number): P3 => long ? [v, u, z] : [u, v, z];
  const size = (run: number, across: number, z: number): P3 => long ? [across, run, z] : [run, across, z];
  for (const u of [-tableLength * .34, tableLength * .34]) {
    prop.lathe('wood', WALNUT, at(u, 0, 0), [[0, .002], [.28, .002], [.1, .09], [.07, .3], [.11, .46], [.08, top - .07], [0, top - .07]], 12);
  }
  prop.box('wood', WALNUT, at(0, 0, top - .035), size(tableLength, tableDepth, .07), .03);
  prop.box('matte', CRIMSON, at(0, 0, top + .004), size(tableLength + .02, tableDepth * .34, .008), .002);
  const seats = Math.max(2, Math.floor(tableLength / .62));
  const step = tableLength / seats;
  for (let i = 0; i < seats; i++) {
    const u = -tableLength / 2 + (i + .5) * step;
    for (const side of [-1, 1]) {
      const [px, py, pz] = at(u, side * (tableDepth / 2 - .17), top + .006);
      prop.instance('villa-plate', disc(.13, .012), 'paint', CHINA, matrix(px, py, pz));
      prop.instance('villa-plate-rim', disc(.075, .014), 'paint', '#a3b4bd', matrix(px, py, pz + .002));
      for (const d of [-.17, .17]) {
        const [fx, fy, fz] = at(u + d, side * (tableDepth / 2 - .17), top + .008);
        prop.box('metal', '#c9ccd0', [fx, fy, fz], size(.016, .17, .008), .002);
      }
      const [gx, gy] = at(u + .12, side * (tableDepth / 2 - .33), 0);
      prop.lathe('glass', '#dbe6ec', [gx, gy, top], [[0, .002], [.035, .002], [.006, .016], [.006, .08], [.035, .1], [.04, .15]], 9);
      const [cx, cy] = at(u, side * (tableDepth / 2 + .2), 0);
      chair(prop, cx, cy, long ? (side > 0 ? Math.PI : 0) : -side * Math.PI / 2);
    }
  }
  for (const u of [-tableLength * .24, tableLength * .24]) candelabrum(prop, ...at(u, 0, top));
  const [bx, by] = at(0, 0, 0);
  prop.lathe('paint', CHINA, [bx, by, top], [[0, .002], [.07, .002], [.03, .04], [.16, .11], [.15, .12], [0, .08]], 16);
  for (let i = 0; i < 10; i++) prop.instance('villa-fruit', () => new THREE.IcosahedronGeometry(.045, 1), 'paint',
    ['#b23a2a', '#d29a2f', '#6d8f34'][i % 3], matrix(bx + (noise(i, 1) - .5) * .18, by + (noise(i, 2) - .5) * .18, top + .12 + noise(i, 3) * .04));
};

/** A marble-topped kitchen island laid out with a board, loaves, greens, pans and crockery. */
export const kitchenIsland: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.92, H);
  prop.box('wood', '#1d130c', [0, 0, .05], [L - .2, W - .2, .1], .01);
  prop.box('paint', SAGE, [0, 0, (top - .05) / 2 + .03], [L - .14, W - .14, top - .12], .02);
  const long = W >= L;
  const run = long ? W : L;
  const panels = Math.max(2, Math.round(run / .7));
  for (let i = 0; i < panels; i++) {
    const s = -run / 2 + (i + .5) * run / panels;
    for (const side of [-1, 1]) {
      const depth = side * ((long ? L : W) / 2 - .065);
      prop.box('paint', '#a3b7a0', long ? [depth, s, top * .5] : [s, depth, top * .5],
        long ? [.014, run / panels - .14, top * .52] : [run / panels - .14, .014, top * .52], .004);
      prop.box('metal', GILT, long ? [depth + side * .02, s, top * .74] : [s, depth + side * .02, top * .74],
        long ? [.016, .14, .022] : [.14, .016, .022], .004);
    }
  }
  prop.box('paint', MARBLE, [0, 0, top - .03], [L, W, .06], .016);
  const at = (u: number, v: number, z: number): P3 => long ? [v * L, u * W, z] : [u * L, v * W, z];
  const [bx, by] = at(-.22, .04, 0);
  prop.box('wood', WALNUT_PALE, [bx, by, top + .02], [.5, .72, .04], .014);
  for (let i = 0; i < 3; i++) prop.loft('paint', BREAD, [0, 1, 2, 3].map(k => {
    const s = [-.17, -.1, .1, .17][k], r = [.035, .075, .075, .035][k];
    return Array.from({ length: 8 }, (_, j) => {
      const a = j / 8 * Math.PI * 2;
      return new THREE.Vector3(bx - .13 + i * .13 + Math.cos(a) * r * .75, by + s, top + .09 + Math.sin(a) * r);
    });
  }));
  const [vx, vy] = at(.2, -.1, 0);
  prop.lathe('wood', '#8d6038', [vx, vy, top], [[0, .002], [.15, .002], [.24, .12], [.22, .13], [0, .06]], 14);
  for (let i = 0; i < 14; i++) prop.instance('villa-veg', () => new THREE.IcosahedronGeometry(.055, 1), 'paint',
    ['#4f7a2c', '#c23b2a', '#d98a2b', '#3f5f26'][i % 4], matrix(vx + (noise(i, 1) - .5) * .28, vy + (noise(i, 2) - .5) * .28, top + .11 + noise(i, 3) * .05));
  const [px, py] = at(.34, .2, 0);
  prop.lathe('metal', '#a8643a', [px, py, top], [[0, .002], [.15, .002], [.17, .16], [.155, .16], [.14, .03], [0, .03]], 16);
  prop.box('metal', IRON, [px + .25, py, top + .13], [.2, .03, .02], .006);
  const [sx, sy] = at(.02, .24, 0);
  for (let i = 0; i < 5; i++) prop.instance('villa-plate', disc(.13, .012), 'paint', CHINA, matrix(sx, sy, top + .01 + i * .016));
  const [kx, ky] = at(.0, -.24, 0);
  for (let i = 0; i < 3; i++) prop.lathe('glass', ['#c9a24a', '#7a2a30', '#5f7d4a'][i], [kx + i * .14 - .14, ky, top],
    [[0, .002], [.055, .002], [.06, .17], [.03, .2], [.03, .24], [0, .24]], 10);
};

/** A draped marble figure on a stepped plinth. */
export const drapedStatue: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2;
  prop.box('paint', MARBLE_SHADE, [0, 0, .09], [r * 1.8, r * 1.8, .18], .03);
  prop.box('paint', MARBLE, [0, 0, .36], [r * 1.4, r * 1.4, .4], .045);
  prop.box('paint', MARBLE_SHADE, [0, 0, .58], [r * 1.65, r * 1.65, .06], .016);
  const base = .61, body = H - base;
  prop.lathe('paint', MARBLE, [0, 0, base], [[0, 0], [r * .7, 0], [r * .6, body * .2], [r * .4, body * .5], [r * .52, body * .66],
    [r * .3, body * .76], [r * .12, body * .8], [0, body * .8]], 14);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    prop.rod('paint', i % 2 ? MARBLE : '#cfcbc0', [Math.cos(a) * r * .64, Math.sin(a) * r * .64, base],
      [Math.cos(a + .25) * r * .36, Math.sin(a + .25) * r * .36, base + body * .5], r * .1, r * .05, 6);
  }
  prop.lathe('paint', MARBLE, [0, 0, base + body * .8], [[0, 0], [r * .2, .03], [r * .24, body * .09], [r * .18, body * .17], [0, body * .2]], 12);
  prop.tube('paint', MARBLE, [[0, r * .4, base + body * .66], [r * .4, r * .48, base + body * .52], [r * .5, r * .12, base + body * .6]], r * .085, .08, 6);
  prop.tube('paint', MARBLE, [[0, -r * .4, base + body * .66], [r * .1, -r * .6, base + body * .8], [r * .3, -r * .42, base + body * .92]], r * .085, .08, 6);
};

/** A console table holding a tall flower vase and two small ornaments. */
export const vaseStand: Builder = (prop, { L, W, H }) => {
  const top = .82;
  for (const x of [-L / 2 + .05, L / 2 - .05]) for (const y of [-W / 2 + .06, W / 2 - .06]) {
    prop.rod('wood', WALNUT, [x, y, 0], [x, y, top - .05], .022, .036, 8);
  }
  prop.box('wood', WALNUT_PALE, [0, 0, top - .03], [L, W, .06], .016);
  prop.box('wood', WALNUT, [0, 0, top - .11], [L - .08, W - .1, .1], .012);
  prop.lathe('paint', '#3f6b8c', [0, 0, top], [[0, .002], [.07, .002], [.13, .14], [.1, .24], [.04, .3], [.07, .36], [0, .34]], 16);
  for (let i = 0; i < 14; i++) {
    const a = noise(i, 1) * 6.3, d = noise(i, 2) * .17;
    const z = top + .42 + noise(i, 3) * Math.max(.05, H - top - .45);
    prop.rod('matte', GREEN, [0, 0, top + .3], [Math.cos(a) * d, Math.sin(a) * d, z], .008, .006, 5);
    prop.instance('villa-bloom', () => new THREE.IcosahedronGeometry(.045, 1), 'paint', i % 3 ? '#e9dcc8' : '#b9343a',
      matrix(Math.cos(a) * d, Math.sin(a) * d, z));
  }
  for (const s of [-1, 1]) prop.lathe('metal', GILT, [0, s * W * .34, top], [[0, .002], [.05, .002], [.015, .05], [.05, .14], [0, .14]], 10);
};

/** A painter's easel with a half-finished canvas, a palette and jars. +X is the painted side. */
export const easel: Builder = (prop, { L, W, H }) => {
  const x = -L * .12;
  for (const s of [-1, 1]) prop.rod('wood', WALNUT_PALE, [x + .1, s * W * .42, 0], [x - .05, s * W * .14, H - .08], .028, .022, 8);
  prop.rod('wood', WALNUT_PALE, [-L / 2 + .04, 0, 0], [x - .08, 0, H - .1], .028, .022, 8);
  prop.box('wood', WALNUT, [x + .1, 0, .72], [.09, W * .9, .05], .012);
  const tilt = -.14, mid = (H + .74) / 2, tall = H - .82;
  prop.box('paint', LINEN, [x + .04, 0, mid], [.04, W * .8, tall], .008, 0, tilt);
  const at = (y: number, z: number): P3 => [x + .072 - (z - mid) * .14, y, z];
  prop.box('paint', '#8fb0c8', at(0, mid + tall * .2), [.008, W * .72, tall * .44], .002, 0, tilt);
  prop.box('paint', '#5f7d4a', at(0, mid - tall * .18), [.012, W * .72, tall * .34], .002, 0, tilt);
  prop.box('paint', '#b5623a', at(W * .16, mid - tall * .02), [.014, W * .2, tall * .22], .002, .1, tilt);
  prop.box('paint', '#e2c264', at(-W * .2, mid + tall * .24), [.014, W * .14, tall * .14], .002, .3, tilt);
  prop.lathe('wood', '#c69c63', [L * .24, -W * .22, 0], [[0, .56], [.17, .56], [.17, .6], [0, .6]], 12);
  prop.rod('wood', WALNUT, [L * .24, -W * .22, 0], [L * .24, -W * .22, .56], .03, .03, 8);
  for (let i = 0; i < 6; i++) prop.instance('villa-dab', disc(.028, .012), 'paint', ['#b23a2a', '#2f5d8c', '#e2c264', '#3f7a46', '#f0ede4', '#4a2a19'][i],
    matrix(L * .24 + Math.cos(i) * .09, -W * .22 + Math.sin(i) * .09, .61));
  for (let i = 0; i < 3; i++) prop.lathe('glass', ['#9ab7c4', '#c08a4a', '#8aa07a'][i], [L * .28 + (i - 1) * .02, W * .12 + i * .11, 0],
    [[0, .002], [.045, .002], [.05, .13], [0, .13]], 10);
};

/** A lit memorial case: a walnut plinth, a glowing panelled bed and relics under a brass cage. */
export const litVitrine: Builder = (prop, { L, W, H }) => {
  const bed = H * .72;
  prop.box('wood', '#1f120b', [0, 0, .06], [L - .08, W - .08, .12], .012);
  prop.box('wood', WALNUT, [0, 0, (bed + .1) / 2], [L - .14, W - .14, bed - .1], .03);
  prop.box('wood', WALNUT_PALE, [0, 0, bed], [L, W, .08], .02);
  const nx = Math.max(2, Math.round(L / .55)), ny = Math.max(2, Math.round(W / .55));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    prop.box('glow', (i + j) % 2 ? '#ffe2a8' : '#fff0c8', [-L / 2 + .1 + (i + .5) * (L - .2) / nx, -W / 2 + .1 + (j + .5) * (W - .2) / ny, bed + .045],
      [(L - .2) / nx - .06, (W - .2) / ny - .06, .012], .003);
  }
  prop.box('metal', GILT, [0, 0, bed + .09], [L * .22, W * .5, .05], .014);
  prop.lathe('metal', GILT, [0, W * .12, bed + .11], [[0, 0], [.07, 0], [.03, .05], [.03, .1], [.1, .2], [.07, .24], [0, .24]], 12);
  prop.lathe('paint', MARBLE, [L * .04, -W * .16, bed + .11], [[0, 0], [.09, 0], [.05, .07], [.09, .17], [.06, .25], [0, .27]], 12);
  for (const x of [-L / 2 + .04, L / 2 - .04]) for (const y of [-W / 2 + .04, W / 2 - .04]) {
    prop.rod('metal', GILT, [x, y, bed + .02], [x, y, H], .022, .022, 8);
  }
  for (const x of [-L / 2 + .04, L / 2 - .04]) prop.box('metal', GILT, [x, 0, H], [.045, W - .06, .045], .01);
  for (const y of [-W / 2 + .04, W / 2 - .04]) prop.box('metal', GILT, [0, y, H], [L - .06, .045, .045], .01);
};

/** A library globe on a turned stand. */
export const globeStand: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .42, z = H - r - .03;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    prop.rod('wood', WALNUT, [Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, z - r - .1], .026, .032, 8);
  }
  prop.rod('wood', WALNUT, [0, 0, z - r - .12], [0, 0, z - r], .045, .03, 10);
  prop.lathe('paint', '#3d6c80', [0, 0, z - r], Array.from({ length: 11 }, (_, i) => {
    const a = -Math.PI / 2 + i / 10 * Math.PI;
    return [Math.max(0, Math.cos(a) * r), r + Math.sin(a) * r] as [number, number];
  }), 18);
  for (let i = 0; i < 9; i++) {
    const a = noise(i, 1) * 6.3, b = (noise(i, 2) - .4) * 1.8;
    prop.instance('villa-land', () => new THREE.IcosahedronGeometry(.5, 0), 'paint', i % 2 ? '#a89a5c' : '#7b8a4c',
      matrix(Math.cos(a) * Math.cos(b) * r * .93, Math.sin(a) * Math.cos(b) * r * .93, z + Math.sin(b) * r * .93, a, -b, 0,
        [r * .14, r * (.4 + noise(i, 3) * .3), r * (.3 + noise(i, 4) * .3)]));
  }
  prop.tube('metal', GILT, Array.from({ length: 16 }, (_, i) => {
    const a = i / 16 * Math.PI * 2;
    return [Math.cos(a) * (r + .03), 0, z + Math.sin(a) * (r + .03)] as P3;
  }), .012, .05, 6, true);
};

/** A long folding counter with stacked linen, baskets and an iron. It runs along Y. */
export const linenCounter: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.9, H);
  prop.box('paint', '#d8d3c3', [-.02, 0, (top - .06) / 2], [L - .08, W - .04, top - .06], .02);
  prop.box('wood', WALNUT_PALE, [0, 0, top - .03], [L, W, .06], .014);
  const bays = Math.max(2, Math.round(W / .8));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays;
    prop.box('matte', '#3b362e', [L / 2 - .08, y, top * .45], [.05, W / bays - .1, top * .55], .006);
    prop.lathe('wood', '#a97c46', [L / 2 - .08, y, top * .2], [[0, .002], [.13, .002], [.17, .24], [0, .2]], 12);
  }
  const tones = [LINEN, '#8fa6bd', '#c9b9a0', '#b56a5e'];
  for (let i = 0; i < 3; i++) {
    const y = -W / 2 + .35 + i * (W - .7) / 2.6;
    for (let k = 0; k < 4; k++) prop.box('matte', tones[(i + k) % 4], [0, y, top + .03 + k * .05],
      [L * .66, .32, .048], .022, (noise(i, k) - .5) * .12);
  }
  prop.box('metal', '#b9bec3', [0, W / 2 - .2, top + .06], [.14, .26, .09], .03);
  prop.box('rubber', IRON, [0, W / 2 - .2, top + .13], [.07, .18, .04], .016);
};

/** A boot-room bench with coats on a rail above and boots under the seat. Back at -X. */
export const bootBench: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  for (const y of [-W / 2 + .04, W / 2 - .04]) {
    prop.box('wood', WALNUT, [0, y, .23], [L, .07, .46], .016);
    prop.box('wood', WALNUT, [back + .05, y, H / 2], [.09, .08, H], .016);
  }
  prop.box('wood', WALNUT_PALE, [0, 0, .47], [L, W, .06], .016);
  prop.box('matte', CREAM, [L * .06, 0, .53], [L * .7, W * .5, .06], .026);
  prop.box('wood', WALNUT, [back + .04, 0, H - .12], [.05, W, .2], .012);
  const n = Math.max(3, Math.round(W / .45));
  const coats = ['#3d4a3a', '#6a4a30', '#2d3040', '#7b6b52', '#5c2a26'];
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + (i + .5) * W / n;
    prop.rod('metal', GILT, [back + .06, y, H - .12], [back + .16, y, H - .09], .014, .014, 6);
    if (noise(i, 4) < .8) {
      prop.box('matte', coats[i % coats.length], [back + .14, y, H - .48], [.11, W / n - .08, .62], .05);
      prop.box('matte', coats[i % coats.length], [back + .15, y, H - .14], [.1, .14, .1], .04);
    }
    for (const d of [-.08, .08]) {
      prop.box('rubber', i % 2 ? '#2a2622' : '#4a3524', [L * .28, y + d, .05], [.26, .11, .1], .035);
      prop.rod('rubber', i % 2 ? '#2a2622' : '#4a3524', [L * .2, y + d, .08], [L * .2, y + d, .34], .055, .065, 8);
    }
  }
};

/** A round inlaid floor of coloured marble rings; flat enough to walk over. */
export const medallion: Builder = (prop, { L, W }) => {
  const r = Math.min(L, W) / 2;
  const ring = (radius: number, z: number, color: string) => prop.lathe('paint', color, [0, 0, 0],
    [[0, 0], [radius, 0], [radius, z], [0, z]], 36);
  ring(r, .008, '#3c2a1e');
  ring(r * .9, .011, '#c9b28a');
  ring(r * .72, .014, '#7c2f26');
  ring(r * .62, .017, '#d8c9a6');
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, half = .12;
    prop.slab('paint', i % 2 ? '#2f4a3c' : '#a5762f', [[0, 0], [Math.cos(a - half) * r * .34, Math.sin(a - half) * r * .34],
      [Math.cos(a) * r * .6, Math.sin(a) * r * .6], [Math.cos(a + half) * r * .34, Math.sin(a + half) * r * .34]], .016, .022, 0);
  }
  ring(r * .16, .025, '#c79a3e');
};
