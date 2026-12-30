import { Component, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { CameraControls, Html, Line } from '@react-three/drei';
import CameraControlsImpl from 'camera-controls';
import * as THREE from 'three';
import type { Map3D } from '../aim/types';
import { CameraNavPad, type CameraNavActions } from '../components/CameraNavPad';
import { clampElevation, compassAngleDeg, DEG2RAD, MAX_ELEVATION_DEG, ROTATE_STEP_DEG, TILT_STEP_DEG, ZOOM_STEP } from '../lib/cameraNav';
import { MapModel, mapBounds } from '../aim/theater/MapModel';
import { visibleRecapHit } from '../roundRecap/pivot';
import { POSITION_GAP, observedAt, samplePoint, splitRuns, type Actor, type Point, type Position } from './observations';
import { bodyHeading, STANCE_ANCHOR_HEIGHT, stanceAt, stanceText } from '../lib/stance';
import { createHumanoidFigure, renderStance } from '../three/humanoid';
import { OVERLAY_LAYER, renderOverlayScene } from '../three/layers';
import { actionFloorStates, blueprintStairs, visualFootZ } from '../aim/theater/mapSurfaces';
import { floorIndexAt } from '../aim/theater/sample';
import type { FloorMode } from '../aim/theater/view';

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
  followPoint: Point | null;
  following: boolean;
  onManualOrbit: () => void;
  tick: number;
  floorMode: FloorMode;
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

/** Player figures and their cues render on the overlay layer, above the map. */
function OverlayLayer({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    group.current?.traverse((object) => object.layers.set(OVERLAY_LAYER));
  });
  return <group ref={group}>{children}</group>;
}

/**
 * Draw the map pass, clear only depth, then draw the overlay figures so they
 * remain visible through map geometry while depth-testing against each other.
 * The operator stance is applied by the owning figure before the next demand
 * frame, never during React render.
 */
function RenderFrame() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    scene.traverse((object) => {
      if ((object as THREE.Light).isLight) object.layers.enable(OVERLAY_LAYER);
    });
  }, [scene]);
  useFrame(() => renderOverlayScene(gl, scene, camera), 1);
  return null;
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

function ViewControls({ view, reset, disabled, actionsRef, cameraRef, followPoint, pivot, onPivot }: {
  view: ReturnType<typeof measure>;
  reset: number;
  disabled: boolean;
  actionsRef: MutableRefObject<CameraNavActions | null>;
  cameraRef: MutableRefObject<THREE.Camera | null>;
  followPoint: Point | null;
  /** A double-clicked reference point to orbit around, or null to clear. */
  pivot: { point: Point; nonce: number } | null;
  onPivot: (point: Point | null) => void;
}) {
  const controls = useRef<CameraControlsImpl>(null);
  const canvas = useThree(s => s.gl.domElement);
  const camera = useThree(s => s.camera);
  const aspect = useThree(s => s.size.width / Math.max(1, s.size.height));
  const invalidate = useThree(s => s.invalidate);
  const followOffset = useMemo(() => new THREE.Vector3(), []);
  const [x, y, z] = view.center;

  // Applying the pivot: keep the camera where it is and only move the orbit
  // target, so rotate/tilt/zoom then turn around the clicked point.
  useEffect(() => {
    const control = controls.current;
    if (!control || !pivot) return;
    control.stop();
    control.setOrbitPoint(...pivot.point);
    control.update(0);
    invalidate();
  }, [pivot, invalidate]);

  const fitView = useCallback(() => {
    const control = controls.current;
    if (!control) return;
    const distance = view.span * 1.5 * Math.max(1, 0.95 / Math.max(0.2, aspect));
    void control.setFocalOffset(0, 0, 0, false);
    void control.setLookAt(x - distance * 0.32, y - distance * 0.45, z + distance * 0.88, x, y, z, false);
    control.update(0);
    invalidate();
    onPivot(null);
  }, [x, y, z, view.span, aspect, invalidate, onPivot]);

  useLayoutEffect(() => { fitView(); }, [fitView, reset]);
  useLayoutEffect(() => { cameraRef.current = camera; }, [camera, cameraRef]);
  useLayoutEffect(() => {
    const control = controls.current;
    if (!control || !followPoint || pivot) return;
    followOffset.set(followPoint[0], followPoint[1], followPoint[2] + 0.8);
    void control.moveTo(followOffset.x, followOffset.y, followOffset.z, false);
    control.update(0);
    invalidate();
  }, [fitView, followOffset, followPoint, invalidate, pivot, reset]);

  // Shift+left pans. CameraControls picks the mouse action at pointer-down.
  useLayoutEffect(() => {
    const control = controls.current;
    if (!control) return undefined;
    const apply = (shift: boolean) => { control.mouseButtons.left = shift ? CameraControlsImpl.ACTION.TRUCK : CameraControlsImpl.ACTION.ROTATE; };
    apply(false);
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Shift') apply(true); };
    const keyup = (event: KeyboardEvent) => { if (event.key === 'Shift') apply(false); };
    const blur = () => apply(false);
    // A frame per press: CameraControls ignores drag moves until it has updated.
    const press = () => invalidate();
    canvas.addEventListener('pointerdown', press, { capture: true, passive: true });
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', blur);
    return () => {
      canvas.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useLayoutEffect(() => {
    const control = controls.current;
    if (!control) return undefined;
    const tilt = (deg: number) => {
      const elevation = 90 - control.polarAngle / DEG2RAD;
      void control.rotatePolarTo((90 - clampElevation(elevation + deg, 3, MAX_ELEVATION_DEG)) * DEG2RAD, false);
      invalidate();
    };
    actionsRef.current = {
      rotateLeft: () => { void control.rotate(-ROTATE_STEP_DEG * DEG2RAD, 0, false); invalidate(); },
      rotateRight: () => { void control.rotate(ROTATE_STEP_DEG * DEG2RAD, 0, false); invalidate(); },
      tiltUp: () => tilt(TILT_STEP_DEG),
      tiltDown: () => tilt(-TILT_STEP_DEG),
      zoomIn: () => { void control.dollyTo(control.distance / ZOOM_STEP, false); invalidate(); },
      zoomOut: () => { void control.dollyTo(control.distance * ZOOM_STEP, false); invalidate(); },
      topView: () => tilt(90),
      fitView,
      northUp: () => { void control.rotateAzimuthTo(0, false); invalidate(); },
    };
    return () => { actionsRef.current = null; };
  }, [actionsRef, fitView, invalidate]);

  return <CameraControls ref={controls} domElement={canvas} minDistance={2} maxDistance={view.span * 10}
    enabled={!disabled} minPolarAngle={0} maxPolarAngle={Math.PI * 0.49} dollyToCursor
    mouseButtons={{ left: CameraControlsImpl.ACTION.ROTATE, middle: CameraControlsImpl.ACTION.TRUCK, right: CameraControlsImpl.ACTION.TRUCK, wheel: CameraControlsImpl.ACTION.DOLLY }}
    touches={{ one: CameraControlsImpl.ACTION.TOUCH_ROTATE, two: CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK,
      three: CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK }} />;
}

export default function CustomScene(props: SceneProps & { reset: number }) {
  const { map, actors, notes, reset, onFailure, onReady, following, onManualOrbit, floorMode } = props;
  const actionFloors = map && floorMode === 'auto' ? [...new Set(props.positions
    .filter(({ actor }) => actor.kind === 'operator')
    .map(({ row }) => floorIndexAt(map, row[3]))
    .filter((index): index is number => index !== null))].sort((a, b) => a - b) : [];
  const annotation = notes.find(note => note.point)?.point ?? undefined;
  const view = useMemo(() => measure(map, actors, annotation), [map, actors, annotation]);
  const navActions = useRef<CameraNavActions | null>(null);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const [pivot, setPivot] = useState<{ point: Point; nonce: number } | null>(null);
  const onPivot = useCallback((point: Point | null) => {
    setPivot(previous => point ? { point, nonce: (previous?.nonce ?? 0) + 1 } : null);
  }, []);
  const repivot = useCallback((point: Point) => { onPivot(point); onManualOrbit(); }, [onPivot, onManualOrbit]);
  useLayoutEffect(() => { if (following) onPivot(null); }, [following, onPivot]);
  const compassDirection = useMemo(() => new THREE.Vector3(), []);
  const getCompassAngle = useMemo(() => () => {
    const camera = cameraRef.current;
    if (!camera) return 0;
    const direction = camera.getWorldDirection(compassDirection);
    return compassAngleDeg([direction.x, direction.y]);
  }, [compassDirection]);
  useEffect(() => { if (typeof WebGL2RenderingContext === 'undefined') onFailure(); }, [onFailure]);
  return <SceneBoundary onFailure={onFailure}>
    <div className="custom-3d-stage">
      <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ up: [0, 0, 1], fov: 43, near: 0.05, far: 2400 }} gl={{ antialias: true, stencil: false }}
        fallback={<p className="custom-inspect__fallback">WebGL unavailable. Use the raw samples below.</p>}
        aria-label="Orbitable map and recorded 3D operator movement">
        <color attach="background" args={['#0a1322']} />
        <hemisphereLight args={['#cdeaff', '#29485c', 2.1]} />
        <directionalLight position={[-70, -35, 100]} color="#dae9ff" intensity={2.4} />
        <ViewControls view={view} reset={reset} disabled={Boolean(props.onPick)} actionsRef={navActions} cameraRef={cameraRef} followPoint={props.followPoint} pivot={pivot} onPivot={onPivot} />
        <StaticReference map={map} floorMode={floorMode} actionFloorsKey={actionFloors.join(',')} onPick={props.onPick} view={view} onPivot={repivot} />
        {actors.map(actor => <ActorPath key={actor.id} actor={actor} visible={props.visible[actor.kind]} />)}
        <OverlayLayer>
          {props.positions.map(({ actor, row }) => actor.kind === 'operator'
            ? <OperatorFigure key={actor.id} actor={actor} position={samplePoint(row)} tick={props.tick} map={map} />
            : <mesh key={actor.id} position={samplePoint(row)} renderOrder={11}>
            <octahedronGeometry args={[0.44]} />
            <meshBasicMaterial color={COLORS.gadget} toneMapped={false} transparent opacity={row[0] === props.tick ? 1 : 0.64}
              depthTest={false} depthWrite={false} />
          </mesh>)}
          {notes.map(note => note.point && <mesh key={note.id} position={note.point} renderOrder={12}>
            <octahedronGeometry args={[0.57]} />
            <meshBasicMaterial color={COLORS.annotation} toneMapped={false} wireframe depthTest={false} depthWrite={false} />
          </mesh>)}
        </OverlayLayer>
        <RenderFrame />
        <ContextStatus onFailure={onFailure} onReady={onReady} />
      </Canvas>
      {!props.onPick ? <CameraNavPad actionsRef={navActions} getCompassAngle={getCompassAngle} placement="top-right" label="Custom 3D" /> : null}
    </div>
  </SceneBoundary>;
}

function OperatorFigure({ actor, position, tick, map }: { actor: Actor; position: Point; tick: number; map: Map3D | null }) {
  const stairs = useMemo(() => map ? blueprintStairs(map) : [], [map]);
  const [x, y, z] = position;
  const visualZ = visualFootZ(map, map ? floorIndexAt(map, z) : null, x, y, z, stairs);
  const heading = observedAt(actor.heading ?? [], tick, POSITION_GAP)?.[1];
  const stance = stanceAt(actor.stance, tick);
  // A prone pose needs a recorded heading; with neither, keep the neutral body
  // and let the candidate stance label carry the evidence.
  const orientation = bodyHeading(heading, stance, tick, actor.heading, 1, POSITION_GAP);
  const displayStance = renderStance(stance?.stance, orientation !== null);
  // An unknown heading (outside a held prone run) keeps the last drawn facing rather than turning east.
  const facing = useRef(0);
  if (orientation !== null) facing.current = orientation * DEG2RAD;
  const anchor = displayStance ? STANCE_ANCHOR_HEIGHT[displayStance] : 1.9;
  const invalidate = useThree((s) => s.invalidate);
  const materials = useMemo(() => ({
    suit: new THREE.MeshStandardMaterial({ color: '#2b829d' }),
    armor: new THREE.MeshStandardMaterial({ color: COLORS.operator, emissive: '#224f61' }),
    trim: new THREE.MeshStandardMaterial({ color: '#e1f8ff' }),
  }), []);
  const humanoid = useMemo(() => createHumanoidFigure(materials), [materials]);
  useEffect(() => () => { materials.suit.dispose(); materials.armor.dispose(); materials.trim.dispose(); }, [materials]);
  // Custom ticks are discrete and seek-safe: the mounted rig takes the recorded
  // stance in a layout effect and requests one demand frame, never during render.
  useLayoutEffect(() => {
    humanoid.setRenderOrder(11);
    humanoid.setPose(displayStance);
    invalidate();
  }, [humanoid, displayStance, invalidate]);
  return <group position={[x, y, visualZ]}>
    <group rotation={[0, 0, facing.current]}>
      <primitive object={humanoid.root} />
      {heading !== undefined && <mesh position={[0.49, 0, 0.09]} rotation={[0, 0, -Math.PI / 2]} renderOrder={12}>
        <coneGeometry args={[0.11, 0.29, 8]} />
        <meshBasicMaterial color="#e1f8ff" depthTest={false} depthWrite={false} />
      </mesh>}
    </group>
    <Html position={[0, 0, anchor + 0.2]} center zIndexRange={[9, 1]} style={{ pointerEvents: 'none' }}>
      <span className="custom-inspect__operator-tag">{actor.name ?? 'Operator candidate'}
        {' · '}{stanceText(stance)}</span>
    </Html>
  </group>;
}

const StaticReference = memo(function StaticReference({ map, floorMode, actionFloorsKey, onPick, onPivot, view }: Pick<SceneProps, 'map' | 'floorMode' | 'onPick'> & {
  actionFloorsKey: string; onPivot: (point: Point) => void; view: ReturnType<typeof measure>;
}) {
  const geometry = useRef<THREE.Group>(null);
  const grid = useRef<THREE.Mesh>(null);
  const actionFloors = actionFloorsKey ? actionFloorsKey.split(',').map(Number) : [];
  const floorStates = actionFloorStates(map?.floors.length ?? 0, floorMode, actionFloors);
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
  const repivot = !onPick ? (event: ThreeEvent<MouseEvent>) => {
    const hit = map ? visibleRecapHit(event.intersections, geometry.current)
      : event.intersections.find(({ object }) => object === grid.current);
    if (!hit) return;
    event.stopPropagation();
    onPivot(hit.point.toArray());
  } : undefined;

  return map ? <group onClick={pick} onDoubleClick={repivot}>
    <MapModel map={map} floorStates={floorStates} cutaway={false} geometryRef={geometry} showInterior={false}
      seeThroughFloors={floorMode === 'all' ? map.floors.map((_, i) => i).slice(1) : actionFloors.slice(1)} />
  </group> : <group position={[x, y, view.gridZ]} onClick={pick} onDoubleClick={repivot}>
    <gridHelper args={[size, Math.round(THREE.MathUtils.clamp(size / 2, 8, 100)), '#334d68', '#273b52']}
      rotation={[Math.PI / 2, 0, 0]} />
    <mesh ref={grid} visible={false} userData={{ customGridPick: true }}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial side={THREE.DoubleSide} />
    </mesh>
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
