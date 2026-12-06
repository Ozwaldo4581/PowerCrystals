import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { CONFIG } from '../../config.js';
import { expectEconomyCredit, expectReward, expectTitleEconomy, failNextRewardWrite, profileEconomy, useBrowserHarness } from './browser-harness.js';

const harness = useBrowserHarness();
const reward = '#reward-dialog[open]';
const result = '#match-result-dialog[open]';
const pass = '#pass-spells-btn:not([hidden]):not(:disabled)';
const end = '#end-btn:not([hidden]):not(:disabled)';

async function launch(page, { failure = false, practice = false } = {}) {
  if (failure) await failNextRewardWrite(page);
  await page.addInitScript(practice => {
    const random = crypto.getRandomValues.bind(crypto);
    const setupWords = [...Array.from({ length: 19 }, (_, index) => 19 - index), 0];
    crypto.getRandomValues = values => {
      if (!(values instanceof Uint32Array) || values.length !== 1 || !setupWords.length) return random(values);
      values[0] = setupWords.shift();
      return values;
    };
    Math.random = () => 0;
    if (practice) indexedDB.open = () => { throw new Error('Browser storage unavailable in this fixture'); };
  }, practice);
  await page.goto(harness.frontendOrigin);
  await page.locator('#play-btn').click();
  await page.locator('#setup-token-dialog[open][data-stage="selection"] input[value="skip"]').check();
  await page.locator('#setup-confirm-token').click();
  await page.locator('#setup-token-dialog[open]').waitFor({ state: 'hidden' });
  await page.locator(pass).waitFor();
}

async function finishFinalTurn(page, { player, rival, territory }) {
  await page.locator(pass).click();
  await page.locator('#roll-btn').click();
  await page.locator(`:is(${pass}, ${end})`).first().waitFor();
  if (await page.locator(pass).isVisible()) await page.locator(pass).click();
  await page.locator(end).waitFor();

  // Seed the position at the built app's End Turn handler. The real click
  // completes the round and runs the normal match and profile transactions.
  const debug = await page.context().newCDPSession(page);
  try {
    await debug.send('Debugger.enable');
    const { result: control } = await debug.send('Runtime.evaluate', { expression: 'document.getElementById("end-btn")' });
    const { listeners } = await debug.send('DOMDebugger.getEventListeners', { objectId: control.objectId });
    const { scriptId, lineNumber, columnNumber } = listeners.find(listener => listener.type === 'click');
    await debug.send('Debugger.setBreakpoint', { location: { scriptId, lineNumber, columnNumber } });
    const paused = once(debug, 'Debugger.paused', { signal: AbortSignal.timeout(5_000) });
    const action = page.locator(end).click();
    const [{ callFrames: [frame] }] = await paused;
    let matchId;
    try {
      const module = frame.scopeChain.find(scope => scope.type === 'module');
      assert(module, 'End Turn has access to the live match');
      const { result: bindings } = await debug.send('Runtime.getProperties', { objectId: module.object.objectId, ownProperties: true });
      const names = bindings.filter(({ name, value }) => /^[\w$]+$/.test(name) && value?.className === 'Object')
        .map(({ name }) => name);
      const { result: seeded, exceptionDetails } = await debug.send('Debugger.evaluateOnCallFrame', {
        callFrameId: frame.callFrameId,
        expression: `(() => {
          const state = [${names.join(',')}].find(value => value?.setup?.status === 'finalized' && value.activeParticipant === 'player');
          if (!state) return null;
          state.round = ${CONFIG.roundLimit};
          state.turnOrder = ['rival', 'player'];
          state.turnIndex = 1;
          state.participants.player.crystals = ${player};
          state.participants.rival.crystals = ${rival};
          if (${Boolean(territory)}) {
            Object.assign(state.territories[2], { owner: 'player',
              creature: { instance: { instanceId: 'reward-fixture-rat', cardId: 'card_18' }, attack: 10, health: 10, maxHealth: 10 } });
            const fireTerritories = Object.values(state.territories).filter(tile => tile.element === 'Fire').length;
            state.marketAdjustments = { ...state.marketAdjustments, Fire: 15 - (10 + fireTerritories) };
            state.participants.player.shares.Fire = 10;
          }
          return state.matchId;
        })()`,
      });
      assert(!exceptionDetails && seeded.value, 'the position fixture found the live state');
      matchId = seeded.value;
    } finally {
      await debug.send('Debugger.resume');
      await action;
    }
    return matchId;
  } finally {
    await debug.detach();
  }
}

const desktop = { width: 1366, height: 768 };
const phone = { width: 393, height: 852 };
const cases = [
  { outcome: 'victory', finalTotalPower: 770, cr: 7, packCount: 1, player: 520, rival: 560, territory: true, failure: true },
  { outcome: 'defeat', finalTotalPower: 99, cr: 0, packCount: 0, player: 99, rival: 260 },
  { outcome: 'draw', finalTotalPower: 4250, cr: 42, packCount: 0, player: 4250, rival: 4250 },
];

for (const fixture of cases) {
  test(`production single-player ${fixture.outcome} credits final power and updates the title menu`, { timeout: 40_000 }, async t => {
    const mobile = fixture.outcome !== 'victory';
    const { page } = await harness.page(t, mobile ? phone : desktop, { mobile });
    await launch(page, fixture);
    const before = await profileEconomy(page);
    const matchId = await finishFinalTurn(page, fixture);
    if (fixture.failure) {
      await page.locator(reward + ' .reward-status').filter({ hasText: /Rewards could not be saved/ }).waitFor();
      assert.deepEqual(await profileEconomy(page), before);
      assert.equal(await page.locator(reward + ' .reward-receipt').isVisible(), false);
      await page.locator(reward + ' .reward-continue').click();
      assert(await page.locator(reward + ' .reward-warning').isVisible());
      await page.locator(reward + ' .reward-stay').click();
      assert.equal(await page.locator(reward + ' .reward-warning').isVisible(), false);
      await page.locator(reward + ' .reward-retry').click();
    }
    await expectReward(page, fixture);
    const after = await profileEconomy(page);
    expectEconomyCredit(before, after, { ...fixture, matchId, participantId: 'player', reason: 'round-limit' });
    await page.locator(result + ' #result-title-btn').click();
    await expectTitleEconomy(page, after);
    await page.reload();
    await expectTitleEconomy(page, after);
    assert.deepEqual(await profileEconomy(page), after);
  });
}

test('conceding a production single-player match leaves the profile intact', { timeout: 40_000 }, async t => {
  const { page } = await harness.page(t, desktop);
  await launch(page);
  const before = await profileEconomy(page);
  await page.locator('#match-menu-btn').click();
  await page.locator('#concede-btn').click();
  await page.locator('#concede-confirm').click();
  await page.locator(result).waitFor();
  assert.equal(await page.locator(reward).count(), 0);
  assert.equal(await page.locator('#match-result-title').textContent(), 'Defeat');
  await page.locator(result + ' #result-title-btn').click();
  await expectTitleEconomy(page, before);
  assert.deepEqual(await profileEconomy(page), before);
});

test('production read-only practice explains persistence at normal completion', { timeout: 40_000 }, async t => {
  const { page } = await harness.page(t, phone, { mobile: true });
  await launch(page, { practice: true });
  await finishFinalTurn(page, { player: 500, rival: 440 });
  await page.locator(reward + ' .reward-status').filter({ hasText: /Read-only practice/ }).waitFor();
  assert.equal(await page.locator(reward + ' .reward-receipt').isVisible(), false);
  assert.equal(await page.locator(reward + ' .reward-retry').isVisible(), false);
  await page.locator(reward + ' .reward-continue').click();
  await page.locator(result).waitFor();
});
