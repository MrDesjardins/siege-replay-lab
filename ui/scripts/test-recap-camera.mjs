import assert from 'node:assert/strict';
import test from 'node:test';
import { floorOverviews, focusAmount, focusFrame, framingMoved, MIN_FOCUS_HEIGHT, viewHeightAtZoom } from '../src/roundRecap/camera.ts';
import { applyOrbitState, orbitState } from '../src/three/cameraOrbit.ts';
import { cinematicMove, cinematicSubject } from '../src/roundRecap/cinematicCamera.ts';
import { recapPoses } from '../src/roundRecap/model.ts';
import { Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { visibleRecapHit } from '../src/roundRecap/pivot.ts';

// Stand-in for camera-controls: records the commanded look-at and reports it as
// the current state, so its resulting orbit can be read back.
class StubControls {
  constructor(target, position) {
    this.target = new Vector3(...target);
    this.position = new Vector3(...position);
    this.calls = [];
  }
  getTarget(into) { return into.copy(this.target); }
  getPosition(into) { return into.copy(this.position); }
  setLookAt(px, py, pz, tx, ty, tz, animate) {
    this.calls.push({ position: [px, py, pz], target: [tx, ty, tz], animate });
    this.position.set(px, py, pz);
    this.target.set(tx, ty, tz);
    return Promise.resolve();
  }
}

const near = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} should be within ${epsilon} of ${expected}`);

test('single-floor fit includes visible players and walls, then releases old spawn positions', () => {
  const floors = [{ name: '1F', zMin: -1, zMax: 2 }, { name: '2F', zMin: 2, zMax: 5 }];
  const map = { floors: [{ name: '2F', zBase: 3, footprint: [[0, 0]], walls: [{ a: [0, -12], b: [20, 0] }] }] };
  const poses = [{ point: [-200, 300, 0] }, { point: [2, 18, 3] }, { point: [-10, 2, 3] }];
  const fit = floorOverviews(map, floors, 0, Math.PI / 6);
  assert.deepEqual(fit('2F', 1, 240, poses), { center: [5, 3, 3], height: 36 });
  assert.equal(fit('2F', .5, 240, poses).height, 72);
  assert.equal(fit('2F', 2, 240, poses).height, MIN_FOCUS_HEIGHT);
  assert.equal(fit('2F', .5, 60, poses).height, 60);
  assert.deepEqual(fit('2F', 1, 240, []), { center: [10, -6, 3], height: MIN_FOCUS_HEIGHT });
  assert.equal(fit('Roof', 1, 240, poses), null);
  assert.equal(fit('1F', 1, 240, poses), null);
  const turned = floorOverviews(map, floors, Math.PI / 2, Math.PI / 2)('2F', 2, 240, poses);
  near(turned.height, 36);
  near(turned.center[0], 5);
  near(turned.center[1], 3);
});

test('the closest visible map floor wins over hidden ancestors, fully faded surfaces and player tokens', () => {
  const map = new Group(), hiddenFloor = new Group(), nested = new Group();
  const hidden = new Mesh(), faded = new Mesh(undefined, new MeshBasicMaterial({ opacity: 0 })), visible = new Mesh();
  hiddenFloor.visible = false;
  nested.add(hidden);
  hiddenFloor.add(nested);
  map.add(hiddenFloor, faded, visible);
  const hits = [new Mesh(), hidden, faded, visible].map(object => ({ object }));
  assert.equal(visibleRecapHit(hits, map), hits[3]);
  assert.equal(visibleRecapHit(hits.slice(0, 3), map), undefined);
  map.visible = false;
  assert.equal(visibleRecapHit(hits, map), undefined);
});

test('a cinematic chapter selects the credited killer for either participant and requires the killer anchor', () => {
  const kill = { result: 'kill', actor: 'A', actorTeam: 0, target: 'B', targetTeam: 1, time: 91, actorPosition: [3, 6, 0] };
  for (const featured of ['A', 'B']) assert.deepEqual(cinematicSubject(kill, featured, []), { name: 'A', point: kill.actorPosition });
  assert.equal(cinematicSubject(kill, 'C', []), null);
  assert.equal(cinematicSubject({ ...kill, targetTeam: 0 }, 'B', []), null);
  assert.equal(cinematicSubject({ ...kill, time: null }, 'A', []), null);
  assert.equal(cinematicSubject({ ...kill, actorPosition: null }, 'B', [{ player: { name: 'A' }, point: [3, 6, 0] }]), null);
});

test('a positioning-only chapter can orbit a recorded pose but cannot bridge a track gap', () => {
  const recap = { players: [{ name: 'A', track: [[90, 3, 6, 0, null], [94, 4, 6, 0, null]] },
    { name: 'B', track: [[92, 8, 9, 0, null]] }], deaths: new Map() };
  assert.deepEqual(cinematicSubject(null, 'A', recapPoses(recap, 90, null)), { name: 'A', point: [3, 6, 0] });
  assert.equal(cinematicSubject(null, 'A', recapPoses(recap, 92, null)), null);
});

test('the shot holds a full close-up during the orbit and joins chapter boundaries at the same wide shot', () => {
  const wide = { center: 0, close: 0, yaw: 0, cutaway: 0 };
  assert.deepEqual(cinematicMove(0), wide);
  assert.deepEqual(cinematicMove(1), wide);
  const beforeOrbit = cinematicMove(0.62);
  const afterOrbit = cinematicMove(0.82);
  assert.equal(beforeOrbit.close, 1);
  assert.equal(afterOrbit.close, 1);
  assert.equal(afterOrbit.center, 1);
  assert.ok(afterOrbit.yaw - beforeOrbit.yaw > 0.6);
});

test('focused framing keeps room context and never exceeds the map view', () => {
  const close = focusFrame([[0, 0, 0], [1.5, 0.5, 0]], 16 / 9, 120);
  assert.ok(close.height >= MIN_FOCUS_HEIGHT, `two nearby players stay at least ${MIN_FOCUS_HEIGHT} m tall, got ${close.height}`);
  assert.deepEqual(close.center, [0.75, 0.25, 0]);
  // A portrait viewport widens the frame instead of cropping the players.
  assert.ok(focusFrame([[0, 0, 0]], 0.45, 120).height > close.height);
  assert.equal(focusFrame([[-200, 0, 0], [200, 0, 0]], 16 / 9, 120).height, 120);
  assert.equal(focusFrame([], 16 / 9, 120), null);
});

test('automatic framing re-frames a forced selection even when it repeats the last goal', () => {
  const goal = { center: [10, -4, 2], height: 26 };
  assert.equal(framingMoved(null, goal, false), true, 'the first frame always places the camera');
  assert.equal(framingMoved(goal, { ...goal }, false), false, 'an automatic seed at the same goal holds still');
  // A new selection must take over even when its target is unchanged.
  assert.equal(framingMoved(goal, { ...goal }, true), true);
  assert.equal(framingMoved(goal, { center: [10.01, -4, 2], height: 26 }, false), true, 'a moved target re-frames');
  assert.equal(framingMoved(goal, { center: [10, -4, 2], height: 27 }, false), true, 'a zoom change re-frames');
  assert.equal(framingMoved(goal, { center: [10.001, -4, 2], height: 26.005 }, false), false, 'sub-threshold noise holds');
});

test('a floor change keeps the current view height for its new framing target', () => {
  const wide = 120;
  const zoom = 5;
  const held = viewHeightAtZoom(wide, zoom);
  assert.equal(held, 24);
  assert.ok(Math.abs(wide / held - zoom) < 1e-9, 'the same zoom applies to the new floor target');
  assert.equal(viewHeightAtZoom(wide, 0), 120000);
});

test('orbit state reads the controls target, radius, elevation and azimuth', () => {
  const east = orbitState(new StubControls([5, 6, 7], [15, 6, 7]));
  assert.deepEqual(east.target.toArray(), [5, 6, 7]);
  near(east.radius, 10);
  near(east.elevation, 0);
  near(east.azimuth, 0);
  const overhead = orbitState(new StubControls([5, 6, 7], [5, 6, 17]));
  near(overhead.elevation, 90, 1e-6);
});

test('applying an orbit state keeps the target and radius and clamps elevation', async () => {
  const controls = new StubControls([0, 0, 0], [0, -10, 0]);
  await applyOrbitState(controls, { target: new Vector3(5, 6, 7), radius: 20, elevation: 30, azimuth: Math.PI / 4 }, true);
  const [call] = controls.calls;
  assert.deepEqual(call.target, [5, 6, 7]);
  assert.equal(call.animate, true);
  near(Math.hypot(...call.position.map((v, i) => v - call.target[i])), 20);
  const after = orbitState(controls);
  near(after.elevation, 30, 1e-6);
  near(after.azimuth, Math.PI / 4, 1e-6);
  await applyOrbitState(controls, { target: new Vector3(5, 6, 7), radius: 20, elevation: 120, azimuth: 0 }, false, 10);
  near(orbitState(controls).elevation, 89, 1e-6);
  await applyOrbitState(controls, { target: new Vector3(5, 6, 7), radius: 20, elevation: -20, azimuth: 0 }, false, 10);
  near(orbitState(controls).elevation, 10, 1e-6);
});

test('focus amount follows the camera height and tolerates degenerate spans', () => {
  assert.equal(focusAmount(120, 120, 24), 0);
  assert.equal(focusAmount(24, 120, 24), 1);
  const mid = focusAmount(Math.sqrt(120 * 24), 120, 24);
  assert.ok(Math.abs(mid - 0.5) < 1e-9);
  assert.equal(focusAmount(10, 120, 24), 1);
  assert.equal(focusAmount(119.9, 120, 119.95), 1);
  assert.ok(Number.isFinite(focusAmount(50, 120, 120)));
});
