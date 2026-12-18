// Desktop browser checks for the "Rewind the setup" paths that unit tests cannot reach.
// Needs a local server on a replay library that holds the saved Villa window case, the
// production UI in ui/dist, and installed Edge. See docs/reviews/review-6.md#verification-and-reproduction.
//
//   SRL_VILLA_MATCH=<key of the Villa window case>        required
//   SRL_VILLA_MATCH_2=<key of a second Villa match>       optional; required for --strict
//   ONLY=<text>                                           run only steps whose name includes text
//   node ui/scripts/check-setup-paths.cjs [--strict] [--only=<text>] [http://127.0.0.1:18941]
//
// --strict exits nonzero unless every check runs and passes: no missing second fixture,
// no unavailable Live save or reel recording, and no ONLY filter.
// Decode every round of both matches first (open them once, or call the decode API),
// otherwise a cold parse can exceed the 30 s step timeout and look like a UI failure.
// Uses a throwaway browser profile per check. Never writes screenshots, match keys or
// player data; failure messages have the keys scrubbed. Separate from `npm test` (needs a server).
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const KEY = 'siege-replay-lab.practice-cues.v1';
const EVENT = '&event=3&t=139.272&floor=1F';
const DEATH = 139.272;
const THEN = 59.702779;
const results = [];
let discovered = 0;
let selected = 0;
const secrets = [process.env.SRL_VILLA_MATCH, process.env.SRL_VILLA_MATCH_2].filter(Boolean);
const scrub = text => secrets.reduce((out, key) => out.split(key).join('[local match]'), String(text));
const skip = reason => ({ skipped: reason });

async function step(name, fn) {
  discovered += 1;
  if (only && !name.includes(only)) return;
  selected += 1;
  const started = Date.now();
  try {
    const outcome = await fn();
    const reason = outcome && typeof outcome === 'object' && typeof outcome.skipped === 'string' ? outcome.skipped : null;
    if (reason) {
      results.push({ name, status: 'skip', note: reason });
      console.log('SKIP', name, '-', scrub(reason));
    } else {
      const note = typeof outcome === 'string' ? outcome : outcome?.note ?? '';
      results.push({ name, status: 'pass', note });
      console.log('PASS', name, note ? '- ' + scrub(note) : '', `(${((Date.now() - started) / 1000).toFixed(1)} s)`);
    }
  } catch (error) {
    results.push({ name, status: 'fail', note: error.message });
    console.log('FAIL', name, '-', scrub(error.message).split('\n').slice(0, 6).join(' | '));
  }
}

const argv = process.argv.slice(2);
const strict = argv.includes('--strict') || process.env.STRICT === '1';
let only = process.env.ONLY || null;
for (const arg of argv) if (arg.startsWith('--only=')) only = arg.slice('--only='.length);
const baseArg = argv.find(arg => !arg.startsWith('--'));
const base = new URL(baseArg || 'http://127.0.0.1:8822');
function tools(base, match) {
  const review = (q = '', m = match) => `${base.origin}/#review?match=${encodeURIComponent(m)}&round=1${q}`;
  const debug = page => page.locator('.native-canvas-wrap canvas').first().evaluate(c => {
    const d = c.__mapDebug;
    return d && { time: d.time, floor: d.floor, scale: d.scale, setup: d.setup, markers: d.markers, view: d.view, fit: d.fit };
  });
  const at = (page, time, floor, within = 0.00001) => page.waitForFunction(([t, f, w]) => {
    const d = document.querySelector('.native-canvas-wrap canvas')?.__mapDebug;
    return d && Math.abs(d.time - t) < w && (f === undefined || d.floor === f);
  }, [time, floor, within]);
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const ready = async page => {
    await page.locator('.native-canvas-wrap canvas').first().waitFor();
    const notice = page.locator('.asset-notice__toggle');
    if (await notice.isVisible().catch(() => false)) await page.getByRole('button', { name: 'Not now', exact: true }).click().catch(() => {});
  };
  const open = async (page, hash) => { await page.goto(hash); await ready(page); };
  const rewind = async page => {
    await button(page, 'Rewind the setup').click();
    const choices = page.locator('.setup-review__choices button');
    if (await choices.count()) await choices.first().click();
    await at(page, THEN, '1F');
  };
  return { review, debug, at, button, ready, open, rewind };
}

async function newPage(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}

const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 2;

async function main() {
  const match = process.env.SRL_VILLA_MATCH;
  assert.ok(match, 'Set SRL_VILLA_MATCH to the local Villa window case key');
  const match2 = process.env.SRL_VILLA_MATCH_2 || null;
  assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));
  const t = tools(base, match);
  // SwiftShader gives headless Edge a real WebGL 2 context; the fallback check removes it again.
  const browser = await chromium.launch({ channel: 'msedge', headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    // ---- A1.1 View in 3D, then browser Back and the return control --------------------------
    for (const via of ['browser Back', 'Replay tab']) {
      await step(`1. View in 3D from the comparison, return by ${via}`, async () => {
        const { context, page, errors } = await newPage(browser);
        try {
          await t.open(page, t.review(EVENT));
          await t.button(page, 'Zoom in').click();
          await t.button(page, 'Zoom in').click();
          const canvas = page.locator('.native-canvas-wrap canvas').first();
          const box = await canvas.boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width / 2 - 70, box.y + box.height / 2 + 35, { steps: 6 });
          await page.mouse.up();
          await t.at(page, DEATH, '1F');
          const before = await t.debug(page);
          assert.ok(before.view.k > 1.2 && (before.view.dx !== 0 || before.view.dy !== 0), 'the view was not zoomed and panned: ' + JSON.stringify(before.view));
          await t.rewind(page);
          await t.button(page, 'View in 3D').click();
          await page.locator('.recap-stage canvas').first().waitFor();
          assert.ok(/workspace=recap/.test(await page.evaluate(() => location.hash)), 'URL is not the recap workspace');
          const slider = await page.locator('#recap-time').inputValue();
          assert.ok(Math.abs(Number(slider) - THEN) < 0.1, 'recap opened at ' + slider + ' s, not the Then time');
          if (via === 'browser Back') await page.goBack();
          else await page.getByRole('tab', { name: 'Replay', exact: true }).or(page.getByRole('button', { name: 'Replay', exact: true })).first().click();
          await t.at(page, DEATH, '1F');
          await page.waitForFunction(s => document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.scale === s, before.scale);
          const after = await t.debug(page);
          for (const key of ['k', 'dx', 'dy'])
            assert.ok(Math.abs(after.view[key] - before.view[key]) <= 0.5, `view.${key} ${before.view[key]} -> ${after.view[key]}: pan or zoom was not restored`);
          assert.equal(await page.locator('.review-floor__choices button[aria-pressed="true"]').first().innerText().then(s => s.trim()), '1F', 'explicit floor was not restored after the 3D cut');
          assert.match(await page.evaluate(() => location.hash), /[?&]floor=1F\b/);
          assert.equal(errors.length, 0, errors[0]);
          return `time ${after.time}, floor ${after.floor}, scale ${after.scale.toFixed(3)}, pan ${after.view.dx.toFixed(0)},${after.view.dy.toFixed(0)}, zoom ${after.view.k.toFixed(2)} and explicit floor 1F restored`;
        } finally { await context.close(); }
      });
    }

    await step('1. Follow floor: Rewind, View in 3D and browser Back restore Follow and the view', async () => {
      const { context, page, errors } = await newPage(browser);
      try {
        await t.open(page, t.review('&event=3&t=139.272'));
        assert.equal(await page.locator('.review-floor__choices button[aria-pressed="true"]').first().innerText().then(s => s.trim()), 'Follow', 'the test did not start on Follow');
        await t.button(page, 'Zoom in').click();
        await t.button(page, 'Zoom in').click();
        const canvas = page.locator('.native-canvas-wrap canvas').first();
        const box = await canvas.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 + 30, { steps: 5 });
        await page.mouse.up();
        await t.at(page, DEATH, '1F');
        const before = await t.debug(page);
        await t.rewind(page);
        await t.button(page, 'View in 3D').click();
        await page.locator('.recap-stage canvas').first().waitFor();
        await page.goBack();
        await t.at(page, DEATH, '1F');
        await page.waitForFunction(s => document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.scale === s, before.scale);
        const after = await t.debug(page);
        for (const key of ['k', 'dx', 'dy'])
          assert.ok(Math.abs(after.view[key] - before.view[key]) <= 0.5, `view.${key} ${before.view[key]} -> ${after.view[key]} was not restored`);
        assert.equal(await page.locator('.review-floor__choices button[aria-pressed="true"]').first().innerText().then(s => s.trim()), 'Follow', 'Follow was not restored after the 3D cut');
        assert.ok(!/[?&]floor=/.test(await page.evaluate(() => location.hash)), 'the URL kept an explicit floor instead of Follow');
        assert.equal(await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).count(), 0, 'the comparison reopened after browser Back');
        assert.equal(errors.length, 0, errors[0]);
        return `time ${after.time}, floor ${after.floor} following the player, pan/zoom restored and Follow kept`;
      } finally { await context.close(); }
    });
    await step('1. No WebGL 2: explained fallback and no dead button', async () => {
      const { context, page, errors } = await newPage(browser);
      try {
        await context.addInitScript(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
            return /^(experimental-)?webgl2$/.test(type) ? null : original.call(this, type, ...rest);
          };
        });
        await t.open(page, t.review(EVENT));
        assert.equal(await page.evaluate(() => !document.createElement('canvas').getContext('webgl2')), true, 'stub not applied');
        await t.rewind(page);
        const view = t.button(page, 'View in 3D');
        assert.equal(await view.isDisabled(), true, 'View in 3D is enabled without WebGL 2');
        await page.locator('.setup-review').getByText('3D view unavailable: WebGL 2 is not available in this browser.').waitFor();
        await view.click({ force: true, timeout: 2000 }).catch(() => {});
        assert.ok(!/workspace=recap/.test(await page.evaluate(() => location.hash)), 'a disabled click still navigated');
        await t.button(page, 'Back to play').first().click();
        await t.at(page, DEATH, '1F');
        assert.equal(errors.length, 0, errors[0]);
        return 'disabled with the reason on screen; Back to play still returns';
      } finally { await context.close(); }
    });

    // ---- A1.2 Change the selected event during a comparison, then Back to play --------------
    await step('2. Event change during a comparison keeps the return point', async () => {
      const { context, page, errors } = await newPage(browser);
      try {
        await t.open(page, t.review(EVENT));
        const original = await page.locator('.tl-marker.is-selected').getAttribute('aria-label');
        await t.rewind(page);
        const markers = page.locator('.tl-marker');
        const other = markers.nth(0);
        assert.notEqual(await other.getAttribute('aria-label'), original);
        await other.click();
        await page.waitForFunction(label => document.querySelector('.tl-marker.is-selected')?.getAttribute('aria-label') !== label, original);
        const panel = page.locator('.setup-review').first();
        assert.equal(await panel.getByRole('button', { name: /^Death ·/ }).count(), 0, 'comparison framing is still locked on the old pair');
        await t.button(page, 'Back to play').waitFor();
        await t.button(page, 'Back to play').click();
        await t.at(page, DEATH, '1F');
        assert.equal(await page.locator('.tl-marker.is-selected').getAttribute('aria-label'), original, 'the original event was not reselected');
        assert.ok(/event=3\b/.test(await page.evaluate(() => location.hash)), 'URL does not name the original event');
        assert.equal(errors.length, 0, errors[0]);
        return 'comparison left on the event change; Back to play returned to 139.272 s and the original event';
      } finally { await context.close(); }
    });

    await step('2. Scrubbing: an active comparison pauses playback, ordinary playback keeps playing', async () => {
      const { context, page } = await newPage(browser);
      try {
        await t.open(page, t.review(EVENT));
        await t.button(page, 'Play replay').first().click();
        await t.button(page, 'Pause replay').first().waitFor();
        await t.button(page, 'Forward 5 seconds').click();
        await page.waitForTimeout(400);
        assert.equal(await t.button(page, 'Pause replay').count() > 0, true, 'an ordinary scrub paused playback');
        await t.button(page, 'Pause replay').first().click();
        const resume = (await t.debug(page)).time;
        await t.rewind(page);
        await t.button(page, 'Replay approach').click();
        await t.button(page, 'Pause replay').first().waitFor();
        await t.button(page, 'Back 5 seconds').click();
        await t.button(page, 'Play replay').first().waitFor();
        assert.equal(await page.locator('.setup-review').getByRole('button', { name: /^Death ·/ }).count(), 0, 'the comparison stayed locked after a manual seek');
        await t.button(page, 'Back to play').click();
        await t.at(page, resume, '1F');
        return 'plain scrub kept playing; scrub during Replay approach paused and left the comparison; Back to play still returned';
      } finally { await context.close(); }
    });

    // ---- A1.3 Cross-match Watch example ----------------------------------------------------
    await step('3. Cue saved in one match shows in another and Watch example opens the unchanged source', async () => {
      if (!match2) return skip('set SRL_VILLA_MATCH_2 to a second Villa match to run this check');
      const { context, page, errors } = await newPage(browser);
      try {
        await t.open(page, t.review(EVENT));
        await t.rewind(page);
        await page.getByLabel('Practice cue', { exact: true }).fill('Check the ground before vaulting');
        await t.button(page, 'Save cue').click();
        await page.getByText('Saved in Notes', { exact: true }).waitFor();
        let found = null;
        for (let round = 1; round <= 6 && !found; round++) {
          await page.goto(`${base.origin}/#review?match=${encodeURIComponent(match2)}&round=${round}`);
          await t.ready(page);
          const aside = page.locator('aside.setup-review').filter({ hasText: 'Practice ·' });
          if (await aside.count().then(Boolean).catch(() => false) || await aside.first().waitFor({ timeout: 4000 }).then(() => true, () => false)) found = round;
        }
        assert.ok(found, 'no round of the second Villa match on the cue side showed the reminder');
        const aside = page.locator('aside.setup-review').filter({ hasText: 'Practice ·' }).first();
        assert.match(await aside.innerText(), /Check the ground before vaulting/);
        await aside.getByRole('button', { name: 'Watch example', exact: true }).or(aside.getByRole('link', { name: 'Watch example' })).first().click();
        await t.at(page, THEN, '1F');
        assert.ok(page.url().includes(encodeURIComponent(match)) || page.url().includes(match), 'did not open the source match');
        await t.button(page, 'Death · 139.3 s').waitFor();
        assert.equal(errors.length, 0, errors[0]);
        return `reminder appeared on round ${found} of the second match; Watch example opened the source round at ${THEN.toFixed(1)} s with the comparison active`;
      } finally { await context.close(); }
    });

    for (const [name, patch, pattern] of [
      ['changed revision', cue => { cue.revision = 'f'.repeat(64); }, /revision (changed|could not be verified)|changed/i],
      ['source match gone', cue => { cue.matchId = '0000000000000000'; }, /no longer in the replay library/i],
    ]) {
      await step(`3. Watch example refuses cleanly: ${name}`, async () => {
        if (!match2) return skip('set SRL_VILLA_MATCH_2 to a second Villa match to run this check');
        const { context, page, errors } = await newPage(browser);
        try {
          await t.open(page, t.review(EVENT));
          await t.rewind(page);
          await page.getByLabel('Practice cue', { exact: true }).fill('Check the ground before vaulting');
          await t.button(page, 'Save cue').click();
          await page.getByText('Saved in Notes', { exact: true }).waitFor();
          await page.evaluate(([key, patchSource]) => {
            const store = JSON.parse(localStorage.getItem(key));
            new Function('cue', patchSource)(store.cues[0]);
            localStorage.setItem(key, JSON.stringify(store));
          }, [KEY, '(' + patch.toString() + ')(cue)']);
          let shown = null;
          for (let round = 1; round <= 6 && !shown; round++) {
            await page.goto(`${base.origin}/#review?match=${encodeURIComponent(match2)}&round=${round}`);
            await page.reload();
            await t.ready(page);
            const aside = page.locator('aside.setup-review').filter({ hasText: 'Practice ·' });
            if (await aside.first().waitFor({ timeout: 4000 }).then(() => true, () => false)) shown = aside.first();
          }
          assert.ok(shown, 'the reminder did not appear for the altered cue');
          const text = await shown.innerText();
          assert.match(text, /Example unavailable/);
          assert.match(text, pattern);
          assert.equal(await shown.getByRole('button', { name: 'Watch example' }).count(), 0, 'Watch example is offered for a refused cue');
          assert.equal(errors.length, 0, errors[0]);
          return text.replace(/\s+/g, ' ').trim();
        } finally { await context.close(); }
      });
    }

    await step('3. Open exact cue from Notes starts the comparison; View in 3D and Back do not replay it', async () => {
      const { context, page, errors } = await newPage(browser);
      try {
        await t.open(page, t.review(EVENT));
        await t.rewind(page);
        await page.getByLabel('Practice cue', { exact: true }).fill('Check the ground before vaulting');
        await t.button(page, 'Save cue').click();
        await page.getByText('Saved in Notes', { exact: true }).waitFor();
        const savedRef = await page.evaluate(k => JSON.parse(JSON.parse(localStorage.getItem(k)).cues[0].findingId), KEY);
        assert.equal(savedRef.length, 8, 'the saved cue does not include label and operator identity');
        assert.equal(typeof savedRef[6], 'string');
        assert.equal(typeof savedRef[7], 'string');
        await page.getByRole('button', { name: 'Practice notes', exact: true }).first().click();
        await page.getByRole('button', { name: 'Open exact cue' }).first().waitFor();
        await page.getByRole('button', { name: 'Open exact cue' }).first().click();
        await t.ready(page);
        await t.at(page, THEN, '1F');
        await page.waitForFunction(() => Array.isArray(document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.setup));
        await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).waitFor();
        await t.button(page, 'View in 3D').click();
        await page.locator('.recap-stage canvas').first().waitFor();
        await page.goBack();
        await t.at(page, DEATH, '1F');
        await page.waitForTimeout(700);
        const after = await t.debug(page);
        assert.ok(Math.abs(after.time - DEATH) < 0.02, 'browser Back reopened the cue and sought Then: ' + after.time);
        assert.equal(after.setup, null, 'the comparison reopened after browser Back');
        assert.equal(await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).count(), 0, 'the comparison panel stayed active after browser Back');
        assert.equal(await page.locator('.review-floor__choices button[aria-pressed="true"]').first().innerText().then(s => s.trim()), '1F', 'the explicit floor was not restored after the cue comparison 3D cut');
        assert.match(await page.evaluate(() => location.hash), /[?&]floor=1F\b/);
        assert.equal(errors.length, 0, errors[0]);
        return 'cue opened at ' + THEN.toFixed(1) + ' s with exact identity; Back returned to ' + after.time.toFixed(1) + ' s on explicit 1F without replaying the cue';
      } finally { await context.close(); }
    });
    // ---- A1.4 Team Recap Focus: keyboard trap, Escape, focus return, export -----------------
    await step('4. Team Recap Focus traps Tab and Shift+Tab, Escape returns focus', async () => {
      const { context, page, errors } = await newPage(browser, { viewport: { width: 1440, height: 500 } });
      try {
        await page.goto(t.review('&workspace=recap&t=' + THEN));
        await page.locator('.recap-stage canvas').first().waitFor();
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
        const visited = new Set();
        for (const key of ['Tab', 'Shift+Tab']) {
          for (let i = 0; i < 40; i++) {
            await page.keyboard.press(key);
            assert.ok(await inside(), `focus left the dialog on ${key} press ${i + 1}`);
            visited.add(await page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 20)));
          }
        }
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        await page.waitForFunction(() => document.activeElement?.classList.contains('recap-focus-toggle'));
        assert.equal(errors.length, 0, errors[0]);
        return `80 Tab/Shift+Tab presses stayed inside (${visited.size} distinct stops); Escape closed it and returned focus to Focus`;
      } finally { await context.close(); }
    });

    await step('4. Focus is disabled while a reel is being recorded', async () => {
      const { context, page, errors } = await newPage(browser, { viewport: { width: 1440, height: 500 } });
      try {
        await page.goto(t.review('&workspace=recap&t=' + THEN));
        await page.locator('.recap-stage canvas').first().waitFor();
        const download = page.getByRole('button', { name: /Download team coaching reel/ }).first();
        if (!await download.isVisible()) {
          const disclosure = page.locator('summary', { hasText: /Export|Download|Reel/i }).first();
          if (await disclosure.count()) await disclosure.click();
        }
        await download.waitFor({ state: 'attached' });
        if (await download.isDisabled()) return skip('the reel download is disabled for this round (' + (await page.locator('.recap-export').innerText()).replace(/\s+/g, ' ').slice(0, 120) + ')');
        await download.click({ force: true });
        await page.getByRole('button', { name: 'Cancel recording' }).first().waitFor();
        const toggle = page.locator('.recap-focus-toggle').first();
        assert.equal(await toggle.isDisabled(), true, 'Focus is enabled while recording');
        assert.match(await toggle.getAttribute('title'), /Finish or cancel recording/);
        await page.getByRole('button', { name: 'Cancel recording' }).first().click();
        await page.waitForFunction(() => !document.querySelector('.recap-focus-toggle')?.disabled);
        assert.equal(errors.length, 0, errors[0]);
        return 'Focus was disabled with its reason during the recording and enabled again after Cancel recording';
      } finally { await context.close(); }
    });

    // ---- A1.5 Live: a republish while "Review last round" is focused (SIMULATED) ---------------
    await step('5. SIMULATED Live republish while Review last round is focused', async () => {
      const response = await fetch(base.origin + '/api/live-review');
      assert.ok(response.ok, 'live-review route returned ' + response.status);
      const live = await response.json();
      if (!live.round) return skip('the server has no readable last save to stub from');
      const republished = JSON.parse(JSON.stringify(live));
      republished.round.fileRevision = live.round.fileRevision === 'e'.repeat(64) ? 'f'.repeat(64) : 'e'.repeat(64);
      let current = live;
      const { context, page, errors } = await newPage(browser);
      try {
        // Simulated: the real service answers with a fixed saved round; the route swaps it for a
        // republished copy of the same file (new revision) while the link is focused.
        await page.route('**/api/live-review*', route => route.fulfill({ json: current }));
        await page.goto(base.origin + '/#live');
        const link = page.getByRole('link', { name: 'Review last round' });
        await link.waitFor();
        const seen = await link.getAttribute('href');
        assert.ok(seen.includes(live.round.fileRevision), 'link does not carry the seen revision');
        await link.focus();
        await page.evaluate(() => { window.__focusedSaveLink = document.activeElement; });
        current = republished;
        await page.getByRole('button', { name: 'Check now' }).evaluate(b => b.click());
        await page.waitForFunction(() => {
          const a = [...document.querySelectorAll('a')].find(el => el.textContent?.trim() === 'Review last round');
          return a && a.getAttribute('aria-disabled') === 'true';
        }, null, { timeout: 8000 });
        const disabled = await link.evaluate(a => ({
          href: a.getAttribute('href'), aria: a.getAttribute('aria-disabled'),
          focused: document.activeElement === a && a === window.__focusedSaveLink,
        }));
        assert.equal(disabled.aria, 'true');
        assert.equal(disabled.href, null, 'the disabled save link still has a usable href');
        assert.equal(disabled.focused, true, 'focus left the disabled save link');
        assert.equal(await page.evaluate(() => location.hash), '#live');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => location.hash), '#live', 'Enter activated the stale save link');
        assert.equal(await link.evaluate(a => document.activeElement === a && a === window.__focusedSaveLink), true);
        await link.click({ force: true });
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => location.hash), '#live', 'a pointer click activated the stale save link');
        assert.equal(await link.getAttribute('href'), null, 'pointer down rebound the disabled save link');
        assert.equal(await link.getAttribute('aria-disabled'), 'true', 'pointer down re-enabled the disabled save link');
        assert.equal(await link.evaluate(a => document.activeElement === a && a === window.__focusedSaveLink), true, 'the click dropped focus from the disabled save link');
        const aux = await link.evaluate(a => {
          const event = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
          return { allowed: a.dispatchEvent(event), href: a.getAttribute('href'), aria: a.getAttribute('aria-disabled') };
        });
        assert.equal(aux.allowed, false, 'auxiliary activation was not prevented on the stale save link');
        assert.equal(aux.href, null, 'auxiliary activation found a usable href');
        assert.equal(aux.aria, 'true');
        assert.equal(await page.evaluate(() => location.hash), '#live');
        // Leave the link: blur clears the bound save, so the control follows the republished revision.
        await page.getByRole('button', { name: 'Pause auto-check' }).click();
        await page.waitForFunction(rev => {
          const a = [...document.querySelectorAll('a')].find(el => el.textContent?.trim() === 'Review last round');
          return a && !a.getAttribute('aria-disabled') && (a.getAttribute('href') || '').includes(rev);
        }, republished.round.fileRevision, { timeout: 8000 });
        const freshHref = await link.getAttribute('href');
        assert.ok(freshHref.includes(republished.round.fileRevision), 'after blur the link does not follow the republished save');
        assert.equal(errors.length, 0, errors[0]);
        return 'focus stayed on the disabled save link; Enter, click and auxiliary activation kept #live; after blur the link targets the republished save (SIMULATED service response)';
      } finally { await context.close(); }
    });

    await step('5b. SIMULATED Live republish preserves focus on another report link when invalidated', async () => {
      const response = await fetch(base.origin + '/api/live-review');
      assert.ok(response.ok, 'live-review route returned ' + response.status);
      const live = await response.json();
      if (!live.round) return skip('the server has no readable last save to stub from');
      const republished = JSON.parse(JSON.stringify(live));
      republished.round.fileRevision = live.round.fileRevision === 'd'.repeat(64) ? 'f'.repeat(64) : 'd'.repeat(64);
      let current = live;
      const { context, page, errors } = await newPage(browser);
      try {
        await page.route('**/api/live-review*', route => route.fulfill({ json: current }));
        await page.goto(base.origin + '/#live');
        const reportLink = page.locator('.live-report a').filter({ hasText: /^Review round \d+$/ }).first();
        await reportLink.waitFor();
        const seen = await reportLink.getAttribute('href');
        assert.ok(seen.includes(live.round.fileRevision), 'the report link does not carry the seen revision');
        await reportLink.focus();
        await page.evaluate(() => { window.__focusedReportLink = document.activeElement; });
        current = republished;
        await page.getByRole('button', { name: 'Check now' }).evaluate(b => b.click());
        await page.getByRole('button', { name: 'Show new round' }).waitFor({ timeout: 8000 });
        await page.waitForFunction(() => window.__focusedReportLink?.getAttribute('aria-disabled') === 'true');
        const state = await page.evaluate(() => {
          const a = window.__focusedReportLink;
          return { href: a?.getAttribute('href'), aria: a?.getAttribute('aria-disabled'),
            focused: a === document.activeElement, connected: Boolean(a?.isConnected) };
        });
        assert.equal(state.connected, true, 'the invalidated report link was replaced');
        assert.equal(state.aria, 'true');
        assert.equal(state.href, null, 'the invalidated report link still has a usable href');
        assert.equal(state.focused, true, 'focus left the invalidated report link');
        assert.equal(await page.evaluate(() => location.hash), '#live');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => location.hash), '#live', 'Enter activated the invalidated report link');
        await page.evaluate(() => window.__focusedReportLink?.click());
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => location.hash), '#live', 'a click activated the invalidated report link');
        await page.getByRole('button', { name: 'Show new round' }).click();
        await page.waitForFunction(rev => {
          const a = [...document.querySelectorAll('.live-report a')].find(el => /^Review round \d+$/.test(el.textContent?.trim() || ''));
          return a && !a.getAttribute('aria-disabled') && (a.getAttribute('href') || '').includes(rev);
        }, republished.round.fileRevision, { timeout: 8000 });
        assert.equal(errors.length, 0, errors[0]);
        return 'the focused report link stayed mounted and inert while the old save was pinned; Show new round re-enabled it for the republished revision';
      } finally { await context.close(); }
    });
    // ---- A1.6 Reduced motion ---------------------------------------------------------------
    await step('6. Reduced motion: approach replay is user-started, pausable and ends at the death', async () => {
      const { context, page, errors } = await newPage(browser, { reducedMotion: 'reduce' });
      try {
        await t.open(page, t.review(EVENT));
        assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
        await t.rewind(page);
        assert.ok(await t.button(page, 'Play replay').count(), 'opening a comparison started playback');
        const transitions = await page.locator('.setup-review, .setup-review *').evaluateAll(els =>
          els.map(el => getComputedStyle(el).transitionDuration.split(',').map(s => parseFloat(s) * (s.includes('ms') ? 0.001 : 1))).flat());
        assert.ok(transitions.every(seconds => seconds <= 0.001), 'a transition still runs under reduced motion');
        await t.button(page, 'Replay approach').click();
        await t.button(page, 'Pause replay').first().waitFor();
        await t.at(page, DEATH, '1F', 0.02);
        await t.button(page, 'Play replay').first().waitFor();
        await t.button(page, 'Replay approach').click();
        await t.button(page, 'Pause replay').first().click();
        const paused = (await t.debug(page)).time;
        await page.waitForTimeout(700);
        assert.equal((await t.debug(page)).time, paused, 'Pause did not stop the approach replay');
        assert.equal(errors.length, 0, errors[0]);
        return 'no autoplay, no CSS transitions on the panel, approach plays only when asked, pauses, and stops at 139.272 s';
      } finally { await context.close(); }
    });

    // ---- A2 Coaching: Rewind the setup, Save cue, 3D cut and Back -------------------------
    await step('A2. Coaching finding starts Rewind the setup, saves a cue and restores Follow after 3D', async () => {
      const { context, page, errors } = await newPage(browser);
      try {
        await page.goto(t.review('&workspace=coaching'));
        await t.ready(page);
        const finding = page.locator('.coach-detail');
        await finding.first().waitFor();
        // The death finding of the followed player is the one with an elimination event.
        const rewind = t.button(page, 'Rewind the setup');
        let tries = 0;
        while (!await rewind.first().isVisible() && tries++ < 12) {
          const next = page.locator('.coach-ranked button').nth(tries - 1);
          if (!await next.count()) break;
          await next.click();
        }
        await rewind.first().waitFor({ timeout: 5000 });
        await page.locator('.review-floor__choices button').filter({ hasText: /^Follow$/ }).first().click();
        assert.equal(await page.locator('.review-floor__choices button[aria-pressed="true"]').first().innerText().then(s => s.trim()), 'Follow');
        const fitButton = page.getByRole('button', { name: 'Fit all', exact: true });
        if (await fitButton.count()) await fitButton.click();
        await t.button(page, 'Zoom in').click();
        await t.button(page, 'Zoom in').click();
        const canvas = page.locator('.native-canvas-wrap canvas').first();
        const box = await canvas.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 - 55, box.y + box.height / 2 + 25, { steps: 5 });
        await page.mouse.up();
        const before = await t.debug(page);
        await rewind.first().click();
        await t.at(page, THEN, '1F');
        await page.waitForFunction(() => Array.isArray(document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.setup));
        await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).waitFor();
        assert.ok(/workspace=coaching/.test(await page.evaluate(() => location.hash)), 'the Coaching finding left its workspace');
        assert.match(await page.locator('.setup-review').getByRole('button', { name: /^Then/ }).innerText(), /59\.7/);
        assert.match(await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).innerText(), /139\.3/);
        await page.getByLabel('Practice cue', { exact: true }).fill('Coaching cue');
        await t.button(page, 'Save cue').click();
        await page.getByText('Saved in Notes', { exact: true }).waitFor();
        const saved = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).cues.map(c => ({ category: c.category, round: c.round, note: c.note, ref: JSON.parse(c.findingId) })), KEY);
        assert.deepEqual(saved.map(({ category, round, note }) => ({ category, round, note })), [{ category: 'setup_review', round: 1, note: 'Coaching cue' }]);
        assert.equal(saved[0].ref.length, 8);
        assert.equal(typeof saved[0].ref[6], 'string');
        assert.equal(typeof saved[0].ref[7], 'string');
        await t.button(page, 'View in 3D').click();
        await page.locator('.recap-stage canvas').first().waitFor();
        const recapTime = Number(await page.locator('#recap-time').inputValue());
        assert.ok(Math.abs(recapTime - THEN) < 0.1, 'the 3D cut opened at ' + recapTime + ' s, not the observation');
        await page.goBack();
        await t.at(page, DEATH, '1F');
        await page.waitForFunction(s => document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.scale === s, before.scale);
        await page.waitForTimeout(700);
        const after = await t.debug(page);
        assert.ok(Math.abs(after.time - DEATH) < 0.02, 'browser Back replayed the cue: ' + after.time);
        assert.equal(after.setup, null, 'the Coaching comparison reopened after browser Back');
        assert.equal(await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).count(), 0, 'the comparison panel stayed active after browser Back');
        assert.ok(/workspace=coaching/.test(await page.evaluate(() => location.hash)), 'browser Back did not restore the Coaching workspace');
        assert.equal(await page.locator('.review-floor__choices button[aria-pressed="true"]').first().innerText().then(s => s.trim()), 'Follow', 'Follow was not restored after the Coaching 3D cut');
        assert.ok(!/[?&]floor=/.test(await page.evaluate(() => location.hash)), 'the URL kept an explicit floor instead of Follow');
        for (const key of ['k', 'dx', 'dy'])
          assert.ok(Math.abs(after.view[key] - before.view[key]) <= 0.5, `view.${key} ${before.view[key]} -> ${after.view[key]} was not restored`);
        assert.equal(after.fit, before.fit, 'fit mode was not restored after the Coaching 3D cut');
        // Reopen the cue saved from Coaching through Notes: it must land on the exact observation.
        await page.goto(t.review('&workspace=notes'));
        await page.getByRole('button', { name: 'Open exact cue' }).first().waitFor();
        await page.getByRole('button', { name: 'Open exact cue' }).first().click();
        await t.ready(page);
        await t.at(page, THEN, '1F');
        await page.waitForFunction(() => Array.isArray(document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.setup));
        await page.locator('.setup-review').getByRole('button', { name: /^Death/ }).waitFor();
        assert.ok(!/workspace=coaching/.test(await page.evaluate(() => location.hash)), 'the saved cue did not reopen in Replay');
        assert.equal(errors.length, 0, errors[0]);
        return 'the Coaching finding opened the observation at 59.7 s on 1F and saved one setup cue; 3D and Back restored Follow, pan/zoom/fit and 139.272 s; the saved cue reopened at its observation';
      } finally { await context.close(); }
    });
    // ---- E12 deep links into the lazily loaded 3D and Aim routes --------------------------------
    await step('E12. Direct links to Team Recap 3D and Aim load their lazy chunks', async () => {
      const { context, page, errors } = await newPage(browser);
      try {
        const chunks = new Set();
        page.on('response', r => { const m = /\/assets\/([A-Za-z0-9_]+)-[\w-]+\.js$/.exec(r.url()); if (m) chunks.add(m[1]); });
        await page.goto(t.review('&workspace=recap&t=' + THEN));
        await page.locator('.recap-stage canvas').first().waitFor();
        assert.ok(chunks.has('TeamRecap') && chunks.has('MapModel'), 'recap chunks: ' + [...chunks]);
        await page.goto(base.origin + '/#aim');
        await page.locator('.aim-page, .aim-hub, main').first().waitFor();
        await page.waitForFunction(() => document.body.innerText.length > 200);
        assert.ok(chunks.has('AimHub'), 'Aim chunk not loaded: ' + [...chunks]);
        assert.equal(errors.length, 0, errors[0]);
        return 'loaded ' + [...chunks].sort().join(', ');
      } finally { await context.close(); }
    });
  } finally {
    await browser.close();
  }
  const passed = results.filter(r => r.status === 'pass').length;
  const skipped = results.filter(r => r.status === 'skip').length;
  const failed = results.filter(r => r.status === 'fail');
  const notRun = discovered - selected;
  console.log(`\n${passed} passed, ${skipped} skipped, ${failed.length} failed; ${passed + failed.length} of ${discovered} checks executed${notRun ? `, ${notRun} not selected` : ''}${strict ? ' (strict)' : ''}`);
  if (failed.length) console.log('Failed: ' + failed.map(r => r.name).join(' ; '));
  if (skipped) console.log('Skipped: ' + results.filter(r => r.status === 'skip').map(r => r.name).join(' ; '));
  if (only && !results.length) {
    console.error('ONLY/--only selected no checks.');
    process.exitCode = 1;
  } else if (failed.length || (strict && (only || skipped || notRun))) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(scrub(error.message));
  process.exitCode = 1;
});
