import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { distanceBandOrder, mapLabel, mapThumb } from '../src/aim/format.ts';
import { applyPlotFilters, directionalSummaries, plotClipping, plotCoverageText, plotOptions } from '../src/aim/plot.ts';
import { aimHref, engagementMatchesRoute, parseAimHash } from '../src/aim/route.ts';
import { buildCompareModel, resolveCompare } from '../src/aim/compare.ts';
import { chooseVisibleResult, resultCtaLabel } from '../src/aim/selection.ts';
import { eventContext, replayEvents } from '../src/aim/theater/events.ts';
import { actorAvailability, availabilityText, followCoverage, followViewStatus, firstFollowUsable, HEALTH_UNAVAILABLE } from '../src/aim/theater/availability.ts';
import { deathTime, eliminationRecorded, floorIndexAt } from '../src/aim/theater/sample.ts';
import { actionFloorStates, blueprintStairs, coastlineBalcony, stairTread, visualFootZ } from '../src/aim/theater/mapSurfaces.ts';
import { existsSync } from 'node:fs';
import { deathTimes, nativeLifeState } from '../src/lib/nativeTracks.ts';
import { buildHeatmapLayer, heatCellAt, heatCellRect, heatColor, heatValue, mergeHeatCells } from '../src/lib/heatmapCells.ts';

const point = (engagementId, band, head, vertical, extra = {}) => ({
  engagementId, matchId: 'm1', round: 1, clock: '1:00', t: 10,
  outcome: 'won', playerOp: 'Ash', enemyOp: 'Doc', side: 'Attack',
  distanceM: 6, distanceBand: band, motion: 'moving', role: 'peeker',
  contactSource: 'detected', horizontalErrorHead: head, verticalErrorHead: vertical,
  horizontalErrorDeg: head, verticalErrorDeg: vertical, ...extra,
});

const savedMap = name => {
  const map = JSON.parse(readFileSync(new URL(`../../research/map3d/${name}.json`, import.meta.url), 'utf8'));
  // Same merge as map3d.load_map: the mined stair sidecar rides along with the fitted map.
  const stairs = new URL(`../../research/map3d/stairs/${name}.json`, import.meta.url);
  if (existsSync(stairs)) map.stairs = JSON.parse(readFileSync(stairs, 'utf8'));
  return map;
};
const sheetToWorld = (map, u, v) => {
  const [[a, b, c], [d, e, f]] = map.registration.pixelToWorld;
  return [a * u + b * v + c, d * u + e * v + f];
};

test('Coastline 2F west deck replaces the outlines of the lower rooms', () => {
  const map = savedMap('coastline');
  const floor = map.floors.find(level => level.name === '2F');
  const balcony = coastlineBalcony(map, floor);
  assert.equal(balcony.image, map.floors.find(level => level.name === 'Roof').image);
  assert.ok(balcony.belowDeck({ a: [20.125, 54.977], b: [20.125, 54.977] })); // WamaiAssSweat at the anchor.
  assert.ok(!balcony.belowDeck({ a: [28.155, 36.103], b: [28.155, 36.103] })); // noSleep_rb6 indoors.
  const lowerPartition = floor.walls.find(wall => wall.kind === 'breakable' && wall.a[0] < 20 && wall.a[1] > 59);
  assert.ok(lowerPartition && !balcony.walls.includes(lowerPartition));
  const adjacentWall = floor.walls.find(wall => Math.abs(wall.a[0] - 24.91) < 0.04 && wall.a[0] === wall.b[0] && wall.b[1] < 45);
  assert.ok(adjacentWall && balcony.walls.includes(adjacentWall));
  assert.ok(balcony.windows.length < floor.windows.length);
  assert.equal(coastlineBalcony(map, map.floors[0]), null);
  const deckEdge = visualFootZ(map, map.floors.indexOf(floor), 15.1, 52.5, 6.4);
  assert.equal(deckEdge, 6.525);
});

test('action floors show both Clubhouse fighters or only the occupied Coastline level', () => {
  const clubhouse = savedMap('clubhouse');
  const occupied = [-0.499, 3.537].map(z => floorIndexAt(clubhouse, z));
  const shown = mode => actionFloorStates(clubhouse.floors.length, mode, occupied)
    .flatMap((state, index) => state === 'active' ? [clubhouse.floors[index].name] : []);
  assert.deepEqual(shown('auto'), ['1F', '2F']);
  assert.deepEqual(shown(occupied[1]), ['2F']);
  assert.deepEqual(shown('all'), clubhouse.floors.map(floor => floor.name));
  const coastline = savedMap('coastline');
  const floor = floorIndexAt(coastline, 6.4);
  assert.equal(coastline.floors[floor].name, '2F');
  const states = actionFloorStates(coastline.floors.length, 'auto', [floor, floor]);
  assert.equal(states[floor], 'active');
  assert.equal(states.filter(state => state === 'active').length, 1);
  assert.ok(actionFloorStates(coastline.floors.length, 'auto', []).every(state => state === 'ghost'));
});

test('fitted reference surfaces clear saved floor clipping with bounded display lift', () => {
  const clubhouse = savedMap('clubhouse');
  const coastline = savedMap('coastline');
  for (const [map, x, y, z, expected] of [
    [clubhouse, -50.523, 85.133, -0.499, 0.525],
    [clubhouse, -51.089, 92.548, 3.537, 4.325],
    [coastline, 59.755, 39.897, 2.284, 3.125],
  ]) {
    const floor = floorIndexAt(map, z);
    assert.ok(Math.abs(visualFootZ(map, floor, x, y, z) - expected) < 1e-6);
    assert.equal(visualFootZ(map, floor, x + 1000, y, z), z);
    assert.equal(visualFootZ(map, floor, x, y, z - 2), z - 2);
    assert.equal(visualFootZ(map, null, x, y, z), z);
  }
});

test('mined stairs rediscover the traced Clubhouse east flight and stay display-only', () => {
  const clubhouse = savedMap('clubhouse');
  const stairs = blueprintStairs(clubhouse);
  assert.ok(stairs.length > 1);
  assert.equal(blueprintStairs(clubhouse), stairs, 'flights are cached per map');
  // The east stair traced on sheets 2/3 from (1175, 420) up to (1175, 351).
  const treads = [405, 385, 360].map(v => {
    const [x, y] = sheetToWorld(clubhouse, 1175, v);
    const hits = stairs.filter(stair => clubhouse.floors[stair.from].name === '1F' && clubhouse.floors[stair.to].name === '2F')
      .map(stair => stairTread(stair, x, y)).filter(top => top !== null);
    assert.ok(hits.length, `no 1F->2F tread at sheet (1175, ${v})`);
    return Math.max(...hits);
  });
  assert.ok(treads[0] < treads[1] && treads[1] < treads[2], `treads rise toward 2F: ${treads}`);
  for (const stair of stairs) {
    assert.ok(stair.columns.every(({ top, bottom }) => top > bottom && top <= clubhouse.floors[stair.to].zBase + 1e-9));
  }
  // Clubhouse 2356: StonedLadd at -0.50 m sits on the top tread of the basement stair that saved climbs
  // put there, so the mined tread wins over lifting the feet 1 m onto the fitted 1F slab.
  const top = visualFootZ(clubhouse, floorIndexAt(clubhouse, -0.499), -50.523, 85.133, -0.499, stairs);
  assert.ok(Math.abs(top - (-0.475)) < 1e-6, `StonedLadd tread ${top}`);
  const unregistered = { ...clubhouse, registration: { ...clubhouse.registration, status: 'approximate' } };
  assert.deepEqual(blueprintStairs(unregistered), []);
  assert.deepEqual(blueprintStairs({ ...clubhouse, stairs: undefined }), []);
});

test('a defender climbing the Chalet basement stair stands on a tread, not beside a wall', () => {
  // Saved Chalet match 2026-12-12_20-09-36, Round 6: joecho4a (Defense) between B and 1F.
  const chalet = savedMap('chalet');
  const stairs = blueprintStairs(chalet);
  for (const [t, x, y, z] of [[153.2, -3.9, -23.72, -3.02], [155.6, -1.11, -25.61, -1.55], [158.4, -0.64, -25.66, -1.16]]) {
    const floor = floorIndexAt(chalet, z);
    const flight = stairs.find(stair => chalet.floors[stair.from].name === 'B' && chalet.floors[stair.to].name === '1F'
      && stairTread(stair, x, y) !== null);
    assert.ok(flight, `no B->1F stair under joecho4a at ${t} s`);
    const foot = visualFootZ(chalet, floor, x, y, z, stairs);
    assert.ok(Math.abs(foot - z) <= 0.4, `${t} s: feet ${foot} stay near recorded ${z}`);
    assert.ok(Math.abs(foot - 0.025 - stairTread(flight, x, y)) < 1e-9, `${t} s: feet rest on the drawn tread`);
  }
});

test('compare home links retain filters, trim and cap selections without leaking into match links', () => {
  const compare = [' ', ' P ', ' Ada ', 'ada', 'B+', 'C.', 'D', 'E'];
  const route = { view: 'home', player: 'p', map: 'kanal', range: '7', tab: 'compare', compare };
  assert.deepEqual(parseAimHash(aimHref(route)), { ...route, compare: ['Ada', 'B+', 'C.', 'D'] });
  assert.equal(parseAimHash('#aim/match/m1?compare=Ada').compare, undefined);
  assert.equal(parseAimHash('#aim/engagement/1?compare=Ada').compare, undefined);
});

test('compare resolves profile IDs and renames without picking ambiguous aliases or duplicating primary', () => {
  const roster = [
    { profileId: 'p', name: 'Primary', aliases: ['OldPrimary'] },
    { profileId: 'a', name: 'Ada', aliases: ['OldAda', 'Shared'] },
    { profileId: 'b', name: 'Bo', aliases: ['Shared'] },
  ];
  assert.deepEqual(resolveCompare('oldprimary', [' P ', ' oldAda ', 'A', 'shared', 'Unknown', 'unknown'], roster), {
    primaryProfile: roster[0], profiles: [roster[1]], unavailable: ['shared', 'Unknown'],
  });
});

test('compare uses exact IDs and time-to-align match points; keeps zero, sample counts and missing states distinct', () => {
  const make = (id, trend, summary) => ({ id, name: id, overview: {
    recent: trend.filter(row => row.member !== false).map(({ matchId, date }) => ({ matchId, playedAt: date, name: 'Duplicate label' })),
    thresholds: { kpiMinN: 5 }, kpis: [{ key: 'time_to_align_ms', trend, ...summary }],
  } });
  const A = make('a', [
    { matchId: 'm2', date: '2026-12-02', value: 0, n: 1 },
    { matchId: 'm1', date: '2026-12-01', value: 200, n: 5 },
    { matchId: 'foreign', date: '2026-12-04', value: 999, n: 99, member: false },
  ], { value: 195, n: 6, lo: 0, hi: 201 });
  const B = make('b', [
    { matchId: 'm3', date: '2026-12-02', value: 400, n: 4 },
    { matchId: 'm2', date: '2026-12-02', value: null, n: 0 },
  ], { value: null, n: 4, reason: 'Need 5' });
  const C = make('c', [{ matchId: 'm1', date: '2026-12-01', value: 175, n: 5 }]);
  const shared = buildCompareModel([A, B], 'shared');
  assert.deepEqual(shared.rows.map(row => row.match.matchId), ['m2']);
  assert.deepEqual(shared.rows[0].cells, [{ value: 0, n: 1, state: 'small-sample' }, { value: null, n: 0, state: 'no-timed-duels' }]);
  assert.deepEqual(shared.summaries.map(({ matches, n, value, lo, hi, reason }) => [matches, n, value, lo, hi, reason]),
    [[2, 6, 195, 0, 201, null], [2, 4, null, null, null, 'Need 5']]);
  assert.deepEqual(buildCompareModel([A, B, C], 'shared').rows, []);
  const failed = { id: 'bad', name: 'bad', error: 'offline' };
  assert.deepEqual(buildCompareModel([A, B, failed], 'shared').rows, []);
  const all = buildCompareModel([A, B, failed], 'all');
  assert.equal(all.incomplete, true);
  assert.deepEqual(all.rows.map(row => row.match.matchId), ['m1', 'm2', 'm3']);
  assert.deepEqual(all.rows[0].cells.map(cell => cell.state), ['measured', 'not-in-history', 'unavailable']);
});

test('human map labels are not keyed as slugs or shown as Unlisted map', () => {
  assert.equal(mapLabel('Nighthaven Labs'), 'Nighthaven Labs');
  assert.equal(mapLabel('nighthaven'), 'Nighthaven Labs');
  assert.equal(mapLabel('Coastline'), 'Coastline');
  assert.equal(mapLabel('Some New Map'), 'Some New Map');
  assert.equal(mapLabel('not-a-map'), 'Unlisted map');
  assert.equal(mapLabel('Map(436375283234)'), 'Unlisted map');
  assert.match(mapThumb('Nighthaven Labs'), /nighthaven/);
  assert.equal(distanceBandOrder('0-5 m') < distanceBandOrder('10-20 m'), true);
  assert.equal(distanceBandOrder('unknown'), 5);
});

test('target-paper filters keep source instants and distance ranges separate', () => {
  const points = [
    point(1, '0-5 m', -0.8, 0.1),
    point(2, '10-20 m', 0.9, -0.2, { contactSource: 'fallback', playerOp: 'Doc', side: 'Defense' }),
    point(3, '10-20 m', 0.2, 0.1),
    point(4, '20-40 m', 3.2, 2.9),
  ];
  const options = plotOptions(points);
  assert.deepEqual(options.distances, ['0-5 m', '10-20 m', '20-40 m']);
  assert.deepEqual(options.sources, ['detected', 'fallback']);
  assert.deepEqual(applyPlotFilters(points, { operator: '', side: '', distance: '', motion: '', role: '', source: 'detected' }).map((p) => p.engagementId), [1, 3, 4]);
  assert.deepEqual(applyPlotFilters(points, { operator: 'Doc', side: 'Defense', distance: '10-20 m', motion: '', role: '', source: 'fallback' }).map((p) => p.engagementId), [2]);
  assert.deepEqual(plotClipping(points, 2), { inside: 3, outside: 1 });
});

test('directional summaries are descriptive, counted and threshold-gated', () => {
  const points = [
    point(1, '0-5 m', -0.8, 0.1),
    point(2, '0-5 m', -0.6, -0.2),
    point(3, '0-5 m', 0.1, 0),
    point(4, '10-20 m', 0.9, 0.4),
  ];
  const summaries = directionalSummaries(points, 3);
  assert.deepEqual(summaries.map((s) => [s.band, s.n, s.meetsMinN]), [['0-5 m', 3, true], ['10-20 m', 1, false]]);
  assert.equal(summaries[0].left, 2);
  assert.equal(summaries[0].right, 0);
  assert.equal(summaries[0].centred, 1);
  assert.equal(summaries[0].high, 0);
  assert.equal(summaries[0].low, 1);
  assert.equal(summaries[0].level, 2);
  assert.equal(summaries[0].medianHead, -0.6);
  assert.match(plotCoverageText({ total: 5, plotted: 4, missingHorizontal: 1, missingPaired: 2 }, 3, 10), /4 of 5 duels/);
  assert.match(plotCoverageText({ total: 5, plotted: 4, missingHorizontal: 1, missingPaired: 2 }, 3, 10, 2), /3 fights match.*2 contact markers are inside.*no usable horizontal projection/);
  assert.match(plotCoverageText({ total: 5, plotted: 4, killNotComputed: 5 }, 3, 10), /Re-import to tierA\/8 to check these fights/);
  assert.match(plotCoverageText({ total: 5, plotted: 4, killPlotted: 4, killNotComputed: 1 }, 3, 10), /Re-import to tierA\/8 to check them/);
  assert.deepEqual(directionalSummaries([...points, point(5, '0-5 m', 1, 1, { contactSource: 'fallback' })], 3)
    .filter((summary) => summary.band === '0-5 m').map(({ source, n }) => [source, n]), [['detected', 3], ['fallback', 1]]);
});

function detail(events, actors) {
  return {
    engagement: { matchId: 'm1', round: 1, player: 'A', enemy: 'B' },
    window: { t0: 0, t1: 2, contactT: null, killT: 1 },
    events,
    actors,
    series: { yawError: [], distance: [], speed: [] },
  };
}

test('Aim rejects stale engagement scope and supports both player aliases and ID-only links', () => {
  const stored = detail([], [{ name: 'A', role: 'player', profileId: 'profile-a' }]);
  stored.engagement.id = 7;
  const scope = { id: 7, matchId: 'm1', round: 1 };
  for (const player of ['A', 'PROFILE-A', null]) assert.equal(engagementMatchesRoute(stored, { ...scope, player }), true);
  for (const mismatch of [{ id: 8 }, { matchId: 'm2' }, { round: 2 }, { player: 'B' }]) {
    assert.equal(engagementMatchesRoute(stored, { ...scope, ...mismatch }), false);
  }
  assert.equal(engagementMatchesRoute(stored, { id: 7 }), true);
});

test('Aim extrapolated elimination cannot produce a victim ghost, even at a sampled position', () => {
  const victim = { name: 'B', role: 'enemy', track: [[1, 2, 3, 4, 0, null, true]] };
  const report = { t: 1, type: 'kill', killer: 'A', victim: 'B', timestampSource: 'packet', packetBracketed: false };
  const stored = detail([report], [victim]);
  const [event] = replayEvents(stored);
  assert.equal(event.kind, 'feed');
  assert.equal(event.estimated, true);
  assert.equal(event.spatial, undefined);
  assert.match(availabilityText(actorAvailability(stored, victim, 1)), /life state at this time is unknown\. HP unavailable in decoded replay/);
  stored.engagement.enemyDeathT = 1;
  assert.equal(replayEvents(stored).find(e => e.kind === 'kill')?.spatial?.victim, 'B');
  stored.engagement.enemyDeathT = null;
  report.packetBracketed = true;
  assert.equal(replayEvents(stored).some(e => e.spatial), false);
});

test('feed team kills need a validated same-team roster pair; otherwise copy stays generic', () => {
  const sameTeam = detail([{ t: 1, packetT: 1, type: 'kill', killer: 'A', victim: 'B', timestampSource: 'packet', packetBracketed: true }], [
    { name: 'A', role: 'player', team: 0, track: [[0, 0, 0, 0, 0], [1, 1, 0, 0, 0]] },
    { name: 'B', role: 'enemy', team: 0, track: [[0, 10, 0, 0, 180], [1, 10, 0, 0, null]], deathT: 1 },
  ]);
  const kill = replayEvents(sameTeam).find((event) => event.kind === 'kill');
  assert.equal(kill.teamKill, true);
  assert.equal(kill.description, 'A team-killed B');

  const unknown = detail([{ t: 1, packetT: 1, type: 'kill', killer: 'A', victim: 'Z', timestampSource: 'packet', packetBracketed: true }], [
    { name: 'A', role: 'player', team: 0, track: [[0, 0, 0, 0, 0], [1, 1, 0, 0, 0]] },
    { name: 'B', role: 'enemy', team: 1, track: [[0, 10, 0, 0, 180], [1, 10, 0, 0, 180]], deathT: 1 },
  ]);
  const generic = replayEvents(unknown).find((event) => event.kind === 'kill');
  assert.equal(generic.teamKill, false);
  assert.equal(generic.description, 'A eliminated Z');
});

test('event context names the missing fighter and does not extrapolate a pose', () => {
  const stored = detail([{ t: 1, packetT: 1, type: 'kill', killer: 'A', victim: 'B', timestampSource: 'packet', packetBracketed: true }], [
    { name: 'A', role: 'player', team: 0, track: [[0, 0, 0, 0, 0], [1.6, 0, 0, 0, 0, null, true]] },
    { name: 'B', role: 'enemy', team: 1, track: [[0, 10, 0, 0, 180], [1.6, 10, 0, 0, null, null, true]], deathT: 1 },
  ]);
  const kill = replayEvents(stored).find((event) => event.kind === 'kill');
  const context = eventContext(stored, kill, null);
  assert.deepEqual(context.missing, ['B', 'A']);
  assert.match(context.notes.join(' '), /B: no observed pose at 1\.000 s/);
  assert.match(context.notes.join(' '), /A: no observed pose at 1\.000 s/);
  assert.match(context.notes.join(' '), /next observed row 1\.600 s/);
  assert.doesNotMatch(context.notes[0], /next observed row/);
  assert.match(context.notes.join(' '), /No position was extrapolated/);
});

test('availability explains the affected fighter, last sample and an outside-window next sample', () => {
  const stored = detail([], [
    { name: 'A', role: 'player', team: 0, track: [[0, 0, 0, 0, 0, null, true], [0.5, 0, 0, 0, 0, null, true], [0.6, 0, 0, 0, 0, null, false]], nextSampleT: 2.1, nextObservedT: 2.2 },
    { name: 'B', role: 'enemy', team: 1, track: [[0, 10, 0, 0, 180], [1, 10, 0, 0, 180]], deathT: 1 },
  ]);
  const available = actorAvailability(stored, stored.actors[0], 1);
  assert.equal(available.state, 'after-last');
  assert.equal(available.lastObservedT, 0.5);
  assert.equal(available.nextOutsideWindow, true);
  assert.match(availabilityText(available), /row at 2\.200 s is outside/);
  const eliminated = actorAvailability(stored, stored.actors[1], 1);
  assert.equal(eliminated.state, 'eliminated');
  assert.match(availabilityText(eliminated), /HP unavailable in decoded replay/);
  assert.ok(availabilityText(eliminated).includes(HEALTH_UNAVAILABLE));
});

test('match routes keep a chosen filter and focused result across refresh', () => {
  const route = parseAimHash('#aim/match/m1/r4?player=Alice&filter=contacts&focus=4053');
  assert.deepEqual(route, {
    view: 'match', matchId: 'm1', round: 4, player: 'Alice', filter: 'contacts', focus: 4053,
  });
  assert.equal(aimHref(route), '#aim/match/m1/r4?player=Alice&filter=contacts&focus=4053');
  const plain = parseAimHash('#aim/match/m1?player=Alice');
  assert.equal(plain.filter, undefined);
  assert.equal(plain.focus, undefined);
  const unsafe = parseAimHash('#aim/match/m1?filter=evil&focus=0');
  assert.equal(unsafe.filter, undefined);
  assert.equal(unsafe.focus, undefined);
});

test('the 3D action picks a valid focus or the first visible result, and names it', () => {
  const results = [
    { id: 10, round: 1, outcome: 'won', enemy: 'Ash' },
    { id: 11, round: 4, outcome: 'lost', enemy: 'Doc' },
  ];
  assert.equal(chooseVisibleResult(results, 11)?.id, 11);
  assert.equal(chooseVisibleResult(results, 999)?.id, 10);
  assert.equal(chooseVisibleResult(results, null)?.id, 10);
  assert.equal(chooseVisibleResult([], 11), null);
  assert.equal(resultCtaLabel({ round: 4, outcome: 'lost', enemy: 'Doc' }), 'Round 4 · lost vs Doc');
  assert.equal(resultCtaLabel({ round: 4, outcome: 'won', enemy: 'Ash', kind: 'contact' }), 'Round 4 · close contact vs Ash');
  assert.equal(resultCtaLabel({ round: 2, outcome: 'won', enemy: null }), 'Round 2 · won vs unknown opponent');
});

test('heatmap layer merges team cells per floor and keeps phases separate', () => {
  const cell = (floor, cx, cy, count) => ({ floor, cx, cy, x: cx * 2 + 1, y: cy * 2 + 1, count, dwellS: count * 0.2 });
  const round = {
    playerStats: { A: { team: 0 }, B: { team: 0 }, C: { team: 1 } },
    teamStats: [{ team: 0, players: ['A', 'B'] }, { team: 1, players: ['C'] }],
    heatmaps: {
      A: [cell('1F', 0, 0, 10), cell('2F', 1, 1, 5)],
      B: [cell('1F', 0, 0, 30), cell('1F', 2, 0, 4)],
      C: [cell('1F', 0, 0, 99)],
    },
    positions: { A: { heatmapsByPhase: { prep: [cell('2F', 1, 1, 5)] } }, B: {} },
  };
  const merged = mergeHeatCells(round, ['A', 'B'], 'all');
  assert.equal(merged.find(item => item.floor === '1F' && item.cx === 0).count, 40, 'same bin sums across players');
  assert.equal(round.heatmaps.A[0].count, 10, 'merging does not mutate the source cells');

  const player = buildHeatmapLayer(round, 'A', { scope: 'player', phase: 'all' });
  assert.equal(player.label, 'A');
  assert.deepEqual(player.floors.map(entry => [entry.floor, entry.maxDwellS]), [['1F', 2], ['2F', 1]]);

  const team = buildHeatmapLayer(round, 'A', { scope: 'team', phase: 'all' });
  assert.match(team.label, /2 tracked/);
  assert.equal(team.floors[0].floor, '1F');
  assert.equal(team.floors[0].maxDwellS, 8);
  assert.ok(Math.abs(team.floors[0].dwellS - 8.8) < 1e-9);
  assert.ok(!team.cells.some(item => item.count === 99), 'the other team is never summed in');

  const prep = buildHeatmapLayer(round, 'A', { scope: 'player', phase: 'prep' });
  assert.equal(prep.available, true);
  assert.deepEqual(prep.floors.map(entry => entry.floor), ['2F']);
  assert.match(buildHeatmapLayer(round, 'A', { scope: 'team', phase: 'prep' }).label, /1 tracked/);
  const missing = buildHeatmapLayer(round, 'B', { scope: 'player', phase: 'action' });
  assert.equal(missing.available, false, 'a decode without phase cells says so instead of showing an empty floor');
});

test('heatmap colour rises with dwell even when sample counts are identical', () => {
  const heatmaps = { A: [0, 0.2].map((dwellS, cx) => ({ floor: '2F', cx, cy: 0, count: 1, dwellS })) };
  const layer = buildHeatmapLayer({ heatmaps }, 'A', { scope: 'player', phase: 'all' });
  assert.deepEqual(layer.cells.map(cell => heatValue(cell.dwellS, layer.floors[0].maxDwellS)), [0, 1]);
  assert.equal(heatValue(0, 10), 0);
  assert.equal(heatValue(10, 10), 1);
  assert.equal(heatValue(5, 0), 0);
  const values = [1, 2, 5, 9, 10].map(seconds => heatValue(seconds, 10));
  values.slice(1).forEach((value, index) => assert.ok(value > values[index]));
  const alpha = (value) => Number(heatColor(value).match(/([\d.]+)\)$/)[1]);
  assert.ok(alpha(0) < alpha(0.5) && alpha(0.5) < alpha(1));
  assert.match(heatColor(Number.NaN), /^rgba\(/);
});

test('heatmap cells paint and hit-test through the replay map projection', () => {
  const projection = { scale: 10, px: (x) => 50 + x * 10, py: (y) => 200 - y * 10 };
  const cells = [
    { x: 1, y: 2, count: 4, dwellS: 2 },
    { x: 3, y: 2, count: 9, dwellS: 4 },
  ];
  assert.deepEqual(heatCellRect(cells[0], projection), { x: 50.5, y: 170.5, w: 19, h: 19 });
  // The map's own projection of a cell centre lands inside the square it paints.
  assert.equal(heatCellAt(cells, projection.px(1), projection.py(2), projection), cells[0]);
  assert.equal(heatCellAt(cells, 75, 175, projection), cells[1], 'the next 2 m bin is a different cell');
  assert.equal(heatCellAt(cells, 49, 175, projection), null);
  assert.equal(heatCellAt(cells, 70, 175, projection), null, 'the painted gap does not report dwell');
  assert.equal(heatCellAt(cells, 60, 160, projection), null);

  // Pan and zoom move paint and hit test together; no second static transform.
  const panned = { scale: 20, px: (x) => 35 + x * 20, py: (y) => 260 - y * 20 };
  const rect = heatCellRect(cells[1], panned);
  assert.deepEqual(rect, { x: 75.5, y: 200.5, w: 39, h: 39 });
  assert.equal(heatCellAt(cells, panned.px(3), panned.py(2), panned), cells[1]);
});

test('match and theater return context is validated before it is kept', () => {
  const match = '#aim/match/m1/r4?player=Alice&filter=contacts&focus=4053';
  const link = `#aim/engagement/12/contacts?match=m1&round=4&player=Alice&return=${encodeURIComponent(match)}`;
  const parsed = parseAimHash(link);
  assert.equal(parsed.view, 'engagement');
  assert.equal(parsed.returnTo, match);
  const roundTrip = parseAimHash(aimHref(parsed));
  assert.equal(roundTrip.view, 'engagement');
  assert.equal(roundTrip.id, 12);
  assert.equal(roundTrip.browse, 'contacts');
  assert.equal(roundTrip.returnTo, match);

  const external = parseAimHash(`#aim/engagement/12?match=m1&round=4&player=Alice&return=${encodeURIComponent('https://example.test/')}`);
  assert.equal(external.returnTo, undefined);
  const otherMatch = parseAimHash(`#aim/engagement/12?match=m1&round=4&player=Alice&return=${encodeURIComponent('#aim/match/m2/r4?player=Alice')}`);
  assert.equal(otherMatch.returnTo, undefined);
  const otherRound = parseAimHash(`#aim/engagement/12?match=m1&round=4&player=Alice&return=${encodeURIComponent('#aim/match/m1/r3?player=Alice')}`);
  assert.equal(otherRound.returnTo, undefined);
  const otherPlayer = parseAimHash(`#aim/engagement/12?match=m1&round=4&player=Alice&return=${encodeURIComponent('#aim/match/m1/r4?player=Bob')}`);
  assert.equal(otherPlayer.returnTo, undefined);

  const source = '#aim/engagement/9/all?match=m1&round=4&player=Alice';
  const teammate = parseAimHash(`#aim/engagement/12?match=m1&round=4&player=Bob&from=9&chosen=1&at=10&return=${encodeURIComponent(source)}`);
  assert.equal(teammate.view, 'engagement');
  assert.equal(teammate.returnTo, source);
  const wrongSource = parseAimHash(`#aim/engagement/12?match=m1&round=4&player=Bob&from=9&chosen=1&at=10&return=${encodeURIComponent('#aim/engagement/8/all?match=m1&round=4&player=Alice')}`);
  assert.equal(wrongSource.returnTo, undefined);
  assert.equal(parseAimHash('#aim/engagement/12?match=m1&round=4&player=Bob&from=9&chosen=1&at=10').returnTo, undefined);
});

test('filter changes keep the effective result when visible and fall back deterministically', () => {
  const duel = { id: 10, round: 4, outcome: 'lost', enemy: 'Ash' };
  const contact = { id: 11, round: 4, outcome: 'none', enemy: 'Doc' };
  const all = [duel, contact];
  const contacts = [contact];
  const fights = [duel];
  // A selected contact survives Contacts -> All events and is still selectable.
  const effective = chooseVisibleResult(contacts, 11)?.id;
  assert.equal(effective, 11);
  assert.equal(chooseVisibleResult(all, effective)?.id, 11);
  // A hidden duel falls back to the first visible contact.
  assert.equal(chooseVisibleResult(contacts, 10)?.id, 11);
  // An all-events list that contains only contacts still has a choice.
  assert.equal(chooseVisibleResult(contacts, 999)?.id, 11);
  assert.equal(chooseVisibleResult(fights, 11)?.id, 10);
  assert.equal(chooseVisibleResult([], 11), null);
});

test('legacy aim death time uses stored or supported timing, never the track end', () => {
  const track = [[0, 0, 0, 0, 0], [9, 0, 0, 0, 0]];
  const actor = { name: 'A', role: 'player', team: 0, track };
  const empty = detail([], [actor]);
  assert.equal(deathTime(empty, empty.actors[0]), null);
  assert.equal(eliminationRecorded(empty, empty.actors[0]), false);

  const marked = detail([], [actor]);
  marked.engagement.playerDied = true;
  assert.equal(deathTime(marked, marked.actors[0]), null, 'no pose end inference');
  assert.equal(eliminationRecorded(marked, marked.actors[0]), true);

  const anchored = detail([], [{ ...actor, deathT: 5 }]);
  assert.equal(deathTime(anchored, anchored.actors[0]), 5);

  const legacyEvent = detail([{ t: 3, type: 'kill', victim: 'A' }], [actor]);
  assert.equal(deathTime(legacyEvent, legacyEvent.actors[0]), 3);

  const bracketed = detail([{ t: 3, type: 'kill', victim: 'A', timestampSource: 'packet', packetBracketed: true }], [actor]);
  assert.equal(deathTime(bracketed, bracketed.actors[0]), 3);

  const extrapolated = detail([{ t: 3, type: 'kill', victim: 'A', timestampSource: 'packet', packetBracketed: false }], [actor]);
  assert.equal(deathTime(extrapolated, extrapolated.actors[0]), null);
  assert.equal(eliminationRecorded(extrapolated, extrapolated.actors[0]), true);

  const feedClock = detail([{ t: 3, type: 'kill', victim: 'A', timestampSource: 'feed_clock' }], [actor]);
  assert.equal(deathTime(feedClock, feedClock.actors[0]), null);
});

test('native roster life state names an untimed or extrapolated elimination instead of Live', () => {
  const noReport = { events: [] };
  assert.equal(nativeLifeState(noReport, 'A', 5).state, 'live');

  const extrapolated = { events: [{ t: 3, type: 'kill', victim: 'A', timestampSource: 'packet', packetBracketed: false }] };
  assert.equal(nativeLifeState(extrapolated, 'A', 1).state, 'reported');
  assert.equal(nativeLifeState(extrapolated, 'A', 9).state, 'reported');
  assert.equal(deathTimes(extrapolated).get('A'), 3, 'pose suppression keeps the reported time');

  const feedClock = { events: [{ t: 3, type: 'death', victim: 'A', timestampSource: 'feed_clock' }] };
  assert.equal(nativeLifeState(feedClock, 'A', 1).state, 'reported');

  const untimed = { events: [{ t: null, type: 'death', victim: 'A', timestampSource: 'unknown' }] };
  assert.equal(nativeLifeState(untimed, 'A', 1).state, 'reported');

  const trusted = { events: [{ t: 3, type: 'kill', victim: 'A', timestampSource: 'packet', packetBracketed: true }] };
  assert.equal(nativeLifeState(trusted, 'A', 2).state, 'live');
  assert.equal(nativeLifeState(trusted, 'A', 3).state, 'eliminated');
});

test('a follow view names a track gap instead of silently showing an above shot', () => {
  const rows = [];
  for (let t = 160; t <= 165.6 + 1e-9; t += 0.2) rows.push([Number(t.toFixed(1)), 2, 2, 0, 74.6, null, true]);
  // Chalet repro: osean.y has no recorded position from 165.63 to 171.43 s.
  for (let t = 171.4; t <= 173 + 1e-9; t += 0.2) rows.push([Number(t.toFixed(1)), 3, 2, 0, -170.4, null, true]);
  const enemy = { name: 'osean.y', role: 'enemy', team: 1, track: rows, deathT: 172.999 };
  const stored = detail([], [
    { name: 'noSleep_rb6', role: 'player', team: 0, track: [[160, 1, 1, 0, 0], [175, 1, 1, 0, 0]] },
    enemy,
  ]);
  stored.window = { t0: 160, t1: 175, contactT: 171.0, killT: 172.999 };
  const window = { t0: 160, t1: 175 };

  const gap = followViewStatus(stored, 'enemy', 168, window);
  assert.equal(gap.mode, 'above');
  assert.equal(gap.reason, 'gap');
  assert.match(gap.banner, /Enemy view paused — no recorded position for osean\.y \(track gap 165\.6–171\.4 s\); showing from above/);
  assert.equal(gap.gap.from, 165.6);
  assert.equal(gap.gap.to, 171.4);
  // Samples resume: the same preset returns to first person automatically.
  assert.equal(followViewStatus(stored, 'enemy', 171.6, window).mode, 'first-person');
  // After death there is no first-person view and the banner says so.
  const dead = followViewStatus(stored, 'enemy', 173, window);
  assert.equal(dead.reason, 'eliminated');
  assert.match(dead.banner, /was eliminated at 173\.0 s/);
  // Opening the view can start at the first covered sample in the window.
  assert.equal(firstFollowUsable(stored, 'enemy', window), 160);
  assert.equal(gap.firstUsableT, 160);

  const coverage = followCoverage(stored, 'enemy', window);
  assert.equal(coverage.windowSeconds, 15);
  assert.ok(coverage.recordedSeconds > 6 && coverage.recordedSeconds < 9, `${coverage.recordedSeconds}`);
});

test('a live pose without a recorded yaw is an above shot with a named reason', () => {
  const track = [
    [167.8, 2, 2, 0, null, null, true],
    [168, 2, 2, 0, null, null, true],
    [168.2, 2, 2, 0, null, null, true],
  ];
  const stored = detail([], [
    { name: 'A', role: 'player', team: 0, track },
    { name: 'B', role: 'enemy', team: 1, track: [[167, 3, 2, 0, 0], [169, 3, 2, 0, 0]] },
  ]);
  stored.window = { t0: 160, t1: 175, contactT: null, killT: null };
  const status = followViewStatus(stored, 'player', 168, { t0: 160, t1: 175 });
  assert.equal(status.mode, 'above');
  assert.equal(status.reason, 'no-heading');
  assert.match(status.banner, /no recorded heading for A at 168\.0 s; showing from above/);
  assert.equal(status.firstUsableT, null);
});
