/**
 * Upper-floor models: the games room, aviator room, trophy room, astronomy room, study and
 * master suite. Local frame: +X front, +Y left, +Z up, origin on the floor at the centre.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3 } from '../../props/kit.ts';

const WALNUT = '#4a2a19', WALNUT_PALE = '#7b4b2a', LINEN = '#e8e2d2', CRIMSON = '#7c1f24', GILT = '#c79a3e',
  BRASS = '#b58f45', LEATHER = '#241a17', FELT = '#1f5a3c', SPRUCE = '#b88a52', CANVAS = '#d6c9a3', IRON = '#232426';

const chipGeometry = () => new THREE.CylinderGeometry(.035, .035, .012, 10).rotateX(Math.PI / 2);

/**
 * A U-shaped bar, open toward +X: a padded front at -X and two returns, with a pale top,
 * a brass foot rail and glasses.
 */
export const horseshoeBar: Builder = (prop, { L, W, H }) => {
  const top = Math.min(1.08, H), d = Math.min(.55, L * .3);
  const r = d * .9;
  const outer: [number, number][] = [[L / 2, -W / 2], [-L / 2 + r, -W / 2], [-L / 2, -W / 2 + r], [-L / 2, W / 2 - r],
    [-L / 2 + r, W / 2], [L / 2, W / 2], [L / 2, W / 2 - d], [-L / 2 + d, W / 2 - d], [-L / 2 + d, -W / 2 + d], [L / 2, -W / 2 + d]];
  const inset = (k: number): [number, number][] => outer.map(([x, y]) => [x * (1 - k / L * 2), y * (1 - k / W * 2)]);
  prop.slab('wood', WALNUT, inset(.07), 0, top - .1, .02);
  prop.slab('rubber', LEATHER, outer, top - .1, top - .05, .02);
  prop.slab('paint', '#e6d9b8', inset(.04), top - .05, top, .014);
  prop.tube('metal', BRASS, [[L / 2 - .1, -W / 2 - .05, .2], [-L / 2 + r, -W / 2 - .05, .2], [-L / 2 - .05, -W / 2 + r, .2],
    [-L / 2 - .05, W / 2 - r, .2], [-L / 2 + r, W / 2 + .05, .2], [L / 2 - .1, W / 2 + .05, .2]], .025, .1, 8);
  for (let i = 0; i < 9; i++) {
    const y = -W / 2 + .5 + i * (W - 1) / 8;
    prop.box('metal', BRASS, [-L / 2 - .02, y, top * .45], [.04, .03, top * .6], .008);
  }
  for (let i = 0; i < 6; i++) {
    const y = -W / 2 + .45 + i * (W - .9) / 5;
    prop.lathe('glass', '#dbe6ec', [-L / 2 + d * .5, y, top], [[0, .002], [.04, .002], [.008, .018], [.008, .08], [.045, .11], [.05, .17]], 9);
    if (i % 2) prop.lathe('glass', '#7a3b12', [-L / 2 + d * .5, y + .15, top], [[0, .002], [.055, .002], [.055, .19], [.018, .23], [.018, .31], [0, .31]], 10);
  }
  // Taps on one return.
  for (let i = 0; i < 3; i++) {
    const x = -L / 2 + d + .2 + i * .22;
    prop.rod('metal', BRASS, [x, W / 2 - d * .5, top], [x, W / 2 - d * .5, top + .22], .022, .022, 8);
    prop.box('wood', WALNUT, [x, W / 2 - d * .5, top + .27], [.05, .05, .12], .018);
  }
};

/** A back bar: cupboards, a mirror and shelves of bottles. Back at -X. */
export const backBar: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  prop.box('wood', WALNUT, [0, 0, .46], [L, W, .92], .02);
  prop.box('wood', WALNUT_PALE, [.02, 0, .95], [L + .04, W + .04, .06], .016);
  const bays = Math.max(3, Math.round(W / .8));
  for (let i = 0; i < bays; i++) {
    const y = -W / 2 + (i + .5) * W / bays;
    prop.box('wood', WALNUT_PALE, [L / 2 + .006, y, .48], [.02, W / bays - .1, .68], .006);
    prop.box('metal', GILT, [L / 2 + .024, y + W / bays * .32, .5], [.02, .025, .12], .006);
  }
  prop.box('wood', WALNUT, [back + .04, 0, (H + .98) / 2], [.08, W, H - .98], .014);
  prop.box('glass', '#9fb6c4', [back + .085, 0, (H + .98) / 2], [.012, W - .2, H - 1.14], .003);
  for (const z of [1.28, 1.62]) if (z < H - .15) {
    prop.box('glass', '#cfe0ea', [back + .18, 0, z], [.2, W - .12, .025], .004);
    for (let y = -W / 2 + .14, i = 0; y < W / 2 - .1; y += .13, i++) {
      prop.lathe('glass', ['#7a3b12', '#1f4a2a', '#c99b3a', '#cfe0ea', '#6a1622'][Math.floor(noise(i, z * 10) * 5)],
        [back + .18, y, z + .012], [[0, 0], [.045, 0], [.045, .17], [.016, .22], [.016, .29], [0, .29]], 8);
    }
  }
  prop.box('wood', WALNUT, [back + .12, 0, H - .03], [.24, W + .06, .08], .02);
};

/** A round poker table with a green cloth, cards, chips and a padded rim. */
export const pokerTable: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2, top = Math.min(.78, H);
  prop.lathe('wood', WALNUT, [0, 0, 0], [[0, .002], [r * .55, .002], [r * .2, .08], [r * .14, top - .12], [r * .4, top - .08], [0, top - .08]], 12);
  prop.lathe('wood', WALNUT_PALE, [0, 0, top - .08], [[0, 0], [r, 0], [r, .07], [0, .07]], 8);
  prop.lathe('matte', FELT, [0, 0, top - .01], [[0, 0], [r * .8, 0], [r * .8, .014], [0, .014]], 8);
  prop.tube('rubber', LEATHER, Array.from({ length: 8 }, (_, i) => {
    const a = i / 8 * Math.PI * 2;
    return [Math.cos(a) * r * .9, Math.sin(a) * r * .9, top + .012] as P3;
  }), .06, .1, 8, true);
  for (let p = 0; p < 4; p++) {
    const a = p / 4 * Math.PI * 2 + .4;
    for (let k = 0; k < 2; k++) prop.box('paint', LINEN, [Math.cos(a) * r * .58 + k * .05, Math.sin(a) * r * .58 + k * .02, top + .01 + k * .002],
      [.11, .08, .004], .001, a + k * .3);
    for (let i = 0; i < 5; i++) prop.instance('villa-chip', chipGeometry, 'paint', ['#b23a2a', '#2f5d8c', '#e8e2d2', '#232426'][p],
      matrix(Math.cos(a + .35) * r * .45, Math.sin(a + .35) * r * .45, top + .012 + i * .012));
  }
  for (let i = 0; i < 3; i++) prop.box('paint', LINEN, [(i - 1) * .1, 0, top + .01], [.075, .1, .004], .001);
};

/** A two-bladed wooden aircraft propeller on a display cradle; blades cross in plan. */
export const propeller: Builder = (prop, { L, W, H }) => {
  const z = Math.min(H, .9), r = Math.min(L, W) / 2;
  prop.box('wood', WALNUT, [0, 0, .06], [r * 1.1, r * 1.1, .12], .02, Math.PI / 4);
  prop.rod('wood', WALNUT, [0, 0, .12], [0, 0, z - .1], .07, .05, 10);
  for (const [yaw, length, tone] of [[Math.PI / 4, r * 2.6, SPRUCE], [-Math.PI / 4, r * 2, '#8d6038']] as const) {
    for (const s of [-1, 1]) {
      const c = Math.cos(yaw), n = Math.sin(yaw), reach = s * length / 2;
      prop.loft('wood', tone, [.08, .3, .65, .9, 1].map((t, i) => {
        const half = [.05, .11, .14, .11, .02][i], thick = [.05, .035, .025, .018, .008][i];
        return Array.from({ length: 8 }, (_, j) => {
          const a = j / 8 * Math.PI * 2, across = Math.cos(a) * half, up = Math.sin(a) * thick;
          return new THREE.Vector3(c * reach * t - n * across, n * reach * t + c * across, z + up + across * s * .25);
        });
      }));
      prop.box('paint', CRIMSON, [c * reach * .88, n * reach * .88, z + .02], [length * .03, .2, .025], .006, yaw);
    }
  }
  prop.lathe('metal', BRASS, [0, 0, z - .08], [[0, 0], [.13, 0], [.13, .1], [.08, .19], [0, .22]], 14);
};

/** A bare aircraft wing on trestles: two spars, ribs and a half-laid canvas skin. It lies along X. */
export const planeWing: Builder = (prop, { L, W, H }) => {
  const z = Math.min(.82, H);
  const trestle = (x: number) => {
    for (const s of [-1, 1]) prop.rod('wood', WALNUT, [x, s * W * .46, 0], [x, s * W * .2, z - .08], .03, .025, 8);
    prop.box('wood', WALNUT, [x, 0, z - .08], [.08, W * .7, .05], .012);
  };
  trestle(-L * .28);
  trestle(L * .28);
  for (const y of [-W * .3, W * .18]) prop.box('wood', SPRUCE, [0, y, z], [L * .96, .06, .09], .016);
  const ribs = Math.max(5, Math.round(L / .28));
  for (let i = 0; i < ribs; i++) {
    const x = -L / 2 + (i + .5) * L / ribs;
    prop.side('wood', '#c99c62', [[-.015, 0], [.015, 0], [.015, .02], [-.015, .02]], W * .86, .003);
    prop.parts[prop.parts.length - 1].geometry.translate(x, 0, z + .05);
    prop.box('wood', '#c99c62', [x, -W * .46, z + .035], [.03, .1, .04], .012);
  }
  prop.tube('wood', SPRUCE, [[-L / 2, -W * .4, z + .06], [-L / 2 - .02, 0, z + .06], [-L / 2, W * .4, z + .06], [L / 2 - .2, W * .44, z + .06],
    [L / 2, 0, z + .06], [L / 2 - .2, -W * .44, z + .06], [-L / 2, -W * .4, z + .06]], .022, .18, 6);
  prop.box('matte', CANVAS, [-L * .24, -.02, z + .076], [L * .46, W * .78, .012], .004);
  prop.lathe('paint', CRIMSON, [-L * .24, 0, z + .08], [[0, 0], [W * .2, 0], [W * .2, .006], [0, .006]], 18);
  prop.lathe('paint', LINEN, [-L * .24, 0, z + .087], [[0, 0], [W * .11, 0], [W * .11, .004], [0, .004]], 18);
};

/** Parts of an airframe being restored: a fuselage section, a wheel and a tail fin on a bench. */
export const planeParts: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.75, H);
  for (const x of [-L / 2 + .1, L / 2 - .1]) for (const y of [-W / 2 + .1, W / 2 - .1]) {
    prop.box('wood', WALNUT, [x, y, (top - .06) / 2], [.09, .09, top - .06], .016);
  }
  prop.box('wood', WALNUT_PALE, [0, 0, top - .03], [L, W, .06], .014);
  const r = Math.min(W * .28, .3);
  for (let i = 0; i < 5; i++) {
    const x = -L * .34 + i * L * .14, k = 1 - i * .11;
    prop.tube('wood', SPRUCE, Array.from({ length: 10 }, (_, j) => {
      const a = j / 10 * Math.PI * 2;
      return [x, -W * .1 + Math.cos(a) * r * k, top + r + Math.sin(a) * r * k] as P3;
    }), .018, .05, 6, true);
  }
  for (let j = 0; j < 4; j++) {
    const a = j / 4 * Math.PI * 2 + .4;
    prop.rod('wood', SPRUCE, [-L * .34, -W * .1 + Math.cos(a) * r, top + r + Math.sin(a) * r],
      [L * .22, -W * .1 + Math.cos(a) * r * .56, top + r + Math.sin(a) * r * .56], .012, .012, 6);
  }
  prop.slab('matte', CRIMSON, [[L * .24, W * .1], [L * .47, W * .12], [L * .44, W * .36], [L * .3, W * .44]], top, top + .03);
  prop.rod('rubber', IRON, [L * .34, -W * .26, top], [L * .34, -W * .26, top + .09], .17, .17, 16);
  prop.rod('metal', BRASS, [L * .34, -W * .26, top + .09], [L * .34, -W * .26, top + .11], .07, .07, 10);
  for (let i = 0; i < 4; i++) prop.rod('metal', '#9aa0a6', [-L * .4 + i * .1, W * .3, top + .012], [-L * .28 + i * .1, W * .42, top + .012], .012, .012, 6);
};

/** A brass refracting telescope on a tripod, aimed up toward +X. */
export const telescope: Builder = (prop, { L, W, H }) => {
  const z = H * .66;
  const r = Math.min(W * .48, .5);
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + Math.PI / 3;
    prop.rod('wood', WALNUT, [Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, z - .1], .026, .034, 8);
    prop.rod('metal', BRASS, [Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(a) * r * .9, Math.sin(a) * r * .9, z * .1], .036, .034, 8);
  }
  prop.lathe('metal', BRASS, [0, 0, z - .16], [[0, 0], [.08, 0], [.05, .06], [.07, .14], [0, .16]], 12);
  const half = Math.min(L / 2 - .05, .8), rise = Math.min(H - z - .1, half * .5);
  const at = (t: number): P3 => [t * half, 0, z + t * rise];
  prop.rod('metal', BRASS, at(-.8), at(.7), .085, .11, 18);
  prop.rod('metal', GILT, at(.66), at(1), .13, .13, 18);
  prop.rod('glass', '#2b4560', at(.99), at(1.02), .11, .11, 18);
  prop.rod('metal', IRON, at(-1), at(-.8), .03, .045, 10);
  for (const t of [-.5, .1]) prop.rod('wood', WALNUT, at(t), at(t + .1), .104, .106, 18);
  prop.rod('metal', BRASS, [-half * .5, .13, z - rise * .5 + .08], [half * .05, .13, z + rise * .05 + .08], .028, .028, 8);
};

/** A four-poster bed with a canopy frame, turned posts and a gold-striped cover. +X is the foot. */
export const canopyBed: Builder = (prop, { L, W, H }) => {
  const head = -L / 2, deck = .5;
  prop.box('wood', WALNUT, [0, 0, .24], [L - .08, W - .08, .28], .025);
  prop.box('matte', LINEN, [0, 0, deck - .02], [L - .14, W - .14, .24], .07);
  prop.box('matte', '#d8b45c', [L * .14, 0, deck + .11], [L * .66, W - .1, .05], .02);
  for (const y of [-W * .3, 0, W * .3]) prop.box('matte', '#b88a2e', [L * .14, y, deck + .14], [L * .66, W * .07, .012], .004);
  prop.box('matte', CRIMSON, [L * .34, 0, deck + .155], [L * .16, W - .06, .04], .016);
  for (const y of [-W * .22, W * .22]) prop.box('matte', '#f4f0e6', [head + .36, y, deck + .18], [.36, W * .36, .14], .065);
  prop.box('matte', CRIMSON, [head + .6, 0, deck + .16], [.16, W * .5, .1], .045);
  prop.box('wood', WALNUT, [head + .06, 0, .78], [.09, W - .12, .72], .03);
  prop.box('wood', WALNUT_PALE, [head + .11, 0, .82], [.02, W - .4, .42], .008);
  prop.box('wood', WALNUT, [L / 2 - .06, 0, .44], [.08, W - .12, .34], .025);
  for (const x of [head + .07, L / 2 - .07]) for (const y of [-W / 2 + .07, W / 2 - .07]) {
    prop.rod('wood', WALNUT, [x, y, 0], [x, y, H], .055, .04, 10);
    for (const z of [.7, H * .72]) prop.lathe('wood', WALNUT_PALE, [x, y, z], [[0, 0], [.075, .03], [.045, .08], [0, .1]], 10);
    prop.lathe('metal', GILT, [x, y, H], [[0, 0], [.05, .02], [.02, .08], [0, .1]], 8);
  }
  for (const y of [-W / 2 + .07, W / 2 - .07]) {
    prop.box('wood', WALNUT, [0, y, H - .06], [L - .14, .06, .07], .016);
    prop.box('matte', CRIMSON, [0, y, H - .15], [L - .2, .025, .14], .008);
    prop.box('matte', CRIMSON, [head + .17, y, H * .55], [.14, .07, H * .72], .03);
  }
  for (const x of [head + .07, L / 2 - .07]) prop.box('wood', WALNUT, [x, 0, H - .06], [.07, W - .14, .07], .016);
  prop.box('matte', CRIMSON, [head + .09, 0, H - .15], [.025, W - .2, .14], .008);
};

/** A rail of hanging clothes over shoe shelves. Back at -X, it runs along Y. */
export const clothesRail: Builder = (prop, { L, W, H }) => {
  const back = -L / 2;
  prop.box('wood', WALNUT, [back + .025, 0, H / 2], [.05, W, H], .01);
  for (const y of [-W / 2 + .03, 0, W / 2 - .03]) prop.box('wood', WALNUT, [-.02, y, H / 2], [L - .06, .05, H], .012);
  for (const z of [.08, .34, H - .06]) prop.box('wood', WALNUT_PALE, [0, 0, z], [L, W, .045], .01);
  prop.rod('metal', GILT, [back + L * .55, -W / 2 + .06, H - .3], [back + L * .55, W / 2 - .06, H - .3], .018, .018, 8);
  const tones = ['#2b3a52', '#6b2b2b', '#c9bda3', '#3d4a3a', '#1f1f22', '#8a6a44'];
  for (let y = -W / 2 + .16, i = 0; y < W / 2 - .12; y += .13, i++) {
    if (Math.abs(y) < .09) continue;
    prop.box('matte', tones[Math.floor(noise(i, 2) * tones.length)], [back + L * .55, y, H - .76 - noise(i, 3) * .08],
      [L * .68, .085, .84], .035);
  }
  for (let y = -W / 2 + .2, i = 0; y < W / 2 - .12; y += .24, i++) {
    for (const s of [-.055, .055]) prop.box('rubber', i % 2 ? '#3a2416' : '#1c1c1e', [.04, y + s, .15], [.24, .09, .09], .035);
  }
  for (let y = -W / 2 + .24, i = 0; y < W / 2 - .2; y += .42, i++) {
    prop.box('matte', tones[(i + 2) % tones.length], [-.02, y, H + .07], [L * .62, .32, .18], .05);
  }
};

/** Loose papers, folded maps and a few books spread over the floor around a small case. */
export const paperPile: Builder = (prop, { L, W, H }) => {
  for (let i = 0; i < 34; i++) {
    prop.box('matte', i % 5 ? LINEN : '#c9b37a', [(noise(i, 1) - .5) * (L - .34), (noise(i, 2) - .5) * (W - .34), .006 + i * .0016],
      [.28, .2, .004], .001, noise(i, 3) * 6);
  }
  prop.box('rubber', '#5a3018', [-L * .12, W * .1, .18], [L * .42, W * .3, .26], .04, .4);
  prop.box('metal', BRASS, [-L * .12, W * .1, .315], [L * .34, .04, .012], .003, .4);
  for (let i = 0; i < 5; i++) prop.box('paint', ['#7c1f24', '#24405c', '#2f5236'][i % 3], [L * .2, -W * .18, .09 + i * .07],
    [.34 - i * .02, .24, .065], .012, noise(i, 4) * .7);
  prop.rod('paint', '#d9c89a', [-L * .34, -W * .3, .05], [L * .02, -W * .36, .05], .045, .045, 10);
  if (H > .45) prop.lathe('metal', BRASS, [L * .2, -W * .18, .44], [[0, 0], [.08, 0], [.02, .04], [.02, H - .46], [0, H - .45]], 10);
};
