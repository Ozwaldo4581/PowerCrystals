import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatSetupOutcomes } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkInvasion, commitEquipment, commitInvasion, completeInvasion, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = ['a', 'b'].flatMap(name => validateExpansionCards(readJson(`../assets/power-crystals-expansion-${name}.json`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const fresh = id => expandRecipe({ [id]: 1 })[0];

function invasion(cardId, supportIds = [], defenderId = 'card_16', defenderSupportIds = []) {
  const state = createInitialState();
  const { player, rival } = state.participants;
  player.position = 2;
  player.hand = [fresh(cardId), ...supportIds.map(fresh)];
  rival.hand = defenderSupportIds.map(fresh);
  state.activeParticipant = 'player';
  state.phase = PHASES.LANDING_DECISION;
  state.hasRolled = true;
  state.turnOrder = ['player', 'rival'];
  const landing = { id: 1, visitor: 'player', spaceId: 2 };
  state.lastLanding = landing;
  const { attack, health, maxHealth } = cardsById[defenderId];
  Object.assign(state.territories[2], { owner: 'rival', creature: { instance: fresh(defenderId), attack, health, maxHealth } });
  return { state, player, rival, landing, invader: player.hand[0] };
}

test('Landing setup counts the invasion card and both revealed equipment choices only until their respective commitments', () => {
  const { state, player, rival, landing, invader } = invasion('card_90', ['card_299', 'card_16', 'card_18'], 'card_16', ['card_275']);
  const armor = player.hand[1];
  const anklet = rival.hand[0];
  const quote = checkInvasion(state, 'player', invader.instanceId, cardsById);
  assert(quote.ok);
  assert.deepEqual([quote.encounter.invader.combatAttack, quote.encounter.invader.exposedBaseHealth], [30, 30]);
  assert(commitInvasion(state, 'player', landing, invader.instanceId, cardsById).ok);
  assert(commitEquipment(state, 'player', state.equipmentDecision, armor.instanceId, cardsById).ok);
  assert.equal(player.hand[0], armor, 'first commitment remains concealed in the public hand');
  const result = commitEquipment(state, 'rival', state.equipmentDecision, anklet.instanceId, cardsById);
  assert(result.ok);
  assert.equal(result.encounter.invader.combatAttack, 20, 'Spell Lion uses the two remaining copies');
  assert.equal(result.encounter.invader.exposedBaseHealth, 50);
  assert.equal(result.encounter.invader.temporaryBonusHealth, 20, 'Plate Armor applies after the assignment');
  assert.equal(result.encounter.defender.temporaryBonusHealth, 0, 'Guard Anklet excludes itself');
});

test('Wallet comparisons use the settled invasion and equipment costs and preserve suppressed Health', () => {
  const { state, rival, player, landing, invader } = invasion('card_39', ['card_288', 'card_18', 'card_19']);
  rival.crystals = 120;
  const [, sword, , chosenDiscard] = player.hand;
  assert(commitInvasion(state, 'player', landing, invader.instanceId, cardsById, [chosenDiscard.instanceId]).ok);
  assert.equal(player.crystals, rival.crystals, 'the invasion alone leaves equal wallets');
  assert.deepEqual(player.spent, [chosenDiscard]);
  assert(commitEquipment(state, 'player', state.equipmentDecision, sword.instanceId, cardsById).ok);
  const result = commitEquipment(state, 'rival', state.equipmentDecision, null, cardsById);
  assert(result.ok);
  assert.equal(result.encounter.invader.combatAttack, 80);
  assert.equal(result.encounter.invader.exposedBaseHealth, 40);
  assert.equal(result.encounter.invader.permanentCurrentHealth, 70);
  assert(completeInvasion(state, result.encounter).ok);
  assert.equal(state.territories[2].creature.health, 70, 'unused suppressed Health returns after a successful invasion');
  assert.deepEqual(player.spent, [chosenDiscard, sword]);
});

test('Rival evaluates all bounded setup draws without revealing a commitment or consuming live randomness', () => {
  const { state, player, landing, invader } = invasion('card_225', ['card_311'], 'card_16', ['card_299']);
  const robe = player.hand[1];
  assert(commitInvasion(state, 'player', landing, invader.instanceId, cardsById).ok);
  let samples = 0;
  const rng = () => [0, 0.99][samples++];
  assert(commitEquipment(state, 'player', state.equipmentDecision, robe.instanceId, cardsById, rng).ok);
  assert.equal(samples, 0);
  const publicState = rivalPublicState(state);
  assert.equal(publicState.participants.player.hand[0].instanceId, robe.instanceId);
  const { battle } = publicState.equipmentDecision;
  assert.equal(battle.invader.equipment, undefined);
  const { equipment } = checkEquipment(publicState.participants.player, invader.cardId, robe.instanceId, cardsById);
  const distribution = combatSetupOutcomes(battle, { invader: equipment });
  assert.equal(distribution.length, 49);
  assert(Math.abs(distribution.reduce((sum, outcome) => sum + outcome.probability, 0) - 1) < 1e-10);
  const random = Math.random;
  try {
    Math.random = () => assert.fail('A Rival forecast must not draw from the live RNG');
    assert.deepEqual(equipmentPlan(publicState, battle, 'defender', cardsById),
      equipmentPlan(publicState, battle, 'defender', cardsById));
  } finally {
    Math.random = random;
  }
  const result = commitEquipment(state, 'rival', state.equipmentDecision, null, cardsById, rng);
  assert(result.ok);
  assert.equal(samples, 2, 'one shared Attack/Health sample for Shade and one for Shade Robe');
  assert.equal(result.encounter.invader.combatAttack, 80);
  assert.equal(result.encounter.invader.exposedBaseHealth + result.encounter.invader.temporaryBonusHealth, 80);
  assert(completeInvasion(state, result.encounter).ok);
  assert(!completeInvasion(state, result.encounter).ok);
  assert.equal(samples, 2);
  assert.deepEqual(player.spent, [robe]);
});
