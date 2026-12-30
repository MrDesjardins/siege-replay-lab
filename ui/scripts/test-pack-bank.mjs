// Bank Detailed-mode pack. Run from the repo root:
//   node --max-old-space-size=2048 --experimental-strip-types --test ui/scripts/test-pack-bank.mjs
// Assertions compare numbers, strings and booleans only, so a failure stays small.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/bank/index.ts';
import { placeProp } from '../src/aim/theater/quality/props/build.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { floorMask } from '../src/aim/theater/quality/surfaces/regions.ts';
import { FLOOR_FINISHES } from '../src/aim/theater/quality/surfaces/textures.ts';
import { arrangeFloor } from '../src/aim/theater/quality/placement.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/bank.json');
const stairData = load('../../research/map3d/stairs/bank.json');
const SHEET = [1600, 900];
const project = floor => sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });

/** Pack floors paired with their plan floors. */
const floors = pack.floors.map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = project(floor);
  return { scene, floor, to, placed: scene.props.map(record => ({ record, at: placeProp(record, to) })) };
});

// The curved lobby stair's trim hangs off the stair blocks: no room edge or wall backs it.
const onStair = record => record.kind === 'curvedStairTrim';
// Pillars the sheet cuts at wall height stand on the floor and are `unscaled`: floorScale leaves them.
const cut = record => ['squarePier', 'lobbyColumn'].includes(record.kind);
const standing = record => record.mount === 'floor';
// Phantom segments are stored in sheet pixels; the displayed walls are in metres.
const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .1;
const phantom = (scene, to, id, { a, b }) => scene.phantomWalls.some(w => w.prop === id
  && ((same(to(w.a), a) && same(to(w.b), b)) || (same(to(w.a), b) && same(to(w.b), a))));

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
  assert.equal(floors.map(f => f.scene.source.floor).join(), 'B,1F,2F');
  for (const { scene, floor } of floors) {
    assert.equal(scene.source.image, floor.image);
    assert.equal(scene.source.sheet, floor.sheet);
    assert.equal(scene.source.size.join('x'), '1600x900');
    const bytes = sheetBytes(scene.source.image);
    if (!bytes) { absent.push(scene.source.image); continue; }
    assert.equal(jpegSize(bytes).join('x'), '1600x900');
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

test('published furniture on a traced floor is replaced or suppressed', () => {
  for (const { scene, floor } of floors) {
    const published = detailContent(map.map, floor)?.furniture.map(item => item.id) ?? [];
    const hidden = new Set([...(scene.suppress ?? []), ...scene.props.flatMap(prop => prop.replaces ?? [])]);
    for (const id of published) assert.ok(hidden.has(id), `${scene.source.floor} ${id} would show twice`);
    for (const id of hidden) assert.ok(published.includes(id), `${scene.source.floor} hides unknown id ${id}`);
  }
});

test('props stay in their room', () => {
  for (const { scene, floor, placed } of floors) {
    const [[a, , e], [, c, f]] = floor.pixelToWorld;
    for (const { record, at } of placed) {
      if (onStair(record)) continue;
      // A wall item sits in the wall's thickness, outside the room's inner face: test just in front of it.
      const reach = at.length / 2 + .3;
      const front = [at.centre[0] + Math.cos(at.yaw) * reach, at.centre[1] + Math.sin(at.yaw) * reach];
      for (const [x, y] of record.mount !== 'wall' ? shrunk(at, .2) : [front]) {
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
    for (const { record, at } of placed) {
      if (!standing(record)) continue;
      const footprint = shrunk(at, .12);
      for (const wall of shown.walls) assert.ok(phantom(scene, to, record.id, wall) || !touches(footprint, wall.a, wall.b),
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
      if (record.mount !== 'wall' || onStair(record)) continue;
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
      else assert.ok(at.length > .1 && at.width > .1 && at.length < 12 && at.width < 12 && record.height > .04 && record.height <= floor.height, name);
    }
    // 1F is above the brief's "under 100 if possible": the banking hall repeats columns, planters and papers.
    assert.ok(scene.props.length < 190, scene.source.floor + ' prop budget');
  }
});

test('pillars cut at wall height are drawn at their traced pixels, not moved by floorScale', () => {
  for (const { scene, to } of floors) {
    const drawn = new Map(arrangeFloor(scene, []).props.map(record => [record.id, record]));
    for (const record of scene.props.filter(cut)) {
      assert.ok(record.mount === 'floor' && record.unscaled, record.id + ' is an unscaled floor record');
      const moved = drawn.get(record.id);
      assert.equal(`${moved.from} ${moved.to}`, `${record.from} ${record.to}`, record.id);
    }
    for (const [ids, anchor] of Object.entries(ANCHORS_CUT[scene.source.floor] ?? {})) {
      const { centre } = placeProp(drawn.get(ids), to);
      const [x, y] = to(anchor);
      assert.ok(Math.hypot(centre[0] - x, centre[1] - y) < .3, `${scene.source.floor} ${ids} is drawn off its pillar`);
    }
  }
});

// White cut squares and circles, read from enlarged sheet crops.
const ANCHORS_CUT = {
  '1F': { 'porch-column-1': [557.5, 142], 'pier-north-west': [1031, 369], 'pier-south-east': [1102, 436.5], 'lobby-column-2': [510, 413] },
  '2F': { 'atrium-pier-nw': [1055.5, 371.5], 'atrium-pier-ne': [1128.5, 371.5], 'atrium-pier-sw': [1055.5, 442.5] },
};

test('the 2F openings have no floor, the floor beside them does, and nothing stands in them', () => {
  const { scene, floor, to } = floors[2];
  const mask = floorMask(floor.footprint, to, scene, FLOOR_FINISHES);
  const opaque = pixel => {
    const [x, y] = to(pixel), [left, bottom, width, height] = mask.bounds;
    return mask.data[(Math.floor((y - bottom) / height * mask.height) * mask.width
      + Math.floor((x - left) / width * mask.width)) * 4 + 3];
  };
  assert.equal(scene.voids.length, 3);
  // Lobby, atrium, stair strip, main stair; then floor just outside each.
  for (const pixel of [[560, 450], [1090, 405], [1085, 345], [790, 660]]) assert.equal(opaque(pixel), 0, `open at ${pixel}`);
  for (const pixel of [[660, 500], [1090, 470], [1150, 345], [790, 606]]) assert.equal(opaque(pixel), 255, `floor at ${pixel}`);
  for (const record of arrangeFloor(scene, []).props.filter(record => record.mount === 'floor')) {
    const centre = [(record.from[0] + record.to[0]) / 2, (record.from[1] + record.to[1]) / 2];
    // Rails and the atrium pillars stand on an opening's edge, so their centre may sit on the line itself.
    if (record.kind !== 'railing' && !cut(record)) assert.ok(!scene.voids.some(polygon => inside(centre, polygon)), `${record.id} is over an opening`);
  }
});

/** Whether a prop's front points within 45 degrees of a compass direction on the sheet (north is up). */
const faces = ({ from, to }, direction) => {
  const [x, y] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[direction];
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return (dx * x + dy * y) / (Math.hypot(dx, dy) || 1) > .7;
};

test('the pieces that make a room recognizable face the right way', () => {
  const expected = [
    { 'vault-table-west': 'S', 'vault-door': 'S', 'truck-south': 'N', 'gold-rack-north': 'W', 'server-rack-1': 'W',
      'cctv-console': 'W' },
    { 'atms-west': 'S', 'info-desk': 'S', 'square-sofa': 'E', 'loan-settee': 'E', 'loan-sideboard': 'N',
      'staff-counter': 'W', 'pod-west-north': 'N', 'pod-west-south': 'S', 'office-sofa': 'W', switchboard: 'W' },
    { 'lounge-sofa-west': 'E', 'lounge-sofa-south': 'W', 'ceo-desk': 'E', 'ceo-chair': 'W', 'meeting-chair-n1': 'S',
      'meeting-chair-s1': 'N', 'front-counter-leg': 'W', 'front-counter-arm': 'N' },
  ];
  floors.forEach(({ scene }, i) => {
    for (const [id, direction] of Object.entries(expected[i])) {
      const prop = scene.props.find(entry => entry.id === id);
      assert.ok(prop, `${scene.source.floor} lost ${id}`);
      assert.ok(faces(prop, direction), `${scene.source.floor} ${id} should face ${direction}`);
    }
  });
});

// Centres in sheet pixels, read by eye from enlarged crops of each sheet with nothing drawn on them.
// `a+b` anchors the midpoint of two props that share one outline.
const ANCHORS = [
  { 'vault-table-west': [681.5, 389], 'vault-table-east': [744, 389], 'gold-rack-north+gold-rack-south': [945.5, 377.5],
    'server-bank-west+server-bank-east': [1092.5, 440], 'truck-north': [693, 680], 'truck-south': [792, 763],
    'column-west': [605, 749], 'column-east': [834, 750] },
  { 'atms-west': [565, 193], 'atms-east': [690, 193], 'atms-corner': [746, 191], 'lobby-column-2': [510, 413],
    'colonnade-4': [669, 346], 'info-desk': [625, 310], 'bench-north-east': [751, 289], 'bench-south-west': [500, 456],
    'office-table': [833, 366], 'office-sofa': [799, 498], 'archive-rack-1': [952, 362], 'archive-rack-3': [952, 450],
    'admin-desk': [895, 524], 'pier-north-west': [1031, 368], 'pier-south-east': [1102, 437], 'square-crate': [1067, 446],
    switchboard: [1191, 501], 'staff-table': [1049, 618], 'pod-west-north': [869, 649], 'pod-east-south': [932, 666],
    'loan-desk': [595, 582], 'loan-sideboard': [547, 615] },
  { 'lounge-sofa-west': [812, 412], 'lounge-sofa-south': [840, 464], 'lounge-table': [851, 396], 'ceo-desk+ceo-desk-end': [946, 398],
    'ceo-sofa-south': [910, 442], 'meeting-table': [819, 521], 'stock-desk-west+stock-desk-mid': [894, 678],
    'stock-desk-east': [935, 678], 'front-counter-leg': [732, 464], 'hall-rose-west': [655, 502],
    'hall-rose-mid': [783.5, 589], 'atrium-rose': [1134, 351.5], 'atrium-pier-nw': [1055, 372],
    'atrium-bench-west': [1033, 404] },
];

/** Anchored props further than 0.6 m from their outline after `move` is applied to the model. */
function misplaced(i, move = point => point) {
  const { placed, to } = floors[i];
  return Object.entries(ANCHORS[i]).filter(([ids, anchor]) => {
    const found = ids.split('+').map(id => placed.find(p => p.record.id === id));
    if (found.some(entry => !entry)) return true;
    const centre = [0, 1].map(k => found.reduce((sum, entry) => sum + entry.at.centre[k], 0) / found.length);
    const [x, y] = move(centre), [ax, ay] = to(anchor);
    return Math.hypot(x - ax, y - ay) > .6;
  }).map(([id]) => id);
}

test('anchored props sit on their sheet outlines, and a shifted or mirrored model does not', () => {
  floors.forEach(({ floor }, i) => {
    const name = floor.name;
    assert.equal(misplaced(i).join(), '', name);
    const xs = floor.footprint.map(p => p[0]), ys = floor.footprint.map(p => p[1]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const wrong = {
      east: ([x, y]) => [x + 1, y], west: ([x, y]) => [x - 1, y], north: ([x, y]) => [x, y + 1], south: ([x, y]) => [x, y - 1],
      mirroredEastWest: ([x, y]) => [2 * mx - x, y], mirroredNorthSouth: ([x, y]) => [x, 2 * my - y],
    };
    for (const [label, move] of Object.entries(wrong)) assert.ok(misplaced(i, move).length > 0, `${name} ${label} passed`);
  });
});

test('every drawn stair flight is redrawn, and each redrawn one covers its mined cells', () => {
  const flights = blueprintStairs({ ...map, stairs: stairData });
  const coverage = (flight, well) => 1 - uncoveredColumns(flight, well).length / Math.max(1, flight.columns.length);
  for (const { scene, floor } of floors) {
    const from = map.floors.indexOf(floor);
    const drawn = flights.filter(flight => flight.from === from && flight.drawFlight);
    for (const well of scene.stairwells) {
      const best = Math.max(0, ...drawn.map(flight => coverage(flight, well)));
      assert.ok(best >= .95, `${scene.source.floor} ${well.id}: ${best.toFixed(3)}`);
    }
    for (const flight of drawn) {
      assert.ok(scene.stairwells.some(well => coverage(flight, well) >= .95), `${scene.source.floor} leaves a flight unbuilt`);
    }
  }
  assert.equal(floors.map(f => f.scene.stairwells.length).join(), '2,2,0');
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
