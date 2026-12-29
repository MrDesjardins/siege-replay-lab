/** Lamps, plants, wall art and architectural fittings. */
import * as THREE from 'three';
import { noise, type Builder, type P3, type Prop } from '../kit.ts';
import { hangingLamp, lantern, radiator as castIron } from '../cellar.ts';
import { wallLamp as tubeLamp } from '../storage.ts';
import { paintingHeight, variantOf } from './spec.ts';
import { ALLOY, BLACK, BRASS, CHROME, CREAM, DARK, OAK, OAK_DARK, PAPER, STEEL, STONE, ball, bays, block, chip, clamp, counted,
  fit, mark, pick, reuse, shadeLamp, soft, stick } from './util.ts';

/** A pointed, slightly folded leaf of length 1 along +X, visible from both sides. */
function leafShape() {
  const p = [[0, 0, 0], [.3, .17, .045], [.68, .13, .03], [1, 0, -.04], [.68, -.13, .03], [.3, -.17, .045], [.34, 0, 0], [.7, 0, .0]];
  const faces = [[0, 6, 1], [1, 6, 7], [1, 7, 2], [2, 7, 3], [0, 5, 6], [5, 7, 6], [5, 4, 7], [4, 3, 7]];
  const position: number[] = [];
  for (const [a, b, c] of faces) position.push(...p[a], ...p[b], ...p[c]);
  // A second skin a hair below, wound the other way.
  for (const [a, b, c] of faces) for (const i of [a, c, b]) position.push(p[i][0], p[i][1], p[i][2] - .004);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  return g;
}

function leaf(prop: Prop, color: string, at: P3, yaw: number, pitch: number, length: number, width = length, roll = 0) {
  prop.instance('common-leaf', leafShape, 'matte', color, new THREE.Matrix4().compose(new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, pitch, yaw, 'ZYX')), new THREE.Vector3(length, width, length)));
}

export const plant: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('plant', variant);
  const r = Math.min(L, W) / 2;
  const pot = Math.min(H * .3, r * 1.3, .5), pr = Math.min(r * .68, pot * .85);
  const tone = ['#a9573a', '#d9d4c6', '#3d4a52', '#b6ada0'][v];
  prop.lathe('matte', tone, [0, 0, 0], [[0, 0], [pr * .72, 0], [pr * .95, pot * .85], [pr * 1.05, pot * .86], [pr * 1.05, pot], [pr * .9, pot], [pr * .86, pot * .86], [0, pot * .86]], 16);
  prop.lathe('matte', '#3b2a1c', [0, 0, pot * .9], [[0, 0], [pr * .87, 0]], 16);
  const greens = ['#3f7d3a', '#4f9142', '#2f6a34', '#66a04a'];
  const rise = H - pot;
  // Leaves stay inside the footprint: reach is the horizontal room from a given point.
  const reach = (x: number, y: number) => r - Math.hypot(x, y);
  const place = (from: P3, yaw: number, pitch: number, length: number, width: number, seed: number) => {
    const max = Math.max(.02, reach(from[0], from[1]) - .004) / Math.max(.25, Math.cos(pitch) + .1);
    let l = Math.min(length, max);
    const rising = -Math.sin(pitch);
    if (rising > 0) l = Math.min(l, (H - from[2]) / (rising + .08));
    if (l < .015) return;
    leaf(prop, pick(greens, seed), from, yaw, pitch, l, Math.min(width, l));
  };
  if (v === 0) {
    const n = 34;
    for (let i = 0; i < n; i++) {
      const t = i / n, a = i * 2.39996;
      const z = pot + rise * (.08 + t * .6), off = r * .16 * noise(i, 1);
      const tip: P3 = [Math.cos(a) * off, Math.sin(a) * off, z];
      if (i % 4 === 0) stick(prop, 'matte', '#4d6b2c', [0, 0, pot * .9], tip, .006);
      place(tip, a, -.25 - t * .8 + noise(i, 2) * .5, Math.min(r * 1.2, rise * .55) * (.8 + noise(i, 3) * .35), r, i);
    }
    for (let i = 0; i < 5; i++) place([0, 0, H - rise * .3], i * 1.3, -1.25, rise * .29, r * .5, i + 40);
  } else if (v === 1) {
    const crown = pot + rise * .72, lean = r * .12;
    for (let i = 0; i < 6; i++) {
      const a = pot * .9 + (crown - pot * .9) * i / 6, b = pot * .9 + (crown - pot * .9) * (i + 1) / 6;
      prop.rod('wood', i % 2 ? '#7a5c38' : '#8c6d45', [lean * (i / 6) ** 2, 0, a], [lean * ((i + 1) / 6) ** 2, 0, b], Math.max(.012, r * .1) * (1.15 - i * .05), Math.max(.01, r * .085) * (1.1 - i * .05), 8);
    }
    for (let i = 0; i < 9; i++) {
      // Each frond: a drooping stem with leaflets.
      const a = i / 9 * Math.PI * 2 + .2, c = Math.cos(a), s = Math.sin(a), len = (r - lean) * (.8 + noise(i, 4) * .18);
      const top = Math.min(H - crown - .02, rise * (.12 + noise(i, 5) * .16));
      const point = (t: number): P3 => [lean + c * len * t, s * len * t, crown + top * (t * 2.4 - t * t * 2.6)];
      prop.tube('matte', '#4d6b2c', [point(0), point(.35), point(.68), point(1)], .006, .1, 5);
      for (let k = 1; k <= 7; k++) for (const side of [-1, 1]) {
        const at = point(k / 8);
        place(at, a + side * .95, .35, len * .34 * (1 - k / 11), len * .14, i);
      }
    }
    for (let i = 0; i < 4; i++) place([lean, 0, crown], i * 1.6, -1.3, H - crown, r * .2, i);
  } else if (v === 2) {
    const trunk = pot + rise * .45;
    prop.tube('wood', '#6d5034', [[0, 0, pot * .9], [r * .06, -r * .03, pot + rise * .22], [0, 0, trunk]], Math.max(.014, r * .07), .15, 8);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26, end: P3 = [Math.cos(a) * r * .4, Math.sin(a) * r * .4, pot + rise * (.62 + .1 * (k % 2))];
      prop.tube('wood', '#6d5034', [[0, 0, trunk - rise * .1], [end[0] * .5, end[1] * .5, end[2] - rise * .1], end], Math.max(.008, r * .03), .2, 5);
      for (let i = 0; i < 22; i++) {
        const b = i * 2.39996, u = noise(k, i) * 2 - 1, q = Math.sqrt(1 - u * u) * r * .34;
        const at: P3 = [end[0] + Math.cos(b) * q, end[1] + Math.sin(b) * q, clamp(end[2] + u * rise * .2, pot + .05, H - .05)];
        place(at, b, -.15 + (noise(i, k) - .5), Math.min(.19, r * .52), .5, i + k);
      }
    }
    for (let i = 0; i < 6; i++) place([0, 0, H - rise * .16], i * 1.05, -1.1, rise * .17, r * .25, i);
  } else {
    // Snake plant: stiff upright blades.
    for (let i = 0; i < 19; i++) {
      const a = i * 2.39996, q = pr * .62 * Math.sqrt(i / 19), at: P3 = [Math.cos(a) * q, Math.sin(a) * q, pot * .88];
      const len = rise * (.5 + noise(i, 8) * .5) + pot * .1, pitch = -Math.PI / 2 + .04 + noise(i, 9) * .18;
      const l = Math.min(len, (H - at[2]) * .995, Math.max(.05, (r - q) / Math.max(.05, Math.cos(pitch) + .06)));
      leaf(prop, i % 3 ? '#4f8a48' : '#8ca64a', at, a, pitch, l, Math.min(.36, r * .5 / l), 0);
    }
  }
};

export const floorLamp: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('floorLamp', variant);
  const r = Math.min(L, W) / 2;
  if (v === 0) {
    prop.lathe('metal', DARK, [0, 0, 0], [[0, 0], [r * .7, 0], [r * .68, .025], [.03, .05], [0, .05]], 20);
    prop.rod('metal', BRASS, [0, 0, .03], [0, 0, H - .3], .014, .014, 10);
    const h = Math.min(.34, H * .22);
    prop.lathe('glow', '#f2dcaa', [0, 0, H - h], [[r * .96, 0], [r * .68, h], [r * .62, h], [r * .9, 0], [r * .96, 0]], 22);
    for (const [z, k] of [[H - h, .96], [H - .006, .68]] as const) prop.tube('metal', BRASS, Array.from({ length: 18 }, (_, i): P3 => [Math.cos(i * Math.PI / 9) * r * (k - .02), Math.sin(i * Math.PI / 9) * r * (k - .02), z]), .006, .03, 5, true);
    prop.lathe('glow', '#fff5d8', [0, 0, H - h * .66], [[0, 0], [r * .2, h * .12], [0, h * .34]], 10);
    ball(prop, 'metal', BRASS, [0, 0, H - h - .03], .022);
  } else if (v === 1) {
    const apex = H - .3;
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + .5;
      prop.rod('wood', OAK, [Math.cos(a) * r * .88, Math.sin(a) * r * .88, 0], [Math.cos(a) * r * .08, Math.sin(a) * r * .08, apex], .018, .013, 8);
    }
    prop.rod('metal', BLACK, [0, 0, apex - .06], [0, 0, apex + .08], .03, .02, 12);
    prop.lathe('glow', '#f0e4c6', [0, 0, H - .28], [[r * .82, 0], [r * .82, .28], [r * .77, .28], [r * .77, 0], [r * .82, 0]], 22);
    prop.lathe('glow', '#fff5d8', [0, 0, H - .2], [[0, 0], [r * .24, .04], [0, .12]], 10);
  } else {
    prop.lathe('metal', BLACK, [0, 0, 0], [[0, 0], [r * .72, 0], [r * .66, .03], [.03, .07], [0, .07]], 20);
    prop.rod('metal', ALLOY, [0, 0, .04], [0, 0, H - .13], .018, .014, 10);
    prop.lathe('metal', ALLOY, [0, 0, H - .15], [[0, 0], [.04, 0], [r * .92, .14], [r * .98, .15], [r * .86, .15], [.03, .05], [0, .05]], 22);
    prop.lathe('glow', '#fff0cc', [0, 0, H - .06], [[0, 0], [r * .66, .045]], 20);
    ball(prop, 'metal', BRASS, [0, 0, H * .55], .032);
  }
};

export const tableLamp: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('tableLamp', variant);
  const r = Math.min(L, W) / 2, tall = Math.min(H, .5, Math.max(.3, r * 3)), z = H - tall;
  if (v === 0) {
    shadeLamp(prop, 0, 0, z, tall, '#eee0bb', '#3d5a6a');
    prop.lathe('paint', '#3d5a6a', [0, 0, z + .02], [[r * .12, 0], [r * .42, tall * .1], [r * .46, tall * .2], [r * .22, tall * .34], [r * .1, tall * .4]], 16);
  } else if (v === 1) {
    // Banker's lamp: brass stem and a green half-cylinder shade.
    const half = Math.min(r * .84, .16), sr = Math.min(.065, tall * .17);
    block(prop, 'metal', BRASS, -r * .5, r * .5, -r * .62, r * .62, z, z + .025, .01);
    prop.tube('metal', BRASS, [[-r * .3, 0, z + .02], [-r * .3, 0, H - sr * .8], [0, 0, H - sr * .5]], .012, .05, 8);
    const rings = [-half, half].map(y => Array.from({ length: 18 }, (_, i) => {
      const a = i <= 8 ? i / 8 * Math.PI : (17 - i) / 8 * Math.PI, k = i <= 8 ? 1 : .8;
      return new THREE.Vector3(Math.cos(a) * sr * k, y, H - sr + Math.sin(a) * sr * k);
    }));
    prop.loft('paint', '#1f6b45', rings);
    prop.rod('glow', '#ffedb8', [0, -half * .9, H - sr * .8], [0, half * .9, H - sr * .8], sr * .3, sr * .3, 8);
    for (const y of [-half, half]) ball(prop, 'metal', BRASS, [0, y, H - sr * .6], .014);
    stick(prop, 'metal', BRASS, [r * .2, r * .3, z + .02], [r * .2, r * .3, z + tall * .5], .003);
  } else {
    // Jointed task lamp.
    const base: P3 = [-r * .55, 0, z], elbow: P3 = [-r * .7, 0, z + tall * .62], neck: P3 = [r * .1, 0, H - .05];
    prop.lathe('paint', '#c0392b', base, [[0, 0], [r * .42, 0], [r * .38, .025], [.02, .04], [0, .04]], 16);
    for (const y of [-.016, .016]) {
      stick(prop, 'metal', ALLOY, [base[0], y, z + .03], [elbow[0], y, elbow[2]], .007);
      stick(prop, 'metal', ALLOY, [elbow[0], y, elbow[2]], [neck[0], y, neck[2]], .007);
    }
    for (const p of [elbow, neck]) prop.rod('paint', '#c0392b', [p[0], -.03, p[2]], [p[0], .03, p[2]], .018, .018, 10);
    const tip: P3 = [r * .55, 0, H - Math.min(.14, tall * .4)];
    prop.rod('paint', '#c0392b', [neck[0], 0, neck[2]], tip, .03, Math.min(.075, r * .44), 14);
    ball(prop, 'glow', '#fff0c4', [tip[0] - .008, 0, tip[2] - .004], Math.min(.042, r * .26));
  }
};

export const ceilingLamp: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('ceilingLamp', variant);
  const r = Math.min(L, W) / 2;
  if (v === 0) {
    const R = Math.min(r, .4);
    stick(prop, 'metal', BLACK, [0, 0, H + .1], [0, 0, H + .29], .006);
    prop.lathe('metal', BLACK, [0, 0, H + .28], [[0, .02], [.05, .02], [.045, 0], [0, 0]], 12);
    prop.lathe('paint', '#2f4b46', [0, 0, H - .06], [[R, 0], [R * .93, .07], [R * .55, .15], [.045, .18], [0, .18]], 22);
    prop.lathe('glow', '#ffe3a6', [0, 0, H - .055], [[R * .98, 0], [R * .9, .07], [R * .5, .14], [0, .14]].reverse() as [number, number][], 22);
    ball(prop, 'glow', '#fff6da', [0, 0, H - .02], Math.min(.065, R * .36));
    prop.tube('metal', BRASS, Array.from({ length: 18 }, (_, i): P3 => [Math.cos(i * Math.PI / 9) * (R - .008), Math.sin(i * Math.PI / 9) * (R - .008), H - .06]), .008, .03, 5, true);
    return;
  }
  if (v === 1) {
    const along = L >= W, long = along ? L : W, short = Math.min(.42, along ? W : L);
    const put = (finish: 'metal' | 'glow', color: string, u0: number, u1: number, s0: number, s1: number, z0: number, z1: number) =>
      block(prop, finish, color, along ? u0 : s0, along ? u1 : s1, along ? s0 : u0, along ? s1 : u1, z0, z1, .006);
    put('metal', '#d5d8d9', -long / 2, long / 2, -short / 2, short / 2, H, H + .07);
    for (const s of short > .2 ? [-.25, .25] : [0]) {
      const half = Math.min(.035, short * .2);
      put('glow', '#f2fbff', -long / 2 + .06, long / 2 - .06, s * short - half, s * short + half, H - .035, H);
    }
    for (const u of [-long / 2, long / 2 - .05]) put('metal', '#9ba1a5', u, u + .05, -short / 2, short / 2, H - .05, H);
    for (const u of [-long * .32, long * .32]) stick(prop, 'metal', STEEL, along ? [u, 0, H + .06] : [0, u, H + .06], along ? [u, 0, H + .29] : [0, u, H + .29], .006);
    return;
  }
  if (r < .2) {
    // Too small for arms: the cellar's caged pendant.
    const from = mark(prop);
    reuse(prop, hangingLamp, { L: r * 2, W: r * 2, H, variant: 0 });
    fit(prop, from, L, W, H - .3, H + .3);
    return;
  }
  const R = Math.min(r, .65) - .04;
  stick(prop, 'metal', BRASS, [0, 0, H - .1], [0, 0, H + .29], .012);
  prop.lathe('metal', BRASS, [0, 0, H + .26], [[0, .035], [.08, .035], [.07, 0], [0, 0]], 14);
  prop.lathe('metal', BRASS, [0, 0, H - .2], [[0, 0], [.02, .02], [.06, .08], [.03, .14], [.05, .2], [0, .24]], 14);
  const arms = counted(R * 14, 1, 5, 10);
  for (let i = 0; i < arms; i++) {
    const a = i / arms * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    prop.tube('metal', BRASS, [[0, 0, H - .08], [c * R * .5, s * R * .5, H - .2], [c * R, s * R, H - .06]], .01, R * .4, 6);
    prop.lathe('metal', BRASS, [c * R, s * R, H - .065], [[0, 0], [.035, .012], [.03, .018], [0, .018]], 10);
    prop.rod('paint', CREAM, [c * R, s * R, H - .05], [c * R, s * R, H + .03], .013, .013, 8);
    ball(prop, 'glow', '#ffd68a', [c * R, s * R, H + .055], .022);
    ball(prop, 'glass', '#cfe6ee', [c * R * .66, s * R * .66, H - .24], .018);
  }
};

export const wallLamp: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('wallLamp', variant);
  const rear = -L / 2, z = Math.max(H, .25);
  if (v === 1 || v === 2) {
    const from = mark(prop);
    reuse(prop, v === 1 ? lantern : tubeLamp, { L: Math.max(.34, L), W: Math.min(W, .7), H: z, variant: 0 });
    // Keep the back plate on the wall before trimming any overflow.
    for (const part of prop.parts.slice(from[0])) part.geometry.translate(rear - -Math.max(.34, L) / 2, 0, 0);
    for (const item of prop.instances.slice(from[1])) item.matrix.premultiply(new THREE.Matrix4().makeTranslation(rear - -Math.max(.34, L) / 2, 0, 0));
    fit(prop, from, L, W, z - (v === 1 ? .18 : .14), z + (v === 1 ? .18 : .14));
    return;
  }
  if (v === 0) {
    const w = Math.min(W, .34), d = Math.min(L, .22);
    block(prop, 'metal', BRASS, rear, rear + .022, -w * .2, w * .2, z - .14, z + .06, .008);
    prop.tube('metal', BRASS, [[rear + .02, 0, z - .08], [rear + d * .55, 0, z - .11], [rear + d * .55, 0, z - .02]], .011, .04, 8);
    prop.lathe('metal', BRASS, [rear + d * .55, 0, z - .03], [[0, 0], [.035, .015], [0, .02]], 10);
    const r = Math.min(d * .44, w * .4);
    prop.lathe('glow', '#ffdd9c', [rear + d * .55, 0, z - .01], [[r * .62, 0], [r, .15], [r * .92, .15], [r * .56, 0], [r * .62, 0]], 16);
    ball(prop, 'glow', '#fff5d6', [rear + d * .55, 0, z + .06], r * .35);
    return;
  }
  // Emergency unit: battery box with two heads.
  const w = Math.min(W, .46), d = Math.min(L, .22);
  block(prop, 'paint', '#d8d6cc', rear, rear + d * .5, -w / 2, w / 2, z - .13, z + .02, .02);
  chip(prop, 'glow', '#4fe07a', [rear + d * .5 + .002, w * .3, z - .09], [.004, .03, .014]);
  chip(prop, 'matte', '#c0392b', [rear + d * .5 + .002, -w * .08, z - .055], [.004, w * .4, .04]);
  for (const s of [-1, 1]) {
    const y = s * w * .27;
    stick(prop, 'metal', DARK, [rear + d * .25, y, z], [rear + d * .45, y, z + .07], .01);
    const k = Math.min(1, w / .4), t = d / .22;
    prop.rod('paint', '#3a3d42', [rear + d * .3, y, z + .09], [rear + d * .82, y + s * .02 * k * t, z + .09 - .015 * t], .04 * k, .055 * k, 14);
    prop.rod('glow', '#fff6d0', [rear + d * .82, y + s * .02 * k * t, z + .09 - .015 * t], [rear + d * .86, y + s * .022 * k * t, z + .09 - .016 * t], .045 * k, .042 * k, 14);
  }
};

export const painting: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('painting', variant);
  const h = paintingHeight(W, v), z = Math.max(H, h / 2), rear = -L / 2, d = Math.min(L, .07);
  const frame = v === 2 ? BLACK : v === 3 ? OAK : v === 1 ? '#b58a3a' : '#7a5126';
  const bar = v === 2 ? .025 : clamp(Math.min(W, h) * .09, .03, .085);
  const face = rear + Math.min(.024, d * .6);
  block(prop, 'matte', '#2b241d', rear, rear + d * .3, -W / 2 + .01, W / 2 - .01, z - h / 2 + .01, z + h / 2 - .01, .002);
  for (const s of [-1, 1]) {
    block(prop, 'wood', frame, rear, rear + d, -W / 2, W / 2, z + s * (h / 2 - bar / 2) - bar / 2, z + s * (h / 2 - bar / 2) + bar / 2, Math.min(.012, d * .3));
    block(prop, 'wood', frame, rear, rear + d, s * (W / 2 - bar / 2) - bar / 2, s * (W / 2 - bar / 2) + bar / 2, z - h / 2 + bar, z + h / 2 - bar, Math.min(.012, d * .3));
  }
  const iw = W - bar * 2, ih = h - bar * 2;
  let layer = 0;
  const paint = (color: string, y: number, zz: number, w: number, tall: number, roll = 0) =>
    chip(prop, 'matte', color, [face + (layer++) * .00035, y * iw, z + zz * ih], [.002, w * iw, tall * ih], 0, 0, roll);
  /** A flat triangle, for peaks. */
  const peak = (color: string, y: number, base: number, w: number, tall: number) => {
    const x = face + (layer++) * .00035;
    const shape: [number, number][] = [[(y - w / 2) * iw, z + base * ih], [(y + w / 2) * iw, z + base * ih], [y * iw, z + (base + tall) * ih]];
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(shape.map(([a, b]) => new THREE.Vector2(a, b))), { depth: .002, bevelEnabled: false });
    g.rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x - .001, 0, 0);
    prop.add('matte', color, g);
  };
  if (v === 0) {
    paint('#9cc3d8', 0, .18, 1, .64);
    paint('#e8d9b0', 0, -.04, 1, .2);
    peak('#6d7f95', -.2, -.14, .56, .48);
    peak('#55677c', .17, -.14, .6, .38);
    peak('#eef2f5', -.2, .18, .187, .16);
    paint('#4d7a46', 0, -.29, 1, .42);
    paint('#3f8fa8', .08, -.34, .5, .12);
    for (const y of [-.38, -.31, .34, .4]) peak('#22482c', y, -.3, .09, .26);
    paint('#f4e2a0', .3, .33, .1, .13, Math.PI / 4);
  } else if (v === 1) {
    paint('#3a3326', 0, 0, 1, 1);
    paint('#24304a', 0, -.3, .66, .4);
    peak('#e8e2d0', 0, -.3, .2, .22);
    const x = face + (layer++) * .00035;
    for (const [color, y, zz, ry, rz, k] of [['#3b2a1e', 0, .14, .19, .2, 0], ['#d8a882', 0, .09, .15, .17, 1]] as const) {
      const g = new THREE.CircleGeometry(1, 20).scale(ry * iw, rz * ih, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x + k * .001, y, z + zz * ih);
      prop.add('matte', color, g);
    }
    layer += 6;
    for (const y of [-.055, .055]) paint('#2b1d14', y, .1, .03, .018);
    paint('#a4564c', 0, .0, .08, .016);
  } else if (v === 2) {
    paint('#e9e4d6', 0, 0, 1, 1);
    paint('#c0392b', -.22, .14, .34, .52);
    paint('#2f5d8a', .18, -.18, .48, .34);
    paint('#e3b23c', .24, .22, .22, .3, .35);
    paint('#1f2124', -.02, -.02, .9, .03, -.22);
    paint('#1f2124', .06, .06, .03, .8, .12);
    paint('#3d7a55', -.28, -.28, .18, .2);
  } else {
    paint('#b08455', 0, 0, 1, 1);
    paint('#dfd9c4', -.12, .02, .62, .78);
    for (const [y, zz, w, t, r] of [[-.27, .12, .2, .06, .6], [-.1, -.08, .3, .02, -.3], [.02, .2, .26, .02, .2], [-.16, -.22, .22, .09, -.5]] as const) paint('#8fae7a', y, zz, w, t, r);
    for (const zz of [-.18, .04, .24]) paint('#8a8578', -.12, zz, .6, .006);
    for (const y of [-.3, -.06, .12]) paint('#8a8578', y, .02, .006, .76);
    for (const [y, zz] of [[-.3, .2], [-.02, -.05], [.1, .26]] as const) paint('#c0392b', y, zz, .03, .055);
    paint('#c0392b', -.16, .08, .3, .008, .75);
    paint(PAPER, .33, .2, .24, .34, .06);
    paint('#e0c04a', .34, -.22, .2, .24, -.08);
    for (let i = 0; i < 4; i++) paint('#6d6a62', .33, .3 - i * .07, .18, .012);
  }
};

export const fireplace: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('fireplace', variant);
  const rear = -L / 2, front = L / 2;
  const chimney = H >= 1.8;
  const mantel = chimney ? Math.min(1.3, H * .55) : H >= 1.15 ? Math.min(1.2, H - .25) : H - .001;
  const face = front - Math.min(.16, L * .28), pier = clamp(W * .17, .16, .34), open = W - pier * 2;
  const lintel = mantel - .06 - clamp(mantel * .2, .14, .26);
  const stone = ['#9d9789', '#8f4a36', '#e6e3da'][v];
  block(prop, 'paint', v === 1 ? '#6d665c' : '#56524c', rear, front, -W / 2, W / 2, 0, .07, .016);
  block(prop, 'matte', '#151210', rear, rear + .05, -open / 2 - .02, open / 2 + .02, .07, lintel + .02, .002);
  const masonry = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, seed: number) => {
    if (v === 2) { block(prop, 'paint', stone, x0, x1, y0, y1, z0, z1, .012); return; }
    // Courses of separate blocks over a mortar core.
    block(prop, 'matte', v === 1 ? '#b7ad9c' : '#7c776c', x0, x1 - .018, y0 + .006, y1 - .006, z0, z1, .004);
    const rh = v === 1 ? .09 : .17, rows = Math.max(1, Math.round((z1 - z0) / rh)), h = (z1 - z0) / rows;
    const tones = v === 1 ? ['#8f4a36', '#9e543c', '#7f4030', '#a8603f'] : ['#9d9789', '#aaa497', '#8b867a', '#b3ad9e'];
    for (let r = 0; r < rows; r++) {
      const unit = v === 1 ? .22 : .3, n = Math.max(1, Math.round((y1 - y0) / unit));
      let y = y0;
      for (let i = 0; i < n + (r % 2) && y < y1 - .02; i++) {
        const w = Math.min(y1 - y, (y1 - y0) / n * (r % 2 && i === 0 ? .5 : 1));
        block(prop, 'matte', pick(tones, seed + r * 7 + i), x1 - .05, x1 - noise(seed + r, i) * .008, y + .006, y + w - .006, z0 + h * r + .006, z0 + h * (r + 1) - .006, .01);
        y += w;
      }
    }
  };
  for (const s of [-1, 1]) masonry(rear, face, s > 0 ? open / 2 : -W / 2, s > 0 ? W / 2 : -open / 2, .07, lintel, s + 3);
  masonry(rear, face, -W / 2, W / 2, lintel, mantel - .06, 11);
  block(prop, 'wood', v === 2 ? '#f0ede4' : '#4b2f1d', rear, front - .01, -W / 2, W / 2, mantel - .06, mantel, .018);
  if (v === 2) for (const s of [-1, 1]) block(prop, 'paint', '#f0ede4', face - .002, face + .02, s * (W / 2 - pier / 2) - .045, s * (W / 2 - pier / 2) + .045, .12, lintel - .04, .012);
  // Fire: grate, logs and flames.
  const fx = (rear + face) / 2 + .02;
  for (const y of [-open * .3, open * .3]) block(prop, 'metal', BLACK, rear + .05, face - .03, y - .012, y + .012, .07, .11, .004);
  for (let i = 0; i < 4; i++) {
    const y = (i - 1.5) * open * .08, z = .14 + (i % 2) * .05;
    prop.rod('wood', i % 2 ? '#4a2c18' : '#3b2313', [fx - .06 + (i % 2) * .06, y - open * .24, z], [fx + .04 - (i % 2) * .05, y + open * .24, z + .03], .038, .032, 8);
  }
  for (let i = 0; i < 7; i++) {
    const y = (i - 3) * open * .09, tall = (lintel - .25) * (.35 + noise(i, 5) * .45);
    if (tall < .05) continue;
    prop.lathe('glow', i % 2 ? '#ff7a22' : '#ff9d2e', [fx + (i % 3 - 1) * .04, y, .17], [[0, 0], [.04, tall * .25], [.018, tall * .65], [0, tall]], 7);
    prop.lathe('glow', '#ffd868', [fx + (i % 3 - 1) * .04 + .03, y, .17], [[0, 0], [.02, tall * .18], [0, tall * .5]], 6);
  }
  for (const s of [-1, 1]) block(prop, 'metal', BLACK, face - .02, face + .006, s * open / 2 - .018, s * open / 2 + .018, .07, lintel, .003);
  block(prop, 'metal', BLACK, face - .02, face + .006, -open / 2, open / 2, lintel - .025, lintel + .012, .003);
  if (chimney) {
    masonry(rear, rear + Math.max(.14, (face - rear) * .72), -W * .34, W * .34, mantel, H, 23);
    block(prop, 'wood', v === 2 ? '#c9a24a' : '#3b2618', rear + Math.max(.14, (face - rear) * .72), rear + Math.max(.14, (face - rear) * .72) + .03, -.26, .26, mantel + .24, Math.min(H - .08, mantel + .68), .008);
    chip(prop, 'matte', '#8fb0c0', [rear + Math.max(.14, (face - rear) * .72) + .032, 0, (mantel + .24 + Math.min(H - .08, mantel + .68)) / 2], [.004, .44, Math.min(H - .08, mantel + .68) - mantel - .32]);
  }
  const room = H - mantel;
  if (room >= .14) {
    const x = chimney ? front - .1 : rear + L * .5;
    prop.rod('wood', OAK_DARK, [x - .02, 0, mantel + .08], [x + .02, 0, mantel + .08], .08, .08, 18);
    prop.rod('paint', PAPER, [x + .02, 0, mantel + .08], [x + .024, 0, mantel + .08], .062, .062, 18);
    stick(prop, 'metal', BLACK, [x + .027, 0, mantel + .08], [x + .027, .035, mantel + .1], .004);
    for (const s of [-1, 1]) {
      const h = Math.min(.2, room - .03);
      prop.lathe('metal', BRASS, [x, s * W * .34, mantel], [[0, 0], [.04, 0], [.012, .02], [.012, h * .5], [.025, h * .55], [0, h * .55]], 10);
      prop.rod('paint', CREAM, [x, s * W * .34, mantel + h * .55], [x, s * W * .34, mantel + h], .012, .012, 8);
      ball(prop, 'glow', '#ffc45e', [x, s * W * .34, mantel + h + .014], .012);
    }
  }
};

export const radiator: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('radiator', variant);
  if (v === 0) {
    const from = mark(prop);
    reuse(prop, castIron, { L: Math.min(L, .22), W: W - .14, H: H, variant: 0 });
    fit(prop, from, L, W, 0, H);
    return;
  }
  const rear = -L / 2, d = Math.min(L, .12), x = rear + d * .7;
  block(prop, 'paint', '#dfe0dc', x - d * .28, x + d * .18, -W / 2 + .03, W / 2 - .03, .12, H - .02, .016);
  const ribs = counted(W - .1, .075, 4, 30);
  bays(ribs, W - .1).forEach(y => block(prop, 'paint', '#ecede9', x + d * .16, x + d * .3, y - .022, y + .022, .15, H - .06, .012));
  block(prop, 'paint', '#cfd1cd', x - d * .3, x + d * .24, -W / 2 + .03, W / 2 - .03, H - .02, H, .006);
  for (let i = 0; i < ribs; i++) chip(prop, 'matte', '#5d6163', [x - d * .03, -W / 2 + .07 + (W - .14) * i / (ribs - 1), H - .001], [d * .3, .02, .001]);
  for (const s of [-1, 1]) {
    prop.tube('metal', CHROME, [[x, s * (W / 2 - .05), .16], [x, s * (W / 2 - .018), .16], [x, s * (W / 2 - .018), .012]], .012, .03, 6);
    prop.rod('paint', s > 0 ? '#c0392b' : '#e8e8e4', [x, s * (W / 2 - .018), .2], [x, s * (W / 2 - .018), .26], .017, .017, 10);
    for (const z of [.25, H - .15]) block(prop, 'metal', STEEL, rear, x - d * .25, s * W * .33 - .015, s * W * .33 + .015, z - .015, z + .015, .003);
  }
};

export const column: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('column', variant);
  const r = Math.min(L, W) / 2;
  if (v === 0) {
    block(prop, 'matte', '#8f8d86', -L / 2, L / 2, -W / 2, W / 2, 0, .14, .02);
    block(prop, 'matte', '#aaa79e', -L / 2 + .022, L / 2 - .022, -W / 2 + .022, W / 2 - .022, .14, H - .12, .016);
    block(prop, 'matte', '#8f8d86', -L / 2 + .005, L / 2 - .005, -W / 2 + .005, W / 2 - .005, H - .12, H, .02);
    // Hazard wrap on the corners at vehicle height.
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (let i = 0; i < 6; i++) {
      block(prop, 'paint', i % 2 ? '#1d1e20' : '#d9b12f', x * (L / 2 - .02) - .012, x * (L / 2 - .02) + .012, y * (W / 2 - .02) - .012, y * (W / 2 - .02) + .012, .2 + i * .14, .2 + (i + 1) * .14, .004);
    }
  } else if (v === 1) {
    block(prop, 'matte', '#a9a394', -L / 2, L / 2, -W / 2, W / 2, 0, .1, .016);
    prop.lathe('matte', STONE, [0, 0, .1], [[0, 0], [r * .96, 0], [r * .98, .06], [r * .84, .1], [r * .9, .16], [r * .76, .2], [r * .7, H * .5], [r * .66, H - .36], [r * .8, H - .32], [r * .72, H - .28], [r * .98, H - .2], [0, H - .2]], 24);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      stick(prop, 'matte', '#a39d8e', [Math.cos(a) * r * .765, Math.sin(a) * r * .765, .34], [Math.cos(a) * r * .665, Math.sin(a) * r * .665, H - .4], r * .035);
    }
    block(prop, 'matte', '#a9a394', -L / 2, L / 2, -W / 2, W / 2, H - .1, H, .016);
  } else {
    const p = Math.min(r * .62, .13);
    block(prop, 'matte', '#8f8d86', -r * .8, r * .8, -r * .8, r * .8, 0, .12, .02);
    block(prop, 'wood', '#7a5434', -p, p, -p, p, .12, H, .018);
    for (const s of [-1, 1]) {
      prop.box('wood', '#6a472b', [0, s * (p + Math.min(.16, W / 2 - p - .02) * .5), H - .28], [p * .9, .05, Math.hypot(Math.min(.16, W / 2 - p - .02), .36)], .008, 0, 0, -s * Math.atan2(Math.min(.16, W / 2 - p - .02), .36));
      prop.box('metal', DARK, [0, 0, s > 0 ? H - .5 : .3], [p * 2.08, p * 2.08, .06], .006);
    }
    block(prop, 'wood', '#6a472b', -p * 1.1, p * 1.1, -Math.min(W / 2, p + .2), Math.min(W / 2, p + .2), H - .12, H, .016);
  }
};

export const railing: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('railing', variant);
  const alongX = L > W, long = alongX ? L : W, deep = Math.min(alongX ? W : L, .12);
  const at = (u: number, s: number, z: number): P3 => alongX ? [u, s, z] : [s, u, z];
  const box = (finish: 'wood' | 'metal', color: string, u0: number, u1: number, s: number, z0: number, z1: number, bevel = .008) => {
    const a = at(u0, -s, z0), b = at(u1, s, z1);
    block(prop, finish, color, a[0], b[0], a[1], b[1], z0, z1, bevel);
  };
  const posts = counted(long, 1.3, 1, 9) + 1, spot = (i: number, inset: number) => -long / 2 + inset + (long - inset * 2) * i / (posts - 1);
  const p = Math.min(deep / 2, v === 0 ? .045 : .03);
  if (v === 0) {
    for (let i = 0; i < posts; i++) {
      const u = spot(i, p);
      box('wood', OAK_DARK, u - p, u + p, p, 0, H - .03);
      ball(prop, 'wood', OAK_DARK, at(u, 0, H - p * .7), p * .7);
    }
    box('wood', OAK, -long / 2, long / 2, deep / 2, H - .1, H - .045, .018);
    box('wood', OAK_DARK, -long / 2, long / 2, p * .6, .09, .14);
    for (let i = 1, n = counted(long, .13, 3, 60); i < n; i++) stick(prop, 'wood', OAK, at(-long / 2 + long * i / n, 0, .12), at(-long / 2 + long * i / n, 0, H - .08), .016);
  } else if (v === 1) {
    for (let i = 0; i < posts; i++) {
      const u = spot(i, p);
      prop.rod('metal', DARK, at(u, 0, 0), at(u, 0, H - .02), .022, .022, 10);
      prop.lathe('metal', DARK, at(u, 0, 0), [[0, 0], [p, 0], [.024, .02], [0, .02]], 10);
    }
    stick(prop, 'metal', ALLOY, at(-long / 2, 0, H - .03), at(long / 2, 0, H - .03), .03);
    for (const k of [.36, .68]) stick(prop, 'metal', DARK, at(-long / 2, 0, H * k), at(long / 2, 0, H * k), .016);
  } else {
    for (let i = 0; i < posts; i++) {
      const u = spot(i, p);
      box('metal', ALLOY, u - p * .8, u + p * .8, p * .6, 0, H - .04);
      box('metal', ALLOY, u - p, u + p, p, 0, .015);
    }
    box('wood', OAK_DARK, -long / 2, long / 2, deep / 2, H - .045, H, .016);
    for (let i = 1; i <= 5; i++) stick(prop, 'metal', CHROME, at(-long / 2 + p, 0, H * i / 6.4), at(long / 2 - p, 0, H * i / 6.4), .006);
  }
};

export const trashBin: Builder = (prop, { L, W, H, variant }) => {
  const v = variantOf('trashBin', variant);
  const r = Math.min(L, W) / 2;
  if (v === 1) {
    const n = counted(W, .72, 1, 4), w = Math.min(W / n - .02, .9);
    bays(n, W).forEach((y, i) => {
      const color = ['#2f5d3a', '#31506e', '#4a4d52', '#6b5a2c'][i];
      const d = Math.min(L - .03, 1.05), lift = Math.min(.09, H * .12, L * .3), top = H - .09;
      const ring = (x0: number, x1: number, half: number, z: number) => [new THREE.Vector3(x0, y - half, z), new THREE.Vector3(x1, y - half, z),
        new THREE.Vector3(x1, y + half, z), new THREE.Vector3(x0, y + half, z)];
      prop.loft('paint', color, [ring(-d * .36, d * .36, w * .4, lift), ring(-d * .46, d * .46, w * .48, top)]);
      block(prop, 'paint', color, -d / 2 + .02, d / 2, y - w / 2, y + w / 2, top, top + .045, .014);
      soft(prop, color, [.02, y, top + .06], [d * .88, w * .94, .05], .024, { finish: 'paint' });
      prop.rod('rubber', BLACK, [-d / 2 + .02, y - w * .36, H - .035], [-d / 2 + .02, y + w * .36, H - .035], .018, .018, 10);
      for (const s of [-1, 1]) {
        const wheel = Math.max(-d * .36, -L / 2 + lift);
        prop.rod('rubber', BLACK, [wheel, y + s * w * .38, lift], [wheel, y + s * w * .46, lift], lift, lift, 14);
        chip(prop, 'metal', STEEL, [d * .28, y + s * w * .3, lift / 2], [.06, .06, lift]);
      }
      chip(prop, 'matte', PAPER, [d * .43, y, H * .55], [.012, w * .34, H * .18], 0, -.1);
    });
    return;
  }
  if (v === 0) {
    prop.lathe('metal', '#8d949a', [0, 0, 0], [[0, 0], [r * .82, 0], [r * .92, H * .84], [r, H * .84], [r, H * .87], [0, H * .87]], 22);
    for (const z of [.04, H * .42]) prop.lathe('metal', '#6e757b', [0, 0, z], [[r * .845, 0], [r * .9, .02], [r * .86, .04]], 22);
    prop.lathe('metal', '#a2a9af', [0, 0, H * .87], [[0, 0], [r, 0], [r * .7, H * .06], [r * .15, H * .09], [0, H * .09]], 22);
    prop.tube('metal', DARK, [[-r * .2, 0, H * .945], [-r * .14, 0, H - .012], [r * .14, 0, H - .012], [r * .2, 0, H * .945]], Math.min(.012, H * .025), .03, 6);
    for (const s of [-1, 1]) prop.tube('metal', DARK, [[0, s * r * .9, H * .72], [0, s * r * .99, H * .7], [0, s * r * .9, H * .66]], .008, .02, 5);
    return;
  }
  // Wire basket with crumpled paper.
  prop.lathe('metal', DARK, [0, 0, 0], [[0, 0], [r * .7, 0], [r * .72, .025], [0, .025]], 18);
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2;
    stick(prop, 'metal', '#3a3d42', [Math.cos(a) * r * .7, Math.sin(a) * r * .7, .02], [Math.cos(a) * r * .97, Math.sin(a) * r * .97, H - .012], .005);
  }
  prop.tube('metal', DARK, Array.from({ length: 20 }, (_, i): P3 => [Math.cos(i * Math.PI / 10) * (r - .012), Math.sin(i * Math.PI / 10) * (r - .012), H - .012]), .012, .03, 6, true);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, q = r * .5 * noise(i, 2);
    const size = Math.min(r * .5, H * .32);
    soft(prop, i % 3 ? PAPER : '#cfc8b4', [Math.cos(a) * q, Math.sin(a) * q, size * .65 + .02 + (H - size * 1.4 - .03) * i / 14], [size, size * .9, size * .68], size * .28, { yaw: a, pitch: noise(i, 4), detail: 0 });
  }
};
