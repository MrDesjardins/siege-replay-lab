/**
 * Basement models: the wine cellar, the art storage and the garage. Local frame: +X front,
 * +Y left, +Z up, origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const OAK = '#7a4a28', OAK_DARK = '#3b2415', OAK_PALE = '#a7784a', IRON = '#2b2b2e', BRASS = '#b58f45',
  GREEN = '#1f3a24', AMBER = '#5a2a12', CREAM = '#e6dcc3', STRAW = '#c4a35c', PAPER = '#d9d1bd', NAVY = '#232a44',
  GILT = '#c79a3e', WINE = '#6a1622';

const bottleGeometry = () => new THREE.LatheGeometry([[0, 0], [.045, 0], [.045, .19], [.016, .24], [.016, .3], [0, .3]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 8).rotateX(Math.PI / 2);

function bottle(prop: Prop, x: number, y: number, z: number, color = GREEN, pitch = 0, yaw = 0) {
  prop.instance('villa-bottle', bottleGeometry, 'glass', color, matrix(x, y, z, yaw, pitch, 0));
}

/** One cask lying along X, staved and hooped, its heads at both ends. */
function cask(prop: Prop, x: number, y: number, z: number, length: number, r: number, tone: string) {
  const half = length / 2;
  const at = (s: number): P3 => [x + s, y, z];
  prop.rod('wood', tone, at(-half), at(-half * .45), r * .84, r, 18);
  prop.rod('wood', tone, at(-half * .45), at(half * .45), r, r, 18);
  prop.rod('wood', tone, at(half * .45), at(half), r, r * .84, 18);
  for (const s of [-.86, -.56, .56, .86]) {
    const k = Math.abs(s) > .7 ? .9 : .995;
    prop.rod('metal', IRON, at(half * s - .025), at(half * s + .025), r * k + .012, r * k + .012, 18);
  }
  for (const end of [-1, 1]) {
    prop.rod('wood', OAK_PALE, at(end * half - end * .005), at(end * half + end * .014), r * .72, r * .72, 18);
    for (let i = -2; i <= 2; i++) prop.box('wood', OAK_DARK, [x + end * (half + .016), y + i * r * .27, z],
      [.004, .012, Math.sqrt(Math.max(0, .49 - (i * .26) ** 2)) * r * 1.6], .001);
  }
  prop.rod('metal', BRASS, [x + half, y, z - r * .45], [x + half + .07, y, z - r * .45], .022, .016, 8);
  prop.rod('wood', OAK_DARK, [x, y, z + r - .01], [x, y, z + r + .03], .05, .045, 10);
}

/** Casks on timber bearers, side by side across W, with a second tier when H allows. */
export const caskRack: Builder = (prop, { L, W, H }) => {
  const count = Math.max(1, Math.round(W / .95));
  const each = W / count;
  const tiers = H > 1.7 ? 2 : 1;
  const r = Math.min(each * .47, (H - .18) / (tiers === 2 ? 3.8 : 2));
  for (const x of [-L * .3, L * .3]) prop.box('wood', OAK_DARK, [x, 0, .09], [.14, W - .02, .18], .02);
  for (let tier = 0; tier < tiers; tier++) {
    const n = count - tier;
    for (let i = 0; i < n; i++) {
      const y = -W / 2 + each * (i + .5 + tier * .5);
      cask(prop, 0, y, .18 + r + tier * r * 1.72, L - .1, r, noise(i, tier) > .5 ? OAK : '#86542c');
      for (const x of [-L * .3, L * .3]) for (const s of [-1, 1]) {
        if (!tier) prop.box('wood', OAK_DARK, [x, y + s * r * .72, .22], [.16, .1, .12], .02, 0, 0, s * .5);
      }
    }
  }
};

/** A tall wooden bin rack of bottles, necks outward toward +X. */
export const bottleRack: Builder = (prop, { L, W, H }) => {
  prop.box('wood', OAK_DARK, [-L / 2 + .02, 0, H / 2], [.04, W, H], .006);
  const columns = Math.max(2, Math.round(W / .42)), rows = Math.max(3, Math.round((H - .14) / .28));
  const dx = W / columns, dz = (H - .14) / rows;
  for (let i = 0; i <= columns; i++) prop.box('wood', OAK, [0, -W / 2 + .025 + i * (W - .05) / columns, H / 2],
    [L, .045, H], .008);
  for (let j = 0; j <= rows; j++) prop.box('wood', OAK, [0, 0, .08 + j * dz], [L, W, .035], .006);
  // An open top with a few bottles lying on it, so the rack reads from above.
  for (const x of [-L / 2 + .04, L / 2 - .04]) prop.box('wood', OAK_PALE, [x, 0, H - .02], [.06, W, .04], .01);
  for (let y = -W / 2 + .12, i = 0; y < W / 2 - .08; y += .14, i++) {
    if (noise(i, 9) > .25) bottle(prop, -.15, y, H + .01, noise(i, 4) > .5 ? GREEN : AMBER, Math.PI / 2);
  }
  const depth = Math.min(.24, L * .6);
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const y = -W / 2 + dx * (i + .5);
    const n = Math.max(1, Math.floor((dx - .06) / .1));
    for (let k = 0; k < n; k++) {
      if (noise(i * 7 + k, j) < .14) continue;
      const tone = noise(i + k, j * 3) > .72 ? AMBER : noise(k, i + j) > .5 ? GREEN : '#2c1a22';
      bottle(prop, L / 2 - depth - .03, y + (k - (n - 1) / 2) * .1, .15 + j * dz, tone, Math.PI / 2);
    }
  }
};

/** A tasting table: boards, a crate tray of bottles, a cheese wheel, glasses and a candle. */
export const tastingTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.82, H);
  for (const x of [-L / 2 + .14, L / 2 - .14]) for (const y of [-W / 2 + .14, W / 2 - .14]) {
    prop.box('wood', OAK_DARK, [x, y, (top - .07) / 2], [.11, .11, top - .07], .02);
  }
  prop.box('wood', OAK_DARK, [0, 0, top - .1], [L - .2, W - .2, .07], .012);
  const long = W >= L;
  const boards = 5;
  for (let i = 0; i < boards; i++) {
    const s = -1 / 2 + (i + .5) / boards;
    prop.box('wood', i % 2 ? OAK : '#86552d', [long ? s * L : 0, long ? 0 : s * W, top - .03],
      [long ? L / boards - .008 : L, long ? W : W / boards - .008, .06], .012);
  }
  const at = (u: number, v: number, z: number): P3 => long ? [v * L, u * W, z] : [u * L, v * W, z];
  // Bottle crate at one end.
  const [cx, cy] = at(-.27, 0, 0);
  prop.box('wood', OAK_PALE, [cx, cy, top + .05], [.46, .66, .1], .012);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) bottle(prop, cx + (i - 1) * .13, cy + (j - 1.5) * .15, top + .1, j % 2 ? GREEN : AMBER);
  const [px, py] = at(.17, -.12, 0);
  prop.lathe('paint', '#d9b25a', [px, py, top], [[0, .002], [.19, .002], [.2, .05], [.18, .1], [0, .1]], 18);
  prop.box('paint', CREAM, [px + .26, py + .1, top + .025], [.14, .1, .05], .016, .5);
  const [bx, by] = at(.36, .08, 0);
  prop.lathe('wood', OAK_PALE, [bx, by, top], [[0, .002], [.21, .002], [.21, .035], [0, .035]], 16);
  for (let i = 0; i < 9; i++) prop.instance('villa-grape', () => new THREE.IcosahedronGeometry(.035, 1), 'paint',
    WINE, matrix(bx + (noise(i, 1) - .5) * .18, by + (noise(i, 2) - .5) * .18, top + .06 + noise(i, 3) * .04));
  for (const [u, v] of [[.02, .28], [.1, -.33], [.27, .27], [-.08, -.25]]) {
    const [x, y] = at(u, v, 0);
    prop.lathe('glass', '#d8e4ea', [x, y, top], [[0, .002], [.045, .002], [.008, .02], [.008, .09], [.045, .12], [.05, .18]], 10);
  }
  const [kx, ky] = at(.03, -.02, 0);
  prop.lathe('metal', BRASS, [kx, ky, top], [[0, .002], [.07, .002], [.018, .04], [.018, .16], [.04, .18], [0, .18]], 12);
  prop.rod('paint', CREAM, [kx, ky, top + .18], [kx, ky, top + .3], .025, .025, 8);
  prop.lathe('glow', '#ffc565', [kx, ky, top + .3], [[0, 0], [.022, .025], [0, .08]], 8);
};

/** A canvas in a gilt frame lying in the X/Y plane at (x, y, z), turned by `yaw`. */
function canvas(prop: Prop, x: number, y: number, z: number, along: number, across: number, yaw: number, tilt = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u: number, v: number, up: number): P3 => [x + u * c - v * s, y + u * s + v * c, z + up - u * tilt];
  prop.box('paint', NAVY, at(0, 0, 0), [along - .1, across - .1, .03], .006, yaw, tilt);
  prop.box('matte', '#9bb8cc', at(-along * .2, 0, .018), [along * .46, across - .2, .006], .002, yaw, tilt);
  prop.box('matte', '#6f8a4e', at(along * .08, -across * .12, .022), [along * .3, across * .55, .006], .002, yaw + .12, tilt);
  prop.box('matte', '#a9713c', at(along * .24, across * .12, .026), [along * .24, across * .6, .006], .002, yaw - .1, tilt);
  prop.box('matte', '#e8c56a', at(-along * .22, across * .2, .024), [along * .1, across * .12, .006], .002, yaw + .7, tilt);
  prop.box('matte', '#8c3a2c', at(along * .02, across * .1, .03), [along * .18, across * .16, .006], .002, yaw, tilt);
  for (const e of [-1, 1]) {
    prop.box('metal', GILT, at(e * (along / 2 - .045), 0, .02), [.09, across, .06], .022, yaw, tilt);
    prop.box('metal', GILT, at(0, e * (across / 2 - .045), .02), [along - .09, .09, .06], .022, yaw, tilt);
  }
}

/**
 * An art crate being packed: straw-filled planks with a framed painting propped on it.
 * Variant 1 is a shut crate with the painting lying flat on the lid.
 */
export const artCrate: Builder = (prop, { L, W, H, variant }) => {
  const body = H * (variant % 2 ? .72 : .6);
  if (variant % 2) {
    prop.box('wood', '#9a7245', [0, 0, body / 2], [L * .9, W * .9, body], .018);
    for (const x of [-L * .42, 0, L * .42]) prop.box('wood', OAK_PALE, [x, 0, body / 2 + .004], [.07, W * .93, body], .01);
    for (const y of [-W * .456, W * .456]) prop.box('matte', IRON, [0, y, body * .55], [L * .7, .012, .1], .002);
    canvas(prop, 0, 0, body + .03, L * .86, W * .8, .06);
    prop.box('matte', PAPER, [L * .34, -W * .3, body + .066], [.24, .2, .008], .002, .5);
    return;
  }
  for (const x of [-1, 1]) prop.box('wood', '#9a7245', [x * (L / 2 - .025), 0, body / 2], [.05, W, body], .012);
  for (const y of [-1, 1]) prop.box('wood', '#9a7245', [0, y * (W / 2 - .025), body / 2], [L - .1, .05, body], .012);
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('wood', OAK_PALE, [x * (L / 2 - .02), y * (W / 2 - .02), body / 2],
    [.07, .07, body + .02], .012);
  prop.box('matte', STRAW, [0, 0, body * .4], [L - .1, W - .1, body * .5], .02);
  for (let i = 0; i < 90; i++) {
    prop.instance('villa-straw', () => new THREE.BoxGeometry(.19, .012, .01), 'matte', i % 3 ? STRAW : '#d8c07c',
      matrix((noise(i, 1) - .5) * (L - .3), (noise(i, 2) - .5) * (W - .3), body * .66 + noise(i, 3) * .05,
        noise(i, 4) * 6, (noise(i, 5) - .5) * .5));
  }
  canvas(prop, -L * .08, W * .04, H - .12, L * .7, W * .66, .28, .12);
  prop.box('wood', '#8d6a42', [L * .1, -W * .42, H * .72], [L * .8, .09, .03], .008, -.12);
  for (let i = 0; i < 5; i++) prop.box('matte', PAPER, [L * (.28 + noise(i, 6) * .12), W * (noise(i, 7) - .5) * .6, body + .02 + i * .006],
    [.22, .16, .006], .002, noise(i, 8) * 3);
};

/** A covered utility trailer: white tarpaulin box, two wheels and a drawbar toward +X. */
export const trailer: Builder = (prop, { L, W, H }) => {
  const bed = .42, body = L * .76;
  const back = -L / 2 + body / 2;
  prop.box('metal', IRON, [back, 0, bed], [body, W - .24, .08], .012);
  prop.box('paint', '#e4e6e4', [back, 0, (bed + H - .12) / 2], [body - .04, W - .28, H - bed - .12], .1);
  prop.box('paint', '#c9ced0', [back, 0, H - .08], [body - .12, W - .4, .14], .07);
  for (const x of [-.3, .05, .35]) prop.box('rubber', '#5b5f63', [back + x * body, 0, H - .006], [.05, W - .4, .012], .003);
  for (const s of [-1, 1]) {
    const y = s * (W / 2 - .07);
    prop.rod('rubber', '#17181a', [back - .1, y - .06, .3], [back - .1, y + .06, .3], .3, .3, 16);
    prop.rod('metal', '#b9bfc4', [back - .1, y - .065, .3], [back - .1, y + .065, .3], .12, .12, 10);
    prop.box('paint', '#8c9296', [back - .1, y, .65], [.72, .16, .06], .02);
    prop.tube('metal', IRON, [[back + body / 2 - .05, s * W * .24, bed], [L / 2 - .06, 0, bed]], .035);
  }
  prop.rod('metal', IRON, [L / 2 - .14, 0, 0], [L / 2 - .14, 0, bed], .03, .03, 8);
  prop.rod('rubber', '#17181a', [L / 2 - .14, -.04, .08], [L / 2 - .14, .04, .08], .08, .08, 10);
};

/** A lit wall vault: a steel-framed display with shelves of small treasures. Back at -X. */
export const vaultWall: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  prop.box('metal', '#3a4150', [back + .03, 0, H / 2], [.06, W, H], .012);
  prop.box('metal', '#252a34', [0, 0, .24], [L, W, .48], .02);
  prop.box('metal', '#59627a', [0, 0, .5], [L + .02, W, .05], .012);
  const bays = Math.max(2, Math.round(W / 1.3));
  for (let i = 0; i <= bays; i++) prop.box('metal', '#59627a', [back + L * .35, -W / 2 + .03 + i * (W - .06) / bays, (H + .5) / 2],
    [L * .7, .06, H - .5], .012);
  for (const z of [1.02, 1.56]) if (z < H - .25) prop.box('glass', '#b8d8f0', [back + L * .34, 0, z], [L * .6, W - .1, .03], .004);
  prop.box('metal', '#8b93a6', [back + L * .4, 0, H - .04], [L * .8, W, .08], .016);
  prop.box('glow', '#e8f4ff', [back + L * .55, 0, H - .095], [.09, W - .2, .03], .006);
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays;
    prop.lathe('metal', GILT, [back + L * .34, y - .25, .52], [[0, 0], [.11, 0], [.05, .05], [.04, .14], [.14, .32], [.1, .4], [0, .4]], 12);
    prop.box('matte', NAVY, [back + L * .34, y + .22, .555], [.26, .3, .06], .012);
    prop.box('metal', GILT, [back + L * .34, y + .22, .61], [.14, .18, .05], .018, .4);
    prop.lathe('paint', '#d9d3c4', [back + L * .34, y + .18, 1.04], [[0, 0], [.08, 0], [.04, .06], [.12, .2], [.06, .34], [.08, .4], [0, .4]], 12);
    prop.box('metal', GILT, [back + .09, y - .2, 1.32], [.04, .38, .42], .016);
    prop.box('paint', WINE, [back + .115, y - .2, 1.32], [.012, .28, .32], .004);
  }
  prop.rod('metal', '#aeb6c4', [L / 2 - .02, 0, .26], [L / 2 + .03, 0, .26], .1, .1, 14);
};

/** Dark timber partition posts and rails, cut at wall height, dividing the cellar bays. */
export const timberFrame: Builder = (prop, { L, W, H }) => {
  const along = L >= W;
  const length = along ? L : W, thick = along ? W : L;
  const at = (s: number, z: number): P3 => along ? [s, 0, z] : [0, s, z];
  const size = (run: number, depth: number, z: number): P3 => along ? [run, depth, z] : [depth, run, z];
  const posts = Math.max(2, Math.round(length / 1.2) + 1);
  for (let i = 0; i < posts; i++) {
    const s = -length / 2 + .08 + i * (length - .16) / (posts - 1);
    prop.box('wood', OAK_DARK, at(s, H / 2), size(.16, thick, H), .02);
  }
  for (const z of [.12, H * .55, H - .08]) prop.box('wood', '#4a2e1a', at(0, z), size(length, thick * .6, .1), .016);
};
