import assert from 'node:assert/strict';
import test from 'node:test';
import { headingKind, headingSourceText, headshotLabel } from '../src/aim/format.ts';
import { engagements, overview } from '../src/aim/fixtures.ts';
import {
  applyPlotFilters, contactMarkerLabel, dartboardData, dartboardElimination, directionalSummaries, phaseClipping, phaseCounts, plotCoverageText,
  plotPointRead, selectPhaseMarkers,
} from '../src/aim/plot.ts';
import { headingRayStyle, pitchTelemetryLabel, samplePose } from '../src/aim/theater/sample.ts';
import {
  HEAD_RX, HEAD_RY, TORSO_DEPTH, plotPosition, silhouetteGeometry, silhouetteRegion,
} from '../src/aim/silhouette.ts';

const size = 320;
const height = Math.round(size * 1.08);
const cx = size / 2;
const cy = height * 0.48;
const scaleFor = (range) => (size / 2 - 38) / range;

test('the head is centred on the target origin and is one head-width wide at every range', () => {
  for (const range of [2, 4, 6]) {
    const scale = scaleFor(range);
    const { head } = silhouetteGeometry(cx, cy, scale);
    assert.equal(head.cx, cx);
    assert.equal(head.cy, cy);
    assert.ok(Math.abs(head.rx * 2 - scale) < 1e-9, `head width is one head-width at ±${range}`);
    assert.ok(Math.abs(head.ry - HEAD_RY * scale) < 1e-9);
    // The old fixed-pixel head sat 1, 2 and 3 head-widths above the origin at ranges 2, 4 and 6.
    assert.equal(plotPosition(cx, cy, scale, 0, 0).y, head.cy);
  }
});

test('head and torso rescale with the range selector', () => {
  const small = silhouetteGeometry(cx, cy, scaleFor(6));
  const large = silhouetteGeometry(cx, cy, scaleFor(2));
  assert.ok(Math.abs(large.head.rx / small.head.rx - 3) < 1e-9);
  assert.ok(Math.abs((large.bodyBottom - cy) / (small.bodyBottom - cy) - 3) < 1e-3);
  assert.ok(Math.abs((large.bodyBottom - cy) - TORSO_DEPTH * scaleFor(2)) < 0.01);
  assert.notEqual(large.headPath, small.headPath);
  assert.notEqual(large.bodyPath, small.bodyPath);
});

test('plot positions use right-positive, up-positive head-widths', () => {
  const scale = scaleFor(4);
  const p = plotPosition(cx, cy, scale, 1, 2);
  assert.ok(Math.abs(p.x - (cx + scale)) < 1e-9);
  assert.ok(Math.abs(p.y - (cy - 2 * scale)) < 1e-9);
});

test('region labels follow the head ellipse and the standing torso, below the head only', () => {
  assert.equal(silhouetteRegion(0, 0), 'head');
  assert.equal(silhouetteRegion(HEAD_RX * 0.99, 0), 'head');
  assert.equal(silhouetteRegion(HEAD_RX * 1.2, 0), 'outside');
  assert.equal(silhouetteRegion(0, HEAD_RY * 0.99), 'head');
  assert.equal(silhouetteRegion(0, 0.55), 'head');
  assert.equal(silhouetteRegion(0.75, -1.125), 'body');
  assert.equal(silhouetteRegion(0.9, -1.125), 'outside');
  assert.equal(silhouetteRegion(0, -2), 'body');
  assert.equal(silhouetteRegion(0, 2), 'outside');
  assert.equal(silhouetteRegion(0, -(TORSO_DEPTH + 0.5)), 'outside');
  assert.equal(silhouetteRegion(3, -2), 'outside');
  // ring 1 (one head-width out) is not a head zone
  assert.equal(silhouetteRegion(1, 0), 'outside');
});

test('heading labels give the record layout and acknowledge the view fallback', () => {
  for (const record of ['b803', 'b003', 'b807', 'bc03', 'b802', 'b002']) assert.equal(headingKind(record), 'body-layout');
  for (const record of ['b801', '3806', '38ab']) assert.equal(headingKind(record), 'view-layout');
  assert.equal(headingKind(null), 'unknown');
  assert.equal(headingSourceText('b803'), 'body-layout record b803 (may hold a view-rotation fallback)');
  assert.equal(headingSourceText('b801'), 'view-layout record b801');
  assert.equal(headingSourceText(undefined), 'heading (record unknown)');
  assert.equal(headshotLabel(true), 'kill feed: headshot');
  assert.equal(headshotLabel(false), 'kill feed: not a headshot');
  assert.match(headshotLabel(null), /unknown/);
});

test('target paper keeps in-range elimination markers when contact is off-scale or unpaired', () => {
  const kill = { horizontalErrorHead: 0.4, verticalErrorHead: -0.6 };
  const points = [
    { horizontalErrorHead: 7, verticalErrorHead: 0.2, kill },
    { horizontalErrorHead: null, verticalErrorHead: null, kill },
    { horizontalErrorHead: 0.2, verticalErrorHead: -0.3, kill: { ...kill, verticalErrorHead: 5 } },
    { horizontalErrorHead: 0.3, verticalErrorHead: -0.2, kill },
  ];
  const marks = selectPhaseMarkers(points, plotPointRead, { range: 4, needVertical: true, outside: 'omit' });
  assert.deepEqual(marks.contact.map((mark) => mark.item), [points[2], points[3]]);
  assert.deepEqual(marks.elimination.map((mark) => mark.item), [points[0], points[1], points[3]]);
  assert.deepEqual(marks.linked, [points[3]]);
  assert.deepEqual(phaseCounts(marks), { contact: 2, elimination: 3, both: 4 });
  assert.deepEqual(phaseClipping(points, 4), { contact: { inside: 2, outside: 1 }, elimination: { inside: 3, outside: 1 } });
  assert.equal(directionalSummaries(points, 1)[0].n, 3);
});

test('dartboard requires a gap-checked same-tick point on both axes modes', () => {
  const paired = {
    playerKilled: true, headshot: false, killPlotComputed: true, plotKillT: 1.33,
    plotKillHorizontalErrorHead: 0.4, plotKillVerticalErrorHead: 7, horizontalErrorKillHead: 9,
  };
  const rows = [
    { ...paired, killPlotComputed: undefined },
    { ...paired, plotKillVerticalErrorHead: null },
    { ...paired, plotKillHorizontalErrorHead: null },
    { ...paired, plotKillT: null },
    paired,
    { ...paired, playerKilled: false, headshot: true },
  ];
  assert.deepEqual(dartboardElimination(paired), { head: 0.4, vertical: 7, headshot: false });
  assert.equal(dartboardElimination(rows[5]).headshot, null);
  for (const needVertical of [true, false]) {
    const read = (row) => ({ contact: { head: 8, vertical: null }, kill: dartboardElimination(row) });
    const marks = selectPhaseMarkers(rows, read, { range: 6, needVertical, outside: 'pin' });
    assert.deepEqual(marks.elimination.map((mark) => mark.item), rows.slice(4));
    assert.equal(marks.measured.elimination, 2);
    assert.deepEqual(marks.beyond, needVertical ? { contact: 0, elimination: 2 } : { contact: 6, elimination: 0 });
    assert.deepEqual(marks.linked, needVertical ? [] : rows.slice(4));
  }
});

test('elimination coverage distinguishes legacy rows from checked rows with zero pairs', () => {
  const coverage = { total: 2, plotted: 1, missingHorizontal: 1, missingPaired: 0, killPlotted: 0 };
  assert.match(plotCoverageText({ ...coverage, killNotComputed: 2 }, 1, 1), /Elimination point not computed.*Use Index all saved matches/);
  assert.match(plotCoverageText({ ...coverage, killPlotted: undefined }, 1, 1), /Elimination point not computed/);
  assert.match(plotCoverageText({ ...coverage, killNotComputed: 0 }, 1, 1), /0 of 2 checked duels/);
  assert.match(plotCoverageText({ ...coverage, killNotComputed: 1 }, 1, 1), /0 of 1 checked duels.*not computed for 1 duel/);
});

test('dartboard includes an elimination-only fight and a markerless fight in checked coverage', () => {
  const eliminationOnly = { head: null, kill: { head: 0, vertical: 0 }, killComputed: true };
  const missingBoth = { head: null, kill: null, killComputed: true };
  const data = dartboardData([eliminationOnly, missingBoth], 6);
  assert.equal(data.fullFights, 1);
  assert.equal(data.horizontalFights, 1);
  assert.equal(data.checked, 2);
  assert.equal(data.full.elimination.length, 1);
  assert.equal(data.full.contact.length, 0);
  const opening = dartboardData([{ head: 0, vertical: 0.55 }, { head: 0.5, vertical: 0.55 }, { head: 1 }], 6);
  assert.equal(opening.insideHeadOutline, 1);
  assert.equal(opening.fullFights, 2);
  assert.equal(opening.horizontalFights, 3);
});

test('fallback marker labels name the fallback anchor instead of detected contact', () => {
  assert.equal(contactMarkerLabel('detected'), 'Looking at contact');
  assert.match(contactMarkerLabel('fallback'), /Heading 2 s before elimination.*no detected contact/);
});

test('fixtures only expose elimination pairs at supported elimination anchors', () => {
  for (const { engagement, window } of engagements.values()) {
    const { id, plotKillT, killPlotComputed, reasons } = engagement;
    assert.equal(killPlotComputed, true);
    if ([2, 4, 5].includes(id)) {
      assert.equal(dartboardElimination(engagement), null);
      assert.equal(engagement.horizontalErrorKillDeg, null);
      assert.equal(engagement.horizontalErrorKillHead, null);
      for (const [key, value] of Object.entries(engagement)) {
        if (key.startsWith('plotKill')) assert.equal(value, null, `fight ${id} ${key}`);
      }
      assert.ok(reasons.plotKillVerticalErrorHead);
    }
    if (plotKillT != null) {
      assert.notEqual(window.killT, null);
      assert.ok(window.killT - plotKillT >= 0 && window.killT - plotKillT <= 0.1 + 1e-9);
    }
  }
  for (const { kill, engagementId } of overview.plot.points) {
    if (kill) {
      const { window, engagement } = engagements.get(engagementId);
      assert.notEqual(window.killT, null);
      assert.equal(kill.t, engagement.plotKillT);
      assert.ok(window.killT - kill.t >= 0 && window.killT - kill.t <= 0.1 + 1e-9);
    }
  }
});

test('held yaw keeps its orange ray state while the HUD reports observed pitch', () => {
  const pose = samplePose([[1, 0, 0, 0, 10, null], [1.05, 0, 0, 0, null, 8]], 1.05, 0.15);
  assert.equal(pose.yawEvidence, 'held');
  assert.equal(pose.pitchEvidence, 'sample');
  assert.equal(headingRayStyle(pose), 'held-yaw');
  assert.match(pitchTelemetryLabel(pose), /Observed view pitch 8/);
  assert.equal(pitchTelemetryLabel({ ...pose, pitch: null, pitchEvidence: null }), 'Pitch unknown');
});

test('the 3D pitch-unknown line is distinct from the held-yaw line', () => {
  assert.equal(headingRayStyle({ yawGap: false, pitch: null }), 'unknown-pitch');
  assert.equal(headingRayStyle({ yawGap: true, pitch: null }), 'held-yaw');
  assert.equal(headingRayStyle({ yawGap: true, pitch: 8 }), 'held-yaw');
  assert.equal(headingRayStyle({ yawGap: false, pitch: 0 }), 'solid');
});

test('plot filters keep the elimination heading and headshot flag on the point', () => {
  const kill = { t: 12.4, horizontalErrorHead: 0.2, verticalErrorHead: -0.3, horizontalErrorDeg: 1, verticalErrorDeg: -1, yawSource: 'b803' };
  const base = {
    engagementId: 1, matchId: 'm', round: 1, clock: '1:00', t: 10, outcome: 'won', playerOp: 'Ash', enemyOp: 'Doc',
    side: 'Attack', distanceM: 6, distanceBand: '5-10 m', motion: 'moving', role: 'peeker', contactSource: 'detected',
    horizontalErrorHead: 1, verticalErrorHead: 1, horizontalErrorDeg: 1, verticalErrorDeg: 1, headshot: true, kill,
  };
  const [kept] = applyPlotFilters([base], { operator: '', side: '', distance: '', motion: '', role: '', source: 'detected' });
  assert.equal(kept.kill, kill);
  assert.equal(kept.headshot, true);
});
