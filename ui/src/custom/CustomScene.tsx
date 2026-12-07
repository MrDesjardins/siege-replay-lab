import { Component, memo, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { Map3D } from '../aim/types';
import { MapModel, mapBounds, type FloorState } from '../aim/theater/MapModel';
import { POSITION_GAP, samplePoint, splitRuns, type Actor, type Point, type Position } from './observations';

const COLORS = { operator: '#64ddfa', gadget: '#ffb963', annotation: '#e9aefc' };

export function registeredMap(map: Map3D): boolean {
  return map.schema === 'map3d/1' && ['fitted', 'approximate'].includes(map.registration.status) && Boolean(mapBounds(map));
}

export type Landmark = { id: string; kind: 'Wall panel' | 'Hatch'; text: string; tick: number; point: Point | null };
type SceneProps = {
  map: Map3D | null;
  actors: Actor[];
  visible: Record<Actor['kind'], boolean>;
  positions: { actor: Actor; row: Position }[];
  tick: number;
  floorIndex: number | null;
  notes: Landmark[];
  onPick: ((point: Point) => void) | null;
  onFailure: () => void;
  onReady: () => void;
};

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function ContextStatus({ onFailure, onReady }: Pick<SceneProps, 'onFailure' | 'onReady'>) {
  const canvas = useThree(s => s.gl.domElement);
  useEffect(() => {
    const lost = (event: Event) => { event.preventDefault(); onFailure(); };
    canvas.addEventListener('webglcontextlost', lost);
    onReady();
    return () => canvas.removeEventListener('webglcontextlost', lost);
  }, [canvas, onFailure, onReady]);
  return null;
}

function measure(map: Map3D | null, actors: Actor[], point: Point | undefined) {
  const bounds = new THREE.Box3();
  const scratch = new THREE.Vector3();
  for (const actor of actors) for (const [, x, y, z] of actor.positions) {
    bounds.expandByPoint(scratch.set(x, y, z));
  }
  // Frame the observed route first. For annotation-only rounds use the built
  // footprint and walls, not the full image sheet's large surrounding margin.
  if (bounds.isEmpty() && map) {
    for (const floor of map.floors) {
      const surface = (x: number, y: number) => {
        bounds.expandByPoint(scratch.set(x, y, floor.zBase));
        bounds.expandByPoint(scratch.set(x, y, floor.zBase + floor.height));
      };
      for (const [x, y] of floor.footprint) surface(x, y);
      for (const { a, b } of floor.walls) { surface(...a); surface(...b); }
    }
    if (bounds.isEmpty()) for (const floor of map.floors) {
      for (const [x, y] of floor.imageCorners ?? []) bounds.expandByPoint(scratch.set(x, y, floor.zBase));
    }
  }
  if (bounds.isEmpty()) bounds.expandByPoint(point ? scratch.set(...point) : scratch.set(0, 0, 0));
  const center = bounds.getCenter(scratch);
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(14, size.x, size.y, size.z);
  return { center: center.toArray(), span, gridZ: bounds.min.z };
}

function ViewControls({ view, reset, disabled }: { view: ReturnType<typeof measure>; reset: number; disabled: boolean }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree(s => s.camera);
  const aspect = useThree(s => s.size.width / Math.max(1, s.size.height));
  const invalidate = useThree(s => s.invalidate);
  const [x, y, z] = view.center;
  useLayoutEffect(() => {
    const distance = view.span * 1.5 * Math.max(1, 0.95 / Math.max(0.2, aspect));
    camera.position.set(x - distance * 0.32, y - distance * 0.45, z + distance * 0.88);
    controls.current?.target.set(x, y, z);
    controls.current?.update();
    invalidate();
  }, [camera, reset, x, y, z, view.span, aspect, invalidate]);
  return <OrbitControls ref={controls} minDistance={2} maxDistance={view.span * 10}
    enableDamping={false} enabled={!disabled} maxPolarAngle={Math.PI * 0.49} />;
}

export default function CustomScene(props: SceneProps & { reset: number }) {
  const { map, actors, notes, reset, onFailure, onReady } = props;
  const annotation = notes.find(note => note.point)?.point ?? undefined;
  const view = useMemo(() => measure(map, actors, annotation), [map, actors, annotation]);
  useEffect(() => { if (typeof WebGL2RenderingContext === 'undefined') onFailure(); }, [onFailure]);
  return <SceneBoundary onFailure={onFailure}>
    <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ up: [0, 0, 1], fov: 43, near: 0.05, far: 2400 }} gl={{ antialias: true, stencil: false }}
      fallback={<p className="custom-inspect__fallback">WebGL unavailable. Use the raw samples below.</p>}
      aria-label="Orbitable static map and raw replay samples">
      <color attach="background" args={['#0a1322']} />
      <hemisphereLight args={['#cdeaff', '#29485c', 2.1]} />
      <directionalLight position={[-70, -35, 100]} color="#dae9ff" intensity={2.4} />
      <ViewControls view={view} reset={reset} disabled={Boolean(props.onPick)} />
      <StaticReference map={map} floorIndex={props.floorIndex} onPick={props.onPick} view={view} />
      {actors.map(actor => <ActorPath key={actor.id} actor={actor} visible={props.visible[actor.kind]} />)}
      {props.positions.map(({ actor, row }) => <mesh key={actor.id} position={samplePoint(row)} renderOrder={11}>
        {actor.kind === 'gadget' ? <octahedronGeometry args={[0.44]} /> : <sphereGeometry args={[0.4, 14, 10]} />}
        <meshBasicMaterial color={COLORS[actor.kind]} toneMapped={false} transparent opacity={row[0] === props.tick ? 1 : 0.64}
          depthTest={false} depthWrite={false} />
      </mesh>)}
      {notes.map(note => note.point && <mesh key={note.id} position={note.point} renderOrder={12}>
        <octahedronGeometry args={[0.57]} />
        <meshBasicMaterial color={COLORS.annotation} toneMapped={false} wireframe depthTest={false} depthWrite={false} />
      </mesh>)}
      <ContextStatus onFailure={onFailure} onReady={onReady} />
    </Canvas>
  </SceneBoundary>;
}

const StaticReference = memo(function StaticReference({ map, floorIndex, onPick, view }: Pick<SceneProps, 'map' | 'floorIndex' | 'onPick'> & { view: ReturnType<typeof measure> }) {
  const geometry = useRef<THREE.Group>(null);
  const floorStates = useMemo<FloorState[]>(() => map?.floors.map((_, index) => floorIndex === null ? 'below' : index === floorIndex ? 'active' : 'hidden') ?? [], [map, floorIndex]);
  const size = view.span * 1.6;
  const [x, y] = view.center;
  const pick = onPick ? (event: ThreeEvent<MouseEvent>) => {
    // MapModel's decorative outlines can have larger hit targets; accept mesh surfaces only.
    const hit = event.intersections.find(({ object }) =>
      object.userData.recapRoomSurface === true || object.userData.recapWall === true || object.userData.customGridPick === true);
    if (!hit) return;
    event.stopPropagation();
    onPick(hit.point.toArray());
  } : undefined;

  return map ? <group onClick={pick}>
    <MapModel map={map} floorStates={floorStates} cutaway={false} geometryRef={geometry} showInterior={false} />
  </group> : <group position={[x, y, view.gridZ]} onClick={pick}>
    <gridHelper args={[size, Math.round(THREE.MathUtils.clamp(size / 2, 8, 100)), '#334d68', '#273b52']}
      rotation={[Math.PI / 2, 0, 0]} />
    {onPick && <mesh visible={false} userData={{ customGridPick: true }}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial side={THREE.DoubleSide} />
    </mesh>}
  </group>;
});

const ActorPath = memo(function ActorPath({ actor, visible }: { actor: Actor; visible: boolean }) {
  const runs = useMemo(() => splitRuns(actor.positions, POSITION_GAP).map(run => run.map(samplePoint)), [actor]);
  const lonePoints = useMemo(() => new Float32Array(runs.filter(run => run.length === 1).flat(2)), [runs]);
  const gadget = actor.kind === 'gadget';
  const color = COLORS[actor.kind];
  if (!visible) return null;
  return <group>
    {runs.map((points, i) => points.length > 1 && <Line key={i} points={points} color={color} lineWidth={2}
      dashed={gadget} dashSize={0.32} gapSize={0.16} opacity={0.62} transparent depthTest={false} depthWrite={false}
      toneMapped={false} renderOrder={7} />)}
    {lonePoints.length > 0 && <points renderOrder={7}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[lonePoints, 3]} /></bufferGeometry>
      <pointsMaterial color={color} size={3} sizeAttenuation={false} transparent opacity={0.62}
        depthTest={false} depthWrite={false} toneMapped={false} />
    </points>}
  </group>;
});
