// The platform's rules, run over every Detailed pack in quality/maps plus a small synthetic one.
// Per-map placement is checked by each pack's own test. Assert booleans and short id lists
// only: inspecting meshes, geometries or masks in a failure message costs gigabytes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { displayedPlan, withWindowFrames } from '../src/aim/theater/displayedPlan.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { blueprintStairs, stairBlocks, stairDrawing } from '../src/aim/theater/mapSurfaces.ts';
import { pendant, strayCells } from '../src/aim/theater/quality/quiet.ts';
import { keptMove, overhang, sheetFootprint } from '../src/aim/theater/quality/placement.ts';
import { packOffered, previewPack, READY_PACKS } from '../src/aim/theater/quality/maps/ready.ts';
import { COMMON_BUILDERS } from '../src/aim/theater/quality/props/common/index.ts';
import { buildProps, packProjector, placeProp, splitPhantoms } from '../src/aim/theater/quality/props/build.ts';
import { buildDetailedScene, drawnFloor, packPhantoms, packVoids, prepareShading } from '../src/aim/theater/quality/scene.ts';
import { floorMask } from '../src/aim/theater/quality/surfaces/regions.ts';
import { voidPatch } from '../src/aim/theater/quality/surfaces/voids.ts';
import { redrawn } from '../src/aim/theater/quality/surfaces/stairs.ts';
import { FLOOR_FINISHES, WALL_FINISHES } from '../src/aim/theater/quality/surfaces/textures.ts';

const at = path => new URL(path, import.meta.url);
const read = path => JSON.parse(readFileSync(at(path), 'utf8'));
const PACKS = '../src/aim/theater/quality/maps/';
// PACK=<slug> checks one pack while it is being written; the full run covers every folder.
const slugs = readdirSync(at(PACKS)).filter(name => existsSync(at(`${PACKS}${name}/index.ts`)) && (!process.env.PACK || name === process.env.PACK));
const sheetTexture = ([width, height]) => new THREE.Texture({ width, height });

/** The published map as the app assembles it, taken as fitted. */
function publishedMap(slug) {
  const map = read(`../../research/map3d/${slug}.json`);
  const stairs = `../../research/map3d/stairs/${slug}.json`;
  if (existsSync(at(stairs))) {
    const data = read(stairs);
    map.stairs = { cell: data.cell, flights: data.flights };
  }
  return { ...map, registration: { ...map.registration, status: 'fitted' } };
}

/** Every geometry, material and texture under the objects. */
function resources(objects) {
  const out = new Set();
  for (const object of objects) object.traverse(child => {
    if (child.geometry) out.add(child.geometry);
    for (const material of [child.material].flat()) if (material) {
      out.add(material);
      if (material.map) out.add(material.map);
    }
  });
  return [...out];
}

const meshesOf = objects => {
  const out = [];
  for (const object of objects) object.traverse(child => { if (child.isMesh || child.isLine || child.isPoints) out.push(child); });
  return out;
};

const PICKS = [THREE.Mesh, THREE.InstancedMesh, THREE.Line, THREE.LineSegments, THREE.Points].map(kind => kind.prototype.raycast);

/** Builds one floor and checks what every pack floor owes the renderer. */
function checkFloor(map, source, anisotropy = 4) {
  const { data, slug } = source;
  const index = map.floors.findIndex(floor => floor.name === data.source.floor);
  const floor = map.floors[index];
  const label = `${slug} ${data.source.floor}`;
  assert.ok(floor, `${label}: no published floor`);
  const texture = sheetTexture(data.source.size);
  const shading = prepareShading(map, floor, source, texture, anisotropy);
  assert.ok(shading !== null, `${label}: no finishes`);
  const scene = buildDetailedScene(map, index, source, texture, shading, true);
  assert.ok(scene !== null, `${label}: no scene`);
  const objects = [scene.props.group, scene.plinth.mesh, ...(scene.flights ? [scene.flights.built.group] : [])];
  const meshes = meshesOf(objects);
  const picked = meshes.filter(mesh => PICKS.includes(mesh.raycast) || !mesh.userData.recapProp).map(mesh => mesh.name);
  assert.ok(picked.length === 0, `${label}: ray targets ${picked.slice(0, 5)}`);
  assert.ok(scene.props.failed.length === 0, `${label}: failed ${scene.props.failed.slice(0, 5)}`);
  const hung = data.props.filter(record => pendant(record) && scene.props.group.userData.detailProps.ids.includes(record.id)).map(record => record.id);
  assert.ok(hung.length === 0, `${label}: pendant bodies drawn: ${hung.slice(0, 5)}`);

  const owned = resources(objects);
  const freed = new Set();
  owned.forEach(item => item.addEventListener('dispose', () => freed.add(item)));
  scene.dispose();
  shading.dispose();
  texture.dispose();
  const leaked = owned.filter(item => !freed.has(item)).map(item => item.name || item.type || 'texture');
  assert.ok(leaked.length === 0, `${label}: ${leaked.length} not disposed, ${leaked.slice(0, 5)}`);
  return { meshes: meshes.length, props: data.props.length };
}

/** Share of a polygon, sampled every quarter metre, that lies outside the floor's footprint. */
function outside(polygon, footprint) {
  const inside = ([x, y], ring) => ring.reduce((hit, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    return (ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !hit : hit;
  }, false);
  const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
  let all = 0, out = 0;
  for (let x = Math.min(...xs) + .125; x < Math.max(...xs); x += .25) {
    for (let y = Math.min(...ys) + .125; y < Math.max(...ys); y += .25) {
      if (!inside([x, y], polygon)) continue;
      all++;
      if (!inside([x, y], footprint)) out++;
    }
  }
  return { all, out };
}

/** True when the segment a-b enters the quad or ends inside it. */
function touches(quad, a, b) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const inside = point => quad.every((p, i) => cross(p, quad[(i + 1) % 4], point) >= 0)
    || quad.every((p, i) => cross(p, quad[(i + 1) % 4], point) <= 0);
  return inside(a) || inside(b) || quad.some((p, i) => {
    const q = quad[(i + 1) % 4];
    return cross(p, q, a) * cross(p, q, b) < 0 && cross(a, b, p) * cross(a, b, q) < 0;
  });
}

/** Half a thin wall: a footprint may sit this far into a wall's line, as furniture against it does. */
const AGAINST = .12;

const within = ([x, y], polygon) => polygon.reduce((hit, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax) ? !hit : hit;
}, false);

const repeats = list => [...new Set(list.filter((item, i) => list.indexOf(item) !== i))];

for (const slug of slugs) {
  test(`${slug}: records are consistent with their published map`, async t => {
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    const map = publishedMap(slug);
    assert.equal(pack.map, slug);
    assert.ok(pack.floors.length > 0);
    assert.deepEqual(Object.keys(pack.builders).filter(key => Object.hasOwn(COMMON_BUILDERS, key)), [], 'builder keys repeat a CommonKind');
    assert.deepEqual(repeats(pack.floors.map(data => data.source.floor)), [], 'one entry per floor');
    for (const data of pack.floors) {
      const label = `${slug} ${data.source.floor}`;
      const floor = map.floors.find(entry => entry.name === data.source.floor);
      assert.ok(floor, `${label}: no published floor`);
      assert.ok(packProjector(map, floor, slug, data.source) !== null, `${label}: sheet, image or size differs`);
      const image = at(`../public${data.source.image}`);
      if (existsSync(image)) {
        assert.equal(createHash('sha256').update(readFileSync(image)).digest('hex'), data.source.sha256, `${label}: sheet bytes`);
      } else t.diagnostic(`${label}: sheet image not present locally, hash not checked`);
      const builders = { ...COMMON_BUILDERS, ...pack.builders };
      assert.deepEqual(data.props.filter(prop => !builders[prop.kind]).map(prop => prop.id), [], `${label}: unknown kinds`);
      assert.deepEqual(repeats(data.props.map(prop => prop.id)), [], `${label}: repeated prop ids`);
      assert.deepEqual(repeats(data.textiles.map(textile => textile.id)), [], `${label}: repeated textile ids`);
      const unroomed = [...data.props, ...data.textiles, ...data.regions, ...data.walls].filter(item => !data.rooms[item.room]);
      assert.deepEqual(unroomed.map(item => item.id ?? item.room), [], `${label}: unknown rooms`);
      const published = new Set(detailContent(slug, floor)?.furniture.map(item => item.id) ?? []);
      const hidden = [...data.props.flatMap(prop => prop.replaces ?? []), ...(data.suppress ?? [])];
      assert.deepEqual(hidden.filter(id => !published.has(id)), [], `${label}: hides furniture that is not published`);
      const scale = data.floorScale ?? 1;
      assert.ok(scale >= 1 && scale <= 1.06, `${label}: floor scale ${scale}`);

      const project = sheetProjector(floor.imageCorners, { width: data.source.size[0], height: data.source.size[1] });
      let all = 0, out = 0;
      for (const region of data.regions) {
        const share = outside(region.polygon.map(project), floor.footprint);
        all += share.all; out += share.out;
      }
      t.diagnostic(`${label}: ${(100 * out / (all || 1)).toFixed(1)}% of region area outside the published footprint`);
    }
  });

  test(`${slug}: floor props leave displayed walls and the middle of doors and windows clear`, async () => {
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    const map = publishedMap(slug);
    const crossing = [];
    for (const data of pack.floors) {
      const floor = map.floors.find(entry => entry.name === data.source.floor);
      const project = packProjector(map, floor, slug, data.source);
      const masks = detailContent(map.map, floor)?.suppress.map(item => item.outline) ?? [];
      const shown = withWindowFrames(map, floor, displayedPlan(map, floor, masks, true).shown);
      const doors = [...shown.doorFrames, ...shown.openings.filter(o => o.kind === 'door')];
      const walls = splitPhantoms(shown.walls,
        data.phantomWalls.map(wall => ({ a: project(wall.a), b: project(wall.b) }))).painted;
      for (const record of drawnFloor(floor, { slug, data, builders: {} }, project, map).props) {
        if (record.mount !== 'floor') continue;
        const prop = placeProp(record, project);
        const c = Math.cos(prop.yaw), s = Math.sin(prop.yaw);
        const l = Math.max(.01, prop.length / 2 - AGAINST), w = Math.max(.01, prop.width / 2 - AGAINST);
        const quad = [[l, w], [-l, w], [-l, -w], [l, -w]].map(([i, j]) =>
          [prop.centre[0] + i * c - j * s, prop.centre[1] + i * s + j * c]);
        // Ignore the jambs and the same 12 cm placement tolerance as walls.
        // Low furniture may sit under a sill. Nearby props need separate review.
        for (const [kind, spans, minHeight] of [['door', doors, .45], ['window', shown.windows ?? [], .9]]) {
          if (record.height < minHeight) continue;
          for (const { a, b } of spans) {
            const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            if (touches(quad, at(.25), at(.75))) crossing.push(`${data.source.floor}:${record.id} across ${kind}`);
          }
        }
        if (walls.some(wall => touches(quad, wall.a, wall.b))) crossing.push(`${data.source.floor}:${record.id}`);
      }
    }
    assert.ok(crossing.length === 0, `${crossing.length} cross a wall or opening: ${crossing.join(' ')}`);
  });

  test(`${slug}: every traced room is painted, by the footprint or extraFloor`, async () => {
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    const map = publishedMap(slug);
    const bare = [];
    for (const data of pack.floors) {
      const floor = map.floors.find(entry => entry.name === data.source.floor);
      const to = packProjector(map, floor, slug, data.source);
      const painted = [floor.footprint, ...(data.extraFloor ?? []).map(polygon => polygon.map(to))];
      for (const [room, outline] of Object.entries(data.rooms)) {
        const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
        let all = 0, out = 0;
        for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 2) {
          if (!within([x, y], outline) || (data.voids ?? []).some(polygon => within([x, y], polygon))) continue;
          all++;
          if (!painted.some(polygon => within(to([x, y]), polygon))) out++;
        }
        if (out > all * .1) bare.push(`${data.source.floor}:${room} ${Math.round(100 * out / all)}%`);
      }
    }
    assert.ok(bare.length === 0, `unpainted rooms: ${bare.join(' ')}`);
  });

  test(`${slug}: every floor builds, takes no rays and is disposed`, async t => {
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    const map = publishedMap(slug);
    const builders = { ...COMMON_BUILDERS, ...pack.builders };
    for (const data of pack.floors) {
      const built = checkFloor(map, { slug, data, builders });
      t.diagnostic(`${slug} ${data.source.floor}: ${built.props} props in ${built.meshes} meshes`);
    }
  });
}

// ---- A synthetic pack: every contract feature on two 20 x 10 m floors. -----------------

const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const published = (name, sheet, zBase) => ({
  name, sheet, image: `/blueprints/synthetic-${sheet}.jpg`, zBase, height: 3, zBand: [zBase, zBase + 3],
  imageCorners: rectangle(0, 10, 20, 0),
  footprint: rectangle(1, 1, 19, 9), footprintParts: [rectangle(1, 1, 19, 9)], hatches: [], windows: [],
  walls: [
    { a: [1, 1], b: [19, 1], thickness: .3, kind: 'solid' }, { a: [19, 1], b: [19, 9], thickness: .3, kind: 'solid' },
    { a: [19, 9], b: [1, 9], thickness: .3, kind: 'solid' }, { a: [1, 9], b: [1, 1], thickness: .3, kind: 'solid' },
    { a: [10, 1], b: [10, 6], thickness: .2, kind: 'breakable' },
  ],
});
const synthetic = () => ({
  schema: 1, map: 'synthetic', registration: { status: 'fitted' }, outside: [], caveats: [],
  floors: [published('B', 1, -3), published('1F', 2, 0)],
});

/** Sheet pixels: 10 px per metre, y down. */
const room = rectangle(12, 12, 188, 88);
const colours = [];
const floorOf = (name, sheet) => ({
  source: { floor: name, sheet, image: `/blueprints/synthetic-${sheet}.jpg`, size: [200, 100], sha256: '' },
  rooms: { hall: room },
  regions: FLOOR_FINISHES.map((finish, i) => ({ room: 'hall', finish, grime: .2, polygon: rectangle(12 + i * 14, 12, 26 + i * 14, 88),
    ...(i % 2 ? { tint: '#884422' } : {}) })),
  walls: WALL_FINISHES.map((finish, i) => ({ room: 'hall', finish, ...(i % 2 ? { tint: '#224488' } : {}) })),
  stains: [{ at: [40, 40], radius: [10, 6], strength: .5 }],
  props: [
    { id: 'table', room: 'hall', kind: 'table', label: 'table', from: [30, 14], to: [50, 14], width: 4, height: .8,
      heightFrom: 'estimate', confidence: 'traced', mount: 'floor' },
    { id: 'custom', room: 'hall', kind: 'syntheticBox', label: 'box', from: [150, 60], to: [160, 60], width: 10, height: 1,
      heightFrom: 'estimate', confidence: 'traced', mount: 'floor', color: '#123456' },
    { id: 'lamp', room: 'hall', kind: 'wallLamp', label: 'lamp', from: [100, 14], to: [100, 18], width: 4, height: 2,
      heightFrom: 'estimate', confidence: 'inferred', mount: 'wall' },
  ],
  textiles: ['persian', 'plain', 'striped', 'tarp', 'cardboard', 'rubber'].map((kind, i) => ({ id: kind, room: 'hall', kind,
    label: kind, polygon: rectangle(20 + i * 26, 50, 40 + i * 26, 70), layer: 0, confidence: 'traced', color: '#446688' })),
  lights: [{ at: [100, 50], color: '#ffddaa', intensity: 1, radius: 3 }],
  stairwells: [],
  phantomWalls: [{ prop: 'custom', a: [10, 1], b: [10, 6] }],
  floorScale: 1.05,
  phantomStairs: [rectangle(60, 60, 80, 80)],
});
const builders = {
  ...COMMON_BUILDERS,
  syntheticBox(prop, { L, W, H, color }) {
    colours.push(color);
    prop.box('paint', color ?? '#888888', [0, 0, H / 2], [L, W, H]);
  },
};

test('A synthetic pack takes every finish, textile kind and optional field, on both floors', () => {
  const map = synthetic();
  for (const [name, sheet] of [['B', 1], ['1F', 2]]) checkFloor(map, { slug: 'synthetic', data: floorOf(name, sheet), builders });
  assert.ok(colours.includes('#123456'), 'PropRecord.color did not reach the builder');
});

test('A synthetic pack is scaled, stopped at walls, and keeps phantoms in ray tests only', () => {
  const map = synthetic(), data = floorOf('1F', 2), floor = map.floors[1];
  const source = { slug: 'synthetic', data, builders };
  const project = packProjector(map, floor, 'synthetic', data.source);
  const drawn = drawnFloor(floor, source, project, map);
  const prop = (list, id) => list.props.find(entry => entry.id === id);
  // Away from walls the move is the plain scale about the sheet centre, size kept.
  // The footprint moves as one, by 5% of its centre's offset (55, 10) from the sheet centre.
  assert.ok(Math.abs(prop(drawn, 'custom').from[0] - (150 + 55 * .05)) < .01);
  assert.ok(Math.abs(prop(drawn, 'custom').from[1] - (60 + 10 * .05)) < .01);
  const size = list => placeProp(prop(list, 'custom'), project);
  assert.ok(Math.abs(size(drawn).length - size(data).length) < 1e-6);
  // Next to the north wall it stops; wall items never move.
  const table = prop(drawn, 'table');
  assert.ok(table.from[1] > 13.5, `table pushed into the wall: ${table.from[1].toFixed(2)}`);
  assert.ok(table.from[0] < 30, 'table did not slide along the wall');
  assert.ok(overhang(sheetFootprint(table), room) <= overhang(sheetFootprint(prop(data, 'table')), room) + .51);
  assert.ok(prop(drawn, 'lamp').from[0] === 100 && prop(drawn, 'lamp').from[1] === 14);
  assert.deepEqual(keptMove([[50, 50]], [3, 4], room), [3, 4]);

  const phantoms = data.phantomWalls.map(wall => ({ a: project(wall.a), b: project(wall.b) }));
  const spans = [{ a: project([10, 1]), b: project([10, 6]), kind: 'breakable' }, { a: [1, 1], b: [19, 1], kind: 'solid' }];
  const split = splitPhantoms(spans, phantoms);
  assert.ok(split.painted.length === 1 && split.hidden.length === 1);

  const shading = prepareShading(map, floor, source, sheetTexture(data.source.size), 4);
  const scene = buildDetailedScene(map, 1, source, sheetTexture(data.source.size), shading, true);
  assert.ok(scene.phantomStair(...project([70, 70])) === true && scene.phantomStair(...project([30, 30])) === false);
  scene.dispose();
  shading.dispose();
});

test('A void leaves the dressed floor open and cuts slabs above it; extra floor is painted', () => {
  const map = synthetic(), floor = map.floors[1];
  const data = { ...floorOf('1F', 2), voids: [rectangle(40, 40, 60, 60)], extraFloor: [rectangle(192, 40, 199, 60)] };
  const project = packProjector(map, floor, 'synthetic', data.source);
  const mask = floorMask(floor.footprint, project, data, FLOOR_FINISHES);
  /** [indoors, opaque] of the floor mask under a sheet pixel. */
  const texel = pixel => {
    const [x, y] = project(pixel), [left, bottom, width, height] = mask.bounds;
    const i = (Math.floor((y - bottom) / height * mask.height) * mask.width + Math.floor((x - left) / width * mask.width)) * 4;
    return [mask.data[i + 2], mask.data[i + 3]];
  };
  assert.deepEqual(texel([50, 50]), [255, 0], 'the void is open');
  assert.deepEqual(texel([100, 70]), [255, 255], 'the floor beside it is painted');
  assert.deepEqual(texel([195, 50]), [255, 255], 'extra floor outside the footprint is painted');
  assert.equal(texel([195, 80])[0], 0, 'nothing else outside the footprint is');

  // World metres for the slabs above, at the drawn pixels: the floor scale does not move a void.
  const open = packVoids(map, 'synthetic', [data, floorOf('B', 1)]);
  assert.equal(open[0], undefined);
  assert.deepEqual(open[1], data.voids.map(polygon => polygon.map(project)));

  const fake = () => ({ uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader });
  const above = fake(), cut = voidPatch(open[1]);
  cut.patch(above);
  assert.ok(above.fragmentShader.includes('if (open0) discard;') && above.fragmentShader.includes('vec2(4.000, 6.000)'), 'published slab cut');
  const shading = prepareShading(map, floor, { slug: 'synthetic', data, builders }, sheetTexture(data.source.size), 1);
  const slab = fake();
  shading.slab(null, null)(slab);
  assert.ok(/room\.a < 0\.5 && room\.b > 0\.5[^\n]*discard;/.test(slab.fragmentShader), 'dressed slab leaves the void open');
  shading.dispose();
});

/** A flight of 0.25 m cells running east from x0 at y, rising from the floor. */
const flight = (x0, y, count = 16) => ({ from: 0, to: 1, cell: .25, rise: .2, drawFlight: true,
  columns: Array.from({ length: count }, (_, i) => ({ x: x0 + i * .25, y, bottom: -3, top: -3 + (i + 1) * .2, step: i + 1 })) });

test('A flight that does not lead into the dressed floor keeps only its cells on the floor', async () => {
  const outline = [rectangle(0, 0, 10, 10)];
  assert.equal(strayCells(flight(2, 5), -3, outline), null, 'starts on the floor: drawn whole');
  assert.equal(strayCells(flight(8, 5), -3, outline), null, 'leads in, then leaves: drawn whole');
  const stray = strayCells(flight(-6, 5, 30), -3, outline);
  assert.ok(stray !== null, 'starts outside: not drawn whole');
  assert.equal(stray(-5, 5), true);
  assert.equal(stray(1, 5), false, 'its part over the floor stays');
  assert.equal(stray(-.3, 5), true, 'just outside the wall goes too: cells above the floor show beyond it');
  // Arriving: the cells that count are those at the upper floor's height.
  assert.equal(strayCells(flight(-2, 5), 0, outline), null);
  assert.ok(strayCells(flight(-6, 5), 0, outline) !== null);

  // Real floors that had a blue remnant outside: the scene carries the cells to leave out.
  for (const [slug, name] of [['nighthaven', '1F'], ['kafe', '3F']]) {
    const map = publishedMap(slug), index = map.floors.findIndex(floor => floor.name === name);
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    const source = { slug, data: pack.floors.find(floor => floor.source.floor === name),
      builders: { ...COMMON_BUILDERS, ...pack.builders } };
    const texture = sheetTexture(source.data.source.size);
    const shading = prepareShading(map, map.floors[index], source, texture, 1);
    const scene = buildDetailedScene(map, index, source, texture, shading, true);
    assert.ok(scene.strays.size > 0, `${slug} ${name}`);
    scene.dispose();
    shading.dispose();
    texture.dispose();
  }
});

// A block takes one cell's base and was once hidden or painted by its centre alone.
test('Hiding cells of a flight paints exactly the others and tests rays against the whole flight', () => {
  const bad = [];
  let flights = 0;
  for (const slug of slugs) blueprintStairs(publishedMap(slug)).forEach((stair, k) => {
    const half = stair.cell / 2;
    const xs = [...new Set(stair.columns.map(c => c.x))].sort((a, b) => a - b);
    for (const phantom of [x => x > xs[xs.length >> 1], (x, y) => Math.round((x + y) / stair.cell) % 3 === 0]) {
      const { ray, painted } = stairDrawing(stair, phantom);
      const same = JSON.stringify(ray) === JSON.stringify(stairBlocks(stair));
      const covered = column => (painted ?? ray).some(block =>
        Math.abs(column.x - block.x) < block.width / 2 - half / 2 && Math.abs(column.y - block.y) < block.depth / 2 - half / 2);
      if (!same || stair.columns.some(column => covered(column) === phantom(column.x, column.y))) bad.push(`${slug} ${k}`);
      flights++;
    }
  });
  assert.ok((flights > 100 || process.env.PACK) && !bad.length, `${flights} flights; wrong: ${bad.slice(0, 6)}`);
});

// What the renderer reads that no placement rule checks, written out. A change to any of these
// lists is meant: update its row from the traced sheet, with the reason in the placement note.
// floorScale, then `count:sha256 prefix` of voids, phantomStairs, phantomWalls and modelledStairs.
const PINNED = {
  'bank B': [1.05, '-', '-', '-', '-'],
  'bank 1F': [1.03, '-', '-', '8:3438d647', '-'],
  'bank 2F': [1.05, '3:28804524', '-', '12:1a9e5be8', '-'],
  'border 1F': [1.02, '-', '-', '16:d1a86f02', '-'],
  'border 2F': [1.02, '3:8f728767', '-', '5:8131d59d', '-'],
  'calypso B': [1.01, '-', '-', '9:23817bc9', '-'],
  'calypso 1F': [1.01, '2:da20703d', '-', '2:ea3e53c6', '-'],
  'calypso 2F': [1.01, '1:16452a23', '-', '2:1d10a3b2', '-'],
  'chalet B': [1.02, '-', '-', '3:2b7e6764', '-'],
  'chalet 1F': [1.02, '-', '1:4b86a82b', '15:0f7b454a', '-'],
  'chalet 2F': [1.05, '2:4cb6d824', '1:3e26518d', '5:4b8d8684', '-'],
  'clubhouse B': [1.01, '-', '-', '5:aaf0a61c', '-'],
  'clubhouse 1F': [1.02, '-', '-', '5:2c9b4392', '-'],
  'clubhouse 2F': [1.03, '1:14d7ebcb', '1:d9568b7a', '3:6baf2bf0', '-'],
  'coastline 1F': [1.03, '-', '-', '1:0b6e8bbf', '-'],
  'coastline 2F': [1.03, '1:4244e061', '1:7959b297', '-', '-'],
  'consulate B': [1.015, '-', '-', '-', '1:c876608a'],
  'consulate 1F': [1.015, '-', '-', '1:1e9745d3', '1:c9228f21'],
  'consulate 2F': [1.01, '-', '2:f88d9882', '-', '-'],
  'fortress 1F': [1.02, '-', '1:baef426b', '5:9d276f3b', '-'],
  'fortress 2F': [1.02, '1:5c51b5b0', '3:00eb7a31', '9:39ee3067', '2:2108eefd'],
  'kafe 1F': [1, '-', '-', '-', '-'],
  'kafe 2F': [1.01, '-', '-', '-', '-'],
  'kafe 3F': [1.01, '-', '1:ec268b88', '-', '-'],
  'kanal B': [1.03, '-', '-', '-', '-'],
  'kanal B1': [1.02, '-', '-', '-', '-'],
  'kanal 1F': [1.03, '-', '-', '-', '-'],
  'kanal 2F': [1.02, '-', '-', '-', '-'],
  'lair B': [1.015, '-', '1:63b1fd3a', '-', '-'],
  'lair 1F': [1, '2:36ecd079', '-', '-', '-'],
  'lair 2F': [1, '4:4045a374', '-', '-', '-'],
  'nighthaven B': [1.025, '-', '3:8777afd3', '2:28a46fc8', '-'],
  'nighthaven 1F': [1.04, '-', '5:a21d5ee0', '4:c64e41ec', '-'],
  'nighthaven 2F': [1.055, '2:963d6c37', '4:572daef9', '1:f11d948d', '-'],
  'oregon B': [1, '-', '-', '-', '-'],
  'oregon 1F': [1.02, '-', '1:7ca0dc24', '11:57640b1c', '1:250f5747'],
  'oregon 2F': [1, '4:601559ea', '-', '4:194e4832', '-'],
  'oregon 3F': [1, '1:9cb8ed8e', '-', '-', '-'],
  'outback 1F': [1, '-', '-', '-', '-'],
  'outback 2F': [1.04, '4:2b4ec2b5', '-', '-', '-'],
  'villa B': [1.02, '-', '-', '-', '-'],
  'villa 1F': [1.04, '1:30b62c0a', '-', '-', '-'],
  'villa 2F': [1.02, '1:c080820d', '-', '4:baf01546', '-'],
};
const digest = list => list?.length ? `${list.length}:${createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 8)}` : '-';

test('floorScale, openings and phantom lists are the reviewed ones on every floor', async () => {
  const found = {};
  for (const slug of slugs) {
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    for (const data of pack.floors) found[`${slug} ${data.source.floor}`] =
      [data.floorScale ?? 1, digest(data.voids), digest(data.phantomStairs), digest(data.phantomWalls), digest(data.modelledStairs)];
  }
  if (process.env.PACK) console.log(JSON.stringify(found)); // The rows to pin.
  else assert.deepEqual(found, PINNED);
});

// Painted as mined columns, a flight would lie over the sheet's own stair or in the open.
test('Every mined flight leading up from a dressed floor is redrawn or left unpainted', async () => {
  const bad = [];
  let drawn = 0;
  for (const slug of slugs) {
    const map = publishedMap(slug), stairs = blueprintStairs(map);
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    for (const data of pack.floors) {
      const index = map.floors.findIndex(floor => floor.name === data.source.floor);
      const project = packProjector(map, map.floors[index], slug, data.source);
      const wells = drawnFloor(map.floors[index], { slug, data }, project, map).stairwells;
      const hidden = [...data.phantomStairs ?? [], ...data.modelledStairs ?? []].map(polygon => polygon.map(project));
      const floor = map.floors[index];
      const outlines = [floor.footprint, ...(data.extraFloor ?? []).map(polygon => polygon.map(project))];
      stairs.forEach((stair, k) => {
        if (stair.from !== index || !stair.drawFlight) return;
        drawn++;
        const covered = redrawn(stair, index, wells) !== null;
        const stray = strayCells(stair, floor.zBase, outlines);
        const marked = c => hidden.some(p => within([c.x, c.y], p));
        const most = test => stair.columns.filter(test).length >= stair.columns.length * .9;
        // A redrawn flight must not also be listed as no stair; one left to the sheet must be hidden.
        if (covered ? most(marked) : !most(c => marked(c) || stray?.(c.x, c.y))) {
          bad.push(`${slug} ${data.source.floor} flight ${k}: ${covered ? 'redrawn and marked' : 'painted'}`);
        }
      });
    }
  }
  assert.ok((drawn >= 10 || process.env.PACK) && !bad.length, `${drawn} drawn flights; ${bad.join(', ')}`);
});

test('Every authored stairwell stands in for a mined flight the app draws', async () => {
  const idle = [];
  let authored = 0;
  for (const slug of slugs) {
    const map = publishedMap(slug), stairs = blueprintStairs(map);
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    for (const data of pack.floors) {
      const index = map.floors.findIndex(floor => floor.name === data.source.floor);
      const project = packProjector(map, map.floors[index], slug, data.source);
      const wells = drawnFloor(map.floors[index], { slug, data }, project, map).stairwells;
      const used = new Set(stairs.map(stair => redrawn(stair, index, wells)));
      authored += wells.length;
      idle.push(...wells.filter(well => !used.has(well)).map(well => `${slug} ${data.source.floor} ${well.id}`));
    }
  }
  assert.ok((authored >= 6 || process.env.PACK) && !idle.length, `${authored} authored; never drawn: ${idle.join(', ')}`);
});

test('Floors beside the dressed one still leave out the cells their pack marks as no stair', () => {
  const map = synthetic();
  const open = packPhantoms(map, 'synthetic', [floorOf('1F', 2), { ...floorOf('B', 1), phantomStairs: undefined }]);
  const project = packProjector(map, map.floors[1], 'synthetic', floorOf('1F', 2).source);
  assert.equal(open[0], null);
  assert.equal(open[1](...project([70, 70])), true);
  assert.equal(open[1](...project([100, 40])), false);
});

test('No pack draws anything hung from a ceiling but strip lights, curved stairs, pods and the cargo arm', async () => {
  // Pinned by kind, not through `pendant`, so a new kind of hung lamp fails here until it is judged.
  const allowed = new Set(['ceilingLamp:1', 'curvedStair', 'exoPod', 'pipeRun']);
  const drawn = [];
  for (const slug of slugs) {
    const { default: pack } = await import(`${PACKS}${slug}/index.ts`);
    for (const data of pack.floors) for (const record of data.props) {
      if (record.mount !== 'ceiling' || pendant(record)) continue;
      const key = record.kind === 'ceilingLamp' ? `ceilingLamp:${(record.variant ?? 0) % 3}` : record.kind;
      if (!allowed.has(key)) drawn.push(`${slug}/${data.source.floor}/${record.id} (${key})`);
    }
  }
  assert.ok(drawn.length === 0, `hung and drawn: ${drawn.join(' ')}`);
});

test('Hung lamps are not drawn; strip fittings and the light pools stay', () => {
  assert.ok(pendant({ kind: 'hangingLamp', mount: 'ceiling' }) && pendant({ kind: 'ceilingLamp', mount: 'ceiling' }));
  assert.ok(pendant({ kind: 'ceilingLamp', mount: 'ceiling', variant: 2 }));
  assert.ok(!pendant({ kind: 'ceilingLamp', mount: 'ceiling', variant: 1 }) && !pendant({ kind: 'curvedStair', mount: 'ceiling' }));
  const map = synthetic(), base = floorOf('1F', 2), floor = map.floors[1];
  const hung = (id, variant) => ({ id, room: 'hall', kind: 'ceilingLamp', label: id, from: [100, 40], to: [105, 40], width: 5,
    height: 2.5, heightFrom: 'estimate', confidence: 'inferred', mount: 'ceiling', variant });
  const data = { ...base, props: [...base.props, hung('dome', 0), hung('strip', 1)] };
  const source = { slug: 'synthetic', data, builders }, texture = sheetTexture(data.source.size);
  const shading = prepareShading(map, floor, source, texture, 1);
  const scene = buildDetailedScene(map, 1, source, texture, shading, true);
  assert.deepEqual(['dome', 'strip'].map(id => scene.props.group.userData.detailProps.ids.includes(id)), [false, true]);
  assert.equal(data.lights.length, base.lights.length);
  scene.dispose();
  shading.dispose();
});

test('Cells a prop draws are hidden while the props show, and only then', async () => {
  const map = publishedMap('consulate');
  const { default: pack } = await import(`${PACKS}consulate/index.ts`);
  const builders = { ...COMMON_BUILDERS, ...pack.builders };
  const floors = pack.floors.filter(data => data.modelledStairs?.length);
  assert.ok(floors.length >= 2, 'the rotunda floors name their modelled cells');
  for (const data of floors) {
    const index = map.floors.findIndex(floor => floor.name === data.source.floor);
    const source = { slug: 'consulate', data, builders };
    const project = packProjector(map, map.floors[index], 'consulate', data.source);
    const polygon = data.modelledStairs[0];
    const centre = [0, 1].map(k => polygon.reduce((sum, p) => sum + p[k], 0) / polygon.length);
    for (const interior of [true, false]) {
      const shading = prepareShading(map, map.floors[index], source, sheetTexture(data.source.size), 4);
      const scene = buildDetailedScene(map, index, source, sheetTexture(data.source.size), shading, interior);
      assert.equal(Boolean(scene.phantomStair?.(...project(centre))), interior, `${data.source.floor}, props ${interior}`);
      scene.dispose();
      shading.dispose();
    }
  }
});

test('A record colour reaches the builder that draws it, common kinds included', () => {
  const map = synthetic(), data = floorOf('1F', 2), floor = map.floors[1];
  const project = packProjector(map, floor, 'synthetic', data.source);
  const tone = new THREE.Color('#ff00ff');
  const painted = (kind, color) => {
    const record = { ...data.props[0], kind, color };
    const built = buildProps({ ...data, props: [record], textiles: [] }, 0, project, builders);
    let found = false;
    built.group.traverse(object => {
      const colors = object.geometry?.getAttribute('color');
      for (let i = 0; colors && i < colors.count; i++) {
        if (Math.abs(colors.getX(i) - tone.r) + Math.abs(colors.getY(i) - tone.g) + Math.abs(colors.getZ(i) - tone.b) < 1e-4) found = true;
      }
    });
    built.dispose();
    return found;
  };
  for (const kind of ['table', 'sofa', 'armchair', 'car', 'cabinet']) {
    assert.equal(painted(kind, '#ff00ff'), true, `${kind} ignored the record colour`);
    assert.equal(painted(kind, undefined), false, kind);
  }
});

test('Only the lowest floor gets a solid base; floors above keep an open rim', () => {
  const map = synthetic();
  const covered = index => {
    const [name, sheet] = [['B', 1], ['1F', 2]][index];
    const data = floorOf(name, sheet), source = { slug: 'synthetic', data, builders };
    const shading = prepareShading(map, map.floors[index], source, sheetTexture(data.source.size), 4);
    const scene = buildDetailedScene(map, index, source, sheetTexture(data.source.size), shading, false);
    const probe = new THREE.Mesh(scene.plinth.mesh.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster(new THREE.Vector3(10, 5, map.floors[index].zBase + 2), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(probe).length > 0;
    probe.material.dispose();
    scene.dispose();
    shading.dispose();
    return hit;
  };
  assert.equal(covered(0), true, 'lowest floor');
  assert.equal(covered(1), false, 'upper floor');
});

test('Anything missing on a synthetic floor leaves the published view', () => {
  const map = synthetic(), data = floorOf('1F', 2), floor = map.floors[1];
  const source = { slug: 'synthetic', data, builders };
  assert.ok(prepareShading(map, floor, source, sheetTexture([199, 100]), 4) === null, 'wrong size');
  assert.ok(prepareShading(map, map.floors[0], source, sheetTexture([200, 100]), 4) === null, 'wrong floor');
  const shading = prepareShading(map, floor, source, sheetTexture([200, 100]), 4);
  const broken = { slug: 'synthetic', data, builders: { ...builders, syntheticBox() { throw Error('broken'); } } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.ok(buildDetailedScene(map, 1, broken, sheetTexture([200, 100]), shading, true) === null, 'a failed builder');
  } finally { console.warn = warn; }
  shading.dispose();
  assert.ok(blueprintStairs(map).length === 0);
});

// ---- The readiness gate. registry.ts needs Vite, so test the rule it delegates to. ------

test('A finished pack stays on the published view until ready.ts lists it', { skip: Boolean(process.env.PACK) }, () => {
  const modules = [...slugs, 'unlisted'].map(slug => `./${slug}/index.ts`);
  assert.deepEqual([...READY_PACKS].sort(), ['bank', 'border', 'calypso', 'chalet', 'clubhouse', 'coastline', 'consulate', 'fortress', 'kafe', 'kanal', 'lair', 'nighthaven', 'oregon', 'outback', 'villa'], 'adding a map is a deliberate change: update this with it');
  assert.equal(packOffered('chalet', modules), true);
  assert.equal(packOffered('unlisted', modules), false, 'a folder alone is not enough');
  assert.equal(packOffered('chalet', []), false, 'a listed map without a folder');
  previewPack('unlisted');
  assert.equal(packOffered('unlisted', modules), true, 'the capture page can opt in');
  // The one rule the stage and the Detailed control both read.
  const source = path => readFileSync(at(`../src/aim/${path}`), 'utf8');
  assert.match(source('theater/quality/maps/registry.ts'), /hasPack = \(map: string\) => packOffered\(map,/);
  assert.match(source('theater/quality/useDetailedScene.ts'), /wanted = [^\n]*hasPack\(slug\)/);
  assert.match(source('EngagementView.tsx'), /detailedOffered = [^\n]*hasPack\(stageMap\.map\)/);
  const app = ['theater/Theater3D.tsx', 'EngagementView.tsx', 'theater/quality/useDetailedScene.ts', 'theater/quality/maps/registry.ts'];
  assert.deepEqual(app.filter(path => source(path).includes('previewPack')), [], 'the app never previews a pack');
});
