import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeCovers,
  decodedReviewIndex,
  matchesDecodeSnapshot,
  reviewFileState,
  reviewScope,
  roundFromFile,
  verifiedReviewDecode,
} from '../src/lib/roundReadiness.ts';
import { parseReviewLink } from '../src/live/reviewLink.ts';

const match = (fields = {}) => ({
  id: 'm1',
  name: 'Match 1',
  files: ['R01.rec', 'R02.rec', 'R03.rec'],
  ...fields,
});

test('derived Review, Native and Coaching evidence must match every decoded filename and stamp', () => {
  const decoded = { id: 'm1', files: ['R01.rec', 'R02.rec'], rounds: [{ fileRevision: 'one' }, { fileRevision: 'two' }] };
  assert.equal(matchesDecodeSnapshot(decoded, { 'R02.rec': 'two', 'R01.rec': 'one' }), true);
  assert.equal(matchesDecodeSnapshot(decoded, { 'R01.rec': 'one' }), false, 'a different subset');
  assert.equal(matchesDecodeSnapshot(decoded, { 'R01.rec': 'one', 'R02.rec': 'new' }), false, 'same scope with changed file');
  assert.equal(matchesDecodeSnapshot(decoded, { 'R01.rec': 'one', 'R02.rec': 'two', 'R03.rec': 'three' }), false, 'superset is also a different snapshot');
  assert.equal(matchesDecodeSnapshot(decoded), false);
});

test('the canonical Decode target resolves same-number rounds and refuses a different file stamp', () => {
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  const files = ['R01.rec', 'Copy-R01.rec'];
  const first = { number: 1, fileRevision: a }, second = { number: 1, fileRevision: b };
  const both = { files, rounds: [first, second], revisionFile: 'Copy-R01.rec' };
  const link = parseReviewLink(`#review?match=m1&round=1&files=R01.rec&files=Copy-R01.rec&revisionFile=copy-r01.REC&revision=${b}`);
  assert.equal(decodedReviewIndex(both, files, link), 1);
  assert.equal(decodedReviewIndex(both, files, { ...link, revision: a }), -1);
  assert.equal(decodedReviewIndex({ ...both, revisionFile: undefined }, files, parseReviewLink('#review?match=m1&round=1')), -1);
  const single = parseReviewLink('#review?match=m1&round=1&file=r01.REC');
  assert.equal(decodedReviewIndex({ files: files.slice(0, 1), rounds: [first] }, files.slice(0, 1), single), 0);
  assert.equal(decodedReviewIndex(both, files, single), -1);
});

test('readiness comes only from the server verified decode stamps', () => {
  const listed = match({ decodedFiles: ['R01.rec', 'R02.rec'], changedFiles: ['R03.rec'], aimIndexed: true });
  assert.equal(reviewFileState(listed, 'R01.rec'), 'current');
  assert.equal(reviewFileState(listed, 'R02.rec'), 'current');
  // A file the service saw change is not current even if it was decoded before.
  assert.equal(reviewFileState(listed, 'R03.rec'), 'changed');
  // A pending Aim index says nothing about review readiness.
  const aimOnly = match({ decodedFiles: [], changedFiles: [], aimIndexed: true, aimValidation: { status: 'validated' } });
  assert.deepEqual(reviewScope(aimOnly, ['R01.rec']), { total: 1, current: 0, changed: 0, new: 1, missing: 0, ready: false });
});

test('the exact selected scope is ready only when every selected file is current', () => {
  const listed = match({ decodedFiles: ['R01.rec', 'R02.rec'], changedFiles: ['R03.rec'] });
  assert.deepEqual(reviewScope(listed, ['R01.rec', 'R02.rec']), { total: 2, current: 2, changed: 0, new: 0, missing: 0, ready: true });
  assert.deepEqual(reviewScope(listed, ['R01.rec', 'R03.rec']), { total: 2, current: 1, changed: 1, new: 0, missing: 0, ready: false });
  assert.deepEqual(reviewScope(listed, ['R01.rec', 'R02.rec', 'R03.rec']),
    { total: 3, current: 2, changed: 1, new: 0, missing: 0, ready: false });
  assert.equal(reviewScope(listed, []).ready, false);
  assert.equal(reviewScope(listed, ['R01.rec', 'R98.rec']).ready, false);
  assert.equal(reviewScope(listed, ['R01.rec', 'R98.rec']).missing, 1);
});

test('Open can reuse a browser decode only for the serviceâ€™s exact current snapshot', () => {
  const files = ['R01.rec', 'R02.rec'];
  const listed = match({ decodedFiles: files, fileRevisions: { 'R01.rec': 'one', 'R02.rec': 'two' } });
  const decoded = { id: 'm1', files, rounds: [{ fileRevision: 'one' }, { fileRevision: 'two' }] };
  assert.equal(verifiedReviewDecode(decoded, listed, files), true);
  assert.equal(verifiedReviewDecode(decoded, { ...listed, id: 'm2' }, files), false, 'common filenames do not identify a match');
  assert.equal(verifiedReviewDecode(decoded, { ...listed, fileRevisions: { ...listed.fileRevisions, 'R02.rec': 'new' } }, files), false);
  assert.equal(verifiedReviewDecode(decoded, { ...listed, decodedFiles: ['R01.rec'] }, files), false);
  assert.equal(verifiedReviewDecode(decoded, listed, ['R02.rec']), false, 'the server must activate the selected subset');
});

test('an in-memory decode must cover exactly the selected files', () => {
  assert.equal(decodeCovers(['R01.rec', 'R02.rec'], ['R02.rec', 'R01.rec']), true);
  assert.equal(decodeCovers(['R01.rec', 'R02.rec'], ['R01.rec']), false);
  assert.equal(decodeCovers(['R01.rec'], ['R01.rec', 'R02.rec']), false);
  assert.equal(decodeCovers(null, ['R01.rec']), false);
  assert.equal(decodeCovers(['R01.rec'], []), false);
});

test('a round label is read only from a saved round filename', () => {
  assert.equal(roundFromFile('Match-A-R04.rec'), 4);
  assert.equal(roundFromFile('match_a_r10.rec'), 10);
  assert.equal(roundFromFile('R01.rec'), 1);
  assert.equal(roundFromFile('Match-A.rec'), null);
  assert.equal(roundFromFile('Match-A-R00.rec'), 0);
});
