import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeMovementCombat, prepareCombat, resolveCombat, settleCombat } from '../combat.js';
import { captureCreatureIdentity, creatureWithPrintedStats, transformBoardCreature } from '../creature-transformations.js';
import { destroyBoardCreature } from '../destruction.js';
import { expandRecipe } from '../opening-deal.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const { cards: catalog } = JSON.parse(readFileSync(new URL('../docs/catalog/cards.json', import.meta.url)));
const definition = id => Object.freeze(catalog.find(card => card.id === id));
const original = definition('card_16');
const webSpider = definition('card_54');
const raider = definition('card_62');
const titanGolem = definition('card_6_1');
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];

function deploy(state, spaceId, controller, definition, stats = {}) {
  const creature = { ...creatureWithPrintedStats(copy(definition.id), definition), ...stats };
  Object.assign(state.territories[spaceId], { owner: controller, creature });
  return creature;
}

test('Combat identity keeps entering, permanent and ordinary combat definitions independently addressable', () => {
  const captured = captureCreatureIdentity(original);
  const temporary = Object.freeze({ ...captured, combatDefinition: webSpider });
  assert(Object.isFrozen(captured));
  assert.equal(captured.enteringDefinition, original);
  assert.equal(captured.permanentDefinition, original);
  assert.equal(captured.combatDefinition, original);
  assert.equal(temporary.enteringDefinition, original);
  assert.equal(temporary.permanentDefinition, original);
  assert.equal(temporary.combatDefinition, webSpider);
});

for (const controller of ['player', 'rival']) {
  test(`${controller} resets a permanent form in place and only its later destruction changes the death ledger`, () => {
    const state = createInitialState();
    const spaceId = 1;
    const resident = deploy(state, spaceId, controller, original, { attack: 53, health: 8, maxHealth: 80 });
    const entering = resident.instance;
    const tile = state.territories[spaceId];
    const equipment = Object.freeze({ instance: copy('card_249') });
    resident.equipment = equipment;
    tile.level = 4;
    state.commandSpaces.push(spaceId);
    const status = makeStatus('poison', 'card_372', spaceId, controller, state);
    assert(applyStatus(state, status));
    const funds = state.participants[controller].crystals;
    const source = { kind: 'activated-ability', actor: controller, cardId: original.id };

    const event = transformBoardCreature(state, spaceId, webSpider, source);

    assert.deepEqual(event, { type: 'permanent_transformation', controller, spaceId, instanceId: entering.instanceId,
      fromCardId: original.id, toCardId: webSpider.id, previousStats: { attack: 53, health: 8, maxHealth: 80 },
      stats: { attack: 30, health: 40, maxHealth: 40 }, clearedStatusId: 'poison', source });
    assert.equal(tile.status, undefined, 'A transformed Web Spider does not receive its entry Status');
    assert.equal(tile.creature, resident);
    assert.equal(resident.equipment, equipment);
    assert.equal(entering.cardId, original.id);
    assert.equal(resident.instance.cardId, webSpider.id);
    assert.equal(resident.instance.instanceId, entering.instanceId);
    assert(Object.isFrozen(resident.instance));
    assert.deepEqual([tile.owner, tile.level, tile.element], [controller, 4, 'Fire']);
    assert.equal(state.participants[controller].crystals, funds);
    assert.deepEqual(state.commandSpaces, [spaceId]);
    assert.equal(state.destructionCount, 0);
    assert.equal(state.creatureDeaths.length, 0);

    assert(transformBoardCreature(state, spaceId, raider, source));
    assert.equal(state.quickAction, null, 'A transformed Raider does not get a Quick action');
    const death = destroyBoardCreature(state, spaceId, { actor: controller, cardId: 'card_333' });
    assert.equal(death.cardId, raider.id);
    assert.equal(death.instance.instanceId, entering.instanceId);
    assert.deepEqual(death.previousStats, { attack: 50, health: 40, maxHealth: 40 });
    assert.equal(state.destructionCount, 1);
  });
}

test('Permanent transformation can copy its current definition and reset trained and injured stats', () => {
  const state = createInitialState();
  const resident = deploy(state, 1, 'player', original, { attack: 53, health: 8, maxHealth: 80 });
  const instance = resident.instance;
  const event = transformBoardCreature(state, 1, original);
  assert.equal(event.fromCardId, event.toCardId);
  assert.equal(resident.instance, instance);
  assert.deepEqual(resident, creatureWithPrintedStats(instance, original));
});

test('Permanent transformation leaves vacant, special and dead positions unchanged and rejects an item definition', () => {
  const state = createInitialState();
  deploy(state, 1, 'player', original, { health: 0 });
  deploy(state, 3, 'rival', original);
  const before = JSON.stringify(state);
  assert.equal(transformBoardCreature(state, 0, webSpider), null);
  assert.equal(transformBoardCreature(state, 1, webSpider), null);
  assert.equal(transformBoardCreature(state, 2, webSpider), null);
  assert.equal(transformBoardCreature(state, 3, definition('card_249')), null);
  assert.equal(JSON.stringify(state), before);
});

for (const [controller, handCount, expectedZone] of [['player', 5, 'hand'], ['rival', 6, 'spent']]) {
  test(`${controller} returns a fresh permanent generated identity to ${expectedZone} after retreat`, () => {
    const state = createInitialState();
    const enemy = controller === 'player' ? 'rival' : 'player';
    const originId = 1;
    const destinationId = 3;
    const mover = deploy(state, originId, controller, original);
    deploy(state, destinationId, enemy, webSpider, { health: 100, maxHealth: 100 });
    const participant = state.participants[controller];
    for (let i = 0; i < handCount; i++) participant.hand.push(copy(original.id));
    const event = transformBoardCreature(state, originId, titanGolem);
    assert.equal(event.toCardId, titanGolem.id);
    assert.equal(mover.attack, 80);
    assert.equal(mover.health, 80);
    assert.equal(mover.maxHealth, 80);

    Object.assign(state.territories[originId], { owner: null, creature: null });
    const cards = Object.fromEntries([original, webSpider, titanGolem].map(card => [card.id, card]));
    const battle = prepareCombat(describeMovementCombat(state, originId, destinationId, controller, mover, cards));
    const result = settleCombat(state, battle, resolveCombat(battle), 6);
    const fresh = participant[expectedZone].at(-1);
    assert.equal(result.outcome, 'retreat');
    assert.equal(result.returned, expectedZone);
    assert.equal(fresh.cardId, titanGolem.id);
    assert.notEqual(fresh.instanceId, mover.instance.instanceId);
    assert.deepEqual(result.returnedCopy, { fromInstanceId: mover.instance.instanceId, instanceId: fresh.instanceId, cardId: titanGolem.id });
    assert.deepEqual(Object.keys(fresh).sort(), ['cardId', 'instanceId']);
    assert.equal(state.destructionCount, 0);
  });
}
