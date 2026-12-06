import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_GAP_SECONDS,
  clockLabel,
  headingVector,
  nativeEventForFeed,
  nativeEventLocation,
  projectBounds,
  sampleAt,
  sampleAtHeld,
  timelineMarkers,
  trailSegments,
} from '../src/lib/nativeTracks.ts';
import { evidenceRows } from '../src/lib/findingsFormat.ts';
import { mappedPawns, validationText } from '../src/lib/evidence.ts';
import { matchMap } from '../src/lib/matchMap.ts';
import { relativeFindingTitle, teamRelation } from '../src/lib/teamLabels.ts';
import { aimHref, parseAimHash } from '../src/aim/route.ts';
import { fightRange, verticalDeg } from '../src/aim/format.ts';
import { samplePose } from '../src/aim/theater/sample.ts';

test('theater links round-trip round scope and the selected player identity', () => {
  const route = { view: 'engagement', id: 35, browse: 'all', player: 'P / ü', matchId: 'match:xyz', round: 6 };
  assert.deepEqual(parseAimHash(aimHref(route)), route);
  assert.equal(parseAimHash('#aim/engagement/35?round=-1').round, undefined);
});

test('theater pitch uses close bracketed samples and never projects through a pitch gap', () => {
  const rows = [[0, 1, 2, 3, 0, -20], [.04, 1, 2, 3, 0, null], [.08, 1, 2, 3, 0, 20],
    [.16, 1, 2, 3, 0, null], [.25, 1, 2, 3, 0, null], [.4, 1, 2, 3, 0, 35], [.47, 1, 2, 3, 0], [2, 6, 8, 3, 0, 10]];
  assert.equal(samplePose(rows, .04).pitch, 0);
  assert.equal(samplePose(rows, .08).pitch, 20);
  assert.equal(samplePose(rows, .16).pitch, null);
  assert.equal(samplePose(rows, .47).pitch, null);
  assert.equal(samplePose(rows, 1), null);
});

test('estimates and missing or legacy measurements are visibly distinct', () => {
  assert.equal(fightRange({ distanceM: 5, distanceSource: 'nearby_killer_pose', distanceKind: '3d' }), '≈5.0 m');
  assert.equal(fightRange({ distanceM: 5, distanceKind: 'planar' }), '5.0 m on map');
  assert.equal(fightRange({ distanceM: null }), 'Distance not recorded');
  assert.equal(verticalDeg(-3), '3.0° low');
});

const floors = [{ name: '1F', zMin: 1, zMax: 5 }];

test('a cross-floor kill opens at the victim position, and a locate event never borrows the spotter position', () => {
  const bands = [...floors, { name: '2F', zMin: 6, zMax: 9 }];
  const round = { tracks: { spotter: [[10, 1, 2, 3]], target: [[9, 3, 4, 7], [12, 4, 5, 7]] } };
  const kill = { type: 'kill', t: 10, killer: 'spotter', victim: 'target', killerPos: [1, 2, 3], victimPos: [2, 4, 7] };
  assert.deepEqual(nativeEventLocation(round, kill, bands), { x: 2, y: 4, z: 7, floor: '2F' });
  const locate = { type: 'locate', t: 10, killer: 'spotter', victim: 'target' };
  assert.equal(nativeEventLocation(round, locate, bands), null);
  assert.equal(nativeEventLocation(round, { ...locate, t: 9 }, bands)?.floor, '2F');
  const plant = { type: 'plant', t: 10, killer: 'spotter', killerPos: [1, 2, 3] };
  const death = { type: 'death', t: 9, victim: 'target' };
  assert.deepEqual(timelineMarkers({ ...round, events: [kill, locate, plant, death] }, bands)
    .map(({ type, floor }) => [type, floor]), [['kill', '2F'], ['locate', null], ['plant', null], ['death', '2F']]);
});

test('feed links use exact identity and reject ambiguous locate events', () => {
  const locate = { type: 'locate', label: 'BombLocated', clock: '2:12', killer: 'spotter', t: 93 };
  const decoded = { kind: 'BombLocated', clock: '2:12', actor: 'spotter' };
  assert.equal(nativeEventForFeed({ events: [locate] }, decoded), locate);
  assert.equal(nativeEventForFeed({ events: [locate, { ...locate, t: 94 }] }, decoded), null);
  const death = { type: 'death', victim: 'spotter', t: 96, feedIndex: 5 };
  assert.equal(nativeEventForFeed({ events: [death] }, { kind: 'Death', actor: 'spotter', event_index: 5 }), death);
  assert.equal(nativeEventForFeed({ events: [death] }, { kind: 'Death', actor: 'other', event_index: 5 }), null);
});

const payload = {
  match: {
    map: 'Map(436375283234)',
    map_guess: null,
    recordingPlayer: 'noSleep_rb6',
    teamNames: ['ENEMY TEAM', 'YOUR TEAM'],
  },
  players: [{ name: 'noSleep_rb6', team: 1, isRecorder: true }],
  rounds: [{ site: '2F Hookah Lounge, 2F Billiards Room', players: [] }],
};

test('evidence keys and values are humanised with units and relative teams', () => {
  const rows = evidenceRows({
    evidence: {
      killerTeam: 0,
      nearestDistance: 3.3,
      nearestSameFloorTeammate: 'derekisalright',
      traded: false,
      count: 2,
    },
    thresholds: { isolatedDistanceM: 12, tradeWindowS: 5 },
  }, payload);
  assert.deepEqual(rows.map((row) => [row.label, row.value]), [
    ['Killer team', 'Enemy (ENEMY TEAM)'],
    ['Distance', '3.3 m'],
    ['Nearest living teammate on same floor', 'derekisalright'],
    ['Traded', 'No'],
    ['Kills', '2'],
    ['Isolation threshold', '12 m'],
    ['Trade window', '5 s'],
  ]);
});

test('findings titles name teams relative to the recorder', () => {
  assert.equal(
    relativeFindingTitle('Team 0 (Attack) lost after reaching 5v4', payload),
    'Enemy (attack) lost after reaching 5v4',
  );
  assert.equal(
    relativeFindingTitle('Team 1 (Defense) has no listed pick', payload),
    'Your team (defense) has no listed pick',
  );
  assert.equal(teamRelation(payload, 1), 'Your team (YOUR TEAM)');
});

test('an unknown map id is named from the bomb sites', () => {
  const map = matchMap(payload);
  assert.equal(map.name, 'Coastline');
  assert.equal(map.inferred, true);
  assert.equal(map.note, 'inferred from bomb sites');
});

test('a ten second pose gap is never bridged', () => {
  const track = [[0, 0, 0, 2, 0], [5, 0, 0, 2, 0], [15, 30, 0, 2, 0], [20, 30, 0, 2, 0]];
  assert.equal(sampleAt(track, 10, floors), null);
  assert.ok(sampleAt(track, 5, floors));
  assert.ok(MAX_GAP_SECONDS <= 1.5);
});

test('a death tick may hold the last observed pose inside the tolerance', () => {
  const track = [[0, 0, 0, 2, 0], [5, 0, 0, 2, 0], [15, 30, 0, 2, 0], [20, 30, 0, 2, 0]];
  const held = sampleAtHeld(track, 6.5, floors);
  assert.ok(held);
  assert.equal(held.held, true);
  assert.equal(held.x, 0);
  assert.equal(sampleAtHeld(track, 10, floors), null);
});

test('trails split at a real gap and a floor change', () => {
  const track = [[0, 0, 0, 2, 0], [1, 1, 0, 2, 0], [2, 2, 0, 2, 0], [12, 2, 0, 6, 0], [13, 2, 0, 6, 0]];
  const segments = trailSegments(track, 3, floors, '1F', 5);
  assert.equal(segments.length, 1);
  assert.ok(segments[0].every((point) => point.floor === '1F'));
  const all = trailSegments(track, 13, floors, null, 20);
  assert.equal(all.length, 2);
});

test('a floor excursion breaks the trail even when it returns inside 1.5 s', () => {
  const track = [
    [0, 0, 0, 2, 0], [0.4, 1, 0, 2, 0],
    [0.8, 1, 0, 6, 0], [1.2, 2, 0, 2, 0], [1.6, 3, 0, 2, 0],
  ];
  const segments = trailSegments(track, 1.6, floors, '1F', 5);
  assert.equal(segments.length, 2);
  assert.ok(segments.every((segment) => segment.every((point) => point.floor === '1F')));
});

test('the R4 1:39 arrow points along the projected killer-to-victim bearing', () => {
  const projection = projectBounds({ x: [0, 60], y: [0, 60] }, 400, 300, 10);
  const killer = { x: 35.66, y: 38.23 };
  const victim = { x: 34.77, y: 27.16 };
  const heading = -92.9;
  const { dx, dy } = headingVector(heading);
  const arrowAngle = Math.atan2(dy, dx);
  const bearing = Math.atan2(
    projection.py(victim.y) - projection.py(killer.y),
    projection.px(victim.x) - projection.px(killer.x),
  );
  const delta = Math.abs(Math.atan2(Math.sin(arrowAngle - bearing), Math.cos(arrowAngle - bearing)));
  assert.ok(delta < (5 * Math.PI) / 180, `arrow ${arrowAngle} vs bearing ${bearing}`);
});

test('the plant resets the HUD clock to the defuse countdown', () => {
  assert.equal(clockLabel(158.99, 158.99), '0:45');
  assert.equal(clockLabel(160, 158.99), '0:44');
  assert.equal(clockLabel(120, 158.99), '1:45');
  assert.equal(clockLabel(30), 'P 0:15');
});

test('validation shows expected pawns and not-assessed checks', () => {
  const native = (checks) => ({
    validation: { rounds: [{ round: 1, pass: true, checks }] },
  });
  assert.deepEqual(mappedPawns(native([
    { name: 'ten_pawns_mapped', value: 10, threshold: 10, pass: true, detail: '10/10' },
  ])), { count: 10, total: 10 });
  assert.deepEqual(mappedPawns(native([
    { name: 'ten_pawns_mapped', value: 9, threshold: 9, pass: true, detail: '9/9' },
  ])), { count: 9, total: 9 });
  assert.equal(validationText(native([
    { name: 'heading_within_30deg', value: null, threshold: 0.8, pass: true, detail: 'no yaw' },
  ]), 1, 'heading_within_30deg'), 'not assessed');
});
