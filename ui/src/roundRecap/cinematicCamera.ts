import type { RecapEvent, RecapPose } from './model';

/** An event needs a verified anchor; a positioning chapter can use its featured track pose. */
export function cinematicSubject(event: RecapEvent | null, featured: string, poses: readonly RecapPose[]) {
  if (!event) {
    // A last-known ghost is interactive aid, never a cinematic anchor.
    const pose = poses.find(({ player, ghost }) => player.name === featured && !ghost);
    return pose ? { name: featured, point: pose.point } : null;
  }
  if (!event.result || event.time === null || !event.actor || !event.actorPosition) return null;
  const opponentEliminatedFeatured = event.target === featured && (event.actorTeam === null || event.actorTeam !== event.targetTeam);
  if (event.actor !== featured && !opponentEliminatedFeatured) return null;
  return { name: event.actor, point: event.actorPosition };
}

function smootherstep(progress: number, start: number, end: number): number {
  const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return t ** 3 * (t * (6 * t - 15) + 10);
}

/** An eased approach, a near-side orbit, and a return to the wide view for the next chapter. */
export function cinematicMove(progress: number) {
  const t = Number.isFinite(progress) ? progress : 0;
  const push = smootherstep(t, 0.05, 0.57);
  const orbit = smootherstep(t, 0.48, 0.86);
  const release = 1 - smootherstep(t, 0.83, 1);
  const center = smootherstep(t, 0.02, 0.46) * (1 - smootherstep(t, 0.87, 1));
  return { center, close: push * release, yaw: orbit * release * 1.15, cutaway: smootherstep(t, 0.18, 0.55) * release };
}
