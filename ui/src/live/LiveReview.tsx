import { useEffect, useState } from 'react';
import { fetchLiveReview } from '../api';
import { OperatorIcon } from '../components/OperatorIcon';
import { operatorLabel, resultTone, sideLabel } from '../lib/format';
import type { LiveReviewResponse, LiveReviewRound } from '../types';
import { createLivePoller } from './poller';
import { reviewRoundHref } from './reviewLink';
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
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [poller] = useState(() => createLivePoller(async () => {
    setBusy(true);
    try {
      const result = await fetchLiveReview();
      setState(result.state);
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

  return { busy, checkedAt, checkNow: poller.checkNow, error, paused, setPaused, state, round };
}

function SavedRound({ round, selectedPlayer, onPlayer }: {
  round: LiveReviewRound;
  selectedPlayer: string | null;
  onPlayer: (name: string | null) => void;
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
          <a className="btn btn--primary" href={reviewRoundHref(round.matchId, round.number, player?.name, round.file)}>
            Open Round {round.number} in Match Review
          </a>
          {' '}
          <a className="btn btn--ghost" href={reviewRoundHref(round.matchId, round.number, player?.name, round.file, true)}>
            Share team recap
          </a>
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

      <div className="live-review__grid">
        <section className="live-card" aria-labelledby="live-moments-title">
          <h2 id="live-moments-title">Turning points</h2>
          <p className="live-card__detail">In-game countdown · in replay order</p>
          {turningPoints.length ? <ol className="live-moments">
            {turningPoints.map((moment) => (
              <li key={moment.index}>
                <span className="live-moments__clock">{moment.clock || '—'}</span>
                <div>
                  <strong>{moment.tags.join(' · ')}</strong>
                  {moment.actor && moment.victim && <p>{moment.actor} eliminated {moment.victim}</p>}
                </div>
                {moment.before.some((count, index) => count !== moment.after[index]) && (
                  <span className="live-moments__count" title="Players left, from the decoded feed">
                    {moment.before[ownFirst]}v{moment.before[opponent]} → {moment.after[ownFirst]}v{moment.after[opponent]}
                  </span>
                )}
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
            </article> : <p className="live-card__empty">No personal eliminations or deaths were recorded for this player.</p>}
          </> : <p className="live-card__empty">{selectedPlayer ? `${selectedPlayer} was absent from this round.` : 'Recording player not identified. Choose a player to see their feedback.'}</p>}
        </section>
      </div>
    </>
  );
}

export function LiveReview() {
  const { busy, checkNow, checkedAt, error, paused, setPaused, state, round } = useLiveReview();
  const [player, setPlayer] = useState<string | null>(null);
  const status = paused ? 'Paused' : error ? 'Service unavailable' : statuses[state];
  const statusTone = paused ? 'quiet' : error || state === 'retrying' || state === 'settling' ? 'warn' : 'watch';
  const showingLast = round && (error || state !== 'ready');

  return (
    <main className="main live-review" id="main">
      <header className="live-review__header">
        <div>
          <h1>Live Review</h1>
          <p>Quick feedback after a round is saved. Updates automatically as new replay files arrive.</p>
        </div>
        <div className="live-review__controls" role="group" aria-label="Replay watcher controls">
          <button type="button" className="btn btn--ghost" onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void checkNow()}>{busy ? 'Checking…' : 'Check now'}</button>
        </div>
      </header>
      <div className="live-watch">
        <div className="live-watch__status" role="status">
          <span className={`live-watch__dot live-watch__dot--${statusTone}`} aria-hidden="true" />
          <strong>{status}</strong>
          {showingLast && <span>· Showing the last readable round</span>}
          {round && !showingLast && <span>· {round.map}, Round {round.number} loaded</span>}
          {error && <span className="live-watch__error">{error}</span>}
        </div>
        {checkedAt !== null && <span className="live-watch__checked">Last checked <time dateTime={new Date(checkedAt).toISOString()}>{clock.format(checkedAt)}</time></span>}
      </div>
      {round ? <SavedRound round={round} selectedPlayer={player} onPlayer={setPlayer} /> : (
        <section className="live-card live-review__empty">
          <p className="eyebrow">Saved replay feed</p>
          <h2>No completed round to show yet</h2>
          <p>Enable Match Replay in Siege and keep the local service pointed at its replay folder. A round appears here once its save is readable.</p>
        </section>
      )}
      <p className="live-review__note">Read-only · Uses saved replay evidence only. In-progress rounds aren’t shown.</p>
    </main>
  );
}
