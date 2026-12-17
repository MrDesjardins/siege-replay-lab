import type { NativeFloor, NativePayload, NativeSample } from '../types';
import type { Map3D } from '../aim/types';
import { floorForZ, sampleAt, sampleTrack } from './nativeTracks.ts';
import type { RecapRound } from '../roundRecap/model';

export const FLASH_SECONDS = .4;
/** Length of the facing line in metres. It shows a direction, not where a bullet went. */
export const FACING_METRES = 6;
export const SHOT_COLORS = { core: '#fffbe0', flash: '#ffd23d', edge: '#ff7a1a' };
type Signal = { owner: string; time: number; x: number; y: number; z: number };
/** `heading` is in radians. */
export type ShotSignal = Signal & { heading: number | null };

/** Bright at the shot, gone at `FLASH_SECONDS`. */
export const shotFade = (shot: Signal, time: number) => Math.max(0, 1 - ((time - shot.time) / FLASH_SECONDS) ** 2);

/** Corners of an eight-point burst, alternating long and short. */
export const burst = (radius: number): [number, number][] => Array.from({ length: 16 }, (_, i) => {
  const r = radius * (i % 2 ? .42 : i % 4 ? .72 : 1), a = i * Math.PI / 8;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

const FIELD_NAMES: Record<string, string> = { ammo: 'shots and ammo', health: 'HP', pitch: 'up/down aim', stance: 'stance' };
/** What is missing because this game build has not been checked, or null. */
export function unsupportedNotice(round: { build?: string | null; unsupportedFields?: string[] } | null | undefined) {
  const names = ['ammo', 'health', 'pitch', 'stance'].filter(f => round?.unsupportedFields?.includes(f)).map(f => FIELD_NAMES[f]);
  if (!names.length) return null;
  const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0];
  return `This round was recorded on ${round?.build ? `game build ${round.build}` : 'an unknown game build'}. The app can't read ${list} from it yet.`;
}
/** `time` is the pose's own time; `held` means the track has stopped or is in a gap. `track` indexes `tracks`. */
export type GadgetSignal = Signal & { held: boolean; track: number };
export type Effect = { kind: 'smoke' | 'gadget'; floor: string; x: number; y: number; start: number; duration: number };
export const activityHint = 'Muzzle flashes show likely shots from timed counter drops. The short line is where the player was facing, not the bullet path. Mint diamonds are likely drones, named after the player whose ID the track carries. A dim outline is the last recorded spot: the replay does not say when a drone is destroyed or picked up, so it stays until the round ends. Purple effects are your marks.';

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
  const shots = new Map<string, ShotSignal>();
  const gadgets: GadgetSignal[] = [];
  if (time != null && Number.isFinite(time)) {
    const visible = (z: number) => !floor || floorForZ(z, floors) === floor;
    for (const flash of data.flashes) {
      if (flash.time > time) break;
      if (time - flash.time < FLASH_SECONDS && visible(flash.z)) shots.set(flash.owner, { ...flash,
        heading: Number.isFinite(flash.heading) ? flash.heading! * Math.PI / 180 : null });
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
