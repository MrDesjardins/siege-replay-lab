/**
 * Coast guard operations models: the briefing and chart tables, radar and control consoles,
 * the model ship, projector table, renovation timber and roof plant. Local frame: +X front,
 * +Y left, +Z up, origin on the floor at the centre of the traced footprint.
 */
import { noise, section, type Builder, type Prop } from '../../props/kit.ts';

const OAK = '#8a5c34', OAK_DARK = '#4a2e1a', PAPER = '#e8e1c9', SEA = '#7fa9b8', LAND = '#b9a46f', INK = '#2c3b4a',
  RED = '#b4362b', STEEL = '#8d969c', DARK = '#22262a', BLACK = '#141517', SCREEN = '#3fe0a0', BLUE_GLOW = '#6fc4ff',
  GREY = '#a7acaa';

/** A paper chart with coast, grid and marker pins, lying at height z. */
function chart(prop: Prop, x: number, y: number, z: number, sx: number, sy: number) {
  prop.box('matte', PAPER, [x, y, z + .006], [sx, sy, .012], .003);
  prop.box('matte', SEA, [x, y, z + .014], [sx * .9, sy * .9, .006], .002);
  const coast = (cx: number, cy: number, rx: number, ry: number, seed: number) => {
    const outline: [number, number][] = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, r = .7 + noise(seed, i) * .45;
      outline.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
    }
    prop.slab('matte', LAND, outline, z + .012, z + .022, .002);
  };
  coast(x - sx * .22, y + sy * .2, sx * .19, sy * .19, 3);
  coast(x + sx * .2, y - sy * .18, sx * .2, sy * .2, 7);
  for (let i = 1; i < 6; i++) prop.box('matte', INK, [x - sx * .45 + i * sx * .15, y, z + .024], [.008, sy * .9, .002], 0);
  for (let i = 1; i < 4; i++) prop.box('matte', INK, [x, y - sy * .45 + i * sy * .225, z + .024], [sx * .9, .008, .002], 0);
  for (let i = 0; i < 7; i++) {
    const px = x + (noise(i, 11) - .5) * sx * .75, py = y + (noise(i, 12) - .5) * sy * .75;
    prop.lathe('paint', i % 3 ? RED : '#e2b431', [px, py, z + .02], [[0, 0], [.01, .02], [.035, .05], [.022, .075], [0, .08]], 8);
  }
}

function mug(prop: Prop, x: number, y: number, z: number, color: string) {
  prop.lathe('paint', color, [x, y, z], [[0, 0], [.04, 0], [.045, .1], [.035, .1], [.032, .02], [0, .02]], 10);
}

/** The round briefing table of the coast guard meeting room: a sector chart and tucked chairs. */
export const briefingTable: Builder = (prop, { L, W, H }) => {
  const outer = Math.min(L, W) / 2, r = outer - .24;
  prop.lathe('wood', OAK_DARK, [0, 0, 0], [[0, 0], [r * .55, 0], [r * .5, .07], [r * .16, .12], [r * .14, H - .1], [0, H - .1]], 24);
  prop.lathe('wood', OAK, [0, 0, H - .1], [[0, 0], [r * .96, 0], [r, .03], [r, .08], [r * .97, .1], [0, .1]], 40);
  prop.lathe('matte', '#2f4f46', [0, 0, H], [[0, 0], [r * .82, 0], [r * .82, .008], [0, .01]], 36);
  chart(prop, -r * .04, 0, H + .006, r * 1.05, r * 1.0);
  for (const [x, y, c] of [[r * .62, r * .28, '#e8e4d8'], [-r * .6, -r * .42, '#2b5d86'], [-r * .2, r * .7, '#e8e4d8']] as const) mug(prop, x, y, H + .012, c);
  prop.box('matte', PAPER, [r * .2, -r * .68, H + .018], [.3, .21, .012], .003, .4);
  prop.box('rubber', BLACK, [-r * .72, r * .2, H + .04], [.1, .2, .06], .02, -.3);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .3, c = Math.cos(a), s = Math.sin(a);
    const d = outer - .2;
    prop.box('matte', '#27343f', [c * d, s * d, .47], [.3, .38, .06], .022, a);
    prop.box('matte', '#27343f', [c * (d + .15), s * (d + .15), .72], [.06, .38, .42], .025, a);
    prop.rod('metal', DARK, [c * d, s * d, 0], [c * d, s * d, .45], .028, .028, 8);
  }
};

/** The map room table: a large sea chart, rolled charts, dividers and a lamp. Long axis is W. */
export const chartTable: Builder = (prop, { L, W, H }) => {
  for (const x of [-L / 2 + .12, L / 2 - .12]) for (const y of [-W / 2 + .12, W / 2 - .12]) {
    prop.box('wood', OAK_DARK, [x, y, (H - .12) / 2], [.11, .11, H - .12], .022);
  }
  prop.box('wood', OAK_DARK, [0, 0, H - .18], [L - .16, W - .16, .14], .016);
  prop.box('wood', OAK, [0, 0, H - .07], [L, W, .09], .025);
  chart(prop, 0, W * .04, H - .03, L * .82, W * .72);
  for (let i = 0; i < 4; i++) {
    const y = -W / 2 + .2 + i * .09;
    prop.rod('matte', i % 2 ? PAPER : '#cfd6cf', [-L * .34, y, H + .012], [L * .2 + noise(i, 2) * .2, y + .02, H + .012], .04, .04, 10);
  }
  prop.box('metal', '#b99248', [L * .3, -W * .34, H + .006], [.06, .5, .012], .003, .7);
  prop.rod('metal', '#b99248', [-L * .12, W * .3, H + .04], [L * .14, W * .34, H + .006], .012, .012, 6);
  prop.rod('metal', '#b99248', [-L * .12, W * .3, H + .04], [L * .16, W * .24, H + .006], .012, .012, 6);
  prop.lathe('metal', DARK, [-L * .32, W * .4, H - .025], [[0, 0], [.1, 0], [.09, .03], [.02, .05], [0, .05]], 14);
  prop.tube('metal', DARK, [[-L * .32, W * .4, H], [-L * .32, W * .4, H + .28], [-L * .16, W * .34, H + .36]], .018, .08, 6);
  prop.lathe('paint', '#2f5a45', [-L * .14, W * .33, H + .28], [[.11, 0], [.075, .08], [.02, .11], [0, .11]], 14);
};

/** A round radar scope: bezel, lit dish, range rings and the sweep line. */
function scope(prop: Prop, x: number, y: number, z: number, r: number, sweep: number) {
  prop.lathe('metal', BLACK, [x, y, z], [[0, 0], [r * 1.18, 0], [r * 1.14, .05], [r, .065], [r * .98, .045], [0, .045]], 28);
  prop.lathe('matte', '#0f3d2c', [x, y, z + .046], [[0, 0], [r * .97, 0], [r * .97, .004], [0, .006]], 28);
  for (const k of [.34, .64, .94]) {
    const ring: [number, number, number][] = Array.from({ length: 24 }, (_, i) => [x + Math.cos(i / 24 * Math.PI * 2) * r * k, y + Math.sin(i / 24 * Math.PI * 2) * r * k, z + .055]);
    prop.tube('glow', SCREEN, ring, .006, .02, 3, true);
  }
  prop.box('glow', '#b6ffd8', [x + Math.cos(sweep) * r * .46, y + Math.sin(sweep) * r * .46, z + .058], [r * .92, .018, .006], .002, sweep);
  for (let i = 0; i < 5; i++) {
    const a = sweep - .2 - i * .45, d = r * (.25 + noise(i, sweep) * .65);
    prop.box('glow', '#d9ffe9', [x + Math.cos(a) * d, y + Math.sin(a) * d, z + .058], [.035, .035, .006], .002);
  }
}

/** The radar room's island: two back-to-back operator desks with round scopes and a raised middle bank. */
export const radarConsole: Builder = (prop, { L, W, H }) => {
  const desk = Math.min(.9, H * .62);
  prop.box('metal', '#3a4247', [0, 0, (desk - .1) / 2], [L - .5, W - .18, desk - .1], .05);
  prop.box('matte', BLACK, [0, 0, .05], [L - .42, W - .1, .1], .02);
  prop.box('metal', '#59646b', [0, 0, desk - .05], [L, W, .1], .03);
  prop.box('metal', '#3a4247', [0, 0, desk + (H - desk) * .45], [.34, W - .5, (H - desk) * .9], .05);
  const radius = Math.min(L * .17, W * .14);
  for (const x of [-1, 1]) {
    scope(prop, x * L * .3, -W * .24, desk, radius, x > 0 ? .9 : 3.6);
    scope(prop, x * L * .3, W * .24, desk, radius, x > 0 ? 2.4 : 5.2);
    for (let i = 0; i < 9; i++) prop.box('glow', i % 4 ? '#f2b84b' : RED, [x * L * .4, -.28 + i * .07, desk + .012], [.035, .035, .014], .006);
    prop.box('matte', BLACK, [x * L * .22, 0, desk + .012], [.16, .42, .02], .006);
    for (let y = -W / 2 + .55; y < W / 2 - .5; y += .42) {
      prop.box('glow', y > 0 ? BLUE_GLOW : SCREEN, [x * .176, y, desk + (H - desk) * .5], [.012, .3, (H - desk) * .5], .004);
    }
    for (let y = -W / 2 + .25; y < W / 2 - .2; y += .3) prop.box('matte', BLACK, [x * (L / 2 - .245), y, desk * .45], [.012, .22, .3], .004);
  }
};

/** A run of control consoles: sloped desk, a row of screens facing +X, keyboards and lamps. Long axis is W. */
export const consoleBank: Builder = (prop, { L, W, H }) => {
  const desk = Math.min(.82, H * .62), bays = Math.max(1, Math.round(W / .8)), step = W / bays;
  prop.box('matte', BLACK, [-L * .08, 0, .05], [L * .76, W, .1], .016);
  prop.box('metal', '#4a555c', [-L * .1, 0, desk / 2], [L * .72, W, desk - .1], .04);
  prop.box('metal', GREY, [0, 0, desk - .03], [L, W, .07], .022);
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * step;
    prop.box('metal', DARK, [-L * .26, y, desk + (H - desk) * .5], [.09, step - .06, H - desk - .02], .025, 0, -.16);
    prop.box('glow', i % 3 === 1 ? SCREEN : BLUE_GLOW, [-L * .26 + .052, y, desk + (H - desk) * .52], [.012, step - .18, (H - desk) * .62], .004, 0, -.16);
    prop.box('matte', BLACK, [L * .18, y, desk + .016], [L * .22, step * .55, .025], .008);
    for (let k = 0; k < 4; k++) prop.box('glow', k % 3 ? '#f2b84b' : RED, [L * .36, y - .12 + k * .08, desk + .012], [.035, .035, .016], .006);
    prop.box('matte', '#2f383e', [L * .262, y, desk * .5], [.012, step - .14, desk * .55], .004);
  }
};

/** A wall of security monitors over a narrow shelf. Screens face +X, long axis is W. */
export const monitorWall: Builder = (prop, { L, W, H }) => {
  const bays = Math.max(2, Math.floor(W / .62)), step = W / bays;
  prop.box('metal', DARK, [-L * .25, 0, H / 2], [L * .5, W, H], .025);
  prop.box('metal', GREY, [L * .2, 0, .72], [L * .6, W, .06], .018);
  prop.box('metal', '#3a4247', [0, 0, .34], [L * .7, W - .08, .68], .03);
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * step;
    for (const [k, z] of [[0, H * .66], [1, H * .86]] as const) {
      prop.box('matte', BLACK, [.015, y, z], [.04, step - .05, H * .18], .01);
      prop.box('glow', (i + k) % 3 ? '#7db8d8' : SCREEN, [.04, y, z], [.008, step - .12, H * .14], .002);
    }
    prop.box('matte', BLACK, [L * .24, y, .76], [L * .28, step * .6, .025], .006);
  }
};

/** A scale model of a coast guard cutter in a glazed case on a plinth. Bow toward +X. */
export const shipModel: Builder = (prop, { L, W, H }) => {
  const table = Math.min(.82, H - .42);
  for (const x of [-L / 2 + .12, L / 2 - .12]) for (const y of [-W / 2 + .1, W / 2 - .1]) {
    prop.box('wood', OAK_DARK, [x, y, (table - .1) / 2], [.09, .09, table - .1], .02);
  }
  prop.box('wood', OAK_DARK, [0, 0, table - .07], [L, W, .14], .025);
  prop.box('matte', '#24485c', [0, 0, table + .006], [L - .14, W - .14, .012], .003);
  const length = L * .82, beam = Math.min(W * .36, .34), keel = table + .08;
  const hull = (z0: number, z1: number, color: string, grow: number) => {
    const rings = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, half = beam / 2 * grow * (t < .7 ? .72 + .4 * Math.sin(t / .7 * Math.PI / 2) * .7 : Math.max(.06, 1 - Math.pow((t - .7) / .3, 1.6)));
      rings.push(section(-length / 2 + t * length, half, z0, z1 + Math.pow(Math.max(0, t - .65), 2) * .35, .35));
    }
    prop.loft('paint', color, rings);
  };
  hull(keel, keel + .06, RED, .86);
  hull(keel + .06, keel + .15, '#dfe3e4', 1);
  const deck = keel + .15;
  for (const x of [-length * .22, length * .2]) prop.box('wood', OAK_DARK, [x, 0, table + .05], [.06, beam * .7, .09], .012);
  prop.box('paint', '#f1f2ee', [-length * .02, 0, deck + .05], [length * .3, beam * .62, .1], .016);
  prop.box('paint', '#f1f2ee', [length * .03, 0, deck + .135], [length * .16, beam * .5, .08], .014);
  prop.box('glass', '#4f86a8', [length * .115, 0, deck + .145], [.012, beam * .46, .035], .003);
  prop.box('paint', '#d9621f', [-length * .02, 0, deck + .02], [length * .34, beam * .64, .02], .004);
  prop.lathe('paint', RED, [-length * .1, 0, deck + .1], [[0, 0], [.055, 0], [.048, .11], [0, .11]], 10);
  prop.rod('metal', STEEL, [length * .02, 0, deck + .17], [length * .02, 0, H - .06], .012, .006, 6);
  prop.rod('metal', STEEL, [length * .02, -beam * .28, H - .14], [length * .02, beam * .28, H - .14], .007, .007, 5);
  prop.rod('metal', DARK, [length * .24, 0, deck + .05], [length * .36, 0, deck + .07], .014, .014, 6);
  prop.lathe('paint', GREY, [length * .24, 0, deck], [[0, 0], [.045, 0], [.035, .06], [0, .065]], 10);
  // Brass case frame: posts and top rails only, so the model stays visible.
  const x = L / 2 - .03, y = W / 2 - .03;
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) prop.rod('metal', '#b99248', [i * x, j * y, table], [i * x, j * y, H], .012, .012, 6);
    prop.rod('metal', '#b99248', [i * x, -y, H], [i * x, y, H], .012, .012, 6);
    prop.rod('metal', '#b99248', [-x, i * y, H], [x, i * y, H], .012, .012, 6);
  }
  prop.box('paint', '#c8a95c', [0, -W / 2 - .004, table - .05], [.34, .012, .07], .003);
};

/** A floor globe in a wooden cradle. */
export const floorGlobe: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .38, z = H - r - .04;
  prop.lathe('wood', OAK_DARK, [0, 0, 0], [[0, 0], [r * .9, 0], [r * .8, .06], [.06, .1], [.05, z - r - .04], [0, z - r - .04]], 16);
  prop.lathe('paint', '#3f7f96', [0, 0, z - r], Array.from({ length: 13 }, (_, i) => {
    const a = -Math.PI / 2 + i / 12 * Math.PI;
    return [Math.cos(a) * r, r + Math.sin(a) * r] as [number, number];
  }), 20);
  for (let i = 0; i < 9; i++) {
    const a = noise(i, 1) * Math.PI * 2, e = (noise(i, 2) - .35) * 1.6;
    prop.box('matte', LAND, [Math.cos(a) * Math.cos(e) * r, Math.sin(a) * Math.cos(e) * r, z + Math.sin(e) * r], [r * .3, r * .42, .03], .012, a, -e + Math.PI / 2);
  }
  const ring: [number, number, number][] = Array.from({ length: 20 }, (_, i) => [Math.cos(i / 20 * Math.PI * 2) * r * 1.16, 0, z + Math.sin(i / 20 * Math.PI * 2) * r * 1.16]);
  prop.tube('metal', '#b99248', ring, .016, .06, 5, true);
};

/** The projector room table: projector throwing toward +X, a laptop, papers and cables. */
export const projectorTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.76, H - .24);
  for (const x of [-L / 2 + .1, L / 2 - .1]) for (const y of [-W / 2 + .1, W / 2 - .1]) {
    prop.box('metal', DARK, [x, y, (top - .06) / 2], [.07, .07, top - .06], .014);
  }
  prop.box('wood', OAK, [0, 0, top - .03], [L, W, .07], .022);
  prop.box('paint', '#e3e5e2', [L * .1, 0, top + .09], [.42, .36, .15], .04);
  prop.rod('metal', BLACK, [L * .1 + .2, .07, top + .09], [L * .1 + .3, .07, top + .09], .065, .065, 16);
  prop.rod('glow', '#dff2ff', [L * .1 + .3, .07, top + .09], [L * .1 + .31, .07, top + .09], .045, .045, 16);
  for (let i = 0; i < 5; i++) prop.box('matte', BLACK, [L * .1 - .1 + i * .045, -.11, top + .168], [.02, .1, .008], .002);
  prop.box('matte', DARK, [-L * .26, W * .14, top + .016], [.28, .36, .025], .006);
  prop.box('glow', BLUE_GLOW, [-L * .26 + .15, W * .14, top + .13], [.02, .34, .2], .006, 0, .25);
  for (let i = 0; i < 4; i++) {
    prop.box('matte', PAPER, [(noise(i, 4) - .5) * L * .6, -W * .3 + i * .05, top + .008 + i * .002], [.3, .21, .006], .001, noise(i, 5) - .5);
  }
  prop.tube('rubber', BLACK, [[L * .1 - .2, .05, top + .02], [-L * .1, W * .3, top + .02], [-L * .26, W * .2, top + .02]], .009, .08, 5);
  mug(prop, -L * .1, -W * .12, top, RED);
};

/** A pull-down projection screen on the wall, lit by the projector. Long axis is W. */
export const projectionScreen: Builder = (prop, { L, W, H }) => {
  const tall = 1.1, z = H;
  prop.box('metal', DARK, [0, 0, z + tall / 2 + .05], [L, W, .11], .025);
  prop.box('paint', '#f2f1ea', [-L * .25, 0, z], [L * .4, W - .1, tall], .006);
  prop.box('glow', '#c6dcea', [L * .02, 0, z + .02], [L * .12, W - .5, tall - .3], .004);
  prop.box('matte', INK, [L * .1, -W * .14, z + .1], [L * .08, W * .28, .36], .003);
  for (let i = 0; i < 4; i++) prop.box('matte', INK, [L * .1, W * .2, z + .28 - i * .14], [L * .08, W * .26, .035], .002);
};

/** A lifebuoy on the wall. +X faces out. */
export const lifeRing: Builder = (prop, { L, W, H }) => {
  const r = Math.min(.36, W / 2 - .06), x = -L / 2 + .07;
  for (let k = 0; k < 4; k++) {
    const arc: [number, number, number][] = Array.from({ length: 7 }, (_, i) => {
      const a = (k + i / 6) * Math.PI / 2 + Math.PI / 4;
      return [x, Math.cos(a) * r, H + Math.sin(a) * r];
    });
    prop.tube('paint', k % 2 ? '#f1eee6' : '#d9481f', arc, .065, .05, 8);
  }
};

/** Printer corner: a plotter with its roll, a desktop printer and paper on a long bench. Long axis is W. */
export const printStation: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.76, H - .25);
  for (const y of [-W / 2 + .08, W / 2 - .08]) prop.box('metal', DARK, [0, y, (top - .05) / 2], [L - .1, .07, top - .05], .012);
  prop.box('wood', '#b9a58a', [0, 0, top - .03], [L, W, .06], .016);
  prop.box('paint', '#d8dad6', [0, -W * .22, top + .13], [L * .82, W * .4, .24], .06);
  prop.rod('matte', PAPER, [-L * .12, -W * .4, top + .28], [-L * .12, -W * .04, top + .28], .06, .06, 12);
  prop.box('matte', PAPER, [L * .24, -W * .22, top + .24], [L * .4, W * .32, .012], .003, 0, .16);
  prop.box('matte', BLACK, [L * .415, -W * .22, top + .1], [.012, W * .34, .05], .003);
  prop.box('paint', '#35393d', [0, W * .25, top + .11], [L * .7, W * .24, .2], .05);
  prop.box('matte', PAPER, [L * .18, W * .25, top + .215], [L * .36, W * .17, .012], .002);
  prop.box('glow', SCREEN, [L * .352, W * .32, top + .13], [.01, .09, .04], .002);
  for (let i = 0; i < 3; i++) prop.box('matte', PAPER, [0, W * .44, top + .015 + i * .03], [L * .6, W * .09, .026], .003);
};

/** A slim tripod carrying a whip antenna and a handset box. */
export const antennaStand: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .46;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + .5;
    prop.rod('metal', DARK, [Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, H * .42], .025, .02, 6);
  }
  prop.rod('metal', STEEL, [0, 0, H * .4], [0, 0, H], .022, .008, 8);
  prop.box('paint', '#3c4a36', [0, 0, H * .55], [.22, .3, .2], .035);
  prop.box('glow', SCREEN, [.112, .04, H * .57], [.008, .12, .05], .002);
  for (const z of [H * .82, H * .92]) prop.rod('metal', STEEL, [0, -r * .7, z], [0, r * .7, z], .01, .01, 5);
};

/** Renovation stores: stacked boards on bearers, scaffold poles and a stepladder laid on top. Long axis is X. */
export const lumberStack: Builder = (prop, { L, W, H }) => {
  const boards = Math.max(3, Math.floor(W / .24));
  for (const x of [-L * .34, 0, L * .34]) prop.box('wood', OAK_DARK, [x, 0, .05], [.1, W * .92, .1], .016);
  const layers = Math.max(2, Math.floor((H - .3) / .09));
  for (let k = 0; k < layers; k++) for (let i = 0; i < boards - (k === layers - 1 ? 2 : 0); i++) {
    prop.box('wood', (i + k) % 2 ? '#c79a62' : '#a97c4a', [(noise(i, k) - .5) * .18, -W / 2 + (i + .5) * W / boards, .145 + k * .09], [L * (.86 + noise(k, i) * .1), W / boards - .03, .075], .012);
  }
  const top = .1 + layers * .09;
  for (const y of [W * .14, W * .34]) prop.rod('metal', STEEL, [-L * .46, y, top + .05], [L * .46, y + .04, top + .05], .032, .032, 8);
  for (const y of [-W * .34, -W * .12]) prop.box('metal', '#c4472f', [0, y, H - .04], [L * .8, .05, .06], .012);
  for (let x = -L * .34; x < L * .38; x += .28) prop.box('metal', GREY, [x, -W * .23, H - .04], [.06, W * .22, .03], .008);
};

/** A rooftop air-handling unit with fan cowls on top. Fans are spread along the longer side. */
export const acUnit: Builder = (prop, { L, W, H }) => {
  const along = L >= W, length = along ? L : W, span = along ? W : L;
  const size = (l: number, w: number, h: number): [number, number, number] => along ? [l, w, h] : [w, l, h];
  const at = (d: number, s: number, z: number): [number, number, number] => along ? [d, s, z] : [s, d, z];
  for (const d of [-length * .38, length * .38]) prop.box('metal', DARK, at(d, 0, .07), size(.14, span, .14), .016);
  prop.box('paint', '#cfccc0', at(0, 0, .12 + (H - .26) / 2), size(length, span * .92, H - .26), .05);
  for (let i = 0; i < 7; i++) {
    for (const s of [-1, 1]) prop.box('matte', '#5c6062', at(0, s * (span * .46 + .004), .26 + i * (H - .55) / 7), size(length * .8, .012, .035), .003);
  }
  const fans = Math.max(1, Math.min(3, Math.round(length / Math.max(.6, span * .7))));
  const r = Math.min(span * .34, length / fans * .4);
  for (let i = 0; i < fans; i++) {
    const [x, y] = at(-length / 2 + (i + .5) * length / fans, 0, 0);
    prop.lathe('metal', STEEL, [x, y, H - .14], [[r * 1.12, 0], [r * 1.12, .09], [r, .12], [r * .94, .08], [r * .94, 0]], 20);
    prop.lathe('matte', BLACK, [x, y, H - .139], [[0, 0], [r * .94, 0], [r * .94, .01], [0, .012]], 20);
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2;
      prop.box('metal', '#6f757a', [x + Math.cos(a) * r * .46, y + Math.sin(a) * r * .46, H - .1], [r * .8, r * .26, .016], .004, a, 0, .3);
    }
    for (let k = -2; k <= 2; k++) prop.box('metal', DARK, [x, y + k * r * .36, H - .015], [Math.sqrt(1 - (k / 2.8) ** 2) * r * 1.9, .022, .02], .004);
  }
};

/** A rooftop satellite dish on a post with its feed arm. Faces +X and up. */
export const satDish: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .46;
  prop.box('metal', DARK, [0, 0, .05], [r * 1.2, r * 1.2, .1], .016);
  prop.rod('metal', STEEL, [0, 0, .1], [0, 0, H - r * .7], .07, .06, 10);
  const lean = .6, cos = Math.cos(lean), sin = Math.sin(lean), centre = H - r * .6;
  const point = (rr: number, a: number, depth: number): [number, number, number] => {
    const u = Math.cos(a) * rr, v = Math.sin(a) * rr;
    return [u * cos + depth * sin, v, centre - u * sin + depth * cos];
  };
  for (const [k, color] of [[1, '#e6e6e0'], [.72, '#d7d8d2'], [.42, '#c9cbc6']] as const) {
    const ring = Array.from({ length: 24 }, (_, i) => point(r * k, i / 24 * Math.PI * 2, r * .25 * k * k));
    prop.tube('paint', color, ring, r * .16, .08, 5, true);
  }
  prop.rod('paint', '#c9cbc6', point(0, 0, -.02), point(0, 0, .06), r * .3, r * .3, 16);
  prop.rod('metal', DARK, point(r * .9, 0, r * .22), point(0, 0, r * .75), .02, .02, 6);
  prop.box('matte', BLACK, point(0, 0, r * .75), [.12, .12, .1], .02);
  prop.box('metal', STEEL, [r * .4, r * .4, .11], [.06, .06, .04], .006);
};
