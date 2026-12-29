/**
 * Back office models: cubicle desks with their screens, the big sorting table, the long
 * angled teller desk, white break-room furniture, electrical cabinets and the steps the 1F
 * sheet shows from above. Local frame as in the kit: +X front, +Y left, +Z up.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type Prop } from '../../props/kit.ts';

const TOP = '#e6ddba', FRAME = '#767b80', PANEL = '#8b9196', IRON = '#222428', WOOD = '#4a3020', WHITE = '#e6e8e6';

const slip = () => new THREE.BoxGeometry(1, 1, 1);

function monitor(prop: Prop, x: number, y: number, z: number, yaw: number, seed: number) {
  prop.box('matte', IRON, [x, y, z + .008], [.14, .22, .016], .004, yaw);
  prop.rod('metal', IRON, [x, y, z], [x, y, z + .18], .018, .018, 8);
  prop.box('matte', IRON, [x, y, z + .3], [.035, .5, .3], .008, yaw);
  prop.box('glow', noise(seed, 4) > .4 ? '#6f9fd8' : '#c9d6e2', [x + Math.cos(yaw) * .021, y + Math.sin(yaw) * .021, z + .3],
    [.006, .46, .26], .002, yaw);
}

function sheets(prop: Prop, x: number, y: number, z: number, n: number, seed: number) {
  const tones = ['#f0ede2', '#ddd8c6', '#8fb3c4', '#c2554a', '#d8c58f'];
  for (let i = 0; i < n; i++) {
    prop.instance('bank-slip', slip, 'matte', tones[Math.floor(noise(seed, i) * tones.length)],
      matrix(x + (noise(i, seed, 1) - .5) * .3, y + (noise(i, seed, 2) - .5) * .4, z + .004 + i * .002,
        noise(i, seed, 3) * 6, 0, 0, [.21, .15, .006]));
  }
}

/**
 * An L-shaped desk against its screens: the back screen at -X, a side screen on +Y
 * (variant 0) or -Y (variant 1). The sitter is at +X.
 */
export const cubicle: Builder = (prop, { L, W, H, variant }) => {
  const s = variant % 2 ? -1 : 1, top = .76;
  const screen = (x: number, y: number, sx: number, sy: number) => {
    prop.box('matte', PANEL, [x, y, H / 2], [sx, sy, H], .012);
    prop.box('metal', FRAME, [x, y, H - .012], [sx + .006, sy + .006, .03], .008);
  };
  screen(-L / 2 + .03, 0, .05, W);
  screen(.0, s * (W / 2 - .03), L - .06, .05);
  // Main top along the back screen, the return along the side screen.
  const deep = L * .55, wide = W - .1;
  prop.box('paint', TOP, [-L / 2 + .06 + deep / 2, -s * .02, top], [deep, wide, .045], .012);
  prop.box('paint', TOP, [L / 2 - (L - deep) / 2 - .03, s * (W / 2 - .06 - W * .14), top], [L - deep - .06, W * .28, .045], .012);
  for (const y of [-W / 2 + .14, W / 2 - .14]) prop.box('metal', FRAME, [-L / 2 + .12, y, (top - .02) / 2], [.08, .05, top - .02], .006);
  prop.box('metal', FRAME, [-L / 2 + .06 + deep / 2, -s * (W / 2 - .28), .36], [deep * .8, .42, .7], .012);
  monitor(prop, -L / 2 + .24, -s * W * .12, top + .025, 0, W);
  prop.box('matte', IRON, [-L / 2 + .06 + deep * .68, -s * W * .12, top + .035], [.15, .42, .02], .004);
  sheets(prop, -L / 2 + .06 + deep * .55, -s * W * .34, top + .025, 4, variant + 2);
  sheets(prop, L * .2, s * W * .26, top + .025, 3, variant + 9);
  prop.lathe('paint', '#b7443a', [-L / 2 + .06 + deep * .7, s * W * .1, top + .022], [[0, 0], [.04, 0], [.042, .09], [0, .09]], 10);
};

/**
 * Low archive racks of labelled file boxes; the long side is the width. variant 0: boxes
 * face both ways; 1: a closed back at -X.
 */
export const archiveRack: Builder = (prop, { L, W, H, variant }) => {
  const single = variant % 2 === 1, sides = single ? [1] : [-1, 1];
  const bays = Math.max(1, Math.round(W / .95));
  for (let i = 0; i <= bays; i++) {
    const y = -W / 2 + .025 + i * (W - .05) / bays;
    prop.box('metal', FRAME, [0, y, H / 2], [L, .045, H], .008);
  }
  if (single) prop.box('metal', '#5f666c', [-L / 2 + .02, 0, H / 2], [.03, W, H], .004);
  const levels = Math.max(2, Math.round(H / .45)), tones = ['#b8905f', '#9d7a50', '#c9a878', '#5b7ea0', '#d5cdb4'];
  const deep = (L - .06) / sides.length;
  for (let level = 0; level < levels; level++) {
    const z = .06 + level * (H - .08) / levels;
    prop.box('metal', PANEL, [0, 0, z], [L, W, .03], .006);
    const count = Math.floor((W - .1) / .2);
    for (const side of sides) for (let i = 0; i < count; i++) {
      if (noise(i, level, side + 3) < .1) continue;
      const y = -W / 2 + .07 + (i + .5) * (W - .14) / count, tall = (H - .08) / levels * (.6 + noise(i, level) * .22);
      const x = single ? .02 : side * (L / 4 - .005);
      prop.instance('bank-slip', slip, 'matte', tones[Math.floor(noise(i, level, side) * tones.length)],
        matrix(x, y, z + .015 + tall / 2, 0, 0, 0, [deep - .03, .17, tall]));
      prop.instance('bank-slip', slip, 'matte', '#ece9de',
        matrix(x + side * (deep - .03) / 2, y, z + .015 + tall * .55, 0, 0, 0, [.006, .11, tall * .28]));
    }
  }
};

/** The long boardroom table: one dark top on pedestals, with blotters and white cups. The long side is the width. */
export const boardTable: Builder = (prop, { L, W, H }) => {
  const top = H - .09;
  for (const y of [-W * .32, 0, W * .32]) {
    prop.box('wood', '#2e1d15', [0, y, (top - .05) / 2], [L * .42, .24, top - .05], .03);
    prop.box('wood', '#2e1d15', [0, y, .04], [L * .7, .34, .08], .025);
  }
  prop.box('wood', '#2e1d15', [0, 0, top - .07], [L - .24, W - .24, .08], .012);
  prop.box('wood', '#4a3b3c', [0, 0, top - .01], [L, W, .06], .025);
  prop.box('matte', '#5a4040', [0, 0, top + .022], [L * .42, W * .9, .006], .002);
  const seats = Math.max(2, Math.round(W / 1.1));
  for (let i = 0; i < seats; i++) {
    const y = -W / 2 + (i + .5) * W / seats, side = i % 2 ? 1 : -1;
    prop.box('paint', '#e8e4d8', [side * L * .27, y, top + .027], [.22, .3, .008], .002, (noise(i, 31) - .5) * .5);
    prop.lathe('paint', '#f2f0ea', [-side * L * .08, y + (noise(i, 32) - .5) * .3, top + .02], [[0, 0], [.04, 0], [.045, .07], [0, .07]], 10);
  }
};

/** White work table with a dark screen at the far end, keyboard and loose forms. Sitter at +X. */
export const whiteDesk: Builder = (prop, { L, W, H }) => {
  const top = H - .36;
  prop.box('paint', '#eeeae0', [0, 0, top], [L, W, .06], .018);
  for (const x of [-L / 2 + .07, L / 2 - .07]) for (const y of [-W / 2 + .07, W / 2 - .07]) {
    prop.box('metal', '#9aa0a4', [x, y, (top - .03) / 2], [.06, .06, top - .03], .01);
  }
  prop.box('paint', '#c9c6bc', [-L / 2 + .05, 0, top * .55], [.03, W - .2, top * .6], .005);
  monitor(prop, -L * .2, W * .12, top + .03, 0, 1);
  prop.box('matte', IRON, [L * .12, W * .12, top + .042], [.14, .4, .022], .004);
  prop.box('paint', '#3f6f9f', [L * .2, -W * .3, top + .05], [.2, .16, .04], .008, .3);
  sheets(prop, -L * .05, -W * .28, top + .03, 4, 9);
};

/** Cleaner's trolley: yellow bucket with a wringer, mop and a shelf of bottles. */
export const janitorCart: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#5b6167', [0, 0, .1], [L - .06, W - .06, .05], .012);
  for (const x of [-L / 2 + .08, L / 2 - .08]) for (const y of [-W / 2 + .08, W / 2 - .08]) {
    prop.rod('rubber', '#1d1e20', [x, y - .03, .05], [x, y + .03, .05], .05, .05, 10);
  }
  prop.box('matte', '#d6a92a', [0, -W * .2, .28], [L - .16, W * .42, .3], .05);
  prop.box('matte', '#8c6d18', [0, -W * .2, .44], [L * .4, W * .3, .06], .012);
  for (const x of [-L / 2 + .07, L / 2 - .07]) prop.rod('metal', '#9aa0a4', [x, W * .4, .1], [x, W * .4, H - .2], .018, .018, 8);
  prop.box('matte', '#444a50', [0, W * .22, H * .55], [L - .1, W * .38, .03], .006);
  for (let i = 0; i < 3; i++) prop.lathe('paint', ['#2f62a8', '#c43a30', '#e2e0d6'][i], [(i - 1) * L * .22, W * .22, H * .57], [[0, 0], [.045, 0], [.045, .18], [.015, .22], [0, .22]], 10);
  prop.rod('wood', WOOD, [L * .1, -W * .2, .3], [-L * .25, -W * .32, H], .016, .016, 8);
};

/** A heavy dark table used for sorting: cash bundles, a counting machine, files and a lamp. */
export const sortingTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.8, H - .2);
  for (const x of [-L / 2 + .08, L / 2 - .08]) for (const y of [-W / 2 + .08, W / 2 - .08]) {
    prop.box('wood', WOOD, [x, y, (top - .05) / 2], [.09, .09, top - .05], .016);
  }
  prop.box('wood', WOOD, [0, 0, top - .1], [L - .12, W - .12, .1], .012);
  prop.box('wood', '#33211a', [0, 0, top - .02], [L, W, .05], .016);
  for (let i = 0; i < 14; i++) {
    const x = (noise(i, 21) - .5) * L * .55, y = -W * .08 + (noise(i, 22) - .5) * W * .5;
    prop.box('matte', i % 3 ? '#8fae8c' : '#b4c6a8', [x, y, top + .028 + (i % 2) * .045], [.17, .085, .045], .006, (noise(i, 23) - .5) * .7);
    prop.box('paint', '#e8e2cf', [x, y, top + .052 + (i % 2) * .045], [.04, .09, .006], .002, (noise(i, 23) - .5) * .7);
  }
  const y = W * .36;
  prop.box('metal', '#9aa1a7', [0, y, top + .11], [.3, .34, .17], .03);
  prop.box('matte', IRON, [.04, y, top + .2], [.14, .24, .03], .006, 0, -.3);
  prop.box('glow', '#7fd49a', [.152, y, top + .11], [.008, .14, .05], .002);
  sheets(prop, 0, -W * .36, top, 6, 5);
  prop.rod('metal', '#b99248', [-L * .28, -W * .4, top], [-L * .28, -W * .4, H - .08], .016, .016, 8);
  prop.lathe('paint', '#2f6b4c', [-L * .28, -W * .4, H - .1], [[0, .1], [.05, .09], [.11, 0], [.09, 0], [0, .06]], 12);
};

/** The long work desk along an angled wall: pale tops, screens, trays and files. Staff at +X. */
export const tellerDesk: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.78, H - .3);
  const bays = Math.max(1, Math.round(W / 1.25)), bay = W / bays;
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * bay;
    prop.box('paint', '#d9cda4', [0, y, top], [L, bay - .03, .05], .012);
    prop.box('wood', WOOD, [-L / 2 + .04, y, top / 2], [.05, bay - .05, top], .01);
    prop.box('wood', WOOD, [-.03, y - bay * .36, top * .45], [L - .16, bay * .22, top * .9], .012);
    for (let k = 0; k < 3; k++) prop.box('metal', '#b99248', [L / 2 - .1, y - bay * .36, .14 + k * .2], [.02, .12, .018], .003);
    monitor(prop, -L * .18, y + bay * .08, top + .025, 0, i);
    prop.box('matte', IRON, [L * .14, y + bay * .08, top + .035], [.14, .4, .02], .004);
    prop.box('paint', i % 2 ? '#3f6f9f' : '#8a5a3a', [-L * .1, y - bay * .3, top + .07], [.26, .2, .09], .01, (noise(i, 2) - .5) * .5);
    sheets(prop, L * .1, y + bay * .34, top + .025, 3, i + 3);
  }
};

/** Break-room pieces drawn white on the sheet. variant 0: cushioned cube seat; 1: low table. */
export const whiteBlock: Builder = (prop, { L, W, H, variant }) => {
  if (variant % 2) {
    prop.box('paint', WHITE, [0, 0, H - .04], [L, W, .08], .025);
    for (const x of [-L / 2 + .09, L / 2 - .09]) for (const y of [-W / 2 + .09, W / 2 - .09]) {
      prop.rod('metal', '#9aa0a4', [x, y, 0], [x, y, H - .07], .025, .025, 8);
    }
    prop.box('paint', '#c9ccc9', [0, 0, H * .35], [L - .16, W - .16, .025], .006);
    for (let i = 0; i < 2; i++) prop.lathe('paint', i ? '#b7443a' : '#35597d', [(i - .5) * L * .25, (i - .5) * W * .4, H], [[0, 0], [.038, 0], [.042, .1], [0, .1]], 10);
    return;
  }
  prop.box('matte', '#8d918f', [0, 0, H * .12], [L - .08, W - .08, H * .24], .012);
  prop.box('matte', WHITE, [0, 0, H * .6], [L, W, H * .7], .07);
  prop.box('matte', '#cfd2cf', [0, 0, H - .03], [L * .62, W * .62, .06], .025);
};

/** Electrical cabinets along a wall: doors, breaker rows, lamps, conduit and coloured leads. */
export const switchboard: Builder = (prop, { L, W, H }) => {
  const n = Math.max(1, Math.round(W / .8)), bay = W / n;
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + (i + .5) * bay;
    prop.box('metal', i % 2 ? '#8b9299' : '#b4672c', [-.04, y, (H - .16) / 2], [L - .08, bay - .04, H - .16], .016);
    prop.box('metal', '#3a3e42', [L / 2 - .07, y, H * .58], [.02, bay * .7, H * .34], .006);
    for (let row = 0; row < 3; row++) for (let k = 0; k < 5; k++) {
      prop.box('matte', (k + row + i) % 4 ? '#d8d9d4' : '#b7443a', [L / 2 - .055, y - bay * .24 + k * bay * .12, H * .48 + row * H * .1], [.014, .045, .07], .003);
    }
    prop.box('glow', i % 2 ? '#63d17f' : '#f0a63c', [L / 2 - .058, y, H * .8], [.012, .05, .05], .008);
    prop.tube('rubber', ['#c43a30', '#2f62a8', '#2a2c2e'][i % 3], [[L / 2 - .07, y - .1, H * .4], [L / 2 - .02, y - .14, H * .2], [L / 2 - .09, y + .12, .05]], .016, .08, 6);
  }
  prop.box('metal', '#5b6167', [-.04, 0, H - .08], [L * .6, W, .16], .02);
};

/** Step boards seen from above where the sheet draws a flight that stays in the floor. */
export const flatSteps: Builder = (prop, { L, W, H }) => {
  const n = Math.max(3, Math.round(L / .34)), going = L / n;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i + .5) * going;
    prop.box('wood', i % 2 ? '#8c6a48' : '#80603f', [x, 0, H / 2], [going - .05, W, H], .012);
    prop.box('metal', '#b9b2a2', [x - going / 2 + .05, 0, H - .006], [.04, W - .06, .016], .003);
  }
  for (const y of [-W / 2 + .035, W / 2 - .035]) prop.box('wood', '#3d2819', [0, y, H / 2 + .01], [L, .07, H], .01);
};
