// node --experimental-strip-types --test ui/scripts/test-pack-nighthaven.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { blueprintStairs, stairOpenings } from '../src/aim/theater/mapSurfaces.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { SPECS } from '../src/aim/theater/quality/props/common/spec.ts';
import { Prop } from '../src/aim/theater/quality/props/kit.ts';
import { OPENINGS_2F } from '../src/aim/theater/quality/maps/nighthaven/f2.ts';
import pack from '../src/aim/theater/quality/maps/nighthaven/index.ts';
import { arrangeFloor, overhang, sheetWalls } from '../src/aim/theater/quality/placement.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';
import { bombCoverageLabel, objectiveBombs } from '../src/aim/theater/objectiveBombs.ts';

const root = new URL('../../', import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const map = json('research/map3d/nighthaven.json');
const stairs = json('research/map3d/stairs/nighthaven.json');

const inside = (polygon, [x, y]) => polygon.reduce((hit, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !hit : hit;
}, false);
const toSegment = ([px, py], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
};
const centre = p => [(p.from[0] + p.to[0]) / 2, (p.from[1] + p.to[1]) / 2];
const heading = p => { const d = [p.to[0] - p.from[0], p.to[1] - p.from[1]], n = Math.hypot(...d); return [d[0] / n, d[1] / n]; };
/** Points over a footprint in sheet pixels, pulled in from the edges by `shrink` pixels. */
function samples(p, shrink = .3) {
  const [ux, uy] = heading(p), run = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]);
  const l = Math.max(0, run - 2 * shrink), w = Math.max(0, p.width - 2 * shrink), [cx, cy] = centre(p), points = [];
  const nx = Math.max(2, Math.ceil(l)), ny = Math.max(2, Math.ceil(w));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const a = -l / 2 + l * i / nx, b = -w / 2 + w * j / ny;
    points.push([cx + ux * a - uy * b, cy + uy * a + ux * b]);
  }
  return points;
}

// Pack data is in drawn sheet pixels; `data` is what the renderer draws.
const floors = pack.floors.map(raw => {
  const floor = map.floors.find(f => f.name === raw.source.floor);
  const content = detailContent('nighthaven', floor);
  const { shown } = displayedPlan(map, floor, content?.suppress.map(i => i.outline) ?? [], true);
  const project = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  const [sx, , ox] = floor.pixelToWorld[0], [, sy, oy] = floor.pixelToWorld[1];
  const px = ([x, y]) => [(x - ox) / sx, (y - oy) / sy];
  const metres = Math.abs(sx);
  // As the renderer draws it: phantom walls gone, then moved by floorScale and stopped at the walls.
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .08;
  const phantom = raw.phantomWalls.map(w => [project(w.a), project(w.b)]);
  const standing = floor.walls.filter(w => !phantom.some(([a, b]) => near(w.a, a) && near(w.b, b) || near(w.a, b) && near(w.b, a)));
  const data = arrangeFloor(raw, sheetWalls(project, standing));
  return { name: data.source.floor, raw, data, floor, content, shown, project, px, metres };
});

test('traces still belong to the sheets they were made on', t => {
  assert.deepEqual(floors.map(f => f.name), ['B', '1F', '2F']);
  const absent = [];
  for (const { data, floor } of floors) {
    assert.equal(data.source.image, floor.image);
    assert.equal(data.source.sheet, floor.sheet);
    const bytes = sheetBytes(data.source.image);
    if (!bytes) { absent.push(data.source.image); continue; }
    assert.equal(createHash('sha256').update(bytes).digest('hex'), data.source.sha256, data.source.image);
    let at = 2;
    while (bytes[at + 1] !== 0xc0 && bytes[at + 1] !== 0xc2) at += 2 + bytes.readUInt16BE(at + 2);
    assert.deepEqual([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)], data.source.size);
  }
  skipAbsent(t, absent);
});

test('ids are unique, kinds are known, rooms exist and the floor budget holds', () => {
  const ids = floors.flatMap(f => [...f.data.props, ...f.data.textiles].map(r => r.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const { name, data } of floors) {
    assert.ok(data.props.length < 100, `${name}: ${data.props.length} props`);
    for (const p of data.props) assert.ok(pack.builders[p.kind] || SPECS[p.kind], `${p.id}: unknown kind ${p.kind}`);
    for (const r of [...data.props, ...data.textiles, ...data.regions, ...data.walls]) assert.ok(data.rooms[r.room], `${name}: no room ${r.room}`);
  }
});

test('replaced published ids exist on their own floor and are claimed once', () => {
  const claimed = floors.flatMap(({ name, data }) => data.props.flatMap(p => (p.replaces ?? []).map(id => `${name}:${id}`)));
  assert.equal(new Set(claimed).size, claimed.length);
  assert.deepEqual([...claimed].sort(), ['1F:upper-storage', '1F:yellow-case', '2F:west-chair', 'B:lit-base', 'B:north-pod', 'B:south-pod']);
  for (const { name, content } of floors) {
    const published = new Set(content.furniture.map(i => i.id));
    for (const key of claimed.filter(k => k.startsWith(`${name}:`))) assert.ok(published.has(key.split(':')[1]), key);
  }
});

test('footprints stay inside their room', () => {
  for (const { data } of floors) for (const p of data.props) {
    // arrangeFloor lets a moved footprint reach half a pixel past where it was traced.
    const out = samples(p, .8).filter(q => !inside(data.rooms[p.room], q));
    assert.equal(out.length, 0, `${p.id} leaves ${p.room}`);
  }
});

test('floor props clear walls, openings, printed hatches and full stair flights', () => {
  const tall = stairs.flights.filter(f => Math.max(...f.cells.map(c => c[2])) - Math.min(...f.cells.map(c => c[2])) > 2);
  for (const { name, data, shown, px, metres } of floors) {
    const phantom = data.phantomWalls;
    const walls = shown.walls.map(w => ({ a: px(w.a), b: px(w.b), kind: w.kind }))
      .filter(w => !phantom.some(f => Math.hypot(f.a[0] - w.a[0], f.a[1] - w.a[1]) < .6
        && Math.hypot(f.b[0] - w.b[0], f.b[1] - w.b[1]) < .6));
    const cells = tall.filter(f => f.floors.includes(name)).flatMap(f => f.cells.map(c => px(c)));
    for (const p of data.props) {
      const points = samples(p, .6);
      // Wall fittings may touch a wall; nothing may straddle one.
      for (const w of walls) {
        const hit = points.filter(q => toSegment(q, w.a, w.b) < .12 / metres).length;
        assert.ok(hit <= points.length * .05, `${p.id} is in the wall ${w.a.map(Math.round)}-${w.b.map(Math.round)}`);
      }
      if (p.mount !== 'floor') continue;
      // Flat things up to 0.2 m are stepped over, and loose cables may run under a flight.
      for (const o of p.height > .2 ? shown.openings : []) {
        const a = px(o.a), b = px(o.b);
        assert.ok(points.every(q => toSegment(q, a, b) > .35 / metres), `${p.id} blocks an opening`);
      }
      for (const h of shown.hatches) {
        // The app leaves hatch marks at their drawn spot, so a prop may graze one by up to 2 px.
        const [cx, cy] = px(h.center), w = h.size[0] / metres - 4, d = h.size[1] / metres - 4;
        assert.ok(points.every(q => Math.abs(q[0] - cx) > w / 2 || Math.abs(q[1] - cy) > d / 2), `${p.id} covers a hatch`);
      }
      const onStair = points.filter(q => cells.some(c => Math.max(Math.abs(q[0] - c[0]), Math.abs(q[1] - c[1])) < .125 / metres));
      if (p.kind !== 'cables') assert.equal(onStair.length, 0, `${p.id} stands on a stair flight`);
    }
  }
});

// Plausible sizes in metres: [length along facing, width, height], each [min, max].
const SIZES = [
  [/^(chair|officeChair|stool|armchair)$/, [.35, 1.5], [.35, 1.5], [.4, 1.4]],
  [/^(desk|monitorDesk|table|coffeeTable|labBench|yTable|meetingTable)$/, [.4, 6], [.4, 6], [.25, 1.6]],
  [/^(wallLamp|painting)$/, [.04, .45], [.1, 3.5], [1, 2.5]],
  [/^railing$/, [.05, .3], [.5, 9], [.8, 1.2]],
  [/^(serverRack|locker|cabinet|filingCabinet|fridge|wardrobe|bookshelf|openShelving)$/, [.3, 1.8], [.3, 3.6], [.6, 2.4]],
];

test('models have plausible sizes', () => {
  for (const { data, metres } of floors) for (const p of data.props) {
    const size = [Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) * metres, p.width * metres, p.height];
    const rule = SIZES.find(([match]) => match.test(p.kind));
    const bounds = rule ? rule.slice(1) : [[.05, 8], [.1, 11.5], [.05, 3.5]];
    size.forEach((v, i) => assert.ok(v >= bounds[i][0] && v <= bounds[i][1], `${p.id} ${'LWH'[i]}=${v.toFixed(2)}`));
  }
});

test('map-specific builders stay inside their footprint', () => {
  for (const { data, metres } of floors) for (const p of data.props) {
    const build = pack.builders[p.kind];
    if (!build) continue;
    const L = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) * metres, W = p.width * metres;
    const prop = new Prop();
    build(prop, { L, W, H: p.height, variant: p.variant ?? 0 });
    const box = new THREE.Box3(), part = new THREE.Box3();
    for (const { geometry } of prop.parts) { geometry.computeBoundingBox(); box.union(geometry.boundingBox); }
    for (const { geometry, matrix } of prop.instances) { geometry.computeBoundingBox(); box.union(part.copy(geometry.boundingBox).applyMatrix4(matrix)); }
    assert.ok(!box.isEmpty(), `${p.id} builds nothing`);
    const slack = .09;
    assert.ok(box.min.x >= -L / 2 - slack && box.max.x <= L / 2 + slack, `${p.id} length ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)} of ${L.toFixed(2)}`);
    assert.ok(box.min.y >= -W / 2 - slack && box.max.y <= W / 2 + slack, `${p.id} width ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} of ${W.toFixed(2)}`);
    // A wall rail is drawn about its height H; everything else stops near H.
    assert.ok(box.min.z >= -.05 && box.max.z <= p.height + .25, `${p.id} height ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)} of ${p.height}`);
  }
});

test('wall fittings have a wall behind their whole width, so none crosses a doorway', () => {
  for (const { data, shown, px } of floors) {
    const walls = shown.walls.map(w => [px(w.a), px(w.b)]);
    for (const p of data.props.filter(p => p.mount === 'wall')) {
      const [ux, uy] = heading(p);
      for (let i = 0; i <= 20; i++) {
        const s = p.width * .9 * (i / 20 - .5), q = [p.from[0] - uy * s, p.from[1] + ux * s];
        assert.ok(Math.min(...walls.map(([a, b]) => toSegment(q, a, b))) <= 4.5, `${p.id} has no wall at ${q.map(Math.round)}`);
      }
    }
  }
});

/** Doorway-width breaks between collinear axis-aligned wall spans, plus marked openings. */
function doorways(shown, px, metres) {
  const found = shown.openings.map(o => [px(o.a), px(o.b)]);
  const walls = shown.walls.map(w => [px(w.a), px(w.b)]);
  for (const axis of [0, 1]) {
    const lines = walls.filter(([a, b]) => Math.abs(a[axis] - b[axis]) < .6).map(([a, b]) =>
      ({ at: a[axis], lo: Math.min(a[1 - axis], b[1 - axis]), hi: Math.max(a[1 - axis], b[1 - axis]) }));
    for (const line of lines) {
      const next = lines.filter(o => Math.abs(o.at - line.at) <= 1.6 && o.lo >= line.hi).sort((a, b) => a.lo - b.lo)[0];
      if (!next) continue;
      const mid = (line.hi + next.lo) / 2, length = (next.lo - line.hi) * metres;
      if (length < .4 || length > 3 || lines.some(o => Math.abs(o.at - line.at) <= 1.6 && o.lo < mid && o.hi > mid)) continue;
      const point = v => axis === 0 ? [line.at, v] : [v, line.at];
      found.push([point(line.hi), point(next.lo)]);
    }
  }
  return found;
}

test('floor props stand clear of doorway gaps and of each other', () => {
  for (const { name, data, floor, shown, px, metres } of floors) {
    const outline = floor.footprint.map(px);
    // Flat things up to 0.2 m are stepped over.
    const solid = data.props.filter(p => p.mount === 'floor' && p.kind !== 'cables' && p.height > .2);
    const covers = (p, [x, y], margin) => {
      const [ux, uy] = heading(p), [cx, cy] = centre(p), l = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) / 2;
      return Math.abs((x - cx) * ux + (y - cy) * uy) <= l + margin && Math.abs(-(x - cx) * uy + (y - cy) * ux) <= p.width / 2 + margin;
    };
    for (const [a, b] of doorways(shown, px, metres)) {
      const run = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / run, ny = (b[0] - a[0]) / run;
      // Floor on both sides makes it a doorway; an outside gap may be a window with things under the sill.
      const interior = [-1, 1].every(side => inside(outline, [(a[0] + b[0]) / 2 + side * nx * .8 / metres, (a[1] + b[1]) / 2 + side * ny * .8 / metres]));
      // The gap itself and this far either side of the wall, across the middle 80% of its width.
      const reach = (interior ? .45 : .2) / metres;
      const apron = Array.from({ length: 21 }, (_, i) => .1 + .8 * i / 20).flatMap(t => [-3, -2, -1, 0, 1, 2, 3].map(step =>
        [a[0] + (b[0] - a[0]) * t + nx * step / 3 * reach, a[1] + (b[1] - a[1]) * t + ny * step / 3 * reach]));
      for (const p of solid) assert.ok(!apron.some(q => covers(p, q, 0)), `${name}: ${p.id} stands in the gap ${a.map(Math.round)}-${b.map(Math.round)}`);
    }
    for (const p of solid) for (const q of solid) {
      if (p === q) continue;
      const points = samples(p, .3), shared = points.filter(point => covers(q, point, -.3)).length;
      assert.ok(shared <= points.length * .15, `${name}: ${p.id} overlaps ${q.id}`);
    }
  }
});

test('textiles stay inside their room', () => {
  for (const { data } of floors) for (const t of data.textiles) {
    const xs = data.rooms[t.room].map(q => q[0]), ys = data.rooms[t.room].map(q => q[1]);
    for (const [x, y] of t.polygon) {
      assert.ok(x >= Math.min(...xs) - .5 && x <= Math.max(...xs) + .5 && y >= Math.min(...ys) - .5 && y <= Math.max(...ys) + .5, `${t.id} leaves ${t.room}`);
    }
  }
});

/*
 * Anchors: centres of distinctive drawn objects, read from enlarged crops of each sheet
 * separately from the pack data, in drawn sheet pixels. Floor objects are expected at
 * the same spot moved onto the floor plane. One metre is 7 to 8 px, the tolerance is
 * 3.5 px. `face` is the sheet direction the model's front must point (null where symmetric).
 */
const ANCHORS = [
  ['B', 'water-tank', [814, 512], null],
  ['B', 'animus', [834, 578], [1, 0]],
  ['B', 'nano-bench-n', [904, 472], null],
  ['B', 'asm-crate', [905, 577], null],
  ['B', 'exo-pillar', [977, 458], null],
  ['B', 'exo-pod-n', [969, 484], [1, 0]],
  ['1F', 'lounge-table', [946, 453], null],
  ['1F', 'wh-case-w', [801, 547], null],
  ['2F', 'srv-console', [905, 470], [0, 1]],
  ['2F', 'cc-screens', [847, 428], [0, 1]],
  ['2F', 'meet-table', [1038, 383], null],
  ['2F', 'con-console-e', [1001, 437], [-1, 0]],
];

/** Every anchor that the (possibly transformed) layout misses. */
function misses(transform = p => p) {
  return ANCHORS.filter(([floor, id, at, face]) => {
    const record = floors.find(f => f.name === floor).raw.props.find(p => p.id === id);
    assert.ok(record, id);
    const p = transform(record, floor), [x, y] = centre(p);
    const [ex, ey] = at;
    if (Math.hypot(x - ex, y - ey) > 3.5) return true;
    if (!face) return false;
    const [hx, hy] = heading(p);
    return hx * face[0] + hy * face[1] < .9;
  }).map(([floor, id]) => `${floor}:${id}`);
}

test('hero models sit on their drawn objects and face the right way', () => {
  assert.deepEqual(misses(), []);
});

test('the anchors reject a one metre shift, a mirrored layout and a reversed model', () => {
  const move = (p, fn) => ({ ...p, from: fn(p.from), to: fn(p.to) });
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const shifted = misses((p, floor) => {
      const step = 1 / floors.find(f => f.name === floor).metres;
      return move(p, ([x, y]) => [x + dx * step, y + dy * step]);
    });
    assert.equal(shifted.length, ANCHORS.length, `shift ${dx},${dy} passed for some anchors`);
  }
  const mirrored = misses(p => move(p, ([x, y]) => [1832 - x, y]));
  assert.ok(mirrored.length >= ANCHORS.length - 1, `mirrored layout passed: ${mirrored.length}`);
  const reversed = misses(p => ({ ...p, from: p.to, to: p.from }));
  assert.equal(reversed.length, ANCHORS.filter(a => a[3]).length);
});

test('lights, stains and textiles stay on the plan', () => {
  for (const { data, floor, px } of floors) {
    const outline = floor.footprint.map(px);
    const near = q => inside(outline, q) || outline.some((a, i) => toSegment(q, a, outline[(i + 1) % outline.length]) < 6);
    for (const l of [...data.lights, ...data.stains]) assert.ok(near(l.at), `${l.at} off the plan`);
    // The research footprint omits part of the 2F west hall, so a textile may also sit in its own traced room.
    for (const t of data.textiles) for (const q of t.polygon) assert.ok(near(q) || overhang([q], data.rooms[t.room]) <= .51, `${t.id} off the plan`);
  }
});

// Every saved Nighthaven match committed under research/map3d/tracks: four on 2026-12-29.
const TRACKS = new URL('research/map3d/tracks/', root);
const MATCHES = readdirSync(TRACKS).filter(name => name.endsWith('.json.gz'))
  .map(name => JSON.parse(gunzipSync(readFileSync(new URL(name, TRACKS)))))
  .filter(match => String(match.map).startsWith('Nighthaven'));

test('the floor plane factors leave far fewer player samples inside furniture than the drawn spots', () => {
  const rounds = MATCHES.flatMap(match => match.rounds);
  const samplesByFloor = floors.map(({ floor, px }) => rounds.flatMap(r => Object.values(r.tracks).flat())
    .filter(s => Math.abs(s[3] - floor.zBase) < .12).map(s => px([s[1], s[2]])));
  floors.forEach(({ name, raw, data, metres }, index) => {
    const walked = samplesByFloor[index];
    const count = p => {
      const [ux, uy] = heading(p), [cx, cy] = centre(p), inset = .3 / metres;
      const l = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) / 2 - inset, w = p.width / 2 - inset;
      return l <= 0 || w <= 0 ? 0 : walked.filter(([x, y]) =>
        Math.abs((x - cx) * ux + (y - cy) * uy) <= l && Math.abs(-(x - cx) * uy + (y - cy) * ux) <= w).length;
    };
    const total = list => list.filter(p => p.mount === 'floor' && p.kind !== 'cables' && p.confidence !== 'low')
      .reduce((n, p) => n + count(p), 0);
    const moved = total(data.props), drawn = total(raw.props);
    assert.ok(moved < drawn * .8, `${name}: ${moved} samples on the floor plane, ${drawn} at the drawn spots`);
  });
});

test('floorScale is the fitted factor and records stay at drawn pixels', () => {
  assert.deepEqual(floors.map(f => f.raw.floorScale), [1.025, 1.04, 1.055]);
  for (const { raw, data } of floors) {
    for (const [i, p] of raw.props.entries()) if (p.mount !== 'floor') assert.equal(data.props[i], p, `${p.id} is not a floor prop`);
  }
});

// Where round one, which stored pre-scaled pixels, drew each floor prop (box centres).
// Left out: the nine it held back from scaling, and cafe-cooler, stair-bed and cafe-banquette,
// since retraced.
const ROUND_ONE = {
  'B': {
    'nano-bench-n': [908.1, 471.8], 'nano-bench-s': [908.1, 494.1], 'nano-capsule': [943.8, 489.7], 'water-tank': [813.8, 514.6],
    'tank-rail-n': [843.8, 500.7], 'tank-rail-s': [843.8, 527.9], 'tank-box': [862.0, 515.1], 'animus': [834.6, 580.9],
    'animus-desk': [858.5, 597.8], 'animus-case': [817.2, 597.4], 'asm-bench': [880.2, 565.6], 'asm-chest': [878.8, 577.1],
    'asm-generator': [878.3, 594.5], 'asm-crate': [908.1, 580.7], 'asm-locker': [937.9, 528.9], 'exo-console-n': [992.4, 484.1],
    'exo-console-s': [992.4, 515.6], 'exo-server': [996.0, 499.7], 'exo-racks': [995.0, 534.3], 'exo-cabinet': [995.4, 433.0],
    'exo-pillar': [981.9, 458.5], 'vend-machine': [1038.8, 433.1],
  },
  '1F': {
    'lobby-planter-w': [983.0, 244.7], 'lobby-planter-mid': [1031.7, 244.9], 'lobby-green-e': [1053.8, 260.2], 'lobby-green-w': [968.2, 261.2],
    'lobby-console': [1006.7, 270.9], 'lobby-console-e': [1027.0, 270.9], 'hall-unit': [976.5, 363.7],
    'office-crate': [995.5, 340.7], 'office-bin': [1010.1, 339.9], 'office-cabinet': [1010.8, 385.5], 'office-desk-red': [1011.1, 408.6],
    'office-unit': [1010.5, 445.6], 'white-counter': [1050.5, 396.7], 'curved-counter': [1047.8, 434.1],
    'kitchen-island-w': [1076.9, 409.2], 'kitchen-range': [1076.9, 426.6], 'kitchen-island-e': [1091.3, 409.4],
    'kitchen-rack': [1093.3, 428.9], 'kitchen-banquette': [1108.7, 424.0], 'kitchen-tall': [1113.8, 441.7], 'closet-drum-red': [1079.8, 461.4],
    'closet-drum-olive': [1079.8, 470.3], 'closet-rack': [1087.3, 468.5], 'vending-shelf': [1014.7, 517.6], 'lounge-chair-nw': [940.7, 429.2],
    'lounge-plant-n': [949.5, 429.0], 'lounge-sofa-n': [961.5, 429.0], 'lounge-daybed': [910.2, 440.9], 'lounge-sofa-l': [907.4, 464.3],
    'lounge-corner-table': [919.9, 464.3], 'lounge-sofa-s': [919.6, 476.3], 'lounge-table': [951.6, 453.6], 'lounge-chair-s': [958.6, 488.5],
    'lounge-plant-s': [968.7, 488.5], 'alcove-white': [884.5, 466.4], 'alcove-yellow': [884.3, 483.5], 'control-shelf': [789.5, 466.6],
    'control-bin': [797.7, 460.4], 'control-machine': [817.7, 461.7], 'control-counter': [799.5, 487.4], 'control-files': [790.5, 511.9],
    'control-desk-n': [846.8, 502.0], 'control-desk-s': [845.8, 516.8], 'control-chair': [832.2, 515.8], 'west-cases': [767.5, 404.7],
    'west-boxes': [785.7, 405.0], 'west-red': [765.7, 411.3], 'west-machine': [763.0, 452.6], 'cargo-unit': [850.1, 423.2],
    'stair-planter': [880.7, 382.9], 'wh-case-s': [813.0, 586.8], 'wh-tank': [855.4, 543.3], 'wh-locker': [868.0, 543.6],
    'wh-console': [865.8, 583.0], 'wh-cables-e': [846.0, 558.2], 'wh-cables-s': [807.8, 571.2], 'entry-cabinet': [761.5, 622.5],
    'entry-bench': [781.3, 624.1], 'storage-bench': [896.5, 517.6], 'storage-white': [900.1, 569.6], 'storage-crate': [932.9, 569.3],
    'storage-rack-w': [888.4, 589.5], 'storage-rack-e': [906.1, 589.4], 'storage-locker': [881.4, 540.0],
  },
  '2F': {
    'stairs-bed-s': [844.3, 400.4], 'stairs-bed-e': [885.5, 390.5], 'terrace-table': [964.6, 358.2], 'cc-screens': [851.7, 428.6],
    'cc-desk-n': [846.4, 464.8], 'cc-desk-w': [802.9, 505.1], 'cc-desk-e': [846.4, 505.1], 'cc-chair-n': [842.2, 473.2],
    'cc-chair-w': [798.7, 513.6], 'cc-chair-e': [843.0, 513.6], 'srv-rack-nw': [887.0, 425.7], 'srv-rack-w': [887.0, 447.9],
    'srv-console': [910.5, 471.6], 'srv-trays': [940.8, 503.3], 'it-desk': [922.4, 571.7], 'it-lamp': [887.6, 572.5],
    'it-shelf': [950.5, 573.8], 'con-console-e': [1010.8, 436.2], 'con-console-w': [963.3, 458.7], 'con-planter': [977.2, 458.7],
    'con-bed': [958.8, 422.6], 'el-unit': [997.8, 514.4], 'meet-table': [1050.8, 378.3], 'meet-sideboard': [1073.5, 394.1],
    'bal-hedge': [745.5, 573.2], 'bal-rail-n': [824.8, 557.9], 'bal-rail-e': [855.7, 577.9], 'bal-generator': [796.8, 596.0],
  },
};

test('the shared arrangeFloor keeps every floor prop within 0.4 m of round one', () => {
  for (const { name, data, metres } of floors) for (const [id, [x, y]] of Object.entries(ROUND_ONE[name])) {
    const [cx, cy] = centre(data.props.find(p => p.id === id));
    const off = Math.hypot(cx - x, cy - y) * metres;
    assert.ok(off <= .4, `${id} is ${off.toFixed(2)} m from round one`);
  }
});

const mined = blueprintStairs({ ...map, stairs });
const inPolygonOrEdge = (polygon, point) => inside(polygon, point) || polygon.some((a, i) => toSegment(point, a, polygon[(i + 1) % polygon.length]) < .02);

test('every flight the app draws has a stairwell covering it', () => {
  const real = mined.filter(f => f.drawFlight);
  assert.equal(real.length, 6);
  for (const stair of real) {
    const wells = floors[stair.from].raw.stairwells;
    const best = Math.max(...wells.map(well => 1 - uncoveredColumns(stair, well).length / stair.columns.length));
    assert.ok(best >= .95, `flight from ${floors[stair.from].name} at ${stair.columns[0].x}, ${stair.columns[0].y}: ${(best * 100).toFixed(1)}%`);
  }
  assert.equal(floors.reduce((n, f) => n + f.raw.stairwells.length, 0), real.length);
});

test('every other mined cell is inside a phantom polygon and no flight cell is', () => {
  for (const stair of mined) {
    const { raw, px } = floors[stair.from];
    for (const column of stair.columns) {
      const at = px([column.x, column.y]);
      const phantom = (raw.phantomStairs ?? []).filter(polygon => inPolygonOrEdge(polygon, at)).length;
      assert.equal(phantom, stair.drawFlight ? 0 : 1, `${column.x}, ${column.y} is in ${phantom} phantom polygons`);
    }
  }
});

test('phantom walls still match published spans', () => {
  for (const { name, data, shown, px } of floors) for (const f of data.phantomWalls) {
    const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .5;
    assert.ok(shown.walls.some(w => (same(px(w.a), f.a) && same(px(w.b), f.b)) || (same(px(w.a), f.b) && same(px(w.b), f.a))),
      `${name}: ${f.prop} names no span`);
  }
});

test('the 2F openings are unfloored, unwalked and clear of the stair holes', () => {
  const { raw, data, floor, px, metres } = floors[2];
  const rounds = MATCHES.flatMap(match => match.rounds);
  const walked = rounds.flatMap(r => Object.values(r.tracks).flat()).filter(s => Math.abs(s[3] - floor.zBase) < .25).map(s => px([s[1], s[2]]));
  const holes = stairOpenings(mined, 2).map(hole => hole.map(px));
  // The voids the renderer cuts, as stored: nothing scales them on the way.
  assert.equal(data.voids.length, OPENINGS_2F.length);
  const rails = data.props.filter(p => p.kind === 'railing' && p.room === 'balcony');
  assert.equal(rails.length, 2);
  for (const [i, placed] of data.voids.entries()) {
    const { id, room } = OPENINGS_2F[i];
    assert.ok(placed.every(point => inside(raw.rooms[room], point) || raw.rooms[room].some((a, k) =>
      toSegment(point, a, raw.rooms[room][(k + 1) % raw.rooms[room].length]) < .5)), `${id} leaves ${room}`);
    const area = Math.abs(placed.reduce((sum, [x, y], i) => sum + x * placed[(i + 1) % placed.length][1] - placed[(i + 1) % placed.length][0] * y, 0) / 2) * metres ** 2;
    const inOpening = walked.filter(point => inside(placed, point)).length;
    assert.ok(inOpening <= area, `${id}: ${inOpening} samples over ${area.toFixed(1)} m2`);
    for (const hole of holes) for (const point of hole) assert.ok(!inside(placed, point), `${id} overlaps a stair hole`);
    // No floor finish is painted anywhere inside an opening.
    const px1 = placed.map(p => p[0]), py1 = placed.map(p => p[1]);
    for (let x = Math.min(...px1) + .5; x < Math.max(...px1); x += 1) for (let y = Math.min(...py1) + .5; y < Math.max(...py1); y += 1) {
      const point = [x, y];
      if (!inside(placed, point) || placed.some((a, i) => toSegment(point, a, placed[(i + 1) % placed.length]) < .4)) continue;
      assert.ok(!data.regions.some(r => inside(r.polygon, point)), `${id} is floored at ${x}, ${y}`);
    }
    for (const p of data.props.filter(p => p.mount === 'floor')) assert.ok(!inside(placed, centre(p)), `${p.id} stands in ${id}`);
  }
  // Each balcony rail runs along an edge of its opening, within 3 px.
  for (const rail of rails) {
    const balcony = data.voids[OPENINGS_2F.findIndex(o => o.room === 'balcony')];
    const off = Math.min(...balcony.map((a, k) => toSegment(centre(rail), a, balcony[(k + 1) % balcony.length])));
    assert.ok(off < 3, `${rail.id} stands ${off.toFixed(1)} px off the opening`);
  }
});

test('bomb coverage describes only cases on the dressed floor', () => {
  const site = '2F Command Center, 2F Servers';
  assert.equal(bombCoverageLabel('nighthaven', '2F', site), '1 of 2 bombs shown · estimated');
  assert.equal(bombCoverageLabel('nighthaven', '1F', site), 'Bomb cover not shown');
  assert.equal(bombCoverageLabel('border', '2F', site), 'Bomb cover not shown');
  assert.equal(bombCoverageLabel('nighthaven', '2F', null), 'Site unknown · bombs omitted');
});

test('the Command Center bomb stands only in rounds played on its site', () => {
  const bombs = objectiveBombs('nighthaven', '2F', '2F Command Center, 2F Servers');
  assert.deepEqual(bombs.map(bomb => bomb.id), ['2F Command Center']);
  for (const [map, floor, site] of [['nighthaven', '2F', 'B Assembly, B Tank'], ['nighthaven', '1F', '2F Command Center, 2F Servers'],
    ['nighthaven', '2F', null], ['chalet', '2F', '2F Command Center, 2F Servers']]) assert.deepEqual(objectiveBombs(map, floor, site), []);
});
