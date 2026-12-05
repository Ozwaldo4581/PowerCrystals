import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { PHASES, acknowledgeCombat, commitCombatChoice, commitEquipment, commitInvasion, completeInvasion,
  executeTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const { cardsById } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => name.startsWith('power-crystals-expansion-'))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
});
const spaceId = 9;
const originId = 8;
const rng = () => assert.fail('Unexpected match RNG sample');
const copy = id => expandRecipe({ [id]: 1 })[0];

function give(participant, cardId) {
  const instance = copy(cardId);
  participant.hand.push(instance);
  return instance;
}

function fixture(actor, defenderCard, stats = {}) {
  const state = createInitialState();
  const enemy = actor === 'player' ? 'rival' : 'player';
  const invader = state.participants[actor], defender = state.participants[enemy];
  invader.crystals = defender.crystals = 1200;
  invader.position = spaceId;
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, hasRolled: true, lastLanding: landing });
  const definition = cardsById[defenderCard];
  const creature = { instance: copy(defenderCard), attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth, ...stats };
  const tile = Object.assign(state.territories[spaceId], { owner: enemy, level: 2, element: 'Water', creature });
  return { state, landing, invader, defender, creature, tile };
}

function land(fixture, id, discards) {
  const { state, landing, invader } = fixture;
  const instance = give(invader, id);
  const result = commitInvasion(state, invader.id, landing, instance.instanceId, cardsById, discards);
  assert(result.ok, result.reason);
  return instance;
}

function reveal(fixture, weapon, armor) {
  const { state, invader, defender } = fixture;
  for (const [participant, item] of [[invader, weapon], [defender, armor]]) {
    const result = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, rng);
    assert(result.ok, result.reason);
  }
  return state.combatEncounter;
}

function fight(fixture, weapon, armor) {
  const encounter = reveal(fixture, weapon, armor);
  const { state } = fixture;
  const result = completeInvasion(state, encounter, { rng, cardsById });
  assert(result.ok, result.reason);
  assert.equal(completeInvasion(state, encounter, { rng, cardsById }).ok, false);
  assert.equal(state.battleHistory.length, 1);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} captures with Copycat and does not acquire copied Web Spider's entry status`, () => {
    const game = fixture(actor, 'card_54', { health: 15 });
    const { state, invader, tile } = game;
    const discard = give(invader, 'card_16');
    const pike = give(invader, 'card_281');
    const instance = land(game, 'card_13', [discard.instanceId]);
    const result = fight(game, pike);
    assert.equal(result.outcome, 'captured');
    assert.equal(result.fight.invader.cardId, 'card_54');
    assert.equal(result.record.events[0].fighters.invader.cardId, 'card_13');
    assert.equal(result.record.events.find(event => event.type === 'prepare').fighters.invader.cardId, 'card_54');
    assert.deepEqual(result.record.events.filter(event => event.type.startsWith('temporary_'))
      .map(event => [event.type, event.from.cardId, event.to.cardId]), [
      ['temporary_transformation', 'card_13', 'card_54'], ['temporary_reversion', 'card_54', 'card_13'],
    ]);
    assert.deepEqual(tile.creature, { instance, attack: 0, health: 30, maxHealth: 30 });
    assert.equal(tile.status, undefined);
    assert.equal(tile.level, 2);
    assert.equal(state.combatResult, result);
    assert(acknowledgeCombat(state, result));
    assert.equal(state.combatResult, null);
  });

  test(`${actor}'s normal landing capture applies the permanent creature's entry status under Beast Form`, () => {
    const game = fixture(actor, 'card_16', { health: 15 });
    const { state, invader, tile } = game;
    applyStatus(state, makeStatus('beast-form', 'card_413', invader.id, invader.id, state));
    const instance = land(game, 'card_54');
    const result = fight(game);
    assert.equal(result.fight.invader.cardId, 'card_56');
    assert.equal(tile.creature.instance, instance);
    assert.equal(tile.status.id, 'terrain-bond');
    assert.equal(tile.status.sourceCardId, 'card_54');
  });

  test(`${actor} fights Reed Stalker and writes surviving trained Health once`, () => {
    const game = fixture(actor, 'card_16', { attack: 12, health: 57, maxHealth: 71 });
    const { defender, creature, tile } = game;
    let health = creature.health, writes = 0;
    Object.defineProperty(creature, 'health', { enumerable: true, get: () => health, set(value) { health = value; writes++; } });
    const belt = give(defender, 'card_293');
    land(game, 'card_176');
    const result = fight(game, null, belt);
    assert.equal(result.outcome, 'retreat');
    assert.equal(result.fight.defender.cardId, 'card_293_1');
    assert.equal(result.fight.defender.currentMaxHealth, 40);
    assert.deepEqual([tile.creature.attack, tile.creature.health, tile.creature.maxHealth], [12, 37, 71]);
    assert.equal(writes, 1);
    assert.equal(result.record.events.find(event => event.type === 'temporary_reversion').persistentHealth, 37);
    assert.equal(tile.status.id, 'paralysis');
    assert.equal(defender.spent.filter(item => item === belt).length, 1);
  });

  test(`${actor} destroys a temporary Reed Stalker with suppressed Health still in reserve`, () => {
    const game = fixture(actor, 'card_16', { attack: 12, health: 70, maxHealth: 71 });
    const { state, invader, defender, creature, tile } = game;
    const armor = give(invader, 'card_261');
    const belt = give(defender, 'card_293');
    const captor = land(game, 'card_16');
    const result = fight(game, armor, belt);
    const checkpoint = result.record.events.find(event => event.type === 'death_checkpoint');
    assert.equal(checkpoint.health.defender.suppressedBaseHealth, 30);
    assert.equal(checkpoint.health.defender.alive, false);
    assert.equal(result.record.events.find(event => event.type === 'temporary_reversion').persistentHealth, 0);
    assert.equal(state.destructionHistory[0].instance, creature.instance);
    assert.equal(tile.creature.instance, captor);
  });

  test(`${actor}'s Drain Ring clears the printed temporary base and the trained permanent Attack`, () => {
    const game = fixture(actor, 'card_16', { attack: 27 });
    const { state, invader, defender, tile } = game;
    applyStatus(state, makeStatus('beast-form', 'card_413', defender.id, defender.id, state));
    const ring = give(invader, 'card_303');
    land(game, 'card_16');
    const result = fight(game, ring);
    assert.equal(result.encounter.defender.currentBaseAttack, 50);
    assert.equal(result.fight.defender.currentBaseAttack, 0);
    assert.equal(result.fight.strikes[1].outgoing, 0);
    assert.equal(tile.creature.attack, 0);
    const drain = result.record.events.find(event => event.effect === 'permanent-attack');
    assert.deepEqual([drain.before.attack, drain.after.attack, drain.fromCombatAttack, drain.toCombatAttack], [27, 0, 50, 0]);
  });

  test(`${actor}'s Tithe Pike reads a defeated Copycat's combat affinity and destruction records its permanent identity`, () => {
    const game = fixture(actor, 'card_13', { attack: 5, health: 20, maxHealth: 35 });
    const { state, invader, creature, tile } = game;
    const pike = give(invader, 'card_281');
    land(game, 'card_94');
    const result = fight(game, pike);
    const death = state.destructionHistory[0];
    assert.equal(death.instance, creature.instance);
    assert.deepEqual([death.cardId, death.previousStats.attack, death.previousStats.health, death.previousStats.maxHealth],
      ['card_13', 5, 20, 35]);
    assert.equal(result.fight.defender.alive, false);
    const checkpoint = result.record.events.find(event => event.type === 'death_checkpoint');
    assert.deepEqual(checkpoint.defeated.affinities, ['Fire']);
    assert.equal(checkpoint.defeated.cardId, 'card_94');
    assert.equal(checkpoint.defeated.permanentCardId, 'card_13');
    const pikeVictory = result.record.events.find(event => event.effect === 'share-price');
    assert.equal(pikeVictory.element, 'Fire');
    assert.equal(result.record.events.find(event => event.type === 'temporary_reversion').persistentHealth, 0);
    assert.equal(tile.creature.instance.cardId, 'card_94');
  });

  test(`defending Copycat makes its copied victory choice off ${actor}'s turn`, () => {
    const game = fixture(actor, 'card_13');
    const { state, invader, defender, creature, tile } = game;
    Object.assign(state.territories[spaceId - 1], { owner: actor, element: 'Earth',
      creature: { instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40 } });
    Object.assign(invader.shares, { Fire: 10, Water: 10 });
    const weapon = give(defender, 'card_271');
    land(game, 'card_175');
    const encounter = reveal(game, null, weapon);
    const options = { rng, cardsById };
    const waiting = completeInvasion(state, encounter, options);
    assert(waiting.awaitingChoice);
    const choice = state.combatChoice;
    assert.equal(choice.controller, defender.id);
    assert.equal(choice.sourceCardId, 'card_175');
    assert.equal(choice.sourceInstanceId, creature.instance.instanceId);
    assert.deepEqual(choice.options.map(option => option.id), ['Fire', 'Water']);
    assert.equal(state.destructionCount, 1);
    assert.equal(choice.record.events.filter(event => event.type === 'temporary_transformation').length, 1);
    assert.equal(commitCombatChoice(state, actor, choice.id, 'Fire').ok, false);
    assert.equal(commitCombatChoice(state, defender.id, choice.id, 'Earth').ok, false);
    assert.equal(commitCombatChoice(state, defender.id, choice.id, 'Water').ok, true);
    assert.equal(commitCombatChoice(state, defender.id, choice.id, 'Fire').ok, false);
    assert.equal(state.destructionCount, 1);
    assert.deepEqual([invader.shares.Fire, invader.shares.Water], [10, 7]);
    assert.equal(defender.spent.filter(item => item === weapon).length, 1);
    assert.equal(tile.creature.instance, creature.instance);
    assert.equal(state.combatResult.record.events.filter(event => event.type === 'temporary_reversion').length, 1);
  });

  test(`${actor}'s moving Copycat reverts before returning a fresh copy from an unsuccessful invasion`, () => {
    const game = fixture(actor, 'card_54', { health: 55, maxHealth: 55 });
    const { state, invader, tile } = game;
    const instance = copy('card_13');
    const origin = Object.assign(state.territories[originId], { owner: actor, level: 3,
      creature: { instance, attack: 10, health: 29, maxHealth: 38 } });
    Object.assign(state, { phase: PHASES.LANDING, commandSpaces: [originId] });
    const moved = executeTerritoryCommand(state, actor, { kind: 'move', spaceId: originId, target: spaceId }, cardsById);
    assert(moved.ok, moved.reason);
    const result = fight(game);
    assert.equal(result.outcome, 'retreat');
    assert.equal(result.fight.invader.cardId, 'card_54');
    assert.equal(result.returned, 'hand');
    assert.equal(result.returnedCopy.cardId, 'card_13');
    assert.equal(result.returnedCopy.fromInstanceId, instance.instanceId);
    assert.notEqual(result.returnedCopy.instanceId, instance.instanceId);
    assert(invader.hand.some(card => card.instanceId === result.returnedCopy.instanceId && card.cardId === 'card_13'));
    assert.deepEqual([origin.owner, origin.creature, origin.level], [null, null, 1]);
    assert.equal(tile.owner, game.defender.id);
    assert.equal(state.destructionCount, 0);
  });
}
