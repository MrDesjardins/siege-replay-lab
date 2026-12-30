/**
 * Clubhouse Detailed pack. Run from the repo root:
 *   node --experimental-strip-types --test ui/scripts/test-pack-clubhouse.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import { arrangeFloor, sheetWalls } from '../src/aim/theater/quality/placement.ts';
import { placeProp } from '../src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared, matrix } from '../src/aim/theater/quality/props/kit.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import pack from '../src/aim/theater/quality/maps/clubhouse/index.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const root = new URL('../../', import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const map = json('research/map3d/clubhouse.json');
const mined = json('research/map3d/stairs/clubhouse.json');
const builders = { ...COMMON_BUILDERS, ...pack.builders };
const planFloor = name => map.floors.find(f => f.name === name);
const projector = floor => sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
const unprojector = floor => {
  const to = projector(floor), o = to([0, 0]), east = to([1600, 0]), south = to([0, 900]);
  return ([x, y]) => [(x - o[0]) * 1600 / (east[0] - o[0]), (o[1] - y) * 900 / (o[1] - south[1])];
};

const inside = (polygon, [x, y]) => polygon.reduce((hit, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !hit : hit;
}, false);
const toSegment = ([px, py], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
};
const outside = (polygon, point) => inside(polygon, point) ? 0
  : Math.min(...polygon.map((a, i) => toSegment(point, a, polygon[(i + 1) % polygon.length])));
function samples({ centre, yaw, length, width }, shrink = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), points = [];
  const l = Math.max(0, length - 2 * shrink), w = Math.max(0, width - 2 * shrink);
  const nx = Math.max(1, Math.ceil(l / .08)), ny = Math.max(1, Math.ceil(w / .08));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const x = -l / 2 + l * i / nx, y = -w / 2 + w * j / ny;
    points.push([centre[0] + x * c - y * s, centre[1] + x * s + y * c]);
  }
  return points;
}

/** Builds one record with its builder; returns world bounds, triangles and coloured vertices. */
function build(record, floor) {
  const at = placeProp(record, projector(floor));
  const prop = new Prop();
  builders[record.kind](prop, { L: at.length, W: at.width, H: record.height, variant: record.variant ?? 0 });
  const pose = matrix(at.centre[0], at.centre[1], floor.zBase, at.yaw);
  const box = new THREE.Box3(), vertices = [];
  let triangles = 0;
  const add = (geometry, transform, color) => {
    const copy = geometry.clone().applyMatrix4(transform);
    const position = copy.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(position, i);
      assert.ok(Number.isFinite(v.x + v.y + v.z), `${record.id} has a non-finite vertex`);
      box.expandByPoint(v);
      vertices.push([v.x, v.y, v.z, color]);
    }
    triangles += (copy.getIndex()?.count ?? position.count) / 3;
    copy.dispose();
  };
  for (const part of prop.parts) add(part.geometry, pose, part.color);
  for (const instance of prop.instances) add(instance.geometry, pose.clone().multiply(instance.matrix), instance.color);
  prop.parts.forEach(part => part.geometry.dispose());
  return { at, box, triangles, vertices };
}

// Sheet outlines (px x0, y0, x1, y1) read off enlarged crops of the printed sheets, not copied
// from the floor files. They catch a moved or resized record; turned models are checked below.
const ANCHORS = {
  B: {
    'club-table': [861, 340, 884, 414], 'case-stack-b': [973, 213, 998, 245], 'case-stack-c': [983, 272, 1017, 297],
    'white-unit': [956, 457, 986, 474], 'sheet-table': [977, 373, 1003, 418],
  },
  '1F': {
    'pool-table': [603, 411, 633, 466], 'u-bar': [753, 321, 819, 368], island: [872, 161, 887, 200],
    'pole-stage': [425, 520, 469, 564], 'grate-a': [1006, 621, 1031, 647], 'grate-b': [1036, 621, 1063, 647],
    'bike-north': [1022, 600, 1060, 611],
  },
  '2F': {
    bed: [781, 428, 820, 474], 'construction-table': [911, 413, 949, 434], 'cash-table': [1019, 327, 1070, 346],
    'cash-blocks': [1095, 399, 1111, 431], 'cctv-desk': [1043, 497, 1112, 515], 'gym-weights': [684, 384, 713, 404],
  },
};

function anchorFailures(scene) {
  const failures = [];
  for (const fp of scene.floors) {
    const floor = planFloor(fp.source.floor), sheet = unprojector(floor);
    for (const [id, [x0, y0, x1, y1]] of Object.entries(ANCHORS[fp.source.floor])) {
      const record = fp.props.find(p => p.id === id);
      if (!record) { failures.push(`${id} missing`); continue; }
      const { box } = build(record, floor);
      const [left, top] = sheet([box.min.x, box.max.y]), [right, bottom] = sheet([box.max.x, box.min.y]);
      const centre = Math.hypot((left + right - x0 - x1) / 2, (top + bottom - y0 - y1) / 2);
      // Loose items and table legs need not fill the printed outline, but may not spill past it.
      const spill = Math.max(right - left - (x1 - x0), bottom - top - (y1 - y0));
      const short = Math.min((right - left) / (x1 - x0), (bottom - top) / (y1 - y0));
      if (centre > 5) failures.push(`${id} centre off by ${centre.toFixed(1)} px`);
      if (spill > 6 || short < .55) failures.push(`${id} size ${(right - left).toFixed(0)}x${(bottom - top).toFixed(0)} px`);
    }
  }
  return failures;
}

test('Floor files still belong to the sheets they were traced on', t => {
  const absent = [];
  for (const fp of pack.floors) {
    const floor = planFloor(fp.source.floor);
    assert.equal(fp.source.sheet, floor.sheet);
    assert.equal(fp.source.image, floor.image);
    const bytes = sheetBytes(fp.source.image);
    if (!bytes) { absent.push(fp.source.image); continue; }
    assert.equal(createHash('sha256').update(bytes).digest('hex'), fp.source.sha256, fp.source.floor);
    let at = 2;
    while (bytes[at + 1] !== 0xc0 && bytes[at + 1] !== 0xc2) at += 2 + bytes.readUInt16BE(at + 2);
    assert.deepEqual([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)], fp.source.size);
  }
  assert.deepEqual(pack.floors.map(f => f.source.floor), ['B', '1F', '2F']);
  skipAbsent(t, absent);
});

const OPEN = ['2F/northstair', '2F/garagevoid'];
// `below-` records stand in an opening, on the floor underneath, and are only seen from above.
const sunken = record => record.id.startsWith('below-');

test('Ids are unique, kinds are known and every reference resolves', () => {
  assert.deepEqual(Object.keys(pack.builders).filter(kind => kind in COMMON_BUILDERS), []);
  const ids = pack.floors.flatMap(f => [...f.props, ...f.textiles].map(r => `${f.source.floor}/${r.id}`));
  assert.equal(new Set(ids).size, ids.length);
  const used = new Set();
  for (const fp of pack.floors) {
    const published = detailContent('clubhouse', planFloor(fp.source.floor)).furniture.map(item => item.id);
    const replaced = fp.props.flatMap(p => p.replaces ?? []);
    assert.equal(new Set(replaced).size, replaced.length);
    assert.deepEqual(replaced.filter(id => !published.includes(id)), []);
    // Nothing published may be left to draw a second time.
    assert.deepEqual(published.filter(id => !replaced.includes(id)), [], fp.source.floor);
    for (const record of fp.props) {
      used.add(record.kind);
      assert.ok(record.kind in builders, `${record.id}: unknown kind ${record.kind}`);
      assert.ok(record.room in fp.rooms, `${record.id}: unknown room ${record.room}`);
    }
    for (const entry of [...fp.textiles, ...fp.regions, ...fp.walls]) assert.ok(entry.room in fp.rooms, `unknown room ${entry.room}`);
    for (const room of Object.keys(fp.rooms)) {
      // The 2F north stair room and the space over the garage are openings: walls only.
      if (!OPEN.includes(`${fp.source.floor}/${room}`)) assert.ok(fp.regions.some(r => r.room === room), `${room} has no floor finish`);
      assert.ok(fp.walls.some(r => r.room === room), `${room} has no wall finish`);
    }
    for (const phantom of fp.phantomWalls) {
      assert.ok(fp.props.some(p => p.id === phantom.prop), `phantom names ${phantom.prop}`);
      const project = projector(planFloor(fp.source.floor));
      const [a, b] = [project(phantom.a), project(phantom.b)];
      const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .08;
      assert.ok(planFloor(fp.source.floor).walls.some(w => w.kind !== 'breakable'
        && (near(w.a, a) && near(w.b, b) || near(w.a, b) && near(w.b, a))), `${phantom.prop}: no such solid wall`);
    }
  }
  assert.deepEqual(Object.keys(pack.builders).filter(kind => !used.has(kind)), [], 'unused builders');
});

test('Every model builds, keeps a plausible size and fits the floor budget', () => {
  for (const fp of pack.floors) {
    const floor = planFloor(fp.source.floor);
    let triangles = 0;
    for (const record of fp.props) {
      const built = build(record, floor);
      triangles += built.triangles;
      const { at, box } = built;
      // The slab seen through the opening is the whole garage bay.
      assert.ok(at.length > .05 && at.width > .05 && (sunken(record) || at.length < 7 && at.width < 10), `${record.id} ${at.length}x${at.width}`);
      const xs = at.footprint.map(p => p[0]), ys = at.footprint.map(p => p[1]);
      const slack = record.mount === 'floor' ? .25 : .45;
      assert.ok(box.min.x >= Math.min(...xs) - slack && box.max.x <= Math.max(...xs) + slack
        && box.min.y >= Math.min(...ys) - slack && box.max.y <= Math.max(...ys) + slack, `${record.id} overhangs its footprint`);
      if (sunken(record)) {
        assert.equal(record.room, 'garagevoid', record.id);
        assert.ok(box.max.z < floor.zBase - .5 && box.min.z > floor.zBase - 4.2, `${record.id} is not down in the garage`);
        continue;
      }
      assert.ok(box.min.z >= floor.zBase - .03, `${record.id} sinks`);
      assert.ok(box.max.z <= floor.zBase + floor.height + .05, `${record.id} passes the ceiling`);
      if (record.mount === 'floor') assert.ok(box.min.z <= floor.zBase + .1, `${record.id} floats`);
    }
    clearShared();
    assert.ok(triangles < 300_000, `${fp.source.floor}: ${triangles} triangles`);
    // The brief's "under 100 if possible" is passed on 1F by the lounge, bar and garage dressing.
    assert.ok(fp.props.length < 120, `${fp.source.floor}: ${fp.props.length} props`);
  }
});

test('Footprints stay in their rooms, out of walls and off stair cells', () => {
  const problems = [];
  for (const [index, fp] of pack.floors.entries()) {
    const floor = planFloor(fp.source.floor), project = projector(floor);
    const rooms = Object.fromEntries(Object.entries(fp.rooms).map(([id, polygon]) => [id, polygon.map(project)]));
    const phantom = fp.phantomWalls.map(p => [project(p.a), project(p.b)]);
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .08;
    const walls = floor.walls.filter(w => !phantom.some(([a, b]) => near(w.a, a) && near(w.b, b) || near(w.a, b) && near(w.b, a)));
    // The traced flights of this floor and the openings where the floor below comes up. The mined
    // columns are not used here: they also hold places where players climbed onto furniture.
    // A flight that rises to within 1.5 m of this floor comes through an opening in it.
    const below = pack.floors[index - 1];
    const openings = !below ? [] : below.stairwells.flatMap(well => well.runs)
      .filter(run => planFloor(below.source.floor).zBase + Math.max(...run.heights) >= floor.zBase - 1.5);
    const flights = [...fp.stairwells.flatMap(well => well.runs), ...openings].map(run => run.box);
    const within = boxes => ([x, y]) => boxes.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1);
    // Textiles may lie beside an opening, never across it (a quarter-metre cell of slack at the rim).
    // Landings up to 1.2 m down count as floor, because many 1F rooms sit 1 m low in the tracks.
    const voids = openings.filter(run => planFloor(below.source.floor).zBase + Math.min(...run.heights) < floor.zBase - 1.2)
      .map(({ box: [x0, y0, x1, y1] }) => [x0 + .25, y0 + .25, x1 - .25, y1 - .25]);
    for (const textile of fp.textiles) {
      const polygon = textile.polygon.map(project);
      const over = voids.some(([x0, y0, x1, y1]) => {
        for (let x = x0; x <= x1; x += .1) for (let y = y0; y <= y1; y += .1) if (inside(polygon, [x, y])) return true;
        return false;
      });
      if (over) problems.push(`textile ${textile.id} lies over a stair opening`);
    }
    const shown = arrangeFloor(fp, sheetWalls(project, floor.walls)).props;
    for (const record of fp.props) {
      if (sunken(record)) continue; // dressing under the floor: it need not sit inside the rim
      // The 2F rim is stored where it is, so the rails on it are checked where they are drawn.
      const at = placeProp(record.kind === 'guardRail' ? shown.find(r => r.id === record.id) : record, project), floorMounted = record.mount === 'floor';
      const out = Math.max(...samples(at, floorMounted ? 0 : .06).map(p => outside(rooms[record.room], p)));
      if (out > (record.kind === 'guardRail' ? .2 : floorMounted ? .12 : .3)) problems.push(`${record.id} leaves ${record.room} by ${out.toFixed(2)} m`);
      if (!floorMounted) continue;
      const core = samples(at, .1);
      for (const wall of walls) {
        const depth = Math.max(...core.map(p => wall.thickness / 2 - toSegment(p, wall.a, wall.b)));
        if (depth > .12) problems.push(`${record.id} enters a wall by ${depth.toFixed(2)} m`);
      }
      if (record.height > .1 && record.kind !== 'guardRail' && core.some(within(flights))) {
        problems.push(`${record.id} stands on a flight`);
      }
    }
    for (const textile of fp.textiles) {
      const out = Math.max(...textile.polygon.map(project).map(p => outside(rooms[textile.room], p)));
      if (out > .15) problems.push(`textile ${textile.id} leaves ${textile.room} by ${out.toFixed(2)} m`);
    }
  }
  assert.deepEqual(problems, []);
});

// A window with no span in the plan, under which the sheet prints a counter players vault.
const IN_GAP = { 'counter-e-north': 'counter under the east kitchen window' };

/** Breaks in a wall line 0.5 to 2.7 m wide: doorways and passages. */
function wallGaps(floor, sheet) {
  const spans = [...floor.walls, ...(floor.windows ?? [])], gaps = [];
  for (const axis of [0, 1]) {
    const lines = [];
    for (const wall of spans) {
      const a = sheet(wall.a), b = sheet(wall.b);
      if (Math.abs(a[axis] - b[axis]) > 1.5) continue;
      const at = (a[axis] + b[axis]) / 2;
      let line = lines.find(entry => Math.abs(entry.at - at) < 4);
      if (!line) lines.push(line = { at, runs: [] });
      line.runs.push([Math.min(a[1 - axis], b[1 - axis]), Math.max(a[1 - axis], b[1 - axis])]);
    }
    for (const { at, runs } of lines) {
      runs.sort((p, q) => p[0] - q[0]);
      let end = runs[0][1];
      for (const [start, stop] of runs.slice(1)) {
        if (start - end > 8 && start - end < 42) gaps.push({ axis, at, from: end, to: start });
        end = Math.max(end, stop);
      }
    }
  }
  return gaps;
}

test('Floor props leave wall gaps and passages open', () => {
  const problems = [];
  for (const fp of pack.floors) {
    const floor = planFloor(fp.source.floor), sheet = unprojector(floor), project = projector(floor);
    const gaps = wallGaps(floor, sheet);
    assert.ok(gaps.length > 3, `${fp.source.floor}: no gaps found`);
    for (const record of fp.props.filter(r => r.mount === 'floor' && r.height > .1 && !(r.id in IN_GAP))) {
      const points = samples(placeProp(record, project), .08).map(sheet);
      for (const { axis, at, from, to } of gaps) {
        if (points.some(p => p[1 - axis] > from + 3 && p[1 - axis] < to - 3 && Math.abs(p[axis] - at) < 5)) {
          problems.push(`${record.id} stands in the gap at ${axis ? 'y' : 'x'} ${at.toFixed(0)} (${from.toFixed(0)}-${to.toFixed(0)})`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('Models stand on their printed sheet outlines; a pack shifted 1 m does not', () => {
  assert.deepEqual(anchorFailures(pack), []);
  const moved = (change) => ({ ...pack, floors: pack.floors.map(f => ({ ...f, props: f.props.map(change) })) });
  const shift = moved(p => ({ ...p, from: [p.from[0] + 15.5, p.from[1]], to: [p.to[0] + 15.5, p.to[1]] })); // about 1 m
  const failed = new Set(anchorFailures(shift).map(line => line.split(' ')[0]));
  for (const floor of Object.values(ANCHORS)) assert.deepEqual(Object.keys(floor).filter(id => !failed.has(id)), []);
});

test('One-sided details face the way the sheet shows; a turned model does not', () => {
  /** Mean sheet offset from the footprint centre of the vertices the filter picks. */
  const lean = (floorName, record, pick) => {
    const floor = planFloor(floorName);
    const { at, vertices } = build(record, floor);
    const picked = vertices.filter(([, , z, color]) => pick(z - floor.zBase, color));
    assert.ok(picked.length, `${record.id}: nothing to measure`);
    const x = picked.reduce((sum, v) => sum + v[0], 0) / picked.length - at.centre[0];
    const y = picked.reduce((sum, v) => sum + v[1], 0) / picked.length - at.centre[1];
    return [x, y]; // world: +x east, +y north
  };
  const is = hex => (_, color) => color.toLowerCase() === hex;
  const CHECKS = [
    ['B', 'chair-w0', z => z > .65, v => v[0] < -.1, 'west chairs keep their backs to the west'],
    ['B', 'chair-head', z => z > .8, v => v[1] < -.1, 'head chair backs onto the south'],
    ['1F', 'u-bar', is('#e8402c'), v => v[1] < -.3, 'lit bar front faces south'],
    ['1F', 'stage-sofa', z => z > .65, v => v[1] < -.1, 'stage sofa backs onto the south wall'],
    ['1F', 'stall-a', is('#eef0ee'), v => v[1] > .3, 'cubicle cisterns are on the north wall'],
    ['2F', 'bed', is('#e4e0d4'), v => v[1] > .4, 'pillows are at the north end of the bed'],
    ['2F', 'cctv-desk', is('#15171a'), v => v[1] > .1, 'monitors stand at the north edge, facing the seat'],
  ];
  for (const [floorName, id, pick, holds, what] of CHECKS) {
    const record = pack.floors.find(f => f.source.floor === floorName).props.find(p => p.id === id);
    assert.ok(holds(lean(floorName, record, pick)), what);
    assert.ok(!holds(lean(floorName, { ...record, from: record.to, to: record.from }, pick)), `${id}: check passes when turned round`);
  }
});

test('Floor scales are the fitted ones', () => {
  assert.deepEqual(pack.floors.map(f => f.floorScale), [1.01, 1.02, 1.03]);
});

test('Every mined flight the app draws is authored or marked as no stair', () => {
  const stairs = blueprintStairs({ ...map, stairs: mined });
  for (const fp of pack.floors) {
    const i = map.floors.findIndex(f => f.name === fp.source.floor), project = projector(planFloor(fp.source.floor));
    const phantom = (fp.phantomStairs ?? []).map(polygon => polygon.map(project));
    for (const stair of stairs.filter(s => s.from === i && s.drawFlight)) {
      const covered = fp.stairwells.some(well => uncoveredColumns(stair, well).length <= stair.columns.length * .05);
      const denied = stair.columns.filter(c => phantom.some(p => inside(p, [c.x, c.y]))).length >= stair.columns.length * .9;
      assert.ok(covered !== denied, `${fp.source.floor}: drawn flight of ${stair.columns.length} cells, covered ${covered}, phantom ${denied}`);
    }
  }
});

test('Stair runs cover at least 95% of the mined columns', () => {
  const stairs = blueprintStairs({ ...map, stairs: mined });
  for (const fp of pack.floors) {
    const i = map.floors.findIndex(f => f.name === fp.source.floor);
    for (const well of fp.stairwells) {
      const best = Math.max(...stairs.filter(s => s.from === i).map(s => 1 - uncoveredColumns(s, well).length / s.columns.length));
      assert.ok(best >= .95, `${fp.source.floor} ${well.id}: ${best.toFixed(3)}`);
    }
  }
});

// Saved positions walk through these although the sheet prints them there. Keep the reason.
const WALKED = {
  'chair-w0': 'small chair; tracks cross the whole chair row', 'chair-w1': 'as chair-w0', 'chair-w2': 'as chair-w0',
  'chair-w3': 'as chair-w0', 'chair-head': 'as chair-w0', 'supply-crate': '8 samples at one edge',
  'chair-stack': '6 samples, loose chairs', 'gym-weights': 'loose knee-high weights',
  'garage-jerry': 'loose knee-high cans; 21 samples once the 2026-12-28 match was added',
  'pool-bench': '5 samples, from the 2026-12-28 match',
  // Both passed as drawn; applying floorScale moves them a few pixels into an edge that is walked.
  'case-rack': '32 samples, all in the half nearest the wall, once scaled (0.60)', 'stage-arcade': '6 samples, 5 in its front half',
};

test('Saved positions do not walk through floor props beyond the listed cases', () => {
  const dir = new URL('research/map3d/tracks/', root);
  const points = [];
  for (const file of readdirSync(dir).filter(f => f.endsWith('.gz'))) {
    const data = JSON.parse(gunzipSync(readFileSync(new URL(file, dir))));
    if (!(data.slug === 'clubhouse' || String(data.map).toLowerCase().startsWith('clubhouse'))) continue;
    // Positions only: the track keys name players and are never read.
    for (const round of data.rounds) for (const track of Object.values(round.tracks)) for (const [, x, y, z] of track) points.push([x, y, z]);
  }
  assert.ok(points.length > 10_000, 'no Clubhouse tracks');
  const problems = [], ids = new Set(pack.floors.flatMap(f => f.props.map(p => p.id)));
  assert.deepEqual(Object.keys(WALKED).filter(id => !ids.has(id)), []);
  for (const fp of pack.floors) {
    const floor = planFloor(fp.source.floor), project = projector(floor);
    const band = points.filter(p => p[2] >= floor.zBand[0] && p[2] < floor.zBand[1] + .9);
    const rooms = {};
    for (const [room, polygon] of Object.entries(fp.rooms)) {
      // Some rooms sit a metre below the sheet's level, so each takes the mode of its own positions.
      const world = polygon.map(project), here = band.filter(p => inside(world, p));
      const heights = new Map();
      for (const p of here) { const k = Math.round(p[2] * 10) / 10; heights.set(k, (heights.get(k) ?? 0) + 1); }
      const mode = [...heights].sort((a, b) => b[1] - a[1])[0];
      const level = mode && mode[1] > 30 ? mode[0] : floor.zBase;
      const area = Math.abs(world.reduce((sum, [x, y], i) => sum + x * world[(i + 1) % world.length][1] - y * world[(i + 1) % world.length][0], 0)) / 2;
      rooms[room] = { level, density: here.filter(p => p[2] - level < .25 && p[2] - level > -.4).length / area };
    }
    // Nobody stands over the opening at this level (a few samples are drops through its north edge).
    if ('garagevoid' in rooms) assert.ok(rooms.garagevoid.density < .05 * rooms.catwalk.density, 'the garage opening is walked');
    // Props where the renderer draws them: moved by floorScale, stopping at room edges and walls.
    const drawn = arrangeFloor(fp, sheetWalls(project, floor.walls)).props;
    for (const record of drawn.filter(r => r.mount === 'floor' && r.height > .1 && !sunken(r))) {
      const at = placeProp(record, project), c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      const { level, density } = rooms[record.room];
      const walked = band.filter(([x, y, z]) => {
        const dx = x - at.centre[0], dy = y - at.centre[1];
        return Math.abs(dx * c + dy * s) <= at.length / 2 - .12 && Math.abs(dy * c - dx * s) <= at.width / 2 - .12
          && z - level < .25 && z - level > -.4;
      }).length;
      const ratio = walked / Math.max(.02, (at.length - .24) * (at.width - .24)) / Math.max(1e-6, density);
      if (walked > 4 && ratio > .45 && !(record.id in WALKED)) problems.push(`${record.id} walked ${walked} times, ${ratio.toFixed(2)} of room density`);
    }
  }
  assert.deepEqual(problems, []);
});
