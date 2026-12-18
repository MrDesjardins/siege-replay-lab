/*
 * 3D & Aim Focus view layout check.
 *
 * Not part of `npm test`: it needs a running local service and a saved match
 * with an Aim-indexed round (defaults to Kafe R1, eca59340d997dd74). In Focus
 * view, in both 3D encounter and Top-down tracks modes, with the Activity
 * index open and closed, at 1440x900 and 1366x768, the map stage must be fully
 * visible, at least max(320 px, 55% of the viewport height) tall, and the 3D
 * canvas must fill it. Opening Activity must never move the stage, and with the
 * Activity list scrolled to its last row the stage must still be fully visible
 * while that last row is readable. A missing Activity disclosure is a failure,
 * not a skip. Measurements never reset the dock or window scroll.
 *
 * Usage:
 *   node ui/scripts/focus-layout-check.cjs --base http://127.0.0.1:8765
 *       [--match eca59340d997dd74] [--round 1]
 */
const { chromium } = require('C:/code/siege-replay-lab/ui/node_modules/playwright-core');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:8765') || '').replace(/\/$/, '');
const MATCH = arg('match', 'eca59340d997dd74');
const ROUND = arg('round', '1');
const VIEWPORTS = [[1440, 900], [1366, 768]];
const LAUNCH = { channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };

const failures = [];
function check(condition, label, detail = '') {
  const text = detail ? `${label} (${detail})` : label;
  console.log(`${condition ? 'ok  ' : 'FAIL'} ${text}`);
  if (!condition) failures.push(text);
}

// Measure the page exactly as a viewer sees it: no scroll reset. `offset` is the
// stage's layout offset inside the dock, which scrolling cannot change.
const measure = (page) => page.evaluate(() => {
  const dock = document.querySelector('.aim-theater--focus .aim-theater-dock');
  const box = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), w: Math.round(b.width) };
  };
  const stage = dock?.querySelector('.aim-stage') ?? null;
  return {
    viewport: window.innerHeight,
    dockScroll: dock ? Math.round(dock.scrollTop) : null,
    focus: Boolean(document.querySelector('.aim-theater--focus')),
    stage: box(stage),
    offset: stage ? stage.offsetTop : null,
    canvas: box(stage?.querySelector('canvas')),
    tracks: box(dock?.querySelector('.aim-encounter-tracks')),
    activityOpen: Boolean(document.querySelector('.aim-theater--focus .aim-activity-disclosure[open]')),
  };
});

function assertStage(label, m, expectCanvas) {
  const need = Math.max(320, Math.round(m.viewport * 0.55) - 2);
  check(m.focus, `${label}: Focus view is on`);
  check(m.stage && m.stage.h >= need, `${label}: stage at least ${need}px tall`, `stage ${m.stage && m.stage.h}px`);
  check(m.stage && m.stage.top >= 0 && m.stage.bottom <= m.viewport, `${label}: stage fully inside the ${m.viewport}px viewport`,
    m.stage ? `${m.stage.top}-${m.stage.bottom}` : 'no stage');
  if (expectCanvas) {
    check(m.canvas && Math.abs(m.canvas.h - (m.stage.h - 2)) <= 3 && m.canvas.w >= m.stage.w - 4,
      `${label}: 3D canvas fills the stage`, `canvas ${m.canvas && m.canvas.w}x${m.canvas && m.canvas.h}, stage ${m.stage.w}x${m.stage.h}`);
  } else {
    check(m.tracks && Math.abs(m.tracks.h - (m.stage.h - 2)) <= 3, `${label}: top-down tracks fill the stage`,
      `tracks ${m.tracks && m.tracks.h}px, stage ${m.stage.h}px`);
  }
}

(async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    // Compact layout (under 700 px tall): the dock keeps its own Activity disclosure, so Focus must not add a second one.
    for (const [width, height] of [[1366, 650]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${BASE}/#review?match=${MATCH}&round=${ROUND}&workspace=aim`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.aim-focus-toggle', { timeout: 90000 });
      await page.locator('.aim-focus-toggle').first().click();
      await page.waitForSelector('.aim-theater--focus', { timeout: 10000 });
      await page.waitForTimeout(600);
      const count = await page.locator('.aim-theater--focus .aim-activity-disclosure').count();
      check(count <= 1, `${width}x${height} compact focus: at most one Activity index`, `found ${count}`);
      await page.close();
    }
    for (const [width, height] of VIEWPORTS) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error.message)));
      await page.goto(`${BASE}/#review?match=${MATCH}&round=${ROUND}&workspace=aim`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.aim-focus-toggle', { timeout: 90000 });
      await page.locator('.aim-focus-toggle').first().click();
      await page.waitForSelector('.aim-theater--focus', { timeout: 10000 });
      await page.waitForTimeout(600);

      for (const mode of ['3D encounter', 'Top-down tracks']) {
        const button = page.getByRole('button', { name: mode }).first();
        if (!(await button.count()) || await button.isDisabled()) { check(false, `${width}x${height} ${mode}: mode button is available`); continue; }
        await button.click();
        await page.waitForTimeout(mode === '3D encounter' ? 2500 : 700);
        const three = mode === '3D encounter';
        const label = `${width}x${height} ${mode}`;

        const summary = page.locator('.aim-theater--focus .aim-activity-disclosure > summary').first();
        const hasActivity = (await summary.count()) > 0;
        check(hasActivity, `${label}: the Activity disclosure is in Focus view`);
        const activityCount = await page.locator('.aim-theater--focus .aim-activity-disclosure').count();
        check(activityCount === 1, `${label}: exactly one Activity index`, `found ${activityCount}`);
        if (hasActivity && await page.evaluate(() => Boolean(document.querySelector('.aim-theater--focus .aim-activity-disclosure[open]')))) {
          await summary.click();
          await page.waitForTimeout(300);
        }
        const closed = await measure(page);
        assertStage(`${label}, Activity closed`, closed, three);

        if (hasActivity) {
          await summary.click();
          await page.waitForTimeout(500);
          const open = await measure(page);
          check(open.activityOpen, `${label}: Activity index opened`);
          assertStage(`${label}, Activity open`, open, three);
          check(open.offset === closed.offset && open.stage.top === closed.stage.top, `${label}: opening Activity does not move the stage`,
            `${closed.stage.top} -> ${open.stage.top} (offset ${closed.offset} -> ${open.offset})`);
          // Read the list to its end the way a viewer does: scroll the Activity box
          // to the bottom, then bring its last row into view, which scrolls every
          // ancestor that has to move (the dock, if the layout made it).
          const end = await page.evaluate(() => {
            const body = document.querySelector('.aim-theater--focus .aim-activity-disclosure .aim-disclosure__body');
            if (!body) return null;
            body.scrollTop = body.scrollHeight;
            const rows = [...body.querySelectorAll('li, tr, button, [role="row"]')].filter((el) => el.getClientRects().length);
            rows[rows.length - 1]?.scrollIntoView({ block: 'nearest' });
            return { client: body.clientHeight, scroll: body.scrollHeight, overflowY: getComputedStyle(body).overflowY };
          });
          await page.waitForTimeout(200);
          check(end !== null, `${label}: Activity list body found`);
          if (end) {
            check(end.overflowY === 'auto' || end.overflowY === 'scroll', `${label}: Activity list scrolls inside its own box`, JSON.stringify(end));
            check(end.client >= 120, `${label}: Activity box is tall enough to read`, `${end.client}px`);
          }
          const atEnd = await measure(page);
          assertStage(`${label}, Activity open and scrolled to its end`, atEnd, three);
          check(atEnd.dockScroll === 0, `${label}: reading the Activity list does not scroll the dock`, `dock scrollTop ${atEnd.dockScroll}`);
          const last = await page.evaluate(() => {
            const body = document.querySelector('.aim-theater--focus .aim-activity-disclosure .aim-disclosure__body');
            const rows = body ? [...body.querySelectorAll('li, tr, button, [role="row"]')].filter((el) => el.getClientRects().length) : [];
            const row = rows[rows.length - 1];
            if (!row) return null;
            const rect = row.getBoundingClientRect();
            const box = body.getBoundingClientRect();
            return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), boxTop: Math.round(box.top), boxBottom: Math.round(box.bottom), viewport: window.innerHeight };
          });
          check(last !== null, `${label}: Activity list has rows`);
          if (last) {
            check(last.bottom <= last.boxBottom + 1 && last.top >= last.boxTop - 1 && last.bottom <= last.viewport,
              `${label}: the last Activity row is readable at the end of the list`, JSON.stringify(last));
          }
          await summary.click();
        }
      }
      check(errors.length === 0, `${width}x${height}: no page errors`, errors.slice(0, 2).join(' | '));
      await page.close();
    }
  } finally {
    await browser.close();
  }
  if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1); }
  console.log('\nall focus layout checks passed');
})().catch((error) => { console.error('ERR', error.message); process.exit(1); });
