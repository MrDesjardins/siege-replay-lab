/*
 * Match Review URL flow check.
 *
 * Not part of `npm test`: it needs a running local service and the saved
 * Coastline R6 match. It drives the real header: pick a floor (the bug
 * replaceState'd the URL without updating React's hash state), scrub, switch
 * workspace, switch the coaching tab, decode another round, switch Review as,
 * then reload the resulting URL and confirm the header still agrees with it.
 *
 * Usage:
 *   node ui/scripts/review-url-flow-check.cjs --base http://127.0.0.1:8827
 */
const { chromium } = require('C:/code/siege-replay-lab/ui/node_modules/playwright-core');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const BASE = (arg('base', 'http://127.0.0.1:8827') || '').replace(/\/$/, '');
const MATCH = arg('match', '9dd756bb7b9bef72');
const PLAYER = arg('player', 'aliciadakilla');
const LAUNCH = {
  channel: 'msedge',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
};

const failures = [];
function check(condition, label, detail = '') {
  const text = detail ? `${label} (${detail})` : label;
  console.log(`${condition ? 'ok  ' : 'FAIL'} ${text}`);
  if (!condition) failures.push(text);
}

function hashParams(hash) {
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return new URLSearchParams(query);
}

async function headerState(page) {
  return page.evaluate(() => {
    const textOf = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim() || null;
    return {
      hash: window.location.hash,
      floor: textOf(document.querySelector('.review-floor__choices .review-segment[aria-pressed="true"]')),
      workspace: textOf(document.querySelector('.review-workspace-tab[aria-pressed="true"]')),
      round: textOf(document.querySelector('.review-round-tab[aria-pressed="true"] .review-round-tab__num')),
      player: textOf(document.querySelector('.player-switch__current strong')),
      coachTab: textOf(document.querySelector('.coach-tabs [aria-selected="true"]')),
      elapsed: document.querySelector('input[aria-label="Scrub replay time"]')?.getAttribute('aria-valuetext') ?? null,
    };
  });
}

async function waitForReview(page, limit = 120000) {
  await page.waitForSelector('.review-header', { timeout: 60000 });
  await page.waitForFunction(() => {
    const segments = [...document.querySelectorAll('.review-floor__choices .review-segment')]
      .map((el) => (el.textContent ?? '').trim());
    return segments.length >= 3
      && document.querySelectorAll('.review-round-tab').length > 0
      && !document.querySelector('.review-round-tab[aria-busy="true"]');
  }, null, { timeout: limit });
  // Let the native payload's effects (the one that used to clear the floor)
  // and the round's default cursor settle.
  await page.waitForTimeout(1200);
}

async function waitForHash(page, predicate, label, limit = 90000, argValue = undefined) {
  try {
    await page.waitForFunction(predicate, argValue, { timeout: limit });
    return true;
  } catch {
    const current = await headerState(page).catch(() => null);
    check(false, label, JSON.stringify(current));
    return false;
  }
}

async function clickFloor(page, label) {
  await page.locator('.review-floor__choices .review-segment', { hasText: label }).first().click();
}

async function clickWorkspace(page, label) {
  await page.locator('.review-workspace-tab', { hasText: label }).first().click();
}

(async () => {
  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
  });

  let state;
  try {
    await page.goto(`${BASE}/#review?match=${MATCH}&round=6&player=${PLAYER}&workspace=replay`, { waitUntil: 'domcontentloaded' });
    await waitForReview(page);
    state = await headerState(page);
    check(state.floor === 'Follow', 'initial floor follows the player', state.floor);
    check(hashParams(state.hash).get('floor') === null, 'initial URL has no floor', state.hash);

    // 1. Pick a floor. Before the fix this replaceState'd the URL but left the
    // React hash and the opened-link marker stale.
    await clickFloor(page, '2F');
    await waitForHash(page,
      () => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('floor') === '2F',
      'floor pick writes the URL');
    state = await headerState(page);
    check(state.floor === '2F', 'header floor matches floor=2F', state.floor);

    // 2. Scrub. Before the fix recordMoment refused the write because the hash state was stale.
    const before = await headerState(page);
    await page.evaluate(() => {
      const input = document.querySelector('input[aria-label="Scrub replay time"]');
      if (!input) return;
      const target = Math.min(Number(input.max) - 5, 60);
      // React tracks its own copy of the value; the prototype setter bypasses
      // that tracker so the input event reaches onChange.
      const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setValue.call(input, String(target));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction((previous) =>
      document.querySelector('input[aria-label="Scrub replay time"]')?.getAttribute('aria-valuetext') !== previous,
    before.elapsed, { timeout: 15000 }).catch(() => {});
    state = await headerState(page);
    check(state.elapsed !== before.elapsed, 'scrub moved the round cursor', `${before.elapsed} -> ${state.elapsed}`);
    check(state.floor === '2F' && hashParams(state.hash).get('floor') === '2F',
      'scrub keeps the floor in the header and URL', state.hash);

    // 3. Switch workspace. Before the fix navigateReview returned early.
    await clickWorkspace(page, 'Coaching');
    await waitForHash(page,
      () => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('workspace') === 'coaching',
      'workspace switch writes the URL');
    state = await headerState(page);
    check(state.workspace === 'Coaching', 'workspace switch took effect', state.workspace);
    check(state.floor === '2F' && hashParams(state.hash).get('floor') === '2F',
      'workspace switch keeps the floor', state.hash);

    // 4. Switch the coaching tab. This used the same stale replaceState path.
    await page.click('#coach-tab-spacing');
    await waitForHash(page,
      () => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('coach') === 'spacing',
      'coach tab writes the URL');
    state = await headerState(page);
    check(state.coachTab === 'Spacing', 'coach tab took effect', state.coachTab);
    check(hashParams(state.hash).get('floor') === '2F', 'coach tab keeps the floor', state.hash);

    // 5. Switch to another round. A round change resets the floor to Follow.
    const roundLabel = state.round;
    const targetRound = await page.evaluate((current) => {
      const numbers = [...document.querySelectorAll('.review-round-tab .review-round-tab__num')]
        .map((el) => (el.textContent ?? '').replace('R', '').trim())
        .filter((text) => text && `R${text}` !== current);
      return numbers[0] ?? null;
    }, roundLabel);
    check(Boolean(targetRound), 'another round tab is available', targetRound ?? 'none');
    if (targetRound) {
      await page.locator('.review-round-tab', { hasText: `R${targetRound}` }).first().click();
      await waitForHash(page,
        (round) => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('round') === round,
        'round switch writes the URL', 120000, targetRound);
      await page.waitForFunction((round) => {
        const selected = document.querySelector('.review-round-tab[aria-pressed="true"] .review-round-tab__num');
        return (selected?.textContent ?? '').trim() === `R${round}`
          && !document.querySelector('.review-round-tab[aria-busy="true"]');
      }, targetRound, { timeout: 120000 });
      state = await headerState(page);
      check(state.round === `R${targetRound}`, 'round switch took effect', state.round);
      check(state.floor === 'Follow', 'round change resets the floor to Follow', state.floor);
      check(hashParams(state.hash).get('floor') === null, 'round change drops floor from the URL', state.hash);
    }

    // 6. Switch Review as.
    const currentPlayer = state.player;
    await page.click('.player-switch__current');
    await page.waitForSelector('.player-switch__panel .player-switch__option', { timeout: 15000 });
    const optionIndex = await page.evaluate((current) => [...document.querySelectorAll('.player-switch__option')]
      .findIndex((el) => (el.querySelector('.player-switch__option-text > span')?.textContent ?? '').trim() !== current),
    currentPlayer);
    check(optionIndex >= 0, 'another player is available');
    let chosenPlayer = currentPlayer;
    if (optionIndex >= 0) {
      chosenPlayer = await page.evaluate((index) =>
        (document.querySelectorAll('.player-switch__option')[index]
          ?.querySelector('.player-switch__option-text > span')?.textContent ?? '').trim(), optionIndex);
      await page.locator('.player-switch__option').nth(optionIndex).click();
      await waitForHash(page,
        () => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).has('player'),
        'Review as writes the URL');
      await page.waitForFunction((name) => {
        const value = document.querySelector('.player-switch__current strong');
        return (value?.textContent ?? '').trim() === name;
      }, chosenPlayer, { timeout: 60000 });
      state = await headerState(page);
      check(state.player === chosenPlayer, 'Review as switch took effect', state.player);
      check(hashParams(state.hash).get('player') === chosenPlayer, 'Review as is in the URL', state.hash);
    }

    // 7. Pick a floor again and reload the resulting URL. The native-round
    // effect used to clear a floor= selection as soon as the payload arrived.
    await clickFloor(page, '2F');
    await waitForHash(page,
      () => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('floor') === '2F',
      'second floor pick writes the URL');
    const beforeReload = await headerState(page);
    const beforeParams = hashParams(beforeReload.hash);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForReview(page);
    state = await headerState(page);
    const afterParams = hashParams(state.hash);
    check(state.floor === '2F', 'reload keeps floor=2F in the header', state.floor);
    check(afterParams.get('floor') === '2F', 'reload keeps floor=2F in the URL', state.hash);
    check(afterParams.get('round') === beforeParams.get('round'), 'reload keeps the round',
      `${beforeParams.get('round')} -> ${afterParams.get('round')}`);
    check(afterParams.get('player') === beforeParams.get('player'), 'reload keeps the player',
      `${beforeParams.get('player')} -> ${afterParams.get('player')}`);
    check(afterParams.get('workspace') === 'coaching', 'reload keeps the workspace', afterParams.get('workspace'));
    check(state.workspace === 'Coaching', 'reloaded workspace tab is selected', state.workspace);
    check(state.round === beforeReload.round, 'reloaded round tab is selected', state.round);
    check(state.player === beforeReload.player, 'reloaded player is selected', state.player);

    check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
  }

  if (failures.length) {
    console.log(`\n${failures.length} failure(s):\n- ${failures.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log('\nAll review URL flow checks passed.');
  }
})();
