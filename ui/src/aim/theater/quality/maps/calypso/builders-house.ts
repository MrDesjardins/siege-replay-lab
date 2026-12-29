/**
 * The rest of the house: the lobby's split staircase and the basement flights, the bar
 * pieces, the vault and security fittings and the small service units. Local frame: +X front,
 * +Y left, +Z up, origin on the floor at the centre.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const WALNUT = '#4a2416', WALNUT_PALE = '#7b4524', BRASS = '#c99f4a', MARBLE = '#e8e1d2', CARPET = '#7e1a24',
  STEEL = '#8b949c', STEEL_DARK = '#4a5158', CHROME = '#c9ced4', BLACK = '#17171a', LINEN = '#eee8d8', GOLD = '#e0ae38';

/**
 * A stair flight rising toward +X to the record height, red carpet and brass rails.
 * Variant 0 starts on the floor and is solid, 1 starts on a 1.3 m landing and is open
 * underneath, 2 is that landing, 3 is a plain concrete flight from the floor.
 */
export const stairFlight: Builder = (prop, { L, W, H, variant }) => {
  if (variant === 2) {
    prop.box('paint', MARBLE, [0, 0, H - .1], [L, W, .2], .015);
    prop.box('matte', CARPET, [0, 0, H + .008], [L - .1, W - .5, .016], .004);
    for (const x of [-L / 2 + .12, L / 2 - .12]) for (const y of [-W / 2 + .12, W / 2 - .12]) {
      prop.lathe('paint', MARBLE, [x, y, 0], [[0, .002], [.11, .002], [.08, .08], [.07, H - .2], [0, H - .2]], 10);
    }
    prop.tube('metal', BRASS, [[-L / 2 + .08, -W / 2 + .06, H + .92], [L / 2 - .08, -W / 2 + .06, H + .92]], .03, .1, 8);
    for (let i = 0; i <= 4; i++) {
      const x = -L / 2 + .08 + i * (L - .16) / 4;
      prop.rod('metal', BRASS, [x, -W / 2 + .06, H], [x, -W / 2 + .06, H + .92], .022, .022, 6);
    }
    return;
  }
  const plain = variant === 3, base = variant === 1 ? 1.3 : 0;
  const n = Math.max(4, Math.round((H - base) / (plain ? .28 : .2))), going = L / n, rise = (H - base) / n;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i + .5) * going, z = base + (i + 1) * rise;
    const bottom = variant === 1 ? z - rise - .14 : 0;
    prop.box('paint', plain ? '#a7a39a' : MARBLE, [x, 0, (z + bottom) / 2], [going + .004, W, z - bottom], .008);
    if (plain) prop.box('metal', '#c9a227', [x - going / 2 + .03, 0, z + .006], [.06, W - .04, .012], .002);
    else {
      prop.box('matte', CARPET, [x, 0, z + .008], [going + .004, W * .62, .016], .002);
      prop.rod('metal', BRASS, [x - going / 2 + .02, -W * .33, z + .018], [x - going / 2 + .02, W * .33, z + .018], .012, .012, 6);
    }
  }
  const rail = .9;
  for (const y of [-W / 2 + .05, W / 2 - .05]) {
    const metal = plain ? STEEL_DARK : BRASS;
    prop.tube('metal', metal, [[-L / 2 + going / 2, y, base + rise + rail], [L / 2 - going / 2, y, H + rail]], .032, .1, 8);
    for (let i = 0; i < n; i += 2) {
      const x = -L / 2 + (i + .5) * going, z = base + (i + 1) * rise;
      prop.rod('metal', metal, [x, y, z], [x, y, z + rail], .018, .018, 6);
    }
  }
};

/** Horizontal bottles in one bay, their necks toward +X. */
function bottle(prop: Prop, x: number, y: number, z: number, seed: number) {
  prop.instance('calypso-bottle', () => new THREE.LatheGeometry(
    [[0, 0], [.042, 0], [.042, .18], [.015, .23], [.015, .3], [0, .3]].map(([r, h]) => new THREE.Vector2(r, h)), 7).rotateZ(-Math.PI / 2),
  'glass', ['#3a1418', '#16361f', '#5a3a12', '#6d1726', '#20303a'][Math.floor(noise(seed, y, z) * 5)], matrix(x, y, z));
}

/**
 * A wine or liquor rack with stepped shelves, so the bottles show from above as well as from
 * the front. Variant 0 stands on the floor, 1 hangs on a wall (height = centre). Back at -X.
 */
export const wineRack: Builder = (prop, { L, W, H, variant }) => {
  const wallHung = variant === 1;
  const z0 = wallHung ? H - .55 : 0, z1 = wallHung ? H + .55 : H;
  const back = -L / 2, tiers = 4, rise = (z1 - z0 - .28) / tiers;
  prop.box('wood', WALNUT, [back + .025, 0, (z0 + z1) / 2], [.05, W, z1 - z0], .008);
  for (let k = 0; k < tiers; k++) {
    const z = z0 + (k + 1) * rise - .04, depth = L * (1 - k * .2);
    prop.box('wood', WALNUT_PALE, [back + depth / 2, 0, z], [depth, W - .04, .04], .008);
    for (const y of [-W / 2 + .025, W / 2 - .025]) prop.box('wood', WALNUT, [back + depth / 2, y, z - rise / 2], [depth, .05, rise], .01);
    for (let y = -W / 2 + .13, i = 0; y < W / 2 - .09; y += .15, i++) {
      if (noise(k, i) > .1) bottle(prop, back + depth - .07, y, z + .02, k * 31 + i);
    }
  }
};

/** The bar's rounded end: a D-shaped counter round a mirrored bottle column. Rounded toward +X. */
export const barColumn: Builder = (prop, { L, W, H }) => {
  const half = (k: number): [number, number][] => Array.from({ length: 15 }, (_, i) => {
    const a = -Math.PI / 2 + i / 14 * Math.PI;
    return [Math.cos(a) * (L - k), Math.sin(a) * (W / 2 - k)] as [number, number];
  }).map(([x, y]) => [x - L / 2 + k / 2, y] as [number, number]);
  prop.slab('wood', WALNUT, half(.12), 0, 1.04, .02);
  prop.slab('paint', MARBLE, half(0), 1.04, 1.11, .015);
  prop.tube('metal', BRASS, half(.02).map(([x, y]) => [x, y, .2] as P3), .026, .1, 8);
  const r = Math.min(L, W) * .24, top = Math.min(2.6, H);
  prop.lathe('paint', MARBLE, [-L * .14, 0, 1.11], [[0, 0], [r, 0], [r, top - 1.11], [0, top - 1.11]], 20);
  for (const z of [1.45, 1.9]) {
    prop.lathe('metal', BRASS, [-L * .14, 0, z], [[r, 0], [r + .2, 0], [r + .2, .03], [r, .03]], 20);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      prop.lathe('glass', ['#7a3b12', '#1f4a2a', '#c99b3a', '#8a1c30'][i % 4], [-L * .14 + Math.cos(a) * (r + .11), Math.sin(a) * (r + .11), z + .03],
        [[0, 0], [.042, 0], [.042, .17], [.015, .22], [.015, .29], [0, .29]], 7);
    }
  }
  prop.lathe('metal', GOLD, [-L * .14, 0, top - .05], [[0, 0], [r + .08, 0], [r + .08, .09], [0, .09]], 20);
};

/** A half-round counter against a wall, lit under its rim. Flat back at -X, the arc toward +X. */
export const halfRoundBar: Builder = (prop, { L, W, H }) => {
  const arc = (k: number, n = 18): [number, number][] => Array.from({ length: n + 1 }, (_, i) => {
    const a = -Math.PI / 2 + i / n * Math.PI;
    return [-L / 2 + Math.cos(a) * (L - k), Math.sin(a) * (W / 2 - k)];
  });
  const top = Math.min(1.1, H);
  prop.slab('wood', '#2b2430', arc(.14), 0, top - .06, .02);
  prop.tube('glow', '#ff6a4a', arc(.11).map(([x, y]) => [x, y, top - .12] as P3), .028, .1, 6);
  prop.tube('glow', '#ffc070', arc(.11).map(([x, y]) => [x, y, .1] as P3), .022, .1, 6);
  prop.slab('paint', '#3b3338', arc(0), top - .06, top, .015);
  prop.tube('metal', BRASS, arc(.03).map(([x, y]) => [x, y, top] as P3), .028, .1, 8);
  prop.box('wood', WALNUT, [-L / 2 + .14, 0, .5], [.28, W * .6, 1], .02);
  for (let i = 0; i < 12; i++) {
    prop.lathe('glass', ['#7a3b12', '#1f4a2a', '#c99b3a', '#cfe0ea'][i % 4], [-L / 2 + .14, -W * .27 + i * W * .049, 1],
      [[0, 0], [.048, 0], [.048, .2], [.017, .25], [.017, .33], [0, .33]], 7);
  }
  for (let i = 0; i < 5; i++) {
    const a = -1.1 + i * .55;
    prop.lathe('glass', '#e4eef2', [-L / 2 + Math.cos(a) * (L - .3), Math.sin(a) * (W / 2 - .3), top],
      [[0, .002], [.04, .002], [.008, .02], [.008, .09], [.05, .12], [.055, .18]], 8);
  }
};

/** A strapped stack of banknotes. */
function notes(prop: Prop, x: number, y: number, z: number, layers: number, yaw = 0) {
  for (let i = 0; i < layers; i++) {
    prop.instance('calypso-notes', () => new THREE.BoxGeometry(.24, .11, .034), 'matte', i % 2 ? '#8fae84' : '#a9c49a',
      matrix(x, y, z + .018 + i * .036, yaw));
  }
  prop.instance('calypso-band', () => new THREE.BoxGeometry(.055, .116, .008), 'paint', LINEN, matrix(x, y, z + layers * .036 + .003, yaw));
}
const ingot = (prop: Prop, x: number, y: number, z: number, yaw = 0) => prop.instance('calypso-ingot',
  () => new THREE.CylinderGeometry(.055, .072, .07, 4, 1).rotateY(Math.PI / 4).scale(2.2, 1, 1).rotateX(Math.PI / 2),
  'metal', GOLD, matrix(x, y, z + .035, yaw));

function longRifle(prop: Prop, at: P3, length: number, flip = 1, yaw = 0) {
  const [x, y, z] = at, c = Math.cos(yaw), s = Math.sin(yaw);
  const p = (d: number): [number, number] => [x + c * d * flip, y + s * d * flip];
  const part = (finish: 'metal' | 'wood' | 'rubber', color: string, d: number, l: number, w: number, h: number) =>
    prop.box(finish, color, [...p(d * length), z], [l * length, w, h], .006, yaw);
  part('rubber', BLACK, 0, .42, .06, .07);
  part('metal', STEEL_DARK, .34, .34, .032, .03);
  part('wood', WALNUT_PALE, -.34, .3, .05, .09);
  part('rubber', BLACK, -.05, .09, .045, .045);
}

/**
 * Counting and display tables. Variant 0 cash, 1 gold bars and cash, 2 a weapons bench,
 * 3 a vault trolley loaded with blue-strapped notes, 4 a pallet of gold.
 */
export const moneyTable: Builder = (prop, { L, W, H, variant }) => {
  if (variant === 4) {
    for (let i = 0; i < 5; i++) prop.box('wood', '#b08a56', [0, -W / 2 + .06 + i * (W - .12) / 4, .09], [L, .11, .04], .006);
    for (const x of [-L / 2 + .06, 0, L / 2 - .06]) prop.box('wood', '#8a6a40', [x, 0, .035], [.1, W, .07], .008);
    const cols = Math.max(2, Math.floor(L / .28)), rows = Math.max(2, Math.floor(W / .17));
    for (let k = 0; k < 3; k++) for (let i = 0; i < cols - k; i++) for (let j = 0; j < rows - k; j++) {
      ingot(prop, -(cols - k - 1) * .14 + i * .28, -(rows - k - 1) * .085 + j * .17, .11 + k * .072);
    }
    return;
  }
  const top = Math.min(.9, H);
  const trolley = variant === 3;
  for (const x of [-L / 2 + .1, L / 2 - .1]) for (const y of [-W / 2 + .1, W / 2 - .1]) {
    prop.box('metal', STEEL_DARK, [x, y, (top - .05) / 2 + (trolley ? .06 : 0)], [.07, .07, top - (trolley ? .17 : .05)], .01);
    if (trolley) prop.rod('rubber', BLACK, [x, y - .04, .07], [x, y + .04, .07], .07, .07, 10);
  }
  prop.box('metal', STEEL, [0, 0, .3], [L - .14, W - .14, .04], .008);
  prop.box(variant === 2 ? 'wood' : 'metal', variant === 2 ? WALNUT_PALE : CHROME, [0, 0, top - .03], [L, W, .06], .012);
  if (variant === 2) {
    for (let i = 0; i < 3; i++) longRifle(prop, [-L / 2 + .3 + i * (L - .6) / 2, 0, top + .035], Math.min(.95, W * .9), i % 2 ? -1 : 1, Math.PI / 2 + .1 * i);
    for (let i = 0; i < 4; i++) prop.box('paint', '#4d5a32', [-L * .3 + i * L * .2, W * .3, top + .06], [.22, .13, .12], .015, i * .2);
    prop.box('paint', '#4d5a32', [0, 0, .42], [L * .5, W * .6, .2], .02);
    return;
  }
  const nx = Math.max(2, Math.floor((L - .2) / .34)), ny = Math.max(2, Math.floor((W - .1) / .22));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = -(nx - 1) * .17 + i * .34, y = -(ny - 1) * .11 + j * .22;
    if (variant === 1 && i >= nx / 2) { ingot(prop, x, y, top); if (noise(i, j) > .5) ingot(prop, x, y, top + .072, .1); }
    else if (noise(i, j, variant) > .15) {
      notes(prop, x, y, top, 1 + Math.floor(noise(j, i) * 5), noise(i + 3, j) * .2 - .1);
      if (trolley) prop.box('paint', '#2f62a8', [x, y, top + .004 + 6 * .036], [.07, .12, .012], .002);
    }
  }
  if (trolley) for (let i = 0; i < 6; i++) notes(prop, -L * .36 + i * L * .14, (noise(i) - .5) * W * .5, .32, 2 + i % 3);
};

/** A bank of safe-deposit doors against a wall, a few standing open. Back at -X. */
export const depositWall: Builder = (prop, { L, W, H }) => {
  prop.box('metal', STEEL_DARK, [-.02, 0, H / 2], [L - .04, W, H], .012);
  const cols = Math.max(2, Math.round(W / .3)), rows = Math.max(3, Math.round(H / .24));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const y = -W / 2 + (i + .5) * W / cols, z = (j + .5) * H / rows, open = noise(i, j, W) > .93;
    prop.box('metal', open ? '#20242a' : (i + j) % 2 ? '#aab2b9' : '#9aa3aa', [L / 2 - .03, y, z], [.02, W / cols - .03, H / rows - .03], .004);
    if (open) prop.box('metal', CHROME, [L / 2 - .015, y - W / cols * .44, z], [.03, .02, H / rows - .04], .003);
    else prop.instance('calypso-lock', () => new THREE.CylinderGeometry(.018, .018, .016, 6).rotateZ(Math.PI / 2), 'metal', BRASS, matrix(L / 2 - .016, y, z));
  }
  prop.box('metal', CHROME, [0, 0, H + .02], [L, W, .04], .008);
};

/** Surveillance screens hung on a wall (height = centre). Back at -X. */
export const monitorWall: Builder = (prop, { L, W, H }) => {
  const x = -L / 2;
  prop.box('metal', BLACK, [x + .03, 0, H], [.06, W, 1.02], .012);
  const cols = Math.max(2, Math.round(W / .62));
  for (let i = 0; i < cols; i++) for (const s of [-1, 1]) {
    const y = -W / 2 + (i + .5) * W / cols;
    prop.box('metal', STEEL_DARK, [x + .1, y, H + s * .25], [.09, W / cols - .05, .45], .012);
    prop.box('glow', noise(i, s) > .5 ? '#6fb8e8' : '#8fd8c8', [x + .15, y, H + s * .25], [.008, W / cols - .11, .37], .002);
    prop.box('glow', '#1c3a50', [x + .156, y + W / cols * (noise(s, i) - .5) * .3, H + s * .25 - .05], [.004, W / cols * .3, .14], .001);
  }
};

/** The security room's console island: a long desk with screens on both sides. Runs along X. */
export const consoleIsland: Builder = (prop, { L, W, H }) => {
  const top = .78;
  prop.box('metal', STEEL_DARK, [0, 0, .37], [L - .2, W * .34, .74], .02);
  prop.box('paint', '#59646a', [0, 0, top - .02], [L, W, .05], .015);
  prop.box('metal', BLACK, [0, 0, top + .14], [L - .3, .1, .26], .012);
  const n = Math.max(2, Math.floor((L - .4) / .75));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const x = -(n - 1) * .375 + i * .75;
    prop.box('metal', BLACK, [x, s * .2, H - .2], [.66, .05, .42], .01, 0, 0, s * .55);
    prop.box('glow', (i + (s > 0 ? 1 : 0)) % 2 ? '#54c8ff' : '#7fe0d0', [x, s * .225, H - .186], [.6, .008, .36], .002, 0, 0, s * .55);
    prop.box('rubber', BLACK, [x, s * W * .34, top + .016], [.44, .16, .024], .006);
    prop.box('glow', '#ffd23f', [x + .3, s * W * .36, top + .014], [.04, .04, .016], .003);
  }
};

/** A wall rack. Variant 0 rifles on a pegboard, 1 pool cues. Height = centre, back at -X. */
export const wallRack: Builder = (prop, { L, W, H, variant }) => {
  const x = -L / 2;
  if (variant === 1) {
    for (const z of [H - .55, H + .3]) prop.box('wood', WALNUT, [x + .05, 0, z], [.1, W, .09], .012);
    for (let y = -W / 2 + .1; y < W / 2 - .05; y += .14) {
      prop.rod('wood', '#d6a868', [x + .1, y, H - .7], [x + .1, y, H + .68], .018, .009, 6);
      prop.rod('wood', WALNUT, [x + .1, y, H - .7], [x + .1, y, H - .35], .021, .019, 6);
    }
    return;
  }
  prop.box('wood', '#5b4630', [x + .02, 0, H], [.04, W, 1.0], .006);
  const along = W > 1.5 ? 2 : 1;
  for (let c = 0; c < along; c++) for (let k = 0; k < 3; k++) {
    const y = -W / 2 + (c + .5) * W / along;
    longRifle(prop, [x + .09, y, H + .3 - k * .3], Math.min(1.1, W / along * .92), (k + c) % 2 ? -1 : 1, Math.PI / 2);
  }
};

/** A cloakroom rail with coats on hangers. Rail runs along Y. */
export const coatRack: Builder = (prop, { L, W, H }) => {
  const rail = Math.min(1.62, H - .14);
  for (const y of [-W / 2 + .03, W / 2 - .03]) {
    prop.box('metal', BRASS, [0, y, .02], [L, .05, .04], .008);
    prop.rod('metal', BRASS, [0, y, 0], [0, y, rail + .12], .022, .022, 8);
  }
  prop.rod('metal', BRASS, [0, -W / 2, rail], [0, W / 2, rail], .018, .018, 8);
    for (let y = -W / 2 + .16, i = 0; y < W / 2 - .12; y += .17, i++) {
    const tone = ['#22252e', '#5a2a2e', '#7a6a50', '#1f3348', '#3c3c42'][Math.floor(noise(i, 2) * 5)];
    prop.side('matte', tone, [[-L * .4, rail - .85], [L * .4, rail - .85], [L * .46, rail - .12], [L * .1, rail - .04], [-L * .1, rail - .04], [-L * .46, rail - .12]], .12, .035, y);
  }
};

/**
 * Small service units, back at -X. Variant 0 cash machine, 1 drinks vending machine,
 * 2 janitor's cart, 3 stainless ice machine, 4 baggage scanner, 5 note counter on a stand.
 */
export const kiosk: Builder = (prop, { L, W, H, variant }) => {
  const front = L / 2;
  if (variant === 0) {
    prop.box('metal', '#2a3f6e', [-.04, 0, H / 2], [L - .08, W, H], .035);
    prop.box('metal', CHROME, [front - .08, 0, 1.0], [.14, W - .1, .1], .015);
    prop.box('glow', '#7fd4ff', [front - .066, 0, 1.3], [.012, W * .6, .3], .003, 0, -.14);
    prop.box('rubber', BLACK, [front - .03, W * .12, 1.06], [.09, W * .3, .014], .002);
    prop.box('glow', '#4ae08a', [front - .06, -W * .28, 1.07], [.02, .1, .02], .002);
    prop.box('glow', '#ffd23f', [front - .08, 0, H - .14], [.014, W * .8, .16], .004);
  } else if (variant === 1) {
    prop.box('paint', '#a51f28', [0, 0, H / 2], [L, W, H], .045);
    prop.box('glow', '#dff0ff', [front + .002, -W * .13, H * .58], [.012, W * .64, H * .62], .003);
    for (let k = 0; k < 4; k++) {
      prop.box('metal', STEEL, [front + .012, -W * .13, H * .32 + k * H * .14], [.012, W * .64, .022], .003);
      for (let i = 0; i < 6; i++) prop.box('paint', ['#c92a2a', '#1c7ed6', '#f08c00', '#2b8a3e', '#e8e8e8'][Math.floor(noise(i, k) * 5)],
        [front + .016, -W * .4 + i * W * .108, H * .32 + k * H * .14 + .09], [.012, W * .07, .14], .004);
    }
    prop.box('rubber', BLACK, [front + .006, -W * .13, H * .14], [.014, W * .6, .14], .003);
    prop.box('metal', CHROME, [front + .006, W * .34, H * .55], [.02, W * .18, .5], .006);
    prop.box('glow', '#4ae08a', [front + .02, W * .34, H * .64], [.008, W * .1, .08], .002);
  } else if (variant === 2) {
    prop.box('rubber', '#d8a51e', [-L * .1, 0, .18], [L * .7, W * .8, .16], .03);
    for (const x of [-L * .4, L * .2]) for (const y of [-W * .34, W * .34]) prop.rod('rubber', BLACK, [x, y - .03, .06], [x, y + .03, .06], .06, .06, 8);
    for (const y of [-W * .34, W * .34]) prop.rod('metal', CHROME, [-L * .42, y, .2], [-L * .42, y, .95], .018, .018, 6);
    prop.box('rubber', '#d8a51e', [-L * .2, 0, .58], [L * .42, W * .72, .05], .012);
    for (let i = 0; i < 3; i++) prop.lathe('paint', ['#2b7fd0', '#e8e8e8', '#2b8a3e'][i], [-L * .2, -W * .2 + i * W * .2, .6], [[0, 0], [.06, 0], [.06, .18], [.02, .22], [.02, .28], [0, .28]], 8);
    prop.lathe('rubber', '#c92a2a', [L * .3, 0, .06], [[0, .002], [.16, .002], [.2, .3], [.17, .3], [.14, .05]], 12);
    prop.rod('wood', '#c9a06a', [L * .3, 0, .1], [-L * .42, 0, Math.min(1.3, H)], .016, .016, 6);
  } else if (variant === 3) {
    prop.box('metal', '#b9c0c6', [0, 0, H / 2], [L, W, H], .04);
    prop.box('metal', STEEL, [0, 0, H - .02], [L - .14, W - .14, .045], .01);
    for (const y of [-W * .23, W * .23]) {
      prop.box('metal', '#d5dade', [front + .006, y, H * .52], [.014, W * .42, H * .7], .004);
      prop.box('metal', STEEL_DARK, [front + .022, y - Math.sign(y) * W * .16, H * .56], [.022, .035, .3], .006);
    }
  } else if (variant === 4) {
    prop.box('metal', '#3d454c', [0, 0, .34], [L, W * .7, .68], .03);
    prop.box('rubber', BLACK, [0, 0, .71], [L, W * .6, .05], .012);
    prop.box('paint', '#cfd4d6', [0, 0, 1.04], [L * .46, W, .62], .06);
    for (const x of [-1, 1]) prop.box('rubber', '#22262a', [x * L * .235, 0, .96], [.02, W * .6, .44], .003);
    prop.box('glow', '#54e0a0', [0, W / 2 + .004, 1.18], [L * .2, .01, .14], .002);
  } else {
    prop.box('metal', STEEL_DARK, [0, 0, .4], [L * .9, W * .9, .8], .02);
    prop.box('paint', '#cfd4d6', [0, 0, .97], [L * .72, W * .72, .28], .05);
    prop.box('glow', '#4ae08a', [front * .72 + .005, W * .15, 1.0], [.01, W * .26, .08], .002);
    notes(prop, -L * .06, 0, 1.11, 3);
  }
};

/** Loose things lying on the floor. Variant 0 spilled chips and coins, 1 red money bags. */
export const litter: Builder = (prop, { L, W, variant }) => {
  if (variant === 1) {
    for (let i = 0; i < 4; i++) {
      const x = (noise(i, 1) - .5) * (L - .4), y = -W / 2 + (i + .5) * W / 4;
      prop.lathe('matte', i % 2 ? '#8e2a26' : '#6f1d1c', [x, y, 0], [[0, .002], [.15, .01], [.19, .1], [.13, .22], [.04, .26], [.07, .31], [0, .31]], 9);
    }
    return;
  }
  for (let i = 0; i < 46; i++) {
    prop.instance('calypso-coin', () => new THREE.CylinderGeometry(.045, .045, .014, 7).rotateX(Math.PI / 2), 'metal',
      ['#c99f4a', '#8b949c', '#b23a2a', '#2f5d8c'][i % 4], matrix((noise(i, 3) - .5) * (L - .1), (noise(i, 4) - .5) * (W - .1), .008, 0, noise(i) * .2));
  }
  for (let i = 0; i < 5; i++) prop.box('matte', '#a9c49a', [(noise(i, 5) - .5) * (L - .3), (noise(i, 6) - .5) * (W - .3), .02], [.24, .11, .02], .003, noise(i, 7) * 3);
};
