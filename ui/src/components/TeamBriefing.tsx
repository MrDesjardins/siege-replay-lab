import { useState } from 'react';
import type { TeamReview, TeamReviewRound } from '../types';
import './TeamBriefing.css';

type Situation = 'all' | 'own' | 'enemy';

function getRecord(rounds: TeamReviewRound[], team: 'own' | 'enemy') {
  const known = rounds.filter(round => round.won !== null);
  const wins = known.filter(round => round.won === (team === 'own')).length;
  return known.length ? `${wins} / ${known.length}` : '—';
}

export function TeamBriefing({ review, onJump }: {
  review: TeamReview;
  onJump: (roundIndex: number, eventIndex: number | undefined) => void;
}) {
  const [side, setSide] = useState('');
  const [site, setSite] = useState('');
  const [situation, setSituation] = useState<Situation>('all');
  const [perspective, setPerspective] = useState<'own' | 'enemy'>('own');
  const [member, setMember] = useState('');
  const [stack, setStack] = useState<string[]>([]);
  const [opponentOperator, setOpponentOperator] = useState('');
  if (review.schema !== 'siege-team-review/1') return null;
  const sides = [...new Set(review.rounds.map(round => round.side))].sort();
  const sites = [...new Set(review.rounds.map(round => round.site).filter((value): value is string => !!value))].sort();
  const members = [...new Set(review.rounds.flatMap(round => round.ownRoster.map(player => player.name)))].sort();
  const cohort = review.rounds.filter(round => (!side || round.side === side) && (!site || round.site === site) &&
    stack.every(name => round.ownRoster.some(player => player.name === name)));
  const own = cohort.filter(round => round.openingSide === 'own');
  const enemy = cohort.filter(round => round.openingSide === 'enemy');
  const afterPick = perspective === 'own' ? own : enemy;
  const afterLoss = perspective === 'own' ? enemy : own;
  const visible = cohort.filter(round => (situation === 'all' || round.openingSide === situation) &&
    (!member || round.opening?.killer === member || round.opening?.victim === member) &&
    (!opponentOperator || round.enemyRoster.some(player => player.operator === opponentOperator)));
  const counts = new Map<string, number>();
  for (const round of cohort) {
    for (const operator of new Set(round.enemyRoster.map(player => player.operator))) {
      counts.set(operator, (counts.get(operator) ?? 0) + 1);
    }
  }
  const opponents = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  const leaked = own.filter(round => round.won === false);
  const recovered = enemy.filter(round => round.won === true);
  const pickCue = leaked[0] ?? recovered[0];
  const nextPick = afterPick.filter(round => round.followUp !== null);
  const doubled = nextPick.filter(round => round.followUp?.side === perspective).length;

  return <details className="team-briefing" open>
    <summary>Team &amp; opponent review</summary>
    <p>Compare what happened after first contact and inspect opponent lineups. “Your team” is the selected player’s roster for each round.</p>
    <div className="team-briefing__controls">
      <label>Our side <select value={side} onChange={e => setSide(e.target.value)}>
        <option value="">All sides</option>{sides.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Site <select value={site} onChange={e => setSite(e.target.value)}>
        <option value="">All sites</option>{sites.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Measure <select value={perspective} onChange={e => setPerspective(e.target.value === 'enemy' ? 'enemy' : 'own')}>
        <option value="own">Your team</option><option value="enemy">Opponents</option>
      </select></label>
    </div>
    <details>
      <summary>{stack.length ? `Stack filter · ${stack.length} required roster members` : 'Filter to rounds with your stack'}</summary>
      <p>Select the players who were in your group. A round counts only if every selected player appears on the selected player’s team.</p>
      <div className="team-briefing__controls">{members.map(name => <label key={name}>
        <input type="checkbox" checked={stack.includes(name)} onChange={event => {
          const checked = event.target.checked;
          setStack(previous => checked ? [...previous, name] : previous.filter(member => member !== name));
        }} />{name}
      </label>)}</div>
      {stack.length > 0 && <button type="button" onClick={() => setStack([])}>Clear stack filter</button>}
    </details>
    <dl className="team-briefing__metrics">
      <div><dt>Rounds won</dt><dd>{getRecord(cohort, perspective)}</dd></div>
      <div><dt>Won after first pick</dt><dd>{getRecord(afterPick, perspective)}</dd></div>
      <div><dt>Won after first death</dt><dd>{getRecord(afterLoss, perspective)}</dd></div>
      <div><dt>Got the next pick after opening</dt><dd>{nextPick.length ? `${doubled} / ${nextPick.length}` : '—'}</dd></div>
    </dl>
    <p>{cohort.length} rounds in view · {cohort.length - own.length - enemy.length} without a decoded first pick · {cohort.filter(round => round.won === null).length} unknown outcomes. Rates use known results only.</p>
    <p>Next-pick rate uses opening-pick rounds with a decoded follow-up. It measures event order, not trades.</p>
    {pickCue && <div className="team-briefing__cue">
      <strong>{leaked.length ? 'Review how the team used a first pick' : 'Review how the team recovered from first death'}</strong>
      <p>Check whether the next contact was covered and whether the team played the objective or took another isolated fight. Use POV to verify either hypothesis.</p>
      <button type="button" onClick={() => onJump(pickCue.roundIndex, pickCue.opening?.event_index)}>Review round {pickCue.number} opener</button>
    </div>}
    {opponents.length > 0 && <details>
      <summary>Opponent picks in this view</summary>
      <p>Rounds in which an opponent brought each operator; these counts do not show how they used them.</p>
      <ul className="team-briefing__operators">{opponents.map(([name, count]) => <li key={name}>
        <button type="button" aria-pressed={opponentOperator === name} onClick={() => setOpponentOperator(opponentOperator === name ? '' : name)}>
          {name} <strong>{count}/{cohort.length}</strong>
        </button>
      </li>)}</ul>
    </details>}
    {opponentOperator && <button type="button" onClick={() => setOpponentOperator('')}>Clear opponent pick: {opponentOperator}</button>}
    <label>Show rounds <select value={situation} onChange={e => setSituation(e.target.value as Situation)}>
      <option value="all">All in this view</option><option value="own">Our team got the first pick</option><option value="enemy">Opponents got the first pick</option>
    </select></label>
    <label>Opener involved <select value={member} onChange={e => setMember(e.target.value)}>
      <option value="">Any player</option>{members.map(name => <option key={name}>{name}</option>)}
    </select></label>
    {visible.length === 0 && <p>No rounds match these filters.</p>}
    <ul className="team-briefing__rounds">{visible.map(round => <li key={round.roundIndex}>
      <details><summary>R{round.number} · {round.site ?? 'Unknown site'} · {round.won === null ? 'Unknown result' : round.won ? 'Won' : 'Lost'}</summary>
        <p>{round.opening ? `${round.opening.clock ?? 'Unknown clock'} · ${round.opening.killer} eliminated ${round.opening.victim}` : 'No decoded first pick'}</p>
        <p>Opponents ({round.enemySide ?? 'unknown side'}): {round.enemyRoster.map(p => `${p.name} — ${p.operator}`).join(', ') || 'Unknown roster'}</p>
        <p>Your team: {round.ownRoster.map(p => `${p.name} — ${p.operator}`).join(', ')}</p>
        <button type="button" onClick={() => onJump(round.roundIndex, round.opening?.event_index)}>{round.opening ? 'Jump to opener' : 'Open round'}</button>
        {round.followUp && <p>Next enemy elimination: {round.followUp.killer} → {round.followUp.victim} · {round.followUp.clock ?? 'Unknown clock'} {' '}
          <button type="button" onClick={() => onJump(round.roundIndex, round.followUp?.event_index)}>Jump to follow-up</button>
        </p>}
      </details>
    </li>)}</ul>
  </details>;
}
