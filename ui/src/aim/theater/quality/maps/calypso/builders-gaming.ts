/**
 * The casino floor: roulette, blackjack and poker tables, slot machines and the odds board.
 * Local frame: +X front, +Y left, +Z up, origin on the floor at the centre.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const WALNUT = '#4a2416', FELT = '#1d6b46', FELT_DARK = '#155037', LEATHER = '#2a1512', BRASS = '#c99f4a',
  LINEN = '#f1ead8', CHROME = '#c9ced4', BLACK = '#17171a', RED = '#b01f27';

const CHIPS = ['#b23a2a', '#2f5d8c', '#e8e2d2', '#232426', '#2e7d4f', '#7a3d8c'];
const chipGeometry = () => new THREE.CylinderGeometry(.045, .045, .016, 8).rotateX(Math.PI / 2);

function chips(prop: Prop, x: number, y: number, z: number, count: number, seed: number) {
  const color = CHIPS[Math.floor(noise(seed, x, y) * CHIPS.length)];
  for (let i = 0; i < count; i++) prop.instance('calypso-chip', chipGeometry, 'paint', color, matrix(x, y, z + .008 + i * .017));
}

/** A rounded-end outline, long along X. */
function stadium(L: number, W: number, steps = 8): [number, number][] {
  const r = Math.min(W / 2, L / 2), c = Math.max(0, L / 2 - r);
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) { const a = -Math.PI / 2 + i / steps * Math.PI; out.push([c + Math.cos(a) * r, Math.sin(a) * W / 2]); }
  for (let i = 0; i <= steps; i++) { const a = Math.PI / 2 + i / steps * Math.PI; out.push([-c + Math.cos(a) * r, Math.sin(a) * W / 2]); }
  return out;
}

function pedestals(prop: Prop, xs: number[], top: number) {
  for (const x of xs) {
    prop.lathe('wood', WALNUT, [x, 0, 0], [[0, .002], [.34, .002], [.3, .06], [.12, .12], [.11, top - .14], [.22, top - .08], [0, top - .08]], 12);
    prop.lathe('metal', BRASS, [x, 0, .05], [[.3, 0], [.33, .01], [.3, .035]], 12);
  }
}

/** A roulette table: the spinning wheel at +X, the numbered betting layout toward -X. */
export const rouletteTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.84, H);
  const r = Math.min(W * .48, L * .2);
  const wheelX = L / 2 - r - .03;
  pedestals(prop, [-L * .3, wheelX], top);
  prop.slab('wood', WALNUT, stadium(L, W), top - .14, top - .03, .02);
  prop.slab('matte', FELT, stadium(L - .14, W - .14), top - .035, top, .006);
  prop.tube('rubber', LEATHER, stadium(L - .08, W - .08, 6).map(([x, y]) => [x, y, top + .01] as P3), .05, .1, 7, true);
  // The wheel: a wooden bowl, red and black pockets round a turret.
  prop.lathe('wood', WALNUT, [wheelX, 0, top - .02], [[0, 0], [r, 0], [r, .11], [r * .86, .11], [r * .74, .05], [0, .05]], 24);
  prop.lathe('metal', BRASS, [wheelX, 0, top + .085], [[r * .86, 0], [r * .93, .012], [r * .98, 0]], 24);
  const pockets = 24;
  for (let i = 0; i < pockets; i++) {
    const a = i / pockets * Math.PI * 2;
    prop.box('paint', i === 0 ? '#1f8a4c' : i % 2 ? RED : BLACK, [wheelX + Math.cos(a) * r * .62, Math.sin(a) * r * .62, top + .045],
      [r * .26, r * .62 * Math.PI * 2 / pockets * .92, .016], .002, a);
  }
  prop.lathe('wood', '#8a4a24', [wheelX, 0, top + .04], [[0, 0], [r * .46, 0], [r * .14, .09], [0, .09]], 16);
  prop.lathe('metal', CHROME, [wheelX, 0, top + .12], [[0, 0], [.035, 0], [.02, .07], [.045, .11], [0, .15]], 10);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + .3;
    prop.rod('metal', CHROME, [wheelX, 0, top + .18], [wheelX + Math.cos(a) * r * .34, Math.sin(a) * r * .34, top + .18], .012, .012, 6);
  }
  // Layout: twelve columns of three numbers, a zero and two rows of outside bets.
  const x0 = -L / 2 + .24, x1 = wheelX - r - .14, cell = (x1 - x0) / 12, row = Math.min(.17, W * .15);
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 3; j++) {
      prop.box('paint', (i + j) % 2 ? RED : BLACK, [x0 + (i + .5) * cell, (j - 1) * row, top + .004], [cell * .84, row * .84, .006], .001);
    }
  }
  prop.box('paint', '#2fa862', [x1 + cell * .45, 0, top + .004], [cell * .7, row * 2.8, .006], .001);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    prop.box('matte', LINEN, [x0 + (i + .5) * (x1 - x0) / 3, side * row * 1.9, top + .003], [(x1 - x0) / 3 - .03, row * .5, .004], .001);
    prop.box('matte', FELT_DARK, [x0 + (i + .5) * (x1 - x0) / 3, side * row * 1.9, top + .006], [(x1 - x0) / 3 - .07, row * .5 - .04, .004], .001);
  }
  for (let i = 0; i < 8; i++) chips(prop, x0 + noise(i, 1) * (x1 - x0), (noise(i, 2) - .5) * row * 3.6, top + .006, 1 + i % 4, i);
  // The dealer's float beside the wheel.
  for (let i = 0; i < 6; i++) chips(prop, x1 + .02 + (i % 2) * .1, -W * .34 + i * .045, top, 5, 20 + i);
};

/** The half-moon outline: flat dealer side at -X, the players' arc toward +X. */
function halfMoon(L: number, W: number, inset: number, steps = 18): [number, number][] {
  const back = -L / 2 + inset;
  return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const a = -Math.PI / 2 + i / steps * Math.PI;
    return [back + Math.cos(a) * (L - inset * 2), Math.sin(a) * (W / 2 - inset)];
  });
}

export const blackjackTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.9, H);
  for (const [x, y] of [[-L * .28, -W * .3], [-L * .28, W * .3], [L * .2, 0]]) {
    prop.lathe('wood', WALNUT, [x, y, 0], [[0, .002], [.26, .002], [.09, .1], [.08, top - .12], [.16, top - .08], [0, top - .08]], 10);
  }
  prop.slab('wood', WALNUT, halfMoon(L, W, 0), top - .14, top - .03, .02);
  prop.slab('matte', FELT, halfMoon(L, W, .1), top - .035, top, .006);
  prop.tube('rubber', LEATHER, halfMoon(L, W, .06).map(([x, y]) => [x, y, top + .02] as P3), .085, .1, 8);
  prop.box('wood', WALNUT, [-L / 2 + .06, 0, top], [.12, W - .1, .07], .016);
  // Arc of lettering and one betting circle per seat.
  prop.tube('paint', '#d9b45a', halfMoon(L * .62, W * .7, 0, 14).map(([x, y]) => [x - L * .19, y, top + .002] as P3), .012, .05, 5);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i + .5) / 5 * Math.PI, x = -L / 2 + Math.cos(a) * L * .74, y = Math.sin(a) * W * .37;
    prop.lathe('paint', LINEN, [x, y, top + .001], [[.12, 0], [.14, .003], [.16, 0]], 14);
    if (i % 2 === 0) chips(prop, x, y, top, 3 + i % 3, i);
    for (let k = 0; k < 2; k++) prop.box('paint', LINEN, [x - .26 - k * .03, y + k * .07, top + .005 + k * .002], [.19, .13, .004], .001, a + k * .12);
  }
  // Dealer's tray of chips and the card shoe.
  prop.box('metal', BLACK, [-L / 2 + .3, 0, top + .02], [.26, Math.min(1.1, W * .3), .04], .012);
  for (let i = 0; i < 10; i++) chips(prop, -L / 2 + .3, -Math.min(.48, W * .13) + i * Math.min(.107, W * .029), top + .03, 3, 40 + i);
  prop.box('wood', '#6d1418', [-L / 2 + .34, W * .28, top + .08], [.34, .22, .15], .03, -.35);
};

/** An oval poker table, long along X, with a padded rail, cards and stacks. */
export const pokerTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.82, H);
  pedestals(prop, [-L * .25, L * .25], top);
  prop.slab('wood', WALNUT, stadium(L, W, 10), top - .12, top - .02, .02);
  prop.slab('matte', '#8d2a55', stadium(L - .34, W - .34, 10), top - .025, top + .004, .006);
  prop.tube('rubber', LEATHER, stadium(L - .17, W - .17, 8).map(([x, y]) => [x, y, top + .03] as P3), .09, .14, 8, true);
  prop.tube('paint', '#d9b45a', stadium(L * .6, W * .48, 8).map(([x, y]) => [x, y, top + .006] as P3), .012, .1, 5, true);
  for (let i = 0; i < 5; i++) prop.box('paint', LINEN, [(i - 2) * .15, 0, top + .011], [.11, .17, .004], .001);
  const seats = stadium(L * .72, W * .66, 4);
  seats.forEach(([x, y], i) => {
    if (i % 2) return;
    chips(prop, x, y, top + .004, 2 + i % 5, i);
    chips(prop, x + .1, y + .03, top + .004, 1 + i % 3, i + 9);
    for (let k = 0; k < 2; k++) prop.box('paint', k ? LINEN : RED, [x * .84 + k * .05, y * .76 + k * .03, top + .01 + k * .002], [.1, .14, .004], .001, k * .4);
  });
};

/** A video slot machine: a lit cabinet, sloped button deck, two screens and a crown sign. Front +X. */
export const slotMachine: Builder = (prop, { L, W, H, variant }) => {
  const body = ['#8c1620', '#1d2f6b', '#5c1a6e'][variant % 3], glow = ['#ffcf4a', '#54d8ff', '#ff6ab0'][variant % 3];
  const back = -L / 2, h = Math.min(H, 1.9);
  prop.box('metal', BLACK, [0, 0, .04], [L, W, .08], .012);
  prop.box('paint', body, [back + L * .34, 0, .45], [L * .68, W - .04, .76], .04);
  prop.side('paint', body, [[back + .02, .83], [L / 2, .83], [L / 2, .9], [back + L * .55, 1.02], [back + .02, 1.02]], W - .02, .02);
  for (let i = 0; i < 4; i++) {
    prop.box('glow', i % 2 ? '#fff0b0' : '#ff5040', [L / 2 - L * .2, -W * .3 + i * W * .2, .945], [.06, W * .12, .025], .006, 0, .24);
  }
  prop.box('paint', body, [back + L * .24, 0, (1.02 + h - .26) / 2], [L * .48, W - .04, h - 1.28], .03);
  const screenZ = (1.06 + h - .3) / 2, screenH = h - 1.42;
  prop.box('metal', CHROME, [back + L * .49, 0, screenZ], [.025, W - .08, screenH + .05], .006);
  prop.box('glow', '#1b2450', [back + L * .49 + .012, 0, screenZ], [.012, W - .13, screenH], .003);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    prop.box('glow', ['#ffd23f', '#ff4d5a', '#54e0a0', '#f4f4ff'][Math.floor(noise(i, j, variant) * 4)],
      [back + L * .49 + .022, (i - 1) * W * .24, screenZ + (j - 1) * screenH * .28], [.006, W * .17, screenH * .2], .001);
  }
  // Glowing belly panel and the rounded crown.
  prop.box('glow', glow, [back + L * .68 + .008, 0, .46], [.014, W - .16, .34], .004);
  prop.box('paint', body, [back + L * .68 + .016, 0, .46], [.008, W - .26, .12], .003);
  prop.box('metal', CHROME, [back + L * .24, 0, h - .25], [L * .5, W, .04], .01);
  prop.box('glow', glow, [back + L * .3, 0, h - .12], [L * .3, W - .08, .22], .06);
  prop.box('glow', '#fff6d8', [back + L * .3, 0, h - .006], [L * .2, W * .5, .012], .003);
  for (const s of [-1, 1]) prop.box('metal', CHROME, [back + L * .68, s * (W / 2 - .025), .5], [.035, .035, .66], .008);
};

/** A dark board of glowing odds, hung on a wall. Back at -X; the record height is its centre. */
export const oddsBoard: Builder = (prop, { L, W, H }) => {
  const x = -L / 2;
  prop.box('wood', WALNUT, [x + .04, 0, H], [.08, W, .84], .015);
  prop.box('glow', '#0d1420', [x + .082, 0, H], [.012, W - .1, .74], .003);
  const rows = 5, cols = Math.max(3, Math.round(W / .55));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    prop.box('glow', j === 0 ? '#ffd23f' : ['#54e0a0', '#e8f0ff', '#ff5a5a'][Math.floor(noise(i, j) * 3)],
      [x + .092, -W / 2 + (i + .5) * (W - .14) / cols + .07, H + .28 - j * .14], [.006, (W - .14) / cols * (.5 + noise(j, i) * .3), .045], .001);
  }
};
