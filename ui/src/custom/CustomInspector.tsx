import { RoomLabelCredit } from '../components/RoomLabelCredit';
import { HealthBar } from '../components/HealthBar';
import { healthAt } from '../lib/health';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { fetchMap3D } from '../api';
import type { Map3D } from '../aim/types';
import type { FloorMode } from '../aim/theater/view';
import CustomScene, { registeredMap, type Landmark } from './CustomScene';
import { StanceGlyph } from '../components/StanceGlyph';
import { stanceAt } from '../lib/stance';
import {
  NEAR_TICKS, PITCH_GAP, POSITION_GAP, PREVIEW_TICKS_PER_SECOND, gadgetMotion, observationTicks, observedAt, operatorPosition, primaryOperator, samplePoint, sampleStep,
  type Actor, type Inspection, type Point,
} from './observations';
import './CustomInspector.css';

interface Props { matchId: string; round: number; revision: string; initialTick?: number | null; onTick?: (tick: number) => void }
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? '';
const EMPTY_COORDS: [string, string, string] = ['', '', ''];
const axes = ['X', 'Y', 'Z'] as const;
const actorLabels = { operator: 'Operator candidate', gadget: 'Gadget candidate' } as const;

async function requestInspection({ matchId, round, revision }: Props, signal: AbortSignal): Promise<Inspection> {
  const query = new URLSearchParams({ round: String(round), revision });
  const response = await fetch(`${API_BASE}/api/matches/${encodeURIComponent(matchId)}/custom-inspect?${query}`, { signal });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : `The service returned HTTP ${response.status}.`);
  if (body?.timebase !== 'raw_ticks' || body.round !== round || !Array.isArray(body.ticks) || body.ticks.length !== 2
    || !body.ticks.every(Number.isSafeInteger) || body.ticks[1] < body.ticks[0] || !Array.isArray(body.actors)) {
    throw new Error('The service did not return a raw-tick payload for this round.');
  }
  return body as Inspection;
}

export default function CustomInspector(props: Props) {
  // Explicit remount resets the selected tick, scene and notes before the next
  // round's request completes; never render a prior round while loading.
  return <InspectionLoader key={JSON.stringify([props.matchId, props.round, props.revision])} {...props} />;
}

function InspectionLoader({ matchId, round, revision, initialTick, onTick }: Props) {
  const [data, setData] = useState<Inspection | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    requestInspection({ matchId, round, revision }, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Raw tick inspection is unavailable.');
    });
    return () => controller.abort();
  }, [matchId, round, revision, attempt]);

  return <section className="custom-inspect" aria-label="Custom 3D raw-tick inspector">
    <header className="custom-inspect__header">
      <h2>Custom 3D</h2>
      <p>Round {round} · raw snapshot ticks · no HUD or elapsed-time alignment.</p>
    </header>
    {data ? <Inspector data={data} matchId={matchId} revision={revision} initialTick={initialTick} onTick={onTick} /> : error
      ? <div className="custom-inspect__unavailable"><p role="alert">{error}</p>
        <button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry</button></div>
      : <p role="status">Reading raw tick observations…</p>}
  </section>;
}

function loadNotes(key: string): Landmark[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.filter(note => note && typeof note.id === 'string' && typeof note.text === 'string' && Number.isSafeInteger(note.tick)
      && (note.kind === 'Wall panel' || note.kind === 'Hatch') && (note.point === null
        || (Array.isArray(note.point) && note.point.length === 3 && note.point.every(Number.isFinite))));
  } catch {
    return [];
  }
}

function Inspector({ data, matchId, revision, initialTick, onTick }: Omit<Props, 'round'> & { data: Inspection }) {
  const id = useId();
  const [first, last] = data.ticks;
  const primary = primaryOperator(data.actors);
  const firstOperatorTick = primary?.positions[0][0] ?? first;
  const [tick, setTick] = useState(() => typeof initialTick === 'number' && Number.isSafeInteger(initialTick) && initialTick >= first && initialTick <= last ? initialTick : firstOperatorTick);
  const tickRef = useRef(tick);
  const updateTick = useCallback((next: number) => {
    if (next === tickRef.current) return;
    tickRef.current = next;
    setTick(next);
    onTick?.(next);
  }, [onTick]);
  const [playing, setPlaying] = useState(false);
  const [follow, setFollow] = useState(Boolean(primary));
  const [map, setMap] = useState<Map3D | null>(null);
  const [mapLoading, setMapLoading] = useState(Boolean(data.floorMap));
  const [floorMode, setFloorMode] = useState<FloorMode>('all');
  const floorIndex = typeof floorMode === 'number' ? floorMode : null;
  const [visible, setVisible] = useState({ operator: true, gadget: true });
  const [sceneStatus, setSceneStatus] = useState<'pending' | 'ready' | 'failed'>('pending');
  const [reset, setReset] = useState(0);
  const onReady = useCallback(() => setSceneStatus(value => value === 'failed' ? value : 'ready'), []);
  const onFailure = useCallback(() => setSceneStatus('failed'), []);
  const storageKey = `siege-replay-lab:custom-landmarks:2:${JSON.stringify([matchId, data.round, revision])}`;
  const [notes, setNotes] = useState(() => loadNotes(storageKey));
  const [notesMessage, setNotesMessage] = useState('');
  const [pick, setPick] = useState(false);
  const [kind, setKind] = useState<Landmark['kind']>('Wall panel');
  const [text, setText] = useState('');
  const [coords, setCoords] = useState(EMPTY_COORDS);
  const onPick = useCallback((point: Point) => {
    setCoords([String(point[0]), String(point[1]), String(point[2])]);
    setPick(false);
  }, []);
  useEffect(() => {
    let alive = true;
    if (data.floorMap) fetchMap3D(data.floorMap).then(model => {
      if (alive && registeredMap(model)) setMap(model);
    }).catch(() => undefined).finally(() => { if (alive) setMapLoading(false); });
    return () => { alive = false; };
  }, [data.floorMap]);
  useEffect(() => {
    if (!pick) return;
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') setPick(false); };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [pick]);

  useEffect(() => {
    if (!playing) return;
    let frame: number;
    let cursor = tickRef.current;
    let previousTime: number | undefined;
    const advance = (now: number) => {
      if (previousTime !== undefined) cursor += Math.min(now - previousTime, 100) / 1000 * PREVIEW_TICKS_PER_SECOND;
      previousTime = now;
      updateTick(Math.min(last, Math.floor(cursor)));
      if (cursor < last) frame = requestAnimationFrame(advance);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [last, playing, updateTick]);
  const seek = (at: number) => { setPlaying(false); updateTick(at); };

  const actors = useMemo(() => data.actors.filter(actor => visible[actor.kind]), [data.actors, visible]);
  const gadgetBursts = useMemo(() => new Map(data.actors.filter(actor => actor.kind === 'gadget')
    .map(actor => [actor.id, gadgetMotion(actor.positions)])), [data.actors]);
  const ticks = useMemo(() => {
    const values = observationTicks(actors);
    const health = data.health ?? {};
    if (!Object.keys(health).length) return values;
    for (const track of Object.values(health)) {
      for (const row of track.samples) values.push(row[0]);
    }
    return [...new Set(values)].sort((a, b) => a - b);
  }, [actors, data.health]);
  const positions = actors.flatMap(actor => {
    const row = actor.kind === 'operator' ? operatorPosition(actor.positions, tick) : observedAt(actor.positions, tick, POSITION_GAP);
    return row ? [{ actor, row }] : [];
  });
  const followed = follow ? positions.find(({ actor }) => actor === primary)?.row : undefined;
  const previous = sampleStep(ticks, tick, -1), next = sampleStep(ticks, tick, 1);
  const allowPick = sceneStatus === 'ready' && !mapLoading && (!map || floorIndex !== null);

  function writeNotes(value: Landmark[], message: string) {
    setNotes(value);
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
      setNotesMessage(message);
    } catch {
      setNotesMessage('Browser storage unavailable. Changes will last only while this view is open.');
    }
  }
  function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) { setNotesMessage('Enter a landmark description.'); return; }
    const values = coords.map(value => value.trim());
    const xyz = values.map(Number);
    const hasPoint = values.some(Boolean);
    if (hasPoint && (values.some(value => !value) || !xyz.every(Number.isFinite))) {
      setNotesMessage('Enter all three numeric coordinates or leave all three blank.');
      return;
    }
    const newNote: Landmark = {
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      kind, text: text.trim(), tick, point: hasPoint ? [xyz[0], xyz[1], xyz[2]] : null,
    };
    writeNotes([...notes, newNote], 'Landmark saved in this browser.');
    setText(''); setCoords(EMPTY_COORDS); setPick(false);
  }

  const onManualOrbit = useCallback(() => setFollow(false), []);
  const transport = <div className="custom-inspect__scrub">
      <label htmlFor={`${id}-seek`}>Raw tick <output htmlFor={`${id}-seek`}>{tick.toLocaleString()}</output></label>
      <input id={`${id}-seek`} type="range" min={first} max={last} value={tick} disabled={first === last}
        onChange={event => seek(event.currentTarget.valueAsNumber)} />
      <div className="custom-inspect__tick-ends"><span>{first.toLocaleString()}</span><span>{last.toLocaleString()}</span></div>
      <div className="custom-inspect__actions">
        <button type="button" disabled={first === last || pick} onClick={() => {
          if (playing) return setPlaying(false);
           if (tick >= last) updateTick(firstOperatorTick);
          setPlaying(true);
        }}>{playing ? 'Pause preview' : 'Play raw ticks'}</button>
        <button type="button" disabled={previous === null} onClick={() => previous !== null && seek(previous)}>Previous sample</button>
        <button type="button" disabled={next === null} onClick={() => next !== null && seek(next)}>Next sample</button>
        {primary && <button type="button" onClick={() => { seek(firstOperatorTick); setVisible(value => ({ ...value, operator: true })); setFollow(true); }}>Find operator</button>}
        <label>Go to raw tick <input type="number" min={first} max={last} step={1} placeholder={String(tick)} key={`${first}-${last}`}
          onKeyDown={event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            const value = event.currentTarget.valueAsNumber;
            if (Number.isSafeInteger(value)) { seek(Math.max(first, Math.min(last, value))); event.currentTarget.value = ''; }
          }} /></label>
      </div>
    </div>;
  return <>
    <div className="custom-inspect__scene-tools">
      <div className="custom-inspect__actions" role="group" aria-label="Show observations">
        {(['operator', 'gadget'] as const).map(type => <label key={type} className={`custom-inspect__${type}`}>
          <input type="checkbox" checked={visible[type]} disabled={!data.actors.some(actor => actor.kind === type)}
            onChange={event => setVisible({ ...visible, [type]: event.currentTarget.checked })} /> {actorLabels[type]} paths
        </label>)}
      </div>
      <div className="custom-inspect__actions" role="group" aria-label="Map controls">
        {primary && <label><input type="checkbox" checked={follow} disabled={!visible.operator || sceneStatus === 'failed'}
          onChange={event => setFollow(event.currentTarget.checked)} /> Follow {primary.name ?? 'operator'}</label>}
        {map && <label>Reference floor <select value={floorMode} disabled={sceneStatus === 'failed'}
           onChange={event => {
             const value = event.currentTarget.value;
             setPick(false);
             setFloorMode(value === 'auto' || value === 'all' ? value : Number(value));
           }}>
          <option value="auto">Action floors</option>
          <option value="all">All floors</option>
          {map.floors.map((floor, index) => <option key={floor.name} value={index}>{floor.name}</option>)}
        </select></label>}
        <button type="button" disabled={sceneStatus === 'failed'} onClick={() => { setPick(false); setReset(value => value + 1); }}>Reset view</button>
      </div>
    </div>
    <div className="custom-inspect__view" data-picking={pick && allowPick}>
      {sceneStatus === 'failed' ? <p className="custom-inspect__fallback" role="status">WebGL unavailable. Scrub raw samples, inspect pitch, or type landmark coordinates below.</p>
        : <CustomScene map={map} actors={data.actors} visible={visible} positions={positions} floorMode={floorMode} tick={tick}
           following={follow} onManualOrbit={onManualOrbit} followPoint={followed && !pick ? samplePoint(followed) : null}
           notes={notes} reset={reset} onPick={pick && allowPick ? onPick : null} onFailure={onFailure} onReady={onReady} />}
    </div>
    {transport}
    <p className="custom-inspect__caption">
      {mapLoading ? 'Loading the registered map reference…' : map ? 'Static blueprint reference only. Floor selection affects the reference, not the samples.'
        : 'Grid only · no aligned map reference available.'}
      {sceneStatus === 'ready' && (pick ? ' Click a reference surface, or press Escape to cancel.' : ' Drag to orbit, scroll to zoom, right-drag to pan · double-click the map to orbit around that point.')}
      {notes.some(note => note.point) && ' Purple wireframe diamonds are user annotations.'} <RoomLabelCredit map={map?.map} />
    </p>
    <div className="custom-inspect__samples">
      <h3>Observed samples</h3>
      <p className="custom-inspect__caption">The preview advances {PREVIEW_TICKS_PER_SECOND} raw ticks per second. The 3D figure moves between recorded positions at most {POSITION_GAP} ticks apart and disappears across longer gaps. Stance changes are read from their own raw ticks even when no position is available, and Previous/Next sample includes those transitions. Numeric position and pitch readouts use observed rows within {NEAR_TICKS} ticks. The preview does not use the match countdown.</p>
      {!data.actors.length ? <p>No recognized pose observations in this round. You can still inspect the static reference and add landmarks.</p>
        : !actors.length ? <p>Turn on an observation layer to see its samples.</p>
        : <ul className="custom-inspect__actors">{actors.map(actor => {
          const position = observedAt(actor.positions, tick, POSITION_GAP);
          const pitch = observedAt(actor.pitch, tick, PITCH_GAP);
          const stance = stanceAt(actor.stance, tick);
          return <li key={actor.id}>
            <div><strong className={`custom-inspect__${actor.kind}`}>{actor.name ?? actorLabels[actor.kind]}</strong> {actor.operator ?? <code>{actor.id}</code>}</div>
            {actor.kind === 'operator' && <div><StanceGlyph reading={stance} timebase="raw_ticks" />{!stance && actor.stance?.length
              ? <span className="custom-inspect__caption"> · transitions at {actor.stance.map(row => row[0].toLocaleString()).join(', ')}</span>
              : null}</div>}
            <div>{position ? <>XYZ <code>{position.slice(1).map(value => value.toFixed(2)).join(', ')} m</code>{floorLabel(map, position[3])} · {sampleStatus(position[0], tick)}</>
              : <span className="custom-inspect__caption">XYZ: no observation near this tick</span>}</div>
            {(actor.kind === 'operator' || actor.pitch.length > 0) && <div>{pitch ? <>Pitch <code>{pitch[1].toFixed(2)}°</code> · {sampleStatus(pitch[0], tick)}</>
              : <span className="custom-inspect__caption">Pitch: {actor.pitch.length ? 'no observation near this tick' : 'no observations in this round'}</span>}</div>}
            {actor.pitch.length > 0 && <div className="custom-inspect__pitch"><PitchPlot actor={actor} first={first} last={last} tick={tick} /></div>}
            {Boolean(gadgetBursts.get(actor.id)?.length) && <div className="custom-inspect__actions" aria-label="Observed gadget movement">
              {gadgetBursts.get(actor.id)?.map(burst => <button key={burst.first} type="button"
                title={`Observed horizontal travel between raw ticks ${burst.first} and ${burst.last}; not a verified drone phase`}
                onClick={() => seek(burst.first)}>Jump to movement · {burst.metres.toFixed(1)} m</button>)}
            </div>}
          </li>;
        })}</ul>}
    </div>
    {data.health && <section className="custom-inspect__samples" aria-label="Player health at the selected raw tick">
      <h3>Player health</h3>
      <ul className="replay-health-roster">{Object.entries(data.health).map(([name, track]) => <li key={name}>
        <strong>{name}</strong><HealthBar health={healthAt(track, tick)} />
      </li>)}</ul>
      <details><summary>Recorded HP changes</summary>
        <ul className="replay-health-roster">{Object.entries(data.health).flatMap(([name, track]) => track.samples.map(([at, hp]) =>
          <li key={`${name}:${at}`}><button type="button" onClick={() => seek(at)}>{name} · {hp} HP · tick {at.toLocaleString()}</button></li>))}</ul>
      </details>
    </section>}
    <div className="custom-inspect__annotations">
      <h3>Manual landmarks</h3>
      <p className="custom-inspect__caption">Mark a wall panel or hatch at the selected tick. Optional coordinates use native metres. These browser-local annotations do not change geometry or establish a sightline.</p>
      <form onSubmit={addNote}>
        <div className="custom-inspect__actions">
          <label>Type <select value={kind} onChange={event => setKind(event.currentTarget.value === 'Hatch' ? 'Hatch' : 'Wall panel')}>
            <option>Wall panel</option><option>Hatch</option>
          </select></label>
          <label className="custom-inspect__description">Landmark <input value={text} maxLength={240} required
            onChange={event => setText(event.currentTarget.value)} placeholder="e.g. Warehouse wall beside Yellow Stairs" /></label>
        </div>
        <div className="custom-inspect__actions" role="group" aria-label="Optional landmark point in native metres">
          {axes.map((axis, index) => <label key={axis}>{axis} <input type="number" step="any" value={coords[index]}
            onChange={event => { const newCoords = [...coords] as typeof coords; newCoords[index] = event.currentTarget.value; setCoords(newCoords); }} /></label>)}
          <button type="button" aria-pressed={pick && allowPick} disabled={!allowPick}
            onClick={() => { setPlaying(false); setPick(value => !value); }}>{pick && allowPick ? 'Cancel picking' : 'Pick point in 3D'}</button>
           {coords.some(Boolean) && <button type="button" onClick={() => setCoords(EMPTY_COORDS)}>Clear point</button>}
         </div>
         {map && floorIndex === null && <p className="custom-inspect__caption">Select a reference floor to pick a point in 3D.</p>}
        <button type="submit">Add landmark at tick {tick.toLocaleString()}</button>
      </form>
      {notesMessage && <p role="status" className="custom-inspect__caption">{notesMessage}</p>}
      {notes.length > 0 && <ul className="custom-inspect__notes">{notes.map(note => <li key={note.id}>
        <div><strong>{note.kind}</strong> · {note.text}
          {note.point && <div className="custom-inspect__caption">User point: <code>{note.point.map(value => value.toFixed(3)).join(', ')} m</code></div>}
        </div>
        <div className="custom-inspect__actions">
           <button type="button" disabled={note.tick < first || note.tick > last} onClick={() => seek(note.tick)}>Tick {note.tick.toLocaleString()}</button>
          <button type="button" aria-label={`Remove landmark: ${note.text}`} onClick={() => writeNotes(notes.filter(value => value.id !== note.id), 'Landmark removed.')}>Remove</button>
        </div>
      </li>)}</ul>}
    </div>
  </>;
}

function sampleStatus(source: number, tick: number) {
  return source === tick ? 'Exact tick' : `Observed at tick ${source.toLocaleString()} (${source > tick ? '+' : '−'}${Math.abs(source - tick)} ticks)`;
}

function floorLabel(map: Map3D | null, z: number) {
  const floor = map?.floors.find(({ zBand }) => zBand && z >= zBand[0] && z < zBand[1]);
  return floor ? ` · ${floor.name} reference band` : '';
}

const PITCH_WIDTH = 1000;
const pitchX = (tick: number, first: number, last: number) => 1 + (tick - first) * (PITCH_WIDTH - 2) / Math.max(1, last - first);

const PitchMarks = memo(function PitchMarks({ actor, first, last }: { actor: Actor; first: number; last: number }) {
  const point = ([tick, degrees]: Actor['pitch'][number]) => [pitchX(tick, first, last), 32 - Math.max(-90, Math.min(90, degrees)) / 3];
  const d = actor.pitch.map((row, i) => {
    const [x, y] = point(row);
    return `${i > 0 && row[0] - actor.pitch[i - 1][0] <= PITCH_GAP ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(' ');
  // Vertical 1px marks preserve individual observations even on an isolated tick.
  const marks = actor.pitch.map(row => { const [x, y] = point(row); return `M${x.toFixed(2)} ${y.toFixed(2)}v1`; }).join(' ');
  return <path d={`${d} ${marks}`} className="custom-inspect__pitch-mark" fill="none" vectorEffect="non-scaling-stroke" />;
});

function PitchPlot({ actor, first, last, tick }: { actor: Actor; first: number; last: number; tick: number }) {
  return <>
    <span>Observed pitch by raw tick <span className="custom-inspect__caption">· center line 0°</span></span>
    <svg viewBox={`0 0 ${PITCH_WIDTH} 64`} preserveAspectRatio="none" role="img" aria-label="Observed pitch on the round's raw tick axis">
      <path d={`M0 32H${PITCH_WIDTH}`} className="custom-inspect__pitch-zero" vectorEffect="non-scaling-stroke" />
      <PitchMarks actor={actor} first={first} last={last} />
      <line x1={pitchX(tick, first, last)} x2={pitchX(tick, first, last)} y1="0" y2="64" className="custom-inspect__pitch-cursor" vectorEffect="non-scaling-stroke" />
    </svg>
  </>;
}
