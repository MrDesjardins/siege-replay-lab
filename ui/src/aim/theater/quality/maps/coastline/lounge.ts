/**
 * Lounge and room models particular to Coastline. Local frame: +X front, +Y left, +Z up,
 * origin on the floor at the centre of the traced footprint.
 */
import * as THREE from 'three';
import { noise, type Builder, type Prop } from '../../props/kit.ts';

const WHITE = '#f4f1ea', LINEN = '#e6ddcb', BRASS = '#c79e4e', OAK = '#8a5a34', OAK_DARK = '#4a2a18', IRON = '#2a2b2f';
const CUSHIONS = ['#c2264a', '#e58a1f', '#1f8f8a', '#7a3aa8', '#d94f86', '#e0b030'];

const puck = (prop: Prop, color: string, x: number, y: number, z: number, r: number, h: number) =>
  prop.lathe('matte', color, [x, y, z], [[0, 0], [r * .86, 0], [r, h * .35], [r * .94, h * .82], [r * .6, h], [0, h]], 18);

/** A standing water pipe: glass base, brass stem, clay bowl and a looping hose. */
function hookah(prop: Prop, x: number, y: number, z: number, tone: string, turn: number) {
  prop.lathe('glass', tone, [x, y, z], [[0, 0], [.07, .005], [.12, .08], [.1, .17], [.035, .23], [.03, .27], [0, .27]], 16);
  prop.rod('metal', BRASS, [x, y, z + .24], [x, y, z + .62], .018);
  prop.lathe('metal', BRASS, [x, y, z + .5], [[0, 0], [.1, .006], [.1, .014], [0, .02]], 16);
  prop.lathe('matte', '#7a3b22', [x, y, z + .6], [[0, 0], [.035, .01], [.06, .08], [.045, .09], [0, .085]], 12);
  prop.lathe('glow', '#ff8a30', [x, y, z + .687], [[0, 0], [.038, .002], [0, .01]], 10);
  const c = Math.cos(turn), s = Math.sin(turn);
  prop.tube('rubber', '#5b1f2c', [[x, y, z + .3], [x + c * .24, y + s * .24, z + .42], [x + c * .42, y + s * .42, z + .08],
    [x + c * .3 - s * .2, y + s * .3 + c * .2, z + .04]], .016, .1);
}

/** Low seating around a brass tray table with two hookahs: U-shaped sofa open toward +X. */
export const hookahSet: Builder = (prop, { L, W }) => {
  const deep = .55, back = .18;
  const bench = (x0: number, x1: number, y0: number, y1: number, tone: string) => {
    prop.box('wood', OAK_DARK, [(x0 + x1) / 2, (y0 + y1) / 2, .1], [x1 - x0, y1 - y0, .2], .03);
    const along = x1 - x0 > y1 - y0, span = along ? x1 - x0 : y1 - y0, n = Math.max(1, Math.round(span / .65));
    for (let i = 0; i < n; i++) {
      const a = (along ? x0 : y0) + i * span / n, b = a + span / n - .03;
      prop.box('matte', tone, along ? [(a + b) / 2, (y0 + y1) / 2, .28] : [(x0 + x1) / 2, (a + b) / 2, .28],
        along ? [b - a, y1 - y0 - .04, .18] : [x1 - x0 - .04, b - a, .18], .08);
    }
  };
  bench(-L / 2, -L / 2 + deep, -W / 2, W / 2, '#b3213f');
  for (const side of [-1, 1]) bench(-L / 2 + deep, L / 2 - .15, side < 0 ? -W / 2 : W / 2 - deep, side < 0 ? -W / 2 + deep : W / 2, '#b3213f');
  prop.box('matte', '#7c1630', [-L / 2 + back / 2, 0, .55], [back, W, .42], .07);
  for (const side of [-1, 1]) prop.box('matte', '#7c1630', [-.08, side * (W / 2 - back / 2), .55], [L - .25, back, .42], .07);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const y = -W / 2 + .35 + (W - .7) * t;
    prop.box('matte', CUSHIONS[(i * 2 + 1) % CUSHIONS.length], [-L / 2 + back + .1, y, .53], [.14, .34, .32], .08, (noise(i) - .5) * .5, -.25);
  }
  const r = Math.min(.55, (W - 2 * deep) * .42, (L - deep) * .34);
  prop.lathe('wood', OAK_DARK, [.1, 0, 0], [[0, 0], [r * .5, 0], [.07, .1], [.06, .28], [r * .3, .34]], 8);
  prop.lathe('metal', BRASS, [.1, 0, .33], [[0, 0], [r, .004], [r * 1.04, .045], [r * .96, .042], [0, .03]], 28);
  hookah(prop, .1, r * .42, .375, '#2aa6c8', 2.3);
  hookah(prop, .1, -r * .42, .375, '#c0447e', -2.1);
  for (let i = 0; i < 3; i++) prop.lathe('glass', '#cfe8ee', [.1 + r * .55, (i - 1) * r * .3, .365], [[0, 0], [.028, .004], [.034, .08], [.028, .08]], 10);
  for (const side of [-1, 1]) puck(prop, side < 0 ? '#e58a1f' : '#1f8f8a', L / 2 - .25, side * W * .28, 0, .24, .26);
};

/** The curved white lounge seat: a ring open toward +X around a low round table. */
export const roundSofa: Builder = (prop, { L, W, H }) => {
  const R = Math.min(L, W) / 2, seat = .42;
  const arc = (r0: number, r1: number, a0: number, a1: number): [number, number][] => {
    const out: [number, number][] = [], steps = Math.max(2, Math.round((a1 - a0) / .12));
    for (let i = 0; i <= steps; i++) { const a = a0 + (a1 - a0) * i / steps; out.push([Math.cos(a) * r1, Math.sin(a) * r1]); }
    for (let i = steps; i >= 0; i--) { const a = a0 + (a1 - a0) * i / steps; out.push([Math.cos(a) * r0, Math.sin(a) * r0]); }
    return out;
  };
  const from = Math.PI * .3, to = Math.PI * 1.7;
  prop.slab('paint', '#8d86a0', arc(R * .56, R * .97, from, to), 0, .12);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = from + (to - from) * i / n + .012, b = from + (to - from) * (i + 1) / n - .012;
    prop.slab('matte', WHITE, arc(R * .53, R * .84, a, b), .12, seat, .07);
    prop.slab('matte', i % 2 ? WHITE : LINEN, arc(R * .83, R, a, b), .12, H, .08);
    const m = (a + b) / 2;
    if (i % 2 === 0) prop.box('matte', CUSHIONS[i % CUSHIONS.length], [Math.cos(m) * R * .77, Math.sin(m) * R * .77, seat + .17], [.14, .38, .34], .07, m);
  }
  prop.slab('glow', '#b28cff', arc(R * .965, R * .985, from, to), .02, .06, 0);
  prop.lathe('paint', WHITE, [0, 0, 0], [[0, 0], [R * .2, 0], [R * .09, .07], [R * .08, .32], [R * .27, .36], [R * .27, .4], [0, .4]], 24);
  prop.lathe('glass', '#8fd0e8', [0, 0, .4], [[0, 0], [.07, .004], [.1, .12], [.09, .12], [.06, .02], [0, .02]], 14);
  for (let i = 0; i < 3; i++) prop.lathe('glass', '#cfe8ee', [Math.cos(i * 2.1) * .2, Math.sin(i * 2.1) * .2, .4], [[0, 0], [.03, .004], [.008, .02], [.008, .08], [.038, .13], [.03, .15]], 10);
};

/** Low upholstered ottoman with a piped top and a tray. */
export const ottoman: Builder = (prop, { L, W, H, variant }) => {
  const tone = variant === 1 ? '#2a8a96' : LINEN;
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.rod('wood', OAK_DARK, [x * (L / 2 - .09), y * (W / 2 - .09), 0], [x * (L / 2 - .09), y * (W / 2 - .09), .1], .03, .04);
  prop.box('matte', tone, [0, 0, (H + .08) / 2], [L, W, H - .08], .09);
  prop.box('wood', OAK, [0, W * .18, H + .012], [L * .55, W * .3, .024], .006);
  prop.lathe('paint', WHITE, [0, W * .18, H + .024], [[0, 0], [.07, .004], [.1, .06], [.08, .06], [0, .02]], 14);
  prop.box('matte', '#c2264a', [0, -W * .24, H + .02], [L * .4, W * .14, .04], .012);
};

/** Small tub chair, seat facing +X. variant 0 pink, 1 teal. */
export const tubChair: Builder = (prop, { L, W, H, variant }) => {
  const tone = variant === 1 ? '#27a3ad' : '#f0568f', deep = variant === 1 ? '#17737c' : '#c22d68';
  const r = Math.min(L, W) / 2;
  for (const x of [-1, 1]) for (const y of [-1, 1]) prop.rod('metal', BRASS, [x * r * .66, y * r * .66, 0], [x * r * .5, y * r * .5, .18], .018, .026);
  // Round base and cushion, turned with enough sides to read as soft.
  const disc = (color: string, x: number, radius: number, z0: number, z1: number) => {
    const edge = Math.min(.06, (z1 - z0) / 2);
    const profile: [number, number][] = [[0, z0]];
    for (let i = 0; i <= 4; i++) { const t = -Math.PI / 2 + i * Math.PI / 8; profile.push([radius - edge + Math.cos(t) * edge, z0 + edge + Math.sin(t) * edge]); }
    for (let i = 0; i <= 4; i++) { const t = i * Math.PI / 8; profile.push([radius - edge + Math.cos(t) * edge, z1 - edge + Math.sin(t) * edge]); }
    profile.push([0, z1]);
    prop.lathe('matte', color, [x, 0, 0], profile, 32);
  };
  disc(deep, 0, r * .86, .16, .34);
  disc(tone, r * .06, r * .7, .33, .47);
  // The back: a rounded section swept round the rear, shrinking to closed ends.
  const inner = r * .68, mid = (r + inner) / 2, half = (r - inner) / 2, z0 = .24;
  const section: [number, number][] = [[-half * .8, z0], [half * .8, z0], [half, z0 + .03]];
  for (let i = 0; i <= 6; i++) { const t = i * Math.PI / 6; section.push([Math.cos(t) * half, H - half + Math.sin(t) * half]); }
  section.push([-half, z0 + .03]);
  const centre = (z0 + H) / 2;
  const ring = (angle: number, scale: number) => section.map(([u, z]) =>
    new THREE.Vector3(Math.cos(angle) * (mid + u * scale), Math.sin(angle) * (mid + u * scale), centre + (z - centre) * (.85 + .15 * scale)));
  const from = Math.PI * .45, span = Math.PI * 1.1, step = half / mid;
  const rings = [ring(from - step * .9, .35), ring(from - step * .55, .75)];
  for (let i = 0; i <= 32; i++) rings.push(ring(from + span * i / 32, 1));
  rings.push(ring(from + span + step * .55, .75), ring(from + span + step * .9, .35));
  prop.loft('matte', tone, rings);
};

/** Wide square daybed with a checked throw, headboard at -X. */
export const daybed: Builder = (prop, { L, W, H }) => {
  prop.box('wood', OAK_DARK, [0, 0, .14], [L, W, .24], .03);
  prop.box('matte', WHITE, [.03, 0, .37], [L - .14, W - .12, .22], .08);
  prop.box('wood', OAK, [-L / 2 + .06, 0, H / 2], [.12, W, H], .03);
  for (const y of [-.25, .25]) prop.box('matte', LINEN, [-L / 2 + .34, y * W, .56], [.36, W * .4, .16], .075);
  const n = 9, m = 6, x0 = -L * .08, x1 = L / 2 - .1;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const x = x0 + (x1 - x0) * (j + .5) / m, y = -W / 2 + .1 + (W - .2) * (i + .5) / n;
    prop.box('matte', (i + j) % 2 ? '#8e8a80' : '#efe9da', [x, y, .488], [(x1 - x0) / m, (W - .2) / n, .022], .003);
  }
  prop.box('matte', '#d9772c', [L * .42, 0, .505], [.16, W - .1, .03], .008);
};
/** A travel trunk with trim and straps, and a small case lying on it. */
export const trunk: Builder = (prop, { L, W, H, variant }) => {
  const tone = ['#3a2a22', '#2c3a44', '#5a2a2e'][variant % 3], case2 = ['#b4793a', '#c2264a', '#2a8a96'][variant % 3];
  const body = H * .72;
  prop.box('matte', tone, [0, 0, body / 2 + .02], [L - .04, W - .04, body], .06);
  for (const z of [.06, body]) {
    for (const x of [-1, 1]) prop.box('metal', '#b9bfc3', [x * (L / 2 - .025), 0, z], [.05, W, .05], .012);
    for (const y of [-1, 1]) prop.box('metal', '#b9bfc3', [0, y * (W / 2 - .025), z], [L, .05, .05], .012);
  }
  for (const y of [-.22, .22]) prop.box('wood', OAK, [0, y * W, body + .035], [L - .02, .07, .02], .005);
  prop.box('matte', case2, [.02, 0, body + .045 + (H - body - .045) / 2], [L * .6, W * .62, H - body - .045], .045, .14);
  prop.tube('rubber', IRON, [[L * .02, -.09, H - .02], [L * .02, -.06, H + .03], [L * .02, .06, H + .03], [L * .02, .09, H - .02]], .014, .03);
};

/** Cue rack on the wall; H is its middle. */
export const cueRack: Builder = (prop, { L, W, H }) => {
  const x = -L / 2;
  prop.box('wood', OAK_DARK, [x + .02, 0, H], [.04, W, 1.5], .01);
  for (const dz of [-.62, .42]) prop.box('wood', OAK, [x + .07, 0, H + dz], [.09, W - .04, .06], .012);
  const n = Math.max(3, Math.round(W / .17));
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + .1 + (W - .2) * i / (n - 1);
    prop.rod('wood', '#d8b476', [x + .085, y, H - .62], [x + .085, y, H + .78], .016, .008, 8);
    prop.rod('wood', OAK_DARK, [x + .085, y, H - .62], [x + .085, y, H - .2], .0175, .014, 8);
  }
};

/** Rail of rolled and hanging towels; H is the rail height. */
export const towelRail: Builder = (prop, { L, W, H }) => {
  const x = -L / 2 + .09;
  for (const y of [-1, 1]) prop.rod('metal', '#cfd5da', [x - .08, y * (W / 2 - .03), H], [x, y * (W / 2 - .03), H], .014);
  prop.rod('metal', '#cfd5da', [x, -W / 2, H], [x, W / 2, H], .014);
  const n = Math.max(2, Math.floor(W / .42));
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + W * (i + .5) / n;
    prop.box('matte', i % 2 ? '#4fc0d0' : WHITE, [x + .02, y, H - .19], [.05, W / n - .1, .42], .02);
  }
  prop.box('wood', OAK, [-L / 2 + .1, 0, H + .24], [.2, W, .03], .008);
  for (let i = 0; i < n; i++) prop.rod('matte', i % 2 ? WHITE : '#f2b8c8', [-L / 2 + .03, -W / 2 + W * (i + .5) / n, H + .32], [-L / 2 + .19, -W / 2 + W * (i + .5) / n, H + .32], .065);
};
