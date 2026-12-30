import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type RootState, type ThreeEvent } from '@react-three/fiber';
import CameraControlsImpl from 'camera-controls';
import * as THREE from 'three';
import { builtBounds, MapModel, mapBounds } from '../aim/theater/MapModel';
import { blueprintStairs, stairDisplayFades, visualFootZ } from '../aim/theater/mapSurfaces';
import type { Opening } from './destruction';
import type { Map3D, Map3DWall, Vec2 } from '../aim/types';
import type { NativeFloor } from '../types';
import { compassAngleDeg, DEG2RAD, MAX_ELEVATION_DEG, MIN_ELEVATION_DEG, RAD2DEG, ROTATE_STEP_DEG, TILT_STEP_DEG, ZOOM_STEP } from '../lib/cameraNav';
import type { CameraNavActions } from '../components/CameraNavPad';
import { applyOrbitState, orbitState, type OrbitState } from '../three/cameraOrbit';
import { Activity3D } from '../three/Activity3D';
import { replayActivity, type Effect } from '../lib/replayActivity';
import { MAX_GAP_SECONDS } from '../lib/nativeTracks';
import { bodyHeading, STANCE_ANCHOR_HEIGHT } from '../lib/stance';
import { createHumanoidFigure, humanoidBounds, renderStance, type HumanoidFigure, type HumanoidMaterials } from '../three/humanoid';
import { OVERLAY_LAYER, renderOverlayScene, renderSingleScene } from '../three/layers';
import { floorOverviews, focusAmount, focusFrame, framingMoved, MIN_FOCUS_HEIGHT, viewHeightAtZoom, type CameraView, type Vec3 } from './camera';
import { cinematicMove, cinematicSubject } from './cinematicCamera';
import { visibleRecapHit } from './pivot';
import { recapFloor, recapLabelPolicy, recapPoses, type Position, type RecapEvent, type RecapPlayer, type RecapRound, type Team } from './model';
import type { RappelContext } from './rappel';
import type { ReelCamera } from './reelFrame';

export const recapColor = (team: Team) => team === 0 ? '#65ddfc' : team === 1 ? '#ffac65' : '#c4b5fd';
const DOWN_CUE_BOUNDS = new THREE.Box3(new THREE.Vector3(-0.65, -0.65, -0.02), new THREE.Vector3(0.65, 0.65, 0.14));
const SUIT_COLOR = new THREE.Color('#273341');
const TRIM_COLOR = new THREE.Color('#dfeef8');
const DIM_COLOR = new THREE.Color('#233247');
export function hasRecapMap(map: Map3D | null): map is Map3D {
  return Boolean(map && map.schema === 'map3d/1' && ['fitted', 'approximate'].includes(map.registration.status) && mapBounds(map));
}

CameraControlsImpl.install({ THREE });

export interface StageFrame { time: number | null; event: RecapEvent | null; overview: boolean;
  /** Snap the next framing step (reduced-motion Fit and Reset camera). */
  instant?: boolean;
  floorMode?: 'auto' | 'all' | { floor: string };
  /** Players to frame when no event anchor is selected, e.g. a review cue's players. */
  focusPlayers?: string[];
  /** Fallback points to frame when those players have no pose at this time. */
  focusPoints?: Position[];
  /** A requested cut to an observation, before any manual navigation. */
  setupView?: boolean;
  /** Changes on a new framing request: automatic framing takes the camera back from manual control. */
  viewKey?: number;
  /** Changes on Reset camera: forget the held framing and ease back to the default map view. */
  viewReset?: number;
  /** Changes when a reel export or preview starts: forget the facings held for unknown yaws. */
  facingKey?: number;
  /** Double-clicked map point to orbit around without moving the camera. */
  pivot?: Position | null;
  cinematic?: ReelCamera }
interface StageViewport { width: number; height: number }
export interface StageHandle {
  canvas: HTMLCanvasElement;
  paint: (viewport?: StageViewport) => void;
  /** Nav pad commands on the interactive camera; Fit is the caller's Reset camera. */
  nav: Omit<CameraNavActions, 'fitView'>;
  /** Map north's screen angle in degrees clockwise from up. */
  compassAngle: () => number;
}

class StageBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function RecapStage({ effects, showActivity, model, map, floors, frame, changes, markWall, showInterior, rappel, site, onReady, onFailure, onPivot }: {
  effects: Effect[];
  showActivity: boolean;
  model: RecapRound;
  map: Map3D | null;
  floors: NativeFloor[];
  frame: RefObject<StageFrame>;
  changes: Opening[];
  markWall?: (wall: Map3DWall, point: Vec2, floor: string) => void;
  showInterior: boolean;
  /** Decoded round site used to gate printed Nighthaven objective glyphs. */
  site?: string | null;
  /** Recorded-motion context for inferred rappel poses. */
  rappel?: RappelContext;
  onReady: (stage: StageHandle | null) => void;
  onFailure: () => void;
  onPivot?: (point: Position) => void;
}) {
  useEffect(() => { if (typeof WebGL2RenderingContext === 'undefined') onFailure(); }, [onFailure]);
  return <StageBoundary onFailure={onFailure}>
    <Canvas orthographic frameloop="demand" dpr={[1, 1.75]}
      gl={{ antialias: true, preserveDrawingBuffer: true, stencil: false }}
      camera={{ up: [0, 0, 1], near: 0.1, far: 1500 }}>
      <Scene effects={effects} showActivity={showActivity} changes={changes} markWall={markWall} model={model} map={map} floors={floors} frame={frame} showInterior={showInterior} rappel={rappel} site={site} onReady={onReady} onFailure={onFailure} onPivot={onPivot} />
    </Canvas>
  </StageBoundary>;
}

function measure(model: RecapRound, map: Map3D | null) {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const player of model.players) for (const [, x, y, z] of player.track) box.expandByPoint(point.set(x, y, z));
  for (const event of model.eliminations) for (const p of [event.actorPosition, event.targetPosition]) if (p) box.expandByPoint(point.fromArray(p));
  // Some sheets print far more terrain than building; the players' tracks
  // already cover whatever part of it was used.
  const fitted = map ? builtBounds(map) ?? mapBounds(map) : null;
  if (fitted && map?.floors.length) {
    box.expandByPoint(point.set(fitted[0], fitted[1], Math.min(...map.floors.map(f => f.zBase))));
    box.expandByPoint(point.set(fitted[2], fitted[3], Math.max(...map.floors.map(f => f.zBase))));
  }
  if (box.isEmpty()) box.set(point.set(-14, -14, 0), new THREE.Vector3(14, 14, 1));
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, 24);
  return { center, size, span, ground: box.min.z - 0.35 };
}

const cameraOffset = new THREE.Vector3(-0.56, -0.66, 0.93).normalize();
export const overviewYaw = Math.atan2(cameraOffset.y, cameraOffset.x);
export const overviewPitch = Math.asin(cameraOffset.z);

function repivot(controls: CameraControlsImpl, camera: THREE.OrthographicCamera, point: Position) {
  // stop() jumps to the transition's destination. Freeze at the displayed
  // angles and zoom instead; setOrbitPoint replaces the target and distance.
  const { azimuthAngle, polarAngle } = controls;
  controls.azimuthAngle = azimuthAngle;
  controls.polarAngle = polarAngle;
  void controls.zoomTo(camera.zoom, false);
  controls.setOrbitPoint(...point);
}

function styleFloor(floor: THREE.Object3D, fade: number, active: boolean, keepWalls: boolean, seeThroughSlab: boolean, original: WeakMap<THREE.Material, FloorMaterial>) {
  floor.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.material) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      let base = original.get(material);
      if (!base) {
        base = { opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite };
        original.set(material, base);
      }
      // MapModel creates contextual floors here; restore the room's solid walls
      // and floor slab around the action, leaving utility markings translucent.
      const roomSurface = mesh.userData.recapRoomSurface === true;
      const prop = mesh.userData.recapProp === true;
      const propEdge = mesh.userData.recapPropEdge === true;
      const slabGhost = seeThroughSlab && roomSurface && mesh.userData.recapWall !== true;
      const propGhost = seeThroughSlab && (prop || propEdge);
      const solid = !slabGhost && !propGhost && (roomSurface || prop)
        && (active || (keepWalls && mesh.userData.recapWall === true)) && fade >= 0.999;
      const minimum = keepWalls && mesh.userData.recapWall === true ? 0.65 : 0;
      const baseOpacity = (roomSurface || prop) && active ? 1 : propEdge && active ? Math.max(base.opacity, .9) : base.opacity;
      material.opacity = (slabGhost ? 0.28 : propGhost ? Math.min(base.opacity, 0.25) : solid ? 1 : Math.max(minimum, baseOpacity)) * fade;
      const transparent = !solid && (slabGhost || propGhost || fade < 1 || base.transparent);
      if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
      material.depthWrite = solid || (!transparent && base.depthWrite);
    }
  });
}

type FloorMaterial = Pick<THREE.Material, 'opacity' | 'transparent' | 'depthWrite'>;

function Scene({ effects, showActivity, model, map, floors, frame, changes, markWall, showInterior, rappel, site, onReady, onFailure, onPivot }: Parameters<typeof RecapStage>[0]) {
  const signals = useMemo(() => replayActivity(model), [model]);
  const caseRef = useRef<THREE.Group>(null);
  useLayoutEffect(() => { caseRef.current?.traverse(o => o.layers.set(OVERLAY_LAYER)); }, [model]);
  const timeline = useMemo(() => ({ frame, changes }), [frame, changes]);
  const geometry = useRef<THREE.Group>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const reelAmbient = useRef<THREE.AmbientLight>(null);
  const reelFill = useRef<THREE.HemisphereLight>(null);
  const background = useRef<THREE.Color>(null);
  const bearing = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(geometry, new THREE.LineDashedMaterial({ color: '#e7edf6', dashSize: 0.18, gapSize: 0.15, transparent: true, opacity: 0.62, depthWrite: false }));
    line.frustumCulled = false;
    return line;
  }, []);
  useEffect(() => () => { bearing.geometry.dispose(); bearing.material.dispose(); }, [bearing]);
  const fixedViewport = useRef<StageViewport>();
  const state = useThree((s) => s.get);
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  // Overlay-layer figures need the scene lights in their pass too.
  useLayoutEffect(() => {
    scene.traverse((object) => {
      if ((object as THREE.Light).isLight) object.layers.enable(OVERLAY_LAYER);
    });
  }, [scene]);
  const mapInfo = useMemo(() => measure(model, map), [model, map]);
  const floorView = useMemo(() => floorOverviews(map, floors, overviewYaw, overviewPitch), [map, floors]);
  const stairs = useMemo(() => map ? blueprintStairs(map) : [], [map]);
  const points = useMemo(() => ({ to: new THREE.Vector3(), scratch: new THREE.Vector3(), bounds: new THREE.Box3(),
    camera: new THREE.PerspectiveCamera(36, 1, 0.1, 1500), exportCamera: new THREE.OrthographicCamera(), buffer: new THREE.Vector2() }), []);
  const labelScratch = useMemo(() => ({ anchor: new THREE.Vector3(), screen: new THREE.Vector3(),
    right: new THREE.Vector3(), up: new THREE.Vector3() }), []);
  const floorMaterials = useMemo(() => new WeakMap<THREE.Material, FloorMaterial>(), []);
  const floorStates = useMemo(() => map?.floors.map(() => 'below' as const) ?? [], [map]);
  const tokens = useRef(new Map<string, TokenParts>());
  // camera-controls owns the interactive orthographic camera, as in the Aim
  // theater: left-drag orbits its target, right-, middle- or Shift-drag trucks
  // it, and the wheel zooms toward the cursor. Automatic framing only commands
  // the controls until the user moves the camera; a new selection, Reset
  // camera or Map overview hands it back. The held framing (who to follow)
  // survives seek, pause, highlight gaps and unlocated events.
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const controls = useRef<CameraControlsImpl | null>(null);
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const compassDirection = useMemo(() => new THREE.Vector3(), []);
  const follow = useRef<{ players: string[]; points: Vec3[]; at: number | null } | null>(null);
  const clock = useRef({ at: 0, moving: false, viewKey: 0, viewReset: 0, facingKey: 0, amount: 0, fades: [] as number[],
    // Manual control suspends automatic framing. `goal` is the last framing
    // command; `snap` makes the initial placement immediate;
    // `force` re-frames a selection even when it repeats the previous goal.
    manual: false, goal: null as CameraView | null, snap: true, force: false, overview: null as boolean | null,
    pivot: null as Position | null, explicitOrbit: false,
    // Floor selection re-centers the view on the new band without changing its
    // zoom; the held view height lasts until another framing request or reset.
    floorKey: undefined as string | null | undefined, zoomHold: null as number | null,
    // Identity of the event or cue that seeded `follow`, and one that Reset camera dismissed.
    seed: null as unknown, suppress: null as unknown, lastFocus: null as CameraView | null, lastPoints: [] as Vec3[] });
  const pendingFrame = useRef(0);
  // paint() drives frames with a manual advance(), which would consume an
  // invalidate() queued from inside it; schedule the next step ourselves.
  const kick = useCallback(() => {
    if (pendingFrame.current) return;
    pendingFrame.current = requestAnimationFrame(() => {
      pendingFrame.current = 0;
      state().advance(performance.now() / 1000, false);
    });
  }, [state]);
  useEffect(() => () => { cancelAnimationFrame(pendingFrame.current); pendingFrame.current = 0; }, []);
  useEffect(() => {
    follow.current = null;
    Object.assign(clock.current, { seed: null, suppress: null, lastFocus: null, lastPoints: [], manual: false, goal: null, snap: true, force: false, floorKey: undefined, zoomHold: null });
  }, [model]);
  useEffect(() => {
    const canvas = state().gl.domElement;
    // The stage sets the frustum itself; keep R3F from resizing it to pixels.
    (camera as THREE.OrthographicCamera & { manual?: boolean }).manual = true;
    const c = new CameraControlsImpl(camera, canvas);
    c.updateCameraUp();
    c.minPolarAngle = (90 - MAX_ELEVATION_DEG) * DEG2RAD;
    c.maxPolarAngle = (90 - MIN_ELEVATION_DEG) * DEG2RAD;
    // Match the old manual zoom range (0.25x to 32x of the whole-map view);
    // automatic framing's zoom target is always inside it.
    c.minZoom = 0.25;
    c.maxZoom = 32;
    c.minDistance = 1;
    c.maxDistance = 1400;
    c.smoothTime = 0.24;
    c.dollyToCursor = true;
    // Raise wheel sensitivity without multiplying the two-finger pinch.
    const touchSpeed = () => { c.dollySpeed = 1; };
    canvas.addEventListener('touchstart', touchSpeed, { capture: true, passive: true });
    // The default of 2 is a 1:1 grab for Aim's perspective camera but moves an
    // orthographic view twice as far as the pointer.
    c.truckSpeed = 1;
    const { ACTION } = CameraControlsImpl;
    c.mouseButtons = { left: ACTION.ROTATE, middle: ACTION.TRUCK, right: ACTION.TRUCK, wheel: ACTION.ZOOM };
    c.touches = { one: ACTION.TOUCH_ROTATE, two: ACTION.TOUCH_ZOOM_TRUCK, three: ACTION.TOUCH_ZOOM_TRUCK };
    controls.current = c;
    // Shift+left-drag trucks. camera-controls has no modifier mapping, so
    // rewrite the left action; it is read on every drag move.
    let shift = false;
    const applyShift = () => { c.mouseButtons.left = shift ? ACTION.TRUCK : ACTION.ROTATE; };
    // A frame per press: CameraControls ignores drag moves until it has updated.
    const down = (event: PointerEvent) => { shift = event.shiftKey; applyShift(); kick(); };
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Shift') { shift = true; applyShift(); } };
    const keyup = (event: KeyboardEvent) => { if (event.key === 'Shift') { shift = false; applyShift(); } };
    const blur = () => { shift = false; applyShift(); };
    // Ctrl/Meta-wheel is the browser's own zoom (and a trackpad pinch). Stop it
    // at the stage before camera-controls sees it, so that shortcut keeps its
    // browser meaning as it did before the stage owned the camera.
    const stageElement = canvas.parentElement;
    const browserZoom = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) event.stopPropagation();
      else c.dollySpeed = 3;
    };
    stageElement?.addEventListener('wheel', browserZoom, { capture: true, passive: true });
    // `control` fires on drag moves and wheel steps, not on a plain click, so
    // selecting or double-clicking does not end automatic framing by itself.
    const isRotate = () => Boolean(c.currentAction & (ACTION.ROTATE | ACTION.TOUCH_ROTATE));
    const takeOver = () => {
      clock.current.manual = true;
      if (isRotate()) clock.current.explicitOrbit = false;
      kick();
    };
    // A rotate drag pivots on the visible map surface at the screen center,
    // without moving the view. Otherwise the orbit target can float above or
    // below the floor on screen (automatic framing aims at the players' middle
    // height) and the floor swings around it.
    const raycaster = new THREE.Raycaster();
    const screenCenter = new THREE.Vector2();
    const pivotOnSurface = () => {
      // An explicit double-click pivot keeps priority for the next orbit; only
      // the default center-of-view pivot is recomputed on each drag.
      if (clock.current.explicitOrbit) return;
      const map = geometry.current;
      if (!map || !isRotate()) return;
      camera.updateMatrixWorld();
      raycaster.setFromCamera(screenCenter, camera);
      const hit = visibleRecapHit(raycaster.intersectObject(map, true), map);
      if (!hit) return;
      repivot(c, camera, [hit.point.x, hit.point.y, hit.point.z]);
      kick();
    };
    c.addEventListener('controlstart', pivotOnSurface);
    c.addEventListener('control', takeOver);
    c.addEventListener('wake', kick);
    c.addEventListener('transitionstart', kick);
    canvas.addEventListener('pointerdown', down, { capture: true, passive: true });
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', blur);
    return () => {
      c.removeEventListener('controlstart', pivotOnSurface);
      c.removeEventListener('control', takeOver);
      c.removeEventListener('wake', kick);
      c.removeEventListener('transitionstart', kick);
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('touchstart', touchSpeed, true);
      stageElement?.removeEventListener('wheel', browserZoom, true);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', blur);
      c.dispose();
      controls.current = null;
    };
  }, [camera, state, kick]);
  const levels = useMemo(() => floors.filter(f => f.name !== 'Outside' && Number.isFinite(f.zMin)).map(f => f.zMin - 0.025), [floors]);
  const divisions = Math.round(THREE.MathUtils.clamp(mapInfo.span, 14, 100));

  useEffect(() => {
    const { gl, advance } = state();
    const canvas = gl.domElement;
    const paint = (viewport?: StageViewport) => {
      fixedViewport.current = viewport;
      advance(performance.now() / 1000, false);
    };
    // Nav pad commands edit the orbit around the current target, as in Aim.
    const navigate = (change: (state: OrbitState) => Partial<OrbitState>) => {
      const c = controls.current;
      if (!c?.enabled) return;
      clock.current.manual = true;
      const current = orbitState(c);
      void applyOrbitState(c, { ...current, ...change(current) }, !reducedMotion.matches, MIN_ELEVATION_DEG);
      kick();
    };
    const zoom = (factor: number) => {
      const c = controls.current;
      if (!c?.enabled) return;
      clock.current.manual = true;
      void c.zoomTo(THREE.MathUtils.clamp(camera.zoom * factor, c.minZoom, c.maxZoom), !reducedMotion.matches);
      kick();
    };
    const nav: StageHandle['nav'] = {
      rotateLeft: () => navigate(s => ({ azimuth: s.azimuth - ROTATE_STEP_DEG * DEG2RAD })),
      rotateRight: () => navigate(s => ({ azimuth: s.azimuth + ROTATE_STEP_DEG * DEG2RAD })),
      tiltUp: () => navigate(s => ({ elevation: s.elevation + TILT_STEP_DEG })),
      tiltDown: () => navigate(s => ({ elevation: s.elevation - TILT_STEP_DEG })),
      zoomIn: () => zoom(ZOOM_STEP),
      zoomOut: () => zoom(1 / ZOOM_STEP),
      topView: () => navigate(() => ({ elevation: MAX_ELEVATION_DEG })),
      northUp: () => navigate(() => ({ azimuth: -Math.PI / 2 })),
    };
    const compassAngle = () => {
      const direction = camera.getWorldDirection(compassDirection);
      return compassAngleDeg([direction.x, direction.y]);
    };
    const onLost = (event: Event) => { event.preventDefault(); onFailure(); };
    canvas.addEventListener('webglcontextlost', onLost);
    onReady({ canvas, paint, nav, compassAngle });
    paint();
    return () => { canvas.removeEventListener('webglcontextlost', onLost); onReady(null); };
  }, [state, onReady, onFailure, camera, kick, reducedMotion, compassDirection]);

  useEffect(() => { if (size.width && size.height) state().advance(performance.now() / 1000, false); }, [size.width, size.height, state, map, floors, timeline, showInterior, showActivity, effects, signals]);

  useFrame((root: RootState) => {
    const moment = frame.current;
    if (!moment) { renderSingleScene(root.gl, root.scene, root.camera); return; }
    const { width, height } = fixedViewport.current ?? root.size;
    const dpr = fixedViewport.current ? 1 : root.viewport.dpr;
    const bufferSize = root.gl.getSize(points.buffer);
    if (bufferSize.x !== width || bufferSize.y !== height || root.gl.getPixelRatio() !== dpr) {
      root.gl.setDrawingBufferSize(width, height, dpr);
    }
    const { time, event, overview, cinematic } = moment;
    const planPoints = cinematic?.planPoints;
    const reelPoints = planPoints ?? cinematic?.roomPoints;
    const floorMode = cinematic ? 'auto' : moment.floorMode ?? 'auto';
    const selectedFloor = typeof floorMode === 'object' ? floorMode.floor : null;
    const modeKey = typeof floorMode === 'object' ? floorMode.floor : floorMode;
    const camera = root.camera as THREE.OrthographicCamera;
    const now = performance.now() / 1000;
    const exportFrame = Boolean(fixedViewport.current);
    const scripted = Boolean(cinematic) || exportFrame;
    const cam = clock.current;
    let floorChanged = false;
    if (!scripted) {
      if (cam.floorKey === undefined) cam.floorKey = modeKey;
      else if (cam.floorKey !== modeKey) { cam.floorKey = modeKey; floorChanged = true; }
    }
    const keepZoom = floorChanged && (cam.manual || cam.zoomHold !== null || cam.lastFocus !== null);
    if (floorChanged) { cam.manual = false; cam.force = true; cam.suppress = null; }
    const viewKeyChanged = !scripted && (moment.viewKey ?? 0) !== cam.viewKey;
    // After an idle (settled) stretch the first step is one frame, not the idle time.
    const dt = scripted || !cam.at ? 0 : cam.moving ? Math.min(0.05, now - cam.at) : 1 / 60;
    if (!scripted) cam.at = now;
    const anchors = event?.result ? [event.actorPosition, event.targetPosition].filter((p): p is Position => p !== null) : [];
    // What asked for this framing: a located event or a cue. Recording and the
    // reel never change the interactive follow state.
    const seedKey = scripted ? null : anchors.length ? event : moment.focusPlayers?.length || moment.focusPoints?.length ? moment.focusPlayers ?? moment.focusPoints : null;
    let resetNow = false;
    if (!scripted && (moment.viewReset ?? 0) !== cam.viewReset) {
      // Reset camera: forget the framing and do not re-adopt the same event or
      // cue until a different one is selected or played.
      cam.viewReset = moment.viewReset ?? 0;
      resetNow = true;
      cam.manual = false;
      cam.force = true;
      cam.zoomHold = null;
      follow.current = null; cam.lastFocus = null; cam.lastPoints = []; cam.seed = null; cam.suppress = seedKey;
    }
    if (!scripted && (moment.viewKey ?? 0) !== cam.viewKey) {
      // A new framing request takes the camera back from manual control and
      // eases from the view on screen, even when it repeats the previous goal.
      cam.viewKey = moment.viewKey ?? 0;
      cam.manual = false;
      cam.force = true;
      // A new selection (not the reset itself) may re-frame a dismissed event or cue.
      if (!resetNow) cam.suppress = null;
      cam.zoomHold = null;
    }
    const dismissed = seedKey !== null && seedKey === cam.suppress;
    if (seedKey !== null && !dismissed && seedKey !== cam.seed) {
      // An automatic highlight or playback seed follows the action, but it does
      // not take the camera back from the user once they have moved it.
      cam.seed = seedKey; cam.suppress = null;
      follow.current = anchors.length
        ? { players: [event!.actor, event!.target].filter((n): n is string => Boolean(n)), points: anchors, at: event!.time }
        : { players: moment.focusPlayers ?? [], points: moment.focusPoints ?? [], at: time };
    }
    const allPoses = recapPoses(model, time, event, rappel);
    // A scripted reel frames what the feed and tracks can prove; last-known
    // ghosts are an interactive aid, not evidence for a cinematic shot.
    const poses = cinematic ? allPoses.filter(pose => !pose.ghost) : allPoses;
    // Frame the event anchors; otherwise the held players' live poses (so
    // playing on after a kill tracks the survivor) together with the seeded
    // anchors while they are recent (a death anchor stays in frame at the
    // death), else the seeded points alone.
    const held = follow.current;
    const framing = !scripted && !overview;
    const useAnchors = framing && anchors.length > 0 && !dismissed;
    const live = framing && !useAnchors && held ? poses.filter(p => held.players.includes(p.player.name)).map(p => p.point) : [];
    const recent = held && held.at !== null && time !== null && Math.abs(time - held.at) <= 2;
    let targetPoints: Vec3[] = !framing ? [] : useAnchors ? anchors : held ? [...live, ...(recent || (!live.length && !cam.lastFocus) ? held.points : [])] : [];
    // An explicit floor only frames what that floor shows.
    if (selectedFloor) targetPoints = targetPoints.filter(p => recapFloor(p as Position, floors) === selectedFloor);
    const emphasis = new Set(useAnchors || live.length ? held?.players ?? [] : []);
    const featuredPose = cinematic ? poses.find(p => p.player.name === cinematic.featured) : null;
    const opposingPose = cinematic?.opponent ? poses.find(p => p.player.name === cinematic.opponent) : null;
    // A scripted shot frames the event actor, else the recorded victim/target,
    // else the chapter's featured track pose. The focus point is always a
    // recorded position; it never becomes a static whole-map view.
    const focusPoint = cinematic?.focus ?? null;
    const subject = cinematic && !overview
      ? (focusPoint ? { name: cinematic.featured, point: focusPoint } : cinematicSubject(event, cinematic.featured, poses))
      : null;
    const move = cinematicMove(cinematic ? cinematic.progress : 0);
    const aspect = Math.max(0.5, width / Math.max(1, height));
    const { to, scratch } = points;
    const wideHeight = (mapInfo.span + mapInfo.size.z * 0.6) * Math.max(0.88, 1.28 / aspect);
    if (keepZoom && !viewKeyChanged && !resetNow) cam.zoomHold = viewHeightAtZoom(wideHeight, camera.zoom);
    const overviewChanged = !scripted && cam.overview !== overview;
    if (overviewChanged) { cam.overview = overview; cam.manual = false; cam.force = true; cam.zoomHold = null; }
    let worldHeight = wideHeight;
    const wideDistance = Math.min(650, Math.max(150, mapInfo.span * 1.5));
    let renderCamera: THREE.Camera = camera;
    const heldHeight = cam.zoomHold;
    let focused = focusFrame(targetPoints, aspect, wideHeight);
    if (focused && heldHeight !== null) focused = { center: [...focused.center], height: heldHeight };
    // Through a tracking gap (or a floor with none of the followed players)
    // keep the last framed shot instead of falling back to the map.
    // Floor fades keep the held shot's floors too, so upper levels don't return in a gap.
    let floorPoints = targetPoints;
    if (focused) { cam.lastFocus = { center: [...focused.center], height: focused.height }; cam.lastPoints = targetPoints; }
    else if (framing && held && cam.lastFocus) {
      focused = { center: [...cam.lastFocus.center], height: heldHeight ?? cam.lastFocus.height };
      floorPoints = cam.lastPoints;
    }
    const level = framing && selectedFloor && !focused ? floorView(selectedFloor, aspect, wideHeight, poses) : null;
    const view = focused ?? level;
    const target: CameraView = { center: view ? [...view.center] : [mapInfo.center.x, mapInfo.center.y, mapInfo.center.z],
      height: heldHeight ?? view?.height ?? wideHeight };
    if (selectedFloor) {
      const band = floors.find(f => f.name === selectedFloor);
      const sheet = map?.floors.find(f => f.name === selectedFloor);
      if (band || sheet) target.center[2] = sheet?.zBase ?? (band!.zMin + band!.zMax) / 2;
    }
    target.center[2] += 0.8;
    let settled = true;
    // Reduced-motion Fit and Reset camera snap instead of easing.
    const instant = !cinematic && Boolean(moment.instant);
    // A fixed-size render gets its own frustum, leaving the browser camera's
    // projection untouched even when the export has a different aspect ratio.
    const ortho = exportFrame && !cinematic ? points.exportCamera.copy(camera, false) : camera;
    if (!cinematic) {
      ortho.left = -wideHeight * aspect / 2;
      ortho.right = -ortho.left;
      ortho.top = wideHeight / 2;
      ortho.bottom = -ortho.top;
      ortho.updateProjectionMatrix();
      renderCamera = ortho;
    }
    const c = controls.current;
    const resuming = Boolean(c && !c.enabled && !scripted);
    if (c && c.enabled === scripted) c.enabled = !scripted;
    if (cinematic) {
      to.copy(mapInfo.center);
      to.z += 0.8;
    } else if (!scripted && c) {
      // Double-clicking the map re-pivots the orbit without moving the camera.
      const pivot = moment.pivot ?? null;
      if (pivot !== cam.pivot) {
        cam.pivot = pivot;
        cam.explicitOrbit = pivot !== null;
        if (pivot) { repivot(c, camera, pivot); cam.manual = true; }
      }
      if (!cam.manual) {
        const last = cam.goal;
        const moved = framingMoved(last, target, cam.force);
        if (moved) {
          // Keep the user's orbit angle; the first frame, Reset camera and Map
          // overview return to the default angle.
          const defaultAngle = !last || resetNow || (overviewChanged && overview);
          const current = orbitState(c);
          const animate = !(cam.snap || instant);
          cam.snap = false;
          cam.force = false;
          cam.goal = { center: [...target.center], height: target.height };
          void applyOrbitState(c, {
            target: new THREE.Vector3(...target.center), radius: wideDistance,
            azimuth: defaultAngle ? overviewYaw : current.azimuth,
            elevation: moment.setupView && !last ? MAX_ELEVATION_DEG : defaultAngle ? overviewPitch * RAD2DEG : current.elevation,
          }, animate, MIN_ELEVATION_DEG);
          void c.setFocalOffset(0, 0, 0, animate);
          void c.zoomTo(THREE.MathUtils.clamp(wideHeight / target.height, c.minZoom, c.maxZoom), animate);
        }
      }
      if (resuming || c.update(dt)) settled = false;
    }
    if (!cinematic) worldHeight = wideHeight / ortho.zoom;
    const goal = level && worldHeight >= level.height * .999 ? 0
      : focusAmount(worldHeight, level?.height ?? wideHeight, focused?.height ?? cam.zoomHold ?? MIN_FOCUS_HEIGHT);
    const ease = dt > 0 ? 1 - Math.exp(-Math.min(0.1, dt) / 0.22) : 1;
    if (!scripted) {
      cam.amount += (goal - cam.amount) * ease;
      if (Math.abs(goal - cam.amount) < 0.002) cam.amount = goal; else settled = false;
    }
    const amount = cinematic ? 0 : exportFrame ? goal : cam.amount;
    if (reelPoints) {
      const plan = focusFrame(reelPoints, aspect, wideHeight);
      const shot = points.exportCamera;
      if (plan) to.set(...plan.center);
      worldHeight = plan?.height ?? wideHeight;
      shot.left = -worldHeight * aspect / 2;
      shot.right = -shot.left;
      shot.top = worldHeight / 2;
      shot.bottom = -shot.top;
      shot.near = 0.1;
      shot.far = 1500;
      if (planPoints) {
        shot.up.set(0, 1, 0);
        shot.position.copy(to).z += wideDistance;
      } else {
        shot.up.set(0, 0, 1);
        shot.position.copy(cameraOffset).multiplyScalar(wideDistance).add(to);
      }
      shot.lookAt(to);
      shot.updateProjectionMatrix();
      renderCamera = shot;
    } else if (cinematic) {
      const shot = points.camera;
      const wideFov = 2 * Math.atan(worldHeight / (2 * wideDistance));
      const fov = THREE.MathUtils.lerp(wideFov, THREE.MathUtils.degToRad(37), move.close);
      const subjectOpponent = cinematic.opponent === subject?.name ? cinematic.featured : cinematic.opponent;
      // When the opponent's live pose drops out for a few frames (a track gap,
      // or a feed death just before the event tick), frame its verified event
      // anchor instead; otherwise the shot snaps to a close-up and back.
      const opponent = poses.find(p => p.player.name === subjectOpponent)?.point
        ?? (event?.result && subjectOpponent ? subjectOpponent === event.target ? event.targetPosition : subjectOpponent === event.actor ? event.actorPosition : null : null);
      const separation = subject && opponent ? Math.hypot(opponent[0] - subject.point[0], opponent[1] - subject.point[1], opponent[2] - subject.point[2]) : 0;
      if (subject) {
        scratch.set(subject.point[0], subject.point[1], subject.point[2] + 0.92);
        if (opponent) scratch.lerp(points.bounds.min.set(opponent[0], opponent[1], opponent[2] + 0.92), 0.42);
        to.lerp(scratch, move.center);
      }
      // Interpolate the view size logarithmically so the last meters don't rush past the actor.
      const closeHeight = Math.max(6.4, separation * 1.28 + 3.0) * Math.max(1, 0.82 / aspect);
      worldHeight *= (closeHeight / worldHeight) ** move.close;
      const radius = worldHeight / (2 * Math.tan(fov / 2));
      const pitch = THREE.MathUtils.lerp(overviewPitch, 1.0, move.close);
      const yaw = overviewYaw + move.yaw;
      shot.aspect = aspect;
      shot.fov = THREE.MathUtils.radToDeg(fov);
      shot.up.set(0, 0, 1);
      shot.position.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)).multiplyScalar(radius).add(to);
      shot.lookAt(to);
      if (cinematic.pov) {
        const { point, yaw, pitch } = cinematic.pov;
        shot.fov = 66;
        shot.position.set(point[0], point[1], point[2] + 1.6);
        shot.lookAt(shot.position.x + Math.cos(yaw) * Math.cos(pitch), shot.position.y + Math.sin(yaw) * Math.cos(pitch), shot.position.z + Math.sin(pitch));
      }
      shot.updateProjectionMatrix();
      renderCamera = shot;
    }

    if (map && geometry.current) {
      // A scripted shot hides every floor except the subject's from frame 0.
      // A cross-floor elimination also keeps the other floor at <= 0.1 alpha so
      // both recorded positions stay locatable without upper walls occluding.
      const isolation = cinematic?.floors ?? null;
      const relevant = !isolation && floorMode === 'auto' && focused ? new Set(floorPoints.map(p => recapFloor(p as Position, floors)).filter(Boolean)) : null;
      const top = relevant?.size ? Math.max(...map.floors.filter(f => relevant.has(f.name)).map(f => f.zBase)) : Infinity;
      const activePoint = cinematic?.pov?.point ?? subject?.point;
      const activeName = isolation?.subject ?? (activePoint ? recapFloor(activePoint, floors) : null);
      const active = activeName ? map.floors.find(f => f.name === activeName) : null;
      const lowestVisible = floorMode === 'all' ? Math.min(...map.floors.map(f => f.zBase))
        : relevant?.size ? Math.min(...map.floors.filter(f => relevant.has(f.name)).map(f => f.zBase)) : Infinity;
      const floorFades: number[] = [];
      const groups = geometry.current.children;
      groups.slice(0, map.floors.length).forEach((floor, i) => {
        const level = map.floors[i];
        if (isolation) {
          // No easing in the reel: the floor set is fixed for the chapter, so
          // preview and export show the same isolation on the first frame.
          const name = map.floors[i].name;
          const subjectFloor = isolation.subject === null || isolation.subject === name;
          const otherFloor = isolation.crossFloor && isolation.other === name;
          const goalFade = subjectFloor ? 1 : otherFloor ? 0.1 : 0;
          floor.visible = goalFade > 0.001;
          floorFades[i] = goalFade;
          styleFloor(floor, goalFade, subjectFloor, false, false, floorMaterials);
          return;
        }
        const upper = active && level.zBase > active.zBase && (cinematic || !relevant?.has(level.name));
        const seeThrough = !cinematic && level.zBase > lowestVisible && (floorMode === 'all' || Boolean(relevant?.has(level.name)));
        const goalFade = (upper ? 1 - move.cutaway : 1) * (map.floors[i].zBase > top ? 1 - amount : 1);
        // Ease each floor so a player changing floors does not pop a level in or out.
        const previous = cam.fades[i] ?? goalFade;
        let fade = cinematic || exportFrame || instant ? goalFade : previous + (goalFade - previous) * ease;
        if (Math.abs(goalFade - fade) < 0.002) fade = goalFade; else settled = false;
        if (!scripted) cam.fades[i] = fade;
        floor.visible = selectedFloor ? map.floors[i].name === selectedFloor : fade > 0.001;
        floorFades[i] = selectedFloor ? Number(floor.visible) : fade;
        styleFloor(floor, floorFades[i], selectedFloor === level.name || activeName === level.name || (amount >= 0.98 && Boolean(relevant?.has(level.name))), !cinematic, seeThrough, floorMaterials);
      });
      for (const flight of groups[map.floors.length]?.children ?? []) {
        const [from, to] = flight.userData.stairEndpoints as [number, number];
        const fades = stairDisplayFades(floorFades[from] ?? 0, floorFades[to] ?? 0);
        flight.children.forEach((section, i) => {
          section.visible = fades[i] > .001;
          if (section.visible) styleFloor(section, fades[i], false, false, false, floorMaterials);
        });
      }
    } else if (geometry.current) {
      const band = floors.find(f => f.name === selectedFloor);
      geometry.current.children.forEach(grid => { grid.visible = !selectedFloor || Boolean(band && Math.abs(grid.position.z - (band.zMin - 0.025)) < 1e-6); });
    }
    if (caseRef.current && model.plantPoint) {
      caseRef.current.visible = !cinematic && !exportFrame && time !== null && model.plantTime !== null
        && time >= model.plantTime && (!selectedFloor || recapFloor(model.plantPoint, floors) === selectedFloor);
    }
    if (rim.current) rim.current.visible = Boolean(cinematic);
    // The reel pass is brighter than the interactive stage so bodies and map
    // read at 720p without washing out team colour. Interactive views keep the
    // original lighting and background.
    if (reelAmbient.current) reelAmbient.current.intensity = cinematic ? 2.2 : 0;
    if (reelFill.current) reelFill.current.intensity = cinematic ? 2.5 : 0;
    if (background.current) background.current.set(cinematic ? '#5c748b' : '#0a1322');
    root.gl.toneMappingExposure = cinematic ? 1.3 : 1;
    bearing.visible = Boolean(featuredPose && opposingPose && (reelPoints || move.close > 0.65));
    if (featuredPose && opposingPose && bearing.visible) {
      const points = bearing.geometry.getAttribute('position');
      points.setXYZ(0, featuredPose.point[0], featuredPose.point[1], featuredPose.point[2] + 0.24);
      points.setXYZ(1, opposingPose.point[0], opposingPose.point[1], opposingPose.point[2] + 0.24);
      points.needsUpdate = true;
      bearing.computeLineDistances();
    }
    // A held facing depends on what was drawn before; a reel starts from the
    // mount orientation so the same chapters always export the same way.
    if ((moment.facingKey ?? 0) !== cam.facingKey) {
      cam.facingKey = moment.facingKey ?? 0;
      for (const token of tokens.current.values()) token.group.rotation.z = 0;
    }
    for (const token of tokens.current.values()) token.group.visible = false;
    const labels: { token: TokenParts; priority: number }[] = [];
    for (const pose of poses) {
      if (selectedFloor && recapFloor(pose.point, floors) !== selectedFloor) continue;
      const token = tokens.current.get(pose.player.name);
      if (!token) continue;
      const emphasized = emphasis.has(pose.player.name);
      const padding = 0.1;
      const radius = THREE.MathUtils.clamp(worldHeight * 0.017, 0.24, 1.55);
      const hero = subject?.name === pose.player.name;
      const chapterPlayer = cinematic && (pose.player.name === cinematic.featured || pose.player.name === cinematic.opponent);
      const heading = pose.heading;
      const possibleProne = !cinematic && !pose.ghost && !pose.result && time !== null && !pose.stance
        && pose.player.possibleProne?.some(([start,end]) => time >= start && time <= end);
      const stance = pose.stance?.stance ?? (possibleProne ? 'prone' : null);
      const orientation = bodyHeading(heading, pose.stance, time ?? Number.NaN, pose.player.track, 4, MAX_GAP_SECONDS);
      const ghost = pose.ghost;
      const groupZ = cinematic ? 0.025 : padding;
      const [x, y, z] = pose.point;
      const visualFloor = map?.floors.findIndex(floor => floor.zBand && z >= floor.zBand[0] && z < floor.zBand[1]) ?? -1;
      token.group.visible = true;
      token.group.position.set(x, y, visualFootZ(map, visualFloor < 0 ? null : visualFloor, x, y, z, stairs) + groupZ);
      token.group.scale.setScalar(1);
      // An unknown yaw never turns the body to a made-up facing: it keeps the
      // last rotation, and the arrow and look cues are hidden. A prone body can
      // still hold the last observed facing from its track (bodyHeading).
      if (orientation !== null) token.group.rotation.z = orientation * Math.PI / 180;
      token.marker.visible = !cinematic || Boolean(planPoints && (hero || chapterPlayer));
      token.marker.scale.setScalar(planPoints ? radius * 1.8 : cinematic ? 1 : radius * (emphasized ? 1 + 0.25 * amount : 1));
      token.ghostRing.visible = ghost && !cinematic;
      token.downed.visible = !cinematic && pose.life === 'downed';
      token.victim.scale.setScalar(cinematic ? 1 : radius);
      // A prone pose needs a recorded heading; otherwise keep the neutral body
      // and let the candidate stance label carry the evidence.
      const displayStance = pose.result === 'victim' ? null : renderStance(stance, orientation !== null);
      // One shared humanoid on every map and mode. Only the stance pose changes;
      // recorded position, heading, floor and the victim cue stay authoritative.
      token.body.setPose(displayStance);
      // Wide interactive views keep the figure legible; the cinematic reel and
      // its recorded export stay at native physical scale.
      const bodyScale = cinematic ? 1 : THREE.MathUtils.clamp(radius / 0.85, 1, 1.6);
      token.body.root.scale.setScalar(bodyScale);
      // The cinematic victim keeps a downed, depth-tested body as before; the
      // interactive victim shows only its death X.
      const downed = Boolean(cinematic && !planPoints && pose.result === 'victim');
      token.body.root.rotation.set(downed ? Math.PI / 2 : 0, 0, 0);
      // Cancel the cue's hover padding so the shared body's measured soles rest
      // on the recorded floor; a downed cinematic victim keeps its lifted pose.
      token.body.root.position.set(0, 0, downed ? 0.39 : -groupZ);
      token.bounds = pose.result === 'victim' && !downed ? DOWN_CUE_BOUNDS : humanoidBounds(displayStance);
      token.highlight.visible = Boolean(cinematic && !planPoints && hero);
      token.victim.visible = (!cinematic || Boolean(planPoints)) && pose.result === 'victim';
      const selfPov = Boolean(cinematic?.pov?.name === pose.player.name);
      token.body.root.visible = !planPoints && !selfPov && (pose.result !== 'victim' || downed);
      token.heading.visible = (!cinematic || Boolean(planPoints && (hero || chapterPlayer))) && !ghost && pose.result !== 'victim' && pose.heading !== null;
      token.look.visible = Boolean(cinematic && !planPoints && !cinematic.pov && heading !== null && pose.result !== 'victim' && (hero || emphasized || chapterPlayer));
      const label = recapLabelPolicy({
        cinematic: Boolean(cinematic), povSelf: cinematic?.pov?.name === pose.player.name,
        heroOrChapter: Boolean(hero || chapterPlayer),
      });
      token.label.material.opacity = label.opacity;
      token.label.visible = label.visible;
      if (!cinematic || token.label.visible) labels.push({ token, priority: pose.result ? 2 : hero ? 3 : emphasized ? 1 : 0 });
      token.setEmphasis(ghost ? 0.24 : anchors.length && !emphasized ? 1 - 0.54 * amount : 1);
      const rappelling = Boolean(pose.rappel);
      token.rappelRope.visible = rappelling;
      token.setNote(rappelling ? 'Rappelling (inferred)' : cinematic ? null : ghost
        ? `${pose.life === 'downed' ? 'Downed (inferred) · ' : pose.life === 'revived' ? 'Revived (inferred) · ' : ''}last seen ${(pose.lastSeenAge ?? 0).toFixed(1)} s ago`
        : pose.life === 'downed' ? 'Downed (inferred)' : pose.life === 'revived' ? 'Revived (inferred)'
        : possibleProne ? 'Possible prone' : stance === 'prone' ? 'Prone (inferred)' : null);
      if (token.note.visible) {
        const base = pose.result === 'victim' ? 1.02 : STANCE_ANCHOR_HEIGHT[displayStance ?? 'standing'] + 0.32;
        token.note.position.set(0, 0, cinematic ? base + 1.1 : 2.3);
        token.note.scale.set(4.4, 0.58, 1);
      }
    }
    if (labels.length) {
      // Pack labels in screen space, with event participants getting the spot
      // nearest their marker. Camera-relative offsets do not alter track poses.
      const projection = renderCamera;
      projection.updateMatrixWorld();
      const { anchor, screen, right, up } = labelScratch;
      right.set(1, 0, 0).applyQuaternion(projection.quaternion);
      up.set(0, 1, 0).applyQuaternion(projection.quaternion);
      const perspective = Boolean(cinematic && !reelPoints);
      const parallel = reelPoints ? points.exportCamera : ortho;
      const mx = (parallel.right - parallel.left) / parallel.zoom / width;
      const my = worldHeight / height;
      const boxW = 122, boxH = 23;
      const occupied: { x: number; y: number; w: number }[] = [];
      labels.sort((a, b) => b.priority - a.priority);
      for (const { token } of labels) {
        token.group.updateMatrixWorld(true);
        anchor.setFromMatrixPosition(token.group.matrixWorld);
        screen.copy(anchor).project(projection);
        const x = (screen.x + 1) * width / 2, y = (1 - screen.y) * height / 2;
        if (x < 0 || x > width || y < 0 || y > height || width < boxW || height < boxH) { token.label.visible = false; continue; }
        // In an oblique view the forward end of a prone figure can project
        // higher than its vertical extent at the tracked point.
        const matrix = token.victim.visible ? token.victim.matrixWorld : token.body.root.matrixWorld;
        const { min, max } = token.bounds;
        let top = y;
        for (let i = 0; i < 8; i++) {
          screen.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
          screen.applyMatrix4(matrix).project(projection);
          top = Math.min(top, (1 - screen.y) * height / 2);
        }
        const w = token.labelWidth;
        const px = THREE.MathUtils.clamp(x, w / 2, width - w / 2);
        const baseY = Math.min(top - boxH / 2 - 4, height - boxH / 2);
        let py: number | undefined;
        for (let trial = baseY; trial >= boxH / 2; trial -= boxH) {
          if (occupied.every(o => Math.abs(o.y - trial) >= boxH || Math.abs(o.x - px) >= (o.w + w) / 2 + 3)) { py = trial; break; }
        }
        if (py === undefined) { token.label.visible = false; continue; }
        occupied.push({ x: px, y: py, w });
        const scale = token.group.scale.x;
        const wpp = perspective
          ? 2 * Math.tan(THREE.MathUtils.degToRad(points.camera.fov) / 2) * anchor.distanceTo(projection.position) / height
          : my;
        anchor.addScaledVector(right, (px - x) * (perspective ? wpp : mx)).addScaledVector(up, (y - py) * wpp);
        token.group.worldToLocal(anchor);
        token.label.position.copy(anchor);
        token.label.scale.set(boxW * wpp / scale, 25 * wpp / scale, 1);
      }
    }
    // Cinematic frames and exports are one normal depth-tested pass. Interactive
    // frames draw the map, clear only depth, then draw the player overlay so the
    // figures stay visible through the map while their own parts occlude.
    if (planPoints) renderOverlayScene(root.gl, root.scene, renderCamera);
    else if (cinematic || exportFrame) renderSingleScene(root.gl, root.scene, renderCamera);
    else renderOverlayScene(root.gl, root.scene, camera);
    // Keep drawing until the eased camera and fades come to rest.
    cam.moving = !settled && !scripted;
    if (cam.moving) kick();
  }, 1);

  return <>
    {showActivity && <Activity3D signals={signals} map={map} floors={floors} effects={effects} overlay
      cursor={() => {
        const moment = frame.current;
        const mode = moment?.floorMode;
        return { time: moment?.cinematic || fixedViewport.current ? null : moment?.time ?? null,
          selectedFloor: typeof mode === 'object' && mode ? mode.floor : null };
      }} />}
    {model.plantPoint && <group ref={caseRef} name="Estimated planted defuser" position={model.plantPoint}>
      <mesh position={[0,0,.12]}><boxGeometry args={[.58,.4,.22]} /><meshStandardMaterial color="#ffbf42" /></mesh>
      <mesh position={[0,0,.24]}><boxGeometry args={[.38,.23,.025]} /><meshStandardMaterial color="#182331" /></mesh>
      <mesh position={[0,0,.04]}><ringGeometry args={[.55,.66,40]} /><meshBasicMaterial color="#ffc648" side={THREE.DoubleSide} /></mesh>
    </group>}
    <primitive object={bearing} />
    <color ref={background} attach="background" args={['#0a1322']} />
    <ambientLight ref={reelAmbient} intensity={0} />
    <hemisphereLight ref={reelFill} args={['#eaf6ff', '#3d5f78', 0]} />
    <hemisphereLight args={['#cdeaff', '#29485c', 2.3]} />
    <directionalLight position={[-70, -35, 100]} intensity={2.6} color="#dae9ff" />
    <directionalLight ref={rim} visible={false} position={[28, 52, 36]} intensity={0.9} color="#fac9a2" />
    <gridHelper args={[mapInfo.span * 2.1, divisions, '#3c556d', '#213448']} rotation={[Math.PI / 2, 0, 0]}
      position={[mapInfo.center.x, mapInfo.center.y, mapInfo.ground]} />
    <group onClick={markWall ? (event: ThreeEvent<MouseEvent>) => {
      if (event.delta > 4 || event.button !== 0) return;
      const hit = visibleRecapHit(event.intersections, geometry.current);
      if (!hit?.object.userData.breakable || hit.instanceId === undefined) return;
      const wall = hit.object.userData.panels?.[hit.instanceId];
      if (wall) {
        event.stopPropagation();
        markWall(wall, [hit.point.x, hit.point.y], hit.object.userData.floorName);
      }
    } : undefined} onDoubleClick={onPivot && !markWall ? (event: ThreeEvent<MouseEvent>) => {
      const hit = visibleRecapHit(event.intersections, geometry.current);
      if (!hit) return;
      event.stopPropagation();
      onPivot([hit.point.x, hit.point.y, hit.point.z]);
    } : undefined}>
      {map ? <MapModel timeline={timeline} map={map} floorStates={floorStates} geometryRef={geometry} cutaway={false} showInterior={showInterior} site={site} />
        : <group ref={geometry}>{[...new Set(levels)].filter(z => z > mapInfo.ground + 0.4).map(z =>
          <gridHelper key={z} args={[mapInfo.span * 1.06, Math.max(8, Math.round(divisions / 2)), '#354b62', '#23374d']}
            rotation={[Math.PI / 2, 0, 0]} position={[mapInfo.center.x, mapInfo.center.y, z]} />)}</group>}
    </group>
    {model.players.map(player => <Token key={player.name} player={player} tokens={tokens} />)}
  </>;
}

interface TokenParts {
  group: THREE.Group;
  marker: THREE.Group;
  highlight: THREE.Group;
  body: HumanoidFigure;
  victim: THREE.Group;
  ghostRing: THREE.LineLoop;
  downed: THREE.Group;
  rappelRope: THREE.Object3D;
  note: THREE.Sprite;
  heading: THREE.Mesh;
  look: THREE.Group;
  label: THREE.Sprite;
  labelWidth: number;
  bounds: THREE.Box3;
  setEmphasis: (amount: number) => void;
  setNote: (text: string | null) => void;
}

function Token({ player, tokens }: { player: RecapPlayer; tokens: RefObject<Map<string, TokenParts>> }) {
  const group = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Group>(null);
  const highlight = useRef<THREE.Group>(null);
  const victim = useRef<THREE.Group>(null);
  const downed = useRef<THREE.Group>(null);
  const rappelRope = useRef<THREE.Mesh>(null);
  const heading = useRef<THREE.Mesh>(null);
  const look = useRef<THREE.Group>(null);
  const label = useRef<THREE.Sprite>(null);
  const note = useRef<THREE.Sprite>(null);
  const color = recapColor(player.team);
  const materials = useMemo(() => ({
    suit: new THREE.MeshStandardMaterial({ color: SUIT_COLOR, roughness: 0.89, metalness: 0.18 }),
    armor: new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.16, roughness: 0.53, metalness: 0.36 }),
    trim: new THREE.MeshStandardMaterial({ color: TRIM_COLOR, roughness: 0.29, metalness: 0.5 }),
  }) satisfies HumanoidMaterials, [color]);
  const teamColor = useMemo(() => new THREE.Color(color), [color]);
  const humanoid = useMemo(() => createHumanoidFigure(materials), [materials]);
  useEffect(() => () => { materials.suit.dispose(); materials.armor.dispose(); materials.trim.dispose(); }, [materials]);
  const setEmphasis = useCallback((amount: number) => {
    // Dimming leaves these meshes opaque and lets their own limbs write depth.
    materials.suit.color.copy(DIM_COLOR).lerp(SUIT_COLOR, amount);
    materials.armor.color.copy(DIM_COLOR).lerp(teamColor, amount);
    materials.armor.emissiveIntensity = 0.16 * amount;
    materials.trim.color.copy(DIM_COLOR).lerp(TRIM_COLOR, amount);
  }, [materials, teamColor]);
  const ghostRing = useMemo(() => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0.075));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineDashedMaterial({ color, dashSize: 0.16, gapSize: 0.12,
      transparent: true, opacity: 0.85, depthTest: false, depthWrite: false });
    const line = new THREE.LineLoop(geometry, material);
    line.computeLineDistances();
    line.renderOrder = 10;
    return line;
  }, [color]);
  useEffect(() => () => { ghostRing.geometry.dispose(); ghostRing.material.dispose(); }, [ghostRing]);
  const noteCanvas = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 64;
    return canvas;
  }, []);
  const noteTexture = useMemo(() => {
    const result = new THREE.CanvasTexture(noteCanvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return result;
  }, [noteCanvas]);
  const noteDrawn = useRef<string | null>(null);
  useEffect(() => () => noteTexture.dispose(), [noteTexture]);
  const setNote = useCallback((text: string | null) => {
    const sprite = note.current;
    if (!sprite) return;
    if (!text) { sprite.visible = false; noteDrawn.current = null; return; }
    if (noteDrawn.current !== text) {
      const ctx = noteCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, noteCanvas.width, noteCanvas.height);
        ctx.font = '600 30px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const width = Math.min(496, ctx.measureText(text).width + 30);
        ctx.fillStyle = '#0d1a2b'; ctx.beginPath(); ctx.roundRect((512 - width) / 2, 8, width, 48, 8); ctx.fill();
        ctx.strokeStyle = '#ffe16a'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#ffe16a'; ctx.fillText(text, 256, 34, 480);
      }
      noteTexture.needsUpdate = true;
      noteDrawn.current = text;
    }
    sprite.visible = true;
  }, [noteCanvas, noteTexture]);
  const { texture, labelWidth } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    let labelWidth = 122;
    if (ctx) {
      const name = `${player.team === null ? '?' : player.team === 0 ? 'A' : 'B'} · ${player.name}`;
      ctx.font = '600 37px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const width = Math.min(380, ctx.measureText(name).width + 32);
      labelWidth *= width / 384;
      ctx.fillStyle = '#091221'; ctx.beginPath(); ctx.roundRect((384 - width) / 2, 10, width, 60, 9); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#f6fbff'; ctx.fillText(name, 192, 40, 350);
    }
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return { texture: result, labelWidth };
  }, [player.name, player.team, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => {
    if (!group.current || !marker.current || !highlight.current || !victim.current || !downed.current
      || !rappelRope.current || !heading.current || !look.current || !label.current || !note.current) return;
    const map = tokens.current;
    map?.set(player.name, { group: group.current, marker: marker.current, highlight: highlight.current, body: humanoid,
      victim: victim.current, ghostRing, downed: downed.current, rappelRope: rappelRope.current, note: note.current,
      heading: heading.current, look: look.current, label: label.current, labelWidth,
      bounds: humanoidBounds(null), setEmphasis, setNote });
    return () => { map?.delete(player.name); };
  }, [player.name, labelWidth, tokens, humanoid, setEmphasis, setNote, ghostRing]);
  // Everything that belongs to the player cue renders on the overlay layer.
  // The map stays on layer 0 so its pointer raycasts are unchanged.
  useLayoutEffect(() => {
    group.current?.traverse((object) => object.layers.set(OVERLAY_LAYER));
    humanoid.setRenderOrder(10);
  }, [humanoid]);

  return <group ref={group} visible={false}>
    <group ref={look} visible={false} position={[0.2, 0, 1.52]}>
      {Array.from({ length: 6 }, (_, i) => <mesh key={i} position={[0.35 + i * 0.43, 0, 0]} renderOrder={12}>
        <boxGeometry args={[0.24, 0.042, 0.042]} />
        <meshBasicMaterial color={color} transparent opacity={0.95 - i * 0.09} depthWrite={false} toneMapped={false} />
      </mesh>)}
      <mesh position={[2.85, 0, 0]} rotation={[0, 0, -Math.PI / 2]} renderOrder={12}>
        <coneGeometry args={[0.085, 0.23, 8]} />
        <meshBasicMaterial color={color} transparent opacity={0.63} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
    <group ref={marker}>
      <mesh ref={heading} rotation={[0, 0, -Math.PI / 2]} position={[0.92, 0, 0.23]} renderOrder={11}>
        <coneGeometry args={[0.25, 0.64, 3]} />
        <meshBasicMaterial color={color} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.07]} renderOrder={9}>
        <ringGeometry args={[0.73, 0.86, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.66} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
    <primitive object={humanoid.root} />
    <group ref={victim} visible={false}>
      {[Math.PI / 4, -Math.PI / 4].map(angle => <mesh key={angle} rotation={[0, 0, angle]} position={[0, 0, 0.06]} renderOrder={11}>
        <boxGeometry args={[1.3, 0.23, 0.16]} />
        <meshBasicMaterial color={color} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>)}
    </group>
    <group ref={downed} visible={false}>
      <mesh position={[0, 0, 0.075]} renderOrder={12}>
        <ringGeometry args={[0.34, 0.43, 24]} />
        <meshBasicMaterial color="#ffd76a" depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.085]} renderOrder={12}>
        <boxGeometry args={[0.66, 0.1, 0.02]} />
        <meshBasicMaterial color="#ffd76a" depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.085]} renderOrder={12}>
        <boxGeometry args={[0.1, 0.66, 0.02]} />
        <meshBasicMaterial color="#ffd76a" depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
    <primitive object={ghostRing} visible={false} />
    <mesh ref={rappelRope} visible={false} position={[0, 0, 3.2]} renderOrder={8}>
      <boxGeometry args={[0.035, 0.035, 6]} />
      <meshBasicMaterial color="#e7edf6" transparent opacity={0.5} depthWrite={false} toneMapped={false} />
    </mesh>
    <sprite ref={note} visible={false} position={[0, 0, 2.3]} scale={[4.4, 0.58, 1]} renderOrder={14}>
      <spriteMaterial map={noteTexture} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
    <group ref={highlight} visible={false} position={[0, 0, 0.017]}>
      <mesh><circleGeometry args={[0.55, 40]} /><meshBasicMaterial color={color} transparent opacity={0.17} depthWrite={false} /></mesh>
      <mesh><ringGeometry args={[0.53, 0.56, 40]} /><meshBasicMaterial color={color} transparent opacity={0.68} depthWrite={false} /></mesh>
    </group>
    <sprite ref={label} position={[0, 0, 2.62]} scale={[7.5, 1.56, 1]} renderOrder={13}>
      <spriteMaterial map={texture} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  </group>;
}
