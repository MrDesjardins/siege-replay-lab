import { useEffect, useState } from 'react';
import { buildCompareModel, compareProfileKey, MAX_COMPARE_PLAYERS, resolveCompare, type AlignCell, type CompareCohort, type ComparePlayer, type AimProfile } from './compare';
import { errorText, getOverview } from './data';
import { dateLabel, mapLabel } from './format';
import { aimHref } from './route';
import type { AimOverview } from './types';

const COLORS = ['#64ccff', '#f8b866', '#c4a2ff', '#77dfa8', '#ff92a7'];
const DASHES = ['', '9 4', '3 3', '9 3 2 3', '1 5'];
const ms = (value: number) => `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ms`;

export function AimCompare({ roster, primary, tokens, overview, primaryError, map, since, onChange }: {
  roster: readonly AimProfile[];
  primary: string | null;
  tokens: readonly string[];
  overview: AimOverview | null;
  primaryError: string | null;
  map: string;
  since: string | null;
  onChange: (players: string[]) => void;
}) {
  const { primaryProfile, profiles, unavailable } = resolveCompare(primary ?? overview?.player ?? null, tokens, roster);
  const primaryId = primaryProfile ? compareProfileKey(primaryProfile) : primary ?? overview?.player ?? '';
  const ids = profiles.map(compareProfileKey);
  const selection = JSON.stringify(ids);
  const request = JSON.stringify([primaryId, map, since, selection]);
  const [loaded, setLoaded] = useState<{ request: string; results: PromiseSettledResult<AimOverview>[] }>();
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [candidate, setCandidate] = useState('');
  const [cohort, setCohort] = useState<CompareCohort>('shared');
  useEffect(() => {
    const players: string[] = JSON.parse(selection);
    if (!players.length) return;
    let live = true;
    void Promise.allSettled(players.map(player => getOverview({ player, map: map || null, since })))
      .then(results => { if (live) setLoaded({ request, results }); });
    return () => { live = false; };
  }, [request, selection, map, since, attempt]);

  const candidates = roster.filter(profile => {
    const id = compareProfileKey(profile);
    return id !== primaryId && !ids.includes(id) && [profile.name, id, ...(profile.aliases ?? [])]
      .some(name => name.toLowerCase().includes(query.trim().toLowerCase()));
  }).sort((a, b) => a.name.localeCompare(b.name) || compareProfileKey(a).localeCompare(compareProfileKey(b)));
  const chosen = candidates.some(profile => compareProfileKey(profile) === candidate) ? candidate : '';
  const waiting = (!overview && !primaryError) || (ids.length > 0 && loaded?.request !== request);
  const players: ComparePlayer[] = [{ id: primaryId, name: primaryProfile?.name ?? overview?.player ?? (primaryId || 'Primary player'),
    overview: overview ?? undefined, error: primaryError ?? undefined }, ...profiles.map((profile, i) => {
    const result = loaded?.request === request ? loaded.results[i] : undefined;
    return { id: ids[i], name: profile.name, overview: result?.status === 'fulfilled' ? result.value : undefined,
      error: result?.status === 'rejected' ? errorText(result.reason) : undefined };
  })];
  const model = buildCompareModel(players, cohort);

  return <section className="aim-card aim-compare" aria-labelledby="aim-compare-title">
    <h3 id="aim-compare-title">Compare time to align</h3>
    <p className="aim-muted">Compare recorded heading alignment after a detected contact or a fallback 2-second anchor. Samples include won and lost duels. Differences in opponents, distance, side and anchor mix affect the results; this is not a reaction-time, accuracy or skill ranking.</p>
    <ul className="aim-compare-roster" aria-label="Selected players">
      {players.map((item, i) => <li key={item.id}>
        <svg width="26" height="10" aria-hidden="true"><path d="M1 5H25" stroke={COLORS[i]} strokeWidth="3" strokeDasharray={DASHES[i]} /></svg>
        <span>{item.name}{i === 0 ? ' (primary)' : ''}</span>
        {i > 0 && <button type="button" className="btn btn--ghost" aria-label={`Remove ${item.name}`} onClick={() => onChange(ids.filter(id => id !== item.id))}>Remove</button>}
      </li>)}
    </ul>
    {unavailable.length > 0 && <p role="status" className="aim-muted">Could not resolve linked {unavailable.length === 1 ? 'player' : 'players'}: {unavailable.join(', ')}. {cohort === 'shared' && 'Shared matches are unavailable until these selections are cleared. '}
      <button className="btn btn--ghost" type="button" onClick={() => onChange(ids)}>Clear unavailable players</button></p>}
    {ids.length < MAX_COMPARE_PLAYERS ? <div className="aim-compare-picker">
      <label className="aim-field"><span>Search indexed players</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label className="aim-field"><span>Player to add</span><select value={chosen} onChange={event => setCandidate(event.target.value)}>
        <option value="">{candidates.length ? `Choose from ${candidates.length} players` : 'No matching players'}</option>
        {candidates.map(profile => <option key={compareProfileKey(profile)} value={compareProfileKey(profile)}>{profile.name}{profile.profileId ? ` · ${profile.profileId}` : ''}</option>)}
      </select></label>
      <button type="button" className="btn btn--ghost" disabled={!chosen} onClick={() => {
        onChange([...ids, chosen]); setQuery(''); setCandidate('');
      }}>Add player</button>
    </div> : <p className="aim-muted">Five players selected. Remove one to add another.</p>}
    {!ids.length ? <p className="aim-muted">Add a player to start comparing matches.</p> : <>
      <div className="aim-seg aim-compare-cohort" role="group" aria-label="Match cohort">
        <button type="button" className={cohort === 'shared' ? 'is-active' : ''} aria-pressed={cohort === 'shared'} onClick={() => setCohort('shared')}>Shared matches</button>
        <button type="button" className={cohort === 'all' ? 'is-active' : ''} aria-pressed={cohort === 'all'} onClick={() => setCohort('all')}>All histories</button>
      </div>
      <p className="aim-muted">{cohort === 'shared' ? 'Includes only exact saved matches present for every selected player.' : 'Includes all saved matches found for the selected players. Players may have faced different opponents or played different rounds.'}</p>
      {waiting ? <p role="status">Loading comparison…</p> : <>
        {players.some(item => item.error) && <div role="status">
          <ul>{players.filter(item => item.error).map(item => <li key={item.id}>{item.name}: {item.error}</li>)}</ul>
          {players.slice(1).some(item => item.error) && <button type="button" className="btn btn--ghost" onClick={() => { setLoaded(undefined); setAttempt(n => n + 1); }}>Retry comparison players</button>}
        </div>}
        <h4>Time to align by match</h4>
        {cohort === 'shared' && (model.incomplete || unavailable.length) ? <p role="status">Shared matches cannot be determined for all selections. All histories can show the available results.</p>
          : !model.rows.length ? <p role="status">{cohort === 'shared' ? 'No saved matches shared by all selected players for these filters.' : 'No saved matches available for these filters.'}</p> : <>
            {cohort === 'all' && (model.incomplete || unavailable.length > 0) && <p className="aim-muted">Partial history: unavailable players are not included in the match list.</p>}
            <CompareTrendChart rows={model.rows} playerCount={players.length} />
            <p className="aim-muted">Hollow points are anecdotal (below the measured-duel threshold). Gaps indicate missing measurements or a match absent from that player’s history. Match medians have no confidence intervals.</p>
            <div className="aim-table-wrap" tabIndex={0} role="region" aria-label="Match-by-match measurements">
              <table className="aim-table"><caption>Match medians and measured duel counts</caption><thead><tr>
                <th scope="col">Saved match</th>{players.map(item => <th key={item.id} scope="col">{item.name}</th>)}
              </tr></thead><tbody>{model.rows.map(({ match, cells }, i) => <tr key={match.matchId}>
                <th scope="row" title={match.matchId}>#{i + 1} · {mapLabel(match.map, match.mapName)} · {dateLabel(match.playedAt)}<small>{match.name}</small></th>
                {cells.map((cell, i) => <td key={players[i].id}>
                  {cell.value === null ? cellLabel(cell) : <a href={aimHref({ view: 'match', matchId: match.matchId, player: players[i].id })}>{cellLabel(cell)}</a>}
                </td>)}
              </tr>)}</tbody></table>
            </div>
          </>}
        <h4>Full filtered history</h4>
        <p className="aim-muted">Each summary uses that player’s full history under the map and date filters, even in Shared matches mode.</p>
        <div className="aim-table-wrap" tabIndex={0} role="region" aria-label="Full filtered history summaries">
          <table className="aim-table"><caption>History medians and 90% confidence intervals</caption><thead><tr>
            <th scope="col">Player</th><th scope="col">Saved matches</th><th scope="col">Median</th><th scope="col">90% CI</th><th scope="col">Measured duels</th><th scope="col">Coverage</th>
          </tr></thead><tbody>{model.summaries.map(item => <tr key={item.id}>
            <th scope="row">{item.name}</th><td>{item.matches ?? '—'}</td><td>{item.value === null ? '—' : ms(item.value)}</td>
            <td>{item.lo === null || item.hi === null ? '—' : `${ms(item.lo)} – ${ms(item.hi)}`}</td><td>{item.n ?? '—'}</td>
            <td>{item.reason ?? (item.error ? 'Overview unavailable' : '—')}</td>
          </tr>)}</tbody></table>
        </div>
      </>}
    </>}
  </section>;
}

function cellLabel(cell: AlignCell): string {
  if (cell.value !== null) return `${ms(cell.value)} · n=${cell.n}${cell.state === 'small-sample' ? ' · anecdotal' : ''}`;
  if (cell.state === 'not-in-history') return 'Not in history';
  return cell.state === 'no-timed-duels' ? 'No timed duels · n=0' : 'Unavailable';
}

function CompareTrendChart({ rows, playerCount }: { rows: ReturnType<typeof buildCompareModel>['rows']; playerCount: number }) {
  const values = rows.flatMap(row => row.cells.flatMap(cell => cell.value === null ? [] : [cell.value]));
  if (!values.length) return <p role="status">No timed duels in this match cohort.</p>;
  const width = Math.max(340, rows.length * 29 + 76);
  const height = 204;
  const left = 58, right = width - 18, top = 14, bottom = 174;
  const max = Math.max(100, Math.ceil(values.reduce((a, b) => Math.max(a, b), 0) / 100) * 100);
  const x = (i: number) => rows.length === 1 ? (left + right) / 2 : left + (right - left) * i / (rows.length - 1);
  const y = (v: number) => bottom - v / max * (bottom - top);
  const labelStep = Math.max(1, Math.ceil(rows.length / (width / 44)));
  return <div className="aim-compare-chart" tabIndex={0} role="region" aria-label="Time-to-align match chart">
    <svg width={width} height={height} role="img" aria-label="Time to align in milliseconds by chronological match slot. Exact results are listed in the match table.">
      {[0, max / 2, max].map(v => <g key={v}><path d={`M${left} ${y(v)}H${right}`} className="aim-compare-grid" />
        <text x={left - 8} y={y(v)} dy=".35em" textAnchor="end">{v} ms</text></g>)}
      {rows.map((row, i) => (i % labelStep === 0 || (i === rows.length - 1 && i % labelStep >= labelStep / 2)) &&
        <text key={row.match.matchId} x={x(i)} y={194} textAnchor="middle">{i + 1}</text>)}
      {Array.from({ length: playerCount }, (_, player) => {
        let join = false;
        const path = rows.map((row, i) => {
          const v = row.cells[player].value;
          if (v === null) { join = false; return ''; }
          const mark = `${join ? 'L' : 'M'}${x(i)} ${y(v)}`;
          join = true;
          return mark;
        }).join(' ');
        return <g key={player} stroke={COLORS[player]}>
          <path d={path} strokeWidth="2" strokeDasharray={DASHES[player]} fill="none" />
          {rows.map(({ match, cells }, i) => {
            const cell = cells[player];
            return cell.value === null ? null : <circle key={match.matchId} cx={x(i)} cy={y(cell.value)} r="3.5" strokeWidth="1.5"
              fill={cell.state === 'small-sample' ? 'var(--aim-compare-bg)' : COLORS[player]} />;
          })}
        </g>;
      })}
    </svg>
  </div>;
}
