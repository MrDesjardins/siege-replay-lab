import assert from 'node:assert/strict';
import test from 'node:test';
import { boundedCursor, cursorForRound, normalizeCursor, usableInWindow } from '../src/lib/sharedCursor.ts';
import { PlaybackClock } from '../src/aim/theater/clock.ts';

test('a round cursor is a finite, non-negative elapsed time', () => {
  assert.equal(normalizeCursor(103.5), 103.5);
  assert.equal(normalizeCursor(0), 0);
  assert.equal(normalizeCursor(-1), null);
  assert.equal(normalizeCursor(Number.NaN), null);
  assert.equal(normalizeCursor(Infinity), null);
  assert.equal(normalizeCursor(null), null);
});

test('elapsed routes cannot publish a seek before verifying the round range or beyond its end', () => {
  assert.equal(boundedCursor(3, null), null);
  assert.equal(boundedCursor(260, 250), null);
  assert.equal(boundedCursor(250, 250), 250);
  assert.equal(boundedCursor(0, 250), 0);
});

test('a bounded view shows the cursor only when it is genuinely inside its window', () => {
  assert.deepEqual(usableInWindow(100, 98, 104), { kind: 'inside', t: 100 });
  assert.deepEqual(usableInWindow(98, 98, 104), { kind: 'inside', t: 98 });
  assert.deepEqual(usableInWindow(104, 98, 104), { kind: 'inside', t: 104 });
  // Outside either end reports the real window instead of clamping.
  assert.deepEqual(usableInWindow(111.5, 98, 104), { kind: 'outside', windowStart: 98, windowEnd: 104 });
  assert.deepEqual(usableInWindow(90, 98, 104), { kind: 'outside', windowStart: 98, windowEnd: 104 });
  // A missing, reversed or empty window cannot place the cursor.
  assert.equal(usableInWindow(100, null, 104).kind, 'outside');
  assert.equal(usableInWindow(100, 104, 98).kind, 'outside');
  assert.equal(usableInWindow(100, 104, 104).kind, 'outside');
  assert.equal(usableInWindow(null, 98, 104).kind, 'outside');
});

test('the shared cursor survives a view switch but cannot leak to another decoded round', () => {
  const round = { number: 1, fileRevision: 'abc' };
  const cursor = { round, t: 111.5 };
  assert.equal(cursorForRound(cursor, round), 111.5);
  assert.equal(cursorForRound(cursor, { number: 1, fileRevision: 'def' }), null);
  assert.equal(cursorForRound(cursor, { ...round }), null, 'an independent decode never inherits an old cursor');
  assert.equal(cursorForRound(cursor, undefined), null);
});

test('an encounter fallback never writes to the round cursor until a real seek or playback', () => {
  const clock = new PlaybackClock(217.488, 220.55, 218.988);
  const writes = [];
  const dispose = clock.subscribeTime(time => writes.push(time));
  clock.setSpeed(2);
  clock.setPlaying(false);
  assert.deepEqual(writes, []);
  clock.seek(218.988); // Explicitly confirming the fallback anchor is a seek.
  clock.setPlaying(true);
  clock.advance(0.05);
  clock.setPlaying(false);
  dispose();
  clock.seek(220);
  assert.deepEqual(writes, [218.988, 219.088]);
});
