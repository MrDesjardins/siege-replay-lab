import type { NativeFloor, NativePayload, NativeSample, NativeShotPosition } from '../types';
import type { Map3D } from '../aim/types';
import { floorForZ, sampleAt, sampleTrack } from './nativeTracks.ts';
import type { RecapRound } from '../roundRecap/model';

export const FLASH_SECONDS = .32;
type Signal = NativeShotPosition;
/** `time` is the pose's own time; `held` means the track has stopped or is in a gap. `track` indexes `tracks`. */
export type GadgetSignal = Signal & { held: boolean; track: number };
export type Effect = { kind: 'smoke' | 'gadget'; floor: string; x: number; y: number; start: number; duration: number };
export const activityHint = 'Gold pulses show likely shots from timed counter drops. Mint diamonds are likely drones, named after the player whose ID the track carries. A dim outline is the last recorded spot: the replay does not say when a drone is destroyed or picked up, so it stays until the round ends. Purple effects are your marks.';

// Keep timeline evidence independent of render cadence. A counter change with
// a wide interval, a stale pose or no inferred owner cannot anchor a flash.
export function replayActivity(round: Pick<RecapRound, 'players' | 'duration' | 'deaths' | 'gadgets' | 'shotPositions'>) {
  const names = new Set(round.players.map(p => p.name));
  const flashes = (round.shotPositions ?? []).filter(({owner, time, x, y, z}) =>
    names.has(owner) && [time,x,y,z].every(Number.isFinite) && time >= 0 &&
    time <= Math.min(round.duration, round.deaths.get(owner) ?? Infinity));
  flashes.sort((a,b) => a.time - b.time);
  const tracks = (round.gadgets ?? []).flatMap(g => {
    const track = sampleTrack(g.observedTrack);
    return track.length ? [{ owner: g.owner, track }] : [];
  });
  return { flashes, tracks, capacity: names.size };
}

/** Owner and type are both inferred, so the label keeps its question mark. */
export const gadgetLabel = (owner: string) => owner + ' · drone?';

/** Index of the first sample at or after `t`. */
function sampleIndex(track: NativeSample[], t: number) {
  let lo = 0, hi = track.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track[mid][0] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function activityAt(data: ReturnType<typeof replayActivity>, time: number | null, floors: NativeFloor[], floor: string | null) {
  const shots = new Map<string, Signal>();
  const gadgets: GadgetSignal[] = [];
  if (time != null && Number.isFinite(time)) {
    const visible = (z: number) => !floor || floorForZ(z, floors) === floor;
    for (const flash of data.flashes) {
      if (flash.time > time) break;
      if (time - flash.time < FLASH_SECONDS && visible(flash.z)) shots.set(flash.owner, flash);
    }
    data.tracks.forEach(({ owner, track }, index) => {
      const next = sampleIndex(track, time), before = track[next - 1];
      const exact = track[next]?.[0] === time;
      const live = exact || (before && track[next] && track[next][0] - before[0] <= .6) ? sampleAt(track, time, []) : null;
      // A parked drone stops writing poses. Keep its last one, never a point
      // between two distant ones, and nothing before the first.
      const point = live ? { time, x: live.x, y: live.y, z: live.z }
        : before && { time: before[0], x: before[1], y: before[2], z: before[3] };
      if (point && visible(point.z)) gadgets.push({ owner, ...point, held: !live, track: index });
    });
  }
  return { shots: [...shots.values()], gadgets };
}

export function annotationKey(layer: 'wall' | 'effect', id: string | null, number: number, map: string | undefined, payload: NativePayload | string | null) {
  return JSON.stringify(['recap-' + layer + '-1', id, number, map,
    typeof payload === 'string' ? payload : payload?.fileRevisions?.[number] ?? payload?.cacheKey ?? payload?.match.id]);
}

export function readEffects(key: string, map: Map3D | null | undefined, duration: number): Effect[] {
  if (map?.registration.status !== 'fitted') return [];
  try {
    const list = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? list.filter(e => e && (e.kind === 'smoke' || e.kind === 'gadget') &&
      [e.x,e.y,e.start,e.duration].every(Number.isFinite) && e.start >= 0 && e.start <= duration &&
      e.duration > 0 && e.duration <= 60 && map.floors.some(f => f.name === e.floor && f.zBand)) : [];
  } catch { return []; }
}

export function effectAt(e: Effect, time: number | null) {
  if (time == null || !(time >= e.start && time < e.start + e.duration)) return null;
  const age = time - e.start;
  // Schematic animation only. No measured area or visibility calculation.
  return { size: e.kind === 'smoke' ? .45 + 1.25 * Math.min(1, age / .75) : .45,
    opacity: Math.min(1, (e.duration - age) * 3) };
}
