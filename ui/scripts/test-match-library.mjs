import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_LIBRARY_FILTERS,
  filterMatches,
  libraryFacets,
  matchedPeople,
  matchCoverage,
} from '../src/lib/matchFilters.ts';
import { nextFileSelection } from '../src/lib/fileSelection.ts';
import { readFileSync } from 'node:fs';
import { knownMapName, knownMapSlug, MAP_LABELS } from '../src/lib/mapLabels.ts';
import { matchHeaderFacts } from '../src/lib/matchLibrary.ts';
import { matchMap } from '../src/lib/matchMap.ts';

const matches = [
  {
    id: 'a', name: 'Match-2026-12-01', files: ['R1.rec', 'R2.rec'],
    playedAt: '2026-12-01T19:00:00Z', mapName: 'Coastline', mode: 'standard',
    players: ['Alice', 'Bob'], reviewRounds: 2, aimIndexed: true,
    aimValidation: { status: 'validated', rounds: 2, excludedRounds: 0, unverified: false },
  },
  {
    id: 'b', name: 'Custom night', files: ['R1.rec'], playedAt: null,
    mapName: null, mode: null, players: null, reviewRounds: 0,
  },
  {
    id: 'c', name: 'Later', files: ['R1.rec', 'R2.rec', 'R3.rec'],
    playedAt: '2026-12-05T20:00:00Z', mapName: 'Lair', mode: 'custom',
    players: ['Alice'], decodedFiles: ['R1.rec'], reviewRounds: 1, aimIndexed: false,
    aimValidation: { status: 'partial', rounds: 3, excludedRounds: 2, unverified: false },
  },
];

const filtered = (patch) => filterMatches(matches, { ...EMPTY_LIBRARY_FILTERS, ...patch });

test('library filters combine map, mode, player, date and index state without filling unknowns', () => {
  assert.deepEqual(filtered({ map: 'Lair' }).map((m) => m.id), ['c']);
  assert.deepEqual(filtered({ mode: 'unknown' }).map((m) => m.id), ['b']);
  assert.deepEqual(filtered({ player: 'alice' }).map((m) => m.id), ['a', 'c']);
  assert.deepEqual(filtered({ indexed: 'pending' }).map((m) => m.id), ['c']);
  assert.deepEqual(filtered({ indexed: 'unindexed' }).map((m) => m.id), ['b']);
  assert.deepEqual(filtered({ from: '2026-12-02', to: '2026-12-31' }).map((m) => m.id), ['c']);
  assert.deepEqual(filtered({ text: 'bob' }).map((m) => m.id), ['a']);
});

test('played-with search matches partial names, needs every name, and never matches an unknown roster', () => {
  assert.deepEqual(filtered({ people: 'ali' }).map((m) => m.id), ['a', 'c']);
  assert.deepEqual(filtered({ people: 'ALI, bo' }).map((m) => m.id), ['a']);
  assert.deepEqual(filtered({ people: 'alice, nobody' }).map((m) => m.id), []);
  assert.deepEqual(filtered({ people: ' , ' }).map((m) => m.id), ['a', 'b', 'c']);
  assert.deepEqual(matchedPeople(matches[0], 'b, al'), ['Bob', 'Alice']);
  assert.equal(matchedPeople(matches[1], 'alice'), null, 'no decoded roster is not a match');
});

test('coverage filters distinguish current review coverage from Aim validation', () => {
  assert.deepEqual(filtered({ coverage: 'partial' }).map((m) => m.id), ['c']);
  assert.deepEqual(filtered({ coverage: 'reviewed' }).map((m) => m.id), ['a', 'c']);
  assert.deepEqual(filtered({ coverage: 'none' }).map((m) => m.id), ['b']);
  assert.deepEqual(filtered({ coverage: 'aim-validated' }).map((m) => m.id), ['a']);
  assert.deepEqual(filtered({ coverage: 'aim-excluded' }).map((m) => m.id), ['c']);
});

test('facets expose the unknown map separately and coverage labels stay truthful', () => {
  const facets = libraryFacets(matches);
  assert.deepEqual(facets.maps, ['Coastline', 'Lair']);
  assert.equal(facets.unknownMap, true);
  assert.deepEqual(facets.players, ['Alice', 'Bob']);
  assert.deepEqual(matchCoverage(matches[0]), { review: 'all rounds decoded', aim: 'Aim validated' });
  assert.deepEqual(matchCoverage(matches[1]), { review: 'not decoded', aim: 'Aim not indexed' });
  assert.deepEqual(matchCoverage(matches[2]), { review: '1/3 rounds decoded', aim: 'Aim update pending' });
});

test('no filter returns every match and empty map selections do not drop rows', () => {
  assert.equal(filtered({}).length, matches.length);
  assert.equal(filtered({ map: '' }).length, matches.length);
  assert.equal(filtered({ text: '   ' }).length, matches.length);
});

test('unknown mode is never classified as standard and validated coverage needs the gate', () => {
  assert.deepEqual(filtered({ mode: 'standard' }).map((m) => m.id), ['a']);
  assert.deepEqual(filtered({ mode: 'custom' }).map((m) => m.id), ['c']);
  const excluded = { ...matches[0], id: 'x', aimValidation: { ...matches[0].aimValidation, status: 'partial' } };
  const unverified = { ...matches[0], id: 'y', aimValidation: { ...matches[0].aimValidation, unverified: true } };
  assert.equal(filterMatches([excluded], { ...EMPTY_LIBRARY_FILTERS, coverage: 'aim-validated' }).length, 0);
  assert.equal(filterMatches([unverified], { ...EMPTY_LIBRARY_FILTERS, coverage: 'aim-validated' }).length, 0);
});

test('a date range ends at the next local midnight, including DST days', () => {
  const start = new Date(2026, 2, 8);
  const next = new Date(2026, 2, 9);
  const day = { id: 'dst', name: 'DST', files: ['R1.rec'], playedAt: new Date(2026, 2, 8, 12).toISOString() };
  assert.equal(filterMatches([day], { ...EMPTY_LIBRARY_FILTERS, from: '2026-03-08', to: '2026-03-08' }).length, 1);
  assert.equal(filterMatches([day], { ...EMPTY_LIBRARY_FILTERS, from: '2026-03-07', to: '2026-03-07' }).length, 0);
  // The end bound is the next local midnight, whatever this machine's DST rule is.
  assert.ok(next.getTime() - start.getTime() >= 23 * 3_600_000);
  const rolled = filterMatches([day], { ...EMPTY_LIBRARY_FILTERS, from: '2026-02-30' });
  assert.equal(rolled.length, 1, 'an invalid date is ignored, not silently rolled to March 2');
});

test('an explicit empty file selection survives an asynchronous match refresh', () => {
  const previous = { id: 'a', name: 'A', files: ['R1.rec', 'R2.rec'] };
  const refreshed = { ...previous };
  assert.deepEqual([...nextFileSelection(new Set(), previous, refreshed)], []);
  const partial = new Set(['R1.rec']);
  assert.deepEqual([...nextFileSelection(partial, previous, refreshed)], ['R1.rec']);
  const all = new Set(['R1.rec', 'R2.rec']);
  const grown = { ...previous, files: ['R1.rec', 'R2.rec', 'R3.rec'] };
  assert.deepEqual([...nextFileSelection(all, previous, grown)], ['R1.rec', 'R2.rec', 'R3.rec']);
  assert.deepEqual([...nextFileSelection(all, previous, { id: 'b', name: 'B', files: ['R1.rec'] })], ['R1.rec']);
});

test('match cards show header format, overtime, perspectives and duplicate flags', () => {
  const base = { id: 'x', name: 'X', files: ['R01.rec'] };
  assert.deepEqual(matchHeaderFacts(base), []);
  const context = {
    status: 'ok', reasons: [], rounds: 9, overtimeRoundsSeen: 1,
    label: '6 rounds + 3 overtime', overtime: true, perspectives: 2,
    playedAt: null, utcOffsets: [480], timeConflict: false, files: [],
  };
  assert.deepEqual(matchHeaderFacts({ ...base, context }),
    ['6 rounds + 3 overtime', 'Includes overtime', '2 perspectives']);
  assert.deepEqual(matchHeaderFacts({
    ...base, context: { ...context, overtime: false, perspectives: 1, timeConflict: true },
    duplicates: { suspected: true, files: ['R01.rec'], groups: [] },
  }), ['6 rounds + 3 overtime', 'Folder time disagrees', 'Possible duplicate copy']);
  assert.deepEqual(matchHeaderFacts({
    ...base, context: { ...context, label: null, overtime: false, perspectives: 0 },
    duplicates: { suspected: false, groups: [] },
  }), []);
});

test('every parser label resolves to the map3d title, so no build suffix reaches the screen', () => {
  const source = readFileSync(new URL('../../map3d.py', import.meta.url), 'utf8');
  const maps = [...source.matchAll(/"(\w+)": \{\s*"title": "([^"]+)",[^[]*?"native": \[([^\]]*)\]/g)];
  assert.deepEqual(maps.map(([, slug]) => slug).sort(), Object.keys(MAP_LABELS).sort());
  for (const [, slug, title, native] of maps) {
    assert.equal(MAP_LABELS[slug], title);
    for (const label of [title, slug, ...[...native.matchAll(/"([^"]+)"/g)].map(match => match[1])]) {
      assert.equal(knownMapSlug(label), slug, label);
      assert.equal(matchMap({ match: { map: label } }).name, title, label);
    }
  }
  assert.equal(knownMapName('NewMapY11'), null);
  assert.equal(matchMap({ match: { map: 'NewMapY11' } }).name, 'NewMapY11');
  assert.equal(matchMap({ match: { map: 'Map(1)' } }).name, 'Map(1)');
});
