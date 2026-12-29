import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Small procedural modelling kit. Every prop is authored in its own frame in
 * metres: +X is the front, +Y is left, +Z is up, origin on the floor at the
 * centre of the traced footprint. Parts are collected per finish so the whole
 * basement merges into a handful of draw calls.
 */
export type Finish = 'paint' | 'metal' | 'rubber' | 'wood' | 'glass' | 'matte' | 'glow';
export type P3 = [number, number, number];

export interface Part { geometry: THREE.BufferGeometry; finish: Finish; color: string }
export interface Instanced { key: string; geometry: THREE.BufferGeometry; finish: Finish; color: string; matrix: THREE.Matrix4 }

const CREASE = Math.PI / 5;

export class Prop {
  parts: Part[] = [];
  instances: Instanced[] = [];
  private readonly instanceSources: Map<string, THREE.BufferGeometry>;

  constructor(instanceSources = shared) {
    this.instanceSources = instanceSources;
  }

  add(finish: Finish, color: string, geometry: THREE.BufferGeometry) {
    this.parts.push({ geometry, finish, color });
    return geometry;
  }

  /** Chamfered box centred on (x, y, z). `yaw`/`pitch`/`roll` turn it about its centre. */
  box(finish: Finish, color: string, centre: P3, size: P3, bevel = 0.012, yaw = 0, pitch = 0, roll = 0) {
    const geometry = chamferBox(size, bevel);
    if (yaw || pitch || roll) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(roll, pitch, yaw, 'ZYX')));
    geometry.translate(...centre);
    return this.add(finish, color, geometry);
  }

  /** Cylinder or cone from `a` to `b`. */
  rod(finish: Finish, color: string, a: P3, b: P3, radius: number, radius2 = radius, sides = 12) {
    return this.add(finish, color, rodGeometry(a, b, radius, radius2, sides));
  }

  /** Pipe along a polyline; corners are rounded with radius `bend`. */
  tube(finish: Finish, color: string, points: P3[], radius: number, bend = radius * 3, sides = 8, closed = false) {
    return this.add(finish, color, tubeGeometry(points, radius, bend, sides, closed));
  }

  /** Solid of revolution about the vertical axis through `at`; profile is [radius, height] pairs. */
  lathe(finish: Finish, color: string, at: P3, profile: [number, number][], sides = 16) {
    const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides);
    geometry.rotateX(Math.PI / 2).translate(...at);
    return this.add(finish, color, creased(geometry));
  }

  loft(finish: Finish, color: string, rings: THREE.Vector3[][], caps = true) {
    return this.add(finish, color, loftGeometry(rings, caps));
  }

  /** A side silhouette in (x, z) swept across the width, with rounded side edges. */
  side(finish: Finish, color: string, outline: [number, number][], width: number, bevel = 0.04, y = 0, holes: [number, number][][] = []) {
    return this.add(finish, color, sideGeometry(outline, width, bevel, y, holes));
  }

  /** A plan outline in (x, y) raised from z0 to z1. */
  slab(finish: Finish, color: string, outline: [number, number][], z0: number, z1: number, bevel = 0.008) {
    const b = Math.min(bevel, (z1 - z0) / 3);
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: z1 - z0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 8,
    });
    geometry.translate(0, 0, z0 + b);
    return this.add(finish, color, creased(geometry));
  }

  instance(key: string, make: () => THREE.BufferGeometry, finish: Finish, color: string, matrix: THREE.Matrix4) {
    let geometry = this.instanceSources.get(key);
    if (!geometry) this.instanceSources.set(key, geometry = make());
    this.instances.push({ key, geometry, finish, color, matrix });
  }
}

/** Instanced source meshes live for the duration of one build. */
const shared = new Map<string, THREE.BufferGeometry>();
export function clearShared() {
  shared.forEach(geometry => geometry.dispose());
  shared.clear();
}

/** Vertex colours running from one tone at height z0 to another at z1. */
export function gradient(geometry: THREE.BufferGeometry, z0: number, z1: number, low: string, high: string) {
  const position = geometry.getAttribute('position');
  const a = new THREE.Color(low), b = new THREE.Color(high), tone = new THREE.Color();
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    tone.lerpColors(a, b, THREE.MathUtils.clamp((position.getZ(i) - z0) / (z1 - z0), 0, 1));
    colors.set([tone.r, tone.g, tone.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export function creased(geometry: THREE.BufferGeometry, angle = CREASE) {
  const out = toCreasedNormals(geometry, angle);
  if (out !== geometry) geometry.dispose();
  return out;
}

export function chamferBox([sx, sy, sz]: P3, bevel: number) {
  const b = Math.max(0, Math.min(bevel, sx * .45, sy * .45, sz * .45));
  if (b < 0.0015) return new THREE.BoxGeometry(sx, sy, sz);
  const points: THREE.Vector3[] = [];
  const [x, y, z] = [sx / 2, sy / 2, sz / 2];
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    points.push(new THREE.Vector3(i * x, j * (y - b), k * (z - b)), new THREE.Vector3(i * (x - b), j * y, k * (z - b)),
      new THREE.Vector3(i * (x - b), j * (y - b), k * z));
  }
  const geometry = new ConvexGeometry(points);
  geometry.computeBoundingBox();
  return geometry;
}

export function rodGeometry(a: P3, b: P3, radius: number, radius2 = radius, sides = 12) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const length = from.distanceTo(to);
  const geometry = new THREE.CylinderGeometry(radius2, radius, length, sides);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  geometry.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return geometry;
}

export function tubeGeometry(points: P3[], radius: number, bend: number, sides: number, closed = false) {
  const v = points.map(p => new THREE.Vector3(...p));
  const path = new THREE.CurvePath<THREE.Vector3>();
  const count = v.length;
  let cursor = v[0].clone();
  const corners = closed ? count : count - 2;
  const entry = (i: number) => {
    const here = v[i % count], before = v[(i - 1 + count) % count], after = v[(i + 1) % count];
    const inbound = Math.min(bend, here.distanceTo(before) / 2), outbound = Math.min(bend, here.distanceTo(after) / 2);
    return [here.clone().add(before.clone().sub(here).setLength(inbound)), here,
      here.clone().add(after.clone().sub(here).setLength(outbound))] as const;
  };
  if (closed) cursor = entry(0)[2].clone();
  const start = cursor.clone();
  for (let n = 0; n < corners; n++) {
    const i = closed ? (n + 1) % count : n + 1;
    const [a, corner, b] = entry(i);
    if (cursor.distanceTo(a) > 1e-4) path.add(new THREE.LineCurve3(cursor.clone(), a));
    path.add(new THREE.QuadraticBezierCurve3(a, corner.clone(), b));
    cursor = b.clone();
  }
  const end = closed ? start : v[count - 1];
  if (cursor.distanceTo(end) > 1e-4) path.add(new THREE.LineCurve3(cursor.clone(), end.clone()));
  const length = path.getLength();
  const segments = Math.max(4, Math.min(120, Math.round(length / Math.max(.04, radius * 2.5)) + corners * 4));
  const body = new THREE.TubeGeometry(path, segments, radius, sides, false);
  if (closed) return body;
  // Cap both ends so pipes never read as hollow paper.
  const caps = [start, end].map(p => new THREE.SphereGeometry(radius, sides, 4).translate(p.x, p.y, p.z));
  return concat([body, ...caps]);
}

function concat(list: THREE.BufferGeometry[]) {
  const position: number[] = [], normal: number[] = [], index: number[] = [];
  let offset = 0;
  for (const geometry of list) {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i));
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    const source = geometry.getIndex();
    for (let i = 0; i < (source?.count ?? p.count); i++) index.push(offset + (source ? source.getX(i) : i));
    offset += p.count;
    geometry.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setIndex(index);
  return out;
}

/** Skin equal-length closed rings; faces are oriented outward whatever the winding. */
export function loftGeometry(rings: THREE.Vector3[][], caps = true) {
  const n = rings[0].length;
  const triangles: THREE.Vector3[][] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      triangles.push([a[j], a[k], b[k]], [a[j], b[k], b[j]]);
    }
  }
  if (caps) for (const [ring, flip] of [[rings[0], true], [rings[rings.length - 1], false]] as const) {
    const normal = new THREE.Vector3();
    for (let j = 0; j < n; j++) normal.add(new THREE.Vector3().crossVectors(ring[j], ring[(j + 1) % n]));
    if (normal.lengthSq() < 1e-12) continue;
    normal.normalize();
    const u = new THREE.Vector3(1, 0, 0);
    if (Math.abs(normal.x) > .9) u.set(0, 1, 0);
    u.cross(normal).normalize();
    const w = new THREE.Vector3().crossVectors(normal, u);
    const flat = ring.map(p => new THREE.Vector2(p.dot(u), p.dot(w)));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) {
      // Match the side walls: the first cap runs against the ring, the last with it.
      const face = new THREE.Triangle(ring[a], ring[b], ring[c]);
      const forward = face.getNormal(new THREE.Vector3()).dot(normal) > 0;
      triangles.push(forward !== flip ? [ring[a], ring[b], ring[c]] : [ring[a], ring[c], ring[b]]);
    }
  }
  let volume = 0;
  for (const [a, b, c] of triangles) volume += a.dot(new THREE.Vector3().crossVectors(b, c));
  const position: number[] = [];
  for (const [a, b, c] of triangles) {
    for (const p of volume >= 0 ? [a, b, c] : [a, c, b]) position.push(p.x, p.y, p.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return creased(geometry, Math.PI / 4);
}

export function sideGeometry(outline: [number, number][], width: number, bevel: number, y = 0, holes: [number, number][][] = []) {
  const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([a, b]) => new THREE.Vector2(a, b))));
  const b = Math.min(bevel, width / 3);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 10,
  });
  geometry.translate(0, 0, -(width - 2 * b) / 2).rotateX(Math.PI / 2).translate(0, y, 0);
  return creased(geometry);
}

/** Rounded rectangle cross-section in the (y, z) plane at station x. */
export function section(x: number, halfWidth: number, z0: number, z1: number, round = 0.3, y = 0, topScale = 1) {
  const points: THREE.Vector3[] = [];
  const h = (z1 - z0) / 2, mid = (z0 + z1) / 2;
  const r = Math.min(halfWidth, h) * round;
  const steps = 3;
  for (const [sy, sz, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) {
    for (let i = 0; i <= steps; i++) {
      const angle = (from + i / steps) * Math.PI / 2;
      const taper = sz > 0 ? topScale : 1;
      points.push(new THREE.Vector3(x, y + (sy * (halfWidth - r) + Math.cos(angle) * r) * taper,
        mid + sz * (h - r) + Math.sin(angle) * r));
    }
  }
  return points;
}

/** Deterministic 0..1 noise for wear, fill and wrinkles. */
export function noise(a: number, b = 0, c = 0) {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

export function matrix(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, scale: P3 = [1, 1, 1]) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, pitch, yaw, 'ZYX')), new THREE.Vector3(...scale));
}

export interface Size { L: number; W: number; H: number; variant: number; /** From the prop record; a builder may ignore it. */ color?: string }
export type Builder = (prop: Prop, size: Size) => void;
