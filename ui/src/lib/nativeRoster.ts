import type { NativeFloor, NativeRound } from '../types';
import { healthAt, healthText, type HealthReading } from './health.ts';
import {
  deathTimes,
  isAlive,
  nativeLifeState,
  poseRendered,
  sampleAtHeld,
  sampleTrack,
  speedAt,
  teamColor,
  type NativeLife,
} from './nativeTracks.ts';
import { stanceAt, stanceText, timedStance, type StanceReading } from './stance.ts';

export interface NativeRosterMate {
  name: string;
  distance: number;
  floor: string | null;
  sameFloor: boolean;
}

export interface NativeRosterRow {
  name: string;
  index: number;
  team: number | null;
  side: string | null;
  operator: string | null;
  color: string;
  floor: string | null;
  floorHeld: boolean;
  poseLabel: string;
  stateLabel: string;
  stateClass: string;
  alive: boolean;
  life: NativeLife;
  health: HealthReading | null;
  stance: StanceReading | null;
  rendered: boolean;
  headingAgeS: number | null;
  headingKnown: boolean;
  speed: number | null;
  mate: NativeRosterMate | null;
  offFloor: boolean;
  label: string;
}

export function nativeRosterRowLabel(row: Omit<NativeRosterRow, 'label'>): string {
  return `${row.name}, ${row.operator ?? 'unknown operator'}, ${row.side ?? 'side unknown'}, `
    + `${row.floor ?? 'floor unknown'}${row.floorHeld ? ', held floor' : ''}, ${row.poseLabel}, `
    + `${row.headingKnown
      ? (row.headingAgeS === null || row.headingAgeS <= 0.05 ? 'yaw at pose' : `yaw ${row.headingAgeS.toFixed(1)} seconds old`)
      : 'yaw unavailable'}, ${stanceText(row.stance)}, ${row.stateLabel}, ${healthText(row.health)}`
    + `${row.offFloor ? ', other floor' : ''}, `
    + `${row.speed === null ? 'speed unavailable' : `speed ${row.speed.toFixed(1)} metres per second`}, `
    + `${row.mate
      ? `nearest teammate ${row.mate.name} ${row.mate.distance.toFixed(1)} metres away`
        + `${row.mate.sameFloor ? '' : ` on ${row.mate.floor ?? 'another floor'}`}`
      : 'no living teammate'}`;
}

/** Live map facts for every player in the decoded round, merged into the rail roster. */
export function buildNativeRosterRows({
  round, time, floors, effectiveFloor,
}: {
  round: NativeRound;
  time: number;
  floors: readonly NativeFloor[];
  effectiveFloor: string | null;
}): NativeRosterRow[] {
  const floorList = floors as NativeFloor[];
  const deaths = deathTimes(round);
  const tracks = Object.fromEntries(
    Object.entries(round.tracks ?? {}).map(([name, track]) => [name, sampleTrack(track)]),
  );
  return round.players.map((player, index) => {
    const point = sampleAtHeld(tracks[player.name], time, floorList);
    const alive = isAlive(player.name, time, deaths);
    const life = nativeLifeState(round, player.name, time);
    let poseLabel = 'No pose';
    if (point) {
      if (point.positionSource === 'held') {
        poseLabel = `Held ${Math.max(0, time - point.t).toFixed(1)} s`;
      } else if (point.positionSource === 'interpolated') {
        poseLabel = 'Interpolated';
      } else {
        poseLabel = 'Resampled pose';
      }
    }
    const stateLabel = life.state === 'eliminated' ? 'Eliminated'
      : life.state === 'reported' ? 'Reported eliminated'
        : life.state === 'downed' ? 'Downed (inferred)'
          : life.revivedAt != null ? 'Revived (inferred)' : 'Live';
    const stateClass = life.state === 'eliminated' ? ' is-dead'
      : life.state === 'reported' ? ' is-reported'
        : life.state === 'downed' ? ' is-downed'
          : life.revivedAt != null ? ' is-revived' : '';
    let mate: NativeRosterMate | null = null;
    if (alive && point) {
      for (const other of round.players) {
        if (other.name === player.name || other.team !== player.team) continue;
        if (!isAlive(other.name, time, deaths)) continue;
        const matePoint = sampleAtHeld(tracks[other.name], time, floorList);
        if (!matePoint) continue;
        const distance = Math.hypot(point.x - matePoint.x, point.y - matePoint.y);
        if (!mate || distance < mate.distance) {
          mate = { name: other.name, distance, floor: matePoint.floor, sameFloor: matePoint.floor === point.floor };
        }
      }
    }
    const row = {
      name: player.name,
      index: index + 1,
      team: player.team ?? null,
      side: player.side ?? null,
      operator: player.operator ?? null,
      color: teamColor(player.team ?? null),
      floor: point?.floor ?? null,
      floorHeld: Boolean(point?.held),
      poseLabel,
      stateLabel,
      stateClass,
      alive,
      life,
      health: healthAt(round.health?.[player.name], time, life.state === 'eliminated' ? time : null),
      stance: stanceAt(timedStance(round.stance?.[player.name]), time,
        life.state === 'eliminated' ? time : null),
      rendered: poseRendered(point, alive, effectiveFloor),
      headingAgeS: point?.headingAgeS ?? null,
      headingKnown: point?.heading !== null && point?.heading !== undefined,
      speed: alive ? speedAt(tracks[player.name], time, round.shellSwitches?.[player.name]) : null,
      mate,
      offFloor: Boolean(point && point.floor !== effectiveFloor),
    };
    return { ...row, label: nativeRosterRowLabel(row) };
  });
}
