import type { NativeFloor } from '../types.ts';
import type { CoachChapter } from './coachReel.ts';
import { recapFloor, type Position } from './model.ts';
import { REEL_CHAPTER_SECONDS, REEL_OUTRO_SECONDS, REEL_TITLE_SECONDS } from './reelPlan.ts';

/** One chapter's video length; the reel adds a title and outro around them. */
export const RECAP_CHAPTER_SECONDS = REEL_CHAPTER_SECONDS;

export interface RecapPlanItem {
  key: string;
  title: string;
  detail: string;
  floor: string | null;
  seconds: number;
  usable: boolean;
  reason: string | null;
  verifiedTime: boolean;
  located: boolean;
}

function point(chapter: CoachChapter): Position | null {
  return chapter.event?.actorPosition ?? chapter.event?.targetPosition ?? null;
}

function title(chapter: CoachChapter): string {
  const event = chapter.event;
  if (!event) return chapter.featured;
  if (event.result === 'kill') return `${event.actor ?? 'Unknown'} → ${event.target ?? 'Unknown'}`;
  if (event.result === 'death') return `${event.target ?? 'Unknown'} died`;
  return event.kind;
}

export function planCoachChapters(chapters: CoachChapter[], floors: NativeFloor[]): RecapPlanItem[] {
  return chapters.map((chapter, index) => {
    const event = chapter.event;
    const position = point(chapter);
    const verifiedTime = event?.time !== null && event?.time !== undefined;
    const timing = verifiedTime || chapter.positioningTime !== undefined;
    const located = Boolean(position);
    const floor = position ? recapFloor(position, floors) : null;
    return {
      key: `${index}:${chapter.featured}:${event?.id ?? chapter.positioningTime ?? 'context'}`,
      title: title(chapter),
      detail: chapter.caption,
      floor,
      seconds: RECAP_CHAPTER_SECONDS,
      usable: timing,
      reason: timing ? null : 'No verified replay time or positioning anchor for this chapter.',
      verifiedTime,
      located,
    };
  });
}

export function summarizeRecapSelection(
  items: RecapPlanItem[], selected: ReadonlySet<string>, format: string,
) {
  const chosen = items.filter((item) => item.usable && selected.has(item.key));
  const floors = [...new Set(chosen.flatMap((item) => item.floor ? [item.floor] : []))];
  return {
    count: chosen.length,
    totalSeconds: chosen.length ? chosen.length * REEL_CHAPTER_SECONDS + REEL_TITLE_SECONDS + REEL_OUTRO_SECONDS : 0,
    format,
    withVerifiedTime: chosen.filter((item) => item.verifiedTime).length,
    withPosition: chosen.filter((item) => item.located).length,
    withFloor: chosen.filter((item) => item.floor).length,
    floors,
    usable: items.filter((item) => item.usable).length,
    total: items.length,
  };
}
