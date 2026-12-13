import assert from 'node:assert/strict';
import test from 'node:test';
import { aimDeathFacts, aimStatusText, deathAimHref, deathHow, sortDeaths, teamDeaths } from '../src/live/deaths.ts';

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

  const victim = death({ index: 0, killer: 'Cara', killerTeam: 1, victimTeam: 0 });
  const reply = death({ index: 1, victim: 'Bob', victimTeam: 0, killer: 'Cara', killerTeam: 1 });
  const line = deathHow(victim, [victim, reply]);
  assert.match(line, /^Feed-order reply: Bob eliminated Cara next/);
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

  const untimed = deathAimHref(round(), death({ t: null }));
  const untimedParams = new URLSearchParams(untimed.slice(untimed.indexOf('?') + 1));
  assert.equal(untimedParams.has('t'), false);
  assert.equal(deathAimHref(round(), death({ killer: null })), null);
});

test('aimDeathFacts joins exactly one kill-anchored death row', () => {
  const row = {
    id: 1, matchId: 'm1', round: 3, clock: '2:00', t: 105, enemy: 'Cara', player: 'Alice',
    outcome: 'lost', playerDied: true, distanceM: 12.34, facingKiller: true,
    facingKillerErrorDeg: -8.2, timeToAlignMs: 210,
  };
  const match = { rounds: [{ round: 3, engagements: [row] }] };
  assert.deepEqual(aimDeathFacts(match, 3, death()), {
    distanceM: 12.34,
    facingKiller: true,
    facingKillerErrorDeg: -8.2,
    timeToAlignMs: 210,
    traded: false,
  });

  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [] }] }, 3, death()), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 3, engagements: [row, { ...row, id: 2 }] }] }, 3, death()), null);
  assert.equal(aimDeathFacts({ rounds: [{ round: 4, engagements: [row] }] }, 3, death()), null);
  assert.equal(aimDeathFacts(match, 3, death({ killer: null })), null);

  const traded = aimDeathFacts({ rounds: [{ round: 3, engagements: [{ ...row, outcome: 'traded' }] }] }, 3, death());
  assert.equal(traded?.traded, true);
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
