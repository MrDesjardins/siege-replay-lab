import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBanner, SkeletonLines } from '../components/Feedback';
import { OperatorIcon } from '../components/OperatorIcon';
import { PlayerSwitch } from '../components/PlayerSwitch';
import { sideLabel, sideTone } from '../lib/format';
import { Dartboard, InfoTip, type DartShot } from './charts';
import { errorText, getMatch } from './data';
import { dateLabel, deg, fightRange, headingSourceText, headshotCoverage, headshotLabel, mapLabel, mapThumb, signedDeg, verticalDeg } from './format';
import { Breadcrumbs, EngagementCard, ExcludedChip, ValidationChip, combineTrades, eventClass, isContact, isFight, type TradeCard } from './parts';
import { HealthBar } from '../components/HealthBar';
import { aimHref, navigateAim, type AimMatchFilter } from './route';
import { contactMarkerLabel, dartboardElimination } from './plot';
import { chooseVisibleResult, resultCtaLabel } from './selection';
import type { AimMatch, EngagementSummary } from './types';

const FILTERS = [['losses', 'Lost fights'], ['fights', 'All fights'], ['contacts', 'Close contacts'], ['all', 'All events']] as const;

export function AimMatchView({ matchId, round, player, filter: requestedFilter, focus }: {
  matchId: string; round?: number; player: string | null; filter?: AimMatchFilter; focus?: number;
}) {
  const [data, setData] = useState<AimMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hoverShot, setHoverShot] = useState<number | null>(null);
  const roundsRef = useRef<HTMLDivElement | null>(null);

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
      // Land on the filter/3D entry above the round cards, clearing the sticky
      // header, so the exact-round link does not jump straight to the first card.
      const el = roundsRef.current;
      if (!el) return;
      const header = document.querySelector('.topbar')?.getBoundingClientRect().height ?? 0;
      el.style.scrollMarginTop = `${Math.max(90, header + 12)}px`;
      el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
    }
  }, [data, round]);

  const shots = useMemo(
    () => {
      const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
      const out: DartShot[] = [];
      for (const { e } of (data?.rounds.flatMap((r) => combineTrades(r.engagements)) ?? [])) {
        if ((round && e.round !== round) || !isFight(e) || e.excluded) continue;
        const hasContact = finite(e.horizontalErrorHead);
        const kill = dartboardElimination(e);
        out.push({
          id: e.id,
          head: hasContact ? e.horizontalErrorHead! : null,
          vertical: e.plotVerticalErrorHead,
          outcome: e.outcome,
          contactSource: e.contactSource ?? null,
          killComputed: e.killPlotComputed === true,
          // Degrees and widths both come from the same yaw tick as the plotted point.
          label: hasContact
            ? `${contactMarkerLabel(e.contactSource ?? null)} · R${e.round} · ${e.clock ?? 'clock unavailable'} vs ${e.enemy} · ${e.outcome}: ${signedDeg(e.horizontalErrorDeg)} (${Math.abs(e.horizontalErrorHead!).toFixed(1)} widths)${e.plotVerticalErrorHead != null && e.plotVerticalErrorDeg != null ? ` · ${verticalDeg(e.plotVerticalErrorDeg)} (${Math.abs(e.plotVerticalErrorHead).toFixed(1)} widths, estimated)` : ' · vertical not paired at this tick'} · ${headingSourceText(e.yawSource ?? e.plotYawSource)} · not a shot`
            : `No contact reading · R${e.round} vs ${e.enemy} · ${e.outcome}`,
          kill: kill ? {
            ...kill,
            label: `Heading at elimination · R${e.round} vs ${e.enemy} · ${signedDeg(e.plotKillHorizontalErrorDeg)} (${Math.abs(kill.head).toFixed(1)} widths)${e.plotKillVerticalErrorDeg != null ? ` · ${verticalDeg(e.plotKillVerticalErrorDeg)} (${Math.abs(kill.vertical).toFixed(1)} widths, estimated)` : ''} · ${headingSourceText(e.plotKillYawSource ?? e.killYawSource)}, same tick, at outcome time · ${e.playerKilled ? headshotLabel(e.headshot) : 'not your kill'} · not a shot`,
          } : null,
        });
      }
      return out;
    },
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
  const lost = (e: EngagementSummary) => isFight(e) && e.outcome === 'lost';
  const count = { losses: cards.filter(({ e }) => lost(e)).length, fights: cards.filter(({ e }) => isFight(e)).length,
    contacts: visibleRounds.flatMap((r) => r.engagements).filter(isContact).length, all: cards.length };
  const filter = requestedFilter ?? (count.losses ? 'losses' : count.fights ? 'fights' : 'all');
  const perspective = player ?? data.player;
  const homeHref = aimHref({ view: 'home', player: perspective });
  const duel = summary.duelWin;
  const coverage = headshotCoverage(summary.headshot);
  const displayedRounds = visibleRounds.map((r) => ({ ...r,
    events: filter === 'contacts' ? [] : r.cards.filter(({ e }) => filter === 'losses' ? lost(e) : isFight(e) || filter === 'all' && !isContact(e)),
    contacts: filter === 'all' || filter === 'contacts' ? r.engagements.filter(isContact) : [],
  }));
  // Contacts are rendered expanded in both Contacts and All events, so every
  // result the 3D action can choose is on screen. Keep the effective focus when
  // it survives a filter change; otherwise chooseVisibleResult falls back to
  // the first visible row for the new filter.
  const pickable: TradeCard[] = displayedRounds.flatMap(({ events, contacts }) => [
    ...events, ...contacts.map((e) => ({ e, mutual: false })),
  ]);
  const browse = filter === 'contacts' ? 'contacts' : filter === 'all' ? 'all' : undefined;
  const selectedId = chooseVisibleResult(pickable.map(({ e }) => e), focus)?.id ?? null;
  const selected = pickable.find(({ e }) => e.id === selectedId) ?? null;
  const matchReturn = aimHref({
    view: 'match', matchId, round, player: perspective, filter, focus: selectedId ?? undefined,
  });
  const selectedHref = selected ? aimHref({
    view: 'engagement', id: selected.e.id, matchId, round, player: perspective,
    browse,
    returnTo: matchReturn,
  }) : undefined;
  const engagementHref = (id: number) => aimHref({
    view: 'engagement', id, matchId, player: perspective, round,
    browse, returnTo: aimHref({ view: 'match', matchId, round, player: perspective, filter, focus: id }),
  });
  const selectResult = (id: number) => navigateAim({
    view: 'match', matchId, round, player: perspective, filter, focus: id,
  });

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
        <a className={`aim-roundchip${!round ? ' is-active' : ''}`} href={aimHref({ view: 'match', matchId, player: perspective, filter })} aria-current={!round ? 'page' : undefined}>All rounds</a>
        {grouped.map((r) => {
          const fights = r.cards.map(({ e }) => e).filter(isFight);
          const k = fights.filter((e) => e.outcome === 'won').length;
          const d = fights.filter((e) => e.outcome === 'lost').length;
          const trades = fights.filter((e) => e.outcome === 'traded').length;
          return (
            <a key={r.round} href={aimHref({ view: 'match', matchId, round: r.round, player: perspective, filter })}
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

      {data.roster && data.roster.length > 1 && <div className="aim-perspective">
        <PlayerSwitch compact label="Review as"
          value={(data.roster.find((p) => p.profileId && p.profileId === perspective)?.profileId)
            ?? (data.roster.find((p) => p.name === data.player)?.profileId || data.player)}
          options={data.roster.map((p) => ({ name: p.name, value: p.profileId || p.name }))}
          onChange={(value) => navigateAim({ view: 'match', matchId, round, player: value, filter })} />
      </div>}

      <div className="aim-match-layout">
        <div className="aim-rounds" ref={roundsRef} tabIndex={-1}>
          {round && !visibleRounds.length && <p className="aim-muted">No round {round} is indexed for {data.player}. Select another round or review all rounds.</p>}
          <div className="aim-match-filter" role="group" aria-label="Engagement filter">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key}
                onClick={() => navigateAim({ view: 'match', matchId, round, player: perspective, filter: key, focus: selectedId ?? undefined })}>
                {label} <span>{count[key]}</span>
              </button>
            ))}
          </div>
          <div className="aim-3d-entry" aria-label="Open a selected result in the 3D theater">
            {selected ? (
              <>
                <a className="btn btn--primary aim-3d-entry__open" href={selectedHref}>
                  Open 3D Orbit · {resultCtaLabel({ ...selected.e, kind: eventClass(selected.e) })}
                </a>
                <span className="aim-3d-entry__hint">
                   Orbit is the starting camera. Choose another result below to change this action.
                  {' '}Top-down tracks stay available if 3D or map data is unavailable.
                </span>
              </>
            ) : (
              <p className="aim-muted">
                No {filter === 'losses' ? 'lost fight' : filter === 'contacts' ? 'close contact' : filter === 'fights' ? 'fight' : 'event'}
                {' '}is visible {round ? `in round ${round}` : 'in this match'}. Widen the filter or choose another round to open a result in 3D.
              </p>
            )}
          </div>
          {displayedRounds.map((r) => {
            const { events, contacts } = r;
            const excluded = r.validated === false || match.validation?.excludedRounds.includes(r.round);
            const reasons = r.validationReasons?.length ? r.validationReasons : match.validation?.reasons[r.round];
            return (
            <section key={r.round} className="aim-round"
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
                        <EngagementCard e={e} pair={pair} mutual={mutual} browse={browse} player={perspective} roundScope={round} returnTo={matchReturn}
                         selected={hoverShot === e.id || hoverShot === pair?.id}
                         focused={selectedId === e.id}
                         onFocus={() => selectResult(e.id)} />
                    </div>
                  ))}
                </div>
              ))}
              {(filter === 'all' || filter === 'contacts') && (contacts.length > 0 ? (
                 <CloseContacts key={filter} contacts={contacts}
                   primary={filter === 'contacts'} selectedId={selectedId} onSelect={selectResult}
                    href={engagementHref} />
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
                    <span className="aim-feedback__glyph" aria-hidden="true">{f.tone === 'good' ? 'OK' : f.tone === 'warn' ? '!' : 'i'}</span>
                    <div>
                      <p>{f.text}</p>
                      {f.engagementIds.length ? (
                        <div className="aim-feedback__links">
                          {f.engagementIds.slice(0, 6).map((id) => {
                            const e = all.find((x) => x.id === id);
                            return (
                              <a key={id} className="aim-chip-link" href={aimHref({ view: 'engagement', id, matchId, round: e?.round, player: perspective,
                                returnTo: aimHref({ view: 'match', matchId, round: e?.round, player: perspective, filter, focus: id }) })}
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
                <h3 id="aim-dart-title">Looking at contact and heading at elimination</h3>
              </div>
              <InfoTip label="About the dartboard">
                Hollow markers are the recorded heading and observed pitch when contact began (or a fallback two seconds before elimination). Filled markers are the same reading at the elimination, which can trail the actual shot by about a second. Neither measures where a bullet landed: shots and hits are not in the replay data. Vertical offset is relative to the enemy at an assumed equal eye height.
              </InfoTip>
            </header>
            <p className="aim-muted">Hollow markers show the opening heading. Filled markers show heading at elimination. A faint line joins the two when both are available. <strong>0 means centred and 1 head-width means roughly 25 cm</strong> of offset at the enemy’s distance. Select a marker to see how the heading moved.</p>
            {shots.length ? (
              <Dartboard shots={shots} selected={hoverShot} onSelect={(id) => navigateAim({ view: 'engagement', id, matchId, player: perspective, round,
                returnTo: aimHref({ view: 'match', matchId, round, player: perspective, filter, focus: id }) })} />
            ) : (
              <p className="aim-muted">No eligible fights in this selection.</p>
            )}
            <div className="aim-dart-legend" aria-hidden="true">
              <span><i className="aim-dart-legend__head" /> head outline, standing target at equal eye height</span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function CloseContacts({ contacts, primary, selectedId, onSelect, href }: {
  contacts: EngagementSummary[]; primary: boolean; selectedId: number | null;
  onSelect: (id: number) => void; href: (id: number) => string;
}) {
  const angles = contacts.flatMap((e) => e.excluded || e.horizontalErrorDeg == null ? [] : [Math.abs(e.horizontalErrorDeg)]).sort((a, b) => a - b);
  const middle = Math.floor(angles.length / 2);
  const median = !angles.length ? null : angles.length % 2 ? angles[middle] : (angles[middle] + angles[middle - 1]) / 2;
  const facing = angles.filter((angle) => angle <= 30).length;

  return (
    <section className={`aim-contacts${primary ? ' aim-contacts--primary' : ''}`} aria-label="Close contacts">
      <div className="aim-contacts__head">
        <strong>{contacts.length} close {contacts.length === 1 ? 'contact' : 'contacts'}</strong>
        <span title="Measured at contact. Facing means your horizontal offset was within 30°; it does not imply line of sight.">
          {median === null ? 'No facing samples at contact' : `${deg(median)} median |error| · facing ${facing}/${angles.length} measured`}
        </span>
      </div>
      <ul>
        {contacts.map((e) => (
          <li key={e.id} className={selectedId === e.id ? 'is-focused' : undefined}>
             <a href={href(e.id)}>
              <span className="aim-eng__clock">{e.clock ?? '—'}</span>
              <OperatorIcon operator={e.enemyOp} size={22} />
              <span><strong>{e.enemy}</strong> <span className="aim-muted">· {e.enemyOp ?? 'Unknown operator'}</span>{e.excluded ? <> <ExcludedChip reason={e.excludedReason} /></> : null}
                {e.healthAtAnchor?.enemy && <> · <HealthBar health={e.healthAtAnchor.enemy} /></>}</span>
               <span title={e.reasons?.distanceM}>{fightRange(e)}</span>
              <span>{signedDeg(e.horizontalErrorDeg)}</span>
            </a>
            <button
              type="button"
              className={`aim-eng__pick${selectedId === e.id ? ' is-active' : ''}`}
              aria-pressed={selectedId === e.id}
              aria-label={`${selectedId === e.id ? 'Selected for 3D Orbit' : 'Choose for 3D Orbit'}: round ${e.round} close contact versus ${e.enemy}`}
              onClick={() => onSelect(e.id)}
            >
              {selectedId === e.id ? '3D selected' : 'Choose 3D'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
