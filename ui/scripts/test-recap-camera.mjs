import assert from 'node:assert/strict';
import test from 'node:test';
import { cinematicMove, cinematicSubject } from '../src/roundRecap/cinematicCamera.ts';
import { recapPoses } from '../src/roundRecap/model.ts';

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
