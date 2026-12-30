/**
 * The checkpoint forecourt: queued road vehicles, the armoured carrier, containers, palms
 * and wire barriers, all drawn on the sheet around the building. Nose or front at +X.
 * The road vehicles are deliberately lighter than the common `car` (about 22k triangles).
 */
import * as THREE from 'three';
import { noise, type Builder, type P3, type Prop } from '../../props/kit.ts';

const GLASS = '#2b3a45', TYRE = '#151617', HUB = '#8f9498', DARK = '#202225', BOX_WHITE = '#d8d5cb';
const PAINT = ['#d9d7d0', '#6f7478', '#7a2a26', '#1d2024', '#c8bfa8', '#38624a'];
const CABS = ['#3f7a55', '#a83a30', '#b99a58'];

function wheels(prop: Prop, W: number, radius: number, stations: number[]) {
  for (const x of stations) for (const side of [-1, 1]) {
    const y = side * (W / 2 - .17);
    prop.rod('rubber', TYRE, [x, y - .14, radius], [x, y + .14, radius], radius, radius, 14);
    prop.rod('metal', HUB, [x, y + side * .13, radius], [x, y + side * .16, radius], radius * .46, radius * .46, 10);
  }
}

function lamps(prop: Prop, L: number, W: number, z: number) {
  for (const side of [-1, 1]) {
    prop.box('glow', '#e8e2c8', [L / 2 - .005, side * (W / 2 - .34), z], [.02, .28, .1], .006);
    prop.box('glow', '#8f2a22', [-L / 2 + .005, side * (W / 2 - .3), z], [.02, .22, .1], .006);
  }
}

/** Saloon or estate. Variant picks the paint. */
export const sedan: Builder = (prop, { L, W, H, variant }) => {
  const colour = PAINT[variant % PAINT.length], waist = H * .56;
  prop.side('paint', colour, [[-L / 2, .34], [-L / 2 + .06, waist], [-L * .24, waist + .06], [L * .2, waist + .02], [L / 2 - .08, waist - .14],
    [L / 2, .42], [L / 2 - .1, .26], [-L / 2 + .1, .26]], W - .08, .09);
  prop.side('glass', GLASS, [[-L * .24, waist], [-L * .13, H - .06], [L * .07, H - .06], [L * .21, waist]], W - .26, .06);
  prop.box('paint', colour, [-L * .03, 0, H - .045], [L * .21, W - .3, .09], .035);
  for (const x of [-L * .03, -L * .13, L * .07]) for (const side of [-1, 1]) {
    prop.box('paint', colour, [x, side * (W / 2 - .15), (waist + H) / 2 - .03], [.07, .04, H - waist - .06], .008);
  }
  wheels(prop, W, Math.min(.36, H * .23), [-L * .31, L * .31]);
  lamps(prop, L, W, waist - .2);
};

/** Flatbed pickup: cab forward, loaded bed behind. */
export const pickup: Builder = (prop, { L, W, H, variant }) => {
  const colour = variant ? '#8a6a46' : '#a98f68', floor = .72;
  prop.box('matte', DARK, [0, 0, .5], [L - .2, W * .6, .24], .03);
  prop.side('paint', colour, [[L * .06, .56], [L * .06, H * .66], [L * .33, H * .63], [L / 2 - .05, H * .5], [L / 2, .5], [L / 2 - .2, .42]], W - .1, .08);
  prop.side('glass', GLASS, [[L * .08, H * .62], [L * .1, H - .08], [L * .24, H - .08], [L * .33, H * .62]], W - .24, .05);
  prop.box('paint', colour, [L * .16, 0, H - .05], [L * .17, W - .22, .1], .035);
  prop.box('metal', '#7b6a4c', [-L * .22, 0, floor], [L * .54, W - .08, .08], .012);
  for (const side of [-1, 1]) prop.box('paint', colour, [-L * .22, side * (W / 2 - .07), floor + .18], [L * .54, .07, .34], .012);
  prop.box('paint', colour, [-L / 2 + .06, 0, floor + .18], [.08, W - .1, .34], .012);
  for (let i = 0; i < 7; i++) {
    const s = .34 + noise(i, variant, 41) * .34;
    prop.box(i % 3 ? 'matte' : 'wood', ['#8d7a55', '#b9b4a4', '#56616c', '#7a3a30'][i % 4],
      [-L * .42 + (i % 4) * L * .13, (noise(i, 42) - .5) * W * .48, floor + .04 + s / 2 * .7], [s, s, s * .7], .06, noise(i, 43));
  }
  wheels(prop, W, .4, [-L * .3, L * .33]);
  lamps(prop, L, W, H * .38);
};

/** Cab-over lorry with a white box body. Variant picks the cab paint. */
export const boxTruck: Builder = (prop, { L, W, H, variant }) => {
  const colour = CABS[variant % CABS.length], cab = Math.min(2, L * .3), box = L - cab - .18;
  prop.box('matte', DARK, [-.1, 0, .72], [L - .4, W * .42, .26], .03);
  prop.box('paint', colour, [L / 2 - cab / 2 - .04, 0, 1.43], [cab, W - .14, 1.45], .2);
  prop.box('glass', GLASS, [L / 2 - .09, 0, 1.78], [.09, W - .42, .58], .03);
  for (const side of [-1, 1]) {
    prop.box('glass', GLASS, [L / 2 - cab * .4, side * (W / 2 - .075), 1.78], [cab * .46, .03, .54], .008);
    prop.box('metal', DARK, [L / 2 - .22, side * (W / 2 + .02), 1.75], [.05, .08, .34], .008);
  }
  prop.box('paint', colour, [L / 2 - cab * .62, 0, 2.2], [cab * .6, W * .7, .14], .05);
  prop.box('metal', DARK, [L / 2 - .02, 0, .72], [.14, W - .2, .26], .03);
  const x = -L / 2 + box / 2;
  prop.box('paint', BOX_WHITE, [x, 0, (1.02 + H) / 2], [box, W, H - 1.02], .05);
  for (let i = 1; i < 5; i++) for (const side of [-1, 1]) {
    prop.box('metal', '#b9b7ae', [x - box / 2 + i * box / 5, side * (W / 2 + .004), (1.02 + H) / 2], [.05, .014, H - 1.12], .003);
  }
  for (let i = 1; i < 4; i++) prop.box('metal', '#bfbcb2', [x - box / 2 + i * box / 4, 0, H + .006], [.06, W - .12, .02], .004);
  wheels(prop, W, .5, [-L * .36, -L * .2, L * .33]);
  lamps(prop, L, W, .92);
};

/** The long bus on the north road, with roof hatches. */
export const coach: Builder = (prop, { L, W, H, variant }) => {
  const colour = variant ? '#37332d' : '#c3b89c';
  prop.box('matte', DARK, [0, 0, .5], [L - .5, W - .3, .24], .03);
  prop.box('paint', colour, [0, 0, 1.08], [L, W, 1.0], .14);
  prop.box('glass', GLASS, [0, 0, 1.98], [L - .24, W - .08, .8], .05);
  prop.box('paint', colour, [0, 0, H - .22], [L - .06, W - .04, .34], .13);
  const bays = Math.max(5, Math.round(L / 1.3));
  for (let i = 0; i <= bays; i++) for (const side of [-1, 1]) {
    prop.box('paint', colour, [-L / 2 + .14 + i * (L - .28) / bays, side * (W / 2 - .035), 1.98], [.11, .06, .82], .012);
  }
  for (const x of [-L * .24, L * .2]) {
    prop.box('metal', '#9db0c4', [x, 0, H - .03], [.9, .9, .07], .025);
    prop.box('glass', '#6f8aa8', [x, 0, H + .012], [.72, .72, .02], .006);
  }
  wheels(prop, W, .5, [-L * .32, -L * .2, L * .34]);
  lamps(prop, L, W, .86);
};

/** Eight-wheeled armoured carrier with a small turret. */
export const armoredCarrier: Builder = (prop, { L, W, H }) => {
  const hull = '#5e5c42', plate = '#6d6a4c', dark = '#3d3c2c';
  prop.side('paint', hull, [[-L / 2, .7], [-L / 2 + .1, H * .76], [L * .24, H * .76], [L / 2, 1.02], [L / 2 - .24, .56], [-L / 2 + .22, .56]], W * .74, .09);
  for (const side of [-1, 1]) {
    prop.box('paint', plate, [-L * .03, side * (W / 2 - .28), 1.22], [L * .86, .36, .14], .05);
    for (let i = 0; i < 4; i++) prop.box('paint', dark, [-L * .34 + i * L * .19, side * (W / 2 - .09), 1.19], [L * .15, .07, .2], .02);
  }
  wheels(prop, W, .52, [-L * .34, -L * .13, L * .1, L * .31]);
  const top = H * .76;
  prop.lathe('paint', plate, [-L * .04, 0, top], [[0, 0], [.72, 0], [.6, .34], [.42, .42], [0, .42]], 10);
  prop.rod('metal', dark, [.28, 0, top + .24], [L * .34, 0, top + .26], .065);
  for (const [x, y] of [[-L * .3, .42], [-L * .3, -.42], [L * .16, .46]]) {
    prop.lathe('metal', dark, [x, y, top], [[0, 0], [.27, 0], [.24, .07], [0, .07]], 12);
  }
  for (let i = 0; i < 5; i++) prop.box('metal', dark, [-L * .46, -W * .2 + i * W * .1, top + .02], [.34, .06, .03], .004);
  for (let i = 0; i < 6; i++) {
    prop.box('paint', i % 2 ? '#7b7350' : '#46452f', [(noise(i, 51) - .5) * L * .7, (noise(i, 52) - .5) * W * .5, top + .006],
      [.5 + noise(i, 53) * .6, .28, .012], .004, noise(i, 54) * 3);
  }
};

/** Corrugated shipping skip on the west kerb, long side along W. */
export const container: Builder = (prop, { L, W, H }) => {
  const colour = '#6e5236';
  prop.box('metal', colour, [0, 0, H / 2 + .06], [L - .06, W - .06, H - .16], .03);
  const ribs = Math.max(6, Math.round(W / .42));
  for (let i = 0; i <= ribs; i++) {
    const y = -W / 2 + .06 + i * (W - .12) / ribs;
    for (const side of [-1, 1]) prop.box('metal', '#7d5f40', [side * (L / 2 - .025), y, H / 2 + .06], [.05, .09, H - .22], .01);
    if (i % 3 === 0) prop.box('metal', '#80603f', [0, y, H - .02], [L - .1, .09, .06], .012);
  }
  for (const side of [-1, 1]) for (const end of [-1, 1]) prop.box('metal', '#3d2e20', [side * (L / 2 - .06), end * (W / 2 - .06), H / 2], [.12, .12, H], .012);
};

/** Date palm: ringed trunk and a crown of arching fronds spanning the footprint. */
export const palmTree: Builder = (prop, { L, W, H }) => {
  const crown = Math.min(L, W) / 2, head = H - .75;
  const trunk = 7;
  for (let i = 0; i < trunk; i++) {
    const z = i * head / trunk;
    prop.rod('wood', i % 2 ? '#7a5c3a' : '#6a4e31', [i * .016, 0, z], [(i + 1) * .016, 0, z + head / trunk], .2 - i * .009, .17 - i * .008, 10);
  }
  const at: P3 = [trunk * .016, 0, head];
  prop.lathe('wood', '#8a6a34', at, [[0, -.1], [.22, 0], [.24, .18], [0, .3]], 10);
  for (let k = 0; k < 13; k++) {
    const a = k * Math.PI * 2 / 13 + noise(k, 61) * .3, reach = crown * (.78 + noise(k, 62) * .22), lift = k % 2 ? .62 : .3;
    const c = Math.cos(a), s = Math.sin(a);
    const point = (t: number) => new THREE.Vector3(at[0] + c * reach * t, at[1] + s * reach * t,
      Math.min(H - .02, head + .16 + lift * Math.sin(t * Math.PI * .85) - t * t * .55));
    const rings: THREE.Vector3[][] = [];
    for (let i = 0; i <= 5; i++) {
      const t = .06 + i / 5 * .94, p = point(t), half = .3 * Math.sin(Math.min(1, t * 1.1) * Math.PI * .9) + .02;
      rings.push([
        new THREE.Vector3(p.x - s * half, p.y + c * half, p.z - .04), new THREE.Vector3(p.x, p.y, p.z + .035),
        new THREE.Vector3(p.x + s * half, p.y - c * half, p.z - .04), new THREE.Vector3(p.x, p.y, p.z - .02),
      ]);
    }
    prop.loft('matte', ['#4f7a2f', '#5d8a34', '#45702c'][k % 3], rings);
  }
};

/** Barrier posts topped with coiled wire, running along W. */
export const wireFence: Builder = (prop, { L, W, H }) => {
  const posts = Math.max(2, Math.round(W / 2.2));
  const base = Math.min(.34, L * .5);
  prop.box('matte', '#9a958a', [0, 0, .24], [base, W, .48], .08);
  for (let i = 0; i <= posts; i++) {
    const y = -W / 2 + .09 + i * (W - .18) / posts;
    prop.box('metal', '#6e7276', [0, y, H / 2 + .2], [.09, .09, H - .4], .012);
  }
  for (const z of [.9, H - .42]) prop.rod('metal', '#80858a', [0, -W / 2 + .06, z], [0, W / 2 - .06, z], .02, .02, 6);
  const turns = Math.round(W / .34), r = Math.min(.2, L * .4);
  const points: P3[] = [];
  for (let i = 0; i <= turns * 8; i++) {
    const t = i / (turns * 8), a = i / 8 * Math.PI * 2;
    points.push([Math.cos(a) * r, -W / 2 + .1 + t * (W - .2), H - r + Math.sin(a) * r]);
  }
  for (let i = 0; i < points.length - 1; i++) prop.rod('metal', '#aeb3b7', points[i], points[i + 1], .012, .012, 4);
};

/** A row of square concrete porch columns along W, one about every 6 m. */
export const columnRow: Builder = (prop, { L, W, H, variant }) => {
  const size = Math.min(L, .5), n = variant || 2;
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : -W / 2 + size / 2 + i * (W - size) / (n - 1);
    prop.box('matte', '#c7bda6', [0, y, H / 2], [size, size, H], .03);
    prop.box('matte', '#a79d88', [0, y, .11], [size, size, .22], .03);
    prop.box('matte', '#d5ccb6', [0, y, H - .05], [size, size, .1], .02);
  }
};
