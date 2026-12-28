// Write the displayed plan geometry of every floor, in official-sheet pixels, to
// out/plans/geometry.json for research/map3d/plan_scoreboard.py. With --base,
// leave out the reviewed sheet data and write geometry-base.json, the input of
// research/map3d/sheet_review.py.
// Usage: node --experimental-strip-types scripts/export-plan-geometry.mjs [--base]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';
import { suppressFloor } from '../src/aim/theater/details/filter.ts';
import { detailContent } from '../src/aim/theater/details/registry.ts';
import { blueprintStairs, coastlineBalcony, stairOpenings } from '../src/aim/theater/mapSurfaces.ts';
import { sheetHatches } from '../src/aim/theater/sheetHatches.ts';
import { handReviewedPlan, reviewedPlan } from '../src/aim/theater/reviewedPlan.ts';

const source = slug => new URL(`../../research/map3d/${slug}.json`, import.meta.url);
const read = slug => JSON.parse(readFileSync(source(slug), 'utf8'));
const out = new URL('../../out/plans/', import.meta.url);
mkdirSync(out, { recursive: true });

const base = process.argv.includes('--base');
const plan = base ? handReviewedPlan : reviewedPlan;
const rows = [];
for (const { slug } of BLUEPRINT_MAPS) {
  const map = read(slug);
  if (existsSync(source(`stairs/${slug}`))) map.stairs = read(`stairs/${slug}`);
  const allStairs = blueprintStairs(map);
  const stairs = allStairs.filter(stair => stair.drawFlight);
  map.floors.forEach((floor, index) => {
    if (!floor.imageCorners) return;
    const [tl, tr, , bl] = floor.imageCorners;
    const a = tr[0] - tl[0], b = tr[1] - tl[1], c = bl[0] - tl[0], d = bl[1] - tl[1], det = a * d - b * c;
    const px = ([x, y]) => [1600 * (d * (x - tl[0]) - c * (y - tl[1])) / det, 900 * (a * (y - tl[1]) - b * (x - tl[0])) / det]
      .map(value => Math.round(value * 10) / 10);
    const details = detailContent(slug, floor);
    const shown = plan(map, floor, suppressFloor(floor, details?.suppress.map(item => item.outline) ?? []));
    const balcony = coastlineBalcony(map, floor);
    const keep = span => !balcony?.belowDeck(span);
    const spans = list => (list ?? []).filter(keep).map(({ a: p, b: q }) => [...px(p), ...px(q)]);
    rows.push({
      map: slug, floor: floor.name, sheet: floor.sheet, status: map.registration.status,
      metresPerPixel: Math.hypot(a, b) / 1600,
      solid: spans(shown.walls.filter(w => w.kind === 'solid')),
      breakable: spans(shown.walls.filter(w => w.kind === 'breakable')),
      windows: spans(shown.windows), doors: spans(shown.doorFrames),
      openings: (shown.openings ?? []).filter(keep).map(({ a: p, b: q, kind }) => ({ kind, span: [...px(p), ...px(q)] })),
      passages: spans([...shown.passages, ...shown.sills, ...shown.uncertain, ...shown.rails]),
      footprint: (details?.footprint ?? floor.footprint ?? []).map(px),
      // Areas the wall proposer must not draw in: outlined scenery and floor hatches.
      suppress: (details?.suppress ?? []).map(item => item.outline.map(px)),
      stairHoles: stairOpenings(allStairs, index).map(outline => outline.map(px)),
      hatches: sheetHatches(map, floor).map(({ center: [x, y], size: [w, h] }) =>
        [px([x - w / 2, y - h / 2]), px([x + w / 2, y + h / 2])].flat()),
      stairs: stairs.filter(s => s.from === index || s.to === index).length,
    });
  });
}
const name = base ? 'geometry-base.json' : 'geometry.json';
writeFileSync(new URL(name, out), JSON.stringify(rows));
console.log(`wrote ${rows.length} floors to out/plans/${name}`);
