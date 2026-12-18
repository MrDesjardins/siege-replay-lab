import { useEffect, useMemo, useState } from 'react';
import { fetchSetupsIndex, fetchSetupsMap } from '../api';
import { getMap3D } from '../aim/data';
import type { Map3D } from '../aim/types';
import { gadgetIcon } from '../lib/gadgetIcons';
import { blueprintMap } from '../lib/blueprintMaps';
import { planSvg, planView } from '../lib/vectorPlan';
import {
  NO_FILTERS, UNPLACED, defaultFloor, filterPoints, isOffPlan, labelCounts, parseSetupsHash, sampleText, setupsHref,
  sideCounts, siteCounts, spots,
  type SetupFilters, type SetupPhase, type SetupSide, type Spot, type SetupsIndex, type SetupsMap,
} from '../lib/typicalSetups';
import { useLightScheme } from '../lib/usePlanArt';
import './TypicalSetups.css';

const errorText = (e: unknown) => (e instanceof Error && e.message) || String(e);

type Load<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T };

/** Tentative gadget placements pooled from public league rounds. Desktop first. */
export default function TypicalSetups({ hash }: { hash: string }) {
  const [index, setIndex] = useState<Load<SetupsIndex>>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    fetchSetupsIndex().then(
      data => live && setIndex({ state: 'ready', data }),
      e => live && setIndex({ state: 'error', message: errorText(e) }));
    return () => { live = false; };
  }, []);
  const requested = parseSetupsHash(hash).map;
  const maps = index.state === 'ready' ? index.data.maps : [];
  const slug = requested && maps.some(m => m.slug === requested) ? requested : maps[0]?.slug ?? null;

  return <div className="setups-page">
    <header className="setups-head">
      <div>
        <p className="eyebrow">Public league rounds · tentative</p>
        <h1>Typical setups</h1>
        <p className="setups-lede">
          Where roster-linked gadget records first carried a position in pro-league round files saved on this
          computer. These are observations, not recommendations: a label is a guess from the record layout and
          the operator on the roster. A mark may be hidden by filters or below the round threshold.
        </p>
      </div>
    </header>
    {index.state === 'loading' && <p role="status">Loading…</p>}
    {index.state === 'error' && <p role="alert" className="setups-empty">{index.message}</p>}
    {index.state === 'ready' && index.data.status === 'unavailable' && <Unavailable index={index.data} />}
    {index.state === 'ready' && index.data.status !== 'unavailable' && <>
      {index.data.status === 'stale' && <p className="setups-banner" role="status">{index.data.reason}</p>}
      <label className="setups-map">Map <select value={slug ?? ''} onChange={e => { window.location.hash = setupsHref(e.target.value); }}>
        {maps.map(m => <option key={m.slug} value={m.slug}>
          {m.title} · {m.points.toLocaleString('en-US')} observations · {m.rounds.toLocaleString('en-US')} round files
        </option>)}
      </select></label>
      {index.data.totals && <p className="setups-coverage" aria-label="Public corpus coverage">
        {index.data.totals.attempted.toLocaleString('en-US')} round files attempted
        {' · '}{index.data.totals.rounds.toLocaleString('en-US')} read successfully
        {' · '}{index.data.totals.failed.toLocaleString('en-US')} failed
        {index.data.totals.duplicate > 0 && <> · {index.data.totals.duplicate.toLocaleString('en-US')} duplicate recordings skipped</>}
      </p>}
      {slug ? <MapView key={slug} slug={slug} /> : <p className="setups-empty">No map has any observation.</p>}
      <Limits limits={index.data.limits} builtAt={index.data.builtAt} source={index.data.source} />
    </>}
  </div>;
}

function Unavailable({ index }: { index: SetupsIndex }) {
  return <section className="setups-empty" aria-labelledby="setups-empty-title">
    <h2 id="setups-empty-title">No typical-setups data on this computer</h2>
    <p>{index.reason}</p>
    <p>This view needs the public league replay collection, which is not part of the app and is not
      downloaded for you. Your own matches are unaffected and never appear here.</p>
    <Limits limits={index.limits} />
  </section>;
}

function Limits({ limits, builtAt, source }: { limits: string[]; builtAt?: string; source?: string }) {
  return <details className="setups-limits">
    <summary>What this does and does not show</summary>
    <ul>{limits.map(l => <li key={l}>{l}</li>)}</ul>
    {(builtAt || source) && <p>{source}{builtAt ? ` · built ${builtAt.slice(0, 10)}` : ''}</p>}
  </details>;
}

const SIDES: [SetupSide | 'any', string][] = [['any', 'Both sides'], ['attack', 'Attack'], ['defense', 'Defense']];
const PHASES: [SetupPhase | 'any', string][] = [['any', 'Any time'], ['prep', 'Prep (first 45 s)'], ['action', 'Action']];

function MapView({ slug }: { slug: string }) {
  const [load, setLoad] = useState<Load<SetupsMap>>({ state: 'loading' });
  const [geometry, setGeometry] = useState<Map3D | null>(null);
  const [filters, setFilters] = useState<SetupFilters>(NO_FILTERS);
  const [selected, setSelected] = useState<string | null>(null);
  const [minRounds, setMinRounds] = useState(2);
  const [dots, setDots] = useState(false);
  const light = useLightScheme();
  useEffect(() => {
    let live = true;
    fetchSetupsMap(slug).then(
      data => live && setLoad({ state: 'ready', data }),
      e => live && setLoad({ state: 'error', message: errorText(e) }));
    getMap3D(slug).then(m => live && setGeometry(m), () => live && setGeometry(null));
    return () => { live = false; };
  }, [slug]);

  const data = load.state === 'ready' ? load.data : null;
  const all = data?.points ?? [];
  const floors = data?.floors ?? [];
  // Open on the floor with the most observations, or Off plan when nothing is placed.
  const floor = filters.floor ?? defaultFloor(all, floors);
  const unplaced = all.filter(isOffPlan).length;
  // Counts on the floor tabs and kind chips follow the other filters, including the effective floor.
  const without = (patch: Partial<SetupFilters>) => filterPoints(all, { ...filters, floor, ...patch });
  const visible = useMemo(() => filterPoints(all, { ...filters, floor }), [all, filters, floor]);
  const clusters = useMemo(() => spots(visible, 2), [visible]);
  // Off-plan points have no canvas or dots, so the round threshold must not hide them.
  const ranked = floor === UNPLACED ? clusters : clusters.filter(s => s.rounds >= minRounds);
  const sites = Object.keys(data?.sites ?? {});

  const vector = useMemo(() => {
    if (!geometry || floor === null || floor === UNPLACED) return null;
    const i = geometry.floors.findIndex(f => f.name === floor);
    const svg = i < 0 ? null : planSvg(geometry, i, { title: data?.title, light });
    return svg ? { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, view: planView(geometry) } : null;
  }, [geometry, floor, light, data?.title]);
  const sheet = blueprintMap(slug)?.sheets.find(s => s.floor === floor)?.sheet;
  const view = vector?.view ?? [0, 0, 1600, 900];

  if (load.state === 'loading') return <p role="status">Loading {slug}…</p>;
  if (load.state === 'error') return <p role="alert" className="setups-empty">{load.message}</p>;
  if (!data || data.status === 'unavailable') return <Unavailable index={{ ...(data as unknown as SetupsIndex), maps: [] }} />;

  const toggleLabel = (label: string) => setFilters(f => {
    const labels = new Set(f.labels);
    if (!labels.delete(label)) labels.add(label);
    return { ...f, labels };
  });
  const pick = ranked.find(s => s.key === selected) ?? null;

  return <div className="setups-grid">
    <section className="panel setups-plan" aria-label={`${data.title} plan with observed placements`}>
      <div className="setups-sample" role="status">
        <strong>{sampleText(visible, data.rounds)}</strong> on {floor === UNPLACED ? 'Off plan' : floor === null ? 'no floor' : `floor ${floor}`}
        {' · '}{sampleText(all, data.rounds)} on the whole map
      </div>
      {data.status === 'stale' && <p className="setups-banner" role="status">{data.reason}</p>}
      <p className="setups-coverage" aria-label="Map coverage">
        {data.rounds?.toLocaleString('en-US')} round files read successfully for this map
        {data.timedRounds !== undefined && <> · {data.timedRounds.toLocaleString('en-US')} with a usable clock</>}
        {data.roundsWithPoints !== undefined && <> · {data.roundsWithPoints.toLocaleString('en-US')} with at least one observation</>}
      </p>
      <div className="floor-tabs" role="group" aria-label="Floor">
        {floors.map(name => <button type="button" key={name} className={`floor-tab${floor === name ? ' is-active' : ''}`}
          aria-pressed={floor === name} onClick={() => setFilters(f => ({ ...f, floor: name }))}>
          {name} <small>{without({ floor: name }).length}</small></button>)}
        {unplaced > 0 && <button type="button" className={`floor-tab${floor === UNPLACED ? ' is-active' : ''}`}
          aria-pressed={floor === UNPLACED} title="No registered floor band or sheet position holds these points"
          onClick={() => setFilters(f => ({ ...f, floor: UNPLACED }))}>Off plan <small>{without({ floor: UNPLACED }).length}</small></button>}
      </div>
      {floor === UNPLACED ? <p className="setups-empty">These observations fall outside every registered floor band or
        the map sheet, or this map has no registered plan, so they have no place on the plan. All are listed on the right
        regardless of the round threshold.</p> :
        floor === null ? <p className="setups-empty">No observations on this map.</p> :
        <div className="setups-canvas">
          <img src={vector?.src ?? `/blueprints/${slug}-${sheet ?? 1}.jpg`} alt={`${data.title} ${floor} plan`} draggable={false} />
          <svg viewBox={view.join(' ')} preserveAspectRatio="xMidYMid meet" role="img"
            aria-label={`${ranked.length} spots on ${floor}`}>
            {dots && visible.filter(p => p.u !== null).map((p, i) =>
              <circle key={i} cx={p.u!} cy={p.v!} r={3} className="setups-dot" />)}
            {ranked.filter(s => s.u !== null).map(s => <SpotMark key={s.key} spot={s} selected={s.key === selected}
              onSelect={() => setSelected(s.key === selected ? null : s.key)} />)}
          </svg>
        </div>}
      {floor !== null && floor !== UNPLACED && <div className="setups-legend">
        <label>Show spots seen in at least <select value={minRounds} onChange={e => setMinRounds(Number(e.target.value))}>
          {[1, 2, 3, 5, 8].map(n => <option key={n} value={n}>{n} round file{n === 1 ? '' : 's'}</option>)}</select></label>
        <label><input type="checkbox" checked={dots} onChange={e => setDots(e.target.checked)} /> Every plotted observation</label>
        <span>Circle size = round files with something in the same 2 m cell. Icon = most common tentative label there.</span>
      </div>}
    </section>

    <aside className="setups-side">
      <fieldset className="setups-filters">
        <legend>Filter</legend>
        <div role="group" aria-label="Tentative kind" className="setups-chips">
          {labelCounts(without({ labels: new Set() }), filters.labels).map(([label, n]) =>
            <button type="button" key={label} aria-pressed={filters.labels.has(label)} onClick={() => toggleLabel(label)}>
              <GadgetGlyph label={label} /> {label} <small>{n}</small></button>)}
        </div>
        <label>Side <select value={filters.side ?? ''} onChange={e => setFilters(f => ({ ...f, side: e.target.value as SetupSide | 'any' }))}>
          {SIDES.map(([v, t]) => <option key={v} value={v ?? ''}>{t}</option>)}</select></label>
        <label>Time <select value={filters.phase} onChange={e => setFilters(f => ({ ...f, phase: e.target.value as SetupPhase | 'any' }))}>
          {PHASES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        {sites.length > 0 && <label>Bomb site (parser label) <select value={filters.site} onChange={e => setFilters(f => ({ ...f, site: e.target.value }))}>
          <option value="any">Every site</option>
          {sites.map(s => <option key={s} value={s}>{s} ({data.sites![s]} round files)</option>)}</select></label>}
        <button type="button" className="btn btn--ghost btn--compact" onClick={() => { setFilters(NO_FILTERS); setSelected(null); }}>Clear filters</button>
      </fieldset>
      <section aria-label="Most repeated spots">
        <h2>Most repeated spots</h2>
        {ranked.length === 0 ? <p className="setups-empty">
          {visible.length === 0 ? 'No observation matches these filters.' :
            floor === UNPLACED ? 'No off-plan observation matches these filters.' :
            `No spot repeats in ${minRounds} or more round files. Lower the threshold above.`}
        </p> : <ol className="setups-list">
          {(floor === UNPLACED ? ranked : ranked.slice(0, 40)).map(s => <li key={s.key}>
            <button type="button" aria-pressed={s.key === selected} onClick={() => setSelected(s.key === selected ? null : s.key)}>
              <GadgetGlyph label={s.label} />
              <span><strong>{s.label}</strong> · {s.floor ?? 'off plan'}
                <small> {s.rounds} of {data.rounds} round files · {s.count} observation{s.count === 1 ? '' : 's'}</small></span>
            </button>
          </li>)}
        </ol>}
        {pick && <SpotDetail spot={pick} rounds={data.rounds ?? 0} />}
      </section>
      <section className="setups-scope" aria-label="Build scope and coverage">
        <h2>Scope &amp; coverage</h2>
        <p>By side (observations): {sideCounts(all).map(([k, n]) => `${k} ${n}`).join(' · ') || 'none'}</p>
        <p>By bomb site (observations, parser labels): {siteCounts(all).map(([k, n]) => `${k} ${n}`).join(' · ') || 'none'}</p>
        <p className="setups-note">Bomb site strings come from the parser and may be localised or combined. The site filter keeps
          observations carrying that parser string; option counts are round files.</p>
        <ul className="setups-builds">
          {Object.entries(data.builds ?? {}).map(([build, c]) =>
            <li key={build}><strong>{build}</strong> {c.rounds} files · {c.timedRounds} timed · {c.roundsWithPoints} with observations · {c.points} observations</li>)}
        </ul>
        <p className="setups-note">Round files are not independent matches: a restarted round or a second recording counts as another file.</p>
      </section>
    </aside>
  </div>;
}

function GadgetGlyph({ label, size = 16 }: { label: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="setups-glyph">
    <path d={gadgetIcon(label).path} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function SpotMark({ spot, selected, onSelect }: { spot: Spot; selected: boolean; onSelect: () => void }) {
  const r = 9 + 5 * Math.sqrt(spot.rounds);
  return <g className={`setups-spot${selected ? ' is-selected' : ''}`} transform={`translate(${spot.u} ${spot.v})`}
    onClick={onSelect} role="button" tabIndex={0} aria-pressed={selected}
    aria-label={`${spot.label} spot, ${spot.rounds} round files`}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}>
    <title>{`${spot.label} · ${spot.rounds} round files · ${spot.count} observations`}</title>
    <circle r={r} className="setups-heat" />
    <g transform="translate(-9 -9) scale(.75)"><path d={gadgetIcon(spot.label).path} className="setups-icon" /></g>
  </g>;
}

function SpotDetail({ spot, rounds }: { spot: Spot; rounds: number }) {
  const list = (counts: Record<string, number>) => Object.entries(counts).sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}`).join(', ');
  const sides = spot.points.reduce<Record<string, number>>((m, p) => { const k = p.side ?? 'unknown'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const sites = spot.points.reduce<Record<string, number>>((m, p) => { const k = p.site ?? 'unknown'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const times = spot.points.map(p => p.t).sort((a, b) => a - b);
  return <div className="setups-detail" role="status">
    <p><strong>{spot.rounds} of {rounds} round files</strong> · {spot.count} observations in one 2 m cell</p>
    <p>Labels: {list(spot.labels)}</p>
    <p>Operators: {list(spot.operators)}</p>
    <p>Side: {list(sides)} · Bomb site: {list(sites)}</p>
    <p>First roster-linked position {times[0]?.toFixed(0)}–{times[times.length - 1]?.toFixed(0)} s into the round</p>
    <p className="setups-note">Position is the first positioned record whose roster reference resolved to one player.
      It does not show that the device stayed, worked or was seen.</p>
  </div>;
}
