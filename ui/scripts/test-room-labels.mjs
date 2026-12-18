import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BOMB_SPOTS, ROOM_LABELS } from '../src/lib/roomLabelData.ts';
import { labelWidth, roomLabels, siteBombs } from '../src/lib/roomLabels.ts';
import { fallbackFloor } from '../src/lib/nativeTracks.ts';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';
import { drawsVector, planSvg, vectorPlan } from '../src/lib/vectorPlan.ts';
import { defaultCameras } from '../src/lib/defaultCameras.ts';

const load = slug => JSON.parse(readFileSync(new URL(`../../research/map3d/${slug}.json`, import.meta.url), 'utf8'));
const UNLABELLED = ['closequarter', 'hereford'];

test('Consulate camera references are floor-specific and never assigned to another map', () => {
  const map = load('consulate');
  assert.deepEqual(map.floors.map(floor => defaultCameras(map, floor).length), [2, 6, 3, 0]);
  const upstairs = defaultCameras(map, map.floors.find(floor => floor.name === '2F'));
  assert.ok(upstairs.some(([x, y]) => Math.hypot(x + 10.7, y - 12.2) < .2));
  const villa = load('villa');
  assert.ok(villa.floors.every(floor => defaultCameras(villa, floor).length === 0));
});

test('every map but the two the source lacks has room names on real floors, inside the sheet', () => {
  for (const { slug } of BLUEPRINT_MAPS) {
    const map = load(slug);
    const named = map.floors.filter(floor => roomLabels(map, floor).length);
    assert.equal(named.length >= 2, !UNLABELLED.includes(slug), slug);
  }
  for (const [key, rows] of Object.entries(ROOM_LABELS)) {
    const [slug, sheet] = key.split(':');
    assert.ok(load(slug).floors.some(f => f.sheet === Number(sheet)), key);
    for (const [name, u, v, size] of rows) assert.ok(name && u > 0 && u < 1600 && v > 0 && v < 900 && size > 0, `${key} ${name}`);
  }
});

test('names sit on their printed room and survive a mirrored registration upright', () => {
  const map = load('nighthaven');
  const floor = map.floors.find(f => f.name === '1F');
  const kitchen = roomLabels(map, floor).find(l => l.text === 'KITCHEN');
  // The sheet prints the Kitchen objective at (1091, 406).
  assert.ok(Math.hypot(kitchen.px[0] - 1091, kitchen.px[1] - 406) < 25);
  const svg = planSvg(map, map.floors.indexOf(floor));
  const plan = svg.slice(svg.indexOf('<g transform="matrix'), svg.indexOf('</g>'));
  assert.doesNotMatch(plan, /<text/);
  assert.match(svg, />KITCHEN</);
  assert.match(svg, /RainbowReplays/);
});

test('a name that would print over a larger one moves clear', () => {
  let overlaps = 0, total = 0;
  for (const { slug } of BLUEPRINT_MAPS) {
    const map = load(slug);
    for (const floor of map.floors) {
      const labels = roomLabels(map, floor);
      labels.forEach((a, i) => labels.slice(i + 1).forEach(b => {
        if (Math.abs(a.px[1] - b.px[1]) < (a.pxSize + b.pxSize) / 2 - 1e-6
          && Math.abs(a.px[0] - b.px[0]) < (labelWidth(a.text, a.pxSize) + labelWidth(b.text, b.pxSize)) / 2 - 1e-6) overlaps++;
      }));
      total += labels.length;
    }
  }
  assert.ok(total > 750, `${total} labels`);
  assert.equal(overlaps, 0);
});

test('only the decoded site marks its bombs, whatever its order or spelling', () => {
  const lair = load('lair'), basement = lair.floors.find(f => f.name === 'B');
  assert.equal(siteBombs(lair, basement, 'B Lab Support, B Lab').length, 2);
  assert.equal(siteBombs(lair, basement, 'B Lab, B Lab Support').length, 2);
  assert.equal(siteBombs(lair, basement, null).length, 0);
  assert.equal(siteBombs(lair, basement, '1F Bunks, 1F Briefing').length, 0);
  const drawn = vectorPlan(lair, lair.floors.indexOf(basement), { site: 'B Lab Support, B Lab' }).shapes;
  assert.equal(drawn.filter(s => s.key.startsWith('objective-')).length, 2);
  // One bomb on each floor of Consulate's split site.
  const consulate = load('consulate');
  assert.deepEqual(consulate.floors.map(f => siteBombs(consulate, f, 'B Servers, 1F Tellers').length), [1, 1, 0, 0]);
  assert.ok(Object.keys(BOMB_SPOTS).length > 50);
});

test('the player\'s Coastline callouts replace the source names', () => {
  const map = load('coastline');
  const names = roomLabels(map, map.floors.find(f => f.name === '2F')).map(l => l.text);
  for (const name of ['LUGGAGE', 'AQUA', 'THEATER', 'GUITAR', 'VIP', 'PENTHOUSE']) assert.ok(names.includes(name), name);
  for (const name of ['CORRIDOR 2', 'TAKEAWAY BAR', 'PRIVATE LOUNGE', 'DECK ENTRANCE', 'BACKSTAGE LOUNGE', 'PRIVATE BEDROOM']) assert.ok(!names.includes(name), name);
});

// Every English site name decoded from the saved replays on 2026-12-14.
const DECODED_SITES = {
  bank: ['1F Staff Room, 1F Open Area', '2F Executive Lounge, 2F CEO Office', 'B Lockers, B CCTV Room'],
  border: ['1F Bathroom, 1F Tellers', '1F Ventilation Room, 1F Workshop', '2F Armory Lockers, 2F Archives'],
  calypso: ['2F Cigar Room, 2F Pool'],
  chalet: ['1F Bar, 1F Gaming Room', '1F Kitchen, 1F Dining Room', '2F Master Bedroom, 2F Office', 'B Wine Cellar, B Snowmobile Garage'],
  clubhouse: ['2F CCTV Room, 2F Cash Room', '2F Gym, 2F Bedroom', 'B Church, B Arsenal Room'],
  coastline: ['1F Blue Bar, 1F Sunrise Bar', '1F Kitchen, 1F Service Entrance', '2F Hookah Lounge, 2F Billiards Room', '2F Penthouse, 2F Theater'],
  consulate: ['2F Consul Office, 2F Meeting Room', 'B Cafeteria, B Garage'],
  fortress: ['1F Hammam, 1F Sitting Room', '1F Waiting Room, 1F Cafeteria', "2F Bathroom, 2F Commander's Office", '2F Dormitory, 2F Games Room'],
  house: ['1F TV Room, 1F Music Room'],
  kafe: ['1F Kitchen Service, 1F Kitchen Cooking', '2F Fireplace Hall, 2F Mining Room', '2F Reading Room, 2F Fireplace Hall', '3F Bar, 3F Cocktail Lounge'],
  kanal: ['1F Security Room, 1F Map Room', '2F Server Room, 2F Radar Room', 'B1 Kayaks, B1 Supply Room'],
  lair: ['1F Bunks, 1F Briefing', '1F Weapon Maintenance, 1F Armory', '2F Master Office, 2F R6 Room', 'B Lab Support, B Lab'],
  nighthaven: ['1F Kitchen, 1F Cafeteria', '1F Storage, 1F Control Room', '2F Command Center, 2F Servers', 'B Assembly, B Tank'],
  oregon: ['1F Kitchen, 1F Dining Hall', "2F Kids' Dorms, 2F Dorms Main Hall", 'B Laundry Room, B Supply Room'],
  outback: ['1F Green Bedroom, 1F Red Bedroom', '2F Laundry, 2F Piano Room', '2F Party Room, 2F Office'],
  villa: ['1F Kitchen, 1F Dining Room', '2F Aviator Room, 2F Games Room', '2F Trophy Room, 2F Statuary Room', 'B Art Storage, B Old Office'],
};

test('each decoded site marks two bombs, and each bomb room prints the name the game uses', () => {
  const letters = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const unmatched = [];
  for (const [slug, sites] of Object.entries(DECODED_SITES)) {
    const map = load(slug);
    for (const site of sites) {
      const floors = map.floors.map(floor => ({ bombs: siteBombs(map, floor, site), labels: roomLabels(map, floor) })).filter(f => f.bombs.length);
      assert.equal(floors.flatMap(f => f.bombs).length, 2, `${slug} ${site}`);
      for (const part of site.split(', ')) {
        const name = letters(part.replace(/^\S+ /, ''));
        const beside = floors.some(({ bombs, labels }) => labels.some(l => (letters(l.text) === name)
          && bombs.some(b => Math.hypot(b[0] - l.at[0], b[1] - l.at[1]) / (l.size / l.pxSize) < 120)));
        if (!beside) unmatched.push(`${slug} ${part}`);
      }
    }
  }
  assert.deepEqual(unmatched, []);
});

test('no placeholder or misspelled source name is printed', () => {
  const printed = Object.values(ROOM_LABELS).flat().map(([name]) => name);
  for (const name of printed) assert.doesNotMatch(name, /cdoor|faimly|amimus|operationnal|conector|topp$|not sure|new room|hallway add|[a-z](stairs|hallway)\d*$/, name);
});

test('a roof shows its picture, and an unknown player floor never opens on it', () => {
  const map = load('coastline'), roof = map.floors.find(f => f.name === 'Roof'), upper = map.floors.find(f => f.name === '2F');
  assert.equal(drawsVector('vector', roof, false), false);
  assert.equal(drawsVector('vector', roof, true), true);
  assert.equal(drawsVector('vector', upper, false), true);
  assert.equal(drawsVector('sheet', upper, false), false);
  const choices = ['Roof', '2F', '1F', 'Outside'];
  assert.equal(fallbackFloor(choices, '1F Kitchen, 1F Service Entrance'), '1F');
  assert.equal(fallbackFloor(choices, null), '2F');
  assert.equal(fallbackFloor(['Roof'], null), 'Roof');
  assert.equal(fallbackFloor([], null), null);
});
