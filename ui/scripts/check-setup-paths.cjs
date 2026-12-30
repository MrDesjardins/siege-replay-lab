// Desktop browser checks for the "Rewind the setup" paths that unit tests cannot reach.
//   node scripts/check-setup-paths.cjs http://127.0.0.1:18941      (from ui/)
// Needs a running local server on a replay folder of saved matches, the production
// UI in ui/dist, installed Edge and Node 22.18 or newer (it imports the app's
// TypeScript selectors). Name a test server with its own --cache-dir: this decodes
// matches. See docs/research/REPLAY_SCENES.md#browser-check-of-the-setup-paths.
//
// The test case is chosen at run time from what the server offers: a death of the
// recording player with an earlier placement within 5 m on a map with registered
// 3D geometry, and a second match on that map for the cross-match cue.
//
// ONLY=<part of a step name> runs matching steps only. Uses a throwaway browser
// profile per check. Writes no files. Output names no player, match, file or
// revision. Separate from `npm test` (needs a server).
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const USAGE = 'Usage: node scripts/check-setup-paths.cjs <server URL>\n'
  + 'Name a loopback test server with its own --cache-dir: this decodes matches.';
if (!process.argv[2]) {
  console.error(USAGE);
  process.exit(2);
}

const CUE_KEY = 'siege-replay-lab.practice-cues.v1';
const CUE_NOTE = 'Check the ground before vaulting';
const LIVE_LINK = 'Review last round';
const results = [];
const secrets = new Set();
const remember = (...values) => values.forEach(value => {
  if (typeof value === 'string' && value.length >= 3) secrets.add(value);
});
/** Keeps identifiers out of everything printed, including Playwright call logs. */
function scrub(text) {
  let out = String(text);
  for (const secret of [...secrets].sort((a, b) => b.length - a.length))
    for (const form of new Set([secret, encodeURIComponent(secret), secret.replace(/ /g, '+')]))
      out = out.split(form).join('[local]');
  return out.replace(/\b(?=[0-9]*[a-f])[0-9a-f]{16,}\b/gi, '[local]')
    .replace(/\b(match|player|file|files)=[^&\s"']+/g, '$1=[local]');
}

async function step(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const started = Date.now();
  const took = () => `(${((Date.now() - started) / 1000).toFixed(1)} s)`;
  try {
    const note = String(await fn() ?? '');
    const skipped = note.startsWith('SKIPPED');
    results.push({ name, state: skipped ? 'SKIP' : 'PASS' });
    console.log(skipped ? 'SKIP' : 'PASS', name, note ? '- ' + scrub(note) : '', took());
  } catch (error) {
    results.push({ name, state: 'FAIL' });
    console.log('FAIL', name, '-', scrub(error.message).split('\n').slice(0, 8).join(' | '), took());
  }
}

async function appModules() {
  const load = file => import(pathToFileURL(path.join(__dirname, '..', 'src', file)).href);
  try {
    const [setup, floors, maps, links] = await Promise.all([
      load('lib/setupReview.ts'), load('lib/replayFloorPlan.ts'), load('lib/matchMap.ts'), load('live/reviewLink.ts'),
    ]);
    return { ...setup, ...floors, ...maps, ...links };
  } catch (error) {
    throw new Error('Could not import the app selectors; use Node 22.18 or newer. ' + error.message);
  }
}

// ---- Test case discovery -------------------------------------------------------------
function service(base) {
  return async (route, body) => {
    const response = await fetch(base.origin + route, {
      signal: AbortSignal.timeout(600000),
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`${route.replace(/\?.*$/, '')} returned ${response.status}`);
    return response.json();
  };
}

async function loadMatch(api, app, match) {
  const decode = await api(`/api/matches/${encodeURIComponent(match.id)}/decode`, { files: match.files });
  const files = decode.files ?? match.files;
  remember(match.id, match.name, decode.name, ...match.files, ...(decode.players ?? []));
  const query = files.map(file => 'file=' + encodeURIComponent(file)).join('&');
  const native = await api(`/api/matches/${encodeURIComponent(match.id)}/native?${query}`);
  for (const round of native.rounds) for (const player of round.players ?? []) remember(player.name, player.profileId);
  const me = decode.recordingPlayer;
  const slug = app.matchMap(native).slug;
  if (!me || !slug) return null;
  const map = await api(`/api/aim/map3d/${encodeURIComponent(slug)}`).catch(() => null);
  const bands = app.registeredReplayBands(map);
  if (!bands.length) return null;
  const rounds = native.rounds.flatMap(round => {
    const matching = decode.rounds.flatMap((entry, index) => entry.number === round.number ? [index] : []);
    const player = round.players.find(p => p.name === me);
    if (matching.length !== 1 || !player?.side) return [];
    const decoded = decode.rounds[matching[0]];
    const revision = decoded.fileRevision;
    if (!revision || native.fileRevisions?.[files[matching[0]]] !== revision) return [];
    return [{ native: round, decoded, side: player.side, revision }];
  });
  const coaching = await api(`/api/matches/${encodeURIComponent(match.id)}/coaching?player=${encodeURIComponent(me)}&${query}`)
    .catch(() => null);
  return { id: match.id, me, slug, rounds, coaching, floors: [...bands, { name: 'Outside bands', zMin: -Infinity, zMax: Infinity }] };
}

/** The death of the recording player that the tightest step can use. */
function deathsIn(app, data) {
  return data.rounds.flatMap(({ native, decoded, side, revision }) => native.events.flatMap(event => {
    if (!['kill', 'death'].includes(event.type) || event.victim !== data.me) return [];
    if (!decoded.events.some(entry => entry.event_index === event.feedIndex)) return [];
    const choice = app.findSetups(native, event, data.floors, revision, revision).choices[0];
    // Room to see "Then" apart from the death, and to scrub 5 s past it and back.
    if (!choice || event.t < 12 || native.durationSeconds - event.t < 10 || choice.age < 8) return [];
    const findings = data.coaching?.rounds?.find(r => r.number === native.number)?.findings ?? [];
    const coached = findings.some(finding => {
      const [type, time, , victim] = String(finding.jump?.eventId ?? '').split(':');
      return type === event.type && victim === data.me && Math.abs(Number(time) - event.t) <= 0.01;
    });
    return [{ data, round: native.number, side, revision, feedIndex: event.feedIndex,
      death: event.t, then: choice.candidate.time, floor: choice.floor, coached }];
  }));
}

async function discover(api, app) {
  const { matches } = await api('/api/matches');
  for (const match of matches) remember(match.id, match.name, ...match.files);
  const loaded = [];
  const found = [];
  let unreadable = 0;
  const partnerOf = candidate => {
    for (const other of loaded) {
      if (other === candidate.data || other.slug !== candidate.data.slug || other.me !== candidate.data.me) continue;
      const round = other.rounds.find(r => r.side === candidate.side);
      if (round) return { id: other.id, round: round.native.number };
    }
    return null;
  };
  const rank = c => (c.partner ? 2 : 0) + (c.coached ? 1 : 0);
  for (const match of [...matches].sort((a, b) => String(b.playedAt ?? '').localeCompare(String(a.playedAt ?? '')))) {
    let data = null;
    try { data = await loadMatch(api, app, match); } catch { unreadable += 1; }
    if (!data) continue;
    loaded.push(data);
    found.push(...deathsIn(app, data));
    for (const candidate of found) candidate.partner = partnerOf(candidate);
    if (found.some(c => rank(c) === 3)) break;
  }
  console.log(`Read ${loaded.length} usable matches of ${matches.length} listed (${unreadable} could not be read); `
    + `${found.length} eligible deaths.`);
  return found.sort((a, b) => rank(b) - rank(a));
}

// ---- Page helpers --------------------------------------------------------------------
function tools(base, app, fixture) {
  const href = (extra = {}) => base.origin + '/' + app.reviewHref({
    matchId: fixture.data.id, round: fixture.round, player: fixture.data.me, ...extra,
  });
  const atDeath = (extra = {}) => href({ eventIndex: fixture.feedIndex, t: fixture.death, floor: fixture.floor, ...extra });
  const canvas = page => page.locator('#replay-native-map .native-canvas-wrap canvas').first();
  const debug = page => canvas(page).evaluate(c => {
    const d = c.__mapDebug;
    return d && { time: d.time, floor: d.floor, scale: d.scale, view: d.view };
  });
  const at = (page, time, floor, within = 0.001) => page.waitForFunction(([t, f, w]) => {
    const d = document.querySelector('#replay-native-map .native-canvas-wrap canvas')?.__mapDebug;
    return d && Math.abs(d.time - t) < w && (f === null || d.floor === f);
  }, [time, floor ?? null, within]);
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const panel = page => page.locator('section.setup-review');
  const transport = page => page.locator('.replay-transport');
  const deathButton = page => panel(page).getByRole('button', { name: /^Death ·/ });
  const ready = async page => {
    await canvas(page).waitFor();
    if (await page.locator('.asset-notice__toggle').isVisible().catch(() => false))
      await button(page, 'Not now').click().catch(() => {});
  };
  const open = async (page, url = atDeath()) => { await page.goto(url); await ready(page); };
  const rewind = async page => {
    await button(panel(page), 'Rewind the setup').click();
    const choices = panel(page).locator('.setup-review__choices button');
    if (await choices.count()) await choices.first().click();
    await at(page, fixture.then, fixture.floor);
  };
  const saveCue = async page => {
    await page.getByLabel('Practice cue', { exact: true }).fill(CUE_NOTE);
    await button(page, 'Save cue').click();
    await page.getByText('Saved in Notes', { exact: true }).waitFor();
  };
  const deathName = `Death · ${fixture.death.toFixed(1)} s`;
  return { href, atDeath, canvas, debug, at, button, panel, transport, deathButton, deathName, ready, open, rewind, saveCue };
}

async function newPage(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}

/** One throwaway profile per check; any uncaught page error fails it. */
async function inPage(browser, options, fn) {
  const { context, page, errors } = await newPage(browser, options);
  try {
    const note = await fn(page, context);
    assert.equal(errors.length, 0, 'page error: ' + errors[0]);
    return note;
  } finally { await context.close(); }
}

const hashOf = page => page.evaluate(() => location.hash);
const seconds = value => value.toFixed(1) + ' s';

// ---- Checks --------------------------------------------------------------------------
async function main() {
  const base = new URL(process.argv[2]);
  assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname),
    'The server URL must be a loopback http address.');
  const app = await appModules();
  const api = service(base);
  const status = await api('/api/app/status');
  const candidates = await discover(api, app);
  assert.ok(candidates.length, 'No saved match has a recording-player death with an earlier placement within 5 m '
    + 'on a map with registered geometry; point the server at a larger library.');

  // SwiftShader gives headless Edge a real WebGL 2 context; the fallback check removes it again.
  const browser = await chromium.launch({ channel: 'msedge', headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    let fixture = null;
    let t = null;
    await step('0. The panel offers the placement the selector picked, with a 3D view', async () => {
      const rejected = [];
      for (const candidate of candidates.slice(0, 5)) {
        const attempt = tools(base, app, candidate);
        try {
          await inPage(browser, {}, async page => {
            await attempt.open(page);
            await attempt.at(page, candidate.death, candidate.floor);
            await attempt.rewind(page);
            await attempt.button(attempt.panel(page), attempt.deathName).waitFor();
            assert.equal(await attempt.button(attempt.panel(page), 'View in 3D').isDisabled(), false, 'View in 3D is disabled');
          });
          fixture = candidate;
          t = attempt;
          return `map ${fixture.data.slug}, round ${fixture.round}, placement at ${seconds(fixture.then)} on ${fixture.floor}, `
            + `death at ${seconds(fixture.death)}; second match on this map: ${fixture.partner ? 'yes' : 'no'}; `
            + `coaching finding for the death: ${fixture.coached ? 'yes' : 'no'}; rejected before it: ${rejected.length}`
            + (rejected.length ? ' (' + rejected[0] + ')' : '');
        } catch (error) { rejected.push(error.message.split('\n')[0]); }
      }
      throw new Error(`no candidate worked in the page (${rejected.length} tried): ${rejected.join(' ; ')}`);
    });
    if (!fixture) {
      // A filtered run still needs a test case.
      if (!process.env.ONLY) return;
      fixture = candidates[0];
      t = tools(base, app, fixture);
    }

    // ---- 1. View in 3D, then browser Back and the Replay tab ---------------------------
    for (const [via, floorMode] of [['browser Back', 'explicit floor'], ['browser Back', 'Follow'], ['Replay tab', 'explicit floor']]) {
      await step(`1. View in 3D from the comparison (${floorMode}), return by ${via}`, () => inPage(browser, {}, async page => {
        await t.open(page, t.atDeath(floorMode === 'Follow' ? { floor: null } : {}));
        const zoom = t.button(page.locator('#replay-native-map'), 'Zoom in');
        await zoom.click();
        await zoom.click();
        await t.canvas(page).scrollIntoViewIfNeeded();
        const box = await t.canvas(page).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 - 70, box.y + box.height / 2 + 35, { steps: 6 });
        await page.mouse.up();
        await t.at(page, fixture.death, null);
        const before = await t.debug(page);
        assert.ok(before.view.k > 1.2 && (before.view.dx !== 0 || before.view.dy !== 0), 'the view was not zoomed and panned: ' + JSON.stringify(before.view));
        const pressedFloor = () => page.locator('.review-floor__choices button[aria-pressed=true]').innerText();
        const wanted = floorMode === 'Follow' ? 'Follow' : fixture.floor;
        assert.equal(await pressedFloor(), wanted);
        await t.rewind(page);
        await t.button(t.panel(page), 'View in 3D').click();
        await page.locator('.recap-stage canvas').first().waitFor();
        assert.ok(/workspace=recap/.test(await hashOf(page)), 'URL is not the recap workspace');
        const slider = Number(await page.locator('#recap-time').inputValue());
        assert.ok(Math.abs(slider - fixture.then) < 0.1, `recap opened at ${slider} s, not the Then time`);
        if (via === 'browser Back') await page.goBack();
        else await t.button(page.locator('.review-header__workspaces'), 'Replay').click();
        await t.at(page, fixture.death, before.floor);
        await page.waitForFunction(s => Math.abs((document.querySelector('#replay-native-map .native-canvas-wrap canvas')?.__mapDebug?.scale ?? 0) - s) < 0.001, before.scale)
          .catch(async () => assert.fail(`scale ${before.scale} -> ${(await t.debug(page))?.scale}; view ${JSON.stringify(before.view)} -> ${JSON.stringify((await t.debug(page))?.view)}`));
        const after = await t.debug(page);
        for (const key of ['k', 'dx', 'dy'])
          assert.ok(Math.abs(after.view[key] - before.view[key]) <= 0.5, `view.${key} ${before.view[key]} -> ${after.view[key]}: pan or zoom was not restored`);
        assert.equal(await pressedFloor(), wanted, `the ${floorMode} choice was not restored`);
        assert.equal(/[?&]floor=/.test(await hashOf(page)), floorMode !== 'Follow', 'the URL floor does not match the restored choice');
        return `time ${seconds(after.time)}, floor ${after.floor}, scale ${after.scale.toFixed(3)}, pan ${after.view.dx.toFixed(0)},${after.view.dy.toFixed(0)} and zoom ${after.view.k.toFixed(2)} restored`;
      }));
    }

    await step('1. No WebGL 2: explained fallback and no dead button', () => inPage(browser, {}, async (page, context) => {
      await context.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          return /^(experimental-)?webgl2$/.test(type) ? null : original.call(this, type, ...rest);
        };
      });
      await t.open(page);
      assert.equal(await page.evaluate(() => !document.createElement('canvas').getContext('webgl2')), true, 'stub not applied');
      await t.rewind(page);
      const view = t.button(t.panel(page), 'View in 3D');
      assert.equal(await view.isDisabled(), true, 'View in 3D is enabled without WebGL 2');
      await t.panel(page).getByText('3D view unavailable: WebGL 2 is not available in this browser.').waitFor();
      await view.click({ force: true, timeout: 2000 }).catch(() => {});
      assert.ok(!/workspace=recap/.test(await hashOf(page)), 'a disabled click still navigated');
      await t.button(t.panel(page), 'Back to play').first().click();
      await t.at(page, fixture.death, fixture.floor);
      return 'disabled with the reason on screen; Back to play still returns';
    }));

    // ---- 2. Change the selected event during a comparison, then Back to play ------------
    await step('2. Event change during a comparison keeps the return point', () => inPage(browser, {}, async page => {
      await t.open(page);
      const selected = page.locator('.tl-marker.is-selected');
      const original = await selected.getAttribute('aria-label');
      await t.rewind(page);
      await page.locator('.tl-marker:not(.is-selected)').first().click();
      await page.waitForFunction(label => document.querySelector('.tl-marker.is-selected')?.getAttribute('aria-label') !== label, original);
      await t.deathButton(page).waitFor({ state: 'detached' });
      await t.button(t.panel(page), 'Back to play').click();
      await t.at(page, fixture.death, fixture.floor);
      assert.ok(await selected.getAttribute('aria-label') === original, 'the original event was not reselected');
      assert.equal(new URLSearchParams((await hashOf(page)).split('?')[1]).get('event'), String(fixture.feedIndex), 'URL does not name the original event');
      return `comparison left on the event change; Back to play returned to ${seconds(fixture.death)} and the original event`;
    }));

    await step('2. Scrubbing: an active comparison pauses playback, ordinary playback keeps playing', () => inPage(browser, {}, async page => {
      await t.open(page);
      const bar = t.transport(page);
      await t.button(bar, 'Play replay').click();
      await t.button(bar, 'Pause replay').waitFor();
      await t.button(bar, 'Forward 5 seconds').click();
      await page.waitForTimeout(400);
      assert.equal(await t.button(bar, 'Pause replay').count(), 1, 'an ordinary scrub paused playback');
      await t.button(bar, 'Pause replay').click();
      const resume = (await t.debug(page)).time;
      assert.ok(resume > fixture.death + 4, 'the playback cursor did not move');
      await t.rewind(page);
      await t.button(t.panel(page), 'Replay approach').click();
      await t.button(bar, 'Pause replay').waitFor();
      await t.button(bar, 'Back 5 seconds').click();
      await t.button(bar, 'Play replay').waitFor();
      await t.deathButton(page).waitFor({ state: 'detached' });
      await t.button(t.panel(page), 'Back to play').click();
      await t.at(page, resume, null);
      return 'plain scrub kept playing; scrub during Replay approach paused and left the comparison; Back to play still returned';
    }));

    // ---- 3. Cross-match cue ------------------------------------------------------------
    const NO_PARTNER = 'SKIPPED: the server has no second match on this map with the recording player on the same side';
    const otherMatch = () => base.origin + '/' + app.reviewHref({
      matchId: fixture.partner.id, round: fixture.partner.round, player: fixture.data.me,
    });
    const reminder = page => page.locator('aside.setup-review').filter({ hasText: 'Practice ·' });
    const cueFromDeath = async page => { await t.open(page); await t.rewind(page); await t.saveCue(page); };

    await step('3. Cue saved in one match shows in another and Watch example opens the unchanged source', async () => {
      if (!fixture.partner) return NO_PARTNER;
      return inPage(browser, {}, async page => {
        await cueFromDeath(page);
        await t.open(page, otherMatch());
        await reminder(page).waitFor();
        assert.ok((await reminder(page).innerText()).includes(CUE_NOTE), 'the reminder does not carry the note');
        await t.button(reminder(page), 'Watch example').click();
        await t.button(t.panel(page), t.deathName).waitFor();
        await t.at(page, fixture.then, fixture.floor);
        assert.equal(new URLSearchParams((await hashOf(page)).split('?')[1]).get('match') === fixture.data.id, true, 'did not open the source match');
        return `reminder appeared on the second match; Watch example opened the source round at ${seconds(fixture.then)} with the comparison active`;
      });
    });

    for (const [name, patch, pattern] of [
      ['changed revision', cue => { cue.revision = 'f'.repeat(64); }, /revision (changed|could not be verified)/i],
      ['source match gone', cue => { cue.matchId = '0000000000000000'; }, /no longer in the replay library/i],
    ]) {
      await step(`3. Watch example refuses cleanly: ${name}`, async () => {
        if (!fixture.partner) return NO_PARTNER;
        return inPage(browser, {}, async page => {
          await cueFromDeath(page);
          await page.evaluate(([key, source]) => {
            const store = JSON.parse(localStorage.getItem(key));
            new Function('cue', source)(store.cues[0]);
            localStorage.setItem(key, JSON.stringify(store));
          }, [CUE_KEY, '(' + patch.toString() + ')(cue)']);
          await page.goto(otherMatch());
          await page.reload();
          await t.ready(page);
          await reminder(page).waitFor();
          const text = (await reminder(page).innerText()).replace(/\s+/g, ' ').trim();
          assert.match(text, /Example unavailable/);
          assert.match(text, pattern);
          assert.equal(await t.button(reminder(page), 'Watch example').count(), 0, 'Watch example is offered for a refused cue');
          return text.slice(text.indexOf('Example unavailable')).replace(/ ?Dismiss$/, '');
        });
      });
    }

    await step('3. Open exact cue from Notes starts the comparison', () => inPage(browser, {}, async page => {
      await cueFromDeath(page);
      await page.goto(t.href({ workspace: 'notes' }));
      await page.getByRole('button', { name: 'Open exact cue' }).click();
      await t.ready(page);
      await t.button(t.panel(page), t.deathName).waitFor();
      await t.at(page, fixture.then, fixture.floor);
      return `cue opened at ${seconds(fixture.then)} with the comparison active`;
    }));

    /** From an open comparison: cut to 3D, go Back, and require the comparison to stay closed. */
    const cutAndBack = async page => {
      await t.button(t.panel(page), 'View in 3D').click();
      await page.locator('.recap-stage canvas').first().waitFor();
      await page.goBack();
      await t.ready(page);
      await t.at(page, fixture.death, null);
      await page.waitForTimeout(700); // a replayed cue would seek to the placement after the map is ready
      assert.ok(Math.abs((await t.debug(page)).time - fixture.death) < 0.001, 'browser Back replayed the cue');
      assert.equal(await t.deathButton(page).count(), 0, 'the comparison reopened after browser Back');
    };

    await step('3. A saved cue is not replayed by View in 3D and browser Back', () => inPage(browser, {}, async page => {
      await cueFromDeath(page);
      await page.goto(t.href({ workspace: 'notes' }));
      await page.getByRole('button', { name: 'Open exact cue' }).click();
      await t.ready(page);
      await t.button(t.panel(page), t.deathName).waitFor();
      await t.at(page, fixture.then, fixture.floor);
      await cutAndBack(page);
      return `Back returned to ${seconds(fixture.death)} with the comparison closed`;
    }));

    // ---- 4. Team Recap Focus: keyboard trap, Escape, focus return, export --------------
    const openRecap = async page => {
      await page.goto(t.href({ workspace: 'recap', t: fixture.then }));
      await page.locator('.recap-stage canvas').first().waitFor();
    };
    const short = { viewport: { width: 1440, height: 500 } };

    await step('4. Team Recap Focus traps Tab and Shift+Tab, Escape returns focus', () => inPage(browser, short, async page => {
      await openRecap(page);
      const toggle = page.locator('.recap-focus-toggle').first();
      await toggle.waitFor();
      await toggle.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: /3D Team Recap focus/ });
      await dialog.waitFor();
      const inside = () => page.evaluate(() => {
        const root = document.querySelector('[role=dialog][aria-label*="3D Team Recap focus"]');
        return Boolean(root && root.contains(document.activeElement));
      });
      await page.waitForFunction(() => document.querySelector('[role=dialog][aria-label*="3D Team Recap focus"]')?.contains(document.activeElement));
      const visited = new Set();
      for (const key of ['Tab', 'Shift+Tab']) {
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press(key);
          assert.ok(await inside(), `focus left the dialog on ${key} press ${i + 1}`);
          visited.add(await page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 20)));
        }
      }
      assert.ok(visited.size > 1, 'Tab never moved focus');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.waitForFunction(() => document.activeElement?.classList.contains('recap-focus-toggle'));
      return `80 Tab/Shift+Tab presses stayed inside (${visited.size} distinct labels); Escape closed it and returned focus to Focus`;
    }));

    await step('4. Focus is disabled while a reel is being recorded', () => inPage(browser, short, async page => {
      await openRecap(page);
      const download = page.getByRole('button', { name: /Download team coaching reel/ }).first();
      // At this height the export button sits in a closed disclosure.
      const disclosure = page.locator('summary', { hasText: 'Export team coaching reel' });
      await page.locator('.recap-export').first().waitFor({ state: 'attached' });
      if (await disclosure.count()) await disclosure.first().click();
      await download.waitFor();
      const enabled = await page.waitForFunction(() => [...document.querySelectorAll('button')]
        .some(b => /Download team coaching reel/.test(b.textContent) && !b.disabled)).then(() => true, () => false);
      if (!enabled) return 'SKIPPED: the reel download stayed disabled for this round (' + (await page.locator('.recap-export').first().innerText()).replace(/\s+/g, ' ').slice(0, 120) + ')';
      await download.click({ force: true });
      await t.button(page.locator('.recap-export'), 'Cancel recording').first().waitFor();
      const toggle = page.locator('.recap-focus-toggle').first();
      assert.equal(await toggle.isDisabled(), true, 'Focus is enabled while recording');
      assert.match(await toggle.getAttribute('title'), /Finish or cancel recording/);
      await t.button(page.locator('.recap-export'), 'Cancel recording').first().click();
      await page.waitForFunction(() => !document.querySelector('.recap-focus-toggle')?.disabled);
      return 'Focus was disabled with its reason during the recording and enabled again after Cancel recording';
    }));

    // ---- 5. Live: a republish while the save link is in use (SIMULATED) ----------------
    const NO_SAVE = 'SKIPPED: the server has no readable last save to stub from';
    /** The real response, then a copy of the same file at a new revision. */
    const withLive = async fn => {
      let live = await api('/api/live-review');
      for (let tries = 0; !live.round && tries < 60; tries++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        live = await api('/api/live-review');
      }
      if (!live.round) return NO_SAVE;
      remember(live.round.matchId, live.round.file, live.round.fileRevision, live.round.recordingPlayer,
        ...live.round.teams.flatMap(team => team.players?.map(p => p.name) ?? []));
      const revision = 'e'.repeat(64);
      const republished = JSON.parse(JSON.stringify(live));
      republished.round.fileRevision = revision;
      republished.source = null;
      const seen = JSON.parse(JSON.stringify(live));
      seen.source = null;
      return inPage(browser, {}, async (page, context) => {
        let current = seen;
        // Simulated: the service answers with one real saved round; the route swaps it
        // for a republished copy while the link is focused or pressed.
        await page.route('**/api/live-review*', route => route.fulfill({ json: current }));
        await page.goto(base.origin + '/#live');
        const link = page.getByRole('link', { name: LIVE_LINK });
        await link.waitFor();
        assert.ok((await link.getAttribute('href')).includes(seen.round.fileRevision), 'link does not carry the seen revision');
        await link.evaluate(node => { window.__liveLink = node; });
        const publish = async () => {
          current = republished;
          // A script click leaves focus and the held pointer on the link.
          await t.button(page, 'Check now').evaluate(b => b.click());
          await page.waitForFunction(() => window.__liveLink.getAttribute('aria-disabled') === 'true');
          assert.equal(await page.evaluate(() => window.__liveLink.isConnected && !window.__liveLink.hasAttribute('href')), true,
            'the invalidated link was remounted or kept an href');
        };
        const freshHref = async () => {
          await page.waitForFunction(rev => window.__liveLink.getAttribute('href')?.includes(rev), revision);
          assert.equal(await page.evaluate(() => window.__liveLink.isConnected), true, 'the link was remounted');
        };
        return fn({ page, context, link, publish, freshHref, republish: () => { current = republished; }, revision });
      });
    };

    await step('5. SIMULATED Live republish while Review last round is focused: held Enter follows nothing', () =>
      withLive(async ({ page, link, publish, freshHref }) => {
        await link.focus();
        await publish();
        assert.equal(await page.evaluate(() => document.activeElement === window.__liveLink), true, 'focus left the invalidated link');
        await page.keyboard.down('Enter');
        await freshHref();
        await page.keyboard.down('Enter'); // auto-repeat of the held key
        await page.keyboard.up('Enter');
        await page.waitForTimeout(500);
        assert.ok((await hashOf(page)).startsWith('#live'), 'Enter navigated away from Live');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => location.hash.startsWith('#review'));
        assert.ok((await hashOf(page)).includes('e'.repeat(64)), 'a new Enter did not open the republished save');
        return 'inert while focused; the first and repeated Enter stayed on Live; a new press opened the republished save (SIMULATED service response)';
      }));

    await step('5. SIMULATED Live republish between pointer down and up on Review last round', () =>
      withLive(async ({ page, link, publish, freshHref }) => {
        await link.hover();
        await page.mouse.down();
        await publish();
        await page.mouse.up();
        await freshHref();
        await page.waitForTimeout(500);
        assert.ok((await hashOf(page)).startsWith('#live'), 'the release navigated away from Live');
        await link.click();
        await page.waitForFunction(() => location.hash.startsWith('#review'));
        assert.ok((await hashOf(page)).includes('e'.repeat(64)), 'the next click did not open the republished save');
        return 'the press did not navigate; the next click opened the republished save (SIMULATED service response)';
      }));

    await step('5. SIMULATED Live republish during a middle-button press opens no tab', () =>
      withLive(async ({ page, context, link, publish, freshHref }) => {
        const middle = async () => {
          await link.hover();
          await page.mouse.down({ button: 'middle' });
        };
        // Control: an unchanged save does open a tab, so the check below can fail.
        const control = context.waitForEvent('page', { timeout: 10000 });
        await middle();
        await page.mouse.up({ button: 'middle' });
        await (await control).close();
        await page.bringToFront();
        const opened = [];
        context.on('page', tab => opened.push(tab));
        await middle();
        await publish();
        await page.mouse.up({ button: 'middle' });
        await freshHref();
        await page.waitForTimeout(1500);
        assert.equal(opened.length, 0, 'the release opened a tab');
        assert.ok((await hashOf(page)).startsWith('#live'));
        return 'an unchanged save opened a tab; the republished press opened none (SIMULATED service response)';
      }));

    await step('5. SIMULATED Live republish keeps a focused report link mounted and inert', () =>
      withLive(async ({ page, republish, revision }) => {
        const report = page.locator('.live-report a').filter({ hasText: /^Review round \d+$/ }).first();
        await report.focus();
        await report.evaluate(node => { window.__reportLink = node; });
        republish();
        await t.button(page, 'Check now').evaluate(b => b.click());
        await page.waitForFunction(() => window.__reportLink.getAttribute('aria-disabled') === 'true');
        assert.deepEqual(await page.evaluate(() => [window.__reportLink.isConnected,
          window.__reportLink.hasAttribute('href'), document.activeElement === window.__reportLink]),
        [true, false, true], 'the invalidated report link was remounted, kept an href or lost focus');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
        assert.ok((await hashOf(page)).startsWith('#live'), 'Enter followed the invalidated report link');
        await t.button(page, 'Show new round').click();
        await page.waitForFunction(rev => [...document.querySelectorAll('.live-report a')]
          .some(a => /^Review round \d+$/.test(a.textContent.trim()) && a.getAttribute('href')?.includes(rev)), revision);
        return 'the pinned report link stayed focused and inert; Show new round offered the republished save (SIMULATED service response)';
      }));

    // ---- 6. Reduced motion -------------------------------------------------------------
    await step('6. Reduced motion: approach replay is user-started, pausable and ends at the death', () =>
      inPage(browser, { reducedMotion: 'reduce' }, async page => {
        await t.open(page);
        assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
        await t.rewind(page);
        const bar = t.transport(page);
        assert.equal(await t.button(bar, 'Play replay').count(), 1, 'opening a comparison started playback');
        const transitions = await page.locator('section.setup-review, section.setup-review *').evaluateAll(els =>
          els.map(el => getComputedStyle(el).transitionDuration.split(',').map(s => parseFloat(s) * (s.includes('ms') ? 0.001 : 1))).flat());
        assert.ok(transitions.length && transitions.every(value => value <= 0.001), 'a transition still runs under reduced motion');
        const approach = t.button(t.panel(page), 'Replay approach');
        await approach.click();
        await t.button(bar, 'Pause replay').waitFor();
        await t.button(bar, 'Play replay').waitFor();
        await t.at(page, fixture.death, fixture.floor, 0.02);
        await approach.click();
        await t.button(bar, 'Pause replay').click();
        const paused = (await t.debug(page)).time;
        assert.ok(paused < fixture.death, 'the approach was already over when paused');
        await page.waitForTimeout(700);
        assert.equal((await t.debug(page)).time, paused, 'Pause did not stop the approach replay');
        return `no autoplay, no CSS transitions on the panel, approach plays only when asked, pauses, and stops at ${seconds(fixture.death)}`;
      }));

    // ---- A2. Coaching findings: Rewind the setup and Save cue --------------------------
    await step('A2. Coaching finding starts Rewind the setup and Save cue stores a setup cue', async () => {
      if (!fixture.coached) return 'SKIPPED: coaching has no finding for the chosen death';
      return inPage(browser, {}, async page => {
        await t.open(page, t.href());
        const rail = page.locator('#rail-coaching');
        await rail.locator('.coach-detail').waitFor();
        assert.equal(await t.deathButton(page).count(), 0, 'a comparison was already running');
        const findRewind = async () => {
          for (const scope of [/^For you/, /^Whole round/]) {
            await rail.getByRole('button', { name: scope }).click();
            const all = rail.getByRole('button', { name: /^Show all/ });
            if (await all.count()) await all.click();
            const cards = rail.locator('.coach-findings .coach-finding > button');
            for (let i = 0; i < await cards.count(); i++) {
              await cards.nth(i).click();
              const rewind = t.button(rail.locator('.coach-detail'), 'Rewind the setup');
              if (!await rewind.count()) continue;
              await rewind.click();
              const event = new URLSearchParams((await hashOf(page)).split('?')[1]).get('event');
              if (event === String(fixture.feedIndex)) return true;
            }
          }
          return false;
        };
        assert.ok(await findRewind(), 'no finding offered Rewind the setup for the chosen death');
        await t.button(t.panel(page), t.deathName).waitFor();
        await t.at(page, fixture.then, fixture.floor);
        await t.saveCue(page);
        const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).cues.map(c => ({ category: c.category, round: c.round, note: c.note })), CUE_KEY);
        assert.deepEqual(saved, [{ category: 'setup_review', round: fixture.round, note: CUE_NOTE }]);
        await cutAndBack(page);
        return 'the finding opened the comparison on the replay map and saved one setup_review cue through the shared store; '
          + '3D and Back did not reopen it';
      });
    });

    // ---- E12. Direct routes into the lazily loaded panels ------------------------------
    await step('E12. Direct links and the lazily loaded panels load their chunks without page errors', () => inPage(browser, {}, async page => {
      const chunks = new Set();
      page.on('response', r => { const m = /\/assets\/([A-Za-z0-9_]+)-[\w-]+\.js$/.exec(r.url()); if (m && r.ok()) chunks.add(m[1]); });
      const need = async (...names) => {
        for (let i = 0; i < 60 && !names.every(name => chunks.has(name)); i++) await page.waitForTimeout(500);
        assert.ok(names.every(name => chunks.has(name)), `chunks ${names} not loaded: ${[...chunks]}`);
        assert.equal(await page.getByText(/failed to load/).count(), 0, 'a panel reports that it failed to load');
      };
      await openRecap(page);
      await need('TeamRecap', 'MapModel');
      await page.goto(base.origin + '/#aim');
      await need('AimHub');
      await page.goto(t.href({ workspace: 'team' }));
      await page.locator('.team-briefing').first().waitFor();
      await need('TeamBriefing', 'NativeTeamComparison');
      await page.locator('summary', { hasText: 'Player match statistics and pivotal moments' }).click();
      await need('MatchBriefing');
      await t.open(page, t.href());
      await page.locator('#rail-coaching .coach-detail').waitFor();
      await need('NativeReplay', 'NativeCoaching');
      await page.locator('#coach-tab-patterns').click();
      await page.locator('#coach-panel-patterns').getByRole('heading').first().waitFor();
      await page.locator('summary', { hasText: 'Plan reference' }).click();
      await page.locator('.rail-section__body').getByText(/Sheet \d/).first().waitFor();
      await need('BlueprintView');
      if (status.diagnosticsEnabled === true) {
        await page.evaluate(() => { location.hash = '#decode'; });
        await page.getByRole('heading', { name: 'Decode diagnostics' }).waitFor();
        await need('DecodeDiagnostics');
      }
      await page.goto(base.origin + '/#setups');
      await page.getByRole('heading', { name: 'Typical setups', level: 1 }).waitFor();
      await need('TypicalSetups');
      await page.goto(base.origin + '/#live');
      await page.getByRole('heading', { name: 'Live Review', level: 1 }).waitFor();
      await need('LiveReview');
      return 'Recap, Aim, Team, match statistics, Replay, Coaching with Patterns, Plan reference, '
        + (status.diagnosticsEnabled === true ? 'Decode diagnostics, ' : '') + 'Setups and Live loaded';
    }));
  } finally {
    await browser.close();
    // In the finally block so that an early return still reports and fails.
    summarize();
  }
}

function summarize() {
  const count = state => results.filter(r => r.state === state);
  console.log(`\n${count('PASS').length} passed, ${count('FAIL').length} failed, ${count('SKIP').length} skipped of ${results.length}`);
  for (const state of ['FAIL', 'SKIP']) if (count(state).length) console.log(`${state}: ${count(state).map(r => r.name).join(' ; ')}`);
  if (!results.length) console.log('No check ran: ONLY matched no step name.');
  if (count('FAIL').length || !results.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(scrub(error.message));
  process.exitCode = 1;
});
