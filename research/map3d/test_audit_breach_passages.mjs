import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assessObservation, cacheFixtures, drawnPlan } from './audit_breach_passages.mjs';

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

test('a parallel solid wall drawn across the lane blocks a cut off its centreline', () => {
  const blocker = { ...wall, kind: 'solid', a: [0, .1], b: [5, .1], thickness: .38 };
  const result = assess([opening], { effective: plan([wall, blocker]) });
  assert.equal(result.status, 'solid-still-blocking');
});

test('a track ending on the wall centreline has not cleared the far face', () => {
  const rows = [[9.8, 2, -.75, 3], [10, 2, -.5, 3], [10.2, 2, 0, 3]];
  const result = assessObservation({ ...row, began: 9.8, time: 10.2 }, wall, floor, plan([wall]),
    fixture([opening], rows));
  assert.equal(result.reason, 'actor-track-coverage');
});

test('a rounded crossing time cannot move a crossing before the displayed cut', () => {
  // The track crosses at 10.705714... s; the scan rounds that to 10.71 s.
  const rows = [[10, 2, -.75, 3], [10.25, 2, -.75, 3], [10.5, 2, -.6, 3], [10.74, 2, .1, 3], [10.9, 2, .45, 3]];
  const observation = { ...row, began: 10, time: 10.71 };
  assert.equal(assess([{ ...opening, time: 10.71 }], { observation, rows }).status, 'displayed-later');
  assert.equal(assess([{ ...opening, time: 10.7055 }], { observation, rows }).status, 'displayed-at-observation');
});

test('a cache missing a scan player leaves the lane unresolved, not unexplained', () => {
  const result = assessObservation(row, wall, floor, plan([wall]), { ...fixture([opening]), missing: ['B'] });
  assert.equal(result.status, 'unresolved-fixture');
  assert.equal(result.reason, 'incomplete-cache');
});

test('a cache round joins by its source-file round when the header reports another round', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
  try {
    writeFileSync(join(dir, 'cache.json'), JSON.stringify({
      schema: 'native/1', extractor: 'native_tracks/34', trackRate: '5hz', match: { map: 'outback' },
      provenance: { files: ['Match-2026-12-14_19-53-48-65640-R01.rec'] },
      rounds: [{ number: 6, build: '10079330', players: [{ name: 'A' }], tracks: { A: [[0, 0, 0, 0]] } }],
    }));
    const { entries, matches } = cacheFixtures([dir], new Set(['Match-2026-12-14_19-53-48-65640']), '5hz');
    assert.equal(matches, 1);
    assert.equal(entries.size, 1);
    const [entry] = entries.values();
    assert.equal(entry.fileRound, 1);
    assert.equal(entry.cacheRound, 6);
    assert.equal(JSON.parse([...entries.keys()][0])[1], 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
