import { useEffect, useState, type ReactNode } from 'react';
import { fetchLiveReview } from '../api';
import { OperatorIcon } from '../components/OperatorIcon';
import { HealthBar } from '../components/HealthBar';
import { healthAt } from '../lib/health';
import { candidateStance } from '../lib/stance';
import { StanceGlyph } from '../components/StanceGlyph';
import { operatorLabel, resultTone, sideLabel } from '../lib/format';
import type { LiveReviewResponse, LiveReviewRound, LiveReviewSource } from '../types';
import { createLivePoller } from './poller';
import { reviewHref } from './reviewLink';
import './live.css';

const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const statuses = {
  checking: 'Checking replay files',
  ready: 'Watching for the next save',
  waiting: 'Waiting for replay files',
  settling: 'Waiting for a replay file to finish saving',
  retrying: 'A replay file isn’t readable as a completed round yet',
};

function useLiveReview() {
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<LiveReviewResponse['state']>('checking');
  const [round, setRound] = useState<LiveReviewRound | null>(null);
  const [source, setSource] = useState<LiveReviewSource | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [poller] = useState(() => createLivePoller(async () => {
    setBusy(true);
    try {
      const result = await fetchLiveReview();
      setState(result.state);
      setSource(result.source ?? null);
      if (result.round) setRound(result.round);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setCheckedAt(Date.now());
      setBusy(false);
    }
  }));

  useEffect(() => {
    poller.setWatching(!paused);
    return () => poller.setWatching(false);
  }, [paused, poller]);

  return { busy, checkedAt, checkNow: poller.checkNow, error, paused, setPaused, state, round, source };
}

function ReviewLink({ href, disabled, className, label, children }: {
  href: string;
  disabled: boolean;
  className: string;
  label?: string;
  children: ReactNode;
}) {
  if (disabled) {
    return <button type="button" className={className} disabled aria-label={label} title="The displayed round's source file changed or was removed.">{children}</button>;
  }
  return <a className={className} href={href} aria-label={label}>{children}</a>;
}

function SavedRound({ round, selectedPlayer, onPlayer, linksDisabled }: {
  round: LiveReviewRound;
  selectedPlayer: string | null;
  onPlayer: (name: string | null) => void;
  linksDisabled: boolean;
}) {
  const player = round.players.find(({ name }) => name === (selectedPlayer ?? round.recordingPlayer));
  const teamIndex = player ? round.teams.findIndex((team) => team.players.includes(player.name)) : -1;
  const outcome = teamIndex >= 0 ? teamIndex === round.winningTeam : null;
  const ownFirst = teamIndex >= 0 ? teamIndex : 0;
  const opponent = 1 - ownFirst;
  const mainInsight = player?.insights.find((insight) => insight.code === 'advantage_death' || insight.code === 'mutual_elimination')
    ?? player?.insights.find((insight) => insight.code !== 'personal_elimination') ?? player?.insights[0];
  const turningPoints = round.moments.length > 4 ? [...round.moments.slice(0, 2), ...round.moments.slice(-2)] : round.moments;

  return (
    <>
      <section className="live-hero" aria-labelledby="live-round-title">
        <div className="live-hero__identity">
          <p className="eyebrow">Latest readable round</p>
          <h2 id="live-round-title">{round.map} <span>· Round {round.number}</span></h2>
          <p className="live-hero__site">{round.site || 'Site not reported'}</p>
          <p className="live-hero__match" title={round.file}>{round.matchName}</p>
          <div className="live-hero__actions">
            <ReviewLink className="btn btn--primary" disabled={linksDisabled}
              href={reviewHref({ matchId: round.matchId, round: round.number, player: player?.name, file: round.file, revision: round.fileRevision })}>
              Open Round {round.number}
            </ReviewLink>
            <ReviewLink className="btn btn--ghost" disabled={linksDisabled}
              href={reviewHref({ matchId: round.matchId, round: round.number, player: player?.name, file: round.file, revision: round.fileRevision, recap: true })}>
              Share recap
            </ReviewLink>
          </div>
        </div>
        <div className="live-hero__result">
          <span className={`live-outcome live-outcome--${resultTone(outcome)}`}>
            {outcome === true ? 'Round won' : outcome === false ? 'Round lost'
              : round.teams[round.winningTeam]?.side ? `${sideLabel(round.teams[round.winningTeam].side)} won` : 'Round complete'}
          </span>
          <strong className="live-hero__score">{round.teams[ownFirst].score}–{round.teams[opponent].score}</strong>
          <span className="live-hero__caption">{teamIndex >= 0 ? 'POV team first' : 'Team 1–2'} · running score</span>
        </div>
        <div className="live-hero__time">
          <p className="eyebrow">Replay saved</p>
          <time dateTime={round.savedAt}>{clock.format(new Date(round.savedAt))}</time>
          <span className="live-hero__caption">{day.format(new Date(round.savedAt))} · local file time</span>
        </div>
      </section>

      {Boolean(round.story?.length) && <section className="live-card live-cues" aria-labelledby="live-cues-title">
        <div className="live-card__head">
          <h2 id="live-cues-title">Spatial review cues</h2>
          <span className="live-card__detail">Short moments to revisit on the map</span>
        </div>
        <ul className="live-cues__list">{round.story?.map((cue, index) => <li key={`${cue.category}:${cue.t}:${index}`}>
          <p className="live-cues__text">{cue.title}</p>
          <ReviewLink className="link-btn live-cues__action" disabled={linksDisabled}
            label={`Open cue: ${cue.title}`}
            href={reviewHref({ matchId: round.matchId, round: round.number, file: round.file,
              player: player?.name, revision: round.fileRevision, t: cue.jump.t })}>
            Open cue
          </ReviewLink>
        </li>)}</ul>
      </section>}
      <div className="live-review__grid">
        <section className="live-card" aria-labelledby="live-moments-title">
          <h2 id="live-moments-title">Turning points</h2>
          <p className="live-card__detail">In-game countdown · in replay order</p>
          {turningPoints.length ? <ol className="live-moments">
            {turningPoints.map((moment) => (
              <li key={moment.index}>
                <span className="live-moments__clock">{moment.clock || '—'}</span>
                <div className="live-moments__detail">
                  <strong>{moment.tags.join(' · ')}</strong>
                  {moment.actor && moment.victim && <p>{moment.actor} eliminated {moment.victim}</p>}
                  {round.health && moment.t != null && <ul className="replay-health-roster">
                    {[...new Set([moment.actor, moment.victim])].flatMap(name => name ? [<li key={name}>
                      <span>{name}</span><HealthBar health={healthAt(round.health?.[name], moment.t, name === moment.victim ? moment.t : null)} />
                    </li>] : [])}
                  </ul>}
                  {round.stanceSupported && <ul className="live-moments__stance">
                    {[...new Set([moment.actor, moment.victim])].flatMap(name => name ? [<li key={name}>
                      <span>{name}</span><StanceGlyph reading={candidateStance(
                        name === moment.victim ? null : moment.stance?.[name] ?? null,
                        moment.stanceT, moment.stanceObservedT?.[name])} />
                    </li>] : [])}
                  </ul>}
                </div>
                {moment.before.some((count, index) => count !== moment.after[index]) && (
                  <span className="live-moments__count" title="Players left, from the decoded feed">
                    {moment.before[ownFirst]}v{moment.before[opponent]} → {moment.after[ownFirst]}v{moment.after[opponent]}
                  </span>
                )}
                <ReviewLink className="link-btn live-moments__action" disabled={linksDisabled}
                  label={`Open ${moment.tags.join(', ')}${moment.clock ? ` at ${moment.clock}` : ''}`}
                  href={reviewHref({
                    matchId: round.matchId, round: round.number, player: player?.name,
                    file: round.file, revision: round.fileRevision, eventIndex: moment.index,
                    t: moment.stanceT ?? (typeof moment.t === 'number' && Number.isFinite(moment.t) ? moment.t : null),
                  })}>
                  Open
                </ReviewLink>
              </li>
            ))}
          </ol> : <p className="live-card__empty">No turning points were identified in the saved feed.</p>}
        </section>

        <section className="live-card" aria-labelledby="live-personal-title">
          <div className="live-card__head">
            <h2 id="live-personal-title">Personal feedback</h2>
            <label className="live-player">Review player
              <select value={selectedPlayer ?? ''} onChange={(event) => onPlayer(event.target.value || null)}>
                <option value="">{round.recordingPlayer ? `Recorder · ${round.recordingPlayer}` : 'Choose a player'}</option>
                {selectedPlayer && !player && <option value={selectedPlayer}>{selectedPlayer} · absent</option>}
                {round.players.map(({ name }) => <option key={name}>{name}</option>)}
              </select>
            </label>
          </div>
          {player ? <>
            <div className="live-pov">
              <OperatorIcon operator={player.operator} />
              <div>
                <strong>{player.name}</strong>
                <span>{operatorLabel(player.operator)} · {sideLabel(round.teams[teamIndex]?.side)}</span>
              </div>
              <span className="live-pov__stat" aria-label={`${player.kills} eliminations, ${player.deaths} deaths`}>{player.kills}K / {player.deaths}D</span>
            </div>
            {mainInsight ? <article className="live-insight">
              <p className="eyebrow">Moment to revisit {mainInsight.clock && `· ${mainInsight.clock}`}</p>
              <h3>{mainInsight.label}</h3>
              <p>{mainInsight.fact}</p>
              <p className="live-insight__question">{mainInsight.review_question}</p>
              {typeof mainInsight.event_index === 'number' ? (
                <ReviewLink className="link-btn" disabled={linksDisabled}
                  href={reviewHref({
                    matchId: round.matchId, round: round.number, player: player?.name,
                    file: round.file, revision: round.fileRevision, eventIndex: mainInsight.event_index,
                    t: round.moments.find((moment) => moment.index === mainInsight.event_index)?.t ?? null,
                  })}>
                  Open this finding in Match Review
                </ReviewLink>
              ) : null}
            </article> : <p className="live-card__empty">No personal eliminations or deaths were recorded for this player.</p>}
          </> : <p className="live-card__empty">{selectedPlayer ? `${selectedPlayer} was absent from this round.` : 'Recording player not identified. Choose a player to see their feedback.'}</p>}
        </section>
      </div>
    </>
  );
}

export function LiveReview() {
  const { busy, checkNow, checkedAt, error, paused, setPaused, state, round, source } = useLiveReview();
  const [player, setPlayer] = useState<string | null>(null);
  const sourceState = !error && source?.state === 'removed' ? 'The last round’s source was removed'
    : !error && source?.state === 'changed' ? 'The last round’s file changed on disk' : null;
  const status = paused ? 'Paused' : error ? 'Service unavailable'
    : sourceState ?? statuses[state];
  const statusTone = paused ? 'quiet'
    : error || sourceState || state === 'retrying' || state === 'settling' ? 'warn' : 'watch';
  const showingLast = Boolean(round && (error || sourceState || state !== 'ready'));
  const linksDisabled = Boolean(source && source.state !== 'current');

  return (
    <main className="main live-review" id="main">
      <header className="live-review__header">
        <div>
          <h1>Live Review</h1>
          <p>Quick feedback after a round is saved. Updates automatically as new replay files arrive.</p>
        </div>
        <div className="live-review__controls" role="group" aria-label="Replay watcher controls">
          <button type="button" className="btn btn--ghost" title={paused ? 'Start checking the replay folder for new rounds again' : 'Stop checking the replay folder for new rounds'} onClick={() => setPaused(!paused)}>{paused ? 'Resume auto-check' : 'Pause auto-check'}</button>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void checkNow()}>{busy ? 'Checking…' : 'Check now'}</button>
        </div>
      </header>
      <div className="live-watch">
        <div className="live-watch__status" role="status">
          <span className={`live-watch__dot live-watch__dot--${statusTone}`} aria-hidden="true" />
          <strong>{status}</strong>
          {showingLast && <span>· Showing the last readable round</span>}
          {round && !showingLast && <span>· {round.map}, Round {round.number} loaded</span>}
          {sourceState && source?.detail ? <span className="live-watch__error">{source.detail}.</span> : null}
          {error && <span className="live-watch__error">{error}</span>}
        </div>
        {checkedAt !== null && <span className="live-watch__checked">Last checked <time dateTime={new Date(checkedAt).toISOString()}>{clock.format(checkedAt)}</time></span>}
      </div>
      {round ? <SavedRound round={round} selectedPlayer={player} onPlayer={setPlayer} linksDisabled={linksDisabled} /> : (
        <section className="live-card live-review__empty">
          <p className="eyebrow">Saved replay feed</p>
          <h2>No completed round to show yet</h2>
          <p>Enable Match Replay in Siege and keep the local service pointed at its replay folder. A round appears here once its save is readable.</p>
        </section>
      )}
      <p className="live-review__note">Read-only · After-save review of completed replay files, not live gameplay analysis.
        {' '}Waiting for a new save is different from a source file that was removed or changed on disk.</p>
    </main>
  );
}
