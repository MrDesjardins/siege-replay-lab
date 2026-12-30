/** Road vehicles, nose toward +X. The estate SUV is the Chalet garage car. */
import * as THREE from 'three';
import { creased, gradient, type Builder, type P3, type Prop } from '../kit.ts';
import { car as estate } from '../car.ts';
import { variantOf } from './spec.ts';
import { ALLOY, BLACK, CHROME, DARK, STEEL, ball, block, chip, fit, mark, reuse, soft, stick } from './util.ts';

const TRIM = '#222529', GLASS = '#2b4250';

/** Tyre, rim and hub on an axle along Y; `face` is the outward side. */
function wheel(prop: Prop, x: number, y: number, r: number, width: number, face: number, spokes: number, rim = ALLOY) {
  const h = width / 2;
  const profile = [[r * .66, -h * .9], [r * .9, -h], [r * .98, -h * .72], [r, -h * .4], [r, h * .4], [r * .98, h * .72], [r * .9, h], [r * .66, h * .9]];
  const tyre = new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), 22);
  tyre.translate(x, y, r);
  prop.add('rubber', '#17181a', creased(tyre));
  prop.add('metal', rim, new THREE.TorusGeometry(r * .62, Math.min(.022, r * .08), 5, 22).rotateX(Math.PI / 2).translate(x, y + face * h * .86, r));
  prop.rod('matte', BLACK, [x, y - h * .7, r], [x, y + h * .7, r], r * .6, r * .6, 22);
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * Math.PI * 2;
    stick(prop, 'metal', rim, [x, y + face * h * .9, r], [x + Math.cos(a) * r * .62, y + face * h * .86, r + Math.sin(a) * r * .62], r * .045);
  }
  prop.rod('metal', rim, [x, y + face * h * .5, r], [x, y + face * (h + .004), r], r * .17, r * .12, 14);
}

function arch(cx: number, z: number, radius: number, sill: number, points = 11): [number, number][] {
  const low = Math.asin(Math.max(-1, Math.min(1, (sill - z) / radius)));
  return Array.from({ length: points }, (_, i) => {
    const a = low + (Math.PI - 2 * low) * i / (points - 1);
    return [cx + Math.cos(a) * radius, z + Math.sin(a) * radius];
  });
}

/** Side profile with wheel arches swept across the width. */
function shell(prop: Prop, color: string, top: [number, number][], rear: number, front: number, axles: [number, number], r: number, sill: number, width: number, bevel: number) {
  const outline: [number, number][] = [[rear, sill], ...top, [front, sill], ...arch(axles[1], r, r * 1.2, sill), ...arch(axles[0], r, r * 1.2, sill)];
  return prop.side('paint', color, outline, width, bevel);
}

/** A glazed cabin: lofted glass with painted pillars and a roof slab. */
function greenhouse(prop: Prop, body: string, roof: string, x0: number, x1: number, x2: number, x3: number, belt: number, top: number, halfLow: number, halfHigh: number, pillars: number[]) {
  const ring = (rear: number, front: number, y: number, z: number) => [new THREE.Vector3(front, y - .08, z), new THREE.Vector3(front - .08, y, z),
    new THREE.Vector3(rear + .08, y, z), new THREE.Vector3(rear, y - .08, z), new THREE.Vector3(rear, -y + .08, z), new THREE.Vector3(rear + .08, -y, z),
    new THREE.Vector3(front - .08, -y, z), new THREE.Vector3(front, -y + .08, z)];
  gradient(prop.loft('glass', GLASS, [ring(x0, x3, halfLow, belt), ring(x1, x2, halfHigh, top - .05)]), belt, top, '#1d2f3b', '#6f95ab');
  for (const s of [-1, 1]) {
    for (const [a, b, radius] of [[x3 - .03, x2 - .02, .04], [x0 + .04, x1 + .03, .055]] as const) {
      prop.tube('paint', body, [[a, s * (halfLow - .012), belt - .02], [b, s * (halfHigh - .006), top - .05]], radius, radius, 6);
    }
    for (const k of pillars) prop.tube('paint', body, [[x0 + (x3 - x0) * k, s * (halfLow - .004), belt - .02], [x1 + (x2 - x1) * k, s * (halfHigh), top - .05]], .032, .03, 6);
    stick(prop, 'metal', CHROME, [x0 + .08, s * halfLow, belt + .008], [x3 - .08, s * halfLow, belt + .008], .011);
  }
  soft(prop, roof, [(x1 + x2) / 2, 0, top - .036], [x2 - x1 + .09, halfHigh * 2 + .04, .072], .035, { finish: 'paint' });
}

function trimmings(prop: Prop, rear: number, front: number, W: number, noseZ: number, tailZ: number, sill: number, mirrorX: number, belt: number) {
  const half = W / 2;
  for (const s of [-1, 1]) {
    block(prop, 'matte', '#101113', front - .07, front - .02, s * (half - .3) - .13, s * (half - .3) + .13, noseZ - .06, noseZ + .06, .012);
    chip(prop, 'glow', '#f4f1dc', [front - .014, s * (half - .3), noseZ], [.012, .21, .075]);
    chip(prop, 'paint', '#d98a2b', [front - .016, s * (half - .14), noseZ], [.012, .06, .07]);
    chip(prop, 'glow', '#b81f1a', [rear + .016, s * (half - .17), tailZ], [.016, .11, .2]);
    chip(prop, 'matte', TRIM, [mirrorX, s * (half - .09), belt + .05], [.05, .09, .03], s * .2);
    soft(prop, TRIM, [mirrorX - .01, s * (half - .035), belt + .11], [.1, .07, .15], .03, { detail: 0 });
    chip(prop, 'glass', '#8fa6b2', [mirrorX - .062, s * (half - .035), belt + .11], [.006, .052, .12]);
  }
  for (const x of [rear + .045, front - .045]) block(prop, 'matte', TRIM, x - .045, x + .045, -half + .09, half - .09, sill - .02, sill + .15, .03);
  block(prop, 'matte', '#101113', front - .045, front - .016, -W * .2, W * .2, noseZ - .12, noseZ + .07, .006);
  for (let i = 0; i < 4; i++) stick(prop, 'metal', CHROME, [front - .012, -W * .19, noseZ - .095 + i * .048], [front - .012, W * .19, noseZ - .095 + i * .048], .008);
  chip(prop, 'paint', '#e8e6da', [front - .003, 0, sill + .07], [.006, .4, .1]);
  chip(prop, 'paint', '#e8c33c', [rear + .003, 0, sill + .09], [.006, .4, .1]);
}

function sedanOrPickup(prop: Prop, pickup: boolean, L: number, W: number, H: number) {
  const rear = -L / 2, front = L / 2, k = L / 4.6;
  const r = Math.min(pickup ? .38 : .33, H * .22), sill = r * .82;
  const belt = Math.min(pickup ? 1.08 : .94, H * .63), axles: [number, number] = [rear + .86 * k, front - .88 * k];
  const body = pickup ? '#d9dbd6' : '#2c4a6e', width = W - .2;
  // A sedan or pickup never grows as tall as the envelope allows.
  H = Math.min(H, pickup ? 1.9 : 1.52);
  if (pickup) {
    const cab0 = -.45 * k, cab1 = .95 * k;
    shell(prop, body, [[rear, belt * .62], [rear + .02, .72], [cab0, .72], [cab0, belt], [cab1, belt], [front - .14, belt - .12], [front - .04, belt - .2], [front - .025, .62]], rear, front - .025, axles, r, sill, width, .09);
    greenhouse(prop, body, body, cab0 + .02, cab0 + .1, cab1 - .5 * k, cab1, belt, H, width / 2 - .03, width / 2 - .14, [.52]);
    // Open bed with a tailgate.
    block(prop, 'matte', '#1c1e21', rear + .08, cab0 - .02, -width / 2 + .07, width / 2 - .07, .7, .735, .006);
    for (let i = 0; i < 6; i++) chip(prop, 'matte', '#2c2f33', [(rear + cab0) / 2, -width * .36 + i * width * .144, .74], [cab0 - rear - .16, .04, .012]);
    for (const s of [-1, 1]) {
      block(prop, 'paint', body, rear + .02, cab0 + .01, s * (width / 2 - .03) - .04, s * (width / 2 - .03) + .04, .66, belt, .025);
      block(prop, 'matte', TRIM, rear + .03, cab0, s * (width / 2 - .03) - .045, s * (width / 2 - .03) + .045, belt - .006, belt + .022, .008);
      prop.tube('metal', DARK, [[cab0 - .06, s * (width / 2 - .1), belt], [cab0 - .06, s * (width / 2 - .14), Math.min(H - .12, belt + .42)], [cab0 - .06, 0, Math.min(H - .12, belt + .42)]], .028, .08, 8);
    }
    block(prop, 'paint', body, rear + .02, rear + .09, -width / 2 + .02, width / 2 - .02, .66, belt, .025);
    chip(prop, 'metal', CHROME, [rear + .018, 0, belt - .1], [.012, .24, .035]);
    block(prop, 'wood', '#8a6a40', rear + .3, rear + .75, -.3, .05, .74, .98, .02);
  } else {
    shell(prop, body, [[rear, belt - .2], [rear + .05, belt - .03], [-1.3 * k, belt], [.95 * k, belt - .02], [front - .3, belt - .14], [front - .07, belt - .22], [front - .025, belt - .28], [front - .025, .45]], rear, front - .025, axles, r, sill, width, .1);
    greenhouse(prop, body, body, -1.6 * k, -.95 * k, .35 * k, 1.02 * k, belt - .02, H, width / 2 - .04, width / 2 - .19, [.36, .66]);
    chip(prop, 'metal', ALLOY, [rear + .02, 0, belt - .13], [.012, .3, .03]);
  }
  for (const x of axles) {
    block(prop, 'matte', '#101113', x - r * 1.1, x + r * 1.1, -width / 2 + .24, width / 2 - .24, r * .9, r * 2.05, .02);
    for (const s of [-1, 1]) wheel(prop, x, s * (W / 2 - .2), r, .23, s, 7);
  }
  block(prop, 'matte', '#101113', axles[0] + r, axles[1] - r, -width / 2 + .12, width / 2 - .12, sill - .06, sill + .08, .02);
  for (const s of [-1, 1]) {
    const y = s * (width / 2 - .001);
    for (const x of pickup ? [-.4, .2, .9] : [-1.05, -.15, .85]) chip(prop, 'matte', BLACK, [x * k, y, (belt + sill) / 2 + .03], [.012, .006, belt - sill - .1]);
    for (const x of pickup ? [.45] : [-.4, .5]) chip(prop, 'metal', CHROME, [x * k, y + s * .008, belt - .12], [.15, .02, .03]);
    chip(prop, 'matte', TRIM, [0, y, sill + .05], [axles[1] - axles[0] - r * 2.6, .02, .07]);
  }
  trimmings(prop, rear, front, W, pickup ? .76 : Math.min(.58, belt - .3), pickup ? .9 : belt - .18, sill, (pickup ? .86 : .9) * k, belt);
}

export const car: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('car', variant);
  const from = mark(prop);
  if (v >= 2) sedanOrPickup(prop, v === 3, L, W, H);
  else {
    // Mirrors, bumpers and roof rails of the donor model overhang its nominal size.
    reuse(prop, estate, { L: L * .962, W: W - .22, H: H - .085, variant: 0 },
      v === 1 ? { '#73787e': '#9d2b25', '#80858b': '#b03530', '#e3dbc3': '#23262a' } : {});
  }
  fit(prop, from, L, W, 0, H);
};

export const van: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('van', variant);
  const rear = -L / 2, front = L / 2, k = L / 5;
  const from = mark(prop);
  const [body, roof, stripe] = [['#e4e5e1', '#e4e5e1', '#2f6fb0'], ['#3f6f93', '#e3dbc3', '#e3dbc3'], ['#202327', '#202327', '#3a3f45']][v];
  const r = Math.min(.36, H * .17), sill = r * .8, width = W - .2;
  const top = H - (v === 2 ? .2 : v === 1 ? .16 : .12);
  const belt = Math.min(1.3, H * .56), axles: [number, number] = [rear + .95 * k, front - .92 * k];
  const cab = front - 1.75 * k;
  // Cargo box, then the cab nose and its glazing.
  shell(prop, body, [[rear, top - .1], [rear + .1, top], [cab, top], [cab + .02, belt], [front - .5 * k, belt - .03], [front - .12, belt - .27], [front - .025, belt - .42], [front - .025, .55]], rear, front - .025, axles, r, sill, width, .1);
  greenhouse(prop, body, roof, cab - .06, cab, front - .95 * k, front - .45 * k, belt - .02, top, width / 2 - .025, width / 2 - .1, [.5]);
  for (const x of axles) {
    block(prop, 'matte', '#101113', x - r * 1.1, x + r * 1.1, -width / 2 + .26, width / 2 - .26, r * .9, r * 2.05, .02);
    for (const s of [-1, 1]) {
      wheel(prop, x, s * (W / 2 - .21), r, .25, s, 6, v === 2 ? '#5b6065' : ALLOY);
      prop.tube('matte', TRIM, arch(x, r, r * 1.24, sill, 7).map(([px, pz]): P3 => [px, s * (width / 2 - .012), pz]), .035, .02, 4);
    }
  }
  block(prop, 'matte', '#101113', axles[0] + r, axles[1] - r, -width / 2 + .12, width / 2 - .12, sill - .08, sill + .08, .02);
  for (const s of [-1, 1]) {
    const y = s * (width / 2 + .001);
    chip(prop, 'paint', stripe, [(rear + cab) / 2 + .05, y, belt * .72], [cab - rear - .2, .008, .14]);
    chip(prop, 'matte', TRIM, [0, y, sill + .07], [axles[1] - axles[0] - r * 2.6, .02, .1]);
    for (const x of [cab - .1, cab - 1.25 * k, front - .62 * k]) chip(prop, 'matte', BLACK, [x, y, (top + sill) / 2 - .02], [.012, .006, x > cab ? belt - sill - .2 : top - sill - .25]);
    stick(prop, 'metal', DARK, [rear + .5, y, top - .42], [cab - .4, y, top - .42], .012);
    for (const x of [cab - 1.13 * k, cab + .14]) chip(prop, 'metal', v === 2 ? DARK : CHROME, [x, y + s * .01, belt - .14], [.16, .022, .035]);
    if (v === 1) {
      for (const x of [rear + .75 * k, rear + 1.75 * k]) {
        block(prop, 'matte', TRIM, x - .36, x + .36, y - .012, y + .006, belt + .02, top - .24, .006);
        block(prop, 'glass', '#3e5a6a', x - .32, x + .32, y - .008, y + .012, belt + .06, top - .28, .004);
        for (const e of [-1, 1]) chip(prop, 'matte', '#c9563a', [x + e * .26, y + s * .012, (belt + top) / 2 - .11], [.11, .006, top - belt - .36]);
      }
    } else chip(prop, 'matte', v === 2 ? '#34383d' : '#c9cbc6', [rear + 1.2 * k, y, (belt + top) / 2], [1.5 * k, .006, .014]);
  }
  // Rear doors.
  chip(prop, 'matte', BLACK, [rear + .001, 0, (top + sill) / 2], [.006, .012, top - sill - .2]);
  for (const s of [-1, 1]) {
    chip(prop, 'metal', CHROME, [rear + .006, s * .08, belt - .1], [.016, .03, .14]);
    if (v !== 0) block(prop, 'glass', '#35505e', rear - .002, rear + .012, s * width * .22 - width * .15, s * width * .22 + width * .15, belt + .1, top - .24, .003);
  }
  trimmings(prop, rear, front, W, belt - .45, belt - .25, sill, front - .72 * k, belt);
  if (v === 0) {
    // Roof rack with a ladder.
    for (const s of [-1, 1]) prop.tube('metal', DARK, [[rear + .2, s * width * .36, top - .02], [rear + .2, s * width * .36, H - .02], [cab - .2, s * width * .36, H - .02], [cab - .2, s * width * .36, top - .02]], .02, .05, 6);
    for (let i = 0; i < 5; i++) stick(prop, 'metal', DARK, [rear + .3 + i * (cab - rear - .6) / 4, -width * .36, H - .02], [rear + .3 + i * (cab - rear - .6) / 4, width * .36, H - .02], .016);
    for (const y of [-.2, .06]) stick(prop, 'metal', ALLOY, [rear + .4, y, H - .045], [cab - .5, y, H - .045], .018);
  } else if (v === 1) {
    soft(prop, roof, [rear + 1.45 * k, 0, H - .08], [2.3 * k, width - .28, .16], .07, { finish: 'paint' });
    for (const s of [-1, 1]) chip(prop, 'matte', '#8fa6b2', [rear + 1.45 * k, s * (width / 2 - .139), H - .09], [1.6 * k, .006, .07]);
    for (let i = 0; i < 4; i++) chip(prop, 'matte', DARK, [cab - .25 - i * .09, 0, top + .004], [.05, width * .4, .012]);
  } else {
    for (const s of [-1, 1]) stick(prop, 'metal', BLACK, [rear + .2, s * width * .34, H - .12], [cab - .1, s * width * .34, H - .12], .022);
    for (const x of [rear + .3, cab - .2]) for (const s of [-1, 1]) stick(prop, 'metal', BLACK, [x, s * width * .34, top - .03], [x, s * width * .34, H - .12], .018);
    block(prop, 'paint', '#15171a', cab + .05, cab + .28, -width * .32, width * .32, top - .01, top + .07, .016);
    for (let i = 0; i < 6; i++) chip(prop, 'glow', i < 3 ? '#d63a30' : '#3a63d6', [cab + .283, -width * .26 + i * width * .104, top + .032], [.006, width * .08, .045]);
    for (const z of [.45, .72]) stick(prop, 'metal', BLACK, [front - .03, -width * .36, z], [front - .03, width * .36, z], .028);
    for (const y of [-width * .28, width * .28]) stick(prop, 'metal', BLACK, [front - .035, y, sill], [front - .035, y, .82], .03);
    block(prop, 'metal', DARK, rear, rear + .14, -width * .34, width * .34, sill - .1, sill - .02, .012);
  }
  fit(prop, from, L, W, 0, H);
};

export const motorcycle: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('motorcycle', variant);
  const rear = -L / 2, front = L / 2;
  const R = Math.min(.33, L * .157), rx = rear + R + .004, fx = front - R - .004;
  const from = mark(prop);
  const paint = ['#b3231f', '#1c1e23', '#e0701f'][v];
  const seat = [Math.min(.8, H * .66), Math.min(.68, H * .57), Math.min(.9, H * .73)][v];
  const bars = H - .07, half = Math.min(W / 2 - .03, v === 0 ? .34 : .4);
  const front0: P3 = [fx, 0, R], crown: P3 = [fx - (v === 1 ? .36 : .24), 0, Math.min(bars - .03, v === 1 ? .84 : .92)];
  for (const [x, w] of [[fx, v === 2 ? .09 : .11], [rx, v === 1 ? .2 : v === 2 ? .11 : .17]] as const) {
    wheel(prop, x, 0, R, w, 1, v === 1 ? 14 : 6, v === 1 ? CHROME : '#2b2e33');
    // Spokes and disc on the other side too.
    for (let i = 0; i < 6; i++) stick(prop, 'metal', v === 1 ? CHROME : '#2b2e33', [x, -w * .4, R], [x + Math.cos(i * 1.047) * R * .62, -w * .4, R + Math.sin(i * 1.047) * R * .62], R * .045);
    prop.rod('metal', ALLOY, [x, -w * .52, R], [x, -w * .42, R], R * .4, R * .4, 22);
    if (v === 2) for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2;
      chip(prop, 'rubber', '#222326', [x + Math.cos(a) * (R - .006), 0, R + Math.sin(a) * (R - .006)], [.03, w * .9, .016], 0, Math.PI / 2 - a);
    }
  }
  // Forks, bars, headlight, mirrors.
  for (const s of [-1, 1]) {
    prop.rod('metal', v === 2 ? '#c9a63a' : CHROME, [front0[0], s * .09, R], [crown[0], s * .09, crown[2]], .03, .03, 10);
    prop.rod('metal', DARK, [fx - .06 * (v === 1 ? 1.5 : 1), s * .09, R + .26], [crown[0], s * .09, crown[2]], .038, .038, 10);
  }
  for (const z of [0, -.14]) block(prop, 'metal', DARK, crown[0] - .05, crown[0] + .05 - z * .2, -.12, .12, crown[2] + z - .02, crown[2] + z + .02, .01);
  const bx = crown[0] - (v === 1 ? .12 : .02);
  for (const s of [-1, 1]) {
    prop.tube('metal', v === 1 ? CHROME : DARK, [[crown[0], s * .06, crown[2]], [bx, s * .14, bars - .01], [bx - (v === 1 ? .08 : .02), s * half, bars - (v === 0 ? .05 : 0)]], .016, .06, 8);
    prop.rod('rubber', BLACK, [bx - (v === 1 ? .075 : .018), s * (half - .11), bars - (v === 0 ? .04 : .002)], [bx - (v === 1 ? .08 : .02), s * half, bars - (v === 0 ? .05 : 0)], .025, .025, 10);
    stick(prop, 'metal', DARK, [bx - .01, s * (half - .14), bars], [bx + .02, s * (half - .07), H - .035], .007);
    soft(prop, v === 1 ? '#c9ced3' : BLACK, [bx + .025, s * (half - .06), H - .028], [.035, .1, .055], .016, { finish: 'metal', detail: 0 });
  }
  const lamp = crown[0] + .1;
  prop.rod('metal', v === 1 ? CHROME : paint, [lamp - .07, 0, crown[2] - .06], [lamp + .03, 0, crown[2] - .08], .06, .095, 16);
  prop.rod('glow', '#f7f1d2', [lamp + .03, 0, crown[2] - .08], [lamp + .044, 0, crown[2] - .082], .08, .07, 16);
  // Frame and engine.
  const pivot: P3 = [rx + (fx - rx) * .36, 0, R + .04], tailz = seat - .09;
  for (const s of [-1, 1]) {
    const y = s * .085;
    prop.tube('metal', v === 2 ? paint : DARK, [[crown[0] - .02, y * .5, crown[2] - .06], [pivot[0] + .06, y, tailz - .06], [pivot[0], y, pivot[2]]], .024, .08, 8);
    prop.tube('metal', v === 2 ? paint : DARK, [[crown[0], y * .5, crown[2] - .14], [fx - R - .12, y, R - .08], [pivot[0], y, R - .12], [pivot[0], y, pivot[2]]], .022, .1, 8);
    stick(prop, 'metal', DARK, [pivot[0], y, pivot[2] + .2], [rx + .02, y, tailz], .02);
    stick(prop, 'metal', v === 1 ? CHROME : STEEL, [pivot[0], y * 1.2, pivot[2]], [rx, y * 1.35, R], .028);
    // Rear shocks.
    stick(prop, 'metal', CHROME, [rx + .03, y * 1.5, R + .03], [rx + .2, y * 1.3, tailz - .02], .016);
    prop.rod('paint', '#d9b12f', [rx + .08, y * 1.45, R + .12], [rx + .17, y * 1.35, tailz - .08], .03, .03, 10);
    // Pegs and side case.
    stick(prop, 'metal', ALLOY, [pivot[0] + .04, y, R - .06], [pivot[0] + .04, s * .22, R - .06], .016);
  }
  const ex = (pivot[0] + fx - R) / 2 + .02;
  block(prop, 'metal', '#3a3e44', ex - .17, ex + .16, -.12, .12, R - .12, R + .12, .05);
  for (const s of [-1, 1]) prop.rod('metal', ALLOY, [ex - .03, s * .11, R - .01], [ex - .03, s * .15, R - .01], .09, .075, 18);
  for (const [dx, tilt] of v === 1 ? [[-.09, -.45], [.1, .45]] as const : [[.05, .25]] as const) {
    for (let i = 0; i < 6; i++) prop.box('metal', i % 2 ? '#8e959b' : '#44484e', [ex + dx + Math.sin(tilt) * i * .034, 0, R + .12 + Math.cos(tilt) * i * .034], [.15 - i * .006, .2 - i * .008, .022], .006, 0, tilt);
  }
  // Exhaust.
  const out = v === 1 ? CHROME : v === 2 ? ALLOY : '#8c9297';
  for (const s of v === 1 ? [-1, 1] : [-1]) {
    const y = s * .15, z = v === 2 ? seat - .14 : R - .1;
    prop.tube('metal', out, [[ex + .12, y * .8, R + .12], [ex + .2, y, R - .13], [ex - .2, y, R - .14], [rx + .3, y, z]], .028, .09, 10);
    prop.rod('metal', out, [rx + .34, y, z], [rx - .08, y, z + .05], .045, .065, 14);
    prop.rod('matte', BLACK, [rx - .085, y, z + .05], [rx - .092, y, z + .051], .045, .04, 12);
  }
  // Tank, seat and bodywork.
  const tx = crown[0] - .27, tz = v === 1 ? seat + .13 : seat + .04;
  soft(prop, paint, [tx, 0, tz], [v === 2 ? .38 : .46, v === 1 ? .28 : .3, v === 2 ? .17 : .22], .11, { finish: 'paint', pitch: v === 1 ? -.18 : -.08 });
  prop.lathe('metal', CHROME, [tx + .04, 0, tz + (v === 2 ? .075 : .1)], [[0, 0], [.04, 0], [.034, .022], [0, .022]], 14);
  soft(prop, '#1b1c1f', [tx - (v === 2 ? .38 : .42), 0, seat - .02], [v === 2 ? .62 : .46, .22, .09], .04);
  if (v !== 2) soft(prop, '#1b1c1f', [rx + .18, 0, seat + (v === 1 ? .0 : .07)], [.28, .18, .08], .035);
  if (v === 0) {
    // Fairing, screen and raised tail.
    const ring = (x: number, w: number, z0: number, z1: number) => [new THREE.Vector3(x, -w, z0), new THREE.Vector3(x, w, z0), new THREE.Vector3(x, w * 1.05, (z0 + z1) / 2), new THREE.Vector3(x, w * .7, z1), new THREE.Vector3(x, -w * .7, z1), new THREE.Vector3(x, -w * 1.05, (z0 + z1) / 2)];
    prop.loft('paint', paint, [ring(tx - .05, .13, R - .08, tz - .06), ring(crown[0] - .02, .17, R - .04, tz + .02), ring(crown[0] + .14, .15, crown[2] - .24, crown[2] + .0), ring(crown[0] + .22, .06, crown[2] - .18, crown[2] - .06)]);
    prop.loft('glass', '#4d7085', [ring(crown[0] + .03, .11, crown[2] - .01, crown[2] + .02), ring(crown[0] - .06, .08, crown[2] + .09, Math.min(H - .06, crown[2] + .15))]);
    prop.loft('paint', paint, [ring(rx + .44, .11, seat - .11, seat - .03), ring(rx + .1, .09, seat - .04, seat + .08), ring(rx - .1, .045, seat + .05, seat + .11)]);
    chip(prop, 'matte', '#e8e6da', [tx + .02, 0, tz + .108], [.3, .06, .004], 0, -.08);
  } else if (v === 1) {
    soft(prop, paint, [rx + .02, 0, R * 2 + .06], [.4, .2, .055], .025, { finish: 'paint', pitch: -.12, detail: 0 });
    prop.tube('metal', CHROME, [[rx + .14, -.1, seat], [rx + .04, -.1, Math.min(H - .1, seat + .26)], [rx + .04, .1, Math.min(H - .1, seat + .26)], [rx + .14, .1, seat]], .016, .07, 8);
    for (const s of [-1, 1]) soft(prop, '#2a211c', [rx + .08, s * .17, R + .18], [.34, .11, .24], .045, { detail: 0 });
    soft(prop, paint, [fx + .0, 0, R * 2 + .05], [.34, .16, .045], .02, { finish: 'paint', detail: 0 });
  } else {
    soft(prop, paint, [fx - .02, 0, R * 2 + .12], [.42, .14, .035], .016, { finish: 'paint', pitch: .12 });
    soft(prop, paint, [rx + .06, 0, seat + .02], [.44, .15, .045], .02, { finish: 'paint', pitch: -.16 });
    for (const s of [-1, 1]) {
      prop.side('paint', paint, [[pivot[0] - .1, seat - .2], [tx + .16, seat - .08], [tx + .2, seat + .05], [tx - .14, seat - .03], [pivot[0] - .24, seat - .05]], .02, .005, s * .14);
      chip(prop, 'matte', '#f0eee4', [rx + .36, s * .128, seat - .14], [.19, .006, .13], 0, -.2);
    }
  }
  chip(prop, 'glow', '#c22a22', [rx - R * .55, 0, seat + (v === 1 ? -.06 : .05)], [.05, .09, .045]);
  stick(prop, 'metal', BLACK, [pivot[0] - .08, -.09, R - .02], [pivot[0] - .2, -.2, .012], .018);
  ball(prop, 'metal', BLACK, [pivot[0] - .2, -.2, .02], .02);
  fit(prop, from, L, W, 0, H);
};
