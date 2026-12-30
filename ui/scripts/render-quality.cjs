const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright-core');

const base = process.env.RENDER_URL || 'http://127.0.0.1:8765';
const match = '8230d3118d69f230';
const round = 9;
// Player names of the saved round stay in the ignored local fixture; only the Chalet pilot shots read it.
const cast = () => JSON.parse(readFileSync(path.join(__dirname, '../../out/render-quality/pilot-cast.json'), 'utf8'));

const build = '10079330';
const benchmarkSeconds = Number(process.env.RENDER_BENCH_SECONDS ?? 0);
const cachePath = process.env.RENDER_NATIVE_CACHE;
const destination = path.resolve(process.argv[2] || 'out/render-quality/review2/chalet');
const modes = (process.env.RENDER_MODES || 'Tactical,Detailed').split(',');
const angles = {
  overhead: [0.01, -0.01, 20],
  oblique: [-8, -11, 12],
  side: [-3.5, -5.5, 2.5],
  figure: [1.55, 1.9, 2.0],
  garage: [-6, -8, 8],
};
const shots = (process.env.RENDER_SHOTS || Object.keys(angles).join(',')).split(',');
const target = [8.39, -2.88, -1.6];
const stage = '.aim-stage';
const breachTime = 120.968464;
// Prop cameras: a world target and an eye in Chalet B metres (floor z = -3.7).
// "eye" shots stand about 1.6 m above the floor, 3 to 5 m from the object.
const FLOOR = -3.7, EYE = FLOOR + 1.6;
const PROP_CAMERAS = {
  'snowmobile-over': { target: [1.86, -21.75, FLOOR + .3], eye: [1.86, -23.0, FLOOR + 6.4] },
  'snowmobile-eye': { target: [1.8, -21.8, FLOOR + .5], eye: [-.35, -18.95, EYE] },
  'car-over': { target: [5.45, 15.5, FLOOR + .6], eye: [5.45, 13.6, FLOOR + 8.4] },
  'car-eye': { target: [5.5, 15.5, FLOOR + .75], eye: [9.1, 11.6, EYE + .25] },
  'car-rear': { target: [5.3, 15.5, FLOOR + .8], eye: [1.6, 18.9, EYE + .4] },
  'cellar-over': { target: [6.6, -10.4, FLOOR], eye: [6.6, -15.6, FLOOR + 15.5] },
  'cellar-eye': { target: [4.6, -8.4, FLOOR + .75], eye: [8.4, -11.3, EYE] },
  'cellar-table': { target: [9.2, -7.2, FLOOR + .6], eye: [5.6, -4.9, EYE + .5] },
  'boat-over': { target: [-3.95, -15.5, FLOOR + .5], eye: [-3.2, -17.4, FLOOR + 6.8] },
  'boat-eye': { target: [-3.95, -15.4, FLOOR + .65], eye: [-.3, -17.9, EYE + .2] },
  'garage': { target: [6.4, 14.6, FLOOR], eye: [3.0, 3.2, FLOOR + 15] },
  'snowroom': { target: [-.4, -19.2, FLOOR], eye: [3.4, -29.6, FLOOR + 13.5] },
  'south-room': { target: [7.6, -20.8, FLOOR + .4], eye: [5.6, -25.2, FLOOR + 5.8] },
  'hall': { target: [8.8, 3.0, FLOOR + .4], eye: [4.6, -2.6, FLOOR + 7.2] },
  'corridor': { target: [-8.2, -9.6, FLOOR], eye: [-8.2, -16.5, FLOOR + 12] },
  'east': { target: [16.4, -6.0, FLOOR + .3], eye: [11.8, -11.8, FLOOR + 8 ] },
  'side-room': { target: [13.4, 19.0, FLOOR + .4], eye: [11.4, 14.8, FLOOR + 6.2] },
  // The wine cellar breach wall, shot before the cut, after it and on rewind.
  'cut-wall': { target: [8.5, -2.95, FLOOR + 1], eye: [5.4, -9.4, FLOOR + 5], cut: true },
  'cutaway': { target: [1.5, -3.6, FLOOR - 2.2], eye: [-26.5, -3.4, FLOOR + 33.4] },
};

function assertClose(actual, expected, tolerance, description) {
  assert.ok(actual.length === expected.length && Math.hypot(...actual.map((value, i) => value - expected[i])) <= tolerance,
    `${description}: ${actual} vs ${expected}`);
}

function privateCacheOrigin(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.href !== url.origin + '/') {
    throw Error('Captures require a bare numerical loopback RENDER_URL');
  }
  return url.origin;
}

async function routePrivateCache(route, { page, origin, fileHashes, replaceNative }) {
  const request = route.request();
  const url = new URL(request.url());
  const endpoint = `/api/matches/${match}/native`;
  if (url.origin !== origin || request.redirectedFrom()) return route.abort('blockedbyclient');
  // Navigation requests can precede frame creation. Treat such requests as untrusted.
  let frame;
  try { frame = request.frame(); } catch { return route.abort('blockedbyclient'); }
  if (frame !== page.mainFrame()) return route.abort('blockedbyclient');
  const type = request.resourceType();
  const native = url.pathname === endpoint;
  const trustedPage = () => {
    const current = new URL(frame.url());
    return current.origin === origin && current.pathname === '/' && !current.search;
  };
  if (request.isNavigationRequest() && (url.pathname !== '/' || url.search)) return route.abort('blockedbyclient');
  if (native) {
    const files = url.searchParams.getAll('file');
    if (!files.length || [...url.searchParams.keys()].some(key => key !== 'file') ||
        new Set(files).size !== files.length || files.length !== Object.keys(fileHashes).length ||
        files.some(file => !Object.hasOwn(fileHashes, file))) return route.abort('blockedbyclient');
  }
  if (native && (request.method() !== 'GET' || !['xhr', 'fetch'].includes(type) || !trustedPage())) {
    return route.abort('blockedbyclient');
  }
  if (!native && type !== 'document' && type !== 'script') return route.continue();

  const response = await route.fetch({ maxRedirects: 0 });
  if (response.url() !== request.url() || (response.status() >= 300 && response.status() < 400)) {
    return route.abort('blockedbyclient');
  }
  if (!native) return route.fulfill({ response });
  if (!response.ok() || !trustedPage()) return route.abort('blockedbyclient');
  const body = await response.json();
  const hashes = body.provenance?.fileHashes;
  if (!hashes || Object.keys(hashes).length !== Object.keys(fileHashes).length ||
      Object.entries(fileHashes).some(([file, hash]) => !hash || hashes[file] !== hash)) return route.abort('blockedbyclient');
  if (!trustedPage()) return route.abort('blockedbyclient');
  return route.fulfill({ response, json: replaceNative(body) });
}

// RENDER_PACK=<map[:floors]> stills any Detailed pack floor instead of the Chalet flow.
async function capturePack() {
  require('node:child_process').execFileSync(process.execPath, ['--experimental-strip-types',
    path.join(__dirname, 'render-pack.mjs'), process.env.RENDER_PACK, ...process.argv.slice(2)], { stdio: 'inherit' });
}

async function main() {
  const origin = privateCacheOrigin(base);
  await mkdir(destination, { recursive: true });
  // RENDER_UNCAPPED lifts vsync so a benchmark can see frame cost below the refresh interval.
  const browser = await chromium.launch({ channel: 'msedge', headless: !process.env.RENDER_HEADED,
    args: process.env.RENDER_HARDWARE ? process.env.RENDER_UNCAPPED ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 },
      serviceWorkers: cachePath ? 'block' : 'allow',
      deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const errors = [];
    let cache = null;
    let nativeLoads = 0;
    let roundRate = null;
    if (cachePath) {
      cache = JSON.parse(await readFile(cachePath, 'utf8'));
      const source = cache.rounds.find(entry => entry.number === round);
      assert.equal(cache.provenance.matchId, '48e4a349-0714-4eb2-b94d-e9fb18da0988');
      assert.equal(cache.extractor, 'native_tracks/35');
      assert.equal(String(source.build), build);
      // Native cache containers omit trackRate. The full-rate cache name and
      // the dense vs. resampled crossing player's rows are checked before injection.
      roundRate = path.basename(cachePath).includes('-full-') ? 'full' : '5 Hz';
      assert.equal(source.tracks[cast().crossing].length, roundRate === 'full' ? 2207 : 458);
      await page.context().route('**/*', route => routePrivateCache(route, { page, origin, fileHashes: cache.provenance.fileHashes, replaceNative: body => {
        assert.equal(String(body.rounds.find(entry => entry.number === round)?.build), build);
        body.rounds = body.rounds.map(entry => entry.number === round
          ? { ...source, trackRate: roundRate === 'full' ? 'full' : '5hz' } : entry);
        nativeLoads++;
        return body;
      } }));
    }
    page.on('pageerror', error => { console.error(error); errors.push(error.message); });
    page.on('console', msg => { if (msg.type() === 'error' && /Shader Error|WebGLProgram/i.test(msg.text())) errors.push(msg.text()); });
    await page.addInitScript(() => {
      const roots = new Set();
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, inject: () => 1,
        onCommitFiberRoot: (_, root) => roots.add(root), onCommitFiberUnmount: () => {} };
      window.renderPilot = (selector) => {
        let theater, state;
        const visit = fiber => {
          if (!fiber) return;
          const props = fiber.memoizedProps;
          if (props?.clock?.seek && props?.presetNonce !== undefined && props?.detail?.window && props?.map?.map === 'chalet') theater = props;
          const candidate = props?.value?.getState?.();
          if (candidate?.gl?.domElement?.closest(selector)) state = candidate;
          visit(fiber.child);
          visit(fiber.sibling);
        };
        for (const root of roots) visit(root.current);
        return { theater, state };
      };
      // The AO composer renders several passes and three resets its counters per pass,
      // so count one whole frame between resets.
      window.renderPilotCount = state => {
        const { info } = state.gl;
        const autoReset = info.autoReset;
        info.autoReset = false;
        info.reset();
        state.advance(performance.now());
        const counts = { calls: info.render.calls, triangles: info.render.triangles };
        info.autoReset = autoReset;
        return counts;
      };
      window.renderPilotStep = async state => {
        state.invalidate();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      };
      window.renderPilotLock = async (state, eye, target) => {
        const { camera, controls } = state;
        const near = (a, b) => Math.hypot(...a.map((n, i) => n - b[i])) < 1e-5;
        for (let attempt = 0; attempt < 12; attempt++) {
          controls.setLookAt(...eye, ...target, false);
          await window.renderPilotStep(state);
          if (near(camera.position.toArray(), eye)) {
            await window.renderPilotStep(state);
            if (near(camera.position.toArray(), eye) && near(controls.getTarget(camera.position.clone(), false).toArray(), target)) return;
          }
        }
        throw Error('Locked camera did not reach its requested pose');
      };
    });
    const route = '#review?' + new URLSearchParams({ match, round, workspace: 'aim',
      player: cast().viewer, floor: 'B', t: 116 });
    await page.goto((cachePath ? origin : base) + '/' + route);
    await page.addStyleTag({ content: '.topbar, .review-header { position: static !important; }' });
    const select = page.locator('.replay-3d__choice select');
    const option = select.locator('option').filter({ hasText: /^1:49/ }).filter({ hasText: cast().second });
    await option.waitFor({ state: 'attached', timeout: 30000 });
    const encounter = Number(await option.getAttribute('value'));
    await select.selectOption(String(encounter));
    await page.locator(stage + ' canvas').waitFor({ timeout: 20000 }).catch(async error => { console.error((await page.locator('body').innerText()).slice(-3200)); throw error; });
    await page.locator(stage + ' canvas').scrollIntoViewIfNeeded();
    await page.waitForFunction(selector => {
      const { state, theater } = window.renderPilot(selector);
      if (!state?.controls?.setLookAt || !theater?.openings?.some(c => Math.abs(c.time - 120.968464) < 1e-6)) return false;
      let ready = false;
      state.scene.traverseVisible(object => {
        if (object.userData.recapRoomSurface && object.material?.map?.image?.complete) ready = true;
      });
      return ready;
    }, stage);
    await page.evaluate(() => document.fonts.ready.then(() => true));

    const identity = await page.evaluate(stage => {
      const { theater } = window.renderPilot(stage);
      return { match: theater.detail.engagement.matchId, round: theater.detail.engagement.round,
        encounter: theater.detail.engagement.id, window: theater.detail.window, floor: theater.map.floors[theater.floorMode]?.name,
        actors: theater.detail.actors.map(actor => [actor.name, actor.track[0]?.[0], actor.track.at(-1)?.[0]]) };
    }, stage);
    assert.deepEqual([identity.match, identity.round, identity.encounter, identity.floor], [match, round, encounter, 'B']);
    assert.ok(identity.window.t0 <= 116 && identity.window.t1 >= 122 && identity.window.t1 < 137.47);
    if (cache) assert.ok(nativeLoads > 0, 'Saved-round cache route was never used');
    console.log(identity);
    await page.getByRole('toolbar', { name: 'Camera' }).getByRole('button', { name: 'Tactical', exact: true }).click();
    await page.waitForFunction(stage => window.renderPilot(stage).theater?.preset === 'overhead', stage);
    const quality = page.getByRole('group', { name: 'Rendering quality' });
    const setQuality = async mode => {
      const toggle = quality.getByRole('button', { name: mode, exact: true, includeHidden: true });
      if (await toggle.count()) {
        if (await toggle.getAttribute('aria-pressed') === 'true') return false;
        if (!await toggle.isVisible()) await toggle.locator('xpath=ancestor::details[1]').evaluate(el => { el.open = true; }).catch(() => {});
        await toggle.click();
        // The sheet loads after the first switch; wait for Detailed to settle either way.
        await page.waitForFunction(() => ![...document.querySelectorAll('.aim-stage-chip')].some(chip => chip.textContent.includes('loading')),
          null, { timeout: 60000 });
        await page.evaluate(stage => window.renderPilotStep(window.renderPilot(stage).state), stage);
        return true;
      }
      assert.equal(mode, 'Tactical');
      return false;
    };
    if (process.env.RENDER_PROP_SHOTS) {
      await captureProps(page, setQuality, { identity, roundRate, extractor: cache?.extractor ?? null, version: browser.version() });
      assert.deepEqual(errors, []);
      return;
    }
    const compared = new Map();
    const readView = mode => page.evaluate(async ({ stage, mode }) => {
      const initial = window.renderPilot(stage);
      const sample = () => {
        const { theater, state: { camera, controls } } = window.renderPilot(stage);
        return { selected: theater.selected, floor: theater.floorMode, position: camera.position.toArray(),
          quaternion: camera.quaternion.toArray(), projection: camera.projectionMatrix.toArray(),
          target: controls.getTarget(camera.position.clone(), false).toArray(),
          window: theater.detail.window, time: theater.clock.t, preset: theater.preset };
      };
      let previous;
      for (let attempt = 0; attempt < 30; attempt++) {
        initial.state.invalidate();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const { theater, state } = window.renderPilot(stage);
        if (theater.renderQuality !== mode.toLowerCase() || theater.clock.playing) continue;
        const current = sample();
        const target = state.controls.getTarget(state.camera.position.clone()).toArray();
        const position = state.controls.getPosition(state.camera.position.clone()).toArray();
        const near = (a, b) => Math.hypot(...a.map((n, i) => n - b[i])) <= 1e-6;
        if (previous && near(current.target, target) && near(current.position, position) &&
            ['position', 'quaternion', 'projection', 'target'].every(key => near(current[key], previous[key]))) return current;
        previous = current;
      }
      throw Error('Paused camera and controls did not settle');
    }, { stage, mode });
    const toggleChecks = [];
    const compareToggle = async (from, to) => {
      const before = await readView(from);
      assert.ok(await setQuality(to));
      const after = await readView(to);
      for (const key of ['position', 'quaternion', 'projection', 'target']) {
        assertClose(after[key], before[key], 1e-6, `Paused quality toggle changed camera ${key}`);
      }
      for (const key of ['selected', 'floor', 'window', 'time', 'preset']) assert.deepEqual(after[key], before[key]);
      toggleChecks.push({ from, to, before, after });
    };
    await page.evaluate(stage => window.renderPilot(stage).theater.clock.setPlaying(false), stage);
    let previousMode = 'Tactical';
    for (const mode of modes) {
      if (mode !== previousMode) await compareToggle(previousMode, mode);
      previousMode = mode;
      for (const name of shots) {
        const offset = angles[name];
        assert.ok(offset, `Unknown camera ${name}`);
        const aim = name === 'figure' ? [8.39, -2.48, -2.8] : name === 'garage' ? [6.0, 14.8, -3] : target;
        const eye = offset.map((v, i) => v + aim[i]);
        const boundary = ['overhead', 'side'].includes(name)
          ? [['before-cut', breachTime - .001], ['after-cut', breachTime + .001]] : [];
        const times = name === 'figure' || name === 'garage' ? [['116', 116]]
          : [['116', 116], ...boundary, ['122', 122], ['rewind-116', 116]];
        let first;
        for (const [suffix, time] of times) {
          const manifest = await page.evaluate(async ({ stage, time, target, eye, name, basement }) => {
            const { theater, state } = window.renderPilot(stage);
            const { camera, controls, gl, scene, size } = state;
            theater.clock.setPlaying(false);
            theater.clock.seek(time);
            if (name === 'figure') theater.onSelect(theater.detail.actors.find(actor => actor.name === basement));
            else theater.onDeselect();

            await window.renderPilotStep(state);
            await window.renderPilotLock(state, eye, target);
            const position = camera.position.toArray();
            const context = gl.getContext();
            const debug = context.getExtension('WEBGL_debug_renderer_info');
            const counts = [];
            const assets = new Set();
            const roots = {};
            let armorMeshes = 0;
            let roomLabelMeshes = 0;
            let cutMesh, slab;
            const landmarks = [];
            const v = camera.position.clone();
            let basementSlabs = 0;
            scene.traverseVisible(object => {
              if (object.name === 'Opening outlines') counts.push(object.count);
              if (object.name === 'Room labels') roomLabelMeshes++;
              if (object.userData.replayActor) {
                v.setFromMatrixPosition(object.matrixWorld);
                const world = v.toArray();
                v.project(camera);
                roots[object.userData.replayActor] = { world, pixel: [(1 + v.x) * size.width / 2, (1 - v.y) * size.height / 2],
                  anchorInFrustum: Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) <= 1 };
              }
              if (object.userData.detailProps) landmarks.push(...object.userData.detailProps.replaced);
              if (object.material?.name === 'Detailed figure armor') armorMeshes++;
              if (object.userData.breakable && object.userData.floorName === 'B') cutMesh = object;
              if (object.material?.customProgramCacheKey?.().startsWith('detail-slab:')) {
                slab = object;
                basementSlabs++;
              }
              if (object.material?.map?.image?.src) assets.add(new URL(object.material.map.image.src).pathname);
            });
            const ray = new state.raycaster.constructor();
            const wallZ = theater.map.floors[0].zBase;
            const wallHits = (x, height) => {
              ray.set(v.set(x, -3.6, wallZ + height), camera.position.clone().set(0, 1, 0));
              return ray.intersectObject(cutMesh, false).filter(hit => {
                const panel = cutMesh.userData.panels[hit.instanceId];
                return panel.a[0] === 6.62 && panel.b[0] === 10.39 && panel.a[1] === -2.95;
              }).map(hit => hit.point.toArray());
            };
            const matrix = camera.matrixWorld.clone();
            const supports = [];
            cutMesh.userData.panels.forEach((panel, i) => {
              if (panel.a[0] !== 6.62 || panel.b[0] !== 10.39 || panel.a[1] !== -2.95) return;
              cutMesh.getMatrixAt(i, matrix);
              const [halfWidth, halfHeight] = [matrix.elements[0] / 2, matrix.elements[10] / 2];
              const [x, , z] = matrix.elements.slice(12, 15);
              if (Math.abs(z - halfHeight - wallZ) < .001) supports.push([x - halfWidth, x + halfWidth]);
            });
            const cut = { gap: wallHits(8.39, 1), left: wallHits(7.34, 1), right: wallHits(9.44, 1),
              lintel: wallHits(8.39, 2.075), supports };
            let contact = null;
            if (slab) {
              const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
              slab.material.onBeforeCompile(shader);
              const { contactMap, contactBounds } = shader.uniforms;
              const image = contactMap.value.image;
              const { x, y, z: width, w: depth } = contactBounds.value;
              const ctx = image.getContext('2d');
              const alpha = (u, v) => ctx.getImageData(Math.floor((u - x) / width * image.width),
                Math.floor((1 - (v - y) / depth) * image.height), 1, 1).data[3];
              contact = { gap: alpha(8.39, -2.95), left: alpha(7.18, -2.95), right: alpha(9.60, -2.95),
                windowBase: alpha(13.29, 22), door: alpha(-1.8, -12.35) };
            }
            const badges = [...document.querySelectorAll('.aim-3d-identity')].map(badge =>
              [badge.textContent, badge.style.visibility]);
            return { time: theater.clock.t, camera: { position, quaternion: camera.quaternion.toArray(),
              projection: camera.projectionMatrix.toArray(), target: controls.getTarget(v, false).toArray() }, viewport: size,
              buffer: [context.drawingBufferWidth, context.drawingBufferHeight], dpr: devicePixelRatio,
              gpu: debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
              openings: counts, actor: window.renderPilot(stage).theater.selected, assets: [...assets], ...window.renderPilotCount(state),
              roots, armorMeshes, landmarks, basementSlabs, roomLabelMeshes, cut, contact, badges, preset: theater.preset };
          }, { stage, time, target: aim, eye, name, basement: cast().basement });
          assert.equal(manifest.time, time);
          assert.equal(manifest.preset, 'overhead');
          const open = time >= breachTime;
          assert.ok(manifest.cut.left.length && manifest.cut.right.length, 'Both rendered jamb regions must have wall geometry');
          assert.equal(Boolean(manifest.cut.gap.length), !open, 'Specific breach lane must open and restore on rewind');
          assertClose(manifest.cut.supports.flat(), open ? [6.62, 7.39, 9.39, 10.39] : [6.62, 10.39], .001,
            'Rendered wall base and jamb boundaries');
          if (name === 'side') assert.ok(manifest.cut.lintel.length, 'Side camera must retain the lintel');
          if (name === 'overhead') assert.equal(Boolean(manifest.cut.lintel.length), !open, 'Overhead lintel must reveal the passage');
          if (modes.includes('Detailed')) assert.equal(manifest.roomLabelMeshes, 1);
          if (suffix === '116') first = manifest;
          if (suffix === 'rewind-116') {
            for (const key of ['cut', 'openings', 'roots']) assert.deepEqual(manifest[key], first[key]);
            if (manifest.contact) for (const [point, alpha] of Object.entries(manifest.contact)) {
              // Canvas 2D can switch raster backends after repeated readbacks.
              assert.ok(Math.abs(alpha - first.contact[point]) <= 2, `Rewind changed contact at ${point}`);
            }
          }
          if (mode === 'Detailed') {
            assert.equal(manifest.basementSlabs, 1);
            const { gap, left, right, windowBase, door } = manifest.contact;
            assert.equal(gap > 0, !open, 'Contact shading must clear in the gap and restore on rewind');
            assert.ok(left > 0 && right > 0 && windowBase > 0, 'Jambs and the window base must retain contact');
            assert.equal(door, 0, 'Doorway must have no floating contact shading');
            if (name === 'garage') assert.deepEqual([...manifest.landmarks].sort(), ['dark-case', 'narrow-table', 'white-unit']);
            if (name === 'figure') {
              const root = manifest.roots[cast().basement];
              assert.equal(manifest.actor, cast().basement);
              assert.ok(root && manifest.armorMeshes > 0, 'Close shot must draw the basement player and the detailed armor');
              assert.ok(root.pixel.every((value, axis) => value >= 0 && value < (axis ? manifest.buffer[1] : manifest.buffer[0])));
            }
            const control = compared.get(`${name}-${suffix}`);
            if (control) {
              assert.deepEqual(manifest.openings, control.openings);
              assert.deepEqual(manifest.badges, control.badges);
              assert.deepEqual(manifest.cut, control.cut);
              assert.deepEqual(Object.keys(manifest.roots), Object.keys(control.roots));
              for (const [actor, root] of Object.entries(manifest.roots)) {
                const reference = control.roots[actor];
                assert.ok(Math.hypot(...root.world.map((n, i) => n - reference.world[i])) <= .001);
                assert.ok(Math.hypot(...root.pixel.map((n, i) => n - reference.pixel[i])) <= 1);
              }
            }
          } else compared.set(`${name}-${suffix}`, manifest);
          const stem = path.join(destination, mode.toLowerCase() + '-' + name + '-' + suffix);
          await page.locator(stage + ' canvas').screenshot({ path: stem + '.png', animations: 'disabled' });
          await writeFile(stem + '.json', JSON.stringify({ ...identity, ...manifest, mode, build,
            cache: cache?.extractor ?? null, roundRate,
            modelDerivedFeedLabel: '0:' + String(Math.round(Math.max(0, 45 - (time - 99.6)))).padStart(2, '0'), encounterRate: 'indexed, independent of round cache',
            browser: browser.version() }, null, 2));
        }
      }
    }
    if (modes.includes('Detailed') && previousMode === 'Detailed') {
      await compareToggle('Detailed', 'Tactical');
      if (shots.includes('oblique')) {
        // Back from Detailed, Tactical must draw what it drew before: compare with tactical-oblique-116.
        await page.evaluate(async ({ stage, eye, target }) => {
          const { theater, state } = window.renderPilot(stage);
          theater.clock.seek(116);
          theater.onDeselect();
          await window.renderPilotStep(state);
          await window.renderPilotLock(state, eye, target);
        }, { stage, target, eye: angles.oblique.map((v, i) => v + target[i]) });
        const back = path.join(destination, 'tactical-roundtrip-116.png');
        await page.locator(stage + ' canvas').screenshot({ path: back, animations: 'disabled' });
        if (modes[0] === 'Tactical') {
          // Coplanar Tactical faces can sort differently after a switch (KNOWN_ISSUES).
          const difference = await comparePixels(page, path.join(destination, 'tactical-oblique-116.png'), back);
          console.log('Tactical round trip', difference);
          await writeFile(path.join(destination, 'tactical-roundtrip.json'), JSON.stringify(difference, null, 2));
          assert.ok(difference.share <= ROUNDTRIP_SHARE, `Tactical changed after Detailed: ${JSON.stringify(difference)}`);
        }
      }
    }
    await writeFile(path.join(destination, 'paused-toggles.json'), JSON.stringify(toggleChecks, null, 2));
    if (modes.includes('Tactical') && modes.includes('Detailed')) {
      await verifyWheelPivots(page, setQuality);
      await captureWithoutRoomLabels(page, setQuality);
    }
    if (benchmarkSeconds) {
      const resourceCounts = [];
      const measure = () => page.evaluate(async stage => {
        const { state, theater } = window.renderPilot(stage);
        theater.clock.seek(122);
        state.invalidate();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { ...state.gl.info.memory, programs: state.gl.info.programs.length };
      }, stage);
      if (await quality.count()) {
        for (let i = 0; i < 10; i++) {
          const mode = i % 2 ? 'Tactical' : 'Detailed';
          await setQuality(mode);
          resourceCounts.push({ mode, ...await measure() });
        }
        await writeFile(path.join(destination, 'quality-switches.json'), JSON.stringify(resourceCounts, null, 2));
      }
      const runs = [];
      const order = modes.length > 1 ? ['Tactical', 'Detailed', 'Detailed', 'Tactical', 'Tactical', 'Detailed']
        : Array(3).fill(modes[0]);
      for (const mode of order) {
        await setQuality(mode);
        runs.push({ mode, ...await page.evaluate(async ({ stage, duration, target }) => {
          const { theater, state } = window.renderPilot(stage);
          const { controls, gl } = state;
          const clock = theater.clock;
          clock.seek(115);
          controls.setLookAt(target[0] - 8, target[1] - 11, target[2] + 12, ...target, false);
          state.invalidate();
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const rows = [];
          const memory = () => ({ ...gl.info.memory, programs: gl.info.programs.length });
          const before = memory();
          // The composer renders several passes, so count a whole frame between resets.
          const autoReset = gl.info.autoReset;
          gl.info.autoReset = false;
          const context = gl.getContext();
          const debug = context.getExtension('WEBGL_debug_renderer_info');
          const gpu = debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
          clock.setPlaying(true);
          await new Promise(resolve => {
            const start = performance.now();
            let prior = start;
            const frame = now => {
              const elapsed = now - start;
              rows.push({ elapsed, interval: now - prior, calls: gl.info.render.calls, triangles: gl.info.render.triangles });
              gl.info.reset();
              prior = now;
              if (elapsed >= duration) return resolve();
              if (!clock.playing || clock.t > 124) {
                clock.seek(115);
                clock.setPlaying(true);
              }
              const angle = elapsed / 3400;
              controls.setLookAt(target[0] - 8 + 2 * Math.sin(angle), target[1] - 11, target[2] + 12, ...target, false);
              requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
          });
          clock.setPlaying(false);
          // Vsync hides how long a frame takes, so also time forced frames, synced by a readback.
          const pixel = new Uint8Array(4);
          const frame = time => {
            const start = performance.now();
            clock.seek(time);
            state.advance(start);
            context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
            return performance.now() - start;
          };
          for (let i = 0; i < 30; i++) frame(116 + i / 60);
          const costs = Array.from({ length: 240 }, (_, i) => frame(116.5 + i / 60)).sort((a, b) => a - b);
          const cost = { median: costs[119], p95: costs[227], worst: costs[239] };
          // The breach and its rewind re-bake light and contact; time those single frames.
          await new Promise(resolve => setTimeout(resolve, 50));
          const cuts = [];
          for (let i = 0; i < 6; i++) cuts.push(frame(i % 2 ? 120.96 : 120.98));
          gl.info.autoReset = autoReset;
          const at = (key, q) => rows.map(row => row[key]).sort((a, b) => a - b)[Math.ceil(rows.length * q) - 1];
          return { rows, gpu, median: at('interval', .5), p95: at('interval', .95), worst: at('interval', 1),
            calls: at('calls', .5), triangles: at('triangles', .5), cost, cutFrames: cuts, before, after: memory(), gpuTiming: null };
        }, { stage, duration: benchmarkSeconds * 1000, target }) });
      }
      const csv = ['mode,run,elapsed_ms,cpu_interval_ms,frame_calls,frame_triangles',
        ...runs.flatMap(({ mode, rows }, i) => rows.map(r => [mode, i + 1, r.elapsed, r.interval, r.calls, r.triangles].join(',')))];
      await writeFile(path.join(destination, 'frame-times.csv'), csv.join('\n') + '\n');
      await writeFile(path.join(destination, 'benchmark.json'), JSON.stringify(runs.map(({ rows, ...run }) =>
        ({ ...run, frames: rows.length })), null, 2));
    }
    if (process.env.RENDER_STRESS) await verifyFailClosed(page, setQuality);
    if (modes.includes('Tactical') && modes.includes('Detailed') && !process.env.RENDER_STRESS) {
      await verifyFloorCoverage(page, setQuality, select);
      await verifyCleanView(page, setQuality, select, encounter);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

/** Label-free stills of the modelled props, optionally with a neutral clay override. */
async function captureProps(page, setQuality, context) {
  const names = process.env.RENDER_PROP_SHOTS === 'all' ? Object.keys(PROP_CAMERAS) : process.env.RENDER_PROP_SHOTS.split(',');
  const variants = (process.env.RENDER_PROP_LOOKS || 'clay,colour').split(',');
  const mode = process.env.RENDER_PROP_MODE || 'Detailed';
  await setQuality(mode);
  // Stills use the viewer's own Clean view toggle, so the capture also exercises it.
  // RENDER_PROP_OVERLAYS keeps the analysis overlays (and room labels off) for comparison.
  const cleanToggle = page.getByRole('button', { name: 'Clean view', exact: true, includeHidden: true });
  const reveal = async control => {
    if (!await control.isVisible()) await control.locator('xpath=ancestor::details[1]').evaluate(el => { el.open = true; }).catch(() => {});
  };
  const clean = !process.env.RENDER_PROP_OVERLAYS;
  if (clean) {
    await reveal(cleanToggle);
    await cleanToggle.click();
  } else {
    const labels = page.getByRole('checkbox', { name: 'Show room labels', exact: true });
    await reveal(labels);
    await labels.uncheck();
  }
  if (mode === 'Detailed') await page.waitForFunction(stage => {
    let ready = false;
    window.renderPilot(stage).state.scene.traverseVisible(object => { if (object.userData.detailProps) ready = true; });
    return ready;
  }, stage);
  const report = [];
  for (const name of names) {
    const camera = PROP_CAMERAS[name];
    assert.ok(camera, `Unknown prop camera ${name}`);
    const times = camera.cut ? [['-before', breachTime - .001], ['-after', breachTime + .001], ['-rewind', 116]] : [['', 116]];
    for (const look of variants) for (const [moment, time] of times) {
      const info = await page.evaluate(async ({ stage, camera, look, time }) => {
        const { theater, state } = window.renderPilot(stage);
        const { gl, scene } = state;
        theater.clock.setPlaying(false);
        theater.clock.seek(time);
        theater.onDeselect();
        let props = null;
        scene.traverseVisible(object => { if (object.userData.detailProps) props = object.userData.detailProps; });
        props?.setClay(look === 'clay');
        await window.renderPilotStep(state);
        await window.renderPilotLock(state, camera.eye, camera.target);
        const glContext = gl.getContext();
        const debug = glContext.getExtension('WEBGL_debug_renderer_info');
        return { gpu: debug ? glContext.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null, time: theater.clock.t,
          ...window.renderPilotCount(state),
          props: props && { count: props.ids.length, replaced: props.replaced, failed: props.failed,
            triangles: props.stats.triangles, meshes: props.stats.meshes, perProp: props.stats.perProp } };
      }, { stage, camera, look, time });
      if (mode === 'Detailed') {
        assert.ok(info.props?.count > 0, `${name}: no Detailed props`);
        assert.deepEqual(info.props.failed, [], `${name}: failed props`);
        assert.ok(info.calls > 1 && info.triangles > 1, `${name}: frame was not counted`);
      }
      const stem = `${look}-${name}${moment}${clean ? '' : '-overlays'}`;
      // The exit button is the one thing Clean view leaves on the stage; keep it out of the still.
      await page.locator(stage + ' canvas').screenshot({ path: path.join(destination, stem + '.png'), animations: 'disabled',
        style: '.aim-clean-exit, .aim-focus-toggle { visibility: hidden !important; }' });
      report.push({ name, look, mode, ...camera, ...info });
      console.log(stem, 'calls', info.calls, 'tris', info.triangles, 'props', info.props?.count, info.props?.triangles, info.props?.meshes);
    }
  }
  console.log('GPU', report[0]?.gpu, report[0]?.props?.failed);
  await writeFile(path.join(destination, 'prop-shots.json'), JSON.stringify({ ...context, shots: report }, null, 2));
}

const ROUNDTRIP_SHARE = .005;

/** Share of pixels whose largest channel differs by more than 8 of 255. */
async function comparePixels(page, first, second) {
  const images = await Promise.all([first, second].map(async file => 'data:image/png;base64,' + (await readFile(file)).toString('base64')));
  return page.evaluate(async images => {
    const [a, b] = await Promise.all(images.map(async source => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height);
    }));
    if (a.width !== b.width || a.height !== b.height) return { share: 1, size: [a.width, a.height, b.width, b.height] };
    let changed = 0, largest = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const delta = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
      largest = Math.max(largest, delta);
      if (delta > 8) changed++;
    }
    return { share: changed / (a.width * a.height), changed, largest, tolerance: 'at most 0.5% of pixels past 8/255' };
  }, images);
}

/** A valid image that is not the traced sheet. */
function solidPng(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), data.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(Buffer.alloc((width * 3 + 1) * height, 0))), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Missing, wrong-sized and still-loading sheets must all draw exactly the published view:
 * same meshes, furniture, walls, lights and renderer state as Tactical, and no Detailed claim.
 */
async function verifyFailClosed(page, setQuality) {
  const sheet = '**/blueprints/chalet-1.jpg';
  const tracks = page.getByRole('button', { name: 'Top-down tracks', exact: true });
  await tracks.click();
  await page.getByRole('img', { name: /^Top-down encounter tracks/ }).waitFor();
  assert.equal(await page.locator(stage + ' canvas').count(), 0);
  assert.equal(await page.getByRole('group', { name: 'Rendering quality' }).count(), 0);
  const published = () => page.evaluate(async stage => {
    const { theater, state } = window.renderPilot(stage);
    theater.clock.setPlaying(false);
    theater.clock.seek(122);
    for (let i = 0; i < 3; i++) await window.renderPilotStep(state);
    const scene = [], roots = [];
    let guides = 0, furniture = 0, detailed = 0;
    const widths = new Set();
    state.scene.traverseVisible(object => {
      if (object.userData.replayActor) roots.push(object.userData.replayActor);
      if (object.name === 'Opening outlines') guides += object.count;
      if (object.userData.recapProp || object.userData.recapPropEdge) furniture++;
      const key = object.material?.customProgramCacheKey?.() ?? '';
      if (object.userData.detailProps || /^Detailed/.test(object.name) || /^Detailed/.test(object.material?.name ?? '') || key.startsWith('detail')) detailed++;
      if (object.material?.map?.image?.width) widths.add(object.material.map.image.width);
      if (object.isMesh || object.isLine) scene.push([object.type, object.name, object.material?.name ?? '', key.slice(0, 60),
        object.isInstancedMesh ? object.count : ''].join('|'));
      if (object.isLight) scene.push([object.type, object.color.getHex(), object.intensity].join('|'));
    });
    const { gl } = state;
    return { time: theater.clock.t, scene, roots, guides, furniture, detailed, widths: [...widths],
      renderer: [gl.autoClear, gl.toneMapping, gl.toneMappingExposure, Boolean(state.scene.environment)],
      chips: [...document.querySelectorAll('.aim-stage-chip')].map(chip => chip.textContent) };
  }, stage);
  const records = [];
  let requests = 0;
  for (const [name, handler] of [
    ['missing', route => route.abort('failed')],
    ['wrong-size', route => route.fulfill({ contentType: 'image/png', body: solidPng(800, 450) })],
    ['slow', async route => { await new Promise(resolve => setTimeout(resolve, 8000)); await route.continue(); }],
  ]) {
    await page.unroute(sheet);
    requests = 0;
    await page.route(sheet, async route => { requests++; await handler(route); });
    await page.reload();
    await page.locator(stage + ' canvas').waitFor({ timeout: 60000 });
    await page.locator(stage + ' canvas').scrollIntoViewIfNeeded();
    await page.waitForFunction(stage => window.renderPilot(stage).theater?.openings?.length && window.renderPilot(stage).state?.controls, stage, { timeout: 60000 });
    await setQuality('Tactical');
    if (name !== 'slow') await page.waitForTimeout(1500);
    const tactical = await published();
    assert.ok(requests > 0, `${name}: the sheet was never requested`);
    const toggle = page.getByRole('group', { name: 'Rendering quality' }).getByRole('button', { name: 'Detailed', exact: true, includeHidden: true });
    if (!await toggle.isVisible()) await toggle.locator('xpath=ancestor::details[1]').evaluate(el => { el.open = true; });
    await toggle.click();
    const expected = name === 'slow' ? 'Detailed loading…' : 'Detailed unavailable · published view';
    await page.getByText(expected, { exact: true }).waitFor();
    const held = await published();
    assert.ok(held.chips.includes(expected), `${name}: ${held.chips}`);
    assert.equal(await page.getByText(/^Detailed · /).count(), 0, `${name}: claims Detailed`);
    assert.equal(held.detailed, 0, `${name}: Detailed geometry or materials drawn`);
    assert.ok(held.furniture > 0, `${name}: published furniture is gone`);
    const recorder = await page.evaluate(stage => window.renderPilot(stage).theater.detail.actors.find(actor => actor.role === 'player').name, stage);
    assert.ok(held.roots.includes(recorder) && held.guides > 0);
    assert.equal(held.furniture, tactical.furniture);
    assert.deepEqual(held.scene, tactical.scene, `${name}: the view differs from the published one`);
    assert.deepEqual(held.renderer, tactical.renderer);
    if (name === 'wrong-size') assert.ok(held.widths.includes(800), 'the wrong image never loaded');
    await page.locator(stage + ' canvas').screenshot({ path: path.join(destination, name + '-sheet.png') });
    if (name === 'slow') {
      await page.getByText(/^Detailed (partial )?· Chalet B$/).waitFor({ timeout: 90000 });
      const ready = await published();
      assert.ok(ready.detailed > 0, 'positive control: the same probe sees the finished Detailed scene');
    }
    records.push({ name, requests, chips: held.chips, furniture: held.furniture, meshes: held.scene.length });
  }
  await page.unroute(sheet);
  await writeFile(path.join(destination, 'fail-closed.json'), JSON.stringify(records, null, 2));
  console.log('Fail closed', records);
}

/**
 * Clean view must drop every overlay class and give the same view back, by button or by Esc,
 * with focus left on the stage. Each class needs a case where it is on screen first.
 */
async function verifyCleanView(page, setQuality, select, encounter) {
  // The breach encounter has opening guides after its cut and two elimination events.
  await select.selectOption(String(encounter));
  await page.waitForFunction(({ stage, encounter }) => {
    const { theater, state } = window.renderPilot(stage);
    return theater?.detail.engagement.id === encounter && theater.openings.length > 0 && Boolean(state?.controls?.setLookAt);
  }, { stage, encounter });
  const floors = page.getByRole('group', { name: 'Plan floor', exact: true });
  const tacticalCamera = page.getByRole('toolbar', { name: 'Camera' }).getByRole('button', { name: 'Tactical', exact: true });
  const toggle = page.getByRole('button', { name: 'Clean view', exact: true, includeHidden: true });
  const exit = page.getByRole('button', { name: /^Exit clean view/ });
  const reveal = async control => {
    if (!await control.isVisible()) await control.locator('xpath=ancestor::details[1]').evaluate(el => { el.open = true; });
  };
  const snapshot = () => page.evaluate(async stage => {
    const { theater, state } = window.renderPilot(stage);
    const { camera, scene } = state;
    await window.renderPilotStep(state);
    await window.renderPilotStep(state);
    const drawn = name => {
      let count = 0;
      const walk = (object, inside) => {
        if (!object.visible) return;
        const hit = inside || object.name === name;
        if (hit && (object.isMesh || object.isLine)) count += object.name === 'Opening outlines' ? object.count : 1;
        object.children.forEach(child => walk(child, hit));
      };
      walk(scene, false);
      return count;
    };
    const shown = selector => [...document.querySelectorAll(selector)]
      .filter(el => getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length).length;
    let figures = 0;
    scene.traverseVisible(object => { if (object.userData.replayActor) figures++; });
    return {
      kept: { time: theater.clock.t, playing: theater.clock.playing, selected: theater.selected ?? null,
        floor: theater.floorMode, preset: theater.preset, quality: theater.renderQuality, roomLabels: theater.showRoomLabels,
        position: camera.position.toArray().map(n => +n.toFixed(4)), quaternion: camera.quaternion.toArray().map(n => +n.toFixed(4)) },
      overlays: {
        rays: drawn('Aim rays'), trails: drawn('Actor trail'), rings: drawn('Actor ring'), hatches: drawn('Hatch markers'),
        activity: drawn('Activity markers'), events: drawn('Event overlay'), guides: drawn('Opening outlines'), labels: drawn('Room labels'),
        chips: shown('.aim-stage-chip'), legend: shown('.aim-stage__legend'), telemetry: shown('.aim-stage__telemetry'),
        eventText: shown('.aim-stage-event'), eventLabels: shown('.aim-event-3d-label'), badges: shown('.aim-3d-identity'),
        navigation: shown('.camera-nav-pad'),
      },
      figures,
    };
  }, stage);
  const classes = ['rays', 'trails', 'rings', 'hatches', 'activity', 'events', 'guides', 'labels', 'chips', 'legend',
    'telemetry', 'eventText', 'eventLabels', 'badges', 'navigation'];
  const seen = new Set();
  const records = [];
  for (const { mode, floor } of [{ mode: 'Tactical', floor: 'all' }, { mode: 'Detailed', floor: 'follow' }, { mode: 'Detailed', floor: 'B' }]) {
    await setQuality(mode);
    if (floor === 'B') await floors.getByRole('button', { name: 'B', exact: true }).click();
    else {
      await floors.getByRole('button', { name: 'Follow', exact: true }).click();
      await page.waitForFunction(stage => window.renderPilot(stage).theater?.floorMode === 'auto', stage);
      if (floor === 'all') {
        await page.locator(stage).press('f');
        await page.waitForFunction(stage => window.renderPilot(stage).theater?.floorMode === 'all', stage);
      }
    }
    if (floor === 'B') await page.getByText('Detailed · Chalet B', { exact: true }).waitFor();
    await page.evaluate(async stage => {
      const { theater, state } = window.renderPilot(stage);
      theater.clock.setPlaying(false);
      theater.clock.seek(121.5);
      theater.onSelect(theater.detail.actors.find(actor => actor.role === 'player'));
      await window.renderPilotStep(state);
    }, stage);
    // Selecting a player follows them, so choose the Tactical camera afterwards.
    await tacticalCamera.click();
    await page.waitForFunction(stage => window.renderPilot(stage).theater?.preset === 'overhead', stage);
    // The camera eases to the preset; wait until it rests before comparing poses.
    let before = await snapshot();
    for (let attempt = 0; attempt < 30; attempt++) {
      await page.waitForTimeout(300);
      const next = await snapshot();
      const rested = JSON.stringify(next.kept) === JSON.stringify(before.kept) && JSON.stringify(next.overlays) === JSON.stringify(before.overlays);
      before = next;
      if (rested) break;
    }
    console.log('Clean view case', mode, floor, before.kept, before.figures, before.overlays);
    await page.screenshot({ path: path.join(destination, 'clean-before-' + mode + '-' + floor + '.png') });
    assert.equal(before.kept.selected, await page.evaluate(stage => window.renderPilot(stage).theater.detail.actors
      .find(actor => actor.role === 'player').name, stage), 'the selection is read, not null');
    assert.ok(before.figures > 0);
    const present = classes.filter(key => before.overlays[key] > 0);
    present.forEach(key => seen.add(key));
    if (floor === 'B') assert.deepEqual(classes.filter(key => !present.includes(key)), ['hatches'],
      'every overlay the isolated floor can show is on screen before the toggle');
    for (const leave of ['button', 'Escape']) {
      await reveal(toggle);
      await toggle.focus();
      await page.keyboard.press('Enter');
      await exit.waitFor();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      const during = await snapshot();
      for (const key of classes) assert.equal(during.overlays[key], 0, `${mode} ${floor}: ${key} stays in clean view`);
      assert.equal(during.figures, before.figures, 'Player figures stay in clean view');
      assert.deepEqual(during.kept, before.kept);
      if (leave === 'button') await exit.click();
      else {
        await exit.focus();
        await page.keyboard.press('Escape');
      }
      await exit.waitFor({ state: 'detached' });
      assert.ok(await page.evaluate(stage => document.activeElement === document.querySelector(stage), stage),
        `Leaving by ${leave} must leave focus on the stage`);
      let after = await snapshot();
      // Identity badges and labels are placed from the frame loop, so give them a few frames to return.
      for (let attempt = 0; attempt < 30 && JSON.stringify(after.overlays) !== JSON.stringify(before.overlays); attempt++) after = await snapshot();
      assert.deepEqual(after.kept, before.kept);
      assert.deepEqual(after.overlays, before.overlays, 'Leaving clean view restores the same overlays');
      records.push({ mode, floor, leave, before, during, after });
    }
    // With focus on the stage, Left steps a sample and never changes the round.
    const route = await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('round'));
    await page.keyboard.press('ArrowLeft');
    const stepped = await snapshot();
    assert.ok(stepped.kept.time < before.kept.time && before.kept.time - stepped.kept.time < 1.5, `Left stepped to ${stepped.kept.time}`);
    assert.equal(await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('round')), route);
    assert.equal(await select.inputValue(), String(encounter));
  }
  assert.deepEqual(classes.filter(key => !seen.has(key)), [], 'each overlay class had a positive control');
  // A remembered but ineffective Clean view must not swallow Esc on the track view.
  await reveal(toggle);
  await toggle.click();
  await page.getByRole('button', { name: 'Top-down tracks', exact: true }).click();
  await page.getByRole('img', { name: /^Top-down encounter tracks/ }).waitFor();
  const focus = page.locator('.aim-focus-toggle').first();
  await reveal(focus);
  await focus.click();
  await page.getByRole('dialog', { name: 'Encounter focus view' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Encounter focus view' }).waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: '3D encounter', exact: true }).click();
  await exit.waitFor();
  // Effective again: one Esc leaves clean view and only clean view.
  await page.keyboard.press('Escape');
  await exit.waitFor({ state: 'detached' });
  await writeFile(path.join(destination, 'clean-view.json'), JSON.stringify(records, null, 2));
}

async function verifyWheelPivots(page, setQuality) {
  const records = {};
  const cases = {
    stair: { world: [-14.25, -11.125, -1.9], aim: [-14.25, -11.125, -2.5] },
    left: { world: [7.01, -2.95, -1.6], aim: target },
    right: { world: [9.89, -2.95, -1.6], aim: target },
  };
  for (const mode of ['Tactical', 'Detailed']) {
    await setQuality(mode);
    records[mode] = {};
    for (const [kind, { world, aim }] of Object.entries(cases)) {
      const samePixel = records.Tactical[kind]?.pixel ?? null;
      const sample = await page.evaluate(async ({ stage, kind, world, aim, samePixel }) => {
        const { theater, state } = window.renderPilot(stage);
        const { camera, controls, scene, gl } = state;
        theater.clock.seek(122);
        await window.renderPilotStep(state);
        await window.renderPilotLock(state, [aim[0] + .01, aim[1] - .01, aim[2] + 12], aim);
        const canvas = gl.domElement;
        const rect = canvas.getBoundingClientRect();
        const position = camera.position.clone();
        const ndc = position.clone().fromArray(world).project(camera);
        const requested = samePixel ?? [(1 + ndc.x) * rect.width / 2, (1 - ndc.y) * rect.height / 2];
        const deltaY = -80;
        const event = new WheelEvent('wheel', { bubbles: true, deltaY,
          clientX: Math.round(rect.left + requested[0]), clientY: Math.round(rect.top + requested[1]) });
        const pixel = [event.clientX - rect.left, event.clientY - rect.top];
        const ray = new state.raycaster.constructor();
        ray.setFromCamera({ x: 2 * pixel[0] / rect.width - 1, y: 1 - 2 * pixel[1] / rect.height }, camera);
        const expectedObjects = [];
        scene.traverseVisible(object => {
          if (kind === 'stair' && object.userData.minedStair && object.parent.parent.userData.stairEndpoints?.[0] === 0 &&
              !object.userData.recapWall && !object.userData.recapRoomSurface && !object.userData.recapProp) expectedObjects.push(object);
          if (kind !== 'stair' && object.userData.breakable && object.userData.floorName === 'B') expectedObjects.push(object);
        });
        const hit = ray.intersectObjects(expectedObjects, false).find(hit => {
          if (kind === 'stair') return true;
          const panel = hit.object.userData.panels[hit.instanceId];
          return panel.a[0] === 6.62 && panel.b[0] === 10.39 && panel.a[1] === -2.95;
        });
        if (!hit || hit.point.distanceTo(position.clone().fromArray(world)) > .1) {
          throw Error(`Locked ${kind} pixel did not hit the intended geometry: ${hit?.point.toArray()}`);
        }
        // The real wheel handler applies P' = pivot + s * (P - pivot).
        // Recover the picked point from camera movement, including the fallback if it were used.
        canvas.dispatchEvent(event);
        await window.renderPilotStep(state);
        const scale = Math.exp(deltaY * .0015);
        const pivot = controls.getPosition(position.clone(), false).addScaledVector(position, -scale).divideScalar(1 - scale);
        return { pixel, pivot: pivot.toArray(), expected: hit.point.toArray() };
      }, { stage, kind, world, aim, samePixel });
      assertClose(sample.pivot, sample.expected, .001, `${mode} wheel pivot at ${kind}`);
      if (samePixel) {
        assert.deepEqual(sample.pixel, samePixel);
        assertClose(sample.pivot, records.Tactical[kind].pivot, .001, `Quality changed wheel pivot at ${kind}`);
      }
      records[mode][kind] = sample;
    }
  }
  await writeFile(path.join(destination, 'wheel-pivots.json'), JSON.stringify(records, null, 2));
}

async function captureWithoutRoomLabels(page, setQuality) {
  const labels = page.getByRole('checkbox', { name: 'Show room labels', exact: true });
  assert.ok(await labels.isChecked(), 'Room labels should be enabled by default');
  const folder = path.join(destination, 'room-recognition');
  await mkdir(folder, { recursive: true });
  // Keep the shot key and camera metadata outside the images prepared for reviewers.
  const key = [];
  for (const [index, { aim, offset }] of [
    { aim: target, offset: angles.oblique },
    { aim: [6, 14.8, -3], offset: angles.garage },
  ].entries()) {
    for (const [modeIndex, mode] of ['Tactical', 'Detailed'].entries()) {
      await setQuality(mode);
      if (!await labels.isVisible()) await labels.locator('xpath=ancestor::details[1]').evaluate(el => { el.open = true; });
      await labels.uncheck();
      await page.waitForFunction(stage => {
        const { theater, state } = window.renderPilot(stage);
        return theater?.showRoomLabels === false && state && !state.scene.getObjectByName('Room labels');
      }, stage, { timeout: 5000 }).catch(async error => {
        const observed = await page.evaluate(stage => {
          const { theater, state } = window.renderPilot(stage);
          return [theater.showRoomLabels, !!state.scene.getObjectByName('Room labels')];
        }, stage);
        throw Error(`Room labels did not clear: ${observed}`, { cause: error });
      });
      const camera = await page.evaluate(async ({ stage, aim, offset }) => {
        const { theater, state } = window.renderPilot(stage);
        theater.clock.seek(122);
        await window.renderPilotStep(state);
        await window.renderPilotLock(state, aim.map((value, i) => value + offset[i]), aim);
        const drawn = state.scene.getObjectByName('Room labels');
        if (theater.showRoomLabels || drawn) throw Error('Room names remain in the recognition capture');
        return { time: theater.clock.t, position: state.camera.position.toArray(), quaternion: state.camera.quaternion.toArray(),
          projection: state.camera.projectionMatrix.toArray(), target: state.controls.getTarget(state.camera.position.clone(), false).toArray() };
      }, { stage, aim, offset });
      const filename = `shot-${1 + index * 2 + (index === 0 ? 1 - modeIndex : modeIndex)}.png`;
      await page.locator(stage + ' canvas').screenshot({ path: path.join(folder, filename), animations: 'disabled',
        style: '.aim-stage-chip { visibility: hidden !important; }' });
      key.push({ filename, pair: index + 1, mode, ...camera });
      if (modeIndex) for (const field of ['position', 'quaternion', 'projection', 'target']) {
        assertClose(camera[field], key.at(-2)[field], 1e-6, `Recognition camera changed ${field}`);
      }
    }
  }
  await labels.check();
  await writeFile(path.join(destination, 'room-recognition-key.json'), JSON.stringify(key, null, 2));
}

async function verifyFloorCoverage(page, setQuality, select) {
  // This earlier saved encounter contains actors on B, 1F and 2F. The breach
  // encounter only contains basement actors, even with every floor enabled.
  await select.selectOption('50324');
  await page.waitForFunction(stage => {
    const { theater, state } = window.renderPilot(stage);
    return theater?.detail.engagement.id === 50324 && Boolean(state?.controls?.setLookAt);
  }, stage);
  const floors = page.getByRole('group', { name: 'Plan floor', exact: true });
  const results = [];
  for (const { floor, actors, slabCount, badge } of [
    { floor: 'auto', actors: [cast().basement, cast().first, cast().second], slabCount: 1, badge: 'Detailed partial · Chalet B' },
    { floor: 'all', actors: [cast().basement, cast().first, cast().second], slabCount: 1, badge: 'Detailed partial · Chalet B' },
    { floor: '1', actors: [cast().first], slabCount: 0, badge: 'Detailed inactive · Chalet B required' },
    { floor: '2', actors: [cast().second], slabCount: 0, badge: 'Detailed inactive · Chalet B required' },
  ]) {
    if (floor === 'auto' || floor === 'all') {
      await floors.getByRole('button', { name: 'Follow', exact: true }).click();
      await page.waitForFunction(stage => window.renderPilot(stage).theater?.floorMode === 'auto', stage);
      if (floor === 'all') await page.locator(stage).press('f');
    } else {
      await floors.getByRole('button', { name: `${floor}F`, exact: true }).click();
    }
    await page.waitForFunction(({ stage, floor }) => String(window.renderPilot(stage).theater?.floorMode) === floor, { stage, floor });
    const read = actor => page.evaluate(async ({ stage, actor }) => {
      const { theater, state } = window.renderPilot(stage);
      const { camera, scene } = state;
      theater.clock.setPlaying(false);
      theater.clock.seek(58.6);
      await window.renderPilotStep(state);
      let root;
      scene.traverseVisible(object => { if (object.userData.replayActor === actor) root = object; });
      if (!root) throw Error(`Floor fixture actor ${actor} was not drawn`);
      const centre = root.getWorldPosition(camera.position.clone()).add(camera.position.clone().set(0, 0, .9));
      const target = centre.toArray();
      await window.renderPilotLock(state, [target[0] + 1.5, target[1] - 2, target[2] + 3.5], target);
      const depth = -centre.applyMatrix4(camera.matrixWorldInverse).z;
      let slabs = 0;
      let armor = 0;
      const lighting = [];
      const grids = [];
      scene.traverse(object => {
        if (object.isLight) lighting.push([object.type, object.color.getHex(), object.intensity, object.position.toArray()]);
        if (object.type === 'GridHelper') grids.push(object.visible);
        if (object.material?.customProgramCacheKey?.().startsWith('detail-slab:')) slabs++;
      });
      root.traverseVisible(object => { if (object.material?.name === 'Detailed figure armor') armor++; });
      return { actor, position: root.position.toArray(), camera: camera.position.toArray(), armor, slabs, grids, lighting,
        fog: scene.fog && [scene.fog.color.getHex(), scene.fog.near, scene.fog.far],
        projectedHeight: 1.82 * camera.projectionMatrix.elements[5] * state.size.height / (2 * depth) };
    }, { stage, actor });
    await setQuality('Tactical');
    const tactical = [];
    for (const actor of actors) tactical.push(await read(actor));
    await setQuality('Detailed');
    await page.getByText(badge, { exact: true }).waitFor();
    if (floor === 'all') await page.locator(stage + ' canvas').screenshot({ path: path.join(destination, 'partial-all.png'), animations: 'disabled' });
    for (const [index, actor] of actors.entries()) {
      const detailed = await read(actor);
      const control = tactical[index];
      assert.deepEqual(detailed.position, control.position);
      assertClose(detailed.camera, control.camera, 1e-6, `Floor fixture camera for ${actor}`);
      // A dressed floor keeps its own light with other floors over it; without one the view is Tactical.
      if (slabCount) {
        assert.equal(detailed.fog, null);
        assert.ok(!detailed.grids.includes(true));
        assert.notDeepEqual(detailed.lighting, control.lighting);
      } else {
        for (const property of ['lighting', 'fog', 'grids']) assert.deepEqual(detailed[property], control[property]);
        assert.ok(detailed.grids.includes(true));
      }
      assert.ok(control.fog && control.grids.includes(true));
      assert.equal(detailed.slabs, slabCount);
      assert.equal(control.armor, 0);
      assert.ok(detailed.projectedHeight >= 100, 'Fixture must be close enough to activate armor on an eligible floor');
      assert.equal(detailed.armor > 0, (floor === 'auto' || floor === 'all') && actor === cast().basement);
      results.push({ floor, badge, tactical: control, detailed });
    }
  }
  // One click from a partial or inactive view reaches the isolated scene, and only on request.
  await page.getByRole('button', { name: 'Show Chalet B only', exact: true }).click();
  await page.getByText('Detailed · Chalet B', { exact: true }).waitFor();
  // The canvas root commits after the DOM, so wait for it.
  await page.waitForFunction(stage => window.renderPilot(stage).theater?.floorMode === 0, stage);
  assert.equal(await page.getByRole('button', { name: 'Show Chalet B only', exact: true }).count(), 0);
  await writeFile(path.join(destination, 'floor-coverage.json'), JSON.stringify(results, null, 2));
}
module.exports = { privateCacheOrigin, routePrivateCache };
if (require.main === module) (process.env.RENDER_PACK ? capturePack() : main()).catch(error => { console.error(error); process.exitCode = 1; });
