import { useEffect, useRef, useState } from 'react';
import { fetchDiagnostics } from '../api';
import type { DecodeDiagnostics as Payload, DecodeResponse } from '../types';
import {
  SCOREBOARD_COLUMNS, diagnosticsKey, diagnosticsTarget, groupText, nextResetText, parserNotes,
  playerText, readableDiagnostics, reasonText, resetText, writeText,
} from '../lib/diagnostics';
import './DecodeDiagnostics.css';

type Result = { key: string; data?: Payload; error?: string };

/** Optional evidence for one decoded round. Nothing is read until the button is pressed. */
export function DecodeDiagnostics({ decode }: { decode: DecodeResponse }) {
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const sequence = useRef(0);
  const selected = index < decode.rounds.length ? index : 0;
  const target = diagnosticsTarget(decode, selected);
  const key = target ? diagnosticsKey(decode.id, target) : '';
  const shown = result?.key === key ? result : null;
  const busy = pending === key && key !== '';

  // A newer decode or another round makes an answer in flight irrelevant.
  useEffect(() => {
    sequence.current += 1;
    setResult(null);
    setPending(null);
  }, [decode, selected]);

  async function run() {
    if (!target) return;
    const request = ++sequence.current;
    setPending(key);
    setResult(null);
    try {
      const data: unknown = await fetchDiagnostics(decode.id, target.file, target.revision);
      if (request !== sequence.current) return;
      setResult(readableDiagnostics(data, target.revision) ? { key, data }
        : { key, error: 'The service answered in a format this page cannot read. Restart the app and reload.' });
    } catch (error) {
      if (request !== sequence.current) return;
      setResult({ key, error: error instanceof Error ? error.message : 'Diagnostics failed.' });
    } finally {
      if (request === sequence.current) setPending(null);
    }
  }

  function turnOff() {
    sequence.current += 1;
    setResult(null);
    setPending(null);
  }

  return (
    <section className="panel decode-diagnostics" aria-labelledby="diagnostics-heading">
      <p className="eyebrow">Optional · local</p>
      <h2 id="diagnostics-heading">Decode diagnostics</h2>
      <p className="panel__muted">
        Candidate scoreboard counters, timer evidence and parser gaps for one decoded round. The replay is read
        again on this computer only when you ask. Nothing here changes review, coaching or Aim.
      </p>
      <div className="decode-diagnostics__controls">
        <label>
          Round
          <select value={selected} onChange={event => setIndex(Number(event.target.value))}>
            {decode.rounds.map((round, position) => (
              <option key={round.fileRevision ?? position} value={position}>Round {round.number}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn--ghost" onClick={() => void run()} disabled={!target || busy}>
          {busy ? 'Reading the replay…' : 'Run diagnostics'}
        </button>
        {(shown || busy) && <button type="button" className="btn btn--ghost" onClick={turnOff}>Turn off</button>}
      </div>
      {!target && <p className="panel__muted">This decode has no file revision. Decode the round again.</p>}
      {shown?.error && <p className="decode-diagnostics__error" role="alert">{shown.error}</p>}
      {shown?.data && <Report data={shown.data} />}
    </section>
  );
}

function Report({ data }: { data: Payload }) {
  const { scoreboard, feedComparison, objective, clock, stream } = data;
  const notes = parserNotes(data.parser);
  const counter = objective.counter;
  return (
    <div className="decode-diagnostics__report" role="region" aria-label="Diagnostics results">
      {stream.reason && <p role="status">{reasonText(stream.reason)}</p>}

      <h3>Parser</h3>
      {notes.length ? <ul>{notes.map(note => <li key={note}>{note}</li>)}</ul>
        : <p className="panel__muted">No partial reasons.</p>}

      <h3>Scoreboard candidates</h3>
      {scoreboard.reason && <p>{reasonText(scoreboard.reason)}</p>}
      {scoreboard.players.length > 0 && <>
        <p className="panel__muted">
          Start → last value written. None has been checked against a visible scoreboard. “fourth” is an
          unnamed counter. No write seen does not prove a value stayed the same.
          {scoreboard.gatedFields.length > 0 && ` Not read on this game build: ${scoreboard.gatedFields.join(', ')}.`}
          {scoreboard.uncapturedTagHits ? ' Some scoreboard bytes did not fit a known record, so writes may be missing.' : ''}
        </p>
        <div className="decode-diagnostics__scroll">
          <table>
            <thead><tr><th scope="col">Player</th>{SCOREBOARD_COLUMNS.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {scoreboard.players.map(row => (
                <tr key={row.playerIndex}>
                  <th scope="row">{playerText(row)}</th>
                  {row.fields
                    ? SCOREBOARD_COLUMNS.map(name => {
                      const field = row.fields![name];
                      if (!field) return <td key={name}>not read</td>;
                      return <td key={name}>{field.writeCount ? `${field.baseline} → ${field.last}` : `${field.baseline} (no write)`}</td>;
                    })
                    : <td colSpan={SCOREBOARD_COLUMNS.length}>{reasonText(row.reason)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}

      <h3>Disagreements with the kill feed</h3>
      {feedComparison.status !== 'compared' ? <p>{reasonText(feedComparison.reason)}</p> : <>
        <p className="panel__muted">
          {feedComparison.comparedPlayers} players compared, {feedComparison.uncomparedPlayers} not compared.
          Feed kills under an unlisted name: {feedComparison.unrosteredFeedKills}. A disagreement does not say
          which source is wrong.
        </p>
        {feedComparison.differences.length ? <ul>
          {feedComparison.differences.map(row => (
            <li key={`${row.playerIndex}-${row.field}`}>
              {playerText(row)}: {row.field} counter {row.scoreboard}, feed {row.feed}
              {row.teamKills ? ` (includes ${row.teamKills} team kill${row.teamKills === 1 ? '' : 's'} in the feed)` : ''}
            </li>
          ))}
        </ul> : <p>No kill or death disagreement among compared players.</p>}
      </>}

      <h3>Possible objective counter change</h3>
      <p className="panel__muted">
        A change of the fourth counter. Its meaning is not verified: it does not name a planter or a carrier,
        or say when a plant started.
      </p>
      {counter.status !== 'ok' ? <p>{reasonText(counter.reason)}</p> : <>
        {counter.changes.length === 0 && <p>No change seen among joined players.</p>}
        <ul>
          {counter.changes.map((row, position) => (
            <li key={position}>
              <strong>{playerText(row)}: {row.from} → {row.to}</strong>
              <dl>
                <dt>Write time</dt><dd>{writeText(row)}</dd>
                <dt>Timer group before, in file order</dt><dd>{groupText(row.previousGroup)}</dd>
                <dt>Timer group after, in file order</dt><dd>{groupText(row.nextGroup)}</dd>
                <dt>Next timer reset</dt><dd>{nextResetText(row, objective.timerResets)}</dd>
              </dl>
            </li>
          ))}
        </ul>
        {counter.changesTotal > counter.changes.length && <p>{counter.changesTotal - counter.changes.length} more changes are not listed.</p>}
        {counter.unjoined.length > 0 && <p>{counter.unjoined.length} nonzero writes belong to no listed player.</p>}
        {counter.rejectedPlayers > 0 && <p>{counter.rejectedPlayers} listed players could not be checked.</p>}
      </>}

      <h3>Timer resets (cause not decoded)</h3>
      {clock.status !== 'ok' && <p>{reasonText(clock.reason)}</p>}
      {objective.timerResets.length ? <ul>
        {objective.timerResets.map(window => <li key={window.segment}>{resetText(window)}</li>)}
      </ul> : <p>No calibrated timer reset.</p>}
      {objective.unclassifiedWindows.length > 0 && <ul>
        {objective.unclassifiedWindows.map(window => (
          <li key={window.segment}>Not counted as a reset: {resetText(window)}. {reasonText(window.reason)}</li>
        ))}
      </ul>}

      <h3>Objective events in the feed</h3>
      {objective.feedEvents.length ? <ul>
        {objective.feedEvents.map((event, position) => (
          <li key={position}>
            {event.kind} at feed clock {event.clock ?? 'unknown'}. Actor {event.actorReported
              ? `reported by the parser but not verified${event.actorSideConflicts ? `, and on the ${event.actorSide} side, which cannot do this` : ''}`
              : 'unknown'}.
          </li>
        ))}
      </ul> : <p>None in the feed. The feed can miss events.</p>}

      {clock.segments.length > 0 && <details>
        <summary>Candidate clock segments ({clock.segments.length})</summary>
        <div className="decode-diagnostics__scroll">
          <table>
            <thead><tr><th scope="col">Phase</th><th scope="col">Table seconds</th><th scope="col">Countdown</th><th scope="col">State</th></tr></thead>
            <tbody>
              {clock.segments.map(segment => (
                <tr key={segment.index}>
                  <th scope="row">{segment.phase ?? 'unknown'}</th>
                  <td>{segment.firstTableS.toFixed(2)} to {segment.lastTableS.toFixed(2)}</td>
                  <td>{(segment.countdownStartMs / 1000).toFixed(1)} to {(segment.countdownEndMs / 1000).toFixed(1)}</td>
                  <td>{segment.status === 'ok' ? 'Calibrated' : reasonText(segment.reason)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>}
    </div>
  );
}
