// Headless browser check of the Typical setups page against a running server
// whose replay folder holds saved matches.
//   node scripts/check-typical-setups.cjs http://127.0.0.1:8799 ../out/typical-check/shots
// The address is required: it presses Analyse when some matches are still
// unread, so point it at a test server with its own --cache-dir.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

if (!process.argv[2]) {
  console.error('Usage: node scripts/check-typical-setups.cjs <server URL> [screenshot folder]\n'
    + 'Name a test server with its own --cache-dir: this presses Analyse.');
  process.exit(2);
}

(async () => {
  const base = new URL(process.argv[2]);
  const shots = path.resolve(process.argv[3] || '.');
  fs.mkdirSync(shots, { recursive: true });
  const shot = (page, name) => page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  const noSideScroll = async (page, where) => assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no horizontal scroll: ${where}`);
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const [width, height, scheme] of [[1440, 900, 'dark'], [1440, 900, 'light'], [390, 844, 'dark']]) {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme });
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      await page.goto(base.origin + '/#setups');
      await page.getByRole('heading', { name: 'Typical setups', level: 1 }).waitFor();
      await page.getByTestId('setups-coverage').waitFor();
      // Every workspace link is visible without scrolling the header.
      const hidden = () => page.evaluate(() => {
        const nav = document.querySelector('.mode-switch').getBoundingClientRect();
        return [...document.querySelectorAll('.mode-switch a')].filter(link => {
          const box = link.getBoundingClientRect();
          return box.left < nav.left - 1 || box.right > nav.right + 1;
        }).map(link => link.textContent);
      });
      assert.deepEqual(await hidden(), [], `header links at ${width}`);
      const analyse = page.getByRole('button', { name: 'Analyse' });
      if (await analyse.count()) {
        await shot(page, `before-${width}-${scheme}`);
        await analyse.click();
        await page.getByText(/Analysing \d+ of \d+ match folders/).waitFor();
        await shot(page, `running-${width}-${scheme}`);
        await page.getByText(/Analysing \d+ of \d+ match folders/).waitFor({ state: 'detached', timeout: 1800000 });
      }
      await page.locator('.setups-grid').waitFor();
      console.log(`${width} ${scheme}: ${await page.getByTestId('setups-coverage').innerText()}`);
      if (await page.getByTestId('setups-gaps').count()) console.log('  ' + await page.getByTestId('setups-gaps').innerText());
      const select = page.locator('.setups-map select');
      const maps = await select.locator('option').evaluateAll(options => options.map(o => [o.value, o.textContent.trim()]));
      assert.ok(maps.length, 'at least one map');
      for (const [slug, title] of width > 1000 && scheme === 'dark' ? maps : maps.slice(0, 1)) {
        await select.selectOption(slug);
        await page.locator(`.setups-plan[aria-label^="${title.split(' · ')[0]}"]`).waitFor();
        // Widest view first: thrown items and single-round spots.
        await page.getByLabel(/Include thrown items/).check();
        await page.getByLabel('Show spots seen in at least').selectOption('1');
        const tabs = page.locator('.setups-plan .floor-tab');
        console.log(`  ${title} · floors ${(await tabs.allInnerTexts()).join(', ').replace(/\s+/g, ' ')}`);
        for (let i = 0; i < await tabs.count(); i += 1) {
          await tabs.nth(i).click();
          const name = (await tabs.nth(i).innerText()).replace(/\s+\d+$/, '').trim();
          if (name === 'Off plan') continue;
          await page.waitForFunction(() => {
            const image = document.querySelector('.setups-canvas img');
            return image && image.complete && image.naturalWidth > 0;
          });
          // Every spot centre sits inside the plan, or the page says how many do not.
          const outside = await page.evaluate(() => {
            const box = document.querySelector('.setups-canvas').getBoundingClientRect();
            return [...document.querySelectorAll('.setups-heat')].filter(circle => {
              const r = circle.getBoundingClientRect();
              const x = r.x + r.width / 2, y = r.y + r.height / 2;
              return x < box.left || x > box.right || y < box.top || y > box.bottom;
            }).length;
          });
          const noted = await page.getByTestId('setups-off-frame').count()
            ? Number.parseInt(await page.getByTestId('setups-off-frame').innerText(), 10) : 0;
          assert.equal(outside, noted, `${slug} ${name}: spots outside the plan`);
          if (noted) console.log(`    ${name}: ${noted} outside the drawn area`);
        }
        await tabs.first().click();
        await page.getByRole('button', { name: 'Clear filters' }).click();
        await noSideScroll(page, slug);
        await shot(page, `map-${slug}-${width}-${scheme}`);
      }
      const spot = page.locator('.setups-list button').first();
      if (await spot.count()) {
        await spot.click();
        assert.match(await page.locator('.setups-detail').innerText(), /\d+ of \d+ rounds/);
      }
      await page.getByLabel(/Include thrown items/).check();
      await shot(page, `thrown-${width}-${scheme}`);
      await page.getByText('What this does and does not show').click();
      await noSideScroll(page, 'details open');
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log('typical setups browser check passed');
})().catch(e => { console.error(e); process.exit(1); });
