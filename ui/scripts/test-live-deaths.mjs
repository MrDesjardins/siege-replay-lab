import assert from 'node:assert/strict';
import test from 'node:test';
import { aimDeathFacts, aimFactsText, aimStatusText, deathAimHref, deathHow, sortDeaths, teamDeaths } from '../src/live/deaths.ts';

function round(overrides = {}) {
  return {
    matchId: 'm1',
    number: 3,
    file: 'R03.rec',
    fileRevision: 'a'.repeat(64),
    recordingPlayer: 'Alice',
    teams: [{ players: ['Alice', 'Bob'] }, { players: ['Cara', 'Dan'] }],
    deaths: [],
    ...overrides,
  };
}

function death(overrides = {}) {
  return {
    index: 0,
    clock: '2:00',
    t: 105,
    victim: 'Alice',
    victimOperator: 'Ash',
    victimTeam: 0,
    killer: 'Cara',
    killerOperator: 'Valkyrie',
    killerTeam: 1,
    headshot: false,
    before: [2, 2],
    after: [1, 2],
    tags: [],
    insight: null,
    ...overrides,
  };
}

test('teamDeaths filters to the recorder team and falls back to the selected player', () => {
  const source = round({ deaths: [death(), death({ index: 1, victim: 'Cara', victimTeam: 1 })] });
  const own = teamDeaths(source, null);
  assert.equal(own.team, 0);
  assert.deepEqual(own.deaths.map((item) => item.victim), ['Alice']);

  const unknown = teamDeaths(round({ recordingPlayer: null }), null);
  assert.equal(unknown.team, null);
  assert.equal(unknown.deaths.length, 0);

  const fallback = teamDeaths(round({ recordingPlayer: null }), 'Dan');
  assert.equal(fallback.team, 1);

  const all = teamDeaths(round({ recordingPlayer: null, deaths: [death(), death({ index: 1, victim: 'Cara', victimTeam: 1 })] }), null);
  assert.equal(all.team, null);
  assert.deepEqual(all.deaths.map((item) => item.victim), ['Alice', 'Cara']);
});

test('sortDeaths orders by elapsed time and keeps untimed deaths last in feed order', () => {
  const ordered = sortDeaths([death({ index: 0, t: null }), death({ index: 1, t: 30 }), death({ index: 2, t: 10 })]);
  assert.deepEqual(ordered.map((item) => item.index), [2, 1, 0]);
});

test('deathHow uses facts only and labels feed-order replies as feed order', () => {
  assert.equal(deathHow(death({ insight: 'opening_duel' })), 'Opening kill of the round.');
  assert.equal(deathHow(death({ insight: 'mutual_elimination' })), 'Mutual elimination at the same displayed second.');
  assert.equal(deathHow(death({ before: [4, 3], after: [3, 3] })), 'Died with the team up 4v3 → 3v3.');
  assert.equal(deathHow(death({ victimTeam: null })), 'Team counts unknown.');

  const victim = death({ index: 0, victim: 'Alice', killer: 'Cara', killerTeam: 1, victimTeam: 0 });
  // Cara also kills Bob next. That is not a reply: Bob did not eliminate Cara.
  const sameKiller = death({ index: 1, victim: 'Bob', victimTeam: 0, killer: 'Cara', killerTeam: 1 });
  assert.ok(!deathHow(victim, [victim, sameKiller]).includes('Feed-order reply'),
    'a later kill by the same killer is not a reply');

  // The real reply is Dan (on Alice's team) eliminating Cara after that noise.
  const reply = death({ index: 2, victim: 'Cara', victimTeam: 1, killer: 'Dan', killerTeam: 0 });
  const line = deathHow(victim, [victim, sameKiller, reply]);
  assert.match(line, /^Feed-order reply: Dan eliminated Cara next/);
  assert.match(line, /feed order, not a timed trade/);
  assert.ok(!line.includes('Traded'));
});

test('deathAimHref opens the victim in Aim 3D and omits an unverified time', () => {
  const timed = deathAimHref(round(), death({ t: 105 }));
  assert.ok(timed?.startsWith('#review?'));
  const params = new URLSearchParams(timed.slice(timed.indexOf('?') + 1));
  assert.equal(params.get('player'), 'Alice');
  assert.equal(params.get('map'), 'aim');
  assert.equal(params.get('event'), '0');
  assert.equal(params.get('t'), '105');
  assert.equal(params.get('file'), 'R03.rec');
  assert.equal(params.get('revision'), 'a'.repeat(64));

  const untimed = deathAimHref(round(), death({ t: null }));
  const untimedParams = new URLSearchParams(untimed.slice(untimed.indexOf('?') + 1));
  assert.equal(untimedParams.has('t'), false);
  assert.equal(deathAimHref(round(), death({ killer: null })), null);
  // A team kill is excluded from Aim duels, so there is no playable fight.
  assert.equal(deathAimHref(round(), death({ killerTeam: 0, victimTeam: 0 })), null);
});

test('aimDeathFacts joins exactly one kill-anchored, non-excluded death row', () => {
  const row = {
    id: 1, matchId: 'm1', round: 3, clock: '2:00', t: 105, enemy: 'Cara', player: 'Alice',
    outcome: 'lost', playerDied: true, confidence: 'kill_anchored', excluded: false,
    distanceM: 12.34, distanceSource: 'anchor', distanceKind: '3d',
    facingKiller: true, facingKillerErrorDeg: -8.2, timeToAlignMs: 210,
    contactSource: 'detected', endT: 106, playable: true,
  };
  const match = { rounds: [{ round: 3, engagements: [row] }] };
  assert.deepEqual(aimDeathFacts(match, 3, death()), {
    distanceM: 12.34,
    distanceSource: 'anchor',
    distanceKind: '3d',
    facingKiller: true,
    facingKillerErrorDeg: -8.2,
    timeToAlignMs: 210,
    traded: false,
    contactSource: 'detected',
    playable: true,
  });

  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [] }] }, 3, death()), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [row, { ...row, id: 2 }] }] }, 3, death()), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 4, engagements: [row] }] }, 3, death()), null);
  assert.equal(aimDeathFacts(match, 3, death({ killer: null })), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, excluded: true }] }] }, 3, death()), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, confidence: 'proximity_only' }] }] }, 3, death()), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, playerDied: false, outcome: 'lost' }] }] }, 3, death()), null);

  // Playability is the server's window + position-track gate, not endT/contact.
  const fallback = aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, contactSource: 'fallback', endT: null, playable: false }] }] }, 3, death());
  assert.equal(fallback?.contactSource, 'fallback');
  assert.equal(fallback?.playable, false);
  const contactOnly = aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, contactSource: 'detected', endT: 106, playable: false }] }] }, 3, death());
  assert.equal(contactOnly?.playable, false);

  const traded = aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, outcome: 'traded' }] }] }, 3, death());
  assert.equal(traded?.traded, true);
});

test('aimFactsText names the metric basis without overstating it', () => {
  const base = { distanceM: 12.3, distanceSource: 'anchor', distanceKind: '3d',
    facingKiller: true, facingKillerErrorDeg: -8.2, timeToAlignMs: 210,
    traded: false, contactSource: 'detected', playable: true };
  assert.equal(aimFactsText(base),
    'Aim index: 12.3 m · heading within 30° of killer about ½ s before death (-8.2°) · 210 ms to align from detected contact');
  assert.match(aimFactsText({ ...base, facingKiller: false }), /heading over 30° from killer about ½ s before death/);
  assert.match(aimFactsText({ ...base, contactSource: 'fallback' }), /210 ms to align from the 2 s fallback start/);
  assert.match(aimFactsText({ ...base, timeToAlignMs: null, facingKiller: null, distanceM: null }),
    /^Aim index: heading relative to killer unknown$/);
  // A nearby-pose estimate keeps the approximate marker from the Aim formatter.
  assert.match(aimFactsText({ ...base, distanceSource: 'nearby_shared' }), /≈12.3 m/);
});

test('aimStatusText names the live index state and its failure reason', () => {
  assert.deepEqual(aimStatusText({ state: 'indexed' }), { text: '3D fights ready', tone: 'ready' });
  assert.deepEqual(aimStatusText({ state: 'importing' }), { text: 'Preparing 3D fights…', tone: 'busy' });
  assert.deepEqual(aimStatusText({ state: 'queued' }), { text: 'Preparing 3D fights…', tone: 'busy' });
  assert.deepEqual(aimStatusText({ state: 'failed', reason: 'unsupported round clock' }),
    { text: '3D fights unavailable: unsupported round clock', tone: 'warn' });
  assert.deepEqual(aimStatusText({ state: 'failed' }),
    { text: '3D fights unavailable: the Aim import failed', tone: 'warn' });
  assert.deepEqual(aimStatusText({ state: 'unavailable', reason: 'parser missing' }),
    { text: '3D fights unavailable: parser missing', tone: 'warn' });
});
