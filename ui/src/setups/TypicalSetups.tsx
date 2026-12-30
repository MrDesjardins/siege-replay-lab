import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchSetupsMap, fetchSetupsOverview, startSetups } from '../api';
import { getMap3D } from '../aim/data';
import type { Map3D } from '../aim/types';
import { blueprintMap } from '../lib/blueprintMaps';
import { gadgetIcon } from '../lib/gadgetIcons';
import {
  NO_FILTERS, UNPLACED, defaultFloor, filterPoints, gapNotes, isMixed, isPlacement, labelCounts, operatorText,
  parseSetupsHash, pointFloor, readRounds, sampleText, setupsHref, sortedCounts, spotText, spots,
  type SetupFilters, type SetupPhase, type SetupSide, type SetupsMap, type SetupsOverview, type Spot,
} from '../lib/typicalSetups';
import { useLightScheme } from '../lib/usePlanArt';
import { planSvg, planView } from '../lib/vectorPlan';
import './TypicalSetups.css';

const POLL_MS = 2500;
const errorText = (e: unknown) => (e instanceof Error && e.message) || String(e);
const count = (n: number) => n.toLocaleString('en-US');

/** Tentative gadget records pooled per map from the saved replays. */
export default function TypicalSetups({ hash }: { hash: string }) {
  const [overview, setOverview] = useState<SetupsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await fetchSetupsOverview();
      if (ticket === latest.current) { setOverview(next); setError(null); }
    } catch (failure) {
      if (ticket === latest.current) setError(errorText(failure));
    }
  }, []);
  useEffect(() => {
    void load();
    return () => { latest.current += 1; };
  }, [load]);
  const running = overview?.job.state === 'running';
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, load]);

  const analyse = async () => {
    setStarting(true);
    try {
      await startSetups();
      await load();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setStarting(false);
    }
  };

  const requested = parseSetupsHash(hash).map;
  const maps = overview?.maps ?? [];
  // Keep the first map shown: the busiest one changes while the walk runs.
  const [first, setFirst] = useState<string | null>(null);
  const busiest = maps[0]?.slug ?? null;
  useEffect(() => { if (busiest) setFirst(current => current ?? busiest); }, [busiest]);
  const slug = requested ?? (maps.some(m => m.slug === first) ? first : busiest);
  const entry = maps.find(m => m.slug === slug);

  return <div className="setups-page">
    <header>
      <p className="eyebrow">Your saved replays · tentative</p>
      <h1>Typical setups</h1>
      <p className="setups-lede">
        Where gadget records were first read in the replays in your replay folder, pooled by map. A label is a
        guess from the record layout and the operator on the roster. This shows what was seen, not what to do.
      </p>
    </header>
    {error && <p role="alert" className="setups-empty">Typical setups failed: {error}{' '}
      <button type="button" className="btn btn--ghost btn--compact" onClick={() => void load()}>Retry</button></p>}
    {!overview && !error && <p role="status">Loading typical setups…</p>}
    {overview && <>
      <Coverage overview={overview} starting={starting} onAnalyse={() => void analyse()} />
      {maps.length > 0 && <label className="setups-map">Map <select value={slug ?? ''}
        onChange={e => { window.location.hash = setupsHref(e.target.value); }}>
        {!entry && slug && <option value={slug}>{blueprintMap(slug)?.title ?? slug} · no analysed rounds</option>}
        {maps.map(m => <option key={m.slug} value={m.slug}>
          {m.title} · {count(m.placements)} placements · {count(m.readRounds)} read rounds
        </option>)}
      </select></label>}
      {entry ? <MapView key={entry.slug} slug={entry.slug} version={`${entry.rounds}:${entry.readRounds}:${entry.points}`} />
        : <p className="setups-empty">{maps.length
          ? `No analysed round is on ${blueprintMap(slug ?? '')?.title ?? slug}. Choose another map.`
          : running ? 'Nothing is counted yet. The map appears when the first match is read.'
          : overview.matches.pending ? 'Nothing is counted yet. Press Analyse to read your replays.'
            : 'Nothing to show: no round in your replay folder could be identified and placed on a map.'}</p>}
      <details className="setups-limits">
        <summary>What this does and does not show</summary>
        <ul>{overview.limits.map(line => <li key={line}>{line}</li>)}</ul>
      </details>
    </>}
  </div>;
}

function Coverage({ overview, starting, onAnalyse }: { overview: SetupsOverview; starting: boolean; onAnalyse: () => void }) {
  const { matches, rounds, job, unidentified, excludedFiles } = overview;
  const running = job.state === 'running';
  const failures = job.errorCount ?? job.errors.length;
  const gaps = gapNotes(overview);
  return <section className="setups-coverage" aria-label="Library coverage">
    <p data-testid="setups-coverage">
      <strong>{count(rounds.readRounds)} read rounds</strong> from {count(rounds.matches)} matches
      {' · '}{count(matches.analysed)} of {count(matches.total)} identified matches analysed
      {(matches.pending > 0 || unidentified.pending > 0 || failures > 0) && !running &&
        <button type="button" className="btn btn--compact" disabled={starting} onClick={onAnalyse}>
          {starting ? 'Starting…' : 'Analyse'}</button>}
    </p>
    {running && <p role="status"><span className="spinner" aria-hidden="true" /> Analysing {count(job.done)} of {count(job.total)} match folders.
      Counts grow as each one finishes.</p>}
    {!running && failures > 0 && <div role="alert" className="setups-errors">
      <p>{count(failures)} read {failures === 1 ? 'failure' : 'failures'} in the last run. Analyse tries again.</p>
      <ul>{job.errors.map((item, index) => <li key={`${item.matchId}:${index}`}>{item.name}: {item.reason}</li>)}
        {failures > job.errors.length && <li>and {count(failures - job.errors.length)} more</li>}</ul>
    </div>}
    {gaps.length > 0 && <details className="setups-gaps">
      <summary data-testid="setups-gaps">Not counted: {gaps.join(' · ')}</summary>
      <ul>
        {matches.excluded.map(item => <li key={item.matchId}>{item.name}: {item.reason}</li>)}
        {excludedFiles.map(item => <li key={`${item.matchId}:${item.file}`}>{item.name} {item.file}: {item.reason}</li>)}
        {unidentified.files.map(item => <li key={`${item.matchId}:${item.file}`}>{item.name} {item.file}: the header does not identify the match and round.</li>)}
      </ul>
    </details>}
  </section>;
}

const SIDES: [SetupSide | 'any', string][] = [['any', 'Both sides'], ['attack', 'Attack'], ['defense', 'Defense']];
const PHASES: [SetupPhase | 'any', string][] = [['any', 'Any time'], ['prep', 'Prep (first 45 s)'], ['action', 'Action']];

function MapView({ slug, version }: { slug: string; version: string }) {
  const [data, setData] = useState<SetupsMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [geometry, setGeometry] = useState<Map3D | null>(null);
  const [filters, setFilters] = useState<SetupFilters>(NO_FILTERS);
  const [selected, setSelected] = useState<string | null>(null);
  const [minRounds, setMinRounds] = useState(2);
  const light = useLightScheme();
  useEffect(() => {
    let live = true;
    fetchSetupsMap(slug).then(
      next => { if (live) { setData(next); setError(null); } },
      failure => live && setError(errorText(failure)));
    return () => { live = false; };
  }, [slug, version, attempt]);
  useEffect(() => {
    let live = true;
    getMap3D(slug).then(map => live && setGeometry(map), () => live && setGeometry(null));
    return () => { live = false; };
  }, [slug]);

  const all = data?.points ?? [];
  const floors = data?.floors ?? [];
  const floor = filters.floor ?? defaultFloor(filterPoints(all, filters), floors);
  // Counts on the floor tabs and kind chips follow the other filters.
  const without = (patch: Partial<SetupFilters>) => filterPoints(all, { ...filters, floor, ...patch });
  const visible = without({});
  const clusters = spots(visible);
  // Off-plan points are only listed, so the repeat threshold must not hide them.
  const ranked = floor === UNPLACED ? clusters : clusters.filter(s => s.rounds >= minRounds);
  const offPlan = all.filter(p => pointFloor(p) === null).length;

  const plan = useMemo(() => {
    if (!geometry || floor === UNPLACED) return null;
    const index = geometry.floors.findIndex(f => f.name === floor);
    const svg = index < 0 ? null : planSvg(geometry, index, { title: data?.title, light });
    return svg ? { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, view: planView(geometry) } : null;
  }, [geometry, floor, light, data?.title]);

  if (error) return <p role="alert" className="setups-empty">{error}{' '}
    <button type="button" className="btn btn--ghost btn--compact" onClick={() => { setError(null); setAttempt(n => n + 1); }}>Retry</button></p>;
  if (!data) return <p role="status">Loading the map…</p>;

  const sheet = blueprintMap(slug)?.sheets.find(s => s.floor === floor)?.sheet;
  const total = readRounds(data, filters.site);
  const sites = sortedCounts(data.sites);
  const pick = ranked.find(s => s.key === selected) ?? null;
  // The vector plan frames the building, so a far point can fall outside the drawing.
  const [left, top, width, height] = plan?.view ?? [0, 0, 1600, 900];
  const offFrame = floor === UNPLACED ? 0 : ranked.filter(s =>
    (s.u as number) < left || (s.u as number) > left + width || (s.v as number) < top || (s.v as number) > top + height).length;
  const toggleLabel = (label: string) => setFilters(f => {
    const labels = new Set(f.labels);
    if (!labels.delete(label)) labels.add(label);
    return { ...f, labels };
  });
  const unread = data.rounds - data.readRounds;

  return <div className="setups-grid">
    <section className="panel setups-plan" aria-label={`${data.title} plan with observed records`}>
      <p className="setups-sample" role="status">
        <strong>{sampleText(visible, total)}</strong> {floor === UNPLACED ? 'off plan' : `on floor ${floor}`}
        {' · '}{count(data.matches)} matches
        {unread > 0 && <> · {count(unread)} more {unread === 1 ? 'round' : 'rounds'} on this map not read</>}
      </p>
      {data.registration === null && <p className="setups-empty">This map has no registered plan, so its points cannot be drawn.</p>}
      {data.registration === 'approximate' && <p className="setups-note">This map’s plan alignment is approximate.</p>}
      <div className="floor-tabs" role="group" aria-label="Floor">
        {floors.map(name => <button type="button" key={name} className={`floor-tab${floor === name ? ' is-active' : ''}`}
          aria-pressed={floor === name} onClick={() => setFilters(f => ({ ...f, floor: name }))}>
          {name} <small>{without({ floor: name }).length}</small></button>)}
        {offPlan > 0 && <button type="button" className={`floor-tab${floor === UNPLACED ? ' is-active' : ''}`}
          aria-pressed={floor === UNPLACED} title="No registered floor band or sheet position holds these points"
          onClick={() => setFilters(f => ({ ...f, floor: UNPLACED }))}>Off plan <small>{without({ floor: UNPLACED }).length}</small></button>}
      </div>
      {floor === UNPLACED ? <p className="setups-empty">These points fall outside every registered floor or the map
        sheet, so they have no place on the plan. They are all listed, whatever the repeat threshold.</p>
        : !plan && sheet === undefined ? <p className="setups-empty">There is no plan drawing for this floor. Its spots are listed.</p>
        : <div className="setups-canvas">
          <img src={plan?.src ?? `/blueprints/${slug}-${sheet}.jpg`} alt={`${data.title} ${floor} plan`} draggable={false} />
          <svg viewBox={(plan?.view ?? [0, 0, 1600, 900]).join(' ')} preserveAspectRatio="xMidYMid meet" role="group"
            aria-label={`${ranked.length} spots on ${floor}`}>
            {ranked.map(s => <SpotMark key={s.key} spot={s} total={total} selected={s.key === selected}
              onSelect={() => setSelected(s.key === selected ? null : s.key)} />)}
          </svg>
        </div>}
      {offFrame > 0 && <p className="setups-note" data-testid="setups-off-frame">
        {count(offFrame)} {offFrame === 1 ? 'spot' : 'spots'} on this floor {offFrame === 1 ? 'falls' : 'fall'} outside the drawn area. See the list.</p>}
      {floor !== UNPLACED && <div className="setups-legend">
        <label>Show spots seen in at least <select value={minRounds} onChange={e => setMinRounds(Number(e.target.value))}>
          {[1, 2, 3, 5, 8].map(n => <option key={n} value={n}>{n} round{n === 1 ? '' : 's'}</option>)}</select></label>
        <span>Circle size = rounds with any record in the same 2 m cell. Icon = the label seen there in the most rounds.</span>
      </div>}
    </section>

    <aside className="setups-side">
      <fieldset className="setups-filters">
        <legend>Filter</legend>
        <label className="setups-check"><input type="checkbox" checked={filters.thrown}
          onChange={e => setFilters(f => ({ ...f, thrown: e.target.checked,
            labels: e.target.checked ? f.labels : new Set([...f.labels].filter(isPlacement)) }))} />
          Include thrown items (first position, may be the thrower’s hand)</label>
        <div role="group" aria-label="Tentative kind" className="setups-chips">
          {labelCounts(without({ labels: new Set() }), filters.labels).map(([label, n]) =>
            <button type="button" key={label} aria-pressed={filters.labels.has(label)} onClick={() => toggleLabel(label)}>
              <GadgetGlyph label={label} /> {label} <small>{n}</small></button>)}
        </div>
        <label>Side <select value={filters.side ?? 'any'} onChange={e => setFilters(f => ({ ...f, side: e.target.value as SetupSide | 'any' }))}>
          {SIDES.map(([value, text]) => <option key={text} value={value ?? ''}>{text}</option>)}</select></label>
        <label>Time <select value={filters.phase} onChange={e => setFilters(f => ({ ...f, phase: e.target.value as SetupPhase | 'any' }))}>
          {PHASES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
        {sites.length > 0 && <label>Bomb site (parser text) <select value={filters.site} onChange={e => setFilters(f => ({ ...f, site: e.target.value }))}>
          <option value="any">Every site</option>
          {sites.map(([site, n]) => <option key={site} value={site}>{site} ({n} read rounds)</option>)}</select></label>}
        <button type="button" className="btn btn--ghost btn--compact" onClick={() => { setFilters(NO_FILTERS); setSelected(null); }}>Clear filters</button>
      </fieldset>
      <section aria-label="Most repeated spots">
        <h2>Most repeated spots</h2>
        {ranked.length === 0 ? <p className="setups-empty">
          {total === 0 ? 'No round on this map could be read, so nothing is known about its gadgets.'
            : visible.length === 0 ? 'No record matches these filters. That does not mean nothing was placed.'
              : `No spot repeats in ${minRounds} or more rounds. Lower the threshold under the plan.`}
        </p> : <ol className="setups-list">
          {(floor === UNPLACED ? ranked : ranked.slice(0, 40)).map(s => <li key={s.key}>
            <button type="button" aria-pressed={s.key === selected} onClick={() => setSelected(s.key === selected ? null : s.key)}>
              <GadgetGlyph label={s.label} />
              <span><strong>{spotText(s, total)}</strong>
                <small> {s.floor ?? 'off plan'} · {s.matches} match{s.matches === 1 ? '' : 'es'}</small></span>
            </button>
          </li>)}
        </ol>}
        {pick && <SpotDetail spot={pick} rounds={total} />}
      </section>
    </aside>
  </div>;
}

function GadgetGlyph({ label, size = 16 }: { label: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="setups-glyph">
    <path d={gadgetIcon(label).path} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function SpotMark({ spot, total, selected, onSelect }: { spot: Spot; total: number; selected: boolean; onSelect: () => void }) {
  if (spot.u === null || spot.v === null) return null;
  const summary = `${spotText(spot, total)} · ${spot.count} points`;
  return <g className={`setups-spot${selected ? ' is-selected' : ''}`} transform={`translate(${spot.u} ${spot.v})`}
    onClick={onSelect} role="button" tabIndex={0} aria-pressed={selected} aria-label={summary}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}>
    <title>{summary}</title>
    <circle r={9 + 5 * Math.sqrt(spot.rounds)} className="setups-heat" />
    <g transform="translate(-9 -9) scale(.75)"><path d={gadgetIcon(spot.label).path} className="setups-icon" /></g>
  </g>;
}

function SpotDetail({ spot, rounds }: { spot: Spot; rounds: number }) {
  const list = (counts: Record<string, number>) => sortedCounts(counts).map(([name, n]) => `${name} ${n}`).join(', ');
  const sides = spot.points.reduce<Record<string, number>>((out, p) => {
    const key = p.side ?? 'unknown';
    out[key] = (out[key] ?? 0) + 1;
    return out;
  }, {});
  const times = spot.points.map(p => p.t).sort((a, b) => a - b);
  return <div className="setups-detail" role="status">
    <p><strong>{isMixed(spot) ? 'Any record in ' : ''}{spot.rounds} of {rounds} rounds</strong> · {spot.matches} match{spot.matches === 1 ? '' : 'es'} · {spot.count} points in one 2 m cell</p>
    <p>Rounds per label: {list(spot.labels)}</p>
    <p>Points per operator: {list(spot.operators)}</p>
    <p>Points per side: {list(sides)}</p>
    <p>First read {times[0]?.toFixed(0)}–{times[times.length - 1]?.toFixed(0)} s into the round</p>
    {spot.points.some(p => operatorText(p) !== p.operator) &&
      <p className="setups-note">* Operator taken from the header role because the parser’s label differs.</p>}
  </div>;
}
