import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { buildRecapRound } from '../src/roundRecap/model.ts';
import { automaticOpenings, chargePoint, pendingCharges, splitPanels, visibleChanges } from '../src/roundRecap/destruction.ts';
import { clockLabel, sampleAt } from '../src/lib/nativeTracks.ts';

import { deathPose, deathTime, floorAt, gapThreshold, sampleLivePose } from '../src/aim/theater/sample.ts';
import { blueprintStairs, visualFootZ } from '../src/aim/theater/mapSurfaces.ts';

const args = process.argv.slice(2);
const [sampledPath, fullPath, encounterPath, capturesPath] = args;
assert.ok(args.length === 2 || args.length === 4,
  'Pass the 5 Hz and full-rate round caches, optionally followed by the indexed encounter JSON and capture folder.');
const load = file => JSON.parse(readFileSync(file, 'utf8'));
// Player names of the saved round stay in the ignored local fixture.
const cast = load(new URL('../../out/render-quality/pilot-cast.json', import.meta.url));
const paths = [sampledPath, fullPath];
const map = load(new URL('../../research/map3d/chalet.json', import.meta.url));
map.stairs = load(new URL('../../research/map3d/stairs/chalet.json', import.meta.url));
const floors = map.floors.filter(floor => floor.zBand)
  .map(floor => ({ name: floor.name, zMin: floor.zBand[0], zMax: floor.zBand[1] }));
const evidence = paths.map((file, i) => {
  const cache = load(file);
  assert.equal(cache.provenance.matchId, '48e4a349-0714-4eb2-b94d-e9fb18da0988');
  assert.equal(cache.extractor, 'native_tracks/35');
  const native = cache.rounds.find(round => round.number === 9);
  assert.equal(String(native?.build), '10079330');
  const crossingTrack = native.tracks[cast.crossing];
  assert.equal(crossingTrack.length, i === 0 ? 458 : 2207);
  const rate = i === 0 ? '5hz' : 'full';
  const round = buildRecapRound({ number: 9 }, { ...native, trackRate: rate });
  const openings = automaticOpenings(map, round);
  const cut = openings.find(change => change.floor === 'B' && Math.abs(change.time - 120.968464) < 1e-6);
  assert.ok(cut?.action?.crossings.some(time => Math.abs(time - 137.47) < .025));
  const [x, y] = chargePoint(cut);
  const times = [116, cut.time - .001, cut.time + .001, 122, 137.47, 116];
  const frames = times.map(time => {
    const expectedOpen = time >= cut.time;
    const active = visibleChanges(openings, time);
    const charge = pendingCharges(openings, time).includes(cut);
    assert.equal(charge, !expectedOpen);
    const overhead = splitPanels(cut.wall, 2.1, active, true);
    const side = splitPanels(cut.wall, 2.1, active);
    assert.equal(overhead.length, expectedOpen ? 2 : 1);
    assert.equal(side.some(panel => panel.bottom > 0), expectedOpen);
    assert.equal(overhead.some(panel => panel.wall.a[0] < x && panel.wall.b[0] > x), !expectedOpen);
    const point = sampleAt(crossingTrack, time, floors);
    assert.ok(point, 'Crossing player position not present at planned time');
    return { time, feedLabel: clockLabel(time, round.plantTime), charge, open: active.includes(cut),
      raw: crossingTrack.reduce((a, b) => Math.abs(a[0] - time) < Math.abs(b[0] - time) ? a : b),
      point, jambs: overhead.map(panel => [panel.wall.a, panel.wall.b]) };
  });
  assert.deepEqual(frames[0], frames.at(-1));
  return { rate, build: native.build, source: cache.provenance.files.at(-1),
    sampleCount: crossingTrack.length, opening: { time: cut.time, point: [x, y], crossings: cut.action.crossings }, frames };
});
if (!encounterPath) {
  console.log(JSON.stringify(evidence, null, 2));
} else {
  const detail = load(encounterPath);
  assert.equal(detail.engagement.matchId, '8230d3118d69f230');
  assert.equal(detail.engagement.round, 9);
  assert.deepEqual([detail.window.t0, detail.window.t1], [114.563, 129.063]);
  const stairs = blueprintStairs(map);
  const placements = [];
  for (const filename of readdirSync(capturesPath).filter(name => /^(detailed|tactical)-.*\.json$/.test(name))) {
    const manifest = load(path.join(capturesPath, filename));
    assert.equal(manifest.encounter, detail.engagement.id);
    const time = manifest.time;
    for (const actor of detail.actors) {
      const death = deathTime(detail, actor);
      const gap = gapThreshold(actor.track);
      const pose = death !== null && time >= death
        ? deathPose(actor.track, death, gap) : sampleLivePose(actor.track, time, death, gap);
      const floor = pose ? floorAt(map, actor.track, time, death, gap) : null;
      const drawn = manifest.roots[actor.name]?.world ?? null;
      const expected = pose && floor === 0 ? [pose.x, pose.y, visualFootZ(map, floor, pose.x, pose.y, pose.z, stairs)] : null;
      assert.equal(Boolean(drawn), Boolean(expected), `${filename} visibility: ${actor.name}`);
      if (!drawn) continue;
      const residual = drawn.map((value, i) => value - expected[i]);
      assert.ok(Math.hypot(...residual) <= .001, `${filename} root: ${actor.name}`);
      const { anchorInFrustum } = manifest.roots[actor.name];
      placements.push({ filename, time, actor: actor.name, positionEvidence: pose.positionEvidence,
        yawEvidence: pose.yawEvidence, pitchEvidence: pose.pitchEvidence, recordedZ: pose.z, displayZ: drawn[2],
        anchorInFrustum: anchorInFrustum ?? null, residual });
    }
  }
  assert.ok(placements.length, 'No browser root manifests matched the selected directory.');
  console.log(JSON.stringify({ evidence, counts: { sceneRoots: placements.length,
    anchorsInFrustum: placements.every(row => row.anchorInFrustum !== null)
      ? placements.filter(row => row.anchorInFrustum).length : null }, placements }, null, 2));
}
