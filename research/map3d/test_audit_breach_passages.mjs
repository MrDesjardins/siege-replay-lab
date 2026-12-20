import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessObservation, drawnPlan } from './audit_breach_passages.mjs';

const wall = { a: [0, 0], b: [5, 0], kind: 'breakable', thickness: .2 };
const solid = { ...wall, kind: 'solid' };
const floor = { name: '1F', zBase: 3, zBand: [2.5, 5.5], height: 3, walls: [wall] };
const row = { kind: 'passage', player: 'A', direction: 1, x: 2, y: 0, began: 10, time: 10.4, zBase: 3 };
const track = [[10, 2, -.5, 3], [10.2, 2, -.1, 3], [10.4, 2, .5, 3]];
const opening = { wall, floor: '1F', kind: 'rotate', source: 'crossings', time: 12, along: 2 };
const fixture = (changes, rows = track) => ({
  changes, model: { duration: 180, deaths: new Map(), players: [{ name: 'A', track: rows }] },
});
const plan = (walls, overrides = {}) => ({
  walls, windows: [], suppressed: { walls }, reviewed: { walls, passages: [], sills: [] }, ...overrides,
});
const assess = (changes, { observation = row, effective = plan([wall]), rows = track, level = floor } = {}) =>
  assessObservation(observation, wall, level, effective, fixture(changes, rows));

test('the first modeled clearance and its cause are kept separate from the original crossing', () => {
  const future = assess([opening]);
  assert.equal(future.status, 'displayed-later');
  assert.equal(future.displayFrom, 12);
  assert.equal(future.cuts[0].opening.reason, 'paired-crossings');
  assert.equal(assess([{ ...opening, time: 10.401 }]).status, 'displayed-later');
  const earlier = assess([{
    ...opening, time: 8, source: 'action', action: { basis: 'device', label: 'Thermite?', crossings: [10.4] },
  }]);
  assert.equal(earlier.status, 'displayed-at-observation');
  assert.deepEqual(earlier.cuts[0].opening.confirmingCrossings, [10.4]);
});

test('a cut must clear the same drawn panel and location', () => {
  assert.equal(assess([{ ...opening, floor: '2F' }]).status, 'unexplained-soft');
  assert.equal(assess([{ ...opening, along: 3.25 }]).status, 'unexplained-soft');
  const backing = { ...wall, a: [0, .2], b: [5, .2] };
  assert.equal(assess([{ ...opening, wall: backing }]).status, 'unexplained-soft');
  assert.equal(assess([{ ...opening, kind: 'activity' }]).status, 'unexplained-soft');
  assert.equal(assess([opening], { effective: plan([solid]) }).status, 'solid-still-blocking');
  assert.equal(assess([{ ...opening, wall: { ...wall } }]).status, 'displayed-later');
});

test('a wider cut preserves the time of an earlier clearance and times a new lane separately', () => {
  const widened = { ...opening, kind: 'breach', time: 20, along: 2.5, widens: opening };
  assert.equal(assess([opening, widened]).displayFrom, 12);
  const otherLane = { ...row, x: 3.3 };
  const otherTrack = track.map(([t, x, y, z]) => [t, x + 1.3, y, z]);
  const result = assess([opening, widened], { observation: otherLane, rows: otherTrack });
  assert.equal(result.displayFrom, 20);
  assert.equal(result.cuts[0].opening.reason, 'later-paired-crossings-widen');
});

test('published and reviewed passages stay distinct from filtered or still blocking geometry', () => {
  assert.equal(assess([], { observation: { ...row, publishedOpen: true }, effective: plan([]) }).reason, 'published-passage');
  assert.equal(assess([], { observation: { ...row, publishedOpen: true }, effective: plan([solid]) }).status,
    'solid-still-blocking');
  assert.equal(assess([], { effective: plan([], { reviewed: { walls: [wall], passages: [] } }) }).reason, 'coastline-balcony');
  assert.equal(assess([], { effective: plan([], { suppressed: { walls: [wall] } }) }).reason, 'reviewed-plan');
  assert.equal(assess([], { effective: plan([]) }).reason, 'detail-suppression');
  assert.equal(assess([], { effective: plan([], { windows: [wall] }) }).reason, 'window');
});

test('wrong elevation, held positions, missing coverage and unrelated movement remain unresolved', () => {
  assert.equal(assess([opening], { observation: { ...row, zBase: 6 } }).reason, 'floor-elevation');
  assert.equal(assess([opening], { rows: [track[0], track[2]] }).reason, 'actor-track-coverage');
  assert.equal(assess([opening], { rows: track.map(r => [...r, null, 'held']) }).reason, 'actor-track-coverage');
  assert.equal(assess([opening], { rows: track.map(([t, x, y]) => [t, x, y, 6]) }).reason, 'actor-track-coverage');
  assert.equal(assess([opening], { rows: track.map(([t, x, y, z]) => [t, x + 1, y, z]) }).reason, 'actor-track-coverage');
  assert.equal(assessObservation(row, wall, floor, plan([wall]), null).reason, 'cache-round');
});

test('the current Coastline deck filters matching solid and soft walls from the audit plan', () => {
  const map = JSON.parse(readFileSync(new URL('./coastline.json', import.meta.url), 'utf8'));
  const upper = map.floors.find(floor => floor.name === '2F');
  const effective = drawnPlan(map, upper);
  assert.ok(effective.reviewed.walls.some(w => w.kind === 'solid' && !effective.walls.includes(w)));
  assert.ok(effective.walls.some(w => w.kind === 'breakable'));
});
