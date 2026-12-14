import { useState } from 'react';
import type { CoachingFinding, CoachingStoryItem, RoundLabData, SpatialRoundData } from '../types';
import { findingFromStory } from '../lib/storyFinding';
import { attackSpawnGroups } from '../lib/spawnGroups';
import './RoundLab.css';
import { OperatorIcon } from './OperatorIcon';
import { CoachingPanel } from './CoachingPanel';

export function RoundLab({ data, selected, onJump, onFocus, spatial, time, story, onJumpFinding }: {
  data: RoundLabData; selected: string | null; onJump: (index: number) => void; onFocus: (name: string) => void;
  spatial?: SpatialRoundData | null; time?: number | null;
  story?: CoachingStoryItem[] | null; onJumpFinding?: (finding: CoachingFinding) => void;
}) {
  const [subject, setSubject] = useState('');
  const [all, setAll] = useState(false);
  const player = data.players.find(p => p.name === (subject || selected));
  const highlights = new Set<number>();
  for (const tag of ['Last opponent eliminated', 'Disable recorded', 'Plant recorded', 'First pick', 'Numbers evened']) {
    if (highlights.size === 3) break;
    const moment = data.moments.find(m => m.tags.includes(tag));
    if (moment) highlights.add(moment.index);
  }
  const points = all ? data.moments : data.moments.filter(m => highlights.has(m.index));
  const sides = data.teams.map((team, i) => team.side ?? `Team ${i + 1}`);
  const score = (values: number[]) => values.map((value, i) => `${sides[i]} ${value}`).join(' · ');
  const spawns = attackSpawnGroups(data);
  const focus = (name: string) => { setSubject(name); onFocus(name); };
  return <section className="panel round-lab" aria-label="Full round analysis">
    <p className="eyebrow">Round story</p><h2>Turning points</h2>
    {highlights.size > 0 && <p>{data.moments.filter(m => highlights.has(m.index)).map(m => `${m.tags[0]}${m.clock ? ` at ${m.clock}` : ''}`).join(' · ')}</p>}
    <ol className="round-lab__moments">{points.map(moment => <li key={moment.index}>
      <button type="button" className="round-lab__moment" onClick={() => onJump(moment.index)}>
        <span className="round-lab__clock">{moment.clock ?? 'No clock'}</span>
        <span><strong>{moment.tags[0] ?? 'Elimination'}</strong>
          <small>{moment.tags.some(tag => tag === 'Plant recorded' || tag === 'Disable recorded') ? 'Objective actor not verified' : moment.actor && moment.victim ? `${moment.actor} eliminated ${moment.victim}` : moment.victim ? `${moment.victim} was eliminated` : 'Open event evidence'}</small>
          {moment.tags.length > 1 && <small>{moment.tags.slice(1).join(' · ')}</small>}</span>
        <span><small>After this event</small><strong>{score(moment.after)}</strong>
          <small>Before: {score(moment.before)}</small></span>
      </button>
    </li>)}</ol>
    {!points.length && <p>No tagged turning points in the decoded feed.</p>}
    {story?.length ? <section className="round-lab__story" aria-labelledby="round-lab-story-title">
      <h3 id="round-lab-story-title">Spatial turning points</h3>
      <p className="round-lab__legend">Ranked from supported positions and measured spread changes; the full feed stays above.</p>
      <ol className="round-lab__moments">{story.map((item, index) => <li key={`${item.category}:${item.t}:${index}`}>
        {onJumpFinding ? <button type="button" className="round-lab__moment" onClick={() => onJumpFinding(findingFromStory(item, item.jump?.round ?? 1))}>
          <span className="round-lab__clock">{item.clock ?? 'No clock'}</span>
          <span><strong>{item.kind === 'spacing' ? 'Spacing change' : item.category.replace(/_/g, ' ')}</strong>
            <small>{item.title}</small></span>
          <span><small>{item.players.length ? item.players.join(', ') : 'Team-level observation'}</small>
            <small>Impact {item.impact}</small></span>
        </button> : <span>{item.title}</span>}
      </li>)}</ol>
    </section> : null}
    {data.moments.length > 0 && <button type="button" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? 'Show only key moments' : `Show all ${data.moments.length} recorded events`}</button>}
    <section className="round-lab__spawns" aria-labelledby="round-lab-spawns-title">
      <h3 id="round-lab-spawns-title">Attacker spawn groups</h3>
      {spawns.state === 'not_in_data' ? <p className="round-lab__legend">This decoded round carries no spawn labels.</p>
        : spawns.state === 'side_unknown' ? <p className="round-lab__legend">Attacking side unknown, so spawns are not grouped.</p>
        : <>
          <p className="round-lab__legend">Spawn names recorded in the replay. They are not map positions or routes.</p>
          <ul>{spawns.groups.map(group => <li key={group.label ?? ''}>
            <h4>{group.label ?? 'Spawn unknown'}</h4>
            {group.players.map(name => <button type="button" key={name} aria-pressed={name === player?.name} onClick={() => focus(name)}>
              <span className="operator-lockup"><OperatorIcon operator={data.players.find(p => p.name === name)?.operator} size={20} />{name}</span>
            </button>)}
          </li>)}</ul>
        </>}
    </section>
    <details className="round-lab__support"><summary>Player counts by event</summary>
    <svg viewBox={`0 0 ${Math.max(2, data.moments.length + 1) * 36} 83`} role="img"
      aria-label="Player count by recorded event. Horizontal spacing is feed order, not time; untimed events are included in feed order." className="round-lab__counts">
      {[0, 1, 2, 3, 4, 5].filter(n => n <= Math.max(1, ...data.teams.map(team => team.players.length))).map(n => {
        const y = 65 - n * 52 / Math.max(1, ...data.teams.map(team => team.players.length));
        return <g key={n}><text x={4} y={y + 3} fontSize={12} fill="currentColor">{n}</text>
          <line x1={16} x2={Math.max(2, data.moments.length + 1) * 36 - 5} y1={y} y2={y} stroke="currentColor" opacity={0.14} /></g>;
      })}
      {data.teams.map((team, index) => {
        const values = [team.players.length, ...data.moments.map(moment => moment.after[index])];
        const max = Math.max(1, ...data.teams.map(side => side.players.length));
        const points = values.map((value, i) => [18 + i * 36, 65 - value * 52 / max]);
        return <path key={index} fill="none" className={index ? 'round-lab__line--secondary' : 'round-lab__line--primary'} strokeWidth="3"
          d={points.map(([x, y], i) => i === 0 ? `M ${x} ${y}` : `H ${x} V ${y}`).join(' ')} />;
      })}
    </svg>
    <p className="round-lab__legend">{data.teams.map((team, i) => <span key={i} className={i ? 'round-lab__legend--secondary' : 'round-lab__legend--primary'}>
      {team.side ?? `Team ${i + 1}`}</span>)}<span>Vertical: players remaining · horizontal: recorded event order</span></p>
    </details>
    <details className="round-lab__support"><summary>Round roster · choose a player</summary>
    <div className="round-lab__teams">{data.teams.map((team, i) => <section key={i}>
      <h3>{team.side ?? `Team ${i + 1}`} · {team.won === null ? 'Result unknown' : team.won ? 'Won' : 'Lost'}</h3>
      {team.players.map(name => {
        const entry = data.players.find(p => p.name === name);
        return <button type="button" key={name} aria-pressed={name === player?.name} onClick={() => focus(name)}>
          <span className="operator-lockup"><OperatorIcon operator={entry?.operator} size={25} />{name}</span>
          <span>{entry?.operator} · {entry?.kills ?? 0}K / {entry?.deaths ?? 0}D</span>
        </button>;
      })}
    </section>)}</div>
    </details>
    {player && <div className="round-lab__feedback"><h3 className="operator-lockup"><OperatorIcon operator={player.operator} />Player feedback · {player.name}</h3>
      {!player.insights.length && <p>No personal elimination evidence. Use POV footage to review their contribution.</p>}
      {player.insights.map(insight => <article key={`${insight.event_index}:${insight.code}`}>
        <button type="button" onClick={() => onJump(insight.event_index)}>{insight.clock ?? '—'} · {insight.label}</button>
        <p>{insight.fact} {insight.review_question}</p>
      </article>)}
    </div>}
    <CoachingPanel data={data} subject={player?.name} spatial={spatial} time={time} onJump={onJump} />
  </section>;
}
