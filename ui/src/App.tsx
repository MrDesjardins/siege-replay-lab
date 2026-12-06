import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  decodeMatch, fetchCoaching, fetchNative, importEncounter, listMatches, reviewMatch,
} from './api';
import type {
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
import { AppHeader, type AppMode } from './components/AppHeader';
import { isAimHash, parseAimHash, useHash } from './aim/route';
import { MatchPicker } from './components/MatchPicker';
import { PlayerPicker } from './components/PlayerPicker';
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
  availableFloors, eventPosition, nativeEventForFeed, nativeEventLocation, nativeEventLocationLabel,
  roundDuration, sampleAt,
} from './lib/nativeTracks';
import { PracticeNotebook } from './components/PracticeNotebook';
import { EvidenceBadges, NativeEvidenceDisclosure } from './components/EvidenceBadges';
import { MatchStrip } from './components/MatchStrip';
import { NativeTeamComparison } from './components/NativeTeamComparison';
import { Replay3D } from './components/Replay3D';
import { ErrorBanner } from './components/Feedback';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CrosshairIcon,
  FileIcon,
  LogoMark,
} from './components/Icons';

const AimHub = lazy(() => import('./aim/AimHub'));

const EMPTY_EVENTS: DecodeEvent[] = [];
const EMPTY_PERSONAL: PersonalEvent[] = [];
const EMPTY_INSIGHTS: Insight[] = [];

const REVIEW_WORKSPACES = [
  ['Replay', 'Replay', 'Watch the round and inspect individual events.'],
  ['Coaching', 'Player coaching', 'Review this player’s positioning, decisions and practice priorities.'],
  ['Team', 'Team analysis', 'Compare first picks, trades and results against the opponents.'],
  ['Notes & evidence', 'Practice notes', 'Revisit saved moments and turn findings into practice.'],
] as const;
type ReviewMode = typeof REVIEW_WORKSPACES[number][0];

const REPLAY_VIEWS = [
  ['Native', 'Scrub recorded movement across the full round.'],
  ['Blueprint', 'Inspect the floor plan and any calibrated annotations.'],
  ['Tracks', 'Inspect raw or imported position tracks and their coverage.'],
  ['3D', 'Open a recorded encounter from this round in Aim.'],
] as const;
type MapView = typeof REPLAY_VIEWS[number][0];

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function App() {
  const hash = useHash();
  const appMode: AppMode = isAimHash(hash) ? 'Aim' : 'Review';
  const switchMode = useCallback((mode: AppMode) => {
    if (mode === 'Aim') {
      if (!isAimHash()) window.location.hash = '#aim';
      return;
    }
    if (isAimHash()) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }, []);
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());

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
  const [mapFocus, setMapFocus] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const [override, setOverride] = useState<EventDetailOverride | null>(null);

  const [encounter, setEncounter] = useState<EncounterResponse | null>(null);
  const [encounterLoading, setEncounterLoading] = useState(false);
  const [encounterError, setEncounterError] = useState<string | null>(null);

  const [native, setNative] = useState<NativePayload | null>(null);
  const [nativeLoading, setNativeLoading] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [coachingResult, setCoachingResult] = useState<{ decode: DecodeResponse; native: NativePayload; player: string; data?: CoachingResponse; error?: string } | null>(null);
  const [coachingRetry, setCoachingRetry] = useState(0);
  const [nativeTime, setNativeTime] = useState(0);
  const [nativePlaying, setNativePlaying] = useState(false);
  const [nativeSpeed, setNativeSpeed] = useState(1);
  const [nativeFloor, setNativeFloor] = useState<string | null>(null);
  const [locatedEvent, setLocatedEvent] = useState<NativeEvent | null>(null);
  const [nativeFocus, setNativeFocus] = useState<string | null>(null);
  const [nativeHighlight, setNativeHighlight] = useState<string[]>([]);
  const [selectedFinding, setSelectedFinding] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [narrowViewport, setNarrowViewport] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches,
  );

  const notebook = usePracticeNotes();

  const decodeSeq = useRef(0);
  const reviewSeq = useRef(0);
  const encounterSeq = useRef(0);
  const nativeSeq = useRef(0);
  const nativeTimeRef = useRef(0);
  const pendingNativeJump = useRef<{ round: number; t: number | null; players: string[]; floor: string | null; event?: NativeEvent | null } | null>(null);
  const pendingNoteSelection = useRef<{ round: number; eventIndex: number | null } | null>(null);

  const loadMatches = useCallback(async () => {
    setMatchesLoading(true);
    setMatchesError(null);
    try {
      const data = await listMatches();
      setMatches(data.matches);
      setSelectedMatchId((previous) => {
        if (previous && data.matches.some((match) => match.id === previous)) return previous;
        return data.matches[0]?.id ?? null;
      });
    } catch (error) {
      setMatchesError(errorMessage(error));
    } finally {
      setMatchesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  const selectedMatch = useMemo(
    () => matches?.find((match) => match.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  );

  useEffect(() => {
    setSelectedFiles(new Set(selectedMatch?.files ?? []));
  }, [selectedMatch]);

  const resetDecodedState = useCallback(() => {
    decodeSeq.current += 1;
    reviewSeq.current += 1;
    encounterSeq.current += 1;
    pendingNoteSelection.current = null;
    setDecode(null);
    setDecodeError(null);
    setDecoding(false);
    setPlayer(null);
    setReview(null);
    setReviewError(null);
    setReviewLoading(false);
    setRoundIndex(0);
    setSelectedEvent(null);
    setOverride(null);
    setEncounter(null);
    setEncounterLoading(false);
    setEncounterError(null);
    nativeSeq.current += 1;
    setNative(null);
    setNativeLoading(false);
    setNativeError(null);
    setCoachingResult(null);
    setNativeTime(0);
    setNativePlaying(false);
    setNativeFloor(null);
    setNativeFocus(null);
    setNativeHighlight([]);
    setSelectedFinding(null);
    setSetupOpen(false);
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

  const loadReview = useCallback(async (matchId: string, name: string) => {
    const sequence = reviewSeq.current + 1;
    reviewSeq.current = sequence;
    setReviewLoading(true);
    setReviewError(null);
    setReview(null);
    setOverride(null);
    try {
      const data = await reviewMatch(matchId, name);
      if (sequence !== reviewSeq.current) return;
      setReview(data);
    } catch (error) {
      if (sequence !== reviewSeq.current) return;
      setReviewError(errorMessage(error));
    } finally {
      if (sequence === reviewSeq.current) setReviewLoading(false);
    }
  }, []);

  const loadNative = useCallback(async (matchId: string) => {
    const sequence = nativeSeq.current + 1;
    nativeSeq.current = sequence;
    setNative(null);
    setNativeLoading(true);
    setNativeError(null);
    try {
      const data = await fetchNative(matchId);
      if (sequence !== nativeSeq.current) return;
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
      .then((data) => { if (active) setCoachingResult({ ...key, data }); })
      .catch((error) => { if (active) setCoachingResult({ ...key, error: errorMessage(error) }); });
    return () => { active = false; };
  }, [decode, native, selectedMatch?.id, player, coachingRetry]);

  const handleDecode = useCallback(async () => {
    if (!selectedMatch) return;
    const files = selectedMatch.files.filter((file) => selectedFiles.has(file));
    if (files.length === 0) return;
    resetDecodedState();
    const sequence = decodeSeq.current;
    setDecoding(true);
    try {
      const data = await decodeMatch(selectedMatch.id, files);
      if (sequence !== decodeSeq.current) return;
      setDecode(data);
      setRoundIndex(0);
      setSelectedEvent(null);
      setOverride(null);
      setReview(null);
      setReviewError(null);
      const preferred =
        data.recordingPlayer && data.players.includes(data.recordingPlayer)
          ? data.recordingPlayer
          : (data.players[0] ?? null);
      setPlayer(preferred);
      setNativeFocus(preferred);
      if (preferred) void loadReview(selectedMatch.id, preferred);
      void loadNative(selectedMatch.id);
    } catch (error) {
      if (sequence !== decodeSeq.current) return;
      setDecodeError(errorMessage(error));
    } finally {
      if (sequence === decodeSeq.current) setDecoding(false);
    }
  }, [loadNative, loadReview, resetDecodedState, selectedFiles, selectedMatch]);

  const handleSelectMatch = useCallback((match: MatchSummary) => {
    setSelectedMatchId(match.id);
    setSelectedFiles(new Set(match.files));
  }, []);

  const handlePickPlayer = useCallback(
    (name: string) => {
      if (!selectedMatch || name === player) return;
      pendingNoteSelection.current = null;
      setPlayer(name);
      setNativeFocus(name);
      setNativePlaying(false);
      setNativeHighlight([]);
      setSelectedFinding(null);
      setSelectedEvent(null);
      setOverride(null);
      void loadReview(selectedMatch.id, name);
    },
    [loadReview, selectedMatch, player],
  );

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
  const nativeRound = useMemo(() => {
    if (indexedRound === null) return null;
    const matches = native?.rounds.filter((entry) => entry.number === indexedRound);
    return matches?.length === 1 ? matches[0] : null;
  }, [native, indexedRound]);
  const coachingRound = coaching?.rounds.find((entry) => entry.number === currentRoundNumber);
  const selectedFindingItem = coachingRound?.findings.find((entry) => entry.id === selectedFinding) ?? null;
  const nativeDuration = nativeRound ? roundDuration(nativeRound) : 0;
  const nativeVisible = appMode === 'Review' && Boolean(nativeRound)
    && (reviewMode === 'Coaching' || (reviewMode === 'Replay' && mapView === 'Native'));
  const nativeFloors = useMemo(() => (native ? availableFloors(native) : []), [native]);

  useEffect(() => {
    if (!nativeRound) {
      setLocatedEvent(null);
      setNativeTime(0);
      setNativePlaying(false);
      setNativeHighlight([]);
      return;
    }
    const duration = roundDuration(nativeRound);
    const pending = pendingNativeJump.current;
    if (pending && pending.round === nativeRound.number) {
      pendingNativeJump.current = null;
      if (pending.t !== null) setNativeTime(clamp(pending.t, 0, duration));
      else setNativeTime((previous) => clamp(previous, 0, duration));
      setNativeHighlight(pending.players);
      setNativeFloor(pending.floor);
      setLocatedEvent(pending.event ?? null);
    } else {
      setLocatedEvent(null);
      setNativeTime(duration / 2);
      setNativeHighlight([]);
      setNativeFloor(null);
    }
    setNativePlaying(false);
  }, [native?.cacheKey, nativeRound?.number, nativeRound]);

  useEffect(() => {
    nativeTimeRef.current = nativeTime;
  }, [nativeTime]);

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
    const duration = roundDuration(nativeRound);
    let previous: number | null = null;
    let frame = 0;
    const tick = (now: number) => {
      if (previous !== null) {
        const next = Math.min(duration, nativeTimeRef.current + ((now - previous) * nativeSpeed) / 1000);
        nativeTimeRef.current = next;
        setNativeTime(next);
        if (next >= duration) {
          setNativePlaying(false);
          return;
        }
      }
      previous = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [nativePlaying, nativeSpeed, nativeRound, nativeVisible]);

  useEffect(() => { setMapFocus(null); }, [decode?.id, roundNumber, player]);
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
          setSelectedEvent(position);
          setOverride(null);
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
    setOverride(null);
    const pending = pendingNoteSelection.current;
    if (pending && pending.round === currentRoundNumber) {
      pendingNoteSelection.current = null;
    }
    if (events.length === 0) {
      setSelectedEvent(null);
      return;
    }
    if (pending && pending.round === currentRoundNumber) {
      setSelectedEvent(pending.eventIndex === null ? null : clamp(pending.eventIndex, 0, events.length - 1));
      return;
    }
    const involved = player ? events.findIndex((event) => isInvolved(event, player)) : -1;
    setSelectedEvent(involved >= 0 ? involved : 0);
  }, [events, player, currentRoundNumber]);

  useEffect(() => {
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      if (isAimHash()) return;
      if (nativeEvent.defaultPrevented || nativeEvent.altKey || nativeEvent.ctrlKey || nativeEvent.metaKey) {
        return;
      }
      const target = nativeEvent.target instanceof Element ? nativeEvent.target : null;
      if (
        target &&
        target.closest('input, textarea, select, [contenteditable="true"], .timeline-svg, .file-block')
      ) {
        return;
      }
      const onControl = Boolean(target?.closest('button, a, summary'));
      const nativeActive = nativeVisible;
      if (nativeActive && nativeEvent.code === 'Space') {
        if (onControl) return; // let the focused button/link handle Space
        nativeEvent.preventDefault();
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
          setNativePlaying(false);
          setRoundIndex(targetIndex);
        }
        return;
      }
      if (nativeActive && (nativeEvent.key === 'f' || nativeEvent.key === 'F')) {
        nativeEvent.preventDefault();
        const choices: (string | null)[] = [null, ...nativeFloors];
        const current = choices.indexOf(nativeFloor);
        setNativeFloor(choices[(current + 1) % choices.length]);
        return;
      }
      if (nativeEvent.key === 'ArrowLeft' || nativeEvent.key === 'ArrowRight') {
        if (rounds.length === 0) return;
        nativeEvent.preventDefault();
        setRoundIndex((previous) =>
          clamp(previous + (nativeEvent.key === 'ArrowRight' ? 1 : -1), 0, rounds.length - 1),
        );
      } else if ((nativeEvent.key === 'ArrowUp' || nativeEvent.key === 'ArrowDown') && events.length > 0) {
        nativeEvent.preventDefault();
        setOverride(null);
        setSelectedEvent((previous) => {
          const base = previous ?? 0;
          return clamp(base + (nativeEvent.key === 'ArrowDown' ? 1 : -1), 0, events.length - 1);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [events.length, rounds.length, nativeRound, nativeDuration, nativeFloors, nativeFloor, nativeVisible]);

  const handleSelectEvent = (index: number) => {
    setSelectedEvent(index);
    setOverride(null);
  };

  const jumpToEvidence = (targetIndex: number, sourceIndex: number | undefined) => {
    const targetRound = decode?.rounds[targetIndex];
    if (!targetRound) return;
    const position = sourceIndex === undefined ? -1 :
      targetRound.events?.findIndex(event => event.event_index === sourceIndex) ?? -1;
    if (sourceIndex !== undefined && position < 0) return;
    const decoded = position >= 0 ? targetRound.events?.[position] : undefined;
    setReviewMode('Replay');
    setNativePlaying(false);
    setTimelineRevision(previous => previous + 1);
    if (targetIndex === roundIndex) {
      if (position >= 0) handleSelectEvent(position);
    } else {
      pendingNoteSelection.current = position >= 0 ? { round: targetRound.number, eventIndex: position } : null;
      setRoundIndex(targetIndex);
    }
    // A feed jump seeks only when the decoded event resolves to exactly one
    // native event by participant, direction and timestamp. A near match keeps
    // the playhead where it is rather than landing on the wrong moment.
    const nativeTarget = decoded && native
      ? native.rounds.find((entry) => entry.number === targetRound.number) ?? null
      : null;
    const matched = nativeTarget && decoded ? nativeEventForFeed(nativeTarget, decoded) : null;
    if (native && nativeTarget && matched && Number.isFinite(matched.t)) {
      const players = [...new Set([matched.killer, matched.victim]
        .filter((name): name is string => Boolean(name)))];
      const location = nativeEventLocation(nativeTarget, matched, native.bounds.floors);
      const eventFloor = location?.floor && location.floor !== 'Outside' ? location.floor : null;
      setMapView('Native');
      setSelectedFinding(null);
      setLocatedEvent({ ...matched });
      if (targetIndex === roundIndex) {
        setNativeTime(clamp(matched.t, 0, roundDuration(nativeTarget)));
        setNativeHighlight(players);
        setNativeFloor(eventFloor);
      } else {
        pendingNativeJump.current = {
          round: nativeTarget.number,
          t: matched.t,
          players,
          floor: eventFloor,
          event: { ...matched },
        };
      }
    } else {
      setNativeHighlight([]);
      setLocatedEvent(null);
    }
    focusRoundEvidence();
  };

  const seekNativeEvent = (event: NativeEvent) => {
    if (!native || !nativeRound || !Number.isFinite(event.t)) return;
    const location = nativeEventLocation(nativeRound, event, native.bounds.floors);
    setNativePlaying(false);
    setNativeTime(clamp(event.t, 0, nativeDuration));
    if (location?.floor) setNativeFloor(location.floor);
    setSelectedFinding(null);
    setNativeHighlight([]);
    setLocatedEvent({ ...event });
  };

  const handleNativeMarker = (event: NativeEvent) => {
    seekNativeEvent(event);
    if (reviewMode !== 'Replay' || !nativeRound) return;
    const linked = events.flatMap((entry, index) => nativeEventForFeed(nativeRound, entry) === event ? [index] : []);
    if (linked.length === 1) handleSelectEvent(linked[0]);
  };

  const showSelectedEventOnMap = () => {
    if (!selectedNativeEvent || !selectedEventFloor) return;
    setMapView('Native');
    seekNativeEvent(selectedNativeEvent);
    requestAnimationFrame(() => {
      const map = document.getElementById('replay-native-map');
      map?.focus({ preventScroll: true });
      map?.scrollIntoView({ block: 'start' });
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
    if (index < 0) return;
    setNativePlaying(false);
    setNativeHighlight([]);
    setSelectedFinding(null);
    setRoundIndex(index);
  };

  const floorForJump = (targetIndex: number, t: number | null, players: string[]): string | null => {
    const target = native?.rounds.find((entry) => entry.number === rounds[targetIndex]?.number);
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

  const handleCoachingJump = (item: CoachingFinding) => {
    if (!native) return;
    const number = item.jump.round;
    const targetIndex = number === null ? roundIndex : roundIndexFor(number);
    const targetRound = number === null ? nativeRound : native.rounds.find((entry) => entry.number === number);
    if (targetIndex < 0 || !targetRound) return;
    // Resolve the finding's own event first; its timestamp is the single time
    // reference shared by the map, the card and the jump.
    const event = nativeEventFor(targetRound, item.jump.eventId);
    const t = event?.t ?? item.jump.t;
    const players = item.jump.players;
    const eventFloor = eventPosition(event?.victimPos, native.bounds.floors)?.floor;
    const victimFloor = typeof item.evidence?.victimFloor === 'string'
      ? item.evidence.victimFloor
      : (item.jump.floor ?? null);
    setReviewMode('Coaching');
    setSelectedFinding(item.id);
    setLocatedEvent(null);
    setNativePlaying(false);
    setNativeHighlight(players);
    const floor = (eventFloor === 'Outside' ? null : eventFloor) ?? victimFloor
      ?? floorForJump(targetIndex, t, event?.victim ? [event.victim] : players.slice(0, 1));
    if (targetIndex !== roundIndex) {
      pendingNativeJump.current = {
        round: targetRound.number,
        t,
        players,
        floor,
      };
      setRoundIndex(targetIndex);
    } else if (t !== null) {
      setNativeTime(clamp(t, 0, nativeDuration));
      setNativeFloor(floor);
    } else {
      // No timestamp means no honest seek: keep the playhead where it is.
      setNativeFloor(floor);
    }
    requestAnimationFrame(() => {
      const narrow = window.matchMedia('(max-width: 1100px)').matches;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const destination = document.getElementById(narrow ? 'native-workspace' : 'match-strip');
      if (!destination) return;
      const headerBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      destination.focus({ preventScroll: true });
      window.scrollTo({
        top: window.scrollY + destination.getBoundingClientRect().top - headerBottom - 8,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    });
  };

  const handleTeamDeath = (number: number, death: CoachingDeath) => {
    if (!native || !Number.isFinite(death.t)) return;
    const index = roundIndexFor(number);
    const round = native.rounds.find((entry) => entry.number === number);
    if (index < 0 || !round) return;
    const event = nativeEventFor(round, death.eventId);
    const t = event?.t ?? death.t;
    const eventFloor = eventPosition(event?.victimPos, native.bounds.floors)?.floor;
    const floor = [eventFloor, death.victimFloor].find((value) => value && value !== 'Outside')
      ?? floorForJump(index, t, [death.victim]);
    const players = [...new Set([death.victim, death.killer, death.nearestSameFloorTeammate].filter((name): name is string => Boolean(name)))];
    setNativePlaying(false);
    setNativeHighlight(players);
    setSelectedFinding(null);
    setLocatedEvent(null);
    setMapView('Native');
    setReviewMode('Replay');
    if (index === roundIndex) {
      setNativeFloor(floor);
      setNativeTime(clamp(t, 0, nativeDuration));
    } else {
      pendingNativeJump.current = { round: number, t, players, floor };
      setRoundIndex(index);
    }
    const decoded = decode?.rounds[index];
    const participantsMatch = (item: DecodeEvent) => ['kill', 'death'].includes(item.kind.toLowerCase())
      && item.actor === death.killer && item.target === death.victim;
    const feedPosition = event?.feedIndex == null ? -1 : decoded?.events?.findIndex((item) =>
      item.event_index === event.feedIndex && participantsMatch(item)) ?? -1;
    const matchingEvents = decoded?.events?.flatMap((item, position) => participantsMatch(item)
      && death.clock && item.clock === death.clock ? [position] : []) ?? [];
    const position = feedPosition >= 0 ? feedPosition : matchingEvents.length === 1 ? matchingEvents[0] : null;
    if (index === roundIndex) {
      setSelectedEvent(position);
      setOverride(null);
    } else {
      pendingNoteSelection.current = { round: number, eventIndex: position };
    }
    requestAnimationFrame(() => document.getElementById('match-strip')?.focus());
  };

  const handleOpenNote = useCallback(
    (note: PracticeNote) => {
      if (!decode) return;
      const targetRoundIndex = decode.rounds.findIndex((entry, index) => {
        const number = typeof entry.number === 'number' ? entry.number : index + 1;
        return number === note.round;
      });
      if (targetRoundIndex < 0) return;
      const targetEvents = decode.rounds[targetRoundIndex].events ?? EMPTY_EVENTS;
      const position = targetEvents.findIndex((entry) => entry.event_index === note.sourceIndex);
      if (position < 0) return;
      setReviewMode('Replay');
      setTimelineRevision(previous => previous + 1);
      focusRoundEvidence();

      const changesPlayer =
        note.player !== player && decode.players.includes(note.player);
      pendingNoteSelection.current = { round: note.round, eventIndex: position };
      setOverride(null);
      if (changesPlayer) {
        setPlayer(note.player);
        setNativeFocus(note.player);
        if (selectedMatch) void loadReview(selectedMatch.id, note.player);
      }
      if (targetRoundIndex !== roundIndex) {
        setRoundIndex(targetRoundIndex);
      } else if (!changesPlayer) {
        setSelectedEvent(position);
        pendingNoteSelection.current = null;
      }
    },
    [decode, focusRoundEvidence, loadReview, player, roundIndex, selectedMatch],
  );

  const handleSelectPersonal = (link: PersonalLink) => {
    if (link.eventIndex !== null) {
      setSelectedEvent(link.eventIndex);
      setOverride(null);
    } else {
      setSelectedEvent(null);
      setOverride({ personal: link.personal, insight: link.insight });
    }
  };

  const handlePrevEvent = () => {
    setOverride(null);
    setSelectedEvent((previous) =>
      previous === null ? null : clamp(previous - 1, 0, events.length - 1),
    );
  };

  const handleNextEvent = () => {
    setOverride(null);
    setSelectedEvent((previous) =>
      previous === null ? 0 : clamp(previous + 1, 0, events.length - 1),
    );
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
      hasDecoded={decode !== null}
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
    />
  );

  if (appMode === 'Aim') {
    const route = parseAimHash(hash);
    const comingFromReplay = route.view === 'engagement' && route.matchId === decode?.id && route.round === indexedRound;
    return (
      <div className="app app--aim">
        <AppHeader selectedMatch={null} mode={appMode} onModeChange={switchMode}>
          {comingFromReplay ? <button type="button" className="btn btn--ghost" onClick={() => switchMode('Review')}>Back to Replay · R{route.round}</button>
            : <span className="topbar__status">Aim · indexed matches</span>}
        </AppHeader>
        <main className="main main--aim" id="main">
          <Suspense fallback={<div className="aim-page"><div className="aim-skel aim-skel--title" /></div>}>
            <AimHub />
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <div className="app" data-shortcut-scope>
      <AppHeader selectedMatch={selectedMatch} mode={appMode} onModeChange={switchMode}>
        {decode ? <EvidenceBadges native={native} /> : undefined}
      </AppHeader>

      <div className={`layout${decode ? ' layout--workspace' : ''}`}>
        {!decode && <aside className="sidebar" aria-label="Match and replay files">{matchPicker}</aside>}

        <main className="main" id="main">
          {!decode ? (
            <div className="welcome">
              <div className="welcome__brand">
                <span className="welcome__mark">
                  <LogoMark />
                </span>
                <p className="eyebrow">Local workbench · phase one</p>
                <h1>Read the round the way the player lived it.</h1>
                <p className="welcome__lede">
                  Select a saved match, decode its replay files on the local service, then review
                  any roster player round by round. The timeline follows event order; positions
                  and visibility appear only when the service verifies them.
                </p>
              </div>

              <div className="welcome__steps">
                <WelcomeStep
                  number="01"
                  title="Choose a match"
                  body="Matches are discovered under the configured Siege replay root. Decoding stays on the local service — the browser never parses .rec files."
                  icon={<FileIcon />}
                />
                <WelcomeStep
                  number="02"
                  title="Pick a point of view"
                  body="Every decoded roster member is selectable. Review data follows that player's operator, side, eliminations and round outcomes."
                  icon={<CrosshairIcon />}
                />
                <WelcomeStep
                  number="03"
                  title="Scrub the evidence"
                  body="Step events in source order, read the decoder's verified facts, and see exactly which spatial and visibility channels are still missing."
                  icon={<LogoMark />}
                />
              </div>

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
                    if (match) handleSelectMatch(match);
                  }}>
                    {!selectedMatch && <option value="">Choose a match</option>}
                    {matches?.map((match) => <option key={match.id} value={match.id}>{match.name}</option>)}
                  </select>
                </label>
                <button type="button" className="btn btn--ghost" aria-expanded={setupOpen}
                  aria-controls={setupOpen ? 'match-setup' : undefined}
                  onClick={() => setSetupOpen((previous) => !previous)}>{setupOpen ? 'Hide match setup' : 'Round files & roster'}</button>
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
              {setupOpen && <aside className="review-setup" id="match-setup" aria-label="Match and roster controls">
                {matchPicker}
                <PlayerPicker players={decode.players} roundPlayers={roster} player={player}
                  recordingPlayer={decode.recordingPlayer} loading={reviewLoading} onPick={handlePickPlayer} />
              </aside>}
              {native && nativeRound ? (
                <MatchStrip
                  native={native}
                  round={nativeRound}
                  rounds={rounds}
                  roundIndex={roundIndex}
                  time={nativeTime}
                  playing={nativePlaying}
                  speed={nativeSpeed}
                  onSelectRound={(index) => {
                    setNativePlaying(false);
                    setNativeHighlight([]);
                    setSelectedFinding(null);
                    setRoundIndex(index);
                  }}
                  onTime={(value) => { setNativeTime(value); setNativePlaying(false); }}
                  onEvent={handleNativeMarker}
                  onPlaying={setNativePlaying}
                  onSpeed={setNativeSpeed}
                  active={nativeVisible}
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
                    onClick={() => setRoundIndex((previous) => clamp(previous - 1, 0, rounds.length - 1))}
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
                    onClick={() => setRoundIndex((previous) => clamp(previous + 1, 0, rounds.length - 1))}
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
                onSelect={(index) => {
                  setRoundIndex(index);
                  setOverride(null);
                }}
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
                        if (selectedMatch && player) void loadReview(selectedMatch.id, player);
                      }}
                    >
                      Retry review
                    </button>
                  }
                />
              ) : null}

              <div className="review-workspaces">
                <nav className="review-modes" aria-label="Review workspace">
                  {REVIEW_WORKSPACES.map(([mode, label, hint]) => <button key={mode}
                    type="button" className="btn btn--ghost" aria-pressed={reviewMode === mode}
                    aria-describedby={reviewMode === mode ? 'review-workspace-hint' : undefined}
                    title={hint} onClick={() => { setReviewMode(mode); setNativePlaying(false); }}>{label}</button>)}
                </nav>
                <p className="workspace-hint" id="review-workspace-hint">{REVIEW_WORKSPACES.find(([mode]) => mode === reviewMode)?.[2]}</p>
              </div>

              {reviewMode === 'Coaching' && (
                <div className="native-workspace" id="native-workspace" role="region" aria-label="Replay map and finding" tabIndex={-1}>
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
                          onClick={() => { if (decode && selectedMatch?.id === decode.id) void loadNative(decode.id); }}>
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
                        onTime={(value) => { setNativeTime(value); setNativePlaying(false); }}
                        playing={nativePlaying}
                        onPlaying={setNativePlaying}
                        speed={nativeSpeed}
                        onSpeed={setNativeSpeed}
                        floor={nativeFloor}
                        onFloor={setNativeFloor}
                        focus={nativeFocus ?? player}
                        onFocus={setNativeFocus}
                        highlight={nativeHighlight}
                        locatedEvent={locatedEvent}
                        finding={selectedFindingItem}
                        chrome={false}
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
                          focusPlayer={nativeFocus ?? player}
                          onFocusPlayer={setNativeFocus}
                          selectedFinding={selectedFinding}
                          onSelectFinding={(finding) => handleCoachingJump(finding)}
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
                      onJump={(number, sourceIndex) => jumpToEvidence(roundIndexFor(number), sourceIndex)} onDeath={handleTeamDeath} />
                  ) : (
                    <p className="inline-status" role="status">{reviewLoading ? `Loading team analysis for ${player}…`
                      : !player ? 'Choose a player to compare their team with the opposition.'
                        : 'Team analysis is unavailable for this selection. Use Replay to inspect the decoded rounds.'}</p>
                  )}
                  {coaching && <NativeTeamComparison coaching={coaching}
                    onSelectRound={(number) => { handleSelectCoachingRound(number); setReviewMode('Coaching'); }} />}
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
                        aria-pressed={mapView === view} aria-describedby={mapView === view ? 'replay-view-hint' : undefined}
                        title={hint} onClick={() => setMapView(view)}>{view}</button>)}
                    </div>
                    <p className="workspace-hint" id="replay-view-hint">{REPLAY_VIEWS.find(([view]) => view === mapView)?.[1]}</p>
                  </div>
                  {mapView === '3D' && (indexedRound !== null ? <Replay3D key={JSON.stringify([decode.id, indexedRound, player])}
                    matchId={decode.id} round={indexedRound} player={player}
                    event={selectedEvent === null ? undefined : events[selectedEvent]} onView={setMapView} /> : (
                    <div className="inline-status">This round has no unique round number in the decode. Choose another round to look up encounters in Aim.</div>
                  ))}
                  {mapView === 'Native' && native && nativeRound ? (
                    <div id="replay-native-map" role="region" aria-label="Round replay map" tabIndex={-1}>
                      <NativeReplay
                        round={nativeRound}
                        payload={native}
                        matchId={selectedMatch?.id ?? null}
                        build={decode.build}
                        mapLabel={decode.map}
                        time={nativeTime}
                        onTime={(value) => { setNativeTime(value); setNativePlaying(false); }}
                        playing={nativePlaying}
                        onPlaying={setNativePlaying}
                        speed={nativeSpeed}
                        onSpeed={setNativeSpeed}
                        floor={nativeFloor}
                        onFloor={setNativeFloor}
                        focus={nativeFocus ?? player}
                        onFocus={setNativeFocus}
                        highlight={nativeHighlight}
                        locatedEvent={locatedEvent}
                        finding={selectedFindingItem}
                        chrome={false}
                      />
                    </div>
                  ) : mapView === 'Native' ? (
                    <div className="inline-status replay-3d__actions" role="status">
                      {nativeLoading ? (
                        <><span className="spinner" aria-hidden="true" />Loading native tracks…</>
                      ) : nativeError ? (
                        <>
                          <span>Native tracks are unavailable: {nativeError}</span>
                          <button type="button" className="btn btn--ghost" onClick={() => void loadNative(decode.id)}>Retry native decode</button>
                        </>
                      ) : (
                        <>
                          <span>No native tracks are available for round {roundNumber}.</span>
                          <button type="button" className="btn btn--ghost" onClick={() => setMapView('Blueprint')}>Open Blueprint</button>
                        </>
                      )}
                    </div>
                  ) : null}
                  {(mapView === 'Blueprint' || mapView === 'Tracks') && windowStart !== undefined && windowEnd !== undefined && windowEnd > windowStart &&
                    <RoundPlayback key={`${selectedEvent}:${roundNumber}:${reviewMode}`} start={windowStart} end={windowEnd}
                      time={Math.max(windowStart, Math.min(windowEnd, scrubT ?? windowStart))} onTime={setPlayhead} />}
                  {mapView === 'Blueprint' && <div><BlueprintView key={decode.id} map={decodeRound?.map ?? decode.map}
                    site={decodeRound?.site ?? reviewRound?.site} build={decode.build} spatial={annotatedSpatial} time={scrubT} player={mapFocus ?? player} /></div>}
                  {mapView === 'Tracks' && <SpatialView
                    round={decodeRound} reviewRound={reviewRound} coverage={decode.coverage} player={player}
                    roundLabel={`R${roundNumber}`} decodeMap={decode.map ?? null} annotated={annotatedSpatial} scrubT={scrubT} />}
                  <div hidden={mapView !== 'Tracks'}>
                    <EncounterPanel
                      matchId={selectedMatch?.id ?? null}
                      encounter={encounter}
                      loading={encounterLoading}
                      error={encounterError}
                      selected={encounterSelected}
                      onImport={(manifest) => void handleImportEncounter(manifest)}
                      onClear={clearEncounter}
                    />
                  </div>
                  {decodeRound?.roundLab && <RoundLab key={`${decode.id}:${roundNumber}:${player}`} data={decodeRound.roundLab}
                    selected={player} spatial={annotatedSpatial} time={scrubT} onFocus={setMapFocus} onJump={index => jumpToEvidence(roundIndex, index)} />}
                </div>
                <div className="workbench__column review-focus" role="region" aria-label="Round event evidence" id="round-evidence" tabIndex={-1}>
                  {narrowViewport ? (
                    <details className="phone-evidence-disclosure">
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
                      onPrev={handlePrevEvent}
                      onNext={handleNextEvent}
                    />
                  )}
                  <EventTimeline
                    key={timelineRevision}
                    events={events}
                    roster={decodeRound?.players}
                    links={links}
                    resets={resets}
                    selectedIndex={selectedEvent}
                    player={player}
                    onSelect={handleSelectEvent}
                  />
                  <PovWatchlist
                    round={reviewRound}
                    player={player}
                    absent={playerAbsentInRound}
                    personalLinks={personalLinks}
                    selectedEventIndex={selectedEvent}
                    overrideEventIndex={override?.personal.event_index ?? null}
                    loading={reviewLoading}
                    onSelect={handleSelectPersonal}
                  />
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
  );
}

function WelcomeStep({
  number,
  title,
  body,
  icon,
}: {
  number: string;
  title: string;
  body: string;
  icon: ReactNode;
}) {
  return (
    <article className="welcome-step">
      <span className="welcome-step__number">{number}</span>
      <span className="welcome-step__icon">{icon}</span>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}
