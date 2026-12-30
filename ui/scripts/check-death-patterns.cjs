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
  const link = base.origin + '/#review?match=' + encodeURIComponent(match) + '&round=1&coach=patterns&player=' + encodeURIComponent(player);
  await page.goto(link);
  // A coach= link opens the rail itself, on phones too.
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
  // Open a death from another match, then one from the match that is now decoded.
  const opened = [];
  for (let step = 0; step < 2; step++) {
    const expand = page.getByRole('button', { name: 'Expand review rail' });
    if (await expand.count()) await expand.click();
    await coverage.waitFor();
    const card = page.locator('.death-pattern').first();
    if (!await card.locator('details').evaluate(node => node.open)) await card.locator('summary').click();
    const before = await page.evaluate(() => location.hash);
    const current = new URLSearchParams(before.slice(8)).get('match');
    // The second step prefers a death from the match that is now decoded.
    const own = card.locator(`.death-pattern__rows li[data-match="${current}"] button`);
    const buttons = step && await own.count() > 1 ? own : card.locator('.death-pattern__rows button');
    let chosen = null;
    for (let index = 0; index < await buttons.count() && chosen === null; index++) {
      await buttons.nth(index).click();
      await page.waitForFunction(previous => location.hash !== previous, before, { timeout: 2000 }).catch(() => {});
      const hash = await page.evaluate(() => location.hash);
      if (hash !== before) chosen = { index, hash };
    }
    assert.ok(chosen, 'an Open button changes the moment');
    const target = new URLSearchParams(chosen.hash.slice(8));
    assert.match(chosen.hash, /round=\d+/, 'a round is open');
    assert.match(chosen.hash, /t=[\d.]+/, 'a moment is open');
    assert.equal(target.get('coach'), 'patterns', 'the list stays selected');
    await page.locator('.setup-review').first().waitFor();
    await page.waitForTimeout(2500);
    if (shots) await page.screenshot({ path: path.join(shots, `death-step${step + 1}-${width}.png`) });
    const open = await page.getByRole('button', { name: 'Collapse review rail' }).count() > 0;
    if (open) assert.equal(await page.locator('#coach-tab-patterns').getAttribute('aria-selected'), 'true');
    opened.push((target.get('match') === current ? 'same match' : 'another match') + (open ? ', rail open' : ', rail closed'));
  }
  if (shots) await page.screenshot({ path: path.join(shots, `death-opened-${width}.png`) });
  assert.equal(errors, 0, 'page errors');
  await page.close();
  return { width, patterns: count, setupPatterns: near, firstPatternDeaths: listed, summary, opened };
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
