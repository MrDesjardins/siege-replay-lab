/**
 * Kitchen and bakery models particular to Kafe. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const STEEL = '#8f969b', STEEL_DARK = '#4b5054', IRON = '#1c1d20', BRASS = '#b08c46', OAK = '#8a5f38', OAK_DARK = '#4f331f',
  MARBLE = '#d9d2c4', CRUST = '#b9762f', CRUST_PALE = '#d29a52', DOUGH = '#e6d3a8', BURLAP = '#b49a6c', CLOTH = '#8e1f1c',
  WHITE = '#e6e2d8';

const loafGeometry = () => new THREE.SphereGeometry(.5, 10, 6);
const roundGeometry = () => new THREE.SphereGeometry(.5, 9, 6);

/** A crusty loaf lying across `yaw`, resting at z. */
export function loaf(prop: Prop, x: number, y: number, z: number, seed: number, yaw = 0) {
  const tone = noise(seed, 2) > .5 ? CRUST : CRUST_PALE;
  prop.instance('kafe-loaf', loafGeometry, 'matte', tone,
    matrix(x, y, z + .055, yaw + (noise(seed, 3) - .5) * .5, 0, 0, [.34, .15, .12]));
}

function burner(prop: Prop, x: number, y: number, z: number, r: number) {
  prop.lathe('metal', IRON, [x, y, z], [[0, .005], [r * .34, .03], [r * .4, .012], [r * .82, .01], [r, .028], [r, 0]], 14);
  for (const a of [0, Math.PI / 2]) prop.box('metal', '#33353a', [x, y, z + .042], [r * 2.15, .028, .022], .006, a);
}

function pot(prop: Prop, x: number, y: number, z: number, r: number, color: string) {
  prop.lathe('metal', color, [x, y, z], [[0, 0], [r * .92, 0], [r, .03], [r, r * 1.1], [r * 1.08, r * 1.14], [r * .9, r * 1.14], [r * .88, .05], [0, .05]], 16);
  for (const side of [-1, 1]) prop.box('metal', IRON, [x, y + side * (r + .04), z + r * .9], [.05, .08, .025], .008);
}

/** A restaurant range island: steel carcass, black cooktop, two rows of burners, pots and rails. */
export const kitchenRange: Builder = (prop, { L, W, H }) => {
  prop.box('metal', STEEL_DARK, [0, 0, .06], [L - .12, W - .12, .12], .01);
  prop.box('metal', STEEL, [0, 0, H / 2 + .02], [L - .06, W - .06, H - .2], .025);
  prop.box('metal', '#a7adb2', [0, 0, H - .04], [L, W, .08], .018);
  const rows = Math.max(2, Math.round(W / 1.15)), cols = Math.max(2, Math.round(L / 1.15));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = -L / 2 + (i + .5) * L / cols, y = -W / 2 + (j + .5) * W / rows;
    if (i === cols - 1 && j === 1) {
      // One flat griddle plate breaks up the grid.
      prop.box('metal', '#5b5f63', [x, y, H + .012], [L / cols * .72, W / rows * .72, .022], .008);
      for (let s = -2; s <= 2; s++) prop.box('metal', '#7d8286', [x + s * L / cols * .12, y, H + .026], [.02, W / rows * .66, .008], .002);
    } else burner(prop, x, y, H, Math.min(L / cols, W / rows) * .3);
  }
  pot(prop, -L / 2 + L / cols * .5, -W / 2 + W / rows * .5, H + .055, .2, '#a9b0b4');
  pot(prop, -L / 2 + L / cols * .5, -W / 2 + W / rows * 2.5, H + .055, .25, '#a8703f');
  pot(prop, -L / 2 + L / cols * 1.5, -W / 2 + W / rows * (rows - .5), H + .055, .15, '#8d9499');
  // Fronts on both long faces: oven doors, handles and knobs.
  const doors = Math.max(2, Math.round(W / .95));
  for (const side of [-1, 1]) {
    for (let d = 0; d < doors; d++) {
      const y = -W / 2 + (d + .5) * W / doors;
      prop.box('metal', '#6d7378', [side * (L / 2 - .02), y, H * .42], [.03, W / doors - .09, H * .5], .012);
      prop.box('metal', IRON, [side * (L / 2 + .002), y, H * .62], [.035, W / doors * .5, .03], .012);
      for (const k of [-1, 0, 1]) {
        prop.rod('metal', k ? '#2b2c2f' : '#b5342c', [side * (L / 2 - .02), y + k * W / doors * .24, H * .79],
          [side * (L / 2 + .025), y + k * W / doors * .24, H * .79], .028, .028, 10);
      }
    }
    prop.tube('metal', '#b9bfc3', [[side * (L / 2 - .02), -W / 2 + .12, H * .9], [side * (L / 2 + .03), -W / 2 + .12, H * .9],
      [side * (L / 2 + .03), W / 2 - .12, H * .9], [side * (L / 2 - .02), W / 2 - .12, H * .9]], .018, .05, 8);
  }
};

/** Wide stainless work unit: steel top, open shelf below, pans, boards and bowls. */
export const steelIsland: Builder = (prop, { L, W, H }) => {
  for (const x of [-L / 2 + .06, L / 2 - .06]) for (const y of [-W / 2 + .06, 0, W / 2 - .06]) {
    prop.rod('metal', STEEL_DARK, [x, y, 0], [x, y, H - .05], .028);
  }
  prop.box('metal', STEEL_DARK, [0, 0, .24], [L - .08, W - .08, .035], .008);
  prop.box('metal', '#c3c9cd', [0, 0, H - .03], [L, W, .06], .018);
  for (let i = 0; i < 4; i++) {
    const y = -W / 2 + (i + .5) * W / 4;
    pot(prop, (i % 2 ? -1 : 1) * L * .14, y, .26, .17, '#9aa1a6');
  }
  for (const [x, y] of [[L * .14, -W * .3], [-L * .16, W * .08]] as const) {
    prop.box('wood', '#b98c55', [x, y, H + .02], [L * .42, .56, .038], .012, .08);
    for (let k = 0; k < 3; k++) loaf(prop, x + (k - 1) * .1, y, H + .036, k + Math.round(y * 9), k * .5);
  }
  for (const [x, y, r] of [[-L * .2, -W * .36, .17], [L * .2, W * .22, .14], [-L * .16, W * .38, .2]] as const) {
    prop.lathe('metal', '#dde2e5', [x, y, H], [[0, .004], [r * .55, .004], [r, r * .7], [r * .94, r * .72], [r * .5, .03], [0, .03]], 16);
    prop.lathe('matte', r > .18 ? DOUGH : '#b4231f', [x, y, H + .03], [[r * .68, 0], [r * .3, r * .35], [0, r * .42]], 12);
  }
};

/** Stacked deck oven: doors on the front, knobs on top, a flue behind. */
export const deckOven: Builder = (prop, { L, W, H }) => {
  prop.box('metal', IRON, [0, 0, .08], [L - .1, W - .08, .16], .02);
  prop.box('metal', '#34363a', [0, 0, H / 2 + .06], [L, W, H - .24], .04);
  prop.box('metal', '#8f969c', [-.04, 0, H - .04], [L - .08, W, .08], .025);
  for (const [z, h] of [[H * .35, .27], [H * .66, .27]] as const) {
    prop.box('metal', '#1d1e21', [L / 2 - .008, 0, z], [.04, W - .22, h], .012);
    prop.box('glass', '#6b4628', [L / 2 + .016, 0, z - .01], [.012, W * .55, h * .5], .004);
    prop.box('metal', '#c4cacd', [L / 2 + .032, 0, z + h * .36], [.03, W * .62, .028], .01);
  }
  for (const y of [-.22, .22]) {
    prop.rod('paint', WHITE, [L / 2 - .3, y * W / 1.2, H - .01], [L / 2 - .3, y * W / 1.2, H + .05], .085, .075, 14);
    prop.box('paint', IRON, [L / 2 - .3, y * W / 1.2, H + .053], [.12, .022, .01], .003);
  }
  for (let i = 0; i < 6; i++) prop.box('metal', '#17181a', [-L * .05 - i * .12, 0, H + .006], [.045, W * .6, .012], .004);
  prop.rod('metal', '#55585d', [-L / 2 + .2, 0, H], [-L / 2 + .2, 0, H + .42], .1, .1, 12);
};

/** Open rack of loaves; the top tier is left stocked so it reads from above. */
export const breadRack: Builder = (prop, { L, W, H, variant }) => {
  for (const x of [-L / 2 + .035, L / 2 - .035]) for (const y of [-W / 2 + .035, 0, W / 2 - .035]) {
    prop.box('wood', OAK_DARK, [x, y, H / 2], [.06, .06, H], .01);
  }
  const levels = [.18, H * .46, H * .72, H - .12];
  levels.forEach((z, level) => {
    for (const x of [-.32, 0, .32]) prop.box('wood', OAK, [x * L, 0, z], [L * .27, W - .04, .025], .006);
    prop.box('wood', OAK_DARK, [L / 2 - .02, 0, z + .045], [.03, W - .08, .045], .008);
    const count = Math.max(2, Math.floor((W - .12) / .2));
    for (let i = 0; i < count; i++) {
      const seed = level * 31 + i + variant * 7;
      if (noise(seed, 1) < .12) continue;
      const y = -W / 2 + .08 + (i + .5) * (W - .16) / count;
      loaf(prop, (noise(seed, 4) - .5) * .06 + L * .12, y, z + .012, seed, 0);
      if (L > .55) loaf(prop, -L * .24, y, z + .012, seed + 100, 0);
    }
  });
};

/** Paneled sales counter with a marble top, a glass pastry case, baskets and a till. */
export const bakeryCounter: Builder = (prop, { L, W, H }) => {
  const top = H - .06;
  prop.box('wood', OAK_DARK, [0, 0, .05], [L - .14, W - .1, .1], .01);
  prop.box('wood', OAK, [-.02, 0, top / 2 + .05], [L - .1, W - .04, top - .1], .015);
  const bays = Math.max(3, Math.round(W / .8));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays;
    prop.box('wood', '#a9764a', [L / 2 - .07, y, top * .55], [.03, W / bays - .16, top * .62], .012);
  }
  prop.box('paint', MARBLE, [0, 0, H - .03], [L + .04, W, .06], .018);
  prop.tube('metal', BRASS, [[L / 2 + .03, -W / 2 + .1, .2], [L / 2 + .03, W / 2 - .1, .2]], .022);
  // Glass case over the south third.
  const caseW = W * .32, caseY = -W / 2 + caseW / 2 + .12;
  for (const x of [-L * .28, L * .28]) for (const y of [caseY - caseW / 2, caseY + caseW / 2]) {
    prop.rod('metal', BRASS, [x, y, H], [x, y, H + .34], .014);
  }
  prop.box('glass', '#bfe0e4', [L * .28, caseY, H + .17], [.012, caseW - .03, .32], .003);
  for (const y of [caseY - caseW / 2, caseY + caseW / 2]) prop.tube('metal', BRASS, [[-L * .28, y, H + .34], [L * .28, y, H + .34]], .012);
  for (let i = 0; i < 8; i++) {
    const y = caseY - caseW / 2 + .12 + i * (caseW - .24) / 7;
    for (const x of [-.12, .1]) {
      prop.lathe('paint', i % 3 === 0 ? '#c8435a' : i % 3 === 1 ? '#7a4320' : '#e8c77e', [x, y, H],
        [[0, 0], [.07, .004], [.072, .045], [.04, .075], [0, .085]], 10);
    }
  }
  // Bread baskets along the rest of the top.
  for (const [k, y] of [W * .02, W * .2, W * .36].entries()) {
    prop.lathe('wood', '#9c7440', [0, y, H], [[0, .01], [.2, .012], [.26, .1], [.285, .11], [.245, .12], [.19, .035], [0, .035]], 14);
    for (let i = 0; i < 4; i++) loaf(prop, -.09 + (i % 2) * .16, y - .08 + Math.floor(i / 2) * .15, H + .045 + i * .012, k * 9 + i, i * .7);
  }
  prop.box('metal', BRASS, [-.08, W / 2 - .28, H + .09], [.28, .3, .18], .03);
  prop.box('metal', IRON, [-.14, W / 2 - .28, H + .22], [.1, .22, .09], .02, 0, -.4);
};

/** Stand with a red cloth to the floor, loaves and two cakes. */
export const breadTable: Builder = (prop, { L, W, H, variant }) => {
  prop.box('matte', CLOTH, [0, 0, H * .53], [L - .06, W - .06, H * .9], .08);
  prop.box('matte', '#a82a24', [0, 0, H - .03], [L, W, .045], .016);
  prop.box('matte', '#e3d6b4', [0, 0, H - .004], [L * .66, W * .74, .012], .004);
  const along = W > L, long = Math.max(L, W), count = Math.max(3, Math.floor(long / .34));
  for (let i = 0; i < count; i++) {
    const s = -long / 2 + (i + .5) * long / count, cross = (noise(i, 6, variant) - .5) * Math.min(L, W) * .28;
    const x = along ? cross : s, y = along ? s : cross;
    if (i % 3 === 1) {
      prop.lathe('paint', '#efe4cc', [x, y, H], [[0, 0], [.13, 0], [.13, .08], [.11, .11], [0, .115]], 14);
      prop.lathe('paint', '#b0303c', [x, y, H + .112], [[0, 0], [.035, 0], [.028, .03], [0, .04]], 8);
    } else loaf(prop, x, y, H, i * 5 + variant, along ? 0 : Math.PI / 2);
  }
};

/** Three slumped flour or grain sacks with tied necks. */
export const flourSacks: Builder = (prop, { L, W, H }) => {
  const spots: [number, number, number][] = [[-L * .18, -W * .2, 1], [L * .17, W * .16, .86], [-L * .12, W * .24, .72]];
  spots.forEach(([x, y, k], i) => {
    const r = Math.min(L, W) * .27 * (.85 + k * .15), h = H * k;
    prop.lathe('matte', i === 1 ? '#c3ab7e' : BURLAP, [x, y, 0],
      [[0, 0], [r * .9, 0], [r * 1.08, h * .25], [r * .95, h * .65], [r * .45, h * .86], [r * .24, h * .9], [r * .4, h], [0, h * .98]], 12);
    prop.lathe('matte', '#6f5636', [x, y, h * .86], [[r * .3, 0], [r * .33, h * .035], [r * .28, h * .07]], 10);
  });
};

/** Two slatted crates heaped with tomatoes. */
export const produceCrates: Builder = (prop, { L, W, H }) => {
  const each = W / 2 - .04;
  for (const [i, y] of [-W / 4, W / 4].entries()) {
    const yaw = i ? .14 : -.06;
    prop.box('wood', OAK_DARK, [0, y, .03], [L - .08, each - .04, .04], .006, yaw);
    for (const z of [.1, .22]) {
      for (const side of [-1, 1]) {
        prop.box('wood', OAK, [side * (L / 2 - .05), y, z], [.035, each, .08], .008);
        prop.box('wood', OAK, [0, y + side * (each / 2 - .02), z], [L - .1, .035, .08], .008);
      }
    }
    for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) {
      const seed = a * 7 + b + i * 40, x = -L / 2 + .14 + a * (L - .28) / 2, dy = -each / 2 + .09 + b * (each - .18) / 3;
      prop.instance('kafe-tomato', roundGeometry, 'paint', noise(seed, 1) > .8 ? '#d9662b' : '#b4231f',
        matrix(x, y + dy, Math.min(H - .05, .24 + noise(seed, 2) * .06), 0, 0, 0, [.14, .14, .12]));
    }
  }
};

/** Brass service trolley: two trays, a push handle and four castors. */
export const kitchenCart: Builder = (prop, { L, W, H }) => {
  const x = L / 2 - .08, y = W / 2 - .06;
  for (const sx of [-x, x]) for (const sy of [-y, y]) {
    prop.rod('metal', BRASS, [sx, sy, .1], [sx, sy, H - .02], .016);
    prop.rod('rubber', IRON, [sx, sy - .025, .05], [sx, sy + .025, .05], .05, .05, 12);
  }
  for (const z of [.3, H - .08]) prop.box('metal', '#c8a55a', [0, 0, z], [L - .08, W - .06, .03], .01);
  prop.tube('metal', BRASS, [[-x, -y, H - .02], [-x - .08, -y, H + .08], [-x - .08, y, H + .08], [-x, y, H - .02]], .016);
  for (const [dx, dy, r] of [[.08, -.1, .11], [-.1, .12, .08]] as const) {
    prop.lathe('metal', '#aeb5b9', [dx, dy, H - .065], [[0, 0], [r, 0], [r * 1.05, r * .8], [r * .9, r * .82], [r * .85, .03], [0, .03]], 14);
  }
};

/** Wall rail with hanging pans; `H` is the rail height and the rear face sits on the wall. */
export const potRail: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .07;
  prop.tube('metal', IRON, [[x, -W / 2 + .05, H], [x, W / 2 - .05, H]], .018);
  for (let y = -W / 2 + .2; y < W / 2 - .15; y += .3) {
    const r = .09 + noise(Math.round(y * 10), 2) * .07;
    prop.rod('metal', IRON, [x, y, H], [x, y, H - .12], .006);
    const hang: P3 = [x + .02, y, H - .13 - r];
    prop.rod('metal', noise(Math.round(y * 10), 3) > .5 ? '#a8703f' : '#959ca1', [hang[0] - .03, hang[1], hang[2]],
      [hang[0] + .03, hang[1], hang[2]], r, r, 14);
  }
};
