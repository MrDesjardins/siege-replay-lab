// Write every vector floor plan to out/plans/ and a browsable index.html that
// pairs each generated SVG with its official sheet for side-by-side review.
// Usage: node --experimental-strip-types scripts/export-vector-plans.mjs [slug ...]
// No arguments rewrites every SVG and a full gallery, with Nighthaven Labs and
// Chalet first. One or more slugs rewrites only those maps and an index.html
// restricted to them, so the gallery shows the selected view; run with no
// arguments again to restore the full gallery. Unknown slugs are skipped.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { planSvg } from '../src/lib/vectorPlan.ts';
import { BLUEPRINT_MAPS } from '../src/lib/blueprintMaps.ts';

const mapSource = slug => new URL(`../../research/map3d/${slug}.json`, import.meta.url);
const read = path => JSON.parse(readFileSync(mapSource(path), 'utf8'));
const out = new URL('../../out/plans/', import.meta.url);
const officialSheets = new URL('../../ui/public/blueprints/', import.meta.url);
mkdirSync(out, { recursive: true });

// Review order: the two original pilot maps first, the rest in catalogue order.
const PRIORITY = ['nighthaven', 'chalet'];
const rank = slug => {
  const index = PRIORITY.indexOf(slug);
  return index === -1 ? PRIORITY.length : index;
};

const esc = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

const wanted = process.argv.slice(2);
const known = new Set(BLUEPRINT_MAPS.map(map => map.slug));
wanted.filter(slug => !known.has(slug)).forEach(slug => console.warn(`unknown map slug, skipped: ${slug}`));
const selected = BLUEPRINT_MAPS
  .filter(map => !wanted.length || wanted.includes(map.slug))
  .slice()
  .sort((a, b) => rank(a.slug) - rank(b.slug));
if (!selected.length) {
  console.error('no known map slugs given; nothing written');
  process.exit(1);
}

const maps = [];
let planCount = 0;
let officialCount = 0;
let floorCount = 0;
for (const { slug, title } of selected) {
  const map = read(slug);
  if (existsSync(mapSource(`stairs/${slug}`))) map.stairs = read(`stairs/${slug}`);
  const floors = [];
  map.floors.forEach((floor, index) => {
    const svg = planSvg(map, index, { title });
    const file = `${slug}-${floor.sheet}.svg`;
    if (svg) {
      writeFileSync(new URL(file, out), svg);
      planCount++;
    }
    const sheetFile = `${slug}-${floor.sheet}.jpg`;
    const hasOfficial = existsSync(new URL(sheetFile, officialSheets));
    if (hasOfficial) officialCount++;
    floorCount++;
    floors.push({
      name: floor.name,
      sheet: floor.sheet,
      svgFile: svg ? file : null,
      officialFile: hasOfficial ? sheetFile : null,
    });
  });
  maps.push({ slug, title, floors });
}

const media = (img, placeholderLabel, placeholderText) => img
  || `<div class="placeholder" role="img" aria-label="${esc(placeholderLabel)}">${esc(placeholderText)}</div>`;

const floorHtml = ({ slug, title }, floor) => {
  const id = `map-${slug}-${floor.sheet}`;
  const official = floor.officialFile
    ? `<img src="../../ui/public/blueprints/${esc(floor.officialFile)}" alt="Official Ubisoft sheet, ${esc(title)} ${esc(floor.name)}" loading="lazy" decoding="async">`
    : null;
  const generated = floor.svgFile
    ? `<img src="${esc(floor.svgFile)}" alt="Generated vector plan, ${esc(title)} ${esc(floor.name)}" loading="lazy" decoding="async">`
    : null;
  const open = floor.svgFile ? ` <a class="svg-open" href="${esc(floor.svgFile)}">Open SVG</a>` : '';
  return `<section class="floor" aria-labelledby="${id}">
        <div class="floor-head"><h3 id="${id}">${esc(floor.name)}</h3>${open}</div>
        <div class="compare">
          <figure>${media(official, `Official sheet for ${title} ${floor.name} not available locally`, 'Official sheet not available locally')}<figcaption>Official sheet</figcaption></figure>
          <figure>${media(generated, `Generated vector plan for ${title} ${floor.name} unavailable`, 'Generated plan unavailable (no sheet corners)')}<figcaption>Generated vector plan</figcaption></figure>
        </div>
      </section>`;
};

const mapHtml = ({ slug, title, floors }) => {
  const links = floors.filter(floor => floor.svgFile)
    .map(floor => `<a href="${esc(floor.svgFile)}">${esc(floor.name)}</a>`)
    .join(' <span aria-hidden="true">·</span> ');
  const direct = links ? ` · <span class="map-svg">SVG: ${links}</span>` : '';
  return `<section id="map-${esc(slug)}" class="map" aria-labelledby="map-${esc(slug)}-title">
      <h2 id="map-${esc(slug)}-title">${esc(title)}</h2>
      <p class="map-meta">${floors.length} ${floors.length === 1 ? 'floor' : 'floors'}${direct}</p>
${floors.map(floor => floorHtml({ slug, title }, floor)).join('\n')}
    </section>`;
};

const navItems = maps.map(({ slug, title, floors }) =>
  `<li><a href="#map-${esc(slug)}">${esc(title)}</a> <span>${floors.length} ${floors.length === 1 ? 'floor' : 'floors'}</span></li>`
).join('\n      ');

const title = 'Vector floor plans — side-by-side review';
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
:root {
  color-scheme: light dark;
  --bg: #f6f6f3; --fg: #1b1c1a; --muted: #5b5d58;
  --line: #d5d6cf; --card: #ffffff; --link: #0b4f9c; --focus: #0b4f9c;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #141518; --fg: #e9eae6; --muted: #a2a59f; --line: #33363b; --card: #1d1f23; --link: #8bb7ff; --focus: #8bb7ff; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
a { color: var(--link); }
a:focus-visible, .skip:focus { outline: 3px solid var(--focus); outline-offset: 2px; }
.skip { position: absolute; left: -1000px; top: 0; }
.skip:focus { left: 12px; top: 12px; background: var(--card); padding: .5rem .9rem; border-radius: 8px; z-index: 10; }
.intro, .maps, main, .foot { width: 100%; max-width: 1120px; margin: 0 auto; padding-left: 1rem; padding-right: 1rem; }
.intro { padding-top: 2rem; }
h1 { font-size: 1.7rem; line-height: 1.2; margin: 0 0 .6rem; }
.intro p { margin: 0 0 .9rem; color: var(--muted); }
.context { margin: 0; padding-left: 1.2rem; color: var(--muted); }
.context li { margin: .25rem 0; }
.context strong { color: var(--fg); }
.maps { padding-bottom: .5rem; }
.maps h2 { font-size: 1rem; margin: 1.5rem 0 .5rem; }
.maps ul { list-style: none; display: flex; flex-wrap: wrap; gap: .5rem; margin: 0; padding: 0; }
.maps a { display: inline-flex; gap: .35rem; align-items: baseline; padding: .4rem .75rem; border: 1px solid var(--line); border-radius: 999px; background: var(--card); text-decoration: none; }
.maps span { color: var(--muted); font-size: .8rem; }
main { padding-bottom: 2rem; }
.map { margin: 2.5rem 0 0; scroll-margin-top: 1rem; }
.map h2 { font-size: 1.35rem; margin: 0 0 .15rem; padding-top: .5rem; border-top: 1px solid var(--line); }
.map-meta { margin: 0 0 .75rem; color: var(--muted); font-size: .9rem; }
.map-meta a { margin: 0 .15rem; }
.floor { margin: 1.1rem 0 0; }
.floor-head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
.floor-head h3 { font-size: 1.05rem; margin: 0 0 .4rem; }
.svg-open { font-size: .85rem; white-space: nowrap; }
.compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
figure { margin: 0; display: flex; flex-direction: column; background: var(--card); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
figure img { display: block; width: 100%; height: auto; background: #fff; }
figcaption { padding: .5rem .75rem; font-size: .82rem; color: var(--muted); border-top: 1px solid var(--line); }
.placeholder { display: flex; align-items: center; justify-content: center; min-height: 200px; padding: 1rem; text-align: center; color: var(--muted); background: repeating-linear-gradient(45deg, transparent 0 12px, rgba(127,127,127,.08) 12px 24px); }
.foot { padding-top: 1rem; padding-bottom: 3rem; color: var(--muted); font-size: .8rem; border-top: 1px solid var(--line); }
.foot code { font-size: .95em; }
@media (max-width: 720px) {
  .compare { grid-template-columns: 1fr; }
  .floor-head { flex-wrap: wrap; }
}
</style>
</head>
<body>
<a class="skip" href="#maps">Skip to map list</a>
<header class="intro">
  <h1>${title}</h1>
  <p>Each pair shows the official Ubisoft sheet beside the generated vector plan for the same floor. Use the SVG link to open the drawing on its own.</p>
  <ul class="context">
    <li><strong>In the app:</strong> vector plans are the default in 2D where available. You can switch back to the official sheet on any map.</li>
    <li><strong>Scale:</strong> walls come from the published map JSON. On unregistered maps the scale is either estimated (about ±25%) or marked unknown. The drawing is stylized, and the fitted scale discrepancies still need an independent distance check.</li>
  </ul>
</header>
<nav id="maps" class="maps" aria-label="Maps in this gallery">
  <h2>Maps</h2>
  <ul>
      ${navItems}
  </ul>
</nav>
<main>
    ${maps.map(mapHtml).join('\n')}
</main>
<footer class="foot">
  <p>${maps.length} maps · ${floorCount} floors · ${planCount} generated SVGs · ${officialCount} official sheets found locally. Generated ${new Date().toISOString()}. Local review artifact under <code>out/</code>, ignored by Git.</p>
</footer>
</body>
</html>
`;
writeFileSync(new URL('index.html', out), html);
console.log(`wrote ${planCount} plans across ${maps.length} maps to out/plans/index.html (${officialCount}/${floorCount} floors have an official sheet)`);
