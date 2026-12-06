import assert from 'node:assert/strict';
import { once } from 'node:events';

// Run against npm run preview with a separately installed Playwright.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const base = process.argv[2] || 'http://localhost:4173/';
const notice = '#territory-upgrade-notice';
const hand = '#public-hands .hand-card';
let failed = 0;
const space = id => `#board [data-space-id="${id}"]`;
const tokenPosition = (page, actor = 'player') => page.locator(`#board .token[data-participant="${actor}"]`)
  .evaluate(token => Number(token.closest('[data-space-id]').dataset.spaceId));

async function waitText(page, selector, label) {
  await page.waitForFunction(({ selector, label }) => document.querySelector(selector)?.textContent.includes(label), { selector, label });
}

async function start(page, control = '#play-btn') {
  await page.evaluate(() => {
    window.setupWords = [...Array.from({ length: 19 }, (_, index) => 19 - index), 0];
  });
  await page.locator(control).click();
  await page.locator('#setup-token-dialog[open][data-stage="selection"] input[value="skip"]').check();
  await page.locator('#setup-confirm-token').click();
  await page.locator('#pass-spells-btn').waitFor();
}

async function seedState(page, setup, value) {
  // Seed only this scenario's live starting position using Chromium's debugger.
  // Every action after that uses the built app's actual controls and match session.
  const debug = await page.context().newCDPSession(page);
  let timer;
  try {
    await debug.send('Debugger.enable');
    const { result: button } = await debug.send('Runtime.evaluate', { expression: 'document.querySelector("#match-menu-btn")' });
    const { listeners } = await debug.send('DOMDebugger.getEventListeners', { objectId: button.objectId });
    const location = listeners.find(({ type }) => type === 'click');
    assert(location, 'the production Match Menu has a click handler');
    const { scriptId, lineNumber, columnNumber } = location;
    await debug.send('Debugger.setBreakpoint', { location: { scriptId, lineNumber, columnNumber } });
    const paused = Promise.race([once(debug, 'Debugger.paused'), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('The Match Menu handler did not pause')), 5000);
    })]);
    const action = page.locator('#match-menu-btn').click();
    const [{ callFrames }] = await paused;
    try {
      const frame = callFrames[0];
      const module = frame.scopeChain.find(scope => scope.type === 'module');
      assert(module, 'the Match Menu handler can see the current match');
      const { result: bindings } = await debug.send('Runtime.getProperties', { objectId: module.object.objectId, ownProperties: true });
      const names = bindings.filter(({ name, value }) => /^[\w$]+$/.test(name) && value?.className === 'Object').map(({ name }) => name);
      const { result, exceptionDetails } = await debug.send('Debugger.evaluateOnCallFrame', {
        callFrameId: frame.callFrameId,
        expression: `(() => {
          const state = [${names.join(',')}].find(candidate => candidate?.setup?.status === 'finalized' && candidate.participants);
          if (!state) return false;
          const copy = (cardId, id) => ({ cardId, instanceId: 'phase37-' + id });
          (${setup})(state, copy, ${JSON.stringify(value) ?? 'undefined'});
          return true;
        })()`,
      });
      assert(!exceptionDetails && result.value === true, 'the scenario initialized the live finalized state');
    } finally {
      await debug.send('Debugger.resume');
    }
    await action;
    await page.locator('#match-menu-close').click();
    await page.locator(space(0)).click();
  } finally {
    clearTimeout(timer);
    await debug.detach();
  }
}

async function scenario(label, options, run) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', ...options });
  const errors = [];
  try {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const random = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = array => {
        if (!(array instanceof Uint32Array) || array.length !== 1 || !window.setupWords?.length) return random(array);
        array[0] = window.setupWords.shift();
        return array;
      };
      Math.random = () => 0;
    });
    await page.goto(base);
    await start(page);
    await run(page);
    assert.deepEqual(errors, [], 'uncaught browser errors');
    console.log(`PASS ${label}`);
  } catch (error) {
    failed++;
    console.error(`FAIL ${label}`, error);
    if (errors.length) console.error(errors);
  } finally {
    await context.close();
  }
}

async function roll(page) {
  await page.locator('#roll-btn').click();
  await page.locator('#finish-board-actions-btn').waitFor();
  assert.equal(await tokenPosition(page), 1);
}

async function passPlayerTurn(page) {
  await page.locator('#pass-spells-btn').click();
  await roll(page);
  await page.locator('#finish-board-actions-btn').click();
  await page.locator('#pass-spells-btn').click();
  await page.locator('#end-btn').click();
}

async function choice(page, picker, label) {
  const options = await page.locator(`${picker} option`).evaluateAll(nodes => nodes.map(({ value, textContent }) => ({ value, textContent })));
  const option = options.find(entry => entry.textContent.includes(label));
  assert(option, `found ${label} in ${picker}: ${JSON.stringify(options)}`);
  await page.locator(picker).selectOption(option.value);
}

async function cast(page, card, { opener = '#spells-btn', target, effect, preselected } = {}) {
  await page.locator(opener).click();
  if (preselected) {
    const text = await page.locator('#spell-card option:checked').textContent();
    assert(text.includes(preselected), `preselected ${preselected}, got ${text}`);
  } else {
    await choice(page, '#spell-card', card);
  }
  if (target) await choice(page, '#spell-target', target);
  if (effect) await choice(page, '#spell-affinity', effect);
  await page.locator('#spell-confirm').click();
}

try {
  await scenario('center Cast and Summon, exact Inspector spell copy in the second phase, and one commitment', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = ['card_389', 'card_389', 'card_389', 'card_18', 'card_16'].map(copy);
    });
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 0);
    await cast(page, 'Slot 1 · Roll 1', { target: 'Player' });
    await roll(page);
    await page.locator('#turn-summon').click();
    await page.locator('#summon-cost-dialog[open]').waitFor();
    await choice(page, '#summon-card', 'Rat');
    assert.equal(await page.locator(space(1)).evaluate(cell => cell.classList.contains('owned')), false);
    await page.locator('#summon-cost-confirm').evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(selector => document.querySelector(selector)?.classList.contains('owned'), space(1));
    await page.locator('#finish-board-actions-btn').click();
    assert.equal(await page.locator('#roll-btn').isVisible(), false);
    await page.getByRole('button', { name: /Player hand slot 2: Roll 1/ }).press('Enter');
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 1);
    assert.equal(await page.locator('#summon-btn').isVisible(), false);
    await cast(page, 'Roll 1', { opener: '#inspector-cast-spell', target: 'Player', preselected: 'Slot 2 · Roll 1' });
    await page.locator('#end-btn').waitFor();
    assert.equal(await page.locator(`${hand}.hand-spell`).count(), 1);
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 0);
    assert.equal(await tokenPosition(page), 1);
    assert.equal(await page.locator('#finish-board-actions-btn').isVisible(), false);
  });

  await scenario('paid upgrade uses the territory dialog and a committed highlight, followed by a second-phase cast', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 1500;
      state.participants.player.hand = [copy('card_361', 'raise')];
      Object.assign(state.territories[1], { owner: 'player', creature: { instance: copy('card_18', 'rat'), attack: 20, health: 10, maxHealth: 10 } });
      Object.assign(state.territories[2], { owner: 'player', creature: { instance: copy('card_18', 'rat2'), attack: 20, health: 10, maxHealth: 10 } });
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await page.locator('#turn-upgrade').click();
    await page.locator('#territory-dialog[open]').waitFor();
    await choice(page, '#command-target', 'Level 3');
    assert.equal(await page.locator(`${notice}[data-actor="player"]`).isVisible(), false);
    await page.locator('#command-confirm').click();
    await waitText(page, notice, '1 → 3');
    await page.locator(`${space(1)}[data-upgraded-by="player"]`).waitFor();
    await page.locator('#finish-board-actions-btn').click();
    await cast(page, 'Raise Land', { target: 'Space 2' });
    await page.locator('#end-btn').waitFor();
    await waitText(page, notice, '1 → 2');
    await page.locator(`${space(2)}[data-upgraded-by="player"]`).waitFor();
    assert.equal(await tokenPosition(page), 1);
  });

  await scenario('second-phase creature movement, equipment and manual Continue keep the active turn', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 1000;
      state.participants.player.hand = [copy('card_341', 'cart')];
      const place = (id, owner, cardId, attack, health) => Object.assign(state.territories[id], {
        owner, creature: { instance: copy(cardId, id), attack, health, maxHealth: health },
      });
      place(1, 'player', 'card_16', 40, 40);
      place(3, 'rival', 'card_18', 20, 10);
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await page.locator('#finish-board-actions-btn').click();
    await cast(page, 'Cart Ride', { target: 'Space 1', effect: 'Space 3' });
    await page.locator('#combat-dialog[open]').getByRole('button', { name: 'Pass · 0 C' }).click();
    const next = page.locator('#combat-dialog[open]').getByRole('button', { name: 'Continue', exact: true });
    await next.waitFor();
    assert.equal(await page.locator('#end-btn').isEnabled(), false);
    await next.click();
    await page.locator('#end-btn').waitFor();
    assert.equal(await tokenPosition(page), 1);
    assert.equal(await page.locator('#roll-btn').isVisible(), false);
  });

  await scenario('second-phase participant relocation without another roll or summon, then Rematch', { viewport: { width: 393, height: 852 } }, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_363', 'jump'), copy('card_18', 'rat')];
      Object.assign(state.territories[1], { owner: 'player', creature: { instance: copy('card_16', 'guard'), attack: 40, health: 40, maxHealth: 40 } });
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await page.locator('#finish-board-actions-btn').click();
    await page.locator('#spells-btn').click();
    await page.keyboard.press('Escape');
    await page.locator('#pass-spells-btn').waitFor();
    assert.equal(await page.locator('#turn-summon').isVisible(), false);
    await cast(page, 'Vacant Jump', { target: 'Space 2' });
    await page.locator('#end-btn').waitFor();
    assert.equal(await tokenPosition(page), 2);
    assert.equal(await page.locator('#roll-btn').isVisible(), false);
    assert.equal(await page.locator('#turn-summon').isVisible(), false);
    await page.locator('#match-menu-btn').click();
    await page.locator('#concede-btn').click();
    await page.locator('#concede-confirm').click();
    await page.locator('#match-result-dialog[open]').waitFor();
    await start(page, '#result-restart');
    assert.equal(await tokenPosition(page), 0);
    assert.equal(await page.locator(notice).isVisible(), false);
  });

  await scenario('combat queues both actors’ committed upgrades in the actual terrain and Rematch clears them', {
    viewport: { width: 320, height: 568 },
  }, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 1000;
      state.participants.player.hand = [copy('card_341', 'cart'), copy('card_306', 'plow')];
      state.participants.rival.hand = [];
      const place = (id, owner, cardId, attack, health) => Object.assign(state.territories[id], {
        owner, creature: { instance: copy(cardId, id), attack, health, maxHealth: health },
      });
      place(1, 'player', 'card_16', 10, 80);
      place(3, 'rival', 'card_168', 0, 90);
      state.territories[3].element = 'Water';
    });
    await page.evaluate(selector => {
      const region = document.querySelector(selector);
      window.upgradeAnnouncements = [];
      new MutationObserver(() => {
        if (region.childElementCount) window.upgradeAnnouncements.push([region.dataset.actor, region.textContent]);
      }).observe(region, { childList: true });
    }, notice);
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await page.locator('#finish-board-actions-btn').click();
    await cast(page, 'Cart Ride', { target: 'Space 1', effect: 'Space 3' });
    const combat = page.locator('#combat-dialog[open]');
    await combat.getByRole('button', { name: 'Equip Harvest Plow' }).click();
    const next = combat.getByRole('button', { name: 'Continue', exact: true });
    await next.waitFor();
    assert.equal(await page.locator(notice).textContent(), '');
    await next.click();
    await waitText(page, `${notice}[data-actor="rival"]`, 'Water Territory 3 · Level 1 → 2');
    const tile = page.locator(`${space(3)}[data-upgraded-by="rival"]`);
    assert.equal(await tile.evaluate(cell => cell.getAnimations().length), 0);
    assert.match(await tile.evaluate(cell => getComputedStyle(cell, '::after').boxShadow), /255, 142, 142/);
    assert(await page.locator(notice).evaluate(region =>
      region.getBoundingClientRect().right <= document.querySelector('#match-menu-btn').getBoundingClientRect().left));
    await page.locator(space(0)).click();
    await waitText(page, `${notice}[data-actor="player"]`, 'Water Territory 3 · Level 2 → 3');
    const playerTile = page.locator(`${space(3)}[data-upgraded-by="player"]`);
    assert.match(await playerTile.evaluate(cell => getComputedStyle(cell, '::after').boxShadow), /95, 211, 243/);
    assert.deepEqual(await page.evaluate(() => window.upgradeAnnouncements), [
      ['rival', 'Rival — Territory upgradedWater Territory 3 · Level 1 → 2'],
      ['player', 'Player — Territory upgradedWater Territory 3 · Level 2 → 3'],
    ]);
    await page.locator('#match-menu-btn').click();
    await page.locator('#concede-btn').click();
    await page.locator('#concede-confirm').click();
    await page.locator('#match-result-dialog[open]').waitFor();
    await start(page, '#result-restart');
    assert.equal(await page.locator(notice).textContent(), '');
    assert.equal(await page.locator('#board [data-upgraded-by]').count(), 0);
    assert.equal(await page.evaluate(() => window.upgradeAnnouncements.length), 2);
  });

  await scenario('activated ability selection uses the existing territory confirmation', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 800;
      Object.assign(state.territories[1], { owner: 'player',
        creature: { instance: copy('card_243', 'forge'), attack: 40, health: 50, maxHealth: 50 } });
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await page.locator('#turn-ability').click();
    await page.locator('#territory-dialog[open]').waitFor();
    assert.equal(await page.locator('#command-kind').inputValue(), 'activate');
    await page.locator('#command-confirm').click();
    await waitText(page, notice, '1 → 3');
    await page.locator('#finish-board-actions-btn').click();
    await page.locator('#pass-spells-btn').click();
    await page.locator('#end-btn').waitFor();
  });

  await scenario('mandatory seventh-slot discard uses keyboard card selection and explicit confirmation', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = ['card_479', 'card_16', 'card_18', 'card_18', 'card_18', 'card_18'].map(copy);
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await page.locator('#finish-board-actions-btn').click();
    await cast(page, 'Draw Two');
    const cards = page.locator(hand);
    await cards.nth(6).waitFor();
    assert.equal(await page.locator('#public-hands .hand-select').count(), 0);
    assert.equal(await page.locator('#end-btn').isEnabled(), false);
    await cards.nth(6).press('Space');
    assert.equal(await cards.nth(6).getAttribute('aria-pressed'), 'true');
    assert.equal(await cards.count(), 7);
    await cards.nth(5).press('Space');
    assert.equal(await cards.nth(5).getAttribute('aria-pressed'), 'true');
    assert.equal(await cards.nth(6).getAttribute('aria-pressed'), 'false');
    await page.locator('#confirm-discard').click();
    await page.locator('#end-btn').waitFor();
    assert.equal(await cards.count(), 6);
  });

  await scenario('enemy landing keeps its modal and shares center and Inspector invasion entry', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_18', 'rat'), copy('card_16', 'mercenary')];
      Object.assign(state.territories[1], { owner: 'rival', creature: {
        instance: copy('card_16', 'guard'), attack: 40, health: 40, maxHealth: 40,
      } });
    });
    await page.locator('#pass-spells-btn').click();
    await page.locator('#roll-btn').click();
    const combat = page.locator('#combat-dialog[open]');
    const backToBoard = combat.getByRole('button', { name: 'Back to Board' });
    await combat.getByRole('heading', { name: 'Enemy territory' }).waitFor();
    await backToBoard.click();
    assert.equal(await page.locator('#finish-board-actions-btn').isVisible(), false);
    assert.equal(await page.locator('#inspector-invade').isVisible(), false);
    await page.locator('#turn-invade').click();
    await combat.getByRole('heading', { name: 'Enemy territory' }).waitFor();
    await backToBoard.click();
    await page.getByRole('button', { name: /Player hand slot 2: Mercenary/ }).click();
    await page.locator('#inspector-invade').click();
    await combat.getByRole('button', { name: 'Confirm invasion · 40 C' }).waitFor();
    await combat.getByRole('button', { name: 'Cancel', exact: true }).click();
    await backToBoard.click();
    assert.equal(await page.locator(hand).count(), 2);
    await page.locator('#turn-toll').click();
    assert.equal(await tokenPosition(page), 1);
    await page.locator('#finish-board-actions-btn').click();
    await waitText(page, '#turn-info', 'Second spell phase');
    await page.locator('#pass-spells-btn').click();
    await page.locator('#end-btn').waitFor();
  });

  await scenario('Rival casts independently before and after its summon', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 400;
      state.participants.rival.crystals = 400;
      state.participants.rival.hand = ['card_417', 'card_369', 'card_18'].map(copy);
      state.participants.rival.drawPile = [copy('card_308', 'draw')];
    });
    await passPlayerTurn(page);
    await page.locator('#pass-spells-btn').waitFor();
    await page.locator('#match-menu-btn').click();
    const log = await page.locator('#log').textContent();
    const curse = log.indexOf('Rival cast Crystal Curse');
    const harvest = log.indexOf('Rival cast Land Harvest');
    assert(curse >= 0 && harvest > curse, log);
    assert(log.slice(curse, harvest).includes('Rival summoned Rat'), log);
  });

  await scenario('Rival paid upgrade highlights the committed territory', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.rival.crystals = 1800;
      state.participants.rival.position = 1;
      state.participants.rival.hand = [copy('card_308', 'hold')];
      state.participants.rival.drawPile = [copy('card_308', 'draw')];
      Object.assign(state.territories[2], { owner: 'rival', creature: { instance: copy('card_16', 'guard'), attack: 40, health: 40, maxHealth: 40 } });
    });
    await passPlayerTurn(page);
    await page.locator(`${notice}[data-actor="rival"]`).waitFor();
    await page.locator(`${space(2)}[data-upgraded-by="rival"]`).waitFor();
    await waitText(page, notice, '1 → 5');
  });
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
