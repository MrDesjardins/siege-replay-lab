// Lair Detailed-mode pack. Run from the repo root:
//   node --experimental-strip-types --test ui/scripts/test-pack-lair.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/lair/index.ts';
import { arrangeFloor, sheetWalls } from '../src/aim/theater/quality/placement.ts';
import { displayedWalls } from '../src/aim/theater/quality/scene.ts';
import { placeProp } from '../src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/lair.json');
const stairData = load('../../research/map3d/stairs/lair.json');
const SHEET = [1600, 900];
const project = floor => sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });

/** Pack floors paired with their plan floors. `placed` is where the renderer puts each prop. */
const floors = pack.floors.map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = project(floor);
  const drawn = arrangeFloor(scene, sheetWalls(to, displayedWalls(map, floor)));
  const place = records => records.map(record => ({ record, at: placeProp(record, to) }));
  return { scene, floor, to, drawn, placed: place(drawn.props), traced: place(scene.props) };
});

/** Width and height from a JPEG's frame header. */
function jpegSize(bytes) {
  for (let i = 2; i < bytes.length;) {
    const marker = bytes[i + 1], length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + length;
  }
  throw Error('No JPEG frame');
}

const inside = ([x, y], polygon) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) hit = !hit;
  }
  return hit;
};
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segmentDistance = ([x, y], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
const segmentsCross = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
const touches = (polygon, a, b) => inside(a, polygon) || inside(b, polygon)
  || polygon.some((p, i) => segmentsCross(p, polygon[(i + 1) % polygon.length], a, b));
/** The footprint pulled in by `by` metres on every side, so flush contact passes. */
const shrunk = ({ centre, yaw, length, width }, by) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const l = Math.max(.01, length / 2 - by), w = Math.max(.01, width / 2 - by);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) =>
    [centre[0] + i * l * c - j * w * s, centre[1] + i * l * s + j * w * c]);
};
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const shownPlan = floor => displayedPlan(map, floor,
  detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [], true).shown;

test('each floor is pinned to the sheet it was traced on', t => {
  const absent = [];
  assert.equal(pack.map, map.map);
  assert.deepEqual(floors.map(f => f.scene.source.floor), ['B', '1F', '2F']);
  for (const { scene, floor } of floors) {
    assert.equal(scene.source.image, floor.image);
    assert.equal(scene.source.sheet, floor.sheet);
    assert.deepEqual(scene.source.size, SHEET);
    const bytes = sheetBytes(scene.source.image);
    if (!bytes) { absent.push(scene.source.image); continue; }
    assert.deepEqual(jpegSize(bytes), SHEET);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), scene.source.sha256, scene.source.image);
  }
  skipAbsent(t, absent);
});

test('ids, rooms and kinds are consistent', () => {
  for (const key of Object.keys(pack.builders)) assert.ok(!(key in COMMON_BUILDERS), `${key} repeats a CommonKind`);
  for (const { scene } of floors) {
    const ids = [...scene.props, ...scene.textiles].map(item => item.id);
    assert.equal(new Set(ids).size, ids.length, scene.source.floor + ' repeats an id');
    for (const item of [...scene.props, ...scene.textiles, ...scene.regions, ...scene.walls]) {
      assert.ok(scene.rooms[item.room], `${item.id ?? item.finish} names an unknown room ${item.room}`);
    }
    for (const prop of scene.props) assert.ok(pack.builders[prop.kind] ?? COMMON_BUILDERS[prop.kind], `${prop.id}: unknown kind ${prop.kind}`);
    for (const room of Object.keys(scene.rooms)) {
      assert.ok(scene.regions.some(r => r.room === room), `${scene.source.floor} ${room} has no floor finish`);
      assert.ok(scene.walls.some(w => w.room === room), `${scene.source.floor} ${room} has no wall finish`);
    }
  }
});

test('every published Lair furniture id is replaced or suppressed', () => {
  for (const { scene, floor } of floors) {
    const published = (detailContent(map.map, floor)?.furniture ?? []).map(item => item.id).sort();
    const handled = [...scene.props.flatMap(prop => prop.replaces ?? []), ...scene.suppress ?? []].sort();
    assert.deepEqual(handled, published, scene.source.floor);
  }
});

test('props stay in their room', () => {
  const bad = [];
  for (const { scene, floor, placed } of floors) {
    const [[a, , e], [, c, f]] = floor.pixelToWorld;
    for (const { record, at } of placed) {
      // A wall item sits in the wall's thickness, outside the room's inner face: test just in front of it.
      const reach = at.length / 2 + .3;
      const front = [at.centre[0] + Math.cos(at.yaw) * reach, at.centre[1] + Math.sin(at.yaw) * reach];
      for (const [x, y] of record.mount === 'wall' ? [front] : shrunk(at, .2)) {
        const pixel = [(x - e) / a, (y - f) / c];
        if (!inside(pixel, scene.rooms[record.room])) {
          bad.push(`${scene.source.floor} ${record.id} leaves ${record.room} at ${pixel.map(Math.round)}`);
          break;
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('floor props stand clear of displayed walls, doors, hatches and stair flights', () => {
  const bad = [];
  let hatches = 0;
  for (const { scene, floor, placed } of floors) {
    const shown = shownPlan(floor);
    hatches += shown.hatches?.length ?? 0;
    for (const { record, at } of placed) {
      if (record.mount !== 'floor') continue;
      const footprint = shrunk(at, .12);
      const name = `${scene.source.floor} ${record.id}`;
      const unpainted = scene.phantomWalls.filter(entry => entry.prop === record.id);
      const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .6;
      for (const wall of shown.walls) {
        if (unpainted.some(entry => near(project(floor)(entry.a), wall.a) && near(project(floor)(entry.b), wall.b))) continue;
        if (touches(footprint, wall.a, wall.b)) bad.push(`${name} crosses a wall ${wall.a} ${wall.b}`);
      }
      for (const door of shown.passages) if (touches(footprint, door.a, door.b)) bad.push(`${name} blocks a passage ${door.a} ${door.b}`);
      for (const { center: [hx, hy], size: [w, h] } of shown.hatches ?? []) {
        const corners = rect(hx - w / 2, hy - h / 2, hx + w / 2, hy + h / 2);
        if (corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4])) || inside([hx, hy], footprint)) {
          bad.push(`${name} covers the hatch at ${hx},${hy}`);
        }
      }
      if (record.kind === 'railing') continue;
      for (const well of scene.stairwells) for (const { box } of well.runs) {
        const corners = rect(...box);
        if (corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4]))) bad.push(`${name} stands on stair ${well.id}`);
      }
    }
  }
  assert.ok(hatches >= 5, 'the hatch check saw no hatches');
  assert.deepEqual(bad, []);
});

test('wall items have a displayed wall or window behind them', () => {
  const bad = [];
  for (const { scene, floor, placed } of floors) {
    const shown = shownPlan(floor);
    const spans = [...shown.walls, ...shown.windows];
    const gap = (p, { a, b }) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    for (const { record, at } of placed) {
      if (record.mount !== 'wall') continue;
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      for (const side of [-.4, 0, .4]) {
        const back = [at.centre[0] - c * at.length / 2 - s * side * at.width, at.centre[1] - s * at.length / 2 + c * side * at.width];
        const nearest = Math.min(...spans.map(span => gap(back, span)));
        if (nearest > .35) {
          bad.push(`${scene.source.floor} ${record.id} hangs ${nearest.toFixed(2)} m from any wall`);
          break;
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('sizes are plausible', () => {
  const bad = [];
  for (const { scene, floor, placed } of floors) {
    for (const { record, at } of placed) {
      const size = [at.length, at.width, record.height];
      const name = `${scene.source.floor} ${record.id} ${record.kind} ${size.map(v => v.toFixed(2))}`;
      const spec = SPECS[record.kind];
      if (spec) {
        if (size.some((value, i) => value < spec.min[i] - .03 || value > spec.large[i] + .03)) {
          bad.push(`${name} outside ${spec.min} .. ${spec.large}`);
        }
      } else if (!(at.length > .1 && at.width > .1 && at.length < 12 && at.width < 12 && record.height > .1 && record.height <= floor.height)) {
        bad.push(name);
      }
    }
    // Floor B is three buildings wide (bunker, dock and canal), so its budget is a little higher.
    assert.ok(scene.props.length <= (scene.source.floor === 'B' ? 110 : 100), scene.source.floor + ' prop budget');
  }
  assert.deepEqual(bad, []);
});

/** Compass direction of a prop's front on the sheet (north is up). */
const facing = ({ from, to }) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N';
};

test('the pieces that make a room recognizable face the right way', () => {
  const expected = [
    { rocket: 'W', 'boat-west': 'W', 'boat-east': 'W', 'support-console': 'E', 'lab-fume-hood': 'N' },
    { 'armory-rack-west': 'E', 'armory-rack-north': 'S', 'cctv-screens': 'W' },
    { 'bath-shower': 'W' },
  ];
  floors.forEach(({ scene }, i) => {
    for (const [id, direction] of Object.entries(expected[i])) {
      const prop = scene.props.find(entry => entry.id === id);
      assert.ok(prop, `${scene.source.floor} lost ${id}`);
      assert.equal(facing(prop), direction, `${scene.source.floor} ${id}`);
    }
  });
});

// Centres in sheet pixels, read from enlarged crops of each sheet. The data keeps these
// drawn pixels; floorScale moves them only when rendering.
const ANCHORS = [
  { 'filter-tank-b': [859.7, 460.7], 'chair-nw': [886.3, 487.3], 'lab-fume-hood': [925, 518.5],
    rocket: [1002.5, 547.5], 'machine-pit': [1071, 528], switchgear: [990.7, 445.4], 'boat-west': [1155, 529.5], 'store-container-west': [1164.5, 451] },
  { 'armory-rack-west': [847.9, 501.8], 'med-cot-middle': [924.4, 489.7], 'briefing-pillar': [976.1, 464],
    'green-pillar': [963, 417.5], 'yard-container-a': [936, 644], 'bunk-north': [1053, 448.5], 'wm-beam-south': [870.7, 543.5] },
  { 'oper-table': [874, 550.9], 'bath-vanity': [1001.6, 573.2], 'deck-unit': [1080, 522], 'rack-wall-north': [1026, 517] },
];

/** Anchored props further than 0.6 m from their outline after `move` is applied to the model. */
function misplaced(i, move = point => point) {
  const { traced, to } = floors[i];
  return Object.entries(ANCHORS[i]).filter(([id, anchor]) => {
    const found = traced.find(p => p.record.id === id);
    if (!found) return true;
    const [x, y] = move(found.at.centre), [ax, ay] = to(anchor);
    return Math.hypot(x - ax, y - ay) > .6;
  }).map(([id]) => id);
}

test('anchored props sit on their sheet outlines, and a shifted or mirrored model does not', () => {
  floors.forEach(({ floor }, i) => {
    const name = floor.name;
    assert.deepEqual(misplaced(i), [], name);
    const xs = floor.footprint.map(p => p[0]), ys = floor.footprint.map(p => p[1]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const wrong = {
      east: ([x, y]) => [x + 1, y], west: ([x, y]) => [x - 1, y], north: ([x, y]) => [x, y + 1], south: ([x, y]) => [x, y - 1],
      mirroredEastWest: ([x, y]) => [2 * mx - x, y], mirroredNorthSouth: ([x, y]) => [x, 2 * my - y],
    };
    for (const [label, move] of Object.entries(wrong)) assert.ok(misplaced(i, move).length > 0, `${name} ${label} passed`);
  });
});

test('wall dressing clears windows, passages and breakable walls', () => {
  const bad = [];
  for (const { scene, floor, to, traced } of floors) {
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks, true);
    const open = [...shown.windows ?? [], ...shown.passages, ...shown.walls.filter(w => w.kind !== 'solid')];
    for (const { record, at } of traced.filter(p => p.record.id.startsWith('dress-'))) {
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) =>
        [at.centre[0] + i * c * at.length / 2 - j * s * at.width / 2, at.centre[1] + i * s * at.length / 2 + j * c * at.width / 2]);
      for (const span of open) {
        const gap = Math.min(...corners.map(p => segmentDistance(p, span.a, span.b)));
        if (gap < .3) bad.push(`${scene.source.floor} ${record.id} is ${gap.toFixed(2)} m from a ${span.kind ?? 'window or passage'}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('no floor prop or textile lies over an opening', () => {
  const bad = [];
  for (const { scene, to, drawn } of floors) {
    for (const hole of (scene.voids ?? []).map(polygon => polygon.map(to))) {
      const over = polygon => polygon.some((p, i) => inside(p, hole) || hole.some((q, j) =>
        segmentsCross(p, polygon[(i + 1) % polygon.length], q, hole[(j + 1) % hole.length]))) || hole.some(q => inside(q, polygon));
      for (const record of drawn.props.filter(r => r.mount === 'floor')) {
        if (over(shrunk(placeProp(record, to), .02))) bad.push(`${scene.source.floor} ${record.id} over an opening`);
      }
      for (const textile of drawn.textiles) if (over(textile.polygon.map(to))) bad.push(`${scene.source.floor} ${textile.id} over an opening`);
    }
  }
  assert.deepEqual(bad, []);
});

// Where the lab islands were drawn before they became `unscaled`, in sheet pixels.
const ISLANDS = { 'lab-west-shelf': [930.9, 494.5], 'lab-west-bench': [937.5, 494.55], 'lab-gas-bench': [956.2, 494.75],
  'lab-bank-east': [963.4, 494.5], 'lab-middle-strip': [948.15, 494.5] };

test('the lab islands are stored at their sheet pixels and floorScale does not move them', () => {
  const scene = floors[0].scene, drawn = arrangeFloor(scene, []);
  assert.ok(scene.floorScale > 1, 'the floor is scaled');
  const centre = record => (record.polygon ?? [record.from, record.to])
    .reduce((sum, p, i, all) => [sum[0] + p[0] / all.length, sum[1] + p[1] / all.length], [0, 0]);
  for (const [id, [x, y]] of Object.entries(ISLANDS)) {
    const find = floor => [...floor.props, ...floor.textiles].find(record => record.id === id);
    const [dx, dy] = centre(find(drawn));
    assert.ok(Math.hypot(dx - x, dy - y) < .05, `${id} drawn at ${dx}, ${dy}`);
    assert.ok(find(scene).unscaled, `${id} is unscaled`);
  }
});

test('rooms outside the published footprint are painted through extraFloor, and only openings are cut', () => {
  const unpainted = [];
  for (const { scene, floor, to } of floors) {
    const painted = [floor.footprint, ...(scene.extraFloor ?? []).map(polygon => polygon.map(to))];
    for (const [room, outline] of Object.entries(scene.rooms)) {
      const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
      let all = 0, bare = 0;
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 2) {
        if (!inside([x, y], outline)) continue;
        all++;
        if (!painted.some(polygon => inside(to([x, y]), polygon))) bare++;
      }
      if (bare > all * .5) unpainted.push(`${scene.source.floor} ${room}`);
    }
  }
  assert.deepEqual(unpainted, []);
  assert.deepEqual(floors.map(f => (f.scene.voids ?? []).length), [0, 2, 4]);
});

test('every drawn mined flight has a redrawn stairwell or a phantom entry on its starting floor', () => {
  const flights = blueprintStairs({ ...map, stairs: stairData });
  const covers = (flight, well) => 1 - uncoveredColumns(flight, well).length / Math.max(1, flight.columns.length);
  for (const flight of flights.filter(f => f.drawFlight)) {
    const entry = floors.find(f => map.floors.indexOf(f.floor) === flight.from);
    assert.ok(entry, `no pack floor for a flight from ${flight.from}`);
    const best = Math.max(0, ...entry.scene.stairwells.map(well => covers(flight, well)));
    const hidden = (entry.scene.phantomStairs ?? []).map(polygon => polygon.map(entry.to));
    const unpainted = flight.columns.filter(c => hidden.some(polygon => inside([c.x, c.y], polygon))).length;
    assert.ok(Math.max(best, unpainted / flight.columns.length) >= .95, `${entry.scene.source.floor} flight at ${flight.columns[0].x},${flight.columns[0].y}: ${best.toFixed(3)}`);
  }
  for (const { scene, floor } of floors) {
    for (const well of scene.stairwells) {
      const from = map.floors.indexOf(floor);
      assert.ok(flights.some(f => f.drawFlight && f.from === from && covers(f, well) >= .95), `${well.id} matches no flight`);
    }
  }
  assert.deepEqual(floors.map(f => f.scene.stairwells.length), [4, 5, 0]);
});

test('each floor stays inside the triangle budget', () => {
  for (const { scene, placed } of floors) {
    let triangles = 0;
    const count = g => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;
    for (const { record, at } of placed) {
      const prop = new Prop();
      (pack.builders[record.kind] ?? COMMON_BUILDERS[record.kind])(prop,
        { L: at.length, W: at.width, H: record.height, variant: record.variant ?? 0 });
      for (const part of [...prop.parts, ...prop.instances]) triangles += count(part.geometry);
      prop.parts.forEach(part => part.geometry.dispose());
    }
    clearShared();
    assert.ok(triangles < 300_000, `${scene.source.floor}: ${triangles}`);
  }
});
