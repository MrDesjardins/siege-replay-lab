/**
 * Helpers for the generic furniture. Instance keys are prefixed `common-` and always
 * name a unit or fixed-size geometry: the kit caches instanced meshes by key alone.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { creased, loftGeometry, noise, Prop, type Builder, type Finish, type P3, type Size } from '../kit.ts';

export const BLACK = '#141517', DARK = '#26292d', STEEL = '#6b7177', ALLOY = '#b9bfc3', CHROME = '#d3d8db',
  WHITE = '#e9e8e2', CREAM = '#ddd4bd', PAPER = '#e6e2d5', BRASS = '#b08f4f', PORCELAIN = '#eeefec',
  OAK = '#96704a', OAK_DARK = '#5d432d', OAK_LIGHT = '#b8946a', WALNUT = '#47301f', PINE = '#c2a173',
  CARTON = '#a47a4c', TAPE = '#c9b183', RED = '#a52c24', BLUE = '#35597d', GREEN = '#3d6b4c', TEAL = '#2d6a6c',
  MUSTARD = '#b98a2c', OLIVE = '#5c6440', STONE = '#bdb6a6', GLASS = '#3a5563';
export const BOOKS = ['#8c3b30', '#34557a', '#4a6b45', '#b08a3c', '#5b4a68', '#c9c0a8'];

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Deterministic pick. */
export const pick = <T>(list: readonly T[], seed: number, salt = 0): T => list[Math.floor(noise(seed, salt, 3) * list.length) % list.length];
export const counted = (span: number, each: number, min = 1, max = 99) => clamp(Math.round(span / each), min, max);
/** Centres of `n` equal bays across a span centred on zero. */
export const bays = (n: number, span: number) => Array.from({ length: n }, (_, i) => -span / 2 + span * (i + .5) / n);

/** Chamfered box from its bounds. */
export function block(prop: Prop, finish: Finish, color: string, x0: number, x1: number, y0: number, y1: number,
  z0: number, z1: number, bevel = .01) {
  return prop.box(finish, color, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], bevel);
}

const turn = (yaw = 0, pitch = 0, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, pitch, yaw, 'ZYX'));

export interface SoftOptions { puff?: number; yaw?: number; pitch?: number; roll?: number; detail?: 0 | 1; finish?: Finish }

/** Rounded box with smooth normals; `puff` crowns the top and bottom like a stuffed cushion. */
export function soft(prop: Prop, color: string, centre: P3, size: P3, radius = .05, o: SoftOptions = {}) {
  const half = size.map(s => s / 2);
  const r = Math.max(.002, Math.min(radius, ...half.map(h => h * .92)));
  const samples = half.map((h, axis) => {
    const inner = h - r;
    const fill = o.puff && axis < 2 ? [-.55, 0, .55] : o.detail === 0 ? [] : [0];
    const edge = o.detail === 0 ? [h] : [inner + r * .414, h];
    return [...edge.map(v => -v).reverse(), -inner, ...fill.map(v => v * inner), inner, ...edge];
  });
  const position: number[] = [], index: number[] = [];
  const point = new THREE.Vector3(), core = new THREE.Vector3(), out = new THREE.Vector3();
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const start = position.length / 3, nu = samples[u].length, nv = samples[v].length;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      point.setComponent(axis, side * half[axis]).setComponent(u, samples[u][i]).setComponent(v, samples[v][j]);
      core.set(clamp(point.x, -half[0] + r, half[0] - r), clamp(point.y, -half[1] + r, half[1] - r), clamp(point.z, -half[2] + r, half[2] - r));
      out.subVectors(point, core).normalize().multiplyScalar(r).add(core);
      // The crown stays inside the requested size: the rim drops instead of the middle rising.
      if (o.puff) {
        const crown = Math.max(0, 1 - (out.x / half[0]) ** 2) * Math.max(0, 1 - (out.y / half[1]) ** 2);
        out.z *= 1 - Math.min(.6, o.puff / half[2]) * (1 - Math.sqrt(crown));
      }
      position.push(out.x, out.y, out.z);
    }
    for (let j = 0; j + 1 < nv; j++) for (let i = 0; i + 1 < nu; i++) {
      const a = start + j * nu + i, b = a + 1, c = a + nu + 1, d = a + nu;
      if (side > 0) index.push(a, b, c, a, c, d);
      else index.push(a, c, b, a, d, c);
    }
  }
  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  raw.setIndex(index);
  const geometry = mergeVertices(raw, 1e-5);
  raw.dispose();
  // Drop slivers the rounding collapsed, so no normal is left undefined.
  const at = geometry.getAttribute('position'), list = geometry.getIndex()!;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), keep: number[] = [];
  const face = new THREE.Triangle(a, b, c);
  for (let i = 0; i < list.count; i += 3) {
    a.fromBufferAttribute(at, list.getX(i)); b.fromBufferAttribute(at, list.getX(i + 1)); c.fromBufferAttribute(at, list.getX(i + 2));
    if (face.getArea() > 1e-9) keep.push(list.getX(i), list.getX(i + 1), list.getX(i + 2));
  }
  geometry.setIndex(keep);
  geometry.computeVertexNormals();
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...centre), turn(o.yaw, o.pitch, o.roll), new THREE.Vector3(1, 1, 1)));
  return prop.add(o.finish ?? 'matte', color, geometry);
}

const unitBox = () => new THREE.BoxGeometry(1, 1, 1);
/** One of many plain boxes (books, keys, slats, LEDs), drawn instanced. */
export function chip(prop: Prop, finish: Finish, color: string, centre: P3, size: P3, yaw = 0, pitch = 0, roll = 0) {
  prop.instance('common-box', unitBox, finish, color,
    new THREE.Matrix4().compose(new THREE.Vector3(...centre), turn(yaw, pitch, roll), new THREE.Vector3(...size)));
}

const unitRod = () => creased(new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2));
/** One of many thin rods (spokes, balusters, bars), drawn instanced. */
export function stick(prop: Prop, finish: Finish, color: string, a: P3, b: P3, radius: number) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), run = to.clone().sub(from);
  const length = run.length();
  prop.instance('common-rod', unitRod, finish, color, new THREE.Matrix4().compose(from.add(to).multiplyScalar(.5),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), run.normalize()), new THREE.Vector3(radius, radius, length)));
}

const bottleShape = () => creased(new THREE.LatheGeometry([[0, 0], [.036, .004], [.038, .17], [.014, .23], [.014, .29], [0, .29]]
  .map(([r, h]) => new THREE.Vector2(r, h)), 8).rotateX(Math.PI / 2), Math.PI / 3);
export const BOTTLE = .29;
export function bottle(prop: Prop, x: number, y: number, z: number, color: string, scale = 1) {
  prop.instance('common-bottle', bottleShape, 'glass', color,
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), turn(), new THREE.Vector3(scale, scale, scale)));
}

const ballShape = () => new THREE.SphereGeometry(1, 12, 8);
export function ball(prop: Prop, finish: Finish, color: string, centre: P3, radius: number) {
  prop.instance('common-ball', ballShape, finish, color,
    new THREE.Matrix4().compose(new THREE.Vector3(...centre), turn(), new THREE.Vector3(radius, radius, radius)));
}

/** Straight legs at the four corners, from the floor to z. */
export function legs(prop: Prop, finish: Finish, color: string, L: number, W: number, z: number, size = .05, inset = .06, foot = size) {
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const at: P3 = [x * (L / 2 - inset), y * (W / 2 - inset), 0];
    prop.rod(finish, color, at, [at[0], at[1], z], foot * .6, size * .6, 8);
  }
}

/** Bar handle standing just proud of a front face at x, horizontal or vertical. */
export function handle(prop: Prop, x: number, y: number, z: number, length: number, upright = false, color = ALLOY, proud = .02) {
  const half = length / 2;
  chip(prop, 'metal', color, [x + proud, y, z], upright ? [.012, .016, length] : [.012, length, .016]);
  for (const s of [-1, 1]) {
    chip(prop, 'metal', color, [x + proud / 2, upright ? y : y + s * (half - .012), upright ? z + s * (half - .012) : z], [proud, .012, .012]);
  }
}

export function mug(prop: Prop, x: number, y: number, z: number, color = WHITE) {
  prop.lathe('paint', color, [x, y, z], [[0, 0], [.036, 0], [.04, .09], [.033, .09], [.031, .018], [0, .018]], 10);
  prop.tube('paint', color, [[x, y + .036, z + .07], [x, y + .066, z + .065], [x, y + .066, z + .03], [x, y + .036, z + .025]], .007, .015, 5);
}

export function plate(prop: Prop, x: number, y: number, z: number, r = .13, color = PORCELAIN) {
  prop.lathe('paint', color, [x, y, z], [[0, 0], [r * .6, 0], [r, .018], [r * .95, .022], [r * .6, .008], [0, .008]], 16);
}

export function papers(prop: Prop, x: number, y: number, z: number, yaw = 0, sheets = 3) {
  for (let i = 0; i < sheets; i++) {
    chip(prop, 'matte', i % 2 ? '#cfc9b8' : PAPER, [x + (noise(i, x) - .5) * .03, y + (noise(i, y) - .5) * .03, z + .002 + i * .004],
      [.21, .29, .004], yaw + (noise(i, x + y) - .5) * .5);
  }
}

/** A flat stack of books lying on a surface; returns its height. */
export function bookPile(prop: Prop, x: number, y: number, z: number, n: number, seed: number) {
  let top = z;
  for (let i = 0; i < n; i++) {
    const h = .028 + noise(seed, i) * .02, yaw = (noise(seed, i, 2) - .5) * .5;
    chip(prop, 'matte', pick(BOOKS, seed + i, 1), [x, y, top + h / 2], [.16, .23, h], yaw);
    chip(prop, 'matte', PAPER, [x, y, top + h / 2], [.163, .215, h * .6], yaw);
    top += h;
  }
  return top - z;
}

/** Open laptop whose screen faces +X; .24 tall. */
export function laptop(prop: Prop, x: number, y: number, z: number, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  prop.box('metal', '#565b60', [x, y, z + .01], [.23, .33, .02], .006, yaw);
  chip(prop, 'matte', BLACK, [x - c * .02, y - s * .02, z + .021], [.11, .27, .003], yaw);
  prop.box('metal', '#565b60', [x - c * .14, y - s * .14, z + .125], [.014, .33, .22], .004, yaw, -.2);
  prop.box('glow', '#4f86ad', [x - c * .131, y - s * .131, z + .126], [.004, .3, .19], .001, yaw, -.2);
}

/** Flat monitor on a stand, screen toward +X (turned by yaw). Overall height `tall`. */
export function monitor(prop: Prop, x: number, y: number, z: number, width: number, tall: number, yaw = 0, screen = '#3f7398') {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (d: number, up: number): P3 => [x + c * d, y + s * d, z + up];
  const h = Math.min(tall - .05, width * .6), mid = tall - h / 2;
  prop.box('metal', DARK, at(0, .008), [.17, .22, .016], .006, yaw);
  prop.box('metal', DARK, at(-.025, mid / 2), [.025, .05, mid], .006, yaw);
  prop.box('matte', BLACK, at(0, mid), [.035, width, h], .008, yaw);
  prop.box('glow', screen, at(.02, mid), [.004, width - .035, h - .035], .001, yaw);
  // A few window panels so the screen is not a flat slab.
  prop.box('glow', '#a9d4ec', at(.023, mid + h * .16), [.003, width * .34, h * .3], .001, yaw);
  for (let i = 0; i < 3; i++) {
    const p = at(.023, mid - h * (.06 + i * .11));
    chip(prop, 'glow', '#7fb2d4', p, [.003, width * (.55 - i * .09), h * .045], yaw);
  }
}

export function keyboard(prop: Prop, x: number, y: number, z: number, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  prop.box('matte', DARK, [x, y, z + .009], [.14, .4, .018], .004, yaw);
  for (let row = 0; row < 4; row++) {
    const d = -.045 + row * .03;
    chip(prop, 'matte', '#4b5056', [x + c * d, y + s * d, z + .022], [.022, .36, .008], yaw);
  }
}

/** Small shaded lamp of height h standing on z. */
export function shadeLamp(prop: Prop, x: number, y: number, z: number, h: number, shade = CREAM, base = BRASS, lit = true) {
  const r = Math.min(h * .34, .17);
  prop.lathe('metal', base, [x, y, z], [[0, 0], [r * .6, 0], [r * .55, .02], [r * .14, .045], [r * .1, h * .62], [0, h * .62]], 12);
  // Outer and inner skins, so the shade reads from above and below.
  prop.lathe(lit ? 'glow' : 'matte', shade, [x, y, z + h * .56], [[r, 0], [r * .62, h * .44], [r * .56, h * .44], [r * .93, 0], [r, 0]], 14);
  prop.lathe('glow', '#fff1cc', [x, y, z + h * .66], [[0, 0], [r * .42, h * .04], [0, h * .12]], 8);
}

/** Recolour an imported builder's parts and copy them into `prop`. */
export function reuse(prop: Prop, builder: Builder, size: Size, recolour: Record<string, string> = {}) {
  const scratch = new Prop();
  builder(scratch, size);
  for (const part of scratch.parts) prop.parts.push({ ...part, color: recolour[part.color] ?? part.color });
  for (const item of scratch.instances) prop.instances.push({ ...item, color: recolour[item.color] ?? item.color });
}

/** Bounds of everything in a prop, instances included. */
export function bounds(prop: Prop, from: [number, number] = [0, 0]) {
  const box = new THREE.Box3(), one = new THREE.Box3();
  for (const { geometry } of prop.parts.slice(from[0])) {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox!);
  }
  for (const { geometry, matrix } of prop.instances.slice(from[1])) {
    geometry.computeBoundingBox();
    box.union(one.copy(geometry.boundingBox!).applyMatrix4(matrix));
  }
  return box;
}

/**
 * Keep the parts added since `from` inside L x W x [z0, z1]: scale only the axes that
 * overflow and shift them back inside. For imported models with a few stray details.
 */
export function fit(prop: Prop, from: [number, number], L: number, W: number, z0: number, z1: number) {
  const box = bounds(prop, from);
  if (box.isEmpty()) return;
  const low = [-L / 2, -W / 2, z0], high = [L / 2, W / 2, z1];
  const scale = [0, 0, 0], shift = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const a = box.min.getComponent(i), b = box.max.getComponent(i);
    scale[i] = Math.min(1, (high[i] - low[i]) / Math.max(1e-6, b - a));
    shift[i] = Math.max(low[i] - a * scale[i], 0) + Math.min(high[i] - b * scale[i], 0);
  }
  const move = new THREE.Matrix4().compose(new THREE.Vector3(...shift), new THREE.Quaternion(), new THREE.Vector3(...scale));
  for (const part of prop.parts.slice(from[0])) part.geometry.applyMatrix4(move);
  for (const item of prop.instances.slice(from[1])) item.matrix = move.clone().multiply(item.matrix);
}

export const mark = (prop: Prop): [number, number] => [prop.parts.length, prop.instances.length];

/** Closed superellipse in plan at height z: n 2 is an ellipse, 6 or more a rounded rectangle. */
export function ring(cx: number, cy: number, a: number, b: number, z: number, n = 2, count = 24) {
  return Array.from({ length: count }, (_, i) => {
    const t = i / count * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    return new THREE.Vector3(cx + Math.sign(c) * Math.abs(c) ** (2 / n) * a, cy + Math.sign(s) * Math.abs(s) ** (2 / n) * b, z);
  });
}

/**
 * Open vessel (bath, basin, bowl, tray): outer skin up from the base, a rim, then the
 * inner skin down to its floor, so both sides face the viewer.
 */
export function vessel(prop: Prop, finish: Finish, color: string, cx: number, cy: number, a: number, b: number,
  z0: number, z1: number, wall: number, n = 6, foot = .86, floor = z0 + wall, count = 24) {
  return prop.add(finish, color, loftGeometry([
    ring(cx, cy, a * foot, b * foot, z0, n, count),
    ring(cx, cy, a * (.5 + foot * .5), b * (.5 + foot * .5), z0 + (z1 - z0) * .35, n, count),
    ring(cx, cy, a, b, z1 - wall * .5, n, count),
    ring(cx, cy, a - wall * .25, b - wall * .25, z1, n, count),
    ring(cx, cy, a - wall * .75, b - wall * .75, z1, n, count),
    ring(cx, cy, a - wall, b - wall, z1 - wall * .5, n, count),
    ring(cx, cy, (a - wall) * foot, (b - wall) * foot, floor, n, count),
  ]));
}
