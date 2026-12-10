import { Component, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type RootState, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MapModel, mapBounds } from '../aim/theater/MapModel';
import type { Map3D } from '../aim/types';
import { sampleAt } from '../lib/nativeTracks';
import type { NativeFloor } from '../types';
import { clampElevation, DEG2RAD, RAD2DEG } from '../lib/cameraNav';
import { focusAmount, focusFrame, MIN_FOCUS_HEIGHT, stepView, type CameraView, type Vec3 } from './camera';
import { cinematicMove, cinematicSubject } from './cinematicCamera';
import { visibleRecapHit } from './pivot';
import { recapFloor, recapLabelPolicy, recapPoses, type Position, type RecapEvent, type RecapPlayer, type RecapRound, type Team } from './model';

export const recapColor = (team: Team) => team === 0 ? '#65ddfc' : team === 1 ? '#ffac65' : '#c4b5fd';
export function hasRecapMap(map: Map3D | null): map is Map3D {
  return Boolean(map && map.schema === 'map3d/1' && ['fitted', 'approximate'].includes(map.registration.status) && mapBounds(map));
}

export interface StageFrame { time: number | null; event: RecapEvent | null; overview: boolean; zoom?: number; pan?: [number, number]; orbit?: number;
  /** Manual tilt offset in radians added to the default overview elevation. */
  tilt?: number;
  /** Snap the next camera step (reduced-motion nav actions). */
  instant?: boolean;
  floorMode?: 'auto' | 'all' | { floor: string };
  /** Players to frame when no event anchor is selected, e.g. a review cue's players. */
  focusPlayers?: string[];
  /** Fallback points to frame when those players have no pose at this time. */
  focusPoints?: Position[];
  /** Changes when the caller resets pan and zoom for a new framing request; the view continues from where it was. */
  viewKey?: number;
  /** Changes on Reset camera: forget the held framing and ease back to the map view. */
  viewReset?: number;
  /** Double-clicked map point to orbit around without moving the camera. */
  pivot?: Position | null;
  cinematic?: { progress: number; featured: string; opponent?: string; pov?: { point: Position; yaw: number; pitch: number; name: string } } }
interface StageViewport { width: number; height: number }
export interface StageHandle { canvas: HTMLCanvasElement; paint: (viewport?: StageViewport) => void }

class StageBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function RecapStage({ model, map, floors, frame, showInterior, onReady, onFailure, onPivot }: {
  model: RecapRound;
  map: Map3D | null;
  floors: NativeFloor[];
  frame: RefObject<StageFrame>;
  showInterior: boolean;
  onReady: (stage: StageHandle | null) => void;
  onFailure: () => void;
  onPivot?: (point: Position) => void;
}) {
  useEffect(() => { if (typeof WebGL2RenderingContext === 'undefined') onFailure(); }, [onFailure]);
  return <StageBoundary onFailure={onFailure}>
    <Canvas orthographic frameloop="demand" dpr={[1, 1.75]}
      gl={{ antialias: true, preserveDrawingBuffer: true, stencil: false }}
      camera={{ up: [0, 0, 1], near: 0.1, far: 1500 }}>
      <Scene model={model} map={map} floors={floors} frame={frame} showInterior={showInterior} onReady={onReady} onFailure={onFailure} onPivot={onPivot} />
    </Canvas>
  </StageBoundary>;
}

function measure(model: RecapRound, map: Map3D | null) {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const player of model.players) for (const [, x, y, z] of player.track) box.expandByPoint(point.set(x, y, z));
  for (const event of model.eliminations) for (const p of [event.actorPosition, event.targetPosition]) if (p) box.expandByPoint(point.fromArray(p));
  const fitted = map ? mapBounds(map) : null;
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

function styleFloor(floor: THREE.Object3D, fade: number, active: boolean, keepWalls: boolean, original: WeakMap<THREE.Material, FloorMaterial>) {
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
      const solid = roomSurface && (active || (keepWalls && mesh.userData.recapWall === true)) && fade >= 0.999;
      const minimum = keepWalls && mesh.userData.recapWall === true ? 0.65 : 0;
      material.opacity = (solid ? 1 : Math.max(minimum, base.opacity)) * fade;
      const transparent = !solid && (fade < 1 || base.transparent);
      if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
      material.depthWrite = solid || (!transparent && base.depthWrite);
    }
  });
}

type FloorMaterial = Pick<THREE.Material, 'opacity' | 'transparent' | 'depthWrite'>;

function Scene({ model, map, floors, frame, showInterior, onReady, onFailure, onPivot }: Parameters<typeof RecapStage>[0]) {
  const geometry = useRef<THREE.Group>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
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
  const size = useThree((s) => s.size);
  const mapInfo = useMemo(() => measure(model, map), [model, map]);
  const points = useMemo(() => ({ to: new THREE.Vector3(), focus: new THREE.Vector3(), scratch: new THREE.Vector3(), bounds: new THREE.Box3(),
    camera: new THREE.PerspectiveCamera(36, 1, 0.1, 1500), buffer: new THREE.Vector2() }), []);
  const labelScratch = useMemo(() => ({ anchor: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() }), []);
  const floorMaterials = useMemo(() => new WeakMap<THREE.Material, FloorMaterial>(), []);
  const floorStates = useMemo(() => map?.floors.map(() => 'below' as const) ?? [], [map]);
  const tokens = useRef(new Map<string, TokenParts>());
  // One persistent orthographic view eased toward the current target. The held
  // framing (who to follow) survives seek, pause, highlight gaps and unlocated
  // events; only Reset camera, a new round or a new selection replaces it.
  const view = useRef<CameraView | null>(null);
  const lastFinal = useRef<CameraView | null>(null);
  const manualPivot = useRef<{ point: Position; offset: THREE.Vector3; height: number; pan: [number, number]; zoom: number } | null>(null);
  const follow = useRef<{ players: string[]; points: Vec3[]; at: number | null } | null>(null);
  const clock = useRef({ at: 0, moving: false, viewKey: 0, viewReset: 0, amount: 0, fades: [] as number[], orbit: 0, orbitGoal: 0, orbitEasing: false,
    // Identity of the event or cue that seeded `follow`, and one that Reset camera dismissed.
    seed: null as unknown, suppress: null as unknown, lastFocus: null as CameraView | null, lastPoints: [] as Vec3[] });
  const pendingFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(pendingFrame.current), []);
  useEffect(() => {
    view.current = null; lastFinal.current = null; follow.current = null; manualPivot.current = null;
    Object.assign(clock.current, { seed: null, suppress: null, lastFocus: null, lastPoints: [] });
  }, [model]);
  const rig = useMemo(makeRig, []);
  useEffect(() => () => { for (const part of rig) part.dispose(); }, [rig]);
  const levels = useMemo(() => floors.filter(f => f.name !== 'Outside' && Number.isFinite(f.zMin)).map(f => f.zMin - 0.025), [floors]);
  const divisions = Math.round(THREE.MathUtils.clamp(mapInfo.span, 14, 100));

  useEffect(() => {
    const { gl, advance } = state();
    const canvas = gl.domElement;
    const paint = (viewport?: StageViewport) => {
      fixedViewport.current = viewport;
      advance(performance.now() / 1000, false);
    };
    const onLost = (event: Event) => { event.preventDefault(); onFailure(); };
    canvas.addEventListener('webglcontextlost', onLost);
    onReady({ canvas, paint });
    paint();
    return () => { canvas.removeEventListener('webglcontextlost', onLost); onReady(null); };
  }, [state, onReady, onFailure]);

  useEffect(() => { if (size.width && size.height) state().advance(performance.now() / 1000, false); }, [size.width, size.height, state, map, floors]);

  useFrame((root: RootState) => {
    const moment = frame.current;
    if (!moment) { root.gl.render(root.scene, root.camera); return; }
    const { width, height } = fixedViewport.current ?? root.size;
    const dpr = fixedViewport.current ? 1 : root.viewport.dpr;
    const bufferSize = root.gl.getSize(points.buffer);
    if (bufferSize.x !== width || bufferSize.y !== height || root.gl.getPixelRatio() !== dpr) {
      root.gl.setDrawingBufferSize(width, height, dpr);
    }
    const { time, event, overview, cinematic } = moment;
    const floorMode = cinematic ? 'auto' : moment.floorMode ?? 'auto';
    const selectedFloor = typeof floorMode === 'object' ? floorMode.floor : null;
    const camera = root.camera as THREE.OrthographicCamera;
    const now = performance.now() / 1000;
    const exportFrame = Boolean(fixedViewport.current);
    const cam = clock.current;
    // After an idle (settled) stretch the first step is one frame, not the idle time.
    const dt = exportFrame || !cam.at ? 0 : cam.moving ? now - cam.at : 1 / 60;
    cam.at = now;
    const anchors = event?.result ? [event.actorPosition, event.targetPosition].filter((p): p is Position => p !== null) : [];
    // What asked for this framing: a located event or a cue. Recording and the
    // reel never change the interactive follow state.
    const seedKey = cinematic || exportFrame ? null : anchors.length ? event : moment.focusPlayers?.length || moment.focusPoints?.length ? moment.focusPlayers ?? moment.focusPoints : null;
    let resetNow = false;
    if ((moment.viewReset ?? 0) !== cam.viewReset) {
      // Reset camera: forget the framing and do not re-adopt the same event or
      // cue until a different one is selected or played.
      cam.viewReset = moment.viewReset ?? 0;
      resetNow = true;
      follow.current = null; cam.lastFocus = null; cam.lastPoints = []; cam.seed = null; cam.suppress = seedKey; cam.orbitEasing = true;
    }
    if ((moment.viewKey ?? 0) !== cam.viewKey) {
      // Pan and zoom were just reset by the caller: continue from the camera the
      // user was looking at instead of jumping by the old offset.
      cam.viewKey = moment.viewKey ?? 0;
      // A new selection (not the reset itself) may re-frame a dismissed event or cue.
      if (!resetNow) cam.suppress = null;
      if (lastFinal.current) view.current = { center: [...lastFinal.current.center], height: lastFinal.current.height };
    }
    const dismissed = seedKey !== null && seedKey === cam.suppress;
    if (seedKey !== null && !dismissed && seedKey !== cam.seed) {
      cam.seed = seedKey; cam.suppress = null;
      follow.current = anchors.length
        ? { players: [event!.actor, event!.target].filter((n): n is string => Boolean(n)), points: anchors, at: event!.time }
        : { players: moment.focusPlayers ?? [], points: moment.focusPoints ?? [], at: time };
    }
    const poses = recapPoses(model, time, event);
    // Frame the event anchors; otherwise the held players' live poses (so
    // playing on after a kill tracks the survivor) together with the seeded
    // anchors while they are recent (a death anchor stays in frame at the
    // death), else the seeded points alone.
    const held = follow.current;
    const framing = !cinematic && !overview;
    const useAnchors = framing && anchors.length > 0 && !dismissed;
    const live = framing && !useAnchors && held ? poses.filter(p => held.players.includes(p.player.name)).map(p => p.point) : [];
    const recent = held && held.at !== null && time !== null && Math.abs(time - held.at) <= 2;
    let targetPoints: Vec3[] = !framing ? [] : useAnchors ? anchors : held ? [...live, ...(recent || (!live.length && !cam.lastFocus) ? held.points : [])] : [];
    // An explicit floor only frames what that floor shows.
    if (selectedFloor) targetPoints = targetPoints.filter(p => recapFloor(p as Position, floors) === selectedFloor);
    const emphasis = new Set(useAnchors || live.length ? held?.players ?? [] : []);
    const featuredPose = cinematic ? poses.find(p => p.player.name === cinematic.featured) : null;
    const opposingPose = cinematic?.opponent ? poses.find(p => p.player.name === cinematic.opponent) : null;
    const subject = cinematic && !overview ? cinematicSubject(event, cinematic.featured, poses) : null;
    const move = cinematicMove(subject && cinematic ? cinematic.progress : 0);
    const aspect = Math.max(0.5, width / Math.max(1, height));
    const { to, scratch } = points;
    const wideHeight = (mapInfo.span + mapInfo.size.z * 0.6) * Math.max(0.88, 1.28 / aspect);
    let worldHeight = wideHeight;
    const wideDistance = Math.min(650, Math.max(150, mapInfo.span * 1.5));
    let renderCamera: THREE.Camera = camera;
    let focused = focusFrame(targetPoints, aspect, wideHeight);
    // Through a tracking gap (or a floor with none of the followed players)
    // keep the last framed shot instead of falling back to the map.
    // Floor fades keep the held shot's floors too, so upper levels don't return in a gap.
    let floorPoints = targetPoints;
    if (focused) { cam.lastFocus = { center: [...focused.center], height: focused.height }; cam.lastPoints = targetPoints; }
    else if (framing && held && cam.lastFocus) {
      focused = { center: [...cam.lastFocus.center], height: cam.lastFocus.height };
      floorPoints = cam.lastPoints;
    }
    const zoom = moment.zoom ?? 1;
    const pivot = !cinematic ? moment.pivot ?? null : null;
    if (!pivot) manualPivot.current = null;
    else if (manualPivot.current?.point !== pivot && lastFinal.current) {
      // Store the current look-target offset in camera coordinates. Reapplying
      // it at the new pivot preserves the shot until the next orbit input.
      const offset = new THREE.Vector3().fromArray(lastFinal.current.center).sub(points.scratch.fromArray(pivot));
      offset.applyQuaternion(camera.quaternion.clone().invert());
      manualPivot.current = { point: pivot, offset, height: lastFinal.current.height * zoom, pan: moment.pan ?? [0, 0], zoom };
    }
    const target: CameraView = focused ?? { center: [mapInfo.center.x, mapInfo.center.y, mapInfo.center.z], height: wideHeight };
    if (selectedFloor) {
      const band = floors.find(f => f.name === selectedFloor);
      const sheet = map?.floors.find(f => f.name === selectedFloor);
      if (band || sheet) target.center[2] = sheet?.zBase ?? (band!.zMin + band!.zMax) / 2;
    }
    target.center[2] += 0.8;
    let settled = true;
    // Reduced-motion nav actions snap this step instead of easing.
    const instant = !cinematic && Boolean(moment.instant);
    if (cinematic) {
      // The reel camera is scripted; the next manual frame starts from its target.
      view.current = null;
      lastFinal.current = null;
      to.copy(mapInfo.center);
      to.z += 0.8;
    } else if (manualPivot.current) {
      to.fromArray(manualPivot.current.point);
      worldHeight = manualPivot.current.height;
    } else {
      const next = exportFrame || instant ? { view: target, settled: true } : stepView(view.current, target, dt);
      view.current = next.view;
      settled = next.settled;
      to.fromArray(next.view.center);
      worldHeight = next.view.height;
    }
    const goal = focused ? focusAmount(worldHeight, wideHeight, focused.height) : focusAmount(worldHeight, wideHeight, MIN_FOCUS_HEIGHT);
    const ease = dt > 0 ? 1 - Math.exp(-Math.min(0.1, dt) / 0.22) : 1;
    cam.amount = cinematic ? 0 : cam.amount + (goal - cam.amount) * ease;
    if (Math.abs(goal - cam.amount) < 0.002) cam.amount = goal; else settled = false;
    const amount = cam.amount;
    if (cinematic) {
      const shot = points.camera;
      const wideFov = 2 * Math.atan(worldHeight / (2 * wideDistance));
      const fov = THREE.MathUtils.lerp(wideFov, THREE.MathUtils.degToRad(37), move.close);
      const subjectOpponent = cinematic.opponent === subject?.name ? cinematic.featured : cinematic.opponent;
      const opponent = poses.find(p => p.player.name === subjectOpponent);
      const separation = subject && opponent ? Math.hypot(opponent.point[0] - subject.point[0], opponent.point[1] - subject.point[1], opponent.point[2] - subject.point[2]) : 0;
      if (subject) {
        scratch.set(subject.point[0], subject.point[1], subject.point[2] + 0.92);
        if (opponent) scratch.lerp(points.bounds.min.set(opponent.point[0], opponent.point[1], opponent.point[2] + 0.92), 0.42);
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
    } else {
      worldHeight /= zoom;
      camera.left = -worldHeight * aspect / 2;
      camera.right = -camera.left;
      camera.top = worldHeight / 2;
      camera.bottom = -camera.top;
      // Drag-orbit is immediate; Reset camera eases the yaw back.
      const goalOrbit = moment.orbit ?? 0;
      // A drag after Reset takes over immediately.
      if (cam.orbitEasing && !resetNow && goalOrbit !== cam.orbitGoal) cam.orbitEasing = false;
      cam.orbitGoal = goalOrbit;
      if (cam.orbitEasing && dt > 0 && !instant) {
        cam.orbit += (goalOrbit - cam.orbit) * (1 - Math.exp(-Math.min(0.1, dt) / 0.25));
        if (Math.abs(goalOrbit - cam.orbit) < 0.001) { cam.orbit = goalOrbit; cam.orbitEasing = false; } else settled = false;
      } else { cam.orbit = goalOrbit; cam.orbitEasing = false; }
      const angle = overviewYaw + cam.orbit;
      // Manual tilt adjusts the elevation above the floor; the reel camera
      // above is scripted and never reads this offset.
      const pitch = clampElevation((overviewPitch + (moment.tilt ?? 0)) * RAD2DEG) * DEG2RAD;
      const rightX = -Math.sin(angle), rightY = Math.cos(angle);
      const [panX, panY] = moment.pan ?? [0, 0];
      const [basePanX, basePanY] = manualPivot.current?.pan ?? [0, 0];
      const zoomRatio = manualPivot.current ? zoom / manualPivot.current.zoom : 1;
      const panDeltaX = panX - basePanX * zoomRatio, panDeltaY = panY - basePanY * zoomRatio;
      const m = worldHeight / Math.max(1, height);
      // Translate along the camera's screen axes instead of the floor plane,
      // so drag and cursor-anchored zoom remain exact at an oblique angle.
      const upZ = Math.cos(pitch), upXY = -Math.sin(pitch);
      to.x += (-rightX * panDeltaX + Math.cos(angle) * upXY * panDeltaY) * m;
      to.y += (-rightY * panDeltaX + Math.sin(angle) * upXY * panDeltaY) * m;
      to.z += upZ * panDeltaY * m;
      camera.position.set(Math.cos(angle) * Math.cos(pitch), Math.sin(angle) * Math.cos(pitch), Math.sin(pitch)).multiplyScalar(wideDistance).add(to);
      camera.lookAt(to);
      if (manualPivot.current) {
        scratch.copy(manualPivot.current.offset).applyQuaternion(camera.quaternion);
        camera.position.add(scratch);
        to.add(scratch);
      }
      camera.updateProjectionMatrix();
      lastFinal.current = { center: [to.x, to.y, to.z], height: worldHeight };
    }

    if (map && geometry.current) {
      const relevant = floorMode === 'auto' && focused ? new Set(floorPoints.map(p => recapFloor(p as Position, floors)).filter(Boolean)) : null;
      const top = relevant?.size ? Math.max(...map.floors.filter(f => relevant.has(f.name)).map(f => f.zBase)) : Infinity;
      const activePoint = cinematic?.pov?.point ?? subject?.point;
      const activeName = activePoint ? recapFloor(activePoint, floors) : null;
      const active = activeName ? map.floors.find(f => f.name === activeName) : null;
      geometry.current.children.forEach((floor, i) => {
        const upper = active && map.floors[i].zBase > active.zBase;
        const goalFade = (upper ? 1 - move.cutaway : 1) * (map.floors[i].zBase > top ? 1 - amount : 1);
        // Ease each floor so a player changing floors does not pop a level in or out.
        const previous = cam.fades[i] ?? goalFade;
        let fade = cinematic || exportFrame || instant ? goalFade : previous + (goalFade - previous) * ease;
        if (Math.abs(goalFade - fade) < 0.002) fade = goalFade; else settled = false;
        cam.fades[i] = fade;
        floor.visible = selectedFloor ? map.floors[i].name === selectedFloor : fade > 0.001;
        styleFloor(floor, fade, selectedFloor === map.floors[i].name || activeName === map.floors[i].name || (amount >= 0.98 && Boolean(relevant?.has(map.floors[i].name))), !cinematic, floorMaterials);
      });
    } else if (geometry.current) {
      const band = floors.find(f => f.name === selectedFloor);
      geometry.current.children.forEach(grid => { grid.visible = !selectedFloor || Boolean(band && Math.abs(grid.position.z - (band.zMin - 0.025)) < 1e-6); });
    }
    if (rim.current) rim.current.visible = Boolean(cinematic);
    bearing.visible = Boolean(featuredPose && opposingPose && move.close > 0.65);
    if (featuredPose && opposingPose && bearing.visible) {
      const points = bearing.geometry.getAttribute('position');
      points.setXYZ(0, featuredPose.point[0], featuredPose.point[1], featuredPose.point[2] + 0.24);
      points.setXYZ(1, opposingPose.point[0], opposingPose.point[1], opposingPose.point[2] + 0.24);
      points.needsUpdate = true;
      bearing.computeLineDistances();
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
      // Event anchors replace track positions, but can keep the observed heading at that time.
      const eventHeading = cinematic && pose.result && time !== null ? sampleAt(pose.player.track, time, []) : null;
      const heading = pose.heading ?? (eventHeading?.headingSource === 'observed' ? eventHeading.heading : null);
      token.group.visible = true;
      token.group.position.set(pose.point[0], pose.point[1], pose.point[2] + (cinematic ? 0.025 : padding));
      token.group.scale.setScalar(cinematic ? 1 : radius * (emphasized ? 1 + 0.25 * amount : 1));
      token.group.rotation.z = (heading ?? 0) * Math.PI / 180;
      token.marker.visible = !cinematic;
      token.figure.visible = Boolean(cinematic && cinematic.pov?.name !== pose.player.name);
      token.figure.rotation.x = pose.result === 'victim' ? Math.PI / 2 : 0;
      token.figure.position.z = pose.result === 'victim' ? 0.39 : 0;
      token.highlight.visible = Boolean(cinematic && hero);
      token.victim.visible = pose.result === 'victim';
      token.body.visible = !token.victim.visible;
      token.heading.visible = token.body.visible && pose.heading !== null;
      const chapterPlayer = cinematic && (pose.player.name === cinematic.featured || pose.player.name === cinematic.opponent);
      token.look.visible = Boolean(cinematic && !cinematic.pov && heading !== null && pose.result !== 'victim' && (hero || emphasized || chapterPlayer));
      const label = recapLabelPolicy({
        cinematic: Boolean(cinematic), povSelf: cinematic?.pov?.name === pose.player.name,
        heroOrChapter: Boolean(hero || chapterPlayer),
      });
      token.label.material.opacity = label.opacity;
      token.label.visible = label.visible;
      if (cinematic) {
        token.label.position.set(0, 0, 2.14);
        token.label.scale.set(3.4, 0.71, 1);
      }
      if (!cinematic) labels.push({ token, priority: pose.result ? 2 : emphasized ? 1 : 0 });
      token.material.opacity = anchors.length && !emphasized ? 1 - 0.54 * amount : 1;
    }
    if (labels.length) {
      // Pack labels in screen space, with event participants getting the spot
      // nearest their marker. Camera-relative offsets do not alter track poses.
      camera.updateMatrixWorld();
      const { anchor, right, up } = labelScratch;
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const mx = (camera.right - camera.left) / width, my = worldHeight / height;
      const boxW = 122, boxH = 23;
      const occupied: { x: number; y: number; w: number }[] = [];
      labels.sort((a, b) => b.priority - a.priority);
      for (const { token } of labels) {
        token.group.updateMatrixWorld(true);
        anchor.setFromMatrixPosition(token.group.matrixWorld).project(camera);
        const x = (anchor.x + 1) * width / 2, y = (1 - anchor.y) * height / 2;
        if (x < 0 || x > width || y < 0 || y > height || width < boxW || height < boxH) { token.label.visible = false; continue; }
        const w = token.labelWidth;
        const px = THREE.MathUtils.clamp(x, w / 2, width - w / 2);
        const baseY = THREE.MathUtils.clamp(y - 22, boxH / 2, height - boxH / 2);
        let py: number | undefined;
        for (let i = 0; i <= 2 * Math.ceil(height / boxH); i++) {
          const offset = (i === 0 ? 0 : (i % 2 ? -1 : 1) * Math.ceil(i / 2) * boxH);
          const trial = baseY + offset;
          if (trial < boxH / 2 || trial > height - boxH / 2) continue;
          if (occupied.every(o => Math.abs(o.y - trial) >= boxH || Math.abs(o.x - px) >= (o.w + w) / 2 + 3)) { py = trial; break; }
        }
        if (py === undefined) { token.label.visible = false; continue; }
        occupied.push({ x: px, y: py, w });
        const scale = token.group.scale.x;
        token.label.position.copy(anchor.setFromMatrixPosition(token.group.matrixWorld)
          .addScaledVector(right, (px - x) * mx).addScaledVector(up, (y - py) * my));
        token.group.worldToLocal(token.label.position);
        token.label.scale.set(boxW * mx / scale, 25 * my / scale, 1);
      }
    }
    root.gl.render(root.scene, renderCamera);
    // Keep drawing until the eased camera and fades come to rest.
    cam.moving = !settled && !exportFrame;
    // paint() drives frames with a manual advance(), which would consume an
    // invalidate() queued from inside it; schedule the next step ourselves.
    if (cam.moving && !pendingFrame.current) pendingFrame.current = requestAnimationFrame(() => {
      pendingFrame.current = 0;
      state().advance(performance.now() / 1000, false);
    });
  }, 1);

  return <>
    <primitive object={bearing} />
    <color attach="background" args={['#0a1322']} />
    <hemisphereLight args={['#cdeaff', '#29485c', 2.3]} />
    <directionalLight position={[-70, -35, 100]} intensity={2.6} color="#dae9ff" />
    <directionalLight ref={rim} visible={false} position={[28, 52, 36]} intensity={0.9} color="#fac9a2" />
    <gridHelper args={[mapInfo.span * 2.1, divisions, '#3c556d', '#213448']} rotation={[Math.PI / 2, 0, 0]}
      position={[mapInfo.center.x, mapInfo.center.y, mapInfo.ground]} />
    <group onDoubleClick={onPivot ? (event: ThreeEvent<MouseEvent>) => {
      const hit = visibleRecapHit(event.intersections, geometry.current);
      if (!hit) return;
      event.stopPropagation();
      onPivot([hit.point.x, hit.point.y, hit.point.z]);
    } : undefined}>
      {map ? <MapModel map={map} floorStates={floorStates} geometryRef={geometry} cutaway={false} showInterior={showInterior} />
        : <group ref={geometry}>{[...new Set(levels)].filter(z => z > mapInfo.ground + 0.4).map(z =>
          <gridHelper key={z} args={[mapInfo.span * 1.06, Math.max(8, Math.round(divisions / 2)), '#354b62', '#23374d']}
            rotation={[Math.PI / 2, 0, 0]} position={[mapInfo.center.x, mapInfo.center.y, z]} />)}</group>}
    </group>
    {model.players.map(player => <Token key={player.name} player={player} tokens={tokens} rig={rig} />)}
  </>;
}

interface TokenParts {
  group: THREE.Group;
  marker: THREE.Group;
  figure: THREE.Group;
  highlight: THREE.Group;
  body: THREE.Mesh;
  victim: THREE.Group;
  heading: THREE.Mesh;
  look: THREE.Group;
  label: THREE.Sprite;
  labelWidth: number;
  material: THREE.MeshBasicMaterial;
}

// One shared ~1.8 m rig, three material groups. Local +X faces the observed heading.
function makeRig() {
  const box = (x: number, y: number, z: number, w: number, d: number, h: number) =>
    new THREE.BoxGeometry(w, d, h).translate(x, y, z);
  const limb = (start: Position, end: Position, width: number, taper: number) => {
    const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
    const direction = b.sub(a);
    const geometry = new THREE.CylinderGeometry(taper, width, direction.length(), 8);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()));
    geometry.translate(...a.addScaledVector(direction, 0.5).toArray());
    return geometry;
  };
  const merge = (parts: THREE.BufferGeometry[]) => {
    const mesh = mergeGeometries(parts)!;
    parts.forEach(part => part.dispose());
    return mesh;
  };
  const uniform: THREE.BufferGeometry[] = [box(0, 0, 0.91, 0.28, 0.43, 0.24), box(0, 0, 1.2, 0.28, 0.49, 0.46)];
  const armor = [box(0.13, 0, 1.24, 0.14, 0.44, 0.41), box(-0.18, 0, 1.23, 0.18, 0.38, 0.39),
    new THREE.SphereGeometry(0.16, 16, 10).scale(1.06, 1.02, 0.96).translate(0.01, 0, 1.64)];
  const trim = [box(0.145, 0, 1.63, 0.065, 0.23, 0.055), box(0.207, 0, 1.26, 0.02, 0.18, 0.065)];
  for (const side of [-1, 1]) {
    const y = 0.15 * side;
    uniform.push(limb([0, y, 0.86], [-0.03, y, 0.5], 0.12, 0.099), limb([-0.03, y, 0.5], [0, y, 0.14], 0.103, 0.078),
      limb([0, side * 0.26, 1.36], [0.025, side * 0.32, 1.09], 0.094, 0.077),
      limb([0.025, side * 0.32, 1.09], [0.15, side * 0.31, 0.9], 0.083, 0.063),
      box(0.052, y, 0.085, 0.28, 0.185, 0.17));
    armor.push(box(0.028, y, 0.49, 0.14, 0.18, 0.14),
      new THREE.SphereGeometry(0.11, 12, 8).scale(1.1, 0.85, 1).translate(0, side * 0.275, 1.37));
    trim.push(box(-0.064, side * 0.203, 1.41, 0.23, 0.038, 0.053));
  }
  return [merge(uniform), merge(armor), merge(trim)] as const;
}

function Token({ player, tokens, rig }: { player: RecapPlayer; tokens: RefObject<Map<string, TokenParts>>; rig: ReturnType<typeof makeRig> }) {
  const group = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Group>(null);
  const figure = useRef<THREE.Group>(null);
  const highlight = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const victim = useRef<THREE.Group>(null);
  const heading = useRef<THREE.Mesh>(null);
  const look = useRef<THREE.Group>(null);
  const label = useRef<THREE.Sprite>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const color = recapColor(player.team);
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
    if (!group.current || !marker.current || !figure.current || !highlight.current || !body.current || !victim.current || !heading.current || !look.current || !label.current || !material.current) return;
    const map = tokens.current;
    map?.set(player.name, { group: group.current, marker: marker.current, figure: figure.current, highlight: highlight.current,
      body: body.current, victim: victim.current, heading: heading.current, look: look.current, label: label.current, labelWidth, material: material.current });
    return () => { map?.delete(player.name); };
  }, [player.name, labelWidth, tokens]);

  return <group ref={group} visible={false}>
    <group ref={look} visible={false} position={[0.2, 0, 1.52]}>
      {Array.from({ length: 6 }, (_, i) => <mesh key={i} position={[0.35 + i * 0.43, 0, 0]} renderOrder={8}>
        <boxGeometry args={[0.24, 0.042, 0.042]} />
        <meshBasicMaterial color={color} transparent opacity={0.95 - i * 0.09} depthWrite={false} toneMapped={false} />
      </mesh>)}
      <mesh position={[2.85, 0, 0]} rotation={[0, 0, -Math.PI / 2]} renderOrder={8}>
        <coneGeometry args={[0.085, 0.23, 8]} />
        <meshBasicMaterial color={color} transparent opacity={0.63} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
    <group ref={marker}>
      <mesh ref={body} position={[0, 0, 0.64]} rotation={[Math.PI / 2, 0, 0]} renderOrder={10}>
        <capsuleGeometry args={[0.36, 0.55, 5, 12]} />
        <meshBasicMaterial ref={material} color={color} toneMapped={false} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <mesh ref={heading} rotation={[0, 0, -Math.PI / 2]} position={[0.92, 0, 0.23]} renderOrder={10}>
        <coneGeometry args={[0.25, 0.64, 3]} />
        <meshBasicMaterial color={color} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.07]} renderOrder={9}>
        <ringGeometry args={[0.73, 0.86, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.66} depthTest={false} depthWrite={false} />
      </mesh>
      <group ref={victim}>
        {[Math.PI / 4, -Math.PI / 4].map(angle => <mesh key={angle} rotation={[0, 0, angle]} position={[0, 0, 0.06]} renderOrder={10}>
          <boxGeometry args={[1.3, 0.23, 0.16]} />
          <meshBasicMaterial color={color} depthTest={false} depthWrite={false} toneMapped={false} />
        </mesh>)}
      </group>
    </group>
    <group ref={figure} visible={false}>
      <mesh geometry={rig[0]}><meshStandardMaterial color="#273341" roughness={0.89} metalness={0.18} /></mesh>
      <mesh geometry={rig[1]}><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.16} roughness={0.53} metalness={0.36} /></mesh>
      <mesh geometry={rig[2]}><meshStandardMaterial color="#dfeef8" roughness={0.29} metalness={0.5} /></mesh>
    </group>
    <group ref={highlight} visible={false} position={[0, 0, 0.017]}>
      <mesh><circleGeometry args={[0.55, 40]} /><meshBasicMaterial color={color} transparent opacity={0.17} depthWrite={false} /></mesh>
      <mesh><ringGeometry args={[0.53, 0.56, 40]} /><meshBasicMaterial color={color} transparent opacity={0.68} depthWrite={false} /></mesh>
    </group>
    <sprite ref={label} position={[0, 0, 2.62]} scale={[7.5, 1.56, 1]} renderOrder={11}>
      <spriteMaterial map={texture} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  </group>;
}
