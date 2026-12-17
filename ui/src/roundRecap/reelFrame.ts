import { MAX_GAP_SECONDS, eventHeading, measuredTrack, recapHeading, sampleAt, sampleAtHeld, sampleTrack } from '../lib/nativeTracks.ts';
import { stanceAt, stanceText } from '../lib/stance.ts';
import type { CoachChapter } from './coachReel.ts';
import type { Position, RecapRound } from './model.ts';
import { buildReelPlan, samplesUpTo, REEL_PASS_SECONDS, reelPassRampTime, reelReplayAt, reelSegment, type ReelPlan, type ReelShot } from './reelPlan.ts';
import { type RappelContext, type RappelReading } from './rappel.ts';

export interface ReelCamera {
  progress: number;
  featured: string;
  opponent?: string;
  /** Scripted camera mode chosen once per chapter from recorded evidence. */
  mode?: 'killer' | 'victim' | 'orbit';
  /** An orthographic plan pass, framed on the recorded approach. */
  planPoints?: Position[];
  /** An angled room view, framed on the same recorded approach. */
  roomPoints?: Position[];
  /** Recorded point the camera frames when no participant anchor exists. */
  focus?: Position | null;
  /** Floor isolation for this chapter. */
  floors?: { subject: string | null; other: string | null; crossFloor: boolean };
  pov?: { point: Position; yaw: number; pitch: number; name: string; frozen?: boolean };
}

export interface ReelFrame {
  time: number | null;
  event: CoachChapter['event'];
  chapter: number | null;
  featured: string;
  caption: string;
  takeaway?: string;
  opponent?: string;
  aim?: CoachChapter['aim'];
  cameraLabel?: string;
  cinematic: ReelCamera;
  /** Title or outro card, or null while a chapter shot plays. */
  card: 'title' | 'outro' | null;
  floorLabel: string;
  rappel: RappelReading | null;
  /** Crossfade metadata at the start of a shot. */
  transition: { progress: number; fromChapter: number } | null;
}

function stanceCaption(chapter: CoachChapter, featured: string, opponent: string | undefined, time: number | null, model: RecapRound): string {
  const subjects = new Set([featured, opponent, chapter.event?.actor, chapter.event?.target]);
  const stance = [...subjects].filter((name): name is string => Boolean(name)).map((name) => {
    const actor = model.players.find((player) => player.name === name);
    const reading = stanceAt(actor?.stance, time ?? Number.NaN, model.deaths.get(name));
    return `${name}: ${stanceText(reading)}`;
  }).join(' | ');
  return stance ? `${chapter.caption} · ${stance}` : chapter.caption;
}

function povFor(shot: ReelShot, replayTime: number, model: RecapRound, frozen: boolean): ReelCamera['pov'] {
  if (shot.mode === 'orbit' || !shot.povName) return undefined;
  const full = measuredTrack(model.players.find((player) => player.name === shot.povName)?.track);
  // A victim camera only uses samples up to the elimination. The frozen frame
  // holds the last recorded pose instead of interpolating across the death
  // toward a post-death sample, which would borrow a later position and yaw.
  const track = shot.frozenPov ? samplesUpTo(full, shot.eventReplay) : sampleTrack(full);
  const clamped = frozen ? shot.eventReplay : replayTime;
  const pose = shot.frozenPov ? sampleAtHeld(track, clamped, [], MAX_GAP_SECONDS) : sampleAt(track, clamped, []);
  if (!pose) return undefined;
  const yaw = (shot.frozenPov
    ? recapHeading(track, clamped) ?? eventHeading(track, clamped, true)
    : recapHeading(track, clamped));
  if (yaw === null) return undefined;
  return { point: [pose.x, pose.y, pose.z] as Position, yaw: yaw * Math.PI / 180, pitch: 0, name: shot.povName, frozen };
}

/** Any first-person label keeps the heading-only caveats, even when frozen. */
export function headingOnlyCamera(label: string | null | undefined): boolean {
  return typeof label === 'string' && label.includes('HEADING ONLY');
}

/**
 * One frame for preview and export. Both paths must use the same reel plan,
 * replay time, camera, caption and floor rules or the downloaded reel will not
 * match what the operator saw in the stage.
 */
export function buildReelFrame(plan: ReelPlan, elapsed: number, model: RecapRound): ReelFrame | null {
  const segment = reelSegment(plan, elapsed);
  if (!segment) return null;
  const config = plan.config;
  if (segment.kind === 'title' || segment.kind === 'outro') {
    const title = segment.kind === 'title';
    return {
      time: null,
      event: null,
      chapter: null,
      featured: '',
      caption: title ? `${config.map} · Round ${config.round}` : config.result ?? 'Round result unknown',
      cameraLabel: undefined,
      cinematic: { progress: 0, featured: '', mode: 'orbit', focus: null },
      card: segment.kind,
      floorLabel: '',
      rappel: null,
      transition: null,
    };
  }
  const shot = segment.shot;
  const video = segment.local;
  const topDown = video < REEL_PASS_SECONDS;
  const passTime = topDown ? video : video - REEL_PASS_SECONDS;
  const replay = shot.eventT === null ? null : Math.max(0, Math.min(model.duration, reelReplayAt(shot.eventT, reelPassRampTime(passTime))));
  const frozen = Boolean(shot.frozenPov && replay !== null && shot.eventT !== null && replay > shot.eventT);
  const pov = topDown || shot.eventT === null ? undefined : povFor(shot, replay ?? shot.eventT, model, frozen);
  const mode = pov ? shot.mode : 'orbit';
  const cameraLabel = topDown ? '1 / 2 · TOP-DOWN PLAN'
    : mode === 'orbit' ? '2 / 2 · 3D ROOM CONTEXT'
    : `2 / 2 · 3D ${mode === 'killer' ? 'KILLER' : 'VICTIM'} VIEW · ${shot.povName} · HEADING ONLY${frozen ? ' · FROZEN AT ELIMINATION' : ''}`;
  const caption = stanceCaption(shot.chapter, shot.featured, shot.opponent, replay, model);
  const transition = video < plan.crossfadeSeconds && shot.index > 0
    ? { progress: Math.min(1, video / plan.crossfadeSeconds), fromChapter: shot.index - 1 }
    : null;
  return {
    time: replay,
    event: shot.chapter.event,
    chapter: shot.index,
    featured: shot.featured,
    caption,
    takeaway: shot.chapter.takeaway,
    opponent: shot.opponent,
    aim: shot.chapter.aim,
    cameraLabel,
    cinematic: {
      progress: passTime / REEL_PASS_SECONDS,
      featured: shot.featured,
      opponent: shot.opponent,
      mode,
      planPoints: topDown ? shot.planPoints : undefined,
      roomPoints: !topDown && !pov ? shot.planPoints : undefined,
      focus: shot.focus,
      floors: { subject: shot.floor.subject, other: shot.floor.other, crossFloor: shot.floor.crossFloor },
      pov,
    },
    card: null,
    floorLabel: shot.floor.label,
    rappel: shot.rappel,
    transition,
  };
}

/** The preview stage's frame at the reel's own elapsed video seconds. */
export function previewReelFrame(plan: ReelPlan, videoSeconds: number, model: RecapRound): ReelFrame | null {
  return buildReelFrame(plan, videoSeconds, model);
}

/** The encoder's frame at a captured elapsed time in milliseconds. */
export function exportReelFrame(plan: ReelPlan, elapsedMs: number, model: RecapRound): ReelFrame | null {
  return buildReelFrame(plan, elapsedMs / 1000, model);
}

/** Convenience for tests and callers that still hold chapters. */
export { buildReelPlan };
export type { ReelPlan, ReelShot };
export type { RappelContext };
