/** Builds one floor's props and textiles from a pack's records. Decoration only. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Map3D, Map3DFloor, Vec2 } from '../../../types';
import { sheetProjector, type Projector } from '../../details/projection.ts';
import type { FloorPack, PropRecord } from '../pack.ts';
import { Prop, matrix, type Builder, type Finish, type Instanced, type Part } from './kit.ts';
import { clipToBox, drape, textileTexture, type TextileKind } from './textiles.ts';

/** Just above the slab; textiles lie here and props stand on the same plane. */
export const FLOOR_LIFT = .014;

export interface PlacedProp {
  record: PropRecord;
  centre: Vec2;
  yaw: number;
  length: number;
  width: number;
  /** World-space footprint, front-left first. */
  footprint: Vec2[];
}

export function placeProp(record: PropRecord, project: Projector): PlacedProp {
  const from = project(record.from), to = project(record.to);
  const sx = record.to[0] - record.from[0], sy = record.to[1] - record.from[1];
  const run = Math.hypot(sx, sy);
  const half = record.width / 2;
  const mid: Vec2 = [(record.from[0] + record.to[0]) / 2, (record.from[1] + record.to[1]) / 2];
  const a = project([mid[0] - sy / run * half, mid[1] + sx / run * half]);
  const b = project([mid[0] + sy / run * half, mid[1] - sx / run * half]);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]), width = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const centre = project(mid);
  const yaw = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const footprint = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]): Vec2 =>
    [centre[0] + i * length / 2 * c - j * width / 2 * s, centre[1] + i * length / 2 * s + j * width / 2 * c]);
  return { record, centre, yaw, length, width, footprint };
}

/**
 * Fails closed: the sheet projector for a pack floor only on its own fitted map, floor,
 * sheet, image and image size. Anything else keeps the published view.
 */
export function packProjector(map: Pick<Map3D, 'map' | 'registration'>, floor: Map3DFloor | undefined | null,
  slug: string, source: FloorPack['source'], size: [number, number] = source.size): Projector | null {
  if (!floor || map.map !== slug || map.registration.status !== 'fitted' || floor.name !== source.floor
    || floor.sheet !== source.sheet || floor.image !== source.image
    || size[0] !== source.size[0] || size[1] !== source.size[1]) return null;
  return sheetProjector(floor.imageCorners, { width: size[0], height: size[1] });
}

export interface DetailProps {
  group: THREE.Group;
  placed: PlacedProp[];
  /** Prop ids that could not be built. Their furniture fallback stays. */
  failed: string[];
  /** Published furniture ids now drawn as models, or suppressed by the pack. */
  replaced: Set<string>;
  /** Published wall spans to stop painting (still ray tested). */
  phantoms: { a: Vec2; b: Vec2 }[];
  stats: { triangles: number; meshes: number; perProp: Record<string, number> };
  setClay(on: boolean): void;
  /** Frees GPU buffers and textures, keeping materials so their shaders stay compiled. */
  release(): void;
  dispose(): void;
}

const LOOK: Record<Exclude<Finish, 'glow'>, { roughness: number; metalness: number }> = {
  paint: { roughness: .42, metalness: .12 },
  metal: { roughness: .36, metalness: .55 },
  rubber: { roughness: .92, metalness: 0 },
  wood: { roughness: .68, metalness: .02 },
  glass: { roughness: .12, metalness: .08 },
  matte: { roughness: .86, metalness: .02 },
};

function material(finish: Finish) {
  const out = finish === 'glow'
    ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    : new THREE.MeshStandardMaterial({ vertexColors: true, ...LOOK[finish] });
  out.name = 'Detailed prop ' + finish;
  return out;
}

/** Index every part and bake its colour, so one material can draw a whole finish. */
function paint(geometry: THREE.BufferGeometry, color: string) {
  const count = geometry.getAttribute('position').count;
  geometry.deleteAttribute('uv');
  geometry.clearGroups();
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  if (!geometry.getIndex()) {
    const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) index[i] = i;
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }
  // A part may bake its own gradient.
  if (geometry.getAttribute('color')) return geometry;
  const tone = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([tone.r, tone.g, tone.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Surface area of a geometry in its own units. */
function area(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position'), index = geometry.getIndex();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), triangle = new THREE.Triangle(a, b, c);
  let total = 0;
  for (let i = 0, n = index?.count ?? position.count; i < n; i += 3) {
    a.fromBufferAttribute(position, index ? index.getX(i) : i);
    b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1);
    c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2);
    total += triangle.getArea();
  }
  return total;
}

/**
 * For builders that take no colour: whatever covers most of the model's painted, wooden
 * and matte surface is its body, and becomes the record's colour.
 */
function recolourBody(prop: Prop, color: string) {
  const covered = new Map<string, number>();
  const add = (finish: Finish, tone: string, amount: number) => {
    if (finish === 'paint' || finish === 'wood' || finish === 'matte') covered.set(tone, (covered.get(tone) ?? 0) + amount);
  };
  for (const part of prop.parts) add(part.finish, part.color, area(part.geometry));
  for (const item of prop.instances) add(item.finish, item.color, area(item.geometry) * Math.cbrt(Math.abs(item.matrix.determinant())) ** 2);
  const body = [...covered].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (body === undefined) return;
  for (const piece of [...prop.parts, ...prop.instances]) if (piece.color === body) piece.color = color;
}

const triangles = (g: THREE.BufferGeometry) => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;

interface Built {
  at: PlacedProp;
  parts: { finish: Finish; geometry: THREE.BufferGeometry }[];
  instances: Instanced[];
  triangles: number;
}

/**
 * Builds a floor's records one at a time and merges whichever are built, so a floor can be
 * made in slices and shown in steps. The meshes are the same as `buildProps` makes for the
 * same records, whatever order they were added in.
 */
export function propBuilder(floor: FloorPack, z0: number, project: Projector, builders: Record<string, Builder>) {
  const z = z0 + FLOOR_LIFT;
  const made = new Map<PropRecord, Built | null>();
  const instanceSources = new Map<string, THREE.BufferGeometry>();
  let cloth: { kind: TextileKind; geometry: THREE.BufferGeometry; texture: THREE.Texture }[] | null = null;

  /** False when the record cannot be built. */
  function add(record: PropRecord): boolean {
    made.set(record, null);
    const build = builders[record.kind];
    if (!build) return false;
    const at = placeProp(record, project);
    const prop = new Prop(instanceSources);
    let read = false;
    try {
      build(prop, { L: at.length, W: at.width, H: record.height, variant: record.variant ?? 0,
        get color() { read = true; return record.color; } });
    } catch (error) {
      console.warn(`Detailed prop ${record.id} failed; keeping the published shape.`, error);
      prop.parts.forEach(part => part.geometry.dispose());
      return false;
    }
    if (record.color && !read) recolourBody(prop, record.color);
    const pose = matrix(at.centre[0], at.centre[1], z, at.yaw);
    let count = 0;
    const parts = (prop.parts as Part[]).map(({ geometry, finish, color }) => {
      paint(geometry, color).applyMatrix4(pose);
      count += triangles(geometry);
      return { finish, geometry };
    });
    const instances = prop.instances.map(instance => {
      count += triangles(instance.geometry);
      return { ...instance, matrix: pose.clone().multiply(instance.matrix) };
    });
    made.set(record, { at, parts, instances, triangles: count });
    return true;
  }

  /** Floor textiles: one mesh per pattern and colour, clipped to the owning room. */
  function textiles() {
    if (cloth) return cloth;
    const grouped = new Map<string, { kind: TextileKind; color?: string; list: THREE.BufferGeometry[] }>();
    floor.textiles.forEach((textile, i) => {
      const room = floor.rooms[textile.room];
      if (!room) return;
      const xs = room.map(p => p[0]), ys = room.map(p => p[1]);
      const polygon = clipToBox(textile.polygon, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).map(project);
      if (polygon.length < 3) return;
      const geometry = drape(polygon, z0 + FLOOR_LIFT - .006 + textile.layer * .004, textile.kind === 'tarp' ? .012 : 0, i + 1);
      const key = textile.kind + (textile.color ?? '');
      if (!grouped.has(key)) grouped.set(key, { kind: textile.kind, color: textile.color, list: [] });
      grouped.get(key)!.list.push(geometry);
    });
    return cloth = [...grouped.values()].map(({ kind, color, list }) => {
      const merged = mergeGeometries(list, false)!;
      list.forEach(g => g.dispose());
      return { kind, geometry: merged, texture: textileTexture(kind, color) };
    });
  }

  /** Meshes for those of `records` already added, in the order given. */
  function assemble(records: PropRecord[] = floor.props, finished = true): DetailProps {
    const group = new THREE.Group();
    group.name = 'Detailed props';
    const placed: PlacedProp[] = [], failed: string[] = [], replaced = new Set<string>(floor.suppress);
    const parts = new Map<Finish, THREE.BufferGeometry[]>();
    const instances = new Map<string, Instanced[]>();
    const perProp: Record<string, number> = {};
    for (const record of records) {
      const built = made.get(record);
      if (built === undefined) continue;
      if (built === null) { failed.push(record.id); continue; }
      for (const { finish, geometry } of built.parts) {
        if (!parts.has(finish)) parts.set(finish, []);
        parts.get(finish)!.push(geometry);
      }
      for (const instance of built.instances) {
        const key = `${instance.key}|${instance.finish}|${instance.color}`;
        if (!instances.has(key)) instances.set(key, []);
        instances.get(key)!.push(instance);
      }
      perProp[record.id] = Math.round(built.triangles);
      placed.push(built.at);
      record.replaces?.forEach(id => replaced.add(id));
    }

    const solids: { mesh: THREE.Mesh; material: THREE.Material }[] = [];
    const materials: THREE.Material[] = [];
    const buffers: { dispose(): void }[] = [];
    const stats = { triangles: 0, meshes: 0, perProp };
    const adopt = (mesh: THREE.Mesh, tris: number) => {
      // Decoration only: never a pick, sightline, pivot or collision target.
      mesh.raycast = noRaycast;
      mesh.userData.recapProp = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      group.add(mesh);
      solids.push({ mesh, material: mesh.material as THREE.Material });
      buffers.push(mesh.geometry);
      if (!materials.includes(mesh.material as THREE.Material)) materials.push(mesh.material as THREE.Material);
      stats.triangles += tris;
      stats.meshes++;
    };

    const shades = new Map<Finish, THREE.Material>();
    const shade = (finish: Finish) => {
      let out = shades.get(finish);
      if (!out) shades.set(finish, out = material(finish));
      return out;
    };

    for (const [finish, list] of parts) {
      const merged = mergeGeometries(list, false);
      if (!merged) throw Error(`Could not merge ${finish} parts`);
      const mesh = new THREE.Mesh(merged, shade(finish));
      mesh.name = 'Detailed props ' + finish;
      adopt(mesh, triangles(merged));
    }
    for (const [key, list] of instances) {
      const geometry = paint(list[0].geometry.clone(), list[0].color);
      const mesh = new THREE.InstancedMesh(geometry, shade(list[0].finish), list.length);
      list.forEach((entry, i) => mesh.setMatrixAt(i, entry.matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.name = 'Detailed props instanced ' + key;
      adopt(mesh, triangles(geometry) * list.length);
    }

    for (const { kind, geometry, texture } of finished ? textiles() : []) {
      const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: kind === 'tarp' ? .52 : .95, metalness: 0,
        side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      mat.name = 'Detailed prop ' + kind;
      buffers.push(texture);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.name = 'Detailed textiles ' + kind;
      mesh.userData.textile = true;
      adopt(mesh, triangles(geometry));
      mesh.castShadow = false;
    }

    const clay = new THREE.MeshStandardMaterial({ color: '#aaa7a0', roughness: .82, metalness: 0, side: THREE.DoubleSide });
    clay.name = 'Detailed prop clay';
    materials.push(clay);
    const built = new Set(placed.map(p => p.record.id));
    const release = () => {
      group.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
      // Children stay attached: a remount re-uploads disposed buffers.
      buffers.forEach(resource => resource.dispose());
    };
    const out: DetailProps = {
      group, placed, failed, replaced,
      phantoms: floor.phantomWalls.filter(w => built.has(w.prop)).map(w => ({ a: project(w.a), b: project(w.b) })),
      stats,
      setClay(on) { solids.forEach(({ mesh, material: finished }) => { mesh.material = on ? clay : finished; }); },
      release,
      dispose() { release(); materials.forEach(resource => resource.dispose()); },
    };
    group.userData.detailProps = {
      ids: placed.map(p => p.record.id), replaced: [...replaced], failed, stats,
      setClay: out.setClay,
    };
    if (finished) cloth = null; // The returned scene now owns the textiles.
    return out;
  }

  function dispose() {
    for (const built of made.values()) built?.parts.forEach(part => part.geometry.dispose());
    instanceSources.forEach(geometry => geometry.dispose());
    cloth?.forEach(({ geometry, texture }) => { geometry.dispose(); texture.dispose(); });
    made.clear();
    instanceSources.clear();
    cloth = null;
  }

  return { add, textiles, assemble, dispose };
}

/** `floor` is the pack data as drawn (see placement.ts); `z0` the floor's height in world metres. */
export function buildProps(floor: FloorPack, z0: number, project: Projector, builders: Record<string, Builder>,
  records: PropRecord[] = floor.props): DetailProps {
  const builder = propBuilder(floor, z0, project, builders);
  try {
    records.forEach(builder.add);
    return builder.assemble(records);
  } finally {
    builder.dispose();
  }
}

const noRaycast = () => undefined;

type Span = { a: Vec2; b: Vec2 };
/** Split a plan's walls into painted spans and the phantom ones kept for ray tests only. */
export function splitPhantoms<T extends Span>(walls: T[], phantoms: Span[]) {
  const near = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .08;
  const hidden = walls.filter(w => phantoms.some(f => (near(w.a, f.a) && near(w.b, f.b)) || (near(w.a, f.b) && near(w.b, f.a))));
  return { painted: hidden.length ? walls.filter(w => !hidden.includes(w)) : walls, hidden };
}
