import type { NativeFloor, NativeGadgetCandidate, NativePayload, NativeSample } from '../types';
import type { Map3D } from '../aim/types';
import { floorForZ, sampleAt, sampleTrack, type NativeProjection } from './nativeTracks.ts';
import type { RecapRound } from '../roundRecap/model';
import { gadgetIcon } from './gadgetIcons.ts';

export const FLASH_SECONDS = .4;
/** Duration of the bright, labelled observation before placement icons dim. */
export const CANDIDATE_SECONDS = 2;
/** Screen-size of a fresh 3D observation cue and of its quieter history icon. */
export const CUE_PIXELS = 44;
export const HISTORY_PIXELS = 28;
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
/** `index` points back into `replayActivity().candidates`, so a fixed pool can draw it. */
export type GadgetCandidateSignal = NativeGadgetCandidate & { index: number; held: boolean };
export type Effect = { kind: 'smoke' | 'gadget'; floor: string; x: number; y: number; start: number; duration: number };
export const activityHint = 'Muzzle flashes show likely shots. The short line shows facing direction. Mint diamonds show likely drones. A dim outline stays at the last recorded spot because the replay does not say when a drone is destroyed or picked up. Amber icons show possible gadget use. After two seconds, throws disappear and placements stay dim with a dashed rim. A dim icon marks a past observation. Whether the device is still there is unknown. Purple effects are your marks.';

// Keep timeline evidence independent of render cadence. A counter change with
// a wide interval, a stale pose or no inferred owner cannot anchor a flash.
export function replayActivity(round: Pick<RecapRound, 'players' | 'duration' | 'deaths' | 'gadgets' | 'gadgetCandidates' | 'shotPositions'>) {
  const names = new Set(round.players.map(p => p.name));
  const flashes = (round.shotPositions ?? []).filter(({owner, time, x, y, z}) =>
    names.has(owner) && [time,x,y,z].every(Number.isFinite) && time >= 0 &&
    time <= Math.min(round.duration, round.deaths.get(owner) ?? Infinity));
  flashes.sort((a,b) => a.time - b.time);
  const tracks = (round.gadgets ?? []).flatMap(g => {
    const track = sampleTrack(g.observedTrack);
    return track.length ? [{ owner: g.owner, track }] : [];
  });
  // Only a finite point inside the round is drawable. The operator and the
  // uncertain label come from the decoder; an old payload simply has none.
  const candidates = (Array.isArray(round.gadgetCandidates) ? round.gadgetCandidates : []).filter(c => c &&
    typeof c.operator === 'string' && c.operator.trim() && typeof c.label === 'string' && c.label.endsWith('?') &&
    [c.time, c.x, c.y, c.z].every(Number.isFinite) && c.time >= 0 && c.time <= round.duration);
  candidates.sort((a,b) => a.time - b.time);
  return { flashes, tracks, candidates, capacity: names.size, duration: round.duration };
}

/** Owner and type are both inferred, so the label keeps its question mark. */
export const gadgetLabel = (owner: string) => owner + ' · drone?';
/** The linked operator stays visible beside the uncertain gadget hypothesis. */
export const candidateLabel = (candidate: Pick<NativeGadgetCandidate, 'operator' | 'label'>) =>
  candidate.operator + ' · ' + candidate.label;

/** Timed emphasis for a fresh observation; placement history stays smaller and quieter. */
export function candidateCue(age: number) {
  const clamped = Number.isFinite(age) ? Math.max(0, age) : CANDIDATE_SECONDS;
  const fresh = clamped < CANDIDATE_SECONDS;
  const remaining = fresh ? 1 - clamped / CANDIDATE_SECONDS : 0;
  return {
    held: !fresh,
    emphasis: fresh ? 1 + .25 * remaining : 1,
    ringScale: fresh ? 1 + .35 * (1 - remaining) : 1,
    ringOpacity: fresh ? .45 + .45 * remaining : .18,
    iconPixels: fresh ? CUE_PIXELS : HISTORY_PIXELS,
  };
}

/** True when a round observation falls inside an encounter playback window. */
export function candidateInWindow(candidate: Pick<NativeGadgetCandidate, 'time'>,
  window: { t0: number; t1: number } | null | undefined) {
  return !window || (Number.isFinite(candidate.time) &&
    candidate.time >= window.t0 - 1e-9 && candidate.time <= window.t1 + 1e-9);
}

export interface ActivityIndexRow {
  candidate: NativeGadgetCandidate;
  index: number;
  floor: string | null;
  time: number;
  inWindow: boolean;
}

/** Candidate rows for the 3D Activity index, with floor and encounter-window state. */
export function activityIndex(candidates: NativeGadgetCandidate[], floors: NativeFloor[],
  window?: { t0: number; t1: number } | null): ActivityIndexRow[] {
  return candidates.map((candidate, index) => ({
    candidate, index, floor: floorForZ(candidate.z, floors), time: candidate.time,
    inWindow: candidateInWindow(candidate, window),
  }));
}

/** Stable nearby slots so two fresh 3D cues never draw on top of each other. */
const CUE_SLOTS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
export function placeCue(x: number, y: number, radius: number,
  occupied: { x: number; y: number; radius: number }[],
  bounds?: { x0: number; y0: number; x1: number; y1: number }) {
  if (bounds && (x + radius <= bounds.x0 || x - radius >= bounds.x1
    || y + radius <= bounds.y0 || y - radius >= bounds.y1)) return null;
  for (const [sx, sy] of CUE_SLOTS) {
    const dx = sx * radius * 2.15, dy = sy * radius * 2.15;
    const px = x + dx, py = y + dy;
    if (bounds && (px + radius <= bounds.x0 || px - radius >= bounds.x1
      || py + radius <= bounds.y0 || py - radius >= bounds.y1)) continue;
    if (occupied.every(o => Math.hypot(o.x - px, o.y - py) >= o.radius + radius)) {
      return { x: px, y: py, dx, dy };
    }
  }
  return null;
}

/** Resolve a 3D index jump without clamping a round observation into another encounter's window. */
export function activityJump(candidate: Pick<NativeGadgetCandidate, 'time' | 'z'>, floors: NativeFloor[],
  window?: { t0: number; t1: number } | null) {
  const floor = floorForZ(candidate.z, floors);
  if (!candidateInWindow(candidate, window)) {
    return {
      ok: false as const, time: candidate.time, floor,
      reason: `Observation at ${candidate.time.toFixed(1)} s is outside this encounter's ${window!.t0.toFixed(1)}–${window!.t1.toFixed(1)} s playback window. Use Replay to seek the full round.`,
    };
  }
  return { ok: true as const, time: candidate.time, floor };
}

export function filterCandidates(candidates: NativeGadgetCandidate[], floors: NativeFloor[], query: string) {
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}|-/gu, '').toLowerCase();
  const terms = normalize(query).trim().split(/\s+/);
  if (!terms[0]) return candidates;
  return candidates.filter(c => {
    const text = normalize(`${c.operator} ${c.label} ${floorForZ(c.z, floors) ?? ''}`);
    return terms.every(term => text.includes(term));
  });
}

/** Center the observed point using the destination floor's unzoomed projection. */
export function candidateView(point: NativeGadgetCandidate, projection: NativeProjection, width: number, height: number) {
  return { k: 1, dx: width / 2 - projection.px(point.x), dy: height / 2 - projection.py(point.y) };
}

/** A floor change can synchronously change the route and invalidate a subsequent seek. */
export function seekActivity(time: number, floor: string | null, controls: {
  onEventBack?: (time: number, floor: string | null) => void;
  onTime: (time: number) => void;
  onFloor: (floor: string | null) => void;
  onPlaying: (playing: boolean) => void;
}) {
  if (controls.onEventBack) return controls.onEventBack(time, floor);
  controls.onPlaying(false);
  controls.onTime(time);
  controls.onFloor(floor);
}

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
  const candidates: GadgetCandidateSignal[] = [];
  if (time != null && Number.isFinite(time)) {
    const visible = (z: number) => !floor || floorForZ(z, floors) === floor;
    for (const flash of data.flashes) {
      if (flash.time > time) break;
      if (time - flash.time < FLASH_SECONDS && visible(flash.z)) shots.set(flash.owner, { ...flash,
        heading: Number.isFinite(flash.heading) ? flash.heading! * Math.PI / 180 : null });
    }
    // Rebuild history from the cursor. A held point does not imply survival,
    // and a thrower's position must never become a persistent landing point.
    data.candidates.forEach((candidate, index) => {
      if (candidate.time > time || time > data.duration) return;
      const held = time >= candidate.time + CANDIDATE_SECONDS;
      if (held && !gadgetIcon(candidate.label).placement) return;
      if (visible(candidate.z)) candidates.push({ ...candidate, index, held });
    });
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
  return { shots: [...shots.values()], gadgets, candidates };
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
