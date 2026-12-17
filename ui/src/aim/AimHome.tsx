import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ErrorBanner } from '../components/Feedback';
import { LockIcon } from '../components/Icons';
import { pendingCount } from './AimHub';
import { AimSilhouette, InfoTip, IntervalBar, Sparkline, TrendChart, mapsByMatch } from './charts';
import { errorText, getOverview } from './data';
import { AimCompare } from './AimCompare';
import {
  dateLabel,
  deg,
  higherIsBetter,
  headshotCoverage,
  intervalText,
  kpiValue,
  matchRolling,
  mapLabel,
  mapThumb,
  pct,
  prettyGroupValue,
  relativeDay,
  sideOfError,
  weightedTrend,
  distanceBandOrder,
} from './format';
import { applyPlotFilters, directionalSummaries, EMPTY_PLOT_FILTERS, eliminationComputed, phaseClipping, plotCoverageText, plotOptions, plotValueLabel, type PlotFilters } from './plot';
import { aimHref, navigateAim, type AimRange } from './route';
import { ValidationChip } from './parts';
import type { AimOverview, AimStatus, Kpi, RateInterval } from './types';

const PRIMARY_KPIS = ['duel_win', 'headshot_rate', 'facing_at_death', 'abs_horizontal_error_deg', 'time_to_align_ms'];

const KPI_HELP: Record<string, string> = {
  duel_win: 'Share of your kill-anchored duels that ended with you getting the kill. Credible interval from a Beta posterior.',
  headshot_rate: 'Share of kills with a decoded headshot flag that were headshots.',
  facing_at_death: 'Share of measured deaths where your recorded heading (a pawn-record heading, not a verified camera direction) was within 30° horizontally of the killer, 0.5 seconds before death.',
  abs_horizontal_error_deg: 'Median left/right angle between your recorded heading and the opponent at contact. Open a fight to see pitch and an estimated high/low offset when the replay has both.',
  time_to_align_ms: 'Median time from first contact until your recorded heading settles on the enemy. Needs ~27 Hz yaw samples.',
  opening_duel_win: 'Duel win rate for the first kill of each round.',
};

const RANGES = [
  { key: 'all', label: 'All time', days: null },
  { key: '30', label: '30 days', days: 30 },
  { key: '7', label: '7 days', days: 7 },
] as const;

const TABS = [
  { key: 'overview', label: 'Overview & trends' },
  { key: 'aim', label: 'Projected aim' },
  { key: 'context', label: 'Context' },
  { key: 'compare', label: 'Compare' },
] as const;
type AnalysisTab = (typeof TABS)[number]['key'];

function isAnalysisTab(value: string | undefined): value is AnalysisTab {
  return TABS.some(item => item.key === value);
}

export function AimHome({
  status,
  player,
  map,
  range,
  tab,
  compare,
  onPlayer,
  onFilters,
  onTab,
  onCompare,
  onImport,
  importFeedback,
}: {
  status: AimStatus;
  player: string | null;
  map: string;
  range: AimRange;
  tab?: string;
  compare?: readonly string[];
  onPlayer: (name: string) => void;
  onFilters: (filters: { map: string; range: AimRange }) => void;
  onTab: (tab: AnalysisTab) => void;
  onCompare: (profiles: string[]) => void;
  onImport: () => void;
  importFeedback?: ReactNode;
}) {
  // Responses are keyed by player + filters: a response (or failure) for another selection is never shown.
  const [loaded, setLoaded] = useState<{ key: string; player: string | null; data: AimOverview } | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [allMaps, setAllMaps] = useState<[string, string][]>([]);
  const [trendKey, setTrendKey] = useState('duel_win');
  const [breakdownKey, setBreakdownKey] = useState('distance_band');
  const [browseOpen, setBrowseOpen] = useState(false);
  const [plotFilters, setPlotFilters] = useState<PlotFilters>(EMPTY_PLOT_FILTERS);
  const [plotRange, setPlotRange] = useState(4);
  const browseTrigger = useRef<HTMLButtonElement>(null);
  const browseDialog = useRef<HTMLDialogElement>(null);
  const activeTab: AnalysisTab = isAnalysisTab(tab) ? tab : 'overview';
  const days = RANGES.find((r) => r.key === range)?.days;
  const since = days ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) : null;
  const selection = JSON.stringify([player, map, range, since]);

  useEffect(() => {
    let live = true;
    getOverview({ player, map: map || null, since })
      .then((next) => {
        if (!live) return;
        setLoaded({ key: selection, player, data: next });
        setFailed(null);
        setAllMaps((previous) => {
          const options = new Map(previous);
          for (const r of next.recent) {
            const filter = r.map || r.mapName?.trim();
            if (filter) options.set(filter, mapLabel(r.map, r.mapName));
          }
          return [...options.entries()].sort((a, b) => a[1].localeCompare(b[1]));
        });
      })
      .catch((e) => live && setFailed({ key: selection, message: errorText(e) }));
    return () => {
      live = false;
    };
  }, [player, map, since, selection, attempt]);

  const currentPlayer = status.players.find((p) => p.profileId === player || p.name === player || p.aliases?.includes(player ?? ''));
  // Keep the last chart visible while only the map/time filter changes; a
  // different player's data is never presented under the new player's name.
  const data = loaded?.player === player ? loaded.data : null;
  const stale = Boolean(data && loaded?.key !== selection);
  const error = failed?.key === selection ? failed.message : null;
  useEffect(() => {
    browseDialog.current?.close();
    setBrowseOpen(false);
  }, [selection]);

  const kpis = useMemo(() => {
    const byKey = new Map(data?.kpis.map((k) => [k.key, k]) ?? []);
    return PRIMARY_KPIS.map((key) => byKey.get(key)).filter((k): k is Kpi => Boolean(k));
  }, [data]);

  const aliases = currentPlayer?.aliases?.filter((name) => name !== currentPlayer.name);
  const pending = pendingCount(status);
  const selectedMapLabel = mapLabel(map);
  const selectedMapOption = allMaps.find(([slug, label]) =>
    slug === map || slug.toLocaleLowerCase() === map.toLocaleLowerCase() || label.toLocaleLowerCase() === selectedMapLabel.toLocaleLowerCase());
  const selectedMapValue = selectedMapOption?.[0] ?? map;
  const selectedMapKnown = !map || Boolean(selectedMapOption);
  const filters = (
    <div className="aim-filters" role="group" aria-label="Filters">
      <label className="aim-field">
        <span>Player</span>
        <select value={currentPlayer ? currentPlayer.profileId ?? currentPlayer.name : player ?? ''} onChange={(e) => onPlayer(e.target.value)}>
          {!currentPlayer && player ? <option value={player}>{player}</option> : null}
          {status.players.map((p) => (
            <option key={p.profileId ?? p.name} value={p.profileId ?? p.name}>
              {p.name}{p.isRecorder ? ' (you)' : ''} · {p.matches}{p.aliases?.some((a) => a !== p.name) ? ' · aliases' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="aim-field">
        <span>Map</span>
        <select value={selectedMapValue} onChange={(e) => onFilters({ map: e.target.value, range })}>
          <option value="">All maps</option>
          {map && !selectedMapKnown ? <option value={map}>{selectedMapLabel}</option> : null}
          {allMaps.map(([slug, label]) => (
            <option key={slug} value={slug}>{label}</option>
          ))}
        </select>
      </label>
      <div className="aim-seg" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button key={r.key} type="button" aria-pressed={range === r.key}
            className={range === r.key ? 'is-active' : ''} onClick={() => onFilters({ map, range: r.key })}>
            {r.label}
          </button>
        ))}
      </div>
      {pending > 0 ? (
        <button type="button" className="btn btn--ghost aim-import-more" onClick={onImport}>
          Update {pending} {pending === 1 ? 'match' : 'matches'}
        </button>
      ) : null}
    </div>
  );
  const mapNames = (() => {
    const lookup = new Map<string, string>();
    for (const [key, label] of allMaps) {
      lookup.set(key, label);
      lookup.set(key.toLocaleLowerCase(), label);
      lookup.set(label, label);
      lookup.set(label.toLocaleLowerCase(), label);
    }
    return lookup;
  })();
  const plotPoints = data?.plot?.points ?? [];
  const plotOptionsForData = plotOptions(plotPoints);
  const optionSignature = JSON.stringify(plotOptionsForData);
  useEffect(() => {
    setPlotFilters((current) => {
      const next = {
        ...current,
        operator: current.operator && !plotOptionsForData.operators.includes(current.operator) ? '' : current.operator,
        side: current.side && !plotOptionsForData.sides.includes(current.side) ? '' : current.side,
        distance: current.distance && !plotOptionsForData.distances.includes(current.distance) ? '' : current.distance,
        motion: current.motion && !plotOptionsForData.motions.includes(current.motion) ? '' : current.motion,
        role: current.role && !plotOptionsForData.roles.includes(current.role) ? '' : current.role,
        source: current.source === 'fallback' && !plotOptionsForData.sources.includes('fallback') ? 'detected' as const : current.source,
      };
      return next.operator === current.operator && next.side === current.side && next.distance === current.distance
        && next.motion === current.motion && next.role === current.role && next.source === current.source ? current : next;
    });
  }, [optionSignature]);
  const playerHistory = currentPlayer && (aliases?.length || currentPlayer.profileId)
    ? <p className="aim-player-history" title={currentPlayer.profileId ? `Profile ID: ${currentPlayer.profileId}` : undefined}>
        {aliases?.length ? `Also played as ${aliases.join(', ')} · history follows renames` : `Profile ${currentPlayer.profileId}`}
      </p>
    : null;

  const tabs = (
    <nav key="aim-analysis-tabs" className="aim-tabs aim-analysis-tabs" role="tablist" aria-label="Analysis">
      {TABS.map((item, index) => <button key={item.key} type="button" role="tab" id={`aim-tab-${item.key}`}
        aria-selected={activeTab === item.key} aria-controls={`aim-panel-${item.key}`}
        className={activeTab === item.key ? 'is-active' : ''} tabIndex={activeTab === item.key ? 0 : -1}
        onClick={() => onTab(item.key)} onKeyDown={(event) => {
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1
            : event.key === 'ArrowRight' ? (index + 1) % TABS.length
              : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length : null;
          if (next === null) return;
          event.preventDefault();
          document.getElementById(`aim-tab-${TABS[next].key}`)?.focus();
          onTab(TABS[next].key);
        }}>{item.label}</button>)}
    </nav>
  );
  if (activeTab === 'compare') return (
    <div className="aim-page">
      <header className="aim-hero">
        <div className="aim-hero__text">
          <p className="eyebrow">Aim review</p>
          <h2>{currentPlayer?.name ?? data?.player ?? player ?? 'Aim analysis'}</h2>
          {playerHistory}
        </div>
        {filters}
      </header>
      {tabs}
      {TABS.filter(item => item.key !== 'compare').map(item => <div key={item.key} id={`aim-panel-${item.key}`}
        role="tabpanel" aria-labelledby={`aim-tab-${item.key}`} hidden />)}
      {error && <ErrorBanner title="Could not load the primary overview" message={error}
        action={<button type="button" className="btn btn--ghost" onClick={() => setAttempt(n => n + 1)}>Retry primary player</button>} />}
      {importFeedback}
      <div id="aim-panel-compare" role="tabpanel" aria-labelledby="aim-tab-compare">
        <AimCompare roster={status.players} primary={player} tokens={compare ?? []}
          overview={stale ? null : data} primaryError={error} map={map} since={since} onChange={onCompare} />
      </div>
    </div>
  );

  if (!data) {
    // Loading or failed for the current selection: keep the filters so another choice is one click away.
    return (
      <div className="aim-page" aria-busy={error ? undefined : true} aria-label={error ? undefined : 'Loading aim data'}>
        <header className="aim-hero">
          <div className="aim-hero__text">
            <p className="eyebrow">Aim review · {currentPlayer?.name ?? player ?? 'player'}</p>
            {error ? <h2>Overview unavailable</h2> : <div className="aim-skel aim-skel--title" />}
            {playerHistory}
          </div>
          {filters}
        </header>
        {tabs}
        {error ? (
          <ErrorBanner title="Could not load this aim overview" message={error}
            action={<button type="button" className="btn btn--ghost" onClick={() => setAttempt((n) => n + 1)}>Retry</button>} />
        ) : (
          <div id={`aim-panel-${activeTab}`} role="tabpanel" aria-labelledby={`aim-tab-${activeTab}`}>
            <div className="aim-kpis">
              {Array.from({ length: 5 }, (_, i) => <div key={i} className="aim-card aim-skel aim-skel--card" />)}
            </div>
            <div className="aim-skel aim-skel--block" />
          </div>
        )}
        {importFeedback}
      </div>
    );
  }

  const trendKpi = data.kpis.find((k) => k.key === trendKey) ?? data.kpis[0];
  const breakdown = data.breakdowns.find((b) => b.key === breakdownKey) ?? data.breakdowns[0];
  const duelKpi = data.kpis.find((k) => k.key === 'duel_win');
  const headshotKpi = data.kpis.find((k) => k.key === 'headshot_rate');
  const hBias = data.bias?.horizontal;
  const vBias = data.bias?.vertical;
  const mapNameFor = (value: string | null) => {
    if (!value) return undefined;
    return mapNames.get(value) ?? mapNames.get(value.toLocaleLowerCase());
  };
  const perspective = currentPlayer?.profileId ?? player ?? data.player;
  const groupMinN = data.thresholds?.groupMinN;
  const focusMinN = data.thresholds?.focusMinN;
  const matchByEngagement = new Map(duelKpi?.rolling?.map((p) => [p.engagementId, p.matchId]));
  const engagementLink = (id: number) => aimHref({ view: 'engagement', id, player: perspective, matchId: matchByEngagement.get(id) });

  const filteredPlot = applyPlotFilters(plotPoints, plotFilters);
  const plotMinN = groupMinN ?? 10;
  const plotSummaries = directionalSummaries(filteredPlot, plotMinN);
  const plotClip = phaseClipping(filteredPlot, plotRange);
  const plotEliminationComputed = eliminationComputed(data.plot?.coverage);
  const plotCoverage = plotCoverageText(data.plot?.coverage, filteredPlot.length, plotMinN, plotClip.contact.inside, plotClip.elimination);
  const breakdownRows = !breakdown ? [] : breakdown.key === 'distance_band'
    ? [...breakdown.rows].sort((a, b) => distanceBandOrder(a.value) - distanceBandOrder(b.value) || String(a.value).localeCompare(String(b.value)))
    : breakdown.rows;

  const openBrowse = () => {
    if (stale) return;
    setBrowseOpen(true);
    if (!browseDialog.current?.open) browseDialog.current?.showModal();
  };
  const closeBrowse = () => {
    browseDialog.current?.close();
    setBrowseOpen(false);
    browseTrigger.current?.focus();
  };

  return (
    <div className={`aim-page${stale ? ' is-refreshing' : ''}`}>
      <header className="aim-hero">
        <div className="aim-hero__text">
          <p className="eyebrow">Aim review · {data.player}</p>
          <h2>
            {duelKpi?.n ?? data.totals.engagements} {duelKpi ? 'duels' : 'engagements'} across {data.totals.matches} matches
          </h2>
          <p className="aim-hero__sub">
            {data.totals.rounds} rounds · <span className="aim-good">{data.totals.rawKills ?? data.totals.kills} kills</span> ·{' '}
            <span className="aim-bad">{data.totals.rawDeaths ?? data.totals.deaths} deaths</span> · Open a match to review horizontal and available vertical alignment.
          </p>
          {playerHistory}
          <div className="aim-hero__actions">
            {!stale && data.playableExample && <a className="btn btn--primary" href={aimHref({
              view: 'engagement', player: perspective, matchId: data.playableExample.matchId,
              id: data.playableExample.engagementId,
            })}>Watch one duel</a>}
            {!stale && data.playableExample === null && <span className="aim-muted">
              {data.totals.engagements ? 'No duel has a verified playback window for these filters.' : 'No indexed duels here. Try another map or date range.'}
            </span>}
            <button ref={browseTrigger} type="button" className="btn btn--ghost" aria-haspopup="dialog"
              aria-expanded={browseOpen && !stale} disabled={stale} onClick={openBrowse}>Browse {data.recent.length} {data.recent.length === 1 ? 'match' : 'matches'}</button>
          </div>
        </div>
        {filters}
      </header>

      {stale ? <p className="aim-muted" role="status">{error ? 'Showing the previous results because the selected filters could not be loaded.' : 'Updating the selected filters. Showing the previous results for now.'}</p> : null}
      {error ? <ErrorBanner title="Could not update this overview" message={error}
        action={<button type="button" className="btn btn--ghost" onClick={() => setAttempt((n) => n + 1)}>Retry</button>} /> : null}
      {importFeedback}

      {tabs}
      <div id="aim-panel-compare" role="tabpanel" aria-labelledby="aim-tab-compare" hidden />

      <div id="aim-panel-overview" role="tabpanel" aria-labelledby="aim-tab-overview" hidden={activeTab !== 'overview'}>
        <section className="aim-kpis" aria-label="Key aim indicators">
          {kpis.map((kpi) => (
            <KpiCard key={kpi.key} kpi={kpi} minN={kpi.minN ?? data.thresholds?.kpiMinN} active={trendKey === kpi.key} onSelect={() => {
              setTrendKey(kpi.key);
              const heading = document.getElementById('aim-trend-title');
              heading?.scrollIntoView({ block: 'center' });
              heading?.focus({ preventScroll: true });
            }} />
          ))}
        </section>

        <div className="aim-grid-2">
          <section className="aim-card aim-trend-card" aria-labelledby="aim-trend-title">
            <header className="aim-card__head">
              <div>
                <p className="eyebrow">{trendKpi?.rolling ? 'Trend over engagements' : 'Trend over matches'}</p>
                <h3 id="aim-trend-title" tabIndex={-1}>{trendKpi?.label}</h3>
              </div>
              <div className="aim-seg aim-seg--small" role="radiogroup" aria-label="Trend metric">
                {data.kpis.filter((k) => k.trend.length > 0 || k.rolling?.length).map((k) => (
                  <button key={k.key} type="button" role="radio" aria-checked={trendKey === k.key}
                    className={trendKey === k.key ? 'is-active' : ''} onClick={() => setTrendKey(k.key)}>
                    {shortLabel(k.key, k.label)}
                  </button>
                ))}
              </div>
            </header>
            {trendKpi && (trendKpi.trend.length || trendKpi.rolling?.length) ? (
              <TrendChart
                series={{
                  key: trendKpi.key,
                  label: trendKpi.label,
                  unit: trendKpi.unit,
                  points: trendKpi.trend,
                  rolling: trendKpi.rolling,
                  minN: trendKpi.minN ?? data.thresholds?.kpiMinN,
                  maps: mapsByMatch(data.recent),
                  format: (v) => kpiValue(trendKpi, v),
                  domain: trendKpi.unit === '%' ? [0, 1] : undefined,
                  lowerIsBetter: !higherIsBetter(trendKpi.key),
                  overall: trendKpi.value,
                }}
                onOpen={(matchId) => navigateAim({ view: 'match', matchId, player: perspective })}
              />
            ) : (
              <div className="aim-trend aim-trend--empty">
                {trendKpi?.reason ?? 'Not enough data for a trend yet.'}
              </div>
            )}
            <p className="aim-footnote">
              {trendKpi?.rolling ? 'The line follows the last 20 measured engagements. Hollow dots are anecdotal samples.' : 'The line weights the last three match slots by sample size; gaps indicate unmeasured matches.'}
            </p>
            {hBias ? (
              <div className="aim-bias">
                <div className="aim-bias__head">
                  <span>Horizontal bias at contact</span>
                  <InfoTip label="About horizontal bias">
                    Median signed offset in head-widths across engagements with heading data. A directional verdict needs {data.thresholds?.biasMinN != null ? `n ? ${data.thresholds.biasMinN}` : 'enough samples'} and an interval that excludes zero. {hBias.reason ?? ''}
                  </InfoTip>
                </div>
                <BiasMeter median={hBias.median} lo={hBias.lo} hi={hBias.hi} />
                <p className="aim-bias__verdict">
                  <strong>{biasVerdict(hBias.verdict)}</strong>
                  <span className="aim-n">
                    median {hBias.median === null ? '?' : `${Math.abs(hBias.median).toFixed(2)} heads${sideOfError(hBias.median) === 'on' ? '' : ` ${sideOfError(hBias.median)}`}`} ? n = {hBias.n}
                  </span>
                </p>
              </div>
            ) : null}
            {vBias && <div className="aim-bias">
              <div className="aim-bias__head">
                <span>Vertical bias at contact ? estimated</span>
                <InfoTip label="About vertical bias">Signed vertical offset in head-widths, assuming equal eye heights above the tracked feet. {vBias.reason}</InfoTip>
              </div>
              <BiasMeter median={vBias.median} lo={vBias.lo} hi={vBias.hi} vertical />
              <p className="aim-bias__verdict">
                <strong>{vBias.n === 0 ? 'No paired aim samples at detected contacts' : biasVerdict(vBias.verdict, true)}</strong>
                <span className="aim-n">median {vBias.median == null ? '?' : `${Math.abs(vBias.median).toFixed(2)} heads${vBias.median === 0 ? '' : vBias.median > 0 ? ' high' : ' low'}`} ? {vBias.eligible == null ? `n = ${vBias.n}` : `${vBias.n} of ${vBias.eligible} eligible measured`}</span>
              </p>
            </div>}
          </section>

          <section className="aim-card aim-focus" aria-labelledby="aim-focus-title">
            <header className="aim-card__head">
              <div>
                <p className="eyebrow">Practice focus</p>
                <h3 id="aim-focus-title">What to work on next</h3>
              </div>
            </header>
            {data.focus.length === 0 ? (
              <p className="aim-muted">No clear weak spot yet ? keep importing matches{focusMinN != null ? `; focus areas need at least ${focusMinN} fights in a group.` : '.'}</p>
            ) : (
              <ol className="aim-focus__list">
                {data.focus.slice(0, 3).map((f, i) => (
                  <li key={f.title} className="aim-focus__item">
                    <span className="aim-focus__rank">{i + 1}</span>
                    <div>
                      <h4>{f.title} <span className="aim-n">n = {f.n}</span></h4>
                      <p>{f.detail}</p>
                      {f.engagementIds.length ? (
                        <div className="aim-focus__links">
                          <a className="aim-link-btn" href={engagementLink(f.engagementIds[0])}>
                            Watch example ?
                          </a>
                          {f.engagementIds.slice(1, 4).map((id, k) => (
                            <a key={id} className="aim-chip-link" href={engagementLink(id)}
                              aria-label={`Example ${k + 2}`}>
                              #{k + 2}
                            </a>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <div id="aim-panel-aim" role="tabpanel" aria-labelledby="aim-tab-aim" hidden={activeTab !== 'aim'}>
        <section className="aim-card" aria-labelledby="aim-plot-title">
          <header className="aim-card__head">
            <div>
              <p className="eyebrow">Recorded heading</p>
              <h3 id="aim-plot-title">Where you were looking, on target paper</h3>
            </div>
            <InfoTip label="About the target-paper plot">
              Each marker pairs a recorded heading and an estimated vertical alignment at one replay tick, at contact (hollow) or at the elimination (filled). Heading comes from a pawn record that may be body yaw or a view-rotation fallback, not a verified camera direction; vertical assumes equal eye heights above tracked feet. Neither axis establishes where a shot landed: shots and hits are not in the replay data.
              {' '}{data.plot?.coverage ? `The points are drawn from existing duel metrics; only paired, finite samples are plotted.` : 'This overview has no additive plot block yet; re-import to add it.'}
            </InfoTip>
          </header>
          {plotPoints.length ? (
            <>
              <div className="aim-plot-controls" role="group" aria-label="Target-paper filters">
                <label className="aim-field"><span>Own operator</span>
                  <select value={plotFilters.operator} onChange={(event) => setPlotFilters({ ...plotFilters, operator: event.target.value })}>
                    <option value="">All operators</option>
                    {plotOptionsForData.operators.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="aim-field"><span>Side</span>
                  <select value={plotFilters.side} onChange={(event) => setPlotFilters({ ...plotFilters, side: event.target.value })}>
                    <option value="">Both sides</option>
                    {plotOptionsForData.sides.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="aim-field"><span>Distance</span>
                  <select value={plotFilters.distance} onChange={(event) => setPlotFilters({ ...plotFilters, distance: event.target.value })}>
                    <option value="">All distances</option>
                    {plotOptionsForData.distances.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="aim-field"><span>Measured movement</span>
                  <select value={plotFilters.motion} onChange={(event) => setPlotFilters({ ...plotFilters, motion: event.target.value })}>
                    <option value="">Any movement</option>
                    {plotOptionsForData.motions.map((value) => <option key={value} value={value}>{plotValueLabel(value)}</option>)}
                  </select>
                </label>
                <label className="aim-field"><span>Contact movement role</span>
                  <select value={plotFilters.role} onChange={(event) => setPlotFilters({ ...plotFilters, role: event.target.value })}>
                    <option value="">Any role</option>
                    {plotOptionsForData.roles.map((value) => <option key={value} value={value}>{plotValueLabel(value)}</option>)}
                  </select>
                </label>
                <label className="aim-field"><span>Source instant</span>
                  <select value={plotFilters.source} onChange={(event) => setPlotFilters({ ...plotFilters, source: event.target.value as PlotFilters['source'] })}>
                    <option value="detected">Detected contacts</option>
                    {plotOptionsForData.sources.includes('fallback') ? <option value="fallback">Fallback (2 s before elimination)</option> : null}
                    <option value="all">Both source types</option>
                  </select>
                </label>
                <label className="aim-field"><span>Plot bound</span>
                  <select value={plotRange} onChange={(event) => setPlotRange(Number(event.target.value))}>
                    <option value={2}>±2 head-widths</option>
                    <option value={4}>±4 head-widths</option>
                    <option value={6}>±6 head-widths</option>
                  </select>
                </label>
              </div>
              <p className="aim-footnote">
                Distance and movement use the paired aim tick when available. Older entries may lack that context. The contact role compares movement before the contact anchor, which cannot establish a peek. Summaries keep detected contacts and fallback anchors separate.
              </p>
              <div className="aim-plot-layout">
                <div className="aim-plot-side">
                  <AimSilhouette points={filteredPlot} range={plotRange} selected={null} eliminationComputed={plotEliminationComputed}
                    onSelect={(id) => {
                      const point = plotPoints.find((entry) => entry.engagementId === id);
                      navigateAim({ view: 'engagement', id, player: perspective, matchId: point?.matchId });
                    }} />
                  <p className="aim-footnote" role="status">{plotCoverage}</p>
                  {plotClip.contact.outside ? <p className="aim-footnote">{plotClip.contact.outside} filtered contact {plotClip.contact.outside === 1 ? 'marker lies' : 'markers lie'} outside ±{plotRange} head-widths and {plotClip.contact.outside === 1 ? 'is' : 'are'} not drawn. Widen the plot bound to include {plotClip.contact.outside === 1 ? 'it' : 'them'}.</p> : null}
                  {plotEliminationComputed && plotClip.elimination.outside ? <p className="aim-footnote">{plotClip.elimination.outside} filtered elimination {plotClip.elimination.outside === 1 ? 'marker lies' : 'markers lie'} outside ±{plotRange} head-widths and {plotClip.elimination.outside === 1 ? 'is' : 'are'} not drawn, whether or not its contact marker is.</p> : null}
                </div>
                <div className="aim-plot-side">
                  {plotSummaries.length ? <ul className="aim-plot-summary" aria-label="Directional summaries by distance">
                    {plotSummaries.map((summary) => <li key={`${summary.band}:${summary.source}`}>
                      <strong>{summary.band} · {summary.source === 'detected' ? 'Detected' : summary.source === 'fallback' ? 'Fallback' : 'Source unknown'}</strong>
                      {summary.meetsMinN ? <>
                        <span>{plotDirectionText(summary)}</span>
                        <span className="aim-n">n = {summary.n} · {summary.left} left / {summary.right} right / {summary.centred} near center · {summary.high} high / {summary.low} low / {summary.level} near level</span>
                      </> : <span className="aim-muted">n = {summary.n}; needs at least {plotMinN} fights before a directional summary.</span>}
                    </li>)}
                  </ul> : <p className="aim-empty">No paired contact markers match these target-paper filters.</p>}
                  <p className="aim-footnote">Summaries are descriptive medians with explicit counts. They do not establish causality, shot accuracy or a bias verdict.</p>
                </div>
              </div>
            </>
          ) : (
            <p className="aim-empty">
              {data.plot?.coverage
                ? `No paired left/right and estimated high/low samples for this selection. ${plotCoverageText(data.plot.coverage, 0, plotMinN)}`
                : 'This overview was generated before the additive target-paper plot existed. Re-import to add paired contact-time samples.'}
            </p>
          )}
        </section>
      </div>

      <div id="aim-panel-context" role="tabpanel" aria-labelledby="aim-tab-context" hidden={activeTab !== 'context'}>
        <section className="aim-card aim-breakdown" aria-labelledby="aim-breakdown-title">
          <header className="aim-card__head">
            <div>
              <p className="eyebrow">Context</p>
              <h3 id="aim-breakdown-title">Where you win and lose fights</h3>
            </div>
            <div className="aim-tabs" role="group" aria-label="Breakdown">
              {data.breakdowns.map((b) => (
                <button key={b.key} type="button" aria-pressed={breakdown?.key === b.key}
                  className={breakdown?.key === b.key ? 'is-active' : ''} onClick={() => setBreakdownKey(b.key)}>
                  {b.label}
                </button>
              ))}
            </div>
          </header>
          {breakdown && breakdownRows.length ? (
            <div className="aim-table-wrap">
              <table className="aim-table">
                <thead>
                  <tr>
                    <th scope="col">{breakdown.label}</th>
                    <th scope="col" className="num">n</th>
                    <th scope="col">Duel win <span className="aim-th-sub">estimate ? 90% interval ? line = your overall ? raw wins/duels</span></th>
                    <th scope="col">Headshot <span className="aim-th-sub">estimate ? 90% interval ? raw headshots/known</span></th>
                    <th scope="col" className="num">Median |error|</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdownRows.map((row) => {
                    const low = groupMinN != null ? row.n < groupMinN : row.enough === false;
                    const dw = row.duelWin;
                    const hs = row.headshot;
                    const coverage = headshotCoverage(hs);
                    return (
                      <tr key={row.value ?? 'unknown'} className={low ? 'is-low' : ''}>
                        <th scope="row">
                          {prettyGroupValue(breakdown.key, row.value, mapNameFor(row.value))}
                          {low ? <> <span className="aim-lown" title={groupMinN != null ? `Fewer than ${groupMinN} fights ? treat as anecdotal` : 'Small sample ? treat as anecdotal'}>low n</span></> : null}
                        </th>
                        <td className="num">{row.n}</td>
                        <td>
                          <RateCell rate={dw} reference={duelKpi?.value ?? null} muted={low} name="Duel win" />
                        </td>
                        <td>
                          <RateCell rate={hs} reference={headshotKpi?.value ?? null} muted={low} name="Headshot rate" />
                          {coverage ? <span className="aim-headshot-coverage">{coverage}</span> : null}
                        </td>
                        <td className="num">{deg(row.medianAbsErrorDeg)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="aim-footnote">Blue dot = estimated rate, horizontal band = 90% credible interval, dashed vertical line = your overall rate. Raw counts use the group denominator in the header. “Median |error|” is degrees at contact. Dimmed rows fall below the minimum sample size.</p>
            </div>
          ) : (
            <p className="aim-empty">
              {breakdown?.key === 'role'
                ? 'Peek role (peeker / holder) needs contact detection at ~27 Hz; it appears once the engine provides it.'
                : 'No fights in this group yet.'}
            </p>
          )}
        </section>

        <section className="aim-section" aria-labelledby="aim-locked-title">
          <header className="aim-section__head">
            <div>
              <p className="eyebrow">Not measured yet</p>
              <h3 id="aim-locked-title">Unlocks as more of the replay is decoded</h3>
            </div>
          </header>
          <ul className="aim-locked">
            {data.locked.map((l) => (
              <li key={l.tier} className="aim-locked__card">
                <span className="aim-locked__icon"><LockIcon /></span>
                <div>
                  <span className="aim-locked__tier">Tier {l.tier}</span>
                  <h4>{l.label}</h4>
                  <p>{l.reason}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <dialog ref={browseDialog} className="aim-dialog" aria-labelledby="aim-browse-title"
        onClose={() => { setBrowseOpen(false); browseTrigger.current?.focus(); }}>
        <header className="aim-dialog__head">
          <div>
            <p className="eyebrow">Match library</p>
            <h2 id="aim-browse-title">Choose a match to review</h2>
          </div>
          <button type="button" className="btn btn--ghost" onClick={closeBrowse}>Close</button>
        </header>
        <p className="aim-muted">{data.recent.length} {data.recent.length === 1 ? 'match' : 'matches'} in the current filters.</p>
        {data.recent.length === 0 ? (
          <p className="aim-empty">No matches in this range. Widen the time range or pick another map.</p>
        ) : (
          <ul className="aim-matches">
            {data.recent.map((m) => (
              <li key={m.matchId}>
                <a className="aim-match-card" href={aimHref({ view: 'match', matchId: m.matchId, player: perspective })}>
                  <span className="aim-match-card__thumb" aria-hidden="true">
                    <img src={mapThumb(m.map)} alt="" loading="lazy" />
                    <span className={`aim-result aim-result--${m.won === true ? 'win' : m.won === false ? 'loss' : 'unknown'}`}>
                      {m.won === true ? 'WIN' : m.won === false ? 'LOSS' : '?'}
                    </span>
                  </span>
                  <span className="aim-match-card__body">
                    <span className="aim-match-card__top">
                      <strong>{mapLabel(m.map, m.mapName)}</strong>
                      <span className="aim-score">{m.score ? `${m.score.us}–${m.score.them}` : '—'}</span>
                    </span>
                    <span className="aim-match-card__date">{relativeDay(m.playedAt)} · {dateLabel(m.playedAt, true)}</span>
                    <span className="aim-match-card__stats">
                      <span><b>{m.rawKills ?? m.kills}</b>/<b>{m.rawDeaths ?? m.deaths}</b> K/D</span>
                      {m.duelTotal ? <span>{m.duelWins} of {m.duelTotal} duels won</span> : null}
                      <ValidationChip validation={m.validation} />
                      <span>{m.headshots} HS</span>
                    </span>
                    {m.headshot && headshotCoverage(m.headshot) ? <span className="aim-headshot-coverage">{headshotCoverage(m.headshot)}</span> : null}
                    {m.headline ? <span className="aim-match-card__headline">{m.headline}</span> : null}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </div>
  );
}

function plotDirectionText(summary: { medianHead: number | null; medianVertical: number | null }): string {
  const parts: string[] = [];
  if (summary.medianHead != null) {
    parts.push(Math.abs(summary.medianHead) <= 0.15 ? 'left/right median near centre'
      : `left/right median ${Math.abs(summary.medianHead).toFixed(2)} heads ${summary.medianHead > 0 ? 'right' : 'left'}`);
  }
  if (summary.medianVertical != null) {
    parts.push(Math.abs(summary.medianVertical) <= 0.15 ? 'vertical median near level'
      : `vertical median ${Math.abs(summary.medianVertical).toFixed(2)} heads ${summary.medianVertical > 0 ? 'high' : 'low'}`);
  }
  return parts.join(' ? ') || 'no finite median';
}

/** Posterior point estimate with its interval; the raw count is a separate label, never plotted. */
function RateCell({ rate, reference, muted, name }: { rate: RateInterval | null; reference: number | null; muted: boolean; name: string }) {
  const n = rate?.known ?? rate?.n ?? 0;
  const estimate = n > 0 ? rate?.value ?? rate?.mean ?? null : null;
  const raw = n > 0 && rate?.successes != null ? `${rate.successes}/${n}` : `–/${n}`;
  return (
    <span className="aim-cell-bar">
      <span className="aim-cell-bar__val">
        {pct(estimate)}
        <span className="aim-n aim-cell-bar__raw" title={`Raw count: ${raw}`}>{raw}</span>
      </span>
      <IntervalBar value={estimate} lo={rate?.lo ?? null} hi={rate?.hi ?? null} reference={reference} muted={muted}
        label={`${name} estimate ${pct(estimate)}, 90% interval ${pct(rate?.lo)} to ${pct(rate?.hi)}, raw ${raw}`} />
    </span>
  );
}

function shortLabel(key: string, fallback: string) {
  return (
    ({
      duel_win: 'Duels',
      headshot_rate: 'Headshots',
      facing_at_death: 'Facing',
      abs_horizontal_error_deg: 'Error',
      time_to_align_ms: 'Align',
      opening_duel_win: 'Openers',
    } as Record<string, string>)[key] ?? fallback
  );
}

function biasVerdict(v: string, vertical = false) {
  if (v === 'left') return 'You tend to aim left of targets';
  if (v === 'right') return 'You tend to aim right of targets';
  if (v === 'high') return 'Estimated aim tends high';
  if (v === 'low') return 'Estimated aim tends low';
  if (v === 'none') return vertical ? 'No consistent high/low bias' : 'No consistent left/right bias';
  return 'Not enough evidence for a verdict';
}

function BiasMeter({ median, lo, hi, vertical }: { median: number | null; lo: number | null; hi: number | null; vertical?: boolean }) {
  const r = Math.max(3, Math.ceil(Math.max(Math.abs(lo ?? 0), Math.abs(hi ?? 0), Math.abs(median ?? 0))));
  const pos = (v: number) => `${50 + (v / r) * 46}%`;
  return (
    <>
    <div className="aim-biasmeter" aria-hidden="true">
      <span className="aim-biasmeter__head" style={{ left: pos(-0.5), right: `calc(100% - ${pos(0.5)})` }} />
      {lo !== null && hi !== null ? (
        <span className="aim-biasmeter__range" style={{ left: pos(lo), right: `calc(100% - ${pos(hi)})` }} />
      ) : null}
      {median !== null ? <span className="aim-biasmeter__dot" style={{ left: pos(median) }} /> : null}
      <span className="aim-biasmeter__l">{vertical ? 'Low' : 'L'}</span>
      <span className="aim-biasmeter__r">{vertical ? 'High' : 'R'}</span>
    </div>
    <p className="aim-biasmeter__legend">Green band: within half a head-width of center (reference only). Blue dot: median. Blue line: 90% interval when available.</p>
    </>
  );
}

function KpiCard({ kpi, minN, active, onSelect }: { kpi: Kpi; minN?: number; active: boolean; onSelect: () => void }) {
  const better = higherIsBetter(kpi.key);
  const values = kpi.rolling?.map((p) => p.value) ?? matchRolling(kpi.trend);
  const min = minN ?? 1;
  const coverage = headshotCoverage(kpi);
  let delta: number | null = null;
  if (kpi.rolling) {
    const last = kpi.rolling[kpi.rolling.length - 1];
    const baseline = [...kpi.rolling].reverse().find((p) => last && p.index <= last.index - last.n && p.n >= min && p.value != null);
    if (last?.value != null && last.n >= min && baseline?.value != null) delta = last.value - baseline.value;
  } else if (kpi.trend.length >= 4) {
    const recent = weightedTrend(kpi.trend.slice(-3));
    const before = weightedTrend(kpi.trend.slice(0, -3));
    if (recent !== null && before !== null) delta = recent - before;
  }
  const zero = delta !== null && Math.abs(delta) < (kpi.unit === '%' ? 0.005 : kpi.unit === 'deg' ? 0.05 : 0.5);
  const deltaTone = zero ? 'none' : (better ? delta! > 0 : delta! < 0) ? 'good' : 'bad';
  const deltaText =
    delta === null
      ? null
      : zero ? 'No change' : kpi.unit === '%'
        ? `${delta > 0 ? '+' : '−'}${Math.abs(delta * 100).toFixed(0)} pts`
        : kpi.unit === 'deg'
          ? `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}°`
          : `${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta))} ms`;
  const unavailable = kpi.value === null;
  return (
    <article className={`aim-card aim-kpi aim-kpi--selectable${active ? ' is-active' : ''}${unavailable ? ' is-unavailable' : ''}`}>
      <button type="button" className="aim-kpi__open" onClick={onSelect} aria-pressed={active} aria-label={`Show ${kpi.label} trend`} />
      <header className="aim-kpi__head">
        <h3>{kpi.label}</h3>
        <InfoTip label={`About ${kpi.label}`}>{KPI_HELP[kpi.key] ?? kpi.label}</InfoTip>
      </header>
      {coverage ? <p className="aim-headshot-coverage">{coverage}</p> : kpi.eligible !== undefined &&
        <p className="aim-headshot-coverage">{kpi.n} of {kpi.eligible} {kpi.key === 'facing_at_death' ? 'deaths' : 'duels'} measured</p>}
      {unavailable ? (
        <>
          <p className="aim-kpi__value aim-kpi__value--na">
            <LockIcon className="aim-kpi__lock" /> Not measured
          </p>
          <p className="aim-kpi__reason">{kpi.reason ?? 'Needs data the replay does not provide yet.'}</p>
        </>
      ) : (
        <>
          <p className="aim-kpi__value">{kpiValue(kpi)}</p>
          <p className="aim-kpi__meta">
            {intervalText(kpi) ? <span title="90% credible interval">90% {intervalText(kpi)}</span> : null}
            <span className="aim-n">n = {kpi.n}</span>
          </p>
          <div className="aim-kpi__foot">
            <div className="aim-kpi__spark">
              <Sparkline points={values} lowerIsBetter={!better} domain={kpi.unit === '%' ? [0, 1] : undefined} />
            </div>
            {deltaText ? (
                 <span className={`aim-delta aim-delta--${deltaTone}`} title={kpi.rolling ? 'Latest rolling window vs the preceding non-overlapping window' : 'Last 3 matches vs earlier matches'}>
                   <span aria-hidden="true">{zero ? '0' : delta! > 0 ? 'up' : 'down'}</span> {deltaText}
                   <span className="aim-delta__sub">{kpi.rolling ? 'rolling' : 'last 3'}</span>
              </span>
            ) : (
              <span className="aim-delta aim-delta--none">{kpi.rolling ? 'needs two windows' : 'needs two measured periods'}</span>
            )}
          </div>
        </>
      )}
    </article>
  );
}
