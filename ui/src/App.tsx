import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  checkForUpdates, decodeMatch, fetchAppStatus, fetchCoaching, fetchNative, fetchUpdateStatus,
  importEncounter, installUpdate, listMatches, reviewMatch, shutdownApp,
} from './api';
import type {
  AppStatus,
  CoachingFinding,
  CoachingDeath,
  CoachingResponse,
  DecodeEvent,
  DecodeResponse,
  EncounterResponse,
  Insight,
  MatchSummary,
  NativeEvent,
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
  sideTone,
  resultTone,
} from './lib/format';
import {
  findClockResets,
  isInvolved,
  linkEvents,
  type PersonalLink,
} from './lib/replay';
import { usePracticeNotes, type PracticeNote } from './lib/practiceNotes';
import { knownMapName } from './lib/mapLabels';
import { usePracticeCues, type PracticeCue } from './lib/practiceCues';
import { AppHeader, type AppMode } from './components/AppHeader';
import { AssetNotice } from './components/AssetNotice';
import { UpdateNotice } from './components/UpdateNotice';
import { checkMessage, isInstalling, shouldPollUpdate, updateRetryAction } from './lib/update';

const MAX_UPDATE_POLL_FAILURES = 10;
import { ReplayFolderDialog, ReplayFolderSetup } from './components/ReplayFolderSetup';
import { aimHref, isAimHash, parseAimHash, useHash } from './aim/route';
import { isLiveHash } from './live/poller';
import { LiveReview } from './live/LiveReview';
import { isReviewContextLink, parseReviewLink, reviewFileScope, reviewHref, reviewLinkFiles, type ReviewLink, type ReviewMapView, type ReviewWorkspace } from './live/reviewLink';
import { createReviewHistory, type ReviewMoment } from './live/reviewHistory';
import { MatchPicker } from './components/MatchPicker';
import { MatchGallery } from './components/MatchGallery';
import { groupMatches, matchDisplay } from './lib/matchLibrary';
import { nextFileSelection } from './lib/fileSelection';
import { RoundRail, type RoundView } from './components/RoundRail';
import { EventTimeline } from './components/EventTimeline';
import { MatchBriefing } from './components/MatchBriefing';
import { TeamBriefing } from './components/TeamBriefing';
import { PovWatchlist } from './components/PovWatchlist';
import { EventDetail, type EventDetailOverride } from './components/EventDetail';
import { SpatialView } from './components/SpatialView';
import { EncounterPanel } from './components/EncounterPanel';
import { BlueprintView } from './components/BlueprintView';
import { RoundLab } from './components/RoundLab';
import { RoundPlayback } from './components/RoundPlayback';
import { NativeReplay } from './components/NativeReplay';
import { NativeCoaching } from './components/NativeCoaching';
import { OperatorIcon } from './components/OperatorIcon';
import {
  eventPosition, isTrustedEliminationTime, nativeEventForFeed, nativeEventHealth, nativeEventLocation, nativeEventLocationLabel,
  nativeLifeState, roundDuration, sampleAt,
} from './lib/nativeTracks';
import { boundedCursor, cursorForRound, normalizeCursor } from './lib/sharedCursor';
import { stanceAt, timedStance } from './lib/stance';
import { decodedReviewIndex, matchesDecodeSnapshot, reviewScope, verifiedReviewDecode } from './lib/roundReadiness';
import { PracticeNotebook } from './components/PracticeNotebook';
import { PracticeCues } from './components/PracticeCues';
import { EvidenceBadges, NativeEvidenceDisclosure } from './components/EvidenceBadges';
import { MatchStrip, ReplayTransport } from './components/MatchStrip';
import { NativeTeamComparison } from './components/NativeTeamComparison';
import { ErrorBanner } from './components/Feedback';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
} from './components/Icons';

const AimHub = lazy(() => import('./aim/AimHub'));
const Replay3D = lazy(() => import('./components/Replay3D'));
const TeamRecap = lazy(() => import('./roundRecap/TeamRecap'));
const CustomInspector = lazy(() => import('./custom/CustomInspector'));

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
  ['Replay', 'Replay', 'Watch the round and inspect individual events.'],
  ['Team Recap', '3D Team Recap', 'Watch both teams’ eliminations, seek the full round, or download a highlight reel.'],
  ['Custom Inspect', 'Custom 3D', 'Inspect a saved Custom round by raw tick and annotate wall or hatch landmarks.'],
  ['Coaching', 'Coaching', 'Review this player’s positioning, decisions and practice priorities. The full-width map sits above the Findings, Rounds, Spacing, Heatmap and Picks tabs.'],
  ['Team', 'Team analysis', 'Compare first picks, trades and results against the opponents.'],
  ['Notes & evidence', 'Practice notes', 'Revisit saved moments and turn findings into practice.'],
] as const;
type ReviewMode = typeof REVIEW_WORKSPACES[number][0];

const REPLAY_VIEWS = [
  ['Native', 'Watch the round with player heading, trails and event markers.'],
  ['Blueprint', 'Read official floor plans. Tracks appear only where a sheet is registered.'],
  ['Tracks', 'Inspect player paths on a coordinate grid. The grid does not show rooms.'],
  ['3D & aim', 'Replay a short indexed encounter and inspect recorded heading and pitch.'],
] as const;
type MapView = typeof REPLAY_VIEWS[number][0];

// parseReviewLink already normalizes the legacy `deterministic` alias to
// `coaching`; the entry stays only to keep this map total over the slug type.
const WORKSPACE_BY_SLUG: Record<ReviewWorkspace, ReviewMode> = {
  replay: 'Replay', deterministic: 'Coaching', recap: 'Team Recap', custom: 'Custom Inspect',
  coaching: 'Coaching', team: 'Team', notes: 'Notes & evidence',
};
const MAP_VIEW_BY_SLUG: Record<ReviewMapView, MapView> = {
  native: 'Native', blueprint: 'Blueprint', tracks: 'Tracks', aim: '3D & aim',
};
const SLUG_BY_WORKSPACE: Record<ReviewMode, ReviewWorkspace> = {
  Replay: 'replay', 'Team Recap': 'recap',
  'Custom Inspect': 'custom', Coaching: 'coaching', Team: 'team', 'Notes & evidence': 'notes',
};
const SLUG_BY_MAP_VIEW: Record<MapView, ReviewMapView> = {
  Native: 'native', Blueprint: 'blueprint', Tracks: 'tracks', '3D & aim': 'aim',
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
  const appMode: AppMode = isAimHash(hash) ? 'Aim' : isLiveHash(hash) ? 'Live' : hash === '#decode' || (!hash || hash === '#') ? 'Decode' : 'Review';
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

  const [player, setPlayer] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const [roundIndex, setRoundIndex] = useState(0);
  const [timelineRevision, setTimelineRevision] = useState(0);
  const [reviewMode, setReviewMode] = useState<ReviewMode>('Replay');
  const [mapView, setMapView] = useState<MapView>('Native');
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
  const [coachingResult, setCoachingResult] = useState<{ decode: DecodeResponse; native: NativePayload; player: string; data?: CoachingResponse; error?: string } | null>(null);
  const [coachingRetry, setCoachingRetry] = useState(0);
  const [cursor, setCursor] = useState<{ round: DecodeResponse['rounds'][number]; t: number } | null>(null);
  const [nativePlaying, setNativePlaying] = useState(false);
  const [nativeSpeed, setNativeSpeed] = useState(1);
  const [nativeFloor, setNativeFloor] = useState<string | null>(null);
  const [locatedEvent, setLocatedEvent] = useState<NativeEvent | null>(null);
  const [nativeFocus, setNativeFocus] = useState<string | null>(null);
  const [linkedTick, setLinkedTick] = useState<{ round: DecodeResponse['rounds'][number]; tick: number } | null>(null);
  const resumeMoments = useRef(new WeakMap<DecodedRound, ReviewMoment>());
  const [recapSeed, setRecapSeed] = useState<{ round: DecodeResponse['rounds'][number]; eventIndex: number } | null>(null);
  const [evidenceView, setEvidenceView] = useState<'timeline' | 'detail' | 'pov'>('timeline');

  const handleFocusOnMap = useCallback((name: string) => {
    setNativeFocus(name);
    setLocatedEvent(null);
    setNativeFloor(null);
    setNativeHighlight([name]);
  }, []);
  const [nativeHighlight, setNativeHighlight] = useState<string[]>([]);
  const [selectedFinding, setSelectedFinding] = useState<string | null>(null);
  const [narrowViewport, setNarrowViewport] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches,
  );

  const notebook = usePracticeNotes();
  const cueStore = usePracticeCues();

  const decodeSeq = useRef(0);
  const inventorySeq = useRef(0);
  const openedReviewLink = useRef<string | null>(null);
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

  const loadMatches = useCallback(async () => {
    const sequence = ++inventorySeq.current;
    setMatchesLoading(true);
    setMatchesError(null);
    try {
      const data = await listMatches();
      if (sequence !== inventorySeq.current) return null;
      setMatches(data.matches);
      setSelectedMatchId((previous) => {
        if (previous && data.matches.some((match) => match.id === previous)) return previous;
        return groupMatches(data.matches)[0]?.[1][0]?.id ?? null;
      });
      return data.matches;
    } catch (error) {
      if (sequence === inventorySeq.current) setMatchesError(errorMessage(error));
      return null;
    } finally {
      if (sequence === inventorySeq.current) setMatchesLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchAppStatus()
      .then((status) => {
        if (!active) return;
        setAppStatus(status);
        setAppStatusError(null);
      })
      .catch((error) => {
        if (active) setAppStatusError(errorMessage(error));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetchUpdateStatus()
      .then((status) => { if (active) setUpdateStatus(status); })
      .catch(() => { /* an older service without the update route just hides the notice */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!updateStatus) return;
    if (!isInstalling(updateStatus.state) && !shouldPollUpdate(updateStatus)) return;
    if (updatePollFailures >= MAX_UPDATE_POLL_FAILURES) return;
    // Poll quickly during download/verify, and also while the startup check is
    // still idle/checking so a completed check can reveal the banner. A failed
    // poll schedules another attempt (bounded) instead of stopping for good.
    let active = true;
    const delay = isInstalling(updateStatus.state) ? 1000 : 2000;
    const timer = window.setTimeout(() => {
      fetchUpdateStatus()
        .then((next) => {
          if (!active) return;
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
    if (appMode !== 'Review' && appMode !== 'Decode') return;
    if (appMode === 'Review' && openedReviewLink.current === hash) return;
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
    setCoachingResult(null);
    setCursor(null);
    setNativePlaying(false);
    setNativeFloor(null);
    setNativeFocus(null);
    setNativeHighlight([]);
    setSelectedFinding(null);
    setLinkedTick(null);
    setRecapSeed(null);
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
      const data = await reviewMatch(decoded.id, name);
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
    try {
      const data = await fetchNative(decoded.id);
      if (sequence !== nativeSeq.current) return;
      if (!matchesDecodeSnapshot(decoded, data.fileRevisions)) throw new Error('The service is no longer reviewing this exact decode. Reopen the selected replay files.');
      setNative(data);
      setNativeFocus((previous) => previous ?? data.match.recordingPlayer ?? data.players[0]?.name ?? null);
    } catch (error) {
      if (sequence !== nativeSeq.current) return;
      setNativeError(errorMessage(error));
    } finally {
      if (sequence === nativeSeq.current) setNativeLoading(false);
    }
  }, []);

  const currentCoaching = coachingResult && coachingResult.decode === decode && coachingResult.player === player && coachingResult.native === native
    ? coachingResult : null;
  const coaching = currentCoaching?.data;
  useEffect(() => {
    if (!decode || !native || selectedMatch?.id !== decode.id || !player) return;
    let active = true;
    const key = { decode, native, player };
    setCoachingResult(null);
    fetchCoaching(decode.id, player)
      .then((data) => {
        if (!active) return;
        if (!matchesDecodeSnapshot(decode, data.fileRevisions)) throw new Error('The service is no longer reviewing this exact decode. Reopen the selected replay files.');
        setCoachingResult({ ...key, data });
      })
      .catch((error) => { if (active) setCoachingResult({ ...key, error: errorMessage(error) }); });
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
    try {
      if (target?.invalidScope) throw new Error('This link does not name a valid replay file scope or revision.');
      const data = await decodeMatch(selectedMatch.id, files, target?.revision,
        { revisionFile: target?.revisionFile, currentOnly });
      if (sequence !== decodeSeq.current || requestHash !== window.location.hash) return;
      const decodedFiles = data.files ?? files;
      // The service has exactly one latest snapshot per match, even if other
      // scopes still have parser cache entries.
      setMatches(previous => previous?.map(match => match.id === selectedMatch.id ? {
        ...match,
        decodedFiles,
        changedFiles: [],
        reviewRounds: decodedFiles.length,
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
        if (target.mapView) setMapView(MAP_VIEW_BY_SLUG[target.mapView]);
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
          mapView: SLUG_BY_MAP_VIEW[mapView],
        });
        // Mark the route we just generated. Otherwise the hash effect below
        // treats it as an external deep link and decodes the whole match again.
        openedReviewLink.current = nextHash;
        window.location.hash = nextHash;
      }
    } catch (error) {
      if (sequence !== decodeSeq.current) return;
      setDecodeError(errorMessage(error));
      if (currentOnly) void loadMatches();
    } finally {
      if (sequence === decodeSeq.current) setDecoding(false);
    }
  }, [decode, loadMatches, loadNative, loadReview, mapView, resetDecodedState, reviewHistory, reviewMode, selectedFiles, selectedMatch]);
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
    workspace?: ReviewMode; mapView?: MapView; roundIndex?: number;
    eventIndex?: number | null; t?: number | null; player?: string | null; tick?: number | null;
    encounter?: number | null;
  }): string | null {
    if (!decode) return null;
    const rounds = decode.rounds;
    const nextIndex = partial?.roundIndex ?? roundIndex;
    const entry = rounds[nextIndex];
    if (!entry) return null;
    const number = roundNumberAt(entry, nextIndex);
    const nextWorkspace = partial?.workspace ?? reviewMode;
    const nextMapView = partial?.mapView ?? mapView;
    const sameRound = nextIndex === roundIndex;
    const nextPlayer = partial?.player !== undefined ? partial.player : player;
    const samePerspective = sameRound && nextPlayer === player;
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
      mapView: SLUG_BY_MAP_VIEW[nextMapView],
      eventIndex,
      noEvent: nextWorkspace !== 'Team Recap' && eventIndex === null,
      t: partial?.t !== undefined ? partial.t : moments?.t ?? (sameRound ? reviewCursor : null),
      tick: entry.inspectionRevision ? partial?.tick ?? moments?.tick ?? (linkedTick?.round === entry ? linkedTick.tick : null) : null,
      encounter: partial?.encounter !== undefined ? partial.encounter
        : samePerspective && typeof aimEncounter === 'number' ? aimEncounter : null,
      invalidEncounter: partial?.encounter === undefined && samePerspective && aimEncounter === 'invalid',
    });
  }

  const navigateReview = (partial?: Parameters<typeof reviewScopeHref>[0]) => {
    if (partial && (openedReviewLink.current !== window.location.hash || !parseReviewLink(window.location.hash))) return;
    const href = reviewScopeHref(partial);
    if (!href) return;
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
      return;
    }
    if (partial && ((partial.roundIndex ?? roundIndex) !== roundIndex || (partial.player ?? player) !== player)) {
      setNativeHighlight([]);
      setSelectedFinding(null);
      setLocatedEvent(null);
      setNativeFloor(null);
    }
    const link = parseReviewLink(href);
    try { window.history.pushState(null, '', href); } catch { window.location.hash = href; return; }
    if (link && decode) applyReviewRoute(link, decode, partial?.roundIndex ?? roundIndex, href, partial ?? {});
    // Keep the selected surface mounted during this same-document transition.
    // The native hashchange still handles links and browser traversal.
    window.dispatchEvent(new Event('hashchange'));
  };

  function applyReviewRoute(link: ReviewLink, data: DecodeResponse, index: number, incomingHash: string,
    partial?: Parameters<typeof reviewScopeHref>[0]) {
    const round = data.rounds[index];
    const context = isReviewContextLink(link);
    const nextPlayer = link.player && data.players.includes(link.player) ? link.player : player;
    const changedPlayer = nextPlayer !== player;
    const changedRound = index !== roundIndex;
    const workspace = link.workspace ? WORKSPACE_BY_SLUG[link.workspace] : link.recap ? 'Team Recap' : context ? reviewMode : 'Replay';
    const view = link.mapView ? MAP_VIEW_BY_SLUG[link.mapView] : context ? mapView : 'Native';
    const restored = partial ? null : reviewHistory.restore(incomingHash, routeScope(data, index, nextPlayer));
    const elapsed = restored ? restored.t : link.t;
    const tick = restored ? restored.tick : link.tick;

    setNativePlaying(false);
    if (!partial) {
      setNativeHighlight([]);
      setSelectedFinding(null);
      setLocatedEvent(null);
      setNativeFloor(null);
    }
    if (changedPlayer) {
      setPlayer(nextPlayer);
      setNativeFocus(nextPlayer);
      if (nextPlayer) void loadReview(data, nextPlayer);
    }
    setReviewMode(workspace);
    setMapView(view);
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
    if (!partial || changedRound || changedPlayer || workspace !== reviewMode || view !== mapView
      || partial.t !== undefined || partial.eventIndex !== undefined) setPlaybackRevision(previous => previous + 1);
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
    if (isReviewContextLink(link) && decode && selectedMatch && verifiedReviewDecode(decode, selectedMatch, decode.files ?? [])) {
      applyReviewRouteRef.current(link, decode, roundIndex, hash);
      return;
    }
    openedReviewLink.current = hash;
    setReviewMode(link.workspace ? WORKSPACE_BY_SLUG[link.workspace] : link.recap ? 'Team Recap' : 'Replay');
    setMapView(link.mapView ? MAP_VIEW_BY_SLUG[link.mapView] : 'Native');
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
  const replayHasTracks = useMemo(() => Boolean(nativeRound?.players.some(({ name }) =>
    nativeRound.tracks[name]?.some(([t, x, y, z]) => Number.isFinite(t) && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)),
  )), [nativeRound]);
  const coachingRound = coaching?.rounds.find((entry) => entry.number === currentRoundNumber);
  const selectedFindingItem = coachingRound?.findings.find((entry) => entry.id === selectedFinding) ?? null;
  const cueRevisionFor = (number: number) => {
    const index = decode?.rounds.findIndex(round => round.number === number) ?? -1;
    const file = index >= 0 ? decode?.files?.[index] : undefined;
    const hashes = native?.provenance?.fileHashes as Record<string, string> | undefined;
    return file && hashes?.[file] ? `file:${hashes[file]}` : undefined;
  };
  const cueRoundRevision = cueRevisionFor(currentRoundNumber);
  const cueContext = useMemo(() => {
    const activePlayer = coaching?.player ?? player ?? '';
    const side = coachingRound?.playerStats[activePlayer]?.side
      ?? coachingRound?.teamStats.find((team) => team.players.includes(activePlayer))?.side
      ?? null;
    return {
      matchId: selectedMatch?.id ?? decode?.id ?? '',
      matchName: selectedMatch?.name ?? decode?.name ?? '',
      map: knownMapName(decode?.map) ?? decode?.map ?? null,
      player: activePlayer,
      side,
      site: decodeRound?.site ?? reviewRound?.site ?? null,
      revision: cueRoundRevision,
    };
  }, [coaching?.player, coachingRound, cueRoundRevision, decode?.id, decode?.map, decode?.name, decodeRound?.site, player, reviewRound?.site, selectedMatch?.id, selectedMatch?.name]);
  const nativeDuration = nativeRound ? roundDuration(nativeRound) : 0;
  const activeLink = parseReviewLink(hash);
  const showGallery = appMode === 'Review' && (!decode || hash === '#review'
    || (activeLink !== null && (activeLink.matchId !== decode.id || openedReviewLink.current !== hash)));
  const nativeVisible = appMode === 'Review' && !showGallery && Boolean(nativeRound)
    && (reviewMode === 'Coaching'
      || (reviewMode === 'Replay' && replayHasTracks && mapView !== '3D & aim'));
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
      setNativeFloor(pending.floor);
      setLocatedEvent(pending.event ?? null);
    } else {
      setLocatedEvent(null);
      setNativeHighlight([]);
      setNativeFloor(null);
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
    setLinkedTick(previous => previous?.round === decodeRound ? previous : null);
  }, [decodeRound]);
  useEffect(() => {
    setNativePlaying(false);
  }, [decodeRound, appMode, reviewMode, mapView]);
  useEffect(() => {
    if (reviewMode !== 'Team Recap') setRecapSeed(null);
  }, [reviewMode]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)');
    const update = () => setNarrowViewport(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!nativeVisible) {
      setNativePlaying(false);
      return;
    }
    if (!nativePlaying || !nativeRound) return;
    let previous: number | null = null;
    let frame = 0;
    const tick = (now: number) => {
      if (previous !== null) {
        // Advance from the shared cursor, not a private copy: a timeline click
        // or ±5 s during playback keeps playing from the new time.
        const time = Math.min(nativeDuration, nativeTimeRef.current + ((now - previous) * nativeSpeed) / 1000);
        setNativeTime(time);
        if (time >= nativeDuration) {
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
  }, [nativePlaying, nativeSpeed, nativeRound, nativeDuration, nativeVisible, setNativeTime, reviewMode, mapView]);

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


  const rounds = useMemo<RoundView[]>(() => {
    if (decode) {
      return decode.rounds.map((entry, index) => {
        const number = typeof entry.number === 'number' ? entry.number : index + 1;
        const entryReview = reviewByNumber.get(number);
        const entryPlayer = normalizePlayers(entry.players).find(
          (candidate) => candidate.name === player,
        );
        return {
          index,
          number,
          site: entryReview?.site ?? entry.site ?? null,
          side: entryReview?.side ?? entryPlayer?.side ?? null,
          operator: entryReview?.operator ?? entryPlayer?.operator ?? null,
          won: entryReview?.won ?? null,
          score: entryReview?.score ? scoreLabel(entryReview.score) : null,
          kills: entryReview ? (entryReview.kills ?? 0) : null,
          deaths: entryReview ? (entryReview.deaths ?? 0) : null,
          reviewed: Boolean(entryReview),
        };
      });
    }
    if (review) {
      return review.rounds.map((entry, index) => ({
        index,
        number: entry.round,
        site: entry.site ?? null,
        side: entry.side ?? null,
        operator: entry.operator ?? null,
        won: entry.won ?? null,
        score: scoreLabel(entry.score),
        kills: entry.kills ?? 0,
        deaths: entry.deaths ?? 0,
        reviewed: true,
      }));
    }
    return [];
  }, [review, reviewByNumber, decode, player]);

  useEffect(() => {
    if (rounds.length === 0) return;
    setRoundIndex((previous) => clamp(previous, 0, rounds.length - 1));
  }, [rounds.length]);

  useEffect(() => {
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      if (appMode !== 'Review' || showGallery) return;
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
        setNativeTime((previous) =>
          clamp(previous + (nativeEvent.key === 'ArrowRight' ? step : -step), 0, nativeDuration),
        );
        return;
      }
      if (/^[1-9]$/.test(nativeEvent.key)) {
        const targetIndex = Number(nativeEvent.key) - 1;
        if (targetIndex < rounds.length) {
          nativeEvent.preventDefault();
          handleSelectRound(targetIndex);
        }
        return;
      }
      if (nativeActive && (nativeEvent.key === 'f' || nativeEvent.key === 'F')) {
        const choices = [...document.querySelectorAll<HTMLButtonElement>(
          '#replay-native-map .native-floor-bar__choices button, #native-workspace .native-floor-bar__choices button',
        )];
        if (!choices.length) return;
        nativeEvent.preventDefault();
        const current = choices.findIndex((button) => button.getAttribute('aria-pressed') === 'true');
        choices[(current + 1) % choices.length].click();
        return;
      }
      if (nativeEvent.key === 'ArrowLeft' || nativeEvent.key === 'ArrowRight') {
        if (rounds.length === 0) return;
        nativeEvent.preventDefault();
        handleSelectRound(clamp(roundIndex + (nativeEvent.key === 'ArrowRight' ? 1 : -1), 0, rounds.length - 1));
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
    if (index < 0 || index >= rounds.length || (index === roundIndex && workspace === reviewMode)) return;
    navigateReview({ roundIndex: index, workspace });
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
      setNativeFloor(floor);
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
      ...(time !== null ? { t: time, mapView: 'Native' } : {}) });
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
    setNativeFloor(null);
    setSelectedFinding(null);
    setNativeHighlight([]);
    setLocatedEvent({ ...event });
  };

  const handleNativeMarker = (event: NativeEvent) => {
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

  const showSelectedEventOnMap = () => {
    if (!selectedNativeEvent || !selectedEventFloor || boundedCursor(eventElapsed(selectedNativeEvent), nativeDuration) === null) return;
    navigateReview({ mapView: 'Native', t: selectedNativeEvent.t });
    setNativeFloor(null);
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
    navigateReview({ mapView: 'Blueprint' });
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
    setEvidenceView('detail');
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

  // The map sits at the top of the stacked Coaching workspace at every width,
  // so jumps land on it, below the sticky header.
  const focusNativeWorkspace = () => {
    const destination = document.getElementById('native-workspace');
    if (!destination) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const headerBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    destination.focus({ preventScroll: true });
    window.scrollTo({
      top: window.scrollY + destination.getBoundingClientRect().top - headerBottom - 8,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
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
    navigateReview({ workspace: 'Coaching', roundIndex: targetIndex, player: nextPlayer,
      ...(t !== null ? { t } : {}) });
    setSelectedFinding(item.category === 'positioning' ? null : item.id);
    placeNativeJump(targetIndex, targetRound, players, floor);
    requestAnimationFrame(() => focusNativeWorkspace());
  };

  const cueUnavailable = (cue: PracticeCue) => {
    if (!coaching || !native) return 'Coaching data is not ready.';
    const target = nativeRoundFor(roundIndexFor(cue.round));
    if (!target || roundIndexFor(cue.round) < 0) return 'This round is not in the current decode.';
    if (cue.revision && cue.revision !== (cue.revision.startsWith('file:') ? cueRevisionFor(cue.round) : native.cacheKey)) return 'The saved replay revision could not be verified for this cue.';
    if (!decode?.players.includes(cue.player)) return 'The saved player is not available in this decode.';
    if (cue.eventId && !nativeEventFor(target, cue.eventId)) return 'The saved source event is unavailable.';
    return null;
  };
  const openPracticeCue = (cue: PracticeCue) => {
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
    navigateReview({ workspace: 'Replay', mapView: 'Native', roundIndex: index, t, encounter: null,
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

  const matchPicker = (
    <MatchPicker
      matches={matches}
      loading={matchesLoading}
      error={matchesError}
      selected={selectedMatch}
      selectedFiles={selectedFiles}
      decoding={decoding}
      decodeError={decodeError}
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
      onIndexed={() => void loadMatches()}
    />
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
          <LiveReview />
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
            <Suspense fallback={<div className="aim-page"><div className="aim-skel aim-skel--title" /></div>}>
              <AimHub />
            </Suspense>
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
        {decode ? <><EvidenceBadges native={native} /><a className="btn btn--ghost" href={aimTrendsHref}>Aim trends ↗</a></> : undefined}
      </AppHeader>
      {updateNotice}
      <AssetNotice initial={appStatus?.assets ?? null} />

      <div className={`layout layout--workspace${decode && appMode === 'Review' ? '' : ' layout--library'}`}>
        <main className="main" id="main">
          {showGallery ? (
            <MatchGallery matches={matches} loading={matchesLoading} pending={decoding} error={decodeError ?? matchesError} />
          ) : !decode || appMode === 'Decode' ? (
            <div className="welcome welcome--library">
              <div className="welcome__brand">
                <p className="eyebrow">Replay library</p>
                <h1>{appMode === 'Decode' ? 'Decode Maps' : 'Open a saved match'}</h1>
                <p className="welcome__lede">Choose a match and its saved rounds. Open review-ready files or decode the selected files.</p>
              </div>

              {matchPicker}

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
              <div className="review-context" role="group" aria-label="Current match and player">
                <label>Match
                  <select value={selectedMatch?.id ?? ''} onChange={(event) => {
                    const match = matches?.find((item) => item.id === event.currentTarget.value);
                    if (match) {
                      reviewHistory.checkpoint();
                      setNativePlaying(false);
                      window.location.hash = reviewHref({ matchId: match.id });
                    }
                  }}>
                    {!selectedMatch && <option value="">Choose a match</option>}
                     {groupMatches(matches ?? []).map(([day, entries]) => <optgroup key={day} label={day}>
                       {entries.map(match => <option key={match.id} value={match.id}>{matchDisplay(match)} · {match.files.length} R</option>)}
                     </optgroup>)}
                  </select>
                </label>
                 <a className="btn btn--ghost" href="#review">Browse matches</a>
                <label>Review player
                  <select value={player ?? ''} onChange={(event) => handlePickPlayer(event.target.value)} disabled={!decode.players.length}>
                    {!player && <option value="">No player available</option>}
                    {decode.players.map((name) => <option key={name} value={name}>
                      {name}{name === decode.recordingPlayer ? ' · recorder' : ''}{roster.length && !roster.some((member) => member.name === name) ? ' · absent this round' : ''}
                    </option>)}
                  </select>
                </label>
                <span className="review-context__round">Round {roundNumber}{siteValue ? ` · ${siteValue}` : ''}</span>
              </div>
              {native && nativeRound ? (
                <MatchStrip
                  native={native}
                  round={nativeRound}
                  rounds={rounds}
                  roundIndex={roundIndex}
                  time={nativeTime}
                  playing={nativePlaying}
                  speed={nativeSpeed}
                  cursorTime={reviewMode === 'Custom Inspect' ? null : reviewCursor}
                  onSelectRound={handleSelectRound}
                  onTime={setNativeTime}
                  onEvent={handleNativeMarker}
                  onPlaying={setNativePlaying}
                  onSpeed={setNativeSpeed}
                  active={false}
                />
              ) : null}
              {!(native && nativeRound) ? (
              <div>
              <section className="round-hero" aria-label={`Round ${roundNumber} overview`}>
                <div className="round-hero__main">
                  <p className="eyebrow">Round {roundNumber}</p>
                  <h2>{siteValue || 'Site not reported by decode'}</h2>
                  <div className="round-hero__chips">
                    <span className={`chip chip--side chip--side-${sideTone(sideValue)}`}>
                      <span className={`side-dot side-dot--${sideTone(sideValue)}`} />
                      {sideLabel(sideValue)}
                    </span>
                    <span className="chip">{operatorLabel(operatorValue)}</span>
                    {playerAbsentInRound ? (
                      <span className="chip chip--warn">POV absent this round</span>
                    ) : (
                      <span className={`chip chip--${resultTone(reviewRound?.won)}`}>
                        {review
                          ? reviewRound?.won === true
                            ? 'Won'
                            : reviewRound?.won === false
                              ? 'Lost'
                              : 'Outcome unknown'
                          : 'Review loading…'}
                      </span>
                    )}
                    {activeScore ? <span className="chip chip--score">{activeScore}</span> : null}
                    {reviewRound?.attack_spawn ? (
                      <span className="chip chip--wide" title={reviewRound.attack_spawn}>
                        Attack spawn · {reviewRound.attack_spawn}
                      </span>
                    ) : null}
                  </div>
                  <div className="pov-line">
                    <span className="pov-line__label">POV</span>
                    <strong>{player ?? 'No player selected'}</strong>
                    {player && player === decode.recordingPlayer ? (
                      <span className="tag tag--pov">REC</span>
                    ) : null}
                    <span className="pov-line__op operator-lockup"><OperatorIcon operator={operatorValue} />{operatorLabel(operatorValue)}</span>
                    {playerAbsentInRound ? (
                      <span className="tag tag--warn">absent from round</span>
                    ) : null}
                  </div>
                </div>
                <div className="round-hero__nav">
                  <button
                    type="button"
                    className="btn btn--ghost btn--icon"
                    onClick={() => handleSelectRound(roundIndex - 1)}
                    disabled={roundIndex <= 0}
                    aria-label="Previous round"
                  >
                    <ChevronLeftIcon />
                  </button>
                  <span className="round-hero__count">
                    {roundIndex + 1} / {rounds.length}
                  </span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--icon"
                    onClick={() => handleSelectRound(roundIndex + 1)}
                    disabled={roundIndex >= rounds.length - 1}
                    aria-label="Next round"
                  >
                    <ChevronRightIcon />
                  </button>
                </div>
              </section>

              <RoundRail
                rounds={rounds}
                selectedIndex={roundIndex}
                reviewReady={review !== null}
                 onSelect={handleSelectRound}
              />
              </div>
              ) : null}

              {reviewError ? (
                <ErrorBanner
                  title={`Review failed for ${player ?? 'the selected player'}`}
                  message={reviewError}
                  action={
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => {
                        if (decode && player) void loadReview(decode, player);
                      }}
                    >
                      Retry review
                    </button>
                  }
                />
              ) : null}

              <div className="review-workspaces">
                <nav className="review-modes" aria-label="Review workspace">
                  {REVIEW_WORKSPACES.map(([mode, label, hint]) => mode === 'Custom Inspect' && !decodeRound?.customInspection ? null : <button key={mode}
                    type="button" className="btn btn--ghost" aria-pressed={reviewMode === mode}
                    aria-describedby={reviewMode === mode ? 'review-workspace-hint' : undefined}
                    title={hint} onClick={() => {
                      if (mode === reviewMode) return;
                      navigateReview({ workspace: mode });
                    }}>{label}</button>)}
                </nav>
                <p className="workspace-hint" id="review-workspace-hint">{REVIEW_WORKSPACES.find(([mode]) => mode === reviewMode)?.[2]}</p>
              </div>
              {invalidTime && <p className="inline-status" role="status">The linked elapsed time is outside this round’s supported playback range.</p>}

              {reviewMode === 'Custom Inspect' && decodeRound && (
                decodeRound.inspectionRevision ? (
                  <Suspense fallback={<div className="inline-status" role="status">Loading Custom 3D…</div>}>
                    <CustomInspector key={playbackRevision} matchId={decode.id} round={decodeRound.number}
                      revision={decodeRound.inspectionRevision} initialTick={linkedTick?.round === decodeRound ? linkedTick.tick : null}
                      onTick={handleCustomTick} />
                  </Suspense>
                ) : <div className="inline-status">Select a Custom round to inspect its raw snapshot ticks.</div>
              )}
              {reviewMode === 'Team Recap' && (decodeRound ? nativeLoading ? (
                <div className="inline-status" role="status">Loading round tracks for Team Recap…</div>
              ) : (
                <Suspense fallback={<div className="inline-status" role="status">Loading 3D Team Recap…</div>}>
                  <TeamRecap key={`${decode.id}:${roundIndex}:${playbackRevision}:${nativeRound ? native?.cacheKey ?? 'native' : 'feed'}`}
                    decoded={decodeRound} round={nativeRound} native={nativeRound ? native : null}
                     mapLabel={decode.map} match={decode.name} matchId={decode.id} recorder={decode.recordingPlayer}
                    initialEventIndex={recapSeed?.round === decodeRound ? recapSeed.eventIndex : null}
                    initialTime={reviewCursor}
                    onTime={nativeRound ? handleSharedTime : undefined}
                    story={coachingRound?.story}
                    loading={nativeLoading} error={nativeError} onRetry={() => void loadNative(decode)} />
                </Suspense>
              ) : <p className="inline-status">Choose a decoded round to open its team recap.</p>)}

              {reviewMode === 'Coaching' && (
                <div className="native-workspace"
                  id="native-workspace" role="region" aria-label="Replay map and finding" tabIndex={-1}>
                  {nativeLoading ? (
                    <div className="inline-status" role="status">
                      <span className="spinner" aria-hidden="true" />
                      Decoding native tracks and coaching evidence on the local service.
                    </div>
                  ) : nativeError ? (
                    <ErrorBanner
                      title="Native decode failed"
                      message={nativeError}
                      action={
                        <button type="button" className="btn btn--ghost"
                          onClick={() => { if (decode && selectedMatch?.id === decode.id) void loadNative(decode); }}>
                          Retry native decode
                        </button>
                      }
                    />
                  ) : native && nativeRound ? (
                    <>
                      <NativeReplay
                        round={nativeRound}
                        payload={native}
                        matchId={selectedMatch?.id ?? null}
                        build={decode?.build}
                        mapLabel={decode?.map}
                        time={nativeTime}
                        onTime={setNativeTime}
                        playing={nativePlaying}
                        onPlaying={setNativePlaying}
                        speed={nativeSpeed}
                        onSpeed={setNativeSpeed}
                        floor={nativeFloor}
                        onFloor={setNativeFloor}
                         focus={nativeFocus ?? player}
                         onFocus={handleFocusOnMap}
                        highlight={nativeHighlight}
                        locatedEvent={locatedEvent}
                        finding={selectedFindingItem}
                         chrome={false}
                         transport={<ReplayTransport native={native} round={nativeRound} time={nativeTime} playing={nativePlaying} speed={nativeSpeed}
                           onTime={setNativeTime} onEvent={handleNativeMarker} onPlaying={setNativePlaying} onSpeed={setNativeSpeed} />}
                      />
                      {coaching && coachingRound && (
                        <NativeCoaching
                          payload={native}
                          coaching={coaching}
                          round={coachingRound}
                          player={coaching.player}
                          time={nativeTime}
                          onSelectRound={handleSelectCoachingRound}
                           onJump={handleCoachingJump}
                           onSeekTime={value => { setNativeTime(value); setNativePlaying(false); }}
                          focusPlayer={nativeFocus ?? player}
                           onFocusPlayer={handleFocusOnMap}
                          selectedFinding={selectedFinding}
                          onSelectFinding={(finding) => handleCoachingJump(finding)}
                          cueStore={cueStore}
                          cueContext={cueContext}
                        />
                      )}
                      {currentCoaching?.error ? (
                        <ErrorBanner title="Coaching failed" message={currentCoaching.error}
                          action={<button type="button" className="btn btn--ghost" onClick={() => setCoachingRetry((n) => n + 1)}>Retry coaching</button>} />
                      ) : !player ? <p className="native-coach-status">Pick a player to load coaching.</p>
                        : !currentCoaching ? <p className="native-coach-status" role="status">Loading coaching for {player}…</p>
                        : !coachingRound ? <p className="native-coach-status">Coaching is unavailable for this round.</p> : null}
                    </>
                  ) : (
                    <p className="native-coach-status">No native tracks are available for this round.</p>
                  )}
                </div>
              )}

              {reviewMode === 'Team' && (
                <>
                  {review?.teamReview?.schema === 'siege-team-review/1' ? (
                    <TeamBriefing key={`${decode.id}:${player}`} review={review.teamReview} coaching={coaching}
                      coachingStatus={coaching ? 'No native trade or spacing measurements match these rounds.'
                        : nativeLoading || (native && !currentCoaching) ? 'Loading native trade and spacing evidence…'
                          : 'Native trade and spacing evidence is unavailable. You can still review opening picks and round results.'}
                      player={player} selectedRound={roundNumber} onSelectRound={handleSelectCoachingRound}
                      onJump={(number, sourceIndex) => jumpToEvidence(roundIndexFor(number), sourceIndex)} onDeath={handleTeamDeath}
                      onSeekFinding={handleCoachingJump} />
                  ) : (
                    <p className="inline-status" role="status">{reviewLoading ? `Loading team analysis for ${player}…`
                      : !player ? 'Choose a player to compare their team with the opposition.'
                        : 'Team analysis is unavailable for this selection. Use Replay to inspect the decoded rounds.'}</p>
                  )}
                  {coaching && <NativeTeamComparison coaching={coaching}
                    onSelectRound={(number) => {
                      handleSelectRound(roundIndexFor(number), 'Coaching');
                      // The clicked button unmounts with Team analysis; move focus to the map.
                      requestAnimationFrame(() => focusNativeWorkspace());
                    }} />}
                  {review?.stats && <details className="team-briefing-archive">
                    <summary>Player match statistics and pivotal moments</summary>
                    <MatchBriefing stats={review.stats} onJump={(moment) => jumpToEvidence(moment.roundIndex, moment.eventIndex)} />
                  </details>}
                </>
              )}

              {reviewMode === 'Replay' && (
              <div className="replay-desk" id="replay-workspace">
                <div className="workbench__column">
                  <div className="replay-views">
                    <div className="review-modes" role="group" aria-label="Replay display">
                      {REPLAY_VIEWS.map(([view, hint]) => <button key={view} type="button" className="btn btn--ghost"
                        aria-pressed={mapView === view} aria-controls="replay-viewport" aria-describedby={mapView === view ? 'replay-view-hint' : undefined}
                        title={hint} onClick={() => {
                          if (view === mapView) return;
                           navigateReview({ mapView: view });
                        }}>{view}</button>)}
                    </div>
                    <div className="workspace-hint replay-views__hint" id="replay-view-hint">
                      {REPLAY_VIEWS.map(([view, hint]) => <span key={view} aria-hidden={mapView !== view}
                        style={mapView === view ? undefined : { visibility: 'hidden' }}>{hint}</span>)}
                    </div>
                  </div>
                  <div className="replay-viewport" id="replay-viewport" role="region" aria-label={`${mapView} replay display`} tabIndex={-1}>
                   {mapView === '3D & aim' ? requestedTime !== null && nativeLoading ? (
                     <div className="inline-status" role="status">Checking the linked round time…</div>
                   ) : indexedRound !== null ? (
                    <Suspense fallback={<div className="inline-status" role="status">Loading encounter review…</div>}>
                      <Replay3D key={JSON.stringify([decode.id, indexedRound, decode.files?.[roundIndex], decodeRound?.fileRevision, player, playbackRevision])}
                        matchId={decode.id} round={indexedRound} player={player} event={selectedFeedEvent}
                        file={decode.files?.[roundIndex] ?? null} fileRevision={decodeRound?.fileRevision ?? null}
                        time={reviewCursor} onTime={handleSharedTime}
                        selectedEncounter={aimEncounter}
                        onEncounter={id => navigateReview({ encounter: id })} />
                    </Suspense>
                  ) : <div className="inline-status">This round has no unique round number in the decode. Choose another round to look up encounters in Aim.</div>
                   : native && nativeRound && replayHasTracks ? (
                    <div id="replay-native-map" aria-label="Round replay map" role="region" tabIndex={-1}>
                       <NativeReplay
                        round={nativeRound}
                        payload={native}
                        matchId={selectedMatch?.id ?? null}
                        build={decode.build}
                        mapLabel={decode.map}
                        time={nativeTime}
                        onTime={setNativeTime}
                        playing={nativePlaying}
                        onPlaying={setNativePlaying}
                        speed={nativeSpeed}
                        onSpeed={setNativeSpeed}
                        floor={nativeFloor}
                        onFloor={setNativeFloor}
                        focus={nativeFocus ?? player}
                         onFocus={handleFocusOnMap}
                        highlight={nativeHighlight}
                        locatedEvent={locatedEvent}
                        finding={selectedFindingItem}
                        chrome={false}
                         display={mapView}
                         transport={<ReplayTransport native={native} round={nativeRound} time={nativeTime} playing={nativePlaying} speed={nativeSpeed}
                           onTime={setNativeTime} onEvent={handleNativeMarker} onPlaying={setNativePlaying} onSpeed={setNativeSpeed} />}
                      />
                    </div>
                   ) : (
                     <div className="inline-status replay-viewport__empty">
                       {nativeLoading ? (
                         <span role="status"><span className="spinner" aria-hidden="true" />Loading native tracks…</span>
                       ) : nativeError ? (
                         <>
                           <span role="alert">Native tracks are unavailable: {nativeError}</span>
                            <button type="button" className="btn btn--ghost" onClick={() => void loadNative(decode)}>Retry native decode</button>
                         </>
                       ) : (
                         <span role="status">No native tracks are available for round {roundNumber}.</span>
                       )}
                       {mapView === 'Native' && <button type="button" className="btn btn--ghost" onClick={browseFloorPlans}>Browse floor plans</button>}
                       {mapView === 'Blueprint' && <span>Browse official floor plans below.</span>}
                       {mapView === 'Tracks' && <span>Check for decoded tracks or import annotations below.</span>}
                     </div>
                   )}
                   <details className="replay-reference" ref={blueprintReference} hidden={mapView !== 'Blueprint'} open={!replayHasTracks || undefined}>
                    <summary>Browse official sheets and registered annotations</summary>
                    {mapView === 'Blueprint' && canScrubAnnotation && <RoundPlayback key={`${selectedEvent}:${roundNumber}:blueprint`} start={windowStart} end={windowEnd}
                      time={Math.max(windowStart, Math.min(windowEnd, scrubT ?? windowStart))} onTime={setPlayhead} />}
                    <BlueprintView key={decode.id} map={decodeRound?.map ?? decode.map}
                       site={decodeRound?.site ?? reviewRound?.site} build={decode.build} spatial={annotatedSpatial} time={scrubT}
                       player={nativeFocus ?? player} frozen={appStatus?.frozen ?? false} />
                  </details>
                   <details className="replay-reference" hidden={mapView !== 'Tracks'} open={!replayHasTracks || undefined}>
                    <summary>Decoded tracks and imported annotations</summary>
                    {mapView === 'Tracks' && canScrubAnnotation && <RoundPlayback key={`${selectedEvent}:${roundNumber}:tracks`} start={windowStart} end={windowEnd}
                      time={Math.max(windowStart, Math.min(windowEnd, scrubT ?? windowStart))} onTime={setPlayhead} />}
                     <SpatialView round={decodeRound} reviewRound={reviewRound} coverage={decode.coverage} player={nativeFocus ?? player}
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
                    />
                  </details>
                  </div>
                  {decodeRound?.roundLab && <RoundLab key={`${decode.id}:${roundNumber}:${player}`} data={decodeRound.roundLab}
                     selected={nativeFocus ?? player} spatial={annotatedSpatial} time={scrubT} onFocus={handleFocusOnMap} onJump={index => jumpToEvidence(roundIndex, index)}
                     story={coachingRound?.story ?? null} onJumpFinding={handleCoachingJump} />}
                </div>
                <div className="workbench__column review-focus" role="region" aria-label="Round event evidence" id="round-evidence" tabIndex={-1}>
                   <div className="replay-evidence-tabs" role="group" aria-label="Round evidence views">
                     {([['timeline', 'Timeline'], ['detail', 'Event detail'], ['pov', 'POV watchlist']] as const).map(([value, label]) =>
                       <button type="button" className="btn btn--ghost" key={value} aria-pressed={evidenceView === value} onClick={() => setEvidenceView(value)}>{label}</button>)}
                   </div>
                   <div hidden={evidenceView !== 'detail'}>{narrowViewport ? (
                     <details className="phone-evidence-disclosure" open>
                      <summary>Event evidence · {events.length} decoded events</summary>
                      <EventDetail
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
                        onOpenSourceIndex={(sourceIndex) => jumpToEvidence(roundIndex, sourceIndex)}
                        onPrev={handlePrevEvent}
                        onNext={handleNextEvent}
                      />
                    </details>
                  ) : (
                    <EventDetail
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
                      onOpenSourceIndex={(sourceIndex) => jumpToEvidence(roundIndex, sourceIndex)}
                        onPrev={handlePrevEvent}
                      onNext={handleNextEvent}
                    />
                   )}</div>
                   <div hidden={evidenceView !== 'timeline'}><EventTimeline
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
                   /></div>
                   <div hidden={evidenceView !== 'pov'}><PovWatchlist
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
                   /></div>
                </div>
              </div>
              )}
              {reviewMode === 'Notes & evidence' && (
                <div className="workbench">
                  <PracticeNotebook
                    store={notebook}
                    matchId={selectedMatch?.id ?? null}
                    matchName={selectedMatch?.name ?? null}
                    player={player}
                    currentRound={currentRoundNumber}
                    selectedSourceIndex={selectedSourceIndex}
                    onOpenNote={handleOpenNote}
                  />
                  <PracticeCues
                    store={cueStore}
                    currentMatchId={selectedMatch?.id ?? decode?.id ?? null}
                    rounds={coaching?.rounds ?? []}
                    onOpenCue={openPracticeCue}
                    unavailableReason={cueUnavailable}
                    onOpenFinding={handleCoachingJump}
                  />
                </div>
              )}
              <NativeEvidenceDisclosure
                native={native}
                build={decode.build}
                map={decode.map}
                coverage={decode.coverage}
              />
            </>
          )}
        </main>
      </div>
    </div>
    {folderDialog}
    </>
  );
}
