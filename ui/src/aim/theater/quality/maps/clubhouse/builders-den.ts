/** Church, supply corridor and blue-room models. Same frame as the armoury builders. */
import { noise, type Builder, type Prop } from '../../props/kit.ts';

const DARK = '#1d1f22', ALU = '#aab0b4';

function bottle(prop: Prop, x: number, y: number, z: number, color: string) {
  prop.lathe('glass', color, [x, y, z], [[0, 0], [.036, 0], [.038, .17], [.012, .23], [.012, .3], [0, .3]], 10);
  prop.box('matte', '#d8d2c0', [x + .037, y, z + .09], [.004, .045, .07], .001);
}

/** The club's long meeting table: thick polished top, two plank pedestals, gavel, papers and bottles. */
export const clubTable: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#7c3f1f', [0, 0, H - .04], [L, W, .075], .022);
  prop.box('wood', '#8e4b27', [0, 0, H - .001], [L - .2, W - .2, .006], .001);
  prop.box('wood', '#4c2816', [0, 0, H - .14], [L - .25, W - .25, .12], .01);
  for (const x of [-L * .33, 0, L * .33]) {
    prop.box('wood', '#4c2816', [x, 0, (H - .1) / 2], [.14, W * .5, H - .1], .02);
    prop.box('wood', '#3c2012', [x, 0, .05], [.26, W * .72, .09], .02);
  }
  prop.box('wood', '#3c2012', [0, 0, .28], [L * .66, .12, .1], .016);
  const z = H + .004;
  // Gavel and block at the head of the table (-X).
  prop.lathe('wood', '#3a1f10', [-L * .41, 0, z], [[0, 0], [.08, 0], [.08, .025], [0, .03]]);
  prop.rod('wood', '#55301a', [-L * .41, -.06, z + .07], [-L * .41, .06, z + .07], .035);
  prop.rod('wood', '#55301a', [-L * .41, 0, z + .07], [-L * .3, .09, z + .02], .012);
  for (let i = 0; i < 8; i++) {
    const x = -L * .26 + i * L * .09, y = (noise(i, 3) - .5) * W * .55;
    if (i % 3 === 0) bottle(prop, x, y, z, i % 2 ? '#2f4a2a' : '#6a4314');
    else if (i % 3 === 1) prop.box('matte', '#e3ddcb', [x, y, z + .003], [.22, .3, .006], .001, noise(i) * 1.5);
    else prop.lathe('glass', '#c9d4d2', [x, y, z], [[0, 0], [.035, 0], [.042, .1], [.036, .1], [.03, .012], [0, .012]], 12);
  }
  prop.lathe('metal', '#5d6064', [L * .12, -W * .15, z], [[0, 0], [.09, 0], [.1, .035], [.075, .035], [.065, .012], [0, .012]]);
};

/** Wall shelf unit with rows of bottles, red tins and boxes (the church side shelf). */
export const bottleShelf: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#3b2416', [0, 0, .42], [L, W, .84], .012);
  prop.box('wood', '#6d4225', [0, 0, .87], [L + .02, W + .02, .05], .008);
  prop.box('wood', '#2e1c11', [-L / 2 + .02, 0, (H + .9) / 2], [.03, W, H - .9], .004);
  for (const z of [1.18, H - .04]) prop.box('wood', '#6d4225', [-L * .12, 0, z], [L * .7, W, .03], .004);
  const colors = ['#2f4a2a', '#6a4314', '#8b8f86', '#7a1f1a'];
  const n = Math.max(3, Math.floor(W / .16));
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * (W - .1) / n;
    bottle(prop, -L * .1, y, 1.2, colors[i % 4]);
    if (i % 2) prop.box('paint', i % 4 === 1 ? '#b4322a' : '#d9c9a0', [L * .1, y, .95], [.15, .12, .11], .014);
    else bottle(prop, L * .05, y, .895, colors[(i + 1) % 4]);
  }
};

/** Domed steamer trunk in blue with brass corners. */
export const trunk: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#27407a', [0, 0, H * .36], [L, W, H * .72], .025);
  prop.box('paint', '#30498a', [0, 0, H * .84], [L, W, H * .3], .09);
  prop.box('matte', DARK, [0, 0, H * .7], [L + .008, W + .008, .016], .003);
  for (const y of [-W * .28, W * .28]) prop.box('metal', '#a88a48', [0, y, H / 2], [L + .014, .05, H + .006], .006);
  prop.box('metal', '#c2a35c', [L / 2 + .008, 0, H * .66], [.02, .1, .09], .006);
};

/** Narrow corridor shelf: a plank on brackets with boxes, tins and a coil of hose. */
export const clutterShelf: Builder = (prop, { L, W, H }) => {
  for (const y of [-W / 2 + .06, 0, W / 2 - .06]) prop.box('metal', '#4a4f54', [-L / 2 + .02, y, H / 2], [.04, .04, H], .004);
  for (const z of [H * .45, H]) prop.box('wood', '#6a4d32', [0, 0, z], [L, W, .035], .006);
  const n = Math.max(4, Math.floor(W / .3));
  const colors = ['#b4392c', '#c09a4a', '#5d6b45', '#3d5a7a', '#cfc7b2'];
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * (W - .2) / n;
    const h = .12 + .12 * noise(i, 6);
    prop.box('paint', colors[i % 5], [0, y, H + h / 2 + .018], [L * .7, W / n * .7, h], .014);
    if (i % 2) prop.lathe('metal', colors[(i + 2) % 5], [0, y, H * .45 + .018], [[0, 0], [.085, 0], [.085, .2], [0, .2]], 12);
    else prop.box('paint', colors[(i + 3) % 5], [0, y, H * .45 + .1], [L * .75, W / n * .8, .15], .012);
    prop.box('matte', '#5a4632', [0, y, .12 + .04 * noise(i)], [L * .8, W / n * .66, .2], .02);
  }
};

/** Pale steel work table with a sheet hanging over it and blue tools at the south end. */
export const sheetedTable: Builder = (prop, { L, W, H }) => {
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('metal', '#565d63', [i * (L / 2 - .09), j * (W / 2 - .09), H * .45], [.06, .06, H * .9], .008);
  prop.box('matte', '#aab4bd', [0, 0, H - .05], [L, W, .07], .03);
  for (const j of [-1, 1]) prop.box('matte', '#9aa4ae', [0, j * (W / 2 + .004), H - .2], [L * .96, .012, .26], .004);
  for (const i of [-1, 1]) prop.box('matte', '#9aa4ae', [i * (L / 2 + .004), 0, H - .2], [.012, W * .96, .26], .004);
  prop.box('paint', '#2b63b4', [L * .36, -W * .08, H + .035], [.22, .34, .08], .025);
  prop.box('paint', '#2b63b4', [L * .4, W * .2, H + .025], [.14, .16, .05], .015);
  prop.rod('metal', ALU, [L * .2, -W * .25, H + .012], [L * .34, W * .2, H + .012], .012);
  prop.box('paint', '#3a4048', [0, 0, .3], [L * .7, W * .7, .22], .02);
};

/** Squat white appliance with a control strip and blue lid catch. */
export const appliance: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#d4d8da', [0, 0, H / 2], [L, W, H - .03], .04);
  prop.box('matte', '#8d949a', [L / 2 - .01, 0, H * .84], [.03, W * .9, H * .12], .006);
  for (let i = 0; i < 3; i++) prop.rod('metal', ALU, [L / 2, -W * .25 + i * W * .12, H * .84], [L / 2 + .03, -W * .25 + i * W * .12, H * .84], .022);
  prop.box('metal', '#b9bec2', [0, 0, H], [L * .9, W * .92, .03], .01);
  prop.box('paint', '#2b63b4', [L * .28, W * .3, H + .03], [.14, .18, .05], .014);
};

/** Old cast boiler cabinet and tins on a short shelf, lit orange on the sheet. */
export const boilerShelf: Builder = (prop, { L, W, H }) => {
  prop.box('metal', '#5b5348', [0, 0, H * .3], [L, W, H * .6], .03);
  prop.lathe('paint', '#b06a2c', [0, W * .22, H * .6], [[0, 0], [L * .38, 0], [L * .4, H * .3], [L * .2, H * .4], [0, H * .4]]);
  prop.lathe('metal', '#8b8274', [0, -W * .2, H * .6], [[0, 0], [L * .3, 0], [L * .3, H * .24], [0, H * .27]]);
  prop.tube('metal', '#7a6a52', [[0, W * .22, H], [0, W * .22, H + .2], [-L * .5, W * .22, H + .2]], .045);
  prop.tube('metal', '#9a9ea0', [[L * .2, -W * .42, .1], [L * .2, -W * .42, H * .8], [L * .2, W * .05, H * .8]], .022);
};
