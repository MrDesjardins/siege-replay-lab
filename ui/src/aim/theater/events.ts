import type { EngagementEvent, Map3D, PlayableEngagement } from '../types';
import { withinWindow } from './placement.ts';
import { deathTime, floorIndexAt, gapThreshold, sampleLivePose, samplePose, trackIndexAt, type Pose, type PositionEvidence } from './sample.ts';

type EventKind = 'contact' | 'kill' | 'feed' | 'other';
export type ReplayEvent = {
  id: string;
  t: number;
  kind: EventKind;
  label: string;
  source: string;
  description?: string;
  estimated?: boolean;
  spatial?: { victim: string; killer?: string | null };
};

function feedSource(ev: EngagementEvent): string {
  return ev.timestampSource === 'packet' ? ev.packetBracketed === true ? 'Packet · bracketed by clock anchors'
    : ev.packetBracketed === false ? 'Packet · extrapolated clock' : 'Packet · bracket status unavailable'
    : ev.timestampSource === 'feed_clock' ? 'Decoded feed clock · coarse timing' : 'Feed timing source unavailable';
}

function outcome(ev: EngagementEvent): string {
  const who = ev.victim ?? 'Unknown victim';
  return (ev.type === 'death' || !ev.killer ? `${who} died` : ev.killer === ev.victim ? `${who} self-elimination` : `${ev.killer} eliminated ${who}`) +
    (ev.headshot === true ? ' · headshot result' : '');
}

const isElimination = (ev: EngagementEvent) => ev.type === 'kill' || ev.type === 'death';

/** Older snapshots can contain both the named result and its standalone death entry. */
function reconciledEvents(detail: PlayableEngagement): EngagementEvent[] {
  const groups = new Map<string, EngagementEvent[]>();
  for (const ev of detail.events) {
    if (!isElimination(ev) || !ev.victim) continue;
    const group = groups.get(ev.victim);
    if (group) group.push(ev);
    else groups.set(ev.victim, [ev]);
  }
  const replacements = new Map<EngagementEvent, EngagementEvent | null>();
  for (const [victim, group] of groups) {
    const named = group.filter((ev) => ev.type === 'kill' && ev.killer);
    if (new Set(named.map((ev) => ev.killer)).size > 1) continue;
    const actor = detail.actors.find((a) => a.name === victim);
    // Only trust a stored death time; deathTime can infer one from the very duplicates being reconciled.
    const death = (actor?.role === 'player' ? detail.engagement.playerDeathT
      : actor?.role === 'enemy' ? detail.engagement.enemyDeathT : undefined) ?? actor?.deathT;
    const matchesDeath = (ev: EngagementEvent) => death != null && ev.t != null && Math.abs(death - ev.t) <= 1e-9;
    const anchored = group.find((ev) => ev.anchorMethod != null);
    const chosen = anchored ?? named.find(matchesDeath) ?? named[0] ?? group.find(matchesDeath) ?? group[0];
    if (!anchored && death == null && !group.every((ev) => ev.t === chosen.t && ev.packetT === chosen.packetT)) continue;
    const timing = chosen.packetT != null ? chosen : group.find((ev) => ev.packetT != null)
      ?? (chosen.t != null ? chosen : group.find((ev) => ev.t != null));
    if (!timing) continue;
    // Remap legacy duplicate feed times only to an authoritative stored death time.
    const reconciled = anchored ?? { ...chosen, t: death ?? chosen.t ?? timing.t,
      packetT: timing.packetT ?? (death != null && timing.t !== death ? timing.t : null),
      timestampSource: timing.timestampSource, packetBracketed: timing.packetBracketed };
    for (const ev of group) replacements.set(ev, ev === chosen ? reconciled : null);
  }
  return detail.events.flatMap((ev) => replacements.has(ev) ? replacements.get(ev) ?? [] : [ev]);
}

/** Use only the evidence actually present in the stored Aim event window. */
export function replayEvents(detail: PlayableEngagement): ReplayEvent[] {
  const { contactT, killT } = detail.window;
  const storedEvents = reconciledEvents(detail);
  const events: ReplayEvent[] = [];
  const add = (event: ReplayEvent) => { if (withinWindow(detail.window, event.t)) events.push(event); };
  if (contactT !== null) {
    const estimated = detail.engagement.contactSource === 'fallback';
    const detected = detail.engagement.contactSource === 'detected';
    add({ id: 'contact', t: contactT, kind: 'contact', label: estimated ? 'Fallback contact' : 'Contact anchor', estimated,
      source: estimated ? 'Assumed contact · 2 s before elimination' : detected ? 'Inferred from proximity and heading' : 'Stored contact time · detection method unavailable' });
  }
  // When several events share a tick, do not impute either participant to the reviewed anchor.
  const player = detail.actors.find((a) => a.role === 'player')?.name ?? detail.engagement.player;
  const enemy = detail.actors.find((a) => a.role === 'enemy')?.name ?? detail.engagement.enemy;
  const tied = storedEvents.filter((ev) => killT !== null && ev.t === killT && isElimination(ev));
  const involvesPlayer = tied.filter((ev) => ev.victim === player || ev.killer === player);
  const expectedVictim = detail.engagement.playerDied && !detail.engagement.playerKilled ? player
    : detail.engagement.playerKilled && !detail.engagement.playerDied ? enemy : undefined;
  const expected = expectedVictim === undefined ? involvesPlayer : tied.filter((ev) => ev.victim === expectedVictim &&
    (!ev.killer || ev.killer === player || ev.victim === player));
  const main = expected.length === 1 ? expected[0] : null;
  const anchorSource = (ev?: EngagementEvent | null) => ev?.anchorMethod === 'victim_last_sample' ? 'Victim’s last observed pose at or before feed time'
    : ev?.anchorMethod === 'kill_packet' ? 'Anchored to feed time · no recent victim pose'
    : ev?.packetT == null ? 'Stored replay anchor · source unavailable'
    : ev.t === ev.packetT ? 'Replay anchor and feed time coincide · anchor method unavailable'
    : 'Stored replay anchor · separate from feed time';

  if (killT !== null) add({ id: 'elimination', t: killT, kind: 'kill', label: 'Elimination anchor',
    source: anchorSource(main), description: main ? outcome(main) : undefined,
    spatial: main?.victim ? { victim: main.victim, killer: main.killer } : undefined });

  storedEvents.forEach((ev, i) => {
    if (isElimination(ev)) {
      if (ev !== main && ev.t !== null) add({ id: `elimination-${i}`, t: ev.t, kind: 'kill', label: ev.type === 'death' ? 'Death anchor' : 'Elimination anchor',
        source: anchorSource(ev), description: outcome(ev), spatial: ev.victim ? { victim: ev.victim, killer: ev.killer } : undefined });
      if (ev.packetT != null) add({ id: `feed-${i}`, t: ev.packetT, kind: 'feed', label: ev.type === 'death' ? 'Death feed time' : 'Elimination feed time',
        source: feedSource(ev), description: outcome(ev), estimated: ev.timestampSource !== 'packet' || ev.packetBracketed !== true });
      return;
    }
    const t = ev.t ?? ev.packetT;
    if (t == null) return;
    const plant = ev.type === 'plant';
    add({ id: `other-${i}`, t, kind: 'other', label: plant ? 'Plant complete' : ev.type === 'locate' ? 'Locate feed event' : ev.type === 'other' ? 'Other feed event' : `Feed event · ${ev.type}`,
      source: !plant ? feedSource(ev) : ev.timestampSource === 'clock_reset' ? 'Inferred from round clock reset · planter location unverified'
        : ev.timestampSource === 'feed_clock' ? 'Decoded feed clock · planter location unverified' : 'Inferred plant time · planter location unverified',
      description: plant ? undefined : [ev.killer, ev.victim ? `target: ${ev.victim}` : null].filter(Boolean).join(' · ') || undefined });
  });
  return events.sort((a, b) => a.t - b.t);
}

export type EventGhost = { name: string; role: 'victim' | 'killer'; position: [number, number, number]; positionEvidence: PositionEvidence; floor: number | null };
export type EventContext = { event: ReplayEvent; ghosts: EventGhost[]; missing: string[] };
export const EVENT_CONTEXT_RADIUS_S = 0.12;

export function activeReplayEvent(events: ReplayEvent[], selectedId: string | null, t: number): ReplayEvent | null {
  const near = (e: ReplayEvent) => Math.abs(e.t - t) <= EVENT_CONTEXT_RADIUS_S;
  return events.reduce<ReplayEvent | null>((best, event) => {
    if (!near(event)) return best;
    const distance = Math.abs(event.t - t);
    const bestDistance = best ? Math.abs(best.t - t) : Infinity;
    if (distance < bestDistance - 1e-9) return event;
    if (Math.abs(distance - bestDistance) > 1e-9) return best;
    if (event.id === selectedId) return event;
    if (best?.id === selectedId) return best;
    return event.id === 'elimination' ? event : best;
  }, null);
}

/** Only elimination anchors get spatial context. Feed times are separate observations. */
export function eventContext(detail: PlayableEngagement, event: ReplayEvent, map: Map3D | null): EventContext {
  const ghosts: EventGhost[] = [];
  const missing: string[] = [];
  const add = (name: string, role: EventGhost['role']) => {
    const actor = detail.actors.find((a) => a.name === name);
    let pose: Pose | null = null;
    if (actor) {
      const { track } = actor;
      const gap = gapThreshold(track);
      const death = deathTime(detail, actor);
      const exact = track[trackIndexAt(track, event.t)];
      // The victim can contribute the endpoint row of their own death, never a held corpse pose.
      if (role === 'victim' && death !== null && Math.abs(event.t - death) <= 1e-9) {
        pose = exact ? samplePose(track, exact[0], gap) : null;
      } else {
        pose = sampleLivePose(track, exact?.[0] ?? event.t, death, gap);
      }
    }
    if (!pose) { missing.push(name); return; }
    ghosts.push({ name, role, position: [pose.x, pose.y, pose.z], positionEvidence: pose.positionEvidence,
      floor: map ? floorIndexAt(map, pose.z) : null });
  };
  if (event.kind === 'kill' && event.spatial) {
    add(event.spatial.victim, 'victim');
    if (event.spatial.killer && event.spatial.killer !== event.spatial.victim) add(event.spatial.killer, 'killer');
  }
  return { event, ghosts, missing };
}
