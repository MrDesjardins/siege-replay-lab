import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Map3D, Map3DFloor, Map3DWall } from '../types';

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
    <instancedMesh ref={body} args={[undefined, undefined, list.length]} renderOrder={ghost ? 2 : breakable ? 1 : 0}>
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
      sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, holo, 0.62);
      diffuseColor *= sampledDiffuseColor;`,
    ),
  );
}

function BlueprintSlab({ floor, state }: { floor: Map3DFloor; state: FloorState }) {
  const texture = useSafeTexture(floor.imageCorners ? floor.image ?? null : null);
  const geometry = useMemo(() => {
    if (!floor.imageCorners) return null;
    const [tl, tr, br, bl] = floor.imageCorners;
    const g = new THREE.BufferGeometry();
    const z = floor.zBase + 0.005;
    g.setAttribute('position', new THREE.Float32BufferAttribute([...tl, z, ...tr, z, ...br, z, ...bl, z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    // Winding chosen so the face points +z whichever way the sheet maps.
    const cross = (tr[0] - tl[0]) * (bl[1] - tl[1]) - (tr[1] - tl[1]) * (bl[0] - tl[0]);
    g.setIndex(cross < 0 ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]);
    return g;
  }, [floor]);
  if (state === 'hidden') return null;
  const ghost = state === 'ghost';
  if (geometry && texture) {
    return (
      <mesh geometry={geometry} receiveShadow renderOrder={ghost ? 2 : 0}>
        <meshStandardMaterial map={texture} color={ghost ? '#7b95af' : state === 'below' ? '#697b91' : '#91a9be'} roughness={1}
          transparent={ghost || state === 'below'} opacity={ghost ? 0.12 : state === 'below' ? 0.5 : 1} depthWrite={!ghost}
          side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={1} onBeforeCompile={holoTint} />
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
      <mesh receiveShadow position={[0, 0, -0.08]}>
        <boxGeometry args={[w, d, 0.16]} />
        <meshStandardMaterial color="#121b26" roughness={0.95} transparent={ghost || state === 'below'}
          opacity={ghost ? 0.08 : state === 'below' ? 0.5 : 1} depthWrite={!ghost} />
      </mesh>
      {!ghost ? (
        <gridHelper args={[Math.max(w, d), Math.round(Math.max(w, d) / 2), '#2a4258', '#18273a']} rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0, 0.01]} />
      ) : null}
    </group>
  );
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

function Footprint({ floor, state }: { floor: Map3DFloor; state: FloorState }) {
  if (floor.footprint.length < 3 || state === 'hidden' || state === 'ghost') return null;
  const z = floor.zBase + 0.04;
  const pts = [...floor.footprint, floor.footprint[0]].map((p) => [p[0], p[1], z] as [number, number, number]);
  return <Line points={pts} color={CAP} lineWidth={state === 'active' ? 2.4 : 1.2} toneMapped={false} transparent opacity={state === 'active' ? 0.9 : 0.35} />;
}

export function MapModel({ map, floorStates, cutaway }: { map: Map3D; floorStates: FloorState[]; cutaway: boolean }) {
  return (
    <group>
      {map.floors.map((floor, i) => {
        const state = floorStates[i] ?? 'active';
        // Cutaway: walls stop at 2.1 m so fighters stay visible from above (tactical holo-map style).
        const height = Math.min(cutaway ? 2.35 : 1.65, Math.max(1.2, floor.height - 0.05));
        return (
          <group key={floor.name}>
            <BlueprintSlab floor={floor} state={state} />
            <WallSet walls={floor.walls} windows={floor.windows} zBase={floor.zBase} height={height} kind="solid" state={state} cutaway={cutaway} />
            <WallSet walls={floor.walls} zBase={floor.zBase} height={height} kind="breakable" state={state} cutaway={cutaway} />
            <Hatches floor={floor} state={state} />
            <Footprint floor={floor} state={state} />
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
