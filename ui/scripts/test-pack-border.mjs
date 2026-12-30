// Border Detailed-mode pack. Run with Node's --experimental-strip-types.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import pack from '../src/aim/theater/quality/maps/border/index.ts';
import { buildProps, placeProp } from '../src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS } from '../src/aim/theater/quality/props/common/index.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const map = JSON.parse(readFileSync(new URL('../../research/map3d/border.json', import.meta.url), 'utf8'));
const sheetSize = [1600, 900];
const floors = pack.floors.map(data => {
  const floor = map.floors.find(entry => entry.name === data.source.floor);
  const project = sheetProjector(floor.imageCorners, { width: sheetSize[0], height: sheetSize[1] });
  return { data, floor, project };
});

function jpegSize(bytes) {
  for (let i = 2; i < bytes.length;) {
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  throw new Error('No JPEG frame');
}

test('Border traces are pinned to the published sheet identities and bytes', t => {
  const absent = [];
  assert.equal(pack.map, map.map);
  assert.deepEqual(floors.map(({ floor }) => floor.name), ['1F', '2F']);
  for (const { data, floor } of floors) {
    assert.equal(data.source.image, floor.image);
    assert.equal(data.source.sheet, floor.sheet);
    assert.deepEqual(data.source.size, sheetSize);
    const bytes = sheetBytes(data.source.image);
    if (!bytes) {
      absent.push(data.source.image);
      continue;
    }
    assert.deepEqual(jpegSize(bytes), sheetSize);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), data.source.sha256);
  }
  skipAbsent(t, absent);
});

// Approximate centres read from the clean sheets and enlarged crops in sheet pixels.
// Dimensions below are broad checks in metres, with the longer planar axis first.
const landmarks = {
  '1F': {
    'xray-line': { kind: 'baggageScanner', centre: [685, 598], face: 'E', size: [7, 8, 1.4, 2] },
    'detector-arch': { kind: 'detectorArch', centre: [697, 567], face: 'S', size: [.8, 1.3, .8, 1.3] },
    'passport-desk': { kind: 'passportCounter', centre: [870, 609], face: 'E', size: [3.2, 4, 3.2, 4] },
    'cell-bars': { kind: 'cellBars', centre: [502, 608], face: 'S', size: [1.9, 2.4, .2, .4] },
    'seats-long': { kind: 'seatRow', centre: [956, 605], face: 'E', size: [4.8, 5.5, .75, 1.25] },
    'bus-north': { kind: 'coach', centre: [670, 77], face: 'W', size: [10, 12, 2, 3] },
  },
  '2F': {
    'armory-lockers-west-a': { kind: 'locker', centre: [528, 212], face: 'E', size: [2.6, 3.3, .4, .7] },
    'archive-shelf-nw': { kind: 'openShelving', centre: [817.5, 132.5], face: 'S', size: [1.9, 2.4, .5, .9] },
    'security-console': { kind: 'securityConsole', centre: [607, 600], face: 'E', size: [4.4, 5.3, 4.4, 5.3] },
  },
};

function facing({ from, to }) {
  const x = to[0] - from[0], y = to[1] - from[1];
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'E' : 'W';
  return y > 0 ? 'S' : 'N';
}

test('checkpoint landmarks retain their sheet positions, facing and proportions', () => {
  for (const { data, floor, project } of floors) {
    const anchors = Object.entries(landmarks[floor.name]).map(([id, expected]) => {
      const record = data.props.find(prop => prop.id === id);
      assert.ok(record, id);
      assert.equal(record.kind, expected.kind, id);
      assert.equal(facing(record), expected.face, id);
      const at = placeProp(record, project);
      const length = Math.max(at.length, at.width), width = Math.min(at.length, at.width);
      const [minLength, maxLength, minWidth, maxWidth] = expected.size;
      assert.ok(length >= minLength && length <= maxLength, id + ' length ' + length);
      assert.ok(width >= minWidth && width <= maxWidth, id + ' width ' + width);
      assert.ok(record.height >= .85 && record.height <= floor.height, id + ' height');
      return { id, actual: at.centre, expected: project(expected.centre) };
    });
    const misplaced = move => anchors.filter(({ actual, expected }) => {
      const [x, y] = move(actual);
      return Math.hypot(x - expected[0], y - expected[1]) > .55;
    }).map(({ id }) => id);
    assert.deepEqual(misplaced(point => point), [], floor.name);
    for (const offset of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      assert.ok(misplaced(([x, y]) => [x + offset[0], y + offset[1]]).length, floor.name);
    }
    const [mx, my] = project([800, 450]);
    assert.ok(misplaced(([x, y]) => [2 * mx - x, y]).length, floor.name);
    assert.ok(misplaced(([x, y]) => [x, 2 * my - y]).length, floor.name);
  }
});

/** Clip a passage segment against the inside of an oriented prop footprint. */
function crossesPassage({ centre, yaw, length, width }, { a, b }) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const local = ([x, y]) => [
    (x - centre[0]) * cos + (y - centre[1]) * sin,
    (y - centre[1]) * cos - (x - centre[0]) * sin,
  ];
  const start = local(a), end = local(b);
  let enter = 0, exit = 1;
  for (const [axis, size] of [length, width].entries()) {
    const half = Math.max(.01, size / 2 - .12);
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-8) {
      if (Math.abs(start[axis]) > half) return false;
      continue;
    }
    const t0 = (-half - start[axis]) / delta, t1 = (half - start[axis]) / delta;
    enter = Math.max(enter, Math.min(t0, t1));
    exit = Math.min(exit, Math.max(t0, t1));
  }
  return enter < exit;
}

// Clear lanes beside the printed objects. These refer only to the sheet composition.
const lanes = {
  '1F': [
    [[620, 574], [674, 574]], // customs approach alongside the scanner
    [[822, 566], [822, 660]], // west side of Passport Check
    [[980, 560], [980, 650]], // aisle between waiting seats
  ],
  '2F': [
    [[548, 201], [548, 283]], // inside the west lockers
    [[813, 150], [888, 150]], // in front of the north archive shelves
    [[655, 600], [697, 600]], // east of the security console
  ],
};

test('landmark props leave adjacent sheet lanes clear at their drawn positions', () => {
  for (const { data, floor, project } of floors) {
    const segments = lanes[floor.name].map(([a, b]) => ({ a: project(a), b: project(b) }));
    for (const record of drawnFloor(floor, { data }, project, map).props) {
      if (!Object.hasOwn(landmarks[floor.name], record.id)) continue;
      const at = placeProp(record, project);
      assert.ok(segments.every(segment => !crossesPassage(at, segment)), record.id);
    }
  }
});

test('Security leaves both saved east-side paths clear', () => {
  const { data, floor, project } = floors.find(row => row.floor.name === '2F');
  const paths = [[[719, 611], [733, 621]], [[731, 605], [721, 598]]];
  for (const record of drawnFloor(floor, { data }, project, map).props) {
    if (record.mount !== 'floor' || record.height < .45) continue;
    for (const [a, b] of paths) {
      assert.ok(!crossesPassage(placeProp(record, project), { a: project(a), b: project(b) }), record.id);
    }
  }
});

test('each floor builds its registered prop kinds within the triangle budget', t => {
  const builders = { ...COMMON_BUILDERS, ...pack.builders };
  for (const kind of Object.keys(pack.builders)) assert.ok(!Object.hasOwn(COMMON_BUILDERS, kind), kind);
  for (const { data, floor, project } of floors) {
    for (const { id, kind } of data.props) assert.ok(Object.hasOwn(builders, kind), id);
    const drawn = drawnFloor(floor, { data }, project, map);
    const props = buildProps(drawn, floor.zBase, project, builders);
    try {
      assert.deepEqual(props.failed, [], floor.name);
      assert.ok(props.stats.triangles < 300_000, floor.name + ': ' + props.stats.triangles);
      t.diagnostic(floor.name + ': ' + props.stats.triangles + ' prop triangles');
    } finally {
      props.dispose();
    }
  }
});
