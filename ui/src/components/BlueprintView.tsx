import { useRef, useState } from 'react';
import { useMapNavigation } from '../lib/useMapNavigation';
import type { SpatialRoundData } from '../types';
import { buildFloorRuns } from '../lib/spatial';
import { sampleTrack } from '../lib/trackPlayback';
import { parseRegistration, type Registration } from '../lib/blueprintRegistration';
import { OperatorIcon } from './OperatorIcon';
import './BlueprintView.css';

const maps = {
  coastline: ['Coastline', 3], bank: ['Bank', 4], clubhouse: ['Clubhouse', 4],
  chalet: ['Chalet', 4], kanal: ['Kanal', 5], oregon: ['Oregon', 5], lair: ['Lair', 4],
} as const;
type MapSlug = keyof typeof maps;

function resolveMap(label?: string | null, site?: string | null): { slug: MapSlug; inferred: boolean } | null {
  const name = label?.toLowerCase().replace(/y\d+$/, '').replace(/[^a-z]/g, '');
  if (name && Object.hasOwn(maps, name)) return { slug: name as MapSlug, inferred: false };
  const aliases: Record<string, MapSlug> = {
    'Map(436375283234)': 'coastline', 'Map(441408792952)': 'kanal', 'Map(434715462383)': 'oregon',
  };
  if (label && Object.hasOwn(aliases, label)) return { slug: aliases[label], inferred: true };
  if (/hookah lounge|penthouse.*theater/i.test(site ?? '')) return { slug: 'coastline', inferred: true };
  return null;
}

export function BlueprintView({ map, site, build, spatial, time, player }: {
  map?: string | null; site?: string | null; build?: string | null;
  spatial?: SpatialRoundData | null; time?: number | null; player?: string | null;
}) {
  const resolved = resolveMap(map, site);
  const [manual, setManual] = useState<MapSlug | ''>('');
  const slug = manual || resolved?.slug;
  const hasOverride = !!manual && manual !== resolved?.slug;
  return <section className="panel blueprint" aria-labelledby="blueprint-title">
    <header className="panel__head panel__head--spread">
      <div><p className="eyebrow">Map reference</p><h2 id="blueprint-title">{slug ? maps[slug][0] : 'Floor plans'}</h2></div>
      <label>Map <select value={manual} onChange={event => setManual(event.target.value as MapSlug | '')}>
        <option value="">From replay</option>
        {Object.entries(maps).map(([value, [name]]) => <option value={value} key={value}>{name}</option>)}
      </select></label>
    </header>
    <p className="blueprint__site"><strong>Round site</strong> {site || 'Unavailable'}{hasOverride ? ' · Reference map overridden' : resolved?.inferred ? ' · Map inferred from replay ID or site' : ''}</p>
    {slug ? <BlueprintSheets key={`${slug}:${build}`} slug={slug} build={build} spatial={spatial} time={time}
      player={player} eligible={!hasOverride} /> : <p className="blueprint__empty">
      No matching blueprint. Choose a map above to browse manually. Replay label: {map || 'unknown'}.
    </p>}
  </section>;
}

function BlueprintSheets({ slug, build, spatial, time, player, eligible }: {
  slug: MapSlug; build?: string | null; spatial?: SpatialRoundData | null; time?: number | null;
  player?: string | null; eligible: boolean;
}) {
  const [sheet, setSheet] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<Record<number, Registration>>({});
  const [error, setError] = useState<string | null>(null);
  const [activeLegend, setActiveLegend] = useState<string | null>(null);
  const [title, count] = maps[slug];
  const asset = `/blueprints/${slug}-${sheet}.jpg`;
  const nav = useMapNavigation(canvas, failed !== asset, asset);
  const source = `https://www.ubisoft.com/en-us/game/rainbow-six/siege/game-info/maps/${slug}`;
  const registration = eligible && spatial?.map?.toLowerCase() === title.toLowerCase() ? registrations[sheet] : undefined;
  const markers = registration && spatial ? spatial.actors.flatMap((actor, index) => {
    const point = buildFloorRuns(actor, registration.floor).map(run => sampleTrack(run, time ?? null)).find(Boolean);
    if (!point) return [];
    const [u, v] = registration.project(point.x, point.y);
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [{ actor, u, v, index, interpolated: point.interpolated }] : [];
  }) : [];
  return <>
    <div className="blueprint__tools">
      <div role="group" aria-label="Blueprint sheets" className="floor-tabs">
        {Array.from({ length: count }, (_, i) => i + 1).map(number => <button type="button" key={number}
          className={`floor-tab${sheet === number ? ' is-active' : ''}`} aria-pressed={sheet === number}
          onClick={() => { setSheet(number); setFailed(null); }}>Sheet {number}</button>)}
      </div>
      {failed !== asset && <div role="group" aria-label="Blueprint zoom" className="floor-tabs">
        <button type="button" className="floor-tab" onClick={() => nav.zoom(0.8)} aria-label="Zoom out">−</button>
        <button type="button" className="floor-tab" onClick={nav.reset}>Fit</button>
        <button type="button" className="floor-tab" onClick={() => nav.zoom(1.25)} aria-label="Zoom in">+</button>
        <a href={asset} target="_blank" rel="noreferrer">Full size</a>
      </div>}
    </div>
    {failed === asset ? <p className="blueprint__empty">Blueprint assets are not installed. Run <code>python research/fetch_blueprints.py {slug}</code> and rebuild the UI, or <a href={source}>open Ubisoft’s map page</a>.</p> :
      <div ref={canvas} className="blueprint__canvas map-pan-surface" tabIndex={0} aria-label={`${title} blueprint viewer. Drag to pan, wheel to zoom.`} {...nav.handlers}>
        <div className="blueprint__image" style={{ transform: `translate(${nav.view.x}px, ${nav.view.y}px) scale(${nav.view.zoom})` }}>
          <img key={asset} src={asset} loading="lazy" alt={`${title} official blueprint, sheet ${sheet} of ${count}`}
             draggable={false} style={{ width: '100%' }} onError={() => setFailed(asset)} />
          {markers.map(({ actor, u, v, index, interpolated }) => <span key={actor.actor}
            className={`blueprint__marker${interpolated ? ' is-interpolated' : ''}${player === actor.actor ? ' is-subject' : ''}${activeLegend === actor.actor ? ' is-highlighted' : ''}`}
            title={`${actor.actor} · ${actor.operator ?? 'Unknown operator'}${interpolated ? ' · interpolated' : ''}`}
            style={{ left: `${100 * u}%`, top: `${100 * v}%`, '--marker': `hsl(${index * 137.5}deg 85% 75%)` } as React.CSSProperties}>
            <OperatorIcon operator={actor.operator} size={20} />
          </span>)}
        </div>
      </div>}
    {failed !== asset && markers.length > 0 && <ul className="blueprint__legend" aria-label="Players visible on this floor">
      {markers.map(({ actor, index, interpolated }) => <li key={actor.actor}>
        <button type="button" aria-pressed={activeLegend === actor.actor}
          title={`${actor.operator ?? 'Unknown operator'} · ${interpolated ? 'Interpolated' : 'Observed position'}`}
          onClick={() => setActiveLegend(previous => previous === actor.actor ? null : actor.actor)}
          style={{ '--marker': `hsl(${index * 137.5}deg 85% 75%)` } as React.CSSProperties}>
          <OperatorIcon operator={actor.operator} size={18} /><span>{actor.actor}</span>
        </button>
      </li>)}
    </ul>}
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
          if (next.map.toLowerCase() !== title.toLowerCase() || !build || next.build !== build || next.sheet > count) {
            throw new Error('Registration must match this map, decoded build and an available sheet.');
          }
          setRegistrations(previous => ({ ...previous, [next.sheet]: next }));
          setSheet(next.sheet);
        } catch (e) { setError(e instanceof Error ? e.message : 'Registration failed.'); }
      }} /></label>
      {error && <p role="alert">{error}</p>}
      <p>Use three measured landmarks and a fourth independent check. This registration applies only to annotated tracks in this reference viewer.</p>
    </details>}
    <p className="blueprint__credit"><a href={source} target="_blank" rel="noreferrer">Official Ubisoft blueprint ↗</a>
      {registration ? ` · User-registered floor ${registration.floor} · landmark error ${(registration.residual * 100).toFixed(2)}% · ${markers.length} players at this time. Dashed = interpolated.` :
        ` · Reference only; blueprint revision is not verified against ${build || 'this game build'}. No player overlay.`}</p>
  </>;
}
