import { lazy, Suspense, useRef, useState } from 'react';
import { useMapNavigation } from '../lib/useMapNavigation';
import type { SpatialRoundData } from '../types';
import { buildFloorRuns } from '../lib/spatial';
import { sampleTrack } from '../lib/trackPlayback';
import { parseRegistration, type Registration } from '../lib/blueprintRegistration';
import {
  BLUEPRINT_MAPS,
  blueprintMap,
  blueprintSource,
  resolveBlueprintMap,
  type BlueprintMap,
} from '../lib/blueprintMaps';
import { OperatorIcon } from './OperatorIcon';
import { StanceGlyph } from './StanceGlyph';
import { stanceFromValue, stanceText } from '../lib/stance';
import './BlueprintView.css';

const BlueprintModel = lazy(() => import('./BlueprintModel'));

export function BlueprintView({ map, site, build, spatial, time, player, frozen = false }: {
  map?: string | null; site?: string | null; build?: string | null;
  spatial?: SpatialRoundData | null; time?: number | null; player?: string | null;
  frozen?: boolean;
}) {
  const resolved = resolveBlueprintMap(map, site);
  const [manual, setManual] = useState('');
  const entry = manual ? blueprintMap(manual) : resolved?.map ?? null;
  const hasOverride = !!manual && manual !== resolved?.map.slug;
  return <section className="panel blueprint" aria-labelledby="blueprint-title">
    <header className="panel__head panel__head--spread">
      <div><p className="eyebrow">Map reference</p><h2 id="blueprint-title">{entry?.title ?? 'Floor plans'}</h2></div>
      <label>Map <select value={manual} onChange={event => setManual(event.target.value)}>
        <option value="">From replay</option>
        {BLUEPRINT_MAPS.map((item) => <option value={item.slug} key={item.slug}>{item.title}</option>)}
      </select></label>
    </header>
    <p className="blueprint__site"><strong>Round site</strong> {site || 'Unavailable'}{hasOverride ? ' · Reference map overridden' : resolved?.inferred ? ' · Map inferred from replay ID or site' : ''}</p>
    {entry ? <BlueprintSheets key={`${entry.slug}:${build}`} entry={entry} build={build} spatial={spatial} time={time}
      player={player} eligible={!hasOverride} frozen={frozen} /> : <p className="blueprint__empty">
      No matching blueprint. Choose a map above to browse manually. Replay label: {map || 'unknown'}.
    </p>}
  </section>;
}

function BlueprintSheets({ entry, build, spatial, time, player, eligible, frozen }: {
  entry: BlueprintMap; build?: string | null; spatial?: SpatialRoundData | null; time?: number | null;
  player?: string | null; eligible: boolean; frozen: boolean;
}) {
  const [sheet, setSheet] = useState(entry.sheets[0]?.sheet ?? 1);
  const [planTexture, setPlanTexture] = useState(false);
  const [inspect, setInspect] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<Record<number, Registration>>({});
  const [error, setError] = useState<string | null>(null);
  const [activeLegend, setActiveLegend] = useState<string | null>(null);
  const [title, count] = [entry.title, entry.sheets.length];
  const floor = entry.sheets.find((item) => item.sheet === sheet)?.floor ?? null;
  const asset = `/blueprints/${entry.slug}-${sheet}.jpg`;
  const nav = useMapNavigation(canvas, failed !== asset, asset);
  const source = blueprintSource(entry.slug);
  const registration = eligible && spatial?.map?.toLowerCase() === title.toLowerCase() ? registrations[sheet] : undefined;
  const markers = registration && spatial ? spatial.actors.flatMap((actor, index) => {
    const point = buildFloorRuns(actor, registration.floor).map(run => sampleTrack(run, time ?? null)).find(Boolean);
    if (!point) return [];
    const [u, v] = registration.project(point.x, point.y);
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [{ actor, u, v, index, interpolated: point.interpolated, stance: point.stance ?? null }] : [];
  }) : [];
  return <>
    <div className="blueprint__tools">
      <div role="group" aria-label="Blueprint sheets" className="floor-tabs">
        {entry.sheets.map((item) => <button type="button" key={item.sheet}
          className={`floor-tab${sheet === item.sheet ? ' is-active' : ''}`} aria-pressed={sheet === item.sheet}
          title={`Sheet ${item.sheet} · ${item.floor}`}
          onClick={() => { setSheet(item.sheet); setFailed(null); }}>Sheet {item.sheet} · {item.floor}</button>)}
      </div>
      {failed !== asset && <div role="group" aria-label="Blueprint zoom" className="floor-tabs">
        <button type="button" className="floor-tab" onClick={() => nav.zoom(0.8)} aria-label="Zoom out">−</button>
        <button type="button" className="floor-tab" onClick={nav.reset}>Fit</button>
        <button type="button" className="floor-tab" onClick={() => nav.zoom(1.25)} aria-label="Zoom in">+</button>
        <button type="button" className="floor-tab" aria-pressed={planTexture} onClick={() => setPlanTexture(value => !value)}
          title="Denser, desaturated texture for reading player marks">Plan texture</button>
        <a href={asset} target="_blank" rel="noreferrer">Sheet image</a>
      </div>}
    </div>
    {failed === asset ? <p className="blueprint__empty">
      Blueprint assets are not installed. {frozen
        ? <>Use the <strong>Download</strong> button in the notice above to fetch the official sheets from Ubisoft, or <a href={source}>open Ubisoft’s map page</a>.</>
        : <>Run <code>python research/fetch_blueprints.py {entry.slug}</code> and rebuild the UI, or use the in-app download notice, or <a href={source}>open Ubisoft’s map page</a>.</>}
    </p> :
      <div ref={canvas} className="blueprint__canvas map-pan-surface" tabIndex={0} aria-label={`${title} blueprint viewer. Drag to pan, wheel to zoom.`} {...nav.handlers}>
        <div className={`blueprint__image${planTexture ? ' is-plan' : ''}`} style={{ transform: `translate(${nav.view.x}px, ${nav.view.y}px) scale(${nav.view.zoom})` }}>
          <img key={asset} src={asset} loading="lazy" alt={`${title} official blueprint, sheet ${sheet}${floor ? ` (${floor})` : ''} of ${count}`}
             draggable={false} style={{ width: '100%' }} onError={() => setFailed(asset)} />
          {markers.map(({ actor, u, v, index, interpolated, stance }) => <span key={actor.actor}
            className={`blueprint__marker${interpolated ? ' is-interpolated' : ''}${player === actor.actor ? ' is-subject' : ''}${activeLegend === actor.actor ? ' is-highlighted' : ''}`}
            title={`${actor.actor} · ${actor.operator ?? 'Unknown operator'}${interpolated ? ' · interpolated' : ''} · ${stanceText(stanceFromValue(stance))}`}
            style={{ left: `${100 * u}%`, top: `${100 * v}%`, '--marker': `hsl(${index * 137.5}deg 85% 75%)` } as React.CSSProperties}>
            <OperatorIcon operator={actor.operator} size={20} />
            <StanceGlyph reading={stanceFromValue(stance)} label={false} className="blueprint__stance" />
          </span>)}
        </div>
      </div>}
    {failed !== asset && markers.length > 0 && <ul className="blueprint__legend" aria-label="Players visible on this floor">
      {markers.map(({ actor, index, interpolated, stance }) => <li key={actor.actor}>
        <button type="button" aria-pressed={activeLegend === actor.actor}
          title={`${actor.operator ?? 'Unknown operator'} · ${interpolated ? 'Interpolated' : 'Observed position'} · ${stanceText(stanceFromValue(stance))}`}
          onClick={() => setActiveLegend(previous => previous === actor.actor ? null : actor.actor)}
          style={{ '--marker': `hsl(${index * 137.5}deg 85% 75%)` } as React.CSSProperties}>
          <OperatorIcon operator={actor.operator} size={18} /><span>{actor.actor}</span>
          <StanceGlyph reading={stanceFromValue(stance)} />
        </button>
      </li>)}
    </ul>}
    <details onToggle={e => setInspect(e.currentTarget.open)}>
      <summary>Inspect 3D furniture and floors</summary>
      {inspect && <Suspense fallback={<p>Loading 3D reference…</p>}>
        <BlueprintModel slug={entry.slug} sheet={sheet} onSheet={setSheet} />
      </Suspense>}
    </details>
    {eligible && <details className="blueprint__register">
      <summary>Register tracks to blueprint</summary>
      <label>Landmark registration JSON <input type="file" accept=".json,application/json" onChange={async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        setError(null);
        try {
          if (file.size > 16000) throw new Error('Registration exceeds 16 KB.');
          const next = parseRegistration(await file.text());
          if (next.map.toLowerCase() !== title.toLowerCase() || !build || next.build !== build
            || !entry.sheets.some((item) => item.sheet === next.sheet)) {
            throw new Error('Registration must match this map, decoded build and an available sheet.');
          }
          setRegistrations(previous => ({ ...previous, [next.sheet]: next }));
          setSheet(next.sheet);
        } catch (e) { setError(e instanceof Error ? e.message : 'Registration failed.'); }
      }} /></label>
      {error && <p role="alert">{error}</p>}
      <p>Use three measured landmarks and a fourth independent check. This registration applies only to annotated tracks in this reference viewer.</p>
    </details>}
    <p className="blueprint__credit"><a href={source} target="_blank" rel="noreferrer">Official Ubisoft blueprint</a>
      {` · Sheet ${sheet}${floor ? ` · ${floor}` : ''} · local sheet image`}
      {entry.props ? ' · 3D reference available on selected floors' : ''}
      {registration ? ` · User-registered floor ${registration.floor} · landmark error ${(registration.residual * 100).toFixed(2)}% · ${markers.length} players at this time. Dashed = interpolated.` :
        ` · Reference only; blueprint revision is not verified against ${build || 'this game build'}. No player overlay.`}</p>
  </>;
}
