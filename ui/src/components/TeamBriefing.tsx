import { useState } from 'react';
import type { CoachingDeath, CoachingResponse, CoachingRound, CoachingTradeRecord, TeamReview, TeamReviewRound } from '../types';
import { OperatorIcon } from './OperatorIcon';
import './TeamBriefing.css';

type Perspective = 'own' | 'enemy';
type OpenEvidence = (round: number, eventIndex?: number) => void;
type OpenDeath = (round: number, death: CoachingDeath) => void;

function record(rounds: TeamReviewRound[], won: boolean) {
  const known = rounds.filter((round) => round.won === true || round.won === false);
  return known.length ? `${known.filter((round) => round.won === won).length} / ${known.length}` : '—';
}

function names(round: TeamReviewRound, perspective: Perspective) {
  return perspective === 'own' ? round.ownRoster : round.enemyRoster;
}

function actualTeam(round: TeamReviewRound, native: CoachingRound, perspective: Perspective) {
  const roster = names(round, perspective);
  // Team slots and sides can change. Resolve against this round's roster only.
  const [team, ...other] = native.teamStats.filter((entry) => roster.some((player) => entry.players.includes(player.name)));
  return other.length ? undefined : team;
}

function tradeFor(round: CoachingRound, death: CoachingDeath): CoachingTradeRecord | undefined {
  const trades = round.trades[death.victim];
  return [...(trades?.deathTrades ?? []), ...(trades?.untradedDeaths ?? [])]
    .find((trade) => trade.killer === death.killer && Math.abs(trade.t - death.t) <= 0.01);
}

export function TeamBriefing({ review, coaching, coachingStatus, selectedRound, player, onSelectRound, onJump, onDeath }: {
  review: TeamReview;
  coaching: CoachingResponse | undefined;
  coachingStatus: string;
  selectedRound: number;
  player: string | null;
  onSelectRound: (round: number) => void;
  onJump: OpenEvidence;
  onDeath: OpenDeath;
}) {
  const [side, setSide] = useState('');
  const [site, setSite] = useState('');
  const [situation, setSituation] = useState('all');
  const [member, setMember] = useState('');
  const [stack, setStack] = useState<string[]>([]);
  const [opponentOperator, setOpponentOperator] = useState('');
  const [analysis, setAnalysis] = useState<'openings' | 'trades' | 'compare'>('openings');

  const sides = [...new Set(review.rounds.map((round) => round.side).filter(Boolean))].sort();
  const sites = [...new Set(review.rounds.map((round) => round.site).filter((value): value is string => !!value))].sort();
  const members = [...new Set(review.rounds.flatMap((round) => round.ownRoster.map((member) => member.name)))].sort();
  const cohort = review.rounds.filter((round) => (!side || round.side === side) && (!site || round.site === site) &&
    stack.every((name) => round.ownRoster.some((member) => member.name === name)));
  const ourPicks = cohort.filter((round) => round.openingSide === 'own');
  const theirPicks = cohort.filter((round) => round.openingSide === 'enemy');
  const visible = cohort.filter((round) => (situation === 'all' || round.openingSide === situation) &&
    (!member || round.opening?.killer === member || round.opening?.victim === member) &&
    (!opponentOperator || round.enemyRoster.some((member) => member.operator === opponentOperator)));
  const focusedRound = visible.find((round) => round.number === selectedRound) ?? visible[0];
  const coachingByRound = new Map(coaching?.rounds.map((round) => [round.number, round]));
  const counts = new Map<string, number>();
  for (const round of cohort) {
    for (const operator of new Set(round.enemyRoster.map((member) => member.operator).filter(Boolean))) {
      counts.set(operator, (counts.get(operator) ?? 0) + 1);
    }
  }
  const opponents = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  const missedPick = ourPicks.find((round) => round.won === false);
  const recovered = theirPicks.find((round) => round.won === true);
  const priority = missedPick ?? recovered ?? cohort.find((round) => round.number === selectedRound && round.opening)
    ?? theirPicks[0] ?? ourPicks[0];
  const followUps = ourPicks.filter((round) => round.followUp);

  const comparison = (perspective: Perspective) => cohort.flatMap((round) => {
    const native = coachingByRound.get(round.number);
    const stats = native && actualTeam(round, native, perspective);
    return stats ? [stats] : [];
  });
  const ourStats = comparison('own');
  const theirStats = comparison('enemy');
  const deathRounds = cohort.flatMap((round) => {
    const native = coachingByRound.get(round.number);
    const team = native && actualTeam(round, native, 'own');
    return native && team ? native.deaths.filter((death) => death.victimTeam === team.team)
      .map((death) => ({ number: round.number, death, trade: tradeFor(native, death) })) : [];
  });
  const deathsInSelectedRound = deathRounds.filter((entry) => entry.number === selectedRound);
  const selectedDeaths = deathsInSelectedRound.length ? deathsInSelectedRound : deathRounds;
  const tradePriority = selectedDeaths.find((entry) => entry.death.isolated === true && entry.trade && !entry.trade.avenger)
    ?? selectedDeaths.find((entry) => entry.trade && !entry.trade.avenger)
    ?? selectedDeaths.find((entry) => entry.trade?.avenger)
    ?? selectedDeaths[0];

  return <section className="team-briefing" aria-labelledby="team-briefing-title">
    <header className="team-briefing__head">
      <p className="eyebrow">Match review · {player ?? 'Selected player'}</p>
      <h2 id="team-briefing-title">How did your team play the round?</h2>
      <p>Start with the opening pick, check who responded and where teammates were, then compare your team with the opposition. “Your team” follows the selected player’s roster each round.</p>
    </header>

    <div className="team-briefing__controls" aria-label="Analysis scope" role="group">
      <label>Our side <select value={side} onChange={(event) => setSide(event.target.value)}>
        <option value="">All sides</option>{sides.map((value) => <option key={value}>{value}</option>)}
      </select></label>
      <label>Site <select value={site} onChange={(event) => setSite(event.target.value)}>
        <option value="">All sites</option>{sites.map((value) => <option key={value}>{value}</option>)}
      </select></label>
      <span>{cohort.length} of {review.rounds.length} rounds in view</span>
    </div>

    <div className="replay-evidence-tabs" role="group" aria-label="Team analysis views">
      {([['openings', 'Openings'], ['trades', 'Trades & spacing'], ['compare', 'Round comparison']] as const).map(([key, label]) =>
        <button key={key} type="button" className="btn btn--ghost" aria-pressed={analysis === key} onClick={() => setAnalysis(key)}>{label}</button>)}
    </div>

    <section hidden={analysis !== 'openings'} className="team-briefing__section" aria-labelledby="team-opening-title">
      <h3 id="team-opening-title">1. What happened after the first pick?</h3>
      <dl className="team-briefing__metrics">
        <div><dt>Our picks / first deaths</dt><dd>{ourPicks.length} / {theirPicks.length}</dd></div>
        <div><dt>Won after our first pick</dt><dd>{record(ourPicks, true)}</dd></div>
        <div><dt>Won after our first death</dt><dd>{record(theirPicks, true)}</dd></div>
        <div><dt>Got both first and next pick</dt><dd>{followUps.length ? `${followUps.filter((round) => round.followUp?.side === 'own').length} / ${followUps.length}` : '—'}</dd></div>
      </dl>
      <p className="team-briefing__limit">{cohort.length - ourPicks.length - theirPicks.length} rounds without a decoded opener · {cohort.filter((round) => round.won == null).length} without a known result. Win rates use known outcomes. Next-pick rate only uses our opening-pick rounds with a decoded follow-up.</p>
      {priority?.opening && <div className="team-briefing__cue">
        <strong>{missedPick ? 'First pick, lost round' : recovered ? 'First death, recovered round' : 'Review the first fight'} · Round {priority.number}</strong>
        <p>{priority.opening.killer} eliminated {priority.opening.victim}. {missedPick
          ? 'Check whether your team regrouped after gaining the advantage.' : recovered
            ? 'Check how your team backed up the next contact after losing a player.' : 'Check who was positioned to follow up.'}</p>
        <div className="team-briefing__controls">
          <button type="button" className="btn btn--primary" onClick={() => onJump(priority.number, priority.opening!.event_index)}>Review opener</button>
          {priority.followUp && <button type="button" className="btn btn--ghost" onClick={() => onJump(priority.number, priority.followUp!.event_index)}>Review next elimination</button>}
        </div>
      </div>}
    </section>

    <section hidden={analysis !== 'trades'} className="team-briefing__section" aria-labelledby="team-trade-title">
      <h3 id="team-trade-title">2. Who was there to trade?</h3>
      {ourStats.length ? <>
        <div className="team-briefing__metrics">
          <TradeMetrics label="Your team" stats={ourStats} />
          <TradeMetrics label="Opponents" stats={theirStats} />
          <div><span>Same-floor spacing measured</span><strong>{deathRounds.filter(({ death }) => typeof death.isolated === 'boolean').length} / {deathRounds.length}</strong></div>
        </div>
        <p className="team-briefing__limit">Native team stats cover {ourStats.length} of {cohort.length} rounds for your team. A trade means a teammate eliminated the killer within 5 seconds. Nearest living same-floor teammate measures spacing; it does not establish sightline or tradeability.</p>
        {tradePriority && <div className="team-briefing__cue">
          <strong>{tradePriority.trade?.avenger ? 'Review a recorded trade' : tradePriority.trade ? 'Review an unanswered death' : 'Check teammate spacing'} · Round {tradePriority.number}</strong>
          <p>{tradePriority.death.victim} died to {tradePriority.death.killer}{tradePriority.death.clock ? ` at ${tradePriority.death.clock}` : ''}.{' '}
            {tradePriority.trade?.avenger ? `${tradePriority.trade.avenger} answered the kill. ` : ''}
            {tradePriority.death.nearestSameFloorDistance != null
              ? `Nearest sampled teammate on the same floor: ${tradePriority.death.nearestSameFloorTeammate ?? 'unknown player'} (${tradePriority.death.nearestSameFloorDistance.toFixed(1)} m).`
              : `Same-floor spacing unavailable${tradePriority.death.unknownReason ? `: ${tradePriority.death.unknownReason}` : ''}.`}</p>
          <button type="button" className="btn btn--primary" onClick={() => onDeath(tradePriority.number, tradePriority.death)}>Review death on native map</button>
        </div>}
      </> : <p>{cohort.length === 0 ? 'No rounds match the analysis scope.' : coachingStatus}</p>}
    </section>

    <section hidden={analysis !== 'compare'} className="team-briefing__section" aria-labelledby="team-compare-title">
      <h3 id="team-compare-title">3. Compare rounds and opponent picks</h3>
      <div className="team-briefing__metrics">
        <div><span>Your team · round wins</span><strong>{record(cohort, true)}</strong></div>
        <div><span>Opponents · round wins</span><strong>{record(cohort, false)}</strong></div>
      </div>
      <div className="team-briefing__controls">
        <label>First pick <select value={situation} onChange={(event) => setSituation(event.target.value)}>
          <option value="all">Any opener</option><option value="own">Your team</option><option value="enemy">Opponents</option>
        </select></label>
        <label>Opponent operator <select value={opponentOperator} onChange={(event) => setOpponentOperator(event.target.value)}>
          <option value="">Any operator</option>{opponents.map(([name, count]) => <option value={name} key={name}>{name} · {count} rounds</option>)}
          {opponentOperator && !counts.has(opponentOperator) && <option value={opponentOperator}>{opponentOperator} · 0 rounds</option>}
        </select></label>
      </div>
      {visible.length === 0 ? <p>No rounds match these filters.</p> : <>
        <div role="group" aria-label="Compare round evidence" className="team-briefing__controls">
          {visible.map((round) => <button type="button" key={round.number}
            className="btn btn--ghost" aria-pressed={focusedRound?.number === round.number} onClick={() => onSelectRound(round.number)}>
            R{round.number} · {round.won === true ? 'Won' : round.won === false ? 'Lost' : 'Result unknown'}
          </button>)}
        </div>
        {focusedRound && <RoundComparison round={focusedRound} native={coachingByRound.get(focusedRound.number)} onJump={onJump} />}
      </>}
      <details>
        <summary>More filters · stack and opener participants</summary>
        <p>All checked teammates must appear on your team in a round. The opener participant filter only changes the comparison list.</p>
        <label>Opener involved <select value={member} onChange={(event) => setMember(event.target.value)}>
          <option value="">Any player</option>{members.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        <div className="team-briefing__controls">{members.map((name) => <label key={name}>
          <input type="checkbox" checked={stack.includes(name)} onChange={(event) => {
            const checked = event.target.checked;
            setStack((previous) => checked ? [...previous, name] : previous.filter((item) => item !== name));
          }} />{name}
        </label>)}</div>
      </details>
    </section>
  </section>;
}

function TradeMetrics({ label, stats }: { label: string; stats: CoachingRound['teamStats'] }) {
  const complete = stats.filter((entry) => entry.tradedDeaths != null && entry.eligibleDeaths != null);
  const eligible = complete.reduce((sum, entry) => sum + (entry.eligibleDeaths ?? 0), 0);
  const traded = complete.reduce((sum, entry) => sum + (entry.tradedDeaths ?? 0), 0);
  return <div><span>{label} · deaths traded / eligible</span><strong>{eligible ? `${traded} / ${eligible}` : '—'}</strong>
    {stats.length !== complete.length && <small>{complete.length} of {stats.length} rounds report eligibility</small>}</div>;
}

function RoundComparison({ round, native, onJump }: { round: TeamReviewRound; native: CoachingRound | undefined; onJump: OpenEvidence }) {
  const own = native && actualTeam(round, native, 'own');
  const enemy = native && actualTeam(round, native, 'enemy');
  return <article className="team-briefing__round">
    <h4>Round {round.number} · {round.site || 'Unknown site'}</h4>
    <p>{round.opening ? `${round.opening.clock ?? 'Unknown clock'} · ${round.opening.killer} eliminated ${round.opening.victim}` : 'No decoded first pick'}</p>
    <div className="team-briefing__controls">
      <button type="button" className="btn btn--ghost" onClick={() => onJump(round.number, round.opening?.event_index)}>{round.opening ? 'Replay opener' : 'Open round replay'}</button>
      {round.followUp && <button type="button" className="btn btn--ghost" onClick={() => onJump(round.number, round.followUp?.event_index)}>Replay next elimination</button>}
    </div>
    {native && (own || enemy) && <div className="team-briefing__metrics team-briefing__metrics--round">
      <TradeMetrics label="Your team" stats={own ? [own] : []} />
      <TradeMetrics label="Opponents" stats={enemy ? [enemy] : []} />
    </div>}
    <details key={round.number}>
      <summary>Compare lineups and follow-up</summary>
      {round.followUp && <p>Next elimination: {round.followUp.killer} → {round.followUp.victim} · {round.followUp.clock ?? 'Unknown clock'}</p>}
      <div className="team-briefing__lineups">{([
        ['own', `Your team (${round.side || 'unknown side'})`], ['enemy', `Opponents (${round.enemySide ?? 'unknown side'})`],
      ] as const).map(([perspective, label]) => <div key={perspective}>
        <strong>{label}</strong>
        <ul>{names(round, perspective).map((member) => <li key={member.name} className="operator-lockup">
          <OperatorIcon operator={member.operator} size={24} />{member.name} · {member.operator}
        </li>)}</ul>
      </div>)}</div>
    </details>
  </article>;
}
