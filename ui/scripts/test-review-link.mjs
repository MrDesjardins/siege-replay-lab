import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalWorkspace,
  isReviewContextLink,
  parseReviewLink,
  parseReviewRound,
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
    workspace: 'coaching', mapView: 'aim', eventIndex: 12, t: 103.5, revision,
  });
  assert.ok(href.startsWith('#review?'));
  assert.deepEqual(parseReviewLink(href), {
    matchId: 'm1', round: 4, player: 'Alice', file: 'R04.rec', files: null,
    workspace: 'coaching', mapView: 'aim', coach: null, floor: null,
    eventIndex: 12, t: 103.5, tick: null, encounter: null,
    encounter: null, revision, recap: false,
  });

  const custom = reviewHref({ matchId: 'm1', round: 3, workspace: 'custom', tick: 918_273 });
  assert.equal(parseReviewLink(custom).tick, 918273);
  assert.equal(parseReviewLink(custom).t, null);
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

test('deterministic is a legacy alias normalized to coaching on parse and build', () => {
  // `deterministic` predates the merge of the two coaching workspaces. Saved and
  // Live links that carry it must still open the single Coaching view, and every
  // link built afterwards must say `coaching`.
  const coaching = reviewHref({ matchId: 'm1', round: 4, player: 'Alice', workspace: 'coaching' });
  assert.equal(new URLSearchParams(coaching.slice(8)).get('workspace'), 'coaching');
  assert.equal(parseReviewLink(coaching).workspace, 'coaching');

  const saved = parseReviewLink('#review?match=m1&round=4&workspace=deterministic');
  assert.equal(saved.workspace, 'coaching');
  // Round-trip: re-serializing a parsed legacy link emits the canonical slug.
  const rebuilt = reviewHref({ matchId: saved.matchId, round: saved.round, workspace: saved.workspace });
  assert.equal(new URLSearchParams(rebuilt.slice(8)).get('workspace'), 'coaching');
  const direct = reviewHref({ matchId: 'm1', workspace: 'deterministic' });
  assert.equal(new URLSearchParams(direct.slice(8)).get('workspace'), 'coaching');
  assert.equal(canonicalWorkspace('deterministic'), 'coaching');
  assert.equal(canonicalWorkspace('team'), 'team');
  assert.equal(parseReviewLink('#review?match=m1&round=4&workspace=bogus').workspace, null);
});

test('the legacy round parser keeps the Live opening shape and recap flag', () => {
  const href = reviewRoundHref('m1', 7, 'Bob', 'R07.rec', true, 9);
  const legacy = parseReviewRound(href);
  assert.deepEqual([legacy.matchId, legacy.round, legacy.player, legacy.file, legacy.recap, legacy.eventIndex], ['m1', 7, 'Bob', 'R07.rec', true, 9]);
  assert.equal(parseReviewLink('#review?match=m1').round, null);
  assert.equal(parseReviewRound('#elsewhere'), null);
});
