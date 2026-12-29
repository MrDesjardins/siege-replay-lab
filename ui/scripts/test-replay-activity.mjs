import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activityAt, activityHint, activityIndex, activityJump, annotationKey, candidateBasisTitle, candidateCue, candidateInWindow, candidateLabel, candidateView, CANDIDATE_SECONDS, CUE_PIXELS, FLASH_SECONDS, filterCandidates, gadgetLabel, HISTORY_PIXELS, effectAt, placeCue, replayActivity, readEffects, seekActivity, shotFade, unsupportedNotice, shotDirection, shotLength, shotTarget, DEFAULT_SHOT_METRES, FACING_METRES, MUZZLE_HEIGHT, MUZZLE_REACH } from '../src/lib/replayActivity.ts';
import { eliminationPoint, nativeEventLocation, projectBounds } from '../src/lib/nativeTracks.ts';
import { handReviewedPlan, reviewedPlan, roomAt } from '../src/aim/theater/reviewedPlan.ts';
import { suppressFloor } from '../src/aim/theater/details/filter.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { buildRecapRound } from '../src/roundRecap/model.ts';
import { gadgetCallout, gadgetIcon } from '../src/lib/gadgetIcons.ts';

const floors = [{ name:'1F', zMin:0, zMax:4 }, { name:'2F', zMin:4, zMax:8 }];
const drop = {fromT:1, t:1.1, rounds:1, timeBasis:'group_tick'};
const tracks = {a:[[1,0,0,3,0],[1.2,2,0,3,0],[2,3,0,3,0]]};
const entity = {owner:'a',ownerBasis:'prefix',shots:[drop]};
const candidate = {time:3,operator:'Ace',label:'SELMA?',x:2,y:2,z:3};
const native = {number:1,players:[],events:[],tracks, durationSeconds:15,
  ammo:{weapons:[entity]}, shotPositions:[{owner:'a',time:1.1,x:1,y:0,z:3}],
  gadgetCandidates:[candidate],
  gadgets:[{owner:'a',track:[[1,0,0,5,null],[1.5,1,0,5,null],[2,1,0,5,null],[2.5,1,0,5,null]],
    observedTrack:[[1,0,0,5,null],[1.5,1,0,5,null],[5,2,0,5,null]]}]};
const round = buildRecapRound({number:1},native);

test('activity search combines floor, operator and gadget without depending on accents or punctuation', () => {
  const fire = { ...candidate, label:'Volcán?', operator:'Goyo', z:5 };
  const disk = { ...candidate, label:'Mag-NET?', operator:'Wamai' };
  const rows = [candidate, fire, disk];
  assert.deepEqual(filterCandidates(rows,floors,'  '), rows);
  assert.deepEqual(filterCandidates(rows,floors,'volcan GOYO 2f'), [fire]);
  assert.deepEqual(filterCandidates(rows,floors,'magnet'), [disk]);
  assert.deepEqual(filterCandidates(rows,floors,'1f ace'), [candidate]);
  assert.deepEqual(filterCandidates(rows,floors,'2F ace'), []);
});

test('gadget callouts clear a player, avoid a previous icon and flip at the right edge', () => {
  const occupied = [{ x:145, y:145, w:30, h:30 }];
  const first = gadgetCallout(160,160,120,364,318,occupied);
  assert.equal(first.cx,160);
  assert.ok(first.box.y + first.box.h < 145);
  const next = gadgetCallout(160,160,0,364,318,[...occupied,first.box]);
  assert.ok(next.box.y > 175);
  assert.equal(gadgetCallout(333,160,130,364,318,[]).side,-1);
  const dense = gadgetCallout(10,10,130,100,80,[{x:0,y:0,w:100,h:80}]);
  assert.deepEqual([dense.cx,dense.cy,dense.side],[10,10,0]);
});

test('a jump centers a final-frame point outside the destination player footprint', () => {
  const point = { ...candidate, x: 60, y: -25, time: .245 };
  const model = buildRecapRound({number:1}, {...native, durationSeconds: .245, gadgetCandidates: [point]});
  const active = activityAt(replayActivity(model), model.duration, floors, '1F').candidates;
  assert.equal(active.length, 1);
  const projection = projectBounds({x:[0,10],y:[0,10]},640,360,38);
  assert.ok(projection.px(point.x) > 640 && projection.py(point.y) > 360);
  const view = candidateView(active[0], projection, 640, 360);
  assert.equal(projection.px(point.x) + view.dx, 320);
  assert.equal(projection.py(point.y) + view.dy, 180);
  assert.deepEqual(active[0], {...point, index:0, held:false});
});

test('cross-floor Activity seeks pause at the candidate before replacing the route', () => {
  for (const combined of [true, false]) {
    let floor = '2F', time = 1, playing = true, jumps = 0;
    const controls = {
      onPlaying(value) { playing = value; },
      onTime(value) { if (floor === '2F') time = value; },
      onFloor(value) { floor = value; },
    };
    if (combined) controls.onEventBack = (value, nextFloor) => {
      jumps++;
      controls.onPlaying(false);
      controls.onTime(value);
      controls.onFloor(nextFloor);
    };
    seekActivity(candidate.time, '1F', controls);
    assert.deepEqual([time, floor, playing, jumps], [3, '1F', false, Number(combined)]);
    assert.equal(activityAt(replayActivity(round), time, floors, floor).candidates.length, 1);
  }
});

test('pulses follow elapsed time and floor, restoring exactly on rewind', () => {
  const data = replayActivity(round);
  const at = (time,floor='1F') => activityAt(data,time,floors,floor);
  assert.equal(at(1.09).shots.length,0);
  assert.equal(at(1.1,'2F').shots.length,0);
  assert.equal(at(1.1).gadgets.length,0);
  const hit = at(1.2);
  assert.equal(hit.shots.length,1);
  assert.ok(Math.abs(hit.shots[0].x-1)<1e-8);
  assert.equal(at(1.1+FLASH_SECONDS+.01).shots.length,0);
  assert.deepEqual(at(1.2),hit);
  assert.equal(at(null).shots.length,0);
});

test('activity cannot fall back to resampled tracks or emit a post-death pulse', () => {
  const legacy = replayActivity(buildRecapRound({number:1},{...native,shotPositions:undefined,
    gadgets:native.gadgets.map(g => ({...g,observedTrack:undefined}))}));
  assert.deepEqual(legacy.flashes,[]);
  assert.deepEqual(legacy.tracks,[]);
  assert.deepEqual(replayActivity({...round,deaths:new Map([['a',1.09]])}).flashes,[]);
});

test('a drone that stops writing poses stays at its last one, marked as held, and never appears early or in between', () => {
  const data = replayActivity(round);
  const at = t => activityAt(data,t,floors,'2F').gadgets;
  assert.deepEqual(at(.99),[]);
  assert.deepEqual([at(1.25)[0].x,at(1.25)[0].held],[.5,false]);
  // Samples at 1.5 s (x=1) and 5 s (x=2): the gap holds x=1 and says since when.
  for (const t of [1.51,2,4.99]) {
    const [gadget] = at(t);
    assert.deepEqual([gadget.x,gadget.held,gadget.time],[1,true,1.5]);
  }
  assert.deepEqual([at(5)[0].x,at(5)[0].held],[2,false]);
  assert.deepEqual([at(14)[0].x,at(14)[0].held,at(14)[0].time],[2,true,5]);
  assert.deepEqual(activityAt(data,14,floors,'1F').gadgets,[]);
  assert.equal(gadgetLabel('a'),'a · drone?');
  assert.match(activityHint,/does not say when a drone is destroyed or picked up/);
});

test('a throw shows for two seconds on its own floor, then leaves quiet history', () => {
  const data = replayActivity(round);
  const at = (t,floor='1F') => activityAt(data,t,floors,floor).candidates;
  assert.deepEqual(at(2.99),[]);
  assert.deepEqual(at(3).map(c => [c.operator,c.label,c.index,c.held]),[['Ace','SELMA?',0,false]]);
  assert.deepEqual(at(3+CANDIDATE_SECONDS-.01).map(c => [c.index,c.held]),[[0,false]]);
  assert.deepEqual(at(3+CANDIDATE_SECONDS).map(c => [c.index,c.held]),[[0,true]]);
  assert.deepEqual(at(4,'2F'),[]);
  assert.equal(candidateLabel(candidate),'Ace · SELMA?');
  const headerRole = { ...candidate, basis:'header role' };
  assert.equal(candidateLabel(headerRole),'Ace · SELMA? *');
  assert.match(candidateBasisTitle(headerRole) ?? '', /header role/);
  assert.equal(candidateBasisTitle(candidate), undefined);
  assert.match(activityHint, /A \* at the end of a gadget label/);
  const fractional = replayActivity({...round,gadgetCandidates:[{...candidate,time:2.1}]});
  assert.deepEqual(activityAt(fractional,2.1+CANDIDATE_SECONDS,floors,'1F').candidates.map(c => [c.index,c.held]),[[0,true]]);
});

test('every known type has a distinct icon and every observation leaves quiet history', () => {
  const placements = ['Claymore?', 'EDD?', 'Volcán?', 'Jammer?', 'Battery?', 'ADS?', 'Banshee?'];
  const throws = ['SELMA?', 'Mag-NET?', 'Kiba?', 'Razorbloom?', 'Grzmot?', 'Gu?', 'Electroclaw?',
    'Mine?', 'Gas?', 'Frag?', 'Flash?', 'Smoke?', 'Nitro?'];
  const labels = [...placements, ...throws, 'Unknown?'];
  const paths = labels.map(label => gadgetIcon(label).path);
  assert.equal(new Set(paths).size, labels.length);
  const data = replayActivity({...round, gadgetCandidates:labels.map(label => ({...candidate,label}))});
  const at = t => activityAt(data,t,floors,'1F').candidates;
  assert.equal(at(3).length, labels.length);
  assert.ok(at(4.99).every(c => !c.held));
  assert.deepEqual(at(5).map(c => c.label), labels);
  assert.ok(at(5).every(c => c.held));
  assert.deepEqual(at(round.duration), at(5));
  assert.deepEqual(at(round.duration + .01), []);
});

test('placement history keeps independent positions, stable indices and the original observation time on rewind', () => {
  const a = {...candidate, label:'Claymore?', operator:'Hibana'};
  const b = {...a, x:9, time:7};
  const data = replayActivity({...round, gadgetCandidates:[b, {...candidate,time:1,z:6}, a]});
  const at = (t,floor='1F') => activityAt(data,t,floors,floor).candidates;
  assert.deepEqual(at(12), [{...a,index:1,held:true},{...b,index:2,held:true}]);
  assert.deepEqual(at(12,'2F'), [{...candidate,time:1,z:6,index:0,held:true}]);
  assert.deepEqual(at(7), [{...a,index:1,held:true},{...b,index:2,held:false}]);
  assert.deepEqual(at(3), [{...a,index:1,held:false}]);
  assert.deepEqual(at(2.99), []);
  assert.deepEqual(at(null), []);
  assert.equal(at(6)[0].time, 3);
});

test('invalid or out-of-round candidates are dropped and an old payload has none', () => {
  const bad = {...native,gadgetCandidates:[
    candidate,
    {...candidate,time:NaN},
    {...candidate,time:16},
    {...candidate,time:-1,x:NaN},
    {...candidate,label:''},
    {...candidate,label:'SELMA'},
    {...candidate,operator:' '},
    null,
  ]};
  assert.deepEqual(replayActivity(buildRecapRound({number:1},bad)).candidates,[candidate]);
  assert.deepEqual(replayActivity(buildRecapRound({number:1},{...native,gadgetCandidates:undefined})).candidates,[]);
});

test('a gadget keeps its own track number when the floor filter hides an earlier one', () => {
  const two = {...native,gadgets:[...native.gadgets,{owner:'b',track:[],observedTrack:[[1,7,0,2,null],[1.5,8,0,2,null]]}]};
  const data = replayActivity(buildRecapRound({number:1},two));
  assert.deepEqual(activityAt(data,3,floors,'1F').gadgets.map(g => [g.owner,g.track]),[['b',1]]);
  assert.deepEqual(activityAt(data,3,floors,null).gadgets.map(g => g.track),[0,1]);
});

test('marked smoke is scoped to the file revision and visible only during its interval', () => {
  const mark = {kind:'smoke',start:1,duration:5,floor:'1F',x:1,y:2};
  const key = annotationKey('effect','match',1,'map','revision');
  const map = {registration:{status:'fitted'}, floors:[{name:'1F',zBand:[0,4]}]};
  const storage = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:k => k === key ? JSON.stringify([mark,{...mark,duration:0},{...mark,floor:'2F'},{...mark,x:null}]) : null,
  }});
  try {
    assert.deepEqual(readEffects(key,map,10),[mark]);
    assert.deepEqual(readEffects(annotationKey('effect','match',1,'map','other'),map,10),[]);
    assert.equal(effectAt(mark,.99),null);
    assert.ok(effectAt(mark,2).size > effectAt(mark,1).size);
    assert.equal(effectAt(mark,6),null);
  } finally {
    if (storage) Object.defineProperty(globalThis,'sessionStorage',storage);
    else delete globalThis.sessionStorage;
  }
});

test('marked effects migrate legacy Kanal floors once and keep current-schema floors', () => {
  const map = { map:'kanal', registration:{status:'fitted'}, floors:[
    {name:'B',zBand:[-5,-1]}, {name:'B1',zBand:[-1,2]}, {name:'1F',zBand:[2,5]},
    {name:'2F',zBand:[5,9]}, {name:'Roof',zBand:[9,12]},
  ]};
  const key = annotationKey('effect','match',1,'kanal','revision');
  const legacy = [
    {kind:'smoke',start:1,duration:5,floor:'1F',x:1,y:2},
    {kind:'gadget',start:2,duration:5,floor:'2F',x:1,y:2},
    {kind:'smoke',start:3,duration:5,floor:'3F',x:1,y:2},
  ];
  const current = [
    {kind:'smoke',start:1,duration:5,floor:'B1',x:1,y:2,floorSchema:2},
    {kind:'smoke',start:2,duration:5,floor:'1F',x:1,y:2,floorSchema:2},
    {kind:'smoke',start:3,duration:5,floor:'2F',x:1,y:2,floorSchema:2},
  ];
  const storage = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  const read = value => {
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
      getItem:k => k === key ? JSON.stringify(value) : null,
    }});
    return readEffects(key,map,10);
  };
  try {
    const migrated = read(legacy);
    assert.deepEqual(migrated.map(e => e.floor), ['B1','1F','2F']);
    assert.ok(migrated.every(e => e.floorSchema === 2));
    assert.deepEqual(read(legacy), migrated, 'reading the same legacy record twice gives the same result');
    assert.deepEqual(read(JSON.parse(JSON.stringify(migrated))).map(e => e.floor), ['B1','1F','2F']);
    assert.deepEqual(read(current).map(e => e.floor), ['B1','1F','2F']);
  } finally {
    if (storage) Object.defineProperty(globalThis,'sessionStorage',storage);
    else delete globalThis.sessionStorage;
  }
});

test('Kafe Cooking retains its partitions without sealing Bakery, Prep or Service routes', () => {
  const map = saved('kafe'), floor = map.floors[0];
  const plan = reviewedPlan(map, floor, floor);
  const [o,r,,b] = floor.imageCorners;
  const wallAt = (u,v) => plan.walls.find(w => {
    const [x,y] = o.map((c,i) => c+(r[i]-c)*u/1600+(b[i]-c)*v/900);
    return [x,y].every((p,i) => p >= Math.min(w.a[i],w.b[i])-.18 && p <= Math.max(w.a[i],w.b[i])+.18);
  })?.kind;
  assert.equal(wallAt(990,486),'breakable');
  assert.equal(wallAt(1018,516),'breakable');
  assert.equal(wallAt(960,530),'solid');
  for (const p of [[960,512],[974,548],[1018,541],[1027,498]]) assert.equal(wallAt(...p),undefined);
  assert.deepEqual(reviewedPlan(map,floor,plan).walls,plan.walls);
});

test('Kafe shows the VIP and Cigar partitions while keeping their gaps open', () => {
  const map = saved('kafe');
  for (const [level, walls, gaps] of [
    ['1F', [[1104.5, 508], [1104.5, 540]], [[1104.5, 523]]],
    ['3F', [[1026, 457], [1036, 500], [1024, 512], [1119, 518], [1119, 549]],
      [[968, 496], [1042, 457], [1119, 534]]],
  ]) {
    const floor = map.floors.find(f => f.name === level);
    const [o, r, , b] = floor.imageCorners;
    const plan = reviewedPlan(map, floor, floor);
    const hasSolid = ([u, v]) => {
      const point = o.map((c, i) => c + (r[i]-c)*u/1600 + (b[i]-c)*v/900);
      return plan.walls.some(w => w.kind === 'solid' && point.every((p, i) =>
        p >= Math.min(w.a[i], w.b[i]) - .2 && p <= Math.max(w.a[i], w.b[i]) + .2));
    };
    for (const point of walls) assert.ok(hasSolid(point), `${level} missing wall at ${point}`);
    for (const point of gaps) assert.ok(!hasSolid(point), `${level} closed gap at ${point}`);
  }
});

test('two-plan additions survive display filtering and verified paths through false walls stay clear', () => {
  const cases = [
    ['kafe', '1F', 1104.5, 492, 'breakable'],
    ['kafe', '2F', 992.5, 443, 'solid'],
    ['fortress', '2F', 1020, 526.5, 'solid'],
    ['fortress', '2F', 930, 457.5, 'solid'],
    ['oregon', '1F', 1003, 648.5, 'breakable'],
    ['consulate', '1F', 931.5, 558, 'breakable'],
    ['villa', '1F', 1074, 419.5, 'breakable'],
    ['villa', '1F', 1147.5, 232, 'breakable'],
    ['villa', '2F', 1087, 269.5, 'breakable'],
    ['clubhouse', '2F', 702, 383.5, undefined],
    ['clubhouse', '2F', 1141, 555.9, undefined],
    ['nighthaven', '2F', 981.5, 365, undefined],
  ];
  for (const [slug, level, u, v, kind] of cases) {
    const map = saved(slug);
    const floor = map.floors.find(f => f.name === level);
    const [o, r, , b] = floor.imageCorners;
    const point = o.map((n, i) => n + (r[i]-n)*u/1600 + (b[i]-n)*v/900);
    const masks = detailContent(slug, floor).suppress.map(m => m.outline);
    const plan = reviewedPlan(map, floor, suppressFloor(floor, masks));
    const match = plan.walls.find(w => point.every((p, i) =>
      p >= Math.min(w.a[i], w.b[i]) - .05 && p <= Math.max(w.a[i], w.b[i]) + .05));
    assert.equal(match?.kind, kind, `${slug}/${level} at ${u},${v}`);
  }
});

test('reviewed Coastline and Outback doorways have no parallel solid backing spans', () => {
  // Coastline's backing stroke is removed for display, Outback's by the published openings;
  // either way nothing solid may cross the doorway.
  for (const [slug, level, from, to] of [['coastline', '1F', [866,596], [866,607]], ['outback', '2F', [1018,519], [1030,519]]]) {
    const map = saved(slug);
    const floor = map.floors.find(f => f.name === level);
    const [o, r, , b] = floor.imageCorners;
    const at = ([u, v]) => o.map((c, i) => c + (r[i]-c)*u/1600 + (b[i]-c)*v/900);
    const [p, q] = [at(from), at(to)];
    const side = ([x,y], [u,v], [s,t]) => (u-x)*(t-y) - (v-y)*(s-x);
    const shown = reviewedPlan(map, floor, floor);
    assert.ok(!shown.walls.some(w => w.kind === 'solid' && side(w.a,w.b,p)*side(w.a,w.b,q) < 0 && side(p,q,w.a)*side(p,q,w.b) < 0),
      `${slug} ${level}`);
  }
});

test('an explicitly missing killer or victim position does not become a held or interpolated point', () => {
  const event = {type:'kill', t:1.1, timestampSource:'packet', killer:'a', victim:'a', killerPos:null, victimPos:null};
  assert.equal(eliminationPoint(native,event,'killer',floors),null);
  assert.equal(nativeEventLocation(native,event,floors),null);
  assert.equal(eliminationPoint(native,{...event,killerPos:undefined},'killer',floors).floor,'1F');
});

test('Nighthaven R3 disputed solid spans are guides, with the adjoining geometry intact', () => {
  const map = saved('nighthaven');
  const floor = map.floors.find(f => f.name === '1F');
  const shown = handReviewedPlan(map, floor, floor);
  const crosses = ({ a, b }, from, to) => {
    const side = ([x,y], [u,v], [p,q]) => (u-x)*(q-y) - (v-y)*(p-x);
    return side(a,b,from)*side(a,b,to) < 0 && side(from,to,a)*side(from,to,b) < 0;
  };
  const [origin, right, , bottom] = floor.imageCorners;
  const project = (x, y) => origin.map((o, i) => o + (right[i]-o)*x/1600 + (bottom[i]-o)*y/900);
  // The observed return step at 127.920–127.954 s, projected onto the sheet.
  const returnStep = [project(981.77,345.2), project(981.31,345.2)];
  assert.equal(shown.uncertain.length, 2);
  const returnedThrough = shown.uncertain.find(w => crosses(w, ...returnStep));
  assert.ok(returnedThrough);
  assert.ok(!shown.walls.some(w => w.kind === 'solid' && crosses(w, ...returnStep)));
  assert.deepEqual(shown.walls, floor.walls.filter((_, i) => i !== 30 && i !== 47));
  assert.deepEqual(shown.windows, floor.windows);
  assert.deepEqual(shown.passages, []);
  const reversed = { ...floor, walls: floor.walls.map(w => ({ ...w, a: w.b, b: w.a })) };
  assert.equal(handReviewedPlan(map, reversed, reversed).uncertain.length, 2);
  // The sheet review on top keeps the guides and puts no solid wall back across the step.
  const drawn = reviewedPlan(map, floor, floor);
  assert.deepEqual(drawn.uncertain, shown.uncertain);
  assert.ok(!drawn.walls.some(w => w.kind === 'solid' && crosses(w, ...returnStep)));
  const upper = map.floors.find(f => f.name === '2F');
  assert.deepEqual(handReviewedPlan(map, upper, upper).uncertain, []);
});

const saved = slug => JSON.parse(readFileSync(new URL('../../research/map3d/'+slug+'.json',import.meta.url)));
test('Lair, Outback and Coastline keep doorways open and scope low edges to their own floor', () => {
  for (const [slug, counts] of [['lair',[5,1,7,0]],['outback',[4,12,0]],['coastline',[8,2,0]]]) {
    const map = saved(slug);
    for (const [i,f] of map.floors.entries()) {
      const shown = handReviewedPlan(map,f,f);
      assert.equal(f.windows.length - shown.windows.length, counts[i], slug + f.name);
      if (slug === 'lair' && f.name === '2F') {
        assert.ok(!shown.windows.includes(f.windows[5]), 'level crossings at (1010,551) in three league matches');
      }
      assert.equal(shown.rails.length,slug==='outback' && i===1 ? 2 : 0);
      assert.equal(shown.sills.length,slug==='coastline' && i===0 ? 1 : 0);
      assert.deepEqual(shown.walls.filter(w=>w.kind==='breakable'),f.walls.filter(w=>w.kind==='breakable'));
    }
  }
});

test('reported corridor, edge, and Outback elevation agree across views without moving samples', () => {
  const map = saved('coastline');
  assert.equal(roomAt(map,'1F',50.89,49.12),'Courtyard corridor');
  assert.equal(roomAt(map,'1F',46.49,47.45),'Courtyard corridor edge');
  assert.equal(roomAt(map,'1F',0,0),null);
  assert.equal(roomAt({...map,registration:{status:'approximate'}},'1F',50.89,49.12),null);
  const outback = saved('outback');
  assert.equal(roomAt(outback,'2F',47.57,32.78),'Laundry / Piano');
  const steps = saved('stairs/outback');
  assert.equal(steps.flights.length,5);
  assert.ok(steps.flights.every(f => f.from===0 && f.to===1 && f.evidence.climbs>=2));
});

test('a shot faces its recorded heading, or has no direction when none was recorded', () => {
  const at = heading => activityAt(replayActivity({...round,shotPositions:[{...native.shotPositions[0],heading}]}),1.2,floors,'1F').shots[0];
  assert.ok(Math.abs(at(90).heading-Math.PI/2)<1e-9);
  assert.equal(at(0).heading,0);
  assert.equal(at(null).heading,null);
  assert.equal(at(undefined).heading,null);
  assert.equal(shotFade(at(0),1.1),1);
  assert.ok(shotFade(at(0),1.1+FLASH_SECONDS)<1e-9);
});

test('an unchecked game build says what is missing', () => {
  assert.equal(unsupportedNotice({build:'1',unsupportedFields:[]}),null);
  assert.equal(unsupportedNotice({}),null);
  assert.match(unsupportedNotice({build:'10099999',unsupportedFields:['ammo','health','pitch','stance']}),
    /game build 10099999\. The app can't read shots and ammo, HP, up\/down aim and stance/);
  assert.match(unsupportedNotice({build:'2',unsupportedFields:['stance']}),/can't read stance from/);
});

test('a fresh 3D cue is larger and brighter for two seconds, then placement history stays quieter', () => {
  const start = candidateCue(0);
  const late = candidateCue(CANDIDATE_SECONDS - .01);
  const history = candidateCue(CANDIDATE_SECONDS);
  assert.deepEqual([start.held, start.iconPixels], [false, CUE_PIXELS]);
  assert.ok(start.emphasis > late.emphasis && late.emphasis > 1);
  assert.ok(start.ringOpacity > late.ringOpacity && late.ringOpacity > history.ringOpacity);
  assert.ok(start.ringScale < late.ringScale);
  assert.deepEqual([history.held, history.iconPixels, history.emphasis], [true, HISTORY_PIXELS, 1]);
  assert.equal(candidateCue(Infinity).held, true);
});

test('the 3D activity index carries floor, time and encounter-window state for every candidate', () => {
  const early = { ...candidate, time: 1, z: 1 };
  const later = { ...candidate, time: 5, z: 5 };
  const window = { t0: 2, t1: 4 };
  const rows = activityIndex([early, later], floors, window);
  assert.deepEqual(rows.map(row => [row.index, row.time, row.floor, row.inWindow]), [[0, 1, '1F', false], [1, 5, '2F', false]]);
  assert.equal(candidateInWindow({ time: 2 }, window), true);
  assert.equal(candidateInWindow({ time: 4 }, window), true);
  assert.equal(candidateInWindow({ time: 4.01 }, window), false);
  assert.equal(candidateInWindow({ time: 100 }, null), true);
  const inside = activityJump({ time: 3, z: 5 }, floors, window);
  assert.deepEqual(inside, { ok: true, time: 3, floor: '2F' });
  const outside = activityJump(early, floors, window);
  assert.equal(outside.ok, false);
  assert.equal(outside.floor, '1F');
  assert.match(outside.reason, /outside this encounter's 2\.0.*4\.0 s playback window/);
  assert.equal(activityJump({ time: 1, z: 9 }, floors, null).floor, null);
});

test('fresh 3D cue placement offsets overlaps with a leader and refuses a full slot set', () => {
  const first = placeCue(100, 100, 30, []);
  assert.deepEqual(first, { x: 100, y: 100, dx: 0, dy: 0 });
  const second = placeCue(100, 100, 30, [{ x: 100, y: 100, radius: 30 }]);
  assert.ok(second && Math.hypot(second.x - 100, second.y - 100) >= 60);
  assert.ok(second.dx !== 0 || second.dy !== 0);
  const occupied = [{ x: 100, y: 100, radius: 30 }];
  let next = second;
  while (next) {
    occupied.push({ x: next.x, y: next.y, radius: 30 });
    next = placeCue(100, 100, 30, occupied);
  }
  assert.equal(next, null);
  assert.ok(occupied.length >= 5, 'several nearby slots are available before giving up');
  const bounds = { x0: 0, y0: 0, x1: 390, y1: 844 };
  const edge = placeCue(385, 100, 30, [{ x: 385, y: 100, radius: 30 }], bounds);
  assert.ok(edge && edge.x + 30 < 390 && edge.dx < 0, 'a displaced cue stays inside the viewport');
  assert.equal(placeCue(431, 100, 30, [], { x0: 0, y0: 0, x1: 390, y1: 844 }), null,
    'a fully offscreen cue cannot reserve a visible slot');
});

// Saved Kafe R1 (eca59340d997dd74, noSleep_rb6 → pummxl at 120.524 s): the
// shooter fired from the ground floor at a rappelling enemy on 3F.
const kafeShot = { owner: 'a', time: 119.854, x: -1.326, y: -18.264, z: 0, heading: 177.8, pitch: 25.9 };
const victimFoot = [-21.14, -17.36, 10.73];
const angleBetween = (u, v) => Math.acos(Math.max(-1, Math.min(1,
  (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v))))) * 180 / Math.PI;
const kafeRound = (shotExtra = {}, killExtra = {}) => ({
  ...replayActivity({
    players: [{ name: 'a' }, { name: 'v' }], duration: 200, deaths: new Map(),
    shotPositions: [{ ...kafeShot, ...shotExtra }],
    eliminations: [{ result: 'kill', actor: 'a', target: 'v', time: 120.524, targetPosition: victimFoot, ...killExtra }],
  }),
});

test('shot pitch passes through in radians, positive looking up, and a missing pitch stays unknown', () => {
  const shot = activityAt(kafeRound(), 119.9, [], null).shots[0];
  assert.ok(Math.abs(shot.pitch - 25.9 * Math.PI / 180) < 1e-9);
  assert.equal(activityAt(kafeRound({ pitch: null }), 119.9, [], null).shots[0].pitch, null);
  assert.equal(activityAt(kafeRound({ pitch: undefined }), 119.9, [], null).shots[0].pitch, null);
  assert.equal(activityAt(kafeRound({ pitch: Number.NaN }), 119.9, [], null).shots[0].pitch, null);
});

test('the 3D shot ray points at the victim within 3 degrees on the saved Kafe case', () => {
  const shot = activityAt(kafeRound(), 119.9, [], null).shots[0];
  assert.ok(shot.target, 'the kill of the same owner within a second is matched');
  const dir = shotDirection(shot.heading, shot.pitch);
  const muzzle = [shot.x, shot.y, shot.z + MUZZLE_HEIGHT];
  const toVictim = shot.target.map((v, i) => v - muzzle[i]);
  assert.ok(angleBetween(dir, toVictim) < 3, `ray is ${angleBetween(dir, toVictim)}° off the shooter→victim vector`);
  // The old level line passed several metres under a victim 20 m away.
  assert.ok(angleBetween(shotDirection(shot.heading, null), toVictim) > 20);
  // The line runs to the victim, not a default length.
  const { metres, headingOnly } = shotLength(shot);
  assert.equal(headingOnly, false);
  assert.ok(Math.abs(metres + MUZZLE_REACH - Math.hypot(...toVictim)) < 1e-9);
  const along = dir.map(v => v * (metres + MUZZLE_REACH));
  assert.ok(Math.hypot(...along.map((v, i) => v - toVictim[i])) < 1.5, 'the line ends within 1.5 m of centre mass');
});

test('a shot without pitch stays level and heading-only; an unmatched pitched shot gets the long default', () => {
  const level = activityAt(kafeRound({ pitch: null }), 119.9, [], null).shots[0];
  assert.deepEqual(shotDirection(level.heading, level.pitch)[2], 0);
  assert.deepEqual(shotLength(level), { metres: FACING_METRES, headingOnly: true });
  assert.equal(shotDirection(null, level.pitch), null);
  // A kill by someone else, too long afterwards, or off to the side is not this shot's target.
  for (const kill of [{ actor: 'b' }, { time: 125 }, { time: null }, { targetPosition: [10, 10, 0] }, { targetPosition: null }]) {
    const shot = activityAt(kafeRound({}, kill), 119.9, [], null).shots[0];
    assert.equal(shot.target, null, JSON.stringify(kill));
    assert.deepEqual(shotLength(shot), { metres: DEFAULT_SHOT_METRES, headingOnly: false });
  }
  // A kill just before the shot (packet jitter) still matches; one well before does not.
  assert.ok(activityAt(kafeRound({}, { time: 119.7 }), 119.9, [], null).shots[0].target);
  assert.equal(activityAt(kafeRound({}, { time: 119.4 }), 119.9, [], null).shots[0].target, null);
  assert.deepEqual(shotTarget({ ...kafeShot, heading: null }, [{ actor: 'a', time: 120, targetPosition: victimFoot }]), null);
});

test('a level kill and a pitch-down shot give consistent directions', () => {
  const up = shotDirection(0, Math.PI / 6), down = shotDirection(0, -Math.PI / 6);
  assert.ok(up[2] > 0 && down[2] < 0);
  assert.ok(Math.abs(Math.hypot(...up) - 1) < 1e-9);
  assert.ok(Math.abs(up[0] - Math.cos(Math.PI / 6)) < 1e-9);
});
