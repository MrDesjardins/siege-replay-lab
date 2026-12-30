import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NO_FILTERS, UNPLACED, defaultFloor, filterPoints, gapNotes, isSetupsHash, labelCounts, operatorText,
  parseSetupsHash, readRounds, sampleText, setupsHref, spotText, spots,
} from '../src/lib/typicalSetups.ts';

const point = extra => ({
  round: 0, match: 0, label: 'Claymore?', operator: 'Ash', side: 'attack', site: 'A', phase: 'prep',
  t: 10, x: 1, y: 1, z: 1, floor: '1F', u: 100, v: 100, ...extra,
});

test('thrown items are left out until asked for', () => {
  const points = [point(), point({ label: 'Frag?' }), point({ label: 'Smoke?' })];
  assert.deepEqual(filterPoints(points, NO_FILTERS).map(p => p.label), ['Claymore?']);
  assert.equal(filterPoints(points, { ...NO_FILTERS, thrown: true }).length, 3);
});

test('side, time, site, kind and floor filters combine', () => {
  const points = [point(), point({ side: null }), point({ phase: 'action' }), point({ site: 'B' }),
    point({ label: 'Jammer?' }), point({ floor: '2F' }), point({ floor: null, u: null, v: null })];
  const count = patch => filterPoints(points, { ...NO_FILTERS, ...patch }).length;
  assert.equal(count({ side: 'attack' }), 6);
  assert.equal(count({ phase: 'action' }), 1);
  assert.equal(count({ site: 'B' }), 1);
  assert.equal(count({ labels: new Set(['Jammer?']) }), 1);
  assert.equal(count({ floor: '2F' }), 1);
  assert.equal(count({ floor: UNPLACED }), 1);
});

test('spots rank by distinct rounds, then matches, and never join floors', () => {
  const [first, second, third] = spots([
    point(), point({ x: 1.5 }), point({ x: 1.5, floor: '2F' }),
    point({ x: 9, round: 1 }), point({ x: 9, round: 2, match: 1 }),
  ]);
  assert.deepEqual([first.rounds, first.matches, first.count], [2, 2, 2]);
  assert.deepEqual([second.rounds, second.count, second.floor], [1, 2, '1F']);
  assert.equal(third.floor, '2F');
});

test('a mixed cell never credits one label with the rounds of another', () => {
  const [spot] = spots([
    point({ label: 'Banshee?' }), point({ label: 'Banshee?' }), point({ label: 'Banshee?' }),
    point({ label: 'Jammer?', round: 1 }), point({ label: 'Jammer?', round: 2 }),
  ]);
  assert.deepEqual([spot.label, spot.labelRounds, spot.rounds], ['Jammer?', 2, 3]);
  assert.deepEqual(spot.labels, { 'Banshee?': 1, 'Jammer?': 2 });
  assert.equal(spotText(spot, 10), 'Mixed: Jammer? in 2, any record in 3 of 10 rounds');
  assert.equal(spotText(spots([point()])[0], 10), 'Claymore? · 1 of 10 rounds');
});

test('an off-plan point has no plan position', () => {
  const [spot] = spots([point({ u: null, v: null })]);
  assert.deepEqual([spot.floor, spot.u, spot.v], [null, null, null]);
});

test('the page opens on the busiest floor, or off plan when nothing is placed', () => {
  const floors = ['B', '1F'];
  assert.equal(defaultFloor([point(), point({ floor: 'B' }), point()], floors), '1F');
  assert.equal(defaultFloor([point({ floor: null, u: null, v: null })], floors), UNPLACED);
  assert.equal(defaultFloor([], floors), 'B');
  assert.equal(defaultFloor([], []), UNPLACED);
});

test('a header-role operator is starred', () => {
  assert.equal(operatorText(point({ operator: 'Ace', basis: 'header role' })), 'Ace *');
  assert.equal(spots([point({ operator: 'Ace', basis: 'header role' })])[0].operators['Ace *'], 1);
});

test('counts are out of the read rounds of the chosen site', () => {
  const map = { readRounds: 9, sites: { A: 4 } };
  assert.equal(readRounds(map, 'any'), 9);
  assert.equal(readRounds(map, 'A'), 4);
  assert.equal(readRounds(map, 'B'), 0);
  assert.equal(sampleText([point(), point()], 4), '2 points in 1 of 4 read rounds');
  assert.deepEqual(labelCounts([point()], new Set(['Jammer?'])), [['Claymore?', 1], ['Jammer?', 0]]);
});

test('every kind of gap is named', () => {
  const overview = {
    matches: { pending: 1, excluded: [{}] },
    rounds: { unsupportedBuild: 2, unreadable: 3, unmapped: 4 },
    unidentified: { files: [{}, {}] },
    excludedFiles: [{}],
  };
  const text = gapNotes(overview).join(' | ');
  for (const part of ['1 match not analysed', '2 rounds on a game build', '3 rounds with no usable clock',
    '4 rounds on an unrecognised map', '2 recordings not identified', '1 match folder left out', '1 file left out'])
    assert.ok(text.includes(part), part);
  assert.deepEqual(gapNotes({ matches: { pending: 0, excluded: [] },
    rounds: { unsupportedBuild: 0, unreadable: 0, unmapped: 0 }, unidentified: { files: [] }, excludedFiles: [] }), []);
});

test('the setups hash carries only a safe map slug', () => {
  assert.equal(isSetupsHash('#setups'), true);
  assert.equal(isSetupsHash('#setups?map=villa'), true);
  assert.equal(isSetupsHash('#setupsx'), false);
  assert.deepEqual(parseSetupsHash(setupsHref('villa')), { map: 'villa' });
  assert.deepEqual(parseSetupsHash('#setups?map=../etc'), { map: null });
});
