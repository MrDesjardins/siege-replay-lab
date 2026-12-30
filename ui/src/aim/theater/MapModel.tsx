import type { DetailedScene } from './quality/scene';
import type { Shading } from './quality/surfaces/shading';
import { splitPhantoms } from './quality/props/build';
import { tinyFloor } from './quality/quality.ts';
import { voidPatch } from './quality/surfaces/voids';
import { useFloorContact } from './quality/lighting/contact';
import { bindWallChanges, chargePoint, pendingCharges, openingExtent, openingHeight, renderedWallThickness, splitPanels, visibleChanges, type WallChange, type HatchChange, type Opening } from '../../roundRecap/destruction.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../types';
import { interiorReference } from './interiorReference';
import { uncertainWallColor } from './reviewedPlan';
import { displayedPlan, withWindowFrames } from './displayedPlan.ts';
import { blueprintStairs, clearStairTreads, coastlineBalcony, overlaps, stairBlocks, stairDisplayFades, stairDrawing, stairOpenings, upperStairTreads, type BlueprintStair } from './mapSurfaces';
import { slabGeometry } from './slabGeometry.ts';
import { detailContent } from './details/registry.ts';
import { furnitureParts, openingFrames, OPENING_HEAD, outlineCenter, propSurface, railParts, WINDOW_SILL } from './details/build.ts';
import { FloorLabels } from './FloorLabels';
import { useBlueprintGlyphImage } from '../../lib/useBlueprintGlyphImage';
import { BombMarkers } from './BombMarkers';

export type FloorState = 'active' | 'below' | 'ghost' | 'hidden';
type WallTimeline = { changes: Opening[]; frame: RefObject<{ time: number | null }> };

const CAP = new THREE.Color('#6993ac');
const HAZARD = new THREE.Color('#e8a64f');

function windowBase(span: NonNullable<Map3DFloor['windows']>[number]): Map3DWall {
  return { ...span, kind: 'solid' };
}

function useSafeTexture(url: string | null | undefined): THREE.Texture | null {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const [texture, setTexture] = useState<{ url: string; texture: THREE.Texture } | null>(null);
  useEffect(() => {
    if (!url) return undefined;
    let live = true;
    const pending = new THREE.TextureLoader().load(
      url,
      (tex) => {
        if (!live) return;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
        setTexture({ url, texture: tex });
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
  return url && texture?.url === url ? texture.texture : null;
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
  timeline,
  floorName,
  walls,
  windows,
  zBase,
  height,
  kind,
  state,
  cutaway,
  shading,
  shadows = false,
  clean = false,
  unpainted = false,
  veil = false,
  omit,
}: {
  timeline?: WallTimeline;
  floorName?: string;
  walls: Map3DWall[];
  windows?: Map3DFloor['windows'];
  zBase: number;
  height: number;
  kind: 'solid' | 'breakable';
  state: FloorState;
  cutaway: boolean;
  /** Set on the dressed Detailed floor: textured finish. */
  shading?: Shading | null;
  shadows?: boolean;
  /** Clean view hides the opening guides; the cut itself stays. */
  clean?: boolean;
  /** Ray tested like any wall but never drawn: a published span that crosses a modelled prop. */
  unpainted?: boolean;
  /** A floor beside the dressed one: the same ray mesh unpainted, plus a quiet grey copy no ray hits. */
  veil?: boolean;
  /** Walls left out of the panels. Timed cuts still bind against the whole list. */
  omit?: ReadonlySet<Map3DWall>;
}) {
  const body = useRef<THREE.InstancedMesh>(null);
  const cues = useRef<THREE.InstancedMesh>(null);
  const copy = useRef<THREE.InstancedMesh>(null);
  const quietFinish = useMemo(() => veil ? wallFinish(false, cutaway) : undefined, [veil, cutaway]);
  const h = state === 'ghost' ? 0.20 : height;
  const ghost = state === 'ghost';
  const below = state === 'below';
  const breakable = kind === 'breakable';
  const detailed = Boolean(shading);
  const finish = useMemo(() => shading ? shading.wall(breakable, cutaway) : wallFinish(breakable, cutaway),
    [shading, breakable, cutaway]);
  const base = useMemo(() => walls.filter(w => breakable === (w.kind === 'breakable')), [walls, breakable]);
  const changes = useMemo(() => timeline && floorName && breakable
    ? bindWallChanges(timeline.changes, floorName, base) : [], [timeline, floorName, breakable, base]);
  const metadata = useMemo(() => ({ recapRoomSurface: !breakable, recapWall: true, breakable, floorName }), [breakable, floorName]);
  const capacity = base.length + changes.length * 6 + (breakable ? 0 : (windows?.length ?? 0) * 2);
  const camera = useThree(s => s.camera);
  const draw = useMemo(() => {
    let previous: WallChange[] | null = null;
    let previousOverhead = false;
    let previousPending: WallChange[] = [];
    return (force: boolean) => {
      const mesh = body.current;
      if (!mesh) return;
      const time = timeline?.frame.current?.time ?? null;
      const active = visibleChanges(changes, time);
      const pending = pendingCharges(changes, time);
      // Local camera +Z points back towards the eye. Keep eye-level geometry intact.
      const overhead = camera.matrixWorld.elements[10] >= .7 && !cutaway;
      if (!force && previousOverhead === overhead && previous && previous.length === active.length &&
          previous.every((c, i) => c === active[i]) && previousPending.length === pending.length &&
          previousPending.every((c, i) => c === pending[i])) return;
      previousOverhead = overhead;
      previousPending = pending;
      previous = active;
      const panels = base.filter(wall => !omit?.has(wall))
        .flatMap(wall => splitPanels(wall, h, active, overhead).map(panel => ({ ...panel, original: wall })));
      if (!breakable) {
        for (const span of windows ?? []) {
          const wall = windowBase(span);
          panels.push({ wall, original: wall, bottom: 0, top: Math.min(h, WINDOW_SILL) });
          if (h > OPENING_HEAD) panels.push({ wall, original: wall, bottom: OPENING_HEAD, top: h });
        }
      }
      mesh.count = panels.length;
      mesh.userData.panels = panels.map(panel => panel.original);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      const p = new THREE.Vector3();
      const zAxis = new THREE.Vector3(0, 0, 1);
      panels.forEach(({ wall: w, bottom, top }, i) => {
        const dx = w.b[0] - w.a[0];
        const dy = w.b[1] - w.a[1];
        const len = Math.max(0.000001, Math.hypot(dx, dy));
        q.setFromAxisAngle(zAxis, Math.atan2(dy, dx));
        p.set((w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2, zBase + (bottom + top) / 2);
        s.set(len, renderedWallThickness(w), top - bottom);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      const quiet = copy.current;
      if (quiet) {
        quiet.count = mesh.count;
        (quiet.instanceMatrix.array as Float32Array).set(mesh.instanceMatrix.array);
        quiet.instanceMatrix.needsUpdate = true;
        quiet.computeBoundingSphere();
      }
      // A pending charge and its later cut share the same guide pool.
      const guides = cues.current;
      if (guides) {
        const gone = new Set(active.filter(c => c.kind === 'destroy').map(c => c.wall));
        const shown = [...active, ...pending].filter(c => c.kind === 'destroy' || !gone.has(c.wall));
        guides.count = 0;
        shown.forEach(change => {
          const extent = openingExtent(change);
          const { angle, width } = extent;
          const placed = pending.includes(change);
          const [x,y] = placed ? chargePoint(change) : [extent.x, extent.y];
          q.setFromAxisAngle(zAxis, angle);
          const color = new THREE.Color(change.source === 'marked' ? '#ff86cb' :
            change.kind === 'activity' ? '#ad91ff' : '#6febff');
          const depth = renderedWallThickness(change.wall);
          const bar = (along: number, across: number, z: number, length: number, thick: number, height: number) => {
            p.set(along, across, z).applyQuaternion(q);
            p.x += x; p.y += y; p.z += zBase;
            const index = guides.count++;
            guides.setMatrixAt(index, m.compose(p, q, s.set(length, thick, height)));
            guides.setColorAt(index, color);
          };
          if (placed) {
            color.set('#ffbd54');
            bar(0, 0, h + .10, .75, depth + .3, .16);
            color.set('#38200a');
            for (const end of [-1, 1]) bar(end * .2, 0, h + .2, .10, depth + .31, .05);
            return;
          }
          if (change.kind === 'activity' || change.kind === 'destroy') {
            bar(0, 0, change.kind === 'destroy' ? .035 : h + .035, width, depth, .045);
            return;
          }
          // Face outlines plus paired cap ticks for top-down views.
          const top = Math.min(h, openingHeight(change));
          for (const sign of [-1, 1]) {
            const side = sign * (depth / 2 + .025);
            if (!overhead) bar(0, side, top, width, .055, .085);
            for (const end of [-1, 1]) bar(end * width / 2, side, top / 2, .085, .055, top);
            bar(sign * width / 2, 0, h + .045, .13, depth + .64, .08);
            bar(0, sign * (depth / 2 + .55), .045, width, .14, .06);
          }
        });
        guides.instanceMatrix.needsUpdate = true;
        if (guides.instanceColor) guides.instanceColor.needsUpdate = true;
        guides.computeBoundingSphere();
      }
    };
  }, [base, breakable, camera, changes, cutaway, h, omit, timeline, windows, zBase]);
  useLayoutEffect(() => draw(true), [draw, state, veil]);
  useFrame(() => { if (changes.length) draw(false); }, -2);

  if (capacity === 0 || state === 'hidden') return null;
  return (<>
    <instancedMesh ref={body} args={[undefined, undefined, capacity]} renderOrder={ghost ? 2 : breakable ? 1 : 0}
      userData={metadata} castShadow={shadows} receiveShadow={shadows}>
      <boxGeometry />
      {/* A detailed breakable panel reads solid but stays flagged transparent, so occlusion matches Tactical. */}
      <meshStandardMaterial key={`${kind}-${cutaway}-${shading?.uniforms.detailLightMap.value.uuid ?? 'plain'}-${unpainted}`}
        colorWrite={!unpainted && !veil}
        color={detailed ? '#ffffff' : breakable ? HAZARD : '#435970'}
        roughness={0.76} metalness={detailed ? 0 : 0.12} transparent={ghost || below || breakable}
        opacity={ghost ? 0.28 : below ? 0.38 : breakable && !detailed ? 0.52 : 1}
        emissive={detailed ? '#000000' : breakable ? '#4b2707' : '#152a3c'} emissiveIntensity={0.24}
        depthWrite={!unpainted && !veil && !ghost && !below && (!breakable || detailed)} onBeforeCompile={finish}
        customProgramCacheKey={() => `aim-wall:${kind}:${cutaway}:${detailed}`} />
    </instancedMesh>
    {veil && <instancedMesh ref={copy} name="Quiet copy" args={[undefined, undefined, capacity]} renderOrder={2} raycast={noReferenceRaycast}>
      <boxGeometry />
      {/* Keyed on the camera kind: the shader differs, and a new cache key alone does not recompile. */}
      <meshStandardMaterial key={String(cutaway)} color={QUIET} roughness={.9} transparent opacity={QUIET_OPACITY} depthWrite={false}
        onBeforeCompile={quietFinish} customProgramCacheKey={() => `aim-wall:solid:${cutaway}:false`} />
    </instancedMesh>}
    {changes.length > 0 && <instancedMesh ref={cues} name="Opening outlines" visible={!clean && !veil} args={[undefined, undefined, changes.length * 10]}
      raycast={noReferenceRaycast} renderOrder={3}>
      <boxGeometry />
      <meshBasicMaterial transparent depthWrite={false} toneMapped={false} />
    </instancedMesh>}
  </>);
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

type SlabProps = {
  floor: Map3DFloor; state: FloorState; openings?: Vec2[][]; seeThrough: boolean;
  /** Ray tested but not painted: a floor above the dressed one. */
  quiet?: boolean;
  patch?: { image: string; outline: Vec2[] };
  drops?: HatchChange[];
  timeline?: WallTimeline;
  mapSlug?: string;
  site?: string | null;
  /** Areas to leave open on a published slab drawn above a dressed floor. */
  voids?: Vec2[][];
  finish?: {
    shading: Shading; texture: THREE.Texture; walls: Map3DWall[]; omit: ReadonlySet<Map3DWall>; solids: THREE.Object3D | null;
    height: number; cutaway: boolean;
  };
};

function DetailedSlabMaterial({ floor, texture, finish, timeline }: {
  floor: Map3DFloor; texture: THREE.Texture; finish: NonNullable<SlabProps['finish']>; timeline?: WallTimeline;
}) {
  const request = useMemo(() => {
    const { shading, walls, omit, solids, height, cutaway } = finish;
    return { bounds: shading.mask.bounds, walls, omit, floorName: floor.name, solids, floorZ: floor.zBase, height, cutaway, timeline,
      onSpans: (spans: Map3DWall[]) => shading.relight(spans) };
  }, [floor, finish, timeline]);
  const contact = useFloorContact(request);
  const shader = useMemo(() => finish.shading.slab(contact?.texture ?? null, contact?.bounds ?? null), [finish, contact]);
  return <meshStandardMaterial key={contact?.texture.uuid ?? texture.uuid} map={texture} side={THREE.DoubleSide}
    onBeforeCompile={shader}
    customProgramCacheKey={() => `detail-slab:${Boolean(contact)}`} />;
}

function BlueprintSlab({ floor, state, openings, seeThrough, patch, timeline, drops, mapSlug, site, finish, voids, quiet = false }: SlabProps) {
  const imageUrl = useBlueprintGlyphImage(floor.imageCorners ? patch?.image ?? floor.image ?? null : null,
    mapSlug, floor.sheet, site);
  const own = useSafeTexture(imageUrl);
  // Detailed samples the sheet it was verified against, so it is there in the same commit.
  const texture = finish?.texture ?? own;
  const ref = useRef<THREE.Mesh>(null);
  // One triangulation per drop, selected synchronously for seeks and export.
  const variants = useMemo(() => Array.from({ length: (drops?.length ?? 0) + 1 }, (_, count) =>
    slabGeometry(floor, [...(openings ?? []), ...(drops?.slice(0, count).map(d => d.outline) ?? [])], patch)),
    [floor, openings, drops, patch]);
  useEffect(() => () => variants.forEach(g => g?.dispose()), [variants]);
  const geometry = variants[0];
  const open = useMemo(() => voids?.length ? voidPatch(voids, texture ? holoTint : undefined) : null, [voids, texture]);
  useFrame(() => {
    if (!ref.current || !drops?.length) return;
    const time = timeline?.frame.current?.time;
    const count = time == null ? 0 : drops.filter(drop => drop.time <= time).length;
    ref.current.geometry = variants[count]!;
  }, -2);
  if (state === 'hidden') return null;
  const ghost = state === 'ghost';
  if (geometry && (texture || openings?.length || patch || drops?.length)) {
    return (
      <mesh ref={ref} geometry={geometry} receiveShadow renderOrder={ghost ? 2 : 0} userData={{ recapRoomSurface: true }}>
        {/* A cut slab mounts before its image arrives. Recompile with USE_MAP once it loads. */}
        {finish && texture ? <DetailedSlabMaterial floor={floor} texture={texture} finish={finish} timeline={timeline} /> :
        <meshStandardMaterial key={(texture?.uuid ?? 'plain') + (open?.key ?? '')} map={texture} {...(open ? { customProgramCacheKey: () => open.key } : {})}
          color={texture ? ghost ? '#7b95af' : state === 'below' ? '#b0b7c1' : '#d2dce6' : '#233246'} roughness={1}
          transparent={ghost || state === 'below' || seeThrough} opacity={ghost ? 0.12 : seeThrough ? 0.28 : state === 'below' ? 0.5 : 1} depthWrite={!ghost && !seeThrough && !quiet}
          colorWrite={!quiet} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={1} onBeforeCompile={open?.patch ?? (texture ? holoTint : undefined)} />}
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
          opacity={ghost ? 0.08 : seeThrough ? 0.28 : state === 'below' ? 0.5 : 1} depthWrite={!ghost && !seeThrough && !quiet}
          colorWrite={!quiet} />
      </mesh>
      {!ghost && !quiet ? (
        <gridHelper args={[Math.max(w, d), Math.round(Math.max(w, d) / 2), '#2a4258', '#18273a']} rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0, 0.01]} />
      ) : null}
    </group>
  );
}

const STEP_COLORS = [new THREE.Color('#6b7d91'), new THREE.Color('#7f91a4')];
/** Flights that meet a dressed floor without a redrawn model. */
const NEUTRAL_STEPS = [new THREE.Color('#8b857b'), new THREE.Color('#999388')];
/** Everything on the floors beside the dressed one. */
const QUIET = '#939aa2', QUIET_OPACITY = .16;
const QUIET_STEPS = [new THREE.Color(QUIET), new THREE.Color(QUIET)];
/** Published blue, the neutral stair of a dressed floor, or the quiet grey beside it. */
type StairLook = 'published' | 'neutral' | 'quiet';

/** Preserve the measured footprint without overlapping coplanar tread faces. */
function StairColumns({ stair, faded, unpainted = false, phantom, look = 'published', lit }: {
  stair: BlueprintStair; faded: boolean; unpainted?: boolean; look?: StairLook;
  /** The dressed floor's baked light, for the neutral stair. */
  lit?: THREE.Material['onBeforeCompile'];
  /** Cells a sheet shows no stair at, or outside a dressed floor: not painted, still ray tested. */
  phantom?: ((x: number, y: number) => boolean) | null;
}) {
  const { ray, painted } = useMemo(() => stairDrawing(stair, unpainted ? null : phantom), [stair, phantom, unpainted]);
  // A quiet or partly hidden flight keeps its ray mesh unpainted and draws a copy no ray hits.
  const quiet = look === 'quiet';
  return <>
    <StairBlocks stair={stair} blocks={ray} faded={faded} unpainted={unpainted || quiet || painted !== null} look={look} lit={lit} />
    {!unpainted && (quiet || painted !== null) &&
      <StairBlocks key={quiet ? 'quiet' : 'drawn'} stair={stair} blocks={painted ?? ray} faded={faded} unpainted={false} look={look} lit={lit} copy />}
  </>;
}

type Blocks = ReturnType<typeof stairBlocks>;

function StairBlocks({ stair, blocks, faded, unpainted, look = 'published', lit, copy = false }: {
  stair: BlueprintStair; blocks: Blocks; faded: boolean; unpainted: boolean; look?: StairLook;
  lit?: THREE.Material['onBeforeCompile'];
  /** Paint only: the flight's ray mesh is another. */
  copy?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    blocks.forEach(({ x, y, bottom, top, step, width, depth }, i) => {
      const height = Math.max(0.02, top - bottom);
      matrix.makeScale(width, depth, height).setPosition(x, y, bottom + height / 2);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, (look === 'quiet' ? QUIET_STEPS : look === 'neutral' ? NEUTRAL_STEPS : STEP_COLORS)[step % 2]!);
    });
    mesh.count = blocks.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [blocks, look, copy, invalidate]);
  if (!blocks.length) return null;
  if (copy && look === 'quiet') return <instancedMesh ref={ref} name="Quiet copy" args={[undefined, undefined, blocks.length]} renderOrder={2} raycast={noReferenceRaycast}>
    <boxGeometry args={[1, 1, 1]} />
    <meshStandardMaterial roughness={.92} transparent opacity={QUIET_OPACITY} depthWrite={false} />
  </instancedMesh>;
  const neutral = look === 'neutral' && !unpainted ? lit : undefined;
  return <instancedMesh ref={ref} args={[undefined, undefined, blocks.length]} receiveShadow
    {...(copy ? { raycast: noReferenceRaycast }
      : { userData: { minedStair: { climbs: stair.evidence.climbs, confidence: stair.evidence.confidence } } })}>
    <boxGeometry args={[1, 1, 1]} />
    {/* Unpainted: the mined cells still ray test while Detailed draws a tidy flight over them. */}
    <meshStandardMaterial key={String(unpainted) + (neutral ? ':neutral' : '')} roughness={0.92} transparent={faded} opacity={faded ? 0.18 : 1}
      depthWrite={!faded && !unpainted} colorWrite={!unpainted}
      {...(neutral ? { onBeforeCompile: neutral, customProgramCacheKey: () => 'detail-lit' } : {})} />
  </instancedMesh>;
}

function HatchMarker({ hatch, z, ghost, drop, timeline }: {
  hatch: Map3DFloor['hatches'][number]; z: number; ghost: boolean; drop?: HatchChange; timeline?: WallTimeline;
}) {
  const lid = useRef<THREE.Group>(null), rim = useRef<THREE.Group>(null);
  const [x,y] = hatch.center, [w,d] = hatch.size;
  const points: [number,number,number][] = [[x-w/2,y-d/2,z],[x+w/2,y-d/2,z],[x+w/2,y+d/2,z],[x-w/2,y+d/2,z],[x-w/2,y-d/2,z]];
  useFrame(() => {
    if (!lid.current || !rim.current || !drop) return;
    const time = timeline?.frame.current?.time;
    const open = time != null && time >= drop.time;
    lid.current.visible = !open;
    rim.current.visible = open;
  }, -2);
  return <>
    <group ref={lid} visible>
      <Line points={points} color={HAZARD} lineWidth={2} toneMapped={false} transparent opacity={ghost ? .2 : .95} />
      <mesh position={[x,y,z-.01]}>
        <planeGeometry args={[w,d]} />
        <meshBasicMaterial color="#ffb02e" transparent opacity={ghost ? .04 : .16} depthWrite={false} />
      </mesh>
    </group>
    {drop && <group ref={rim} visible={false}>
      <Line points={points} color="#6febff" lineWidth={3} transparent toneMapped={false} depthWrite={false} />
    </group>}
  </>;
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

// One batch per floor. Decorative trim never intercepts review picks or camera rays.
/** Door and window trim in painted timber and steel instead of the Tactical type colours. */
const FRAME_TINTS: Record<string, string> = {
  '#63c5aa': '#4a3a2c', '#88b7c8': '#565b5f', '#b1d2dc': '#7a7d80', '#8acbdd': '#3c4043', '#7fa6d6': '#474c52',
};

function OpeningFrames({ windows, doors, unknown, z, height, state, seeThrough, cutaway, detailed, shadows }: {
  detailed: boolean;
  shadows: boolean;
  windows: Map3DFloor['windows'];
  doors: Pick<Map3DWall, 'a' | 'b'>[];
  unknown: Pick<Map3DWall, 'a' | 'b'>[];
  z: number;
  height: number;
  state: FloorState;
  seeThrough: boolean;
  cutaway: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(() => openingFrames(windows ?? [], doors, height, unknown), [windows, doors, height, unknown]);
  const finish = useMemo(() => wallFinish(false, cutaway), [cutaway]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const transform = new THREE.Object3D();
    const color = new THREE.Color();
    parts.forEach(({ center, size, angle, color: tint }, index) => {
      transform.position.set(...center);
      transform.rotation.z = angle;
      transform.scale.set(...size);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      mesh.setColorAt(index, color.set(detailed ? FRAME_TINTS[tint] ?? tint : tint));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts, state, detailed]);
  if (!parts.length || state === 'hidden' || state === 'ghost') return null;
  const look = propSurface(state, seeThrough);
  return <instancedMesh ref={ref} args={[undefined, undefined, parts.length]} position={[0, 0, z]}
    raycast={noReferenceRaycast} userData={{ recapProp: true }} renderOrder={1} castShadow={shadows} receiveShadow={shadows}>
    <boxGeometry />
    <meshStandardMaterial roughness={.57} metalness={.16} transparent={look.transparent}
      opacity={look.opacity} depthWrite={look.depthWrite} onBeforeCompile={finish}
      customProgramCacheKey={() => `aim-frame:${cutaway}`} />
  </instancedMesh>;
}

const noReferenceRaycast = () => undefined;
const NO_WALLS: Map3DWall[] = [];
const NO_OMIT: ReadonlySet<Map3DWall> = new Set();

function ReferenceObject({ reference, state, seeThrough, edges }: { reference: ReturnType<typeof interiorReference>[number]; state: FloorState; seeThrough: boolean; edges: boolean }) {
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
  const look = propSurface(state, seeThrough);
  return <group position={position} name={label} userData={{ blueprintReference: { source, confidence } }}>
    {support && <mesh raycast={noReferenceRaycast} renderOrder={1} userData={{ recapProp: true }}>
      <extrudeGeometry args={[support, { depth: raise, bevelEnabled: false }]} />
      <meshStandardMaterial color="#494353" roughness={0.86} metalness={0.04}
        transparent={look.transparent} opacity={look.opacity} depthWrite={look.depthWrite} />
    </mesh>}
    {heightM > 0 && <mesh position={[0, 0, raise]} raycast={noReferenceRaycast} renderOrder={1} userData={{ recapProp: true }}>
      <extrudeGeometry args={[shape, { depth: heightM - raise, bevelEnabled: false }]} />
      <meshStandardMaterial color={color} roughness={0.78} metalness={0.06}
        transparent={look.transparent} opacity={look.opacity} depthWrite={look.depthWrite} />
    </mesh>}
    <Line visible={edges} points={edge} raycast={noReferenceRaycast} color={heightM > 0 ? color : '#b7d0cd'} lineWidth={heightM > 0 ? 1.35 : 1}
      dashed={heightM === 0} dashSize={0.18} gapSize={0.11} transparent opacity={look.edgeOpacity} depthWrite={false}
      renderOrder={1} userData={{ recapPropEdge: true }} />
  </group>;
}

function InteriorReference({ map, floor, state, seeThrough, edges, replaced }: {
  map: string; floor: Map3DFloor; state: FloorState; seeThrough: boolean; edges: boolean; replaced?: ReadonlySet<string>;
}) {
  const references = useMemo(() => interiorReference(map, floor).filter(ref => ref.origin !== 'furniture' && !replaced?.has(ref.id)),
    [map, floor, replaced]);
  if (!references.length || state === 'ghost' || state === 'hidden') return null;
  // Schematic dressing stays out of camera/event ray tests, but active floors write depth.
  return <group position={[0, 0, floor.zBase + 0.025]}>
    {references.map(reference => <ReferenceObject key={reference.id} reference={reference} state={state} seeThrough={seeThrough} edges={edges} />)}
  </group>;
}

type ProjectedFurniture = NonNullable<ReturnType<typeof detailContent>>['furniture'][number];

// Share one draw call across the five caps and all the upright posts.
function RailRun({ rails, zBase, height, state, seeThrough = false, quiet = false }: { rails: Map3DWall[]; zBase: number; height: number; state: FloorState; seeThrough?: boolean; quiet?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(() => railParts(rails, zBase, height), [rails, zBase, height]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const transform = new THREE.Object3D();
    parts.forEach(({ kind, a, b, z0, z1 }, i) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      transform.rotation.z = Math.atan2(dy, dx);
      transform.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (z0 + z1) / 2);
      transform.scale.set(kind === 'post' ? 0.07 : Math.hypot(dx, dy), kind === 'post' ? 0.07 : 0.09, z1 - z0);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts, state]);
  if (!parts.length || state === 'hidden') return null;
  const look = propSurface(state, seeThrough);
  return <instancedMesh ref={ref} args={[undefined, undefined, parts.length]} raycast={noReferenceRaycast} renderOrder={1} userData={{ recapProp: true }}>
    <boxGeometry />
    <meshStandardMaterial color={quiet ? QUIET : '#cfd9dc'} roughness={0.55} metalness={0.15} transparent={quiet || look.transparent}
      opacity={quiet ? QUIET_OPACITY : look.opacity} depthWrite={!quiet && look.depthWrite} />
  </instancedMesh>;
}

function shade(hex: string, factor: number) {
  return `#${new THREE.Color(hex).multiplyScalar(factor).getHexString()}`;
}

function FurnitureObject({ item, zBase, state, seeThrough, outlined }: { item: ProjectedFurniture; zBase: number; state: FloorState; seeThrough: boolean; outlined: boolean }) {
  const parts = useMemo(() => furnitureParts(item.profile, item.outline, item.heightM, item.fanGrid), [item]);
  const center = useMemo(() => outlineCenter(item.outline), [item]);
  const edges = useMemo(() => {
    const tops = parts.filter(p => p.kind === 'top');
    return (tops.length ? tops : [{ outline: item.outline, z1: item.heightM }]).map(top => {
      const outline = top.outline ?? item.outline;
      return [...outline, outline[0]].map(([x, y]): [number, number, number] =>
        [x - center[0], y - center[1], top.z1 + 0.004]);
    });
  }, [item, center, parts]);
  const color = item.color ?? '#8bb1b5';
  const look = propSurface(state, seeThrough);
  const bodyColor = item.profile === 'block' ? color : shade(color, .66);
  const trimColor = item.profile === 'seat' ? shade(color, .78) : '#3b3439';
  const legColor = '#3f3a44';
  const shape = (outline: Vec2[]) => new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x - center[0], y - center[1])));
  return <group position={[center[0], center[1], zBase + 0.025]} name={item.label}
    userData={{ blueprintReference: { source: item.cue, confidence: 'inferred' } }}>
    {parts.map((part, i) => part.outline
      ? <mesh key={i} position={[0, 0, part.z0]} raycast={noReferenceRaycast} renderOrder={1} userData={{ recapProp: true }}>
        <extrudeGeometry args={[shape(part.outline), { depth: part.z1 - part.z0, bevelEnabled: false }]} />
        <meshStandardMaterial color={part.kind === 'trim' ? trimColor : part.kind === 'body' ? bodyColor : color}
          roughness={part.kind === 'top' ? 0.68 : 0.84} metalness={part.kind === 'top' ? 0.08 : 0.04}
          transparent={look.transparent} opacity={look.opacity} depthWrite={look.depthWrite} />
      </mesh>
      : <mesh key={i} position={[(part.center?.[0] ?? 0) - center[0], (part.center?.[1] ?? 0) - center[1], (part.z0 + part.z1) / 2]}
        raycast={noReferenceRaycast} renderOrder={1} userData={{ recapProp: true }}>
        <boxGeometry args={[part.size?.[0] ?? 0.075, part.size?.[1] ?? 0.075, part.z1 - part.z0]} />
        <meshStandardMaterial color={legColor} roughness={0.88} metalness={0.05}
          transparent={look.transparent} opacity={look.opacity} depthWrite={look.depthWrite} />
      </mesh>)}
    {edges.map((edge, i) => <Line key={i} visible={outlined} points={edge} raycast={noReferenceRaycast} color={color} lineWidth={1.35}
      transparent opacity={look.edgeOpacity} depthWrite={false} renderOrder={1} userData={{ recapPropEdge: true }} />)}
  </group>;
}

function FurnitureObjects({ items, zBase, state, seeThrough, outlined }: { items: ProjectedFurniture[]; zBase: number; state: FloorState; seeThrough: boolean; outlined: boolean }) {
  if (!items.length || state === 'ghost' || state === 'hidden') return null;
  return <group>
    {items.map(item => <FurnitureObject key={item.id} item={item} zBase={zBase} state={state} seeThrough={seeThrough} outlined={outlined} />)}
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

export function MapModel({ map, floorStates, cutaway, geometryRef, showInterior = true, showRoomLabels = true, seeThroughFloors, timeline, site = null, detailed = null, lit = false, clean = false, voids, phantoms }: {
  /** A dressed floor stands alone: baked pools, shadows and the void around it. */
  lit?: boolean;
  /** Clean view: draw the building without printed names, guides or markers. */
  clean?: boolean;
  timeline?: WallTimeline;
  map: Map3D; floorStates: FloorState[]; cutaway: boolean; geometryRef: RefObject<THREE.Group>; showInterior?: boolean;
  seeThroughFloors?: number[];
  /** Set only when a whole Detailed floor was built (quality/scene.ts). */
  detailed?: DetailedScene | null;
  /** Per floor, open areas of the Detailed pack in world metres. */
  voids?: (Vec2[][] | undefined)[];
  /** Per floor, the mined cells its pack marks as no stair. */
  phantoms?: (((x: number, y: number) => boolean) | null)[];
  showRoomLabels?: boolean;
  /** Decoded round site used to gate printed Nighthaven objective glyphs. */
  site?: string | null;
}) {
  const stairs = useMemo(() => blueprintStairs(map), [map]);
  const drops = useMemo(() => map.floors.map(floor => timeline?.changes.filter(
    (c): c is HatchChange => c.kind === 'hatch' && c.floor === floor.name) ?? []), [map, timeline]);
  const balconies = useMemo(() => map.floors.map(floor => coastlineBalcony(map, floor)), [map]);
  const details = useMemo(() => map.floors.map(floor => detailContent(map.map, floor)), [map]);
  const display = useMemo(() => map.floors.map((floor, i) =>
    withWindowFrames(map, floor, displayedPlan(map, floor, details[i]?.suppress.map(item => item.outline) ?? [], true).shown)), [map, details]);
  // Stable per floor, so the door trim is only rebuilt when the plan changes.
  const framed = useMemo(() => display.map((shown, i) => {
    const keep = (span: Pick<Map3DWall, 'a' | 'b'>) => !balconies[i]?.belowDeck(span);
    const openings = shown.openings.filter(keep);
    return {
      doors: [...shown.doorFrames.filter(keep), ...openings.filter(o => o.kind === 'door')],
      unknown: openings.filter(o => o.kind === 'opening'),
    };
  }), [display, balconies]);
  const visibleStairs = useMemo(() => map.map === 'outback' ? stairs.map(stair =>
    clearStairTreads(stair, display[stair.from].walls,
      Math.min(2.35, Math.max(.2, map.floors[stair.from].height - .05)),
      details[stair.from]?.furniture ?? [])) : stairs, [map, stairs, display, details]);
  const landings = useMemo(() => visibleStairs.map(stair =>
    upperStairTreads(stair, map.floors[stair.to].zBase)), [map, visibleStairs]);
  const openings = useMemo(() => map.floors.map((floor, i) => {
    const balcony = balconies[i]?.outline;
    const corners = floor.imageCorners;
    const holes = stairOpenings(stairs, i).filter(hole => (!balcony || !overlaps(hole, balcony))
      && (!corners || hole.every(([x, y]) => insideQuad(corners, x, y))));
    return balcony ? [balcony, ...holes] : holes;
  }), [map, stairs, balconies]);
  const invalidate = useThree(s => s.invalidate);
  useLayoutEffect(() => {
    if (detailed) detailed.shading.setIsolated(lit, tinyFloor(map.floors, detailed.index));
    invalidate();
  }, [map, detailed, lit, invalidate]);
  // Memoized per plan and prop set: fresh wall arrays would rebind and redraw every wall on each commit.
  const plans = useMemo(() => map.floors.map((_, i) => {
    const balcony = balconies[i], shown = display[i];
    const walls = balcony ? shown.walls.filter(w => !balcony.belowDeck(w)) : shown.walls;
    const windows = balcony ? shown.windows?.filter(w => !balcony.belowDeck(w)) : shown.windows;
    const phantoms = detailed?.index === i ? detailed.props?.phantoms ?? [] : [];
    const split = splitPhantoms(walls, phantoms);
    const dressed = { ...split, omit: new Set(split.hidden), rest: new Set(split.painted) };
    return { walls, plain: { painted: walls, hidden: NO_WALLS, omit: NO_OMIT, rest: NO_OMIT }, dressed, windows };
  }), [map, display, balconies, detailed]);
  const finish = useMemo(() => {
    if (!detailed) return undefined;
    const i = detailed.index, floor = map.floors[i];
    const walls = [...display[i].walls, ...(display[i].windows ?? []).map(windowBase)];
    return { shading: detailed.shading, texture: detailed.texture,
      walls, omit: new Set(splitPhantoms(walls, detailed.props?.phantoms ?? []).hidden),
      height: Math.min(cutaway ? 2.35 : 2.1, Math.max(.2, floor.height - .05)),
      cutaway, solids: detailed.props?.group ?? null };
  }, [map, display, cutaway, detailed]);
  // The dressed floor while it is drawn solid. Everything on the other floors goes quiet.
  const staged = detailed && floorStates[detailed.index] === 'active' && !seeThroughFloors?.includes(detailed.index) ? detailed : null;
  // Stable per flight: a fresh predicate would rebuild every stair block on each commit.
  const hides = useMemo(() => visibleStairs.map((stair, k) => {
    if (!staged) return null;
    const meets = stair.from === staged.index || stair.to === staged.index;
    const phantom = meets ? staged.phantomStair : phantoms?.[stair.from] ?? null;
    const stray = staged.strays.get(k);
    return phantom && stray ? (x: number, y: number) => phantom(x, y) || stray(x, y) : phantom ?? stray ?? null;
  }), [visibleStairs, staged, phantoms]);
  return (
    <group ref={geometryRef}>
      {map.floors.map((floor, i) => {
        const state = floorStates[i] ?? 'active';
        const balcony = balconies[i];
        const seeThrough = Boolean(seeThroughFloors?.includes(i));
        const dressed = detailed?.index === i && state === 'active' && !seeThrough ? detailed : null;
        const shown = display[i];
        const propSet = dressed?.props ?? null;
        const shading = dressed?.shading ?? null;
        const quiet = Boolean(staged) && staged!.index !== i;
        // A slab above the dressed floor is not painted: its sheet would veil the floor below.
        const overhead = quiet && floor.zBase > map.floors[staged!.index]!.zBase;
        // Guides and printed outlines step back once the basement stands alone, and vanish in clean view.
        const outlines = !clean && !quiet && !(lit && shading);
        const { painted: walls, hidden: unpainted, omit, rest } = plans[i][dressed ? 'dressed' : 'plain'];
        const furniture = details[i]?.furniture.filter(item => !propSet?.replaced.has(item.id)) ?? [];
        const windows = plans[i].windows;
        const { doors, unknown } = framed[i];
        const footprint = details[i]?.footprint;
        const outlined = footprint ? { ...floor, footprint } : floor;
        // Cutaway: walls stop at 2.1 m so fighters stay visible from above (tactical holo-map style).
        const height = Math.min(cutaway ? 2.35 : 2.1, Math.max(0.2, floor.height - 0.05));
        return (
          <group key={floor.name}>
            <BlueprintSlab floor={floor} state={state} timeline={timeline} drops={drops[i]} openings={openings[i]} seeThrough={seeThrough}
              mapSlug={map.map} site={site} finish={dressed ? finish : undefined} voids={!dressed && detailed ? voids?.[i] : undefined}
              quiet={overhead} />
            {balcony && <BlueprintSlab floor={floor} state={state} seeThrough={seeThrough} patch={balcony} mapSlug={map.map} site={site}
              quiet={overhead} />}
            {showInterior && !quiet && <InteriorReference map={map.map} floor={floor} state={state} seeThrough={seeThrough} edges={outlines}
              replaced={propSet?.replaced} />}
            {showInterior && !quiet && <FurnitureObjects items={furniture} zBase={floor.zBase} state={state} seeThrough={seeThrough} outlined={outlines} />}
            {lit && dressed && <primitive object={dressed.plinth.mesh} dispose={null} />}
            {dressed?.flights && <primitive object={dressed.flights.built.group} dispose={null} />}
            {propSet && <primitive object={propSet.group} dispose={null} />}
            {dressed && <BombMarkers map={map.map} floor={floor} site={site} />}
            {!!unpainted.length && <WallSet walls={unpainted} zBase={floor.zBase} height={height} kind="solid" state={state} cutaway={cutaway} unpainted />}
            {unpainted.some(wall => wall.kind === 'breakable') && <WallSet timeline={timeline} floorName={floor.name} walls={plans[i].walls}
              omit={rest} zBase={floor.zBase} height={height} kind="breakable" state={state} cutaway={cutaway} unpainted clean />}
            <WallSet walls={walls} windows={windows} zBase={floor.zBase} height={height} kind="solid" state={state} cutaway={cutaway}
              shading={shading} shadows={lit && Boolean(shading)} veil={quiet} />
            <WallSet timeline={timeline} floorName={floor.name} walls={plans[i].walls} omit={omit} zBase={floor.zBase} height={height}
              kind="breakable" state={state} cutaway={cutaway} shading={shading} shadows={lit && Boolean(shading)} clean={clean} veil={quiet} />
            {state !== 'hidden' && !clean && !quiet && shown.uncertain.map(({ a, b }, index) => <Line key={`uncertain-${index}`}
              points={[[...a, floor.zBase + .045], [...b, floor.zBase + .045]]}
              color={uncertainWallColor} lineWidth={2} dashed dashSize={.35} gapSize={.22}
              transparent opacity={state === 'ghost' ? .25 : state === 'below' ? .5 : .95}
              depthWrite={false} raycast={noReferenceRaycast} />)}
            {!!shown.rails.length && <RailRun rails={shown.rails} zBase={floor.zBase} height={.92} state={state} seeThrough={seeThrough} quiet={quiet} />}
            {!!shown.sills.length && <WallSet walls={shown.sills} zBase={floor.zBase} height={.82} kind="solid" state={state} cutaway={false} veil={quiet} />}
            {balcony && <RailRun rails={balcony.rails} zBase={floor.zBase} height={0.85} state={state} seeThrough={seeThrough} quiet={quiet} />}
            <group name="Hatch markers" visible={!clean && !quiet}>{state !== 'hidden' && shown.hatches.map((hatch, index) => {
              const drop = drops[i].find(c => c.hatch === hatch);
              return <HatchMarker key={index + ':' + Boolean(drop)} hatch={hatch} z={floor.zBase + .03}
                ghost={state === 'ghost'} timeline={timeline} drop={drop} />;
            })}</group>
            {state === 'active' && !clean && <FloorLabels map={map} floor={floor} site={site} showRoomLabels={showRoomLabels} />}
            {!quiet && <OpeningFrames windows={windows} doors={doors} unknown={unknown} z={floor.zBase} height={height}
              state={state} seeThrough={seeThrough} cutaway={cutaway} detailed={Boolean(shading)} shadows={lit && Boolean(shading)} />}
            {outlines && <Footprint floor={outlined} state={state} hideEdge={balcony?.belowDeck} />}
          </group>
        );
      })}
      <group>
        {visibleStairs.map((stair, k) => {
          if (!stair.drawFlight) return null;
          const from = floorStates[stair.from] ?? 'active', to = floorStates[stair.to] ?? 'active';
          const rank = (state: FloorState) => state === 'hidden' ? 0 : state === 'ghost' ? .18 : 1;
          const [full, landing] = stairDisplayFades(rank(from), rank(to));
          const covered = Boolean(staged?.index === stair.from && staged.flights?.covered.has(k));
          const look: StairLook = !staged ? 'published'
            : stair.from === staged.index || stair.to === staged.index ? 'neutral' : 'quiet';
          return <group key={k} userData={{ stairEndpoints: [stair.from, stair.to] }}>
            <group visible={full > 0}><StairColumns stair={stair} faded={from === 'ghost'} unpainted={covered}
              phantom={hides[k]} look={look} lit={staged?.shading.lit} /></group>
            {/* The same hidden cells cover the flight's upper treads. */}
            <group visible={landing > 0}><StairColumns stair={landings[k]} faded={to === 'ghost'}
              phantom={hides[k]} look={look} lit={staged?.shading.lit} /></group>
          </group>;
        })}
      </group>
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

/** The drawn building without the sheet's margin, for framing a view. */
export function builtBounds(map: Map3D): [number, number, number, number] | null {
  const storeys = map.floors.filter(floor => floor.name !== 'Roof');
  const boxes = (storeys.length ? storeys : map.floors).map(floorBounds).filter(b => b !== null);
  return boxes.length ? [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])),
    Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))] : null;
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
