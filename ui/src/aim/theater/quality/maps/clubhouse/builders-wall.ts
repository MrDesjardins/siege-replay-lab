/**
 * Wall dressing and garage odds and ends. +X front (back on the wall), +Y left, +Z up.
 * Wall items take H as the height of their centre. All artwork is original.
 */
import { noise, type Builder, type Prop, type P3 } from '../../props/kit.ts';

const DARK = '#1d1f22', ALU = '#aab0b4';

/** Strokes of a letter in a 1 x 1 box, as polylines of [across, up]. */
const LETTERS: Record<string, [number, number][][]> = {
  B: [[[0, 0], [0, 1], [.65, 1], [.85, .85], [.85, .65], [.65, .5], [0, .5]], [[.65, .5], [.9, .35], [.9, .15], [.65, 0], [0, 0]]],
  A: [[[0, 0], [.45, 1], [.9, 0]], [[.18, .38], [.72, .38]]],
  R: [[[0, 0], [0, 1], [.65, 1], [.85, .85], [.85, .65], [.65, .5], [0, .5]], [[.45, .5], [.9, 0]]],
  C: [[[.9, .85], [.65, 1], [.25, 1], [0, .75], [0, .25], [.25, 0], [.65, 0], [.9, .15]]],
  L: [[[0, 1], [0, 0], [.8, 0]]],
  U: [[[0, 1], [0, .25], [.25, 0], [.65, 0], [.9, .25], [.9, 1]]],
};

/** Glowing tube lettering on a dark board. As seen from the front, +Y is the reader's right. */
function neon(prop: Prop, word: string, color: string, L: number, W: number, H: number) {
  const back = -L / 2, cell = (W - .12) / word.length, wide = cell * .7, tall = Math.min(.46, cell * 1.3);
  prop.box('paint', '#151217', [back + .02, 0, H], [.035, W, tall + .16], .008);
  prop.box('glow', color, [back + .045, 0, H - tall / 2 - .05], [.008, W - .16, .018], .001);
  [...word].forEach((letter, i) => {
    const y0 = -W / 2 + .06 + cell * i + (cell - wide) / 2;
    for (const stroke of LETTERS[letter]) {
      prop.tube('glow', color, stroke.map(([u, v]): P3 => [back + .06, y0 + u * wide, H - tall / 2 + .02 + v * tall * .92]), .016, .03, 6);
    }
  });
}

export const neonBar: Builder = (prop, { L, W, H }) => neon(prop, 'BAR', '#ff4a34', L, W, H);
export const neonClub: Builder = (prop, { L, W, H }) => neon(prop, 'CLUB', '#c85ae8', L, W, H);

/** Club pennant on a rod: a dark field, pale end bands and a disc. Not a real flag or crest. */
export const banner: Builder = (prop, { L, W, H, variant }) => {
  const [field, trim] = [['#5a1a20', '#d8c9a0'], ['#20344f', '#c99a34']][variant % 2], tall = .62, x = -L / 2 + .03;
  prop.rod('metal', ALU, [x, -W / 2, H + tall / 2], [x, W / 2, H + tall / 2], .012);
  prop.box('matte', field, [x + .012, 0, H], [.012, W - .06, tall], .004);
  for (const s of [-1, 1]) prop.box('matte', trim, [x + .02, s * (W / 2 - .16), H], [.006, .07, tall - .02], .002);
  prop.rod('matte', trim, [x + .018, 0, H], [x + .026, 0, H], tall * .3, tall * .3, 20);
  prop.rod('matte', field, [x + .026, 0, H], [x + .029, 0, H], tall * .17, tall * .17, 16);
};

/** Dart board in an open wooden case. */
export const dartboard: Builder = (prop, { L, W, H }) => {
  const x = -L / 2, r = Math.min(.24, W * .26);
  prop.box('wood', '#5a3420', [x + .025, 0, H], [.04, r * 2 + .1, r * 2 + .1], .008);
  [['#161616', 1], ['#d8d2bc', .8], ['#2f6a3a', .62], ['#d8d2bc', .5], ['#a3261e', .14]].forEach(([color, k], i) => {
    prop.rod('matte', color as string, [x + .045 + i * .002, 0, H], [x + .05 + i * .002, 0, H], r * (k as number), r * (k as number), 24);
  });
  for (const s of [-1, 1]) prop.box('wood', '#4a2a18', [x + .07, s * (r + .12), H], [.03, .13, r * 2 + .1], .006, -s * .5);
};

/** Speaker cabinet with two cones. H is its top when it stands, its centre on a wall. */
export const speaker: Builder = (prop, { L, W, H, variant }) => {
  const wall = variant % 2 === 1, tall = wall ? .6 : H, mid = wall ? H : H / 2;
  prop.box('paint', '#141517', [0, 0, mid], [L, W, tall], .025);
  for (const [z, r] of [[mid + tall * .22, W * .2], [mid - tall * .16, W * .34]] as const) {
    prop.rod('rubber', '#2e3034', [L / 2 - .01, 0, z], [L / 2 + .008, 0, z], r, r, 18);
    prop.rod('metal', '#80858a', [L / 2, 0, z], [L / 2 + .016, 0, z], r * .32, r * .32, 12);
  }
};

/** Pegboard with hand tools. */
export const toolBoard: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .02, tall = .9;
  prop.box('wood', '#b8915a', [x, 0, H], [.035, W, tall], .006);
  const n = Math.floor((W - .2) / .2);
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + .16 + i * (W - .32) / Math.max(1, n - 1), top = H + .28 - .1 * noise(i), len = .28 + .22 * noise(i, 2), f = x + .04;
    prop.rod('metal', i % 3 === 0 ? '#a3342a' : '#8f9498', [f, y, top], [f, y, top - len], .018);
    if (i % 3 === 0) prop.box('metal', '#4a4e52', [f, y, top], [.04, .13, .05], .008);
    else if (i % 3 === 1) prop.tube('metal', ALU, [[f, y - .04, top + .05], [f, y - .045, top], [f, y + .045, top], [f, y + .04, top + .05]], .014);
    else prop.box('rubber', '#d8a82a', [f, y, top - len - .05], [.04, .05, .14], .012);
  }
};

/** Painted club emblem: a spoked wheel over crossed spanners and two stripes. */
export const mural: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .012, r = Math.min(.55, W * .28), ink = '#1c1a1c', f = x + .016;
  prop.box('matte', '#cfc9b8', [x, 0, H], [.012, W, r * 2 + .5], .002);
  for (const z of [H - r - .16, H + r + .16]) prop.box('matte', '#8e2a22', [x + .008, 0, z], [.008, W - .1, .09], .001);
  const circle = (k: number): P3[] => Array.from({ length: 20 }, (_, i) => {
    const a = i / 20 * Math.PI * 2;
    return [f, Math.cos(a) * r * k, H + Math.sin(a) * r * k];
  });
  prop.tube('matte', ink, circle(.82), .045, .05, 6, true);
  prop.tube('matte', '#8e2a22', circle(.62), .016, .04, 5, true);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    prop.rod('matte', ink, [f, 0, H], [f, Math.cos(a) * r * .8, H + Math.sin(a) * r * .8], .016, .016, 6);
  }
  prop.rod('matte', ink, [f, 0, H], [f + .012, 0, H], r * .2, r * .2, 16);
  for (const s of [-1, 1]) {
    const a: P3 = [f + .02, -s * r * 1.05, H - r * .8], b: P3 = [f + .02, s * r * 1.05, H + r * .8];
    prop.rod('matte', '#3a3f45', a, b, .042, .042, 8);
    for (const p of [a, b]) prop.rod('matte', '#3a3f45', [p[0] - .008, p[1], p[2]], [p[0] + .008, p[1], p[2]], .095, .095, 12);
  }
};

/** Stack of tyres lying flat. */
export const tyres: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2 - .02, thick = .19, n = Math.max(2, Math.round(H / thick));
  for (let i = 0; i < n; i++) {
    const x = (noise(i, 1) - .5) * .04, y = (noise(i, 2) - .5) * .04, z = i * thick;
    prop.lathe('rubber', i % 2 ? '#1b1c1e' : '#242629', [x, y, z],
      [[r * .5, .02], [r * .8, 0], [r, .04], [r, .14], [r * .8, thick - .004], [r * .5, thick - .02], [r * .5, .02]], 20);
  }
};

/** Yellow fuel cans. */
export const jerryCans: Builder = (prop, { L, W, H }) => {
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * L * .12, y = (i - 1) * W * .3, turn = (noise(i) - .5) * .5, tall = H * (.82 - .06 * i);
    prop.box('paint', '#d3a41c', [x, y, tall / 2], [L * .62, W * .24, tall], .035, turn);
    prop.box('paint', '#b3891a', [x, y, tall + .02], [L * .3, W * .08, .04], .012, turn);
    prop.rod('rubber', DARK, [x + L * .2, y, tall], [x + L * .22, y, H], .028);
  }
};
