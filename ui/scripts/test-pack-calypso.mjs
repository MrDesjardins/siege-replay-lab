// Calypso Casino Detailed-mode pack. Run from the repo root:
//   node --max-old-space-size=2000 --experimental-strip-types --test ui/scripts/test-pack-calypso.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import pack from '../src/aim/theater/quality/maps/calypso/index.ts';
import { placeProp, splitPhantoms } from '../src/aim/theater/quality/props/build.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const map = JSON.parse(readFileSync(new URL('../../research/map3d/calypso.json', import.meta.url), 'utf8'));
const SHEET = [1600, 900];

/** Pack floors paired with their plan floors. */
const floors = pack.floors.map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });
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
  const used = new Set();
  for (const { scene } of floors) {
    const ids = [...scene.props, ...scene.textiles].map(item => item.id);
    assert.equal(new Set(ids).size, ids.length, scene.source.floor + ' repeats an id');
    for (const item of [...scene.props, ...scene.textiles, ...scene.regions, ...scene.walls]) {
      assert.ok(scene.rooms[item.room], `${item.id ?? item.finish} names an unknown room ${item.room}`);
    }
    for (const prop of scene.props) {
      used.add(prop.kind);
      assert.ok(pack.builders[prop.kind] ?? COMMON_BUILDERS[prop.kind], `${prop.id}: unknown kind ${prop.kind}`);
    }
    for (const room of Object.keys(scene.rooms)) {
      assert.ok(scene.regions.some(r => r.room === room), `${scene.source.floor} ${room} has no floor finish`);
      assert.ok(scene.walls.some(w => w.room === room), `${scene.source.floor} ${room} has no wall finish`);
    }
  }
  for (const key of Object.keys(pack.builders)) assert.ok(used.has(key), `${key} draws nothing`);
});

test('floor props stand clear of displayed walls and hatches', () => {
  for (const { scene, floor, to } of floors) {
    // Where the renderer draws them: floorScale moves floor props before they are built.
    const placed = drawnFloor(floor, { data: scene }, to, map).props.map(record => ({ record, at: placeProp(record, to) }));
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks, true);
    const walls = splitPhantoms(shown.walls, scene.phantomWalls.map(w => ({ a: to(w.a), b: to(w.b) }))).painted;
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
          `${scene.source.floor} ${record.id} covers a published hatch`);
      }
      if (record.kind === 'railing' || record.kind === 'stairFlight') continue;
      for (const well of scene.stairwells) for (const { box: [x0, y0, x1, y1] } of well.runs) {
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        assert.ok(!corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4])),
          `${scene.source.floor} ${record.id} stands on stair ${well.id}`);
      }
    }
  }
});

test('wall items have a displayed wall or window behind them', () => {
  const loose = [];
  for (const { scene, floor, placed, to } of floors) {
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks, true);
    const hidden = splitPhantoms(shown.walls, scene.phantomWalls.map(w => ({ a: to(w.a), b: to(w.b) }))).hidden;
    const spans = [...shown.walls.filter(wall => !hidden.includes(wall)), ...shown.windows];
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
        if (nearest > .35) { loose.push(`${scene.source.floor} ${record.id} hangs ${nearest.toFixed(2)} m from any wall`); break; }
      }
    }
  }
  assert.deepEqual(loose, []);
});

// The hatches the sheets draw as yellow and black checker squares, in sheet pixels.
const DRAWN_HATCHES = {
  '1F': [[924, 421, 940, 437], [987, 463, 1003, 479]],
  '2F': [[1005, 296, 1021, 312], [955, 502, 972, 519]],
};

test('no floor prop covers a hatch the sheet draws', () => {
  for (const { scene, placed, to } of floors) {
    for (const [x0, y0, x1, y1] of DRAWN_HATCHES[scene.source.floor] ?? []) {
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(to);
      for (const { record, at } of placed) {
        if (record.mount !== 'floor') continue;
        const footprint = shrunk(at, .05);
        assert.ok(!corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4])) && !inside(at.centre, corners),
          `${scene.source.floor} ${record.id} covers a hatch at ${x0},${y0}`);
      }
    }
  }
});

test('floor props stay in their room', () => {
  for (const { scene, placed, to } of floors) {
    const o = to([0, 0]), u = to([1, 0]), v = to([0, 1]);
    const a = u[0] - o[0], b = v[0] - o[0], c = u[1] - o[1], d = v[1] - o[1], e = o[0], f = o[1], det = a * d - b * c;
    for (const { record, at } of placed) {
      if (record.mount !== 'floor') continue;
      for (const [x, y] of shrunk(at, .25)) {
        const pixel = [(d * (x - e) - b * (y - f)) / det, (a * (y - f) - c * (x - e)) / det];
        assert.ok(inside(pixel, scene.rooms[record.room]), `${scene.source.floor} ${record.id} leaves ${record.room} at ${pixel.map(Math.round)}`);
      }
    }
  }
});

// Largest L, W and H in metres for the kinds only this pack builds.
const OWN_SIZES = {
  rouletteTable: [3.6, 2, 1.3], blackjackTable: [2.6, 5.4, 1.3], pokerTable: [4.2, 2.3, 1.3], slotMachine: [.95, 1.1, 2],
  oddsBoard: [.4, 4.3, 2.2], stairFlight: [8.5, 3.6, 4.6], wineRack: [1.8, 4, 2.1], barColumn: [2.7, 2.7, 2.8],
  halfRoundBar: [2.5, 4.6, 1.5], moneyTable: [2.4, 4.4, 1.2], depositWall: [.6, 4, 2.4], monitorWall: [.6, 5.5, 2],
  consoleIsland: [5.1, 1.3, 1.4], wallRack: [.55, 5.6, 1.6], coatRack: [1.1, 6.2, 1.95], kiosk: [1.9, 2.2, 1.9], litter: [2.7, 4, .35],
};

test('sizes are plausible', () => {
  assert.deepEqual(Object.keys(OWN_SIZES).sort(), Object.keys(pack.builders).sort());
  const odd = [];
  for (const { scene, floor, placed } of floors) {
    for (const { record, at } of placed) {
      const size = [at.length, at.width, record.height];
      const name = `${scene.source.floor} ${record.id} ${size.map(v => v.toFixed(2))}`;
      const spec = SPECS[record.kind];
      const fits = spec ? size.every((value, i) => value >= spec.min[i] - .03 && value <= spec.large[i] + .03)
        : size.every((value, i) => value > .04 && value <= OWN_SIZES[record.kind][i] + .03) && record.height <= floor.height + .1;
      if (!fits) odd.push(name);
    }
  }
  assert.deepEqual(odd, []);
});

/** Compass direction of a prop's front on the sheet (north is up). */
const facing = ({ from, to }) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N';
};

test('the pieces that make a room recognizable face the right way', () => {
  const expected = [
    { 'up-lockers': 'E', 'up-green': 'E', 'up-yellow': 'E', 'up-east': 'S', 'cctv-wall': 'W' },
    { 'roulette-east': 'E', 'roulette-west': 'N', 'blackjack-table': 'W', 'poker-table': 'N', 'bar-column': 'W', 'reception-desk': 'N' },
    { billiards: 'S', 'billiards-bench': 'N', 'heaven-bar': 'S', 'coats-east': 'W', 'coats-west': 'E' },
  ];
  floors.forEach(({ scene }, i) => {
    for (const [id, direction] of Object.entries(expected[i])) {
      const prop = scene.props.find(entry => entry.id === id);
      assert.ok(prop, `${scene.source.floor} lost ${id}`);
      assert.equal(facing(prop), direction, `${scene.source.floor} ${id}`);
    }
  });
});

// Centres in sheet pixels, read by eye from enlarged crops of each sheet with nothing drawn on them.
const ANCHORS = [
  { 'cctv-island': [975.5, 406], 'cash-table': [978, 295], 'inner-gold': [1187, 383], 'inner-pallet': [1212, 358.5],
    'lockers-bench': [1019.5, 260] },
  { 'roulette-east': [1020, 426.3], 'blackjack-table': [952.7, 537.3], 'poker-table': [1019.8, 513.5], 'bar-column': [995.8, 314.5] },
  { billiards: [1025.3, 415.8], 'billiards-bench': [1030, 448.5], 'heaven-bar': [1130.4, 336], 'mezza-return': [1090.3, 517] },
];

/** Anchored props further than 0.6 m from their outline after `move` is applied to the model. */
function misplaced(i, move = point => point) {
  const { placed, to } = floors[i];
  return Object.entries(ANCHORS[i]).filter(([id, anchor]) => {
    const found = placed.find(p => p.record.id === id);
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

test('the three mined flights off the ground floor are redrawn and the basement ones are props', () => {
  assert.deepEqual(floors.map(f => f.scene.stairwells.length), [0, 3, 0]);
  assert.equal(floors[0].scene.props.filter(p => p.kind === 'stairFlight').length, 4);
});

test('each floor stays inside the prop triangle budget', () => {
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
