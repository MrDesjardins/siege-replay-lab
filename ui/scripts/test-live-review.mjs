import assert from 'node:assert/strict';
import test from 'node:test';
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
