import { sampleAt } from '../lib/nativeTracks.ts';
import { stanceAt, stanceText } from '../lib/stance.ts';
import type { CoachChapter } from './coachReel.ts';
import { coachFrame } from './coachReel.ts';
import type { Position, RecapRound } from './model.ts';

export interface ReelCamera {
  progress: number;
  featured: string;
  opponent?: string;
  pov?: { point: Position; yaw: number; pitch: number; name: string };
}

export interface ReelFrame {
  time: number | null;
  event: CoachChapter['event'];
  chapter: number;
  featured: string;
  caption: string;
  takeaway?: string;
  opponent?: string;
  aim?: CoachChapter['aim'];
  cameraLabel?: string;
  cinematic: ReelCamera;
}

/**
 * One frame for preview and export. Both paths must use the same cinematic
 * camera, caption, POV rules and replay time or the downloaded reel will not
 * match what the operator saw in the stage.
 */
export function buildReelFrame(
  chapters: CoachChapter[], elapsed: number, model: RecapRound,
): ReelFrame | null {
  const featured = coachFrame(chapters, elapsed);
  if (!featured) return null;
  const viewpoint = featured.view === 'killer' ? featured.event?.actor
    : featured.view === 'victim' ? featured.event?.target : null;
  const pose = viewpoint && featured.time !== null
    ? sampleAt(model.players.find((player) => player.name === viewpoint)?.track, featured.time, [])
    : null;
  const pov = pose && pose.heading !== null && pose.headingSource === 'observed'
    && (model.deaths.get(viewpoint!) ?? Infinity) > (featured.time ?? Infinity)
    ? { point: [pose.x, pose.y, pose.z] as Position, yaw: pose.heading * Math.PI / 180, pitch: 0, name: viewpoint! }
    : undefined;
  const cameraLabel = featured.view === 'context' ? 'ROOM CONTEXT' : pov
    ? `${featured.view === 'killer' ? 'KILLER' : 'VICTIM'} VIEW · ${viewpoint} · HEADING ONLY`
    : `${featured.view === 'killer' ? 'KILLER' : 'VICTIM'} VIEW UNAVAILABLE · ROOM CONTEXT`;
  const subjects = new Set([featured.featured, featured.opponent ?? featured.event?.actor, featured.event?.target]);
  const stance = [...subjects].filter((name): name is string => Boolean(name)).map(name => {
    const actor = model.players.find(player => player.name === name);
    const reading = stanceAt(actor?.stance, featured.time ?? Number.NaN, model.deaths.get(name));
    return `${name}: ${stanceText(reading)}`;
  }).join(' | ');
  return {
    time: featured.time,
    event: featured.event,
    chapter: featured.index,
    featured: featured.featured,
    caption: `${featured.caption} · ${stance}`,
    takeaway: featured.takeaway,
    opponent: featured.opponent,
    aim: featured.aim,
    cameraLabel,
    cinematic: {
      progress: featured.view === 'context' ? featured.local * 0.68 : 0.58,
      featured: featured.featured,
      opponent: featured.opponent,
      pov,
    },
  };
}
