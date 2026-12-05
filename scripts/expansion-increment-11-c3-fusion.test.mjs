import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { affinitiesOf } from '../affinities.js';
import { prepareCombat } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { publicBattle } from '../rival-public.js';
import { PHASES, commitCombatChoice, commitEquipment, commitInvasion, completeInvasion } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const { cardsById } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => name.startsWith('power-crystals-expansion-'))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
});
const spaceId = 9;
const rng = () => assert.fail('A named deterministic transformation consumed RNG');
const copy = id => expandRecipe({ [id]: 1 })[0];

function occupy(state, id, owner, cardId, overrides = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...overrides };
  return Object.assign(state.territories[id], { owner, creature });
}

function setup(actor, defenderId, { stats, terrain = 'Water', level = 2 } = {}) {
  const state = createInitialState();
  const invader = state.participants[actor], defender = state.participants[actor === 'player' ? 'rival' : 'player'];
  invader.crystals = defender.crystals = 1500;
  invader.position = spaceId;
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, hasRolled: true, lastLanding: landing });
  const tile = occupy(state, spaceId, defender.id, defenderId, stats);
  Object.assign(tile, { element: terrain, level });
  return { state, landing, invader, defender, tile, defenderInstance: tile.creature.instance };
}

function give(participant, cardId) {
  const instance = copy(cardId);
  participant.hand.push(instance);
  return instance;
}

function status(game, id, source, target = spaceId) {
  assert(applyStatus(game.state, makeStatus(id, source, target, game.defender.id, game.state)));
}

function invade(game, cardId, discards = []) {
  const { state, landing, invader } = game;
  const instance = give(invader, cardId);
  const result = commitInvasion(state, invader.id, landing, instance.instanceId, cardsById, discards.map(card => card.instanceId));
  assert(result.ok, result.reason);
  return instance;
}

function reveal(game, invaderItem, defenderItem) {
  const { state, invader, defender } = game;
  for (const [participant, item] of [[invader, invaderItem], [defender, defenderItem]]) {
    const result = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, rng);
    assert(result.ok, result.reason);
  }
  return state.combatEncounter;
}

function finish(game, encounter) {
  const result = completeInvasion(game.state, encounter, { rng, cardsById });
  assert(result.ok, result.reason);
  assert(game.state.combatResult, 'Combat did not settle');
  return game.state.combatResult;
}

const transformations = record => record.events.filter(event => event.type === 'permanent_transformation');

for (const actor of ['player', 'rival']) {
  for (const [host, support, result, base] of [
    ['card_23', 'card_51', 'card_23_1', 50],
    ['card_51', 'card_23', 'card_23_1', 50],
    ['card_23_1', 'card_6', 'card_6_1', 80],
  ]) {
    test(`${actor} encounters ${host} fusing with ${support} to become ${result}`, () => {
      const game = setup(actor, host, { stats: { attack: 17, health: 12, maxHealth: 92 } });
      const { state, defender, defenderInstance, tile } = game;
      status(game, 'terrain-bond', 'card_54');
      const invader = invade(game, 'card_16');
      const assist = give(defender, support);
      const encounter = reveal(game, null, assist);
      assert.equal(tile.creature.instance.cardId, result);
      assert.equal(tile.status, undefined);
      assert.equal(encounter.enteringFighters.defender.cardId, host);
      assert.equal(encounter.defender.identity.enteringDefinition.id, host);
      assert.equal(encounter.defender.identity.permanentDefinition.id, result);
      assert.equal(encounter.defender.permanentCurrentHealth, base);
      assert.equal(encounter.defender.terrainBonusHealth, 20);
      assert.equal(encounter.defender.equipmentAttack, 0);
      assert.equal(encounter.defender.equipmentHealth, 0);
      assert.equal(encounter.defender.equipment, null);
      assert.equal(defender.crystals, 1500 - cardsById[support].costCrystals);
      assert(!defender.hand.includes(assist));
      const { record, outcome, fight } = finish(game, encounter);
      assert.equal(outcome, 'defended');
      assert.equal(fight.strikes.length, 1);
      assert.equal(fight.strikes[0].role, 'defender');
      assert.equal(fight.strikes[0].dealt, 40);
      assert.equal(state.destructionCount, 1);
      assert.equal(state.destructionHistory[0].instance, invader);
      assert.deepEqual([tile.owner, tile.element, tile.level], [defender.id, 'Water', 2]);
      assert.deepEqual(tile.creature, { instance: { ...defenderInstance, cardId: result }, attack: base, health: base, maxHealth: base });
      const [event] = transformations(record);
      const { events } = record;
      assert.equal(transformations(record).length, 1);
      assert(events.indexOf(event) > events.findIndex(e => e.type === 'equipment_reveal'));
      assert(events.indexOf(event) < events.findIndex(e => e.type === 'prepare'));
      assert.deepEqual([event.fromCardId, event.toCardId, event.instanceId, event.phase, event.clearedStatusId],
        [host, result, defenderInstance.instanceId, 'before_combat', 'terrain-bond']);
      assert.deepEqual(event.previousStats, { attack: 17, health: 12, maxHealth: 92 });
      assert.deepEqual(event.permanentStats, { attack: base, health: base, maxHealth: base });
      assert.deepEqual([event.equipment.instanceId, event.equipment.cardId, event.equipmentSlots.defender], [assist.instanceId, support, null]);
      assert.equal(events.at(0).statuses.defender.id, 'terrain-bond');
      assert.equal(event.statuses.defender, null);
      assert.equal(event.health.defender.exposedBaseHealth, base);
      assert.equal(defender.spent.filter(card => card === assist).length, 1);
      assert.deepEqual(record.events.find(e => e.type === 'settlement').equipmentConsumptions, [
        { role: 'defender', controller: defender.id, reason: 'fusion', ...assist },
      ]);
      assert.equal(completeInvasion(state, encounter, { rng, cardsById }).ok, false);
      assert.equal(defender.spent.filter(card => card === assist).length, 1);
    });
  }

  test(`${actor} permanently fuses while invading and retreats to hand as Twin Golem`, () => {
    const game = setup(actor, 'card_16', { stats: { attack: 0, health: 90, maxHealth: 90 } });
    const { invader, state } = game;
    const host = invade(game, 'card_23');
    const assist = give(invader, 'card_51');
    const encounter = reveal(game, assist);
    const result = finish(game, encounter);
    assert.equal(result.outcome, 'retreat');
    assert.equal(result.returned, 'hand');
    assert.equal(result.returnedCopy.fromInstanceId, host.instanceId);
    assert.notEqual(result.returnedCopy.instanceId, host.instanceId);
    assert.equal(result.returnedCopy.cardId, 'card_23_1');
    assert(invader.hand.some(card => card.cardId === 'card_23_1' && card.instanceId === result.returnedCopy.instanceId));
    assert.equal(state.destructionCount, 0);
    assert(!state.quickAction);
  });

  test(`${actor} can destroy an original assist with Imp Fang before fusion`, () => {
    const game = setup(actor, 'card_23');
    const { invader, defender } = game;
    invade(game, 'card_16');
    const weapon = give(invader, 'card_283');
    const assist = give(defender, 'card_51');
    const encounter = reveal(game, weapon, assist);
    assert.equal(encounter.defender.cardId, 'card_23');
    const { record } = finish(game, encounter);
    assert.equal(transformations(record).length, 0);
    assert.equal(record.events.find(event => event.type === 'equipment_conflict').equipment.instanceId, assist.instanceId);
    assert.equal(record.events.find(event => event.type === 'settlement').equipmentConsumptions.find(item => item.instanceId === assist.instanceId).reason,
      'destroyed');
    assert.equal(defender.spent.filter(card => card === assist).length, 1);
    assert.equal(defender.crystals, 1500 - cardsById.card_51.costCrystals);
  });

  test(`${actor} uses a legally stolen supporting copy to fuse without changing its original payment`, () => {
    const game = setup(actor, 'card_111');
    const { invader, defender } = game;
    invade(game, 'card_23');
    const glove = give(invader, 'card_318');
    const assist = give(defender, 'card_51');
    const encounter = reveal(game, glove, assist);
    assert.equal(encounter.invader.cardId, 'card_23_1');
    assert.equal(encounter.invader.equipment, null);
    assert.equal(encounter.defender.permanentMaxHealth, 40, 'Blood Slime acted in its original creature slot');
    assert.equal(invader.crystals, 1500 - cardsById.card_23.costCrystals - cardsById.card_318.costCrystals);
    assert.equal(defender.crystals, 1500 - cardsById.card_51.costCrystals);
    const { record } = finish(game, encounter);
    assert.deepEqual(record.events.slice(1, 4).map(event => event.type), [
      'before_combat_growth', 'equipment_conflict', 'permanent_transformation',
    ]);
    assert.equal(transformations(record)[0].equipment.instanceId, assist.instanceId);
    const { equipmentConsumptions } = record.events.find(event => event.type === 'settlement');
    assert.deepEqual(equipmentConsumptions.map(entry => [entry.instanceId, entry.controller, entry.reason]), [
      [glove.instanceId, invader.id, 'displaced'], [assist.instanceId, invader.id, 'fusion'],
    ]);
    assert.equal(invader.spent.filter(card => card === assist).length, 1);
    assert.equal(defender.spent.filter(card => card === assist).length, 0);
  });

  test(`${actor} confirms a fused defender's permanent death identity across a resumable choice`, () => {
    const game = setup(actor, 'card_23');
    const { state, invader, defender, defenderInstance } = game;
    occupy(state, 3, invader.id, 'card_16');
    Object.assign(defender.shares, { Earth: 10, Air: 10 });
    invade(game, 'card_175');
    const rapier = give(invader, 'card_271');
    const assist = give(defender, 'card_51');
    const encounter = reveal(game, rapier, assist);
    assert(completeInvasion(state, encounter, { rng, cardsById }).awaitingChoice);
    const { combatChoice: choice } = state;
    assert.equal(choice.defeated.permanentCardId, 'card_23_1');
    assert.equal(choice.defeated.instanceId, defenderInstance.instanceId);
    assert.equal(transformations(choice.record).length, 1);
    assert.equal(state.destructionHistory[0].cardId, 'card_23_1');
    assert.equal(commitCombatChoice(state, invader.id, choice.id, 'Air').ok, true);
    assert.equal(commitCombatChoice(state, invader.id, choice.id, 'Earth').ok, false);
    assert.equal(state.destructionCount, 1);
    assert.equal(transformations(state.combatResult.record).length, 1);
    assert.equal(defender.spent.filter(card => card === assist).length, 1);
    assert.deepEqual([defender.shares.Earth, defender.shares.Air], [10, 7]);
  });

  test(`${actor} sees Flame Dragon survive Poison before resetting to Dragonling`, () => {
    const game = setup(actor, 'card_76_1', { terrain: 'Fire', stats: { attack: 33, health: 60, maxHealth: 100 } });
    const { state, defender, defenderInstance, tile } = game;
    status(game, 'poison', 'card_422');
    invade(game, 'card_16');
    const encounter = reveal(game);
    let { health } = tile.creature, writes = 0;
    Object.defineProperty(tile.creature, 'health', { enumerable: true, get: () => health, set(value) { health = value; writes++; } });
    const { record, outcome } = finish(game, encounter);
    assert.equal(outcome, 'retreat');
    const [event] = transformations(record);
    assert.equal(transformations(record).length, 1);
    assert(record.events.indexOf(event) > record.events.findIndex(e => e.type === 'poison'));
    assert.deepEqual([event.phase, event.sourceCardId, event.fromCardId, event.toCardId, event.clearedStatusId],
      ['after_combat', 'card_76_1', 'card_76_1', 'card_76', 'poison']);
    assert.deepEqual(event.previousStats, { attack: 33, health: 10, maxHealth: 100 });
    assert.deepEqual(event.permanentStats, { attack: 20, health: 30, maxHealth: 30 });
    assert.deepEqual([tile.owner, tile.element, tile.level, tile.status], [defender.id, 'Fire', 2, undefined]);
    assert.deepEqual(tile.creature, { instance: { ...defenderInstance, cardId: 'card_76' }, attack: 20, health: 30, maxHealth: 30 });
    assert.equal(writes, 1);
    assert.equal(state.destructionCount, 0);
    assert.equal(record.events.some(frame => frame.type === 'temporary_reversion'), false);
  });
}

test('Gift Imp displaces the qualifying copy before the Golem can fuse', () => {
  const game = setup('player', 'card_51');
  const { state, invader, defender } = game;
  occupy(state, 4, invader.id, 'card_16');
  invade(game, 'card_209');
  const gift = give(invader, 'card_261');
  const assist = give(defender, 'card_23');
  const encounter = reveal(game, gift, assist);
  assert.equal(encounter.defender.cardId, 'card_51');
  assert.equal(encounter.defender.equipment.instance, gift);
  const { record } = finish(game, encounter);
  assert.equal(transformations(record).length, 0);
  assert.equal(record.events.find(event => event.type === 'equipment_conflict').displaced.instanceId, assist.instanceId);
  assert.equal(record.events.find(event => event.type === 'settlement').equipmentConsumptions.find(item => item.instanceId === assist.instanceId).reason,
    'displaced');
});

test('A non-matching assist provides its ordinary stats without fusion', () => {
  const game = setup('player', 'card_23');
  invade(game, 'card_16');
  const assist = give(game.defender, 'card_6');
  const encounter = reveal(game, null, assist);
  assert.equal(encounter.defender.cardId, 'card_23');
  assert.deepEqual([encounter.defender.equipmentAttack, encounter.defender.equipmentHealth], [30, 30]);
  assert.equal(transformations(finish(game, encounter).record).length, 0);
});

test('Effect-free combat spends a committed matching assist without fusing or granting its stats', () => {
  const game = setup('player', 'card_139');
  const { invader } = game;
  invade(game, 'card_23');
  const assist = give(invader, 'card_51');
  const encounter = reveal(game, assist);
  assert.equal(encounter.invader.cardId, 'card_23');
  assert.deepEqual([encounter.invader.equipmentAttack, encounter.invader.equipmentHealth], [0, 0]);
  const { record } = finish(game, encounter);
  assert.equal(transformations(record).length, 0);
  assert.equal(invader.spent.filter(card => card === assist).length, 1);
});

test('Summon Ban suppresses fusion from a matching supporting copy acquired by forced transfer', () => {
  const game = setup('player', 'card_23');
  const { invader, defender } = game;
  status(game, 'summon-ban', 'card_449', defender.id);
  invade(game, 'card_111');
  const assist = give(invader, 'card_51');
  const glove = give(defender, 'card_318');
  const encounter = reveal(game, assist, glove);
  assert.equal(encounter.defender.equipment.instance, assist);
  assert.equal(encounter.defender.cardId, 'card_23');
  const { record } = finish(game, encounter);
  assert.equal(transformations(record).length, 0);
  assert.equal(record.events.find(event => event.type === 'equipment_conflict').outcome, 'transferred');
});

test('Copycat takes the entering Earth Golem definition before the defender fuses', () => {
  const game = setup('player', 'card_23');
  const discard = give(game.invader, 'card_16');
  invade(game, 'card_13', [discard]);
  const assist = give(game.defender, 'card_51');
  const original = game.state.equipmentDecision.battle;
  const choice = checkEquipment(game.defender, original.defender.cardId, assist.instanceId, cardsById, game.state);
  assert(choice.ok, choice.reason);
  const projected = prepareCombat({ ...publicBattle(original), cardDefinitions: cardsById }, { defender: choice.equipment });
  const encounter = reveal(game, null, assist);
  assert.equal(encounter.invader.cardId, 'card_23');
  assert.equal(encounter.invader.identity.permanentDefinition.id, 'card_13');
  assert.equal(encounter.defender.cardId, 'card_23_1');
  assert.deepEqual([projected.invader.cardId, projected.defender.cardId, projected.defender.identity.enteringDefinition.id],
    ['card_23', 'card_23_1', 'card_23']);
});

test('Ghoul checks the entering status even if the fused defender clears it', () => {
  const game = setup('player', 'card_23');
  status(game, 'terrain-bond', 'card_54');
  invade(game, 'card_176');
  const encounter = reveal(game, null, give(game.defender, 'card_51'));
  assert.equal(encounter.invader.cardId, 'card_187');
  assert.equal(encounter.defender.terrainBonusHealth, 20);
  assert.equal(encounter.defender.combatStatus, null);
});

test('A fused defender uses Beast Form and reverts to its new permanent identity with injury', () => {
  const game = setup('player', 'card_23', { stats: { health: 8, maxHealth: 62 } });
  const { state, invader, defender, tile, defenderInstance } = game;
  status(game, 'beast-form', 'card_413', defender.id);
  invade(game, 'card_16');
  const armor = give(invader, 'card_261');
  const assist = give(defender, 'card_51');
  const encounter = reveal(game, armor, assist);
  assert.equal(encounter.defender.cardId, 'card_56');
  assert.equal(encounter.defender.identity.permanentDefinition.id, 'card_23_1');
  assert.deepEqual([encounter.defender.exposedBaseHealth, encounter.defender.temporaryBonusHealth], [50, 10]);
  const { record, outcome } = finish(game, encounter);
  assert.equal(outcome, 'retreat');
  assert.equal(state.destructionCount, 0);
  assert.deepEqual(record.events.filter(event => event.type.endsWith('transformation') || event.type === 'temporary_reversion')
    .map(event => [event.type, event.from.cardId, event.to.cardId]), [
    ['permanent_transformation', 'card_23', 'card_23_1'],
    ['temporary_transformation', 'card_23_1', 'card_56'],
    ['temporary_reversion', 'card_56', 'card_23_1'],
  ]);
  assert.equal(record.events.find(event => event.type === 'temporary_reversion').persistentHealth, 20);
  assert.deepEqual(tile.creature, { instance: { ...defenderInstance, cardId: 'card_23_1' }, attack: 50, health: 20, maxHealth: 50 });
});

test('A lethally struck Flame Dragon dies before it can revert', () => {
  const game = setup('player', 'card_76_1', { terrain: 'Fire', stats: { health: 45, maxHealth: 80 } });
  invade(game, 'card_16');
  const invaderItem = give(game.invader, 'card_271');
  const { record, outcome } = finish(game, reveal(game, invaderItem));
  assert.equal(outcome, 'captured');
  assert.equal(transformations(record).length, 0);
  assert.equal(game.state.destructionHistory[0].instance, game.defenderInstance);
  assert.equal(game.state.destructionHistory[0].cardId, 'card_76_1');
});

test('Paralysis suppresses surviving Flame Dragon reversion', () => {
  const game = setup('player', 'card_76_1', { terrain: 'Fire' });
  status(game, 'paralysis', 'card_350');
  invade(game, 'card_16');
  const { record, outcome } = finish(game, reveal(game));
  assert.equal(outcome, 'retreat');
  assert.equal(transformations(record).length, 0);
  assert.equal(game.tile.creature.instance.cardId, 'card_76_1');
  assert.equal(game.tile.creature.health, 50);
  assert.equal(game.tile.status.id, 'paralysis');
});

test('Sea Monk suppresses surviving Flame Dragon reversion even on a successful capture', () => {
  const game = setup('player', 'card_139');
  occupy(game.state, 1, game.invader.id, 'card_16');
  occupy(game.state, 5, game.invader.id, 'card_16');
  const instance = invade(game, 'card_76_1');
  const { record, outcome } = finish(game, reveal(game));
  assert.equal(outcome, 'captured');
  assert(record.events.some(event => event.type === 'combat_suppression'));
  assert.equal(transformations(record).length, 0);
  assert.equal(game.tile.creature.instance, instance);
});

test('Flame Dragon clears its armed Death Sentence before the self-destruction phase', () => {
  const game = setup('player', 'card_76_1');
  status(game, 'death-sentence', 'card_447');
  invade(game, 'card_16');
  const { record } = finish(game, reveal(game));
  assert.equal(game.tile.creature.instance.cardId, 'card_76');
  assert.equal(game.tile.status, undefined);
  assert.equal(record.events.some(event => event.type === 'death_sentence'), false);
  assert.equal(transformations(record)[0].clearedStatusId, 'death-sentence');
});

test('Flame Dragon can be destroyed by equipment after it becomes Dragonling', () => {
  const game = setup('player', 'card_76_1');
  invade(game, 'card_16');
  const necklace = give(game.defender, 'card_268');
  const { record, outcome } = finish(game, reveal(game, null, necklace));
  const [event] = transformations(record);
  assert.equal(outcome, 'vacant');
  assert(record.events.indexOf(event) < record.events.findIndex(frame => frame.type === 'equipment_self_destruction'));
  assert.deepEqual(game.state.destructionHistory.map(death => death.cardId), ['card_16', 'card_76']);
});

test('A choice suspended after Flame Dragon reversion exposes the committed identity on the reserved tile', () => {
  const game = setup('rival', 'card_76_1', { stats: { attack: 35 } });
  const { state, tile, invader, defender, defenderInstance } = game;
  occupy(state, 3, invader.id, 'card_16');
  status(game, 'guard-chant', 'card_469', invader.id);
  Object.assign(defender.shares, { Fire: 20, Water: 20 });
  invade(game, 'card_175');
  const mask = give(invader, 'card_251');
  const encounter = reveal(game, mask);
  assert(completeInvasion(state, encounter, { rng, cardsById }).awaitingChoice);
  const { combatChoice: choice } = state;
  assert.equal(choice.defeated.permanentCardId, 'card_76');
  assert.deepEqual([tile.owner, tile.level, tile.creature.health, tile.creature.instance.cardId],
    [defender.id, 2, 30, 'card_76']);
  assert.equal(tile.creature.instance.instanceId, defenderInstance.instanceId);
  assert.equal(state.destructionHistory[0].cardId, 'card_76');
  assert.equal(commitCombatChoice(state, invader.id, choice.id, 'Fire').ok, true);
  assert.equal(tile.owner, invader.id);
  assert.equal(transformations(state.combatResult.record).length, 1);
  assert.equal(state.destructionCount, 1);
});

test('Grey Cloak remains the current combat affinity through permanent Flame Dragon reversion', () => {
  const game = setup('player', 'card_76_1');
  invade(game, 'card_16');
  const cloak = give(game.defender, 'card_296');
  const { record, fight } = finish(game, reveal(game, null, cloak));
  assert.deepEqual(transformations(record)[0].to.affinities, ['Fire']);
  assert.deepEqual(fight.defender.affinities, ['Neutral']);
  assert.deepEqual(affinitiesOf(fight.defender.identity.permanentDefinition), ['Fire']);
});

test('A temporary Reed Stalker overlay suppresses the underlying Flame Dragon ability', () => {
  const game = setup('player', 'card_76_1');
  invade(game, 'card_16');
  const belt = give(game.defender, 'card_293');
  const { record } = finish(game, reveal(game, null, belt));
  assert.equal(transformations(record).length, 0);
  assert.equal(record.events.find(event => event.type === 'temporary_reversion').to.cardId, 'card_76_1');
  assert.equal(game.tile.creature.instance.cardId, 'card_76_1');
});

test('Copycat uses its temporary Flame Dragon ability on its permanent identity', () => {
  const game = setup('player', 'card_76_1');
  const discard = give(game.invader, 'card_16');
  const instance = invade(game, 'card_13', [discard]);
  const { record, outcome } = finish(game, reveal(game));
  const [event] = transformations(record);
  const reverted = record.events.find(frame => frame.type === 'temporary_reversion' && frame.role === 'invader');
  assert.equal(outcome, 'captured');
  assert.deepEqual([event.sourceCardId, event.fromCardId, event.toCardId, event.combatDefinitionChanged],
    ['card_76_1', 'card_13', 'card_76', false]);
  assert.deepEqual([reverted.from.cardId, reverted.to.cardId, reverted.persistentHealth], ['card_76_1', 'card_76', 30]);
  assert.deepEqual(game.tile.creature, { instance: { ...instance, cardId: 'card_76' }, attack: 20, health: 30, maxHealth: 30 });
  assert.equal(game.state.destructionHistory[0].cardId, 'card_76_1');
  assert.equal(game.state.quickAction, null);
});
