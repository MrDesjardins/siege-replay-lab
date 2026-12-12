import { recapHeading, sampleAt } from '../lib/nativeTracks.ts';
import { stanceAt, stanceText } from '../lib/stance.ts';
import type { CoachChapter } from './coachReel.ts';
import { coachFrame, TEAMMATE_SECONDS } from './coachReel.ts';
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

/** Points checked across one killer or victim third (about 0.1 s of replay apart). */
const POV_CHECKS = 24;

/**
 * A POV shot needs a tracked pose with a recorded yaw (fresh, or held within
 * the track's gap rule) at every replay time the shot shows, and the viewpoint
 * must be alive throughout. Otherwise the whole shot stays room context.
 */
export function povCoversShot(
  chapters: CoachChapter[], index: number, view: 'killer' | 'victim', viewpoint: string, model: RecapRound,
): boolean {
  const track = model.players.find((player) => player.name === viewpoint)?.track;
  if (!track?.length) return false;
  const death = model.deaths.get(viewpoint) ?? Infinity;
  const start = index + (view === 'killer' ? 1 / 3 : 2 / 3);
  const times: number[] = [];
  for (let i = 0; i <= POV_CHECKS; i++) {
    const frame = coachFrame(chapters, (start + (i / POV_CHECKS) * (1 / 3) * 0.999) * TEAMMATE_SECONDS);
    if (!frame || frame.view !== view || frame.time === null || frame.time >= death) return false;
    const pose = sampleAt(track, frame.time, []);
    if (!pose || pose.heading === null) return false;
    times.push(frame.time);
  }
  // At least one recorded yaw must fall inside the replay window the shot shows.
  const lo = Math.min(...times), hi = Math.max(...times);
  return track.some((sample) => sample[0] >= lo && sample[0] <= hi && typeof sample[4] === 'number');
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
  const track = viewpoint ? model.players.find((player) => player.name === viewpoint)?.track : undefined;
  const pose = viewpoint && featured.time !== null ? sampleAt(track, featured.time, []) : null;
  // Decide once per killer or victim shot. A per-frame "fresh heading" test
  // flips between POV and room context several times a second, because a yaw
  // is only fresh within a tick of its sample.
  const shotHasPov = viewpoint && featured.view !== 'context'
    ? povCoversShot(chapters, featured.index, featured.view, viewpoint, model) : false;
  // The same turning yaw the bodies use, so the camera does not step at the track's 5 Hz.
  const yaw = shotHasPov && pose ? recapHeading(track, featured.time!) : null;
  const pov = pose && yaw !== null
    ? { point: [pose.x, pose.y, pose.z] as Position, yaw: yaw * Math.PI / 180, pitch: 0, name: viewpoint! }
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
