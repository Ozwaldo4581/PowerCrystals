import assert from 'node:assert/strict';
import { once } from 'node:events';
import { makeStatus } from '../shared-status.js';

// Run against npm run preview with a separately installed Playwright.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const base = process.argv[2] || 'http://localhost:4173/';
const notice = '#territory-upgrade-notice';
const hand = '#public-hands .hand-card';
const pass = '#pass-spells-btn';
const end = '#end-btn';
const summon = '#turn-summon';
const spell = '#spells-btn';
const territory = '#turn-controls #turn-commands';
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
  await page.getByRole('button', { name: 'Roll', exact: true }).click();
  await page.locator(`:is(${pass}, ${end}):not([hidden]):not(:disabled)`).waitFor();
  assert.equal(await tokenPosition(page), 1);
}

async function passPlayerTurn(page) {
  await page.getByRole('button', { name: 'Pass', exact: true }).click();
  await roll(page);
  if (await page.locator(pass).isVisible()) await page.locator(pass).click();
  await page.locator(end).click();
}

async function postActions(page, { canSummon, canCast, canPass }) {
  await page.locator('.summon-dialog[open]').waitFor({ state: 'hidden' });
  await page.locator(`${canPass ? pass : end}:not([hidden]):not(:disabled)`).waitFor();
  assert.equal(await page.locator('#finish-board-actions-btn').count(), 0);
  assert.equal(await page.locator('#roll-btn').isVisible(), false);
  assert.equal(await page.locator(pass).isVisible(), canPass);
  assert.equal(await page.locator(end).isVisible(), !canPass);
  for (const [selector, name, enabled] of [[summon, 'Summon', canSummon], [spell, 'Cast Spell', canCast]]) {
    const action = page.locator(selector);
    assert.equal(await action.isVisible(), true, `${name} remains visible`);
    assert.equal(await action.textContent(), name);
    assert.equal(await action.isEnabled(), enabled, `${name} availability`);
    if (!enabled) assert.equal(await action.evaluate(button => getComputedStyle(button).backgroundColor), 'rgb(58, 66, 80)');
  }
}

async function checkHud(page) {
  assert(await page.locator('#status').evaluate(status => {
    const panels = [...status.querySelectorAll('.participant-panel')];
    return panels[0].offsetHeight === panels[1].offsetHeight && panels.every(panel => {
      if (panel.scrollHeight > panel.clientHeight || panel.scrollWidth > panel.clientWidth) return false;
      const frame = panel.getBoundingClientRect();
      return [...panel.querySelectorAll('.wallet-row b, .power-row b')].every(value => {
        const text = value.getBoundingClientRect();
        return value.textContent && text.width > 0 && text.left >= frame.left && text.right <= frame.right &&
          text.top >= frame.top && text.bottom <= frame.bottom;
      });
    });
  }), 'fixed-height participant panels contain Wallet and Total Power');
}

function activeStatuses(actor, pairs, timing = {}) {
  const state = { round: 1, phase: 'Spell', activeParticipant: actor, turnOrder: ['player', 'rival'], ...timing };
  return pairs.map(([id, card]) => makeStatus(id, card, actor, actor, state));
}

async function readParticipantStatuses(page, name, count, checkScroll = false) {
  const details = page.getByRole('button', { name: `${name} details${count ? `, ${count} active ${count === 1 ? 'status' : 'statuses'}` : ''}`, exact: true });
  if (count) assert.equal(await details.locator('.participant-status-count').textContent(), String(count));
  await details.press('Enter');
  const dialog = page.getByRole('dialog', { name: `${name} Details`, exact: true });
  await dialog.waitFor();
  const scroll = dialog.getByRole('region', { name: 'Participant statistics and statuses' });
  const entries = await scroll.locator('.participant-status-list li').evaluateAll(rows => rows.map(row => ({
    name: row.querySelector('strong').textContent,
    polarity: row.querySelector('.status-polarity').textContent,
    text: [...row.querySelectorAll('p')].map(p => p.textContent).join('\n'),
  })));
  assert.equal(entries.length, count);
  if (!count) assert.equal(await scroll.locator('.participant-statuses p').textContent(), 'None');
  if (checkScroll) {
    await scroll.press('End');
    await page.waitForFunction(() => {
      const { scrollTop, scrollHeight, clientHeight } = document.getElementById('participant-info');
      return scrollTop > 0 && scrollHeight - clientHeight - scrollTop < 2;
    });
    assert(await scroll.locator('.participant-status-list li').last().evaluate(entry =>
      entry.getBoundingClientRect().bottom <= entry.closest('#participant-info').getBoundingClientRect().bottom));
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  return entries;
}

async function eventLog(page) {
  await page.locator('#match-menu-btn').click();
  const log = await page.locator('#log').textContent();
  await page.locator('#match-menu-close').click();
  return log;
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
  await scenario('first cast, Roll, center Summon and the exact Inspector spell copy', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = ['card_389', 'card_389', 'card_389', 'card_18', 'card_16'].map(copy);
    });
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 0);
    await cast(page, 'Slot 1 · Roll 1', { target: 'Player' });
    await roll(page);
    await postActions(page, { canSummon: true, canCast: true, canPass: true });
    await page.getByRole('button', { name: 'Summon', exact: true }).click();
    await page.locator('#summon-cost-dialog[open]').waitFor();
    await choice(page, '#summon-card', 'Rat');
    assert.equal(await page.locator(space(1)).evaluate(cell => cell.classList.contains('owned')), false);
    await page.locator('#summon-cost-confirm').evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(selector => document.querySelector(selector)?.classList.contains('owned'), space(1));
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    await page.getByRole('button', { name: /Player hand slot 2: Roll 1/ }).press('Enter');
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 1);
    assert.equal(await page.locator('#summon-btn').isVisible(), false);
    await cast(page, 'Roll 1', { opener: '#inspector-cast-spell', target: 'Player', preselected: 'Slot 2 · Roll 1' });
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
    assert.equal(await page.locator(`${hand}.hand-spell`).count(), 1);
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 0);
    assert.equal(await tokenPosition(page), 1);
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
    await page.locator(territory).click();
    await page.locator('#territory-dialog[open]').waitFor();
    assert.equal(await page.locator('#command-kind').inputValue(), 'improve');
    await choice(page, '#command-target', 'Level 3');
    assert.equal(await page.locator(`${notice}[data-actor="player"]`).isVisible(), false);
    await page.locator('#command-confirm').click();
    await waitText(page, notice, '1 → 3');
    await page.locator(`${space(1)}[data-upgraded-by="player"]`).waitFor();
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    assert.equal(await page.locator(territory).isVisible(), true);
    assert.equal(await page.locator(territory).isEnabled(), false);
    await cast(page, 'Raise Land', { target: 'Space 2' });
    await page.locator('#end-btn').waitFor();
    await waitText(page, notice, '1 → 2');
    await page.locator(`${space(2)}[data-upgraded-by="player"]`).waitFor();
    assert.equal(await tokenPosition(page), 1);
  });

  await scenario('post-movement creature combat and manual Continue preserve the unused summon', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 1000;
      state.participants.player.hand = [copy('card_341', 'cart'), copy('card_18', 'rat')];
      const place = (id, owner, cardId, attack, health) => Object.assign(state.territories[id], {
        owner, creature: { instance: copy(cardId, id), attack, health, maxHealth: health },
      });
      place(2, 'player', 'card_16', 40, 40);
      place(4, 'rival', 'card_18', 20, 10);
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await cast(page, 'Cart Ride', { target: 'Space 2', effect: 'Space 4' });
    await page.locator('#combat-dialog[open]').getByRole('button', { name: 'Pass · 0 C' }).click();
    const next = page.locator('#combat-dialog[open]').getByRole('button', { name: 'Continue', exact: true });
    await next.waitFor();
    assert.equal(await page.locator(pass).isEnabled(), false);
    assert.equal(await page.locator(end).isEnabled(), false);
    await next.click();
    await postActions(page, { canSummon: true, canCast: false, canPass: true });
    assert.equal(await tokenPosition(page), 1);
    assert.equal(await page.locator('#roll-btn').isVisible(), false);
  });

  await scenario('portrait relocation opens a legal Inspector summon and preserves the roll', { viewport: { width: 393, height: 852 } }, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_363', 'jump'), copy('card_18', 'rat')];
      Object.assign(state.territories[1], { owner: 'player', creature: { instance: copy('card_16', 'guard'), attack: 40, health: 40, maxHealth: 40 } });
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    await page.locator(spell).click();
    await page.keyboard.press('Escape');
    await page.locator('#pass-spells-btn').waitFor();
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    await cast(page, 'Vacant Jump', { target: 'Space 2' });
    await postActions(page, { canSummon: true, canCast: false, canPass: true });
    assert.equal(await tokenPosition(page), 2);
    await page.getByRole('button', { name: /Player hand slot 1: Rat/ }).click();
    assert.equal(await page.locator(`${hand}[aria-pressed="true"]`).count(), 1);
    assert.equal(await page.locator('#inspector-cast-spell').isVisible(), false);
    await page.locator('#summon-btn').click();
    await page.locator('#summon-cost-dialog[open]').waitFor();
    await page.locator('#summon-cost-confirm').click();
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
    await checkHud(page);
    await page.locator('#match-menu-btn').click();
    await page.locator('#concede-btn').click();
    await page.locator('#concede-confirm').click();
    await page.locator('#match-result-dialog[open]').waitFor();
    await start(page, '#result-restart');
    assert.equal(await tokenPosition(page), 0);
    assert.equal(await page.locator(notice).isVisible(), false);
  });

  await scenario('landscape Summon then relocation preserves the used action and fixed HUD', { viewport: { width: 852, height: 393 } }, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_363', 'jump'), copy('card_18', 'rat1'), copy('card_18', 'rat2')];
    });
    await page.getByRole('button', { name: 'Pass', exact: true }).click();
    await roll(page);
    await postActions(page, { canSummon: true, canCast: true, canPass: true });
    await page.locator(summon).click();
    await page.locator('#summon-cost-cancel').click();
    await postActions(page, { canSummon: true, canCast: true, canPass: true });
    await page.locator(summon).click();
    await choice(page, '#summon-card', 'Rat');
    await page.locator('#summon-cost-confirm').click();
    await page.locator(`${space(1)}.owned`).waitFor();
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    await cast(page, 'Vacant Jump', { target: 'Space 2' });
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
    assert.equal(await tokenPosition(page), 2);
    await checkHud(page);
  });

  await scenario('Pass forfeits both available actions and waits for explicit End Turn', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_389', 'roll'), copy('card_18', 'rat')];
    });
    await page.getByRole('button', { name: 'Pass', exact: true }).click();
    await roll(page);
    await postActions(page, { canSummon: true, canCast: true, canPass: true });
    await page.getByRole('button', { name: 'Pass', exact: true }).click();
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
    assert.equal(await page.locator(hand).count(), 2);
    await waitText(page, '#turn-info .needs', 'Ready to end your turn');
    assert.equal(await tokenPosition(page, 'rival'), 0);
    await page.getByRole('button', { name: 'End Turn', exact: true }).click();
    await waitText(page, '#turn-info .needs', 'Rival');
  });

  await scenario('casting first preserves the ordinary territory command and its upgrade notification', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_389', 'roll')];
      state.participants.player.crystals = 1500;
      Object.assign(state.territories[1], { owner: 'player', creature: { instance: copy('card_18', 'rat'), attack: 20, health: 10, maxHealth: 10 } });
    });
    await page.locator(pass).click();
    await roll(page);
    await cast(page, 'Roll 1', { target: 'Player' });
    await postActions(page, { canSummon: false, canCast: false, canPass: true });
    await page.locator(territory).click();
    await choice(page, '#command-target', 'Level 2');
    await page.locator('#command-confirm').click();
    await waitText(page, notice, '1 → 2');
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
  });

  await scenario('post-movement combat after summoning never restores the used allowance', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = [copy('card_341', 'cart'), copy('card_16', 'mercenary'), copy('card_18', 'rat')];
      Object.assign(state.territories[3], { owner: 'rival', creature: {
        instance: copy('card_18', 'guard'), attack: 20, health: 10, maxHealth: 10,
      } });
    });
    await page.locator(pass).click();
    await roll(page);
    await postActions(page, { canSummon: true, canCast: false, canPass: true });
    await page.locator(summon).click();
    await choice(page, '#summon-card', 'Mercenary');
    await page.locator('#summon-cost-confirm').click();
    await page.locator(`${space(1)}.owned`).waitFor();
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    await cast(page, 'Cart Ride', { target: 'Space 1', effect: 'Space 3' });
    const combat = page.locator('#combat-dialog[open]');
    await combat.getByRole('button', { name: 'Pass · 0 C' }).click();
    await combat.getByRole('button', { name: 'Continue', exact: true }).click();
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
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
    await page.locator(territory).click();
    await page.locator('#territory-dialog[open]').waitFor();
    await page.locator('#command-kind').selectOption('activate');
    assert.equal(await page.locator('#command-kind').inputValue(), 'activate');
    await page.locator('#command-confirm').click();
    await waitText(page, notice, '1 → 3');
    if (await page.locator(pass).isVisible()) await page.locator(pass).click();
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
  });

  await scenario('mandatory seventh-slot discard uses keyboard card selection and explicit confirmation', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.hand = ['card_479', 'card_16', 'card_18', 'card_18', 'card_18', 'card_18'].map(copy);
    });
    await page.locator('#pass-spells-btn').click();
    await roll(page);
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
    await postActions(page, { canSummon: true, canCast: false, canPass: true });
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
    assert.equal(await page.locator(pass).isEnabled(), false);
    assert.equal(await page.locator(end).isEnabled(), false);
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
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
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

  await scenario('Rival casts after its roll to fund its ordinary summon', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.rival.crystals = 75;
      state.participants.rival.hand = ['card_409', 'card_369', 'card_16'].map(copy);
      state.participants.rival.drawPile = [copy('card_308', 'draw')];
      const place = (id, owner, level) => Object.assign(state.territories[id], {
        owner, level, creature: { instance: copy('card_18', `rat-${id}`), attack: 20, health: 10, maxHealth: 10 },
      });
      place(8, 'player', 3);
      place(10, 'rival', 1);
    });
    await passPlayerTurn(page);
    await page.locator(pass).waitFor();
    await page.locator('#match-menu-btn').click();
    const log = await page.locator('#log').textContent();
    const bolt = log.indexOf('Rival cast Force Bolt');
    const roll = log.indexOf('Rival rolled');
    const harvest = log.indexOf('Rival cast Land Harvest');
    const deploy = log.indexOf('Rival summoned Mercenary');
    assert(bolt >= 0 && roll > bolt && harvest > roll && deploy > harvest, log);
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

  await scenario('different chants coexist and recasting War Chant immediately replaces its timing', {}, async page => {
    await seedState(page, (state, copy, statuses) => {
      state.participants.player.statuses = statuses;
      state.participants.player.hand = [copy('card_336', 'first'), copy('card_336', 'second')];
    }, activeStatuses('player', [['guard-chant', 'card_469']]));
    await cast(page, 'War Chant', { target: 'Player' });
    const first = await readParticipantStatuses(page, 'Player', 2);
    assert.deepEqual(first.map(entry => [entry.name, entry.polarity]), [['Guard Chant', 'Positive'], ['War Chant', 'Positive']]);
    assert.match(first[1].text, /20 Attack/);
    assert.match(first[1].text, /Source War Chant \(Player\)/);
    assert.match(first[1].text, /Round 5 Spell/);
    await roll(page);
    await cast(page, 'War Chant', { target: 'Player' });
    await page.locator(end).waitFor();
    const second = await readParticipantStatuses(page, 'Player', 2);
    assert.deepEqual(second[0], first[0]);
    assert.equal(second[1].name, first[1].name);
    assert.match(second[1].text, /Round 5 post-movement actions/);
    const log = await eventLog(page);
    assert.match(log, /War Chant applied to Player/);
    assert.match(log, /Player's War Chant was replaced/);
  });

  await scenario('Roll 6 and Reverse Step both appear on the committed die and expire on the reversed route', {}, async page => {
    await seedState(page, (state, copy, statuses) => {
      state.participants.player.statuses = statuses;
      state.participants.player.hand = [copy('card_332', 'reverse')];
    }, activeStatuses('player', [['roll-six', 'card_392'], ['guard-chant', 'card_469']]));
    await cast(page, 'Reverse Step', { target: 'Player' });
    await page.getByRole('button', { name: 'Roll', exact: true }).press('Enter');
    const dice = page.locator('#dice-roll-dialog[open][data-stage="result"]');
    await dice.waitFor();
    assert.equal(await dice.locator('.dice-card').textContent(), 'Roll 6');
    assert.match(await dice.locator('#dice-roll-direction').textContent(), /Reverse Step/);
    assert.equal(await dice.locator('.dice-face span').textContent(), '6');
    assert.equal(await dice.evaluate(dialog => dialog.getAnimations({ subtree: true }).length), 0);
    await page.locator(end).waitFor();
    assert.equal(await tokenPosition(page), 18);
    assert.match(await page.locator('#turn-info').textContent(), /Roll 6 · Reverse Step/);
    assert.deepEqual((await readParticipantStatuses(page, 'Player', 1)).map(entry => entry.name), ['Guard Chant']);
    const log = await eventLog(page);
    assert.match(log, /Roll 6 was consumed on Player/);
    assert.match(log, /Reverse Step was consumed on Player/);
  });

  await scenario('Lift Curse previews the full removal and restores Summon in the same action phase', {}, async page => {
    await seedState(page, (state, copy, { player, rival }) => {
      state.participants.player.statuses = player;
      state.participants.rival.statuses = rival;
      state.participants.player.hand = [copy('card_355', 'lift'), copy('card_18', 'rat')];
    }, {
      player: activeStatuses('player', [['summon-ban', 'card_449'], ['double-cost', 'card_476'], ['war-chant', 'card_336'], ['spell-guard', 'card_329']]),
      rival: activeStatuses('rival', [['lap-boost', 'card_472']]),
    });
    await page.getByRole('button', { name: 'Pass', exact: true }).click();
    await roll(page);
    await postActions(page, { canSummon: false, canCast: true, canPass: true });
    const before = await readParticipantStatuses(page, 'Player', 4);
    assert.deepEqual(before.map(entry => entry.polarity), ['Negative', 'Negative', 'Positive', 'Positive']);
    await page.getByRole('button', { name: 'Cast Spell', exact: true }).click();
    await choice(page, '#spell-card', 'Lift Curse');
    await choice(page, '#spell-target', 'Player');
    for (const { name } of before) assert((await page.locator('#spell-note').textContent()).includes(name));
    await page.locator('#spell-confirm').click();
    await postActions(page, { canSummon: true, canCast: false, canPass: true });
    await readParticipantStatuses(page, 'Player', 0);
    assert.deepEqual((await readParticipantStatuses(page, 'Rival', 1)).map(entry => entry.name), ['Lap Boost']);
    const log = await eventLog(page);
    assert.match(log, /Player lost Summon Ban, Double Cost, War Chant, Spell Guard/);
    await page.getByRole('button', { name: /Player hand slot 1: Rat/ }).press('Enter');
    await page.locator('#summon-btn').waitFor();
    assert.equal(await page.locator('#inspector-cast-spell').isVisible(), false);
  });

  await scenario('Spell Guard consumes only itself and two Player statuses expire together at the combined phase', {}, async page => {
    const player = activeStatuses('player', [['war-chant', 'card_336'], ['guard-chant', 'card_469'], ['hand-stipend', 'card_365']], { phase: 'Second Spell' })
      .map(status => status.expiry.kind === 'phase' ? { ...status, expiry: { ...status.expiry, round: 1 } } : status);
    await seedState(page, (state, copy, { player, rival }) => {
      state.participants.player.statuses = player;
      state.participants.rival.statuses = rival;
      state.participants.player.crystals = 500;
      state.participants.player.hand = [copy('card_449', 'ban')];
    }, { player, rival: activeStatuses('rival', [['spell-guard', 'card_329'], ['lap-boost', 'card_472']]) });
    await cast(page, 'Summon Ban', { target: 'Rival' });
    await page.getByRole('button', { name: 'Roll', exact: true }).waitFor();
    assert.deepEqual((await readParticipantStatuses(page, 'Rival', 1)).map(entry => entry.name), ['Lap Boost']);
    await roll(page);
    assert.deepEqual((await readParticipantStatuses(page, 'Player', 1)).map(entry => entry.name), ['Hand Stipend']);
    const log = await eventLog(page);
    assert.match(log, /Spell Guard was consumed on Rival/);
    assert.match(log, /War Chant expired on Player/);
    assert.match(log, /Guard Chant expired on Player/);
  });

  await scenario('Territory offers the only legal movement command and keeps Inspector movement contextual', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 0;
      state.participants.player.hand = [];
      Object.assign(state.territories[1], { owner: 'player', level: 5,
        creature: { instance: copy('card_18', 'rat'), attack: 20, health: 10, maxHealth: 10 } });
    });
    await page.locator(pass).click();
    await roll(page);
    const controls = page.locator('#turn-controls');
    const central = controls.getByRole('button', { name: 'Territory', exact: true });
    assert.equal(await central.count(), 1);
    assert.equal(await central.isEnabled(), true);
    assert.equal(await controls.getByRole('button', { name: /^(Upgrade Territory|Territory Ability|Move Creature)$/, includeHidden: true }).count(), 0);
    assert.equal(await controls.locator('#turn-upgrade, #turn-ability, #turn-move').count(), 0);
    await page.locator(space(2)).click();
    assert.equal(await page.locator('#inspector [data-territory-action="move"]').count(), 0);
    await page.locator(space(1)).click();
    const dialog = page.locator('#territory-dialog[open]');
    await page.locator('#inspector [data-territory-action="move"]').click();
    await dialog.waitFor();
    assert.equal(await page.locator('#command-kind').inputValue(), 'move');
    assert.equal(await page.locator('#command-confirm').isEnabled(), true);
    await page.locator('#command-cancel').click();
    await central.press('Enter');
    await dialog.waitFor();
    assert.equal(await page.locator('#command-kind').inputValue(), 'move');
    await page.locator('#command-confirm').click();
    await page.locator(`${space(2)}.owned`).waitFor();
    assert.equal(await tokenPosition(page), 1);
    assert.equal(await page.locator(`${space(1)}.owned`).count(), 0);
    await page.getByRole('button', { name: 'End Turn', exact: true }).waitFor();
  });

  await scenario('Territory opens an activated ability when it is the only legal territory command', {}, async page => {
    await seedState(page, (state, copy, statuses) => {
      state.participants.player.crystals = 30;
      state.participants.player.hand = [];
      state.participants.player.statuses = statuses;
      Object.assign(state.territories[1], { owner: 'player', level: 5,
        creature: { instance: copy('card_98', 'storyteller'), attack: 20, health: 30, maxHealth: 30 } });
      Object.assign(state.territories[2], { owner: 'player',
        creature: { instance: copy('card_18', 'rat'), attack: 20, health: 10, maxHealth: 10 } });
    }, activeStatuses('player', [['war-chant', 'card_336']]));
    await page.locator(pass).click();
    await roll(page);
    await page.locator(space(1)).click();
    assert.deepEqual(await page.locator('#inspector [data-territory-action]').evaluateAll(actions =>
      actions.map(action => action.dataset.territoryAction)), ['commands', 'activate']);
    await page.locator(territory).click();
    await page.locator('#territory-dialog[open]').waitFor();
    assert.equal(await page.locator('#command-kind').inputValue(), 'activate');
    await page.getByRole('button', { name: 'Activate · 30 C', exact: true }).click();
    await readParticipantStatuses(page, 'Player', 0);
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
    assert.equal(await page.locator(territory).isEnabled(), false);
  });

  await scenario('Territory selects between eligible sites and exchanges a creature on mobile', {
    viewport: { width: 320, height: 568 },
  }, async page => {
    await seedState(page, (state, copy, statuses) => {
      state.participants.player.crystals = 500;
      state.participants.player.hand = [copy('card_18', 'incoming')];
      state.participants.player.statuses = statuses;
      for (const id of [1, 3]) Object.assign(state.territories[id], { owner: 'player',
        creature: { instance: copy('card_16', id), attack: 40, health: 40, maxHealth: 40 } });
    }, activeStatuses('player', [['far-command', 'card_439']]));
    await page.locator(pass).click();
    await roll(page);
    await page.locator(space(0)).click();
    await page.locator(territory).click();
    const picker = page.locator('#turn-action-picker[open]');
    await picker.waitFor();
    assert.deepEqual(await picker.locator('#turn-action-site option').evaluateAll(options => options.map(option => option.value)), ['1', '3']);
    await picker.locator('#turn-action-site').selectOption('3');
    await picker.getByRole('button', { name: 'Continue', exact: true }).click();
    assert.match(await page.locator('#territory-dialog[open] h2').textContent(), /^Space 3 /);
    await page.locator('#command-kind').selectOption('exchange');
    await choice(page, '#command-target', 'Rat');
    await page.locator('#command-confirm').click();
    await waitText(page, `${space(3)} .cell-creature`, 'Rat');
    assert.equal(await page.locator(`${space(1)} .cell-creature`).textContent(), 'Mercenary');
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
  });

  await scenario('Territory opens the selected eligible site directly and changes terrain', {}, async page => {
    await seedState(page, (state, copy, statuses) => {
      state.participants.player.crystals = 500;
      state.participants.player.hand = [];
      state.participants.player.statuses = statuses;
      for (const id of [1, 3]) Object.assign(state.territories[id], { owner: 'player', element: 'Fire',
        creature: { instance: copy('card_18', id), attack: 20, health: 10, maxHealth: 10 } });
    }, activeStatuses('player', [['far-command', 'card_439']]));
    await page.locator(pass).click();
    await roll(page);
    await page.locator(space(3)).click();
    await page.locator(territory).click();
    assert.equal(await page.locator('#turn-action-picker').isVisible(), false);
    assert.match(await page.locator('#territory-dialog[open] h2').textContent(), /^Space 3 · Fire /);
    await page.locator('#command-kind').selectOption('terrain');
    await choice(page, '#command-target', 'Water');
    await page.locator('#command-confirm').click();
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
    assert.match(await page.locator(space(3)).getAttribute('aria-label'), /^Space 3, Water, Player/);
  });

  await scenario('Quick action retains its dedicated command and decline controls', {}, async page => {
    await seedState(page, (state, copy) => {
      state.participants.player.crystals = 500;
      state.participants.player.hand = [copy('card_62', 'raider'), copy('card_18', 'rat')];
    });
    await page.locator(pass).click();
    await roll(page);
    await page.locator(summon).click();
    await choice(page, '#summon-card', 'Raider');
    await page.locator('#summon-cost-confirm').click();
    const quick = page.locator('#quick-command-btn');
    await quick.waitFor();
    assert.equal(await page.locator(territory).isVisible(), false);
    assert.equal(await page.locator('#decline-quick-btn').isEnabled(), true);
    await quick.click();
    assert.match(await page.locator('#territory-dialog[open] h2').textContent(), /^Quick action · Space 1 /);
    assert.equal(await page.locator('#command-kind option[value="exchange"]').isEnabled(), false);
    await page.locator('#command-cancel').click();
    await page.locator('#decline-quick-btn').click();
    await postActions(page, { canSummon: false, canCast: false, canPass: false });
  });

  for (const viewport of [{ width: 320, height: 568 }, { width: 852, height: 393 }]) {
    await scenario(`large Player and Rival status collections remain accessible at ${viewport.width}×${viewport.height}`, { viewport }, async page => {
      const pairs = [['sprint', 'card_384'], ['drag', 'card_453'], ['reverse-step', 'card_332'], ['spell-guard', 'card_329'],
        ['war-chant', 'card_336'], ['guard-chant', 'card_469'], ['summon-ban', 'card_449'], ['lap-boost', 'card_472'],
        ['double-cost', 'card_476'], ['hand-stipend', 'card_365'], ['beast-form', 'card_413'], ['free-casting', 'card_482']];
      await seedState(page, (state, copy, both) => {
        for (const [actor, statuses] of Object.entries(both)) {
          state.participants[actor].statuses = statuses;
          state.participants[actor].crystals = 4_999;
        }
      }, { player: activeStatuses('player', pairs), rival: activeStatuses('rival', pairs.toReversed()) });
      await checkHud(page);
      const player = await readParticipantStatuses(page, 'Player', 12, true);
      const rival = await readParticipantStatuses(page, 'Rival', 12, true);
      assert.deepEqual(player.map(entry => entry.name), rival.map(entry => entry.name).toReversed());
      assert.deepEqual([...new Set(player.map(entry => entry.polarity))].sort(), ['Negative', 'Neutral', 'Positive']);
      assert.match(player.at(-1).text, /Source Seven Wishes \(Player\)/);
      await checkHud(page);
    });
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
