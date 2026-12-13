/*
 * Visual regression checks for the Review phase C surfaces.
 *
 * Not part of `npm test`: it needs a running local service and a browser.
 * It reports, per page:
 *   - visible text / effective-background contrast (WCAG AA),
 *   - the largest control icon SVG and any icon over 24x24 px,
 *   - sibling-control overlap and overflow in the Team Recap layout,
 *   - app bar brand / mode-tab / Live hero treatment.
 *
 * Usage:
 *   node ui/scripts/review-visual-check.cjs --base http://127.0.0.1:8822 --out out/phaseC/iter-3
 */
const { chromium } = require('C:/code/siege-replay-lab/ui/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:8822') || '').replace(/\/$/, '');
const OUT = path.resolve(arg('out', 'out/phaseC/iter-3'));
const LAUNCH = {
  channel: 'msedge',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
};

const REVIEW = '#review?match=9dd756bb7b9bef72&round=6&player=aliciadakilla';
const AIM = '#review?match=f5c36e8056ba3265&round=1&player=noSleep_rb6&workspace=aim';
const PAGES = [
  ['recap', `${REVIEW}&workspace=recap`, '.recap-stage', [1440, 1280]],
  ['aim', AIM, '.aim-stage', [1440]],
  ['live', '#live', '.live-toolbar', [1440]],
  ['replay', `${REVIEW}&workspace=replay`, '.review-header', [1440]],
  ['team', `${REVIEW}&workspace=team`, '.team-briefing, .review-main', [1440]],
  ['aim-hub', '#aim', '.aim-page', [1440]],
  ['gallery', '#review', '.review-gallery, .welcome', [1440]],
];

function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function intersects(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 1 && h > 1 ? Math.round(w * h) : 0;
}

async function measure(page) {
  return page.evaluate(({ rectOfSource, intersectsSource }) => {
    const rectOf = new Function(`return (${rectOfSource})`)();
    const intersects = new Function(`return (${intersectsSource})`)();

    const describe = (el) => {
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const visible = (el) => {
      if (!el || !el.getClientRects().length) return false;
      if (typeof el.checkVisibility === 'function'
        && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      const style = getComputedStyle(el);
      return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
    };
    const parseColor = (value) => {
      if (!value) return null;
      const match = value.match(/rgba?\(([^)]+)\)/i);
      if (!match) return null;
      const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const blend = (top, bottom) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const effectiveBackground = (el) => {
      const layers = [];
      let node = el;
      let opaque = null;
      while (node && node.nodeType === 1) {
        const bg = parseColor(getComputedStyle(node).backgroundColor);
        if (bg && bg.a > 0.001) {
          if (bg.a >= 0.999) { opaque = { ...bg, a: 1 }; break; }
          layers.push(bg);
        }
        node = node.parentElement;
      }
      if (!opaque) {
        const body = parseColor(getComputedStyle(document.body).backgroundColor);
        opaque = body && body.a >= 0.999 ? { ...body, a: 1 } : { r: 11, g: 15, b: 21, a: 1 };
      }
      let result = opaque;
      for (let i = layers.length - 1; i >= 0; i -= 1) result = blend(layers[i], result);
      return result;
    };
    const luminance = ({ r, g, b }) => {
      const channel = (value) => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const contrastRatio = (fg, bg) => {
      const l1 = luminance(fg);
      const l2 = luminance(bg);
      const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
      return (hi + 0.05) / (lo + 0.05);
    };
    const srgb = (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

    // ---- Contrast over visible text -----------------------------------
    const failures = [];
    const ratios = [];
    const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      const text = (textNode.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const el = textNode.parentElement;
      if (!el || !visible(el)) continue;
      if (el.closest('svg, .sr-only, [aria-hidden="true"]')) continue;
      const style = getComputedStyle(el);
      const fg = parseColor(style.color);
      if (!fg) continue;
      const bg = effectiveBackground(el);
      const alphaFg = fg.a < 0.999 ? blend(fg, bg) : fg;
      const ratio = contrastRatio(alphaFg, bg);
      const size = Number.parseFloat(style.fontSize) || 0;
      const weight = Number.parseInt(style.fontWeight, 10) || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      const required = large ? 3 : 4.5;
      ratios.push({
        element: describe(el),
        text: text.slice(0, 60),
        color: srgb(alphaFg),
        background: srgb(bg),
        ratio: Math.round(ratio * 100) / 100,
        required,
      });
      if (ratio + 0.01 < required) {
        const key = `${describe(el)}|${srgb(alphaFg)}|${srgb(bg)}|${Math.round(ratio * 100)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        failures.push({
          element: describe(el),
          text: text.slice(0, 80),
          color: srgb(alphaFg),
          background: srgb(bg),
          ratio: Math.round(ratio * 100) / 100,
          required,
          fontSize: size,
          fontWeight: weight,
        });
      }
    }
    failures.sort((a, b) => a.ratio - b.ratio);
    ratios.sort((a, b) => a.ratio - b.ratio);

    // ---- Icon sizing ---------------------------------------------------
    const iconControls = [];
    const largeGraphics = [];
    for (const svg of document.querySelectorAll('svg')) {
      if (!visible(svg)) continue;
      const rect = svg.getBoundingClientRect();
      if (rect.width < 0.5 || rect.height < 0.5) continue;
      const inControl = Boolean(svg.closest('button, a, summary, nav, .icon-btn, .rail-section, .review-rail__toggle'));
      const hidden = svg.getAttribute('aria-hidden') === 'true';
      const decorative = Boolean(svg.closest('.aim-gate__icon, .aim-locked__icon, .spatial-lock__icon, .empty-note__icon, .aim-series__plot, .aim-kpi__spark, .aim-placement__fighter, .aim-chart, .aim-silhouette'));
      const entry = {
        element: describe(svg),
        width: Math.round(rect.width * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
        max: Math.round(Math.max(rect.width, rect.height) * 10) / 10,
        parent: describe(svg.parentElement),
      };
      if (decorative) {
        if (entry.max >= 24) largeGraphics.push(entry);
      } else if (inControl || hidden) iconControls.push(entry);
      else if (entry.max >= 24) largeGraphics.push(entry);
    }
    iconControls.sort((a, b) => b.max - a.max);
    const oversizedIcons = iconControls.filter((item) => item.max > 24.5);

    // ---- App bar -------------------------------------------------------
    const rgb = (el) => el ? getComputedStyle(el).color : null;
    const brand = document.querySelector('.brand');
    const brandText = document.querySelector('.brand__text h1');
    const modeTabs = [...document.querySelectorAll('.mode-switch__btn')];
    const activeMode = document.querySelector('.mode-switch__btn.is-active');
    const liveHero = document.querySelector('.live-hero');
    const chrome = {
      brand: brand ? {
        textDecoration: getComputedStyle(brand).textDecorationLine,
        color: rgb(brandText),
        height: Math.round(brand.getBoundingClientRect().height * 10) / 10,
      } : null,
      modeTabs: modeTabs.length ? {
        count: modeTabs.length,
        minHeight: Math.min(...modeTabs.map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10)),
        tallest: Math.max(...modeTabs.map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10)),
        activeBackground: activeMode ? getComputedStyle(activeMode).backgroundColor : null,
        activeColor: activeMode ? getComputedStyle(activeMode).color : null,
      } : null,
      liveHero: liveHero ? {
        backgroundImage: getComputedStyle(liveHero).backgroundImage,
        backgroundColor: getComputedStyle(liveHero).backgroundColor,
      } : null,
    };

    // ---- Team Recap layout --------------------------------------------
    const layout = {};
    const recapControls = document.querySelector('.recap-controls');
    if (recapControls) {
      const box = recapControls.getBoundingClientRect();
      const children = [...recapControls.children]
        .filter((el) => visible(el) && !el.classList.contains('recap-controls__spacer'))
        .map((el) => ({ element: describe(el), rect: rectOf(el) }));
      const overlaps = [];
      for (let i = 0; i < children.length; i += 1) {
        for (let j = i + 1; j < children.length; j += 1) {
          const area = intersects(children[i].rect, children[j].rect);
          if (area) overlaps.push({ a: children[i].element, b: children[j].element, area });
        }
      }
      const clipped = children
        .filter(({ rect }) => rect.left < box.left - 0.5 || rect.right > box.right + 0.5)
        .map(({ element, rect }) => ({ element, left: Math.round(rect.left), right: Math.round(rect.right), boxRight: Math.round(box.right) }));
      const floor = document.querySelector('.recap-controls label');
      layout.controls = {
        box: { left: Math.round(box.left), right: Math.round(box.right), width: Math.round(box.width) },
        scrollWidth: Math.round(recapControls.scrollWidth),
        clientWidth: Math.round(recapControls.clientWidth),
        floor: floor ? {
          element: describe(floor),
          rect: rectOf(floor),
          text: (floor.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
        } : null,
        children: children.map((c) => ({ ...c, rect: c.rect })),
        overlaps,
        clipped,
      };
    }
    const chapters = document.querySelector('.recap-chapters');
    const foot = document.querySelector('.recap-feed__foot');
    const feedList = document.querySelector('.recap-feed__list');
    const legend = document.querySelector('.recap-legend');
    const transport = document.querySelector('.recap-transport');
    if (chapters || foot || legend) {
      const chaptersChildren = chapters ? [...chapters.children].filter(visible) : [];
      const contentBottom = chaptersChildren.length
        ? Math.max(...chaptersChildren.map((el) => el.getBoundingClientRect().bottom)) : null;
      const chaptersBox = chapters ? chapters.getBoundingClientRect() : null;
      const footBox = foot ? foot.getBoundingClientRect() : null;
      layout.recap = {
        chaptersVsFoot: chapters && foot ? intersects(rectOf(chapters), rectOf(foot)) : 0,
        chaptersVsFeedList: chapters && feedList ? intersects(rectOf(chapters), rectOf(feedList)) : 0,
        legendVsTransport: legend && transport ? intersects(rectOf(legend), rectOf(transport)) : 0,
        chaptersContentOverflow: chaptersBox && contentBottom !== null
          ? Math.max(0, Math.round((contentBottom - chaptersBox.bottom) * 10) / 10) : 0,
        chaptersContentVsFoot: contentBottom !== null && footBox
          ? Math.max(0, Math.round((contentBottom - footBox.top) * 10) / 10) : 0,
        chaptersScroll: chapters ? {
          scrollHeight: chapters.scrollHeight,
          clientHeight: chapters.clientHeight,
        } : null,
        chapters: chapters ? rectOf(chapters) : null,
        foot: foot ? rectOf(foot) : null,
        legend: legend ? rectOf(legend) : null,
        transport: transport ? rectOf(transport) : null,
        feedInnerScroll: (() => {
          const inner = document.querySelector('.recap-feed__inner');
          return inner ? {
            scrollHeight: inner.scrollHeight,
            clientHeight: inner.clientHeight,
            overflowY: getComputedStyle(inner).overflowY,
          } : null;
        })(),
      };
    }

    return {
      url: location.hash,
      viewport: { width: innerWidth, height: innerHeight },
      contrast: {
        checked: ratios.length,
        minRatio: ratios[0]?.ratio ?? null,
        worstPassing: ratios.slice(0, 3),
        failures,
        failureCount: failures.length,
      },
      icons: {
        maxIconSize: iconControls[0]?.max ?? null,
        oversizedIcons,
        largest: iconControls.slice(0, 6),
        largeGraphics: largeGraphics.slice(0, 8),
      },
      chrome,
      layout,
    };
  }, { rectOfSource: rectOf.toString(), intersectsSource: intersects.toString() });
}

async function open(browser, hash, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded' });
  return { page, errors };
}

async function settle(page, selector) {
  await page.waitForSelector(selector, { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(6500);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(LAUNCH);
  const results = {};

  for (const [name, hash, selector, widths] of PAGES) {
    for (const width of widths) {
      const height = width === 1280 ? 800 : 900;
      const key = widths.length > 1 ? `${name}-${width}` : name;
      const { page, errors } = await open(browser, hash, width, height);
      await settle(page, selector);
      const measured = await measure(page);
      measured.errors = errors;
      results[key] = measured;
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(OUT, `${key}.png`) });
      fs.writeFileSync(path.join(OUT, 'visual-check.json'), JSON.stringify(results, null, 2));
      await page.close();
    }
  }

  fs.writeFileSync(path.join(OUT, 'visual-check.json'), JSON.stringify(results, null, 2));
  const summary = Object.fromEntries(Object.entries(results).map(([name, value]) => [name, {
    contrastChecked: value.contrast.checked,
    contrastFailures: value.contrast.failureCount,
    contrastMinRatio: value.contrast.minRatio,
    maxIconSize: value.icons.maxIconSize,
    oversizedIcons: value.icons.oversizedIcons.length,
    brandDecoration: value.chrome.brand?.textDecoration ?? null,
    modeTabHeight: value.chrome.modeTabs?.minHeight ?? null,
    liveHeroBackground: value.chrome.liveHero?.backgroundImage ?? null,
    controlOverlaps: value.layout.controls?.overlaps.length ?? null,
    controlClipped: value.layout.controls?.clipped.length ?? null,
    chaptersVsFoot: value.layout.recap?.chaptersVsFoot ?? null,
    chaptersContentOverflow: value.layout.recap?.chaptersContentOverflow ?? null,
    chaptersContentVsFoot: value.layout.recap?.chaptersContentVsFoot ?? null,
    legendVsTransport: value.layout.recap?.legendVsTransport ?? null,
    errors: value.errors.length,
  }]));
  console.log(JSON.stringify(summary, null, 2));

  const failingContrast = Object.entries(results)
    .filter(([name, value]) => ['recap-1440', 'recap-1280', 'aim', 'live'].includes(name) && value.contrast.failureCount)
    .flatMap(([name, value]) => value.contrast.failures.slice(0, 12).map((item) => ({ page: name, ...item })));
  if (failingContrast.length) console.log('\nContrast failures (first page samples):\n' + JSON.stringify(failingContrast, null, 2));
  const layoutProblems = Object.entries(results).filter(([, value]) =>
    (value.layout.controls?.overlaps.length || value.layout.controls?.clipped.length
      || value.layout.recap?.chaptersVsFoot || value.layout.recap?.chaptersContentOverflow
      || value.layout.recap?.chaptersContentVsFoot || value.layout.recap?.legendVsTransport));
  if (layoutProblems.length) console.log('\nLayout problems:\n' + JSON.stringify(
    Object.fromEntries(layoutProblems.map(([name, value]) => [name, value.layout])), null, 2));
  const iconProblems = Object.entries(results).filter(([, value]) => value.icons.oversizedIcons.length);
  if (iconProblems.length) console.log('\nOversized control icons:\n' + JSON.stringify(
    Object.fromEntries(iconProblems.map(([name, value]) => [name, value.icons.oversizedIcons])), null, 2));

  await browser.close();
})();
