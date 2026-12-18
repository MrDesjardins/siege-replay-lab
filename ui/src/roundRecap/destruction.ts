import type { Map3D, Map3DFloor, Map3DWall, Vec2 } from '../aim/types';
import { reviewedPlan } from '../aim/theater/reviewedPlan.ts';
import { blueprintStairs, coastlineBalcony, overlaps, stairOpenings } from '../aim/theater/mapSurfaces.ts';
import { detailContent } from '../aim/theater/details/registry.ts';
import { sheetHatches } from '../aim/theater/sheetHatches.ts';
import { pointInPolygon, suppressFloor } from '../aim/theater/details/filter.ts';
import type { RecapPlayer, RecapRound } from './model';

export type DamageKind = 'rotate' | 'breach' | 'destroy';
export interface WallChange {
  wall: Map3DWall;
  floor: string;
  time: number;
  along: number;
  kind: DamageKind | 'activity';
  source: 'marked' | 'crossings' | 'prep';
  /** A nearby preparation cue corroborated by a later traversal. */
  prep?: WallChange;
  /** Previous estimate covered by a later width update. */
  widens?: WallChange;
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

function axis(wall: Pick<Map3DWall, 'a' | 'b'>) {
  const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1];
  const length = Math.hypot(dx, dy);
  return { length, ux: dx / (length || 1), uy: dy / (length || 1) };
}

function softWalls(map: Map3D, floor: Map3DFloor) {
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  const balcony = coastlineBalcony(map, floor);
  const shown = reviewedPlan(map, floor, suppressFloor(floor, masks));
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
  along: number, direction: number) {
  const { length, ux, uy } = axis(wall);
  const [x, y] = wall.a;
  const depth = wall.thickness / 2 + .12;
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
        if (at < .55 || at > length - .55 || Math.abs(at - along) > .42) return false;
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
    const shown = { ...floor, ...reviewedPlan(map, floor, suppressFloor(floor, masks)) };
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

// A traversal is evidence of a possible passage, never a destruction timestamp.
// Wait for a second distinct track to clear the same interior part of the panel.
export function crossingEstimates(map: Map3D | null, round: RecapRound, cues: WallChange[] = []): WallChange[] {
  if (map?.registration.status !== 'fitted') return [];
  const changes: WallChange[] = [];
  for (const floor of map.floors) {
    const band = floor.zBand;
    if (!band || floor.name === 'Roof') continue;
    const walls = softWalls(map, floor);
    const floorCues = cues.filter(c => c.floor === floor.name);
    for (const wall of walls) {
      const { length, ux, uy } = axis(wall);
      if (!(length >= 1.5)) continue;
      const [x, y] = wall.a;
      const clears = Math.max(0.38, wall.thickness / 2 + 0.18);
      const crossings: { name: string; along: number; time: number; prep?: WallChange }[] = [];
      for (const { name, track } of round.players) {
        if (!name) continue;
        const end = Math.min(round.duration, round.deaths.get(name) ?? Infinity);
        let start = -1, previous = 0, along: number | null = null;
        for (let i = 0; i < track.length; i++) {
          const [t, px, py, z] = track[i];
          if (t > end) break;
          if (!Number.isFinite(t + px + py + z) || t < 0 || z < band[0] || z >= band[1] || Math.abs(z - floor.zBase) > 0.5) {
            start = -1;
            continue;
          }
          const d = (py - y) * ux - (px - x) * uy;
          const u = (px - x) * ux + (py - y) * uy;
          const inside = u >= .35 && u <= length - .35;
          if (Math.abs(d) > 2 || u < 0 || u > length || (!inside && Math.abs(d) < clears)) {
            start = -1;
            continue;
          }
          if (start >= 0) {
            const [pt, ax, ay] = track[i - 1];
            if (t - pt > 0.32 || t <= pt || t - track[start][0] > 1.2 ||
                Math.abs(z - track[start][3]) > 0.32 || Math.hypot(px - ax, py - ay) > 6.5 * (t - pt) + 0.03) start = -1;
          }
          if (start >= 0 && previous * d <= 0 && d !== previous) {
            const [, ax, ay] = track[i - 1];
            const before = (ax - x) * ux + (ay - y) * uy;
            along = before + (u - before) * previous / (previous - d);
          }
          if (Math.abs(d) >= clears) {
            if (start >= 0 && along !== null && along >= 0.65 && along <= length - 0.65) {
              const [began, sx, sy] = track[start];
              if (((sy - y) * ux - (sx - x) * uy) * d < 0 && throughPanel(track, start, i, wall, along, Math.sign(d))) {
                // A coarse sample can already be turning away beyond the
                // face. Only accept a marginal exit with independent prep
                // support well inside the estimated 60 cm half-width.
                const at = along;
                const prep = floorCues.find(c => samePanel(c.wall,wall) && c.time <= began && Math.abs(c.along - at) <= .4);
                if (inside || prep) crossings.push({ name, along, time: t, prep });
              }
            }
            start = inside ? i : -1;
            along = null;
          }
          previous = d;
        }
      }
      crossings.sort((a, b) => a.time - b.time);
      // Each local pair supports its own opening. Widen only after a second
      // independent pair uses another lane, never using future crossings.
      const lanes: WallChange[] = [];
      const pending: typeof crossings = [];
      for (const hit of crossings) {
        if (lanes.some(c => Math.abs(c.along - hit.along) <= (c.kind === 'rotate' ? .6 : 1.05))) continue;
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
        const neighbor = lanes.find(c => c.kind === 'rotate' && Math.abs(c.along - along) <= 1.25);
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
    for (const hatch of suppressFloor({ ...floor, hatches: sheetHatches(map, floor) }, masks).hatches) {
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
  return [...cues, ...crossingEstimates(map, round, cues), ...hatchEstimates(map, round)].sort((a,b) => a.time-b.time);
}

export function openingExtent({ wall, kind, along, widens }: WallChange) {
  const { length, ux, uy } = axis(wall);
  // A later width estimate must never seal part of the earlier opening.
  const breachRadius = widens ? Math.max(1.05, .6 + Math.abs(widens.along - along)) : 1.05;
  const radius = kind === 'activity' ? .25 : kind === 'rotate' ? .6 : kind === 'breach' ? breachRadius : length;
  const a = Math.max(0, along - radius), b = Math.min(length, along + radius);
  return { x: wall.a[0] + ux * (a + b) / 2, y: wall.a[1] + uy * (a + b) / 2,
    angle: Math.atan2(uy, ux), width: b - a, radius };
}

/** Build a union of openings in wall-local metres. Preserve both ends, even on diagonals. */
export function splitPanels(wall: Map3DWall, height: number, changes: WallChange[]): WallPanel[] {
  const intact = [{ wall, bottom: 0, top: height }];
  if (wall.kind !== 'breakable') return intact;
  const { length, ux, uy } = axis(wall);
  const active = changes.filter(change => change.kind !== 'activity' && change.wall === wall && change.along >= 0 && change.along <= length);
  if (!active.length) return intact;
  if (active.some(change => change.kind === 'destroy')) return [];
  const cuts = active.flatMap(change => {
    const { along, kind } = change;
    const { radius } = openingExtent(change);
    const top = kind === 'rotate' ? 1.45 : 2.05;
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
    return bottom >= height || b - a < 1e-6 ? [] : [{ wall: { ...wall, a: point(a), b: point(b) }, bottom, top: height }];
  });
}

export function visibleChanges<T extends Opening>(changes: T[], time: number | null) {
  if (time === null) return [];
  const active = changes.filter(change => change.time >= 0 && change.time <= time);
  return active.filter(c => !active.some(later => (later.kind === 'breach' && later.widens === c) ||
    (c.kind === 'activity' && later.kind !== 'hatch' && later.kind !== 'activity' && later.floor === c.floor && samePanel(later.wall, c.wall) &&
      Math.abs(later.along - c.along) <= openingExtent(later).radius)));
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
    const floor = map.floors.find(f => f.name === item.floor);
    const walls = floor && softWalls(map, floor).filter(w => JSON.stringify(w) === JSON.stringify(item.wall));
    if (walls?.length !== 1 || item.along < 0 || item.along > axis(walls[0]).length) continue;
    marks.push({ wall: walls[0], floor: item.floor, time: item.time, kind: item.kind, along: item.along, source: 'marked' });
  }
  return marks;
}
