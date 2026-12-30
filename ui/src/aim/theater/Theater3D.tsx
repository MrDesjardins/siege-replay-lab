import { figureArmor, projectedFigureDetail } from '../../three/quality/figure';
import type { RenderQuality } from './quality/quality';
import { useDetailedScene, type DetailedState } from './quality/useDetailedScene';
import { DetailedStage } from './quality/DetailedStage';
import { SceneLighting, VOID } from './quality/lighting/SceneLighting';
import { capabilityOf, type Capability } from './quality/lighting/capability';
import { Occlusion } from './quality/lighting/Occlusion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Billboard, CameraControls, Html, Line } from '@react-three/drei';
import CameraControlsImpl from 'camera-controls';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { Activity3D } from '../../three/Activity3D';
import { registeredReplayBands } from '../../lib/replayFloorPlan';
import type { replayActivity, Effect } from '../../lib/replayActivity';
import { CameraNavPad, type CameraNavActions } from '../../components/CameraNavPad';
import { OperatorIcon } from '../../components/OperatorIcon';
import { HealthBar } from '../../components/HealthBar';
import { healthAt, type HealthTrack } from '../../lib/health';
import { bodyHeading, STANCE_ANCHOR_HEIGHT, stanceAt, stanceText } from '../../lib/stance';
import { createHumanoidFigure, humanoidHitBounds, renderStance } from '../../three/humanoid';
import { orbitAboutPivot, wheelZoomScale, zoomAboutPivot, type Vec3 } from '../../three/cursorPivot';
import { applyOrbitState, orbitState } from '../../three/cameraOrbit';
import { clampElevation, compassAngleDeg, DEG2RAD, MAX_ELEVATION_DEG, orbitDragDelta, TILT_STEP_DEG, ROTATE_STEP_DEG, ZOOM_STEP } from '../../lib/cameraNav';
import type { EngagementActor, EngagementDetail, Map3D, PlayableEngagement } from '../types';
import { actionFloorStates, blueprintStairs, visualFootZ } from './mapSurfaces';
import { useClock, type PlaybackClock } from './clock';
import type { Opening } from '../../roundRecap/destruction';
import type { EventContext } from './events';
import { FloorGrids, builtBounds, MapModel, mapBounds, type FloorState } from './MapModel';
import {
  EYE_HEIGHT,
  bearing,
  deathTime,
  deathPose,
  floorAt,
  floorIndexAt,
  gapThreshold,
  hasPosition,
  headingRayStyle,
  sampleLivePose,
  encounterActorFloor,
} from './sample';
import { activeFloor, type FloorMode } from './view';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

export type CameraPreset = 'orbit' | 'overhead' | 'pov' | 'enemy' | 'chase';

export interface TheaterProps {
  activity?: { signals: ReturnType<typeof replayActivity>; effects: Effect[] };
  openings?: Opening[];
  detail: PlayableEngagement;
  map: Map3D | null;
  clock: PlaybackClock;
  preset: CameraPreset;
  renderQuality?: RenderQuality;
  showRoomLabels?: boolean;
  /** Hides guides, badges, labels and markers; players, the building and timed cuts stay. */
  cleanView?: boolean;
  onDetailedCoverage?: (state: DetailedState) => void;
  presetNonce: number;
  activityFocus?: { point: [number, number, number]; nonce: number } | null;
  onActivityFocused?: () => void;
  floorMode: FloorMode;
  isolateFloor: boolean;
  showOthers: boolean;
  showInterior: boolean;
  selected: string | null;
  eventAt: (t: number) => EventContext | null;
  onSelect: (actor: EngagementActor) => void;
  onDeselect: () => void;
  onPreset: (preset: CameraPreset) => void;
  onReady?: () => void;
  /** Decoded round site used to gate printed Nighthaven objective glyphs. */
  site?: string | null;
}

const COLORS = {
  player: new THREE.Color('#4cc9f0'),
  enemy: new THREE.Color('#ff7a45'),
  teammate: new THREE.Color('#3d7f99'),
  opponent: new THREE.Color('#99573d'),
  bg: new THREE.Color('#070a0f'),
};
const GLOW = {
  kill: new THREE.Color('#ff3b3b').multiplyScalar(2.6),
  gap: new THREE.Color('#ffb02e').multiplyScalar(2),
};

type MapDisplay = { floorStates: FloorState[]; isolated: number | null; geometry: RefObject<THREE.Group> };
const IDENTITY_HEIGHT = 1.82;

export function usableMap(map: Map3D | null): map is Map3D {
  return Boolean(map && (map.registration.status === 'fitted' || map.registration.status === 'approximate') && map.floors.length > 0);
}

export default function Theater3D(props: TheaterProps) {
  const { detail, map, preset } = props;
  const { clock, openings } = props;
  const timeline = useMemo(() => openings && ({
    changes: openings, frame: { current: { get time() { return clock.t; } } },
  }), [clock, openings]);
  const mapGeometry = useRef<THREE.Group>(null);
  const controls = useRef<CameraControls>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [refit, setRefit] = useState(0);
  const [pivot, setPivot] = useState<{ point: [number, number, number]; nonce: number } | null>(null);
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const compassDirection = useMemo(() => new THREE.Vector3(), []);
  const showNav = preset === 'orbit' || preset === 'overhead';
  const player = detail.actors.find((a) => a.role === 'player');
  const enemy = detail.actors.find((a) => a.role === 'enemy');

  // Shared nav-pad commands operate on the orbit offset around the pivot, so
  // rotate/tilt/zoom/north-up keep the camera at the same distance and target.
  const navActions = useRef<CameraNavActions | null>(null);
  const navigate = (change: (state: ReturnType<typeof orbitState>) => Partial<ReturnType<typeof orbitState>>) => {
    const control = controls.current;
    if (!control) return;
    const state = orbitState(control);
    void applyOrbitState(control, { ...state, ...change(state) }, !reducedMotion.matches);
  };
  navActions.current = {
    rotateLeft: () => navigate((state) => ({ azimuth: state.azimuth - ROTATE_STEP_DEG * DEG2RAD })),
    rotateRight: () => navigate((state) => ({ azimuth: state.azimuth + ROTATE_STEP_DEG * DEG2RAD })),
    tiltUp: () => navigate((state) => ({ elevation: clampElevation(state.elevation + TILT_STEP_DEG, 1, MAX_ELEVATION_DEG) })),
    tiltDown: () => navigate((state) => ({ elevation: clampElevation(state.elevation - TILT_STEP_DEG, 1, MAX_ELEVATION_DEG) })),
    zoomIn: () => navigate((state) => ({ radius: Math.max(3.5, state.radius / ZOOM_STEP) })),
    zoomOut: () => navigate((state) => ({ radius: Math.min(400, state.radius * ZOOM_STEP) })),
    topView: () => props.onPreset('overhead'),
    fitView: () => setRefit((n) => n + 1),
    northUp: () => navigate(() => ({ azimuth: -Math.PI / 2 })),
  };
  const getCompassAngle = useMemo(() => () => {
    const camera = cameraRef.current;
    if (!camera) return 0;
    const direction = camera.getWorldDirection(compassDirection);
    return compassAngleDeg([direction.x, direction.y]);
  }, [compassDirection]);

  const doubleClickPoint = (event: ThreeEvent<MouseEvent>) => {
    if (preset !== 'orbit' && preset !== 'overhead') return;
    // R3F otherwise delivers the same click to the ground plane behind the map.
    event.stopPropagation();
    const point: [number, number, number] = [event.point.x, event.point.y, event.point.z];
    setPivot((prev) => ({ point, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const bounds = useMemo(() => {
    // Frame the building and everyone in this engagement, not the sheet's margin.
    const built = usableMap(map) ? builtBounds(map) : null;
    const xs: number[] = built ? [built[0], built[2]] : [];
    const ys: number[] = built ? [built[1], built[3]] : [];
    detail.actors.forEach((a) => a.track.forEach((s) => { if (hasPosition(s)) { xs.push(s[1]); ys.push(s[2]); } }));
    if (built) return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
    const sheet = usableMap(map) ? mapBounds(map) : null;
    if (sheet) return sheet;
    return xs.length ? [Math.min(...xs) - 10, Math.min(...ys) - 10, Math.max(...xs) + 10, Math.max(...ys) + 10] as const : [-10, -10, 10, 10] as const;
  }, [map, detail]);

  // Auto keeps both fighters' floors available independently of the camera preset.
  const [autoFloors, setAutoFloors] = useState<{ indices: number[]; preferred: number | null }>({ indices: [], preferred: null });
  useEffect(() => {
    if (!usableMap(map)) return undefined;
    const fighters = (props.preset === 'enemy' ? [enemy, player] : [player, enemy])
      .filter((a): a is EngagementActor => Boolean(a));
    const update = () => {
      const floors = fighters.map(actor => encounterActorFloor(detail, actor, map, props.clock.t).floor);
      const eventFloors = props.eventAt(props.clock.t)?.ghosts.map((ghost) => ghost.floor) ?? [];
      const next = [...floors, ...eventFloors].filter((i): i is number => i !== null);
      const indices = [...new Set(next)].sort((x, y) => x - y);
      const preferred = next[0] ?? null;
      setAutoFloors((prev) => prev.preferred === preferred && prev.indices.join() === indices.join()
        ? prev : { indices, preferred });
    };
    update();
    return props.clock.subscribe(update);
  }, [map, detail, player, enemy, props.preset, props.clock, props.eventAt]);

  const isolated = usableMap(map)
    ? typeof props.floorMode === 'number' ? props.floorMode
      : props.isolateFloor ? activeFloor(props.floorMode, autoFloors.preferred, null, []) : null
    : null;
  const floorStates = useMemo(() => actionFloorStates(usableMap(map) ? map.floors.length : 0,
    isolated ?? props.floorMode, autoFloors.indices), [map, isolated, props.floorMode, autoFloors]);

  const levels = useMemo(() => {
    const bins = new Map<number, number>();
    detail.actors.forEach((a) => a.track.forEach((s) => {
      if (!hasPosition(s)) return;
      const z = Math.round(s[3] * 2) / 2;
      bins.set(z, (bins.get(z) ?? 0) + 1);
    }));
    return [...bins.entries()].filter(([, n]) => n >= 3).map(([z]) => z).sort((a, b) => a - b)
      .filter((z, i, arr) => i === 0 || z - arr[i - 1] > 1.5);
  }, [detail]);

  const cx = (bounds[0] + bounds[2]) / 2;
  const cy = (bounds[1] + bounds[3]) / 2;
  const span = Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  // Floor slabs can be 0.16 m thick. Keep the opaque background below them,
  // even when the map's exterior datum is above a playable basement.
  const groundZ = usableMap(map) ? Math.min(map.outside?.zBase ?? Infinity, Math.min(...map.floors.map((f) => f.zBase)) - 0.4)
    : (levels[0] ?? 0) - 0.05;
  const seeThrough = useMemo(() => isolated !== null ? [] : props.floorMode === 'all'
    ? floorStates.slice(1).map((_, i) => i + 1)
    : props.floorMode === 'auto' ? autoFloors.indices.slice(1) : [],
  [isolated, props.floorMode, floorStates.length, autoFloors]);
  const [gpu, setGpu] = useState<(Capability & { webgl: THREE.WebGLRenderer }) | null>(null);
  // Lights, slab, walls and stairs of a floor switch in one render; furnishings may follow.
  const detailed = useDetailedScene(usableMap(map) ? map : null, props.renderQuality, props.showInterior ?? true, gpu?.webgl,
    floorStates, seeThrough, isolated);
  const dressed = detailed.scene?.index ?? -1;
  // A dressed floor keeps its own lighting with other floors drawn quietly over it.
  const detailedLighting = Boolean(detailed.scene);
  // The canvas keeps its last frame while the rig's shaders compile.
  const [compiled, setCompiled] = useState(false);
  if (compiled && !detailedLighting) setCompiled(false);
  const hold = detailedLighting && !compiled;
  const coverage = hold && detailed.coverage !== 'unavailable' ? 'loading' : detailed.coverage;
  const partial = Boolean(detailed.partial) && !hold;
  const { onDetailedCoverage } = props;
  useLayoutEffect(() => { onDetailedCoverage?.({ coverage, floor: detailed.floor, partial }); },
    [coverage, partial, detailed.floor, onDetailedCoverage]);
  const cutaway = props.preset === 'pov' || props.preset === 'enemy' || props.preset === 'chase';
  const sceneRig = useMemo(() => {
    const floor = dressed >= 0 ? map?.floors[dressed] : null;
    if (!floor?.footprint.length) return null;
    const xs = floor.footprint.map(p => p[0]), ys = floor.footprint.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: floor.zBase, span: Math.hypot(x1 - x0, y1 - y0) / 1.3 };
  }, [map, dressed]);

  return (
    <>
      <Canvas
        dpr={[1, 1.5]}
        frameloop={hold ? 'never' : 'demand'}
        shadows={detailedLighting ? { type: THREE.PCFShadowMap } : false}
        gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
        camera={{ position: [cx - 30, cy - 40, 40], up: [0, 0, 1], fov: 45, near: 0.025, far: 800 }}
        onCreated={({ gl }) => {
          gl.setClearColor(COLORS.bg);
          setGpu({ ...capabilityOf(gl.getContext()), webgl: gl });
          window.setTimeout(() => props.onReady?.(), 400);
        }}
        onPointerMissed={props.onDeselect}
      >
        <color key={String(detailedLighting)} attach="background" args={[detailedLighting ? VOID : '#070a0f']} />
        {!detailedLighting && <SkyDome radius={span * 4} center={[cx, cy, groundZ]} />}
        {detailedLighting && sceneRig ? <SceneLighting {...sceneRig} shadowSize={gpu?.shadowSize ?? 1024} /> : <>
        <fog attach="fog" args={['#121e2b', 18, Math.max(110, span * 1.15)]} />
        <hemisphereLight args={['#b8d4ff', '#344759', 1.65]} />
        <directionalLight position={[cx - 18, cy - 25, 36]} color="#effaff" intensity={2.4} />
        <directionalLight position={[cx + 15, cy + 10, 19]} color="#f7caa8" intensity={0.75} />
        </>}

        <mesh position={[cx, cy, groundZ - 0.02]} onDoubleClick={doubleClickPoint}>
          <planeGeometry args={[span * 6, span * 6]} />
          {detailedLighting ? <meshBasicMaterial key="void" color={VOID} toneMapped={false} />
            : <meshStandardMaterial key="ground" color="#101925" roughness={1} />}
        </mesh>
        <gridHelper args={[span * 4, Math.round(span), '#293b50', '#192736']} rotation={[Math.PI / 2, 0, 0]}
          position={[cx, cy, groundZ]} visible={!detailedLighting} />

        {usableMap(map) ? (
          <group onDoubleClick={doubleClickPoint}>
            <MapModel map={map} timeline={timeline} floorStates={floorStates} cutaway={cutaway} geometryRef={mapGeometry} showInterior={props.showInterior}
              site={props.site ?? null} detailed={detailed.scene} showRoomLabels={props.showRoomLabels}
              seeThroughFloors={seeThrough} lit={detailedLighting} clean={props.cleanView} voids={detailed.voids} phantoms={detailed.phantoms} />
          </group>
        ) : (
          <group onDoubleClick={doubleClickPoint}>
            <FloorGrids levels={levels} center={[cx, cy]} size={span + 10} />
          </group>
        )}

        <group name="Activity markers" visible={!props.cleanView}>
          {props.activity && <Activity3D {...props.activity} map={map} floors={registeredReplayBands(map)}
            visibleFloors={map?.floors.filter((_,i) => floorStates[i] === 'active').map(f => f.name)}
            cursor={() => ({ time: clock.t, selectedFloor: isolated === null ? null : map?.floors[isolated]?.name ?? null })} />}
        </group>
        <Scene {...props} detailedFloor={dressed} lit={detailedLighting} floorStates={floorStates} isolated={isolated} geometry={mapGeometry}
          controlsRef={controls} cameraRef={cameraRef} refit={refit} pivot={pivot} />
        {detailedLighting && gpu?.ambientOcclusion && <Occlusion />}
        <DetailedStage scene={detailed.scene} hold={hold} offscreen={Boolean(gpu?.ambientOcclusion)}
          onCompiled={() => setCompiled(true)} sweep={detailed.sweep} />

      </Canvas>
      {showNav ? <CameraNavPad actionsRef={navActions} getCompassAngle={getCompassAngle} placement="top-right" label="Aim view" /> : null}
    </>
  );
}

function SkyDome({ radius, center }: { radius: number; center: [number, number, number] }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new THREE.Color('#080e19') }, horizon: { value: new THREE.Color('#24374a') } },
        vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          `uniform vec3 top; uniform vec3 horizon; varying vec3 vDir;
          void main() {
            float h = smoothstep(-0.04, 0.7, normalize(vDir).z);
            gl_FragColor = vec4(mix(horizon, top, h), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh position={center} material={material} renderOrder={-1}>
      <sphereGeometry args={[radius, 32, 16]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Scene: actors, aim, camera                                          */
/* ------------------------------------------------------------------ */

interface CameraBridge {
  controlsRef: RefObject<CameraControls>;
  cameraRef: MutableRefObject<THREE.PerspectiveCamera | null>;
  refit: number;
  pivot: { point: [number, number, number]; nonce: number } | null;
}

function Scene({ detail, map, clock, preset, detailedFloor, lit, cleanView = false, presetNonce, floorMode, showOthers, selected, eventAt, onSelect, onPreset, floorStates, isolated, geometry, activityFocus, onActivityFocused,
  controlsRef, cameraRef, refit, pivot }: TheaterProps & MapDisplay & CameraBridge & { detailedFloor: number; lit: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ name: string; nonce: number } | null>(null);
  useEffect(() => clock.subscribe(() => invalidate()), [clock, invalidate]);
  useEffect(() => {
    canvas.style.cursor = hovered ? 'pointer' : '';
    return () => {
      canvas.style.cursor = '';
    };
  }, [canvas, hovered]);

  const player = detail.actors.find((a) => a.role === 'player');
  const enemy = detail.actors.find((a) => a.role === 'enemy');
  const occluders = useRef<THREE.Mesh[]>([]);
  useFrame(() => {
    occluders.current.length = 0;
    if (!geometry.current) return;
    geometry.current.updateWorldMatrix(true, true);
    geometry.current.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material) && !mesh.material.transparent) {
        occluders.current.push(mesh);
      }
    });
  }, -1);

  const isMain = (actor: EngagementActor) => actor.role === 'player' || actor.role === 'enemy';
  const isFirstPerson = (actor: EngagementActor) => (preset === 'pov' && actor.role === 'player') || (preset === 'enemy' && actor.role === 'enemy');
  const isTactical = (actor: EngagementActor) => isMain(actor) && (preset === 'orbit' || preset === 'overhead');
  // Fighters whose own badge already spells out the name; event labels must not repeat it.
  const badgeNames = new Set(detail.actors.filter((actor) => actor.track.length > 0 && (isMain(actor) || showOthers) && !isFirstPerson(actor)
    && (isTactical(actor) || hovered === actor.name || selected === actor.name)).map((actor) => actor.name));

  return (
    <>
      {!cleanView && <EventOverlay clock={clock} eventAt={eventAt} map={map} floorMode={floorMode} floorStates={floorStates} isolated={isolated} occluders={occluders}
        badgeNames={badgeNames} />}
      {detail.actors.map((actor) => {
        if (actor.track.length === 0) return null;
        if (!isMain(actor) && !showOthers) return null;
        return (
          <Figure
            key={actor.name}
            actor={actor}
            detail={detail}
            clock={clock}
            map={map}
            floorMode={floorMode}
            floorStates={floorStates}
            isolated={isolated}
            occluders={occluders}
            hovered={hovered === actor.name}
            selected={selected === actor.name}
            firstPerson={isFirstPerson(actor)}
            tactical={isTactical(actor)}
            detailedFloor={detailedFloor}
            lit={lit}
            clean={cleanView}
            onHover={(on) => setHovered((h) => (on ? actor.name : h === actor.name ? null : h))}
            onSelect={() => onSelect(actor)}
            onFocus={actor.role === 'player' ? () => {
              setFocus((f) => ({ name: actor.name, nonce: (f?.nonce ?? 0) + 1 }));
              if (preset !== 'orbit') onPreset('orbit');
            } : undefined}
          />
        );
      })}
      {player && enemy ? (
        <group name="Aim rays" visible={!cleanView}>
          <AimRig detail={detail} shooter={player} target={enemy} clock={clock} map={map} isolated={isolated} primary={preset !== 'enemy'} pov={preset === 'pov'} tactical={preset === 'orbit' || preset === 'overhead'} />
          <AimRig detail={detail} shooter={enemy} target={player} clock={clock} map={map} isolated={isolated} primary={preset === 'enemy'} pov={preset === 'enemy'} tactical={preset === 'orbit' || preset === 'overhead'} />
        </group>
      ) : null}
      <CameraRig detail={detail} clock={clock} preset={preset} nonce={presetNonce} focus={focus} eventAt={eventAt}
        activityFocus={activityFocus} onActivityFocused={onActivityFocused} controlsRef={controlsRef} cameraRef={cameraRef} refit={refit} pivot={pivot} onPreset={onPreset} geometry={geometry} />
    </>
  );
}

/* ---------- actor figure ---------- */

const geo = {
  wedge: new THREE.ConeGeometry(0.105, 0.34, 4).rotateZ(-Math.PI / 2),
  ring: new THREE.RingGeometry(0.37, 0.41, 32),
  diamond: new THREE.RingGeometry(0.48, 0.53, 4),
  hit: new THREE.BoxGeometry(1, 1, 1),
  cross: new THREE.BoxGeometry(0.9, 0.12, 0.04),
};

function mergeParts(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

const softShadow = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 tex; void main() { tex = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 tex; void main() { float s=1.-smoothstep(0.08,.5,length(tex-.5)); gl_FragColor=vec4(.012,.02,.03,s*s*.75); }',
});
const shadowPlane = new THREE.PlaneGeometry(1.05, 1.05);

function Figure({
  actor,
  detail,
  clock,
  map,
  floorMode,
  floorStates,
  isolated,
  occluders,
  hovered,
  selected,
  firstPerson,
  tactical,
  detailedFloor,
  lit,
  clean,
  onHover,
  onSelect,
  onFocus,
}: {
  actor: EngagementActor;
  detail: EngagementDetail;
  clock: PlaybackClock;
  map: Map3D | null;
  floorMode: FloorMode;
  floorStates: FloorState[];
  isolated: number | null;
  occluders: RefObject<THREE.Mesh[]>;
  hovered: boolean;
  selected: boolean;
  firstPerson: boolean;
  tactical: boolean;
  detailedFloor: number;
  lit: boolean;
  clean: boolean;
  onHover: (on: boolean) => void;
  onSelect: () => void;
  onFocus?: () => void;
}) {
  const role = actor.role as keyof typeof COLORS;
  const main = role === 'player' || role === 'enemy';
  const color = COLORS[role] ?? COLORS.opponent;
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const badge = useRef<THREE.Group>(null);
  const dead = useRef<THREE.Group>(null);
  const identity = useRef<HTMLDivElement>(null);
  const heading = useRef<THREE.Mesh>(null);
  const hit = useRef<THREE.Mesh>(null);
  const trail = useRef<Line2>(null);
  const gap = useMemo(() => gapThreshold(actor.track), [actor.track]);
  const stairs = useMemo(() => map ? blueprintStairs(map) : [], [map]);
  const deathT = useMemo(() => deathTime(detail, actor), [detail, actor]);
  const [label, setLabel] = useState<{ yaw: number | null; stance: string | null } | null>(null);
  const showLabel = hovered || selected;
  const badgeRay = useMemo(() => new THREE.Raycaster(), []);
  const badgeOrigin = useMemo(() => new THREE.Vector3(), []);
  const badgeDirection = useMemo(() => new THREE.Vector3(), []);
  const hitCenter = useMemo(() => new THREE.Vector3(), []);
  const hitSize = useMemo(() => new THREE.Vector3(), []);
  const lastTrailTime = useRef<string>();
  const closeFigure = useRef(false);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: main ? color.clone().multiplyScalar(0.48) : color.clone().lerp(new THREE.Color('#354155'), 0.48),
        roughness: 0.45,
        metalness: 0.15,
        flatShading: true,
        emissive: color,
        emissiveIntensity: main ? 0.28 : 0.05,
        transparent: !main,
        opacity: main ? 1 : 0.55,
      }),
    [color, main],
  );
  const darkMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: main ? '#293a4d' : '#202a36', roughness: 0.6, flatShading: true, transparent: !main, opacity: main ? 1 : 0.55 }),
    [main],
  );
  const ringMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: main ? 0.9 : 0.36, depthWrite: false, depthTest: !tactical }),
    [color, main, tactical],
  );
  useEffect(() => () => { mat.dispose(); darkMat.dispose(); ringMat.dispose(); }, [mat, darkMat, ringMat]);
  // One shared Aim humanoid for every map. Only the pose changes with candidate stance.
  const humanoid = useMemo(() => createHumanoidFigure({ suit: darkMat, armor: mat, trim: ringMat }), [mat, darkMat, ringMat]);

  const armor = useMemo(() => detailedFloor >= 0 ? figureArmor(mat) : null, [detailedFloor, mat]);
  const armorMeshes = useMemo(() => {
    const meshes: THREE.Mesh[] = [];
    humanoid.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.material === mat) meshes.push(mesh);
    });
    return meshes;
  }, [humanoid, mat]);
  const viewPosition = useMemo(() => new THREE.Vector3(), []);
  // Against the lit Detailed floors a faint see-through figure reads as a smudge. Others stay
  // a little translucent; Tactical values come back on the way out.
  useLayoutEffect(() => {
    if (!lit || main) return undefined;
    const figure = armor ? [mat, darkMat, armor] : [mat, darkMat];
    const before = figure.map(({ opacity, emissiveIntensity }) => ({ opacity, emissiveIntensity }));
    for (const material of figure) material.opacity = .85;
    mat.emissiveIntensity = .5;
    if (armor) armor.emissiveIntensity = .45;
    return () => figure.forEach((material, i) => Object.assign(material, before[i]));
  }, [lit, main, mat, darkMat, armor]);
  // Figures cast into the Detailed basement's shadow map only.
  useLayoutEffect(() => {
    if (!lit) return undefined;
    const meshes: THREE.Mesh[] = [];
    humanoid.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) { mesh.castShadow = true; meshes.push(mesh); }
    });
    return () => meshes.forEach(mesh => { mesh.castShadow = false; });
  }, [lit, humanoid]);
  useLayoutEffect(() => {
    closeFigure.current = false;
    return () => {
      armorMeshes.forEach(mesh => { mesh.material = mat; });
      armor?.dispose();
    };
  }, [armor, armorMeshes, mat]);

  useFrame(({ camera, size }) => {
    const t = clock.t;
    const isDead = deathT !== null && t >= deathT;
    const pose = isDead ? deathPose(actor.track, deathT, gap) : sampleLivePose(actor.track, t, deathT, gap);
    const stance = isDead ? null : stanceAt(actor.stance, t);
    // A prone pose needs a recorded heading; with neither, keep the neutral body
    // and still label the candidate stance.
    const orientation = bodyHeading(pose?.yaw, stance, t, actor.track, 4, gap);
    const displayStance = renderStance(stance?.stance, orientation !== null);
    const anchorHeight = displayStance ? STANCE_ANCHOR_HEIGHT[displayStance] : IDENTITY_HEIGHT;
    if (!root.current || !body.current || !dead.current) return;
    const floor = pose && map ? floorAt(map, actor.track, t, deathT, gap) : null;
    const visualZ = pose ? visualFootZ(map, floor, pose.x, pose.y, pose.z, stairs) : 0;
    const shown = Boolean(pose && (isolated === null || floor === isolated));
    if (identity.current) {
      let visible = shown && (!map || (floor === null ? typeof floorMode !== 'number' : floorStates[floor] === 'active'));
      // DOM labels ignore the depth buffer. Check opaque map geometry only;
      // ghosts, aim guides and other actor overlays must not hide identity.
      if (visible && !tactical && pose && occluders.current?.length) {
        camera.getWorldPosition(badgeOrigin);
        badgeDirection.set(pose.x, pose.y, visualZ + anchorHeight).sub(badgeOrigin);
        badgeRay.far = badgeDirection.length();
        badgeRay.set(badgeOrigin, badgeDirection.normalize());
        visible = !badgeRay.intersectObjects(occluders.current, false).length;
      }
      identity.current.style.visibility = visible ? 'visible' : 'hidden';
    }
    if (!pose || !shown) {
      root.current.visible = false;
      if (trail.current) trail.current.visible = false;
      if (showLabel) setLabel(null);
      lastTrailTime.current = undefined;
      return;
    }
    const fall = deathT === null ? 0 : THREE.MathUtils.smoothstep(t - deathT, 0, 0.26);
    root.current.visible = isDead || !(firstPerson && pose.yaw !== null);
    root.current.position.set(pose.x, pose.y, visualZ);
    body.current.visible = fall < 1;
    // pose.yaw is the recorded heading: a body record (b803 etc.) for most rows, a view record (b801/38xx) otherwise.
    // Whether the body quaternion equals the camera yaw is unverified, so the figure is not a gaze claim.
    // An unknown yaw (outside a held prone run) keeps the last drawn facing rather than turning the body east.
    body.current.rotation.set(0, -fall * Math.PI / 2,
      orientation === null ? body.current.rotation.z : THREE.MathUtils.degToRad(orientation), 'ZYX');
    body.current.position.z = fall * 0.12;
    // Candidate stance changes only the rendered figure: recorded XYZ, heading,
    // floor and death precedence stay authoritative. POV/aim eye height is unchanged.
    humanoid.setPose(displayStance);
    if (armor) {
      viewPosition.set(pose.x, pose.y, visualZ + IDENTITY_HEIGHT / 2).applyMatrix4(camera.matrixWorldInverse);
      const pixels = viewPosition.z < 0
        ? IDENTITY_HEIGHT * camera.projectionMatrix.elements[5] * size.height / (-2 * viewPosition.z) : 0;
      const next = floor === detailedFloor && projectedFigureDetail(closeFigure.current, pixels);
      if (next !== closeFigure.current) {
        closeFigure.current = next;
        armorMeshes.forEach(mesh => { mesh.material = next ? armor : mat; });
      }
    }
    if (hit.current) {
      const bounds = humanoidHitBounds(displayStance);
      bounds.getCenter(hitCenter);
      bounds.getSize(hitSize);
      hit.current.position.copy(hitCenter);
      hit.current.scale.set(Math.max(0.35, hitSize.x), Math.max(0.3, hitSize.y), Math.max(0.3, hitSize.z));
    }
    if (badge.current) badge.current.position.z = anchorHeight;
    dead.current.visible = isDead;
    dead.current.scale.setScalar(0.8 + (isDead ? Math.sin(fall * Math.PI) * 0.6 : 0));
    if (heading.current) heading.current.visible = pose.yaw !== null && !isDead;
    const yaw = isDead ? null : pose.yaw;
    const stanceLabel = stanceText(stance);
    if (showLabel) setLabel((l) => (l?.yaw === yaw && l?.stance === stanceLabel
      || (l !== null && l.yaw != null && yaw != null && Math.abs(l.yaw - yaw) < 2 && l.stance === stanceLabel)
      ? l : { yaw, stance: stanceLabel }));
    // Trail: last 3 s of samples, fading into the background.
    const trailKey = `${t}:${isolated}`;
    if (trail.current && lastTrailTime.current !== trailKey) {
      lastTrailTime.current = trailKey;
      const pts: number[] = [];
      const cols: number[] = [];
      const c = new THREE.Color();
      const until = isDead ? deathT : t;
      for (const s of actor.track) {
        if (s[0] < t - 3) continue;
        if (s[0] > until) break;
        if (!hasPosition(s) || (map && isolated !== null && floorIndexAt(map, s[3]) !== isolated)) { pts.length = 0; cols.length = 0; continue; }
        const age = (t - s[0]) / 3;
        pts.push(s[1], s[2], s[3] + 0.06);
        c.copy(color).lerp(COLORS.bg, Math.min(1, age * (main ? 1 : 1.2)));
        cols.push(c.r, c.g, c.b);
      }
      if (!isDead) {
        pts.push(pose.x, pose.y, pose.z + 0.06);
        cols.push(color.r, color.g, color.b);
      }
      if (pts.length >= 6) {
        trail.current.visible = true;
        trail.current.geometry.setPositions(pts);
        trail.current.geometry.setColors(cols);
      } else {
        trail.current.visible = false;
      }
    }
  });

  const handlers = {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      if (!root.current?.visible) return;
      e.stopPropagation();
      onHover(true);
    },
    onPointerOut: () => onHover(false),
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (!root.current?.visible || e.delta > 4) return;
      e.stopPropagation();
      onSelect();
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      if (!root.current?.visible || !onFocus) return;
      e.stopPropagation();
      onFocus();
    },
  };

  return (
    <>
      <group name="Actor trail" visible={!clean}>
        <Line ref={trail} points={[[0, 0, 0], [0, 0, 0.01]]} vertexColors={[[0, 0, 0], [0, 0, 0]]} lineWidth={main ? 3 : 1.6}
          transparent opacity={main ? 0.8 : 0.36} toneMapped={false} depthWrite={false} />
      </group>
      <group ref={root} userData={{ replayActor: actor.name }}>
        <mesh geometry={shadowPlane} material={softShadow} position={[0, 0, 0.027]} />
        <mesh name="Actor ring" visible={!clean} geometry={role === 'enemy' || role === 'opponent' ? geo.diamond : geo.ring} material={ringMat} position={[0, 0, 0.033]} />
          {!clean && (selected || hovered) ? (
            <mesh geometry={geo.ring} position={[0, 0, 0.035]} scale={1.22}>
              <meshBasicMaterial color="#ffffff" toneMapped={false} transparent opacity={0.65} />
            </mesh>
          ) : null}
        <group ref={body} {...handlers}>
          <primitive object={humanoid.root} />
          {/* Forgiving invisible hit target that follows the posed body bounds */}
          <mesh ref={hit} geometry={geo.hit} visible={false} />
          <group visible={!clean}><mesh ref={heading} geometry={geo.wedge} material={ringMat} position={[0.49, 0, 0.07]} /></group>
        </group>
        {/* The death marker is all that is left of a player, so Clean view keeps it. */}
        <group ref={dead} visible={false}>
          <mesh geometry={geo.cross} rotation={[0, 0, Math.PI / 4]} position={[0, 0, 0.05]}>
            <meshBasicMaterial color={GLOW.kill} toneMapped={false} />
          </mesh>
          <mesh geometry={geo.cross} rotation={[0, 0, -Math.PI / 4]} position={[0, 0, 0.05]}>
            <meshBasicMaterial color={GLOW.kill} toneMapped={false} />
          </mesh>
        </group>
        {/* Do not put a metre-wide billboard above the pawn. The model stays at native
            metres; this badge is a fixed CSS-pixel overlay anchored just above its head. */}
        {(main || showLabel) && !firstPerson && !clean ? (
          <group ref={badge}>
            <Html position={[0, 0, 0]} center zIndexRange={[20, 1]} style={{ pointerEvents: 'none' }}>
              <div ref={identity} className={`aim-3d-identity aim-3d-identity--${role}${tactical ? ' aim-3d-identity--tracked' : ''}`} aria-hidden="true">
                <span className="aim-3d-identity__badge"><OperatorIcon operator={actor.operator} size={16} /></span>
               {tactical && <span className="aim-3d-identity__name">{actor.name}</span>}
               {actor.health && <ActorHealthBadge clock={clock} track={actor.health} deathT={deathT} />}
               {showLabel && label && !tactical && <div className={`aim-3d-label aim-3d-label--${role}`}>
                <strong>{actor.name}</strong>
                <span>{actor.operator ?? 'Unknown operator'}
                  {label.yaw !== null ? ` · heading ${Math.round(((label.yaw % 360) + 360) % 360)}°` : ''}
                  {label.stance && ` · ${label.stance}`}</span>
              </div>}
            </div>
            </Html>
          </group>
        ) : null}
      </group>
    </>
  );
}

function ActorHealthBadge({ clock, track, deathT }: { clock: PlaybackClock; track: HealthTrack; deathT: number | null }) {
  const { t } = useClock(clock);
  const health = healthAt(track, t, deathT);
  return health ? <HealthBar health={health} /> : null;
}

/* ---------- aim visualisation ---------- */

const FOV_HALF = (42 * Math.PI) / 180;
const CONE_LEN = 9;
const coneGeometry = (() => {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const col: number[] = [];
  const steps = 24;
  for (let i = 0; i < steps; i += 1) {
    const a0 = -FOV_HALF + (2 * FOV_HALF * i) / steps;
    const a1 = -FOV_HALF + (2 * FOV_HALF * (i + 1)) / steps;
    pos.push(0, 0, 0, Math.cos(a0) * CONE_LEN, Math.sin(a0) * CONE_LEN, 0, Math.cos(a1) * CONE_LEN, Math.sin(a1) * CONE_LEN, 0);
    col.push(1, 1, 1, 0.22, 1, 1, 1, 0, 1, 1, 1, 0);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
})();

const headBox = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.28, 0.28, 0.27));
const chestBox = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.34, 0.55, 0.47));
const reticle = mergeParts([
  new THREE.RingGeometry(0.10, 0.124, 24),
  ...[0, 1, 2, 3].map((i) => new THREE.PlaneGeometry(0.085, 0.022).translate(0.151, 0, 0).rotateZ(i * Math.PI / 2)),
]);

function AimRig({ detail, shooter, target, clock, map, isolated, primary, pov, tactical }: {
  detail: EngagementDetail; shooter: EngagementActor; target: EngagementActor; clock: PlaybackClock;
  map: Map3D | null; isolated: number | null; primary: boolean; pov: boolean; tactical: boolean;
}) {
  const gap = useMemo(() => gapThreshold(shooter.track), [shooter.track]);
  const tgap = useMemo(() => gapThreshold(target.track), [target.track]);
  const shooterDeath = useMemo(() => deathTime(detail, shooter), [detail, shooter]);
  const targetDeath = useMemo(() => deathTime(detail, target), [detail, target]);
  const group = useRef<THREE.Group>(null);
  const cone = useRef<THREE.Mesh>(null);
  const beam = useRef<Line2>(null);
  const beamGap = useRef<Line2>(null);
  const beamFlat = useRef<Line2>(null);
  const toEnemy = useRef<Line2>(null);
  const marker = useRef<THREE.Group>(null);
  const boxes = useRef<THREE.Group>(null);
  const work = useMemo(() => ({ eye: new THREE.Vector3(), dir: new THREE.Vector3(), end: new THREE.Vector3(), start: new THREE.Vector3() }), []);
  const color = shooter.role === 'player' ? COLORS.player : COLORS.enemy;

  useFrame(() => {
    const t = clock.t;
    const me = sampleLivePose(shooter.track, t, shooterDeath, gap);
    const onFloor = (actor: EngagementActor, death: number | null, gap: number) =>
      !map || isolated === null || floorAt(map, actor.track, t, death, gap) === isolated;
    const them = onFloor(target, targetDeath, tgap) ? sampleLivePose(target.track, t, targetDeath, tgap) : null;
    const visible = Boolean(me && me.yaw !== null && onFloor(shooter, shooterDeath, gap));
    if (group.current) group.current.visible = visible;
    if (!visible || !me || me.yaw === null) return;
    const yaw = (me.yaw * Math.PI) / 180;
    const eye = work.eye.set(me.x, me.y, me.z + EYE_HEIGHT);
    const pitch = THREE.MathUtils.degToRad(me.yawGap ? 0 : me.pitch ?? 0);
    const dir = work.dir.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch));
    const dist = them ? Math.hypot(them.x - me.x, them.y - me.y) : 14;
    const len = me.pitch != null && !me.yawGap ? (them ? Math.hypot(dist, them.z - me.z) : dist) : Math.min(dist, 3);
    const end = work.end.copy(eye).addScaledVector(dir, len);
    const start = work.start.copy(eye).addScaledVector(dir, pov ? 1.25 : 0.16);
    cone.current?.position.copy(eye);
    if (cone.current) {
      cone.current.rotation.set(0, -pitch, yaw, 'ZYX');
      cone.current.visible = !pov;
    }
    // Unknown pitch is drawn level only because a ray needs a direction: dashed and dimmed, never solid.
    const rayStyle = headingRayStyle(me);
    const solid = rayStyle === 'solid';
    const coneMaterial = cone.current?.material as THREE.MeshBasicMaterial | undefined;
    if (coneMaterial) coneMaterial.opacity = (primary ? 0.9 : 0.43) * (solid ? 1 : 0.35);
    if (beamFlat.current) {
      beamFlat.current.visible = rayStyle === 'unknown-pitch' && len > 1.3;
      if (beamFlat.current.visible) {
        beamFlat.current.geometry.setPositions([start.x, start.y, start.z, end.x, end.y, end.z]);
        beamFlat.current.computeLineDistances();
      }
    }
    if (beam.current) {
      beam.current.visible = solid && len > 1.3;
      if (beam.current.visible) beam.current.geometry.setPositions([start.x, start.y, start.z, end.x, end.y, end.z]);
    }
    if (beamGap.current) {
      beamGap.current.visible = rayStyle === 'held-yaw' && len > 1.3;
      if (beamGap.current.visible) {
        beamGap.current.geometry.setPositions([start.x, start.y, start.z, end.x, end.y, end.z]);
        beamGap.current.computeLineDistances();
      }
    }
    if (them) {
      if (toEnemy.current) {
        toEnemy.current.visible = primary && !pov;
        if (toEnemy.current.visible) {
          toEnemy.current.geometry.setPositions([eye.x, eye.y, eye.z, them.x, them.y, them.z + EYE_HEIGHT]);
          toEnemy.current.computeLineDistances();
        }
      }
      // The marker is the recorded heading plus observed pitch projected to this range (not a shot); only draw it when both axes are available.
      if (marker.current) {
        marker.current.position.copy(end);
        marker.current.scale.setScalar(Math.max(0.75, dist / 8));
        marker.current.visible = !me.yawGap && me.pitch !== null && (primary || pov);
      }
      if (boxes.current) {
        boxes.current.visible = primary || pov;
        boxes.current.position.set(them.x, them.y, them.z);
        boxes.current.rotation.z = (bearing(them, me) * Math.PI) / 180;
      }
    } else {
      if (marker.current) marker.current.visible = false;
      if (boxes.current) boxes.current.visible = false;
      if (toEnemy.current) toEnemy.current.visible = false;
    }
  });

  return (
    <group ref={group}>
      <mesh ref={cone} geometry={coneGeometry} renderOrder={3}>
        <meshBasicMaterial vertexColors color={color} transparent opacity={primary ? 0.9 : 0.43}
          depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <Line ref={beam} points={[[0, 0, 0], [1, 0, 0]]} color={color} lineWidth={primary ? 2 : 1.8} toneMapped={false}
        transparent opacity={primary || tactical ? 0.9 : 0.48} depthTest={!tactical} depthWrite={false} renderOrder={tactical ? 12 : 0} />
      <Line ref={beamGap} points={[[0, 0, 0], [1, 0, 0]]} color={GLOW.gap} lineWidth={primary ? 2.2 : 1.2} dashed dashSize={0.5}
        gapSize={0.35} toneMapped={false} transparent opacity={0.9} depthTest={!tactical} depthWrite={false} renderOrder={tactical ? 12 : 0} />
      <Line ref={beamFlat} points={[[0, 0, 0], [1, 0, 0]]} color={color} lineWidth={primary ? 1.6 : 1.2} dashed dashSize={0.18}
        gapSize={0.3} toneMapped={false} transparent opacity={0.5} depthTest={!tactical} depthWrite={false} renderOrder={tactical ? 12 : 0} />
      <Line ref={toEnemy} points={[[0, 0, 0], [1, 0, 0]]} color="#c8d4e2" lineWidth={1} dashed dashSize={0.25} gapSize={0.25}
        transparent opacity={0.38} depthWrite={false} />
      <group ref={marker}>
        <Billboard>
          <mesh geometry={reticle} renderOrder={13}>
            <meshBasicMaterial color={color} toneMapped={false} depthTest={false} depthWrite={false} transparent />
          </mesh>
        </Billboard>
      </group>
      <group ref={boxes}>
        {/* head (0.25 m) and chest boxes, assuming a standing target */}
        <lineSegments geometry={headBox} position={[0, 0, EYE_HEIGHT + 0.03]} renderOrder={4}>
          <lineBasicMaterial color={color} toneMapped={false} transparent opacity={0.9} depthWrite={false} />
        </lineSegments>
        <lineSegments geometry={chestBox} position={[0, 0, 1.18]} renderOrder={4}>
          <lineBasicMaterial color={color} transparent opacity={0.6} depthWrite={false} />
        </lineSegments>
      </group>
    </group>
  );
}

function EventOverlay({ clock, eventAt, map, floorMode, floorStates, isolated, occluders, badgeNames }: Pick<TheaterProps, 'clock' | 'eventAt' | 'map' | 'floorMode'> & {
  floorStates: FloorState[]; isolated: number | null; occluders: RefObject<THREE.Mesh[]>; badgeNames: Set<string>;
}) {
  const stairs = useMemo(() => map ? blueprintStairs(map) : [], [map]);
  const context = useSyncExternalStore(clock.subscribe, () => eventAt(clock.t));
  if (!context?.ghosts.length) return null;
  const ghosts = isolated === null ? context.ghosts : context.ghosts.filter((ghost) => ghost.floor === isolated);
  return <group name="Event overlay" key={context.event.id}>
    {ghosts.length === 2 && <Line points={ghosts.map(({ position: [x, y, z] }): [number, number, number] => [x, y, z + 0.07])}
      color="#ffd174" dashed dashSize={0.25} gapSize={0.22} lineWidth={2} transparent opacity={0.85} depthWrite={false} />}
    {ghosts.map(({ position: [x, y, z], name, role, floor }) => {
      const position: [number, number, number] = [x, y, visualFootZ(map, floor, x, y, z, stairs)];
      const offFloor = Boolean(map && (floor === null || floorStates[floor] !== 'active'));
      // Figure hides its badge on inactive floors, so the event label keeps the name there.
      const badgeShown = !map || (floor === null ? typeof floorMode !== 'number' : floorStates[floor] === 'active');
      const named = badgeShown && badgeNames.has(name);
      return <group position={position} key={role}>
        <mesh geometry={geo.ring} position={[0, 0, 0.07]} scale={1.6}>
          <meshBasicMaterial color="#ffd174" toneMapped={false} transparent opacity={offFloor ? 0.6 : 1} depthWrite={false} />
        </mesh>
        <EventLabel position={position} occluders={occluders}>
          <div className="aim-event-3d-label">{named ? '' : `${name} · `}{map && floor !== null ? map.floors[floor].name : `${position[2].toFixed(1)} m`}{offFloor ? ' · off active floor' : ''}</div>
        </EventLabel>
      </group>;
    })}
  </group>;
}

function EventLabel({ position, occluders, children }: { position: [number, number, number]; occluders: RefObject<THREE.Mesh[]>; children: React.ReactNode }) {
  const label = useRef<HTMLDivElement>(null);
  const [ray, target] = useMemo(() => [new THREE.Raycaster(), new THREE.Vector3()] as const, []);
  useFrame(({ camera }) => {
    if (!label.current) return;
    target.set(position[0], position[1], position[2] + 0.55).sub(camera.position);
    ray.far = Math.max(0, target.length() - 0.01);
    ray.set(camera.position, target.normalize());
    label.current.style.visibility = ray.intersectObjects(occluders.current ?? [], false).length ? 'hidden' : '';
  });
  return <Html position={[0, 0, 0.55]} center zIndexRange={[8, 0]} style={{ pointerEvents: 'none' }}><div ref={label}>{children}</div></Html>;
}

/* ---------- camera ---------- */

function CameraRig({
  detail,
  clock,
  preset,
  nonce,
  focus,
  activityFocus,
  onActivityFocused,
  eventAt,
  controlsRef,
  cameraRef,
  refit,
  pivot,
  onPreset,
  geometry,
}: {
  detail: PlayableEngagement;
  clock: PlaybackClock;
  preset: CameraPreset;
  nonce: number;
  focus: { name: string; nonce: number } | null;
  activityFocus?: { point: [number, number, number]; nonce: number } | null;
  onActivityFocused?: () => void;
  eventAt: TheaterProps['eventAt'];
  controlsRef: RefObject<CameraControls>;
  cameraRef: MutableRefObject<THREE.PerspectiveCamera | null>;
  refit: number;
  pivot: { point: [number, number, number]; nonce: number } | null;
  onPreset: (preset: CameraPreset) => void;
  geometry: RefObject<THREE.Group>;
}) {
  const controls = controlsRef;
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree(s => s.gl.domElement);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const aspect = useThree(({ size }) => size.width / Math.max(1, size.height));
  const skipFrame = useRef<CameraPreset | null>(null);
  const handoff = useRef(false);
  const panDrag = useRef(false);
  const onPresetRef = useRef(onPreset);
  onPresetRef.current = onPreset;
  const followPreset = preset === 'pov' || preset === 'enemy' || preset === 'chase';
  const handledFocus = useRef<number | null>(null);
  const followPresetRef = useRef(followPreset);
  followPresetRef.current = followPreset;
  const handoffDrag = useRef(false);

  useLayoutEffect(() => { cameraRef.current = camera; }, [camera, cameraRef]);
  // Re-entering a follow preset restores its tracking after a free-orbit hand-off.
  useEffect(() => {
    if (preset === 'pov' || preset === 'enemy' || preset === 'chase') handoff.current = false;
  }, [preset]);
  const player = detail.actors.find((a) => a.role === 'player');
  const enemy = detail.actors.find((a) => a.role === 'enemy');
  const anchorT = detail.window.contactT ?? detail.window.killT ?? detail.engagement.t;
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const [scrubEvent, setScrubEvent] = useState<string | null>(null);
  useEffect(() => clock.subscribe(() => {
    if (!clock.playing) {
      const context = eventAt(clock.t);
      setScrubEvent(context?.ghosts.length ? context.event.id : null);
    }
  }), [clock, eventAt]);

  const poseOf = (a: EngagementActor | undefined, t: number) => {
    if (!a) return null;
    return sampleLivePose(a.track, t, deathTime(detail, a), gapThreshold(a.track));
  };

  useEffect(() => {
    controls.current?.updateCameraUp();
  }, []);
  useEffect(() => {
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey && event.deltaY) event.preventDefault();
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => canvas.removeEventListener('wheel', wheel);
  }, [canvas]);

  // One-shot framing for orbit / overhead, and on preset change. A hand-off
  // from a follow preset skips this run so the camera keeps its current pose.
  useEffect(() => {
    if (skipFrame.current === preset) { skipFrame.current = null; return; }
    const c = controls.current;
    if (!c) return;
    // Frame the whole fight: both fighters from contact to kill.
    const w0 = detail.window.contactT ?? detail.window.t0;
    const w1 = detail.window.killT ?? detail.window.t1;
    const eventPoints = eventAt(clock.t)?.ghosts.map(({ position: [x, y, z] }) => ({ x, y, z })) ?? [];
    const pts: { x: number; y: number; z: number }[] = [...eventPoints];
    for (let t = w0; t <= w1 + 1e-3; t += Math.max(0.1, (w1 - w0) / 20)) {
      const a = poseOf(player, t);
      const b = poseOf(enemy, t);
      if (a) pts.push(a);
      if (b) pts.push(b);
    }
    const p = eventPoints[0] ?? poseOf(player, clock.t) ?? poseOf(player, anchorT) ?? pts[0] ?? poseOf(enemy, clock.t) ?? poseOf(enemy, anchorT);
    const q = eventPoints[1] ?? poseOf(enemy, clock.t) ?? poseOf(enemy, anchorT) ?? p;
    if (!p || !q) return;
    if (pts.length === 0) pts.push(p, q);
    const jump = activityFocus && activityFocus.nonce !== handledFocus.current ? activityFocus : null;
    if (jump) {
      handledFocus.current = jump.nonce;
      onActivityFocused?.();
    } else if (handledFocus.current !== null && !activityFocus) {
      // Consuming the request clears parent state; keep the camera on the observation.
      handledFocus.current = null;
      return;
    }
    const xs = jump ? [jump.point[0]] : pts.map((v) => v.x);
    const ys = jump ? [jump.point[1]] : pts.map((v) => v.y);
    const zs = jump ? [jump.point[2]] : pts.map((v) => v.z);
    const mid = new THREE.Vector3(
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
      (Math.min(...zs) + Math.max(...zs)) / 2 + 1,
    );
    // Fit in metres using both the vertical and horizontal field of view. Z extent
    // matters for cross-floor events even when the pawns share almost the same XY.
    const halfExtent = jump ? 3.5 : Math.hypot((Math.max(...xs) - Math.min(...xs)) / 2,
      (Math.max(...ys) - Math.min(...ys)) / 2, (Math.max(...zs) - Math.min(...zs)) / 2 + 1);
    const halfFov = Math.atan(Math.tan(Math.PI / 8) * Math.max(0.1, Math.min(1, aspect)));
    const distance = (halfExtent + 2.2) / Math.sin(halfFov);
    const animate = Boolean(jump) || ((nonce > 0 || refit > 0) && !reducedMotion.matches);
    c.smoothTime = 0.24;
    if (preset === 'orbit' || jump) {
      const away = jump ? new THREE.Vector2(-1, -1) : new THREE.Vector2(p.x - q.x, p.y - q.y);
      if (away.lengthSq() < 0.01) away.set(-1, -1);
      away.normalize().rotateAround(new THREE.Vector2(), 1.24);
      const r = Math.max(10, distance) * 0.67;
      void c.setLookAt(mid.x + away.x * r, mid.y + away.y * r, mid.z + r * 1.1, mid.x, mid.y, mid.z, animate);
    } else if (preset === 'overhead') {
      const h = Math.max(14, distance);
      void c.setLookAt(mid.x, mid.y - h * 0.055, mid.z + h, mid.x, mid.y, mid.z, animate);
    }
  }, [preset, nonce, refit, eventAt, scrubEvent, aspect, activityFocus]); // eslint-disable-line react-hooks/exhaustive-deps

  // Double-click on map geometry recentres the camera on the clicked point.
  useEffect(() => {
    const c = controls.current;
    if (!c || !pivot || (preset !== 'orbit' && preset !== 'overhead')) return;
    const position = c.getPosition(new THREE.Vector3(), false);
    const target = c.getTarget(new THREE.Vector3(), false);
    const shift = new THREE.Vector3(...pivot.point).sub(target);
    void c.setLookAt(position.x + shift.x, position.y + shift.y, position.z + shift.z,
      pivot.point[0], pivot.point[1], pivot.point[2], !reducedMotion.matches);
  }, [pivot]); // eslint-disable-line react-hooks/exhaustive-deps

  // Starting a drag or wheel in a follow preset hands off to free orbit at the
  // current pose. Pointer-down enables the controls so the same drag rotates,
  // but the preset only changes after movement, leaving clicks for selection.
  useEffect(() => {
    if (!followPreset) { handoff.current = false; return undefined; }
    const c = controls.current;
    let pending: { id: number; x: number; y: number } | null = null;
    const commit = () => {
      if (handoff.current) return;
      handoff.current = true;
      skipFrame.current = 'orbit';
      if (c) c.enabled = true;
      onPresetRef.current('orbit');
    };
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button < 0 || event.button > 2) return;
      pending = { id: event.pointerId, x: event.clientX, y: event.clientY };
      if (!c) return;
      handoffDrag.current = true;
      applyButtons();
      c.enabled = true;
    };
    const move = (event: PointerEvent) => {
      if (!pending || pending.id !== event.pointerId || handoff.current) return;
      if (Math.hypot(event.clientX - pending.x, event.clientY - pending.y) < 5) return;
      pending = null;
      commit();
    };
    const up = (event: PointerEvent) => {
      if (!pending || pending.id !== event.pointerId) return;
      pending = null;
      if (!handoff.current && c) c.enabled = !followPresetRef.current;
    };
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || event.metaKey || handoff.current) return;
      commit();
    };
    canvas.addEventListener('pointerdown', down, { capture: true, passive: true });
    window.addEventListener('pointermove', move, { capture: true, passive: true });
    window.addEventListener('pointerup', up, { capture: true, passive: true });
    window.addEventListener('pointercancel', up, { capture: true, passive: true });
    canvas.addEventListener('wheel', wheel, { capture: true, passive: true });
    return () => {
      canvas.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      canvas.removeEventListener('wheel', wheel, true);
      // The new preset owns `enabled`; the old follow effect must not disable it.
    };
  }, [followPreset, canvas]);

  const applyButtons = () => {
    const c = controls.current;
    if (!c) return;
    const ownRotate = followPresetRef.current || handoffDrag.current;
    c.mouseButtons = {
      left: panDrag.current ? CameraControlsImpl.ACTION.TRUCK : ownRotate ? CameraControlsImpl.ACTION.ROTATE : CameraControlsImpl.ACTION.NONE,
      middle: CameraControlsImpl.ACTION.TRUCK,
      right: CameraControlsImpl.ACTION.TRUCK,
      wheel: CameraControlsImpl.ACTION.NONE,
    };
  };
  useLayoutEffect(applyButtons, [followPreset]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Pan or orbit is decided by the press itself and held until release. Key
    // events can be missed (focus elsewhere) or arrive mid-drag, which left the
    // drag with neither the truck action nor the pivot orbit below.
    // CameraControls ignores drag moves until it has updated since the last drag
    // ended, and a demand canvas updates only when asked to draw: ask on each press.
    const down = (event: PointerEvent) => { panDrag.current = event.shiftKey; applyButtons(); invalidate(); };
    const release = () => { if (handoffDrag.current) { handoffDrag.current = false; applyButtons(); } };
    canvas.addEventListener('pointerdown', down, { capture: true, passive: true });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      canvas.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [canvas]); // eslint-disable-line react-hooks/exhaustive-deps

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pickPoint = (clientX: number, clientY: number): Vec3 => {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const surfaces: THREE.Object3D[] = [];
    geometry.current?.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      if (mesh.material.visible && (!mesh.material.transparent || mesh.material.opacity >= 0.3)) surfaces.push(mesh);
    });
    const hit = raycaster.intersectObjects(surfaces, false)[0];
    if (hit) return [hit.point.x, hit.point.y, hit.point.z];
    const c = controls.current;
    const target = c ? c.getTarget(new THREE.Vector3(), false) : new THREE.Vector3();
    const ray = raycaster.ray;
    if (Math.abs(ray.direction.z) > 1e-4) {
      const along = (target.z - ray.origin.z) / ray.direction.z;
      if (along > 0 && along < 400) return [ray.origin.x + ray.direction.x * along, ray.origin.y + ray.direction.y * along, target.z];
    }
    const point = ray.at(c ? c.distance : 20, new THREE.Vector3());
    return [point.x, point.y, point.z];
  };
  const pose = (destination: boolean) => {
    const c = controls.current!;
    const p = c.getPosition(new THREE.Vector3(), destination);
    const t = c.getTarget(new THREE.Vector3(), destination);
    return { position: [p.x, p.y, p.z] as Vec3, target: [t.x, t.y, t.z] as Vec3 };
  };
  useEffect(() => {
    let drag: { id: number; x: number; y: number; pivot: Vec3; pose: ReturnType<typeof pose> } | null = null;
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || event.shiftKey || event.pointerType === 'touch') return;
      if (followPresetRef.current || handoffDrag.current || !controls.current) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pivot: pickPoint(event.clientX, event.clientY), pose: pose(false) };
    };
    const move = (event: PointerEvent) => {
      const c = controls.current;
      if (!drag || !c || drag.id !== event.pointerId) return;
      if ((event.buttons & 1) === 0) { drag = null; return; }
      const [dAzimuth, dElevation] = orbitDragDelta(event.clientX - drag.x, event.clientY - drag.y, canvas.getBoundingClientRect().height);
      const current = drag.pose;
      const next = orbitAboutPivot(current.position, current.target, drag.pivot,
        dAzimuth, dElevation, 1, MAX_ELEVATION_DEG);
      drag.x = event.clientX; drag.y = event.clientY;
      drag.pose = next;
      void c.setLookAt(...next.position, ...next.target, false);
      invalidate();
    };
    const up = (event: PointerEvent) => { if (drag?.id === event.pointerId) drag = null; };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [canvas, camera]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let anchor: { x: number; y: number; at: number; pivot: Vec3 } | null = null;
    const wheel = (event: WheelEvent) => {
      const c = controls.current;
      if (!c || !event.deltaY || event.ctrlKey || event.metaKey) return;
      const now = performance.now();
      let destination = true;
      if (!anchor || now - anchor.at > 300 || Math.hypot(event.clientX - anchor.x, event.clientY - anchor.y) > 3) {
        anchor = { x: event.clientX, y: event.clientY, at: now, pivot: pickPoint(event.clientX, event.clientY) };
        destination = false;
      }
      anchor.at = now;
      const current = pose(destination);
      const next = zoomAboutPivot(current.position, current.target, anchor.pivot, wheelZoomScale(event.deltaY, event.deltaMode));
      c.smoothTime = 0.12;
      void c.setLookAt(...next.position, ...next.target, !reducedMotion.matches);
      invalidate();
    };
    canvas.addEventListener('wheel', wheel, { passive: true });
    return () => canvas.removeEventListener('wheel', wheel);
  }, [canvas, camera]); // eslint-disable-line react-hooks/exhaustive-deps

  // Double-click focus on one actor.
  useEffect(() => {
    const c = controls.current;
    if (!c || !focus) return;
    const a = detail.actors.find((x) => x.name === focus.name);
    const p = poseOf(a, clock.t);
    if (!p) return;
    const pos = new THREE.Vector3();
    c.getPosition(pos);
    const tgt = new THREE.Vector3();
    c.getTarget(tgt);
    const offset = pos.sub(tgt).setLength(9);
    void c.setLookAt(p.x + offset.x, p.y + offset.y, p.z + 1 + Math.max(3, offset.z), p.x, p.y, p.z + 1,
      !reducedMotion.matches);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only issue a new follow target when the replay moves. CameraControls handles
  // the demand-loop invalidation until its existing transition settles.
  const lastFollow = useRef('');
  useFrame(({ invalidate }, delta) => {
    const fov = preset === 'pov' || preset === 'enemy' ? 66 : preset === 'chase' ? 53 : 45;
    const reduced = reducedMotion.matches;
    if (camera.fov !== fov) {
      camera.fov = reduced || Math.abs(camera.fov - fov) < 0.08 ? fov : THREE.MathUtils.damp(camera.fov, fov, 12, Math.min(delta, 0.045));
      camera.updateProjectionMatrix();
      if (camera.fov !== fov) invalidate();
    }
    const c = controls.current;
    if (!c) return;
    const follow = preset === 'pov' || preset === 'enemy' || preset === 'chase';
    if (!follow) { lastFollow.current = ''; handoff.current = false; return; }
    if (handoff.current) return;
    const key = `${preset}:${nonce}:${clock.t}`;
    if (lastFollow.current === key) return;
    const moving = lastFollow.current.startsWith(`${preset}:${nonce}:`);
    lastFollow.current = key;
    c.smoothTime = moving ? 0.075 : 0.24;
    const who = preset === 'enemy' ? enemy : player;
    const livePose = poseOf(who, clock.t);
    const death = who ? deathTime(detail, who) : null;
    const p = livePose ?? (who && death !== null && clock.t >= death ? deathPose(who.track, death) : null);
    if (!p) {
      const anchor = poseOf(who === enemy ? player : enemy, clock.t) ?? poseOf(who, anchorT) ?? poseOf(who === enemy ? player : enemy, anchorT);
      // With no recorded pose to aim at, keep the current camera instead of looking at the origin.
      if (!anchor) return;
      const { x, y, z } = anchor;
      void c.setLookAt(x - 6, y - 8, z + 12, x, y, z + 0.8, !reduced);
      return;
    }
    if (!livePose || p.yaw === null) {
      // A death pose or unrecorded heading is not a POV. Show the position from above.
      void c.setLookAt(p.x - 4, p.y - 6, p.z + 7, p.x, p.y, p.z + 0.8, !reduced);
      return;
    }
    const yaw = (p.yaw * Math.PI) / 180;
    const fx = Math.cos(yaw);
    const fy = Math.sin(yaw);
    if (preset === 'chase') {
      void c.setLookAt(p.x - fx * 3.1 + fy * 1.05, p.y - fy * 3.1 - fx * 1.05, p.z + 2.6,
        p.x + fx * 5.5, p.y + fy * 5.5, p.z + EYE_HEIGHT, !reduced);
    } else {
      const ez = p.z + EYE_HEIGHT;
      const pitch = THREE.MathUtils.degToRad(p.pitch ?? p.lastPitch ?? 0);
      const dx = fx * Math.cos(pitch), dy = fy * Math.cos(pitch), dz = Math.sin(pitch);
      void c.setLookAt(p.x + dx * 0.07, p.y + dy * 0.07, ez + dz * 0.07,
        p.x + dx * 10, p.y + dy * 10, ez + dz * 10, !reduced);
    }
  }, -2);

  // Drei skips its own update when manual controls are disabled for a follow camera.
  useFrame((_, delta) => {
    const c = controls.current;
    if (c && !c.enabled) c.update(delta);
  }, -1);

  return (
    <CameraControls
      ref={controls}
      makeDefault
      enabled={preset === 'orbit' || preset === 'overhead'}
      minDistance={3.5}
      maxDistance={400}
      minPolarAngle={0}
      maxPolarAngle={Math.PI * 0.5}
      touches={{
        one: CameraControlsImpl.ACTION.TOUCH_ROTATE,
        two: CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK,
        three: CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK,
      }}
    />
  );
}
