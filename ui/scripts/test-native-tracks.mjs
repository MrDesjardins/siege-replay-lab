import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_GAP_SECONDS,
  clockLabel,
  deathTimes,
  isAlive,
  headingVector,
  nativeEventForFeed,
  nativeEventHealth,
  nativeEventLocation,
  measuredTrack,
  plantReading,
  plantedDefuserLocation,
  poseRendered,
  projectBounds,
  sampleAt,
  sampleAtHeld,
  speedAt,
  timelineMarkers,
  trailSegments,
} from '../src/lib/nativeTracks.ts';
import { elapsedAxis } from '../src/lib/chartAxis.ts';
import { sheetTransform } from '../src/lib/replayFloorPlan.ts';
import { evidenceRows } from '../src/lib/findingsFormat.ts';
import { mappedPawns, validationText } from '../src/lib/evidence.ts';
import { matchMap } from '../src/lib/matchMap.ts';
import { relativeFindingTitle, teamRelation } from '../src/lib/teamLabels.ts';
import { aimHref, parseAimHash } from '../src/aim/route.ts';
import { fightRange, verticalDeg } from '../src/aim/format.ts';
import { samplePose } from '../src/aim/theater/sample.ts';
import { healthAt } from '../src/lib/health.ts';

test('the defuser floor requires a reset-linked observation, never the feed actor pose', () => {
  const floors = [{ name: '1F', zMin: 1.1, zMax: 4.9 }, { name: '2F', zMin: 4.9, zMax: 11.1 },
    { name: 'Outside bands', zMin: -Infinity, zMax: Infinity }];
  const event = { type: 'plant', t: 157.86, timestampSource: 'clock_reset', killerPos: [0, 1, 3] };
  const point = { x: -17.162, y: 5.956, z: 7.8, observedAt: 151.038, source: 'plant_snapshot' };
  assert.equal(plantedDefuserLocation({ events: [event] }, floors), null);
  assert.deepEqual(plantedDefuserLocation({ events: [event], plantedDefuser: point }, floors),
    { x: point.x, y: point.y, floor: '2F', t: 157.86 });
  assert.equal(plantedDefuserLocation({ events: [{ ...event, timestampSource: 'feed_clock' }], plantedDefuser: point }, floors), null);
  for (const invalid of [{ x: NaN }, { z: 99 }, { observedAt: event.t }]) {
    assert.equal(plantedDefuserLocation({ events: [event], plantedDefuser: { ...point, ...invalid } }, floors), null);
  }
});

test('health keeps unknown periods and requires a recorded zero around an elimination', () => {
  const health = { scale: 125, samples: [[1, 97, 175000, true], [3, 55, 173000, false], [6, 0, 170000, false]] };
  assert.equal(healthAt(health, 0), null);
  assert.equal(healthAt(health, 1).hp, 97);
  assert.equal(healthAt(health, 2), null);
  assert.equal(healthAt(health, 4).hp, 55);
  assert.equal(healthAt(health, 5, 5), null);
  assert.equal(healthAt(health, 6, 5).hp, 0);

  const event = { type: 'kill', victim: 'A', t: 6, timestampSource: 'packet', packetBracketed: true };
  const round = { events: [event], health: { A: health } };
  assert.equal(nativeEventHealth(round, event, 'A').hp, 0);
  assert.equal(nativeEventHealth(round, { ...event, packetBracketed: false }, 'A'), null);
});

test('native replay and spacing stop a player at the first timed death report', () => {
  const events = [{ type: 'death', victim: 'A', t: 65 }, { type: 'kill', victim: 'A', t: 65.3 },
    { type: 'death', victim: 'B', t: null }, { type: 'death', victim: 'C', t: 71 }];
  for (const ordered of [events, [...events].reverse()]) {
    const times = deathTimes({ events: ordered });
    assert.equal(isAlive('A', 64.99, times), true);
    assert.equal(isAlive('A', 65, times), false);
    assert.equal(isAlive('B', 72, times), true);
    assert.equal(isAlive('C', 71, times), false);
  }
});

test('theater links round-trip round scope and the selected player identity', () => {
  const route = { view: 'engagement', id: 35, browse: 'all', player: 'P / ü', matchId: 'match:xyz', round: 6 };
  assert.deepEqual(parseAimHash(aimHref(route)), route);
  assert.equal(parseAimHash('#aim/engagement/35?round=-1').round, undefined);
});

test('teammate links preserve the nested source route and reject an outside return link', () => {
  const original = aimHref({ view: 'engagement', id: 35, browse: 'all', player: 'P', matchId: 'M', round: 2 });
  const first = aimHref({ view: 'engagement', id: 36, from: 35, returnTo: original });
  const second = aimHref({ view: 'engagement', id: 37, from: 36, returnTo: first });
  assert.equal(parseAimHash(second).returnTo, first);
  assert.equal(parseAimHash(parseAimHash(second).returnTo).returnTo, original);
  assert.equal(parseAimHash('#aim/engagement/36?from=35&return=https%3A%2F%2Fexample.com').returnTo, undefined);
});

test('theater pitch uses close bracketed samples and never projects through a pitch gap', () => {
  const rows = [[0, 1, 2, 3, 0, -20], [.04, 1, 2, 3, 0, null], [.08, 1, 2, 3, 0, 20],
    [.16, 1, 2, 3, 0, null], [.25, 1, 2, 3, 0, null], [.4, 1, 2, 3, 0, 35], [.47, 1, 2, 3, 0], [2, 6, 8, 3, 0, 10]];
  assert.equal(samplePose(rows, .04).pitch, 0);
  assert.equal(samplePose(rows, .08).pitch, 20);
  assert.equal(samplePose(rows, .16).pitch, null);
  assert.equal(samplePose(rows, .47).pitch, null);
  // Across a gap the camera may use the last pitch, but no reading does.
  const held = samplePose(rows, 1);
  assert.deepEqual([held.pitch, held.lastPitch, held.x, held.positionEvidence], [null, 35, 1, 'held']);
});

test('decoder rows tagged held are drawn as the last known pose, with its age', () => {
  const rows = [[0, 1, 2, 3, 10], [1, 1, 2, 3, 10, 'held'], [2, 1, 2, 3, 10, 'held'], [2.2, 5, 2, 3, 40]];
  for (const t of [1, 1.5, 2.1]) {
    const pose = sampleAt(rows, t, []);
    assert.deepEqual([pose.x, pose.heading, pose.positionSource, pose.held, pose.t], [1, 10, 'held', true, 0]);
  }
  assert.equal(sampleAt(rows, 2.2, []).positionSource, 'observed');
  assert.deepEqual(measuredTrack(rows).map(row => row[0]), [0, 2.2]);
  assert.equal(sampleAt([[0, 1, 2, 3, 10], [1, 1, 2, 3, 10, 'still']], 1, []).positionSource, 'observed');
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
  const kill = { type: 'kill', t: 10, timestampSource: 'packet', packetBracketed: true, killer: 'spotter', victim: 'target', killerPos: [1, 2, 3], victimPos: [2, 4, 7] };
  assert.deepEqual(nativeEventLocation(round, kill, bands), { x: 2, y: 4, z: 7, floor: '2F' });
  const locate = { type: 'locate', t: 10, killer: 'spotter', victim: 'target' };
  assert.equal(nativeEventLocation(round, locate, bands), null);
  assert.equal(nativeEventLocation(round, { ...locate, t: 9 }, bands)?.floor, '2F');
  const plant = { type: 'plant', t: 10, killer: 'spotter', killerPos: [1, 2, 3] };
  const death = { type: 'death', t: 9, victim: 'target', timestampSource: 'packet' };
  assert.deepEqual(timelineMarkers({ ...round, events: [kill, locate, plant, death] }, bands)
    .map(({ type, floor }) => [type, floor]), [['kill', '2F'], ['locate', null], ['plant', null], ['death', '2F']]);
});

test('extrapolated native elimination stays a feed marker without a location', () => {
  const event = { type: 'kill', t: 9, victim: 'A', victimPos: [1, 2, 3], timestampSource: 'packet', packetBracketed: false };
  const round = { events: [event], tracks: { A: [[9, 1, 2, 3]] } };
  assert.equal(nativeEventLocation(round, event, floors), null);
  assert.deepEqual(timelineMarkers(round, floors).map(({ t, floor, estimated }) => [t, floor, estimated]), [[9, null, true]]);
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

test('the league Fortress id resolves even without a server guess or bomb site', () => {
  const map = matchMap({match: {map: 'Map(398899676157)'}, rounds: []});
  assert.equal(map.name, 'Fortress');
  assert.equal(map.slug, 'fortress');
  assert.equal(map.inferred, true);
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

test('a held pose never borrows the next sample inside a gap or before the track', () => {
  const track = [[18.84, 40, 54, 6.4, null], [23.64, 33.76, 53.07, 6.4, null]];
  assert.equal(sampleAtHeld(track, 23.54, floors), null);
  assert.equal(sampleAtHeld(track, 18.74, floors), null);
  assert.equal(sampleAtHeld(track, 20, floors)?.x, 40);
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

test('a shell switch is not a trail segment or a speed', () => {
  // The old body is held up to 1.0 s; the new one, 16 m away, starts at 1.07 s.
  const track = [[0.6, 0, 0, 2, 0], [0.8, 1, 0, 2, 0], [1, 1, 0, 2, 0, 'held'], [1.07, 17, 0, 2, 0], [1.27, 18, 0, 2, 0]];
  const switches = [1.07];
  assert.equal(trailSegments(track, 2, floors, null, 5).length, 1);
  const segments = trailSegments(track, 2, floors, null, 5, switches);
  assert.deepEqual(segments.map((segment) => segment.map((point) => point.x)), [[0, 1, 1], [17, 18]]);
  assert.ok(speedAt(track, 1.03) > 200);
  assert.equal(speedAt(track, 1.03, switches), null);
  assert.equal(speedAt(track, 1.07, switches), null);
  assert.ok(speedAt(track, 1.2, switches) > 0);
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

test('the 2D replay map draws world +y up, like the registered blueprint sheets', () => {
  const projection = projectBounds({ x: [0, 60], y: [0, 60] }, 400, 300, 10);
  assert.ok(projection.py(60) < projection.py(0), 'larger world y must sit higher on screen');
  assert.ok(projection.px(60) > projection.px(0));
  // A heading of 90° points along world +y, so it must point up the screen.
  assert.ok(headingVector(90).dy < -0.99);
  assert.ok(headingVector(0).dx > 0.99);
  // Registered sheets map pixel v (down) to world y (up): top-left corner has the larger y.
  const corners = [[0, 40], [60, 40], [60, 0], [0, 0]];
  const t = sheetTransform(corners, (x, y) => [projection.px(x), projection.py(y)]);
  assert.ok(t, 'sheet transform');
  const [a, b, c, d] = t;
  assert.ok(a * d - b * c > 0, 'the blueprint image must not be mirrored on screen');
  assert.ok(a > 0 && d > 0, 'the blueprint image must stay upright');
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
  assert.equal(validationText(native([
    { name: 'victims_stop_within_2s', value: null, threshold: 0.9, pass: false, detail: 'no measurable stop' },
  ]), 1, 'victims_stop_within_2s'), 'No measurement · failed');
});

const bands = [...floors, { name: '2F', zMin: 6, zMax: 9 }];

test('a feed jump only seeks the one native kill with the same direction and clock', () => {
  const first = { type: 'kill', t: 77.21, clock: '2:29', killer: 'a', victim: 'b' };
  const reverse = { type: 'kill', t: 77.2, clock: '2:29', killer: 'b', victim: 'a' };
  const later = { type: 'kill', t: 93.44, clock: '2:13', killer: 'a', victim: 'c' };
  const round = { events: [first, reverse, later], tracks: {} };
  assert.equal(nativeEventForFeed(round, {
    kind: 'Kill', actor: 'a', target: 'b', clock: '2:29', seconds: 149, event_index: 0,
  }), first);
  assert.equal(nativeEventForFeed(round, {
    kind: 'Kill', actor: 'b', target: 'a', clock: '2:29', seconds: 149, event_index: 1,
  }), reverse);
  const ambiguous = { events: [first, { ...first, t: 78.1 }], tracks: {} };
  assert.equal(nativeEventForFeed(ambiguous, {
    kind: 'Kill', actor: 'a', target: 'b', clock: '2:29',
  }), null);
  assert.equal(nativeEventForFeed(round, {
    kind: 'Kill', actor: 'a', target: 'b', clock: '1:00',
  }), null);
});

test('a plant falls back to countdown seconds when the native clock differs by one', () => {
  const plant = { type: 'plant', t: 181, clock: '0:45', killer: 'planter', label: 'DefuserPlantComplete' };
  assert.equal(nativeEventForFeed({ events: [plant], tracks: {} }, {
    kind: 'DefuserPlantComplete', actor: 'planter', clock: '0:44', seconds: 44,
  }), plant);
  assert.equal(nativeEventForFeed({ events: [plant], tracks: {} }, {
    kind: 'DefuserPlantComplete', actor: 'planter',
  }), null);
});

test('yaw held outside the sample range reports its age and disappears past the gap rule', () => {
  const track = [[10, 0, 0, 2, 90], [11, 1, 0, 2, 180]];
  const freshHold = sampleAtHeld(track, 12.2, floors);
  assert.equal(freshHold.positionSource, 'held');
  assert.equal(freshHold.headingSource, 'held');
  assert.ok(Math.abs(freshHold.headingAgeS - 1.2) < 1e-9);
  const stale = sampleAtHeld(track, 12.6, floors);
  assert.equal(stale.positionSource, 'held');
  assert.equal(stale.heading, null);
  assert.equal(stale.headingSource, 'unavailable');
  assert.equal(stale.headingAgeS, null);
});

test('speed is unknown outside the observed sample range', () => {
  const track = [[0, 0, 0, 2, 0], [1, 3, 4, 2, 0], [2, 6, 8, 2, 0]];
  assert.equal(speedAt(track, -0.5), null);
  assert.equal(speedAt(track, 2.5), null);
  assert.ok(speedAt(track, 1) > 0);
});

test('the visible count only includes poses that are drawn', () => {
  assert.equal(poseRendered(null, true, '1F'), false);
  assert.equal(poseRendered({ floor: '1F' }, false, '1F'), false);
  assert.equal(poseRendered({ floor: '2F' }, true, '1F'), false);
  assert.equal(poseRendered({ floor: '1F' }, true, null), false);
  assert.equal(poseRendered({ floor: null }, true, null), true);
  assert.equal(poseRendered({ floor: '1F' }, true, '1F'), true);
});

test('the spacing axis states elapsed time instead of a countdown clock', () => {
  const axis = elapsedAxis(225);
  assert.deepEqual(axis, { start: '0:00', end: '3:45', unit: 'elapsed' });
  assert.equal(clockLabel(225), '0:00');
  assert.notEqual(axis.end, clockLabel(225));
});

test('timeline cluster ink meets 4.5:1 on the danger surface in both themes', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const root = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  const light = css.match(/@media \(prefers-color-scheme:\s*light\)\s*\{[\s\S]*?:root\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  const value = (block, name) => block.match(new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{6})`))?.[1];
  const channel = (hex) => {
    const channelValue = Number.parseInt(hex, 16) / 255;
    return channelValue <= 0.03928 ? channelValue / 12.92 : ((channelValue + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex) => {
    const r = channel(hex.slice(1, 3));
    const g = channel(hex.slice(3, 5));
    const b = channel(hex.slice(5, 7));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  for (const block of [root, light]) {
    const surface = value(block, 'danger');
    const ink = value(block, 'danger-ink');
    assert.ok(surface && ink, 'theme defines danger and danger-ink');
    assert.ok(ratio(surface, ink) >= 4.5, `${surface} on ${ink} = ${ratio(surface, ink).toFixed(2)}`);
  }
  const markerCss = readFileSync(new URL('../src/components/TimelineMarkers.css', import.meta.url), 'utf8');
  assert.match(markerCss, /timeline-marker--cluster[\s\S]*?color:\s*var\(--danger-ink\)/);
});

test('a plant reading carries its elapsed-placement source and is never a decoded time', () => {
  assert.deepEqual(plantReading({ events: [{ type: 'plant', t: 134.2, timestampSource: 'clock_reset' }] }),
    { t: 134.2, source: 'clock_reset' });
  assert.deepEqual(plantReading({ events: [{ type: 'plant', t: 42, timestampSource: 'feed_clock' }] }),
    { t: 42, source: 'feed_clock' });
  assert.deepEqual(plantReading({ events: [{ type: 'plant', t: 7 }] }), { t: 7, source: null });
  assert.equal(plantReading({ events: [{ type: 'kill', t: 9 }] }), null);
});
