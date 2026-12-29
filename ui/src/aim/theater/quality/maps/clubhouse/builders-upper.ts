/** Second-floor models. Same frame: +X front, +Y left, +Z up, metres, floor at 0. */
import { noise, type Builder } from '../../props/kit.ts';

const DARK = '#1d1f22', ALU = '#aab0b4', STEEL = '#6d7378';

/** Loose barbells, plates and dumbbells in the gym corner. */
export const weights: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.23, H * .5);
  for (const [x, len] of [[-.22, .8], [.12, .62]] as const) {
    const half = Math.min(W * len / 2, W / 2 - .05);
    prop.rod('metal', ALU, [x * L, -half, r], [x * L, half, r], .016);
    for (const s of [-1, 1]) {
      prop.rod('rubber', DARK, [x * L, s * (half - .13), r], [x * L, s * (half - .06), r], r, r, 16);
      prop.rod('rubber', '#33373b', [x * L, s * (half - .05), r], [x * L, s * half, r], r * .72, r * .72, 16);
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = L * .34 + (noise(i, 4) - .5) * .12, y = -W * .36 + i * W * .18;
    prop.rod('metal', ALU, [x - .09, y, .07], [x + .09, y, .07], .014);
    for (const s of [-1, 1]) prop.rod('rubber', DARK, [x + s * .06, y, .07], [x + s * .12, y, .07], .068, .068, 12);
  }
  prop.rod('rubber', '#2a2c2f', [-L * .42, W * .28, 0], [-L * .42, W * .28, .05], .2, .2, 18);
  prop.rod('rubber', '#8a2b24', [-L * .42, W * .28, .05], [-L * .42, W * .28, .095], .17, .17, 18);
};

/** Catwalk guard rail: posts, two rails and a toe board along W. */
export const guardRail: Builder = (prop, { W, H }) => {
  const n = Math.max(1, Math.round(W / 1.2));
  for (let i = 0; i <= n; i++) {
    const y = -W / 2 + .03 + i * (W - .06) / n;
    prop.rod('metal', STEEL, [0, y, 0], [0, y, H], .025);
  }
  for (const z of [H - .025, H * .55]) prop.rod('metal', '#9aa0a4', [0, -W / 2, z], [0, W / 2, z], .024);
  prop.box('metal', '#4a4e52', [0, 0, .07], [.025, W, .14], .004);
};

/** Lit red rack at the end of a passage. */
export const redRack: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#7c2019', [-.03, 0, H / 2], [L - .06, W, H], .02);
  prop.box('glow', '#e0492e', [L / 2 - .05, 0, H * .62], [.012, W * .86, H * .56], .001);
  for (const z of [.34, .52, .7]) prop.box('metal', '#2a2c2f', [L / 2 - .025, 0, H * z], [.03, W * .9, .022], .003);
  for (let i = 0; i < 12; i++) {
    const y = -W * .38 + (i % 4) * W * .25 + (noise(i) - .5) * .06, z = H * (.36 + .18 * Math.floor(i / 4));
    prop.box('paint', ['#e8d9b0', '#b8c4c8', '#c9842f', '#3a2c28'][i % 4], [L / 2 - .02, y, z + .08], [.05, W * .11, .13], .006);
  }
  prop.box('wood', '#4a281c', [0, 0, H + .02], [L, W + .03, .04], .008);
};

const NOTE = ['#6f9a78', '#8fb59a', '#c9d2b4'];
/** One banded stack of notes standing on z. */
export function bundle(prop: Parameters<Builder>[0], x: number, y: number, z: number, tall: number, k: number, turn = 0) {
  prop.box('matte', NOTE[k % 3], [x, y, z + tall / 2], [.17, .085, tall], .004, turn);
  prop.box('matte', '#d8c48a', [x, y, z + tall / 2], [.04, .088, tall + .003], .001, turn);
}

/** Note bundles piled on a low pallet. */
export const cashStack: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#8a6a42', [0, 0, .05], [L, W, .1], .008);
  const nx = Math.max(2, Math.floor(L / .2)), ny = Math.max(3, Math.floor(W / .11));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    bundle(prop, (i - (nx - 1) / 2) * (L - .04) / nx, (j - (ny - 1) / 2) * (W - .03) / ny, .1,
      (H - .1) * (.45 + .55 * noise(i, j)), i + j);
  }
};

/** Long security desk with a row of camera monitors; the operator sits at +X. */
export const cctvDesk: Builder = (prop, { L, W, H }) => {
  const top = .76;
  prop.box('paint', '#23262a', [0, 0, top], [L, W, .05], .01);
  for (const j of [-1, 0, 1]) prop.box('metal', '#3a3f45', [-L * .1, j * (W / 2 - .08), (top - .02) / 2], [L * .7, .06, top - .02], .006);
  const n = Math.max(3, Math.round(W / .8));
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * (W - .1) / n, wide = (W - .1) / n - .09;
    prop.box('paint', '#15171a', [-L * .24, y, (top + H) / 2 + .03], [.06, wide, H - top - .14], .012);
    prop.box('glow', i % 2 ? '#8fb8d8' : '#a9c9c0', [-L * .24 + .033, y, (top + H) / 2 + .03], [.004, wide - .06, H - top - .2], .001);
    prop.rod('metal', '#3a3f45', [-L * .24, y, top], [-L * .24, y, top + .12], .022);
    prop.box('matte', '#2e3237', [L * .2, y, top + .035], [.16, wide * .7, .02], .004);
    prop.box('matte', '#e4e0d2', [L * .16, y + wide * .45, top + .03], [.2, .14, .006], .001, .3 * (noise(i, 7) - .5));
  }
};
