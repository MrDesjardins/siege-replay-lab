import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDeathPatterns, startDeathPatterns } from '../api';
import type { DeathPattern, DeathPatternRow, DeathPatternsResponse } from '../types';
import { deathHref, patternMap, patternSummary, patternTitle, rowHeading, setupText } from '../lib/deathPatterns';
import './DeathPatterns.css';

const POLL_MS = 2500;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

export interface DeathPatternsProps {
  /** The player whose deaths are grouped; patterns follow the account, not the name. */
  player: string | null;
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
            <li key={`${row.matchId}:${row.file}:${row.eventIndex}`}>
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

export function DeathPatterns({ player, active, onOpen }: DeathPatternsProps) {
  const [data, setData] = useState<DeathPatternsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const request = useRef(0);
  const load = useCallback(async () => {
    if (!player) return;
    const ticket = ++request.current;
    try {
      const next = await fetchDeathPatterns(player);
      if (ticket !== request.current) return;
      setData(next);
      setError(null);
    } catch (failure) {
      if (ticket === request.current) setError(errorMessage(failure));
    }
  }, [player]);

  useEffect(() => {
    setData(null);
    setError(null);
    if (active && player) void load();
    return () => { request.current += 1; };
  }, [active, player, load]);

  const running = data?.job.state === 'running';
  useEffect(() => {
    if (!active || !running) return undefined;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, running, load]);

  const analyse = async () => {
    setStarting(true);
    try {
      await startDeathPatterns();
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setStarting(false);
    }
  };

  if (!player) return <p className="rail-note">Pick a player to group their deaths across matches.</p>;
  if (error && !data) return <div className="rail-note" role="alert">Death patterns failed: {error}
    <button type="button" className="btn btn--ghost btn--compact" onClick={() => void load()}>Retry</button></div>;
  if (!data) return <p className="rail-note" role="status"><span className="spinner" aria-hidden="true" /> Loading death patterns…</p>;

  const { matches, deaths, thresholds, job } = data;
  const near = data.patterns.filter(pattern => pattern.kind === 'setup');
  const areas = data.patterns.filter(pattern => pattern.kind !== 'setup');
  const maps = new Set(data.patterns.map(patternMap));
  return (
    <div className="death-patterns">
      <p className="coach-note" data-testid="death-patterns-coverage">
        {matches.analysed} of {matches.total} matches analysed · {matches.considered} include {data.player} ·{' '}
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
      {error && <p className="rail-note" role="alert">Refresh failed: {error}</p>}
      {job.errors.length > 0 && <p className="rail-note" role="alert">
        {job.errors.length} {job.errors.length === 1 ? 'match' : 'matches'} could not be analysed just now and will be retried on the next run.</p>}

      <section aria-labelledby="death-patterns-near">
        <h3 className="coach-section-title" id="death-patterns-near">Near an earlier placement</h3>
        {near.length ? <ul className="death-patterns__list">{near.map(pattern =>
          <PatternCard key={pattern.id} pattern={pattern} onOpen={onOpen} player={data.player} />)}</ul>
          : <p className="coach-note">No floor has {thresholds.minDeaths} or more deaths within {thresholds.setupRadiusM} m of an earlier placement across {thresholds.minMatches} or more matches.</p>}
      </section>
      <section aria-labelledby="death-patterns-areas">
        <h3 className="coach-section-title" id="death-patterns-areas">Where deaths cluster</h3>
        {areas.length ? <ul className="death-patterns__list">{areas.map(pattern =>
          <PatternCard key={pattern.id} pattern={pattern} onOpen={onOpen} player={data.player} />)}</ul>
          : <p className="coach-note">No floor, side or printed room name has {thresholds.minDeaths} or more deaths across {thresholds.minMatches} or more matches yet.</p>}
      </section>

      <details className="coach-subsections">
        <summary>How to read this</summary>
        <ul className="coach-limits-list">
          <li>A pattern needs at least {thresholds.minDeaths} deaths in at least {thresholds.minMatches} different matches. Fewer is a one-off, not a pattern{maps.size ? ` (${[...maps].join(', ')} qualify here)` : ''}.</li>
          <li>“Near an earlier placement” means a tentative gadget placement within {thresholds.setupRadiusM} m horizontally, on the same floor, observed before the death. It says nothing about what killed anyone.</li>
          <li>“Near a printed room name” means within {thresholds.roomRadiusM} m of a label’s centre. Labels are points, not room outlines.</li>
          <li>Only deaths with a timed, observed position count; held or stale poses are left out, as in Rewind the setup.</li>
        </ul>
      </details>
      {(matches.excluded.length > 0 || data.excludedFiles.length > 0) && (
        <details className="coach-subsections">
          <summary>Left out ({matches.excluded.length} matches, {data.excludedFiles.length} files)</summary>
          <ul className="coach-limits-list">
            {matches.excluded.map(item => <li key={item.matchId}>{item.name ?? 'Match'}: {item.reason}</li>)}
            {data.excludedFiles.map(item => <li key={`${item.matchId}:${item.file}`}>{item.file}: {item.reason}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
