import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { quoteVictoryShareOptions } from '../combat-victory-shares.js';
import { deriveShareMarket } from '../shares.js';
import { expandRecipe } from '../opening-deal.js';
import { equipmentPlan, forecastCombatChoiceValue, pickRivalCombatChoice } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { commitEquipment, commitInvasion, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const files = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name));
const cards = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', ...files.map(file => `../assets/${file}`)]
  .flatMap(path => read(path).cards.map(card => [card.id, card])));
const copy = id => expandRecipe({ [id]: 1 })[0];
const noSample = () => assert.fail('A public forecast cannot sample randomness.');

function decisionFor(state, kind, controller = 'rival') {
  const targetController = controller === 'rival' ? 'player' : 'rival';
  const defeated = { cardId: 'card_248', instanceId: 'defeated', affinities: ['Fire', 'Water'] };
  const options = quoteVictoryShareOptions(state, kind, targetController, defeated);
  return { id: 'battle/choice/1', battleId: 'battle', eventIndex: 1, kind, role: 'defender', controller,
    targetController, sourceCardId: kind === 'share-loss' ? 'card_175' : 'card_281', sourceInstanceId: 'source', defeated, options };
}

for (const activeParticipant of ['player', 'rival']) {
  test(`Rival scores Rakshasa's legal tied quantities during ${activeParticipant}'s turn`, () => {
    const state = createInitialState();
    state.activeParticipant = activeParticipant;
    Object.assign(state.participants.player.shares, { Fire: 20, Water: 20, Air: 19 });
    state.marketAdjustments = { Fire: 2, Water: 20, Air: 200 };
    const publicState = rivalPublicState(state);
    const before = structuredClone(publicState);
    const decision = decisionFor(publicState, 'share-loss');
    assert.deepEqual(decision.options.map(({ id, amount }) => [id, amount]), [['Fire', 6], ['Water', 6]]);
    assert.equal(pickRivalCombatChoice(publicState, decision, cards), 'Water');
    assert.deepEqual(publicState, before);
    assert.equal(pickRivalCombatChoice(publicState, decisionFor(publicState, 'share-loss', 'player'), cards), undefined);
  });
}

test('Rival compares Tithe Pike revaluation for both participants and breaks equal outcomes by stable element order', () => {
  const state = createInitialState();
  Object.assign(state.participants.rival.shares, { Fire: 30 });
  Object.assign(state.participants.player.shares, { Fire: 35, Water: 18 });
  const view = rivalPublicState(state);
  assert.equal(pickRivalCombatChoice(view, decisionFor(view, 'share-price'), cards), 'Water');

  state.participants.rival.shares.Fire = 0;
  Object.assign(state.participants.player.shares, { Fire: 3, Water: 3, Earth: 3, Air: 3 });
  const market = deriveShareMarket(state);
  state.marketAdjustments = Object.fromEntries(Object.entries(market).map(([element, { structuralPrice }]) => [element, 20 - structuralPrice]));
  const tiedView = rivalPublicState(state);
  for (const kind of ['share-loss', 'share-price']) {
    const tied = decisionFor(tiedView, kind);
    tied.options.reverse();
    assert.equal(pickRivalCombatChoice(tiedView, tied, cards), 'Fire');
  }
});

test('combat forecasts value all reached controller options without allowing a decision to see later chance', () => {
  const options = (...ids) => ids.map(id => ({ id }));
  const walked = new Set();
  const score = forecastCombatChoiceValue(({ checkChance, chooseCombatOption }) => {
    const first = chooseCombatOption({ controller: 'rival', options: options('Fire', 'Water') });
    const laterRoll = checkChance(25);
    const second = chooseCombatOption({ controller: 'player', options: options('Earth', 'Air') });
    walked.add(`${first}/${laterRoll}/${second}`);
    const outcomes = { Fire: [[8, 6], [40, 36]], Water: [[10, 12], [20, 18]] };
    return outcomes[first][Number(laterRoll)][Number(second === 'Air')];
  }, result => result);
  assert.equal(walked.size, 8);
  assert.equal(score, 13.5);
});

function occupy(state, owner, element, cardId, level = 1) {
  const [spaceId, tile] = Object.entries(state.territories).find(([, tile]) => tile.element === element && !tile.creature);
  const { attack, health, maxHealth } = cards[cardId];
  Object.assign(tile, { owner, level, creature: { instance: copy(cardId), attack, health, maxHealth } });
  return Number(spaceId);
}

function battleFixture(withShares) {
  const state = createInitialState();
  const spaceId = occupy(state, 'rival', 'Earth', 'card_175', 3);
  occupy(state, 'player', 'Fire', 'card_16');
  occupy(state, 'player', 'Water', 'card_16');
  const { player, rival } = state.participants;
  const [invader, vest, mace, pike] = ['card_248', 'card_286', 'card_289', 'card_281'].map(copy);
  Object.assign(state, { activeParticipant: 'player', turnOrder: ['player', 'rival'], phase: PHASES.LANDING_DECISION,
    hasRolled: true, lastLanding: { id: 1, visitor: 'player', spaceId } });
  Object.assign(player, { position: spaceId, crystals: 800, hand: [invader, vest, mace], drawPile: [copy('card_286'), copy('card_289')] });
  Object.assign(rival, { crystals: 800, hand: [pike] });
  if (withShares) Object.assign(player.shares, { Fire: 40, Water: 40 });
  const second = structuredClone(state);
  second.participants.player.drawPile.reverse();
  for (const [match, item] of [[state, vest], [second, mace]]) {
    const invasion = commitInvasion(match, 'player', match.lastLanding, invader.instanceId, cards);
    assert(invasion.ok, invasion.reason);
    const locked = commitEquipment(match, 'player', match.equipmentDecision, item.instanceId, cards, noSample);
    assert(locked.ok, locked.reason);
  }
  return { state, second, pike };
}

test('public equipment forecasts value sequential Rakshasa and Tithe Pike choices from hypothetical loadouts', () => {
  const random = Math.random;
  Math.random = noSample;
  try {
    for (const withShares of [false, true]) {
      const { state, second, pike } = battleFixture(withShares);
      const before = [state, second].map(match => structuredClone(match));
      const view = rivalPublicState(state);
      const alternate = rivalPublicState(second);
      assert.deepEqual(view, alternate);
      assert.equal(Object.hasOwn(view.participants.player, 'drawPile'), false);
      assert.equal(Object.hasOwn(view.equipmentDecision.battle.invader, 'equipment'), false);
      const plan = snapshot => equipmentPlan(snapshot, snapshot.equipmentDecision.battle, 'defender', cards);
      const choice = plan(view);
      assert.deepEqual(choice, plan(alternate));
      assert.equal(choice.instanceId, withShares ? pike.instanceId : null);
      assert.deepEqual([state, second].map(match => structuredClone(match)), before);
      assert.deepEqual(view, rivalPublicState(state));
    }
  } finally {
    Math.random = random;
  }
});
