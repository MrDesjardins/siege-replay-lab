import assert from 'node:assert/strict';
import test from 'node:test';
import { demoMap, engagements, fixtureMatch, fixtureOverview } from '../src/aim/fixtures.ts';
import { activeReplayEvent, eventContext, replayEvents } from '../src/aim/theater/events.ts';
import { alignMoment, comparisonMoment, createPlacementModel } from '../src/aim/theater/placement.ts';
import { liveSeries, measuredPose, sampleLivePose, samplePose, yawError } from '../src/aim/theater/sample.ts';
import { fightContext } from '../src/aim/theater/fightContext.ts';

test('fight context distinguishes a brief behind-heading sample from defender spacing', () => {
  const track = (x, yaw) => [[9.4, x, 0, 0, yaw], [9.5, x, 0, 0, yaw], [9.9, x, 0, 0, yaw], [10, x, 0, 0, yaw]];
  const detail = { engagement: { eventClass: 'duel', playerKilled: true, enemyDeathT: 10 },
    window: { t0: 9, t1: 10, killT: 10 }, events: [],
    defensiveSetup: { x: 6, y: 0, roamDistanceM: 15 }, actors: [
      { name: 'K', role: 'player', team: 0, track: track(1, 0) },
      { name: 'V', role: 'enemy', team: 1, side: 'Defense', track: track(0, 170) },
      { name: 'T', role: 'opponent', team: 1, track: track(8, 0) },
    ] };
  const found = fightContext(detail);
  assert.equal(found.peak.degrees, 170);
  assert.equal(found.nearest.name, 'T');
  assert.equal(found.nearest.distance, 8);
  assert.equal(found.setupDistance, 6);
  assert.equal(found.roam, false);
});

const actor = (name, role, track, deathT = null) => ({ name, role, track, deathT });
const detail = (player, enemy, window = { t0: 0, t1: .6, contactT: .1, killT: .6 }) => ({
  window, engagement: {}, actors: [player, enemy], events: [],
});

test('paired placement uses the API signs, preserves zero and treats missing axes independently', () => {
  const you = actor('you', 'player', [[0, 0, 0, 0, -20, -5], [.1, 0, 0, 0, 0, 0], [.2, 0, 0, 0, 180, 0]]);
  you.yawSources = ['b803', 'b801', 'b803'];
  const foe = actor('foe', 'enemy', [[0, 10, 0, 0, null, 3], [.1, 10, 0, 0, 180, null], [.2, 10, 0, 10, 180, 0]]);
  const model = createPlacementModel(detail(you, foe));
  assert.deepEqual(model.snapshot(0).readings.player, { horizontal: 20, vertical: -5, yawEvidence: 'sample', yawRecord: 'b803' });
  assert.equal(model.snapshot(0).readings.enemy.horizontal, null);
  assert.equal(model.snapshot(0).readings.enemy.vertical, 3);
  assert.equal(model.snapshot(.1).readings.player.horizontal, 0);
  assert.equal(model.snapshot(.1).readings.player.vertical, 0);
  assert.equal(model.snapshot(.1).readings.enemy.horizontal, 0);
  assert.equal(model.snapshot(.1).readings.enemy.vertical, null);
  assert.equal(model.snapshot(.2).readings.player.horizontal, 180);
  assert.equal(model.snapshot(.2).readings.player.vertical, -45);
  assert.equal(model.snapshot(.2).readings.enemy.vertical, 45);
});

test('pitch snaps both fighters and axes to one exact row; no pitch borrowing or interpolation', () => {
  const you = actor('you', 'player', [[0, 0, 0, 0, -20, null], [.04, 0, 0, 0, 15, 0], [.09, 0, 0, 0, 10, null]]);
  const foe = actor('foe', 'enemy', [[0, 10, 0, 0, 180, null], [.05, 10, 0, 0, 180, -10], [.09, 10, 0, 0, 180, null]]);
  const model = createPlacementModel(detail(you, foe));
  const t = model.moment(.03);
  assert.equal(t, .04);
  assert.equal(model.snapshot(t).readings.player.horizontal, -15);
  assert.equal(model.snapshot(t).readings.player.vertical, 0);
  assert.equal(model.snapshot(t).readings.enemy.vertical, null);
  assert.deepEqual(model.snapshot(t).positions, { player: 'unknown', enemy: 'interpolated' });
  assert.equal(model.moment(.05), .05);
  assert.equal(model.snapshot(.05).readings.player.vertical, null);
  assert.equal(model.snapshot(.05).readings.enemy.vertical, -10);
});

test('placement never extrapolates, crosses position gaps, or displays the final pose as live', () => {
  const you = actor('you', 'player', [[0, 0, 0, 0, 10, 0], [.04, null, null, null, null], [.08, 0, 0, 0, 20, 2], [.4, 0, 0, 0, 30, 3], [.6, 0, 0, 0, 35, 3]], .4);
  const foe = actor('foe', 'enemy', [[0, 10, 0, 0, 180], [.4, 10, 0, 0, 180], [.6, 10, 0, 0, 180]]);
  const model = createPlacementModel(detail(you, foe));
  assert.equal(model.moment(.025), .025);
  assert.equal(model.snapshot(.025).readings, null);
  assert.equal(model.moment(.39), .39);
  assert.equal(model.snapshot(.39).readings.player.vertical, null);
  assert.match(model.snapshot(.4).reason, /eliminated/);
  assert.equal(model.eliminationCutoff, .4);
  assert.equal(model.lastLiveBefore(.4), .08);
  assert.equal(model.snapshot(.6).readings, null);
  assert.equal(model.snapshot(-.01).readings, null);
  assert.equal(model.history().player.vertical.find(([t]) => t === .4)[1], null);
  assert.ok(model.history().player.vertical.some(([t, v]) => t > 0 && t < .08 && v === null));
});

test('yaw follows the shortest arc, with an explicit hold and no backward borrowing', () => {
  const turn = [[0, 0, 0, 0, 179], [.08, 1, 0, 0, -179], [.19, 1, 0, 0, null], [.24, 1, 0, 0, null], [.4, 1, 0, 0, 0]];
  assert.equal(samplePose(turn, .04).yaw, 180);
  assert.equal(samplePose(turn, .04).yawEvidence, 'interpolated');
  assert.equal(samplePose(turn, .08).yawEvidence, 'sample');
  assert.equal(samplePose(turn, .19).yawEvidence, 'held');
  // The last known yaw stays on screen, but no measurement uses it.
  assert.deepEqual([samplePose(turn, .24).yaw, samplePose(turn, .24).yawEvidence, samplePose(turn, .24).stale], [-179, 'held', true]);
  assert.equal(measuredPose(turn, .24, null, .15).yaw, null);
  assert.equal(yawError(samplePose(turn, .24), samplePose(turn, .08)), null);
  assert.equal(samplePose(turn, .40).yaw, 0);
  const sparse = [[0, 0, 0, 0, null], [.1, 0, 0, 0, 0]];
  assert.equal(samplePose(sparse, .09).yaw, null);
  const gap = [[0, 1, 2, 3, 4], [.7, 0, 0, 0, 5]];
  assert.equal(measuredPose(gap, .5, null), null);
  const held = samplePose(gap, .5);
  assert.deepEqual([held.x, held.y, held.z, held.yaw, held.positionEvidence, held.stale], [1, 2, 3, 4, 'held', true]);
  assert.equal(samplePose(gap, .8).positionEvidence, 'held');
  assert.equal(samplePose(gap, -.1), null);
  assert.equal(samplePose([[0, 1, 2, 3, 4, null, 'still'], [.1, 1, 2, 3, 4, null, true]], .05).positionEvidence, 'still');
  assert.equal(sampleLivePose([[0, 0, 0, 0, 0], [.1, 0, 0, 0, 90]], .04, .1).yawEvidence, 'held');
  assert.equal(measuredPose([[0, 0, 0, 0, 0], [.1, 0, 0, 0, 90]], .04, .09), null);
  // Rows after a death never reach back before it.
  assert.equal(sampleLivePose([[0, 0, 0, 0, 0], [.1, 9, 0, 0, 90]], .04, .09).x, 0);
});

test('placement adapts its heading gap to a sparse actor’s sampling rate', () => {
  const player = actor('A', 'player', [[0, 0, 0, 0, 0], [.2, 0, 0, 0, 40], [.4, 0, 0, 0, 80]]);
  const enemy = actor('B', 'enemy', [[0, 10, 0, 0, 180], [.2, 10, 0, 0, 180], [.4, 10, 0, 0, 180]]);
  const reading = createPlacementModel(detail(player, enemy)).snapshot(.17).readings.player;
  assert.equal(reading.horizontal, -34);
  assert.equal(reading.yawEvidence, 'interpolated');
});

test('an exact row reports observed, resampled or unknown XYZ separately from interpolation at playback', () => {
  const rows = [[1, 0, 0, 0, 0, null, true], [1.1, 1, 0, 0, 0, null, false], [1.2, 2, 0, 0, 0]];
  assert.equal(samplePose(rows, 1).positionEvidence, 'observed');
  assert.equal(samplePose(rows, 1.1).positionEvidence, 'resampled');
  assert.equal(samplePose(rows, 1.15).positionEvidence, 'interpolated');
  assert.equal(samplePose(rows, 1.2).positionEvidence, 'unknown');
});

test('reference alignment uses the selected anchor, reports missing or out-of-range data, and never clamps', () => {
  const a = { t0: 14, t1: 20, contactT: 16, killT: 19 };
  const b = { t0: 45, t1: 49, contactT: 48, killT: null };
  assert.deepEqual(alignMoment(a, b, 15, 'contact'), { state: 'in-range', time: 47, offset: -1 });
  assert.deepEqual(alignMoment(a, b, 18, 'contact'), { state: 'out-of-range', time: 50, offset: 2 });
  assert.equal(alignMoment(a, b, 18, 'elimination').state, 'missing-anchor');
  assert.equal(alignMoment(a, { ...b, killT: 48 }, 18, 'elimination').time, 47);
});

test('nearest reference pitch can select a shared offset without filling either encounter’s missing pitch', () => {
  const tracks = (offset, pitch) => detail(
    actor('A', 'player', [[offset, 0, 0, 0, 0], [offset + .04, 0, 0, 0, 0, pitch], [offset + .1, 0, 0, 0, 0]]),
    actor('B', 'enemy', [[offset, 10, 0, 0, 180], [offset + .1, 10, 0, 0, 180]]),
    { t0: offset, t1: offset + .1, contactT: offset, killT: null },
  );
  const a = createPlacementModel(tracks(0, null));
  const b = createPlacementModel(tracks(2, 0));
  const moment = comparisonMoment(a, b, .03, 'contact');
  assert.ok(Math.abs(moment - .04) < 1e-9);
  assert.equal(a.snapshot(moment).readings.player.vertical, null);
  const mapped = alignMoment(a.window, b.window, moment, 'contact');
  assert.equal(b.snapshot(mapped.time).readings.player.vertical, 0);
});

test('demo resolves same-match and cross-match perspectives with real selectable IDs', () => {
  assert.equal(fixtureOverview('demo-lantern').recent.length, 2);
  assert.equal(fixtureMatch('synthetic-01', 'demo-lantern').rounds[0].engagements[0].id, 3);
  assert.equal(fixtureMatch('synthetic-02', 'demo-lantern').rounds[0].engagements[0].id, 4);
  assert.ok(createPlacementModel(engagements.get(4)).history().player.vertical.every(([, v]) => v === null));
});

test('event provenance separates the elimination anchor from bracketed and extrapolated feed times', () => {
  const demo = engagements.get(1);
  const events = replayEvents(demo);
  assert.equal(events.find((e) => e.id === 'elimination').t, 76);
  assert.match(events.find((e) => e.t === 76.26).source, /bracketed/);
  assert.match(events.find((e) => e.t === 75.76).source, /extrapolated/);
  assert.equal(activeReplayEvent(events, null, 76).id, 'elimination');
  assert.equal(activeReplayEvent(events, 'feed-3', 76.26).kind, 'feed');
  assert.equal(activeReplayEvent(events, 'feed-3', 76.45), null);
  const plant = events.find((e) => e.label === 'Plant complete');
  assert.equal(plant.source, 'Inferred plant time · planter location unverified');
  for (const [timestampSource, label] of [['clock_reset', /round clock reset/], ['feed_clock', /Decoded feed clock/]]) {
    const withSource = { ...demo, events: demo.events.map((e) => e.type === 'plant' ? { ...e, timestampSource } : e) };
    assert.match(replayEvents(withSource).find((e) => e.label === 'Plant complete').source, label);
  }
  assert.equal(eventContext(demo, plant, demoMap).ghosts.length, 0);
  assert.equal(eventContext(demo, events.find((e) => e.t === 76.26), demoMap).ghosts.length, 0);
});

test('an exact event takes priority over a previously selected nearby event', () => {
  const events = [
    { id: 'contact', t: 1 }, { id: 'elimination', t: 1.05 }, { id: 'feed', t: 1.05 },
  ];
  assert.equal(activeReplayEvent(events, 'contact', 1.05).id, 'elimination');
  assert.equal(activeReplayEvent(events, 'feed', 1.05).id, 'feed');
});

test('reconciled outcome and actual feed timing are shown once for each perspective, including legacy duplicates', () => {
  const snapshots = [
    [{ t: .373, type: 'kill', killer: 'A', victim: 'B', headshot: true, packetT: .43, timestampSource: 'feed_clock', anchorMethod: 'victim_last_sample' }],
    [{ t: .373, type: 'kill', killer: 'A', victim: 'B', headshot: true, packetT: null, timestampSource: 'unknown' },
      { t: .43, type: 'death', victim: 'B', packetT: .43, timestampSource: 'feed_clock' }],
  ];
  for (const events of snapshots) for (const playerDied of [false, true]) {
    const a = actor('A', playerDied ? 'enemy' : 'player', [[.2, 0, 0, 0, 0], [.373, 1, 0, 0, 0, null, false]]);
    const b = actor('B', playerDied ? 'player' : 'enemy', [[.2, 10, 0, 0, 180], [.373, 10, 0, 0, null, null, true]], .373);
    const window = { t0: .2, t1: .6, contactT: null, killT: .373 };
    const stored = { ...detail(a, b, window), engagement: { playerDied, playerKilled: !playerDied }, events };
    const replay = replayEvents(stored);
    assert.deepEqual(replay.map((e) => [e.kind, e.t, e.description]), [
      ['kill', .373, 'A eliminated B · headshot result'], ['feed', .43, 'A eliminated B · headshot result'],
    ]);
    assert.match(replay[0].source, events.length === 1 ? /last observed pose/ : /Stored replay anchor/);
    assert.match(replay[1].source, /Decoded feed clock/);
    assert.deepEqual(eventContext(stored, replay[0], null).ghosts.map((g) => [g.name, g.positionEvidence]), [['B', 'observed'], ['A', 'resampled']]);
  }
});

test('even coincident times retain distinct anchor evidence and feed provenance', () => {
  const demo = engagements.get(1);
  const withAnchorMethod = (anchorMethod) => ({ ...demo, events: demo.events.map((ev) => ev.t === demo.window.killT
    ? { ...ev, anchorMethod, packetT: ev.t } : ev) });
  const observed = replayEvents(withAnchorMethod('victim_last_sample')).filter((ev) => ev.t === demo.window.killT);
  assert.match(observed.find((ev) => ev.kind === 'kill').source, /last observed pose/);
  assert.match(observed.find((ev) => ev.kind === 'feed').source, /bracketed/);
  const fallback = replayEvents(withAnchorMethod('kill_packet')).find((ev) => ev.id === 'elimination');
  assert.match(fallback.source, /no recent victim pose/);
});

test('a single legacy death keeps its stored anchor and separate feed time', () => {
  const { actors: [a, b], window } = engagements.get(1);
  const stored = { ...detail(a, { ...b, deathT: 76 }, window), engagement: { playerKilled: true },
    events: [{ t: 76.26, packetT: 76.26, type: 'death', victim: b.name, timestampSource: 'feed_clock' }] };
  const replay = replayEvents(stored).filter(({ kind }) => kind !== 'contact');
  assert.deepEqual(replay.map(({ kind, t }) => [kind, t]), [['kill', 76], ['feed', 76.26]]);
  assert.equal(replay[0].spatial.victim, b.name);
});

test('heading coverage gaps break the chart without discarding exact yaw values', () => {
  assert.deepEqual(liveSeries([[.1, 35], [.3, 10]], [[.05, .25]], null, true), [[.1, 35], [.2, null], [.3, 10]]);
});

test('a native off-grid bystander death row contributes to the event but never to a live pose at death', () => {
  const duel = engagements.get(1);
  const victim = actor('VioletMoth', 'opponent', [[75.301, 2, 0, 0, null, null, false],
    [75.501, 2, 0, 0, null, null, false], [75.7, 2.135, 0, 0, null, null, true]], 75.7);
  const stored = { ...duel, actors: duel.actors.map((a) => a.name === victim.name ? victim : a) };
  const event = replayEvents(stored).find((e) => e.t === 75.7);
  const ghost = eventContext(stored, event, null).ghosts.find((g) => g.name === victim.name);
  assert.deepEqual(ghost.position, [2.135, 0, 0]);
  assert.equal(ghost.positionEvidence, 'observed');
  assert.equal(sampleLivePose(victim.track, 75.7, victim.deathT), null);
  const thinnedWithoutTerminalRow = { ...stored, actors: stored.actors.map((a) => a === victim ? { ...a, track: a.track.slice(0, -1) } : a) };
  assert.deepEqual(eventContext(thinnedWithoutTerminalRow, event, null).missing, [victim.name]);
});

test('event ghosts use only paired gated positions, preserving floor and missing-actor evidence', () => {
  const demo = engagements.get(1);
  const crossFloor = replayEvents(demo).find((event) => event.t === 75.7);
  const context = eventContext(demo, crossFloor, demoMap);
  assert.deepEqual(context.ghosts.map((g) => [g.role, g.name, g.floor]), [['victim', 'VioletMoth', 0], ['killer', 'SilverWren', 1]]);
  const missing = { ...demo, actors: demo.actors.filter((a) => a.name !== 'SilverWren') };
  assert.deepEqual(eventContext(missing, crossFloor, null).missing, ['SilverWren']);
  const posthumous = { ...demo, actors: demo.actors.map((a) => a.name === 'SilverWren' ? { ...a, deathT: 75.6 } : a) };
  assert.equal(eventContext(posthumous, crossFloor, null).ghosts.length, 1);
  const missingAnchorPose = { ...demo, actors: demo.actors.map((a) => a.name === 'VioletMoth' ? { ...a, track: a.track.slice(0, 1) } : a) };
  assert.deepEqual(eventContext(missingAnchorPose, crossFloor, null).missing, ['VioletMoth']);
});

test('after an elimination, the last live placement is the latest paired tick before it', () => {
  const you = actor('you', 'player', [[0, 0, 0, 0, 0, 0], [.1, 0, 0, 0, 0, 0], [.2, 0, 0, 0, 0, 0], [.3, 0, 0, 0, 0, 0]]);
  const foe = actor('foe', 'enemy', [[0, 10, 0, 0, 180, 0], [.1, 10, 0, 0, 180, 0], [.2, 10, 0, 0, 180, 0]], .25);
  const model = createPlacementModel(detail(you, foe, { t0: 0, t1: .4, contactT: .1, killT: .25 }));
  assert.equal(model.snapshot(.3).readings, null);
  assert.equal(model.lastLiveBefore(.3), .2);
  assert.ok(model.snapshot(model.lastLiveBefore(.3)).readings);
  assert.equal(model.lastLiveBefore(.1), 0);
  assert.equal(model.lastLiveBefore(0), null);
});
