import { lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react';
import {
  ApiError, checkForUpdates, decodeMatch, fetchAppStatus, fetchCoaching, fetchDecodeQueue, fetchNative, fetchUpdateStatus,
  importEncounter, installUpdate, listMatches, reviewMatch, shutdownApp, startDecodeQueue,
} from './api';
import type {
  AppStatus,
  CoachingFinding,
  CoachingDeath,
  DeathPattern,
  DeathPatternRow,
  CoachingResponse,
  DecodeEvent,
  DecodeQueueStatus,
  DecodeResponse,
  EncounterResponse,
  Insight,
  MatchSummary,
  NativeEvent,
  NativeRound,
  NativePayload,
  PersonalEvent,
  ReviewResponse,
  ReviewRound,
  SpatialRoundData,
  UpdateStatus,
} from './types';
import {
  normalizePlayers,
  operatorLabel,
  scoreLabel,
  sideLabel,
} from './lib/format';
import {
  findClockResets,
  isInvolved,
  linkEvents,
  type PersonalLink,
} from './lib/replay';
import { usePracticeNotes, type PracticeNote } from './lib/practiceNotes';
import { knownMapName } from './lib/mapLabels';
import { unsupportedNotice } from './lib/replayActivity';
import { SetupCue } from './components/SetupCue';
import { manualSeekInterruptsPlayback, setupCueRouteMatches, setupCueSeedStale, setupReturnStep, setupTargetForEvent, type Setup, type SetupCueCandidate } from './lib/setupReview';
import { hasWebGL } from './lib/webgl';
import { resolveSetupCue, setupCueReminder, usePracticeCues, type PracticeCue } from './lib/practiceCues';
import { AppHeader, type AppMode } from './components/AppHeader';
import { AssetNotice } from './components/AssetNotice';
import { UpdateNotice } from './components/UpdateNotice';
import { checkMessage, discoveryRetryDelay, isInstalling, shouldPollUpdate, updateRetryAction } from './lib/update';

import { ReplayFolderDialog, ReplayFolderSetup } from './components/ReplayFolderSetup';
import { aimHref, isAimHash, parseAimHash, useHash } from './aim/route';
import { isLiveHash } from './live/poller';
import { isSetupsHash } from './lib/typicalSetups';
import { isReviewContextLink, parseReviewLink, resolveLinkFloor, reviewFileScope, reviewHref, reviewLinkFiles, type ReviewLink, type ReviewCoachTab, type ReviewWorkspace } from './live/reviewLink';
import { FLOOR_SCHEMA } from './lib/floorSchema';
import { RESUME_KEY, type ResumePoint } from './live/returnToReview';
import { createReviewHistory, type ReviewMoment } from './live/reviewHistory';
import { groupMatches } from './lib/matchLibrary';
import { nextFileSelection } from './lib/fileSelection';
import type { EventDetailOverride } from './components/EventDetail';
import { HeatmapControls } from './components/HeatmapControls';
import { buildHeatmapLayer, DEFAULT_HEATMAP, type HeatmapSettings } from './lib/heatmapCells';
import { ReviewHeader, type WorkspaceTab } from './components/ReviewHeader';
import { ReviewRail, RailSection, ReviewRoster, type RosterEntry } from './components/ReviewRail';
import {
  FOLLOW_FLOOR, floorChoices as floorChoiceModel, nextFloor, nextRoundNumber,
  playerFloorAt, railCollapsedFrom, reportedCarrier, roundTabs as roundTabModel,
  saveRailCollapsed, siteFloorChip, toggleRailCollapsed, type FloorChoice, type RoundTab,
} from './lib/reviewModel';
import {
  eventPosition, fallbackFloor, isTrustedEliminationTime, nativeEventForFeed, nativeEventHealth, nativeEventLocation, nativeEventLocationLabel,
  nativeLifeState, plantedDefuserLocation, plantReading, roundDuration, sampleAt, sampleAtHeld,
} from './lib/nativeTracks';
import { buildNativeRosterRows } from './lib/nativeRoster';
import { boundedCursor, cursorForRound, normalizeCursor } from './lib/sharedCursor';
import { stanceAt, timedStance } from './lib/stance';
import { decodedReviewIndex, matchesDecodeSnapshot, reviewScope, verifiedReviewDecode } from './lib/roundReadiness';
import { enqueueReflected, isUncertainEnqueueError, nextInventoryRefreshDelay, nextQueuePollDelay, queueIsActive, shouldRefreshInventory } from './lib/decodeQueue';
import { EvidenceBadges, NativeEvidenceDisclosure } from './components/EvidenceBadges';
import { ReplayTransport } from './components/MatchStrip';
import { ErrorBanner } from './components/Feedback';
import { LazyPanel } from './components/LazyPanel';
import { ChevronRightIcon } from './components/Icons';
import { getMap3D } from './aim/data';
import type { Map3D } from './aim/types';
import { matchMap } from './lib/matchMap';
import { registeredReplayBands, replayFloorBands } from './lib/replayFloorPlan';

const AimHub = lazy(() => import('./aim/AimHub'));
const TypicalSetups = lazy(() => import('./setups/TypicalSetups'));
const Replay3D = lazy(() => import('./components/Replay3D'));
const TeamRecap = lazy(() => import('./roundRecap/TeamRecap'));
const CustomInspector = lazy(() => import('./custom/CustomInspector'));
// Route- and tab-level screens load on first use so the initial chunk stays small.
const LiveReview = lazy(() => import('./live/LiveReview').then(m => ({ default: m.LiveReview })));
const NativeCoaching = lazy(() => import('./components/NativeCoaching').then(m => ({ default: m.NativeCoaching })));
const DecodeDiagnostics = lazy(() => import('./components/DecodeDiagnostics').then(m => ({ default: m.DecodeDiagnostics })));
const BlueprintView = lazy(() => import('./components/BlueprintView').then(m => ({ default: m.BlueprintView })));
const SpatialView = lazy(() => import('./components/SpatialView').then(m => ({ default: m.SpatialView })));
const EncounterPanel = lazy(() => import('./components/EncounterPanel').then(m => ({ default: m.EncounterPanel })));
const EnemyReel = lazy(() => import('./components/EnemyReel').then(m => ({ default: m.EnemyReel })));
const RoundLab = lazy(() => import('./components/RoundLab').then(m => ({ default: m.RoundLab })));
const NativeTeamComparison = lazy(() => import('./components/NativeTeamComparison').then(m => ({ default: m.NativeTeamComparison })));
const MatchBriefing = lazy(() => import('./components/MatchBriefing').then(m => ({ default: m.MatchBriefing })));
const panelLoading = <p className="inline-status" role="status">Loading…</p>;
const TeamBriefing = lazy(() => import('./components/TeamBriefing').then(m => ({ default: m.TeamBriefing })));
const NativeReplay = lazy(() => import('./components/NativeReplay').then(m => ({ default: m.NativeReplay })));
const MatchPicker = lazy(() => import('./components/MatchPicker').then(m => ({ default: m.MatchPicker })));
const MatchGallery = lazy(() => import('./components/MatchGallery').then(m => ({ default: m.MatchGallery })));
const EventTimeline = lazy(() => import('./components/EventTimeline').then(m => ({ default: m.EventTimeline })));
const EventDetail = lazy(() => import('./components/EventDetail').then(m => ({ default: m.EventDetail })));
const RoundPlayback = lazy(() => import('./components/RoundPlayback').then(m => ({ default: m.RoundPlayback })));
const PovWatchlist = lazy(() => import('./components/PovWatchlist').then(m => ({ default: m.PovWatchlist })));
const PracticeNotebook = lazy(() => import('./components/PracticeNotebook').then(m => ({ default: m.PracticeNotebook })));
const PracticeCues = lazy(() => import('./components/PracticeCues').then(m => ({ default: m.PracticeCues })));

const EMPTY_EVENTS: DecodeEvent[] = [];
const EMPTY_PERSONAL: PersonalEvent[] = [];
const EMPTY_INSIGHTS: Insight[] = [];
const eventElapsed = (event: NativeEvent | null) => event && (event.type !== 'kill' && event.type !== 'death' || isTrustedEliminationTime(event))
  ? event.t : null;
type DecodedRound = DecodeResponse['rounds'][number];
const roundNumberAt = (round: DecodedRound, index: number) => typeof round.number === 'number' ? round.number : index + 1;
const routeScope = (decode: DecodeResponse, index: number, player: string | null) => {
  const round = decode.rounds[index];
  return JSON.stringify([decode.id, roundNumberAt(round, index), player, decode.files,
    decode.rounds.map(item => item.fileRevision), index]);
};
const defaultEventIndex = (round: DecodedRound, player: string | null) => {
  const events = round.events ?? EMPTY_EVENTS;
  if (!events.length) return null;
  const index = player ? events.findIndex(event => isInvolved(event, player)) : -1;
  return index >= 0 ? index : 0;
};

const REVIEW_WORKSPACES = [
  ['Replay', 'Replay', 'Watch the round on the single native 2D map.'],
  ['3D & Aim', '3D & Aim', 'Replay an indexed encounter and inspect recorded heading and pitch.'],
  ['Team Recap', '3D Team Recap', 'Watch both teams’ eliminations, seek the full round, or download a highlight reel.'],
  ['Custom Inspect', 'Custom 3D', 'Inspect a saved Custom round by raw tick and annotate wall or hatch landmarks.'],
  ['Team', 'Team analysis', 'Compare first picks, trades and results against the opponents.'],
  ['Notes & evidence', 'Practice notes', 'Revisit saved moments and turn findings into practice.'],
] as const;
type ReviewMode = typeof REVIEW_WORKSPACES[number][0];

// parseReviewLink normalizes the legacy `coaching` and `deterministic` slugs to
// `replay` (the Coaching workspace now lives in Replay's side rail); the
// entries stay only to keep these maps total over the link types.
const WORKSPACE_BY_SLUG: Record<ReviewWorkspace, ReviewMode> = {
  replay: 'Replay', deterministic: 'Replay', recap: 'Team Recap', custom: 'Custom Inspect',
  coaching: 'Replay', team: 'Team', notes: 'Notes & evidence', aim: '3D & Aim',
};
const SLUG_BY_WORKSPACE: Record<ReviewMode, ReviewWorkspace> = {
  Replay: 'replay', '3D & Aim': 'aim', 'Team Recap': 'recap',
  'Custom Inspect': 'custom', Team: 'team', 'Notes & evidence': 'notes',
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function App() {
  const hash = useHash();
  const appMode: AppMode = isAimHash(hash) ? 'Aim' : isSetupsHash(hash) ? 'Setups' : isLiveHash(hash) ? 'Live' : 'Review';
  const decodeRoute = hash === '#decode';
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [inventoryForHash, setInventoryForHash] = useState<string | null>(null);
  const [historyTraversal, setHistoryTraversal] = useState(0);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [appStatusError, setAppStatusError] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [updatePollFailures, setUpdatePollFailures] = useState(0);
  const [updateCheckBusy, setUpdateCheckBusy] = useState(false);
  const [updateCheckNote, setUpdateCheckNote] = useState<string | null>(null);
  const updateNoteTimer = useRef<number | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [stopped, setStopped] = useState(false);

  const [decode, setDecode] = useState<DecodeResponse | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [queueStatus, setQueueStatus] = useState<DecodeQueueStatus | null>(null);
  const queueStatusRef = useRef<DecodeQueueStatus | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueOffline, setQueueOffline] = useState<string | null>(null);
  const [queueStarting, setQueueStarting] = useState(false);
  const inventoryRefreshTimer = useRef<number | null>(null);
  const inventoryRefreshToken = useRef(0);

  const [player, setPlayer] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const [roundIndex, setRoundIndex] = useState(0);
  const [timelineRevision, setTimelineRevision] = useState(0);
  const [reviewMode, setReviewMode] = useState<ReviewMode>('Replay');
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const [aimEncounter, setAimEncounter] = useState<number | 'invalid' | null>(null);
  const [routeSeek, setRouteSeek] = useState<{ round: DecodedRound; t: number } | null>(null);
  const [playbackRevision, setPlaybackRevision] = useState(0);
  const [override, setOverride] = useState<EventDetailOverride | null>(null);

  const [encounter, setEncounter] = useState<EncounterResponse | null>(null);
  const [encounterLoading, setEncounterLoading] = useState(false);
  const [encounterError, setEncounterError] = useState<string | null>(null);

  const [native, setNative] = useState<NativePayload | null>(null);
  const [nativeLoading, setNativeLoading] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  /** HTTP status of the native failure; 422 is the intentional unsupported-clock case. */
  const [nativeErrorStatus, setNativeErrorStatus] = useState<number | null>(null);
  const [coachingResult, setCoachingResult] = useState<{ decode: DecodeResponse; native: NativePayload; player: string; data?: CoachingResponse; error?: string; stale?: boolean } | null>(null);
  const [coachingRetry, setCoachingRetry] = useState(0);
  // The last coaching result loaded for any player. Its per-round positions do
  // not depend on the player, so the heatmap keeps drawing from it while
  // another player's coaching loads.
  const [heatCoaching, setHeatCoaching] = useState<{ decode: DecodeResponse; native: NativePayload; data: CoachingResponse } | null>(null);
  const [cursor, setCursor] = useState<{ round: DecodeResponse['rounds'][number]; t: number } | null>(null);
  const [nativePlaying, setNativePlaying] = useState(false);
  const approachEnd = useRef<number | null>(null);
  const setupComparisonActive = useRef(false);
  const [manualSeek, setManualSeek] = useState(0);
  const [setupSeed, setSetupSeed] = useState<{ round: NativeRound; pair: Setup; at: number } | null>(null);
  const [setupReturn, setSetupReturn] = useState<{
    entry: string; recapEntry: string; player: string | null;
    matchId: string; round: DecodedRound; eventIndex: number | null; time: number; floor: string | null;
    view: { k: number; dx: number; dy: number }; fit: 'floor' | 'all';
  } | null>(null);
  const [setupViewSeed, setSetupViewSeed] = useState<{
    key: string; round: DecodedRound; view: { k: number; dx: number; dy: number }; fit: 'floor' | 'all';
  } | null>(null);
  const [setupCueSeed, setSetupCueSeed] = useState<{
    key: string; entry: string; player: string | null; matchId: string; round: number; revision: string;
    eventIndex: number | null; eventT: number; candidate: SetupCueCandidate | null;
  } | null>(null);
  const [openedDisclosures, setOpenedDisclosures] = useState<ReadonlySet<string>>(() => new Set());
  const detailsMounted = (key: string) => openedDisclosures.has(key);
  const onDisclosureToggle = (key: string) => (event: SyntheticEvent<HTMLDetailsElement>) => {
    if (!event.currentTarget.open) return;
    setOpenedDisclosures(previous => previous.has(key) ? previous : new Set(previous).add(key));
  };
  const [nativeSpeed, setNativeSpeed] = useState(1);
  const [floor, setFloor] = useState<string | null>(FOLLOW_FLOOR);
  const [pendingRound, setPendingRound] = useState<number | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(() => railCollapsedFrom(
    typeof window === 'undefined' ? null : window.localStorage,
    typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches,
  ));
  const [aimRailHost, setAimRailHost] = useState<HTMLDivElement | null>(null);
  const [locatedEvent, setLocatedEvent] = useState<NativeEvent | null>(null);
  const [nativeFocus, setNativeFocus] = useState<string | null>(null);
  const [heatmapSettings, setHeatmapSettings] = useState<HeatmapSettings>(DEFAULT_HEATMAP);
  const [linkedTick, setLinkedTick] = useState<{ round: DecodeResponse['rounds'][number]; tick: number } | null>(null);
  const resumeMoments = useRef(new WeakMap<DecodedRound, ReviewMoment>());
  const [recapSeed, setRecapSeed] = useState<{ round: DecodeResponse['rounds'][number]; eventIndex: number } | null>(null);
  const [recapSeek, setRecapSeek] = useState<{ round: DecodeResponse['rounds'][number]; t: number; revision: number } | null>(null);
  const [plantReveal, setPlantReveal] = useState<{ round: NativeRound } | null>(null);

  const [nativeHighlight, setNativeHighlight] = useState<string[]>([]);
  const [selectedFinding, setSelectedFinding] = useState<string | null>(null);

  const notebook = usePracticeNotes();
  const cueStore = usePracticeCues();

  const decodeSeq = useRef(0);
  const inventorySeq = useRef(0);
  const matchesLoadSeq = useRef(0);
  const openedReviewLink = useRef<string | null>(null);
  /** Set when an externally opened link names a Coaching tab; consumed once, when the section is first shown. */
  const coachArrival = useRef(false);
  const [reviewHistory] = useState(() => createReviewHistory(window));
  useEffect(() => {
    const onPopState = () => {
      const currentHash = window.location.hash;
      if (openedReviewLink.current !== currentHash || !reviewHistory.movedWithinHash(currentHash)) return;
      openedReviewLink.current = null;
      setInventoryForHash(null);
      setNativePlaying(false);
      setHistoryTraversal(value => value + 1);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [reviewHistory]);
  const fileSelectionMatch = useRef<MatchSummary | null>(null);
  const reviewSeq = useRef(0);
  const encounterSeq = useRef(0);
  const nativeSeq = useRef(0);
  const blueprintReference = useRef<HTMLDetailsElement>(null);
  const pendingNativeJump = useRef<{ round: number; players: string[]; floor: string | null; event?: NativeEvent | null } | null>(null);

  const loadMatches = useCallback(async (options?: { silent?: boolean; onError?: () => void }) => {
    const silent = options?.silent === true;
    const sequence = ++inventorySeq.current;
    const loadSequence = silent ? null : ++matchesLoadSeq.current;
    if (!silent) {
      setMatchesLoading(true);
      setMatchesError(null);
    }
    try {
      const data = await listMatches();
      // A silent refresh owns the newer UI state, but the picker can still
      // use its successful response for the requested readiness check.
      if (sequence !== inventorySeq.current) return loadSequence === matchesLoadSeq.current ? data.matches : null;
      setMatches(data.matches);
      setMatchesError(null);
      setSelectedMatchId((previous) => {
        if (previous && data.matches.some((match) => match.id === previous)) return previous;
        return groupMatches(data.matches)[0]?.[1][0]?.id ?? null;
      });
      return data.matches;
    } catch (error) {
      if (sequence === inventorySeq.current) {
        if (!silent) setMatchesError(errorMessage(error));
        options?.onError?.();
      }
      return null;
    } finally {
      if (loadSequence !== null && loadSequence === matchesLoadSeq.current) setMatchesLoading(false);
    }
  }, []);

  const refreshInventorySilently = useCallback(() => {
    const token = ++inventoryRefreshToken.current;
    if (inventoryRefreshTimer.current !== null) {
      window.clearTimeout(inventoryRefreshTimer.current);
      inventoryRefreshTimer.current = null;
    }
    let failures = 0;
    const attempt = () => {
      let failed = false;
      void loadMatches({ silent: true, onError: () => { failed = true; } }).then((result) => {
        if (token !== inventoryRefreshToken.current) return;
        // A newer inventory request owns the result; only a real failure retries.
        if (result !== null || !failed) return;
        failures += 1;
        inventoryRefreshTimer.current = window.setTimeout(() => {
          inventoryRefreshTimer.current = null;
          if (token === inventoryRefreshToken.current) attempt();
        }, nextInventoryRefreshDelay(failures));
      });
    };
    attempt();
  }, [loadMatches]);

  useEffect(() => () => {
    inventoryRefreshToken.current += 1;
    if (inventoryRefreshTimer.current !== null) {
      window.clearTimeout(inventoryRefreshTimer.current);
      inventoryRefreshTimer.current = null;
    }
  }, []);

  const applyQueueStatus = useCallback((next: DecodeQueueStatus) => {
    const previous = queueStatusRef.current;
    queueStatusRef.current = next;
    setQueueStatus(next);
    setQueueOffline(null);
    if (shouldRefreshInventory(previous, next)) refreshInventorySilently();
  }, [refreshInventorySilently]);

  const queueActive = queueIsActive(queueStatus);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let failures = 0;
    const tick = async () => {
      try {
        const next = await fetchDecodeQueue();
        if (!active) return;
        failures = 0;
        applyQueueStatus(next);
        const delay = nextQueuePollDelay(queueIsActive(next), 0);
        if (delay !== null) timer = window.setTimeout(() => void tick(), delay);
      } catch {
        if (!active) return;
        failures += 1;
        setQueueOffline('Connection lost. Retrying decode status…');
        const delay = nextQueuePollDelay(queueActive || failures > 0, failures);
        if (delay !== null) timer = window.setTimeout(() => void tick(), delay);
      }
    };
    void tick();
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [queueActive, applyQueueStatus]);

  const reconcileQueueStart = useCallback(async (
    request: { all: true } | { matches: string[] },
    error: unknown,
  ) => {
    if (isUncertainEnqueueError(error)) {
      try {
        // The POST may already have started work. Read server truth instead of
        // replaying the mutation, which could duplicate a request.
        const next = await fetchDecodeQueue();
        const reflected = enqueueReflected(queueStatusRef.current, next, request);
        applyQueueStatus(next);
        if (reflected) {
          setQueueError(null);
          return;
        }
      } catch {
        // Keep the original enqueue error when the status probe also fails.
      }
    }
    setQueueError(errorMessage(error));
  }, [applyQueueStatus]);

  const handleDecodeAllMaps = useCallback(async () => {
    setQueueStarting(true);
    setQueueError(null);
    const request = { all: true } as const;
    try {
      applyQueueStatus(await startDecodeQueue(request));
    } catch (error) {
      await reconcileQueueStart(request, error);
    } finally {
      setQueueStarting(false);
    }
  }, [applyQueueStatus, reconcileQueueStart]);

  const handleQueueMatch = useCallback(async (matchId: string) => {
    setQueueStarting(true);
    setQueueError(null);
    const request = { matches: [matchId] };
    try {
      applyQueueStatus(await startDecodeQueue(request));
    } catch (error) {
      await reconcileQueueStart(request, error);
    } finally {
      setQueueStarting(false);
    }
  }, [applyQueueStatus, reconcileQueueStart]);

  useEffect(() => {
    let active = true;
    let timer: number;
    const connect = () => fetchAppStatus()
      .then((status) => {
        if (!active) return;
        setAppStatus(status);
        setAppStatusError(null);
      })
      .catch((error) => {
        if (!active) return;
        setAppStatusError(errorMessage(error));
        timer = window.setTimeout(connect, 5000);
      });
    void connect();
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    let active = true;
    if (updateStatus || stopped) return;
    let failures = 0;
    let timer: number;
    const discover = () => fetchUpdateStatus()
      .then((status) => { if (active) setUpdateStatus(current => current ?? status); })
      .catch((error) => {
        const delay = discoveryRetryDelay(error, failures++);
        if (active && delay !== null) timer = window.setTimeout(discover, delay);
      });
    void discover();
    return () => { active = false; window.clearTimeout(timer); };
  }, [updateStatus, stopped]);

  useEffect(() => {
    if (!updateStatus) return;
    if (!isInstalling(updateStatus.state) && !shouldPollUpdate(updateStatus)) return;
    // Poll quickly during download/verify, and also while the startup check is
    // still idle/checking so a completed check can reveal the banner. A failed
    // poll backs off while the service restarts.
    let active = true;
    const delay = Math.min(15000, (isInstalling(updateStatus.state) ? 1000 : 2000) * (1 + updatePollFailures));
    const timer = window.setTimeout(() => {
      fetchUpdateStatus()
        .then((next) => {
          if (!active) return;
          if (isInstalling(updateStatus.state) && next.currentVersion !== updateStatus.currentVersion) {
            window.location.reload();
            return;
          }
          setUpdatePollFailures(0);
          setUpdateStatus(next);
        })
        .catch(() => {
          // The service may be restarting; the notice also polls health.
          if (active) setUpdatePollFailures((count) => count + 1);
        });
    }, delay);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [updateStatus, updatePollFailures]);

  const showUpdateNote = useCallback((message: string | null) => {
    setUpdateCheckNote(message);
    if (updateNoteTimer.current !== null) window.clearTimeout(updateNoteTimer.current);
    if (message) {
      updateNoteTimer.current = window.setTimeout(() => setUpdateCheckNote(null), 6000);
    }
  }, []);

  const handleCheckForUpdates = useCallback(async () => {
    setUpdateCheckBusy(true);
    try {
      const next = await checkForUpdates();
      setUpdateStatus(next);
      showUpdateNote(checkMessage(next));
    } catch (error) {
      showUpdateNote(errorMessage(error));
    } finally {
      setUpdateCheckBusy(false);
    }
  }, [showUpdateNote]);

  const handleInstallUpdate = useCallback(async () => {
    try {
      const next = await installUpdate();
      setUpdateStatus(next);
      showUpdateNote(null);
    } catch (error) {
      setUpdateStatus((previous) => previous
        ? { ...previous, state: 'error', error: errorMessage(error) }
        : previous);
    }
  }, [showUpdateNote]);

  const handleUpdateRetry = useCallback(() => {
    // Retry what can actually succeed: the server says whether the cached
    // release is still installable; otherwise run the check again.
    if (updateRetryAction(updateStatus) === 'install') void handleInstallUpdate();
    else void handleCheckForUpdates();
  }, [updateStatus, handleInstallUpdate, handleCheckForUpdates]);

  const handleRootChanged = useCallback((next: AppStatus) => {
    setAppStatus(next);
    setFolderOpen(false);
    window.location.reload();
  }, []);

  const handleQuit = useCallback(async () => {
    if (!window.confirm('Quit Siege Replay Lab? The local service will stop.')) return;
    try {
      await shutdownApp();
    } catch {
      // The service may already be stopping; the tab is done either way.
    }
    setStopped(true);
  }, []);

  useEffect(() => {
    if (appMode !== 'Review') return;
    if (openedReviewLink.current === hash) return;
    if (!appStatus && !appStatusError) return;
    if (appStatus && !appStatus.replayRootOk) return;
    let active = true;
    void loadMatches().then(() => { if (active) setInventoryForHash(hash); });
    return () => { active = false; setInventoryForHash(null); };
  }, [appMode, hash, historyTraversal, loadMatches, appStatus?.replayRootOk, appStatusError]);

  const selectedMatch = useMemo(
    () => matches?.find((match) => match.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  );

  useEffect(() => {
    const last = fileSelectionMatch.current;
    fileSelectionMatch.current = selectedMatch;
    setSelectedFiles(previous => nextFileSelection(previous, last, selectedMatch));
  }, [selectedMatch]);

  const resetDecodedState = useCallback(() => {
    decodeSeq.current += 1;
    reviewSeq.current += 1;
    encounterSeq.current += 1;
    setDecode(null);
    setDecodeError(null);
    setDecoding(false);
    setPlayer(null);
    setReview(null);
    setReviewError(null);
    setReviewLoading(false);
    setRoundIndex(0);
    setSelectedEvent(null);
    setAimEncounter(null);
    setRouteSeek(null);
    setOverride(null);
    setEncounter(null);
    setEncounterLoading(false);
    setEncounterError(null);
    nativeSeq.current += 1;
    setNative(null);
    setNativeLoading(false);
    setNativeError(null);
    setNativeErrorStatus(null);
    setCoachingResult(null);
    setCursor(null);
    setNativePlaying(false);
    setFloor(null);
    setFloor(FOLLOW_FLOOR);
    setPendingRound(null);
    setNativeFocus(null);
    setNativeHighlight([]);
    setSelectedFinding(null);
    setLinkedTick(null);
    setRecapSeed(null);
    setSetupViewSeed(null);
    pendingNativeJump.current = null;
  }, []);

  useEffect(() => {
    resetDecodedState();
  }, [selectedMatchId, resetDecodedState]);

  useEffect(() => {
    encounterSeq.current += 1;
    setEncounter(null);
    setEncounterError(null);
    setEncounterLoading(false);
  }, [roundIndex, selectedMatchId]);

  const loadReview = useCallback(async (decoded: DecodeResponse, name: string) => {
    const sequence = reviewSeq.current + 1;
    reviewSeq.current = sequence;
    setReviewLoading(true);
    setReviewError(null);
    setReview(null);
    setOverride(null);
    try {
      const data = await reviewMatch(decoded.id, name, decoded.files);
      if (sequence !== reviewSeq.current) return;
      if (!matchesDecodeSnapshot(decoded, data.fileRevisions)) throw new Error('The service is no longer reviewing this exact decode. Reopen the selected replay files.');
      setReview(data);
    } catch (error) {
      if (sequence !== reviewSeq.current) return;
      setReviewError(errorMessage(error));
    } finally {
      if (sequence === reviewSeq.current) setReviewLoading(false);
    }
  }, []);

  const loadNative = useCallback(async (decoded: DecodeResponse) => {
    const sequence = nativeSeq.current + 1;
    nativeSeq.current = sequence;
    setNative(null);
    setNativeLoading(true);
    setNativeError(null);
    setNativeErrorStatus(null);
    try {
      const data = await fetchNative(decoded.id, undefined, decoded.files);
      if (sequence !== nativeSeq.current) return;
      if (!matchesDecodeSnapshot(decoded, data.fileRevisions)) throw new Error('The service is no longer reviewing this exact decode. Reopen the selected replay files.');
      setNative(data);
      setNativeFocus((previous) => previous ?? data.match.recordingPlayer ?? data.players[0]?.name ?? null);
    } catch (error) {
      if (sequence !== nativeSeq.current) return;
      setNativeError(errorMessage(error));
      setNativeErrorStatus(error instanceof ApiError ? error.status : null);
    } finally {
      if (sequence === nativeSeq.current) setNativeLoading(false);
    }
  }, []);

  // A 409 means the service no longer holds a decode for exactly these files, so
  // asking for the same scope again would fail the same way: decode them again.
  const redecodeScope = () => {
    if (!decode) return;
    const link = parseReviewLink(window.location.hash);
    void (link?.matchId === decode.id ? handleDecode(link) : handleDecode());
  };
  const retryRoundData = () => {
    if (!decode) return;
    if (nativeErrorStatus === 409) redecodeScope();
    else void loadNative(decode);
  };
  const currentCoaching = coachingResult && coachingResult.decode === decode && coachingResult.player === player && coachingResult.native === native
    ? coachingResult : null;
  const coaching = currentCoaching?.data;
  useEffect(() => {
    if (!decode || !native || selectedMatch?.id !== decode.id || !player) return;
    let active = true;
    const key = { decode, native, player };
    setCoachingResult(null);
    fetchCoaching(decode.id, player, undefined, decode.files)
      .then((data) => {
        if (!active) return;
        if (!matchesDecodeSnapshot(decode, data.fileRevisions)) throw new Error('The service is no longer reviewing this exact decode. Reopen the selected replay files.');
        setCoachingResult({ ...key, data });
        setHeatCoaching({ decode, native, data });
      })
      .catch((error) => { if (active) setCoachingResult({ ...key, error: errorMessage(error), stale: error instanceof ApiError && error.status === 409 }); });
    return () => { active = false; };
  }, [decode, native, selectedMatch?.id, player, coachingRetry]);

  const handleDecode = useCallback(async (target?: ReviewLink, currentOnly = false) => {
    if (!selectedMatch) return;
    const files = target ? reviewLinkFiles(target, decode?.id === target.matchId
      ? decode.files ?? selectedMatch.files : selectedMatch.files) : [...selectedFiles];
    if (!files.length && !target) return;
    resetDecodedState();
    const sequence = decodeSeq.current;
    const requestHash = window.location.hash;
    setDecoding(true);
    let ok = false;
    try {
      if (target?.invalidScope) throw new Error('This link does not name a valid replay file scope or revision.');
      const data = await decodeMatch(selectedMatch.id, files, target?.revision,
        { revisionFile: target?.revisionFile, currentOnly });
      if (sequence !== decodeSeq.current || requestHash !== window.location.hash) return;
      const decodedFiles = data.files ?? files;
      const readyFiles = data.readyFiles ?? decodedFiles;
      // Keep the service's verified full-snapshot readiness separate from the
      // narrow active scope this decode response covers, so a narrow open does
      // not make the gallery card look pending.
      setMatches(previous => previous?.map(match => match.id === selectedMatch.id ? {
        ...match,
        decodedFiles: readyFiles,
        changedFiles: data.changedFiles ?? [],
        reviewRounds: readyFiles.length,
        // The same title the server lists after its next scan.
        mapName: knownMapName(data.map) ?? (data.map?.trim() || match.mapName),
      } : match) ?? previous);
      const index = decodedReviewIndex(data, decodedFiles, target);
      if (index < 0) {
        throw new Error(`Round ${target?.round ?? ''} is not uniquely available in the requested replay scope.`);
      }
      const linkedRound = data.rounds[index];
      const linkedNumber = typeof linkedRound.number === 'number' ? linkedRound.number : index + 1;
      setDecode(data);
      setSelectedFiles(new Set(decodedFiles));
      setRoundIndex(index);
      setOverride(null);
      setReview(null);
      setReviewError(null);
      const preferred = target?.player && data.players.includes(target.player) ? target.player :
        data.recordingPlayer && data.players.includes(data.recordingPlayer)
          ? data.recordingPlayer
          : (data.players[0] ?? null);
      setPlayer(preferred);
      const eventIndex = target?.eventIndex == null ? defaultEventIndex(linkedRound, preferred)
        : (linkedRound.events ?? []).findIndex(event => event.event_index === target.eventIndex);
      setSelectedEvent(!target?.noEvent && eventIndex !== null && eventIndex >= 0 ? eventIndex : null);
      setNativeFocus(preferred);
      if (preferred) void loadReview(data, preferred);
      void loadNative(data);
      if (target) {
        if (target.workspace) setReviewMode(WORKSPACE_BY_SLUG[target.workspace]);
        else if (target.recap) setReviewMode('Team Recap');
        else if (target.mapView === 'aim') setReviewMode('3D & Aim');
        setFloor(resolveLinkFloor(target, data.map ?? selectedMatch?.mapName) ?? FOLLOW_FLOOR);
        const restored = reviewHistory.restore(requestHash, routeScope(data, index, preferred));
        const tick = restored ? restored.tick : target.tick;
        const elapsed = restored ? restored.t : target.t;
        if (tick !== null && linkedRound.inspectionRevision) setLinkedTick({ round: linkedRound, tick });
        if (elapsed !== null) setRouteSeek({ round: linkedRound, t: elapsed });
        if ((!restored || restored.t === target.t) && target.eventIndex !== null && target.recap) {
          setRecapSeed({ round: linkedRound, eventIndex: target.eventIndex });
        }
        setAimEncounter(target.invalidEncounter || (target.encounter !== null && preferred !== target.player) ? 'invalid' : target.encounter);
      }
      if (!target && (window.location.hash === '#decode' || !window.location.hash)) {
        const nextHash = reviewHref({
          matchId: selectedMatch.id,
          round: linkedNumber,
          player: preferred,
          ...reviewFileScope(decodedFiles, index, linkedRound.fileRevision),
          workspace: SLUG_BY_WORKSPACE[reviewMode],
          coach: parseReviewLink(window.location.hash)?.coach ?? null,
          floor: floor ?? FOLLOW_FLOOR,
        });
        // Mark the route we just generated. Otherwise the hash effect below
        // treats it as an external deep link and decodes the whole match again.
        openedReviewLink.current = nextHash;
        window.location.hash = nextHash;
      }
      ok = true;
    } catch (error) {
      if (sequence !== decodeSeq.current) return;
      setDecodeError(errorMessage(error));
      if (currentOnly) void loadMatches();
    } finally {
      if (sequence === decodeSeq.current) setDecoding(false);
    }
    return ok;
  }, [decode, floor, loadMatches, loadNative, loadReview, resetDecodedState, reviewHistory, reviewMode, selectedFiles, selectedMatch]);
  // The route effect must not re-run just because a view switch produced a new
  // callback identity; that race decoded an already-open link again.
  const handleDecodeRef = useRef(handleDecode);
  handleDecodeRef.current = handleDecode;

  /**
   * Move within the already-decoded round without dropping the selected file
   * scope. The generated hash is marked opened first so the route effect does
   * not treat it as an external deep link and re-decode every file.
   */
  function reviewScopeHref(partial?: {
    workspace?: ReviewMode; roundIndex?: number;
    eventIndex?: number | null; t?: number | null; player?: string | null; tick?: number | null;
    encounter?: number | null; coach?: ReviewLink['coach']; floor?: string | null;
  }): string | null {
    if (!decode) return null;
    const rounds = decode.rounds;
    const nextIndex = partial?.roundIndex ?? roundIndex;
    const entry = rounds[nextIndex];
    if (!entry) return null;
    const number = roundNumberAt(entry, nextIndex);
    const nextWorkspace = partial?.workspace ?? reviewMode;
    const nextCoach = partial?.coach !== undefined ? partial.coach
      : parseReviewLink(window.location.hash)?.coach ?? null;
    const sameRound = nextIndex === roundIndex;
    const nextPlayer = partial?.player !== undefined ? partial.player : player;
    const samePerspective = sameRound && nextPlayer === player;
    // A round or player change resets the floor to Follow, so the link must not keep the old floor.
    const nextFloor = partial?.floor !== undefined ? partial.floor : samePerspective ? floor : null;
    const defaultEvent = defaultEventIndex(entry, nextPlayer);
    const moments = resumeMoments.current.get(entry);
    const eventIndex = partial?.eventIndex !== undefined ? partial.eventIndex
      : nextWorkspace === 'Team Recap' ? (recapSeed?.round === entry ? recapSeed.eventIndex : null)
        : samePerspective ? selectedSourceIndex : defaultEvent === null ? null : entry.events?.[defaultEvent]?.event_index;
    return reviewHref({
      matchId: decode.id,
      round: number,
      player: nextPlayer,
      ...reviewFileScope(decode.files, nextIndex, entry.fileRevision),
      workspace: SLUG_BY_WORKSPACE[nextWorkspace],
      coach: nextCoach,
      floor: nextFloor,
      eventIndex,
      noEvent: nextWorkspace !== 'Team Recap' && eventIndex === null,
      t: partial?.t !== undefined ? partial.t : moments?.t ?? (sameRound ? reviewCursor : null),
      tick: entry.inspectionRevision ? partial?.tick ?? moments?.tick ?? (linkedTick?.round === entry ? linkedTick.tick : null) : null,
      encounter: partial?.encounter !== undefined ? partial.encounter
        : samePerspective && typeof aimEncounter === 'number' ? aimEncounter : null,
      invalidEncounter: partial?.encounter === undefined && samePerspective && aimEncounter === 'invalid',
    });
  }

  const navigateReview = (partial?: Parameters<typeof reviewScopeHref>[0]): string | null => {
    if (partial && (openedReviewLink.current !== window.location.hash || !parseReviewLink(window.location.hash))) return null;
    const href = reviewScopeHref(partial);
    if (!href) return null;
    reviewHistory.checkpoint();
    setNativePlaying(false);
    if (window.location.hash === href) {
      if (partial?.t !== undefined) {
        const nextTime = boundedCursor(partial.t, nativeRound ? nativeDuration : null);
        if (decodeRound && nextTime !== null) {
          setNativeTime(nextTime);
          setPlaybackRevision(previous => previous + 1);
        }
      }
      return reviewHistory.entryId(href) ?? reviewHistory.touch(href);
    }
    if (partial && ((partial.roundIndex ?? roundIndex) !== roundIndex || (partial.player ?? player) !== player)) {
      setNativeHighlight([]);
      setSelectedFinding(null);
      setLocatedEvent(null);
      setFloor(null);
    }
    const link = parseReviewLink(href);
    try { window.history.pushState(null, '', href); } catch {
      window.location.hash = href;
      return reviewHistory.touch(href);
    }
    if (link && decode) applyReviewRoute(link, decode, partial?.roundIndex ?? roundIndex, href, partial ?? {});
    const entry = reviewHistory.touch(href);
    // Keep the selected surface mounted during this same-document transition.
    // The native hashchange still handles links and browser traversal.
    window.dispatchEvent(new Event('hashchange'));
    return entry;
  };

  // Focusing a player on the map follows that player, so the header and the
  // URL must drop any explicit floor together.
  const handleFocusOnMap = (name: string) => {
    setNativeFocus(name);
    setLocatedEvent(null);
    setFloor(null);
    setNativeHighlight([name]);
    if (decode && parseReviewLink(window.location.hash)) {
      replaceReviewHref(reviewScopeHref({ floor: null }));
    }
  };

  /**
   * Replace the current review URL without adding a browser entry. The address
   * bar, the React hash state and the opened-link marker must move together:
   * otherwise navigateReview and recordMoment still compare against the old
   * hash and silently do nothing.
   */
  function replaceReviewHref(href: string | null) {
    if (!href || href === window.location.hash) return;
    try {
      window.history.replaceState(window.history.state, '', href);
      reviewHistory.retarget(href) ?? reviewHistory.touch(href);
      openedReviewLink.current = href;
      window.dispatchEvent(new Event('hashchange'));
    } catch {
      // The address bar refused the new URL; keep the current route and state.
    }
  }

  function applyReviewRoute(link: ReviewLink, data: DecodeResponse, index: number, incomingHash: string,
    partial?: Parameters<typeof reviewScopeHref>[0]) {
    const round = data.rounds[index];
    const context = isReviewContextLink(link);
    const nextPlayer = link.player && data.players.includes(link.player) ? link.player : player;
    const changedPlayer = nextPlayer !== player;
    const changedRound = index !== roundIndex;
    const workspace = link.workspace ? WORKSPACE_BY_SLUG[link.workspace]
      : link.recap ? 'Team Recap'
        : link.mapView === 'aim' ? '3D & Aim'
          : context ? reviewMode : 'Replay';
    const restored = partial ? null : reviewHistory.restore(incomingHash, routeScope(data, index, nextPlayer));
    const elapsed = restored ? restored.t : link.t;
    const tick = restored ? restored.tick : link.tick;

    setNativePlaying(false);
    if (!partial) {
      setNativeHighlight([]);
      setSelectedFinding(null);
      setLocatedEvent(null);
      setFloor(null);
    }
    if (changedPlayer) {
      setPlayer(nextPlayer);
      setNativeFocus(nextPlayer);
      if (nextPlayer) void loadReview(data, nextPlayer);
    }
    setReviewMode(workspace);
    if (!partial) setFloor(resolveLinkFloor(link, data.map ?? selectedMatch?.mapName) ?? FOLLOW_FLOOR);
    else if (partial.floor !== undefined) setFloor(partial.floor ?? FOLLOW_FLOOR);
    setRoundIndex(index);
    if (!context || changedPlayer) {
      const position = link.eventIndex === null ? defaultEventIndex(round, nextPlayer)
        : (round.events ?? []).findIndex(event => event.event_index === link.eventIndex);
      setSelectedEvent(link.noEvent || position === -1 ? null : position);
      setOverride(null);
      setAimEncounter(link.invalidEncounter || (link.encounter !== null && link.player !== nextPlayer) ? 'invalid' : link.encounter);
      setRecapSeed((!restored || restored.t === link.t) && link.recap && link.eventIndex !== null ? { round, eventIndex: link.eventIndex } : null);
    }
    if (!context || restored) {
      setRouteSeek(elapsed === null ? null : { round, t: elapsed });
      setCursor(null);
      setLinkedTick(tick !== null && round.inspectionRevision ? { round, tick } : null);
    }
    if (!partial || changedRound || changedPlayer || workspace !== reviewMode || partial.t !== undefined || partial.eventIndex !== undefined) setPlaybackRevision(previous => previous + 1);
    openedReviewLink.current = incomingHash;
  }
  const applyReviewRouteRef = useRef(applyReviewRoute);
  applyReviewRouteRef.current = applyReviewRoute;

  const openSelectedReview = async () => {
    if (!selectedMatch || !reviewScope(selectedMatch, selectedFiles).ready) return;
    const requestHash = window.location.hash;
    const sequence = decodeSeq.current;
    const fresh = (await loadMatches())?.find(match => match.id === selectedMatch.id);
    if (requestHash !== window.location.hash || sequence !== decodeSeq.current) return;
    if (!fresh || !reviewScope(fresh, selectedFiles).ready) {
      setDecodeError('The selected files are no longer review ready. Review the file selection and decode it again.');
      return;
    }
    if (verifiedReviewDecode(decode, fresh, selectedFiles)) navigateReview();
    else void handleDecode(undefined, true);
  };

  useEffect(() => {
    const link = parseReviewLink(hash);
    if (!link) {
      // A generated hash can already be in the browser while React is still
      // rendering the previous Decode route. Keep its marker until hashchange.
      if (window.location.hash === hash) openedReviewLink.current = null;
      return;
    }
    if (inventoryForHash !== hash || matchesLoading || !matches || matchesError || openedReviewLink.current === hash) return;
    if (!matches.some(match => match.id === link.matchId)) {
      resetDecodedState();
      setDecodeError('The saved match is no longer available.');
      openedReviewLink.current = hash;
      return;
    }
    if (selectedMatchId !== link.matchId) { setSelectedMatchId(link.matchId); return; }
    coachArrival.current = link.coach !== null;
    if (link.coach === 'heatmap') setHeatmapSettings(previous => previous.on ? previous : { ...previous, on: true });
    if (isReviewContextLink(link) && decode && selectedMatch && verifiedReviewDecode(decode, selectedMatch, decode.files ?? [])) {
      applyReviewRouteRef.current(link, decode, roundIndex, hash);
      return;
    }
    openedReviewLink.current = hash;
    setReviewMode(link.workspace ? WORKSPACE_BY_SLUG[link.workspace]
      : link.recap ? 'Team Recap' : link.mapView === 'aim' ? '3D & Aim' : 'Replay');
    setFloor(resolveLinkFloor(link, matches?.find(match => match.id === link.matchId)?.mapName) ?? FOLLOW_FLOOR);
    void handleDecodeRef.current(link);
  }, [decode, hash, historyTraversal, inventoryForHash, matches, matchesError, matchesLoading, resetDecodedState, roundIndex, selectedMatch, selectedMatchId]);

  const handleSelectMatch = useCallback((match: MatchSummary) => {
    setSelectedMatchId(match.id);
    setSelectedFiles(new Set(match.files));
  }, []);

  const handlePickPlayer = (name: string) => { if (decode?.players.includes(name) && name !== player) navigateReview({ player: name }); };

  const reviewByNumber = useMemo(() => {
    const map = new Map<number, ReviewRound>();
    for (const round of review?.rounds ?? []) map.set(round.round, round);
    return map;
  }, [review]);

  // Pair review rounds to decoded rounds by their decoded round number, not by
  // array position: a player can be absent from some decoded rounds, and the
  // service omits those from `review.rounds`.
  const decodeRound = decode?.rounds[roundIndex];
  const currentRoundNumber = decodeRound
    ? typeof decodeRound.number === 'number'
      ? decodeRound.number
      : roundIndex + 1
    : (review?.rounds[roundIndex]?.round ?? roundIndex + 1);
  const reviewRound = decodeRound
    ? reviewByNumber.get(currentRoundNumber)
    : review?.rounds[roundIndex];
  const roundNumber = currentRoundNumber;
  const indexedRound = decodeRound && Number.isSafeInteger(decodeRound.number) && decodeRound.number > 0
    && decode?.rounds.filter((entry) => entry.number === decodeRound.number).length === 1 ? decodeRound.number : null;
  const aimRoundHref = decode ? aimHref({ view: 'match', matchId: decode.id, round: indexedRound ?? undefined, player }) : null;
  const aimTrendsHref = aimHref({ view: 'home', player });
  const defaultAimHref = aimRoundHref ?? aimTrendsHref;
  const nativeRound = useMemo(() => {
    if (indexedRound === null) return null;
    const matches = native?.rounds.filter((entry) => entry.number === indexedRound);
    return matches?.length === 1 ? matches[0] : null;
  }, [native, indexedRound]);
  // A native payload that lacks a round the decode has is stale (for example it
  // was built from a narrower scope), so ask for it once more before offering
  // the manual button in Team Recap.
  const recoveredNative = useRef('');
  useEffect(() => {
    if (reviewMode !== 'Team Recap' || !decode || !decodeRound || indexedRound === null) return;
    if (nativeLoading || nativeError || nativeRound || !native) return;
    const key = `${decode.id}:${indexedRound}`;
    if (recoveredNative.current === key) return;
    recoveredNative.current = key;
    void loadNative(decode);
  }, [decode, decodeRound, indexedRound, loadNative, native, nativeError, nativeLoading, nativeRound, reviewMode]);
  // A build that lacks only the stance candidate is noted in Activity instead.
  const buildNotice = nativeRound?.unsupportedFields?.some(field => field !== 'stance') ? unsupportedNotice(nativeRound) : null;
  const coachingRound = coaching?.rounds.find((entry) => entry.number === currentRoundNumber);
  const selectedFindingItem = coachingRound?.findings.find((entry) => entry.id === selectedFinding) ?? null;
  const cueRevisionFor = (number: number) => {
    const index = decode?.rounds.findIndex(round => round.number === number) ?? -1;
    const file = index >= 0 ? decode?.files?.[index] : undefined;
    const hashes = native?.provenance?.fileHashes as Record<string, string> | undefined;
    return file && hashes?.[file] ? `file:${hashes[file]}` : undefined;
  };
  const cueRoundRevision = cueRevisionFor(currentRoundNumber);
  const panelScope = JSON.stringify([decode?.id ?? null, currentRoundNumber, decodeRound?.fileRevision ?? null]);
  const cueContext = useMemo(() => {
    const activePlayer = coaching?.player ?? player ?? '';
    const side = coachingRound?.playerStats[activePlayer]?.side
      ?? coachingRound?.teamStats.find((team) => team.players.includes(activePlayer))?.side
      ?? null;
    return {
      matchId: selectedMatch?.id ?? decode?.id ?? '',
      matchName: selectedMatch?.name ?? decode?.name ?? '',
      file: decode?.files?.[roundIndex] ?? null,
      map: knownMapName(decode?.map) ?? decode?.map ?? null,
      player: activePlayer,
      side,
      site: decodeRound?.site ?? reviewRound?.site ?? null,
      revision: cueRoundRevision,
    };
  }, [coaching?.player, coachingRound, cueRoundRevision, decode?.files, decode?.id, decode?.map, decode?.name, decodeRound?.site, player, reviewRound?.site, roundIndex, selectedMatch?.id, selectedMatch?.name]);
  const nativeDuration = nativeRound ? roundDuration(nativeRound) : 0;
  const activeLink = parseReviewLink(hash);
  // A link opened from outside the page (the Live toolbar's "Coaching" and "Heat
  // map") that names a Coaching tab opens the rail's Coaching section and brings
  // it into view once. In-app navigation never sets `coachArrival`, so later
  // scrubbing, tab clicks or a collapsed rail are left alone.
  useEffect(() => {
    if (!coachArrival.current || reviewMode !== 'Replay' || !decode) return;
    if (railCollapsed) { setRailCollapsed(false); return; }
    const section = document.getElementById('rail-coaching');
    if (!(section instanceof HTMLDetailsElement)) return;
    coachArrival.current = false;
    section.open = true;
    section.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [decode, railCollapsed, reviewMode]);
  // The heatmap is a layer on the Replay map for the highlighted player, the
  // same subject the Heatmap tab describes.
  const heatmapSubject = nativeFocus ?? player ?? coaching?.player ?? null;
  const heatCoachingData = coaching
    ?? (heatCoaching && heatCoaching.decode === decode && heatCoaching.native === native ? heatCoaching.data : undefined);
  const heatRound = coachingRound ?? heatCoachingData?.rounds.find((entry) => entry.number === currentRoundNumber);
  const heatmapLayer = useMemo(
    () => heatRound && heatmapSubject ? buildHeatmapLayer(heatRound, heatmapSubject, heatmapSettings) : null,
    [heatRound, heatmapSubject, heatmapSettings],
  );
  const showGallery = appMode === 'Review' && !decodeRoute && (!decode || hash === '#review'
    || (activeLink !== null && (activeLink.matchId !== decode.id || openedReviewLink.current !== hash)));
  const nativeVisible = appMode === 'Review' && !decodeRoute && !showGallery && Boolean(nativeRound)
    && reviewMode === 'Replay';
  // The decoded round object identifies a particular file in one verified
  // decode. Round numbers alone recur across files, revisions and matches.
  const requestedTime = cursorForRound(routeSeek, decodeRound);
  const reviewCursor = boundedCursor(cursorForRound(cursor, decodeRound) ?? requestedTime, nativeRound ? nativeDuration : null);
  const invalidTime = requestedTime !== null && !nativeLoading && reviewCursor === null;
  const nativeTime = nativeRound ? reviewCursor ?? nativeDuration / 2 : 0;
  const nativeTimeRef = useRef(nativeTime);
  nativeTimeRef.current = nativeTime;
  const recordMoment = useCallback((round: DecodedRound, moment: Partial<ReviewMoment>) => {
    if (hash !== window.location.hash || openedReviewLink.current !== hash) return false;
    const previous = resumeMoments.current.get(round);
    resumeMoments.current.set(round, { t: null, tick: null, ...previous, ...moment });
    reviewHistory.capture(moment);
    return true;
  }, [hash, reviewHistory]);
  const setNativeTime = useCallback((value: number | ((previous: number) => number)) => {
    if (!decodeRound || !nativeRound) return;
    const next = normalizeCursor(clamp(typeof value === 'function' ? value(nativeTimeRef.current) : value, 0, nativeDuration));
    if (next === null || !recordMoment(decodeRound, { t: next })) return;
    nativeTimeRef.current = next;
    setRouteSeek(null);
    setCursor({ round: decodeRound, t: next });
    setRecapSeed(null);
  }, [decodeRound, nativeRound, nativeDuration, recordMoment]);
  const handleSetupActiveChange = useCallback((active: boolean) => {
    setupComparisonActive.current = active;
  }, []);
  const markManualSeek = useCallback(() => {
    setSetupCueSeed(null);
    if (manualSeekInterruptsPlayback(approachEnd.current !== null, setupComparisonActive.current)) {
      approachEnd.current = null;
      setNativePlaying(false);
    }
    setManualSeek(previous => previous + 1);
  }, []);
  const handleManualTime = useCallback((value: number) => {
    markManualSeek();
    setNativeTime(value);
  }, [markManualSeek, setNativeTime]);
  const handleCoachingSeek = useCallback((value: number) => {
    markManualSeek();
    setNativePlaying(false);
    setNativeTime(value);
  }, [markManualSeek, setNativeTime]);
  const handleSharedTime = useCallback((value: number | null) => {
    const time = boundedCursor(value, nativeRound ? nativeDuration : null);
    if (!decodeRound || time === null || !recordMoment(decodeRound, { t: time })) return;
    setRouteSeek(null);
    setCursor(previous => previous?.round === decodeRound && previous.t === time ? previous : { round: decodeRound, t: time });
    setRecapSeed(null);
  }, [decodeRound, nativeRound, nativeDuration, recordMoment]);
  const handleCustomTick = useCallback((tick: number) => {
    if (!decodeRound?.inspectionRevision || !recordMoment(decodeRound, { tick })) return;
    setLinkedTick(previous => previous?.round === decodeRound && previous.tick === tick ? previous : { round: decodeRound, tick });
  }, [decodeRound, recordMoment]);

  const opened = openedReviewLink.current === hash && !showGallery && activeLink?.matchId === decode?.id;
  const lastReview = useRef<ResumePoint | null>(null);
  useLayoutEffect(() => {
    const file = decode?.files?.[roundIndex];
    if (!opened || !decode || !file || !decodeRound?.fileRevision || !nativeRound || reviewMode === 'Custom Inspect' ||
        reviewCursor === null || native?.fileRevisions?.[file] !== decodeRound.fileRevision) return;
    lastReview.current = { matchId: decode.id, file, revision: decodeRound.fileRevision, round: nativeRound.number,
      t: reviewCursor, floor, floorSchema: FLOOR_SCHEMA, player,
      eventIndex: selectedEvent === null ? null : decodeRound.events?.[selectedEvent]?.event_index ?? null };
  }, [opened, decode, decodeRound, roundIndex, nativeRound, native, reviewMode, reviewCursor, floor, player, selectedEvent]);
  useLayoutEffect(() => {
    if (!opened) return;
    const save = () => {
      if (!lastReview.current) return;
      try { localStorage.setItem(RESUME_KEY, JSON.stringify(lastReview.current)); } catch { /* Optional local shortcut. */ }
      lastReview.current = null;
    };
    const timer = window.setInterval(save, 1500);
    window.addEventListener('pagehide', save);
    return () => { save(); window.clearInterval(timer); window.removeEventListener('pagehide', save); };
  }, [opened]);
  const entrySeed = useRef<ReviewMoment>({ t: null, tick: null });
  entrySeed.current = { t: requestedTime ?? reviewCursor, tick: linkedTick && linkedTick.round === decodeRound ? linkedTick.tick : null };
  useLayoutEffect(() => {
    if (!opened || !decode || !decodeRound || !decode.files?.length || decode.rounds.some(round => !round.fileRevision)) {
      reviewHistory.leave();
      return;
    }
    reviewHistory.open(hash, routeScope(decode, roundIndex, player), entrySeed.current);
  }, [opened, hash, decode, decodeRound, roundIndex, player, reviewHistory]);

  useLayoutEffect(() => {
    if (!opened || !decodeRound) return;
    // Keep the per-round workspace return separate from the browser entry.
    resumeMoments.current.set(decodeRound, { t: reviewCursor, tick: entrySeed.current.tick });
  }, [opened, hash, decodeRound, reviewCursor, linkedTick]);

  useEffect(() => {
    const save = () => reviewHistory.checkpoint();
    const timer = window.setInterval(save, 1500);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
    };
  }, [reviewHistory]);

  useEffect(() => {
    if (!nativeRound) {
      setLocatedEvent(null);
      setNativePlaying(false);
      setNativeHighlight([]);
      return;
    }
    const pending = pendingNativeJump.current;
    if (pending && pending.round === nativeRound.number) {
      pendingNativeJump.current = null;
      setNativeHighlight(pending.players);
      setFloor(pending.floor);
      setLocatedEvent(pending.event ?? null);
    } else {
      setLocatedEvent(null);
      setNativeHighlight([]);
      // Keep the floor selected by a review URL or the header. Round and
      // player changes reset it on their own navigation, so clearing it here
      // would drop a `floor=` selection as soon as the round's native payload
      // arrived.
    }
    setNativePlaying(false);
  }, [nativeRound]);

  // Only a visible round-wide transport initializes the native default. Do
  // not publish a zero/midpoint while an elapsed link or a bounded view opens.
  useEffect(() => {
    if (!nativeVisible || !decodeRound || requestedTime !== null) return;
    setCursor(previous => previous?.round === decodeRound ? previous : { round: decodeRound, t: nativeDuration / 2 });
  }, [decodeRound, nativeDuration, nativeVisible, requestedTime]);

  useEffect(() => {
    setCursor(previous => previous?.round === decodeRound ? previous : null);
    setRecapSeed(previous => previous?.round === decodeRound ? previous : null);
    setRecapSeek(previous => previous?.round === decodeRound ? previous : null);
    setLinkedTick(previous => previous?.round === decodeRound ? previous : null);
  }, [decodeRound]);
  useEffect(() => {
    setNativePlaying(false);
  }, [decodeRound, appMode, reviewMode]);
  useEffect(() => {
    if (reviewMode !== 'Team Recap') setRecapSeed(null);
  }, [reviewMode]);

  useEffect(() => {
    if (!nativeVisible) {
      setNativePlaying(false);
      return;
    }
    if (!nativePlaying || !nativeRound) { approachEnd.current = null; return; }
    let previous: number | null = null;
    let frame = 0;
    const tick = (now: number) => {
      if (previous !== null) {
        // Advance from the shared cursor, not a private copy: a timeline click
        // or ±5 s during playback keeps playing from the new time.
        const limit = approachEnd.current ?? nativeDuration;
        const time = Math.min(limit, nativeTimeRef.current + ((now - previous) * nativeSpeed) / 1000);
        setNativeTime(time);
        if (time >= limit) {
          setNativePlaying(false);
          return;
        }
      }
      previous = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // The driver owns playback once started; each animation callback updates
    // the same round cursor, and switching views cancels the driver.
  }, [nativePlaying, nativeSpeed, nativeRound, nativeDuration, nativeVisible, setNativeTime, reviewMode]);

  const playerAbsentInRound = Boolean(decodeRound && review && !reviewRound);

  const events = decodeRound?.events ?? EMPTY_EVENTS;
  const personal = reviewRound?.personal ?? EMPTY_PERSONAL;
  const insights = reviewRound?.insights ?? EMPTY_INSIGHTS;

  const { links, personalLinks } = useMemo(
    () => linkEvents(events, personal, insights),
    [events, personal, insights],
  );
  const resets = useMemo(() => findClockResets(events), [events]);

  const noteContext = useMemo(() => {
    if (!decode || !selectedMatch) return null;
    return {
      matchId: selectedMatch.id,
      matchName: selectedMatch.name,
      round: currentRoundNumber,
      player,
    };
  }, [decode, selectedMatch, currentRoundNumber, player]);

  const selectedSourceIndex =
    selectedEvent !== null ? (events[selectedEvent]?.event_index ?? null) : null;
  const selectedFeedEvent = selectedEvent === null ? undefined : events[selectedEvent];
  const selectedNativeEvent = useMemo(() => nativeRound && selectedFeedEvent
    ? nativeEventForFeed(nativeRound, selectedFeedEvent) : null, [nativeRound, selectedFeedEvent]);
  const healthForEvent = (index: number | null, name: string) => {
    const feed = index === null ? undefined : events[index];
    return nativeEventHealth(nativeRound, nativeRound && feed ? nativeEventForFeed(nativeRound, feed) : null, name);
  };
  const ammoForEvent = (index: number | null) => {
    if (!nativeRound?.ammo?.kills || index === null) return null;
    const feed = events[index];
    if (!feed) return null;
    const nativeEvent = nativeEventForFeed(nativeRound, feed);
    const feedIndex = nativeEvent?.feedIndex ?? feed.event_index ?? null;
    if (feedIndex === null) return null;
    return nativeRound.ammo.kills.find((row) => row.feedIndex === feedIndex) ?? null;
  };
  const stanceForEvent = (index: number | null, name: string) => {
    if (!nativeRound) return null;
    const feed = index === null ? undefined : events[index];
    const event = feed ? nativeEventForFeed(nativeRound, feed) : null;
    if (!event || event.t == null || !isTrustedEliminationTime(event)) return null;
    const eliminated = nativeLifeState(nativeRound, name, event.t).state === 'eliminated';
    return stanceAt(timedStance(nativeRound.stance?.[name]), event.t, eliminated ? event.t : null);
  };
  const selectedEventFloor = native && nativeRound && selectedNativeEvent
    ? nativeEventLocation(nativeRound, selectedNativeEvent, native.bounds.floors)?.floor ?? null : null;

  const handleImportEncounter = useCallback(
    async (manifest: unknown) => {
      if (!selectedMatch) return;
      const sequence = encounterSeq.current + 1;
      encounterSeq.current = sequence;
      setEncounterLoading(true);
      setEncounterError(null);
      try {
        const data = await importEncounter(selectedMatch.id, manifest);
        if (sequence !== encounterSeq.current) return;
        setEncounter(data);
        const position = events.findIndex(
          (entry) => entry.event_index === data.sourceEventIndex,
        );
      if (position >= 0) {
          selectEventRef.current(position);
        }
      } catch (error) {
        if (sequence !== encounterSeq.current) return;
        setEncounterError(errorMessage(error));
        setEncounter(null);
      } finally {
        if (sequence === encounterSeq.current) setEncounterLoading(false);
      }
    },
    [events, selectedMatch],
  );

  const clearEncounter = useCallback(() => {
    encounterSeq.current += 1;
    setEncounter(null);
    setEncounterError(null);
    setEncounterLoading(false);
  }, []);

  const encounterEventPosition = useMemo(() => {
    if (!encounter) return -1;
    return events.findIndex((entry) => entry.event_index === encounter.sourceEventIndex);
  }, [encounter, events]);
  const encounterSelected =
    encounter !== null &&
    selectedEvent !== null &&
    selectedEvent === encounterEventPosition;
  const anchorT =
    encounterSelected && encounter.event.canonical.status === 'ok'
      ? encounter.event.canonical.value
      : null;
  const [playhead, setPlayhead] = useState<number | null>(null);
  useEffect(() => { setPlayhead(null); }, [encounter, selectedEvent, currentRoundNumber]);
  const scrubT = playhead ?? anchorT;
  const windowStart = encounter?.spatial.window.start;
  const windowEnd = encounter?.spatial.window.end;
  const canScrubAnnotation = encounterSelected && windowStart !== undefined && windowEnd !== undefined && windowEnd > windowStart;

  const annotatedSpatial = useMemo<SpatialRoundData | null>(() => {
    if (!encounter) return null;
    return {
      version: 'spatial/1',
      source: 'annotated import',
      map: encounter.spatial.calibration.mapName,
      actors: encounter.spatial.tracks.map((track) => ({
        actor: track.actor,
        side: track.side ?? null,
        operator: track.operator ?? null,
        samples: track.samples.map((sample) => ({
          t: sample.t,
          x: sample.x,
          y: sample.y,
          floor: sample.floor,
          source: sample.source,
          valid: sample.valid,
          stance: sample.stance ?? null,
        })),
      })),
      notes: encounter.coverage.notes,
    };
  }, [encounter]);


  const reviewTabs = useMemo<RoundTab[]>(
    () => roundTabModel(selectedMatch, decode, review, player),
    [selectedMatch, decode, review, player],
  );
  // The header must offer the same floors as the replay stage: a registered map's
  // bands (Chalet B/1F/2F) replace the decoder's coarse z bands, which can lack a basement.
  const floorMapSlug = native ? matchMap(native).slug : null;
  const [floorMap, setFloorMap] = useState<{ slug: string; map: Map3D | null } | null>(null);
  useEffect(() => {
    if (!floorMapSlug) return;
    let active = true;
    getMap3D(floorMapSlug).then(map => { if (active) setFloorMap({ slug: floorMapSlug, map }); },
      () => { if (active) setFloorMap({ slug: floorMapSlug, map: null }); });
    return () => { active = false; };
  }, [floorMapSlug]);
  const floorBands = useMemo(() => replayFloorBands(floorMap?.slug === floorMapSlug ? floorMap?.map : null, native?.bounds.floors),
    [floorMap, floorMapSlug, native?.bounds.floors]);
  const floorBandNames = useMemo(() => floorBands.map(band => band.name), [floorBands]);
  const headerFloorChoices: FloorChoice[] = useMemo(() => floorChoiceModel(floorBandNames), [floorBandNames]);
  // The rail roster shows the same live map facts the 2D stage draws, with the
  // same floor bands and follow rules as NativeReplay.
  const rosterFloors = useMemo(() => {
    const registered = registeredReplayBands(floorMap?.slug === floorMapSlug ? floorMap?.map : null);
    return registered.length
      ? [...registered, { name: 'Outside bands', zMin: -Infinity, zMax: Infinity }]
      : native?.bounds.floors ?? [];
  }, [floorMap, floorMapSlug, native?.bounds.floors]);
  const rosterEffectiveFloor = useMemo(() => {
    if (!nativeRound) return null;
    const names = rosterFloors.map(band => band.name);
    if (floor && names.includes(floor)) return floor;
    if (locatedEvent && nativeTime >= locatedEvent.t && nativeTime - locatedEvent.t <= 0.8) {
      const eventFloor = nativeEventLocation(nativeRound, locatedEvent, rosterFloors)?.floor;
      if (eventFloor && names.includes(eventFloor)) return eventFloor;
    }
    const focusName = nativeFocus ?? player;
    const point = focusName ? sampleAtHeld(nativeRound.tracks?.[focusName], nativeTime, rosterFloors) : null;
    if (point?.floor) return point.floor;
    return fallbackFloor(names, nativeRound.site);
  }, [nativeRound, rosterFloors, floor, locatedEvent, nativeTime, nativeFocus, player]);
  const rosterLiveRows = useMemo(() => nativeRound
    ? buildNativeRosterRows({ round: nativeRound, time: nativeTime, floors: rosterFloors, effectiveFloor: rosterEffectiveFloor })
    : [], [nativeRound, nativeTime, rosterFloors, rosterEffectiveFloor]);

  useEffect(() => {
    if (decode?.rounds.length) setRoundIndex(previous => clamp(previous, 0, decode.rounds.length - 1));
  }, [decode?.rounds.length]);

  useEffect(() => {
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      if (appMode !== 'Review' || showGallery || decodeRoute) return;
      if (nativeEvent.defaultPrevented || nativeEvent.altKey || nativeEvent.ctrlKey || nativeEvent.metaKey) {
        return;
      }
      const target = nativeEvent.target instanceof Element ? nativeEvent.target : null;
      if (
        target &&
        target.closest('input, textarea, select, [contenteditable="true"], .timeline-svg, .file-block, [data-encounter-shortcuts]')
      ) {
        return;
      }
      const onControl = Boolean(target?.closest('button, a, summary'));
      const nativeActive = nativeVisible;
      if (nativeActive && nativeEvent.code === 'Space') {
        if (onControl) return; // let the focused button/link handle Space
        nativeEvent.preventDefault();
        if (nativeTimeRef.current >= nativeDuration) setNativeTime(0);
        setNativePlaying((previous) => !previous);
        return;
      }
      if (nativeActive && (nativeEvent.key === 'ArrowLeft' || nativeEvent.key === 'ArrowRight')) {
        nativeEvent.preventDefault();
        const step = nativeEvent.shiftKey ? 5 : 1;
        setNativePlaying(false);
        markManualSeek();
        setNativeTime((previous) =>
          clamp(previous + (nativeEvent.key === 'ArrowRight' ? step : -step), 0, nativeDuration),
        );
        return;
      }
      if (/^[1-9]$/.test(nativeEvent.key)) {
        const target = reviewTabs[Number(nativeEvent.key) - 1];
        if (target) {
          nativeEvent.preventDefault();
          void handleSelectRoundTab(target.number);
        }
        return;
      }
      if (nativeEvent.key === 'f' || nativeEvent.key === 'F') {
        nativeEvent.preventDefault();
        handleFloorChange(nextFloor(floor, headerFloorChoices));
        return;
      }
      if (nativeEvent.key === '[' || nativeEvent.key === ']') {
        const next = nextRoundNumber(reviewTabs, roundNumber, nativeEvent.key === ']' ? 1 : -1);
        if (next !== null) {
          nativeEvent.preventDefault();
          void handleSelectRoundTab(next);
        }
        return;
      }
      if (nativeEvent.key === 'ArrowLeft' || nativeEvent.key === 'ArrowRight') {
        const next = nextRoundNumber(reviewTabs, roundNumber, nativeEvent.key === 'ArrowRight' ? 1 : -1);
        if (next === null) return;
        nativeEvent.preventDefault();
        void handleSelectRoundTab(next);
      } else if (reviewMode !== 'Team Recap' && reviewMode !== 'Custom Inspect' && (nativeEvent.key === 'ArrowUp' || nativeEvent.key === 'ArrowDown') && events.length > 0) {
        nativeEvent.preventDefault();
        handleSelectEvent(clamp((selectedEvent ?? 0) + (nativeEvent.key === 'ArrowDown' ? 1 : -1), 0, events.length - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSelectEvent = (index: number) => {
    if (!events[index]) return;
    navigateReview({ eventIndex: events[index].event_index, encounter: null });
    setSelectedEvent(index);
    setAimEncounter(null);
    setOverride(null);
  };
  const selectEventRef = useRef(handleSelectEvent);
  selectEventRef.current = handleSelectEvent;
  const handleSelectRound = (index: number, workspace = reviewMode) => {
    if (!decode || index < 0 || index >= decode.rounds.length || (index === roundIndex && workspace === reviewMode)) return;
    navigateReview({ roundIndex: index, workspace });
  };

  const handleFloorChange = (value: string | null) => {
    // A floor the viewer chose wins over a cue that is still waiting.
    setSetupCueSeed(null);
    setFloor(value);
    if (!decode) return;
    replaceReviewHref(reviewScopeHref({ floor: value }));
  };

  const handleWorkspace = (mode: ReviewMode) => {
    if (mode === reviewMode) return;
    setSetupCueSeed(null);
    const currentEntry = reviewHistory.entryId();
    if (mode === 'Replay' && setupReturn && setupReturn.round === decodeRound &&
        setupReturn.recapEntry === currentEntry && (setupReturn.player ?? null) === (player ?? null)) {
      const back = setupReturn;
      setSetupReturn(null);
      setupReturnInRecap.current = false;
      setSetupViewSeed({
        key: `${back.round.fileRevision ?? ''}:${back.time}:${back.view.k}:${back.view.dx}:${back.view.dy}:${back.fit}`,
        round: back.round, view: back.view, fit: back.fit,
      });
      navigateReview({ workspace: mode, t: back.time, floor: back.floor, eventIndex: back.eventIndex });
      return;
    }
    navigateReview({ workspace: mode });
  };

  const handleCoachTab = (tab: ReviewCoachTab) => {
    if (tab === 'heatmap') setHeatmapSettings(previous => previous.on ? previous : { ...previous, on: true });
    if (!decode) return;
    replaceReviewHref(reviewScopeHref({ coach: tab === 'findings' ? null : tab }));
  };

  const handleHeatmapSettings = (next: HeatmapSettings) => {
    // Turning the layer on from the map opens the Heatmap tab beside it, where
    // the time per floor and the reading notes live.
    if (next.on && !heatmapSettings.on && activeLink?.coach !== 'heatmap') handleCoachTab('heatmap');
    setHeatmapSettings(next);
  };

  const handleSelectRoundTab = async (number: number) => {
    const tab = reviewTabs.find(entry => entry.number === number);
    if (!tab || !selectedMatch) return;
    if (tab.index !== null && tab.decoded) {
      handleSelectRound(tab.index);
      return;
    }
    const pinned = Boolean(decode?.files && decode.files.length < selectedMatch.files.length);
    const files = pinned ? selectedMatch.files : null;
    const target = parseReviewLink(reviewHref({
      matchId: selectedMatch.id, round: number, player,
      ...(files ? { files } : tab.file ? { file: tab.file } : {}),
    }));
    setPendingRound(number);
    try {
      if (!await handleDecode(target ?? undefined)) return;
      const href = reviewHref({
        matchId: selectedMatch.id,
        round: number,
        player,
        ...(files ? { files } : tab.file ? { file: tab.file } : {}),
        workspace: SLUG_BY_WORKSPACE[reviewMode],
        coach: reviewMode === 'Replay' ? activeLink?.coach ?? null : null,
        floor: null, // handleDecode resets the floor to Follow
      });
      openedReviewLink.current = href;
      try { window.history.pushState(window.history.state, '', href); } catch { window.location.hash = href; }
      window.dispatchEvent(new Event('hashchange'));
    } finally {
      setPendingRound(null);
    }
  };

  const handleDecodeAll = () => {
    if (!selectedMatch) return;
    const target = parseReviewLink(reviewHref({
      matchId: selectedMatch.id, round: roundNumber, player, files: selectedMatch.files,
    }));
    setPendingRound(roundNumber);
    void handleDecode(target ?? undefined).then((ok) => {
      if (!ok) return;
      const href = reviewHref({
        matchId: selectedMatch.id, round: roundNumber, player, files: selectedMatch.files,
        workspace: SLUG_BY_WORKSPACE[reviewMode],
        coach: reviewMode === 'Replay' ? activeLink?.coach ?? null : null,
        floor: null, // handleDecode resets the floor to Follow
      });
      openedReviewLink.current = href;
      try { window.history.pushState(window.history.state, '', href); } catch { window.location.hash = href; }
      window.dispatchEvent(new Event('hashchange'));
    }).finally(() => setPendingRound(null));
  };

  const handleSeekPlant = () => {
    if (plantT === null) return;
    setNativePlaying(false);
    markManualSeek();
    if (nativeRound && decodeRound) {
      setNativeTime(plantT);
      const location = reviewMode === 'Replay' ? plantedDefuserLocation(nativeRound, floorBands) : null;
      if (location) {
        setPlantReveal({ round: nativeRound });
        setFloor(location.floor);
        replaceReviewHref(reviewScopeHref({ floor: location.floor, t: plantT }));
      }
      // A mounted Team Recap reads the shared cursor only at mount, so name the
      // seek and let it apply once per revision.
      setRecapSeek(previous => ({
        round: decodeRound, t: plantT, revision: (previous?.revision ?? 0) + 1,
      }));
    } else navigateReview({ t: plantT });
  };

  const handleToggleRail = () => {
    setRailCollapsed(previous => {
      const next = toggleRailCollapsed(previous);
      saveRailCollapsed(window.localStorage, next);
      return next;
    });
  };

  const nativeRoundFor = (index: number) => {
    const target = decode?.rounds[index];
    if (!target || roundIndexFor(target.number) !== index) return null;
    const matches = native?.rounds.filter(round => round.number === target.number);
    return matches?.length === 1 ? matches[0] : null;
  };

  const placeNativeJump = (targetIndex: number, round: NonNullable<typeof nativeRound>, players: string[], floor: string | null, event?: NativeEvent | null) => {
    if (targetIndex !== roundIndex) pendingNativeJump.current = { round: round.number, players, floor, event };
    else {
      setNativeHighlight(players);
      setLocatedEvent(event ?? null);
    }
  };

  const jumpToEvidence = (targetIndex: number, sourceIndex: number | undefined) => {
    const targetRound = decode?.rounds[targetIndex];
    if (!targetRound) return;
    const position = sourceIndex === undefined ? -1 :
      targetRound.events?.findIndex(event => event.event_index === sourceIndex) ?? -1;
    if (sourceIndex !== undefined && position < 0) return;
    const decoded = position >= 0 ? targetRound.events?.[position] : undefined;
    setTimelineRevision(previous => previous + 1);
    // A feed jump seeks only when the decoded event resolves to exactly one
    // native event by participant, direction and timestamp. A near match keeps
    // the playhead where it is rather than landing on the wrong moment.
    const nativeTarget = decoded ? nativeRoundFor(targetIndex) : null;
    const matched = nativeTarget && decoded ? nativeEventForFeed(nativeTarget, decoded) : null;
    const time = boundedCursor(eventElapsed(matched), nativeTarget ? roundDuration(nativeTarget) : null);
    navigateReview({ workspace: 'Replay', roundIndex: targetIndex, eventIndex: sourceIndex, encounter: null,
      floor: null, ...(time !== null ? { t: time } : {}) });
    if (nativeTarget && matched && time !== null) {
      const players = [...new Set([matched.killer, matched.victim]
        .filter((name): name is string => Boolean(name)))];
      setSelectedFinding(null);
      placeNativeJump(targetIndex, nativeTarget, players, null, { ...matched });
    } else {
      setNativeHighlight([]);
      setLocatedEvent(null);
    }
    focusRoundEvidence();
  };

  const seekNativeEvent = (event: NativeEvent) => {
    if (!native || !nativeRound || boundedCursor(eventElapsed(event), nativeDuration) === null) return;
    setNativePlaying(false);
    setNativeTime(clamp(event.t, 0, nativeDuration));
    setFloor(null);
    setSelectedFinding(null);
    setNativeHighlight([]);
    setLocatedEvent({ ...event });
  };

  const handleNativeMarker = (event: NativeEvent) => {
    markManualSeek();
    if (boundedCursor(eventElapsed(event), nativeRound ? nativeDuration : null) === null) {
      if (reviewMode === 'Replay' && nativeRound) {
        const feedIndex = events.findIndex(entry => nativeEventForFeed(nativeRound, entry) === event);
        if (feedIndex >= 0) handleSelectEvent(feedIndex);
      }
      setNativePlaying(false);
      return;
    }
    if (reviewMode !== 'Replay' || !nativeRound) { seekNativeEvent(event); return; }
    const linked = events.flatMap((entry, index) => nativeEventForFeed(nativeRound, entry) === event ? [index] : []);
    if (linked.length === 1) navigateReview({ eventIndex: events[linked[0]].event_index, t: event.t, encounter: null });
    else seekNativeEvent(event);
    setLocatedEvent({ ...event });
  };

  const handleBackToEvent = useCallback((value: number, nextFloor: string | null, eventIndex?: number | null) => {
    approachEnd.current = null;
    setNativePlaying(false);
    setFloor(nextFloor);
    // recordMoment rejects a write once the address bar and React hash
    // disagree, so record the seek before the floor route changes the hash.
    if (nativeRound) setNativeTime(value);
    if (decode && parseReviewLink(window.location.hash)) {
      if (eventIndex !== undefined) {
        const position = eventIndex === null ? -1 : events.findIndex(entry => entry.event_index === eventIndex);
        setSelectedEvent(position >= 0 ? position : null);
        setAimEncounter(null);
        setOverride(null);
        replaceReviewHref(reviewScopeHref({ eventIndex, floor: nextFloor, t: value }));
      } else {
        replaceReviewHref(reviewScopeHref({ floor: nextFloor }));
      }
    }
  }, [decode, events, nativeRound, setNativeTime]);

  const setupReturnInRecap = useRef(false);
  useEffect(() => {
    if (!setupReturn) { setupReturnInRecap.current = false; return; }
    const step = setupReturnStep(setupReturn, {
      workspace: reviewMode === 'Team Recap' ? 'recap' : reviewMode === 'Replay' ? 'replay' : 'other',
      leftViaRecap: setupReturnInRecap.current, entryId: reviewHistory.entryId(window.location.hash),
      player, matchId: decode?.id ?? null, round: decodeRound,
    });
    if (step === 'hold') { setupReturnInRecap.current = true; return; }
    // Browser Back from the 3D cut lands in Replay without going through
    // handleWorkspace, and the round resolves after the re-decode.
    if (step === 'wait') return;
    if (step === 'restore' && decodeRound) {
      const back = setupReturn;
      setSetupViewSeed({
        key: `${decodeRound.fileRevision}:${back.time}:${back.view.k}:${back.view.dx}:${back.view.dy}:${back.fit}`,
        round: decodeRound, view: back.view, fit: back.fit,
      });
    }
    setupReturnInRecap.current = false;
    setSetupReturn(null);
  }, [setupReturn, reviewMode, decodeRound, decode?.id, hash, player, reviewHistory]);
  useEffect(() => {
    if (reviewMode !== 'Team Recap') setSetupSeed(null);
  }, [reviewMode]);

  // A cue seed belongs to the visit, perspective and revision that opened it.
  // Back, another round/match/player or a workspace change drops it.
  useEffect(() => {
    if (!setupCueSeed) return;
    const currentHash = window.location.hash;
    if (setupCueSeedStale(setupCueSeed, parseReviewLink(currentHash), reviewHistory.entryId(currentHash), {
      matchId: decode?.id ?? null, round: nativeRound?.number ?? null,
      revision: decodeRound?.fileRevision ?? null, player: player ?? null,
    })) setSetupCueSeed(null);
  }, [setupCueSeed, hash, player, decode?.id, nativeRound, decodeRound?.fileRevision, reviewHistory]);
  useEffect(() => {
    if (nativePlaying) setSetupCueSeed(null);
  }, [nativePlaying]);

  const setupReview = native && nativeRound && decode && selectedNativeEvent &&
    ['kill', 'death'].includes(selectedNativeEvent.type) ? {
      event: selectedNativeEvent,
      eventIndex: selectedSourceIndex,
      revision: native.fileRevisions?.[decode.files?.[roundIndex] ?? ''],
      onApproach(end: number) {
        approachEnd.current = end;
        setNativePlaying(true);
      },
      onRecap(pair: Setup, at: number, back: {
        time: number; floor: string | null; view: { k: number; dx: number; dy: number };
        fit: 'floor' | 'all'; eventIndex: number | null;
      }) {
        if (!decodeRound || !hasWebGL()) return;
        const eventIndex = back.eventIndex ?? selectedSourceIndex;
        const returnHref = reviewScopeHref({ workspace: reviewMode, eventIndex,
          t: back.time, floor: back.floor });
        let returnEntry = reviewHistory.entryId() ?? reviewHistory.touch(window.location.hash);
        if (returnHref && returnHref === window.location.hash) {
          // Same URL: make sure Back restores the original time, not the comparison cursor.
          reviewHistory.capture({ t: back.time });
          reviewHistory.checkpoint();
        } else if (returnHref) {
          try {
            window.history.replaceState(window.history.state, '', returnHref);
            openedReviewLink.current = returnHref;
            // The last captured time is the comparison cursor; Back must get the original.
            returnEntry = reviewHistory.retarget(returnHref, { t: back.time }) ?? reviewHistory.touch(returnHref) ?? returnEntry;
          } catch {
            // Keep the current entry if the address bar refuses the return URL.
          }
        }
        const recapEntry = navigateReview({ workspace: 'Team Recap', t: at, floor: pair.floor, eventIndex: null });
        setSetupSeed({ round: nativeRound, pair, at });
        if (returnEntry && recapEntry) {
          setSetupReturn({ entry: returnEntry, recapEntry, player, matchId: decode.id, round: decodeRound,
            eventIndex, time: back.time, floor: back.floor, view: back.view, fit: back.fit });
        }
      },
      tools: (pair: Setup, choices: readonly Setup[]) => <SetupCue key={JSON.stringify([pair.event.feedIndex, pair.event.t, pair.candidate])} pair={pair} choices={choices} round={nativeRound}
        context={{ ...cueContext, revision: decodeRound?.fileRevision ?? cueRoundRevision,
          player: player ?? '', side: nativeRound.players.find(p => p.name === player)?.side ?? null }}
        store={cueStore} />,
    } : undefined;

  const showSelectedEventOnMap = () => {
    if (!selectedNativeEvent || !selectedEventFloor || boundedCursor(eventElapsed(selectedNativeEvent), nativeDuration) === null) return;
    navigateReview({ t: selectedNativeEvent.t, floor: null });
    setSelectedFinding(null);
    setNativeHighlight([]);
    setLocatedEvent({ ...selectedNativeEvent });
    requestAnimationFrame(() => {
      const map = document.getElementById('replay-native-map') ?? document.getElementById('replay-viewport');
      map?.focus({ preventScroll: true });
      map?.scrollIntoView({ block: 'start' });
    });
  };

  const browseFloorPlans = () => {
    setOpenedDisclosures(previous => previous.has('plan-reference') ? previous : new Set(previous).add('plan-reference'));
    navigateReview({ workspace: 'Replay' });
    requestAnimationFrame(() => {
      const reference = blueprintReference.current;
      if (!reference || reference.hidden) return;
      reference.open = true;
      reference.querySelector('summary')?.focus({ preventScroll: true });
      reference.scrollIntoView({ block: 'start' });
    });
  };

  const mapLocation = selectedFeedEvent && !nativeLoading ? {
    label: selectedNativeEvent ? nativeEventLocationLabel(selectedNativeEvent) : 'event location',
    floor: selectedEventFloor,
    onShow: showSelectedEventOnMap,
  } : undefined;

  const focusRoundEvidence = useCallback(() => {
    requestAnimationFrame(() => {
      const region = document.getElementById('round-evidence');
      const disclosure = region?.querySelector('details');
      if (disclosure) disclosure.open = true;
      region?.focus();
    });
  }, []);

  const roundIndexFor = (number: number): number => {
    const matches = decode?.rounds.flatMap((entry, index) => entry.number === number ? [index] : []);
    return matches?.length === 1 ? matches[0] : -1;
  };

  const handleSelectCoachingRound = (number: number) => {
    const index = roundIndexFor(number);
    handleSelectRound(index);
  };

  const floorForJump = (targetIndex: number, t: number | null, players: string[]): string | null => {
    const target = nativeRoundFor(targetIndex);
    if (!target || t === null || players.length === 0) return null;
    // Only the finding's own subject is a valid floor anchor. Never walk on to
    // another highlighted player just because this one has no sample.
    const point = sampleAt(target.tracks[players[0]], t, native?.bounds.floors ?? []);
    return point?.floor && point.floor !== 'Outside' ? point.floor : null;
  };

  const nativeEventFor = (round: typeof nativeRound, eventId: string | null | undefined) => {
    if (!round || !eventId) return null;
    const [type, time, killer, victim] = eventId.split(':');
    const at = Number(time);
    if (!type || !Number.isFinite(at)) return null;
    const candidates = (round.events ?? []).filter((event) => (
      event.type === type
      && Math.abs(event.t - at) <= 0.01
      && (event.killer ?? '') === (killer ?? '')
      && (event.victim ?? '') === (victim ?? '')
    ));
    const exact = candidates.filter((event) => Math.abs(event.t - at) <= 1e-6);
    return exact.length === 1 ? exact[0] : candidates.length === 1 ? candidates[0] : null;
  };

  // Jumps from the Coaching panel land on the Replay map, below the sticky header.
  const focusNativeWorkspace = () => {
    const destination = document.getElementById('replay-native-map');
    if (!destination) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const headerBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    destination.focus({ preventScroll: true });
    window.scrollTo({
      top: window.scrollY + destination.getBoundingClientRect().top - headerBottom - 8,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  // A finding about an elimination can start Rewind the setup on the map above
  // it. The comparison, Save cue and validation are the Replay ones.
  const coachingRewindTarget = (item: CoachingFinding) => {
    if (!native || !decode || !decodeRound || (item.jump.round !== null && roundIndexFor(item.jump.round) !== roundIndex)) return null;
    const event = nativeEventFor(nativeRound, item.jump.eventId);
    const target = setupTargetForEvent(event);
    return event && target ? { event, ...target } : null;
  };
  const handleCoachingRewind = (item: CoachingFinding) => {
    const found = coachingRewindTarget(item);
    const revision = decodeRound?.fileRevision;
    if (!found || !decode || !nativeRound || !revision) return;
    const entry = navigateReview({ workspace: 'Replay', eventIndex: found.eventIndex, t: found.eventT, encounter: null });
    if (!entry) return;
    setSetupCueSeed({ key: `finding:${item.id}:${found.eventIndex}:${revision}`, entry, player: player ?? null,
      matchId: decode.id, round: nativeRound.number, revision, eventIndex: found.eventIndex,
      eventT: found.eventT, candidate: null });
    requestAnimationFrame(() => focusNativeWorkspace());
  };

  const handleCoachingJump = (item: CoachingFinding, nextPlayer = player) => {
    if (!native) return;
    const number = item.jump.round;
    const targetIndex = number === null ? roundIndex : roundIndexFor(number);
    const targetRound = nativeRoundFor(targetIndex);
    if (targetIndex < 0 || !targetRound) return;
    // Resolve the finding's own event first; its timestamp is the single time
    // reference shared by the map, the card and the jump.
    const event = nativeEventFor(targetRound, item.jump.eventId);
    const t = boundedCursor(event ? eventElapsed(event) : item.jump.t, roundDuration(targetRound));
    const players = item.jump.players;
    const eventFloor = eventPosition(event?.victimPos, native.bounds.floors)?.floor;
    // Prefer the coaching finding's own floor: it is computed from the trusted
    // floor bands for this map, while the raw native bands can collapse a map
    // like Lair into a single "Roof" label. The event position is only a fallback.
    const victimFloor = typeof item.evidence?.victimFloor === 'string'
      ? item.evidence.victimFloor
      : (item.jump.floor ?? null);
    const floor = victimFloor ?? (eventFloor === 'Outside' ? null : eventFloor)
      ?? floorForJump(targetIndex, t, event?.victim ? [event.victim] : players.slice(0, 1));
    // No timestamp means no honest seek: keep the target round's cursor, if any.
    navigateReview({ workspace: 'Replay', roundIndex: targetIndex, player: nextPlayer,
      floor, ...(t !== null ? { t } : {}) });
    setSelectedFinding(item.category === 'positioning' ? null : item.id);
    placeNativeJump(targetIndex, targetRound, players, floor);
    requestAnimationFrame(() => focusNativeWorkspace());
  };

  const cueUnavailable = (cue: PracticeCue) => {
    if (cue.category === 'setup_review') {
      const resolved = resolveSetupCue(cue, { matches, decode });
      return resolved.ok ? null : resolved.reason;
    }
    if (cue.matchId !== (decode?.id ?? '')) return 'Open this match to revisit';
    if (!coaching || !native) return 'Coaching data is not ready.';
    const target = nativeRoundFor(roundIndexFor(cue.round));
    if (!target || roundIndexFor(cue.round) < 0) return 'This round is not in the current decode.';
    if (cue.revision && cue.revision !== (cue.revision.startsWith('file:') ? cueRevisionFor(cue.round) : native.cacheKey)) return 'The saved replay revision could not be verified for this cue.';
    if (!decode?.players.includes(cue.player)) return 'The saved player is not available in this decode.';
    if (cue.eventId && !nativeEventFor(target, cue.eventId)) return 'The saved source event is unavailable.';
    return null;
  };
  const openPracticeCue = (cue: PracticeCue) => {
    if (cue.category === 'setup_review') {
      const resolved = resolveSetupCue(cue, { matches, decode });
      if (!resolved.ok) return;
      const target = resolved.target;
      const index = decode?.id === target.matchId ? roundIndexFor(target.round) : -1;
      if (index >= 0) {
        const targetPlayer = cue.player && decode?.players.includes(cue.player) ? cue.player : player;
        const entry = navigateReview({ workspace: 'Replay', roundIndex: index, eventIndex: target.eventIndex,
          player: targetPlayer, t: target.candidate.time, encounter: null });
        if (!entry) return;
        setSetupCueSeed({ key: `${cue.id}:${cue.updatedAt}:${target.revision}`, entry,
          player: targetPlayer ?? null, matchId: target.matchId,
          round: target.round, revision: target.revision, eventIndex: target.eventIndex,
          eventT: target.eventT, candidate: target.candidate });
      } else {
        const href = reviewHref({ matchId: target.matchId, round: target.round, player: cue.player,
          file: target.file, revision: target.revision, workspace: 'replay',
          eventIndex: target.eventIndex, t: target.candidate.time });
        try {
          window.history.pushState(null, '', href);
          const entry = reviewHistory.touch(href);
          if (!entry) return;
          setNativePlaying(false);
          setSetupCueSeed({ key: `${cue.id}:${cue.updatedAt}:${target.revision}`, entry,
            player: cue.player || null, matchId: target.matchId,
            round: target.round, revision: target.revision, eventIndex: target.eventIndex,
            eventT: target.eventT, candidate: target.candidate });
          window.dispatchEvent(new Event('hashchange'));
        } catch { window.location.href = href; }
      }
      return;
    }
    if (cue.matchId !== (selectedMatch?.id ?? decode?.id ?? '') || cueUnavailable(cue)) return;
    const finding = coaching?.player === cue.player
      ? coaching.rounds.find(round => round.number === cue.round)?.findings.find(item => item.id === cue.findingId)
      : undefined;
    handleCoachingJump(finding ?? {
      id: `cue:${cue.id}`,
      category: cue.category,
      severity: 'info',
      impact: 0,
      title: cue.title,
      whyItMatters: cue.note,
      round: cue.round,
      t: cue.t,
      clock: cue.clock,
      players: cue.players,
      evidence: {},
      jump: {
        round: cue.round,
        t: cue.t,
        clock: cue.clock,
        players: cue.players,
        eventId: cue.eventId,
        floor: null,
      },
    }, cue.player);
  };

  /** One death from the cross-match Patterns tab, opened at its own moment so
   * Rewind the setup is one click away, in this match or another. */
  const openDeathPattern = (row: DeathPatternRow, _pattern: DeathPattern, href: string) => {
    const index = decode?.id === row.matchId ? roundIndexFor(row.round) : -1;
    const entry = index >= 0 ? decode?.rounds[index] : null;
    const revision = native?.fileRevisions?.[row.file];
    const current = Boolean(entry && decode?.files?.[index] === row.file && entry.fileRevision === row.revision
      && (!revision || revision === row.revision) && decode.players.includes(row.player));
    if (current && navigateReview({ workspace: 'Replay', roundIndex: index, eventIndex: row.feedIndex,
      player: row.player, t: row.t, floor: null, encounter: null, coach: 'patterns' })) {
      setSelectedFinding(null);
      requestAnimationFrame(() => focusNativeWorkspace());
      return;
    }
    // Another match, file or revision: the revision-bound link decodes it and
    // refuses a replay that changed since it was analysed.
    try {
      reviewHistory.checkpoint();
      window.history.pushState(null, '', href);
      reviewHistory.touch(href);
      setNativePlaying(false);
      window.dispatchEvent(new Event('hashchange'));
    } catch { window.location.href = href; }
  };

  const handleTeamDeath = (number: number, death: CoachingDeath) => {
    if (!native || !Number.isFinite(death.t)) return;
    const index = roundIndexFor(number);
    const round = nativeRoundFor(index);
    if (index < 0 || !round) return;
    const event = nativeEventFor(round, death.eventId);
    const t = boundedCursor(event ? eventElapsed(event) : death.t, roundDuration(round));
    if (t === null) return;
    const eventFloor = eventPosition(event?.victimPos, native.bounds.floors)?.floor;
    const floor = event ? null : [eventFloor, death.victimFloor].find((value) => value && value !== 'Outside')
      ?? floorForJump(index, t, [death.victim]);
    const players = [...new Set([death.victim, death.killer, death.nearestSameFloorTeammate].filter((name): name is string => Boolean(name)))];
    const decoded = decode?.rounds[index];
    const participantsMatch = (item: DecodeEvent) => ['kill', 'death'].includes(item.kind.toLowerCase())
      && item.actor === death.killer && item.target === death.victim;
    const feedPosition = event?.feedIndex == null ? -1 : decoded?.events?.findIndex((item) =>
      item.event_index === event.feedIndex && participantsMatch(item)) ?? -1;
    const matchingEvents = decoded?.events?.flatMap((item, position) => participantsMatch(item)
      && death.clock && item.clock === death.clock ? [position] : []) ?? [];
    const position = feedPosition >= 0 ? feedPosition : matchingEvents.length === 1 ? matchingEvents[0] : null;
    navigateReview({ workspace: 'Replay', roundIndex: index, t, encounter: null,
      eventIndex: position === null ? null : decoded?.events?.[position]?.event_index ?? null });
    setSelectedFinding(null);
    placeNativeJump(index, round, players, floor, event);
    requestAnimationFrame(() => document.getElementById('match-strip')?.focus());
  };

  const handleOpenNote = (note: PracticeNote) => {
    if (!decode) return;
    const targetRoundIndex = roundIndexFor(note.round);
    if (targetRoundIndex < 0 || !decode.rounds[targetRoundIndex].events?.some(entry => entry.event_index === note.sourceIndex)) return;
    navigateReview({ workspace: 'Replay', roundIndex: targetRoundIndex, eventIndex: note.sourceIndex,
      player: note.player && decode.players.includes(note.player) ? note.player : player, encounter: null });
    setTimelineRevision(previous => previous + 1);
    focusRoundEvidence();
  };

  const handleSelectPersonal = (link: PersonalLink) => {
    if (link.eventIndex !== null) {
      handleSelectEvent(link.eventIndex);
    } else {
      navigateReview({ eventIndex: null, encounter: null });
      setSelectedEvent(null);
      setOverride({ personal: link.personal, insight: link.insight });
    }
  };

  const handlePrevEvent = () => {
    if (selectedEvent !== null) handleSelectEvent(Math.max(0, selectedEvent - 1));
  };

  const handleNextEvent = () => {
    handleSelectEvent(selectedEvent === null ? 0 : Math.min(events.length - 1, selectedEvent + 1));
  };

  const roster = normalizePlayers(decodeRound?.players);
  const rosterEntry = roster.find((entry) => entry.name === player);
  const sideValue = reviewRound?.side ?? rosterEntry?.side ?? null;
  const operatorValue = reviewRound?.operator ?? rosterEntry?.operator ?? null;
  const siteValue = reviewRound?.site ?? decodeRound?.site ?? null;
  const decodeScoreApplies =
    !player || !decode?.recordingPlayer || decode.recordingPlayer === player;
  const activeScore = reviewRound?.score
    ? scoreLabel(reviewRound.score)
    : decodeScoreApplies
      ? scoreLabel(decodeRound?.score)
      : null;

  const plant = nativeRound ? plantReading(nativeRound) : null;
  const plantT = plant?.t ?? null;
  const plantSource = plant?.source ?? null;
  const siteChip = siteFloorChip(siteValue, floorBandNames);
  const [dismissedCue, setDismissedCue] = useState<string | null>(null);
  const reviewSide = nativeRound?.players.find(p => p.name === player)?.side;
  const reminder = setupCueReminder(cueStore.cues, {
    map: cueContext.map, side: reviewSide ?? null, player,
    matchId: decode?.id ?? null, round: currentRoundNumber,
  });
  const reminderResolution = reminder ? resolveSetupCue(reminder, { matches, decode }) : null;
  const playerFloorValue = playerFloorAt(nativeRound, player, nativeTime, floorBands);
  const matchMapLabel = knownMapName(decode?.map) ?? selectedMatch?.mapName ?? decode?.map ?? 'Map unknown';
  const matchTime = selectedMatch?.playedAt
    ? new Date(selectedMatch.playedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : null;
  const headerScore = activeScore ?? (native?.match.finalScore
    ? `${native.match.finalScore.us}–${native.match.finalScore.them}` : null);

  const teamRound = review?.teamReview?.rounds.find(entry => entry.number === roundNumber) ?? null;
  const roundLab = decodeRound?.roundLab;
  const rosterEntries: RosterEntry[] = [];
  const rosterSeen = new Set<string>();
  const addRoster = (name: string, detail: { operator?: string | null; side?: string | null; team?: string | null; absent?: boolean }) => {
    if (!name || rosterSeen.has(name)) return;
    rosterSeen.add(name);
    const nativeEntry = nativeRound?.players.find(entry => entry.name === name);
    const current = roster.find(entry => entry.name === name);
    const life = nativeRound ? nativeLifeState(nativeRound, name, nativeTime).state : null;
    rosterEntries.push({
      name,
      operator: detail.operator ?? current?.operator ?? nativeEntry?.operator ?? null,
      side: detail.side ?? current?.side ?? nativeEntry?.side ?? null,
      team: detail.team ?? sideLabel(detail.side ?? current?.side ?? nativeEntry?.side ?? null),
      recording: name === (decode?.recordingPlayer ?? native?.match.recordingPlayer ?? null),
      absent: detail.absent ?? !current,
      life: life === 'live' ? null : life,
    });
  };
  if (teamRound) {
    for (const entry of teamRound.ownRoster) addRoster(entry.name, { operator: entry.operator, side: teamRound.side, team: sideLabel(teamRound.side) });
    for (const entry of teamRound.enemyRoster) addRoster(entry.name, { operator: entry.operator, side: teamRound.enemySide, team: sideLabel(teamRound.enemySide) });
  }
  for (const entry of roster) addRoster(entry.name, { operator: entry.operator, side: entry.side });
  for (const name of decode?.players ?? []) addRoster(name, { absent: !roster.some(entry => entry.name === name) });
  for (const entry of roundLab?.players ?? []) addRoster(entry.name, { operator: entry.operator });
  rosterEntries.sort((a, b) => (a.team === b.team ? (a.absent === b.absent ? a.name.localeCompare(b.name) : a.absent ? 1 : -1) : a.team.localeCompare(b.team)));
  if (roundLab) {
    const statsByName = new Map(roundLab.players.map(entry => [entry.name, entry]));
    for (const entry of rosterEntries) {
      const stats = statsByName.get(entry.name);
      if (stats) { entry.kills = stats.kills; entry.deaths = stats.deaths; }
      const index = roundLab.teams.findIndex(team => team.players.includes(entry.name));
      if (index >= 0) {
        const team = roundLab.teams[index];
        entry.teamIndex = index;
        entry.team = team.side ? sideLabel(team.side) : `Team ${index + 1}`;
        entry.result = team.won ?? null;
      }
    }
  }

  const headerPlayerOptions = rosterEntries.map(entry => ({
    name: entry.name,
    value: entry.name,
    operator: entry.operator,
    side: entry.side,
    team: entry.team,
    recording: entry.recording,
    absent: entry.absent,
  }));

  const sideOfName = (name: string) => roster.find(entry => entry.name === name)?.side
    ?? nativeRound?.players.find(entry => entry.name === name)?.side ?? null;
  const carrierReading = reportedCarrier(
    (decodeRound?.events ?? []).map(event => ({ kind: event.kind, actor: event.actor })),
    sideOfName,
  );
  const carrier = carrierReading.name
    ? { label: `reported carrier (unverified): ${carrierReading.name}`,
        detail: 'A DefuserPlantStart event named an Attack player. It is still reported, not verified.' }
    : { label: 'Defuser carrier: not decoded',
        detail: 'No DefuserPlantStart with an Attack actor exists in this decode. The reported plant-complete planter is a defender on this build, so it is never used as the carrier.' };

  const headerWorkspaces: WorkspaceTab[] = REVIEW_WORKSPACES
    .filter(([mode]) => mode !== 'Custom Inspect' || Boolean(decodeRound?.customInspection))
    .map(([mode, label, hint]) => ({ mode, label, hint }));

  useEffect(() => {
    const node = document.querySelector<HTMLElement>('.review-header');
    if (!node) return;
    const update = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--review-header-h', `${height}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [decode?.id, reviewMode, plantT, player, railCollapsed, floorBandNames.join('|')]);


  const matchPicker = (
    <LazyPanel label="Match picker" resetKey={panelScope} fallback={panelLoading}><MatchPicker
      matches={matches}
      loading={matchesLoading}
      error={matchesError}
      selected={selectedMatch}
      selectedFiles={selectedFiles}
      decoding={decoding}
      decodeError={decodeError}
      lastReview={lastReview.current}
      onOpenDecoded={() => void openSelectedReview()}
      onRetryMatches={() => void loadMatches()}
      onSelect={handleSelectMatch}
      onToggleFile={(file) =>
        setSelectedFiles((previous) => {
          const next = new Set(previous);
          if (next.has(file)) next.delete(file);
          else next.add(file);
          return next;
        })
      }
      onAllFiles={(selected) => setSelectedFiles(new Set(selected ? (selectedMatch?.files ?? []) : []))}
      onDecode={() => void handleDecode()}
      onIndexed={() => void loadMatches({ silent: true })}
    /></LazyPanel>
  );

  const saveBeforeFollowingLink = (event: MouseEvent<HTMLDivElement>) => {
    if (!opened || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!link || link.target && link.target !== '_self' || link.hasAttribute('download') || link.hash === window.location.hash) return;
    reviewHistory.checkpoint();
    setNativePlaying(false);
  };

  const headerControls = {
    appVersion: appStatus?.version,
    onOpenReplayFolder: appStatus ? () => setFolderOpen(true) : undefined,
    onQuit: () => void handleQuit(),
    onCheckForUpdates: () => void handleCheckForUpdates(),
    updateCheckBusy,
    updateCheckMessage: updateCheckNote,
  };
  const updateNotice = (
    <UpdateNotice
      bootId={appStatus?.bootId}
      status={updateStatus}
      onInstall={() => void handleInstallUpdate()}
      onRetry={handleUpdateRetry}
    />
  );
  const folderDialog = folderOpen && appStatus ? (
    <ReplayFolderDialog
      status={appStatus}
      onChanged={handleRootChanged}
      onClose={() => setFolderOpen(false)}
    />
  ) : null;

  if (stopped) {
    return (
      <div className="app app--stopped">
        <main className="app-stopped" id="main">
          <p className="eyebrow">Local service stopped</p>
          <h1>Siege Replay Lab has stopped.</h1>
          <p>You can close this tab.</p>
        </main>
      </div>
    );
  }

  if (appStatus && !appStatus.replayRootOk) {
    return (
      <div className="app app--setup">
        <AppHeader
          selectedMatch={null}
          mode={appMode}
          aimHref={defaultAimHref}
          appVersion={appStatus.version}
          onQuit={() => void handleQuit()}
          onCheckForUpdates={() => void handleCheckForUpdates()}
          updateCheckBusy={updateCheckBusy}
          updateCheckMessage={updateCheckNote}
        >
          <span className="topbar__status">Replay folder setup</span>
        </AppHeader>
        {updateNotice}
        <AssetNotice initial={appStatus.assets ?? null} />
        <main className="main main--setup" id="main">
          <ReplayFolderSetup status={appStatus} onChanged={handleRootChanged} />
        </main>
      </div>
    );
  }

  if (appMode === 'Live') {
    return (
      <>
        <div className="app app--live">
          <AppHeader selectedMatch={null} mode={appMode} aimHref={defaultAimHref} {...headerControls}>
            <span className="topbar__status">Saved replay feed</span>
          </AppHeader>
          {updateNotice}
          <LazyPanel label="Live review" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading Live…</div>}>
            <LiveReview />
          </LazyPanel>
        </div>
        {folderDialog}
      </>
    );
  }

  if (appMode === 'Setups') {
    const backHref = reviewScopeHref();
    return (
      <>
        <div className="app app--aim">
          <AppHeader selectedMatch={null} mode={appMode} aimHref={defaultAimHref} reviewHref={backHref ?? undefined} {...headerControls}>
            {backHref && <a href={backHref} className="btn btn--ghost">Back to Match Review</a>}
          </AppHeader>
          {updateNotice}
          <main className="main main--aim" id="main">
            <LazyPanel label="Typical setups" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading typical setups…</div>}>
              <TypicalSetups hash={hash} />
            </LazyPanel>
          </main>
        </div>
        {folderDialog}
      </>
    );
  }

  if (appMode === 'Aim') {
    const route = parseAimHash(hash);
    const trendsHref = aimHref({ view: 'home', player: route.view === 'invalid' ? player : route.player ?? player });
    const backHref = reviewScopeHref();
    return (
      <>
        <div className="app app--aim">
          <AppHeader selectedMatch={null} mode={appMode} aimHref={hash} reviewHref={backHref ?? undefined} {...headerControls}>
             {backHref && <a href={backHref} className="btn btn--ghost">
              Back to Match Review{indexedRound !== null ? ` · R${indexedRound}` : ''}
            </a>}
            {route.view !== 'home' && <a className="btn btn--ghost" href={trendsHref}>Aim trends</a>}
            {aimRoundHref && route.view === 'home' && <a className="btn btn--ghost" href={aimRoundHref}>
              Aim for current {indexedRound !== null ? `round · R${indexedRound}` : 'match'}
            </a>}
          </AppHeader>
          {updateNotice}
          <main className="main main--aim" id="main">
            <LazyPanel label="Aim" resetKey={panelScope} fallback={<div className="aim-page"><div className="aim-skel aim-skel--title" /></div>}>
              <AimHub />
            </LazyPanel>
          </main>
        </div>
        {folderDialog}
      </>
    );
  }

  return (
    <>
    <div className="app" data-shortcut-scope onClickCapture={saveBeforeFollowingLink}>
      <AppHeader selectedMatch={selectedMatch} mode={appMode} aimHref={defaultAimHref} {...headerControls}>
        {decode ? <a className="btn btn--ghost btn--compact" href={aimTrendsHref}>Aim trends</a> : undefined}
      </AppHeader>
      {updateNotice}
      <AssetNotice initial={appStatus?.assets ?? null} />

      <div className={`layout layout--workspace${decode && appMode === 'Review' && !decodeRoute ? '' : ' layout--library'}`}>
        <main className="main" id="main">
          {showGallery ? (
            <LazyPanel label="Match library" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading library.</div>}><MatchGallery lastReview={lastReview.current} matches={matches} loading={matchesLoading} pending={decoding}
              error={decodeError ?? matchesError} queue={queueStatus} queueError={queueError} queueOffline={queueOffline}
              queueStarting={queueStarting} onDecodeAll={() => void handleDecodeAllMaps()}
              onDecodeMatch={(matchId) => void handleQueueMatch(matchId)} /></LazyPanel>
          ) : decodeRoute || !decode ? (
            <div className="welcome welcome--library">
              <div className="welcome__brand">
                <p className="eyebrow">Match Review · Advanced picker</p>
                <h1>Advanced picker</h1>
                <p className="welcome__lede">Choose a match and specific rounds, or build the separate Aim index. <a href="#review">Back to Match Review</a>.</p>
              </div>

              {matchPicker}

              {decodeRoute && appStatus?.diagnosticsEnabled === true && decode && selectedMatch?.id === decode.id
                ? <LazyPanel label="Decode diagnostics" resetKey={panelScope} fallback={panelLoading}><DecodeDiagnostics decode={decode} /></LazyPanel> : null}

              {decoding ? (
                <div className="welcome__phase" role="status">
                  <span className="spinner spinner--large" aria-hidden="true" />
                  <div>
                    <strong>Decoding on the local service</strong>
                    <p>
                      Large replays can take a while. The selected rounds will appear once the decode succeeds.
                    </p>
                  </div>
                </div>
              ) : decodeError ? (
                <ErrorBanner
                  title="Decode failed"
                  message={decodeError}
                  action={
                    <button type="button" className="btn btn--ghost" onClick={() => void handleDecode()}>
                      Retry decode
                    </button>
                  }
                />
              ) : (
                <div className="welcome__hint">
                  <span className="welcome__hint-dot" />
                  {selectedMatch
                    ? `${selectedMatch.files.length} replay file${
                        selectedMatch.files.length === 1 ? '' : 's'
                      } ready in the sidebar. Decode to begin.`
                    : 'Choose a match in the sidebar to begin.'}
                </div>
              )}
            </div>
          ) : (
            <>
              <ReviewHeader
                match={selectedMatch}
                matches={matches}
                mapLabel={matchMapLabel}
                matchTime={matchTime}
                score={headerScore}
                rounds={reviewTabs}
                selectedNumber={roundNumber}
                pendingRound={pendingRound}
                onSelectRound={number => void handleSelectRoundTab(number)}
                onMatchChange={(id) => {
                  const match = matches?.find(item => item.id === id);
                  if (!match) return;
                  reviewHistory.checkpoint();
                  setNativePlaying(false);
                  window.location.hash = reviewHref({ matchId: match.id });
                }}
                playerOptions={headerPlayerOptions}                player={player}
                onPlayer={(_value, name) => handlePickPlayer(name)}
                floorChoices={headerFloorChoices}
                floor={floor}
                onFloor={handleFloorChange}
                siteChip={siteChip}
                playerFloor={playerFloorValue}
                playerName={player}
                workspaces={headerWorkspaces}
                workspace={reviewMode}
                onWorkspace={(mode) => handleWorkspace(mode as ReviewMode)}
                plantT={plantT}
                plantSource={plantSource}
                onSeekPlant={handleSeekPlant}
                carrier={carrier}
              />
              <div className={`review-shell${railCollapsed ? ' is-collapsed' : ''}`} data-review-mode={reviewMode}>
                <ReviewRail collapsed={railCollapsed} onToggle={handleToggleRail}>
                  {reviewMode === '3D & Aim' ? (
                    <div className="review-rail__portal" ref={node => setAimRailHost(node)} />
                  ) : (
                    <>
                      <RailSection title="Roster" defaultOpen>
                        <ReviewRoster entries={rosterEntries} player={player} onPick={handlePickPlayer}
                          loading={reviewLoading || nativeLoading}
                          decodedRounds={decode?.rounds.length ?? 0}
                          totalRounds={selectedMatch?.files.length ?? 0}
                          onDecodeAll={handleDecodeAll}
                          live={nativeVisible ? rosterLiveRows : null}
                          focusPlayer={nativeVisible ? nativeFocus ?? player : null}
                          onFocus={handleFocusOnMap}
                          onFloor={handleFloorChange}
                          onJump={(name, targetFloor) => { handleFocusOnMap(name); if (targetFloor) handleFloorChange(targetFloor); }}
                          highlight={nativeHighlight}
                          mapFloorLabel={rosterEffectiveFloor ?? 'Floor unavailable'} />
                      </RailSection>

                      {reviewMode === 'Replay' && <>
                        <RailSection title="Round info" kicker={`R${roundNumber}`} defaultOpen>
                          <p className="rail-note">
                            {siteValue ? `Site ${siteValue}` : 'Site not reported by the decode'}
                            {sideValue ? ` · ${sideLabel(sideValue)}` : ''}
                            {operatorValue ? ` · ${operatorLabel(operatorValue)}` : ''}
                          </p>
                          <p className="rail-note" title={carrier.detail}>{carrier.label}</p>
                          {plantT === null ? <p className="rail-note">Plant completion time is not decoded for this round.</p> : null}
                        </RailSection>

                        <RailSection id="rail-coaching" title="Coaching" kicker={coaching?.player ?? player ?? 'No player'} defaultOpen>
                          {nativeLoading ? <p className="rail-note" role="status"><span className="spinner" aria-hidden="true" /> Loading coaching…</p>
                            : nativeError ? <p className="rail-note" role="alert">Native decode failed: {nativeError}</p>
                              : currentCoaching?.error ? <div className="rail-note" role="alert">Coaching failed: {currentCoaching.error}
                                <button type="button" className="btn btn--ghost btn--compact" onClick={() => currentCoaching.stale ? redecodeScope() : setCoachingRetry((n) => n + 1)}>Retry coaching</button></div>
                                : coaching && coachingRound && native ? <LazyPanel label="Coaching" resetKey={panelScope} fallback={<p className="rail-note" role="status"><span className="spinner" aria-hidden="true" /> Loading coaching…</p>}><NativeCoaching
                                  payload={native}
                                  coaching={coaching}
                                  round={coachingRound}
                                  player={coaching.player}
                                  time={nativeTime}
                                  onSelectRound={handleSelectCoachingRound}
                                  onJump={handleCoachingJump}
                                  onRewind={handleCoachingRewind}
                                  canRewind={item => coachingRewindTarget(item) !== null}
                                  onSeekTime={handleCoachingSeek}
                                  focusPlayer={nativeFocus ?? player}
                                  onFocusPlayer={handleFocusOnMap}
                                  selectedFinding={selectedFinding}
                                  onSelectFinding={(finding) => handleCoachingJump(finding)}
                                  cueStore={cueStore}
                                  cueContext={cueContext}
                                  onOpenDeath={openDeathPattern}
                                  floor={floor}
                                  initialTab={activeLink?.coach ?? 'findings'}
                                  onTabChange={handleCoachTab}
                                  heatmap={heatmapSettings}
                                  onHeatmap={handleHeatmapSettings}
                                  heatmapLayer={heatmapLayer}
                                /></LazyPanel> : player && native && !currentCoaching
                                  ? <p className="rail-note" role="status" data-testid="coaching-loading"><span className="spinner" aria-hidden="true" /> Loading coaching…</p>
                                  : <p className="rail-note">{player ? 'Coaching is unavailable for this round.' : 'Pick a player to load coaching.'}</p>}
                        </RailSection>

                        <RailSection title="Player feedback" kicker={player ?? 'No player'} defaultOpen={false}>
                          {insights.length ? <ol className="rail-list">{insights.map(item => (
                            <li key={`${item.code}:${item.event_index}`}>
                              <button type="button" onClick={() => jumpToEvidence(roundIndex, item.event_index)}>
                                <span>{item.label}</span>
                                <span className="rail-list__meta"><span>{item.clock ?? 'clock unknown'}</span><span>{item.fact}</span></span>
                              </button>
                            </li>
                          ))}</ol> : <p className="rail-note">{reviewLoading ? 'Loading feedback…' : 'No personal feedback was reported for this round.'}</p>}
                        </RailSection>

                        <details className="rail-section" ref={blueprintReference}
                          onToggle={onDisclosureToggle('plan-reference')}>
                          <summary><span><span className="rail-section__kicker">Reference</span>Plan reference</span><ChevronRightIcon className="rail-section__chevron" /></summary>
                          <div className="rail-section__body">
                            {detailsMounted('plan-reference') && <LazyPanel label="Plan reference" resetKey={panelScope} fallback={panelLoading}><BlueprintView key={decode.id} map={decodeRound?.map ?? decode.map}
                              site={decodeRound?.site ?? reviewRound?.site} build={decode.build} spatial={annotatedSpatial} time={scrubT}
                              player={player} frozen={appStatus?.frozen ?? false} /></LazyPanel>}
                          </div>
                        </details>

                        <details className="rail-section" onToggle={onDisclosureToggle('imported-evidence')}>
                          <summary><span><span className="rail-section__kicker">Imported evidence</span>Data & annotations</span><ChevronRightIcon className="rail-section__chevron" /></summary>
                          <div className="rail-section__body">
                            {detailsMounted('imported-evidence') && <>
                            {canScrubAnnotation && <LazyPanel label="Annotation playback" resetKey={panelScope} fallback={null}><RoundPlayback key={`${selectedEvent}:${roundNumber}:rail`} start={windowStart} end={windowEnd}
                              time={Math.max(windowStart, Math.min(windowEnd, scrubT ?? windowStart))} onTime={setPlayhead} /></LazyPanel>}
                            <LazyPanel label="Imported evidence" resetKey={panelScope} fallback={panelLoading}><SpatialView round={decodeRound} reviewRound={reviewRound} coverage={decode.coverage} player={nativeFocus ?? player}
                              roundLabel={`R${roundNumber}`} decodeMap={decode.map ?? null} annotated={annotatedSpatial} scrubT={scrubT} />
                            <EncounterPanel
                              matchId={selectedMatch?.id ?? null}
                              round={currentRoundNumber}
                              event={selectedFeedEvent ?? null}
                              decodedMap={decode.map ?? null}
                              sourceIdentity={`${decode.files?.[roundIndex] ?? ''}:${cueRevisionFor(currentRoundNumber) ?? ''}`}
                              ambiguousRound={decode.rounds.filter(item => item.number === currentRoundNumber).length !== 1}
                              decodedBuild={decode.build ?? null}
                              defaultActor={selectedFeedEvent?.actor ?? player}
                              encounter={encounter}
                              loading={encounterLoading}
                              error={encounterError}
                              selected={encounterSelected}
                              onImport={(manifest) => void handleImportEncounter(manifest)}
                              onClear={clearEncounter}
                            /></LazyPanel>
                            </>}
                          </div>
                        </details>

                        <RailSection title="Event detail" kicker={selectedEvent === null ? 'No event selected' : `Feed event ${selectedSourceIndex ?? ''}`} defaultOpen={false}>
                          <LazyPanel label="Event detail" resetKey={panelScope} fallback={panelLoading}><EventDetail
                            events={events}
                            roster={roster}
                            selectedIndex={selectedEvent}
                            link={selectedEvent !== null ? links[selectedEvent] : undefined}
                            override={override}
                            player={player}
                            encounter={encounter}
                            encounterSelected={encounterSelected}
                            noteContext={noteContext}
                            notebook={notebook}
                            mapLocation={mapLocation}
                            eventHealth={(name) => override ? null : healthForEvent(selectedEvent, name)}
                            eventStance={(name) => override ? null : stanceForEvent(selectedEvent, name)}
                            ammo={override ? null : ammoForEvent(selectedEvent)}
                            onOpenSourceIndex={(sourceIndex) => jumpToEvidence(roundIndex, sourceIndex)}
                            onPrev={handlePrevEvent}
                            onNext={handleNextEvent}
                          /></LazyPanel>
                        </RailSection>

                        <RailSection title="POV watchlist" kicker={player ?? 'No player'} defaultOpen={false}>
                          <LazyPanel label="POV watchlist" resetKey={panelScope} fallback={panelLoading}><PovWatchlist
                            round={reviewRound}
                            player={player}
                            absent={playerAbsentInRound}
                            personalLinks={personalLinks}
                            selectedEventIndex={selectedEvent}
                            overrideEventIndex={override?.personal.event_index ?? null}
                            loading={reviewLoading}
                            eventHealth={healthForEvent}
                            eventStance={stanceForEvent}
                            onSelect={link => { handleSelectPersonal(link); focusRoundEvidence(); }}
                          /></LazyPanel>
                        </RailSection>
                      </>}

                      {reviewMode === 'Team Recap' && coachingRound?.story?.length ? (
                        <RailSection title="Round story" kicker="Coaching" defaultOpen>
                          <ol className="rail-list">{coachingRound.story.map((item, index) => (
                            <li key={`${item.category}:${item.t}:${index}`}><button type="button" onClick={() => {
                              const targetIndex = roundIndexFor(item.jump?.round ?? roundNumber);
                              if (targetIndex >= 0) navigateReview({ workspace: 'Team Recap', roundIndex: targetIndex, t: item.t });
                            }}><span>{item.title}</span><span className="rail-list__meta"><span>{item.clock ?? 'clock unknown'}</span></span></button></li>
                          ))}</ol>
                        </RailSection>
                      ) : null}
                    </>
                  )}

                  <RailSection title="Evidence & limits" defaultOpen={false}>
                    <EvidenceBadges native={native} />
                    <NativeEvidenceDisclosure native={native} build={decode.build} map={decode.map} coverage={decode.coverage} />
                  </RailSection>
                </ReviewRail>

                <div className="review-main">
                  {reviewError ? (
                    <ErrorBanner
                      title={`Review failed for ${player ?? 'the selected player'}`}
                      message={reviewError}
                      action={<button type="button" className="btn btn--ghost" onClick={() => { if (decode && player) void loadReview(decode, player); }}>Retry review</button>}
                    />
                  ) : null}
                  {invalidTime && <p className="inline-status" role="status">The linked elapsed time is outside this round’s supported playback range.</p>}

                  {buildNotice && <p className="inline-status" role="status">{buildNotice}</p>}

                  {reviewMode === 'Replay' && (
                    <div className="review-replay" id="replay-workspace">
                      {native && nativeRound ? (
                        <>
                          {reminder && reminder.id !== dismissedCue && <aside className="setup-review setup-review__row">
                            <strong>Practice · {reviewSide}</strong><span>{reminder.note || reminder.title}</span>
                            {reminderResolution?.ok ? <button className="link-btn" type="button"
                              onClick={() => openPracticeCue(reminder)}>Watch example</button> :
                              <small>Example unavailable{reminderResolution && !reminderResolution.ok
                                ? `: ${reminderResolution.reason}` : ''}</small>}
                            <button type="button" className="link-btn" onClick={() => setDismissedCue(reminder.id)}>Dismiss</button>
                          </aside>}
                          <LazyPanel label="Enemy reel" resetKey={panelScope} fallback={panelLoading}><EnemyReel key={`${decode.id}:${nativeRound.number}:${native.cacheKey ?? ''}`} round={nativeRound} payload={native}
                            fileRevision={decodeRound?.fileRevision} matchId={selectedMatch?.id ?? null} build={decode.build} mapLabel={decode.map} /></LazyPanel>
                          <div id="replay-native-map" aria-label="Round replay map" role="region" tabIndex={-1}>
                            <LazyPanel label="Replay map" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading replay map.</div>}><NativeReplay
                              round={nativeRound}
                              payload={native}
                              fileRevision={decodeRound?.fileRevision}
                              matchId={selectedMatch?.id ?? null}
                              build={decode.build}
                              mapLabel={decode.map}
                              time={nativeTime}
                              onTime={handleManualTime}
                              playing={nativePlaying}
                              onPlaying={setNativePlaying}
                              speed={nativeSpeed}
                              onSpeed={setNativeSpeed}
                              floor={floor}
                              onFloor={handleFloorChange}
                              onEventBack={handleBackToEvent}
                              focus={nativeFocus ?? player}
                              onFocus={handleFocusOnMap}
                              highlight={nativeHighlight}
                              locatedEvent={locatedEvent}
                              manualSeek={manualSeek}
                              plantReveal={plantReveal?.round === nativeRound ? plantReveal : null}
                              onManualSeek={markManualSeek}
                              setupCue={setupCueSeed && decode?.id === setupCueSeed.matchId &&
                                nativeRound?.number === setupCueSeed.round &&
                                decodeRound?.fileRevision === setupCueSeed.revision &&
                                (setupCueSeed.player ?? null) === (player ?? null) &&
                                setupCueRouteMatches(setupCueSeed, parseReviewLink(window.location.hash),
                                  reviewHistory.entryId(window.location.hash))
                                ? { key: setupCueSeed.key, eventIndex: setupCueSeed.eventIndex,
                                    eventT: setupCueSeed.eventT, candidate: setupCueSeed.candidate,
                                    onApplied: () => setSetupCueSeed(previous =>
                                      previous?.key === setupCueSeed.key ? null : previous) }
                                : null}
                              setupReview={setupReview}
                              setupView={setupViewSeed && setupViewSeed.round === decodeRound ? {
                                key: setupViewSeed.key, view: setupViewSeed.view, fit: setupViewSeed.fit,
                                onApplied: () => setSetupViewSeed(previous =>
                                  previous?.key === setupViewSeed.key ? null : previous),
                              } : null}
                              onSetupActiveChange={handleSetupActiveChange}
                              finding={selectedFindingItem}
                              chrome={false}
                              display="Native"
                              heatmap={heatmapSettings.on ? heatmapLayer : null}
                              heatmapRegistration={heatCoachingData?.heatmapRegistration ?? null}
                              heatmapOn={heatmapSettings.on}
                              onHeatmapToggle={heatRound ? (on) => handleHeatmapSettings({ ...heatmapSettings, on }) : undefined}
                              heatmapControls={<HeatmapControls settings={heatmapSettings} onChange={handleHeatmapSettings} idPrefix="map-heat" />}
                              transport={<ReplayTransport native={native} round={nativeRound} time={nativeTime} playing={nativePlaying} speed={nativeSpeed}
                                onTime={handleManualTime} onEvent={handleNativeMarker} onPlaying={setNativePlaying} onSpeed={setNativeSpeed} />}
                            /></LazyPanel>
                          </div>
                          <LazyPanel label="Round lab" resetKey={panelScope} fallback={panelLoading}>{decodeRound?.roundLab && <RoundLab key={`${decode.id}:${roundNumber}:${player}`} data={decodeRound.roundLab}
                            selected={nativeFocus ?? player} spatial={annotatedSpatial} time={scrubT} onFocus={handleFocusOnMap} onJump={index => jumpToEvidence(roundIndex, index)}
                            story={coachingRound?.story ?? null} onJumpFinding={handleCoachingJump} />}</LazyPanel>
                          <section className="panel review-timeline" aria-labelledby="review-timeline-title">
                            <header className="panel__head"><div><p className="eyebrow">Round</p><h2 id="review-timeline-title">Timeline</h2></div>
                              <span className="count-chip">{events.length}</span></header>
                            <LazyPanel label="Event timeline" resetKey={panelScope} fallback={panelLoading}><EventTimeline
                              key={timelineRevision}
                              events={events}
                              roster={decodeRound?.players}
                              links={links}
                              resets={resets}
                              selectedIndex={selectedEvent}
                              player={player}
                              eventHealth={(name) => healthForEvent(selectedEvent, name)}
                              onSelect={handleSelectEvent}
                              onOpen={index => { handleSelectEvent(index); focusRoundEvidence(); }}
                            /></LazyPanel>
                          </section>
                        </>
                      ) : (
                        <div className="inline-status replay-viewport__empty">
                          {nativeLoading ? <span role="status"><span className="spinner" aria-hidden="true" />Loading native tracks…</span>
                            : nativeError ? <><span role="alert">Native tracks are unavailable: {nativeError}</span>
                              <button type="button" className="btn btn--ghost" onClick={retryRoundData}>Retry native decode</button></>
                              : <span role="status">No native tracks are available for round {roundNumber}.</span>}
                          <button type="button" className="btn btn--ghost" onClick={browseFloorPlans}>Browse floor plans</button>
                        </div>
                      )}
                    </div>
                  )}

                  {reviewMode === '3D & Aim' && (
                    <div className="review-3d" id="replay-workspace">
                      {requestedTime !== null && nativeLoading ? <div className="inline-status" role="status">Checking the linked round time…</div>
                        : indexedRound !== null ? (
                          <LazyPanel label="Encounter review" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading encounter review…</div>}>
                            <Replay3D key={JSON.stringify([decode.id, indexedRound, decode.files?.[roundIndex], decodeRound?.fileRevision, player, playbackRevision])}
                              matchId={decode.id} round={indexedRound} player={player} event={selectedFeedEvent}
                              decoded={decodeRound} nativeRound={nativeRound} mapSlug={floorMapSlug}
                              file={decode.files?.[roundIndex] ?? null} fileRevision={decodeRound?.fileRevision ?? null}
                              time={reviewCursor} onTime={handleSharedTime}
                              selectedEncounter={aimEncounter}
                              onEncounter={id => navigateReview({ encounter: id })}
                              railHost={aimRailHost}
                              railCollapsed={railCollapsed}
                              floor={floor} onFloor={handleFloorChange} />
                          </LazyPanel>
                        ) : <div className="inline-status">This round has no unique round number in the decode. Choose another round to look up encounters in Aim.</div>}
                    </div>
                  )}

                  {reviewMode === 'Custom Inspect' && decodeRound && (
                    decodeRound.inspectionRevision ? (
                      <LazyPanel label="Custom 3D" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading Custom 3D…</div>}>
                        <CustomInspector key={playbackRevision} matchId={decode.id} round={decodeRound.number}
                          revision={decodeRound.inspectionRevision} initialTick={linkedTick?.round === decodeRound ? linkedTick.tick : null}
                          onTick={handleCustomTick} />
                      </LazyPanel>
                    ) : <div className="inline-status">Select a Custom round to inspect its raw snapshot ticks.</div>
                  )}

                  {reviewMode === 'Team Recap' && (decodeRound ? nativeLoading ? (
                    <div className="inline-status" role="status">Loading round tracks for Team Recap…</div>
                  ) : !nativeRound && nativeError && nativeErrorStatus !== 422 ? (
                    <div className="inline-status" role="alert" data-testid="recap-round-error">
                      <strong>Round {decodeRound.number ?? roundIndex + 1} data could not be loaded.</strong>{' '}
                      {nativeError} The recap needs this round's decoded tracks to know how long it lasted and how it ended, so no timeline is drawn from a guessed length.
                      <button type="button" className="btn btn--ghost" onClick={retryRoundData}>Retry loading round data</button>
                    </div>
                  ) : !nativeRound && !nativeError && indexedRound === null ? (
                    <div className="inline-status" role="status" data-testid="recap-round-ambiguous">
                      <strong>Round {roundIndex + 1} has no unique round number in this decode.</strong>{' '}
                      Two or more selected files report the same round (or none), so Team Recap cannot tell which decoded tracks belong to it. Open the round's file on its own to review it.
                    </div>
                  ) : !nativeRound && !nativeError ? (
                    <div className="inline-status" role="status" data-testid="recap-round-not-loaded">
                      <strong>Round {decodeRound.number ?? roundIndex + 1} data is not {native ? 'in the loaded decode' : 'loaded'}.</strong>{' '}
                      The recap needs this round's decoded tracks to know how long it lasted and how it ended, so no timeline is drawn from a guessed length.
                      {native
                        ? <button type="button" className="btn btn--ghost" onClick={redecodeScope}>Decode these files again</button>
                        : <button type="button" className="btn btn--ghost" onClick={() => void loadNative(decode)}>Load round data</button>}
                    </div>
                  ) : (
                    <LazyPanel label="3D Team Recap" resetKey={panelScope} fallback={<div className="inline-status" role="status">Loading 3D Team Recap…</div>}>
                      <TeamRecap key={`${decode.id}:${roundIndex}:${playbackRevision}:${nativeRound ? native?.cacheKey ?? 'native' : 'feed'}`}
                        decoded={decodeRound} round={nativeRound} native={nativeRound ? native : null}
                        mapLabel={decode.map} match={decode.name} matchId={decode.id} recorder={decode.recordingPlayer}
                        initialEventIndex={recapSeed?.round === decodeRound ? recapSeed.eventIndex : null}
                        initialTime={reviewCursor}
                        initialSetup={setupSeed && setupSeed.round === nativeRound && setupSeed.at === reviewCursor
                          ? setupSeed.pair.candidate : null}
                        onTime={nativeRound ? handleSharedTime : undefined}
                        story={coachingRound?.story}
                        floor={floor} onFloor={handleFloorChange}
                        seekRequest={recapSeek?.round === decodeRound ? recapSeek : null}
                        loading={nativeLoading} error={nativeError} onRetry={retryRoundData} />
                    </LazyPanel>
                  ) : <p className="inline-status">Choose a decoded round to open its team recap.</p>)}

                  {reviewMode === 'Team' && (
                    <>
                      {review?.teamReview?.schema === 'siege-team-review/1' ? (
                        <LazyPanel label="Team analysis" resetKey={panelScope} fallback={<p className="inline-status" role="status">Loading team analysis…</p>}><TeamBriefing key={`${decode.id}:${player}`} review={review.teamReview} coaching={coaching}
                          coachingStatus={coaching ? 'No native trade or spacing measurements match these rounds.'
                            : nativeLoading || (native && !currentCoaching) ? 'Loading native trade and spacing evidence…'
                              : 'Native trade and spacing evidence is unavailable. You can still review opening picks and round results.'}
                          player={player} selectedRound={roundNumber} onSelectRound={handleSelectCoachingRound}
                          onJump={(number, sourceIndex) => jumpToEvidence(roundIndexFor(number), sourceIndex)} onDeath={handleTeamDeath}
                          onSeekFinding={handleCoachingJump} /></LazyPanel>
                      ) : (
                        <p className="inline-status" role="status">{reviewLoading ? `Loading team analysis for ${player}…`
                          : !player ? 'Choose a player to compare their team with the opposition.'
                            : 'Team analysis is unavailable for this selection. Use Replay to inspect the decoded rounds.'}</p>
                      )}
                      {coaching && <LazyPanel label="Team comparison" resetKey={panelScope} fallback={panelLoading}><NativeTeamComparison coaching={coaching}
                        onSelectRound={(number) => { handleSelectRound(roundIndexFor(number), 'Replay'); requestAnimationFrame(() => focusNativeWorkspace()); }} /></LazyPanel>}
                      {review?.stats && <details className="team-briefing-archive" onToggle={onDisclosureToggle('team-stats')}>
                        <summary>Player match statistics and pivotal moments</summary>
                        {detailsMounted('team-stats') && <LazyPanel label="Match briefing" resetKey={panelScope} fallback={panelLoading}><MatchBriefing stats={review.stats} onJump={(moment) => jumpToEvidence(moment.roundIndex, moment.eventIndex)} /></LazyPanel>}
                      </details>}
                    </>
                  )}

                  {reviewMode === 'Notes & evidence' && (
                    <div className="workbench">
                      <LazyPanel label="Practice notebook" resetKey={panelScope} fallback={panelLoading}><PracticeNotebook store={notebook} matchId={selectedMatch?.id ?? null} matchName={selectedMatch?.name ?? null}
                        player={player} currentRound={currentRoundNumber} selectedSourceIndex={selectedSourceIndex} onOpenNote={handleOpenNote} /></LazyPanel>
                      <LazyPanel label="Practice cues" resetKey={panelScope} fallback={panelLoading}><PracticeCues store={cueStore} currentMatchId={selectedMatch?.id ?? decode?.id ?? null}
                        rounds={coaching?.rounds ?? []} onOpenCue={openPracticeCue} unavailableReason={cueUnavailable}
                        onOpenFinding={handleCoachingJump} /></LazyPanel>
                    </div>
                  )}

                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
    {folderDialog}
    </>
  );
}
