import type {
  Coverage,
  SpatialActorTrack,
  SpatialRoundData,
  SpatialSample,
} from '../types';
import { stanceFromValue, type Stance } from './stance.ts';

/**
 * The only spatial contract this UI knows how to render. Services publishing a
 * different version are shown as unavailable instead of being guessed at.
 */
export const SPATIAL_CONTRACT_VERSION = 'spatial/1';

export interface SpatialExtent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SpatialScene {
  status: 'ready' | 'unavailable';
  reason: string;
  floors: number[];
  tracks: SpatialActorTrack[];
  actorCount: number;
  sampleCount: number;
  validSampleCount: number;
  cameraSampleCount: number;
  visibilitySampleCount: number;
  extent: SpatialExtent | null;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function isValidSample(sample: SpatialSample): boolean {
  return sample.valid === true && finite(sample.t) && finite(sample.x) && finite(sample.y) && finite(sample.floor);
}

export function buildSpatialScene(
  spatial: SpatialRoundData | null | undefined,
  coverage: Coverage | null | undefined,
): SpatialScene {
  const unavailable = (reason: string): SpatialScene => ({
    status: 'unavailable',
    reason,
    floors: [],
    tracks: [],
    actorCount: 0,
    sampleCount: 0,
    validSampleCount: 0,
    cameraSampleCount: 0,
    visibilitySampleCount: 0,
    extent: null,
  });

  if (!spatial) {
    return unavailable(
      coverage?.positions
        ? 'This decode reports position coverage, but the round payload does not include validated tracks.'
        : 'This build does not decode player positions. No locations are plotted.',
    );
  }

  if (spatial.version !== SPATIAL_CONTRACT_VERSION) {
    return unavailable(
      `Spatial contract ${spatial.version || '(unversioned)'} is not supported by this UI (expected ${SPATIAL_CONTRACT_VERSION}).`,
    );
  }

  const tracks = (spatial.actors ?? []).filter(
    (track): track is SpatialActorTrack =>
      Boolean(track) && typeof track.actor === 'string' && Array.isArray(track.samples),
  );

  let sampleCount = 0;
  let validSampleCount = 0;
  let cameraSampleCount = 0;
  let visibilitySampleCount = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const floors = new Set<number>();

  for (const track of tracks) {
    sampleCount += track.samples.length;
    cameraSampleCount += track.camera?.length ?? 0;
    visibilitySampleCount += track.visibility?.length ?? 0;
    for (const sample of track.samples) {
      if (!isValidSample(sample)) continue;
      validSampleCount += 1;
      floors.add(sample.floor);
      minX = Math.min(minX, sample.x);
      maxX = Math.max(maxX, sample.x);
      minY = Math.min(minY, sample.y);
      maxY = Math.max(maxY, sample.y);
    }
  }

  if (validSampleCount === 0) {
    return unavailable('The spatial payload contains no valid position samples.');
  }

  return {
    status: 'ready',
    reason: '',
    floors: [...floors].sort((a, b) => a - b),
    tracks,
    actorCount: tracks.length,
    sampleCount,
    validSampleCount,
    cameraSampleCount,
    visibilitySampleCount,
    extent: { minX, maxX, minY, maxY },
  };
}

export interface PlotPoint {
  t: number;
  x: number;
  y: number;
  /** An annotation's own stance value, if present; null stays unknown. */
  stance?: Stance | null;
}

/**
 * Split a track's samples for one floor into runs that can be drawn without
 * inventing motion: a new run starts at an invalid sample, a floor change, or
 * non-increasing round-local time. Gaps are preserved, never bridged.
 */
export function buildFloorRuns(track: SpatialActorTrack, floor: number): PlotPoint[][] {
  const runs: PlotPoint[][] = [];
  let current: PlotPoint[] = [];
  let lastT = -Infinity;

  const flush = () => {
    if (current.length > 0) runs.push(current);
    current = [];
  };

  for (const sample of track.samples) {
    const numeric = finite(sample.t) && finite(sample.x) && finite(sample.y);
    const usable = numeric && sample.valid === true && sample.floor === floor;
    if (!usable) {
      flush();
      if (finite(sample.t)) lastT = sample.t;
      continue;
    }
    if (current.length > 0 && sample.t <= lastT) flush();
    current.push({ t: sample.t, x: sample.x, y: sample.y, stance: stanceFromValue(sample.stance)?.stance ?? null });
    lastT = sample.t;
  }
  flush();
  return runs;
}
