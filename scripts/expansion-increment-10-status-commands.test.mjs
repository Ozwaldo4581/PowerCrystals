import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { landingToll } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { PHASES, checkActivatedAbility, checkInvasion, checkSummon, commitEquipment, commitInvasion, commitSpell, completeInvasion,
  executeTerritoryCommand, previewSpell, previewTerritoryCommand, summonCreature } from '../rules.js';
import { applyStatus, expirePhaseStatuses, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const cards = Object.fromEntries([
  ...read('Power_Crystals_Fixed_Decks.json').cards,
  ...[...'abcdefghij'].flatMap(wave => read(`assets/power-crystals-expansion-${wave}.json`).cards),
].map(card => [card.id, card]));
const fresh = id => expandRecipe({ [id]: 1 })[0];
const opponent = actor => actor === 'player' ? 'rival' : 'player';
const source = 2;
const target = 3;
const activate = id => ({ spaceId: source, kind: 'activate', target: id });

function board(actor, phase = PHASES.LANDING) {
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, opponent(actor)], phase,
    commandSpaces: [source], hasRolled: phase !== PHASES.SPELL });
  Object.assign(state.participants[actor], { position: source, crystals: 500 });
  state.participants[opponent(actor)].crystals = 500;
  return state;
}

function occupy(state, spaceId, owner, cardId = 'card_16', stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: fresh(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

function give(state, actor, cardId) {
  const instance = fresh(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function addStatus(state, id, target, actor) {
  const status = makeStatus(id, 'fixture', target, actor, state);
  assert(applyStatus(state, status));
  return status;
}

function cast(state, actor, instance, id) {
  const quote = previewSpell(state, actor, instance.instanceId, id, cards);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, actor, instance.instanceId, id, cards, quote);
  assert(result.ok, result.reason);
  return { quote, result };
}

function startInvasion(state, actor, invader) {
  state.phase = PHASES.LANDING_DECISION;
  state.lastLanding = Object.freeze({ id: 1, visitor: actor, spaceId: source });
  const quote = checkInvasion(state, actor, invader.instanceId, cards);
  assert(quote.ok, quote.reason);
  assert(commitInvasion(state, actor, state.lastLanding, invader.instanceId, cards, undefined, quote).ok);
  return quote;
}

for (const actor of ['player', 'rival']) {
  const enemy = opponent(actor);

  test(`${actor}: Alchemist pays 50 C for one legal Paralysis application`, () => {
    const state = board(actor);
    const participant = state.participants[actor];
    occupy(state, source, actor, 'card_124');
    const creature = occupy(state, target, enemy);
    occupy(state, 4, enemy, 'card_11');
    occupy(state, 5, enemy);
    occupy(state, 7, enemy, 'card_248');
    addStatus(state, 'paralysis', 4, actor);
    addStatus(state, 'land-ward', 5, enemy);
    addStatus(state, 'poison', target, enemy);
    const guard = addStatus(state, 'spell-guard', enemy, enemy);
    for (const [space, reason] of [[4, /Stone Giant/], [5, /Land Ward/], [7, /Rune Mage/]]) {
      assert.match(previewTerritoryCommand(state, actor, activate(space), cards).reason, reason);
    }
    participant.crystals = 49;
    assert.match(checkActivatedAbility(state, actor, source, cards).reason, /Requires 50 crystals/);
    participant.crystals = 50;
    const quote = previewTerritoryCommand(state, actor, activate(target), cards);
    assert(quote.ok, quote.reason);
    assert.equal(quote.cost, 50);
    assert.match(quote.summary, /Replaces Poison/);
    const result = executeTerritoryCommand(state, actor, activate(target), cards, { expected: quote });
    assert(result.ok, result.reason);
    assert.equal(participant.crystals, 0);
    assert(state.boardActionUsed);
    assert(!executeTerritoryCommand(state, actor, activate(target), cards).ok);
    assert.deepEqual(state.territories[target].status,
      makeStatus('paralysis', 'card_124', target, actor, state));
    assert.equal(state.territories[target].creature, creature);
    assert.equal((state.participants[enemy].statuses[0] ?? null), guard);
    assert.equal(state.combatResult, null);
    assert.equal(state.destructionHistory.length, 0);
  });

  test(`${actor}: Paralysis blocks Alchemist activation and ordinary movement clears its status`, () => {
    const state = board(actor);
    const creature = occupy(state, source, actor, 'card_124');
    const paralysis = addStatus(state, 'paralysis', source, enemy);
    state.round += 5;
    expirePhaseStatuses(state, PHASES.LANDING);
    assert.equal(state.territories[source].status, paralysis);
    assert.match(previewTerritoryCommand(state, actor, activate(source), cards).reason, /Paralysis/);
    assert(!executeTerritoryCommand(state, actor, activate(source), cards).ok);
    assert.equal(state.participants[actor].crystals, 500);
    assert.equal(state.boardActionUsed, false);
    const move = { kind: 'move', spaceId: source, target };
    const quote = previewTerritoryCommand(state, actor, move, cards);
    assert(quote.ok, quote.reason);
    assert(executeTerritoryCommand(state, actor, move, cards, { expected: quote }).ok);
    assert.equal(state.territories[source].status, undefined);
    assert.equal(state.territories[target].status, undefined);
    assert.deepEqual(state.territories[target].creature, creature);
  });

  test(`${actor}: Stun Curse and Bare Knuckles alternate in one slot, preserving Extra cast`, () => {
    for (const original of ['poison', 'sleep', 'mirror-ward', 'paid-shield', 'death-sentence', 'terrain-bond']) {
      const state = board(actor, PHASES.SPELL);
      const creature = occupy(state, target, enemy);
      addStatus(state, original, target, enemy);
      const stun = give(state, actor, 'card_418');
      const knuckles = give(state, actor, 'card_371');
      const lastStun = give(state, actor, 'card_418');
      for (const [instance, statusId] of [[stun, 'paralysis'], [knuckles, 'bare-knuckles'], [lastStun, 'paralysis']]) {
        const { quote } = cast(state, actor, instance, target);
        assert.equal(quote.extraCast, true);
        assert.equal(quote.cost, 50);
        assert.equal(state.phase, PHASES.SPELL);
        assert.deepEqual(state.territories[target].status, makeStatus(statusId, instance.cardId, target, actor, state));
      }
      assert.equal(state.territories[target].creature, creature);
      assert.equal(state.participants[actor].crystals, 350);
      assert.deepEqual(state.participants[actor].spent, [stun, knuckles, lastStun]);
      assert.equal(state.battleHistory.length, 0);
      assert.equal(state.destructionHistory.length, 0);
    }
  });

  test(`${actor}: spell protections distinguish creature, territory, participant and cleansing targets`, () => {
    const state = board(actor, PHASES.SPELL);
    occupy(state, source, enemy, 'card_11');
    occupy(state, target, enemy, 'card_248');
    occupy(state, 4, enemy);
    occupy(state, 5, enemy);
    occupy(state, 7, actor);
    addStatus(state, 'paralysis', source, enemy);
    addStatus(state, 'poison', 4, enemy);
    addStatus(state, 'land-ward', 5, enemy);
    const curseWard = addStatus(state, 'curse-ward', enemy, enemy);
    const stun = give(state, actor, 'card_418');
    const knuckles = give(state, actor, 'card_371');
    const cleanse = give(state, actor, 'card_342');
    for (const [id, reason] of [[source, /Stone Giant/], [target, /Rune Mage/], [4, /Curse Ward/], [5, /Land Ward/]]) {
      assert.match(previewSpell(state, actor, stun.instanceId, id, cards).reason, reason);
    }
    assert.match(previewSpell(state, actor, knuckles.instanceId, 5, cards).reason, /Land Ward/);
    cast(state, actor, cleanse, 5);
    assert.equal(state.territories[5].status, undefined);
    const guard = addStatus(state, 'spell-guard', enemy, enemy);
    cast(state, actor, knuckles, target);
    assert.equal(state.territories[target].status.id, 'bare-knuckles');
    cast(state, actor, stun, 5);
    assert.equal(state.territories[5].status.id, 'paralysis');
    assert.deepEqual(state.participants[enemy].statuses, [curseWard, guard]);
    const playerTarget = give(state, actor, 'card_372');
    const cost = state.participants[actor].crystals;
    const { quote, result } = cast(state, actor, playerTarget, enemy);
    assert.equal(quote.automaticProtection.timing, 'after-payment');
    assert(result.effectResult.negated);
    assert.equal(state.participants[actor].crystals, cost - quote.cost);
    assert.deepEqual(state.participants[enemy].statuses, [curseWard]);
  });

  test(`${enemy}: equipment selection rejects entering Paralysis and permits passing`, () => {
    const state = board(actor);
    occupy(state, source, enemy);
    addStatus(state, 'paralysis', source, actor);
    const invader = give(state, actor, 'card_16');
    const equipment = give(state, enemy, 'card_253');
    startInvasion(state, actor, invader);
    assert(commitEquipment(state, actor, state.equipmentDecision, null, cards).ok);
    const decision = state.equipmentDecision;
    const choice = commitEquipment(state, enemy, decision, equipment.instanceId, cards);
    assert.match(choice.reason, /Paralysis/);
    assert.equal(state.equipmentDecision, decision);
    assert.equal(state.participants[enemy].crystals, 500);
    assert.deepEqual(state.participants[enemy].hand, [equipment]);
    assert(commitEquipment(state, enemy, decision, null, cards).ok);
  });

  test(`${actor}: an external Ward Stone protects a paralyzed creature from spell damage`, () => {
    const state = board(actor, PHASES.SPELL);
    const creature = occupy(state, target, enemy);
    occupy(state, 7, enemy, 'card_9');
    const paralysis = addStatus(state, 'paralysis', target, actor);
    const spark = give(state, actor, 'card_481');
    cast(state, actor, spark, target);
    assert.equal(creature.health, creature.maxHealth);
    assert.equal(state.territories[target].status, paralysis);
  });

  test(`${actor}: Web Spider applies Terrain Bond on hand entry and clears it on movement`, () => {
    const state = board(actor);
    const instance = give(state, actor, 'card_54');
    const quote = checkSummon(state, actor, instance.instanceId, cards);
    assert.equal(quote.entryStatusId, 'terrain-bond');
    assert(summonCreature(state, actor, instance.instanceId, cards, undefined, quote).ok);
    assert.deepEqual(state.territories[source].status, makeStatus('terrain-bond', 'card_54', source, actor, state));
    state.boardActionUsed = false;
    const move = { kind: 'move', spaceId: source, target };
    assert(executeTerritoryCommand(state, actor, move, cards).ok);
    assert.equal(state.territories[target].creature.instance, instance);
    assert.equal(state.territories[target].status, undefined);
  });

  test(`${actor}: a capturing Web Spider applies Terrain Bond after settling combat`, () => {
    const state = board(actor);
    occupy(state, source, enemy, 'card_16', { attack: 0, health: 1 });
    addStatus(state, 'bare-knuckles', source, enemy);
    const invader = give(state, actor, 'card_54');
    assert.equal(startInvasion(state, actor, invader).entryStatusId, 'terrain-bond');
    assert.equal(state.territories[source].status.id, 'bare-knuckles');
    assert(commitEquipment(state, actor, state.equipmentDecision, null, cards).ok);
    const { encounter } = commitEquipment(state, enemy, state.equipmentDecision, null, cards);
    assert(completeInvasion(state, encounter, { cardsById: cards }).ok);
    assert.equal(state.combatResult.outcome, 'captured');
    assert.equal(state.territories[source].owner, actor);
    assert.equal(state.territories[source].creature.instance, invader);
    assert.deepEqual(state.territories[source].status, makeStatus('terrain-bond', 'card_54', source, actor, state));
    assert.equal(state.combatResult.toll, null);
  });

  test(`${actor}: Winged Duelist prevents a counterattack without undoing the defender's equipment`, () => {
    const state = board(actor);
    occupy(state, source, enemy);
    occupy(state, 9, actor);
    const duelist = give(state, actor, 'card_218');
    const item = give(state, enemy, 'card_258');
    startInvasion(state, actor, duelist);
    assert(commitEquipment(state, actor, state.equipmentDecision, null, cards).ok);
    const { encounter } = commitEquipment(state, enemy, state.equipmentDecision, item.instanceId, cards);
    assert.equal(encounter.defender.equipment.instance, item);
    assert.equal(encounter.defender.temporaryBonusHealth, 10);
    assert.equal(state.participants[enemy].crystals, 460);
    assert.equal(state.participants[enemy].hand.includes(item), false);
    assert(completeInvasion(state, encounter, { cardsById: cards }).ok);
    assert(!completeInvasion(state, encounter, { cardsById: cards }).ok);
    const { fight, outcome, toll } = state.combatResult;
    assert.deepEqual(fight.strikes.map(strike => strike.role), ['invader']);
    assert(fight.events.some(event => event.type === 'attack_suppressed' && event.role === 'defender'));
    assert.equal(fight.defender.exposedBaseHealth, 20, 'The previously committed item absorbed the first 10 damage');
    assert.equal(state.territories[source].status.id, 'paralysis');
    assert.equal(state.territories[source].owner, enemy);
    assert.equal(outcome, 'retreat');
    assert.equal(toll, landingToll(state, actor, source));
    assert.equal(state.participants[enemy].crystals, 460 + toll);
    assert.deepEqual(state.participants[enemy].hand, [item]);
    assert(!state.participants[enemy].spent.includes(item));
    assert.equal(state.destructionHistory.length, 0);
  });

  test(`${actor}: Paralysis preserves an already granted Quick action for eligible commands`, () => {
    const state = board(actor);
    const instance = give(state, actor, 'card_77');
    const quote = checkSummon(state, actor, instance.instanceId, cards);
    assert.equal(quote.grantsQuickAction, true);
    assert(summonCreature(state, actor, instance.instanceId, cards, undefined, quote).ok);
    assert(state.quickAction);
    addStatus(state, 'paralysis', source, enemy);
    assert.match(checkActivatedAbility(state, actor, source, cards).reason, /Paralysis/);
    assert(executeTerritoryCommand(state, actor, { kind: 'improve', spaceId: source, target: 2 }, cards).ok);
    assert.equal(state.territories[source].level, 2);
    assert.equal(state.quickAction, null);
  });

  test(`${enemy}: Sleep disables toll without disabling an activated ability or equipment`, () => {
    const state = board(actor);
    occupy(state, source, actor, 'card_124');
    occupy(state, target, enemy);
    addStatus(state, 'sleep', source, enemy);
    assert.equal(landingToll(state, enemy, source), 0);
    assert(checkActivatedAbility(state, actor, source, cards).ok);
    state.activeParticipant = enemy;
    state.participants[enemy].position = source;
    const invader = give(state, enemy, 'card_16');
    const item = give(state, actor, 'card_253');
    startInvasion(state, enemy, invader);
    assert(commitEquipment(state, enemy, state.equipmentDecision, null, cards).ok);
    const { encounter } = commitEquipment(state, actor, state.equipmentDecision, item.instanceId, cards);
    assert.equal(encounter.defender.equipment.instance, item);
  });
}
