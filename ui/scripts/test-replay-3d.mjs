import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isSameEncounterMoment, movingActors, playableTeammate, replay3DChoices, resolveReplay3DChoice, teammateRows } from '../src/lib/replay3d.ts';
import { aimHref, parseAimHash } from '../src/aim/route.ts';
import { activeFloor, DEFAULT_TRACK_VIEW, zoomTrack } from '../src/aim/theater/view.ts';
import { registeredReplayBands, registeredReplayFloor, registeredSheetFloor, replayFloorBands, sheetTransform } from '../src/lib/replayFloorPlan.ts';
import { floorForZ } from '../src/lib/nativeTracks.ts';
import { interiorCoverage, interiorReference } from '../src/aim/theater/interiorReference.ts';

const matchId = 'Service ID / special%';
const player = 'Player.A';
const row = (id, fields) => ({ id, matchId, round: 7, player, enemy: 'Opponent-B', t: 50 + id, ...fields });
const death = row(1, { clock: '02:02', outcome: 'lost', playerDied: true });
const kill = row(2, { clock: '2:01', outcome: 'won', playerKilled: true });
const contact = row(3, { clock: '2:00', outcome: 'none', confidence: 'proximity_only' });
const match = (entries) => ({ match: { matchId }, rounds: [
  { round: 4, engagements: [row(4, { round: 4, outcome: 'lost' })] },
  { round: 7, engagements: entries },
] });

test('theater default uses the selected elimination before a death, with match, round and POV enforced', () => {
  const foreign = [row(5, { matchId: 'Another ID' }), row(6, { round: 4 }), row(7, { player: 'Someone else' })];
  const current = match([contact, ...foreign, death, kill]);
  const event = { kind: 'Kill', event_index: 30, clock: '02:01', actor: 'Player.A', target: 'Opponent-B' };
  assert.deepEqual(replay3DChoices(current, matchId, 7, player, event)
    .map(({ engagement, reason }) => [engagement.id, reason]), [[2, 'selected event'], [1, 'death'], [3, 'close contact']]);
  assert.deepEqual(replay3DChoices(current, 'another match', 7, player, event), []);
  assert.deepEqual(replay3DChoices(current, matchId, 6, player, event), []);
});

test('a clock or actor match in the wrong kill direction cannot masquerade as the selected event', () => {
  const event = { kind: 'Kill', clock: '2:01', actor: 'Opponent-B', target: 'Player.A' };
  const current = match([kill, death]);
  assert.equal(replay3DChoices(current, matchId, 7, player, event)[0].reason, 'death');
  assert.equal(replay3DChoices(current, matchId, 7, player, { ...event, clock: '2:02' })[0].reason, 'selected event');
});

test('an unavailable or ambiguous requested encounter does not switch to the event default', () => {
  const event = { kind: 'Kill', clock: '2:01', actor: player, target: kill.enemy };
  const choices = replay3DChoices(match([kill, death]), matchId, 7, player, event);
  assert.equal(resolveReplay3DChoice(choices, null, true).engagement.id, kill.id);
  assert.equal(resolveReplay3DChoice(choices, death.id, true).engagement.id, death.id);
  assert.equal(resolveReplay3DChoice(choices, 451, true), undefined);
  assert.equal(resolveReplay3DChoice(choices, 'invalid', false), undefined);
  assert.equal(resolveReplay3DChoice([...choices, choices[0]], kill.id, true), undefined);
});

test('a repeated clock with ambiguous participants keeps the death fallback', () => {
  const event = { kind: 'Kill', clock: '2:01', actor: player, target: kill.enemy };
  const current = match([kill, death, row(8, { clock: '2:01', outcome: 'won' })]);
  assert.equal(replay3DChoices(current, matchId, 7, player, event)[0].reason, 'death');
});

test('duplicate indexed rounds are not treated as a unique round', () => {
  const ambiguous = match([kill, death]);
  ambiguous.rounds.push({ round: 7, engagements: [kill] });
  assert.deepEqual(replay3DChoices(ambiguous, matchId, 7, player, undefined), []);
});

test('registered floors override heuristic names and include negative basement elevations', () => {
  const basement = { name: 'B', zBase: -3.7, zBand: [-5.61, -2.3] };
  const floor = { name: '2F', zBase: 4.1, zBand: [2, 7.3] };
  const geo = { registration: { status: 'fitted' }, floors: [basement, floor, { name: 'Roof', zBand: null }] };
  const [band, below] = registeredReplayBands(geo);
  assert.equal(floorForZ(-3.7, [below, band]), 'B');
  assert.equal(floorForZ(4.1, [below, band]), '2F');
  assert.equal(registeredReplayFloor(geo, below), basement);
  assert.equal(registeredReplayFloor(geo, band), floor);
  assert.equal(registeredReplayFloor({ ...geo, registration: { status: 'unregistered' } }, band), null);
  assert.equal(registeredReplayFloor(geo, { ...band, zMin: 7 }), null);
  assert.equal(registeredReplayFloor(geo, { ...band, name: 'Outside' }), null);
  assert.equal(registeredReplayFloor({ ...geo, floors: [{ ...floor, zBand: null }] }, band), null);
});

test('any sheet of a registered map reuses its registered corners; unregistered maps get none', () => {
  const corners = [[-10, 5], [10, 5], [10, -5], [-10, -5]];
  const roof = { name: 'Roof', sheet: 4, zBand: null, imageCorners: corners };
  const geo = { registration: { status: 'fitted' }, floors: [{ name: '1F', sheet: 2, zBand: [-1, 2], imageCorners: corners }, roof] };
  assert.equal(registeredSheetFloor(geo, 4), roof);
  assert.equal(registeredSheetFloor({ ...geo, registration: { status: 'approximate' } }, 4), roof);
  assert.equal(registeredSheetFloor(geo, 9), null);
  assert.equal(registeredSheetFloor({ ...geo, registration: { status: 'unregistered' } }, 4), null);
  assert.equal(registeredSheetFloor({ ...geo, floors: [{ ...roof, imageCorners: null }] }, 4), null);
  assert.equal(registeredSheetFloor(null, 4), null);
});

test('the header floor control offers registered bands over the decoder bands', () => {
  const decoded = [{ name: 'Roof', zMin: 8, zMax: 20 }, { name: '2F', zMin: 3.5, zMax: 8 }, { name: '1F', zMin: -5, zMax: 3.5 }];
  const chalet = { registration: { status: 'fitted' }, floors: [
    { name: 'B', zBand: [-4.8, -0.9] }, { name: '1F', zBand: [-0.9, 3.5] }, { name: '2F', zBand: [3.5, 12.39] }, { name: 'Roof', zBand: null }] };
  assert.deepEqual(replayFloorBands(chalet, decoded).map(band => band.name), ['2F', '1F', 'B']);
  assert.deepEqual(replayFloorBands({ ...chalet, registration: { status: 'approximate' } }, decoded).map(band => band.name), ['2F', '1F', 'B']);
  assert.deepEqual(replayFloorBands({ ...chalet, registration: { status: 'unregistered' } }, decoded), decoded);
  assert.deepEqual(replayFloorBands(null, decoded), decoded);
  assert.deepEqual(replayFloorBands(null, undefined), []);
});

test('a standalone death matches the selected victim and clock without inventing an attacker', () => {
  const unknown = row(9, { clock: '0:47', enemy: '', playerDied: true, outcome: 'lost' });
  const event = { kind: 'Death', clock: '0:47', actor: player };
  assert.equal(replay3DChoices(match([death, unknown]), matchId, 7, player, event)[0].engagement.id, 9);
});

test('registered image keeps its corner orientation through the native projection', () => {
  const corners = [[30, 20], [30, 40], [45, 40], [45, 20]];
  assert.deepEqual(sheetTransform(corners, (x, y) => [x * 2 + 5, y * 3 - 10]), [0, 60, 30, 0, 65, 50]);
  assert.equal(sheetTransform(corners, (x) => [x, 0]), null);
});

test('furnishing traces are bound to the original registered blueprint floor and follow its transform', () => {
  const map = JSON.parse(readFileSync(new URL('../../research/map3d/calypso.json', import.meta.url), 'utf8'));
  const floor = map.floors.find(f => f.name === '2F');
  const table = interiorReference(map.map, floor).find(ref => ref.profile === 'table');
  assert.ok(table.heightM > 0 && table.heightM < floor.height && table.confidence === 'inferred');
  assert.match(table.source, /Ubisoft blueprint .*calypso-3\.jpg/);
  const [x, y] = [1017, 402];
  const projected = map.registration.pixelToWorld.map(([a, b, c]) => a * x + b * y + c);
  assert.ok(table.outline[0].every((p, index) => Math.abs(p - projected[index]) < 0.015));
  assert.deepEqual(interiorReference(map.map, { ...floor, image: '/blueprints/calypso-2.jpg' }), []);
  assert.deepEqual(interiorReference(map.map, { ...floor, imageCorners: null }), []);
  assert.deepEqual(interiorReference('coastline', floor), []);
});

test('walkable Lair marks and API objects without explicit inference cannot produce raised meshes', () => {
  const map = JSON.parse(readFileSync(new URL('../../research/map3d/lair.json', import.meta.url), 'utf8'));
  const floor = map.floors.find(f => f.name === 'B');
  const refs = interiorReference(map.map, floor);
  assert.ok(refs.some(ref => ref.heightM > 0));
  for (const id of ['basement-mark-east', 'basement-mark-middle', 'basement-mark-west']) {
    assert.equal(refs.find(ref => ref.id === id).heightM, 0);
  }
  const record = { label: 'Generic floor detail', source: 'Sheet annotation', outline: [[0, 0], [1, 0], [0, 1]], heightM: 0.9 };
  const fromApi = { ...floor, image: null, referenceObjects: [record, { ...record, confidence: 'ambiguous' },
    { ...record, confidence: 'inferred' }, { ...record, confidence: 'inferred', source: '' }] };
  assert.deepEqual(interiorReference(map.map, fromApi).map(ref => ref.heightM), [0, 0, 0.9]);
  assert.equal(interiorCoverage(map).floors, 4);
  assert.ok(interiorReference(map.map, map.floors.find(f => f.name === 'Roof')).some(r => r.id === 'east-plant'));
});

test('a theater preview requires multiple finite positions inside the playback window', () => {
  const detail = { window: { t0: 5, t1: 10 }, actors: [
    { name: 'No track', track: [] },
    { name: 'Out of range', track: [[1, 10, 20, 30], [2, 10, 20, 30]] },
    { name: 'Only one sample', track: [[5, 1, 2, 3], [5, 1, 2, 3], [6, null, null, null]] },
    { name: 'Across gap', track: [[5, 1, 2, 3], [6, 2, 2, 3]] },
    { name: 'Across break', track: [[5, 1, 2, 3], [5.1, null, null, null], [5.2, 2, 2, 3]] },
    { name: player, track: [[5, 1, 2, 3], [5.4, 2, 2, 3]] },
  ] };
  assert.deepEqual(movingActors(detail), [player]);
  assert.deepEqual(movingActors({ ...detail, window: null }), []);
});

const teammate = { role: 'teammate', name: 'Teammate', profileId: 'profile-t' };
const enemy = { role: 'enemy', name: 'Opponent-B', profileId: 'profile-e' };
const source = { engagement: { ...death, t: 184.441, contactSource: 'detected', enemyDeathT: 201.513 },
  window: { t0: 181.997, t1: 184.941, contactT: 183.497, killT: 184.441 }, actors: [teammate, enemy] };
const teammateRow = (id, fields) => row(id, { player: 'teammate', playerProfileId: 'profile-t', t: 184.1, ...fields });

test('teammate auto-match requires match, round, actor, opponent and nearby replay timing', () => {
  const nearby = teammateRow(21, { confidence: 'proximity_only' });
  const later = teammateRow(22, { t: 201.513, playerKilled: true, enemyDeathT: 201.513, clock: source.engagement.clock });
  const candidates = teammateRows(match([
    later, teammateRow(23, { matchId: 'other' }), teammateRow(24, { round: 6 }), teammateRow(25, { playerProfileId: 'other' }),
    teammateRow(26, { enemy: 'Someone else' }), nearby,
  ]), source.engagement, teammate);
  assert.deepEqual(candidates.map(({ id }) => id), [21, 22]);
  assert.deepEqual(candidates.filter((r) => isSameEncounterMoment(source, r)).map(({ id }) => id), [21]);
  assert.equal(isSameEncounterMoment(source, teammateRow(27, { t: 182.5 })), false, 'window padding is not evidence');
  assert.equal(isSameEncounterMoment({ ...source, engagement: { ...source.engagement, contactSource: 'fallback' } }, nearby), false,
    'fallback contact is not evidence of an earlier overlap');
});

test('chosen teammate details still reject changed opponent, actor, anchor or missing playback', () => {
  const indexed = teammateRow(21, {});
  const playable = { engagement: indexed, window: source.window, actors: [
    { ...teammate, role: 'player', track: [[184, 0, 0, 0], [184.2, 1, 0, 0]] }, { ...enemy, track: [] },
  ] };
  assert.ok(playableTeammate(playable, indexed, source, teammate));
  assert.equal(playableTeammate({ ...playable, engagement: { ...indexed, t: 184.8 } }, indexed, source, teammate), null);
  assert.equal(playableTeammate({ ...playable, actors: [playable.actors[0], { ...playable.actors[1], profileId: 'other' }] }, indexed, source, teammate), null);
  assert.equal(playableTeammate({ ...playable, actors: [{ ...playable.actors[0], profileId: 'other' }, playable.actors[1]] }, indexed, source, teammate), null);
  assert.equal(playableTeammate({ ...playable, window: null }, indexed, source, teammate), null);
});

test('teammate links preserve the source and explicit choice across a refresh', () => {
  const route = { view: 'engagement', id: 22, browse: 'all', player: 'profile-t', matchId, round: 7, from: 1, chosen: true, at: 201.513 };
  assert.deepEqual(parseAimHash(aimHref(route)), route);
  assert.equal(parseAimHash('#aim/engagement/22?from=99999999999999999').from, undefined);
});

test('isolating resolves one active floor, including floor zero and explicit levels', () => {
  assert.equal(activeFloor('auto', 0, 2, [1]), 0);
  assert.equal(activeFloor('auto', null, 2, [1]), 2);
  assert.equal(activeFloor('auto', null, null, [null, 1]), 1);
  assert.equal(activeFloor('auto', null, null, [null]), null);
  assert.equal(activeFloor(3, 0, 2, [1]), 3);
});

test('pointer zoom preserves its world anchor and clamps both ends', () => {
  const pointer = [70, 140];
  const zoomed = zoomTrack(DEFAULT_TRACK_VIEW, 2, pointer);
  assert.equal((pointer[0] - zoomed.x) / zoomed.scale, pointer[0]);
  assert.equal((pointer[1] - zoomed.y) / zoomed.scale, pointer[1]);
  assert.equal(zoomTrack(zoomed, 100, pointer).scale, 8);
  assert.equal(zoomTrack(zoomed, 0.001, pointer).scale, 0.25);
});
