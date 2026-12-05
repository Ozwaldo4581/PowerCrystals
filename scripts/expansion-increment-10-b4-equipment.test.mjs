import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, commitEquipment, commitInvasion, completeInvasion } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const cards = Object.fromEntries([read('Power_Crystals_Fixed_Decks.json'), ...[...'abcdefghijk'].map(
  wave => read(`assets/power-crystals-expansion-${wave}.json`))]
  .flatMap(({ cards }) => cards.map(card => [card.id, card])));
const copy = id => expandRecipe({ [id]: 1 })[0];
const noRoll = () => assert.fail('Unexpected gameplay RNG use');
const opponent = side => side === 'player' ? 'rival' : 'player';
const otherRole = role => role === 'invader' ? 'defender' : 'invader';
const spaceId = 2;
const ids = Object.freeze({ priest: 'card_1', mercenary: 'card_16', rat: 'card_18', flyingClaw: 'card_31', dancingBlade: 'card_33',
  pickpocket: 'card_53', slime: 'card_111', ferryman: 'card_115', seaMonk: 'card_139', scholar: 'card_178',
  centaur: 'card_196', scrap: 'card_204', gift: 'card_209', horn: 'card_253', disc: 'card_258', pendant: 'card_265',
  rapier: 'card_271', fireScroll: 'card_274', bracer: 'card_276', claw: 'card_282', fang: 'card_283', dagger: 'card_285',
  vest: 'card_286', thornShield: 'card_312', halo: 'card_317', glove: 'card_318', batons: 'card_320', robe: 'card_323' });
const status = (id, cardId, target = spaceId, caster = 'player') =>
  makeStatus(id, cardId, target, caster, { round: 1, phase: PHASES.SPELL });

function fighter(controller, { creature = ids.mercenary, stats = {}, combatStatus } = {}) {
  const { name, element, affinities = [element], attack, health, maxHealth } = cards[creature];
  const instance = copy(creature);
  return { controller, cardId: creature, cardName: name, instance, instanceId: instance.instanceId,
    affinities, affinity: affinities.join(' + '), permanentAttack: attack, permanentCurrentHealth: health,
    permanentMaxHealth: maxHealth, adjacencyAttack: 0, terrainBonusHealth: 0, ...stats,
    ...(combatStatus && { combatStatus }) };
}

function quote(fighter, cardId) {
  if (!cardId) return null;
  const item = copy(cardId);
  const choice = checkEquipment({ id: fighter.controller, hand: [item], crystals: 500 }, fighter.cardId, item.instanceId, cards);
  assert(choice.ok, choice.reason);
  return choice.equipment;
}

function fixture(invader = {}, defender = {}) {
  const battle = { invader: fighter('player', invader), defender: fighter('rival', defender), spaceId, level: 2,
    terrain: 'Water', statusTiming: { round: 1, phase: PHASES.COMBAT } };
  const loadout = { invader: quote(battle.invader, invader.equipment), defender: quote(battle.defender, defender.equipment) };
  return { battle, loadout, encounter: prepareCombat(battle, loadout) };
}

const conflicts = encounter => encounter.equipmentEvents.filter(event => event.type === 'equipment_conflict');
const results = encounter => conflicts(encounter).map(event => [event.role, event.operation, event.outcome, event.reason]);
const run = encounter => resolveCombat(encounter, { rng: noRoll });

for (const role of ['invader', 'defender']) {
  const target = otherRole(role);
  const side = role === 'invader' ? 'player' : 'rival';
  const match = (actor, enemy) => role === 'invader' ? fixture(actor, enemy) : fixture(enemy, actor);

  test(`${side} Imp Claw and Imp Fang use all literal equipment categories`, () => {
    const cases = [
      ['weapon', ids.horn, true, false], ['armor', ids.vest, false, true], ['tool', ids.bracer, true, true],
      ['scroll', ids.fireScroll, true, false], ['ordinary assist', ids.rat, false, true],
      ['Equipment creature', ids.flyingClaw, false, true], ['empty slot', null, false, false],
    ];
    for (const [equipment, index] of [[ids.claw, 2], [ids.fang, 3]]) {
      for (const row of cases) {
        const [category, chosen] = row;
        const creature = chosen === ids.rat ? ids.slime : ids.mercenary;
        const { encounter, loadout } = match({ equipment }, { creature, equipment: chosen });
        const [event] = conflicts(encounter);
        const message = `${cards[equipment].name} versus ${category}`;
        assert.equal(event.sourceInstanceId, loadout[role].instance.instanceId, message);
        assert.equal(event.outcome, row[index] ? 'destroyed' : 'ineligible', message);
        assert.equal(event.reason, row[index] ? undefined : chosen ? 'category' : 'target-empty', message);
        assert.equal(encounter[target].equipment, row[index] ? null : loadout[target], message);
        assert.equal(encounter.originalEquipment[target], loadout[target], message);
      }
    }
  });

  test(`${side} Scrap Imp destroys all categories and cancels removed original item opportunities`, () => {
    for (const equipment of [ids.horn, ids.vest, ids.bracer, ids.fireScroll, ids.rat, ids.flyingClaw, ids.claw, ids.glove]) {
      const creature = equipment === ids.rat ? ids.slime : ids.mercenary;
      const { encounter, loadout } = match({ creature: ids.scrap, equipment: ids.vest }, { creature, equipment });
      assert.deepEqual(results(encounter), [[role, 'destroy', 'destroyed', undefined]], cards[equipment].name);
      assert.equal(conflicts(encounter)[0].equipment.instanceId, loadout[target].instance.instanceId);
      assert.deepEqual([encounter[target].equipment, encounter[target].equipmentAttack, encounter[target].equipmentHealth], [null, 0, 0]);
    }
    const { encounter } = match({ creature: ids.scrap });
    assert.deepEqual(results(encounter), [[role, 'destroy', 'ineligible', 'target-empty']]);
  });

  test(`${side} Priest and Scholar protect the original equipment long enough for it to act`, () => {
    for (const creature of [ids.priest, ids.scholar]) {
      const { encounter, loadout } = match({ creature: ids.scrap, equipment: ids.vest }, { creature, equipment: ids.fang });
      assert.deepEqual(results(encounter), [[role, 'destroy', 'blocked', 'protected'], [target, 'destroy', 'destroyed', undefined]]);
      const [blocked, destroyed] = conflicts(encounter);
      assert.deepEqual([blocked.protection.cardId, blocked.protection.instanceId], [creature, encounter[target].instanceId]);
      assert.equal(destroyed.sourceInstanceId, loadout[target].instance.instanceId);
      assert.equal(encounter[target].equipment, loadout[target]);
      assert.equal(encounter[role].equipment, null);
    }
  });

  test(`${side} Iron Dagger, Halo Scroll and Battle Robe protect themselves and retain stats`, () => {
    const cases = [
      [ids.dagger, [30, 0, undefined]], [ids.halo, [0, 0, 30]], [ids.robe, [0, 30, undefined]],
    ];
    for (const [equipment, stats] of cases) {
      for (const source of [{ creature: ids.scrap }, { creature: ids.pickpocket }, { equipment: ids.glove }]) {
        const { encounter, loadout } = match(source, { equipment });
        const [event] = conflicts(encounter);
        assert.deepEqual([event.outcome, event.reason, event.protection.cardId, event.protection.instanceId],
          ['blocked', 'protected', equipment, loadout[target].instance.instanceId]);
        assert.equal(encounter[target].equipment, loadout[target]);
        assert.deepEqual([encounter[target].equipmentAttack, encounter[target].equipmentHealth, encounter[target].equipment.scrollAttack], stats);
      }
    }
    for (const [equipment, protectedEquipment] of [[ids.claw, ids.dagger], [ids.claw, ids.halo], [ids.fang, ids.robe]]) {
      const { encounter } = match({ equipment }, { equipment: protectedEquipment });
      assert.deepEqual(results(encounter), [[role, 'destroy', 'blocked', 'protected']]);
    }
  });

  test(`${side} Scholar uses ordinary assists without transferring their innate equipment protection`, () => {
    for (const creature of [ids.priest, ids.scholar]) {
      const supported = match({ creature: ids.scholar, equipment: creature });
      assert.equal(supported.encounter[role].equipment.assist, true);
      assert.equal(supported.encounter[role].equipment.equipmentCreature, undefined);
      assert.deepEqual([supported.encounter[role].equipmentAttack, supported.encounter[role].equipmentHealth],
        [cards[creature].attack, cards[creature].maxHealth]);
      const ordinary = match({ creature: ids.slime, equipment: creature }, { equipment: ids.fang });
      assert.equal(ordinary.encounter[role].equipment, null);
      assert.deepEqual(results(ordinary.encounter), [[target, 'destroy', 'destroyed', undefined]]);
    }
  });

  test(`${side} Pickpocket steals only from an occupied enemy slot with an empty current slot`, () => {
    for (const choice of [null, ids.vest]) {
      const { encounter, loadout } = match({ creature: ids.pickpocket, equipment: choice }, { equipment: ids.rapier });
      assert.deepEqual(results(encounter), [[role, 'steal', choice ? 'ineligible' : 'transferred', choice ? 'occupied' : undefined]]);
      assert.equal(encounter[role].equipment, choice ? loadout[role] : loadout[target]);
      assert.equal(encounter[target].equipment, choice ? loadout[target] : null);
    }
    const empty = match({ creature: ids.pickpocket });
    assert.deepEqual(results(empty.encounter), [[role, 'steal', 'ineligible', 'target-empty']]);
    const beforeEquipmentStage = match({ creature: ids.pickpocket }, { equipment: ids.glove });
    assert.deepEqual(results(beforeEquipmentStage.encounter), [[role, 'steal', 'transferred', undefined]]);
    assert.equal(beforeEquipmentStage.encounter[role].equipment, beforeEquipmentStage.loadout[target]);
  });

  test(`${side} Thief's Glove replaces itself only on successful theft`, () => {
    for (const [equipment, outcome, reason] of [[null, 'ineligible', 'target-empty'], [ids.dagger, 'blocked', 'protected'],
      [ids.rapier, 'transferred', undefined]]) {
      const { encounter, loadout } = match({ equipment: ids.glove }, { equipment });
      const success = outcome === 'transferred';
      assert.deepEqual(results(encounter), [[role, 'steal', outcome, reason]]);
      assert.equal(encounter[role].equipment, success ? loadout[target] : loadout[role]);
      assert.equal(encounter[target].equipment, success ? null : loadout[target]);
      assert.equal(encounter[role].equipmentAttack, success ? 30 : 0);
      if (success) assert.equal(conflicts(encounter)[0].displaced.instanceId, loadout[role].instance.instanceId);
    }
  });

  test(`${side} Gift Imp fills or replaces an opposing slot and respects protection`, () => {
    const cases = [
      [null, null, ids.mercenary, 'ineligible', 'source-empty'], [ids.horn, null, ids.mercenary, 'transferred', undefined],
      [ids.horn, ids.glove, ids.mercenary, 'transferred', undefined], [ids.horn, ids.dagger, ids.mercenary, 'blocked', 'protected'],
      [ids.horn, ids.vest, ids.priest, 'blocked', 'protected'], [ids.horn, null, ids.priest, 'transferred', undefined],
    ];
    for (const [gift, equipment, creature, outcome, reason] of cases) {
      const { encounter, loadout } = match({ creature: ids.gift, equipment: gift }, { creature, equipment });
      const success = outcome === 'transferred';
      assert.deepEqual(results(encounter), [[role, 'gift', outcome, reason]]);
      assert.equal(encounter[role].equipment, success ? null : loadout[role]);
      assert.equal(encounter[target].equipment, success ? loadout[role] : loadout[target]);
      if (success && equipment) assert.equal(conflicts(encounter)[0].displaced.instanceId, loadout[target].instance.instanceId);
    }
  });

  test(`${side} Blood Slime uses surviving printed Max Health up to 100 before its temporary assist stats`, () => {
    for (const [max, current, increase] of [[20, 9, 40], [92, 38, 8], [100, 38, 0]]) {
      const terrainBonusHealth = role === 'defender' ? 20 : 0;
      const { encounter } = match({ creature: ids.slime, equipment: ids.mercenary,
        stats: { permanentMaxHealth: max, permanentCurrentHealth: current, terrainBonusHealth } });
      const slime = encounter[role];
      assert.deepEqual([slime.beforeCombatMaxHealthIncrease ?? 0, slime.permanentMaxHealth, slime.permanentCurrentHealth],
        [increase, max + increase, current + increase]);
      assert.deepEqual([slime.exposedBaseHealth, slime.suppressedBaseHealth, slime.temporaryBonusHealth, slime.terrainBonusHealth],
        [current + increase, 0, 40, terrainBonusHealth]);
      assert.equal(slime.equipmentAttack, 40);
      assert.equal(survivingHealth(slime), current + increase);
    }
    const equipmentCreature = match({ creature: ids.slime, equipment: ids.dancingBlade });
    assert.equal(equipmentCreature.encounter[role].permanentMaxHealth, 20);
    assert.equal(equipmentCreature.encounter[role].temporaryBonusHealth, cards[ids.dancingBlade].maxHealth);
    const removed = match({ creature: ids.slime, equipment: ids.mercenary }, { equipment: ids.fang }).encounter;
    assert.equal(removed[role].equipment, null);
    assert.deepEqual([removed[role].permanentMaxHealth, removed[role].permanentCurrentHealth, removed[role].temporaryBonusHealth],
      [60, 60, 0]);
    assert.deepEqual(removed.equipmentEvents.map(event => event.type), ['before_combat_growth', 'equipment_conflict']);
  });

  test(`${side} forced equipment retains initiative, defense and eligible later effects`, () => {
    const stats = { permanentAttack: 20, permanentMaxHealth: 110, permanentCurrentHealth: 110 };
    const steal = equipment => match({ creature: ids.pickpocket, stats }, { equipment, stats });
    const initiative = steal(ids.dancingBlade).encounter;
    assert.equal(initiative[role].initiativeSource, 'equipment');
    assert.equal(run(initiative).strikes[0].role, role);
    const reflect = steal(ids.pendant);
    const reflected = run(reflect.encounter).strikes.find(strike => strike.role === target);
    assert.equal(reflected.response.kind, 'reflection');
    assert.equal(reflected.response.source.instanceId, reflect.loadout[target].instance.instanceId);
    assert.equal(reflected.response.source.controller, side);
    assert.equal(reflected.reflected.dealt, 20);
    const partial = match({ equipment: ids.glove, stats }, { equipment: ids.thornShield, stats }).encounter;
    assert.equal(run(partial).strikes.find(strike => strike.role === target).response.kind, 'half-reflection');
    assert.equal(run(steal(ids.batons).encounter).strikes.filter(strike => strike.role === role).length, 2);
    const hit = run(steal(ids.flyingClaw).encounter);
    assert.deepEqual([hit[target].combatStatus.id, hit[target].combatStatus.appliedBy], ['paralysis', side]);
  });
}

test('the defender Pickpocket uses a slot emptied by the invader before its opportunity', () => {
  const { encounter, loadout } = fixture({ creature: ids.scrap, equipment: ids.rapier }, { creature: ids.pickpocket, equipment: ids.vest });
  assert.deepEqual(results(encounter), [['invader', 'destroy', 'destroyed', undefined], ['defender', 'steal', 'transferred', undefined]]);
  assert.equal(encounter.originalEquipment.defender, loadout.defender);
  assert.equal(encounter.defender.equipment, loadout.invader);
  assert.equal(encounter.invader.equipment, null);
});

test('the defender Pickpocket sees a gift occupying its originally empty slot', () => {
  const { encounter, loadout } = fixture({ creature: ids.gift, equipment: ids.dagger }, { creature: ids.pickpocket });
  assert.deepEqual(results(encounter), [['invader', 'gift', 'transferred', undefined], ['defender', 'steal', 'ineligible', 'occupied']]);
  assert.equal(encounter.originalEquipment.defender, null);
  assert.equal(encounter.invader.equipment, null);
  assert.equal(encounter.defender.equipment, loadout.invader);
  assert.equal(encounter.defender.equipmentAttack, 30);
});

test('the original Imp Claw loses its opportunity after two Gift Imps move it out and back', () => {
  const { encounter, loadout } = fixture({ creature: ids.gift, equipment: ids.claw }, { creature: ids.gift, equipment: ids.fang });
  assert.deepEqual(results(encounter), [['invader', 'gift', 'transferred', undefined], ['defender', 'gift', 'transferred', undefined]]);
  const [first, second] = conflicts(encounter);
  assert.equal(first.equipment.instanceId, second.equipment.instanceId);
  assert.equal(first.displaced.instanceId, loadout.defender.instance.instanceId);
  assert.equal(encounter.invader.equipment, loadout.invader);
  assert.equal(encounter.defender.equipment, null);
});

test('the invader equipment stage precedes the defender equipment stage', () => {
  const { encounter, loadout } = fixture({ equipment: ids.claw }, { equipment: ids.fang });
  assert.deepEqual(results(encounter), [['invader', 'destroy', 'destroyed', undefined]]);
  assert.equal(encounter.invader.equipment, loadout.invader);
  assert.equal(encounter.defender.equipment, null);
});

test('Blood Slime cannot absorb an assist already destroyed by the invader creature', () => {
  const { encounter } = fixture({ creature: ids.scrap }, { creature: ids.slime, equipment: ids.mercenary,
    stats: { permanentCurrentHealth: 9 } });
  assert.deepEqual(results(encounter), [['invader', 'destroy', 'destroyed', undefined]]);
  const slime = encounter.defender;
  assert.deepEqual([slime.beforeCombatMaxHealthIncrease ?? 0, slime.permanentMaxHealth,
    slime.permanentCurrentHealth, slime.exposedBaseHealth, slime.temporaryBonusHealth], [0, 20, 9, 9, 0]);
});

test('forced transfers ignore recipient class restrictions and supporting creature requirements', () => {
  const forbidden = fixture({ creature: ids.gift, equipment: ids.fireScroll }, { creature: ids.scrap });
  const recipient = forbidden.battle.defender;
  const scroll = forbidden.loadout.invader.instance;
  assert.match(checkEquipment({ id: recipient.controller, crystals: 500, hand: [scroll] }, recipient.cardId, scroll.instanceId, cards).reason,
    /forbidden equipment category/i);
  assert.equal(forbidden.encounter.defender.equipment.instance, scroll);
  const attack = run(forbidden.encounter).strikes.find(strike => strike.role === 'defender');
  assert.deepEqual([attack.damageType, attack.scrollCriticalHit, attack.outgoing], ['scroll', true, 45]);

  const support = fixture({ creature: ids.pickpocket }, { creature: ids.slime, equipment: ids.gift });
  assert.equal(support.encounter.invader.equipment.instance, support.loadout.defender.instance);
  assert.deepEqual([support.encounter.invader.equipmentAttack, support.encounter.invader.equipmentHealth], [20, 20]);
  assert.deepEqual(results(support.encounter), [['invader', 'steal', 'transferred', undefined]]);
});

test('Bare Knuckles, Sea Monk and Paralysis suppress the appropriate sources', () => {
  const bare = fixture({ creature: ids.scrap, equipment: ids.claw }, { combatStatus: status('bare-knuckles', 'card_371'), equipment: ids.robe });
  const monk = fixture({ creature: ids.scrap, equipment: ids.fang }, { creature: ids.seaMonk, equipment: ids.dagger });
  for (const { encounter, loadout } of [bare, monk]) {
    assert(encounter.effectFree);
    assert.deepEqual(conflicts(encounter), []);
    assert.equal(encounter.invader.equipment, loadout.invader);
    assert.equal(encounter.defender.equipment, loadout.defender);
    assert.deepEqual([encounter.defender.equipmentAttack, encounter.defender.equipmentHealth], [0, 0]);
  }
  const paralysis = status('paralysis', 'card_418');
  const paralyzed = fixture({ creature: ids.scrap, combatStatus: paralysis }, { equipment: ids.vest });
  assert.deepEqual(conflicts(paralyzed.encounter), []);
  assert.equal(paralyzed.encounter.defender.equipmentHealth, 20);
  assert.deepEqual(run(paralyzed.encounter).strikes.map(strike => strike.role), ['defender']);

  const original = fixture({ creature: ids.scrap }, { creature: ids.priest, equipment: ids.vest });
  const disabledProtection = prepareCombat({ ...original.battle, territoryStatus: paralysis }, original.loadout);
  assert.deepEqual(results(disabledProtection), [['invader', 'destroy', 'destroyed', undefined]]);
  const item = original.loadout.defender.instance;
  const selection = checkEquipment({ id: 'rival', crystals: 500, hand: [item] }, ids.priest, item.instanceId, cards, undefined, paralysis);
  assert.match(selection.reason, /paralysis/i);
});

function board(visitor, { attacker = ids.mercenary, defender = ids.mercenary, attackHand = [], defenseHand = [],
  defenderStats = {}, territoryStatus, bounty = false } = {}) {
  const host = opponent(visitor);
  const state = createInitialState();
  const landing = Object.freeze({ id: 1, visitor, spaceId });
  Object.assign(state, { activeParticipant: visitor, turnOrder: [visitor, host], phase: PHASES.LANDING_DECISION,
    lastLanding: landing, hasRolled: true });
  const invading = state.participants[visitor], defending = state.participants[host];
  invading.position = spaceId;
  invading.crystals = defending.crystals = 500;
  const place = (position, controller, id, stats) => {
    const { attack, health, maxHealth } = cards[id];
    return Object.assign(state.territories[position], { owner: controller,
      creature: { instance: copy(id), attack, health, maxHealth, ...stats } });
  };
  const tile = place(spaceId, host, defender, defenderStats);
  tile.level = 2;
  if (attacker === ids.gift) place(9, visitor, ids.mercenary);
  if (territoryStatus) assert(applyStatus(state, status(territoryStatus, 'card_450', spaceId, host)));
  if (bounty) assert(applyStatus(state, status('bounty', 'card_394', visitor, visitor)));
  const advancing = copy(attacker);
  invading.hand = [...attackHand, advancing];
  defending.hand = [...defenseHand];
  const invasion = commitInvasion(state, visitor, landing, advancing.instanceId, cards);
  assert(invasion.ok, invasion.reason);
  return { state, invading, defending, tile };
}

function reveal({ state, invading, defending }, invader, defender) {
  const first = commitEquipment(state, invading.id, state.equipmentDecision, invader?.instanceId ?? null, cards, noRoll);
  assert(first.ok, first.reason);
  const second = commitEquipment(state, defending.id, state.equipmentDecision, defender?.instanceId ?? null, cards, noRoll);
  assert(second.ok, second.reason);
  return second.encounter;
}

function settle({ state }, encounter) {
  const completed = completeInvasion(state, encounter, { cardsById: cards, rng: noRoll });
  assert(completed.ok, completed.reason);
  return state.combatResult;
}

function findCopy(state, instance) {
  return Object.values(state.participants).flatMap(participant => ['hand', 'spent', 'drawPile'].flatMap(zone =>
    participant[zone].filter(card => card.instanceId === instance.instanceId).map(() => [participant.id, zone])));
}

for (const side of ['player', 'rival']) {
  test(`${side} two Thief's Gloves reveal distinctly, resolve once and preserve payment and consumption`, () => {
    const first = copy(ids.glove), second = copy(ids.glove);
    const game = board(side, { attackHand: [first], defenseHand: [second], defenderStats: { attack: 0, health: 90, maxHealth: 90 } });
    const { state, invading, defending } = game;
    assert.notEqual(first.instanceId, second.instanceId);
    const wallet = [invading.crystals, defending.crystals];
    const encounter = reveal(game, first, second);
    assert.deepEqual([invading.crystals, defending.crystals], wallet.map(balance => balance - 80));
    assert.deepEqual(results(encounter), [['invader', 'steal', 'transferred', undefined]]);
    assert.equal(encounter.originalEquipment.invader.instance, first);
    assert.equal(encounter.originalEquipment.defender.instance, second);
    assert.equal(encounter.invader.equipment.instance, second);
    assert.equal(encounter.defender.equipment, null);
    assert.deepEqual(findCopy(state, first), [[side, 'spent']]);
    assert.deepEqual(findCopy(state, second), []);

    const result = settle(game, encounter);
    const [revealed, operation, prepared] = result.record.events;
    assert.deepEqual([revealed.type, operation.type, prepared.type], ['equipment_reveal', 'equipment_conflict', 'prepare']);
    assert.deepEqual(revealed.equipmentCommitments.map(({ controller, instanceId, cost }) => [controller, instanceId, cost]),
      [[side, first.instanceId, 80], [defending.id, second.instanceId, 80]]);
    assert.equal(revealed.fighters.invader.equipment.instanceId, first.instanceId);
    assert.equal(revealed.fighters.defender.equipment.instanceId, second.instanceId);
    assert.equal(prepared.fighters.invader.equipment.instanceId, second.instanceId);
    assert.equal(prepared.fighters.defender.equipment, null);
    assert.deepEqual(findCopy(state, first), [[side, 'spent']]);
    assert.deepEqual(findCopy(state, second), [[side, 'spent']]);
    const settlement = result.record.events.find(event => event.type === 'settlement');
    assert.deepEqual(settlement.equipmentConsumptions.map(({ instanceId, reason }) => [instanceId, reason]),
      [[first.instanceId, 'displaced'], [second.instanceId, 'spent']]);
    assert.equal(state.destructionCount, 0);
    assert.equal(state.combatResult, result);
    assert.equal(completeInvasion(state, encounter, { cardsById: cards, rng: noRoll }).ok, false);
    assert(acknowledgeCombat(state, result));
  });

  test(`${side} destroys paid equipment without refund or Bounty, then settles the landing toll`, () => {
    const bracer = copy(ids.bracer), glove = copy(ids.glove);
    const game = board(side, { attacker: ids.scrap, attackHand: [bracer], defenseHand: [glove], bounty: true,
      defenderStats: { attack: 0, health: 100, maxHealth: 100 } });
    const { state, invading, defending, tile } = game;
    const before = [invading.crystals, defending.crystals];
    const encounter = reveal(game, bracer, glove);
    const toll = landingToll(state, side, spaceId);
    const result = settle(game, encounter);
    assert.deepEqual([result.outcome, result.toll, tile.owner, state.destructionCount, state.destructionHistory.length],
      ['retreat', toll, defending.id, 0, 0]);
    assert.deepEqual([invading.crystals, defending.crystals], [before[0] - cards[ids.bracer].costCrystals - toll,
      before[1] - cards[ids.glove].costCrystals + toll]);
    assert.deepEqual(findCopy(state, glove), [[defending.id, 'spent']]);
    assert.equal(result.record.events.some(event => event.type === 'timed_bounty' || event.type === 'death_checkpoint'), false);
  });

  test(`${side} receives Bounty for the actual creature death after equipment destruction`, () => {
    const glove = copy(ids.glove);
    const game = board(side, { attacker: ids.scrap, defenseHand: [glove], bounty: true,
      defenderStats: { attack: 0, health: 5 } });
    const { state, invading, defending, tile } = game;
    const victim = tile.creature.instance;
    const encounter = reveal(game, null, glove);
    const balance = invading.crystals;
    const result = settle(game, encounter);
    assert.deepEqual([result.outcome, result.toll, tile.owner, state.destructionCount], ['captured', null, side, 1]);
    assert.equal(invading.crystals, balance + 200);
    assert.deepEqual(state.destructionHistory.map(death => [death.instance, death.source.actor, death.source.cardId]),
      [[victim, side, ids.scrap]]);
    assert.deepEqual(findCopy(state, glove), [[defending.id, 'spent']]);
    assert.equal(result.record.events.filter(event => event.type === 'timed_bounty').length, 1);
  });

  test(`${side} uses a gifted Might Bracer with its post-commit hand count and no extra payment`, () => {
    const disc = copy(ids.disc), bracer = copy(ids.bracer);
    const game = board(side, { defender: ids.gift, attackHand: [disc, copy(ids.rat), copy(ids.rat)], defenseHand: [bracer],
      defenderStats: { health: 90, maxHealth: 90 } });
    const { state, invading, defending } = game;
    const before = [invading.crystals, defending.crystals];
    const encounter = reveal(game, disc, bracer);
    assert.deepEqual([invading.crystals, defending.crystals], [before[0] - cards[ids.disc].costCrystals,
      before[1] - cards[ids.bracer].costCrystals]);
    assert.equal(invading.hand.length, 2);
    assert.equal(encounter.invader.equipment.instance, bracer);
    assert.equal(encounter.invader.equipmentAttack, 20);
    assert.equal(encounter.defender.equipment, null);
    const result = settle(game, encounter);
    assert.deepEqual(result.equipmentReturns, []);
    assert.deepEqual(findCopy(state, disc), [[side, 'spent']]);
    assert.deepEqual(findCopy(state, bracer), [[side, 'spent']]);
  });

  test(`${side} transferred attack affects the paid response while preserving Ferryman's priority and final toll`, () => {
    const horn = copy(ids.horn), glove = copy(ids.glove);
    const game = board(side, { attackHand: [glove], defenseHand: [horn], defender: ids.ferryman, territoryStatus: 'paid-shield',
      defenderStats: { attack: 0, health: 90, maxHealth: 90 } });
    const { state, invading, defending, tile } = game;
    const encounter = reveal(game, glove, horn);
    assert.equal(encounter.invader.equipment.instance, horn);
    const [beforeInvader, beforeDefender] = [invading.crystals, defending.crystals];
    const toll = landingToll(state, side, spaceId);
    const result = settle(game, encounter);
    const [obligation] = result.fight.obligations;
    assert.deepEqual([obligation.amount, obligation.debtor, obligation.source.cardId], [120, defending.id, ids.ferryman]);
    assert.deepEqual([result.outcome, result.toll, tile.owner, tile.creature.health], ['retreat', toll, defending.id, 90]);
    assert.deepEqual([invading.crystals, defending.crystals], [beforeInvader - toll, beforeDefender - 120 + toll]);
    assert.deepEqual(result.record.events.slice(-2).map(event => event.type), ['combat_obligation', 'landing_toll']);
  });

  test(`${side} gifts an exact Returning Disc that takes priority over Centaur Archer's deck return`, () => {
    for (const full of [false, true]) {
      const disc = copy(ids.disc);
      const hand = full ? expandRecipe({ [ids.rat]: HAND_LIMIT }) : [];
      const game = board(side, { attacker: ids.gift, defender: ids.centaur, attackHand: [disc], defenseHand: hand,
        defenderStats: { attack: 0, health: 90, maxHealth: 90 } });
      const { state, defending } = game;
      const encounter = reveal(game, disc, null);
      assert.equal(encounter.defender.equipment.instance, disc);
      const result = settle(game, encounter);
      const [returned] = result.equipmentReturns;
      assert.deepEqual([returned.instanceId, returned.controller, returned.to], [disc.instanceId, defending.id, full ? 'spent' : 'hand']);
      assert.deepEqual(findCopy(state, disc), [[defending.id, full ? 'spent' : 'hand']]);
      assert.deepEqual(state.destructionHistory.map(death => [death.instance, death.source.actor]),
        [[encounter.invader.instance, defending.id]]);
    }
  });
}
