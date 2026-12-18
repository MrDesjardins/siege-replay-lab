// Desktop browser check of the Typical setups page against a running server
// whose cache holds typical-setups-2.json (python typical_setups.py build).
//   node scripts/check-typical-setups.cjs http://127.0.0.1:18942 ../out/gadgets/shots
// Pass --empty to check the empty state against a server with no cache file.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');

(async () => {
  const empty = process.argv.includes('--empty');
  const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const base = new URL(args[0] || 'http://127.0.0.1:8765');
  const shots = path.resolve(args[1] || '.');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const [width, height, scheme] of [[1440, 900, 'dark'], [1440, 900, 'light'], [390, 844, 'dark']]) {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme });
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      await page.goto(base.origin + '/#setups');
      await page.getByRole('heading', { name: 'Typical setups', level: 1 }).waitFor();
      if (empty) {
        await page.getByRole('heading', { name: /No typical-setups data/ }).waitFor();
        assert.equal(await page.locator('.setups-grid').count(), 0);
        await page.screenshot({ path: path.join(shots, `setups-empty-${width}-${scheme}.png`) });
        assert.deepEqual(errors, []);
        await page.close();
        continue;
      }
      await page.locator('.setups-canvas img').waitFor();
      await page.waitForFunction(() => { const i = document.querySelector('.setups-canvas img'); return i && i.complete && i.naturalWidth > 0; });
      const sample = await page.locator('.setups-sample').innerText();
      assert.match(sample, /observations? in \d+ of [\d,]+ round files/);
      assert.match(await page.getByLabel('Map coverage', { exact: true }).innerText(), /round files read.*usable clock.*at least one observation/);
      assert.match(await page.locator('.setups-scope').innerText(), /By side[\s\S]*By bomb site[\s\S]*files[\s\S]*observations/);
      assert.ok(await page.locator('.setups-spot').count() > 0, 'spots drawn');
      // Every spot sits inside the plan canvas.
      const canvas = await page.locator('.setups-canvas').boundingBox();
      for (const box of await page.locator('.setups-spot').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }))) {
        assert.ok(box.x + box.width / 2 >= canvas.x && box.x + box.width / 2 <= canvas.x + canvas.width, 'spot x inside plan');
        assert.ok(box.y + box.height / 2 >= canvas.y && box.y + box.height / 2 <= canvas.y + canvas.height, 'spot y inside plan');
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal page scroll');
      assert.ok(await page.getByText(/not recommendations/).count() > 0, 'tentative labelling');
      if (width > 1000) {
        // A kind filter narrows the sample, and a spot opens its detail with counts.
        const before = await page.locator('.setups-spot').count();
        await page.locator('.setups-chips button').first().click();
        assert.ok(await page.locator('.setups-spot').count() <= before);
        await page.locator('.setups-list button').first().click();
        await page.locator('.setups-detail').waitFor();
        assert.match(await page.locator('.setups-detail').innerText(), /round files/);
        await page.getByRole('button', { name: 'Clear filters' }).click();
        const select = page.locator('.setups-map select');
        const options = await select.locator('option').allTextContents();
        assert.ok(options.length >= 2);
        await select.selectOption({ index: 1 });
        await page.waitForFunction(() => document.querySelector('.setups-sample'));
      }
      await page.screenshot({ path: path.join(shots, `setups-${width}-${scheme}.png`) });
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log('typical setups browser check passed');
})().catch(e => { console.error(e); process.exit(1); });
