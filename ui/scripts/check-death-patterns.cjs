// Optional local check of the Coaching > Patterns tab against saved replays.
// Windows PowerShell: $env:NODE_PATH = "ui/node_modules"; node ui/scripts/check-death-patterns.cjs <base url> <match id> <player> [screenshot dir]
// (POSIX shells: NODE_PATH=ui/node_modules node ui/scripts/check-death-patterns.cjs ...)
// Run POST /api/coaching/death-patterns/analyse with the session token first (or press "Analyse"). Prints aggregates only; keep
// screenshots, match ids and player names local. Use a temporary browser profile.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');

async function check(browser, base, match, player, shots, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(60000);
  let errors = 0;
  page.on('pageerror', () => errors++);
  const link = base.origin + '/#review?match=' + encodeURIComponent(match) + '&round=1&workspace=coaching&coach=patterns&player=' + encodeURIComponent(player);
  await page.goto(link);
  // Phone widths stack the rail under the map behind a Details toggle.
  if (width <= 900) await page.getByText('Details', { exact: true }).first().click();
  const coverage = page.getByTestId('death-patterns-coverage');
  await coverage.waitFor();
  const summary = (await coverage.textContent()).replace(/\s+/g, ' ');
  const cards = page.locator('.death-pattern');
  const count = await cards.count();
  assert.ok(count >= 1, 'no pattern is shown for this player');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page scrolls sideways');
  const near = await page.locator('.death-pattern[data-kind="setup"]').count();
  const first = cards.first();
  await first.locator('summary').click();
  const rows = first.locator('.death-pattern__rows li');
  const listed = await rows.count();
  const claimed = (await first.locator('summary small').textContent()).match(/^(\d+) deaths? in (\d+) match/);
  assert.ok(claimed, 'summary states deaths and matches');
  assert.equal(listed, Number(claimed[1]), 'every death behind the count is listed');
  assert.ok(Number(claimed[1]) >= 3 && Number(claimed[2]) >= 2, 'the thresholds hold');
  assert.doesNotMatch(await page.locator('.death-patterns').innerText(), /killed by|caused by/i);
  if (shots) await page.screenshot({ path: path.join(shots, `death-patterns-${width}.png`) });
  const opened = first.locator('.death-pattern__rows li').first();
  const label = await opened.locator('button').getAttribute('aria-label');
  await opened.locator('button').click();
  await page.waitForFunction(() => /[#&?]event=\d+|[#&?]t=/.test(location.hash) && !/coach=patterns/.test(location.hash) || document.querySelector('.native-canvas-wrap canvas'));
  await page.locator('.native-canvas-wrap canvas').first().waitFor();
  const hash = await page.evaluate(() => location.hash);
  assert.match(hash, /round=\d+/, 'a round is open');
  assert.match(hash, /t=[\d.]+/, 'a moment is open');
  if (shots) await page.screenshot({ path: path.join(shots, `death-opened-${width}.png`) });
  assert.equal(errors, 0, 'page errors');
  await page.close();
  return { width, patterns: count, setupPatterns: near, firstPatternDeaths: listed, summary, openedRow: label };
}

(async () => {
  const [baseUrl, match, player, shots] = process.argv.slice(2);
  assert.ok(baseUrl && match && player, 'usage: check-death-patterns.cjs <base url> <match id> <player> [screenshot dir]');
  const base = new URL(baseUrl);
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      const result = await check(browser, base, match, player, shots, w, h);
      console.log(JSON.stringify(result));
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
