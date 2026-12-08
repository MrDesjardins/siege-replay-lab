import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRecapRound, recapChapters, recapFrame, recapInitialSelection, recapPoses, recapTeamScore,
} from '../src/roundRecap/model.ts';
import { coachChapters, coachFrame, TEAMMATE_SECONDS } from '../src/roundRecap/coachReel.ts';
import { planCoachChapters, summarizeRecapSelection } from '../src/roundRecap/plan.ts';
import { buildReelFrame } from '../src/roundRecap/reelFrame.ts';
import { recapFormatLabel } from '../src/roundRecap/clip.ts';

const player = (name, teamIndex) => ({ name, teamIndex });
const entry = (kind, event_index, actor, target, seconds = null, clock = null) => ({ kind, event_index, actor, target, seconds, clock });
const packet = (type, feedIndex, t, killer, victim, extra = {}) => ({ type, feedIndex, t, killer, victim, ...extra });
const track = (...samples) => samples.map(([t, x]) => [t, x, 4, 2, null]);
const decoded = (events = []) => ({ number: 4, players: [player('A', 0), player('B', 1), player('C', 1)], events });
const native = (events = [], tracks = {}) => ({ number: 4, players: [], durationSeconds: 240, tracks, events });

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

test('a timed event with only victim position frames that evidence without borrowing a bystander for the attacker', () => {
  const model = buildRecapRound(decoded(), native([packet('kill', 0, 100, null, 'A', { victimPos: [1, 2, 3] })], { B: track([100, 7]) }));
  const [event] = model.eliminations;
  assert.equal(event.actorPosition, null);
  assert.deepEqual(event.targetPosition, [1, 2, 3]);
  assert.deepEqual(recapPoses(model, 100, event).map(p => [p.player.name, p.result]), [['A', 'victim'], ['B', undefined]]);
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

test('recorder-perspective score only maps to team colors when the recorder’s team is known', () => {
  const score = { own: 3, enemy: 1 };
  const model = buildRecapRound(decoded(), null);
  assert.deepEqual(recapTeamScore(score, 'B', model.players), { teams: [1, 3], recorderRelative: null });
  assert.deepEqual(recapTeamScore(score, 'Missing', model.players), { teams: [null, null], recorderRelative: [3, 1] });
});
