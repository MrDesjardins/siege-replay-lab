import assert from 'node:assert/strict';
import test from 'node:test';
import { activeSetupPair, exitSetupComparison, findSetups, manualSeekInterruptsPlayback, onSheet, pickSetupChoice, reconcileSetupComparison, sameSetup, setupComparisonReturn, setupCueRouteMatches, setupProjection, setupTargetForEvent } from '../src/lib/setupReview.ts';
import { readFileSync } from 'node:fs';

const floors = [{ name:'1F', zMin:0, zMax:3 }, { name:'2F', zMin:3, zMax:6 },
  { name:'Outside bands', zMin:-Infinity, zMax:Infinity }];
const event = { type:'kill', timestampSource:'packet', packetBracketed:true, t:139.272,
  victim:'V', victimPos:[0,0,1], victimPosT:138.652 };
const clay = { operator:'Hibana', label:'Claymore?', x:1.2, y:0, z:1, time:59.703 };
const round = { events:[event], players:[{operator:'Hibana'},{operator:'Kapkan'}], durationSeconds:180,
  tracks:{ V:[[138.6,0,0,1,0]] }, gadgetCandidates:[clay, {...clay,time:68.738,x:9}] };
const find = (r = {}, e = event) => findSetups({ ...round, events:[e], ...r }, e, floors, 'v1', 'v1');

test('Villa and Coastline distances use earlier observations on the event floor', () => {
  const [match] = find().choices;
  assert.equal(match.candidate, clay);
  assert.equal(match.distance, 1.2);
  assert.equal(match.age, event.t-clay.time);
  const edd = {...clay,operator:'Kapkan',label:'EDD?',x:2.94};
  assert.equal(find({gadgetCandidates:[edd]}).choices[0].distance, 2.94);
  for (const invalid of [{z:4},{x:5.001},{time:event.t},{time:-1},{time:NaN},{y:Infinity},
    {label:'SELMA?'},{label:'Mag-NET?'},{label:'Smoke?'},{label:'Other?'},{operator:'Absent'}])
    assert.equal(find({gadgetCandidates:[{...clay,...invalid}]}).count, 0);
});

test('ties sort by recency then source order and the five metre boundary is inclusive', () => {
  const list = [clay,{...clay,time:86},{...clay,time:86,x:-1.2},{...clay,x:3,y:4}];
  const result = find({gadgetCandidates:list});
  assert.equal(result.count,4);
  assert.deepEqual(result.choices.map(s=>s.candidate), [list[1],list[2],list[0]]);
  assert.match(find({gadgetCandidates:[]}).reason,/No earlier/);
});

test('a missing or stale event anchor cannot produce a suggestion', () => {
  for (const invalid of [{t:NaN},{type:'plant'},{timestampSource:'feed_clock'},{packetBracketed:false},
    {victimPos:null},{victimPos:[0,0,9]},{victimPosT:100},{victimPosT:140},{victimPos:[NaN,0,1]}])
    assert.equal(find({}, {...event,...invalid}).count,0);
  assert.equal(find({players:[]}).count,0);
  assert.equal(find({events:[{...event}]}).count,0);
  assert.equal(findSetups(round,event,floors,'v1','v2').count,0);
  assert.equal(findSetups(round,event,floors,undefined,undefined).count,0);
  assert.equal(find({tracks:{V:[[10,0,0,1,null]]}}, {...event,victimPos:undefined}).count,0);
});

test('held victim poses and candidates later than the event cannot seed a setup', () => {
  const heldFallback = {...event, victimPos:undefined, victimPosT:undefined};
  const heldTrack = { V:[[138.8,0,0,1,0,'held'],[139.4,0,0,1,0,'held']] };
  const rejected = find({tracks:heldTrack}, heldFallback);
  assert.equal(rejected.count,0);
  assert.equal(rejected.reason,'No timed position for this event.');
  const stampedHeld = find({tracks:{ V:[[137,0,0,1,0],[138.6,0,0,1,0,'held'],[139,0,0,1,0,'held']] }});
  assert.equal(stampedHeld.count,0);
  assert.equal(stampedHeld.reason,'No timed position for this event.');
  const fresh = find({tracks:{ V:[[138.6,0,0,1,0],[138.8,0,0,1,0]] }});
  assert.equal(fresh.count,1);
  // Saved Villa shape: an observed anchor, then rows held until the death.
  const heldUntilDeath = find({tracks:{ V:[[138.49,0,0,1,0],[138.652,0,0,1,0],[138.69,0,0,1,0,'held'],[139.09,0,0,1,0,'held']] }});
  assert.equal(heldUntilDeath.count,1);
  for (const time of [event.t, event.t + 0.01])
    assert.equal(find({gadgetCandidates:[{...clay,time}]}).count,0);
});

test('a partial roster with a known gadget operator still needs a timed victim', () => {
  const partial = {...event, victimPos:undefined, victimPosT:undefined};
  const result = find({players:[{operator:'Hibana'}], tracks:{}}, partial);
  assert.equal(result.count,0);
  assert.equal(result.reason,'No timed position for this event.');
});

test('an explicit victim position needs a supporting observed track row', () => {
  for (const override of [{tracks:{}}, {tracks:{}, victim:null}, {tracks:{V:[[137,0,0,1,0]]}},
    {tracks:{V:[[138.6,0,0,1,0,'held']]}}]) {
    const result = find(override);
    assert.equal(result.count,0);
    assert.equal(result.reason,'No timed position for this event.');
  }
  assert.equal(find({tracks:{V:[[138.6,0,0,1,0]]}}).count,1);
});

test('comparison fits both anchors with three metres to spare and handles mirrored sheets', () => {
  const [pair] = find().choices;
  for (const [w,h] of [[360,220],[1000,600]]) {
    const p = setupProjection(pair,w,h);
    for (const {x,y} of [pair.candidate,pair.point]) {
      assert.ok(p.px(x-3) >= 0 && p.px(x+3) <= w && p.py(y+3) >= 0 && p.py(y-3) <= h);
    }
    assert.ok(Math.abs(p.px(.6)-w/2)<.001);
  }
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
  assert.equal(onSheet(corners,pair.candidate),false);
  assert.equal(onSheet(corners.reverse(),pair.point),true);
  assert.equal(onSheet([],pair.point),false);
});

test('a manual seek exits comparison framing but keeps its saved return point', () => {
  const [pair] = find().choices;
  const view = { k: 1.4, dx: 20, dy: -10 };
  const state = { pair, start: 59.703, end: 139.272, time: 139.272, floor: '1F', view, fit: 'all', active: true };
  assert.equal(activeSetupPair(state, [pair], 80, '1F'), pair);
  assert.equal(activeSetupPair(state, [pair], 59.0, '1F'), null);
  assert.equal(activeSetupPair(state, [pair], 80, '2F'), null);
  const exited = exitSetupComparison(state);
  assert.equal(exited.active, false);
  assert.equal(activeSetupPair(exited, [pair], 80, '1F'), null);
  assert.deepEqual(setupComparisonReturn(exited), { time: 139.272, floor: '1F', view, fit: 'all' });
  assert.equal(exitSetupComparison(null), null);
});

test('an event change or hidden Activity keeps the saved return point', () => {
  const [pair] = find().choices;
  const view = { k: 1.4, dx: 20, dy: -10 };
  const state = { pair, start: 59.703, end: 139.272, time: 139.272, floor: '1F', view, fit: 'all', eventIndex: 12, active: true };
  assert.equal(reconcileSetupComparison(state, [pair]), state);
  const hidden = reconcileSetupComparison(state, undefined);
  assert.equal(hidden.active, false);
  assert.deepEqual(setupComparisonReturn(hidden), { time: 139.272, floor: '1F', view, fit: 'all' });
  assert.equal(reconcileSetupComparison(hidden, undefined), hidden);
  assert.equal(manualSeekInterruptsPlayback(false, false), false);
  assert.equal(manualSeekInterruptsPlayback(true, false), true);
  assert.equal(manualSeekInterruptsPlayback(false, true), true);
});

test('a Coaching finding starts from the nearest placement, a saved cue only from its exact one', () => {
  const second = {...clay,time:86,x:-2};
  const result = find({gadgetCandidates:[second,clay]});
  assert.equal(result.count,2);
  assert.equal(pickSetupChoice(result.choices,null), result.choices[0]);
  assert.equal(pickSetupChoice(result.choices,null).candidate, clay);
  assert.equal(pickSetupChoice(result.choices,second).candidate, second);
  assert.equal(pickSetupChoice(result.choices,{...second,x:-2.001}), null);
  assert.equal(pickSetupChoice(result.choices,{...clay,time:clay.time+1e-3}), null);
  assert.equal(pickSetupChoice([],null), null);
  assert.equal(pickSetupChoice([],clay), null);
});

test('recomputed map choices keep an active comparison and refresh its pair', () => {
  const [pair] = find().choices;
  const state = { pair, start: 59.703, end: 59.703, time: 139.272, floor: '1F', view: { k: 1, dx: 0, dy: 0 }, fit: 'floor', active: true };
  const refreshed = find({ gadgetCandidates: [{ ...clay }] }).choices[0];
  assert.notEqual(refreshed, pair);
  assert.equal(sameSetup(refreshed, pair), true);
  assert.equal(activeSetupPair(state, [refreshed], 59.703, '1F'), refreshed);
  const reconciled = reconcileSetupComparison(state, [refreshed]);
  assert.notEqual(reconciled, state);
  assert.equal(reconciled.active, true);
  assert.equal(reconciled.pair, refreshed);
  const changed = find({ gadgetCandidates: [{ ...clay, x: 1.5 }] }).choices[0];
  assert.equal(activeSetupPair(state, [changed], 59.703, '1F'), null);
  assert.equal(reconcileSetupComparison(state, [changed]).active, false);
});

test('only a timed feed kill or death can be the target of a Coaching rewind', () => {
  const kill = {...event,feedIndex:3};
  assert.deepEqual(setupTargetForEvent(kill), { eventIndex:3, eventT:139.272 });
  assert.deepEqual(setupTargetForEvent({...kill,type:'death',feedIndex:0}), { eventIndex:0, eventT:139.272 });
  for (const invalid of [null,undefined,{...kill,type:'plant'},{...kill,feedIndex:null},{...kill,feedIndex:undefined},
    {...kill,feedIndex:-1},{...kill,feedIndex:1.5},{...kill,t:NaN},{...kill,t:-1}])
    assert.equal(setupTargetForEvent(invalid), null);
});
test('co-located placements keep label and operator identity; old ambiguous cues are refused', () => {
  const other = { ...clay, operator: 'Kapkan', label: 'EDD?' };
  const result = find({ gadgetCandidates: [clay, other] });
  assert.equal(result.count, 2);
  assert.deepEqual(result.choices.map(choice => choice.candidate), [clay, other]);
  const at = { time: clay.time, x: clay.x, y: clay.y, z: clay.z };
  assert.equal(pickSetupChoice(result.choices, { ...at, label: 'Claymore?', operator: 'Hibana' }).candidate, clay);
  assert.equal(pickSetupChoice(result.choices, { ...at, label: 'EDD?', operator: 'Kapkan' }).candidate, other);
  assert.equal(pickSetupChoice(result.choices, { ...at, label: 'EDD?', operator: 'Hibana' }), null);
  assert.equal(pickSetupChoice(result.choices, at), null, 'an old spatial-only cue cannot choose between co-located placements');
  const ranked = find({ gadgetCandidates: [{ ...clay, x: .1 }, { ...clay, x: .2 }, clay, other] });
  assert.equal(ranked.choices.length, 3);
  assert.equal(pickSetupChoice(ranked.allChoices, at), null);
  assert.equal(pickSetupChoice(ranked.allChoices, { ...at, label: 'EDD?', operator: 'Kapkan' }).candidate, other);
  const single = find({ gadgetCandidates: [clay] }).choices;
  assert.equal(pickSetupChoice(single, at).candidate, clay);
});

test('a setup-cue seed only matches the route it opened', () => {
  const seed = { workspace: 'Replay', matchId: 'm1', round: 2, eventIndex: 12 };
  const link = (overrides = {}) => ({ matchId: 'm1', round: 2, workspace: null, eventIndex: 12, ...overrides });
  assert.equal(setupCueRouteMatches(seed, link()), true);
  assert.equal(setupCueRouteMatches(seed, link({ workspace: 'replay' })), true);
  assert.equal(setupCueRouteMatches(seed, null), false);
  for (const changed of [{ matchId: 'm2' }, { round: 3 }, { workspace: 'coaching' }, { workspace: 'recap' }, { recap: true }, { mapView: 'aim' }, { eventIndex: 13 }])
    assert.equal(setupCueRouteMatches(seed, link(changed)), false);
  const coaching = { ...seed, workspace: 'Coaching' };
  assert.equal(setupCueRouteMatches(coaching, link({ workspace: 'coaching' })), true);
  assert.equal(setupCueRouteMatches(coaching, link({ workspace: null })), false);
  assert.equal(setupCueRouteMatches(coaching, link({ workspace: 'replay' })), false);
});

// The same cases run against the Python port in test_death_patterns.py, which
// the cross-match death patterns use. Change one side, change both.
test('the shared eligibility fixture holds for every case', () => {
  const shared = JSON.parse(readFileSync(new URL('../../fixtures/setup_review_cases.json', import.meta.url), 'utf8'),
    (_key, value) => value === 'NaN' ? NaN : value === 'Infinity' ? Infinity : value === '-Infinity' ? -Infinity : value);
  assert.ok(shared.cases.length >= 30);
  for (const item of shared.cases) {
    const event = { ...shared.event, ...(item.event ?? {}) };
    for (const key of item.dropEventKeys ?? []) delete event[key];
    const subject = { ...shared.round, ...(item.round ?? {}), events: [event] };
    const result = findSetups(subject, event, shared.floors, 'v1', 'v1');
    const label = item.name;
    assert.equal(result.count, item.expect.count, label);
    if ('reason' in item.expect) assert.equal(result.reason, item.expect.reason, label);
    if (item.expect.times) assert.deepEqual(result.choices.map(choice => choice.candidate.time), item.expect.times, label);
    if (item.expect.distances)
      assert.deepEqual(result.choices.map(choice => Math.round(choice.distance * 1e6) / 1e6), item.expect.distances, label);
  }
});
