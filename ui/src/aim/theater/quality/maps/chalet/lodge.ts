/**
 * Chalet's own models for floors 1F and 2F: the pieces that make it read as an alpine
 * lodge. Frames follow props/kit.ts (+X front, +Z up, origin at the footprint centre).
 * Shapes and colours are a reading of one overhead sheet, not game assets.
 */
import * as THREE from 'three';
import { noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const STONES = ['#6b645c', '#504b46', '#766b5e', '#443f3b', '#5e544a'];
const TIMBER = '#5a3b26', TIMBER_DARK = '#3b2618', TIMBER_PALE = '#8a6038';

/** A flat rectangle slab between two heights. */
function flat(prop: Prop, color: string, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, bevel = 0) {
  prop.box('matte', color, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], bevel);
}

/** A quarter ring seated in one corner of a rug: the sweeping bands the sheet draws. */
function quarter(prop: Prop, color: string, L: number, W: number, sx: 1 | -1, sy: 1 | -1, inner: number, outer: number, z: number) {
  const hx = L / 2, hy = W / 2, steps = 8;
  const arc = (r: number) => Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const t = i / steps * Math.PI / 2;
    return [sx * (hx - r * Math.cos(t)), sy * (hy - r * Math.sin(t))];
  });
  const outline = inner > 0 ? [...arc(outer), ...arc(inner).reverse()] : [[sx * hx, sy * hy] as [number, number], ...arc(outer)];
  prop.slab('matte', color, outline, z - .004, z, 0);
}

/** Patchwork rug of curved pieces. Variant 1 mirrors it. */
const curvedRug: Builder = (prop, { L, W, variant }) => {
  const flip = variant % 2 ? -1 : 1, s = Math.min(L, W);
  flat(prop, '#342c29', -L / 2, -W / 2, L / 2, W / 2, 0, .012);
  const up = (n: 1 | -1) => (n * flip) as 1 | -1;
  quarter(prop, '#7d6450', L, W, -1, up(-1), 0, s * .52, .017);
  quarter(prop, '#a78f75', L, W, -1, up(-1), s * .6, s * .74, .018);
  quarter(prop, '#8d7763', L, W, 1, up(1), s * .24, s * .6, .019);
  quarter(prop, '#ab957c', L, W, 1, up(1), s * .66, s * .78, .02);
  quarter(prop, '#6a5344', L, W, 1, up(-1), 0, s * .42, .021);
  quarter(prop, '#a38c74', L, W, 1, up(-1), s * .48, s * .56, .022);
  quarter(prop, '#98826b', L, W, -1, up(1), 0, s * .34, .023);
  quarter(prop, '#ab957c', L, W, -1, up(1), s * .4, s * .48, .024);
};

/** Tan block-weave rug: strips running front to back, small dark tabs across them. */
const blockRug: Builder = (prop, { L, W }) => {
  flat(prop, '#5f4c34', -L / 2, -W / 2, L / 2, W / 2, 0, .012);
  const columns = Math.max(2, Math.round(W / .72)), rows = Math.max(3, Math.round(L / .65));
  const cw = W / columns, rl = L / rows;
  for (let i = 0; i < columns; i++) {
    const y = -W / 2 + i * cw;
    for (let j = 0; j < rows; j++) {
      const x = -L / 2 + j * rl, shift = (i + j) % 2 ? .08 : -.08;
      flat(prop, (i + j) % 2 ? '#665742' : '#5d503f', x + .02, y + .05, x + rl - .02, y + cw - .05, .012, .017);
      flat(prop, '#2c2115', x + rl / 2 - .08 + shift, y - .035, x + rl / 2 + .08 + shift, y + .035, .012, .022);
    }
    flat(prop, '#41331f', -L / 2, Math.max(-W / 2, y - .022), L / 2, Math.min(W / 2, y + .022), .012, .019);
  }
  flat(prop, '#41331f', -L / 2, W / 2 - .045, L / 2, W / 2, .012, .019);
};

/** Faceted river stone, one shared mesh placed many times. */
function stone(prop: Prop, centre: P3, size: P3, seed: number) {
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...centre),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(seed, 1) * .12 - .06, noise(seed, 2) * .12 - .06, noise(seed, 3) * .16 - .08)),
    new THREE.Vector3(...size));
  prop.instance('lodge-stone', () => {
    const g = new THREE.IcosahedronGeometry(.62, 0);
    g.scale(1, 1, .9);
    return g;
  }, 'matte', STONES[Math.floor(noise(seed, 4) * STONES.length)], matrix);
}

/**
 * Two-sided river-stone chimney. Variant 0 has the breast at the back, and an open hearth
 * with its fire in front; variant 1 is the plain back of the breast with a timber shelf.
 */
const stoneChimney: Builder = (prop, { L, W, H, variant }) => {
  const back = variant % 2 === 1;
  const depth = back ? L : L * .42, x0 = -L / 2, face = x0 + depth, mid = x0 + depth / 2;
  const inset = .09, half = W * .24;
  prop.box('matte', '#37322d', [mid - inset / 2, 0, H / 2], [depth - inset, W - inset * 2, H], .03);
  const rise = .25, courses = Math.floor(H / rise);
  const lay = (along: number, place: (u: number, z: number, w: number, seed: number) => void, salt: number) => {
    for (let k = 0; k < courses; k++) {
      // Every other course starts half a stone over, so no joint runs up the breast.
      const count = Math.max(1, Math.round(along / .34) + (k % 2));
      let u = -along / 2;
      const weights = Array.from({ length: count }, (_, i) => .7 + noise(salt, k, i) * .6);
      const total = weights.reduce((sum, value) => sum + value, 0);
      weights.forEach((weight, i) => {
        const w = along * weight / total;
        place(u + w / 2, k * rise + rise / 2, w, salt + k * 41 + i * 7);
        u += w;
      });
    }
  };
  lay(W - .06, (u, z, w, seed) => {
    if (!back && Math.abs(u) < half + .06 && z < 1.1) return;
    stone(prop, [face - .1, u, z], [.16, w * .92, rise * .9], seed);
  }, 11);
  for (const side of [-1, 1]) lay(depth - .12, (u, z, w, seed) => {
    stone(prop, [mid + u, side * (W / 2 - .09), z], [w * .92, .16, rise * .9], seed);
  }, side * 500);
  // A ring of capping stones round the sooty flue.
  for (let i = 0; i < 16; i++) {
    const t = i / 16 * Math.PI * 2;
    stone(prop, [mid + Math.cos(t) * depth * .33, Math.sin(t) * W * .36, H - .08],
      [Math.min(.34, depth * .36), Math.min(.4, W * .2), .14], 900 + i);
  }
  prop.box('matte', '#0f0c0a', [mid, 0, H + .004], [depth * .38, W * .42, .012], .002);
  const beam = 1.28;
  prop.box('wood', TIMBER_DARK, [face - .05, 0, beam], [.2, W * .96, .16], .02);
  for (const [y, h] of [[-W * .3, .22], [-W * .22, .15], [W * .28, .18]] as const) {
    prop.rod('paint', '#d9cfb8', [face - .01, y, beam + .08], [face - .01, y, beam + .08 + h], .035);
    prop.rod('glow', '#ffc35a', [face - .01, y, beam + .08 + h], [face - .01, y, beam + .13 + h], .016, .004, 6);
  }
  if (back) return;
  prop.box('matte', '#140f0c', [face - .12, 0, .55], [.1, half * 2, .9], .01);
  // Open hearth: a flagged slab with a low stone curb and the fire on it.
  const front = L / 2, run = front - face, centre = face + run * .42;
  prop.box('matte', '#4f4943', [(face + front) / 2, 0, .06], [run, W, .12], .02);
  for (let i = 0; i < 9; i++) stone(prop, [front - .12, -W / 2 + .16 + i * (W - .32) / 8, .17], [.22, (W - .32) / 8 * .9, .16], 700 + i);
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    stone(prop, [face + .1 + i * (run - .34) / 3, side * (W / 2 - .12), .17], [(run - .34) / 3 * .95, .2, .16], 760 + i + side * 20);
  }
  prop.box('matte', '#181210', [centre, 0, .125], [run * .62, half * 2.3, .012], .002);
  prop.box('glow', '#b83a14', [centre, 0, .14], [run * .42, half * 1.6, .03], .01);
  for (const [a, b] of [[[-.22, -.5], [.2, .42]], [[.22, -.46], [-.18, .5]], [[-.02, -.6], [.06, .6]]] as const) {
    prop.rod('wood', '#3f2515', [centre + a[0], a[1], .19], [centre + b[0], b[1], .22], .07, .065, 8);
  }
  for (let i = 0; i < 11; i++) {
    const y = -half * .9 + i * half * .18, h = .22 + noise(i, 9) * .4 * (1 - Math.abs(i - 5) / 8);
    const x = centre + (noise(i, 3) - .5) * run * .28;
    prop.rod('glow', ['#ffd23a', '#ff8a1c', '#f2561a'][i % 3], [x, y, .18], [x - .04, y + (noise(i, 5) - .5) * .1, .2 + h], .085, .004, 6);
  }
  for (let row = 0; row < 2; row++) for (let i = 0; i < 3 - row; i++) {
    const y = W / 2 - .5 + i * .13 + row * .065, z = .2 + row * .11;
    prop.rod('wood', row % 2 ? '#8a5c34' : '#74492a', [face + .1, y, z], [face + .5, y, z], .058, .058, 8);
  }
};

/** A wooden trough of plants, along whichever side is longer. Variant 1 blooms yellow. */
const planter: Builder = (prop, { L, W, H, variant }) => {
  const long = Math.max(L, W), short = Math.min(L, W), turned = L > W;
  const at = (u: number, v: number, z: number): P3 => turned ? [u, v, z] : [v, u, z];
  const size = (u: number, v: number, z: number): P3 => turned ? [u, v, z] : [v, u, z];
  const rim = Math.min(.32, H * .55);
  prop.box('wood', '#4a3120', at(0, 0, rim / 2), size(long, short, rim), .025);
  prop.box('matte', '#241a12', at(0, 0, rim), size(long - .08, short - .08, .03), .005);
  const count = Math.max(2, Math.round(long / .24)), step = (long - .24) / (count - 1);
  const greens = variant % 2 ? ['#5d7a2c', '#c69a22', '#8a8f2c', '#d0712a'] : ['#2f5232', '#3e6a38', '#56803e', '#27462e'];
  for (let i = 0; i < count; i++) {
    const u = -long / 2 + .12 + i * step;
    const radius = Math.min(short * .42, .17) * (.8 + noise(i, 2) * .3);
    for (let k = 0; k < 2; k++) {
      const r = radius * (k ? .62 : 1);
      const centre = at(u + (noise(i, k, 3) - .5) * .06, (noise(i, k, 4) - .5) * short * .22, rim + r * .55 + k * radius * .75);
      prop.instance('lodge-leaves', () => new THREE.IcosahedronGeometry(1, 1), 'matte', greens[(i * 3 + k) % greens.length],
        new THREE.Matrix4().compose(new THREE.Vector3(...centre),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(i, k) * 3, noise(k, i) * 3, i)),
          new THREE.Vector3(r, r, r * Math.min(1, (H - rim) / .4))));
    }
  }
};

/** Kitchen island: dark stone top, hob at the +Y end, an overhang on the stool side (+X). */
const kitchenIsland: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.94, H - .06);
  prop.box('paint', '#6d5a47', [-L * .12, 0, (top - .06) / 2], [L * .72, W - .08, top - .06], .02);
  for (let i = 0; i < 5; i++) {
    const y = -W / 2 + .1 + (i + .5) * (W - .2) / 5;
    prop.box('paint', '#7c6752', [-L * .48 - .005, y, top * .48], [.02, (W - .2) / 5 - .06, top * .7], .006);
    prop.box('metal', '#c4a46a', [-L * .48 - .02, y, top * .72], [.02, .16, .022], .004);
  }
  prop.box('paint', '#2b2b2d', [0, 0, top - .03], [L, W, .06], .015);
  const hob = W / 2 - .55;
  prop.box('metal', '#8f9194', [-L * .05, hob, top + .008], [L * .66, .74, .016], .004);
  prop.box('matte', '#101012', [-L * .05, hob, top + .018], [L * .56, .62, .012], .004);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    prop.rod('metal', '#4a4b4e', [-L * .05 + i * L * .13, hob + j * .15, top + .022], [-L * .05 + i * L * .13, hob + j * .15, top + .038], .09, .09, 10);
  }
  // Plate of food, a pale box and a chopping board, as the sheet marks on the top.
  prop.rod('paint', '#e8e2d4', [L * .2, -W * .2, top], [L * .2, -W * .2, top + .022], .17, .19, 16);
  prop.rod('matte', '#b4552c', [L * .2, -W * .2, top + .02], [L * .2, -W * .2, top + .06], .09, .05, 10);
  prop.box('paint', '#e6ddc4', [-L * .14, -W * .26, top + .06], [.3, .24, .12], .02);
  prop.box('wood', '#b98a54', [0, -W * .04, top + .018], [L * .5, .42, .036], .008, .12);
  prop.box('metal', '#c9ccd0', [.02, -W * .04, top + .042], [.34, .045, .008], .002, .5);
};

/** Long dining table laid for six, with a pale runner and two folded cloths at the +X end. */
const longTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.76, H);
  prop.box('wood', TIMBER_DARK, [0, 0, top - .035], [L, W, .07], .018);
  for (const x of [-L / 2 + .24, L / 2 - .24]) {
    prop.box('wood', TIMBER_DARK, [x, 0, (top - .07) / 2], [.12, W * .62, top - .07], .02);
    prop.box('wood', TIMBER_DARK, [x, 0, .05], [.16, W * .8, .1], .02);
  }
  prop.box('wood', TIMBER_DARK, [0, 0, .3], [L - .5, .1, .1], .015);
  prop.box('matte', '#d9d4c8', [0, 0, top + .004], [L * .96, W * .42, .008], .002);
  for (const x of [-L * .32, 0, L * .32]) for (const side of [-1, 1]) {
    const y = side * W * .33;
    prop.rod('paint', '#f1ede4', [x, y, top], [x, y, top + .016], .13, .15, 16);
    prop.rod('metal', '#d4d8dc', [x + .2, y - side * .08, top], [x + .2, y - side * .08, top + .13], .03, .04, 10);
    prop.box('metal', '#c4c7ca', [x - .2, y, top + .006], [.03, .22, .008], .002);
  }
  for (const [x, yaw] of [[L * .23, 1.2], [L * .38, 1.62]] as const) {
    prop.box('matte', '#b9c4a2', [x, -W * .04, top + .03], [W * .62, .24, .04], .012, yaw);
  }
  prop.rod('paint', '#8b6a3c', [-L * .1, 0, top], [-L * .1, 0, top + .1], .06, .08, 12);
  prop.rod('matte', '#c9a63a', [-L * .1, 0, top + .1], [-L * .1, 0, top + .2], .05, .09, 8);
};

/** Variant 0 a slatted wooden chest with iron corners, variant 1 a pale chest freezer with a dark lid. */
const woodChest: Builder = (prop, { L, W, H, variant }) => {
  const pale = variant % 2 === 1;
  prop.box(pale ? 'paint' : 'wood', pale ? '#d8cfb8' : '#5d3a24', [0, 0, (H - .06) / 2], [L, W, H - .06], .03);
  if (pale) {
    prop.box('paint', '#e6dfcb', [0, 0, H - .045], [L, W, .05], .012);
    prop.box('paint', '#2d2c2e', [0, 0, H - .012], [L * .66, W * .72, .024], .008);
    prop.box('metal', '#b8bcc0', [L / 2 - .02, 0, H - .06], [.04, W * .4, .03], .006);
    return;
  }
  const planks = Math.max(3, Math.round(W / .24));
  for (let i = 0; i < planks; i++) {
    prop.box('wood', i % 2 ? '#7a4d2e' : '#6c4328', [0, -W / 2 + (i + .5) * W / planks, H - .03], [L - .1, W / planks - .025, .05], .008);
  }
  for (const side of [-1, 1]) {
    prop.box('metal', '#3a3430', [side * (L / 2 - .05), 0, H - .02], [.06, W - .02, .04], .004);
    for (const end of [-1, 1]) prop.box('metal', '#3a3430', [side * (L / 2 - .03), end * (W / 2 - .03), (H - .06) / 2], [.07, .07, H - .05], .008);
  }
};

/** A mounted stag head on a timber shield. Wall item: back at -X, H is the shield's centre. */
const antlerMount: Builder = (prop, { L, W, H, variant }) => {
  const back = -L / 2;
  prop.side('wood', TIMBER_DARK, [[back, H + .25], [back + .05, H + .25], [back + .05, H - .2], [back + .02, H - .34], [back, H - .34]], .42, .02);
  prop.box('matte', variant % 2 ? '#6d4a2e' : '#7b5636', [back + .14, 0, H - .03], [.2, .17, .2], .06, 0, -.35);
  prop.box('matte', '#8a6440', [back + .26, 0, H - .08], [.14, .11, .11], .04, 0, -.2);
  prop.box('matte', '#2e2118', [back + .33, 0, H - .1], [.03, .08, .06], .012);
  const span = Math.min(.55, W / 2);
  for (const side of [-1, 1]) {
    const bone = '#d9cba6';
    prop.box('matte', '#6d4a2e', [back + .1, side * .12, H + .09], [.04, .12, .05], .015, 0, 0, side * .5);
    const beam: P3[] = [[back + .11, side * .06, H + .08], [back + .15, side * span * .5, H + .2], [back + .2, side * span * .82, H + .38],
      [back + .27, side * span * .7, H + .54]];
    prop.tube('paint', bone, beam, .022, .1, 6);
    prop.rod('paint', bone, beam[1], [back + .3, side * span * .48, H + .34], .017, .006, 6);
    prop.rod('paint', bone, beam[2], [back + .22, side * span * .96, H + .53], .016, .005, 6);
  }
};

/** Low square display plinth with a railed top and a trophy under it. */
const trophyPlinth: Builder = (prop, { L, W, H }) => {
  const deck = Math.min(.5, H * .55);
  prop.box('wood', TIMBER, [0, 0, deck / 2], [L, W, deck], .03);
  prop.box('wood', TIMBER_PALE, [0, 0, deck + .025], [L - .06, W - .06, .05], .012);
  prop.box('matte', '#3e2a24', [0, 0, deck + .058], [L * .68, W * .68, .02], .004);
  for (const i of [-1, 1]) {
    prop.box('metal', '#a98a4c', [i * (L / 2 - .07), 0, deck + .07], [.05, W - .12, .04], .008);
    prop.box('metal', '#a98a4c', [0, i * (W / 2 - .07), deck + .07], [L - .12, .05, .04], .008);
  }
  prop.box('wood', TIMBER_DARK, [0, 0, deck + .12], [.34, .34, .12], .02);
  for (const side of [-1, 1]) {
    const beam: P3[] = [[0, side * .05, deck + .18], [.04, side * .24, deck + .28], [.08, side * .32, H - .08], [.02, side * .22, H]];
    prop.tube('paint', '#d9cba6', beam, .022, .08, 6);
    prop.rod('paint', '#d9cba6', beam[1], [.18, side * .2, deck + .34], .016, .005, 6);
  }
  prop.box('matte', '#cfc1a0', [0, 0, deck + .22], [.14, .1, .09], .03);
};

/** A lit coin cabinet: arched timber case, glowing front. */
const jukebox: Builder = (prop, { L, W, H }) => {
  const shoulder = H * .72;
  prop.box('wood', '#5e2b1c', [-.03, 0, shoulder / 2], [L - .06, W, shoulder], .03);
  prop.side('wood', '#6d3420', [[-L / 2, shoulder], [L / 2 - .08, shoulder], [L / 2 - .12, H - .1], [0, H], [-L / 2 + .06, H - .1]], W * .86, .04);
  prop.box('glow', '#ff9a36', [L / 2 - .045, 0, H * .58], [.02, W * .6, H * .26], .006);
  prop.box('matte', '#1d1410', [L / 2 - .045, 0, H * .28], [.02, W * .62, H * .28], .006);
  for (let i = -3; i <= 3; i++) prop.box('metal', '#b99256', [L / 2 - .032, i * W * .08, H * .28], [.012, .02, H * .24], .002);
  for (const side of [-1, 1]) prop.box('glow', '#4aa8d8', [L / 2 - .05, side * W * .4, H * .42], [.03, .05, H * .62], .01);
  prop.box('metal', '#b99256', [L / 2 - .04, 0, H * .75], [.03, W * .8, .04], .008);
};

/** Cues standing in a wall rack. Wall item: H is the middle of the rack. */
const cueRack: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  prop.box('wood', TIMBER_DARK, [back + .015, 0, H], [.03, W, 1.05], .006);
  for (const z of [H - .48, H + .42]) prop.box('wood', TIMBER_PALE, [back + .06, 0, z], [.09, W, .07], .012);
  const count = Math.max(4, Math.round(W / .24));
  for (let i = 0; i < count; i++) {
    const y = -W / 2 + (i + .5) * W / count;
    prop.rod('wood', '#c9a06a', [back + .075, y, H - .55], [back + .075, y, H + .72], .016, .007, 6);
    prop.rod('paint', '#2a1c14', [back + .075, y, H - .55], [back + .075, y, H - .3], .018, .017, 6);
  }
};

/** Copper water tank with its flue climbing the corner. */
const copperTank: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .42, body = H * .6;
  prop.rod('metal', '#3a332c', [0, 0, 0], [0, 0, .12], r * .9, r * .9, 14);
  prop.lathe('metal', '#b8693a', [0, 0, .12], [[r * .2, 0], [r, .06], [r, body - .14], [r * .8, body - .04], [r * .25, body]], 16);
  for (const z of [.32, body - .12]) prop.rod('metal', '#8c4b28', [0, 0, z], [0, 0, z + .05], r * 1.04, r * 1.04, 16);
  prop.tube('metal', '#b8693a', [[0, 0, body + .1], [0, 0, H - .14], [-L / 2 + .06, 0, H - .06]], .07, .16, 8);
  prop.rod('metal', '#8c4b28', [0, -W / 2 + .05, .5], [0, -r * .6, .5], .03, .03, 8);
};

/** Two pairs of boots left by the door. */
const boots: Builder = (prop, { L, W }) => {
  for (let i = 0; i < 4; i++) {
    const x = (i < 2 ? -1 : 1) * L * .2 + (noise(i, 1) - .5) * .06, y = (i % 2 ? 1 : -1) * W * .22 + (i < 2 ? -.05 : .08);
    const color = i < 2 ? '#4a3020' : '#2f2b28', yaw = (noise(i, 2) - .5) * .5 + (i < 2 ? .1 : -.3);
    prop.box('matte', color, [x + .04, y, .06], [.26, .11, .11], .035, yaw);
    prop.box('matte', color, [x - .04, y, .19], [.12, .11, .22], .035, yaw);
    prop.box('matte', '#1c1714', [x + .04, y, .01], [.28, .12, .02], .006, yaw);
  }
};

/**
 * Corner bathtub in a timber-trimmed deck: square against two walls, with the open
 * corner (+X, +Y) cut on the diagonal.
 */
const cornerTub: Builder = (prop, { L, W, H }) => {
  const hx = L / 2, hy = W / 2, rim = Math.min(.62, H);
  const outline = (inset: number): [number, number][] => [[-hx + inset, -hy + inset], [hx - inset, -hy + inset],
    [hx - inset, inset * .4], [L * .03 - inset * .4, hy - inset], [-hx + inset, hy - inset]];
  prop.slab('paint', '#e7e2d8', outline(0), 0, rim - .06, .02);
  const shape = new THREE.Shape(outline(0).map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(new THREE.Path(outline(.17).map(([x, y]) => new THREE.Vector2(x, y))));
  const lip = new THREE.ExtrudeGeometry(shape, { depth: .06, bevelEnabled: false });
  lip.translate(0, 0, rim - .06);
  prop.add('paint', '#f4f1ea', lip);
  prop.slab('glass', '#b7ccd2', outline(.18), rim - .06, rim - .03, 0);
  prop.rod('metal', '#c9ccd0', [-hx + .09, -hy * .3, rim], [-hx + .09, -hy * .3, rim + .22], .025);
  prop.tube('metal', '#c9ccd0', [[-hx + .09, -hy * .3, rim + .2], [-hx + .2, -hy * .3, rim + .25], [-hx + .32, -hy * .3, rim + .17]], .022, .08, 6);
  for (const side of [-1, 1]) prop.rod('metal', '#8b8f93', [-hx + .09, -hy * .3 + side * .17, rim], [-hx + .09, -hy * .3 + side * .17, rim + .07], .035);
};

/** Square timber stand with a red felt top and an open book. */
const readingStand: Builder = (prop, { L, W, H }) => {
  const top = H - .06;
  prop.box('wood', TIMBER_DARK, [0, 0, .05], [L * .84, W * .84, .1], .015);
  prop.box('wood', TIMBER, [0, 0, top / 2], [L * .62, W * .62, top - .08], .025);
  prop.box('wood', TIMBER_PALE, [0, 0, top - .03], [L, W, .06], .012);
  prop.box('matte', '#8e2a28', [0, 0, top + .004], [L - .12, W - .12, .012], .003);
  for (const side of [-1, 1]) prop.box('matte', '#e9e2cf', [0, side * W * .11, top + .028], [L * .36, W * .21, .022], .008, 0, 0, side * -.08);
};

/** Long red-topped table with open books and a shaded lamp, along whichever side is longer. */
const readingTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.76, H - .2);
  prop.box('wood', TIMBER_DARK, [0, 0, top - .03], [L, W, .06], .012);
  prop.box('matte', '#8e2a28', [0, 0, top + .005], [L - .1, W - .1, .01], .002);
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('wood', TIMBER, [i * (L / 2 - .08), j * (W / 2 - .08), (top - .06) / 2], [.09, .09, top - .06], .015);
  for (const [y, yaw] of [[-W * .24, .2], [W * .08, -.3]] as const) {
    for (const side of [-1, 1]) prop.box('matte', '#e9e2cf', [0, y + side * .11, top + .025], [.3, .2, .02], .006, yaw, 0, side * -.08);
  }
  prop.box('matte', '#2f4a3a', [-.02, W * .3, top + .04], [.24, .17, .06], .008, .4);
  prop.rod('metal', '#a98a4c', [L * .2, W * .42 - .08, top], [L * .2, W * .42 - .08, H - .12], .018);
  prop.lathe('glow', '#ffd28a', [L * .2, W * .42 - .08, H - .14], [[.11, 0], [.06, .12], [0, .14]], 12);
};

/** Loose sheets and books scattered over the footprint; variant only reseeds them. */
const papers: Builder = (prop, { L, W, variant }) => {
  const count = Math.min(28, Math.max(5, Math.round(L * W * 9)));
  const colors = ['#e8e2d2', '#f1ecdf', '#d8cfb8', '#c9bfa6', '#9c3a2e', '#39546e'];
  for (let i = 0; i < count; i++) {
    const book = i % 5 === 0, x = (noise(i, variant, 1) - .5) * (L - .3), y = (noise(i, variant, 2) - .5) * (W - .3);
    prop.box('matte', colors[book ? 4 + i % 2 : i % 4], [x, y, book ? .025 : .006 + (i % 4) * .002],
      book ? [.2, .15, .05] : [.21, .15, .006], .002, noise(i, variant, 3) * Math.PI);
  }
};

/** A library globe on a turned stand. */
const globe: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .36, z = H - r - .03;
  prop.lathe('wood', TIMBER_DARK, [0, 0, 0], [[r * .9, 0], [r * .7, .05], [r * .14, .1], [r * .12, z - r - .02], [r * .3, z - r]], 12);
  const sphere = new THREE.SphereGeometry(r, 16, 12).translate(0, 0, z);
  prop.add('paint', '#3f6d80', sphere);
  for (let i = 0; i < 7; i++) {
    const a = noise(i, 1) * Math.PI * 2, b = (noise(i, 2) - .5) * 2.2, k = r * .97;
    const land = new THREE.IcosahedronGeometry(r * (.22 + noise(i, 3) * .16), 0).scale(1, 1, .5);
    const normal = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b));
    land.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal));
    land.translate(normal.x * k, normal.y * k, z + normal.z * k);
    prop.add('matte', '#b59a5c', land);
  }
  prop.tube('metal', '#a98a4c', [[0, -r - .04, z], [0, 0, z - r - .04], [0, r + .04, z], [0, 0, z + r + .02]], .014, .3, 6, true);
};

/** Low wooden unit with a dark screen set into its top and two small amber items at the front. */
const screenCabinet: Builder = (prop, { L, W, H }) => {
  const top = H - .07;
  prop.box('wood', TIMBER_PALE, [0, 0, top / 2], [L, W, top], .03);
  prop.box('wood', TIMBER, [-L * .06, 0, top + .012], [L * .74, W * .84, .024], .006);
  prop.box('matte', '#15130f', [-L * .1, W * .03, top + .03], [L * .48, W * .6, .02], .004);
  prop.box('metal', '#8a7a52', [-L * .1, W * .03, top + .024], [L * .52, W * .65, .012], .002);
  for (const side of [-1, 1]) prop.box('glow', '#e0952f', [L / 2 - .1, side * W * .09, top + .03], [.14, .11, .06], .01);
};

export const LODGE_BUILDERS: Record<string, Builder> = {
  curvedRug, blockRug, stoneChimney, planter, kitchenIsland, longTable, woodChest, antlerMount, trophyPlinth, jukebox, cueRack,
  copperTank, boots, cornerTub, readingStand, readingTable, papers, globe, screenCabinet,
};
