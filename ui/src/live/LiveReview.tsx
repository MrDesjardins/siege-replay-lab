import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fetchLiveReview } from '../api';
import { getMatch } from '../aim/data';
import type { AimMatch } from '../aim/types';
import { OperatorIcon } from '../components/OperatorIcon';
import { HealthBar } from '../components/HealthBar';
import { healthAt } from '../lib/health';
import { candidateStance } from '../lib/stance';
import { StanceGlyph } from '../components/StanceGlyph';
import { operatorLabel, resultTone, sideLabel } from '../lib/format';
import type { LiveAimState, LiveReviewResponse, LiveReviewRound, LiveReviewSource, RoundDeath } from '../types';
import { aimDeathFacts, aimFactsText, aimStatusText, deathAimHref, deathHow, sortDeaths, teamDeaths, type AimDeathFacts } from './deaths';
import { AMMO_INFERRED_NOTE, ammoFactsLine } from '../lib/ammo';
import { liveDisplayedLinksDisabled, liveSaveLinkView, sameLiveSave } from './returnToReview';
import { EMPTY_LIVE_SAVE_LINK_GESTURE, liveSaveLinkActivationBlocked, liveSaveLinkGesture, liveSaveLinkKeyBlocked } from './liveLinkGesture';
import { createLivePoller } from './poller';
import { reviewHref } from './reviewLink';
import { liveToolbarLinks } from '../lib/reviewModel';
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
  const [aim, setAim] = useState<LiveAimState | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [poller] = useState(() => createLivePoller(async () => {
    setBusy(true);
    try {
      const result = await fetchLiveReview();
      setState(result.state);
      setSource(result.source ?? null);
      setAim(result.aim ?? null);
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

  return { aim, busy, checkedAt, checkNow: poller.checkNow, error, paused, setPaused, state, round, source };
}

const disabledReportTitle = "The displayed round's source file changed or was removed.";

function ReportLink({ href, disabled, className, label, reason, children }: {
  href: string;
  disabled: boolean;
  className: string;
  label?: string;
  reason?: string | null;
  children: ReactNode;
}) {
  // Keep one anchor mounted when invalidated so focus stays on it; without an
  // href it has no target to follow by click, Enter, middle-click or menu.
  return <a className={className} href={disabled ? undefined : href} aria-label={label}
    role={disabled ? 'link' : undefined} tabIndex={disabled ? 0 : undefined}
    aria-disabled={disabled || undefined}
    title={disabled ? reason ?? disabledReportTitle : undefined}
    onClick={event => { if (disabled) event.preventDefault(); }}
    onAuxClick={event => { if (disabled) event.preventDefault(); }}
    onKeyDown={event => { if (disabled && (event.key === 'Enter' || event.key === ' ')) event.preventDefault(); }}>
    {children}
  </a>;
}

function ReviewLink(props: {
  href: string;
  disabled: boolean;
  className: string;
  label?: string;
  children: ReactNode;
}) {
  return <ReportLink {...props} />;
}

function LiveSaveLink({ round, source, player, className, children }: {
  round: LiveReviewRound;
  source: LiveReviewSource | null;
  player: string | null;
  className: string;
  children: ReactNode;
}) {
  const [gesture, setGestureState] = useState(EMPTY_LIVE_SAVE_LINK_GESTURE);
  const gestureRef = useRef(gesture);
  const anchorRef = useRef<HTMLAnchorElement>(null);
  const updateGesture = useCallback((event: Parameters<typeof liveSaveLinkGesture>[1]) => {
    const previous = gestureRef.current;
    const next = liveSaveLinkGesture(previous, event);
    if (next === previous) return;
    gestureRef.current = next;
    setGestureState(next);
  }, []);
  const bound = gesture.bound;
  const view = liveSaveLinkView({ seen: round, bound, published: round, source, player });
  // A republish of the same file while the link is pressed or focused disables
  // it. Keep the binding through the rest of the press so its click/auxclick
  // cannot follow the new revision, then expose the current save once blocked.
  const republished = view.disabled && bound !== null && !sameLiveSave(bound, round);
  // A blocked press must also see its release when nothing is bound.
  const watching = republished || gesture.blockActivation;
  useEffect(() => {
    if (!watching) return undefined;
    const onPointerUp = (event: PointerEvent) => {
      const anchor = anchorRef.current;
      const onLink = Boolean(anchor && event.target instanceof Node && anchor.contains(event.target));
      updateGesture({ type: 'pointerup', onLink, invalidated: true });
    };
    const onPointerCancel = () => updateGesture({ type: 'pointercancel' });
    const onFocusIn = (event: FocusEvent) => {
      const anchor = anchorRef.current;
      if (anchor && event.target instanceof Node && anchor.contains(event.target)) return;
      updateGesture({ type: 'focusmove' });
    };
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
    window.addEventListener('focusin', onFocusIn, true);
    return () => {
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerCancel, true);
      window.removeEventListener('focusin', onFocusIn, true);
    };
  }, [watching, updateGesture]);
  const bind = () => updateGesture({ type: 'bind', round, disabled: view.disabled });
  const press = () => updateGesture({ type: 'press', round, disabled: view.disabled });
  const activate = (event: { preventDefault: () => void }) => {
    if (!liveSaveLinkActivationBlocked(gestureRef.current, view.disabled)) return;
    event.preventDefault();
    updateGesture({ type: 'activate', disabled: view.disabled });
  };
  return <a ref={anchorRef} className={className} href={view.href ?? undefined}
    role={view.disabled ? 'link' : undefined} tabIndex={view.disabled ? 0 : undefined}
    aria-disabled={view.disabled || undefined}
    title={view.disabled ? disabledReportTitle : undefined}
    onClick={activate}
    onAuxClick={activate}
    onKeyDown={event => {
      if (!liveSaveLinkKeyBlocked(gestureRef.current, view.disabled, event.key, event.repeat)) return;
      event.preventDefault();
      if (!event.repeat) updateGesture({ type: 'activate', disabled: view.disabled });
    }}
    onPointerDown={press}
    onFocus={bind}
    onPointerCancel={() => updateGesture({ type: 'pointercancel' })}
    onBlur={() => updateGesture({ type: 'blur' })}>{children}</a>;
}

/**
 * Fetch the Aim index per victim once per index generation. Only a current
 * source whose Aim state is `indexed` is queried; failures are not cached.
 * Facts are owned by the key (source revision + index fingerprint) that
 * produced them and are only returned while it is still current — computed
 * during render, so a generation change never briefly shows stale facts.
 */
function useAimDeathFacts(round: LiveReviewRound, deaths: readonly RoundDeath[],
  aim: LiveAimState | null, current: boolean) {
  const [owned, setOwned] = useState<{ key: string; facts: Record<number, AimDeathFacts> }>({
    key: '', facts: {},
  });
  const cache = useRef(new Map<string, AimMatch>());
  const indexed = current && aim?.state === 'indexed';
  const indexKey = indexed ? aim?.fingerprint ?? 'indexed' : 'pending';
  const revisionKey = `${round.matchId}|${round.fileRevision}|${indexKey}`;
  useEffect(() => {
    let active = true;
    if (!indexed) return () => { active = false; };
    const victims = [...new Set(deaths.filter((death) => death.killer && death.clock).map((death) => death.victim))];
    if (!victims.length) return () => { active = false; };
    void Promise.all(victims.map(async (victim) => {
      const key = `${revisionKey}|${victim.toLowerCase()}`;
      let match = cache.current.get(key);
      if (match === undefined) {
        try {
          match = await getMatch(round.matchId, victim, indexKey === 'pending' ? null : indexKey);
        } catch {
          // Do not cache a failure: a later index generation may succeed.
          return [victim, null] as const;
        }
        // Discard a response from a different index generation; refetch on a
        // later poll rather than joining stale rows to this round.
        if (match.fingerprint && match.fingerprint !== indexKey) {
          return [victim, null] as const;
        }
        cache.current.set(key, match);
      }
      return [victim, match] as const;
    })).then((entries) => {
      if (!active) return;
      const found: Record<number, AimDeathFacts> = {};
      for (const death of deaths) {
        const match = entries.find(([victim]) => victim === death.victim)?.[1];
        const row = match ? aimDeathFacts(match, round.number, death) : null;
        if (row) found[death.index] = row;
      }
      setOwned({ key: revisionKey, facts: found });
    });
    return () => { active = false; };
  }, [revisionKey, indexed, round.matchId, round.number, deaths]);
  return owned.key === revisionKey ? owned.facts : {};
}

/** Neutral Aim facts wording; never claims a shot, crosshair or reaction time. */
function DeathsPanel({ round, selectedPlayer, linksDisabled, aim }: {
  round: LiveReviewRound;
  selectedPlayer: string | null;
  linksDisabled: boolean;
  aim: LiveAimState | null;
}) {
  const { deaths, team } = useMemo(() => teamDeaths(round, selectedPlayer), [round, selectedPlayer]);
  const ordered = useMemo(() => sortDeaths(deaths), [deaths]);
  const facts = useAimDeathFacts(round, ordered, aim, !linksDisabled);
  return (
    <section className="live-card live-deaths" id="live-deaths" aria-labelledby="live-deaths-title">
      <div className="live-card__head">
        <h2 id="live-deaths-title">Deaths this round</h2>
        <span className="live-card__detail">{team === null
          ? 'Team unknown · every elimination in the feed'
          : 'Your team · elapsed order, untimed last'}</span>
      </div>
      {team === null && <p className="live-deaths__note">Team unknown for this round, so every elimination is shown.</p>}
      {round.ammoState === 'pending' && (
        <p className="live-deaths__note">Ammunition is still being decoded from this replay. The feed above is final and updates on the next poll.</p>
      )}
      {round.ammoState === 'unavailable' && (
        <p className="live-deaths__note">Ammunition is unavailable for this round{round.ammoReason ? ` (${round.ammoReason})` : ''}.</p>
      )}
      {ordered.length ? <ol className="live-deaths__list">{ordered.map((death) => {
        const you = round.recordingPlayer !== null && death.victim === round.recordingPlayer;
        const href = deathAimHref(round, death);
        const aim = facts[death.index];
        return (
          <li key={death.index} className={`live-deaths__row${you ? ' live-deaths__row--you' : ''}`}>
            <span className="live-deaths__clock" title={death.t === null
              ? 'The feed clock could not be converted to elapsed round time.'
              : 'In-game countdown label from the feed'}>
              {death.clock || '—'}
              {death.t === null && <small>Time unverified</small>}
            </span>
            <div className="live-deaths__detail">
              <p className="live-deaths__names">
                <strong>{death.victim}{you ? ' (You)' : ''}</strong>
                <span>{death.victimOperator ?? 'operator unknown'}</span>
                <span className="live-deaths__by">killed by</span>
                <strong>{death.killer ?? 'unknown'}</strong>
                {death.killer && <span>{death.killerOperator ?? 'operator unknown'}</span>}
              </p>
              <p className="live-deaths__how">{deathHow(death, round.deaths ?? [])}</p>
              {ammoFactsLine(death.ammo, you) && (
                <p className="live-deaths__ammo" title={AMMO_INFERRED_NOTE}>{ammoFactsLine(death.ammo, you)}</p>
              )}
              {aim && <p className="live-deaths__aim">{aimFactsText(aim)}</p>}
            </div>
            <span className={`live-deaths__hs${death.headshot === true ? ' live-deaths__hs--yes' : ''}`}>
              {death.headshot === true ? 'HS' : death.headshot === false ? 'No HS' : 'HS unknown'}
            </span>
            {href ? (aim && !aim.playable
              ? <button type="button" className="link-btn live-deaths__action" disabled
                  title="This death has no playable Aim window.">Open in 3D</button>
              : <ReviewLink className="link-btn live-deaths__action" disabled={linksDisabled}
                  label={`Open ${death.victim}'s death in 3D`} href={href}>Open in 3D</ReviewLink>)
              : <span className="live-deaths__action" aria-hidden="true" />}
          </li>
        );
      })}</ol> : <p className="live-card__empty">{team === null
        ? 'No eliminations were recorded in the saved feed.'
        : 'No deaths were recorded for your team this round.'}</p>}
    </section>
  );
}

/** Per-round toolbar: one click to every review surface, with reasons when disabled. */
function LiveToolbar({ round, player, linksDisabled, aim }: {
  round: LiveReviewRound; player: string | null; linksDisabled: boolean; aim: LiveAimState | null;
}) {
  const targets = liveToolbarLinks({
    matchId: round.matchId, round: round.number, player,
    file: round.file, revision: round.fileRevision,
    current: !linksDisabled, aimIndexed: aim?.state === 'indexed',
  }, reviewHref);
  const scrollToDeaths = () => document.getElementById('live-deaths')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return <nav className="live-toolbar" aria-label="Open this round in Match Review">
    <span className="live-toolbar__label">Open this round</span>
    {targets.map(target => target.key === 'deaths'
      ? <button key={target.key} type="button" className="live-toolbar__btn"
          aria-disabled={target.disabled || undefined} title={target.reason ?? undefined}
          onClick={() => { if (!target.disabled) scrollToDeaths(); }}>{target.label}</button>
      : <ReportLink key={target.key} className="live-toolbar__btn" href={target.href ?? ''}
          disabled={target.disabled} reason={target.reason}>{target.label}</ReportLink>)}
  </nav>;
}

function SavedRound({ round, selectedPlayer, onPlayer, linksDisabled, aim }: {
  round: LiveReviewRound;
  selectedPlayer: string | null;
  onPlayer: (name: string | null) => void;
  linksDisabled: boolean;
  aim: LiveAimState | null;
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
          <p className="eyebrow">Saved round</p>
          <h2 id="live-round-title">{round.map} <span>· Round {round.number}</span></h2>
          <p className="live-hero__site">{round.site || 'Site not reported'}</p>
          <p className="live-hero__match" title={round.file}>{round.matchName}</p>
          <div className="live-hero__actions">
            <ReviewLink className="btn btn--primary" disabled={linksDisabled}
              href={reviewHref({ matchId: round.matchId, round: round.number, player: player?.name, file: round.file, revision: round.fileRevision })}>
              Review round {round.number}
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

      <LiveToolbar round={round} player={player?.name ?? round.recordingPlayer} linksDisabled={linksDisabled} aim={aim} />

      <DeathsPanel round={round} selectedPlayer={selectedPlayer} linksDisabled={linksDisabled} aim={aim} />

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
  const { aim, busy, checkNow, checkedAt, error, paused, setPaused, state, round, source } = useLiveReview();
  const [player, setPlayer] = useState<string | null>(null);
  const [pinned, setPinned] = useState<LiveReviewRound | null>(null);
  const pending = pinned && round && !sameLiveSave(pinned, round);
  const displayed = pending ? pinned : round;
  const sourceState = !error && source?.state === 'removed' ? 'The last round’s source was removed'
    : !error && source?.state === 'changed' ? 'The last round’s file changed on disk' : null;
  const status = paused ? 'Paused' : error ? 'Service unavailable'
    : sourceState ?? statuses[state];
  const statusTone = paused ? 'quiet'
    : error || sourceState || state === 'retrying' || state === 'settling' ? 'warn' : 'watch';
  const showingLast = Boolean(round && (error || sourceState || state !== 'ready'));
  const displayedLinksDisabled = liveDisplayedLinksDisabled(source, displayed, round);
  const aimStatus = round && aim ? aimStatusText(aim) : null;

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
      {round && <div className="live-watch">
        <strong>Last readable save · {round.map} · R{round.number}</strong>
        {pending ? <button type="button" className="btn btn--primary"
          onClick={() => { setPinned(null); setPlayer(null); }}>Show new round</button> :
          <LiveSaveLink className="btn btn--primary" round={round} source={source ?? null}
            player={player}>Review last round</LiveSaveLink>}
      </div>}
      <div className="live-watch">
        <div className="live-watch__status" role="status">
          <span className={`live-watch__dot live-watch__dot--${statusTone}`} aria-hidden="true" />
          <strong>File check · {status}</strong>
          {pending ? <span>· Still viewing R{pinned.number}. Switch to the new save to reopen replay links.</span> :
            showingLast && <span>· Showing the last readable round</span>}
          {round && !showingLast && <span>· {round.map}, Round {round.number} loaded</span>}
          {sourceState && source?.detail ? <span className="live-watch__error">{source.detail}.</span> : null}
          {error && <span className="live-watch__error">{error}</span>}
        </div>
        <div className="live-watch__meta">
          {aimStatus && <span className={`live-watch__aim live-watch__aim--${aimStatus.tone}`} role="status">{aimStatus.text}</span>}
          {checkedAt !== null && <span className="live-watch__checked">Last checked <time dateTime={new Date(checkedAt).toISOString()}>{clock.format(checkedAt)}</time></span>}
        </div>
      </div>
      {displayed ? <div className="live-report" onPointerDownCapture={() => setPinned(displayed)}
          onFocusCapture={() => setPinned(displayed)}>
        <SavedRound round={displayed} selectedPlayer={player} onPlayer={setPlayer}
          linksDisabled={displayedLinksDisabled} aim={pending ? null : aim} />
      </div> : (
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
