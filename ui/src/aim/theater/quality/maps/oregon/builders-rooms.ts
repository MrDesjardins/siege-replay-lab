/**
 * Store, laundry, dorm, armory and yard models for Oregon. Local frame: +X front, +Y left,
 * +Z up, origin on the floor at the centre of the traced footprint.
 */
import { matrix, noise, section, type Builder, type Prop } from '../../props/kit.ts';
import { BoxGeometry } from 'three';

const PINE = '#b08a5c', PINE_DARK = '#6d4e30', WHITE = '#e4e1d6', STEEL = '#9aa2a8', IRON = '#2c2d2f',
  GUN = '#1f2124', OLIVE = '#565c3c';

const flat = () => new BoxGeometry(1, 1, 1);

function sheetOfPaper(prop: Prop, x: number, y: number, z: number, yaw: number, color: string, l = .24, w = .17) {
  prop.instance('oregon-paper', flat, 'matte', color, matrix(x, y, z, yaw, 0, 0, [l, w, .006]));
}

/** Scattered papers and card scraps, flat on the floor. */
export const litter: Builder = (prop, { L, W }) => {
  const tones = ['#e8e2cf', '#d8cba8', '#c6d2cf', '#b9564a', '#6f9a7c'];
  const count = Math.min(22, Math.max(5, Math.round(L * W * 7)));
  for (let i = 0; i < count; i++) {
    sheetOfPaper(prop, (noise(i, 1) - .5) * (L - .24), (noise(i, 2) - .5) * (W - .24), .008 + i * .0006, noise(i, 3) * 6,
      tones[Math.floor(noise(i, 4) * tones.length)], .1 + noise(i, 5) * .16, .08 + noise(i, 6) * .1);
  }
};

/**
 * Building offcuts. 0 a squared stack of boards along +X, 1 a yellow-and-black post lying
 * down, 2 loose planks leaning every way with a shovel.
 */
export const lumber: Builder = (prop, { L, W, H, variant }) => {
  if (variant % 3 === 1) {
    prop.box('paint', '#c99a26', [0, 0, H / 2], [L, W * .7, H], .012);
    prop.box('matte', '#1b1a17', [0, W * .42, H / 2], [L * .96, W * .16, H * .9], .006);
    prop.box('matte', '#1b1a17', [0, -W * .42, H / 2], [L * .96, W * .16, H * .9], .006);
    return;
  }
  if (variant % 3 === 2) {
    for (let i = 0; i < 9; i++) {
      const yaw = (noise(i, 1) - .5) * 1.7, l = Math.min(L, W) * (.45 + noise(i, 2) * .3);
      prop.box('wood', i % 2 ? PINE : PINE_DARK, [(noise(i, 3) - .5) * (L - l), (noise(i, 4) - .5) * (W - l), .03 + i * .016],
        [l, .07, .03], .006, yaw);
    }
    prop.rod('wood', PINE_DARK, [-L * .3, -W * .2, .2], [L * .3, W * .15, .2], .022);
    prop.box('metal', IRON, [L * .34, W * .18, .18], [.24, .22, .06], .02, .5);
    return;
  }
  const rows = 4, across = 4, board = H / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < across; i++) {
    if (r === rows - 1 && i === 0) continue;
    const w = W / across, shift = (noise(r, i) - .5) * .14;
    prop.box('wood', (r + i) % 3 === 0 ? '#c9a97c' : (r + i) % 3 === 1 ? PINE : '#8f7450',
      [shift, -W / 2 + (i + .5) * w, r * board + board / 2], [L - .14 - noise(i, r) * .18, w - .015, board - .012], .006);
  }
};

/** A slatted wooden crate or rack with open top, holding odds and ends. */
export const slatCrate: Builder = (prop, { L, W, H }) => {
  for (const x of [-L / 2 + .035, L / 2 - .035]) for (const y of [-W / 2 + .035, W / 2 - .035]) {
    prop.box('wood', PINE_DARK, [x, y, H / 2], [.07, .07, H], .01);
  }
  for (const z of [.08, H - .06]) {
    for (const y of [-W / 2 + .02, W / 2 - .02]) prop.box('wood', PINE, [0, y, z], [L, .03, .09], .006);
    for (const x of [-L / 2 + .02, L / 2 - .02]) prop.box('wood', PINE, [x, 0, z], [.03, W, .09], .006);
  }
  const slats = Math.max(4, Math.round(L / .2));
  for (let i = 0; i < slats; i++) prop.box('wood', '#7d5a38', [-L / 2 + (i + .5) * L / slats, 0, .05], [L / slats - .035, W - .08, .03], .005);
  for (let i = 0; i < 4; i++) {
    prop.box('paint', ['#8a3f34', '#b9ad86', '#4d6a74', '#7b7468'][i],
      [(noise(i, 7) - .5) * (L - .4), (noise(i, 8) - .5) * (W - .4), .14 + noise(i, 9) * .1], [.24, .18, .14], .03, noise(i, 2) * 3);
  }
};

/** A laundry work table with stacked, folded linen and loose sheets. */
export const foldingTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.8, H - .1);
  for (const x of [-L / 2 + .08, L / 2 - .08]) for (const y of [-W / 2 + .08, W / 2 - .08]) {
    prop.rod('metal', STEEL, [x, y, 0], [x, y, top - .04], .028, .028, 10);
  }
  prop.box('paint', '#e8e2cc', [0, 0, top - .02], [L, W, .05], .012);
  const stacks: [number, number, string][] = [[-.24, -.3, '#d9d5c8'], [-.2, .02, '#9db4c4'], [.2, .28, '#cbb89a'], [.22, -.22, '#efece2']];
  stacks.forEach(([x, y, color], i) => {
    for (let k = 0; k < 2 + i % 2; k++) {
      prop.box('matte', k % 2 ? '#e9e5da' : color, [x * L, y * W, top + .03 + k * .03], [L * .26, W * .2, .03], .012, (noise(i, k) - .5) * .15);
    }
  });
  for (let i = 0; i < 3; i++) sheetOfPaper(prop, -L * .05 + i * .12, W * (i - 1) * .26, top + .012, noise(i, 5) * 2, '#f2efe4');
  prop.box('wood', PINE_DARK, [0, 0, .18], [L - .2, W - .2, .035], .008);
  prop.box('matte', '#b9b4a6', [-L * .2, 0, .29], [L * .35, W * .45, .18], .06);
};

/** Top-loading washers in a row along Y, control panels at -X. */
export const washers: Builder = (prop, { L, W, H }) => {
  const count = Math.max(1, Math.round(W / .72)), w = W / count;
  for (let i = 0; i < count; i++) {
    const y = -W / 2 + (i + .5) * w;
    prop.box('paint', WHITE, [0, y, (H - .1) / 2], [L - .02, w - .03, H - .1], .03);
    prop.box('paint', '#cfccc0', [-L / 2 + .07, y, H - .06], [.14, w - .03, .12], .02);
    prop.lathe('metal', STEEL, [.04, y, H - .1], [[w * .22, 0], [w * .3, 0], [w * .3, .03], [w * .22, .02]], 16);
    prop.lathe('matte', i % 2 ? '#3c4a55' : '#23282c', [.04, y, H - .095], [[0, 0], [w * .22, 0], [w * .22, .006], [0, .006]], 16);
    for (const k of [-.18, .18]) prop.rod('metal', IRON, [-L / 2 + .07, y + k * w, H], [-L / 2 + .07, y + k * w, H + .025], .025, .025, 8);
  }
};

/** A white chest freezer: ribbed body, dark-gasket lid and a latch at +X. */
export const chestFreezer: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#2f3133', [0, 0, .04], [L - .1, W - .1, .08], .008);
  prop.box('paint', WHITE, [0, 0, (H - .14) / 2 + .05], [L, W, H - .18], .045);
  prop.box('rubber', '#33373a', [0, 0, H - .115], [L - .01, W - .01, .03], .008);
  prop.box('paint', '#edebe2', [0, 0, H - .055], [L, W, .09], .035);
  prop.box('metal', STEEL, [L / 2 + .012, 0, H - .12], [.03, W * .24, .05], .008);
  for (let i = 0; i < 5; i++) prop.box('matte', '#8d918f', [L / 2 + .003, -W * .38 + i * W * .05, H * .28], [.006, W * .025, H * .22], .001);
  prop.box('matte', '#c8d6dc', [-L * .12, W * .18, H - .006], [L * .3, W * .24, .012], .003);
};

/** Jerrycans and drums standing together. */
export const jerrycans: Builder = (prop, { L, W, H, variant }) => {
  const colors = variant % 2 ? ['#2f5e86', '#b8862a', '#2f5e86'] : ['#2f5e86', '#3d6f94', '#caa232'];
  const count = Math.max(2, Math.round(Math.max(L, W) / .34)), along = W >= L;
  for (let i = 0; i < count; i++) {
    const s = (i + .5) / count - .5, x = along ? (noise(i, 1) - .5) * .06 : s * L, y = along ? s * W : (noise(i, 2) - .5) * .06;
    const size = Math.min(.3, Math.max(L, W) / count - .03), h = H * (.8 + noise(i, 3) * .2);
    const color = colors[i % colors.length];
    prop.box('paint', color, [x, y, h * .42], [Math.min(size, L), Math.min(size, W), h * .84], .06);
    prop.rod('matte', IRON, [x, y, h * .84], [x, y, h], .05, .045, 8);
    prop.tube('paint', color, [[x - size * .25, y, h * .82], [x - size * .2, y, h * .96], [x + size * .05, y, h * .96]], .018);
  }
};

/** A child's timber bed: headboard at -X, pillow, coloured blanket. */
export const kidBed: Builder = (prop, { L, W, H, variant }) => {
  const blanket = ['#4a5f96', '#6a4f8c', '#35708a', '#8c4a5c'][variant % 4];
  const deck = Math.min(.34, H * .45);
  for (const x of [-L / 2 + .04, L / 2 - .04]) for (const y of [-W / 2 + .04, W / 2 - .04]) {
    const h = x < 0 ? H : H * .72;
    prop.box('wood', PINE_DARK, [x, y, h / 2], [.07, .07, h], .014);
  }
  prop.box('wood', PINE, [-L / 2 + .04, 0, H * .78], [.045, W - .07, H * .36], .02);
  prop.box('wood', PINE, [L / 2 - .04, 0, H * .52], [.045, W - .07, H * .3], .02);
  for (const y of [-W / 2 + .035, W / 2 - .035]) prop.box('wood', PINE, [0, y, deck], [L - .08, .04, .15], .012);
  prop.box('matte', '#d9d3c2', [0, 0, deck + .1], [L - .12, W - .1, .14], .05);
  prop.box('matte', blanket, [L * .12, 0, deck + .185], [L * .66, W - .06, .055], .024);
  prop.box('matte', '#e9e4d6', [-L * .19, 0, deck + .212], [L * .08, W - .07, .025], .01);
  prop.box('matte', '#efebe0', [-L * .34, 0, deck + .21], [L * .17, W * .62, .08], .038);
};

/** A patterned stack: two cabin bunks, lower and upper mattress with rails and a ladder. */
export const bunkBed: Builder = (prop, { L, W, H, variant }) => {
  const blanket = ['#7a3e34', '#3f5f6e', '#5a6a3c'][variant % 3];
  for (const x of [-L / 2 + .045, L / 2 - .045]) for (const y of [-W / 2 + .045, W / 2 - .045]) {
    prop.box('wood', PINE_DARK, [x, y, H / 2], [.08, .08, H], .016);
  }
  for (const z of [.32, H - .42]) {
    prop.box('wood', PINE, [0, 0, z], [L - .08, W - .04, .1], .016);
    prop.box('matte', '#d9d3c2', [0, 0, z + .11], [L - .16, W - .12, .13], .05);
    prop.box('matte', blanket, [L * .14, 0, z + .19], [L * .62, W - .1, .05], .022);
    prop.box('matte', '#efebe0', [-L * .34, 0, z + .21], [L * .15, W * .6, .08], .035);
  }
  for (const y of [-W / 2 + .045, W / 2 - .045]) prop.box('wood', PINE, [-L * .1, y, H - .1], [L * .62, .035, .09], .01);
  for (const x of [-L / 2 + .045, L / 2 - .045]) prop.box('wood', PINE, [x, 0, H - .07], [.04, W - .08, .12], .012);
  for (let i = 0; i < 4; i++) prop.box('wood', PINE, [L * .34, W / 2 - .02, .3 + i * (H - .55) / 3], [.3, .03, .045], .008);
};

/** One rifle lying along local Y, its top at z. */
function rifle(prop: Prop, x: number, y: number, z: number, length: number, seed: number) {
  const stock = seed % 2 ? '#6a4326' : '#26282b';
  prop.box('wood', stock, [x, y - length * .36, z - .035], [.07, length * .26, .075], .02);
  prop.box('metal', GUN, [x, y - length * .08, z - .025], [.055, length * .32, .065], .012);
  prop.rod('metal', GUN, [x, y + length * .06, z - .015], [x, y + length * .5, z - .015], .016, .016, 8);
  prop.box('metal', GUN, [x + .06, y - length * .04, z - .04], [.09, .05, .045], .01, .25);
}

/** Armory wall rack: shelves and uprights at -X with rifles racked along it. */
export const weaponRack: Builder = (prop, { L, W, H }) => {
  const count = Math.max(2, Math.round(W / 1.1));
  for (let i = 0; i <= count; i++) prop.box('metal', '#454a40', [-L / 2 + .04, -W / 2 + .03 + i * (W - .06) / count, H / 2], [.07, .05, H], .006);
  prop.box('metal', '#3a3f36', [0, 0, .09], [L, W, .06], .01);
  prop.box('metal', '#3a3f36', [-L * .1, 0, H - .03], [L * .8, W, .05], .01);
  for (let row = 0; row < 3; row++) {
    const z = .5 + row * (H - .7) / 2.4;
    prop.box('wood', PINE_DARK, [-L * .2, 0, z - .1], [L * .5, W - .08, .035], .006);
    for (let i = 0; i < count; i++) rifle(prop, -L * .12, -W / 2 + (i + .5) * W / count, z, Math.min(.95, W / count - .08), row + i);
  }
  for (let i = 0; i < count; i++) prop.box('paint', OLIVE, [L * .12, -W / 2 + (i + .5) * W / count, .23], [L * .55, W / count * .6, .22], .025);
};

/** A table of weapons and ammunition boxes. */
export const weaponBench: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.82, H - .22);
  for (const x of [-L / 2 + .06, L / 2 - .06]) for (const y of [-W / 2 + .06, W / 2 - .06]) {
    prop.box('metal', IRON, [x, y, top / 2], [.06, .06, top], .008);
  }
  prop.box('wood', '#7a5a38', [0, 0, top], [L, W, .06], .012);
  rifle(prop, -L * .22, 0, top + .1, Math.min(.98, W - .1), 0);
  rifle(prop, L * .06, -.04, top + .1, Math.min(.9, W - .14), 1);
  for (let i = 0; i < 4; i++) {
    const y = -W * .34 + i * W * .23;
    prop.box('paint', i % 2 ? OLIVE : '#8c3128', [L * .3, y, top + .09], [.2, .17, .12], .014, (noise(i, 2) - .5) * .4);
    prop.box('metal', '#c4a047', [L * .3, y, top + .156], [.12, .09, .012], .003);
  }
  prop.box('paint', '#2f6e74', [-L * .02, W * .34, top + .08], [.14, .14, .1], .02);
  prop.box('paint', OLIVE, [0, 0, .2], [L * .75, W * .7, .28], .03);
};

/** A long hard rifle case lying on the floor along Y. */
export const rifleCase: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#2b2e2a', [0, 0, H / 2], [L, W, H], .05);
  prop.box('metal', '#777b70', [0, 0, H - .012], [L * .9, .03, .024], .004);
  for (const y of [-W * .3, 0, W * .3]) prop.box('metal', STEEL, [L / 2 + .008, y, H * .55], [.02, .09, .06], .006);
};

/** A stained bare mattress lying on the floor. */
export const oldMattress: Builder = (prop, { L, W, H }) => {
  prop.box('matte', '#b9b09a', [0, 0, H / 2], [L, W, H], .07);
  for (let i = -2; i <= 2; i++) prop.box('matte', '#8f8a7c', [0, i * W * .17, H + .002], [L - .2, .025, .006], .002);
  prop.box('matte', '#77684e', [L * .12, -W * .1, H + .004], [L * .26, W * .34, .006], .002, .6);
};

/** Laundry drying frame: two end trestles, a dark pole and pale rails. */
export const dryingRack: Builder = (prop, { L, W, H }) => {
  for (const y of [-W / 2 + .05, W / 2 - .05]) {
    for (const x of [-L / 2 + .05, L / 2 - .05]) prop.box('wood', PINE, [x, y, H / 2], [.07, .07, H], .012);
    prop.box('wood', PINE, [0, y, H - .05], [L, .06, .08], .012);
  }
  prop.rod('metal', IRON, [0, -W / 2, H - .12], [0, W / 2, H - .12], .028);
  for (const x of [-L * .28, L * .28]) prop.rod('metal', STEEL, [x, -W / 2 + .05, H - .06], [x, W / 2 - .05, H - .06], .015);
  prop.box('matte', '#d8d3c6', [-L * .28, W * .12, H - .28], [.035, W * .32, .42], .012);
};

/** The long yellow school bus in the south yard: nose at +X. */
export const schoolBus: Builder = (prop, { L, W, H }) => {
  const YELLOW = '#d3a21c';
  const hood = L * .14, body = L - hood, cabin = -hood / 2;
  prop.loft('paint', YELLOW, [section(-L / 2, W * .47, .55, H - .06, .35), section(-L / 2 + .25, W / 2, .5, H, .35),
    section(-L / 2 + body - .2, W / 2, .5, H, .35), section(-L / 2 + body, W * .47, .55, H - .18, .35)]);
  prop.loft('paint', YELLOW, [section(-L / 2 + body - .05, W * .4, .55, H * .55, .4), section(L / 2 - .15, W * .36, .55, H * .48, .4)]);
  for (let x = -L / 2 + .55; x < -L / 2 + body - .7; x += .72) {
    for (const y of [-W / 2 - .004, W / 2 + .004]) prop.box('glass', '#2b3a46', [x, y, H * .68], [.52, .025, H * .2], .006);
  }
  prop.box('glass', '#31424f', [-L / 2 + body - .03, 0, H * .7], [.08, W * .78, H * .24], .01);
  for (const x of [-L * .32, 0, L * .22]) prop.box('paint', '#b98c14', [x + cabin, 0, H + .02], [.6, W * .5, .05], .012);
  for (const y of [-W / 2 - .012, W / 2 + .012]) prop.box('matte', '#201d16', [cabin, y, H * .47], [body - .3, .02, .09], .004);
  for (const x of [-L * .3, L * .36]) for (const y of [-W / 2 + .12, W / 2 - .12]) {
    prop.rod('rubber', '#141414', [x, y - .14, .48], [x, y + .14, .48], .48, .48, 16);
    prop.rod('metal', '#8b8f92', [x, y - .15, .48], [x, y + .15, .48], .18, .18, 10);
  }
  prop.box('metal', IRON, [L / 2 - .06, 0, .6], [.12, W * .84, .2], .03);
  prop.box('metal', IRON, [-L / 2 + .02, 0, .6], [.1, W * .9, .2], .03);
};
