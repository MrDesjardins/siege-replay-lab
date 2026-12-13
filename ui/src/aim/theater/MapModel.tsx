import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../types';
import { interiorReference } from './interiorReference';
import { blueprintStairs, coastlineBalcony, overlaps, stairOpenings, type BlueprintStair } from './mapSurfaces';

export type FloorState = 'active' | 'below' | 'ghost' | 'hidden';

const CAP = new THREE.Color('#6993ac');
const HAZARD = new THREE.Color('#e8a64f');

function useSafeTexture(url: string | null | undefined): THREE.Texture | null {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) return undefined;
    let live = true;
    const pending = new THREE.TextureLoader().load(
      url,
      (tex) => {
        if (!live) return;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
        setTexture(tex);
        invalidate();
      },
      undefined,
      () => undefined,
    );
    return () => {
      live = false;
      pending.dispose();
    };
  }, [url, gl, invalidate]);
  return texture;
}

/** Instance-local caps, seams and breakable-wall markings; no extra geometry or draw calls. */
function wallFinish(breakable: boolean, cutaway: boolean): THREE.Material['onBeforeCompile'] {
  return (shader) => {
    shader.vertexShader = `varying vec3 vPanel; varying float vCameraGap;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vPanel = position;
      mat4 wall = modelMatrix * instanceMatrix;
      vec3 cameraOffset = cameraPosition - wall[3].xyz;
      vec3 gap = vec3(0.0);
      for (int axis = 0; axis < 3; axis++) {
        vec3 basis = wall[axis].xyz;
        float extent = length(basis);
        gap[axis] = max(0.0, abs(dot(cameraOffset, basis / max(0.001, extent))) - extent * 0.5);
      }
      vCameraGap = length(gap);
    `);
    shader.fragmentShader = `varying vec3 vPanel; varying float vCameraGap;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `
      #include <color_fragment>
      ${cutaway ? `float coverage = smoothstep(0.6, 1.5, vCameraGap);
        float stipple = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
        if (stipple >= coverage) discard;` : ''}
      float topCap = step(0.499, vPanel.z);
      float topEdge = smoothstep(0.45, 0.49, vPanel.z) * (1.0 - topCap);
      float footing = 0.7 + 0.3 * smoothstep(-0.5, 0.05, vPanel.z);
      float endBevel = mix(1.0, 0.81, smoothstep(0.47, 0.5, abs(vPanel.x)));
      diffuseColor.rgb *= footing * endBevel;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.85, max(topCap, topEdge * 0.68));
      ${breakable ? `float stripe = step(0.48, fract((vPanel.x - 0.52 * vPanel.z) * 8.0));
        float edgeBand = smoothstep(0.32, 0.47, vPanel.z);
        diffuseColor.rgb *= mix(0.45, 1.9, mix(0.45, stripe, edgeBand));
        diffuseColor.a *= mix(0.66, 1.0, edgeBand);` : ''}
    `);
  };
}

/** Instanced extruded wall segments: one draw call per kind per floor. */
function WallSet({
  walls,
  windows,
  zBase,
  height,
  kind,
  state,
  cutaway,
}: {
  walls: Map3DWall[];
  windows?: Map3DFloor['windows'];
  zBase: number;
  height: number;
  kind: 'solid' | 'breakable';
  state: FloorState;
  cutaway: boolean;
}) {
  const body = useRef<THREE.InstancedMesh>(null);
  const h = state === 'ghost' ? 0.20 : height;
  const ghost = state === 'ghost';
  const below = state === 'below';
  const breakable = kind === 'breakable';
  const finish = useMemo(() => wallFinish(breakable, cutaway), [breakable, cutaway]);
  const list = useMemo(() => {
    const panels: { wall: Omit<Map3DWall, 'kind'>; bottom: number; top: number }[] = walls
      .filter((w) => (breakable ? w.kind === 'breakable' : w.kind !== 'breakable'))
      .map((wall) => ({ wall, bottom: 0, top: h }));
    if (!breakable) {
      for (const wall of windows ?? []) {
        panels.push({ wall, bottom: 0, top: Math.min(h, 0.85) });
        if (h > 2.0) panels.push({ wall, bottom: 2.0, top: h });
      }
    }
    return panels;
  }, [walls, windows, breakable, h]);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);
    list.forEach(({ wall: w, bottom, top }, i) => {
      const dx = w.b[0] - w.a[0];
      const dy = w.b[1] - w.a[1];
      const len = Math.max(0.025, Math.hypot(dx, dy));
      q.setFromAxisAngle(zAxis, Math.atan2(dy, dx));
      p.set((w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2, zBase + (bottom + top) / 2);
      s.set(len, Math.max(0.08, w.thickness), top - bottom);
      m.compose(p, q, s);
      body.current?.setMatrixAt(i, m);
    });
    if (body.current) {
      body.current.instanceMatrix.needsUpdate = true;
      body.current.computeBoundingSphere();
    }
  }, [list, zBase, state]);

  if (list.length === 0 || state === 'hidden') return null;
  return (
    <instancedMesh ref={body} args={[undefined, undefined, list.length]} renderOrder={ghost ? 2 : breakable ? 1 : 0} userData={{ recapRoomSurface: !breakable, recapWall: true }}>
      <boxGeometry />
      <meshStandardMaterial key={`${kind}-${cutaway}`} color={breakable ? HAZARD : '#435970'}
        roughness={0.76} metalness={0.12} transparent={ghost || below || breakable}
        opacity={ghost ? 0.28 : below ? 0.38 : breakable ? 0.52 : 1}
        emissive={breakable ? '#4b2707' : '#152a3c'} emissiveIntensity={0.24}
        depthWrite={!ghost && !below && !breakable} onBeforeCompile={finish}
        customProgramCacheKey={() => `aim-wall:${kind}:${cutaway}`} />
    </instancedMesh>
  );
}

function floorBounds(floor: Map3DFloor): [number, number, number, number] | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (p: [number, number]) => {
    xs.push(p[0]);
    ys.push(p[1]);
  };
  floor.walls.forEach((w) => {
    add(w.a);
    add(w.b);
  });
  floor.footprint.forEach(add);
  if (!xs.length) return null;
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Blueprint sheets are vivid; pull them toward a cool, desaturated holo tint so actors and aim FX read first. */
function holoTint(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <map_fragment>',
    THREE.ShaderChunk.map_fragment.replace(
      'diffuseColor *= sampledDiffuseColor;',
      `float lum = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 holo = mix(vec3(lum), vec3(lum * 0.78, lum * 0.92, lum * 1.12), 0.6);
       sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, holo, 0.28);
      diffuseColor *= sampledDiffuseColor;`,
    ),
  );
}

function BlueprintSlab({ floor, state, openings, seeThrough, patch }: {
  floor: Map3DFloor; state: FloorState; openings?: Vec2[][]; seeThrough: boolean;
  patch?: { image: string; outline: Vec2[] };
}) {
  const texture = useSafeTexture(floor.imageCorners ? patch?.image ?? floor.image ?? null : null);
  const geometry = useMemo(() => {
    if (!floor.imageCorners) return null;
    const [tl, tr, br, bl] = floor.imageCorners;
    const z = floor.zBase + 0.005;
    if (openings?.length || patch) {
      const path = (points: Vec2[]) => points.map(([x, y]) => new THREE.Vector2(x, y));
      const shape = new THREE.Shape(path(patch?.outline ?? [tl, tr, br, bl]));
      for (const opening of openings ?? []) shape.holes.push(new THREE.Path(path(opening)));
      const g = new THREE.ShapeGeometry(shape);
      const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
      const ux = tr[0] - tl[0], uy = tr[1] - tl[1], vx = bl[0] - tl[0], vy = bl[1] - tl[1];
      const det = ux * vy - uy * vx;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) - tl[0], y = pos.getY(i) - tl[1];
        uv.setXY(i, (x * vy - y * vx) / det, 1 - (ux * y - uy * x) / det);
      }
      return g.translate(0, 0, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...tl, z, ...tr, z, ...br, z, ...bl, z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    // Winding chosen so the face points +z whichever way the sheet maps.
    const cross = (tr[0] - tl[0]) * (bl[1] - tl[1]) - (tr[1] - tl[1]) * (bl[0] - tl[0]);
    g.setIndex(cross < 0 ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]);
    return g;
  }, [floor, openings, patch]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (state === 'hidden') return null;
  const ghost = state === 'ghost';
  if (geometry && (texture || openings?.length || patch)) {
    return (
      <mesh geometry={geometry} receiveShadow renderOrder={ghost ? 2 : 0} userData={{ recapRoomSurface: true }}>
        <meshStandardMaterial map={texture} color={texture ? ghost ? '#7b95af' : state === 'below' ? '#b0b7c1' : '#d2dce6' : '#233246'} roughness={1}
          transparent={ghost || state === 'below' || seeThrough} opacity={ghost ? 0.12 : seeThrough ? 0.28 : state === 'below' ? 0.5 : 1} depthWrite={!ghost && !seeThrough}
          side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={1} onBeforeCompile={texture ? holoTint : undefined} />
      </mesh>
    );
  }
  const b = floorBounds(floor);
  if (!b) return null;
  const pad = 3;
  const w = b[2] - b[0] + pad * 2;
  const d = b[3] - b[1] + pad * 2;
  return (
    <group position={[(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, floor.zBase]}>
      <mesh receiveShadow position={[0, 0, -0.08]} userData={{ recapRoomSurface: true }}>
        <boxGeometry args={[w, d, 0.16]} />
        <meshStandardMaterial color="#121b26" roughness={0.95} transparent={ghost || state === 'below' || seeThrough}
          opacity={ghost ? 0.08 : seeThrough ? 0.28 : state === 'below' ? 0.5 : 1} depthWrite={!ghost && !seeThrough} />
      </mesh>
      {!ghost ? (
        <gridHelper args={[Math.max(w, d), Math.round(Math.max(w, d) / 2), '#2a4258', '#18273a']} rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0, 0.01]} />
      ) : null}
    </group>
  );
}

const STEP_COLORS = [new THREE.Color('#6b7d91'), new THREE.Color('#7f91a4')];

/** Mined stair treads as one instanced mesh: a column per cell from the lower slab to its tread. */
function StairColumns({ stair, faded }: { stair: BlueprintStair; faded: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    stair.columns.forEach(({ x, y, bottom, top, step }, i) => {
      const height = Math.max(0.02, top - bottom);
      matrix.makeScale(stair.cell + 0.004, stair.cell + 0.004, height).setPosition(x, y, bottom + height / 2);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, STEP_COLORS[step % 2]);
    });
    mesh.count = stair.columns.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [stair, invalidate]);
  if (!stair.columns.length) return null;
  return <instancedMesh ref={ref} args={[undefined, undefined, stair.columns.length]} receiveShadow
    userData={{ minedStair: { climbs: stair.evidence.climbs, confidence: stair.evidence.confidence } }}>
    <boxGeometry args={[1, 1, 1]} />
    <meshStandardMaterial roughness={0.92} transparent={faded} opacity={faded ? 0.18 : 1} depthWrite={!faded} />
  </instancedMesh>;
}

function Hatches({ floor, state }: { floor: Map3DFloor; state: FloorState }) {
  if (!floor.hatches.length || state === 'hidden') return null;
  return (
    <group>
      {floor.hatches.map((h, i) => {
        const [x, y] = h.center;
        const [w, d] = h.size;
        const z = floor.zBase + 0.03;
        return (
          <group key={i}>
            <Line points={[[x - w / 2, y - d / 2, z], [x + w / 2, y - d / 2, z], [x + w / 2, y + d / 2, z], [x - w / 2, y + d / 2, z], [x - w / 2, y - d / 2, z]]}
              color={HAZARD} lineWidth={2} toneMapped={false} transparent opacity={state === 'ghost' ? 0.2 : 0.95} />
            <mesh position={[x, y, z - 0.01]}>
              <planeGeometry args={[w, d]} />
              <meshBasicMaterial color="#ffb02e" transparent opacity={state === 'ghost' ? 0.04 : 0.16} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function Footprint({ floor, state, hideEdge }: {
  floor: Map3DFloor; state: FloorState; hideEdge?: (edge: Pick<Map3DWall, 'a' | 'b'>) => boolean;
}) {
  if (floor.footprint.length < 3 || state === 'hidden' || state === 'ghost') return null;
  const z = floor.zBase + 0.04;
  const pts = floor.footprint.flatMap((a, i) => {
    const b = floor.footprint[(i + 1) % floor.footprint.length];
    return hideEdge?.({ a, b }) ? [] : [[...a, z] as [number, number, number], [...b, z] as [number, number, number]];
  });
  return <Line segments points={pts} color={CAP} lineWidth={state === 'active' ? 2.4 : 1.2} toneMapped={false} transparent opacity={state === 'active' ? 0.9 : 0.35} />;
}

/** Fixed blueprint openings, not a change to the recorded wall state. */
function WindowFrames({ floor, state }: { floor: Map3DFloor; state: FloorState }) {
  if (state === 'hidden' || state === 'ghost' || !floor.windows?.length) return null;
  return <group>
    {floor.windows.map(({ a, b }, i) => {
      const z = floor.zBase;
      const sill = z + Math.min(0.85, Math.max(0.2, floor.height - 0.05));
      const lintel = z + Math.min(2, Math.max(0.2, floor.height - 0.05));
      if (lintel - sill < 0.2) return null;
      return <Line key={i} points={[[...a, sill], [...b, sill], [...b, lintel], [...a, lintel], [...a, sill]]}
        color="#a3d6df" lineWidth={state === 'active' ? 1.5 : 1} transparent opacity={state === 'active' ? 0.65 : 0.4} depthWrite={false} toneMapped={false} />;
    })}
  </group>;
}

const noReferenceRaycast = () => undefined;

function ReferenceObject({ reference, faded }: { reference: ReturnType<typeof interiorReference>[number]; faded: boolean }) {
  const { label, source, confidence, outline, heightM, profile, color = '#8bb1b5' } = reference;
  const [position, shape, support, edge] = useMemo(() => {
    const center = outline.reduce(([a, b], [x, y]) => [a + x / outline.length, b + y / outline.length], [0, 0]);
    const points = outline.map(([x, y]) => new THREE.Vector2(x - center[0], y - center[1]));
    const shape = new THREE.Shape(points);
    const support = profile === 'table' ? new THREE.Shape(points.map(p => p.clone().multiplyScalar(0.55))) : null;
    const edge = [...points, points[0]].map(({ x, y }): [number, number, number] => [x, y, heightM + 0.004]);
    return [[center[0], center[1], 0] as const, shape, support, edge] as const;
  }, [outline, profile, heightM]);
  const raise = support ? heightM * 0.81 : 0;
  const opacity = faded ? 0.57 : 0.8;
  return <group position={position} name={label} userData={{ blueprintReference: { source, confidence } }}>
    {support && <mesh raycast={noReferenceRaycast} renderOrder={1}>
      <extrudeGeometry args={[support, { depth: raise, bevelEnabled: false }]} />
      <meshStandardMaterial color="#494353" transparent opacity={opacity} depthWrite={false} />
    </mesh>}
    {heightM > 0 && <mesh position={[0, 0, raise]} raycast={noReferenceRaycast} renderOrder={1}>
      <extrudeGeometry args={[shape, { depth: heightM - raise, bevelEnabled: false }]} />
      <meshStandardMaterial color={color} roughness={0.85} transparent opacity={opacity} depthWrite={false} />
    </mesh>}
    <Line points={edge} raycast={noReferenceRaycast} color={heightM > 0 ? color : '#b7d0cd'} lineWidth={heightM > 0 ? 1.35 : 1}
      dashed={heightM === 0} dashSize={0.18} gapSize={0.11} transparent opacity={faded ? 0.55 : 0.9} depthWrite={false} renderOrder={1} />
  </group>;
}

function InteriorReference({ map, floor, state }: { map: string; floor: Map3DFloor; state: FloorState }) {
  const references = useMemo(() => interiorReference(map, floor), [map, floor]);
  if (!references.length || state === 'ghost' || state === 'hidden') return null;
  // Schematic dressing stays translucent and out of all camera/event ray tests.
  return <group position={[0, 0, floor.zBase + 0.025]}>
    {references.map(reference => <ReferenceObject key={reference.id} reference={reference} faded={state === 'below'} />)}
  </group>;
}

function insideQuad(quad: Vec2[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < quad.length; i++) {
    const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % quad.length];
    const cross = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
    if (cross && sign && cross !== sign) return false;
    if (cross) sign = cross;
  }
  return true;
}

export function MapModel({ map, floorStates, cutaway, geometryRef, showInterior = true, seeThroughFloors }: {
  map: Map3D; floorStates: FloorState[]; cutaway: boolean; geometryRef: RefObject<THREE.Group>; showInterior?: boolean;
  seeThroughFloors?: number[];
}) {
  const stairs = useMemo(() => blueprintStairs(map), [map]);
  const balconies = useMemo(() => map.floors.map(floor => coastlineBalcony(map, floor)), [map]);
  const openings = useMemo(() => map.floors.map((floor, i) => {
    const balcony = balconies[i]?.outline;
    const corners = floor.imageCorners;
    const holes = stairOpenings(stairs, i).filter(hole => (!balcony || !overlaps(hole, balcony))
      && (!corners || hole.every(([x, y]) => insideQuad(corners, x, y))));
    return balcony ? [balcony, ...holes] : holes;
  }), [map, stairs, balconies]);
  return (
    <group ref={geometryRef}>
      {map.floors.map((floor, i) => {
        const state = floorStates[i] ?? 'active';
        const balcony = balconies[i];
        const seeThrough = Boolean(seeThroughFloors?.includes(i));
        const walls = balcony?.walls ?? floor.walls;
        const windowFloor = balcony ? { ...floor, windows: balcony.windows } : floor;
        // Cutaway: walls stop at 2.1 m so fighters stay visible from above (tactical holo-map style).
        const height = Math.min(cutaway ? 2.35 : 2.1, Math.max(0.2, floor.height - 0.05));
        return (
          <group key={floor.name}>
            <BlueprintSlab floor={floor} state={state} openings={openings[i]} seeThrough={seeThrough} />
            {balcony && <BlueprintSlab floor={floor} state={state} seeThrough={seeThrough} patch={balcony} />}
            {stairs.map((stair, k) => {
              if (stair.from !== i) return null;
              // Draw a flight whenever either end is shown, so a climb never floats beside a hidden floor.
              const upper = floorStates[stair.to] ?? 'active';
              if (state === 'hidden' && upper === 'hidden') return null;
              const faded = (state === 'ghost' || state === 'hidden') && (upper === 'ghost' || upper === 'hidden');
              return <StairColumns key={k} stair={stair} faded={faded} />;
            })}
            {showInterior && <InteriorReference map={map.map} floor={floor} state={state} />}
            <WallSet walls={walls} windows={windowFloor.windows} zBase={floor.zBase} height={height} kind="solid" state={state} cutaway={cutaway} />
            <WallSet walls={walls} zBase={floor.zBase} height={height} kind="breakable" state={state} cutaway={cutaway} />
            {balcony && <WallSet walls={balcony.rails} zBase={floor.zBase} height={0.85} kind="solid" state={state} cutaway={cutaway} />}
            <Hatches floor={floor} state={state} />
            <WindowFrames floor={windowFloor} state={state} />
            <Footprint floor={floor} state={state} hideEdge={balcony?.belowDeck} />
          </group>
        );
      })}
    </group>
  );
}

/** Fallback when the map is missing or not aligned: one grid per native floor level. */
export function FloorGrids({ levels, center, size }: { levels: number[]; center: [number, number]; size: number }) {
  return (
    <group>
      {levels.map((z, i) => (
        <group key={z} position={[center[0], center[1], z]}>
          <mesh receiveShadow position={[0, 0, -0.02]}>
            <planeGeometry args={[size, size]} />
            <meshStandardMaterial color="#0f1722" transparent opacity={i === 0 ? 1 : 0.35} roughness={1} depthWrite={i === 0} />
          </mesh>
          <gridHelper args={[size, Math.round(size / 2), '#2c4a63', '#172636']} rotation={[Math.PI / 2, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

export function mapBounds(map: Map3D): [number, number, number, number] | null {
  let out: [number, number, number, number] | null = null;
  for (const f of map.floors) {
    const b = floorBounds(f);
    const corners = f.imageCorners ?? [];
    const xs = [...(b ? [b[0], b[2]] : []), ...corners.map((c) => c[0])];
    const ys = [...(b ? [b[1], b[3]] : []), ...corners.map((c) => c[1])];
    if (!xs.length) continue;
    const fb: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    out = out ? [Math.min(out[0], fb[0]), Math.min(out[1], fb[1]), Math.max(out[2], fb[2]), Math.max(out[3], fb[3])] : fb;
  }
  return out;
}
