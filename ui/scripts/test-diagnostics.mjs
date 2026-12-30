import assert from 'node:assert/strict';
import test from 'node:test';
import { needsSrlToken } from '../src/lib/appToken.ts';
import {
  diagnosticsKey, diagnosticsTarget, groupText, nextResetText, parserNotes, playerText,
  readableDiagnostics, reasonText, scoreboardCell, writeText,
} from '../src/lib/diagnostics.ts';

const decode = { id: 'm', files: ['a.rec', 'b.rec'], rounds: [{ number: 1, fileRevision: 'r1' }, { number: 2, fileRevision: 'r2' }] };

test('a round maps to its own file and revision', () => {
  assert.deepEqual(diagnosticsTarget(decode, 1), { file: 'b.rec', revision: 'r2' });
  assert.notEqual(diagnosticsKey('m', diagnosticsTarget(decode, 0)), diagnosticsKey('m', diagnosticsTarget(decode, 1)));
});

test('an old decode payload gives no target instead of a guess', () => {
  assert.equal(diagnosticsTarget({ id: 'm', rounds: [{ number: 1 }] }, 0), null);
  assert.equal(diagnosticsTarget({ ...decode, rounds: [{ number: 1 }, { number: 2 }] }, 0), null);
  assert.equal(diagnosticsTarget({ ...decode, files: ['a.rec'] }, 0), null);
  assert.equal(diagnosticsTarget(decode, 5), null);
});

test('only the known version for the requested revision is read', () => {
  const data = { version: 2, fileRevision: 'r1', parser: {}, scoreboard: {}, feedComparison: {}, clock: {}, objective: { counter: {} } };
  assert.equal(readableDiagnostics(data, 'r1'), true);
  assert.equal(readableDiagnostics(data, 'r2'), false);
  assert.equal(readableDiagnostics({ ...data, version: 1 }, 'r1'), false);
  assert.equal(readableDiagnostics({ ...data, objective: undefined }, 'r1'), false);
  assert.equal(readableDiagnostics(null, 'r1'), false);
});

test('parser notes never call an old or partial result verified', () => {
  const legacy = parserNotes({ partialReported: false, partial: {}, winnerFlags: 2, winConditions: ['DefusedBomb'] });
  assert.match(legacy[0], /not a verification/);
  assert.ok(legacy.some(note => note.startsWith('Conflict')));
  assert.ok(legacy.some(note => note.includes('(not verified): DefusedBomb')));
  const partial = parserNotes({ partialReported: true, partial: { winner: 'no_unique_score_gain', offRosterNames: 2 }, winnerFlags: 0, winConditions: [] });
  assert.equal(partial.length, 2);
});

test('a write without a time and a missing reset stay explicit', () => {
  const row = {
    write: { status: 'unknown', reason: 'unmatched_packet', tableS: null }, previousGroup: null, nextGroup: null,
    nextResetSegment: null, nextResetReason: 'no_subsequent_group',
  };
  assert.equal(writeText(row), reasonText('unmatched_packet'));
  assert.equal(groupText(row.nextGroup), 'none');
  assert.equal(nextResetText(row, []), 'No timer group follows this write.');
  const reset = { segment: 2, firstTableS: 142.313, countdownStartMs: 44760 };
  assert.equal(nextResetText({ ...row, nextResetSegment: 2 }, [reset]), 'Countdown 44.760 s begins at table 142.31 s');
});

test('unknown codes and names are shown as they are', () => {
  assert.equal(reasonText('new_code'), 'Reason: new_code');
  assert.equal(reasonText(null), '');
  assert.equal(playerText({ playerIndex: 3, name: null, side: null }), 'Player 4');
});

test('the session token is sent for diagnostics and app mutations only', () => {
  assert.equal(needsSrlToken('/api/matches/abc/diagnostics', 'POST'), true);
  assert.equal(needsSrlToken('/api/app/shutdown', 'post'), true);
  assert.equal(needsSrlToken('/api/matches/abc/decode', 'POST'), false);
  assert.equal(needsSrlToken('/api/matches/abc/diagnostics'), false);
});

test('a counter that was left out reads "not read", never zero', () => {
  const fields = { kills: { baseline: 1, last: 3, writeCount: 2 }, deaths: { baseline: 0, last: 0, writeCount: 0 } };
  assert.equal(scoreboardCell(fields, 'kills'), '1 → 3');
  assert.equal(scoreboardCell(fields, 'deaths'), '0 (no write)');
  for (const name of ['assists', 'fourth', 'score']) assert.equal(scoreboardCell(fields, name), 'not read');
  assert.equal(scoreboardCell({}, 'kills'), 'not read');
  assert.match(reasonText('unverified_match_type'), /match type/);
});
