import assert from 'node:assert/strict';
import test from 'node:test';
import { engagements } from '../src/aim/fixtures.ts';
import { fightContext } from '../src/aim/theater/fightContext.ts';
import {
  aimProgression,
  alignThresholdDeg,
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

// Observed horizontal heading series from a saved Clubhouse R1 duel (engagement 3229):
// contact 88.014 s, headshot elimination anchor 89.859 s, 16.7 m.
const CORRECTED_DUEL = [[86.635,55.36],[86.672,66.62],[86.71,67.02],[86.747,null],[86.785,null],[86.822,null],[86.86,null],[86.892,75.14],[86.919,80.4],[86.956,109.99],[86.994,134.65],[87.031,140.48],[87.069,null],[87.106,null],[87.144,null],[87.181,null],[87.218,null],[87.256,141.0],[87.293,150.91],[87.331,172.22],[87.368,-172.15],[87.401,-169.47],[87.433,null],[87.465,null],[87.497,null],[87.524,null],[87.556,null],[87.593,null],[87.626,-163.66],[87.658,-160.49],[87.69,-109.03],[87.727,-49.01],[87.765,-46.82],[87.802,null],[87.834,null],[87.867,null],[87.899,null],[87.936,-46.79],[87.974,-48.04],[88.011,-48.01],[88.049,-47.51],[88.086,-47.83],[88.118,-47.67],[88.15,-43.27],[88.183,-30.53],[88.215,-14.1],[88.247,5.16],[88.279,6.29],[88.477,3.78],[88.509,-0.83],[88.541,-1.77],[88.573,null],[88.6,null],[88.632,null],[88.665,null],[88.702,-2.23],[88.734,-2.06],[88.766,-1.8],[88.798,-1.61],[88.836,-1.44],[88.873,null],[88.911,-1.23],[88.948,null],[88.986,null],[89.056,null],[89.093,null],[89.131,null],[89.168,1.12],[89.205,0.91],[89.286,0.45],[89.318,0.27],[89.355,-0.83],[89.393,-1.58],[89.43,-2.07],[89.468,-2.25],[89.505,-2.19],[89.538,null],[89.57,-1.15],[89.602,null],[89.639,null],[89.677,0.46],[89.714,0.89],[89.752,0.93],[89.789,0.65],[89.821,0.23],[89.859,-0.26]];

test('aim progression separates a large opening offset from the corrected heading at the kill', () => {
  const live = CORRECTED_DUEL.filter(([t]) => t < 89.859);
  const p = aimProgression(live, 88.014, 89.859, 86.514, alignThresholdDeg(16.68));
  assert.equal(p.threshold, 2);
  assert.deepEqual(p.atStart, { t: 88.011, deg: -48.01 });
  assert.equal(Math.round(Math.abs(p.widestBefore.deg)), 172);
  assert.deepEqual(p.firstWithin, { t: 88.509, deg: -0.83 });
  assert.equal(p.gapBeforeWithinMs, 198);
  assert.equal(p.afterWithin.maxAbsDeg, 2.25);
  assert.ok(p.afterWithin.n >= 20);
  assert.deepEqual(p.last, { t: 89.821, deg: 0.23 });
});

test('aim progression reports no crossing and keeps gaps unfilled', () => {
  const p = aimProgression([[0, null], [1, 40], [1.5, 30], [2, 25]], 1, 2, 0, 2);
  assert.equal(p.firstWithin, null);
  assert.equal(p.afterWithin, null);
  assert.equal(p.gapBeforeWithinMs, null);
  assert.deepEqual(p.last, { t: 2, deg: 25 });
  assert.equal(aimProgression([[0, null]], 1, 2, 0, 2), null);
  // Last sample too far from the anchor is not reported as the kill-time heading.
  assert.equal(aimProgression([[1, 1], [1.2, 1]], 1, 2, 0, 2).last, null);
});
