// Stills of any Detailed pack floor, in a headless browser against the local server.
//   node --experimental-strip-types scripts/render-pack.mjs <map[:floor,...]> [outDir]
// `1F+2F` draws both as follow mode does: 1F dressed, 2F see-through. RENDER_GATED leaves the
// pack unlisted, as in the app, to check that an unready map keeps the published view.
// RENDER_BARE switches blueprint props off.
// The local service must be running (it supplies the maps and sheet images). Figures come
// from research/map3d/tracks. RENDER_HARDWARE uses the GPU; RENDER_ROOMS=a,b picks close-ups.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { freemem } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';
import { privateCacheOrigin } from './render-quality.cjs';

const ui = fileURLToPath(new URL('..', import.meta.url));
const root = path.join(ui, '..');
const harness = path.join(root, 'out/render-quality/harness');
// The capture flow's rule: a bare numerical loopback origin, so no name lookup decides where data goes.
const base = new URL(privateCacheOrigin(process.env.RENDER_URL || 'http://127.0.0.1:8765'));
const [wanted, outDir] = process.argv.slice(2);
assert.ok(wanted, 'Name a pack: render-pack.mjs kafe[:3F,2F] [outDir]');
const [slug, only] = wanted.split(':');
const destination = path.resolve(outDir || path.join(root, 'out/render-quality/packs', slug));

/** Game map ids the recorder does not name; see docs/research/MAP3D.md. */
const UNNAMED = { coastline: 'Map(436375283234)', outback: 'Map(441825219764)', oregon: 'Map(434715462383)', villa: 'Map(409325881472)',
  kanal: 'Map(441408792952)', calypso: 'Map(419965653950)', stadiumalpha: 'Map(447445273533)',
  fortress: 'Map(398899676157)' };

/** Never start a browser while the game runs or memory is short. */
function machineCheck() {
  if (process.platform === 'win32') {
    const tasks = execFileSync('tasklist', ['/FI', 'IMAGENAME eq RainbowSix*', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    assert.ok(!/RainbowSix/i.test(tasks), 'The game is running: not launching a browser');
  }
  assert.ok(freemem() > 6 * 1024 ** 3, `Only ${(freemem() / 1024 ** 3).toFixed(1)} GB free: not launching a browser`);
}

/** One capture at a time on this machine: the harness build and the browser are shared. */
async function takeTurn() {
  const lock = path.join(root, 'out/render-quality/capture.lock');
  mkdirSync(path.dirname(lock), { recursive: true });
  for (let waited = 0; ; waited++) {
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const holder = existsSync(lock) ? Number(readFileSync(lock, 'utf8')) : 0;
    let alive = !holder;
    try { alive ||= process.kill(holder, 0); } catch { alive = false; }
    if (!alive) { rmSync(lock, { force: true }); continue; }
    if (waited % 30 === 0) console.log(`Waiting for another capture (process ${holder || 'starting'})`);
    assert.ok(waited < 600, `Capture lock held for ten minutes: ${lock}`);
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  process.on('exit', () => rmSync(lock, { force: true }));
}

/** The moment with the most saved players on these floors (each occupied), and their samples around it. */
function scene(matches, levels) {
  const on = (z, zBase) => z > zBase - .6 && z < zBase + 1;
  let best = { count: 0, round: null, t: 1 };
  for (const match of matches) for (const round of match.rounds) {
    const seconds = new Map();
    for (const [name, track] of Object.entries(round.tracks)) {
      for (const [t, , , z] of track) {
        const level = levels.findIndex(zBase => on(z, zBase));
        if (level < 0) continue;
        const second = Math.round(t);
        if (!seconds.has(second)) seconds.set(second, new Map());
        seconds.get(second).set(name, level);
      }
    }
    for (const [t, names] of seconds) {
      if (new Set(names.values()).size === levels.length && names.size > best.count) best = { count: names.size, round, t, names };
    }
  }
  const t0 = Math.max(0, best.t - 2), t1 = best.t + 2;
  // Follow mode draws the floors of the two fighters, so give the roles to people on them.
  const fighter = level => [...best.names ?? []].find(([, on]) => on === level)?.[0];
  const player = fighter(0), enemy = fighter(levels.length - 1) === player ? undefined : fighter(levels.length - 1);
  const actors = Object.entries(best.round?.tracks ?? {}).map(([name, track], i) => {
    const side = best.round.players?.[name] ?? null;
    return { name: `p${i}`, team: side === 'Attack' ? 1 : 0, side, operator: null,
      role: name === player ? 'player' : name === enemy ? 'enemy' : side === 'Attack' ? 'opponent' : 'teammate',
      track: track.filter(([t]) => t >= t0 && t <= t1).map(([t, x, y, z]) => [t, x, y, z, 0]) };
  }).filter(actor => actor.track.length);
  return { t0, t: best.t, t1, actors, onFloor: best.count };
}

/** Eye positions for a target covering `size`, looking north and down. */
function frame(target, [width, depth], direction, margin = 1.08) {
  const distance = Math.max(depth / .83, width / 1.47, 5) * margin;
  const length = Math.hypot(...direction);
  return { target, eye: target.map((v, i) => v + direction[i] / length * distance) };
}

async function main() {
  const { default: pack } = await import(`../src/aim/theater/quality/maps/${slug}/index.ts`);
  const listed = pack.floors.map(data => data.source.floor);
  const floors = (only?.split(',') ?? listed).filter(entry => entry.split('+').every(name => listed.includes(name)));
  assert.ok(floors.length, 'No such floor in the pack');
  const map = await (await fetch(new URL(`/api/aim/map3d/${slug}`, base))).json();
  const directory = path.join(root, 'research/map3d/tracks');
  const matches = readdirSync(directory).filter(name => name.endsWith('.json.gz'))
    .map(name => JSON.parse(zlib.gunzipSync(readFileSync(path.join(directory, name)))))
    .filter(match => match.slug === slug || match.map === UNNAMED[slug]
      || String(match.map ?? '').toLowerCase().replace(/[^a-z]/g, '').startsWith(slug));

  await takeTurn();
  machineCheck();
  execFileSync(process.execPath, [path.join(ui, 'node_modules/vite/bin/vite.js'), 'build', '-c', path.join(ui, 'scripts/pack-harness/vite.config.mjs')],
    { cwd: ui, stdio: 'inherit' });
  await mkdir(destination, { recursive: true });
  const report = [];
  for (const name of floors) {
    const names = name.split('+');
    const levels = names.map(part => map.floors.find(entry => entry.name === part));
    assert.ok(levels.every(Boolean), `The published map has no ${name}`);
    const request = { map: slug, floor: names[0], above: names[1], gated: Boolean(process.env.RENDER_GATED),
      bare: Boolean(process.env.RENDER_BARE),
      ...scene(matches, levels.map(level => level.zBase)) };
    machineCheck();
    const browser = await chromium.launch({ channel: 'msedge', headless: true,
      args: process.env.RENDER_HARDWARE ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const messages = [];
      page.on('pageerror', error => messages.push(error.message));
      page.on('console', message => { if (['error', 'warning'].includes(message.type())) messages.push(message.text().slice(0, 400)); });
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort('blockedbyclient');
        if (!url.pathname.startsWith('/__harness/')) return route.continue();
        const file = path.join(harness, url.pathname.slice('/__harness/'.length) || 'index.html');
        if (!file.startsWith(harness) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
        const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(file)] ?? 'application/octet-stream';
        return route.fulfill({ body: await readFile(file), contentType: type });
      });
      await page.addInitScript(value => {
        window.__request = value;
        const roots = new Set();
        window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, inject: () => 1,
          onCommitFiberRoot: (_, fiberRoot) => roots.add(fiberRoot), onCommitFiberUnmount: () => {} };
        window.__three = () => {
          let state;
          const visit = fiber => {
            if (!fiber || state) return;
            state = fiber.memoizedProps?.value?.getState?.()?.gl ? fiber.memoizedProps.value.getState() : undefined;
            visit(fiber.child);
            visit(fiber.sibling);
          };
          for (const fiberRoot of roots) visit(fiberRoot.current);
          return state;
        };
        window.__step = async state => {
          state.invalidate();
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        };
      }, request);
      await page.goto(new URL('/__harness/index.html', base).href);
      await page.waitForFunction(gated => window.__error || (gated ? ['inactive'] : ['isolated', 'unavailable', 'partial'])
        .includes(window.__coverage?.coverage) && window.__three()?.controls?.setLookAt, request.gated, { timeout: 90000 });
      const state = await page.evaluate(() => ({ error: window.__error, coverage: window.__coverage?.coverage, floor: window.__floor }));
      assert.ok(!state.error, state.error);
      const rooms = process.env.RENDER_ROOMS?.split(',').filter(id => state.floor.rooms[id])
        ?? Object.entries(state.floor.rooms).sort(([, a], [, b]) => b.size[0] * b.size[1] - a.size[0] * a.size[1])
          .slice(0, 4).map(([id]) => id);
      const z = state.floor.zBase;
      const cameras = {
        cutaway: frame([...state.floor.centre, z], state.floor.size, [-.22, -.62, .75]),
        top: frame([...state.floor.centre, z], state.floor.size, [0, -.04, 1]),
        ...Object.fromEntries(rooms.map(id => [id, frame([...state.floor.rooms[id].centre, z + .4],
          state.floor.rooms[id].size.map(v => v * 1.25), [-.3, -.55, .78])])),
        ...Object.fromEntries(state.floor.voids.map((open, i) => [`void-${i + 1}`,
          frame([...open.centre, z + .4], open.size.map(v => v * 1.6), [-.25, -.45, .86])])),
      };
      for (const [shot, camera] of Object.entries(cameras)) {
        const info = await page.evaluate(async ({ eye, target }) => {
          const three = window.__three();
          for (let attempt = 0; attempt < 8; attempt++) {
            three.controls.setLookAt(...eye, ...target, false);
            await window.__step(three);
            if (Math.hypot(...three.camera.position.toArray().map((v, i) => v - eye[i])) < 1e-3) break;
          }
          await window.__step(three);
          const { info: stats, autoReset } = { info: three.gl.info, autoReset: three.gl.info.autoReset };
          stats.autoReset = false;
          stats.reset();
          three.advance(performance.now());
          const counts = { calls: stats.render.calls, triangles: stats.render.triangles };
          stats.autoReset = autoReset;
          let props = null;
          three.scene.traverseVisible(object => { if (object.userData.detailProps) props = object.userData.detailProps; });
          const gl = three.gl.getContext();
          const debug = gl.getExtension('WEBGL_debug_renderer_info');
          return { ...counts, gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
            props: props && { count: props.ids.length, failed: props.failed, triangles: props.stats.triangles } };
        }, camera);
        const file = `${name}-${shot}${request.bare ? '-bare' : ''}.png`;
        await page.locator('.aim-stage canvas').screenshot({ path: path.join(destination, file), animations: 'disabled' });
        report.push({ floor: name, shot, coverage: state.coverage, onFloor: request.onFloor, ...camera, ...info });
        console.log(file, state.coverage, 'calls', info.calls, 'tris', info.triangles, 'props', info.props?.count,
          'failed', info.props?.failed?.length, 'figures', request.onFloor);
      }
      console.log(`${slug} ${name}: GPU ${report.at(-1)?.gpu}`);
      if (messages.length) console.log([...new Set(messages)].slice(0, 8).join('\n'));
    } finally {
      await browser.close();
    }
  }
  await writeFile(path.join(destination, `${slug}-${floors.join('-')}.json`), JSON.stringify(report, null, 2));
}

await main();
