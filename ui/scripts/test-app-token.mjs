import assert from 'node:assert/strict';
import test from 'node:test';
import { needsSrlToken, readSrlToken } from '../src/lib/appToken.ts';

test('reads the injected session token from the meta tag', () => {
  const document = {
    querySelector(selector) {
      assert.equal(selector, 'meta[name="srl-token"]');
      return {
        getAttribute(name) {
          assert.equal(name, 'content');
          return '  token-value  ';
        },
      };
    },
  };
  assert.equal(readSrlToken(document), 'token-value');
});

test('returns null when the meta tag or document is missing', () => {
  assert.equal(readSrlToken({ querySelector: () => null }), null);
  assert.equal(readSrlToken({ querySelector: () => ({ getAttribute: () => '' }) }), null);
  assert.equal(readSrlToken(null), null);
});

test('marks every guarded mutation for the token header while GETs stay open', () => {
  assert.equal(needsSrlToken('/api/app/replay-root', 'POST'), true);
  assert.equal(needsSrlToken('/api/app/clips', 'post'), true);
  assert.equal(needsSrlToken('/api/matches/abc123/diagnostics', 'POST'), true);
  assert.equal(needsSrlToken('/api/matches/decode-queue', 'POST'), true);
  assert.equal(needsSrlToken('/api/setups/analyse', 'POST'), true);
  assert.equal(needsSrlToken('/api/setups', 'GET'), false);
  assert.equal(needsSrlToken('/api/matches/decode-queue?x=1', 'POST'), true);
  assert.equal(needsSrlToken('/api/matches/decode-queue', 'GET'), false);
  assert.equal(needsSrlToken('/api/matches/decode-queue', 'HEAD'), false);
  assert.equal(needsSrlToken('/api/app/status', 'GET'), false);
  assert.equal(needsSrlToken('/api/matches/abc123/decode', 'POST'), false);
  assert.equal(needsSrlToken('/api/matches/decode-queue/extra', 'POST'), false);
});

test('requires the token on local mutations and the patterns analysis POST', () => {
  assert.equal(needsSrlToken('/api/coaching/death-patterns/analyse', 'POST'), true);
  assert.equal(needsSrlToken('/api/coaching/death-patterns/analyse', 'GET'), false);
  assert.equal(needsSrlToken('/api/coaching/death-patterns?player=Me', 'GET'), false);
  assert.equal(needsSrlToken('/api/matches/abc/diagnostics', 'POST'), true);
  assert.equal(needsSrlToken('/api/app/replay-root', 'POST'), true);
  assert.equal(needsSrlToken('/api/matches/abc/decode', 'POST'), false);
  assert.equal(needsSrlToken('/api/coaching/death-patterns/analyse/x', 'POST'), false);
});
