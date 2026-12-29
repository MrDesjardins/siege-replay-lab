import { DISTANCE_BANDS, distanceBandOrder } from './format.ts';
import { HEAD_RX, insideHead } from './silhouette.ts';
import type { AimPlotCoverage, AimPlotPoint, EngagementSummary } from './types';

export type PlotSource = 'detected' | 'fallback' | 'all';

export interface PlotFilters {
  operator: string;
  side: string;
  distance: string;
  motion: string;
  role: string;
  source: PlotSource;
}

export const EMPTY_PLOT_FILTERS: PlotFilters = {
  operator: '', side: '', distance: '', motion: '', role: '', source: 'detected',
};

/** A stable, human label for values that may be missing in older indexes. */
export function plotValueLabel(value: string | null | undefined, fallback = 'Unknown'): string {
  const text = value?.trim();
  return text ? text.replace(/_/g, ' ') : fallback;
}

export function plotOptions(points: AimPlotPoint[]) {
  const collect = (get: (point: AimPlotPoint) => string | null | undefined) => {
    const values = new Set<string>();
    for (const point of points) {
      const value = get(point);
      if (value?.trim()) values.add(value.trim());
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  };
  const sources = new Set<'detected' | 'fallback'>();
  for (const point of points) if (point.contactSource) sources.add(point.contactSource);
  return {
    operators: collect((p) => p.playerOp),
    sides: collect((p) => p.side),
    distances: collect((p) => p.distanceBand).sort((a, b) => distanceBandOrder(a) - distanceBandOrder(b) || a.localeCompare(b)),
    motions: collect((p) => p.motion),
    roles: collect((p) => p.role),
    sources: (['detected', 'fallback'] as const).filter((source) => sources.has(source)),
  };
}

export function applyPlotFilters(points: AimPlotPoint[], filters: PlotFilters): AimPlotPoint[] {
  return points.filter((point) => {
    if (filters.source !== 'all' && point.contactSource !== filters.source) return false;
    if (filters.operator && point.playerOp !== filters.operator) return false;
    if (filters.side && point.side !== filters.side) return false;
    if (filters.distance && point.distanceBand !== filters.distance) return false;
    if (filters.motion && point.motion !== filters.motion) return false;
    if (filters.role && point.role !== filters.role) return false;
    return true;
  });
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export interface PlotDirectionSummary {
  band: string;
  source: AimPlotPoint['contactSource'];
  n: number;
  meetsMinN: boolean;
  medianHead: number | null;
  medianVertical: number | null;
  left: number;
  right: number;
  centred: number;
  high: number;
  low: number;
  level: number;
}

const CENTRE_HEADS = 0.15;

/** Descriptive per-distance summaries; never a significance or bias verdict. */
export function directionalSummaries(points: AimPlotPoint[], minN: number): PlotDirectionSummary[] {
  const groups = new Map<string, (AimPlotPoint & { horizontalErrorHead: number; verticalErrorHead: number })[]>();
  for (const point of points) {
    if (!hasContactPoint(point)) continue;
    const band = point.distanceBand?.trim() || 'Distance unknown';
    const key = `${band}:${point.contactSource ?? 'unknown'}`;
    const group = groups.get(key);
    if (group) group.push(point);
    else groups.set(key, [point]);
  }
  return [...groups.values()]
    .map((group) => {
      const band = group[0].distanceBand?.trim() || 'Distance unknown';
      const heads = group.map((p) => p.horizontalErrorHead);
      const verticals = group.map((p) => p.verticalErrorHead);
      const medianHead = median(heads);
      const medianVertical = median(verticals);
      return {
        band,
        source: group[0].contactSource,
        n: group.length,
        meetsMinN: group.length >= Math.max(1, minN),
        medianHead,
        medianVertical,
        left: heads.filter((value) => value < -CENTRE_HEADS).length,
        right: heads.filter((value) => value > CENTRE_HEADS).length,
        centred: heads.filter((value) => Math.abs(value) <= CENTRE_HEADS).length,
        high: verticals.filter((value) => value > CENTRE_HEADS).length,
        low: verticals.filter((value) => value < -CENTRE_HEADS).length,
        level: verticals.filter((value) => Math.abs(value) <= CENTRE_HEADS).length,
      };
    }).sort((a, b) => distanceBandOrder(a.band) - distanceBandOrder(b.band) || a.band.localeCompare(b.band)
      || String(a.source).localeCompare(String(b.source)));
}

const finiteNumber = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

export function hasContactPoint(point: AimPlotPoint): point is AimPlotPoint & { horizontalErrorHead: number; verticalErrorHead: number } {
  return finiteNumber(point.horizontalErrorHead) && finiteNumber(point.verticalErrorHead);
}

/** Both dartboard axis modes use the same gap-checked point. */
export function dartboardElimination(e: EngagementSummary) {
  const head = e.plotKillHorizontalErrorHead;
  const vertical = e.plotKillVerticalErrorHead;
  if (e.killPlotComputed !== true || !finiteNumber(e.plotKillT) || !finiteNumber(head) || !finiteNumber(vertical)) return null;
  return { head, vertical, headshot: e.playerKilled ? e.headshot : null };
}

/* ------------------------------------------------------------------ */
/* Contact and elimination markers: two independent sets per fight     */
/* ------------------------------------------------------------------ */

export interface PhaseXY {
  /** Signed head-widths, right positive. */
  head: number | null | undefined;
  /** Signed head-widths, up positive; may be absent on a left/right-only view. */
  vertical?: number | null | undefined;
}

export interface PhaseRead {
  contact?: PhaseXY | null;
  kill?: PhaseXY | null;
}

export interface PhaseMarker<T> {
  item: T;
  head: number;
  vertical: number | null;
  /** True when the marker lies beyond ±range (kept, to be pinned, only with `outside: 'pin'`). */
  beyond: boolean;
}

export interface PhaseSelection<T> {
  /** Drawable looking-at-contact markers. */
  contact: PhaseMarker<T>[];
  /** Drawable heading-at-elimination markers, selected independently of the contact marker. */
  elimination: PhaseMarker<T>[];
  /** Items whose contact and elimination markers are both drawable: the only ones that get a connector. */
  linked: T[];
  /** Measured markers before the range rule, per phase. */
  measured: { contact: number; elimination: number };
  /** Measured markers beyond ±range, per phase (dropped with `outside: 'omit'`, pinned with `'pin'`). */
  beyond: { contact: number; elimination: number };
}

/**
 * Chooses which contact and elimination markers can be drawn. The two sets are
 * built separately: an elimination marker never depends on its contact marker
 * being in range or paired (or the other way round); a connector exists only
 * when both are drawable. `needVertical` demands a finite vertical value on
 * both axes; `outside` either omits markers beyond ±range or keeps them so the
 * caller can pin them to the plot edge.
 */
export function selectPhaseMarkers<T>(
  items: T[],
  read: (item: T) => PhaseRead,
  options: { range: number; needVertical: boolean; outside: 'omit' | 'pin' },
): PhaseSelection<T> {
  const out: PhaseSelection<T> = {
    contact: [], elimination: [], linked: [], measured: { contact: 0, elimination: 0 }, beyond: { contact: 0, elimination: 0 },
  };
  const pick = (phase: 'contact' | 'elimination', item: T, xy: PhaseXY | null | undefined): PhaseMarker<T> | null => {
    if (!xy || !finiteNumber(xy.head)) return null;
    if (options.needVertical && !finiteNumber(xy.vertical)) return null;
    const vertical = finiteNumber(xy.vertical) ? xy.vertical : null;
    out.measured[phase] += 1;
    const beyond = Math.abs(xy.head) > options.range
      || (options.needVertical && vertical !== null && Math.abs(vertical) > options.range);
    if (beyond) out.beyond[phase] += 1;
    if (beyond && options.outside === 'omit') return null;
    return { item, head: xy.head, vertical, beyond };
  };
  for (const item of items) {
    const { contact, kill } = read(item);
    const c = pick('contact', item, contact);
    const k = pick('elimination', item, kill);
    if (c) out.contact.push(c);
    if (k) out.elimination.push(k);
    if (c && k) out.linked.push(item);
  }
  return out;
}

/** Toggle counts: contact and elimination separately; "both" counts fights with at least one drawable marker. */
export function phaseCounts<T>(selection: PhaseSelection<T>) {
  const fights = new Set<T>();
  for (const marker of selection.contact) fights.add(marker.item);
  for (const marker of selection.elimination) fights.add(marker.item);
  return { contact: selection.contact.length, elimination: selection.elimination.length, both: fights.size };
}

export interface DartboardFight extends PhaseXY {
  kill?: PhaseXY | null;
  killComputed?: boolean;
}

export function dartboardData<T extends DartboardFight>(fights: T[], range: number) {
  const read = (fight: T): PhaseRead => ({
    contact: fight,
    kill: fight.killComputed === true && finiteNumber(fight.kill?.vertical) ? fight.kill : null,
  });
  const full = selectPhaseMarkers(fights, read, { range, needVertical: true, outside: 'pin' });
  const horizontal = selectPhaseMarkers(fights, read, { range, needVertical: false, outside: 'pin' });
  const checked = fights.filter((fight) => fight.killComputed === true).length;
  return {
    full, horizontal, checked,
    fullFights: phaseCounts(full).both,
    horizontalFights: phaseCounts(horizontal).both,
    insideHeadOutline: full.contact.filter(({ head, vertical }) => insideHead(head, vertical!)).length,
    insideHeadWidth: horizontal.contact.filter(({ head }) => Math.abs(head) <= HEAD_RX).length,
  };
}

export function contactMarkerLabel(source: AimPlotPoint['contactSource']): string {
  if (source === 'fallback') return 'Heading 2 s before elimination (fallback anchor, no detected contact)';
  return source === 'detected' ? 'Looking at contact' : 'Heading at opening sample (contact source unknown)';
}

export const plotPointRead = (point: AimPlotPoint): PhaseRead => ({
  contact: { head: point.horizontalErrorHead, vertical: point.verticalErrorHead },
  kill: point.kill ? { head: point.kill.horizontalErrorHead, vertical: point.kill.verticalErrorHead } : null,
});

export interface PhaseClip { inside: number; outside: number }

/** Target-paper bounds for each instant, counted separately. */
export function phaseClipping(points: AimPlotPoint[], range: number): { contact: PhaseClip; elimination: PhaseClip } {
  const selection = selectPhaseMarkers(points, plotPointRead, { range, needVertical: true, outside: 'omit' });
  return {
    contact: { inside: selection.contact.length, outside: selection.beyond.contact },
    elimination: { inside: selection.elimination.length, outside: selection.beyond.elimination },
  };
}

/** Contact-marker bounds only (kept for callers that predate the elimination marker). */
export function plotClipping(points: AimPlotPoint[], range: number) {
  return phaseClipping(points, range).contact;
}

/** True when the overview has evaluated elimination coverage for at least some rows, or has no duels. */
export function eliminationComputed(coverage: AimPlotCoverage | null | undefined): boolean {
  return coverage?.killPlotted !== undefined
    && (!coverage.total || coverage.killNotComputed !== coverage.total);
}

export const ELIMINATION_NOT_COMPUTED = 'Elimination point not computed. Use Index all saved matches to check these fights.';

export function plotCoverageText(coverage: AimPlotCoverage | null | undefined, filtered: number, minN: number,
  inside = filtered, elimination?: PhaseClip): string {
  const visible = `${filtered} fights match these filters. ${inside} contact markers are inside the chart bounds.`;
  if (!coverage) return `${visible} Overall coverage is unavailable.`;
  const parts = [
    `${coverage.plotted} of ${coverage.total} duels have both left/right and estimated high/low at one contact-time yaw tick.`,
    visible,
  ];
  if (!eliminationComputed(coverage)) parts.push(ELIMINATION_NOT_COMPUTED);
  else {
    parts.push(`${coverage.killPlotted} of ${coverage.total - (coverage.killNotComputed ?? 0)} checked duels have a paired heading at the elimination anchor.`);
    if (coverage.killNotComputed) parts.push(`Elimination points were not computed for ${coverage.killNotComputed} duels. Use Index all saved matches to check them.`);
    if (elimination) parts.push(`Elimination markers: ${elimination.inside} inside the chart bounds${elimination.outside ? `, ${elimination.outside} outside` : ''}.`);
  }
  if (coverage.missingHorizontal) parts.push(`${coverage.missingHorizontal} had no usable horizontal projection.`);
  if (coverage.missingPaired) parts.push(`${coverage.missingPaired} had no same-anchor vertical pair.`);
  if (minN > 1) parts.push(`Directional summaries need at least ${minN} fights per distance band and source.`);
  return parts.join(' ');
}

export const PLOT_BAND_ORDER = DISTANCE_BANDS;
