const path = require('node:path');
const { chromium } = require('playwright-core');

const base = process.env.NATIVE_URL ?? 'http://127.0.0.1:8770';
const destination = path.resolve(__dirname, '../../docs/screenshots/native');
const matchName = 'Match-2026-12-01_19-28-07-25504';
const schemes = (process.env.NATIVE_SCHEMES ?? 'light,dark').split(',');

const viewports = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

async function openMatch(page) {
  await page.goto(base);
  await page.getByRole('button', { name: new RegExp(matchName) }).first().click();
  await page.getByRole('button', { name: /Decode 6 of 6 files|Decode 6 of 6 file/ }).click();
  await page.locator('.match-strip').waitFor({ timeout: 120_000 });
  await page.locator('.native-replay canvas').first().waitFor({ timeout: 120_000 });
  await page.waitForTimeout(900);
}

async function selectRound(page, number) {
  const chip = page.getByRole('button', { name: new RegExp(`^Round ${number}[,\\s]`) });
  await chip.first().click();
  await page.waitForTimeout(500);
}

async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: path.join(destination, `${name}.png`), fullPage });
}

async function audit(page, label) {
  const report = await page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      problems.push(`horizontal overflow ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    }
    const clock = document.querySelector('.match-strip__clock-time');
    if (!clock) problems.push('missing clock');
    else {
      const size = parseFloat(getComputedStyle(clock).fontSize);
      if (size < 24) problems.push(`clock ${size}px`);
    }
    const small = new Set();
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || !element.textContent?.trim()) continue;
      if (element.children.length > 0 && !element.matches('button, a, summary, kbd, code, td, th, dt, dd, span, p')) continue;
      const size = parseFloat(style.fontSize);
      if (size < 12) small.add(`${element.tagName}.${element.className}:${size}`);
    }
    if (small.size) problems.push(`small text: ${[...small].slice(0, 8).join(', ')}`);
    const header = document.querySelector('.evidence-badges')?.textContent ?? '';
    if (!/Native tracks validated · 10\/10 · 6 rounds/.test(header)) problems.push(`header: ${header}`);
    return problems;
  });
  if (report.length) console.log(`AUDIT ${label}: ${report.join(' | ')}`);
  else console.log(`AUDIT ${label}: ok`);
}

async function jumpToFinding(page) {
  const card = page.locator('.coach-finding button', { hasText: 'noSleep_rb6 died on 2F' }).first();
  await card.waitFor({ timeout: 30_000 });
  await card.click();
  await page.waitForTimeout(700);
}

(async () => {
  const browser = await chromium.launch({
    channel: 'msedge',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const errors = new Set();
  try {
    for (const scheme of schemes) {
      for (const [device, viewport] of Object.entries(viewports)) {
        const page = await browser.newPage({ viewport, colorScheme: scheme });
        page.on('console', (message) => { if (message.type() === 'error') errors.add(message.text()); });
        page.on('pageerror', (error) => errors.add(error.message));
        await openMatch(page);
        await audit(page, `${device}-${scheme}`);

        await selectRound(page, 2);
        await shot(page, `replay-r2-${device}-${scheme}`);

        // Coaching is a rail section of Replay now, not a workspace tab.
        await page.locator('#rail-coaching').waitFor({ timeout: 30_000 });
        await page.evaluate(() => {
          const section = document.getElementById('rail-coaching');
          if (section) { section.open = true; section.scrollIntoView({ block: 'start' }); }
        });
        await page.waitForTimeout(800);
        await shot(page, `coaching-${device}-${scheme}`);

        await selectRound(page, 4);
        await page.waitForTimeout(500);
        await jumpToFinding(page);
        await shot(page, `finding-jump-${device}-${scheme}`);

        if (device === 'desktop' && scheme === 'light') {
          await page.screenshot({ path: path.join(destination, 'coaching-desktop-light-full.png'), fullPage: true });
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  if (errors.size) {
    for (const error of errors) console.error('BROWSER', error);
    process.exitCode = 1;
  }
  console.log(`Saved native screenshots to ${destination}`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
