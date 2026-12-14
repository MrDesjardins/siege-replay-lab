import assert from 'node:assert/strict';
import test from 'node:test';
import { attackSpawnGroups } from '../src/lib/spawnGroups.ts';

function round(labels, sides = ['Attack', 'Defense']) {
  const rosters = [['A', 'B', 'C'], ['X', 'Y']];
  return {
    teams: rosters.map((players, i) => ({ side: sides[i], won: null, players })),
    players: rosters.flat().map(name => ({ name, attackSpawn: labels[name] ?? null })),
  };
}

test('attackers who share a spawn label form one group', () => {
  assert.deepEqual(attackSpawnGroups(round({ A: 'North Gate', B: 'North Gate', C: 'North Gate' })),
    { state: 'ready', groups: [{ label: 'North Gate', players: ['A', 'B', 'C'] }] });
});

test('different labels form separate groups in roster order', () => {
  assert.deepEqual(attackSpawnGroups(round({ A: 'South Yard', B: 'North Gate', C: 'South Yard' })), {
    state: 'ready',
    groups: [{ label: 'South Yard', players: ['A', 'C'] }, { label: 'North Gate', players: ['B'] }],
  });
});

test('attackers without a label stay visible in a last unknown group', () => {
  assert.deepEqual(attackSpawnGroups(round({ B: 'North Gate', C: '  ' })), {
    state: 'ready',
    groups: [{ label: 'North Gate', players: ['B'] }, { label: null, players: ['A', 'C'] }],
  });
  assert.deepEqual(attackSpawnGroups(round({})),
    { state: 'ready', groups: [{ label: null, players: ['A', 'B', 'C'] }] });
});

test('an unknown side gives no groups, even if labels arrive', () => {
  assert.deepEqual(attackSpawnGroups(round({ A: 'North Gate' }, [null, null])), { state: 'side_unknown' });
  assert.deepEqual(attackSpawnGroups(round({ A: 'North Gate' }, [null, 'Defense'])), { state: 'side_unknown' });
});

test('an old payload without the field is reported as such', () => {
  const data = round({});
  data.players = data.players.map(({ name }) => ({ name }));
  assert.deepEqual(attackSpawnGroups(data), { state: 'not_in_data' });
});

test('a side swap groups the other team and never lists defenders', () => {
  const labels = { A: 'North Gate', X: 'East Dock', Y: 'East Dock' };
  const first = attackSpawnGroups(round(labels));
  const swapped = attackSpawnGroups(round(labels, ['Defense', 'Attack']));
  assert.deepEqual(first.groups.flatMap(group => group.players), ['A', 'B', 'C']);
  assert.deepEqual(swapped, { state: 'ready', groups: [{ label: 'East Dock', players: ['X', 'Y'] }] });
});
