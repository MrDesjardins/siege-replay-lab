import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gadgetMotion, observationTicks, observedAt, operatorPosition, primaryOperator, sampleStep, splitRuns, POSITION_GAP, PITCH_GAP } from '../src/custom/observations.ts';

test('the operator figure interpolates dense samples and never crosses a gap or the track ends', () => {
  const positions = [[5, 1, 2, 4], [13, 3, 4, 6], [40, 5, 6, 7]];
  assert.deepEqual(operatorPosition(positions, 5), positions[0]);
  assert.deepEqual(operatorPosition(positions, 9), [9, 2, 3, 5]);
  assert.equal(operatorPosition(positions, 14), null);
  assert.equal(operatorPosition(positions, 4), null);
  assert.equal(operatorPosition(positions, 41), null);
  const candidate = {kind: 'operator', positions};
  const recorder = {kind: 'operator', recorder: true, positions};
  assert.equal(primaryOperator([candidate, recorder]), recorder);
  assert.equal(primaryOperator([candidate, {kind: 'operator', recorder: true, positions: []}]), candidate);
});

test('the operator disappears during a long observation gap while the gadget remains separately observable', () => {
  const operator = [[2892, 63, -27, 31], [2900, 63, -27, 31], [7183, 63, -27, 31]];
  const gadget = [[4114, 86, -23, 27], [4122, 87, -22, 27], [4130, 88, -21, 27]];
  assert.equal(observedAt(operator, 4122, POSITION_GAP), null);
  assert.deepEqual(observedAt(gadget, 4122, POSITION_GAP), gadget[1]);
  assert.deepEqual(splitRuns(operator, POSITION_GAP), [operator.slice(0, 2), operator.slice(2)]);
  assert.equal(observedAt(operator, 7184, POSITION_GAP), null);
});

test('observed pitch remains readable without position and steps do not fabricate samples', () => {
  const pitch = [[4599, 0], [4607, 2], [5471, 65]];
  assert.deepEqual(observedAt(pitch, 4603, PITCH_GAP), pitch[0]);
  assert.equal(observedAt(pitch, 5000, PITCH_GAP), null);
  assert.equal(observedAt([], 5471, POSITION_GAP), null);
  assert.deepEqual(observedAt(pitch, 5471, PITCH_GAP), pitch[2]);
  assert.equal(sampleStep(pitch.map(row => row[0]), 4607, 1), 5471);
  assert.equal(sampleStep(pitch.map(row => row[0]), 5471, -1), 4607);
});

test('gadget movement shortcuts exclude long gaps and do not mistake a vertical settle for driving', () => {
  assert.deepEqual(gadgetMotion([[15, 0, 0, 1], [23, 0, 0, 0],
    [4100, 100, 100, 0], [4108, 103, 104, 0], [4150, 200, 200, 0]]),
    [{ first: 4100, last: 4108, metres: 5 }]);
});

test('sample stepping includes stance-only transitions so every recorded change is inspectable', () => {
  const actors = [{
    kind: 'operator', positions: [[100, 1, 2, 3], [400, 1, 2, 3]], pitch: [[200, 5]],
    stance: [[769, 0], [3224, 1], [3927, 2]],
  }];
  assert.deepEqual(observationTicks(actors), [100, 200, 400, 769, 3224, 3927]);
  assert.equal(sampleStep(observationTicks(actors), 400, 1), 769);
  assert.equal(sampleStep(observationTicks(actors), 769, -1), 400);
});
