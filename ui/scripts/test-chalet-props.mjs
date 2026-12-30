import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { displayedPlan } from '../src/aim/theater/displayedPlan.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import { renderedWallThickness } from '../src/roundRecap/destruction.ts';
import chalet from '../src/aim/theater/quality/maps/chalet/index.ts';
import { buildProps, packProjector, placeProp, splitPhantoms } from '../src/aim/theater/quality/props/build.ts';
import { clipToBox } from '../src/aim/theater/quality/props/textiles.ts';
import { drawnFloor } from '../src/aim/theater/quality/scene.ts';
import { sheetBytes, skipAbsent } from './sheets.mjs';

const SOURCE = chalet.floors[0].source, BUILDERS = chalet.builders;
const propProjector = (slug, entry, size) =>
  packProjector({ map: slug, registration: { status: 'fitted' } }, entry, 'chalet', SOURCE, size);
function buildChaletProps(slug, entry, records = PROPS, builders = BUILDERS) {
  const project = propProjector(slug, entry);
  return project ? buildProps(floorB, entry.zBase, project, builders, records) : null;
}

const map = JSON.parse(readFileSync(new URL('../../research/map3d/chalet.json', import.meta.url), 'utf8'));
const floor = map.floors.find(entry => entry.name === 'B');
// Everything below is checked as drawn, not as traced.
const floorB = drawnFloor(floor, { slug: 'chalet', data: chalet.floors[0], builders: chalet.builders },
  packProjector({ map: 'chalet', registration: { status: 'fitted' } }, floor, 'chalet', chalet.floors[0].source), map);
const { props: PROPS, textiles: TEXTILES, rooms: ROOMS, phantomWalls: PHANTOM_WALLS } = floorB;
const project = propProjector('chalet', floor);
const placed = PROPS.map(record => placeProp(record, project));
const byId = id => placed.find(entry => entry.record.id === id);
const content = detailContent('chalet', floor);
const { shown } = displayedPlan(map, floor, content.suppress.map(item => item.outline), true);
const built = buildChaletProps('chalet', floor);
const painted = splitPhantoms([...shown.walls], built.phantoms).painted;

const inside = (polygon, [x, y]) => polygon.reduce((hit, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !hit : hit;
}, false);
const toSegment = ([px, py], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
};
/** Points over a footprint, including its edges. */
function samples({ centre, yaw, length, width }, shrink = 0) {
  const points = [];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const l = Math.max(0, length - 2 * shrink), w = Math.max(0, width - 2 * shrink);
  const nx = Math.max(1, Math.ceil(l / .08)), ny = Math.max(1, Math.ceil(w / .08));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const x = -l / 2 + l * i / nx, y = -w / 2 + w * j / ny;
    points.push([centre[0] + x * c - y * s, centre[1] + x * s + y * c]);
  }
  return points;
}
const bounds = record => {
  const only = buildChaletProps('chalet', floor, [record]);
  const box = new THREE.Box3();
  only.group.children.filter(mesh => !mesh.name.startsWith('Detailed textiles')).forEach(mesh => box.expandByObject(mesh, true));
  return { only, box };
};

test('Prop traces still belong to the floor-B sheet they were made on', t => {
  const bytes = sheetBytes('/blueprints/chalet-1.jpg');
  if (!bytes) return skipAbsent(t, ['/blueprints/chalet-1.jpg']);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), SOURCE.sha256);
  let at = 2;
  while (bytes[at + 1] !== 0xc0 && bytes[at + 1] !== 0xc2) at += 2 + bytes.readUInt16BE(at + 2);
  assert.deepEqual([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)], SOURCE.size);
});

test('Every record builds once, replaces each published shape once and fails closed', () => {
  assert.equal(new Set(PROPS.map(record => record.id)).size, PROPS.length);
  assert.deepEqual(built.failed, []);
  assert.equal(built.placed.length, PROPS.length);
  const replaced = PROPS.flatMap(record => record.replaces ?? []);
  assert.deepEqual([...replaced].sort(), content.furniture.map(item => item.id).sort());
  assert.equal(new Set(replaced).size, replaced.length);

  for (const [name, other] of [['clubhouse', floor], ['chalet', { ...floor, image: '/blueprints/other.jpg' }],
    ['chalet', { ...floor, sheet: 2 }], ['chalet', { ...floor, name: '1F' }], ['chalet', { ...floor, imageCorners: null }]]) {
    assert.ok(buildChaletProps(name, other) === null, `${name} ${other.name} sheet ${other.sheet} built props`);
  }
  assert.ok(propProjector('chalet', floor, [1600, 901]) === null, 'another image size projected');

  const warn = console.warn;
  console.warn = () => {};
  try {
    const broken = buildChaletProps('chalet', floor, PROPS, { ...BUILDERS, chaletCar: () => { throw Error('fixture'); } });
    assert.deepEqual(broken.failed, ['suv']);
    assert.ok(!broken.replaced.has('white-unit') && broken.replaced.has('dark-case'));
    assert.equal(broken.placed.length, built.placed.length - 1);
    assert.deepEqual(broken.phantoms.length, PHANTOM_WALLS.filter(wall => wall.prop !== 'suv').length);
  } finally {
    console.warn = warn;
  }
});

test('No model or textile is a pick, sightline, pivot or collision target', () => {
  built.group.updateWorldMatrix(true, true);
  let meshes = 0;
  built.group.traverse(object => {
    if (!object.isMesh) return;
    meshes++;
    assert.equal(object.userData.recapProp, true, object.name);
    assert.ok(object.receiveShadow);
    assert.ok(object.castShadow || object.name.startsWith('Detailed textiles'));
  });
  assert.ok(meshes > 5);
  const ray = new THREE.Raycaster();
  for (const entry of placed) {
    ray.set(new THREE.Vector3(...entry.centre, 5), new THREE.Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(built.group, true).length, 0, entry.record.id);
  }
});

test('Traced hero props keep their scale and facing', () => {
  const size = (id, length, width) => {
    const entry = byId(id);
    assert.ok(entry.length >= length[0] && entry.length <= length[1], `${id} length ${entry.length}`);
    assert.ok(entry.width >= width[0] && entry.width <= width[1], `${id} width ${entry.width}`);
  };
  size('suv', [4.7, 4.9], [1.75, 1.95]);
  size('snowmobile', [2.9, 3.25], [1.05, 1.25]);
  size('row-boat', [5.1, 5.4], [1.6, 1.85]); // 4.85 m hull plus 0.4 m outboard
  const heading = id => byId(id).yaw * 180 / Math.PI;
  assert.ok(Math.abs(heading('suv')) < 2, 'car hood points east');
  assert.ok(heading('snowmobile') > -165 && heading('snowmobile') < -140, 'skis point south-west');
  assert.ok(Math.abs(heading('row-boat') + 90) < 1, 'bow points south');

  // The built shapes agree with the facing, not only the records.
  const mean = (record, finish, match) => {
    const { only } = bounds(record);
    const mesh = only.group.children.find(child => child.name === 'Detailed props ' + finish);
    const position = mesh.geometry.getAttribute('position'), color = mesh.geometry.getAttribute('color');
    const tone = new THREE.Color(match);
    let x = 0, y = 0, n = 0;
    for (let i = 0; i < position.count; i++) {
      if (Math.hypot(color.getX(i) - tone.r, color.getY(i) - tone.g, color.getZ(i) - tone.b) > .002) continue;
      x += position.getX(i); y += position.getY(i); n++;
    }
    assert.ok(n, `${record.id} has no ${match} ${finish}`);
    return [x / n - byId(record.id).centre[0], y / n - byId(record.id).centre[1]];
  };
  const record = id => PROPS.find(entry => entry.id === id);
  assert.ok(mean(record('suv'), 'paint', '#e3dbc3')[0] < -.5, 'cream roof sits west of the hood');
  const tail = mean(record('snowmobile'), 'glow', '#c4261f');
  assert.ok(tail[0] > 1 && tail[1] > .4, 'tail lamp is north-east');
  assert.ok(mean(record('row-boat'), 'paint', '#202328')[1] > 2.2, 'outboard is at the north transom');
});

test('Models stay near their traced footprints and between floor and wall tops', () => {
  for (const record of PROPS) {
    const entry = byId(record.id);
    const { box } = bounds(record);
    const xs = entry.footprint.map(p => p[0]), ys = entry.footprint.map(p => p[1]);
    const slack = .2;
    assert.ok(box.min.x >= Math.min(...xs) - slack && box.max.x <= Math.max(...xs) + slack, `${record.id} x ${box.min.x} ${box.max.x}`);
    assert.ok(box.min.y >= Math.min(...ys) - slack && box.max.y <= Math.max(...ys) + slack, `${record.id} y ${box.min.y} ${box.max.y}`);
    assert.ok(box.min.z >= floor.zBase - .02, `${record.id} sinks to ${box.min.z - floor.zBase}`);
    assert.ok(box.max.z <= floor.zBase + 2.3, `${record.id} rises to ${box.max.z - floor.zBase}`);
    if (record.mount === 'floor') assert.ok(box.min.z <= floor.zBase + .08, `${record.id} floats at ${box.min.z - floor.zBase}`);
  }
});

/** World metres back to sheet pixels, from the floor's own image corners. */
const sheetPoint = (() => {
  const sheet = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
  const o = sheet([0, 0]), east = sheet([1600, 0]), south = sheet([0, 900]);
  return ([x, y]) => [(x - o[0]) * 1600 / (east[0] - o[0]), (o[1] - y) * 900 / (o[1] - south[1])];
})();
const near = (actual, expected, tolerance, what) => assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) <= tolerance),
  `${what}: ${actual.map(v => v.toFixed(1))} expected ${expected} within ${tolerance} px`);

// Floor things stand 1.02 times as far from the sheet centre as the sheet prints them, because
// the sheet is a perspective view. Written out, not read from the pack, so a lost factor fails.
const drawn = ([x, y]) => [800 + (x - 800) * 1.02, 450 + (y - 450) * 1.02];
const onFloor = id => PROPS.find(record => record.id === id).mount === 'floor';

// Outlines read from chalet-1.jpg (sheet px x0, y0, x1, y1). Deliberately written here rather
// than taken from the pack, so a moved or resized record fails. One metre is 16.4 px.
const SHEET_OUTLINES = {
  suv: [866, 141, 945, 172], snowmobile: [820, 748, 874, 788], 'tasting-table': [943, 513, 998, 537],
  'drawer-pile': [930, 721, 974, 747], 'drawer-chest': [965, 710, 974, 729], 'row-boat': [737, 618, 766, 704],
  radiator: [1027, 531, 1047, 538], workbench: [1000, 159, 1014, 192], 'red-table': [1042, 85, 1058, 115],
  'rack-west': [866, 507, 881, 565], 'ceiling-lamp': [941, 586, 950, 595],
};

test('Built models stand on their printed sheet outlines', () => {
  for (const [id, [x0, y0, x1, y1]] of Object.entries(SHEET_OUTLINES)) {
    const { box } = bounds(PROPS.find(record => record.id === id));
    const [left, top] = sheetPoint([box.min.x, box.max.y]), [right, bottom] = sheetPoint([box.max.x, box.min.y]);
    const printed = [(x0 + x1) / 2, (y0 + y1) / 2];
    near([(left + right) / 2, (top + bottom) / 2], onFloor(id) ? drawn(printed) : printed, 3, `${id} centre`);
    near([right - left, bottom - top], [x1 - x0, y1 - y0], 9, `${id} size`);
  }
});

// One-sided details as printed or implied by the sheet. They fail for a flipped facing and for
// a model mirrored inside its own footprint.
const SHEET_DETAILS = [
  ['suv', '#e3dbc3', [891, 156], 'cream roof west of the hood'],
  ['snowmobile', '#c4261f', [867, 757], 'tail lamp at the north-east'],
  ['row-boat', '#202328', [752, 624], 'outboard at the north transom'],
  ['workbench', '#e0701f', [1006, 165], 'orange tool at the north end'],
  ['workbench', '#2e3134', [1004, 187], 'dark fixture at the south end'],
  ['workbench', '#9b8763', [1013, 175], 'pegboard against the east wall'],
  ['red-table', '#f0eee6', [1050, 107], 'round dish at the south end'],
  ['rack-west', '#2b1d13', [867, 536], 'rack back against the west wall'],
  ['rack-east', '#2b1d13', [1062, 485], 'rack back against the east wall'],
  ['tasting-table', '#fff0cf', [986, 533], 'table lamp toward the south-east'],
  ['drawer-pile', '#4a7a4c', [957, 733], 'the two green items'],
  ['drawer-chest', '#d8b668', [970, 720], 'three knobs'],
  ['drawer-chest', '#c39d6c', [970, 711], 'pale end at the north'],
];

test('One-sided details sit where the sheet has them', () => {
  for (const [id, color, expected, what] of SHEET_DETAILS) {
    const { only } = bounds(PROPS.find(record => record.id === id));
    const tone = new THREE.Color(color);
    let x = 0, y = 0, n = 0;
    only.group.traverse(mesh => {
      const tint = mesh.isMesh && !mesh.name.startsWith('Detailed textiles') && mesh.geometry.getAttribute('color');
      if (!tint) return;
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        if (Math.hypot(tint.getX(i) - tone.r, tint.getY(i) - tone.g, tint.getZ(i) - tone.b) > .002) continue;
        x += position.getX(i); y += position.getY(i); n++;
      }
    });
    assert.ok(n, `${id} has no ${color}`);
    near(sheetPoint([x / n, y / n]), onFloor(id) ? drawn(expected) : expected, 5, `${id}: ${what}`);
  }
});

test('Rugs and tarps cover their printed corners', () => {
  const corners = {
    persian: [[873, 637], [951, 637], [951, 677], [873, 677], [1012, 464], [1050, 464], [1050, 540], [1012, 540]],
    tarp: [[820, 477], [851, 478], [852, 539], [822, 538], [814, 745], [865, 741], [880, 796], [817, 800]],
  };
  for (const [kind, points] of Object.entries(corners)) {
    const mesh = built.group.children.find(child => child.name === 'Detailed textiles ' + kind);
    const position = mesh.geometry.getAttribute('position');
    const drawnCorners = Array.from({ length: position.count }, (_, i) => sheetPoint([position.getX(i), position.getY(i)]));
    for (const printed of points) {
      const [x, y] = drawn(printed);
      // A sheet of cloth keeps its size and stops at its room's walls, so allow that much.
      const gap = Math.min(...drawnCorners.map(([px, py]) => Math.hypot(px - x, py - y)));
      assert.ok(gap < 3, `${kind} corner ${x}, ${y} is ${gap.toFixed(1)} px from the mesh`);
    }
  }
});

/** Openings in the painted wall lines that no published door or window record covers. */
function wallGaps() {
  const spans = [...painted, ...(shown.windows ?? [])];
  const gaps = [];
  for (const axis of [0, 1]) {
    const lines = [];
    for (const wall of spans) {
      const a = sheetPoint(wall.a), b = sheetPoint(wall.b);
      if (Math.abs(a[axis] - b[axis]) > 1.5) continue;
      const at = (a[axis] + b[axis]) / 2;
      let line = lines.find(entry => Math.abs(entry.at - at) < 4);
      if (!line) lines.push(line = { at, spans: [] });
      line.spans.push([Math.min(a[1 - axis], b[1 - axis]), Math.max(a[1 - axis], b[1 - axis])]);
    }
    for (const { at, spans: runs } of lines) {
      runs.sort((p, q) => p[0] - q[0]);
      let end = runs[0][1];
      for (const [start, stop] of runs.slice(1)) {
        // 0.5 to 2.7 m: a way through, not a missing side of a room.
        if (start - end > 8 && start - end < 45) gaps.push({ axis, at, from: end, to: start });
        end = Math.max(end, stop);
      }
    }
  }
  return gaps;
}

test('Floor props leave every wall gap and passage open', () => {
  const gaps = wallGaps();
  assert.ok(gaps.some(g => g.axis === 1 && Math.abs(g.at - 540) < 3 && Math.abs(g.from - 1002) < 3 && Math.abs(g.to - 1027) < 3),
    'the Wine Cellar passage beside the radiator is found');
  const problems = [];
  for (const entry of placed.filter(p => p.record.mount === 'floor')) {
    const points = samples(entry).map(sheetPoint);
    // `axis` is the coordinate shared along the wall line, `at`; the gap runs along the other one.
    for (const { axis, at, from, to } of gaps) {
      // Half a metre either side of the wall line, across the width of the gap. The traced wall
      // ends are only good to about 3 px (the sheet's jamb beside the wooden cabinet is wider).
      if (points.some(p => p[1 - axis] > from + 3 && p[1 - axis] < to - 3 && Math.abs(p[axis] - at) < 8)) {
        problems.push(`${entry.record.id} stands in the gap at ${axis ? 'y' : 'x'} ${at.toFixed(0)}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('The floor scale moves floor things outward, and only as far as their room allows', () => {
  const raw = chalet.floors[0];
  assert.equal(raw.floorScale, 1.02);
  const centre = record => [(record.from[0] + record.to[0]) / 2, (record.from[1] + record.to[1]) / 2];
  const pick = (floor, id) => floor.props.find(record => record.id === id);
  near(centre(pick(floorB, 'suv')), drawn(centre(pick(raw, 'suv'))), .6, 'open floor: the full move');
  assert.deepEqual(centre(pick(floorB, 'lantern-nw')), centre(pick(raw, 'lantern-nw')), 'wall items stay');
  assert.deepEqual(centre(pick(floorB, 'ceiling-lamp')), centre(pick(raw, 'ceiling-lamp')), 'ceiling items stay');
  assert.deepEqual([floorB.rooms, floorB.regions, floorB.walls, floorB.phantomWalls], [raw.rooms, raw.regions, raw.walls, raw.phantomWalls]);
  // The brown cabinet stands against the cellar's east wall: it keeps to the wall and still slides along it.
  const [before, after] = [pick(raw, 'east-cabinet'), pick(floorB, 'east-cabinet')].map(centre);
  assert.ok(after[0] - before[0] >= 0 && after[0] - before[0] <= 2.1, `cabinet pushed ${after[0] - before[0]} px toward the wall`);
  assert.ok(after[1] - before[1] > 2.5, 'cabinet slides south with the correction');
  assert.ok(floorB.lights.every((light, i) => Math.hypot(light.at[0] - raw.lights[i].at[0], light.at[1] - raw.lights[i].at[1]) < 12));
});

test('Footprints stay in their rooms and clear of walls, doors and stairs', () => {
  const world = Object.fromEntries(Object.entries(ROOMS).map(([id, polygon]) => [id, polygon.map(project)]));
  const doors = shown.openings;
  const treads = blueprintStairs(map).filter(stair => stair.from === 0)
    .flatMap(stair => stair.columns.filter(column => column.top < floor.zBase + 2).map(column => [column.x, column.y]));
  const problems = [];
  for (const entry of placed) {
    const { id, room, mount } = entry.record;
    const polygon = world[room];
    const points = samples(entry);
    for (const point of points) {
      const out = !inside(polygon, point) && Math.min(...polygon.map((a, i) => toSegment(point, a, polygon[(i + 1) % polygon.length])));
      if (out > .1) { problems.push(`${id} leaves ${room} by ${out.toFixed(2)}`); break; }
    }
    for (const wall of painted) {
      const depth = Math.max(...samples(entry).map(p => renderedWallThickness(wall) / 2 - toSegment(p, wall.a, wall.b)));
      if (depth > .08) problems.push(`${id} enters wall ${wall.a}-${wall.b} by ${depth.toFixed(2)}`);
    }
    if (mount !== 'floor') continue;
    for (const door of doors) {
      const gap = Math.min(...points.map(p => toSegment(p, door.a, door.b)));
      if (gap < .35) problems.push(`${id} is ${gap.toFixed(2)} from door ${door.a}-${door.b}`);
    }
    const onStair = samples(entry, .12).filter(p => treads.some(t => Math.abs(p[0] - t[0]) < .125 && Math.abs(p[1] - t[1]) < .125));
    if (onStair.length) problems.push(`${id} overlaps stair cells`);
  }
  assert.deepEqual(problems, []);
});

test('Rugs, tarps and mats stay inside their own rooms', () => {
  for (const textile of TEXTILES) {
    const room = ROOMS[textile.room];
    const xs = room.map(p => p[0]), ys = room.map(p => p[1]);
    const clipped = clipToBox(textile.polygon, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    assert.ok(clipped.length >= 3, textile.id);
    for (const point of clipped) {
      const out = !inside(room, point) && Math.min(...room.map((a, i) => toSegment(point, a, room[(i + 1) % room.length])));
      assert.ok(!out || out < 1, `${textile.id} leaves ${textile.room} by ${out}px`);
    }
  }
});

test('Only the listed phantom spans stop being painted, and each exists in the plan', () => {
  const { hidden } = splitPhantoms([...shown.walls], built.phantoms);
  assert.equal(hidden.length, PHANTOM_WALLS.length);
  // A breakable span can be phantom too; it leaves the painted list the same way.
  const boards = { a: [0, 0], b: [1, 0], kind: 'breakable' };
  assert.equal(splitPhantoms([boards], [{ a: [1, 0], b: [0, 0] }]).hidden.length, 1);
  assert.ok(hidden.every(wall => wall.kind !== 'breakable'));
});

test('Geometry and draw calls stay within the basement budget', () => {
  assert.ok(built.stats.triangles < 300000, String(built.stats.triangles));
  assert.ok(built.stats.meshes < 40, String(built.stats.meshes));
});
