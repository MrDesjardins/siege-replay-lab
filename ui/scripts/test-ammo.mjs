import assert from 'node:assert/strict';
import test from 'node:test';
import { ammoFactsLine } from '../src/lib/ammo.ts';
import { markerKey } from '../src/aim/markers.ts';

function summary(overrides = {}) {
  return {
    feedIndex: 1,
    killer: 'Killer',
    victim: 'Victim',
    t: 20,
    timeBasis: 'packet_bracketed',
    tick: 10,
    killerWeapon: 'f0000001',
    killerOwnerBasis: 'prefix-ref inferred',
    killerShotsBefore: 6,
    killerRoundsBefore: 9,
    killerMagAtKill: 12,
    killerMagAgeS: 0.2,
    killerReloadedAfter: true,
    killerKnown: true,
    victimWeapon: 'f0000002',
    victimOwnerBasis: 'prefix-ref inferred',
    victimMagAtDeath: 3,
    victimMagAgeS: 0.1,
    victimMidReload: true,
    victimKnown: true,
    killerReason: null,
    victimReason: null,
    known: true,
    reason: null,
    ...overrides,
  };
}

test('killer line names the subject, counts counter drops, and shows inferred owner', () => {
  const line = ammoFactsLine(summary(), false);
  assert.match(line, /^Killer's counter dropped by 9 in the 3 s before/);
  assert.match(line, /12 left/);
  assert.match(line, /possible reload or pickup within 5 s/);
  assert.match(line, /\(inferred owner\)$/);
  assert.ok(!/fired/i.test(line));
});

test('victim line names the subject and never claims not reloading', () => {
  const line = ammoFactsLine(summary({ victimMidReload: null }), true);
  assert.match(line, /^Your counter at death: 3 \(inferred owner\)/);
  assert.match(line, /reload or pickup unknown/);
  assert.ok(!/not reloading/i.test(line));

  assert.match(ammoFactsLine(summary(), true), /possible reload or pickup/);
});

test('unknown stays unknown with a visible reason', () => {
  const line = ammoFactsLine(summary({ known: false, reason: 'no packet-timed elimination' }), false);
  assert.equal(line, 'Counter at death unknown (no packet-timed elimination)');
  assert.equal(ammoFactsLine(null, false), null);
});

test('a fully unknown personal death still names the subject', () => {
  const line = ammoFactsLine(summary({
    known: false,
    reason: 'no packet-timed elimination',
    victimKnown: false,
    victimReason: null,
  }), true);
  assert.equal(line, 'Your counter at death unknown (no packet-timed elimination)');
});

test('a transfer reading is shown as unknown, not a low magazine', () => {
  const line = ammoFactsLine(summary({
    victimKnown: false,
    victimMagAtDeath: null,
    victimReason: 'reload in progress (counter moved to reserve)',
  }), true);
  assert.match(line, /^Your counter at death unknown/);
  assert.match(line, /reload in progress/);
});

test('coincident aim marks get distinct keys', () => {
  const first = markerKey({ kind: 'ammo-shot-player', t: 188.469 }, 0);
  const second = markerKey({ kind: 'ammo-shot-player', t: 188.469 }, 1);
  assert.notEqual(first, second);
  assert.equal(first, 'ammo-shot-player-188.469-0');
});
