import { useMemo, useState } from 'react';
import type { RoundLabData, SpatialRoundData } from '../types';
import { countdownSeconds, operatorKey, positionAt, roleChecks } from '../lib/coaching';

export function CoachingPanel({ data, subject, spatial, time, onJump }: {
  data: RoundLabData; subject?: string; spatial?: SpatialRoundData | null; time?: number | null;
  onJump: (index: number) => void;
}) {
  const [checkpoint, setCheckpoint] = useState(45);
  const [teamIndex, setTeamIndex] = useState<number | null>(null);
  const activeTeam = teamIndex ?? Math.max(0, data.teams.findIndex(t => subject && t.players.includes(subject)));
  const team = data.teams[activeTeam];
  const siteRoles = team?.side === 'Attack' || team?.side === 'Defense' ? roleChecks[team.side] : [];
  const lineup = data.players.filter(p => team?.players.includes(p.name));
  const plant = data.moments.find(m => m.tags.includes('Plant recorded'));
  const opener = data.moments.find(m => m.tags.includes('First pick'));
  const openingClock = opener && (!plant || opener.index < plant.index) ? countdownSeconds(opener.clock) : null;
  const positions = useMemo(() => (spatial && time != null ? spatial.actors.flatMap(track => {
    const point = positionAt(track, time);
    return point ? [{ ...point, name: track.actor }] : [];
  }) : []), [spatial, time]);
  const point = positions.find(p => p.name === subject);
  const subjectTeam = data.teams.find(t => subject && t.players.includes(subject));
  const teammates = positions.filter(p => p.name !== subject && subjectTeam?.players.includes(p.name));
  const sameFloor = point ? teammates.filter(p => p.floor === point.floor) : [];
  return <section className="coaching-panel" aria-label="Coaching checklist">
    <h3>What to review</h3>
    <details open><summary>Execution tempo</summary>
      <label>Review checkpoint: <select value={checkpoint} onChange={e => setCheckpoint(Number(e.target.value))}>
        {[30, 45, 60, 90].map(t => <option key={t} value={t}>{t}s left</option>)}
      </select></label>
      <p>At {checkpoint}s left: did you have the route, denial clear, and cover to commit? If not, who was waiting on whom? Use this as a review target, not a pro benchmark.</p>
      {openingClock !== null && <p>First pre-plant elimination in the feed: <strong>{Math.abs(openingClock - checkpoint)}s {openingClock === checkpoint ? 'from' : openingClock > checkpoint ? 'before' : 'after'} your checkpoint</strong> on the displayed countdown. Contact may have started earlier.</p>}
      {opener && <button type="button" onClick={() => onJump(opener.index)}>First pick · {opener.clock ?? 'clock unknown'}</button>}{' '}
      {plant ? <button type="button" onClick={() => onJump(plant.index)}>Plant recorded · {plant.clock ?? 'clock unknown'}</button> : <span>No plant in decoded feed.</span>}
      <p>These are displayed event clocks. They don’t time entry, droning, breach, or the start of the execute. A late kill or missing plant alone does not mean you played too slowly.</p>
    </details>
    <details><summary>Operator pick coverage</summary>
      <label>Lineup <select value={activeTeam} onChange={e => setTeamIndex(Number(e.target.value))}>
        {data.teams.map((t, i) => <option key={i} value={i}>{t.side ?? `Team ${i + 1}`}</option>)}
      </select></label>
      <p>Selected signature gadgets only. No listed pick means check the plan; secondary gadgets, bans, and actual utility use aren’t verified.</p>
      <ul>{siteRoles.map(role => {
        const names = new Set(role.operators.map(operatorKey));
        const picks = lineup.filter(p => names.has(operatorKey(p.operator)));
        return <li key={role.name}><strong>{role.name}:</strong> {picks.length ? picks.map(p => `${p.operator} (${p.name})`).join(', ') : 'No listed pick'}
          <p>{role.question}</p></li>;
      })}</ul>
      {!siteRoles.length && <p>Team side is not identified.</p>}
    </details>
    <details><summary>Player &amp; team positions</summary>
      {!point ? <p>No supported sample for {subject ?? 'the selected player'} at the current playhead. Import calibrated tracks to review spacing; the event feed contains no verified positions.</p> : <>
        <p><strong>{subject}</strong> · floor {point.floor} · XY {point.x.toFixed(1)}, {point.y.toFixed(1)} · {point.interpolated ? 'Interpolated' : 'Observed'}</p>
        <p>{teammates.length} / {Math.max(0, (subjectTeam?.players.length ?? 1) - 1)} teammates represented at this moment; {sameFloor.length} on the same floor.</p>
        <ul>{teammates.map(p => <li key={p.name}>{p.name} · floor {p.floor} · XY {p.x.toFixed(1)}, {p.y.toFixed(1)}{p.interpolated ? ' · interpolated' : ''}</li>)}</ul>
        <p>Use the registered blueprint and POV to check who could cover the first fight. Same floor does not prove line of sight or a trade window.</p>
      </>}
    </details>
  </section>;
}
