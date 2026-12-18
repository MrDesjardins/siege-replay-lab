import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enqueueReflected,
  isUncertainEnqueueError,
  matchNeedsDecode,
  matchesNeedingDecode,
  nextInventoryRefreshDelay,
  nextQueuePollDelay,
  queueCardView,
  queueEntry,
  queueIsActive,
  queueSummary,
  shouldRefreshInventory,
} from '../src/lib/decodeQueue.ts';

const ready = {
  id: 'ready', name: 'Match-2026-12-05_20-00-00-00000', files: ['R01.rec', 'R02.rec'],
  playedAt: '2026-12-05T20:00:00Z', decodedFiles: ['R01.rec', 'R02.rec'], changedFiles: [],
};
const pendingOld = {
  id: 'old', name: 'Match-2026-12-01_10-00-00-00000', files: ['R01.rec'],
  playedAt: '2026-12-01T10:00:00Z', decodedFiles: [], changedFiles: [],
};
const pendingNew = {
  id: 'new', name: 'Match-2026-12-06_10-00-00-00000', files: ['R01.rec', 'R02.rec'],
  playedAt: '2026-12-06T10:00:00Z', decodedFiles: ['R01.rec'], changedFiles: [],
};
const pendingChanged = {
  id: 'changed', name: 'Custom', files: ['R01.rec'],
  playedAt: null, decodedFiles: [], changedFiles: ['R01.rec'],
};

const status = (overrides = {}) => ({
  running: false, active: null, progress: { done: 0, total: 0 }, current: null,
  entries: [], queued: 0, failed: 0, ...overrides,
});

test('needed matches include every match regardless of filters, newest first, unknown dates last', () => {
  const matches = [pendingOld, ready, pendingChanged, pendingNew];
  assert.deepEqual(matchesNeedingDecode(matches).map((match) => match.id), ['new', 'old', 'changed']);
  assert.equal(matchNeedsDecode(ready), false);
  assert.equal(matchNeedsDecode(pendingNew), true, 'a partial decode still needs work');
  assert.equal(matchNeedsDecode(pendingChanged), true, 'a changed file is not review ready');
});

test('ready cards stay review links while the queue runs; pending cards show honest progress', () => {
  const running = status({
    running: true, active: 'new', progress: { done: 0, total: 2 },
    entries: [{ matchId: 'new', name: pendingNew.name, state: 'running', filesDone: 2, filesTotal: 2, file: 'R02.rec', error: null }],
  });
  const readyView = queueCardView(ready, queueEntry(running, 'new'));
  assert.equal(readyView.kind, 'ready');
  assert.equal(readyView.label, 'Review match');

  const view = queueCardView(pendingNew, queueEntry(running, 'new'));
  assert.equal(view.kind, 'running');
  assert.equal(view.canClick, false);
  assert.equal(view.detail, 'Decoding R02.rec · 2 of 2 files');
  assert.deepEqual(view.progress, { done: 2, total: 2, indeterminate: false });

  const starting = queueCardView(pendingNew, {
    matchId: 'new', name: pendingNew.name, state: 'running', filesDone: 0, filesTotal: 2, file: 'R01.rec', error: null,
  });
  assert.equal(starting.progress.indeterminate, true, 'no completed file is not a fake percentage');
  assert.equal(starting.detail, 'Decoding R01.rec · 0 of 2 files');

  const queued = queueCardView(pendingOld, {
    matchId: 'old', name: pendingOld.name, state: 'queued', filesDone: 0, filesTotal: 1, file: null, error: null,
  });
  assert.equal(queued.kind, 'queued');
  assert.equal(queued.detail, 'Waiting to decode');
  assert.equal(queued.canClick, false);

  const failed = queueCardView(pendingOld, {
    matchId: 'old', name: pendingOld.name, state: 'failed', filesDone: 0, filesTotal: 1, file: null, error: 'parser failed',
  });
  assert.equal(failed.kind, 'failed');
  assert.equal(failed.label, 'Retry decode');
  assert.equal(failed.error, 'parser failed');
  assert.equal(failed.canClick, true);

  const fresh = queueCardView(pendingOld, null);
  assert.equal(fresh.kind, 'decode');
  assert.equal(fresh.label, 'Decode match');
  assert.equal(fresh.canClick, true);
});

test('queue summary reports honest counts and the primary action label', () => {
  const matches = [pendingOld, ready, pendingNew];
  const idle = queueSummary(status(), matches);
  assert.equal(idle.label, 'Decode all maps');
  assert.equal(idle.needed, 2);
  assert.equal(idle.note, '2 matches need decoding, newest first.');

  const running = queueSummary(status({
    running: true, progress: { done: 1, total: 2 }, queued: 1,
    entries: [{ matchId: 'old', name: pendingOld.name, state: 'queued', filesDone: 0, filesTotal: 1, file: null, error: null }],
  }), matches);
  assert.equal(running.active, true);
  assert.equal(running.label, 'Decoding 1 of 2 maps…');
  assert.match(running.note, /1 of 2 matches finished/);

  const done = queueSummary(status({ progress: { done: 2, total: 2 } }), [ready]);
  assert.equal(done.label, 'All maps decoded');
  assert.equal(done.needed, 0);
});

test('polling backs off on outages and stops only when idle and connected', () => {
  assert.equal(nextQueuePollDelay(true, 0), 1000);
  assert.equal(nextQueuePollDelay(true, 1), 1000);
  assert.equal(nextQueuePollDelay(true, 2), 2000);
  assert.equal(nextQueuePollDelay(true, 4), 5000);
  assert.equal(nextQueuePollDelay(true, 9), 5000);
  assert.equal(nextQueuePollDelay(false, 0), null);
  assert.equal(nextQueuePollDelay(false, 1), 1000, 'a failed initial status check reconnects');
});

test('inventory refreshes silently as matches finish and when the queue goes idle', () => {
  const active = status({
    running: true, progress: { done: 0, total: 2 },
    entries: [{ matchId: 'new', name: pendingNew.name, state: 'running', filesDone: 0, filesTotal: 2, file: null, error: null }],
  });
  const progressed = { ...active, progress: { done: 1, total: 2 } };
  const idle = status({ progress: { done: 2, total: 2 } });
  assert.equal(shouldRefreshInventory(null, active), false);
  assert.equal(shouldRefreshInventory(active, progressed), true);
  assert.equal(shouldRefreshInventory(progressed, idle), true);
  assert.equal(shouldRefreshInventory(idle, idle), false);
  assert.equal(queueIsActive(active), true);
  assert.equal(queueIsActive(idle), false);
  assert.equal(queueIsActive(status({ entries: [{ matchId: 'x', name: 'x', state: 'failed', filesDone: 0, filesTotal: 1, file: null, error: 'no' }] })), false);
});

test('silent inventory refresh retries with bounded backoff after a failure', () => {
  assert.equal(nextInventoryRefreshDelay(1), 1000);
  assert.equal(nextInventoryRefreshDelay(2), 2000);
  assert.equal(nextInventoryRefreshDelay(3), 4000);
  assert.equal(nextInventoryRefreshDelay(4), 5000);
  assert.equal(nextInventoryRefreshDelay(20), 5000);
});

test('uncertain enqueue responses reconcile from status without replaying POST', () => {
  assert.equal(isUncertainEnqueueError({ status: 0 }), true);
  assert.equal(isUncertainEnqueueError({ status: 502 }), true);
  assert.equal(isUncertainEnqueueError({ status: 202 }), true);
  assert.equal(isUncertainEnqueueError({ status: 403 }), false);
  assert.equal(isUncertainEnqueueError(new Error('plain')), false);
  assert.equal(isUncertainEnqueueError(null), false);

  const idle = status({ progress: { done: 1, total: 1 } });
  const runningOther = status({
    running: true, active: 'other', progress: { done: 1, total: 2 },
    entries: [{ matchId: 'other', name: 'Other', state: 'running', filesDone: 0, filesTotal: 1, file: null, error: null }],
  });
  const runningNew = status({
    running: true, active: 'new', progress: { done: 1, total: 2 },
    entries: [{ matchId: 'new', name: pendingNew.name, state: 'running', filesDone: 0, filesTotal: 2, file: null, error: null }],
  });
  const completedNew = status({ progress: { done: 2, total: 2 } });
  const failedNew = status({
    progress: { done: 2, total: 2 }, failed: 1,
    entries: [{ matchId: 'new', name: pendingNew.name, state: 'failed', filesDone: 0, filesTotal: 2, file: null, error: 'bad' }],
  });

  assert.equal(enqueueReflected(idle, runningNew, { matches: ['new'] }), true);
  assert.equal(enqueueReflected(idle, failedNew, { matches: ['new'] }), true);
  assert.equal(enqueueReflected(runningOther, runningOther, { matches: ['new'] }), false);
  assert.equal(enqueueReflected(idle, completedNew, { all: true }), true);
  assert.equal(enqueueReflected(runningOther, runningOther, { all: true }), false);
  assert.equal(enqueueReflected(runningOther, runningNew, { all: true }), true);
  assert.equal(enqueueReflected(idle, idle, { all: true }), false);
  assert.equal(enqueueReflected(idle, idle, { matches: ['new'] }), false);
  const first = { ...completedNew, batchId: 1 };
  const second = { ...completedNew, batchId: 2 };
  assert.equal(enqueueReflected(first, second, { matches: ['new'] }), true);
  assert.equal(shouldRefreshInventory(first, second), true);
});
