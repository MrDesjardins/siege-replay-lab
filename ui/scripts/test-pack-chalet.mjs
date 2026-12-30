// Chalet 1F and 2F Detailed floors. The basement has its own test (test-chalet-props.mjs). From the repo root:
//   node --max-old-space-size=2000 --experimental-strip-types --test ui/scripts/test-pack-chalet.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/chalet/index.ts';
import { floor1 } from '../src/aim/theater/quality/maps/chalet/floor-1f.ts';
import { floor2 } from '../src/aim/theater/quality/maps/chalet/floor-2f.ts';
import { LODGE_BUILDERS } from '../src/aim/theater/quality/maps/chalet/lodge.ts';
import { placeProp } from '../src/aim/theater/quality/props/build.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { treads, uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/chalet.json');
const stairData = load('../../research/map3d/stairs/chalet.json');
const SHEET = [1600, 900];
const BUILDERS = { ...pack.builders, ...LODGE_BUILDERS };
const flights = blueprintStairs({ ...map, stairs: stairData });

const floors = [floor1, floor2].map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  const { shown } = displayedPlan(map, floor, masks, true);
  // As drawn: floorScale moves floor things outward before they are built.
  const drawn = drawnFloor(floor, { data: scene }, to, map);
  const [[a, , e], [, c, f]] = floor.pixelToWorld;
  return {
    scene, floor, to, shown, drawn, name: floor.name, index: map.floors.indexOf(floor),
    pixel: ([x, y]) => [(x - e) / a, (y - f) / c],
    traced: scene.props.map(record => ({ record, at: placeProp(record, to) })),
    placed: drawn.props.map(record => ({ record, at: placeProp(record, to) })),
  };
});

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
const toSegment = ([px, py], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
};
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segmentsCross = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
const touches = (polygon, a, b) => inside(a, polygon) || inside(b, polygon)
  || polygon.some((p, i) => segmentsCross(p, polygon[(i + 1) % polygon.length], a, b));
const shrunk = ({ centre, yaw, length, width }, by) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const l = Math.max(.01, length / 2 - by), w = Math.max(.01, width / 2 - by);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) =>
    [centre[0] + i * l * c - j * w * s, centre[1] + i * l * s + j * w * c]);
};
const corners = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const overlapsBox = (polygon, box) => box.some((p, i) => touches(polygon, p, box[(i + 1) % 4]))
  || polygon.every(p => inside(p, box));

test('1F and 2F are pinned to the sheets they were traced on', t => {
  const absent = [];
  assert.equal(pack.map, map.map);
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
  for (const key of Object.keys(LODGE_BUILDERS)) assert.ok(!(key in COMMON_BUILDERS), `${key} repeats a CommonKind`);
  for (const { scene, name } of floors) {
    const ids = [...scene.props, ...scene.textiles].map(item => item.id);
    assert.equal(new Set(ids).size, ids.length, name + ' repeats an id');
    for (const item of [...scene.props, ...scene.textiles, ...scene.regions, ...scene.walls]) {
      assert.ok(scene.rooms[item.room], `${item.id ?? item.finish} names an unknown room ${item.room}`);
    }
    for (const prop of scene.props) assert.ok(BUILDERS[prop.kind] ?? COMMON_BUILDERS[prop.kind], `${prop.id}: unknown kind ${prop.kind}`);
    for (const wall of scene.phantomWalls) {
      assert.ok(scene.props.some(prop => prop.id === wall.prop), `${name}: phantom wall has no replacement prop ${wall.prop}`);
    }
    for (const room of Object.keys(scene.rooms)) {
      assert.ok(scene.regions.some(r => r.room === room), `${name} ${room} has no floor finish`);
      assert.ok(scene.walls.some(w => w.room === room), `${name} ${room} has no wall finish`);
      assert.ok(scene.props.some(p => p.room === room) || scene.textiles.some(p => p.room === room)
        || EMPTY_ON_THE_SHEET[name]?.includes(room), `${name} ${room} is empty`);
    }
  }
});

/** Rooms where the sheet draws nothing to model. */
const EMPTY_ON_THE_SHEET = { '2F': ['closet'] };

test('every published furniture shape is replaced once', () => {
  for (const { scene, floor, name } of floors) {
    const published = detailContent(map.map, floor)?.furniture.map(item => item.id) ?? [];
    const replaced = [...scene.props.flatMap(record => record.replaces ?? []), ...scene.suppress ?? []];
    assert.deepEqual([...replaced].sort(), [...published].sort(), name);
  }
});

test('props stay in their room', () => {
  const problems = [];
  for (const { scene, name, to, placed } of floors) {
    const rooms = Object.fromEntries(Object.entries(scene.rooms).map(([id, polygon]) => [id, polygon.map(to)]));
    for (const { record, at } of placed) {
      // A wall item sits in the wall's thickness, outside the room's inner face: test just in front of it.
      const reach = at.length / 2 + .3;
      const front = [at.centre[0] + Math.cos(at.yaw) * reach, at.centre[1] + Math.sin(at.yaw) * reach];
      for (const point of record.mount === 'wall' ? [front] : shrunk(at, .2)) {
        if (!inside(point, rooms[record.room])) { problems.push(`${name} ${record.id} leaves ${record.room}`); break; }
      }
    }
  }
  assert.deepEqual(problems, []);
});

/** Openings in the drawn wall lines that no door or window record covers. */
function wallGaps({ shown, pixel }) {
  const gaps = [];
  for (const axis of [0, 1]) {
    const lines = [];
    for (const wall of [...shown.walls, ...shown.windows]) {
      const a = pixel(wall.a), b = pixel(wall.b);
      if (Math.abs(a[axis] - b[axis]) > 1.5) continue;
      const at = (a[axis] + b[axis]) / 2;
      let line = lines.find(entry => Math.abs(entry.at - at) < 4);
      if (!line) lines.push(line = { at, spans: [] });
      line.spans.push([Math.min(a[1 - axis], b[1 - axis]), Math.max(a[1 - axis], b[1 - axis])]);
    }
    for (const { at, spans } of lines) {
      spans.sort((p, q) => p[0] - q[0]);
      let end = spans[0][1];
      for (const [start, stop] of spans.slice(1)) {
        if (start - end > 8 && start - end < 48) gaps.push({ axis, at, from: end, to: start });
        end = Math.max(end, stop);
      }
    }
  }
  return gaps;
}

test('floor props stand clear of walls, doors, open gaps, hatches and stair flights', () => {
  const problems = [];
  for (const state of floors) {
    const { scene, name, to, shown, placed, drawn } = state;
    const phantoms = drawn.phantomWalls.map(w => [to(w.a), to(w.b)]);
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .08;
    const painted = shown.walls.filter(w => !phantoms.some(([a, b]) => near(w.a, a) && near(w.b, b) || near(w.a, b) && near(w.b, a)));
    // Doors the sheet marks, plus breaks in the wall lines that carry no door record.
    const doors = [...shown.openings.map(o => [o.a, o.b]), ...wallGaps(state).map(({ axis, at, from, to: end }) => axis
      ? [to([from + 3, at]), to([end - 3, at])] : [to([at, from + 3]), to([at, end - 3])])];
    assert.ok(shown.openings.length >= 11, `${name}: only ${shown.openings.length} door records`);
    for (const { record, at } of placed) {
      if (record.mount !== 'floor') continue;
      const footprint = shrunk(at, .12);
      for (const wall of painted) if (touches(footprint, wall.a, wall.b)) problems.push(`${name} ${record.id} crosses wall ${JSON.stringify([state.pixel(wall.a), state.pixel(wall.b)])}`);
      for (const [a, b] of doors) {
        if (touches(footprint, a, b) || footprint.some(p => toSegment(p, a, b) < .2)) {
          problems.push(`${name} ${record.id} blocks the way through at ${state.pixel(a).map(Math.round)}`);
        }
      }
      for (const { center: [hx, hy], size: [w, h] } of shown.hatches) {
        if (overlapsBox(footprint, corners(hx - w / 2, hy - h / 2, hx + w / 2, hy + h / 2))) problems.push(`${name} ${record.id} covers a hatch`);
      }
      if (/Rug$/.test(record.kind)) continue;
      // Only the boards near the floor: a flight's upper end passes over what stands beneath it.
      for (const well of scene.stairwells) for (const board of well.runs.flatMap(treads)) {
        if (board.top >= 1.8) continue;
        const { x, y, width: w, depth: d } = board;
        if (overlapsBox(footprint, corners(x - w / 2, y - d / 2, x + w / 2, y + d / 2))) {
          problems.push(`${name} ${record.id} stands on stair ${well.id}`);
        }
      }
    }
  }
  assert.deepEqual([...new Set(problems)], []);
});

test('wall items have a wall or window behind them', () => {
  const problems = [];
  for (const { name, shown, placed } of floors) {
    const spans = [...shown.walls, ...shown.windows];
    for (const { record, at } of placed) {
      if (record.mount !== 'wall') continue;
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      for (const side of [-.4, 0, .4]) {
        const back = [at.centre[0] - c * at.length / 2 - s * side * at.width, at.centre[1] - s * at.length / 2 + c * side * at.width];
        const nearest = Math.min(...spans.map(span => toSegment(back, span.a, span.b)));
        if (nearest > .4) problems.push(`${name} ${record.id} hangs ${nearest.toFixed(2)} m from any wall`);
      }
    }
  }
  assert.deepEqual([...new Set(problems)], []);
});

test('sizes are plausible and there are not too many records', () => {
  const problems = [];
  for (const { floor, name, traced } of floors) {
    for (const { record, at } of traced) {
      const size = [at.length, at.width, record.height];
      const spec = SPECS[record.kind];
      const ok = spec ? size.every((value, i) => value >= spec.min[i] - .03 && value <= spec.large[i] + .03)
        : at.length > .1 && at.width > .1 && at.length < 6 && at.width < 6 && record.height > .1 && record.height <= floor.height;
      if (!ok) problems.push(`${name} ${record.id} ${size.map(v => v.toFixed(2))}`);
    }
    assert.ok(traced.length <= 130, `${name}: ${traced.length} records`);
  }
  assert.deepEqual(problems, []);
});

test('chalet models stay inside their footprints and between floor and ceiling', () => {
  const problems = [];
  for (const { floor, traced } of floors) {
    for (const { record, at } of traced) {
      if (!LODGE_BUILDERS[record.kind]) continue;
      const prop = new Prop();
      LODGE_BUILDERS[record.kind](prop, { L: at.length, W: at.width, H: record.height, variant: record.variant ?? 0 });
      // From real vertices: a turned instance's box would read larger than the shape.
      const bounds = new THREE.Box3(), point = new THREE.Vector3();
      const still = new THREE.Matrix4();
      for (const part of [...prop.parts, ...prop.instances]) {
        const position = part.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i++) {
          bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(part.matrix ?? still));
        }
      }
      const slack = .15;
      const ok = bounds.min.x >= -at.length / 2 - slack && bounds.max.x <= at.length / 2 + slack
        && bounds.min.y >= -at.width / 2 - slack && bounds.max.y <= at.width / 2 + slack
        && bounds.min.z >= -.01 && bounds.max.z <= floor.height;
      if (!ok) problems.push(`${record.id} ${[...bounds.min.toArray(), ...bounds.max.toArray()].map(v => v.toFixed(2))}`);
      prop.parts.forEach(part => part.geometry.dispose());
    }
    clearShared();
  }
  assert.deepEqual(problems, []);
});

/** Compass direction of a prop's front on the sheet (north is up). */
const facing = ({ from, to }) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N';
};

const FACING = {
  '1F': { 'bar-counter': 'E', 'bar-sofa-north': 'W', 'bar-sofa-top': 'S', 'bar-sofa-bottom': 'N', 'bar-chimney': 'W',
    'fire-chimney': 'E', 'fire-sofa-east': 'W', 'fire-sofa-south': 'N', 'game-sofa': 'S', 'game-armchair': 'W', 'kitchen-island': 'W',
    'kitchen-sink': 'W', 'kitchen-stove': 'W', 'trophy-head-b': 'W' },
  '2F': { bed: 'W', 'master-sofa': 'S', 'office-desk': 'E', 'office-shelf-north': 'W', 'office-sofa-north': 'S', piano: 'S',
    'piano-stool': 'N', 'bath-tub': 'S', 'bath-vanity': 'N', 'bath-toilet': 'N', 'hall-bench-east': 'S', 'lib-screen': 'N' },
};

test('the pieces that make a room recognizable face the right way', () => {
  for (const { scene, name } of floors) {
    for (const [id, direction] of Object.entries(FACING[name])) {
      const prop = scene.props.find(entry => entry.id === id);
      assert.ok(prop, `${name} lost ${id}`);
      assert.equal(facing(prop), direction, `${name} ${id}`);
    }
  }
});

// Centres in sheet pixels, read by eye from 5x and 6x crops of each sheet, apart from the pack data.
const ANCHORS = {
  '1F': {
    'pool-table': [622.5, 736], 'dining-table': [986, 458.5], 'kitchen-island': [1051.5, 304], 'bar-counter': [729, 737],
    'fire-sofa-south': [918, 760.5], 'fire-sofa-east': [946.5, 702], 'bar-sofa-top': [822, 625.5], 'main-rug': [861, 263.5],
    'trophy-plinth': [981.5, 106], 'mud-bench': [634.5, 476], 'dining-planter': [1052, 448], 'stock-cases-a': [610, 849],
    'fire-chimney': [869, 703],
  },
  '2F': {
    bed: [1101, 282], piano: [837.5, 459], 'bath-tub': [826, 210], 'bath-toilet': [902.5, 302], 'master-sofa': [974.5, 212],
    'office-rug': [987.5, 457], 'hall-bench-west': [702, 543], 'hall-bench-east': [788, 543], 'lib-stand-b': [644, 734],
    'lib-screen': [723, 800], 'lib-case-a-west+lib-case-a-east': [589.5, 797], 'balcony-box': [1058.5, 608.5],
    'chimney-head': [866, 708],
  },
};

/** Anchored props further than 0.5 m from their outline after `move` is applied to the model. */
function misplaced({ traced, to, name }, move = point => point) {
  // `a+b` anchors the midpoint of two records that share one outline.
  return Object.entries(ANCHORS[name]).filter(([ids, anchor]) => {
    const found = ids.split('+').map(id => traced.find(p => p.record.id === id));
    if (found.some(entry => !entry)) return true;
    const centre = [0, 1].map(k => found.reduce((sum, entry) => sum + entry.at.centre[k], 0) / found.length);
    const [x, y] = move(centre), [ax, ay] = to(anchor);
    return Math.hypot(x - ax, y - ay) > .5;
  }).map(([id]) => id);
}

test('anchored props sit on their sheet outlines, and a shifted or mirrored model does not', () => {
  for (const state of floors) {
    const { floor, name } = state;
    assert.deepEqual(misplaced(state), [], name);
    const xs = floor.footprint.map(p => p[0]), ys = floor.footprint.map(p => p[1]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const wrong = {
      east: ([x, y]) => [x + 1, y], west: ([x, y]) => [x - 1, y], north: ([x, y]) => [x, y + 1], south: ([x, y]) => [x, y - 1],
      mirroredEastWest: ([x, y]) => [2 * mx - x, y], mirroredNorthSouth: ([x, y]) => [x, 2 * my - y],
    };
    for (const [label, move] of Object.entries(wrong)) assert.ok(misplaced(state, move).length > 0, `${name} ${label} passed`);
  }
});

test('each redrawn stair flight covers its mined cells', () => {
  for (const { scene, name, index } of floors) {
    for (const well of scene.stairwells) {
      const covered = flights.filter(flight => flight.from === index && flight.drawFlight)
        .map(flight => 1 - uncoveredColumns(flight, well).length / Math.max(1, flight.columns.length));
      assert.ok(Math.max(0, ...covered) >= .95, `${name} ${well.id}: ${covered}`);
    }
  }
  assert.deepEqual(floors.map(f => f.scene.stairwells.length), [3, 0]);
});

test('each floor stays inside the triangle budget', () => {
  for (const { name, traced } of floors) {
    let triangles = 0;
    const count = g => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;
    for (const { record, at } of traced) {
      const prop = new Prop();
      (BUILDERS[record.kind] ?? COMMON_BUILDERS[record.kind])(prop,
        { L: at.length, W: at.width, H: record.height, variant: record.variant ?? 0 });
      for (const part of [...prop.parts, ...prop.instances]) triangles += count(part.geometry);
      prop.parts.forEach(part => part.geometry.dispose());
    }
    clearShared();
    console.log(`${name}: ${traced.length} props, ${triangles} triangles`);
    assert.ok(triangles < 300_000, `${name}: ${triangles}`);
  }
});

test('2F leaves the room over the fireplace open and repeats nothing seen through it', () => {
  const [, { scene }] = floors;
  const centres = scene.props.map(p => [(p.from[0] + p.to[0]) / 2, (p.from[1] + p.to[1]) / 2]);
  for (const hole of scene.voids) {
    assert.deepEqual(scene.props.filter((p, i) => inside(centres[i], hole)).map(p => p.id), []);
  }
  // The middle of the opening, where the sheet shows the 1F sofas.
  assert.ok(inside([920, 760], scene.voids[0]));
  assert.deepEqual(scene.suppress, ['double-seat']);
});

test('the pack lists the floors from the basement up', () => {
  assert.deepEqual(pack.floors.map(floor => floor.source.floor), ['B', '1F', '2F']);
  assert.equal(pack.floors[1], floor1);
  assert.equal(pack.floors[2], floor2);
});
