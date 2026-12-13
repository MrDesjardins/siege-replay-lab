import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRecapRound, recapLife, recapPoses } from '../src/roundRecap/model.ts';
import { nativeLifeState } from '../src/lib/nativeTracks.ts';

// Saved Coastline R6 (match 9dd756bb7b9bef72): noSleep_rb6 is downed at 0 HP,
// revived, then dies; both players fall inside real 5 Hz track gaps while the
// replay decodes no down/revive events.
const noSleepTrack = [
  [151, 51.4, 41.5, 6.4, 90],
  [158.683, 51.6, 41.5, 6.4, 90],
  [164.511, 51.9, 41.6, 6.4, 92],
  [167.076, 51.9, 41.6, 6.4, 92],
  [169.501, 52.0, 41.6, 6.4, 92],
  [173.615, 52.1, 41.7, 6.4, 92],
  [181.419, 51.8, 41.6, 6.4, 92],
  [191.094, 51.8, 41.5, 6.4, 92],
];
const aliciaTrack = [
  [158.5, 54.7, 42.3, 6.4, 180],
  [163.107, 54.8, 42.3, 6.4, 180],
  [164.507, 54.81, 42.37, 6.4, 180],
  [167, 54.9, 42.4, 6.4, 180],
  [191.094, 54.81, 42.37, 6.4, 180],
];
const health = {
  noSleep_rb6: { scale: 110, samples: [
    [46.043, 110, 0, false], [151.28, 0, 72400, false],
    [163.186, 20, 61016, false], [191.094, 0, 34892, false],
  ] },
  aliciadakilla: { scale: 125, samples: [
    [46.043, 125, 0, false], [138.524, 91, 0, false], [138.919, 66, 0, false],
    [191.094, 4, 0, false], [202.343, 0, 0, false],
  ] },
  'KRAKEN-ENT': { scale: 110, samples: [[118.195, 64, 0, false], [144.553, 0, 0, false]] },
};
const nativeRound = {
  number: 6,
  durationSeconds: 206.11,
  players: [
    { name: 'noSleep_rb6', team: 1, side: 'Defense', operator: 'Sens' },
    { name: 'aliciadakilla', team: 1, side: 'Defense', operator: 'Doc' },
    { name: 'KRAKEN-ENT', team: 0, side: 'Attack', operator: 'Kapkan' },
  ],
  tracks: { noSleep_rb6: noSleepTrack, aliciadakilla: aliciaTrack, 'KRAKEN-ENT': [] },
  health,
  events: [
    { type: 'kill', t: 144.344, clock: '1:21', phase: 'action', killer: 'aliciadakilla',
      victim: 'KRAKEN-ENT', timestampSource: 'packet', packetBracketed: true,
      victimPos: [51.68, 34.39, 6.4] },
    { type: 'kill', t: 191.286, clock: '0:34', phase: 'action', killer: 'KRAKEN-ENT',
      victim: 'noSleep_rb6', timestampSource: 'packet', packetBracketed: true,
      victimPos: [51.23, 41.8, 7.01] },
  ],
};
const decoded = { number: 6, players: [], events: [] };

const model = buildRecapRound(decoded, nativeRound);
const pose = (time, name) => recapPoses(model, time, null).find(entry => entry.player.name === name);

test('both players stay represented inside their track gaps at t=160', () => {
  const noSleep = pose(160, 'noSleep_rb6');
  const alicia = pose(160, 'aliciadakilla');
  assert.ok(noSleep && alicia, 'neither living player is dropped');
  assert.equal(noSleep.ghost, true);
  assert.equal(alicia.ghost, true);
  assert.ok(Math.abs(noSleep.lastSeenAge - (160 - 158.683)) < 0.01);
  assert.ok(Math.abs(alicia.lastSeenAge - (160 - 158.5)) < 0.01);
  assert.equal(noSleep.life, 'downed');
  assert.equal(alicia.life, 'live');
  assert.deepEqual([noSleep.point[0], noSleep.point[1]], [51.6, 41.5]);
  assert.deepEqual([alicia.point[0], alicia.point[1]], [54.7, 42.3]);
});

test('at t=164.41 noSleep is a revived ghost and aliciadakilla is live', () => {
  const time = 164.41348;
  const noSleep = pose(time, 'noSleep_rb6');
  const alicia = pose(time, 'aliciadakilla');
  assert.ok(noSleep && alicia);
  assert.equal(noSleep.ghost, true);
  assert.ok(Math.abs(noSleep.lastSeenAge - (time - 158.683)) < 0.01);
  assert.equal(noSleep.life, 'revived');
  assert.equal(alicia.ghost, false);
  assert.equal(alicia.life, 'live');
  // The ghost is the last observed sample, never a bridge to 164.511.
  assert.deepEqual([noSleep.point[0], noSleep.point[1]], [51.6, 41.5]);
});

test('recapLife reads the 0 HP -> above-0 transition as downed then revived', () => {
  for (const time of [152, 160, 163.1]) {
    const life = recapLife(model, 'noSleep_rb6', time);
    assert.equal(life.state, 'downed', `t=${time}`);
    assert.equal(life.label, 'Downed (inferred)');
  }
  const revived = recapLife(model, 'noSleep_rb6', 164.41348);
  assert.equal(revived.state, 'revived');
  assert.match(revived.label, /Revived \(inferred\) at 2:43/);
  assert.equal(recapLife(model, 'aliciadakilla', 164.41348).state, 'live');
  assert.equal(recapLife(model, 'noSleep_rb6', 192).state, 'eliminated');
});

test('the Native 2D roster exposes the same inferred downed state without a death', () => {
  assert.equal(nativeLifeState(nativeRound, 'noSleep_rb6', 160).state, 'downed');
  const revived = nativeLifeState(nativeRound, 'noSleep_rb6', 164.41348);
  assert.equal(revived.state, 'live');
  assert.equal(revived.revivedAt, 163.186);
  assert.equal(revived.deathT, 191.286);
});
