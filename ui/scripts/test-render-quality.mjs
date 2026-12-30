import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { detailedPresentation, dressable, tinyFloor } from '../src/aim/theater/quality/quality.ts';
import chalet from '../src/aim/theater/quality/maps/chalet/index.ts';
import { projectedFigureDetail } from '../src/three/quality/figure.ts';
import { privateCacheOrigin, routePrivateCache } from './render-quality.cjs';

const map = JSON.parse(readFileSync(new URL('../../research/map3d/chalet.json', import.meta.url), 'utf8'));
const basement = map.floors.find(floor => floor.name === 'B');

test('Detailed coverage leaves stacked scene lighting Tactical and excludes isolated upper floors', () => {
  const present = (states, seeThrough, isolated) => detailedPresentation('detailed', [0], states, seeThrough, isolated);
  assert.deepEqual(present(['active', 'active', 'active'], [1, 2]), { floor: 0, coverage: 'partial' });
  assert.deepEqual(present(['hidden', 'active'], []), { floor: -1, coverage: 'inactive' });
  assert.equal(present(['active', 'hidden'], []).coverage, 'partial');
  assert.deepEqual(present(['active', 'hidden'], [], 0), { floor: 0, coverage: 'isolated' });
  assert.equal(present(['active', 'active'], [0]).floor, -1);
  assert.equal(detailedPresentation('tactical', [0], ['active'], [], 0).floor, -1);
});

test('Several dressed floors: the isolated one wins, else the lowest on stage', () => {
  const present = (states, isolated = null) => detailedPresentation('detailed', [2, 1], states, [], isolated);
  assert.deepEqual(present(['hidden', 'hidden', 'active'], 2), { floor: 2, coverage: 'isolated' });
  assert.deepEqual(present(['active', 'active', 'active']), { floor: 1, coverage: 'partial' });
  assert.deepEqual(present(['active', 'hidden', 'hidden'], 0), { floor: -1, coverage: 'inactive' });
});

test('Private fixture origin only accepts bare numerical loopback URLs', () => {
  const origin = 'http://127.0.0.1:8765';
  assert.equal(privateCacheOrigin(origin), origin);
  assert.equal(privateCacheOrigin('http://[::1]:8765/'), 'http://[::1]:8765');
  for (const url of ['https://example.invalid', 'http://127.0.0.1.example.invalid', origin + '/other',
    'http://localhost:8765', 'http://10.0.0.5:8765', 'http://0.0.0.0:8765',
    origin + '/?q=0', 'http://name@127.0.0.1:8765', 'file:///cache']) {
    assert.throws(() => privateCacheOrigin(url), /loopback/);
  }
});

// Both refuse before a browser starts or a byte is requested, so this needs no server.
test('Both capture scripts refuse a named or remote RENDER_URL', () => {
  for (const script of [['render-quality.cjs'], ['--experimental-strip-types', 'render-pack.mjs', 'kafe']]) {
    for (const url of ['http://localhost:8765', 'http://10.0.0.5:8765']) {
      const args = script.map(part => /\.(cjs|mjs)$/.test(part) ? fileURLToPath(new URL(part, import.meta.url)) : part);
      const run = spawnSync(process.execPath, args, { env: { ...process.env, RENDER_URL: url, RENDER_PACK: '' }, encoding: 'utf8', timeout: 60000 });
      assert.equal(run.status, 1, `${script.at(-1)} ${url}: ${run.status}`);
      assert.match(run.stderr, /numerical loopback/);
    }
  }
});

test('Private route fails closed on foreign origins, pages, frames, and redirects', async () => {
  const origin = 'http://127.0.0.1:8765';
  const endpoint = origin + '/api/matches/8230d3118d69f230/native?file=R09.rec';
  async function exercise(overrides = {}) {
    let pageUrl = overrides.pageUrl ?? origin + '/#review';
    const frame = { url: () => pageUrl };
    const request = {
      url: () => overrides.url ?? endpoint,
      frame: () => overrides.foreignFrame ? {} : frame,
      redirectedFrom: () => overrides.redirectedFrom ?? null,
      resourceType: () => overrides.type ?? 'fetch',
      isNavigationRequest: () => overrides.type === 'document',
      method: () => overrides.method ?? 'GET',
    };
    const calls = [];
    await routePrivateCache({
      request: () => request,
      abort: () => calls.push('abort'),
      continue: () => calls.push('continue'),
      fetch: options => {
        assert.deepEqual(options, { maxRedirects: 0 });
        calls.push('fetch');
        return { url: () => overrides.responseUrl ?? request.url(), status: () => overrides.status ?? 200,
          ok: () => overrides.ok ?? true, json: () => {
            pageUrl = overrides.navigatedTo ?? pageUrl;
            return { provenance: { fileHashes: { 'R09.rec': overrides.hash ?? 'abc' } } };
          } };
      },
      fulfill: ({ json }) => calls.push(json?.sample),
    }, { origin, fileHashes: { 'R09.rec': 'abc' }, page: { mainFrame: () => frame }, replaceNative: () => {
      calls.push('replace');
      return { sample: 'local test canary' };
    } });
    return calls;
  }
  assert.deepEqual(await exercise(), ['fetch', 'replace', 'local test canary']);
  assert.deepEqual(await exercise({ hash: 'changed' }), ['fetch', 'abort']);
  for (const options of [{ url: endpoint + '&unknown=1' }, { url: endpoint + '&file=R09.rec' },
    { url: endpoint.replace('R09', 'R08') }, { url: endpoint.replace('8765', '8766') }, { pageUrl: 'https://example.invalid/' },
    { pageUrl: origin + '/other' }, { foreignFrame: true }, { redirectedFrom: {} }, { method: 'POST' }]) {
    assert.deepEqual(await exercise(options), ['abort']);
  }
  for (const options of [{ status: 302 }, { responseUrl: 'https://example.invalid/' }, { ok: false },
    { navigatedTo: origin + '/other' },
    { type: 'document', url: origin + '/', status: 302 }]) {
    assert.deepEqual(await exercise(options), ['fetch', 'abort']);
  }
  assert.deepEqual(await exercise({ url: endpoint.replace('/native?', '/native-extra?') }), ['continue']);
});

test('Detailed finishes require the fitted sheet a pack floor was traced for', () => {
  const { source } = chalet.floors[0];
  assert.ok(dressable(map, basement, source));
  assert.ok(map.floors.filter(floor => floor !== basement).every(floor => !dressable(map, floor, source)));
  assert.ok(!dressable({ ...map, registration: { status: 'approximate' } }, basement, source));
  for (const change of [{ imageCorners: null }, { sheet: 2 }, { name: '1F' }, { image: '/blueprints/other.jpg' }]) {
    assert.ok(!dressable(map, { ...basement, ...change }, source), JSON.stringify(change));
  }
});

test('A tower far smaller than the other floors keeps its surroundings', () => {
  const square = side => ({ footprint: [[0, 0], [side, 0], [side, side], [0, side]] });
  const floors = [square(28), square(38), square(10), { footprint: [] }];
  assert.equal(tinyFloor(floors, 0), false);
  assert.equal(tinyFloor(floors, 1), false);
  assert.equal(tinyFloor(floors, 2), true);
});

test('Figure detail holds through threshold jitter, then releases below 80 CSS pixels', () => {
  let current = false;
  const sequence = [0, 99, 100, 91, 80, 79, 94, 101, 40].map(value =>
    current = projectedFigureDetail(current, value));
  assert.deepEqual(sequence, [false, false, true, true, true, false, false, true, false]);
});
