import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import './test-rotation-coverage.mjs';
import { furnitureParts, outlineCenter, propSurface, railParts } from '../src/aim/theater/details/build.ts';
import { suppressFloor } from '../src/aim/theater/details/filter.ts';
import { detailContent, detailSheet } from '../src/aim/theater/details/registry.ts';
import { interiorReference } from '../src/aim/theater/interiorReference.ts';
import { blueprintStairs, clearStairTreads, coastlineBalcony, stairBlocks, stairOpenings } from '../src/aim/theater/mapSurfaces.ts';

import { Raycaster, Mesh, MeshBasicMaterial, DoubleSide, Vector3, Vector2, Shape, ShapeUtils, ExtrudeGeometry } from 'three';
import { sheetHatches } from '../src/aim/theater/sheetHatches.ts';
import { slabGeometry } from '../src/aim/theater/slabGeometry.ts';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';
import { buildRecapRound } from '../src/roundRecap/model.ts';
import { automaticOpenings, hatchEstimates, crossingEstimates, openingExtent, passageCount, restoreMarks, splitPanels, visibleChanges, wallDistance } from '../src/roundRecap/destruction.ts';

const savedMap = name => JSON.parse(readFileSync(new URL(`../../research/map3d/${name}.json`, import.meta.url), 'utf8'));

test('only the eight reviewed keys lose their spurious wall and hatch samples', () => {
  for (const [slug, counts] of [['hereford',[7,7,7,7,7]], ['fortress',[0,0,0]], ['nighthaven',[0,0,0,0]], ['closequarter',[0,0]]]) {
    // Nighthaven's roof key is already gone from the published data: the passages tidy drops roof terrain and the key.
    for (const floor of savedMap(slug).floors) {
      const masks = detailContent(slug, floor)?.suppress.map(item => item.outline) ?? [];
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

test('joined stairs cover exactly the same cells at the same elevations on every saved flight', t => {
  let cells = 0, total = 0, flights = 0;
  for (const file of readdirSync(new URL('../../research/map3d/stairs/', import.meta.url)).filter(f => f.endsWith('.json'))) {
    const slug = file.slice(0,-5);
    const map = { ...savedMap(slug), stairs: savedMap('stairs/' + slug) };
    for (const stair of blueprintStairs(map)) {
      const { columns, cell } = stair;
      const blocks = stairBlocks(stair);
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
  t.diagnostic([flights, cells, total].join(' / '));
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
const scene = { registration: { status: 'fitted' }, floors: [{ name: '1F', walls: [soft], zBase: 0, zBand: [-1,1] }] };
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

test('manual marks require an exact current soft span, valid shape and round time', () => {
  const mark = { ...crossingEstimates(scene, round)[0], source: 'marked' };
  const raw = JSON.parse(JSON.stringify([mark]))[0];
  const restored = restoreMarks(scene, 2, [raw, null, {...raw, time: 3}, {...raw, along:-1}, {...raw, kind:'bad'},
    {...raw, source:'crossings'}, {...raw, floor:'B'}, {...raw, wall:{...raw.wall,b:[4.1,0]}}]);
  assert.deepEqual(restored, [mark]);
  assert.equal(restored[0].wall, soft);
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
