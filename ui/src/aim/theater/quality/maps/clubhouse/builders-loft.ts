/**
 * Second-floor fixtures: construction, cash, bedroom, gym and CCTV rooms.
 * Same frame as every builder: +X front, +Y left, +Z up, metres, floor at 0.
 * Wall items take H as the height of their centre unless a comment says otherwise.
 */
import { noise, type Builder, type Prop } from '../../props/kit.ts';
import { bundle } from './builders-upper.ts';

const DARK = '#1d1f22', ALU = '#aab0b4', STEEL = '#6d7378', PINE = '#c09a62', OAK = '#7a5634';

/** Painted lower wall face that the sheet shows in perspective. Back on the wall; H is its top. */
export const wallBand: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#4f7266', [-L * .2, 0, H / 2], [L * .5, W, H], .006);
  prop.box('paint', '#8aa79a', [-L * .1, 0, H - .03], [L * .7, W, .05], .008);
  prop.box('paint', '#2f4440', [-L * .1, 0, .06], [L * .7, W, .12], .008);
};

/** Plank on two sawhorses with tins and tools. */
export const trestle: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.78, H - .14);
  for (const s of [-1, 1]) {
    const y = s * (W / 2 - .22);
    prop.box('wood', OAK, [0, y, top - .08], [L * .9, .09, .08], .01);
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      prop.rod('wood', OAK, [i * L * .34, y + j * .03, top - .1], [i * L * .46, y + j * .17, .02], .028);
    }
  }
  for (let i = 0; i < 3; i++) prop.box('wood', i === 1 ? '#cfae78' : PINE, [(i - 1) * L * .32, 0, top - .02], [L * .3, W, .045], .006);
  for (let i = 0; i < 4; i++) {
    const x = (noise(i, 2) - .5) * L * .5, y = -W * .36 + i * W * .2;
    prop.rod('paint', ['#e4e0d2', '#3d5a8a', '#b9452f', '#d8d2c0'][i], [x, y, top], [x, y, top + .1 + .05 * noise(i)], .075);
  }
  prop.box('paint', '#a3342a', [L * .12, W * .34, top + .06], [.22, .34, .12], .02);
  prop.rod('metal', ALU, [-L * .2, W * .1, top + .02], [L * .2, W * .2, top + .02], .014);
};

/** Tripod flood lamp; the lit face looks toward +X. H is the top of the head. */
export const workLight: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) * .46, hub: [number, number, number] = [-.02, 0, H * .42];
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 + Math.PI / 3;
    prop.rod('metal', DARK, hub, [Math.cos(a) * r, Math.sin(a) * r, .02], .018);
  }
  prop.rod('metal', STEEL, hub, [-.02, 0, H - .22], .022);
  prop.box('paint', '#d9a21c', [0, 0, H - .14], [.12, W * .62, .26], .025);
  prop.box('glow', '#fff4d0', [.064, 0, H - .14], [.008, W * .5, .19], .001);
  prop.tube('metal', DARK, [[-.04, -W * .24, H - .04], [-.04, -W * .24, H - .005], [-.04, W * .24, H - .005], [-.04, W * .24, H - .04]], .012);
  prop.tube('rubber', DARK, [[-.02, 0, H * .42], [-r * .7, r * .5, .02], [-r * .2, -r * .7, .015]], .01);
};

function bucket(prop: Prop, x: number, y: number, tall: number, color: string) {
  prop.lathe('paint', color, [x, y, 0], [[0, 0], [.11, 0], [.14, tall], [.125, tall], [.1, .02], [0, .02]], 16);
  prop.lathe('matte', '#cfc8b8', [x, y, tall * .6], [[0, 0], [.118, 0], [0, .001]], 16);
  prop.tube('metal', ALU, [[x, y - .13, tall], [x + .05, y - .08, tall + .09], [x + .05, y + .08, tall + .09], [x, y + .13, tall]], .006);
}

/** A few paint buckets. */
export const buckets: Builder = (prop, { L, W, H }) => {
  const tall = Math.max(.18, H - .1);
  bucket(prop, -L * .18, -W * .2, tall, '#e4e0d2');
  bucket(prop, L * .2, W * .08, tall * .85, '#3d6a9a');
  bucket(prop, -L * .16, W * .28, tall * .7, '#c9c4b6');
};

/** Aluminium ladder leaning on the wall behind it. H is its top. */
export const ladder: Builder = (prop, { L, W, H }) => {
  const half = W / 2 - .03, foot = L / 2 - .04, head = -L / 2 + .04;
  for (const s of [-1, 1]) prop.rod('metal', ALU, [foot, s * half, .02], [head, s * half * .86, H - .02], .024);
  const n = Math.floor(H / .28);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = foot + (head - foot) * t, y = half * (1 - .14 * t);
    prop.rod('metal', '#c4c9cc', [x, -y, H * t], [x, y, H * t], .017);
  }
};

/** Bare stud framing on the wall with boards propped against it. H is the top plate. */
export const studs: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .04, n = Math.max(2, Math.round(W / .42));
  for (let i = 0; i <= n; i++) prop.box('wood', PINE, [x, -W / 2 + .03 + i * (W - .06) / n, H / 2], [.07, .05, H], .006);
  for (const z of [.03, H * .52, H - .03]) prop.box('wood', '#b08a52', [x + .005, 0, z], [.075, W, .055], .006);
  for (let i = 0; i < 3; i++) {
    const y = -W * .3 + i * W * .27;
    prop.rod('wood', i === 1 ? '#d2b27c' : PINE, [L / 2 - .04, y, .02], [x + .06, y + .05, H * (.55 + .12 * i)], .032, .032, 4);
  }
};

/** Stack of sawn timber lying along W. */
export const lumber: Builder = (prop, { L, W, H }) => {
  const course = .065, n = Math.max(3, Math.round(H / course)), wide = .11, across = Math.max(2, Math.floor(L / .13));
  for (let c = 0; c < n; c++) for (let i = 0; i < across; i++) {
    if (c === n - 1 && i > across / 2) continue;
    const len = W * (.82 + .16 * noise(c, i)), y = (noise(i, c) - .5) * (W - len);
    prop.box('wood', noise(c, i + 9) > .5 ? PINE : '#b8915a', [(i - (across - 1) / 2) * (L - wide) / Math.max(1, across - 1), y, c * course + course / 2],
      [wide, len, course - .008], .006);
  }
};

/** Loose debris: offcuts, cans, paper. Flat enough to step over. */
export const debris: Builder = (prop, { L, W, H, variant }) => {
  const colors = [['#9b7b52', '#d8d2c0', '#6a6660', '#8a5a34'], ['#2f4a2a', '#c9d4d2', '#6a4314', '#d8d2c0']][variant % 2];
  const n = Math.max(6, Math.min(22, Math.round(L * W * 16)));
  for (let i = 0; i < n; i++) {
    const x = (noise(i, 1 + variant) - .5) * (L - .2), y = (noise(i, 2 + variant) - .5) * (W - .2), turn = noise(i, 3) * 3;
    if (i % 4 === 3) prop.rod('metal', '#8f9498', [x, y, .03], [x + .08 * Math.cos(turn), y + .08 * Math.sin(turn), .03], .028, .028, 8);
    else prop.box('matte', colors[i % colors.length], [x, y, .012 + Math.min(H - .03, .03) * noise(i, 4)],
      [.07 + .09 * noise(i, 5), .05 + .06 * noise(i, 6), .022], .004, turn);
  }
};

/** Counting table: two note counters, rows of banded notes and a task lamp. H is the lamp top. */
export const countingBench: Builder = (prop, { L, W, H }) => {
  const top = .8;
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('metal', '#3a3f45', [i * (L / 2 - .06), j * (W / 2 - .06), (top - .06) / 2], [.06, .06, top - .06], .008);
  prop.box('wood', PINE, [0, 0, top - .03], [L, W, .06], .012);
  prop.box('wood', OAK, [-L * .1, 0, .24], [L * .7, W - .16, .035], .008);
  for (const s of [-1, 1]) {
    const y = s * W * .24;
    prop.box('paint', '#2c3a44', [-.04, y, top + .09], [.3, .34, .18], .03);
    prop.box('paint', '#161a1e', [-.12, y, top + .21], [.09, .26, .09], .01, 0, -.35);
    prop.box('glow', '#8fe0b0', [.115, y, top + .13], [.006, .13, .045], .001);
    prop.box('matte', '#8fb59a', [.17, y, top + .012], [.08, .2, .022], .002);
  }
  for (let i = 0; i < 24; i++) {
    const y = -W * .46 + (i % 8) * W * .131 + (noise(i, 3) - .5) * .03, x = [-L * .34, L * .3, L * .12][Math.floor(i / 8)];
    if (Math.abs(Math.abs(y) - W * .24) < .24 && i >= 16) continue;
    bundle(prop, x, y, top, .025 + .07 * noise(i, 4), i, Math.PI / 2 + (noise(i, 5) - .5) * .4);
  }
  for (let i = 0; i < 18; i++) bundle(prop, -L * .1 + (i % 2) * .2 - .1, -W * .4 + (i % 9) * W * .1, .258, .05 + .08 * noise(i, 8), i + 1);
  prop.rod('metal', DARK, [-L * .38, W * .46, top], [-L * .38, W * .46, H - .06], .016);
  prop.rod('metal', DARK, [-L * .38, W * .46, H - .06], [-L * .05, W * .4, H - .05], .014);
  prop.box('paint', '#2b4a3a', [-L * .02, W * .39, H - .045], [.17, .12, .07], .02);
  prop.box('glow', '#fff0c8', [-L * .02, W * .39, H - .085], [.11, .07, .008], .001);
};

/** Pallet of banded notes, mostly under a dull dust sheet with a few stacks left on top. */
export const moneyPallet: Builder = (prop, { L, W, H }) => {
  for (const y of [-W / 2 + .07, 0, W / 2 - .07]) prop.box('wood', '#8a6a42', [0, y, .045], [L, .13, .09], .008);
  for (let i = 0; i < 6; i++) prop.box('wood', '#a07c4c', [(i - 2.5) * L / 6.2, 0, .115], [L / 7.2, W, .035], .006);
  const nx = Math.max(3, Math.floor(L / .2)), ny = Math.max(4, Math.floor(W / .12)), base = .133, tall = .09;
  for (let c = 0; c < 2; c++) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (i && j && i < nx - 1 && j < ny - 1) continue;
    bundle(prop, (i - (nx - 1) / 2) * (L - .04) / nx, (j - (ny - 1) / 2) * (W - .04) / ny, base + c * tall, tall - .012, i + j + c);
  }
  const top = H - .08;
  prop.box('matte', '#b4b2a0', [0, 0, (base + 2 * tall + top) / 2], [L - .08, W - .06, top - base - 2 * tall], .07);
  for (const [x, y] of [[-L * .2, -W * .22], [-L * .2, -W * .06], [L * .08, W * .2]]) bundle(prop, x, y, top, .068, Math.round(x * 10 + y * 7) + 9);
  for (const y of [-W * .25, W * .25]) {
    for (const x of [-L / 2 + .03, L / 2 - .03]) prop.box('rubber', '#26282b', [x, y, (top + base) / 2], [.012, .04, top - base - .06], .002);
  }
};

/** Orange perforated cage with sacks and cartons inside. */
export const cashCage: Builder = (prop, { L, W, H }) => {
  const orange = '#c8641e';
  prop.box('paint', '#8a4416', [0, 0, .07], [L, W, .08], .01);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const x = i * (L / 2 - .025), y = j * (W / 2 - .025);
    prop.box('paint', orange, [x, y, H / 2], [.05, .05, H], .006);
    prop.rod('rubber', DARK, [x, y - .03, .03], [x, y + .03, .03], .03);
  }
  for (const z of [H * .48, H - .025]) {
    for (const x of [-L / 2 + .02, L / 2 - .02]) prop.box('paint', orange, [x, 0, z], [.035, W, .05], .004);
    for (const y of [-W / 2 + .02, W / 2 - .02]) prop.box('paint', orange, [0, y, z], [L, .035, .05], .004);
  }
  const ny = Math.max(4, Math.round(W / .16)), nx = Math.max(2, Math.round(L / .16));
  for (let j = 1; j < ny; j++) for (const x of [-L / 2 + .02, L / 2 - .02]) prop.rod('paint', orange, [x, -W / 2 + j * W / ny, .1], [x, -W / 2 + j * W / ny, H - .04], .008, .008, 5);
  for (let i = 1; i < nx; i++) for (const y of [-W / 2 + .02, W / 2 - .02]) prop.rod('paint', orange, [-L / 2 + i * L / nx, y, .1], [-L / 2 + i * L / nx, y, H - .04], .008, .008, 5);
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 - .5) * L * .4, y = -W * .3 + Math.floor(i / 2) * W * .3;
    const tall = .22 + .14 * noise(i, 2);
    prop.box('matte', i % 3 ? '#b7a57c' : '#d8d2c0', [x, y, .11 + tall / 2], [L * .36, W * .24, tall], .07, (noise(i) - .5) * .5);
    for (let k = 0; k < 2; k++) bundle(prop, x + (noise(i, k) - .5) * .12, y + (noise(k, i) - .5) * .2, .11 + tall, .05, i + k, noise(i, k + 4) * 3);
  }
};

/** Unmade bed: mattress, a heaped yellow cover, pillows and a slatted headboard at -X. */
export const messyBed: Builder = (prop, { L, W, H }) => {
  const wood = '#8a6238';
  prop.box('wood', wood, [0, 0, .16], [L, W - .1, .2], .02);
  for (const i of [-1, 1]) for (const j of [-1, 1]) prop.box('wood', '#5a3c22', [i * (L / 2 - .06), j * (W / 2 - .11), .03], [.09, .09, .06], .008);
  prop.box('matte', '#d9d2c2', [.02, 0, .33], [L - .1, W - .18, .16], .06);
  prop.box('matte', '#b88a32', [L * .14, .01, .43], [L * .66, W - .12, .07], .03);
  for (let i = 0; i < 16; i++) {
    const x = L * (-.1 + .5 * noise(i, 1)), y = (noise(i, 2) - .5) * (W - .5), turn = (noise(i, 3) - .5) * 2.4;
    prop.box('matte', ['#c99a3c', '#b07e2c', '#d9b25c', '#9a6c28'][i % 4], [x, y, .47 + .05 * noise(i, 4)],
      [.2 + .3 * noise(i, 5), .12 + .2 * noise(i, 6), .05], .024, turn, (noise(i, 7) - .5) * .5);
  }
  prop.box('matte', '#c99a3c', [L * .2, -W / 2 + .07, .3], [L * .4, .1, .3], .04, .04, 0, -.14);
  prop.box('wood', wood, [-L / 2 + .05, 0, H / 2], [.08, W - .08, H], .016);
  for (const z of [H * .5, H * .72]) prop.box('wood', '#5a3c22', [-L / 2 + .097, 0, z], [.012, W - .2, .05], .003);
  for (const j of [-1, 1]) prop.box('matte', '#e4e0d4', [-L * .33, j * W * .2, .47], [.34, W * .3, .12], .05, j * .14 - .06);
  prop.box('matte', '#5a2a2a', [L * .05, W * .28, .52], [.34, .24, .07], .03, .7);
  prop.box('matte', '#33415a', [L * .34, -W * .18, .52], [.3, .26, .06], .028, -.5);
};

/** Dropped clothes. */
export const clothesHeap: Builder = (prop, { L, W, H }) => {
  const colors = ['#33415a', '#5a2a2a', '#c9c4b6', '#3a4a32', '#6a5a48', '#24262c'];
  for (let i = 0; i < 9; i++) {
    const sx = Math.min(L * .6, .3 + .2 * noise(i, 1)), sy = Math.min(W * .5, .16 + .18 * noise(i, 2));
    prop.box('matte', colors[i % colors.length], [(noise(i, 3) - .5) * (L - sx) * .8, (noise(i, 4) - .5) * (W - sy) * .8, .018 + Math.max(0, H - .05) * noise(i, 5)],
      [sx, sy, .034], .016, (noise(i, 6) - .5) * 1.2);
  }
};

/** Two-tier dumbbell rack, length along W. */
export const weightRack: Builder = (prop, { L, W, H }) => {
  for (const s of [-1, 1]) {
    const y = s * (W / 2 - .05);
    prop.box('metal', DARK, [-L * .22, y, H / 2], [.06, .06, H], .008);
    prop.box('metal', DARK, [0, y, .04], [L, .07, .07], .008);
    prop.rod('metal', DARK, [L * .42, y, .06], [-L * .2, y, H * .62], .024);
  }
  for (const [x, z] of [[L * .12, H * .44], [-L * .14, H * .8]] as const) {
    prop.box('metal', STEEL, [x, 0, z - .07], [.2, W - .12, .03], .004);
    const n = Math.max(3, Math.floor((W - .2) / .34));
    for (let i = 0; i < n; i++) {
      const y = -W / 2 + .24 + i * (W - .48) / Math.max(1, n - 1), r = .055 + .025 * (i / n);
      prop.rod('metal', ALU, [x - .1, y, z], [x + .1, y, z], .016);
      for (const s of [-1, 1]) prop.rod('rubber', DARK, [x + s * .055, y, z], [x + s * .13, y, z], r, r, 10);
    }
  }
};

/** Weight bench along X with a loaded bar on uprights at +X. H is the bar height. */
export const weightBench: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#7a2620', [-L * .08, 0, .45], [L * .76, .3, .08], .03);
  for (const x of [-L * .4, L * .18]) {
    prop.box('metal', DARK, [x, 0, .22], [.06, .06, .38], .006);
    prop.box('metal', DARK, [x, 0, .035], [.08, W * .6, .06], .008);
  }
  for (const s of [-1, 1]) {
    prop.box('metal', DARK, [L * .32, s * W * .27, H / 2], [.06, .06, H - .06], .008);
    prop.box('metal', DARK, [L * .32, s * W * .27, .035], [L * .3, .07, .06], .008);
  }
  prop.rod('metal', ALU, [L * .32, -W / 2 + .02, H - .03], [L * .32, W / 2 - .02, H - .03], .018);
  for (const s of [-1, 1]) prop.rod('rubber', DARK, [L * .32, s * (W / 2 - .12), H - .03], [L * .32, s * (W / 2 - .05), H - .03], .17, .17, 18);
};

/** Framed wall mirror. */
export const mirror: Builder = (prop, { L, W, H }) => {
  const tall = 1.1;
  prop.box('metal', '#2e3237', [-L / 2 + .02, 0, H], [.035, W, tall], .006);
  prop.box('glass', '#b9d0da', [-L / 2 + .042, 0, H], [.008, W - .1, tall - .1], .001);
  for (const k of [-.2, .12]) prop.box('glass', '#e4f0f4', [-L / 2 + .048, W * k, H], [.002, W * .06, tall - .2], .001);
};

/** Pale equipment unit with two reels on its face. */
export const reelMachine: Builder = (prop, { L, W, H }) => {
  const body = H * .72;
  prop.box('paint', '#cfd2cc', [-.04, 0, body / 2], [L - .08, W, body], .03);
  prop.box('paint', '#9aa09a', [0, 0, .06], [L, W - .06, .1], .01);
  for (const s of [-1, 1]) {
    prop.rod('metal', ALU, [L / 2 - .09, s * W * .24, body * .66], [L / 2 - .03, s * W * .24, body * .66], Math.min(.2, W * .2), Math.min(.2, W * .2), 20);
    prop.rod('rubber', DARK, [L / 2 - .035, s * W * .24, body * .66], [L / 2 - .012, s * W * .24, body * .66], .06);
  }
  for (let i = 0; i < 6; i++) prop.box('glow', i % 2 ? '#7fd6a0' : '#e0b450', [L / 2 - .072, -W * .3 + i * W * .12, body * .28], [.008, .04, .03], .001);
  for (let i = 0; i < 5; i++) prop.box('metal', '#6a706c', [-L * .1, -W * .3 + i * W * .15, body + .004], [L * .5, W * .06, .008], .001);
  prop.box('paint', '#8a3a2a', [-L * .18, W * .22, body + .08], [.22, .3, .15], .02);
  prop.tube('rubber', DARK, [[-L * .25, -W * .3, body], [-L * .3, -W * .34, H - .01], [-L * .34, -W * .1, H - .02], [-L * .3, W * .05, body]], .012);
};

/** Shower riser and head on the wall. H is the head height. */
export const showerFitting: Builder = (prop, { L, H }) => {
  const x = -L / 2 + .03;
  prop.tube('metal', ALU, [[x, 0, 1.0], [x, 0, H], [x + Math.min(.2, L - .1), 0, H]], .016);
  prop.lathe('metal', ALU, [x + Math.min(.2, L - .1), 0, H - .07], [[0, 0], [.07, 0], [.02, .06], [0, .06]], 12);
  for (const s of [-1, 1]) prop.rod('metal', ALU, [x, s * .09, 1.05], [x + .05, s * .09, 1.05], .03);
};

/** Towel rail with two hanging towels. */
export const towelRail: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .05;
  prop.rod('metal', ALU, [x, -W / 2 + .02, H], [x, W / 2 - .02, H], .014);
  for (const [s, color] of [[-1, '#c9c4b6'], [1, '#7a98a8']] as const) {
    prop.box('matte', color, [x + .012, s * W * .22, H - .24], [.035, W * .34, .5], .014);
  }
};
