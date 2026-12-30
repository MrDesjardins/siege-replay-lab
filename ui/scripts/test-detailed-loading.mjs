// How Detailed floors are built: order, steps, cancellation, failure, disposal, and that the
// sliced build ends as the one-shot build. A synthetic two-floor map, no DOM and no GPU.
// Assert booleans, counts and short lists only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import * as THREE from 'three';
import { COMMON_BUILDERS } from '../src/aim/theater/quality/props/common/index.ts';
import { packProjector } from '../src/aim/theater/quality/props/build.ts';
import { buildDetailedScene, prepareShading, sceneSteps, sheetFloor } from '../src/aim/theater/quality/scene.ts';
import { propStages } from '../src/aim/theater/quality/stages.ts';
import { createFloorLoader } from '../src/aim/theater/quality/loader.ts';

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
const FLOORS = ['B', '1F', '2F'];
const synthetic = () => ({ schema: 1, map: 'synthetic', registration: { status: 'fitted' }, outside: [], caveats: [],
  floors: FLOORS.map((name, i) => published(name, i + 1, -3 + i * 3)) });

/** Sheet pixels: 10 px per metre, y down. */
const record = (id, kind, x, y, length, width, height, extra = {}) => ({ id, room: 'hall', kind, label: id,
  from: [x, y], to: [x + length, y], width, height, heightFrom: 'estimate', confidence: 'traced', mount: 'floor', ...extra });
const floorOf = (name, sheet, props) => ({
  source: { floor: name, sheet, image: `/blueprints/synthetic-${sheet}.jpg`, size: [200, 100], sha256: '' },
  rooms: { hall: rectangle(12, 12, 188, 88) },
  regions: [{ room: 'hall', finish: 'tile', grime: .2, polygon: rectangle(12, 12, 188, 88) }],
  walls: [{ room: 'hall', finish: 'brick' }],
  stains: [], textiles: [{ id: 'rug', room: 'hall', kind: 'plain', label: 'rug', polygon: rectangle(30, 50, 60, 70), layer: 0,
    confidence: 'traced' }],
  lights: [{ at: [100, 50], color: '#ffddaa', intensity: 1, radius: 3 }],
  stairwells: [], phantomWalls: [{ prop: 'hides-wall', a: [10, 1], b: [10, 6] }],
  modelledStairs: [rectangle(160, 20, 180, 40)],
  props,
});
const PROPS = [
  record('stool', 'stool', 30, 80, 4, 4, .5),
  record('table', 'table', 30, 20, 20, 8, .8),
  record('hides-wall', 'crate', 98, 30, 5, 5, .6),
  record('stair-model', 'crate', 165, 30, 5, 5, .5),
  record('locker', 'locker', 60, 20, 6, 4, 1.9, { replaces: ['published-locker'] }),
  record('locker-top', 'crate', 66, 20, 4, 4, .4, { replaces: ['published-locker'] }),
  record('chair', 'chair', 90, 70, 5, 5, .9),
];
const source = (name, sheet, props = PROPS, builders = COMMON_BUILDERS) =>
  ({ slug: 'synthetic', data: floorOf(name, sheet, props), builders });
const sheetTexture = () => new THREE.Texture({ width: 200, height: 100 });

/** A short fingerprint of everything a built scene draws. */
function fingerprint(scene) {
  const hash = createHash('sha256');
  const names = [];
  for (const object of [scene.props?.group, scene.flights?.built.group, scene.plinth.mesh].filter(Boolean)) {
    object.traverse(mesh => {
      if (!mesh.isMesh) return;
      names.push(mesh.name);
      hash.update(mesh.name);
      for (const attribute of [mesh.geometry.getIndex(), ...Object.values(mesh.geometry.attributes), mesh.instanceMatrix]) {
        if (attribute) hash.update(Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength));
      }
    });
  }
  hash.update(JSON.stringify([scene.props?.stats, [...scene.props?.replaced ?? []], scene.props?.phantoms, [...scene.strays.keys()]]));
  return { names, digest: hash.digest('hex').slice(0, 16) };
}

/** Counts what has been uploadable and then disposed. */
function watch(scene) {
  const held = new Set();
  for (const object of [scene.props?.group, scene.flights?.built.group, scene.plinth.mesh].filter(Boolean)) {
    object.traverse(mesh => {
      if (!mesh.isMesh) return;
      held.add(mesh.geometry);
      held.add(mesh.material);
    });
  }
  const gone = new Set();
  held.forEach(item => item.addEventListener('dispose', () => gone.add(item)));
  return { left: () => held.size - gone.size, size: held.size };
}

test('Furnishings arrive walls-and-stairs first, then large, then small, shared stand-ins together', () => {
  const map = synthetic(), floor = map.floors[1];
  const drawn = sheetFloor(map, floor, source('1F', 2), sheetTexture());
  const ids = propStages(drawn.data, drawn.data.props, drawn.project).map(list => list.map(entry => entry.id));
  assert.deepEqual(ids, [['hides-wall', 'stair-model'], ['table', 'locker', 'locker-top'], ['stool', 'chair']]);
});

test('A build shown in steps ends as the one-shot build', () => {
  const map = synthetic(), floor = map.floors[1], from = source('1F', 2), texture = sheetTexture();
  const shading = prepareShading(map, floor, from, texture, 1);
  const whole = buildDetailedScene(map, 1, from, texture, shading, true);
  const steps = sceneSteps(map, 1, from, texture, shading, true, { staged: () => true });
  const shown = [];
  let last;
  for (;;) {
    const next = steps.next();
    if (next.done) { last = next.value; break; }
    if (next.value) shown.push(next.value);
  }
  assert.deepEqual(shown.map(scene => scene.props.placed.map(entry => entry.record.id)), [
    ['hides-wall', 'stair-model'], ['table', 'hides-wall', 'stair-model', 'locker', 'locker-top']]);
  // Walls, stairs and lights do not change after the first step.
  assert.ok(shown.every(scene => scene.props.phantoms.length === 1 && scene.flights === last.flights
    && scene.plinth === last.plinth && scene.phantomStair === last.phantomStair && scene.shading === shading));
  // A published piece is only hidden once every part of its stand-in is there.
  assert.deepEqual(shown.map(scene => scene.props.replaced.has('published-locker')), [false, true]);
  assert.deepEqual(fingerprint(last), fingerprint(whole));
  for (const scene of shown) scene.dispose();
  last.dispose();
  whole.dispose();
  shading.dispose();
});

test('An abandoned build disposes what it had made', () => {
  // The lowest floor, whose plinth is one extruded block.
  const map = synthetic(), floor = map.floors[0], from = source('B', 1), texture = sheetTexture();
  const shading = prepareShading(map, floor, from, texture, 1);
  const steps = sceneSteps(map, 0, from, texture, shading, true);
  let plinths = 0;
  const release = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function () { if (this.type === 'ExtrudeGeometry') plinths++; release.call(this); };
  try {
    steps.next();
    steps.next();
    plinths = 0;
    steps.return(null);
    assert.ok(plinths > 0);
  } finally { THREE.BufferGeometry.prototype.dispose = release; }
  shading.dispose();
});

/** A loader whose slices run one build step per `tick`. */
function harness(sources, options = {}) {
  const map = synthetic();
  const turns = [], changes = [], asked = [], textures = [];
  const loader = createFloorLoader({
    map, sources, anisotropy: 1, budget: 0,
    sheet: async url => { asked.push(url); const texture = sheetTexture(); textures.push(texture); return options.noSheet?.(url) ? null : texture; },
    onChange: () => changes.push(loader.view(1, true)?.status),
    turn: background => {
      let resolve;
      const ready = new Promise(done => { resolve = done; });
      turns.push({ resolve, background });
      return { ready, hurry: () => resolve() };
    },
  });
  const settle = () => new Promise(done => setImmediate(done));
  const tick = async () => { await settle(); turns.shift()?.resolve(); await settle(); };
  const until = async (done, limit = 2000) => {
    for (let i = 0; i < limit; i++) { if (done()) return true; await tick(); }
    return false;
  };
  return { loader, turns, changes, asked, tick, until, settle, textures };
}
const three = (props, builders) => new Map(FLOORS.map((name, i) => [i, source(name, i + 1, props, builders)]));
const floor = (index, interior = true) => ({ index, interior });
const status = (loader, index, interior = true) => loader.view(index, interior)?.status;

test('The floor on stage is built first and in steps; the others follow in the given order, unstaged', async () => {
  const { loader, asked, turns, until, settle } = harness(three());
  loader.want(floor(1), [floor(2), floor(0)]);
  await settle();
  assert.equal(turns.at(-1).background, false);
  const seen = [];
  assert.ok(await until(() => {
    const view = loader.view(1, true);
    const count = view?.scene?.props.placed.length;
    if (count && !seen.includes(count)) seen.push(count);
    return view?.status === 'ready';
  }));
  assert.deepEqual(seen, [2, 5, 7]);
  assert.deepEqual(asked, ['/blueprints/synthetic-2.jpg'], 'the next floor has not fetched its sheet yet');
  await settle();
  assert.equal(turns.at(-1).background, true, 'the next floor waits for idle time');
  let partial = false;
  assert.ok(await until(() => {
    partial ||= Boolean(status(loader, 2) === 'loading' && loader.view(2, true).scene);
    return status(loader, 0) === 'ready';
  }));
  assert.ok(!partial && status(loader, 2) === 'ready');
  assert.deepEqual(asked, ['/blueprints/synthetic-2.jpg', '/blueprints/synthetic-3.jpg', '/blueprints/synthetic-1.jpg']);
  assert.equal(loader.busy, false);
  loader.dispose();
});

test('Switching floor drops the build in hand, leaves nothing of it and overtakes the queue', async () => {
  const { loader, until, tick } = harness(three());
  loader.want(floor(1), [floor(2), floor(0)]);
  assert.ok(await until(() => Boolean(loader.view(1, true)?.scene)));
  const partial = watch(loader.view(1, true).scene);
  loader.want(floor(0), [floor(1), floor(2)]);
  assert.equal(loader.view(1, true), undefined, 'a floor half built is not kept');
  loader.sweep();
  assert.ok(partial.size > 0);
  // Only the flights and plinth, shared with the abandoned build, and the step's own meshes.
  assert.equal(partial.left(), 0);
  assert.ok(await until(() => status(loader, 0) === 'ready'));
  assert.ok(status(loader, 2) !== 'ready', 'the floor asked for came before the queue');
  await tick();
  loader.dispose();
});

test('A floor already built in the background is there as soon as it is asked for; one in hand is taken over', async () => {
  const { loader, turns, until, settle } = harness(three());
  loader.want(floor(1), [floor(2), floor(0)]);
  assert.ok(await until(() => status(loader, 2) === 'ready'));
  assert.ok(await until(() => status(loader, 0) === 'loading' && turns.length > 0));
  loader.want(floor(2), [floor(1), floor(0)]);
  assert.equal(status(loader, 2), 'ready');
  loader.want(floor(0), [floor(1), floor(2)]);
  await settle();
  assert.equal(turns.at(-1).background, false, 'the build in hand moves to the front');
  assert.ok(await until(() => status(loader, 0) === 'ready'));
  loader.dispose();
});

test('A record failing in a late step takes the whole floor back and is not retried', async () => {
  const boom = { ...COMMON_BUILDERS, boom() { throw Error('late'); } };
  const { loader, until, asked } = harness(three([...PROPS, record('last', 'boom', 120, 70, 4, 4, .3)], boom));
  const warn = console.warn;
  console.warn = () => {};
  try {
    loader.want(floor(1), []);
    let meshes;
    assert.ok(await until(() => {
      const shown = loader.view(1, true)?.scene;
      if (shown) meshes ??= watch(shown);
      return status(loader, 1) === 'failed';
    }));
    assert.ok(meshes, 'earlier steps had been published');
    assert.equal(loader.view(1, true).scene, null);
    loader.sweep();
    assert.equal(meshes.left(), 0);
    loader.want(floor(1), []);
    assert.equal(status(loader, 1), 'failed');
    assert.equal(asked.length, 1);
  } finally { console.warn = warn; loader.dispose(); }
});

test('A sheet that does not arrive fails the floor until Detailed is chosen again', async () => {
  let down = true;
  const { loader, until, asked } = harness(three(), { noSheet: () => down });
  loader.want(floor(1), []);
  assert.ok(await until(() => status(loader, 1) === 'failed'));
  down = false;
  loader.stop();
  assert.equal(loader.view(1, true), undefined);
  loader.want(floor(1), []);
  assert.ok(await until(() => status(loader, 1) === 'ready'));
  assert.equal(asked.length, 2);
  loader.dispose();
});

test('Turning the props off shows the floor at once; disposal frees every floor and sheet and stops the work', async () => {
  const { loader, changes, turns, until, settle, textures } = harness(three());
  loader.want(floor(1), [floor(2), floor(0)]);
  assert.ok(await until(() => status(loader, 1) === 'ready'));
  const bare = loader.bare(1);
  assert.ok(bare && bare.props === null);
  const built = watch(loader.view(1, true).scene), empty = watch(bare);
  let sheets = 0;
  textures.forEach(texture => texture.addEventListener('dispose', () => sheets++));
  loader.dispose();
  assert.ok(built.size > 0 && built.left() === 0 && empty.left() === 0);
  assert.equal(sheets, textures.length);
  assert.equal(loader.busy, false);
  const before = changes.length;
  turns.splice(0).forEach(turn => turn.resolve());
  await settle();
  assert.equal(changes.length, before);
  // The same loader starts over after a remount.
  loader.want(floor(1), []);
  assert.ok(await until(() => status(loader, 1) === 'ready'));
  loader.dispose();
});

test('Resting floors give up GPU buffers and keep their materials', async () => {
  const { loader, until } = harness(three());
  loader.want(floor(1), [floor(2)]);
  assert.ok(await until(() => status(loader, 2) === 'ready'));
  const other = loader.view(2, true).scene, mesh = other.props.group.children[0];
  let buffers = 0, materials = 0;
  mesh.geometry.addEventListener('dispose', () => buffers++);
  mesh.material.addEventListener('dispose', () => materials++);
  loader.rest(floor(1));
  assert.deepEqual([buffers, materials], [1, 0]);
  loader.dispose();
});

// packProjector is what the loader's floors rest on: a wrong sheet must still fail closed.
test('A sheet of the wrong size fails the floor', async () => {
  const map = synthetic();
  assert.equal(packProjector(map, map.floors[1], 'synthetic', floorOf('1F', 2, []).source, [10, 10]), null);
});
