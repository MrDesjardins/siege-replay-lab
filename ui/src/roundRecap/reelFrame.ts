import { recapHeading, sampleAt } from '../lib/nativeTracks.ts';
import { stanceAt, stanceText } from '../lib/stance.ts';
import type { CoachChapter } from './coachReel.ts';
import type { Position, RecapRound } from './model.ts';
import { buildReelPlan, REEL_CHAPTER_SECONDS, reelReplayAt, reelSegment, type ReelPlan, type ReelShot } from './reelPlan.ts';
import { type RappelContext, type RappelReading } from './rappel.ts';

export interface ReelCamera {
  progress: number;
  featured: string;
  opponent?: string;
  /** Scripted camera mode chosen once per chapter from recorded evidence. */
  mode?: 'killer' | 'victim' | 'orbit';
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
  /** Seconds the caption must stay on screen: max(2 s, words / 3 s). */
  captionHoldSeconds: number;
  /** Crossfade metadata at the start of a shot. */
  transition: { progress: number; fromChapter: number } | null;
}

/** Points checked across one killer or victim shot (the whole chapter window). */
export function povCoversShot(chapters: CoachChapter[], index: number, view: 'killer' | 'victim', viewpoint: string, model: RecapRound): boolean {
  const chapter = chapters[index];
  const eventT = chapter?.event?.time ?? null;
  if (eventT === null) return false;
  const track = model.players.find((player) => player.name === viewpoint)?.track;
  if (!track?.length) return false;
  const death = model.deaths.get(viewpoint) ?? Infinity;
  const from = reelReplayAt(eventT, 0);
  const to = view === 'victim' ? Math.min(reelReplayAt(eventT, REEL_CHAPTER_SECONDS), eventT)
    : reelReplayAt(eventT, REEL_CHAPTER_SECONDS);
  if (death < to - 1e-9) return false;
  for (let i = 0; i <= 24; i++) {
    const t = from + (to - from) * (i / 24);
    const pose = sampleAt(track, t, []);
    if (!pose || pose.heading === null) return false;
  }
  return true;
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

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function povFor(shot: ReelShot, replayTime: number, model: RecapRound, frozen: boolean): ReelCamera['pov'] {
  if (shot.mode === 'orbit' || !shot.povName) return undefined;
  const track = model.players.find((player) => player.name === shot.povName)?.track;
  const clamped = frozen ? shot.eventReplay : replayTime;
  const pose = sampleAt(track, clamped, []);
  if (!pose) return undefined;
  const yaw = recapHeading(track, clamped);
  if (yaw === null) return undefined;
  return { point: [pose.x, pose.y, pose.z] as Position, yaw: yaw * Math.PI / 180, pitch: 0, name: shot.povName, frozen };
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
      captionHoldSeconds: title ? plan.titleSeconds : plan.outroSeconds,
      transition: null,
    };
  }
  const shot = segment.shot;
  const video = segment.local;
  const replay = shot.eventT === null ? null : Math.max(0, Math.min(model.duration, reelReplayAt(shot.eventT, video)));
  const frozen = Boolean(shot.frozenPov && replay !== null && shot.eventT !== null && replay > shot.eventT);
  const pov = shot.eventT === null ? undefined : povFor(shot, replay ?? shot.eventT, model, frozen);
  const mode = shot.mode;
  const cameraLabel = mode === 'orbit'
    ? (shot.focus ? 'ROOM CONTEXT' : 'ROOM CONTEXT · NO RECORDED POSITION')
    : `${mode === 'killer' ? 'KILLER' : 'VICTIM'} VIEW · ${shot.povName} · HEADING ONLY${frozen ? ' · FROZEN AT ELIMINATION' : ''}`;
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
      progress: video / REEL_CHAPTER_SECONDS,
      featured: shot.featured,
      opponent: shot.opponent,
      mode,
      focus: shot.focus,
      floors: { subject: shot.floor.subject, other: shot.floor.other, crossFloor: shot.floor.crossFloor },
      pov,
    },
    card: null,
    floorLabel: shot.floor.label,
    rappel: shot.rappel,
    captionHoldSeconds: Math.max(2, wordCount(caption) / 3),
    transition,
  };
}

/** Convenience for tests and callers that still hold chapters. */
export { buildReelPlan };
export type { ReelPlan, ReelShot };
export type { RappelContext };
