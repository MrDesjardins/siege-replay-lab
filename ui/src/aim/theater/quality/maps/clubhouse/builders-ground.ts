/** Ground-floor models. Same frame: +X front, +Y left, +Z up, metres, floor at 0. */
import { noise, type Builder, type Prop } from '../../props/kit.ts';

const DARK = '#1d1f22', ALU = '#aab0b4', WOOD = '#5a2f1c';

function bottle(prop: Prop, x: number, y: number, z: number, color: string) {
  prop.lathe('glass', color, [x, y, z], [[0, 0], [.036, 0], [.038, .17], [.012, .23], [.012, .3], [0, .3]], 10);
  prop.box('matte', '#d8d2c0', [x + .037, y, z + .09], [.004, .045, .07], .001);
}

const GLASS = ['#2f4a2a', '#6a4314', '#c9d4d2', '#7a1f1a', '#3a5a72'];

/**
 * U-shaped bar: serving run along the front (+X), two returns toward the back (-X),
 * red glow under the overhang, beer taps and bottles.
 */
export const clubBar: Builder = (prop, { L, W, H }) => {
  const d = .66, top = H - .06;
  const run = (cx: number, cy: number, sx: number, sy: number) => {
    prop.box('wood', WOOD, [cx, cy, top / 2], [sx - .14, sy - .14, top], .02);
    prop.box('wood', '#8c4a26', [cx, cy, top + .03], [sx, sy, .06], .018);
  };
  run(L / 2 - d / 2, 0, d, W);
  for (const j of [-1, 1]) run(-d / 2, j * (W / 2 - d / 2), L - d, d);
  // Lit red panel and brass foot rail around the customer side.
  prop.box('glow', '#e8402c', [L / 2 - .06, 0, .48], [.012, W - .3, .5], .001);
  prop.tube('metal', '#b08a3c', [[L / 2 + .04, -W / 2 + .05, .2], [L / 2 + .04, W / 2 - .05, .2]], .022);
  for (const j of [-1, 1]) {
    prop.box('glow', '#c93424', [-d / 2, j * (W / 2 - .06), .48], [L - d - .3, .012, .5], .001);
    prop.tube('metal', '#b08a3c', [[L / 2 - .1, j * (W / 2 + .04), .2], [-L / 2 + .1, j * (W / 2 + .04), .2]], .022);
  }
  for (let i = 0; i < 3; i++) {
    const y = -.3 + i * .3, x = L / 2 - d * .6;
    prop.rod('metal', ALU, [x, y, H], [x, y, H + .26], .024);
    prop.rod('metal', ALU, [x, y, H + .25], [x + .09, y, H + .22], .016);
    prop.box('matte', ['#b32b20', '#20303c', '#d8c48a'][i], [x, y, H + .34], [.05, .06, .14], .016);
  }
  for (let i = 0; i < 18; i++) {
    const j = i % 2 ? 1 : -1;
    bottle(prop, -L / 2 + .2 + noise(i, 1) * (L - d - .5), j * (W / 2 - .2 - noise(i, 2) * .3), H, GLASS[i % 5]);
  }
  for (let i = 0; i < 6; i++) {
    prop.lathe('glass', '#d5dedc', [L / 2 - .2, -W * .4 + i * W * .16, H], [[0, 0], [.035, 0], [.045, .12], [.04, .12], [.03, .012], [0, .012]], 10);
  }
};

/** Counter with a padded purple rim around the stage (one straight arm). */
export const stageCounter: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#3a2434', [-.04, 0, (H - .08) / 2], [L - .16, W - .04, H - .08], .02);
  prop.box('wood', '#5a3a2a', [0, 0, H - .05], [L, W, .05], .012);
  prop.tube('matte', '#7b4a78', [[L / 2 - .07, -W / 2 + .05, H + .01], [L / 2 - .07, W / 2 - .05, H + .01]], .06);
  const n = Math.max(2, Math.round(W / .8));
  for (let i = 0; i < n; i++) prop.box('matte', '#684064', [L / 2 - .11, (i - (n - 1) / 2) * W / n, H * .48], [.012, W / n - .08, H * .6], .004);
  for (let i = 0; i < n + 2; i++) bottle(prop, -L * .18 + noise(i) * .1, -W * .42 + i * W * .84 / (n + 1), H - .02, GLASS[i % 5]);
};

/** Octagonal lit stage with a dancing pole. */
export const poleStage: Builder = (prop, { L, W, H }) => {
  const ring = (k: number): [number, number][] => Array.from({ length: 8 }, (_, i) => {
    const a = (i + .5) * Math.PI / 4;
    return [Math.cos(a) * L / 2 * k / .924, Math.sin(a) * W / 2 * k / .924];
  });
  prop.slab('metal', '#40444c', ring(1), 0, H - .05, .02);
  prop.slab('glow', '#5f7fd0', ring(1.012), H - .1, H - .065, 0);
  prop.slab('paint', '#b8c6e8', ring(.94), H - .05, H, .006);
  prop.slab('glow', '#eef4ff', ring(.55), H, H + .004, 0);
  prop.rod('metal', '#d9dde2', [0, 0, H], [0, 0, 3.0], .028, .028, 14);
  prop.lathe('metal', ALU, [0, 0, H], [[0, 0], [.17, 0], [.14, .03], [.04, .06], [0, .06]]);
};

function toilet(prop: Prop, x: number) {
  prop.box('paint', '#e6e8e6', [x, 0, .55], [.18, .38, .36], .04);
  prop.box('paint', '#eef0ee', [x, 0, .75], [.2, .4, .04], .012);
  prop.lathe('paint', '#e6e8e6', [x + .34, 0, 0], [[0, 0], [.11, 0], [.09, .2], [.19, .38], [.19, .4], [.12, .4], [.1, .3], [0, .3]]);
}

/** One cubicle: toilet on the back wall (-X), two partitions and a door left ajar. */
export const toiletStall: Builder = (prop, { L, W, H }) => {
  toilet(prop, -L / 2 + .12);
  for (const j of [-1, 1]) {
    prop.box('paint', '#7f8c88', [0, j * (W / 2 - .022), H / 2 + .14], [L, .04, H - .28], .008);
    for (const i of [-1, 1]) prop.rod('metal', ALU, [i * (L / 2 - .06), j * (W / 2 - .022), 0], [i * (L / 2 - .06), j * (W / 2 - .022), .16], .02);
  }
  const door = W - .24, a = .6;
  prop.box('paint', '#8e9b96', [L / 2 - .02 - Math.sin(a) * door / 2, -W / 2 + .05 + Math.cos(a) * door / 2, H / 2 + .14],
    [.035, door, H - .34], .008, a);
};

/** White kitchen island: drawers on the front, pale top with wine bottles, a board and pans. */
export const kitchenIsland: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#d9d8d2', [0, 0, (H - .06) / 2], [L - .1, W - .08, H - .06], .012);
  prop.box('paint', '#f0efea', [0, 0, H - .025], [L, W, .055], .01);
  const n = Math.max(2, Math.round(W / .6));
  for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
    const y = (i - (n - 1) / 2) * (W - .08) / n;
    prop.box('paint', '#e7e6e0', [side * (L / 2 - .046), y, H * .47], [.014, W / n - .09, H * .72], .004);
    prop.box('metal', ALU, [side * (L / 2 - .03), y, H * .74], [.02, W / n * .4, .022], .006);
  }
  bottle(prop, -L * .1, W * .28, H, '#3a1418');
  bottle(prop, L * .14, W * .2, H, '#24402a');
  bottle(prop, -L * .05, W * .08, H, '#3a1418');
  prop.box('wood', '#b98a52', [0, -W * .14, H + .015], [L * .5, W * .22, .03], .008);
  for (const [y, r] of [[-W * .33, .14], [-W * .42, .1]] as const) {
    prop.lathe('metal', '#55595e', [L * .02, y, H], [[0, 0], [r, 0], [r * 1.1, .07], [r * .98, .07], [r * .9, .012], [0, .012]]);
    prop.rod('metal', DARK, [L * .02 + r, y, H + .06], [L * .02 + r + .16, y, H + .07], .012);
  }
};

/** Steel floor grate, flush with the floor. */
export const floorGrate: Builder = (prop, { L, W }) => {
  prop.box('matte', '#17191b', [0, 0, .006], [L, W, .012], .001);
  for (const j of [-1, 1]) prop.box('metal', '#8b9094', [0, j * (W / 2 - .03), .022], [L, .06, .028], .006);
  for (const i of [-1, 1]) prop.box('metal', '#8b9094', [i * (L / 2 - .03), 0, .022], [.06, W, .028], .006);
  const n = Math.max(4, Math.floor(L / .11));
  for (let i = 1; i < n; i++) prop.box('metal', '#73787d', [-L / 2 + i * L / n, 0, .022], [.022, W - .1, .022], .003);
  for (const y of [-W / 6, W / 6]) prop.box('metal', '#73787d', [0, y, .02], [L - .1, .022, .018], .003);
};

/** Long purple sofa in the stage room. Sitter faces +X. */
export const purpleSofa: Builder = (prop, { L, W, H }) => {
  const arm = .18, n = Math.max(2, Math.round((W - 2 * arm) / .8)), seat = (W - 2 * arm) / n;
  prop.box('matte', '#4a2a58', [0, 0, .2], [L, W, .26], .04);
  prop.box('matte', '#4a2a58', [-L / 2 + .11, 0, (H + .32) / 2], [.22, W, H - .32], .08);
  for (const j of [-1, 1]) prop.box('matte', '#57336a', [.02, j * (W - arm) / 2, .44], [L - .04, arm, .26], .08);
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + arm + (i + .5) * seat;
    prop.box('matte', '#6a4080', [.11, y, .39], [L - .22, seat - .02, .14], .05);
    prop.box('matte', '#6a4080', [-L / 2 + .27, y, .6], [.16, seat - .03, .3], .06);
  }
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('wood', '#241a14', [i * (L / 2 - .07), j * (W / 2 - .08), .035], [.07, .07, .07], .008);
};

/** Chair on a red tube frame. */
export const redChair: Builder = (prop, { L, W, H }) => {
  const red = '#a5382a';
  for (const j of [-1, 1]) {
    prop.tube('metal', red, [[L * .36, j * W * .38, 0], [L * .3, j * W * .38, .45], [-L * .34, j * W * .38, .46], [-L * .42, j * W * .38, H]], .018);
    prop.rod('metal', red, [-L * .34, j * W * .38, .46], [-L * .4, j * W * .38, 0], .018);
  }
  prop.box('matte', '#2c2a28', [-.01, 0, .47], [L * .7, W * .74, .05], .02);
  prop.box('matte', '#2c2a28', [-L * .39, 0, H - .13], [.045, W * .74, .2], .018);
};

/** Stack of red-brown chairs pushed together in the stock room. */
export const chairStack: Builder = (prop, { L, W, H }) => {
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) {
    const y = (i - 1) * W / 3, z = k * .09;
    for (const a of [-1, 1]) for (const b of [-1, 1]) prop.rod('metal', '#3a3d40', [a * L * .28, y + b * W * .11, z], [a * L * .24, y + b * W * .11, z + .45], .014);
    prop.box('matte', '#7c2f22', [0, y, z + .47], [L * .7, W * .29, .06], .025);
    prop.box('matte', '#8a3626', [-L * .34, y, z + .47 + (H - .56) / 2], [.06, W * .29, H - .56], .025);
  }
};
