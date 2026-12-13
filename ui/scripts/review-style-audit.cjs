/*
 * Visual-system audit for Match Review workspaces.
 *
 * Not part of the test suite (it needs a running local service and a browser).
 * It screenshots each workspace and reports the counts the UX review uses:
 * distinct font sizes/families, radii, shadows, gradients, backdrop filters,
 * text colours, plus top chrome and stage measurements.
 *
 * Usage:
 *   node ui/scripts/review-style-audit.cjs --base http://127.0.0.1:8822 --out out/phaseC/before
 */
const { chromium } = require('C:/code/siege-replay-lab/ui/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:8822') || '').replace(/\/$/, '');
const OUT = path.resolve(arg('out', 'out/phaseC/before'));

const PAGES = [
  ['replay', '#review?match=9dd756bb7b9bef72&round=6&player=aliciadakilla'],
  ['recap', '#review?match=9dd756bb7b9bef72&round=6&player=aliciadakilla&workspace=recap'],
  ['coaching-heatmap', '#review?match=b92015c9d0c0ab2e&round=2&player=noSleep_rb6&file=Match-2026-12-12_19-10-26-72232-R02.rec&workspace=coaching&coach=heatmap&revision=e622e4921e8ee3f85954f2d22cb3e99a8c6a484c8e90c86dc4708d0da96531b4'],
  ['team', '#review?match=9dd756bb7b9bef72&round=6&player=aliciadakilla&workspace=team'],
];

const AIM = '#review?match=f5c36e8056ba3265&round=1&player=noSleep_rb6&workspace=aim';

async function auditPage(page) {
  return page.evaluate(() => {
    const listed = [];
    for (const el of document.querySelectorAll('body *')) {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (rect.width < 1 || rect.height < 1) continue;
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
      listed.push({ el, style });
    }
    const tally = (pick) => {
      const map = new Map();
      for (const item of listed) {
        const value = pick(item.style);
        if (!value) continue;
        const entry = map.get(value) || { count: 0, examples: [] };
        entry.count += 1;
        if (entry.examples.length < 4) entry.examples.push(describe(item.el));
        map.set(value, entry);
      }
      return [...map.entries()].sort((a, b) => b[1].count - a[1].count)
        .map(([value, entry]) => ({ value, count: entry.count, examples: entry.examples }));
    };
    const describe = (el) => {
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
    const topbar = rect('.topbar');
    const reviewHeader = rect('.review-header');
    const stage = rect('.aim-stage') || rect('.recap-stage') || rect('.native-canvas-wrap');
    return {
      elements: listed.length,
      fontSizes: tally(style => style.fontSize),
      fontFamilies: tally(style => style.fontFamily.split(',')[0].replace(/["']/g, '').trim()),
      radii: tally(style => {
        const values = [style.borderTopLeftRadius, style.borderTopRightRadius,
          style.borderBottomRightRadius, style.borderBottomLeftRadius];
        return values.every(value => value === values[0]) ? values[0] : values.join(' ');
      }),
      shadows: tally(style => style.boxShadow === 'none' ? '' : style.boxShadow),
      gradients: tally(style => style.backgroundImage && style.backgroundImage !== 'none'
        && style.backgroundImage.includes('gradient') ? style.backgroundImage : ''),
      backdropFilters: tally(style => style.backdropFilter && style.backdropFilter !== 'none' ? style.backdropFilter : ''),
      textColors: tally(style => style.color),
      chrome: {
        topbarHeight: topbar?.height ?? null,
        reviewHeaderHeight: reviewHeader?.height ?? null,
        chromeHeight: topbar && reviewHeader ? Math.round((reviewHeader.bottom - topbar.top) * 10) / 10 : topbar?.height ?? null,
        stageTop: stage ? Math.round(stage.top * 10) / 10 : null,
      },
      sticky: (() => {
        const header = document.querySelector('.review-header');
        const bar = document.querySelector('.topbar');
        if (!header) return null;
        window.scrollTo(0, 2000);
        const after = header.getBoundingClientRect();
        const barHeight = bar?.getBoundingClientRect().height ?? 0;
        return { top: after.top, barHeight, visible: after.top <= barHeight + 1 && after.bottom > after.top };
      })(),
      docHeight: document.documentElement.scrollHeight,
    };
  });
}

async function open(browser, url, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  await page.goto(BASE + '/' + url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  return { page, errors };
}

async function settle(page) {
  await page.waitForSelector('.review-header', { timeout: 180000 });
  await page.waitForTimeout(6000);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const results = {};

  for (const [name, hash] of PAGES) {
    const { page, errors } = await open(browser, hash, 1440, 900);
    await settle(page);
    results[name] = await auditPage(page);
    results[name].errors = errors;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await shot(page, name);
    await page.close();
  }

  // 3D & Aim needs its own load: the stage is the largest surface and the rail
  // has workspace-specific content.
  {
    const { page, errors } = await open(browser, AIM, 1440, 900);
    await settle(page);
    await page.waitForTimeout(6000);
    results.aim = await auditPage(page);
    results.aim.errors = errors;
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'aim');
    await page.close();
  }

  // Aim hub, Live Review and the match gallery use the same app bar.
  for (const [name, hash, selector] of [
    ['aim-hub', '#aim', '.aim-page'],
    ['live', '#live', '.live-toolbar'],
    ['gallery', '#review', '.match-gallery, .welcome'],
  ]) {
    const { page, errors } = await open(browser, hash, 1440, 900);
    await page.waitForSelector(selector, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(4500);
    results[name] = await page.evaluate(() => {
      const topbar = document.querySelector('.topbar')?.getBoundingClientRect();
      return { topbarHeight: topbar?.height ?? null, docHeight: document.documentElement.scrollHeight };
    });
    results[name].errors = errors;
    await shot(page, name);
    await page.close();
  }

  // Phone header.
  {
    const { page, errors } = await open(browser, PAGES[0][1], 390, 844);
    await settle(page);
    results.phone = await auditPage(page);
    results.phone.errors = errors;
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'phone');
    await page.close();
  }

  fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify(results, null, 2));
  const summary = Object.fromEntries(Object.entries(results).map(([name, value]) => [name, {
    chrome: value.chrome ?? null,
    fontSizes: value.fontSizes?.length ?? null,
    fontFamilies: value.fontFamilies?.length ?? null,
    radii: value.radii?.length ?? null,
    shadows: value.shadows?.length ?? null,
    gradients: value.gradients?.length ?? null,
    backdropFilters: value.backdropFilters?.length ?? null,
    colors: value.textColors?.length ?? null,
  }]));
  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
})();
