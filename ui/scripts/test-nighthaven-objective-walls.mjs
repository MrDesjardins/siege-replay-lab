import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sheetProjector } from '../src/aim/theater/details/projection.ts';
import { handReviewedPlan, reviewedPlan } from '../src/aim/theater/reviewedPlan.ts';
import { SHEET_ADDED_WALLS } from '../src/aim/theater/sheetReviewData.ts';
import { restoreMarks } from '../src/roundRecap/destruction.ts';

const gap = ([x, y], [px, py], [qx, qy]) => {
  const dx = qx - px, dy = qy - py, t = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - px - t * dx, y - py - t * dy);
};

test('legacy objective spans stay out of both the plan and restored destruction marks', () => {
  const map = JSON.parse(readFileSync(new URL('../../research/map3d/nighthaven.json', import.meta.url), 'utf8'));
  const spans = new Map([
    ['B', [[[810.5,505],[810.5,518]], [[932,550],[932,563]]]],
    ['1F', [[[1092,400],[1092,413]], [[805.7,493.5],[805.7,504.5]],
      [[893.2,549.5],[893.3,538.5]], [[1070,353.8],[1085.7,343.4]]]],
    ['2F', [[[847.6,443.5],[847.7,454.5]], [[914,501],[914,514]]]],
  ]);
  for (const [name, endpoints] of spans) {
    const floor = map.floors.find(f => f.name === name);
    const project = sheetProjector(floor.imageCorners, { width: 1600, height: 900 });
    // Simulate an old cached map regardless of whether the bundled asset was rebuilt.
    const round = xy => xy.map(v => Number(v.toFixed(2)));
    const glyphs = endpoints.map(([a, b]) => ({ a: round(project(b)), b: round(project(a)), thickness: .76, kind: 'breakable' }));
    const [a, b] = endpoints[0];
    const neighbor = { a: project([a[0] - 5, a[1]]), b: project([b[0] - 5, b[1]]), thickness: .57, kind: 'breakable' };
    const legacy = { ...floor, walls: [...glyphs, neighbor] };
    const marks = legacy.walls.map(wall => ({ wall, floor: name, time: 1, along: .5, source: 'marked', kind: 'rotate' }));
    for (const status of ['fitted', 'approximate']) {
      const fixture = { ...map, registration: { ...map.registration, status }, floors: [legacy] };
      assert.deepEqual(handReviewedPlan(fixture, legacy, legacy).walls, [neighbor], `${name}: ${status}`);
      // The reviewed plan is the neighbour plus this sheet's listed additions, and no
      // displayed wall lies on a printed objective diamond.
      const listed = (SHEET_ADDED_WALLS[`nighthaven:${floor.sheet}`] ?? []).map(([x1, y1, x2, y2, kind]) =>
        ({ a: project([x1, y1]), b: project([x2, y2]), kind }));
      const shown = reviewedPlan(fixture, legacy, legacy).walls;
      assert.equal(shown.length, 1 + listed.length, `${name}: ${status}`);
      assert.deepEqual(shown[0], neighbor, `${name}: ${status}`);
      listed.forEach((wall, i) => {
        const { thickness, ...drawn } = shown[1 + i];
        assert.ok(thickness > 0);
        assert.deepEqual(drawn, wall, `${name}: ${status}`);
      });
      for (const [a, b] of endpoints) {
        const [p, q] = [project(a), project(b)];
        assert.ok(!shown.some(w => gap(w.a, p, q) < .2 && gap(w.b, p, q) < .2), `${name}: ${status} draws the printed diamond`);
      }
      assert.deepEqual(restoreMarks(fixture, 2, marks), status === 'fitted' ? marks.slice(-1) : [], `${name}: ${status}`);
    }
  }
});
