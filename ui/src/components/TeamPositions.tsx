import { useMemo } from 'react';
import type { CoachingRound, NativePayload } from '../types';
import { clockLabel, deathTimes, isAlive, sampleAt } from '../lib/nativeTracks';

export function TeamPositions({ payload, round, player, time, onSeek }: {
  payload: NativePayload; round: CoachingRound; player: string; time: number;
  onSeek: (t: number, title: string, players: string[], floor?: string | null, eventId?: string | null) => void;
}) {
  const native = payload.rounds.find(entry => entry.number === round.number);
  const team = round.playerStats[player]?.team;
  const roster = useMemo(() => native?.players.filter(p => p.team === team).map(p => p.name) ?? [], [native, team]);
  const deaths = useMemo(() => native ? deathTimes(native) : new Map<string, number>(), [native]);
  const sample = useMemo(() => {
    const at = (t: number, names: string[]) => {
      const living = names.filter(name => isAlive(name, t, deaths));
      const positions = living.flatMap(name => {
        const point = sampleAt(native?.tracks[name], t, payload.bounds.floors);
        return point ? [{ ...point, name }] : [];
      });
      return { living, positions };
    };
    const attack = native?.players.filter(p => p.side === 'Attack').map(p => p.name) ?? [];
    let widest: { t: number; spread: number; names: string[] } | null = null;
    const verified = payload.validation.rounds?.find(entry => entry.round === round.number)?.pass === true;
    for (const tick of verified ? round.spacing : []) {
      if (tick.t < round.prepSeconds) continue;
      const { living, positions } = at(tick.t, roster);
      if (positions.length < 2 || positions.length !== living.length) continue;
      const n = positions.length;
      const x = positions.reduce((acc, p) => acc + p.x, 0) / n;
      const y = positions.reduce((acc, p) => acc + p.y, 0) / n;
      const spread = positions.reduce((acc, p) => acc + Math.hypot(p.x - x, p.y - y), 0) / n;
      if (!widest || widest.spread < spread) widest = { t: tick.t, spread, names: living };
    }
    return { at, attack, widest, verified };
  }, [native, payload.bounds.floors, payload.validation.rounds, round, roster, team, deaths]);
  if (!native || team == null || !roster.length) return <p>Team tracks are unavailable for this round.</p>;
  const { living, positions } = sample.at(time, roster);
  const subject = positions.find(p => p.name === player);
  const nearest = subject ? positions.filter(p => p.name !== player && p.floor != null && p.floor !== 'Outside' && p.floor === subject.floor)
    .map(p => ({ ...p, distance: Math.hypot(p.x - subject.x, p.y - subject.y) })).sort((a, b) => a.distance - b.distance)[0] : null;
  const floor = subject?.floor;
  const defending = native.players.some(p => p.team === team && p.side === 'Defense');
  const cells = defending && floor && floor !== 'Outside' ? payload.footprint.filter(cell => cell.floor === floor) : [];
  const occupied = new Set(positions.filter(p => p.floor === floor).map(p => `${Math.floor(p.x / 2)}:${Math.floor(p.y / 2)}`));
  const canAssessFootprint = sample.verified && cells.length > 0 && positions.length === living.length && positions.every(p => p.floor != null);
  const empty = canAssessFootprint ? cells.filter(cell => !occupied.has(`${cell.cx}:${cell.cy}`)) : [];
  const plant = round.plantT == null ? null : sample.at(round.plantT, sample.attack);
  const plantSource = native.events.find(e => e.type === 'plant' && e.t != null && round.plantT != null && Math.abs(e.t - round.plantT) < 0.02)?.timestampSource;
  const isolated = round.deaths.filter(death => death.victimTeam === team && death.isolated === true);
  const assessedDeaths = round.deaths.filter(death => death.victimTeam === team && death.isolated != null).length;
  return <>
    <p className="coach-note">{clockLabel(time, round.plantT)} · {positions.length}/{living.length} surviving team members tracked{!sample.verified ? ' · round validation incomplete' : ''}.</p>
    <ul className="coverage-cards positioning-cards">
      <li><strong>Nearest tracked teammate on your floor</strong><b>{nearest ? `${nearest.distance.toFixed(1)} m` : 'Unavailable'}</b>
        <small>{nearest ? `${nearest.name} · ${nearest.floor}` : subject ? 'No same-floor teammate tracked at this time.' : 'Your position is unavailable at this time.'}</small></li>
      <li><strong>Widest observed spread</strong><b>{sample.widest ? `${sample.widest.spread.toFixed(1)} m` : 'Unavailable'}</b>
        <small>{sample.widest ? `Mean distance from team centre · all ${sample.widest.names.length} surviving roster members tracked` : 'Needs at least two live players and complete team samples.'}</small>
        {sample.widest && <button type="button" className="link-btn" onClick={() => onSeek(sample.widest!.t, 'Widest observed spread', sample.widest!.names)}>Watch at {clockLabel(sample.widest.t, round.plantT)}</button>}</li>
      <li><strong>Deaths away from same-floor teammates</strong><b>{assessedDeaths ? isolated.length : 'Not assessed'}</b><small>{assessedDeaths} team deaths with assessed spacing</small>
        {isolated.slice(0, 3).map(death => <button key={death.eventId ?? death.victim} type="button" className="link-btn" onClick={() => onSeek(death.t, 'Death spacing', [death.victim, ...(death.nearestSameFloorTeammate ? [death.nearestSameFloorTeammate] : [])], death.victimFloor, death.eventId)}>{death.clock ?? clockLabel(death.t, round.plantT)} · {death.victim}{death.victimFloor ? ` · ${death.victimFloor}` : ''}{death.nearestSameFloorDistance != null ? ` · nearest on floor ${death.nearestSameFloorDistance.toFixed(1)} m` : ' · no same-floor teammate'}</button>)}</li>
      {defending && <li><strong>Defender prep footprint {floor && floor !== 'Outside' ? `· ${floor}` : ''}</strong><b>{canAssessFootprint ? `${empty.length}/${cells.length} cells empty` : 'Unavailable'}</b>
        {canAssessFootprint && <Footprint cells={cells} occupied={occupied} />}
        <small>Match-wide reference: 2 m cells visited by defenders during prep across all rounds. Empty means no tracked teammate stood there at this moment.</small></li>}
      <li><strong>{defending ? 'Opponent plant context' : 'Defuser support'}</strong><b>Carrier unknown</b><small>{plant ? `${plant.positions.length}/${plant.living.length} surviving attackers tracked at the plant time. The carrier and handoff cannot be verified.` : 'No timed plant for an attacker spacing check.'}</small>
        {plant && <small>{plantSource === 'clock_reset' ? 'Timing inferred from the round clock reset' : plantSource === 'feed_clock' ? 'Timing estimated from the feed clock' : 'Plant time source unavailable'}</small>}
        {plant && plant.positions.length >= 2 && round.plantT != null && <button type="button" className="link-btn" onClick={() => onSeek(round.plantT!, 'Attackers at plant', plant.positions.map(p => p.name))}>Inspect attacker positions at plant</button>}</li>
    </ul>
    <p className="coach-note">Proximity and occupancy help choose a moment to review. They do not establish line of sight, room control, or whether a teammate could take over the defuser.</p>
  </>;
}

function Footprint({ cells, occupied }: { cells: NativePayload['footprint']; occupied: Set<string> }) {
  const x = Math.min(...cells.map(c => c.cx));
  const y = Math.min(...cells.map(c => c.cy));
  const width = Math.max(...cells.map(c => c.cx)) - x + 1;
  const height = Math.max(...cells.map(c => c.cy)) - y + 1;
  return <figure className="positioning-footprint">
    <svg viewBox={`-1 -1 ${width + 2} ${height + 2}`} role="img" aria-label="Preparation footprint: highlighted cells contain a tracked teammate at this moment">
      {cells.map(c => <rect key={`${c.cx}:${c.cy}`} x={c.cx - x} y={c.cy - y} width={0.86} height={0.86}
        className={occupied.has(`${c.cx}:${c.cy}`) ? 'is-occupied' : undefined} />)}
    </svg>
    <figcaption>Highlighted = teammate present</figcaption>
  </figure>;
}
