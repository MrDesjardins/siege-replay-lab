import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bodyHeading, candidateStance, cleanStance, stanceAt, stanceFromValue, stanceText, stanceTitle,
  timedStance, STANCE_ANCHOR_HEIGHT, STANCE_GLYPH,
} from '../src/lib/stance.ts';
import { sampleTrack } from '../src/lib/trackPlayback.ts';

test('prone visuals survive sparse heading while seeks and stance boundaries stay deterministic', () => {
  const rows = [[5, 2], [9, null], [11, 2]];
  const headings = [[4, 80], [5.1, 90], [6, null], [7, 110], [8, null], [12, 70]];
  const at = time => bodyHeading(null, stanceAt(rows, time), time, headings, 1, 1.5);
  assert.equal(at(5), 80);
  assert.equal(at(6), 90);
  assert.equal(at(8.9), 110);
  assert.equal(at(6), 90);
  assert.equal(at(9), null);
  assert.equal(at(11.5), null);
  assert.equal(at(12), 70);
  assert.equal(bodyHeading(45, stanceAt(rows, 6), 6, headings, 1, 1.5), 45);
});

test('the shared resolver sorts, drops unsupported rows, and keeps the last value at one time', () => {
  const rows = [[4, 2], [1, 0], [2, 1], [2, 1], [3, 9], [0, 7], [5, 1]];
  assert.deepEqual(cleanStance(rows), [[1, 0], [2, 1], [4, 2], [5, 1]]);
  assert.deepEqual(cleanStance([]), []);
  assert.deepEqual(cleanStance(null), []);
});

test('stance is unknown before its first transition and holds the recorded state afterwards', () => {
  const rows = [[10, 0], [20, 1], [30, 2]];
  assert.equal(stanceAt(rows, 9.999), null);
  assert.equal(stanceAt(rows, 10).stance, 'standing');
  assert.equal(stanceAt(rows, 19.999).stance, 'standing');
  assert.equal(stanceAt(rows, 20).stance, 'crouched');
  assert.equal(stanceAt(rows, 99).stance, 'prone');
  assert.equal(stanceAt(rows, 25).ageS, 5);
  assert.equal(stanceAt(rows, Number.NaN), null);
  assert.equal(stanceAt(null, 20), null);
  assert.match(stanceText(stanceAt(rows, 20)), /candidate/);
});

test('malformed encodings are rejected while an explicit null boundary is kept', () => {
  const rows = [
    [true, 1], [2, true], ['3', 1], [4, '1'], [5, 1.5], [Number.NaN, 1], [null, 1],
    [6, null], [7, 1], [7, 2], [8, 2],
  ];
  assert.deepEqual(cleanStance(rows), [[6, null], [8, 2]]);
  assert.equal(stanceAt(rows, 6), null);
  assert.equal(stanceAt(rows, 7.5), null);
  assert.equal(stanceAt(rows, 8).stance, 'prone');
});

test('no stance is current at or after death, and millisecond bounds normalise', () => {
  const rows = [[45.9, 0]];
  assert.equal(stanceAt(rows, 45.9004).stance, 'standing');
  assert.equal(stanceAt(rows, 45.8994), null);
  assert.equal(stanceAt(rows, 50, 50), null);
  assert.equal(stanceAt(rows, 49.999, 50).stance, 'standing');
});

test('a decoded track with an explicit clockValidated false is never used', () => {
  assert.deepEqual(timedStance({ timed: [[1, 0]], clockValidated: false }), []);
  assert.deepEqual(timedStance({ timed: [[1, 0]], clockValidated: true }), [[1, 0]]);
  assert.deepEqual(timedStance({ timed: [[1, 0]] }), [[1, 0]]);
  assert.deepEqual(timedStance(null), []);
});

test('raw ticks and elapsed seconds resolve through the same rule', () => {
  const raw = [[769, 0], [3224, 1], [3927, 2]];
  assert.equal(stanceAt(raw, 3223).stance, 'standing');
  assert.equal(stanceAt(raw, 3927).stance, 'prone');
  const timed = [[3.5, 0], [33.8, 1], [45.9, 2]];
  assert.equal(stanceAt(timed, 33.8).stance, 'crouched');
});

test('an annotation value stays a separate, non-interpolated source', () => {
  assert.equal(stanceFromValue(0).stance, 'standing');
  assert.equal(stanceFromValue('prone').source, 'annotation');
  assert.equal(stanceFromValue('PRONE').stance, 'prone');
  assert.equal(stanceFromValue(null), null);
  assert.equal(stanceFromValue(undefined), null);
  assert.equal(stanceFromValue(true), null);
  assert.equal(stanceFromValue(7), null);
  assert.equal(candidateStance(1, 1, 1).source, 'candidate');
  const run = [
    { t: 1, x: 0, y: 0, stance: null },
    { t: 2, x: 1, y: 1, stance: 'crouched' },
  ];
  assert.equal(sampleTrack(run, 1).stance, null);
  assert.equal(sampleTrack(run, 2).stance, 'crouched');
  assert.equal(sampleTrack(run, 1.5).stance, null);
});

test('a held Live reading keeps its recorded time and a Custom hold is reported in raw ticks', () => {
  assert.equal(candidateStance(1, 10, 3).ageS, 7);
  assert.match(stanceText(candidateStance(1, 10, 3)), /held/);
  assert.equal(candidateStance(1, 10), null);
  assert.match(stanceTitle(stanceAt([[20, 1]], 240), 'raw_ticks'), /220 raw ticks/);
});

test('label anchors stay ordered without claiming an eye height', () => {
  assert.ok(STANCE_ANCHOR_HEIGHT.standing > STANCE_ANCHOR_HEIGHT.crouched);
  assert.ok(STANCE_ANCHOR_HEIGHT.crouched > STANCE_ANCHOR_HEIGHT.prone);
});

test('every stance has a glyph and a label', () => {
  for (const stance of ['standing', 'crouched', 'prone']) {
    assert.ok(STANCE_GLYPH[stance]);
  }
});
