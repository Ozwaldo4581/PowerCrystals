import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatSetupOutcomes, defenderTerrainHealth, equipmentReturnDestination, prepareCombat, resolveCombat } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { makeStatus } from '../shared-status.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const cards = Object.fromEntries([read('Power_Crystals_Fixed_Decks.json'),
  ...[...'abcdefghij'].map(wave => read(`assets/power-crystals-expansion-${wave}.json`))]
  .flatMap(({ cards }) => cards.map(card => [card.id, card])));
const copy = id => expandRecipe({ [id]: 1 })[0];
const noRoll = () => assert.fail('Unexpected combat chance check');
const opposing = role => role === 'invader' ? 'defender' : 'invader';
const controller = role => role === 'invader' ? 'player' : 'rival';
const status = (id, source, actor) => makeStatus(id, source, 2, actor, { round: 4, phase: 'spell' });
const paralysis = status('paralysis', 'card_418', 'rival');
const confusion = status('confusion', 'card_226', 'rival');
const bareKnuckles = status('bare-knuckles', 'card_371', 'rival');

function fighter(role, id, overrides) {
  const { name, element, affinities = [element], attack, health, maxHealth } = cards[id];
  const instance = copy(id);
  return { cardId: id, cardName: name, instance, instanceId: instance.instanceId, controller: controller(role),
    affinities, permanentAttack: attack, permanentCurrentHealth: health, permanentMaxHealth: maxHealth,
    terrainBonusHealth: 0, adjacencyAttack: 0, ...overrides };
}

function equip(fighter, id) {
  if (!id) return null;
  const instance = copy(id);
  const result = checkEquipment({ id: fighter.controller, crystals: 500, hand: [instance] }, fighter.cardId, instance.instanceId, cards);
  assert(result.ok, result.reason);
  return result.equipment;
}

function matchup(role, { sourceId = 'card_16', targetId = 'card_16', source, target, item, armor,
  terrain = 'Air', level = 2, deployed = [], playerStatuses = {}, naturalInitiative = false } = {}) {
  const enemy = opposing(role);
  const attacker = fighter(role, sourceId, { permanentCurrentHealth: 90, permanentMaxHealth: 90, ...source });
  const defender = fighter(enemy, targetId, { permanentAttack: 0, permanentCurrentHealth: 90, permanentMaxHealth: 90, ...target });
  const battle = { [role]: attacker, [enemy]: defender, spaceId: 2, level, terrain, statusTiming: { round: 4, phase: 'combat' },
    setupSnapshot: { deployed, participants: Object.fromEntries(['player', 'rival'].map(id => [id,
      { crystals: 500, ...(playerStatuses[id] && { statuses: [{ id: playerStatuses[id] }] }) }])) } };
  battle.defender.terrainBonusHealth = defenderTerrainHealth(battle.defender, terrain, level, battle.defender.combatStatus);
  const loadout = { [role]: equip(attacker, item), [enemy]: equip(defender, armor) };
  const prepared = prepareCombat(battle, loadout);
  if (!naturalInitiative) {
    prepared[role].initiative = 1;
    prepared[enemy].initiative = 0;
  }
  return { battle, loadout, prepared };
}

const run = ({ prepared }, options) => resolveCombat(prepared, { rng: noRoll, ...options });
const hitEffects = fight => fight.events.filter(event => event.type === 'hit_effect');
const omissions = fight => fight.events.filter(event => event.type === 'attack_suppressed');

for (const role of ['invader', 'defender']) {
  const enemy = opposing(role);
  const actor = controller(role);

  test(`${role} Flying Claw and Web Spider reserve Paralysis on an eligible physical Hit`, () => {
    for (const sourceId of ['card_31', 'card_54']) {
      const reverseStatus = status('sleep', 'card_307', actor);
      const fight = run(matchup(role, { sourceId, target: { combatStatus: reverseStatus } }));
      assert.equal(fight.strikes.length, 1);
      const [hit] = hitEffects(fight);
      assert.deepEqual([hit.sourceCardId, hit.statusId, hit.statuses[enemy].appliedBy], [sourceId, 'paralysis', actor]);
      assert.equal(omissions(fight)[0].role, enemy);
      assert.equal(fight[enemy].combatStatus.sourceCardId, sourceId);
    }
    const equipped = matchup(role, { item: 'card_31' });
    assert.equal(equipped.prepared[role].equipment.equipmentCreature, true);
    assert.deepEqual([equipped.prepared[role].equipmentAttack, equipped.prepared[role].equipmentHealth], [10, 20]);
    const [hit] = hitEffects(run(equipped));
    assert.deepEqual([hit.sourceCardId, hit.statusId], ['card_31', 'paralysis']);
    assert.equal(equipmentReturnDestination(run(equipped)[role]), null);
  });

  test(`${role} Winged Duelist's printed First strike prevents both prospective counter strikes`, () => {
    const fight = run(matchup(role, { sourceId: 'card_218', targetId: 'card_232', naturalInitiative: true }));
    assert.equal(fight.strikes.length, 1);
    assert.equal(fight.strikes[0].role, role);
    assert.deepEqual(omissions(fight).map(({ role, attempt, attackCount, reason }) => [role, attempt, attackCount, reason]),
      [[enemy, 1, 2, 'paralysis']]);
  });

  test(`${role} Sleep Scroll releases a paralyzed opponent for both of its consecutive strikes`, () => {
    const setup = matchup(role, { item: 'card_307', targetId: 'card_232',
      target: { combatStatus: paralysis, permanentAttack: 13 } });
    const fight = run(setup);
    assert.equal(fight[enemy].combatStatus.id, 'sleep');
    assert.deepEqual(fight.strikes.map(({ role, damageType, attempt, attackCount }) => [role, damageType, attempt, attackCount]),
      [[role, 'scroll', 1, 1], [enemy, 'physical', 1, 2], [enemy, 'physical', 2, 2]]);
    assert.deepEqual(omissions(fight), []);
  });

  test(`${role} only actual physical damage can reserve a Paralysis Hit`, () => {
    for (const armor of ['card_278', 'card_265']) {
      const fight = run(matchup(role, { sourceId: 'card_54', armor }));
      assert.equal(fight.strikes[0].dealt, 0);
      assert.deepEqual(hitEffects(fight), []);
    }
    for (const armor of ['card_312', 'card_321']) {
      const fight = run(matchup(role, { sourceId: 'card_54', source: { permanentAttack: 17 }, armor }));
      assert.equal(fight.strikes[0].dealt, armor === 'card_312' ? 9 : 8);
      assert.equal(hitEffects(fight)[0].statusId, 'paralysis');
    }
    const stone = run(matchup(role, { sourceId: 'card_54', targetId: 'card_11', target: { combatStatus: paralysis } }));
    assert(stone.strikes[0].dealt > 0);
    assert.strictEqual(stone[enemy].combatStatus, paralysis);
    assert.deepEqual(hitEffects(stone).map(({ effect, reason }) => [effect, reason]), [['status-resisted', 'status-targeting-immunity']]);
    const zero = run(matchup(role, { sourceId: 'card_54', source: { permanentAttack: 0 } }));
    assert.equal(zero.strikes[0].dealt, 0);
    assert.deepEqual(hitEffects(zero), []);
    for (const item of ['card_297', 'card_307']) {
      const fight = run(matchup(role, { sourceId: 'card_218', item }));
      assert.equal(fight.strikes[0].damageType, 'scroll');
      assert.deepEqual(hitEffects(fight), []);
      assert.notEqual(fight[enemy].combatStatus?.id, 'paralysis');
    }
  });

  test(`${role} a lethal Paralysis Hit precedes Oracle's defeat eligibility`, () => {
    const fight = run(matchup(role, { sourceId: 'card_218', targetId: 'card_119', target: { permanentCurrentHealth: 4 } }),
      { applyHandEffect: () => assert.fail('A paralyzed Oracle cannot draw on defeat') });
    assert.deepEqual(fight.events.map(event => event.type), ['strike', 'hit_effect', 'death_checkpoint']);
    assert.equal(fight.events[1].statuses[enemy].id, 'paralysis');
    assert.equal(fight.defeats[0].source.actor, actor);
    assert.equal(fight.defeats.length, 1);
  });

  test(`${role} Flying Claw's support Hit resolves before the reserved Headsman Instant Death check`, () => {
    const fight = run(matchup(role, { sourceId: 'card_46', source: { permanentAttack: 1 }, item: 'card_31',
      target: { permanentCurrentHealth: 30, permanentMaxHealth: 30 } }), { checkChance: () => true });
    assert.deepEqual(hitEffects(fight).map(({ sourceCardId, statusId, effect }) => [sourceCardId, statusId, effect]),
      [['card_31', 'paralysis', 'status'], ['card_46', undefined, 'instant-death']]);
    assert.equal(fight.defeats[0].source.cardId, 'card_46');
  });

  test(`${role} pre-existing Paralysis disables intrinsic preparation, scrolls, defense and regeneration`, () => {
    const scroll = run(matchup(role, { sourceId: 'card_34', source: { combatStatus: paralysis } }));
    assert.equal(scroll.strikes.length, 1);
    assert.equal(scroll.strikes[0].role, enemy);
    assert.equal(omissions(scroll)[0].reason, 'paralysis');
    const prepared = matchup(role, { sourceId: 'card_225', source: { combatStatus: paralysis }, naturalInitiative: true });
    assert.deepEqual(combatSetupOutcomes(prepared.battle, prepared.loadout), [{ setupRolls: {}, probability: 1 }]);
    assert.equal(prepared.prepared[role].combatAttack, cards.card_225.attack);
    const ferryman = run(matchup(role, { targetId: 'card_115', target: { combatStatus: paralysis } }));
    assert(ferryman.strikes[0].dealt > 0);
    assert.equal(ferryman.obligations, undefined);
    const regenerating = run(matchup(role, { targetId: 'card_50', target: { combatStatus: paralysis } }));
    assert.deepEqual(regenerating.regeneration, []);
    assert(regenerating[enemy].exposedBaseHealth < 90);
  });

  test(`${role} Riddle Sphinx Confusion applies before a consecutive counterattack can recoil`, () => {
    const fight = run(matchup(role, { sourceId: 'card_226', targetId: 'card_232', terrain: 'Fire',
      target: { permanentAttack: 17, permanentCurrentHealth: 45 } }));
    assert.equal(hitEffects(fight)[0].statusId, 'confusion');
    assert.deepEqual(fight.strikes.map(({ recoil }) => recoil?.dealt), [undefined, 5]);
    assert.equal(fight.strikes[1].recoil.source.actor, controller(enemy));
    assert.equal(fight.strikes[1].recoil.source.appliedBy, actor);
    assert.equal(fight.defeats[0].source.kind, 'combat-recoil');
  });

  test(`${role} Confusion rounds each physical recoil, consumes temporary Health first and keeps self-attribution`, () => {
    const fight = run(matchup(role, { sourceId: 'card_232', item: 'card_258',
      source: { combatStatus: confusion, permanentAttack: 20, permanentCurrentHealth: 20, permanentMaxHealth: 25 },
      playerStatuses: { [controller(enemy)]: 'bounty' } }));
    const attacks = fight.strikes.filter(strike => strike.role === role);
    assert.deepEqual(attacks.map(strike => strike.recoil.damage), [
      { terrainBonusHealth: 0, temporaryBonusHealth: 10, exposedBaseHealth: 2 },
      { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 12 },
    ]);
    assert.equal(fight.attackTotals[role].received.recoil, 24);
    const lethal = run(matchup(role, { sourceId: 'card_232', source: { permanentAttack: 30,
      combatStatus: confusion, permanentCurrentHealth: 9 }, playerStatuses: { [controller(enemy)]: 'bounty' } }));
    assert.equal(lethal.strikes.length, 1);
    assert.equal(lethal.defeats[0].source.actor, actor);
    assert.equal(lethal.defeats[0].source.appliedBy, confusion.appliedBy);
    assert.deepEqual(lethal.cashGains, []);
  });

  test(`${role} numerical scroll recoil is capped by actual damage and terminal packets never recurse`, () => {
    const scroll = run(matchup(role, { item: 'card_297', source: { combatStatus: confusion },
      target: { permanentCurrentHealth: 13 } }));
    assert.deepEqual([scroll.strikes[0].dealt, scroll.strikes[0].recoil.dealt], [13, 3]);
    for (const options of [{ source: { permanentAttack: 0 } }, { armor: 'card_278' }, { armor: 'card_265' }, { item: 'card_307' }]) {
      const fight = run(matchup(role, { ...options, source: { ...options.source, combatStatus: confusion } }));
      assert.equal(fight.strikes[0].dealt, 0);
      assert.equal(fight.strikes[0].recoil, undefined);
    }
    const reflecting = run(matchup(role, { item: 'card_265', armor: 'card_312',
      source: { combatStatus: confusion, permanentAttack: 30 } }));
    // Mirror Pendant assigns combat Attack 0, so use a prepared numerical Attack for this branch.
    assert.equal(reflecting.strikes[0].recoil, undefined);
    const mixed = matchup(role, { item: 'card_265', armor: 'card_312', source: { combatStatus: confusion } });
    mixed.prepared[role].combatAttack = 31;
    const [hit] = run(mixed).strikes;
    assert.deepEqual([hit.dealt, hit.reflected.dealt, hit.recoil.dealt], [16, 15, 4]);
    assert.equal(hit.reflected.reflected, undefined);
    assert.equal(hit.recoil.recoil, undefined);
  });

  test(`${role} same-hit reserved healing rescues provisional zero from Confusion recoil`, () => {
    const fight = run(matchup(role, { sourceId: 'card_187',
      source: { permanentCurrentHealth: 3, permanentMaxHealth: 30, combatStatus: confusion } }));
    assert.equal(fight.strikes[0].recoil.defeated, true);
    assert.equal(hitEffects(fight)[0].effect, 'drain-health');
    assert.equal(fight[role].alive, true);
    assert.deepEqual(fight.defeats, []);
  });

  test(`${role} Bare Knuckles shuts down defenses, Hit effects and equipment while leaving ordinary stats`, () => {
    for (const [targetId, armor, combatStatus] of [['card_115', null, status('paid-shield', 'card_450', actor)],
      ['card_242', 'card_265'], ['card_97', null], ['card_50', 'card_321']]) {
      const setup = matchup(role, { sourceId: 'card_218', source: { combatStatus: bareKnuckles, affinities: ['Fire'], adjacencyAttack: 10 },
        targetId, target: { combatStatus }, item: 'card_258', armor, playerStatuses: { [actor]: 'war-chant' } });
      const fight = run(setup);
      assert.equal(fight.effectFree.kind, 'status');
      assert.deepEqual([setup.prepared[role].combatAttack, setup.prepared[role].equipmentAttack, setup.prepared[role].equipmentHealth], [40, 0, 0]);
      assert.strictEqual(setup.prepared[role].equipment, setup.loadout[role]);
      assert.equal(equipmentReturnDestination(fight[role]), null);
      assert.equal(fight.strikes[0].response, undefined);
      assert.equal(fight.strikes[0].outgoing, 40);
      assert.equal(fight.obligations, undefined);
      assert.deepEqual(hitEffects(fight), []);
      assert.deepEqual(fight.regeneration, []);
    }
  });

  test(`${role} unsuppressed Sea Monk disables action sources and combat end statuses`, () => {
    for (const [id, cardId] of [['poison', 'card_166'], ['death-sentence', 'card_270']]) {
      const fight = run(matchup(role, { sourceId: 'card_139', targetId: 'card_232', armor: 'card_268',
        target: { combatStatus: status(id, cardId, actor) } }));
      assert.deepEqual(fight.effectFree, { role, kind: 'creature', cardId: 'card_139' });
      assert.deepEqual(fight.strikes.map(strike => [strike.role, strike.attackCount]), [[role, 1], [enemy, 1]]);
      assert.deepEqual(fight.events.map(({ type }) => type), ['combat_suppression', 'strike', 'strike']);
      assert.equal(fight[enemy].combatStatus.id, id);
      assert.equal(fight[enemy].alive, true);
    }
    const disabled = run(matchup(role, { sourceId: 'card_139', source: { combatStatus: paralysis }, armor: 'card_265' }));
    assert.equal(disabled.effectFree, undefined);
    assert.equal(omissions(disabled)[0].role, role);
    const second = run(matchup(role, { sourceId: 'card_139', targetId: 'card_139', source: { combatStatus: paralysis } }));
    assert.equal(second.effectFree.role, enemy);
    assert.equal(second.strikes.length, 2);
    const both = run(matchup(role, { sourceId: 'card_139', targetId: 'card_139', naturalInitiative: true }));
    assert.equal(both.events.filter(event => event.type === 'combat_suppression').length, 1);
    assert.equal(both.strikes[0].role, 'invader');
    const together = run(matchup(role, { sourceId: 'card_139', target: { combatStatus: bareKnuckles } }));
    assert.equal(together.effectFree.statusId, 'bare-knuckles');
  });
}

for (const actor of ['player', 'rival']) {
  const other = actor === 'player' ? 'rival' : 'player';
  test(`${actor} deployed Riddle Sphinx attributes a lethal Earth preparation modifier to its controller`, () => {
    const sphinx = { cardId: 'card_226', cardName: 'Riddle Sphinx', controller: actor, instanceId: `${actor}-sphinx` };
    const { battle } = matchup('invader', { targetId: 'card_161', source: { controller: actor },
      target: { controller: other, permanentCurrentHealth: 10 }, deployed: [sphinx] });
    const earth = battle.defender;
    battle.setupSnapshot.deployed.push({ instanceId: earth.instanceId, cardId: earth.cardId, controller: other });
    const prepared = prepareCombat(battle);
    assert.equal(prepared.defender.alive, false);
    assert.equal(prepared.defender.suppressedBaseHealth, 10);
    const fight = run({ prepared });
    assert.deepEqual(fight.strikes, []);
    const [death] = fight.defeats;
    assert.deepEqual(death.source, { kind: 'combat-preparation', actor, cardId: 'card_226', instanceId: sphinx.instanceId });
    assert.equal(death.controller, other);
  });
}

test('external combat auras remain while a defender is paralyzed and stop under effect-free combat', () => {
  const aura = { cardId: 'card_135', cardName: 'Merman', controller: 'player', instanceId: 'aura' };
  const watch = { cardId: 'card_49', cardName: 'Watch Stone', controller: 'player', instanceId: 'watch' };
  const options = { targetId: 'card_161', target: { combatStatus: paralysis }, naturalInitiative: true,
    terrain: 'Earth', level: 3, deployed: [aura, watch] };
  const active = matchup('invader', options);
  assert.equal(active.prepared.defender.terrainBonusHealth, 30);
  assert.equal(active.prepared.defender.temporaryBonusHealth, 20);
  assert.equal(active.prepared.defender.initiativeSource, 'defending-global');
  assert.equal(omissions(run(active))[0].role, 'defender');
  const disabled = matchup('invader', { ...options, sourceId: 'card_139' });
  assert.equal(disabled.prepared.defender.terrainBonusHealth, 30);
  assert.equal(disabled.prepared.defender.temporaryBonusHealth, 0);
  assert.equal(disabled.prepared.defender.initiativeSource, 'ordinary');
  assert.equal(omissions(run(disabled)).length, 0);
  const terrainBond = status('terrain-bond', 'card_54', 'rival');
  const unusual = matchup('invader', { sourceId: 'card_139', target: { combatStatus: terrainBond } });
  assert.equal(unusual.battle.defender.terrainBonusHealth, 20);
  assert.equal(unusual.prepared.defender.terrainBonusHealth, 0);
});

test('a Sea Monk released from Paralysis closes effects for the rest of combat without redoing preparation', () => {
  const setup = matchup('invader', { sourceId: 'card_232', targetId: 'card_139', item: 'card_307',
    target: { combatStatus: paralysis, permanentAttack: 20 }, playerStatuses: { player: 'war-chant' } });
  const fight = run(setup);
  assert.equal(setup.prepared.effectFree, undefined);
  assert.equal(fight.effectFree.cardId, 'card_139');
  assert.equal(fight.invader.combatAttack, cards.card_232.attack + 20);
  assert.deepEqual(fight.events.map(({ type }) => type), ['strike', 'combat_suppression', 'attack_suppressed', 'strike']);
  assert.deepEqual(omissions(fight).map(({ reason, attempt }) => [reason, attempt]), [['effect-free', 2]]);
  assert.equal(fight.defender.combatStatus.id, 'sleep');
  assert.equal(fight.strikes[1].role, 'defender');
});

test('Paralysis becoming active at the first hit checkpoint prevents a remaining consecutive strike', () => {
  let paralyzed = false;
  // Model a status change at the existing hand effect boundary without registering a new damage response.
  const changing = Object.freeze({ ...paralysis, get id() { return paralyzed ? 'paralysis' : 'sleep'; } });
  const setup = matchup('invader', { sourceId: 'card_116', item: 'card_320', source: { combatStatus: changing } });
  const fight = run(setup, { applyHandEffect: () => {
    paralyzed = true;
    return { count: 1 };
  } });
  assert.deepEqual(fight.strikes.map(({ role, attempt }) => [role, attempt]), [['invader', 1], ['defender', 1]]);
  assert.deepEqual(omissions(fight).map(({ role, attempt, attackCount, reason }) => [role, attempt, attackCount, reason]),
    [['invader', 2, 2, 'paralysis']]);
});

test('effect-free combat suppresses victory, defeat, hostile end effects and Bounty while confirming ordinary destruction', () => {
  const fight = run(matchup('invader', { sourceId: 'card_47', targetId: 'card_119', item: 'card_263', armor: 'card_267',
    source: { combatStatus: bareKnuckles, permanentAttack: 50 }, target: { permanentCurrentHealth: 5 },
    playerStatuses: { player: 'bounty' } }), { applyHandEffect: () => assert.fail('Oracle cannot draw in effect-free combat') });
  assert.equal(fight.defeats.length, 1);
  assert.equal(fight.defeats[0].source.actor, 'player');
  assert.equal(fight.invader.exposedBaseHealth, 90);
  assert.deepEqual(fight.cashGains, []);
  assert.equal(fight.shareGrants, undefined);
  assert.deepEqual(fight.events.map(event => event.type), ['combat_suppression', 'strike', 'death_checkpoint']);
});
