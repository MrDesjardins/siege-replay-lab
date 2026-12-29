/**
 * Dining room, bar and lounge models particular to Kafe. Local frame: +X front, +Y left,
 * +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, section, type Builder, type Prop } from '../../props/kit.ts';

const OAK = '#7b4a2a', OAK_DARK = '#3f2417', OAK_LIGHT = '#a0703f', LEATHER = '#7e1d1a', LEATHER_DARK = '#5a1411',
  BRASS = '#b99248', MARBLE = '#d6cbb6', LINEN = '#e8e1d2', CHINA = '#f0ece2', IRON = '#232326', WARM = '#ffd08a';

const bottleGeometry = () => new THREE.LatheGeometry([[0, 0], [.038, .004], [.04, .17], [.016, .215], [.013, .29], [0, .295]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 7).rotateX(Math.PI / 2);
const gobletGeometry = () => new THREE.LatheGeometry([[0, 0], [.032, .003], [.005, .01], [.005, .07], [.028, .085], [.034, .14], [.03, .14]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 8).rotateX(Math.PI / 2);
const buttonGeometry = () => new THREE.SphereGeometry(.022, 7, 5);
const GLASS_TONES = ['#2f6b3f', '#7a3a1c', '#c9ccc2', '#8a7b2e', '#27465a'];

export function bottle(prop: Prop, x: number, y: number, z: number, seed: number, scale = 1) {
  prop.instance('kafe-bottle', bottleGeometry, 'glass', GLASS_TONES[Math.floor(noise(seed, 3) * GLASS_TONES.length)],
    matrix(x, y, z, 0, 0, 0, [scale, scale, scale * (.85 + noise(seed, 4) * .3)]));
}

export function goblet(prop: Prop, x: number, y: number, z: number) {
  prop.instance('kafe-goblet', gobletGeometry, 'glass', '#c4dde2', matrix(x, y, z));
}

export function plate(prop: Prop, x: number, y: number, z: number, r = .13) {
  prop.lathe('paint', CHINA, [x, y, z], [[0, .004], [r * .6, .004], [r, .022], [r * .96, .026], [r * .58, .012], [0, .012]], 16);
}

/** A candle on a brass foot with a small flame. */
export function candle(prop: Prop, x: number, y: number, z: number, height = .16) {
  prop.lathe('metal', BRASS, [x, y, z], [[0, 0], [.055, .004], [.014, .022], [.022, .045], [0, .045]], 10);
  prop.rod('paint', LINEN, [x, y, z + .045], [x, y, z + .045 + height], .016, .016, 8);
  prop.lathe('glow', '#ffc36a', [x, y, z + .05 + height], [[0, 0], [.016, .018], [.006, .045], [0, .055]], 8);
}

/** Buttoned leather bench: seat cushions and a tall back, segmented along its width. */
export const banquette: Builder = (prop, { L, W, H }) => {
  const seat = Math.min(.46, H * .45), back = Math.min(.24, L * .34);
  prop.box('wood', OAK_DARK, [0, 0, seat * .35], [L - .04, W, seat * .7], .02);
  prop.box('wood', OAK_DARK, [-L / 2 + back * .3, 0, H / 2], [back * .6, W, H], .025);
  prop.box('wood', OAK_LIGHT, [-L / 2 + back * .35, 0, H + .02], [back * .75, W + .02, .05], .016);
  const bays = Math.max(1, Math.round(W / .72)), bay = W / bays;
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * bay;
    prop.box('matte', i % 2 ? LEATHER : '#88221d', [back / 2 - .01, y, seat * .7 + .09], [L - back - .05, bay - .025, .17], .07);
    prop.box('matte', LEATHER, [-L / 2 + back * .7, y, (H + seat) / 2 + .02], [back * .62, bay - .025, H - seat - .12], .07);
    for (const [dy, dz] of [[-.2, .3], [.2, .3], [0, .55], [-.2, .78], [.2, .78]] as const) {
      prop.instance('kafe-button', buttonGeometry, 'matte', LEATHER_DARK,
        matrix(-L / 2 + back * 1.0, y + dy * bay, seat + .12 + (H - seat - .24) * dz));
    }
  }
  for (const side of [-1, 1]) prop.box('wood', OAK, [.02, side * (W / 2 - .02), seat * .8], [L - .06, .05, seat * 1.6], .016);
};

/**
 * Cafe tables. variant 0: square with red cloth and a shaded candle lamp; 1: small round
 * cocktail top; 2: round with white linen and two places.
 */
export const cafeTable: Builder = (prop, { L, W, H, variant }) => {
  const r = Math.min(L, W) / 2;
  if (variant === 1) {
    prop.lathe('metal', IRON, [0, 0, 0], [[0, 0], [r * .62, 0], [r * .55, .03], [.04, .06], [.035, H - .06], [r * .3, H - .03]], 18);
    prop.lathe('wood', OAK_DARK, [0, 0, H - .04], [[0, 0], [r * .96, 0], [r, .02], [r * .96, .04], [0, .04]], 28);
    prop.lathe('metal', BRASS, [0, 0, H - .022], [[r * .93, 0], [r * 1.01, .002], [r * .93, .006]], 28);
    candle(prop, 0, 0, H, .07);
    goblet(prop, r * .45, r * .2, H);
    plate(prop, -r * .4, -r * .25, H, r * .28);
    return;
  }
  if (variant === 2) {
    prop.lathe('wood', OAK_DARK, [0, 0, 0], [[0, 0], [r * .5, 0], [.07, .09], [.06, H - .1], [r * .3, H - .05]], 16);
    prop.lathe('matte', LINEN, [0, 0, 0], [[r * 1.02, H * .62], [r * .99, H - .03], [r * .96, H], [0, H]], 32);
    for (const side of [-1, 1]) {
      plate(prop, side * r * .55, 0, H, r * .24);
      goblet(prop, side * r * .42, r * .36 * side, H);
      prop.box('metal', '#c7ccd0', [side * r * .55, -side * r * .32, H + .006], [r * .06, r * .34, .008], .002);
    }
    prop.lathe('glass', '#a9c4c9', [0, 0, H], [[0, 0], [.04, 0], [.055, .06], [.022, .13], [.03, .17]], 12);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      prop.lathe('matte', '#a5222b', [Math.cos(a) * .045, Math.sin(a) * .045, H + .19], [[0, 0], [.028, .018], [0, .042]], 8);
    }
    return;
  }
  for (const x of [-L * .34, L * .34]) for (const y of [-W * .34, W * .34]) prop.box('wood', OAK_DARK, [x, y, (H - .05) / 2], [.07, .07, H - .05], .014);
  prop.box('wood', OAK, [0, 0, H - .055], [L - .06, W - .06, .045], .012);
  prop.box('matte', '#7c1a1d', [0, 0, H - .016], [L, W, .034], .012);
  prop.box('matte', LINEN, [0, 0, H + .004], [L * .5, W * .5, .01], .003);
  for (const side of [-1, 1]) {
    plate(prop, side * L * .26, side * W * .2, H + .006, Math.min(L, W) * .11);
    goblet(prop, side * L * .12, side * W * .31, H + .006);
  }
  prop.rod('metal', BRASS, [-L * .1, W * .12, H], [-L * .1, W * .12, H + .3], .014);
  prop.lathe('glow', WARM, [-L * .1, W * .12, H + .25], [[.13, 0], [.075, .12], [0, .125]], 14);
  prop.lathe('metal', BRASS, [-L * .1, W * .12, H], [[0, 0], [.08, .004], [.02, .03]], 12);
};

/** U-shaped bar: a bowed front toward +X with two returns running back, marble top and brass rail. */
export const curvedBar: Builder = (prop, { L, W, H }) => {
  const thick = Math.min(.68, L * .3), bow = Math.min(.45, L * .2);
  const front = (y: number) => L / 2 - bow * (2 * y / W) ** 2;
  const outline = (inset: number): [number, number][] => {
    const out: [number, number][] = [];
    const steps = 18, half = W / 2 - inset;
    for (let i = 0; i <= steps; i++) {
      const y = -half + 2 * half * i / steps;
      out.push([front(y) - inset, y]);
    }
    out.push([-L / 2 + inset, half], [-L / 2 + inset, half - thick + 2 * inset]);
    for (let i = steps; i >= 0; i--) {
      const y = -(half - thick + inset) + 2 * (half - thick + inset) * i / steps;
      out.push([front(y) - thick + inset, y]);
    }
    out.push([-L / 2 + inset, -(half - thick + 2 * inset)], [-L / 2 + inset, -half]);
    return out;
  };
  prop.slab('wood', OAK_DARK, outline(.11), 0, .12);
  prop.slab('wood', OAK, outline(.06), .12, H - .07, .012);
  prop.slab('paint', '#3a3233', outline(-.03), H - .07, H, .02);
  const bays = 11;
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays, slope = -8 * bow * y / (W * W);
    prop.box('wood', OAK_LIGHT, [front(y) - .05, y, H * .52], [.03, W / bays - .16, H * .55], .01, -Math.atan(slope));
  }
  const rail = Array.from({ length: 13 }, (_, i) => {
    const y = -W / 2 + .15 + (W - .3) * i / 12;
    return [front(y) + .07, y, .22] as [number, number, number];
  });
  prop.tube('metal', BRASS, rail, .024, .1);
  // Taps at the centre, glasses and a few bottles along the top.
  for (const y of [-.34, 0, .34]) {
    const x = front(y) - thick / 2;
    prop.rod('metal', BRASS, [x, y, H], [x, y, H + .3], .032);
    prop.rod('metal', BRASS, [x, y, H + .28], [x + .12, y, H + .23], .016);
    prop.rod('wood', OAK_DARK, [x, y, H + .3], [x - .03, y, H + .46], .024, .014);
  }
  for (let i = 0; i < 26; i++) {
    const y = -W / 2 + .3 + (W - .6) * i / 25;
    if (Math.abs(y) < .55 || noise(i, 9) < .35) continue;
    const x = front(y) - thick * (.3 + noise(i, 8) * .4);
    if (noise(i, 7) > .7) bottle(prop, x, y, H, i); else goblet(prop, x, y, H);
  }
};

/** Shelving on a mirrored panel, three tiers of bottles under a cornice. */
export const backBar: Builder = (prop, { L, W, H, variant }) => {
  const back = -L / 2;
  prop.box('wood', OAK_DARK, [-.02, 0, .45], [L - .06, W, .9], .02);
  prop.box('paint', MARBLE, [0, 0, .92], [L, W + .02, .05], .012);
  prop.box('glass', '#8aa0a6', [back + .09, 0, (H + .95) / 2], [.03, W - .14, H - 1], .004);
  for (const y of [-W / 2 + .05, W / 2 - .05]) prop.box('wood', OAK, [back + .2, y, (H + .9) / 2], [.36, .09, H - .9], .016);
  const count = Math.max(2, Math.floor((W - .2) / .16));
  [.95, 1.38, 1.8].filter(z => z < H - .3).forEach((z, level) => {
    prop.box('wood', OAK_LIGHT, [back + .22, 0, z], [.3, W - .12, .035], .008);
    for (let i = 0; i < count; i++) {
      const seed = variant * 71 + level * 13 + i;
      if (noise(seed, 1) < .1) continue;
      bottle(prop, back + .22 + (noise(seed, 2) - .5) * .08, -W / 2 + .14 + i * (W - .28) / (count - 1), z + .018, seed);
    }
  });
  prop.box('wood', OAK_LIGHT, [back + .22, 0, H - .06], [.42, W + .04, .1], .03);
  for (let i = 0; i < count; i += 2) bottle(prop, L / 2 - .18, -W / 2 + .14 + i * (W - .28) / (count - 1), .945, i + 3, .8);
};

/** Desk with a panelled front, red leather top, ledger, lamp and bell; a short return on one side. */
export const receptionDesk: Builder = (prop, { L, W, H }) => {
  const depth = Math.min(.7, L * .34);
  const front = L / 2 - depth / 2;
  prop.box('wood', OAK, [front, 0, (H - .06) / 2], [depth - .08, W - .05, H - .06], .02);
  prop.box('matte', '#8c1f1d', [front, 0, H - .025], [depth, W, .05], .016);
  for (let i = 0; i < 4; i++) {
    const y = -W / 2 + (i + .5) * W / 4;
    prop.box('wood', OAK_LIGHT, [L / 2 - .045, y, H * .5], [.03, W / 4 - .13, H * .6], .012);
  }
  const back = front - depth / 2 - (L - depth) / 2;
  prop.box('wood', OAK, [back, W / 2 - .28, .38], [L - depth, .52, .74], .02);
  prop.box('matte', '#8c1f1d', [back, W / 2 - .28, .77], [L - depth + .02, .56, .045], .014);
  prop.box('paint', OAK_DARK, [front, -W * .12, H + .012], [.34, .5, .024], .006, .12);
  prop.box('paint', LINEN, [front, -W * .12, H + .028], [.3, .46, .012], .004, .12);
  prop.lathe('metal', BRASS, [front, W * .28, H], [[0, 0], [.09, .004], [.02, .03], [.012, .32]], 12);
  prop.lathe('glow', WARM, [front, W * .28, H + .3], [[.12, 0], [.06, .1], [0, .11]], 12);
  prop.lathe('metal', '#d0b060', [front + .08, -W * .34, H], [[0, 0], [.065, .004], [.05, .05], [.012, .065], [.016, .085], [0, .09]], 14);
  prop.box('wood', OAK_DARK, [back - .05, -W * .16, .46], [.5, .52, .07], .02);
  prop.box('wood', OAK_DARK, [back - .28, -W * .16, .76], [.07, .5, .6], .02);
};

/** Rail on two posts with hanging coats and hats on the shelf above. */
export const coatRack: Builder = (prop, { W, L, H, variant }) => {
  for (const y of [-W / 2 + .04, W / 2 - .04]) {
    prop.rod('metal', BRASS, [0, y, 0], [0, y, H], .026);
    prop.box('metal', IRON, [0, y, .02], [Math.min(.5, L), .07, .04], .014);
  }
  prop.tube('metal', BRASS, [[0, -W / 2 + .04, H - .12], [0, W / 2 - .04, H - .12]], .02);
  prop.box('wood', OAK, [-.04, 0, H], [Math.min(.34, L * .5), W, .035], .01);
  const tones = ['#2b2f38', '#5a2320', '#6b5236', '#23332a', '#3b3b40', '#7a6248'];
  const count = Math.max(3, Math.floor((W - .2) / .27));
  for (let i = 0; i < count; i++) {
    const seed = i + variant * 11, y = -W / 2 + .14 + (i + .5) * (W - .28) / count, top = H - .17;
    const half = Math.min(.21, L * .28);
    const ring = (z: number, hx: number, hy: number) => Array.from({ length: 10 }, (_, k) => {
      const a = k / 10 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * hx, y + Math.sin(a) * hy, z);
    });
    const hem = .5 + noise(seed, 1) * .18;
    prop.loft('matte', tones[Math.floor(noise(seed, 2) * tones.length)],
      [ring(hem, half * .92, .1), ring(hem + .3, half * .75, .08), ring(top - .24, half, .09), ring(top - .05, half * .5, .06), ring(top, .04, .025)]);
    prop.rod('metal', IRON, [0, y, top], [0, y, H - .12], .007);
    if (noise(seed, 3) > .6) {
      prop.lathe('matte', '#2a2420', [-.04, y, H + .018], [[0, 0], [.13, 0], [.125, .014], [.075, .02], [.068, .11], [0, .12]], 14);
    }
  }
};

/** Brass chandelier with six candle arms; `H` is its height above the floor. */
export const chandelier: Builder = (prop, { L, H }) => {
  const r = Math.max(.34, L * .42);
  prop.rod('metal', BRASS, [0, 0, H], [0, 0, H + .55], .014);
  prop.lathe('metal', BRASS, [0, 0, H - .14], [[0, 0], [.03, .02], [.09, .1], [.05, .18], [.11, .22], [.02, .26]], 12);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, x = Math.cos(a) * r, y = Math.sin(a) * r;
    prop.tube('metal', BRASS, [[0, 0, H - .02], [x * .55, y * .55, H - .2], [x, y, H - .02]], .016, .18, 6);
    prop.lathe('metal', BRASS, [x, y, H - .03], [[0, 0], [.055, .012], [.02, .03]], 10);
    prop.rod('paint', LINEN, [x, y, H], [x, y, H + .1], .016, .016, 8);
    prop.lathe('glow', WARM, [x, y, H + .095], [[0, 0], [.028, .026], [.01, .07], [0, .085]], 8);
  }
};

/** L-shaped buttoned sofa: the long seat along the back, a short leg forward on the left (+Y). */
export const cornerSofa: Builder = (prop, { L, W, H }) => {
  const depth = Math.min(.78, L * .55), seat = .42, tan = '#a5774a', tanDark = '#7b5232';
  const cushion = (x: number, y: number, sx: number, sy: number) => {
    prop.box('wood', OAK_DARK, [x, y, .13], [sx - .03, sy - .03, .26], .02);
    prop.box('matte', tan, [x, y, seat - .08], [sx - .02, sy - .02, .18], .07);
  };
  const main = -L / 2 + depth / 2, bays = Math.max(2, Math.round((W - depth) / .72));
  for (let i = 0; i < bays; i++) cushion(main, -W / 2 + (i + .5) * (W - depth) / bays, depth, (W - depth) / bays);
  cushion(main, W / 2 - depth / 2, depth, depth);
  cushion(main + depth / 2 + (L - depth) / 2, W / 2 - depth / 2, L - depth, depth);
  prop.box('matte', tanDark, [-L / 2 + .11, 0, (H + .2) / 2], [.22, W, H - .2], .08);
  prop.box('matte', tanDark, [.02, W / 2 - .11, (H + .2) / 2], [L - .04, .22, H - .2], .08);
  prop.box('matte', tanDark, [main, -W / 2 + .09, seat + .06], [depth, .18, .3], .07);
  for (let i = 0; i < bays * 2; i++) {
    prop.instance('kafe-button', buttonGeometry, 'matte', '#5c3a22',
      matrix(-L / 2 + .225, -W / 2 + .3 + i * (W - .6) / (bays * 2), H - .18));
  }
};

/** Red sofa bowed toward +X: buttoned cushions following the curve, a rolled back behind. */
export const curvedSofa: Builder = (prop, { L, W, H }) => {
  const depth = Math.min(.82, L * .56), bow = L - depth;
  const at = (y: number) => -L / 2 + depth / 2 + bow * (1 - (2 * y / W) ** 2);
  const count = 7, bay = (W - .08) / count;
  for (let i = 0; i < count; i++) {
    const y = -W / 2 + .04 + (i + .5) * bay, yaw = Math.atan(8 * bow * y / (W * W));
    const x = at(y);
    prop.box('wood', OAK_DARK, [x, y, .13], [depth - .08, bay + .02, .26], .03, yaw);
    prop.box('matte', i % 2 ? LEATHER : '#8c231e', [x + .08, y, .36], [depth - .2, bay, .18], .075, yaw);
    prop.box('matte', LEATHER_DARK, [x - depth / 2 + .13, y, (H + .24) / 2], [.24, bay + .02, H - .24], .09, yaw);
    prop.instance('kafe-button', buttonGeometry, 'matte', '#3c0c0a', matrix(x - depth / 2 + .26, y, H - .2));
  }
  for (const side of [-1, 1]) {
    const y = side * (W / 2 - .06);
    prop.box('matte', LEATHER_DARK, [at(y), y, .36], [depth - .06, .14, .46], .06);
  }
};

/** Square masonry pillar with a panelled timber base and a cornice. */
export const pillar: Builder = (prop, { L, W, H }) => {
  prop.box('wood', OAK_DARK, [0, 0, .09], [L, W, .18], .02);
  prop.box('wood', OAK, [0, 0, .62], [L - .08, W - .08, .9], .016);
  for (const side of [-1, 1]) {
    prop.box('wood', OAK_LIGHT, [side * (L / 2 - .035), 0, .62], [.022, W - .36, .64], .01);
    prop.box('wood', OAK_LIGHT, [0, side * (W / 2 - .035), .62], [L - .36, .022, .64], .01);
  }
  prop.box('wood', OAK_LIGHT, [0, 0, 1.1], [L - .03, W - .03, .07], .018);
  prop.box('matte', '#d8ccb4', [0, 0, (H + 1.1) / 2], [L - .14, W - .14, H - 1.34], .03);
  prop.box('matte', '#e6dcc6', [0, 0, H - .17], [L - .06, W - .06, .12], .03);
  prop.box('matte', '#efe7d4', [0, 0, H - .055], [L, W, .11], .025);
};

/** Glazed cigar cabinet: cedar shelves of boxes, open top tier. */
export const humidor: Builder = (prop, { L, W, H }) => {
  prop.box('wood', OAK_DARK, [0, 0, .26], [L, W, .52], .02);
  prop.box('wood', OAK_DARK, [-L / 2 + .03, 0, H / 2], [.06, W, H], .012);
  for (const y of [-W / 2 + .03, 0, W / 2 - .03]) prop.box('wood', OAK, [0, y, H / 2], [L, .06, H], .012);
  const tones = ['#b7874d', '#c9a15f', '#8c5a30', '#a8323a'];
  [.54, .98, 1.42].filter(z => z < H - .2).forEach((z, level) => {
    prop.box('wood', OAK_LIGHT, [0, 0, z], [L - .04, W - .06, .03], .006);
    for (let i = 0; i < Math.floor((W - .1) / .24); i++) {
      const seed = level * 9 + i, stack = 1 + Math.floor(noise(seed, 1) * 3);
      for (let k = 0; k < stack; k++) {
        prop.box('wood', tones[Math.floor(noise(seed, k + 2) * tones.length)], [.02, -W / 2 + .17 + i * .24, z + .05 + k * .065],
          [L * .62, .2, .058], .008, (noise(seed, k + 5) - .5) * .25);
      }
    }
  });
  prop.box('glass', '#9fbcc0', [L / 2 - .012, 0, (H + .52) / 2], [.012, W - .12, H - .6], .003);
  prop.box('wood', OAK_LIGHT, [0, 0, H - .03], [L + .03, W + .03, .06], .016);
  for (const y of [-W * .25, W * .22]) prop.box('wood', '#b7874d', [0, y, H + .04], [L * .7, .28, .08], .012, y * .3);
};

/** Quarter-round stage with its corner at the rear right (-X, -Y) and a brass nosing on the curve. */
export const quarterStage: Builder = (prop, { L, W, H }) => {
  const arc = (k: number, z = 0) => Array.from({ length: 21 }, (_, i) => {
    const a = i / 20 * Math.PI / 2;
    return [-L / 2 + Math.cos(a) * (L - k), -W / 2 + Math.sin(a) * (W - k), z] as [number, number, number];
  });
  const outline = (k: number): [number, number][] => [[-L / 2, -W / 2], ...arc(k).map(([x, y]) => [x, y] as [number, number])];
  // A half-height step round the curve, then the deck.
  prop.slab('wood', OAK_LIGHT, outline(0), 0, H * .45);
  prop.slab('wood', OAK_DARK, outline(.34), H * .45, H - .05);
  prop.slab('matte', '#5e1210', outline(.3), H - .05, H, .012);
  prop.slab('matte', '#741815', outline(.85), H - .002, H + .006, .002);
  prop.tube('metal', BRASS, arc(.34, H + .004), .03, .08, 8);
};

/** Long laid table: cloth, red runner, places down both long sides and three candelabra. */
export const banquetTable: Builder = (prop, { L, W, H }) => {
  for (const x of [-L * .38, 0, L * .38]) prop.lathe('wood', OAK_DARK, [x, 0, 0], [[0, 0], [.16, 0], [.07, .1], [.08, H - .1]], 12);
  prop.box('matte', LINEN, [0, 0, H - .12], [L, W, .22], .03);
  prop.box('matte', LINEN, [0, 0, H - .012], [L + .03, W + .03, .028], .01);
  prop.box('matte', '#8c1a1c', [0, 0, H + .006], [L + .034, W * .24, .006], .002);
  const places = Math.max(3, Math.floor(L / .62));
  for (let i = 0; i < places; i++) {
    const x = -L / 2 + (i + .5) * L / places;
    for (const side of [-1, 1]) {
      plate(prop, x, side * (W / 2 - .2), H + .008);
      goblet(prop, x + .17, side * (W / 2 - .36), H + .008);
      prop.box('metal', '#c7ccd0', [x - .17, side * (W / 2 - .2), H + .016], [.02, .2, .008], .002);
    }
  }
  for (const x of [-L * .3, 0, L * .3]) {
    prop.tube('metal', BRASS, [[x, -.16, H + .2], [x, -.08, H + .1], [x, .08, H + .1], [x, .16, H + .2]], .012, .05, 6);
    prop.rod('metal', BRASS, [x, 0, H], [x, 0, H + .12], .016);
    for (const y of [-.16, 0, .16]) candle(prop, x, y, H + (y ? .2 : .12), .14);
  }
};

/** Library table with two green-shaded lamps, an open book and stacked volumes. */
export const readingTable: Builder = (prop, { L, W, H }) => {
  for (const x of [-L / 2 + .12, L / 2 - .12]) for (const y of [-W / 2 + .12, W / 2 - .12]) {
    prop.rod('wood', OAK_DARK, [x, y, 0], [x, y, H - .06], .05, .065, 12);
  }
  prop.box('wood', OAK_DARK, [0, 0, H - .1], [L - .14, W - .14, .09], .012);
  prop.box('wood', OAK, [0, 0, H - .03], [L, W, .06], .018);
  prop.box('matte', '#1f4a34', [0, 0, H + .003], [L * .72, W * .8, .006], .002);
  for (const y of [-W * .27, W * .27]) {
    prop.lathe('metal', BRASS, [0, y, H], [[0, 0], [.09, .006], [.016, .03], [.012, .26]], 12);
    prop.loft('glow', '#5fd39a', [section(-.08, .15, H + .25, H + .28, .5, y), section(0, .17, H + .26, H + .36, .7, y),
      section(.08, .15, H + .25, H + .28, .5, y)]);
  }
  for (const side of [-1, 1]) prop.box('paint', LINEN, [L * .2, side * .09, H + .022], [.26, .17, .022], .006, 0, 0, side * .1);
  for (let i = 0; i < 4; i++) {
    prop.box('paint', ['#6d2420', '#243a5c', '#2f5236', '#7a5a2a'][i], [-L * .22, W * .02, H + .025 + i * .045],
      [.28 - i * .02, .2, .042], .006, (noise(i, 4) - .5) * .7);
  }
};
