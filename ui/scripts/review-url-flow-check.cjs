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

async function ensureFloor(page, label) {
  const state = await headerState(page);
  if (state.floor !== label) await clickFloor(page, label);
  await page.waitForFunction((name) => {
    const selected = document.querySelector('.review-floor__choices .review-segment[aria-pressed="true"]');
    return (selected?.textContent ?? '').trim() === name;
  }, label, { timeout: 20000 });
}

function expectedFloor(state) {
  return state.floor === 'Follow' ? null : state.floor;
}

async function assertFloorSync(page, label, expected = null) {
  const state = await headerState(page);
  const urlFloor = hashParams(state.hash).get('floor');
  check(state.floor === (expected ?? 'Follow'), `${label}: header floor is ${expected ?? 'Follow'}`, state.floor);
  check((urlFloor ?? null) === (expected ?? null), `${label}: URL floor matches the header`, `${state.floor} / ${urlFloor}`);
  return state;
}

async function reveal(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    for (let node = el; node; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true;
    }
    el.scrollIntoView({ block: 'center' });
  }, selector);
}

async function ensureRail(page) {
  const toggle = page.locator('.review-rail__toggle');
  if (await toggle.count()) {
    const expanded = await toggle.first().getAttribute('aria-expanded');
    if (expanded === 'false') await toggle.first().click();
  }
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
    await clickWorkspace(page, 'Team analysis');
    await waitForHash(page,
      () => new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('workspace') === 'team',
      'workspace switch writes the URL');
    state = await headerState(page);
    check(state.workspace === 'Team analysis', 'workspace switch took effect', state.workspace);
    check(state.floor === '2F' && hashParams(state.hash).get('floor') === '2F',
      'workspace switch keeps the floor', state.hash);
    check(!(await page.locator('.review-workspace-tab', { hasText: 'Coaching' }).count()), 'there is no Coaching workspace tab');
    await clickWorkspace(page, 'Replay');
    await waitForHash(page,
      () => !new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).has('workspace'),
      'returning to Replay drops the workspace parameter');
    await ensureRail(page);

    // 4. Switch the Coaching panel tab in Replay's rail. This used the same stale replaceState path.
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
    check(afterParams.get('workspace') === beforeParams.get('workspace'), 'reload keeps the workspace', String(afterParams.get('workspace')));
    check(state.workspace === 'Replay', 'reloaded workspace tab is selected', state.workspace);
    check(state.round === beforeReload.round, 'reloaded round tab is selected', state.round);
    check(state.player === beforeReload.player, 'reloaded player is selected', state.player);

    // Every action below starts from an explicit floor and must leave the header
    // and the URL agreeing. Before the fix, several wrote one without the other.
    async function action(label, fn) {
      try {
        await fn();
      } catch (error) {
        check(false, label, String(error && error.message ? error.message : error));
      }
    }

    // 8. Round tab. A round change resets the floor to Follow.
    await action('round tab keeps the URL in step', async () => {
      await ensureFloor(page, '2F');
      const current = (await headerState(page)).round;
      const next = await page.evaluate((round) => [...document.querySelectorAll('.review-round-tab .review-round-tab__num')]
        .map((el) => (el.textContent ?? '').replace('R', '').trim())
        .find((text) => text && `R${text}` !== round) ?? null, current);
      check(Boolean(next), 'round tab: another round is available', next ?? 'none');
      if (!next) return;
      await page.locator('.review-round-tab', { hasText: `R${next}` }).first().click();
      await page.waitForFunction((round) => {
        const selected = document.querySelector('.review-round-tab[aria-pressed="true"] .review-round-tab__num');
        return (selected?.textContent ?? '').trim() === `R${round}`
          && !document.querySelector('.review-round-tab[aria-busy="true"]');
      }, next, { timeout: 120000 });
      await assertFloorSync(page, 'round tab', null);
      check((await headerState(page)).round === `R${next}`, 'round tab took effect', (await headerState(page)).round);
    });

    // 9. Decode all. It rewrites the route and resets the floor to Follow.
    await action('Decode all keeps the URL in step', async () => {
      await clickWorkspace(page, 'Team');
      await ensureRail(page);
      await ensureFloor(page, '2F');
      let button = page.locator('.review-rail button', { hasText: 'Decode all' }).first();
      if (!(await button.count())) {
        // The match scope decodes every file up front. Open the same round as a
        // pinned single-file scope so the partial-decode control exists.
        const pinnedState = await headerState(page);
        const params = hashParams(pinnedState.hash);
        const file = params.get('revisionFile') ?? params.get('file');
        const round = params.get('round');
        const player = params.get('player');
        if (file && round && player) {
          await page.goto(`${BASE}/#review?match=${MATCH}&round=${round}&player=${player}&file=${file}&workspace=team`,
            { waitUntil: 'domcontentloaded' });
          await waitForReview(page);
          await ensureRail(page);
          await ensureFloor(page, '2F');
          button = page.locator('.review-rail button', { hasText: 'Decode all' }).first();
        }
      }
      check(await button.count() > 0, 'Decode all: the partial-decode control is available');
      if (!(await button.count())) return;
      await button.click();
      // Wait for the match-scope route Decode all writes, not for the button to
      // vanish: the rail re-renders while the decode is still queued.
      await page.waitForFunction(() => {
        const q = location.hash.includes('?') ? location.hash.slice(location.hash.indexOf('?') + 1) : '';
        const params = new URLSearchParams(q);
        return !params.has('floor') && !params.has('file') && params.getAll('files').length > 1;
      }, null, { timeout: 180000 });
      await assertFloorSync(page, 'Decode all', null);
    });

    // 10. Review as switch. A player change resets the floor to Follow.
    await action('Review as switch keeps the URL in step', async () => {
      await ensureFloor(page, '2F');
      const current = (await headerState(page)).player;
      await page.click('.player-switch__current');
      await page.waitForSelector('.player-switch__panel .player-switch__option', { timeout: 15000 });
      const index = await page.evaluate((name) => [...document.querySelectorAll('.player-switch__option')]
        .findIndex((el) => (el.querySelector('.player-switch__option-text > span')?.textContent ?? '').trim() !== name),
      current);
      check(index >= 0, 'Review as switch: another player is available');
      if (index < 0) return;
      const name = await page.evaluate((i) =>
        (document.querySelectorAll('.player-switch__option')[i]
          ?.querySelector('.player-switch__option-text > span')?.textContent ?? '').trim(), index);
      await page.locator('.player-switch__option').nth(index).click();
      await page.waitForFunction((value) => {
        const selected = document.querySelector('.player-switch__current strong');
        return (selected?.textContent ?? '').trim() === value;
      }, name, { timeout: 60000 });
      await assertFloorSync(page, 'Review as switch', null);
    });

    // 11. Map roster player click (Coaching panel heatmap lineup) follows that player.
    await action('map roster player click keeps the URL in step', async () => {
      await clickWorkspace(page, 'Replay');
      await ensureRail(page);
      await ensureFloor(page, '2F');
      await page.click('#coach-tab-heatmap');
      await page.waitForSelector('.coach-lineup__item', { timeout: 30000 });
      const item = page.locator('.coach-lineup__item:not(.is-active)').first();
      check(await item.count() > 0, 'map roster: another player is available');
      if (!(await item.count())) return;
      const name = (await item.textContent() ?? '').trim();
      await item.click();
      await page.waitForFunction((value) => [...document.querySelectorAll('.coach-lineup__item')]
        .some((el) => (el.textContent ?? '').trim() === value && el.getAttribute('aria-pressed') === 'true'),
      name, { timeout: 20000 });
      await assertFloorSync(page, 'map roster player click', null);
    });

    // 12. Show on map (Replay event detail) follows the event floor.
    let eventFloor = null;
    let eventT = null;
    await action('Show on map keeps the URL in step', async () => {
      await clickWorkspace(page, 'Replay');
      await ensureRail(page);
      await ensureFloor(page, '2F');
      const show = page.locator('.event-detail button', { hasText: 'on map' }).first();
      check(await show.count() > 0, 'Show on map: the selected event has a map location');
      if (!(await show.count())) return;
      await reveal(page, '.event-detail button');
      const text = (await show.textContent() ?? '').trim();
      const match = /on map\s*·\s*(\S+)/.exec(text);
      eventFloor = match ? match[1] : null;
      await show.click();
      await page.waitForFunction(() => {
        const q = location.hash.includes('?') ? location.hash.slice(location.hash.indexOf('?') + 1) : '';
        return !new URLSearchParams(q).has('floor');
      }, null, { timeout: 20000 });
      const state = await assertFloorSync(page, 'Show on map', null);
      eventT = hashParams(state.hash).get('t');
      check(Boolean(eventT), 'Show on map: the route names the event time', state.hash);
    });

    // 13. A coaching jump writes the finding's floor in the same navigation.
    await action('coaching jump keeps the URL in step', async () => {
      await clickWorkspace(page, 'Replay');
      await ensureRail(page);
      await ensureFloor(page, '2F');
      const findingsTab = page.locator('#coach-tab-findings');
      if (await findingsTab.count()) await findingsTab.click();
      const jump = page.locator('.coach-detail__actions button', { hasText: 'Show on map' }).first();
      check(await jump.count() > 0, 'coaching jump: a finding detail is available');
      if (!(await jump.count())) return;
      await reveal(page, '.coach-detail__actions button');
      const before = (await headerState(page)).elapsed;
      await jump.click();
      await page.waitForFunction((previous) => {
        const value = document.querySelector('input[aria-label="Scrub replay time"]')?.getAttribute('aria-valuetext');
        return value !== previous;
      }, before, { timeout: 30000 }).catch(() => {});
      const state = await headerState(page);
      const urlFloor = hashParams(state.hash).get('floor');
      check(state.floor === (urlFloor ?? 'Follow') || (state.floor === 'Follow' && urlFloor === null),
        'coaching jump: header floor matches the URL', `${state.floor} / ${urlFloor}`);
      check(state.elapsed !== before, 'coaching jump moved the shared cursor', `${before} -> ${state.elapsed}`);
    });

    // 14. Back to event seeks and restores the floor in one update.
    await action('Back to event keeps the URL in step', async () => {
      if (!eventFloor) {
        check(false, 'Back to event: an event floor was captured from Show on map');
        return;
      }
      await clickWorkspace(page, 'Replay');
      await ensureRail(page);
      // Re-anchor the located event: the coaching jump cleared it.
      const show = page.locator('.event-detail button', { hasText: 'on map' }).first();
      if (await show.count()) {
        await reveal(page, '.event-detail button');
        await show.click();
        await page.waitForTimeout(500);
      }
      const other = eventFloor === '1F' ? '2F' : '1F';
      await clickFloor(page, other);
      const link = page.locator('.native-floor-bar__event-link').first();
      await page.waitForSelector('.native-floor-bar__event-link', { timeout: 30000 });
      check(await link.count() > 0, 'Back to event: the event link appears off the event floor');
      await link.click();
      await page.waitForFunction((floor) => {
        const selected = document.querySelector('.review-floor__choices .review-segment[aria-pressed="true"]');
        return (selected?.textContent ?? '').trim() === floor;
      }, eventFloor, { timeout: 20000 });
      const state = await assertFloorSync(page, 'Back to event', eventFloor);
      if (eventT) check(hashParams(state.hash).get('t') === eventT, 'Back to event kept the event time',
        `${eventT} -> ${hashParams(state.hash).get('t')}`);
    });

    // 15. Browser Back/Forward restore the floor and the rest of the state.
    await action('browser Back/Forward restores floor and state', async () => {
      const before = await headerState(page);
      await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await waitForReview(page).catch(() => {});
      let state = await headerState(page);
      const backParams = hashParams(state.hash);
      check((state.floor === 'Follow' ? null : state.floor) === (backParams.get('floor') ?? null),
        'Back: header floor matches the URL', `${state.floor} / ${backParams.get('floor')}`);
      check(state.round === (backParams.get('round') ? `R${backParams.get('round')}` : state.round),
        'Back: round tab matches the URL', `${state.round} / ${backParams.get('round')}`);
      await page.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await waitForReview(page).catch(() => {});
      state = await headerState(page);
      const forwardParams = hashParams(state.hash);
      check((state.floor === 'Follow' ? null : state.floor) === (forwardParams.get('floor') ?? null),
        'Forward: header floor matches the URL', `${state.floor} / ${forwardParams.get('floor')}`);
      check(state.round === (forwardParams.get('round') ? `R${forwardParams.get('round')}` : state.round),
        'Forward: round tab matches the URL', `${state.round} / ${forwardParams.get('round')}`);
      check(state.player === before.player, 'Forward: player is restored', `${before.player} -> ${state.player}`);
    });

    // 16. The header plant chip seeks a Team Recap that is already mounted.
    await action('plant chip seeks the mounted Team Recap', async () => {
      await clickWorkspace(page, 'Team Recap');
      await page.waitForSelector('#recap-time', { timeout: 90000 });
      const chip = page.locator('.review-header__plant').first();
      check(await chip.count() > 0, 'plant chip: the round has a plant');
      if (!(await chip.count())) return;
      const chipText = (await chip.textContent() ?? '').replace(/\s+/g, ' ').trim();
      const mmss = /(\d+):(\d{2})/.exec(chipText);
      check(Boolean(mmss), 'plant chip: shows its elapsed placement', chipText);
      if (!mmss) return;
      const labelSeconds = Number(mmss[1]) * 60 + Number(mmss[2]);
      // Move the mounted recap away from the plant first.
      await page.evaluate(() => {
        const input = document.querySelector('#recap-time');
        if (!input) return;
        const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setValue.call(input, '30');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForTimeout(400);
      const before = await page.evaluate(() =>
        document.querySelector('#recap-time')?.getAttribute('aria-valuetext') ?? '');
      await chip.click();
      await page.waitForFunction((want) => {
        const value = document.querySelector('#recap-time')
          ?.getAttribute('aria-valuetext') ?? '';
        const match = /(\d+):(\d{2})/.exec(value);
        if (!match) return false;
        const shown = Number(match[1]) * 60 + Number(match[2]);
        // The chip floors its label; the recap rounds its own seconds.
        return shown === want || shown === want + 1;
      }, labelSeconds, { timeout: 30000 });
      const after = await page.evaluate(() =>
        document.querySelector('#recap-time')?.getAttribute('aria-valuetext') ?? '');
      check(after !== before, 'plant chip moved the mounted recap cursor', `${before} -> ${after}`);
    });

    // 17. Legacy Coaching links open Replay with the requested panel tab; coach=heatmap turns the layer on.
    await action('legacy coaching links open Replay', async () => {
      const current = hashParams((await headerState(page)).hash);
      for (const [tab, label] of [['heatmap', 'Heatmap'], ['rounds', 'Rounds']]) {
        const legacy = new URLSearchParams({ match: current.get('match'), round: current.get('round') ?? '1', workspace: 'coaching', coach: tab });
        if (current.get('player')) legacy.set('player', current.get('player'));
        await page.evaluate((hash) => { window.location.hash = hash; }, `#review?${legacy}`);
        await waitForReview(page).catch(() => {});
        await page.waitForSelector('.coach-tabs', { timeout: 60000 });
        const state = await headerState(page);
        check(state.workspace === 'Replay', `workspace=coaching&coach=${tab} opens Replay`, state.workspace);
        check(state.coachTab === label, `coach=${tab} opens the ${label} panel tab`, state.coachTab);
        check(hashParams(state.hash).get('coach') === tab, `coach=${tab} is kept in the Replay link`, state.hash);
        if (tab === 'heatmap') {
          await page.waitForSelector('.native-heat-legend', { timeout: 30000 }).catch(() => {});
          const layer = await page.evaluate(() => Boolean(document.querySelector('#replay-native-map .native-heat-legend')));
          check(layer, 'coach=heatmap turns the heatmap layer on over the Replay map');
        }
      }
    });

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
