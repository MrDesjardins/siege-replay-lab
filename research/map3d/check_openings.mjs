// From the repo root, pass an ignored JSON array of [native cache path, map slug].
// Emit aggregate diagnostic counts only. The solid control is never rendered.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../../ui/node_modules/three/build/three.module.js';
import { buildRecapRound } from '../../ui/src/roundRecap/model.ts';
import { automaticOpenings, crossingEstimates, passageCount, prepActivity, splitPanels, visibleChanges } from '../../ui/src/roundRecap/destruction.ts';
import { blueprintStairs, coastlineBalcony, overlaps, stairOpenings } from '../../ui/src/aim/theater/mapSurfaces.ts';
import { slabGeometry } from '../../ui/src/aim/theater/slabGeometry.ts';
import { detailContent } from '../../ui/src/aim/theater/details/registry.ts';
import { pointInPolygon } from '../../ui/src/aim/theater/details/filter.ts';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const counts = { matches: 0, skipped: 0, rounds: 0, rotate: 0, breach: 0, hatch: 0,
  withAmmo: 0, activity: 0, prepRotations: 0, duringPrep: 0, pairedAlso: 0, earlier: 0, baseline: 0,
  passages: 0, solidControl: 0, reversedCues: 0, reversedRotations: 0, nearFloorSamplesInsideProps: 0 };
const rate = process.argv[3] ?? 'full';
assert.ok(['full', '5hz'].includes(rate));
const sections = new Set(), versions = new Set(), matches = new Set();
const manifest = read(process.argv[2]);
// Optional second manifest in the same order at the other sampling rate.
const comparison = process.argv[4] ? read(process.argv[4]) : null;
if (comparison) assert.equal(comparison.length, manifest.length);
const compared = { rounds: 0, differingPassageCounts: 0 };

function prepResults(changes) {
  const supported = new Set(changes.map(c => c.prep).filter(Boolean));
  return changes.filter(c => c.kind === 'activity').map(c => [c, supported.has(c)]);
}

function checkHatch(map, floor, changes, change) {
  const deck = coastlineBalcony(map, floor);
  const holes = stairOpenings(blueprintStairs(map), map.floors.indexOf(floor))
    .filter(h => !deck || !overlaps(deck.outline, h));
  if (deck) holes.unshift(deck.outline);
  const [x, y] = change.hatch.center;
  const ray = new Raycaster(new Vector3(x, y, floor.zBase + 5), new Vector3(0, 0, -1));
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const [time, open] of [[change.time - .001, false], [change.time, true], [0, false]]) {
    const cuts = visibleChanges(changes, time).filter(c => c.kind === 'hatch' && c.floor === floor.name);
    const geometry = slabGeometry(floor, [...holes, ...cuts.map(c => c.outline)]);
    assert.equal(ray.intersectObject(new Mesh(geometry, material)).length === 0, open, 'Incorrect hatch cut');
    geometry.dispose();
  }
  material.dispose();
}

for (const [index, [path, slug]] of manifest.entries()) {
  assert.match(slug, /^[a-z0-9]+$/);
  if (comparison) assert.equal(comparison[index][1], slug);
  const map = read('research/map3d/' + slug + '.json');
  if (map.registration.status !== 'fitted') { counts.skipped++; continue; }
  const stairs = 'research/map3d/stairs/' + slug + '.json';
  if (existsSync(stairs)) map.stairs = read(stairs);
  const cache = read(path);
  assert.equal(cache.trackRate ?? '5hz', rate);
  const alternate = comparison ? read(comparison[index][0]) : null;
  if (alternate) {
    assert.equal(alternate.trackRate ?? '5hz', rate === 'full' ? '5hz' : 'full');
    assert.ok(alternate.match.id === cache.match.id, 'Different matches in paired manifests');
    assert.equal(alternate.match.version, cache.match.version);
    assert.equal(alternate.rounds.length, cache.rounds.length);
  }
  assert.ok(!matches.has(cache.match.id), 'Duplicate match');
  matches.add(cache.match.id);
  versions.add(cache.match.version);
  counts.matches++;
  const control = { ...map, floors: map.floors.map(f => ({ ...f,
    walls: f.walls.filter(w => w.kind === 'solid').map(w => ({ ...w, kind: 'breakable' })) })) };
  for (const [roundIndex, round] of cache.rounds.entries()) {
    const model = buildRecapRound({ events: [] }, round);
    const changes = automaticOpenings(map, model);
    if (alternate) {
      const other = alternate.rounds[roundIndex];
      assert.equal(other.number, round.number);
      const altChanges = automaticOpenings(map, buildRecapRound({ events: [] }, other));
      assert.deepEqual(prepResults(changes), prepResults(altChanges),
        `Prep results differ on ${slug}, round ${round.number}`);
      compared.rounds++;
      if (passageCount(changes) !== passageCount(altChanges)) compared.differingPassageCounts++;
    }
    const paired = changes.some(c => c.kind === 'activity') ? crossingEstimates(map, model) :
      changes.filter(c => c.kind !== 'hatch');
    counts.baseline += paired.filter(c => c.kind === 'rotate').length;
    if (model.ammo) counts.withAmmo++;
    counts.rounds++;
    counts.passages += passageCount(changes);
    counts.solidControl += crossingEstimates(control, model).length;
    if (model.prepPoses) {
      // Preserve times, positions, entity joins and the map, changing only
      // the recorded direction for a comparison against chance matches.
      const reversed = Object.fromEntries(Object.entries(model.prepPoses).map(([name, rows]) =>
        [name, rows.map(([t,x,y,z,yaw]) => [t,x,y,z,yaw == null ? null : yaw + 180])]));
      const test = prepActivity(map, { ...model, prepPoses: reversed });
      counts.reversedCues += test.length;
      if (test.length) counts.reversedRotations += crossingEstimates(map, model, test).filter(c => c.prep).length;
    }
    for (const change of changes) {
      counts[change.kind]++;
      const floor = map.floors.find(f => f.name === change.floor);
      if (change.kind === 'activity') {
        assert.equal(passageCount([change]), 0);
        assert.equal(splitPanels(change.wall, 2.1, [change]).length, 1);
        assert.ok(change.time < model.prepSeconds);
      } else if (change.kind === 'hatch') checkHatch(map, floor, changes, change);
      else {
        if (change.prep) {
          counts.prepRotations++;
          if (change.time < model.prepSeconds) counts.duringPrep++;
          const other = paired.find(c => c.wall === change.wall && Math.abs(c.along - change.along) < .65);
          if (other) counts.pairedAlso++;
          if (other && other.time > change.time) counts.earlier++;
          assert.ok(change.prep.time < change.time);
        }
        const active = visibleChanges(changes, change.time).filter(c => c.kind !== 'hatch');
        const panels = splitPanels(change.wall, 2.1, active);
        assert.ok(panels.some(p => p.bottom >= (change.kind === 'rotate' ? 1.45 : 2.05)));
      }
    }
    for (const floor of map.floors) {
      if (!floor.zBand) continue;
      for (const item of detailContent(slug, floor)?.furniture ?? []) {
        sections.add([slug, floor.sheet, item.id].join('/'));
        for (const track of Object.values(round.tracks)) for (const [, x, y, z] of track) {
          if (Math.abs(z - floor.zBase) < .45 && pointInPolygon(item.outline, [x, y])) {
            counts.nearFloorSamplesInsideProps++;
          }
        }
      }
    }
  }
}
console.log(JSON.stringify({ rate, versions: [...versions], ...counts, sections: sections.size,
  comparison: comparison ? compared : undefined }, null, 2));
