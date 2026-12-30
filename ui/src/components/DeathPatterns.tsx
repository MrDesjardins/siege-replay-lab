import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDeathPatterns, startDeathPatterns } from '../api';
import type { DeathPattern, DeathPatternRow, DeathPatternsResponse } from '../types';
import { deathHref, identityNotice, patternMap, patternSummary, patternTitle, rowHeading, setupText } from '../lib/deathPatterns';
import './DeathPatterns.css';

const POLL_MS = 2500;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
const requestKey = (player: string | null, profileId: string | null) => `${player ?? ''}\u0000${profileId ?? ''}`;

export interface DeathPatternsProps {
  /** The player whose deaths are grouped; patterns follow the account, not the name. */
  player: string | null;
  /** Verified profile id for the selected player in this decoded match, when known. */
  profileId?: string | null;
  /** Only the visible tab loads and polls. */
  active: boolean;
  /** Open one death in its own round, in the same match or another. */
  onOpen: (row: DeathPatternRow, pattern: DeathPattern, href: string) => void;
}

function PatternCard({ pattern, onOpen, player }: { pattern: DeathPattern; onOpen: DeathPatternsProps['onOpen']; player: string | null }) {
  return (
    <li className="death-pattern" data-kind={pattern.kind}>
      <details>
        <summary>
          <strong>{patternTitle(pattern)}</strong>
          <small>{patternSummary(pattern)}</small>
        </summary>
        <ol className="death-pattern__rows">
          {pattern.rows.map(row => (
            <li key={`${row.matchId}:${row.file}:${row.eventIndex}`} data-match={row.matchId}>
              <div>
                <span>{rowHeading(row)}</span>
                <small>{setupText(row)}{row.room ? ` · near the printed name “${row.room}”` : ''}</small>
              </div>
              <button type="button" className="btn btn--ghost btn--compact"
                aria-label={`Open ${rowHeading(row)} in the replay`}
                onClick={() => onOpen(row, pattern, deathHref(row, player))}>Open</button>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

export function DeathPatterns({ player, profileId = null, active, onOpen }: DeathPatternsProps) {
  const key = requestKey(player, profileId);
  const current = useRef({ player, profileId, active });
  current.current = { player, profileId, active };
  const currentKey = useRef(key);
  currentKey.current = key;
  const view = useRef(0);
  const requestSeq = useRef(0);
  const inFlight = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const startingRef = useRef(false);
  const [data, setData] = useState<{ key: string; response: DeathPatternsResponse } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async (force = false) => {
    const target = current.current;
    if (!target.player || !target.active) return;
    const targetKey = requestKey(target.player, target.profileId);
    if (inFlight.current && !force) return;
    if (inFlight.current && force) abortRef.current?.abort();
    const ticket = ++requestSeq.current;
    const controller = new AbortController();
    abortRef.current = controller;
    inFlight.current = true;
    try {
      const next = await fetchDeathPatterns(target.player, target.profileId, controller.signal);
      if (ticket !== requestSeq.current || currentKey.current !== targetKey || !current.current.active) return;
      setData({ key: targetKey, response: next });
      setError(null);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (ticket === requestSeq.current && currentKey.current === targetKey && current.current.active) {
        setError({ key: targetKey, message: errorMessage(failure) });
      }
    } finally {
      if (ticket === requestSeq.current) {
        inFlight.current = false;
        abortRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    view.current += 1;
    requestSeq.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlight.current = false;
    startingRef.current = false;
    setStarting(false);
    setData(null);
    setError(null);
    if (active && player) void load();
    return () => {
      view.current += 1;
      requestSeq.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      inFlight.current = false;
    };
  }, [active, player, profileId, load]);

  const response = data && data.key === key ? data.response : null;
  const shownError = error && error.key === key ? error.message : null;
  const running = response?.job.state === 'running';
  useEffect(() => {
    if (!active || !running) return undefined;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, running, load]);

  const analyse = async () => {
    const target = current.current;
    if (!target.player || !target.active || startingRef.current) return;
    const capturedView = view.current;
    const capturedKey = currentKey.current;
    startingRef.current = true;
    setStarting(true);
    try {
      await startDeathPatterns();
      // The POST starts a library-wide job. Refresh the current view even
      // if its player changed while the request was pending.
      await load(true);
    } catch (failure) {
      if (view.current === capturedView && currentKey.current === capturedKey && current.current.active) {
        setError({ key: capturedKey, message: errorMessage(failure) });
      }
    } finally {
      if (view.current === capturedView && currentKey.current === capturedKey) {
        startingRef.current = false;
        setStarting(false);
      }
    }
  };

  if (!player) return <p className="rail-note">Pick a player to group their deaths across matches.</p>;
  if (shownError && !response) return <div className="rail-note" role="alert">Death patterns failed: {shownError}
    <button type="button" className="btn btn--ghost btn--compact" onClick={() => void load(true)}>Retry</button></div>;
  if (!response) return <p className="rail-note" role="status"><span className="spinner" aria-hidden="true" /> Loading death patterns…</p>;

  const { matches, deaths, thresholds, job } = response;
  const failureCount = job.errorCount ?? job.errors.length;
  const ambiguous = response.identity?.status === 'ambiguous';
  const near = response.patterns.filter(pattern => pattern.kind === 'setup');
  const areas = response.patterns.filter(pattern => pattern.kind !== 'setup');
  const maps = new Set(response.patterns.map(patternMap));
  const open = (row: DeathPatternRow, pattern: DeathPattern, href: string) => {
    if (!active || currentKey.current !== key || !data || data.key !== key) return;
    onOpen(row, pattern, href);
  };
  return (
    <div className="death-patterns">
      {ambiguous && <p className="rail-note" role="alert" data-testid="death-patterns-identity">{identityNotice(response.identity)}</p>}
      <p className="coach-note" data-testid="death-patterns-coverage">
        {matches.analysed} of {matches.total} matches analysed · {matches.considered} include {response.player} ·{' '}
        {deaths.eligible} deaths with a timed position on a registered floor
        {deaths.noTimedPosition + deaths.noSupportedFloor + deaths.onUnregisteredMaps > 0
          ? ` (${[
            deaths.noTimedPosition ? `${deaths.noTimedPosition} without a timed position` : '',
            deaths.noSupportedFloor ? `${deaths.noSupportedFloor} on no supported floor` : '',
            deaths.onUnregisteredMaps ? `${deaths.onUnregisteredMaps} on maps without registered floors` : '',
          ].filter(Boolean).join(', ')} left out)` : ''}.
      </p>
      {(matches.pending > 0 || running) && (
        <div className="death-patterns__job" role="status">
          {running
            ? <span><span className="spinner" aria-hidden="true" /> Analysing {job.done} of {job.total} matches. This runs on the local service and keeps results for next time.</span>
            : <>
              <span>{matches.pending} {matches.pending === 1 ? 'match has' : 'matches have'} not been analysed yet.</span>
              <button type="button" className="btn btn--ghost btn--compact" disabled={starting} onClick={() => void analyse()}>
                Analyse {matches.pending === 1 ? 'it' : 'them'}</button>
            </>}
        </div>
      )}
      {shownError && <p className="rail-note" role="alert">Refresh failed: {shownError}</p>}
      {failureCount > 0 && <p className="rail-note" role="alert">
        {failureCount} {failureCount === 1 ? 'match' : 'matches'} could not be analysed just now and will be retried on the next run.</p>}

      {!ambiguous && <>
      <section aria-labelledby="death-patterns-near">
        <h3 className="coach-section-title" id="death-patterns-near">Near an earlier placement</h3>
        {near.length ? <ul className="death-patterns__list">{near.map(pattern =>
          <PatternCard key={pattern.id} pattern={pattern} onOpen={open} player={response.player} />)}</ul>
          : <p className="coach-note">No floor has {thresholds.minDeaths} or more deaths within {thresholds.setupRadiusM} m of an earlier placement across {thresholds.minMatches} or more matches.</p>}
      </section>
      <section aria-labelledby="death-patterns-areas">
        <h3 className="coach-section-title" id="death-patterns-areas">Where deaths cluster</h3>
        {areas.length ? <ul className="death-patterns__list">{areas.map(pattern =>
          <PatternCard key={pattern.id} pattern={pattern} onOpen={open} player={response.player} />)}</ul>
          : <p className="coach-note">No floor, side or printed room name has {thresholds.minDeaths} or more deaths across {thresholds.minMatches} or more matches yet.</p>}
      </section>
      </>}

      <details className="coach-subsections">
        <summary>How to read this</summary>
        <ul className="coach-limits-list">
          <li>A pattern needs at least {thresholds.minDeaths} deaths in at least {thresholds.minMatches} different matches. Fewer is a one-off, not a pattern{maps.size ? ` (${[...maps].join(', ')} qualify here)` : ''}.</li>
          <li>“Near an earlier placement” means a tentative gadget placement within {thresholds.setupRadiusM} m horizontally, on the same floor, observed before the death. It says nothing about what killed anyone.</li>
          <li>“Near a printed room name” means within {thresholds.roomRadiusM} m of a label’s centre. Labels are points, not room outlines.</li>
          <li>Only deaths with a timed, observed position count; held or stale poses are left out, as in Rewind the setup.</li>
          <li>A * after a gadget label means its operator comes from the header role because the parser label differs.</li>
        </ul>
      </details>
      {(matches.excluded.length > 0 || response.excludedFiles.length > 0) && (
        <details className="coach-subsections">
          <summary>Left out ({matches.excluded.length} matches, {response.excludedFiles.length} files)</summary>
          <ul className="coach-limits-list">
            {matches.excluded.map(item => <li key={item.matchId}>{item.name ?? 'Match'}: {item.reason}</li>)}
            {response.excludedFiles.map(item => <li key={`${item.matchId}:${item.file}`}>{item.file}: {item.reason}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
