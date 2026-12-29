import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../aim/types';
import { displayedPlan } from '../aim/theater/displayedPlan.ts';
import { blueprintStairs, coastlineBalcony, overlaps, stairOpenings } from '../aim/theater/mapSurfaces.ts';
import { detailContent } from '../aim/theater/details/registry.ts';
import { pointInPolygon } from '../aim/theater/details/filter.ts';
import { FLOOR_SCHEMA, floorSchemaVersion, resolveFloorLabel } from '../lib/floorSchema.ts';
import type { RecapPlayer, RecapRound } from './model';

export type DamageKind = 'rotate' | 'breach' | 'destroy';
export interface WallChange {
  wall: Map3DWall;
  floor: string;
  time: number;
  along: number;
  kind: DamageKind | 'activity';
  source: 'marked' | 'crossings' | 'prep' | 'action';
  /** Whole-round corroboration for an estimated opening start. */
  action?: {
    label: string; crossings: [number, number] | [number];
    /** `landing`: start from a decoded resting point and charge record ends;
     * `device`: a decoded wall charge or Thermite record end with one later
     * crossing; otherwise an aim projection. */
    basis?: 'landing' | 'device' | 'heading';
    /** First observation of the object at its resting point (for a device, not where it was first seen). */
    at?: number;
    /** Ends of charge-stage records at the resting point, in elapsed seconds. */
    stages?: number[];
    /** Nearby record context (batteries, possible reinforcement). Never causes. */
    notes?: string[];
    /** Record owner of a decoded device, when the roster link is unique. */
    owner?: string | null;
  };
  /** Display half-width (m) of a decoded device opening: an estimate, not a measurement. */
  radius?: number;
  /** A nearby preparation cue corroborated by a later traversal. */
  prep?: WallChange;
  /** Previous estimate covered by a later width update. */
  widens?: WallChange;
  /** Floor-label schema for a restored marked span. */
  floorSchema?: number;
}

export interface WallPanel { wall: Map3DWall; bottom: number; top: number }

// A reviewed sheet can regenerate the same span separately for playback and
// rendering. Keep direction (along is measured from a) and floor identity.
function samePanel(v: Map3DWall, w: Map3DWall) {
  return v === w || (v.kind === w.kind && v.thickness === w.thickness &&
    v.a[0] === w.a[0] && v.a[1] === w.a[1] && v.b[0] === w.b[0] && v.b[1] === w.b[1]);
}

export function bindWallChanges(changes: Opening[], floor: string, walls: Map3DWall[]): WallChange[] {
  const rebound = new Map<WallChange, WallChange>();
  for (const change of changes) {
    if (change.kind === 'hatch' || change.floor !== floor) continue;
    const w = change.wall;
    const wall = walls.find(v => samePanel(v,w));
    if (wall) rebound.set(change, { ...change, wall });
  }
  const result = [...rebound.values()];
  for (const item of result) if (item.widens) item.widens = rebound.get(item.widens) ?? item.widens;
  return result;
}
type Hatch = Map3DFloor['hatches'][number];
export interface HatchChange {
  kind: 'hatch'; source: 'drop'; floor: string; time: number; hatch: Hatch; outline: Vec2[];
}
export type Opening = WallChange | HatchChange;

export function actionOpeningLabel(change: Opening): string | null {
  if (change.kind === 'hatch' || !change.action) return null;
  const { label, crossings, basis, at, stages, notes, owner } = change.action;
  if (basis === 'device' && at != null && stages?.length) {
    const context = notes?.length ? ` · ${notes.join(' · ')}` : '';
    return `Estimated opening · ${label}${owner ? ` (${owner})` : ''} seen ${at.toFixed(2)} s · record ends ${stages[0].toFixed(2)} s · Later crossing ${crossings[0].toFixed(2)} s${context}`;
  }
  const landing = basis === 'landing' && at != null && stages?.length
    ? ` · ${label} on the wall from ${at.toFixed(2)} s · charge records end ${stages.map(t => t.toFixed(2)).join(', ')} s`
    : ` · Possible cue ${label}`;
  const context = notes?.length ? ` · ${notes.join(' · ')}` : '';
  return `Estimated ${change.kind === 'breach' ? 'breach' : 'opening'} from ${change.time.toFixed(2)} s${landing} · Later crossings ${crossings[0].toFixed(2)} s and ${(crossings[1] ?? crossings[0]).toFixed(2)} s${context}`;
}

export function openingEvidenceLabel(change: Opening): string | null {
  if (change.kind !== 'hatch' && change.kind !== 'activity' && change.source === 'crossings' && !change.prep) {
    return `Passage observed · Clearance ≈ ${change.time.toFixed(2)} s · Opening time unknown · Cause unknown`;
  }
  return actionOpeningLabel(change);
}

function axis(wall: Pick<Map3DWall, 'a' | 'b'>) {
  const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1];
  const length = Math.hypot(dx, dy);
  return { length, ux: dx / (length || 1), uy: dy / (length || 1) };
}

export function wallPlan(map: Map3D, floor: Map3DFloor) {
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  return displayedPlan(map, floor, masks).shown;
}

function softWalls(map: Map3D, floor: Map3DFloor, shown = wallPlan(map, floor)) {
  const balcony = coastlineBalcony(map, floor);
  return shown.walls.filter(w => w.kind === 'breakable' && !balcony?.belowDeck(w));
}

export function wallDistance(wall: Map3DWall, point: Vec2) {
  const { length, ux, uy } = axis(wall);
  return Math.max(0, Math.min(length, (point[0] - wall.a[0]) * ux + (point[1] - wall.a[1]) * uy));
}

// Clip each sample interval to the panel plus a small registration margin.
// A centre-line hit alone also matches a turn around a door jamb, or a
// movement almost parallel to the wall. Check the whole path inside the strip.
function throughPanel(track: RecapPlayer['track'], start: number, end: number, wall: Map3DWall,
  along: number, direction: number, endGap = .55) {
  const { length, ux, uy } = axis(wall);
  const [x, y] = wall.a;
  const depth = renderedWallThickness(wall) / 2 + .12;
  let observed = false, furthest = -Infinity;
  let previousD = 0, previousU = 0;
  for (let i = start; i <= end; i++) {
    const [, px, py] = track[i];
    const d = direction * ((py - y) * ux - (px - x) * uy);
    const u = (px - x) * ux + (py - y) * uy;
    if (d < furthest - .10) return false;
    furthest = Math.max(furthest, d);
    if (i > start && i < end && Math.abs(d) <= depth + .1) observed = true;
    if (i > start && Math.min(previousD, d) <= depth && Math.max(previousD, d) >= -depth) {
      for (const face of [-depth, depth]) {
        const t = d === previousD ? (face < 0 ? 0 : 1) : Math.max(0, Math.min(1, (face - previousD) / (d - previousD)));
        const at = previousU + (u - previousU) * t;
        if (at < endGap || at > length - endGap || Math.abs(at - along) > .42) return false;
      }
    }
    previousD = d;
    previousU = u;
  }
  return observed;
}

// These are plan intersections of recorded headings, not decoded impacts.
// Stop at the first drawn surface, including windows and short solid spans.
function facingPanel(floor: Map3DFloor, x: number, y: number, yaw: number) {
  const a = yaw * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
  let distance = 4, result: { wall: Map3DWall; along: number } | null = null;
  for (const wall of [...floor.walls, ...(floor.windows ?? [])]) {
    const { ux, uy, length } = axis(wall);
    const cross = dx * uy - dy * ux;
    if (Math.abs(cross) < 1e-6) continue;
    const ax = wall.a[0] - x, ay = wall.a[1] - y;
    const t = (ax * uy - ay * ux) / cross;
    const along = (ax * dy - ay * dx) / cross;
    if (t <= 0 || t > distance || along < 0 || along > length) continue;
    distance = t;
    result = 'kind' in wall && wall.kind === 'breakable' && length >= 1.5 &&
      t >= .55 && Math.abs(cross) >= .65 && along >= .65 && along <= length - .65
      ? { wall: wall as Map3DWall, along } : null;
  }
  return result;
}

/** Require three separate timed updates on one inferred owner and entity.
 * Keep the cue on the cap until movement independently supports an opening. */
export function prepActivity(map: Map3D | null, round: RecapRound): WallChange[] {
  if (map?.registration.status !== 'fitted' || !round.ammo || round.prepSeconds !== 45) return [];
  const cues: WallChange[] = [];
  for (const floor of map.floors) {
    const band = floor.zBand;
    if (!band || floor.name === 'Roof') continue;
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const shown = { ...floor, ...displayedPlan(map, floor, masks).shown };
    const balcony = coastlineBalcony(map, floor);
    const soft = new Set(shown.walls.filter(w => w.kind === 'breakable' && !balcony?.belowDeck(w)));
    if (!soft.size) continue;
    for (const entity of round.ammo.weapons) {
      const player = round.players.find(p => p.name && p.name === entity.owner && p.side === 'Defense');
      if (!player || !entity.ownerBasis) continue;
      const { name } = player;
      const track = round.prepPoses?.[name];
      if (!track?.length) continue;
      const end = Math.min(round.duration, round.deaths.get(name) ?? Infinity);
      let cursor = 0;
      const group: (WallChange & { observed: number })[] = [];
      for (const update of entity.shots) {
        const { t, fromT } = update;
        if (t == null || fromT == null || !Number.isFinite(t + fromT) || t >= round.prepSeconds ||
            t > end || fromT < 0 || t <= fromT || t - fromT > .8 || update.timeUnknown ||
            update.timeBasis !== 'group_tick' || !(update.rounds > 0)) {
          group.length = 0;
          continue;
        }
        while (cursor < track.length && track[cursor][0] <= t) cursor++;
        // Only observations already available at this time. Never borrow a
        // future heading or join a direction across a sparse track gap.
        let i = cursor - 1;
        while (i >= 0 && t - track[i][0] <= .15 && !Number.isFinite(track[i][4])) i--;
        const pose = track[i];
        if (!pose || t - pose[0] > .15 || pose[0] > t || pose[0] < 0 || pose[4] == null ||
            !Number.isFinite(pose[0] + pose[1] + pose[2] + pose[3] + pose[4]) ||
            pose[3] < band[0] || pose[3] >= band[1] || Math.abs(pose[3] - floor.zBase) > .5) {
          group.length = 0;
          continue;
        }
        const hit = facingPanel(shown, pose[1], pose[2], pose[4]);
        if (!hit || !soft.has(hit.wall)) { group.length = 0; continue; }
        const last = group.at(-1);
        if (last && (last.wall !== hit.wall || t <= last.time || t - last.time > .8 ||
            Math.abs(last.time - fromT) > .003 || group.some(g => Math.abs(g.along - hit.along) > .65))) group.length = 0;
        group.push({ ...hit, time: t, floor: floor.name, kind: 'activity', source: 'prep', observed: pose[0] });
        if (group.length < 3) continue;
        const along = group.map(g => g.along).sort((a,b) => a-b)[1];
        if (t - group[0].time >= .12 && group[0].observed < pose[0])
          cues.push({ wall: hit.wall, along, time: t, floor: floor.name, kind: 'activity', source: 'prep' });
        group.shift();
      }
    }
  }
  const selected: WallChange[] = [];
  for (const cue of cues.sort((a,b) => a.time - b.time)) {
    if (!selected.some(c => c.wall === cue.wall && Math.abs(c.along - cue.along) < .9)) selected.push(cue);
  }
  return selected;
}

type PanelHit = { wall: Map3DWall; along: number; distance: number };
type ActionCue = { time: number; label: string; hit: PanelHit; backing?: PanelHit;
  /** A decoded wall device: one later crossing inside its display cut is enough. */
  device?: { radius: number };
  detail?: Pick<NonNullable<WallChange['action']>, 'basis' | 'at' | 'stages' | 'notes' | 'owner'> };
type Crossing = { name: string; along: number; began: number; time: number; direction: number; inside: boolean; prep?: WallChange;
  /** Interpolated time the path meets the panel's centre plane; `time` is when it clears the face. */
  cross?: number;
  /** Exit near a panel end without prep support: veto evidence only, never a passage. */
  marginal?: boolean };
type Surface = Map3DWall | Omit<Map3DWall, 'kind'>;
const BACKING_GAP = .45;

export function renderedWallThickness(wall: Surface) {
  return Math.max(.08, wall.thickness);
}

function nearFloor(floor: Map3DFloor, z: number) {
  return floor.zBand && z >= floor.zBand[0] && z < floor.zBand[1] && Math.abs(z - floor.zBase) <= .5;
}

function rayInterval(origin: number, direction: number, min: number, max: number): [number, number] {
  if (Math.abs(direction) < 1e-6)
    return origin >= min && origin <= max ? [-Infinity, Infinity] : [Infinity, -Infinity];
  const a = (min - origin) / direction, b = (max - origin) / direction;
  return [Math.min(a, b), Math.max(a, b)];
}

// Find occluders by their rendered footprint. Aim and pitch still use the
// eligible panel's centre plane, where the opening is measured.
function actionTarget(floor: Map3DFloor, walls: Map3DWall[], x: number, y: number, yaw: number, range: number) {
  const soft = new Set(walls);
  const surfaces: Surface[] = [...floor.walls, ...(floor.windows ?? [])];
  const cast = (angle: number): { hit: PanelHit; backing?: PanelHit } | null => {
    const dx = Math.cos(angle * Math.PI / 180), dy = Math.sin(angle * Math.PI / 180);
    const hits = surfaces.flatMap(wall => {
      const { ux, uy, length } = axis(wall);
      if (!length) return [];
      const ax = x - wall.a[0], ay = y - wall.a[1];
      const u = ax * ux + ay * uy, v = ay * ux - ax * uy;
      const du = dx * ux + dy * uy, dv = dy * ux - dx * uy;
      const depth = renderedWallThickness(wall) / 2;
      const [u0, u1] = rayInterval(u, du, 0, length);
      const [v0, v1] = rayInterval(v, dv, -depth, depth);
      const enter = Math.max(u0, v0), exit = Math.min(u1, v1);
      if (enter > exit || exit <= 0) return [];
      const distance = -v / dv;
      return [{ wall, along: u + du * distance, distance, length, enter, exit, incidence: Math.abs(dv) }];
    }).sort((a,b) => a.enter - b.enter);
    const eligible = (hit: typeof hits[number]): hit is typeof hit & PanelHit =>
      'kind' in hit.wall && soft.has(hit.wall) && hit.length >= 1.5 && hit.distance >= .55 &&
      hit.incidence >= .65 && hit.along >= .65 && hit.along <= hit.length - .65;
    const [first, ...others] = hits;
    if (!first || first.enter <= 0 || first.distance > range || !eligible(first)) return null;
    const a = axis(first.wall);
    let backing: typeof first | undefined;
    for (const next of others) {
      const previous = backing ?? first;
      const b = axis(next.wall);
      const parallel = Math.abs(a.ux * b.uy - a.uy * b.ux) <= .05;
      const gap = next.enter - previous.exit;
      if (gap > (parallel ? BACKING_GAP : .18)) continue;
      if (backing || !parallel || next.distance - first.distance <= .06 || !eligible(next)) return null;
      backing = next;
    }
    return { hit: first, backing };
  };
  const center = cast(yaw);
  if (!center) return null;
  for (const offset of [-3, 3]) {
    const side = cast(yaw + offset);
    if (side?.hit.wall !== center.hit.wall || side.backing?.wall !== center.backing?.wall) return null;
  }
  return center;
}

function heldPosition(row: RecapPlayer['track'][number], full: boolean) {
  return row.at(full ? 6 : 5) === 'held';
}

function throwPose(track: RecapPlayer['track'], time: number, floor: Map3DFloor, full: boolean) {
  const next = track.findIndex(row => row[0] > time);
  if (next < 1) return null;
  let left = next - 1, right = next;
  if (full) {
    while (left > 0 && time - track[left][0] <= .25 && track[left][4] == null) left--;
    while (right + 1 < track.length && track[right][0] - time <= .25 && track[right][4] == null) right++;
  }
  const before = track[left], after = track[right];
  const yaw = before[4], endYaw = after[4];
  if (yaw == null || endYaw == null || !Number.isFinite(yaw + endYaw) || after[0] - before[0] > .25) return null;
  const turn = Math.abs(((endYaw - yaw + 540) % 360) - 180);
  // The grid can copy the same yaw for two seconds without recording its age.
  if (turn > 12 || (!full && turn === 0)) return null;
  for (let i = left; i <= right; i++) {
    const row = track[i], [t, x, y, z] = row;
    if (!Number.isFinite(t + x + y + z) || t < 0 || heldPosition(row, full) || !nearFloor(floor, z) ||
        Math.hypot(x - before[1], y - before[2]) > .6 || Math.abs(z - before[3]) > .32) return null;
    if (full && (row.at(5) === 'held' ||
        (i > left && Math.hypot(x - track[i - 1][1], y - track[i - 1][2]) > 6.5 * (t - track[i - 1][0]) + .03))) return null;
  }
  // At 5 Hz the left heading may be a copy up to 2 s old. A non-zero turn means
  // the right heading is a fresh record, so project with that one.
  return { before, end: after[0], yaw: full ? yaw : endYaw };
}

const fmt = (t: number) => t.toFixed(2);

// Battery and possible-reinforcement records near a resting point. Their record
// ends are listed as observed, with no cause.
function landingNotes(objects: NonNullable<RecapRound['breachObjects']>, x: number, y: number, z: number, time: number) {
  const notes: string[] = [];
  for (const o of objects) {
    const near = Math.hypot(o.x - x, o.y - y), dz = Math.abs(o.z - z);
    const who = o.owner ? ` (${o.owner})` : '';
    if ((o.kind === 'battery' || o.kind === 'claw') && near <= 2 && dz <= 2 && o.observedAt <= time + 2 &&
        (o.endAt == null || o.endAt >= time - 10)) {
      const name = o.kind === 'battery' ? 'Battery' : 'Electroclaw';
      notes.push(`${name} record${who} ${fmt(o.observedAt)}–${o.endAt == null ? 'round end' : `${fmt(o.endAt)} s, end cause unknown`}`);
    } else if (o.kind === 'reinforcement?' && near <= .6 && dz <= 1.5 && o.observedAt <= time) {
      notes.push(`Possible reinforcement${who} seen ${fmt(o.observedAt)} s`);
    }
  }
  return notes;
}

// A SELMA's decoded resting point on an eligible panel, timed by the first
// charge-stage record end there. Never earlier than the object reached the wall.
function landingCues(floor: Map3DFloor, walls: Map3DWall[], round: RecapRound): ActionCue[] {
  const objects = round.breachObjects ?? [];
  const band = floor.zBand;
  if (!band || !objects.length) return [];
  const cues: ActionCue[] = [];
  for (const s of objects) {
    if (s.kind !== 'selma' || ![s.x, s.y, s.z, s.fromX, s.fromY, s.restAt].every(Number.isFinite) ||
        s.z < band[0] || s.z >= band[1] || s.restAt < (round.prepSeconds ?? 0)) continue;
    // A nearby earlier charge can end while this SELMA is still in flight.
    // Exclude it from both the arrival label and the estimated cut time.
    const stages = objects.filter(c => c.kind === 'charge' && Math.hypot(c.x - s.x, c.y - s.y) <= .6 &&
      Math.abs(c.z - s.z) <= 1.5 && c.observedAt >= s.observedAt && (s.endAt == null || c.observedAt <= s.endAt + .5) &&
      c.endAt != null && Number.isFinite(c.endAt) && c.endAt >= Math.max(c.observedAt, s.restAt));
    const ends = stages.map(c => c.endAt!).sort((a, b) => a - b);
    if (!ends.length) continue;
    let best: { wall: Map3DWall; ux: number; uy: number; u: number; v: number } | null = null;
    for (const wall of walls) {
      const { ux, uy, length } = axis(wall);
      if (!length) continue;
      const ax = s.x - wall.a[0], ay = s.y - wall.a[1];
      const u = ax * ux + ay * uy, v = ay * ux - ax * uy;
      if (u < 0 || u > length || Math.abs(v) > renderedWallThickness(wall) / 2 + .35) continue;
      if (!best || Math.abs(v) < Math.abs(best.v)) best = { wall, ux, uy, u, v };
    }
    if (!best) continue;
    // Cast normal to the panel from the thrower's side through the resting point,
    // so drawn occluders and backing faces follow the aim rules.
    const fv = (s.fromY - best.wall.a[1]) * best.ux - (s.fromX - best.wall.a[0]) * best.uy;
    const side = Math.sign(fv) || Math.sign(best.v) || 1;
    const nx = -best.uy * side, ny = best.ux * side;
    const px = best.wall.a[0] + best.ux * best.u, py = best.wall.a[1] + best.uy * best.u;
    const target = actionTarget(floor, walls, px + nx * 1.2, py + ny * 1.2, Math.atan2(-ny, -nx) * 180 / Math.PI, 2.5);
    if (!target || (target.hit.wall !== best.wall && target.backing?.wall !== best.wall)) continue;
    const at = Math.min(s.restAt, ...stages.map(c => c.observedAt));
    cues.push({ ...target, label: 'SELMA?', time: ends[0],
      detail: { basis: 'landing', at, stages: ends, notes: landingNotes(objects, s.x, s.y, s.z, ends[0]) } });
  }
  return cues;
}

// Display half-widths of an opening from a decoded wall device (1.5 m and 2.0 m
// wide): estimates for the drawing, not measurements of the hole.
const DEVICES = {
  'wall-charge': { label: 'Wall charge?', radius: .75 },
  thermite: { label: 'Thermite charge?', radius: 1 },
} as const;

// A decoded wall charge or Thermite record resting on an eligible panel, timed
// by its record end, which precedes the first corroborating crossing. The same
// drawn-occluder checks as other cues apply later, in `actionOpenings`.
function deviceCues(floor: Map3DFloor, walls: Map3DWall[], round: RecapRound): ActionCue[] {
  const objects = round.breachObjects ?? [];
  const band = floor.zBand;
  if (!band) return [];
  const cues: ActionCue[] = [];
  for (const o of objects) {
    const spec = o.kind === 'wall-charge' || o.kind === 'thermite' ? DEVICES[o.kind] : null;
    if (!spec || ![o.x, o.y, o.z, o.observedAt, o.restAt].every(Number.isFinite) || o.endAt == null ||
        !Number.isFinite(o.endAt) || o.endAt < o.restAt || o.restAt < (round.prepSeconds ?? 0) ||
        o.z < floor.zBase - .3 || o.z > floor.zBase + floor.height) continue;
    const project = (wall: Map3DWall) => {
      const { ux, uy, length } = axis(wall);
      const ax = o.x - wall.a[0], ay = o.y - wall.a[1];
      return { wall, ux, uy, length, u: ax * ux + ay * uy, v: ay * ux - ax * uy };
    };
    let best: ReturnType<typeof project> | null = null;
    for (const wall of walls) {
      const p = project(wall);
      if (!(p.length >= 1.5) || p.u < 0 || p.u > p.length || Math.abs(p.v) > renderedWallThickness(wall) / 2 + .35) continue;
      if (!best || Math.abs(p.v) < Math.abs(best.v)) best = p;
    }
    if (!best) continue;
    // A parallel soft trace right behind the panel is one wall: cut both.
    const faces = walls.map(project).filter(p => p.wall !== best!.wall && p.length >= 1.5 &&
      Math.abs(best!.ux * p.uy - best!.uy * p.ux) <= .05 && p.u >= 0 && p.u <= p.length &&
      Math.abs(p.v) <= renderedWallThickness(p.wall) / 2 + .35);
    if (faces.length > 1) continue;
    const hit = { wall: best.wall, along: Math.max(0, Math.min(best.length, best.u)), distance: 0 };
    const back = faces[0] && { wall: faces[0].wall, along: Math.max(0, Math.min(faces[0].length, faces[0].u)), distance: 0 };
    cues.push({ time: o.endAt, label: spec.label, hit, ...(back ? { backing: back } : {}), device: { radius: spec.radius },
      detail: { basis: 'device', at: o.restAt, stages: [o.endAt], owner: o.owner,
        notes: landingNotes(objects, o.x, o.y, o.z, o.endAt) } });
  }
  return cues;
}

function actionCues(floor: Map3DFloor, walls: Map3DWall[], round: RecapRound): ActionCue[] {
  const { prepSeconds } = round;
  if (!prepSeconds || !walls.length) return [];
  // A cache with breach objects replaces the SELMA aim projection with landings.
  const landings = round.breachObjects !== undefined;
  const cues: ActionCue[] = landings ? [...landingCues(floor, walls, round), ...deviceCues(floor, walls, round)] : [];
  const aliveAt = (name: string, time: number) => Number.isFinite(time) && time >= prepSeconds &&
    time <= round.duration && time < (round.deaths.get(name) ?? Infinity);
  for (const gadget of round.gadgetCandidates ?? []) {
    const { label, time, x, y, z } = gadget;
    // The roster keeps parser operator labels, so a header-role operator is not
    // a reliable key to one player's pose and aim.
    if (gadget.basis === 'header role') continue;
    const selma = label === 'SELMA?' && gadget.operator === 'Ace';
    if ((!selma || landings) && label !== 'Frag?' && label !== 'Nitro?') continue;
    const owners = round.players.filter(player => player.operator === gadget.operator);
    if (owners.length !== 1) continue;
    const [{ name, track }] = owners;
    if (!aliveAt(name, time) || !Number.isFinite(x + y + z) || !floor.zBand ||
        z < floor.zBand[0] || z >= floor.zBand[1]) continue;
    const pose = throwPose(track, time, floor, round.trackRate === 'full');
    if (!pose || !aliveAt(name, pose.end)) continue;
    const { before, yaw } = pose;
    if (!aliveAt(name, before[0]) ||
        Math.hypot(x - before[1], y - before[2]) > 1.5 || Math.abs(z - before[3]) > 1.5) continue;
    const a = yaw * Math.PI / 180;
    const dx = x - before[1], dy = y - before[2];
    const forward = dx * Math.cos(a) + dy * Math.sin(a);
    if (forward < .1 || Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) > .65) continue;
    // The object observation is near the thrower. Its position is not a landing point.
    const target = actionTarget(floor, walls, before[1], before[2], yaw, selma ? 5.6 : 2.5);
    if (target && target.hit.distance > forward + .2) cues.push({ ...target, label, time });
  }

  // These native positions already require a timed counter decrease and an
  // inferred owner. Keep only short clusters of distinct, locally aimed updates.
  const groups = new Map<string, { first: ActionCue; recent: ActionCue[]; emitted: boolean }>();
  const names = new Set(round.players.map(player => player.name));
  for (const shot of [...(round.shotPositions ?? [])].sort((a,b) => a.time - b.time)) {
    const { owner, time, x, y, z, heading, pitch } = shot;
    const target = names.has(owner) && aliveAt(owner, time) && heading != null && pitch != null &&
      Number.isFinite(x + y + z + heading + pitch) && nearFloor(floor,z)
      ? actionTarget(floor, walls, x, y, heading, 4) : null;
    const height = target && pitch != null ? z - floor.zBase + 1.45 + Math.tan(pitch * Math.PI / 180) * target.hit.distance : null;
    if (!target || pitch == null || height === null || height < .15 || height > 1.85 || Math.abs(pitch) > 30) {
      groups.delete(owner);
      continue;
    }
    const cue = { ...target, label: 'Aimed shots?', time };
    let group = groups.get(owner);
    const last = group?.recent.at(-1);
    if (last && time - last.time < .04) continue;
    if (!group || (last && time - last.time > .45) || group.first.hit.wall !== cue.hit.wall ||
        group.first.backing?.wall !== cue.backing?.wall || Math.abs(group.first.hit.along - cue.hit.along) > .4 ||
        group.recent.some(p => time - p.time <= .9 && Math.abs(p.hit.along - cue.hit.along) > .4)) {
      group = { first: cue, recent: [], emitted: false };
      groups.set(owner, group);
    }
    group.recent = group.recent.filter(p => time - p.time <= .9);
    group.recent.push(cue);
    if (!group.emitted && group.recent.length >= 3 && time - group.recent[0].time >= .12) {
      cues.push(cue);
      group.emitted = true;
    }
  }
  return cues.sort((a,b) => a.time - b.time);
}

const NARROW_RADIUS = .6;

// The traversal-derived cut may be off the projected aim ray. Check for
// nearby parallel footprints anywhere in that rendered lane as well.
function coversLane(panel: WallChange, surface: Surface) {
  const { ux, uy, length } = axis(panel.wall);
  const other = axis(surface);
  const skew = Math.abs(ux * other.uy - uy * other.ux);
  if (!other.length || skew > .05) return false;
  const [x, y] = panel.wall.a;
  const [a, b] = [surface.a, surface.b].map(([px, py]) => (px - x) * ux + (py - y) * uy);
  const [c, d] = [surface.a, surface.b].map(([px, py]) => (py - y) * ux - (px - x) * uy);
  const depth = renderedWallThickness(surface) / 2;
  const radius = openingExtent(panel).radius;
  const reach = BACKING_GAP + renderedWallThickness(panel.wall) / 2 + depth;
  return Math.min(a, b) - depth * skew < Math.min(length, panel.along + radius) &&
    Math.max(a, b) + depth * skew > Math.max(0, panel.along - radius) &&
    Math.min(c, d) <= reach && Math.max(c, d) >= -reach;
}

function actionOpenings(floor: Map3DFloor, cues: ActionCue[], crossings: Map<Map3DWall, Crossing[]>, prep: WallChange[] = [],
  edgeOf: (wall: Map3DWall) => Crossing[] = () => []) {
  const surfaces = [...floor.walls, ...(floor.windows ?? [])];
  const general = (wall: Map3DWall) => crossings.get(wall) ?? [];
  const deviceSupport = new Map<WallChange, Crossing[]>();
  const isBlocked = (group: WallChange[], hit: PanelHit, backing?: PanelHit) => group.some(panel =>
    surfaces.some(surface => surface !== hit.wall && surface !== backing?.wall && coversLane(panel, surface)));
  const wasUsed = (group: WallChange[], cue: ActionCue, list: (wall: Map3DWall) => Crossing[]) =>
    group.some(panel => list(panel.wall).some(c =>
      c.began <= cue.time && Math.abs(c.along - panel.along) <= openingExtent(panel).radius));
  // An opening already estimated before the cue, or a prep cue on the same
  // lane, explains the later passages equally well: keep movement timing.
  const wasEarlier = (group: WallChange[], cue: ActionCue, list: (wall: Map3DWall) => Crossing[]) => group.some(panel => {
    const radius = openingExtent(panel).radius + NARROW_RADIUS;
    const before = list(panel.wall).filter(c => !c.marginal && c.time <= cue.time);
    return before.some(c => (c.prep && Math.abs(c.along - panel.along) < radius) || before.some(o =>
      o.name !== c.name && Math.abs(o.along - c.along) <= .55 && Math.abs((o.along + c.along) / 2 - panel.along) < radius)) ||
      prep.some(p => samePanel(p.wall, panel.wall) && Math.abs(p.along - panel.along) <= 1.25);
  });
  // A decoded device needs one later crossing through its display cut, counting
  // the 25 cm end tier inside that span only. The same vetoes apply, with the
  // end-tier crossings included.
  const deviceGroups = (cue: ActionCue): WallChange[][] => {
    const { hit, backing, device } = cue;
    if (!device) return [];
    const group: WallChange[] = [hit, ...(backing ? [backing] : [])].map(panel => ({
      wall: panel.wall, along: panel.along, floor: floor.name, time: cue.time, kind: 'breach', source: 'action',
      radius: device.radius, action: { label: cue.label, crossings: [cue.time], ...(cue.detail ?? {}) } }));
    const later = group.map(panel => edgeOf(panel.wall).filter(c => !c.marginal && c.began > cue.time &&
      Math.abs(c.along - panel.along) <= device.radius + 1e-9));
    if (group.length === 2) {
      const a = axis(group[0].wall), b = axis(group[1].wall);
      const orientation = Math.sign(a.ux * b.ux + a.uy * b.uy);
      const paired = (x: Crossing, y: Crossing) => x.name === y.name && x.direction === y.direction * orientation &&
        x.began < y.time && y.began < x.time;
      const [front, back] = later;
      later[0] = front.filter(x => back.some(y => paired(x,y)));
      later[1] = back.filter(y => front.some(x => paired(x,y)));
    }
    if (later.some(hits => !hits.length)) return [];
    const both = (wall: Map3DWall) => [...general(wall), ...edgeOf(wall)];
    if (isBlocked(group, hit, backing) || wasUsed(group, cue, both) ||
        group.some(panel => prep.some(p => samePanel(p.wall, panel.wall) &&
          Math.abs(p.along - panel.along) <= device.radius + NARROW_RADIUS))) return [];
    group.forEach((panel, i) => {
      deviceSupport.set(panel, later[i]);
      panel.action!.crossings = [later[i][0].cross ?? later[i][0].time];
    });
    return [group];
  };
  const candidates = cues.flatMap(cue => {
    if (cue.device) return deviceGroups(cue);
    const { hit, backing } = cue;
    const lane = (panel: PanelHit) => (crossings.get(panel.wall) ?? []).filter(c =>
      c.inside && c.began > cue.time && Math.abs(c.along - panel.along) <= .4);
    const front = lane(hit);
    const back = backing ? lane(backing) : [];
    const a = axis(hit.wall), b = backing ? axis(backing.wall) : a;
    const orientation = Math.sign(a.ux * b.ux + a.uy * b.uy);
    const passes = front.map(first => ({
      front: first,
      back: back.find(other => first.name === other.name && first.direction === other.direction * orientation &&
        first.began < other.time && other.began < first.time),
    })).filter(pass => !backing || pass.back);
    const pairFits = (one: Crossing, other: Crossing) => one.name !== other.name &&
      Math.abs(one.along - other.along) <= .55 && (one.time !== other.time || Math.abs(one.along - other.along) >= .01);
    const change = (panel: PanelHit, one: Crossing, other: Crossing): WallChange => ({
      wall: panel.wall, along: (one.along + other.along) / 2, floor: floor.name, time: cue.time,
      kind: cue.label === 'SELMA?' ? 'breach' : 'rotate', source: 'action',
      action: { label: cue.label, crossings: [Math.min(one.time, other.time), Math.max(one.time, other.time)],
        ...(cue.detail ?? { basis: 'heading' as const }) },
    });
    for (const [i, exit] of passes.entries()) {
      const first = passes.slice(0, i).find(pass => pairFits(pass.front, exit.front) &&
        (!backing || (pass.back && exit.back && pairFits(pass.back, exit.back))));
      if (!first) continue;
      const group = [change(hit, first.front, exit.front)];
      if (backing && first.back && exit.back) group.push(change(backing, first.back, exit.back));
      return isBlocked(group, hit, backing) || wasUsed(group, cue, general) || wasEarlier(group, cue, general) ? [] : [group];
    }
    return [];
  });
  // Competing events for the same passage cannot identify its start. Let the
  // movement-only estimate handle that lane. Repeated decoded SELMA landings on
  // one lane are one breach growing, not rival causes: keep the earliest. A decoded
  // device record also outranks a projected heading. Nearby charges can cut
  // different parts of the same wall.
  const landed = (group: WallChange[]) => group[0].action?.basis === 'landing';
  const device = (group: WallChange[]) => group[0].action?.basis === 'device';
  const overlap = (group: WallChange[], other: WallChange[]) =>
    group.some(a => other.some(b => a.wall === b.wall && Math.abs(a.along - b.along) <= 1.25));
  const retained = candidates.filter((group, i) => !candidates.some((other, j) => {
    if (i === j || !overlap(group, other)) return false;
    const first = other[0].time < group[0].time || (other[0].time === group[0].time && j < i);
    if (device(group)) return false;
    if (device(other)) return !landed(group) || first;
    return !landed(group) || !landed(other) || first;
  })).sort((a, b) => a[0].time - b[0].time);
  const cuts: WallChange[] = [];
  for (const group of retained) {
    if (device(group) && group.every(panel => deviceSupport.get(panel)!.every(crossing =>
      cuts.some(existing => (existing.action?.basis === 'device' || existing.action?.basis === 'landing') &&
        existing.wall === panel.wall && Math.abs(existing.along - crossing.along) < openingExtent(existing).radius)))) continue;
    cuts.push(...group);
  }
  return cuts;
}

/** Distances (m) from a panel end that a crossing may use. The general detector
 * stays at the long-standing margins; `EDGE_MARGINS` is only used inside a
 * decoded device's cut span. */
type CrossingMargins = { inner: number; along: number; face: number };
const GENERAL_MARGINS: CrossingMargins = { inner: .35, along: .65, face: .55 };
const EDGE_MARGINS: CrossingMargins = { inner: .2, along: .25, face: .2 };

function wallCrossings(wall: Map3DWall, floor: Map3DFloor, round: RecapRound, floorCues: WallChange[],
  m: CrossingMargins): Crossing[] {
  const band = floor.zBand!;
  const { length, ux, uy } = axis(wall);
  const [x, y] = wall.a;
  const clears = Math.max(0.38, renderedWallThickness(wall) / 2 + 0.18);
  const crossings: Crossing[] = [];
  for (const { name, track } of round.players) {
    if (!name) continue;
    const end = Math.min(round.duration, round.deaths.get(name) ?? Infinity);
    let start = -1, previous = 0, along: number | null = null, planeAt = 0;
    for (let i = 0; i < track.length; i++) {
      const [t, px, py, z] = track[i];
      if (t > end) break;
      if (!Number.isFinite(t + px + py + z) || t < 0 || heldPosition(track[i], round.trackRate === 'full') ||
          z < band[0] || z >= band[1] || Math.abs(z - floor.zBase) > 0.5) {
        start = -1;
        continue;
      }
      const d = (py - y) * ux - (px - x) * uy;
      const u = (px - x) * ux + (py - y) * uy;
      const inside = u >= m.inner && u <= length - m.inner;
      if (Math.abs(d) > 2 || u < 0 || u > length || (!inside && Math.abs(d) < clears)) {
        start = -1;
        continue;
      }
      if (start >= 0) {
        const [pt, ax, ay] = track[i - 1];
        if (t - pt > 0.32 || t <= pt || t - track[start][0] > 1.2 + 1e-6 ||
            Math.abs(z - track[start][3]) > 0.32 || Math.hypot(px - ax, py - ay) > 6.5 * (t - pt) + 0.03) start = -1;
      }
      if (start >= 0 && previous * d <= 0 && d !== previous) {
        const [pt, ax, ay] = track[i - 1];
        const before = (ax - x) * ux + (ay - y) * uy;
        along = before + (u - before) * previous / (previous - d);
        planeAt = pt + (t - pt) * previous / (previous - d);
      }
      if (Math.abs(d) >= clears) {
        if (start >= 0 && along !== null && along >= m.along && along <= length - m.along) {
          const [began, sx, sy] = track[start];
          if (((sy - y) * ux - (sx - x) * uy) * d < 0 && throughPanel(track, start, i, wall, along, Math.sign(d), m.face)) {
            // A coarse sample can already be turning away beyond the
            // face. Only accept a marginal exit with independent prep
            // support well inside the estimated 60 cm half-width.
            const at = along;
            const prep = floorCues.find(c => samePanel(c.wall,wall) && c.time <= began && Math.abs(c.along - at) <= .4);
            // A marginal exit without prep support is not a passage, but it
            // still shows the lane was used and can veto an earlier cue start.
            crossings.push({ name, along, began, time: t, cross: planeAt, direction: Math.sign(d), inside, prep,
              ...(inside || prep ? {} : { marginal: true }) });
          }
        }
        start = inside ? i : -1;
        along = null;
      }
      previous = d;
    }
  }
  return crossings.sort((a, b) => a.time - b.time);
}

// A traversal is evidence of a possible passage, never a destruction timestamp.
// Wait for a second distinct track to clear the same interior part of the panel.
export function crossingEstimates(map: Map3D | null, round: RecapRound, cues: WallChange[] = [], inferActions = false): WallChange[] {
  if (map?.registration.status !== 'fitted') return [];
  const changes: WallChange[] = [];
  for (const floor of map.floors) {
    const band = floor.zBand;
    if (!band || floor.name === 'Roof') continue;
    const shown = wallPlan(map,floor);
    const walls = softWalls(map, floor, shown);
    const floorCues = cues.filter(c => c.floor === floor.name);
    const byWall = new Map<Map3DWall, Crossing[]>();
    for (const wall of walls) {
      if (!(axis(wall).length >= 1.5)) continue;
      byWall.set(wall, wallCrossings(wall, floor, round, floorCues, GENERAL_MARGINS));
    }
    const rendered = { ...floor, ...shown, walls: [...shown.walls, ...shown.uncertain] };
    const edges = new Map<Map3DWall, Crossing[]>();
    const edgeOf = (wall: Map3DWall) => {
      if (!edges.has(wall)) edges.set(wall, wallCrossings(wall, floor, round, floorCues, EDGE_MARGINS));
      return edges.get(wall)!;
    };
    const actions = inferActions ? actionOpenings(rendered, actionCues(rendered, walls, round), byWall, floorCues, edgeOf) : [];
    for (const [wall, crossings] of byWall) {
      const starts = actions.filter(c => c.wall === wall);
      let nextStart = 0;
      // Each local pair supports its own opening. Widen only after a second
      // independent pair uses another lane, never using future crossings.
      const lanes: WallChange[] = [];
      const pending: typeof crossings = [];
      for (const hit of crossings) {
        while (nextStart < starts.length && starts[nextStart].time <= hit.time) {
          const start = starts[nextStart++];
          lanes.push(start);
          changes.push(start);
        }
        if (hit.marginal || lanes.some(c => Math.abs(c.along - hit.along) <= openingExtent(c).radius)) continue;
        const { prep } = hit;
        if (prep && !lanes.some(c => Math.abs(c.along - hit.along) <= 1.25)) {
          const change: WallChange = { wall, floor: floor.name, time: hit.time, along: hit.along,
            kind: 'rotate', source: 'crossings', prep };
          lanes.push(change);
          changes.push(change);
          continue;
        }
        let index = -1, nearest = .55;
        for (const [i, p] of pending.entries()) {
          const distance = Math.abs(p.along - hit.along);
          if (p.name === hit.name || distance > nearest || (p.time === hit.time && distance < .01)) continue;
          index = i;
          nearest = distance;
        }
        if (index < 0) { pending.push(hit); continue; }
        const [prior] = pending.splice(index, 1);
        const along = (prior.along + hit.along) / 2;
        const neighbor = lanes.find(c => openingExtent(c).radius === NARROW_RADIUS && Math.abs(c.along - along) <= 1.25);
        const wide = neighbor && Math.abs(neighbor.along - along) >= .8;
        if (neighbor && !wide) continue;
        const change: WallChange = { wall, floor: floor.name, time: hit.time,
          ...(wide ? { widens: neighbor } : {}),
          along: wide ? (neighbor.along + along) / 2 : along,
          kind: wide ? 'breach' : 'rotate', source: 'crossings' };
        if (neighbor) lanes.splice(lanes.indexOf(neighbor), 1);
        lanes.push(change);
        changes.push(change);
      }
      // A decoded device opening whose only crossing is in the end tier has no
      // general crossing to flush it. Earlier starts were already pushed above.
      changes.push(...starts.slice(nextStart));
    }
  }
  return changes.sort((a, b) => a.time - b.time);
}

/** Require a continuous fall from the upper slab through the marked rectangle
 * to the adjacent floor. Wait for a second sample confirming the landing. */
function dropTime(round: RecapRound, hatch: Hatch, top: number, bottom: number) {
  const [cx, cy] = hatch.center, [w, d] = hatch.size;
  let earliest = Infinity;
  for (const { name, track } of round.players) {
    if (!name) continue;
    const end = Math.min(earliest, round.duration, round.deaths.get(name) ?? Infinity);
    let start = -1, landing = -1, settled = -1;
    for (let i = 0; i < track.length; i++) {
      const [t,x,y,z] = track[i];
      if (t > end) break;
      if (!Number.isFinite(t+x+y+z) || t < 0) { start = landing = -1; continue; }
      const dx = Math.abs(x - cx) - w/2, dy = Math.abs(y - cy) - d/2;
      if (Math.abs(z-top) <= .22 && dx <= -.08 && dy <= -.08) { start = i; landing = -1; continue; }
      if (start < 0) continue;
      const [pt,px,py,pz] = track[i-1];
      const dt = t-pt, elapsed = t-track[start][0];
      if (dt <= 0 || dt > .32 || Math.hypot(x-px,y-py) > 6.5*dt+.03) {
        start = landing = -1;
        continue;
      }
      if (landing >= 0) {
        if (Math.abs(z-bottom) > .35 || t-track[landing][0] > .4 || pz-z > 13*dt+.08 || z > pz+.07) {
          start = landing = -1;
        } else if (Math.abs(z-track[settled][3]) > .15) {
          // The first near-floor sample can still be in free fall.
          settled = i;
        } else if (t-track[settled][0] >= .1) {
          earliest = t;
          break;
        }
        continue;
      }
      // Even a sparse interval that ends below the opening must pass through
      // its footprint while the player is still near the upper slab.
      const lip = top - .6;
      if (pz > lip && z <= lip) {
        const fraction = (pz-lip)/(pz-z);
        if (Math.abs(px+(x-px)*fraction-cx) > w/2 || Math.abs(py+(y-py)*fraction-cy) > d/2) {
          start = -1;
          continue;
        }
      }
      const margin = z > top - .9 ? .08 : 1.1;
      if (dx > margin || dy > margin || elapsed > 1.25 ||
          z > pz+.07 || pz-z > 13*dt+.08) {
        start = -1;
      } else if (Math.abs(z-bottom) <= .35 && i-start >= 3 && elapsed >= .3) {
        landing = settled = i;
      }
    }
  }
  return earliest;
}

export function hatchEstimates(map: Map3D | null, round: RecapRound): HatchChange[] {
  if (map?.registration.status !== 'fitted') return [];
  const stairs = blueprintStairs(map), changes: HatchChange[] = [];
  for (const [i, floor] of map.floors.entries()) {
    const lower = map.floors[i-1], corners = floor.imageCorners;
    if (!lower?.zBand || !floor.zBand || !corners || floor.zBase - lower.zBase < 2.4) continue;
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const holes = stairOpenings(stairs, i);
    const deck = coastlineBalcony(map, floor);
    if (deck) holes.push(deck.outline);
    for (const hatch of displayedPlan(map, floor, masks, true).suppressed.hatches) {
      const [x,y] = hatch.center, [w,d] = hatch.size;
      if (Math.min(w,d) < .65 || Math.max(w,d) > 3.5) continue;
      const outline: Vec2[] = [[x-w/2,y-d/2],[x+w/2,y-d/2],[x+w/2,y+d/2],[x-w/2,y+d/2]];
      if (!outline.every(p => pointInPolygon(corners,p)) || holes.some(hole => overlaps(hole, outline))) continue;
      const time = dropTime(round,hatch,floor.zBase,lower.zBase);
      if (!Number.isFinite(time)) continue;
      changes.push({ kind:'hatch', source:'drop', floor:floor.name, time, hatch, outline });
      holes.push(outline);
    }
  }
  return changes.sort((a,b) => a.time-b.time);
}

export function automaticOpenings(map: Map3D | null, round: RecapRound): Opening[] {
  const cues = prepActivity(map, round);
  return [...cues, ...crossingEstimates(map, round, cues, true), ...hatchEstimates(map, round)].sort((a,b) => a.time-b.time);
}

export function openingExtent({ wall, kind, along, widens, source, radius: set }: WallChange) {
  const { length, ux, uy } = axis(wall);
  // A later width estimate must never seal part of the earlier opening.
  const breachRadius = widens ? Math.max(1.05, NARROW_RADIUS + Math.abs(widens.along - along)) : 1.05;
  const radius = set ?? (kind === 'activity' ? .25 : kind === 'rotate' || source === 'action' ? NARROW_RADIUS :
    kind === 'breach' ? breachRadius : length);
  const a = Math.max(0, along - radius), b = Math.min(length, along + radius);
  return { x: wall.a[0] + ux * (a + b) / 2, y: wall.a[1] + uy * (a + b) / 2,
    angle: Math.atan2(uy, ux), width: b - a, radius };
}

export function openingHeight(change: WallChange) {
  return change.kind === 'rotate' ? 1.45 : 2.05;
}

/** Build a union of openings in wall-local metres. Preserve both ends, even on diagonals. */
export function splitPanels(wall: Map3DWall, height: number, changes: WallChange[], overhead = false): WallPanel[] {
  const intact = [{ wall, bottom: 0, top: height }];
  if (wall.kind !== 'breakable') return intact;
  const { length, ux, uy } = axis(wall);
  const active = changes.filter(change => change.kind !== 'activity' && change.wall === wall && change.along >= 0 && change.along <= length);
  if (!active.length) return intact;
  if (active.some(change => change.kind === 'destroy')) return [];
  // The wider outline replaces the original guide, but the wall cut is a union.
  const cuts = [...new Set(active.flatMap(change => change.widens ? [change, change.widens] : [change]))].flatMap(change => {
    const { along } = change;
    const { radius } = openingExtent(change);
    const top = openingHeight(change);
    return [1, 0.87, 0.67].map((width, i) => ({
      a: Math.max(0, along - radius * width), b: Math.min(length, along + radius * width),
      top: Math.min(height, top - (2 - i) * 0.13),
    }));
  });
  const stops = [...new Set([0, length, ...cuts.flatMap(c => [c.a, c.b])])].sort((a, b) => a - b);
  const point = (u: number): Vec2 => [wall.a[0] + ux * u, wall.a[1] + uy * u];
  return stops.slice(1).flatMap((b, i) => {
    const a = stops[i];
    const bottom = Math.max(0, ...cuts.filter(c => a >= c.a && b <= c.b).map(c => c.top));
    // Lintels cover the gap from above. Retain them for side views.
    return bottom >= height || (overhead && bottom > 0) || b - a < 1e-6 ? [] : [{ wall: { ...wall, a: point(a), b: point(b) }, bottom, top: height }];
  });
}

export function visibleChanges<T extends Opening>(changes: T[], time: number | null) {
  if (time === null) return [];
  const active = changes.filter(change => change.time >= 0 && change.time <= time);
  return active.filter(c => !active.some(later => (later.kind === 'breach' && later.widens === c) ||
    (c.kind === 'activity' && later.kind !== 'hatch' && later.kind !== 'activity' && later.floor === c.floor && samePanel(later.wall, c.wall) &&
      Math.abs(later.along - c.along) <= openingExtent(later).radius)));
}

/** The charge is visible before the estimated breach. Never count it as a passage. */
export function pendingCharges(changes: Opening[], time: number | null): WallChange[] {
  if (time === null) return [];
  return changes.filter((c): c is WallChange => c.kind === 'breach' && c.action?.basis === 'device' &&
    c.action.at != null && c.action.at <= time && time < c.time);
}

// The device stays at its projected position even when a jamb clips the opening.
export function chargePoint({ wall, along }: WallChange): Vec2 {
  const { ux, uy } = axis(wall);
  return [wall.a[0] + along * ux, wall.a[1] + along * uy];
}

export function chargeLabel(change: WallChange) {
  const owner = change.action?.owner;
  return [change.action?.label, owner].filter(Boolean).join(' · ');
}

export function openingCenter(change: Opening): Vec2 {
  if (change.kind === 'hatch') return change.hatch.center;
  const { x, y } = openingExtent(change);
  return [x, y];
}

/** A printed partition can have two parallel traces (Clubhouse 2F).
 * Group nearby estimates for the count only. Keep each panel's own
 * evidence time, jump target and cut, including during a rewind. */
export function passageCount(changes: Opening[]) {
  const faces: WallChange[] = [];
  let hatches = 0;
  for (const change of changes) {
    if (change.source === 'marked' || change.kind === 'activity') continue;
    if (change.kind === 'hatch') { hatches++; continue; }
    const first = change.widens ?? change;
    const [x, y] = openingCenter(first);
    const { ux, uy } = axis(first.wall);
    const duplicate = faces.some(other => {
      if (other === first) return true;
      if (other.floor !== first.floor || other.wall === first.wall) return false;
      const normal = axis(other.wall);
      if (Math.abs(ux * normal.uy - uy * normal.ux) > .05) return false;
      const [ox, oy] = openingCenter(other);
      return Math.hypot(ox - x, oy - y) <= .45;
    });
    if (!duplicate) faces.push(first);
  }
  return hatches + faces.length;
}

// Rebind by the complete span, never by array position after a map rebuild.
export function restoreMarks(map: Map3D, duration: number, raw: unknown): WallChange[] {
  if (map.registration.status !== 'fitted' || !Array.isArray(raw)) return [];
  const marks: WallChange[] = [];
  for (const item of raw) {
    if (!item || item.source !== 'marked' || !['rotate', 'breach', 'destroy'].includes(item.kind) ||
        !Number.isFinite(item.time) || item.time < 0 || item.time > duration || !Number.isFinite(item.along)) continue;
    const schema = floorSchemaVersion(item.floorSchema);
    const floorName = resolveFloorLabel(map.map, item.floor, schema);
    const floor = floorName === null ? undefined : map.floors.find(f => f.name === floorName);
    const walls = floor && softWalls(map, floor).filter(w => JSON.stringify(w) === JSON.stringify(item.wall));
    if (walls?.length !== 1 || item.along < 0 || item.along > axis(walls[0]).length) continue;
    const mark: WallChange = { wall: walls[0], floor: floorName!, time: item.time, kind: item.kind,
      along: item.along, source: 'marked' };
    if (schema >= FLOOR_SCHEMA || floorName !== item.floor) mark.floorSchema = schema >= FLOOR_SCHEMA ? schema : FLOOR_SCHEMA;
    marks.push(mark);
  }
  return marks;
}
