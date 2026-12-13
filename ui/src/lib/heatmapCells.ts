/**
 * Coaching heatmap layer: merges per-player 2 m occupancy cells and colours
 * them for the replay map. Pure so it can be tested.
 */
import type { CoachingHeatCell, CoachingRound } from '../types';

export type HeatmapScope = 'player' | 'team';
export type HeatmapPhase = 'all' | 'prep' | 'action' | 'postplant';

export interface HeatmapSettings {
  on: boolean;
  scope: HeatmapScope;
  phase: HeatmapPhase;
}

export const DEFAULT_HEATMAP: HeatmapSettings = { on: false, scope: 'player', phase: 'all' };

export const HEATMAP_PHASES: { id: HeatmapPhase; label: string }[] = [
  { id: 'all', label: 'Whole round' },
  { id: 'prep', label: 'Prep' },
  { id: 'action', label: 'Action' },
  { id: 'postplant', label: 'Post-plant' },
];

export interface HeatmapFloorTotal {
  floor: string;
  dwellS: number;
  /** Longest dwell in one cell on this floor; colour is relative to it. */
  maxDwellS: number;
  cells: number;
}

export interface HeatmapLayer {
  /** Whose time this is, e.g. "noSleep_rb6" or "Your team (5 tracked)". */
  label: string;
  phaseLabel: string;
  cells: CoachingHeatCell[];
  floors: HeatmapFloorTotal[];
  /** False when the decode has no per-phase cells for the chosen phase. */
  available: boolean;
}

/** The replay canvas projection a heat cell needs: world metres to screen, +y up. */
export interface HeatmapProjection {
  px: (x: number) => number;
  py: (y: number) => number;
  scale: number;
}

export interface HeatmapCellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function heatmapPhaseLabel(phase: HeatmapPhase): string {
  return HEATMAP_PHASES.find(entry => entry.id === phase)?.label ?? phase;
}

/** Candidate contributors: the subject alone, or the subject's team roster. */
export function heatmapSources(round: CoachingRound, player: string, scope: HeatmapScope): string[] {
  if (scope !== 'team') return [player];
  const team = round.playerStats[player]?.team;
  if (team === undefined || team === null) return [player];
  return round.teamStats.find(entry => entry.team === team)?.players ?? [player];
}

function phaseHeatCells(round: CoachingRound, name: string, phase: HeatmapPhase) {
  return phase === 'all' ? round.heatmaps[name] : round.positions[name]?.heatmapsByPhase?.[phase];
}

/** Sum the sources' cells per floor and 2 m bin. Only supported samples exist. */
export function mergeHeatCells(round: CoachingRound, names: readonly string[], phase: HeatmapPhase): CoachingHeatCell[] {
  const merged = new Map<string, CoachingHeatCell>();
  for (const name of names) {
    for (const cell of phaseHeatCells(round, name, phase) ?? []) {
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
}

/** Screen square for a cell's 2 m bin, using the replay map's own projection. */
export function heatCellRect(cell: Pick<CoachingHeatCell, 'x' | 'y'>, projection: HeatmapProjection): HeatmapCellRect {
  const size = 2 * projection.scale;
  const gap = size > 8 ? 1 : 0;
  return { x: projection.px(cell.x - 1) + gap / 2, y: projection.py(cell.y + 1) + gap / 2, w: size - gap, h: size - gap };
}

/**
 * The cell under a screen point. It tests the same rectangles the map paints, so
 * hover and paint use one projection and cannot drift apart at pan, zoom or floor.
 */
export function heatCellAt<T extends Pick<CoachingHeatCell, 'x' | 'y'>>(
  cells: readonly T[], x: number, y: number, projection: HeatmapProjection,
): T | null {
  for (const cell of cells) {
    const rect = heatCellRect(cell, projection);
    if (x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) return cell;
  }
  return null;
}

/** Per-floor totals, busiest floor first. */
export function heatmapFloorTotals(cells: readonly CoachingHeatCell[]): HeatmapFloorTotal[] {
  const totals = new Map<string, HeatmapFloorTotal>();
  for (const cell of cells) {
    const entry = totals.get(cell.floor) ?? { floor: cell.floor, dwellS: 0, maxDwellS: 0, cells: 0 };
    entry.dwellS += cell.dwellS;
    entry.maxDwellS = Math.max(entry.maxDwellS, cell.dwellS);
    entry.cells += 1;
    totals.set(cell.floor, entry);
  }
  return [...totals.values()].sort((a, b) => b.dwellS - a.dwellS || a.floor.localeCompare(b.floor));
}

export function buildHeatmapLayer(
  round: CoachingRound, player: string, settings: Pick<HeatmapSettings, 'scope' | 'phase'>,
): HeatmapLayer {
  const names = heatmapSources(round, player, settings.scope);
  const available = settings.phase === 'all'
    || names.some(name => phaseHeatCells(round, name, settings.phase) !== undefined);
  const contributors = names.filter(name => phaseHeatCells(round, name, settings.phase)?.length);
  const cells = mergeHeatCells(round, contributors, settings.phase);
  return {
    label: settings.scope === 'team' ? `${player}'s team (${contributors.length} tracked)` : player,
    phaseLabel: heatmapPhaseLabel(settings.phase),
    cells,
    floors: heatmapFloorTotals(cells),
    available,
  };
}

/**
 * Sequential "heat" ramp from deep violet (little time) through red and orange
 * to pale yellow (most time). Alpha rises with the value so rarely visited cells
 * stay see-through over the floor plan.
 */
const HEAT_STOPS: [number, [number, number, number]][] = [
  [0, [87, 16, 110]],
  [0.35, [188, 55, 84]],
  [0.65, [249, 142, 9]],
  [1, [252, 255, 164]],
];

/** Colour for a cell at `value` in [0, 1] (share of the floor's busiest cell). */
export function heatColor(value: number): string {
  const t = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  let index = 1;
  while (index < HEAT_STOPS.length - 1 && t > HEAT_STOPS[index][0]) index += 1;
  const [t0, c0] = HEAT_STOPS[index - 1];
  const [t1, c1] = HEAT_STOPS[index];
  const f = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
  const channel = (i: number) => Math.round(c0[i] + (c1[i] - c0[i]) * f);
  const alpha = 0.42 + 0.48 * t;
  return `rgba(${channel(0)},${channel(1)},${channel(2)},${alpha.toFixed(3)})`;
}

/** CSS gradient matching `heatColor`, for the legend. */
export const HEAT_GRADIENT = `linear-gradient(90deg, ${[0, 0.35, 0.65, 1].map(t => `${heatColor(t)} ${Math.round(t * 100)}%`).join(', ')})`;

/**
 * Share of the floor maximum, square-root scaled so a few long holds do not
 * wash out every other visited cell. Monotonic: longer dwell, hotter colour.
 */
export function heatValue(dwellS: number, maxDwellS: number): number {
  if (!(maxDwellS > 0) || !(dwellS > 0)) return 0;
  return Math.sqrt(Math.min(1, dwellS / maxDwellS));
}
