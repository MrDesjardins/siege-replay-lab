import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NO_FILTERS, filterPoints, isSetupsHash, labelCounts, parseSetupsHash, sampleText, setupsHref, sideCounts, siteCounts, spots,
} from '../src/lib/typicalSetups.ts';

const p = (round, label, x, y, extra = {}) => ({
  round, label, operator: 'Hibana', side: 'attack', site: 'B', phase: 'action', t: 60, x, y, z: 10,
  floor: '1F', u: x * 10, v: y * 10, ...extra,
});
const points = [
  p(0, 'Claymore?', 40.1, -18.1), p(1, 'Claymore?', 40.9, -18.9), p(1, 'Claymore?', 40.4, -18.4, { t: 20, phase: 'prep' }),
  p(2, 'Mag-NET?', 52, -14, { side: 'defense', operator: 'Wamai', site: 'A' }),
  p(3, 'Gas?', 10, 10, { floor: null, u: null, v: null }),
];

test('filters combine and an empty label set means every kind', () => {
  assert.equal(filterPoints(points, NO_FILTERS).length, 5);
  assert.equal(filterPoints(points, { ...NO_FILTERS, labels: new Set(['Claymore?']) }).length, 3);
  assert.equal(filterPoints(points, { ...NO_FILTERS, side: 'defense' }).length, 1);
  assert.equal(filterPoints(points, { ...NO_FILTERS, phase: 'prep' }).length, 1);
  assert.equal(filterPoints(points, { ...NO_FILTERS, site: 'A' }).length, 1);
  assert.equal(filterPoints(points, { ...NO_FILTERS, floor: '1F' }).length, 4);
  // '' selects the points no registered floor holds; they are never silently dropped.
  assert.deepEqual(filterPoints(points, { ...NO_FILTERS, floor: '' }).map(x => x.label), ['Gas?']);
  assert.equal(filterPoints(points, { ...NO_FILTERS, side: null }).length, 0);
});

test('spots count distinct round files, not observations, and rank by them', () => {
  const found = spots(points.filter(x => x.floor), 2);
  assert.equal(found[0].label, 'Claymore?');
  assert.equal(found[0].count, 3);
  assert.equal(found[0].rounds, 2); // rounds 0 and 1; round 1 contributed two points
  assert.equal(found[0].labels['Claymore?'], 3);
  assert.deepEqual(found.map(s => s.rounds), [2, 1]);
  assert.ok(Math.abs(found[0].u - 404.7) < 1);
});

test('a spot with no placed point keeps its world position and has no pixel', () => {
  const [lone] = spots([points[4]], 2);
  assert.equal(lone.u, null);
  assert.equal(lone.floor, null);
  assert.equal(lone.x, 10);
});

test('cells never merge across floors', () => {
  const found = spots([p(0, 'Gas?', 5, 5, { floor: '1F' }), p(1, 'Gas?', 5, 5, { floor: '2F' })], 2);
  assert.equal(found.length, 2);
});

test('sample text names the denominator, singular and plural', () => {
  assert.equal(sampleText(points, 49), '5 observations in 4 of 49 round files');
  assert.equal(sampleText(points.slice(0, 1), 1), '1 observation in 1 of 1 round file');
  assert.equal(sampleText([], undefined), '0 observations in 0 round files');
  assert.deepEqual(labelCounts(points)[0], ['Claymore?', 3]);
});

test('side and site groups keep unknowns and rank by observations', () => {
  const extra = [...points, p(4, 'Frag?', 1, 1, { side: null, site: null })];
  assert.deepEqual(sideCounts(extra), [['attack', 4], ['defense', 1], ['unknown', 1]]);
  assert.deepEqual(siteCounts(extra), [['B', 4], ['A', 1], ['unknown', 1]]);
});

test('routes round-trip and reject odd map names', () => {
  assert.ok(isSetupsHash('#setups') && isSetupsHash('#setups?map=villa') && !isSetupsHash('#setupsx'));
  assert.equal(setupsHref('villa'), '#setups?map=villa');
  assert.equal(setupsHref(null), '#setups');
  assert.equal(parseSetupsHash('#setups?map=villa').map, 'villa');
  assert.equal(parseSetupsHash('#setups?map=../x').map, null);
  assert.equal(parseSetupsHash('#setups').map, null);
});
