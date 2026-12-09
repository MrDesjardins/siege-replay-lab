export type HealthSample = [at: number, hp: number, countdownMs: number, onlyAt: boolean];
export type HealthTrack = { scale: number; samples: HealthSample[] };
export type HealthTracks = Record<string, HealthTrack>;
export type HealthReading = { hp: number; scale: number; countdownMs: number };

/** Read the latest supported observation without interpolating damage or inventing HP. */
export function healthAt(track: HealthTrack | undefined, at: number | null | undefined, diedAt?: number | null): HealthReading | null {
  if (!track?.samples?.length || at == null || !Number.isFinite(at)) return null;
  let lo = 0, hi = track.samples.length;
  while (lo < hi) {
    const middle = (lo + hi) >>> 1;
    if (track.samples[middle][0] <= at + 1e-8) lo = middle + 1;
    else hi = middle;
  }
  const sample = track.samples[lo - 1];
  if (!sample || (sample[3] && Math.abs(sample[0] - at) > 1e-8)) return null;
  const [, hp, countdownMs] = sample;
  if (diedAt != null && at >= diedAt && hp > 0) return null;
  return { hp, scale: track.scale, countdownMs };
}

export function healthFill(health: HealthReading): number {
  return Math.max(0, Math.min(1, health.hp / health.scale));
}

export function healthText(health: HealthReading | null): string {
  return health ? `${health.hp} HP` : 'HP unavailable';
}
