import { DEFUSE_SECONDS, fmtSeconds, MAX_GAP_SECONDS, PREP_SECONDS, ROUND_SECONDS, eventHeading, recapHeading, roundDuration, sampleAt, sampleTrack } from '../lib/nativeTracks.ts';
import type { DecodeEvent, DecodeRound, NativeFloor, NativePlayer, NativeRound, NativeSample } from '../types';
import { healthAt, healthLife, type HealthTrack } from '../lib/health.ts';
import { stanceAt, timedStance, type StanceReading, type StanceTransition } from '../lib/stance.ts';
import { inferRappelAt, type RappelContext, type RappelReading } from './rappel.ts';

export type Position = [number, number, number];
export type Team = 0 | 1 | null;
type Result = 'kill' | 'death';

export interface RecapPlayer { name: string; team: Team; side: string | null; operator?: string; track: NativeSample[]; health?: HealthTrack;
  /** Candidate timed transitions, clipped to the round. */
  possibleProne?: [number, number][];
  stance?: StanceTransition[] }
export interface RecapEvent {
  id: string;
  /** Stable decoded `event_index` when the feed published one. */
  sourceIndex: number | null;
  kind: string;
  result: Result | null;
  actor: string | null;
  target: string | null;
  actorTeam: Team;
  targetTeam: Team;
  time: number | null;
  clock: string | null;
  actorPosition: Position | null;
  targetPosition: Position | null;
  order: number;
}

export interface RecapRound {
  /** Native timing and pose format for action and preparation evidence. */
  prepSeconds?: number;
  trackRate?: NativeRound['trackRate'];
  prepPoses?: NativeRound['prepPoses'];
  ammo?: NativeRound['ammo'];
  gadgets?: NativeRound['gadgets'];
  gadgetCandidates?: NativeRound['gadgetCandidates'];
  /** Breach-object lifecycles from `breach-objects/1`, when the cache carries them. */
  breachObjects?: NonNullable<NativeRound['breachObjects']>['objects'];
  shotPositions?: NativeRound['shotPositions'];
  /** Available only on a revision-matched encounter. */
  effectKey?: string;
  duration: number;
  plantTime: number | null;
  plantPoint?: Position;
  likelyPlanter?: string;
  players: RecapPlayer[];
  events: RecapEvent[];
  eliminations: RecapEvent[];
  deaths: Map<string, number>;
}

interface Entry {
  kind: string;
  result: Result | null;
  actor: string | null;
  target: string | null;
  time: number | null;
  clock: string | null;
  index: number | null;
  actorPosition: Position | null;
  targetPosition: Position | null;
  order: number;
  timingRejected?: boolean;
}

const clean = (value: string | null | undefined) => typeof value === 'string' ? value.trim() || null : null;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const team = (value: unknown): Team => value === 0 || value === 1 ? value : null;
const resultOf = (kind: string): Result | null => kind.toLowerCase() === 'kill' ? 'kill' : kind.toLowerCase() === 'death' ? 'death' : null;
const isPlant = (kind: string) => /^(?:defuserplantcomplete|plant)$/i.test(kind);
const timeIn = (value: unknown, end: number): number | null => finite(value) && value >= 0 && value <= end ? value : null;
const indexOf = (value: unknown): number | null => finite(value) && Number.isSafeInteger(value) && value >= 0 ? value : null;
const validPosition = (value: unknown): Position | null => Array.isArray(value) && value.length === 3 && value.every(finite) ? value as Position : null;
const byOrder = (a: Entry, b: Entry) => a.order - b.order;

export function buildRecapRound(decoded: DecodeRound, native: NativeRound | null): RecapRound {
  const players = new Map<string, RecapPlayer>();
  const addPlayer = (name: string | null, data?: { team: Team; side: string | null; operator?: string }) => {
    if (!name) return;
    const previous = players.get(name);
    const health = native?.health?.[name];
    const stance = timedStance(native?.stance?.[name]);
    players.set(name, { name, team: data?.team ?? previous?.team ?? null,
      possibleProne: native?.possibleProne?.[name],
      side: data?.side ?? previous?.side ?? null, track: sampleTrack(native?.tracks?.[name]),
      ...(data?.operator ? { operator: data.operator } : {}), ...(health ? { health } : {}),
      ...(stance.length ? { stance: [...stance] } : {}) });
  };
  for (const player of decoded.players ?? []) {
    if (typeof player === 'string') addPlayer(clean(player));
    else if (player) addPlayer(clean(player.name), { team: team(player.teamIndex), side: clean(player.side) });
  }
  for (const player of native?.players ?? []) {
    const name = clean(player.name);
    addPlayer(name, { team: team(player.team), side: clean(player.side), operator: clean(player.operator) ?? undefined });
  }
  for (const name of Object.keys(native?.tracks ?? {})) if (!players.has(name)) addPlayer(name);
  const duration = native ? roundDuration(native) : ROUND_SECONDS + DEFUSE_SECONDS;
  const nativeEvents = native?.events ?? [];
  const decodedEvents = decoded.events ?? [];
  const plant = nativeEvents.find(e => e.type === 'plant' && e.timestampSource !== 'unknown' && timeIn(e.t, duration) !== null);
  const decodedPlant = decodedEvents.find(e => isPlant(e.kind ?? ''));
  const plantTime = plant ? plant.t : finite(decodedPlant?.seconds) && decodedPlant.seconds > DEFUSE_SECONDS && decodedPlant.seconds <= ROUND_SECONDS - PREP_SECONDS
    ? timeIn(ROUND_SECONDS - decodedPlant.seconds, duration) : null;

  const decodedEntries: Entry[] = [];
  let postPlant = false;
  let action = false;
  for (const event of decodedEvents) {
    const kind = clean(event.kind) ?? 'Unknown event';
    const result = resultOf(kind);
    const isPlantEvent = isPlant(kind);
    const time: number | null = isPlantEvent ? plantTime : decodedTime(event, kind, postPlant, action, plantTime, duration);
    postPlant ||= isPlantEvent;
    action ||= Boolean(result || isPlantEvent || (time !== null && time >= PREP_SECONDS));
    const index = indexOf(event.event_index);
    decodedEntries.push({ kind, result, ...participants(result, event.actor, event.target), time, clock: clean(event.clock),
      index, order: index ?? decodedEntries.length, actorPosition: null, targetPosition: null });
  }
  const nativeEntries: Entry[] = nativeEvents.map((event, offset) => {
    const kind = clean(event.label) ?? clean(event.type) ?? 'Unknown event';
    const result = resultOf(event.type);
    const index = indexOf(event.feedIndex);
    const ids = participants(result, event.killer, event.victim, true);
    const afterUnresolvedPlant = plantTime === null && (event.phase === 'postplant' ||
      (index !== null && (decodedPlant?.event_index ?? Infinity) < index));
    const timingRejected = event.timestampSource === 'unknown' || event.packetBracketed === false ||
      (afterUnresolvedPlant && event.timestampSource !== 'packet');
    const time = timingRejected ? null : timeIn(event.t, duration);
    const spatial = result && time !== null;
    const position = (name: string | null, tuple: unknown): Position | null => {
      if (!spatial || !name) return null;
      // An explicit null is the extractor withholding event-level evidence;
      // do not replace it with a looser estimate from the 5 Hz round track.
      if (tuple !== undefined) return validPosition(tuple);
      const p = sampleAt(players.get(name)?.track, time, []);
      return p ? [p.x, p.y, p.z] : null;
    };
    return { kind, result, ...ids, index, time, timingRejected, clock: clean(event.clock), order: index ?? decodedEntries.length + offset,
      actorPosition: position(ids.actor, event.killerPos), targetPosition: position(ids.target, event.victimPos) };
  });

  const joined = [...decodedEntries];
  const used = new Set<number>();
  for (const source of nativeEntries) {
    const match = decodedEntries.flatMap((candidate, i) => {
      if (used.has(i) || !compatible(source, candidate)) return [];
      if (source.index !== null && candidate.index !== null) return source.index === candidate.index ? [i] : [];
      if (source.time !== null && candidate.time !== null) return Math.abs(source.time - candidate.time) <= 1 ? [i] : [];
      return source.clock && candidate.clock && clockKey(source.clock) === clockKey(candidate.clock) ? [i] : [];
    });
    if (match.length === 1) {
      const i = match[0];
      used.add(i);
      const feed = joined[i];
      joined[i] = { ...source, kind: feed.kind, actor: source.actor ?? feed.actor, target: source.target ?? feed.target,
        index: source.index ?? feed.index, order: feed.order, clock: source.clock ?? feed.clock,
        time: source.timingRejected ? null : source.time ?? feed.time };
    } else joined.push(source);
  }

  // Siege rounds have one elimination per named victim. A credited kill is
  // preferred over its standalone death; unknown victims need a shared index
  // before we can tell whether two unidentified records are the same event.
  const groups = new Map<string, Entry[]>();
  joined.sort(byOrder).forEach((entry, i) => {
    const key = entry.result && entry.target ? `victim:${entry.target}` : entry.index !== null
      ? `index:${entry.index}:${entry.result ? 'result' : canonicalKind(entry.kind)}:${entry.actor ?? ''}:${entry.target ?? ''}` : `record:${i}`;
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  });
  const events: RecapEvent[] = [];
  const deaths = new Map<string, number>();
  for (const [id, list] of groups) {
    const event = list.find(e => e.result === 'kill' && e.actor) ?? list.find(e => e.result === 'kill') ?? list[0];
    const compatibleTime = (e: Entry) => !event.actor || !e.actor || event.actor === e.actor;
    const timed = list.some(e => e.timingRejected && compatibleTime(e))
      ? list.find(e => e.timingRejected === false && e.time !== null && compatibleTime(e))
      : event.time !== null ? event : list.find(e => e.time !== null && compatibleTime(e));
    const time = timed?.time ?? null;
    const sameMoment = (e: Entry) => time !== null && e.time !== null && Math.abs(e.time - time) < 0.001;
    const actualTarget = list.find(e => e === event && e.targetPosition) ?? list.find(e => e.targetPosition && sameMoment(e) && (!event.actor || !e.actor || e.actor === event.actor));
    const actorPosition = event.actorPosition ?? list.find(e => e.actor === event.actor && sameMoment(e) && e.actorPosition)?.actorPosition ?? null;
    if (event.result) {
      if (event.actor && !players.has(event.actor)) addPlayer(event.actor);
      if (event.target && !players.has(event.target)) addPlayer(event.target);
    }
    if (event.result && event.target && time !== null) deaths.set(event.target, time);
    events.push({ id, sourceIndex: event.index ?? timed?.index ?? null,
      kind: event.kind, result: event.result, actor: event.actor, target: event.target,
      actorTeam: players.get(event.actor ?? '')?.team ?? null, targetTeam: players.get(event.target ?? '')?.team ?? null,
      time, clock: timed?.clock ?? event.clock, actorPosition, targetPosition: actualTarget?.targetPosition ?? null,
      order: Math.min(...list.map(e => e.order)) });
  }
  events.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || a.order - b.order);
  const location = native?.plantedDefuser;
  let plantPoint: Position | undefined;
  let likelyPlanter: string | undefined;
  if (plant?.timestampSource === 'clock_reset' && plantTime !== null && location?.source === 'plant_snapshot'
    && location.observedAt >= 0 && location.observedAt < plantTime) {
    const { x, y, z, observedAt } = location;
    plantPoint = validPosition([x,y,z]) ?? undefined;
    // Feedback can name a dead defender. Require one living attacker with a
    // continuous track at the objective through the final seconds instead.
    const matches = [...players.values()].filter(p => {
      if (p.side !== 'Attack' || (deaths.get(p.name) ?? Infinity) <= plantTime) return false;
      const start = Math.max(observedAt, plantTime - 6);
      if (plantTime - start < 3) return false;
      let previous = start;
      for (const [t,px,py,pz,,state] of p.track) {
        if (t < start) continue;
        if (t > plantTime) break;
        if (state === 'held' || t - previous > .35 || Math.hypot(px-x,py-y,pz-z) > .25) return false;
        previous = t;
      }
      return plantTime - previous <= .35;
    });
    if (plantPoint && matches.length === 1) likelyPlanter = matches[0].name;
  }
  return { duration, plantTime, plantPoint, likelyPlanter, players: [...players.values()], events, eliminations: events.filter(e => e.result !== null), deaths,
    ...(native?.gadgets ? { gadgets: native.gadgets } : {}),
    ...(native?.gadgetCandidates?.length ? { gadgetCandidates: native.gadgetCandidates } : {}),
    ...(native?.shotPositions ? { shotPositions: native.shotPositions } : {}),
    ...(native?.breachObjects?.schema === 'breach-objects/1' && Array.isArray(native.breachObjects.objects)
      ? { breachObjects: native.breachObjects.objects } : {}),
    prepSeconds: native?.prepSeconds, trackRate: native?.trackRate,
    ...(native?.ammo ? { ammo: native.ammo,
      prepPoses: native.trackRate === 'full' ? Object.fromEntries([...players.values()].map(p =>
        [p.name, p.track.filter(row => row[0] < PREP_SECONDS && (row as unknown[])[6] === true && row[4] != null)]))
        : native.prepPoses } : {}) };
}

export interface RoundEnding {
  /** Elapsed seconds of the ending, or the replay's last frame when no verified time exists. */
  time: number;
  /** `wipe-untimed`: every player of a side has a feed elimination but the last one has no verified time. */
  basis: 'wipe' | 'wipe-untimed' | 'defuse' | 'unknown';
  /**
   * True when `time` comes from the feed's countdown clock rather than a packet
   * bracket (defuse). It is a derived estimate, not a measured elapsed time.
   */
  estimated?: boolean;
  label: string;
}

const SIDE_NAME: Record<string, string> = { Attack: 'attackers', Defense: 'defenders' };

/**
 * How the round ended, from decoded kills and defuse events only. A side counts
 * as eliminated when every roster player on it has a feed elimination; an
 * attacker wipe after a plant does not end the round. When the last elimination
 * has no verified time the marker stays at the replay's last frame and says so.
 * A defuse time is derived from the feed's countdown clock and is labelled as
 * an estimate. If any player's side is unknown no wipe is claimed (the missing
 * player could be the one still alive). Anything else says the reason is not
 * decoded.
 */
export function roundEnding(model: RecapRound, winner?: number | null): RoundEnding {
  const defuse = model.events.find(e => /^defuserdisablecomplete$/i.test(e.kind) && e.time !== null);
  if (defuse?.time != null) {
    return { time: defuse.time, basis: 'defuse', estimated: true,
      label: `Round over — defuser disabled at about ${fmtSeconds(defuse.time)} elapsed (estimated from the feed clock)` };
  }
  if (model.players.some(p => p.side !== 'Attack' && p.side !== 'Defense')) {
    return { time: model.duration, basis: 'unknown',
      label: `Replay data ends at ${fmtSeconds(model.duration)} elapsed — the end reason is not established: at least one player's side is unknown` };
  }
  const eliminated = new Set(model.eliminations.flatMap(e => e.target ? [e.target] : []));
  const wipes = (['Defense', 'Attack'] as const).flatMap(side => {
    const roster = model.players.filter(p => p.side === side);
    if (!roster.length || !roster.every(p => eliminated.has(p.name))) return [];
    const times = roster.map(p => model.deaths.get(p.name));
    const timed = times.every(t => t !== undefined);
    const time = timed ? Math.max(...(times as number[])) : null;
    // A plant with no usable time still means an attacker wipe may not end the round.
    const planted = model.plantTime !== null || model.events.some(e => isPlant(e.kind));
    if (side === 'Attack' && planted && (model.plantTime === null || time === null || time > model.plantTime)) return [];
    return [{ side, time }];
  }).sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  if (wipes.length) {
    const { side, time } = wipes[0];
    return time !== null
      ? { time, basis: 'wipe', label: `Round over — ${SIDE_NAME[side]} eliminated at ${fmtSeconds(time)} elapsed` }
      : { time: model.duration, basis: 'wipe-untimed',
        label: `Round over — ${SIDE_NAME[side]} eliminated; the last elimination has no verified time. Replay data ends at ${fmtSeconds(model.duration)} elapsed` };
  }
  const known = winner === 0 || winner === 1;
  return { time: model.duration, basis: 'unknown',
    label: `Replay data ends at ${fmtSeconds(model.duration)} elapsed — ${known ? 'the end reason is not decoded' : 'the end reason and winner are not decoded'}` };
}

export function recapHealth(model: RecapRound, name: string, at: number | null) {
  return healthAt(model.players.find(player => player.name === name)?.health, at, model.deaths.get(name));
}

export type RecapLifeState = 'live' | 'downed' | 'revived' | 'eliminated' | 'unknown';

export interface RecapLife {
  state: RecapLifeState;
  /** Short status for the roster, without the separate position-gap note. */
  label: string;
  /** First above-0 HP reading after the last 0 HP run, when revived since. */
  revivedAt: number | null;
  /** First HP-0 reading of the current downed run. */
  downedSince: number | null;
  /** Trusted feed elimination time, or null. */
  deathT: number | null;
}

/**
 * Feed eliminations stay authoritative. Between them, a 0 HP reading is an
 * inferred DBNO and a later above-0 reading an inferred revive, because the
 * replay decodes neither event. No reviver is ever named.
 */
export function recapLife(model: RecapRound, name: string, time: number | null): RecapLife {
  const deathT = model.deaths.get(name) ?? null;
  if (time === null || !Number.isFinite(time)) {
    return { state: 'unknown', label: 'Status unknown', revivedAt: null, downedSince: null, deathT };
  }
  if (deathT !== null && time >= deathT) {
    return { state: 'eliminated', label: 'Eliminated', revivedAt: null, downedSince: null, deathT };
  }
  const health = healthLife(model.players.find(player => player.name === name)?.health, time);
  if (health.downed) {
    return { state: 'downed', label: 'Downed (inferred)', revivedAt: null, downedSince: health.downedSince, deathT };
  }
  if (health.revivedAt !== null) {
    return { state: 'revived', label: `Revived (inferred) at ${fmtSeconds(health.revivedAt)}`,
      revivedAt: health.revivedAt, downedSince: null, deathT };
  }
  return { state: 'live', label: 'Live', revivedAt: null, downedSince: null, deathT };
}

function participants(result: Result | null, a?: string | null, b?: string | null, native = false) {
  const actor = clean(a);
  const target = clean(b);
  if (result !== 'death') return { actor, target };
  return { actor: null, target: native ? target ?? actor : actor ?? target };
}

function canonicalKind(kind: string): string {
  const key = kind.toLowerCase();
  if (isPlant(kind)) return 'plant';
  return key.includes('locate') ? 'locate' : key;
}

function compatible(a: Entry, b: Entry) {
  return canonicalKind(a.kind) === canonicalKind(b.kind) && a.result === b.result
    && (!a.actor || !b.actor || a.actor === b.actor) && (!a.target || !b.target || a.target === b.target);
}

function clockKey(clock: string) {
  const match = /^(\d+):(\d\d)$/.exec(clock);
  return match ? `${Number(match[1])}:${match[2]}` : clock;
}

function decodedTime(event: DecodeEvent, kind: string, postPlant: boolean, action: boolean, plantTime: number | null, duration: number): number | null {
  const seconds = event.seconds;
  if (!finite(seconds) || seconds < 0) return null;
  if (postPlant) return plantTime !== null && seconds <= DEFUSE_SECONDS ? timeIn(plantTime + DEFUSE_SECONDS - seconds, duration) : null;
  if (/locate/i.test(kind) && !action && seconds <= PREP_SECONDS) return timeIn(PREP_SECONDS - seconds, duration);
  // Short countdowns in pre-action feedback can belong to either prep or action.
  if (!resultOf(kind) && !action && seconds <= PREP_SECONDS) return null;
  return seconds <= ROUND_SECONDS - PREP_SECONDS ? timeIn(ROUND_SECONDS - seconds, duration) : null;
}

export interface RecapPose { player: RecapPlayer; point: Position; result?: 'killer' | 'victim';
  /**
   * Recorded yaw at this time: fresh at its 5 Hz sample, turned between two
   * samples, or the nearest recorded yaw held within the track gap rule. The
   * stage does not flag which. Requiring a fresh yaw on every frame made bodies
   * snap between the heading and east several times a second between samples.
   */
  heading: number | null;
  /** Candidate stance at this time; null stays unknown. */
  stance: StanceReading | null;
  /** Last observed pose held inside a track gap; never interpolated or bridged. */
  ghost: boolean;
  /** Seconds since the last observed sample for a ghost, else null. */
  lastSeenAge: number | null;
  /** Inferred life state at this time, from trusted deaths and the health track. */
  life: RecapLifeState;
  /** Inferred rappel pose from recorded motion; never a decoded pose. */
  rappel: RappelReading | null }

function lastObserved(track: NativeSample[], time: number): NativeSample | null {
  let lo = 0, hi = track.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (track[mid][0] <= time + 1e-9) lo = mid + 1; else hi = mid;
  }
  return track[lo - 1] ?? null;
}

/** True when `time` sits inside a real gap or after the track's final sample. */
function inTrackGap(track: NativeSample[], time: number): boolean {
  let lo = 0, hi = track.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (track[mid][0] < time) lo = mid + 1; else hi = mid;
  }
  const left = track[lo - 1];
  const right = track[lo];
  if (!left) return false;
  if (!right) return true;
  return right[0] - left[0] > MAX_GAP_SECONDS && time > left[0] + 1e-9;
}

export function recapPoses(
  round: RecapRound, time: number | null, event: RecapEvent | null, rappel?: RappelContext,
): RecapPose[] {
  if (time === null) return [];
  const atEvent = event?.time != null && Math.abs(event.time - time) < 0.001 && event.result;
  return round.players.flatMap((player): RecapPose[] => {
    const actor = event?.result && player.name === event.actor;
    const victim = event?.result && player.name === event.target;
    const death = round.deaths.get(player.name);
    const life = recapLife(round, player.name, time);
    const stance = stanceAt(player.stance, time, death ?? null);
    const reading = rappel ? inferRappelAt(player.track, time, rappel, player.side) : null;
    const marker = atEvent ? victim ? event.targetPosition : actor ? event.actorPosition : null : null;
    if (marker) {
      // The event verifies the position; the facing still comes from the track, under the same gap rule.
      return [{ player, point: marker, result: victim ? 'victim' : 'killer',
        heading: eventHeading(player.track, time, Boolean(victim)), stance,
        ghost: false, lastSeenAge: null, life: life.state, rappel: reading }];
    }
    if (atEvent && (actor || victim)) return []; // Don't substitute a pose the event did not verify.
    if (death !== undefined && time >= death) return [];
    const pose = sampleAt(player.track, time, []);
    if (pose) {
      return [{ player, point: [pose.x, pose.y, pose.z], heading: recapHeading(player.track, time), stance,
        ghost: Boolean(pose.held), lastSeenAge: pose.held ? Math.max(0, time - pose.t) : null, life: life.state, rappel: reading }];
    }
    // Never silently drop a living player whose 5 Hz track has a real gap: hold
    // the last observed pose as a ghost. The position is evidence of that
    // earlier instant, not an estimate of the current one, and is never bridged.
    if (!inTrackGap(player.track, time)) return [];
    const last = lastObserved(player.track, time);
    if (!last) return [];
    return [{ player, point: [last[1], last[2], last[3]], heading: null,
      stance: stanceAt(player.stance, last[0], death ?? null),
      ghost: true, lastSeenAge: Math.max(0, time - last[0]), life: life.state, rappel: reading }];
  });
}

export function recapTeamScore(score: DecodeRound['score'], recorder: string | null, players: Pick<NativePlayer, 'name' | 'team'>[]) {
  const own = Array.isArray(score) ? score[0] : score?.own;
  const opponent = Array.isArray(score) ? score[1] : score?.enemy;
  const value = (n: unknown) => finite(n) && n >= 0 ? n : null;
  const recorderTeam = team(players.find(p => p.name === recorder)?.team);
  const pair = [value(own), value(opponent)] as const;
  return { teams: recorderTeam === 0 ? pair : recorderTeam === 1 ? [pair[1], pair[0]] as const : [null, null] as const,
    recorderRelative: recorderTeam === null && pair.some(n => n !== null) ? pair : null };
}

export function recapFloor(point: Position, floors: NativeFloor[]) {
  return floors.find(floor => point[2] >= floor.zMin && point[2] <= floor.zMax)?.name ?? null;
}

/**
 * Player-name labels stay readable for every tracked pose in the interactive
 * stage, including when the camera has tightened onto an event (the old view
 * faded bystanders until their names disappeared). The scripted highlight reel
 * still labels only its featured/chapter players, and never labels the player
 * whose first-person camera is in use.
 */
export function recapLabelPolicy({ cinematic, povSelf, heroOrChapter }: {
  cinematic: boolean; povSelf: boolean; heroOrChapter: boolean;
}): { visible: boolean; opacity: number } {
  if (cinematic) return { visible: !povSelf && heroOrChapter, opacity: 1 };
  return { visible: true, opacity: 1 };
}

export interface Chapter { event: RecapEvent; offset: number; duration: number; lead: number; start: number | null }

export function recapChapters(events: RecapEvent[]): Chapter[] {
  const timed = events.filter(e => e.time !== null).sort((a, b) => a.time! - b.time! || a.order - b.order);
  const untimed = events.filter(e => e.time === null).sort((a, b) => a.order - b.order);
  let offset = 0;
  return [...timed, ...untimed].map((event, i) => {
    const time = event.time;
    // No replay time overlaps between chapters, even for very close kills.
    const previous = timed[i - 1]?.time ?? 0;
    const start = time === null ? null : Math.max(previous, time - 1.65);
    const lead = start === null ? 0 : time! - start;
    const duration = lead + (time === null ? 2.15 : 1.7);
    const chapter = { event, offset, duration, lead, start };
    offset += duration;
    return chapter;
  });
}

/** Seconds over which the first focused highlight eases in from the wide view. */

export interface HighlightBridge {
  /** Round elapsed the bridge starts at (the exact cue or seek). */
  from: number;
  /** Round elapsed the bridge reaches the next chapter's lead-in start. */
  until: number;
}

export interface HighlightPlan {
  /** Reel offset where chapter playback begins. */
  offset: number;
  /** Normal-speed run from the playhead to the next highlight, or null. */
  bridge: HighlightBridge | null;
  /** Monotonic highlight seconds spent bridging before chapter playback. */
  bridgeDuration: number;
  /** Total monotonic highlight seconds from the cue to the end of the reel. */
  duration: number;
}

const directPlan = (offset: number, reelDuration: number): HighlightPlan =>
  ({ offset, bridge: null, bridgeDuration: 0, duration: Math.max(0, reelDuration - offset) });

/**
 * How Play highlights should continue from the selected moment. An exact
 * selected chapter keeps its own lead-in. A playhead inside a lead-in keeps its
 * elapsed time. A playhead in a gap between highlights runs a normal-speed
 * bridge from the exact elapsed time to the next highlight's lead-in start, so
 * the cue keeps its place and framing instead of skipping forward. A playhead
 * with no selection starts at the top; one past the last restarts there.
 */
export function recapHighlightPlan(
  chapters: Chapter[], time: number | null, event: RecapEvent | null, bridgeOpening = true,
): HighlightPlan | null {
  const last = chapters.at(-1);
  if (!last) return null;
  const reelDuration = last.offset + last.duration;
  if (event) {
    const exact = chapters.findIndex(chapter => chapter.event.id === event.id);
    if (exact >= 0) return directPlan(chapters[exact].offset, reelDuration);
  }
  if (time === null || !Number.isFinite(time)) return directPlan(0, reelDuration);
  const inside = chapters.find(chapter => chapter.start !== null && chapter.event.time !== null
    && time >= chapter.start - 1e-6 && time <= chapter.event.time + 1e-6);
  if (inside?.start != null) {
    return directPlan(inside.offset + Math.min(inside.lead, Math.max(0, time - inside.start)), reelDuration);
  }
  const next = chapters.findIndex(chapter => chapter.event.time !== null && chapter.event.time >= time);
  if (next < 0) return directPlan(0, reelDuration); // Past the last highlight: restart at the top.
  const chapter = chapters[next];
  // Selected non-chapter events still start at the next chapter.
  const afterEarlierHighlight = chapters.some(other => other.event.time !== null && other.event.time < time);
  if ((bridgeOpening || afterEarlierHighlight) && event === null && chapter.start !== null && time < chapter.start - 1e-6) {
    const until = chapter.start;
    return { bridge: { from: time, until }, offset: chapter.offset,
      bridgeDuration: until - time, duration: until - time + reelDuration - chapter.offset };
  }
  return directPlan(chapter.offset, reelDuration);
}

export interface HighlightFrame {
  time: number | null;
  event: RecapEvent | null;
  chapter: number | null;
  /** Reel offset for this frame; null while bridging. */
  offset: number | null;
  /** True while playing the normal-speed gap before the next highlight. */
  bridging: boolean;
}

/**
 * One frame of highlight playback: a normal-speed bridge that keeps the playhead
 * on round elapsed with no selected event, then the reel of chapters. A bridge
 * ends exactly at the next chapter's lead-in start, so time stays continuous.
 */
export function recapHighlightFrame(
  chapters: Chapter[], plan: HighlightPlan, clock: number,
): HighlightFrame | null {
  const seconds = Math.max(0, clock);
  if (plan.bridge && seconds < plan.bridgeDuration) {
    return { time: plan.bridge.from + seconds, event: null, chapter: null, offset: null, bridging: true };
  }
  const offset = plan.offset + (seconds - plan.bridgeDuration);
  const frame = recapFrame(chapters, offset);
  return frame ? { time: frame.time, event: frame.event, chapter: frame.index, offset, bridging: false } : null;
}

export function recapFrame(chapters: Chapter[], seconds: number) {
  const index = chapters.findIndex(c => seconds < c.offset + c.duration);
  const chapter = chapters[index < 0 ? chapters.length - 1 : index];
  if (!chapter) return null;
  const lead = chapter.start === null ? 0 : Math.min(chapter.lead, Math.max(0, seconds - chapter.offset));
  return { index: index < 0 ? chapters.length - 1 : index, event: chapter.event,
    time: chapter.start === null ? null : lead === chapter.lead ? chapter.event.time : chapter.start + lead };
}

/** Initial selection for a deep-linked Team Recap: stable event first, then an
 * elapsed playhead, otherwise the first evidenced elimination. */
export function recapInitialSelection(
  round: RecapRound, eventIndex?: number | null, elapsed?: number | null,
): { event: RecapEvent | null; time: number | null } {
  const event = eventIndex !== null && eventIndex !== undefined
    ? round.events.find(entry => entry.sourceIndex === eventIndex) ?? null
    : null;
  const linkedTime = elapsed !== null && elapsed !== undefined && Number.isFinite(elapsed)
    ? Math.min(round.duration, Math.max(0, elapsed)) : null;
  if (event) return { event, time: linkedTime ?? event.time };
  if (linkedTime !== null) return { event: null, time: linkedTime };
  const opening = round.eliminations.find(entry => entry.actorPosition || entry.targetPosition) ?? null;
  return { event: opening, time: opening?.time ?? null };
}

/**
 * A mounted recap owns its own moment; an external seek (the header plant chip,
 * a shared cursor) must be applied once per revision rather than only at mount.
 */
export function externalSeekPending(
  appliedRevision: number,
  request: { revision: number } | null | undefined,
): boolean {
  return Boolean(request) && request!.revision !== appliedRevision;
}
