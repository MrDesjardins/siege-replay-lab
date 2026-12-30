/**
 * Restaurant, kitchen, reception and party room models. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type Prop } from '../../props/kit.ts';

const VINYL = '#b3261f', VINYL_DARK = '#7d1915', CREAM = '#e9dcc0', CHROME = '#c9ced2', OAK = '#8a5a34', OAK_DARK = '#4e3018',
  SALMON = '#c1775a', TOP = '#d8b088', STEEL = '#8f969c', BLACK = '#1b1c1f', CHINA = '#f1eee6';

const bottle = () => new THREE.LatheGeometry([[0, 0], [.035, .003], [.036, .13], [.013, .17], [.012, .23], [0, .235]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 7).rotateX(Math.PI / 2);

function plate(prop: Prop, x: number, y: number, z: number, r = .13) {
  prop.lathe('paint', CHINA, [x, y, z], [[0, .004], [r * .6, .004], [r, .022], [r * .95, .027], [r * .55, .012], [0, .012]], 14);
}

/** A diner booth: two red vinyl benches at the ends of W facing each other across a chrome-edged table. */
export const dinerBooth: Builder = (prop, { L, W, H }) => {
  const seat = .44, depth = Math.min(.62, W * .27), back = .17;
  for (const side of [-1, 1]) {
    const edge = side * W / 2;
    prop.box('wood', OAK_DARK, [0, edge - side * depth / 2, seat * .33], [L - .06, depth, seat * .66], .015);
    prop.box('matte', VINYL, [0, edge - side * (depth / 2 + back / 2), seat - .06], [L - .04, depth - back, .14], .055);
    prop.box('matte', VINYL_DARK, [0, edge - side * back / 2, (H + seat * .6) / 2], [L - .02, back, H - seat * .6], .06);
    prop.box('metal', CHROME, [0, edge - side * back / 2, H - .012], [L, back + .015, .024], .008);
    const ribs = Math.max(4, Math.round(L / .24));
    for (let i = 0; i < ribs; i++) {
      prop.box('matte', VINYL, [-L / 2 + (i + .5) * L / ribs, edge - side * (back + .015), (H + seat) / 2 + .01],
        [L / ribs - .035, .05, H - seat - .14], .022);
    }
    prop.box('matte', CREAM, [0, edge - side * (back + .045), seat + .16], [L - .08, .012, .08], .003);
  }
  const top = .76, tw = Math.max(.45, W - 2 * depth - .1);
  prop.lathe('metal', CHROME, [0, 0, 0], [[0, 0], [.24, 0], [.2, .035], [.05, .06], [.045, top - .05], [0, top - .05]], 14);
  prop.box('metal', CHROME, [0, 0, top - .03], [L * .84, tw, .045], .016);
  prop.box('paint', CREAM, [0, 0, top - .002], [L * .84 - .05, tw - .05, .012], .003);
  for (const side of [-1, 1]) {
    plate(prop, -L * .1, side * tw * .26, top + .004, .14);
    prop.box('metal', CHROME, [L * .06, side * tw * .26, top + .008], [.18, .022, .008], .002);
    prop.lathe('glass', '#b9d4d8', [-L * .28, side * tw * .2, top + .004], [[0, 0], [.035, 0], [.042, .12], [0, .12]], 9);
  }
  prop.box('metal', CHROME, [L * .3, 0, top + .06], [.11, .15, .11], .02);
  prop.lathe('paint', '#c23a26', [L * .3, .14, top + .004], [[0, 0], [.035, 0], [.035, .14], [.012, .19], [0, .2]], 9);
  prop.lathe('paint', '#e0b52d', [L * .3, -.14, top + .004], [[0, 0], [.035, 0], [.035, .14], [.012, .19], [0, .2]], 9);
};

/**
 * The reception counter: an L with the long arm along the front (+X) and a return running
 * back along -Y, salmon fascia, tan top, till, screen, bell and leaflets.
 */
export const receptionCounter: Builder = (prop, { L, W, H }) => {
  const arm = Math.min(.82, L * .4), h = Math.min(1.08, H - .34), x0 = L / 2 - arm, y1 = -W / 2 + .9;
  const outline = (grow: number): [number, number][] => [
    [-L / 2, -W / 2 - grow], [L / 2 - .34, -W / 2 - grow], [L / 2 + grow, -W / 2 + .34], [L / 2 + grow, W / 2],
    [x0 - grow, W / 2], [x0 - grow, y1 + grow], [-L / 2, y1 + grow],
  ];
  prop.slab('wood', SALMON, outline(-.05), .08, h - .05, .02);
  prop.slab('wood', OAK_DARK, outline(-.1), 0, .08, .008);
  prop.slab('paint', TOP, outline(0), h - .05, h, .018);
  for (let i = 0; i < 7; i++) {
    prop.box('wood', OAK, [L / 2 - .04, -W / 2 + .55 + i * (W - .75) / 6, h * .5], [.025, .06, h * .72], .008);
  }
  prop.box('metal', CHROME, [L / 2 - .02, .12, h * .9], [.025, W - .75, .03], .008);
  // Till and screen on the long arm.
  prop.box('matte', '#3a3d41', [x0 + arm / 2, W * .12, h + .09], [.36, .42, .17], .03);
  prop.box('matte', BLACK, [x0 + arm / 2 - .05, W * .12, h + .27], [.04, .34, .2], .008, 0, -.22);
  prop.box('glow', '#7fc6c2', [x0 + arm / 2 - .072, W * .12, h + .27], [.008, .3, .16], .002, 0, -.22);
  prop.lathe('metal', '#d6b25e', [L / 2 - .24, W * .34, h], [[0, 0], [.08, 0], [.06, .05], [.012, .07], [0, .085]], 12);
  for (let i = 0; i < 4; i++) {
    prop.box('paint', i % 2 ? CREAM : '#5d8f9b', [x0 + arm * .55 + (i % 2) * .1, -W * .12 - i * .14, h + .008 + i * .001], [.2, .13, .01], .002, i * .35);
  }
  // A lamp on the return.
  prop.lathe('metal', '#7d6436', [-L * .2, -W / 2 + .4, h], [[0, 0], [.1, 0], [.02, .04], [.014, .24], [0, .24]], 12);
  prop.lathe('glow', '#ffd596', [-L * .2, -W / 2 + .4, h + .2], [[.15, 0], [.09, .13], [0, .135]], 14);
};

/**
 * The kitchen's middle island: a pale worktop with a board and vegetables at the back (-X)
 * and two black ranges with pans at the front (+X).
 */
export const kitchenIsland: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.92, H - .24), half = L / 2;
  prop.box('metal', STEEL, [-half / 2, 0, top / 2 - .02], [half - .03, W - .04, top - .04], .015);
  prop.box('paint', '#e8e4da', [-half / 2, 0, top - .02], [half, W, .05], .014);
  for (const y of [-W / 4, W / 4]) {
    prop.box('metal', '#3a3d40', [half / 2, y, top / 2 - .02], [half - .05, W / 2 - .07, top - .04], .015);
    prop.box('metal', BLACK, [half / 2, y, top - .02], [half - .02, W / 2 - .06, .05], .012);
    prop.box('glass', '#26303a', [half + -.02, y, top * .45], [.012, W / 2 - .3, top * .4], .002);
    prop.rod('metal', CHROME, [half - .005, y - W * .14, top * .72], [half - .005, y + W * .14, top * .72], .014, .014, 7);
    for (const x of [half * .25, half * .72]) for (const dy of [-W * .1, W * .1]) {
      prop.lathe('metal', '#55595e', [x, y + dy, top + .005], [[.05, 0], [.1, .004], [.105, .016], [.05, .02], [0, .012]], 14);
    }
  }
  prop.lathe('metal', CHROME, [half * .72, W * .35, top + .02], [[0, 0], [.13, 0], [.135, .15], [.12, .15], [.11, .02]], 16);
  prop.lathe('metal', '#8c4e2c', [half * .25, -W * .15, top + .02], [[0, 0], [.14, 0], [.165, .075], [.15, .075], [.12, .015]], 16);
  prop.rod('matte', BLACK, [half * .25, -W * .15 - .15, top + .085], [half * .25, -W * .15 - .42, top + .1], .018);
  prop.box('wood', OAK, [-half * .55, W * .18, top + .02], [half * .55, W * .24, .032], .008);
  for (let i = 0; i < 14; i++) {
    const x = -half * .5 + (noise(i, 1) - .5) * half * .6, y = (noise(i, 2) - .5) * W * .8;
    prop.lathe('paint', ['#c4321f', '#5b8c34', '#e09a2a', '#c4321f'][i % 4]!, [x, y, top + (Math.abs(y - W * .18) < W * .12 ? .036 : .006)],
      [[0, 0], [.038, .012], [.042, .04], [.025, .066], [0, .07]], 8);
  }
  plate(prop, -half * .5, -W * .34, top + .006, .16);
};

/** A dance floor of lit tiles in a chequer. */
export const danceFloor: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#24262b', [0, 0, H * .3], [L, W, H * .6], .012);
  const n = 4, dx = (L - .1) / n, dy = (W - .1) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    prop.box('glow', (i + j) % 2 ? '#d14a7a' : (i + 2 * j) % 3 ? '#efb3c6' : '#8f6fe0',
      [-L / 2 + .05 + (i + .5) * dx, -W / 2 + .05 + (j + .5) * dy, H * .6], [dx - .045, dy - .045, .02], .004);
  }
};

/** The party room's disc jockey bench: two decks, a mixer, a crate of records and a speaker at +Y. */
export const djDeck: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.92, H - .3), speaker = W * .24, bench = W - speaker - .08, at = -speaker / 2 - .04;
  prop.box('matte', '#26272d', [0, at, top / 2], [L * .8, bench, top], .02);
  prop.box('metal', CHROME, [L * .4, at, top - .02], [.02, bench, .03], .006);
  prop.box('glow', '#a35cf0', [L * .401, at, top * .62], [.008, bench - .12, .05], .002);
  for (const side of [-1, 1]) {
    const y = at + side * bench * .3;
    prop.box('metal', '#9a9fa6', [0, y, top + .035], [L * .55, bench * .3, .07], .015);
    prop.lathe('matte', BLACK, [0, y, top + .07], [[0, 0], [Math.min(.17, L * .26), 0], [Math.min(.165, L * .25), .014], [0, .016]], 24);
    prop.lathe('paint', side > 0 ? '#c83b3b' : '#3b7bc8', [0, y, top + .086], [[0, 0], [.055, 0], [0, .006]], 16);
    prop.rod('metal', CHROME, [-L * .2, y + .17, top + .11], [L * .04, y + .08, top + .09], .008);
  }
  prop.box('matte', '#44474e', [0, at, top + .045], [L * .5, bench * .16, .08], .012);
  for (let i = 0; i < 4; i++) {
    prop.rod('metal', CHROME, [-L * .12 + i * L * .08, at - .05, top + .08], [-L * .12 + i * L * .08, at - .05, top + .13], .016, .012, 8);
  }
  const sy = W / 2 - speaker / 2;
  prop.box('matte', '#17181b', [0, sy, H / 2], [L * .7, speaker, H], .03);
  for (const [z, r] of [[H * .3, speaker * .34], [H * .72, speaker * .2]] as const) {
    prop.rod('metal', STEEL, [L * .35, sy, z], [L * .37, sy, z], r, r, 18);
    prop.rod('matte', BLACK, [L * .37, sy, z], [L * .378, sy, z], r * .76, r * .4, 18);
  }
};

/** A servery counter: panelled front, lit shelf of bottles and jars behind a brass rail. */
export const litCounter: Builder = (prop, { L, W, H }) => {
  const top = Math.min(1.05, H - .32);
  prop.box('wood', OAK_DARK, [-L * .04, 0, top / 2], [L * .76, W, top], .02);
  prop.box('wood', '#b8813f', [0, 0, top], [L, W + .02, .055], .016);
  const bays = Math.max(2, Math.round(W / .62));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays;
    prop.box('wood', OAK, [L * .35, y, top * .5], [.025, W / bays - .1, top * .66], .008);
    prop.box('glow', '#ffcf73', [L * .28, y, top + .07], [.16, .2, .085], .03);
  }
  prop.rod('metal', '#c9a04e', [L * .45, -W / 2 + .06, .18], [L * .45, W / 2 - .06, .18], .024);
  for (let i = 0; i < Math.round(W / .2); i++) {
    prop.instance('outback-bottle', bottle, 'glass', ['#3c6b3c', '#8c4a1f', '#d8d2bc', '#284a60'][i % 4]!,
      matrix(-L * .26 + noise(i, 4) * .06, -W / 2 + .12 + i * .2, top + .028));
  }
};
