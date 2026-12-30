/**
 * The Chalet B scene around the props, through the shared renderer: floor regions, baked light, stair flights and
 * the shader patches. The browser flow in render-quality.cjs covers what needs a GPU
 * (contact shading on cut and rewind, clean view, Tactical pixels).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import ts from 'typescript';
import { blueprintStairs } from '../src/aim/theater/mapSurfaces.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import chalet from '../src/aim/theater/quality/maps/chalet/index.ts';
import { floorMask, trimSpikes, wallMask } from '../src/aim/theater/quality/surfaces/regions.ts';
import { createShading } from '../src/aim/theater/quality/surfaces/shading.ts';
import { STAIR_TOLERANCE, buildStairs, redrawn, uncoveredColumns } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { buildPlinth } from '../src/aim/theater/quality/surfaces/plinth.ts';
import { buildDetailedScene, prepareShading } from '../src/aim/theater/quality/scene.ts';
import { LIGHT_RANGE, createLightBake } from '../src/aim/theater/quality/lighting/bake.ts';
import { capability } from '../src/aim/theater/quality/lighting/capability.ts';
import { propGrounding } from '../src/aim/theater/quality/lighting/grounding.ts';
import { isTextEntry } from '../src/lib/modalKeys.ts';
import { packLights } from '../src/aim/theater/quality/lighting/lights.ts';

const floorB = chalet.floors[0];
const source = { slug: 'chalet', data: floorB, builders: chalet.builders };
const { rooms: ROOMS, regions: REGIONS, stairwells: STAIRWELLS } = floorB;
/** Upload order of the Chalet floor and wall finishes; a mask stores the index. */
const FLOORS = ['concrete', 'stone', 'tile'], WALLS = ['plaster', 'block', 'plank'];
const FINISH = Object.fromEntries(FLOORS.map((name, i) => [name, i]));
const createBasementShading = (floor, anisotropy) => createShading(floor, floorB, anisotropy);
const basementLights = project => packLights(floorB.lights, project);

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const map = read('../../research/map3d/chalet.json');
const basement = map.floors.find(floor => floor.name === 'B');
const project = sheetProjector(basement.imageCorners, { width: 1600, height: 900 });

function inside([x, y], polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) hit = !hit;
  }
  return hit;
}

/** A sample sitting on an outline edge can fall either side by rounding. */
const onEdge = ([x, y], polygon) => polygon.some(([bx, by], i) => {
  const [ax, ay] = polygon.at(i - 1), dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy) < 1e-6;
});

test('floor finishes cover the rooms and stay inside the footprint', () => {
  const outline = trimSpikes(basement.footprint);
  assert.ok(basement.footprint.length - outline.length <= 2, 'only needle spurs are trimmed');
  assert.ok(!outline.some(([x, y]) => x === 19.97 && y === 9.66), 'the spur north of the east stairs is not painted');
  const mask = floorMask(basement.footprint, project, floorB, FLOORS);
  const [x0, y0, width, depth] = mask.bounds;
  const at = ([x, y]) => {
    const column = Math.floor((x - x0) / width * mask.width), row = Math.floor((y - y0) / depth * mask.height);
    const i = (row * mask.width + column) * 4;
    return { finish: mask.data[i], indoors: mask.data[i + 2] > 127 };
  };
  let indoors = 0;
  for (let row = 0; row < mask.height; row += 7) for (let column = 0; column < mask.width; column += 7) {
    const point = [x0 + (column + .5) / mask.width * width, y0 + (row + .5) / mask.height * depth];
    if (onEdge(point, outline)) continue;
    const flagged = at(point).indoors;
    assert.equal(flagged, inside(point, outline), `indoor flag at ${point}`);
    indoors += flagged;
  }
  assert.ok(indoors > 100, 'the building takes a real share of the mask');
  assert.equal(at([x0 + .1, y0 + .1]).indoors, false);
  assert.deepEqual([...new Set(REGIONS.map(r => r.room))].sort(), Object.keys(ROOMS).sort(), 'every room has a finish');
  const inCellar = ROOMS.cellar.map(project);
  const centre = [0, 1].map(axis => inCellar.reduce((sum, p) => sum + p[axis], 0) / inCellar.length);
  assert.equal(at(centre).finish, FINISH.stone);
});

test('baked light stops at walls, follows a cut and returns on rewind', () => {
  const bake = createLightBake([{ at: [0, 0], color: [1, 1, 1], radius: 4 }], [-5, -5, 10, 10], .1);
  const at = (x, y) => bake.data[(Math.floor((y + 5) / .1) * bake.width + Math.floor((x + 5) / .1)) * 4];
  const wall = { a: [1, -5], b: [1, 5] };
  const gapped = [{ a: [1, -5], b: [1, -1] }, { a: [1, 1], b: [1, 5] }];
  assert.ok(bake.update([wall]));
  assert.ok(at(.5, 0) > 255 / LIGHT_RANGE * .5, 'lit side');
  assert.equal(at(1.5, 0), 0, 'no light through the wall');
  assert.equal(bake.update([wall]), false, 'unchanged spans do not rebake');
  const closed = bake.data.slice();
  assert.ok(bake.update(gapped));
  assert.ok(at(1.5, 0) > 0, 'light passes the cut');
  assert.ok(bake.update([wall]));
  // Boolean checks: a diff of a mask or a mesh costs gigabytes when it fails.
  assert.ok(Buffer.from(bake.data).equals(Buffer.from(closed)), 'rewind restores the same light');
});

test('local pools sit on the basement plan', () => {
  const xs = basement.footprint.map(p => p[0]), ys = basement.footprint.map(p => p[1]);
  const lights = basementLights(project);
  assert.ok(lights.length > 10);
  for (const { at: [x, y], radius, color } of lights) {
    assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys), `pool at ${x}, ${y}`);
    assert.ok(radius > 0 && color.every(c => c >= 0));
  }
});

test('software and small GPUs skip ambient occlusion and shrink shadows', () => {
  const gpu = capability('ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 Direct3D11)', 16384);
  assert.deepEqual([gpu.ambientOcclusion, gpu.shadowSize], [true, 4096]);
  for (const weak of [capability('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))', 16384), capability('Old GPU', 4096)]) {
    assert.deepEqual([weak.ambientOcclusion, weak.shadowSize], [false, 1024]);
  }
});

const fitted = (() => {
  const data = read('../../research/map3d/stairs/chalet.json');
  return { ...map, registration: { ...map.registration, status: 'fitted' }, stairs: { cell: data.cell, flights: data.flights } };
})();
const minedFlights = blueprintStairs(fitted).filter(stair => redrawn(stair, 0, STAIRWELLS));

/** World metres back to sheet pixels. */
const sheetPoint = (() => {
  const o = project([0, 0]), east = project([1600, 0]), south = project([0, 900]);
  return ([x, y]) => [(x - o[0]) * 1600 / (east[0] - o[0]), (o[1] - y) * 900 / (o[1] - south[1])];
})();

/** Every height under a point, using three's own raycast so the meshes' exclusion does not apply. */
function heightsAt(group, [x, y]) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, basement.zBase + 20), new THREE.Vector3(0, 0, -1));
  const hits = [];
  for (const mesh of group.children) THREE.Mesh.prototype.raycast.call(mesh, ray, hits);
  return hits.map(hit => hit.point.z - basement.zBase);
}

// Stairs as printed on chalet-1.jpg: the plan extent (sheet px) and where each is entered and left.
const SHEET_STAIRS = {
  'west-u': { extent: [560, 531, 642, 609], foot: [639, 589], head: [635, 550] },
  'snow-l': { extent: [728, 777, 847, 855], foot: [758, 779], head: [844, 833] },
  hall: { extent: [843, 322, 901, 458], foot: [894, 435], head: [866, 325] },
  'east-l': { extent: [1118, 314, 1233, 400], foot: [1140, 397], head: [1230, 337] },
};

test('each drawn flight stands on its printed stair and climbs the printed way', () => {
  assert.deepEqual(STAIRWELLS.map(well => well.id).sort(), Object.keys(SHEET_STAIRS).sort());
  for (const well of STAIRWELLS) {
    const { extent, foot, head } = SHEET_STAIRS[well.id];
    const built = buildStairs(basement.zBase, [well], () => {});
    const box = new THREE.Box3().setFromObject(built.group);
    const [left, top] = sheetPoint([box.min.x, box.max.y]), [right, bottom] = sheetPoint([box.max.x, box.min.y]);
    [left, top, right, bottom].forEach((value, i) => assert.ok(Math.abs(value - extent[i]) <= 7,
      `${well.id} extent ${[left, top, right, bottom].map(n => n.toFixed(0))} expected ${extent}`));
    const low = heightsAt(built.group, project(foot)), high = heightsAt(built.group, project(head));
    assert.ok(low.length && Math.max(...low) < 1, `${well.id} foot: ${low}`);
    assert.ok(high.length && Math.max(...high) > 3, `${well.id} head: ${high}`);
    built.dispose();
  }
});

test('flights follow the mined heights, and every mined column stays drawn', () => {
  assert.deepEqual([...new Set(minedFlights.map(stair => redrawn(stair, 0, STAIRWELLS).id))].sort(), Object.keys(SHEET_STAIRS).sort(),
    'each drawn flight replaces a mined B flight');
  const allowed = { 'west-u': 0, 'snow-l': 9, hall: 1, 'east-l': 2 };
  const shading = createBasementShading(basement, 4);
  const texture = new THREE.Texture({ width: 1600, height: 900 });
  const scene = buildDetailedScene(fitted, 0, source, texture, shading, false);
  for (const stair of minedFlights) {
    const well = redrawn(stair, 0, STAIRWELLS);
    assert.ok(uncoveredColumns(stair, well).length <= allowed[well.id], `${well.id} leaves too many columns uncovered`);
    const missing = stair.columns.filter(column => !heightsAt(scene.flights.built.group, [column.x, column.y])
      .some(height => Math.abs(height - (column.top - column.bottom)) <= STAIR_TOLERANCE + .02));
    assert.deepEqual(missing.map(column => [column.x, column.y]), [], `${well.id} hides mined columns`);
  }
  scene.dispose();
  shading.dispose();
});

test('stair boards and the plinth never answer a ray', () => {
  const built = buildStairs(basement.zBase, STAIRWELLS, () => {});
  const plinth = buildPlinth(basement.footprint, basement.zBase);
  const down = point => new THREE.Raycaster(new THREE.Vector3(...point, basement.zBase + 20), new THREE.Vector3(0, 0, -1));
  for (const { foot, head } of Object.values(SHEET_STAIRS)) {
    for (const point of [foot, head].map(project)) {
      assert.ok(heightsAt(built.group, point).length, 'positive control: the ray meets a tread');
      assert.equal(down(point).intersectObjects([...built.group.children, plinth.mesh], false).length, 0, 'decor answers a ray');
    }
  }
  assert.ok(heightsAt({ children: [plinth.mesh] }, project([920, 590])).length, 'positive control: the plinth is under the cellar');
  assert.ok([...built.group.children, plinth.mesh].every(mesh => mesh.userData.recapProp));
  built.dispose();
  plinth.dispose();
});

// .tsx cannot load under node, so the decor meshes React draws are checked in the source.
test('decor meshes drawn by React stay out of ray tests', () => {
  const checked = (path, wanted, excluded) => {
    const source = ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let count = 0;
    const visit = node => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const attributes = Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute)
          .map(attribute => [attribute.name.getText(), attribute.initializer?.getText() ?? 'true']));
        if (wanted(node.tagName.getText(), attributes)) {
          count++;
          assert.equal(attributes.raycast, `{${excluded}}`, `${path}: ${node.getText().slice(0, 90)}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return count;
  };
  const model = checked('../src/aim/theater/MapModel.tsx',
    (_, a) => /recapProp(Edge)?\b/.test(a.userData ?? '') || a.name === '"Opening outlines"' || a.name === '"Quiet copy"',
    'noReferenceRaycast');
  assert.ok(model >= 11, `only ${model} decor meshes found in MapModel`);
  assert.equal(checked('../src/aim/theater/FloorLabels.tsx', tag => tag === 'mesh', 'ignore'), 2);
});

/** A canvas that records what is drawn on it. */
function recorder(calls) {
  const context = new Proxy({}, { get: (_, name) => () => { calls.push(name); }, set: () => true });
  return { width: 0, height: 0, getContext: () => context };
}

// The page froze for seconds when the silhouette closed one growing path once per triangle.
// Calls are counted rather than timed, so nothing here depends on the machine's speed.
test('prop contact shade fills one open path per pass and is drawn once per prop set', () => {
  const solids = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, .2).translate(0, 0, .1);
  solids.add(new THREE.Mesh(box));
  const copies = new THREE.InstancedMesh(box, undefined, 3);
  for (let i = 0; i < 3; i++) copies.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 2, 3, 0));
  const textile = new THREE.Mesh(box);
  textile.userData.textile = true;
  solids.add(copies, textile);
  const calls = [], bounds = [-2, -2, 10, 8];
  const make = () => recorder(calls);
  const count = name => calls.filter(call => call === name).length;
  const first = propGrounding(solids, 0, bounds, 10, make);
  // The low pass sees the underside of each of the four boxes, the second its top as well.
  assert.deepEqual(['moveTo', 'fill', 'beginPath', 'closePath'].map(count), [4 * 2 + 4 * 4, 2, 2, 0]);
  const drawn = calls.length;
  assert.equal(propGrounding(solids, 0, [...bounds], 10, make) === first, true);
  assert.equal(calls.length, drawn, 'the same props on the same floor are not traced again');
  assert.equal(propGrounding(solids, -4, bounds, 10, make) === first, false);
});

test('Escape stays with a field being typed in, not with a switch or a slider', () => {
  const input = type => ({ tagName: 'INPUT', type });
  for (const target of [input('text'), input('number'), input('search'), input('date'), input(undefined),
    { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true }]) {
    assert.equal(isTextEntry(target), true, `${target.tagName} ${target.type}`);
  }
  for (const target of [input('checkbox'), input('radio'), input('range'), input('button'), { tagName: 'BUTTON' },
    { tagName: 'DIV', isContentEditable: false }, {}, null]) {
    assert.equal(isTextEntry(target), false, `${target?.tagName} ${target?.type}`);
  }
});

/** JSX elements of a component source that `wanted` picks, with their attributes and their ancestors'. */
function jsx(path, wanted) {
  const source = ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const attributesOf = node => Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute)
    .map(attribute => [attribute.name.getText(), attribute.initializer?.getText() ?? 'true']));
  const found = [];
  const visit = (node, above) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attributes = attributesOf(node);
      if (wanted(node.tagName.getText(), attributes)) found.push({ attributes, above });
    }
    ts.forEachChild(node, child => visit(child,
      ts.isJsxElement(node) && child !== node.openingElement ? [...above, attributesOf(node.openingElement)] : above));
  };
  visit(source, []);
  return found;
}

test('Clean view hides the guides and keeps the death marker', () => {
  const [dead] = jsx('../src/aim/theater/Theater3D.tsx', (_, a) => a.ref === '{dead}');
  assert.ok(dead, 'no death marker group');
  assert.equal([dead.attributes, ...dead.above].some(a => /clean/.test(a.visible ?? '')), false);
});

test('the quiet wall copy is rebuilt for the camera kind its shader is written for', () => {
  const [quiet, ...more] = jsx('../src/aim/theater/MapModel.tsx',
    (tag, a) => tag === 'meshStandardMaterial' && a.onBeforeCompile === '{quietFinish}');
  assert.ok(quiet && !more.length);
  assert.match(quiet.attributes.key ?? '', /cutaway/);
});

// Lamps and rooms as printed on chalet-1.jpg.
test('each room takes its own finish and only the Wine Cellar takes stone walls', () => {
  const mask = floorMask(basement.footprint, project, floorB, FLOORS);
  const [x0, y0, width, depth] = mask.bounds;
  const finishAt = point => {
    const [x, y] = project(point);
    const i = Math.floor((y - y0) / depth * mask.height) * mask.width + Math.floor((x - x0) / width * mask.width);
    return Object.keys(FINISH).find(name => FINISH[name] === mask.data[i * 4]);
  };
  const rooms = [[[900, 180], 'concrete'], [[1030, 100], 'tile'], [[955, 360], 'tile'], [[920, 590], 'stone'],
    [[750, 820], 'concrete'], [[780, 720], 'concrete'], [[940, 780], 'concrete'], [[700, 620], 'concrete'], [[1090, 520], 'concrete']];
  for (const [point, finish] of rooms) assert.equal(finishAt(point), finish, `finish at ${point}`);
  const sides = wallMask(mask.bounds, project, floorB, WALLS);
  const stone = point => {
    const [x, y] = project(point);
    const i = Math.floor((y - y0) / depth * sides.height) * sides.width + Math.floor((x - x0) / width * sides.width);
    return WALLS[sides.data[i * 4 + 3]] === 'block';
  };
  assert.ok(stone([920, 590]) && stone([880, 480]));
  for (const point of [[780, 720], [940, 780], [955, 360], [900, 180], [1090, 520]]) assert.ok(!stone(point), `stone at ${point}`);
});

// Lamps and rooms as printed on chalet-1.jpg.
test('light pools sit on the printed lamps', () => {
  const lamps = { lanterns: [[876, 468], [993, 468], [873, 567], [956, 678], [1046, 550]], red: [[1100, 517]], strip: [[996, 176]] };
  const pools = basementLights(project).map(light => sheetPoint(light.at));
  for (const [name, points] of Object.entries(lamps)) {
    for (const [x, y] of points) assert.ok(pools.some(([px, py]) => Math.hypot(px - x, py - y) < 5), `${name} at ${x}, ${y}`);
  }
});

test('the light map is uploaded again after a cut and after rewind', () => {
  const shading = createBasementShading(basement, 4);
  const map = shading.uniforms.detailLightMap.value;
  const wall = [{ a: project([864, 540]), b: project([1065, 540]) }];
  const cut = [{ a: project([864, 540]), b: project([930, 540]) }, { a: project([970, 540]), b: project([1065, 540]) }];
  const upload = spans => { const before = map.version; shading.relight(spans); return map.version - before; };
  assert.equal(upload(wall), 1);
  assert.equal(upload(wall), 0, 'standing walls upload nothing');
  assert.equal(upload(cut), 1, 'a cut uploads');
  assert.equal(upload(wall), 1, 'rewind uploads');
  shading.dispose();
});

test('Detailed is all or nothing', () => {
  const sheet = (width, height) => new THREE.Texture({ width, height });
  assert.ok(prepareShading(fitted, basement, source, sheet(1599, 900), 4) === null, 'wrong width took finishes');
  assert.ok(prepareShading(fitted, basement, source, new THREE.Texture(), 4) === null, 'no decoded image');
  assert.ok(prepareShading({ ...fitted, map: 'clubhouse' }, basement, source, sheet(1600, 900), 4) === null, 'another map took finishes');
  const shading = prepareShading(fitted, basement, source, sheet(1600, 900), 4);
  assert.ok(shading);

  const whole = buildDetailedScene(fitted, 0, source, sheet(1600, 900), shading, true);
  assert.ok(whole.props && whole.flights && whole.plinth);
  assert.deepEqual(whole.props.failed, []);
  whole.dispose();
  const bare = buildDetailedScene(fitted, 0, source, sheet(1600, 900), shading, false);
  assert.ok(bare.props === null, 'hidden blueprint props stay hidden');
  bare.dispose();

  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.ok(buildDetailedScene(fitted, 0, source, sheet(1601, 900), shading, true) === null, 'wrong image size');
    let disposed = 0;
    const partial = () => ({ failed: ['suv'], group: new THREE.Group(), dispose: () => { disposed++; } });
    assert.ok(buildDetailedScene(fitted, 0, source, sheet(1600, 900), shading, true, partial) === null, 'one failed model');
    assert.equal(disposed, 1, 'the partial build is freed');
    assert.ok(buildDetailedScene(fitted, 0, source, sheet(1600, 900), shading, true, () => null) === null);
    assert.ok(buildDetailedScene(fitted, 0, source, sheet(1600, 900), shading, true, () => { throw Error('fixture'); }) === null);
  } finally {
    console.warn = warn;
  }
  shading.dispose();
});

test('the finish patches published materials and only lights them when isolated', () => {
  const shading = createBasementShading(basement, 4);
  assert.ok(shading);
  const compile = patch => {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    patch(shader);
    return shader;
  };
  const contact = new THREE.Texture(), bounds = new THREE.Vector4(0, 0, 1, 1);
  const slab = compile(shading.slab(contact, bounds)), lit = compile(shading.lit);
  assert.ok(slab.uniforms.contactMap.value === contact);
  assert.ok(slab.uniforms.contactBounds.value === bounds);
  assert.ok(/texelFetch\(regionMap/.test(slab.fragmentShader), 'the slab reads the region mask');
  // One set of uniforms, so switching coverage needs no recompile.
  assert.ok(slab.uniforms.detailLightStrength === lit.uniforms.detailLightStrength);
  assert.equal(lit.uniforms.detailLightStrength.value, 0);
  shading.setIsolated(true);
  assert.equal(slab.uniforms.detailLightStrength.value, 1);
  assert.equal(slab.uniforms.detailVoid.value, 1);
  shading.setIsolated(false);
  assert.equal(lit.uniforms.detailLightStrength.value, 0);
  for (const [breakable, cutaway] of [[false, false], [true, true]]) {
    assert.ok(/detailPool/.test(compile(shading.wall(breakable, cutaway)).fragmentShader), 'walls take the pools');
  }
  shading.dispose();
});
