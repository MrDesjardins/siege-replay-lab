import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildRecapRound, externalSeekPending, recapChapters, recapFrame,
  recapHighlightFrame, recapHighlightPlan, recapInitialSelection, recapLabelPolicy, recapPoses, recapTeamScore,
} from '../src/roundRecap/model.ts';
import { coachChapters, coachFrame, TEAMMATE_SECONDS, withAimCaption } from '../src/roundRecap/coachReel.ts';
import { planCoachChapters, summarizeRecapSelection } from '../src/roundRecap/plan.ts';
import { buildReelFrame, exportReelFrame, headingOnlyCamera, previewReelFrame } from '../src/roundRecap/reelFrame.ts';
import {
  REEL_CHAPTER_SECONDS, REEL_MAX_CHAPTERS, REEL_MAX_SECONDS, REEL_OUTRO_SECONDS, REEL_SLOW_RATE,
  REEL_PASS_EVENT_SECONDS, REEL_PASS_SECONDS, REEL_RAMP_SECONDS,
  REEL_TITLE_SECONDS, buildReelPlan, defaultReelSelection, povCoversReplay, rankReelChapters, rawPeakYaw,
  reelRateAt, reelReplayAt,
} from '../src/roundRecap/reelPlan.ts';
import { recapHeading } from '../src/lib/nativeTracks.ts';
import { inferRappelAt, mapRappelContext, RAPPEL_LABEL } from '../src/roundRecap/rappel.ts';
import { recapFloor, roundEnding } from '../src/roundRecap/model.ts';
import { avcConfigFromSample, recapFormatLabel, withInBandAvcConfig } from '../src/roundRecap/clip.ts';

const player = (name, teamIndex) => ({ name, teamIndex });
const entry = (kind, event_index, actor, target, seconds = null, clock = null) => ({ kind, event_index, actor, target, seconds, clock });
const packet = (type, feedIndex, t, killer, victim, extra = {}) => ({ type, feedIndex, t, killer, victim, ...extra });
const track = (...samples) => samples.map(([t, x]) => [t, x, 4, 2, null]);
const decoded = (events = []) => ({ number: 4, players: [player('A', 0), player('B', 1), player('C', 1)], events });
const native = (events = [], tracks = {}) => ({ number: 4, players: [], durationSeconds: 240, tracks, events });

test('coach export keeps vertical degrees unavailable without a same-tick value', () => {
  const chapter = { featured: 'A', event: { actor: 'A', target: 'B', time: 100 } };
  const fight = {
    playerKilled: true, enemy: 'B', t: 100, contactSource: 'detected', distanceM: 5,
    horizontalErrorDeg: 3, minAbsError2sDeg: 1, verticalErrorDeg: 7, plotVerticalErrorHead: 0.5,
  };
  const caption = (row) => withAimCaption(chapter, { rounds: [{ round: 4, engagements: [row] }] }, 4);
  assert.deepEqual(caption(fight).aim, { x: 3, y: null, distance: 5 });
  assert.equal(caption({ ...fight, plotVerticalErrorDeg: 0 }).aim.y, 0);
});

test('coaching includes a featured player’s death even if they also got a kill, and replays the lead-in twice', () => {
  const model = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105), entry('Kill', 1, 'C', 'A', 100)]), null);
  const chapters = coachChapters(model, 0);
  assert.deepEqual(chapters.map(c => [c.event.actor, c.event.target]), [['A', 'B'], ['C', 'A']]);
  const killer = coachFrame(chapters, TEAMMATE_SECONDS + 5);
  const victim = coachFrame(chapters, TEAMMATE_SECONDS + 9);
  assert.equal(killer.view, 'killer');
  assert.equal(victim.view, 'victim');
  assert.equal(killer.time, victim.time);
  assert.ok(victim.time < 125);
});

test('round reconciliation includes both teams and missing identities without double-counting kill/death pairs', () => {
  const feed = [entry('Kill', 0, 'A', 'B', 105), entry('Death', 1, 'B', null, 105),
    entry('Kill', 2, 'C', 'A', 103), entry('Kill', 3, null, null, null, '0:25'),
    entry('Death', 4, 'Unknown roster player', null), entry('DefuserDisableComplete', 5, 'C', null)];
  const events = [packet('kill', 0, 120, 'A', 'B'), packet('death', 1, 120, null, 'B'), packet('kill', 2, 122, 'C', 'A'),
    packet('kill', 3, null, null, null, { timestampSource: 'unknown' }), packet('death', 4, null, null, 'Unknown roster player')];
  const model = buildRecapRound(decoded(feed), native(events));
  assert.deepEqual(model.eliminations.map(e => [e.result, e.actor, e.target, e.actorTeam, e.targetTeam, e.time]), [
    ['kill', 'A', 'B', 0, 1, 120], ['kill', 'C', 'A', 1, 0, 122],
    ['kill', null, null, null, null, null], ['death', null, 'Unknown roster player', null, null, null],
  ]);
  assert.equal(model.events.at(-1).kind, 'DefuserDisableComplete');
});

test('a likely planter needs one living attacker continuously at the objective, independent of feed actor', () => {
  const samples = Array.from({length:36}, (_,i) => [193+i/5,1,2,0,null,'still']);
  const round = {...native([packet('plant', 1, 200, 'B', null, {timestampSource:'clock_reset'})]),
    durationSeconds:225, plantedDefuser:{x:1,y:2,z:0,observedAt:193,source:'plant_snapshot'},
    players:['A','B','C'].map(name=>({name,side:name==='B'?'Defense':'Attack'})), tracks:{A:samples,B:samples}};
  const build = tracks => buildRecapRound(decoded(), {...round,tracks}).likelyPlanter;
  assert.equal(build(round.tracks),'A');
  assert.equal(build({...round.tracks,C:samples}),undefined);
  assert.equal(build({A:samples.slice(0,-4)}),undefined);
  assert.equal(build({A:samples.map(row=>[...row.slice(0,5),'held'])}),undefined);
});

test('unindexed plant links to decoded feed; a reset without verified plant time cannot anchor post-plant kills', () => {
  const feed = [entry('DefuserPlantComplete', 7, 'A', null, 83, '1:23'), entry('Kill', 8, 'B', 'A', 43, '0:43')];
  const model = buildRecapRound(decoded(feed), native([packet('plant', undefined, 142, 'A', null, { label: 'DefuserPlantComplete' })]));
  assert.deepEqual(model.events.map(e => [e.kind, e.time]), [['DefuserPlantComplete', 142], ['Kill', 144]]);
  const missing = buildRecapRound(decoded([entry('DefuserPlantComplete', 7, 'A', null, 45), feed[1]]), null);
  assert.deepEqual(missing.events.map(e => e.time), [null, null]);
});

test('spatial anchors require known timing and do not hold positions across gaps or resurrect dead actors', () => {
  const trackA = track([98, 1], [99, 2], [100, 3], [101, 4], [102, 5]);
  const trackB = track([98, 10], [102, 11], [103, 12]);
  const trackC = track([99, 15], [100, 16], [101, 17], [102, 18]);
  const model = buildRecapRound(decoded(), native([
    packet('kill', 0, 100, 'A', 'B'), packet('death', 1, 101, null, 'C', { victimPos: [17, 4, 2], packetBracketed: false }),
  ], { A: trackA, B: trackB, C: trackC }));
  assert.deepEqual(model.eliminations.map(e => [e.actorPosition, e.targetPosition]), [[[3, 4, 2], null], [null, null]]);
  assert.deepEqual(recapPoses(model, 100, model.eliminations[0]).map(p => [p.player.name, p.result]), [['A', 'killer'], ['C', undefined]]);
  assert.deepEqual(recapPoses(model, 102, null).map(p => p.player.name), ['A', 'C']);
  assert.deepEqual(recapPoses(model, null, model.eliminations[1]), []);
});

test('recap poses carry candidate timed stance and stay unknown before the first transition', () => {
  const nativeRound = { ...native([], { A: track([100, 0], [101, 0], [102, 0]) }),
    stance: { A: { raw: [[20000, 1]], timed: [[101, 1]], clockValidated: true } } };
  const model = buildRecapRound(decoded(), nativeRound);
  assert.equal(recapPoses(model, 100.5, null)[0].stance, null);
  const resolved = recapPoses(model, 102, null)[0].stance;
  assert.equal(resolved.stance, 'crouched');
  assert.match(resolved.uncertainty, /labelled|labeled|footage/i);
});

test('a timed event with only victim position frames that evidence without borrowing a bystander for the attacker', () => {
  const model = buildRecapRound(decoded(), native([packet('kill', 0, 100, null, 'A', { victimPos: [1, 2, 3] })], { B: track([100, 7]) }));
  const [event] = model.eliminations;
  assert.equal(event.actorPosition, null);
  assert.deepEqual(event.targetPosition, [1, 2, 3]);
  assert.deepEqual(recapPoses(model, 100, event).map(p => [p.player.name, p.result]), [['A', 'victim'], ['B', undefined]]);
});

test('Recap keeps rejected native timing from becoming a countdown-derived cutoff after reconciliation', () => {
  const feed = decoded([entry('Kill', 0, 'A', 'B', 120, '2:00'), entry('Death', 1, 'B', null, 120, '2:00')]);
  const event = packet('kill', 0, 105, 'A', 'B', { timestampSource: 'packet', packetBracketed: false, victimPos: [1, 2, 3] });
  const model = buildRecapRound(feed, native([event]));
  assert.deepEqual(model.eliminations.map(({ clock, time, targetPosition }) => [clock, time, targetPosition]), [['2:00', null, null]]);
  assert.equal(model.deaths.has('B'), false);
  const supported = buildRecapRound(feed, native([{ ...event, packetBracketed: true }]));
  assert.equal(supported.deaths.get('B'), 105);
});

test('an extractor-reported missing event pose is not replaced with a full-round sample', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 0, 100, 'A', 'B', { killerPos: null, victimPos: null }),
  ], { A: track([100, 1]), B: track([100, 2]), C: track([100, 3]) }));
  const [event] = model.eliminations;
  assert.deepEqual([event.actorPosition, event.targetPosition], [null, null]);
  assert.deepEqual(recapPoses(model, 100, event).map(p => p.player.name), ['C']);
  assert.deepEqual(recapPoses(model, 100, null).map(p => p.player.name), ['A', 'C']);
});

test('highlights advance monotonically across close eliminations and append untimed cards in feed order', () => {
  const feed = [entry('Kill', 0, 'A', 'B', 125), entry('Death', 1, 'C', null), entry('Kill', 2, 'C', 'A', 124)];
  const events = buildRecapRound(decoded(feed), null).eliminations;
  const chapters = recapChapters(events);
  assert.deepEqual(chapters.map(chapter => chapter.event.target), ['B', 'A', 'C']);
  assert.equal(recapFrame(chapters, 0).time, 98.35);
  assert.equal(recapFrame(chapters, chapters[1].offset).time, 100);
  assert.equal(recapFrame(chapters, chapters[1].offset + 1).time, 101);
  assert.deepEqual([recapFrame(chapters, chapters[2].offset).time, recapFrame(chapters, 999).index], [null, 2]);
});

test('play highlights keeps a cue in place and bridges a gap at normal speed', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 0, 100, 'A', 'B'), packet('kill', 1, 125, 'C', 'A'),
    packet('kill', 2, 165, 'B', 'C'), packet('death', 3, null, null, 'D'),
  ]));
  const chapters = recapChapters(model.eliminations);
  const [, second] = model.eliminations;
  assert.equal(chapters.length, 4);

  // An exact selected chapter replays its own intentional lead-in.
  const selected = recapHighlightPlan(chapters, second.time, second);
  assert.equal(selected.bridge, null);
  assert.equal(selected.offset, chapters[1].offset);
  assert.equal(recapHighlightFrame(chapters, selected, 0).event, second);

  // A bare playhead inside a lead-in keeps the exact elapsed time.
  const leadTime = chapters[1].start + 0.4;
  const inside = recapHighlightPlan(chapters, leadTime, null);
  assert.equal(inside.bridge, null);
  assert.ok(Math.abs(recapHighlightFrame(chapters, inside, 0).time - leadTime) < 1e-6);

  // A playhead in a gap bridges forward at normal speed instead of skipping to
  // the next lead-in. The cue frame keeps its own elapsed time with no event.
  const cue = 110;
  const gap = recapHighlightPlan(chapters, cue, null);
  assert.deepEqual(gap.bridge, { from: cue, until: chapters[1].start });
  const last = chapters.at(-1);
  assert.ok(Math.abs(gap.duration - (chapters[1].start - cue + last.offset + last.duration - chapters[1].offset)) < 1e-6);
  const began = recapHighlightFrame(chapters, gap, 0);
  assert.deepEqual([began.time, began.event, began.bridging], [cue, null, true]);
  const mid = recapHighlightFrame(chapters, gap, 5);
  assert.deepEqual([mid.time, mid.event, mid.bridging], [cue + 5, null, true]);
  // The bridge hands off exactly at the next lead-in start, time continuous.
  const handoff = recapHighlightFrame(chapters, gap, gap.bridgeDuration);
  const beforeHandoff = recapHighlightFrame(chapters, gap, gap.bridgeDuration - 1e-6);
  assert.deepEqual([handoff.time, handoff.event, handoff.bridging], [chapters[1].start, second, false]);
  assert.ok(Math.abs(handoff.time - beforeHandoff.time) < 1e-3);
  // A selected non-chapter event (plant, locate) still starts at the next
  // chapter instead of bridging from its own time.
  const plant = { ...model.events[0], id: 'plant', time: cue, result: null };
  const selectedPlant = recapHighlightPlan(chapters, cue, plant);
  assert.deepEqual([selectedPlant.bridge, selectedPlant.offset], [null, chapters[1].offset]);

  // An explicit opening seek is continuous; an untouched opening and a finished pass start at the top.
  const opening = recapHighlightPlan(chapters, 20, null);
  assert.deepEqual(opening.bridge, { from: 20, until: chapters[0].start });
  assert.equal(recapHighlightFrame(chapters, opening, 0).time, 20);
  assert.equal(recapHighlightPlan(chapters, 20, null, false).bridge, null);
  const finished = recapHighlightPlan(chapters, 175, null);
  assert.deepEqual([finished.bridge, finished.offset], [null, chapters[0].offset]);
  // Untimed chapters still have a stable direct offset for an exact selection.
  const untimed = chapters.find(chapter => chapter.event.time === null);
  assert.equal(recapHighlightPlan(chapters, null, untimed.event).offset, untimed.offset);
});

test('recap chapter plan labels floors, gates unknown timing and summarizes the chosen export', () => {
  const floors = [{ name: '1F', zMin: 0, zMax: 8 }, { name: '2F', zMin: 8, zMax: 16 }];
  const chapters = [
    { featured: 'A', event: { id: 'a', result: 'kill', actor: 'A', target: 'B', time: 100, kind: 'Kill',
      actorPosition: [1, 2, 12], targetPosition: null }, caption: 'one' },
    { featured: 'C', event: { id: 'b', result: 'death', actor: null, target: 'C', time: null, kind: 'Death',
      actorPosition: null, targetPosition: [3, 4, 4] }, caption: 'two' },
    { featured: 'D', event: { id: 'c', result: 'death', actor: null, target: 'D', time: 90, kind: 'Death',
      actorPosition: null, targetPosition: null }, caption: 'three' },
  ];
  const plan = planCoachChapters(chapters, floors);
  assert.deepEqual(plan.map(item => [item.floor, item.usable, item.verifiedTime, item.located]), [
    ['2F', true, true, true], ['1F', false, false, true], [null, true, true, false],
  ]);
  assert.ok(plan[0].title.includes('A') && plan[0].title.includes('B'));
  assert.match(plan[1].reason, /No verified replay time/);
  const all = new Set(plan.map(item => item.key));
  const summary = summarizeRecapSelection(plan, all, 'MP4');
  assert.deepEqual([summary.count, summary.totalSeconds, summary.format, summary.withVerifiedTime, summary.withFloor],
    [2, 2 * REEL_CHAPTER_SECONDS + REEL_TITLE_SECONDS + REEL_OUTRO_SECONDS, 'MP4', 2, 1]);
  const none = summarizeRecapSelection(plan, new Set(), 'WebM');
  assert.equal(none.count, 0);
});

test('a mounted Team Recap applies an external seek once per revision', () => {
  // The plant chip moves the shared cursor; the recap only reads the cursor at
  // mount, so the seek revision must be what wakes the mounted component.
  assert.equal(externalSeekPending(0, null), false);
  assert.equal(externalSeekPending(0, { t: 120, revision: 1 }), true);
  assert.equal(externalSeekPending(1, { t: 120, revision: 1 }), false, 'a repeated revision is not re-applied');
  assert.equal(externalSeekPending(1, { t: 160, revision: 2 }), true);
});

test('a deep-linked event or playhead seeds the Team Recap selection', () => {
  const model = buildRecapRound(decoded([
    entry('Kill', 7, 'A', 'B', 105), entry('Kill', 8, 'C', 'A', 100),
  ]), null);
  const linkedEvent = recapInitialSelection(model, 7, 88);
  assert.equal(linkedEvent.event.sourceIndex, 7);
  assert.equal(linkedEvent.time, 88, 'explicit playhead is independent of the selected event');
  const linkedTime = recapInitialSelection(model, null, 88);
  assert.equal(linkedTime.event, null);
  assert.equal(linkedTime.time, 88);
  const untimed = recapInitialSelection(model, 999, Number.NaN);
  assert.equal(untimed.event, null);
  assert.equal(untimed.time, null);
});

test('a tracked body keeps its recorded yaw between 5 Hz samples instead of snapping east', () => {
  const samples = Array.from({ length: 11 }, (_, i) => [90 + i * 0.2, 2, 4, 2, 135]);
  const model = buildRecapRound(decoded(), native([], { A: samples }));
  const headings = Array.from({ length: 60 }, (_, i) => recapPoses(model, 90 + i / 30, null)[0].heading);
  assert.ok(headings.every(h => h === 135), JSON.stringify(headings));
  // Beyond the gap rule the yaw stays unknown rather than reaching across it.
  const gap = buildRecapRound(decoded(), native([], { A: [[90, 2, 4, 2, 135], [90.2, 2, 4, 2, null], [91.0, 2, 4, 2, null], [91.4, 2, 4, 2, null], [91.6, 2, 4, 2, null], [91.8, 2, 4, 2, null], [92, 2, 4, 2, null]] }));
  assert.equal(recapPoses(gap, 91.9, null)[0].heading, null);
  // Between two recorded yaws the body turns the short way round.
  const turning = buildRecapRound(decoded(), native([], { A: [[90, 2, 4, 2, 350], [90.2, 2, 4, 2, 10], [90.4, 2, 4, 2, 40]] }));
  assert.ok(Math.abs(recapPoses(turning, 90.1, null)[0].heading - 360) < 1e-6);
  assert.ok(Math.abs(recapPoses(turning, 90.3, null)[0].heading - 25) < 1e-6);
});

const reelConfig = { map: 'Bank', round: 4, score: 'Round score 3–1' };
const floors = [{ name: '1F', zMin: 0, zMax: 8 }, { name: '2F', zMin: 8, zMax: 16 }];
const planOf = (chapters, model, extra = {}) => buildReelPlan(chapters, model, reelConfig, { floors, headingView: true, ...extra });
const framesOf = (plan, model, fps = 30) => Array.from({ length: Math.ceil(plan.totalSeconds * fps) },
  (_, i) => buildReelFrame(plan, i / fps, model)).filter(Boolean);

test('preview and export share one deterministic reel plan and frame', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 2], killerPos: [2, 4, 2] }),
  ]));
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.', event: model.eliminations[0] }];
  const plan = planOf(chapters, model);
  const title = buildReelFrame(plan, 0, model);
  assert.equal(title.card, 'title');
  assert.equal(title.cinematic.mode, 'orbit');
  const shot = buildReelFrame(plan, REEL_TITLE_SECONDS + 0.5, model);
  assert.equal(shot.card, null);
  assert.equal(shot.chapter, 0);
  assert.equal(shot.cinematic.featured, 'A');
  assert.equal(shot.cinematic.mode, 'orbit');
  assert.match(shot.cameraLabel, /TOP-DOWN PLAN/);
  assert.deepEqual(shot.cinematic.planPoints.slice(0, 2), [[2, 4, 2], [8, 4, 2]]);
  assert.ok(shot.cinematic.progress >= 0 && shot.cinematic.progress <= 1);
  // The stage renders at the reel's own video seconds; the encoder reports
  // captured milliseconds. Compare those two entry points, not two calls of
  // the shared builder.
  for (const local of [0, 1.234, REEL_PASS_EVENT_SECONDS, 3.95, 7.9]) {
    const first = REEL_TITLE_SECONDS + local;
    const second = first + REEL_PASS_SECONDS;
    const preview = previewReelFrame(plan, first, model);
    const exported = exportReelFrame(plan, second * 1000, model);
    assert.ok(Math.abs(exported.time - preview.time) < 1e-9);
    assert.equal(exported.event, preview.event);
    assert.equal(exported.floorLabel, preview.floorLabel);
    assert.match(exported.cameraLabel, /3D ROOM CONTEXT/);
    assert.equal(exported.cinematic.planPoints, undefined);
    assert.deepEqual(exported.cinematic.roomPoints, preview.cinematic.planPoints);
    assert.deepEqual(exportReelFrame(plan, first * 1000, model), preview);
  }
});

test('the speed ramp slows across the elimination and keeps a fast approach and post-roll', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 2], killerPos: [2, 4, 2] }),
  ]));
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.', event: model.eliminations[0] }];
  const [shot] = planOf(chapters, model).shots;
  assert.equal(reelRateAt(0), 1);
  assert.equal(reelRateAt(2.4), 0);
  assert.ok(reelRateAt(1.9) <= 0.4 && reelRateAt(2.9) <= 0.4);
  assert.equal(reelRateAt(6.2), 1);
  assert.ok(shot.startReplay < 82 && shot.endReplay > 82);
  assert.equal(reelReplayAt(82, 2.4), 82);
  // Post-roll runs at 1.0x for at least 1.5 s of video.
  assert.ok(REEL_RAMP_SECONDS - (2.4 + 1.9) >= 1.5);
  // The encoded frames reach the recorded elimination itself.
  const frames = framesOf(planOf(chapters, model), model);
  assert.ok(frames.some(frame => frame.time !== null && Math.abs(frame.time - 82) < 1e-6));
});

test('the reel isolates the subject floor from frame 0 and labels cross-floor eliminations', () => {
  const cross = buildRecapRound(decoded(), native([
    packet('kill', 7, 82, 'A', 'B', { killerPos: [1, 1, 2], victimPos: [2, 2, 10] }),
  ]));
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Cross-floor.', event: cross.eliminations[0] }];
  const plan = planOf(chapters, cross);
  assert.deepEqual(plan.shots[0].floor, { label: '1F → 2F', subject: '1F', other: '2F', crossFloor: true });
  const first = buildReelFrame(plan, REEL_TITLE_SECONDS, cross);
  assert.deepEqual(first.cinematic.floors, { subject: '1F', other: '2F', crossFloor: true });
  assert.equal(first.floorLabel, '1F → 2F');

  const same = buildRecapRound(decoded(), native([
    packet('kill', 7, 82, 'A', 'B', { killerPos: [1, 1, 2], victimPos: [2, 2, 4] }),
  ]));
  const samePlan = planOf([{ featured: 'A', opponent: 'B', caption: 'Same floor.', event: same.eliminations[0] }], same);
  assert.deepEqual(samePlan.shots[0].floor, { label: '1F', subject: '1F', other: null, crossFloor: false });

  const unknown = buildRecapRound(decoded([entry('Kill', 7, 'A', 'B', 105)]), null);
  const unknownPlan = planOf([{ featured: 'A', opponent: 'B', caption: 'No position.', event: unknown.eliminations[0] }], unknown);
  assert.equal(unknownPlan.shots[0].floor.label, 'Floor unknown');
  assert.equal(unknownPlan.shots[0].floor.subject, null);
});

test('the 30 fps reel shows the recorded downed body at the elimination', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 2], killerPos: [2, 4, 2] }),
  ]));
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.', event: model.eliminations[0] }];
  const frames = framesOf(planOf(chapters, model), model);
  const downed = frames.filter(frame => recapPoses(model, frame.time, frame.event).some(pose => pose.result === 'victim'));
  // Each pass holds the recorded moment for a full second.
  assert.ok(downed.filter(frame => frame.cinematic.planPoints).length >= 30);
  assert.ok(downed.filter(frame => !frame.cinematic.planPoints).length >= 30);
  assert.ok(downed.every(frame => frame.cinematic.mode === 'orbit'));
  assert.ok(frames.some(frame => frame.time !== null && frame.time < 82));
  assert.ok(frames.some(frame => frame.time !== null && frame.time > 82));
});

test('the 3D pass uses killer POV when covered and slow, else victim POV, else orbit', () => {
  const fiveHz = (x, yaw = () => 90) => Array.from({ length: 101 }, (_, i) => {
    const t = 70 + i * 0.2;
    return [t, x, 4, 4, yaw(t)];
  });
  const event = packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 4], killerPos: [2, 4, 4] });
  const chapter = (model) => [{ featured: 'A', opponent: 'B', caption: 'Review the approach.', event: model.eliminations[0] }];

  const trackedModel = buildRecapRound(decoded(), native([event], { A: fiveHz(2), B: fiveHz(8) }));
  const defaultPlan = buildReelPlan(chapter(trackedModel), trackedModel, reelConfig, { floors });
  const room = previewReelFrame(defaultPlan, REEL_TITLE_SECONDS + REEL_PASS_SECONDS, trackedModel);
  assert.match(room.cameraLabel, /3D ROOM CONTEXT/);
  assert.equal(room.cinematic.pov, undefined);
  const tracked = planOf(chapter(trackedModel), trackedModel);
  assert.equal(tracked.shots[0].mode, 'killer');
  assert.equal(tracked.shots[0].povName, 'A');
  const trackedFrames = framesOf(tracked, trackedModel).filter(frame => frame.chapter !== null && !frame.cinematic.planPoints);
  assert.ok(trackedFrames.length > 0);
  assert.ok(trackedFrames.every(frame => frame.cinematic.pov), 'every frame of the shot uses POV');
  assert.equal(new Set(trackedFrames.map(frame => frame.cameraLabel)).size, 1);

  // The killer's yaw drops out for part of the shot: the camera falls to the
  // victim, who is covered until the elimination and then holds the last pose.
  const gappyModel = buildRecapRound(decoded(), native([event], {
    A: fiveHz(2, (t) => (t > 79.9 && t < 82.1 ? null : 90)), B: fiveHz(8),
  }));
  const gappy = planOf(chapter(gappyModel), gappyModel);
  assert.equal(gappy.shots[0].mode, 'victim');
  assert.equal(gappy.shots[0].povName, 'B');
  assert.equal(gappy.shots[0].frozenPov, true);
  const gappyFrames = framesOf(gappy, gappyModel).filter(frame => frame.chapter !== null && !frame.cinematic.planPoints);
  assert.ok(gappyFrames.every(frame => frame.cinematic.pov?.name === 'B'));
  assert.ok(gappyFrames.some(frame => /FROZEN AT ELIMINATION/.test(frame.cameraLabel)));

  // Both headings whip faster than the raw-yaw ceiling: the chapter stays an orbit.
  const fast = (x) => fiveHz(x, (t) => (Math.round(t * 5) % 2 ? 180 : 0));
  const fastModel = buildRecapRound(decoded(), native([event], { A: fast(2), B: fast(8) }));
  const fastPlan = planOf(chapter(fastModel), fastModel);
  assert.equal(fastPlan.shots[0].mode, 'orbit');
  assert.ok(rawPeakYaw(fast(2), fastPlan.shots[0].startReplay, fastPlan.shots[0].endReplay) > 240);
});

test('the yaw gate measures the bracket the renderer interpolates across', () => {
  // The last in-window instant is interpolated toward the first sample after
  // the window, so a sharp turn there still reaches the rendered frames.
  assert.ok(rawPeakYaw([[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [1.05, 0, 0, 0, 60]], 0, 1) > 1000);

  const event = packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 4], killerPos: [2, 4, 4] });
  const start = reelReplayAt(82, 0);
  const end = reelReplayAt(82, REEL_RAMP_SECONDS);
  const steadyThenWhip = (x) => {
    const out = [];
    for (let t = 70; t < end - 0.2; t += 0.2) out.push([t, x, 4, 4, 90]);
    out.push([end - 0.02, x, 4, 4, 90], [end + 0.05, x, 4, 4, 150]);
    return out;
  };
  const gapYaw = (x) => Array.from({ length: 101 }, (_, i) => {
    const t = 70 + i * 0.2;
    return [t, x, 4, 4, Math.round(t * 5) % 2 ? null : 90];
  });
  const model = buildRecapRound(decoded(), native([event], { A: steadyThenWhip(2), B: gapYaw(8) }));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Whip.', event: model.eliminations[0] }], model);
  // The old gate reported peak 0 here while the last rendered frames turned
  // over 600 deg/s, so it chose the killer POV.
  assert.ok(rawPeakYaw(steadyThenWhip(2), start, end) > 600);
  assert.equal(plan.shots[0].mode, 'orbit');
});

test('a held yaw is not coverage for a first-person camera', () => {
  const event = packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 4], killerPos: [2, 4, 4] });
  const gapYaw = (x) => Array.from({ length: 101 }, (_, i) => {
    const t = 70 + i * 0.2;
    return [t, x, 4, 4, Math.round(t * 5) % 2 ? null : 90];
  });
  const model = buildRecapRound(decoded(), native([event], { A: gapYaw(2), B: gapYaw(8) }));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Held.', event: model.eliminations[0] }], model);
  // Every other row drops its yaw. sampleAt would hold a neighbour's yaw, but
  // the renderer only turns between recorded yaw brackets, so no POV is safe.
  assert.equal(plan.shots[0].mode, 'orbit');
});

test('a POV window that ends inside a missing-yaw bracket is not covered', () => {
  // 5 Hz rows: the last in-window instant (85.0275) sits 27.5 ms after the
  // 85.0 row, so sampleAt called that neighbour yaw "observed" and the old
  // gate accepted the shot; the renderer still had no 85.2 yaw to interpolate
  // toward, so its final frames were a fallback heading.
  const eventT = 81.93;
  const end = reelReplayAt(eventT, REEL_RAMP_SECONDS);
  assert.ok(Math.abs(end - 85.0275) < 1e-6, `window end ${end}`);
  const killer = Array.from({ length: 101 }, (_, i) => {
    const t = 70 + i * 0.2;
    return [t, 2, 4, 4, Math.abs(t - 85.2) < 1e-9 ? null : 90];
  });
  assert.equal(povCoversReplay(killer, reelReplayAt(eventT, 0), end), false);
  const event = packet('kill', 7, eventT, 'A', 'B', { victimPos: [8, 4, 4], killerPos: [2, 4, 4] });
  const model = buildRecapRound(decoded(), native([event], { A: killer }));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Missing yaw.', event: model.eliminations[0] }], model);
  assert.equal(plan.shots[0].mode, 'orbit');
  const last = buildReelFrame(plan, REEL_TITLE_SECONDS + REEL_CHAPTER_SECONDS - 1e-9, model);
  assert.equal(last.cinematic.mode, 'orbit', 'the final frame never falls back to the borrowed yaw');
});

test('a missing yaw row hides a rendered 120 degree jump from the peak gate', () => {
  // Rows 85.0 = 90, 85.2 = missing, 85.4 = -30. The renderer holds 90 through
  // the missing bracket and snaps to -30 on the next 30 fps frame, but the old
  // gate measured peak 0 because both intervals touching the missing row were
  // skipped as unmeasurable.
  const killer = Array.from({ length: 12 }, (_, i) => {
    const t = 84 + i * 0.2;
    const yaw = Math.abs(t - 85.2) < 1e-9 ? null : Math.abs(t - 85.4) < 1e-9 ? -30 : 90;
    return [t, 2, 4, 4, yaw];
  });
  const held = recapHeading(killer, 85.3667);
  const snapped = recapHeading(killer, 85.4);
  assert.ok(Math.abs(snapped - held) >= 120, `rendered jump ${held} -> ${snapped}`);
  assert.equal(rawPeakYaw(killer, 84.8, 85.0275), null);
  assert.equal(povCoversReplay(killer, 84.8, 85.0275), false);
});

test('a frozen victim preview keeps the first-person camera caveats', () => {
  // The label appends "FROZEN AT ELIMINATION", so a suffix-only check dropped
  // the eye-height/level-pitch/visibility caveats while the export kept them.
  assert.equal(headingOnlyCamera('VICTIM VIEW · B · HEADING ONLY · FROZEN AT ELIMINATION'), true);
  assert.equal(headingOnlyCamera('KILLER VIEW · A · HEADING ONLY'), true);
  assert.equal(headingOnlyCamera('ROOM CONTEXT'), false);
  assert.equal(headingOnlyCamera(null), false);

  const event = packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 4], killerPos: [2, 4, 4] });
  const victim = Array.from({ length: 101 }, (_, i) => [70 + i * 0.2, 8, 4, 4, 90]);
  const model = buildRecapRound(decoded(), native([event], { B: victim }));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Freeze.', event: model.eliminations[0] }], model);
  const frozen = buildReelFrame(plan, REEL_TITLE_SECONDS + REEL_PASS_SECONDS + REEL_PASS_EVENT_SECONDS + 1.2, model);
  assert.match(frozen.cameraLabel, /FROZEN AT ELIMINATION/);
  assert.equal(headingOnlyCamera(frozen.cameraLabel), true);
});

test('a victim camera never borrows a sample after the elimination', () => {
  const eventT = 82;
  const event = packet('kill', 7, eventT, 'A', 'B', { victimPos: [8, 4, 4], killerPos: [2, 4, 4] });
  const killer = Array.from({ length: 101 }, (_, i) => {
    const t = 70 + i * 0.2;
    return [t, 2, 4, 4, Math.round(t * 5) % 2 ? null : 90];
  });
  const victim = [];
  for (let t = 70; t < eventT - 0.1; t += 0.2) victim.push([t, 8, 4, 4, 90]);
  // A 3 m, 60 deg sample just after the elimination sits inside the gap rule;
  // the old renderer interpolated toward it and borrowed both.
  victim.push([eventT + 0.05, 11, 7, 4, 150]);
  const model = buildRecapRound(decoded(), native([event], { A: killer, B: victim }));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Freeze.', event: model.eliminations[0] }], model);
  assert.equal(plan.shots[0].mode, 'victim');
  assert.equal(plan.shots[0].povName, 'B');
  const atElimination = buildReelFrame(plan, REEL_TITLE_SECONDS + REEL_PASS_SECONDS + REEL_PASS_EVENT_SECONDS, model);
  const after = buildReelFrame(plan, REEL_TITLE_SECONDS + REEL_PASS_SECONDS + REEL_PASS_EVENT_SECONDS + 1.2, model);
  for (const frame of [atElimination, after]) {
    assert.deepEqual(frame.cinematic.pov.point, [8, 4, 4]);
    assert.ok(Math.abs(frame.cinematic.pov.yaw - Math.PI / 2) < 1e-9);
  }
  assert.ok(atElimination.time !== null && atElimination.time <= eventT);
  // Replay time keeps advancing, but the victim camera stays on the last
  // recorded pre-death pose.
  assert.ok(after.time !== null && after.time > eventT);
  assert.equal(after.cinematic.pov.frozen, true);
});

test('the default reel keeps at most six moments, kills and cross-floor first, within the recording limit', () => {
  const packets = Array.from({ length: 8 }, (_, i) => packet('kill', i, 100 + i * 5, 'A', `B${i}`,
    { killerPos: [1, 1, 2], victimPos: [2, 2, i % 2 ? 10 : 4] }));
  const model = buildRecapRound(decoded(), native(packets));
  const chapters = model.eliminations.map(event => ({ featured: 'A', opponent: event.target ?? undefined, caption: 'Review.', event }));
  const keys = defaultReelSelection(chapters, model, floors);
  assert.equal(keys.size, REEL_MAX_CHAPTERS);
  const chosen = chapters.filter((_, i) => keys.has(`${i}:A:${chapters[i].event.id}`));
  assert.equal(chosen.length, REEL_MAX_CHAPTERS);
  // The four cross-floor kills outrank the same-floor kills.
  assert.equal(chosen.filter(chapter => recapFloor(chapter.event.actorPosition, floors) !== recapFloor(chapter.event.targetPosition, floors)).length, 4);
  const plan = planOf(chosen, model);
  assert.equal(plan.totalSeconds, REEL_TITLE_SECONDS + REEL_MAX_CHAPTERS * REEL_CHAPTER_SECONDS + REEL_OUTRO_SECONDS);
  assert.ok(plan.totalSeconds <= REEL_MAX_SECONDS);
  const ranked = rankReelChapters(chapters, model, floors);
  assert.ok(ranked.every(entry => entry.chapter.event.result === 'kill'));
});

test('the reel opens on a title card and closes on a recorded-positions outro', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 0, 100, 'A', 'B', { killerPos: [1, 1, 2], victimPos: [2, 2, 2] }),
  ]));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Review.', event: model.eliminations[0] }], model);
  assert.equal(plan.totalSeconds, REEL_TITLE_SECONDS + REEL_CHAPTER_SECONDS + REEL_OUTRO_SECONDS);
  assert.equal(buildReelFrame(plan, 0, model).card, 'title');
  assert.equal(buildReelFrame(plan, plan.totalSeconds - 0.01, model).card, 'outro');
  assert.equal(buildReelFrame(plan, plan.totalSeconds - 0.01, model).chapter, null);
});

test('rappel inference accepts the Kafe descent and rejects walking, standing and far geometry', () => {
  const descent = Array.from({ length: 26 }, (_, i) => {
    const t = 118.3 + i * 0.2;
    const z = i < 13 ? 12.4 - (i / 12) * 0.97 : 11.43 + ((i - 13) / 12) * 0.13;
    return [t, 7.6, 7.18, z, 90];
  });
  const kafe = { floors: [{ name: '3F', zMin: 7.9, zMax: 12.1, base: 8.9 }], walls: [{ a: [6.8, 6], b: [6.8, 9] }] };
  const reading = inferRappelAt(descent, 121, kafe, 'Attack');
  assert.equal(reading?.label, RAPPEL_LABEL);
  assert.ok(reading.until - reading.since >= 1.5);
  // Far from any wall when geometry exists: not a rappel.
  assert.equal(inferRappelAt(descent, 121, { ...kafe, walls: [{ a: [3.8, 6], b: [3.8, 9] }] }), null);
  // Walking up stairs moves horizontally too fast.
  const walking = Array.from({ length: 26 }, (_, i) => [118.3 + i * 0.2, 7.6 + i * 0.5, 7.18, 8.9 + i * 0.2, 90]);
  assert.equal(inferRappelAt(walking, 121, { floors: kafe.floors }), null);
  // Standing still on a floor is not high enough and does not move vertically.
  const standing = Array.from({ length: 26 }, (_, i) => [118.3 + i * 0.2, 7.6, 7.18, 8.95, 90]);
  assert.equal(inferRappelAt(standing, 121, { floors: kafe.floors }), null);

  // The reel marks the chapter at the recorded death time.
  const model = buildRecapRound(decoded(), native([
    packet('kill', 0, 124.182, 'A', 'B', { killerPos: [7.6, 7.18, 11.43], victimPos: [6, 7.18, 8.9] }),
  ], { A: descent, B: [[118, 6, 7.18, 8.9, 0], [125, 6, 7.18, 8.9, 0]] }));
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Died on rappel.', event: model.eliminations[0] }],
    model, { rappel: kafe });
  assert.equal(plan.shots[0].rappel?.label, RAPPEL_LABEL);
});

test('Chalet stair pause does not produce a rappel cue in Recap or the reel', () => {
  const asset = path => JSON.parse(readFileSync(new URL(`../../research/map3d/${path}`, import.meta.url), 'utf8'));
  const context = mapRappelContext({ ...asset('chalet.json'), stairs: asset('stairs/chalet.json') });
  // Rounded 5 Hz samples from Chalet R6, joecho4a, build 10050079.
  const pause = [[156.11, -0.44, -26.02, -1.07], [156.71, -0.44, -26.02, -1.04],
    [156.94, -0.44, -26.02, -1.03], [157.11, -0.44, -26.02, -1.02],
    [157.35, -0.44, -26.02, -1.02], [157.51, -0.45, -26, -1.02],
    [157.74, -0.49, -25.91, -1.05], [157.93, -0.52, -25.82, -1.07],
    [158.12, -0.55, -25.73, -1.09], [158.31, -0.60, -25.67, -1.13], [158.51, -0.69, -25.65, -1.19]];
  const time = 158.44434;
  assert.equal(inferRappelAt(pause, time, context), null);
  // The rounded pause lasts 1.4 s. Extend it by one cache interval and omit
  // wall evidence to exercise both exclusions independently.
  const extendedPause = [[155.91, ...pause[0].slice(1)], ...pause];
  const withoutStairs = { floors: context.floors };
  assert.equal(inferRappelAt(extendedPause, time, withoutStairs)?.label, RAPPEL_LABEL);
  assert.equal(inferRappelAt(extendedPause, time, withoutStairs, 'Defense'), null);
  assert.equal(inferRappelAt(extendedPause, time, { ...context, walls: [] }, 'Attack'), null);
  const model = buildRecapRound(decoded(), native([
    packet('kill', 0, time, 'A', 'B', { killerPos: [-0.66, -25.66, -1.17], victimPos: [-2, -25.7, -1] }),
  ], { A: extendedPause }));
  const actor = model.players.find(player => player.name === 'A');
  actor.side = 'Defense';
  assert.equal(recapPoses(model, time, model.eliminations[0], withoutStairs).find(p => p.player === actor)?.rappel, null);
  const plan = planOf([{ featured: 'A', opponent: 'B', caption: 'Review.', event: model.eliminations[0] }],
    model, { rappel: withoutStairs });
  assert.equal(plan.shots[0].rappel, null);
});

test('preview and export caption both actors at the frame time before elimination', () => {
  const model = buildRecapRound(decoded(), null);
  model.players.find(player => player.name === 'A').stance = [[90, 0], [99.9, 2]];
  model.players.find(player => player.name === 'B').stance = [[90, 1]];
  model.deaths.set('B', 100);
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.',
    event: { actor: 'A', target: 'B', time: 100 } }];
  const plan = planOf(chapters, model);
  const lead = buildReelFrame(plan, REEL_TITLE_SECONDS + 0.5, model);
  assert.ok(lead.time < 99.9);
  assert.match(lead.caption, /A: Standing · candidate · held/);
  assert.match(lead.caption, /B: Crouched · candidate · held/);
  const elimination = buildReelFrame(plan, REEL_TITLE_SECONDS + REEL_PASS_EVENT_SECONDS, model);
  assert.ok(elimination.time >= 99.9);
  assert.match(elimination.caption, /A: Prone · candidate/);
  // The renderer draws `frame.caption` directly; it has no separate hold timer.
  // Every frame of the chapter therefore carries caption text to draw.
  const chapterFrames = framesOf(plan, model).filter(frame => frame.chapter === 0);
  assert.ok(chapterFrames.length >= 30 * REEL_CHAPTER_SECONDS - 2);
  assert.ok(chapterFrames.every(frame => typeof frame.caption === 'string' && frame.caption.length > 0));
});

test('the MP4 header is rebuilt from the keyframe’s own SPS and PPS', () => {
  // First sample of an Edge (Microsoft H.264 Encoder) team recap that Windows
  // Media Player refused: its avcC repeated each parameter set's header byte.
  const hex = (text) => Uint8Array.from(text.match(/../g), (byte) => parseInt(byte, 16));
  const sps = hex('6742c01f95b014016e840000030004000003 00f03682211b80'.replace(/ /g, ''));
  const pps = hex('68ca8f20');
  const nal = (bytes) => [0, 0, 0, bytes.length, ...bytes];
  const sample = Uint8Array.from([...nal([0x09, 0x10]), ...nal(sps), ...nal(pps), ...nal([0x65, 0x88, 0x84, 0x00])]);
  const avcC = avcConfigFromSample(sample);
  assert.deepEqual([...avcC], [1, 0x42, 0xc0, 0x1f, 0xff, 0xe1, 0, 25, ...sps, 1, 0, 4, ...pps]);
  assert.equal(avcConfigFromSample(Uint8Array.from(nal([0x65, 0x88]))), null);
  assert.equal(avcConfigFromSample(Uint8Array.from([0, 0, 0, 9, 0x67])), null);

  const broken = hex('01 42 c0 1f ff e1 00 1a 67'.replace(/ /g, ''));
  const chunk = (type) => ({ type, byteLength: sample.length, copyTo: (target) => target.set(sample) });
  const meta = { decoderConfig: { codec: 'avc1.42c01f', description: broken } };
  assert.deepEqual([...withInBandAvcConfig(chunk('key'), meta).decoderConfig.description], [...avcC]);
  assert.equal(withInBandAvcConfig(chunk('delta'), meta), meta);
  assert.equal(withInBandAvcConfig(chunk('key'), undefined), undefined);
});

test('the summary checks this browser’s H.264 encoder instead of assuming MP4', async () => {
  const saved = { VideoEncoder: globalThis.VideoEncoder, MediaRecorder: globalThis.MediaRecorder };
  try {
    globalThis.VideoEncoder = { isConfigSupported: async () => ({ supported: false }) };
    globalThis.MediaRecorder = undefined;
    assert.equal(await recapFormatLabel(), 'Unavailable');

    globalThis.VideoEncoder = { isConfigSupported: async () => ({ supported: true }) };
    assert.equal(await recapFormatLabel(), 'MP4');

    globalThis.VideoEncoder = { isConfigSupported: async () => { throw new Error('unsupported'); } };
    globalThis.MediaRecorder = { isTypeSupported: (type) => type.includes('webm') };
    assert.equal(await recapFormatLabel(), 'WebM');
  } finally {
    if (saved.VideoEncoder === undefined) delete globalThis.VideoEncoder;
    else globalThis.VideoEncoder = saved.VideoEncoder;
    if (saved.MediaRecorder === undefined) delete globalThis.MediaRecorder;
    else globalThis.MediaRecorder = saved.MediaRecorder;
  }
});

test('tracked player names stay readable in interactive action framing and only the POV self is hidden', () => {
  // Interactive stage: every tracked pose keeps its name, even a bystander while
  // the camera is tightened onto an event.
  assert.deepEqual(recapLabelPolicy({ cinematic: false, povSelf: false, heroOrChapter: false }), { visible: true, opacity: 1 });
  assert.deepEqual(recapLabelPolicy({ cinematic: false, povSelf: true, heroOrChapter: true }), { visible: true, opacity: 1 });
  // The scripted reel still labels only its featured/chapter players, and never
  // the first-person camera subject.
  assert.deepEqual(recapLabelPolicy({ cinematic: true, povSelf: false, heroOrChapter: true }), { visible: true, opacity: 1 });
  assert.deepEqual(recapLabelPolicy({ cinematic: true, povSelf: false, heroOrChapter: false }), { visible: false, opacity: 1 });
  assert.deepEqual(recapLabelPolicy({ cinematic: true, povSelf: true, heroOrChapter: true }), { visible: false, opacity: 1 });
});

test('recorder-perspective score only maps to team colors when the recorder’s team is known', () => {
  const score = { own: 3, enemy: 1 };
  const model = buildRecapRound(decoded(), null);
  assert.deepEqual(recapTeamScore(score, 'B', model.players), { teams: [1, 3], recorderRelative: null });
  assert.deepEqual(recapTeamScore(score, 'Missing', model.players), { teams: [null, null], recorderRelative: [3, 1] });
});

test('event-anchored bodies keep the track’s recorded yaw instead of facing east', () => {
  // The killer is bracketed by samples; the victim's track ends on the event tick.
  const tracks = {
    A: [[119.8, 2, 4, 2, 80], [120.2, 2, 4, 2, 100]],
    B: [[119.6, 8, 4, 2, 200], [120, 8, 4, 2, 210]],
  };
  const model = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([
    packet('kill', 0, 120, 'A', 'B', { killerPos: [2, 4, 2], victimPos: [8, 4, 2] }),
  ], tracks));
  const poses = recapPoses(model, 120, model.events[0]);
  assert.deepEqual(poses.map(p => [p.player.name, p.result, p.heading]), [['A', 'killer', 90], ['B', 'victim', 210]]);
  // A victim track that stops before the feed time holds its last yaw, within the 1.5 s gap rule only.
  for (const [end, heading] of [[118.6, 210], [118.4, null]]) {
    const early = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([
      packet('kill', 0, 120, 'A', 'B', { killerPos: [2, 4, 2], victimPos: [8, 4, 2] }),
    ], { A: tracks.A, B: [[118.2, 8, 4, 2, null], [end, 8, 4, 2, 210]] }));
    const victim = recapPoses(early, 120, early.events[0]).find(p => p.result === 'victim');
    assert.equal(victim.heading, heading, `track end ${end}`);
  }
  // With no recorded yaw near the event the marker stays unknown.
  const unknown = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([
    packet('kill', 0, 120, 'A', 'B', { killerPos: [2, 4, 2], victimPos: [8, 4, 2] }),
  ], { A: [[110, 2, 4, 2, 80], [120, 2, 4, 2, null]] }));
  assert.deepEqual(recapPoses(unknown, 120, unknown.events[0]).map(p => p.heading), [null, null]);
});

test('the first-person camera turns between 5 Hz yaws and the caption uses the same yaw', () => {
  // A yaws 0..90 while B looks away (+x), with B's caption moment 0.5 s before the event falling between samples.
  const tracks = {
    A: Array.from({ length: 40 }, (_, i) => [117 + i * 0.2, 2, 4, 2, (i * 6) % 360]),
    B: Array.from({ length: 40 }, (_, i) => [117 + i * 0.2, 8, 4, 2, 0]),
  };
  const model = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([packet('kill', 0, 120, 'A', 'B')], tracks));
  const chapters = coachChapters(model, 0);
  const plan = planOf(chapters, model);
  assert.equal(plan.shots[0].mode, 'killer');
  const yaws = [0, 1, 2, 3].map(i => buildReelFrame(plan, REEL_TITLE_SECONDS + REEL_PASS_SECONDS + 1 + i / 30, model).cinematic.pov.yaw);
  assert.ok(yaws.every((yaw, i) => i === 0 || yaw > yaws[i - 1]), `camera stepped: ${yaws}`);
  const caption = coachChapters(model, 1)[0].caption;
  assert.match(caption, /180° off the killer/);
});

test('the coach caption states a measured heading only for a yaw sampled ½ s before the event', () => {
  // A is due -x of B, so B's error is 180° minus B's yaw. The caption moment is 119.5 s.
  const captionFor = (samples) => {
    const tracks = { A: [[119, 2, 4, 2, 0], [119.5, 2, 4, 2, 0], [120, 2, 4, 2, 0]], B: samples.map(([t, yaw]) => [t, 8, 4, 2, yaw]) };
    const model = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([packet('kill', 0, 120, 'A', 'B')], tracks));
    return coachChapters(model, 1)[0].caption;
  };
  const between = captionFor([[119.4, 0], [119.6, 40], [120, 40]]);
  assert.match(between, /^About 160° off the killer .*\(estimated between yaw samples\)/);
  const measured = captionFor([[119.4, 0], [119.5, 30], [119.6, 40], [120, 40]]);
  assert.match(measured, /^Heading was 150° off the killer ½ s before the recorded elimination\./);
  assert.doesNotMatch(measured, /About|estimated|recorded yaw/);
  // A yaw held from another instant says which side of the moment it came from.
  assert.match(captionFor([[119.1, 30], [119.4, null], [119.6, null], [120, null]]), /About 150° .*\(last recorded yaw, 0\.4 s earlier\)/);
  assert.match(captionFor([[119.4, null], [119.6, 40], [120, 40]]), /About 140° .*\(next recorded yaw, 0\.1 s later\)/);
  assert.match(captionFor([[119.4, 160], [119.6, 180], [120, 180]]), /^Within about 10° .*\(estimated between yaw samples\)/);
  // A yaw sampled just after the moment is as measured as one just before it.
  assert.match(captionFor([[119.3, 0], [119.54, 30], [120, 30]]), /^Heading was 150° off the killer ½ s before the recorded elimination\./);
  // A yaw recorded after the elimination is not evidence of the facing before it.
  assert.match(captionFor([[119, 8], [119.1, null], [120.05, 40], [120.4, 40]]), /^Not enough heading/);
});

test('a victim marker never turns toward a yaw recorded after the elimination', () => {
  const model = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([
    packet('kill', 0, 120, 'A', 'B', { killerPos: [2, 4, 2], victimPos: [8, 4, 2] }),
  ], { A: [[119.8, 2, 4, 2, 80], [120.2, 2, 4, 2, 100]], B: [[119.8, 8, 4, 2, 200], [120.2, 8, 4, 2, 300]] }));
  const poses = recapPoses(model, 120, model.events[0]);
  assert.deepEqual(poses.map(p => [p.result, p.heading]), [['killer', 90], ['victim', 200]]);
});

test('round ending names the elimination that wiped a side, and says so when it is unknown', () => {
  const sided = (name, teamIndex, side) => ({ name, teamIndex, side });
  const round = (events, nativeEvents, winner = 1) => buildRecapRound(
    { number: 5, players: [sided('A', 0, 'Attack'), sided('B', 0, 'Attack'), sided('D', 1, 'Defense'), sided('E', 1, 'Defense')], events },
    { number: 5, players: [], durationSeconds: 145.29, winner, tracks: {}, events: nativeEvents });
  const wiped = round([entry('Kill', 1, 'A', 'D'), entry('Kill', 2, 'B', 'E')], [
    packet('kill', 1, 100, 'A', 'D'), packet('kill', 2, 141.68, 'B', 'E')]);
  const ending = roundEnding(wiped, 1);
  assert.equal(ending.basis, 'wipe');
  assert.equal(ending.time, 141.68);
  assert.match(ending.label, /^Round over — defenders eliminated at 2:22 elapsed$/);

  // The last elimination is a feed time with no packet bracket: the round still reads as over, without a made-up time.
  const loose = roundEnding(round([entry('Kill', 1, 'A', 'D'), entry('Kill', 2, 'B', 'E')], [
    packet('kill', 1, 100, 'A', 'D'), packet('kill', 2, 141.68, 'B', 'E', { packetBracketed: false })]), 1);
  assert.equal(loose.basis, 'wipe-untimed');
  assert.equal(loose.time, 145.29);
  assert.match(loose.label, /^Round over — defenders eliminated; the last elimination has no verified time\. Replay data ends at 2:25 elapsed$/);

  const partial = round([entry('Kill', 1, 'A', 'D')], [packet('kill', 1, 100, 'A', 'D')]);
  const unknown = roundEnding(partial, null);
  assert.equal(unknown.basis, 'unknown');
  assert.equal(unknown.time, 145.29);
  assert.match(unknown.label, /end reason and winner are not decoded/);
  assert.match(roundEnding(partial, 0).label, /end reason is not decoded/);

  // An attacker wipe after the plant does not end the round.
  const planted = round([entry('Kill', 1, 'D', 'A'), entry('Kill', 2, 'E', 'B')],
    [packet('kill', 1, 120, 'D', 'A'), packet('kill', 2, 130, 'E', 'B'), { type: 'plant', t: 110, timestampSource: 'clock_reset' }]);
  assert.equal(roundEnding(planted, 1).basis, 'unknown');

  // A plant whose time is not usable still rules out an attacker-wipe ending.
  const untimedPlant = round([entry('Kill', 1, 'D', 'A'), entry('DefuserPlantComplete', 2, null, null, 30, '0:30'), entry('Kill', 3, 'E', 'B')],
    [packet('kill', 1, 120, 'D', 'A'), packet('kill', 3, 180, 'E', 'B')]);
  assert.equal(untimedPlant.plantTime, null);
  const afterUntimed = roundEnding(untimedPlant, 1);
  assert.equal(afterUntimed.basis, 'unknown');
  assert.doesNotMatch(afterUntimed.label, /attackers eliminated/);

  // A defuse time comes from the feed clock, so it is an estimate and says so.
  const defused = round([entry('Kill', 1, 'D', 'A'), entry('DefuserPlantComplete', 2, null, null, 90, '1:30'), entry('DefuserDisableComplete', 3, null, null, 12, '0:12')],
  [{ type: 'plant', t: 110, timestampSource: 'clock_reset' }]);
  const defuse = roundEnding(defused, 1);
  assert.equal(defuse.basis, 'defuse');
  assert.equal(defuse.estimated, true);
  assert.match(defuse.label, /^Round over — defuser disabled at about \d:\d\d elapsed \(estimated from the feed clock\)$/);

  // A player without a decoded side could be the one still alive: no wipe is claimed.
  const nullSide = buildRecapRound(
    { number: 5, players: [sided('A', 0, 'Attack'), sided('B', 0, 'Attack'), sided('D', 1, 'Defense'), { name: 'E', teamIndex: 1, side: null }],
      events: [entry('Kill', 1, 'A', 'D'), entry('Kill', 2, 'B', 'E')] },
    { number: 5, players: [], durationSeconds: 145.29, winner: 1, tracks: {},
      events: [packet('kill', 1, 100, 'A', 'D'), packet('kill', 2, 141.68, 'B', 'E')] });
  const hidden = roundEnding(nullSide, 1);
  assert.equal(hidden.basis, 'unknown');
  assert.doesNotMatch(hidden.label, /eliminated/);
  assert.match(hidden.label, /end reason is not established: at least one player's side is unknown/);
});

