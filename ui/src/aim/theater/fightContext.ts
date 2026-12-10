import type { PlayableEngagement } from '../types';
import { deathTime, gapThreshold, sampleLivePose, yawError, type Pose } from './sample.ts';

export interface FightSample {
  /** Timestamp of the observed victim heading row. */
  time: number;
  /** Seconds before the replay anchor (positive = before). */
  secondsBeforeAnchor: number;
  /** Signed heading error: + = recorded heading right of the opponent. */
  signedDegrees: number;
  absDegrees: number;
  /** Victim foot height minus opponent foot height; + = victim higher. */
  height: number | null;
  /** 3D range between the two tracked positions at this row. */
  range: number | null;
  positionSources: [Pose['positionEvidence'], Pose['positionEvidence']];
  support: { name: string; distance: number; elevation: number; source: Pose['positionEvidence'] } | null;
  supportTracked: number;
  supportEligible: number;
  setupDistance: number | null;
  roam: boolean;
  peak: boolean;
}

export function fightContext(detail: PlayableEngagement) {
  const end = detail.window.killT;
  const e = detail.engagement;
  if (end == null || e.excluded || e.eventClass !== 'duel') return null;
  const player = detail.actors.find(a => a.role === 'player');
  const enemy = detail.actors.find(a => a.role === 'enemy');
  const victim = e.playerKilled && !e.playerDied ? enemy : e.playerDied && !e.playerKilled ? player : null;
  const killer = victim === enemy ? player : enemy;
  if (!victim || !killer || victim.team === killer.team) return null;
  const live = (actor: typeof victim, time: number) => sampleLivePose(actor.track, time, deathTime(detail, actor), gapThreshold(actor.track));

  // Only observed victim yaw rows inside the window, paired with a live opponent pose.
  const headingRows = victim.track.flatMap(row => {
    const t = row[0];
    if (t >= end - 1e-6 || t < detail.window.t0 || row[4] == null || row[1] == null) return [];
    const a = live(victim, t), b = live(killer, t);
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) < 0.1) return [];
    const angle = yawError({ ...a, yaw: row[4] }, b);
    return angle == null ? [] : [{ time: t, signedDegrees: angle, absDegrees: Math.abs(angle) }];
  });
  const peakRow = headingRows.reduce<typeof headingRows[number] | null>((best, a) => !best || a.absDegrees > best.absDegrees ? a : best, null);

  const nearestTo = (target: number) => headingRows.reduce<typeof headingRows[number] | null>((best, a) =>
    !best || Math.abs(a.time - target) < Math.abs(best.time - target) ? a : best, null);

  const wanted: (typeof headingRows[number] | null)[] = [
    peakRow,
    headingRows[0] ?? null,
    nearestTo(end - 0.5),
    nearestTo(detail.window.contactT ?? detail.window.t0),
  ];
  const chosen: typeof headingRows = [];
  for (const row of wanted) {
    if (!row || chosen.some((prev) => Math.abs(prev.time - row.time) < 0.05)) continue;
    chosen.push(row);
  }
  chosen.sort((a, b) => a.time - b.time);

  const setup = detail.defensiveSetup;
  const t = end - 0.5;
  const pose = t >= detail.window.t0 ? live(victim, t) : null;
  const team = detail.actors.filter(a => a !== victim && a.team === victim.team && (deathTime(detail, a) ?? Infinity) > t);
  const tracked = pose ? team.flatMap(a => {
    const mate = live(a, t);
    return mate ? [{ name: a.name, distance: Math.hypot(mate.x - pose.x, mate.y - pose.y, mate.z - pose.z), elevation: mate.z - pose.z }] : [];
  }).sort((a, b) => a.distance - b.distance) : [];

  const supportAt = (time: number, me: NonNullable<ReturnType<typeof live>>) => {
    const eligible = detail.actors.filter(a => a !== victim && a.team === victim.team && (deathTime(detail, a) ?? Infinity) > time);
    const observed = eligible.flatMap(a => {
      const mate = live(a, time);
      return mate ? [{ name: a.name, distance: Math.hypot(mate.x - me.x, mate.y - me.y, mate.z - me.z), elevation: mate.z - me.z, source: mate.positionEvidence }] : [];
    }).sort((a, b) => a.distance - b.distance);
    return { best: observed[0] ?? null, tracked: observed.length, eligible: eligible.length };
  };

  const samples: FightSample[] = chosen.flatMap(row => {
    const me = live(victim, row.time), them = live(killer, row.time);
    if (!me || !them) return [];
    const support = supportAt(row.time, me);
    const setupDistance = victim.side === 'Defense' && setup ? Math.hypot(me.x - setup.x, me.y - setup.y) : null;
    const range = Math.hypot(me.x - them.x, me.y - them.y, me.z - them.z);
    return [{
      time: row.time,
      secondsBeforeAnchor: end - row.time,
      signedDegrees: row.signedDegrees,
      absDegrees: row.absDegrees,
      height: me.z - them.z,
      range,
      positionSources: [me.positionEvidence, them.positionEvidence],
      support: support.best,
      supportTracked: support.tracked,
      supportEligible: support.eligible,
      setupDistance,
      roam: setupDistance != null && setup != null && setupDistance > setup.roamDistanceM,
      peak: Boolean(peakRow && Math.abs(peakRow.time - row.time) < 1e-9),
    }];
  });

  const peak = peakRow ? { time: peakRow.time, degrees: peakRow.absDegrees, signedDegrees: peakRow.signedDegrees } : null;
  const setupDistance = pose && setup && victim.side === 'Defense' ? Math.hypot(pose.x - setup.x, pose.y - setup.y) : null;
  return { victim: victim.name, killer: killer.name, t, peak, samples, nearest: tracked[0] ?? null,
    tracked: tracked.length, eligible: team.length, setupDistance, setup, roam: setupDistance != null && setup != null && setupDistance > setup.roamDistanceM };
}
