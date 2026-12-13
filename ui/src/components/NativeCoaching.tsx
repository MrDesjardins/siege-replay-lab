import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type {
  CoachingFinding,
  CoachingResponse,
  CoachingRound,
  NativePayload,
} from '../types';
import { clockLabel, fmtSeconds, teamColor } from '../lib/nativeTracks';
import { elapsedAxis } from '../lib/chartAxis';
import { evidenceRows } from '../lib/findingsFormat';
import { recorderTeam, relativeFindingTitle, teamLabel, teamRelation } from '../lib/teamLabels';
import { getMap3D } from '../aim/data';
import type { Map3D } from '../aim/types';
import { registeredReplayBands, registeredReplayFloor, sheetTransform } from '../lib/replayFloorPlan';
import {
  clampHeatmapView, fitHeatmapView, heatmapMatrix, heatmapWorldBounds, panHeatmapView, zoomHeatmapView, zoomHeatmapViewAt,
  HEATMAP_ZOOM_STEP, type HeatmapRect, type HeatmapView, type HeatmapViewport,
} from '../lib/heatmapView';
import type { PracticeCue, PracticeCueContext, PracticeCuesStore } from '../lib/practiceCues';
import './NativeCoaching.css';
import './CoverageCards.css';
import { OperatorIcon } from './OperatorIcon';
import { TeamPositions } from './TeamPositions';

export interface NativeCoachingProps {
  payload: NativePayload;
  coaching: CoachingResponse;
  round: CoachingRound;
  player: string;
  time: number;
  onSelectRound: (number: number) => void;
  onJump: (item: CoachingFinding) => void;
  onSeekTime: (time: number) => void;
  focusPlayer: string | null;
  onFocusPlayer: (name: string) => void;
  selectedFinding: string | null;
  onSelectFinding: (finding: CoachingFinding) => void;
  cueStore?: PracticeCuesStore;
  cueContext?: PracticeCueContext;
  onOpenCue?: (cue: PracticeCue) => void;
  /** Shared Match Review floor; the heatmap follows it when the band exists. */
  floor?: string | null;
  onFloor?: (floor: string | null) => void;
  initialTab?: CoachTab;
  onTabChange?: (tab: CoachTab) => void;
}

const SEVERITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, positive: 3, info: 4 };

type CoachTab = 'findings' | 'rounds' | 'spacing' | 'heatmap' | 'picks';

const COACH_TABS: { id: CoachTab; label: string }[] = [
  { id: 'findings', label: 'Findings' },
  { id: 'rounds', label: 'Rounds' },
  { id: 'spacing', label: 'Spacing' },
  { id: 'heatmap', label: 'Heatmap' },
  { id: 'picks', label: 'Picks' },
];

function CoachTabs({ tab, onChange }: { tab: CoachTab; onChange: (next: CoachTab) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const index = COACH_TABS.findIndex((entry) => entry.id === tab);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % COACH_TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + COACH_TABS.length) % COACH_TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = COACH_TABS.length - 1;
    else return;
    event.preventDefault();
    const target = COACH_TABS[next];
    onChange(target.id);
    refs.current[target.id]?.focus();
  };
  return (
    <div className="coach-tabs" role="tablist" aria-label="Coaching views" onKeyDown={onKeyDown}>
      {COACH_TABS.map((entry) => (
        <button
          key={entry.id}
          ref={(node) => { refs.current[entry.id] = node; }}
          type="button"
          role="tab"
          id={`coach-tab-${entry.id}`}
          aria-selected={tab === entry.id}
          aria-controls={`coach-panel-${entry.id}`}
          tabIndex={tab === entry.id ? 0 : -1}
          onClick={() => onChange(entry.id)}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}

function FindingCard({
  item, selected, onSelect, onJump, payload, compact = false,
}: {
  item: CoachingFinding;
  selected: boolean;
  onSelect: () => void;
  onJump: NativeCoachingProps['onJump'];
  payload: NativePayload;
  compact?: boolean;
}) {
  const title = relativeFindingTitle(item.title, payload);
  return (
    <li className={`coach-finding coach-finding--${item.severity}${selected ? ' is-selected' : ''}`}>
      <button
        type="button"
        onClick={onSelect}
        onDoubleClick={() => onJump(item)}
        aria-pressed={selected}
        aria-label={`${selected ? 'Selected: ' : ''}${title}. Round ${item.round ?? 'unknown'}, ${item.clock ?? 'unknown clock'}.`}
      >
        <span className="coach-finding__head">
          <span className={`coach-badge coach-badge--${item.severity}`}>{item.severity}</span>
          <span className="coach-finding__round">R{item.round ?? '—'}</span>
          <span className="coach-finding__title">{title}</span>
          <span className="coach-finding__clock">{item.clock ?? 'Unavailable'}</span>
        </span>
        {compact ? <span className="coach-finding__why">{item.whyItMatters}</span> : null}
      </button>
    </li>
  );
}

function FindingDetail({
  item, round, onJump, payload, cueStore, cueContext,
}: {
  item: CoachingFinding;
  round: CoachingRound;
  onJump: NativeCoachingProps['onJump'];
  payload: NativePayload;
  cueStore?: PracticeCuesStore;
  cueContext?: PracticeCueContext;
}) {
  const rows = evidenceRows(item, payload);
  const title = relativeFindingTitle(item.title, payload);
  const [cueStatus, setCueStatus] = useState<string | null>(null);
  const existingCue = cueStore?.cueFor(item, cueContext) ?? null;
  const saveCue = () => {
    if (!cueStore || !cueContext) return;
    const result = cueStore.saveCue(item, cueContext);
    setCueStatus(result.ok ? 'Practice cue saved with this exact source.' : result.reason);
  };
  return (
    <article className={`coach-detail coach-detail--${item.severity}`} aria-live="polite">
      <div className="coach-detail__top">
        <span className={`coach-badge coach-badge--${item.severity}`}>{item.severity}</span>
        <span className="coach-detail__meta">
          Round {item.round ?? round.number} · {item.phase ?? 'phase unknown'} · {item.clock ?? 'clock unavailable'}
        </span>
        <span className="coach-detail__impact">impact {item.impact}</span>
      </div>
      <h3>{title}</h3>
      <p className="coach-detail__why">{item.whyItMatters}</p>
      {rows.length ? (
        <dl className="coach-detail__evidence">
          {rows.map((row, index) => (
            <div key={`${row.label}-${index}`}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="coach-empty">No numeric evidence for this finding.</p>}
      <p className="coach-detail__line"><strong>Limit:</strong> {item.limit ?? 'Positions and feed order only.'}</p>
      <p className="coach-detail__line"><strong>Method:</strong> {item.method ?? 'Deterministic native-track pass.'}</p>
      <p className="coach-detail__line">
        <strong>Response rule:</strong>{' '}
        {item.category === 'trade' || item.category === 'untraded_death'
          ? 'Coaching counts a reply only from the kill feed within 5 s. Aim reconciles duels within 3 s; a 3–5 s reply is a Coaching trade but not an Aim trade.'
          : 'Feed order and decoded positions only. Proximity never creates a reply.'}
      </p>
      <div className="coach-detail__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => onJump(item)}
        >
          Show on map {item.clock ? `· ${item.clock}` : ''}
        </button>
        {cueStore && cueContext ? (
          <button type="button" className="btn btn--ghost" onClick={saveCue}>
            {existingCue ? 'Refresh practice cue' : 'Save practice cue'}
          </button>
        ) : null}
        {existingCue ? <span className="coach-cue-flag">Saved cue</span> : null}
        {cueStatus ? <span className="coach-cue-status" role="status">{cueStatus}</span> : null}
      </div>
    </article>
  );
}

function tempoPosition(t: number | null, duration: number): string | null {
  if (t === null || duration <= 0) return null;
  return `${Math.min(100, Math.max(0, (t / duration) * 100))}%`;
}

function RoundCard({
  round, player, onSelect, selected,
}: {
  round: CoachingRound;
  player: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const stats = round.playerStats[player];
  const kost = round.kost[player];
  const trades = round.trades[player];
  const team = stats?.team ?? null;
  const won = round.winner !== null && team !== null ? round.winner === team : null;
  const duration = round.durationSeconds || 225;
  const confirmed = kost
    ? (kost.kostConfirmed ?? (kost.kill || kost.survived || kost.traded))
    : false;
  return (
    <button
      type="button"
      className={`coach-round${selected ? ' is-selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`Round ${round.number}${round.site ? `, ${round.site}` : ''}, ${won === null ? 'outcome unknown' : won ? 'won' : 'lost'}, KOST ${confirmed ? 'confirmed' : 'not confirmed'}`}
    >
      <span className="coach-round__head">
        <strong>R{round.number}</strong>
        <span className={`coach-round__result coach-round__result--${won === null ? 'unknown' : won ? 'won' : 'lost'}`}>
          {won === null ? '—' : won ? 'Won' : 'Lost'}
        </span>
        <span className="coach-round__site">{round.site ?? 'Site unknown'}</span>
      </span>
      <span className="coach-tempo" aria-label="Tempo against the round clock">
        <span className="coach-tempo__track" />
        {round.tempo.entryT !== null ? (
          <span className="coach-tempo__marker coach-tempo__marker--entry"
            style={{ left: tempoPosition(round.tempo.entryT, duration) ?? '' }}
            title={`First attacker entry ${round.tempo.entryClock ?? ''}`} />
        ) : null}
        {round.tempo.nearObjectiveT !== null ? (
          <span className="coach-tempo__marker coach-tempo__marker--objective"
            style={{ left: tempoPosition(round.tempo.nearObjectiveT, duration) ?? '' }}
            title={`First attacker within 10 m of the objective ${round.tempo.nearObjectiveClock ?? ''}`} />
        ) : null}
        {round.tempo.plantT !== null ? (
          <span className="coach-tempo__marker coach-tempo__marker--plant"
            style={{ left: tempoPosition(round.tempo.plantT, duration) ?? '' }}
            title={`Plant ${round.tempo.plantClock ?? ''}`} />
        ) : null}
      </span>
      <span className="coach-round__tempo-label">
        <span>{round.tempo.entryClock ? `entry ${round.tempo.entryClock}` : 'no entry'}</span>
        <span className={`coach-verdict coach-verdict--${round.tempo.verdict.replace(' ', '-')}`}>
          {round.tempo.verdict}
        </span>
        <span>{round.tempo.plantClock ? `plant ${round.tempo.plantClock}` : 'no plant'}</span>
      </span>
      <span className="coach-kost" aria-label="KOST for the selected player">
        {(['kill', 'objective', 'survived', 'traded'] as const).map((key) => {
          const reportedOnly = key === 'objective' && Boolean(kost?.objective) && !kost?.objectiveVerified;
          return (
            <span
              key={key}
              className={`coach-kost__chip${kost?.[key] ? (reportedOnly ? ' is-reported' : ' is-on') : ''}`}
              title={reportedOnly
                ? 'Reported planter (attribution unverified; not counted in confirmed KOST)'
                : key}
            >
              {key[0].toUpperCase()}
            </span>
          );
        })}
        <span className="coach-kost__confirmed">
          {confirmed ? 'confirmed' : 'not confirmed'}
        </span>
        <span className="coach-round__trade">
          trades {trades?.tradeKills ?? 0} / untraded {trades?.untraded ?? 0}
        </span>
        <span className="coach-round__trade">
          isolated {stats?.isolatedDeaths ?? 0}
        </span>
      </span>
    </button>
  );
}

function SpacingChart({ round, payload, time, onSeek }: { round: CoachingRound; payload: NativePayload; time: number; onSeek: (time: number) => void }) {
  const yours = recorderTeam(payload);
  // One mapping drives both the strokes and the legend. The recorder's team is
  // always solid, so a team-0 recorder never sees the labels reversed.
  const solidTeam = yours === null ? 0 : yours;
  const dashedTeam = 1 - solidTeam;
  const solidLabel = teamRelation(payload, solidTeam);
  const dashedLabel = teamRelation(payload, dashedTeam);
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragPointer = useRef<{ id: number; x: number; y: number; seeking: boolean } | null>(null);
  // The viewBox tracks the rendered CSS width so a 12 px label stays 12 CSS px
  // instead of shrinking with the chart on a phone.
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? 0);
      if (next >= 240) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const height = width >= 400 ? 280 : 236;
  const padLeft = 46;
  const padRight = 14;
  const padTop = 24;
  const padBottom = 38;
  const chartWidth = Math.max(240, width - 2);
  const plotWidth = Math.max(60, chartWidth - padLeft - padRight);
  const plotHeight = Math.max(60, height - padTop - padBottom);
  const series = round.spacing ?? [];
  const maxSpread = Math.max(1, ...series.flatMap((sample) => sample.teams.map((team) => team.spread ?? 0)));
  const yMax = Math.max(1, Math.ceil(maxSpread));
  const duration = Math.max(1, round.durationSeconds || 225);
  const axis = elapsedAxis(duration);
  const xAt = (t: number) => padLeft + Math.max(0, Math.min(1, t / duration)) * plotWidth;
  const yAt = (spread: number) => padTop + (1 - Math.max(0, Math.min(1, spread / yMax))) * plotHeight;
  const step = series.length > 1 ? (series[series.length - 1].t - series[0].t) / (series.length - 1) : 1;
  const gapLimit = Math.max(1.5, step * 1.5);
  const lines = [0, 1].map((team) => {
    const segments: string[][] = [];
    let current: string[] = [];
    let lastT: number | null = null;
    for (const sample of series) {
      const entry = sample.teams.find((item) => item.team === team);
      if (!entry || entry.spread === null
        || (typeof entry.rosterCount === 'number' && entry.count < entry.rosterCount)) {
        if (current.length > 1) segments.push(current);
        current = [];
        lastT = null;
        continue;
      }
      if (lastT !== null && sample.t - lastT > gapLimit) {
        if (current.length > 1) segments.push(current);
        current = [];
      }
      current.push(`${xAt(sample.t).toFixed(1)},${yAt(entry.spread).toFixed(1)}`);
      lastT = sample.t;
    }
    if (current.length > 1) segments.push(current);
    return { team, segments };
  });
  const seekAt = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = ((clientX - rect.left) / rect.width) * chartWidth;
    onSeek(Math.max(0, Math.min(duration, ((x - padLeft) / plotWidth) * duration)));
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="coach-chart-wrap" ref={wrapRef}>
      <svg
        ref={svgRef}
        className="coach-chart coach-chart--interactive"
        viewBox={`0 0 ${chartWidth} ${height}`}
        role="img"
        aria-label={`Team spread over the round, in metres. Solid is ${solidLabel}, dashed is ${dashedLabel}. Horizontal axis is elapsed time since preparation started. Vertical marks are deaths; each gives its phase HUD clock in a tooltip. Lines break where a team has no sampled position. Drag or use the slider to move the playhead.`}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return;
          const seeking = event.pointerType !== 'touch';
          dragPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, seeking };
          event.currentTarget.setPointerCapture?.(event.pointerId);
          if (seeking) seekAt(event.clientX);
        }}
        onPointerMove={event => {
          const drag = dragPointer.current;
          if (!drag || drag.id !== event.pointerId) return;
          const dx = Math.abs(event.clientX - drag.x);
          const dy = Math.abs(event.clientY - drag.y);
          if (dx >= 8 && dx > dy) drag.seeking = true;
          if (drag.seeking) seekAt(event.clientX);
        }}
        onPointerUp={event => {
          const drag = dragPointer.current;
          if (!drag || drag.id !== event.pointerId) return;
          if (drag.seeking || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) seekAt(event.clientX);
          dragPointer.current = null;
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        }}
        onPointerCancel={() => { dragPointer.current = null; }}
        onLostPointerCapture={() => { dragPointer.current = null; }}
      >
        {ticks.map((fraction) => {
          const value = yMax * fraction;
          const y = yAt(value);
          return <g key={`y-${fraction}`}>
            <line x1={padLeft} x2={padLeft + plotWidth} y1={y} y2={y} className="coach-chart__grid" />
            <text x={padLeft - 7} y={y + 4} textAnchor="end" className="coach-chart__label">
              {Math.round(value)} m
            </text>
          </g>;
        })}
        {ticks.map((fraction, index) => {
          const t = duration * fraction;
          return <text key={`x-${fraction}`} x={xAt(t)} y={padTop + plotHeight + 17}
            textAnchor={index === 0 ? 'start' : index === ticks.length - 1 ? 'end' : 'middle'}
            className="coach-chart__label">
            {fmtSeconds(t)}
          </text>;
        })}
        <line x1={padLeft} y1={padTop + plotHeight} x2={padLeft + plotWidth} y2={padTop + plotHeight} className="coach-chart__axis" />
        <line x1={padLeft} y1={padTop} x2={padLeft} y2={padTop + plotHeight} className="coach-chart__axis" />
        {round.deaths.map((death, index) => {
          const x = xAt(death.t);
          return (
            <line key={`${death.t}-${index}`} x1={x} y1={padTop} x2={x} y2={padTop + plotHeight}
              className={`coach-chart__death${death.isolated ? ' is-isolated' : ''}`}>
              <title>
                {`${death.isolated ? 'Isolated death' : 'Death'} · ${clockLabel(death.t, round.plantT)} HUD clock · ${fmtSeconds(death.t)} elapsed`}
              </title>
            </line>
          );
        })}
        {lines.flatMap((line) => line.segments.map((points, index) => (
          <polyline key={`${line.team}-${index}`} points={points.join(' ')} fill="none"
            stroke={teamColor(line.team)} strokeWidth={2.4}
            strokeDasharray={line.team === dashedTeam ? '7 5' : undefined}
            strokeLinejoin="round" />
        )))}
        <line x1={xAt(time)} x2={xAt(time)} y1={padTop} y2={padTop + plotHeight}
          stroke="var(--accent)" strokeWidth={2} aria-hidden="true" />
        <text x={padLeft} y={padTop - 8} className="coach-chart__label">spread in metres</text>
        <text x={padLeft + plotWidth} y={padTop - 8} textAnchor="end" className="coach-chart__label">
          {axis.start}–{axis.end} {axis.unit}
        </text>
      </svg>
      <div className="coach-chart-legend" aria-label="Spacing chart legend">
        <span><i className="coach-chart-legend__line" style={{ background: teamColor(solidTeam) }} />{solidLabel} · solid</span>
        <span><i className="coach-chart-legend__line coach-chart-legend__line--dashed" style={{ color: teamColor(dashedTeam) }} />{dashedLabel} · dashed</span>
        <span><i className="coach-chart-legend__death" />Death</span>
        <span><i className="coach-chart-legend__death coach-chart-legend__death--isolated" />Isolated death</span>
        <span><i className="coach-chart-legend__cursor" />Playhead</span>
      </div>
      <label className="coach-chart-range">
        <span className="sr-only">Seek round time from the spacing chart</span>
        <input type="range" min={0} max={duration} step={0.1}
          value={Math.max(0, Math.min(duration, time))}
          aria-label="Seek round time from the spacing chart"
          onChange={event => onSeek(Number(event.target.value))} />
      </label>
    </div>
  );
}

function Heatmap({ payload, round, player, registration, floor: sharedFloor, onFloor }: {
  payload: NativePayload; round: CoachingRound; player: string; registration?: string | null;
  floor?: string | null; onFloor?: (floor: string | null) => void;
}) {
  const [mode, setMode] = useState<'player' | 'team'>('player');
  const [phase, setPhase] = useState<'all' | 'prep' | 'action' | 'postplant'>('all');
  const [floorChoice, setFloorChoice] = useState<string | null>(null);
  const team = round.playerStats[player]?.team ?? null;
  const sourceNames = useMemo(() => mode !== 'team' || team === null
    ? [player]
    : (round.teamStats.find((entry) => entry.team === team)?.players ?? [player]), [mode, player, round.teamStats, team]);
  const hasPhaseData = phase === 'all' || sourceNames.some(name => round.positions[name]?.heatmapsByPhase?.[phase] !== undefined);
  const cells = useMemo(() => {
    const merged = new Map<string, { floor: string; cx: number; cy: number; x: number; y: number; count: number; dwellS: number }>();
    for (const name of sourceNames) {
      const list = phase === 'all'
        ? (round.heatmaps[name] ?? [])
        : (round.positions[name]?.heatmapsByPhase?.[phase] ?? []);
      for (const cell of list) {
        const key = `${cell.floor}:${cell.cx}:${cell.cy}`;
        const entry = merged.get(key);
        if (entry) {
          entry.count += cell.count;
          entry.dwellS += cell.dwellS;
        } else {
          merged.set(key, { ...cell });
        }
      }
    }
    return [...merged.values()];
  }, [phase, round, sourceNames]);
  const [loadedMap, setLoadedMap] = useState<{ slug: string; map: Map3D } | null>(null);
  const slug = registration;
  const map = loadedMap && loadedMap.slug === slug ? loadedMap.map : null;
  useEffect(() => {
    if (!slug) return;
    let live = true;
    getMap3D(slug).then(value => { if (live) setLoadedMap(value ? { slug, map: value } : null); }, () => { if (live) setLoadedMap(null); });
    return () => { live = false; };
  }, [slug]);
  // Registered bands are the floor truth the replay map uses. Fall back to the
  // decoded labels only when this map has no registration.
  const bands = useMemo(() => registeredReplayBands(map), [map]);
  const floors = useMemo(() => [...new Set([...bands.map(band => band.name), ...cells.map(cell => cell.floor)])], [bands, cells]);
  const defaultFloor = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cell of cells) {
      counts.set(cell.floor, (counts.get(cell.floor) ?? 0) + cell.count);
    }
    return floors.reduce<string | null>((best, name) =>
      best === null || (counts.get(name) ?? 0) > (counts.get(best) ?? 0) ? name : best, null);
  }, [cells, floors]);
  const active = sharedFloor && floors.includes(sharedFloor) ? sharedFloor
    : floorChoice !== null && floors.includes(floorChoice) ? floorChoice : defaultFloor;
  const floorCells = cells.filter((cell) => cell.floor === active);
  const max = Math.max(1, ...floorCells.map((cell) => cell.count));
  const label = mode === 'team'
    ? `Team ${(team ?? 0) + 1} (${sourceNames.length} players)`
    : player;
  const phaseLabel = phase === 'all' ? 'all phases' : phase === 'postplant' ? 'post-plant' : phase;
  const occupancyDenominator = (() => {
    if (!round.occupancy) return null;
    if (mode === 'team') {
      const teamOccupancy = round.occupancy.teams.find((entry) => entry.team === team);
      if (!teamOccupancy) return null;
      const phases = phase === 'all'
        ? Object.values(teamOccupancy.phases)
        : [teamOccupancy.phases[phase]].filter(Boolean);
      if (!phases.length) return null;
      return {
        tracked: phases.reduce((sum, entry) => sum + entry.trackedSeconds, 0),
        denominator: phases.reduce((sum, entry) => sum + entry.denominatorS, 0),
        basis: 'phase seconds x roster',
      };
    }
    const playerOccupancy = round.occupancy.players[player];
    if (!playerOccupancy) return null;
    const phases = phase === 'all'
      ? Object.values(playerOccupancy.phases)
      : [playerOccupancy.phases[phase]].filter(Boolean);
    if (!phases.length) return null;
    return {
      tracked: phases.reduce((sum, entry) => sum + entry.trackedSeconds, 0),
      denominator: phases.reduce((sum, entry) => sum + entry.phaseSeconds, 0),
      basis: 'phase seconds',
    };
  })();
  const bounds = payload.bounds;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const panPointer = useRef<{
    id: number; x: number; y: number; panX: number; panY: number; zoom: number;
    panning: boolean; captured: boolean;
  } | null>(null);
  // Match the viewBox to the rendered width so the floor plan reads at full
  // width instead of shrinking to a 320 px thumbnail.
  const [width, setWidth] = useState(640);
  const [view, setView] = useState<HeatmapView>(fitHeatmapView);
  // Latest layout for the native wheel listener, which outlives a render.
  const wheelState = useRef<{ view: HeatmapView; content: HeatmapRect; viewport: HeatmapViewport; chartWidth: number } | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Native and non-passive so zooming does not also scroll the page. At the
    // zoom limit the wheel is left alone, so the page scrolls past the map.
    const onWheel = (event: WheelEvent) => {
      const current = wheelState.current;
      const rect = svg.getBoundingClientRect();
      if (!current || !rect.width || !event.deltaY) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      const factor = Math.exp(-Math.max(-120, Math.min(120, delta)) * (event.ctrlKey ? 0.01 : 0.002));
      const unit = current.chartWidth / rect.width;
      const anchor = { x: (event.clientX - rect.left) * unit, y: (event.clientY - rect.top) * unit };
      const next = zoomHeatmapViewAt(current.view, factor, anchor, current.content, current.viewport);
      if (next.zoom === current.view.zoom) return;
      event.preventDefault();
      current.view = next;
      setView(next);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  });
  // A floor, map or round change swaps the plan and cells, so reset rather than
  // carry a zoom made for different geometry. Phase and scope keep the view.
  useEffect(() => { setView(fitHeatmapView()); }, [active, slug, round.number]);
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? 0);
      if (next >= 240) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const plan = registeredReplayFloor(map, bands.find(band => band.name === active));
  const [imageState, setImageState] = useState<{ url: string; loaded: boolean } | null>(null);
  const image = plan?.image;
  const planCorners = image && !(imageState?.url === image && !imageState.loaded) ? plan?.imageCorners ?? null : null;
  const world = useMemo(
    () => heatmapWorldBounds(bounds, planCorners ?? [], floorCells),
    [bounds, planCorners, floorCells],
  );
  const pad = 12;
  const spanX = Math.max(1, world.x[1] - world.x[0]);
  const spanY = Math.max(1, world.y[1] - world.y[0]);
  const chartWidth = Math.max(240, width - 2);
  const idealHeight = ((chartWidth - pad * 2) * spanY) / spanX + pad * 2;
  const height = Math.min(620, Math.max(240, idealHeight));
  const scale = Math.min((chartWidth - pad * 2) / spanX, (height - pad * 2) / spanY);
  const offsetX = pad + Math.max(0, chartWidth - pad * 2 - spanX * scale) / 2;
  const offsetY = pad + Math.max(0, height - pad * 2 - spanY * scale) / 2;
  const project = (x: number, y: number): [number, number] =>
    // World +y is up on screen, as on the registered blueprint sheets.
    [offsetX + (x - world.x[0]) * scale, offsetY + (world.y[1] - y) * scale];
  const transform = planCorners ? sheetTransform(planCorners, project) : null;
  const planProjected = Boolean(transform && image && imageState?.url === image && imageState.loaded);
  const viewport = { width: chartWidth, height };
  const content = { x: offsetX, y: offsetY, width: spanX * scale, height: spanY * scale };
  // Always render a bounded view: a resize or plan swap cannot leave content
  // panned out of the frame.
  const boundedView = clampHeatmapView(view, content, viewport);
  const matrix = heatmapMatrix(boundedView, viewport);
  const setBoundedView = (next: HeatmapView) => setView(next);
  const zoomBy = (factor: number) => setBoundedView(zoomHeatmapView(boundedView, factor, content, viewport));
  const resetView = () => setBoundedView(fitHeatmapView());
  wheelState.current = { view: boundedView, content, viewport, chartWidth };
  const panStep = 26;
  return (
    <div className="coach-heatmap" ref={wrapRef}>
      <div className="coach-heatmap__head">
        <strong>{label}</strong>
        <select value={mode} onChange={(event) => setMode(event.target.value as 'player' | 'team')} aria-label="Heatmap scope">
          <option value="player">Selected player</option>
          <option value="team">Team</option>
        </select>
        <select value={phase} onChange={(event) => setPhase(event.target.value as typeof phase)} aria-label="Heatmap phase">
          <option value="all">All phases</option>
          <option value="prep">Prep</option>
          <option value="action">Action</option>
          <option value="postplant">Post-plant</option>
        </select>
        {floors.length > 1 ? (
          <select value={active ?? ''} onChange={(event) => { setFloorChoice(event.target.value); onFloor?.(event.target.value); }} aria-label="Heatmap floor">
            {floors.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        ) : <span>{active ?? 'no floor samples'}</span>}
        <span className="coach-heatmap__dwell">
          {phaseLabel} · {floorCells.reduce((sum, cell) => sum + cell.dwellS, 0).toFixed(0)} s sampled
          {occupancyDenominator
            ? ` · ${occupancyDenominator.tracked.toFixed(0)} s tracked of ${occupancyDenominator.denominator.toFixed(0)} s possible (${occupancyDenominator.basis})`
            : ' · occupancy denominator unavailable'}
        </span>
        <div className="coach-heatmap__zoom" role="group" aria-label="Heatmap zoom and pan">
          <button type="button" disabled={!hasPhaseData} onClick={() => zoomBy(1 / HEATMAP_ZOOM_STEP)}
            aria-label="Zoom out heatmap" title="Zoom out (−)">Zoom out</button>
          <span className="coach-heatmap__zoom-value" aria-live="polite">{Math.round(boundedView.zoom * 100)}%</span>
          <button type="button" disabled={!hasPhaseData} onClick={() => zoomBy(HEATMAP_ZOOM_STEP)}
            aria-label="Zoom in heatmap" title="Zoom in (+)">Zoom in</button>
          <button type="button" disabled={!hasPhaseData || boundedView.zoom === 1 && boundedView.panX === 0 && boundedView.panY === 0}
            onClick={resetView} aria-label="Fit heatmap to the floor" title="Fit/reset (0)">Fit</button>
        </div>
      </div>
      {!hasPhaseData ? <p className="coach-note">Phase coverage is unavailable for this decode.</p> : <svg
        ref={svgRef}
        viewBox={`0 0 ${chartWidth} ${height}`}
        className="coach-heatmap__svg"
        role="img"
        tabIndex={0}
        aria-label={`${label} heatmap on ${active ?? 'no floor'} for ${phaseLabel}. ${planProjected ? `Aligned to the registered ${plan?.name} plan.` : 'No registered plan for this floor; a world-coordinate grid is shown.'} Drag or use arrow keys to pan; mouse wheel, plus and minus keys, or the Zoom in/out and Fit controls above the map zoom. Cells and the floor image share one bounded view.`}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (!rect.width) return;
          const mouse = event.pointerType !== 'touch';
          panPointer.current = {
            id: event.pointerId, x: event.clientX, y: event.clientY,
            panX: boundedView.panX, panY: boundedView.panY, zoom: boundedView.zoom,
            panning: mouse, captured: mouse,
          };
          // Touch keeps the browser's vertical scroll until a horizontal drag
          // actually starts; only then do we capture the pointer.
          if (mouse) event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={event => {
          const drag = panPointer.current;
          if (!drag || drag.id !== event.pointerId) return;
          const dx = event.clientX - drag.x;
          const dy = event.clientY - drag.y;
          if (!drag.panning && Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy)) {
            drag.panning = true;
            if (!drag.captured) {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              drag.captured = true;
            }
          }
          if (!drag.panning) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (!rect.width) return;
          const unit = chartWidth / rect.width;
          setBoundedView(panHeatmapView(
            { zoom: drag.zoom, panX: drag.panX, panY: drag.panY },
            dx * unit, dy * unit, content, viewport,
          ));
        }}
        onPointerUp={event => {
          const drag = panPointer.current;
          if (!drag || drag.id !== event.pointerId) return;
          panPointer.current = null;
          if (drag.captured) event.currentTarget.releasePointerCapture?.(event.pointerId);
        }}
        onPointerCancel={() => { panPointer.current = null; }}
        onLostPointerCapture={() => { panPointer.current = null; }}
        onKeyDown={event => {
          const step = event.shiftKey ? panStep * 3 : panStep;
          if (event.key === '+' || event.key === '=') {
            event.preventDefault(); zoomBy(HEATMAP_ZOOM_STEP);
          } else if (event.key === '-' || event.key === '_') {
            event.preventDefault(); zoomBy(1 / HEATMAP_ZOOM_STEP);
          } else if (event.key === '0') {
            event.preventDefault(); resetView();
          } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight'
            || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const dx = event.key === 'ArrowLeft' ? step : event.key === 'ArrowRight' ? -step : 0;
            const dy = event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0;
            setBoundedView(panHeatmapView(boundedView, dx, dy, content, viewport));
          }
        }}
      >
        <rect x={0} y={0} width={chartWidth} height={height} className="coach-heatmap__bg" />
        <g transform={`translate(${matrix.tx.toFixed(3)} ${matrix.ty.toFixed(3)}) scale(${matrix.scale.toFixed(4)})`}>
          {!planProjected && <>
            {[0.25, 0.5, 0.75].map(fraction => {
              const [gx] = project(world.x[0] + spanX * fraction, world.y[0]);
              const [, gy] = project(world.x[0], world.y[0] + spanY * fraction);
              return <g key={fraction} className="coach-heatmap__grid">
                <line x1={gx} x2={gx} y1={offsetY} y2={offsetY + spanY * scale} vectorEffect="non-scaling-stroke" />
                <line x1={offsetX} x2={offsetX + spanX * scale} y1={gy} y2={gy} vectorEffect="non-scaling-stroke" />
              </g>;
            })}
          </>}
          {transform && image ? <image key={image} href={image} x={0} y={0} width={1} height={1}
            onLoad={() => setImageState({ url: image, loaded: true })}
            onError={() => setImageState({ url: image, loaded: false })}
            transform={`matrix(${transform.map(value => value.toFixed(4)).join(' ')})`}
            preserveAspectRatio="none" opacity={0.55} /> : null}
          {floorCells.map((cell) => {
            const [x, y] = project(cell.x - 1, cell.y + 1);
            const intensity = 0.12 + 0.75 * (cell.count / max);
            return (
              <rect key={`${cell.cx}-${cell.cy}`} x={x} y={y}
                width={2 * scale} height={2 * scale}
                fill={`rgba(76,201,240,${intensity.toFixed(3)})`}
                stroke="rgba(76,201,240,0.12)" vectorEffect="non-scaling-stroke" />
            );
          })}
        </g>
      </svg>}
      {hasPhaseData && <p className="coach-note">{planProjected
        ? `Floor ${active ?? '—'} is aligned to the registered ${plan?.name} plan; cells use the same world coordinates as the replay map.`
        : `No registered plan for ${active ?? 'this floor'}; the grid is world coordinates, not rooms.`}
        {' '}Color is relative to the most sampled cell in this view; intensity is not comparable across filters.</p>}
    </div>
  );
}

export function NativeCoaching({
  payload, coaching, round, player, time, onSelectRound, onJump, onSeekTime,
  focusPlayer, onFocusPlayer, selectedFinding, onSelectFinding,
  cueStore, cueContext, floor, onFloor, initialTab, onTabChange,
}: NativeCoachingProps) {
  const stats = round.playerStats[player];
  const focus = focusPlayer ?? player;
  const [showAll, setShowAll] = useState(false);
  const [scope, setScope] = useState<'you' | 'round'>('you');
  const [tab, setTab] = useState<CoachTab>(initialTab ?? 'findings');
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const changeTab = (next: CoachTab) => {
    setTab(next);
    onTabChange?.(next);
  };
  const findings = useMemo(
    () => [...(round.findings ?? [])].sort(
      (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) || b.impact - a.impact,
    ),
    [round.findings],
  );
  const forYou = useMemo(
    () => findings.filter((item) => (
      item.subject ? item.subject === player : item.players.includes(player)
    )),
    [findings, player],
  );
  const scoped = scope === 'you' ? forYou : findings;
  const selected = findings.find((item) => item.id === selectedFinding) ?? scoped[0] ?? null;
  const visible = showAll ? scoped : scoped.slice(0, 5);
  const lineup = Object.values(round.playerStats).sort((a, b) => (a.team ?? 0) - (b.team ?? 0));
  const position = stats?.position;
  const confirmedRounds = coaching.rounds.filter((entry) => {
    const value = entry.kost[player];
    return value ? (value.kostConfirmed ?? (value.kill || value.survived || value.traded)) : false;
  }).length;
  const unverifiedRounds = coaching.rounds.filter(
    (entry) => entry.kost[player]?.kostWithUnverifiedObjective,
  ).length;
  const yourTeam = recorderTeam(payload);
  const solidTeam = yourTeam === null ? 0 : yourTeam;
  const dashedTeam = 1 - solidTeam;

  return (
    <section className="panel native-coaching" aria-labelledby="native-coaching-title">
      <header className="panel__head panel__head--spread">
        <div>
          <p className="eyebrow">Coaching</p>
          <h2 id="native-coaching-title">Findings for {player}</h2>
        </div>
        <span className="coach-subject">
          {forYou.length} for you · {findings.length} in R{round.number}
        </span>
      </header>

      <p className="coach-kost-summary">
        KOST {confirmedRounds}/{coaching.rounds.length} confirmed
        {unverifiedRounds > confirmedRounds
          ? ` · ${unverifiedRounds}/${coaching.rounds.length} with an unverified objective report`
          : ''}
      </p>

      <CoachTabs tab={tab} onChange={changeTab} />

      <div className="coach-panel" role="tabpanel" id="coach-panel-findings"
        aria-labelledby="coach-tab-findings" hidden={tab !== 'findings'}>
        <div className="coach-scope" role="group" aria-label="Finding scope">
          <button type="button" aria-pressed={scope === 'you'} onClick={() => setScope('you')}>
            For you ({forYou.length})
          </button>
          <button type="button" aria-pressed={scope === 'round'} onClick={() => setScope('round')}>
            Whole round ({findings.length})
          </button>
        </div>

        {selected ? <FindingDetail item={selected} round={round} onJump={onJump} payload={payload}
          cueStore={cueStore} cueContext={cueContext} /> : (
          <p className="coach-empty">No finding for this player in this decode.</p>
        )}

        <div className="coach-ranked">
          <div className="coach-ranked__head">
            <h3 className="coach-section-title">{scope === 'you' ? 'Your findings' : 'Round findings'}</h3>
            <span>{scoped.length} in this {scope === 'you' ? 'player scope' : 'round'}</span>
          </div>
          <ol className="coach-findings">
            {visible.map((item) => (
              <FindingCard
                key={item.id}
                item={item}
                selected={selected?.id === item.id}
                onSelect={() => onSelectFinding(item)}
                onJump={onJump}
                payload={payload}
                compact
              />
            ))}
          </ol>
          {scoped.length > 5 ? (
            <button type="button" className="link-btn" onClick={() => setShowAll((previous) => !previous)}>
              {showAll ? 'Show top 5' : `Show all (${scoped.length})`}
            </button>
          ) : null}
          {scoped.length === 0 ? (
            <p className="coach-empty">No finding names this player in this round. Switch to Whole round.</p>
          ) : null}
        </div>
      </div>

      <div className="coach-panel" role="tabpanel" id="coach-panel-rounds"
        aria-labelledby="coach-tab-rounds" hidden={tab !== 'rounds'}>
        {round.story?.length ? (
          <section className="coach-story" aria-labelledby="coach-story-title">
            <h3 className="coach-section-title" id="coach-story-title">Round story</h3>
            <p className="coach-note">{coaching.storyCriteria ?? 'Supported spatial findings and measured spread changes; the full feed stays available separately.'}</p>
            <ol className="coach-story__list">
              {round.story.map((item) => (
                <li key={`${item.kind}:${item.category}:${item.t}`}>
                  <button type="button" className="coach-story__item" onClick={() => onJump({
                    id: `story:${item.category}:${item.t}`,
                    category: item.category,
                    severity: item.severity,
                    impact: item.impact,
                    title: item.title,
                    whyItMatters: item.kind === 'spacing'
                      ? 'A measured spread change is a moment to review, not proof that a player was exposed.'
                      : '',
                    round: item.jump?.round ?? round.number,
                    t: item.t,
                    clock: item.clock,
                    players: item.players,
                    evidence: item.evidence,
                    jump: { ...item.jump, round: item.jump?.round ?? round.number },
                  })}>
                    <span className="coach-badge coach-badge--info">{item.kind === 'spacing' ? 'spacing' : item.category.replace(/_/g, ' ')}</span>
                    <span>{item.title}</span>
                    <small>{item.clock ?? 'no verified clock'}</small>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        <h3 className="coach-section-title">Round cards</h3>
        {round.feed ? (
          <p className="coach-note">
            Feed order: {round.feed.kills} kills and {round.feed.deaths} deaths recorded;
            {' '}{round.feed.timed} timed, {round.feed.untimed} untimed. Untimed results are
            counted here and kept off the elapsed-time axis.
          </p>
        ) : null}
        <div className="coach-rounds">
          {coaching.rounds.map((entry) => (
            <RoundCard key={entry.number} round={entry} player={player}
              selected={entry.number === round.number} onSelect={() => onSelectRound(entry.number)} />
          ))}
        </div>
      </div>

      <div className="coach-panel" role="tabpanel" id="coach-panel-spacing"
        aria-labelledby="coach-tab-spacing" hidden={tab !== 'spacing'} tabIndex={0}>
        <h3 className="coach-section-title">Team spacing over time</h3>
         <SpacingChart round={round} payload={payload} time={time} onSeek={onSeekTime} />
        <p className="coach-note">
          Mean distance from the team centroid, sampled at 1 Hz. The horizontal axis is
          elapsed time from preparation start (not the countdown HUD clock); death marks
          carry their HUD clock in a tooltip. {teamRelation(payload, solidTeam)} is
          solid, {teamRelation(payload, dashedTeam)} is dashed. Vertical marks are deaths; red
          marks are isolated deaths. Lines break where a team has no sampled position; no gap is
           bridged. A point is drawn only when every living roster member has a supported sample, so incomplete roster coverage breaks the line. Click the chart to seek, or use the round playback slider. Spacing is horizontal geometry, not visibility.
        </p>
      </div>

      <div className="coach-panel" role="tabpanel" id="coach-panel-heatmap"
        aria-labelledby="coach-tab-heatmap" hidden={tab !== 'heatmap'}>
        <h3 className="coach-section-title">Heatmap by floor</h3>
        <div className="coach-lineup">
          {lineup.map((entry) => (
            <button key={entry.name} type="button"
              className={`coach-lineup__item${entry.name === focus ? ' is-active' : ''}`}
              onClick={() => onFocusPlayer(entry.name)}
              aria-pressed={entry.name === focus}>
              <i style={{ background: teamColor(entry.team) }} />
              {entry.name}
            </button>
          ))}
        </div>
        <Heatmap payload={payload} round={round} player={focus} registration={coaching.heatmapRegistration} floor={floor ?? null} onFloor={onFloor} />
        <p className="coach-note">
          2 m cells per floor. Floor names use the registered map bands when this map has an
          aligned plan; otherwise they are decoded elevation bands, not room labels. Dwell is
          estimated from the 5 Hz sample spacing, not from a continuous occupancy model. Empty
          cells mean no supported occupancy in the selected phase and evidence, not that a room
          was unsecured. Team cells sum only the members the decode tracks.
        </p>
      </div>

      <div className="coach-panel" role="tabpanel" id="coach-panel-picks"
        aria-labelledby="coach-tab-picks" hidden={tab !== 'picks'} tabIndex={0}>
        {round.operatorGaps.map(team => <section key={team.team}>
          <h3 className="coach-section-title">{teamLabel(payload, team.team, team.side)} · {team.roles.filter(role => role.covered).length}/{team.roles.length} roles represented</h3>
          <ul className="coverage-cards">{team.roles.map(role => <li key={role.role}>
            <strong>{role.role}</strong><small>{role.covered ? `${role.picks?.length ?? 0} matching picks` : 'No listed pick'}</small>
            <div className="coverage-cards__picks">{role.picks?.map(pick => <span key={pick.name} title={pick.name}>
              <OperatorIcon operator={pick.operator} size={22} />{pick.operator}</span>)}</div>
          </li>)}</ul>
        </section>)}
        <p className="coach-note">
          Signature gadgets only. A missing pick is a lineup question, not proof the job was
          uncovered in game.
        </p>
        {round.operatorGaps.length > 0 && <ul className="coverage-summary" aria-label="Operator coverage by side">
          {round.operatorGaps.map(team => <li key={team.team}><strong>{teamLabel(payload, team.team, team.side)} · {team.roles.filter(role => role.covered).length}/{team.roles.length} roles represented</strong>
            <small>{team.uncovered.length ? `No listed pick: ${team.uncovered.join(', ')}` : 'Every listed role has a matching pick.'}</small></li>)}
        </ul>}
      </div>

      <section aria-labelledby="coach-team-positions">
        <h3 className="coach-section-title" id="coach-team-positions">Player &amp; team positions</h3>
        <TeamPositions payload={payload} round={round} player={focus} time={time}
          onSeek={(t, title, players, floor, eventId) => onJump({ id: 'positioning', category: 'positioning',
            severity: 'info', impact: 0, title, whyItMatters: '', round: round.number, t, clock: clockLabel(t, round.plantT),
            players, evidence: {}, jump: { round: round.number, t, players, floor, eventId, clock: clockLabel(t, round.plantT) } })} />
      </section>

      <details className="coach-subsections">
        <summary>What this cannot tell you</summary>
        <ul className="coach-limits-list">{coaching.limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
      </details>

      <p className="coach-round__summary">
        Playing at {clockLabel(time, round.plantT)} ·
        {' '}{position?.samples === undefined ? 'sample count unavailable' : `${position.samples} samples`} for {player} ·
        {' '}{position?.distanceM == null ? 'distance unavailable' : `${position.distanceM} m travelled`} ·
        {' '}{position?.stationaryS == null ? 'stationary time unavailable' : `${position.stationaryS} s stationary`} ·
        {' '}average {position?.avgSpeed == null ? 'speed unavailable' : `${position.avgSpeed} m/s`}.
      </p>
    </section>
  );
}
