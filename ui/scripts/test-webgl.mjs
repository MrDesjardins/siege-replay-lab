import assert from 'node:assert/strict';
import test from 'node:test';
import { probeWebGL2 } from '../src/lib/webgl.ts';

test('the 3D probe requires WebGL 2 and releases the probe context', () => {
  const requested = [];
  let lost = 0;
  const canvas = () => ({
    getContext(kind) {
      requested.push(kind);
      return kind === 'webgl2' ? {
        getExtension(name) {
          assert.equal(name, 'WEBGL_lose_context');
          return { loseContext() { lost += 1; } };
        },
      } : { webgl1: true };
    },
  });
  assert.equal(probeWebGL2(canvas), true);
  assert.deepEqual(requested, ['webgl2']);
  assert.equal(lost, 1);

  assert.equal(probeWebGL2(() => ({
    getContext(kind) { requested.push(kind); return kind === 'webgl' ? {} : null; },
  })), false);
  assert.equal(probeWebGL2(() => ({
    getContext() { return { getExtension() { return null; } }; },
  })), true);
  assert.equal(probeWebGL2(() => ({
    getContext() { throw new Error('blocked'); },
  })), false);
});
