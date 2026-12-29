import * as THREE from 'three';
import { creased, matrix, noise, section, type Builder, type Prop } from './kit.ts';

const OAK = '#7a5634', OAK_DARK = '#4c3421', OAK_LIGHT = '#98714a', WALNUT = '#3d2619', IRON = '#2a2b2e', STONE = '#cfc9b9',
  LEATHER = '#3a241e', BRASS = '#a8864b', WARM = '#ffcb7a';

/** A 33 cm bottle lying on +X, neck forward, origin at its middle. */
function bottleGeometry() {
  const profile = [[0, -.165], [.044, -.158], [.048, -.14], [.048, .045], [.033, .08], [.016, .105], [.016, .165]];
  const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 7);
  geometry.rotateZ(-Math.PI / 2);
  return creased(geometry, Math.PI / 3);
}
const capsuleGeometry = () => new THREE.CylinderGeometry(.018, .018, .04, 7).rotateZ(-Math.PI / 2);

const GLASS_TONES = ['#2b6a3e', '#6b2f1f', '#27424f', '#86983c'];
const CAPSULES = ['#9c2a26', '#c3a15a', '#d9d4c6'];

function bottle(prop: Prop, x: number, y: number, z: number, seed: number, yaw = 0) {
  const tone = Math.floor(noise(seed, 3) * GLASS_TONES.length);
  prop.instance('bottle', bottleGeometry, 'glass', GLASS_TONES[tone], matrix(x, y, z, yaw));
  prop.instance('capsule', capsuleGeometry, 'paint', CAPSULES[Math.floor(noise(seed, 5) * CAPSULES.length)],
    matrix(x + Math.cos(yaw) * .15, y + Math.sin(yaw) * .15, z, yaw));
}

/** Open timber rack: posts, slatted shelves with stock, and an open top tier that reads from above. */
export const wineRack: Builder = (prop, { L, W, H, variant }) => {
  const depth = L, width = W;
  const back = -depth / 2, front = depth / 2;
  const bays = Math.max(1, Math.round(width / .6));
  const bay = width / bays;
  const post = .065;
  prop.box('wood', '#2b1d13', [back + .015, 0, H * .47], [.03, width - .02, H * .9], .004);
  for (let i = 0; i <= bays; i++) {
    const y = -width / 2 + i * bay;
    const yy = THREE.MathUtils.clamp(y, -width / 2 + post / 2, width / 2 - post / 2);
    for (const x of [back + post / 2, front - post / 2]) prop.box('wood', OAK, [x, yy, H / 2], [post, post, H], .01);
    prop.box('wood', OAK_DARK, [0, yy, H * .43], [depth - .08, .026, H * .86], .004);
  }
  const levels = [.1, .45, .8, 1.15, H - .34];
  levels.forEach((z, level) => {
    const top = level === levels.length - 1;
    prop.box('wood', top ? '#c7ab7c' : OAK_DARK, [0, 0, z], [depth - .03, width - .02, .028], .005);
    prop.box('wood', OAK_LIGHT, [front - .022, 0, z + .022], [.035, width - .02, .05], .008);
    for (let b = 0; b < bays; b++) {
      const seed = variant * 101 + level * 17 + b;
      const usable = bay - .09;
      const count = Math.floor(usable / .095);
      const start = -width / 2 + b * bay + bay / 2 - (count - 1) * .095 / 2;
      for (let i = 0; i < count; i++) {
        const s = seed * 31 + i;
        if (noise(s, 1) < (top ? .1 : .16)) continue;
        const nudge = (noise(s, 2) - .5) * .03;
        bottle(prop, front - .235 + nudge, start + i * .095, z + .057, s);
        // A second row keeps the open top tier dense when seen from overhead.
        if (top && depth > .7 && noise(s, 4) > .22) bottle(prop, back + .23 - nudge, start + i * .095, z + .057, s + 7);
      }
      if (!top && noise(seed, 8) > .45) {
        for (let i = 0; i < count - 1; i++) {
          if (noise(seed * 13 + i, 9) < .3) continue;
          bottle(prop, front - .24, start + i * .095 + .047, z + .132, seed * 59 + i);
        }
      }
    }
  });
  // Cap rails give the cutaway a clear top edge without roofing the stock.
  for (const x of [back + post / 2, front - post / 2]) prop.box('wood', OAK_LIGHT, [x, 0, H - .03], [post + .02, width, .06], .012);
  for (let i = 0; i <= bays; i++) {
    const y = THREE.MathUtils.clamp(-width / 2 + i * bay, -width / 2 + post / 2, width / 2 - post / 2);
    prop.box('wood', OAK_LIGHT, [0, y, H - .035], [depth - .08, post * .8, .045], .01);
  }
};

function glassware(prop: Prop, x: number, y: number, z: number) {
  prop.lathe('glass', '#a8c2c8', [x, y, z], [[0, 0], [.038, .004], [.006, .012], [.005, .085], [.022, .1], [.038, .14], [.033, .185], [.03, .183], [.034, .14], [0, .11]], 10);
}

export const tastingTable: Builder = (prop, { L, W, H }) => {
  const depth = L, length = W;
  const planks = 5, plank = depth / planks;
  for (let i = 0; i < planks; i++) {
    const tint = ['#43291a', '#3b2416', '#4a2f1d', '#3f2718', '#452b1b'][i];
    prop.box('wood', tint, [-depth / 2 + plank * (i + .5), 0, H - .035], [plank - .012, length, .07], .012);
  }
  for (const side of [-1, 1]) {
    const y = side * (length / 2 - .34);
    prop.box('wood', WALNUT, [0, side * (length / 2 - .035), H - .037], [depth + .006, .07, .078], .014);
    for (const x of [-depth / 2 + .2, depth / 2 - .2]) {
      prop.lathe('wood', WALNUT, [x, y, 0], [[.07, 0], [.085, .07], [.05, .14], [.068, .3], [.075, .38], [.042, .5], [.05, H - .12], [.075, H - .07]], 12);
    }
    prop.box('wood', WALNUT, [0, y, .045], [depth - .2, .12, .09], .025);
    prop.box('wood', WALNUT, [0, y, H - .12], [depth - .22, .1, .1], .015);
  }
  prop.box('wood', WALNUT, [0, 0, .25], [.12, length - .68, .08], .02);

  // Table lamp toward the east end, with bottles, glasses and a tray (dressing, inferred).
  const lx = depth * .34, ly = length * .29;
  prop.lathe('metal', BRASS, [lx, ly, H], [[0, 0], [.12, 0], [.11, .035], [.035, .06], [.022, .2], [.038, .25], [.016, .31], [.016, .34]], 16);
  prop.lathe('glow', WARM, [lx, ly, H + .28], [[.19, 0], [.105, .19]], 18);
  prop.lathe('glow', '#fff0cf', [lx, ly, H + .29], [[0, 0], [.175, .001]], 18);
  prop.lathe('metal', BRASS, [lx, ly, H + .47], [[.108, 0], [.02, .02], [0, .05]], 14);
  prop.slab('wood', OAK_LIGHT, [[-.28, -.55], [.28, -.55], [.28, .05], [-.28, .05]], H, H + .028, .01);
  for (const [x, y] of [[-.13, -.42], [.1, -.3], [-.02, -.12]] as const) glassware(prop, x, y, H + .028);
  for (const [x, y, tone] of [[-.38, .3, '#173a22'], [.14, -.82, '#3b1a12'], [-.1, 1.02, '#173a22']] as const) {
    prop.lathe('glass', tone, [x, y, H], [[0, 0], [.04, .004], [.042, .19], [.015, .25], [.015, .31], [0, .31]], 12);
    prop.lathe('paint', '#d9d2bc', [x, y, H + .06], [[.0435, 0], [.0435, .08]], 12);
  }
};

export const sinkUnit: Builder = (prop, { L, W, H }) => {
  const depth = L, width = W, front = depth / 2;
  prop.box('matte', '#201610', [-.03, 0, .05], [depth - .14, width - .08, .1], .006);
  prop.box('wood', '#5a4330', [-.02, 0, (.1 + H - .06) / 2], [depth - .06, width - .03, H - .16], .008);
  for (let i = 0; i < 3; i++) {
    const y = (i - 1) * width / 3;
    prop.box('wood', '#6b5039', [front - .045, y, .41], [.026, width / 3 - .07, .52], .006);
    prop.box('wood', '#745a41', [front - .045, y, .745], [.026, width / 3 - .07, .11], .006);
    for (const z of [.745, .55]) prop.rod('metal', BRASS, [front - .032, y + .07, z], [front - .004, y + .07, z], .016, .022, 10);
  }
  // Stone top framing a recessed basin.
  const basinW = .6, basinD = Math.min(.55, depth - .42), basinY = width * .17, z = H - .03;
  const basinX = front - .14 - basinD / 2;
  const slab = (x0: number, x1: number, y0: number, y1: number) =>
    prop.box('paint', STONE, [(x0 + x1) / 2, (y0 + y1) / 2, z], [x1 - x0, y1 - y0, .06], .012);
  slab(-depth / 2, basinX - basinD / 2, -width / 2, width / 2);
  slab(basinX + basinD / 2, front, -width / 2, width / 2);
  slab(basinX - basinD / 2, basinX + basinD / 2, -width / 2, basinY - basinW / 2);
  slab(basinX - basinD / 2, basinX + basinD / 2, basinY + basinW / 2, width / 2);
  prop.box('paint', '#aeb4b4', [basinX, basinY, H - .19], [basinD + .03, basinW + .03, .025], .006);
  for (const side of [-1, 1]) {
    prop.box('paint', '#dfe2df', [basinX + side * basinD / 2, basinY, H - .1], [.025, basinW, .17], .006);
    prop.box('paint', '#dfe2df', [basinX, basinY + side * basinW / 2, H - .1], [basinD, .025, .17], .006);
  }
  prop.rod('metal', IRON, [basinX, basinY, H - .178], [basinX, basinY, H - .17], .035, .035, 14);
  const tap = basinX - basinD / 2 - .09;
  prop.tube('metal', '#c9ced1', [[tap, basinY, H], [tap, basinY, H + .27], [tap + .24, basinY, H + .27], [tap + .24, basinY, H + .18]], .022, .1);
  for (const side of [-1, 1]) prop.lathe('metal', BRASS, [tap, basinY + side * .13, H], [[.03, 0], [.022, .05], [.04, .07], [0, .085]], 10);
  prop.box('paint', '#b9b2a0', [-depth / 2 + .02, 0, H + .1], [.035, width - .02, .2], .006);
  for (const [dx, dy, r] of [[-.1, -.45, .12], [.16, -.62, .1]] as const) {
    prop.lathe('paint', '#e4e0d3', [dx, dy * width / 1.8, H], [[0, 0], [r * .75, 0], [r, .06], [r * .92, .16], [r * .55, .2], [r * .6, .23], [0, .23]], 18);
  }
};

export const sideboard: Builder = (prop, { L, W, H, variant }) => {
  const depth = L, width = W, front = depth / 2;
  const tone = variant ? '#634228' : '#31231b', face = variant ? '#744f31' : '#3f2d22';
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('wood', tone, [x * (depth / 2 - .08), y * (width / 2 - .07), .06], [.08, .08, .12], .015);
  prop.box('wood', tone, [-.015, 0, (.11 + H - .05) / 2], [depth - .05, width - .04, H - .16], .012);
  prop.box('wood', face, [0, 0, H - .025], [depth, width, .05], .014);
  const doors = width > 1.1 ? 3 : 2;
  for (let i = 0; i < doors; i++) {
    const w = (width - .1) / doors, y = -width / 2 + .05 + w * (i + .5);
    prop.box('wood', face, [front - .032, y, H - .17], [.022, w - .04, .15], .006);
    prop.box('wood', face, [front - .032, y, (H - .28 + .15) / 2], [.022, w - .04, H - .43], .006);
    prop.box('wood', tone, [front - .02, y, (H - .28 + .15) / 2], [.012, w - .15, H - .56], .004);
    prop.rod('metal', BRASS, [front - .02, y - .06, H - .17], [front + .005, y - .06, H - .17], .014, .02, 8);
    prop.rod('metal', BRASS, [front - .02, y + w * .3, .45], [front + .005, y + w * .3, .45], .014, .02, 8);
  }
};

export const armchair: Builder = (prop, { L, W, H }) => {
  const depth = L, width = W;
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    prop.rod('wood', WALNUT, [x * (depth / 2 - .11), y * (width / 2 - .11), 0], [x * (depth / 2 - .13), y * (width / 2 - .13), .14], .028, .045);
  }
  prop.box('matte', LEATHER, [.02, 0, .24], [depth - .08, width - .06, .22], .06);
  prop.box('matte', '#472d25', [.11, 0, .41], [depth - .34, width - .38, .15], .065);
  prop.box('matte', LEATHER, [-depth / 2 + .15, 0, .62], [.24, width - .14, H - .34], .1, 0, -.12);
  prop.box('matte', '#472d25', [-depth / 2 + .29, 0, .66], [.13, width - .42, H - .5], .06, 0, -.12);
  for (const side of [-1, 1]) {
    const y = side * (width / 2 - .11);
    prop.box('matte', LEATHER, [.04, y, .42], [depth - .2, .16, .24], .05);
    prop.rod('matte', LEATHER, [-depth / 2 + .2, y, .56], [depth / 2 - .08, y, .56], .11, .11, 16);
    prop.lathe('matte', '#472d25', [depth / 2 - .08, y, .45], [[0, 0], [.08, .02], [.09, .2], [0, .22]], 12);
  }
};

export const radiator: Builder = (prop, { L, W, H }) => {
  const count = Math.max(4, Math.floor(W / .085));
  const pitch = W / count;
  for (let i = 0; i < count; i++) {
    const y = -W / 2 + pitch * (i + .5);
    prop.loft('metal', '#8d8f8c', [-pitch * .3, pitch * .3].map(dy => section(0, L * .36, .1, H, .95, 0)
      .map(p => new THREE.Vector3(p.y, y + dy, p.z))));
  }
  for (const z of [.17, H - .1]) prop.rod('metal', '#77797a', [0, -W / 2 - .02, z], [0, W / 2 + .02, z], .03);
  for (const side of [-1, 1]) {
    prop.box('metal', IRON, [0, side * (W / 2 - pitch), .05], [L * .6, .045, .1], .01);
    prop.tube('metal', '#8a5a39', [[0, side * (W / 2), .17], [0, side * (W / 2 + .06), .17], [0, side * (W / 2 + .06), 0]], .017, .04);
  }
};

/** Caged wall lantern; the emissive core stands in for a light the scene does not add. */
export const lantern: Builder = (prop, { L, H }) => {
  const wall = -L / 2;
  prop.box('metal', IRON, [wall + .02, 0, H + .02], [.035, .13, .28], .012);
  prop.tube('metal', IRON, [[wall + .03, 0, H + .1], [wall + .12, 0, H + .24], [wall + .2, 0, H + .17]], .014, .06);
  const x = wall + .2;
  prop.lathe('metal', IRON, [x, 0, H + .07], [[0, .11], [.03, .1], [.105, .02], [.095, 0]], 8);
  prop.lathe('glow', WARM, [x, 0, H - .13], [[0, 0], [.055, .02], [.07, .1], [.055, .18], [0, .2]], 8);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    prop.rod('metal', IRON, [x + Math.cos(a) * .082, Math.sin(a) * .082, H - .14], [x + Math.cos(a) * .082, Math.sin(a) * .082, H + .08], .009);
  }
  prop.lathe('metal', IRON, [x, 0, H - .17], [[0, 0], [.04, .01], [.095, .035], [.085, .05]], 8);
};

/** Caged lamp hung from the ceiling; H is the middle of its glass, above standing heads. */
export const hangingLamp: Builder = (prop, { L, H }) => {
  const r = L / 2 * .62;
  prop.rod('metal', IRON, [0, 0, H + .1], [0, 0, H + .17], .008);
  prop.lathe('metal', IRON, [0, 0, H + .04], [[0, .07], [r * .45, .06], [r, .012], [r * .9, 0]], 10);
  prop.lathe('glow', WARM, [0, 0, H - .1], [[0, 0], [r * .5, .015], [r * .62, .075], [r * .5, .14], [0, .15]], 10);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    prop.rod('metal', IRON, [Math.cos(a) * r * .8, Math.sin(a) * r * .8, H - .11], [Math.cos(a) * r * .8, Math.sin(a) * r * .8, H + .05], .007);
  }
  prop.lathe('metal', IRON, [0, 0, H - .14], [[0, 0], [r * .4, .008], [r * .9, .028], [r * .8, .04]], 10);
};

export const crockery: Builder = (prop, { L, W, H }) => {
  for (const [y, k] of [[-W * .24, 1], [W * .24, .84]] as const) {
    const r = Math.min(L, W / 2) * .44 * k, h = H * k;
    prop.lathe('paint', '#d8d3c4', [0, y, 0], [[0, 0], [r * .8, 0], [r, h * .2], [r, h * .7], [r * .55, h * .86], [r * .62, h], [r * .4, h], [0, h * .9]], 18);
    prop.lathe('paint', '#6a5a45', [0, y, h * .55], [[r * 1.012, 0], [r * 1.012, h * .08]], 18);
  }
};

export const redBench: Builder = (prop, { L, W, H }) => {
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('wood', '#4c1f1a', [x * (L / 2 - .05), y * (W / 2 - .06), (H - .07) / 2], [.06, .07, H - .07], .01);
  for (let i = 0; i < 3; i++) prop.box('wood', '#8a2f27', [-L / 2 + L * (i + .5) / 3, 0, H - .035], [L / 3 - .015, W, .06], .012);
  prop.box('wood', '#6e251f', [0, 0, H - .13], [L - .08, W - .08, .09], .01);
};

export const wallTrim: Builder = (prop, { L, W, H }) => {
  prop.box('wood', '#b9b3a3', [0, 0, H / 2], [L * .7, W, H], .015);
};

export const wallVent: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .035;
  prop.box('paint', '#c9ccc6', [x, 0, H], [.045, W, .34], .012);
  prop.box('matte', '#33383b', [x + .022, 0, H], [.012, W - .08, .26], .004);
  for (let i = 0; i < 5; i++) prop.box('paint', '#c9ccc6', [x + .032, 0, H - .1 + i * .05], [.016, W - .1, .018], .004, 0, .35);
};
