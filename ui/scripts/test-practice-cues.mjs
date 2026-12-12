import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRACTICE_CUE_FORMAT,
  buildPracticeCue,
  compatibleCues,
  compatibleFindings,
  parsePracticeCuesPayload,
  practiceCueId,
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
