import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalWorkspace,
  parseReviewLink,
  parseReviewRound,
  reviewHref,
  reviewRoundHref,
} from '../src/live/reviewLink.ts';

test('review links carry round, player, exact file, workspace, map view, event and playhead', () => {
  const revision = 'a'.repeat(64);
  const href = reviewHref({
    matchId: 'm1', round: 4, player: 'Alice', file: 'R04.rec',
    workspace: 'coaching', mapView: 'aim', eventIndex: 12, t: 103.5, revision,
  });
  assert.ok(href.startsWith('#review?'));
  assert.deepEqual(parseReviewLink(href), {
    matchId: 'm1', round: 4, player: 'Alice', file: 'R04.rec',
    workspace: 'coaching', mapView: 'aim', eventIndex: 12, t: 103.5, tick: null,
    revision, recap: false,
  });

  const custom = reviewHref({ matchId: 'm1', round: 3, workspace: 'custom', tick: 918_273 });
  assert.equal(parseReviewLink(custom).tick, 918273);
  assert.equal(parseReviewLink(custom).t, null);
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

  const pathFile = parseReviewLink('#review?match=m1&file=C%3A%5Cx.rec');
  assert.equal(pathFile.file, null, 'only a bare .rec file name is accepted');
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
