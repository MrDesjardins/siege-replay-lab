import * as THREE from 'three';
import { noise, type Builder, type P3, type Prop } from './kit.ts';

const CARTON = '#a47a4c', TAPE = '#c9b183', TIMBER = '#8f6b43', TIMBER_DARK = '#5f442b', DARK = '#24262a', ALLOY = '#b3b8bb';

function carton(prop: Prop, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, color = CARTON) {
  prop.box('matte', color, [x, y, z + sz / 2], [sx, sy, sz], .016, yaw);
  prop.box('matte', TAPE, [x, y, z + sz + .002], [sx * .96, .06, .006], .002, yaw);
  prop.box('matte', '#d9d3c4', [x + Math.cos(yaw) * (sx / 2 + .002), y + Math.sin(yaw) * (sx / 2 + .002), z + sz * .55],
    [.006, sy * .34, sz * .3], .001, yaw);
}

export const woodBench: Builder = (prop, { L, W, H }) => {
  const front = L / 2;
  prop.box('matte', DARK, [-.04, 0, .045], [L - .2, W - .1, .09], .008);
  prop.box('wood', '#7b5632', [-.02, 0, (.09 + H - .06) / 2], [L - .08, W - .05, H - .15], .012);
  prop.box('wood', '#9a7148', [0, 0, H - .03], [L, W, .06], .016);
  for (let i = 0; i < 3; i++) {
    const y = -W / 2 + W * (i + .5) / 3;
    prop.box('wood', '#8a6238', [front - .03, y, H - .19], [.025, W / 3 - .07, .14], .006);
    prop.box('wood', '#8a6238', [front - .03, y, (H - .3 + .14) / 2], [.025, W / 3 - .07, H - .45], .006);
    prop.box('metal', ALLOY, [front - .008, y, H - .19], [.02, .13, .022], .005);
  }
  // Orange equipment case on top, with a few workshop items.
  prop.box('paint', '#e07a1f', [.02, -W * .28, H + .09], [.36, .5, .18], .045, .12);
  prop.box('matte', DARK, [.02, -W * .28, H + .185], [.07, .24, .03], .01, .12);
  prop.lathe('paint', '#5d6d78', [-.05, W * .16, H], [[0, 0], [.09, 0], [.09, .2], [.06, .23], [.025, .28], [0, .28]], 14);
  prop.box('wood', TIMBER_DARK, [.05, W * .34, H + .07], [.34, .28, .14], .012, -.15);
};

export const greyBench: Builder = (prop, { L, W, H }) => {
  prop.box('paint', '#7d848a', [0, 0, H - .035], [L, W, .07], .018);
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('metal', DARK, [x * (L / 2 - .07), y * (W / 2 - .06), (H - .07) / 2], [.055, .055, H - .07], .008);
  prop.box('metal', '#4a5056', [0, 0, .16], [L - .14, W - .1, .03], .006);
  prop.lathe('paint', '#d98f86', [-L * .28, 0, H], [[0, 0], [.11, 0], [.13, .06], [.08, .12], [0, .13]], 18);
  prop.box('paint', '#3d5061', [L * .2, W * .05, H + .06], [.4, .24, .12], .03, .1);
  prop.box('metal', ALLOY, [L * .2, W * .05, H + .135], [.18, .03, .025], .008, .1);
  prop.box('wood', TIMBER, [L * .05, 0, .24], [L * .55, W * .7, .12], .012);
};

export const drum: Builder = (prop, { L, H }) => {
  const r = L / 2 * .88;
  prop.lathe('paint', '#3c4650', [0, 0, 0], [[0, 0], [r, 0], [r, H], [r * .9, H], [r * .88, H - .02], [0, H - .02]], 18);
  for (const z of [H * .22, H * .72]) prop.lathe('metal', '#656e76', [0, 0, z], [[r, 0], [r * 1.07, .015], [r, .03]], 18);
  prop.lathe('paint', '#d98f86', [0, 0, H - .015], [[0, 0], [r * .45, 0], [r * .4, .04], [0, .045]], 14);
};

export const ledCase: Builder = (prop, { L, W, H, variant }) => {
  const body = variant ? '#dfa31f' : '#a5282a', dark = variant ? '#b07f14' : '#7c1c20';
  prop.box('paint', body, [0, 0, H * .3], [L - .03, W - .03, H * .6 - .008], .05);
  prop.box('paint', body, [0, 0, H * .8], [L - .03, W - .03, H * .4 - .008], .05);
  prop.box('matte', DARK, [0, 0, H * .605], [L - .08, W - .08, .025], .003);
  for (let i = -1; i <= 1; i++) prop.box('paint', dark, [0, i * W * .24, H - .006], [L * .66, W * .1, .02], .008);
  for (const y of [-W * .25, W * .25]) prop.box('metal', ALLOY, [L / 2 - .01, y, H * .62], [.03, .08, .1], .008);
  prop.tube('rubber', '#141517', [[L / 2 - .03, -.14, H * .45], [L / 2 + .035, -.1, H * .45], [L / 2 + .035, .1, H * .45], [L / 2 - .03, .14, H * .45]], .018, .035);
};

/** Pulled drawers stacked on a low crate, with a short chest standing at one end. */
/** A drawer front lying face up: a tan rim around a dark panel, with the sheet's brass knobs. */
function drawerFace(prop: Prop, x: number, y: number, dx: number, dy: number, top: number, color: string,
  knobs: number[] = [0], yaw = 0) {
  prop.box('wood', color, [x, y, top / 2], [dx, dy, top], Math.min(.014, top / 4), yaw);
  prop.box('wood', '#3b2718', [x, y, top + .004], [dx - .09, dy - .09, .01], .002, yaw);
  for (const offset of knobs) prop.rod('metal', '#d8b668', [x, y + offset, top + .008], [x, y + offset, top + .03], .022, .036, 10);
}

export const drawerPile: Builder = (prop, { L, W, H }) => {
  // Positions are sheet pixels inside the traced 43.5 x 26 px frame (centre 952.25, 734); local +X is west, +Y south.
  const at = (sx: number, sy: number): [number, number] => [(952.25 - sx) / 43.5 * L, (sy - 734) / 26 * W];
  const along = (px: number) => px / 43.5 * L, across = (px: number) => px / 26 * W;
  // Kept low and flat: saved players walk right up to and past it at floor height.
  prop.box('wood', '#2c1d12', [0, 0, .01], [along(43), across(25), .02], .004);
  for (const side of [-1, 1]) {
    prop.box('wood', TIMBER_DARK, [0, side * (across(25) / 2 - .025), .035], [along(43), .05, .07], .01);
    prop.box('wood', TIMBER_DARK, [side * (along(43) / 2 - .025), 0, .035], [.05, across(25) - .1, .07], .01);
  }
  const face = (sx: number, sy: number, a: number, c: number, top: number, color: string, knobs?: number[], yaw?: number) =>
    drawerFace(prop, ...at(sx, sy), along(a), across(c), top * H, color, knobs, yaw);
  face(956.7, 725, 16.6, 7.5, 1, '#96714a');
  face(958, 733.75, 17.2, 7.8, .8, '#86603a');
  face(969.5, 737.5, 6, 15, .7, '#7b5433');
  face(943, 739.4, 17.5, 7.5, .6, '#96714a', [0], -.31);
  face(959, 741.7, 16, 5.6, .45, '#6f4a2c', []);
  // The two small green items printed on the pile.
  for (const [sx, sy, z, yaw] of [[952, 725, 1, .5], [961.9, 741.6, .45, -.4]] as const) {
    prop.box('matte', '#4a7a4c', [...at(sx, sy), z * H + .035], [.13, .1, .045], .015, yaw);
  }
};

/** The chest at the north-east corner of the pile, on its back with three knobs up. */
export const drawerChest: Builder = (prop, { L, W, H }) => {
  drawerFace(prop, 0, 0, L, W, H, '#9a754c', [-W * .22, W * .05, W * .27]);
  prop.box('wood', '#c39d6c', [0, -W / 2 + .07, H + .012], [L, .12, .024], .005);
};

export const openShelving: Builder = (prop, { L, W, H, variant }) => {
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.box('metal', '#4c5257', [x * (L / 2 - .022), y * (W / 2 - .022), H / 2], [.04, .04, H], .006);
  if (W > 1.8) for (const x of [-1, 1]) prop.box('metal', '#4c5257', [x * (L / 2 - .022), 0, H / 2], [.04, .04, H], .006);
  const levels = [.14, H * .38, H * .66, H - .03];
  levels.forEach((z, level) => {
    prop.box('wood', '#8a7052', [0, 0, z], [L, W, .032], .005);
    let y = -W / 2 + .07;
    for (let i = 0; i < 20 && y < W / 2 - .12; i++) {
      const s = variant * 97 + level * 13 + i;
      const span = .16 + noise(s, 1) * .22;
      if (y + span > W / 2 - .05) break;
      const kind = noise(s, 2), cy = y + span / 2, depth = L * (.6 + noise(s, 3) * .26);
      const height = Math.min(.12 + noise(s, 4) * .18, H * .26);
      if (kind < .4) carton(prop, 0, cy, z + .016, depth, span - .03, height, 0, noise(s, 5) > .5 ? CARTON : '#8c6a45');
      else if (kind < .62) {
        const r = Math.min(span / 2 - .015, depth / 2, .09);
        prop.lathe('paint', ['#47667a', '#8c3b30', '#b9bfc2', '#c79a35'][s % 4], [0, cy, z + .016], [[0, 0], [r, 0], [r, height], [r * .9, height + .012], [0, height + .012]], 12);
      } else if (kind < .84) {
        prop.box('paint', ['#3f5563', '#5b6b4a', '#7a3d33'][s % 3], [0, cy, z + .016 + height / 2], [depth, span - .03, height], .03);
        prop.box('matte', DARK, [L * .3, cy, z + .02 + height * .7], [depth * .3, span * .4, .02], .006);
      }
      y += span;
    }
  });
};

export const boxStack: Builder = (prop, { L, W, H }) => {
  // Local -Y is north here (front faces west). Cartons, papers, rolls and a dust cloth.
  carton(prop, -L * .12, -W * .34, 0, L * .62, W * .24, H * .52, .06);
  carton(prop, -L * .15, -W * .35, H * .52, L * .48, W * .2, H * .42, -.16, '#b08657');
  carton(prop, L * .26, -W * .2, 0, L * .34, W * .16, H * .34, .34, '#8c6a45');
  carton(prop, -L * .2, -W * .08, 0, L * .5, W * .2, H * .72, 0);
  for (let i = 0; i < 9; i++) {
    prop.box('matte', i % 3 === 1 ? '#c9c4b4' : '#e3dfd2', [-L * .2 + (noise(i, 1) - .5) * .05, -W * .08 + (noise(i, 2) - .5) * .05, H * .74 + i * .016],
      [.3, .22, .013], .002, (noise(i, 3) - .5) * .5);
  }
  for (const [x, y, z] of [[.02, .06, 0], [-.22, .08, 0], [-.11, .065, .21], [.16, .12, 0]] as const) {
    prop.lathe('matte', '#e6e3da', [x * L * 1.6, y * W, z], [[.035, 0], [.105, 0], [.105, .2], [.035, .2], [.035, .19]], 18);
    prop.lathe('matte', '#8a7a5e', [x * L * 1.6, y * W, z + .002], [[.035, 0], [.035, .2]], 10);
  }
  prop.box('paint', '#6fb6b0', [L * .2, W * .0, .26], [.2, .26, .07], .02, .3);
  prop.box('wood', TIMBER_DARK, [L * .12, W * .02, .11], [L * .55, W * .14, .22], .012);
  // Crumpled dust sheet slumped over the low cartons.
  carton(prop, -L * .14, W * .24, 0, L * .5, W * .18, H * .34, -.12, '#8c6a45');
  const cloth = new THREE.PlaneGeometry(L * .9, W * .34, 22, 20);
  const position = cloth.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    let x = position.getX(i), y = position.getY(i);
    const u = x / (L * .45), v = y / (W * .17);
    // Ragged hem and deep, irregular folds.
    const ragged = 1 - .16 * noise(Math.round(u * 5), Math.round(v * 5)) * Math.max(Math.abs(u), Math.abs(v));
    x *= ragged; y *= ragged;
    const hump = Math.max(0, 1 - ((u + .25) ** 2 * 1.5 + (v + .2) ** 2 * 1.8));
    const fold = Math.abs(Math.sin(u * 7.3 + v * 3.1)) * .055 + Math.abs(Math.sin(u * 3.2 - v * 9.4)) * .045;
    position.setXYZ(i, x, y, .012 + hump * H * .36 + fold * (1 - Math.max(Math.abs(u), Math.abs(v)) * .8));
  }
  cloth.rotateZ(-.14).translate(-L * .05, W * .27, 0);
  cloth.computeVertexNormals();
  prop.add('matte', '#bdb8aa', cloth);
  for (let i = 0; i < 6; i++) {
    prop.box('matte', '#d8d4c6', [L * (.22 + noise(i, 11) * .2), W * (-.02 + noise(i, 12) * .42), .006 + i * .002], [.21, .3, .003], 0, noise(i, 13) * 3);
  }
};

export const cardboard: Builder = (prop, { L, W }) => {
  for (const [x, y, sx, sy, yaw, z] of [[-.2, -.2, .5, .42, .05, .008], [.2, -.22, .5, .3, -.02, .012], [-.15, .25, .42, .44, -.08, .016], [.24, .2, .34, .5, .12, .02]] as const) {
    prop.box('matte', CARTON, [x * L, y * W, z], [sx * L, sy * W, .014], .003, yaw);
    prop.box('matte', '#8c6a45', [x * L, y * W, z + .009], [sx * L * .9, .016, .004], .001, yaw);
  }
};

export const crates: Builder = (prop, { L, W, H }) => {
  const crate = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const put = (dx: number, dy: number, dz: number, size: P3, color: string, roll = 0) =>
      prop.box('wood', color, [x + dx * c - dy * s, y + dx * s + dy * c, z + dz], size, .008, yaw, 0, roll);
    put(0, 0, sz / 2, [sx - .06, sy - .06, sz - .06], '#4a3522');
    for (const i of [-1, 1]) for (const j of [-1, 1]) put(i * (sx / 2 - .03), j * (sy / 2 - .03), sz / 2, [.065, .065, sz], TIMBER_DARK);
    for (let k = 0; k < 3; k++) {
      const h = sz / 3 * (k + .5);
      for (const i of [-1, 1]) {
        put(i * (sx / 2 - .012), 0, h, [.024, sy - .1, sz / 3 - .022], '#a98356');
        put(0, i * (sy / 2 - .012), h, [sx - .1, .024, sz / 3 - .022], '#a98356');
      }
      put(0, (k - 1) * sy / 3, sz - .012, [sx - .03, sy / 3 - .022, .024], '#b08b5e');
    }
    for (const j of [-1, 1]) put(0, j * (sy / 2 + .004), sz / 2, [Math.hypot(sx, sz) * .8, .014, .05], TIMBER_DARK);
  };
  const big = Math.min(L * .8, W * .5);
  crate(0, -W * .22, 0, big, big, H * .56, .06);
  crate(-.02, -W * .2, H * .56, big * .72, big * .72, H * .42, -.2);
  crate(.03, W * .24, 0, big * .9, big * .92, H * .46, -.1);
};

export const barrel: Builder = (prop, { L, H }) => {
  const r = L / 2 * .86;
  prop.lathe('paint', '#23282c', [0, 0, 0], [[0, 0], [r, 0], [r, H], [r * .92, H], [r * .9, H - .03], [0, H - .03]], 24);
  for (const z of [.02, H * .33, H * .66, H - .045]) prop.lathe('metal', '#4b535a', [0, 0, z], [[r, 0], [r * 1.05, .02], [r, .04]], 24);
  for (const [x, y, s] of [[.4, .1, .09], [-.35, -.3, .06]] as const) {
    prop.lathe('metal', '#69737a', [x * r, y * r, H - .03], [[0, 0], [s * r * 6 * .2, 0], [s * r * 6 * .2, .025], [0, .025]], 12);
  }
};

export const wallLamp: Builder = (prop, { L, W, H }) => {
  const wall = -L / 2;
  prop.box('metal', DARK, [wall + .025, 0, H], [.045, W * .5, .2], .012);
  prop.box('metal', DARK, [wall + .085, 0, H], [.09, .06, .05], .01);
  prop.loft('glow', '#ff4a2a', [-W * .36, -W * .3, W * .3, W * .36].map((y, i) => Array.from({ length: 10 }, (_, k) => {
    const a = k / 10 * Math.PI * 2, r = i === 0 || i === 3 ? .035 : .06;
    return new THREE.Vector3(wall + .15 + Math.cos(a) * r, y, H + Math.sin(a) * r);
  })));
  for (const y of [-W * .22, 0, W * .22]) {
    prop.tube('metal', DARK, Array.from({ length: 10 }, (_, i): P3 => [wall + .15 + Math.cos(i / 10 * Math.PI * 2) * .075, y, H + Math.sin(i / 10 * Math.PI * 2) * .075]), .008, .02, 5, true);
  }
};

export const extinguisher: Builder = (prop, { L, H }) => {
  const x = -L / 2 + .12;
  prop.lathe('paint', '#b3261f', [x, 0, H - .42], [[0, 0], [.08, .008], [.085, .04], [.085, .4], [.06, .45], [.03, .48], [0, .48]], 16);
  prop.rod('metal', DARK, [x, 0, H + .05], [x, 0, H + .12], .022);
  prop.box('metal', DARK, [x + .03, 0, H + .12], [.11, .03, .022], .006);
  prop.tube('rubber', '#141517', [[x - .01, .02, H + .09], [x + .06, .1, H + .02], [x + .07, .1, H - .2]], .014, .06);
  prop.box('metal', DARK, [x - .09, 0, H - .1], [.05, .2, .06], .008);
};

export const wallPipe: Builder = (prop, { L, W, H, variant }) => {
  const x = -L / 2 + .09;
  const runs: [number, number, string][] = variant === 2 ? [[H, .045, '#4d5257'], [H - .16, .032, '#7c5034']]
    : [[H, .05, '#585e63'], [H - .2, .034, '#8a5a3c']];
  for (const [z, radius, color] of runs) {
    prop.tube('metal', color, [[x - .09, -W / 2, z], [x, -W / 2 + .1, z], [x, W / 2 - .1, z], [x - .09, W / 2, z]], radius, .08);
  }
  const brackets = Math.max(2, Math.round(W / 1.1));
  for (let i = 0; i <= brackets; i++) {
    const y = -W / 2 + .12 + i * (W - .24) / brackets;
    for (const [z, radius] of runs) {
      prop.box('metal', DARK, [x - .055, y, z], [.1, .03, .03], .004);
      prop.rod('metal', ALLOY, [x, y - .025, z], [x, y + .025, z], radius + .012);
    }
  }
  if (variant !== 2) {
    for (const y of [-W * .28, W * .18]) prop.tube('metal', '#585e63', [[x, y, H], [x + .02, y, H - .2], [x + .02, y, .02]], .038, .09);
    prop.box('paint', '#6c747a', [x - .02, W * .34, H - .55], [.11, .26, .36], .025);
  }
};
