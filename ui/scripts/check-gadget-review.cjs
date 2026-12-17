// Optional saved Villa window case. See docs/reviews/review-6.md for setup.
// Use a temporary browser profile. Keep match keys, screenshots and player data local.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function check(browser, base, match, width, height, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme });
  page.setDefaultTimeout(30000);
  let errors = 0;
  page.on('pageerror', () => errors++);
  const panel = page.locator('.native-activity');
  const trigger = panel.locator('summary');
  const filter = panel.getByRole('searchbox');
  const items = panel.locator('li button');
  const canvas = page.locator('.native-canvas-wrap canvas').first();
  const at = (time, floor) => page.waitForFunction(([t, f]) => {
    const d = document.querySelector('.native-canvas-wrap canvas')?.__mapDebug;
    return d && Math.abs(d.time - t) < 0.00001 && d.floor === f;
  }, [time, floor]);
  const fits = async () => {
    const box = await panel.boundingBox();
    const map = await canvas.boundingBox();
    assert.ok(box.y + box.height <= map.y + map.height, 'Activity clipped by map');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await page.goto(base.origin + '/#review?match=' + encodeURIComponent(match) + '&round=1&t=138.6&floor=1F');
  await at(138.6, '1F');
  const prompt = page.locator('.asset-notice__toggle');
  if (await prompt.isVisible()) {
    for (const expanded of [false, true]) {
      if (expanded) await prompt.click();
      const banner = await page.locator('.asset-notice').boundingBox();
      assert.ok(banner.y + banner.height <= (await canvas.boundingBox()).y, 'Artwork prompt covers map');
      if (!expanded) assert.ok(banner.height <= 48);
    }
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
  }
  await trigger.click();
  await fits();
  await filter.fill('hibana clay 1F');
  await filter.waitFor();
  assert.equal(await items.count(), 2);
  await fits();
  await items.first().click();
  await at(59.702779, '1F');
  await trigger.click();
  await filter.fill('2f');
  await items.first().click();
  await at(8.538348, '2F');
  await page.locator('.native-activity-back').click();
  await at(138.6, '1F');
  assert.ok(await canvas.evaluate(el => el === document.activeElement));
  await trigger.click();
  await panel.getByRole('button', { name: 'Key', exact: true }).click();
  await panel.getByRole('button', { name: 'Mark', exact: true }).click();
  await panel.getByText('Smoke', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await trigger.evaluate(el => el === document.activeElement && !el.parentElement.open));
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto(base.origin + '/#review?match=' + encodeURIComponent(match) + '&round=1&event=3&t=139.272&floor=1F');
  await at(139.272, '1F');
  const scale = () => canvas.evaluate(c => c.__mapDebug.scale);
  const anchor = () => canvas.evaluate(c => c.__mapDebug.setup);
  await button('Zoom in').click();
  const originalScale = await scale();
  await button('Rewind the setup').click();
  await at(59.702779, '1F');
  const point = await anchor();
  assert.ok(point);
  const flips = width === 1440 ? 10 : 1;
  for (let i = 0; i < flips; i++) {
    await button('Death · 139.3 s').click();
    await at(139.272, '1F');
    const next = await anchor();
    assert.ok(Math.hypot(point[0]-next[0], point[1]-next[1]) <= 2);
    await button('Then · 59.7 s').click();
    await at(59.702779, '1F');
  }
  await page.getByLabel('Practice cue', {exact:true}).fill('Check the ground before vaulting');
  await button('Save cue').click();
  await page.getByText('Saved in Notes', { exact: true }).waitFor();
  if (width === 1440) {
    let downloads = 0;
    page.on('download', () => downloads++);
    await button('Preview card').click();
    const card = page.locator('dialog.setup-card canvas');
    await card.waitFor();
    const pixels = c => {
      const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let hash = 0;
      for (const value of data) hash = Math.imul(hash,31) + value | 0;
      return hash;
    };
    const first = await card.evaluate(pixels);
    await button('Cancel').click();
    assert.equal(downloads, 0);
    await button('Preview card').click();
    await card.waitFor();
    assert.equal(await card.evaluate(pixels),first);
    const [download] = await Promise.all([page.waitForEvent('download'), button('Save PNG').click()]);
    assert.equal(download.suggestedFilename(), 'setup-review.png');
    const bytes = require('node:fs').readFileSync(await download.path());
    assert.equal(bytes.readUInt32BE(16), 1024);
    assert.equal(bytes.readUInt32BE(20), 624);
    for (let i = 8; i < bytes.length; i += 12 + bytes.readUInt32BE(i))
      assert.ok(!['tEXt','iTXt','zTXt','eXIf'].includes(bytes.toString('ascii',i+4,i+8)));
    await button('Cancel').click();
    await button('Replay approach').click();
    await at(139.272, '1F');
    await button('Play replay').waitFor();
  }
  await button('Back to play').click();
  await at(139.272, '1F');
  await page.waitForFunction(s => document.querySelector('.native-canvas-wrap canvas')?.__mapDebug?.scale === s, originalScale);
  await page.reload();
  await button('Rewind the setup').click();
  await at(59.702779, '1F');
  assert.equal(await page.getByLabel('Practice cue', {exact:true}).inputValue(), 'Check the ground before vaulting');
  await page.locator('.review-header__browse').click();
  const resume = page.getByRole('link', {name:/^Continue .*59.7 s/});
  await resume.click();
  await at(59.702779,'1F');
  assert.equal(errors, 0);
  await page.close();
  console.log(width + '×' + height, colorScheme, 'passed');
}

async function main() {
  const match = process.env.SRL_VILLA_MATCH;
  assert.ok(match, 'Set SRL_VILLA_MATCH to the local Villa window case key');
  const base = new URL(process.argv[2] || 'http://127.0.0.1:8822');
  assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    await check(browser, base, match, 1440, 900, 'dark');
    await check(browser, base, match, 390, 844, 'light');
    await check(browser, base, match, 360, 640, 'dark');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error.message.replaceAll(process.env.SRL_VILLA_MATCH || 'undefined', '[local match]'));
  process.exitCode = 1;
});
