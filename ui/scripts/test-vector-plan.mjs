import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { planSvg, planView, replayPlan, vectorPlan } from '../src/lib/vectorPlan.ts';
import { automaticOpenings, chargePoint, pendingCharges, splitPanels, visibleChanges } from '../src/roundRecap/destruction.ts';
import { APPROXIMATE_SCALE, PLAN_HATCHES } from '../src/lib/planSheetData.ts';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { pointInPolygon } from '../src/aim/theater/details/filter.ts';
import { blueprintStairs, stairDisplayFades, upperStairTreads } from '../src/aim/theater/mapSurfaces.ts';
import { reviewedPlan } from '../src/aim/theater/reviewedPlan.ts';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { Line3, Vector3 } from 'three';

const load = path => JSON.parse(readFileSync(new URL(`../../research/map3d/${path}.json`, import.meta.url), 'utf8'));
const savedMap = (slug) => {
  const map = load(slug);
  try { map.stairs = load(`stairs/${slug}`); } catch { map.stairs = null; }
  return map;
};
/** Numbers of an SVG path, as plan-metre points. */
const points = d => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
const minX = shapes => Math.min(...shapes.flatMap(s => points(s.d).map(p => p[0])));

test('Chalet Wine Cellar shows the charge first, then a gap in plan and overhead 3D until rewind', () => {
  const map = savedMap('chalet'), plan = vectorPlan(map,0);
  const placed = 114.518754, end = 120.968464;
  const round = {
    duration:138.21, prepSeconds:45, deaths:new Map(),
    breachObjects:[{kind:'thermite', observedAt:placed, restAt:placed, endAt:end, x:8.39, y:-2.88, z:-2.227}],
    players:[{name:'A',track:[[137.28,8.79,-2.36,-3.7],[137.48,8.76,-2.98,-3.7],[137.68,8.98,-3.55,-3.7]]}],
  };
  const changes = automaticOpenings(map,round);
  assert.equal(changes.length,1);
  const [cut] = changes;
  assert.deepEqual(chargePoint(cut),[8.39,-2.95]);
  assert.equal(cut.action.crossings[0].toFixed(2),'137.47');
  const path = p => p.shapes.find(s => s.key === 'breakable').d;
  const intact = 'M6.62 2.95L10.39 2.95';
  const split = 'M6.62 2.95L7.39 2.95M9.39 2.95L10.39 2.95';
  for (const time of [placed-.01,placed,116,end-.001,end,137.47,round.duration,116,0]) {
    const open = time >= end;
    assert.equal(pendingCharges(changes,time).length,Number(time >= placed && !open));
    const active = visibleChanges(changes,time);
    const shown = replayPlan(plan,changes,time);
    assert.equal(path(shown),open ? path(plan).replace(intact,split) : path(plan));
    assert.ok(path(plan).includes(intact));
    const panels = splitPanels(cut.wall,2.1,active,true);
    assert.equal(panels.length,open ? 2 : 1);
    assert.equal(panels.some(p => p.wall.a[0] < 8.39 && p.wall.b[0] > 8.39),!open);
    assert.equal(splitPanels(cut.wall,2.1,active).some(p => p.bottom > 0),open);
  }
  assert.equal(replayPlan(plan,[{...cut,floor:'1F'}],130),plan);
  assert.equal(replayPlan(plan,[{...cut,kind:'activity'}],130),plan);
  assert.deepEqual(automaticOpenings(map,{...round,players:[]}),[]);
});

test('reviewed Oregon and Kafe gaps clear observed lanes and preserve both adjacent walls', () => {
  const gaps = [
    ['oregon','2F',[[963.5237,592.8],[963.5237,597.5]],[[963.5,582],[963.5,606]]],
    ['oregon','1F',[[822,573.5],[826.5,573.5],[830,573.5]],[[816,573.5],[834,573.5]]],
    ['kafe','1F',[[959.5325,467],[959.5325,475.8]],[[960,461],[960.5,484]]],
    ['kafe','2F',[[1028.0179,487],[1028.0179,497]],[[1028,481],[1028,501]]],
  ];
  for (const [slug,name,open,adjacent] of gaps) {
    const map = savedMap(slug), i = map.floors.findIndex(f => f.name === name), floor = map.floors[i];
    const project = sheetProjector(floor.imageCorners,{width:1600,height:900});
    const shown = reviewedPlan(map,floor,floor);
    const vector = ([x,y]) => new Vector3(x,y,0);
    const blocked = pixel => {
      const point = vector(project(pixel));
      return shown.walls.some(w => {
        const line = new Line3(vector(w.a),vector(w.b));
        const at = line.closestPointToPointParameter(point,false);
        return 0 <= at && at <= 1 && line.at(at,new Vector3()).distanceTo(point) <= w.thickness / 2;
      });
    };
    for (const pixel of open) assert.equal(blocked(pixel),false,`${slug}/${name} at ${pixel}`);
    for (const pixel of adjacent) assert.equal(blocked(pixel),true,`${slug}/${name} at ${pixel}`);
    assert.ok(shown.doorFrames.length);
    const shapes = vectorPlan(map,i).shapes;
    assert.ok(shapes.some(s => s.key === 'passages'));
    assert.ok(shapes.some(s => s.key === 'door-jambs'));
  }
});

test('the Nighthaven upper plan omits lower-floor walls and keeps only the landing approach', () => {
  const map = savedMap('nighthaven');
  const flights = blueprintStairs(map);
  const k = flights.findIndex(s => s.from === 1 && s.to === 2 && s.opening);
  assert.ok(k >= 0);
  const lower = vectorPlan(map, 1).shapes;
  const upper = vectorPlan(map, 2).shapes;
  const lowerTreads = lower.filter(s => s.key.startsWith(`tread-${k}-`));
  const upperTreads = upper.filter(s => s.key.startsWith(`tread-${k}-`));
  assert.ok(!upper.some(s => s.key === 'below' || s.key === `up-${k}`));
  assert.ok(upperTreads.length > 0 && upperTreads.length < lowerTreads.length);
  const [tl, tr, , bl] = map.floors[1].imageCorners;
  const marks = points(lower.find(s => s.key === `steps-${k}`).d);
  for (let i = 0; i < marks.length; i += 2) {
    const dx = marks[i + 1][0] - marks[i][0], dy = marks[i][1] - marks[i + 1][1];
    assert.ok([tr, bl].some(p => Math.abs(dx * (p[1] - tl[1]) - dy * (p[0] - tl[0])) / Math.hypot(p[0] - tl[0], p[1] - tl[1]) < .002));
  }
  const landing = upperStairTreads(flights[k], map.floors[2].zBase);
  assert.ok(landing.columns.every(c => c.top - c.bottom <= landing.rise + 1e-6));
  assert.equal(landing.treads, flights[k].treads);
  assert.deepEqual(stairDisplayFades(0, 1), [0, 1]);
  assert.deepEqual(stairDisplayFades(1, 0), [1, 0]);
  assert.deepEqual(stairDisplayFades(1, 1), [1, 0]);
});

test('Lair 2F reviewed doorways have jambs while extracted windows keep their double line', () => {
  const map = savedMap('lair');
  const shapes = vectorPlan(map, map.floors.findIndex(f => f.name === '2F')).shapes;
  const path = name => shapes.find(s => s.key === name)?.d;
  assert.ok(path('door-jambs') && path('passages') && path('windows'));
  assert.equal(path('window-core'), path('windows'));
  assert.notEqual(path('passages'), path('windows'));
});

test('the Nighthaven Lab stair draws on the recorded cells, which lie on the printed L', () => {
  const map = savedMap('nighthaven');
  const flight = map.stairs.flights.findIndex(f => f.from === 1 && f.to === 2 &&
    Math.abs(Math.min(...f.cells.map(c => c[0])) - 21.5) < 1 && Math.abs(Math.min(...f.cells.map(c => c[1])) + 19.25) < 1);
  assert.ok(flight >= 0);
  const raw = Math.min(...map.stairs.flights[flight].cells.filter(c => c[2] > map.floors[1].zBase + .1).map(c => c[0]))
    - map.stairs.cell / 2;
  const treads = vectorPlan(map, 1).shapes.filter(s => s.key.startsWith(`tread-${flight}-`));
  assert.ok(treads.length > 0);
  assert.ok(Math.abs(minX(treads) - raw) < .3, `${minX(treads)} vs ${raw}`);
});

const hatchesOf = plan => plan.shapes.filter(s => /^hatch-\d+$/.test(s.key));

test('hatches come from the printed checker squares, not the extracted furniture', () => {
  const map = savedMap('chalet');
  const printed = PLAN_HATCHES['chalet:2'];
  assert.ok(map.floors[1].hatches.length > printed.length, 'the published list still carries furniture');
  const drawn = hatchesOf(vectorPlan(map, 1));
  assert.equal(drawn.length, printed.length);
  const [tl, tr, , bl] = map.floors[1].imageCorners;
  const [u, v] = printed[0];
  const centre = [0, 1].map(i => tl[i] + (tr[i] - tl[i]) * u / 1600 + (bl[i] - tl[i]) * v / 900);
  const corners = points(drawn[0].d);
  assert.ok(Math.abs(corners.reduce((s, p) => s + p[0], 0) / 4 - centre[0]) < .05);
  assert.ok(Math.abs(corners.reduce((s, p) => s + p[1], 0) / 4 + centre[1]) < .05);
});

test('reviewed legend masks remove printed walls from the plan', () => {
  const map = savedMap('nighthaven');
  const index = map.floors.findIndex(f => detailContent('nighthaven', f)?.suppress.length);
  assert.ok(index >= 0);
  const masks = detailContent('nighthaven', map.floors[index]).suppress.map(item => item.outline);
  for (const shape of vectorPlan(map, index).shapes.filter(s => s.key === 'solid' || s.key === 'breakable' || /^hatch-\d+$/.test(s.key))) {
    for (const [x, y] of points(shape.d)) assert.ok(!masks.some(mask => pointInPolygon(mask, [x, -y])), shape.key);
  }
});

test('the Nighthaven plan marks only the round site\'s objectives', () => {
  const map = savedMap('nighthaven');
  const marks = site => vectorPlan(map, 1, { site }).shapes.filter(s => s.key.startsWith('objective-')).length;
  assert.equal(marks(null), 0);
  assert.equal(marks('1F Kitchen, 1F Cafeteria'), 2);
});

test('an unregistered map gets an estimated scale only where two sheet cues agree', () => {
  assert.ok(APPROXIMATE_SCALE.hereford > .15);
  assert.equal(APPROXIMATE_SCALE.closequarter, undefined);
  assert.match(planSvg(savedMap('closequarter'), 0), /Scale unknown/);
  assert.match(planSvg(savedMap('hereford'), 0), /from hatch symbols/);
  // Strokes are sized in real metres, so the 0.08 placeholder map draws them thinner than 1 m = 1 unit.
  const wall = vectorPlan(savedMap('hereford'), 0).shapes.find(s => s.key === 'solid');
  assert.ok(Math.abs(wall.width - .25 * .08 / APPROXIMATE_SCALE.hereford) < .005);
});

test('every floor of every map builds a finite, deterministic plan in the sheet frame', () => {
  for (const { slug } of BLUEPRINT_MAPS) {
    const map = savedMap(slug);
    map.floors.forEach((floor, index) => {
      const svg = planSvg(map, index);
      assert.ok(svg, `${slug} ${floor.name}`);
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/, `${slug} ${floor.name}`);
      assert.equal(svg, planSvg(structuredClone(map), index));
    });
  }
});

test('walls land on their sheet pixels, and only a fitted map claims a measured scale', () => {
  const map = savedMap('chalet');
  const svg = planSvg(map, 1);
  const [a, b, c, d, e, f] = svg.match(/matrix\(([^)]+)\)/)[1].split(' ').map(Number);
  const [tl, tr, , bl] = map.floors[1].imageCorners;
  for (const [world, pixel] of [[tl, [0, 0]], [tr, [1600, 0]], [bl, [0, 900]]]) {
    const [x, y] = [world[0], -world[1]];
    assert.ok(Math.hypot(a * x + c * y + e - pixel[0], b * x + d * y + f - pixel[1]) < .1);
  }
  assert.match(svg, />5 m</);
  // A small building is cropped to a 16:9 window in sheet pixels.
  const night = savedMap('nighthaven');
  const [vx, vy, vw, vh] = planView(night);
  assert.ok(vw < 1000 && Math.abs(vw / vh - 16 / 9) < .01);
  assert.match(planSvg(night, 1), new RegExp(`viewBox="${vx} ${vy} ${vw} ${vh}"`));
  const unregistered = planSvg(savedMap('closequarter'), 0);
  assert.match(unregistered, /Scale unknown/);
  assert.doesNotMatch(unregistered, />5 m</);
  assert.equal(vectorPlan(savedMap('closequarter'), 0).shapes.filter(s => s.key.startsWith('tread-')).length, 0);
});
