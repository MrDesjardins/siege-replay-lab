import { activityAt, annotationKey, candidateView, readEffects, replayActivity, seekActivity, unsupportedNotice, type Effect } from '../lib/replayActivity';
import { FLOOR_SCHEMA } from '../lib/floorSchema';
import { automaticOpenings, restoreMarks } from '../roundRecap/destruction';
import { buildRecapRound } from '../roundRecap/model';
import { reviewedPlan, roomAt, uncertainWallColor, uncertainWallLegend } from '../aim/theater/reviewedPlan';
import { hasWebGL } from '../lib/webgl';
import { activeSetupPair, exitSetupComparison, inheritSetupReturnView, findSetups, onSheet, pickSetupChoice, reconcileSetupComparison, setupComparisonReturn, setupProjection, type Setup, type SetupComparison, type SetupCueCandidate } from '../lib/setupReview';
import { SetupCard } from './SetupCard';
import { SetupReview } from './SetupReview';
import { drawActivity } from './drawActivity';
import { ReplayActivityMenu } from './ReplayActivityMenu';
import { healthAt } from '../lib/health';
import { stanceAt, timedStance, type Stance, type StanceReading } from '../lib/stance';
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent,
} from 'react';
import type {
  BlueprintCalibration, CoachingFinding, NativeEvent, NativeGadgetCandidate, NativePayload, NativePlayer, NativeRound,
} from '../types';
import {
  availableFloors,
  clockLabel,
  deathTimes,
  eliminationPoint,
  fallbackFloor, floorBounds,
  floorForZ,
  headingVector,
  isAlive,
  isTrustedEliminationTime,
  nativeEventLocation,
  nativeEventLocationLabel,
  nativeLifeState,
  plantTime,
  plantedDefuserLocation,
  poseRendered,
  projectBounds,
  roundDuration,
  sampleAt,
  sampleAtHeld,
  sampleTrack,
  speedAt,
  teamColor,
  timelineMarkers,
  trailSegments,
  type NativeProjection,
} from '../lib/nativeTracks';
import { fetchCalibration, saveCalibration } from '../api';
import { getMap3D } from '../aim/data';
import { RoomLabelCredit } from './RoomLabelCredit';
import { roomLabels } from '../lib/roomLabels';
import { defaultCameras, DEFAULT_CAMERA_CREDIT } from '../lib/defaultCameras';
import { drawPlan, drawRoomLabels, drawsVector, planPalette, replayPlan, vectorPlan } from '../lib/vectorPlan';
import { useLightScheme, usePlanArt } from '../lib/usePlanArt';
import type { Map3D } from '../aim/types';
import { blueprintMap, resolveBlueprintMap } from '../lib/blueprintMaps';
import { matchMap } from '../lib/matchMap';
import { registeredReplayBands, registeredReplayFloor, registeredSheetFloor, sheetTransform } from '../lib/replayFloorPlan';
import { plantWindow } from '../lib/reviewModel';
import { recorderTeam, teamRelation } from '../lib/teamLabels';
import { teamFloorTimeline } from '../lib/enemyReel';
import { TimelineMarkers } from './TimelineMarkers';
import { HEAT_GRADIENT, heatCellAt, heatCellRect, heatColor, heatValue, type HeatmapLayer } from '../lib/heatmapCells';
import './NativeReplay.css';

const FALLBACK_W = 920;
const FALLBACK_H = 560;
const PAD = 38;
const EVENT_OVERLAY_SECONDS = 0.8;

function cssVar(element: HTMLElement, name: string, fallback: string): string {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return value || fallback;
}

function darkInk(color: string): boolean {
  const match = color.match(/^#([0-9a-f]{6})$/i);
  if (!match) return false;
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  side: string | null,
  x: number,
  y: number,
  color: string,
  emphasis: boolean,
  interpolated: boolean,
) {
  ctx.beginPath();
  if (side === 'Attack') {
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x + 8, y + 7);
    ctx.lineTo(x - 8, y + 7);
    ctx.closePath();
  } else if (side === 'Defense') {
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
  } else {
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + 8, y);
    ctx.lineTo(x, y + 8);
    ctx.lineTo(x - 8, y);
    ctx.closePath();
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.setLineDash(interpolated ? [3, 2] : []);
  ctx.lineWidth = emphasis ? 2.6 : 1.2;
  ctx.strokeStyle = emphasis ? '#ffffff' : 'rgba(0,0,0,0.45)';
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawHeading(ctx: CanvasRenderingContext2D, x: number, y: number, heading: number,
  stale = false) {  const { dx, dy } = headingVector(heading);
  const length = 22;
  const tipX = x + dx * length;
  const tipY = y + dy * length;
  ctx.save();
  ctx.setLineDash(stale ? [4, 3] : []);
  ctx.beginPath();
  ctx.moveTo(x + dx * 8, y + dy * 8);
  ctx.lineTo(tipX, tipY);
  ctx.strokeStyle = stale ? 'rgba(160,180,200,0.55)' : 'rgba(160,180,200,0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const left = Math.atan2(dy, dx) + Math.PI * 0.82;
  const right = Math.atan2(dy, dx) - Math.PI * 0.82;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX + Math.cos(left) * 7, tipY + Math.sin(left) * 7);
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX + Math.cos(right) * 7, tipY + Math.sin(right) * 7);
  ctx.stroke();
  ctx.restore();
}

interface Rect { x: number; y: number; w: number; h: number }

/** A small backed, contrasting stance mark beside a supported current position. */
function drawStanceGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, stance: Stance) {
  const w = 14;
  const h = 14;
  const bx = x - w / 2;
  const by = y - h / 2;
  ctx.save();
  // Backed badge keeps the glyph legible over map art and other markers.
  ctx.fillStyle = 'rgba(12, 20, 31, 0.86)';
  ctx.strokeStyle = 'rgba(231,237,245,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, w, h, 3);
  } else {
    ctx.rect(bx, by, w, h);
  }
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#f2f6fb';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (stance === 'standing') {
    ctx.moveTo(x, y - 3.5); ctx.lineTo(x, y + 3.5);
  } else if (stance === 'crouched') {
    ctx.moveTo(x - 3.5, y - 2.5); ctx.lineTo(x, y + 2.5); ctx.lineTo(x + 3.5, y - 2.5);
  } else {
    ctx.moveTo(x - 4.5, y); ctx.lineTo(x + 4.5, y);
  }
  ctx.stroke();
  ctx.restore();
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  strong: boolean,
  ink: string,
  paper: string,
) {
  ctx.fillStyle = paper;
  ctx.globalAlpha = strong ? 0.94 : 0.8;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 4);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = strong ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.15)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = strong ? '600 12px ui-sans-serif, system-ui, sans-serif' : '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(text, x + 4, y + height - 5);
}

function drawBadge(ctx: CanvasRenderingContext2D, index: number, x: number, y: number, ink: string, paper: string) {
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fillStyle = paper;
  ctx.globalAlpha = 0.95;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index), x, y + 0.5);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

function drawEventMarker(ctx: CanvasRenderingContext2D, x: number, y: number, accent: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.strokeStyle = '#0b1118';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0b1118';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export interface NativeReplayProps {
  round: NativeRound;
  payload: NativePayload;
  fileRevision?: string;
  matchId: string | null;
  build?: string | null;
  mapLabel?: string | null;
  time: number;
  onTime: (value: number) => void;
  playing: boolean;
  onPlaying: (value: boolean) => void;
  speed: number;
  onSpeed: (value: number) => void;
  floor: string | null;
  onFloor: (value: string | null) => void;
  /** Seek and floor in one update, so the seek is not rejected by a stale hash. */
  onEventBack?: (value: number, floor: string | null, eventIndex?: number | null) => void;
  focus: string | null;
  onFocus: (value: string) => void;
  highlight: string[];
  /** The selected coaching finding, kept beside the phone map. */
  finding?: CoachingFinding | null;
  /** Provide a fresh event object to request another jump to the same event. */
  locatedEvent?: NativeEvent | null;
  /** Increments on a manual seek so an open comparison leaves its framing. */
  manualSeek?: number;
  plantReveal?: { round: NativeRound } | null;
  onManualSeek?: () => void;
  setupCue?: {
    key: string;
    eventIndex: number | null;
    eventT: number;
    /** Null starts from the nearest earlier placement (a finding). */
    candidate: SetupCueCandidate | null;
    onApplied?: () => void;
  } | null;
  setupReview?: {
    event: NativeEvent;
    eventIndex: number | null;
    revision?: string;
    onApproach: (end: number) => void;
    onRecap: (pair: Setup, time: number, back: {
      time: number; floor: string | null; view: { k: number; dx: number; dy: number };
      fit: 'floor' | 'all'; eventIndex: number | null;
    }) => void;
    tools: (pair: Setup, choices: readonly Setup[]) => React.ReactNode;
  };
  /** Restore pan, zoom and fit when returning from the 3D cut. */
  setupView?: {
    key: string;
    view: { k: number; dx: number; dy: number };
    fit: 'floor' | 'all';
    onApplied?: () => void;
  } | null;
  /** Tells the workspace whether a setup comparison is currently framing the map. */
  onSetupActiveChange?: (active: boolean) => void;
  /** The match strip owns the clock and transport in the workspace. */
  chrome?: boolean;
  /** Match Review keeps the same canvas and native time/floor in all three views. */
  display?: 'Native' | 'Blueprint' | 'Tracks';
  transport?: React.ReactNode;
  onFitFloor?: () => void;
  /** Coaching occupancy layer drawn under the players; null hides it. */
  heatmap?: HeatmapLayer | null;
  heatmapRegistration?: string | null;
  /** Shows the map's Heatmap toggle when provided. */
  heatmapOn?: boolean;
  onHeatmapToggle?: (on: boolean) => void;
  /** Scope and phase pickers shown inside the on-map heatmap legend. */
  heatmapControls?: React.ReactNode;
  /**
   * Draw at exactly this canvas size with a device pixel ratio of 1, for the
   * enemy 2D reel recorder. Hover and drag state are ignored.
   */
  fixedSize?: { w: number; h: number; top?: number };
  /**
   * When the focused player has no position (attackers during prep), follow
   * the floor where this team's players and likely drones are instead of the
   * site floor. Used by the enemy 2D reel.
   */
  followTeam?: number;
}

/** A two-point calibration fits a scale per axis, so both pixel deltas must be non-zero. */
function worldFromPixelValid(calibration: BlueprintCalibration): boolean {
  const [[u0, v0], [u1, v1]] = calibration.pixels;
  return Math.abs(u1 - u0) >= 1e-6 && Math.abs(v1 - v0) >= 1e-6;
}

export function NativeReplay({
  round, payload, fileRevision, matchId, build, mapLabel, time, onTime, playing, onPlaying,
  speed, onSpeed, floor, onFloor, onEventBack, focus, onFocus, highlight, finding = null, locatedEvent = null,
  manualSeek = 0, plantReveal, onManualSeek, setupCue = null, setupReview, setupView = null, onSetupActiveChange,
  chrome = true, display, transport,
  heatmap = null, heatmapRegistration = null, heatmapOn = false, onHeatmapToggle, heatmapControls, fixedSize, followTeam,
}: NativeReplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [measuredSize, setSize] = useState({ w: FALLBACK_W, h: FALLBACK_H });
  const size = fixedSize ?? measuredSize;
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoverCluster, setHoverCluster] = useState<string[]>([]);
  const [heatHover, setHeatHover] = useState<{ x: number; y: number; dwellS: number } | null>(null);
  const [planMode, setPlanMode] = useState<'registered' | 'sheet' | 'off'>('registered');
  const [planOpacity, setPlanOpacity] = useState(0.66);
  // Null follows the registered sheet for the floor in view; a pick in the calibration panel overrides it.
  const [sheetPick, setSheet] = useState<number | null>(null);
  const [calibration, setCalibration] = useState<BlueprintCalibration | null>(null);
  const [calibrationError, setCalibrationError] = useState<string | null>(null);
  const [loadedSheet, setImage] = useState<{ src: string; image: HTMLImageElement } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [mapResult, setMapResult] = useState<{ slug: string; map: Map3D | null } | null>(null);
  const [mapSheet, setMapSheet] = useState<{ src: string; image: HTMLImageElement | null } | null>(null);
  const [pendingPixels, setPendingPixels] = useState<[number, number][]>([]);
  const [pendingWorld, setPendingWorld] = useState<string[][]>([['0', '0'], ['0', '0']]);
  const [saving, setSaving] = useState(false);
  const [fitMode, setFitMode] = useState<'floor' | 'all'>('floor');
  const [view, setView] = useState({ k: 1, dx: 0, dy: 0 });
  const dragRef = useRef<{ id: number; x: number; y: number; dx: number; dy: number } | null>(null);
  const dragged = useRef(false);
  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 0.89;
      setView(previous => ({ ...previous, k: Math.min(6, Math.max(0.6, previous.k * factor)) }));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const duration = roundDuration(round);
  const blueprint = resolveBlueprintMap(mapLabel ?? payload.match.map, round.site)?.map
    ?? blueprintMap(matchMap(payload).slug);
  const slug = blueprint?.slug ?? null;
  // Coaching uses this same component, so registration must load for both the
  // Match Review views and the coaching Follow map. Guarding it on `display`
  // left coaching on the coarse decoded z bands (Lair collapsed to "Roof") and
  // drew unlabelled preparation cells.
  const geometrySlug = matchMap(payload).slug ?? slug;
  const geometry = mapResult?.slug === geometrySlug ? mapResult.map : undefined;
  const [showActivity, setShowActivity] = useState(true);
  const [origin, setOrigin] = useState<{ key: string; time: number; floor: string | null } | null>(null);
  const [jumpTarget, setJumpTarget] = useState<NativeGadgetCandidate | null>(null);
  const [tool, setTool] = useState<Effect['kind'] | null>(null);
  const [effectDuration, setEffectDuration] = useState(5);
  const [effectRevision, setEffectRevision] = useState(0);
  const [storageError, setStorageError] = useState(false);
  const effectKey = annotationKey('effect', matchId, round.number, geometry?.map, fileRevision ?? payload);
  useEffect(() => { setOrigin(null); }, [effectKey]);
  const wallKey = annotationKey('wall', matchId, round.number, geometry?.map, payload);
  const effects = useMemo(() => readEffects(effectKey, geometry, duration), [effectKey, geometry, duration, effectRevision]);
  const saveEffects = (next: Effect[]) => {
    try {
      sessionStorage.setItem(effectKey, JSON.stringify(next.map(effect => ({ ...effect, floorSchema: FLOOR_SCHEMA }))));
      setEffectRevision(v => v + 1);
      setStorageError(false);
    } catch { setStorageError(true); }
  };
  const activityEnabled = display === 'Native' && showActivity;
  const model = useMemo(() => activityEnabled ? buildRecapRound({ number: round.number }, round) : null, [round, activityEnabled]);
  const activity = useMemo(() => model && replayActivity(fixedSize
    ? { ...model, gadgetCandidates: undefined } : model), [model, fixedSize]);
  const changes = useMemo(() => {
    if (!geometry || !model) return [];
    const auto = automaticOpenings(geometry, model);
    try { return auto.concat(restoreMarks(geometry, duration, JSON.parse(sessionStorage.getItem(wallKey) ?? '[]'))); }
    catch { return auto; }
  }, [geometry, model, wallKey, duration]);
  const registeredBands = useMemo(() => registeredReplayBands(geometry), [geometry]);
  const floors = useMemo(() => registeredBands.length ? [...registeredBands, { name: 'Outside bands', zMin: -Infinity, zMax: Infinity }]
    : payload.bounds.floors ?? [], [registeredBands, payload.bounds.floors]);
  const floorChoices = useMemo(() => registeredBands.length ? floors.map(band => band.name) : availableFloors(payload), [floors, payload, registeredBands]);
  const deaths = useMemo(() => deathTimes(round), [round]);
  const plantT = useMemo(() => plantTime(round), [round]);
  const defuser = useMemo(() => display === 'Native' && !fixedSize ? plantedDefuserLocation(round, floors) : null,
    [round, floors, display, fixedSize]);
  const liveDefuser = defuser && time >= defuser.t && time <= duration ? defuser : null;
  const cleanedTracks = useMemo(() => {
    const out: Record<string, ReturnType<typeof sampleTrack>> = {};
    for (const [name, track] of Object.entries(round.tracks ?? {})) out[name] = sampleTrack(track);
    return out;
  }, [round]);

  const teamFloorAt = useMemo(() => followTeam === undefined ? null : teamFloorTimeline({
    team: followTeam, players: round.players, tracks: cleanedTracks, drones: activity?.tracks ?? [], floors, duration,
  }), [followTeam, round.players, cleanedTracks, activity, floors, duration]);

  const effectiveFloor = useMemo(() => {
    if (floor && floorChoices.includes(floor)) return floor;
    if (locatedEvent && time >= locatedEvent.t && time - locatedEvent.t <= EVENT_OVERLAY_SECONDS) {
      const eventFloor = nativeEventLocation(round, locatedEvent, floors)?.floor;
      if (eventFloor && floorChoices.includes(eventFloor)) return eventFloor;
    }
    const point = focus ? sampleAtHeld(cleanedTracks[focus], time, floors) : null;
    if (point?.floor) return point.floor;
    const teamFloor = teamFloorAt?.(time);
    if (teamFloor && floorChoices.includes(teamFloor)) return teamFloor;
    return fallbackFloor(floorChoices, round.site);
  }, [floor, focus, cleanedTracks, time, floors, floorChoices, locatedEvent, round, teamFloorAt]);
  const setupEvent = setupReview?.event;
  const setups = useMemo(() => setupEvent && activityEnabled && !fixedSize
    ? findSetups(round, setupEvent, floors, fileRevision, setupReview?.revision) : null,
    [round, setupEvent, floors, fileRevision, setupReview?.revision, activityEnabled, fixedSize]);
  const [comparison, setComparison] = useState<SetupComparison | null>(null);
  const [restore, setRestore] = useState<SetupComparison | null>(null);
  const webgl = useMemo(() => hasWebGL(), []);
  const pair = activeSetupPair(comparison, setups?.allChoices, time, floor);
  const locked = pair;
  useEffect(() => {
    setComparison(previous => {
      const next = reconcileSetupComparison(previous, setups?.allChoices);
      return next?.active && !locked ? exitSetupComparison(next) : next;
    });
  }, [locked, setups]);
  useEffect(() => {
    onSetupActiveChange?.(Boolean(comparison?.active));
  }, [comparison?.active, onSetupActiveChange]);
  const appliedCue = useRef<string | null>(null);
  const setupCueRef = useRef(setupCue);
  setupCueRef.current = setupCue;
  const manualSeekSeen = useRef(manualSeek);
  /** A choice the viewer made wins over a cue that is still waiting. */
  const consumePendingCue = () => {
    const pending = setupCueRef.current;
    if (pending) { appliedCue.current = pending.key; pending.onApplied?.(); }
  };
  useEffect(() => {
    setComparison(null);
    setRestore(null);
    // A seed that is still waiting may start again for the new source.
    appliedCue.current = null;
  }, [matchId, round.number, fileRevision]);
  useEffect(() => {
    if (manualSeek === manualSeekSeen.current) return;
    manualSeekSeen.current = manualSeek;
    setComparison(previous => exitSetupComparison(previous));
    consumePendingCue();
  }, [manualSeek]);
  useEffect(() => {
    if (playing) consumePendingCue();
  }, [playing]);
  useEffect(() => { if (!setupCue) appliedCue.current = null; }, [setupCue]);
  useEffect(() => {
    // Wait for the registered floor bands before choosing a placement: a cue
    // applied against fallback bands can pick the wrong floor and exit.
    if (!setupCue || !setups || !setupEvent || (geometrySlug && geometry === undefined)) return;
    if (appliedCue.current === setupCue.key || playing) return;
    if (setupEvent.feedIndex !== setupCue.eventIndex || Math.abs(setupEvent.t - setupCue.eventT) > 0.01) {
      appliedCue.current = setupCue.key; setupCue.onApplied?.(); return;
    }
    const match = pickSetupChoice(setups.allChoices, setupCue.candidate);
    if (!match) {
      // A finding-started Rewind with no placement leaves the panel's own reason on screen.
      appliedCue.current = setupCue.key;
      setupCue.onApplied?.();
      return;
    }
    appliedCue.current = setupCue.key;
    // Capture the view the viewer had before the cue, like a manual Rewind.
    const next: SetupComparison = { pair: match, start: match.candidate.time, end: match.candidate.time,
      time: match.event.t, floor, view, fit: fitMode,
      eventIndex: setupCue.eventIndex ?? setupReview?.eventIndex ?? null, active: true };
    // Functional: a round change queues a reset that must win over the old view.
    setComparison(previous => inheritSetupReturnView(previous, next));
    seekActivity(match.candidate.time, match.floor, { onEventBack, onTime, onFloor, onPlaying });
    canvasRef.current?.focus({ preventScroll: true });
    // Consume the seed once applied so Back or a remount cannot replay it.
    setupCue.onApplied?.();
  }, [setupCue, setups, setupEvent, fitMode, onEventBack, onTime, onFloor, onPlaying, playing, setupReview?.eventIndex, matchId, round.number, fileRevision, geometrySlug, geometry, floor, view]);
  const subject = hovered ?? focus ?? payload.match.recordingPlayer;
  const current = subject && sampleAt(cleanedTracks[subject], time, floors);
  const room = current && current.floor === effectiveFloor && subject && isAlive(subject,time,deaths)
    ? roomAt(geometry, effectiveFloor, current.x, current.y) : null;
  const floorLabel = effectiveFloor ?? 'Floor unavailable';
  const plan = registeredReplayFloor(geometry, floors.find((band) => band.name === effectiveFloor));
  const offSheet = !!locked && (!onSheet(plan?.imageCorners, locked.candidate) || !onSheet(plan?.imageCorners, locked.point));
  const edges = useMemo(() => {
    if (!geometry || !plan || plan.name === 'Roof') return [];
    const { rails, sills, passages, uncertain } = reviewedPlan(geometry,plan,plan);
    return [
      ...[...rails,...sills].map(span => ({ ...span, style: 'edge' })),
      ...passages.map(span => ({ ...span, thickness: .1, style: 'passage' })),
      ...uncertain.map(span => ({ ...span, style: 'uncertain' })),
    ];
  }, [geometry,plan]);
  const planAsset = plan?.image;
  const planImage = mapSheet?.src === planAsset ? mapSheet?.image ?? null : null;
  const [art, setArt] = usePlanArt(geometry?.map);
  const light = useLightScheme();
  const planImageMissing = mapSheet?.src === planAsset && !mapSheet?.image;
  const vector = useMemo(() => geometry && plan && drawsVector(art, plan, planImageMissing)
    ? vectorPlan(geometry, geometry.floors.indexOf(plan), { site: round.site }) : null, [art, geometry, plan, planImageMissing, round.site]);
  const planProjected = Boolean(vector || (planImage && sheetTransform(plan?.imageCorners, (x, y) => [x, y])));
  /** The registered plan is on the canvas only in Registered plan mode; Sheet and Off fall back to the track grid. */
  const registeredShown = !offSheet && planMode === 'registered' && planProjected;
  const canMark = activityEnabled && registeredShown && geometry?.registration.status === 'fitted' && !playing;
  useEffect(() => { setTool(null); }, [effectKey, effectiveFloor, canMark]);
  const sheet = sheetPick ?? plan?.sheet ?? 1;
  const activeCalibration = calibration && calibration.map === slug && calibration.sheet === sheet ? calibration : null;
  /**
   * Every sheet of a registered map shares one image frame, so the chosen sheet can reuse the
   * map's own registered corners. Unregistered maps carry placeholder corners and get none.
   */
  const registeredSheet = geometrySlug === slug ? registeredSheetFloor(geometry, sheet) : null;
  const sheetAsset = !slug ? null
    : activeCalibration ? `/blueprints/${slug}-${activeCalibration.sheet}.jpg`
    : registeredSheet ? registeredSheet.image ?? `/blueprints/${slug}-${sheet}.jpg` : null;
  const image = loadedSheet && loadedSheet.src === sheetAsset ? loadedSheet.image : null;
  const approximate = geometry?.registration.status === 'approximate';

  useEffect(() => {
    if (!geometrySlug) return;
    let active = true;
    getMap3D(geometrySlug).then((map) => { if (active) setMapResult({ slug: geometrySlug, map }); },
      () => { if (active) setMapResult({ slug: geometrySlug, map: null }); });
    return () => { active = false; };
  }, [geometrySlug]);

  useEffect(() => {
    if (!planAsset) return;
    const next = new Image();
    next.onload = () => setMapSheet({ src: planAsset, image: next });
    next.onerror = () => setMapSheet({ src: planAsset, image: null });
    next.src = planAsset;
    return () => { next.onload = null; next.onerror = null; };
  }, [planAsset]);

  const sheetFloorName = blueprint?.sheets.find((entry) => entry.sheet === sheet)?.floor;
  const sheetLabel = `sheet ${sheet}${sheetFloorName ? ` (${sheetFloorName})` : ''}`;
  const manualShown = planMode === 'sheet' && Boolean(image && activeCalibration && worldFromPixelValid(activeCalibration));
  const registeredSheetShown = planMode === 'sheet' && !activeCalibration && Boolean(image && registeredSheet);
  const shownSheetFloor = manualShown ? sheetFloorName : registeredSheetShown ? registeredSheet?.name : null;
  const camerasNoteId = useId();
  const cameras = useMemo(() => display === 'Native' && !fixedSize && !offSheet
    ? defaultCameras(geometry, registeredShown ? plan : registeredSheetShown ? registeredSheet : null) : [],
  [display, fixedSize, offSheet, geometry, registeredShown, plan, registeredSheetShown, registeredSheet]);
  const heatBlock = !heatmap || !heatmap.available ? null
    : geometrySlug && geometry === undefined ? 'Checking map floor alignment…'
    : heatmapRegistration !== (registeredBands.length ? geometrySlug : null) ? 'Heatmap floor bands do not match the replay map.'
    : (manualShown || registeredSheetShown) && shownSheetFloor !== effectiveFloor
      ? 'Heatmap hidden: the selected sheet does not match the replay floor.' : null;
  const visibleHeatmap = heatBlock ? null : heatmap;
  const heatCells = useMemo(
    () => visibleHeatmap ? visibleHeatmap.cells.filter(cell => cell.floor === effectiveFloor) : [],
    [visibleHeatmap, effectiveFloor],
  );
  const heatFloor = visibleHeatmap?.floors.find(entry => entry.floor === effectiveFloor) ?? null;
  const planStatus = offSheet ? 'Track grid · no aligned sheet at these points' : planMode === 'off' ? 'Plan off · track grid'
    : planMode === 'sheet' ? (
      !slug ? 'Track grid · no blueprint sheet is known for this map'
      : manualShown ? `Manually calibrated sheet ${calibration!.sheet} · scale/offset fit, not a registered alignment`
      : registeredSheetShown ? `Ubisoft ${sheetLabel} · ${approximate ? 'approximately aligned' : 'registered'} map alignment`
      : sheetAsset && imageFailed ? `Track grid · ${sheetLabel} image unavailable`
      : sheetAsset ? `Track grid · loading ${sheetLabel}…`
      : `Track grid · this map has no registered alignment and ${sheetLabel} has no saved manual calibration; calibrate it below the map`)
    : planProjected ? `${geometry?.registration.status === 'approximate' ? 'Approximately aligned' : 'Registered'} ${vector ? 'vector' : 'Ubisoft'} plan · ${plan?.name}`
    : geometrySlug && geometry === undefined ? 'Track grid · checking for a registered plan…'
    : planAsset && mapSheet?.src !== planAsset ? 'Track grid · loading the floor plan…'
    : planAsset && !planImage ? 'Track grid · registered sheet image unavailable'
    : 'Track grid · no aligned sheet for this floor';

  const eventPoint = useMemo(
    () => locatedEvent ? nativeEventLocation(round, locatedEvent, floors) : null,
    [round, locatedEvent, floors],
  );
  const eventFloor = eventPoint?.floor ?? null;
  const visibleEventPoint = locatedEvent && eventPoint && eventFloor && eventFloor === effectiveFloor
    && time >= locatedEvent.t && time - locatedEvent.t <= EVENT_OVERLAY_SECONDS ? eventPoint : null;
  const visibleDefuser = liveDefuser && liveDefuser.floor === effectiveFloor
    && (!shownSheetFloor || shownSheetFloor === effectiveFloor) ? liveDefuser : null;

  const bounds = useMemo(() => {
    const fitted = fitMode === 'all' ? payload.bounds : floorBounds(payload, round, effectiveFloor, floors);
    // Reference points and packets can fall outside the tracked footprint of this floor.
    const points = [...cameras];
    if (eventPoint && eventPoint.floor === effectiveFloor) points.push([eventPoint.x, eventPoint.y]);
    if (defuser && defuser.floor === effectiveFloor) points.push([defuser.x, defuser.y]);
    if (!points.length) return fitted;
    return {
      x: [Math.min(fitted.x[0], ...points.map(p => p[0])), Math.max(fitted.x[1], ...points.map(p => p[0]))] as [number, number],
      y: [Math.min(fitted.y[0], ...points.map(p => p[1])), Math.max(fitted.y[1], ...points.map(p => p[1]))] as [number, number],
    };
  }, [fitMode, payload, round, effectiveFloor, eventPoint, defuser, floors, cameras]);

  // The reel recorder keeps the top band free for its title.
  const reserveTop = fixedSize?.top ?? 0;
  const baseProjection = useMemo(
    () => projectBounds(bounds, size.w, size.h - reserveTop, PAD),
    [bounds, size.w, size.h, reserveTop],
  );

  const projection = useMemo<NativeProjection>(() => {
    if (locked) return setupProjection(locked, size.w, size.h);
    const cx = size.w / 2;
    const cy = (size.h - reserveTop) / 2;
    const k = view.k;
    return {
      ...baseProjection,
      scale: baseProjection.scale * k,
      px: (x: number) => cx + (baseProjection.px(x) - cx) * k + view.dx,
      py: (y: number) => cy + (baseProjection.py(y) - cy) * k + view.dy + reserveTop,
    };
  }, [baseProjection, size.w, size.h, view, reserveTop, locked]);

  const revealPlant = useCallback(() => {
    setView({ k: 1, dx: 0, dy: 0 });
    setFitMode('floor');
    setSheet(null);
    setPlanMode('registered');
  }, []);
  useLayoutEffect(() => {
    if (plantReveal) revealPlant();
  }, [plantReveal, revealPlant]);
  const defuserInFrame = visibleDefuser && projection.px(visibleDefuser.x) >= 12
    && projection.px(visibleDefuser.x) <= size.w - 12 && projection.py(visibleDefuser.y) >= 12
    && projection.py(visibleDefuser.y) <= size.h - 12;

  useLayoutEffect(() => {
    setHeatHover(null);
  }, [projection, visibleHeatmap, effectiveFloor]);

  useEffect(() => {
    setHovered(null);
    setHoverCluster([]);
  }, [round.number, effectiveFloor]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setSize({ w: Math.max(240, Math.round(rect.width)), h: Math.max(220, Math.round(rect.height)) });
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  const pendingSetupView = useRef<{ view: { k: number; dx: number; dy: number }; fit: 'floor' | 'all' } | null>(null);
  const appliedSetupView = useRef<string | null>(null);
  useEffect(() => {
    const restoreView = pendingSetupView.current;
    if (restoreView) {
      pendingSetupView.current = null;
      setFitMode(restoreView.fit);
      setView(restoreView.view);
      return;
    }
    setView({ k: 1, dx: 0, dy: 0 });
  }, [effectiveFloor, fitMode, round.number]);

  useEffect(() => {
    if (!locatedEvent) return;
    dragRef.current = null;
    setFitMode('floor');
    setView({ k: 1, dx: 0, dy: 0 });
  }, [locatedEvent]);

  useEffect(() => {
    if (!setupView) { appliedSetupView.current = null; return; }
    // Wait for registered floor bands so the floor settle does not reset the
    // restored pan and zoom right after it is applied.
    if (geometrySlug && geometry === undefined) return;
    if (appliedSetupView.current === setupView.key) return;
    appliedSetupView.current = setupView.key;
    pendingSetupView.current = setupView.fit !== fitMode ? { view: setupView.view, fit: setupView.fit } : null;
    setFitMode(setupView.fit);
    setView(setupView.view);
    setupView.onApplied?.();
  }, [setupView?.key, geometrySlug, geometry, fitMode]);

  useEffect(() => {
    if (!restore) return;
    if (geometrySlug && geometry === undefined) return;
    setView(restore.view);
    setRestore(null);
  }, [restore, geometrySlug, geometry]);

  // A jump can also change the floor. Pan once, after that floor's fit reset.
  useEffect(() => {
    if (!jumpTarget) return;
    const band = floorForZ(jumpTarget.z, floors);
    if (activity?.candidates.includes(jumpTarget)) {
      if (band && band !== effectiveFloor) return;
      setView(candidateView(jumpTarget, baseProjection, size.w, size.h));
    }
    setJumpTarget(null);
  }, [jumpTarget, activity, floors, effectiveFloor, baseProjection, size.w, size.h]);

  useEffect(() => { setSheet(null); }, [effectiveFloor, slug]);

  useEffect(() => {
    setPendingPixels([]);
    setPendingWorld([['0', '0'], ['0', '0']]);
  }, [planMode, slug, sheet]);

  useEffect(() => {
    if (planMode !== 'sheet' || !matchId || !slug) {
      setCalibration(null);
      return;
    }
    let cancelled = false;
    fetchCalibration(matchId, slug, build, sheet)
      .then((value) => { if (!cancelled) { setCalibration(value); setCalibrationError(null); } })
      .catch((error) => {
        if (cancelled) return;
        setCalibration(null);
        setCalibrationError(
          typeof error === 'object' && error && 'status' in error && (error as { status: number }).status === 404
            ? null
            : 'Could not load the saved calibration.',
        );
      });
    return () => { cancelled = true; };
  }, [planMode, matchId, slug, build, sheet]);

  useEffect(() => {
    setImage(null);
    setImageFailed(false);
    if (planMode !== 'sheet' || !sheetAsset) return;
    const next = new Image();
    next.onload = () => { setImage({ src: sheetAsset, image: next }); setImageFailed(false); };
    next.onerror = () => { setImage(null); setImageFailed(true); };
    next.src = sheetAsset;
    return () => { next.onload = null; next.onerror = null; };
  }, [planMode, sheetAsset]);

  const worldFromPixel = useCallback((u: number, v: number): [number, number] | null => {
    if (!activeCalibration) return null;
    const [[u0, v0], [u1, v1]] = activeCalibration.pixels;
    const [[wx0, wy0], [wx1, wy1]] = activeCalibration.world;
    const du = u1 - u0;
    const dv = v1 - v0;
    if (Math.abs(du) < 1e-6 || Math.abs(dv) < 1e-6) return null;
    const sx = (wx1 - wx0) / du;
    const sy = (wy1 - wy0) / dv;
    return [wx0 + (u - u0) * sx, wy0 + (v - v0) * sy];
  }, [activeCalibration]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = fixedSize ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const width = size.w;
    const height = size.h;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ink = cssVar(canvas, '--text', '#e7edf5');
    const muted = cssVar(canvas, '--muted', '#93a4b8');
    const paper = cssVar(canvas, '--map-label-bg', 'rgba(6,10,16,0.9)');
    const mapBg = cssVar(canvas, '--map-bg', 'rgba(8,12,18,0.55)');
    const grid = cssVar(canvas, '--map-grid', 'rgba(255,255,255,0.06)');
    const footprintFill = cssVar(canvas, '--map-footprint', 'rgba(76,201,240,0.07)');
    const footprintLine = cssVar(canvas, '--map-footprint-line', 'rgba(76,201,240,0.14)');
    const labelInk = darkInk(paper) ? '#0b1118' : ink;
    const labelPaper = darkInk(paper) ? paper : paper;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = mapBg;
    ctx.fillRect(0, 0, width, height);

    if (offSheet) {
      // A comparison never moves a point onto the nearest room.
    } else if (planMode === 'registered' && vector) {
      drawPlan(ctx, replayPlan(vector, changes, time), planPalette(light), projection.scale, projection.px(0), projection.py(0), planOpacity);
    } else if (planMode === 'registered' && planImage && planProjected) {
      const transform = sheetTransform(plan?.imageCorners, (x, y) => [projection.px(x), projection.py(y)]);
      if (transform) {
        ctx.save();
        ctx.globalAlpha = planOpacity;
        ctx.transform(...transform);
        ctx.drawImage(planImage, 0, 0, 1, 1);
        ctx.restore();
        ctx.save();
        for (const {a,b,style,thickness} of edges) {
          ctx.beginPath();
          ctx.moveTo(projection.px(a[0]), projection.py(a[1]));
          ctx.lineTo(projection.px(b[0]), projection.py(b[1]));
          ctx.lineWidth = Math.max(3,projection.scale*(style === 'uncertain' ? thickness : .34));
          ctx.strokeStyle = '#25374b';
          ctx.stroke();
          ctx.lineWidth = 1.5;
          if (style !== 'passage') ctx.setLineDash([4,3]);
          ctx.strokeStyle = style === 'uncertain' ? uncertainWallColor : style === 'passage' ? '#73debc' : '#bad3dd';
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    } else if (registeredSheetShown && image && registeredSheet) {
      const transform = sheetTransform(registeredSheet.imageCorners, (x, y) => [projection.px(x), projection.py(y)]);
      if (transform) {
        ctx.save();
        ctx.globalAlpha = planOpacity;
        ctx.transform(...transform);
        ctx.drawImage(image, 0, 0, 1, 1);
        ctx.restore();
      }
    } else if (manualShown && image) {
      const corners = [
        worldFromPixel(0, 0), worldFromPixel(1, 0),
        worldFromPixel(1, 1), worldFromPixel(0, 1),
      ];
      if (corners.every((corner) => corner !== null)) {
        const xs = corners.map((corner) => projection.px((corner as [number, number])[0]));
        const ys = corners.map((corner) => projection.py((corner as [number, number])[1]));
        const x0 = Math.min(...xs);
        const y0 = Math.min(...ys);
        const w = Math.max(...xs) - x0;
        const h = Math.max(...ys) - y0;
        if (w > 0 && h > 0) {
          ctx.save();
          ctx.globalAlpha = planOpacity;
          ctx.drawImage(image, x0, y0, w, h);
          ctx.restore();
          ctx.strokeStyle = 'rgba(76,201,240,0.5)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x0, y0, w, h);
        }
      }
    }

    // The vector plan prints its own names; the official sheet image has none.
    const pictured = planMode === 'registered' && !vector && planImage && planProjected ? plan
      : registeredSheetShown ? registeredSheet : null;
    if (!offSheet && geometry && pictured) {
      drawRoomLabels(ctx, roomLabels(geometry, pictured), planPalette(light), projection.scale, projection.px(0), projection.py(0), planOpacity);
    }

    // Occupancy heat sits on the plan and under every trail and marker.
    if (heatCells.length) {
      const maxDwellS = heatFloor?.maxDwellS ?? 0;
      for (const item of heatCells) {
        const rect = heatCellRect(item, projection);
        ctx.fillStyle = heatColor(heatValue(item.dwellS, maxDwellS));
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    ctx.save();
    ctx.fillStyle = '#293443';
    ctx.strokeStyle = '#e1e8ef';
    ctx.lineWidth = 1.5;
    ctx.font = 'bold 9px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [x, y] of cameras) {
      const sx = projection.px(x), sy = projection.py(y);
      ctx.beginPath();
      ctx.roundRect(sx - 9, sy - 7, 17, 14, 3);
      ctx.moveTo(sx + 8, sy - 3);
      ctx.lineTo(sx + 12, sy - 5);
      ctx.lineTo(sx + 12, sy + 5);
      ctx.lineTo(sx + 8, sy + 3);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.fillStyle = '#fff';
      ctx.fillText('?', sx, sy);
      ctx.restore();
    }
    ctx.restore();

    if (!registeredShown) {
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      for (let x = PAD; x <= width - PAD; x += 46) {
        ctx.beginPath(); ctx.moveTo(x, PAD); ctx.lineTo(x, height - PAD); ctx.stroke();
      }
      for (let y = PAD; y <= height - PAD; y += 46) {
        ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(width - PAD, y); ctx.stroke();
      }
    }

    // Prep footprint cells only ever describe an observed cell, never a room.
    // They are shown only in the explicit Native view, only when no registered
    // plan supersedes them, and only when the decoded bands could attribute a
    // floor (registered bands disable them everywhere).
    const showFootprint = display === 'Native' && !registeredShown && registeredBands.length === 0;
    const footprint = showFootprint
      ? (payload.footprint ?? []).filter((cell) => cell.floor === effectiveFloor) : [];
    ctx.fillStyle = footprintFill;
    ctx.strokeStyle = footprintLine;
    const cellSize = 2 * projection.scale;
    for (const cell of footprint) {
      const x = projection.px(cell.x) - cellSize / 2;
      const y = projection.py(cell.y) - cellSize / 2;
      ctx.fillRect(x, y, cellSize, cellSize);
      ctx.strokeRect(x + 0.5, y + 0.5, cellSize - 2, cellSize - 2);
    }

    ctx.font = '600 13px ui-monospace, monospace';
    ctx.fillStyle = muted;
    ctx.fillText(`${round.number} · ${floorLabel} · ${clockLabel(time, plantT)}`, PAD, PAD - 12);

    const placed: (Rect & { text?: string })[] = [];
    const placedBadges: (Rect & { text?: string })[] = [];

    for (const event of display === 'Blueprint' || display === 'Tracks' ? [] : round.events ?? []) {
      if (event.type !== 'kill' || !isTrustedEliminationTime(event) || event.t > time) continue;
      const victim = eliminationPoint(round,event,'victim',floors);
      if (!victim) continue;
      if (victim.floor !== effectiveFloor) continue;
      const age = time - event.t;
      const alpha = Math.max(0.22, 1 - age / 22);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 2.4;
      const x = projection.px(victim.x);
      const y = projection.py(victim.y);
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
      ctx.stroke();
      ctx.restore();
    }

    for (const event of display === 'Blueprint' || display === 'Tracks' ? [] : round.events ?? []) {
      if (event.type !== 'kill' || !isTrustedEliminationTime(event)) continue;
      if (time < event.t || time - event.t > EVENT_OVERLAY_SECONDS || !event.killer || !event.victim) continue;
      const killer = eliminationPoint(round,event,'killer',floors);
      const victim = eliminationPoint(round,event,'victim',floors);
      if (!killer || !victim) continue;
      if (killer.floor !== effectiveFloor && victim.floor !== effectiveFloor) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,107,107,0.95)';
      ctx.shadowColor = 'rgba(255,107,107,0.9)';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(projection.px(killer.x), projection.py(killer.y));
      ctx.lineTo(projection.px(victim.x), projection.py(victim.y));
      ctx.stroke();
      ctx.restore();
      const crossFloor = killer.floor !== victim.floor;
      for (const [point, name, role] of [[killer, event.killer, 'killer'], [victim, event.victim, 'victim']] as const) {
        if (!crossFloor) continue;
        const x = projection.px(point.x);
        const y = projection.py(point.y);
        ctx.fillStyle = paper;
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        const text = `${name} · ${point.floor ?? 'unknown'} · ${role}`;
        ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
        const width = ctx.measureText(text).width + 10;
        const height = 18;
        const options: [number, number][] = [
          [8, -21], [8, 6], [-width - 8, -21], [-width - 8, 6],
          [8, -42], [8, 27], [-width - 8, -42], [-width - 8, 27],
        ];
        let target: Rect | null = null;
        for (const [ox, oy] of options) {
          const rect = { x: x + ox, y: y + oy, w: width, h: height };
          if (rect.x < 4 || rect.y < 4 || rect.x + rect.w > size.w - 4 || rect.y + rect.h > size.h - 4) continue;
          if (placed.some((other) => overlaps(rect, other))) continue;
          target = rect;
          break;
        }
        if (target) {
          drawLabel(ctx, text, target.x, target.y, width, height, true, labelInk, labelPaper);
          placed.push({ ...target, text });
        }
      }
    }

    for (const player of display === 'Blueprint' && registeredShown ? [] : round.players) {
      const samples = cleanedTracks[player.name];
      if (!samples || !isAlive(player.name, time, deaths)) continue;
      const segments = trailSegments(samples, time, floors, effectiveFloor, display === 'Tracks' ? 12 : 5,
        round.shellSwitches?.[player.name]);
      if (segments.length === 0) continue;
      const emphasized = highlight.includes(player.name) || player.name === focus;
      ctx.save();
      ctx.strokeStyle = teamColor(player.team);
      ctx.globalAlpha = emphasized ? 0.62 : 0.26;
      ctx.lineWidth = emphasized ? 3 : 1.6;
      ctx.setLineDash(player.team === 1 ? [5, 4] : []);
      for (const points of segments) {
        if (points.length < 2) continue;
        ctx.beginPath();
        points.forEach((point, index) => {
          const x = projection.px(point.x);
          const y = projection.py(point.y);
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }

    const rosterIndex = new Map(round.players.map((player, index) => [player.name, index + 1]));
    const currentPoints = new Map<string, ReturnType<typeof sampleAtHeld>>();
    const stanceFor = (name: string): StanceReading | null => {
      const life = nativeLifeState(round, name, time);
      return stanceAt(timedStance(round.stance?.[name]), time,
        life.state === 'eliminated' ? time : null);
    };
    const pointFor = (name: string) => {
      if (currentPoints.has(name)) return currentPoints.get(name) ?? null;
      const point = sampleAtHeld(cleanedTracks[name], time, floors);
      currentPoints.set(name, point);
      return point;
    };
    const candidates: NativePlayer[] = [];
    for (const player of round.players) {
      if (!isAlive(player.name, time, deaths)) continue;
      const point = pointFor(player.name);
      if (!point || point.floor !== effectiveFloor) continue;
      candidates.push(player);
    }
    const reserved: Rect[] = [];
    if (activity) {
      reserved.push(...placed);
      for (const player of candidates) {
        const point = pointFor(player.name)!;
        reserved.push({ x: projection.px(point.x)-13, y: projection.py(point.y)-13, w: 30, h: 30 });
      }
      const existing = reserved.length;
      drawActivity(ctx, projection, effectiveFloor, time,
        activityAt(activity, time, floors, effectiveFloor), registeredShown ? changes : [], effects, size, reserved, !vector);
      reserved.splice(0, existing);
    }
    for (const player of candidates) {
      const point = pointFor(player.name)!;
      const x = projection.px(point.x);
      const y = projection.py(point.y);
      const emphasized = highlight.includes(player.name) || player.name === focus;
      const color = teamColor(player.team);
      if (point.heading !== null && (display !== 'Blueprint' || !registeredShown) && display !== 'Tracks') {
        drawHeading(ctx, x, y, point.heading,
          point.headingSource !== 'observed' || point.positionSource === 'held');
      }
      drawShape(ctx, player.side, x, y, color, emphasized,
        point.interpolated || Boolean(point.held) || point.positionSource !== 'observed');
      const stance = stanceFor(player.name);
      if (stance) drawStanceGlyph(ctx, x + 12, y + 10, stance.stance);
      if (player.name === hovered) {
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    candidates.sort((a, b) => {
      const rank = (player: NativePlayer) => (
        (highlight.includes(player.name) ? 0 : 2) + (player.name === focus ? 0 : 1) + (player.name === hovered ? -1 : 0)
      );
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

    for (const player of candidates) {
      const point = pointFor(player.name);
      if (!point) continue;
      const x = projection.px(point.x);
      const y = projection.py(point.y);
      const emphasized = highlight.includes(player.name) || player.name === focus;
      const text = player.name;
      ctx.font = emphasized ? '600 12px ui-sans-serif, system-ui, sans-serif' : '12px ui-sans-serif, system-ui, sans-serif';
      const textWidth = ctx.measureText(text).width;
      let placedLabel = false;
      const offsets = emphasized || reserved.length ? [[12, -20], [12, 18], [-textWidth - 18, -20], [-textWidth - 18, 18]] : [[12, -20]];
      for (const [ox, oy] of offsets) {
        const rect: Rect = { x: x + ox - 2, y: y + oy - 2, w: textWidth + 10, h: 18 };
        if (rect.x < 4 || rect.y < 4 || rect.x + rect.w > size.w - 4 || rect.y + rect.h > size.h - 4) continue;
        if (placed.some(other => overlaps(rect, other)) || reserved.some(other => overlaps(rect, other))) continue;
        drawLabel(ctx, text, rect.x, rect.y, rect.w, rect.h, emphasized, labelInk, labelPaper);
        placed.push({ ...rect, text });
        placedLabel = true;
        break;
      }
      if (!placedLabel) {
        const options: [number, number][] = [[12, 12], [12, -12], [-12, 12], [-12, -12], [0, 20]];
        for (const [ox, oy] of options) {
          const bx = x + ox;
          const by = y + oy;
          const rect: Rect = { x: bx - 9, y: by - 9, w: 18, h: 18 };
          if (rect.x < 4 || rect.y < 4 || rect.x + rect.w > size.w - 4 || rect.y + rect.h > size.h - 4) continue;
          if (placed.some(other => overlaps(rect, other)) || reserved.some(other => overlaps(rect, other))) continue;
          drawBadge(ctx, rosterIndex.get(player.name) ?? 0, bx, by, labelInk, labelPaper);
          const badge = { ...rect, text: String(rosterIndex.get(player.name) ?? 0) };
          placed.push(badge);
          placedBadges.push(badge);
          break;
        }
      }
    }

    if (locked && time >= locked.candidate.time) {
      const c = locked.candidate;
      ctx.save();
      ctx.beginPath();
      ctx.arc(projection.px(c.x), projection.py(c.y), 19, 0, Math.PI * 2);
      ctx.strokeStyle = light ? '#965400' : '#ffd166';
      ctx.lineWidth = 2;
      ctx.setLineDash([4,3]);
      ctx.stroke();
      ctx.restore();
      if (Math.abs(time - locked.event.t) < .001 && !visibleEventPoint) {
        drawEventMarker(ctx, projection.px(locked.point.x), projection.py(locked.point.y), cssVar(canvas, '--accent', '#f5a524'));
      }
    }
    if (visibleEventPoint) {
      drawEventMarker(ctx, projection.px(visibleEventPoint.x), projection.py(visibleEventPoint.y),
        cssVar(canvas, '--accent', '#f5a524'));
    }
    if (visibleDefuser) {
      const x = projection.px(visibleDefuser.x), y = projection.py(visibleDefuser.y);
      ctx.save();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffd166';
      ctx.fillStyle = '#35280d';
      ctx.beginPath();
      ctx.roundRect(x - 11, y - 7, 22, 14, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeRect(x - 4, y - 10, 8, 3);
      ctx.font = 'bold 10px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff1bf';
      ctx.fillText('≈', x, y);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
      const label = 'Defuser ≈';
      const labelWidth = ctx.measureText(label).width + 10;
      drawLabel(ctx, label, Math.max(0, Math.min(width - labelWidth, x - labelWidth / 2)), y + (y + 28 <= height ? 10 : -30),
        labelWidth, 18, true, '#fff1bf', '#35280d');
      ctx.restore();
    }

    if (hovered && hoverCluster.length > 1) {
      const point = pointFor(hovered);
      if (point) {
        const boxX = Math.min(size.w - 210, projection.px(point.x) + 14);
        const boxY = Math.min(size.h - 58, projection.py(point.y) + 12);
        ctx.fillStyle = paper;
        ctx.globalAlpha = 0.96;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, 200, 44, 6);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = labelInk;
        ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(`${hoverCluster.length} players here`, boxX + 8, boxY + 16);
        ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = muted;
        ctx.fillText(hoverCluster.join(' · ').slice(0, 32), boxX + 8, boxY + 32);
      }
    }

    if (room && display === 'Native' && size.w > 420) {
      ctx.font = '600 12px system-ui';
      const label = subject + ' · ≈ ' + room;
      drawLabel(ctx,label,12,35,ctx.measureText(label).width+12,20,true,labelInk,labelPaper);
    }
    // Metre scale bar: the map always states its unit.
    const pxPerMetre = projection.scale;
    const choices = [1, 2, 5, 10, 20, 50, 100];
    let metres = choices[0];
    for (const choice of choices) {
      if (choice * pxPerMetre <= 140) metres = choice;
    }
    const barLength = metres * pxPerMetre;
    const barX = PAD;
    const barY = size.h - 26;
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(barX, barY - 4); ctx.lineTo(barX, barY + 4);
    ctx.moveTo(barX, barY); ctx.lineTo(barX + barLength, barY);
    ctx.moveTo(barX + barLength, barY - 4); ctx.lineTo(barX + barLength, barY + 4);
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.font = '12px ui-monospace, monospace';
    ctx.fillText(`${metres} m`, barX, barY - 8);
    ctx.fillText(fitMode === 'all' || !effectiveFloor ? 'fit: all tracks' : `fit: ${effectiveFloor}`, barX + barLength + 10, barY + 4);
    (canvas as HTMLCanvasElement & { __mapDebug?: unknown }).__mapDebug = {
      floor: effectiveFloor,
      labels: placed,
      badges: placedBadges,
      markers: candidates.map((player) => {
        const point = sampleAtHeld(cleanedTracks[player.name], time, floors);
        return point
          ? { name: player.name, x: projection.px(point.x), y: projection.py(point.y) }
          : null;
      }).filter(Boolean),
      setup: locked && [projection.px(locked.candidate.x), projection.py(locked.candidate.y)],
      scale: projection.scale,
      plan: registeredShown ? plan?.name : null,
      defaultCameras: cameras.map(([x, y]) => [projection.px(x), projection.py(y)]),
      plantedDefuser: visibleDefuser ? [projection.px(visibleDefuser.x), projection.py(visibleDefuser.y)] : null,
      heatCells: heatCells.length,
      time,
      fit: fitMode,
      view: { k: view.k, dx: view.dx, dy: view.dy },
      size: { w: width, h: height },
    };
  }, [size, fixedSize, payload, round, time, effectiveFloor, floorLabel, floors, deaths, focus, highlight, hovered, hoverCluster, planMode, planOpacity, image, manualShown, worldFromPixel, projection, plantT, cleanedTracks, fitMode, view, visibleEventPoint, visibleDefuser, display, activity, changes, effects, room, subject, edges, plan, planImage, planProjected, registeredShown, registeredBands, registeredSheet, registeredSheetShown, geometry, heatCells, heatFloor, vector, light, offSheet, locked, cameras]);

  // A layout effect, so a flushSync'd time step (the enemy reel recorder) has
  // drawn before the frame is captured.
  useLayoutEffect(() => {
    draw();
  }, [draw]);

  const hitCandidates = (clientX: number, clientY: number): string[] => {
    const canvas = canvasRef.current;
    if (!canvas) return [];
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * size.w;
    const y = ((clientY - rect.top) / rect.height) * size.h;
    const hits: { name: string; distance: number }[] = [];
    for (const player of round.players) {
      if (!isAlive(player.name, time, deaths)) continue;
      const point = sampleAtHeld(cleanedTracks[player.name], time, floors);
      if (!point || point.floor !== effectiveFloor) continue;
      const distance = Math.hypot(projection.px(point.x) - x, projection.py(point.y) - y);
      if (distance <= 16) hits.push({ name: player.name, distance });
    }
    return hits.sort((a, b) => a.distance - b.distance).map((hit) => hit.name);
  };

  const handleCanvasMove = (clientX: number, clientY: number) => {
    const hits = hitCandidates(clientX, clientY);
    setHoverCluster(hits);
    setHovered(hits[0] ?? null);
    const canvas = canvasRef.current;
    if (!heatCells.length || !canvas || hits.length) { setHeatHover(null); return; }
    const rect = canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * size.w;
    const sy = ((clientY - rect.top) / rect.height) * size.h;
    const cell = heatCellAt(heatCells, sx, sy, projection);
    setHeatHover(cell ? { x: sx, y: sy, dwellS: cell.dwellS } : null);
  };

  const handleCanvasClick = (clientX: number, clientY: number) => {
    if (canMark && tool && effectiveFloor && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const x = ((clientX-rect.left)*size.w/rect.width - projection.px(0))/projection.scale;
      const y = (projection.py(0) - (clientY-rect.top)*size.h/rect.height)/projection.scale;
      saveEffects([...effects, {kind: tool, floor: effectiveFloor, x, y, start: time, duration: effectDuration}]);
      setTool(null);
      return;
    }
    const hits = hitCandidates(clientX, clientY);
    if (hits.length === 0) return;
    // Clustered markers are individually selectable: each click advances to the
    // next player under the cursor, and the player list shows the full roster.
    const current = focus ? hits.indexOf(focus) : -1;
    onFocus(hits[(current + 1) % hits.length]);
  };

  const roundMarkers = useMemo(() => timelineMarkers(round, floors), [round, floors]);
  const yourTeam = recorderTeam(payload);
  const legendTeams = yourTeam === null ? [0, 1] : [yourTeam, 1 - yourTeam];
  const sideForTeam = (team: number) => round.players.find((player) => player.team === team)?.side ?? null;

  const calibrateClick = (event: MouseEvent<HTMLImageElement>) => {
    if (pendingPixels.length >= 2) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const v = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setPendingPixels((previous) => [...previous, [u, v]]);
  };

  const save = async () => {
    if (!matchId || !slug || pendingPixels.length !== 2) return;
    const world = pendingWorld.map((pair) => pair.map(Number)) as [[number, number], [number, number]];
    if (world.some((pair) => pair.some((value) => !Number.isFinite(value)))) {
      setCalibrationError('World coordinates must be numbers.');
      return;
    }
    setSaving(true);
    setCalibrationError(null);
    try {
      const saved = await saveCalibration(
        matchId, slug, build, sheet,
        world,
        pendingPixels as [[number, number], [number, number]],
      );
      setCalibration(saved);
      setPendingPixels([]);
    } catch {
      setCalibrationError('Could not save the calibration.');
    } finally {
      setSaving(false);
    }
  };

  const changeZoom = (factor: number) => {
    setView((previous) => ({ ...previous, k: Math.min(6, Math.max(0.6, previous.k * factor)) }));
  };

  const playerRows = useMemo(() => round.players.map((player, index) => {
    const point = sampleAtHeld(cleanedTracks[player.name], time, floors);
    const alive = isAlive(player.name, time, deaths);
    const life = nativeLifeState(round, player.name, time);
    let poseLabel = 'No pose';
    if (point) {
      if (point.positionSource === 'held') {
        poseLabel = `Held ${Math.max(0, time - point.t).toFixed(1)} s`;
      } else if (point.positionSource === 'interpolated') {
        poseLabel = 'Interpolated';
      } else {
        poseLabel = 'Resampled pose';
      }
    }
    const stateLabel = life.state === 'eliminated' ? 'Eliminated'
      : life.state === 'reported' ? 'Reported eliminated'
        : life.state === 'downed' ? 'Downed (inferred)'
          : life.revivedAt != null ? 'Revived (inferred)' : 'Live';
    const stateClass = life.state === 'eliminated' ? ' is-dead'
      : life.state === 'reported' ? ' is-reported'
        : life.state === 'downed' ? ' is-downed'
          : life.revivedAt != null ? ' is-revived' : '';
    let mate: { name: string; distance: number; floor: string | null; sameFloor: boolean } | null = null;
    if (alive && point) {
      for (const other of round.players) {
        if (other.name === player.name || other.team !== player.team) continue;
        if (!isAlive(other.name, time, deaths)) continue;
        const matePoint = sampleAtHeld(cleanedTracks[other.name], time, floors);
        if (!matePoint) continue;
        const distance = Math.hypot(point.x - matePoint.x, point.y - matePoint.y);
        if (!mate || distance < mate.distance) {
          mate = { name: other.name, distance, floor: matePoint.floor, sameFloor: matePoint.floor === point.floor };
        }
      }
    }
    return {
      player,
      index: index + 1,
      floor: point?.floor ?? null,
      floorHeld: Boolean(point?.held),
      poseLabel,
      stateLabel,
      stateClass,
      alive,
      life,
      health: healthAt(round.health?.[player.name], time, life.state === 'eliminated' ? time : null),
      stance: stanceAt(timedStance(round.stance?.[player.name]), time,
        life.state === 'eliminated' ? time : null),
      rendered: poseRendered(point, alive, effectiveFloor),
      headingAgeS: point?.headingAgeS ?? null,
      headingKnown: point?.heading !== null && point?.heading !== undefined,
      speed: alive ? speedAt(cleanedTracks[player.name], time, round.shellSwitches?.[player.name]) : null,
      mate,
      offFloor: Boolean(point && point.floor !== effectiveFloor),
    };
  }), [round, cleanedTracks, time, floors, deaths, effectiveFloor]);

  const floorBar = <div className="native-floor-bar">
    <div className="native-floor-bar__view" aria-live="polite">
      {effectiveFloor ? <>Viewing floor <strong>{effectiveFloor}</strong></> : <strong>{floorLabel}</strong>}
    </div>
    {locatedEvent && <div className="native-floor-bar__event">
      <span role="status">
        {nativeEventLocationLabel(locatedEvent)} · {clockLabel(locatedEvent.t, plantT)} · {eventFloor ? `Floor ${eventFloor}` : 'Floor unavailable'}
      </span>
      {eventFloor && !visibleEventPoint && <button type="button" className="map-btn native-floor-bar__event-link" onClick={() => {
        onManualSeek?.();
        seekActivity(locatedEvent.t, eventFloor, { onEventBack, onTime, onFloor, onPlaying });
        setView({ k: 1, dx: 0, dy: 0 });
        canvasRef.current?.focus({ preventScroll: true });
      }}>Back to event · {eventFloor}</button>}
    </div>}
    <div className="native-floor-bar__choices" role="group" aria-label="Replay floor">
      <button type="button" className="map-btn" aria-pressed={floor === null}
        title={focus ? `Follow ${focus}` : 'Follow the selected player'} onClick={() => onFloor(null)}>Follow</button>
      {floorChoices.map((name) => <button key={name} type="button" className="map-btn" aria-pressed={floor === name}
        onClick={() => onFloor(name)}>{name}</button>)}
    </div>
  </div>;

  return (
    <section className={`native-replay${chrome ? '' : ' native-replay--workspace'}`} aria-labelledby={chrome ? 'native-replay-title' : undefined}>
      {chrome ? (
        <header className="panel__head panel__head--spread">
          <div>
            <p className="eyebrow">Native replay</p>
            <h2 id="native-replay-title">All ten tracks · {floorLabel}</h2>
          </div>
          <span className={`native-validation native-validation--${payload.validation.status}`}>
            {payload.validation.status}
          </span>
        </header>
      ) : null}

      {chrome ? (
        <>
          <div className="native-toolbar">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => onPlaying(!playing)}
              aria-label={playing ? 'Pause replay' : 'Play replay'}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <label className="native-speed">
              Speed
              <select value={speed} onChange={(event) => onSpeed(Number(event.target.value))} aria-label="Replay speed">
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={4}>4×</option>
              </select>
            </label>
            <span className="native-clock" aria-live="off">
              {clockLabel(time, plantT)} · {time.toFixed(1)} s
            </span>
          </div>

          <div className="native-scrub">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.05}
              value={Math.min(duration, Math.max(0, time))}
              aria-label="Scrub replay time"
              onChange={(event) => { onManualSeek?.(); onTime(Number(event.target.value)); onPlaying(false); }}
            />
            <TimelineMarkers
              markers={roundMarkers}
              duration={duration}
              plantT={plantT}
              plantWindow={plantWindow(plantT)}
              onSeek={(value) => { onManualSeek?.(); onTime(value); onPlaying(false); }}
            />
          </div>
        </>
      ) : null}

      <div className={`native-map${display ? ' native-map--review' : ''}`}>
        {!display && floorBar}
        <div
          className="native-canvas-wrap"
          ref={wrapRef}
        >
          <canvas
            ref={canvasRef}
            width={Math.round(size.w)}
            height={Math.round(size.h)}
            tabIndex={0}
            role="img"
            aria-describedby={[cameras.length ? camerasNoteId : '', visibleDefuser ? `${camerasNoteId}-defuser` : ''].filter(Boolean).join(' ') || undefined}
            style={{ cursor: tool ? "crosshair" : undefined }}
            aria-label={`Top-down ${display ?? 'native replay'} for round ${round.number}, ${floorLabel}, at ${clockLabel(time, plantT)}.${display ? ` ${planStatus}.` : ''}${visibleEventPoint ? ' Event location marked.' : ''}${visibleHeatmap?.available ? ` Heatmap of where ${visibleHeatmap.label} spent time (${visibleHeatmap.phaseLabel.toLowerCase()}) is shaded under the players${heatFloor ? `: about ${Math.round(heatFloor.dwellS)} s on this floor` : ', with no time on this floor'}.` : ''} Small glyphs beside supported players mark candidate stance; the roster names it. Use the rail roster for keyboard access.`}
            onMouseMove={(event) => handleCanvasMove(event.clientX, event.clientY)}
            onMouseLeave={() => { setHovered(null); setHoverCluster([]); setHeatHover(null); }}
            onClick={(event) => { if (!dragged.current) handleCanvasClick(event.clientX, event.clientY); }}
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              dragged.current = false;
              dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: view.dx, dy: view.dy };
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (dragRef.current?.id !== event.pointerId) return;
              const drag = dragRef.current;
              if (!dragged.current && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
              dragged.current = true;
              setView((previous) => ({ ...previous, dx: drag.dx + event.clientX - drag.x, dy: drag.dy + event.clientY - drag.y }));
            }}
            onLostPointerCapture={event => { if (dragRef.current?.id === event.pointerId) dragRef.current = null; }}
            onKeyDown={(event) => {
              if (event.key === '+' || event.key === '=') { event.preventDefault(); changeZoom(1.2); }
              else if (event.key === '-') { event.preventDefault(); changeZoom(1 / 1.2); }
              else if (event.key === '0') { event.preventDefault(); setView({ k: 1, dx: 0, dy: 0 }); }
            }}
          />
          {display === 'Native' && !fixedSize && <>
            <ReplayActivityMenu key={effectKey} activity={activity} height={size.h} floors={floors}
              enabled={showActivity} onEnabled={setShowActivity} onClearTool={() => setTool(null)}
              notice={unsupportedNotice(round)}
              onJump={(candidate, band) => {
                setOrigin(previous => previous?.key === effectKey ? previous : { key: effectKey, time, floor });
                onManualSeek?.();
                seekActivity(candidate.time, band ?? floor, { onEventBack, onTime, onFloor, onPlaying });
                setJumpTarget(candidate);
                canvasRef.current?.focus({ preventScroll: true });
              }}>
              {canMark ? <>
                <label>Mark for <select value={effectDuration} onChange={e => setEffectDuration(Number(e.target.value))}>
                  {[1,3,5,10,15,30,60].map(n => <option value={n} key={n}>{n} s</option>)}
                </select></label>
                {(['smoke','gadget'] as const).map(kind => <button className="map-btn" type="button" key={kind}
                  aria-pressed={tool === kind} onClick={() => setTool(tool === kind ? null : kind)}>{kind === 'smoke' ? 'Smoke' : 'Gadget'}</button>)}
                <p>{tool ? 'Click the plan to place '+tool+' at '+time.toFixed(2)+' s.' : 'Choose a mark, then click the plan. Symbols are schematic. Saved for this round in this tab.'}</p>
                {!!effects.length && <button className="map-btn" type="button" onClick={() => saveEffects(effects.slice(0,-1))}>Undo last mark ({effects.length})</button>}
                {storageError && <p role="alert">The browser could not save this change.</p>}
              </> : <p>Pause on a fitted registered plan with activity on to mark smoke or a gadget.</p>}
            </ReplayActivityMenu>
            {origin?.key === effectKey && <button type="button" className="map-btn native-activity-back"
              onClick={() => {
                onManualSeek?.();
                seekActivity(origin.time, origin.floor, { onEventBack, onTime, onFloor, onPlaying });
                setJumpTarget(null);
                setOrigin(null);
                setView({ k: 1, dx: 0, dy: 0 });
                canvasRef.current?.focus({ preventScroll: true });
              }}>Back to {origin.time.toFixed(1)} s</button>}
          </>}
          <div className="native-map-actions" role="group" aria-label="Map zoom and fit">
            {onHeatmapToggle ? <button type="button" className="map-btn map-btn--heat" aria-pressed={heatmapOn}
              onClick={() => onHeatmapToggle(!heatmapOn)}
              title="Colour the floor by where the selected player or team spent time this round">
              <span className="map-btn__swatch" style={{ background: HEAT_GRADIENT }} aria-hidden="true" />
              Heatmap
            </button> : null}
            <button type="button" className="map-btn" onClick={() => changeZoom(1.2)} aria-label="Zoom in">+</button>
            <button type="button" className="map-btn" onClick={() => changeZoom(1 / 1.2)} aria-label="Zoom out">−</button>
            <button type="button" className="map-btn" onClick={() => setView({ k: 1, dx: 0, dy: 0 })}>Fit</button>
            <button type="button" className="map-btn" aria-pressed={fitMode === 'all'}
              onClick={() => setFitMode((previous) => previous === 'all' ? 'floor' : 'all')}>
              {fitMode === 'all' ? 'Fit floor' : 'Fit all'}
            </button>
          </div>
          {heatmap ? (
            <section className="native-heat-legend" aria-label="Heatmap legend">
              <div className="native-heat-legend__head">
                <strong>Where {heatmap.label} spent time</strong>
                {onHeatmapToggle ? <button type="button" className="native-heat-legend__close"
                  onClick={() => onHeatmapToggle(false)} aria-label="Hide heatmap">×</button> : null}
              </div>
              {heatmapControls ? <div className="native-heat-legend__controls">{heatmapControls}</div> : null}
               {heatBlock ? <p className="native-heat-legend__note">{heatBlock}</p>
                 : !heatmap.available ? <p className="native-heat-legend__note">This decode has no per-phase cells for {heatmap.phaseLabel.toLowerCase()}.</p> : <>
                <div className="native-heat-legend__scale">
                  <span>Less</span>
                  <i style={{ background: HEAT_GRADIENT }} aria-hidden="true" />
                  <span>More time</span>
                </div>
                <p className="native-heat-legend__note">
                  {heatFloor
                    ? <>≈ <b>{Math.round(heatFloor.dwellS)} s</b> on {effectiveFloor} · {heatmap.phaseLabel.toLowerCase()}. Hover a square for its time.</>
                    : <>No tracked time on {effectiveFloor ?? 'this floor'} in {heatmap.phaseLabel.toLowerCase()}.</>}
                </p>
                {heatmap.floors.length > 1 || (heatmap.floors.length === 1 && !heatFloor) ? (
                  <div className="native-heat-legend__floors" role="group" aria-label="Show the heatmap on another floor">
                    {heatmap.floors.map(entry => (
                      <button key={entry.floor} type="button" className="map-btn"
                        aria-pressed={entry.floor === effectiveFloor}
                        onClick={() => onFloor(entry.floor)}>
                        {entry.floor} <small>{Math.round(entry.dwellS)} s</small>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>}
            </section>
          ) : null}
          {heatHover ? (
            <div className="native-heat-tip" style={{ left: Math.min(size.w - 150, heatHover.x + 14), top: Math.max(4, heatHover.y - 34) }} aria-hidden="true">
              ≈ {heatHover.dwellS < 10 ? heatHover.dwellS.toFixed(1) : Math.round(heatHover.dwellS)} s in this 2 m square
            </div>
          ) : null}
          <div className="native-plan-control" role="group" aria-label="Plan overlay">
            <span className="native-plan-control__label">Plan</span>
            {([['registered', 'Registered plan'], ['sheet', 'Sheet'], ['off', 'Off']] as const).map(([mode, label]) => (
              <button key={mode} type="button" className="map-btn" aria-pressed={planMode === mode}
                onClick={() => setPlanMode(mode)}>{label}</button>
            ))}
            {planMode === 'registered' && geometry && plan && plan.name !== 'Roof' && <button type="button" className="map-btn" aria-pressed={art === 'vector'}
              title="Draw the registered floor as a vector plan instead of the official sheet"
              onClick={() => setArt(art === 'vector' ? 'sheet' : 'vector')}>Vector</button>}
            <label className="native-plan-control__opacity" title="Plan overlay opacity">
              <span>Opacity</span>
              <input type="range" min={0.2} max={1} step={0.05} value={planOpacity}
                disabled={planMode === 'off'} onChange={(event) => setPlanOpacity(Number(event.target.value))} />
            </label>
          </div>
        </div>
        {(setupReview || comparison) && <SetupReview key={effectKey + ':' + (setupEvent?.t ?? 'none')}
          result={setups ?? { choices: [], allChoices: [], count: 0,
            reason: setupReview ? 'Activity is hidden.' : 'No earlier placements to compare.' }}
          active={locked} time={time} duration={duration} playing={playing}
          canReturn={Boolean(comparison)}
          onSelect={(next, mode) => {
            if (!setupReview) return;
            consumePendingCue();
            const end = next.event.t;
            const start = mode === 'then' ? next.candidate.time : mode === 'event' ? end : Math.max(0, end - 5);
            const base = comparison ?? { time, floor, view, fit: fitMode,
              eventIndex: setupReview.eventIndex ?? next.event.feedIndex ?? null };
            setComparison({ ...base, pair: next, start,
              end: mode === 'approach' ? end : start, active: true });
            seekActivity(start, next.floor, { onEventBack, onTime, onFloor, onPlaying });
            if (mode === 'approach') setupReview.onApproach(end);
            canvasRef.current?.focus({ preventScroll: true });
          }}
          onList={() => {
            const menu = wrapRef.current?.querySelector<HTMLDetailsElement>('.native-activity');
            if (menu) { menu.open = true; menu.querySelector('summary')?.focus(); }
          }}
          onRecap={locked && setupReview && geometry && !offSheet && webgl
            ? () => setupReview.onRecap(locked, time, {
                time: comparison?.time ?? time, floor: comparison ? comparison.floor : floor,
                view: comparison?.view ?? view, fit: comparison?.fit ?? fitMode,
                eventIndex: comparison?.eventIndex ?? setupReview.eventIndex ?? locked.event.feedIndex ?? null,
              })
            : undefined}
          recapNote={!webgl ? '3D view unavailable: WebGL 2 is not available in this browser.'
            : !geometry ? '3D view unavailable: no registered map geometry for this map.'
              : offSheet ? '3D view unavailable: the points are off the registered plan.' : null}
          onBack={() => {
            const back = setupComparisonReturn(comparison);
            if (!back) return;
            consumePendingCue();
            const eventIndex = comparison?.eventIndex ?? setupEvent?.feedIndex ?? null;
            seekActivity(back.time, back.floor, {
              onEventBack: onEventBack ? (value, nextFloor) => onEventBack(value, nextFloor, eventIndex) : undefined,
              onTime, onFloor, onPlaying,
            });
            setFitMode(back.fit);
            setRestore(comparison);
            setComparison(null);
            canvasRef.current?.focus({ preventScroll: true });
          }}>
          {locked && setupReview && setupReview.tools(locked, setups?.allChoices ?? [])}
          {locked && !offSheet && vector && <SetupCard pair={locked} plan={vector} />}
        </SetupReview>}
        {transport}
        {plantT !== null && time >= plantT && (
          <div className="native-plant-banner">
            <span id={`${camerasNoteId}-defuser`} role="status">
              Defuser planted · {clockLabel(plantT, plantT)}
              {display === 'Native' && !fixedSize && (defuser
                ? ` · Estimated location on ${defuser.floor}` : ' · Location unknown')}
            </span>
            {liveDefuser && !defuserInFrame && (
              <> <button className="map-btn" type="button" onClick={() => {
                onManualSeek?.();
                revealPlant();
                onFloor(liveDefuser.floor);
              }}>Show {liveDefuser.floor}</button></>
            )}
          </div>
        )}
        {display && floorBar}
        {display ? <p className="native-note native-map-source" title={[
          display === 'Native' && !registeredShown && registeredBands.length === 0
            ? 'Shaded cells count observed defender positions during prep; they do not outline rooms.' : null,
          display === 'Blueprint' && !registeredShown ? 'Browse official sheets below as a separate reference.' : null,
          display === 'Tracks' ? 'Showing up to 12 seconds of recorded movement on this floor.' : null,
        ].filter(Boolean).join(' ')}>{planStatus}. {planMode !== 'off' && <RoomLabelCredit map={geometry?.map} />}
        </p> : <p className="native-note native-map-source" title={!registeredShown && registeredBands.length === 0
          ? 'Floor names come from decoded elevation bands, not rooms. Unlabelled prep cells are hidden here; use Replay → Native to inspect them.' : undefined}>{planStatus}. {planMode !== 'off' && <RoomLabelCredit map={geometry?.map} />}
        </p>}
        {!!cameras.length && <p id={camerasNoteId} className="native-note native-map-source">
          {cameras.length} default camera locations on this plan, marked ?. Up/down and who was watching: unknown in this replay.
          {' '}<a href={DEFAULT_CAMERA_CREDIT} target="_blank" rel="noreferrer">Locations: r6calls</a>
        </p>}
        {registeredShown && edges.some(edge => edge.style === 'uncertain') &&
          <p className="native-note native-map-source">{uncertainWallLegend}</p>}
      </div>

      {finding ? (
        <aside className="native-finding-summary" aria-label="Selected finding beside the map">
          <div className="native-finding-summary__head">
            <span className={`coach-badge coach-badge--${finding.severity}`}>{finding.severity}</span>
            <strong>R{finding.round ?? round.number} · {finding.clock ?? 'clock unavailable'}</strong>
            <span>{finding.phase ?? 'phase unknown'}</span>
          </div>
          <p className="native-finding-summary__meta">
            {typeof finding.evidence?.killer === 'string' ? `Killer ${finding.evidence.killer}` : 'Killer unavailable'}
            {' · '}
            {typeof finding.evidence?.victimFloor === 'string' ? `Victim floor ${finding.evidence.victimFloor}` : 'Victim floor unavailable'}
          </p>
          <p className="native-finding-summary__title">{finding.title}</p>
          <p className="native-finding-summary__why">{finding.whyItMatters}</p>
          <div className="native-finding-summary__targets" role="group" aria-label="Finding players and floors">
            {[...new Set([...(finding.jump?.players ?? []), ...highlight])].map((name) => {
              const row = playerRows.find((entry) => entry.player.name === name);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    onFocus(name);
                    if (row?.floor) onFloor(row.floor);
                  }}
                >
                  Show {name} · {row?.floor ?? 'floor unknown'}
                </button>
              );
            })}
          </div>
        </aside>
      ) : null}

      <details className="native-legend">
        <summary>Legend</summary>
        <div className="native-legend__items">
          <span><i className="native-swatch native-swatch--attack" /> Attacker</span>
          <span><i className="native-swatch native-swatch--defense" /> Defender</span>
          {registeredShown && vector && <>
            <span title="Two short ticks across the wall line: a doorway"><i className="native-swatch" style={{ background: planPalette(light).passage }} /> Doorway</span>
            <span title="Thick blue line: a window"><i className="native-swatch" style={{ background: planPalette(light).window }} /> Window</span>
            <span title="Dotted blue line: an exterior opening; the sheet does not show whether it is a door or a window">
              <i className="native-swatch" style={{ border: `2px dotted ${planPalette(light).window}` }} /> Opening · door or window</span>
          </>}
          {(display !== 'Blueprint' || !registeredShown) && legendTeams.map((team) => {
            const side = sideForTeam(team);
            return (
              <span key={team}>
                <i className={`native-swatch native-swatch--trail native-swatch--team${team}`} />
                {teamRelation(payload, team)}
                {side ? ` · ${side.toLowerCase()}` : ''} · {team === 1 ? 'dashed' : 'solid'}
              </span>
            );
          })}
          {(!display || display === 'Native') && <>
            <span><i className="native-swatch native-swatch--death" /> Elimination</span>
            <span><i className="native-swatch native-swatch--killline" /> Kill line</span>
          </>}
          <span title="Resampled track pose at the current time (5 Hz decoder grid, not a captured packet)">Track pose</span>
          <span title="Candidate stance from a supported 3806/3808 pawn-record extension; absent when unknown">Stance · candidate</span>
          <span title="Position interpolated between resampled poses; dashed marker, no straight bridge across a gap">Interpolated</span>
          <span title="Last resampled pose held inside a gap of more than 1.5 s; no straight line is drawn">Held</span>
          <span title="No pose, or no yaw within 1.5 s of this moment; never estimated">Unavailable</span>
        </div>
      </details>

      <p className="native-note" title="Live / eliminated comes from decoded eliminations. An elimination whose packet time is extrapolated or untimed stays a feed report. HP shows the latest supported replay observation.">
        Life state and HP come from decoded feeds; untimed eliminations stay feed reports.
      </p>

      {(chrome || planMode === 'sheet') && <details className="native-blueprint" open={!chrome || undefined}>
        <summary>Blueprint overlay (manual, optional)</summary>
        {chrome && <label className="native-toggle">
          <input
            type="checkbox"
            checked={planMode === 'sheet'}
            onChange={(event) => setPlanMode(event.target.checked ? 'sheet' : 'registered')}
          />
          Show Ubisoft blueprint behind tracks
        </label>}
        {planMode === 'sheet' ? (
          <>
            <label className="native-speed">
              Sheet
              <select value={sheet} onChange={(event) => setSheet(Number(event.target.value))}>
                {(blueprint?.sheets ?? []).map(({ sheet: value, floor: name }) =>
                  <option key={value} value={value}>Sheet {value} · {name}</option>)}
              </select>
            </label>
            {!slug && <p className="native-note">No blueprint slug could be inferred for this map.</p>}
            {activeCalibration ? (
              <p className="native-note">
                Calibrated {activeCalibration.map} sheet {activeCalibration.sheet}. The overlay is a manual
                scale/offset fit, not an automatic alignment.
              </p>
            ) : slug ? (
              <div className="native-calibrate">
                <p className="native-note">
                  {registeredSheet
                    ? <>Drawn with this map's {approximate ? 'approximate' : 'registered'} alignment. To override it, click two
                      points on the reference sheet and enter the world x/y metres for each.</>
                    : <>This map has no registered alignment and no saved calibration. Click two points on the
                      reference sheet, then enter the world x/y metres for each. The overlay stays off until both
                      points exist.</>} Saving writes to <code>out/calibrations/</code>.
                </p>
                <img
                  src={`/blueprints/${slug}-${sheet}.jpg`}
                  alt={`${slug} sheet ${sheet} reference for calibration`}
                  onClick={calibrateClick}
                />
                {pendingPixels.length > 0 ? (
                  <div className="native-calibrate__points">
                    {pendingPixels.map((pixel, index) => (
                      <div key={index} className="native-calibrate__point">
                        <strong>Point {index + 1}</strong>
                        <span>pixel {pixel[0].toFixed(3)}, {pixel[1].toFixed(3)}</span>
                        <label>x
                          <input
                            type="number"
                            value={pendingWorld[index][0]}
                            onChange={(event) => setPendingWorld((previous) => {
                              const next = previous.map((pair) => [...pair]);
                              next[index][0] = event.target.value;
                              return next;
                            })}
                          />
                        </label>
                        <label>y
                          <input
                            type="number"
                            value={pendingWorld[index][1]}
                            onChange={(event) => setPendingWorld((previous) => {
                              const next = previous.map((pair) => [...pair]);
                              next[index][1] = event.target.value;
                              return next;
                            })}
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn btn--ghost"
                  disabled={saving || pendingPixels.length !== 2}
                  onClick={() => void save()}
                >
                  {saving ? 'Saving…' : 'Save calibration'}
                </button>
                {imageFailed ? <p className="native-note">Blueprint assets are not installed.</p> : null}
              </div>
            ) : null}
            {calibrationError ? <p className="native-note native-note--error">{calibrationError}</p> : null}
          </>
        ) : null}
      </details>}
    </section>
  );
}
