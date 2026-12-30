import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as wording from '../src/lib/deathPatterns.ts';
import { deathHref, identityNotice, patternSummary, patternTitle, rowHeading, setupText, sideLabel, verifiedProfileId } from '../src/lib/deathPatterns.ts';
import { parseReviewLink, REVIEW_COACH_TABS } from '../src/live/reviewLink.ts';

const setup = { label: 'Jammer?', operator: 'Mute', distance: 2.34, age: 31.6, time: 70.5, point: [1, 2, 3] };
const row = (overrides = {}) => ({
  matchId: 'm-1', matchName: 'Match-1', playedAt: '2026-12-12T20:00:00Z', round: 3, file: 'R03.rec',
  revision: 'ab12'.repeat(16), eventIndex: 4, feedIndex: 7, t: 101.2, clock: '2:04', phase: 'action', player: 'Me',
  side: 'Defense', operator: 'Kapkan', floor: '1F', point: [5, 6, 3], room: null, roomDistance: null,
  setupCount: 1, setups: [setup], ...overrides,
});
const pattern = (kind, overrides = {}) => ({ id: 'p', kind, map: 'villa', mapName: 'Villa', floor: '1F', side: 'Defense',
  area: kind === 'room' ? 'Aviator Room' : null, deaths: 4, matches: 2, nearSetup: 3, rows: [row()], ...overrides });

test('pattern wording is observation only', () => {
  assert.equal(patternTitle(pattern('setup')), 'Villa · 1F · defence');
  assert.equal(patternTitle(pattern('room')), 'Villa · 1F · defence · near Aviator Room');
  assert.equal(patternSummary(pattern('setup')), '4 deaths in 2 matches, each within 5 m of an earlier placement');
  assert.equal(patternSummary(pattern('area')), '4 deaths in 2 matches; 3 near an earlier placement');
  assert.equal(patternSummary(pattern('area', { nearSetup: 0, deaths: 3 })), '3 deaths in 2 matches');
  assert.equal(patternSummary(pattern('room')), '4 deaths in 2 matches, near the printed name “Aviator Room”');
  for (const kind of ['setup', 'room', 'area']) {
    const text = [patternTitle(pattern(kind)), patternSummary(pattern(kind)), setupText(row())].join(' ');
    assert.doesNotMatch(text, /killed|caused|because|trap(ped)?\b/i);
  }
  assert.equal(sideLabel('Attack'), 'attack');
  assert.equal(sideLabel(null), 'side unknown');
});

test('a death lists its nearest earlier placement and the rest as a count', () => {
  assert.equal(setupText(row()), 'Near an earlier Mute · Jammer? · 2.3 m, placed 32 s before');
  assert.equal(setupText(row({ setups: [{ ...setup, basis: 'header role' }] })),
    'Near an earlier Mute · Jammer? * · 2.3 m, placed 32 s before', 'marked as Rewind the setup marks it');
  assert.equal(setupText(row({ setupCount: 3 })), 'Near an earlier Mute · Jammer? · 2.3 m, placed 32 s before (+2 more)');
  assert.equal(setupText(row({ setupCount: 0, setups: [] })), 'No earlier placement within 5 m');
  assert.match(rowHeading(row()), /R3 · 2:04 · Kapkan$/);
  assert.match(rowHeading(row({ playedAt: null, clock: null, operator: null })), /^Unknown date · R3 · 1:41$/);
});

test('a death opens its exact round, file, revision and feed event', () => {
  const link = parseReviewLink(deathHref(row(), 'Me'));
  assert.equal(link.matchId, 'm-1');
  assert.equal(link.round, 3);
  assert.equal(link.player, 'Me');
  assert.equal(link.file, 'R03.rec');
  assert.equal(link.revision, 'ab12'.repeat(16));
  assert.equal(link.eventIndex, 7);
  assert.equal(link.t, 101.2);
  assert.equal(link.workspace, null, 'Replay is the default workspace');
  assert.equal(link.coach, 'patterns', 'the list stays open beside the map');
  assert.equal(link.floor, null, 'the floor follows the player');
  const renamed = parseReviewLink(deathHref(row({ player: 'OldName' }), 'NewName'));
  assert.equal(renamed.player, 'OldName', 'renamed accounts link with the verified display name for that match');
  const without = parseReviewLink(deathHref(row({ feedIndex: null }), 'Me'));
  assert.equal(without.eventIndex, null);
  assert.equal(without.noEvent, true);
  assert.equal(without.t, 101.2);
});

test('a profile id is taken only from a name one player has in that round', () => {
  const payload = { rounds: [{ number: 2, players: [{ name: 'Me', profileId: 'p-1' }, { name: 'Twin', profileId: 'p-2' },
    { name: 'Twin', profileId: 'p-3' }, { name: 'Old' }] }] };
  assert.equal(verifiedProfileId(payload, 2, 'Me'), 'p-1');
  assert.equal(verifiedProfileId(payload, 2, 'Twin'), null);
  assert.equal(verifiedProfileId(payload, 2, 'Old'), null);
  assert.equal(verifiedProfileId(payload, 9, 'Me'), null);
});

test('ambiguous identities fail closed with clear wording', () => {
  assert.equal(identityNotice({ status: 'profile' }), null);
  assert.equal(identityNotice({ status: 'name' }), null);
  assert.match(identityNotice({ status: 'ambiguous' }) ?? '', /more than one account/i);
  assert.equal(identityNotice({ status: 'ambiguous', message: 'Pick the decoded player.' }), 'Pick the decoded player.');
});

test('Analyse stays offered while any identified or unidentified recording is due', () => {
  assert.equal(wording.pendingNotice(0, 0), null);
  assert.deepEqual(wording.pendingNotice(1, 0), { text: '1 match is not fully analysed yet.', button: 'Analyse it' });
  assert.deepEqual(wording.pendingNotice(0, 2),
    { text: '2 unidentified recordings are not fully analysed yet.', button: 'Analyse them' });
  assert.equal(wording.pendingNotice(2, 1).text, '2 matches and 1 unidentified recording are not fully analysed yet.');
});

test('the tab names what is grouped instead of claiming a cluster', () => {
  const source = readFileSync(new URL('../src/components/DeathPatterns.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /cluster/i);
  assert.match(source, /Deaths by floor, side and room name/);
  assert.match(source, /every death on one map, floor and side, however far apart/);
  assert.match(source, /Grouped by map, floor and side, not by spot/);
});

test('the patterns tab is a valid coaching deep link', () => {
  assert.ok(REVIEW_COACH_TABS.includes('patterns'));
});
