import assert from 'node:assert/strict';
import test from 'node:test';
import { ENEMY_REEL_SPEED, enemyReelTime, planEnemyReel, teamFloorTimeline } from '../src/lib/enemyReel.ts';

const track = (n = 3) => Array.from({ length: n }, (_, i) => [i, 0, 0, 0]);
const players = [
  { name: 'me', team: 0, side: 'Attack', operator: 'Ash' },
  { name: 'mate', team: 0, side: 'Attack', operator: 'Thermite' },
  { name: 'def1', team: 1, side: 'Defense', operator: 'Jager' },
  { name: 'def2', team: 1, side: 'Defense', operator: 'Mute' },
  { name: 'def3', team: 1, side: 'Defense', operator: 'Smoke' },
];
const round = (events = [], extra = {}) => ({
  number: 3, players, events, validation: {}, durationSeconds: 225,
  tracks: { me: track(), mate: track(), def1: track(4), def2: track(9), def3: track(2) }, ...extra,
});
const payload = (recordingPlayer = 'me') => ({ match: { recordingPlayer }, players: [], rounds: [] });
const kill = (victim, t) => ({ type: 'kill', victim, killer: 'me', t });

test('an attacker gets the defender who stays alive longest', () => {
  const plan = planEnemyReel(round([kill('def1', 50), kill('def2', 90), kill('def3', 120)]), payload());
  assert.equal(plan.ok, true);
  assert.equal(plan.followed.name, 'def3');
  assert.equal(plan.followedDeath, 120);
  assert.equal(plan.side, 'Defense');
  assert.equal(plan.yourSide, 'Attack');
});

test('a defender gets an attacker; survivors win, then track coverage', () => {
  const plan = planEnemyReel(round([kill('me', 40)]), payload('def3'));
  assert.equal(plan.ok, true);
  assert.equal(plan.followed.name, 'mate');
  const alive = planEnemyReel(round([kill('def3', 60)]), payload());
  assert.equal(alive.followed.name, 'def2', 'alive at the end with the most samples');
  assert.equal(alive.followedDeath, null);
});

test('the whole round plays at 6x, 37.5 s for 225 s', () => {
  const plan = planEnemyReel(round(), payload());
  assert.equal(plan.speed, ENEMY_REEL_SPEED);
  assert.equal(plan.start, 0);
  assert.equal(plan.videoSeconds, 37.5);
  assert.equal(enemyReelTime(plan, 1000), 6);
  assert.equal(enemyReelTime(plan, 999_999), 225);
  const long = planEnemyReel(round([], { durationSeconds: 1500 }), payload());
  assert.ok(long.videoSeconds <= 120 && long.speed > ENEMY_REEL_SPEED, 'speeds up to fit the recording limit');
});

test('an unknown recorder or no enemy tracks is refused with a reason', () => {
  const unknown = planEnemyReel(round(), payload('stranger'));
  assert.equal(unknown.ok, false);
  assert.match(unknown.reason, /which team/);
  const none = planEnemyReel(round([], { tracks: { me: track() } }), payload());
  assert.equal(none.ok, false);
  assert.match(none.reason, /No enemy/);
});

test('with no followed position, the view follows the enemy team floor without flicker', () => {
  const floors = [{ name: '1F', zMin: -1, zMax: 3 }, { name: '2F', zMin: 3, zMax: 7 }];
  const at = (t, z) => [t, 0, 0, z, null];
  // Defender (team 1) has a 2F drone during prep; one stray 1F sample at 20 s
  // and a 1F burst at 30-39 s (9 s, under the 12 s hold) must not move the view.
  const drone = [];
  for (let t = 0; t < 45; t += 0.2) drone.push(at(t, (t >= 20 && t < 20.2) || (t >= 30 && t < 39) ? 1 : 5));
  const floorAt = teamFloorTimeline({
    team: 1, players, floors, duration: 70,
    tracks: { def1: Array.from({ length: 13 }, (_, i) => at(46 + i, 1)), me: [at(10, 1)] },
    drones: [{ owner: 'def1', track: drone }, { owner: 'me', track: [at(5, 1)] }],
  });
  assert.equal(floorAt(0), '2F');
  assert.equal(floorAt(20.5), '2F');
  assert.equal(floorAt(31), '2F');
  assert.equal(floorAt(38), '2F');
  assert.equal(floorAt(45.5), '2F', 'an empty bin keeps the last floor');
  assert.equal(floorAt(50), '1F', 'a floor held for 12 s is taken');
  assert.equal(floorAt(65), '1F');
});
