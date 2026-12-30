import type { DetailedCoverage, RenderQuality } from './theater/quality/quality';
import type { DetailedState } from './theater/quality/useDetailedScene';
import { hasPack } from './theater/quality/maps/registry';
import { preloadDetailed } from './theater/quality/preload';
import { MAP_LABELS } from '../lib/mapLabels';
import { isTextEntry, modalKeyOwned } from '../lib/modalKeys';
import { Component, Suspense, lazy, memo, useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { markerKey } from './markers';
import { GadgetIcon } from '../components/GadgetIcon';
import { ActivityIndex3D } from '../components/ActivityIndex3D';
import { ICON_SIZE } from '../lib/gadgetIcons';
import { activityAt, activityHint, activityJump, burst, candidateLabel, effectAt, FACING_METRES, gadgetLabel, SHOT_COLORS, shotFade, readEffects, replayActivity, type Effect } from '../lib/replayActivity';
import { registeredReplayBands } from '../lib/replayFloorPlan';
import { aimBlueprintSite } from '../lib/blueprintGlyphs';
import { bombCoverageLabel } from './theater/objectiveBombs';
import { useBlueprintGlyphImage } from '../lib/useBlueprintGlyphImage';
import { RoomLabelCredit } from '../components/RoomLabelCredit';
import { hasRoomLabels, roomLabels, type RoomLabel } from '../lib/roomLabels';
import { drawsVector, LABEL_FONT, planPalette, vectorPlan } from '../lib/vectorPlan';
import { useLightScheme, usePlanArt, type PlanArt } from '../lib/usePlanArt';
import { reviewedPlan, roomAt, uncertainWallColor, uncertainWallLegend } from './theater/reviewedPlan';
import { automaticOpenings, openingEvidenceLabel } from '../roundRecap/destruction';
import type { RecapRound } from '../roundRecap/model';
import type { NativeGadgetCandidate } from '../types';
import { createPortal } from 'react-dom';
import { ErrorBanner } from '../components/Feedback';
import { RailSection } from '../components/ReviewRail';
import { OperatorIcon } from '../components/OperatorIcon';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/Icons';
import { isSameEncounterMoment, playableTeammate, samePlayer, teammateRows, type TeammateEncounter } from '../lib/replay3d';
import { PlacementPanel } from './PlacementPanel';
import { ReplayEvents } from './ReplayEvents';
import { SeriesChart } from './charts';
import { FIXTURE_MODE, errorText, getEngagement, getMap3D, getMatch, isNotFound } from './data';
import { dateLabel, deg, elevationLabel, fightRange, headingSourceText, headshotLabel, mapLabel, motionLabel, num, signedDeg, verticalDeg } from './format';
import { AIM_FALLBACK_LABEL, Breadcrumbs, ExcludedChip, FactGrid, OutcomePill, combineTrades, estimatedContact, eventClass, isContact, isFight, isMutualTrade, playerDied, type EngagementBrowse } from './parts';
import { aimHref, engagementMatchesRoute, navigateAim, parseAimHash } from './route';
import { fightContext } from './theater/fightContext';
import { aimProgression, alignThresholdDeg, bestAlignmentSample, coverageBands, type AimProgression } from './theater/evidence';
import { PlaybackClock, useClock, useClockDriver } from './theater/clock';
import { usableInWindow } from '../lib/sharedCursor';
import { activeReplayEvent, eventContext, replayEvents, type EventContext, type ReplayEvent } from './theater/events';
import { interiorCoverage, INTERIOR_REFERENCE_HINT } from './theater/interiorReference';
import { inferRappelAt, mapRappelContext } from '../roundRecap/rappel';
import { deathTime, encounterActorFloor, floorAt, floorIndexAt, gapThreshold, hasPosition, liveSeries, pitchTelemetryLabel, positionGaps, sampleLivePose, yawError, yawSpacing, yawSpans, type YawSpan } from './theater/sample';
import { actorAvailability, availabilityDetail, availabilitySentence, fighterAvailability, followCoverage, followViewStatus } from './theater/availability';
import { HealthBar } from '../components/HealthBar';
import { StanceGlyph } from '../components/StanceGlyph';
import { stanceAt, stanceText, STANCE_GLYPH } from '../lib/stance';
import { activeFloor, DEFAULT_TRACK_VIEW, TRACK_CENTER, TRACK_HEIGHT, TRACK_MAX_ZOOM, TRACK_MIN_ZOOM, TRACK_WIDTH, zoomTrack } from './theater/view';
import type { CameraPreset } from './theater/Theater3D';
import type { FloorMode } from './theater/view';
import type { AimMatch, AimStatus, EngagementDetail, EngagementSummary, Map3D, Map3DFloor, PlayableEngagement, Vec2 } from './types';

const Theater3D = lazy(() => import('./theater/Theater3D'));

const PRESETS: { key: CameraPreset; label: string; hint: string }[] = [
  { key: 'orbit', label: 'Orbit', hint: 'Drag to orbit and tilt, right-drag or Shift+drag to pan, wheel to zoom' },
  { key: 'overhead', label: 'Tactical', hint: 'Top-down tactical view' },
  { key: 'pov', label: 'Your view', hint: 'Reconstructed from the recorded heading (a pawn-record heading, not a verified camera direction), available view pitch, and assumed eye height' },
  { key: 'enemy', label: 'Enemy view', hint: "Reconstructed from the enemy's recorded heading (a pawn-record heading, not a verified camera direction), available view pitch, and assumed eye height" },
  { key: 'chase', label: 'Chase', hint: 'Behind your shoulder' },
];
const SPEEDS = [0.25, 0.5, 1, 1.5, 2];

type AnalysisPane = 'target' | 'position' | 'charts' | 'measurements' | 'brief' | 'events';
const ANALYSIS_TABS: { id: AnalysisPane; label: string }[] = [
  { id: 'target', label: 'Target' },
  { id: 'position', label: 'Position' },
  { id: 'charts', label: 'Charts' },
  { id: 'measurements', label: 'Measurements' },
  { id: 'brief', label: 'Fight brief' },
  { id: 'events', label: 'Events & help' },
];

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function perspectiveOf(detail: EngagementDetail, fallback: string | null): string | null {
  const actor = detail.actors.find((a) => a.role === 'player');
  return detail.engagement.playerProfileId || detail.playerProfileId || actor?.profileId || detail.engagement.player || detail.player || actor?.name || fallback;
}

function matchDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
}

export function EngagementView({ id, player, browse, matchId, roundScope, from, chosen, at, returnTo, players }: { id: number; player: string | null; browse?: EngagementBrowse; matchId?: string; roundScope?: number; from?: number; chosen?: boolean; at?: number; returnTo?: string; players: AimStatus['players'] }) {
  const [detail, setDetail] = useState<PlayableEngagement | null>(null);
  const [match, setMatch] = useState<AimMatch | null>(null);
  const [map, setMap] = useState<Map3D | null | undefined>(undefined);
  const [matchUnavailable, setMatchUnavailable] = useState(false);
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    setError(null);
    setDetail(null);
    setMatch(null);
    setMap(undefined);
    setMatchUnavailable(false);
    Promise.all([getEngagement(id), from ? getEngagement(from) : Promise.resolve(null)])
      .then(([d, source]) => {
        if (!live) return;
        if (!engagementMatchesRoute(d, { id, matchId, round: roundScope, player })) {
          setError({ message: 'This link no longer matches the indexed replay. Return to the match to choose an engagement.', missing: true });
          return;
        }
        if (!d.window) {
          setError({ message: 'This event has no recorded playback window.', missing: true });
          return;
        }
        if (from) {
          const actor = d.actors.find((a) => a.role === 'player');
          const teammate = actor && source?.actors.find((a) => a.role === 'teammate'
            && (actor.profileId && a.profileId ? actor.profileId.toLowerCase() === a.profileId.toLowerCase() : samePlayer(actor.name, a.name)));
          const origin = source?.window ? { ...source, window: source.window } : null;
          const identity = perspectiveOf(d, null);
          if (d.engagement.id !== id || d.engagement.matchId !== matchId || d.engagement.round !== roundScope
            || !(samePlayer(player, identity) || samePlayer(player, actor?.name))
            || at === undefined || !origin || origin.engagement.id !== from || !teammate || !playableTeammate(d, { ...d.engagement, t: at }, origin, teammate)
            || (!chosen && !isSameEncounterMoment(origin, d.engagement))) {
            setError({ message: 'The teammate encounter no longer matches the source replay. Return to the source and choose again.', missing: true });
            return;
          }
        }
        setDetail({ ...d, window: d.window });
        getMatch(d.engagement.matchId, perspectiveOf(d, player)).then((m) => live && setMatch(m)).catch(() => live && setMatchUnavailable(true));
        getMap3D(d.map).then((m) => live && setMap(m)).catch(() => live && setMap(null));
      })
      .catch((e) => live && setError({ message: isNotFound(e) ? 'This engagement may have been replaced during an import. Open the match to find the current replay.' : errorText(e), missing: isNotFound(e) }));
    return () => {
      live = false;
    };
  }, [id, player, from, chosen, at, matchId, roundScope]);

  const perspective = detail ? perspectiveOf(detail, player) : player;
  const home = aimHref({ view: 'home', player: perspective });
  const backMatchId = detail?.engagement.matchId ?? matchId;
  if (error) {
    const unavailable = error.missing;
    const back = from
      ? returnTo ?? aimHref({ view: 'engagement', id: from, matchId: backMatchId, round: roundScope })
      : returnTo ?? (backMatchId ? aimHref({ view: 'match', matchId: backMatchId, round: roundScope, player: perspective }) : home);
    return (
      <div className="aim-page">
        <Breadcrumbs items={[{ label: 'Aim', href: home }, { label: `Engagement ${id}` }]} />
        <ErrorBanner title={unavailable ? 'Engagement replay unavailable' : 'Could not load this engagement'}
           message={error.message}
            action={<a className="btn btn--ghost" href={back}>{from ? 'Back to source encounter' : returnTo ? 'Back to the match view' : backMatchId ? roundScope ? `Back to round ${roundScope}` : 'Back to match' : 'Back to Aim'}</a>} />
      </div>
    );
  }
  if (!detail?.window) {
    return (
      <div className="aim-page aim-page--wide" aria-busy="true">
        <div className="aim-skel aim-skel--title" />
        <div className="aim-theater-layout">
          <div className="aim-stage aim-skel" />
          <div className="aim-skel aim-skel--side" />
        </div>
      </div>
    );
  }
  return <Theater key={id} detail={detail} match={match} map={map} browse={browse} player={perspective} players={players}
    roundScope={roundScope === detail.engagement.round ? roundScope : undefined} initialEvent={Boolean(from)} matchUnavailable={matchUnavailable}
    returnTo={returnTo} source={from ? { id: from, chosen: Boolean(chosen), returnTo } : undefined} />;
}

/** A load shorter than this says nothing about itself. */
const CHIP_DELAY_MS = 250;
const QUALITY_STORAGE_KEY = 'siege-replay-lab:match-review-quality';

function savedRenderQuality(): RenderQuality {
  try {
    return window.localStorage.getItem(QUALITY_STORAGE_KEY) === 'detailed' ? 'detailed' : 'tactical';
  } catch {
    return 'tactical';
  }
}

/** True once `on` has lasted CHIP_DELAY_MS. */
function useLasting(on: boolean) {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!on) { setLasting(false); return undefined; }
    const timer = window.setTimeout(() => setLasting(true), CHIP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [on]);
  return on && lasting;
}

/** `floor` names the pack floor the state speaks of, as "Chalet B"; null when the map has none. */
function detailedChip(coverage: DetailedCoverage, floor: string | null, slow: boolean, partial?: boolean): string {
  if (coverage === 'loading') return !slow ? 'Detailed' : partial ? 'Detailed loading furniture…' : 'Detailed loading…';
  if (coverage === 'unavailable') return 'Detailed unavailable · published view';
  if (!floor) return 'Detailed inactive · no Detailed scene for this map';
  return coverage === 'isolated' ? `Detailed · ${floor}` : coverage === 'partial' ? `Detailed partial · ${floor}`
    : `Detailed inactive · ${floor} required`;
}

export function Theater({ detail, match, map, browse, player, roundScope, players, embedded = false, initialEvent = false, source, returnTo, onOpenTeammate, matchUnavailable = false,
  sharedTime = null, onSharedTime, floor: sharedFloor, onFloor, railHost, railInline = true, replay, site: siteProp }: {
  replay?: RecapRound | null;
  /** Decoded round site when embedded in Match Review; standalone falls back to match rounds. */
  site?: string | null;
  detail: PlayableEngagement; match: AimMatch | null; map: Map3D | null | undefined; browse?: EngagementBrowse; player: string | null;
  roundScope?: number; players: AimStatus['players']; embedded?: boolean; initialEvent?: boolean; source?: { id: number; chosen: boolean; returnTo?: string };
  returnTo?: string; onOpenTeammate?: (target: TeammateEncounter, chosen: boolean) => void;
  matchUnavailable?: boolean;
  /** Match Review's shared round cursor, applied only when this window permits it. */
  sharedTime?: number | null;
  onSharedTime?: (t: number) => void;
  /** Shared Match Review floor band; the stage follows it when the map names it. */
  floor?: string | null;
  onFloor?: (floor: string | null) => void;
  railHost?: HTMLElement | null;
  railInline?: boolean;
}) {
  const e = detail.engagement;
  const compact = useCompactLayout();
  // A match return keeps the validated round scope, player, filter and focus.
  const returnMatch = useMemo(() => {
    if (!returnTo || source) return null;
    const parsed = parseAimHash(returnTo);
    return parsed.view === 'match' ? parsed : null;
  }, [returnTo, source]);
  const matchHref = returnMatch
    ? aimHref({ view: 'match', matchId: e.matchId, player, filter: returnMatch.filter, focus: returnMatch.focus })
    : aimHref({ view: 'match', matchId: e.matchId, player });
  const roundHref = returnMatch?.round === e.round && returnTo ? returnTo
    : aimHref({ view: 'match', matchId: e.matchId, round: e.round, player, filter: returnMatch?.filter, focus: e.id });
  const browsePlayer = returnMatch ? returnMatch.player ?? null : player;
  const context = useMemo(() => fightContext(detail), [detail]);
  const { t0, t1, contactT, killT } = detail.window;
  const start = initialEvent ? killT ?? e.t : contactT ?? e.t;
  // Opening from Match Review hands this stage the shared round cursor only when
  // that time genuinely falls inside this encounter's playback window. Outside
  // it, the encounter opens on its own contact/kill anchor and the caller shows
  // an explicit outside-window state instead of a clamped, misleading seek.
  const transfer = sharedTime === null ? null : usableInWindow(sharedTime, t0, t1);
  // The theater is keyed by encounter. A round-cursor echo must not recreate
  // its clock or interrupt playback.
  const [initialSharedTime] = useState(() => transfer?.kind === 'inside' ? transfer.t : null);
  const clock = useMemo(() => new PlaybackClock(t0, t1,
    initialSharedTime ?? Math.max(t0, Math.min(t1, start))), [t0, t1, start, initialSharedTime]);
  useClockDriver(clock);
  // Report the encounter's own clock back to Match Review so Replay, Coaching
  // and Native follow the same moment. While the cursor is outside the window
  // the stage reports only what the user actually seeks here.
  useEffect(() => {
    if (!embedded || !onSharedTime) return undefined;
    return clock.subscribeTime(onSharedTime);
  }, [embedded, onSharedTime, clock]);
  const [renderQuality, setRenderQuality] = useState(savedRenderQuality);
  const chooseQuality = (quality: RenderQuality) => {
    setRenderQuality(quality);
    try { window.localStorage.setItem(QUALITY_STORAGE_KEY, quality); } catch { /* keep the in-memory choice */ }
  };
  const [detailedState, setDetailedState] = useState<DetailedState>({ coverage: 'inactive', floor: -1 });
  const detailedSlow = useLasting(detailedState.coverage === 'loading');
  const [showRoomLabels, setShowRoomLabels] = useState(true);
  /** Presentation only: hides stage overlays without touching any analysis setting. */
  const [cleanView, setCleanView] = useState(false);
  const [preset, setPreset] = useState<CameraPreset>('orbit');
  const [presetNonce, setPresetNonce] = useState(0);
  const [floorMode, setFloorMode] = useState<FloorMode>('auto');
  const [reviewHeadingTime, setReviewHeadingTime] = useState<number | null>(null);
  useEffect(() => {
    if (sharedFloor === undefined) return;
    if (sharedFloor === null) { setFloorMode('auto'); return; }
    if (sharedFloor.toLowerCase() === 'all') { setFloorMode('all'); return; }
    const index = map?.floors.findIndex(entry => entry.name === sharedFloor) ?? -1;
    if (index >= 0) setFloorMode(index);
  }, [sharedFloor, map]);
  const [isolateFloor, setIsolateFloor] = useState(false);
  const floorGroup = useId();
  const [showOthers, setShowOthers] = useState(true);
  const [showInterior, setShowInterior] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [teammate, setTeammate] = useState<Actor | null>(null);
  const [analysisView, setAnalysisView] = useState<AnalysisPane>('target');
  const [focusView, setFocusView] = useState(false);
  const tabListId = useId();
  const tabRefs = useRef<Partial<Record<AnalysisPane, HTMLButtonElement | null>>>({});
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  // The rail holds only encounter setup and stage controls. Analysis always
  // owns the main column, whether the rail is expanded, collapsed or absent.
  const portalRail = embedded && railHost && !focusView;
  const inlineStageControls = focusView || !embedded || !railHost || !railInline;
  useEffect(() => {
    if (!focusView) return undefined;
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => dialogRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previous;
      // The trigger moves between the rail portal and the inline dock, so its
      // old node is usually detached. Restore the current control instead.
      requestAnimationFrame(() => {
        const toggle = document.querySelector<HTMLElement>('.aim-focus-toggle');
        const target = toggle?.isConnected ? toggle : restoreFocus.current;
        if (target?.isConnected) target.focus();
      });
    };
  }, [focusView]);
  const onDialogKeyDown = useCallback((ev: ReactKeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'Tab') return;
    const root = dialogRef.current;
    if (!root) return;
    const focusables = [...root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
    )].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!focusables.length) { ev.preventDefault(); root.focus(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (active === root || !root.contains(active)) {
      ev.preventDefault();
      (ev.shiftKey ? last : first).focus();
    } else if (ev.shiftKey && active === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && active === last) { ev.preventDefault(); first.focus(); }
  }, []);
  const selectTab = useCallback((pane: AnalysisPane) => setAnalysisView(pane), []);
  const onTabKeyDown = useCallback((ev: ReactKeyboardEvent<HTMLDivElement>) => {
    const index = ANALYSIS_TABS.findIndex((tab) => tab.id === analysisView);
    if (index < 0) return;
    let next = index;
    if (ev.key === 'ArrowRight') next = (index + 1) % ANALYSIS_TABS.length;
    else if (ev.key === 'ArrowLeft') next = (index - 1 + ANALYSIS_TABS.length) % ANALYSIS_TABS.length;
    else if (ev.key === 'Home') next = 0;
    else if (ev.key === 'End') next = ANALYSIS_TABS.length - 1;
    else return;
    ev.preventDefault();
    const pane = ANALYSIS_TABS[next].id;
    setAnalysisView(pane);
    tabRefs.current[pane]?.focus();
  }, [analysisView]);
  const [panels, setPanels] = useState<PanelState>(readPanels);
  const togglePanel = (key: PanelKey) => setPanels((current) => {
    const next = { ...current, [key]: !current[key] };
    try { window.localStorage.setItem(PANELS_STORAGE_KEY, JSON.stringify(next)); } catch { /* storage unavailable: keep in memory */ }
    return next;
  });
  useDockOffset();
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const webgl = useMemo(hasWebGL, []);
  const [stageView, setStageView] = useState<'3d' | 'tracks'>(() => webgl ? '3d' : 'tracks');
  useEffect(() => {
    if (stageView === 'tracks' && floorMode === 'all') {
      setFloorMode('auto');
      onFloor?.(null);
    }
  }, [stageView, floorMode, onFloor]);
  const stageRoot = useRef<HTMLDivElement>(null);
  // Clean view is effective only on the 3D stage; in the track view it is merely remembered.
  const clean = cleanView && stageView === '3d';
  /** Leaving clean view unmounts its exit button, so focus moves to the stage first. */
  const leaveClean = useCallback(() => {
    const active = document.activeElement;
    if (!active || active === document.body || active.classList.contains('aim-clean-exit')) {
      stageRoot.current?.focus({ preventScroll: true });
    }
    setCleanView(false);
  }, []);
  // One Esc does one thing: clean view first, then focus view. A control that consumed the
  // key, an open rail drawer (capture phase) or another dialog keeps it.
  useEffect(() => {
    if (!clean && !focusView) return undefined;
    const exit = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || !modalKeyOwned(ev, dialogRef.current)) return;
      if (clean && isTextEntry(ev.target)) return;
      ev.preventDefault();
      if (clean) leaveClean(); else setFocusView(false);
    };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [clean, focusView, leaveClean]);

  const kind = eventClass(e);
  // The other row of a mutual kill (the same opponent answered within 3 s), from the match list.
  const partner = useMemo(() => match?.rounds.flatMap((r) => r.engagements).find((x) => isMutualTrade(e, x)) ?? null, [match, e]);
  const defaultScope = isContact(e) ? 'contacts' : isFight(e) || (partner && isFight(partner)) ? undefined : 'all';
  const scope = browse ?? defaultScope;
  const ordered = useMemo(() => {
    const rounds = (match?.rounds ?? []).filter((r) => roundScope === undefined || r.round === roundScope);
    if (scope === 'all') return rounds.flatMap((r) => r.engagements);
    if (scope === 'contacts') return rounds.flatMap((r) => r.engagements.filter(isContact));
    // Duels, with both rows of a mutual kill kept next to each other.
    return rounds.flatMap((r) => combineTrades(r.engagements).flatMap(({ e: x, pair, mutual }) =>
      isFight(x) ? [x, ...(pair && (mutual || isFight(pair)) ? [pair] : [])] : []));
  }, [match, scope, roundScope]);
  const index = ordered.findIndex((x) => x.id === e.id);
  const prev = index > 0 ? ordered[index - 1] : null;
  const next = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : null;
  const round = match?.rounds.find((r) => r.round === e.round);
  const roundSite = aimBlueprintSite(embedded, siteProp, round?.site);
  const mapName = mapLabel(match?.match.map ?? detail.map, match?.match.mapName ?? detail.mapName);
  const playedAt = match?.match.playedAt;
  const playerActor = detail.actors.find((a) => a.role === 'player');
  const enemyActor = detail.actors.find((a) => a.role === 'enemy');
  // One set of yaw validity spans drives the scrubber hatches, chart shading and chart breaks.
  const yaw = useMemo(() => {
    if (!playerActor) return [] as YawSpan[];
    const death = deathTime(detail, playerActor);
    return yawSpans(playerActor.track, t0, death !== null ? Math.min(t1, death) : t1);
  }, [detail, playerActor, t0, t1]);
  const sampleHz = useMemo(() => Math.round(1 / Math.max(0.01, playerActor ? yawSpacing(playerActor.track) : 0.037)), [playerActor]);
  const playerCoverage = useMemo(() => followCoverage(detail, 'player', { t0, t1 }), [detail, t0, t1]);
  const enemyCoverage = useMemo(() => followCoverage(detail, 'enemy', { t0, t1 }), [detail, t0, t1]);
  const sampleTimes = useMemo(() => [...new Set([playerActor, enemyActor]
    .flatMap((actor) => (actor?.track ?? []).filter(hasPosition).map((row) => row[0])))].sort((a, b) => a - b), [playerActor, enemyActor]);
  const contactEstimated = estimatedContact(e);
  const mapStatus = map === undefined ? 'loading' : map === null ? 'missing' : map.registration.status;
  const mapUsable = map && (map.registration.status === 'fitted' || map.registration.status === 'approximate') && map.floors.length > 0;
  const stageMap = mapUsable ? map : null;
  const detailedOffered = Boolean(stageMap && stageMap.registration.status === 'fitted' && hasPack(stageMap.map));
  const interior = useMemo(() => interiorCoverage(stageMap), [stageMap]);
  const [showActivity, setShowActivity] = useState(true);
  const stageFloors = useMemo(() => registeredReplayBands(stageMap), [stageMap]);
  const activityWindow = useMemo(() => ({ t0, t1 }), [t0, t1]);
  const activitySignals = useMemo(() => replay ? replayActivity(replay) : null, [replay]);
  const activity = useMemo(() => replay && showActivity && activitySignals ? {
    signals: activitySignals,
    effects: replay.effectKey ? readEffects(replay.effectKey, stageMap, replay.duration) : [],
  } : undefined, [replay, showActivity, stageMap, activitySignals]);
  const [activityNotice, setActivityNotice] = useState<string | null>(null);
  const [activityFocus, setActivityFocus] = useState<{ point: [number, number, number]; nonce: number } | null>(null);
  const jumpToActivity = useCallback((candidate: NativeGadgetCandidate, _band: string | null) => {
    const target = activityJump(candidate, stageFloors, activityWindow);
    if (!target.ok) { setActivityNotice(target.reason); return; }
    setActivityNotice(null);
    clock.setPlaying(false);
    clock.seek(target.time);
    if (stageView === '3d') {
      setPreset('orbit');
      setPresetNonce((n) => n + 1);
      setActivityFocus((previous) => ({ point: [candidate.x, candidate.y, candidate.z], nonce: (previous?.nonce ?? 0) + 1 }));
    }
    if (target.floor) {
      const index = stageMap?.floors.findIndex(floor => floor.name === target.floor) ?? -1;
      if (index >= 0) {
        setFloorMode(index);
        onFloor?.(target.floor);
      }
    }
  }, [clock, stageFloors, activityWindow, stageMap, onFloor, stageView]);
  const [showEstimates, setShowEstimates] = useState(true);
  const openings = useMemo(() => replay ? automaticOpenings(stageMap, replay).filter(c => c.time <= t1) : [],
    [stageMap, replay, t1]);
  const events = useMemo(() => replayEvents(detail), [detail]);
  const contexts = useMemo(() => new Map(events.map((ev) => [ev.id, eventContext(detail, ev, stageMap)])), [detail, events, stageMap]);
  const eventAt = useCallback((t: number) => {
    const event = activeReplayEvent(events, selectedEvent, t);
    return event ? contexts.get(event.id) ?? null : null;
  }, [contexts, events, selectedEvent]);
  const preload = useCallback(() => {
    if (!stageMap || !detailedOffered) return;
    const t = clock.t;
    let index = 0;
    if (typeof floorMode === 'number') index = floorMode;
    else if (floorMode === 'auto') {
      const context = eventAt(t);
      const floors = [...detail.actors.filter(actor => actor.role === 'player' || actor.role === 'enemy')
        .map(actor => encounterActorFloor(detail, actor, stageMap, t).floor), ...context?.ghosts.map(ghost => ghost.floor) ?? []]
        .filter((floor): floor is number => floor !== null);
      index = isolateFloor ? encounterFloor(stageMap, detail, t, floorMode, preset === 'enemy', context) ?? 0
        : floors.length ? Math.min(...floors) : 0;
    }
    preloadDetailed(stageMap, [index]);
  }, [stageMap, detailedOffered, clock, floorMode, eventAt, detail, isolateFloor, preset]);
  useEffect(() => {
    if (stageView === '3d' && renderQuality === 'detailed') preload();
  }, [stageView, renderQuality, preload]);
  const watchHref = (id: number, browseMode = scope) => aimHref({ view: 'engagement', id, browse: browseMode, player: browsePlayer, matchId: e.matchId, round: roundScope,
    returnTo: returnMatch ? returnTo : undefined });

  const choosePreset = useCallback((p: CameraPreset) => {
    // A camera choice never clears an explicit floor. Follow ("Auto") stays
    // auto; a named floor or All stays selected and the shared header/URL agree.
    if (p === 'pov' || p === 'enemy' || p === 'chase') {
      // Opening a follow view on a gap or an unknown heading jumps to the
      // first moment in the window that has both a live pose and a recorded
      // yaw; the on-stage notice explains if there is none.
      const role = p === 'enemy' ? 'enemy' : 'player';
      const status = followViewStatus(detail, role, clock.t, { t0, t1 });
      if (status.mode !== 'first-person' && status.firstUsableT !== null && status.firstUsableT !== clock.t) {
        clock.setPlaying(false);
        clock.seek(status.firstUsableT);
      }
    }
    setPreset(p);
    setPresetNonce((n) => n + 1);
  }, [clock, detail, t0, t1]);
  const chooseFighter = useCallback((actor: Actor | undefined, view: 'pov' | 'enemy') => {
    if (!webgl || !actor) return;
    setTeammate(null);
    setSelected(actor.name);
    setStageView('3d');
    choosePreset(view);
  }, [choosePreset, webgl]);
  const chooseEnemy = useCallback(() => chooseFighter(enemyActor, 'enemy'), [chooseFighter, enemyActor]);
  const choosePlayer = useCallback(() => chooseFighter(playerActor, 'pov'), [chooseFighter, playerActor]);
  const selectActor = useCallback((actor: Actor) => {
    if (actor.role === 'enemy') { chooseEnemy(); return; }
    if (actor.role === 'player' && webgl) { choosePlayer(); return; }
    if (actor.role === 'teammate') {
      clock.setPlaying(false);
      setSelected(actor.name);
      setTeammate(actor);
      setAnalysisView('position');
      return;
    }
    setTeammate(null);
    setSelected((name) => name === actor.name ? null : actor.name);
  }, [chooseEnemy, choosePlayer, clock, webgl]);
  const openTeammate = useCallback((target: TeammateEncounter, chosen: boolean) => {
    if (onOpenTeammate) { onOpenTeammate(target, chosen); return; }
    navigateAim({ view: 'engagement', id: target.detail.engagement.id, player: target.player, matchId: e.matchId, round: e.round, from: e.id, chosen, at: target.detail.engagement.t, returnTo: window.location.hash });
  }, [e.id, e.matchId, e.round, onOpenTeammate]);
  const step = useCallback(
    (dir: number, big = false) => {
      clock.setPlaying(false);
      if (big) {
        clock.seek(clock.t + dir);
        return;
      }
      // Include both fighters so a pitch row from either can be inspected exactly.
      const eps = 1e-4;
      const next = dir > 0 ? sampleTimes.find((t) => t > clock.t + eps) : [...sampleTimes].reverse().find((t) => t < clock.t - eps);
      clock.seek(next ?? (dir > 0 ? t1 : t0));
    },
    [clock, sampleTimes, t0, t1],
  );

  const onKey = useCallback((ev: KeyboardEvent | ReactKeyboardEvent) => {
      if (ev.defaultPrevented) return;
      const target = ev.target instanceof Element ? ev.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.code === 'Space' && !target?.closest('button, a, summary')) {
        ev.preventDefault();
        clock.setPlaying(!clock.playing);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        if (target?.closest('[role="slider"]')) return;
        ev.preventDefault();
        step(ev.key === 'ArrowRight' ? 1 : -1, ev.shiftKey);
      } else if (stageView === '3d' && /^[1-5]$/.test(ev.key)) {
        choosePreset(PRESETS[Number(ev.key) - 1].key);
      } else if (!embedded && ev.key === '[' && prev) {
        navigateAim({ view: 'engagement', id: prev.id, browse: scope, player: browsePlayer, matchId: e.matchId, round: roundScope,
          returnTo: returnMatch ? returnTo : undefined });
      } else if (!embedded && ev.key === ']' && next) {
        navigateAim({ view: 'engagement', id: next.id, browse: scope, player: browsePlayer, matchId: e.matchId, round: roundScope,
          returnTo: returnMatch ? returnTo : undefined });
      } else if (ev.key === 'k' || ev.key === 'K') {
        clock.setPlaying(false);
        if (killT !== null) { setSelectedEvent('elimination'); setPresetNonce((n) => n + 1); clock.seek(killT); }
      } else if (ev.key === 'c' || ev.key === 'C') {
        clock.setPlaying(false);
        if (contactT !== null) { setSelectedEvent('contact'); setPresetNonce((n) => n + 1); clock.seek(contactT); }
      } else if (mapUsable && (ev.key === 'f' || ev.key === 'F')) {
        const floors = mapUsable && map ? map.floors.flatMap((floor, i) => !embedded || floor.zBand ? [i] : []) : [];
        const choices: FloorMode[] = isolateFloor || stageView === 'tracks' ? ['auto', ...floors] : ['auto', 'all', ...floors];
        const nextMode = choices[(choices.indexOf(floorMode) + 1) % choices.length];
        setFloorMode(nextMode);
        onFloor?.(nextMode === 'auto' ? null : nextMode === 'all' ? 'all' : map?.floors[nextMode]?.name ?? null);
      }
  }, [clock, step, choosePreset, prev, next, killT, contactT, map, mapUsable, isolateFloor, scope, browsePlayer, e.matchId, roundScope, stageView, embedded, returnMatch, returnTo, floorMode, onFloor]);

  useEffect(() => {
    if (embedded) return;
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [embedded, onKey]);

  const rel = (t: number) => (killT !== null ? t - killT : t - t0);
  const feedMarkers: Marker[] = [...new Map(events.map((ev) => [`${ev.kind}:${ev.t}`, ev])).values()]
    .filter((ev) => ev.kind !== 'feed' || !events.some((a) => a.kind === 'kill' && a.t === ev.t));
  // Recorded magazine decrements and upward jumps for the two fighters. The
  // owner is inferred and a decrement can aggregate a burst, so these mark the
  // counter, not a per-bullet shot log.
  const ammoMarkers: Marker[] = (['player', 'enemy'] as const).flatMap((role) => {
    const actor = detail.actors.find((item) => item.role === role);
    if (!actor?.ammo) return [];
    return [
      ...actor.ammo.shots.map((t) => ({ t, kind: `ammo-shot-${role}`,
        label: `${actor.name} magazine decrement`, source: 'recorded magazine drop; owner inferred' })),
      ...actor.ammo.reloads.map((t) => ({ t, kind: `ammo-reload-${role}`,
        label: `${actor.name} reload or pickup`, source: 'recorded magazine increase; owner inferred' })),
    ];
  });
  const markers: Marker[] = [...feedMarkers, ...ammoMarkers];
  const headingSample = context?.samples.find(sample => sample.time === reviewHeadingTime)
    ?? context?.samples.find(sample => sample.peak) ?? context?.samples[0];
  const reviewSteps: ReplayEvent[] = events.filter(event => event.id === 'contact' || event.id === 'elimination');
  if (headingSample && !reviewSteps.some(event => event.t === headingSample.time)) {
    reviewSteps.push({ id: 'review-heading', t: headingSample.time, kind: 'other', label: 'Heading sample',
      source: 'Recorded heading with paired positions', description: `${context?.victim}: ${signedDeg(headingSample.signedDegrees)}` });
  }
  reviewSteps.sort((a, b) => a.t - b.t);
  const seekReview = (event: ReplayEvent) => {
    setSelectedEvent(event.id);
    clock.setPlaying(false);
    clock.seek(event.t);
  };
  const aimLabel = contactT === null ? 'anchor' : 'contact';
  const aimFactLabel = contactEstimated ? AIM_FALLBACK_LABEL : `Looking at ${aimLabel}`;
  // In a mutual kill the death-side row carries the pre-death facing measurement.
  const deathRow = partner && partner.playerDied && !partner.playerKilled ? partner : e;
  const support = useMemo(() => {
    if (!playerActor || !playerDied(e) || e.playerDeathT == null) return null;
    const t = e.playerDeathT - .5;
    if (t < t0 || t > t1) return null;
    const me = sampleLivePose(playerActor.track, t, e.playerDeathT);
    if (!me) return null;
    const teammates = detail.actors.filter((a) => a.role === 'teammate' && (deathTime(detail, a) ?? Infinity) > t);
    const observed = teammates.flatMap((a) => {
      const p = sampleLivePose(a.track, t, deathTime(detail, a));
      return p ? [{ name: a.name, range: Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z), height: p.z - me.z }] : [];
    });
    const closest = observed.reduce<(typeof observed)[number] | undefined>((best, next) => !best || next.range < best.range ? next : best, undefined);
    return closest ? { ...closest, coverage: `${observed.length}/${teammates.length} teammates with no earlier timed death had positions` } : null;
  }, [detail, e, playerActor, t0, t1]);

  const anchorAvailability = useMemo(() => {
    const at = killT ?? e.t;
    return [playerActor, enemyActor].flatMap((actor) => actor ? [actorAvailability(detail, actor, at)] : []);
  }, [detail, playerActor, enemyActor, killT, e.t]);

  const aimEvidence = useMemo(() => {
    if (!isFight(e) || e.excluded) return null;
    const end = detail.window.killT;
    if (end == null) return null;
    const fighters = detail.actors.filter(a => a.role === 'player' || a.role === 'enemy');
    const usable = detail.series.yawError.filter(([t, value]) => value != null && t < end && fighters.length === 2 &&
      fighters.every(a => sampleLivePose(a.track, t, deathTime(detail, a), gapThreshold(a.track))));
    const start = detail.window.contactT ?? end - 2;
    return {
      best: bestAlignmentSample(usable, end, detail.window.t0),
      progression: aimProgression(usable, start, end, detail.window.t0, alignThresholdDeg(e.distanceM)),
    };
  }, [detail, e]);
  const storyAvailable = Boolean(aimEvidence?.progression) && killT !== null;

  const aimFacts = [
    {
      label: aimFactLabel,
      value: e.horizontalErrorDeg == null ? e.reasons?.horizontalErrorDeg ?? 'Not measured' : signedDeg(e.horizontalErrorDeg),
      hint: `Horizontal angle between your recorded heading (${headingSourceText(e.yawSource ?? e.plotYawSource)}) and the enemy. R = heading right of target.${contactEstimated ? ' No contact was detected, so this is read 2 s before the kill.' : ''}`,
      tone: e.horizontalErrorDeg === null ? 'na' : Math.abs(e.horizontalErrorDeg) <= 5 ? 'good' : Math.abs(e.horizontalErrorDeg) > 20 ? 'bad' : undefined,
    },
    ...(isFight(e) && killT !== null ? [{
      label: 'Heading at elimination',
      // The kill feed supplies only a headshot flag for kills; shots and hits are not decoded.
      value: e.horizontalErrorKillDeg == null ? e.reasons?.horizontalErrorKillDeg ?? 'Not measured' : signedDeg(e.horizontalErrorKillDeg),
      hint: `Horizontal angle from your recorded heading (${headingSourceText(e.killYawSource ?? e.plotKillYawSource)}) to the enemy. The elimination anchor is outcome time and can trail the shot by about a second.${e.playerKilled ? ` ${headshotLabel(e.headshot)}.` : ''}`,
      tone: e.horizontalErrorKillDeg == null ? 'na' : Math.abs(e.horizontalErrorKillDeg) <= 5 ? 'good' : Math.abs(e.horizontalErrorKillDeg) > 20 ? 'bad' : undefined,
    }] : []),
    { label: `Vertical offset at ${aimLabel} · nearest pitch`, value: e.verticalErrorDeg == null ? 'Not measured' : verticalDeg(e.verticalErrorDeg),
      hint: e.reasons?.verticalErrorDeg ?? 'Estimate from observed pitch within 100 ms of the anchor, assuming equal eye heights. Charts pair pitch with heading at one tick.' },
    ...(e.pitchDeg != null ? [{ label: 'Recorded pitch from level', value: verticalDeg(e.pitchDeg) }] : []),
    ...(e.verticalErrorKillDeg != null && killT !== null ? [{ label: 'Vertical offset at elimination · nearest pitch', value: verticalDeg(e.verticalErrorKillDeg), hint: 'Estimate from observed pitch within 100 ms of the elimination anchor, assuming equal eye heights. Charts pair pitch with heading at one tick.' }] : []),
    { label: 'In head-widths', value: e.horizontalErrorHead === null ? 'n/a' : `${Math.abs(e.horizontalErrorHead).toFixed(1)}`, hint: e.reasons?.horizontalErrorHead },
     { label: 'Best in last 2 s · engine summary', value: deg(e.minAbsError2sDeg), hint: 'Stored minimum horizontal error. The seekable sample below uses a separate live-pose filter and can differ.' },
    {
      label: 'Time to align',
      value: e.timeToAlignMs === null ? 'n/a' : `${e.timeToAlignMs} ms`,
      hint: e.reasons?.timeToAlignMs,
      tone: e.timeToAlignMs === null ? 'na' : undefined,
    },
    ...(playerDied(e)
      ? [{ label: 'Facing killer · 0.5 s before death', value: deathRow.facingKiller == null ? deathRow.reasons?.facingKiller ?? 'Not measured' : deathRow.facingKiller ? 'Heading within 30°' : 'Heading more than 30° off', hint: 'Horizontal offset of recorded heading from the killer, 0.5 seconds before death.', tone: deathRow.facingKiller === false ? 'bad' : deathRow.facingKiller ? 'good' : 'na' }]
      : []),
    { label: 'Longest yaw gap', value: e.maxYawGapMs === null ? 'n/a' : `${e.maxYawGapMs} ms`, hint: 'Longest time between heading samples in the window' },
    ...(isFight(e) ? [
      { label: `Pre-aim mean · 1 s before ${contactEstimated ? 'assumed start' : 'contact'}`,
        value: e.preAimMeanAbsDeg == null ? e.reasons?.preAimMeanAbsDeg ?? 'n/a' : deg(e.preAimMeanAbsDeg),
        hint: 'Mean absolute horizontal error across heading samples in the 1 s before contact. Fallback rows measure from an assumed start.' },
      { label: 'Peak heading turn',
        value: e.peakYawSpeedDegS != null ? `${Math.round(e.peakYawSpeedDegS)}°/s`
           : e.reasons?.peakYawSpeedDegS ?? 'Not measured',
        hint: e.peakYawSpeedDegS != null ? 'Largest observed rate of change between recorded heading samples.'
           : 'No validated turn rate was stored for this engagement.' },
      { label: 'Heading overshoot',
        value: e.overshoot == null ? e.reasons?.overshoot ?? 'n/a'
           : e.overshoot === false ? 'Did not exceed threshold'
             : 'Recorded',
        hint: 'Heading response past the target after contact. Not recoil and not a missed shot.',
        tone: e.overshoot == null ? 'na' : undefined },
      { label: `Heading coverage · ${contactEstimated ? 'assumed start' : 'contact'} to anchor`,
        value: e.yawCoverage == null ? 'n/a' : `${Math.round(e.yawCoverage * 100)}%`,
        hint: 'Share of 36 ms slots containing a heading sample in the measured scope.' },
    ] : []),
  ];
  const facts = [
    { label: kind === 'contact' ? 'Separation at contact' : 'Separation near elimination', value: fightRange(e),
      hint: e.reasons?.distanceM ?? (e.distanceKind === '3d' ? 'Straight-line separation between recorded pawn positions, including elevation.' : undefined) },
    { label: 'Elevation', value: elevationLabel(e.elevationRel) },
    ...aimFacts,
    { label: 'Your movement', value: motionLabel(e.motion) },
  ];

  const scene3d =
    !webgl ? (
      <StageFallback reason="WebGL isn't available in this browser, so the 3D theater is off. Every fact and chart on this page is still accurate." />
    ) : (
      <SceneBoundary fallback={<StageFallback reason="The 3D renderer failed to start. Choose Top-down tracks to replay the same moment." />}>
        <Suspense fallback={<div className="aim-stage__loading"><span className="spinner spinner--large" /> Loading 3D theater…</div>}>
          {map !== undefined ? (
            <Theater3D
              detail={detail}
              map={stageMap}
              clock={clock}
              preset={preset}
              renderQuality={detailedOffered ? renderQuality : 'tactical'}
              onDetailedCoverage={setDetailedState}
              showRoomLabels={showRoomLabels}
              cleanView={cleanView}
              presetNonce={presetNonce}
              activityFocus={activityFocus}
              onActivityFocused={() => setActivityFocus(null)}
              floorMode={floorMode}
              isolateFloor={isolateFloor}
              showOthers={showOthers}
              showInterior={showInterior}
              activity={activity}
              openings={showEstimates && openings.length ? openings : undefined}
              selected={selected}
              eventAt={eventAt}
              onSelect={selectActor}
              onDeselect={() => setSelected(null)}
              onPreset={(p) => setPreset(p)}
              onReady={() => setReady(true)}
              site={roundSite}
            />
          ) : (
            <div className="aim-stage__loading"><span className="spinner spinner--large" /> Loading map geometry…</div>
          )}
        </Suspense>
      </SceneBoundary>
    );
  const cameras = stageView === '3d' ? <div className="aim-stage__cams" role="toolbar" aria-label="Camera">
    {PRESETS.map((p, i) => {
      const coverage = p.key === 'enemy' ? enemyCoverage : p.key === 'pov' ? playerCoverage : null;
      const recorded = coverage ? ` — ${coverage.recordedSeconds.toFixed(1)} of ${coverage.windowSeconds.toFixed(1)} s recorded with heading` : '';
      return (
        <button key={p.key} type="button" className={preset === p.key ? 'is-active' : ''} aria-pressed={preset === p.key}
          onClick={() => choosePreset(p.key)} title={`${p.hint}${recorded}  (${i + 1})`}
          aria-label={`${p.label}${coverage ? ` · ${coverage.recordedSeconds.toFixed(1)} of ${coverage.windowSeconds.toFixed(1)} s recorded` : ''}`}>
          <kbd>{i + 1}</kbd>{p.label}
        </button>
      );
    })}
  </div> : null;

  const targetPanel = (
        <div className="aim-tab-panel-stack" onKeyDown={embedded && focusView ? onKey : undefined}>
          <div className="aim-panel-toggles" role="group" aria-label="Target panels">
            <span>Show</span>
            {PANELS.filter((p) => (p.key === 'story' && storyAvailable) || p.key === 'placement').map((p) => (
              <button key={p.key} type="button" className="aim-panel-toggle" aria-pressed={panels[p.key]}
                title={p.hint} onClick={() => togglePanel(p.key)}>{p.label}</button>
            ))}
          </div>
          {storyAvailable && <div hidden={!panels.story}>
            <AimStory progression={aimEvidence!.progression!} contactEstimated={contactEstimated}
              enemy={e.enemy || 'the opponent'} won={Boolean(e.playerKilled)} headshot={Boolean(e.headshot)} alignReason={e.timeToAlignMs == null ? e.reasons?.timeToAlignMs : undefined}
              onSeek={(t) => { clock.setPlaying(false); clock.seek(t); }} />
          </div>}
          {/* Hidden rather than unmounted so a chosen reference engagement survives toggling. */}
          <div hidden={!panels.placement}>
            <PlacementPanel clock={clock} detail={detail} players={players} player={player} compare={!embedded} />
          </div>
          {!storyAvailable && !panels.placement && <p className="aim-muted">Both target panels are hidden. Use Show above to reopen them.</p>}
        </div>
  );
  const fightBriefPanel = (
        <section className="aim-card aim-fight-brief" aria-labelledby="fight-brief">
          <p className="eyebrow">Review this moment</p>
          <h3 id="fight-brief">{playerDied(e) ? 'What happened before the loss?' : 'What shaped this fight?'}</h3>
          <dl>
            {context?.samples.length ? <div><dt>{context.victim}’s heading samples before elimination</dt><dd>
              <div className="aim-fight-samples__head" aria-hidden="true">
                <span>Δ time</span><span>Heading</span><span>Elevation</span><span>Support</span><span>Action</span>
              </div>
              <ul className="aim-fight-samples aim-fight-samples--brief">
                {context.samples.map((sample) => <li key={sample.time} className={sample.peak ? 'is-peak' : undefined}>
                  <span className="aim-fight-samples__time">−{sample.secondsBeforeAnchor.toFixed(2)} s</span>
                  <span className="aim-fight-samples__heading">{signedDeg(sample.signedDegrees)} · opponent {sample.absDegrees >= 90 ? 'behind' : 'off'} the recorded heading</span>
                  <span className="aim-fight-samples__height">{sample.height == null ? 'height unavailable' : Math.abs(sample.height) < 0.15 ? 'same height' : `${num(Math.abs(sample.height), 1, ' m')} ${sample.height > 0 ? 'higher' : 'lower'}`}</span>
                  <span className="aim-fight-samples__support">{sample.support ? `nearest ${sample.support.name} ${num(sample.support.distance, 1, ' m')} (${sample.supportTracked}/${sample.supportEligible} tracked)` : `no tracked teammate position (0/${sample.supportEligible})`}</span>
                   {sample.setupDistance != null && <span className="aim-fight-samples__setup">{num(sample.setupDistance, 1, ' m')} horizontally from estimated setup</span>}
                   <small className="aim-fight-samples__source">Position evidence: {sample.positionSources.join(' / ')}{sample.support && ` · teammate ${sample.support.source}`}</small>
                   <button className="btn btn--ghost aim-fight-samples__seek" type="button"
                    aria-label={`Show heading sample at ${sample.time.toFixed(3)} s`}
                    onClick={() => {
                      setReviewHeadingTime(sample.time);
                      clock.setPlaying(false);
                      clock.seek(sample.time);
                    }}>Show</button>
                </li>)}
              </ul>
              <small className="aim-muted">Observed heading rows with paired tracked positions. R = recorded heading right of target. Height is the tracked foot/elevation difference; support and setup are positions, not trade cover or intent. Shots and visibility are unavailable.</small>
            </dd></div> : context?.peak && <div><dt>{context.victim}’s heading before elimination</dt><dd>
              {context.killer} was {context.peak.degrees >= 90 ? 'behind their recorded heading' : 'off their recorded heading'} at one sampled moment: <strong>{Math.round(context.peak.degrees)}° off</strong> · {Math.round(((killT ?? context.peak.time) - context.peak.time) * 1000)} ms before the replay anchor.
              {' '}<button className="btn btn--ghost" type="button" onClick={() => { clock.setPlaying(false); clock.seek(context.peak!.time); }}>Show heading sample</button>
            </dd></div>}
            {context?.nearest && <div><dt>{context.victim}’s nearest tracked teammate · ½ s before elimination</dt><dd>
              {context.nearest.name} · {num(context.nearest.distance, 1, ' m')} ({context.tracked}/{context.eligible} teammates with positions){Math.abs(context.nearest.elevation) >= 1.5 ? ` · ${num(Math.abs(context.nearest.elevation), 1, ' m')} ${context.nearest.elevation > 0 ? 'higher' : 'lower'}` : ''}.
            </dd></div>}
            {context?.setupDistance != null && <div><dt>Defender distance from setup · ½ s before elimination</dt><dd>
              {num(context.setupDistance, 1, ' m')} horizontally from the estimated preparation center · {context.roam ? 'beyond' : 'within'} the {context.setup?.roamDistanceM} m roam threshold. This describes position, not the player’s role or intent.
            </dd></div>}
            {anchorAvailability.length ? <div><dt>Life state and HP at the replay anchor</dt><dd>
              <ul className="replay-health-roster">{anchorAvailability.map(availability => <li key={availability.name}>
                <span>{availabilitySentence(availability)}</span><HealthBar health={availability.health} />
              </li>)}</ul>
            </dd></div> : null}
            <div><dt>Looking · {contactEstimated ? '2 s before elimination' : 'at contact'}</dt><dd>{e.horizontalErrorDeg != null ? `${signedDeg(e.horizontalErrorDeg)} horizontally` : 'Horizontal heading not measured'}{e.verticalErrorDeg != null ? ` · ${verticalDeg(e.verticalErrorDeg)} vertically (est.)` : ' · no vertical estimate'}</dd></div>
            {isFight(e) && killT !== null && e.horizontalErrorKillDeg != null && <div><dt>Heading · at elimination</dt><dd>{signedDeg(e.horizontalErrorKillDeg)} horizontally{e.verticalErrorKillDeg != null ? ` · ${verticalDeg(e.verticalErrorKillDeg)} vertically (nearest pitch estimate)` : ' · vertical not measured'}{e.playerKilled ? ` · ${headshotLabel(e.headshot)}` : ''}<br /><small className="aim-muted">Recorded heading at outcome time. The feed time can trail the shot by about a second.</small></dd></div>}
            <div><dt>Position · {kind === 'contact' ? 'at contact' : 'near elimination'}</dt><dd>{fightRange(e)} · {e.elevationRel ? elevationLabel(e.elevationRel) : 'elevation unavailable'}</dd></div>
            {playerDied(e) && <div><dt>Facing · ½ second before death</dt><dd>{deathRow.facingKiller == null ? 'Heading not measured' : deathRow.facingKiller ? 'Heading within 30° of the opponent' : 'Heading more than 30° off the opponent'}</dd></div>}
            {support && <div><dt>Nearest tracked teammate · ½ second before death</dt><dd>{support.name} · {num(support.range, 1, ' m')}{Math.abs(support.height) >= 1.5 ? ` · ${num(Math.abs(support.height), 1, ' m')} ${support.height > 0 ? 'higher' : 'lower'}` : ''}<br /><small className="aim-muted">{support.coverage}. Distance alone doesn’t establish trade coverage.</small></dd></div>}
            {(playerActor?.ammo || enemyActor?.ammo) && <div><dt>Recorded counter · inferred owner</dt><dd>
              <ul className="aim-fight-samples">
                {[playerActor, enemyActor].map((actor) => {
                  if (!actor) return null;
                  const ammo = actor.ammo;
                  if (!ammo) return <li key={actor.name}>{actor.name}: counter unknown</li>;
                  const last = ammo.samples[ammo.samples.length - 1];
                  const drops = `${ammo.shots.length} counter drop${ammo.shots.length === 1 ? '' : 's'}`;
                  const reloads = `${ammo.reloads.length} possible reload${ammo.reloads.length === 1 ? '' : 's'}/pickup`;
                  return <li key={actor!.name}>{actor!.name}: {last
                    ? `last recorded counter ${last[1]} at ${last[0].toFixed(1)} s elapsed`
                    : 'no recorded counter in this window'} · {drops} · {reloads} (inferred owner)</li>;
                })}
              </ul>
              <small className="aim-muted">Recorded counter changes, not decoded per-bullet shots: one drop is shown per recorded packet and can span a burst. The weapon owner is inferred, not a HUD reading; absence of a reload jump is unknown.</small>
            </dd></div>}
          </dl>
          {playerDied(e) && e.playerDeathT != null && e.playerDeathT - .5 >= t0 && e.playerDeathT - .5 <= t1 &&
            <button className="btn btn--ghost" type="button" onClick={() => { clock.setPlaying(false); clock.seek(e.playerDeathT! - .5); }}>Replay ½ second before death</button>}
          <p className="aim-footnote">Facing uses the recorded heading, a pawn-record heading that is not a verified camera direction. Visibility and shot outcomes before the recorded elimination are unavailable.</p>
        </section>
  );
  const positionPanel = (
        <div className="aim-tab-panel-stack">
          <div className="aim-panel-toggles" role="group" aria-label="Position panels">
            <span>Show</span>
            {PANELS.filter((p) => p.key === 'floors' || p.key === 'coverage').map((p) => (
              <button key={p.key} type="button" className="aim-panel-toggle" aria-pressed={panels[p.key]}
                title={p.hint} onClick={() => togglePanel(p.key)}>{p.label}</button>
            ))}
          </div>
          {!embedded && (mapUsable && map ? (
            <section className="aim-card" aria-label="Floors">
              <header className="aim-card__head"><div><p className="eyebrow">View</p><h3>Floors</h3></div></header>
              <div className="aim-floorsel" role="radiogroup" aria-label="Floors (F)">
                {(['auto', ...(stageView === '3d' && !isolateFloor ? ['all'] : [])] as FloorMode[]).concat(map.floors.map((_, i) => i)).map((m) => (
                  <label key={m} className="aim-choice" title={typeof m === 'number' && map.floors[m].zBand === null ? 'No decoded altitude band for this floor' : undefined}>
                    <input type="radio" name={floorGroup} value={m} checked={floorMode === m || (m === 'auto' && stageView === 'tracks' && floorMode === 'all')} onChange={() => { setFloorMode(m); onFloor?.(typeof m === 'number' ? map.floors[m].name : m === 'all' ? 'all' : null); }} />
                    <span>{m === 'auto' ? 'Auto' : m === 'all' ? 'All' : `${map.floors[m].name}${map.floors[m].zBand === null ? ' · unbanded' : ''}`}</span>
                  </label>
                ))}
              </div>
            </section>
          ) : <p className="aim-muted">Floor geometry unavailable — grids show the native floor levels.</p>)}
          {embedded && <p className="aim-muted">Floors follow the Match Review header floor and Follow control.</p>}
          <div hidden={!panels.floors}>
            <FighterFloors clock={clock} detail={detail} map={stageMap} mode={floorMode} preset={stageView === '3d' ? preset : null} />
          </div>
          <div hidden={!panels.coverage} className="aim-card aim-coverage-panel">
            <CoverageStrip detail={detail} t0={t0} t1={t1} />
            <AvailabilityStrip clock={clock} detail={detail} />
          </div>
          {teammate && <TeammateLookup key={teammate.name} teammate={teammate} detail={detail} onOpen={openTeammate}
            onClose={() => { setTeammate(null); setSelected(null); }} />}
          <section className="aim-card aim-position-actors" aria-label="Players and follow view">
            <header className="aim-card__head"><div><p className="eyebrow">View</p><h3>Players</h3></div></header>
            <ul className="aim-actor-list">
              {detail.actors.map((a) => (
                <ActorRow key={a.name} actor={a} detail={detail} clock={clock} selected={selected === a.name || (a.role === 'enemy' && preset === 'enemy')}
                  disabled={a.role === 'enemy' && !webgl} onSelect={() => selectActor(a)} />
              ))}
            </ul>
          </section>
        </div>
  );
  const chartsPanel = (
        <section className="aim-card" aria-label="Aim and movement charts">
          <EngagementCharts clock={clock} detail={detail} markers={markers} yaw={yaw} />
        </section>
  );
  const measurementsPanel = (
        <section className="aim-card" aria-label="Measurements and coverage">
          <p className="aim-footnote">{contactEstimated ? 'The opening reading uses the fallback 2 seconds before elimination.' : `The opening reading uses ${aimLabel}.`} Measurements use recorded headings, pitch and decoded positions.</p>
          <FactGrid facts={facts} />
          {aimEvidence && <div className="aim-evidence">
            <h4>Sample-level evidence · same replay clock</h4>
            <ul>
              {aimEvidence.best ? <li>
                <span>Best live paired sample · {aimEvidence.best.from.toFixed(3)}–{aimEvidence.best.to.toFixed(3)} s ({aimEvidence.best.n} heading samples)</span>
                <strong>{signedDeg(aimEvidence.best.signedDeg)} at {aimEvidence.best.time.toFixed(3)} s</strong>
                <button className="btn btn--ghost aim-evidence__seek" type="button" aria-label={`Seek to best alignment at ${aimEvidence.best.time.toFixed(3)} s`}
                  onClick={() => { clock.setPlaying(false); clock.seek(aimEvidence.best!.time); }}>Seek</button>
              </li> : <li>
                <span>Best alignment · last 2 s before the elimination anchor</span>
                <strong>No stored signed heading sample</strong>
              </li>}
            </ul>
            <p className="aim-footnote">Derived from the stored signed heading series. Scopes are bounded to this engagement; seek uses the same replay clock. Heading response is not recoil, a shot, or proof of visibility.</p>
          </div>}
        </section>
  );
  const shortcutList = <dl>
    <div><dt><kbd>Space</kbd></dt><dd>Play / pause</dd></div>
    <div><dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Step a sample (Shift = 1 s)</dd></div>
    <div><dt><kbd>C</kbd> <kbd>K</kbd></dt><dd>Jump to contact / kill</dd></div>
    <div><dt><kbd>1</kbd>–<kbd>5</kbd></dt><dd>Cameras</dd></div>
    <div><dt><kbd>F</kbd></dt><dd>Cycle floors</dd></div>
    {!embedded && <div><dt><kbd>[</kbd> <kbd>]</kbd></dt><dd>Previous / next engagement</dd></div>}
    <div><dt>Orbit</dt><dd>Drag to orbit and tilt · right/middle or Shift+drag to pan · wheel or pinch to zoom</dd></div>
    <div><dt>Double-click</dt><dd>A player: focus them · the map: orbit around that point</dd></div>
  </dl>;
  const eventsPanel = (
        <div className="aim-tab-panel-stack">
          <ReplayEvents clock={clock} detail={detail} player={player} events={events} selected={selectedEvent} contexts={contexts} map={stageMap}
            matchHref={matchHref} roundHref={roundHref}
            onSeek={(event) => { setSelectedEvent(event.id); setPresetNonce((n) => n + 1); clock.setPlaying(false); clock.seek(event.t); }} />
          {!compact && <details className="aim-card aim-keys aim-fight-details">
            <summary>{embedded ? 'Playback shortcuts (while focused on playback)' : 'Playback shortcuts'}</summary>
            {shortcutList}
          </details>}
        </div>
  );
  const dockContext = <DockContext clock={clock} detail={detail} map={stageMap} mapName={mapName}
    playerName={playerActor?.name ?? e.player ?? 'Player'} enemyName={enemyActor?.name ?? e.enemy ?? 'Unknown opponent'}
    round={e.round} mode={floorMode} preset={preset} stageView={stageView} eventAt={eventAt} />;
  const compactDockContext = <DockContext clock={clock} detail={detail} map={stageMap} mapName={mapName}
    playerName={playerActor?.name ?? e.player ?? 'Player'} enemyName={enemyActor?.name ?? e.enemy ?? 'Unknown opponent'}
    round={e.round} mode={floorMode} preset={preset} stageView={stageView} eventAt={eventAt} compact />;
  const tabPanels: Record<AnalysisPane, ReactNode> = {
    target: targetPanel,
    position: positionPanel,
    charts: chartsPanel,
    measurements: measurementsPanel,
    brief: fightBriefPanel,
    events: eventsPanel,
  };
  const activityIndexPanel = replay ? <ActivityIndex3D activity={activitySignals} floors={stageFloors}
    window={activityWindow} enabled={showActivity} onEnabled={setShowActivity} notice={activityNotice} onJump={jumpToActivity} /> : null;
  const activitySummary = `Activity index${activitySignals ? ` · ${activitySignals.candidates.length}` : ''}`;
  // In Focus view the index sits at the top of the analysis column, which scrolls
  // on its own, so reading the list to its end can never scroll the stage away.
  const activityDisclosure = inlineStageControls && replay ? <details className="aim-disclosure aim-activity-disclosure">
    <summary>{activitySummary}</summary>
    <div className="aim-disclosure__body">{activityIndexPanel}</div>
  </details> : null;
  const analysisPanel = (
        <section className="aim-workspace" aria-label="Encounter analysis and evidence">
          {focusView && !compact && activityDisclosure}
          <div className="aim-analysis-sticky">
            <div className="aim-tablist" role="tablist" aria-label="Encounter analysis" onKeyDown={onTabKeyDown}>
              {ANALYSIS_TABS.map((tab) => {
                const selectedTab = analysisView === tab.id;
                return <button key={tab.id} ref={(node) => { tabRefs.current[tab.id] = node; }} type="button"
                  role="tab" id={`${tabListId}-tab-${tab.id}`} aria-selected={selectedTab}
                  aria-controls={`${tabListId}-panel-${tab.id}`} tabIndex={selectedTab ? 0 : -1}
                  className={selectedTab ? 'is-active' : undefined} onClick={() => selectTab(tab.id)}>{tab.label}</button>;
              })}
            </div>
          </div>
          {ANALYSIS_TABS.map((tab) => <div key={tab.id} role="tabpanel" id={`${tabListId}-panel-${tab.id}`}
            aria-labelledby={`${tabListId}-tab-${tab.id}`} hidden={analysisView !== tab.id} tabIndex={0}>
            {tabPanels[tab.id]}
          </div>)}
        </section>
  );
  const stageControls = (
          <div className="aim-stage-controls">
            <div className="aim-match-filter aim-stage-modes" role="group" aria-label="Encounter display">
              <button type="button" disabled={!webgl} aria-pressed={stageView === '3d'} onClick={() => setStageView('3d')}>3D encounter</button>
              <button type="button" aria-pressed={stageView === 'tracks'} onClick={() => setStageView('tracks')}>Top-down tracks</button>
              {!webgl && <span>3D unavailable in this browser</span>}
            </div>
            {cameras}
            {stageView === '3d' && detailedOffered &&
              <div className="aim-match-filter aim-stage-modes" role="group" aria-label="Rendering quality">
                <button type="button" aria-pressed={renderQuality === 'tactical'} onClick={() => chooseQuality('tactical')}>Tactical</button>
                <button type="button" aria-pressed={renderQuality === 'detailed'} onClick={() => chooseQuality('detailed')}
                  title="Illustrative materials, furnishings and figures for the floor on stage"
                  onPointerEnter={preload} onFocus={preload}>Detailed</button>
              </div>}
            {stageView === '3d' && <button type="button" className="btn btn--ghost aim-clean-toggle" aria-pressed={cleanView}
              onClick={() => setCleanView(!cleanView)}
              title="Show only the building and players. Time, camera, floor and analysis settings are kept. Esc returns.">Clean view</button>}
            <label className="aim-toggle aim-isolate-floor" title={!mapUsable ? 'Isolation requires a registered map floor' : 'Hide geometry and overlays outside the active floor'}>
              <input type="checkbox" checked={isolateFloor} disabled={!mapUsable} onChange={(ev) => {
                if (ev.target.checked && floorMode === 'all') { setFloorMode('auto'); onFloor?.(null); }
                setIsolateFloor(ev.target.checked);
              }} />
              <span>Isolate active floor</span>
            </label>
            <label className="aim-toggle" title="Show players other than the reviewed player and opponent on the stage">
              <input type="checkbox" checked={showOthers} onChange={(ev) => setShowOthers(ev.target.checked)} />
              <span>Show other players</span>
            </label>
            {replay && <label className="aim-toggle" title={activityHint}>
              <input type="checkbox" checked={showActivity} onChange={ev => setShowActivity(ev.target.checked)} />
              <span>Activity</span>
            </label>}
            {stageView === '3d' && openings.length > 0 && <label className="aim-toggle"
              title="Cyan shows estimated passages. Same-lane crossings can support an earlier gadget or shot cue as an estimated start. Cause, damage time and shape are uncertain. Violet shows possible prep damage.">
              <input type="checkbox" checked={showEstimates} onChange={ev => setShowEstimates(ev.target.checked)} />
              <span>Estimated openings</span>
            </label>}
            {stageView === '3d' && showEstimates && openings.some(openingEvidenceLabel) && <details className="aim-disclosure">
              <summary>Breach evidence</summary>
              <ul>{(() => {
                // A backed lane cuts both faces from one cue: list it once.
                const seen = new Set<string>();
                return openings.flatMap((change, i) => {
                  const label = openingEvidenceLabel(change);
                  if (!label || change.kind === 'hatch') return [];
                  if (change.action) {
                    const key = `${change.floor}|${change.time}|${change.action.label}`;
                    if (seen.has(key)) return [];
                    seen.add(key);
                  }
                  return [<li key={i}>{change.floor} · {label}</li>];
                });
              })()}</ul>
            </details>}
            {stageView === '3d' && interior.floors > 0 && <label className="aim-toggle" title={INTERIOR_REFERENCE_HINT}>
              <input type="checkbox" checked={showInterior} onChange={ev => setShowInterior(ev.target.checked)} />
              <span>Show blueprint props</span>
            </label>}
            {stageView === '3d' && stageMap && hasRoomLabels(stageMap.map) && <label className="aim-toggle">
              <input type="checkbox" checked={showRoomLabels} onChange={ev => setShowRoomLabels(ev.target.checked)} />
              <span>Show room labels</span>
            </label>}
            {!compact && <button type="button" className="btn btn--ghost aim-focus-toggle" aria-pressed={focusView} onClick={() => { if (!focusView) setAnalysisView('target'); setFocusView(!focusView); }}
              title="Show the stage, scrubber and analysis side by side on the full screen">{focusView ? 'Exit focus view' : 'Focus view ⤢'}</button>}
          </div>
  );

  const railPanels = (
    <>
      <RailSection title="Stage & cameras" defaultOpen>{stageControls}</RailSection>
      {replay && <RailSection title="Activity" kicker={`${activitySignals?.candidates.length ?? 0} observations`} defaultOpen={false}>
        {activityIndexPanel}
      </RailSection>}
    </>
  );
  const sharedCursorNote = embedded && sharedTime !== null && transfer?.kind === 'outside' ? (
    <p className="aim-shared-cursor-note" role="status">
      The Match Review moment {sharedTime.toFixed(1)} s is outside this encounter&rsquo;s{' '}
      {transfer.windowStart.toFixed(1)}&ndash;{transfer.windowEnd.toFixed(1)} s window. The stage shows its own encounter time;
      seek or play here to move the shared cursor into this window.
    </p>
  ) : null;

  const detailedCoverage = detailedState.coverage;
  const detailedFloor = stageMap?.floors[detailedState.floor];
  const bombNote = stageView === '3d' && renderQuality === 'detailed' && stageMap && detailedFloor
    && (detailedCoverage === 'isolated' || detailedCoverage === 'partial')
    ? bombCoverageLabel(stageMap.map, detailedFloor.name, roundSite) : null;
  const detailedName = detailedFloor ? `${MAP_LABELS[stageMap!.map] ?? stageMap!.map} ${detailedFloor.name}` : null;
  const stageBlock = <div ref={stageRoot} className={`aim-stage${clean ? ' aim-stage--clean' : ''}`} data-ready={ready || stageView === 'tracks' ? 'true' : 'false'} tabIndex={embedded ? 0 : -1}
    role={embedded ? 'region' : undefined} aria-label={embedded ? 'Encounter replay stage and keyboard shortcuts' : undefined}
    title={stageView === '3d' ? 'Drag to orbit and tilt · right-drag, middle-drag or Shift+drag to pan · wheel to zoom toward the pointer · pinch to zoom · double-click to center a map point. Dragging in Your view, Enemy view or Chase switches to free Orbit. The 1–5 camera buttons reset the view.' : undefined}>
    {stageView === '3d' ? scene3d : <EncounterTracks activity={activity} clock={clock} detail={detail} map={stageMap} eventAt={eventAt} stageRoot={stageRoot}
      floorMode={floorMode} isolateFloor={isolateFloor} showOthers={showOthers} selected={selected} onSelect={selectActor} site={roundSite} />}
    <StageNotice clock={clock} detail={detail} map={map} mapStatus={mapStatus} mapUsable={Boolean(mapUsable)}
      stageView={stageView} eventAt={eventAt} onTracks={() => setStageView('tracks')} />
    <div className="aim-stage__chips">
      {stageView === '3d' && detailedOffered && renderQuality === 'detailed' && <span className="aim-stage-chip" data-state={detailedCoverage}
        title={detailedCoverage === 'unavailable' ? 'The floor sheet or a model could not be prepared, so the published view is shown'
          : 'Detailed finishes and furnishings are schematic'}>{detailedChip(detailedCoverage, detailedName, detailedSlow, detailedState.partial)}</span>}
      {bombNote && <span className="aim-stage-chip" title="Only documented bomb cases on the detailed floor are drawn. A player who looks exposed may be behind a missing case.">{bombNote}</span>}
      {stageView === '3d' && renderQuality === 'detailed' && (detailedCoverage === 'partial' || detailedCoverage === 'inactive') && detailedFloor &&
        <button type="button" className="aim-stage-chip aim-stage-chip--action" title={`Show only floor ${detailedFloor.name}, where the Detailed scene is modelled`}
          onClick={() => { stageRoot.current?.focus({ preventScroll: true }); setFloorMode(detailedState.floor); onFloor?.(detailedFloor.name); }}>Show {detailedName} only</button>}
      {!mapUsable && mapStatus !== 'loading' ? (
        <span className="aim-stage-chip aim-stage-chip--warn">{mapStatus === 'unregistered' ? 'Map not aligned · track grid' : 'No map geometry · track grid'}</span>
      ) : mapStatus === 'approximate' ? (
        <span className="aim-stage-chip" title={map?.registration.method}>Map alignment approximate</span>
      ) : mapStatus === 'fitted' ? (
        <span className="aim-stage-chip aim-stage-chip--ok" title={map?.registration.method}>Map fitted to tracks</span>
      ) : null}
      {stageMap?.floors.some(f => reviewedPlan(stageMap, f, f).uncertain.length) &&
        <span className="aim-stage-chip">{uncertainWallLegend}</span>}
      {stageView === '3d' && <span className="aim-stage-chip" title="Eye height is assumed 1.6 m; a candidate stance may differ and is not applied to aim eye height">Eye 1.6 m · assumed standing</span>}
      {stageView === '3d' && showEstimates && openings.length > 0 &&
        <span className="aim-stage-chip">Cyan · estimated openings{openings.some(c => c.kind === 'activity') && ' · Violet · prep activity'}</span>}
      {stageView === '3d' && showInterior && interior.floors > 0 && <span className="aim-stage-chip" title={INTERIOR_REFERENCE_HINT}>
        {interior.volumes > 0 ? 'Approx. blueprint props' : 'Blueprint outlines'} · partial coverage
      </span>}
      {FIXTURE_MODE ? <span className="aim-stage-chip">{sampleHz} Hz demo tracks</span> : null}
    </div>
    {clean && <button type="button" className="aim-clean-exit" onClick={() => { stageRoot.current?.focus({ preventScroll: true }); setCleanView(false); }}>Exit clean view · Esc</button>}
    {stageView === '3d' && <FollowBanner clock={clock} detail={detail} preset={preset} />}
    {stageView === '3d' && <div className={`aim-stage__foot${compact ? ' aim-stage__foot--compact' : ''}`}>
      <StageReadout clock={clock} detail={detail} playerActor={playerActor} enemyActor={enemyActor} preset={preset} map={stageMap} />
      {!compact && <StageEvent clock={clock} eventAt={eventAt} detail={detail} map={stageMap} mode={floorMode} isolate={isolateFloor} followEnemy={preset === 'enemy'} />}
      {!compact && <Legend map={map?.map ?? null} enemyPov={preset === 'enemy'} tactical={preset === 'orbit' || preset === 'overhead'} />}
    </div>}
  </div>;

  const compactDisclosures = <>
    {inlineStageControls && <details className="aim-disclosure aim-stage-disclosure">
      <summary>Stage &amp; cameras</summary>
      <div className="aim-disclosure__body">{stageControls}</div>
    </details>}
    {inlineStageControls && replay && <details className="aim-disclosure aim-activity-disclosure">
      <summary>{activitySummary}</summary>
      <div className="aim-disclosure__body">{activityIndexPanel}</div>
    </details>}
    {stageView === '3d' && <details className="aim-disclosure aim-legend-disclosure">
      <summary>Legend &amp; event overlay</summary>
      <div className="aim-disclosure__body">
        <StageEvent clock={clock} eventAt={eventAt} detail={detail} map={stageMap} mode={floorMode} isolate={isolateFloor} followEnemy={preset === 'enemy'} />
        <Legend map={map?.map ?? null} enemyPov={preset === 'enemy'} tactical={preset === 'orbit' || preset === 'overhead'} />
      </div>
    </details>}
    <details className="aim-disclosure aim-speed-disclosure">
      <summary>Playback speed</summary>
      <div className="aim-disclosure__body"><SpeedControl clock={clock} /></div>
    </details>
    <details className="aim-disclosure aim-keys-disclosure">
      <summary>Playback shortcuts</summary>
      <div className="aim-disclosure__body aim-keys">{shortcutList}</div>
    </details>
  </>;

  const transportElement = <Transport clock={clock} detail={detail} t0={t0} t1={t1} markers={markers} yaw={yaw} rel={rel} step={step} killT={killT} contactT={contactT}
    contactEstimated={contactEstimated} reviewSteps={reviewSteps} onReview={seekReview} compact={compact} />;

  return (
    <div className={`${embedded ? 'aim-theater-embedded' : 'aim-page aim-page--wide'}${focusView ? ' aim-theater--focus' : ''}${compact ? ' aim-theater--compact' : ''}`}
      ref={dialogRef} onKeyDown={focusView ? onDialogKeyDown : undefined}
      tabIndex={focusView ? -1 : undefined}
      role={focusView ? 'dialog' : undefined} aria-modal={focusView || undefined} aria-label={focusView ? 'Encounter focus view' : undefined}>
      {portalRail ? createPortal(railPanels, railHost) : null}
      {focusView && <div className="aim-focus-bar">
        {compact ? compactDockContext : dockContext}
        <button type="button" className="btn btn--ghost" onClick={() => setFocusView(false)}>Exit focus view (Esc)</button>
      </div>}
      {!embedded && <Breadcrumbs
        items={[
          { label: 'Aim', href: aimHref({ view: 'home', player }) },
          { label: match ? `${mapLabel(match.match.map, match.match.mapName)} · ${dateLabel(match.match.playedAt)}` : mapLabel(detail.map, detail.mapName), href: returnMatch ? returnTo : aimHref({ view: 'match', matchId: e.matchId, player }) },
          { label: `Round ${e.round}`, href: roundHref },
          { label: `vs ${e.enemy}` },
        ]}
      />}

      <header className="aim-eng-hero">
        <div className="aim-eng-hero__text">
          <dl className="aim-eng-context" aria-label="Match and event context">
            <div><dt>Map / round</dt><dd>{mapName} · Round {e.round}{round?.side ? ` · ${round.side}` : ''}</dd></div>
            <div><dt>Match played</dt><dd>{playedAt ? <time dateTime={playedAt}>{matchDateTime(playedAt)}</time> : match || matchUnavailable ? 'Date and time unavailable' : 'Loading…'}</dd></div>
            <div><dt>Event clock</dt><dd>{e.clock ?? 'Unknown'}{Number.isFinite(e.t) && <small> · {e.t.toFixed(3)} s replay elapsed</small>}</dd></div>
          </dl>
          <div className="aim-eng-hero__line">
            <OutcomePill outcome={e.outcome} headshot={e.headshot} kind={kind} />
            {e.excluded ? <ExcludedChip reason={e.excludedReason} /> : null}
          </div>
          <h2>
            <button type="button" className="aim-eng-hero__fighter aim-eng-hero__enemy-action" onClick={choosePlayer}
              disabled={!webgl || !playerActor} aria-pressed={stageView === '3d' && preset === 'pov'} aria-label={`Open Your view for ${playerActor?.name ?? 'the player'} (3)`}>
              <span className="aim-eng-hero__op aim-eng-hero__op--you"><OperatorIcon operator={e.playerOp} size={34} /></span>
              <span>{playerActor?.name ?? 'Player'} <small>{e.playerOp ?? 'Unknown operator'}</small></span>
            </button>
            <span className="aim-eng-hero__vs">vs</span>
            <button type="button" className="aim-eng-hero__fighter aim-eng-hero__enemy-action" onClick={chooseEnemy}
              disabled={!webgl || !enemyActor} aria-pressed={stageView === '3d' && preset === 'enemy'} aria-label={`Open Enemy view for ${e.enemy || 'the opponent'} (4)`}>
              <span className="aim-eng-hero__op aim-eng-hero__op--enemy"><OperatorIcon operator={e.enemyOp} size={34} /></span>
              <span>{e.enemy || 'Unknown opponent'} <small>{e.enemyOp ?? 'Unknown operator'}{webgl && enemyActor && ` · Enemy view (4) · ${enemyCoverage.recordedSeconds.toFixed(1)} of ${enemyCoverage.windowSeconds.toFixed(1)} s recorded`}</small></span>
            </button>
          </h2>
          {source && <p className="aim-eng-hero__trade">{source.chosen ? 'You chose this teammate encounter · timing may differ' : 'Matched teammate encounter · same opponent, nearby replay time'}
            {!embedded && <> · <a href={source.returnTo ?? aimHref({ view: 'engagement', id: source.id, matchId: e.matchId, round: e.round })}>Back to source encounter</a></>}
          </p>}
          {e.excludedReason ? <p className="aim-muted">{e.excludedReason}</p> : null}
          {partner ? (
            <p className="aim-eng-hero__trade">
              Mutual kill · traded with <strong>{e.enemy}</strong> ·{' '}
               {embedded ? <span>Other event at {partner.clock ?? 'unknown clock'}</span>
                 : <a href={watchHref(partner.id)}>{partner.playerKilled ? 'Open your kill' : 'Open your death'} ({partner.clock ?? '—'})</a>}
              {isFight(e) ? null : <span className="aim-muted"> · this side is kept out of duel stats</span>}
            </p>
          ) : null}
        </div>
        {!embedded && <div className="aim-eng-hero__nav" aria-label="Browse engagements">
          <button type="button" className="aim-browse" aria-pressed={scope === 'all'} disabled={defaultScope === 'all'}
            title={scope === 'all' ? 'Restore the default browse list' : 'Include duels, close contacts and other events when browsing'}
             onClick={() => navigateAim({ view: 'engagement', id: e.id, browse: scope === 'all' ? defaultScope : 'all', player: browsePlayer, matchId: e.matchId, round: roundScope,
               from: source?.id, chosen: source?.chosen, at: source ? e.t : undefined,
               returnTo: source?.returnTo ?? (returnMatch ? returnTo : undefined) })}>
            {scope === 'all' ? 'All engagements' : scope === 'contacts' ? 'Contacts only' : 'Duels only'}
          </button>
          <a className={`btn btn--ghost btn--icon${prev ? '' : ' is-disabled'}`} href={prev ? watchHref(prev.id) : undefined}
            aria-label="Previous engagement ([)" aria-disabled={!prev} title="Previous engagement  [">
            <ChevronLeftIcon width={18} height={18} />
          </a>
          <span className="aim-eng-hero__count">{index >= 0 ? `${index + 1} / ${ordered.length}` : '—'}</span>
          <a className={`btn btn--ghost btn--icon${next ? '' : ' is-disabled'}`} href={next ? watchHref(next.id) : undefined}
            aria-label="Next engagement (])" aria-disabled={!next} title="Next engagement  ]">
            <ChevronRightIcon width={18} height={18} />
          </a>
        </div>}
      </header>

      <div className="aim-theater-layout">
        {/* The dock never changes height while scrubbing: view controls, stage and scrubber stay together. */}
        <div className="aim-theater-dock" onKeyDown={embedded ? onKey : undefined}>
          {compact ? <>
            {!focusView && <div className="aim-compact-context" aria-label="Compact encounter context">
              {compactDockContext}
              <button type="button" className="btn btn--ghost aim-focus-toggle aim-compact-focus" aria-pressed={focusView}
                onClick={() => { if (!focusView) setAnalysisView('target'); setFocusView(!focusView); }}
                title="Show the stage, scrubber and analysis side by side on the full screen">Focus</button>
            </div>}
            {sharedCursorNote}
            {stageBlock}
            {transportElement}
            {compactDisclosures}
            {stageMap && <FloorReadout clock={clock} detail={detail} map={stageMap} mode={floorMode} followEnemy={preset === 'enemy'}
              eventAt={eventAt} stacked={stageView === '3d'} />}
          </> : <>
            {inlineStageControls && stageControls}
            {/* In Focus view the index lives in the analysis column instead (see activityDisclosure). */}
            {!focusView && activityDisclosure}
            {!focusView && dockContext}
            {sharedCursorNote}
            {stageBlock}
            {transportElement}
            {stageMap && <FloorReadout clock={clock} detail={detail} map={stageMap} mode={floorMode} followEnemy={preset === 'enemy'}
              eventAt={eventAt} stacked={stageView === '3d'} />}
          </>}
        </div>
        {analysisPanel}
      </div>
    </div>
  );
}

type PanelKey = 'story' | 'placement' | 'floors' | 'coverage';
type PanelState = Record<PanelKey, boolean>;
const PANELS: { key: PanelKey; label: string; hint: string }[] = [
  { key: 'story', label: 'Heading summary', hint: 'Contact → elimination heading steps' },
  { key: 'placement', label: 'Live placement', hint: 'Both recorded headings relative to the other fighter at the playhead' },
  { key: 'floors', label: 'Fighter floors', hint: 'Floor and elevation of both fighters at the playhead' },
  { key: 'coverage', label: 'Coverage', hint: 'Position, heading and pitch coverage plus availability at the playhead' },
];
const PANELS_STORAGE_KEY = 'aim.theater.panels';
const DEFAULT_PANELS: PanelState = { story: true, placement: true, floors: true, coverage: true };
function readPanels(): PanelState {
  try {
    const raw = window.localStorage.getItem(PANELS_STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) as Partial<PanelState> : {};
    return Object.fromEntries((Object.keys(DEFAULT_PANELS) as PanelKey[])
      .map((k) => [k, typeof saved[k] === 'boolean' ? saved[k] : DEFAULT_PANELS[k]])) as PanelState;
  } catch {
    return DEFAULT_PANELS;
  }
}

/** Publishes the sticky app bar and replay dock heights so the tabs pin below the dock. */
function useDockOffset() {
  useEffect(() => {
    const root = document.documentElement;
    const bar = document.querySelector<HTMLElement>('.topbar');
    const review = document.querySelector<HTMLElement>('.review-header');
    const dock = document.querySelector<HTMLElement>('.aim-theater-dock');
    const update = () => {
      root.style.setProperty('--aim-dock-top', bar ? `${Math.ceil(bar.getBoundingClientRect().height)}px` : '0px');
      root.style.setProperty('--aim-review-header-height', review ? `${Math.ceil(review.getBoundingClientRect().height)}px` : '0px');
      root.style.setProperty('--aim-dock-height', dock ? `${Math.ceil(dock.getBoundingClientRect().height)}px` : '0px');
    };
    update();
    const observer = new ResizeObserver(update);
    if (bar) observer.observe(bar);
    if (review) observer.observe(review);
    if (dock) observer.observe(dock);
    window.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
}

/** Contact → within-threshold → elimination, from observed heading samples only. */
function AimStory({ progression: p, contactEstimated, enemy, won, headshot, alignReason, onSeek }: {
  progression: AimProgression; contactEstimated: boolean; enemy: string; won: boolean; headshot: boolean;
  alignReason?: string; onSeek: (t: number) => void;
}) {
  const startName = contactEstimated ? 'the assumed start' : 'contact';
  const since = (t: number) => `${(t - p.start).toFixed(2)} s after ${startName}`;
  const before = (t: number) => (p.end - t) < 0.0005 ? 'at the elimination anchor' : `${Math.round((p.end - t) * 1000)} ms before the elimination anchor`;
  const thr = `${p.threshold.toFixed(1)}°`;
  const startDeg = p.atStart?.deg ?? null;
  const corrected = startDeg !== null && Math.abs(startDeg) > p.threshold && p.firstWithin !== null;
  const tone = (deg: number | null) => deg === null ? 'na' : Math.abs(deg) <= 5 ? 'good' : Math.abs(deg) > 20 ? 'bad' : 'mid';
  const verb = won && headshot ? 'headshot elimination' : 'elimination';
  const summary = corrected && p.afterWithin
    ? `The heading started ${signedDeg(startDeg)} off ${enemy} at ${startName}, came within ${thr} ${since(p.firstWithin!.t)}, and stayed within ${p.afterWithin.maxAbsDeg.toFixed(1)}° until the ${verb}.`
    : startDeg !== null && Math.abs(startDeg) <= p.threshold
      ? `The heading was already within ${thr} of ${enemy} at ${startName}.`
      : p.firstWithin === null && p.last
        ? `No observed heading sample came within ${thr} of ${enemy} between ${startName} and the elimination anchor.`
        : null;
  return (
    <section className="aim-card aim-story" aria-labelledby="aim-story-title">
      <header className="aim-card__head">
        <div><p className="eyebrow">Horizontal heading over the fight</p><h3 id="aim-story-title">From {contactEstimated ? 'assumed start' : 'contact'} to elimination</h3></div>
      </header>
      {summary && <p className="aim-story__summary">{summary}</p>}
      <ol className="aim-story__steps">
        {p.widestBefore && Math.abs(p.widestBefore.deg) >= 60 && <li className={`aim-story__step aim-story__step--${tone(p.widestBefore.deg)}`}>
          <span className="aim-story__label">Before {contactEstimated ? 'start' : 'contact'} · widest</span>
          <strong>{signedDeg(p.widestBefore.deg)}</strong>
          <small>{(p.start - p.widestBefore.t).toFixed(2)} s earlier{Math.abs(p.widestBefore.deg) >= 90 ? ' · heading offset ≥ 90°' : ''}</small>
          <button type="button" className="btn btn--ghost" onClick={() => onSeek(p.widestBefore!.t)}>Show</button>
        </li>}
        <li className={`aim-story__step aim-story__step--${tone(startDeg)}`}>
          <span className="aim-story__label">{contactEstimated ? 'Assumed start · 2 s before kill' : 'Contact'}</span>
          <strong>{startDeg === null ? 'No sample' : signedDeg(startDeg)}</strong>
          <small>{p.atStart ? `heading sample at ${p.atStart.t.toFixed(3)} s` : 'no heading sample within 100 ms'}</small>
          <button type="button" className="btn btn--ghost" onClick={() => onSeek(p.atStart?.t ?? p.start)}>Show</button>
        </li>
        {p.firstWithin && (!p.atStart || p.firstWithin.t > p.atStart.t + 1e-6) && <li className={`aim-story__step aim-story__step--${tone(p.firstWithin.deg)}`}>
          <span className="aim-story__label">First sample within {thr}</span>
          <strong>{signedDeg(p.firstWithin.deg)}</strong>
          <small>{since(p.firstWithin.t)}{p.gapBeforeWithinMs != null && p.gapBeforeWithinMs > 150 ? ` · a ${p.gapBeforeWithinMs} ms heading gap precedes it, so the crossing may be earlier` : ''}</small>
          <button type="button" className="btn btn--ghost" onClick={() => onSeek(p.firstWithin!.t)}>Show</button>
        </li>}
        {p.afterWithin && <li className={`aim-story__step aim-story__step--${tone(p.afterWithin.maxAbsDeg)}`}>
          <span className="aim-story__label">Then, until elimination</span>
          <strong>within {p.afterWithin.maxAbsDeg.toFixed(1)}°</strong>
          <small>largest offset over {p.afterWithin.n} samples · longest gap {p.afterWithin.longestGapMs} ms</small>
        </li>}
        <li className={`aim-story__step aim-story__step--${tone(p.last?.deg ?? null)}`}>
          <span className="aim-story__label">Last sample before elimination</span>
          <strong>{p.last ? signedDeg(p.last.deg) : 'No sample'}</strong>
          <small>{p.last ? before(p.last.t) : 'no heading sample within 250 ms'}</small>
          {p.last && <button type="button" className="btn btn--ghost" onClick={() => onSeek(p.last!.t)}>Show</button>}
        </li>
      </ol>
      <p className="aim-footnote">Observed heading samples with paired tracked positions; gaps are not filled. Horizontal only: view pitch is missing for many samples, so aim height near the elimination can be unknown.{alignReason ? ` “Time to align” stays n/a (${alignReason}); these are sample times, not a measured reaction time.` : ''} Heading is a recorded pawn heading (body-layout records may be body yaw or a view-rotation fallback), not a shot, hit location, camera direction or proof of visibility.</p>
    </section>
  );
}

type Actor = EngagementDetail['actors'][number];
type Marker = { t: number; kind: string; estimated?: boolean; label: string; source: string };

function TeammateLookup({ teammate, detail, onOpen, onClose }: {
  teammate: Actor; detail: PlayableEngagement; onOpen: (result: TeammateEncounter, chosen: boolean) => void; onClose: () => void;
}) {
  const player = teammate.profileId || teammate.name;
  const [index, setIndex] = useState<{ match: AimMatch; rows: EngagementSummary[] } | null>(null);
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('Checking the Aim index for an encounter at this moment…');
  const [choice, setChoice] = useState('');
  const [request, setRequest] = useState<EngagementSummary | null>(null);
  const lookup = useRef<HTMLElement>(null);
  useEffect(() => { lookup.current?.focus(); }, []);
  useEffect(() => {
    let live = true;
    const check = async () => {
      const match = await getMatch(detail.engagement.matchId, player);
      if (!live) return;
      const rows = teammateRows(match, detail.engagement, teammate);
      const near = rows.filter((row) => isSameEncounterMoment(detail, row));
      setIndex({ match, rows });
      if (near.length === 1) {
        const result = playableTeammate(await getEngagement(near[0].id), near[0], detail, teammate);
        if (!live) return;
        if (result) { onOpen({ detail: result, match, player }, false); return; }
      }
      setStatus(near.length > 1 ? 'More than one encounter fits this moment. Choose one to open.' : rows.length
        ? 'No verified playable encounter matches this moment. You can choose a different indexed moment against this opponent.'
        : 'No indexed encounters with this opponent for this teammate in this round.');
      setBusy(false);
    };
    void check().catch(() => { if (live) { setStatus('Could not verify an encounter in the Aim index.'); setBusy(false); } });
    return () => { live = false; };
  }, [detail, onOpen, player, teammate]);

  useEffect(() => {
    if (!request || !index) return;
    let live = true;
    void getEngagement(request.id).then((data) => {
      if (!live) return;
      const result = playableTeammate(data, request, detail, teammate);
      if (result) { onOpen({ detail: result, match: index.match, player }, true); return; }
      setStatus('The chosen encounter could not be verified or has no playable position tracks.');
      setBusy(false);
      setRequest(null);
    }).catch(() => {
      if (!live) return;
      setStatus('Could not load the chosen encounter.');
      setBusy(false);
      setRequest(null);
    });
    return () => { live = false; };
  }, [detail, index, onOpen, player, request, teammate]);

  return <section ref={lookup} tabIndex={-1} className="aim-card aim-teammate-lookup" aria-label="Teammate encounter lookup">
    <strong>{teammate.name} vs {detail.engagement.enemy || 'unknown opponent'} · Round {detail.engagement.round}</strong>
    <p role="status">{status}</p>
    {index && index.rows.length > 0 && !busy && <div className="aim-teammate-lookup__actions">
      <label className="aim-field">Encounter <select value={choice} onChange={(event) => setChoice(event.target.value)}>
        <option value="">Choose a moment</option>
        {index.rows.map((row) => <option key={row.id} value={row.id}>
          {row.clock ?? 'Clock unknown'} · {row.t.toFixed(3)} s elapsed · {eventClass(row) === 'contact' ? 'contact' : row.outcome}
        </option>)}
      </select></label>
      <button type="button" className="btn btn--primary" disabled={!choice} onClick={() => {
        const row = index.rows.find((entry) => String(entry.id) === choice);
        if (row) { setStatus('Checking the chosen encounter…'); setBusy(true); setRequest(row); }
      }}>Open chosen encounter</button>
    </div>}
    <button type="button" className="btn btn--ghost" onClick={onClose}>{busy ? 'Cancel lookup' : 'Stay in this encounter'}</button>
  </section>;
}

function useActorPose(clock: PlaybackClock, detail: PlayableEngagement, actor?: Actor) {
  const sampling = useMemo(() => actor && ({ death: deathTime(detail, actor), gap: gapThreshold(actor.track) }), [detail, actor]);
  return actor && sampling ? {
    dead: sampling.death !== null && clock.t >= sampling.death,
    pose: sampleLivePose(actor.track, clock.t, sampling.death, sampling.gap),
  } : null;
}

function encounterFloor(map: Map3D, detail: PlayableEngagement, t: number, mode: FloorMode, followEnemy: boolean, context: EventContext | null) {
  const floorOf = (role: 'player' | 'enemy') => {
    const actor = detail.actors.find((a) => a.role === role);
    return actor ? floorAt(map, actor.track, t, deathTime(detail, actor), gapThreshold(actor.track)) : null;
  };
  const own = floorOf('player'), enemy = floorOf('enemy');
  return activeFloor(mode, followEnemy ? enemy : own, followEnemy ? own : enemy, context?.ghosts.map((ghost) => ghost.floor) ?? []);
}

function FloorReadout({ clock, detail, map, mode, followEnemy, eventAt, isolated = false, stacked = false }: {
  clock: PlaybackClock; detail: PlayableEngagement; map: Map3D; mode: FloorMode;
  followEnemy: boolean; eventAt: (t: number) => EventContext | null; isolated?: boolean; stacked?: boolean;
}) {
  useClock(clock);
  if (stacked) {
    const context = eventAt(clock.t);
    const fighters = detail.actors.filter(actor => actor.role === 'player' || actor.role === 'enemy');
    const floors = [...new Set([...fighters.map(actor => encounterActorFloor(detail, actor, map, clock.t).floor),
      ...(context?.ghosts.map(ghost => ghost.floor) ?? [])].filter((value): value is number => value !== null))].sort((a, b) => a - b);
    const label = mode === 'all' ? 'All floors' : typeof mode === 'number' ? `Showing ${map.floors[mode].name}`
      : floors.length ? `Action floors: ${floors.map(index => map.floors[index].name).join(' + ')}` : 'Action floor unavailable';
    return <p className="aim-muted aim-floor-readout">{label}</p>;
  }
  const floor = encounterFloor(map, detail, clock.t, mode, followEnemy, eventAt(clock.t));
  return <p className="aim-muted aim-floor-readout">{floor !== null ? `${isolated ? 'Isolated floor' : 'Active floor'}: ${map.floors[floor].name}`
    : isolated ? 'Active floor unknown at this moment. Select a floor manually to isolate it.' : 'Active floor unavailable at this moment'}</p>;
}

/** Compact, scrubbing-safe summary of who, where, camera and effective floor. */
function DockContext({ clock, detail, map, mapName, playerName, enemyName, round, mode, preset, stageView, eventAt, compact = false }: {
  clock: PlaybackClock; detail: PlayableEngagement; map: Map3D | null; mapName: string;
  playerName: string; enemyName: string; round: number; mode: FloorMode; preset: CameraPreset;
  stageView: '3d' | 'tracks'; eventAt: (t: number) => EventContext | null; compact?: boolean;
}) {
  useClock(clock);
  const followEnemy = stageView === '3d' && preset === 'enemy';
  const effectiveFloor = map ? encounterFloor(map, detail, clock.t, mode, followEnemy, eventAt(clock.t)) : null;
  const actor = detail.actors.find(a => a.role === (followEnemy ? 'enemy' : 'player'));
  const at = actor && encounterActorFloor(detail,actor,map,clock.t);
  const room = map && at?.pose && !at.eliminated && at.floor !== null && at.floor === effectiveFloor
    ? roomAt(map, map.floors[at.floor].name, at.pose.x, at.pose.y) : null;
  const followed = preset === 'enemy' ? enemyName : preset === 'pov' || preset === 'chase' ? playerName : null;
  const camera = preset === 'orbit' ? 'Orbit' : preset === 'overhead' ? 'Tactical' : preset === 'pov' ? 'Your view'
    : preset === 'enemy' ? 'Enemy view' : 'Chase';
  const floorText = !map ? 'Floor unavailable'
    : mode === 'all' ? 'All floors'
      : typeof mode === 'number' ? (map.floors[mode]?.name ?? 'Floor unknown')
        : effectiveFloor !== null ? `Follow · ${map.floors[effectiveFloor].name}` : 'Follow · floor unknown';
  if (compact) return <div className="aim-dock-context aim-dock-context--compact" aria-label="Encounter context">
    <span>{mapName} · R{round}</span>
    <span>{stageView === 'tracks' ? 'Top-down · ' : ''}{floorText}{room ? ' · ≈ ' + room : ''}</span>
    <span className="aim-dock-clock">{clock.playing ? 'Playing' : 'Paused'} · {clock.t.toFixed(1)} s elapsed</span>
  </div>;
  return <div className="aim-dock-context" aria-label="Encounter context">
    <span><strong>{playerName}</strong> vs {enemyName}</span>
    <span>{mapName} · Round {round}</span>
    <span>Camera: {camera}{followed ? ` · ${followed}` : ''}</span>
    <span>{stageView === 'tracks' ? 'Top-down tracks · ' : ''}{floorText}{room && ' · ≈ ' + room}</span>
    <span className="aim-dock-clock">{clock.playing ? 'Playing' : 'Paused'} · {clock.t.toFixed(1)} s elapsed</span>
  </div>;
}

function FighterFloors({ clock, detail, map, mode, preset }: {
  clock: PlaybackClock; detail: PlayableEngagement; map: Map3D | null; mode: FloorMode; preset: CameraPreset | null;
}) {
  useClock(clock);
  const followed = preset === 'enemy' ? 'enemy' : preset === 'pov' || preset === 'chase' ? 'player' : null;
  const fighters = (['player', 'enemy'] as const).map(role => {
    const actor = detail.actors.find(a => a.role === role);
    const data = actor ? encounterActorFloor(detail, actor, map, clock.t) : null;
    const availability = actor ? actorAvailability(detail, actor, clock.t) : null;
    const next = availability && !availability.pose && !availability.eliminated ? availability.nextObservedT ?? undefined : undefined;
    return { role, name: actor?.name ?? (role === 'player' ? detail.engagement.player : detail.engagement.enemy), data, next, availability };
  });
  const [a, b] = fighters;
  const different = a.data?.floor != null && b.data?.floor != null && a.data.floor !== b.data.floor;
  return <section className="aim-fighter-floors" aria-label="Fighter floors at playhead">
    {fighters.map(({ name, role, data, next, availability }) => <div key={role} className={`aim-fighter-floor aim-fighter-floor--${role}${role === followed ? ' is-followed' : ''}`}>
      <span>{role === 'player' ? 'Reviewed player' : 'Opponent'} · {name ?? 'Unknown'}</span>
      <strong>{data?.floor != null && map ? map.floors[data.floor].name : 'Floor unknown'}</strong>
      <small>{!data?.pose
        ? availability?.eliminated ? 'Eliminated at the replay anchor' : 'No live pose here; see the availability note below'
        : `${data.floor === null ? 'No registered floor at this height' : data.eliminated ? 'Elimination position' : 'Tracked position'} · ${data.pose.z.toFixed(1)} m elevation`}</small>
      {/* Always rendered so the card height does not change while scrubbing. */}
      <button className="btn btn--ghost" type="button" disabled={next === undefined} aria-hidden={next === undefined} tabIndex={next === undefined ? -1 : undefined}
        onClick={() => { if (next !== undefined) { clock.setPlaying(false); clock.seek(next); } }}>
        {next !== undefined ? <>Jump to {name ?? 'player'}’s next observed position · +{(next - clock.t).toFixed(2)} s</> : 'No gap'}
      </button>
      {role === followed && mode === 'auto' && <small className="aim-fighter-floor__follow">{data?.floor != null ? 'Followed by camera' : 'Camera floor unavailable'}</small>}
    </div>)}
    <strong className="aim-fighter-floors__split" aria-hidden={!different} style={{ visibility: different ? 'visible' : 'hidden' }}>Different floors</strong>
  </section>;
}

function ActorRow({ clock, detail, actor, selected, disabled, onSelect }: {
  clock: PlaybackClock; detail: PlayableEngagement; actor: Actor; selected: boolean; disabled: boolean; onSelect: () => void;
}) {
  useClock(clock);
  const now = useActorPose(clock, detail, actor);
  const stance = stanceAt(actor.stance, clock.t, actor.deathT ?? null);
  return (
    <li>
      <button type="button" className={`aim-actor aim-actor--${actor.role}${selected ? ' is-selected' : ''}`}
        onClick={onSelect} aria-pressed={selected} disabled={disabled}>
        <i className={`aim-actor__mark aim-actor__mark--${actor.role}`} aria-hidden="true" />
        <OperatorIcon operator={actor.operator} size={20} />
        <span className="aim-actor__name">{actor.name}</span>
        <span className="aim-actor__role">
          {actor.role === 'enemy' ? 'Enemy view (4)' : actor.role === 'teammate' ? 'Find encounter' : actor.role}
          {now?.dead ? ' · eliminated' : !now?.pose ? ' · no position' : ''}
        </span>
        <StanceGlyph reading={stance} label={Boolean(stance)} />
      </button>
    </li>
  );
}

function StageReadout({ clock, detail, playerActor, enemyActor, preset, map }: {
  clock: PlaybackClock; detail: PlayableEngagement; playerActor?: Actor; enemyActor?: Actor; preset: CameraPreset; map?: Map3D | null;
}) {
  useClock(clock);
  const me = useActorPose(clock, detail, playerActor);
  const enemy = useActorPose(clock, detail, enemyActor);
  const enemyPov = preset === 'enemy';
  const who = enemyPov ? enemy : me;
  const opponent = enemyPov ? me : enemy;
  const shooter = who?.pose;
  const target = opponent?.pose;
  const err = shooter && target ? yawError(shooter, target) : null;
  const stanceActor = enemyPov ? enemyActor : playerActor;
  const stance = stanceAt(stanceActor?.stance, clock.t, stanceActor?.deathT ?? null);
  const rappelContext = useMemo(() => map ? mapRappelContext(map) : null, [map]);
  const rappel = stanceActor && rappelContext
    ? inferRappelAt(stanceActor.track, clock.t, rappelContext, stanceActor.side) : null;
  return (
    <div className="aim-stage__telemetry">
      {who?.dead ? <div className="aim-telemetry is-gap"><span>{enemyPov ? 'Enemy' : 'Player'} eliminated</span><strong>Track ended</strong></div> :
        !shooter ? <div className="aim-telemetry is-gap"><span>{enemyPov || preset === 'pov' || preset === 'chase' ? 'Neutral camera · tracked view unavailable' : 'Player position'}</span><strong>No position at this time</strong></div> :
        shooter.yaw == null ? <div className="aim-telemetry is-gap" title="No heading sample covers this moment"><span>{enemyPov ? 'Enemy' : 'Player'} recorded heading · unknown</span><strong>—</strong></div> :
        <div className={`aim-telemetry${enemyPov ? ' is-enemy' : ''}${shooter.yawGap ? ' is-gap' : ''}`}>
          <span>{enemyPov ? 'Enemy heading vs target' : 'Player heading vs target'}{shooter.yawEvidence === 'held' ? ' · held' : shooter.yawEvidence === 'interpolated' ? ' · interpolated' : ''}</span><strong>{err == null ? opponent?.dead ? 'Target eliminated' : 'No target position' : signedDeg(err)}</strong>
           <span>{pitchTelemetryLabel(shooter)} · {stanceText(stance)}{rappel ? ' · Rappelling (inferred)' : ''}</span>
        </div>}
    </div>
  );
}

/** Names the above-shot fallback instead of letting a gap silently leave POV. */
function FollowBanner({ clock, detail, preset }: { clock: PlaybackClock; detail: PlayableEngagement; preset: CameraPreset }) {
  useClock(clock);
  if (preset !== 'pov' && preset !== 'enemy' && preset !== 'chase') return null;
  const role = preset === 'enemy' ? 'enemy' : 'player';
  const status = followViewStatus(detail, role, clock.t, { t0: detail.window.t0, t1: detail.window.t1 });
  if (!status.banner) return null;
  return <p className="aim-follow-notice" role="status">
    {status.banner}{status.firstUsableT !== null && status.mode !== 'first-person' ? ` First usable position with heading at ${status.firstUsableT.toFixed(2)} s.` : ''}
  </p>;
}

function StageEvent({ clock, eventAt, detail, map, mode, isolate, followEnemy }: {
  clock: PlaybackClock; eventAt: (t: number) => EventContext | null; detail: PlayableEngagement; map: Map3D | null;
  mode: FloorMode; isolate: boolean; followEnemy: boolean;
}) {
  useClock(clock);
  const context = eventAt(clock.t);
  if (!context) return null;
  const floor = map && isolate ? encounterFloor(map, detail, clock.t, mode, followEnemy, context) : null;
  return <div className="aim-stage-event aim-stage-event--3d">{stageEventLabel(context, floor === null ? context.ghosts.length : context.ghosts.filter((ghost) => ghost.floor === floor).length)}</div>;
}

const stageEventLabel = (context: EventContext, count = context.ghosts.length) => `${context.event.label} · ${context.event.t.toFixed(3)} s · ${count ? 'event-time positions' : 'no spatial overlay'}`;

const TrackFloorPlan = memo(function TrackFloorPlan({ map, floor, xy, site, art }: { map: Map3D; floor: Map3DFloor; xy: (x: number, y: number) => Vec2; site: string | null; art: PlanArt }) {
  const [missing, setMissing] = useState<string | null>(null);
  const drawn = drawsVector(art, floor, missing === floor.image);
  const imageUrl = useBlueprintGlyphImage(drawn ? null : floor.image, map.map, floor.sheet, site);
  const light = useLightScheme();
  const vector = useMemo(() => drawn ? vectorPlan(map, map.floors.indexOf(floor), { site }) : null, [drawn, map, floor, site]);
  let transform: string | undefined;
  if (floor.imageCorners) {
    // Map the SVG image's unit square into the same projection as the tracks.
    const [tl, tr, , bl] = floor.imageCorners.map(([x, y]) => xy(x, y));
    transform = `matrix(${tr[0] - tl[0]} ${tr[1] - tl[1]} ${bl[0] - tl[0]} ${bl[1] - tl[1]} ${tl[0]} ${tl[1]})`;
  }
  const plan = reviewedPlan(map, floor, floor);
  const path = (spans: Pick<Map3DFloor['walls'][number], 'a' | 'b'>[]) => spans.map(({ a, b }) => `M${xy(...a)} L${xy(...b)}`).join(' ');
  const walls = path(plan.walls);
  const edges = path([...plan.rails, ...plan.sills]);
  const passages = path(plan.passages);
  const uncertain = path(plan.uncertain);
  if (vector) {
    // Plan metres are (x, -y), so the same uniform scale and origin as `xy` places them.
    const origin = xy(0, 0), scale = xy(1, 0)[0] - origin[0];
    const palette = planPalette(light);
    return <g aria-hidden="true" transform={`matrix(${scale} 0 0 ${scale} ${origin[0]} ${origin[1]})`}>
      {vector.shapes.map(shape => <path key={shape.key} d={shape.d} fill={shape.fill ? palette[shape.fill] : 'none'}
        stroke={shape.stroke ? palette[shape.stroke] : 'none'} strokeWidth={Math.max(shape.width ?? .1, 1 / scale)}
        strokeDasharray={shape.dash?.join(' ')} opacity={shape.opacity}>
        {shape.key === 'uncertain' && <title>{uncertainWallLegend}</title>}
      </path>)}
      <TrackRoomNames labels={vector.labels} light={light} />
    </g>;
  }
  const zero = xy(0, 0), unit = xy(1, 0)[0] - zero[0];
  return <g aria-hidden="true">
    {floor.footprint.length >= 3 && <polygon points={floor.footprint.map((p) => xy(...p).join(',')).join(' ')} fill="#253447" stroke="#7890a8" />}
    {walls && <path d={walls} fill="none" stroke="#9db2c7" strokeWidth={1.5} />}
    {floor.image && transform && imageUrl && <image href={imageUrl} onError={() => setMissing(floor.image ?? null)} width={1} height={1} preserveAspectRatio="none" transform={transform}
      style={{ filter: 'brightness(0.7) saturate(0.65)' }} />}
    {(edges || passages || uncertain) && <path d={`${edges} ${passages} ${uncertain}`} fill="none" stroke="#25374b" strokeWidth={4} />}
    {edges && <path d={edges} fill="none" stroke="#bad3dd" strokeWidth={1.5} strokeDasharray="4 3" />}
    {passages && <path d={passages} fill="none" stroke="#73debc" strokeWidth={1.5} />}
    {uncertain && <path d={uncertain} fill="none" stroke={uncertainWallColor} strokeWidth={1.5} strokeDasharray="4 3">
      <title>{uncertainWallLegend}</title>
    </path>}
    <g transform={`matrix(${unit} 0 0 ${unit} ${zero[0]} ${zero[1]})`}>
      <TrackRoomNames labels={roomLabels(map, floor)} light={light} />
    </g>
  </g>;
});

/** Room names in plan metres `(x, -y)`, inside a group that applies the track projection. */
function TrackRoomNames({ labels, light }: { labels: readonly RoomLabel[]; light: boolean }) {
  const palette = planPalette(light);
  return <g textAnchor="middle" dominantBaseline="central" fontFamily={LABEL_FONT} fontWeight={600} fill={palette.text}
    stroke={palette.floor} strokeLinejoin="round" paintOrder="stroke">
    {labels.map(({ text, at: [x, y], size }) => <text key={`${text}:${x}:${y}`} x={x} y={-y} fontSize={size} strokeWidth={size * .2}>{text}</text>)}
  </g>;
}

function EncounterTracks({ activity, clock, detail, map, eventAt, stageRoot, floorMode, isolateFloor, showOthers, selected, onSelect, site }: {
  activity?: { signals: ReturnType<typeof replayActivity>; effects: Effect[] };
  clock: PlaybackClock; detail: PlayableEngagement; map: Map3D | null; eventAt: (t: number) => EventContext | null;
  stageRoot: RefObject<HTMLDivElement>;
  floorMode: FloorMode; isolateFloor: boolean; showOthers: boolean; selected: string | null; onSelect: (actor: Actor) => void;
  site: string | null;
}) {
  useClock(clock);
  const context = eventAt(clock.t);
  const actors = useMemo(() => detail.actors.map((a) => ({ a, death: deathTime(detail, a), gap: gapThreshold(a.track) })), [detail]);
  const [view, setView] = useState(DEFAULT_TRACK_VIEW);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; start: Vec2; x: number; y: number; actorName: string | null; moved: boolean } | null>(null);
  const stage = useRef<SVGSVGElement>(null);
  const stageId = useId();
  const [unitsPerPixel, setUnitsPerPixel] = useState(1);
  useEffect(() => {
    const svg = stage.current;
    if (!svg) return;
    const measure = () => {
      const matrix = svg.getScreenCTM();
      if (matrix && matrix.a > 0) setUnitsPerPixel(1 / matrix.a);
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(svg);
    return () => resize.disconnect();
  }, []);
  const projectPointer = (svg: SVGSVGElement, x: number, y: number): Vec2 => {
    const screen = svg.getScreenCTM();
    const p = screen && new DOMPoint(x, y).matrixTransform(screen.inverse());
    return p ? [p.x, p.y] : TRACK_CENTER;
  };
  useEffect(() => {
    const svg = stage.current, root = stageRoot.current;
    if (!svg || !root) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!event.deltaY) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? TRACK_HEIGHT : 1);
      const at = projectPointer(svg, event.clientX, event.clientY);
      setView((prev) => zoomTrack(prev, Math.exp(-Math.max(-360, Math.min(360, delta)) * 0.002), at));
    };
    root.addEventListener('wheel', wheel, { passive: false });
    return () => root.removeEventListener('wheel', wheel);
  }, [stageRoot]);
  const frame = useMemo(() => {
    const all = actors.filter(({ a }) => a.role === 'player' || a.role === 'enemy')
      .flatMap(({ a }) => a.track.filter(hasPosition).map((r): Vec2 => [r[1], r[2]]));
    if (!all.length) return { x: -5, y: 5, scale: 1 };
    const xs = all.map((r) => r[0]);
    const ys = all.map((r) => r[1]);
    const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    const scale = Math.min(480 / Math.max(10, xmax - xmin + 6), 240 / Math.max(10, ymax - ymin + 6));
    return { x: (xmin + xmax) / 2, y: (ymin + ymax) / 2, scale };
  }, [actors]);
  const xy = useCallback((x: number, y: number): Vec2 => [TRACK_CENTER[0] + (x - frame.x) * frame.scale, TRACK_CENTER[1] - (y - frame.y) * frame.scale], [frame]);
  const states = actors.filter(({ a }) => showOthers || a.role === 'player' || a.role === 'enemy').map(({ a, death, gap }) => {
    const pose = sampleLivePose(a.track, clock.t, death, gap);
    const floorIndex = map ? floorAt(map, a.track, clock.t, death, gap) : null;
    return { a, death, pose, floorIndex, color: `aim-encounter-${a.role}`, stance: stanceAt(a.stance, clock.t, death) };
  });
  const floorIndex = activeFloor(floorMode, states.find(({ a }) => a.role === 'player')?.floorIndex ?? null,
    states.find(({ a }) => a.role === 'enemy')?.floorIndex ?? null, context?.ghosts.map((ghost) => ghost.floor) ?? []);
  const floor = floorIndex !== null ? map?.floors[floorIndex] : undefined;
  const [art, setArt] = usePlanArt(map?.map);
  const active = activity && floor ? activityAt(activity.signals, clock.t, registeredReplayBands(map), floor.name) : null;
  const floorPlan = floor && ((floor.image && floor.imageCorners) || floor.walls.length || floor.footprint.length >= 3) ? floor : undefined;
  const isolate = Boolean(map && isolateFloor && floorIndex !== null);
  const ghostPoints = context?.ghosts.filter((g) => !isolate || g.floor === floorIndex)
    .map((g) => ({ ...g, xy: xy(g.position[0], g.position[1]), offFloor: Boolean(floorPlan && g.floor !== floorIndex) })) ?? [];
  const zoomBy = (factor: number) => setView((prev) => zoomTrack(prev, factor, TRACK_CENTER));
  return <>
    <svg ref={stage} id={stageId} className={`aim-encounter-tracks${dragging ? ' is-dragging' : ''}`}
      viewBox={`0 0 ${TRACK_WIDTH} ${TRACK_HEIGHT}`} role="img" tabIndex={0}
      aria-label={`Top-down encounter tracks${floorPlan ? ` over ${floorPlan.name}` : ''}. Drag or use the arrow keys to pan.`}
      onKeyDown={(ev) => {
        if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
        const delta = { ArrowLeft: [35, 0], ArrowRight: [-35, 0], ArrowUp: [0, 35], ArrowDown: [0, -35] }[ev.key];
        if (!delta) return;
        ev.preventDefault();
        setView((prev) => ({ ...prev, x: prev.x + delta[0], y: prev.y + delta[1] }));
      }}
      onPointerDown={(ev) => {
        if (ev.button !== 0 || !ev.isPrimary) return;
        const actorName = ev.target instanceof Element ? ev.target.closest('[data-track-actor]')?.getAttribute('data-track-actor') ?? null : null;
        drag.current = { id: ev.pointerId, start: projectPointer(ev.currentTarget, ev.clientX, ev.clientY), x: view.x, y: view.y, actorName, moved: false };
        ev.currentTarget.setPointerCapture(ev.pointerId);
      }}
      onPointerMove={(ev) => {
        const start = drag.current;
        if (start?.id !== ev.pointerId) return;
        const [x, y] = projectPointer(ev.currentTarget, ev.clientX, ev.clientY);
        const dx = x - start.start[0], dy = y - start.start[1];
        if (!start.moved && Math.hypot(dx, dy) < 4) return;
        start.moved = true;
        setDragging(true);
        setView((prev) => ({ ...prev, x: start.x + dx, y: start.y + dy }));
      }}
      onPointerUp={(ev) => {
        const start = drag.current;
        if (start?.id !== ev.pointerId) return;
        drag.current = null;
        setDragging(false);
        if (!start.moved && start.actorName) {
          const actor = actors.find(({ a }) => a.name === start.actorName);
          if (actor) onSelect(actor.a);
        }
      }}
       onLostPointerCapture={(ev) => { if (drag.current?.id === ev.pointerId) { drag.current = null; setDragging(false); } }}>
    <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
    {map && floorPlan && <TrackFloorPlan map={map} floor={floorPlan} xy={xy} site={site} art={art} />}
    {active && <g pointerEvents="none">
      {activity?.effects.map((e,i) => {
        const mark = effectAt(e,clock.t);
        if (!mark || e.floor !== floor?.name) return null;
        const [x,y] = xy(e.x,e.y);
        return <circle key={i} cx={x} cy={y} r={mark.size*frame.scale} opacity={mark.opacity}
          fill="#ce9aff" fillOpacity={e.kind === 'smoke' ? .4 : 1} stroke="#ce9aff" />;
      })}
      {active.gadgets.map(g => {
        const [x,y] = xy(g.x,g.y);
        return <g key={'g'+g.track} transform={`translate(${x} ${y}) scale(${unitsPerPixel / view.scale})`} opacity={g.held ? .7 : 1}>
          <path d="M0 -6 L6 0 L0 6 L-6 0Z" fill={g.held ? '#063b35' : '#48ffd0'} stroke={g.held ? '#48ffd0' : '#063b35'} />
          <text x={10} y={4} fontSize={11} fontWeight={600} fill="#8dffe2" stroke="#0a1322" strokeWidth={3} paintOrder="stroke">{gadgetLabel(g.owner)}</text>
        </g>;
      })}
      {active.candidates.map(c => {
        const [x,y] = xy(c.x,c.y);
        return <g key={'candidate'+c.index} transform={`translate(${x} ${y}) scale(${unitsPerPixel / view.scale})`}>
          <g transform={`translate(${-ICON_SIZE/2} ${-ICON_SIZE/2})`}><GadgetIcon label={c.label} held={c.held} /></g>
          {!c.held && <text x={16} y={4} fontSize={11} fontWeight={600} fill="#ffe6a3" stroke="#0a1322" strokeWidth={3} paintOrder="stroke">{candidateLabel(c)}</text>}
        </g>;
      })}
    </g>}
    {states.map(({ a, death, pose, color, floorIndex: actorFloor, stance }) => {
      const main = a.role === 'player' || a.role === 'enemy';
      const segments: string[] = [];
      let pen = false;
      let previous = -Infinity;
      for (const r of a.track) {
        if (r[0] > clock.t || (death !== null && r[0] >= death)) break;
        if (!hasPosition(r)) { pen = false; continue; }
        if (isolate && map && floorIndexAt(map, r[3]) !== floorIndex) { pen = false; continue; }
        if (r[0] - previous > 0.5 + 1e-9) pen = false;
        segments.push(`${pen ? 'L' : 'M'}${xy(r[1], r[2]).join(',')}`);
        pen = true;
        previous = r[0];
      }
      const [x, y] = pose ? xy(pose.x, pose.y) : [0, 0];
      return <g key={a.name} className={color} opacity={main || selected === a.name ? 1 : 0.65}>
        <path d={segments.join(' ')} fill="none" stroke="currentColor" strokeWidth={main ? 2.5 : 1.5} strokeOpacity={0.7} />
        {pose && (!isolate || actorFloor === floorIndex) && <>
          <circle className="aim-encounter-actor" data-track-actor={a.name} cx={x} cy={y} r={main ? 7 : 5} fill="currentColor" stroke={selected === a.name ? '#fff' : undefined}>
            <title>{a.name}</title>
          </circle>
          {pose.yaw != null && <path d="M 6 0 L 18 0" stroke="currentColor" strokeWidth={2} transform={`translate(${x} ${y}) rotate(${-pose.yaw})`} />}
          {stance && <g className="aim-encounter-stance-badge" aria-hidden="true"
            transform={`translate(${x} ${y}) scale(${unitsPerPixel / view.scale})`}>
            <rect x={7} y={-11} width={16} height={16} rx={3} />
            <text x={15} y={1} textAnchor="middle">{STANCE_GLYPH[stance.stance]}</text>
          </g>}
        </>}
      </g>;
    })}
    {/* Above the player dots, which would cover the flash. */}
    {active && <g pointerEvents="none">
      {active.shots.map(s => {
        const [x,y] = xy(s.x,s.y);
        const unit = 1.4 * unitsPerPixel / view.scale, turn = s.heading === null ? 0 : -s.heading * 180 / Math.PI;
        const muzzle = s.heading === null ? 0 : 17, length = Math.max(48, FACING_METRES * frame.scale / unit);
        return <g key={s.owner} opacity={shotFade(s, clock.t)} transform={`translate(${x} ${y}) rotate(${turn}) scale(${unit})`}>
          {s.heading !== null && <path d={`M${muzzle} -3 L${muzzle + length} 0 L${muzzle} 3Z`} fill={SHOT_COLORS.flash} stroke="#2a1200" strokeWidth={1.5} />}
          {([[15, SHOT_COLORS.edge], [10, SHOT_COLORS.flash], [5, SHOT_COLORS.core]] as const).map(([radius, fill]) =>
            <polygon key={radius} points={burst(radius).map(([u, v]) => `${u + muzzle},${v}`).join(' ')} fill={fill} />)}
        </g>;
      })}
    </g>}
    {ghostPoints.length === 2 && <polyline className="aim-event-connector" points={ghostPoints.map(({ xy }) => xy.join(',')).join(' ')} />}
    {ghostPoints.map(({ name, xy: [x, y], role, offFloor }) => <g key={role} className="aim-event-ghost">
      <circle cx={x} cy={y} r={10} strokeDasharray={offFloor ? '3 3' : undefined} />
      <text x={x} y={y - 14} textAnchor="middle">{name}{offFloor ? ' · off floor' : ''}</text>
    </g>)}
    </g>
    </svg>
    <div className="aim-track-tools" role="group" aria-label="Top-down track zoom controls">
      <button type="button" className="btn btn--ghost" aria-label="Zoom in" aria-controls={stageId} disabled={view.scale >= TRACK_MAX_ZOOM} onClick={() => zoomBy(1.25)}>+</button>
      <button type="button" className="btn btn--ghost" aria-label="Zoom out" aria-controls={stageId} disabled={view.scale <= TRACK_MIN_ZOOM} onClick={() => zoomBy(0.8)}>−</button>
      <button type="button" className="btn btn--ghost" aria-label="Reset track pan and zoom" aria-controls={stageId} onClick={() => setView(DEFAULT_TRACK_VIEW)}>Reset</button>
      {map && floor?.name !== 'Roof' && <button type="button" className="btn btn--ghost" aria-pressed={art === 'vector'}
        title="Draw the floor as a vector plan instead of the official sheet" onClick={() => setArt(art === 'vector' ? 'sheet' : 'vector')}>Vector plan</button>}
      <span className="aim-track-tools__hint">Drag to pan · Wheel to zoom <RoomLabelCredit map={map?.map} /></span>
    </div>
    <ul className="aim-encounter-readouts" aria-label="Track elevations and status">
      {map && <li className="aim-muted">{floorPlan ? `Map floor: ${floorPlan.name}` : 'No floor plan at this moment'}</li>}
      {context && <li className="aim-stage-event">{stageEventLabel(context, ghostPoints.length)}</li>}
      {states.filter(({ a }) => a.role === 'player' || a.role === 'enemy').map(({ a, death, pose, color, floorIndex: actorFloor, stance }) => {
        const floorName = actorFloor !== null ? map?.floors[actorFloor].name : undefined;
        return <li key={a.name} className={color}>{a.name} · {pose ? `${floorName ? `${floorName} · ` : ''}elevation ${pose.z.toFixed(1)} m` : death !== null && clock.t >= death ? 'eliminated' : 'no position'} · <StanceGlyph reading={stance} /></li>;
      })}
    </ul>
  </>;
}

function EngagementCharts({ clock, detail, markers, yaw }: {
  clock: PlaybackClock; detail: PlayableEngagement;
  markers: Marker[]; yaw: YawSpan[];
}) {
  useClock(clock);
  const { t0, t1 } = detail.window;
  const series = useMemo(() => {
    const actors = detail.actors.filter((a) => a.role === 'player' || a.role === 'enemy');
    const breaks = actors.flatMap((a) => positionGaps(a.track, t0, t1));
    const end = Math.min(t1 + 1, ...actors.map((a) => deathTime(detail, a) ?? Infinity));
    const cutoff = end <= t1 ? end : null;
    // Where the player's heading is unknown there is no aim error to draw.
    const unknown = yaw.filter((s) => s.state === 'unknown').map((s): [number, number] => [s.a, s.b]);
    return { yaw: liveSeries(liveSeries(detail.series.yawError, breaks, cutoff), unknown, null, true), distance: liveSeries(detail.series.distance, breaks, cutoff),
      pitch: liveSeries(detail.series.verticalError ?? [], breaks, cutoff),
      speed: liveSeries(detail.series.speed, actors.filter((a) => a.role === 'player').flatMap((a) => positionGaps(a.track, t0, t1)), detail.engagement.playerDeathT ?? null) };
  }, [detail, t0, t1, yaw]);
  const gaps = useMemo(() => yaw.map((s): [number, number] => [s.a, s.b]), [yaw]);
  const seek = (t: number) => {
    clock.setPlaying(false);
    clock.seek(t);
  };
  return (
    <div className="aim-series-row">
      <SeriesChart title="Heading error (+ = heading right of target)" points={series.yaw} t0={t0} t1={t1} time={clock.t}
        unit="degrees" symmetric signedAngle historyOnly markers={markers} gaps={gaps} onSeek={seek} format={signedDeg} />
      {series.pitch.some(([, value]) => value !== null) && <SeriesChart title="Estimated vertical error (+ = pitch above target)" points={series.pitch} t0={t0} t1={t1} time={clock.t}
        unit="degrees" symmetric historyOnly markers={markers} onSeek={seek} format={verticalDeg} />}
      <SeriesChart title={detail.engagement.distanceKind === 'planar' ? 'Planar separation' : 'Separation between players'} points={series.distance} t0={t0} t1={t1} time={clock.t}
        unit="metres" historyOnly markers={markers} onSeek={seek} format={(v) => `${v.toFixed(1)} m`} />
      {series.speed.some(([, value]) => value !== null) && <SeriesChart title="Player movement speed" points={series.speed} t0={t0} t1={t1} time={clock.t}
        unit="metres per second" historyOnly markers={markers} onSeek={seek} format={(v) => `${v.toFixed(1)} m/s`} />}
    </div>
  );
}

function StageFallback({ reason }: { reason: string }) {
  return (
    <div className="aim-stage__fallback" role="note">
      <strong>3D view unavailable</strong>
      <p>{reason}</p>
    </div>
  );
}

/** Explicit 3D state: loading, no usable map, or no recorded pose at this time. */
function StageNotice({ clock, detail, map, mapStatus, mapUsable, stageView, eventAt, onTracks }: {
  clock: PlaybackClock; detail: PlayableEngagement; map: Map3D | null | undefined;
  mapStatus: string; mapUsable: boolean; stageView: '3d' | 'tracks';
  eventAt: (t: number) => EventContext | null; onTracks: () => void;
}) {
  useClock(clock);
  if (stageView === 'tracks') return null;
  if (map === undefined) {
    return <div className="aim-stage__notice" role="status">
      <strong>Loading map geometry…</strong>
      <p>The recorded positions appear as soon as the floor plan is available.</p>
    </div>;
  }
  if (!mapUsable) {
    return <div className="aim-stage__notice" role="status">
      <strong>{mapStatus === 'unregistered' ? 'Map not aligned · 3D unavailable' : 'No usable map geometry'}</strong>
      <p>The top-down track grid still shows the recorded positions and floor bands.</p>
      <button type="button" className="btn btn--primary" onClick={onTracks}>Show top-down tracks</button>
    </div>;
  }
  const fighters = detail.actors.filter((actor) => actor.role === 'player' || actor.role === 'enemy');
  const pose = fighters.some((actor) => sampleLivePose(actor.track, clock.t, deathTime(detail, actor), gapThreshold(actor.track)));
  const ghosts = eventAt(clock.t)?.ghosts.length ?? 0;
  if (!pose && !ghosts) {
    return <div className="aim-stage__notice" role="status">
      <strong>No recorded position at this moment</strong>
      <p>The playhead is in a track gap{clock.t === detail.window.t1 ? ' at the end of the window' : ''}; the map shows no fighter pose here. Scrub to a recorded moment or use the top-down tracks.</p>
      <button type="button" className="btn btn--primary" onClick={onTracks}>Show top-down tracks</button>
    </div>;
  }
  return null;
}

function Legend({ enemyPov, tactical, map }: { enemyPov: boolean; tactical: boolean; map: string | null }) {
  return (
    <div className="aim-stage__legend" aria-label="Legend">
      <span><i className="lg lg--you" /> Player</span>
      <span><i className="lg lg--enemy" /> Enemy</span>
      <span title={tactical ? 'Both fighters’ tracked markers and heading guides draw over walls for review. This does not establish line of sight.' : 'Recorded pawn heading with observed view pitch. When pitch is unknown, the dashed guide shows heading only.'}><i className={`lg lg--beam${enemyPov ? ' lg--enemy-beam' : ''}`} /> {tactical ? 'Tracked heading · through-wall overlay' : 'Recorded heading + view pitch · dashed = pitch unknown'}</span>
      <span><i className="lg lg--gap" /> Yaw gap (held)</span>
      <span title="Candidate stance from a supported 3806/3808 pawn-record extension; absent when unknown"><i className="lg lg--stance" /> Stance glyph · candidate</span>
      <span title="Event-time track positions joined when both are available"><i className="lg lg--kill" /> Event positions</span>
      <span><i className="lg lg--breakable" /> Breakable wall</span>
      {hasRoomLabels(map) && <span><RoomLabelCredit map={map} /></span>}
    </div>
  );
}

const CoverageStrip = memo(function CoverageStrip({ detail, t0, t1 }: {
  detail: PlayableEngagement; t0: number; t1: number;
}) {
  const pct = (t: number) => `${((t - t0) / (t1 - t0 || 1)) * 100}%`;
  const fighters = useMemo(() => (['player', 'enemy'] as const).flatMap((role) => {
    const actor = detail.actors.find((a) => a.role === role);
    if (!actor) return [];
    const death = deathTime(detail, actor);
    return [{ role, actor, coverage: coverageBands(actor.track, t0, t1, death) }];
  }), [detail, t0, t1]);
  if (!fighters.length) return null;
  return <div className="aim-coverage" aria-label="Per-fighter evidence coverage on the shared timeline">
    <div className="aim-coverage__legend">
      <span><i className="aim-coverage__key is-observed" /> Observed row</span>
      <span><i className="aim-coverage__key is-still" /> Standing still</span>
      <span><i className="aim-coverage__key is-interpolated" /> Interpolated</span>
      <span><i className="aim-coverage__key is-live" /> Heading live</span>
      <span><i className="aim-coverage__key is-held" /> Held heading</span>
      <span><i className="aim-coverage__key is-gap" /> Missing</span>
      <span><i className="aim-coverage__key is-pitch" /> Pitch row</span>
    </div>
    {fighters.map(({ role, actor, coverage }) => {
      return <div key={role} className={`aim-coverage__fighter aim-coverage__fighter--${role}`}>
        <span className="aim-coverage__name">{actor.name}</span>
        <div className="aim-coverage__lanes">
          <span className="aim-coverage__lane-label">Position</span>
          <div className="aim-coverage__lane aim-coverage__lane--position">
            {coverage.position.map((span) => <span key={`${span.a}-${span.kind}`}
              className={`aim-coverage__seg is-${span.kind}`} style={{ left: pct(span.a), width: `calc(${pct(span.b)} - ${pct(span.a)})` }}
              title={`${span.kind === 'unknown' ? 'Position provenance unknown' : span.kind === 'observed' ? 'Observed endpoint rows' : span.kind === 'still' ? 'Standing still: no new record until the next one at the same spot' : 'Interpolated or resampled positions'} · ${span.a.toFixed(3)}–${span.b.toFixed(3)} s`} />)}
            {coverage.positionTicks.map((t, i) => <span key={`${t}-${i}`} className="aim-coverage__tick" style={{ left: pct(t) }} />)}
            {coverage.gaps.map(([a, b]) => <span key={`gap-${a}`} className="aim-coverage__seg is-gap"
              style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} title={`Position gap ${a.toFixed(3)}–${b.toFixed(3)} s`} />)}
          </div>
          <span className="aim-coverage__lane-label">Heading</span>
          <div className="aim-coverage__lane aim-coverage__lane--yaw">
            {coverage.yawLive.map((span) => <span key={`live-${span.a}`} className="aim-coverage__seg is-live"
              style={{ left: pct(span.a), width: `calc(${pct(span.b)} - ${pct(span.a)})` }}
              title={`Heading sampled or interpolated ${span.a.toFixed(3)}–${span.b.toFixed(3)} s`} />)}
            {coverage.yaw.map((span) => <span key={`${span.a}-${span.state}`} className={`aim-coverage__seg is-${span.state}`}
              style={{ left: pct(span.a), width: `calc(${pct(span.b)} - ${pct(span.a)})` }}
              title={span.state === 'held' ? `Heading held ${span.a.toFixed(3)}–${span.b.toFixed(3)} s` : `Heading unknown ${span.a.toFixed(3)}–${span.b.toFixed(3)} s`} />)}
          </div>
          <span className="aim-coverage__lane-label">Pitch</span>
          <div className="aim-coverage__lane aim-coverage__lane--pitch">
            {coverage.pitchTicks.map((t, i) => <span key={`${t}-${i}`} className="aim-coverage__pitch" style={{ left: pct(t) }} title={`Observed pitch row ${t.toFixed(3)} s`} />)}
          </div>
          {coverage.cutoff != null && coverage.cutoff < t1 && <span className="aim-coverage__cut"
            style={{ left: pct(coverage.cutoff), width: `calc(${pct(t1)} - ${pct(coverage.cutoff)})` }} title="Telemetry cutoff at elimination" />}
        </div>
      </div>;
    })}
    <p className="aim-coverage__note">Position bands link supported rows, with interpolation between ticks. A held heading carries the last recorded direction for at most the sampling gap; it is not a new observation. Pitch marks are observed rows only. The paired readout can snap to a nearby observed pitch row (≤50 ms) and never fills pitch between samples. Blank means unverified.</p>
  </div>;
});

const AvailabilityStrip = memo(function AvailabilityStrip({ clock, detail }: { clock: PlaybackClock; detail: PlayableEngagement }) {
  useClock(clock);
  const fighters = fighterAvailability(detail, clock.t);
  if (!fighters.length) return null;
  return <ul className="aim-availability" aria-label="Current pose availability at the playhead">
    {fighters.map((availability) => <li key={availability.name} className={`aim-availability__item is-${availability.state}`} title={`${availability.name}: ${availabilityDetail(availability)}`}>
      <strong>{availability.name}</strong>
      <span>{availabilityDetail(availability)}</span>
      <HealthBar health={availability.health} />
    </li>)}
  </ul>;
});

function SpeedControl({ clock }: { clock: PlaybackClock }) {
  useClock(clock);
  const speedGroup = useId();
  return <div className="aim-speed" role="radiogroup" aria-label="Playback speed">
    {SPEEDS.map((s) => (
      <label key={s} className="aim-choice">
        <input type="radio" name={speedGroup} value={s} checked={clock.speed === s} onChange={() => clock.setSpeed(s)} />
        <span>{s}×</span>
      </label>
    ))}
  </div>;
}

function Transport({
  clock,
  detail,
  t0,
  t1,
  markers,
  yaw,
  rel,
  step,
  killT,
  contactT,
  contactEstimated,
  reviewSteps,
  onReview,
  compact = false,
}: {
  clock: PlaybackClock;
  detail: PlayableEngagement;
  t0: number;
  t1: number;
  markers: Marker[];
  yaw: YawSpan[];
  rel: (t: number) => number;
  step: (dir: number, big?: boolean) => void;
  killT: number | null;
  contactT: number | null;
  contactEstimated: boolean;
  reviewSteps: ReplayEvent[];
  onReview: (event: ReplayEvent) => void;
  compact?: boolean;
}) {
  useClock(clock);
  const reviewActive = activeReplayEvent(reviewSteps, null, clock.t);
  const track = useRef<HTMLDivElement>(null);
  const pct = (t: number) => `${((t - t0) / (t1 - t0 || 1)) * 100}%`;
  const seekFromPointer = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return;
    clock.seek(t0 + ((clientX - box.left) / box.width) * (t1 - t0));
  };
  const r = rel(clock.t);
  const coverageNow = detail.actors.filter(a => a.role === 'player' || a.role === 'enemy').map(actor => {
    const death = deathTime(detail, actor);
    if (death !== null && clock.t >= death) return `${actor.name}: eliminated`;
    const pose = sampleLivePose(actor.track, clock.t, death, gapThreshold(actor.track));
    if (!pose) return `${actor.name}: position unavailable`;
    return `${actor.name}: position ${pose.positionEvidence}, heading ${pose.yawEvidence ?? 'unavailable'}, pitch ${pose.pitchEvidence ?? 'unavailable'}`;
  }).join('. ');
  const btns = <div className="aim-transport__btns">
    <button type="button" className="aim-tbtn" onClick={() => step(-1)} aria-label="Step back">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6v12M18 6l-8 6 8 6z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
    </button>
    <button type="button" className="aim-tbtn aim-tbtn--play" onClick={() => clock.setPlaying(!clock.playing)}
      aria-label={clock.playing ? 'Pause' : 'Play'}>
      {clock.playing ? (
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7z" fill="currentColor" /></svg>
      )}
    </button>
    <button type="button" className="aim-tbtn" onClick={() => step(1)} aria-label="Step forward">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 6v12M6 6l8 6-8 6z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
    </button>
  </div>;
  const time = <div className="aim-transport__time" aria-live="off">
    <strong>{r >= 0 ? '+' : '−'}{Math.abs(r).toFixed(2)} s</strong>
    <span>{killT !== null ? 'from kill' : 'from start'}</span>
  </div>;
  const scrub = <div
    className="aim-scrub"
    ref={track}
    role="slider"
    tabIndex={0}
    aria-label="Engagement time"
    aria-valuemin={0}
    aria-valuemax={Number((t1 - t0).toFixed(2))}
    aria-valuenow={Number((clock.t - t0).toFixed(2))}
    aria-valuetext={`${killT === null ? `${Math.max(0, r).toFixed(1)} seconds from start` : `${r >= 0 ? 'plus' : 'minus'} ${Math.abs(r).toFixed(1)} seconds from elimination`}. ${coverageNow}`}
    onPointerDown={(ev) => {
      ev.currentTarget.setPointerCapture(ev.pointerId);
      clock.setPlaying(false);
      seekFromPointer(ev.clientX);
    }}
    onPointerMove={(ev) => ev.buttons === 1 && seekFromPointer(ev.clientX)}
    onKeyDown={(ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        step(ev.key === 'ArrowRight' ? 1 : -1, ev.shiftKey);
      } else if (ev.key === 'Home') {
        clock.seek(t0);
      } else if (ev.key === 'End') {
        clock.seek(t1);
      }
    }}
  >
    <div className="aim-scrub__rail" />
    {contactT !== null && killT !== null ? (
      <div className="aim-scrub__fight" style={{ left: pct(contactT), width: `calc(${pct(killT)} - ${pct(contactT)})` }} />
    ) : null}
    {yaw.map(({ a, b, state }) => (
      <div key={a} className={`aim-scrub__gap aim-scrub__gap--${state}`} style={{ left: pct(Math.max(t0, a)), width: `calc(${pct(Math.min(t1, b))} - ${pct(Math.max(t0, a))})` }}
        title={state === 'held' ? 'Yaw gap: last heading held' : 'Heading unknown: no yaw sample covers this time'} />
    ))}
    <div className="aim-scrub__fill" style={{ width: pct(clock.t) }} />
    {markers.map((m, index) => (
      <span key={markerKey(m, index)} className={`aim-scrub__mark aim-scrub__mark--${m.kind}${m.estimated ? ' is-est' : ''}`} style={{ left: pct(m.t) }}
        title={`${m.label} · ${m.source}`} />
    ))}
    {reviewSteps.map((event) => <span key={event.id}
      className={`aim-scrub__review${reviewActive?.id === event.id ? ' is-active' : ''}`}
      style={{ left: pct(event.t) }} title={event.label} />)}
    <span className="aim-scrub__head" style={{ left: pct(clock.t) }} />
    <div className="aim-scrub__labels" aria-hidden="true">
      {contactT !== null ? <span style={{ left: pct(contactT) }} className={contactEstimated ? 'is-est' : undefined}>{contactEstimated ? '~2 s before kill' : 'contact'}</span> : null}
      {killT !== null ? <span style={{ left: pct(killT) }} className="is-kill">kill</span> : null}
    </div>
  </div>;
  const review = reviewSteps.length > 0 && <div className="aim-review-sequence" role="group" aria-label="Review this moment">
    <span>Review this moment</span>
    {reviewSteps.map(event => <button type="button" key={event.id} className="aim-timeline-step"
      aria-current={reviewActive?.id === event.id ? 'step' : undefined} onClick={() => onReview(event)}
      title={event.description ? `${event.description} · ${event.source}` : event.source}>
      {event.label} <small>{rel(event.t) < 0 ? '−' : '+'}{Math.abs(rel(event.t)).toFixed(2)} s</small>
    </button>)}
  </div>;
  if (compact) return <>
    <div className="aim-transport aim-transport--compact">
      {btns}
      {time}
      {scrub}
    </div>
    {review}
  </>;
  return (
    <div className="aim-transport">
      {btns}
      {time}
      {scrub}
      <SpeedControl clock={clock} />
      {review}
    </div>
  );
}

function useCompactLayout() {
  const query = '(max-width: 699px), (max-height: 699px)';
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const media = window.matchMedia(query);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  return compact;
}
