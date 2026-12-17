import { displayHeading, measuredTrack, recapHeading, sampleAt, sampleTrack, type NativePoint } from '../lib/nativeTracks.ts';
import type { RecapEvent, RecapRound, Team } from './model';
import type { AimMatch } from '../aim/types';
import type { NativeSample } from '../types';

export const TEAMMATE_SECONDS = 12;
export interface CoachChapter { featured: string; event: RecapEvent | null; caption: string; takeaway?: string; opponent?: string; positioningTime?: number; aim?: { x: number | null; y: number | null; distance: number | null }; }

export function withAimCaption(chapter: CoachChapter, match: AimMatch, number: number): CoachChapter {
  const event = chapter.event;
  if (!event && chapter.positioningTime !== undefined) {
    const samples = match.rounds.find(round => round.round === number)?.engagements
      .filter(row => row.eventClass === 'contact' && !row.excluded && row.horizontalErrorDeg != null && Math.abs(row.horizontalErrorDeg) <= 35 && row.distanceM != null) ?? [];
    const row = [...samples].sort((a, b) => a.distanceM! - b.distanceM!)[0];
    if (row && row.horizontalErrorDeg != null) return {
      ...chapter, positioningTime: row.t, opponent: row.enemy,
      caption: `Proximity to ${row.enemy} · ${row.distanceM!.toFixed(1)} m · heading ${Math.abs(row.horizontalErrorDeg).toFixed(1)}° ${row.horizontalErrorDeg >= 0 ? 'right' : 'left'}.`,
      takeaway: 'Find the first visible cue in POV. The replay does not show whether the opponent was visible.',
    };
  }
  if (event?.actor === chapter.featured && event.target && event.time != null) {
    const wins = match.rounds.find(round => round.round === number)?.engagements.filter(row =>
      row.playerKilled && !row.excluded && row.enemy.toLowerCase() === event.target!.toLowerCase() && Math.abs(row.t - event.time!) <= 1);
    const win = wins?.length === 1 ? wins[0] : null;
    if (win?.contactSource === 'detected' && win.horizontalErrorDeg != null && win.minAbsError2sDeg != null) return {
      ...chapter, opponent: event.target, aim: { x: win.horizontalErrorDeg, y: win.plotVerticalErrorHead != null ? win.plotVerticalErrorDeg ?? null : null, distance: win.distanceM },
      caption: `${Math.abs(win.horizontalErrorDeg).toFixed(1)}° ${win.horizontalErrorDeg >= 0 ? 'right' : 'left'} at detected contact · best ${win.minAbsError2sDeg.toFixed(1)}° before elimination.`,
      takeaway: Math.abs(win.horizontalErrorDeg) >= 2 ? `Pre-aim more ${win.horizontalErrorDeg < 0 ? 'right' : 'left'} on this approach.` : 'Keep the initial heading placement; review how you held the angle.',
    };
  }
  if (!event || event.target !== chapter.featured || !event.actor || event.time == null) return chapter;
  const candidates = match.rounds.find(round => round.round === number)?.engagements.filter(row =>
    row.playerDied && !row.excluded && row.enemy.toLowerCase() === event.actor!.toLowerCase() &&
    Math.abs((row.playerDeathT ?? row.t) - event.time!) <= 0.8);
  if (candidates?.length !== 1) return chapter;
  const hit = candidates[0];
  if (hit.facingKiller === false) return { ...chapter, caption: 'Heading was more than 30° off the killer ½ s before death.', takeaway: 'Review when to turn toward that angle, or ask a teammate to watch it.' };
  if (hit.verticalErrorKillDeg != null && Number.isFinite(hit.verticalErrorKillDeg) && Math.abs(hit.verticalErrorKillDeg) >= 2) {
    return { ...chapter, caption: `Near elimination, the recorded pitch was ${Math.abs(hit.verticalErrorKillDeg).toFixed(1)}° ${hit.verticalErrorKillDeg > 0 ? 'above' : 'below'} the equal-eye-height estimate.`, takeaway: `Check the original POV before practicing a ${hit.verticalErrorKillDeg > 0 ? 'lower' : 'higher'} pre-aim.` };
  }
  return chapter;
}

export function coachChapters(round: RecapRound, team: Team): CoachChapter[] {
  if (team === null) return [];
  return round.players.filter(player => player.team === team).flatMap(player => {
    const death = round.eliminations.find(event => event.target === player.name && event.actor && event.actorTeam !== team);
    const kills = round.eliminations.filter(event => event.actor === player.name && event.target && event.targetTeam !== team);
    const kill = kills.find(event => event.time != null && event.actorPosition && event.targetPosition) ?? kills.find(event => event.time != null) ?? kills[0];
    const loss = death ?? round.eliminations.find(event => event.target === player.name);
    return [...new Set([kill, loss].filter((event): event is RecapEvent => Boolean(event)))].map(event => {
      const a = event.actorPosition, b = event.targetPosition;
      const distance = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : null;
      return { featured: player.name, event, aim: { x: null, y: null, distance }, opponent: event.actor === player.name ? event.target ?? undefined : event.actor ?? undefined, caption: coachCaption(round, player.name, event) };
    });
  }).sort((a, b) => (a.event.time ?? Infinity) - (b.event.time ?? Infinity) || a.event.order - b.event.order);
}

function coachCaption(round: RecapRound, name: string, event: RecapEvent | null): string {
  if (!event) return 'No personal elimination in the feed. Review positioning and proximity to teammates.';
  if (event.time === null) return 'The feed records the outcome, but its timing is unknown. Review the original POV.';
  const victim = event.target === name && event.actor !== name;
  const other = round.players.find(player => player.name === (victim ? event.actor : event.target));
  const featured = round.players.find(player => player.name === name);
  const at = event.time - 0.5;
  // A claim about the moment before a death uses only what was recorded up to that death.
  const own = measuredTrack(featured?.track).filter(sample => !victim || sample[0] <= event.time! + 1e-9);
  const subject = sampleAt(own, at, []);
  const target = sampleAt(measuredTrack(other?.track), at, []);
  // The yaw rule of the drawn body, so the caption never denies a heading the stage shows.
  // Only a yaw sampled within 50 ms of that instant is stated as measured.
  const sampled = nearestYaw(own, at, 0.05);
  const measured = sampled !== null;
  const heading = measured ? sampled : recapHeading(own, at);
  if (victim && subject && target && heading !== null &&
      Math.hypot(target.x - subject.x, target.y - subject.y) > 0.25) {
    const angle = Math.atan2(target.y - subject.y, target.x - subject.x) * 180 / Math.PI - heading;
    const error = Math.abs(((angle % 360) + 540) % 360 - 180);
    if (measured) {
      if (error >= 30) return `Heading was ${Math.round(error)}° off the killer ½ s before the recorded elimination. Review the angle you were holding.`;
      return `Heading was within ${Math.round(error)}° of the killer ½ s before the elimination. Check the POV for vertical placement and cover.`;
    }
    const basis = yawBasis(own!, at, subject);
    if (error >= 30) return `About ${Math.round(error)}° off the killer ½ s before the elimination (${basis}). Review that angle.`;
    return `Within about ${Math.round(error)}° of the killer ½ s before the elimination (${basis}). Check POV and cover.`;
  }
  if (!victim && event.actor === name && event.target && event.actor !== event.target) {
    return `Eliminated ${event.target}. Review the approach and how this angle was set up.`;
  }
  return 'Not enough heading or position evidence to diagnose aim. Review the approach in the original POV.';
}

/** The recorded yaw nearest to `at`, if one lies within `window` seconds. */
function nearestYaw(track: NativeSample[] | undefined, at: number, window: number): number | null {
  let best: number | null = null, gap = Infinity;
  for (const sample of sampleTrack(track)) {
    const d = Math.abs(sample[0] - at);
    if (typeof sample[4] === 'number' && Number.isFinite(sample[4]) && d <= window + 1e-9 && d < gap) { best = sample[4]; gap = d; }
  }
  return best;
}

/** How an unmeasured yaw was obtained: turned between two samples, or one held from another instant. */
function yawBasis(track: NativeSample[], at: number, point: NativePoint): string {
  const samples = sampleTrack(track);
  if (displayHeading(samples, at) !== null) return 'estimated between yaw samples';
  const age = point.headingAgeS!;
  // A held yaw can come from either side of the instant.
  const earlier = samples.some(sample => sample[4] === point.heading && Math.abs(sample[0] - (at - age)) < 1e-6);
  return `${earlier ? 'last recorded yaw' : 'next recorded yaw'}, ${age.toFixed(1)} s ${earlier ? 'earlier' : 'later'}`;
}

export function coachFrame(chapters: CoachChapter[], elapsed: number) {
  const index = Math.min(chapters.length - 1, Math.max(0, Math.floor(elapsed / TEAMMATE_SECONDS)));
  const chapter = chapters[index];
  if (!chapter) return null;
  const progress = Math.min(1, Math.max(0, elapsed / TEAMMATE_SECONDS - index));
  const time = chapter.event?.time;
  const view: 'context' | 'killer' | 'victim' = progress < 1 / 3 ? 'context' : progress < 2 / 3 ? 'killer' : 'victim';
  const local = Math.min(1, (progress - (view === 'context' ? 0 : view === 'killer' ? 1 / 3 : 2 / 3)) * 3);
  // Replay the same lead-in for both viewpoints; stop before the victim's recorded death.
  // Hold the located result at the end of room context so the downed body is
  // visible at both real-time and fixed-rate export frame schedules.
  const lead = view === 'context' ? 2.4 * (1 - Math.min(1, local / 0.9)) : 2.4 - 2.2 * Math.min(1, local / 0.8);
  return { ...chapter, index, progress, view, local,
    time: time == null ? chapter.positioningTime ?? null : Math.max(0, time - lead) };
}
