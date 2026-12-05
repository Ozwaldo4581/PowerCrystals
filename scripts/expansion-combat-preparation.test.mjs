import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyPhysicalDamage, combatSetupOutcomes, describeLandingCombat, prepareCombat, resolveCombat,
  sampleCombatSetup, survivingHealth } from '../combat.js';
import { captureCombatSetup, healCombatHealth, restoreCombatHealth } from '../combat-preparation.js';
import { checkEquipment } from '../equipment.js';
import { createInitialState } from '../state.js';
import { recordCreatureDestruction } from '../destruction.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const cards = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', '../assets/power-crystals-expansion-a.json',
  '../assets/power-crystals-expansion-b.json', '../assets/power-crystals-rival-only.json']
  .flatMap(file => read(file).cards.map(card => [card.id, card])));

const cardId = number => `card_${number}`;
const figure = (number, controller, overrides = {}) => {
  const card = cards[cardId(number)];
  const instance = { cardId: card.id, instanceId: `${card.id}/${controller}` };
  const affinities = card.affinities ?? [card.element];
  return { ...instance, instance, controller, cardName: card.name, affinities, affinity: affinities.join(' + '),
    permanentAttack: card.attack, permanentCurrentHealth: card.health, permanentMaxHealth: card.maxHealth,
    adjacencyAttack: 0, terrainBonusHealth: 0, ...overrides };
};

function setup(left, right = 16, options = {}) {
  const { invader, defender, round = 1, level = 1, destructionCount = 0, deployed = [], participants = {} } = options;
  const participant = defaults => ({ handCount: 3, crystals: 100, totalPower: 300, shares: {}, ...defaults });
  return { level, terrain: 'Earth', invader: figure(left, 'player', invader), defender: figure(right, 'rival', defender),
    setupSnapshot: { round, destructionCount, deployed, participants: { player: participant(participants.player), rival: participant(participants.rival) } } };
}

const land = (number, controller, terrain, suffix = '') => {
  const unit = figure(number, controller);
  return { ...unit, terrain, instanceId: `${unit.instanceId}${suffix}` };
};

function item(number, wearer) {
  const copy = { cardId: cardId(number), instanceId: `equipment/${number}` };
  const choice = checkEquipment({ hand: [copy], crystals: 900 }, cardId(wearer), copy.instanceId, cards);
  assert.equal(choice.ok, true, choice.reason);
  return choice.equipment;
}

const combatStats = fighter => [fighter.combatAttack, fighter.exposedBaseHealth + fighter.temporaryBonusHealth];

test('Fire Lily assigns Attack from its own Fire and Earth land before equipment and adjacency', () => {
  const deployed = [land(96, 'player', 'Fire'), land(18, 'player', 'Earth'), land(19, 'player', 'Earth'),
    land(16, 'player', 'Water'), land(245, 'player', 'Multi'), land(238, 'rival', 'Fire'), land(112, 'rival', 'Air')];
  const battle = setup(240, 240, { deployed, invader: { adjacencyAttack: 10 } });
  const prepared = prepareCombat(battle, { invader: item(288, 240) });
  assert.deepEqual(combatStats(prepared.invader), [70, 40]);
  assert.deepEqual(combatStats(prepared.defender), [10, 40]);
  assert.equal(prepared.invader.permanentAttack, 50);
  assert.equal(prepared.defender.permanentAttack, 50);
  assert.equal(prepareCombat(setup(240)).invader.combatAttack, 0);
});

for (const role of ['invader', 'defender']) {
  test(`${role} Fire Lily's surviving After combat effect uses actual damage from its own strikes`, () => {
    const opponent = role === 'invader' ? 'defender' : 'invader';
    const owner = role === 'invader' ? 'player' : 'rival';
    const encounter = (permanentAttack, deployed = []) => {
      const options = { deployed, [opponent]: { permanentAttack, permanentCurrentHealth: 100, permanentMaxHealth: 100 } };
      return role === 'invader' ? setup(240, 16, options) : setup(16, 240, options);
    };
    const sourceEffect = fight => fight.events.find(event => event.type === 'after_combat' && event.sourceCardId === 'card_240');
    const zero = resolveCombat(prepareCombat(encounter(0)));
    assert.equal(zero.attackTotals[role].dealt, 0);
    assert(zero[role].alive && !zero[opponent].alive);
    assert.deepEqual([sourceEffect(zero).target, zero.defeats[0].source.actor], [opponent, owner]);

    const physical = resolveCombat(prepareCombat(encounter(0, [land(96, owner, 'Fire')])));
    assert.equal(physical.attackTotals[role].outgoing.physical, 10);
    assert(physical[opponent].alive);
    assert.equal(sourceEffect(physical), undefined);

    const scroll = { [role]: item(274, 240) };
    const numeric = resolveCombat(prepareCombat(encounter(0), scroll));
    assert(numeric.attackTotals[role].outgoing.scroll > 0);
    assert(numeric[opponent].alive);
    assert.equal(sourceEffect(numeric), undefined);

    const blocked = resolveCombat(prepareCombat(encounter(0), { ...scroll, [opponent]: item(309, 16) }));
    assert.equal(blocked.attackTotals[role].dealt, 0);
    assert(blocked[role].alive && !blocked[opponent].alive);
    assert.equal(sourceEffect(blocked).target, opponent);

    const defeated = resolveCombat(prepareCombat(encounter(60)));
    assert(!defeated[role].alive && defeated[opponent].alive);
    assert.equal(sourceEffect(defeated), undefined);
  });
}

test('creature stat formulas read opponent equipment, post-commit wallet and standing', () => {
  const poor = prepareCombat(setup(39), { invader: item(288, 39) }).invader;
  assert.deepEqual([poor.combatAttack, poor.exposedBaseHealth, poor.suppressedBaseHealth], [80, 40, 30]);
  assert.deepEqual(combatStats(prepareCombat(setup(39)).invader), [20, 70]);
  assert.deepEqual(combatStats(prepareCombat(setup(102, 16, { participants: { player: { crystals: 90 } } })).invader), [60, 50]);
  assert.deepEqual(combatStats(prepareCombat(setup(102), { defender: item(288, 16) }).invader), [40, 30]);
  assert.deepEqual(combatStats(prepareCombat(setup(60)).invader), [50, 50]);
  assert.deepEqual(combatStats(prepareCombat(setup(60), { invader: item(261, 60) }).invader), [60, 90]);

  const assisted = setup(64, 183);
  const support = { instanceId: 'assist-1', cardId: cardId(18) };
  const { equipment } = checkEquipment({ hand: [support], crystals: 200 }, cardId(183), support.instanceId, cards);
  assert.equal(equipment.assist, true);
  assert.deepEqual(combatStats(prepareCombat(assisted, { defender: equipment }).invader), [60, 70]);
  assert.deepEqual(combatStats(prepareCombat(assisted, { defender: item(35, 183) }).invader), [30, 40]);
});

test('board counts come from deployed card identities and affinities in the setup snapshot', () => {
  const deployed = [land(96, 'player', 'Fire'), land(238, 'rival', 'Fire'), land(112, 'player', 'Water'),
    land(161, 'rival', 'Earth'), land(87, 'rival', 'Earth'), land(87, 'player', 'Air'),
    land(245, 'player', 'Earth'), land(246, 'rival', 'Water'), land(16, 'rival', 'Air')];
  const assertStats = (card, expected) => assert.deepEqual(combatStats(prepareCombat(setup(card, 16, { deployed })).invader), expected);
  assertStats(42, [70, 80]);
  assertStats(87, [40, 40]);
  assertStats(45, [0, 0]);
  assertStats(118, [10, 40]);
  assertStats(146, [30, 20]);
  assertStats(170, [20, 50]);
  assertStats(203, [20, 20]);
  assertStats(214, [10, 10]);
  assertStats(245, [30, 30]);
  assertStats(246, [30, 30]);
  assertStats(67, [60, 60]);
  const fiveLands = [...deployed, land(18, 'player', 'Earth')];
  assert.deepEqual(combatStats(prepareCombat(setup(67, 16, { deployed: fiveLands })).invader), [30, 30]);
  const briars = [...deployed, land(19, 'player', 'Earth'), land(19, 'rival', 'Earth')];
  assert.deepEqual(combatStats(prepareCombat(setup(45, 16, { deployed: briars })).invader), [40, 40]);
});

test('round, level, share units, dual-owned terrain, defenses and destruction count use their printed formulas', () => {
  assert.deepEqual(combatStats(prepareCombat(setup(109, 16, { round: 17 })).invader), [47, 57]);
  assert.deepEqual(combatStats(prepareCombat(setup(141, 16, { round: 20 })).invader), [40, 30]);
  assert.deepEqual(combatStats(prepareCombat(setup(141, 16, { round: 21 })).invader), [70, 60]);
  assert.deepEqual(combatStats(prepareCombat(setup(191, 16, { round: 24 })).invader), [60, 50]);
  assert.deepEqual(combatStats(prepareCombat(setup(191, 16, { round: 25 })).invader), [40, 30]);
  assert.deepEqual(combatStats(prepareCombat(setup(216, 16, { level: 4 })).invader), [100, 40]);
  assert.deepEqual(combatStats(prepareCombat(setup(159, 159)).invader), [30, 50]);
  assert.deepEqual(combatStats(prepareCombat(setup(159, 159)).defender), [50, 50]);
  assert.deepEqual(combatStats(prepareCombat(setup(147)).invader), [0, 70]);
  assert.deepEqual(combatStats(prepareCombat(setup(233)).invader), [50, 40]);
  assert.deepEqual(combatStats(prepareCombat(setup(131, 16, { participants: { player: { shares: { Water: 13 } } } })).invader), [13, 13]);
  assert.deepEqual(combatStats(prepareCombat(setup(106, 224, { destructionCount: 6 })).invader), [30, 30]);
  assert.deepEqual(combatStats(prepareCombat(setup(106, 224, { destructionCount: 6 })).defender), [50, 30]);

  const quiet = prepareCombat(setup(16, 106, { defender: { terrainBonusHealth: 50 } }));
  assert.deepEqual([quiet.defender.exposedBaseHealth, quiet.defender.suppressedBaseHealth, quiet.defender.alive], [0, 50, false]);
  assert.equal(resolveCombat(quiet).strikes.length, 0);

  const deployed = [land(19, 'player', 'Fire'), land(19, 'player', 'Earth', '/2'), land(19, 'player', 'Earth', '/3'),
    land(19, 'rival', 'Fire'), land(19, 'player', 'Air', '/4'), land(19, 'player', 'Multi', '/5')];
  assert.deepEqual(combatStats(prepareCombat(setup(245, 16, { deployed })).invader), [45, 45]);
  assert.deepEqual(combatStats(prepareCombat(setup(246, 16, { deployed })).invader), [15, 15]);
});

test('auras are applied after equipment, match each deployed source only once and exclude the source', () => {
  const deployed = [land(7, 'player', 'Air'), land(45, 'player', 'Earth'), land(59, 'rival', 'Earth'),
    land(135, 'player', 'Water'), land(137, 'rival', 'Water'), land(153, 'rival', 'Earth'), land(19, 'rival', 'Earth')];
  const battle = setup(90, 19, { deployed, invader: { adjacencyAttack: 20 }, defender: { adjacencyAttack: 10 } });
  const result = prepareCombat(battle, { invader: item(298, 90) });
  assert.deepEqual(combatStats(result.invader), [40, 80]);
  assert.deepEqual(combatStats(result.defender), [50, 90]);
  assert.deepEqual(result.invader.attackContributions.map(({ operation, layer, value }) => [operation, layer, value]),
    [['set', 'creature', 20], ['set', 'equipment', 0], ['add', 'combat modifier', 20], ['add', 'adjacency', 20]]);
  assert.deepEqual(combatStats(prepareCombat(setup(16, 7, { deployed: [land(7, 'rival', 'Air')] })).defender), [30, 30]);
  assert.deepEqual(combatStats(prepareCombat(setup(16, 246, { deployed: [...deployed, land(246, 'rival', 'Air')] })).defender), [30, 60]);
  const moss = [...deployed, land(245, 'rival', 'Fire')];
  assert.deepEqual(combatStats(prepareCombat(setup(16, 245, { deployed: moss })).defender), [60, 90]);
});

test('hand counts exclude the committed equipment exactly once across creature and item layers', () => {
  const options = { participants: { player: { handCount: 5 }, rival: { handCount: 4 } } };
  const result = prepareCombat(setup(90, 128, options), { invader: item(276, 90), defender: item(275, 128) });
  assert.deepEqual(combatStats(result.invader), [80, 40]);
  assert.deepEqual(combatStats(result.defender), [30, 60]);
  assert.equal(result.invader.equipmentAttack, 40);
  assert.equal(result.defender.equipmentHealth, 30);
});

test('equipment assignments, signed stats, base Max Health and elemental counts are reusable modifiers', () => {
  const deployed = [land(245, 'rival', 'Fire'), land(246, 'rival', 'Air'), land(203, 'player', 'Fire')];
  const battle = setup(16, 16, { deployed, level: 5, invader: { permanentCurrentHealth: 20, adjacencyAttack: 10 } });
  const check = (number, expected) => assert.deepEqual(combatStats(prepareCombat(battle, { invader: item(number, 16) }).invader), expected);
  check(252, [90, 20]);
  check(269, [20, 80]);
  check(278, [10, 20]);
  check(290, [60, 30]);
  check(298, [10, 80]);
  check(305, [50, 40]);
  check(313, [70, 30]);
  check(314, [110, 0]);
  const exact = prepareCombat(setup(245, 245, { defender: { affinities: ['Earth', 'Fire'] } }), { invader: item(300, 245) });
  assert.deepEqual(combatStats(exact.invader), [0, 0]);
  const different = prepareCombat(setup(245, 96), { invader: item(300, 245) });
  assert.deepEqual(combatStats(different.invader), [40, 40]);
});

test('Grey Cloak changes combat affinity and Health while retaining the entering terrain qualification', () => {
  const state = createInitialState();
  const defender = figure(246, 'rival');
  Object.assign(state.territories[2], { owner: 'rival', level: 3,
    creature: { instance: defender.instance, attack: 30, health: 30, maxHealth: 30 } });
  const incoming = figure(16, 'player').instance;
  const battle = describeLandingCombat(state, { visitor: 'player', spaceId: 2 }, incoming, cards[incoming.cardId], cards);
  assert.equal(battle.defender.terrainBonusHealth, 30);
  const result = prepareCombat(battle, { defender: item(296, 246) });
  assert.deepEqual(result.defender.affinities, ['Neutral']);
  assert.equal(result.defender.terrainBonusHealth, 30);
  assert.equal(result.defender.equipmentHealth, 20);
  assert.deepEqual(battle.defender.affinities, ['Water', 'Air']);
});

test('the combat setup snapshot is immutable and captures only public quantities', () => {
  const state = createInitialState();
  state.round = 14;
  recordCreatureDestruction(state, { controller: 'player', instance: figure(16, 'player').instance, kind: 'spell', spaceId: 1 },
    { source: { kind: 'spell', cardId: 'card_409', actor: 'rival' }, previousStats: { attack: 40, health: 20, maxHealth: 40 } });
  state.participants.player.hand.push(figure(18, 'player').instance);
  state.participants.player.shares.Fire = 4;
  const defender = figure(246, 'rival');
  Object.assign(state.territories[2], { owner: 'rival', creature: { instance: defender.instance, health: 30 } });
  const snapshot = captureCombatSetup(state, cards);
  state.round++;
  state.participants.player.hand.pop();
  state.participants.player.shares.Fire--;
  state.territories[2].creature = null;
  assert.deepEqual(snapshot.participants.player, { crystals: 200, handCount: 1, totalPower: 260,
    shares: { Fire: 4, Water: 0, Earth: 0, Air: 0 } });
  assert.equal(snapshot.round, 14);
  assert.equal(snapshot.destructionCount, 1);
  assert.deepEqual(snapshot.deployed[0].affinities, ['Water', 'Air']);
  assert.equal(Object.isFrozen(snapshot.deployed[0].affinities), true);
  assert.equal(Object.isFrozen(snapshot.participants.player.shares), true);
});

test('signed Health separates exposed, suppressed, temporary and terrain pools through cleanup', () => {
  const battle = setup(233, 16, { invader: { permanentCurrentHealth: 20, terrainBonusHealth: 30 } });
  const fighter = prepareCombat(battle).invader;
  assert.deepEqual([fighter.exposedBaseHealth, fighter.suppressedBaseHealth, fighter.temporaryBonusHealth], [10, 10, 0]);
  assert.deepEqual(applyPhysicalDamage(fighter, 35), { terrainBonusHealth: 30, temporaryBonusHealth: 0, exposedBaseHealth: 5 });
  assert.equal(survivingHealth(fighter), 15);
  assert.deepEqual(healCombatHealth(fighter, 40), { base: 35, temporary: 5 });
  assert.deepEqual([fighter.exposedBaseHealth, fighter.suppressedBaseHealth, fighter.temporaryBonusHealth], [40, 10, 5]);
  assert.equal(survivingHealth(fighter), 50);
  assert.deepEqual(restoreCombatHealth(fighter), { from: 50, to: 50 });

  const armor = prepareCombat(setup(16, 16, { invader: { permanentCurrentHealth: 20, terrainBonusHealth: 10 } }),
    { invader: item(261, 16) }).invader;
  assert.deepEqual(applyPhysicalDamage(armor, 46), { terrainBonusHealth: 10, temporaryBonusHealth: 30, exposedBaseHealth: 6 });
  assert.equal(survivingHealth(armor), 14);
});

test('Shade, Scaleback and Shade Robe sample jointly stated stats once and enumerate all bounded outcomes', () => {
  const battle = setup(225, 174);
  const loadout = { defender: item(311, 174) };
  const preview = prepareCombat(battle, loadout);
  assert.equal(preview.setupResolved, false);
  assert.equal(preview.setupRolls, null);
  assert.deepEqual(preview.setupRandomness.map(slot => slot.outcomes.length), [7, 2, 7]);
  const values = [0.999, 0.499, 0];
  let calls = 0;
  const concrete = sampleCombatSetup(battle, loadout, () => values[calls++]);
  assert.equal(calls, 3);
  const result = prepareCombat(battle, loadout, { setupRolls: concrete });
  assert.equal(result.setupResolved, true);
  assert.deepEqual(combatStats(result.invader), [70, 70]);
  assert.deepEqual(combatStats(result.defender), [40, 40]);
  assert.deepEqual(prepareCombat(battle, loadout, { setupRolls: concrete }), result);
  const outcomes = combatSetupOutcomes(battle, loadout);
  assert.equal(outcomes.length, 98);
  assert.ok(Math.abs(outcomes.reduce((sum, output) => sum + output.probability, 0) - 1) < 1e-12);
  assert.deepEqual(new Set(outcomes.map(({ setupRolls }) => prepareCombat(battle, loadout, { setupRolls }).defender.combatAttack)),
    new Set([40, 50, 60, 70, 80, 90, 100]));
  const half = sampleCombatSetup(battle, loadout, () => 0.5);
  assert.deepEqual(combatStats(prepareCombat(battle, loadout, { setupRolls: half }).defender), [70, 100]);
});
