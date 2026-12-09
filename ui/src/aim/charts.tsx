import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { AimPlotPoint, RollingPoint, SeriesPoint, TrendPoint } from './types';
import { dateLabel, headshotCoverage, mapLabel, matchRolling, signedDeg, verticalDeg } from './format';

/* ------------------------------------------------------------------ */
/* Info tooltip: compact caveats instead of walls of text              */
/* ------------------------------------------------------------------ */

export function InfoTip({ label = 'More info', children }: { label?: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className="aim-tip">
      <button type="button" className="aim-tip__btn" aria-label={label} aria-describedby={id}>
        i
      </button>
      <span role="tooltip" id={id} className="aim-tip__body">
        {children}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */

export function Sparkline({
  points,
  width = 120,
  height = 34,
  lowerIsBetter = false,
  domain,
}: {
  points: (number | null)[];
  width?: number;
  height?: number;
  lowerIsBetter?: boolean;
  domain?: [number, number];
}) {
  const gid = useId().replace(/:/g, '');
  const values = points.filter((v): v is number => v !== null && Number.isFinite(v));
  if (values.length < 2) {
    return <svg className="aim-spark aim-spark--empty" width={width} height={height} aria-hidden="true" />;
  }
  const lo = domain ? domain[0] : Math.min(...values);
  const hi = domain ? domain[1] : Math.max(...values);
  const span = hi - lo || 1;
  const pad = 4;
  const xs = (i: number) => pad + (i / (points.length - 1)) * (width - pad * 2);
  const ys = (v: number) => height - pad - ((v - lo) / span) * (height - pad * 2);
  const runs: { first: number; last: number; path: string }[] = [];
  points.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) return;
    const xy = `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`;
    const prev = runs[runs.length - 1];
    if (prev?.last === i - 1) {
      prev.last = i;
      prev.path += `L${xy}`;
    } else runs.push({ first: i, last: i, path: `M${xy}` });
  });
  const lastIndex = runs[runs.length - 1].last;
  const last = points[lastIndex] as number;
  const area = runs.map(({ path, first, last }) => `${path}L${xs(last)},${height}L${xs(first)},${height}Z`).join('');
  return (
    <svg className={`aim-spark${lowerIsBetter ? ' aim-spark--inv' : ''}`} width={width} height={height} aria-hidden="true">
      <defs>
        <linearGradient id={`sg${gid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#sg${gid})`} />
      <path d={runs.map((run) => run.path).join('')} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={xs(lastIndex)} cy={ys(last)} r="2.6" fill="currentColor" stroke="var(--panel)" strokeWidth="1.5" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Interval bar (rate with credible interval)                          */
/* ------------------------------------------------------------------ */

export function IntervalBar({
  value,
  lo,
  hi,
  reference,
  muted = false,
  label,
}: {
  value: number | null;
  lo: number | null;
  hi: number | null;
  reference?: number | null;
  muted?: boolean;
  label: string;
}) {
  if (value === null) return <span className="aim-ibar aim-ibar--none" aria-label={`${label}: no data`} />;
  const c = (v: number) => `${Math.max(0, Math.min(1, v)) * 100}%`;
  return (
    <span className={`aim-ibar${muted ? ' aim-ibar--muted' : ''}`} role="img" aria-label={label}>
      <span className="aim-ibar__track" />
      {lo !== null && hi !== null ? (
        <span className="aim-ibar__range" style={{ left: c(lo), width: `calc(${c(hi)} - ${c(lo)})` }} />
      ) : null}
      {reference !== null && reference !== undefined ? (
        <span className="aim-ibar__ref" style={{ left: c(reference) }} />
      ) : null}
      <span className="aim-ibar__dot" style={{ left: c(value) }} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Trend chart over matches (one series, crosshair tooltip)            */
/* ------------------------------------------------------------------ */

export interface TrendSeries {
  key: string;
  label: string;
  unit: string;
  points: TrendPoint[];
  rolling?: RollingPoint[];
  minN?: number;
  maps?: Record<string, string>;
  format: (v: number) => string;
  domain?: [number, number];
  lowerIsBetter?: boolean;
  overall?: number | null;
}

export function TrendChart({ series, onOpen }: { series: TrendSeries; onOpen?: (matchId: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const W = 720;
  const H = 220;
  const m = { l: 44, r: 16, t: 16, b: 30 };
  const pts = series.points;
  const native = series.rolling;
  const values = [...pts, ...(native ?? [])].flatMap((p) => p.value === null ? [] : [p.value]);
  const lo = series.domain ? series.domain[0] : Math.min(0, ...values);
  const hi = series.domain ? series.domain[1] : Math.max(...values, 1) * 1.1;
  const x = (i: number, length = pts.length) => m.l + (length <= 1 ? 0.5 : i / (length - 1)) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
  const maxN = Math.max(1, ...pts.map((p) => p.n));
  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i <= 4; i += 1) out.push(lo + ((hi - lo) * i) / 4);
    return out;
  }, [lo, hi]);
  const positions = new Map(pts.map((point, i) => [point.matchId, i]));
  const dates = new Map(pts.map((point, i) => [point.playedAt, i]));
  const matchIndex = (p: RollingPoint) => (p.matchId ? positions.get(p.matchId) : undefined) ?? dates.get(p.playedAt);
  const matched = native?.every((p) => matchIndex(p) !== undefined);
  const bySlot = new Map<number, number>();
  if (matched) for (const p of native ?? []) {
    const slot = matchIndex(p)!;
    bySlot.set(slot, (bySlot.get(slot) ?? 0) + 1);
  }
  const slotOffsets = new Map<number, number>();
  const rolling: {value: number | null; x: number; n?: number}[] = native ? native.map((p, i) => {
    if (!matched) return { ...p, x: x(i, native.length) };
    const slot = matchIndex(p)!;
    const offset = (slotOffsets.get(slot) ?? 0) + 1;
    slotOffsets.set(slot, offset);
    const start = slot === 0 ? x(slot) : (x(slot - 1) + x(slot)) / 2;
    const end = slot === pts.length - 1 ? x(slot) : (x(slot) + x(slot + 1)) / 2;
    return { ...p, x: start + (end - start) * offset / (bySlot.get(slot)! + 1) };
  }) : matchRolling(pts).map((value, i) => ({ value, x: x(i) }));
  const anecdotal = (p: { n?: number }) => series.minN != null && p.n != null && p.n < series.minN;
  let pen = false;
  const linePath = rolling.map((p) => {
    if (p.value === null || anecdotal(p)) { pen = false; return ''; }
    const op = pen ? 'L' : 'M';
    pen = true;
    return `${op}${p.x.toFixed(1)},${y(p.value).toFixed(1)}`;
  }).join('');

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || pts.length === 0) return;
    const px = ((event.clientX - box.left) / box.width) * W;
    let best = 0;
    pts.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    setHover(best);
  };
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setHover((h) => Math.max(0, Math.min(pts.length - 1, (h ?? (event.key === 'ArrowRight' ? -1 : pts.length)) + (event.key === 'ArrowRight' ? 1 : -1))));
    } else if (event.key === 'Enter' && hover !== null && pts[hover]) {
      onOpen?.(pts[hover].matchId);
    }
  };

  if (values.length === 0) {
    return <div className="aim-trend aim-trend--empty">No per-match values yet for {series.label.toLowerCase()}.</div>;
  }
  const hp = hover !== null ? pts[hover] : null;
  return (
    <div className="aim-trend">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="aim-trend__svg"
        role="img"
        tabIndex={0}
        aria-label={`${series.label} per match, ${pts.length} matches. Use arrow keys to inspect, Enter to open a match.`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        onClick={() => hp && onOpen?.(hp.matchId)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className="aim-grid" />
            <text x={m.l - 8} y={y(t) + 4} className="aim-axis" textAnchor="end">
              {series.format(t)}
            </text>
          </g>
        ))}
        {series.overall !== null && series.overall !== undefined ? (
          <g>
            <line x1={m.l} x2={W - m.r} y1={y(series.overall)} y2={y(series.overall)} className="aim-trend__overall" />
            <text x={W - m.r} y={y(series.overall) - 5} className="aim-axis" textAnchor="end">
              all matches {series.format(series.overall)}
            </text>
          </g>
        ) : null}
        <path d={linePath} className="aim-trend__line" />
        {rolling.map((p, i) => (p.value !== null && anecdotal(p)) ? (
          <circle key={`rolling-${i}`} cx={p.x} cy={y(p.value)} r={2.2} className="aim-trend__dot is-anecdotal">
            <title>{series.format(p.value)} · n = {p.n} · anecdotal (needs {series.minN})</title>
          </circle>
        ) : null)}
        {pts.map((p, i) => p.value !== null ? (
          <circle
            key={p.matchId}
            cx={x(i)}
            cy={y(p.value)}
            r={3 + 4 * Math.sqrt(p.n / maxN)}
            className={`aim-trend__dot${anecdotal(p) ? ' is-anecdotal' : ''}${hover === i ? ' is-active' : ''}`}
          />
        ) : null)}
        {pts.map((p, i) =>
          i === 0 || i === pts.length - 1 || pts.length <= 8 ? (
            <text key={`l${p.matchId}`} x={x(i)} y={H - 10} className="aim-axis" textAnchor="middle">
              {dateLabel(p.playedAt)}
            </text>
          ) : null,
        )}
        {hp ? <line x1={x(hover!)} x2={x(hover!)} y1={m.t} y2={H - m.b} className="aim-trend__cross" /> : null}
      </svg>
      {hp ? (
        <div
          className="aim-trend__tip"
          style={{ left: `${(x(hover!) / W) * 100}%`, top: `${(y(hp.value ?? lo) / H) * 100}%` }}
          role="status"
        >
          <strong>{hp.value === null ? 'No data for this match' : series.format(hp.value)}</strong>
          <span>
            {dateLabel(hp.playedAt, true)}
            {(hp.mapName || series.maps?.[hp.matchId]) ? ` · ${hp.mapName || series.maps?.[hp.matchId]}` : ''}
          </span>
          <span className="aim-trend__tip-n">n = {hp.n}{hp.value !== null && anecdotal(hp) ? ` · anecdotal (needs ${series.minN})` : ''}</span>
          {headshotCoverage(hp) ? <span>{headshotCoverage(hp)}</span> : null}
          {onOpen ? <span className="aim-trend__tip-cta">Click to open match</span> : null}
        </div>
      ) : null}
      <div className="aim-trend__legend" aria-hidden="true">
        <span><i className="aim-legend-dot" /> per match (size = n)</span>
        <span><i className="aim-legend-line" /> {native ? 'rolling 20 engagements' : 'rolling 3-match mean'}</span>
        {series.overall !== null && series.overall !== undefined ? <span><i className="aim-legend-dash" /> all matches</span> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Aim offsets: separate complete 2D samples from horizontal-only      */
/* ------------------------------------------------------------------ */

export interface DartShot {
  id: number;
  head: number; // signed head-widths, positive = right
  vertical?: number | null; // signed head widths, positive = above
  outcome: string;
  label: string;
}

export function Dartboard({
  shots,
  selected,
  onSelect,
  size = 260,
}: {
  shots: DartShot[];
  selected?: number | null;
  onSelect?: (id: number) => void;
  size?: number;
}) {
  const range = 6;
  const c = size / 2;
  const scale = (size / 2 - 36) / range;
  const clamp = (n: number) => Math.max(-range, Math.min(range, n));
  const complete = shots.filter((s) => s.vertical != null && Number.isFinite(s.vertical));
  const partial = shots.filter((s) => s.vertical == null || !Number.isFinite(s.vertical));
  const [requested, setRequested] = useState<'full' | 'horizontal' | null>(null);
  const isFull = complete.length > 0 && (requested ?? 'full') === 'full';
  const shown = isFull ? complete : shots;
  const drawOrder = selected == null ? shown : [...shown.filter((s) => s.id !== selected), ...shown.filter((s) => s.id === selected)];
  const clipped = shown.filter((s) => Math.abs(s.head) > range || (isFull && Math.abs(s.vertical!) > range)).length;
  const centred = shown.filter((s) => Math.abs(s.head) <= 0.5 && (!isFull || Math.hypot(s.head, s.vertical!) <= 0.5)).length;
  const plotTop = 30;
  const extent = size - 72;
  const middle = isFull ? plotTop + extent / 2 : 46;
  const horizontalHeight = 88;
  const height = isFull ? size : horizontalHeight;
  const ticks = [-6, -4, -2, 0, 2, 4, 6];
  return (
    <div className="aim-dart">
      {complete.length ? <div className="aim-match-filter" role="group" aria-label="Aim plot axes">
        <button type="button" aria-pressed={isFull} onClick={() => setRequested('full')}>Both axes <span>{complete.length}</span></button>
        <button type="button" aria-pressed={!isFull} onClick={() => setRequested('horizontal')}>Left/right <span>{shots.length}</span></button>
      </div> : null}
      <p className="aim-footnote">{centred} of {shown.length} {isFull ? 'within the centre ring' : 'within half a head-width left/right'}.</p>
      <svg viewBox={`0 0 ${size} ${height}`} className="aim-dart__svg" role="group"
        aria-label={`${isFull ? 'Horizontal and estimated vertical' : 'Horizontal'} crosshair offset for ${shown.length} fights`}>
        {ticks.map((r) => {
          const x = c + r * scale;
          const y = middle - r * scale;
          return <g key={r} aria-hidden="true">
            <line x1={x} x2={x} y1={plotTop} y2={isFull ? plotTop + extent : 62} className={r ? 'aim-dart__ring' : 'aim-dart__axis'} />
            <text x={x} y={height - 21} className="aim-axis aim-dart__tick" textAnchor="middle">{r > 0 ? '+' : ''}{r}</text>
            {isFull && <>
              <line x1={36} x2={size - 36} y1={y} y2={y} className={r ? 'aim-dart__ring' : 'aim-dart__axis'} />
              <text x={29} y={y + 3.5} className="aim-axis" textAnchor="end">{r > 0 ? '+' : ''}{r}</text>
            </>}
          </g>;
        })}
        {isFull ? <circle cx={c} cy={middle} r={scale / 2} className="aim-dart__head" /> : <line x1={36} x2={size - 36} y1={middle} y2={middle} className="aim-dart__axis" />}
        {isFull && <text x={c} y={16} className="aim-axis" textAnchor="middle">↑ High / ↓ Low (estimated)</text>}
        <text x={36} y={height - 5} className="aim-axis">← Left</text>
        <text x={size - 36} y={height - 5} className="aim-axis" textAnchor="end">Right →</text>
        <text x={c} y={height - 5} className="aim-axis" textAnchor="middle">Head-widths</text>
        {drawOrder.map((s) => {
          const px = c + clamp(s.head) * scale;
          const cy = isFull ? middle - clamp(s.vertical!) * scale : middle;
          const r = selected === s.id ? 7 : 5.2;
          return (
              <g
                key={s.id}
                transform={`translate(${px} ${cy})`}
                className={`aim-dart__shot aim-dart__shot--${s.outcome}${selected === s.id ? ' is-selected' : ''}`}
                role={onSelect ? 'button' : undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-label={s.label}
                onClick={() => onSelect?.(s.id)}
                onKeyDown={(ev) => {
                  if (onSelect && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); onSelect(s.id); }
                }}
              >
                <title>{s.label}</title>
                {s.outcome === 'won' ? <path d={`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`} />
                  : s.outcome === 'traded' ? <path d={`M 0 ${-r} L ${r} ${r * .8} L ${-r} ${r * .8} Z`} />
                  : <circle r={r} />}
              </g>
          );
        })}
      </svg>
      <p className="aim-dart__lock">
        {isFull ? `${complete.length} of ${shots.length} plotted fights have both axes. Vertical offset assumes equal eye heights.`
          : partial.length ? `${partial.length} of these fights have no matching vertical measurement for the 2D plot. Dot height has no meaning on this view.`
          : 'This view shows left/right only.'}{clipped ? ` ${clipped} ${clipped === 1 ? 'dot is' : 'dots are'} pinned to the plot edge beyond 6 widths.` : ''}
      </p>
      {onSelect && <details><summary>See the exact offsets for these {shown.length} fights</summary><ul className="aim-dart-values">
        {shown.map((s) => <li key={s.id}><button className="aim-chip-link" type="button" onClick={() => onSelect(s.id)}>{s.label}</button></li>)}
      </ul></details>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Target-paper silhouette: signed placement at contact, not shots      */
/* ------------------------------------------------------------------ */

export function AimSilhouette({
  points,
  selected,
  onSelect,
  range = 4,
  size = 320,
}: {
  points: AimPlotPoint[];
  selected?: number | null;
  onSelect?: (engagementId: number) => void;
  range?: number;
  size?: number;
}) {
  const height = Math.round(size * 1.08);
  const cx = size / 2;
  const cy = height * 0.48;
  const scale = (size / 2 - 38) / range;
  const shown = points.filter((point) =>
    Number.isFinite(point.horizontalErrorHead) && Number.isFinite(point.verticalErrorHead)
      && Math.abs(point.horizontalErrorHead) <= range && Math.abs(point.verticalErrorHead) <= range);
  const drawOrder = selected == null ? shown : [...shown.filter((p) => p.engagementId !== selected), ...shown.filter((p) => p.engagementId === selected)];
  const rings = Array.from({ length: range }, (_, i) => i + 1);
  const describe = (point: AimPlotPoint) =>
    `Round ${point.round} vs ${point.enemyOp ?? 'unknown operator'} · ${point.distanceBand ?? 'distance unavailable'} · `
    + `${point.horizontalErrorHead.toFixed(2)} horizontal, ${point.verticalErrorHead.toFixed(2)} vertical head-widths · `
    + (point.horizontalErrorDeg == null || point.verticalErrorDeg == null ? '' : `${signedDeg(point.horizontalErrorDeg)}, ${verticalDeg(point.verticalErrorDeg)} · `)
    + (point.t == null ? '' : `${point.t.toFixed(3)} s elapsed · `)
    + (point.yawSource ? `heading source ${point.yawSource} · ` : '')
    + `${point.contactSource === 'fallback' ? 'fallback anchor' : point.contactSource === 'detected' ? 'detected contact' : 'contact source unknown'} · ${point.outcome}`;
  return (
    <div className="aim-silhouette">
      <svg viewBox={`0 0 ${size} ${height}`} className="aim-silhouette__svg" role="group"
        aria-label={`Target-paper plot of ${shown.length} fights by projected heading and pitch offset, in head-widths`}>
        <path d={`M${cx - 31} ${cy - 62}a31 34 0 1 0 62 0a31 34 0 1 0 -62 0`} className="aim-silhouette__head" />
        <path d={`M${cx - 28} ${cy - 22}C${cx - 82} ${cy - 10} ${cx - 104} ${cy + 54} ${cx - 111} ${cy + 126}`
          + `L${cx + 111} ${cy + 126}C${cx + 104} ${cy + 54} ${cx + 82} ${cy - 10} ${cx + 28} ${cy - 22}Z`}
          className="aim-silhouette__body" />
        {rings.map((ring) => <circle key={ring} cx={cx} cy={cy} r={ring * scale} className={ring === 1 ? 'aim-silhouette__headring' : 'aim-silhouette__ring'} />)}
        <line x1={38} x2={size - 38} y1={cy} y2={cy} className={rings.length ? 'aim-silhouette__axis' : 'aim-silhouette__axis'} />
        <line x1={cx} x2={cx} y1={32} y2={height - 36} className="aim-silhouette__axis" />
        <text x={cx} y={20} textAnchor="middle" className="aim-axis">↑ High</text>
        <text x={cx} y={height - 18} textAnchor="middle" className="aim-axis">↓ Low</text>
        <text x={24} y={cy + 4} className="aim-axis">← Left</text>
        <text x={size - 24} y={cy + 4} textAnchor="end" className="aim-axis">Right →</text>
        <text x={cx + 8} y={cy - 10} className="aim-axis">Target</text>
        <text x={cx} y={height - 4} textAnchor="middle" className="aim-axis">Head-widths from target · ±{range}</text>
        {drawOrder.map((point) => {
          const x = cx + point.horizontalErrorHead * scale;
          const y = cy - point.verticalErrorHead * scale;
          const r = selected === point.engagementId ? 7 : 5;
          const fallback = point.contactSource === 'fallback';
          return (
            <g key={point.engagementId} transform={`translate(${x} ${y})`}
              className={`aim-silhouette__shot aim-silhouette__shot--${point.outcome}${fallback ? ' is-fallback' : ''}${selected === point.engagementId ? ' is-selected' : ''}`}
              role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined}
              aria-label={describe(point)} onClick={() => onSelect?.(point.engagementId)}
              onKeyDown={(event) => {
                if (onSelect && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSelect(point.engagementId); }
              }}>
              <title>{describe(point)}</title>
              {point.outcome === 'won' ? <path d={`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`} />
                : point.outcome === 'traded' ? <path d={`M 0 ${-r} L ${r} ${r * 0.8} L ${-r} ${r * 0.8} Z`} />
                : <circle r={r} />}
            </g>
          );
        })}
      </svg>
      <p className="aim-footnote">
        Each point pairs decoded horizontal heading (often body heading) with estimated vertical alignment at the same tick. One head-width is about 25 cm at the target’s range.
        Left/right assumes a right-handed replay coordinate frame; that convention is not independently verified. The vertical estimate assumes equal eye height. Points do not show a crosshair or bullet impact.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Synchronised time series with playhead (theater)                     */
/* ------------------------------------------------------------------ */

export function SeriesChart({
  title,
  points,
  t0,
  t1,
  time,
  unit,
  symmetric = false,
  signedAngle = false,
  fixedRange,
  historyOnly = false,
  band,
  markers = [],
  gaps = [],
  onSeek,
  format,
}: {
  title: string;
  points: SeriesPoint[];
  t0: number;
  t1: number;
  time: number;
  unit: string;
  symmetric?: boolean;
  signedAngle?: boolean;
  fixedRange?: number;
  historyOnly?: boolean;
  band?: number | null;
  markers?: { t: number; kind: string }[];
  gaps?: [number, number][];
  onSeek?: (t: number) => void;
  format: (v: number) => string;
}) {
  const W = 600;
  const H = 96;
  // Axis labels are HTML beside the plot: SVG text in a non-uniformly scaled
  // viewBox is distorted and was clipped by the old 40-unit margin.
  const m = { l: 4, r: 4, t: 6, b: 6 };
  const { lo, hi, x, y, d, ticks } = useMemo(() => {
    const vals = fixedRange == null ? points.flatMap(([, v]) => v === null ? [] : [v]) : [];
    let lo = vals.length ? Math.min(...vals) : 0;
    let hi = vals.length ? Math.max(...vals) : 1;
    if (fixedRange != null) {
      lo = -fixedRange;
      hi = fixedRange;
    } else if (symmetric) {
      hi = Math.max(5, Math.min(180, Math.max(Math.abs(lo), Math.abs(hi)) * 1.1));
      lo = -hi;
    } else {
      lo = Math.min(0, lo);
      hi = hi * 1.15 || 1;
    }
    const x = (t: number) => m.l + ((t - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
    const y = (v: number) => m.t + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    let d = '';
    let ticks = '';
    let previous: number | null = null;
    for (const [t, v] of points) {
      if (v === null) { previous = null; continue; }
      const continuous = previous !== null && (!signedAngle || Math.abs(previous - v) <= 180);
      const px = x(t), py = y(v);
      d += `${continuous ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`;
      if (historyOnly) ticks += `M${(px - 0.7).toFixed(1)},${py.toFixed(1)}h1.4`;
      previous = v;
    }
    return { lo, hi, x, y, d, ticks };
  }, [points, t0, t1, symmetric, signedAngle, fixedRange, historyOnly]);
  const current = useMemo(() => {
    if (historyOnly) return null;
    let best: SeriesPoint | null = null;
    for (const p of points) if (p[0] <= time + 1e-3) best = p;
    return best;
  }, [historyOnly, points, time]);
  const seek = (event: PointerEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    onSeek(t0 + ((px - m.l) / (W - m.l - m.r)) * (t1 - t0));
  };
  return (
    <figure className="aim-series">
      <figcaption>
        <span>{title}</span>
        {!historyOnly && <strong className="aim-series__now">{current && current[1] !== null ? format(current[1]) : '—'}</strong>}
      </figcaption>
      <div className="aim-series__plot">
      <div className="aim-series__axis" aria-hidden="true">
        <span>{format(hi)}</span>
        {symmetric && lo < 0 && hi > 0 ? <span>0</span> : null}
        <span>{format(lo)}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="aim-series__svg"
        role="img"
        aria-label={`${title} over the engagement window, in ${unit}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seek(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && seek(e)}
      >
        {gaps.map(([a, b]) => (
          <rect key={`${a}`} x={x(a)} width={Math.max(1, x(b) - x(a))} y={m.t} height={H - m.t - m.b} className="aim-series__gap" />
        ))}
        {band ? <rect x={m.l} width={W - m.l - m.r} y={y(band)} height={Math.max(1, y(-band) - y(band))} className="aim-series__band" /> : null}
        {symmetric ? <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} className="aim-series__zero" /> : null}
        {markers.map((mk) => (
          <line key={`${mk.kind}${mk.t}`} x1={x(mk.t)} x2={x(mk.t)} y1={m.t} y2={H - m.b} className={`aim-series__marker aim-series__marker--${mk.kind}`} />
        ))}
        <path d={d} className="aim-series__line" vectorEffect="non-scaling-stroke" />
        {historyOnly && <path d={ticks} className="aim-series__line" vectorEffect="non-scaling-stroke" />}
        {time >= t0 && time <= t1 && <line x1={x(time)} x2={x(time)} y1={0} y2={H} className="aim-series__playhead" vectorEffect="non-scaling-stroke" />}
      </svg>
      </div>
    </figure>
  );
}

export function mapsByMatch(recent: { matchId: string; map: string | null; mapName?: string | null }[]): Record<string, string> {
  return Object.fromEntries(recent.map((r) => [r.matchId, mapLabel(r.map, r.mapName)]));
}
