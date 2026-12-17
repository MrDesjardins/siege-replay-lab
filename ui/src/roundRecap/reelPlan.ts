// Scripted Team Recap reel plan.
//
// Each chapter plays the same recorded window from above and again in 3D.
// Preview and export share the timing, framing and floor evidence.
import type { NativeFloor, NativeSample } from '../types.ts';
import type { CoachChapter } from './coachReel.ts';
import { recapFloor, type Position, type RecapRound } from './model.ts';
import { MAX_GAP_SECONDS, measuredTrack, sampleAt, sampleTrack } from '../lib/nativeTracks.ts';
import { inferRappelAt, type RappelContext, type RappelReading } from './rappel.ts';

/** Reference ramp retained for calculating the replay coverage window. */
export const REEL_RAMP_SECONDS = 6.4;
export const REEL_EVENT_VIDEO_SECONDS = 2.4;
export const REEL_PASS_SECONDS = 8;
export const REEL_PASS_EVENT_SECONDS = 3;
export const REEL_PASS_HOLD_SECONDS = 1;
export const REEL_CHAPTER_SECONDS = 2 * REEL_PASS_SECONDS;
export const REEL_TITLE_SECONDS = 2;
export const REEL_OUTRO_SECONDS = 2.5;
/** Six-to-eight frames at 30 fps. */
export const REEL_CROSSFADE_SECONDS = 0.24;
export const REEL_MAX_CHAPTERS = 6;
export const REEL_MAX_SECONDS = 120;
/** Playback rate at the elimination, and the ramp boundaries in video time. */
export const REEL_SLOW_RATE = 0.35;
export const REEL_SLOW_START = REEL_EVENT_VIDEO_SECONDS - 1.5;
export const REEL_SLOW_FULL = REEL_EVENT_VIDEO_SECONDS - 0.5;
/** Hold the recorded elimination still for a moment so the body is visible. */
export const REEL_FREEZE_END = REEL_EVENT_VIDEO_SECONDS + 0.35;
export const REEL_SLOW_END = REEL_EVENT_VIDEO_SECONDS + 0.5;
export const REEL_FAST_END = REEL_EVENT_VIDEO_SECONDS + 1.9;
/** Raw (un-interpolated) yaw a first-person shot may sweep, per second. */
export const REEL_MAX_RAW_YAW = 240;

export interface ReelConfig {
  map: string;
  round: number;
  score: string;
  /** Round result line for the outro card, or null when unknown. */
  result?: string | null;
}

export interface ReelFloorPlan {
  label: string;
  /** The floor that stays solid. */
  subject: string | null;
  /** The other floor of a cross-floor elimination, drawn at <= 0.1 alpha. */
  other: string | null;
  crossFloor: boolean;
}

export interface ReelShot {
  index: number;
  chapter: CoachChapter;
  featured: string;
  opponent?: string;
  mode: 'killer' | 'victim' | 'orbit';
  /** Recorded viewpoint name for a first-person shot. */
  povName: string | null;
  /** The point the camera frames, recorded evidence only. */
  focus: Position | null;
  /** Recorded points for stable top-down framing across both participants' approaches. */
  planPoints: Position[];
  eventT: number | null;
  /** Replay times for the chapter's first frame and last frame. */
  startReplay: number;
  eventReplay: number;
  endReplay: number;
  /** Highest raw yaw sweep in the shot window, degrees per second. */
  rawPeakYaw: number | null;
  /** The first-person shot freezes at the elimination when the viewpoint dies. */
  frozenPov: boolean;
  floor: ReelFloorPlan;
  rappel: RappelReading | null;
}

export interface ReelPlan {
  shots: ReelShot[];
  config: ReelConfig;
  titleSeconds: number;
  outroSeconds: number;
  crossfadeSeconds: number;
  totalSeconds: number;
}

const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
const smoothstep = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const smoothstepIntegral = (t: number) => {
  const x = clamp(t, 0, 1);
  return x ** 3 - 0.5 * x ** 4;
};

/** Playback rate (replay seconds per video second) at a chapter video time. */
export function reelRateAt(video: number): number {
  if (video <= REEL_SLOW_START) return 1;
  if (video < REEL_SLOW_FULL) {
    return 1 - (1 - REEL_SLOW_RATE) * smoothstep((video - REEL_SLOW_START) / (REEL_SLOW_FULL - REEL_SLOW_START));
  }
  if (video < REEL_EVENT_VIDEO_SECONDS) return REEL_SLOW_RATE;
  // The elimination itself is held still: a freeze is <= 0.4x and keeps the
  // downed body on screen for several encoded frames.
  if (video < REEL_FREEZE_END) return 0;
  if (video <= REEL_SLOW_END) return REEL_SLOW_RATE;
  if (video < REEL_FAST_END) {
    return REEL_SLOW_RATE + (1 - REEL_SLOW_RATE) * smoothstep((video - REEL_SLOW_END) / (REEL_FAST_END - REEL_SLOW_END));
  }
  return 1;
}

/** Replay seconds elapsed since the chapter's first video frame. */
export function reelReplayOffset(video: number): number {
  if (video <= REEL_SLOW_START) return video;
  const start = REEL_SLOW_START;
  const down = REEL_SLOW_FULL - start;
  const atFull = start + down - (1 - REEL_SLOW_RATE) * down * 0.5;
  if (video < REEL_SLOW_FULL) {
    return start + (video - start) - (1 - REEL_SLOW_RATE) * down * smoothstepIntegral((video - start) / down);
  }
  if (video <= REEL_EVENT_VIDEO_SECONDS) return atFull + REEL_SLOW_RATE * (video - REEL_SLOW_FULL);
  const atEvent = atFull + REEL_SLOW_RATE * (REEL_EVENT_VIDEO_SECONDS - REEL_SLOW_FULL);
  if (video < REEL_FREEZE_END) return atEvent;
  if (video <= REEL_SLOW_END) return atEvent + REEL_SLOW_RATE * (video - REEL_FREEZE_END);
  const atEnd = atEvent + REEL_SLOW_RATE * (REEL_SLOW_END - REEL_FREEZE_END);
  const up = REEL_FAST_END - REEL_SLOW_END;
  if (video < REEL_FAST_END) {
    return atEnd + REEL_SLOW_RATE * (video - REEL_SLOW_END)
      + (1 - REEL_SLOW_RATE) * up * smoothstepIntegral((video - REEL_SLOW_END) / up);
  }
  return atEnd + up - (1 - REEL_SLOW_RATE) * up * 0.5 + (video - REEL_FAST_END);
}

/** Replay time shown at a chapter video time. */
export function reelReplayAt(eventT: number, video: number): number {
  return eventT - reelReplayOffset(REEL_EVENT_VIDEO_SECONDS) + reelReplayOffset(video);
}

/** Stretch the reference ramp around a full second on the recorded moment. */
export function reelPassRampTime(seconds: number): number {
  if (seconds <= REEL_PASS_EVENT_SECONDS) return seconds * REEL_EVENT_VIDEO_SECONDS / REEL_PASS_EVENT_SECONDS;
  const holdEnd = REEL_PASS_EVENT_SECONDS + REEL_PASS_HOLD_SECONDS;
  if (seconds <= holdEnd) return REEL_EVENT_VIDEO_SECONDS;
  return REEL_FREEZE_END + (seconds - holdEnd) * (REEL_RAMP_SECONDS - REEL_FREEZE_END) / (REEL_PASS_SECONDS - holdEnd);
}

function wrapDelta(a: number, b: number): number {
  return ((b - a + 540) % 360) - 180;
}

/** A yaw row the renderer can interpolate from or to. */
function finiteYaw(sample: NativeSample | undefined): boolean {
  return sample !== undefined && typeof sample[4] === 'number' && Number.isFinite(sample[4]);
}

/**
 * Highest peak turn rate between the raw yaw rows the renderer interpolates
 * across inside the shot window. An interval whose open span meets the window
 * counts: any instant strictly between its rows is rendered by turning between
 * them, including the interval that ends at the first sample after the window.
 * A missing yaw end inside the window is a fallback heading, not a turn, so the
 * gate cannot bound it and reports null instead of zero.
 */
export function rawPeakYaw(track: NativeSample[] | undefined, from: number, to: number): number | null {
  if (!Array.isArray(track)) return null;
  const samples = sampleTrack(track);
  let peak = 0;
  for (let i = 1; i < samples.length; i++) {
    const left = samples[i - 1];
    const right = samples[i];
    if (right[0] < from - 1e-9 || left[0] > to + 1e-9) continue;
    const start = Math.max(from, left[0]);
    const stop = Math.min(to, right[0]);
    const dt = right[0] - left[0];
    if (!(dt > 0)) continue;
    if (!finiteYaw(left) || !finiteYaw(right)) {
      if (stop > start + 1e-9) return null;
      continue;
    }
    peak = Math.max(peak, Math.abs(wrapDelta(left[4] as number, right[4] as number)) / dt);
  }
  return peak;
}

/**
 * Every replay instant in the window has a tracked pose and a recorded yaw
 * bracket. A held yaw from a neighbouring row is not coverage: the renderer
 * only turns between two recorded yaws, so a missing row's yaw must reject the
 * shot rather than pass on a borrowed heading. Every interval whose open span
 * meets the window needs finite yaw on both ends; an interval that only touches
 * the window at one exact sample time may use that row's own yaw.
 */
export function povCoversReplay(track: NativeSample[] | undefined, from: number, to: number): boolean {
  const samples = sampleTrack(track);
  if (!samples.length || to < from - 1e-9) return false;
  if (from < samples[0][0] - 1e-9 || to > samples[samples.length - 1][0] + 1e-9) return false;
  if (to - from <= 1e-9) {
    // A single instant: an exact row may use its own yaw, otherwise the
    // renderer interpolates inside the bracket that contains it.
    if (samples.some((sample) => Math.abs(sample[0] - from) <= 1e-9)) {
      return finiteYaw(samples.find((sample) => Math.abs(sample[0] - from) <= 1e-9));
    }
    for (let i = 1; i < samples.length; i++) {
      const left = samples[i - 1];
      const right = samples[i];
      if (left[0] < from - 1e-9 && from < right[0] - 1e-9) {
        return right[0] - left[0] <= MAX_GAP_SECONDS && finiteYaw(left) && finiteYaw(right);
      }
    }
    return false;
  }
  for (let i = 1; i < samples.length; i++) {
    const left = samples[i - 1];
    const right = samples[i];
    const start = Math.max(from, left[0]);
    const stop = Math.min(to, right[0]);
    // Only an endpoint touch means the sole in-window instant is that row.
    if (stop <= start + 1e-9) continue;
    if (right[0] - left[0] > MAX_GAP_SECONDS) return false;
    if (!finiteYaw(left) || !finiteYaw(right)) return false;
  }
  return true;
}

/** Samples up to an elimination; a victim camera never sees past it. */
export function samplesUpTo(track: NativeSample[] | undefined, t: number): NativeSample[] {
  return sampleTrack(track).filter((sample) => sample[0] <= t + 1e-9);
}

function focusPoint(chapter: CoachChapter, eventT: number | null, model: RecapRound, floors: NativeFloor[]): Position | null {
  const event = chapter.event;
  if (event?.actorPosition) return event.actorPosition;
  if (event?.targetPosition) return event.targetPosition;
  const names = [event?.actor, event?.target, chapter.featured].filter((name): name is string => Boolean(name));
  for (const name of names) {
    if (eventT !== null) {
      const point = sampleAt(measuredTrack(model.players.find((player) => player.name === name)?.track), eventT, floors);
      if (point) return [point.x, point.y, point.z];
    }
  }
  return null;
}

function floorPlan(chapter: CoachChapter, floors: NativeFloor[]): ReelFloorPlan {
  const event = chapter.event;
  const actorFloor = event?.actorPosition ? recapFloor(event.actorPosition, floors) : null;
  const targetFloor = event?.targetPosition ? recapFloor(event.targetPosition, floors) : null;
  if (actorFloor && targetFloor && actorFloor !== targetFloor) {
    return { label: `${actorFloor} → ${targetFloor}`, subject: actorFloor, other: targetFloor, crossFloor: true };
  }
  if (actorFloor && targetFloor) return { label: actorFloor, subject: actorFloor, other: null, crossFloor: false };
  const known = actorFloor ?? targetFloor;
  return { label: known ?? 'Floor unknown', subject: known, other: null, crossFloor: false };
}

function hasSameFloor(chapter: CoachChapter, floors: NativeFloor[]): boolean {
  const event = chapter.event;
  const actor = event?.actorPosition ? recapFloor(event.actorPosition, floors) : null;
  const target = event?.targetPosition ? recapFloor(event.targetPosition, floors) : null;
  return Boolean(actor && target && actor === target);
}

function chooseMode(chapter: CoachChapter, eventT: number | null, model: RecapRound, floors: NativeFloor[], headingView: boolean): {
  mode: ReelShot['mode']; povName: string | null; frozenPov: boolean; startReplay: number; eventReplay: number; endReplay: number;
  rawPeakYaw: number | null;
} {
  if (eventT === null) {
    return { mode: 'orbit', povName: null, frozenPov: false, startReplay: 0, eventReplay: 0, endReplay: 0, rawPeakYaw: null };
  }
  const startReplay = reelReplayAt(eventT, 0);
  const endReplay = reelReplayAt(eventT, REEL_RAMP_SECONDS);
  const room = { mode: 'orbit' as const, povName: null, frozenPov: false, startReplay, eventReplay: eventT, endReplay, rawPeakYaw: null };
  if (!headingView || !hasSameFloor(chapter, floors)) return room;
  const event = chapter.event;
  const candidates: { mode: 'killer' | 'victim'; name: string | null }[] = [
    { mode: 'killer', name: event?.actor ?? null },
    { mode: 'victim', name: event?.target ?? null },
  ];
  for (const candidate of candidates) {
    if (!candidate.name) continue;
    const full = measuredTrack(model.players.find((player) => player.name === candidate.name)?.track);
    if (!full.length) continue;
    const death = model.deaths.get(candidate.name) ?? Infinity;
    const victim = candidate.mode === 'victim';
    const coverageTo = victim ? Math.min(endReplay, eventT) : endReplay;
    // The viewpoint must be alive for the whole portion it can see. A victim
    // dies at the elimination, so their shot ends there and freezes on the last
    // sample at or before it; a sample after the elimination is never used.
    if (death < coverageTo - 1e-9) continue;
    const track = victim ? samplesUpTo(full, eventT) : sampleTrack(full);
    const lastSample = track.at(-1)?.[0] ?? null;
    if (lastSample === null || lastSample < startReplay) continue;
    const coveredTo = victim ? Math.min(coverageTo, lastSample) : coverageTo;
    if (victim && coverageTo - coveredTo > MAX_GAP_SECONDS) continue;
    if (!povCoversReplay(track, startReplay, coveredTo)) continue;
    const peak = rawPeakYaw(track, startReplay, coveredTo);
    if (peak === null || peak > REEL_MAX_RAW_YAW) continue;
    return { mode: candidate.mode, povName: candidate.name, frozenPov: victim,
      startReplay, eventReplay: eventT, endReplay, rawPeakYaw: peak };
  }
  return room;
}

export interface ReelPlanOptions {
  floors?: NativeFloor[];
  rappel?: RappelContext;
  headingView?: boolean;
}

export function buildReelPlan(
  chapters: CoachChapter[], model: RecapRound, config: ReelConfig, options: ReelPlanOptions = {},
): ReelPlan {
  const floors = options.floors ?? [];
  const shots = chapters.map((chapter, index): ReelShot => {
    const eventT = chapter.event?.time ?? chapter.positioningTime ?? null;
    const choice = chooseMode(chapter, eventT, model, floors, options.headingView ?? false);
    const focus = focusPoint(chapter, eventT, model, floors);
    const featured = chapter.featured;
    const opponent = chapter.opponent ?? (chapter.event?.actor === featured ? chapter.event?.target ?? undefined : chapter.event?.actor ?? undefined);
    const player = model.players.find((player) => player.name === featured);
    const planPoints = [focus, chapter.event?.targetPosition].filter((point): point is Position => Boolean(point));
    const participants = new Set([featured, opponent]);
    for (const participant of model.players) {
      if (!participants.has(participant.name)) continue;
      const end = Math.min(choice.endReplay, model.deaths.get(participant.name) ?? Infinity);
      for (const [t, x, y, z] of measuredTrack(participant.track)) {
        if (t >= choice.startReplay && t <= end) planPoints.push([x, y, z]);
      }
    }
    const rappel = eventT !== null && options.rappel
      ? inferRappelAt(player?.track, eventT, options.rappel, player?.side) : null;
    return {
      index, chapter, featured, opponent, ...choice, eventT, focus, planPoints,
      floor: floorPlan(chapter, floors), rappel,
    };
  });
  const totalSeconds = REEL_TITLE_SECONDS + shots.length * REEL_CHAPTER_SECONDS + (shots.length ? REEL_OUTRO_SECONDS : 0);
  return {
    shots, config,
    titleSeconds: REEL_TITLE_SECONDS,
    outroSeconds: shots.length ? REEL_OUTRO_SECONDS : 0,
    crossfadeSeconds: REEL_CROSSFADE_SECONDS,
    totalSeconds,
  };
}

export type ReelSegment = { kind: 'title'; local: number } | { kind: 'outro'; local: number } | { kind: 'shot'; shot: ReelShot; local: number };

export function reelSegment(plan: ReelPlan, elapsed: number): ReelSegment | null {
  if (!plan.shots.length) return null;
  const seconds = Math.max(0, elapsed);
  if (seconds < plan.titleSeconds) return { kind: 'title', local: seconds };
  const shotStart = plan.titleSeconds;
  const shotSeconds = plan.shots.length * REEL_CHAPTER_SECONDS;
  if (seconds < shotStart + shotSeconds) {
    const local = seconds - shotStart;
    const index = Math.min(plan.shots.length - 1, Math.floor(local / REEL_CHAPTER_SECONDS));
    return { kind: 'shot', shot: plan.shots[index], local: local - index * REEL_CHAPTER_SECONDS };
  }
  if (seconds < shotStart + shotSeconds + plan.outroSeconds) {
    return { kind: 'outro', local: seconds - shotStart - shotSeconds };
  }
  return null;
}

export interface RankedChapter {
  chapter: CoachChapter;
  index: number;
  score: number;
  crossFloor: boolean;
  trade: boolean;
}

/** Default reel selection: kills before deaths, cross-floor and trades first, at most six. */
export function rankReelChapters(chapters: CoachChapter[], model: RecapRound, floors: NativeFloor[]): RankedChapter[] {
  const eliminations = model.eliminations.filter((event) => event.time !== null);
  return chapters.map((chapter, index) => {
    const event = chapter.event;
    const crossFloor = Boolean(event?.actorPosition && event?.targetPosition
      && recapFloor(event.actorPosition, floors) && recapFloor(event.targetPosition, floors)
      && recapFloor(event.actorPosition, floors) !== recapFloor(event.targetPosition, floors));
    const time = event?.time ?? null;
    const counterpart = event?.actor ?? event?.target;
    const trade = time !== null && counterpart !== null && eliminations.some((other) =>
      other !== event && other.time !== null && Math.abs(other.time - time) <= 3
      && (other.actor === event?.target || other.target === event?.actor));
    const kill = event?.result === 'kill' ? 4 : 0;
    return { chapter, index, score: kill + (crossFloor ? 3 : 0) + (trade ? 2 : 0), crossFloor, trade };
  });
}

export function defaultReelSelection(chapters: CoachChapter[], model: RecapRound, floors: NativeFloor[]): Set<string> {
  const ranked = rankReelChapters(chapters, model, floors)
    .map((entry) => ({ ...entry, key: `${entry.index}:${chapters[entry.index].featured}:${chapters[entry.index].event?.id ?? chapters[entry.index].positioningTime ?? 'context'}` }))
    .sort((a, b) => b.score - a.score || ((a.chapter.event?.time ?? Infinity) - (b.chapter.event?.time ?? Infinity)));
  const selected = new Set(ranked.slice(0, REEL_MAX_CHAPTERS).map((entry) => entry.key));
  return selected;
}

export function reelChapterKey(chapters: CoachChapter[], index: number): string {
  const chapter = chapters[index];
  return `${index}:${chapter.featured}:${chapter.event?.id ?? chapter.positioningTime ?? 'context'}`;
}
