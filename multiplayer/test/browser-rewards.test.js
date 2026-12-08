import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { CONFIG } from '../../config.js';
import { commitMovementDice, expectEconomyCredit, expectReward, expectTitleEconomy, failNextRewardWrite,
  openResultPacks, profileEconomy, useBrowserHarness, useEmptyPackInventory } from './browser-harness.js';

const harness = useBrowserHarness({
  buildConfig: fileURLToPath(new URL('./browser-reward-vite.config.js', import.meta.url)), reuseOrigin: false,
});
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
  await commitMovementDice(page);
  await page.locator(`:is(${pass}, ${end})`).first().waitFor();
  if (await page.locator(pass).isVisible()) await page.locator(pass).click();
  await page.locator(end).waitFor();

  // Seed the position in the isolated build immediately before its real End Turn handler.
  await page.evaluate(({ roundLimit, player, rival, territory }) => {
    globalThis.powerCrystalsRewardFixture = state => {
      if (state?.setup?.status !== 'finalized' || state.activeParticipant !== 'player') return;
      delete globalThis.powerCrystalsRewardFixture;
      state.round = roundLimit;
      state.turnOrder = ['rival', 'player'];
      state.turnIndex = 1;
      state.participants.player.crystals = player;
      state.participants.rival.crystals = rival;
      if (territory) {
        Object.assign(state.territories[2], { owner: 'player', element: 'Fire',
          creature: { instance: { instanceId: 'reward-fixture-rat', cardId: 'card_18' }, attack: 10, health: 10, maxHealth: 10 } });
        state.marketAdjustments = { ...state.marketAdjustments, Fire: 15 - 11 };
        state.participants.player.shares.Fire = 10;
      }
      globalThis.powerCrystalsRewardFixtureMatch = state.matchId;
    };
  }, { roundLimit: CONFIG.roundLimit, player, rival, territory });
  await page.locator(end).click();
  const matchId = await page.evaluate(() => globalThis.powerCrystalsRewardFixtureMatch);
  assert(matchId, 'End Turn seeded the authoritative fixture state');
  return matchId;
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
    if (fixture.outcome === 'defeat') await useEmptyPackInventory(page);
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
    const packs = await openResultPacks(page, after);
    await packs.getByRole('button', { name: 'Back to Results' }).click();
    await openResultPacks(page, after);
    if (fixture.packCount) {
      const earnedId = after.matchRewards[matchId].reward.packId;
      const chooser = packs.getByLabel('Unopened pack');
      assert.match(await chooser.locator(`option[value="${earnedId}"]`).textContent(), /Victory reward/);
      await chooser.selectOption(earnedId);
      await packs.locator('#open-pack-btn').click();
      await packs.locator('.pack-status').filter({ hasText: /Pack saved/ }).waitFor();
    }
    await packs.getByRole('button', { name: 'Back to Results' }).click();
    const finalEconomy = await profileEconomy(page);
    if (fixture.packCount) {
      const earnedId = after.matchRewards[matchId].reward.packId;
      assert.equal(finalEconomy.packs.find(pack => pack.id === earnedId).opening.cards.length, 9);
      assert.deepEqual(finalEconomy.packs.filter(pack => pack.id !== earnedId), before.packs);
      assert.deepEqual(finalEconomy.matchRewards, after.matchRewards);
      await openResultPacks(page, finalEconomy);
      await packs.getByRole('button', { name: 'Back to Results' }).click();
    }
    await page.locator(result + ' #result-title-btn').click();
    await expectTitleEconomy(page, finalEconomy);
    await page.reload();
    await expectTitleEconomy(page, finalEconomy);
    assert.deepEqual(await profileEconomy(page), finalEconomy);
  });
}

test('conceding and rematching in production single-player leaves the profile intact', { timeout: 40_000 }, async t => {
  const { page } = await harness.page(t, desktop);
  await launch(page);
  const before = await profileEconomy(page);
  await page.locator('#match-menu-btn').click();
  await page.locator('#concede-btn').click();
  await page.locator('#concede-confirm').click();
  await page.locator(result).waitFor();
  assert.equal(await page.locator(reward).count(), 0);
  assert.equal(await page.locator('#match-result-title').textContent(), 'Defeat');
  await page.locator(result + ' #result-restart').click();
  await page.locator(':is(#setup-coin-dialog, #setup-token-dialog)[open] .setup-cancel').click();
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
