import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RECONNECT_GIVE_UP_MS,
  checkMessage,
  discoveryRetryDelay,
  isInstalling,
  reconnectDecision,
  serviceRestarted,
  shouldPollUpdate,
  updateHeadline,
  updatePhase,
  updateProgressLabel,
  updateProgressPercent,
  updateRetryAction,
} from '../src/lib/update.ts';

test('startup discovery backs off on outages and stops on unsupported services', () => {
  assert.equal(discoveryRetryDelay({ status: 0 }, 0), 2000);
  assert.equal(discoveryRetryDelay({ status: 503 }, 100), 30000);
  assert.equal(discoveryRetryDelay({ status: 404 }, 0), null);
});

test('a fresh process reconnects other tabs even without an observed outage', () => {
  const same = { version: '1', bootId: 'a' };
  assert.equal(serviceRestarted('a', '1', null), false);
  assert.equal(serviceRestarted('a', '1', same), false);
  assert.equal(serviceRestarted('b', null, same), true);
  assert.equal(serviceRestarted('a', '1', { version: '2' }), true);
});

const status = (patch = {}) => ({
  currentVersion: '0.2.0',
  state: 'available',
  latest: {
    version: '0.3.0',
    tag: 'v0.3.0',
    name: 'v0.3.0',
    publishedAt: '2026-12-11T00:00:00Z',
    notes: 'Fixes and maps.',
    htmlUrl: 'https://github.com/MrDesjardins/siege-replay-lab/releases/tag/v0.3.0',
  },
  progress: null,
  error: null,
  checkedAt: '2026-12-11T00:00:00Z',
  ...patch,
});

test('updatePhase exposes the banner only when it has work to show', () => {
  assert.equal(updatePhase(null), 'hidden');
  assert.equal(updatePhase(status()), 'available');
  assert.equal(updatePhase(status({ state: 'downloading' })), 'installing');
  assert.equal(updatePhase(status({ state: 'verifying' })), 'installing');
  assert.equal(updatePhase(status({ state: 'launching' })), 'installing');
  assert.equal(updatePhase(status({ state: 'error' })), 'error');
  assert.equal(updatePhase(status({ state: 'up_to_date' })), 'hidden');
  assert.equal(updatePhase(status({ state: 'disabled_dev' })), 'hidden');
  assert.equal(updatePhase(status({ state: 'idle' })), 'hidden');
});

test('isInstalling covers download, verify and launch only', () => {
  for (const state of ['downloading', 'verifying', 'launching']) {
    assert.equal(isInstalling(state), true);
  }
  for (const state of ['idle', 'up_to_date', 'available', 'error', 'disabled_dev', 'checking']) {
    assert.equal(isInstalling(state), false);
  }
});

test('shouldPollUpdate follows the startup check until it is final', () => {
  assert.equal(shouldPollUpdate(null), false);
  assert.equal(shouldPollUpdate(status({ state: 'idle' })), true);
  assert.equal(shouldPollUpdate(status({ state: 'checking' })), true);
  for (const state of ['up_to_date', 'available', 'error', 'disabled_dev', 'downloading', 'verifying', 'launching']) {
    assert.equal(shouldPollUpdate(status({ state })), false, state);
  }
});

test('updateHeadline names both versions without doubling the v', () => {
  assert.equal(updateHeadline(status()), 'Update available: v0.3.0 (you have v0.2.0)');
  assert.equal(
    updateHeadline(status({ latest: { ...status().latest, version: 'v0.4.0' } })),
    'Update available: v0.4.0 (you have v0.2.0)',
  );
  assert.equal(
    updateHeadline(status({ latest: null })),
    'Update available (you have v0.2.0)',
  );
});

test('progress percent and labels handle known and unknown totals', () => {
  assert.equal(updateProgressPercent(status({ progress: { done: 50, total: 200 } })), 25);
  assert.equal(updateProgressPercent(status({ progress: { done: 500, total: 200 } })), 100);
  assert.equal(updateProgressPercent(status({ progress: { done: 5, total: 0 } })), null);
  assert.equal(updateProgressPercent(status({ progress: null })), null);
  assert.equal(
    updateProgressLabel(status({ state: 'downloading', progress: { done: 50, total: 200 } })),
    'Downloading update… 50 of 200 bytes',
  );
  assert.equal(
    updateProgressLabel(status({ state: 'downloading', progress: null })),
    'Downloading update…',
  );
  assert.equal(updateProgressLabel(status({ state: 'verifying' })), 'Verifying the download…');
  assert.equal(updateProgressLabel(status({ state: 'launching' })), 'Installing… the app will restart.');
});

test('checkMessage reports the manual-check outcomes', () => {
  assert.equal(checkMessage(null), '');
  assert.equal(checkMessage(status({ state: 'up_to_date' })), "You're up to date");
  assert.equal(
    checkMessage(status({ state: 'disabled_dev' })),
    'Update checks are disabled for this development build.',
  );
  assert.equal(checkMessage(status({ state: 'error', error: 'Network down' })), 'Network down');
  assert.equal(checkMessage(status()), 'Update available: v0.3.0 (you have v0.2.0)');
  assert.equal(checkMessage(status({ state: 'checking' })), 'Checking for updates…');
});

test('reconnectDecision waits for a down server, reloads when it returns, then gives up', () => {
  assert.equal(reconnectDecision(0, true), 'reload');
  assert.equal(reconnectDecision(0, false), 'waiting');
  assert.equal(reconnectDecision(RECONNECT_GIVE_UP_MS - 1, false), 'waiting');
  assert.equal(reconnectDecision(RECONNECT_GIVE_UP_MS, false), 'give_up');
  assert.equal(reconnectDecision(RECONNECT_GIVE_UP_MS, true), 'reload');
});

test('Retry repeats a check unless the server says the release is installable', () => {
  // A failed refresh keeps the old "latest" for display but is not installable.
  assert.equal(updateRetryAction(status({ state: 'error', installable: false })), 'check');
  assert.equal(updateRetryAction(status({ state: 'error' })), 'check');
  assert.equal(updateRetryAction(status({ state: 'error', installable: true })), 'install');
  assert.equal(updateRetryAction(null), 'check');
});
