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

export interface HealthLife {
  /** Latest recorded HP at or before the time, or null with no reading. */
  hp: number | null;
  /** Time of the latest recorded reading used for ``hp``. */
  at: number | null;
  /** The latest reading is 0 HP: downed (DBNO), never a death. */
  downed: boolean;
  /** First reading of the trailing 0 HP run, when currently downed. */
  downedSince: number | null;
  /** First reading above 0 after the last 0 HP run, when revived since. */
  revivedAt: number | null;
}

/**
 * Inferred DBNO/revive from the health track alone. The replay does not decode
 * down or revive events, so a 0 HP reading is reported as downed and a later
 * above-0 reading as revived. Neither is a kill: callers keep the kill/death
 * feed separate. Sparse samples are held between updates, like ``healthAt``.
 */
export function healthLife(track: HealthTrack | undefined, at: number | null | undefined): HealthLife {
  const empty: HealthLife = { hp: null, at: null, downed: false, downedSince: null, revivedAt: null };
  if (!track?.samples?.length || at == null || !Number.isFinite(at)) return empty;
  let lo = 0, hi = track.samples.length;
  while (lo < hi) {
    const middle = (lo + hi) >>> 1;
    if (track.samples[middle][0] <= at + 1e-8) lo = middle + 1;
    else hi = middle;
  }
  const index = lo - 1;
  const latest = track.samples[index];
  if (!latest || (latest[3] && Math.abs(latest[0] - at) > 1e-8)) return empty;
  if (latest[1] <= 0) {
    let start = index;
    while (start > 0 && track.samples[start - 1][1] <= 0) start -= 1;
    return { hp: latest[1], at: latest[0], downed: true,
      downedSince: track.samples[start][0], revivedAt: null };
  }
  let zero = -1;
  for (let i = index - 1; i >= 0; i--) if (track.samples[i][1] <= 0) { zero = i; break; }
  const revivedAt = zero >= 0 && track.samples[zero + 1] ? track.samples[zero + 1][0] : null;
  return { hp: latest[1], at: latest[0], downed: false, downedSince: null, revivedAt };
}

export function healthText(health: HealthReading | null): string {
  return health ? `${health.hp} HP` : 'HP unavailable';
}
