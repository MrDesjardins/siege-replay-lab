import type { NativeFloor, NativeGadgetCandidate, NativePayload, NativeSample } from '../types';
import type { Map3D } from '../aim/types';
import { floorForZ, sampleAt, sampleTrack, type NativeProjection } from './nativeTracks.ts';
import { FLOOR_SCHEMA, floorSchemaVersion, resolveFloorLabel } from './floorSchema.ts';
import type { RecapRound } from '../roundRecap/model';

export const FLASH_SECONDS = .4;
/** Duration of the bright, labelled observation before placement icons dim. */
export const CANDIDATE_SECONDS = 2;
/** Screen-size of a fresh 3D observation cue and of its quieter history icon. */
export const CUE_PIXELS = 44;
export const HISTORY_PIXELS = 28;
/** Length of the heading-only facing line in metres. It shows a direction, not where a bullet went. */
export const FACING_METRES = 6;
/** Length of a pitched shot line with no matched victim; it fades out and ends at no impact point. */
export const DEFAULT_SHOT_METRES = 25;
/** Where the 3D shot cue starts above the recorded foot position, and how far ahead of the player. */
export const MUZZLE_HEIGHT = 1.4;
export const MUZZLE_REACH = .75;
/** Height above a victim's recorded foot position the line is drawn to (approximate centre mass). */
export const TARGET_HEIGHT = 1;
/** A kill matches a shot from the same owner at most this long after it, or this long before it (feed packets can trail). */
export const SHOT_KILL_AFTER_SECONDS = 1;
export const SHOT_KILL_BEFORE_SECONDS = .25;
/** A victim only counts as the shot's target when the recorded heading points within this angle of them. */
export const SHOT_TARGET_TOLERANCE_DEGREES = 15;
export const SHOT_COLORS = { core: '#fffbe0', flash: '#ffd23d', edge: '#ff7a1a' };
type Signal = { owner: string; time: number; x: number; y: number; z: number };
/**
 * `heading` and `pitch` are in radians; pitch is positive looking up. `target`
 * is the matched victim's approximate centre mass, or null when no kill is
 * matched. A null pitch means heading-only: the line stays level.
 */
export type ShotSignal = Signal & { heading: number | null; pitch: number | null; target: [number, number, number] | null };

/** Unit direction of a shot line, or null without a recorded heading. A null pitch keeps it level. */
export function shotDirection(heading: number | null, pitch: number | null): [number, number, number] | null {
  if (heading === null || !Number.isFinite(heading)) return null;
  const tilt = pitch !== null && Number.isFinite(pitch) ? pitch : 0;
  return [Math.cos(tilt) * Math.cos(heading), Math.cos(tilt) * Math.sin(heading), Math.sin(tilt)];
}

/** Line length in metres: to the matched victim only when the replay recorded pitch, else a short level line. */
export function shotLength(shot: Pick<ShotSignal, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'target'>): { metres: number; headingOnly: boolean } {
  if (shot.pitch === null || shot.heading === null) return { metres: FACING_METRES, headingOnly: true };
  if (!shot.target) return { metres: DEFAULT_SHOT_METRES, headingOnly: false };
  const [tx, ty, tz] = shot.target;
  const distance = Math.hypot(tx - shot.x, ty - shot.y, tz - (shot.z + MUZZLE_HEIGHT));
  return { metres: Math.max(1, distance - MUZZLE_REACH), headingOnly: false };
}

type KillLike = { actor: string | null; time: number | null; targetPosition: [number, number, number] | null };
/**
 * The victim of the kill this shot belongs to: same owner, a timed kill with a
 * recorded victim position close in time, and the recorded heading pointing at
 * them. Anything else stays unmatched; nothing is guessed.
 */
export function shotTarget(shot: { owner: string; time: number; x: number; y: number; heading?: number | null }, kills: readonly KillLike[] | undefined): [number, number, number] | null {
  const heading = shot.heading;
  if (!kills || typeof heading !== 'number' || !Number.isFinite(heading)) return null;
  let best: { gap: number; point: [number, number, number] } | null = null;
  for (const kill of kills) {
    if (kill.actor !== shot.owner || kill.time === null || !kill.targetPosition) continue;
    const gap = kill.time - shot.time;
    if (gap > SHOT_KILL_AFTER_SECONDS || gap < -SHOT_KILL_BEFORE_SECONDS) continue;
    const [tx, ty, tz] = kill.targetPosition;
    const bearing = Math.atan2(ty - shot.y, tx - shot.x) * 180 / Math.PI;
    const off = Math.abs(((heading - bearing + 540) % 360) - 180);
    if (off > SHOT_TARGET_TOLERANCE_DEGREES) continue;
    if (!best || Math.abs(gap) < best.gap) best = { gap: Math.abs(gap), point: [tx, ty, tz + TARGET_HEIGHT] };
  }
  return best?.point ?? null;
}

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
export type Effect = { kind: 'smoke' | 'gadget'; floor: string; x: number; y: number; start: number; duration: number; floorSchema?: number };
export const activityHint = 'Muzzle flashes show likely shots. The line follows the recorded facing and up/down aim and runs to the victim of a matching kill; a short level line is heading-only because no up/down aim was recorded. Mint diamonds show likely drones. A dim outline stays at the last recorded spot because the replay does not say when a drone is destroyed or picked up. Amber icons show possible gadget use. After two seconds, observations stay dim with a dashed rim. A dim throw icon marks the recorded throw point, not a landing; whether the device is still there or an effect happened is unknown. Purple effects are your marks. A * at the end of a gadget label means its operator comes from the header role because the parser label differs.';

// Keep timeline evidence independent of render cadence. A counter change with
// a wide interval, a stale pose or no inferred owner cannot anchor a flash.
export function replayActivity(round: Pick<RecapRound, 'players' | 'duration' | 'deaths' | 'gadgets' | 'gadgetCandidates' | 'shotPositions'> & Partial<Pick<RecapRound, 'eliminations'>>) {
  const names = new Set(round.players.map(p => p.name));
  const flashes = (round.shotPositions ?? []).filter(({owner, time, x, y, z}) =>
    names.has(owner) && [time,x,y,z].every(Number.isFinite) && time >= 0 &&
    time <= Math.min(round.duration, round.deaths.get(owner) ?? Infinity));
  flashes.sort((a,b) => a.time - b.time);
  const kills = (round.eliminations ?? []).filter(e => e.result === 'kill');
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
  return { flashes, kills, tracks, candidates, capacity: names.size, duration: round.duration };
}

/** Owner and type are both inferred, so the label keeps its question mark. */
export const gadgetLabel = (owner: string) => owner + ' · drone?';
export const HEADER_ROLE_BASIS = 'header role';
export const headerRoleBasisTitle = 'Operator taken from the header role: the parser\u2019s operator label differs';
/** The linked operator stays visible beside the uncertain gadget hypothesis. */
export const candidateLabel = (candidate: Pick<NativeGadgetCandidate, 'operator' | 'label' | 'basis'>) =>
  candidate.operator + ' · ' + candidate.label + (candidate.basis === HEADER_ROLE_BASIS ? ' *' : '');
/** Explanatory title for a candidate whose operator came from the header role. */
export const candidateBasisTitle = (candidate: Pick<NativeGadgetCandidate, 'basis'>) =>
  candidate.basis === HEADER_ROLE_BASIS ? headerRoleBasisTitle : undefined;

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
        heading: Number.isFinite(flash.heading) ? flash.heading! * Math.PI / 180 : null,
        pitch: Number.isFinite(flash.pitch) ? flash.pitch! * Math.PI / 180 : null,
        target: shotTarget(flash, data.kills) });
    }
    // Rebuild history from the cursor. A held point does not imply survival,
    // and a thrower's position must never become a persistent landing point.
    data.candidates.forEach((candidate, index) => {
      if (candidate.time > time || time > data.duration) return;
      const held = time >= candidate.time + CANDIDATE_SECONDS;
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
    if (!Array.isArray(list)) return [];
    const out: Effect[] = [];
    for (const raw of list) {
      if (!raw || (raw.kind !== 'smoke' && raw.kind !== 'gadget')) continue;
      const schema = floorSchemaVersion(raw.floorSchema);
      const floor = resolveFloorLabel(map.map, raw.floor, schema);
      if (!floor || ![raw.x, raw.y, raw.start, raw.duration].every(Number.isFinite) ||
          raw.start < 0 || raw.start > duration || raw.duration <= 0 || raw.duration > 60 ||
          !map.floors.some(f => f.name === floor && f.zBand)) continue;
      const effect: Effect = { kind: raw.kind, floor, x: raw.x, y: raw.y, start: raw.start, duration: raw.duration };
      if (schema >= FLOOR_SCHEMA || floor !== raw.floor) effect.floorSchema = schema >= FLOOR_SCHEMA ? schema : FLOOR_SCHEMA;
      out.push(effect);
    }
    return out;
  } catch { return []; }
}

export function effectAt(e: Effect, time: number | null) {
  if (time == null || !(time >= e.start && time < e.start + e.duration)) return null;
  const age = time - e.start;
  // Schematic animation only. No measured area or visibility calculation.
  return { size: e.kind === 'smoke' ? .45 + 1.25 * Math.min(1, age / .75) : .45,
    opacity: Math.min(1, (e.duration - age) * 3) };
}
