import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildNativeRosterRows } from '../src/lib/nativeRoster.ts';
import {
  FOLLOW_FLOOR,
  PLANT_SECONDS,
  floorChoices,
  liveToolbarLinks,
  nextFloor,
  nextRoundNumber,
  plantWindow,
  playerFloorAt,
  railCollapsedFrom,
  reportedCarrier,
  roundTabs,
  saveRailCollapsed,
  siteFloor,
  siteFloorChip,
  toggleRailCollapsed,
  PLANT_SECONDS as PLANT_SECONDS_ALIAS,
} from '../src/lib/reviewModel.ts';
import { canonicalMapView, parseReviewLink, reviewHref } from '../src/live/reviewLink.ts';
import { ownsModalKey } from '../src/lib/modalKeys.ts';

const revision = 'a'.repeat(64);

function decodeWith(numbers) {
  return {
    id: 'm1', name: 'Match', map: 'Bank', build: '10050079', players: ['Alice', 'Bob'],
    recordingPlayer: 'Alice', files: numbers.map(n => `R0${n}.rec`),
    rounds: numbers.map((number, index) => ({
      number, fileRevision: revision, site: number === 2 ? '2F' : null,
      players: [
        { name: 'Alice', side: number === 2 ? 'Defense' : 'Attack', operator: 'Doc' },
        { name: 'Bob', side: number === 2 ? 'Attack' : 'Defense', operator: 'Sledge' },
      ],
      events: [],
    })),
  };
}

function reviewWith(numbers) {
  return {
    player: 'Alice',
    rounds: numbers.map(number => ({
      round: number, site: number === 2 ? '2F' : null, won: number === 2,
      side: number === 2 ? 'Defense' : 'Attack', operator: 'Doc', kills: 2, deaths: 1,
    })),
  };
}

test('round tabs come from the saved file inventory, with result/side only when decoded and known', () => {
  const match = { files: ['R06.rec', 'R01.rec', 'R02.rec'] };
  const tabs = roundTabs(match, decodeWith([2]), reviewWith([2]), 'Alice');
  assert.deepEqual(tabs.map(tab => tab.number), [1, 2, 6], 'tabs are sorted by round number');
  assert.deepEqual(tabs.map(tab => tab.decoded), [false, true, false]);
  const decoded = tabs[1];
  assert.equal(decoded.side, 'Defense');
  assert.equal(decoded.won, true);
  assert.equal(decoded.operator, 'Doc');
  const undecoded = tabs[0];
  assert.equal(undecoded.side, null, 'an undecoded tab never invents a side');
  assert.equal(undecoded.won, null, 'an undecoded tab never invents a result');
  assert.equal(undecoded.index, null);

  const noReview = roundTabs(match, decodeWith([2]), null, 'Alice')[1];
  assert.equal(noReview.decoded, true);
  assert.equal(noReview.side, 'Defense', 'side comes from the decoded roster before review loads');
  assert.equal(noReview.won, null, 'result stays unknown until review reports it');

  assert.equal(nextRoundNumber(tabs, 2, 1), 6);
  assert.equal(nextRoundNumber(tabs, 1, -1), null);
});

test('legacy blueprint/tracks map links canonicalize to Native', () => {
  assert.equal(canonicalMapView('blueprint'), 'native');
  assert.equal(canonicalMapView('tracks'), 'native');
  assert.equal(canonicalMapView('aim'), 'aim');
  for (const hash of [
    '#review?match=m1&round=2&map=blueprint',
    '#review?match=m1&round=2&map=tracks',
    '#review?match=m1&round=2&map=native',
  ]) {
    assert.equal(parseReviewLink(hash).mapView, 'native', hash);
  }
  const rebuilt = reviewHref({ matchId: 'm1', round: 2, mapView: 'tracks' });
  assert.equal(new URLSearchParams(rebuilt.slice(8)).has('map'), false, 'new links never emit a removed map view');
});

test('floor, coach and player round-trip through the review link', () => {
  const href = reviewHref({
    matchId: 'm1', round: 3, player: 'Alice', file: 'R03.rec', revision,
    floor: '2F', coach: 'heatmap',
  });
  const link = parseReviewLink(href);
  assert.equal(link.player, 'Alice');
  assert.equal(link.floor, '2F');
  assert.equal(link.coach, 'heatmap');
  assert.equal(parseReviewLink(reviewHref({ matchId: 'm1', round: 3 })).coach, null, 'a plain link names no Coaching tab');
  assert.equal(parseReviewLink(reviewHref({ matchId: 'm1', round: 3, coach: 'findings' })).coach, 'findings',
    'naming Findings explicitly is how a link opens the Coaching section');
  assert.equal(parseReviewLink('#review?match=m1&coach=bogus').coach, null);
  assert.equal(parseReviewLink('#review?match=m1&floor=%3Cscript%3E').floor, null);
  const follow = reviewHref({ matchId: 'm1', floor: 'follow' });
  assert.equal(new URLSearchParams(follow.slice(8)).has('floor'), false);
});

test('floor control names bands, maps a site chip and cycles in order', () => {
  const choices = floorChoices(['B', '1F', '2F', 'Roof', 'Outside bands']);
  assert.deepEqual(choices.map(choice => choice.label), ['Follow', 'B', '1F', '2F', 'Roof']);
  assert.equal(choices[0].value, FOLLOW_FLOOR);
  assert.deepEqual(floorChoices(['1F'], true).map(choice => choice.label), ['Follow', '1F', 'All']);

  assert.equal(siteFloor('2F', ['B', '1F', '2F', 'Roof']), '2F');
  assert.equal(siteFloor('Basement', ['B', '1F', '2F']), 'B');
  assert.equal(siteFloor('roof', ['B', '1F', '2F', 'Roof']), 'Roof');
  assert.equal(siteFloor('unknown', ['B', '1F']), null);
  assert.equal(siteFloor('B Wine Cellar, B Snowmobile Garage', ['2F', '1F', 'B']), 'B');
  assert.equal(siteFloor('2F Master Bedroom, 1F Kitchen', ['B', '1F', '2F']), null);
  assert.equal(siteFloor('B Wine Cellar', ['1F', '2F', 'Roof']), null);
  assert.equal(siteFloor('Bar, Kitchen', ['B', '1F']), null);
  // Kanal's own floor names (2026-12-17): the decoded site says which band holds the defenders.
  const kanal = ['B', 'B1', '1F', '2F', 'Roof'];
  assert.equal(siteFloor('B1 Kayaks, B1 Supply Room', kanal), 'B1');
  assert.equal(siteFloor('1F Security Room, 1F Map Room', kanal), '1F');
  assert.equal(siteFloor('2F Server Room, 2F Radar Room', kanal), '2F');
  assert.deepEqual(siteFloorChip('2F', ['1F', '2F']), { site: '2F', floor: '2F' });
  assert.deepEqual(siteFloorChip('2F', ['1F']), { site: '2F', floor: null });

  const bands = ['B', '1F', '2F', 'Roof'];
  let current = null;
  const order = [];
  for (let i = 0; i < bands.length + 1; i += 1) {
    order.push(current);
    current = nextFloor(current, floorChoices(bands));
  }
  assert.deepEqual(order, [null, 'B', '1F', '2F', 'Roof']);

  const round = {
    number: 1, players: [], events: [],
    tracks: { Alice: [[0, 0, 0, 3, null], [1, 0, 0, 8, null]] },
  };
  const floors = [
    { name: '1F', zMin: -1, zMax: 4 },
    { name: '2F', zMin: 4, zMax: 9 },
  ];
  assert.equal(playerFloorAt(round, 'Alice', 0.5, floors), '2F');
  assert.equal(playerFloorAt(round, 'Alice', 50, floors), null, 'no held floor outside the sample tolerance');
  assert.equal(playerFloorAt(round, 'Nobody', 0.5, floors), null);
});

test('the inferred plant window is derived and unknown stays unknown', () => {
  assert.equal(PLANT_SECONDS, 7);
  assert.equal(PLANT_SECONDS_ALIAS, 7);
  assert.deepEqual(plantWindow(40), { start: 33, end: 40 });
  assert.deepEqual(plantWindow(3), { start: 0, end: 3 }, 'the band never starts before zero');
  assert.equal(plantWindow(null), null);
  assert.equal(plantWindow(Number.NaN), null);
  assert.equal(plantWindow(0), null);
});

test('the carrier gate rejects a defender plant start and accepts an attack start', () => {
  const sides = { Alice: 'Attack', Bob: 'Defense' };
  const sideOf = name => sides[name] ?? null;
  const none = reportedCarrier([{ kind: 'kill' }], sideOf);
  assert.equal(none.name, null);
  assert.equal(none.reason, 'not-decoded');

  const defender = reportedCarrier([{ kind: 'DefuserPlantComplete', actor: 'Bob' }], sideOf);
  assert.equal(defender.name, null, 'the reported defender planter is never the carrier');
  assert.equal(defender.reason, 'not-decoded', 'a completion event is not a plant-start event');

  const defenderStart = reportedCarrier([{ kind: 'DefuserPlantStart', actor: 'Bob' }], sideOf);
  assert.equal(defenderStart.name, null);
  assert.equal(defenderStart.reason, 'defender-start');

  const attackStart = reportedCarrier([{ kind: 'DefuserPlantStart', actor: 'Alice' }], sideOf);
  assert.deepEqual(attackStart, { name: 'Alice', reason: 'reported-start' });
});

test('the Live Review toolbar builds links and explains every disabled target', () => {
  const input = {
    matchId: 'm1', round: 5, player: 'Alice', file: 'R05.rec', revision, current: true, aimIndexed: false,
  };
  const targets = liveToolbarLinks(input, reviewHref);
  const byKey = Object.fromEntries(targets.map(target => [target.key, target]));

  assert.equal(byKey.replay.disabled, false);
  assert.equal(parseReviewLink(byKey.replay.href).file, 'R05.rec');
  assert.equal(parseReviewLink(byKey.recap.href).workspace, 'recap');
  assert.equal(parseReviewLink(byKey.coaching.href).workspace, null, 'Coaching opens Replay, which now holds its panels');
  assert.equal(parseReviewLink(byKey.coaching.href).coach, 'findings', 'Coaching names the Coaching section so it differs from the plain Replay link');
  assert.notEqual(byKey.coaching.href, byKey.replay.href);
  assert.equal(new URLSearchParams(byKey.coaching.href.slice(8)).get('workspace'), null);
  assert.equal(new URLSearchParams(byKey.heatmap.href.slice(8)).get('workspace'), null);
  assert.equal(parseReviewLink(byKey.heatmap.href).coach, 'heatmap');
  assert.equal(parseReviewLink(byKey.heatmap.href).floor, null);
  assert.equal(byKey.aim.disabled, true);
  assert.match(byKey.aim.reason, /Aim is not indexed/);
  assert.equal(byKey.deaths.disabled, false);
  assert.equal(byKey.deaths.scrollTo, '#live-deaths');

  const stale = Object.fromEntries(liveToolbarLinks({ ...input, current: false }, reviewHref).map(t => [t.key, t]));
  assert.equal(stale.replay.disabled, true);
  assert.match(stale.replay.reason, /changed or was removed/);

  const noPlayer = Object.fromEntries(liveToolbarLinks({ ...input, player: null, aimIndexed: true }, reviewHref).map(t => [t.key, t]));
  assert.equal(noPlayer.aim.disabled, true, '3D & Aim needs a review player');
  assert.match(noPlayer.coaching.reason, /Choose a review player/);
  assert.equal(noPlayer.heatmap.disabled, true);
});

test('rail collapse state persists through a storage object', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(railCollapsedFrom(storage), false);
  saveRailCollapsed(storage, true);
  assert.equal(railCollapsedFrom(storage), true);
  assert.equal(toggleRailCollapsed(true), false);
  saveRailCollapsed(storage, false);
  assert.equal(railCollapsedFrom(storage), false);

  const broken = { getItem: () => { throw new Error('private mode'); }, setItem: () => { throw new Error('private mode'); } };
  assert.equal(railCollapsedFrom(broken), false);
  assert.doesNotThrow(() => saveRailCollapsed(broken, true));
  assert.equal(railCollapsedFrom({ getItem: () => null }, true), true, 'a narrow viewport starts with the rail closed');
  assert.equal(railCollapsedFrom(storage, true), false, 'a saved preference wins over the narrow fallback');
});

test('a focus trap yields to another open modal outside its root', () => {
  assert.equal(ownsModalKey({ targetInsideRoot: false, targetOnBody: false, otherModalOpen: true }), false);
  assert.equal(ownsModalKey({ targetInsideRoot: true, targetOnBody: false, otherModalOpen: true }), true);
  assert.equal(ownsModalKey({ targetInsideRoot: false, targetOnBody: true, otherModalOpen: true }), true);
  assert.equal(ownsModalKey({ targetInsideRoot: false, targetOnBody: false, otherModalOpen: false }), true);
});

const readSource = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Replay puts a primary Share 2D reel toolbar above the map and keeps cancel and handoff', () => {
  const tsx = readSource('../src/components/EnemyReel.tsx');
  const app = readSource('../src/App.tsx');
  assert.match(tsx, /btn btn--primary enemy-reel__share/);
  assert.match(tsx, /<ShareIcon \/>\s*Share 2D reel/);
  assert.match(tsx, /disabled=\{!plan\.ok \|\| handoff\.busy\}/);
  assert.match(tsx, /Cancel recording/);
  assert.match(tsx, /handoff\.panel/);
  assert.match(tsx, /Enemy \$\{plan\.followed\.name\}/);
  assert.match(tsx, /about \$\{Math\.round\(plan\.videoSeconds\)\} s|~\$\{Math\.round\(plan\.videoSeconds\)\} s/);
  const replay = app.slice(app.indexOf("reviewMode === 'Replay' && ("), app.indexOf("reviewMode === '3D & Aim' && ("));
  assert.ok(replay.indexOf('<EnemyReel') >= 0 && replay.indexOf('<EnemyReel') < replay.indexOf('id="replay-native-map"'),
    'Share 2D reel sits above the replay map');
});

test('Replay keeps one left roster and removes the repeated map and round lists', () => {
  const rail = readSource('../src/components/ReviewRail.tsx');
  const native = readSource('../src/components/NativeReplay.tsx');
  const lab = readSource('../src/components/RoundLab.tsx');
  const app = readSource('../src/App.tsx');
  assert.match(rail, /Map details for \$\{entry\.name\}/);
  assert.match(rail, /aria-pressed=\{focused\}/);
  assert.match(rail, /review-roster__map/);
  assert.match(rail, /entry\.kills/);
  assert.match(rail, /review-roster__floors/);
  assert.match(rail, /review-roster__jump/);
  assert.doesNotMatch(native, /native-players/);
  assert.doesNotMatch(native, /native-player/);
  assert.doesNotMatch(lab, /Round roster/);
  assert.doesNotMatch(lab, /round-lab__teams/);
  assert.match(app, /live=\{nativeVisible \? rosterLiveRows : null\}/);
  assert.match(app, /focusPlayer=\{nativeVisible \? nativeFocus \?\? player : null\}/);
  assert.match(app, /onFocus=\{handleFocusOnMap\}/);
});

test('live roster rows keep map-only floor, unknown state and nearest teammate details', () => {
  const floors = [{ name: '1F', zMin: -1, zMax: 4 }, { name: '2F', zMin: 4, zMax: 9 }];
  const round = {
    number: 1, players: [
      { name: 'Alice', team: 0, side: 'Attack', operator: 'Ash' },
      { name: 'Bob', team: 0, side: 'Attack', operator: 'Thermite' },
      { name: 'Eve', team: 1, side: 'Defense', operator: 'Mute' },
    ],
    tracks: {
      Alice: [[0, 0, 0, 6, 90], [2, 2, 0, 6, 90]],
      Bob: [[0, 3, 4, 6, 0]],
      Eve: [[0, 10, 10, 1, null]],
    },
    events: [{ type: 'kill', t: 1.5, killer: 'Eve', victim: 'Bob' }],
    validation: {},
  };
  const rows = buildNativeRosterRows({ round, time: 0, floors, effectiveFloor: '2F' });
  const alice = rows.find(row => row.name === 'Alice');
  const bob = rows.find(row => row.name === 'Bob');
  const eve = rows.find(row => row.name === 'Eve');
  assert.equal(alice.floor, '2F');
  assert.equal(alice.offFloor, false);
  assert.equal(alice.rendered, true);
  assert.equal(alice.mate.name, 'Bob');
  assert.equal(alice.mate.sameFloor, true);
  assert.equal(alice.stateLabel, 'Live');
  assert.match(alice.label, /yaw at pose/);
  assert.equal(eve.floor, '1F');
  assert.equal(eve.offFloor, true);
  assert.equal(eve.headingKnown, false);
  assert.match(eve.label, /yaw unavailable/);
  assert.match(eve.label, /HP unavailable/);
  assert.match(eve.label, /Stance unknown/);
  assert.equal(bob.alive, true);
  assert.equal(rows.length, 3);
});
