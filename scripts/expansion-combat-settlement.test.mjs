import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deriveEconomy } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { PHASES, activatedAbilityOptions, commitEquipment, commitInvasion, completeInvasion,
  executeTerritoryCommand, previewTerritoryCommand, summonCreature } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const cardsById = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', ...Array.from('abcdefg', wave =>
  `../assets/power-crystals-expansion-${wave}.json`)].flatMap(path => read(path).cards.map(card => [card.id, card])));
const enemyOf = actor => actor === 'player' ? 'rival' : 'player';
const createCopy = cardId => expandRecipe({ [cardId]: 1 })[0];
const noSample = () => { throw new Error('The scenario has no random effects'); };
const spaceId = 2;

function give(state, actor, cardId) {
  const instance = createCopy(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function deploy(state, actor, location, cardId, { level = 1, element = 'Earth', ...stats } = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: createCopy(cardId), attack, health, maxHealth, ...stats };
  return Object.assign(state.territories[location], { owner: actor, creature, level, element });
}

function fixture(actor, phase = PHASES.LANDING) {
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, phase, hasRolled: true, commandSpaces: [spaceId] });
  for (const participant of Object.values(state.participants)) participant.crystals = 1200;
  state.participants[actor].position = spaceId;
  return state;
}

function landAndInvade(state, actor, instance, invaderEquipment = null, defenderEquipment = null, discards) {
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, lastLanding: landing, boardActionUsed: false });
  state.participants[actor].position = spaceId;
  const invasion = commitInvasion(state, actor, landing, instance.instanceId, cardsById, discards);
  assert(invasion.ok, invasion.reason);
  return finishCombat(state, actor, invaderEquipment, defenderEquipment);
}

function finishCombat(state, actor, invaderEquipment = null, defenderEquipment = null) {
  const picked = commitEquipment(state, actor, state.equipmentDecision, invaderEquipment?.instanceId ?? null, cardsById, noSample);
  assert(picked.ok, picked.reason);
  const revealed = commitEquipment(state, enemyOf(actor), state.equipmentDecision, defenderEquipment?.instanceId ?? null, cardsById, noSample);
  assert(revealed.ok, revealed.reason);
  const encounter = state.combatEncounter;
  const completed = completeInvasion(state, encounter, { rng: noSample, cardsById });
  assert(completed.ok, completed.reason);
  assert.equal(completeInvasion(state, encounter, { rng: noSample }).ok, false);
  assert.equal(state.battleHistory.length, 1);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  const enemy = enemyOf(actor);

  test(`${actor} Summoner places Fire Demon on the chosen vacancy and is destroyed by its own activation`, () => {
    const state = fixture(actor);
    const source = deploy(state, actor, spaceId, 'card_71', { level: 3 });
    const sourceInstance = source.creature.instance;
    deploy(state, enemy, 3, 'card_16');
    applyStatus(state, makeStatus('death-bounty', 'card_455', spaceId, enemy, state));
    const abilities = activatedAbilityOptions(state, actor, spaceId, cardsById);
    assert(abilities.some(target => target.id === 4));
    assert(abilities.every(target => ![0, spaceId, 3].includes(target.id)));

    const action = { kind: 'activate', spaceId, target: 4 };
    const preview = previewTerritoryCommand(state, actor, action, cardsById);
    assert(preview.ok, preview.reason);
    assert.equal(state.territories[4].creature, null);
    assert.equal(preview.after.participants[actor].wallet, 1120);
    const result = executeTerritoryCommand(state, actor, action, cardsById, { expected: preview, rng: noSample });
    assert(result.ok, result.reason);
    const { creature, owner } = state.territories[4];
    assert.equal(owner, actor);
    assert.deepEqual([creature.instance.cardId, creature.attack, creature.health, creature.maxHealth], ['card_61', 50, 50, 50]);
    assert.notEqual(creature.instance.instanceId, sourceInstance.instanceId);
    assert.deepEqual([source.owner, source.creature, source.level], [null, null, 1]);
    assert.equal(state.participants[actor].crystals, 1120);
    assert.equal(state.participants[enemy].crystals, 1200 + 5 * cardsById.card_71.maxHealth);
    assert.equal(state.destructionCount, 1);
    assert.equal(state.destructionHistory[0].instance, sourceInstance);
    assert.deepEqual(state.destructionHistory[0].source, { kind: 'activated-ability', actor, cardId: 'card_71' });
  });

  test(`${actor} Doom Giant arms on normal entry and can be destroyed after the next actual battle`, () => {
    const state = fixture(actor);
    deploy(state, actor, 9, 'card_16', { element: 'Air' });
    const giant = give(state, actor, 'card_215');
    assert(summonCreature(state, actor, giant.instanceId, cardsById).ok);
    const tile = state.territories[spaceId];
    tile.level = 4;
    tile.element = 'Earth';
    assert.equal(tile.status.id, 'death-sentence');
    assert.equal(tile.status.sourceCardId, 'card_215');
    assert.equal(state.destructionCount, 0);

    const attacker = give(state, enemy, 'card_16');
    const defense = give(state, enemy, 'card_261');
    const result = landAndInvade(state, enemy, attacker, defense);
    assert.equal(result.outcome, 'captured');
    assert.equal(result.toll, null);
    assert.deepEqual([tile.level, tile.owner, tile.creature.instance, tile.status], [4, enemy, attacker, undefined]);
    assert.equal(state.destructionCount, 1);
    assert.equal(state.destructionHistory[0].instance, giant);
    assert.deepEqual(state.destructionHistory[0].source, { kind: 'status', statusId: 'death-sentence', actor, cardId: 'card_215' });
    assert.deepEqual(result.record.events.slice(-4).map(event => event.type),
      ['death_sentence', 'death_checkpoint', 'survival', 'settlement']);
    assert.deepEqual(result.record.events.at(-3).source, state.destructionHistory[0].source);
  });

  test(`${actor} Doom Giant captures before its normal entry status becomes armed`, () => {
    const state = fixture(actor);
    deploy(state, actor, 9, 'card_16', { element: 'Air' });
    const tile = deploy(state, enemy, spaceId, 'card_16', { level: 3 });
    const giant = give(state, actor, 'card_215');
    const result = landAndInvade(state, actor, giant);
    assert.equal(result.outcome, 'captured');
    assert.deepEqual([tile.owner, tile.creature.instance, tile.level, tile.status.id], [actor, giant, 3, 'death-sentence']);
    assert(!result.record.events.some(event => event.type === 'death_sentence'));
    assert.equal(state.destructionCount, 1);
  });

  test(`${actor} Doom Necklace bypasses terrain and converts an apparent capture into vacancy`, () => {
    const state = fixture(actor);
    const territory = deploy(state, enemy, spaceId, 'card_161', { level: 4 });
    const defender = territory.creature.instance;
    const invader = give(state, actor, 'card_16');
    const necklace = give(state, actor, 'card_268');
    const result = landAndInvade(state, actor, invader, necklace);
    assert.equal(result.outcome, 'vacant');
    assert.equal(result.toll, null);
    assert.deepEqual([territory.owner, territory.creature, territory.level, territory.element], [null, null, 1, 'Earth']);
    assert.equal(deriveEconomy(state).territories[spaceId], undefined);
    assert.equal(result.fight.strikes[0].terrainBypass, true);
    assert.equal(result.fight.strikes[0].damage.terrainBonusHealth, 0);
    assert.deepEqual(state.destructionHistory.map(record => record.instance), [defender, invader]);
    assert.deepEqual(state.destructionHistory.map(record => record.source.kind), ['combat-strike', 'combat-equipment']);
    assert.equal(state.destructionHistory[1].source.equipmentInstanceId, necklace.instanceId);
    assert.deepEqual(state.participants[actor].spent, [necklace]);
    assert.equal(result.equipmentReturns.length, 0);
  });

  test(`${actor} living defender settles a level change before the toll on a failed invasion`, () => {
    const state = fixture(actor);
    const territory = deploy(state, enemy, spaceId, 'card_168', { level: 2, attack: 20, health: 80, maxHealth: 80 });
    deploy(state, enemy, 9, 'card_16');
    const before = deriveEconomy(state);
    const defenderItem = give(state, enemy, 'card_306');
    const invader = give(state, actor, 'card_16');
    const result = landAndInvade(state, actor, invader, null, defenderItem);
    assert.equal(result.outcome, 'retreat');
    assert.equal(territory.level, 4);
    const after = deriveEconomy(state);
    const { chainSize, value, toll } = after.territories[spaceId];
    assert.equal(chainSize, 2);
    assert.equal(value, before.territories[spaceId].value * 4);
    assert.equal(after.market.Earth.price - before.market.Earth.price, 6);
    assert.equal(result.toll, toll);
    assert.deepEqual(result.record.events.filter(event => event.effect === 'territory-level').map(event => [event.from, event.to]), [[2, 3], [3, 4]]);
    assert.deepEqual(result.record.events.slice(-2).map(event => event.type), ['settlement', 'landing_toll']);
    assert.equal(state.participants[enemy].crystals, 1200 - cardsById.card_306.costCrystals + toll);
    assert.equal(state.participants[actor].hand.length, 1);
    assert.notEqual(state.participants[actor].hand[0].instanceId, invader.instanceId);
  });

  test(`${actor} Sapper changes the reserved destination of a remote invasion without a landing toll`, () => {
    const state = fixture(actor);
    const origin = deploy(state, actor, spaceId, 'card_210');
    const destination = deploy(state, enemy, 3, 'card_16', { level: 3, attack: 0, health: 70, maxHealth: 70 });
    const mover = origin.creature.instance;
    const wallet = state.participants[actor].crystals;
    const result = executeTerritoryCommand(state, actor, { kind: 'move', spaceId, target: 3 }, cardsById);
    assert(result.ok, result.reason);
    assert.equal(origin.creature, null);
    const combat = finishCombat(state, actor);
    assert.equal(combat.outcome, 'retreat');
    assert.equal(combat.toll, null);
    assert.equal(destination.level, 2);
    assert.equal(state.participants[actor].crystals, wallet);
    assert.notEqual(state.participants[actor].hand[0].instanceId, mover.instanceId);
    assert(!combat.record.events.some(event => event.type === 'landing_toll'));
  });

  test(`${actor} receives the same land-level protections in combat and ordinary land effects`, () => {
    const protections = [
      ['Land Lock', state => applyStatus(state, makeStatus('land-lock', 'card_351', 'land-lock', enemy, state))],
      ['Land Freeze', state => applyStatus(state, makeStatus('land-freeze', 'card_358', enemy, enemy, state))],
      ['Sanctum', state => applyStatus(state, makeStatus('sanctum', 'card_386', spaceId, enemy, state))],
      ['Bedrock Stone', state => deploy(state, enemy, 9, 'card_27')],
      ['Tangleweed', state => deploy(state, enemy, spaceId, 'card_234', { level: 3, attack: 0, health: 70, maxHealth: 70 })],
    ];
    for (const [name, protect] of protections) {
      const state = fixture(actor);
      deploy(state, actor, 10, 'card_16', { element: 'Air' });
      const tile = deploy(state, enemy, spaceId, 'card_16', { level: 3, attack: 0, health: 70, maxHealth: 70 });
      protect(state);
      const discard = give(state, actor, 'card_16');
      const result = landAndInvade(state, actor, give(state, actor, 'card_210'), null, null, [discard.instanceId]);
      const event = result.record.events.find(candidate => candidate.effect === 'territory-level');
      assert.equal(result.outcome, 'retreat');
      assert.equal(tile.level, 3);
      assert.equal(event.from, event.to);
      assert(event.reason.startsWith(name), event.reason);
    }
  });
}
