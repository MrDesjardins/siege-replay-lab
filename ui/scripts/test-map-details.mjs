import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import './test-rotation-coverage.mjs';
import { furnitureParts, openingFrames, outlineCenter, propSurface, railParts } from '../src/aim/theater/details/build.ts';
import { suppressFloor } from '../src/aim/theater/details/filter.ts';
import { detailContent, detailSheet } from '../src/aim/theater/details/registry.ts';
import { interiorReference } from '../src/aim/theater/interiorReference.ts';
import { blueprintStairs, clearStairTreads, coastlineBalcony, stairBlocks, stairOpenings } from '../src/aim/theater/mapSurfaces.ts';

import { Raycaster, Mesh, MeshBasicMaterial, DoubleSide, Vector3, Vector2, Shape, ShapeUtils, ExtrudeGeometry } from 'three';
import { sheetHatches } from '../src/aim/theater/sheetHatches.ts';
import { slabGeometry } from '../src/aim/theater/slabGeometry.ts';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';
import { buildRecapRound } from '../src/roundRecap/model.ts';
import { actionOpeningLabel, automaticOpenings, bindWallChanges, hatchEstimates, crossingEstimates, openingEvidenceLabel, openingExtent, openingHeight, passageCount, restoreMarks, splitPanels, visibleChanges, wallDistance } from '../src/roundRecap/destruction.ts';

const savedMap = name => JSON.parse(readFileSync(new URL(`../../research/map3d/${name}.json`, import.meta.url), 'utf8'));

test('movement-only opening evidence labels clearance and leaves cause and opening time unknown', () => {
  const crossing = { kind: 'rotate', source: 'crossings', time: 120.41 };
  const label = 'Passage observed · Clearance ≈ 120.41 s · Opening time unknown · Cause unknown';
  assert.equal(openingEvidenceLabel(crossing), label);
  assert.equal(openingEvidenceLabel({ ...crossing, kind: 'breach' }), label);
  assert.equal(openingEvidenceLabel({ ...crossing, prep: { time: 20 } }), null);
  assert.equal(openingEvidenceLabel({ ...crossing, source: 'marked' }), null);
  const action = { ...crossing, source: 'action', action: { label: 'Frag?', crossings: [128, 131] } };
  assert.equal(openingEvidenceLabel(action), actionOpeningLabel(action));
});

test('trim follows angled openings, leaving a clear doorway and a raised window sill', () => {
  const span = {a: [2, 3], b: [5, 7], thickness: .38};
  const window = openingFrames([span], [], 2.35);
  const door = openingFrames([], [span], 2.35);
  assert.equal(window.length, 5);
  assert.equal(door.length, 3);
  for (const part of [...window, ...door]) {
    assert.equal(part.angle, Math.atan2(4, 3));
    assert.ok(part.size.every(n => Number.isFinite(n) && n > 0));
    const [x, y, z] = part.center;
    const along = (x - 2) * .6 + (y - 3) * .8;
    assert.ok(Math.abs((x - 2) * .8 - (y - 3) * .6) < 1e-6);
    if (along > 0 && along < 5) {
      const bottom = z - part.size[2] / 2;
      assert.ok(bottom >= 1.999 || (window.includes(part) && z + part.size[2] / 2 <= .86));
    }
  }
  assert.ok(window.some(part => part.center[2] < .85 && part.size[1] > span.thickness));
  assert.deepEqual(openingFrames([span], [], .75), []);
});

test('only the eight reviewed keys lose their spurious wall and hatch samples', () => {
  for (const [slug, counts] of [['hereford',[7,7,7,7,7]], ['fortress',[0,0,0]], ['nighthaven',[0,0,0,0]], ['closequarter',[0,0]]]) {
    // Nighthaven's roof key is already gone from the published data: the passages tidy drops roof terrain and the key.
    for (const floor of savedMap(slug).floors) {
      // Scenery outlines are tested with the sheet review; this is the legend keys alone.
      const masks = detailContent(slug, floor)?.suppress.filter(item => !item.id.includes('-scenery-')).map(item => item.outline) ?? [];
      const kept = suppressFloor(floor, masks);
      const count = counts[floor.sheet - 1];
      assert.equal(floor.walls.length - kept.walls.length, count, slug + floor.name);
      assert.equal(floor.hatches.length - kept.hatches.length, count || (slug === 'fortress' && floor.sheet === 2) ? 1 : 0);
      assert.deepEqual(kept.windows, floor.windows);
      if (slug === 'hereford' && floor.name === 'Roof') assert.equal(kept.walls.length, 0);
      if (slug === 'hereford' && floor.name === '3F') assert.ok(kept.walls.length > 0);
    }
  }
});

test('Coastline deck rails build an open cap-and-post run, not a solid barrier', () => {
  const coastline = savedMap('coastline');
  const floor = coastline.floors.find(level => level.name === '2F');
  const balcony = coastlineBalcony(coastline, floor);
  assert.ok(balcony);
  const parts = railParts(balcony.rails.map(({ a, b }) => ({ a, b })), floor.zBase, 0.85);
  const caps = parts.filter(part => part.kind === 'cap');
  const posts = parts.filter(part => part.kind === 'post');
  assert.equal(caps.length, balcony.rails.length);
  assert.ok(posts.length >= balcony.rails.length, `${posts.length} posts for ${balcony.rails.length} spans`);
  assert.ok(caps.every(part => Math.abs(part.z1 - (floor.zBase + 0.85)) < 1e-9));
  assert.ok(posts.every(part => Math.abs(part.z0 - floor.zBase) < 1e-9));
  assert.ok(parts.every(part => part.z0 >= floor.zBase - 1e-9 && part.z1 <= floor.zBase + 0.85 + 1e-9));
});

test('Calypso fixtures use the furniture kit and still feed interior coverage', () => {
  const calypso = savedMap('calypso');
  const floor = calypso.floors.find(level => level.name === '2F');
  const content = detailContent('calypso', floor);
  assert.ok(content);
  const table = content.furniture.find(item => item.profile === 'table');
  assert.ok(table, 'billiards-like table keeps its table profile');
  const parts = furnitureParts(table.profile, table.outline, table.heightM);
  assert.equal(parts.filter(part => part.kind === 'top').length, 1);
  assert.equal(parts.filter(part => part.kind === 'leg').length, 4, 'table stands on four legs');
  assert.ok(parts.every(part => part.z0 >= -1e-9 && part.z1 <= table.heightM + 1e-9));
  const reference = interiorReference('calypso', floor).find(ref => ref.profile === 'table');
  assert.equal(reference.origin, 'furniture');
  assert.equal(reference.heightM, table.heightM);
  assert.match(reference.source, /calypso-3\.jpg/);
});

test('Lair and Calypso traces move to the registry without losing ids or heights', () => {
  const lair = savedMap('lair');
  const basement = lair.floors.find(level => level.name === 'B');
  const refs = interiorReference('lair', basement);
  assert.deepEqual(refs.map(ref => ref.id).sort(),
    ['basement-mark-east', 'basement-mark-middle', 'basement-mark-west', 'long-blue-fixture', 'small-blue-fixture', 'dark-north-bank'].sort());
  assert.equal(refs.find(ref => ref.id === 'basement-mark-east').heightM, 0);
  assert.ok(refs.find(ref => ref.id === 'long-blue-fixture').heightM > 0);
  const calypso = savedMap('calypso');
  const one = calypso.floors.find(level => level.name === '1F');
  assert.equal(interiorReference('calypso', one).length, 7);
});

test('the detail registry rejects a mismatched floor, image, or missing corners', () => {
  const hereford = savedMap('hereford');
  const roof = hereford.floors.find(floor => floor.name === 'Roof');
  assert.equal(detailSheet('hereford', roof)?.floor, 'Roof');
  assert.equal(detailSheet('hereford', { ...roof, name: '3F' }), null);
  assert.equal(detailSheet('hereford', { ...roof, image: '/blueprints/hereford-4.jpg' }), null);
  assert.equal(detailContent('hereford', { ...roof, imageCorners: null }), null);
  assert.equal(detailContent('coastline', roof), null);
});
test('reviewed props replace only the eight small Chalet dining spans and keep long walls', () => {
  const map = savedMap('chalet');
  const floor = map.floors.find(f => f.sheet === 2);
  const { suppress, furniture } = detailContent(map.map, floor);
  assert.equal(furniture.filter(f => f.profile === 'seat').length, 6);
  assert.equal(furniture.filter(f => f.profile === 'table').length, 1);
  const masked = suppressFloor(floor, suppress.map(f => f.outline));
  assert.deepEqual(floor.walls.flatMap((w, i) => masked.walls.includes(w) ? [] : [i]), [18,19,48,49,50,91,92,93]);
  const long = { a: [-1,1], b: [3,1] };
  assert.deepEqual(suppressFloor({ walls: [long], hatches: [] }, [[[0,0],[2,0],[2,2],[0,2]]]).walls, [long]);
  for (const [slug, count] of [['bank',12], ['chalet',17], ['oregon',8], ['kafe',13], ['coastline',9]]) {
    const fixtures = savedMap(slug).floors.flatMap(f => detailContent(slug, f)?.furniture ?? []);
    assert.equal(fixtures.length, count);
    for (const item of fixtures) {
      assert.ok(item.outline.flat().every(Number.isFinite));
      assert.ok(furnitureParts(item.profile, item.outline, item.heightM).length >= 2);
    }
  }
});

test('short climbs and split height clusters retain support without cutting a stairwell', () => {
  const map = { registration: { status: 'fitted' }, floors: [{ zBase: 0 }, { zBase: 4 }],
    stairs: { cell: .25, flights: [[16, 17, 18, 19], [1, 2, 3, 4, 5, 6, 7, 14, 15, 16, 17, 18, 19, 20],
      Array.from({ length: 20 }, (_, i) => i + 1)].map((levels, x) => ({
        from: 0, to: 1, cells: levels.map(i => [x, i * .25, i * .2]),
      })) } };
  const stairs = blueprintStairs(map);
  assert.deepEqual(stairs.map(s => s.drawFlight), [false, false, true]);
  assert.deepEqual(stairs.map(s => s.treads.size), [4, 14, 20]);
  assert.deepEqual(stairOpenings(stairs, 1), [stairs[2].opening]);
  assert.ok(stairs[2].opening);
});

test('joined stairs cover exactly the same cells at the same elevations on every saved flight', t => {
  let cells = 0, total = 0, flights = 0;
  let drawn = 0;
  for (const file of readdirSync(new URL('../../research/map3d/stairs/', import.meta.url)).filter(f => f.endsWith('.json'))) {
    const slug = file.slice(0,-5);
    const map = { ...savedMap(slug), stairs: savedMap('stairs/' + slug) };
    const stairs = blueprintStairs(map);
    assert.ok(stairs.some(s => s.drawFlight), slug);
    for (const stair of stairs) {
      if (stair.drawFlight) drawn++;
      else assert.equal(stair.opening, null, slug);
      const { columns, cell } = stair;
      const blocks = stairBlocks(stair);
      assert.ok(blocks.every(b => b.top > b.bottom && b.top - b.bottom <= stair.rise + 1e-6), slug);
      const key = (x, y, z) => [Math.round(x * 1e5), Math.round(y * 1e5), z].join('/');
      const expanded = [];
      for (const {x, y, width, depth, top} of blocks) {
        for (let i = 0; i < Math.round(width / cell); i++)
          for (let j = 0; j < Math.round(depth / cell); j++)
            expanded.push(key(x - width / 2 + (i + .5) * cell, y - depth / 2 + (j + .5) * cell, top));
      }
      assert.deepEqual(expanded.sort(), columns.map(c => key(c.x, c.y, c.top)).sort(), slug);
      cells += columns.length;
      total += blocks.length;
      flights++;
    }
  }
  t.diagnostic(`${drawn} drawn of ${flights} clusters, ${cells} cells, ${total} blocks`);
  assert.ok(flights > 0 && total < cells);
});

test('Nighthaven Lab stair is drawn where the saved climbs are, on the printed L', () => {
  const map = savedMap('nighthaven');
  map.stairs = savedMap('stairs/nighthaven');
  const [tl, tr, , bl] = map.floors[1].imageCorners;
  const lab = blueprintStairs(map).filter(stair => stair.from === 1 && stair.to === 2).map(stair => {
    const xs = stair.columns.map(c => c.x), ys = stair.columns.map(c => c.y);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
    return [1600 * (x - tl[0]) / (tr[0] - tl[0]), 900 * (y - tl[1]) / (bl[1] - tl[1])];
  }).find(([u, v]) => u > 740 && u < 800 && v > 540 && v < 600);
  // The L printed west of the hatch on the 1F sheet spans about u 755-790, v 545-595.
  assert.ok(lab, 'a 1F->2F flight over the printed Lab stair');
});

const soft = { kind: 'breakable', a: [0,0], b: [4,0], thickness: .16 };
const scene = { registration: { status: 'fitted' }, floors: [{ name: '1F', walls: [soft], zBase: 0, height: 2.5, zBand: [-1,1] }] };
const player = (name, start, x = 2, z = 0, dt = .2) => ({
  name, track: [[start,x,-.7,z], [start+dt,x,0,z], [start+dt*2,x,.7,z]]
});
const a = player('a', 0), b = player('b', 1, 2.2);
const round = { players: [b,a], duration: 2, deaths: new Map() };

test('rotations wait for a second distinct track to finish crossing the same soft wall', () => {
  const hits = crossingEstimates(scene, round);
  assert.deepEqual(hits, [{ wall: soft, floor: '1F', time: 1.4, along: 2.1, kind: 'rotate', source: 'crossings' }]);
  for (const time of [null, 0, 1.2, 1.399]) assert.deepEqual(visibleChanges(hits, time), []);
  assert.equal(visibleChanges(hits, 1.4).length, 1);
  assert.deepEqual(visibleChanges(hits, .1), []);
  for (const second of [player('a',1), player('b',1,3), player('b',1,2,1.5), player('b',1,2,0,.4),
        player('b',1,2,0,.01), player('b',1,2,NaN), { ...b, track: b.track.slice(0,2) }])
    assert.deepEqual(crossingEstimates(scene, { ...round, players: [a,second] }), []);
  assert.deepEqual(crossingEstimates(scene, { ...round, players: [player('a',0,.5),player('b',1,.5)] }), []);
  assert.deepEqual(crossingEstimates(scene, { ...round, duration: 1.3 }), []);
  assert.deepEqual(crossingEstimates(scene, { ...round, deaths: new Map([['b',1.3]]) }), []);
  assert.deepEqual(crossingEstimates({ ...scene, registration: { status: 'approximate' } }, round), []);
  assert.deepEqual(crossingEstimates({ ...scene, floors: [{...scene.floors[0], walls:[{...soft, kind:'solid'}]}] }, round), []);
});

test('a crossing run of exactly 1.2 s still counts despite float rounding', () => {
  // 115.62 - 114.42 is 1.2000000000000028 in floating point.
  const slow = { name: 'slow', track: [114.42, 114.62, 114.82, 115.02, 115.22, 115.42, 115.62]
    .map((t, i) => [t, 2, -.5 + i * .15, 0]) };
  const hits = crossingEstimates(scene, { players: [slow, b], duration: 120, deaths: new Map() });
  assert.deepEqual(hits, [{ wall: soft, floor: '1F', time: 115.62, along: 2.1, kind: 'rotate', source: 'crossings' }]);
});

test('manual marks require an exact current soft span, valid shape and round time', () => {
  const mark = { ...crossingEstimates(scene, round)[0], source: 'marked' };
  const raw = JSON.parse(JSON.stringify([mark]))[0];
  const restored = restoreMarks(scene, 2, [raw, null, {...raw, time: 3}, {...raw, along:-1}, {...raw, kind:'bad'},
    {...raw, source:'crossings'}, {...raw, floor:'B'}, {...raw, wall:{...raw.wall,b:[4.1,0]}}]);
  assert.deepEqual(restored, [mark]);
  assert.equal(restored[0].wall, soft);
});

test('marked wall spans migrate legacy Kanal floors, keep the exact span check and run twice safely', () => {
  const span = (y) => ({ a: [0, y], b: [2, y], thickness: .3, kind: 'breakable' });
  const floor = (name, y) => ({ name, walls: [span(y)], windows: [], hatches: [], zBase: 0, height: 3, zBand: [0, 3],
    footprint: [] });
  const map = { map: 'kanal', registration: { status: 'fitted' },
    floors: [floor('B1', 0), floor('1F', 1), floor('2F', 2)] };
  const mark = (floorName, y) => ({ wall: span(y), floor: floorName, time: 1, along: .5,
    kind: 'rotate', source: 'marked' });
  const legacy = [mark('1F', 0), mark('2F', 1), mark('3F', 2)];
  const migrated = restoreMarks(map, 2, legacy);
  assert.deepEqual(migrated.map(item => item.floor), ['B1', '1F', '2F']);
  assert.ok(migrated.every(item => item.floorSchema === 2));
  assert.deepEqual(restoreMarks(map, 2, legacy), migrated, 'same legacy records migrate the same way');
  assert.deepEqual(restoreMarks(map, 2, JSON.parse(JSON.stringify(migrated))), migrated, 'migrated records are stable');
  const current = [mark('B1', 0), { ...mark('1F', 1), floorSchema: 2 }];
  assert.deepEqual(restoreMarks(map, 2, current).map(item => item.floor), ['B1', '1F']);
  const wrongSpan = [{ ...legacy[0], wall: span(1) }];
  assert.deepEqual(restoreMarks(map, 2, wrongSpan), [], 'an exact current soft span is still required');
});

test('diagonal wall cutouts preserve ends, overlap without filling gaps and rewind exactly', () => {
  const wall = { ...soft, b: [3,4] };
  const rotate = { wall, along: wallDistance(wall, [1.5,2]), kind:'rotate', time:1 };
  const breach = { ...rotate, along: 2.7, kind:'breach', time:2 };
  const changes = [rotate, breach, { ...rotate, kind:'destroy', time:3 }];
  const at = t => splitPanels(wall, 2.1, visibleChanges(changes,t));
  assert.equal(at(1).length, 7);
  assert.equal(at(1)[3].bottom, 1.45);
  assert.equal(Math.max(...at(2).map(p => p.bottom)), 2.05);
  assert.deepEqual(at(3), []);
  assert.deepEqual(at(0), [{wall, bottom:0, top:2.1}]);
  assert.equal(splitPanels({...wall,kind:'solid'}, 2.1, changes).length, 1);
  assert.equal(openingExtent({...rotate,along:0}).width,.6);
  assert.equal(openingExtent(changes[2]).width,5);
  const parts = at(2);
  assert.deepEqual(parts[0].wall.a, wall.a);
  assert.deepEqual(parts.at(-1).wall.b, wall.b);
  for (let i=1; i<parts.length; i++) assert.deepEqual(parts[i-1].wall.b, parts[i].wall.a);
});

function checkTop(part, center, key) {
  const points = part.outline.map(([x,y]) => new Vector2(x - center[0], y - center[1]));
  const depth = part.z1 - part.z0;
  const geometry = new ExtrudeGeometry(new Shape(points), { depth, bevelEnabled: false });
  const positions = geometry.getAttribute('position');
  let area = 0;
  for (let i = 0; i < positions.count; i += 3) {
    const [a,b,c] = [i,i+1,i+2].map(j => new Vector3().fromBufferAttribute(positions, j));
    if ([a,b,c].every(p => Math.abs(p.z - depth) < 1e-6))
      area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  geometry.dispose();
  assert.ok(area > 0 && Math.abs(area - Math.abs(ShapeUtils.area(points))) < 1e-5, key);
}

test('every published floor has a sourced detail, with unresolved marks left flat', () => {
  let raised = 0, flat = 0, sheets = 0;
  const flatOnly = [];
  for (const entry of BLUEPRINT_MAPS) {
    const map = savedMap(entry.slug);
    const seen = new Set();
    for (const floor of map.floors) {
      const content = detailContent(map.map, floor);
      assert.ok(content && content.references.length + content.furniture.length, entry.slug + floor.name);
      sheets++;
      if (!content.furniture.length) flatOnly.push(entry.slug + '/' + floor.name);
      assert.ok(content.references.every(r => r.heightM === 0 && r.cue && r.outline.flat().every(Number.isFinite)));
      assert.ok(entry.sheets.some(sh => sh.sheet === floor.sheet));
      flat += content.references.length;
      for (const item of content.furniture) {
        const key = floor.sheet + '/' + item.id;
        assert.ok(!seen.has(key), key);
        seen.add(key);
        assert.ok(item.cue && item.heightM > 0 && item.heightM < floor.height, key);
        const parts = furnitureParts(item.profile, item.outline, item.heightM, item.fanGrid);
        for (const p of parts) if (p.outline) checkTop(p, outlineCenter(item.outline), key);
        if (item.fanGrid) {
          const [cols, rows] = item.fanGrid;
          const fans = parts.filter(p => p.kind === 'trim' && p.z1 === item.heightM);
          assert.equal(fans.length, cols * rows, key);
          assert.ok(fans.every(p => p.outline.length === 16));
        }
        assert.equal(Math.min(...parts.map(p => p.z0)), 0);
        assert.equal(Math.max(...parts.map(p => p.z1)), item.heightM);
        assert.ok(parts.every(p => p.z0 < p.z1 && (p.outline ?? [p.center]).flat().every(Number.isFinite)));
      }
    }
    assert.ok(seen.size > 0, entry.slug);
    raised += seen.size;
  }
  assert.equal(sheets, 103);
  assert.deepEqual(flatOnly.sort(), ['hereford/Roof', 'kanal/B']);
  assert.equal(raised, 319);
  assert.equal(flat, 10);
});

const poses = [1, 1.2, 1.4].map(t => [t,2,-1,0,90]);
const updates = poses.map(([t]) => ({t, fromT:t-.2, timeBasis:'group_tick', rounds:1}));
const entity = {owner:'D',ownerBasis:'prefix-ref inferred',shots:updates};
const nativePrep = {
  durationSeconds:90, prepSeconds:45, players:[{name:'D',side:'Defense'}],
  tracks:{D:poses, B:player('B',3,2.1).track}, ammo:{weapons:[entity]}, prepPoses:{D:poses},
};
const detectPrep = (changes = {}, map = scene) =>
  automaticOpenings(map, buildRecapRound({events:[]}, {...nativePrep, ...changes}));

test('prep activity is visible before corroboration without cutting a hole or counting a passage', () => {
  const events = detectPrep();
  assert.deepEqual(events.map(c => [c.kind,c.time]), [['activity',1.4],['rotate',3.4]]);
  assert.equal(events[1].prep, events[0]);
  assert.equal(passageCount(events), 1);
  for (const time of [0, 1.399, 1.4, 3.399, 3.4, 1.5, 0]) {
    const active = visibleChanges(events,time);
    assert.deepEqual(active.map(c => c.kind), time >= 3.4 ? ['rotate'] : time >= 1.4 ? ['activity'] : []);
    assert.equal(splitPanels(soft,2.1,active).length, time >= 3.4 ? 7 : 1);
    assert.equal(passageCount(active), time >= 3.4 ? 1 : 0);
  }
  const full = observed => detectPrep({trackRate:'full', prepPoses:undefined,
    tracks:{...nativePrep.tracks,D:poses.map(p => [...p,'b803',observed,null])}});
  assert.deepEqual(full(true), events);
  assert.deepEqual(full(false), []);
  assert.deepEqual(detectPrep({tracks:{D:poses}}), [events[0]]);
  assert.deepEqual(detectPrep({tracks:{D:poses,B:player('B',1.2).track}}), [events[0]]);
  assert.deepEqual(detectPrep({tracks:{D:poses,B:player('B',3,3).track}}), [events[0]]);
  assert.deepEqual(detectPrep({tracks:{D:poses,B:player('B',3,2.44).track}}), [events[0]]);
});

test('a turn after passing both faces can support a prep cue even when the coarse exit nears a jamb', () => {
  const prep = poses.map(([t]) => [t,.88,-1,0,90]);
  const turn = [[3,1.21,.43,0],[3.2,1.09,.14,0],[3.4,.73,-.33,0],[3.6,.1,-.41,0]];
  const crossing = detectPrep({prepPoses:{D:prep}, tracks:{D:prep,B:turn}});
  assert.deepEqual(crossing.map(c => c.kind), ['activity','rotate']);
  const nearJamb = turn.map(([t,x,y,z]) => [t,x-.3,y,z]);
  assert.deepEqual(detectPrep({prepPoses:{D:prep}, tracks:{D:prep,B:nearJamb}}).map(c => c.kind), ['activity']);
  assert.deepEqual(detectPrep({tracks:{D:turn,B:turn.map(([t,...p])=>[t+2,...p])},prepPoses:{}}), []);
});

test('prep requires a known defender, fresh observations, independent timed changes and a clear panel', () => {
  const withEntity = fields => ({ammo:{weapons:[{...entity,...fields}]}});
  for (const change of [
    {prepSeconds:undefined}, {prepPoses:undefined}, {players:[{name:'D',side:'Attack'}]},
    withEntity({owner:null}), withEntity({ownerBasis:null}), withEntity({shots:updates.slice(1)}),
    ...[{timeUnknown:true},{timeBasis:'clock_anchor'},{fromT:null},{rounds:0},{t:45}].map(edit =>
      withEntity({shots:[...updates.slice(0,2),{...updates[2],...edit}]})),
    {prepPoses:{D:poses.map(([t,...rest]) => [t+.01,...rest])}},
    {prepPoses:{D:poses.map(([t]) => [t,2,-1,0,-90])}},
    {prepPoses:{D:poses.map(([t]) => [t,2,-1,4,90])}},
    {prepPoses:{D:poses.map(([t]) => [t,.4,-1,0,90])}},
  ]) assert.deepEqual(detectPrep(change), []);
  const closer = {a:[0,-.5], b:[4,-.5], thickness:.1};
  for (const extra of [{windows:[closer]}, {walls:[soft,{...closer,kind:'solid'}]}])
    assert.deepEqual(detectPrep({}, {...scene,floors:[{...scene.floors[0],...extra}]}), []);
  assert.deepEqual(detectPrep({}, {...scene, registration:{status:'approximate'}}), []);
});

const throwPose = [[52, 2, -2, 0, 90], [52.2, 2, -2, 0, 90.2]];
const selma = { time:52.1, operator:'Ace', label:'SELMA?', x:2, y:-1.4, z:.8 };
const lateCrossings = [player('A',120), player('B',122,2.18)];
const actionRound = {
  duration:160, prepSeconds:45, deaths:new Map(), gadgetCandidates:[selma],
  players:[{ name:'thrower', operator:'Ace', track:throwPose }, ...lateCrossings],
};
const detectAction = (patch = {}, map = scene) => automaticOpenings(map, { ...actionRound, ...patch });
const inferred = changes => changes.filter(c => c.source === 'action');

test('a throw and two later clean crossings cut a persistent passage from the estimated start', () => {
  const changes = detectAction();
  const [opening] = changes;
  assert.equal(changes.length,1);
  assert.equal(opening.source,'action');
  assert.equal(opening.time,selma.time);
  assert.equal(opening.kind,'breach');
  assert.equal(openingHeight(opening),2.05);
  assert.ok(Math.abs(openingExtent(opening).width - 1.2) < 1e-9);
  assert.deepEqual(opening.action,{ label:'SELMA?', crossings:[120.4,122.4], basis:'heading' });
  assert.match(actionOpeningLabel(opening), /Estimated breach from 52.10 s.*SELMA\?.*120.40 s and 122.40 s/);
  const rendered = { ...soft };
  const bound = bindWallChanges(changes,'1F',[rendered]);
  for (const time of [null, 52.09, 52.1, 60, 122.4, 160, 51, 70]) {
    const active = visibleChanges(bound,time);
    const open = time >= 52.1;
    assert.equal(passageCount(active),Number(open));
    assert.equal(splitPanels(rendered,2.1,active).length,open ? 7 : 1);
  }
  assert.equal(splitPanels(rendered,2.1,visibleChanges([],160)).length,1);
  const fallback = detectAction({ gadgetCandidates:[] });
  assert.deepEqual(fallback.map(c => [c.source,c.time]),[['crossings',122.4]]);
});

test('full-rate utility can use bounded steady yaw around position-only ticks, while 5 Hz requires a local heading change', () => {
  const [ace] = actionRound.players;
  const players = track => [{ ...ace, track }, ...lateCrossings];
  const full = [
    [52,2,-2,0,90,'steady','still',null],
    [52.06,2,-2,0,null,null,true,null],
    [52.18,2,-2,0,90,'steady','still',null],
    [52.23,2,-2,0,90,'3806',true,0],
  ];
  const detectFull = track => inferred(detectAction({ trackRate:'full', players:players(track) }));
  assert.equal(detectFull(full).length,1);
  for (const edit of [[1,6,'held'],[0,5,'held'],[1,1,2.57],[1,3,2],[0,0,51.9]]) {
    const track = full.map(row => [...row]);
    track[edit[0]][edit[1]] = edit[2];
    assert.deepEqual(detectFull(track),[]);
  }
  const copied = Array.from({ length:21 }, (_, i) => [50+i*.2,2,-2,0,i < 20 ? 90 : 95]);
  assert.deepEqual(inferred(detectAction({ players:players(copied) })),[]);
  assert.equal(buildRecapRound({}, { prepSeconds:45, trackRate:'full' }).prepSeconds,45);
});

test('a projected cue needs an unobstructed, unambiguous same-floor lane and two later players', () => {
  const [ace] = actionRound.players;
  const withPose = track => ({ players:[{ ...ace, track }, ...lateCrossings] });
  const editCue = patch => ({ gadgetCandidates:[{ ...selma, ...patch }] });
  for (const invalid of [
    editCue({ x:5 }), editCue({ z:2 }), editCue({ label:'Flash?' }),
    withPose([[51,2,-2,0,90], throwPose[1]]), withPose(throwPose.slice(1)),
    withPose(throwPose.map(p => [...p,'held'])), withPose(throwPose.map(p => [...p.slice(0,4),-90])),
    withPose([throwPose[0],[52.2,2,-2,0,70]]),
    { players:[ace,{ ...ace, name:'another Ace' },...lateCrossings] },
    { players:[ace] }, { players:[ace,...lateCrossings.slice(0,1)] },
    { players:[ace, lateCrossings[0],player('A',122,2.18)] },
    { players:[ace, lateCrossings[0],player('B',122,2.18,0,.34)] },
    { players:[ace, lateCrossings[0],player('B',122,2.18,.6)] },
    { players:[ace, lateCrossings[0],player('B',122,3.1)] },
    { players:[ace, player('C',50,2.3),...lateCrossings] },
    { deaths:new Map([['thrower',52.1]]) }, { deaths:new Map([['B',122.2]]) },
  ]) assert.deepEqual(inferred(detectAction(invalid)),[]);
  const blocker = { a:[0,-1], b:[4,-1], thickness:.15 };
  const corner = { a:[2.04,-1.35], b:[2.04,-.06], thickness:.15, kind:'solid' };
  const parallelToRay = { a:[2.07,-1.4], b:[2.07,-.8], thickness:.30, kind:'solid' };
  const backingSolid = { ...soft, a:[0,.25], b:[4,.25], kind:'solid' };
  const offRayBacking = { ...backingSolid, a:[2.4,.25], b:[3,.25] };
  for (const extra of [{ windows:[blocker] }, { walls:[soft,{ ...blocker, kind:'solid' }] },
    { walls:[soft,{ ...soft, a:[1,0], b:[3,0] }] }, { walls:[soft,corner] },
    { walls:[soft,parallelToRay] }, { walls:[soft,backingSolid] }, { walls:[soft,offRayBacking] }]) {
    assert.deepEqual(inferred(detectAction({}, { ...scene, floors:[{ ...scene.floors[0], ...extra }] })),[]);
  }
});

test('a header-role cue cannot borrow a different parser player pose or aim', () => {
  const [ace] = actionRound.players;
  const players = [{ ...ace, name:'parser Ace', track:throwPose },
    { name:'header role holder', operator:'Nomad', track:[[52,2,-2,0,0],[52.2,2,-2,0,0]] }, ...lateCrossings];
  assert.equal(inferred(detectAction({ players })).length, 1);
  assert.deepEqual(inferred(detectAction({ players,
    gadgetCandidates:[{ ...selma, basis:'header role' }] })), []);
});

test('a close parallel trace opens only with the same continuous crossings and counts once', () => {
  const back = { ...soft, a:[4,.25], b:[0,.25] };
  const map = { ...scene, floors:[{ ...scene.floors[0], walls:[soft,back] }] };
  const changes = detectAction({},map);
  assert.deepEqual(changes.map(c => [c.wall,c.source,c.time]),[[soft,'action',52.1],[back,'action',52.1]]);
  assert.equal(passageCount(visibleChanges(changes,52.1)),1);
  const players = actionRound.players.map(p => ({ ...p, track:p.track.map(row =>
    row[2] > .6 ? [row[0],row[1],.45,row[3]] : row) }));
  assert.deepEqual(detectAction({ players },map).map(c => [c.wall,c.source,c.time]),[[soft,'crossings',122.4]]);
  const backOnly = { name:'C', track:[[115,2,.8,0],[115.2,2,.4,0],[115.4,2,.16,0],[115.6,2,-.15,0]] };
  const paired = detectAction({ players:[...actionRound.players,backOnly] },map);
  assert.deepEqual(paired,changes);
});

test('a prior crossing of the rendered lane vetoes cue timing even when it misses the aim tolerance', () => {
  const [ace] = actionRound.players;
  const changes = detectAction({ players:[ace,player('C',50,2.59),player('A',120,2.36),player('B',122,2.38)] });
  assert.deepEqual(changes.map(c => [c.source,c.time]),[['crossings',120.4]]);
});

test('an earlier marginal exit toward the panel end still vetoes cue timing without becoming a passage', () => {
  const [ace] = actionRound.players;
  const cue = { gadgetCandidates:[{ ...selma, x:1.05 }] };
  const players = [{ ...ace, track:[[52,1.05,-2,0,90],[52.2,1.05,-2,0,90.2]] }, player('A',120,1), player('B',122,1.15)];
  assert.deepEqual(inferred(detectAction({ ...cue, players })).map(c => c.time),[52.1]);
  const marginal = { name:'C', track:[[40,1.1,-.7,0],[40.2,1,0,0],[40.4,.3,.7,0]] };
  const changes = detectAction({ ...cue, players:[...players, marginal] });
  assert.deepEqual(changes.map(c => [c.source,c.time]),[['crossings',122.4]]);
});

test('an opening already estimated before the cue, or prep damage on the lane, keeps movement timing', () => {
  const [ace] = actionRound.players;
  const prior = detectAction({ players:[ace,player('C',40,2.72),player('D',42,2.78),...lateCrossings] });
  assert.deepEqual(inferred(prior),[]);
  assert.deepEqual(prior.map(c => [c.source,c.time]),[['crossings',42.4]]);
  const prep = { wall:soft, floor:'1F', time:30, along:2.05, kind:'activity', source:'prep' };
  const withPrep = crossingEstimates(scene, { ...actionRound, players:[ace,...lateCrossings] }, [prep], true);
  assert.deepEqual(withPrep.map(c => [c.source,c.time,Boolean(c.prep)]),[['crossings',120.4,true]]);
});

test('only SELMA action cuts are labelled breaches', () => {
  const [selmaCut] = detectAction();
  assert.match(actionOpeningLabel(selmaCut), /^Estimated breach from/);
  const fragCut = { ...selmaCut, kind:'rotate', action:{ ...selmaCut.action, label:'Frag?' } };
  assert.match(actionOpeningLabel(fragCut), /^Estimated opening from 52.10 s · Possible cue Frag\?/);
});

const obj = (kind, x, y, z, observedAt, endAt, extra = {}) => ({ kind, layout:'test', owner:null, operator:null,
  observedAt, restAt:observedAt, x, y, z, fromX:x, fromY:y, fromZ:z, endAt, ...extra });
const selmaAt = (y, at = 53, end = 70, extra = {}) => obj('selma', 2.05, y, .6, 51, end, { restAt:at, fromX:1, fromY:-3, ...extra });
const landed = (objects, patch = {}) => detectAction({ gadgetCandidates:[], breachObjects:objects, ...patch });

test('a decoded SELMA resting point times the cut by its first charge record end, never the throw', () => {
  const objects = [selmaAt(-.05), obj('charge',2.05,-.05,.9,53.2,58.5), obj('charge',2.05,-.05,.4,58.5,62),
    obj('battery',2.4,.4,0,52,58.7,{ owner:'D' }), obj('reinforcement?',2.1,.05,0,10,null,{ owner:'D' })];
  const [cut, ...rest] = landed(objects);
  assert.equal(rest.length,0);
  assert.equal(cut.source,'action');
  assert.equal(cut.time,58.5);
  assert.equal(cut.kind,'breach');
  assert.deepEqual(cut.action.stages,[58.5,62]);
  assert.equal(cut.action.at,53);
  assert.equal(cut.action.basis,'landing');
  assert.match(actionOpeningLabel(cut),/from 58.50 s · SELMA\? on the wall from 53.00 s · charge records end 58.50, 62.00 s · Later crossings 120.40 s and 122.40 s · Battery record \(D\) 52.00–58.70 s, end cause unknown · Possible reinforcement \(D\) seen 10.00 s/);
  // The landing replaces the heading projection: the same throw candidate adds no earlier cue.
  assert.deepEqual(inferred(landed(objects,{ gadgetCandidates:[selma] })).map(c => c.time),[58.5]);
});

test('a stale charge ending before SELMA settles cannot backdate the opening or its wall contact', () => {
  const stale = obj('charge',2.05,-.05,.9,51.1,52);
  const landing = selmaAt(-.05,53);
  assert.deepEqual(inferred(landed([landing,stale])),[]);
  const [cut] = inferred(landed([landing,stale,obj('charge',2.05,-.05,.9,53.2,58.5)]));
  assert.equal(cut.time,58.5);
  assert.equal(cut.action.at,53);
  assert.deepEqual(cut.action.stages,[58.5]);
});

test('landings need a charge end on an eligible panel and two later crossings; repeats keep the earliest', () => {
  for (const objects of [[selmaAt(-.05)], [selmaAt(-.05), obj('charge',2.05,-.05,.9,53.2,null)],
    [selmaAt(-.9), obj('charge',2.05,-.9,.9,53.2,58.5)], [selmaAt(-.05,53,55), obj('charge',2.05,-.05,.9,60,64)],
    [selmaAt(-.05,53,70,{ z:3 }), obj('charge',2.05,-.05,3,53.2,58.5)]])
    assert.deepEqual(inferred(landed(objects)),[],JSON.stringify(objects[0]));
  assert.deepEqual(inferred(landed([selmaAt(-.05), obj('charge',2.05,-.05,.9,53.2,58.5)],
    { players:[actionRound.players[0], lateCrossings[0]] })),[]);
  const blocked = { ...scene, floors:[{ ...scene.floors[0], walls:[soft,{ a:[0,-.6], b:[4,-.6], thickness:.15, kind:'solid' }] }] };
  assert.deepEqual(inferred(detectAction({ gadgetCandidates:[], breachObjects:[selmaAt(-.05), obj('charge',2.05,-.05,.9,53.2,58.5)] }, blocked)),[]);
  const twice = landed([selmaAt(-.05), obj('charge',2.05,-.05,.9,53.2,58.5),
    selmaAt(.05,90,100), obj('charge',2.15,.05,.9,90.2,95)]);
  assert.deepEqual(inferred(twice).map(c => c.time),[58.5]);
  // A rebuilt cache with no decoded landing never falls back to the aim projection.
  assert.deepEqual(inferred(landed([], { gadgetCandidates:[selma] })),[]);
  // An older cache without breach objects keeps the aim projection.
  assert.deepEqual(inferred(detectAction()).map(c => c.time),[52.1]);
});

test('separate throws that could explain the same later lane leave the movement estimate', () => {
  const [ace, ...others] = actionRound.players;
  const track = [...ace.track, ...ace.track.map(([t,...pose]) => [t+48,...pose])];
  const changes = detectAction({ gadgetCandidates:[selma,{ ...selma,time:100.1 }], players:[{ ...ace, track },...others] });
  assert.deepEqual(changes.map(c => [c.source,c.time]),[['crossings',122.4]]);
});

test('action cut can widen with later independent movement and returns to its original size on rewind', () => {
  const later = [player('C',140,3.03),player('D',142,3.1)];
  const changes = detectAction({ players:[...actionRound.players,...later] });
  assert.equal(changes.length,2);
  const [initial, wider] = bindWallChanges(changes,'1F',[{ ...soft }]);
  assert.equal(wider.widens,initial);
  assert.deepEqual(visibleChanges([initial,wider],160),[wider]);
  assert.deepEqual(visibleChanges([initial,wider],140),[initial]);
  assert.ok(openingExtent(wider).radius >= openingExtent(initial).radius + Math.abs(initial.along-wider.along));
  const geometry = t => splitPanels(initial.wall,2.35,visibleChanges([initial,wider],t));
  const original = geometry(140);
  const expanded = geometry(160);
  const lintel = (panels,x) => panels.find(p => p.wall.a[0] <= x && p.wall.b[0] > x).bottom;
  const boundaries = [...new Set([...original,...expanded].map(p => p.wall.a[0]))].sort((a,b) => a-b);
  for (const [i,x] of boundaries.entries()) {
    const mid = (x + (boundaries[i+1] ?? soft.b[0])) / 2;
    assert.ok(lintel(expanded,mid) >= lintel(original,mid), `opening re-closed at ${mid}`);
  }
  assert.deepEqual(geometry(70),original);
  assert.equal(geometry(51).length,1);
});

test('nearby possible explosives and clusters of distinct aimed shots need later traversal', () => {
  for (const label of ['Frag?','Nitro?']) {
    const gadgetCandidates = [{ ...selma, label }];
    assert.deepEqual(inferred(detectAction({ gadgetCandidates })).map(openingHeight),[1.45]);
    assert.equal(inferred(detectAction({ gadgetCandidates, players:[actionRound.players[0]] })).length,0);
  }
  const shots = [55,55.2,55.4].map(time => ({ owner:'thrower', time, x:2, y:-2, z:0, heading:90, pitch:-6 }));
  const fire = (shotPositions, patch = {}) => inferred(detectAction({ gadgetCandidates:[], shotPositions, ...patch }));
  assert.deepEqual(fire(shots).map(c => [c.time,c.action.label]),[[55.4,'Aimed shots?']]);
  const continuous = [...shots,...[55.6,55.8,56].map(time => ({ ...shots[0], time }))];
  assert.deepEqual(fire(continuous).map(c => c.time),[55.4]);
  const separate = [...shots,...shots.map(p => ({ ...p, time:p.time+3 }))];
  assert.deepEqual(fire(separate),[]);
  const afterUse = [...shots,...shots.map(p => ({ ...p, time:p.time+66 }))];
  assert.deepEqual(fire(afterUse).map(c => c.time),[55.4]);
  for (const invalid of [
    shots.slice(1), shots.map(p => ({ ...p,time:55 })), shots.map(p => ({ ...p,heading:270 })),
    shots.map(p => ({ ...p,pitch:null })), shots.map(p => ({ ...p,pitch:35 })),
    [...shots.slice(0,2),{ ...shots[2],owner:'unmatched' }],
    [...shots.slice(0,2),{ ...shots[2],time:56 }],
    [...shots.slice(0,2),{ ...shots[2],x:3 }],
  ]) assert.deepEqual(fire(invalid),[]);
  assert.deepEqual(fire(shots,{ players:[actionRound.players[0]] }),[]);
});

// native_tracks/34 device objects: a wall charge or Thermite record end, with one later crossing.
const deviceAt = (kind, x, y, observedAt, endAt, extra = {}) => obj(kind, x, y, .9, observedAt, endAt,
  { owner:'JustBad-', operator:'Striker', ...extra });
const crossers = [player('A',120)];
const withDevice = (objects, patch = {}, map = scene) =>
  inferred(detectAction({ gadgetCandidates:[], breachObjects:objects, players:crossers, ...patch }, map));

test('a decoded wall charge or Thermite opens the lane from its record end with one later crossing', () => {
  const [cut, ...rest] = withDevice([deviceAt('wall-charge',2.05,-.05,53,58.5)]);
  assert.equal(rest.length,0);
  assert.equal(cut.source,'action');
  assert.equal(cut.kind,'breach');
  assert.equal(cut.time,58.5);
  assert.equal(openingHeight(cut),2.05);
  assert.equal(cut.along,2.05);
  assert.ok(Math.abs(openingExtent(cut).width - 1.5) < 1e-9);
  assert.deepEqual(cut.action,{ label:'Wall charge?', crossings:[120.2], basis:'device', at:53, stages:[58.5], owner:'JustBad-', notes:[] });
  assert.equal(actionOpeningLabel(cut),'Estimated opening · Wall charge? (JustBad-) seen 53.00 s · record ends 58.50 s · Later crossing 120.20 s');
  // Seen elsewhere first: the label gives the first observation at the resting point.
  const [carried] = withDevice([deviceAt('wall-charge',2.05,-.05,40,58.5,{ restAt:53 })]);
  assert.equal(carried.action.at,53);
  assert.equal(withDevice([deviceAt('wall-charge',2.05,-.05,40,58.5,{ restAt:44 })]).length,0);
  const [thermite] = withDevice([deviceAt('thermite',2.05,-.05,53,58.5,{ owner:null })]);
  assert.ok(Math.abs(openingExtent(thermite).width - 2) < 1e-9);
  assert.equal(actionOpeningLabel(thermite),'Estimated opening · Thermite charge? seen 53.00 s · record ends 58.50 s · Later crossing 120.20 s');
  const noted = withDevice([deviceAt('wall-charge',2.05,-.05,53,58.5), obj('reinforcement?',2.1,.05,0,10,null,{ owner:'D' })]);
  assert.match(actionOpeningLabel(noted[0]),/Later crossing 120.20 s · Possible reinforcement \(D\) seen 10.00 s$/);
  // The cut is clamped to the panel and rewinds with the clock; it counts as one passage.
  const rendered = { ...soft };
  const bound = bindWallChanges([cut],'1F',[rendered]);
  for (const time of [null, 58.49, 58.5, 90, 160, 70, 50]) {
    const active = visibleChanges(bound,time);
    const open = time >= 58.5;
    assert.equal(passageCount(active),Number(open));
    assert.equal(splitPanels(rendered,2.1,active).length,open ? 7 : 1);
  }
  const [clamped] = withDevice([deviceAt('thermite',.3,-.05,53,58.5)], { players:[player('A',120,.5)] });
  assert.deepEqual([clamped.along,openingExtent(clamped).width],[.3,1.3]);
  // The movement-only estimate is replaced, not duplicated.
  assert.deepEqual(detectAction({ gadgetCandidates:[], breachObjects:[deviceAt('wall-charge',2.05,-.05,53,58.5)], players:crossers })
    .map(c => [c.source,c.time]),[['action',58.5]]);
});

test('a device needs a decoded record end, a panel at its height and a crossing after the end', () => {
  const ok = deviceAt('wall-charge',2.05,-.05,53,58.5);
  assert.equal(withDevice([ok]).length,1);
  assert.equal(withDevice([{ ...ok, z:1.5, endAt:ok.restAt }]).length,1);
  for (const objects of [
    [{ ...ok, endAt:null }], [{ ...ok, endAt:NaN }], [{ ...ok, endAt:52 }], [{ ...ok, observedAt:30, restAt:30 }],
    [{ ...ok, observedAt:30 }].map(o => ({ ...o, restAt:44 })),
    [{ ...ok, y:-.9 }], [{ ...ok, y:.6 }], [{ ...ok, x:4.2 }], [{ ...ok, z:3 }], [{ ...ok, x:NaN }],
    [{ ...ok, kind:'charge' }], [{ ...ok, kind:'reinforcement?' }],
  ]) assert.deepEqual(withDevice(objects),[],JSON.stringify(objects[0]));
  // No later crossing, a crossing before the record end, or only one outside the 1.5 m cut.
  assert.deepEqual(withDevice([ok],{ players:[] }),[]);
  assert.deepEqual(withDevice([ok],{ players:[player('A',50)] }),[]);
  assert.deepEqual(withDevice([ok],{ players:[player('A',120,.9)] }),[]);
  assert.deepEqual(withDevice([ok],{ players:[player('A',120,3.1)] }),[]);
  assert.equal(withDevice([ok],{ players:[player('A',120,2.8)] }).length,1);
  assert.equal(withDevice([ok],{ players:[player('A',120,1.3)] }).length,1);
  // A crossing after the player died, or on another floor, is no crossing.
  assert.deepEqual(withDevice([ok],{ deaths:new Map([['A',120.1]]) }),[]);
  assert.deepEqual(withDevice([ok],{ players:[player('A',120,2,3)] }),[]);
  const blocked = { ...scene, floors:[{ ...scene.floors[0], walls:[soft,{ a:[0,-.6], b:[4,-.6], thickness:.15, kind:'solid' }] }] };
  assert.deepEqual(withDevice([ok],{},blocked),[]);
  assert.deepEqual(withDevice([ok],{},{ ...scene, floors:[{ ...scene.floors[0], walls:[{ ...soft, kind:'solid' }] }] }),[]);
  assert.deepEqual(withDevice([ok],{},{ ...scene, registration:{ status:'approximate' } }),[]);
});

test('an earlier crossing of the lane, or an opening already estimated there, keeps movement timing', () => {
  const ok = deviceAt('wall-charge',2.05,-.05,53,58.5);
  // Someone crossed the lane before the record ended (also between placement and end).
  assert.deepEqual(withDevice([ok],{ players:[player('C',40,2.2),player('A',120)] }),[]);
  assert.deepEqual(withDevice([ok],{ players:[player('C',56,2.2),player('A',120)] }),[]);
  // Two players already estimated an opening before the end.
  const prior = detectAction({ gadgetCandidates:[], breachObjects:[ok], players:[player('C',40,2.72),player('D',42,2.78),player('A',120)] });
  assert.deepEqual(prior.map(c => [c.source,c.time]),[['crossings',42.4]]);
  // Prep damage on the lane.
  const prep = { wall:soft, floor:'1F', time:30, along:2.05, kind:'activity', source:'prep' };
  assert.deepEqual(inferred(crossingEstimates(scene,{ ...actionRound, gadgetCandidates:[], breachObjects:[ok], players:crossers },[prep],true)),[]);
  // A crossing far from the cut does not veto.
  assert.equal(withDevice([ok],{ players:[player('C',40,3.9),player('A',120)] }).length,1);
});

test('a crossing inside 65 cm of a panel end counts only within the device cut, down to 25 cm', () => {
  const near = deviceAt('wall-charge',.5,-.05,53,58.5);
  const [cut] = withDevice([near],{ players:[player('E',120,.4)] });
  assert.equal(cut.time,58.5);
  assert.deepEqual([cut.along,openingExtent(cut).width],[.5,1.25]);
  assert.deepEqual(cut.action.crossings,[120.2]);
  for (const time of [40,56]) {
    assert.deepEqual(withDevice([near],{ players:[player('earlier',time,.4),player('E',120,.4)] }),[]);
  }
  const marginal = player('E',120,.3);
  marginal.track[2][1] = .1;
  assert.deepEqual(withDevice([near],{ players:[marginal] }),[]);
  assert.equal(withDevice([near],{ players:[player('E',120,.26)] }).length,1);
  assert.deepEqual(withDevice([near],{ players:[player('E',120,.2)] }),[]);
  // The far end of the panel, with the cut centred on it.
  const [far] = withDevice([deviceAt('thermite',3.6,-.05,53,58.5)],{ players:[player('E',120,3.7)] });
  assert.ok(Math.abs(openingExtent(far).width - 1.4) < 1e-9);
  assert.deepEqual(withDevice([deviceAt('thermite',3.6,-.05,53,58.5)],{ players:[player('E',120,3.9)] }),[]);
  // Outside the cut the same end-tier crossing is nothing, and the general detector is unchanged.
  assert.deepEqual(withDevice([deviceAt('wall-charge',2.05,-.05,53,58.5)],{ players:[player('E',120,.4)] }),[]);
  assert.deepEqual(withDevice([deviceAt('wall-charge',3.4,-.05,53,58.5)],{ players:[player('E',120,.4)] }),[]);
  const pair = [player('E',120,.4),player('F',121,.45)];
  assert.deepEqual(crossingEstimates(scene,{ ...round, duration:160, players:pair }),[]);
  assert.deepEqual(detectAction({ gadgetCandidates:[], players:pair }),[]);
  // Without a decoded device the edge pair stays a non-passage; with one, only the cut is opened.
  assert.deepEqual(detectAction({ gadgetCandidates:[], breachObjects:[], players:pair }),[]);
});

test('devices keep the earliest of repeated records, outrank a projected heading, and leave older caches alone', () => {
  const first = deviceAt('wall-charge',2.05,-.05,53,58.5), again = deviceAt('wall-charge',2.4,-.05,60,70);
  assert.deepEqual(withDevice([again,first]).map(c => c.time),[58.5]);
  const apart = deviceAt('thermite',.5,-.05,60,70);
  assert.deepEqual(withDevice([first,apart],{ players:[player('A',120),player('B',130,.5)] }).map(c => c.time).sort((a,b) => a-b),[58.5,70]);
  // A projected Frag? on the same lane never removes the decoded device.
  const frag = { ...selma, label:'Frag?' };
  assert.deepEqual(withDevice([first],{ gadgetCandidates:[frag], players:[...actionRound.players.slice(0,1),...lateCrossings] })
    .map(c => [c.action.label,c.time]),[['Wall charge?',58.5]]);
  // Caches built before native_tracks/34 hold no device kinds, or no objects at all.
  assert.deepEqual(withDevice([]),[]);
  assert.deepEqual(inferred(detectAction({ breachObjects:undefined, players:crossers })),[]);
  assert.deepEqual(detectAction({ breachObjects:undefined, players:crossers, gadgetCandidates:[] }).map(c => c.source),[]);
  assert.deepEqual(inferred(detectAction()).map(c => c.time),[52.1]);
  assert.deepEqual(inferred(landed([selmaAt(-.05), obj('charge',2.05,-.05,.9,53.2,58.5)])).map(c => c.time),[58.5]);
});

test('overlapping charge cuts leave both supported lanes open at their crossing times', () => {
  const first = deviceAt('thermite',2.4,-.05,53,58.5);
  const second = deviceAt('thermite',1.6,-.05,61,66);
  const cuts = withDevice([second,first],{ players:[player('A',120,2.8),player('B',130,1.1)] });
  assert.deepEqual(cuts.map(c => c.time),[58.5,66]);
  const open = (time, x) => splitPanels(soft,2.35,visibleChanges(cuts,time))
    .filter(p => p.wall.a[0] <= x && x <= p.wall.b[0]).every(p => p.bottom > 1.7);
  assert.equal(open(65,1.1),false);
  assert.equal(open(120.2,2.8),true);
  assert.equal(open(130.2,1.1),true);
  assert.equal(open(54,2.8),false);
});

const breachFixture = process.env.SIEGE_BREACH_FIXTURE;
const fullBreachFixture = process.env.SIEGE_BREACH_FULL_FIXTURE;
for (const [rate, file, crossings] of breachFixture ? [
  ['5 Hz',process.env.SIEGE_BREACH_5HZ_FIXTURE ?? join(breachFixture,'native.json'),[170.26,172.1]],
  ...(fullBreachFixture ? [['full rate',fullBreachFixture,[170.18,172.017]]] : []),
] : []) test(`saved Clubhouse SELMA candidate and traversal control (${rate})`, () => {
  const read = path => JSON.parse(readFileSync(path,'utf8'));
  const map = read(join(breachFixture,'map.json'));
  const { rounds } = read(file);
  const [positive, control] = rounds.slice(0,2).map(r => {
    assert.equal(String(r.build),'10079330');
    assert.equal(r.trackRate === 'full',rate === 'full rate');
    const round = buildRecapRound({ events:[] },r);
    // native_tracks/34 caches add wall-charge openings on other walls: this check is the SELMA cut.
    return { round, action:inferred(automaticOpenings(map,round)).filter(c => c.action.basis !== 'device') };
  });
  const [opening] = positive.action;
  assert.equal(positive.action.length,1);
  assert.equal(opening.floor,'2F');
  // native_tracks/33 caches carry decoded landings; older caches use the aim projection.
  const landing = Boolean(positive.round.breachObjects);
  const start = landing ? 78.638666 : 74.175517;
  assert.equal(opening.time,start);
  assert.equal(openingHeight(opening),2.05);
  assert.deepEqual(opening.wall.a,[-50.82,79.19]);
  assert.deepEqual(opening.wall.b,[-50.82,83]);
  assert.equal(opening.action.label,'SELMA?');
  assert.deepEqual(opening.action.crossings,crossings);
  assert.equal(opening.action.basis,landing ? 'landing' : 'heading');
  if (landing) {
    assert.equal(opening.action.at,75.091332);
    assert.deepEqual(opening.action.stages,[78.638666,81.623759]);
  }
  assert.equal(crossingEstimates(map,positive.round).find(c => c.floor === opening.floor &&
    c.wall.a[0] === opening.wall.a[0] && c.wall.a[1] === opening.wall.a[1]).time,crossings[1]);
  for (const time of [start - 1e-6,start,100,positive.round.duration,70]) {
    const active = visibleChanges(positive.action,time);
    assert.equal(splitPanels(opening.wall,2.1,active).length,time >= opening.time ? 7 : 1);
  }
  assert.deepEqual(control.action,[]);
});

// Acceptance case (docs/research/GADGET_DISCOVERY.md, wall passage cause scan): Clubhouse match
// f38a8bd2bfc59ec2 R1, JustBad-'s wall charge on the 1F wall x=-62.77, crossed later at ~135.6 s.
for (const [rate, file, crossing] of breachFixture ? [
  ['5 Hz',process.env.SIEGE_BREACH_5HZ_FIXTURE ?? join(breachFixture,'native.json'),135.62],
  ...(fullBreachFixture ? [['full rate',fullBreachFixture,135.64]] : []),
] : []) test(`saved Clubhouse wall charge opens before the later crossing (${rate})`, t => {
  const read = path => JSON.parse(readFileSync(path,'utf8'));
  const map = read(join(breachFixture,'map.json'));
  const { extractor, rounds } = read(file);
  const [r1] = rounds;
  const round = buildRecapRound({ events:[] },r1);
  if (Number(extractor?.split('/').at(-1)) < 34) return t.skip('cache predates native_tracks/34');
  assert.ok(round.breachObjects?.some(o => o.kind === 'wall-charge'), 'decoded wall charge missing from supported cache');
  const doors = inferred(automaticOpenings(map,round)).filter(c => c.floor === '1F' && c.wall.a[0] === -62.77);
  assert.equal(doors.length,1);
  const [cut] = doors;
  assert.deepEqual([cut.wall.a,cut.wall.b],[[-62.77,74.24],[-62.77,70.95]]);
  assert.equal(cut.time,111.138507);
  assert.equal(cut.action.basis,'device');
  assert.equal(cut.action.owner,'JustBad-');
  assert.equal(actionOpeningLabel(cut),`Estimated opening · Wall charge? (JustBad-) seen 106.09 s · record ends 111.14 s · Later crossing ${crossing.toFixed(2)} s · Possible reinforcement (VelocityIQ) seen 32.89 s`);
  // The crossing is 37 cm from the panel end (the general 65 cm rule rejects it) and lies in the cut.
  assert.deepEqual(crossingEstimates(map,round).filter(c => c.floor === '1F' && c.wall.a[0] === -62.77),[]);
  const track = round.players.find(p => p.name === 'JustBad-').track;
  const at = track.find(row => row[0] >= crossing);
  const u = cut.wall.a[1] - at[2];
  const { width, radius } = openingExtent(cut);
  assert.ok(u > .25 && u < .65 && Math.abs(u - cut.along) <= radius,`crossing ${u}`);
  assert.ok(Math.abs(width - 1.3) < .01);
  // Open from the record end to the end of the round, closed before it.
  for (const [time,open] of [[111.13,false],[111.138507,true],[crossing,true],[round.duration,true],[90,false]]) {
    const panels = splitPanels(cut.wall,2.35,visibleChanges([cut],time));
    const through = panels.find(p => at[2] <= p.wall.a[1] + 1e-9 && at[2] >= p.wall.b[1] - 1e-9);
    assert.equal(through.bottom >= 1.9,open,`wall at ${time}`);
  }
  if (rate === 'full rate') {
    const r4 = buildRecapRound({ events:[] },rounds.find(r => r.number === 4));
    const cuts = inferred(automaticOpenings(map,r4)).filter(c =>
      c.floor === '2F' && c.wall.a[0] === -50.82 && c.action.basis === 'device');
    assert.deepEqual(cuts.map(c => c.time.toFixed(2)),['79.61','85.41']);
    for (const [y,time] of [[80.1652,147.9756],[82.2499,149.9655]]) {
      assert.ok(splitPanels(cuts[0].wall,2.35,visibleChanges(cuts,time)).every(({wall,bottom}) =>
        y < wall.a[1] || y > wall.b[1] || bottom > 1.7));
    }
  }
});

// Separating-axis check with a 1 mm tolerance for shared edges. Concave
// traces are conservatively bounded by their projections on the same axes.
function separate(a, b) {
  return [a,b].some(poly => poly.some(([x,y], i) => {
    const [u,v] = poly[(i + 1) % poly.length];
    const axis = ([px,py]) => ((px-x)*(v-y) - (py-y)*(u-x)) / Math.hypot(x-u,y-v);
    const p = a.map(axis), q = b.map(axis);
    return Math.max(...p) - Math.min(...q) < .001 || Math.max(...q) - Math.min(...p) < .001;
  }));
}

test('Outback displayed treads clear lower walls and let the high flight pass above the pale counter', () => {
  const map = savedMap('outback');
  map.stairs = savedMap('stairs/outback');
  const lower = map.floors[0];
  const height = Math.min(2.35, lower.height - .05);
  const flights = blueprintStairs(map);
  assert.equal(flights.length, 5);
  let removed = 0, above = 0;
  const { furniture } = detailContent('outback', lower);
  const counter = furniture.find(item => item.id.endsWith('pale-top'));
  assert.ok(counter);
  for (const flight of flights) {
    const trimmed = clearStairTreads(flight, lower.walls, height, furniture);
    assert.ok(trimmed.columns.length > 0);
    removed += flight.columns.length - trimmed.columns.length;
    const walls = lower.walls.filter(w => w.kind === 'solid').map(({a:[x,y],b:[u,v],thickness}) => {
      const scale = Math.max(.08, thickness) / (2 * Math.hypot(x-u,y-v));
      const dx = (y-v)*scale, dy = (u-x)*scale;
      return [[x+dx,y+dy],[u+dx,v+dy],[u-dx,v-dy],[x-dx,y-dy]];
    });
    for (const {x,y,bottom,width,depth} of stairBlocks(trimmed)) {
      const w = width / 2, d = depth / 2;
      const box = [[x-w,y-d],[x+w,y-d],[x+w,y+d],[x-w,y+d]];
      if (bottom < lower.zBase + height - .001) assert.ok(walls.every(wall => separate(wall, box)));
      if (!separate(counter.outline, box)) {
        assert.ok(bottom >= lower.zBase + counter.heightM);
        above++;
      }
    }
  }
  assert.ok(removed > 0 && above > 0);
});

test('furniture clears displayed span widths, hatch rectangles, stair holes and other traces', () => {
  for (const {slug} of BLUEPRINT_MAPS) {
    const map = savedMap(slug);
    if (map.registration.status === 'fitted') map.stairs = savedMap('stairs/' + slug);
    for (const [i, floor] of map.floors.entries()) {
      const detail = detailContent(slug, floor);
      const shown = suppressFloor(floor, detail.suppress.map(m => m.outline));
      if (slug === 'bank' && floor.name === 'B') {
        assert.equal(floor.hatches.length - shown.hatches.length, 1);
        assert.deepEqual(floor.walls, shown.walls);
      }
      if (slug === 'calypso' && floor.name === '1F') {
        assert.deepEqual(floor.walls.filter(w => !shown.walls.includes(w)), [floor.walls[108]]);
        assert.deepEqual(floor.hatches, shown.hatches);
      }
      const occupied = [...shown.walls, ...shown.windows].map(({a:[x,y], b:[u,v], thickness}) => {
        const half = Math.max(.08, thickness ?? .1) / (2 * Math.hypot(x-u, y-v));
        const dx = (y-v)*half, dy = (u-x)*half;
        return [[x+dx,y+dy],[u+dx,v+dy],[u-dx,v-dy],[x-dx,y-dy]];
      });
      for (const {center:[x,y], size:[w,h]} of shown.hatches)
        occupied.push([[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]]);
      occupied.push(...stairOpenings(blueprintStairs(map), i));
      for (const item of detail.furniture) {
        const conflict = occupied.findIndex(q => !separate(item.outline, q));
        assert.equal(conflict, -1, [slug, floor.name, item.id, conflict].join('/'));
        occupied.push(item.outline);
      }
    }
  }
});

test('angled tables have four supports, long counters limit overhang and seat cushions soften corners', () => {
  const diamond = [[0,1],[1,0],[0,-1],[-1,0]];
  const legs = furnitureParts('table', diamond, .75).filter(p => p.kind === 'leg');
  assert.equal(new Set(legs.map(p => String(p.center))).size, 4);
  const body = furnitureParts('counter', [[0,0],[8,0],[8,1],[0,1]], .85).find(p => p.kind === 'body');
  assert.deepEqual(body.outline[0], [.06,.06]);
  const pad = furnitureParts('seat', diamond, .45).find(p => p.kind === 'top');
  assert.equal(pad.outline.length, 8);
  const run = furnitureParts('seat', [[0,0],[.6,0],[.6,2.2],[0,2.2]], .46);
  const pads = run.filter(p => p.kind === 'top');
  assert.equal(pads.length, 3);
  assert.equal(run.filter(p => p.kind === 'body').length, 1);
  assert.ok(pads.every(p => p.outline.every(([x,y]) => x >= 0 && x <= .6 && y >= 0 && y <= 2.2)));
  assert.ok(pads.slice(1).every((p,i) => separate(p.outline, pads[i].outline)));
});

test('reject mirrored samples, unsampled jumps, glancing runs, jamb turns and reversals', () => {
  const pair = track => crossingEstimates(scene, { ...round, players: [
    {name:'one',track}, {name:'two',track:track.map(([t,...pos]) => [1+t,...pos])}
  ] });
  assert.deepEqual(crossingEstimates(scene, { ...round, players:[a, {...a, name:'copy'}] }), []);
  assert.deepEqual(pair([[0,2,-.5,0],[.2,2,.5,0]]), []);
  assert.deepEqual(pair([[0,1,-.45,0],[.2,1.4,-.15,0],[.4,2,0,0],[.6,2.7,.45,0]]), []);
  assert.deepEqual(pair([[0,.4,-.5,0],[.2,.5,-.18,0],[.4,.71,0,0],[.6,1,.6,0]]), []);
  assert.deepEqual(pair([[0,2,-.6,0],[.2,2,.1,0],[.4,2,-.2,0],[.6,2,.6,0]]), []);
  assert.equal(pair([[0,2.2,.6,0],[.2,2,0,0],[.4,1.8,-.6,0]]).length, 1);
});

test('independent crossing pairs can widen a breach or identify two separate rotations', () => {
  const detect = x => automaticOpenings(scene, { ...round, duration: 5, players: [
    player('one', 0, .8), player('two', 1, .9), player('three', 2, x), player('four', 3, x+.1)
  ] });
  const changes = detect(1.8);
  assert.equal(passageCount(changes), 1);
  assert.equal(passageCount(visibleChanges(changes, 4)), 1);
  assert.deepEqual(changes.map(c => c.kind), ['rotate','breach']);
  assert.equal(visibleChanges(changes,3).length,1);
  assert.equal(changes[1].time,3.4);
  assert.deepEqual(visibleChanges(changes,3.4), [changes[1]]);
  assert.deepEqual(visibleChanges(changes,3.1), [changes[0]]);
  assert.deepEqual(detect(3).map(c => c.kind), ['rotate','rotate']);
  assert.equal(detect(.85).length,1);
});

test('nearby parallel faces count once without backdating cuts or combining floors and corners', () => {
  const [first] = crossingEstimates(scene, round);
  const second = { ...first, time: 2, wall: { ...soft, a:[4,.32], b:[0,.32] }, along:1.9 };
  const both = [first, second];
  assert.equal(passageCount(both), 1);
  assert.deepEqual(visibleChanges(both, 1.5), [first]);
  assert.deepEqual(visibleChanges(both, 2), both);
  assert.equal(passageCount([...both, {...second, floor:'2F'}]), 2);
  assert.equal(passageCount([...both, {...first, wall:{...soft, a:[2,-2], b:[2,2]}}]), 2);
  assert.equal(passageCount([...both, {...first, source:'marked'}]), 1);
});

test('3D hatches are the printed squares at the game hatch size, with stable identity', () => {
  const sizes = {};
  for (const slug of ['bank', 'border', 'chalet', 'clubhouse', 'consulate', 'kafe', 'kanal', 'oregon', 'villa']) {
    const map = savedMap(slug);
    const found = map.floors.flatMap(floor => {
      assert.equal(sheetHatches(map, floor), sheetHatches(map, floor));
      return sheetHatches(map, floor);
    }).map(({ size: [w, h] }) => Math.sqrt(w * h)).sort((a, b) => a - b);
    sizes[slug] = found[Math.floor(found.length / 2)];
    assert.ok(sizes[slug] > 1.8 && sizes[slug] < 2.45, slug + ' ' + sizes[slug]);
  }
  const other = { ...savedMap('chalet').floors[1], image: null };
  assert.equal(sheetHatches({ map: 'chalet' }, other), other.hatches);
});

test('a continuous hatch drop opens a slab hole after a stable landing and closes on rewind', () => {
  const top = { name:'2F', zBase:4, zBand:[2,6], walls:[], hatches:[{center:[0,0],size:[2,2]}],
    imageCorners:[[-5,5],[5,5],[5,-5],[-5,-5]] };
  const map = { ...scene, floors:[scene.floors[0],top] };
  const track = [[0,0,0,4],[.2,0,0,3.6],[.4,0,0,2.4],[.6,0,0,.1],[.8,0,0,0]];
  const sample = (rows, deaths = new Map()) => hatchEstimates(map, { ...round, deaths, players:[{ name:'a',track:rows }] });
  const drops = sample(track);
  assert.equal(drops.length,1);
  assert.equal(drops[0].time,.8);
  assert.deepEqual(sample(track,new Map([['a',.7]])),[]);
  assert.deepEqual(sample([...track.slice(0,4),[.8,0,0,-.6]]),[]);
  assert.deepEqual(sample([[0,.9,0,4],[.2,1.06,0,3.6],[.4,1.5,0,2.4],...track.slice(3).map(([t,,y,z]) => [t,1.5,y,z])]),[]);
  const settling = [...track.slice(0,3),[.6,0,0,.24],[.64,0,0,-.1],[.76,0,0,-.1]];
  assert.equal(sample(settling)[0].time,.76);
  assert.equal(drops[0].hatch,top.hatches[0]);
  assert.deepEqual(sample(track,new Map([['a',.5]])),[]);
  assert.deepEqual(sample(track.map(([t,x,y,z]) => [t,x+1.4,y,z])),[]);
  assert.deepEqual(sample(track.map(([t,x,y,z]) => [t,x,y,4-z])),[]);
  assert.deepEqual(sample(track.slice(0,-1)),[]);
  assert.deepEqual(sample([track[0],track[2],track[3]]),[]);
  assert.deepEqual(hatchEstimates({ ...map, registration:{status:'approximate'} }, round),[]);
  const ray = new Raycaster(new Vector3(0,0,10),new Vector3(0,0,-1));
  const mat = new MeshBasicMaterial({ side: DoubleSide });
  for (const [time,open] of [[0,false],[.799,false],[.8,true],[1,true],[null,false],[.3,false]]) {
    const geometry = slabGeometry(top,visibleChanges(drops,time).map(d => d.outline));
    const mesh = new Mesh(geometry,mat);
    ray.ray.origin.x = 0;
    assert.equal(ray.intersectObject(mesh).length === 0,open);
    ray.ray.origin.x = 2;
    assert.ok(ray.intersectObject(mesh).length > 0);
    geometry.dispose();
  }
  mat.dispose();
});

test('active-floor furniture and references are opaque and write depth while other floors fade', () => {
  const active = propSurface('active');
  assert.deepEqual([active.opacity, active.transparent, active.depthWrite], [1, false, true]);
  for (const state of ['below', 'ghost']) {
    const look = propSurface(state);
    assert.ok(look.opacity > 0 && look.opacity < active.opacity);
    assert.equal(look.transparent, true);
    assert.equal(look.depthWrite, false);
    assert.ok(look.edgeOpacity < active.edgeOpacity);
  }
  assert.equal(propSurface('hidden').opacity, 0);
  const seeThrough = propSurface('active', true);
  assert.deepEqual([seeThrough.transparent, seeThrough.depthWrite], [true, false]);
  assert.ok(seeThrough.opacity > 0 && seeThrough.opacity < active.opacity);
});

test('table silhouettes keep four legs, a single top and an apron frame instead of a solid slab', () => {
  const outline = [[0,0],[2.4,0],[2.4,1],[0,1]];
  const parts = furnitureParts('table', outline, .75);
  assert.equal(parts.filter(p => p.kind === 'leg').length, 4);
  assert.equal(parts.filter(p => p.kind === 'top').length, 1);
  const apron = parts.filter(p => p.kind === 'trim');
  assert.equal(apron.length, 4, 'one apron rail per edge');
  const center = [1.2, .5];
  const pointInPolygon = ([x, y], poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  assert.ok(apron.every(rail => !pointInPolygon(center, rail.outline)), 'apron leaves the middle open under the top');
  const area = poly => Math.abs(poly.reduce((sum, [x, y], i) => {
    const [u, v] = poly[(i + 1) % poly.length];
    return sum + x * v - u * y;
  }, 0) / 2);
  assert.ok(apron.reduce((sum, rail) => sum + area(rail.outline), 0) < area(outline) * .5);
  for (const rail of apron) {
    assert.ok(rail.outline.every(([x, y]) => x >= 0 && x <= 2.4 && y >= 0 && y <= 1));
    assert.ok(area(rail.outline) > 0);
  }
  const legs = parts.filter(p => p.kind === 'leg');
  for (const leg of legs) {
    assert.ok(leg.center[0] > 0 && leg.center[0] < 2.4 && leg.center[1] > 0 && leg.center[1] < 1);
    assert.deepEqual(leg.size, [.075, .075]);
    assert.equal(leg.z1, parts.find(p => p.kind === 'top').z0, 'inset legs reach the tabletop');
  }
  assert.equal(Math.min(...parts.map(p => p.z0)), 0);
  assert.equal(Math.max(...parts.map(p => p.z1)), .75);
});

test('published furniture parts stay inside their traced footprint after the local-centre transform', () => {
  for (const { slug } of BLUEPRINT_MAPS) {
    const map = savedMap(slug);
    for (const floor of map.floors) {
      const content = detailContent(slug, floor);
      for (const item of content.furniture) {
        const xs = item.outline.map(([x]) => x), ys = item.outline.map(([, y]) => y);
        const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const center = outlineCenter(item.outline);
        const localBounds = [minX - center[0], maxX - center[0], minY - center[1], maxY - center[1]];
        for (const part of furnitureParts(item.profile, item.outline, item.heightM, item.fanGrid)) {
          const points = part.outline ?? [part.center];
          for (const [x, y] of points) {
            const local = [x - center[0], y - center[1]];
            assert.ok(Number.isFinite(local[0]) && Number.isFinite(local[1]));
            const slack = part.size ? Math.max(...part.size) / 2 : 1e-6;
            assert.ok(local[0] >= localBounds[0] - slack && local[0] <= localBounds[1] + slack
              && local[1] >= localBounds[2] - slack && local[1] <= localBounds[3] + slack, [slug, floor.name, item.id, part.kind].join('/'));
          }
        }
        const parts = furnitureParts(item.profile, item.outline, item.heightM, item.fanGrid);
        if (item.profile !== 'block') assert.ok(parts.find(part => part.kind === 'top'), [slug, floor.name, item.id].join('/'));
        assert.equal(Math.max(...parts.map(part => part.z1)), item.heightM, [slug, floor.name, item.id].join('/'));
      }
    }
  }
});
