import assert from 'node:assert/strict';
import test from 'node:test';
import { readSrlToken } from '../src/lib/appToken.ts';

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
