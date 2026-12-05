import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatSetupOutcomes, combatTerritory, prepareCombat, resolveCombat } from '../combat.js';
import { landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan, pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { acknowledgeCombat, commitEquipment, commitInvasion, completeInvasion, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefghijk'].flatMap(wave => validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });
const copy = id => expandRecipe({ [id]: 1 })[0];
const spaceId = 3;
const other = actor => actor === 'rival' ? 'player' : 'rival';
const noSample = () => assert.fail('This combat path must not sample randomness');
const drawOptions = { cardsById: cards, rng: noSample };

function occupy(state, actor, cardId, position, element, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  return Object.assign(state.territories[position], { owner: actor, element,
    creature: { instance: copy(cardId), attack, health, maxHealth, ...stats } });
}

function invasionFixture(invaderId, defenderId, { visitor = 'player', attackItems = [], defenseItems = [], defenderStats } = {}) {
  const state = createInitialState();
  const holder = other(visitor);
  const landing = { id: 1, visitor, spaceId };
  Object.assign(state, { activeParticipant: visitor, turnOrder: [visitor, holder], phase: PHASES.LANDING_DECISION, hasRolled: true,
    lastLanding: landing });
  const invader = state.participants[visitor], defender = state.participants[holder];
  invader.position = spaceId;
  invader.crystals = defender.crystals = 500;
  const incursion = copy(invaderId);
  const attackingItems = attackItems.map(copy), defendingItems = defenseItems.map(copy);
  invader.hand = [incursion, ...attackingItems];
  defender.hand = defendingItems;
  const tile = occupy(state, holder, defenderId, spaceId, 'Earth', defenderStats);
  if (invaderId === 'card_209' || invaderId === 'card_115') {
    occupy(state, visitor, 'card_16', 9, cards[invaderId].element);
  }
  return { state, invader, defender, tile, attackingItems, defendingItems };
}

function startInvasion(state) {
  const { visitor } = state.lastLanding;
  const [incursion] = state.participants[visitor].hand;
  const started = commitInvasion(state, visitor, state.lastLanding, incursion.instanceId, cards);
  assert(started.ok, started.reason);
}

function selectEquipment(state, selection, rng = noSample) {
  const decision = state.equipmentDecision;
  const result = commitEquipment(state, decision.actor, decision, selection?.instanceId ?? null, cards, rng);
  assert(result.ok, result.reason);
  return result.encounter;
}

function loadoutFor(snapshot, choices) {
  const { battle } = snapshot.equipmentDecision;
  return Object.fromEntries(Object.entries(choices).map(([role, selection]) => {
    const fighter = battle[role];
    const quoted = checkEquipment(snapshot.participants[fighter.controller], fighter.cardId, selection.instanceId, cards, snapshot);
    assert(quoted.ok, quoted.reason);
    return [role, quoted.equipment];
  }));
}

test('Rival receives identical public state for concealed Glove and Robe choices which resolve differently', () => {
  const { state, attackingItems: [glove, robe] } = invasionFixture('card_16', 'card_53', {
    attackItems: ['card_318', 'card_323'], defenseItems: ['card_286'],
  });
  state.participants.player.drawPile = [copy('card_16'), copy('card_288')];
  const replay = structuredClone(state);
  replay.participants.player.drawPile.reverse();

  for (const [match, selection] of [[state, glove], [replay, robe]]) {
    startInvasion(match);
    const before = structuredClone(match);
    assert.equal(selectEquipment(match, selection), undefined);
    assert.deepEqual(match, { ...before, equipmentDecision: match.equipmentDecision });
  }
  const first = rivalPublicState(state), second = rivalPublicState(replay);
  assert.deepEqual(first, second);
  assert.equal(Object.hasOwn(first.participants.player, 'drawPile'), false);
  assert.equal(Object.hasOwn(first.equipmentDecision.battle.invader, 'equipment'), false);
  const before = structuredClone(first);
  const random = Math.random;
  Math.random = noSample;
  try {
    assert.deepEqual(pickRival(first, 'equipment', cards), pickRival(second, 'equipment', cards));
  } finally {
    Math.random = random;
  }
  assert.deepEqual(first, before);

  const stolen = selectEquipment(state, null);
  const protectedChoice = selectEquipment(replay, null);
  assert.equal(stolen.invader.equipment, null);
  assert.equal(stolen.defender.equipment.instance.instanceId, glove.instanceId);
  assert.equal(protectedChoice.invader.equipment.instance.instanceId, robe.instanceId);
  assert.equal(protectedChoice.defender.equipment, null);
});

test('Rival equips Battle Robe when Scrap Imp would destroy its unprotected alternative', () => {
  const { state, tile, defendingItems: [vest, robe] } = invasionFixture('card_204', 'card_16', {
    defenseItems: ['card_286', 'card_323'], defenderStats: { attack: 0, health: 15 },
  });
  startInvasion(state);
  selectEquipment(state, null);
  const snapshot = rivalPublicState(state);
  const { battle } = snapshot.equipmentDecision;
  const wearingVest = resolveCombat(prepareCombat(battle, loadoutFor(snapshot, { defender: vest })), { rng: noSample });
  assert.equal(wearingVest.defender.equipment, null);
  assert.equal(combatTerritory(tile, wearingVest).owner, 'player');
  const choice = pickRival(snapshot, 'equipment', cards);
  assert.equal(choice.instanceId, robe.instanceId);
  const wearingRobe = resolveCombat(prepareCombat(battle, { defender: choice.equipment }), { rng: noSample });
  assert.equal(wearingRobe.defender.equipment.instance.instanceId, robe.instanceId);
  assert.equal(combatTerritory(tile, wearingRobe).owner, 'rival');
  const encounter = selectEquipment(state, robe);
  assert(completeInvasion(state, encounter, drawOptions).ok);
  const result = state.combatResult;
  assert.equal(result.owner, 'rival');
  assert.equal(result.toll, landingToll(state, 'player', spaceId));
});

test('Rival Merman prices its revealed equipment draw after Scrap Imp destroys the equipped copy', () => {
  const { state, defender, defendingItems: [vest] } = invasionFixture('card_204', 'card_145', {
    defenseItems: ['card_286'], defenderStats: { attack: 0, health: 40 },
  });
  startInvasion(state);
  selectEquipment(state, null);
  assert.equal(pickRival(rivalPublicState(state), 'equipment', cards).instanceId, null);
  const draw = copy('card_288');
  defender.drawPile = [draw];
  const choice = pickRival(rivalPublicState(state), 'equipment', cards);
  assert.equal(choice.instanceId, vest.instanceId);
  const encounter = selectEquipment(state, vest);
  assert.equal(encounter.defender.equipment, null);
  assert(completeInvasion(state, encounter, drawOptions).ok);
  assert.deepEqual(defender.hand, [draw]);
  assert.deepEqual(defender.spent, [vest]);
});

test('Rival Gift Imp commits a free card to displace a lethal hypothetical defense and captures without a toll', () => {
  const { state, invader, defender, attackingItems: [gravestone], defendingItems: [pendant] } = invasionFixture('card_209', 'card_16', {
    visitor: 'rival', attackItems: ['card_319'], defenseItems: ['card_265'], defenderStats: { attack: 0, health: 20 },
  });
  startInvasion(state);
  const snapshot = rivalPublicState(state);
  const { battle } = snapshot.equipmentDecision;
  const reflection = resolveCombat(prepareCombat(battle, loadoutFor(snapshot, { defender: pendant })), { rng: noSample });
  assert.equal(reflection.invader.alive, false);
  const choice = pickRival(snapshot, 'equipment', cards);
  assert.equal(choice.instanceId, gravestone.instanceId);
  const wallets = [invader.crystals, defender.crystals];
  selectEquipment(state, choice.equipment.instance);
  const encounter = selectEquipment(state, pendant);
  assert.equal(encounter.invader.equipment, null);
  assert.equal(encounter.defender.equipment.instance, gravestone);
  assert.deepEqual([invader.crystals, defender.crystals], [wallets[0], wallets[1] - cards[pendant.cardId].costCrystals]);
  assert(completeInvasion(state, encounter, drawOptions).ok);
  const result = state.combatResult;
  assert.equal(result.owner, 'rival');
  assert.equal(result.toll, null);
  for (const moved of [gravestone, pendant]) {
    const spent = [...invader.spent, ...defender.spent];
    assert.equal(spent.filter(card => card === moved).length, 1);
  }
  assert.equal(state.creatureDeaths.length, 1);
  assert(acknowledgeCombat(state, result));
});

test('Rival Gift Imp passes when its gift cannot displace a protected hypothetical reply', () => {
  const { state, attackingItems: [gravestone], defendingItems: [robe] } = invasionFixture('card_209', 'card_16', {
    visitor: 'rival', attackItems: ['card_319'], defenseItems: ['card_323'], defenderStats: { attack: 0, health: 20 },
  });
  startInvasion(state);
  const snapshot = rivalPublicState(state);
  assert.equal(pickRival(snapshot, 'equipment', cards).instanceId, null);
  const loadout = loadoutFor(snapshot, { invader: gravestone, defender: robe });
  const attempt = prepareCombat(snapshot.equipmentDecision.battle, loadout);
  assert.equal(attempt.invader.equipment.instance.instanceId, gravestone.instanceId);
  assert.equal(attempt.defender.equipment.instance.instanceId, robe.instanceId);
  assert(attempt.equipmentEvents.some(event => event.operation === 'gift' && event.outcome === 'blocked'));
});

test('A gifted Shade Robe enumerates the receiving fighter’s setup outcomes with no live forecast sample', () => {
  const { state, defender, attackingItems: [robe] } = invasionFixture('card_209', 'card_218', {
    attackItems: ['card_311'],
  });
  assert.equal(checkEquipment({ ...defender, hand: [robe] }, 'card_218', robe.instanceId, cards, state).ok, false);
  startInvasion(state);
  selectEquipment(state, robe);
  const snapshot = rivalPublicState(state);
  const { battle } = snapshot.equipmentDecision;
  const loadout = loadoutFor(snapshot, { invader: robe });
  const branches = combatSetupOutcomes(battle, loadout);
  assert.equal(branches.length, 7);
  assert.deepEqual(branches.map(({ setupRolls, probability }) => {
    assert.equal(probability, 1 / 7);
    const encounter = prepareCombat(battle, loadout, { setupRolls });
    assert.equal(encounter.invader.equipment, null);
    assert.equal(encounter.defender.equipment.instance.instanceId, robe.instanceId);
    return [encounter.defender.equipmentAttack, encounter.defender.equipmentHealth];
  }), [10, 20, 30, 40, 50, 60, 70].map(value => [value, value]));
  const before = structuredClone(state);
  const random = Math.random;
  Math.random = noSample;
  try {
    assert.equal(equipmentPlan(snapshot, battle, 'defender', cards).instanceId, null);
  } finally {
    Math.random = random;
  }
  assert.deepEqual(state, before);

  let samples = 0;
  const encounter = selectEquipment(state, null, () => { samples++; return .5; });
  assert.equal(samples, 1);
  assert.equal(encounter.defender.equipmentAttack, 40);
  assert.equal(encounter.defender.equipmentHealth, 40);
});

test('Public forecasts and live settlement agree on transferred consecutive attacks and Ferryman’s paid responses', () => {
  const { state, invader, defender, attackingItems: [batons] } = invasionFixture('card_115', 'card_53', {
    attackItems: ['card_320'],
  });
  startInvasion(state);
  const wallet = invader.crystals;
  selectEquipment(state, batons);
  const snapshot = rivalPublicState(state);
  const { battle } = snapshot.equipmentDecision;
  assert.equal(pickRival(snapshot, 'equipment', cards).instanceId, null);
  const predicted = resolveCombat(prepareCombat(battle, loadoutFor(snapshot, { invader: batons })), { rng: noSample });
  assert.deepEqual(predicted.strikes.map(({ role }) => role), ['invader', 'defender', 'defender']);
  assert.deepEqual(predicted.obligations.map(({ debtor, amount, source }) => [debtor, amount, source.cardId]),
    [['player', 40, 'card_115'], ['player', 40, 'card_115']]);
  assert.equal(predicted.defender.equipment.instance.instanceId, batons.instanceId);
  const encounter = selectEquipment(state, null);
  assert.deepEqual(resolveCombat(encounter, { rng: noSample }), predicted);
  assert(completeInvasion(state, encounter, drawOptions).ok);
  const result = state.combatResult;
  assert.equal(result.owner, 'rival');
  assert.equal(result.toll, landingToll(state, 'player', spaceId));
  assert.equal(invader.crystals, wallet - cards[batons.cardId].costCrystals - 80 - result.toll);
  assert.equal(defender.crystals, 500 + result.toll);
  assert.equal(state.pendingObligations.length, 0);
  assert(acknowledgeCombat(state, result));
});
