// Fortress Detailed-mode pack. Run from the repo root:
//   node --max-old-space-size=2000 --experimental-strip-types --test ui/scripts/test-pack-fortress.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/fortress/index.ts';
import { placeProp, splitPhantoms } from '../src/aim/theater/quality/props/build.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/fortress.json');
const stairData = load('../../research/map3d/stairs/fortress.json');
const SHEET = [1600, 900];
const project = floor => sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });

/** Pack floors paired with their plan floors. */
const floors = pack.floors.map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = project(floor);
  return { scene, floor, to, placed: scene.props.map(record => ({ record, at: placeProp(record, to) })) };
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

test('each floor is pinned to the sheet it was traced on', t => {
  const absent = [];
  assert.equal(pack.map, map.map);
  assert.deepEqual(floors.map(f => f.scene.source.floor), ['1F', '2F']);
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

test('props stay in their room', () => {
  for (const { scene, floor, placed } of floors) {
    const [[a, , e], [, c, f]] = floor.pixelToWorld;
    for (const { record, at } of placed) {
      // A wall item sits in the wall's thickness, outside the room's inner face: test just in front of it.
      const reach = at.length / 2 + .3;
      const front = [at.centre[0] + Math.cos(at.yaw) * reach, at.centre[1] + Math.sin(at.yaw) * reach];
      for (const [x, y] of record.mount === 'wall' ? [front] : shrunk(at, .2)) {
        const pixel = [(x - e) / a, (y - f) / c];
        assert.ok(inside(pixel, scene.rooms[record.room]), `${scene.source.floor} ${record.id} leaves ${record.room} at ${pixel.map(Math.round)}`);
      }
    }
  }
});

test('floor props stand clear of displayed walls, doors, hatches and stair flights', () => {
  for (const { scene, floor, to } of floors) {
    // Where the renderer draws them: floorScale moves floor props before they are built.
    const placed = drawnFloor(floor, { data: scene }, to, map).props.map(record => ({ record, at: placeProp(record, to) }));
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks, true);
    // Spans the pack declares as drawing artefacts are not walls to stand clear of.
    const phantoms = scene.phantomWalls.map(wall => ({ a: to(wall.a), b: to(wall.b) }));
    const walls = splitPhantoms(shown.walls, phantoms).painted;
    for (const { record, at } of placed) {
      if (record.mount !== 'floor') continue;
      const footprint = shrunk(at, .12);
      for (const wall of walls) assert.ok(!touches(footprint, wall.a, wall.b),
        `${scene.source.floor} ${record.id} crosses a wall ${wall.a} ${wall.b}`);
      for (const door of shown.passages) assert.ok(!touches(footprint, door.a, door.b),
        `${scene.source.floor} ${record.id} blocks a passage ${door.a} ${door.b}`);
      for (const { center: [hx, hy], size: [w, h] } of shown.hatches ?? []) {
        const corners = [[hx - w / 2, hy - h / 2], [hx + w / 2, hy - h / 2], [hx + w / 2, hy + h / 2], [hx - w / 2, hy + h / 2]];
        assert.ok(!corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4])) && !inside([hx, hy], footprint),
          `${scene.source.floor} ${record.id} covers a hatch`);
      }
      if (record.kind === 'railing') continue;
      for (const well of scene.stairwells) for (const { box: [x0, y0, x1, y1] } of well.runs) {
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        assert.ok(!corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4])),
          `${scene.source.floor} ${record.id} stands on stair ${well.id}`);
      }
    }
  }
});

// Printed hatches are checked above (the displayed plan carries the sheet's own squares).
test('floor props leave the courtyard opening clear', () => {
  const { scene, floor, to } = floors[1];
  const holes = scene.voids.map(outline => outline.map(to));
  for (const record of drawnFloor(floor, { data: scene }, to, map).props) {
    // The parapets are the rail around the opening.
    if (record.mount !== 'floor' || record.kind === 'parapet') continue;
    const footprint = shrunk(placeProp(record, to), .12);
    for (const hole of holes) assert.ok(!hole.some((p, i) => touches(footprint, p, hole[(i + 1) % hole.length]))
      && !inside(footprint[0], hole), `${record.id} stands over the opening`);
  }
});

test('wall items have a displayed wall or window behind them', () => {
  for (const { scene, floor, placed } of floors) {
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks, true);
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
        assert.ok(nearest <= .35, `${scene.source.floor} ${record.id} hangs ${nearest.toFixed(2)} m from any wall`);
      }
    }
  }
});

test('sizes are plausible', () => {
  for (const { scene, floor, placed } of floors) {
    for (const { record, at } of placed) {
      const size = [at.length, at.width, record.height];
      const name = `${scene.source.floor} ${record.id} ${size.map(v => v.toFixed(2))}`;
      const spec = SPECS[record.kind];
      if (spec) size.forEach((value, i) => assert.ok(value >= spec.min[i] - .03 && value <= spec.large[i] + .03, name));
      else assert.ok(at.length > .1 && at.width > .1 && at.length < 12 && at.width < 12 && record.height > .1 && record.height <= floor.height, name);
    }
    assert.ok(scene.props.length < 100, scene.source.floor + ' prop budget');
  }
});

/** Compass direction of a prop's front on the sheet (north is up). */
const facing = ({ from, to }) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N';
};

test('the pieces that make a room recognizable face the right way', () => {
  const expected = [
    { 'sitting-divan-west': 'E', 'sitting-divan-north': 'S', 'kitchen-counter': 'N', 'kitchen-hearth': 'W',
      'infirmary-cabinet-east': 'W', 'porch-bench': 'S', 'mess-table-north': 'S' },
    { bed: 'W', 'gallery-parapet-north': 'S', 'gallery-parapet-south': 'N', 'gallery-fountain': 'E',
      'tower-stair-north': 'S', 'games-armchair': 'N' },
  ];
  floors.forEach(({ scene }, i) => {
    for (const [id, direction] of Object.entries(expected[i])) {
      const prop = scene.props.find(entry => entry.id === id);
      assert.ok(prop, `${scene.source.floor} lost ${id}`);
      assert.equal(facing(prop), direction, `${scene.source.floor} ${id}`);
    }
  });
});

// Centres in sheet pixels, read by eye from enlarged, gridded crops of each sheet with nothing drawn
// on them. `a+b` anchors the midpoint of two props that share one outline. One pixel is about 0.25 m.
const ANCHORS = [
  { 'courtyard-fountain': [976, 450], 'banquet-table': [931, 450], 'hammam-slab': [887.5, 526],
    'mess-table-north': [980, 503], 'mess-table-south': [982, 525.5], 'infirmary-bed+infirmary-bed-east': [1017, 520],
    'kitchen-counter': [954.5, 510] },
  { 'commander-desk': [899, 448], bed: [943, 441], 'gallery-parapet-north+gallery-parapet-south': [987.7, 449.7],
    'hammam-dome': [890, 526], 'pool-table': [984, 541], 'lounge-table': [1001.5, 519],
    'games-round-table': [1004, 546], 'briefing-table': [975, 489] },
];

/** Anchored props further than 0.65 m from their outline after `move` is applied to the model. */
function misplaced(i, move = point => point) {
  const { placed, to } = floors[i];
  return Object.entries(ANCHORS[i]).filter(([ids, anchor]) => {
    const found = ids.split('+').map(id => placed.find(p => p.record.id === id));
    if (found.some(entry => !entry)) return true;
    const centre = [0, 1].map(k => found.reduce((sum, entry) => sum + entry.at.centre[k], 0) / found.length);
    const [x, y] = move(centre), [ax, ay] = to(anchor);
    return Math.hypot(x - ax, y - ay) > .65;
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

test('each redrawn stair flight covers its mined cells', () => {
  const flights = blueprintStairs({ ...map, stairs: stairData });
  for (const { scene, floor } of floors) {
    const from = map.floors.indexOf(floor);
    for (const well of scene.stairwells) {
      const covered = flights.filter(flight => flight.from === from && flight.drawFlight)
        .map(flight => 1 - uncoveredColumns(flight, well).length / Math.max(1, flight.columns.length));
      assert.ok(Math.max(0, ...covered) >= .95, `${scene.source.floor} ${well.id}: ${covered}`);
    }
  }
  // The two upper flights in the published cells are roof climbs, drawn as tower stair props.
  assert.deepEqual(floors.map(f => f.scene.stairwells.length), [3, 0]);
});

test('each floor stays inside the triangle budget', () => {
  for (const { scene, placed } of floors) {
    let triangles = 0;
    const count = g => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;
    for (const { record, at } of placed) {
      const prop = new Prop();
      (pack.builders[record.kind] ?? COMMON_BUILDERS[record.kind])(prop,
        { L: at.length, W: at.width, H: record.height, variant: record.variant ?? 0, color: record.color });
      for (const part of [...prop.parts, ...prop.instances]) triangles += count(part.geometry);
      prop.parts.forEach(part => part.geometry.dispose());
    }
    clearShared();
    assert.ok(triangles < 300_000, `${scene.source.floor}: ${triangles}`);
  }
});
