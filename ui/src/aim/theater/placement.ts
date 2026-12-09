import type { EngagementActor, EngagementWindow, PlayableEngagement, SeriesPoint } from '../types';
import { deathTime, gapThreshold, hasPosition, positionGaps, sampleLivePose, trackIndexAt, yawError, type Pose } from './sample.ts';

const EPS = 1e-9;
export const PLACEMENT_RANGE = 30;
export const PITCH_SNAP_S = 0.05;
export type AlignmentAnchor = 'elimination' | 'contact';
type Role = 'player' | 'enemy';

export const offsetLabel = (t: number) => `${t < -0.0005 ? '−' : '+'}${Math.abs(t).toFixed(3)} s`;

export interface PlacementReading {
  horizontal: number | null;
  vertical: number | null;
  yawEvidence: Pose['yawEvidence'];
  yawRecord: string | null;
}

export function withinWindow(window: EngagementWindow, t: number): boolean {
  return Number.isFinite(t) && t >= window.t0 && t <= window.t1;
}

export function anchorTime(window: EngagementWindow, anchor: AlignmentAnchor): number | null {
  const t = anchor === 'elimination' ? window.killT : window.contactT;
  return t !== null && withinWindow(window, t) ? t : null;
}

export function alignMoment(current: EngagementWindow, reference: EngagementWindow, t: number, anchor: AlignmentAnchor) {
  const a = anchorTime(current, anchor);
  const b = anchorTime(reference, anchor);
  if (a === null || b === null) return { state: 'missing-anchor' } as const;
  const offset = t - a;
  const mapped = b + offset;
  const time = Math.abs(mapped - reference.t0) <= EPS ? reference.t0 : Math.abs(mapped - reference.t1) <= EPS ? reference.t1 : mapped;
  return { state: withinWindow(reference, time) ? 'in-range' : 'out-of-range', time, offset } as const;
}

/** Use the same positions for both axes. Pitch must be on the row at this time. */
export function placementReading(shooter: Pose, target: Pose, observedPitch: number | null, yawRecord: string | null): PlacementReading {
  const planar = Math.hypot(target.x - shooter.x, target.y - shooter.y);
  const dz = target.z - shooter.z;
  return {
    horizontal: planar > EPS ? yawError(shooter, target) : null,
    vertical: observedPitch !== null && Math.hypot(planar, dz) > EPS ? observedPitch - Math.atan2(dz, planar) * 180 / Math.PI : null,
    yawEvidence: shooter.yawEvidence,
    yawRecord,
  };
}

function fighterSource(detail: PlayableEngagement, actor?: EngagementActor) {
  if (!actor) return null;
  return { actor, death: deathTime(detail, actor) };
}

export function createPlacementModel(detail: PlayableEngagement) {
  const { window } = detail;
  const actors = {
    player: detail.actors.find((a) => a.role === 'player'),
    enemy: detail.actors.find((a) => a.role === 'enemy'),
  };
  const source = { player: fighterSource(detail, actors.player), enemy: fighterSource(detail, actors.enemy) };
  const roles = ['player', 'enemy'] as const;
  const cutoff = Math.min(source.player?.death ?? Infinity, source.enemy?.death ?? Infinity);
  const tracks = roles.map((role) => actors[role]?.track ?? []);
  const gaps = { player: gapThreshold(tracks[0]), enemy: gapThreshold(tracks[1]) };
  const breaks = tracks.flatMap((track) => positionGaps(track, window.t0, window.t1));
  const reason = (t: number) => !actors.player || !actors.enemy ? 'Both fighter tracks are required.'
    : !withinWindow(window, t) ? 'Outside this playback window.'
    : t >= cutoff - EPS ? 'One or both fighters have been eliminated.' : null;

  function snapshot(t: number) {
    const unavailable = reason(t);
    if (unavailable || !source.player || !source.enemy) return { reason: unavailable, readings: null, positions: null };
    const indices = { player: trackIndexAt(source.player.actor.track, t), enemy: trackIndexAt(source.enemy.actor.track, t) };
    const poseOf = (role: Role) => {
      const { actor, death } = source[role]!;
      const row = actor.track[indices[role]];
      return sampleLivePose(actor.track, row?.[0] ?? t, death, gaps[role]);
    };
    const me = poseOf('player');
    const them = poseOf('enemy');
    if (!me || !them) return { reason: 'Paired positions are unavailable here.', readings: null, positions: null };
    const read = (role: Role, shooter: Pose, target: Pose) => {
      const i = indices[role];
      return placementReading(shooter, target, actors[role]?.track[i]?.[5] ?? null, actors[role]?.yawSources?.[i] ?? null);
    };
    return { reason: null, readings: { player: read('player', me, them), enemy: read('enemy', them, me) },
      positions: { player: me.positionEvidence, enemy: them.positionEvidence } };
  }

  const hasPitchAt = (t: number) => tracks.some((track) => track[trackIndexAt(track, t)]?.[5] != null);
  const pitchTimes = [...new Set(tracks.flatMap((track) => track.filter((s) => hasPosition(s) && s[5] != null).map((s) => s[0])))].sort((a, b) => a - b);
  const crossesBreak = (a: number, b: number) => breaks.some(([lo, hi]) => Math.min(a, b) < hi && Math.max(a, b) > lo);
  const canResample = (from: number, to: number) => !crossesBreak(from, to) && Boolean(snapshot(from).readings && snapshot(to).readings);

  /** One timestamp for both fighters and axes. Never snap forward past an elimination or out of a gap. */
  function moment(t: number) {
    if (hasPitchAt(t) || !snapshot(t).readings) return t;
    let best = t;
    let distance = PITCH_SNAP_S + EPS;
    for (const candidate of pitchTimes) {
      const d = Math.abs(candidate - t);
      if (candidate > t + PITCH_SNAP_S + EPS) break;
      if (d >= distance - EPS || !canResample(t, candidate)) continue;
      best = candidate;
      distance = d;
    }
    return best;
  }

  /** History uses original track timestamps (no pitch snapping or held/interpolated headings). */
  function history() {
    const times = [...new Set(tracks.flatMap((track) => track.map((s) => s[0])))].sort((a, b) => a - b);
    const result = { player: { horizontal: [] as SeriesPoint[], vertical: [] as SeriesPoint[] }, enemy: { horizontal: [] as SeriesPoint[], vertical: [] as SeriesPoint[] } };
    let prev: number | null = null;
    for (const t of times) {
      if (!withinWindow(window, t)) continue;
      const { readings } = snapshot(t);
      for (const role of roles) {
        const out = result[role];
        if (prev !== null && crossesBreak(prev, t)) {
          out.horizontal.push([(prev + t) / 2, null]);
          out.vertical.push([(prev + t) / 2, null]);
        }
        const reading = readings?.[role];
        const ownTick = trackIndexAt(actors[role]?.track ?? [], t) >= 0;
        if (ownTick || !reading) {
          const last = out.horizontal.at(-1);
          if (last && t - last[0] > 0.15 + EPS) {
            out.horizontal.push([(last[0] + t) / 2, null]);
            out.vertical.push([(last[0] + t) / 2, null]);
          }
          out.horizontal.push([t, reading?.yawEvidence === 'sample' ? reading.horizontal : null]);
          out.vertical.push([t, reading?.vertical ?? null]);
        }
      }
      prev = t;
    }
    return result;
  }

  /** Latest recorded tick before `t` (and before the first elimination) with a paired reading. */
  function lastLiveBefore(t: number): number | null {
    const limit = Math.min(t, cutoff);
    const times = [...new Set(tracks.flatMap((track) => track.map((s) => s[0])))]
      .filter((time) => time < limit - EPS && withinWindow(window, time)).sort((a, b) => b - a);
    for (const time of times) if (snapshot(time).readings) return time;
    return null;
  }

  /** First elimination of either fighter; readings end here. */
  const eliminationCutoff = Number.isFinite(cutoff) ? cutoff : null;

  return { window, actors, snapshot, moment, hasPitchAt, canResample, history, lastLiveBefore, eliminationCutoff };
}

/** Use one offset for both encounters, even if a nearby pitch row comes from the reference. */
export function comparisonMoment(current: ReturnType<typeof createPlacementModel>, reference: ReturnType<typeof createPlacementModel> | null,
  t: number, anchor: AlignmentAnchor): number {
  const cursorRef = reference ? alignMoment(current.window, reference.window, t, anchor) : null;
  if (!reference || !cursorRef || cursorRef.state === 'missing-anchor') return current.moment(t);
  if (cursorRef.state === 'out-of-range') return t;
  if (!reference.snapshot(cursorRef.time).readings) return current.moment(t);
  if ((current.hasPitchAt(t) && current.snapshot(t).readings) || (reference.hasPitchAt(cursorRef.time) && reference.snapshot(cursorRef.time).readings)) return t;

  const a = current.moment(t);
  const ref = reference.moment(cursorRef.time);
  const b = ref === cursorRef.time ? t : t + (ref - cursorRef.time);
  const candidates = [a, b].filter((time) => {
    if (time === t) return false;
    const mapped = alignMoment(current.window, reference.window, time, anchor);
    return mapped.state === 'in-range' && current.canResample(t, time) && reference.canResample(cursorRef.time, mapped.time);
  });
  candidates.sort((x, y) => Math.abs(x - t) - Math.abs(y - t) || x - y);
  return candidates[0] ?? t;
}
