// Enemy 2D reel: the whole round on the native 2D map, following one enemy.
//
// "Enemy" is relative to the recording player (the app's user): on attack the
// reel follows a defender, on defense an attacker. The followed player is the
// enemy who stays alive longest, so the camera floor stays on the enemy side
// for as much of the round as the replay can show. See docs/ROUND_RECAP.md.
import type { NativeFloor, NativePayload, NativePlayer, NativeRound, NativeSample } from '../types.ts';
import { deathTimes, floorForZ, roundDuration } from './nativeTracks.ts';
import { recorderTeam } from './teamLabels.ts';
import { REEL_MAX_SECONDS } from '../roundRecap/reelPlan.ts';

/** Six seconds of round per second of video: a 3–4 minute round is about 30–40 s. */
export const ENEMY_REEL_SPEED = 6;

export type EnemyReelPlan =
  | {
    ok: true;
    /** Enemy team index and side ("Attack" / "Defense"), when decoded. */
    team: number;
    side: string | null;
    yourSide: string | null;
    followed: NativePlayer;
    /** Elapsed round time of the followed enemy's elimination, or null if alive at the end. */
    followedDeath: number | null;
    /** Enemies alive at the start, in follow priority. */
    enemies: NativePlayer[];
    /** Elapsed round seconds covered, from prep start. */
    start: number;
    end: number;
    speed: number;
    videoSeconds: number;
  }
  | { ok: false; reason: string };

export function planEnemyReel(round: NativeRound, payload: NativePayload, speed = ENEMY_REEL_SPEED): EnemyReelPlan {
  const recorder = payload.match?.recordingPlayer;
  const yours = recorderTeam(payload) ?? round.players.find(player => player.name === recorder)?.team ?? null;
  if (yours === null) return { ok: false, reason: 'The replay does not say which team recorded it, so the enemy team is unknown.' };
  const deaths = deathTimes(round);
  const samples = (player: NativePlayer) => round.tracks?.[player.name]?.length ?? 0;
  const enemies = round.players
    .filter(player => (player.team === 0 || player.team === 1) && player.team !== yours && samples(player) > 0)
    .sort((a, b) => (deaths.get(b.name) ?? Infinity) - (deaths.get(a.name) ?? Infinity)
      || samples(b) - samples(a) || a.name.localeCompare(b.name));
  const followed = enemies[0];
  if (!followed || followed.team === null) return { ok: false, reason: 'No enemy player has decoded positions in this round.' };
  const end = roundDuration(round);
  if (!(end > 0)) return { ok: false, reason: 'The round length is unknown.' };
  const rate = Math.max(speed, Math.ceil(end / REEL_MAX_SECONDS));
  const sideOf = (team: number) => round.players.find(player => player.team === team && player.side)?.side
    ?? round.sides?.[String(team)] ?? null;
  return {
    ok: true,
    team: followed.team,
    side: sideOf(followed.team),
    yourSide: sideOf(yours),
    followed,
    followedDeath: deaths.get(followed.name) ?? null,
    enemies,
    start: 0,
    end,
    speed: rate,
    videoSeconds: end / rate,
  };
}

/** Elapsed round time shown on a video frame. */
export function enemyReelTime(plan: Extract<EnemyReelPlan, { ok: true }>, videoMs: number): number {
  return Math.min(plan.end, plan.start + (videoMs / 1000) * plan.speed);
}

/**
 * Floor of a team's activity over the round, for when the followed player has
 * no position (attackers are not tracked during prep, but their drones are).
 * Each 1 s bin counts the team's position samples and its likely-drone samples
 * per floor, a drone sample counting three times (drone placement is what prep
 * shows). An empty bin keeps the previous floor, and the floor changes only
 * after `hold` seconds agree: at 6× the default 12 s is 2 s of video, so the
 * view cannot flicker.
 */
export function teamFloorTimeline({ team, players, tracks, drones, floors, duration, hold = 12 }: {
  team: number;
  players: NativePlayer[];
  tracks: Record<string, NativeSample[]>;
  drones: { owner: string; track: NativeSample[] }[];
  floors: NativeFloor[];
  duration: number;
  hold?: number;
}): (t: number) => string | null {
  const members = new Set(players.filter(player => player.team === team).map(player => player.name));
  const bins = Math.max(1, Math.ceil(duration) + 1);
  const counts = Array.from({ length: bins }, () => new Map<string, number>());
  const add = (sample: NativeSample, weight: number) => {
    const bin = Math.floor(sample[0]);
    const floor = bin >= 0 && bin < bins ? floorForZ(sample[3], floors) : null;
    if (floor) counts[bin].set(floor, (counts[bin].get(floor) ?? 0) + weight);
  };
  for (const name of members) for (const sample of tracks[name] ?? []) add(sample, 1);
  for (const drone of drones) if (members.has(drone.owner)) for (const sample of drone.track) add(sample, 3);
  const order = floors.map(floor => floor.name);
  const raw = counts.map(bin => {
    let best: string | null = null;
    for (const [floor, count] of bin) {
      const top = best === null ? -1 : bin.get(best)!;
      if (count > top || (count === top && order.indexOf(floor) < order.indexOf(best!))) best = floor;
    }
    return best;
  });
  const smooth: (string | null)[] = new Array(bins).fill(null);
  let current: string | null = null;
  for (let i = 0; i < bins; i++) {
    const next = raw[i];
    if (next !== null && next !== current) {
      // The first floor is taken at once; later ones must hold.
      let run = 0;
      while (i + run < bins && (raw[i + run] === next || raw[i + run] === null) && run < hold) run++;
      if (current === null || run >= hold) current = next;
    }
    smooth[i] = current;
  }
  return (t: number) => Number.isFinite(t) ? smooth[Math.min(bins - 1, Math.max(0, Math.floor(t)))] : null;
}
