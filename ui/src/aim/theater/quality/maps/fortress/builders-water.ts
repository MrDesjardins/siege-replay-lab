/**
 * Courtyard fountain, hammam slab, tiled benches and wash basins.
 * Local frame: +X front, +Y left, +Z up, origin on the floor at the centre of the footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

export const MARBLE = '#e6dfd0', MARBLE_SHADE = '#c4bcaa', TEAL = '#1f6f78', COBALT = '#2b4f8c', OCHRE = '#c48a34',
  IVORY = '#efe6d2', TERRA = '#a4533a', WATER = '#3f9ba6', BRASS = '#c4983f', COPPER = '#a9643c', CEDAR = '#6b4126',
  LEAF = '#3f6b32';

const tile = (x: number, y: number, z: number) => () => new THREE.BoxGeometry(x, y, z);

/** A ring of small glazed tiles along a closed outline at height z. */
export function tileRing(prop: Prop, outline: [number, number][], z: number, size = .14, colors = [TEAL, IVORY, COBALT, IVORY]) {
  let n = 0;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!;
    const length = Math.hypot(bx - ax, by - ay), count = Math.max(1, Math.round(length / (size * 1.08)));
    const yaw = Math.atan2(by - ay, bx - ax);
    for (let k = 0; k < count; k++, n++) {
      const t = (k + .5) / count;
      prop.instance(`fortress-tile-${size}`, tile(size, size, .016), 'paint', colors[n % colors.length]!,
        matrix(ax + (bx - ax) * t, ay + (by - ay) * t, z, yaw));
    }
  });
}

export const octagon = (x: number, y: number, rx: number, ry = rx): [number, number][] =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i + .5) * Math.PI / 4;
    return [x + Math.cos(a) * rx / Math.cos(Math.PI / 8), y + Math.sin(a) * ry / Math.cos(Math.PI / 8)];
  });

/** A raised hollow octagonal basin with glazed coping and water. */
function basin(prop: Prop, x: number, y: number, radius: number, height: number) {
  const outer = octagon(x, y, radius), inner = octagon(x, y, radius - .22);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    prop.slab('matte', MARBLE, [outer[i]!, outer[j]!, inner[j]!, inner[i]!], 0, height, .03);
  }
  prop.slab('paint', TEAL, inner, 0, height * .35, .004);
  prop.slab('glass', WATER, inner, height * .35, height * .72, .004);
  tileRing(prop, octagon(x, y, radius - .11), height + .006, .16);
  tileRing(prop, octagon(x, y, radius + .012), height * .42, .13, [OCHRE, TEAL, IVORY, TEAL]);
}

/**
 * The courtyard fountain: a star-set octagonal pool at the east end with a tiered marble bowl,
 * a narrow glazed channel running west and a small spout basin at its far end.
 */
export const courtFountain: Builder = (prop, { L, W, H }) => {
  const radius = Math.min(W * .42, L * .22), cx = L / 2 - radius - .25, wx = -L / 2 + .55;
  prop.box('matte', '#d9cfba', [0, 0, .02], [L, W, .04], .012);
  tileRing(prop, [[-L / 2 + .1, -W / 2 + .1], [L / 2 - .1, -W / 2 + .1], [L / 2 - .1, W / 2 - .1], [-L / 2 + .1, W / 2 - .1]], .048, .17,
    [TEAL, IVORY, OCHRE, IVORY]);
  // Eight-point star inlay under the pool.
  for (const turn of [0, Math.PI / 4]) prop.box('paint', COBALT, [cx, 0, .046 + turn * .002], [radius * 2.15, radius * 2.15, .006], .002, turn);
  basin(prop, cx, 0, radius, Math.min(.44, H * .5));
  prop.lathe('matte', MARBLE, [cx, 0, .1], [[0, 0], [.2, 0], [.11, .12], [.09, .42], [.18, .5], [.52, .6], [.55, .66], [.46, .66], [.1, .58], [0, .58]], 16);
  prop.lathe('glass', WATER, [cx, 0, .72], [[0, 0], [.45, 0], [.45, .015], [0, .02]], 16);
  prop.lathe('matte', MARBLE_SHADE, [cx, 0, .7], [[0, 0], [.07, 0], [.05, .1], [.16, .15], [.14, .18], [.03, .16], [.025, .24], [0, .26]], 12);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    prop.tube('glass', '#bfe8ee', [[cx + Math.cos(a) * .12, Math.sin(a) * .12, .88], [cx + Math.cos(a) * .3, Math.sin(a) * .3, .92],
      [cx + Math.cos(a) * .42, Math.sin(a) * .42, .73]], .012, .12, 5);
  }
  // Channel to the west basin.
  const from = wx + .3, to = cx - radius + .05, run = to - from, mid = (from + to) / 2;
  for (const side of [-1, 1]) {
    prop.box('matte', MARBLE, [mid, side * .26, .1], [run, .13, .14], .025);
    tileRing(prop, [[from, side * .26], [to, side * .26]], .178, .09);
  }
  prop.box('glass', WATER, [mid, 0, .075], [run, .4, .06], .004);
  basin(prop, wx, 0, .52, .36);
  prop.lathe('metal', BRASS, [wx, 0, .1], [[0, 0], [.07, 0], [.04, .22], [.12, .3], [.1, .33], [.02, .3], [.02, .42], [0, .44]], 12);
};

function bowl(prop: Prop, x: number, y: number, z: number, r: number, color: string) {
  prop.lathe('metal', color, [x, y, z], [[0, .004], [r * .55, .004], [r * .95, r * .55], [r, r * .7], [r * .86, r * .7], [r * .5, r * .2], [0, r * .18]], 16);
}

function bucket(prop: Prop, x: number, y: number, z: number) {
  prop.lathe('wood', CEDAR, [x, y, z], [[0, .002], [.17, .002], [.2, .28], [.17, .28], [.15, .05], [0, .05]], 14);
  for (const h of [.07, .22]) prop.lathe('metal', '#4a4642', [x, y, z + h], [[.178 + h * .1, 0], [.184 + h * .1, .03]], 14);
  prop.tube('metal', '#4a4642', [[x - .19, y, z + .27], [x, y, z + .42], [x + .19, y, z + .27]], .012, .12, 6);
}

/** The hammam's heated octagonal marble slab, set out with copper bowls, buckets and towels. */
export const hammamSlab: Builder = (prop, { L, W, H }) => {
  // Saved public matches walk across it at floor height, so it is a low step rather than a block.
  const rx = L / 2, ry = W / 2, base = Math.min(.035, H * .15), top = base * 2;
  prop.slab('matte', MARBLE_SHADE, octagon(0, 0, rx, ry), 0, base, .008);
  prop.slab('matte', MARBLE, octagon(0, 0, rx - .28, ry - .28), base, top, .01);
  tileRing(prop, octagon(0, 0, rx - .14, ry - .14), base + .007, .17, [TEAL, IVORY, TEAL, OCHRE]);
  tileRing(prop, octagon(0, 0, rx * .55, ry * .55), top + .006, .15, [COBALT, IVORY]);
  for (const turn of [0, Math.PI / 4]) prop.box('paint', TEAL, [0, 0, top + .004 + turn * .002], [rx * .5, ry * .5, .006], .002, turn);
  prop.lathe('metal', BRASS, [0, 0, top + .008], [[0, .004], [.16, .004], [.15, .014], [0, .016]], 18);
  const spots: [number, number][] = [[-.56, -.18], [.1, .6], [.5, -.4], [-.2, -.62], [.58, .26]];
  spots.forEach(([u, v], i) => {
    const x = u * (rx - .4), y = v * (ry - .4);
    if (i % 2) bucket(prop, x, y, top);
    else {
      bowl(prop, x, y, top, .22, i ? COPPER : BRASS);
      prop.box('matte', '#d9c7a3', [x + .34, y + .05, top + .03], [.14, .1, .05], .02, noise(i));
    }
  });
  for (const [u, v, turn, color] of [[-.45, .45, .5, '#c8503d'], [.3, -.05, -.3, IVORY]] as const) {
    const x = u * (rx - .4), y = v * (ry - .4);
    for (let k = 0; k < 3; k++) prop.box('matte', color, [x, y, top + .03 + k * .05], [.5, .32, .045], .018, turn);
    prop.box('matte', TEAL, [x, y, top + .172], [.06, .33, .006], .002, turn);
  }
};

/** Height of the hammam's raised floor, from where saved public matches stand on it. */
export const PLATFORM = .82;

/** Stands a floor builder on the raised floor. */
export const lifted = (build: Builder): Builder => (prop, size) => {
  const from = prop.parts.length;
  build(prop, size);
  for (const part of prop.parts.slice(from)) part.geometry.translate(0, 0, PLATFORM);
};

/** A raised stone bathing floor with its front-right corner cut off and two steps down that diagonal. */
export const bathPlatform: Builder = (prop, { L, W, H }) => {
  const cut = Math.min(2.05, L * .4, W * .4), x = L / 2, y = W / 2;
  const outline: [number, number][] = [[-x, -y], [x - cut, -y], [x, -y + cut], [x, y], [-x, y]];
  prop.slab('matte', MARBLE_SHADE, outline, 0, H - .07, .02);
  prop.slab('matte', MARBLE, outline, H - .07, H, .015);
  const along = Math.SQRT1_2, depth = .34;
  for (let k = 1; k <= 2; k++) {
    // `s` slides along the diagonal, `d` steps out from it.
    const at = (end: number, s: number, d: number): [number, number] =>
      [(end ? x : x - cut) + along * (s + d), (end ? -y + cut : -y) + along * (s - d)];
    const near = (k - 1) * depth, far = k * depth;
    prop.slab('matte', '#5a5048', [at(0, near, near), at(0, far, far), at(1, -far, far), at(1, -near, near)], 0, H * (1 - k / 3), .012);
  }
};

/** A masonry bench with a glazed front and a marble seat. */
export const tiledBench: Builder = (prop, { L, W, H }) => {
  const seat = Math.min(.48, H);
  prop.box('matte', TERRA, [-.03, 0, (seat - .08) / 2], [L - .1, W - .06, seat - .08], .02);
  prop.box('matte', MARBLE, [0, 0, seat - .04], [L, W, .08], .025);
  const count = Math.max(2, Math.floor((W - .1) / .17));
  for (let row = 0; row < 2; row++) for (let i = 0; i < count; i++) {
    prop.instance('fortress-face', () => new THREE.BoxGeometry(.016, .14, .14), 'paint', [TEAL, IVORY, COBALT, OCHRE][(i + row * 2) % 4]!,
      matrix(L / 2 - .075, -W / 2 + .1 + i * (W - .2) / (count - 1), .1 + row * .17));
  }
  if (W > 1.6) {
    bowl(prop, 0, W * .3, seat, .16, COPPER);
    for (let k = 0; k < 2; k++) prop.box('matte', k ? IVORY : '#c8503d', [0, -W * .28, seat + .03 + k * .05], [L * .7, .36, .045], .018);
  }
};

/** A marble wall fountain: tiled back panel with a pointed head, brass tap and a fluted bowl. */
export const wallBasin: Builder = (prop, { L, W, H }) => {
  const back = -L / 2 + .06, top = Math.min(1.35, H);
  prop.side('matte', MARBLE, [[back - .06, 0], [back + .06, 0], [back + .06, top], [back - .06, top]], W, .02);
  for (let row = 0; row < 5; row++) for (let i = 0; i < 4; i++) {
    const y = -W * .36 + i * W * .24;
    prop.box('paint', [TEAL, IVORY, COBALT, IVORY][(i + row) % 4]!, [back + .07, y, .72 + row * (top - .85) / 5],
      [.012, W * .2, (top - .85) / 5 * .86], .002);
  }
  const bx = .06, r = Math.min(L * .4, W * .42);
  prop.lathe('matte', MARBLE, [bx, 0, 0], [[0, .002], [r * .55, .002], [r * .3, .12], [r * .25, .45], [r * .9, .66], [r, .74], [r * .82, .74], [0, .62]], 18);
  prop.lathe('glass', WATER, [bx, 0, .68], [[0, 0], [r * .8, 0], [0, .012]], 18);
  prop.tube('metal', BRASS, [[back + .06, 0, .98], [back + .2, 0, 1], [back + .24, 0, .9]], .022, .06, 8);
  prop.rod('metal', BRASS, [back + .08, -.06, .98], [back + .08, .06, .98], .016);
};

/** A stone laundry trough on two piers, with water, linen and a washboard. */
export const washTrough: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.82, H);
  for (const y of [-W * .36, W * .36]) prop.box('matte', TERRA, [0, y, (top - .3) / 2], [L * .8, .22, top - .3], .02);
  prop.box('matte', MARBLE_SHADE, [0, 0, top - .26], [L, W, .08], .02);
  for (const x of [-1, 1]) prop.box('matte', MARBLE_SHADE, [x * (L / 2 - .05), 0, top - .11], [.1, W, .22], .025);
  const bays = Math.max(2, Math.round(W / 1.2));
  for (let i = 0; i <= bays; i++) prop.box('matte', MARBLE_SHADE, [0, -W / 2 + .05 + i * (W - .1) / bays, top - .11], [L - .1, .1, .22], .025);
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays, span = W / bays - .14;
    prop.box('glass', WATER, [0, y, top - .13], [L - .2, span, .04], .004);
    for (let k = 0; k < 5; k++) prop.box('matte', ['#e9e3d4', '#3c5f8a', '#b4503c'][(i + k) % 3]!,
      [(noise(i, k) - .5) * L * .4, y + (noise(k, i) - .5) * span * .6, top - .09 + noise(i, k, 2) * .05], [.3, .22, .07], .03, noise(k, i, 3) * 3);
  }
  prop.box('wood', CEDAR, [L * .18, W * .3, top + .02], [.5, .34, .05], .014, .35);
  for (let k = 0; k < 5; k++) prop.rod('metal', '#9aa0a4', [L * .18 - .17 + k * .085, W * .3 - .15, top + .05], [L * .18 - .17 + k * .085, W * .3 + .15, top + .05], .012);
  const at: P3 = [-L * .1, -W * .36, top];
  prop.lathe('paint', COPPER, at, [[0, .002], [.1, .002], [.13, .16], [.08, .2], [.09, .24], [0, .22]], 14);
};

