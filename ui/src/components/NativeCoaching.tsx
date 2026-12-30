import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type {
  CoachingFinding,
  CoachingResponse,
  CoachingRound,
  DeathPattern,
  DeathPatternRow,
  NativePayload,
} from '../types';
import { clockLabel, fmtSeconds, teamColor } from '../lib/nativeTracks';
import { elapsedAxis } from '../lib/chartAxis';
import { evidenceRows } from '../lib/findingsFormat';
import { recorderTeam, relativeFindingTitle, teamLabel, teamRelation } from '../lib/teamLabels';
import { DEFAULT_HEATMAP, HEAT_GRADIENT, type HeatmapLayer, type HeatmapSettings } from '../lib/heatmapCells';
import { HeatmapControls } from './HeatmapControls';
import type { PracticeCue, PracticeCueContext, PracticeCuesStore } from '../lib/practiceCues';
import './NativeCoaching.css';
import './CoverageCards.css';
import { OperatorIcon } from './OperatorIcon';
import { TeamPositions } from './TeamPositions';
import { DeathPatterns } from './DeathPatterns';
import { verifiedProfileId } from '../lib/deathPatterns';

export interface NativeCoachingProps {
  payload: NativePayload;
  coaching: CoachingResponse;
  round: CoachingRound;
  player: string;
  time: number;
  onSelectRound: (number: number) => void;
  onJump: (item: CoachingFinding) => void;
  /** Starts Rewind the setup at this finding's elimination; absent or false means none to offer. */
  onRewind?: (item: CoachingFinding) => void;
  canRewind?: (item: CoachingFinding) => boolean;
  onSeekTime: (time: number) => void;
  focusPlayer: string | null;
  onFocusPlayer: (name: string) => void;
  selectedFinding: string | null;
  onSelectFinding: (finding: CoachingFinding) => void;
  cueStore?: PracticeCuesStore;
  cueContext?: PracticeCueContext;
  onOpenCue?: (cue: PracticeCue) => void;
  /** Open one death from the cross-match Patterns tab in its own round. */
  onOpenDeath?: (row: DeathPatternRow, pattern: DeathPattern, href: string) => void;
  /** Shared Match Review floor; the heatmap follows it when the band exists. */
  floor?: string | null;
  onFloor?: (floor: string | null) => void;
  initialTab?: CoachTab;
  onTabChange?: (tab: CoachTab) => void;
  /** Map heatmap layer settings and the layer App built from them. */
  heatmap?: HeatmapSettings;
  onHeatmap?: (next: HeatmapSettings) => void;
  heatmapLayer?: HeatmapLayer | null;
}

const SEVERITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, positive: 3, info: 4 };

type CoachTab = 'findings' | 'rounds' | 'spacing' | 'heatmap' | 'picks' | 'patterns';

const COACH_TABS: { id: CoachTab; label: string }[] = [
  { id: 'findings', label: 'Findings' },
  { id: 'rounds', label: 'Rounds' },
  { id: 'spacing', label: 'Spacing' },
  { id: 'heatmap', label: 'Heatmap' },
  { id: 'picks', label: 'Picks' },
  { id: 'patterns', label: 'Patterns' },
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
  item, round, onJump, onRewind, canRewind, payload, cueStore, cueContext,
}: {
  item: CoachingFinding;
  round: CoachingRound;
  onJump: NativeCoachingProps['onJump'];
  onRewind?: NativeCoachingProps['onRewind'];
  canRewind?: NativeCoachingProps['canRewind'];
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
        {onRewind && canRewind?.(item) ? (
          <button type="button" className="btn btn--ghost" onClick={() => onRewind(item)}
            title="Compare this elimination with earlier placements within 5 m, then save a practice cue">
            Rewind the setup
          </button>
        ) : null}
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

function HeatmapPanel({ round, player, settings, onSettings, layer, floor, onFloor }: {
  round: CoachingRound; player: string;
  settings: HeatmapSettings; onSettings: (next: HeatmapSettings) => void;
  layer: HeatmapLayer | null; floor: string | null; onFloor?: (floor: string | null) => void;
}) {
  const team = round.playerStats[player]?.team ?? null;
  const { scope, phase } = settings;
  const occupancy = (() => {
    if (!round.occupancy) return null;
    if (scope === 'team') {
      const teamOccupancy = round.occupancy.teams.find((entry) => entry.team === team);
      if (!teamOccupancy) return null;
      const phases = phase === 'all'
        ? Object.values(teamOccupancy.phases)
        : [teamOccupancy.phases[phase]].filter(Boolean);
      if (!phases.length) return null;
      return {
        tracked: phases.reduce((sum, entry) => sum + entry.trackedSeconds, 0),
        denominator: phases.reduce((sum, entry) => sum + entry.denominatorS, 0),
        basis: 'phase seconds × roster',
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
  const total = layer?.floors.reduce((sum, entry) => sum + entry.dwellS, 0) ?? 0;
  return (
    <div className="coach-heat">
      <div className={`coach-heat__status${settings.on ? ' is-on' : ''}`}>
        <span className="coach-heat__swatch" style={{ background: HEAT_GRADIENT }} aria-hidden="true" />
        <p>{settings.on
          ? <>Shown on the map above. Hotter squares mean more time in that 2 m square.</>
          : <>The heatmap colours the main map by where this player or team spent time.</>}</p>
        <button type="button" className={`btn ${settings.on ? 'btn--ghost' : 'btn--primary'} btn--compact`}
          onClick={() => onSettings({ ...settings, on: !settings.on })}>
          {settings.on ? 'Hide on map' : 'Show on map'}
        </button>
      </div>
      <div className="coach-heat__controls">
        <HeatmapControls settings={settings} onChange={onSettings} idPrefix="coach-heat" />
      </div>
      {layer && !layer.available ? <p className="coach-note">Phase coverage is unavailable for this decode.</p> : layer ? (
        <>
          <h4 className="coach-heat__title">Time by floor · {layer.label}</h4>
          {layer.floors.length ? (
            <ul className="coach-heat__floors">
              {layer.floors.map((entry) => (
                <li key={entry.floor}>
                  <button type="button" aria-pressed={entry.floor === floor}
                    onClick={() => { onFloor?.(entry.floor); if (!settings.on) onSettings({ ...settings, on: true }); }}
                    title={`Show ${entry.floor} on the map`}>
                    <span className="coach-heat__floor">{entry.floor}</span>
                    <span className="coach-heat__bar"><i style={{ width: `${total ? (entry.dwellS / total) * 100 : 0}%` }} /></span>
                    <span className="coach-heat__secs">{Math.round(entry.dwellS)} s</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="coach-note">No supported position samples in {layer.phaseLabel.toLowerCase()}.</p>}
          <p className="coach-note">
            {occupancy
              ? `${occupancy.tracked.toFixed(0)} s tracked of ${occupancy.denominator.toFixed(0)} s possible (${occupancy.basis}).`
              : 'Occupancy denominator unavailable.'}
          </p>
        </>
      ) : null}
    </div>
  );
}

export function NativeCoaching({
  payload, coaching, round, player, time, onSelectRound, onJump, onRewind, canRewind, onSeekTime,
  focusPlayer, onFocusPlayer, selectedFinding, onSelectFinding,
  cueStore, cueContext, onOpenDeath, floor, onFloor, initialTab, onTabChange,
  heatmap = DEFAULT_HEATMAP, onHeatmap, heatmapLayer = null,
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
          <h2 id="native-coaching-title">{COACH_TABS.find(entry => entry.id === tab)?.label ?? 'Findings'} · {tab === 'heatmap' ? focus : player}</h2>
        </div>
        <span className="coach-subject">
          {forYou.length} for you · {findings.length} in R{round.number}
        </span>
      </header>

      <CoachTabs tab={tab} onChange={changeTab} />

      <p className="coach-kost-summary">
        KOST {confirmedRounds}/{coaching.rounds.length} confirmed
        {unverifiedRounds > confirmedRounds
          ? ` · ${unverifiedRounds}/${coaching.rounds.length} with an unverified objective report`
          : ''}
      </p>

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

        {selected ? <FindingDetail item={selected} round={round} onJump={onJump} onRewind={onRewind} canRewind={canRewind} payload={payload}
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
        <h3 className="coach-section-title">Heatmap</h3>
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
        <HeatmapPanel round={round} player={focus} settings={heatmap}
          onSettings={(next) => onHeatmap?.(next)} layer={heatmapLayer} floor={floor ?? null} onFloor={onFloor} />
        <details className="coach-subsections">
          <summary>How to read the heatmap</summary>
          <ul className="coach-limits-list">
            <li>Each square is 2 m on the selected floor. The colour is relative to the busiest square on that floor, so compare places within a view, not across filters.</li>
            <li>The heat covers the chosen phase of the whole round; the player markers still show the playhead moment.</li>
            <li>Floor names use the registered map bands when this map has an aligned plan; otherwise they are decoded elevation bands, not room labels.</li>
            <li>Time is estimated from the 5 Hz sample spacing, not from a continuous occupancy model.</li>
            <li>An empty square means no supported position in the selected phase, not that a room was unsecured. Team heat sums only the members the decode tracks.</li>
          </ul>
        </details>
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

      <div className="coach-panel" role="tabpanel" id="coach-panel-patterns"
        aria-labelledby="coach-tab-patterns" hidden={tab !== 'patterns'} tabIndex={0}>
        <DeathPatterns player={player} profileId={verifiedProfileId(payload, round.number, player)}
          active={tab === 'patterns'} onOpen={(row, pattern, href) => onOpenDeath?.(row, pattern, href)} />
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
