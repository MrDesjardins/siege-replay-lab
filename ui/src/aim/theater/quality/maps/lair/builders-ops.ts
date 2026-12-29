/**
 * Armory, control-room and utility models: weapon racks and tables, hazard beams, control
 * consoles, the operations holo table, switchgear and square pillars.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type Prop } from '../../props/kit.ts';

const DARK = '#23272e', BODY = '#3a424c', STEEL = '#8b949c', ALLOY = '#c0c7cc', BLACK = '#111215', GUN = '#1b1d21',
  STOCK = '#5a4632', TAN = '#a08a62', YELLOW = '#e0b21e';

/** A long gun lying along +X from its butt, on its side. Barrel points +X. */
function rifle(prop: Prop, x: number, y: number, z: number, length: number, yaw = 0, pitch = 0, seed = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const at = (d: number, up = 0): [number, number, number] => [x + c * cp * d, y + s * cp * d, z - sp * d + up];
  const wood = noise(seed, 3) > .65 ? STOCK : noise(seed, 3) > .4 ? TAN : GUN;
  prop.box('matte', wood, at(length * .12), [length * .24, .05, .09], .012, yaw, pitch);
  prop.box('metal', GUN, at(length * .42), [length * .38, .065, .085], .012, yaw, pitch);
  prop.box('metal', GUN, at(length * .48, -.075), [.07, .04, .12], .008, yaw, pitch + .2);
  prop.box('metal', '#43484f', at(length * .46, .06), [length * .16, .035, .035], .006, yaw, pitch);
  prop.rod('metal', '#2c3036', at(length * .6), at(length), .017, .015, 8);
}

/** Wall-standing rack of long guns, front +X. W is its run. */
export const weaponRack: Builder = (prop, { L, W, H }) => {
  prop.box('metal', BODY, [-L / 2 + .03, 0, H / 2], [.06, W, H], .012);
  prop.box('metal', DARK, [0, 0, .08], [L, W, .16], .02);
  for (const y of [-W / 2 + .025, W / 2 - .025]) prop.box('metal', DARK, [0, y, H / 2], [L, .05, H], .012);
  prop.box('metal', DARK, [-L * .18, 0, H - .04], [L * .5, W, .08], .016);
  prop.box('metal', STEEL, [L * .06, 0, H * .56], [.06, W - .08, .05], .01);
  const n = Math.max(3, Math.floor((W - .15) / .17));
  const length = Math.min(1.05, H - .3);
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + .1 + (W - .2) * (i + .5) / n;
    // Butt down, barrel up and leaning back on the rail.
    rifle(prop, L * .26, y, .2, length, Math.PI, -Math.PI / 2 + .2, i + Math.round(W * 7));
  }
  for (let i = 0; i < Math.floor(W / .5); i++) {
    prop.box('paint', i % 2 ? '#5e6a45' : '#4b5257', [-L * .14, -W / 2 + .3 + i * .5, H + .07], [L * .55, .3, .14], .02);
  }
};

/** A gun table: rifles laid across it, magazines and ammunition tins. W is its run. */
export const weaponTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.9, H - .06);
  prop.box('metal', '#565f68', [0, 0, top - .04], [L, W, .08], .016);
  prop.box('matte', '#2c3238', [0, 0, top + .004], [L - .1, W - .1, .01], .002);
  for (const x of [-L / 2 + .08, L / 2 - .08]) for (const y of [-W / 2 + .08, W / 2 - .08]) {
    prop.box('metal', DARK, [x, y, (top - .08) / 2], [.08, .08, top - .08], .012);
  }
  prop.box('metal', DARK, [0, 0, .28], [L - .2, W - .2, .04], .008);
  for (let i = 0; i < Math.max(2, Math.floor(W / .7)); i++) {
    prop.box('paint', i % 2 ? '#56613f' : '#4a5158', [(noise(i, 1) - .5) * .2, -W / 2 + .4 + i * .7, .43], [L * .55, .4, .26], .03);
  }
  const n = Math.max(2, Math.floor(W / .34)), length = Math.min(1.05, L - .2);
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + W * (i + .5) / n;
    if ((i + 1) % 4) rifle(prop, -length / 2 + (noise(i, 4) - .5) * .12, y, top + .045, length, (noise(i, 5) - .5) * .12, 0, i + 11);
    else {
      for (let k = 0; k < 4; k++) prop.box('metal', GUN, [-L * .26 + k * .13, y, top + .025], [.08, .17, .035], .008, noise(i, k) * .4);
      prop.box('paint', '#56613f', [L * .28, y, top + .08], [.24, .18, .14], .02);
    }
  }
};

/** Yellow and black striped low barrier running along +X. */
export const hazardBeam: Builder = (prop, { L, W, H }) => {
  const thick = Math.min(W, .28), z = H - .12;
  prop.box('paint', YELLOW, [0, 0, z], [L, thick, .22], .03);
  const n = Math.max(3, Math.round(L / .34));
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + L * (i + .5) / n;
    prop.box('matte', BLACK, [x, 0, z + .112], [L / n * .42, thick * .98, .006], .001, .55);
    for (const s of [-1, 1]) prop.box('matte', BLACK, [x, s * (thick / 2 + .001), z], [L / n * .42, .006, .2], .001, 0, .6);
  }
  for (const x of [-L / 2 + .14, L / 2 - .14]) {
    prop.box('metal', DARK, [x, 0, (z - .1) / 2], [.1, thick * .6, z - .1], .012);
    prop.box('metal', DARK, [x, 0, .025], [.22, Math.min(W, .45), .05], .012);
  }
};

/**
 * Control console: operator at +X, sloped keyboard deck, screens at the back. W is its
 * run. Variant 0 cyan, 1 red alert, 2 green radar.
 */
export const console_: Builder = (prop, { L, W, H, variant }) => {
  const deck = .78, tone = ['#3fc4e8', '#e8604a', '#5ae08a'][variant % 3], light = ['#bfefff', '#ffd2c6', '#d2ffe0'][variant % 3];
  prop.box('metal', DARK, [-L * .12, 0, .04], [L * .7, W - .06, .08], .012);
  prop.box('paint', BODY, [-L * .16, 0, (deck - .06) / 2 + .04], [L * .5, W, deck - .14], .03);
  prop.box('paint', '#4d5763', [L * .08, 0, deck - .04], [L * .82, W, .07], .02, 0, .12);
  prop.box('glow', tone, [L * .1, 0, deck + .003], [L * .26, W * .78, .008], .001, 0, .12);
  for (let i = 0; i < Math.floor(W / .12); i++) {
    prop.box('glow', noise(i, 2) > .7 ? '#ffbe4a' : light, [L * .36, -W * .42 + i * .12, deck - .02], [.04, .055, .012], .002, 0, .12);
  }
  const screens = Math.max(1, Math.round(W / .85)), span = W / screens;
  const tall = Math.min(.46, H - deck - .08);
  for (let i = 0; i < screens; i++) {
    const y = -W / 2 + span * (i + .5), x = -L / 2 + .12;
    prop.box('metal', DARK, [x, y, deck + .05], [.07, .09, .12], .012);
    prop.box('matte', BLACK, [x + .03, y, H - tall / 2], [.06, span - .06, tall], .012, 0, -.08);
    prop.box('glow', tone, [x + .065, y, H - tall / 2], [.006, span - .14, tall - .08], .001, 0, -.08);
    prop.box('glow', light, [x + .072, y - span * .12, H - tall * .34], [.004, span * .42, tall * .2], .001, 0, -.08);
    for (let k = 0; k < 3; k++) {
      prop.box('glow', light, [x + .072, y + span * (.04 - k * .03), H - tall * (.55 + k * .12)], [.004, span * (.5 - k * .1), .018], .001, 0, -.08);
    }
  }
};

const hexShape = () => new THREE.CylinderGeometry(1, 1, 1, 6).rotateX(Math.PI / 2);

/** Hexagonal operations table with a lit map in its top. */
export const holoTable: Builder = (prop, { L, W, H }) => {
  const a = L / 2, b = W / 2, top = Math.min(.95, H - .14);
  const hex = (finish: 'metal' | 'paint' | 'glow', color: string, s: number, z0: number, z1: number) =>
    prop.instance('lair-hex', hexShape, finish, color, matrix(0, 0, (z0 + z1) / 2, 0, 0, 0, [a * s, b * s / .866, z1 - z0]));
  hex('metal', DARK, .72, 0, .08);
  hex('paint', BODY, .5, .08, top - .14);
  hex('paint', '#4d5763', 1, top - .14, top);
  hex('glow', '#1e6e92', .84, top, top + .006);
  hex('glow', '#3fc4e8', .34, top + .006, top + .012);
  for (let i = 0; i < 22; i++) {
    const x = (noise(i, 1) - .5) * L * .62, y = (noise(i, 2) - .5) * W * .5, h = .02 + noise(i, 3) * (H - top - .02);
    prop.box('glow', noise(i, 4) > .85 ? '#ff7a58' : '#8fe6ff', [x, y, top + h / 2], [.06 + noise(i, 5) * .16, .05 + noise(i, 6) * .14, h], .004);
  }
};

/** Row of electrical cabinets with meters, vents and status lamps; doors at +X. */
export const switchgear: Builder = (prop, { L, W, H }) => {
  const n = Math.max(1, Math.round(W / .8)), span = W / n;
  prop.box('matte', DARK, [0, 0, .05], [L - .06, W, .1], .008);
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + span * (i + .5), h = H - (i % 3 === 1 ? .18 : 0);
    prop.box('paint', i % 2 ? '#7b868e' : '#8d979e', [0, y, (h + .1) / 2], [L, span - .04, h - .1], .025);
    prop.box('paint', '#c6cdd0', [L / 2 + .006, y, h * .5], [.012, span - .12, h - .3], .004);
    for (const k of [-1, 1]) {
      prop.rod('metal', BLACK, [L / 2, y + k * span * .17, h - .26], [L / 2 + .03, y + k * span * .17, h - .26], .075, .075, 14);
      prop.rod('paint', '#eee9d8', [L / 2 + .02, y + k * span * .17, h - .26], [L / 2 + .036, y + k * span * .17, h - .26], .058, .058, 14);
    }
    for (let k = 0; k < 3; k++) prop.box('glow', ['#5fe07a', '#ffb23a', '#ff5142'][k], [L / 2 + .02, y - .09 + k * .09, h - .46], [.012, .04, .04], .004);
    for (let k = 0; k < 4; k++) prop.box('matte', BLACK, [L / 2 + .014, y, .28 + k * .07], [.008, span * .5, .022], .002);
    // Top vents, so the roof of the cabinet is not a blank slab.
    for (let k = 0; k < 3; k++) prop.box('matte', DARK, [-L * .2 + k * L * .2, y, h + .006], [L * .09, span * .6, .012], .003);
    prop.box('paint', YELLOW, [L * .36, y, h + .008], [.14, span * .4, .008], .002);
  }
};

/** Square structural pillar with a base plate and a hazard collar. */
export const pillar: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#aab2b8', [0, 0, H / 2], [L * .9, W * .9, H], .03);
  prop.box('metal', '#4a525a', [0, 0, .07], [L, W, .14], .02);
  prop.box('metal', '#5b646c', [0, 0, H - .05], [L, W, .1], .02);
  prop.box('paint', YELLOW, [0, 0, .42], [L * .93, W * .93, .14], .012);
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('metal', STEEL, [x * L * .45, y * W * .45, H / 2], [.05, .05, H - .16], .008);
};

/** A wall-mounted extinguisher drawn standing on the floor against the wall. */
export const extinguisher: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.1, Math.min(L, W) * .42);
  prop.lathe('paint', '#b4231c', [0, 0, 0], [[0, 0], [r, 0], [r, H * .72], [r * .7, H * .82], [r * .25, H * .86], [0, H * .86]], 14);
  prop.box('metal', BLACK, [0, 0, H * .92], [.06, .08, H * .1], .01);
  prop.tube('rubber', BLACK, [[0, .03, H * .92], [0, r, H * .82], [0, r, H * .4]], .012);
  prop.box('metal', ALLOY, [r * .9, 0, H * .45], [.012, r, H * .2], .002);
};
