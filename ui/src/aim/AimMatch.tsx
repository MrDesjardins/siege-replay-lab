import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBanner, SkeletonLines } from '../components/Feedback';
import { OperatorIcon } from '../components/OperatorIcon';
import { sideLabel, sideTone } from '../lib/format';
import { Dartboard, InfoTip } from './charts';
import { errorText, getMatch } from './data';
import { dateLabel, deg, fightRange, headshotCoverage, mapLabel, mapThumb, signedDeg, verticalDeg } from './format';
import { Breadcrumbs, EngagementCard, ExcludedChip, ValidationChip, combineTrades, isContact, isFight } from './parts';
import { aimHref, navigateAim } from './route';
import type { AimMatch, EngagementSummary } from './types';

const FILTERS = [['losses', 'Lost fights'], ['fights', 'All fights'], ['contacts', 'Close contacts'], ['all', 'All events']] as const;
type RoundFilter = typeof FILTERS[number][0];

export function AimMatchView({ matchId, round, player }: { matchId: string; round?: number; player: string | null }) {
  const [data, setData] = useState<AimMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hoverShot, setHoverShot] = useState<number | null>(null);
  const [chosenFilter, setFilter] = useState<RoundFilter | null>(null);
  const roundRefs = useRef<Record<number, HTMLElement | null>>({});

  useEffect(() => {
    let live = true;
    setError(null);
    setData(null);
    getMatch(matchId, player)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [matchId, player]);

  useEffect(() => {
    if (data && round) {
      const el = roundRefs.current[round];
      el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      el?.focus({ preventScroll: true });
    }
  }, [data, round]);

  const shots = useMemo(
    () =>
      (data?.rounds.flatMap((r) => combineTrades(r.engagements).map(({ e }) => e)) ?? [])
        .filter((e) => (!round || e.round === round) && isFight(e) && !e.excluded && e.horizontalErrorHead !== null)
        .map((e) => ({
          id: e.id,
          head: e.horizontalErrorHead!,
          vertical: e.plotVerticalErrorHead,
          outcome: e.outcome,
          label: `R${e.round} · ${e.clock ?? 'clock unavailable'} vs ${e.enemy} · ${e.outcome}: ${signedDeg(e.horizontalErrorDeg)} (${Math.abs(e.horizontalErrorHead!).toFixed(1)} widths)${e.plotVerticalErrorHead != null && e.verticalErrorDeg != null ? ` · ${verticalDeg(e.verticalErrorDeg)} (${Math.abs(e.plotVerticalErrorHead).toFixed(1)} widths, estimated)` : ''}`,
        })),
    [data, round],
  );

  if (error) {
    const home = aimHref({ view: 'home', player });
    return (
      <div className="aim-page">
        <Breadcrumbs items={[{ label: 'Aim', href: home }, { label: 'Match' }]} />
        <ErrorBanner title="Could not load this match" message={error}
          action={<a className="btn btn--ghost" href={home}>Back to Aim</a>} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="aim-page" aria-busy="true">
        <div className="aim-skel aim-skel--title" />
        <div className="aim-skel aim-skel--block" />
        <SkeletonLines count={4} />
      </div>
    );
  }

  const { match, summary } = data;
  const all = data.rounds.flatMap((r) => r.engagements);
  const name = mapLabel(match.map, match.mapName);
  const grouped = data.rounds.map((r) => ({ ...r, cards: combineTrades(r.engagements) }));
  const visibleRounds = round ? grouped.filter((r) => r.round === round) : grouped;
  const cards = visibleRounds.flatMap((r) => r.cards);
  const aimEligible = cards.filter(({ e }) => isFight(e) && !e.excluded).length;
  const lost = (e: EngagementSummary) => isFight(e) && e.outcome === 'lost';
  const count = { losses: cards.filter(({ e }) => lost(e)).length, fights: cards.filter(({ e }) => isFight(e)).length,
    contacts: visibleRounds.flatMap((r) => r.engagements).filter(isContact).length, all: cards.length };
  const filter = chosenFilter ?? (count.losses ? 'losses' : count.fights ? 'fights' : 'all');
  const perspective = player ?? data.player;
  const homeHref = aimHref({ view: 'home', player: perspective });
  const duel = summary.duelWin;
  const coverage = headshotCoverage(summary.headshot);

  return (
    <div className="aim-page">
      <Breadcrumbs items={[{ label: 'Aim match library', href: homeHref }, { label: `${name} · ${dateLabel(match.playedAt)}` }]} />

      <header className="aim-match-hero">
        <img className="aim-match-hero__bg" src={mapThumb(match.map)} alt="" />
        <div className="aim-match-hero__content">
          <p className="eyebrow">{dateLabel(match.playedAt, true)} · {data.player}</p>
          <h2>{name}</h2>
          <div className="aim-match-hero__chips">
            <span className={`chip chip--${match.won === true ? 'win' : match.won === false ? 'loss' : 'unknown'}`}>
              {match.won === true ? 'Victory' : match.won === false ? 'Defeat' : 'Result unknown'}
            </span>
            {match.score ? <span className="chip chip--score">{match.score.us}–{match.score.them}</span> : null}
            <span className="chip">{data.rounds.length} rounds</span>
            <ValidationChip validation={match.validation} />
            {match.version ? <span className="chip aim-chip-faint" title="Game build">{match.version}</span> : null}
          </div>
        </div>
        <dl className="aim-match-hero__stats">
          <div><dt>Kills – deaths</dt><dd><span className="aim-good">{summary.rawKills ?? summary.kills}</span>–<span className="aim-bad">{summary.rawDeaths ?? summary.deaths}</span></dd></div>
          <div><dt>Duels won</dt><dd>{duel?.n ? `${duel.successes ?? Math.round((duel.raw ?? duel.mean ?? 0) * duel.n)} of ${duel.n}` : '—'}</dd></div>
          <div><dt>Headshots</dt><dd>{summary.headshot?.successes ?? '—'}<span className="aim-n">/{summary.headshot?.known ?? summary.headshot?.n ?? 0}</span></dd>{coverage ? <span className="aim-headshot-coverage">{coverage}</span> : null}</div>
          <div><dt>Median left/right offset</dt><dd>{deg(summary.medianAbsErrorDeg)}</dd></div>
        </dl>
      </header>

      <nav className="aim-roundstrip" aria-label="Rounds">
        <a className={`aim-roundchip${!round ? ' is-active' : ''}`} href={aimHref({ view: 'match', matchId, player: perspective })} aria-current={!round ? 'page' : undefined}>All rounds</a>
        {grouped.map((r) => {
          const fights = r.cards.map(({ e }) => e).filter(isFight);
          const k = fights.filter((e) => e.outcome === 'won').length;
          const d = fights.filter((e) => e.outcome === 'lost').length;
          const trades = fights.filter((e) => e.outcome === 'traded').length;
          return (
            <a key={r.round} href={aimHref({ view: 'match', matchId, round: r.round, player: perspective })}
              className={`aim-roundchip aim-roundchip--${r.won === true ? 'win' : r.won === false ? 'loss' : 'unknown'}${round === r.round ? ' is-active' : ''}`}
              aria-current={round === r.round ? 'page' : undefined}
              aria-label={`Round ${r.round}, ${r.won === true ? 'won' : r.won === false ? 'lost' : 'unknown'}, ${k} wins, ${d} losses, ${trades} trades`}>
              <span className="aim-roundchip__n">R{r.round}</span>
              <span className={`side-dot side-dot--${sideTone(r.side)}`} aria-hidden="true" />
              <span className="aim-roundchip__kd" aria-hidden="true">
                {Array.from({ length: k }, (_, i) => <i key={`k${i}`} className="pip pip--k" />)}
                {Array.from({ length: d }, (_, i) => <i key={`d${i}`} className="pip pip--d" />)}
                {Array.from({ length: trades }, (_, i) => <i key={`t${i}`} className="pip pip--trade" />)}
                {k + d + trades === 0 ? <i className="pip pip--none" /> : null}
              </span>
            </a>
          );
        })}
      </nav>

      {data.roster && data.roster.length > 1 && <label className="aim-perspective">
        <span>Review as</span>
        <select value={data.roster.find((p) => p.profileId && p.profileId === perspective)?.profileId ??
          (data.roster.find((p) => p.name === data.player)?.profileId || data.player)}
          onChange={(event) => navigateAim({ view: 'match', matchId, round, player: event.currentTarget.value })}>
          {data.roster.map((p) => <option key={p.profileId || p.name} value={p.profileId || p.name}>{p.name}</option>)}
        </select>
      </label>}

      <div className="aim-match-layout">
        <div className="aim-rounds">
          {round && !visibleRounds.length && <p className="aim-muted">No round {round} is indexed for {data.player}. Select another round or review all rounds.</p>}
          <div className="aim-match-filter" role="group" aria-label="Engagement filter">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label} <span>{count[key]}</span>
              </button>
            ))}
          </div>
          {visibleRounds.map((r) => {
            const events = r.cards.filter(({ e }) => filter === 'losses' ? lost(e) : isFight(e) || filter === 'all' && !isContact(e));
            const contacts = r.engagements.filter(isContact);
            const excluded = r.validated === false || match.validation?.excludedRounds.includes(r.round);
            const reasons = r.validationReasons?.length ? r.validationReasons : match.validation?.reasons[r.round];
            return (
            <section key={r.round} className="aim-round" ref={(el) => { roundRefs.current[r.round] = el; }} tabIndex={-1}
              aria-labelledby={`aim-r${r.round}`}>
              <header className="aim-round__head">
                <h3 id={`aim-r${r.round}`}>Round {r.round}</h3>
                <span className={`chip chip--side chip--side-${sideTone(r.side)}`}>{sideLabel(r.side)}</span>
                <span className={`chip chip--${r.won === true ? 'win' : r.won === false ? 'loss' : 'unknown'}`}>
                  {r.won === true ? 'Won' : r.won === false ? 'Lost' : 'Outcome unknown'}
                </span>
                {r.operator ? (
                  <span className="aim-round__op"><OperatorIcon operator={r.operator} size={22} />{r.operator}</span>
                ) : null}
                {r.site ? <span className="aim-round__site" title={r.site}>{r.site}</span> : null}
                {excluded ? <ExcludedChip reason={reasons?.join('; ')} /> : null}
              </header>
              {excluded && reasons?.length ? <p className="aim-round__none">{reasons.join(' · ')}</p> : null}
              {filter !== 'contacts' && (events.length === 0 ? (
                 <p className="aim-round__none">{filter === 'all' ? 'No kill events in this round.' : filter === 'losses' ? 'No lost fights in this round.' : 'No duels in this round.'}</p>
              ) : (
                <div className="aim-engs"
                  onMouseLeave={() => setHoverShot(null)}>
                  {events.map(({ e, pair, mutual }) => (
                    <div key={e.id} onMouseEnter={() => setHoverShot(e.id)} onFocus={() => setHoverShot(e.id)} onBlur={() => setHoverShot(null)}>
                       <EngagementCard e={e} pair={pair} mutual={mutual} player={perspective} roundScope={round} selected={hoverShot === e.id || hoverShot === pair?.id} />
                    </div>
                  ))}
                </div>
              ))}
              {(filter === 'all' || filter === 'contacts') && (contacts.length > 0 ? (
                 <CloseContacts key={filter} contacts={contacts} player={perspective} roundScope={round} initiallyOpen={filter === 'contacts'} />
              ) : filter === 'contacts' ? <p className="aim-round__none">No close contacts in this round.</p> : null)}
            </section>
          ); })}
        </div>

        <aside className="aim-match-side">
          <section className="aim-card" aria-labelledby="aim-fb-title">
            <header className="aim-card__head">
              <div>
                <p className="eyebrow">Feedback</p>
                <h3 id="aim-fb-title">What to review first</h3>
              </div>
            </header>
            {data.feedback.length === 0 ? (
              <p className="aim-muted">No feedback for this match — too few fights with heading data.</p>
            ) : (
              <ul className="aim-feedback">
                {data.feedback.map((f, i) => (
                  <li key={i} className={`aim-feedback__item aim-feedback__item--${f.tone}`}>
                    <span className="aim-feedback__glyph" aria-hidden="true">{f.tone === 'good' ? '✓' : f.tone === 'warn' ? '!' : 'i'}</span>
                    <div>
                      <p>{f.text}</p>
                      {f.engagementIds.length ? (
                        <div className="aim-feedback__links">
                          {f.engagementIds.slice(0, 6).map((id) => {
                            const e = all.find((x) => x.id === id);
                            return (
                              <a key={id} className="aim-chip-link" href={aimHref({ view: 'engagement', id, matchId, player: perspective })}
                                onMouseEnter={() => setHoverShot(id)} onMouseLeave={() => setHoverShot(null)}>
                                {e ? `R${e.round} ${e.clock ?? ''}` : `#${id}`}
                              </a>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="aim-footnote">Whole-match observations. Open a linked fight to see its replay evidence.</p>
          </section>

          <section className="aim-card" aria-labelledby="aim-dart-title">
            <header className="aim-card__head">
              <div>
                <p className="eyebrow">{round ? `Round ${round}` : 'Whole match'} · opening aim</p>
                <h3 id="aim-dart-title">Where was your crosshair?</h3>
              </div>
              <InfoTip label="About the dartboard">
                The offset uses the selected contact or a fallback two seconds before elimination. It does not measure where bullets landed. Vertical offset is relative to the enemy at an assumed equal eye height.
              </InfoTip>
            </header>
            <p className="aim-muted">Each dot is a fight. <strong>0 means centred; 1 head-width means roughly 25 cm</strong> of offset at the enemy’s distance. Select a dot to replay the fight.</p>
            {shots.length ? (
              <Dartboard shots={shots} selected={hoverShot} onSelect={(id) => navigateAim({ view: 'engagement', id, matchId, player: perspective, round })} />
            ) : (
              <p className="aim-muted">No fights with a plottable left/right offset in this selection.</p>
            )}
            {aimEligible > shots.length && <p className="aim-footnote">{aimEligible - shots.length} of {aimEligible} fights are off this scale or missing heading or position samples. Open the fight card for its coverage.</p>}
            <div className="aim-dart-legend" aria-hidden="true">
              <span><i className="aim-dot aim-dot--won" /> ◆ won</span>
              <span><i className="aim-dot aim-dot--lost" /> ○ lost</span>
              <span><i className="aim-dot aim-dot--traded" /> ▲ traded</span>
              <span><i className="aim-dart-legend__head" /> centred on target</span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function CloseContacts({ contacts, initiallyOpen, player, roundScope }: { contacts: EngagementSummary[]; initiallyOpen: boolean; player: string | null; roundScope?: number }) {
  const [open, setOpen] = useState(initiallyOpen);
  const angles = contacts.flatMap((e) => e.excluded || e.horizontalErrorDeg == null ? [] : [Math.abs(e.horizontalErrorDeg)]).sort((a, b) => a - b);
  const middle = Math.floor(angles.length / 2);
  const median = !angles.length ? null : angles.length % 2 ? angles[middle] : (angles[middle] + angles[middle - 1]) / 2;
  const facing = angles.filter((angle) => angle <= 30).length;

  return (
    <details className="aim-contacts" open={open} onToggle={(ev) => setOpen(ev.currentTarget.open)}>
      <summary>
        <strong>{contacts.length} close {contacts.length === 1 ? 'contact' : 'contacts'}</strong>
        <span title="Measured at contact. Facing means your horizontal offset was within 30°; it does not imply line of sight.">
          {median === null ? 'No facing samples at contact' : `${deg(median)} median |error| · facing ${facing}/${angles.length} measured`}
        </span>
      </summary>
      {open ? <ul>
        {contacts.map((e) => (
          <li key={e.id}>
             <a href={aimHref({ view: 'engagement', id: e.id, browse: 'contacts', player, matchId: e.matchId, round: roundScope })}>
              <span className="aim-eng__clock">{e.clock ?? '—'}</span>
              <OperatorIcon operator={e.enemyOp} size={22} />
              <span><strong>{e.enemy}</strong> <span className="aim-muted">· {e.enemyOp ?? 'Unknown operator'}</span>{e.excluded ? <> <ExcludedChip reason={e.excludedReason} /></> : null}</span>
               <span title={e.reasons?.distanceM}>{fightRange(e)}</span>
              <span>{signedDeg(e.horizontalErrorDeg)}</span>
            </a>
          </li>
        ))}
      </ul> : null}
    </details>
  );
}
