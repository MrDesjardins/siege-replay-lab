import { useMemo, useState } from 'react';
import type { CoachingResponse, CoachingRound } from '../types';
import './NativeTeamComparison.css';

function teamSide(round: CoachingRound | undefined, team: number): string | null {
  return round?.teamStats.find((entry) => entry.team === team)?.side ?? null;
}

function teamName(round: CoachingRound | undefined, team: number): string {
  const side = teamSide(round, team);
  return `Roster ${team + 1}${side ? ` · ${side}` : ''}`;
}

function averageSpread(round: CoachingRound, team: number): { value: number | null; samples: number } {
  const start = 45;
  const end = round.plantT ?? round.durationSeconds ?? 225;
  const values = round.spacing
    .filter((sample) => sample.t >= start && sample.t <= end
      && sample.teams.every((entry) => entry.count >= 4))
    .map((sample) => sample.teams.find((entry) => entry.team === team)?.spread)
    .filter((value): value is number => typeof value === 'number');
  if (values.length === 0) return { value: null, samples: 0 };
  return {
    value: values.reduce((sum, value) => sum + value, 0) / values.length,
    samples: values.length,
  };
}

function TeamCard({
  coaching, team, side, site, onSelectRound,
}: {
  coaching: CoachingResponse;
  team: number;
  side: string;
  site: string;
  onSelectRound: (number: number) => void;
}) {
  const rounds = coaching.rounds.filter(
    (round) => teamSide(round, team) === side && (site === '' || round.site === site),
  );
  const stats = rounds.map((round) => round.teamStats.find((entry) => entry.team === team)).filter(Boolean);
  if (rounds.length === 0) {
    return (
      <article className="native-team-card">
        <h3>{teamName(undefined, team)}</h3>
        <p className="native-team-card__empty">No comparable rounds</p>
      </article>
    );
  }
  const known = stats.filter((entry) => entry!.won !== null);
  const wins = known.filter((entry) => entry!.won).length;
  const openingKills = stats.reduce((sum, entry) => sum + (entry?.openingKills ?? 0), 0);
  const openingRounds = stats.filter((entry) => (entry?.openingKills ?? 0) > 0);
  const openingWins = openingRounds.filter((entry) => entry?.won === true).length;
  const tradeKills = stats.reduce((sum, entry) => sum + (entry?.tradeKills ?? 0), 0);
  const untraded = stats.reduce((sum, entry) => sum + (entry?.untradedDeaths ?? 0), 0);
  const tradedDeaths = stats.reduce((sum, entry) => sum + (entry?.tradedDeaths ?? 0), 0);
  const eligibleDeaths = stats.reduce((sum, entry) => sum + (entry?.eligibleDeaths ?? entry?.deaths ?? 0), 0);
  const advantages = stats.filter((entry) => entry?.manAdvantage);
  const converted = advantages.filter((entry) => entry?.convertedAdvantage).length;
  const spreads = rounds.map((round) => averageSpread(round, team));
  const spreadValues = spreads.map((entry) => entry.value).filter((value): value is number => value !== null);
  const avgSpread = spreadValues.length
    ? spreadValues.reduce((sum, value) => sum + value, 0) / spreadValues.length
    : null;
  const spreadSamples = spreads.reduce((sum, entry) => sum + entry.samples, 0);
  const roles = rounds.flatMap((round) => round.operatorGaps.find((item) => item.team === team)?.roles ?? []);
  const roleMap = new Map<string, { covered: boolean; picks: Set<string> }>();
  for (const role of roles) {
    const entry = roleMap.get(role.role) ?? { covered: false, picks: new Set<string>() };
    entry.covered = entry.covered || role.covered;
    for (const pick of role.picks ?? []) entry.picks.add(pick.operator ?? pick.name);
    roleMap.set(role.role, entry);
  }
  const roleRows = [...roleMap.entries()];
  const uncovered = roleRows.filter(([, value]) => !value.covered).length;
  const lineups = new Map<string, number>();
  for (const round of rounds) {
    const lineup = round.operatorGaps.find((item) => item.team === team)?.lineup ?? [];
    const key = lineup.map((player) => `${player.operator ?? 'unknown'} (${player.name})`).join(', ');
    if (key) lineups.set(key, (lineups.get(key) ?? 0) + 1);
  }
  const picks = new Map<string, number>();
  for (const round of rounds) {
    for (const player of round.operatorGaps.find((item) => item.team === team)?.lineup ?? []) {
      const key = player.operator ?? 'unknown';
      picks.set(key, (picks.get(key) ?? 0) + 1);
    }
  }
  const pickRows = [...picks.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return (
    <article className="native-team-card">
      <header>
        <h3>{teamName(rounds[0], team)}</h3>
        <span>{rounds.length} round{rounds.length === 1 ? '' : 's'}</span>
      </header>
      <dl className="native-team-card__metrics">
        <div><dt>Record</dt><dd>{wins} / {known.length} known</dd></div>
        <div><dt>Opening kills</dt><dd>{openingKills} / {rounds.length}</dd></div>
        <div><dt>Opening conversion</dt><dd>{openingRounds.length ? `${openingWins} / ${openingRounds.length}` : 'No opening picks'}</dd></div>
        <div><dt>Traded deaths / eligible</dt><dd>{tradedDeaths} / {eligibleDeaths}</dd></div>
        <div><dt>Trade kills / untraded</dt><dd>{tradeKills} / {untraded}</dd></div>
        <div><dt>Man advantage converted</dt><dd>{advantages.length ? `${converted} / ${advantages.length}` : 'No advantage'}</dd></div>
        <div><dt>Mean spacing (action, ≥4 tracked per team)</dt><dd>{avgSpread === null ? 'No comparable samples' : `${avgSpread.toFixed(1)} m · ${spreadSamples} samples`}</dd></div>
        <div><dt>Role gaps</dt><dd>{roleRows.length ? `${uncovered} / ${roleRows.length} uncovered` : 'Unavailable'}</dd></div>
      </dl>
      <div className="native-team-card__lineup-block">
        <strong>Lineups</strong>
        <ul>
          {[...lineups.entries()].map(([label, count]) => (
            <li key={label}>{label} <span>×{count}</span></li>
          ))}
        </ul>
      </div>
      <div className="native-team-card__lineup-block">
        <strong>Picks</strong>
        <ul>
          {pickRows.map(([operator, count]) => (
            <li key={operator}>{operator} <span>{count} / {rounds.length}</span></li>
          ))}
        </ul>
      </div>
      <div className="native-team-card__lineup-block">
        <strong>Named role coverage</strong>
        <ul>
          {roleRows.map(([role, value]) => (
            <li key={role} className={value.covered ? '' : 'is-gap'}>
              {role}: {value.covered
                ? [...value.picks].join(', ') || 'listed pick'
                : 'No listed pick'}
            </li>
          ))}
        </ul>
      </div>
      <div className="native-team-card__rounds">
        {rounds.map((round) => (
          <button key={round.number} type="button" onClick={() => onSelectRound(round.number)}>
            R{round.number} · {round.winner === team ? 'W' : round.winner === null ? '—' : 'L'}
          </button>
        ))}
      </div>
    </article>
  );
}

export function NativeTeamComparison({
  coaching, onSelectRound,
}: {
  coaching: CoachingResponse;
  onSelectRound: (number: number) => void;
}) {
  const sites = useMemo(
    () => [...new Set(coaching.rounds.map((round) => round.site).filter((value): value is string => Boolean(value)))].sort(),
    [coaching.rounds],
  );
  const [site, setSite] = useState(sites[0] ?? '');
  const [side, setSide] = useState<'Attack' | 'Defense'>('Attack');
  return (
    <details className="native-team-comparison">
      <summary>Advanced comparison · same site and side, spacing and roles</summary>
      <p>
        Both teams on the same site and side, using the native team stats, spacing and role
        coverage. Counts show their denominator; unavailable measurements stay unavailable.
      </p>
      <div className="native-team-comparison__controls">
        <label>Site
          <select value={site} onChange={(event) => setSite(event.target.value)}>
            {!sites.length && <option value="">No reported sites</option>}
            {sites.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label>Side
          <select value={side} onChange={(event) => setSide(event.target.value === 'Defense' ? 'Defense' : 'Attack')}>
            <option value="Attack">Attack</option>
            <option value="Defense">Defense</option>
          </select>
        </label>
      </div>
      <div className="native-team-comparison__grid">
        <TeamCard coaching={coaching} team={0} side={side} site={site} onSelectRound={onSelectRound} />
        <TeamCard coaching={coaching} team={1} side={side} site={site} onSelectRound={onSelectRound} />
      </div>
    </details>
  );
}
