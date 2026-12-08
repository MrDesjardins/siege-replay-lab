import assert from 'node:assert/strict';
import test from 'node:test';
import { engagements } from '../src/aim/fixtures.ts';
import { fightContext } from '../src/aim/theater/fightContext.ts';
import {
  bestAlignmentSample,
  classifyReference,
  coverageBands,
  distanceBand,
  headingTurnEvidence,
  overshootEvidence,
  referenceSubject,
} from '../src/aim/theater/evidence.ts';

const actor = (name, role, track, extra = {}) => ({ name, role, track, ...extra });

test('fight context returns several bounded, timestamped heading samples with height, support and setup', () => {
  const rows = [];
  for (let i = 0; i <= 15; i++) rows.push([8.4 + i / 10, 0, 0, 0, 170]);
  const detail = {
    engagement: { eventClass: 'duel', playerKilled: true, playerDied: false, enemyDeathT: 10 },
    window: { t0: 8.4, t1: 10.5, contactT: 8.6, killT: 10 },
    events: [],
    defensiveSetup: { x: 6, y: 0, roamDistanceM: 12 },
    actors: [
      actor('K', 'player', rows.map(([t]) => [t, 1, 0, 0, 0]), { team: 0 }),
      actor('V', 'enemy', rows, { team: 1, side: 'Defense' }),
      actor('T', 'teammate', rows.map(([t]) => [t, 8, 0, 0, 0]), { team: 1 }),
    ],
  };
  const context = fightContext(detail);
  assert.equal(context.samples.length, 3);
  assert.deepEqual(context.samples.map((s) => Number(s.time.toFixed(1))), [8.4, 8.6, 9.5]);
  assert.ok(context.samples.every((s) => s.time < 10));
  assert.ok(context.samples.every((s) => Math.abs(s.secondsBeforeAnchor - (10 - s.time)) < 1e-9));
  assert.ok(context.samples.every((s) => s.signedDegrees === -170 && s.absDegrees === 170));
  assert.ok(context.samples.every((s) => s.height === 0 && s.range > 0));
  assert.ok(context.samples.every((s) => s.support?.name === 'T' && s.support.distance === 8));
  assert.ok(context.samples.every((s) => s.supportTracked === 1 && s.supportEligible === 1));
  assert.ok(context.samples.every((s) => Math.abs(s.setupDistance - 6) < 1e-9 && s.roam === false));
  assert.equal(context.samples.filter((s) => s.peak).length, 1);
  assert.equal(context.peak.degrees, 170);
  assert.equal(context.peak.signedDegrees, -170);
});

test('coverage bands separate observed, interpolated, missing and cutoff evidence', () => {
  const track = [
    [0.0, 0, 0, 0, 0, null, true],
    [0.1, 1, 0, 0, 10, null, true],
    [0.2, null, null, null, null],
    [0.3, 2, 0, 0, 20, 5, false],
    [0.4, 3, 0, 0, 30, 6, true],
    [0.5, 4, 0, 0, null, 7, true],
  ];
  const report = coverageBands(track, 0, 0.6, 0.5);
  assert.deepEqual(report.position, [
    { a: 0, b: 0.1, kind: 'observed' },
    { a: 0.3, b: 0.4, kind: 'interpolated' },
    { a: 0.4, b: 0.5, kind: 'observed' },
  ]);
  assert.deepEqual(report.gaps, [[0.1, 0.3]]);
  assert.deepEqual(report.pitchTicks, [0.3, 0.4]);
  assert.deepEqual(report.yaw.map((span) => span.state), ['unknown', 'held']);
  assert.deepEqual(report.yawLive, [{ a: 0, b: 0.1 }, { a: 0.3, b: 0.4 }]);
  assert.equal(report.cutoff, 0.5);
  assert.equal(report.lastPosition, 0.5);

  const oldIndex = [[0, 0, 0, 0, 0], [0.1, 1, 0, 0, 10]];
  const old = coverageBands(oldIndex, 0, 0.2, null);
  assert.deepEqual(old.pitchTicks, []);
  assert.equal(old.cutoff, null);
  assert.deepEqual(old.position, [{ a: 0, b: 0.1, kind: 'unknown' }]);
});

test('coverage does not interpolate live pose or heading using rows after death', () => {
  const report = coverageBands([[0.1,0,0,0,10], [0.2,1,0,0,20], [0.3,2,0,0,30,5]], 0.1, 0.4, 0.25);
  assert.deepEqual(report.gaps, [[0.2, 0.25]]);
  assert.ok(report.yawLive.every(span => span.b <= 0.2));
  assert.deepEqual(report.pitchTicks, []);
});

test('fight brief keeps the actual heading peak when a nearby early row is deduplicated', () => {
  const detail = { engagement: { eventClass: 'duel', playerKilled: true, enemyDeathT: 0.2 },
    window: { t0: 0, t1: 0.3, contactT: 0, killT: 0.2 }, events: [], actors: [
      actor('K', 'player', [[0,1,0,0,0], [0.04,1,0,0,0], [0.1,1,0,0,0]], { team: 0 }),
      actor('V', 'enemy', [[0,0,0,0,15], [0.04,0,0,0,175], [0.1,0,0,0,25]], { team: 1 }),
    ] };
  assert.equal(fightContext(detail).samples.find(sample => sample.peak)?.time, 0.04);
});

test('best alignment keeps its signed value, exact bounded scope and seek time', () => {
  const best = bestAlignmentSample([[0, 15], [1, 4], [1.5, -3], [2, 5], [3, 1]], 2, 1);
  assert.deepEqual(best, { signedDeg: -3, absDeg: 3, time: 1.5, from: 1, to: 2, n: 3 });
  assert.equal(bestAlignmentSample([[3, 1]], 2, 0), null);
  assert.equal(bestAlignmentSample([[0, 4]], 2, 0, 2).from, 0);
});

test('peak heading turn reports the fastest adjacent observed yaw interval', () => {
  const track = [[0, 0, 0, 0, 0], [0.1, 0, 0, 0, 40], [0.2, 0, 0, 0, -40], [0.3, 0, 0, 0, null]];
  const turn = headingTurnEvidence(track, 0, 0.3);
  assert.equal(turn.degPerSecond, 800);
  assert.equal(turn.time, 0.2);
  assert.equal(turn.samples, 3);
  assert.equal(headingTurnEvidence([[0, 0, 0, 0, 1]], 0, 1), null);
});

test('overshoot is bounded, keeps its magnitude and timestamp, and stays unknown across a position gap', () => {
  const yaw = [[0, -20], [0.1, -10], [0.2, 10], [0.3, 5]];
  const distance = [[0, 6], [0.1, 6], [0.2, 6], [0.3, 6]];
  const measured = overshootEvidence(yaw, distance, 0, 0.3);
  assert.equal(measured.status, 'measured');
  assert.equal(measured.overshootDeg, 10);
  assert.equal(measured.time, 0.2);
  assert.equal(measured.over, true);
  assert.equal(measured.from, 0);
  assert.equal(measured.to, 0.3);

  const aligned = overshootEvidence([[0, 1], [0.1, 0]], distance, 0, 0.3);
  assert.equal(aligned.status, 'none');
  assert.match(aligned.reason, /already aligned/);

  const gap = overshootEvidence(yaw, [[0, 6], [0.1, null], [0.2, 6], [0.3, 6]], 0, 0.3);
  assert.equal(gap.status, 'unavailable');
  assert.match(gap.reason, /position gap/);
});

test('reference classification compares side, map, elevation, distance and contact provenance', () => {
  const base = {
    side: 'Defense', map: 'coastline', mapName: 'Coastline', elevationRel: 'same floor',
    distanceM: 7, distanceKind: '3d', eventClass: 'duel', contactSource: 'detected', excluded: false,
  };
  const compatible = classifyReference(base, { ...base, distanceM: 8.5 });
  assert.equal(compatible.compatible, true);
  assert.deepEqual(compatible.mismatches, []);
  assert.deepEqual(compatible.flags, { side: true, map: true, elevation: true, distance: true, contact: true });

  const mismatched = classifyReference(base, {
    ...base, side: 'Attack', map: 'bank', elevationRel: 'above', distanceM: 30, contactSource: 'fallback',
  });
  assert.equal(mismatched.compatible, false);
  assert.deepEqual(mismatched.mismatches, ['side', 'map', 'elevation', 'distance', 'contact']);

  const unknown = classifyReference(base, { ...base, side: null, distanceM: null, contactSource: null });
  assert.equal(unknown.flags.side, false);
  assert.equal(unknown.flags.distance, false);
  assert.equal(unknown.flags.contact, false);
  assert.match(unknown.notes.join(' '), /unavailable/);

  const excluded = classifyReference(base, { ...base, excluded: true });
  assert.equal(excluded.compatible, false);
  assert.match(excluded.notes.join(' '), /excluded from stats/);
  assert.equal(distanceBand(4.9), '0-5 m');
  assert.equal(distanceBand(10), '10-20 m');
  assert.equal(distanceBand(null), null);
});

test('stored fixture engagement exposes bounded sample evidence and honest coverage', () => {
  const duel = engagements.get(1);
  const best = bestAlignmentSample(duel.series.yawError, duel.window.killT, duel.window.t0);
  assert.equal(best.signedDeg, 1.2);
  assert.equal(best.time, 75.9);
  assert.equal(best.n, 4);
  assert.equal(best.from, 74);
  assert.equal(best.to, 76);

  const overshoot = overshootEvidence(duel.series.yawError, duel.series.distance, duel.window.contactT, duel.window.killT);
  assert.equal(overshoot.status, 'unavailable');
  assert.match(overshoot.reason, /fewer than two heading samples/);

  const player = duel.actors.find((a) => a.role === 'player');
  const coverage = coverageBands(player.track, duel.window.t0, duel.window.t1, null);
  assert.ok(coverage.gaps.length > 0);
  assert.ok(coverage.pitchTicks.length > 0);

  const reference = engagements.get(4);
  const compatibility = classifyReference(referenceSubject(duel), referenceSubject(reference));
  assert.equal(compatibility.compatible, false);
  assert.ok(compatibility.mismatches.includes('map'));
});

test('reference subject reads the current side and map from the engagement detail', () => {
  const detail = {
    engagement: { elevationRel: 'below', distanceM: 12, distanceKind: '3d', eventClass: 'duel', contactSource: 'detected', excluded: false },
    map: 'lair', mapName: 'Lair', actors: [{ role: 'player', side: 'Attack' }],
  };
  assert.deepEqual(referenceSubject(detail), {
    side: 'Attack', map: 'lair', mapName: 'Lair', elevationRel: 'below', distanceM: 12,
    distanceKind: '3d', eventClass: 'duel', confidence: undefined, contactSource: 'detected', excluded: false,
  });
});
