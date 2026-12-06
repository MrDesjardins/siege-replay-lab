import { fmtSeconds } from './nativeTracks.ts';

/**
 * Axis labels for a chart whose x position is elapsed seconds since the
 * preparation clock started. The replay HUD counts down (and resets at a
 * plant), so an axis labelled with the HUD clock would mix two units. Chart
 * axes therefore say "elapsed" and leave the HUD clock to tooltips.
 */
export interface ElapsedAxis {
  start: string;
  end: string;
  unit: 'elapsed';
}

export function elapsedAxis(duration: number): ElapsedAxis {
  const span = typeof duration === 'number' && Number.isFinite(duration) && duration > 0
    ? duration
    : 0;
  return { start: fmtSeconds(0), end: fmtSeconds(span), unit: 'elapsed' };
}
