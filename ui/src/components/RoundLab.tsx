import { useState } from 'react';
import type { RoundLabData, SpatialRoundData } from '../types';
import './RoundLab.css';
import { OperatorIcon } from './OperatorIcon';
import { CoachingPanel } from './CoachingPanel';

export function RoundLab({ data, selected, onJump, onFocus, spatial, time }: {
  data: RoundLabData; selected: string | null; onJump: (index: number) => void; onFocus: (name: string) => void;
  spatial?: SpatialRoundData | null; time?: number | null;
}) {
  const [subject, setSubject] = useState('');
  const [all, setAll] = useState(false);
  const player = data.players.find(p => p.name === (subject || selected));
  const points = all ? data.moments : data.moments.filter(m => m.tags.length);
  return <section className="panel round-lab" aria-label="Full round analysis">
    <p className="eyebrow">Round review</p><h2>Turning points &amp; player feedback</h2>
    <p>Player counts follow the recorded feed, in {data.teams.map((team, i) => team.side ?? `Team ${i + 1}`).join(' vs ')} order. Objective attribution is unavailable.</p>
    <svg viewBox={`0 0 ${Math.max(2, data.moments.length + 1) * 36} 83`} role="img"
      aria-label="Player count by recorded event. Horizontal spacing is event order, not time." className="round-lab__counts">
      {data.teams.map((team, index) => {
        const values = [team.players.length, ...data.moments.map(moment => moment.after[index])];
        const max = Math.max(1, ...data.teams.map(side => side.players.length));
        const points = values.map((value, i) => [18 + i * 36, 65 - value * 52 / max]);
        return <path key={index} fill="none" stroke={index === 0 ? '#ffc078' : '#7cdbf3'} strokeWidth="3"
          d={points.map(([x, y], i) => i === 0 ? `M ${x} ${y}` : `H ${x} V ${y}`).join(' ')} />;
      })}
    </svg>
    <p className="round-lab__legend">{data.teams.map((team, i) => <span key={i} style={{ color: i ? '#7cdbf3' : '#ffc078' }}>
      {team.side ?? `Team ${i + 1}`}</span>)}<span>Recorded event order →</span></p>
    <div className="round-lab__teams">{data.teams.map((team, i) => <section key={i}>
      <h3>{team.side ?? `Team ${i + 1}`} · {team.won === null ? 'Result unknown' : team.won ? 'Won' : 'Lost'}</h3>
      {team.players.map(name => {
        const entry = data.players.find(p => p.name === name);
        return <button type="button" key={name} aria-pressed={name === player?.name} onClick={() => { setSubject(name); onFocus(name); }}>
          <span className="operator-lockup"><OperatorIcon operator={entry?.operator} size={25} />{name}</span>
          <span>{entry?.operator} · {entry?.kills ?? 0}K / {entry?.deaths ?? 0}D</span>
        </button>;
      })}
    </section>)}</div>
    <CoachingPanel data={data} subject={player?.name} spatial={spatial} time={time} onJump={onJump} />
    <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Show every recorded elimination</label>
    <ol className="round-lab__moments">{points.map(moment => <li key={moment.index}>
      <button type="button" onClick={() => onJump(moment.index)}>
        <strong>{moment.clock ?? '—'}</strong> {moment.tags.join(' · ') || 'Elimination'}
        {moment.actor && moment.victim ? ` · ${moment.actor} → ${moment.victim}` : moment.victim ? ` · ${moment.victim}` : ''}
        <span>{moment.before.join('v')} → {moment.after.join('v')}</span>
      </button>
    </li>)}</ol>
    {!points.length && <p>No matching turning points in the decoded feed.</p>}
    {player && <div className="round-lab__feedback"><h3 className="operator-lockup"><OperatorIcon operator={player.operator} />{player.name} · {player.operator}</h3>
      {!player.insights.length && <p>No personal elimination evidence. Use POV footage to review their contribution.</p>}
      {player.insights.map(insight => <article key={`${insight.event_index}:${insight.code}`}>
        <button type="button" onClick={() => onJump(insight.event_index)}>{insight.clock ?? '—'} · {insight.label}</button>
        <p>{insight.fact} {insight.review_question}</p>
      </article>)}
    </div>}
  </section>;
}
