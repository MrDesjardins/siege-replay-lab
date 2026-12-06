import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { decodeMatch, importEncounter, listMatches, reviewMatch } from './api';
import type {
  DecodeEvent,
  DecodeResponse,
  EncounterResponse,
  Insight,
  MatchSummary,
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
import { AppHeader } from './components/AppHeader';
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
import { PracticeNotebook } from './components/PracticeNotebook';
import { CoverageBadges } from './components/CoverageBadges';
import { ErrorBanner } from './components/Feedback';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CrosshairIcon,
  FileIcon,
  LogoMark,
} from './components/Icons';

const EMPTY_EVENTS: DecodeEvent[] = [];
const EMPTY_PERSONAL: PersonalEvent[] = [];
const EMPTY_INSIGHTS: Insight[] = [];

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function App() {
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
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const [override, setOverride] = useState<EventDetailOverride | null>(null);

  const [encounter, setEncounter] = useState<EncounterResponse | null>(null);
  const [encounterLoading, setEncounterLoading] = useState(false);
  const [encounterError, setEncounterError] = useState<string | null>(null);

  const notebook = usePracticeNotes();

  const decodeSeq = useRef(0);
  const reviewSeq = useRef(0);
  const encounterSeq = useRef(0);
  const pendingNoteSelection = useRef<{ round: number; eventIndex: number } | null>(null);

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

  const handleDecode = useCallback(async () => {
    if (!selectedMatch) return;
    const files = selectedMatch.files.filter((file) => selectedFiles.has(file));
    if (files.length === 0) return;
    const sequence = decodeSeq.current + 1;
    decodeSeq.current = sequence;
    encounterSeq.current += 1;
    setDecoding(true);
    setDecodeError(null);
    setEncounter(null);
    setEncounterLoading(false);
    setEncounterError(null);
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
      if (preferred) void loadReview(selectedMatch.id, preferred);
    } catch (error) {
      if (sequence !== decodeSeq.current) return;
      setDecodeError(errorMessage(error));
    } finally {
      if (sequence === decodeSeq.current) setDecoding(false);
    }
  }, [loadReview, selectedFiles, selectedMatch]);

  const handleSelectMatch = useCallback((match: MatchSummary) => {
    setSelectedMatchId(match.id);
    setSelectedFiles(new Set(match.files));
  }, []);

  const handlePickPlayer = useCallback(
    (name: string) => {
      if (!selectedMatch) return;
      pendingNoteSelection.current = null;
      setPlayer(name);
      setRoundIndex(0);
      setSelectedEvent(null);
      setOverride(null);
      void loadReview(selectedMatch.id, name);
    },
    [loadReview, selectedMatch],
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
  const scrubT =
    encounterSelected && encounter.event.canonical.status === 'ok'
      ? encounter.event.canonical.value
      : null;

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
      setSelectedEvent(clamp(pending.eventIndex, 0, events.length - 1));
      return;
    }
    const involved = player ? events.findIndex((event) => isInvolved(event, player)) : -1;
    setSelectedEvent(involved >= 0 ? involved : 0);
  }, [events, player, currentRoundNumber]);

  useEffect(() => {
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      if (nativeEvent.defaultPrevented || nativeEvent.altKey || nativeEvent.ctrlKey || nativeEvent.metaKey) {
        return;
      }
      const target = nativeEvent.target instanceof Element ? nativeEvent.target : null;
      if (
        target &&
        target.closest(
          'input, textarea, select, [contenteditable="true"], .timeline-svg, .file-block',
        )
      ) {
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
  }, [events.length, rounds.length]);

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
    setTimelineRevision(previous => previous + 1);
    if (targetIndex === roundIndex) {
      if (position >= 0) handleSelectEvent(position);
    } else {
      pendingNoteSelection.current = position >= 0 ? { round: targetRound.number, eventIndex: position } : null;
      setRoundIndex(targetIndex);
    }
    document.getElementById('round-evidence')?.scrollIntoView({ block: 'start' });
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

      const changesPlayer =
        note.player !== player && decode.players.includes(note.player);
      pendingNoteSelection.current = { round: note.round, eventIndex: position };
      setOverride(null);
      if (changesPlayer) {
        setPlayer(note.player);
        if (selectedMatch) void loadReview(selectedMatch.id, note.player);
      }
      if (targetRoundIndex !== roundIndex) {
        setRoundIndex(targetRoundIndex);
      } else if (!changesPlayer) {
        setSelectedEvent(position);
        pendingNoteSelection.current = null;
      }
    },
    [decode, loadReview, player, roundIndex, selectedMatch],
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

  return (
    <div className="app" data-shortcut-scope>
      <AppHeader selectedMatch={selectedMatch}>
        {decode ? <CoverageBadges coverage={decode.coverage} compact /> : undefined}
      </AppHeader>

      <div className="layout">
        <aside className={`sidebar${decode ? ' sidebar--split' : ''}`} aria-label="Match and round controls">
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
            onAllFiles={(selected) =>
              setSelectedFiles(new Set(selected ? (selectedMatch?.files ?? []) : []))
            }
            onDecode={() => void handleDecode()}
          />

          {decode ? (
            <PlayerPicker
              players={decode.players}
              roundPlayers={roster}
              player={player}
              recordingPlayer={decode.recordingPlayer}
              loading={reviewLoading}
              onPick={handlePickPlayer}
            />
          ) : null}
        </aside>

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
                      Large replays can take a while. The page stays responsive; the latest
                      successful decode is replaced when this finishes.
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
                    <span className="pov-line__op">{operatorLabel(operatorValue)}</span>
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

              {decodeError ? (
                <ErrorBanner
                  title="Decode failed"
                  message={decodeError}
                  action={
                    <button type="button" className="btn btn--ghost" onClick={() => void handleDecode()}>
                      Retry decode
                    </button>
                  }
                />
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

              {decoding ? (
                <div className="inline-status" role="status">
                  <span className="spinner" aria-hidden="true" />
                  Re-decoding the selected files. Current round data stays until the new decode
                  succeeds.
                </div>
              ) : null}

              {review?.player === player && review?.stats && (
                <MatchBriefing stats={review.stats} onJump={moment => jumpToEvidence(moment.roundIndex, moment.eventIndex)} />
              )}
              {review?.player === player && review?.teamReview && (
                <TeamBriefing key={`${decode?.id}:${player}`} review={review.teamReview} onJump={jumpToEvidence} />
              )}
              <div id="round-evidence">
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
              </div>

              <div className="workbench">
                <div className="workbench__column">
                  <EventDetail
                    events={events}
                    selectedIndex={selectedEvent}
                    link={selectedEvent !== null ? links[selectedEvent] : undefined}
                    override={override}
                    player={player}
                    encounter={encounter}
                    encounterSelected={encounterSelected}
                    noteContext={noteContext}
                    notebook={notebook}
                    onPrev={handlePrevEvent}
                    onNext={handleNextEvent}
                  />
                  <PracticeNotebook
                    store={notebook}
                    matchId={selectedMatch?.id ?? null}
                    matchName={selectedMatch?.name ?? null}
                    player={player}
                    currentRound={currentRoundNumber}
                    selectedSourceIndex={selectedSourceIndex}
                    onOpenNote={handleOpenNote}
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
                <div className="workbench__column">
                  <EncounterPanel
                    matchId={selectedMatch?.id ?? null}
                    encounter={encounter}
                    loading={encounterLoading}
                    error={encounterError}
                    selected={encounterSelected}
                    onImport={(manifest) => void handleImportEncounter(manifest)}
                    onClear={clearEncounter}
                  />
                  <SpatialView
                    round={decodeRound}
                    reviewRound={reviewRound}
                    coverage={decode.coverage}
                    player={player}
                    roundLabel={`R${roundNumber}`}
                    decodeMap={decode.map ?? null}
                    annotated={annotatedSpatial}
                    scrubT={scrubT}
                  />
                </div>
              </div>

              <p className="provenance">
                Source: {decode.name} · latest successful decode. Elimination counts and outcomes
                come from the decoded feed. Routes, crosshair placement, intel use, teammate spacing
                and line of sight are not verified by this feed.
              </p>
            </>
          )}
        </main>
      </div>

      <footer className="app-footer">
        <span>Evidence surface only — nothing spatial is fabricated.</span>
        <span>
          Event order, not elapsed time. {decode ? 'Decode coverage is shown above.' : 'Waiting for a decode.'}
        </span>
      </footer>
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
