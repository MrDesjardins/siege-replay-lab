/**
 * Basement models particular to Consulate. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import { noise, type Builder } from '../../props/kit.ts';

const STEEL = '#a9b0b5', STEEL_DARK = '#4a4f54', IRON = '#1d1f22', WHITE = '#dedbd2', OAK = '#b0814c', OAK_DARK = '#6e4a2a';

/** Canteen serving line: stainless top, two food wells, a tray rail and a glass guard. Front +X. */
export const servingCounter: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.92, H - .25);
  prop.box('matte', IRON, [0, 0, .05], [L - .2, W - .06, .1], .01);
  prop.box('paint', WHITE, [-.04, 0, top / 2 + .03], [L - .2, W - .04, top - .12], .02);
  prop.box('metal', STEEL, [0, 0, top - .02], [L - .08, W, .06], .012);
  const panels = Math.max(3, Math.round(W / .9));
  for (let i = 0; i < panels; i++) {
    prop.box('metal', STEEL_DARK, [L / 2 - .13, -W / 2 + (i + .5) * W / panels, top * .5], [.025, W / panels - .1, top * .55], .006);
  }
  // Tray rail along the customer side.
  for (const x of [L / 2 - .045, L / 2 - .005]) prop.rod('metal', STEEL, [x, -W / 2 + .06, top - .1], [x, W / 2 - .06, top - .1], .012);
  // Two dark food wells with pans, as on the sheet.
  const foods = ['#c9772c', '#8f3b22', '#d6b44c', '#5c7a35', '#c4b08a'];
  for (const [at, span, n] of [[-W * .41, W * .17, 2], [W * .12, W * .26, 4]] as const) {
    prop.box('metal', IRON, [-.05, at, top + .015], [L * .55, span, .02], .006);
    for (let i = 0; i < n; i++) {
      const y = at - span / 2 + (i + .5) * span / n;
      prop.box('metal', STEEL_DARK, [-.05, y, top + .04], [L * .42, span / n - .06, .05], .008);
      prop.box('matte', foods[Math.floor(noise(i, n) * foods.length)], [-.05, y, top + .068], [L * .32, span / n - .14, .02], .008);
    }
  }
  // Glass guard over the wells.
  for (let i = 0; i <= 3; i++) {
    const y = -W / 2 + .1 + i * (W - .2) / 3;
    prop.rod('metal', STEEL, [L * .2, y, top], [L * .2, y, H - .04], .016);
  }
  prop.box('glass', '#bfd6dc', [L * .12, 0, H - .012], [L * .24, W - .2, .016], .004);
  // Stacked trays and plates at one end.
  for (let i = 0; i < 6; i++) prop.box('paint', i % 2 ? '#8b2a22' : '#a23a30', [0, -W / 2 + .28, top + .02 + i * .018], [.34, .44, .014], .004);
  for (let i = 0; i < 5; i++) prop.lathe('paint', WHITE, [-.08, W / 2 - .3, top + .012 + i * .022], [[0, 0], [.09, 0], [.13, .016], [0, .016]], 14);
};

/** A free-standing screen panel on two feet, spanning its width. */
export const screenPanel: Builder = (prop, { L, W, H }) => {
  const t = Math.min(.07, L * .25);
  prop.box('metal', IRON, [0, 0, H / 2 + .09], [t, W, H - .18], .012);
  for (const side of [-1, 1]) {
    prop.box('paint', '#5d6b6e', [side * (t / 2 + .006), 0, H / 2 + .1], [.014, W - .14, H - .34], .004);
    prop.box('metal', STEEL_DARK, [0, side * (W / 2 - .1), .025], [L, .07, .05], .008);
    prop.rod('metal', STEEL_DARK, [0, side * (W / 2 - .1), .04], [0, side * (W / 2 - .1), .12], .022);
  }
  prop.box('metal', STEEL, [0, 0, H - .015], [t + .02, W, .03], .008);
};

/** Break-room station: low cupboard, espresso machine, pots and cups. Front +X. */
export const coffeeStation: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.9, H - .35);
  prop.box('wood', OAK_DARK, [0, 0, top / 2], [L - .04, W - .04, top - .04], .015);
  prop.box('wood', OAK, [0, 0, top - .012], [L, W, .045], .01);
  for (const side of [-1, 1]) {
    prop.box('wood', OAK, [L / 2 - .012, side * W * .24, top * .48], [.02, W * .42, top * .72], .006);
    prop.box('metal', STEEL, [L / 2 + .006, side * W * .05, top * .6], [.02, .02, .16], .005);
  }
  const tall = H - top, y = -W * .2;
  prop.box('paint', '#1c1d20', [-L * .12, y, top + tall * .45], [L * .42, W * .36, tall * .9], .03);
  prop.box('metal', STEEL, [-L * .12, y, top + tall * .94], [L * .36, W * .3, tall * .1], .012);
  prop.box('metal', STEEL_DARK, [L * .14, y, top + .03], [L * .2, W * .3, .03], .006);
  for (const dy of [-.07, .07]) {
    prop.rod('metal', STEEL, [L * .12, y + dy, top + tall * .52], [L * .12, y + dy, top + tall * .34], .018);
    prop.lathe('paint', WHITE, [L * .12, y + dy, top + .045], [[0, 0], [.03, 0], [.038, .07], [.03, .07], [.028, .012], [0, .012]], 10);
  }
  prop.box('glow', '#ff5a32', [L * .095, y + W * .12, top + tall * .66], [.008, .03, .03], .002);
  prop.lathe('glass', '#cfe0e4', [-L * .05, W * .16, top + .012], [[0, 0], [.07, 0], [.085, .12], [.05, .18], [.055, .2], [0, .2]], 14);
  prop.lathe('matte', '#3a2214', [-L * .05, W * .16, top + .016], [[0, 0], [.064, 0], [.072, .07], [0, .07]], 12);
  for (let i = 0; i < 4; i++) {
    prop.lathe('paint', i % 2 ? '#b8402f' : WHITE, [L * .12 - (i > 1 ? .14 : 0), W * .3 + (i % 2) * .1, top + .012],
      [[0, 0], [.03, 0], [.04, .09], [.033, .09], [.028, .015], [0, .015]], 10);
  }
};

/** Loose planks stacked along L (the traced run). */
export const lumberStack: Builder = (prop, { L, W, H }) => {
  const layers = Math.max(2, Math.round(H / .09)), planks = Math.max(2, Math.round(W / .2));
  for (const x of [-L * .34, L * .34]) prop.box('wood', OAK_DARK, [x, 0, .035], [.09, W, .07], .008);
  const each = (H - .07) / layers;
  for (let k = 0; k < layers; k++) for (let i = 0; i < planks; i++) {
    if (k === layers - 1 && i === planks - 1) continue;
    const seed = noise(i, k);
    prop.box('wood', seed > .5 ? OAK : '#98703f', [(noise(k, i, 2) - .5) * .12, -W / 2 + (i + .5) * W / planks, .07 + (k + .5) * each],
      [L - .14, W / planks - .025, each - .012], .008, (seed - .5) * .025);
  }
};

/** Equipment bench between the two server blocks: patch panels, screens and loose cabling. Front +X. */
export const cableBench: Builder = (prop, { L, W, H }) => {
  const top = H - .2;
  for (const x of [-L / 2 + .05, L / 2 - .05]) for (const y of [-W / 2 + .05, 0, W / 2 - .05]) prop.rod('metal', STEEL_DARK, [x, y, 0], [x, y, top], .03);
  prop.box('metal', STEEL_DARK, [0, 0, top], [L, W, .05], .01);
  prop.box('metal', '#33373c', [0, 0, top * .42], [L - .12, W - .12, .03], .006);
  const units = Math.max(3, Math.floor(W / .7));
  for (let i = 0; i < units; i++) {
    const y = -W / 2 + (i + .5) * W / units;
    prop.box('metal', i % 3 === 1 ? '#22252a' : '#565c63', [-L * .12, y, top + .09], [L * .46, W / units * .62, .13], .012);
    for (let k = 0; k < 4; k++) {
      prop.box('glow', k % 3 ? '#4fe07a' : '#ffb13c', [L * .112, y - W / units * .2 + k * W / units * .13, top + .1], [.006, .03, .014], .002);
    }
    prop.box('metal', IRON, [-L * .1, y, top * .42 + .12], [L * .5, W / units * .5, .2], .01);
  }
  const colors = ['#d9c02c', '#2e6fd0', '#c23a2e', '#111214'];
  for (let i = 0; i < 8; i++) {
    const y = -W / 2 + .25 + i * (W - .5) / 8, to = y + (noise(i, 7) - .5) * 1.1;
    prop.tube('rubber', colors[i % colors.length], [[L * .06, y, top + .04], [L * .4, y + .08, top + .06], [L * .44, (y + to) / 2, top - .12],
      [L * .34, Math.max(-W / 2 + .08, Math.min(W / 2 - .08, to)), top * .5]], .014, .1, 5);
  }
  for (const y of [-W * .3, W * .28]) {
    prop.box('metal', IRON, [-L * .34, y, top + .17], [.05, .46, .29], .012);
    prop.box('glow', '#6fb7ff', [-L * .34 + .028, y, top + .175], [.006, .4, .23], .002);
  }
};
