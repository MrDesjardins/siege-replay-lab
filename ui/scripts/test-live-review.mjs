import assert from 'node:assert/strict';
import test from 'node:test';
import { RESUME_KEY, sameLiveSave, resumeTarget, liveDisplayedLinksDisabled, liveRoundHref, liveSaveLinkTarget, liveSaveLinkView, loadResumePoint } from '../src/live/returnToReview.ts';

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
