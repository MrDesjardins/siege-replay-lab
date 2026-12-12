import assert from 'node:assert/strict';
import test from 'node:test';
import { focusAmount, focusFrame, MAX_STEP, MIN_FOCUS_HEIGHT, orbitPan, stepView } from '../src/roundRecap/camera.ts';
import { cinematicMove, cinematicSubject } from '../src/roundRecap/cinematicCamera.ts';
import { recapPoses } from '../src/roundRecap/model.ts';
import { Group, Mesh, MeshBasicMaterial } from 'three';
import { visibleRecapHit } from '../src/roundRecap/pivot.ts';

test('orbit keeps the panned center fixed through azimuth, tilt and centered zoom', () => {
  const origin = { pixels: [0, 0], zoom: 1, world: [0, 0, 0] };
  const panned = orbitPan(origin, [10, 0], 1, 0.5, 0, Math.PI / 4);
  assert.deepEqual(panned.world, [0, -5, 0]);
  const orbited = orbitPan(panned, [10, 0], 1, 0.5, Math.PI / 2, Math.PI / 3);
  assert.deepEqual(orbited.world, panned.world);
  const zoomed = orbitPan(orbited, [20, 0], 2, 0.25, Math.PI / 2, Math.PI / 3);
  assert.deepEqual(zoomed.world, panned.world);
  const pannedAgain = orbitPan(zoomed, [24, 0], 2, 0.25, Math.PI / 2, Math.PI / 3);
  assert.ok(Math.abs(pannedAgain.world[0] - 1) < 1e-9);
  assert.ok(Math.abs(pannedAgain.world[1] + 5) < 1e-9);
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

// Simulate the stage: ease toward each target for `seconds` at 60 fps and
// record the height of every frame.
function run(view, targets, fps = 60) {
  const heights = [];
  for (const [target, seconds] of targets) {
    for (let i = 0; i < seconds * fps; i++) { view = stepView(view, target, 1 / fps).view; heights.push(view.height); }
  }
  return { view, heights };
}

test('focused framing keeps room context and never exceeds the map view', () => {
  const close = focusFrame([[0, 0, 0], [1.5, 0.5, 0]], 16 / 9, 120);
  assert.ok(close.height >= MIN_FOCUS_HEIGHT, `two nearby players stay at least ${MIN_FOCUS_HEIGHT} m tall, got ${close.height}`);
  assert.deepEqual(close.center, [0.75, 0.25, 0]);
  // A portrait viewport widens the frame instead of cropping the players.
  assert.ok(focusFrame([[0, 0, 0]], 0.45, 120).height > close.height);
  assert.equal(focusFrame([[-200, 0, 0], [200, 0, 0]], 16 / 9, 120).height, 120);
  assert.equal(focusFrame([], 16 / 9, 120), null);
});

test('the camera eases between framings without snapping or overshooting', () => {
  const wide = { center: [0, 0, 0], height: 120 };
  const event = { center: [30, -10, 0], height: 24 };
  const first = stepView(null, event, 1 / 60);
  assert.equal(first.settled, true, 'the first frame snaps to its target');
  const { view, heights } = run(wide, [[event, 3]]);
  assert.deepEqual(view, event, 'settles exactly on the target');
  for (let i = 1; i < heights.length; i++) {
    assert.ok(heights[i] <= heights[i - 1] + 1e-9, 'zooming in is monotonic');
    assert.ok(heights[i - 1] / heights[i] < 1.05, `frame ${i} changes height by under 5%`);
  }
  assert.ok(heights.at(-1) >= event.height - 1e-9, 'never zooms past the target');
  // Half a second in, the camera is visibly on its way but not there yet.
  assert.ok(heights[29] < 80 && heights[29] > 26);
});

test('moving between two events never passes through the map view', () => {
  const a = { center: [0, 0, 0], height: 24 }, b = { center: [45, 20, 3], height: 26 };
  const { heights } = run(a, [[b, 2], [a, 2]]);
  assert.ok(Math.max(...heights) <= 26 + 1e-9, 'height stays between the two framings');
  assert.ok(Math.min(...heights) >= 24 - 1e-9);
});

test('a slow or hidden frame advances by at most one bounded step', () => {
  const from = { center: [0, 0, 0], height: 120 }, to = { center: [50, 0, 0], height: 24 };
  const late = stepView(from, to, 5).view;
  assert.deepEqual(late, stepView(from, to, MAX_STEP).view);
  assert.ok(late.height > 60, 'a 5 s stall does not jump to the target');
  assert.equal(stepView(from, to, 0).settled, true, 'export frames (dt 0) snap');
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
