const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { copyFile, mkdir } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');

const base = process.env.AIM_URL ?? 'http://127.0.0.1:8765';
const destination = process.argv[2] ?? path.resolve(__dirname, '../../out/aim-shots');
const verify = Boolean(process.env.AIM_VERIFY);

async function api(endpoint) {
  const response = await fetch(`${base}/api/aim/${endpoint}`);
  assert.ok(response.ok, `${endpoint} returned ${response.status}`);
  return response.json();
}

const isDuel = (e) => e.eventClass ? e.eventClass === 'duel' : e.confidence === 'kill_anchored' && !e.nonDuelReason;
const isContact = (e) => e.eventClass ? e.eventClass === 'contact' : e.confidence === 'proximity_only';
const events = (match) => match.rounds.flatMap((r) => r.engagements);
const matchHref = (match, player) => `#aim/match/${encodeURIComponent(match.match.matchId)}${player ? `?player=${encodeURIComponent(player)}` : ''}`;
const watchHref = (e, player) => `#aim/engagement/${e.id}?${new URLSearchParams({ match: e.matchId, ...(player ? { player } : {}) })}`;

async function chooseFight(match) {
  const duels = events(match).filter(isDuel);
  const ordered = [...duels.filter((e) => !e.excluded && e.horizontalErrorDeg != null && e.outcome === 'lost'), ...duels];
  for (const e of new Set(ordered)) {
    const detail = await api(`engagements/${e.id}`);
    if (detail.window && detail.actors.some((a) => a.role === 'player' && a.track.some((s) => s[4] != null))) return e;
  }
  throw new Error(`No playable duel in ${match.match.mapName}`);
}

(async () => {
  const overview = await api('overview');
  const reference = overview.recent.find((m) => m.matchId === process.env.AIM_MATCH)
    ?? [...overview.recent].reverse().find((m) => m.map === 'coastline');
  assert.ok(reference, 'Import a Coastline match before taking Aim screenshots');
  const match = await api(`matches/${reference.matchId}`);
  const featured = await chooseFight(match);
  const mapChecks = verify ? await Promise.all(['oregon', 'chalet'].map(async (map) => {
    const recent = overview.recent.find((m) => m.map === map);
    assert.ok(recent, `Import a ${map} match to verify unbanded floors`);
    return { map, e: await chooseFight(await api(`matches/${recent.matchId}`)) };
  })) : [];
  const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = new Set();
  try {
    for (const colorScheme of (process.env.AIM_SCHEMES ?? 'dark,light').split(',')) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme });
      const expectedErrors = new Set();
      page.on('pageerror', (e) => errors.add(e.message));
      page.on('response', (r) => { if (r.status() >= 400 && !expectedErrors.has(r.url())) errors.add(`${r.status()} ${r.url()}`); });
      page.on('console', (m) => {
        if (m.type() === 'error' && !expectedErrors.has(m.location().url)) errors.add(`${m.text()} ${m.location().url}`);
      });
      const visit = (hash) => page.goto(`${base}/${hash}`);
      const shot = (name, fullPage = false) => page.screenshot({ path: path.join(destination, `aim-${name}-${colorScheme}.png`), fullPage });
      const theater = () => page.locator('.aim-stage[data-ready="true"] canvas').waitFor({ timeout: 30_000 });
      const readyImages = () => page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); }));
      });

      await visit('#aim');
      await page.locator('.aim-hero h2').waitFor();
      await readyImages();
      await shot('home', true);
      const theme = await page.locator('html').evaluate((el) => getComputedStyle(el).colorScheme);
      console.log(`Aim ${colorScheme} browser preference → active CSS color scheme: ${theme}`);

      await visit(matchHref(match));
      await page.locator('.aim-match-hero h2').waitFor();
      await readyImages();
      await shot('match', true);
      if (verify) {
        assert.match(await page.locator('.aim-match-hero__stats').innerText(), /Duels won\s+\d+ of \d+/i);
        assert.equal(await page.locator('.aim-contacts[open]').count(), 0);
        const contacts = events(match).filter(isContact);
        if (contacts.length) {
          await page.getByRole('button', { name: /^Close contacts/ }).click();
          await page.locator('.aim-contacts li').first().waitFor();
          assert.equal(await page.locator('.aim-eng').count(), 0);
          assert.equal(await page.locator('.aim-contacts li').count(), contacts.length);
        }
        await page.getByRole('button', { name: /^Fights/ }).click();
        assert.equal(await page.locator('.aim-contacts').count(), 0);
        for (const label of ['Team kill', 'Suicide', 'Posthumous kill', 'Unknown killer']) {
          assert.equal(await page.locator('.aim-eng .aim-outcome').filter({ hasText: label }).count(), 0);
        }
      }

      await visit(watchHref(featured));
      await theater();
      await page.waitForTimeout(500); // Allow the map textures and initial framing to settle.
      await shot('theater');
      const frames = new Set();
      for (const [index, camera] of ['orbit', 'tactical', 'theater-pov', 'enemy-pov', 'chase'].entries()) {
        const key = String(index + 1);
        await page.keyboard.press(key);
        assert.match(await page.locator('.aim-stage__cams [aria-pressed="true"]').textContent(), new RegExp(`^${key}`));
        await page.waitForTimeout(750); // Eased camera transition, not playback.
        if (verify) {
          const box = await page.locator('.aim-stage canvas').boundingBox();
          const clip = { x: Math.round(box.x + box.width / 4), y: Math.round(box.y + box.height / 4),
            width: Math.round(box.width / 2), height: Math.round(box.height / 2) };
          frames.add(createHash('sha256').update(await page.screenshot({ clip })).digest('hex'));
        }
        if (verify || camera === 'theater-pov') await shot(camera);
      }
      if (verify) {
        assert.equal(frames.size, 5, 'All five cameras must change the center of the theater');
        console.log(`Coastline engagement ${featured.id}: all five cameras render distinct views`);
      }
      if (verify) {
        const scrub = page.getByRole('slider', { name: 'Engagement time' });
        await scrub.focus();
        await page.keyboard.press('End');
        await scrub.blur();
        const detail = await api(`engagements/${featured.id}`);
        const playerDied = featured.playerDeathT !== undefined ? featured.playerDeathT !== null : featured.playerDied || featured.outcome === 'lost';
        if (playerDied && detail.window.t1 >= (featured.playerDeathT ?? detail.window.killT ?? 0)) {
          await page.getByText('Aim ended', { exact: true }).waitFor();
          await shot('death');
        }
        for (const { map, e } of mapChecks) {
          await visit(watchHref(e));
          await theater();
          await page.getByRole('radio', { name: /unbanded/ }).first().click();
          await shot(`${map}-unbanded`);
          console.log(`Verified ${map}: engagement ${e.id} has a live canvas and selectable unbanded sheet`);
        }

        const missing = events(match).find((e) => isDuel(e) && e.horizontalErrorDeg == null && e.facingKiller != null);
        if (missing) {
          await visit(watchHref(missing));
          await theater();
          await page.getByText('Facing killer · 0.5 s before death').waitFor();
          assert.ok(await page.locator('.aim-facts dd').filter({ hasText: missing.reasons?.horizontalErrorDeg ?? 'Not measured' }).count());
        }
        const another = events(match).find((e) => isDuel(e) && e.enemy && e.enemy !== match.player);
        if (another) {
          const otherMatch = await api(`matches/${reference.matchId}?player=${encodeURIComponent(another.enemy)}`);
          const otherEngagement = events(otherMatch).find(isDuel);
          if (otherMatch.player && otherMatch.player !== match.player && otherEngagement) {
            await visit(matchHref(otherMatch, otherMatch.player));
            await page.locator('.aim-match-hero .eyebrow').filter({ hasText: otherMatch.player }).waitFor();
            // Intentionally omit the hint: a legacy engagement link still owns its perspective.
            await visit(`#aim/engagement/${otherEngagement.id}`);
            await page.waitForFunction(() => /\d+ \/ \d+/.test(document.querySelector('.aim-eng-hero__count')?.textContent ?? ''));
            const back = await page.locator('.aim-crumbs a').filter({ hasText: 'Coastline' }).first().getAttribute('href');
            const resolved = await api(`matches/${reference.matchId}?${back.split('?')[1]}`);
            assert.equal(resolved.player, otherMatch.player);
            console.log('Verified non-recorder match refresh and perspective on a legacy engagement link');
          }
        }
        expectedErrors.add(`${base}/api/aim/engagements/9007199254740991`);
        await visit(`#aim/engagement/9007199254740991?match=${reference.matchId}`);
        await page.getByRole('link', { name: 'Back to match' }).waitFor();
        await visit('#aim/match/%');
        await page.getByText('Invalid Aim link', { exact: true }).waitFor();

        await page.setViewportSize({ width: 390, height: 844 });
        for (const [route, selector] of [['#aim', '.aim-hero h2'], [matchHref(match), '.aim-match-hero h2'], [watchHref(featured), '.aim-stage[data-ready="true"]']]) {
          await visit(route);
          await page.locator(selector).first().waitFor();
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, `Horizontal overflow on ${route} at 390px`);
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  for (const error of errors) console.error(error);
  if (verify) assert.equal(errors.size, 0, 'Browser errors in captured routes');
  if (process.env.AIM_CURATE) {
    const curated = path.resolve(__dirname, '../../docs/screenshots');
    await mkdir(curated, { recursive: true });
    for (const name of ['home', 'match', 'theater', 'theater-pov']) {
      await copyFile(path.join(destination, `aim-${name}-dark.png`), path.join(curated, `aim-${name}.png`));
    }
  }
  console.log(`Saved Aim home, ${reference.matchId} match and ${featured.id} theater to ${destination}`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
