import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { getMap3D, getMatch } from '../aim/data';
import { interiorCoverage, INTERIOR_REFERENCE_HINT } from '../aim/theater/interiorReference';
import type { Map3D } from '../aim/types';
import { activityHint, activityIndex, candidateBasisTitle, candidateLabel, annotationKey, effectAt, readEffects } from '../lib/replayActivity';
import { FLOOR_SCHEMA } from '../lib/floorSchema';
import { reviewedPlan, roomAt, uncertainWallLegend } from '../aim/theater/reviewedPlan';
import { recapFloor } from './model';
import { RoomLabelCredit } from '../components/RoomLabelCredit';
import { matchMap } from '../lib/matchMap';
import { hasRoomLabels, ROOM_LABEL_CREDIT } from '../lib/roomLabels';
import { clockLabel, fmtSeconds } from '../lib/nativeTracks';
import { registeredReplayBands } from '../lib/replayFloorPlan';
import { teamName } from '../lib/teamLabels';
import type { CoachingStoryItem, DecodeRound, NativePayload, NativeRound } from '../types';
import { captureRecap, recapFormatLabel } from './clip';
import { clipStem, useClipHandoff } from '../components/ClipHandoff';
import { coachChapters, withAimCaption } from './coachReel';
import { CameraNavPad, type CameraNavActions } from '../components/CameraNavPad';
import { buildRecapRound, externalSeekPending, roundEnding, recapChapters, recapHealth, recapHighlightFrame, recapHighlightPlan, recapInitialSelection, recapLife, recapPoses, recapTeamScore, type HighlightPlan, type Position, type RecapEvent, type RecapRound, type Team } from './model';
import { HealthBar } from '../components/HealthBar';
import { StanceGlyph } from '../components/StanceGlyph';
import { healthFill, healthText } from '../lib/health';
import { modalKeyOwned } from '../lib/modalKeys';
import { stanceAt } from '../lib/stance';
import { planCoachChapters, summarizeRecapSelection } from './plan';
import { exportReelFrame, headingOnlyCamera, previewReelFrame } from './reelFrame';
import { buildReelPlan, defaultReelSelection, REEL_MAX_SECONDS, type ReelPlan } from './reelPlan';
import { mapRappelContext, type RappelContext } from './rappel';
import { hasRecapMap, recapColor, RecapStage, type StageFrame, type StageHandle } from './Stage';
import { automaticOpenings, chargeLabel, pendingCharges, openingCenter, openingEvidenceLabel, passageCount, restoreMarks, visibleChanges, wallDistance, type DamageKind, type WallChange } from './destruction';
import './TeamRecap.css';

interface Meta { match: string; map: string; round: number; site: string | null; score: string; teams: [string, string]; geometry: string }
interface Moment { setupView?: boolean; instant?: boolean; time: number | null; event: RecapEvent | null; chapter: number | null; featured?: string; caption?: string; takeaway?: string; opponent?: string; aim?: { x: number | null; y: number | null; distance: number | null }; cameraLabel?: string; focusPlayers?: string[]; focusPoints?: Position[]; /** Double-clicked orbit pivot; undefined keeps the current one. */ pivot?: Position | null; card?: 'title' | 'outro' | null; floorLabel?: string; rappel?: boolean }
const firstMoment: Moment = { time: 0, event: null, chapter: null };
type Playback = 'round' | 'highlights' | 'reel';
type ExportStatus = { message: string; error?: boolean };

export default function TeamRecap({ decoded, native, round, mapLabel, match, matchId, recorder,
  initialSetup, initialEventIndex = null, initialTime = null, onTime, story, loading, error, onRetry, floor: sharedFloor, onFloor,
  seekRequest }: {
  decoded: DecodeRound;
  round: NativeRound | null;
  native: NativePayload | null;
  mapLabel?: string | null;
  match: string;
  matchId: string;
  recorder: string | null;
  initialSetup?: { x: number; y: number; z: number } | null;
  initialEventIndex?: number | null;
  initialTime?: number | null;
  /** Publish interactive, round-elapsed seeks and playback. Export is separate. */
  onTime?: (time: number) => void;
  story?: CoachingStoryItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  floor?: string | null;
  onFloor?: (floor: string | null) => void;
  /** External seek (for example the header plant chip) while this recap is mounted. */
  seekRequest?: { t: number; revision: number } | null;
}) {
  const model = useMemo(() => buildRecapRound(decoded, round), [decoded, round]);
  const compact = useCompactLayout();
  const [focusMode, setFocusMode] = useState(false);
  const focusRef = useRef<HTMLElement>(null);
  const focusReturn = useRef<HTMLElement | null>(null);
  const mapIdentity = useMemo(() => {
    const label = round?.map ?? decoded.map ?? mapLabel;
    const meta = native?.match;
    return matchMap({ match: { map: label ?? meta?.map, map_guess: !label || label === meta?.map ? meta?.map_guess : null },
      rounds: [{ site: round?.site ?? decoded.site }] });
  }, [round, decoded.map, decoded.site, mapLabel, native]);
  const [mapResult, setMapResult] = useState<{ slug: string; map: Map3D | null } | null>(null);
  const slug = mapIdentity.slug;
  useEffect(() => {
    if (!slug) return;
    let live = true;
    getMap3D(slug).then(map => { if (live) setMapResult({ slug, map }); }, () => { if (live) setMapResult({ slug, map: null }); });
    return () => { live = false; };
  }, [slug]);
  const fetched = mapResult?.slug === slug ? mapResult?.map ?? null : null;
  const map = hasRecapMap(fetched) ? fetched : null;
  const hasUncertainWalls = useMemo(() => map?.floors.some(f => reviewedPlan(map, f, f).uncertain.length), [map]);
  const interior = useMemo(() => interiorCoverage(map), [map]);
  const [showInterior, setShowInterior] = useState(true);
  const mapLoading = Boolean(slug && mapResult?.slug !== slug);
  const floors = useMemo(() => map ? registeredReplayBands(map) : native?.bounds.floors ?? [], [map, native]);
  const observations = useMemo(() => activityIndex(model.gadgetCandidates ?? [], floors), [model, floors]);
  const hasSpatial = model.players.some(p => p.track.length) || model.eliminations.some(e => e.actorPosition || e.targetPosition);
  const geometry = map ? map.registration.status === 'fitted' ? 'Registered map' : 'Approximate registration' : hasSpatial ? 'Native coordinate grid' : 'No map registration';
  const propsLabel = showInterior && interior.floors > 0 ? (interior.volumes ? 'Approx. blueprint props' : 'Blueprint outlines') : null;
  const fitted = map?.registration.status === 'fitted';
  const estimates = useMemo(() => automaticOpenings(map, model), [map, model]);
  const passages = passageCount(estimates);
  const prepCues = estimates.filter(c => c.kind === 'activity').length;
  const [showEstimates, setShowEstimates] = useState(true);
  const [tool, setTool] = useState<DamageKind | null>(null);
  const [marksRevision, setMarksRevision] = useState(0);
  const [unsaved, setUnsaved] = useState<{ key: string; value: WallChange[] } | null>(null);
  const storageKey = annotationKey('wall', matchId, decoded.number, map?.map, native);
  const effectKey = annotationKey('effect', matchId, decoded.number, map?.map, decoded.fileRevision ?? native);
  const effects = useMemo(() => readEffects(effectKey, map, model.duration), [effectKey, map, model.duration]);
  const [showActivity, setShowActivity] = useState(true);
  const marks = useMemo(() => {
    if (!map) return [];
    if (unsaved?.key === storageKey) return restoreMarks(map, model.duration, unsaved.value);
    try { return restoreMarks(map, model.duration, JSON.parse(sessionStorage.getItem(storageKey) ?? '[]')); }
    catch { return []; }
  }, [map, model.duration, storageKey, marksRevision, unsaved]);
  const saveMarks = (value: WallChange[]) => {
    const stored = value.map(mark => ({ ...mark, floorSchema: FLOOR_SCHEMA }));
    try {
      if (value.length) sessionStorage.setItem(storageKey, JSON.stringify(stored));
      else sessionStorage.removeItem(storageKey);
      setUnsaved(null);
      setMarksRevision(v => v + 1);
    } catch { setUnsaved({ key: storageKey, value: stored }); }
  };
  useEffect(() => { setTool(null); }, [storageKey]);
  const changes = useMemo(() => [...marks, ...(showEstimates ? estimates : [])].sort((a, b) => a.time - b.time),
    [marks, estimates, showEstimates]);
  const geometryLabel = [geometry, propsLabel, marks.length ? 'Marked destruction' : null,
    showEstimates && estimates.length ? 'Estimated openings' : null, hasRoomLabels(map?.map) ? ROOM_LABEL_CREDIT.text : null].filter(Boolean).join(' · ');
  const score = recapTeamScore(decoded.score, recorder ?? native?.match.recordingPlayer ?? null, model.players);
  const sideOf = (team: Team) => model.players.find(p => p.team === team && p.side && p.side.toLowerCase() !== 'unknown')?.side ?? null;
  const teamLabel = (team: 0 | 1) => [teamName(native, team) ?? `Team ${team + 1}`, sideOf(team)].filter(Boolean).join(' · ');
  const meta: Meta = { match, map: mapIdentity.name, round: decoded.number, site: decoded.site?.trim() ? decoded.site : round?.site?.trim() ? round.site : null, teams: [teamLabel(0), teamLabel(1)], geometry: geometryLabel,
    score: score.recorderRelative ? `Recorder score ${score.recorderRelative.map(n => n ?? '—').join('–')}`
      : score.teams.some(n => n !== null) ? `Round score ${score.teams.map(n => n ?? '—').join('–')}` : 'Round score unavailable' };

  const [moment, setMoment] = useState<Moment>(() => {
    // A linked event/time names the exact moment; otherwise open on the shared
    // round cursor (clamped into this round) instead of the first highlight.
    const linked = recapInitialSelection(model, initialEventIndex, initialTime);
    if (initialSetup && linked.time !== null) return { time: linked.time, event: null, chapter: null,
      setupView: true, instant: true, focusPoints: [[initialSetup.x, initialSetup.y, initialSetup.z]] };
    if (linked.event) return { time: linked.time, event: linked.event, chapter: null };
    if (linked.time !== null) return { time: linked.time, event: null, chapter: null };
    return firstMoment;
  });
  const [playing, setPlaying] = useState<Playback | null>(null);
  const [playbackOrigin, setPlaybackOrigin] = useState<Playback | null>(null);
  // One Play/Pause transport: this chooses what it plays. The selected-reel
  // preview lives with the export chapters it previews.
  const [playMode, setPlayMode] = useState<'round' | 'highlights'>('round');
  // Bumped when a seek continues round playback, so the loop restarts there.
  const [playKey, setPlayKey] = useState(0);
  const [overview, setOverview] = useState(false);
  const [headingView, setHeadingView] = useState(false);
  const [requestedFloor, setFloorChoice] = useState('auto');
  const floorOptions = map?.floors ?? floors;
  const floorChoice = requestedFloor === 'all' || floorOptions.some(floor => floor.name === requestedFloor) ? requestedFloor : 'auto';
  useEffect(() => {
    if (requestedFloor !== floorChoice) setFloorChoice(floorChoice);
  }, [requestedFloor, floorChoice]);
  useEffect(() => {
    if (sharedFloor === undefined) return;
    setFloorChoice(sharedFloor ?? 'auto');
    // A floor shared from the review header is a framing request too.
    stageFrame.current = { ...stageFrame.current, pivot: null };
  }, [sharedFloor]);
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const [onlyEliminations, setOnlyEliminations] = useState(false);
  const [stage, setStage] = useState<StageHandle | null>(null);
  const [stageFailed, setStageFailed] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => { if (playing || exporting) setTool(null); }, [playing, exporting]);
  const [exportStatus, setExportStatus] = useState<ExportStatus | null>(null);
  const handoff = useClipHandoff(`${meta.map} · Round ${meta.round}`);
  const [progress, setProgress] = useState(0);
  const current = useRef(moment);
  const stageFrame = useRef<StageFrame>({ ...moment, overview: false });
  // Highlight and selected-reel pauses resume from their own cursors. The
  // highlight cursor is monotonic seconds from the cue, not a reel offset, so a
  // normal-speed bridge before the first highlight survives pause and resume.
  const highlightClock = useRef(0);
  const explicitSeek = useRef(initialTime != null);
  const appliedSeekRevision = useRef(0);
  const highlightPlan = useRef<HighlightPlan | null>(null);
  // A validated linked event can establish a moment even without an explicit
  // elapsed seed. Default framing, map re-renders and export never write back.
  const linkedEventOnOpen = useRef(initialTime === null && initialEventIndex !== null
    && moment.event?.sourceIndex === initialEventIndex ? moment.time : null);
  useEffect(() => {
    const time = linkedEventOnOpen.current;
    linkedEventOnOpen.current = null;
    if (time !== null) onTime?.(time);
  }, [onTime]);
  // Bumped when a selection requests framing (the stage continues from the
  // visible camera) and on Reset camera (the stage forgets the held framing).
  const viewKey = useRef(0);
  const viewReset = useRef(0);
  const facingKey = useRef(0);
  const reelTime = useRef(0);
  const beforePreview = useRef<Moment | null>(null);
  const recording = useRef<AbortController | null>(null);
  const feed = useRef<HTMLOListElement>(null);
  const chapters = useMemo(() => recapChapters(model.eliminations), [model]);
  const lastChapter = chapters.at(-1);
  const reelDuration = lastChapter ? lastChapter.offset + lastChapter.duration : 0;
  const rosterTeam = model.players.find(p => p.name === (recorder ?? native?.match.recordingPlayer))?.team ?? null;
  const baseCoach = useMemo(() => coachChapters(model, rosterTeam), [model, rosterTeam]);
  const [aimCoach, setAimCoach] = useState<typeof baseCoach | null>(null);
  useEffect(() => {
    let active = true;
    setAimCoach(null);
    void Promise.all(baseCoach.map(chapter =>
      getMatch(matchId, chapter.featured).then(match => withAimCaption(chapter, match, decoded.number), () => chapter)))
      .then(chapters => { if (active) setAimCoach(chapters); });
    return () => { active = false; };
  }, [baseCoach, matchId, decoded.number]);
  const teamReel = aimCoach ?? baseCoach;
  const plan = useMemo(() => planCoachChapters(teamReel, floors), [teamReel, floors]);
  const [format, setFormat] = useState<'MP4' | 'WebM' | 'Unavailable' | 'Checking…'>('Checking…');
  useEffect(() => {
    let active = true;
    void recapFormatLabel()
      .then(value => { if (active) setFormat(value); })
      .catch(() => { if (active) setFormat('Unavailable'); });
    return () => { active = false; };
  }, []);
  const [chapterSelection, setChapterSelection] = useState<Set<string> | null>(null);
  const defaultSelected = useMemo(() => {
    const keys = defaultReelSelection(teamReel, model, floors);
    return new Set(plan.filter(item => item.usable && keys.has(item.key)).map(item => item.key));
  }, [teamReel, model, floors, plan]);
  const selectedChapters = useMemo(() => chapterSelection ?? defaultSelected, [chapterSelection, defaultSelected]);
  const setSelectedChapters = (selection: Set<string> | ((previous: Set<string>) => Set<string>)) => {
    setChapterSelection(previous => typeof selection === 'function' ? selection(previous ?? selectedChapters) : selection);
  };
  const chosenPlan = useMemo(
    () => plan.filter(item => item.usable && selectedChapters.has(item.key)),
    [plan, selectedChapters]);
  const chosenReel = useMemo(() => chosenPlan
    .map(item => teamReel[Number(item.key.split(':')[0])])
    .filter((chapter): chapter is NonNullable<typeof chapter> => Boolean(chapter)),
  [chosenPlan, teamReel]);
  const reelSequence = JSON.stringify([headingView, ...chosenPlan.map(item => item.key)]);
  const previousReelSequence = useRef(reelSequence);
  const rappelContext = useMemo<RappelContext>(() => map ? mapRappelContext(map) : { floors }, [map, floors]);
  const reelConfig = useMemo(() => ({
    map: meta.map,
    round: meta.round,
    score: meta.score,
    result: round?.winner === 0 || round?.winner === 1 ? `${teamName(native, round.winner) ?? `Team ${round.winner + 1}`} won the round` : 'Round result unknown',
  }), [meta.map, meta.round, meta.score, native, round]);
  const reelPlan = useMemo<ReelPlan>(
    () => buildReelPlan(chosenReel, model, reelConfig, { floors, rappel: rappelContext, headingView }),
    [chosenReel, model, reelConfig, floors, rappelContext, headingView]);
  const teamDuration = reelPlan.totalSeconds;
  const summary = summarizeRecapSelection(plan, selectedChapters, format);
  const events = onlyEliminations ? model.eliminations : model.events;
  const handleFailure = useCallback(() => { setStageFailed(true); recording.current?.abort(new Error('The 3D stage stopped while recording.')); }, []);

  const update = useCallback((next: Moment, refresh = true, cinematic?: StageFrame['cinematic'], instant = false, report = false, floor = floorChoice) => {
    current.current = next;
    // A re-render can refresh the current moment without supplying a camera.
    // Only releaseCinematic switches the stage back to the interactive view.
    const shot = cinematic ?? stageFrame.current.cinematic;
    stageFrame.current = {
      ...next, overview: !shot && overview, instant,
      floorMode: floor === 'auto' || floor === 'all' ? floor : { floor },
      viewKey: viewKey.current, viewReset: viewReset.current, facingKey: facingKey.current,
      pivot: next.pivot !== undefined ? next.pivot : stageFrame.current.pivot,
      cinematic: shot,
    };
    stage?.paint();
    if (refresh) setMoment(next);
    if (report && next.time !== null) onTime?.(next.time);
  }, [overview, stage, floorChoice, onTime]);

  // A reel pause or a new selection must leave the camera under manual control.
  // Otherwise the stale cinematic frame ignores drag, orbit and wheel until the
  // next reel frame replaces it.
  const releaseCinematic = useCallback(() => {
    if (!stageFrame.current.cinematic) return;
    stageFrame.current = { ...stageFrame.current, cinematic: undefined };
    const previous = beforePreview.current;
    beforePreview.current = null;
    if (previous) {
      update(previous, true, undefined, false, true);
    } else {
      stage?.paint();
    }
  }, [stage, update]);

  useLayoutEffect(() => {
    if (reelSequence === previousReelSequence.current) return;
    previousReelSequence.current = reelSequence;
    reelTime.current = 0;
    if (playbackOrigin !== 'reel') return;
    if (playing === 'reel') setPlaying(null);
    setPlaybackOrigin(null);
    releaseCinematic();
    const { time, event } = current.current;
    update({ time, event, chapter: null });
  }, [playing, playbackOrigin, reelSequence, releaseCinematic, update]);

  useEffect(() => { update(current.current, false, undefined, Boolean(current.current.instant)); }, [update, map, floors, model]);
  useEffect(() => () => recording.current?.abort(), []);
  useEffect(() => {
    if (!focusMode) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => focusRef.current?.focus());
    const exit = (event: globalThis.KeyboardEvent) => {
      const root = focusRef.current;
      if (!root || !modalKeyOwned(event, root)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setFocusMode(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      )].filter((element) => element.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); root.focus(); return; }
      // Step through our own list so the browser's order cannot leave the modal.
      event.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const step = event.shiftKey ? -1 : 1;
      const next = at < 0 ? (event.shiftKey ? items.length - 1 : 0) : (at + step + items.length) % items.length;
      items[next].focus();
    };
    window.addEventListener('keydown', exit, true);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', exit, true);
      requestAnimationFrame(() => {
        const toggle = document.querySelector<HTMLElement>('.team-recap .recap-focus-toggle');
        const target = focusReturn.current?.isConnected ? focusReturn.current
          : toggle?.isConnected ? toggle : null;
        if (target) target.focus();
      });
    };
  }, [focusMode]);
  useEffect(() => {
    if (!playing || exporting) return;
    let frame = 0;
    const start = performance.now();
    const from = playing === 'round' ? current.current.time ?? 0
      : playing === 'highlights' ? highlightClock.current : reelTime.current;
    let lastUi = -Infinity;
    const tick = (now: number) => {
      const duration = playing === 'highlights' ? highlightPlan.current?.duration ?? reelDuration
        : playing === 'reel' ? teamDuration : model.duration;
      const elapsed = Math.min(duration, from + (now - start) / 1000);
      const refresh = now - lastUi >= 60 || elapsed === duration;
      if (refresh) lastUi = now;
      if (playing === 'round') update({ time: elapsed, event: null, chapter: null }, refresh, undefined, false, true);
      else if (playing === 'reel') {
        const next = previewReelFrame(reelPlan, elapsed, model);
        reelTime.current = elapsed;
        if (next) update({
          time: next.time, event: next.event, chapter: next.chapter,
          featured: next.featured, caption: next.caption, takeaway: next.takeaway,
          opponent: next.opponent, aim: next.aim, cameraLabel: next.cameraLabel,
          card: next.card, floorLabel: next.floorLabel, rappel: Boolean(next.rappel),
        }, refresh || next.event !== current.current.event, next.cinematic, false, true);
      } else {
        const plan = highlightPlan.current;
        const next = plan ? recapHighlightFrame(chapters, plan, elapsed) : null;
        highlightClock.current = elapsed;
        if (next) update({ time: next.time, event: next.event, chapter: next.chapter },
          refresh || next.event !== current.current.event, undefined, false, true);
      }
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else { setPlaying(null); releaseCinematic(); }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, playKey, exporting, reelDuration, chapters, model, model.duration, update, chosenReel, teamDuration, releaseCinematic, reelPlan]);
  const activeId = moment.event?.id;
  useEffect(() => {
    if (!activeId || (!playing && !exporting)) return;
    const list = feed.current;
    const row = list?.querySelector('[aria-current="true"]');
    if (!list || !row) return;
    const viewport = list.getBoundingClientRect();
    const selected = row.getBoundingClientRect();
    if (selected.top < viewport.top) list.scrollTop -= viewport.top - selected.top + 4;
    else if (selected.bottom > viewport.bottom) list.scrollTop += selected.bottom - viewport.bottom + 4;
  }, [activeId, playing, exporting]);

  // A new framing request takes the camera back from manual control; the stage
  // eases from the view on screen, so the reset never jumps.
  // A double-clicked pivot is cleared by any new framing request, matching Aim.
  const clearPivot = () => {
    if (stageFrame.current.pivot === null) return;
    stageFrame.current = { ...stageFrame.current, pivot: null };
  };
  const reframe = () => { viewKey.current += 1; clearPivot(); };
  // Reset camera and entering Map overview restore the default view; the stage
  // returns to the default orbit angle and drops manual control.
  const resetView = clearPivot;
  // Choosing a floor is a framing request: follow the new band and release the
  // manual camera instead of leaving the floor swinging around a stale target.
  // The stage keeps the current zoom for the floor-only change.
  const chooseFloor = (floor: string | null) => {
    setFloorChoice(floor ?? 'auto');
    onFloor?.(floor);
    clearPivot();
  };
  // Double-clicking the map re-pivots the orbit without moving the camera.
  const pivotStage = (point: Position) => {
    if (exporting || !hasSpatial || stageFailed || stageFrame.current.cinematic) return;
    stageFrame.current = { ...stageFrame.current, pivot: point };
    stage?.paint();
  };
  const navActions = useRef<CameraNavActions | null>(null);
  navActions.current = stage ? {
    ...stage.nav,
    fitView: () => {
      resetView();
      viewReset.current += 1;
      setOverview(false);
      update(current.current, true, undefined, reducedMotion.matches);
    },
  } : null;
  const compassAngle = useCallback(() => stage?.compassAngle() ?? 0, [stage]);
  // Seeking keeps the current framing (and who it follows). It never returns to
  // the map view; use Map overview or Reset camera for that.
  const seek = (time: number, focus?: Pick<Moment, 'focusPlayers' | 'focusPoints'>, floor = floorChoice) => {
    explicitSeek.current = true;
    const next = Math.min(model.duration, Math.max(0, time));
    // Like a media player: a seek during full-round playback keeps playing from
    // the new time. Highlights and the reel preview pause, since the seek leaves
    // their sequence.
    const resume = playing === 'round' && !focus && next < model.duration;
    setPlaying(resume ? 'round' : null);
    if (resume) setPlayKey(key => key + 1);
    setPlaybackOrigin(null);
    reelTime.current = 0;
    releaseCinematic();
    if (focus) { setOverview(false); reframe(); }
    update({ time: next, event: null, chapter: null, ...focus }, true, undefined, false, true, floor);
  };
  useEffect(() => {
    if (!externalSeekPending(appliedSeekRevision.current, seekRequest)) return;
    appliedSeekRevision.current = seekRequest!.revision;
    seek(seekRequest!.t);
  }, [seekRequest]);
  // Frame a review cue at its exact time: its players' poses, or the located
  // eliminations they took part in at that moment when no pose is available.
  const showMoment = (t: number, players: string[]) => {
    const near = model.eliminations.filter(e => e.time !== null && Math.abs(e.time - t) <= 1
      && (players.length === 0 || players.includes(e.actor ?? '') || players.includes(e.target ?? '')));
    const focusPoints = near.flatMap(e => [e.actorPosition, e.targetPosition]).filter((p): p is Position => p !== null);
    const named = players.length ? players : near.flatMap(e => [e.actor, e.target]).filter((n): n is string => Boolean(n));
    seek(t, { focusPlayers: named, focusPoints });
  };
  const selectEvent = (event: RecapEvent) => {
    explicitSeek.current = false;
    setPlaying(null);
    setPlaybackOrigin(null);
    setOverview(false);
    clearPivot();
    reelTime.current = 0;
    releaseCinematic();
    reframe();
    update({ time: event.time, event, chapter: null }, true, undefined, false, true);
  };
  const selectAdjacent = (offset: number) => {
    if (!events.length) return;
    const index = events.findIndex(e => e.id === activeId);
    const next = events[index < 0 ? offset < 0 ? events.length - 1 : 0 : Math.min(events.length - 1, Math.max(0, index + offset))];
    if (next) selectEvent(next);
  };
  const toggleRound = () => {
    if (playing === 'round') { setPlaying(null); setMoment(current.current); releaseCinematic(); return; }
    if (!hasSpatial || stageFailed) return;
    if (current.current.time === null || current.current.time >= model.duration) seek(0);
    releaseCinematic();
    setPlaybackOrigin(null);
    setPlaying('round');
  };
  const toggleHighlights = () => {
    if (playing === 'highlights') { setPlaying(null); setMoment(current.current); releaseCinematic(); return; }
    if (!chapters.length) return;
    setOverview(false);
    releaseCinematic();
    if (playbackOrigin !== 'highlights') {
      const { time, event } = current.current;
      const plan = recapHighlightPlan(chapters, time, playbackOrigin === 'reel' || event?.time !== time ? null : event,
        explicitSeek.current && playbackOrigin !== 'reel');
      highlightPlan.current = plan;
      highlightClock.current = 0;
    } else if (!highlightPlan.current || highlightClock.current >= highlightPlan.current.duration) {
      // A finished pass restarts at the top rather than resuming the last cue.
      highlightPlan.current = recapHighlightPlan(chapters, null, null);
      highlightClock.current = 0;
    }
    const plan = highlightPlan.current;
    if (!plan) return;
    const next = recapHighlightFrame(chapters, plan, highlightClock.current);
    if (next) update({ time: next.time, event: next.event, chapter: next.chapter }, true, undefined, false, true);
    setPlaybackOrigin('highlights');
    setPlaying('highlights');
  };
  const toggleReel = () => {
    if (playing === 'reel') { setPlaying(null); releaseCinematic(); return; }
    if (!chosenReel.length) return;
    beforePreview.current = current.current;
    if (reelTime.current >= teamDuration) reelTime.current = 0;
    // From the top, the preview starts from the same facings as the export.
    if (reelTime.current === 0) facingKey.current += 1;
    const next = previewReelFrame(reelPlan, reelTime.current, model);
    if (next) update({
      time: next.time, event: next.event, chapter: next.chapter,
      featured: next.featured, caption: next.caption, takeaway: next.takeaway,
      opponent: next.opponent, aim: next.aim, cameraLabel: next.cameraLabel,
      card: next.card, floorLabel: next.floorLabel, rappel: Boolean(next.rappel),
    }, true, next.cinematic, false, true);
    setPlaybackOrigin('reel');
    setPlaying('reel');
  };
  const togglePlay = () => {
    if (playing === 'reel') { toggleReel(); return; }
    if (playMode === 'highlights') toggleHighlights(); else toggleRound();
  };
  const choosePlayMode = (mode: 'round' | 'highlights') => {
    if (mode === playMode) return;
    setPlayMode(mode);
    // Switching while round or highlights play continues in the new mode.
    if (playing === 'round' && mode === 'highlights') toggleHighlights();
    else if (playing === 'highlights' && mode === 'round') toggleRound();
  };
  const toggleChapter = (key: string) => {
    setSelectedChapters(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const keyboard = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (exporting || event.altKey || event.ctrlKey || event.metaKey ||
      target.closest?.('input, button, a, select, textarea, summary, [contenteditable]')) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      seek((current.current.time ?? 0) + (event.shiftKey ? 5 : 1) * (event.key === 'ArrowRight' ? 1 : -1));
    } else if (event.code === 'Space') {
      event.preventDefault();
      togglePlay();
    }
  };

  const download = async () => {
    const duration = teamDuration;
    if (!stage || !duration || duration > REEL_MAX_SECONDS || recording.current || stageFailed || mapLoading) return;
    const controller = new AbortController();
    recording.current = controller;
    const wasPreviewing = beforePreview.current !== null;
    const previous = beforePreview.current ?? current.current;
    const visibleFrame = { ...firstMoment };
    const pivot = stageFrame.current.pivot;
    facingKey.current += 1;
    let lastUi = -Infinity;
    let lastTransition: number | null = null;
    setPlaying(null);
    setExporting(true);
    setProgress(0);
    setExportStatus(null);
    handoff.reset();
    try {
      const { blob, extension } = await captureRecap({ canvas: stage.canvas, durationMs: duration * 1000, signal: controller.signal,
        beforeFrame: elapsed => {
          const next = exportReelFrame(reelPlan, elapsed, model);
          if (!next) return;
          lastTransition = next.transition?.progress ?? null;
          const refresh = elapsed - lastUi >= 100 || visibleFrame.chapter !== next.chapter;
          Object.assign(visibleFrame, {
            time: next.time, event: next.event, chapter: next.chapter, featured: next.featured,
            caption: next.caption, takeaway: next.takeaway, opponent: next.opponent,
            aim: next.aim, cameraLabel: next.cameraLabel, card: next.card,
            floorLabel: next.floorLabel, rappel: Boolean(next.rappel),
          });
          stageFrame.current = { ...visibleFrame, overview: false, cinematic: next.cinematic, viewKey: viewKey.current, viewReset: viewReset.current, facingKey: facingKey.current, pivot };
          stage.paint({ width: 1280, height: 720 });
          if (refresh) { lastUi = elapsed; setProgress(Math.min(1, elapsed / (duration * 1000))); setMoment({ ...visibleFrame }); }
        },
        renderHud: (ctx, width, height) => drawHud(ctx, width, height, meta, visibleFrame, chosenReel.length, model, reelPlan),
        transition: () => lastTransition,
      });
      controller.signal.throwIfAborted();
      await handoff.deliver(blob, clipStem(meta.map, meta.round, 'team-recap'), extension);
    } catch (reason) {
      const cancelled = reason instanceof DOMException && reason.name === 'AbortError';
      setExportStatus({ message: cancelled ? 'Recording cancelled.' : reason instanceof Error ? reason.message : 'Could not record the recap.', error: !cancelled });
    } finally {
      recording.current = null;
      beforePreview.current = null;
      stageFrame.current = { ...stageFrame.current, cinematic: undefined, pivot };
      // Restore the interactive moment without passing an exported event to
      // the framing logic, including on cancel or a lost WebGL context.
      if (stage.canvas.isConnected) update(previous, true, undefined, false, wasPreviewing);
      setExporting(false);
    }
  };

  const detail = moment.event ? describe(moment.event) : null;
  const participantCount = moment.event ? Number(Boolean(moment.event.actorPosition)) + Number(Boolean(moment.event.targetPosition)) : null;
  const stagePoses = recapPoses(model, moment.time, moment.event, rappelContext);
  const rappelNames = stagePoses.filter(pose => pose.rappel).map(pose => pose.player.name);
  const noPoses = hasSpatial && stagePoses.length === 0;
  const poseOf = new Map(stagePoses.map(pose => [pose.player.name, pose]));
  const subjectPose = poseOf.get(recorder ?? native?.match.recordingPlayer ?? '');
  const roomFloor = subjectPose && !subjectPose.ghost ? recapFloor(subjectPose.point, floors) : null;
  const room = subjectPose && (floorChoice === 'auto' || floorChoice === 'all' || floorChoice === roomFloor)
    ? roomAt(map, roomFloor, subjectPose.point[0], subjectPose.point[1]) : null;
  const timedCount = model.eliminations.filter(e => e.time !== null).length;
  const stageClock = moment.time === null ? 'Time unknown' : clockLabel(moment.time, model.plantTime);
  const activeChanges = visibleChanges(changes, moment.time);
  const estimatedCount = passageCount(activeChanges);
  const charges = pendingCharges(changes, moment.time).filter(c =>
    floorChoice === 'auto' || floorChoice === 'all' || floorChoice === c.floor);
  const activeEffects = showActivity && !exporting && !stageFrame.current.cinematic
    ? effects.filter(e => (floorChoice === 'auto' || floorChoice === 'all' || floorChoice === e.floor) && effectAt(e, moment.time))
    : [];
  const marking = fitted && tool && !playing && !exporting && moment.time !== null && !stageFrame.current.cinematic;
  const stageMode = exporting ? 'Recording reel'
    : moment.card === 'title' ? 'Reel title card'
      : moment.card === 'outro' ? 'Reel outro'
        : moment.chapter !== null
          ? `${playbackOrigin === 'reel' ? 'Selected reel' : 'Highlight'} ${moment.chapter + 1} / ${playbackOrigin === 'reel' ? chosenReel.length : chapters.length}`
          : moment.event ? 'Selected event' : 'Round overview';

  const elapsedLabel = moment.time === null ? 'Time unknown' : `${fmtSeconds(moment.time)} elapsed`;
  const floorText = !floors.length ? null : floorChoice === 'all' ? 'All floors'
    : floorChoice === 'auto' ? (roomFloor ?? 'Floor auto') : floorChoice;
  const primaryCue = story?.[0] ?? null;
  const otherCues = story?.slice(1) ?? [];
  const enterFocus = () => {
    if (exporting) return;
    focusReturn.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFocusMode(true);
  };

  const compactContext = <div className="recap-compact-context" aria-label="Recap context">
    <span className="recap-compact-context__where" title={`${meta.map} · R${meta.round}`}>
      <strong>{meta.map}</strong> · R{meta.round}{floorText ? ` · ${floorText}` : ''}
    </span>
    <span className="recap-compact-context__time">{elapsedLabel}</span>
    <button type="button" className="recap-button recap-focus-toggle" aria-pressed={focusMode} onClick={enterFocus}
      disabled={exporting} title={exporting ? 'Finish or cancel recording before entering focus mode' : 'Show the stage and playback full screen'}>Focus</button>
  </div>;

  const exportButton = exporting
    ? <button className="recap-button" type="button" onClick={() => recording.current?.abort()}>Cancel recording</button>
    : <button className="recap-button" type="button" onClick={() => void download()} disabled={!stage || stageFailed || !teamDuration || teamDuration > REEL_MAX_SECONDS || mapLoading || loading || !aimCoach}>
      <DownloadIcon /> Download team coaching reel
    </button>;
  const exportStatusElement = exporting ? <span role="status">Recording · {Math.round(progress * 100)}% · Keep this tab visible</span>
    : exportStatus ? <span role={exportStatus.error ? 'alert' : 'status'}>{exportStatus.message}</span>
      : <span>{teamDuration
        ? teamDuration > REEL_MAX_SECONDS
          ? `${teamDuration.toFixed(1)}s · Select fewer moments to fit the ${REEL_MAX_SECONDS}s recording limit`
          : `${teamDuration.toFixed(1)}s · ${summary.count} of ${summary.usable} moments · Top-down + 3D · ${summary.format}`
        : plan.some(item => item.usable) ? 'Choose at least one usable chapter' : 'No usable team chapters for export'}</span>;
  const exportContent = <div className="recap-export">
    {exportButton}
    {!exporting && handoff.panel}
    {exportStatusElement}
  </div>;

  const desktopCues = !!story?.length && <section className="recap-cues" aria-label="Spatial review cues">
    <strong>Spatial review cues</strong>
    <ul>{story.slice(0, 3).map((cue, index) => <li key={`${cue.category}:${cue.t}:${index}`}>
      <span>{cue.title}</span>
      <button type="button" className="recap-button" disabled={exporting || cue.jump.t == null}
        aria-label={`Show moment: ${cue.title}`}
        onClick={() => { if (cue.jump.t != null) showMoment(cue.jump.t, cue.jump.players ?? []); }}>Show moment</button>
    </li>)}</ul>
  </section>;

  const sourceStatus = (loading || error) && <div className="recap-source" role={error ? 'alert' : 'status'}>
    {loading ? 'Loading native tracks…' : `Native tracks are not available for this round (${error}). Feed-only recap: decoded events are shown on a nominal round length, so their timeline positions are estimated.`}
    {error && <button type="button" className="recap-button" onClick={onRetry} disabled={exporting}>Retry native decode</button>}
  </div>;

  const overviewButton = hasSpatial && !stageFailed && <button type="button" className="recap-button recap-view-toggle" disabled={exporting || playing === 'reel'} aria-pressed={overview} onClick={() => {
    if (!overview) resetView();
    setOverview(v => !v);
  }}>
    {overview ? 'Frame action' : 'Map overview'}
  </button>;

  const navPad = stage && !stageFailed && !exporting && playing !== 'reel'
    ? <CameraNavPad actionsRef={navActions} getCompassAngle={compassAngle} placement="center-right" label="Team recap" />
    : null;

  const plantBanner = model.plantTime !== null && moment.time !== null && moment.time >= model.plantTime && (
      <div className="recap-plant-banner" role="status">
        Defuser planted · {fmtSeconds(model.plantTime)} elapsed{model.likelyPlanter && ` · Likely planter: ${model.likelyPlanter}`}
      </div>
    );
  const chargeBanner = charges.length > 0 && <small className="recap-charge">On wall · {[...new Set(charges.map(chargeLabel))].join(' / ')}</small>;
  const stageElement = <div className="recap-stage map-pan-surface" tabIndex={0} aria-label="Round 3D stage. Left-drag orbits, right-drag, middle-drag or Shift-drag pans, wheel zooms toward the pointer."
    onContextMenu={event => { if (stage) event.preventDefault(); }}>
    {!stageFailed && <div className="recap-stage__canvas"><RecapStage effects={effects} showActivity={showActivity} changes={changes} markWall={marking ? (wall, point, floorName) => {
      const floor = map?.floors.find(f => f.name === floorName);
      if (!floor || !tool || moment.time === null) return;
      saveMarks([...marks, { wall, floor: floor.name, time: moment.time, along: wallDistance(wall, point), kind: tool, source: 'marked' }]);
      setTool(null);
    } : undefined} model={model} map={map} floors={floors} frame={stageFrame} showInterior={showInterior} rappel={rappelContext} site={meta.site} onReady={setStage} onFailure={handleFailure} onPivot={pivotStage} /></div>}
    {compact && <div className="recap-stage__status">{plantBanner}{chargeBanner}</div>}
    {!compact && <div className="recap-stage__top">
      <div className="recap-location"><span className="recap-kicker">{stageMode}</span><strong>{meta.map}</strong>{room ? <small title="Estimated from the registered floor plan">{subjectPose?.player.name} · ≈ {room}</small> : meta.site && <small>{meta.site}</small>}
        {marking ? <small>Click an amber wall to mark {tool}</small> : activeChanges.length > 0 &&
          <small>{activeChanges.filter(c => c.source === 'marked').length} wall marks · {estimatedCount} estimated {estimatedCount === 1 ? 'opening' : 'openings'}</small>}
        {chargeBanner}
        {activeEffects.length > 0 && <small>Marked {Array.from(new Set(activeEffects.map(e => e.kind))).join(' and ')}</small>}
      </div>
      <div className="recap-clock"><small>R{meta.round} · HUD CLOCK</small><strong>{stageClock}</strong><small>{meta.score}</small></div>
    </div>}
    {stageFailed && <p className="recap-stage__notice">3D rendering unavailable. Use the event feed to review this round.</p>}
    {!stageFailed && !hasSpatial && <p className="recap-stage__notice">{loading ? 'Loading player positions…' : 'No player positions available for this round.'}</p>}
    {noPoses && !stageFailed && <p className="recap-stage__notice">{moment.time === null ? 'No verified time. No player positions shown.' : 'No player positions available at this time.'}</p>}
    {!stageFailed && rappelNames.length > 0 && <p className="recap-stage__notice recap-stage__notice--rappel" role="status">
      Rappelling (inferred) · {rappelNames.join(', ')} · from recorded motion, not a decoded pose
    </p>}
    {!compact && <div className="recap-stage__bottom">
      <div className="recap-stage__event">
        {plantBanner}
        {moment.cameraLabel && <small>{moment.cameraLabel}{headingOnlyCamera(moment.cameraLabel) ? ' · eye height assumed 1.6 m · pitch drawn level · visibility not reconstructed' : ''}</small>}
        {detail ? <><strong>{detail.lead && <><span style={{ color: recapColor(moment.event?.actorTeam ?? null) }}>{detail.lead}</span><span> {detail.verb} </span></>}<span style={{ color: recapColor(moment.event?.targetTeam ?? null) }}>{detail.subject}</span></strong>
           <small>{moment.time !== null && moment.event!.time !== null && moment.time < moment.event!.time ? 'Replay lead-in' : eventEvidence(moment.event!, participantCount ?? 0)} · {moment.time === null && moment.event!.clock ? `Feed clock ${moment.event!.clock}` : geometryLabel}</small></>
          : <><strong>{moment.time === null ? 'No verified round time' : `${fmtSeconds(moment.time)} elapsed`}</strong><small>{stageFailed ? 'Event feed available' : mapLoading ? 'Checking map registration…' : geometryLabel}</small></>}
        {moment.caption && <small>{moment.caption}</small>}
        {moment.takeaway && <small style={{ color: '#ffe16a' }}>TRY: {moment.takeaway}</small>}
      </div>
      {overviewButton}
    </div>}
    {!compact && navPad}
  </div>;

  const ending = useMemo(() => round ? roundEnding(model, round.winner) : null, [model, round]);
  const scrubber = <div className="recap-scrubber">
    <label className="sr-only" htmlFor="recap-time">Seek round elapsed time</label>
    <input id="recap-time" type="range" min={0} max={model.duration} step={0.01} value={moment.time ?? 0} disabled={exporting}
      aria-valuetext={moment.time === null ? 'Current event has no verified time' : `${fmtSeconds(moment.time)} elapsed`} onChange={e => seek(Number(e.currentTarget.value))} />
    <div className={`recap-ticks${round ? '' : ' recap-ticks--estimated'}`} data-testid="recap-ticks" aria-hidden="true">{model.eliminations.map(e => e.time === null ? null : <i key={e.id}
      style={{ left: `${(e.time / model.duration) * 100}%`, background: recapColor(e.actorTeam ?? e.targetTeam) }} />)}
      {ending && <b className={`recap-ticks__end recap-ticks__end--${ending.basis}${ending.estimated ? ' recap-ticks__end--estimated' : ''}`} data-testid="round-end-marker"
        style={{ left: `${Math.min(100, (ending.time / model.duration) * 100)}%` }} />}</div>
    <div className="recap-scrubber__ends"><span>0:00</span><span>{round ? `${fmtSeconds(model.duration)} elapsed` : 'length unknown'}</span></div>
    <p className="recap-scrubber__end" role="note" data-testid="round-end-note">{ending ? ending.label : 'Feed-only recap: round length and ending are unknown, and tick positions are estimated from the feed clock over a nominal length, not measured.'}</p>
  </div>;

  const playButton = <button type="button" className="recap-button recap-button--primary recap-play"
    disabled={exporting || (playMode === 'highlights' ? !chapters.length : !hasSpatial || stageFailed) && playing !== 'reel'}
    aria-label={playing ? `Pause ${playing === 'reel' ? 'reel preview' : playing === 'highlights' ? 'highlights' : 'full round'}` : `Play ${playMode === 'highlights' ? 'highlights' : 'full round'}`}
    title="Space also plays and pauses" onClick={togglePlay}>
    <TransportIcon playing={Boolean(playing)} />{playing ? 'Pause' : 'Play'}
  </button>;
  const modeButtons = <div className="recap-mode" role="group" aria-label="What Play plays">
    <button type="button" aria-pressed={playMode === 'round'} disabled={exporting || !hasSpatial || stageFailed}
      title="Play the whole round from the timeline position" onClick={() => choosePlayMode('round')}>Full round</button>
    <button type="button" aria-pressed={playMode === 'highlights'} disabled={exporting || !chapters.length}
      title="Jump between eliminations, starting at the selected moment; restarts at the first highlight after the last" onClick={() => choosePlayMode('highlights')}>Highlights</button>
  </div>;
  const stepButtons = <>
    <button type="button" className="recap-button recap-step" title="Previous event" aria-label="Previous event" disabled={exporting || !events.length || activeId === events[0]?.id} onClick={() => selectAdjacent(-1)}>‹</button>
    <button type="button" className="recap-button recap-step" title="Next event" aria-label="Next event" disabled={exporting || !events.length || activeId === events.at(-1)?.id} onClick={() => selectAdjacent(1)}>›</button>
  </>;
  const prone = useMemo(() => model.players.flatMap(player => (player.possibleProne ?? []).map(([start,end]) =>
    ({name: player.name, start, end}))).sort((a,b) => a.start-b.start), [model]);
  const stageOptionControls = <>
    {stage && prone.length > 0 && <select aria-label="Jump to possible prone" disabled={exporting} value=""
      style={{maxWidth:'min(15rem, 100%)'}} onChange={event => {
        if (!event.target.value) return;
        const {name,start,end} = prone[Number(event.target.value)];
        chooseFloor(null);
        seek((start + end) / 2, {focusPlayers:[name]}, 'auto');
      }}>
      <option value="" disabled>Possible prone · {prone.length}</option>
      {prone.map(({name,start,end},i) => <option key={i} value={i}>{start.toFixed(2)}–{end.toFixed(2)} s · {name}</option>)}
    </select>}
    {!stageFailed && <button type="button" className="recap-button" aria-pressed={showActivity}
      onClick={() => setShowActivity(v => !v)} title={activityHint}>Activity</button>}
    {stage && observations.length > 0 && <select aria-label="Jump to gadget observation" value="" disabled={exporting}
      style={{ maxWidth: 'min(15rem, 100%)' }} onChange={event => {
        const row = observations[Number(event.target.value)];
        if (!row || !event.target.value) return;
        const nextFloor = row.floor ?? 'auto';
        setShowActivity(true);
        setFloorChoice(nextFloor);
        onFloor?.(row.floor);
        clearPivot();
        const { x, y, z } = row.candidate;
        seek(row.time, { focusPoints: [[x, y, z]] }, nextFloor);
      }}>
      <option value="" disabled>Gadgets · {observations.length}</option>
      {observations.map(row => <option key={row.index} value={row.index} title={candidateBasisTitle(row.candidate)}>
        {row.time.toFixed(1)} s · {candidateLabel(row.candidate)} · {row.floor ?? '—'}
      </option>)}
    </select>}
    {!stageFailed && interior.floors > 0 && <button type="button" className="recap-button" aria-pressed={showInterior}
      disabled={exporting} onClick={() => setShowInterior(value => !value)} title={INTERIOR_REFERENCE_HINT}>Blueprint props</button>}
    {stage && (map?.floors.length || floors.length) ? <label>Floor{' '}
      <select aria-label="Recap floor" value={floorChoice} disabled={exporting} onChange={event => chooseFloor(event.target.value === 'auto' ? null : event.target.value)}>
        <option value="auto">Auto</option><option value="all">All floors</option>
        {floorOptions.map(floor => <option key={floor.name} value={floor.name}>{floor.name}</option>)}
      </select>
    </label> : null}
    {stage && <RoomLabelCredit map={map?.map} />}
    {stage && <button type="button" className="recap-button" disabled={exporting || playing === 'reel'} title={playing === 'reel' ? 'Pause the selected reel to control the camera' : undefined} onClick={() => {
      resetView();
      viewReset.current += 1;
      setOverview(false);
      update(current.current, true, undefined, reducedMotion.matches);
    }}>Reset camera</button>}
  </>;

  const transportElement = compact
    ? <div className="recap-transport recap-transport--compact">
      {scrubber}
      <div className="recap-controls recap-controls--primary">{playButton}{modeButtons}</div>
    </div>
    : <div className="recap-transport">
      {scrubber}
      <div className="recap-controls">
        {playButton}
        {modeButtons}
        {stageOptionControls}
        <span className="recap-controls__spacer" />
        {stepButtons}
      </div>
    </div>;

  const questionElement = <section className="recap-question" aria-label="Review this moment">
    <div className="recap-question__text">
      <span className="recap-kicker">{primaryCue ? 'Review this moment' : moment.takeaway ? 'Try this' : 'Selected moment'}</span>
      <strong>{primaryCue ? primaryCue.title : moment.takeaway ? moment.takeaway : detail ? <>
        {detail.lead && <><span style={{ color: recapColor(moment.event?.actorTeam ?? null) }}>{detail.lead}</span><span> {detail.verb} </span></>}
        <span style={{ color: recapColor(moment.event?.targetTeam ?? null) }}>{detail.subject}</span>
      </> : elapsedLabel}</strong>
      {primaryCue && detail ? <small>{detail.lead ? `${detail.lead} ${detail.verb} ` : ''}{detail.subject}</small>
        : detail ? <small>{moment.time !== null && moment.event!.time !== null && moment.time < moment.event!.time ? 'Replay lead-in' : eventEvidence(moment.event!, participantCount ?? 0)}</small> : null}
    </div>
    <div className="recap-question__actions">
      {primaryCue && <button type="button" className="recap-button" disabled={exporting || primaryCue.jump.t == null}
        aria-label={`Show moment: ${primaryCue.title}`}
        onClick={() => { if (primaryCue.jump.t != null) showMoment(primaryCue.jump.t, primaryCue.jump.players ?? []); }}>Show moment</button>}
      {events.length > 0 && stepButtons}
    </div>
  </section>;

  const damageElement = fitted && !stageFailed && <details className="recap-damage" onToggle={event => { if (!event.currentTarget.open) setTool(null); }}>
    <summary>Rotations &amp; destruction · {passages} possible {passages === 1 ? 'passage' : 'passages'} · {prepCues} prep cues · {marks.length} marked</summary>
    <p>An amber striped marker shows a possible wall charge until its record ends. A later crossing supports the cyan opening at that time. When two later crossings support the same lane as a possible gadget or shot cue, the estimated opening starts at the cue time. The cause, damage time and shape remain uncertain. Violet prep cues need a nearby crossing before a rotation appears. Hatch estimates wait for a stable landing. Close parallel faces count once.</p>
    <div className="recap-controls">
      <label><input type="checkbox" checked={showEstimates} disabled={exporting || !estimates.length}
        onChange={e => setShowEstimates(e.target.checked)} /> Show automatic estimates</label>
      {(['rotate', 'breach', 'destroy'] as const).map(kind =>
        <button key={kind} type="button" className="recap-button" aria-pressed={tool === kind}
          disabled={exporting || moment.time === null}
          onClick={() => {
            if (moment.time === null) return;
            setPlaying(null);
            setMoment(current.current);
            releaseCinematic();
            setTool(tool === kind ? null : kind);
          }}>{kind === 'rotate' ? 'Rotate hole' : kind === 'breach' ? 'Wide breach' : 'Remove panel'}</button>)}
      <button type="button" className="recap-button" disabled={exporting || !marks.length}
        onClick={() => saveMarks(marks.slice(0, -1))}>Undo mark</button>
    </div>
    <p>Choose a shape and click an amber wall. Paired ticks above the wall and lines on the floor mark the passage. Cyan shows estimates. Pink shows your marks, {unsaved?.key === storageKey ? 'temporary until you leave this view' : 'saved for this tab and round'}. Enabled changes appear in 3D exports.</p>
    {changes.length > 0 && <div className="recap-controls">{changes.map((change, i) =>
      <button key={i} type="button" className="recap-button" disabled={exporting} onClick={() => {
        const [x, y] = openingCenter(change);
        const z = map.floors.find(f => f.name === change.floor)!.zBase;
        chooseFloor(change.floor);
        seek(change.time, { focusPoints: [[x, y, z + 0.6]] }, change.floor);
      }}>{change.floor} · {openingEvidenceLabel(change) ?? <>{change.time.toFixed(2)}s · {change.source === 'marked' ? 'Marked ' + change.kind :
        change.kind === 'activity' ? 'Prep · possible damage' : change.kind === 'hatch' ? 'Estimated open hatch' :
        change.kind === 'breach' ? 'Estimated wider breach' : change.prep ? 'Rotation · prep + crossing' : 'Estimated rotation'}</>}</button>)}</div>}
  </details>;

  const legendElement = <div className="recap-legend" aria-label="Teams">
    {([0, 1] as const).map(team => <span key={team} style={{ '--recap-team': recapColor(team) } as CSSProperties}>
      <i /> {team === 0 ? 'A' : 'B'} · {meta.teams[team]}{score.teams[team] !== null && <b>{score.teams[team]}</b>}
    </span>)}
    <span style={{ '--recap-team': recapColor(null) } as CSSProperties}><i /> ? · Unknown team</span>
    {round?.winner != null && (round.winner === 0 || round.winner === 1) && <strong>Round won by {teamName(native, round.winner) ?? `Team ${round.winner + 1}`}</strong>}
  </div>;

  const shortcutsList = <dl className="recap-keys-list">
    <div><dt>Space</dt><dd>Play / pause</dd></div>
    <div><dt>← / →</dt><dd>Seek 1 s</dd></div>
    <div><dt>Shift + ← / →</dt><dd>Seek 5 s</dd></div>
    <div><dt>Drag</dt><dd>Left: orbit · Right/middle/Shift: pan · Wheel: zoom</dd></div>
  </dl>;

  const feedContent = <div className="recap-feed__inner">
    <div className="recap-feed__header"><p className="recap-kicker">All players</p><h3>Round event feed</h3>
      <p>{model.eliminations.length} eliminations <span>·</span> {model.eliminations.length - timedCount} without verified time</p>
      <div className="recap-filters" role="group" aria-label="Filter event feed">
        <button type="button" aria-pressed={!onlyEliminations} onClick={() => setOnlyEliminations(false)}>All <b>{model.events.length}</b></button>
        <button type="button" aria-pressed={onlyEliminations} onClick={() => setOnlyEliminations(true)}>Eliminations <b>{model.eliminations.length}</b></button>
      </div>
      <p className="recap-feed__note">Eliminations come from the feed. HP follows the replay playhead.</p>
      {model.players.some(player => player.health) && <details open>
        <summary>Player health and status</summary>
        <ul className="replay-health-roster">{model.players.map(player => {
          const life = recapLife(model, player.name, moment.time);
          const pose = poseOf.get(player.name);
          return <li key={player.name}>
            <span>{player.name}</span><HealthBar health={recapHealth(model, player.name, moment.time)} />
            <span className={`recap-life recap-life--${life.state}`} title={life.state === 'downed' || life.state === 'revived'
              ? 'Inferred from the replay health track; the replay does not decode down or revive events.' : undefined}>
              {life.label}
            </span>
            {pose?.ghost && <span className="recap-life recap-life--gap">
              Last known position, {pose.lastSeenAge?.toFixed(1)} s ago
            </span>}
          </li>;
        })}</ul>
        <p className="recap-feed__note">Downed and revived are inferred from HP; neither is a kill. A track gap shows the last observed pose only.</p>
      </details>}
      {model.players.some(player => player.stance) && <details open>
        <summary>Candidate stance</summary>
        <ul className="replay-health-roster">{model.players.map(player => <li key={player.name}>
          <span>{player.name}</span><StanceGlyph reading={stanceAt(player.stance, moment.time ?? Number.NaN, model.deaths.get(player.name) ?? null)} />
        </li>)}</ul>
        <p className="recap-feed__note">Timed transitions only; unknown before the first recorded change.</p>
      </details>}
    </div>
    <section className="recap-chapters" aria-labelledby="recap-chapters-title">
      <div className="recap-chapters__head">
        <h3 id="recap-chapters-title">Export chapters</h3>
        <div>
          <button type="button" className="recap-button" disabled={exporting || !chosenReel.length || stageFailed} onClick={toggleReel}
            title="Play the top-down and 3D passes with the same timing and captions as the download">
            <TransportIcon playing={playing === 'reel'} />{playing === 'reel' ? 'Pause preview' : 'Preview reel'}
          </button>
          <button type="button" className="recap-button" disabled={exporting}
            onClick={() => setSelectedChapters(new Set(plan.filter(item => item.usable).map(item => item.key)))}>All usable</button>
          <button type="button" className="recap-button" disabled={exporting}
            onClick={() => setSelectedChapters(new Set())}>None</button>
        </div>
      </div>
      <p className="recap-chapters__summary" role="status">
        {summary.count} of {summary.usable} moments · {teamDuration.toFixed(1)}s · {summary.format}
        {' · '}{summary.withVerifiedTime}/{summary.count} timed · {summary.withPosition}/{summary.count} located
        {summary.floors.length ? ` · floors ${summary.floors.join(', ')}` : ''}
      </p>
      <label className="recap-chapter">
        <input type="checkbox" checked={headingView} disabled={exporting} onChange={event => setHeadingView(event.target.checked)} />
        <span>Use reconstructed heading for 3D when available</span>
      </label>
      {plan.length ? <ul className="recap-chapters__list">
        {plan.map(item => <li key={item.key}>
          <label className={item.usable ? 'recap-chapter' : 'recap-chapter recap-chapter--unavailable'}>
            <input type="checkbox" checked={item.usable && selectedChapters.has(item.key)}
              disabled={!item.usable || exporting} onChange={() => toggleChapter(item.key)} />
            <span>
              <strong>{item.title}</strong>
              <small>{item.floor ? `${item.floor} · ` : 'Floor unknown · '}{item.seconds}s</small>
              {item.reason ? <small>{item.reason}</small> : null}
            </span>
          </label>
        </li>)}
      </ul> : <p className="recap-feed__empty">No team chapters are available for this round.</p>}
    </section>
    {events.length ? <ol ref={feed} className="recap-feed__list" aria-label="Timed events followed by events without verified time">
      {events.map(event => <EventRow key={event.id} event={event} active={event.id === activeId} disabled={exporting} plantTime={model.plantTime} onClick={() => selectEvent(event)} />)}
    </ol> : <p className="recap-feed__empty">{onlyEliminations ? 'No eliminations were decoded.' : 'No events were decoded for this round.'}</p>}
    <div className="recap-feed__foot">Timed events are ordered by replay time. Events without verified time follow in feed order.</div>
  </div>;

  const compactDisclosures = <>
    <details className="recap-disclosure recap-stage-disclosure">
      <summary>Stage &amp; camera</summary>
      <div className="recap-disclosure__body">
        <div className="recap-controls">{stageOptionControls}{overviewButton}</div>
        {showActivity && !stageFailed && <p className="recap-source">{activityHint}</p>}
        {navPad && <div className="recap-camera-pad">{navPad}</div>}
      </div>
    </details>
    {otherCues.length > 0 && <details className="recap-disclosure">
      <summary>More review cues ({otherCues.length})</summary>
      <div className="recap-disclosure__body">
        <ul className="recap-cue-list">{otherCues.map((cue, index) => <li key={`${cue.category}:${cue.t}:${index}`}>
          <span>{cue.title}</span>
          <button type="button" className="recap-button" disabled={exporting || cue.jump.t == null}
            aria-label={`Show moment: ${cue.title}`}
            onClick={() => { if (cue.jump.t != null) showMoment(cue.jump.t, cue.jump.players ?? []); }}>Show moment</button>
        </li>)}</ul>
      </div>
    </details>}
    <details className="recap-disclosure recap-export-disclosure">
      <summary>Export team coaching reel</summary>
      <div className="recap-disclosure__body">{exportContent}</div>
    </details>
    {damageElement}
    <details className="recap-disclosure">
      <summary>Keyboard shortcuts</summary>
      <div className="recap-disclosure__body">{shortcutsList}</div>
    </details>
    <details className="recap-disclosure">
      <summary>Teams and legend</summary>
      <div className="recap-disclosure__body">{legendElement}</div>
    </details>
    {hasUncertainWalls && <p className="native-note">{uncertainWallLegend}</p>}
  </>;

  if (focusMode) return <section ref={focusRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Round ${meta.round} 3D Team Recap focus`}
    className="team-recap team-recap--compact team-recap--focus" data-encounter-shortcuts onKeyDown={keyboard}>
    <div className="recap-focus-bar">
      <span><strong>{meta.map}</strong> · R{meta.round}{floorText ? ` · ${floorText}` : ''}</span>
      <span>{elapsedLabel}</span>
      <button type="button" className="recap-button" onClick={() => setFocusMode(false)}>Exit focus (Esc)</button>
    </div>
    {stageElement}
    {transportElement}
  </section>;

  if (compact) return <section className="team-recap team-recap--compact" aria-label={`Round ${meta.round} 3D Team Recap`} data-encounter-shortcuts onKeyDown={keyboard}>
    {compactContext}
    {sourceStatus}
    {stageElement}
    {transportElement}
    {questionElement}
    {compactDisclosures}
    <aside className="recap-feed" aria-label="Round event feed">{feedContent}</aside>
  </section>;

  return <section className="team-recap" aria-label={`Round ${meta.round} 3D Team Recap`} data-encounter-shortcuts onKeyDown={keyboard}>
    <header className="recap-header">
      <div className="recap-header__title">
        <h2>3D Team Recap <span>R{meta.round}</span></h2>
        <span className="recap-help" title="Left-drag orbits; right, middle or Shift-drag pans; the wheel zooms toward the pointer." aria-label="Stage controls: left-drag orbits; right, middle or Shift-drag pans; the wheel zooms toward the pointer.">?</span>
      </div>
      {exportContent}
    </header>
    {desktopCues}
    {sourceStatus}

    <div className="recap-desk">
      <div className="recap-screen">
        {stageElement}
        {transportElement}
        {showActivity && !stageFailed && <p className="recap-source">{activityHint}</p>}
        <details className="recap-keys">
          <summary>Keyboard shortcuts</summary>
          {shortcutsList}
        </details>
        {damageElement}
        {hasUncertainWalls && <p className="native-note">{uncertainWallLegend}</p>}
        {legendElement}
      </div>

      <aside className="recap-feed" aria-label="Round event feed">{feedContent}</aside>
    </div>
  </section>;
}

function useCompactLayout() {
  const query = '(max-width: 760px), (max-height: 520px)';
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

function describe(event: RecapEvent) {
  if (/^(defuserplantcomplete|plant)$/i.test(event.kind)) return { lead: null, verb: '', subject: 'Defuser planted' };
  if (event.result === 'kill') return { lead: event.actor ?? 'Unknown attacker', verb: 'eliminated', subject: event.target ?? 'Unknown victim' };
  if (event.result === 'death') return { lead: null, verb: '', subject: `${event.target ?? 'Unknown victim'} eliminated · killer unattributed` };
  const label = event.kind.replace(/([a-z])([A-Z])/g, '$1 $2');
  return { lead: event.actor, verb: '·', subject: event.target ? `${label} · ${event.target}` : label };
}

function eventEvidence(event: RecapEvent, count: number) {
  if (event.time === null) return 'Time unverified';
  if (!event.result) return 'Feed event';
  if (count === 0) return 'No participant positions';
  return count === 1 ? 'One participant located' : 'Both participants located';
}

function EventRow({ event, active, disabled, plantTime, onClick }: { event: RecapEvent; active: boolean; disabled: boolean; plantTime: number | null; onClick: () => void }) {
  const detail = describe(event);
  return <li>
    <button type="button" className="recap-row" aria-current={active ? 'true' : undefined} disabled={disabled} onClick={onClick}
      style={{ '--recap-team': recapColor(event.actorTeam ?? event.targetTeam) } as CSSProperties}>
      <span className="recap-row__time"><b>{event.clock ?? (event.time === null ? '—' : clockLabel(event.time, plantTime))}</b><small>{event.time === null ? 'Unverified' : `${fmtSeconds(event.time)} elapsed`}</small></span>
      <span className="recap-row__detail"><span className="recap-row__names">
        {detail.lead && <><span style={{ color: recapColor(event.actorTeam) }}>{detail.lead}</span><em aria-label={detail.verb}>{detail.verb || ' · '}</em></>}
        <span style={{ color: event.result ? recapColor(event.targetTeam) : undefined }}>{detail.subject}</span>
      </span><small>{event.result ? eventEvidence(event, Number(Boolean(event.actorPosition)) + Number(Boolean(event.targetPosition))) : 'Round event'}</small></span>
    </button>
  </li>;
}

function TransportIcon({ playing }: { playing: boolean }) {
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d={playing ? 'M4 3h3v10H4zm5 0h3v10H9z' : 'M5 2.7v10.6L13 8z'} /></svg>;
}

function DownloadIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v8m-3-3 3 3 3-3M3 11v3h10v-3" /></svg>;
}

function wrapCaption(ctx: CanvasRenderingContext2D, value: string, maxWidth: number, font: string, maxLines: number): string[] {
  ctx.font = font;
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(trial).width > maxWidth) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) {
        // No fourth line: mark the clipped tail instead of squashing the text.
        let tail = lines[maxLines - 1];
        while (tail && ctx.measureText(`${tail} …`).width > maxWidth) tail = tail.slice(0, -1);
        lines[maxLines - 1] = `${tail} …`;
        return lines;
      }
    } else line = trial;
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function drawHud(ctx: CanvasRenderingContext2D, width: number, height: number, meta: Meta, moment: Moment, chapters: number,
  model: RecapRound, plan: ReelPlan) {
  const { plantTime, duration, eliminations: events } = model;
  const margin = 27;
  const background = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = 'rgba(5, 12, 24, 0.94)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = '#364960'; ctx.lineWidth = 1; ctx.stroke();
  };
  const text = (value: string, x: number, y: number, size: number, color: string, max: number, weight = 600) => {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`; ctx.fillStyle = color; ctx.fillText(value, x, y, max);
  };
  if (moment.card) {
    // Title and outro cards sit over a frozen reel frame; both name the source
    // as recorded positions, never footage.
    ctx.fillStyle = 'rgba(5, 12, 24, 0.72)'; ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    text(moment.card === 'title' ? 'TEAM COACHING REEL' : 'ROUND RESULT', width / 2, height / 2 - 58, 16, '#77d8f4', width - 160, 800);
    text(moment.card === 'title' ? `${meta.map} · Round ${meta.round}` : (moment.caption || 'Round result unknown'),
      width / 2, height / 2, 44, '#f0f7ff', width - 160, 800);
    text(moment.card === 'title' ? `${plan.shots.length} moments · Top-down plan and 3D replay` : 'Reconstruction from recorded positions',
      width / 2, height / 2 + 42, 20, '#c4d4e6', width - 160, 650);
    ctx.textAlign = 'left';
    return;
  }
  background(margin, margin, 614, 99);
  text(`SIEGE MATCH REVIEW  /  ROUND ${meta.round}  /  HIGHLIGHT ${(moment.chapter ?? 0) + 1} OF ${chapters}`, 45, 53, 15, '#77d8f4', 571, 800);
  text(`${meta.map}${meta.site ? ` · ${meta.site}` : ''}`, 45, 82, 25, '#f0f7ff', 571, 750);
  text(`${meta.match} · ${meta.geometry}`, 45, 107, 17, '#b6c8dc', 571);
  background(width - margin - 273, margin, 273, 99);
  text('REPLAY CLOCK', width - 283, 53, 15, '#a9bfd7', 240, 800);
  text(moment.time === null ? 'Time unknown' : clockLabel(moment.time, plantTime), width - 283, 84, 26, '#fff', 240, 750);
  text(meta.score, width - 283, 108, 17, '#bfd3e7', 240);
  if (moment.cameraLabel) {
    background(margin, 134, 590, 34);
    text(moment.cameraLabel, 45, 157, 16, '#fff', 550, 800);
  }
  // Floor isolation label, from the recorded participant positions.
  let chipY = moment.cameraLabel ? 176 : 134;
  if (moment.floorLabel) {
    background(margin, chipY, 250, 30);
    text(`FLOOR ${moment.floorLabel}`, 45, chipY + 21, 15, '#f0f7ff', 220, 750);
    chipY += 36;
  }
  if (moment.rappel) {
    background(margin, chipY, 260, 30);
    text('RAPPELLING (INFERRED)', 45, chipY + 21, 15, '#ffe16a', 230, 750);
  }
  if (model.players.some(player => player.health)) {
    const subjects = [...new Set([moment.featured ?? moment.event?.actor, moment.opponent ?? moment.event?.target])].filter((name): name is string => Boolean(name));
    if (subjects.length) {
      background(width - 325, 218, 298, subjects.length * 36 + 12);
      subjects.forEach((name, index) => {
        const hp = recapHealth(model, name, moment.time);
        const y = 245 + index * 36;
        text(`${name} · ${healthText(hp)}`, width - 306, y, 16, '#f0f7ff', 251);
        if (hp) {
          const fill = healthFill(hp);
          ctx.fillStyle = '#364960'; ctx.fillRect(width - 306, y + 5, 251, 4);
          ctx.fillStyle = fill <= 0.25 ? '#ffac9d' : '#9deec4'; ctx.fillRect(width - 306, y + 5, 251 * fill, 4);
        }
      });
    }
  }
  if (headingOnlyCamera(moment.cameraLabel)) {
    const x = width / 2, y = height / 2;
    const reticle = new Path2D();
    reticle.moveTo(x - 14, y); reticle.lineTo(x - 5, y); reticle.moveTo(x + 5, y); reticle.lineTo(x + 14, y);
    reticle.moveTo(x, y - 14); reticle.lineTo(x, y - 5); reticle.moveTo(x, y + 5); reticle.lineTo(x, y + 14);
    ctx.strokeStyle = '#0a1522'; ctx.lineWidth = 5; ctx.stroke(reticle);
    ctx.strokeStyle = '#ffe16a'; ctx.lineWidth = 2; ctx.stroke(reticle);
    text('Heading from yaw samples · assumed 1.6 m eye height · pitch drawn level', x + 20, y - 12, 14, '#ffe16a', 420, 750);
  }
  const timelineX = 45, timelineW = width - 90, timelineY = height - 36;
  const timeline = (t: number) => timelineX + Math.max(0, Math.min(1, t / Math.max(1, duration))) * timelineW;
  ctx.fillStyle = '#0c1829'; ctx.fillRect(27, timelineY - 18, width - 54, 44);
  ctx.fillStyle = '#658098'; ctx.fillRect(timelineX, timelineY, timelineW, 2);
  for (const entry of events) if (entry.time != null) {
    ctx.fillStyle = recapColor(entry.actorTeam ?? entry.targetTeam);
    ctx.fillRect(timeline(entry.time) - 1, timelineY - 4, 2, 10);
  }
  if (moment.time !== null) { ctx.fillStyle = '#ffe16a'; ctx.fillRect(timeline(moment.time) - 2, timelineY - 9, 4, 20); }
  text('0:00 · ROUND ELAPSED', timelineX, timelineY + 19, 13, '#cedbed', 260);
  text(fmtSeconds(duration), width - 96, timelineY + 19, 13, '#cedbed', 50);
  const event = moment.event;
  if (moment.featured && moment.caption) {
    const y = height - 218;
    background(margin, y, width - margin * 2, 156);
    text('WHITE DASHES = BEARING BETWEEN PLAYERS', width - 430, y + 30, 14, '#b6c8dc', 380, 750);
    text(`${moment.featured}${moment.opponent ? `  ·  vs ${moment.opponent}` : ''}`, 45, y + 34, 27, '#fff', width - 455, 800);
    const stat = (v: number | null, axis: 'x' | 'y') => v == null ? '—' : `${Math.abs(v).toFixed(1)}° ${axis === 'x' ? v < 0 ? 'L' : 'R' : v < 0 ? 'low' : 'high'}`;
    if (moment.aim) {
      const { x, y: vertical, distance } = moment.aim;
      background(width - 325, 141, 298, 65);
      text(`X ${stat(x, 'x')}   ·   Y ${stat(vertical, 'y')}`, width - 306, 167, 19, '#f8faff', 259, 750);
      text(`${distance == null ? 'Range —' : `Range ${distance.toFixed(1)} m`} · replay estimate`, width - 306, 191, 15, '#b6c8dc', 259);
    }
    const lines = wrapCaption(ctx, moment.caption, width - 90, '650 20px system-ui, sans-serif', 3);
    let lineY = y + 65;
    for (const line of lines) {
      text(line, 45, lineY, 20, '#dae9fb', width - 90, 650);
      lineY += 24;
    }
    if (moment.takeaway) text(`TRY: ${moment.takeaway}`, 45, y + 137, 17, '#ffe16a', width - 90, 750);
    return;
  }
  if (!event) return;
  const { lead, verb, subject } = describe(event);
  const y = height - margin - 96;
  background(margin, y, width - margin * 2, 96);
  const first = lead ? `${lead} ${verb} ` : '';
  ctx.font = '700 26px system-ui, sans-serif';
  const firstWidth = Math.min(495, ctx.measureText(first).width);
  if (first) text(first, 45, y + 39, 26, recapColor(event.actorTeam), 495, 700);
  text(subject, 45 + firstWidth, y + 39, 26, recapColor(event.targetTeam), 940 - firstWidth, 700);
  const evidence = moment.time !== null && event.time !== null && moment.time < event.time ? 'Replay lead-in' :
    eventEvidence(event, Number(Boolean(event.actorPosition)) + Number(Boolean(event.targetPosition)));
  text(`${evidence} · ${event.time === null ? event.clock ? `Feed clock ${event.clock}` : 'Feed order' : `${fmtSeconds(moment.time ?? event.time)} elapsed`} · ${meta.geometry}`, 45, y + 69, 17, '#b6c8dc', width - 562);
  text(meta.teams[0], width - 494, y + 70, 16, recapColor(0), 220);
  text(meta.teams[1], width - 261, y + 70, 16, recapColor(1), 210);
}
