import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalWorkspace,
  isReviewContextLink,
  parseReviewLink,
  parseReviewRound,
  resolveLinkFloor,
  reviewHref,
  reviewFileScope,
  reviewLinkFiles,
  reviewRoundHref,
} from '../src/live/reviewLink.ts';
import { createReviewHistory } from '../src/live/reviewHistory.ts';

test('review links carry round, player, exact file, workspace, map view, event and playhead', () => {
  const revision = 'a'.repeat(64);
  const href = reviewHref({
    matchId: 'm1', round: 4, player: 'Alice', file: 'R04.rec',
    workspace: 'team', mapView: 'aim', eventIndex: 12, t: 103.5, revision,
  });
  assert.ok(href.startsWith('#review?'));
  assert.deepEqual(parseReviewLink(href), {
    matchId: 'm1', round: 4, player: 'Alice', file: 'R04.rec', files: null,
    workspace: 'team', mapView: 'aim', coach: null, floor: null, floorSchema: null,
    eventIndex: 12, t: 103.5, tick: null, encounter: null,
    encounter: null, revision, recap: false,
  });

  const custom = reviewHref({ matchId: 'm1', round: 3, workspace: 'custom', tick: 918_273 });
  assert.equal(parseReviewLink(custom).tick, 918273);
  assert.equal(parseReviewLink(custom).t, null);
});

test('floor links carry a schema and resolve legacy Kanal floors after the map is known', () => {
  const legacy = parseReviewLink('#review?match=m1&round=2&floor=1F');
  assert.deepEqual([legacy.floor, legacy.floorSchema], ['1F', 1]);
  assert.equal(resolveLinkFloor(legacy, 'Kanal'), 'B1');
  assert.equal(resolveLinkFloor(legacy, 'KanalY10'), 'B1');
  assert.equal(resolveLinkFloor(legacy, 'Map(441408792952)'), 'B1');
  assert.equal(resolveLinkFloor(parseReviewLink('#review?match=m1&floor=2F'), 'Kanal'), '1F');
  assert.equal(resolveLinkFloor(parseReviewLink('#review?match=m1&floor=3F'), 'Kanal'), '2F');
  assert.equal(resolveLinkFloor(parseReviewLink('#review?match=m1&floor=B'), 'Kanal'), 'B');
  assert.equal(resolveLinkFloor(legacy, 'Oregon'), '1F');
  assert.equal(resolveLinkFloor(legacy, null), '1F');
  const current = reviewHref({ matchId: 'm1', round: 2, floor: '1F' });
  const params = new URLSearchParams(current.slice(8));
  assert.deepEqual([params.get('floor'), params.get('floorSchema')], ['1F', '2']);
  const parsedCurrent = parseReviewLink(current);
  assert.deepEqual([parsedCurrent.floor, parsedCurrent.floorSchema], ['1F', 2]);
  assert.equal(resolveLinkFloor(parsedCurrent, 'Kanal'), '1F');
  const migrated = parseReviewLink('#review?match=m1&floor=2F');
  const rebuilt = reviewHref({ matchId: migrated.matchId, round: 2, floor: resolveLinkFloor(migrated, 'Kanal') });
  const rebuiltParams = new URLSearchParams(rebuilt.slice(8));
  assert.deepEqual([rebuiltParams.get('floor'), rebuiltParams.get('floorSchema')], ['1F', '2']);
});

test('an explicit embedded encounter requires player, round, and a replay-file revision', () => {
  const input = { matchId: 'm1', round: 4, player: 'Alice', file: 'R04.rec', revision: 'a'.repeat(64), mapView: 'aim' };
  const valid = reviewHref({ ...input, encounter: 42 });
  assert.equal(parseReviewLink(valid).encounter, 42);
  assert.equal(parseReviewLink(valid.replace('&player=Alice', '')).invalidEncounter, true);
  assert.equal(parseReviewLink(valid.replace(/&revision=[^&]+/, '')).invalidEncounter, true);
  assert.equal(parseReviewLink(valid.replace('encounter=42', 'encounter=-1')).invalidEncounter, true);
  assert.equal(parseReviewLink(reviewHref({ ...input, revision: null, encounter: 42 })).encounter, null);
});

test('the route submits a case-variant revision target for canonical resolution by Decode', () => {
  const link = parseReviewLink(`#review?match=m1&files=R01.rec&files=R02.rec&revisionFile=r02.REC&revision=${'b'.repeat(64)}`);
  assert.equal(link.invalidScope, undefined);
  assert.equal(link.revisionFile, 'r02.REC');
});

test('history keeps latest elapsed and raw tick per entry without changing the deep-link hash', () => {
  const hash = '#review?match=m1&round=2&t=10&tick=710';
  const entries = [{ hash, state: { other: 'keep' } }];
  let current = 0;
  let writes = 0;
  const browser = {
    location: { get hash() { return entries[current].hash; } },
    history: {
      get state() { return entries[current].state; },
      replaceState(state) { entries[current].state = structuredClone(state); writes++; },
    },
  };
  const history = createReviewHistory(browser);
  const scope = 'Alice R02 exact files and stamps';
  history.open(hash, scope, { t: 10, tick: 710 });
  for (let i = 0; i < 90; i++) history.capture({ t: 11 + i / 3 });
  history.capture({ tick: 1150 });
  assert.equal(writes, 1, 'animation frames write only to memory');
  entries.push({ hash: '#aim', state: null });
  current = 1; // browser Forward treats the new entry as distinct
  history.capture({ t: 999, tick: 999 });
  history.checkpoint();
  assert.equal(entries[1].state, null);
  history.leave();
  current = 0;
  const latest = { t: 11 + 89 / 3, tick: 1150 };
  assert.deepEqual(history.restore(hash, scope), latest, 'Back includes frames after the last checkpoint');
  assert.equal(history.restore(hash, `${scope} changed`), null, 'no cursor from a stale decode or different scope');
  history.open(hash, scope, { t: 10, tick: 710 });
  history.checkpoint();
  history.checkpoint();
  assert.equal(writes, 2);
  assert.equal(entries[0].state.other, 'keep');
  assert.deepEqual(createReviewHistory(browser).restore(hash, scope), latest, 'a new app instance can restore the checkpoint');
  entries.push({ hash, state: null });
  current = 2;
  assert.equal(history.movedWithinHash(hash), true);
  history.capture({ t: 999 });
  history.checkpoint();
  assert.equal(history.restore(hash, scope), null, 'a fresh entry for the same URL still uses its literal seed');
  assert.equal(writes, 2);
});

test('history entry ids stay stable across scope opening and same-entry URL rewrites', () => {
  let currentHash = '#review?match=k&round=1&floor=1F&floorSchema=2';
  let state = null;
  const browser = {
    location: { get hash() { return currentHash; } },
    history: {
      get state() { return state; },
      replaceState(next) { state = structuredClone(next); },
    },
  };
  const history = createReviewHistory(browser);
  const id = history.touch(currentHash);
  assert.ok(id);
  assert.equal(history.entryId(), id);
  history.open(currentHash, 'Kanal round 1', { t: 1, tick: null });
  assert.equal(history.entryId(), id, 'opening a touched entry keeps its id');
  assert.deepEqual(history.restore(currentHash, 'Kanal round 1'), { t: 1, tick: null },
    'a touched entry takes the moment it is opened with');
  history.capture({ t: 9 });
  currentHash = '#review?match=k&round=1&floor=B1&floorSchema=2&t=12';
  assert.equal(history.retarget(currentHash), id, 'a replaceState keeps the same history entry id');
  assert.equal(history.entryId(), id);
  assert.deepEqual(history.restore(currentHash, 'Kanal round 1'), { t: 9, tick: null },
    'retargeting keeps the latest captured moment');
  history.capture({ t: 40 });
  currentHash = '#review?match=k&round=1&floor=B1&floorSchema=2&t=5';
  history.retarget(currentHash, { t: 5 });
  assert.deepEqual(history.restore(currentHash, 'Kanal round 1'), { t: 5, tick: null },
    'an explicit return time replaces the comparison cursor');
  state = null;
  currentHash = '#review?match=k&round=1&floor=1F&floorSchema=2';
  const next = history.touch(currentHash);
  assert.ok(next);
  assert.notEqual(next, id, 'a new history entry gets a new id');
});

test('legacy Kanal floor links resolve to B1 on open and after Back rewrites, while schema 2 stays 1F', () => {
  const legacy = parseReviewLink('#review?match=k&round=1&floor=1F');
  assert.equal(resolveLinkFloor(legacy, 'Kanal'), 'B1');
  const resolvedBackHref = reviewHref({ matchId:'k', round:1, floor:resolveLinkFloor(legacy, 'Kanal'), eventIndex:12, t:44 });
  const back = parseReviewLink(resolvedBackHref);
  assert.deepEqual([back.floor, back.floorSchema], ['B1', 2]);
  assert.equal(resolveLinkFloor(back, 'Kanal'), 'B1');
  const current = parseReviewLink('#review?match=k&round=1&floor=1F&floorSchema=2');
  assert.deepEqual([current.floor, current.floorSchema], ['1F', 2]);
  assert.equal(resolveLinkFloor(current, 'Kanal'), '1F');
  const currentBack = parseReviewLink(reviewHref({ matchId:'k', round:1, floor:resolveLinkFloor(current, 'Kanal'), eventIndex:12 }));
  assert.deepEqual([currentBack.floor, currentBack.floorSchema], ['1F', 2]);
  assert.equal(resolveLinkFloor(currentBack, 'Kanal'), '1F');
});

test('unsafe or malformed values are dropped instead of reaching a decode', () => {
  const parsed = parseReviewLink('#review?match=m1&round=0&file=../secret.rec&event=-2&t=NaN&workspace=bogus&map=evil');
  assert.equal(parsed.round, null);
  assert.equal(parsed.file, null);
  assert.equal(parsed.eventIndex, null);
  assert.equal(parsed.t, null);
  assert.equal(parsed.workspace, null);
  assert.equal(parsed.mapView, null);
  assert.equal(parsed.matchId, 'm1');
  assert.equal(parsed.invalidScope, true);

  const pathFile = parseReviewLink('#review?match=m1&file=C%3A%5Cx.rec');
  assert.equal(pathFile.file, null, 'only a bare .rec file name is accepted');
});

test('a multi-file review scope round-trips and is isolated from the exact-file link', () => {
  const scoped = reviewHref({ matchId: 'm1', round: 2, files: ['R01.rec', 'R02.rec', 'R02.rec'] });
  assert.deepEqual(parseReviewLink(scoped).files, ['R01.rec', 'R02.rec']);
  assert.equal(parseReviewLink(scoped).file, null);
  // An exact file wins over a scope and never emits both.
  const exact = reviewHref({ matchId: 'm1', round: 2, file: 'R02.rec', files: ['R01.rec', 'R02.rec'] });
  assert.equal(parseReviewLink(exact).file, 'R02.rec');
  assert.equal(parseReviewLink(exact).files, null);
  // A single file is not a scope; unsafe names are dropped.
  assert.equal(parseReviewLink(reviewHref({ matchId: 'm1', files: ['R01.rec'] })).files, null);
  const unsafe = parseReviewLink('#review?match=m1&files=../a.rec,R02.rec,C%3A%5Cx.rec');
  assert.equal(unsafe.files, null);
  assert.equal(unsafe.invalidScope, true);
});

test('round history carries both the selected files and the target revision on reload', () => {
  const files = ['R01.rec', 'R02, copy.rec', 'R04.rec'];
  const revision = 'c'.repeat(64);
  const hash = reviewHref({ matchId: 'm1', ...reviewFileScope(files, 1, revision), round: 2, t: 111.5, eventIndex: 12 });
  const link = parseReviewLink(hash);
  assert.deepEqual(reviewLinkFiles(link, ['R01.rec', 'R04.rec']), files, 'leave a missing scoped file in the request so the service rejects it');
  assert.equal(link.file, null);
  assert.equal(link.revisionFile, files[1]);
  assert.equal(link.revision, revision);
  assert.deepEqual([link.round, link.t, link.eventIndex], [2, 111.5, 12]);
});

test('only context links can bypass exact round, event, time and raw-tick application', () => {
  assert.equal(isReviewContextLink(parseReviewLink('#review?match=m1&workspace=recap')), true);
  for (const target of ['round=1', 'file=R01.rec', 'files=R01.rec,R02.rec', 'event=0', 'event=none', 't=0', 'tick=0', 'revision=broken']) {
    assert.equal(isReviewContextLink(parseReviewLink(`#review?match=m1&${target}`)), false, target);
  }
});

test('no selected feed event is distinct from applying the round’s default event', () => {
  const link = parseReviewLink(reviewHref({ matchId: 'm1', round: 2, noEvent: true, t: 67, tick: 719 }));
  assert.equal(link.noEvent, true);
  assert.equal(link.eventIndex, null);
  assert.deepEqual([link.t, link.tick], [67, 719]);
});

test('a file revision is bound to that exact file and ignored without one', () => {
  const revision = 'b'.repeat(64);
  const withFile = reviewHref({ matchId: 'm1', round: 2, file: 'R02.rec', revision });
  assert.equal(parseReviewLink(withFile).revision, revision);
  const noFile = reviewHref({ matchId: 'm1', round: 2, revision });
  assert.equal(noFile.includes('revision='), false);
  assert.equal(parseReviewLink(noFile).revision, null);
  const malformed = parseReviewLink('#review?match=m1&round=2&file=R02.rec&revision=nope');
  assert.equal(malformed.revision, null);
  const linked = reviewRoundHref('m1', 3, 'Alice', 'R03.rec', false, 9, 88.5, revision);
  assert.equal(parseReviewRound(linked).revision, revision);
  assert.equal(parseReviewRound(linked).t, 88.5);
  assert.equal(parseReviewRound(linked).eventIndex, 9);
});

test('the removed Coaching workspace and its deterministic alias open Replay on parse and build', () => {
  // Coaching moved into Replay's side rail. Saved and Live links that still say
  // `coaching` or `deterministic` must open Replay, and every link built from
  // them says `replay`, which is the default and so adds no workspace parameter.
  const coaching = reviewHref({ matchId: 'm1', round: 4, player: 'Alice', workspace: 'coaching' });
  assert.equal(new URLSearchParams(coaching.slice(8)).get('workspace'), null);
  assert.equal(parseReviewLink(coaching).workspace, null);
  for (const legacy of ['coaching', 'deterministic']) {
    const saved = parseReviewLink(`#review?match=m1&round=4&workspace=${legacy}`);
    assert.equal(saved.workspace, 'replay', legacy);
    // Round-trip: re-serializing a parsed legacy link drops the retired slug.
    const rebuilt = reviewHref({ matchId: saved.matchId, round: saved.round, workspace: saved.workspace });
    assert.equal(new URLSearchParams(rebuilt.slice(8)).get('workspace'), null, legacy);
    const direct = reviewHref({ matchId: 'm1', workspace: legacy });
    assert.equal(new URLSearchParams(direct.slice(8)).get('workspace'), null, legacy);
    assert.equal(canonicalWorkspace(legacy), 'replay');
  }
  assert.equal(canonicalWorkspace('team'), 'team');
  assert.equal(canonicalWorkspace('replay'), 'replay');
  assert.equal(parseReviewLink('#review?match=m1&round=4&workspace=bogus').workspace, null);
});

test('a legacy coaching link keeps its coach tab, and coach stays on Replay links', () => {
  const heat = parseReviewLink('#review?match=m1&round=2&player=Alice&workspace=coaching&coach=heatmap&floor=2F');
  assert.deepEqual([heat.workspace, heat.coach, heat.floor], ['replay', 'heatmap', '2F']);
  for (const tab of ['rounds', 'spacing', 'heatmap', 'picks']) {
    const link = parseReviewLink(`#review?match=m1&round=2&workspace=deterministic&coach=${tab}`);
    assert.deepEqual([link.workspace, link.coach], ['replay', tab]);
    const rebuilt = reviewHref({ matchId: 'm1', round: 2, workspace: link.workspace, coach: link.coach });
    const params = new URLSearchParams(rebuilt.slice(8));
    assert.deepEqual([params.get('workspace'), params.get('coach')], [null, tab]);
    assert.equal(parseReviewLink(rebuilt).coach, tab);
  }
  // `findings` is the default tab but, named explicitly, is how a link opens the Coaching section; unknown tabs are ignored.
  assert.equal(new URLSearchParams(reviewHref({ matchId: 'm1', coach: 'findings' }).slice(8)).get('coach'), 'findings');
  assert.equal(parseReviewLink(reviewHref({ matchId: 'm1', coach: 'findings' })).coach, 'findings');
  assert.equal(new URLSearchParams(reviewHref({ matchId: 'm1' }).slice(8)).get('coach'), null);
  assert.equal(parseReviewLink('#review?match=m1&workspace=coaching&coach=bogus').coach, null);
  // A plain Replay link with a coach tab opens the same panel.
  assert.equal(parseReviewLink('#review?match=m1&round=2&coach=picks').coach, 'picks');
  assert.equal(parseReviewLink('#review?match=m1&round=2&coach=picks').workspace, null);
});

test('the legacy round parser keeps the Live opening shape and recap flag', () => {
  const href = reviewRoundHref('m1', 7, 'Bob', 'R07.rec', true, 9);
  const legacy = parseReviewRound(href);
  assert.deepEqual([legacy.matchId, legacy.round, legacy.player, legacy.file, legacy.recap, legacy.eventIndex], ['m1', 7, 'Bob', 'R07.rec', true, 9]);
  assert.equal(parseReviewLink('#review?match=m1').round, null);
  assert.equal(parseReviewRound('#elsewhere'), null);
});
