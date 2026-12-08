import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { DecodeEvent, EncounterCitation, EncounterResponse } from '../types';
import { ErrorBanner, EmptyNote } from './Feedback';
import { FileIcon } from './Icons';
import { EncounterAuthor } from './EncounterAuthor';

export const MAX_ENCOUNTER_JSON_BYTES = 512 * 1024;

export interface EncounterPanelProps {
  matchId: string | null;
  round: number | null;
  event: DecodeEvent | null;
  decodedMap: string | null;
  sourceIdentity?: string;
  ambiguousRound?: boolean;
  decodedBuild: string | null;
  defaultActor: string | null;
  encounter: EncounterResponse | null;
  loading: boolean;
  error: string | null;
  selected: boolean;
  onImport: (manifest: unknown) => void;
  onClear: () => void;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function seconds(value: number | null, places = 2): string {
  return value === null ? 'unknown' : `${value.toFixed(places)} s`;
}

function canonicalLabel(encounter: EncounterResponse): string {
  const canonical = encounter.event.canonical;
  if (canonical.status === 'ok' && canonical.value !== null) {
    const uncertainty =
      canonical.uncertainty === null ? '' : ` \u00b1 ${canonical.uncertainty.toFixed(2)} s`;
    return `t = ${canonical.value.toFixed(2)} s${uncertainty}`;
  }
  return `Canonical time unavailable (${canonical.reason ?? 'unknown'})`;
}

function videoLabel(encounter: EncounterResponse): string {
  const video = encounter.video;
  if (!video) return 'No clip segment declared.';
  if (video.status === 'available' && video.clipTime !== null) {
    const uncertainty =
      video.uncertainty === null ? '' : ` \u00b1 ${video.uncertainty.toFixed(2)} s`;
    return `Clip ${video.segment} maps to ${video.clipTime.toFixed(2)} s${uncertainty}.`;
  }
  return `Playback unavailable for ${video.segment} (${video.reason ?? 'unknown'}).`;
}

function citationSources(citation: EncounterCitation): string[] {
  return citation.sources.map(
    (source) => `${source.actor}[${source.sampleIndex}] t=${source.t.toFixed(2)}s (${source.source})`,
  );
}

export function EncounterPanel({
  matchId,
  round,
  event,
  decodedMap,
  sourceIdentity,
  ambiguousRound,
  decodedBuild,
  defaultActor,
  encounter,
  loading,
  error,
  selected,
  onImport,
  onClear,
}: EncounterPanelProps) {
  const [localError, setLocalError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    if (
      !selected ||
      !encounter?.video ||
      encounter.video.status !== 'available' ||
      encounter.video.clipTime === null
    ) {
      element.pause();
      return;
    }

    const target = Math.max(0, encounter.video.clipTime);
    const seek = () => {
      try {
        element.currentTime = target;
      } catch {
        // Metadata is not ready yet; the loadedmetadata handler will retry.
      }
    };
    if (element.readyState >= 1) {
      seek();
      return;
    }
    element.addEventListener('loadedmetadata', seek, { once: true });
    return () => element.removeEventListener('loadedmetadata', seek);
  }, [selected, encounter?.video, videoUrl]);

  const handleJson = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      setLocalError(null);
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (file.size > MAX_ENCOUNTER_JSON_BYTES) {
        setLocalError(
          `The manifest is ${(file.size / 1024).toFixed(0)} KiB; the limit is ${
            MAX_ENCOUNTER_JSON_BYTES / 1024
          } KiB.`,
        );
        return;
      }
      try {
        const text = await file.text();
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('The manifest must be a JSON object.');
        }
        onImport(parsed);
      } catch (caught) {
        setLocalError(errorMessage(caught));
      }
    },
    [onImport],
  );

  const handleVideo = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const next = URL.createObjectURL(file);
    setVideoUrl(next);
    setVideoName(file.name);
  }, []);

  const busy = loading;
  const statusTone =
    encounter?.status === 'ok'
      ? 'chip--win'
      : encounter?.status === 'unavailable'
        ? 'chip--loss'
        : encounter
          ? 'chip--warn'
          : '';

  return (
    <section className="panel encounter-panel" aria-labelledby="encounter-heading">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Local evidence</p>
          <h2 id="encounter-heading">Encounter import</h2>
        </div>
        {encounter ? (
          <span className={`chip ${statusTone}`}>{encounter.status}</span>
        ) : (
          <span className="chip">siege-encounter/1</span>
        )}
      </header>

      <p className="panel__hint">
        Load a versioned JSON manifest that anchors a decoded event and calibrated
        annotations. The manifest never contains filesystem paths; the optional video stays in this
        browser as an object URL and is never uploaded.
      </p>

      <div className="encounter-files">
        <label className="encounter-file">
          <span>Encounter JSON</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => void handleJson(event)}
            disabled={!matchId || busy}
          />
        </label>
        <label className="encounter-file">
          <span>POV video (optional)</span>
          <input type="file" accept="video/*" onChange={handleVideo} disabled={busy} />
        </label>
      </div>

      {ambiguousRound && <p className="panel__muted">This round number is ambiguous. Decode the exact round file before authoring annotations.</p>}
      {matchId && round !== null && !ambiguousRound ? <EncounterAuthor
        key={`${matchId}:${sourceIdentity ?? ''}:${round}:${event?.event_index ?? 'none'}:${decodedMap ?? ''}:${decodedBuild ?? ''}`}
        matchId={matchId}
        map={decodedMap ?? ''}
        build={decodedBuild ?? ''}
        round={round}
        event={event}
        defaultActor={defaultActor}
        disabled={busy}
        onImport={onImport}
      /> : null}
      {!matchId ? <p className="panel__muted">Decode a match before importing an encounter.</p> : null}

      {localError || error ? (
        <ErrorBanner
          title={localError ? 'Import failed' : 'Encounter rejected'}
          message={localError ?? error ?? ''}
        />
      ) : null}

      {busy ? (
        <div className="inline-status" role="status">
          <span className="spinner" aria-hidden="true" />
          Validating the manifest against the latest decode.
        </div>
      ) : null}

      {videoUrl ? (
        <div className="encounter-video">
          <video ref={videoRef} src={videoUrl} controls preload="metadata" />
          <div className="encounter-video__meta">
            <span>{videoName ?? 'Local video'}</span>
            <span>
              {encounter?.video?.status === 'available' && selected
                ? `Seeks to ${seconds(encounter.video.clipTime)} for this segment.`
                : 'Seeking waits for a mapped encounter or an anchored clip segment.'}
            </span>
          </div>
        </div>
      ) : null}

      {encounter ? (
        <div className="encounter-body">
          <div className="encounter-headline">
            <div>
              <strong>Round {encounter.round}</strong>
              <span>
                source event #{encounter.sourceEventIndex}
                {encounter.event.kind ? ` \u00b7 ${encounter.event.kind}` : ''}
                {encounter.event.clock ? ` \u00b7 ${encounter.event.clock}` : ''}
              </span>
            </div>
            <div className="encounter-actions">
              <span className={`chip ${selected ? 'chip--win' : 'chip--warn'}`}>
                {selected ? 'Follows selected event' : 'Not the selected event'}
              </span>
              <button type="button" className="btn btn--ghost" onClick={onClear}>
                Clear import
              </button>
            </div>
          </div>

          <dl className="encounter-facts">
            <div>
              <dt>Canonical time</dt>
              <dd>{canonicalLabel(encounter)}</dd>
            </div>
            <div>
              <dt>Clock segment</dt>
              <dd>
                {encounter.event.canonical.segment ?? 'Unavailable'} {'\u00b7'} phase{' '}
                {encounter.clock.eventPhase}
              </dd>
            </div>
            <div>
              <dt>Video mapping</dt>
              <dd>{videoLabel(encounter)}</dd>
            </div>
            <div>
              <dt>Calibration</dt>
              <dd>
                {encounter.spatial.calibration.mapName} {'\u00b7'}{' '}
                {encounter.spatial.calibration.build} {'\u00b7'}{' '}
                {encounter.spatial.calibration.units}
              </dd>
            </div>
            <div>
              <dt>Spatial window</dt>
              <dd>
                {seconds(encounter.spatial.window.start)} to{' '}
                {seconds(encounter.spatial.window.end)}
              </dd>
            </div>
            <div>
              <dt>Observed coverage</dt>
              <dd>
                {(encounter.spatial.coverage.coverageRatio * 100).toFixed(0)}% {'\u00b7'}{' '}
                {encounter.spatial.coverage.validSampleCount}/
                {encounter.spatial.coverage.sampleCount} valid samples
              </dd>
            </div>
            {encounter.spatial.coverage.gaps.length ? (
              <div>
                <dt>Observed gaps</dt>
                <dd>
                  {encounter.spatial.coverage.gaps
                    .map((gap) => `${gap.reason} ${gap.durationS.toFixed(2)} s`)
                    .join(', ')}
                </dd>
              </div>
            ) : null}
          </dl>

          <p className="encounter-coverage">
            Annotated coordinates only. This import does not claim native replay positions, POV
            visibility, camera orientation or line of sight.
          </p>

          <div className="encounter-evidence">
            <h3>Evidence citations</h3>
            <ul className="encounter-citations">
              {encounter.citations.map((citation, index) => (
                <li key={`${citation.kind}-${citation.code ?? 'event'}-${index}`}>
                  <div className="encounter-citation__head">
                    <span className="evidence-chip">
                      {citation.kind === 'event' ? 'Decoded event' : citation.label}
                    </span>
                    {citation.kind === 'event' && citation.canonical ? (
                      <span className="encounter-citation__time">
                        {citation.canonical.status === 'ok'
                          ? seconds(citation.canonical.value)
                          : (citation.canonical.reason ?? 'unknown')}
                      </span>
                    ) : null}
                  </div>
                  <p>{citation.fact}</p>
                  {citation.sources.length ? (
                    <ul className="encounter-citation__sources">
                      {citationSources(citation).map((source) => (
                        <li key={source}>{source}</li>
                      ))}
                    </ul>
                  ) : null}
                  {citation.qualifications.length ? (
                    <ul className="encounter-citation__qualifications">
                      {citation.qualifications.map((qualification) => (
                        <li key={qualification}>{qualification}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          {encounter.omissions.length ? (
            <div className="encounter-omissions">
              <h3>Omissions</h3>
              <ul>
                {encounter.omissions.map((omission) => (
                  <li key={`${omission.metric}-${omission.reason}`}>
                    <strong>{omission.metric}</strong> {'\u2014'} {omission.reason}
                    {omission.detail ? `: ${omission.detail}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {encounter.description ? (
            <p className="panel__muted">{encounter.description}</p>
          ) : null}
        </div>
      ) : (
        <EmptyNote icon={<FileIcon />} title="No encounter imported">
          Choose a local JSON manifest to validate its anchors, calibrated annotations and
          evidence citations against the selected decoded round.
        </EmptyNote>
      )}
    </section>
  );
}
