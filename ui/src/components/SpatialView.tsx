import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMapNavigation } from '../lib/useMapNavigation';
import type {
  Coverage,
  DecodeRound,
  ReviewRound,
  RoundPlayer,
  SpatialRoundData,
} from '../types';
import {
  normalizePlayers,
  operatorLabel,
  sideLabel,
  sideTone,
} from '../lib/format';
import { buildFloorRuns, buildSpatialScene, SPATIAL_CONTRACT_VERSION } from '../lib/spatial';
import { LayersIcon, LockIcon } from './Icons';
import { sampleTrack } from '../lib/trackPlayback';
import { OperatorIcon } from './OperatorIcon';
import { StanceGlyph } from './StanceGlyph';
import { stanceFromValue, stanceText, STANCE_GLYPH } from '../lib/stance';
import { knownMapName } from '../lib/mapLabels';

export interface SpatialViewProps {
  round: DecodeRound | undefined;
  reviewRound: ReviewRound | undefined;
  coverage: Coverage | null;
  player: string | null;
  roundLabel: string;
  decodeMap?: string | null;
  annotated?: SpatialRoundData | null;
  scrubT?: number | null;
}

const VIEW_W = 640;
const VIEW_H = 320;
const VIEW_PAD = 34;
const TRACK_COLORS = [
  '#f5a524',
  '#4cc9f0',
  '#7bd88f',
  '#f472b6',
  '#c4b5fd',
  '#fb7185',
  '#facc15',
  '#34d399',
  '#60a5fa',
  '#e879f9',
];

function trackColor(index: number): string {
  return TRACK_COLORS[index % TRACK_COLORS.length];
}

export function SpatialView({
  round,
  reviewRound,
  coverage,
  player,
  roundLabel,
  decodeMap = null,
  annotated = null,
  scrubT = null,
}: SpatialViewProps) {
  const scene = useMemo(
    () => buildSpatialScene(annotated ?? round?.spatial, coverage),
    [annotated, round?.spatial, coverage],
  );
  const isAnnotated = annotated !== null;
  const gridId = `grid-${useId().replace(/[:]/g, '')}`;
  const [floor, setFloor] = useState<number | null>(null);
  const [showHeading, setShowHeading] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    setFloor((previous) =>
      previous !== null && scene.floors.includes(previous) ? previous : (scene.floors[0] ?? null),
    );
    setHovered(null);
  }, [scene]);

  const roster = normalizePlayers(round?.players);
  const groups = groupRoster(roster);
  const runs = useMemo(() => {
    if (scene.status !== 'ready' || floor === null) return [];
    return scene.tracks
      .map((track, index) => ({
        track,
        index,
        runs: buildFloorRuns(track, floor),
      }))
      .filter((entry) => entry.runs.length > 0);
  }, [scene, floor]);

  const projection = useMemo(() => {
    if (!scene.extent) return null;
    const { minX, maxX, minY, maxY } = scene.extent;
    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);
    const scale = Math.min((VIEW_W - VIEW_PAD * 2) / spanX, (VIEW_H - VIEW_PAD * 2) / spanY);
    const offsetX = (VIEW_W - spanX * scale) / 2;
    const offsetY = (VIEW_H - spanY * scale) / 2;
    return {
      scale,
      px: (x: number) => offsetX + (x - minX) * scale,
      // World +y is up on screen, as on the registered blueprint sheets.
      py: (y: number) => offsetY + (maxY - y) * scale,
    };
  }, [scene.extent]);
  const viewport = useRef<HTMLDivElement>(null);
  const nav = useMapNavigation(viewport, scene.status === 'ready' && projection !== null, `${roundLabel}:${floor}`);

  return (
    <section className="panel spatial-panel" aria-labelledby="spatial-heading">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Map workbench</p>
          <h2 id="spatial-heading">
            <LayersIcon className="heading-icon" /> Spatial view
          </h2>
        </div>
        <div className="spatial-head__meta">
          <span className={`spatial-source-chip${isAnnotated ? ' is-annotated' : ''}`}>
            {isAnnotated ? 'Annotated import' : 'Decode'}
          </span>
          <span className="spatial-round-chip">{roundLabel}</span>
        </div>
      </header>

      <div className="spatial-toolbar">
        {scene.status === 'ready' ? (
          <div className="floor-tabs" role="group" aria-label="Floor">
            {scene.floors.map((value) => (
              <button
                key={value}
                type="button"
                className={`floor-tab${floor === value ? ' is-active' : ''}`}
                onClick={() => setFloor(value)}
                aria-pressed={floor === value}
              >
                Floor {value}
              </button>
            ))}
          </div>
        ) : (
          <span className="spatial-toolbar__disabled">Floor unavailable</span>
        )}
        {scrubT !== null ? (
          <span className="spatial-scrub-readout">t = {scrubT.toFixed(2)} s</span>
        ) : null}
        {scene.status === 'ready' && scene.cameraSampleCount > 0 ? (
          <label className="toggle">
            <input
              type="checkbox"
              checked={showHeading}
              onChange={(event) => setShowHeading(event.target.checked)}
            />
            <span>Camera heading</span>
          </label>
        ) : null}
      </div>

      {scene.status === 'ready' && projection ? (
        <div ref={viewport} className="spatial-viewport map-pan-surface" tabIndex={0} {...nav.handlers}>
          <svg
            className="spatial-svg"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            role="img"
            aria-label={`Validated spatial samples for ${roundLabel}`}
            style={{ transform: `translate(${nav.view.x}px, ${nav.view.y}px) scale(${nav.view.zoom})` }}
          >
            <defs>
              <pattern id={gridId} width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" className="spatial-grid-line" fill="none" />
              </pattern>
            </defs>
            <rect width={VIEW_W} height={VIEW_H} fill={`url(#${gridId})`} />
            <text className="spatial-axis-note" x={VIEW_PAD} y={VIEW_H - 10}>
              {isAnnotated
                ? 'Calibrated annotations \u2014 not native replay or POV visibility'
                : 'Raw replay coordinates \u2014 orientation unverified'}
            </text>

            {runs.map(({ track, index, runs: trackRuns }) => {
              const color = trackColor(index);
              const dim = hovered !== null && hovered !== track.actor;
              return (
                <g
                  key={track.actor}
                  className={`spatial-track${dim ? ' is-dim' : ''}`}
                  style={{ color }}
                  onMouseEnter={() => setHovered(track.actor)}
                  onMouseLeave={() => setHovered(null)}
                >
                  {trackRuns.map((run, runIndex) => {
                     const scrubPoint = sampleTrack(run, scrubT);
                    return (
                      <g key={`${track.actor}-${runIndex}`}>
                        {run.length > 1 ? (
                          <polyline
                            className="spatial-path"
                            points={run
                              .map((point) => `${projection.px(point.x)},${projection.py(point.y)}`)
                              .join(' ')}
                          />
                        ) : null}
                        {run.map((point) => (
                          <circle
                            key={`${point.t}-${point.x}-${point.y}`}
                            className="spatial-point"
                            cx={projection.px(point.x)}
                            cy={projection.py(point.y)}
                            r="2.6"
                          />
                        ))}
                         {scrubPoint ? (
                          <>
                            <circle
                              className="spatial-scrub-ring"
                              cx={projection.px(scrubPoint.x)}
                              cy={projection.py(scrubPoint.y)}
                               r="7"
                               strokeDasharray={scrubPoint.interpolated ? '3 2' : undefined}
                            />
                            {stanceFromValue(scrubPoint.stance) && <text
                              className="spatial-stance-glyph"
                              x={projection.px(scrubPoint.x) + 9}
                              y={projection.py(scrubPoint.y) + 4}
                              aria-hidden="true"
                            >{STANCE_GLYPH[stanceFromValue(scrubPoint.stance)!.stance]}</text>}
                          </>
                        ) : null}
                      {showHeading
                        ? run.flatMap((point) => {
                            const camera = track.camera?.find(
                              (sample) =>
                                sample.valid === true && Math.abs(sample.t - point.t) < 0.05,
                            );
                            if (!camera) return [];
                            const length = 16;
                            const radians = (camera.yaw * Math.PI) / 180;
                            const cx = projection.px(point.x);
                            const cy = projection.py(point.y);
                            return (
                              <line
                                key={`heading-${point.t}`}
                                className="spatial-heading"
                                x1={cx}
                                y1={cy}
                                x2={cx + Math.sin(radians) * length}
                                y2={cy - Math.cos(radians) * length}
                              />
                            );
                          })
                        : null}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
          <div className="spatial-legend">
            {runs.map(({ track, index, runs: trackRuns }) => {
              const scrub = trackRuns.map(run => sampleTrack(run, scrubT)).find(Boolean) ?? null;
              return (
              <button
                key={track.actor}
                type="button"
                className={`spatial-legend__item${track.actor === player ? ' is-pov' : ''}${
                  hovered === track.actor ? ' is-hovered' : ''
                }`}
                title={`${track.operator ?? 'Unknown operator'} · ${stanceText(stanceFromValue(scrub?.stance))}`}
                onMouseEnter={() => setHovered(track.actor)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(track.actor)}
                onBlur={() => setHovered(null)}
              >
                <span className="spatial-legend__swatch" style={{ background: trackColor(index) }} />
                <OperatorIcon operator={track.operator} size={23} />
                <span className="spatial-legend__name">{track.actor}</span>
                <StanceGlyph reading={stanceFromValue(scrub?.stance)} />
                <span className="spatial-legend__meta">
                  {track.operator ? `${track.operator} · ` : ''}
                  {trackRuns.reduce((total, run) => total + run.length, 0)} pts
                </span>
              </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="spatial-viewport spatial-viewport--empty">
          <svg className="spatial-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true">
            <defs>
              <pattern id={gridId} width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" className="spatial-grid-line" fill="none" />
              </pattern>
            </defs>
            <rect width={VIEW_W} height={VIEW_H} fill={`url(#${gridId})`} />
          </svg>
          <div className="spatial-lock">
            <span className="spatial-lock__icon">
              <LockIcon />
            </span>
            <h3>{isAnnotated ? 'No valid annotated samples' : 'No verified positions'}</h3>
            <p>{scene.reason}</p>
            <p className="spatial-lock__small">
              Nothing is plotted. No route, angle, floor change or line of sight is implied.
            </p>
          </div>
        </div>
      )}

      <div className="spatial-stats">
        <SpatialStat label="Tracks" value={String(scene.actorCount)} />
        <SpatialStat
          label="Valid samples"
          value={`${scene.validSampleCount}/${scene.sampleCount}`}
        />
        <SpatialStat
          label="Camera"
          value={isAnnotated ? 'Not claimed' : String(scene.cameraSampleCount)}
        />
        <SpatialStat
          label="Visibility"
          value={isAnnotated ? 'Not claimed' : String(scene.visibilitySampleCount)}
        />
      </div>

      <div className="spatial-lower">
        <RoundContext
          roundLabel={roundLabel}
          mapName={annotated?.map ?? decodeMap ?? round?.map ?? round?.spatial?.map ?? null}
          site={round?.site ?? reviewRound?.site ?? null}
          groups={groups}
          player={player}
        />
        <div className="spatial-contract">
          <h4>Spatial contract</h4>
          <p className="spatial-contract__version">
            Expected <code>{SPATIAL_CONTRACT_VERSION}</code> {'\u00b7'} payload{' '}
            <code>{isAnnotated ? 'annotated import' : (round?.spatial?.version ?? 'none')}</code>
          </p>
          <ul>
            <li>Versioned round-local time and an actor key</li>
            <li>Coordinates, floor, sample source and explicit validity</li>
            <li>Camera orientation kept separate from position</li>
            <li>Visibility verified independently {'\u2014'} never inferred from proximity</li>
            <li>Gaps preserved; no teleport or spectator bridging</li>
          </ul>
          {isAnnotated ? (
            <ul className="spatial-contract__notes">
              <li>Calibrated annotations, not native replay positions.</li>
              <li>POV visibility and camera orientation are not claimed.</li>
            </ul>
          ) : null}
          {round?.spatial?.notes?.length ? (
            <ul className="spatial-contract__notes">
              {round.spatial.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function SpatialStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="spatial-stat">
      <span className="spatial-stat__value">{value}</span>
      <span className="spatial-stat__label">{label}</span>
    </div>
  );
}

function RoundContext({
  roundLabel,
  mapName,
  site,
  groups,
  player,
}: {
  roundLabel: string;
  mapName: string | null;
  site: string | null;
  groups: { side: string; players: RoundPlayer[] }[];
  player: string | null;
}) {
  return (
    <div className="spatial-context">
      <h4>Round context</h4>
      <dl className="spatial-context__facts">
        <div>
          <dt>Round</dt>
          <dd>{roundLabel}</dd>
        </div>
        <div>
          <dt>Map</dt>
          <dd>{knownMapName(mapName) ?? (mapName || 'Not reported by decode')}</dd>
        </div>
        <div>
          <dt>Site</dt>
          <dd>{site || 'Not reported'}</dd>
        </div>
      </dl>
      {groups.length === 0 ? (
        <p className="spatial-context__empty">No roster was reported for this round.</p>
      ) : (
        <div className="spatial-roster">
          {groups.map((group) => (
            <div className="spatial-roster__group" key={group.side}>
              <div className="spatial-roster__head">
                <span className={`side-dot side-dot--${sideTone(group.side)}`} />
                {group.side}
                <span className="spatial-roster__count">{group.players.length}</span>
              </div>
              <ul>
                {group.players.map((entry) => (
                  <li
                    key={entry.name}
                    className={entry.name === player ? 'is-pov' : undefined}
                    title={operatorLabel(entry.operator)}
                  >
                    <span className="spatial-roster__name">{entry.name}</span>
                    <span className="spatial-roster__op">{operatorLabel(entry.operator)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function groupRoster(roster: RoundPlayer[]): { side: string; players: RoundPlayer[] }[] {
  const map = new Map<string, RoundPlayer[]>();
  for (const entry of roster) {
    const side = sideLabel(entry.side);
    const bucket = map.get(side) ?? [];
    bucket.push(entry);
    map.set(side, bucket);
  }
  const rank = (side: string) => (side === 'Defense' ? 0 : side === 'Attack' ? 1 : 2);
  return [...map.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([side, players]) => ({ side, players }));
}
