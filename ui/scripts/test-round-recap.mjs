import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRecapRound, recapChapters, recapFrame,
  recapHighlightFrame, recapHighlightPlan, recapInitialSelection, recapLabelPolicy, recapPoses, recapTeamScore,
} from '../src/roundRecap/model.ts';
import { coachChapters, coachFrame, TEAMMATE_SECONDS, withAimCaption } from '../src/roundRecap/coachReel.ts';
import { planCoachChapters, summarizeRecapSelection } from '../src/roundRecap/plan.ts';
import { buildReelFrame } from '../src/roundRecap/reelFrame.ts';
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
  assert.deepEqual([summary.count, summary.totalSeconds, summary.format, summary.withVerifiedTime, summary.withFloor], [2, 24, 'MP4', 2, 1]);
  const none = summarizeRecapSelection(plan, new Set(), 'WebM');
  assert.equal(none.count, 0);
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

test('preview and export share one cinematic reel frame', () => {
  const model = buildRecapRound(decoded([entry('Kill', 7, 'A', 'B', 105)]), null);
  const chapters = coachChapters(model, 0);
  const context = buildReelFrame(chapters, 0, model);
  assert.equal(context.cameraLabel, 'ROOM CONTEXT');
  assert.equal(context.chapter, 0);
  assert.equal(context.cinematic.featured, 'A');
  assert.ok(context.cinematic.progress >= 0 && context.cinematic.progress <= 1);
  assert.equal(buildReelFrame(chapters, TEAMMATE_SECONDS + 5, model).cinematic.progress, 0.58);
});

test('the 30 fps reel reaches the located downed body before switching to POV lead-ins', () => {
  const model = buildRecapRound(decoded(), native([
    packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 2], killerPos: [2, 4, 2] }),
  ]));
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.', event: model.eliminations[0] }];
  const frames = Array.from({ length: TEAMMATE_SECONDS * 30 }, (_, i) => buildReelFrame(chapters, i / 30, model));
  const downed = frames.filter(frame => recapPoses(model, frame.time, frame.event).some(pose => pose.result === 'victim'));
  assert.ok(downed.length >= 10);
  assert.ok(downed.every(frame => frame.time === 82 && frame.cameraLabel === 'ROOM CONTEXT'));
  assert.ok(frames[120].time < 82);
});

test('a killer or victim shot keeps one camera for the whole third instead of flickering into POV', () => {
  // 5 Hz round track: a yaw is only "fresh" within a tick of its sample, so a
  // per-frame freshness test toggled POV several times a second.
  const fiveHz = (x, yaw = (t) => 90) => Array.from({ length: 101 }, (_, i) => {
    const t = 70 + i * 0.2;
    return [t, x, 4, 2, yaw(t)];
  });
  const event = packet('kill', 7, 82, 'A', 'B', { victimPos: [8, 4, 2], killerPos: [2, 4, 2] });
  const thirds = (model) => {
    const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.', event: model.eliminations[0] }];
    const frames = Array.from({ length: TEAMMATE_SECONDS * 30 }, (_, i) => buildReelFrame(chapters, i / 30, model));
    return { killer: frames.slice(120, 240), victim: frames.slice(240) };
  };
  const tracked = thirds(buildRecapRound(decoded(), native([event], { A: fiveHz(2), B: fiveHz(8) })));
  for (const shot of [tracked.killer, tracked.victim]) {
    assert.ok(shot.every(frame => frame.cinematic.pov), 'every frame of a covered shot uses POV');
    assert.equal(new Set(shot.map(frame => frame.cameraLabel)).size, 1);
  }
  assert.equal(tracked.killer[0].cinematic.pov.name, 'A');
  assert.equal(tracked.victim[0].cinematic.pov.name, 'B');

  // The killer's yaw drops out for part of the lead-in: the whole shot stays room context.
  const gappy = thirds(buildRecapRound(decoded(), native([event], {
    A: fiveHz(2, (t) => (t > 79.9 && t < 81.95 ? null : 90)), B: fiveHz(8),
  })));
  assert.ok(gappy.killer.every(frame => !frame.cinematic.pov));
  assert.ok(gappy.killer.every(frame => /^KILLER VIEW UNAVAILABLE/.test(frame.cameraLabel)));
  assert.ok(gappy.victim.every(frame => frame.cinematic.pov));
});

test('preview and export caption both actors at the frame time before elimination', () => {
  const model = buildRecapRound(decoded(), null);
  model.players.find(player => player.name === 'A').stance = [[90, 0], [99.9, 2]];
  model.players.find(player => player.name === 'B').stance = [[90, 1]];
  model.deaths.set('B', 100);
  const chapters = [{ featured: 'A', opponent: 'B', caption: 'Review the approach.',
    event: { actor: 'A', target: 'B', time: 100 } }];
  const lead = buildReelFrame(chapters, 2, model);
  assert.ok(lead.time < 99.9);
  assert.match(lead.caption, /A: Standing · candidate · held/);
  assert.match(lead.caption, /B: Crouched · candidate · held/);
  const elimination = buildReelFrame(chapters, 3.99, model);
  assert.ok(elimination.time > 99.9);
  assert.match(elimination.caption, /A: Prone · candidate/);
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
    A: Array.from({ length: 16 }, (_, i) => [117 + i * 0.2, 2, 4, 2, i * 6]),
    B: [[119, 8, 4, 2, 0], [119.4, 8, 4, 2, 0], [119.6, 8, 4, 2, 0], [120, 8, 4, 2, 0]],
  };
  const model = buildRecapRound(decoded([entry('Kill', 0, 'A', 'B', 105)]), native([packet('kill', 0, 120, 'A', 'B')], tracks));
  const chapters = coachChapters(model, 0);
  const yaws = [0, 1, 2, 3].map(i => buildReelFrame(chapters, TEAMMATE_SECONDS / 3 + 1 + i / 30, model).cinematic.pov.yaw);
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
