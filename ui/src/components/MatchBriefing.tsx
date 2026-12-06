import type { BriefingAggregate, BriefingMoment, BriefingRate, MatchBriefingStats } from '../types';

function ratio(rate: BriefingRate) {
  const label = rate.denominator > 0 ? `${rate.count} / ${rate.denominator}` : 'No eligible events';
  return rate.excludedUnknown ? `${label} · ${rate.excludedUnknown} unknown` : label;
}

function StatsLine({ stats }: { stats: BriefingAggregate }) {
  return <dl>
    <dt>Round wins</dt><dd>{ratio(stats.winRate)}</dd>
    <dt>Enemy kills / deaths</dt><dd>{stats.enemyKills} / {stats.enemyDeaths}</dd>
    <dt>Opening picks / deaths</dt><dd>{stats.opening.kills} / {stats.opening.deaths}</dd>
    <dt>Wins after personal opening pick</dt><dd>{ratio(stats.opening.pickConversion)}</dd>
    <dt>Headshots among eligible kills</dt><dd>{ratio(stats.headshots)}</dd>
  </dl>;
}

export function MatchBriefing({ stats, onJump }: {
  stats: MatchBriefingStats;
  onJump: (moment: BriefingMoment) => void;
}) {
  if (stats.schema !== 'siege-match-stats/1') return null;
  return <section className="round-hero" aria-label="Match briefing">
    <div>
      <p className="eyebrow">Decoded match evidence</p>
      <h2>Match briefing</h2>
      <p>{stats.cohort.roundsWithPlayer} of {stats.cohort.roundsTotal} selected rounds include this player.</p>
      <StatsLine stats={stats.summary} />
      <details><summary>Breakdowns by side, operator, and site</summary>
        {(['side', 'operator', 'site'] as const).map(key => <div key={key}>
          <h3>{key[0].toUpperCase() + key.slice(1)}</h3>
          {Object.entries(stats.splits[key]).map(([name, aggregate]) => <details key={name}>
            <summary>{name} · {ratio(aggregate.winRate)} round wins</summary>
            <StatsLine stats={aggregate} />
          </details>)}
        </div>)}
      </details>
    </div>
    <div>
      <h3>Moments to review</h3>
      {stats.pivotal.selected.length === 0 && <p>No pivotal events identified in the selected rounds.</p>}
      {stats.pivotal.selected.map(moment => <article key={`${moment.roundIndex}:${moment.eventIndex}:${moment.code}`}>
        <button type="button" onClick={() => onJump(moment)}>{moment.label}{moment.clock ? ` · ${moment.clock}` : ''}</button>
        <p>{moment.fact}</p>
        {moment.reviewQuestion && <p>{moment.reviewQuestion}</p>}
      </article>)}
    </div>
  </section>;
}
