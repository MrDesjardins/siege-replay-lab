import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pack from '../src/aim/theater/quality/maps/oregon/index.ts';
import { COMMON_BUILDERS } from '../src/aim/theater/quality/props/common/index.ts';
import { packProjector, placeProp } from '../src/aim/theater/quality/props/build.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const map = JSON.parse(readFileSync(new URL('../../research/map3d/oregon.json', import.meta.url), 'utf8'));
const floors = pack.floors.map(data => {
  const floor = map.floors.find(entry => entry.name === data.source.floor);
  const project = packProjector(map, floor, pack.map, data.source);
  return { data, floor, project };
});

function jpegSize(bytes) {
  for (let i = 2; i < bytes.length;) {
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  throw Error('No JPEG frame');
}

test('four Oregon floors use the reviewed sheets', t => {
  const absent = [];
  assert.equal(pack.map, map.map);
  assert.deepEqual(floors.map(({ floor }) => floor.name), ['B', '1F', '2F', '3F']);
  for (const { data: { source }, floor } of floors) {
    assert.equal(source.image, floor.image);
    assert.equal(source.sheet, floor.sheet);
    assert.deepEqual(source.size, [1600, 900]);
    const bytes = sheetBytes(source.image);
    if (!bytes) { absent.push(source.image); continue; }
    assert.deepEqual(jpegSize(bytes), source.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256, source.image);
  }
  skipAbsent(t, absent);
});

// Limits for the separately recognizable models. Some other records span groups of
// drums, crates, cupboards or shelving, which are wider than a single common prop.
const landmarkSizes = {
  'folding-table': [[1.8, 2.5], [3, 3.8], [.75, 1.1]],
  'freezer-loose': [[1.2, 1.7], [2, 2.5], [.75, 1.1]],
  island: [[2.3, 2.9], [3.5, 4.2], [.8, 1.1]],
  lectern: [[.85, 1.25], [.95, 1.4], [1, 1.4]],
  'pew-fleece': [[1.3, 1.8], [3.1, 3.7], [.7, 1.2]],
  'yard-bus': [[12, 15], [2.8, 3.3], [2.7, 3.3]],
  'bunk-w': [[2, 2.5], [1.1, 1.5], [1.4, 1.9]],
  'weapon-bench': [[2.1, 2.6], [2.45, 3], [.9, 1.3]],
  'well-beam': [[.45, .65], [5.5, 6.1], [.15, .35]],
};

test('Oregon builders are distinct and props fit the floor and landmark sizes', () => {
  for (const kind of Object.keys(pack.builders)) assert.ok(!Object.hasOwn(COMMON_BUILDERS, kind), kind);
  for (const { data, floor, project } of floors) {
    assert.ok(data.props.length < 100, floor.name);
    for (const record of data.props) {
      assert.ok(Object.hasOwn(pack.builders, record.kind) || Object.hasOwn(COMMON_BUILDERS, record.kind), record.id);
      const { length, width } = placeProp(record, project);
      const size = [length, width, record.height];
      const label = `${floor.name}:${record.id} (${size.map(value => value.toFixed(2)).join(', ')})`;
      const longest = landmarkSizes[record.id]?.[0][1] ?? 12;
      assert.ok(length > .05 && length <= longest && width > .05 && width < 12 && record.height > 0 && record.height <= floor.height + .1, label);
      landmarkSizes[record.id]?.forEach(([min, max], i) => assert.ok(size[i] >= min && size[i] <= max, label));
    }
  }
});

// Centres read from the enlarged sheets with a 10-pixel grid and without prop outlines.
// Facing refers to the model front on the sheet, with north at the top.
const landmarks = {
  B: { 'folding-table': [843, 553, 'S'], 'freezer-loose': [706, 567, 'S'], 'supply-shelf': [906, 435, 'S'] },
  '1F': { island: [685, 484, 'S'], lectern: [873, 355, 'S'], 'pew-fleece': [859, 446, 'N'], 'pew-east-1': [922, 405, 'N'],
    'yard-bus': [554, 751, 'E'] },
  '2F': { 'kid-bed-mid': [699, 496, 'E'], 'weapon-bench': [998, 572, 'W'], 'bunk-w': [665, 587, 'S'] },
  '3F': { 'well-beam': [922, 261, 'N'] },
};

function front({ from, to }) {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'E' : 'W';
  return dy > 0 ? 'S' : 'N';
}

test('each floor has independently positioned and oriented landmarks', () => {
  for (const { data, floor, project } of floors) {
    const anchors = Object.entries(landmarks[floor.name]);
    const centreX = project([800, 450])[0];
    for (const [id, [x, y, direction]] of anchors) {
      const prop = data.props.find(entry => entry.id === id);
      assert.ok(prop, id);
      assert.equal(front(prop), direction, id);
    }
    const misses = (move = point => point) => anchors.filter(([id, [x, y]]) => {
      const prop = placeProp(data.props.find(entry => entry.id === id), project);
      const [px, py] = move(prop.centre), [ax, ay] = project([x, y]);
      return Math.hypot(px - ax, py - ay) > .55;
    }).map(([id]) => id);
    assert.deepEqual(misses(), [], floor.name);
    for (const move of [([x, y]) => [x + 1, y], ([x, y]) => [x, y - 1], ([x, y]) => [2 * centreX - x, y]]) {
      assert.ok(misses(move).length > 0, `${floor.name} accepted a 1 m shift or horizontal mirror`);
    }
  }
});

// Printed hatch centres and a central walking line on each side of the Meeting Hall pews.
const keepClear = {
  // Floor-level runs through the former Pillar, Corridor and Closet props.
  B: [[927, 319], [830, 435], [830, 455], [883, 501]],
  '1F': [[894, 374], [752, 568], [896, 616], [892, 415], [892, 440], [892, 462]],
  '2F': [[1016, 612], [777, 552], [823, 547]],
};

test('drawn furniture leaves the checked hatches and aisles clear', () => {
  for (const { data, floor, project } of floors) {
    const points = (keepClear[floor.name] ?? []).map(point => [point, project(point)]);
    if (!points.length) continue;
    const props = drawnFloor(floor, { slug: pack.map, data, builders: {} }, project, map).props;
    for (const record of props) {
      if (record.mount !== 'floor' || record.height < .12) continue;
      const { centre, length, width, yaw } = placeProp(record, project);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const [pixel, [x, y]] of points) {
        const dx = x - centre[0], dy = y - centre[1];
        assert.ok(Math.abs(dx * c + dy * s) >= length / 2 || Math.abs(dy * c - dx * s) >= width / 2,
          `${floor.name}:${record.id} obstructs ${pixel}`);
      }
    }
  }
});
