import assert from 'node:assert/strict';
import test from 'node:test';
import { RESUME_KEY, sameLiveSave, resumeTarget, liveDisplayedLinksDisabled, liveRoundHref, liveSaveLinkTarget, liveSaveLinkView, loadResumePoint } from '../src/live/returnToReview.ts';
import { EMPTY_LIVE_SAVE_LINK_GESTURE, liveSaveLinkActivationBlocked, liveSaveLinkGesture, liveSaveLinkKeyBlocked } from '../src/live/liveLinkGesture.ts';
import { parseReviewLink, resolveLinkFloor } from '../src/live/reviewLink.ts';

test('gallery resumes only the exact elapsed round and falls back without a stale time', () => {
  const file = 'R01.rec', revision = 'a'.repeat(64);
  const match = { id:'x', files:[file], fileRevisions:{[file]:revision}, decodedFiles:[file] };
  const point = { matchId:'x', file, revision, round:1, player:null, floor:'1F', t:42, eventIndex:3 };
  assert.match(resumeTarget([match],point).href,/&t=42&revision=/);
  for (const change of [{revision:'b'.repeat(64)},{t:undefined,tick:10},{file:'another.rec'},{matchId:'z'}])
    assert.doesNotMatch(resumeTarget([match],{...point,...change}).href,/&t=/);
  assert.equal(resumeTarget([{...match,changedFiles:[file]}],point),null);
  assert.equal(resumeTarget([],point),null);
});

test('resume translates legacy Kanal floors and keeps current-schema floor labels', () => {
  const file = 'R01.rec', revision = 'a'.repeat(64);
  const kanal = { id:'k', mapName:'Kanal', files:[file], fileRevisions:{[file]:revision}, decodedFiles:[file] };
  const point = { matchId:'k', file, revision, round:1, player:null, t:12, eventIndex:null };
  const params = href => new URLSearchParams(href.slice(href.indexOf('?')));
  for (const [floor, expected] of [['1F', 'B1'], ['2F', '1F'], ['3F', '2F'], ['B', 'B'], ['Roof', 'Roof']]) {
    const one = params(resumeTarget([kanal], { ...point, floor }).href);
    assert.deepEqual([one.get('floor'), one.get('floorSchema')], [expected, '2'], floor);
  }
  const legacyOne = params(resumeTarget([kanal], { ...point, floor:'1F' }).href);
  const currentOne = params(resumeTarget([kanal], { ...point, floor:'1F', floorSchema:2 }).href);
  assert.deepEqual([legacyOne.get('floor'), currentOne.get('floor')], ['B1', '1F']);
  const otherMap = params(resumeTarget([{ ...kanal, mapName:'Oregon' }], { ...point, floor:'1F' }).href);
  assert.equal(otherMap.get('floor'), '1F');
  const unknownMap = params(resumeTarget([{ ...kanal, mapName:null }], { ...point, floor:'1F' }).href);
  assert.deepEqual([unknownMap.get('floor'), unknownMap.get('floorSchema')], ['1F', '1']);
  const unknownCurrent = params(resumeTarget([{ ...kanal, mapName:null }], { ...point, floor:'1F', floorSchema:2 }).href);
  assert.deepEqual([unknownCurrent.get('floor'), unknownCurrent.get('floorSchema')], ['1F', '2']);
  const follow = params(resumeTarget([kanal], { ...point, floor:null }).href);
  assert.equal(follow.has('floor'), false);
  assert.equal(follow.has('floorSchema'), false);
});

test('Live keeps a reviewed save separate when the source, match or revision changes', () => {
  const a = { key:'1',matchId:'a',file:'R01.rec',fileRevision:'v1' };
  assert.ok(sameLiveSave(a,{...a}));
  for (const change of [{key:'2'},{matchId:'b'},{file:'R02.rec'},{fileRevision:'v2'}])
    assert.equal(sameLiveSave(a,{...a,...change}),false);
});

test('pinned report links follow the displayed save source, not a newer pending save', () => {
  const oldRound = { key:'1', matchId:'a', number:1, file:'R01.rec', fileRevision:'a'.repeat(64), recordingPlayer:'P1' };
  const newRound = { key:'2', matchId:'a', number:2, file:'R02.rec', fileRevision:'b'.repeat(64), recordingPlayer:'P1' };
  assert.equal(liveDisplayedLinksDisabled(null, oldRound), false);
  assert.equal(liveDisplayedLinksDisabled({state:'current', matchId:'a', file:'R01.rec', detail:null}, oldRound), false);
  assert.equal(liveDisplayedLinksDisabled({state:'changed', matchId:'a', file:'R02.rec', detail:'new'}, oldRound), false);
  assert.equal(liveDisplayedLinksDisabled({state:'removed', matchId:'a', file:'R01.rec', detail:'gone'}, oldRound), true);
  assert.equal(liveDisplayedLinksDisabled({state:'changed', matchId:'a', file:'R01.rec', detail:'changed'}, oldRound), true);
  const bound = liveSaveLinkTarget(newRound, oldRound);
  assert.equal(bound, oldRound);
  assert.match(liveRoundHref(bound, null), /round=1&file=R01\.rec&revision=a{64}/);
  assert.match(liveRoundHref(newRound, null), /round=2&file=R02\.rec&revision=b{64}/);
});

test('a republished revision disables a pinned report even without a source error', () => {
  const oldRound = { key:'1', matchId:'a', number:1, file:'R01.rec', fileRevision:'a'.repeat(64), recordingPlayer:'P1' };
  const republished = { ...oldRound, key:'2', fileRevision:'b'.repeat(64) };
  const otherFile = { ...republished, file:'R02.rec' };
  assert.equal(liveDisplayedLinksDisabled(null, oldRound, oldRound), false);
  assert.equal(liveDisplayedLinksDisabled(null, oldRound, republished), true);
  assert.equal(liveDisplayedLinksDisabled({state:'current', matchId:'a', file:'R01.rec', detail:null}, oldRound, republished), true);
  assert.equal(liveDisplayedLinksDisabled(null, oldRound, otherFile), false);
  const active = liveSaveLinkView({ seen: republished, bound: oldRound, published: republished, source: null, player: null });
  assert.equal(active.target, oldRound);
  assert.equal(active.href, null, 'an invalidated save link must not expose a usable href');
  assert.equal(active.disabled, true);
  const afterBlur = liveSaveLinkView({ seen: republished, bound: null, published: republished, source: null, player: null });
  assert.equal(afterBlur.target, republished);
  assert.match(afterBlur.href, /revision=b{64}/);
  assert.equal(afterBlur.disabled, false);
  const sourceGone = liveSaveLinkView({ seen: oldRound, bound: null,
    published: oldRound, source: { state: 'removed', matchId: 'a', file: 'R01.rec', detail: 'gone' }, player: null });
  assert.equal(sourceGone.disabled, true);
  assert.equal(sourceGone.href, null);
});

test('a republished save keeps the press bound until click or auxclick is blocked', () => {
  const oldRound = { key:'1', matchId:'a', number:1, file:'R01.rec', fileRevision:'a'.repeat(64), recordingPlayer:'P1' };
  const republished = { ...oldRound, key:'2', fileRevision:'b'.repeat(64) };
  let gesture = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'bind', round:oldRound, disabled:false });
  assert.equal(gesture.bound, oldRound);
  // Republish while pressed: pointerup must not expose the new href before activation.
  gesture = liveSaveLinkGesture(gesture, { type:'pointerup', onLink:true, invalidated:true });
  assert.equal(gesture.bound, oldRound);
  assert.equal(gesture.blockActivation, true);
  assert.equal(liveSaveLinkActivationBlocked(gesture, true), true);
  const blockedView = liveSaveLinkView({ seen:republished, bound:gesture.bound, published:republished, source:null, player:null });
  assert.equal(blockedView.disabled, true);
  assert.equal(blockedView.href, null);
  gesture = liveSaveLinkGesture(gesture, { type:'activate', disabled:true });
  assert.equal(gesture.bound, null);
  assert.equal(gesture.blockActivation, false);
  const newView = liveSaveLinkView({ seen:republished, bound:gesture.bound, published:republished, source:null, player:null });
  assert.equal(newView.disabled, false);
  assert.match(newView.href, /revision=b{64}/);
  // The same sequence for auxclick.
  let auxiliary = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'bind', round:oldRound, disabled:false });
  auxiliary = liveSaveLinkGesture(auxiliary, { type:'pointerup', onLink:true, invalidated:true });
  auxiliary = liveSaveLinkGesture(auxiliary, { type:'activate', disabled:true });
  assert.equal(auxiliary.bound, null);
  assert.equal(auxiliary.blockActivation, false);
  // A release outside the link has no activation to protect and exposes the new save.
  let outside = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'bind', round:oldRound, disabled:false });
  outside = liveSaveLinkGesture(outside, { type:'pointerup', onLink:false, invalidated:true });
  assert.equal(outside.bound, null);
  assert.equal(outside.blockActivation, false);
  // No rebinding while invalid or blocked; focus move, cancel and blur release.
  let blocked = { bound: oldRound, blockActivation: true };
  blocked = liveSaveLinkGesture(blocked, { type:'bind', round:republished, disabled:false });
  assert.equal(blocked.bound, oldRound);
  assert.equal(blocked.blockActivation, true);
  assert.equal(liveSaveLinkGesture(blocked, { type:'focusmove' }).bound, null);
  assert.equal(liveSaveLinkGesture(blocked, { type:'pointercancel' }).bound, null);
  assert.equal(liveSaveLinkGesture(blocked, { type:'blur' }).bound, null);
  // A normal click keeps the bound save; only a blocked activation releases it.
  let normal = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'bind', round:oldRound, disabled:false });
  normal = liveSaveLinkGesture(normal, { type:'activate', disabled:false });
  assert.equal(normal.bound, oldRound);
});

test('Continue for a legacy Kanal floor resolves to B1 once the map is known, schema 2 stays 1F', () => {
  const file = 'R01.rec', revision = 'a'.repeat(64);
  const unknown = { id:'k', mapName:null, files:[file], fileRevisions:{[file]:revision}, decodedFiles:[file] };
  const point = { matchId:'k', file, revision, round:1, player:null, t:12, eventIndex:null };
  const continueLegacy = parseReviewLink(resumeTarget([unknown], { ...point, floor:'1F' }).href);
  assert.deepEqual([continueLegacy.floor, continueLegacy.floorSchema], ['1F', 1]);
  assert.equal(resolveLinkFloor(continueLegacy, 'Kanal'), 'B1');
  const continueCurrent = parseReviewLink(resumeTarget([{ ...unknown, mapName:'Kanal' }], { ...point, floor:'1F', floorSchema:2 }).href);
  assert.deepEqual([continueCurrent.floor, continueCurrent.floorSchema], ['1F', 2]);
  assert.equal(resolveLinkFloor(continueCurrent, 'Kanal'), '1F');
});

test('resume point storage failures return null instead of throwing', () => {
  const throwing = { getItem() { throw new Error('blocked'); } };
  assert.equal(loadResumePoint(null, throwing), null);
  assert.equal(loadResumePoint(null, null), null);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('blocked'); },
    });
    assert.equal(loadResumePoint(null), null);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
  const saved = { matchId:'x', round:1, file:'R01.rec', revision:'a'.repeat(64), t:1, player:null, floor:null, eventIndex:null };
  assert.equal(loadResumePoint(saved, throwing)?.t, 1);
  assert.equal(loadResumePoint(null, { getItem: (key) => key === RESUME_KEY ? JSON.stringify(saved) : null })?.matchId, 'x');
});
import { createLivePoller, isLiveHash, LIVE_HREF } from '../src/live/poller.ts';

test('Live Review is a distinct shareable hash route', () => {
  assert.ok(isLiveHash(LIVE_HREF));
  assert.ok(isLiveHash('#live/'));
  assert.ok(!isLiveHash('#aim'));
  assert.ok(!isLiveHash('#live-stream'));
});

test('automatic and manual checks coalesce; pause leaves only manual checks', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  let finish;
  const poller = createLivePoller(() => {
    calls += 1;
    return new Promise((resolve) => { finish = resolve; });
  }, 100);

  poller.setWatching(true);
  const first = poller.checkNow();
  await Promise.resolve();
  assert.equal(calls, 1);
  t.mock.timers.tick(1000);
  assert.equal(poller.checkNow(), first);
  assert.equal(calls, 1);
  finish();
  await first;

  t.mock.timers.tick(100);
  await Promise.resolve();
  assert.equal(calls, 2);
  const second = poller.checkNow();
  poller.setWatching(false);
  finish();
  await second;
  t.mock.timers.tick(1000);
  assert.equal(calls, 2);

  const manual = poller.checkNow();
  await Promise.resolve();
  assert.equal(calls, 3);
  finish();
  await manual;
  t.mock.timers.tick(1000);
  assert.equal(calls, 3);
  poller.setWatching(true);
  const resumed = poller.checkNow();
  await Promise.resolve();
  assert.equal(calls, 4);
  poller.setWatching(false);
  finish();
  await resumed;
});

test('a press that starts on an inert link cannot follow a save published before release', () => {
  const round = { key:'2', matchId:'a', number:1, file:'R01.rec', fileRevision:'b'.repeat(64), recordingPlayer:'P1' };
  // click and auxclick run the same handler; a release on the link precedes both.
  for (const activation of ['click', 'auxclick']) {
    let state = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'press', round, disabled:true });
    assert.deepEqual(state, { bound:null, blockActivation:true }, activation);
    // Focus follows pointerdown, then the source recovers with a new revision.
    state = liveSaveLinkGesture(state, { type:'bind', round, disabled:true });
    state = liveSaveLinkGesture(state, { type:'pointerup', onLink:true, invalidated:true });
    assert.equal(liveSaveLinkActivationBlocked(state, false), true, activation);
    state = liveSaveLinkGesture(state, { type:'activate', disabled:false });
    assert.equal(state, EMPTY_LIVE_SAVE_LINK_GESTURE, activation);
    state = liveSaveLinkGesture(state, { type:'press', round, disabled:false });
    assert.equal(liveSaveLinkActivationBlocked(state, false), false, activation);
  }
  const inert = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'press', round, disabled:true });
  assert.equal(liveSaveLinkGesture(inert, { type:'pointerup', onLink:false, invalidated:true }),
    EMPTY_LIVE_SAVE_LINK_GESTURE, 'a release elsewhere ends the press');
  // A release without a click cannot swallow the next press.
  const next = liveSaveLinkGesture(inert, { type:'press', round, disabled:false });
  assert.deepEqual(next, { bound:round, blockActivation:false });
});

test('a held Enter on an inert link does not repeat into the new save', () => {
  const oldRound = { key:'1', matchId:'a', number:1, file:'R01.rec', fileRevision:'a'.repeat(64), recordingPlayer:'P1' };
  let state = liveSaveLinkGesture(EMPTY_LIVE_SAVE_LINK_GESTURE, { type:'bind', round:oldRound, disabled:false });
  assert.equal(liveSaveLinkKeyBlocked(state, true, 'Enter', false), true);
  state = liveSaveLinkGesture(state, { type:'activate', disabled:true });
  // The binding is gone and the new save is offered; the key is still down.
  assert.equal(liveSaveLinkKeyBlocked(state, false, 'Enter', true), true);
  assert.equal(liveSaveLinkKeyBlocked(state, false, 'Enter', false), false);
  assert.equal(liveSaveLinkKeyBlocked(state, false, ' ', false), false);
  assert.equal(liveSaveLinkKeyBlocked(state, false, 'Tab', true), false);
});
