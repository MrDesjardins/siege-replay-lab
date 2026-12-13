import assert from 'node:assert/strict';
import test from 'node:test';
import { focusAmount, focusFrame, MIN_FOCUS_HEIGHT } from '../src/roundRecap/camera.ts';
import { cinematicMove, cinematicSubject } from '../src/roundRecap/cinematicCamera.ts';
import { recapPoses } from '../src/roundRecap/model.ts';
import { Group, Mesh, MeshBasicMaterial } from 'three';
import { visibleRecapHit } from '../src/roundRecap/pivot.ts';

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

test('focus amount follows the camera height and tolerates degenerate spans', () => {
  assert.equal(focusAmount(120, 120, 24), 0);
  assert.equal(focusAmount(24, 120, 24), 1);
  const mid = focusAmount(Math.sqrt(120 * 24), 120, 24);
  assert.ok(Math.abs(mid - 0.5) < 1e-9);
  assert.equal(focusAmount(10, 120, 24), 1);
  assert.equal(focusAmount(119.9, 120, 119.95), 1);
  assert.ok(Number.isFinite(focusAmount(50, 120, 120)));
});
