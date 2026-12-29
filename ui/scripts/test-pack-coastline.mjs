// Coastline Detailed-mode pack. Run from the repo root:
//   node --experimental-strip-types --test ui/scripts/test-pack-coastline.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { blueprintStairs, coastlineBalcony } from '../src/aim/theater/mapSurfaces.ts';
import pack from '../src/aim/theater/quality/maps/coastline/index.ts';
import { arrangeFloor, sheetWalls } from '../src/aim/theater/quality/placement.ts';
import { placeProp, splitPhantoms } from '../src/aim/theater/quality/props/build.ts';
import { COMMON_BUILDERS, SPECS } from '../src/aim/theater/quality/props/common/index.ts';
import { Prop, clearShared } from '../src/aim/theater/quality/props/kit.ts';
import { uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = load('../../research/map3d/coastline.json');
const stairData = load('../../research/map3d/stairs/coastline.json');
const SHEET = [1600, 900];
const project = floor => sheetProjector(floor.imageCorners, { width: SHEET[0], height: SHEET[1] });
/** Coastline floors carry no transform of their own; the map's registration covers both sheets. */
const [[SX, , TX], [, SY, TY]] = map.registration.pixelToWorld;
const toPixel = ([x, y]) => [(x - TX) / SX, (y - TY) / SY];

/** Pack floors paired with their plan floors: traced positions, and as drawn with the floor scale. */
const floors = pack.floors.map(scene => {
  const floor = map.floors.find(entry => entry.name === scene.source.floor);
  const to = project(floor);
  const place = record => ({ record, at: placeProp(record, to) });
  // As the renderer draws it: scaled outward, then stopped at the room outline and published walls.
  const standing = splitPhantoms(floor.walls, scene.phantomWalls.map(w => ({ a: to(w.a), b: to(w.b) }))).painted;
  const drawn = arrangeFloor(scene, sheetWalls(to, standing)).props.map(place);
  return { scene, floor, to, placed: scene.props.map(place), drawn };
});

/** Displayed plan as Detailed mode paints it: no walls under the 2F deck, none hidden as phantoms. */
function plan(floor, scene, to) {
  const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
  const { shown } = displayedPlan(map, floor, masks, true);
  const balcony = coastlineBalcony(map, floor);
  const keep = span => !balcony?.belowDeck(span);
  const phantoms = scene.phantomWalls.map(w => ({ a: to(w.a), b: to(w.b) }));
  const { painted, hidden } = splitPhantoms(shown.walls.filter(keep), phantoms);
  return { ...shown, walls: painted, hidden, windows: shown.windows.filter(keep) };
}

/**
 * Doorways read by eye from enlarged sheet crops (sheet pixels): the displayed plan lists only a
 * few of the interior ones.
 */
const DOORS = {
  '1F': [[[447, 223], [447, 239]], [[556, 237], [556, 249]], [[489, 276], [509, 276]], [[633, 341], [633, 370]],
    [[695, 348], [695, 367]], [[654, 430], [670, 430]], [[720, 430], [743, 430]], [[843, 296], [843, 312]],
    [[916, 318], [916, 333]], [[1043, 253], [1043, 267]], [[946, 382], [962, 382]], [[845, 390], [845, 416]],
    [[843, 473], [843, 507]], [[1001, 491], [1001, 521]], [[533, 460], [533, 484]], [[553, 537], [567, 537]],
    [[694, 582], [694, 598]], [[599, 678], [631, 678]], [[769, 582], [769, 598]], [[704, 621], [764, 621]],
    [[858, 599], [875, 599]]],
  '2F': [[[634, 332], [634, 359]], [[533, 328], [533, 354]], [[760, 384], [790, 384]], [[652, 434], [682, 434]],
    [[595, 566], [614, 547]], [[621, 447], [621, 508]], [[851, 387], [851, 419]], [[851, 256], [851, 271]],
    [[937, 295], [956, 295]], [[986, 295], [1007, 295]], [[938, 433], [958, 433]], [[901, 498], [901, 515]],
    [[696, 589], [696, 604]], [[638, 652], [675, 652]], [[851, 633], [851, 650]]],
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
  assert.deepEqual(floors.map(f => f.scene.source.floor), ['1F', '2F']);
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

test('props stay in their room, as traced and with the floor scale applied', () => {
  for (const { scene, placed, drawn } of floors) {
    for (const [label, list] of [['traced', placed], ['scaled', drawn]]) {
      for (const { record, at } of list) {
        // A wall item sits in the wall's thickness, outside the room's inner face: test just in front of it.
        const reach = at.length / 2 + .3;
        const front = [at.centre[0] + Math.cos(at.yaw) * reach, at.centre[1] + Math.sin(at.yaw) * reach];
        for (const point of record.mount === 'wall' ? [front] : shrunk(at, .2)) {
          const pixel = toPixel(point);
          assert.ok(inside(pixel, scene.rooms[record.room]),
            `${scene.source.floor} ${label} ${record.id} leaves ${record.room} at ${pixel.map(Math.round)}`);
        }
      }
    }
  }
});

test('floor props stand clear of painted walls, doors, hatches and stair flights', () => {
  const clashes = [];
  for (const { scene, floor, to, placed, drawn } of floors) {
    const shown = plan(floor, scene, to);
    const doors = [...shown.passages, ...DOORS[scene.source.floor].map(([a, b]) => ({ a: to(a), b: to(b) }))];
    for (const [label, list] of [['traced', placed], ['scaled', drawn]]) {
      for (const { record, at } of list) {
        if (record.mount !== 'floor') continue;
        const footprint = shrunk(at, .12);
        const fail = what => clashes.push(`${scene.source.floor} ${label} ${record.id} ${what}`);
        for (const wall of shown.walls) if (touches(footprint, wall.a, wall.b)) fail(`crosses wall ${toPixel(wall.a).map(Math.round)} ${toPixel(wall.b).map(Math.round)}`);
        for (const door of doors) if (touches(footprint, door.a, door.b)) fail(`blocks a door at ${toPixel(door.a).map(Math.round)}`);
        for (const { center: [hx, hy], size: [w, h] } of shown.hatches ?? []) {
          const corners = [[hx - w / 2, hy - h / 2], [hx + w / 2, hy - h / 2], [hx + w / 2, hy + h / 2], [hx - w / 2, hy + h / 2]];
          if (corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4])) || inside([hx, hy], footprint)) fail('covers a hatch');
        }
        if (record.kind === 'railing') continue;
        for (const well of scene.stairwells) for (const { box: [x0, y0, x1, y1] } of well.runs) {
          const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
          if (corners.some((p, i) => touches(footprint, p, corners[(i + 1) % 4]))) fail(`stands on stair ${well.id}`);
        }
      }
    }
  }
  assert.deepEqual(clashes, []);
});

test('every published furniture item is replaced or suppressed, and no id is invented', () => {
  for (const { scene, floor } of floors) {
    const published = (detailContent(map.map, floor)?.furniture ?? []).map(item => item.id).sort();
    const covered = [...(scene.suppress ?? []), ...scene.props.flatMap(p => p.replaces ?? [])].sort();
    assert.deepEqual(covered, published, scene.source.floor);
  }
});

test('every phantom wall names a prop and matches a published wall', () => {
  for (const { scene, floor, to } of floors) {
    for (const wall of scene.phantomWalls) assert.ok(scene.props.some(p => p.id === wall.prop), wall.prop);
    assert.equal(plan(floor, scene, to).hidden.length, scene.phantomWalls.length, scene.source.floor);
  }
});

test('wall items have a displayed wall or window behind them', () => {
  for (const { scene, floor, placed } of floors) {
    const shown = plan(floor, scene, project(floor));
    const spans = [...shown.walls, ...shown.windows];
    const gap = (p, { a, b }) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    for (const { record, at } of placed) {
      if (record.mount !== 'wall') continue;
      if (record.kind === 'tableLamp') continue; // stands on a counter
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      for (const side of [-.4, 0, .4]) {
        const back = [at.centre[0] - c * at.length / 2 - s * side * at.width, at.centre[1] - s * at.length / 2 + c * side * at.width];
        const nearest = Math.min(...spans.map(span => gap(back, span)));
        assert.ok(nearest <= .35, `${scene.source.floor} ${record.id} hangs ${nearest.toFixed(2)} m from any wall`);
      }
    }
  }
});

test('wall items hang on solid wall, clear of doors, windows and breakable runs', () => {
  const clashes = [];
  for (const { scene, floor, to, placed } of floors) {
    const shown = plan(floor, scene, to);
    const solid = shown.walls.filter(w => w.kind !== 'breakable');
    const other = [...shown.walls.filter(w => w.kind === 'breakable'), ...shown.windows, ...shown.passages,
      ...DOORS[scene.source.floor].map(([a, b]) => ({ a: to(a), b: to(b) }))];
    const gap = (p, { a, b }) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    for (const { record, at } of placed) {
      if (record.mount !== 'wall') continue;
      const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      for (const side of [-.45, -.25, 0, .25, .45]) {
        const back = [at.centre[0] - c * at.length / 2 - s * side * at.width, at.centre[1] - s * at.length / 2 + c * side * at.width];
        const onSolid = Math.min(...solid.map(w => gap(back, w))), onOther = Math.min(...other.map(w => gap(back, w)));
        if (onSolid > .35 || onOther < onSolid - .01) {
          clashes.push(`${scene.source.floor} ${record.id} solid ${onSolid.toFixed(2)} other ${onOther.toFixed(2)}`);
          break;
        }
      }
    }
  }
  assert.deepEqual(clashes, []);
});

test('the 2F courtyard is open and nothing stands in it', () => {
  const [, upper] = pack.floors;
  assert.equal(upper.voids.length, 1);
  const xs = upper.voids[0].map(p => p[0]), ys = upper.voids[0].map(p => p[1]);
  for (const { from, to, mount, id } of upper.props) {
    const x = (from[0] + to[0]) / 2, y = (from[1] + to[1]) / 2;
    if (mount !== 'wall') assert.ok(!(x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)), id);
  }
});

test('sizes are plausible', () => {
  for (const { scene, floor, placed } of floors) {
    for (const { record, at } of placed) {
      const size = [at.length, at.width, record.height];
      const name = `${scene.source.floor} ${record.id} ${size.map(v => v.toFixed(2))}`;
      const spec = SPECS[record.kind];
      if (spec) size.forEach((value, i) => assert.ok(value >= spec.min[i] - .03 && value <= spec.large[i] + .03, name));
      else assert.ok(at.length > .1 && at.width > .1 && at.length < 12 && at.width < 12 && record.height > .1 && record.height <= floor.height, name);
    }
    // The brief asks for under 100 where possible; 1F's wall dressing takes it a little over.
    assert.ok(scene.props.length < 110, scene.source.floor + ' prop budget');
  }
});

/** Compass direction of a prop's front on the sheet (north is up). */
const facing = ({ from, to }) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'E' : 'W' : dy > 0 ? 'S' : 'N';
};

test('the pieces that make a room recognizable face the right way', () => {
  const expected = [
    { 'booth-north': 'E', 'booth-south': 'E', 'sunrise-bar-west': 'W', 'sunrise-shelf-east': 'W', 'sunrise-shelf-north': 'S',
      'blue-bar': 'N', 'blue-bar-foot': 'S', 'pass-counter': 'N', 'stall-west': 'N', 'stall-middle': 'N', 'stall-east': 'N', 'toilet-basins': 'E',
      'service-shelves': 'W', 'library-fireplace': 'E', 'library-sofa': 'N', 'security-console': 'E' },
    { 'aqua-sofa': 'N', 'aqua-chair-a': 'E', 'aqua-chair-b': 'E', 'pent-daybed': 'N', 'pent-sofa': 'E', 'se-sofa': 'N',
      vanity: 'W', 'hall-tv-north': 'E', 'hall-tv-south': 'E', 'vip-banquette': 'S', 'cue-rack': 'E' },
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
  { 'booth-north': [475.3, 307.6], 'booth-south': [480, 337], 'stall-west': [973, 365], 'stall-middle': [999, 365],
    'stall-east': [1023, 365], 'toilet-basins': [921.5, 355], 'palm-north-east': [816, 470], 'palm-south-west': [732, 534],
    'palm-south-east': [822, 538], 'blue-bar': [636.7, 496], 'blue-console': [543, 502], 'blue-table': [570, 463] },
  { 'pool-table': [576, 507.5], 'pool-side': [610, 501], 'vip-sofa': [779.6, 284], 'pent-daybed': [881, 362],
    'aqua-sofa': [600, 636], 'aqua-chair-a': [577.4, 613], 'aqua-chair-b': [577, 631], 'aqua-chair-c': [624.6, 630] },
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

test('each redrawn stair flight covers its mined cells', () => {
  const flights = blueprintStairs({ ...map, stairs: stairData });
  for (const { scene, floor } of floors) {
    const from = map.floors.indexOf(floor);
    for (const well of scene.stairwells) {
      const covered = flights.filter(flight => flight.from === from && flight.drawFlight)
        .map(flight => 1 - uncoveredColumns(flight, well).length / Math.max(1, flight.columns.length));
      assert.ok(Math.max(0, ...covered) >= .95, `${scene.source.floor} ${well.id}: ${covered}`);
    }
  }
  assert.deepEqual(floors.map(f => f.scene.stairwells.length), [3, 0]);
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
