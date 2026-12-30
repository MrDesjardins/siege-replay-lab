import { displayedPlan, withWindowFrames } from '../src/aim/theater/displayedPlan.ts';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { suppressFloor } from '../src/aim/theater/details/filter.ts';
import { blueprintStairs, stairOpenings } from '../src/aim/theater/mapSurfaces.ts';
import { sheetHatches } from '../src/aim/theater/sheetHatches.ts';
import { sheetReview } from '../src/aim/theater/sheetReview.ts';

import { handReviewedPlan, reviewedPlan } from '../src/aim/theater/reviewedPlan.ts';
import { furnished } from '../src/aim/theater/details/data/furnished.ts';
import { floorDetails } from '../src/aim/theater/details/data/floors.ts';
import { rooms } from '../src/aim/theater/details/data/rooms.ts';
import { reviewed } from '../src/aim/theater/details/data/reviewed.ts';
import { calypso } from '../src/aim/theater/details/data/calypso.ts';
import { lair } from '../src/aim/theater/details/data/lair.ts';
import { legends } from '../src/aim/theater/details/data/legends.ts';
import { clutter } from '../src/aim/theater/details/data/clutter.ts';
import { SHEET_ADDED_WALLS, SHEET_DROPPED_STROKES, SHEET_FALSE_PANELS, SHEET_OPENINGS, SHEET_SOLID_PANELS } from '../src/aim/theater/sheetReviewData.ts';
import { wallPlan } from '../src/roundRecap/destruction.ts';
import { minedShare, printedStairs, SAME_FLIGHT, treadMarks } from '../src/aim/theater/sheetStairs.ts';
import { SHEET_STAIRS } from '../src/aim/theater/sheetReviewStairs.ts';
import { unitsPerMetre, vectorPlan } from '../src/lib/vectorPlan.ts';

const root = new URL('../../research/map3d/', import.meta.url);
const maps = readdirSync(root).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(new URL(name, root), 'utf8')))
  .filter(doc => doc.map && Array.isArray(doc.floors));
const savedMap = slug => maps.find(map => map.map === slug);
const floorOf = (slug, sheet) => savedMap(slug).floors.find(floor => floor.sheet === sheet);

/** The display pipeline for one floor, without and with the sheet review. */
function plans(map, floor) {
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  const shown = suppressFloor(floor, masks);
  return { before: handReviewedPlan(map, floor, shown), after: reviewedPlan(map, floor, shown) };
}

/** Sheet pixels of a world point, and the reverse. */
function frame(floor) {
  const [tl, tr, , bl] = floor.imageCorners;
  const a = tr[0] - tl[0], b = tr[1] - tl[1], c = bl[0] - tl[0], d = bl[1] - tl[1], det = a * d - b * c;
  return {
    pixel: ([x, y]) => [1600 * (d * (x - tl[0]) - c * (y - tl[1])) / det, 900 * (a * (y - tl[1]) - b * (x - tl[0])) / det],
    world: ([u, v]) => [tl[0] + a * u / 1600 + c * v / 900, tl[1] + b * u / 1600 + d * v / 900],
  };
}

function distance([x, y], { a, b }) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

/** Whether any span passes within `reach` sheet pixels of a sheet point. */
function drawnAt(floor, spans, point, reach = 3) {
  const { pixel } = frame(floor);
  return spans.some(span => distance(point, { a: pixel(span.a), b: pixel(span.b) }) <= reach);
}
const everything = plan => [...plan.walls, ...plan.windows, ...plan.openings, ...plan.passages,
  ...plan.sills, ...plan.rails, ...plan.uncertain];

test('reviewed sheet corrections preserve printed walls and gaps', () => {
  const plan = (slug, sheet) => {
    const floor = floorOf(slug, sheet);
    return [floor, plans(savedMap(slug), floor).after];
  };
  const [favela, favelaPlan] = plan('favela', 4);
  for (const point of [[630, 175], [631, 400], [697, 302], [767, 500], [881, 500], [958, 545]]) {
    assert.ok(drawnAt(favela, favelaPlan.walls.filter(w => w.kind === 'breakable'), point), point.join(','));
  }
  assert.ok(drawnAt(favela, favelaPlan.openings, [824, 497]));
  assert.ok(!drawnAt(favela, favelaPlan.walls, [824, 500]));
  const [yacht, yachtPlan] = plan('yacht', 3);
  assert.ok(drawnAt(yacht, yachtPlan.walls.filter(w => w.kind === 'solid'), [886, 432]));
  const [hereford, herefordPlan] = plan('hereford', 2);
  assert.ok(drawnAt(hereford, herefordPlan.walls, [1099, 636]));
  assert.ok(!drawnAt(hereford, herefordPlan.walls, [1099, 646]));
  for (const [slug, sheet, point] of [
    ['stadiumbravo', 3, [835, 400]], ['fortress', 2, [942, 414]],
    ['fortress', 2, [1002, 474]], ['plane', 2, [839, 538]],
  ]) {
    const [floor, reviewed] = plan(slug, sheet);
    assert.ok(!drawnAt(floor, reviewed.openings, point, 1), `${slug} ${point}`);
  }
});

test('outlined scenery leaves the plan', () => {
  // Close Quarter 1F: vehicles and crates traced left of the building.
  const floor = floorOf('closequarter', 1);
  const { pixel } = frame(floor);
  const { after } = plans(savedMap('closequarter'), floor);
  const left = walls => walls.filter(w => pixel(w.a)[0] < 560 && pixel(w.b)[0] < 560).length;
  assert.ok(left(floor.walls) > 50);
  assert.equal(left(after.walls), 0);
});

test('outlines keep the outermost walls of Lair, Kanal, Coastline and Villa', () => {
  // A footprint clip would lose these first: tunnels, Kanal's second building,
  // the Coastline deck and the Villa colonnade.
  for (const [slug, sheets] of [['lair', [1, 2, 3]], ['kanal', [2, 3, 4]], ['coastline', [1, 2]], ['villa', [1, 3, 4]]]) {
    for (const sheet of sheets) {
      const map = savedMap(slug), floor = floorOf(slug, sheet);
      const { pixel } = frame(floor);
      const { after } = plans(map, floor);
      // The extremes of the floor as published, before any scenery outline hides a stroke.
      const solid = floor.walls.filter(w => w.kind === 'solid').map(w => {
        const a = pixel(w.a), b = pixel(w.b);
        return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      });
      for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
        const edge = solid.reduce((best, w) => (w.mid[axis] * sign < best.mid[axis] * sign ? w : best));
        assert.ok(drawnAt(floor, everything(after), edge.mid), `${slug} sheet ${sheet} lost the wall at ${edge.mid.map(Math.round)}`);
      }
    }
  }
});

test('scenery outlines hide a known number of strokes on each sheet', () => {
  // A new or widened outline that swallows a real wall changes one of these.
  const hidden = {"bank:3":0,"bank:4":7,"border:2":7,"calypso:2":1,"chalet:2":8,"closequarter:1":535,"closequarter:2":544,"coastline:1":0,"coastline:3":11,"consulate:3":1,"emeraldplains:2":7,"emeraldplains:3":24,"favela:5":46,"fortress:2":0,"fortress:3":0,"hereford:1":7,"hereford:2":7,"hereford:3":7,"hereford:4":7,"hereford:5":7,"house:4":33,"nighthaven:4":0,"oregon:2":2,"outback:1":0,"plane:1":96,"plane:2":89,"plane:3":89,"plane:4":78,"skyscraper:1":152,"skyscraper:2":149,"skyscraper:3":179,"stadiumalpha:4":6,"stadiumalpha:5":9,"stadiumbravo:1":23,"themepark:1":3,"themepark:2":4,"themepark:3":125,"tower:4":2,"yacht:2":16,"yacht:3":11,"yacht:4":6,"yacht:5":15};
  const seen = {};
  for (const map of maps) for (const floor of map.floors) {
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    if (masks.length) seen[`${map.map}:${floor.sheet}`] = floor.walls.length - suppressFloor(floor, masks).walls.length;
  }
  assert.deepEqual(seen, hidden);
});

test('a false amber stroke goes and the hazard wall on the same sheet stays', () => {
  const map = savedMap('hereford'), floor = floorOf('hereford', 4);
  const { before, after } = plans(map, floor);
  const amber = plan => plan.walls.filter(w => w.kind === 'breakable');
  const furniture = [1060, 721], hazard = [1011, 608];
  assert.ok(drawnAt(floor, amber(before), furniture));
  assert.ok(!drawnAt(floor, amber(after), furniture));
  assert.ok(drawnAt(floor, amber(after), hazard));
});

test('House 1F doorways that were extracted as windows are doors', () => {
  const map = savedMap('house'), floor = floorOf('house', 2);
  const { before, after } = plans(map, floor);
  for (const point of [[798, 669], [1017, 516]]) {
    assert.ok(drawnAt(floor, before.windows, point));
    assert.ok(!drawnAt(floor, after.windows, point));
    assert.ok(drawnAt(floor, after.openings.filter(o => o.kind === 'door'), point));
  }
});

test('a doorway cuts its solid wall and leaves both sides', () => {
  const map = savedMap('house'), floor = floorOf('house', 2);
  const { before, after } = plans(map, floor);
  const solid = plan => plan.walls.filter(w => w.kind === 'solid');
  assert.ok(drawnAt(floor, solid(before), [964, 430]));
  assert.ok(!drawnAt(floor, solid(after), [964, 430]));
  assert.ok(drawnAt(floor, solid(after), [964, 398]));
  assert.ok(drawnAt(floor, solid(after), [964, 462]));
  // Breakable panels decide replay openings, so a doorway never cuts one.
  const breakable = plan => plan.walls.filter(w => w.kind === 'breakable').length;
  assert.ok(breakable(after) <= breakable(before));
});

test('every opening on every map is on its sheet and beside a drawn line', () => {
  let count = 0;
  for (const map of maps) {
    for (const floor of map.floors) {
      if (!floor.imageCorners) continue;
      const { pixel } = frame(floor);
      const { after } = plans(map, floor);
      for (const opening of after.openings) {
        count++;
        assert.ok(['door', 'opening'].includes(opening.kind));
        const ends = [pixel(opening.a), pixel(opening.b)];
        for (const [x, y] of ends) assert.ok(x >= 0 && x <= 1600 && y >= 0 && y <= 900);
        const others = everything(after).filter(span => span !== opening);
        assert.ok(ends.some(end => drawnAt(floor, others, end, 11)), `${map.map} ${floor.name} opening floats at ${ends[0].map(Math.round)}`);
      }
    }
  }
  assert.ok(count > 300 && Object.keys(SHEET_OPENINGS).length > 40);
});

test('a floor whose image does not match its sheet is left as it was', () => {
  const map = savedMap('house'), floor = floorOf('house', 2);
  const other = { ...floor, image: '/blueprints/house-9.jpg' };
  const shown = suppressFloor(other, []);
  const { openings, ...rest } = reviewedPlan(map, other, shown);
  assert.deepEqual(openings, []);
  assert.deepEqual(rest, handReviewedPlan(map, other, shown));
});

test('hand-reviewed passages, frames, sills, rails and guides are untouched on every floor', () => {
  for (const map of maps) {
    for (const floor of map.floors) {
      const { before, after } = plans(map, floor);
      for (const key of ['passages', 'doorFrames', 'sills', 'rails', 'uncertain']) {
        assert.deepEqual(after[key], before[key], `${map.map} ${floor.name} ${key}`);
      }
    }
  }
});

const solidOnly = walls => walls.filter(w => w.kind === 'solid');
const hazardOnly = walls => walls.filter(w => w.kind === 'breakable');
const spanKey = w => [w.a, w.b].map(p => p.map(v => v.toFixed(3)).join()).sort().join(' ');
/** The traced walls as drawn, whole or cut back at a doorway. */
function newWalls(map, floor, { before, after }) {
  const old = new Set(before.walls.map(spanKey));
  const { pixel } = frame(floor);
  const traced = (SHEET_ADDED_WALLS[`${map.map}:${floor.sheet}`] ?? []).map(([x1, y1, x2, y2]) => ({ a: [x1, y1], b: [x2, y2] }));
  return after.walls.filter(w => !old.has(spanKey(w))
    && traced.some(line => distance(pixel(w.a), line) <= .5 && distance(pixel(w.b), line) <= .5));
}
function* reviewedFloors() {
  for (const map of maps) for (const floor of map.floors) if (floor.imageCorners) yield [map, floor, plans(map, floor)];
}

test('hazard walls the trace missed are on Bank 2F and Kafe 2F', () => {
  for (const [slug, points] of [
    ['bank', [[635, 577], [734, 523], [775, 452], [812, 566], [943, 645], [967, 484]]],
    ['kafe', [[1016, 517], [1029, 467], [1041, 540]]],
  ]) {
    const floor = floorOf(slug, 2), { before, after } = plans(savedMap(slug), floor);
    for (const point of points) {
      assert.ok(!drawnAt(floor, before.walls, point), `${slug} ${point} was already drawn`);
      assert.ok(drawnAt(floor, hazardOnly(after.walls), point), `${slug} ${point} is missing`);
    }
  }
});

test('bent walls follow the print and the flattened stroke is gone', () => {
  for (const [slug, sheet, printed, flattened] of [
    ['tower', 2, [569, 260], [568, 245.5]],
    ['lair', 2, [881, 267], [886, 275]],
    ['lair', 3, [727, 405.6], [700, 411]],
  ]) {
    const floor = floorOf(slug, sheet), { before, after } = plans(savedMap(slug), floor);
    assert.ok(!drawnAt(floor, before.walls, printed), `${slug} ${printed} was already drawn`);
    assert.ok(drawnAt(floor, solidOnly(after.walls), printed), `${slug} ${printed} is missing`);
    assert.ok(drawnAt(floor, before.walls, flattened));
    assert.ok(!drawnAt(floor, after.walls, flattened), `${slug} keeps the flattened stroke at ${flattened}`);
  }
});

test('new walls stay on the sheet, have length and do not repeat a drawn wall', () => {
  let count = 0;
  const doubled = [];
  for (const [map, floor, both] of reviewedFloors()) {
    const { pixel } = frame(floor);
    const added = newWalls(map, floor, both);
    const keys = both.after.walls.map(spanKey);
    for (const wall of added) {
      count++;
      const a = pixel(wall.a), b = pixel(wall.b), where = `${map.map} ${floor.name} ${a.map(Math.round)}-${b.map(Math.round)}`;
      for (const [x, y] of [a, b]) assert.ok(x >= -.5 && x <= 1600.5 && y >= -.5 && y <= 900.5, `${where} leaves the sheet`);
      assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) >= 1, `${where} has no length`);
      assert.equal(keys.filter(key => key === spanKey(wall)).length, 1, `${where} is listed twice`);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const samples = [.1, .3, .5, .7, .9].map(t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      const twin = both.after.walls.find(other => {
        if (spanKey(other) === spanKey(wall)) return false;
        const p = pixel(other.a), q = pixel(other.b), size = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const parallel = size && Math.abs((b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1])) / (length * size) > .97;
        return parallel && samples.every(s => distance(s, { a: p, b: q }) <= 2);
      });
      if (twin) doubled.push(`${where} on ${pixel(twin.a).map(Math.round)}-${pixel(twin.b).map(Math.round)} ${wall.kind}/${twin.kind}`);
    }
  }
  assert.deepEqual(doubled, []);
  assert.ok(count > 500);
});

test('no new wall runs across a doorway or passage', () => {
  const closed = [];
  for (const [map, floor, both] of reviewedFloors()) {
    const { pixel } = frame(floor);
    const added = newWalls(map, floor, both);
    for (const gap of [...both.after.openings, ...both.after.passages]) {
      const a = pixel(gap.a), b = pixel(gap.b), middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const across = added.find(wall => {
        const p = pixel(wall.a), q = pixel(wall.b);
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]), span = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const parallel = Math.abs((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1])) / (length * span) > .97;
        // Its jambs may sit a short doorway's half width away, so require the middle to be inside the wall.
        const along = ((middle[0] - p[0]) * (q[0] - p[0]) + (middle[1] - p[1]) * (q[1] - p[1])) / length;
        return parallel && along > .5 && along < length - .5 && distance(middle, { a: p, b: q }) <= 2;
      });
      if (across) closed.push(`${map.map} ${floor.name} ${middle.map(Math.round)} ${across.kind}`);
    }
  }
  assert.deepEqual(closed, []);
});

/** Separating-axis test for two convex outlines. */
function apart(first, second) {
  return [first, second].some(outline => outline.some((p, i) => {
    const q = outline[(i + 1) % outline.length], axis = [q[1] - p[1], p[0] - q[0]];
    const [a, b] = [first, second].map(points => points.map(([x, y]) => x * axis[0] + y * axis[1]));
    return Math.max(...a) <= Math.min(...b) + 1e-9 || Math.max(...b) <= Math.min(...a) + 1e-9;
  }));
}
function band({ a: [x, y], b: [u, v], thickness }) {
  const half = Math.max(.08, thickness) / (2 * Math.hypot(x - u, y - v)), dx = (y - v) * half, dy = (u - x) * half;
  return [[x + dx, y + dy], [u + dx, v + dy], [u - dx, v - dy], [x - dx, y - dy]];
}

test('new walls clear furniture, floor hatches and stairwells', () => {
  const conflicts = [];
  for (const [map, floor, both] of reviewedFloors()) {
    const stairsFile = new URL(`stairs/${map.map}.json`, root);
    const stairs = map.registration.status === 'fitted' && existsSync(stairsFile)
      ? JSON.parse(readFileSync(stairsFile, 'utf8')) : map.stairs;
    const holes = stairOpenings(blueprintStairs({ ...map, stairs }), map.floors.indexOf(floor));
    const furniture = detailContent(map.map, floor)?.furniture ?? [];
    const hatches = sheetHatches(map, floor).map(({ center: [x, y], size: [w, h] }) =>
      [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]);
    for (const wall of newWalls(map, floor, both)) {
      const box = band(wall);
      const where = `${map.map} ${floor.name} ${frame(floor).pixel(wall.a).map(Math.round)}`;
      for (const item of furniture) if (!apart(item.outline, box)) conflicts.push(`${where} ${item.id}`);
      if (wall.kind !== 'solid') continue;
      // A wall may stand on the edge of an opening, so judge its middle three fifths.
      const middle = [.2, .35, .5, .65, .8].map(t => [0, 1].map(i => wall.a[i] + (wall.b[i] - wall.a[i]) * t));
      for (const [name, outlines] of [['hatch', hatches], ['stairwell', holes]]) {
        if (outlines.some(ring => middle.some(([x, y]) => deepInside(ring, x, y, .15)))) conflicts.push(`${where} ${name}`);
      }
    }
  }
  assert.deepEqual(conflicts, []);
});

/** Whether a point lies inside a polygon by more than `margin` metres. */
function deepInside(ring, x, y, margin) {
  let inside = false, edge = Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    edge = Math.min(edge, distance([x, y], { a, b }));
  });
  return inside && edge > margin;
}

/** Every map with its mined stairs sidecar, as the app loads it. */
const withStairs = maps.map(map => {
  const file = new URL(`stairs/${map.map}.json`, root);
  return existsSync(file) ? { ...map, stairs: JSON.parse(readFileSync(file, 'utf8')) } : map;
});
const stairsMap = slug => withStairs.find(map => map.map === slug);
const printedOn = (map, sheet) => printedStairs(map, map.floors.findIndex(f => f.sheet === sheet), unitsPerMetre(map));

test('tread marks cross the path, include both ends and carry no order of climb', () => {
  const marks = treadMarks([[10, 20], [40, 20]], 8, 10);
  assert.deepEqual(marks, [10, 20, 30, 40].map(x => [[x, 16], [x, 24]]));
  const reversed = treadMarks([[40, 20], [10, 20]], 8, 10).map(([a, b]) => [b, a]).reverse();
  assert.deepEqual(reversed, marks);
  assert.equal(treadMarks([[0, 0], [3, 0]], 8, 10).length, 2);
  assert.deepEqual(treadMarks([[5, 5], [5, 5]], 8, 10), []);
});

test('a printed flight lands where the sheet prints it on an unregistered map', () => {
  const map = stairsMap('house'), floor = floorOf('house', 2), { pixel } = frame(floor);
  assert.equal(map.registration.status, 'unregistered');
  const runs = printedOn(map, 2), readings = SHEET_STAIRS['house:2'];
  assert.equal(runs.length, readings.length);
  runs.forEach((treads, i) => {
    const { path, width } = readings[i];
    for (const [a, b] of treads) {
      const [p, q] = [pixel(a), pixel(b)], middle = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      assert.ok(Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - width) < .1);
      const offPath = Math.min(...path.slice(1).map((to, j) => distance(middle, { a: path[j], b: to })));
      assert.ok(offPath < .1, `house run ${i} is ${offPath} px off its reading`);
    }
  });
  const other = { ...map, floors: [{ ...floor, image: '/blueprints/house-9.jpg' }] };
  assert.deepEqual(printedStairs(other, 0), []);
});

test('printed flights are loose tread marks: no arrow, fill or direction', () => {
  for (const reading of Object.values(SHEET_STAIRS).flat()) assert.deepEqual(Object.keys(reading).sort(), ['path', 'width']);
  let count = 0;
  for (const map of withStairs) {
    map.floors.forEach((floor, index) => {
      if (!floor.imageCorners) return;
      const shapes = vectorPlan(map, index).shapes;
      for (const shape of shapes.filter(s => s.key.startsWith('printed-'))) {
        count++;
        assert.match(shape.key, /^printed-steps-\d+$/);
        assert.equal(shape.fill, undefined);
        assert.equal(shape.stroke, 'stair');
        assert.match(shape.d, /^(M[-\d.]+ [-\d.]+L[-\d.]+ [-\d.]+)+$/);
      }
      if (map.registration.status !== 'fitted') assert.ok(!shapes.some(s => s.key.startsWith('up-')));
    });
  }
  assert.ok(count > 100);
});

test('a mined flight is never drawn twice', () => {
  for (const map of withStairs) {
    const mined = blueprintStairs(map).filter(flight => flight.drawFlight);
    const metre = unitsPerMetre(map);
    map.floors.forEach((floor, index) => {
      for (const treads of printedStairs(map, index, metre)) {
        for (const flight of mined.filter(f => f.from === index || f.to === index)) {
          assert.ok(minedShare(treads, flight, SAME_FLIGHT.reachM * metre) < SAME_FLIGHT.share, `${map.map} ${floor.name}`);
        }
      }
    });
  }
  // Chalet 1F prints only flights that were mined; without the sidecar they would all be drawn.
  assert.ok(SHEET_STAIRS['chalet:1'].length > 0);
  assert.deepEqual(printedOn(stairsMap('chalet'), 1), []);
  assert.equal(printedOn(savedMap('chalet'), 1).length, SHEET_STAIRS['chalet:1'].length);
  // Clubhouse 3F: the leg beside a mined one, across the middle wall, is still added.
  const added = printedOn(stairsMap('clubhouse'), 3), { pixel } = frame(floorOf('clubhouse', 3));
  assert.equal(added.length, 1);
  assert.ok(Math.abs(pixel(added[0][0][0])[0] - 1157) < 10);
});

/** Whether two segments properly cross. */
function crosses(p, q, a, b) {
  const side = (u, v, w) => Math.sign((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]));
  return side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0;
}

test('no printed tread or run crosses a displayed solid wall on any map', () => {
  const conflicts = [];
  for (const map of withStairs) {
    map.floors.forEach((floor, index) => {
      const runs = printedStairs(map, index, unitsPerMetre(map));
      if (!runs.length) return;
      const walls = plans(map, floor).after.walls.filter(w => w.kind === 'solid');
      const middle = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const treads of runs) {
        const spine = treads.slice(1).map((tread, i) => [middle(treads[i]), middle(tread)]);
        for (const [p, q] of [...treads, ...spine]) {
          if (walls.some(w => crosses(p, q, w.a, w.b))) conflicts.push(`${map.map} ${floor.name} ${frame(floor).pixel(p).map(Math.round)}`);
        }
      }
    });
  }
  assert.deepEqual(conflicts, []);
});

test('printed flights change no wall, opening, hatch or stair hole', () => {
  let count = 0;
  for (const map of withStairs) {
    map.floors.forEach((floor, index) => {
      const key = `${map.map}:${floor.sheet}`, readings = SHEET_STAIRS[key];
      if (!readings) return;
      const state = () => ({
        plan: vectorPlan(map, index).shapes.filter(s => !s.key.startsWith('printed-')),
        reviewed: plans(map, floor).after,
        holes: stairOpenings(blueprintStairs(map), index),
      });
      const shown = state();
      delete SHEET_STAIRS[key];
      try {
        assert.ok(!vectorPlan(map, index).shapes.some(s => s.key.startsWith('printed-')));
        assert.deepEqual(state(), shown, key);
        count++;
      } finally {
        SHEET_STAIRS[key] = readings;
      }
    });
  }
  assert.ok(count > 50);
});

const source = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const segments = d => [...d.matchAll(/M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)/g)]
  .map(m => [[+m[1], -m[2]], [+m[3], -m[4]]].sort((p, q) => p[0] - q[0] || p[1] - q[1]).flat());
const near = (a, b, reach = .002) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= reach);
const sameSegments = (drawn, spans) => {
  const round = v => Math.round(v * 1000) / 1000;
  const want = spans.map(({ a, b }) => [a, b].map(p => p.map(round)).sort((p, q) => p[0] - q[0] || p[1] - q[1]).flat());
  assert.equal(drawn.length, want.length);
  for (const span of want) assert.ok(drawn.some(d => near(d, span)), `no stroke at ${span.map(v => v.toFixed(2))}`);
};

test('2D, 3D and breach detection read one displayed plan, with the sheet review applied', () => {
  // A view that switches to the hand-reviewed plan, or builds its own, stops using the helper.
  for (const file of ['src/lib/vectorPlan.ts', 'src/aim/theater/MapModel.tsx', 'src/roundRecap/destruction.ts', '../research/map3d/audit_breach_passages.mjs']) {
    const text = source(file);
    assert.ok(/displayedPlan\(/.test(text), `${file} does not use displayedPlan`);
    assert.ok(!/handReviewedPlan|\breviewedPlan\(/.test(text), `${file} builds its own plan`);
  }
  let checked = 0;
  for (const map of maps) map.floors.forEach((floor, index) => {
    const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
    const { shown } = displayedPlan(map, floor, masks);
    assert.deepEqual(shown, reviewedPlan(map, floor, suppressFloor(floor, masks)));
    // The 3D view also takes the sheet's checker hatches; its walls and openings do not change.
    const sheet = displayedPlan(map, floor, masks, true).shown;
    assert.deepEqual([sheet.walls, sheet.windows, sheet.openings], [shown.walls, shown.windows, shown.openings]);
    assert.deepEqual(wallPlan(map, floor), shown);
    const plan = vectorPlan(map, index);
    if (!plan || map.map === 'coastline') return;
    checked++;
    const shape = key => segments(plan.shapes.find(s => s.key === key)?.d ?? '');
    const wallsOf = kind => shown.walls.filter(w => w.kind === kind);
    sameSegments(shape('solid'), wallsOf('solid'));
    sameSegments(shape('breakable'), wallsOf('breakable'));
    assert.deepEqual(plan.breakableWalls, wallsOf('breakable'));
    sameSegments(shape('windows'), shown.windows ?? []);
    const doors = shown.openings.filter(o => o.kind === 'door'), unknown = shown.openings.filter(o => o.kind === 'opening');
    sameSegments(shape('passages'), [...shown.passages, ...doors]);
    sameSegments(shape('openings'), unknown);
    // Each door and each unlabelled opening carries a jamb at both ends.
    assert.equal(shape('door-jambs').length, 2 * (shown.doorFrames.length + doors.length));
    assert.equal(shape('opening-jambs').length, 2 * unknown.length);
    const footprint = detailContent(map.map, floor)?.footprint ?? floor.footprint;
    if (footprint?.length > 2) assert.equal(plan.shapes.find(s => s.key === 'floor').d.split('L').length, footprint.length);
  });
  assert.ok(checked > 90);
});

test('reviewed false panels, solid panels and replaced strokes change only what they list', () => {
  const stroke = (floor, w) => { const { pixel } = frame(floor); return [pixel(w.a), pixel(w.b)].flat(); };
  const listed = (floor, w, list = [], reach = 1.5) => {
    const [x1, y1, x2, y2] = stroke(floor, w);
    return list.some(([a, b, c, d]) => (Math.hypot(x1 - a, y1 - b) < reach && Math.hypot(x2 - c, y2 - d) < reach)
      || (Math.hypot(x1 - c, y1 - d) < reach && Math.hypot(x2 - a, y2 - b) < reach));
  };
  const same = (w, v) => w.a[0] === v.a[0] && w.a[1] === v.a[1] && w.b[0] === v.b[0] && w.b[1] === v.b[1];
  let falsePanels = 0, solidPanels = 0;
  for (const map of maps) for (const floor of map.floors) {
    if (!floor.imageCorners) continue;
    const key = `${map.map}:${floor.sheet}`;
    const { before, after } = plans(map, floor);
    const matched = floor.image === `/blueprints/${map.map}-${floor.sheet}.jpg`;
    const breakable = plan => plan.walls.filter(w => w.kind === 'breakable');
    for (const wall of breakable(before)) {
      const false_ = matched && listed(floor, wall, SHEET_FALSE_PANELS[key]);
      const solid = matched && !false_ && listed(floor, wall, SHEET_SOLID_PANELS[key]);
      const replaced = matched && listed(floor, wall, SHEET_DROPPED_STROKES[key], 2.5);
      falsePanels += false_; solidPanels += solid;
      const unchanged = after.walls.some(w => w.kind === 'breakable' && same(w, wall));
      const asSolid = after.walls.some(w => w.kind === 'solid' && same(w, wall));
      // Not listed: kept as it was, never cut. Listed: gone, or solid for a printed white wall.
      assert.equal(unchanged, !(false_ || solid || replaced), `${key} ${stroke(floor, wall).map(Math.round)}`);
      // A solid panel is cut by an opening on its line like any solid wall.
      if (!SHEET_OPENINGS[key]) assert.equal(asSolid, Boolean(solid) && !replaced, `${key} ${stroke(floor, wall).map(Math.round)}`);
    }
    // A false panel never takes a solid wall with it: every other solid stroke is whole or cut by an opening.
    if (!SHEET_OPENINGS[key] && !SHEET_ADDED_WALLS[key] && !SHEET_DROPPED_STROKES[key]) {
      const solid = plan => plan.walls.filter(w => w.kind === 'solid');
      const made = after.walls.filter(w => w.kind === 'solid' && !solid(before).some(s => same(s, w)));
      assert.equal(solid(after).length - made.length, solid(before).length, key);
    }
  }
  assert.ok(falsePanels > 250 && solidPanels > 10, `${falsePanels} false, ${solidPanels} solid`);
});

test('every reviewed table names a real map sheet and keeps its spans on it', () => {
  const sheets = new Set(maps.flatMap(map => map.floors.filter(f => f.sheet).map(f => `${map.map}:${f.sheet}`)));
  const tables = { SHEET_OPENINGS, SHEET_FALSE_PANELS, SHEET_SOLID_PANELS, SHEET_ADDED_WALLS, SHEET_DROPPED_STROKES };
  for (const [name, table] of Object.entries(tables)) {
    for (const [key, rows] of Object.entries(table)) {
      assert.ok(sheets.has(key), `${name}: no sheet ${key}`);
      assert.ok(rows.length > 0, `${name} ${key} is empty`);
      for (const [x1, y1, x2, y2, kind] of rows) {
        assert.ok([x1, x2].every(x => x >= 0 && x <= 1600) && [y1, y2].every(y => y >= 0 && y <= 900), `${name} ${key} leaves the sheet`);
        assert.ok(Math.hypot(x2 - x1, y2 - y1) >= 1, `${name} ${key} has no length`);
        if (name === 'SHEET_OPENINGS') assert.ok(['door', 'window', 'opening'].includes(kind), `${key} ${kind}`);
        if (name === 'SHEET_ADDED_WALLS') assert.ok(['solid', 'breakable'].includes(kind), `${key} ${kind}`);
      }
    }
  }
  assert.ok(Object.keys(SHEET_OPENINGS).length > 40 && Object.keys(SHEET_ADDED_WALLS).length > 30);
});

test('no two detail items share an id on one sheet', () => {
  const seen = new Set();
  for (const group of [calypso, lair, legends, clutter, reviewed, furnished, floorDetails, rooms]) {
    for (const sheet of group) for (const item of sheet.items) {
      const id = `${sheet.map}:${sheet.sheet}:${item.id}`;
      assert.ok(!seen.has(id), `duplicate detail id ${id}`);
      seen.add(id);
    }
  }
  assert.ok(seen.size > 200);
});

test('a listed false panel removes the breakable stroke only, and a doorway cuts solid walls only', () => {
  const map = savedMap('house'), floor = floorOf('house', 2);
  const { world } = frame(floor);
  const wall = (kind, [x1, y1, x2, y2]) => ({ a: world([x1, y1]), b: world([x2, y2]), kind, thickness: .2 });
  const [panel] = SHEET_FALSE_PANELS['house:2'], [door] = SHEET_OPENINGS['house:2'].filter(o => o[4] === 'door');
  const plain = [panel[0] + 40, panel[1] + 60, panel[2] + 40, panel[3] + 60];
  const empty = { windows: [], hatches: [], rails: [], sills: [], passages: [], doorFrames: [], uncertain: [] };
  // A solid and a breakable stroke on the one listed span: only the breakable goes.
  const on = sheetReview(map, floor, { ...empty, walls: [wall('solid', panel), wall('breakable', panel), wall('breakable', plain)] }).walls;
  const at = (walls, span) => walls.filter(w => w.a[0] === world(span.slice(0, 2))[0] && w.a[1] === world(span.slice(0, 2))[1]).map(w => w.kind);
  assert.deepEqual(at(on, panel), ['solid']);
  assert.deepEqual(at(on, plain), ['breakable'], 'the unlisted breakable stays');
  // A doorway across both kinds on its line: the solid wall is cut, the breakable panel stays whole.
  const across = [Math.min(door[0], door[2]) - 12, door[1] - 0, Math.max(door[0], door[2]) + 12, door[3] - 0];
  const cut = sheetReview(map, floor, { ...empty, walls: [wall('solid', across), wall('breakable', across)] }).walls;
  assert.equal(cut.filter(w => w.kind === 'breakable' && at([w], across).length).length, 1, 'the panel stays whole');
  const solidAtStart = cut.filter(w => w.kind === 'solid' && at([w], across).length);
  assert.equal(solidAtStart.length, 1, 'the solid wall is cut at the doorway');
  assert.ok(Math.hypot(solidAtStart[0].b[0] - solidAtStart[0].a[0], solidAtStart[0].b[1] - solidAtStart[0].a[1])
    < Math.hypot(...wall('solid', across).b.map((v, i) => v - wall('solid', across).a[i])));
});

test('3D draws reviewed window spans without promoting other openings or changing the analysis plan', () => {
  for (const [slug, sheet, points] of [
    ['kafe', 1, [[943, 450], [1114, 424]]], ['kafe', 3, [[1152, 530]]],
    ['border', 1, [[490, 369], [572, 180]]], ['border', 2, [[519, 548]]],
    ['fortress', 2, [[910, 539]]], ['outback', 2, [[688, 212], [799, 420]]],
  ]) {
    const map = savedMap(slug), floor = floorOf(slug, sheet);
    const masks = detailContent(slug, floor)?.suppress.map(item => item.outline) ?? [];
    const view = withWindowFrames(map, floor, displayedPlan(map, floor, masks, true).shown);
    const { after } = plans(map, floor);
    assert.equal(view.windows.length, after.windows.length + points.length, slug);
    assert.equal(view.openings.length, after.openings.length - points.length, slug);
    for (const point of points) {
      assert.ok(drawnAt(floor, after.openings.filter(o => o.kind === 'opening'), point));
      assert.ok(drawnAt(floor, view.windows, point));
      assert.ok(!drawnAt(floor, view.openings, point));
    }
  }
});
