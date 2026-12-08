import { useEffect, useState } from 'react';
import type { DecodeEvent } from '../types';
import { resolveBlueprintMap } from '../lib/blueprintMaps';
import {
  buildEncounterManifest,
  compactEventEvidence,
  type AuthorAnchor,
  type AuthoringInput,
  type AuthorPhase,
} from '../lib/encounterAuthoring';

interface Props {
  matchId: string;
  map: string;
  build: string;
  round: number;
  event: DecodeEvent | null;
  defaultActor: string | null;
  disabled: boolean;
  onImport: (manifest: unknown) => void;
}

interface AnchorDraft { source: string; canonical: string; provenance: string; uncertainty: string }
interface AnnotationDraft {
  actor: string; x: string; y: string; floor: string;
  windowStart: string; windowEnd: string; t: string; uncertainty: string;
}
interface VideoDraft {
  enabled: boolean; label: string; mimeType: string;
  clipStart: string; clipEnd: string; canonicalStart: string; canonicalEnd: string;
}

const num = (value: string): number => value.trim() === '' ? Number.NaN : Number(value);

export function EncounterAuthor({ matchId, map, build, round, event, defaultActor, disabled, onImport }: Props) {
  const [phase, setPhase] = useState<AuthorPhase>('action');
  const [direction, setDirection] = useState<'down' | 'up'>('down');
  const [description, setDescription] = useState('');
  const [anchors, setAnchors] = useState<AnchorDraft[]>([
    { source: '', canonical: '', provenance: '', uncertainty: '0' },
    { source: '', canonical: '', provenance: '', uncertainty: '0' },
  ]);
  const [annotation, setAnnotation] = useState<AnnotationDraft>({
    actor: '', x: '', y: '', floor: '', windowStart: '', windowEnd: '', t: '', uncertainty: '0',
  });
  const [video, setVideo] = useState<VideoDraft>({
    enabled: false, label: 'Observer clip', mimeType: 'video/mp4',
    clipStart: '', clipEnd: '', canonicalStart: '', canonicalEnd: '',
  });
  const [status, setStatus] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  // Resolve a raw r6-dissect label (CoastlineY10) to the blueprint catalogue's
  // display identity, so the manifest and floor registration agree.
  const canonicalMap = resolveBlueprintMap(map)?.map.title ?? map;

  useEffect(() => {
    if (!event) return;
    const source = typeof event.seconds === 'number' && Number.isFinite(event.seconds)
      ? String(event.seconds) : '';
    setAnchors((previous) => [
      { ...previous[0], source },
      previous[1],
    ]);
    setAnnotation((previous) => ({ ...previous, actor: previous.actor || defaultActor || '' }));
  }, [event?.event_index, event?.seconds, defaultActor]);

  const anchorInputs: AuthorAnchor[] = anchors.map((anchor) => ({
    source: num(anchor.source), canonical: num(anchor.canonical),
    provenance: anchor.provenance, uncertainty: num(anchor.uncertainty),
  }));
  const input: AuthoringInput = {
    matchId, map: canonicalMap, build, round,
    eventIndex: typeof event?.event_index === 'number' ? event.event_index : -1,
    phase, direction, description,
    anchors: anchorInputs,
    annotation: annotation.actor.trim() || [annotation.x, annotation.y, annotation.floor, annotation.windowStart, annotation.windowEnd].some((v) => v.trim()) ? {
      actor: annotation.actor, x: num(annotation.x), y: num(annotation.y), floor: num(annotation.floor),
      windowStart: num(annotation.windowStart), windowEnd: num(annotation.windowEnd),
      t: annotation.t.trim() ? num(annotation.t) : null,
      uncertainty: num(annotation.uncertainty),
    } : null,
    video: video.enabled ? {
      label: video.label, mimeType: video.mimeType,
      clipStart: num(video.clipStart), clipEnd: num(video.clipEnd),
      canonicalStart: num(video.canonicalStart), canonicalEnd: num(video.canonicalEnd),
    } : null,
    eventFacts: event ? {
      kind: event.kind, clock: event.clock ?? null, seconds: event.seconds ?? null,
      actor: event.actor ?? null, target: event.target ?? null,
    } : undefined,
  };
  const result = buildEncounterManifest(input);

  const downloadManifest = () => {
    if (!result.ok) return;
    const blob = new Blob([`${JSON.stringify(result.manifest, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `encounter-r${round}-e${event?.event_index ?? 'none'}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setStatus('Locally validated manifest downloaded. The service still validates it against the latest decode.');
  };

  const downloadEvidence = () => {
    const blob = new Blob([`${JSON.stringify(compactEventEvidence(input), null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `encounter-evidence-r${round}-e${event?.event_index ?? 'none'}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setStatus('Compact event facts and author annotations downloaded locally.');
  };

  const validate = () => {
    if (result.ok) {
      setIssues([]);
      setStatus('The draft passes local checks. The service will still validate it against the latest decode.');
    } else {
      setIssues(result.issues);
      setStatus(null);
    }
  };

  const updateAnchor = (index: number, patch: Partial<AnchorDraft>) =>
    setAnchors((previous) => previous.map((anchor, i) => i === index ? { ...anchor, ...patch } : anchor));
  const updateAnnotation = (patch: Partial<AnnotationDraft>) =>
    setAnnotation((previous) => ({ ...previous, ...patch }));
  const updateVideo = (patch: Partial<VideoDraft>) =>
    setVideo((previous) => ({ ...previous, ...patch }));

  return <details className="encounter-author">
    <summary>Author from the selected event</summary>
    <p className="panel__hint">
      Clock anchors and the coordinate sample are your observations. Nothing is inferred from the replay,
      and the optional POV file stays in this browser. A manifest is only importable locally after every
      required field is supplied; the service validates it again.
    </p>
    <p className="encounter-author__event">
      {event ? <>Round {round} · source event #{event.event_index} · {event.kind ?? 'event'}
        {event.clock ? ` · ${event.clock}` : ''}</> : 'Select a decoded feed event to author against.'}
    </p>
    {!map || !build ? <p role="alert">The decode did not report a map/build identity, so a manifest cannot be authored.</p> : null}

    <div className="encounter-author__grid">
      <label>Phase
        <select value={phase} onChange={(e) => setPhase(e.target.value as AuthorPhase)}>
          <option value="action">action</option>
          <option value="prep">prep</option>
          <option value="post_plant">post_plant</option>
        </select>
      </label>
      <label>Clock direction
        <select value={direction} onChange={(e) => setDirection(e.target.value as 'down' | 'up')}>
          <option value="down">down (countdown)</option>
          <option value="up">up (elapsed in phase)</option>
        </select>
      </label>
      <label className="encounter-author__wide">Description (optional)
        <input value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
      </label>
    </div>

    <fieldset className="encounter-author__anchors">
      <legend>Phase clock anchors (source reading → canonical seconds)</legend>
      {anchors.map((anchor, index) => <div className="encounter-author__grid" key={index}>
        <label>Source {index + 1}
          <input type="number" min="0" step="any" value={anchor.source}
            onChange={(e) => updateAnchor(index, { source: e.target.value })} />
        </label>
        <label>Canonical s
          <input type="number" min="0" step="any" value={anchor.canonical}
            onChange={(e) => updateAnchor(index, { canonical: e.target.value })} />
        </label>
        <label className="encounter-author__wide">Provenance
          <input value={anchor.provenance} placeholder="Who observed this and how"
            onChange={(e) => updateAnchor(index, { provenance: e.target.value })} />
        </label>
        <label>± seconds
          <input type="number" min="0" step="any" value={anchor.uncertainty}
            onChange={(e) => updateAnchor(index, { uncertainty: e.target.value })} />
        </label>
      </div>)}
    </fieldset>

    <fieldset className="encounter-author__anchors">
      <legend>Manual spatial sample (required by the import)</legend>
      <div className="encounter-author__grid">
        <label>Actor
          <input value={annotation.actor} placeholder={defaultActor ?? 'Decoded player'}
            onChange={(e) => updateAnnotation({ actor: e.target.value })} />
        </label>
        <label>X (m)
          <input type="number" step="any" value={annotation.x} onChange={(e) => updateAnnotation({ x: e.target.value })} />
        </label>
        <label>Y (m)
          <input type="number" step="any" value={annotation.y} onChange={(e) => updateAnnotation({ y: e.target.value })} />
        </label>
        <label>Floor
          <input type="number" step="1" value={annotation.floor} onChange={(e) => updateAnnotation({ floor: e.target.value })} />
        </label>
        <label>Window start s
          <input type="number" min="0" step="any" value={annotation.windowStart}
            onChange={(e) => updateAnnotation({ windowStart: e.target.value })} />
        </label>
        <label>Window end s
          <input type="number" min="0" step="any" value={annotation.windowEnd}
            onChange={(e) => updateAnnotation({ windowEnd: e.target.value })} />
        </label>
        <label>Sample time s (blank = window start)
          <input type="number" min="0" step="any" value={annotation.t}
            onChange={(e) => updateAnnotation({ t: e.target.value })} />
        </label>
        <label>Window ± s
          <input type="number" min="0" step="any" value={annotation.uncertainty}
            onChange={(e) => updateAnnotation({ uncertainty: e.target.value })} />
        </label>
      </div>
    </fieldset>

    <details className="encounter-author__video">
      <summary><label><input type="checkbox" checked={video.enabled}
        onChange={(e) => updateVideo({ enabled: e.target.checked })} /> Declare an optional local POV clip segment</label></summary>
      <p>The file you chose above is never uploaded or named here. Enter the clip and canonical times you observed.</p>
      <div className="encounter-author__grid">
        <label>Label
          <input value={video.label} onChange={(e) => updateVideo({ label: e.target.value })} />
        </label>
        <label>MIME type
          <input value={video.mimeType} onChange={(e) => updateVideo({ mimeType: e.target.value })} />
        </label>
        <label>Clip start s
          <input type="number" min="0" step="any" value={video.clipStart} onChange={(e) => updateVideo({ clipStart: e.target.value })} />
        </label>
        <label>Clip end s
          <input type="number" min="0" step="any" value={video.clipEnd} onChange={(e) => updateVideo({ clipEnd: e.target.value })} />
        </label>
        <label>Canonical start s
          <input type="number" min="0" step="any" value={video.canonicalStart} onChange={(e) => updateVideo({ canonicalStart: e.target.value })} />
        </label>
        <label>Canonical end s
          <input type="number" min="0" step="any" value={video.canonicalEnd} onChange={(e) => updateVideo({ canonicalEnd: e.target.value })} />
        </label>
      </div>
    </details>

    <div className="encounter-author__actions">
      <button type="button" className="btn btn--ghost" onClick={validate} disabled={disabled}>Validate draft</button>
      <button type="button" className="btn btn--primary" disabled={disabled || !result.ok || !event}
        onClick={() => { if (result.ok) onImport(result.manifest); }}>
        Import authored manifest
      </button>
      <button type="button" className="btn btn--ghost" disabled={!result.ok || !event}
        onClick={downloadManifest}>Download validated manifest</button>
      <button type="button" className="btn btn--ghost" onClick={downloadEvidence}>Download event evidence</button>
    </div>
    {status ? <p role="status" className="panel__muted">{status}</p> : null}
    {issues.length ? <ul className="encounter-author__issues" role="alert">
      {issues.map((issue) => <li key={issue}>{issue}</li>)}
    </ul> : null}
  </details>;
}
