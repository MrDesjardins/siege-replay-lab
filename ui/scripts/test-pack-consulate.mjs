// Consulate Detailed-mode pack. Run from the repo root:
//   node --max-old-space-size=2048 --experimental-strip-types --test ui/scripts/test-pack-consulate.mjs
// Assertions compare numbers and booleans only, so a failure prints a short message.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/consulate/index.ts';
import { SPIRALS, RISE } from '../src/aim/theater/quality/maps/consulate/spiral.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { placeProp } from '../src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/consulate.json');
const stairData = load('../../research/map3d/stairs/consulate.json');
const SHEET = [1600, 900];

/** Pack floors paired with their plan floors. */
const floors = pack.floors.map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  const { shown } = displayedPlan(map, floor, masks, true);
  const place = list => list.map(record => ({ record, at: placeProp(record, to) }));
  // `placed` is as traced on the sheet; `drawn` carries the floor-scale correction the app applies.
  return { name: scene.source.floor, scene, floor, to, shown, placed: place(scene.props), drawn: place(drawnFloor(floor, { data: scene }, to, map).props) };
});

// Read from the sheets, independently of the pack's own numbers.
const EXPECT = {
  B: {
    // Door marks drawn on the sheet; the plan has no passages here.
    doors: [[948, 529], [1000, 529], [1000, 555], [914, 568], [977, 568], [964, 590], [902.5, 543], [847, 540],
      [1051, 624], [1110, 597], [1118, 558]],
    facing: { 'red-car': 'E', 'serving-counter': 'N', 'cctv-desk': 'S', 'rack-west-a': 'W', 'rack-east-b': 'E',
      'nook-west': 'E', 'nook-east': 'W', 'wall-racks-middle': 'W', 'cafe-fridge': 'N' },
    // Centres read by eye from enlarged crops. `a+b` anchors the midpoint of two props sharing an outline.
    anchors: { 'red-car': [847, 601], 'serving-counter': [937, 610], 'red-sideboard': [954, 572.5],
      'rack-west-a+rack-west-b': [1052.5, 561], 'rack-east-a+rack-east-b': [1089, 561], 'column-east': [1090.5, 548.5],
      'white-van': [802, 588], lumber: [973.8, 623], 'work-pallet': [997, 607] },
    stairwells: 2,
  },
  '1F': {
    doors: [[902, 512], [861, 552], [861, 612], [833, 612], [932, 576], [932, 516], [955, 532], [964, 602], [1008, 602], [964, 645],
      [964, 677], [996, 520], [1008, 532], [1055, 520], [1055, 582], [1008, 601], [1065, 603], [1065, 509], [1126, 619],
      [1074, 485], [818, 543]],
    // Yellow cross-hatched floor traps drawn on the sheet; the plan lists only one of them.
    hatches: [[889, 573, 903, 588], [1016, 510, 1031, 523], [1101, 512, 1115, 526], [1084, 614, 1094, 630]],
    facing: { 'grand-piano': 'W', 'teal-sofa': 'E', 'pale-case': 'S', 'reception-desk': 'S', 'teller-counter-west': 'W',
      'visa-window-north': 'W', 'clerk-desk-north': 'W', 'window-seat-north': 'E' },
    anchors: { 'round-garden': [963.5, 466], 'teal-sofa': [955, 574.5], 'reception-desk': [965.5, 616.5], 'hall-pillar': [850.5, 532.7],
      'visa-pillar-a': [1083.5, 536], 'visa-pillar-e': [1106.5, 586.5], 'case-north': [908, 557], 'kerb-west+kerb-east': [964.5, 567.5] },
    stairwells: 2,
  },
  '2F': {
    // Door marks (paired white ticks on the sheet's walls); the plan lists no passages on this floor.
    doors: [[875, 509], [935, 520], [966, 509], [1001, 527], [946, 549], [967, 573], [1039, 507], [1044, 542], [1029, 564],
      [1090, 527], [1090, 599], [852, 577], [818, 587], [896, 631], [944, 623], [1002, 631], [969, 647]],
    hatches: [[828, 560, 842, 574], [1065, 555, 1080, 570]],
    facing: { 'gallery-rail': 'N', 'consul-desk': 'N', 'long-desk': 'S', 'copy-counter': 'S', 'front-counter': 'S' },
    anchors: { 'garden-well': [964, 466], 'basin-west': [888, 512], 'basin-east': [895.5, 512], 'gallery-rail': [896.5, 555.7],
      'copy-counter+copy-counter-east': [1063, 511], 'front-counter': [1113, 512.5] },
    stairwells: 0,
  },
};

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
const segmentGap = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/** The footprint pulled in by `by` metres on every side, so flush contact passes. */
const shrunk = ({ centre, yaw, length, width }, by) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const l = Math.max(.01, length / 2 - by), w = Math.max(.01, width / 2 - by);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) =>
    [centre[0] + i * l * c - j * w * s, centre[1] + i * l * s + j * w * c]);
};
const corners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const names = list => list.slice(0, 6).join('; ') + (list.length > 6 ? ` (+${list.length - 6})` : '');

test('each floor is pinned to the sheet it was traced on', t => {
  const absent = [];
  assert.equal(pack.map, map.map);
  assert.equal(floors.map(f => f.name).join(), Object.keys(EXPECT).join());
  for (const { scene, floor } of floors) {
    assert.equal(scene.source.image, floor.image);
    assert.equal(scene.source.sheet, floor.sheet);
    assert.equal(scene.source.size.join(), SHEET.join());
    const bytes = sheetBytes(scene.source.image);
    if (!bytes) { absent.push(scene.source.image); continue; }
    assert.equal(jpegSize(bytes).join(), SHEET.join());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), scene.source.sha256, scene.source.image);
  }
  skipAbsent(t, absent);
});

test('ids, rooms and kinds are consistent', () => {
  for (const key of Object.keys(pack.builders)) assert.ok(!(key in COMMON_BUILDERS), `${key} repeats a CommonKind`);
  for (const { name, scene } of floors) {
    const ids = [...scene.props, ...scene.textiles].map(item => item.id);
    assert.equal(new Set(ids).size, ids.length, name + ' repeats an id');
    for (const item of [...scene.props, ...scene.textiles, ...scene.regions, ...scene.walls]) {
      assert.ok(scene.rooms[item.room], `${name} ${item.id ?? item.finish} names an unknown room ${item.room}`);
    }
    for (const prop of scene.props) assert.ok(pack.builders[prop.kind] ?? COMMON_BUILDERS[prop.kind], `${prop.id}: unknown kind ${prop.kind}`);
    for (const room of Object.keys(scene.rooms)) {
      assert.ok(scene.regions.some(r => r.room === room), `${name} ${room} has no floor finish`);
      assert.ok(scene.walls.some(w => w.room === room), `${name} ${room} has no wall finish`);
    }
  }
});

test('props and textiles stay in their room', () => {
  const out = [];
  for (const { name, scene, floor, placed, drawn } of floors) {
    const [[a, , e], [, c, f]] = floor.pixelToWorld;
    for (const { record, at } of [...placed, ...drawn]) {
      // A curved flight's square footprint overhangs the rounded bay; its treads are checked below.
      if (record.kind === 'curvedStair') continue;
      // A wall item sits in the wall's thickness, outside the room's inner face: test just in front of it.
      const reach = at.length / 2 + .3;
      const front = [at.centre[0] + Math.cos(at.yaw) * reach, at.centre[1] + Math.sin(at.yaw) * reach];
      for (const [x, y] of record.mount === 'wall' ? [front] : shrunk(at, .2)) {
        const pixel = [(x - e) / a, (y - f) / c];
        if (!inside(pixel, scene.rooms[record.room])) { out.push(`${name} ${record.id} at ${pixel.map(Math.round)}`); break; }
      }
    }
    for (const cloth of scene.textiles) {
      const room = scene.rooms[cloth.room];
      const mid = [0, 1].map(k => cloth.polygon.reduce((sum, p) => sum + p[k], 0) / cloth.polygon.length);
      if (!cloth.polygon.every(([x, y]) => inside([x + (mid[0] - x) * .15, y + (mid[1] - y) * .15], room))) out.push(`${name} ${cloth.id}`);
    }
  }
  assert.ok(out.length === 0, names(out));
});

test('floor props stand clear of displayed walls, doors, hatches and stair flights', () => {
  const bad = [];
  for (const { name, scene, to, shown, placed, drawn } of floors) {
    for (const { record, at } of [...placed, ...drawn]) {
      if (record.mount !== 'floor') continue;
      const footprint = shrunk(at, .12), label = `${name} ${record.id}`;
      // A wall the pack declares as not on the sheet, named for this prop alone.
      const unpainted = scene.phantomWalls.filter(entry => entry.prop === record.id).map(entry => [to(entry.a), to(entry.b)]);
      const phantom = wall => unpainted.some(([a, b]) => segmentGap(wall.a, a, b) < .2 && segmentGap(wall.b, a, b) < .2);
      for (const wall of shown.walls) if (!phantom(wall) && touches(footprint, wall.a, wall.b)) bad.push(`${label} crosses a wall`);
      for (const door of shown.passages) if (touches(footprint, door.a, door.b)) bad.push(`${label} blocks a passage`);
      for (const pixel of EXPECT[name].doors) {
        const door = to(pixel);
        if (inside(door, footprint) || footprint.some((p, i) => segmentGap(door, p, footprint[(i + 1) % 4]) < .45)) bad.push(`${label} blocks the door at ${pixel}`);
      }
      for (const sheet of EXPECT[name].hatches ?? []) {
        const trap = corners(sheet).map(to);
        const middle = [0, 1].map(k => trap.reduce((sum, p) => sum + p[k], 0) / 4);
        if (trap.some((p, i) => touches(footprint, p, trap[(i + 1) % 4])) || inside(middle, footprint)) bad.push(`${label} covers a floor trap`);
      }
      for (const { center: [hx, hy], size: [w, h] } of shown.hatches ?? []) {
        const hatch = corners([hx - w / 2, hy - h / 2, hx + w / 2, hy + h / 2]);
        if (hatch.some((p, i) => touches(footprint, p, hatch[(i + 1) % 4])) || inside([hx, hy], footprint)) bad.push(`${label} covers a hatch`);
      }
      // The round garden's square footprint overlaps the stair tiles that curve round it.
      if (record.kind === 'railing' || record.kind === 'planter') continue;
      for (const well of scene.stairwells) for (const { box } of well.runs) {
        const run = corners(box);
        if (run.some((p, i) => touches(footprint, p, run[(i + 1) % 4]))) bad.push(`${label} stands on stair ${well.id}`);
      }
    }
  }
  assert.ok(bad.length === 0, names(bad));
});

test('wall items have a displayed wall or window behind them', () => {
  const floating = [];
  for (const { name, shown, placed } of floors) {
    const spans = [...shown.walls, ...shown.windows];
    for (const { record, at } of placed) {
      if (record.mount !== 'wall') continue;
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      for (const side of [-.4, 0, .4]) {
        const back = [at.centre[0] - c * at.length / 2 - s * side * at.width, at.centre[1] - s * at.length / 2 + c * side * at.width];
        const nearest = Math.min(...spans.map(span => segmentGap(back, span.a, span.b)));
        if (nearest > .35) { floating.push(`${name} ${record.id} ${nearest.toFixed(2)} m`); break; }
      }
    }
  }
  assert.ok(floating.length === 0, names(floating));
});

test('2F wall items hang clear of doors and breakable walls', () => {
  const { shown, to, placed } = floors.find(f => f.name === '2F');
  const bad = [];
  for (const { record, at } of placed) {
    if (record.mount !== 'wall') continue;
    const back = [at.centre[0] - Math.cos(at.yaw) * at.length / 2, at.centre[1] - Math.sin(at.yaw) * at.length / 2];
    const behind = shown.walls.reduce((best, wall) => segmentGap(back, wall.a, wall.b) < segmentGap(back, best.a, best.b) ? wall : best);
    if (behind.kind === 'breakable') bad.push(record.id + ' on a breakable wall');
    const door = Math.min(...EXPECT['2F'].doors.map(pixel => Math.hypot(to(pixel)[0] - at.centre[0], to(pixel)[1] - at.centre[1])));
    if (door < at.width / 2 + .45) bad.push(`${record.id} ${door.toFixed(2)} m from a door`);
  }
  assert.ok(bad.length === 0, names(bad));
});

test('sizes are plausible', () => {
  const odd = [];
  for (const { name, scene, floor, placed } of floors) {
    for (const { record, at } of placed) {
      const size = [at.length, at.width, record.height];
      const spec = SPECS[record.kind];
      const fits = spec ? size.every((value, i) => value >= spec.min[i] - .03 && value <= spec.large[i] + .03)
        : at.length > .1 && at.width > .1 && at.length < 12 && at.width < 12 && record.height > .1 && record.height <= floor.height;
      if (!fits) odd.push(`${name} ${record.id} ${size.map(v => v.toFixed(2))}`);
    }
    assert.ok(scene.props.length < 100, `${name} has ${scene.props.length} props`);
  }
  assert.ok(odd.length === 0, names(odd));
});

/** Compass direction of a prop's front on the sheet (north is up). */
const facing = ({ from, to }) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N';
};

test('the pieces that make a room recognizable face the right way', () => {
  for (const { name, scene } of floors) {
    for (const [id, direction] of Object.entries(EXPECT[name].facing)) {
      const prop = scene.props.find(entry => entry.id === id);
      assert.ok(prop, `${name} lost ${id}`);
      assert.equal(facing(prop), direction, `${name} ${id}`);
    }
  }
});

/** Anchored props further than 0.6 m from their outline after `move` is applied to the model. */
function misplaced({ name, placed, to }, move = point => point) {
  return Object.entries(EXPECT[name].anchors).filter(([ids, anchor]) => {
    const found = ids.split('+').map(id => placed.find(p => p.record.id === id));
    if (found.some(entry => !entry)) return true;
    const centre = [0, 1].map(k => found.reduce((sum, entry) => sum + entry.at.centre[k], 0) / found.length);
    const [x, y] = move(centre), [ax, ay] = to(anchor);
    return Math.hypot(x - ax, y - ay) > .6;
  }).map(([id]) => id);
}

test('anchored props sit on their sheet outlines, and a shifted or mirrored model does not', () => {
  for (const entry of floors) {
    const { name, floor } = entry;
    const wrongNow = misplaced(entry);
    assert.ok(wrongNow.length === 0, `${name} off its outline: ${names(wrongNow)}`);
    const xs = floor.footprint.map(p => p[0]), ys = floor.footprint.map(p => p[1]);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const wrong = {
      east: ([x, y]) => [x + 1, y], west: ([x, y]) => [x - 1, y], north: ([x, y]) => [x, y + 1], south: ([x, y]) => [x, y - 1],
      mirroredEastWest: ([x, y]) => [2 * mx - x, y], mirroredNorthSouth: ([x, y]) => [x, 2 * my - y],
    };
    for (const [label, move] of Object.entries(wrong)) assert.ok(misplaced(entry, move).length > 0, `${name} ${label} passed`);
  }
});

test('each redrawn stair flight covers its mined cells', () => {
  const flights = blueprintStairs({ ...map, stairs: stairData });
  for (const { name, scene, floor } of floors) {
    const from = map.floors.indexOf(floor);
    assert.equal(scene.stairwells.length, EXPECT[name].stairwells, name + ' stairwell count');
    for (const well of scene.stairwells) {
      const best = Math.max(0, ...flights.filter(flight => flight.from === from && flight.drawFlight)
        .map(flight => 1 - uncoveredColumns(flight, well).length / Math.max(1, flight.columns.length)));
      assert.ok(best >= .95, `${name} ${well.id}: covers ${best.toFixed(3)}`);
    }
  }
});

test('the curved flights stand on their mined cells, inside the bay, and unpaint only those', () => {
  const flights = blueprintStairs({ ...map, stairs: stairData });
  for (const [variant, spiral] of SPIRALS.entries()) {
    const { name, scene, floor, to, placed } = floors.find(f => f.name === spiral.floor);
    const stair = placed.find(p => p.record.kind === 'curvedStair' && p.record.variant === variant);
    assert.ok(stair, name + ' lost its curved flight');
    assert.ok(Math.hypot(stair.at.centre[0] - spiral.centre[0], stair.at.centre[1] - spiral.centre[1]) < .05, name + ' centre moved');
    const flight = flights[spiral.flight];
    assert.equal(flight.from, map.floors.indexOf(floor), name + ' flight index');
    const covered = flight.columns.filter(column => {
      const dx = column.x - spiral.centre[0], dy = column.y - spiral.centre[1], r = Math.hypot(dx, dy);
      let angle = Math.atan2(dy, dx) * 180 / Math.PI;
      if (angle < -90) angle += 360;
      const i = spiral.edges.findIndex((edge, k) => angle >= edge && angle < spiral.edges[k + 1]);
      return i >= 0 && r >= spiral.rIn && r <= spiral.rOut && Math.abs(column.top - column.bottom - RISE * (i + 1)) <= .25;
    }).length / flight.columns.length;
    assert.ok(covered >= .96, `${name} curved flight covers ${covered.toFixed(3)}`);
    const [[a, , e], [, c, f]] = floor.pixelToWorld;
    for (let angle = spiral.edges[0]; angle <= spiral.edges.at(-1); angle += 4) {
      const radians = angle * Math.PI / 180;
      const x = spiral.centre[0] + spiral.rOut * Math.cos(radians), y = spiral.centre[1] + spiral.rOut * Math.sin(radians);
      assert.ok(inside([(x - e) / a, (y - f) / c], scene.rooms[stair.record.room]), `${name} tread leaves the bay at ${angle}`);
    }
  }
  // Each floor unpaints both bay flights whole and no cell of a straight flight.
  for (const { name, scene, to } of floors) {
    const hidden = [...scene.phantomStairs ?? [], ...scene.modelledStairs ?? []].map(polygon => polygon.map(to));
    const unpainted = column => hidden.some(polygon => inside([column.x, column.y], polygon));
    for (const { flight } of SPIRALS) {
      const columns = flights[flight].columns;
      const touched = map.floors[flights[flight].from].name === name;
      if (touched) assert.ok(columns.every(unpainted), `${name} leaves mined blocks of flight ${flight}`);
    }
    for (const k of [0, 4, 7, 13]) assert.ok(!flights[k].columns.some(unpainted), `${name} unpaints flight ${k}`);
  }
});

test('each floor stays inside the triangle budget', () => {
  for (const { name, placed } of floors) {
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
    assert.ok(triangles < 300_000, `${name}: ${triangles}`);
  }
});
