/**
 * Furnishings of the lived-in rooms: divans, tea and banquet tables, the kitchen hearth,
 * lanterns, jars and drums. Local frame: +X front, +Y left, +Z up, origin on the floor.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type Prop } from '../../props/kit.ts';
import { BRASS, CEDAR, COBALT, COPPER, IVORY, MARBLE, OCHRE, TEAL, TERRA, octagon, tileRing } from './builders-water.ts';

const WALNUT = '#4a2a19', CRIMSON = '#8c2b24', SAFFRON = '#c98a2c', INDIGO = '#2e3f6e', CLAY = '#b0673f',
  CLAY_DARK = '#84452a', BREAD = '#c08a45', IRON = '#2a2a2c';

/** A low Moroccan divan: carved base, thick mattress, bolsters and a row of cushions. */
export const divan: Builder = (prop, { L, W, H, color }) => {
  const cloth = color ?? CRIMSON, seat = Math.min(.34, H * .5);
  prop.box('wood', WALNUT, [0, 0, seat / 2], [L, W, seat], .025);
  const bays = Math.max(2, Math.round(W / .55));
  for (let i = 0; i < bays; i++) prop.box('wood', CEDAR, [L / 2 + .004, -W / 2 + (i + .5) * W / bays, seat * .5],
    [.012, W / bays - .12, seat * .55], .004);
  prop.box('matte', cloth, [.01, 0, seat + .08], [L - .06, W - .06, .16], .06);
  prop.box('matte', cloth, [-L / 2 + .12, 0, seat + .34], [.2, W - .1, .4], .09);
  const cushions = Math.max(2, Math.floor((W - .3) / .5));
  for (let i = 0; i < cushions; i++) prop.box('matte', [SAFFRON, INDIGO, IVORY, TEAL][i % 4]!,
    [-L / 2 + .3, -W / 2 + .35 + i * (W - .7) / Math.max(1, cushions - 1), seat + .34], [.14, .38, .36], .065, (noise(i) - .5) * .35, -.22);
  for (const side of [-1, 1]) prop.rod('matte', SAFFRON, [-L / 2 + .2, side * (W / 2 - .14), seat + .26], [L / 2 - .12, side * (W / 2 - .14), seat + .26], .11, .11, 14);
  prop.box('matte', IVORY, [L * .12, 0, seat + .166], [L * .5, W * .22, .012], .004);
  prop.box('matte', TEAL, [L * .12, 0, seat + .174], [L * .5, W * .08, .006], .002);
};

function teapot(prop: Prop, x: number, y: number, z: number) {
  prop.lathe('metal', '#cfd2d4', [x, y, z], [[0, .002], [.06, .002], [.04, .025], [.095, .09], [.07, .16], [.03, .19], [.045, .21], [.008, .27], [0, .27]], 14);
  prop.tube('metal', '#cfd2d4', [[x + .07, y, z + .08], [x + .14, y, z + .12], [x + .17, y, z + .2]], .014, .05, 6);
  prop.tube('metal', '#cfd2d4', [[x - .06, y, z + .15], [x - .15, y, z + .14], [x - .08, y, z + .05]], .012, .05, 6);
}

function glasses(prop: Prop, x: number, y: number, z: number, radius: number, count = 6) {
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    prop.instance('fortress-glass', () => new THREE.CylinderGeometry(.028, .02, .08, 10).rotateX(Math.PI / 2), 'glass',
      ['#c96a3a', '#5f8f6a', '#c9a43a'][i % 3]!, matrix(x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + .04));
  }
}

function pouf(prop: Prop, x: number, y: number, color: string, r = .25) {
  prop.lathe('matte', color, [x, y, 0], [[0, .002], [r * .8, .002], [r, .08], [r, .2], [r * .82, .29], [0, .32]], 16);
  prop.lathe('matte', SAFFRON, [x, y, .3], [[0, .02], [r * .28, .012], [r * .3, .022]], 12);
}

/** An octagonal inlaid tea table with a chased brass tray, pot and glasses, ringed by poufs. */
export const teaTable: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2, tr = Math.max(.3, r * .55), top = Math.min(.42, H - .28);
  prop.slab('wood', WALNUT, octagon(0, 0, tr * .72), 0, top - .06, .02);
  prop.slab('wood', CEDAR, octagon(0, 0, tr), top - .06, top, .016);
  tileRing(prop, octagon(0, 0, tr * .86), top + .006, .07, [IVORY, TEAL]);
  prop.lathe('metal', BRASS, [0, 0, top], [[0, .012], [tr * .72, .012], [tr * .78, .035], [tr * .7, .028], [0, .022]], 24);
  teapot(prop, -tr * .18, 0, top + .024);
  glasses(prop, tr * .12, 0, top + .026, tr * .38);
  if (r > .65) for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + .7;
    pouf(prop, Math.cos(a) * (r - .25), Math.sin(a) * (r - .25), [CRIMSON, INDIGO, TEAL][i]!);
  }
};

function tagine(prop: Prop, x: number, y: number, z: number, glaze: string) {
  prop.lathe('paint', CLAY, [x, y, z], [[0, .002], [.15, .002], [.2, .05], [.19, .06], [0, .05]], 16);
  prop.lathe('paint', glaze, [x, y, z + .05], [[0, 0], [.17, 0], [.13, .06], [.06, .16], [.03, .19], [.045, .22], [0, .23]], 16);
}

/** A long low dining table set with tagines, bread and tea, with floor cushions along both sides. */
export const banquetTable: Builder = (prop, { L, W, H }) => {
  const depth = Math.min(1, L - .7), top = Math.min(.42, H - .25);
  for (const y of [-W / 2 + .4, W / 2 - .4]) prop.slab('wood', WALNUT, octagon(0, y, depth * .28, .24), 0, top - .06, .02);
  prop.box('wood', CEDAR, [0, 0, top - .03], [depth, W - .2, .06], .022);
  prop.box('matte', CRIMSON, [0, 0, top + .004], [depth * .42, W - .16, .008], .002);
  for (const x of [-depth * .2, depth * .2]) prop.box('matte', SAFFRON, [x, 0, top + .008], [.035, W - .16, .006], .002);
  const count = Math.max(2, Math.floor((W - .5) / .75));
  for (let i = 0; i < count; i++) {
    const y = -W / 2 + .5 + i * (W - 1) / Math.max(1, count - 1);
    tagine(prop, 0, y, top + .012, [TERRA, TEAL, COBALT][i % 3]!);
    for (const side of [-1, 1]) {
      const x = side * (depth / 2 - .16);
      prop.instance('fortress-plate', () => new THREE.CylinderGeometry(.12, .1, .016, 16).rotateX(Math.PI / 2), 'paint', IVORY,
        matrix(x, y + .26, top + .016));
      prop.lathe('matte', BREAD, [x, y + .26, top + .024], [[0, 0], [.08, 0], [.07, .03], [0, .045]], 12);
    }
  }
  teapot(prop, 0, 0, top + .012);
  glasses(prop, 0, 0, top + .012, .2);
  const seats = Math.max(2, Math.floor(W / .66));
  for (let i = 0; i < seats; i++) {
    const y = -W / 2 + (i + .5) * W / seats;
    for (const side of [-1, 1]) {
      const x = side * (L / 2 - .24);
      prop.box('matte', [INDIGO, CRIMSON, TEAL][(i + (side > 0 ? 1 : 0)) % 3]!, [x, y, .09], [.46, W / seats - .1, .16], .07);
      prop.box('matte', SAFFRON, [x, y, .175], [.2, .2, .012], .004, Math.PI / 4);
    }
  }
};

/** A trestle mess table with a bench on each side, tin plates, cups and a stew pot. */
export const messTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.76, H), depth = Math.min(.8, L - .7);
  for (const y of [-W / 2 + .22, W / 2 - .22]) {
    for (const x of [-depth * .3, depth * .3]) prop.box('wood', WALNUT, [x, y, (top - .06) / 2], [.08, .08, top - .06], .014);
    prop.box('wood', WALNUT, [0, y, .2], [depth * .7, .06, .08], .012);
  }
  for (let i = 0; i < 3; i++) prop.box('wood', '#8a5c34', [(i - 1) * depth / 3, 0, top - .03], [depth / 3 - .014, W, .06], .012);
  for (const side of [-1, 1]) {
    const x = side * (L / 2 - .16);
    for (const y of [-W / 2 + .2, W / 2 - .2]) prop.box('wood', WALNUT, [x, y, .2], [.22, .07, .4], .012);
    prop.box('wood', '#7a4e2b', [x, 0, .43], [.28, W, .06], .014);
    const places = Math.max(2, Math.floor(W / .6));
    for (let i = 0; i < places; i++) {
      const y = -W / 2 + (i + .5) * W / places;
      prop.instance('fortress-tin', () => new THREE.CylinderGeometry(.11, .09, .018, 14).rotateX(Math.PI / 2), 'metal', '#b9bfc4',
        matrix(side * depth * .28, y, top + .012));
      prop.lathe('metal', '#8d9398', [side * depth * .24, y + .18, top], [[0, .002], [.035, .002], [.04, .09], [.033, .09], [0, .03]], 10);
    }
  }
  prop.lathe('metal', COPPER, [0, W * .18, top], [[0, .002], [.14, .002], [.18, .08], [.17, .2], [.15, .2], [.14, .05], [0, .05]], 16);
  prop.lathe('paint', CLAY, [0, -W * .2, top], [[0, .002], [.08, .002], [.12, .1], [.05, .2], [.06, .25], [0, .23]], 14);
  prop.box('wood', CEDAR, [0, -.02, top + .012], [.3, .42, .024], .008);
  for (const y of [-.12, .1]) prop.lathe('matte', BREAD, [0, y, top + .024], [[0, 0], [.1, 0], [.085, .035], [0, .055]], 12);
};

/** A tiled cooking range with fire mouths, pots and tagines, and a domed clay bread oven. */
/** A wall rail with two folded towels. H is the rail height. */
export const towelRail: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .09;
  for (const side of [-1, 1]) prop.rod('metal', BRASS, [-L / 2, side * W * .46, H], [x, side * W * .46, H], .018);
  prop.rod('metal', BRASS, [x, -W * .46, H], [x, W * .46, H], .016);
  [[-.22, IVORY], [.22, TEAL]].forEach(([at, cloth]) => {
    const y = (at as number) * W;
    prop.box('matte', cloth as string, [x + .022, y, H - .26], [.025, W * .3, .54], .01);
    prop.box('matte', OCHRE, [x + .037, y, H - .42], [.006, W * .3, .045], .002);
  });
};

/** A kitchen work block: a thick end-grain top on square legs with bread, a bowl and a knife. */
export const workBlock: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.86, H);
  prop.box('wood', CEDAR, [0, 0, top - .08], [L, W, .16], .02);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) prop.box('wood', WALNUT, [sx * (L / 2 - .09), sy * (W / 2 - .09), (top - .16) / 2], [.11, .11, top - .16], .012);
  prop.box('wood', WALNUT, [0, 0, .24], [L - .18, W - .18, .04], .01);
  prop.lathe('matte', BREAD, [-L * .2, -W * .18, top], [[0, .002], [.14, .002], [.12, .07], [0, .09]], 14);
  prop.lathe('matte', CLAY, [L * .18, W * .16, top], [[0, .002], [.1, .002], [.18, .1], [.16, .1], [.09, .02], [0, .02]], 16);
  prop.box('metal', '#b9bec2', [L * .12, -W * .22, top + .008], [.04, .24, .008], .002, .5);
  prop.box('wood', WALNUT, [L * .2, -W * .35, top + .012], [.045, .11, .02], .006, .5);
};

export const hearth: Builder = (prop, { L, W, H }) => {
  // A deep range is worked from both long sides and takes two rows of pots.
  const rows = L > 1.4 ? [-L * .24, L * .24] : [0];
  const top = Math.min(.86, H - .3), oven = Math.min(L, W * .36), range = W - oven - .08, ry = -W / 2 + range / 2;
  prop.box('matte', TERRA, [-.02, ry, (top - .08) / 2], [L - .06, range, top - .08], .025);
  prop.box('matte', '#5a4a3e', [0, ry, top - .04], [L, range, .08], .02);
  const tiles = Math.max(3, Math.floor(range / .2));
  for (let i = 0; i < tiles; i++) prop.instance('fortress-range', () => new THREE.BoxGeometry(.016, .17, .17), 'paint',
    [TEAL, IVORY, COBALT, IVORY][i % 4]!, matrix(L / 2 - .045, ry - range / 2 + (i + .5) * range / tiles, top - .2));
  prop.slab('metal', COPPER, [[-L / 2, ry - range / 2], [L / 2, ry - range / 2], [L / 2, ry - range / 2 + .05], [-L / 2, ry - range / 2 + .05]], top, top + .03, .006);
  const fires = Math.max(2, Math.floor(range / .7));
  for (let i = 0; i < fires; i++) {
    const y = ry - range / 2 + (i + .5) * range / fires;
    prop.box('matte', '#1b120d', [L / 2 - .03, y, .28], [.03, .34, .3], .01);
    prop.box('glow', '#ff8a2a', [L / 2 - .012, y, .2], [.01, .24, .1], .004);
    rows.forEach((x, row) => {
      prop.lathe('metal', IRON, [x, y, top], [[.16, 0], [.26, .012], [.2, .03]], 16);
      if ((i + row) % 2) prop.lathe('matte', TERRA, [x, y, top + .025], [[0, .002], [.24, .002], [.25, .06], [.2, .08], [.07, .26], [.08, .3], [0, .31]], 18);
      else {
        prop.lathe('metal', COPPER, [x, y, top + .025], [[0, .002], [.2, .002], [.25, .09], [.24, .22], [.21, .22], [.2, .05], [0, .05]], 18);
        prop.lathe('matte', '#c0701f', [x, y, top + .17], [[0, 0], [.21, 0], [0, .014]], 16);
      }
    });
  }
  const oy = W / 2 - oven / 2, r = oven / 2;
  prop.lathe('matte', CLAY, [0, oy, 0], [[0, .002], [r, .002], [r, .5], [r * .9, .72], [r * .62, .96], [r * .2, 1.08], [0, 1.1]], 20);
  prop.box('matte', CLAY_DARK, [r - .04, oy, .46], [.1, r * .85, .42], .03);
  prop.box('matte', '#180f0a', [r + .015, oy, .44], [.02, r * .65, .3], .006);
  prop.box('glow', '#ff7a1c', [r + .028, oy, .34], [.01, r * .5, .09], .004);
  prop.lathe('matte', CLAY_DARK, [0, oy, 1.08], [[.1, 0], [.08, .14], [.06, .14]], 12);
};

/** A pierced brass floor lantern with a warm core. */
export const brassLantern: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2, h = H;
  prop.slab('metal', BRASS, octagon(0, 0, r * .8), 0, h * .08, .008);
  prop.lathe('metal', BRASS, [0, 0, h * .08], [[r * .3, 0], [r * .2, h * .1], [r * .75, h * .14]], 8);
  prop.lathe('glow', '#ffc46a', [0, 0, h * .24], [[0, 0], [r * .55, 0], [r * .7, h * .2], [r * .55, h * .4], [0, h * .42]], 8);
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    prop.tube('metal', '#8a6a28', [[c * r * .62, s * r * .62, h * .22], [c * r * .82, s * r * .82, h * .44], [c * r * .6, s * r * .6, h * .66]], .012, .1, 5);
  }
  prop.lathe('metal', BRASS, [0, 0, h * .65], [[r * .8, 0], [r * .5, h * .1], [r * .18, h * .2], [r * .08, h * .24], [r * .14, h * .28], [0, h * .34]], 8);
};

/** A cluster of glazed and earthen storage jars. */
export const jarCluster: Builder = (prop, { L, W, H }) => {
  const nx = Math.max(1, Math.round(L / .62)), ny = Math.max(1, Math.round(W / .62));
  const cell = Math.min(L / nx, W / ny);
  let n = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++, n++) {
    // Gaps, mixed sizes and a small drift, so stored jars do not read as a grid.
    if (nx * ny > 3 && (i + 2 * j) % 4 === 3) continue;
    const r = cell / 2 * (.68 + noise(i, j, 3) * .24), drift = (cell / 2 - r) * .9;
    const x = -L / 2 + (i + .5) * L / nx + (noise(i, j, 5) - .5) * drift, y = -W / 2 + (j + .5) * W / ny + (noise(i, j, 9) - .5) * drift;
    const h = H * (.62 + noise(i, j, 7) * .38), color = [CLAY, TEAL, CLAY_DARK, OCHRE, CLAY][(n * 3 + 1) % 5]!;
    prop.lathe('paint', color, [x, y, 0], [[0, .002], [r * .55, .002], [r * .98, h * .34], [r * .85, h * .66], [r * .36, h * .86],
      [r * .34, h * .93], [r * .52, h], [r * .3, h], [0, h * .9]], 16);
    prop.lathe('paint', IVORY, [x, y, h * .5], [[r * .935, 0], [r * .91, h * .05]], 16);
  }
};

/** Goblet drums and a frame drum. */
export const drumSet: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .2;
  const drum = (x: number, y: number, radius: number, h: number, shell: string) => {
    prop.lathe('paint', shell, [x, y, 0], [[0, .002], [radius * .75, .002], [radius * .4, h * .35], [radius * .45, h * .5], [radius, h * .78], [radius, h]], 16);
    prop.lathe('matte', '#e7d7b4', [x, y, h], [[0, .008], [radius * .96, .008], [radius * 1.02, 0]], 16);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2, b = a + Math.PI / 10;
      prop.tube('matte', '#5b3a22', [[x + Math.cos(a) * radius * 1.01, y + Math.sin(a) * radius * 1.01, h - .01],
        [x + Math.cos(b) * radius * .84, y + Math.sin(b) * radius * .84, h * .68]], .008, .02, 4);
    }
  };
  drum(-L * .2, -W * .22, r, Math.min(H, .62), COPPER);
  drum(L * .18, -W * .06, r * .85, Math.min(H, .5), COBALT);
  drum(-L * .12, W * .24, r * 1.1, Math.min(H, .7), '#8a4b2a');
  prop.lathe('wood', CEDAR, [L * .24, W * .28, 0], [[r * .9, .002], [r * 1.15, .002], [r * 1.15, .09], [r * .9, .09]], 24);
  prop.lathe('matte', '#eadcba', [L * .24, W * .28, .08], [[0, .006], [r * .92, 0]], 24);
};

/** A low stone garden planter with clipped shrubs and blossom. */
export const planterBed: Builder = (prop, { L, W, H }) => {
  const h = Math.min(.34, H * .6);
  prop.box('matte', MARBLE, [0, 0, h / 2], [L, W, h], .03);
  prop.box('matte', '#4a3524', [0, 0, h + .004], [L - .12, W - .12, .012], .002);
  tileRing(prop, [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]], h * .55, .1);
  const count = Math.max(2, Math.round(Math.max(L, W) / .28));
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count - .5;
    const x = L >= W ? t * (L - .2) : (noise(i) - .5) * L * .3, y = L >= W ? (noise(i) - .5) * W * .3 : t * (W - .2);
    prop.instance('fortress-shrub', () => new THREE.IcosahedronGeometry(.16, 1), 'matte', ['#3f6b32', '#557f3a', '#35592c'][i % 3]!,
      matrix(x, y, h + .1, noise(i, 2) * 3, 0, 0, [1, 1, Math.min(1.2, (H - h) / .28)]));
    for (let k = 0; k < 3; k++) prop.instance('fortress-bloom', () => new THREE.IcosahedronGeometry(.035, 0), 'paint',
      ['#c94a7a', '#e0a030', '#d8443c'][i % 3]!, matrix(x + (noise(i, k) - .5) * .22, y + (noise(k, i) - .5) * .22, h + .2));
  }
};

