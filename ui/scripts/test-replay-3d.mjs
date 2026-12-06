import assert from 'node:assert/strict';
import test from 'node:test';
import { movingActors, replay3DChoices } from '../src/lib/replay3d.ts';

const matchId = 'Service ID / special%';
const player = 'Player.A';
const row = (id, fields) => ({ id, matchId, round: 7, player, enemy: 'Opponent-B', t: 50 + id, ...fields });
const death = row(1, { clock: '02:02', outcome: 'lost', playerDied: true });
const kill = row(2, { clock: '2:01', outcome: 'won', playerKilled: true });
const contact = row(3, { clock: '2:00', outcome: 'none', confidence: 'proximity_only' });
const match = (entries) => ({ match: { matchId }, rounds: [
  { round: 4, engagements: [row(4, { round: 4, outcome: 'lost' })] },
  { round: 7, engagements: entries },
] });

test('theater default uses the selected elimination before a death, with match, round and POV enforced', () => {
  const foreign = [row(5, { matchId: 'Another ID' }), row(6, { round: 4 }), row(7, { player: 'Someone else' })];
  const current = match([contact, ...foreign, death, kill]);
  const event = { kind: 'Kill', event_index: 30, clock: '02:01', actor: 'Player.A', target: 'Opponent-B' };
  assert.deepEqual(replay3DChoices(current, matchId, 7, player, event)
    .map(({ engagement, reason }) => [engagement.id, reason]), [[2, 'selected event'], [1, 'death'], [3, 'close contact']]);
  assert.deepEqual(replay3DChoices(current, 'another match', 7, player, event), []);
  assert.deepEqual(replay3DChoices(current, matchId, 6, player, event), []);
});

test('a clock or actor match in the wrong kill direction cannot masquerade as the selected event', () => {
  const event = { kind: 'Kill', clock: '2:01', actor: 'Opponent-B', target: 'Player.A' };
  const current = match([kill, death]);
  assert.equal(replay3DChoices(current, matchId, 7, player, event)[0].reason, 'death');
  assert.equal(replay3DChoices(current, matchId, 7, player, { ...event, clock: '2:02' })[0].reason, 'selected event');
});

test('a repeated clock with ambiguous participants keeps the death fallback', () => {
  const event = { kind: 'Kill', clock: '2:01', actor: player, target: kill.enemy };
  const current = match([kill, death, row(8, { clock: '2:01', outcome: 'won' })]);
  assert.equal(replay3DChoices(current, matchId, 7, player, event)[0].reason, 'death');
});

test('a theater preview requires multiple finite positions inside the playback window', () => {
  const detail = { window: { t0: 5, t1: 10 }, actors: [
    { name: 'No track', track: [] },
    { name: 'Out of range', track: [[1, 10, 20, 30], [2, 10, 20, 30]] },
    { name: 'Only one sample', track: [[5, 1, 2, 3], [5, 1, 2, 3], [6, null, null, null]] },
    { name: player, track: [[5, 1, 2, 3], [6, 2, 2, 3]] },
  ] };
  assert.deepEqual(movingActors(detail), [player]);
  assert.deepEqual(movingActors({ ...detail, window: null }), []);
});
