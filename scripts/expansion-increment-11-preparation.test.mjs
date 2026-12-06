import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { INITIATIVE, applyPhysicalDamage, combatSetupOutcomes, describeMovementCombat, prepareCombat, sampleCombatSetup,
  survivingHealth } from '../combat.js';
import { healCombatHealth } from '../combat-preparation.js';
import { checkEquipment } from '../equipment.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const assetDir = new URL('../assets/', import.meta.url);
const cards = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json',
  ...readdirSync(assetDir).filter(file => /^power-crystals-.+\.json$/.test(file)).map(file => `../assets/${file}`)]
  .flatMap(file => read(file).cards.map(card => [card.id, card])));
const id = number => `card_${number}`;

function creature(number, controller, overrides) {
  const { id: cardId, attack, health, maxHealth } = cards[id(number)];
  return { instance: Object.freeze({ instanceId: `${controller}/${cardId}`, cardId }), attack, health, maxHealth, ...overrides };
}

function setup(invader, defender, { left, right, territoryStatus, statuses, handCounts = {}, element = 'Earth', level = 3,
  actor = 'player' } = {}) {
  const state = createInitialState();
  const [spaceId, originId] = Object.keys(state.territories).map(Number);
  const owner = actor === 'player' ? 'rival' : 'player';
  Object.assign(state.territories[spaceId], { owner, element, level, status: territoryStatus,
    creature: creature(defender, owner, right) });
  for (const [controller, participant] of Object.entries(state.participants)) {
    participant.statuses = statuses?.[controller] ? [statuses[controller]] : [];
    participant.hand = Array.from({ length: handCounts[controller] ?? 4 }, (_, index) => ({
      cardId: 'card_18', instanceId: `${controller}/hand/${index}`,
    }));
  }
  return describeMovementCombat(state, originId, spaceId, actor, creature(invader, actor, left), cards);
}

function equipment(number, wearer, label = 'equipment') {
  const copy = { cardId: id(number), instanceId: `${label}/${number}` };
  const quote = checkEquipment({ hand: [copy], crystals: 500 }, id(wearer), copy.instanceId, cards);
  assert.equal(quote.ok, true, quote.reason);
  return quote.equipment;
}

const identity = fighter => [fighter.identity.enteringDefinition.id, fighter.identity.permanentDefinition.id, fighter.identity.combatDefinition.id];
const pools = fighter => [fighter.exposedBaseHealth, fighter.suppressedBaseHealth, fighter.temporaryBonusHealth, fighter.terrainBonusHealth];
const formIds = events => events.map(({ role, layer, from, to }) => [role, layer, from.cardId, to.cardId]);

test('two Copycats use their captured printed definitions once, preserving both permanent instances and injuries', () => {
  const battle = setup(13, 13, { left: { attack: 60, health: 37, maxHealth: 50 }, right: { attack: 20, health: 15, maxHealth: 60 } });
  const fight = prepareCombat(battle);
  assert.deepEqual(formIds(fight.formEvents), [
    ['invader', 'intrinsic', 'card_13', 'card_13'],
    ['defender', 'intrinsic', 'card_13', 'card_13'],
  ]);
  assert.deepEqual([fight.invader.combatAttack, fight.defender.combatAttack], [0, 0]);
  assert.deepEqual(pools(fight.invader), [30, 7, 0, 0]);
  assert.deepEqual(pools(fight.defender), [15, 0, 15, 0]);
  for (const role of ['invader', 'defender']) {
    assert.equal(fight[role].instance, battle[role].instance);
    assert.deepEqual(identity(fight[role]), ['card_13', 'card_13', 'card_13']);
  }
});

test('Copycat snapshots opposing permanent form before Beast Form and copies no stats, status, or equipment', () => {
  const battle = setup(13, 18, { left: { attack: 70, health: 20, maxHealth: 80 },
    right: { attack: 55, health: 7, maxHealth: 60 }, territoryStatus: { id: 'battle-fervor' },
    statuses: { rival: { id: 'beast-form', sourceCardId: 'card_413', appliedBy: 'player' } } });
  const sword = equipment(254, 18);
  const fight = prepareCombat(battle, { defender: sword });
  assert.deepEqual(formIds(fight.formEvents), [
    ['invader', 'intrinsic', 'card_13', 'card_18'],
    ['defender', 'player status', 'card_18', 'card_56'],
  ]);
  assert.deepEqual(identity(fight.invader), ['card_13', 'card_13', 'card_18']);
  assert.deepEqual(identity(fight.defender), ['card_18', 'card_18', 'card_56']);
  assert.deepEqual([fight.invader.combatAttack, fight.invader.currentMaxHealth, fight.invader.permanentMaxHealth], [20, 10, 80]);
  assert.deepEqual(pools(fight.invader), [10, 10, 0, 0]);
  assert.deepEqual([fight.invader.initiative, fight.defender.initiative], [INITIATIVE.FIRST, INITIATIVE.ORDINARY]);
  assert.deepEqual([fight.invader.equipment, fight.defender.equipment], [null, sword]);
  assert.equal(fight.defender.combatAttack, 120);
  assert.deepEqual([fight.formEvents[1].statusId, fight.formEvents[1].appliedBy], ['beast-form', 'player']);
});

test('Copycat can copy an existing legal Special definition without gaining a new Before combat opportunity', () => {
  const special = prepareCombat(setup(13, 240, { right: { attack: 80, health: 5, maxHealth: 90 } }));
  assert.equal(special.invader.identity.combatDefinition, cards.card_240);
  assert.deepEqual([special.invader.currentBaseAttack, special.invader.currentMaxHealth], [50, 40]);
  assert.deepEqual(special.invader.affinities, ['Fire', 'Earth']);

  const defenderEquipment = equipment(261, 204);
  const fight = prepareCombat(setup(13, 204, { territoryStatus: { id: 'paralysis' } }), { defender: defenderEquipment });
  assert.equal(fight.invader.cardId, 'card_204');
  assert.equal(fight.defender.equipment, defenderEquipment);
  assert.equal(fight.equipmentEvents.length, 0);
});

test('Ghoul reads the shared combat territory status, with Paralysis suppressing its intrinsic layer', () => {
  const plain = prepareCombat(setup(176, 176));
  assert.equal(plain.formEvents, undefined);
  const afflicted = prepareCombat(setup(176, 176, { territoryStatus: { id: 'poison' }, right: { health: 48, maxHealth: 70 } }));
  assert.deepEqual(formIds(afflicted.formEvents), [
    ['invader', 'intrinsic', 'card_176', 'card_187'],
    ['defender', 'intrinsic', 'card_176', 'card_187'],
  ]);
  assert.deepEqual(pools(afflicted.defender), [40, 8, 0, 30]);
  const paralyzed = prepareCombat(setup(176, 176, { territoryStatus: { id: 'paralysis' } }));
  assert.equal(paralyzed.invader.cardId, 'card_187');
  assert.equal(paralyzed.defender.cardId, 'card_176');
  const effectFree = prepareCombat(setup(176, 176, { territoryStatus: { id: 'bare-knuckles' } }));
  assert.equal(effectFree.formEvents, undefined);
});

test('intrinsic, Beast Form and Shape Belt layers resolve in order and only the final form supplies ordinary abilities', () => {
  const battle = setup(18, 13, { statuses: { rival: { id: 'beast-form' } }, handCounts: { player: 5, rival: 2 },
    right: { attack: 28, health: 25, maxHealth: 55 } });
  const belt = equipment(293, 13);
  const sword = equipment(254, 18);
  const fight = prepareCombat(battle, { invader: sword, defender: belt });
  assert.deepEqual(formIds(fight.formEvents), [
    ['defender', 'intrinsic', 'card_13', 'card_18'],
    ['defender', 'player status', 'card_18', 'card_56'],
    ['defender', 'equipment', 'card_56', 'card_293_1'],
  ]);
  assert.deepEqual(identity(fight.defender), ['card_13', 'card_13', 'card_293_1']);
  assert.equal(fight.defender.instance, battle.defender.instance);
  assert.deepEqual([fight.defender.combatAttack, fight.defender.initiative, fight.defender.equipment],
    [80, INITIATIVE.FIRST, belt]);
  assert.deepEqual(pools(fight.defender), [25, 0, 15, 0]);
  assert.equal(fight.formEvents[2].sourceInstanceId, belt.instance.instanceId);
});

test('the final slot controls Shape Belt after destruction or transfer of the original committed copy', () => {
  const belt = equipment(293, 18);
  const destroyed = prepareCombat(setup(204, 18), { defender: belt });
  assert.equal(destroyed.formEvents, undefined);
  assert.equal(destroyed.defender.equipment, null);
  assert.equal(destroyed.equipmentConsumedBeforeCombat[0].instance, belt.instance);

  const glove = equipment(318, 16);
  const moved = prepareCombat(setup(16, 18, { handCounts: { rival: 6 } }), { invader: glove, defender: belt });
  assert.deepEqual(formIds(moved.formEvents), [['invader', 'equipment', 'card_16', 'card_293_1']]);
  assert.equal(moved.originalEquipment.defender, belt);
  assert.equal(moved.invader.equipment, belt);
  assert.equal(moved.defender.equipment, null);
  assert.equal(moved.invader.combatAttack, 90);
  assert.equal(moved.equipmentConsumedBeforeCombat[0].instance, glove.instance);
});

test('a Copycat-introduced Sea Monk latches suppression after its completed form and retains committed slots', () => {
  const belt = equipment(293, 13);
  for (const actor of ['player', 'rival']) {
    const statuses = { [actor]: { id: 'beast-form' } };
    const battle = setup(13, 139, { actor, statuses, territoryStatus: { id: 'paralysis' }, element: 'Water' });
    const fight = prepareCombat(battle, { invader: belt });
    assert.deepEqual(formIds(fight.formEvents), [['invader', 'intrinsic', 'card_13', 'card_139']]);
    assert.deepEqual(fight.effectFree, { role: 'invader', kind: 'creature', cardId: 'card_139' });
    assert.equal(fight.invader.controller, actor);
    assert.equal(fight.lateFormSuppression, true);
    assert.deepEqual([fight.invader.combatAttack, fight.invader.temporaryBonusHealth, fight.defender.terrainBonusHealth], [20, 10, 30]);
    assert.equal(fight.invader.equipment, belt);
    assert.equal(fight.originalEquipment.invader, belt);

    const early = prepareCombat(setup(13, 139, { actor, statuses }), { invader: belt });
    assert.equal(early.effectFree.role, 'defender');
    assert.equal(early.lateFormSuppression, undefined);
    assert.equal(early.formEvents, undefined);
    assert.equal(early.invader.combatAttack, 0);
  }
});

test('entering terrain qualification stays fixed while Beast Form, Grey Cloak and later predicates use combat affinity', () => {
  const earth = setup(16, 176, { statuses: { rival: { id: 'beast-form' } }, right: { health: 35, maxHealth: 80 } });
  const blade = equipment(252, 176);
  const transformed = prepareCombat(earth, { defender: blade });
  assert.deepEqual(transformed.defender.affinities, ['Neutral']);
  assert.deepEqual(pools(transformed.defender), [35, 0, 25, 30]);
  assert.deepEqual([transformed.defender.currentMaxHealth, transformed.defender.equipmentAttack], [60, 60]);
  assert.equal(transformed.enteringFighters.defender.terrainBonusHealth, 30);
  assert.equal(transformed.defender.identity.permanentDefinition.element, 'Earth');

  const cloaked = prepareCombat(setup(16, 176), { defender: equipment(296, 176) });
  assert.deepEqual(cloaked.defender.affinities, ['Neutral']);
  assert.deepEqual(identity(cloaked.defender), ['card_176', 'card_176', 'card_176']);
  assert.deepEqual(pools(cloaked.defender), [50, 0, 20, 30]);
  assert.equal(cloaked.formEvents, undefined);
});

test('temporary Health absorbs damage before underlying injury and healing uses the underlying maximum', () => {
  const battle = setup(13, 16, { left: { health: 20, maxHealth: 70 } });
  const fighter = prepareCombat(battle).invader;
  assert.deepEqual(pools(fighter), [20, 0, 20, 0]);
  assert.deepEqual(applyPhysicalDamage(fighter, 26), { terrainBonusHealth: 0, temporaryBonusHealth: 20, exposedBaseHealth: 6 });
  assert.equal(survivingHealth(fighter), 14);
  assert.deepEqual(healCombatHealth(fighter, 60), { base: 56, temporary: 4 });
  assert.equal(survivingHealth(fighter), 70);
  assert.equal(fighter.currentMaxHealth, 40);
});

test('live setup and forecasts roll the final form’s eligible random stats exactly once', () => {
  const battle = setup(13, 225);
  const outcomes = combatSetupOutcomes(battle);
  assert.equal(outcomes.length, 49);
  assert(outcomes.every(outcome => outcome.probability === 1 / 49));
  const rng = [0, 0.999];
  const rolls = sampleCombatSetup(battle, {}, () => rng.shift());
  assert.equal(rng.length, 0);
  const fight = prepareCombat(battle, {}, { setupRolls: rolls });
  assert.deepEqual(fight.setupRandomness.map(({ role, cardId }) => [role, cardId]),
    [['invader', 'card_225'], ['defender', 'card_225']]);
  assert.deepEqual([fight.invader.combatAttack, fight.defender.combatAttack], [10, 70]);
  const belt = equipment(293, 13);
  let sampled = 0;
  sampleCombatSetup(battle, { invader: belt }, () => { sampled++; return 0; });
  assert.equal(sampled, 1);
  assert.equal(combatSetupOutcomes(battle, { invader: belt }).length, 7);
});
