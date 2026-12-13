import assert from 'node:assert/strict';
import test from 'node:test';
import { assetPhase, assetProgressLabel, assetCountLabel } from '../src/lib/assets.ts';

const status = (patch = {}) => ({
  state: 'missing',
  blueprints: { have: 0, expected: 103 },
  operators: { have: 0, expected: 78 },
  progress: { done: 0, total: 181, current: null },
  error: null,
  lastRun: null,
  ...patch,
});

test('assetPhase hides ready assets and prompts for missing ones', () => {
  assert.equal(assetPhase(null), 'hidden');
  assert.equal(assetPhase(status()), 'prompt');
  assert.equal(assetPhase(status({ state: 'partial' })), 'prompt');
  assert.equal(assetPhase(status({ state: 'downloading' })), 'downloading');
  assert.equal(assetPhase(status({ state: 'error' })), 'error');
  assert.equal(assetPhase(status({ state: 'ready' })), 'hidden');
  assert.equal(assetPhase(status({ state: 'ready' }), true), 'done');
});

test('assetProgressLabel reports files, percent and the current item', () => {
  assert.equal(
    assetProgressLabel(status({ state: 'downloading', progress: { done: 0, total: 181, current: null } })),
    '0 of 181 files (0%)',
  );
  assert.equal(
    assetProgressLabel(status({ state: 'downloading', progress: { done: 90, total: 181, current: 'bank-2.jpg' } })),
    '90 of 181 files (50%) · bank-2.jpg',
  );
  assert.equal(
    assetProgressLabel(status({ state: 'downloading', progress: { done: 200, total: 181, current: null } })),
    '181 of 181 files (100%)',
  );
  assert.equal(
    assetProgressLabel(status({ state: 'downloading', progress: { done: 0, total: 0, current: 'ash.png' } })),
    'Preparing download… · ash.png',
  );
});

test('assetCountLabel summarizes both asset kinds', () => {
  assert.equal(
    assetCountLabel(status({ blueprints: { have: 4, expected: 103 }, operators: { have: 2, expected: 78 } })),
    '4/103 map sheets · 2/78 operator icons',
  );
});
