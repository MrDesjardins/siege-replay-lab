/**
 * Bar and club models particular to Coastline. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3 } from '../../props/kit.ts';

const PINK = '#ff4f9a', PINK_DEEP = '#b81f62', PLINTH = '#4a1230', OAK = '#8a5a34', OAK_DARK = '#4a2a18',
  MARBLE = '#efe6d8', BRASS = '#c79e4e', CHROME = '#cfd5da';
const NEON = ['#ff3f9e', '#4aa8ff', '#3fe0c8', '#b56bff'];

const bottleGeometry = () => new THREE.LatheGeometry([[0, 0], [.04, .004], [.042, .17], [.016, .22], [.013, .3], [0, .305]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 7).rotateX(Math.PI / 2);
const TONES = ['#38a05a', '#e0752a', '#dfe6e0', '#2f8fd0', '#d0407c', '#e8c140'];

/**
 * L-shaped pink banquette: a back along -X and one arm running to +X. The arm sits on the
 * -Y side for variant 0 and the +Y side for variant 1; its outer edge carries the backrest.
 */
export const lBooth: Builder = (prop, { L, W, H, variant }) => {
  const side = variant === 1 ? 1 : -1;
  const depth = Math.min(.95, L * .4), arm = Math.min(.95, W * .4), back = .2;
  const seat = (x0: number, x1: number, y0: number, y1: number) => {
    prop.box('paint', PLINTH, [(x0 + x1) / 2, (y0 + y1) / 2, .11], [x1 - x0 - .06, y1 - y0 - .06, .22], .02);
    const along = x1 - x0 > y1 - y0;
    const span = along ? x1 - x0 : y1 - y0, n = Math.max(1, Math.round(span / .7));
    for (let i = 0; i < n; i++) {
      const a = (along ? x0 : y0) + i * span / n, b = a + span / n - .025;
      prop.box('matte', PINK, along ? [(a + b) / 2, (y0 + y1) / 2, .32] : [(x0 + x1) / 2, (a + b) / 2, .32],
        along ? [b - a, y1 - y0 - .02, .2] : [x1 - x0 - .02, b - a, .2], .07);
    }
  };
  // Back bar across the full width, then the arm in front of it.
  seat(-L / 2 + back, -L / 2 + depth, -W / 2, W / 2);
  prop.box('matte', PINK_DEEP, [-L / 2 + back / 2, 0, H / 2 + .04], [back, W, H - .08], .06);
  const y0 = side < 0 ? -W / 2 : W / 2 - arm, y1 = y0 + arm;
  const inner0 = side < 0 ? y0 + back : y0, inner1 = side < 0 ? y1 : y1 - back;
  seat(-L / 2 + depth, L / 2, inner0, inner1);
  prop.box('matte', PINK_DEEP, [(-L / 2 + back + L / 2) / 2, side * (W / 2 - back / 2), H / 2 + .04], [L - back, back, H - .08], .06);
  prop.box('glow', PINK, [-L / 2 + back + .01, 0, .06], [.02, W - .1, .025], 0);
};

/** Low slatted partition or bar screen along the longer side, with a capped rail. */
export const partition: Builder = (prop, { L, W, H, variant }) => {
  const alongY = W >= L, span = alongY ? W : L, thick = Math.max(.08, Math.min(alongY ? L : W, .24));
  const tone = variant === 1 ? '#e9e2d2' : OAK_DARK, cap = variant === 1 ? MARBLE : BRASS;
  const at = (u: number, z: number): P3 => alongY ? [0, u, z] : [u, 0, z];
  const size = (run: number, deep: number, up: number): P3 => alongY ? [deep, run, up] : [run, deep, up];
  prop.box('wood', tone, at(0, (H - .06) / 2), size(span - .04, thick * .6, H - .06), .015);
  const posts = Math.max(2, Math.round(span / .55) + 1);
  for (let i = 0; i < posts; i++) {
    const u = -span / 2 + .05 + (span - .1) * i / (posts - 1);
    prop.box('wood', tone, at(u, H / 2 - .02), size(.08, thick * .85, H - .04), .012);
  }
  prop.box('metal', cap, at(0, H - .025), size(span, thick, .05), .015);
};

/** Wall strip of coloured neon on a dark channel; H is the middle of the strip. */
export const neonStrip: Builder = (prop, { L, W, H, variant }) => {
  const tone = NEON[variant % NEON.length];
  prop.box('matte', '#1b1220', [-L / 2 + .02, 0, H], [.04, W, .34], .008);
  for (const dz of [-.09, .09]) prop.box('glow', tone, [-L / 2 + .06, 0, H + dz], [.035, W - .08, .045], .01);
};

/** The rounded end of an L-shaped counter: a quarter ring turning from +X to +Y. */
export const barCorner: Builder = (prop, { L, W, H }) => {
  const thick = .62;
  const ring = (grow: number): [number, number][] => {
    const out: [number, number][] = [], steps = 14;
    for (let i = 0; i <= steps; i++) {
      const a = i / steps * Math.PI / 2;
      out.push([-L / 2 + (L + grow) * Math.cos(a), -W / 2 + (W + grow) * Math.sin(a)]);
    }
    for (let i = steps; i >= 0; i--) {
      const a = i / steps * Math.PI / 2;
      out.push([-L / 2 + Math.max(.05, L - thick - grow) * Math.cos(a), -W / 2 + Math.max(.05, W - thick - grow) * Math.sin(a)]);
    }
    return out;
  };
  const top = Math.min(1.1, H);
  prop.slab('wood', OAK_DARK, ring(-.05), 0, .12);
  prop.slab('wood', OAK, ring(0), .12, top - .07, .012);
  prop.slab('paint', MARBLE, ring(.05), top - .07, top, .02);
};

/** Back bar: a lit panel, three shelves of coloured bottles and a counter cupboard, front +X. */
export const bottleShelf: Builder = (prop, { L, W, H, variant }) => {
  const back = -L / 2, glow = NEON[variant % NEON.length];
  prop.box('wood', OAK_DARK, [-.02, 0, .42], [L - .06, W, .84], .02);
  prop.box('paint', MARBLE, [0, 0, .87], [L, W + .02, .05], .012);
  prop.box('matte', '#2a1a20', [back + .03, 0, (H + .9) / 2], [.06, W, H - .9], .012);
  prop.box('glow', glow, [back + .068, 0, (H + .9) / 2], [.012, W - .16, H - 1.1], 0);
  const tiers = 3;
  for (let tier = 0; tier < tiers; tier++) {
    const z = .9 + tier * (H - 1) / tiers;
    if (tier) prop.box('glass', '#bfe3ea', [back + L * .35, 0, z], [L * .6, W - .06, .025], .006);
    const count = Math.max(3, Math.floor((W - .2) / .17));
    for (let i = 0; i < count; i++) {
      if (noise(i, tier, 3) < .15) continue;
      prop.instance('coastline-bottle', bottleGeometry, 'glass', TONES[Math.floor(noise(i, tier) * TONES.length)],
        matrix(back + L * .34, -W / 2 + .14 + (W - .28) * i / (count - 1), z + .012, 0, 0, 0, [1, 1, .85 + noise(i, tier, 1) * .3]));
    }
  }
  prop.box('wood', OAK, [back + L * .32, 0, H - .03], [L * .64, W + .04, .06], .014);
  prop.rod('metal', CHROME, [L / 2 - .03, -W / 2 + .1, .62], [L / 2 - .03, W / 2 - .1, .62], .014);
};

/** Light timber counter as the Blue Bar is drawn, lit blue along the staff side (-X). Front +X. */
export const timberBar: Builder = (prop, { L, W, H }) => {
  const top = Math.min(1.1, H), body = '#c27a3a', panel = '#d99248', slab = '#eaa95a';
  prop.box('matte', '#2a1a12', [.02, 0, .05], [L - .14, W - .08, .1], .01);
  prop.box('wood', body, [0, 0, (top + .04) / 2], [L - .12, W - .04, top - .14], .015);
  const bays = Math.max(1, Math.round(W / .6));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + .02 + (W - .04) * (i + .5) / bays;
    prop.box('wood', panel, [L / 2 - .055, y, top / 2], [.02, (W - .04) / bays - .1, top - .34], .008);
  }
  prop.box('wood', slab, [0, 0, top - .03], [L, W, .06], .02);
  prop.box('glow', '#6cbcff', [-L / 2 + .045, 0, .14], [.025, W - .1, .045], .006);
  prop.box('glow', '#a9dcff', [-L / 2 + .045, 0, top - .12], [.025, W - .1, .035], .006);
};
