import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRACTICE_CUE_FORMAT,
  buildPracticeCue,
  compatibleCues,
  compatibleFindings,
  parsePracticeCuesPayload,
  practiceCueId,
  resolveSetupCue,
  setupCueFindingId,
  setupCueReference,
  setupCueReminder,
} from '../src/lib/practiceCues.ts';
import { findingFromStory } from '../src/lib/storyFinding.ts';

const context = {
  matchId: 'match-1',
  matchName: 'Saved match',
  map: 'Coastline',
  player: 'P1',
  side: 'Defense',
  site: '1F Kitchen',
};

function finding(overrides = {}) {
  return {
    id: 'isolated_death:2:100:P1',
    category: 'isolated_death',
    severity: 'medium',
    impact: 78,
    title: 'P1 died isolated',
    whyItMatters: '',
    round: 2,
    t: 100,
    clock: '2:05',
    players: ['P1', 'E1'],
    subject: 'P1',
    evidence: {},
    jump: {
      round: 2,
      t: 100,
      clock: '2:05',
      players: ['P1', 'E1'],
      eventId: 'kill:100:E1:P1',
      floor: '1F',
    },
    ...overrides,
  };
}

function round(number, site, side, findings) {
  return {
    number,
    site,
    findings,
    playerStats: { P1: { side } },
    teamStats: [{ team: 1, side, players: ['P1'] }],
  };
}

test('a cue keeps exact event identity and rejects an untimed, unlinked finding', () => {
  const result = buildPracticeCue(finding(), context);
  assert.equal(result.ok, true);
  assert.equal(result.cue.eventId, 'kill:100:E1:P1');
  assert.equal(result.cue.round, 2);
  assert.equal(result.cue.map, 'Coastline');
  assert.equal(result.cue.site, '1F Kitchen');
  assert.equal(result.cue.side, 'Defense');
  assert.equal(result.cue.id, practiceCueId(result.cue));

  const untimed = buildPracticeCue(finding({
    t: null,
    clock: null,
    jump: { round: 2, t: null, clock: null, players: ['P1'], eventId: null },
  }), context);
  assert.equal(untimed.ok, false);
  assert.match(untimed.reason, /no event identity or verified round time/);
});

test('cue identity does not depend on array position and survives validation', () => {
  const result = buildPracticeCue(finding(), context);
  const payload = JSON.stringify({ format: PRACTICE_CUE_FORMAT, cues: [result.cue] });
  const parsed = parsePracticeCuesPayload(payload);
  assert.equal(parsed.error, null);
  assert.equal(parsed.cues.length, 1);
  assert.equal(parsed.cues[0].id, result.cue.id);

  const bad = parsePracticeCuesPayload(JSON.stringify({
    format: PRACTICE_CUE_FORMAT,
    cues: [{ ...result.cue, eventId: null, t: null }],
  }));
  assert.equal(bad.cues.length, 0);
  assert.equal(bad.rejected, 1);
});

test('compatible findings require later rounds with matching player, side, site and category', () => {
  const cue = buildPracticeCue(finding(), context).cue;
  const otherFinding = finding({ round: 4, id: 'other', subject: 'P2', players: ['P2'] });
  const rounds = [
    round(2, '1F Kitchen', 'Defense', [finding()]),
    round(4, '1F Kitchen', 'Defense', [otherFinding]),
    round(5, '1F Kitchen', 'Attack', [finding({ round: 5 })]),
    round(6, '2F Office', 'Defense', [finding({ round: 6 })]),
    round(7, '1F Kitchen', 'Defense', [finding({ round: 7, category: 'untraded_death' })]),
    round(8, '1F Kitchen', 'Defense', [finding({ round: 8 })]),
  ];
  const matches = compatibleFindings(cue, rounds);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].round.number, 8);
  assert.equal(matches[0].relation, 'same player');
});

test('compatible cues use later replay timestamps, not note creation dates', () => {
  const cue = buildPracticeCue(finding(), { ...context, matchName: 'Match-2026-12-06_20-00-00-1' }).cue;
  const other = {
    ...cue,
    id: 'other',
    matchId: 'match-2',
    matchName: 'Match-2026-12-07_20-00-00-1',
    createdAt: '2026-12-07T00:00:00.000Z',
  };
  const earlier = { ...other, id: 'earlier', matchName: 'Match-2026-12-05_20-00-00-1' };
  const differentMap = { ...other, id: 'map', map: 'Border' };
  // A cue saved before map titles were stored still matches the same map.
  const rawCue = { ...cue, map: 'CoastlineY10' };
  const idCue = { ...other, id: 'raw', map: 'Map(436375283234)' };
  assert.deepEqual(compatibleCues(rawCue, [other, idCue, differentMap]).map(entry => entry.id), [other.id, 'raw']);
  const matches = compatibleCues(cue, [cue, other, earlier, differentMap]);
  assert.deepEqual(matches.map((entry) => entry.id), ['other']);
});

test('distinct time-only findings at the same checkpoint retain separate cue identities', () => {
  const a = buildPracticeCue(finding({ id: 'a', jump: { eventId: null } }), context).cue;
  const b = buildPracticeCue(finding({ id: 'b', jump: { eventId: null } }), context).cue;
  assert.notEqual(a.id, b.id);
});

test('round-story items adapt to the map jump shape without inventing a clock', () => {
  const adapted = findingFromStory({
    kind: 'spacing',
    category: 'spacing_change',
    severity: 'info',
    impact: 32,
    title: 'Spread grew',
    t: 120,
    clock: null,
    players: ['P1', 'P2'],
    evidence: {},
    jump: { round: 3, t: 120, clock: null, players: ['P1', 'P2'], eventId: null },
  }, 3);
  assert.equal(adapted.round, 3);
  assert.equal(adapted.t, 120);
  assert.equal(adapted.clock, null);
  assert.equal(adapted.jump.round, 3);
});

function setupCue(overrides = {}, contextOverrides = {}) {
  const revision = 'a'.repeat(64);
  const id = JSON.stringify([12, 139.272, 59.703, 1.2, 0, 1]);
  const built = buildPracticeCue({
    id,
    category: 'setup_review',
    severity: 'info',
    impact: 0,
    title: 'Hibana · Claymore? · 1F',
    whyItMatters: 'Earlier observation near a death. Cause unknown.',
    round: 2,
    t: 59.703,
    clock: null,
    players: [],
    evidence: {},
    jump: { round: 2, t: 59.703, clock: null, players: [], floor: '1F' },
  }, { matchId: 'match-a', matchName: 'Match A', file: 'Match-a-R02.rec', map: 'Villa', player: 'P1', side: 'Defense', site: null, revision, ...contextOverrides });
  assert.equal(built.ok, true);
  return { ...built.cue, note: 'Check the ground outside before vaulting.', ...overrides };
}

test('a setup cue reminder appears on another match with the same map and side', () => {
  const cue = setupCue();
  assert.equal(setupCueReminder([cue], { map: 'Villa', side: 'Defense', player: 'P1', matchId: 'match-b', round: 2 }), cue);
  assert.equal(setupCueReminder([cue], { map: 'Villa', side: 'Defense', player: 'P1', matchId: 'match-a', round: 3 }), cue);
  assert.equal(setupCueReminder([cue], { map: 'Villa', side: 'Defense', player: 'P1', matchId: 'match-a', round: 2 }), null);
  assert.equal(setupCueReminder([cue], { map: 'Bank', side: 'Defense', player: 'P1', matchId: 'match-b', round: 2 }), null);
  assert.equal(setupCueReminder([cue], { map: 'Villa', side: 'Attack', player: 'P1', matchId: 'match-b', round: 2 }), null);
});

test('a setup cue opens only its own source match, file, revision and event', () => {
  const cue = setupCue();
  const revision = 'a'.repeat(64);
  const matchA = { id: 'match-a', files: ['Match-a-R02.rec'], fileRevisions: { 'Match-a-R02.rec': revision } };
  const decodeB = { id: 'match-b', files: ['Match-b-R02.rec'],
    rounds: [{ number: 2, fileRevision: 'b'.repeat(64) }] };
  const resolved = resolveSetupCue(cue, { decode: decodeB, matches: [matchA] });
  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.target, {
    matchId: 'match-a', round: 2, file: 'Match-a-R02.rec', revision,
    eventIndex: 12, eventT: 139.272, candidate: { time: 59.703, x: 1.2, y: 0, z: 1 },
  });
  const missing = resolveSetupCue(cue, { decode: decodeB, matches: [] });
  assert.equal(missing.ok, false);
  const changed = resolveSetupCue(cue, { decode: decodeB,
    matches: [{ ...matchA, fileRevisions: { 'Match-a-R02.rec': 'c'.repeat(64) } }] });
  assert.equal(changed.ok, false);
  assert.match(changed.reason, /revision/);
  const changedFile = resolveSetupCue(cue, { decode: decodeB, matches: [{ ...matchA, changedFiles: ['Match-a-R02.rec'] }] });
  assert.equal(changedFile.ok, false);
  const ownDecode = resolveSetupCue(cue, { decode: { id: 'match-a', files: ['Match-a-R02.rec'],
    rounds: [{ number: 2, fileRevision: revision }] }, matches: [] });
  assert.equal(ownDecode.ok, true);
  const ownChanged = resolveSetupCue(cue, { decode: { id: 'match-a', files: ['Match-a-R02.rec'],
    rounds: [{ number: 2, fileRevision: 'c'.repeat(64) }] }, matches: [] });
  assert.equal(ownChanged.ok, false);
});

test('a setup cue uses its saved file name for any .rec filename', () => {
  const revision = 'a'.repeat(64);
  const cue = setupCue({}, { file: 'capture.rec' });
  const matchA = { id: 'match-a', files: ['capture.rec', 'Match-a-R02.rec'],
    fileRevisions: { 'capture.rec': revision, 'Match-a-R02.rec': revision } };
  const resolved = resolveSetupCue(cue, { matches: [matchA], decode: null });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.target.file, 'capture.rec');
  const missing = resolveSetupCue(cue, { matches: [{ ...matchA, files: ['Match-a-R02.rec'] }] });
  assert.equal(missing.ok, false);
});

test('inventory changed or revision conflicts override a matching in-memory decode', () => {
  const cue = setupCue();
  const revision = 'a'.repeat(64);
  const file = 'Match-a-R02.rec';
  const decode = { id: 'match-a', files: [file], rounds: [{ number: 2, fileRevision: revision }] };
  const base = { id: 'match-a', files: [file], fileRevisions: { [file]: revision } };
  assert.equal(resolveSetupCue(cue, { decode, matches: [base] }).ok, true);
  assert.equal(resolveSetupCue(cue, { decode, matches: [{ ...base, changedFiles: [file] }] }).ok, false);
  assert.equal(resolveSetupCue(cue, { decode, matches: [{ ...base, fileRevisions: { [file]: 'c'.repeat(64) } }] }).ok, false);
  assert.equal(resolveSetupCue(cue, { decode, matches: [{ ...base, files: [] }] }).ok, false);
});

test('setup cue identity includes label and operator; old cues stay readable', () => {
  const base = { time: 59.703, x: 1.2, y: 0, z: 1 };
  const clay = { ...base, label: 'Claymore?', operator: 'Hibana' };
  const edd = { ...base, label: 'EDD?', operator: 'Kapkan' };
  assert.notEqual(setupCueFindingId(12, 139.272, clay), setupCueFindingId(12, 139.272, edd));
  const built = setupCue({ findingId: setupCueFindingId(12, 139.272, clay) });
  const reference = setupCueReference(built);
  assert.deepEqual(reference, { eventIndex: 12, eventT: 139.272, candidate: clay });
  const old = setupCueReference(setupCue());
  assert.deepEqual(old.candidate, base);
  const malformed = setupCue({ findingId: JSON.stringify([12, 139.272, 59.703, 1.2, 0, 1, 'Claymore?']) });
  assert.equal(setupCueReference(malformed), null);
  const blank = setupCue({ findingId: JSON.stringify([12, 139.272, 59.703, 1.2, 0, 1, 'Claymore?', ' ']) });
  assert.equal(setupCueReference(blank), null);
});
