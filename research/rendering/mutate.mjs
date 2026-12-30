// Run from ui/: node ../research/rendering/mutate.mjs [name filter] > mutations.md
// Breaks one thing at a time in a throwaway copy of the sources and checks that a test notices.
// One test process at a time, under a heap cap, a timeout and an RSS watch; a mutation stops at
// the first failing file. The loopback mutations also disable the browser launch, so a broken
// URL check can never start a capture.
import { execFile, spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const Q = 'src/aim/theater/quality/';
const PACK = Q + 'maps/chalet/floor-b.ts', BUILD = Q + 'props/build.ts', STAIRS = Q + 'surfaces/stairs.ts';
const MODEL = 'src/aim/theater/MapModel.tsx', SCENE = Q + 'scene.ts', QUIET = Q + 'quiet.ts';
const sub = (file, find, replace) => ({ file, find, replace });

const mutations = [
  ['SUV moved 1 m', sub(PACK, 'from: [866.5, 156.4], to: [945, 156.4]', 'from: [882.9, 156.4], to: [961.4, 156.4]')],
  ['snowmobile moved 1 m', sub(PACK, 'from: [869.5, 756.2], to: [824.7, 779]', 'from: [869.5, 739.8], to: [824.7, 762.6]')],
  ['tasting table moved 1 m', sub(PACK, 'facing(942.6, 512.9, 997.9, 536.7', 'facing(959, 512.9, 1014.3, 536.7')],
  ['drawer pile moved 1 m', sub(PACK, 'facing(930.5, 721, 974, 747', 'facing(930.5, 737.4, 974, 763.4')],
  ['rug moved 1 m', sub(PACK, '[[873, 637], [951.4, 637], [951.4, 678], [873, 678]]', '[[873, 620.6], [951.4, 620.6], [951.4, 661.6], [873, 661.6]]')],
  ['boat moved 1 m', sub(PACK, 'from: [751.7, 618], to: [751.7, 704]', 'from: [768.1, 618], to: [768.1, 704]')],
  ['west stair moved 1 m', ...['box: [-13.375, -12.125, -10.625, -9.625]', 'box: [-14.375, -12.125, -13.375, -9.625]',
    'box: [-15.625, -12.125, -14.375, -7.375]', 'box: [-14.375, -9.625, -10.875, -7.375]'].map(find => {
    const n = find.slice(6, -1).split(', ').map(Number);
    return sub(PACK, find, `box: [${[n[0] + 1, n[1], n[2] + 1, n[3]].join(', ')}]`);
  })],
  ['hall climb reversed', sub(PACK, "box: [1.625, -.125, 4.375, 5.375], climb: 'N'", "box: [1.625, -.125, 4.375, 5.375], climb: 'S'")],
  ['east climb reversed', sub(PACK, "box: [21.125, 3.125, 25.375, 5.875], climb: 'E'", "box: [21.125, 3.125, 25.375, 5.875], climb: 'W'")],
  ['workbench facing flipped', sub(PACK, "facing(999.75, 159, 1013.75, 192, 'W')", "facing(999.75, 159, 1013.75, 192, 'E')")],
  ['wine rack facing flipped', sub(PACK, "facing(866.5, 507, 880.5, 565, 'E')", "facing(866.5, 507, 880.5, 565, 'W')")],
  ['models mirrored along length', sub(BUILD, 'const pose = matrix(at.centre[0], at.centre[1], z, at.yaw);',
    'const pose = matrix(at.centre[0], at.centre[1], z, at.yaw).multiply(new THREE.Matrix4().makeScale(-1, 1, 1));')],
  ['models mirrored across width', sub(BUILD, 'const pose = matrix(at.centre[0], at.centre[1], z, at.yaw);',
    'const pose = matrix(at.centre[0], at.centre[1], z, at.yaw).multiply(new THREE.Matrix4().makeScale(1, -1, 1));')],
  ['snowmobile room cellar stone', sub(PACK, "{ room: 'snow', finish: 'concrete'", "{ room: 'snow', finish: 'stone'")],
  ['snowmobile room stone walls', sub(PACK, "[{ room: 'cellar', finish: 'block' }]", "[{ room: 'cellar', finish: 'block' }, { room: 'snow', finish: 'block' }]")],
  ['light pools moved 2 m', sub(Q + 'lighting/lights.ts', 'at: project(at)', 'at: project([at[0] + 32.8, at[1]])')],
  ['light map not uploaded', sub(Q + 'surfaces/shading.ts', 'if (bake.update(spans)) light.needsUpdate = true;', 'bake.update(spans);')],
  ['MapModel frames lose ray exclusion', sub(MODEL, 'raycast={noReferenceRaycast} userData={{ recapProp: true }} renderOrder={1} castShadow', 'userData={{ recapProp: true }} renderOrder={1} castShadow')],
  ['MapModel prop edge loses ray exclusion', sub(MODEL, '<Line visible={edges} points={edge} raycast={noReferenceRaycast}', '<Line visible={edges} points={edge}')],
  ['opening outlines lose ray exclusion', sub(MODEL, /raycast=\{noReferenceRaycast\} renderOrder=\{3\}>/, 'renderOrder={3}>')],
  ['room labels lose ray exclusion', sub('src/aim/theater/FloorLabels.tsx', 'geometry={print.geometry} raycast={ignore}', 'geometry={print.geometry}')],
  ['plinth loses ray exclusion', sub(Q + 'surfaces/plinth.ts', 'mesh.raycast = () => undefined;', '')],
  ['stair boards lose ray exclusion', sub(STAIRS, 'mesh.raycast = noRaycast;', '')],
  ['prop meshes lose ray exclusion', sub(BUILD, 'mesh.raycast = noRaycast;', '')],
  ['radiator back in the passage', sub(PACK, "facing(1027, 531.5, 1047, 537.5, 'N')", "facing(1022, 531.5, 1040, 537.5, 'N')")],
  ['leftover mined cells not drawn', sub(STAIRS, 'for (const { well, stair } of leftovers) {', 'for (const { well, stair } of leftovers.slice(0, 0)) {')],
  ['image size not checked', sub(SCENE, /source\.data\.source, size\)/g, 'source.data.source)')],
  ['failed model tolerated', sub(SCENE, 'if (props.failed.length) throw', 'if (false) throw')],
  // Platform.
  ['floor scale ignored', sub(Q + 'placement.ts', 'if (scale === 1) return floor;', 'return floor;')],
  ['push-back removed', sub(Q + 'placement.ts', 'return [x, y];\n}', 'return delta;\n}')],
  ['ready list bypassed', sub(Q + 'maps/ready.ts', '(READY_PACKS.includes(map) || previewed.has(map)) && ', '')],
  ['voids painted over', sub(Q + 'surfaces/regions.ts', 'floor.voids ?? []', '[]')],
  ['modelled stairs never hidden', sub(SCENE, '...props ? data.modelledStairs ?? [] : []', '')],
  ['modelled stairs hidden without props', sub(SCENE, '...props ? data.modelledStairs ?? [] : []', '...data.modelledStairs ?? []')],
  ['record colour dropped', sub(BUILD, 'if (record.color && !read) recolourBody(prop, record.color);', '')],
  ['stray margin kept visible', sub(QUIET, '? null : (x, y) => !within(x, y);', '? null : (x, y) => !on(x, y);')],
  ['stray flights drawn whole', sub(SCENE, 'if (stray) strays.set(k, stray);', '')],
  ['hung lamps drawn', sub(SCENE, 'data.props.filter(record => !pendant(record))', 'data.props')],
  ['chandeliers drawn', sub(QUIET, "|| record.kind === 'chandelier'", '')],
  ['unscaled ignored', sub(Q + 'placement.ts', " || prop.unscaled) return prop;", ') return prop;')],
  ['unscaled textiles ignored', sub(Q + 'placement.ts', 'if (textile.unscaled) return textile;', '')],
  ['garage floor unpainted', sub(Q + 'maps/bank/floorB.ts', 'extraFloor: [rooms.garage!, rooms.ramp!, rooms.liftHall!],', '')],
  ['other floors lose phantom stairs', sub(SCENE, 'return project ? covers(data!.phantomStairs!.map(polygon => polygon.map(project))) : null;', 'return null;')],
  ['quiet walls take rays', sub(MODEL, /(name="Quiet copy" args=\{\[undefined, undefined, capacity\]\} renderOrder=\{2\}) raycast=\{noReferenceRaycast\}/, '$1')],
  // Round-two review.
  ['contact path closed per triangle', sub(Q + 'lighting/grounding.ts', 'ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); } else { ctx.lineTo(c.x, c.y); ctx.lineTo(b.x, b.y); }', 'ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); } else { ctx.lineTo(c.x, c.y); ctx.lineTo(b.x, b.y); } ctx.closePath();')],
  ['grounding reused across floor heights', sub(Q + 'lighting/grounding.ts', 'const key = [floorZ, x, y,', 'const key = [x, y,')],
  ['Escape swallowed by checkboxes', sub('src/lib/modalKeys.ts', "['button', 'checkbox', ", "['button', ")],
  ['Clean view hides the death marker', sub('src/aim/theater/Theater3D.tsx', /<group ref=\{dead\}[\s\S]*?<\/group>/, '<group visible={!clean}>$&</group>')],
  ['quiet walls keep the old shader', sub(MODEL, 'key={String(cutaway)} ', '')],
  ['phantom stair cells painted', sub('src/aim/theater/mapSurfaces.ts', 'columns.length === stair.columns.length ? null : stairBlocks({ ...stair, columns })', 'null')],
  ['bank floor scale changed', sub(Q + 'maps/bank/floor1.ts', 'floorScale: 1.03,', 'floorScale: 1.05,')],
  ['Nighthaven opening back at drawn pixels', sub(Q + 'maps/nighthaven/f2.ts', 'polygon: [[977.2, 222], [1077, 222], [1077, 272.8], [1030, 272.8], [1030, 289.6], [977.2, 289.6]]', 'polygon: [[968, 233.9], [1062.6, 233.9], [1062.6, 282], [1018, 282], [1018, 297.9], [968, 297.9]]')],
  ['undrawn tunnel stairwell authored', sub(Q + 'maps/clubhouse/floor-b.ts', "{ id: 'east', look: 'wood', runs: [", "{ id: 'tunnel', look: 'concrete', runs: [{ box: [-58.125, 74.375, -55.625, 76.625], climb: 'S', heights: [.2, .2, .2, .3, .5, .7, .9, 1, 1] }, { box: [-58.125, 73.375, -55.875, 74.375], climb: null, heights: [1] }] }, { id: 'east', look: 'wood', runs: [")],
  ['bank crate pushed into the column', sub(Q + 'maps/bank/floor1.ts', "'traced', { unscaled: true }),", "'traced'),")],
  ['captures accept localhost', sub('scripts/render-quality.cjs', "!['127.0.0.1', '[::1]']", "!['127.0.0.1', '[::1]', 'localhost']"),
    sub('scripts/render-quality.cjs', /chromium\.launch\(/g, 'noLaunch('), sub('scripts/render-pack.mjs', /chromium\.launch\(/g, 'noLaunch(')],
];
const HEAP_MB = 2048, TIMEOUT_MS = 60_000, RSS_LIMIT = 3 * 1024 ** 3;
const rss = pid => new Promise(resolve => execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
  (_, out) => resolve(Number((out ?? '').split('","').at(-1)?.replace(/\D/g, '') || 0) * 1024)));

function run(cwd, file) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [`--max-old-space-size=${HEAP_MB}`, '--experimental-strip-types', '--test-reporter=tap', file], { cwd });
    let out = '', killed = null, peak = 0, open = true;
    child.stdout.on('data', data => { if (out.length < 2e6) out += data; });
    child.stderr.resume();
    const stop = why => { killed ??= why; child.kill('SIGKILL'); };
    const timer = setTimeout(() => stop('timeout'), TIMEOUT_MS);
    const watch = async () => {
      while (open) {
        const now = await rss(child.pid);
        peak = Math.max(peak, now);
        if (now > RSS_LIMIT) stop('rss');
        await new Promise(next => setTimeout(next, 250));
      }
    };
    watch();
    child.on('close', code => {
      open = false;
      clearTimeout(timer);
      const failed = [...out.matchAll(/^not ok \d+ - (.*)$/gm)].map(match => match[1]);
      resolve({ code, killed, peak, failed });
    });
  });
}

const COPY = '.mutcopy', cwd = `${COPY}/ui`;
rmSync(COPY, { recursive: true, force: true });
mkdirSync(`${COPY}/ui/public`, { recursive: true });
for (const [from, to] of [['src', 'ui/src'], ['scripts', 'ui/scripts'], ['public/blueprints', 'ui/public/blueprints'],
  ['package.json', 'ui/package.json'], ['../research/map3d', 'research/map3d']]) cpSync(from, `${COPY}/${to}`, { recursive: true });

const TESTS = ['chalet-props', 'render-scene', 'detailed-packs', 'render-quality',
  'pack-bank', 'pack-clubhouse', 'pack-coastline', 'pack-consulate', 'pack-kafe', 'pack-lair', 'pack-nighthaven']
  .map(name => `scripts/test-${name}.mjs`);
async function suite(stopEarly) {
  const results = [];
  for (const file of TESTS) {
    results.push(await run(cwd, file));
    if (stopEarly && results.at(-1).code !== 0) break;
  }
  const resource = results.map(r => r.killed ?? (r.code !== 0 && !r.failed.length ? `exit ${r.code}` : null)).filter(Boolean);
  return { failed: results.flatMap(r => r.failed), resource, peak: Math.max(...results.map(r => r.peak)) };
}
const gb = bytes => (bytes / 1024 ** 3).toFixed(2) + ' GB';

try {
  const clean = await suite(false);
  console.log(`Unmutated copy: ${clean.failed.length} failing, ${clean.resource.join()} peak ${gb(clean.peak)}`);
  console.log('| Mutation | Result | Failing tests | Peak RSS |\n| --- | --- | --- | --- |');
  const only = process.argv[2];
  for (const [name, ...subs] of mutations) {
    if (only && !name.includes(only)) continue;
    const originals = new Map();
    try {
      for (const { file, find, replace } of subs) {
        const path = `${cwd}/${file}`;
        if (!originals.has(path)) originals.set(path, readFileSync(path));
        const source = readFileSync(path, 'utf8');
        const next = source.replace(find, (...found) => replace === '$1' ? found[1] : replace.replace('$&', () => found[0]));
        if (next === source) throw Error(`pattern not found in ${file}`);
        writeFileSync(path, next);
      }
      const { failed, resource, peak } = await suite(true);
      const result = resource.length ? `fails (resource: ${resource.join()})` : failed.length ? 'fails' : '**SURVIVES**';
      console.log(`| ${name} | ${result} | ${failed.join('; ')} | ${gb(peak)} |`);
    } catch (error) {
      process.exitCode = 1; // a mutation that does not apply proves nothing
      console.log(`| ${name} | ERROR | ${error.message} | |`);
    } finally {
      for (const [path, bytes] of originals) writeFileSync(path, bytes);
    }
  }
} finally {
  rmSync(COPY, { recursive: true, force: true });
}
