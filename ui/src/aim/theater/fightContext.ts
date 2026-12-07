import type { PlayableEngagement } from '../types';
import { deathTime, sampleLivePose, yawError } from './sample.ts';

export function fightContext(detail: PlayableEngagement) {
  const end = detail.window.killT;
  const e = detail.engagement;
  if (end == null || e.excluded || e.eventClass !== 'duel') return null;
  const player = detail.actors.find(a => a.role === 'player');
  const enemy = detail.actors.find(a => a.role === 'enemy');
  const victim = e.playerKilled && !e.playerDied ? enemy : e.playerDied && !e.playerKilled ? player : null;
  const killer = victim === enemy ? player : enemy;
  if (!victim || !killer || victim.team === killer.team) return null;
  const live = (actor: typeof victim, time: number) => sampleLivePose(actor.track, time, deathTime(detail, actor));
  const observations = victim.track.flatMap(row => {
    const t = row[0];
    if (t >= end - 1e-6 || t < end - 0.55 || t < detail.window.t0 || row[4] == null || row[1] == null) return [];
    const a = live(victim, t), b = live(killer, t);
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) < 0.1) return [];
    const angle = yawError({ ...a, yaw: row[4] }, b);
    return angle == null ? [] : [{ time: t, degrees: Math.abs(angle) }];
  });
  const peak = observations.reduce<typeof observations[number] | null>((best, a) => !best || a.degrees > best.degrees ? a : best, null);
  const t = end - 0.5;
  const pose = t >= detail.window.t0 ? live(victim, t) : null;
  const team = detail.actors.filter(a => a !== victim && a.team === victim.team && (deathTime(detail, a) ?? Infinity) > t);
  const tracked = pose ? team.flatMap(a => {
    const mate = live(a, t);
    return mate ? [{ name: a.name, distance: Math.hypot(mate.x - pose.x, mate.y - pose.y, mate.z - pose.z), elevation: mate.z - pose.z }] : [];
  }).sort((a, b) => a.distance - b.distance) : [];
  const setup = detail.defensiveSetup;
  const setupDistance = pose && setup && victim.side === 'Defense' ? Math.hypot(pose.x - setup.x, pose.y - setup.y) : null;
  return { victim: victim.name, killer: killer.name, t, peak, nearest: tracked[0] ?? null,
    tracked: tracked.length, eligible: team.length, setupDistance, setup, roam: setupDistance != null && setup && setupDistance > setup.roamDistanceM };
}
