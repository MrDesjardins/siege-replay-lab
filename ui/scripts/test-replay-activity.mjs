import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activityAt, activityHint, annotationKey, FLASH_SECONDS, gadgetLabel, effectAt, replayActivity, readEffects, shotFade, unsupportedNotice } from '../src/lib/replayActivity.ts';
import { eliminationPoint, nativeEventLocation } from '../src/lib/nativeTracks.ts';
import { reviewedPlan, roomAt } from '../src/aim/theater/reviewedPlan.ts';
import { buildRecapRound } from '../src/roundRecap/model.ts';

const floors = [{ name:'1F', zMin:0, zMax:4 }, { name:'2F', zMin:4, zMax:8 }];
const drop = {fromT:1, t:1.1, rounds:1, timeBasis:'group_tick'};
const tracks = {a:[[1,0,0,3,0],[1.2,2,0,3,0],[2,3,0,3,0]]};
const entity = {owner:'a',ownerBasis:'prefix',shots:[drop]};
const native = {number:1,players:[],events:[],tracks, durationSeconds:15,
  ammo:{weapons:[entity]}, shotPositions:[{owner:'a',time:1.1,x:1,y:0,z:3}],
  gadgets:[{owner:'a',track:[[1,0,0,5,null],[1.5,1,0,5,null],[2,1,0,5,null],[2.5,1,0,5,null]],
    observedTrack:[[1,0,0,5,null],[1.5,1,0,5,null],[5,2,0,5,null]]}]};
const round = buildRecapRound({number:1},native);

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
  const shown = reviewedPlan(map, floor, floor);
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
  assert.equal(reviewedPlan(map, reversed, reversed).uncertain.length, 2);
  const upper = map.floors.find(f => f.name === '2F');
  assert.deepEqual(reviewedPlan(map, upper, upper).uncertain, []);
});

const saved = slug => JSON.parse(readFileSync(new URL('../../research/map3d/'+slug+'.json',import.meta.url)));
test('Lair, Outback and Coastline keep doorways open and scope low edges to their own floor', () => {
  for (const [slug, counts] of [['lair',[5,1,7,0]],['outback',[4,12,0]],['coastline',[8,2,0]]]) {
    const map = saved(slug);
    for (const [i,f] of map.floors.entries()) {
      const shown = reviewedPlan(map,f,f);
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
