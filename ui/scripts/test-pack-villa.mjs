// Villa Detailed-mode pack checks. Run from the root with node --experimental-transform-types --test.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/villa/index.ts';
import { packProjector, placeProp } from '../src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { sheetBytes } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/villa.json');
const stairs = load('../../research/map3d/stairs/villa.json');
map.registration.status = 'fitted';
const flights = blueprintStairs({ ...map, stairs });
const floors = pack.floors.map(data => {
  const floor = map.floors.find(entry => entry.name === data.source.floor);
  const project = packProjector(map, floor, pack.map, data.source);
  assert.ok(project, `${data.source.floor} source mismatch`);
  return { data, floor, project };
});

test('Villa mud room leaves the saved-track route free of the uncertain shelf', () => {
  const { data, floor, project } = floors.find(row => row.floor.name === '1F');
  const [x, y] = project([1011, 285]);
  for (const record of drawnFloor(floor, { data }, project, map).props) {
    if (record.mount !== 'floor' || record.height < .45) continue;
    const { centre: [cx, cy], length, width, yaw } = placeProp(record, project);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    assert.ok(Math.abs((x - cx) * c + (y - cy) * s) >= length / 2 ||
      Math.abs((y - cy) * c - (x - cx) * s) >= width / 2, record.id);
  }
});

test('Villa uses its three published floor sheets', async t => {
  assert.deepEqual(floors.map(({ data }) => [data.source.floor, data.source.sheet]), [['B', 1], ['1F', 3], ['2F', 4]]);
  for (const { data, floor } of floors) {
    const { image, size, sha256 } = data.source;
    assert.equal(image, floor.image);
    assert.deepEqual(size, [1600, 900]);
    await t.test(image, t => {
      const bytes = sheetBytes(image);
      if (!bytes) return t.skip(`${image} is not installed locally`);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
      for (let i = 2; i < bytes.length;) {
        const marker = bytes[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          assert.deepEqual([bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)], size);
          return;
        }
        i += 2 + bytes.readUInt16BE(i + 2);
      }
      assert.fail('No JPEG frame');
    });
  }
});

// Centres and front directions read from enlarged, unmarked crops of the floor sheets.
// Size bounds in metres are for the long axis as oriented by the matching prop builder.
const landmarks = {
  B: {
    'wine-casks': ['caskRack', [1094, 210], [0, 1], [1.5, 2.8]],
    'garage-car': ['car', [1194, 264], [-.8, .6], [4.2, 5.5]],
  },
  '1F': {
    'kitchen-island': ['kitchenIsland', [1114, 222], [0, 1], [1.6, 2.6]],
    'grand-piano': ['piano', [1059, 441], [-.61, .79], [1.8, 3]],
    'gallery-statue': ['drapedStatue', [1004, 416], [-1, 0], [.8, 1.6]],
  },
  '2F': {
    'master-bed': ['canopyBed', [1197, 290], [-1, 0], [2, 3.5]],
    'games-pool': ['poolTable', [975, 439], [0, 1], [2.3, 3.6]],
    'games-bar': ['horseshoeBar', [991, 480], [0, 1], [2.1, 3.5]],
    'aviator-wing': ['planeWing', [1070, 448], [-.49, .87], [3.4, 4.8]],
  },
};

const edges = polygon => polygon.map((point, i) => [point, polygon[(i + 1) % polygon.length]]);
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const inside = (quad, point) => quad.every(([a, b]) => cross(a, b, point) >= 0)
  || quad.every(([a, b]) => cross(a, b, point) <= 0);
const touches = (quad, a, b) => inside(quad, a) || inside(quad, b)
  || quad.some(([p, q]) => cross(p, q, a) * cross(p, q, b) < 0 && cross(a, b, p) * cross(a, b, q) < 0);
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

test('Villa landmarks match the sheet anchors, orientations and sizes', () => {
  for (const { data, floor, project } of floors) {
    for (const [id, [kind, pixel, front, [min, max]]] of Object.entries(landmarks[floor.name])) {
      const record = data.props.find(prop => prop.id === id);
      assert.equal(record?.kind, kind, id);
      const { centre, length } = placeProp(record, project);
      const anchor = project(pixel);
      assert.ok(Math.hypot(centre[0] - anchor[0], centre[1] - anchor[1]) < .55, `${id} moved off its sheet outline`);
      const dx = record.to[0] - record.from[0], dy = record.to[1] - record.from[1];
      assert.ok((dx * front[0] + dy * front[1]) / Math.hypot(dx, dy) > .9, `${id} faces the wrong way`);
      assert.ok(length >= min && length <= max, `${id} length ${length.toFixed(2)} m`);
    }
  }
});

test('Villa landmarks leave displayed passages, hatches, voids and stairs clear at their drawn positions', () => {
  for (const { data, floor, project } of floors) {
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks, true);
    const openings = [
      ...shown.hatches.map(({ center: [x, y], size: [w, h] }) => rectangle(x - w / 2, y - h / 2, x + w / 2, y + h / 2)),
      ...(data.voids ?? []).map(polygon => polygon.map(project)),
      ...data.stairwells.flatMap(well => well.runs.map(({ box }) => rectangle(...box))),
    ];
    const records = drawnFloor(floor, { data, slug: pack.map, builders: pack.builders }, project, map).props;
    for (const record of records.filter(prop => Object.hasOwn(landmarks[floor.name], prop.id))) {
      const { centre: [x, y], length, width, yaw } = placeProp(record, project);
      const l = length / 2 - .12, w = width / 2 - .12;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const quad = edges(rectangle(-l, -w, l, w).map(([i, j]) => [x + i * c - j * s, y + i * s + j * c]));
      for (const { a, b } of shown.passages) {
        assert.ok(!touches(quad, a, b), `${record.id} crosses a passage`);
      }
      for (const opening of openings) {
        assert.ok(!edges(opening).some(([a, b]) => touches(quad, a, b))
          && !inside(edges(opening), quad[0][0]), `${record.id} overlaps a hatch, void or stair`);
      }
    }
  }
});

test('the six Villa stairwells cover at least 95% of their mined columns', () => {
  assert.deepEqual(floors.map(({ data }) => data.stairwells.length), [3, 3, 0]);
  for (const { data, floor } of floors) {
    for (const well of data.stairwells) {
      const shares = flights.filter(flight => flight.from === map.floors.indexOf(floor) && flight.drawFlight)
        .map(flight => 1 - uncoveredColumns(flight, well).length / flight.columns.length);
      assert.ok(Math.max(...shares) >= .95, well.id);
    }
  }
});

test('Villa builders and furnishings stay within the per-floor prop and triangle budgets', () => {
  assert.deepEqual(Object.keys(pack.builders).filter(kind => Object.hasOwn(COMMON_BUILDERS, kind)), []);
  for (const { data, floor, project } of floors) {
    assert.ok(data.props.length < 100, floor.name);
    let triangles = 0;
    try {
      for (const record of data.props) {
        const { length: L, width: W } = placeProp(record, project);
        const H = record.height;
        assert.ok(L > .05 && W > .05 && L < 12 && W < 12 && H > .1 && H <= floor.height, record.id);
        const builder = pack.builders[record.kind] ?? COMMON_BUILDERS[record.kind];
        assert.equal(typeof builder, 'function', record.id);
        const prop = new Prop();
        try {
          builder(prop, { L, W, H, variant: record.variant ?? 0, color: record.color });
          for (const { geometry } of [...prop.parts, ...prop.instances]) {
            triangles += (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;
          }
        } finally {
          for (const { geometry } of prop.parts) geometry.dispose();
        }
      }
    } finally {
      clearShared();
    }
    assert.ok(triangles < 300_000, `${floor.name} uses ${triangles} prop triangles`);
  }
});
