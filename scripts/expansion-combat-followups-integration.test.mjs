import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { acknowledgeCombat, commitEquipment, commitInvasion, completeInvasion, discardCard, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = Array.from('abcdefg', label => validateExpansionCards(readJson(`../assets/power-crystals-expansion-${label}.json`))).flat();
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const fresh = cardId => expandRecipe({ [cardId]: 1 })[0];

function field(state, spaceId, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: fresh(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

function invasion(invaderId, defenderId, options = {}) {
  const state = createInitialState();
  const visitor = options.visitor ?? 'player';
  const holder = visitor === 'player' ? 'rival' : 'player';
  const attacker = state.participants[visitor], defender = state.participants[holder];
  const spaceId = options.spaceId ?? 2;
  const tile = state.territories[spaceId];
  const landing = { id: 1, visitor, spaceId };
  Object.assign(state, { activeParticipant: visitor, phase: PHASES.LANDING_DECISION, hasRolled: true,
    turnOrder: [visitor, holder], lastLanding: landing });
  const setupTerritory = { Fire: 5, Water: 7, Earth: 8, Air: 9 };
  for (const affinity of cardsById[invaderId].summonRequirements?.ownedTerrains ?? []) {
    field(state, setupTerritory[affinity], visitor, 'card_16');
  }
  const invader = fresh(invaderId);
  const sacrifices = Array.from({ length: cardsById[invaderId].summonRequirements?.discardCount ?? 0 }, () => fresh('card_16'));
  const attackItem = options.attackItem && fresh(options.attackItem);
  const defenseItem = options.defenseItem && fresh(options.defenseItem);
  const attackHand = (options.attackHand ?? []).map(fresh), defenseHand = (options.defenseHand ?? []).map(fresh);
  Object.assign(attacker, { position: spaceId, crystals: 1000, hand: [invader, ...sacrifices, ...attackHand, ...(attackItem ? [attackItem] : [])] });
  Object.assign(defender, { crystals: 1000, hand: [...defenseHand, ...(defenseItem ? [defenseItem] : [])] });
  const occupant = field(state, spaceId, holder, defenderId, options.defenderStats);
  tile.level = options.level ?? 1;
  const fixture = { state, attacker, defender, spaceId, tile, occupant, visitor, holder, attackItem, defenseItem, attackHand, defenseHand };
  options.setup?.(fixture);

  const deployment = commitInvasion(state, visitor, landing, invader.instanceId, cardsById, sacrifices.map(card => card.instanceId));
  assert(deployment.ok, deployment.reason);
  const attack = commitEquipment(state, visitor, state.equipmentDecision, attackItem?.instanceId ?? null, cardsById);
  assert(attack.ok, attack.reason);
  const defense = commitEquipment(state, holder, state.equipmentDecision, defenseItem?.instanceId ?? null, cardsById);
  assert(defense.ok, defense.reason);
  return { ...fixture, encounter: defense.encounter };
}

function settle(fixture, rng = () => 0) {
  const result = completeInvasion(fixture.state, fixture.encounter, { rng });
  assert(result.ok, result.reason);
  return fixture.state.combatResult ?? result;
}

for (const visitor of ['player', 'rival']) {
  test(`${visitor} Temptress resolves each strike before the opponent's reply, and Drain Ring preserves other Attack`, () => {
    const f = invasion('card_228', 'card_16', { visitor, attackItem: 'card_320', defenderStats: { health: 100, maxHealth: 100 } });
    const result = settle(f);
    assert.deepEqual(result.fight.strikes.map(event => [event.role, event.attack, event.dealt]),
      [['invader', 40, 40], ['invader', 40, 40], ['defender', 0, 0]]);
    assert.equal(f.tile.creature.attack, 40);
    assert.deepEqual(result.record.events.filter(event => event.type === 'hit_effect').map(event => event.attempt), [1, 2]);

    const ring = invasion('card_16', 'card_16', { visitor, attackItem: 'card_303', defenseItem: 'card_289',
      defenderStats: { health: 90, maxHealth: 90 } });
    const drained = settle(ring);
    assert.deepEqual(drained.fight.strikes.map(event => [event.role, event.attack]), [['invader', 40], ['defender', 20]]);
    assert.equal(ring.tile.creature.attack, 0);
    assert(ring.attacker.spent.includes(ring.attackItem));
  });

  test(`${visitor} Fire Demon and Gulp Whale destroy from the surviving controller's hand exactly once`, () => {
    for (const cardId of ['card_61', 'card_110']) {
      const f = invasion(cardId, 'card_16', { visitor, attackHand: ['card_18', 'card_16'], defenderStats: { attack: 0, health: 90, maxHealth: 90 } });
      let rolls = 0;
      const result = settle(f, () => { rolls++; return 0.99; });
      assert.equal(rolls, 1);
      assert(f.attacker.spent.includes(f.attackHand[1]));
      assert(f.attacker.hand.includes(f.attackHand[0]));
      assert.equal(result.record.events.find(event => event.effect === 'destroy-hand-card').instanceId, f.attackHand[1].instanceId);
      assert(!completeInvasion(f.state, f.encounter).ok);

      const defended = invasion('card_18', cardId, { visitor, defenseHand: ['card_18'] });
      const opposingResult = settle(defended);
      assert(defended.defender.spent.includes(defended.defenseHand[0]));
      assert.equal(opposingResult.record.events.find(event => event.effect === 'destroy-hand-card').role, 'defender');
    }
  });

  test(`${visitor} Dusk Wight and Blood Midge resolve hit effects without scrolls or fully blocked damage`, () => {
    const sleep = invasion('card_63', 'card_16', { visitor, defenderStats: { attack: 0 } });
    const sleeping = settle(sleep);
    assert.deepEqual([sleep.tile.status.id, sleeping.outcome, sleeping.toll], ['sleep', 'retreat', 0]);

    const scroll = invasion('card_63', 'card_16', { visitor, attackItem: 'card_310', defenderStats: { attack: 0, health: 70, maxHealth: 70 } });
    assert.equal(settle(scroll).record.events.some(event => event.type === 'hit_effect'), false);
    assert(!scroll.tile.status);

    const blocked = invasion('card_116', 'card_16', { visitor, defenseItem: 'card_278', defenseHand: ['card_18'] });
    assert.equal(settle(blocked).record.events.some(event => event.type === 'hit_effect'), false);
    assert(blocked.defender.hand.includes(blocked.defenseHand[0]));

    const active = invasion('card_116', 'card_16', { visitor, attackItem: 'card_320', defenseHand: ['card_18', 'card_16'],
      defenderStats: { attack: 0, health: 90, maxHealth: 90 } });
    assert.deepEqual(settle(active).record.events.filter(event => event.effect === 'destroy-hand-card').map(event => event.instanceId),
      active.defenseHand.map(card => card.instanceId));
    assert.deepEqual(active.defender.spent, active.defenseHand);
  });

  test(`${visitor} Mushroom keeps capped growth and Clay Golem leaves a vacant land when its permanent loss is lethal`, () => {
    const f = invasion('card_18', 'card_120', { visitor, defenseItem: 'card_299', defenderStats: { health: 35, maxHealth: 95 } });
    const grown = settle(f);
    assert.equal(grown.outcome, 'defended');
    assert.equal(f.tile.creature, f.occupant);
    assert.deepEqual([f.occupant.health, f.occupant.maxHealth], [40, 100]);

    const mutual = invasion('card_16', 'card_81', { visitor, level: 3, defenderStats: { attack: 50, health: 5, maxHealth: 50 },
      defenseItem: 'card_303' });
    const result = settle(mutual);
    assert.deepEqual([result.outcome, result.toll, mutual.tile.owner, mutual.tile.level], ['vacant', null, null, 1]);
    assert.deepEqual(result.deaths.map(death => death.source.kind), ['combat-strike', 'combat-follow-up']);
    assert.equal(mutual.state.destructionCount, 2);
  });

  test(`${visitor} defending Merman suspends for the correct owner and resumes without drawing or paying twice`, () => {
    const draw = fresh('card_18');
    const f = invasion('card_18', 'card_145', { visitor, defenseItem: 'card_299', defenseHand: Array(6).fill('card_16'),
      setup: ({ defender }) => { defender.drawPile = [draw]; } });
    const pendingEffect = settle(f);
    assert(pendingEffect.awaitingDiscard);
    assert.equal(f.state.pendingDiscard.actor, f.holder);
    assert.deepEqual([f.state.activeParticipant, f.state.phase, f.state.battleHistory.length, f.state.tollObligation], [visitor, PHASES.DRAW, 0, null]);
    assert.equal(f.defender.hand.at(-1), draw);
    assert(!discardCard(f.state, visitor, f.defenseHand[0].instanceId, draw.instanceId).ok);
    assert(discardCard(f.state, f.holder, f.defenseHand[0].instanceId, draw.instanceId).ok);

    const result = settle(f);
    assert.equal(f.state.phase, PHASES.LANDING);
    assert.equal(f.state.battleHistory.length, 1);
    assert.equal(f.defender.hand.filter(card => card === draw).length, 1);
    assert.equal(f.defender.drawPile.length, 0);
    assert.equal(f.defender.spent.filter(card => card === f.defenseItem).length, 1);
    assert.equal(result.record.events.filter(event => event.effect === 'draw').length, 1);
    assert(!completeInvasion(f.state, f.encounter).ok);
    assert.equal(f.state.combatResult, result);
    assert(acknowledgeCombat(f.state, result));
  });

  test(`${visitor} Grove Warden and Harvest Plow improve the same reserved territory before toll`, () => {
    const f = invasion('card_18', 'card_168', { visitor, level: 3, defenseItem: 'card_306' });
    const result = settle(f);
    assert.deepEqual([result.outcome, f.tile.level, result.toll], ['defended', 5, landingToll(f.state, visitor, f.spaceId)]);
    assert.deepEqual(result.record.events.filter(event => event.effect === 'territory-level').map(event => [event.from, event.to]), [[3, 4], [4, 5]]);
    assert.deepEqual(f.state.territoryUpgrades, [3, 4].map((previousLevel, index) => ({ id: index + 1, actor: f.holder,
      spaceId: f.spaceId, element: f.tile.element, previousLevel, level: previousLevel + 1 })));
    assert.equal(completeInvasion(f.state, f.encounter).ok, false);
    assert.equal(f.state.territoryUpgrades.length, 2);

    const sapper = invasion('card_210', 'card_16', { visitor, level: 3, defenderStats: { attack: 0, health: 75, maxHealth: 75 } });
    assert.equal(settle(sapper).outcome, 'retreat');
    assert.equal(sapper.tile.level, 2);
    const air = invasion('card_210', 'card_16', { visitor, spaceId: 4, level: 3,
      defenderStats: { attack: 0, health: 75, maxHealth: 75 } });
    assert.equal(settle(air).outcome, 'retreat');
    assert.equal(air.tile.level, 3);
  });

  test(`${visitor} Gold Slime credits actual damage and Iron Eater counts a committed equipment creature`, () => {
    const physical = invasion('card_18', 'card_121', { visitor });
    const gold = settle(physical);
    assert.equal(gold.record.events.find(event => event.effect === 'crystals').amount, 100);
    assert.equal(physical.defender.crystals, 1100 + gold.toll);

    const scroll = invasion('card_16', 'card_121', { visitor, attackItem: 'card_310' });
    assert.equal(settle(scroll).record.events.some(event => event.effect === 'crystals'), false);

    const eater = invasion('card_222', 'card_16', { visitor, attackItem: 'card_299', defenseItem: 'card_33',
      defenderStats: { health: 10, maxHealth: 10, attack: 0 } });
    const growth = settle(eater);
    assert.equal(growth.outcome, 'captured');
    assert.deepEqual([eater.tile.creature.attack, eater.tile.creature.health, eater.tile.creature.maxHealth], [50, 50, 50]);
    assert(eater.defender.spent.includes(eater.defenseItem));
  });

  test(`${visitor} deployed Venom Troll weakens Air allies without weakening an Air card invading from hand`, () => {
    const f = invasion('card_235', 'card_235', { visitor, spaceId: 4,
      setup: ({ state, holder }) => { field(state, 13, holder, 'card_166'); } });
    assert.deepEqual([f.encounter.invader.combatAttack, f.encounter.defender.combatAttack], [30, 20]);
    const result = settle(f);
    assert.equal(result.outcome, 'retreat');
    assert.equal(f.tile.status.id, 'half-toll');
    assert.equal(result.record.events.filter(event => event.statusId === 'half-toll').length, 2);
  });

  test(`${visitor} Venom Troll's physical hit applies Poison before the current battle's regeneration`, () => {
    const f = invasion('card_166', 'card_50', { visitor, defenderStats: { attack: 0, health: 80, maxHealth: 80 } });
    const result = settle(f);
    assert.deepEqual(result.record.events.filter(event => ['hit_effect', 'poison', 'regeneration'].includes(event.type))
      .map(event => [event.type, event.dealt, event.from, event.to]), [
      ['hit_effect', undefined, undefined, undefined], ['poison', 24, 30, 6], ['regeneration', undefined, 6, 80],
    ]);
    assert.deepEqual([f.tile.status.id, f.tile.status.appliedBy, f.tile.creature.health], ['poison', visitor, 80]);
  });

  test(`${visitor} Centaur Archer returns effective equipment once and honors an item's own destination`, () => {
    const returning = invasion('card_196', 'card_16', { visitor, attackItem: 'card_258',
      defenderStats: { attack: 0, health: 80, maxHealth: 80 } });
    const first = settle(returning);
    assert.equal(first.equipmentReturns[0].to, 'hand');
    assert.equal(returning.attacker.hand.filter(card => card === returning.attackItem).length, 1);
    assert(!returning.attacker.spent.includes(returning.attackItem));

    const deck = invasion('card_196', 'card_16', { visitor, attackItem: 'card_299',
      defenderStats: { attack: 0, health: 80, maxHealth: 80 } });
    const second = settle(deck);
    assert.equal(second.equipmentReturns[0].to, 'deck');
    assert.equal(deck.attacker.drawPile.filter(card => card === deck.attackItem).length, 1);
    assert(!deck.attacker.spent.includes(deck.attackItem));

    const support = invasion('card_196', 'card_16', { visitor, attackItem: 'card_33',
      defenderStats: { attack: 0, health: 80, maxHealth: 80 } });
    assert.deepEqual(settle(support).equipmentReturns, []);
    assert.equal(support.attacker.spent.filter(card => card === support.attackItem).length, 1);

    const full = invasion('card_18', 'card_196', { visitor, defenseItem: 'card_258', defenseHand: Array(6).fill('card_16') });
    assert.equal(settle(full).equipmentReturns[0].to, 'spent');
    assert.equal(full.defender.spent.filter(card => card === full.defenseItem).length, 1);
    assert.equal(full.defender.hand.length, 6);
  });
}
