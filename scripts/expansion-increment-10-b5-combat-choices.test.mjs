import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { deriveEconomy, landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { matchDecks, resolveSelectedDeck } from '../match-deck.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { PROFILE_KEY, createProfile, initializeProfile } from '../profile.js';
import { versionOneFixture } from './legacy-reward-fixture.mjs';
import { buildStandardPackPools, rollStandardPack, STANDARD_PACK_COMPOSITION } from '../profile-store.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, checkInvasion, checkSummon, commitCombatChoice, commitEquipment,
  commitInvasion, completeInvasion, devSkipToVictory, discardCard, endTurn, liquidateShares, payLandingToll,
  previewDebtShareSale, stepMovement, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { deriveShareMarket } from '../shares.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const waves = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-.*\.json$/.test(name));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const catalog = createPlayableCatalog(fixed, {
  ordinary: waves.flatMap(name => validateExpansionCards(read(`../assets/${name}`))),
  rivalOnly: validateRivalOnlyCards(read('../assets/power-crystals-rival-only.json')),
});
const { cardsById } = catalog;
const copy = id => expandRecipe({ [id]: 1 })[0];
const spaceId = 9;
const noRng = () => assert.fail('Unexpected gameplay RNG sample');
const otherSide = side => side === 'player' ? 'rival' : 'player';
const options = { cardsById, rng: noRng };
const ids = Object.freeze({
  rakshasa: 'card_175', pike: 'card_281', mercenary: 'card_16', fireWisp: 'card_94', runeMage: 'card_248',
  flock: 'card_247', vine: 'card_239', oracle: 'card_119', pickpocket: 'card_53', giftImp: 'card_209',
  scrapImp: 'card_204', treefolk: 'card_193', seaMonk: 'card_139', shadeRobe: 'card_311',
  iceBeast: 'card_242', flyingClaw: 'card_31', bloodMidge: 'card_116', doomGem: 'card_279', titheStone: 'card_26', greyCloak: 'card_296',
});

function occupy(state, location, owner, cardId, stats) {
  const { attack, health, maxHealth } = cardsById[cardId];
  return Object.assign(state.territories[location], {
    owner, creature: { instance: copy(cardId), attack, health, maxHealth, ...stats },
  });
}

function status(state, id, cardId, target, actor) {
  const effect = makeStatus(id, cardId, target, actor, state);
  assert(applyStatus(state, effect));
  return effect;
}

function setup(actor, { invaderId = ids.rakshasa, defenderId = ids.runeMage, invaderEquipment, defenderEquipment,
  defenderStats = { attack: 0, health: 5 }, state = createInitialState(), level = 1 } = {}) {
  const invader = state.participants[actor], defender = state.participants[otherSide(actor)];
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { phase: PHASES.LANDING_DECISION, activeParticipant: actor, turnOrder: [actor, defender.id],
    turnIndex: 0, lastLanding: landing, hasRolled: true });
  invader.position = spaceId;
  invader.crystals = defender.crystals = 600;
  occupy(state, 3, actor, ids.mercenary);
  const tile = occupy(state, spaceId, defender.id, defenderId, defenderStats);
  tile.level = level;
  const defending = tile.creature.instance;
  const advancing = copy(invaderId);
  invader.hand.push(advancing);
  const weapon = invaderEquipment && copy(invaderEquipment);
  const armor = defenderEquipment && copy(defenderEquipment);
  if (weapon) invader.hand.push(weapon);
  if (armor) defender.hand.push(armor);
  return { state, landing, invader, defender, advancing, defending, tile, weapon, armor };
}

function invade(fixture) {
  const { state, invader, landing, advancing } = fixture;
  const invasion = commitInvasion(state, invader.id, landing, advancing.instanceId, cardsById);
  assert(invasion.ok, invasion.reason);
}

function equip(fixture, role, rng = noRng) {
  const { state, invader, defender, weapon, armor } = fixture;
  const [participant, item] = role === 'invader' ? [invader, weapon] : [defender, armor];
  const result = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, rng);
  assert(result.ok, result.reason);
  return result.encounter;
}

function commit(fixture, rng = noRng) {
  invade(fixture);
  equip(fixture, 'invader', rng);
  return equip(fixture, 'defender', rng);
}

function finish({ state }, settings = options) {
  const result = completeInvasion(state, state.combatEncounter, settings);
  assert(result.ok, result.reason);
  return result;
}

function decide({ state }, element) {
  const { controller, id } = state.combatChoice;
  const result = commitCombatChoice(state, controller, id, element);
  assert(result.ok, result.reason);
  return result;
}

function victoryEvents(state, cardId) {
  return state.combatResult.record.events.filter(event => event.type === 'victory_effect' && event.sourceCardId === cardId);
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Rakshasa deployment requires an owned Earth territory and pays 70 C for its printed stats`, () => {
    const state = createInitialState();
    const participant = state.participants[actor];
    const creature = copy(ids.rakshasa);
    participant.hand.push(creature);
    participant.crystals = 70;
    participant.position = spaceId;
    Object.assign(state, { phase: PHASES.LANDING, activeParticipant: actor, hasRolled: true });
    const { name, rarity, element, attack, health, maxHealth, costCrystals, forbiddenTerrains, forbiddenEquipment } = cardsById[ids.rakshasa];
    assert.deepEqual([name, rarity, element, attack, health, maxHealth, costCrystals, forbiddenTerrains, forbiddenEquipment],
      ['Rakshasa', 'Rare', 'Earth', 50, 30, 30, 70, [], []]);
    occupy(state, 3, otherSide(actor), ids.mercenary);
    assert.match(checkSummon(state, actor, creature.instanceId, cardsById).reason, /Earth/i);
    occupy(state, 4, actor, ids.mercenary);
    assert.equal(checkSummon(state, actor, creature.instanceId, cardsById).ok, false);
    occupy(state, 3, actor, ids.mercenary);
    occupy(state, 2, otherSide(actor), ids.titheStone);
    const tithe = checkSummon(state, actor, creature.instanceId, cardsById);
    assert.equal(tithe.cost, 140);
    Object.assign(state.territories[2], { owner: null, creature: null });
    const quote = checkSummon(state, actor, creature.instanceId, cardsById);
    assert(quote.ok, quote.reason);
    assert.equal(quote.cost, 70);
    assert(summonCreature(state, actor, creature.instanceId, cardsById, [], quote).ok);
    assert.equal(participant.crystals, 0);
    assert.deepEqual(state.territories[spaceId].creature, { instance: creature, attack: 50, health: 30, maxHealth: 30 });

    const battle = setup(actor);
    occupy(battle.state, 3, battle.defender.id, ids.mercenary);
    assert.match(checkInvasion(battle.state, actor, battle.advancing.instanceId, cardsById).reason, /Earth/i);
    occupy(battle.state, 3, actor, ids.mercenary);
    assert.equal(checkInvasion(battle.state, actor, battle.advancing.instanceId, cardsById).cost, 70);
  });

  test(`${actor} Rakshasa destroys units from the unique largest opposing quantity without compensation`, () => {
    const fixture = setup(actor);
    const { state, invader, defender } = fixture;
    Object.assign(invader.shares, { Fire: 10, Water: 20 });
    Object.assign(defender.shares, { Fire: 7, Water: 8, Earth: 3 });
    state.marketAdjustments = { Fire: 100, Water: -14 };
    commit(fixture);
    const market = deriveShareMarket(state);
    assert(defender.shares.Fire * market.Fire.price > defender.shares.Water * market.Water.price);
    const wallet = defender.crystals;
    const shareValue = deriveEconomy(state).participants[defender.id].shareValue;
    assert(!finish(fixture).awaitingChoice);
    assert.deepEqual(defender.shares, { Fire: 7, Water: 6, Earth: 3, Air: 0 });
    assert.deepEqual(invader.shares, { Fire: 10, Water: 20, Earth: 0, Air: 0 });
    assert.equal(defender.crystals, wallet);
    assert.equal(deriveEconomy(state).participants[defender.id].shareValue, shareValue - 2 * market.Water.price);
    assert.deepEqual(deriveShareMarket(state), market);
    assert.deepEqual(victoryEvents(state, ids.rakshasa).map(({ element, amount }) => [element, amount]), [['Water', 2]]);
    assert(state.log.some(({ text }) => /Rakshasa destroyed 2.*Water shares/i.test(text)));
  });

  test(`${actor} Tithe Pike costs 40 C and adds 20 Attack, with an ordinary weapon restriction and 60 C Tithe cost`, () => {
    const fixture = setup(actor, { invaderId: ids.mercenary, defenderId: ids.fireWisp, invaderEquipment: ids.pike });
    const { state, invader, weapon } = fixture;
    const { name, rarity, itemType, costCrystals } = cardsById[ids.pike];
    assert.deepEqual([name, rarity, itemType, costCrystals], ['Tithe Pike', 'Uncommon', 'Weapon', 40]);
    assert.match(checkEquipment(invader, ids.treefolk, weapon.instanceId, cardsById).reason, /forbidden equipment category/i);
    occupy(state, 2, actor, ids.titheStone);
    assert.equal(checkEquipment(invader, ids.mercenary, weapon.instanceId, cardsById, state).equipment.cost, 60);
    Object.assign(state.territories[2], { owner: null, creature: null });
    const encounter = commit(fixture);
    assert.equal(invader.crystals, 600 - 40 - 40);
    assert.equal(encounter.invader.equipmentAttack, 20);
    const initial = deriveShareMarket(state);
    assert(!finish(fixture).awaitingChoice);
    assert.equal(state.combatResult.fight.strikes[0].attack, 60);
    const changed = deriveShareMarket(state);
    assert.equal(changed.Fire.price, Math.floor(initial.Fire.price / 2));
    assert.equal(changed.Air.price, initial.Air.price);
    assert.equal(victoryEvents(state, ids.pike).length, 1);
    assert.equal(invader.spent.filter(item => item === weapon).length, 1);
  });
}

for (const [elements, chosen] of [
  [['Fire', 'Water'], 'Water'],
  [['Fire', 'Water', 'Earth'], 'Earth'],
  [['Fire', 'Water', 'Earth', 'Air'], 'Air'],
]) {
  test(`Rakshasa suspends for a ${elements.length}-way maximum and commits only the selected element`, () => {
    const fixture = setup('player');
    const { state, defender, defending } = fixture;
    for (const element of elements) defender.shares[element] = 10;
    defender.shares.Air ||= 2;
    const before = { ...defender.shares };
    commit(fixture);
    assert(finish(fixture).awaitingChoice);
    const choice = state.combatChoice;
    assert.equal(state.phase, PHASES.COMBAT_CHOICE);
    assert.deepEqual([choice.kind, choice.controller, choice.sourceCardId], ['share-loss', 'player', ids.rakshasa]);
    assert.deepEqual(choice.defeated, { cardId: ids.runeMage, permanentCardId: ids.runeMage,
      instanceId: defending.instanceId, affinities: ['Fire', 'Water'] });
    assert.deepEqual(choice.options.map(({ id, element, quantity, amount }) => [id, element, quantity, amount]),
      elements.map(element => [element, element, 10, 3]));
    assert.deepEqual(defender.shares, before);
    assert(!decide(fixture, chosen).awaitingChoice);
    assert.deepEqual(defender.shares, { ...before, [chosen]: 7 });
    assert.equal(state.combatChoice, null);
    assert.equal(state.battleHistory.length, 1);
    assert.equal(state.destructionHistory.filter(death => death.instance === defending).length, 1);
  });
}

test('Rakshasa resolves empty holdings directly and still targets positive ties that round to zero', () => {
  for (const holdings of [{}, { Fire: 3 }, { Fire: 3, Water: 3 }]) {
    const fixture = setup('player');
    const { state, defender } = fixture;
    Object.assign(defender.shares, holdings);
    const before = { ...defender.shares };
    const wallet = defender.crystals;
    commit(fixture);
    const opened = finish(fixture);
    assert.equal(Boolean(opened.awaitingChoice), Boolean(holdings.Water));
    if (opened.awaitingChoice) {
      assert.deepEqual(state.combatChoice.options.map(({ element, amount }) => [element, amount]), [['Fire', 0], ['Water', 0]]);
      decide(fixture, 'Water');
    }
    assert.deepEqual(defender.shares, before);
    assert.equal(defender.crystals, wallet);
    assert.equal(victoryEvents(state, ids.rakshasa).length, Number(Boolean(holdings.Fire)));
  }
});

test('Tithe Pike halves only the selected defeated affinity, rounds down, respects the floor and revalues both holdings', () => {
  const fixture = setup('player', { invaderId: ids.mercenary, invaderEquipment: ids.pike });
  const { state, invader, defender, defending } = fixture;
  Object.assign(invader.shares, { Fire: 6, Water: 4 });
  Object.assign(defender.shares, { Fire: 4, Water: 2 });
  state.marketAdjustments = { Fire: 2, Water: -20 };
  const market = deriveShareMarket(state);
  commit(fixture);
  const wallets = [invader.crystals, defender.crystals];
  const oldValue = deriveEconomy(state).participants;
  assert(finish(fixture).awaitingChoice);
  const choice = state.combatChoice;
  assert.deepEqual([choice.kind, choice.sourceCardId, choice.defeated.instanceId], ['share-price', ids.pike, defending.instanceId]);
  assert.deepEqual(choice.options.map(({ element, price, priceAfter }) => [element, price, priceAfter]),
    [['Fire', 17, 8], ['Water', 1, 1]]);
  decide(fixture, 'Fire');
  const after = deriveShareMarket(state);
  assert.deepEqual([after.Fire.price, after.Water.price, after.Earth.price, after.Air.price], [8, 1, market.Earth.price, market.Air.price]);
  assert.deepEqual([invader.crystals, defender.crystals], wallets);
  assert.deepEqual([invader.shares.Fire, defender.shares.Fire], [6, 4]);
  const newValue = deriveEconomy(state).participants;
  assert.equal(newValue.player.shareValue, oldValue.player.shareValue - 9 * 6);
  assert.equal(newValue.rival.shareValue, oldValue.rival.shareValue - 9 * 4);
  assert.equal(victoryEvents(state, ids.pike).length, 1);
  assert(state.log.some(({ text }) => /Tithe Pike.*Fire/i.test(text)));
});

test('Tithe Pike does not invent an affinity for a defeated Neutral creature', () => {
  const fixture = setup('rival', { invaderId: ids.fireWisp, defenderId: ids.mercenary, invaderEquipment: ids.pike });
  const market = deriveShareMarket(fixture.state);
  commit(fixture);
  assert(!finish(fixture).awaitingChoice);
  assert.deepEqual(deriveShareMarket(fixture.state), market);
  assert.deepEqual(victoryEvents(fixture.state, ids.pike), []);
});

test('Selecting a price already at the floor records the choice and preserves all prices', () => {
  const fixture = setup('rival', { invaderId: ids.mercenary, invaderEquipment: ids.pike });
  const { state } = fixture;
  state.marketAdjustments = { Water: -14 };
  const market = deriveShareMarket(state);
  assert.equal(market.Water.price, 1);
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  decide(fixture, 'Water');
  assert.deepEqual(deriveShareMarket(state), market);
  assert.deepEqual(victoryEvents(state, ids.pike).map(({ element, price, priceAfter }) => [element, price, priceAfter]),
    [['Water', 1, 1]]);
});

test('A defeated Grey Cloak wearer supplies its Neutral combat affinity and original creature identity', () => {
  const fixture = setup('player', { invaderEquipment: ids.pike, defenderEquipment: ids.greyCloak });
  const { state, defender, defending } = fixture;
  Object.assign(defender.shares, { Fire: 10, Water: 10 });
  const market = deriveShareMarket(state);
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  const choice = state.combatChoice;
  assert.equal(choice.sourceCardId, ids.rakshasa);
  assert.deepEqual(choice.defeated, { cardId: ids.runeMage, permanentCardId: ids.runeMage,
    instanceId: defending.instanceId, affinities: ['Neutral'] });
  assert(!decide(fixture, 'Water').awaitingChoice);
  assert.deepEqual(deriveShareMarket(state), market);
  assert.deepEqual(victoryEvents(state, ids.pike), []);
  assert.equal(state.destructionHistory[0].instance, defending);
});

test('An earlier Crystal Guard award is committed before the Pike choice and repriced exactly once', () => {
  const fixture = setup('player', { invaderId: 'card_47', defenderId: ids.flock, invaderEquipment: ids.pike });
  const { state, invader, defender } = fixture;
  defender.shares.Air = 2;
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  assert.equal(invader.shares.Air, 5);
  assert.equal(state.combatChoice.sourceCardId, ids.pike);
  assert.equal(deriveEconomy(state).participants[invader.id].shareValue, 75);
  decide(fixture, 'Air');
  const economy = deriveEconomy(state);
  assert.equal(invader.shares.Air, 5);
  assert.equal(economy.participants[invader.id].shareValue, 35);
  assert.equal(economy.participants[defender.id].shareValue, 14);
  assert.deepEqual(state.combatResult.record.events.filter(event => event.type === 'victory_effect')
    .map(event => event.effect), ['share-grant', 'share-price']);
});

test('Victory Coin remains queued until Rakshasa resolves its earlier creature choice', () => {
  const fixture = setup('rival', { invaderEquipment: 'card_263' });
  const { state, invader, defender } = fixture;
  Object.assign(defender.shares, { Fire: 10, Air: 10 });
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  assert.equal(invader.shares.Air, 0);
  assert.equal(state.combatChoice.sourceCardId, ids.rakshasa);
  decide(fixture, 'Air');
  assert.deepEqual([invader.shares.Air, defender.shares.Air], [10, 7]);
  assert.deepEqual(state.combatResult.record.events.filter(event => event.type === 'victory_effect')
    .map(event => event.effect), ['share-loss', 'share-grant']);
});

test('Sequential choices preserve the sampled setup, earlier death and later equipment settlement', () => {
  const fixture = setup('player', { invaderEquipment: ids.pike, defenderEquipment: ids.shadeRobe, level: 2 });
  const { state, invader, defender, tile, landing, advancing, defending, weapon, armor } = fixture;
  Object.assign(defender.shares, { Fire: 10, Water: 10 });
  status(state, 'bounty', 'card_394', invader.id, invader.id);
  let samples = 0;
  const rng = () => { assert.equal(++samples, 1); return 0; };
  const settings = { cardsById, rng };
  const encounter = commit(fixture, rng);
  const paid = [invader.crystals, defender.crystals];
  assert.deepEqual(paid, [490, 560]);
  assert(finish(fixture, settings).awaitingChoice);
  const first = state.combatChoice;
  assert.equal(first.kind, 'share-loss');
  assert.equal(tile.level, 2);
  assert.equal(tile.creature.instance, defending);
  assert.equal(state.combatResult, null);
  assert.equal(state.battleHistory.length, 0);
  assert.equal(state.destructionHistory.filter(death => death.instance === defending).length, 1);
  assert.equal(payLandingToll(state, invader.id, landing, settings).ok, false);
  assert.equal(endTurn(state, invader.id, settings).ok, false);
  assert.equal(devSkipToVictory(state).ok, false);
  const route = { participant: invader.id, path: [10], index: 0 };
  state.movement = route;
  assert.equal(stepMovement(state).ok, false);
  assert.equal(route.index, 0);
  state.movement = null;
  assert.equal(completeInvasion(state, encounter, settings).ok, false);
  assert.equal(acknowledgeCombat(state, state.combatResult), false);
  for (const [actor, id, optionId] of [
    [defender.id, first.id, 'Fire'], [invader.id, `${first.id}:other`, 'Fire'], [invader.id, first.id, 'Earth'],
    [invader.id, first.id, null],
  ]) {
    assert.equal(commitCombatChoice(state, actor, id, optionId).ok, false);
    assert.strictEqual(state.combatChoice, first);
    assert.deepEqual([defender.shares.Fire, defender.shares.Water], [10, 10]);
  }
  const market = deriveShareMarket(state);
  assert(decide(fixture, 'Fire').awaitingChoice);
  const second = state.combatChoice;
  assert.equal(second.kind, 'share-price');
  assert.equal(second.battleId, first.battleId);
  assert.notEqual(second.id, first.id);
  assert(second.eventIndex > first.eventIndex);
  assert.deepEqual([defender.shares.Fire, defender.shares.Water], [7, 10]);
  assert.deepEqual(deriveShareMarket(state), market);
  assert.equal(commitCombatChoice(state, invader.id, first.id, 'Water').ok, false);
  assert(!decide(fixture, 'Water').awaitingChoice);
  assert.equal(commitCombatChoice(state, invader.id, second.id, 'Fire').ok, false);
  assert.equal(completeInvasion(state, encounter, settings).ok, false);
  assert.equal(samples, 1);
  const { record, fight } = state.combatResult;
  assert.equal(fight.strikes.length, 1);
  assert.equal(state.battleHistory.length, 1);
  assert.deepEqual(record.events.filter(e => ['death_checkpoint', 'timed_bounty', 'victory_effect'].includes(e.type))
    .map(e => e.sourceCardId ?? e.type), ['death_checkpoint', 'timed_bounty', ids.rakshasa, ids.pike]);
  assert.equal(state.destructionCount, 1);
  assert.equal(invader.crystals, paid[0] + 200);
  assert.equal(defender.crystals, paid[1]);
  assert.equal(invader.spent.filter(card => card === weapon).length, 1);
  assert.equal(defender.spent.filter(card => card === armor).length, 1);
  assert.deepEqual([tile.owner, tile.level, tile.creature.instance, tile.creature.health], [invader.id, 2, advancing, 30]);
  assert.equal(record.events.filter(event => event.type === 'landing_toll').length, 0);
  assert(acknowledgeCombat(state, state.combatResult));
  assert.equal(state.combatResult, null);
});

test('A stale authoritative quote cannot silently substitute a different maximum', () => {
  const fixture = setup('player');
  const { state, invader, defender } = fixture;
  Object.assign(defender.shares, { Fire: 10, Water: 10 });
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  const pending = state.combatChoice;
  const { id } = pending;
  state.combatChoice = { ...pending };
  assert.equal(commitCombatChoice(state, invader.id, id, 'Fire').ok, false);
  assert.deepEqual([defender.shares.Fire, defender.shares.Water], [10, 10]);
  state.combatChoice = pending;
  defender.shares.Water = 11;
  assert.equal(commitCombatChoice(state, invader.id, id, 'Fire').ok, false);
  assert.deepEqual([defender.shares.Fire, defender.shares.Water], [10, 11]);
  assert.equal(state.combatResult, null);
});

test('A lethal Hit samples and destroys the original hand target once before a Pike choice', () => {
  const fixture = setup('player', { invaderId: ids.bloodMidge, invaderEquipment: ids.pike });
  const { state, defender } = fixture;
  const [first, second] = expandRecipe({ card_16: 2 });
  defender.hand.push(first, second);
  commit(fixture);
  let samples = 0;
  const settings = { cardsById, rng: () => { assert.equal(++samples, 1); return 0.75; } };
  assert(finish(fixture, settings).awaitingChoice);
  assert.deepEqual(defender.hand, [first]);
  assert(defender.spent.includes(second));
  decide(fixture, 'Fire');
  assert.equal(samples, 1);
  const { record } = state.combatResult;
  assert.deepEqual(record.events.filter(event => event.type === 'hit_effect').map(({ effect, instanceId }) => [effect, instanceId]),
    [['destroy-hand-card', second.instanceId]]);
  assert.equal(defender.spent.filter(card => card === second).length, 1);
  assert.equal(record.events.filter(event => event.type === 'strike').length, 1);
});

test('Defeated off-turn Oracle resolves its overflow discard before opening the next combat choice', () => {
  const fixture = setup('player', { defenderId: ids.oracle, invaderEquipment: ids.pike });
  const { state, invader, defender, defending, tile } = fixture;
  defender.hand = expandRecipe({ card_16: HAND_LIMIT });
  const drawn = copy('card_18');
  defender.drawPile = [drawn];
  Object.assign(defender.shares, { Fire: 10, Water: 10 });
  status(state, 'bounty', 'card_394', invader.id, invader.id);
  const encounter = commit(fixture);
  const wallet = invader.crystals;
  assert(finish(fixture).awaitingDiscard);
  assert(defender.hand.includes(drawn));
  assert.equal(defender.drawPile.length, 0);
  assert.equal(state.combatChoice, null);
  assert.deepEqual([state.pendingDiscard.actor, state.pendingDiscard.drawId, state.pendingDiscard.resumePhase],
    [defender.id, drawn.instanceId, PHASES.COMBAT]);
  assert.equal(tile.creature.instance, defending);
  assert.equal(state.battleHistory.length, 0);
  assert.equal(completeInvasion(state, encounter, options).ok, false);
  assert.equal(discardCard(state, invader.id, drawn.instanceId, drawn.instanceId).ok, false);
  assert(discardCard(state, defender.id, drawn.instanceId, drawn.instanceId).ok);
  assert(finish(fixture).awaitingChoice);
  assert(!decide(fixture, 'Fire').awaitingDiscard);
  assert.equal(defender.hand.length, HAND_LIMIT);
  assert.equal(defender.spent.filter(card => card === drawn).length, 1);
  assert.equal(invader.crystals, wallet + 200);
  assert.equal(state.combatResult.record.events.filter(event => event.type === 'timed_bounty').length, 1);
  assert.equal(state.combatResult.record.events.filter(event => event.type === 'defeat_effect' && event.effect === 'draw').length, 1);
  assert.equal(victoryEvents(state, ids.pike).length, 1);
});

for (const [operation, conqueror, defeated, holderWins] of [
  ['steal', ids.pickpocket, ids.runeMage, false],
  ['gift', ids.mercenary, ids.giftImp, true],
]) {
  test(`Tithe Pike's current wearer wins after ${operation} while the original controller pays once`, () => {
    const fixture = holderWins
      ? setup('player', { invaderId: defeated, defenderId: conqueror, invaderEquipment: ids.pike, defenderStats: { attack: 100, health: 100, maxHealth: 100 } })
      : setup('rival', { invaderId: conqueror, defenderId: defeated, defenderEquipment: ids.pike });
    const { state, invader, defender, weapon, armor } = fixture;
    const holder = holderWins ? defender : invader;
    const original = holderWins ? invader : defender;
    const item = weapon ?? armor;
    if (holderWins) occupy(state, 4, invader.id, ids.mercenary);
    const encounter = commit(fixture);
    const wearRole = holderWins ? 'defender' : 'invader';
    assert.equal(encounter[wearRole].equipment.instance, item);
    assert.equal(encounter.equipmentEvents.find(event => event.operation === operation).outcome, 'transferred');
    assert.equal(original.crystals, 600 - 40 - (holderWins ? cardsById[defeated].costCrystals : 0));
    assert.equal(holder.crystals, 600 - (holderWins ? 0 : cardsById[conqueror].costCrystals));
    const market = deriveShareMarket(state);
    const result = finish(fixture);
    if (holderWins) {
      assert(!result.awaitingChoice);
      assert.equal(deriveShareMarket(state).Air.price, Math.floor(market.Air.price / 2));
    } else {
      assert(result.awaitingChoice);
      assert.equal(state.combatChoice.controller, holder.id);
      assert.equal(state.combatChoice.sourceInstanceId, item.instanceId);
      decide(fixture, 'Fire');
      assert.equal(deriveShareMarket(state).Fire.price, Math.floor(market.Fire.price / 2));
    }
    assert.equal(victoryEvents(state, ids.pike).length, 1);
    assert.equal(holder.spent.filter(card => card === item).length, 1);
    assert.equal(original.spent.filter(card => card === item).length, 0);
  });
}

test('Destroyed Pike cannot affect the market after its original wearer wins', () => {
  const fixture = setup('player', { invaderEquipment: ids.pike, defenderId: ids.scrapImp });
  const { state, invader, weapon } = fixture;
  const market = deriveShareMarket(state);
  const encounter = commit(fixture);
  assert.equal(encounter.invader.equipment, null);
  assert.equal(invader.spent.filter(card => card === weapon).length, 1);
  assert(!finish(fixture).awaitingChoice);
  assert.equal(state.combatResult.outcome, 'captured');
  assert.deepEqual(deriveShareMarket(state), market);
  assert.deepEqual(victoryEvents(state, ids.pike), []);
  assert.equal(invader.spent.filter(card => card === weapon).length, 1);
});

test('Effect-free Bare Knuckles and Sea Monk suppress both victory effects, while paid equipment still settles', () => {
  for (const source of ['bare-knuckles', 'sea-monk']) {
    const fixture = setup('player', { invaderEquipment: ids.pike, ...(source === 'sea-monk' && { defenderId: ids.seaMonk }) });
    const { state, invader, defender, weapon } = fixture;
    Object.assign(defender.shares, { Fire: 10, Water: 10 });
    if (source === 'bare-knuckles') status(state, source, 'card_371', spaceId, defender.id);
    const market = deriveShareMarket(state);
    commit(fixture);
    assert.equal(invader.crystals, 490);
    assert(!finish(fixture).awaitingChoice);
    assert.equal(state.combatResult.outcome, 'captured');
    assert.equal(state.combatResult.fight.strikes[0].attack, 50);
    assert.deepEqual(victoryEvents(state, ids.rakshasa), []);
    assert.deepEqual(victoryEvents(state, ids.pike), []);
    assert.deepEqual([defender.shares.Fire, defender.shares.Water], [10, 10]);
    assert.deepEqual(deriveShareMarket(state), market);
    assert.equal(invader.spent.filter(card => card === weapon).length, 1);
  }
});

test('A Paralysis Hit suppresses Rakshasa but leaves equipped Pike eligible when Poison later destroys the opponent', () => {
  const fixture = setup('player', { invaderEquipment: ids.pike, defenderId: ids.flock, defenderEquipment: ids.flyingClaw,
    defenderStats: { attack: 0, health: 70, maxHealth: 100 } });
  const { state, invader, defender } = fixture;
  Object.assign(defender.shares, { Fire: 10, Water: 10 });
  status(state, 'poison', 'card_422', spaceId, invader.id);
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  assert.equal(state.combatChoice.sourceCardId, ids.pike);
  assert.deepEqual(new Set(state.combatChoice.options.map(option => option.element)), new Set(['Water', 'Air']));
  decide(fixture, 'Water');
  const { record, fight } = state.combatResult;
  assert.equal(fight.invader.combatStatus.id, 'paralysis');
  assert.deepEqual([defender.shares.Fire, defender.shares.Water], [10, 10]);
  assert.deepEqual(victoryEvents(state, ids.rakshasa), []);
  assert.equal(victoryEvents(state, ids.pike).length, 1);
  assert.deepEqual(record.events.filter(event => ['hit_effect', 'poison', 'death_checkpoint', 'victory_effect'].includes(event.type))
    .map(event => event.type), ['hit_effect', 'poison', 'death_checkpoint', 'victory_effect']);
});

test('Reflection can trigger a dual-affinity Pike victory for the off-turn holder', () => {
  const fixture = setup('player', { invaderId: ids.flock, defenderId: ids.iceBeast, defenderEquipment: ids.pike,
    defenderStats: { attack: 0, health: 30, maxHealth: 30 } });
  const { state, invader, defender, advancing } = fixture;
  status(state, 'bounty', 'card_394', defender.id, defender.id);
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  assert.equal(state.combatChoice.controller, defender.id);
  assert.equal(state.combatChoice.defeated.instanceId, advancing.instanceId);
  assert.equal(state.activeParticipant, invader.id);
  decide(fixture, 'Air');
  const { fight, record } = state.combatResult;
  assert.equal(fight.strikes.length, 1);
  assert(fight.strikes[0].reflected.defeated);
  assert.equal(state.destructionHistory[0].source.kind, 'combat-reflection');
  assert.equal(state.destructionHistory[0].source.actor, defender.id);
  assert.equal(record.events.filter(event => event.type === 'timed_bounty').length, 1);
  assert.equal(record.events.filter(event => event.type === 'landing_toll').length, 1);
});

test('Lethal Confusion recoil opens the opponent’s Pike choice with self-attributed death and no Bounty', () => {
  const fixture = setup('player', { invaderId: ids.mercenary, invaderEquipment: ids.pike, defenderId: 'card_243',
    defenderStats: { attack: 20, health: 5 } });
  const { state, invader, defender, defending } = fixture;
  status(state, 'confusion', 'card_226', spaceId, invader.id);
  status(state, 'bounty', 'card_394', invader.id, invader.id);
  commit(fixture);
  const wallet = invader.crystals;
  const market = deriveShareMarket(state);
  assert(finish(fixture).awaitingChoice);
  const choice = state.combatChoice;
  assert.deepEqual([choice.controller, choice.sourceCardId, choice.defeated.instanceId],
    [invader.id, ids.pike, defending.instanceId]);
  assert.deepEqual(choice.options.map(option => option.element), ['Earth', 'Air']);
  assert.equal(invader.crystals, wallet);
  decide(fixture, 'Earth');
  const { fight, record, outcome } = state.combatResult;
  const [strike] = fight.strikes;
  assert.equal(fight.strikes.length, 1);
  assert.deepEqual([strike.role, strike.dealt, strike.recoil.dealt, strike.recoil.defeated], ['defender', 20, 5, true]);
  assert.equal(outcome, 'captured');
  assert.equal(state.destructionHistory.length, 1);
  const [death] = state.destructionHistory;
  assert.deepEqual([death.instance, death.source.kind, death.source.actor, death.source.appliedBy],
    [defending, 'combat-recoil', defender.id, invader.id]);
  assert.equal(victoryEvents(state, ids.pike).length, 1);
  assert.equal(deriveShareMarket(state).Earth.price, Math.floor(market.Earth.price / 2));
  assert.equal(record.events.filter(event => event.type === 'timed_bounty').length, 0);
  assert.equal(invader.crystals, wallet);
});

test('A simultaneous Doom Gem checkpoint confirms both deaths without opening an ineligible victory choice', () => {
  const fixture = setup('player', { invaderId: ids.vine, defenderId: ids.rakshasa, invaderEquipment: ids.doomGem,
    defenderEquipment: ids.pike, defenderStats: { attack: 0, health: 90, maxHealth: 90 } });
  const { state, invader } = fixture;
  Object.assign(invader.shares, { Fire: 10, Water: 10 });
  const encounter = commit(fixture);
  state.combatEncounter = { ...encounter, invader: { ...encounter.invader,
    combatAttack: 0, exposedBaseHealth: 21 } };
  assert(!finish(fixture).awaitingChoice);
  assert.equal(state.combatResult.outcome, 'vacant');
  assert.deepEqual(state.combatResult.fight.defeats.map(death => death.role), ['invader', 'defender']);
  assert.deepEqual(victoryEvents(state, ids.rakshasa), []);
  assert.deepEqual(victoryEvents(state, ids.pike), []);
});

test('A surviving Rakshasa can resolve both choices before a later armed Death Sentence leaves the land vacant', () => {
  const fixture = setup('rival', { invaderId: ids.flock, defenderId: ids.rakshasa, defenderEquipment: ids.pike,
    defenderStats: { attack: 50, health: 100, maxHealth: 100 }, level: 3 });
  const { state, invader, defender, tile } = fixture;
  Object.assign(invader.shares, { Fire: 10, Earth: 10 });
  status(state, 'death-sentence', 'card_270', spaceId, invader.id);
  commit(fixture);
  assert(finish(fixture).awaitingChoice);
  assert(decide(fixture, 'Earth').awaitingChoice);
  decide(fixture, 'Water');
  const { record, outcome } = state.combatResult;
  assert.equal(outcome, 'vacant');
  assert.equal(tile.owner, null);
  assert.equal(tile.creature, null);
  assert.equal(tile.level, 1);
  assert.deepEqual(record.events.filter(event => ['death_checkpoint', 'victory_effect', 'death_sentence'].includes(event.type))
    .map(event => event.type), ['death_checkpoint', 'victory_effect', 'victory_effect', 'death_sentence', 'death_checkpoint']);
  assert.deepEqual(state.destructionHistory.map(death => death.controller), [invader.id, defender.id]);
});

test('A late Pike choice uses the level already raised on the reserved territory', () => {
  const fixture = setup('player', { defenderId: ids.flock, invaderEquipment: ids.pike, defenderEquipment: 'card_306',
    defenderStats: { attack: 0, health: 100, maxHealth: 100 } });
  const { state, invader, tile, defending } = fixture;
  status(state, 'death-sentence', 'card_270', spaceId, invader.id);
  commit(fixture);
  assert.equal(deriveShareMarket(state).Air.price, 15);
  assert(finish(fixture).awaitingChoice);
  assert.equal(tile.level, 1);
  assert.equal(tile.creature.instance, defending);
  const air = state.combatChoice.options.find(option => option.element === 'Air');
  assert.deepEqual([state.combatChoice.level, air.price, air.priceAfter], [2, 16, 8]);
  decide(fixture, 'Air');
  assert.equal(tile.owner, invader.id);
  assert.equal(tile.level, 2);
  assert.equal(deriveShareMarket(state).Air.price, 8);
  assert.deepEqual(state.combatResult.record.events.filter(event => ['after_combat', 'death_checkpoint', 'victory_effect'].includes(event.type))
    .map(event => event.type), ['after_combat', 'death_checkpoint', 'victory_effect']);
});

test('A defending Rakshasa and Pike affect liquidation assets while preserving the earlier frozen fee and one toll', () => {
  const fixture = setup('player', { invaderId: ids.flock, defenderId: ids.rakshasa, defenderEquipment: ids.pike,
    defenderStats: { attack: 50, health: 100, maxHealth: 100 }, level: 2 });
  const { state, invader, defender, tile, landing, armor } = fixture;
  invader.crystals = cardsById[ids.flock].costCrystals;
  Object.assign(invader.shares, { Fire: 10, Water: 10, Earth: 1 });
  const encounter = commit(fixture);
  const toll = landingToll(state, invader.id, spaceId);
  const wallet = defender.crystals;
  const poison = makeStatus('poison', 'card_422', spaceId, defender.id, state);
  // A paid response followed by a later status death is possible in the same fight.
  // The synthetic prepared source isolates the paid amount from all other costs.
  state.combatEncounter = { ...encounter, invader: { ...encounter.invader, exposedBaseHealth: 10, combatStatus: poison,
    paidImmunity: { costPerPoint: 2, source: { name: 'Paid protection fixture', cardId: 'card_450', controller: invader.id } } } };
  assert(finish(fixture).awaitingChoice);
  const { id } = state.combatChoice;
  assert.equal(state.combatChoice.controller, defender.id);
  assert.equal(state.activeParticipant, invader.id);
  assert.equal(tile.owner, defender.id);
  assert(decide(fixture, 'Water').awaitingChoice);
  const result = decide(fixture, 'Water');
  assert(result.blocked);
  assert.equal(state.combatResult.outcome, 'defended');
  const [fee] = state.combatResult.fight.obligations;
  assert.deepEqual([fee.kind, fee.debtor, fee.amount], ['combat-immunity', invader.id, 140]);
  assert.deepEqual([state.tollObligation.amount, state.tollObligation.remaining], [140, 140]);
  assert.deepEqual(state.pendingObligations.map(obligation => [obligation.kind, obligation.amount]), [['toll', toll]]);
  assert.equal(previewDebtShareSale(state, invader.id, 'Water', 7).ok, false);
  assert.equal(invader.crystals, 0);
  assert.equal(defender.crystals, wallet);
  assert.equal(state.combatResult.record.events.filter(event => event.type === 'landing_toll').length, 1);
  assert.equal(state.combatResult.record.events.find(event => event.type === 'landing_toll').amount, toll);
  assert(acknowledgeCombat(state, state.combatResult));
  assert.equal(previewDebtShareSale(state, invader.id, 'Water', 8).ok, false);
  const sale = previewDebtShareSale(state, invader.id, 'Water', 7);
  assert(sale.ok, sale.reason);
  assert.deepEqual([sale.price, sale.proceeds, sale.remaining], [7, 49, 91]);
  assert(liquidateShares(state, invader.id, sale, options).ok);
  assert.equal(state.tollObligation.amount, 140);
  assert.equal(state.tollObligation.remaining, 91);
  assert.equal(liquidateShares(state, invader.id, sale, options).ok, false);
  const fire = previewDebtShareSale(state, invader.id, 'Fire', 10);
  assert(fire.ok, fire.reason);
  assert.equal(fire.proceeds, 150);
  assert(liquidateShares(state, invader.id, fire, options).blocked);
  assert.deepEqual([state.tollObligation.amount, state.tollObligation.remaining], [toll, 1]);
  const earth = previewDebtShareSale(state, invader.id, 'Earth', 1);
  assert(earth.ok, earth.reason);
  assert(liquidateShares(state, invader.id, earth, options).ok);
  assert.equal(defender.crystals, wallet + toll);
  assert.equal(payLandingToll(state, invader.id, landing, options).ok, false);
  assert.equal(defender.spent.filter(card => card === armor).length, 1);
  assert.equal(state.battleHistory.length, 1);
});

test('A surviving Centaur Archer returns its exact Pike copy after the victory choice', () => {
  const fixture = setup('player', { invaderId: 'card_196', invaderEquipment: ids.pike });
  const { state, invader, weapon } = fixture;
  const saved = copy(ids.mercenary);
  invader.drawPile = [saved];
  let samples = 0;
  const settings = { cardsById, rng: () => { assert.equal(++samples, 1); return 0.8; } };
  commit(fixture, settings.rng);
  assert(finish(fixture, settings).awaitingChoice);
  assert.equal(samples, 0);
  assert.deepEqual(invader.drawPile, [saved]);
  decide(fixture, 'Water');
  assert.equal(samples, 1);
  assert.deepEqual(invader.drawPile, [saved, weapon]);
  assert(!invader.spent.includes(weapon));
  assert.deepEqual(state.combatResult.equipmentReturns.map(({ instanceId, to }) => [instanceId, to]), [[weapon.instanceId, 'deck']]);
});

function sessionFixture(t, actor, battle) {
  const queued = [];
  const prompts = [];
  let state, samples = 0;
  const game = createSession({ cardsById, rng: () => { assert.equal(++samples, 1); return 0; },
    render(next) {
      state = next;
      if (next.combatChoice && !prompts.includes(next.combatChoice)) prompts.push(next.combatChoice);
    },
    schedule(callback) { queued.push(callback); },
  });
  t.after(() => game.stop());
  game.start();
  const fixture = setup(actor, { ...battle, state });
  return { ...fixture, game, prompts, flush() {
    for (let remaining = 12; queued.length; remaining--) {
      assert(remaining > 0, 'Combat continuation did not finish');
      const next = queued.shift();
      next();
      next();
    }
  } };
}

test('Session holds for a human defender on Rival’s turn and keeps manual Continue separate', t => {
  const fixture = sessionFixture(t, 'rival', { invaderId: ids.flock, defenderId: ids.rakshasa, defenderEquipment: ids.pike,
    defenderStats: { attack: 50, health: 100, maxHealth: 100 } });
  const { state, game, invader, armor, prompts, tile } = fixture;
  Object.assign(invader.shares, { Fire: 10, Earth: 10 });
  invade(fixture);
  equip(fixture, 'invader');
  assert(game.chooseEquipment(state.equipmentDecision, armor.instanceId));
  fixture.flush();
  const first = state.combatChoice;
  assert.equal(first.controller, 'player');
  assert.equal(state.activeParticipant, 'rival');
  assert.deepEqual(prompts, [first]);
  assert.equal(game.roll(), false);
  assert.equal(game.end(), false);
  assert.equal(game.continueCombat(state.combatResult), false);
  assert.equal(game.chooseCombatOption(first.id, null), false);
  assert(game.pauseForMenu());
  assert(game.resumeFromMenu());
  fixture.flush();
  assert.strictEqual(state.combatChoice, first);
  assert.deepEqual([invader.shares.Fire, invader.shares.Earth], [10, 10]);
  assert(game.chooseCombatOption(first.id, 'Earth'));
  fixture.flush();
  const second = state.combatChoice;
  assert.equal(second.controller, 'player');
  assert.equal(second.sourceCardId, ids.pike);
  assert.deepEqual(prompts, [first, second]);
  assert.equal(game.chooseCombatOption(first.id, 'Fire'), false);
  assert(game.chooseCombatOption(second.id, 'Water'));
  fixture.flush();
  assert.equal(state.combatChoice, null);
  assert.deepEqual([invader.shares.Fire, invader.shares.Earth], [10, 7]);
  assert.equal(tile.owner, 'player');
  const result = state.combatResult;
  assert(result);
  assert.equal(state.battleHistory.length, 1);
  assert(game.continueCombat(result));
  assert.equal(game.continueCombat(result), false);
  assert.equal(game.chooseCombatOption(second.id, 'Fire'), false);
  assert.equal(state.combatResult, null);
});

for (const actor of ['player', 'rival']) {
  test(`Session resolves Rival’s mandatory share decision during the ${actor} turn without a Player submission`, t => {
    const rivalDefends = actor === 'player';
    const battle = rivalDefends
      ? { invaderId: ids.flock, defenderId: ids.rakshasa, defenderStats: { attack: 50, health: 100, maxHealth: 100 } }
      : { invaderId: ids.rakshasa, defenderId: ids.runeMage, invaderEquipment: ids.pike };
    const fixture = sessionFixture(t, actor, battle);
    const { state, game, prompts } = fixture;
    Object.assign(state.participants.player.shares, { Fire: 10, Earth: 10 });
    state.marketAdjustments = { Fire: 100 };
    invade(fixture);
    if (rivalDefends) assert(game.chooseEquipment(state.equipmentDecision, null));
    else {
      equip(fixture, 'invader');
      assert(game.chooseEquipment(state.equipmentDecision, null));
    }
    fixture.flush();
    assert.equal(state.combatChoice, null);
    assert.equal(state.activeParticipant, actor);
    assert.equal(state.battleHistory.length, 1);
    assert.deepEqual([state.participants.player.shares.Fire, state.participants.player.shares.Earth], [7, 10]);
    assert.equal(victoryEvents(state, ids.rakshasa).length, 1);
    assert.equal(victoryEvents(state, ids.pike).length, rivalDefends ? 0 : 1);
    assert(prompts.every(choice => choice.controller === 'rival'));
  });
}

test('Version 1 saved profiles and both original recipes remain playable with the expanded ordinary pool', () => {
  const starter = fixed.decksById.starter_fire_earth;
  const rival = fixed.decksById.rival_fixed;
  const profile = createProfile(fixed.decksById, 0);
  const recipe = { ...starter.recipe, [ids.rakshasa]: 1, [ids.pike]: 1 };
  delete recipe[ids.mercenary];
  const saved = { ...profile, collection: { ...profile.collection, [ids.rakshasa]: 1, [ids.pike]: 1 },
    selectedDeckId: 'existing-deck', decks: { ...profile.decks, 'existing-deck': { id: 'existing-deck', name: 'Existing Deck',
      cards: recipe } },
    audioSettings: { master: 0.15, music: 0.4, sfx: 0.8, muted: true } };
  let stored = JSON.stringify(versionOneFixture(saved));
  const storage = {
    getItem: key => { assert.equal(key, PROFILE_KEY); return stored; },
    setItem: (key, value) => { assert.equal(key, PROFILE_KEY); stored = value; },
  };
  const loaded = initializeProfile(fixed.decksById, storage);
  assert.equal(loaded.status, 'migrated');
  assert.deepEqual(JSON.parse(stored), loaded.profile);
  assert.deepEqual(versionOneFixture(loaded.profile), versionOneFixture(saved));
  assert.deepEqual([loaded.profile.crystalShards, loaded.profile.packs], [0, []]);
  const selected = resolveSelectedDeck(loaded.profile, catalog.deckCardsById);
  assert(selected.ok, selected.problems.join('\n'));
  const live = matchDecks(fixed.decksById, selected.deck);
  assert.equal(live.starter_fire_earth.savedDeckId, saved.selectedDeckId);
  assert.equal(live.starter_fire_earth.recipe[ids.rakshasa], 1);
  assert.equal(live.starter_fire_earth.recipe[ids.pike], 1);
  assert.strictEqual(live.rival_fixed, rival);
  assert.strictEqual(matchDecks(fixed.decksById).starter_fire_earth, starter);
  for (const { recipe } of [starter, rival]) {
    assert.equal(Object.values(recipe).reduce((sum, copies) => sum + copies, 0), 50);
    assert(!Object.hasOwn(recipe, ids.rakshasa));
    assert(!Object.hasOwn(recipe, ids.pike));
  }
  const pools = buildStandardPackPools(catalog.deckCardsById);
  const rarity = catalog.deckCardsById[ids.rakshasa].rarity;
  const pool = pools[rarity];
  const pick = (pool.indexOf(ids.rakshasa) + 0.5) / pool.length;
  assert.equal(rollStandardPack(pools, () => pick).filter(card => card.cardId === ids.rakshasa).length, STANDARD_PACK_COMPOSITION[rarity]);
  assert(!Object.values(pools).flat().includes('card_240'));
  assert(catalog.rivalOnlyCardIds.includes('card_240'));
});
