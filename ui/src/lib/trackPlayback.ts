import type { PlotPoint } from './spatial';

/** Sample a single valid run. Do not extend a track beyond its observed bounds. */
export function sampleTrack(run: PlotPoint[], time: number | null) {
  if (time === null || !run.length || time < run[0].t || time > run[run.length - 1].t) return null;
  let lo = 0;
  let hi = run.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (run[mid].t < time) lo = mid + 1;
    else hi = mid;
  }
  const right = run[lo];
  if (right.t === time) return { x: right.x, y: right.y, interpolated: false, stance: right.stance ?? null };
  const left = run[lo - 1];
  if (!left || right.t - left.t > 1.25) return null;
  const f = (time - left.t) / (right.t - left.t);
  return { x: left.x + f * (right.x - left.x), y: left.y + f * (right.y - left.y), interpolated: true,
    // Stance is only shown at its own recorded sample, never interpolated.
    stance: null };
}
