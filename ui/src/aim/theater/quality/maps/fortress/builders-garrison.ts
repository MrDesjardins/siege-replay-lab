/**
 * The garrison's rooms and the fortress itself: command desk, map table, wall arms, parapets,
 * arches, the terrace dome and the tower stairs. Local frame: +X front, +Y left, +Z up.
 */
import * as THREE from 'three';
import { matrix, noise, type Builder, type P3, type Prop } from '../../props/kit.ts';
import { BRASS, CEDAR, COPPER, IVORY, MARBLE, MARBLE_SHADE, TEAL, TERRA, tileRing } from './builders-water.ts';

const WALNUT = '#4a2a19', LEATHER = '#5b2b22', PAPER = '#e9e0c8', IRON = '#2a2a2c', STEEL = '#b9c0c6', LIME = '#efe7d6';

/** A sheet map with coast, roads and pins, lying at height z. */
function chart(prop: Prop, x: number, y: number, z: number, run: number, span: number, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn);
  const at = (u: number, v: number, h: number): P3 => [x + u * c - v * s, y + u * s + v * c, h];
  prop.box('matte', PAPER, at(0, 0, z + .004), [run, span, .006], .002, turn);
  prop.box('matte', '#8fb0b4', at(run * .28, -span * .22, z + .008), [run * .3, span * .36, .003], .001, turn + .4);
  prop.box('matte', '#b5a06c', at(-run * .15, span * .16, z + .009), [run * .45, span * .3, .003], .001, turn - .5);
  for (let i = 0; i < 3; i++) prop.box('matte', '#8a4a34', at((noise(i, 1) - .5) * run * .3, (noise(i, 2) - .5) * span * .5, z + .012),
    [run * .5, .016, .003], .001, turn + noise(i, 3) * 2 - 1);
  for (let i = 0; i < 6; i++) {
    const p = at((noise(i, 4) - .5) * run * .8, (noise(i, 5) - .5) * span * .8, z + .012);
    prop.rod('paint', i % 2 ? '#c8372c' : '#2f62a8', p, [p[0], p[1], z + .06], .008, .008, 6);
    prop.instance('fortress-pin', () => new THREE.IcosahedronGeometry(.022, 0), 'paint', i % 2 ? '#c8372c' : '#2f62a8', matrix(p[0], p[1], z + .065));
  }
}

function chairAt(prop: Prop, x: number, y: number, yaw: number, seat: string, high: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u: number, v: number, z: number): P3 => [x + u * c - v * s, y + u * s + v * c, z];
  for (const u of [-.19, .19]) for (const v of [-.19, .19]) prop.box('wood', WALNUT, at(u, v, .21), [.05, .05, .42], .01, yaw);
  prop.box('matte', seat, at(0, 0, .45), [.46, .46, .09], .035, yaw);
  prop.box('matte', seat, at(-.21, 0, (high + .55) / 2), [.08, .44, high - .5], .035, yaw);
  for (const v of [-.25, .25]) prop.box('wood', WALNUT, at(0, v, .62), [.4, .05, .05], .014, yaw);
}

function lamp(prop: Prop, x: number, y: number, z: number) {
  prop.lathe('metal', BRASS, [x, y, z], [[0, .002], [.08, .002], [.02, .03], [.015, .24], [0, .24]], 12);
  prop.lathe('paint', '#2f5236', [x, y, z + .22], [[.13, 0], [.07, .09], [0, .1]], 14);
  prop.lathe('glow', '#ffd489', [x, y, z + .205], [[0, 0], [.09, .008], [0, .02]], 12);
}

/** The commander's desk: map and papers, field radio, lamp, a high-backed chair and two for visitors. */
export const commandDesk: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.78, H - .2), depth = Math.min(1, L * .45), width = Math.min(2.4, W - .1);
  prop.box('wood', WALNUT, [0, 0, top - .04], [depth, width, .08], .024);
  prop.box('matte', '#2c4a38', [0, 0, top + .002], [depth - .16, width - .22, .006], .002);
  for (const y of [-width / 2 + .28, width / 2 - .28]) {
    prop.box('wood', CEDAR, [0, y, (top - .08) / 2], [depth - .08, .46, top - .08], .018);
    for (let k = 0; k < 3; k++) prop.box('metal', BRASS, [depth / 2 - .03, y, .16 + k * .2], [.016, .14, .022], .004);
  }
  chart(prop, .02, width * .1, top + .006, depth * .72, width * .42, .12);
  for (let k = 0; k < 3; k++) prop.box('matte', PAPER, [-depth * .1 + k * .06, -width * .24 - k * .04, top + .014 + k * .007], [.3, .22, .006], .002, k * .3 - .2);
  lamp(prop, depth * .2, -width * .4, top);
  prop.box('paint', '#3d4a2e', [0, width * .4, top + .1], [.24, .32, .18], .02);
  prop.rod('metal', IRON, [-.06, width * .46, top + .18], [-.06, width * .46, top + .44], .008, .006, 6);
  prop.lathe('metal', COPPER, [-depth * .28, -width * .06, top], [[0, .002], [.04, .002], [.045, .1], [.038, .1], [0, .03]], 12);
  chairAt(prop, -L / 2 + .3, 0, 0, LEATHER, Math.min(1.3, H + .15));
  for (const y of [-width * .26, width * .26]) chairAt(prop, L / 2 - .27, y, Math.PI + (y > 0 ? .2 : -.2), '#8c2b24', .92);
};

/** A briefing table: a large map under a lamp, with stools and a few folders around it. */
export const mapTable: Builder = (prop, { L, W, H }) => {
  const top = Math.min(.8, H - .15), l = L - .8, w = W - .8;
  for (const x of [-l / 2 + .12, l / 2 - .12]) for (const y of [-w / 2 + .12, w / 2 - .12]) {
    prop.box('wood', WALNUT, [x, y, (top - .07) / 2], [.1, .1, top - .07], .016);
  }
  prop.box('wood', CEDAR, [0, 0, top - .04], [l, w, .08], .024);
  chart(prop, 0, 0, top, l * .82, w * .82);
  lamp(prop, -l * .36, w * .34, top);
  for (const [x, y] of [[L / 2 - .2, 0], [-L / 2 + .2, 0], [0, W / 2 - .2], [0, -W / 2 + .2]]) {
    prop.lathe('wood', WALNUT, [x!, y!, 0], [[0, .002], [.15, .002], [.05, .05], [.04, .42], [.18, .44], [.18, .49], [0, .5]], 14);
  }
  for (const [x, y, t] of [[l * .34, -w * .32, .3], [-l * .3, -w * .28, -.4]]) prop.box('matte', '#7a5a32', [x!, y!, top + .02], [.3, .22, .03], .006, t);
};

/** A round shield over two crossed blades, hung on a wall. */
export const armsDisplay: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .05;
  prop.box('wood', CEDAR, [x, 0, H], [.05, W * .9, .62], .02);
  for (const s of [-1, 1]) {
    prop.tube('metal', STEEL, [[x + .05, -s * W * .42, H - .26], [x + .05, -s * W * .08, H], [x + .05, s * W * .28, H + .26], [x + .05, s * W * .44, H + .24]], .018, .12, 6);
    prop.rod('metal', BRASS, [x + .055, -s * W * .42, H - .26], [x + .055, -s * W * .28, H - .16], .032, .032, 8);
  }
  prop.rod('metal', COPPER, [x + .03, 0, H], [x + .11, 0, H], .24, .22, 24);
  prop.rod('metal', BRASS, [x + .1, 0, H], [x + .15, 0, H], .09, .03, 16);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    prop.instance('fortress-stud', () => new THREE.IcosahedronGeometry(.022, 0), 'metal', BRASS, matrix(x + .115, Math.cos(a) * .17, H + Math.sin(a) * .17));
  }
};

/** A low plastered parapet with a tiled coping, along the longer side of its footprint. */
export const parapet: Builder = (prop, { L, W, H }) => {
  const alongY = W >= L, run = alongY ? W : L, thick = alongY ? L : W, h = Math.min(.95, H);
  const at = (u: number, z: number): P3 => alongY ? [0, u, z] : [u, 0, z];
  const size = (length: number, across: number, z: number): P3 => alongY ? [across, length, z] : [length, across, z];
  prop.box('matte', LIME, at(0, (h - .1) / 2), size(run, thick * .8, h - .1), .025);
  prop.box('matte', MARBLE, at(0, h - .05), size(run, thick, .1), .03);
  const count = Math.max(2, Math.floor(run / .2));
  for (let i = 0; i < count; i++) prop.instance('fortress-coping', () => new THREE.BoxGeometry(.13, .13, .014), 'paint',
    [TEAL, IVORY][i % 2]!, matrix(...at(-run / 2 + (i + .5) * run / count, h + .006), Math.PI / 4));
};

/** A horseshoe arch on two slender columns, spanning the longer side of the porch bay. */
export const horseshoeArch: Builder = (prop, { L, W, H }) => {
  const half = W / 2 - .2, spring = H * .56, radius = half * 1.04;
  for (const y of [-half - .04, half + .04]) {
    prop.box('matte', MARBLE_SHADE, [0, y, .12], [L * .8, .34, .24], .03);
    prop.lathe('matte', MARBLE, [0, y, .24], [[.13, 0], [.11, spring - .4], [.14, spring - .3], [.12, spring - .24]], 14);
    prop.box('matte', MARBLE, [0, y, spring], [L * .75, .34, .16], .025);
  }
  const rise = Math.min(radius, H - spring - .2), steps = 13;
  for (let i = 0; i < steps; i++) {
    const a = -.22 + (Math.PI + .44) * (i + .5) / steps;
    const y = Math.cos(a) * radius * .98, z = spring + .1 + (Math.sin(a) + .22) * rise / 1.22;
    prop.box('matte', i % 2 ? TERRA : LIME, [0, y, z], [L * .55, .2, (Math.PI + .44) * radius / steps * 1.12], .02, 0, 0, a);
  }
  prop.box('matte', LIME, [0, 0, spring + .18 + rise], [L * .7, W, .14], .03);
  tileRing(prop, [[-L * .3, -half - .1], [L * .3, -half - .1], [L * .3, half + .1], [-L * .3, half + .1]], spring + .26 + rise, .12);
};

/** A whitewashed dome on an octagonal drum, with a brass finial: the roof of the hammam. */
export const dome: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2, drum = H * .22;
  prop.lathe('matte', LIME, [0, 0, 0], [[0, .002], [r, .002], [r, drum * .8], [r * 1.04, drum * .85], [r * 1.04, drum], [r * .9, drum], [0, drum]], 8);
  const profile: [number, number][] = Array.from({ length: 9 }, (_, i) => {
    const a = i / 8 * Math.PI / 2;
    return [Math.cos(a) * r * .9, Math.sin(a) * (H - drum - .3)];
  });
  prop.lathe('matte', '#f6f0e2', [0, 0, drum], profile, 28);
  tileRing(prop, Array.from({ length: 8 }, (_, i): [number, number] => {
    const a = i / 8 * Math.PI * 2;
    return [Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02];
  }), drum + .006, .1);
  prop.lathe('metal', BRASS, [0, 0, H - .3], [[0, 0], [.08, 0], [.03, .06], [.09, .12], [.03, .18], [.05, .22], [0, .3]], 10);
};

/** A stone newel stair winding up out of a tower room, cut off where the next storey begins. */
export const towerStair: Builder = (prop, { L, W, H }) => {
  const r = Math.min(L, W) / 2, inner = r * .18, steps = 13, sweep = Math.PI * 1.55;
  prop.lathe('matte', MARBLE_SHADE, [0, 0, 0], [[0, .002], [inner, .002], [inner, H + .1], [inner * .7, H + .16], [0, H + .16]], 16);
  for (let i = 0; i < steps; i++) {
    const a = Math.PI * .5 + i * sweep / steps, b = a + sweep / steps * 1.06, z = (i + 1) * H / steps;
    const point = (angle: number, radius: number): [number, number] => [Math.cos(angle) * radius, Math.sin(angle) * radius];
    prop.slab('matte', i % 2 ? '#d5ccb8' : '#c9bfa9', [point(a, inner * .8), point(a, r), point(b, r), point(b, inner * .8)],
      Math.max(0, z - .34), z, .02);
    const edge = point(a + sweep / steps / 2, r - .06);
    prop.rod('metal', IRON, [edge[0], edge[1], z], [edge[0], edge[1], z + .62], .018, .018, 6);
  }
  prop.tube('wood', WALNUT, Array.from({ length: steps }, (_, i): P3 => {
    const a = Math.PI * .5 + (i + .5) * sweep / steps;
    return [Math.cos(a) * (r - .06), Math.sin(a) * (r - .06), (i + 1) * H / steps + .64];
  }), .035, .2, 6);
};
