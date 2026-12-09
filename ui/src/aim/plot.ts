import { DISTANCE_BANDS, distanceBandOrder } from './format.ts';
import type { AimPlotCoverage, AimPlotPoint } from './types';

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
  const groups = new Map<string, AimPlotPoint[]>();
  for (const point of points) {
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

export function plotClipping(points: AimPlotPoint[], range: number) {
  let inside = 0;
  let outside = 0;
  for (const point of points) {
    if (Math.abs(point.horizontalErrorHead) > range || Math.abs(point.verticalErrorHead) > range) outside += 1;
    else inside += 1;
  }
  return { inside, outside };
}

export function plotCoverageText(coverage: AimPlotCoverage | null | undefined, filtered: number, minN: number, inside = filtered): string {
  const visible = `${filtered} match these filters; ${inside} are inside the chart bounds.`;
  if (!coverage) return `${visible} Overall coverage is unavailable.`;
  const parts = [
    `${coverage.plotted} of ${coverage.total} duels have both left/right and estimated high/low at one contact-time yaw tick.`,
    visible,
  ];
  if (coverage.missingHorizontal) parts.push(`${coverage.missingHorizontal} had no usable horizontal projection.`);
  if (coverage.missingPaired) parts.push(`${coverage.missingPaired} had no same-anchor vertical pair.`);
  if (minN > 1) parts.push(`Directional summaries need at least ${minN} fights per distance band and source.`);
  return parts.join(' ');
}

export const PLOT_BAND_ORDER = DISTANCE_BANDS;
