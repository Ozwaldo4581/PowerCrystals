import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { INITIATIVE, prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { CONFIG } from '../config.js';
import { landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, commitEquipment, commitInvasion, commitSpell, completeInvasion, discardCard,
  liquidateTerritory, previewLiquidation, previewSpell, summonCreature } from '../rules.js';
import { applyStatus, expirePhaseStatuses, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const cards = Object.fromEntries([
  ...read('Power_Crystals_Fixed_Decks.json').cards,
  ...[...'abcdefghi'].flatMap(wave => read(`assets/power-crystals-expansion-${wave}.json`).cards),
  ...read('assets/power-crystals-rival-only.json').cards,
].map(card => [card.id, card]));
const copy = id => expandRecipe({ [id]: 1 })[0];
const spaceId = 2;
const mercenary = 'card_16';
const noRoll = () => assert.fail('Unexpected RNG use in deterministic combat');
const drawOptions = { cardsById: cards, rng: noRoll };
const oppositeRole = role => role === 'invader' ? 'defender' : 'invader';
const opponentOf = actor => actor === 'player' ? 'rival' : 'player';
const controllerOf = role => role === 'invader' ? 'player' : 'rival';

function fighter(role, cardId, overrides = {}) {
  const { name, element, affinities = [element], attack, health, maxHealth } = cards[cardId];
  const instance = copy(cardId);
  return { cardId, cardName: name, instance, instanceId: instance.instanceId, controller: controllerOf(role),
    affinities, affinity: affinities.join(' + '), permanentAttack: attack, permanentCurrentHealth: health,
    permanentMaxHealth: maxHealth, adjacencyAttack: 0, terrainBonusHealth: 0, ...overrides };
}

function equip(cardId, wearer) {
  if (!cardId) return null;
  const instance = copy(cardId);
  const result = checkEquipment({ id: wearer.controller, crystals: 500, hand: [instance] }, wearer.cardId, instance.instanceId, cards);
  assert(result.ok, result.reason);
  return result.equipment;
}

function matchup(role, { attacker = mercenary, defender = mercenary, attackerStats, defenderStats,
  weapon, shield, preparedAttacker, preparedDefender, combatStatus } = {}) {
  const target = oppositeRole(role);
  const source = fighter(role, attacker, { permanentAttack: 17, permanentCurrentHealth: 80, permanentMaxHealth: 80, ...attackerStats });
  const recipient = fighter(target, defender, { permanentAttack: 0, permanentCurrentHealth: 80, permanentMaxHealth: 80,
    ...defenderStats, ...(combatStatus && { combatStatus }) });
  const encounter = prepareCombat({ [role]: source, [target]: recipient, spaceId, level: 2, terrain: 'Air',
    statusTiming: { round: 1, phase: PHASES.COMBAT }, setupSnapshot: { participants: {
      player: { crystals: 400 }, rival: { crystals: 400 },
    }, deployed: [] } }, { [role]: equip(weapon, source), [target]: equip(shield, recipient) });
  // Choose the first opportunity so both combat roles exercise the same incoming attack.
  Object.assign(encounter[role], { initiative: INITIATIVE.FIRST, ...preparedAttacker });
  Object.assign(encounter[target], { initiative: INITIATIVE.ORDINARY, ...preparedDefender });
  return encounter;
}

const run = (encounter, options) => resolveCombat(encounter, { rng: noRoll, ...options });
const first = (role, options) => run(matchup(role, options)).strikes[0];
const response = strike => strike.response?.kind ?? null;
const testStatus = (id, cardId, role, appliedBy = controllerOf(role)) => makeStatus(id, cardId, spaceId, appliedBy,
  { round: 1, phase: PHASES.SPELL });

for (const role of ['invader', 'defender']) {
  const target = oppositeRole(role);
  const owner = controllerOf(role), opponent = controllerOf(target);

  test(`${owner} Floating Mirror reflects numerical scrolls from the board and when equipped`, () => {
    for (const equipmentCreature of [false, true]) {
      const encounter = matchup(role, { attacker: 'card_42', weapon: 'card_274',
        attackerStats: { terrainBonusHealth: 40 }, preparedAttacker: { temporaryBonusHealth: 11 },
        defender: equipmentCreature ? mercenary : 'card_32', shield: equipmentCreature ? 'card_32' : null });
      const { strikes: [strike], attackTotals } = run(encounter);
      assert.deepEqual([response(strike), strike.damageType, strike.scrollCriticalHit, strike.outgoing, strike.dealt],
        ['reflection', 'scroll', true, 45, 0]);
      assert.deepEqual([strike.reflected.role, strike.reflected.target, strike.reflected.amount, strike.reflected.dealt], [target, role, 45, 45]);
      assert.deepEqual(strike.reflected.damage, { terrainBonusHealth: 0, temporaryBonusHealth: 11, exposedBaseHealth: 34 });
      assert.equal(strike.health[role].terrainBonusHealth, 40);
      assert.equal(strike.reflected.source.actor, opponent);
      assert.equal(strike.reflected.source.cardId, 'card_32');
      assert.equal(attackTotals[role].outgoing.scroll, 0);
      assert.equal(attackTotals[role].received.reflection, 45);
      assert.equal(attackTotals[target].outgoing.reflection, 45);
      if (equipmentCreature) {
        assert.equal(encounter[target].equipment.equipmentCreature, true);
        assert.equal(encounter[target].temporaryBonusHealth, 30);
        assert.equal(encounter[target].equipmentAttack, 0);
      }
    }
    const physical = first(role, { defender: 'card_32' });
    assert.deepEqual([response(physical), physical.dealt], [null, 17]);
    const repeated = first(role, { weapon: 'card_274', defender: 'card_32', shield: 'card_32' });
    assert.deepEqual([repeated.reflected.amount, repeated.reflected.dealt], [30, 30]);
  });

  test(`${owner} Ice Beast reflects physical attacks by current ordinary and dual affinities`, () => {
    for (const affinities of [['Fire'], ['Water'], ['Earth'], ['Air'], ['Fire', 'Air'], ['Neutral']]) {
      const strike = first(role, { attackerStats: { affinities, affinity: affinities.join(' + ') }, defender: 'card_242' });
      const elemental = !affinities.includes('Neutral');
      assert.deepEqual([response(strike), strike.reflected?.amount, strike.dealt],
        [elemental ? 'reflection' : null, elemental ? 17 : undefined, elemental ? 0 : 17]);
    }
    const cloaked = first(role, { attacker: 'card_161', weapon: 'card_296', defender: 'card_242' });
    const scroll = first(role, { attacker: 'card_161', weapon: 'card_274', defender: 'card_242' });
    assert.deepEqual([response(cloaked), cloaked.dealt, response(scroll), scroll.dealt], [null, 17, null, 45]);
  });

  test(`${owner} Mirror Pendant assigns Attack zero and reflects physical attacks once`, () => {
    const assigning = matchup(role, { defenderStats: { permanentAttack: 44 }, shield: 'card_265' });
    assert.equal(assigning[target].combatAttack, 0);
    assert.equal(assigning[target].permanentAttack, 44);
    const [hit, counter] = run(assigning).strikes;
    assert.deepEqual([response(hit), hit.reflected.amount, hit.reflected.dealt, hit.dealt, counter.outgoing], ['reflection', 17, 17, 0, 0]);
    assert.equal(hit.reflected.source.cardId, 'card_265');
    assert.equal(hit.reflected.source.instanceId, assigning[target].instanceId);
    assert.equal(hit.reflected.source.equipmentInstanceId, assigning[target].equipment.instance.instanceId);
    const critical = first(role, { attacker: 'card_40', defender: 'card_161', shield: 'card_265' });
    assert.deepEqual([critical.criticalHit, critical.outgoing, critical.reflected.amount], [true, 25, 25]);
    const scroll = first(role, { weapon: 'card_274', shield: 'card_265' });
    assert.deepEqual([response(scroll), scroll.dealt], [null, 30]);
  });

  test(`${owner} reflection is terminal against another reflector, free immunity and physical Hit effects`, () => {
    const both = matchup(role, { attacker: 'card_242', defender: 'card_242', shield: 'card_265',
      attackerStats: { permanentCurrentHealth: 13, terrainBonusHealth: 40 }, preparedAttacker: { temporaryBonusHealth: 2 } });
    const fight = run(both);
    const [strike] = fight.strikes;
    assert.equal(fight.strikes.length, 1);
    assert.deepEqual([strike.reflected.amount, strike.reflected.dealt, strike.reflected.overkill, strike.reflected.defeated], [17, 15, 2, true]);
    assert.deepEqual([strike.health[role].exposedBaseHealth, strike.health[role].temporaryBonusHealth, strike.health[role].terrainBonusHealth], [0, 0, 40]);
    assert.equal(fight.defeats.length, 1);
    assert.equal(fight.defeats[0].instance.instanceId, both[role].instanceId);
    assert.deepEqual(fight.defeats[0].source, strike.reflected.source);
    assert.equal(fight.defeats[0].source.kind, 'combat-reflection');

    const protectedAttacker = matchup(role, { attacker: 'card_148', defender: 'card_94', shield: 'card_265' });
    const protectedStrike = run(protectedAttacker).strikes[0];
    assert.equal(protectedStrike.reflected.dealt, 17, 'Snow Beast cannot negate terminal Fire reflection');
    assert.equal(run(protectedAttacker).events.some(event => event.type === 'hit_effect'), false);
    const deathCheck = matchup(role, { attacker: 'card_149', defenderStats: { permanentMaxHealth: 30, permanentCurrentHealth: 30 }, shield: 'card_265' });
    assert.equal(run(deathCheck).strikes[0].reflected.dealt, 17, 'Mantrap cannot roll Instant Death on the reflected packet');
  });

  test(`${owner} Thorn Shield returns the floor and lets the odd remainder trigger a physical Hit effect`, () => {
    const encounter = matchup(role, { attacker: 'card_4', defender: 'card_4', shield: 'card_312' });
    const fight = run(encounter);
    const [hit] = fight.strikes;
    assert.deepEqual([response(hit), hit.outgoing, hit.receivedDamage, hit.dealt, hit.reflected.amount, hit.reflected.dealt],
      ['half-reflection', 17, 9, 9, 8, 8]);
    assert.deepEqual(fight.cashGains, [{ controller: opponent, amount: -18 }, { controller: owner, amount: 18 }]);
    assert.deepEqual([fight.attackTotals[role].attempted, fight.attackTotals[role].prevented, fight.attackTotals[role].dealt,
      fight.attackTotals[role].received.reflection, fight.attackTotals[target].outgoing.reflection], [17, 8, 9, 8, 8]);
    for (const attack of [0, 1]) {
      const low = first(role, { attackerStats: { permanentAttack: attack }, shield: 'card_312' });
      assert.deepEqual([low.dealt, low.reflected?.amount ?? 0], [attack, 0]);
    }
    const scroll = first(role, { weapon: 'card_274', shield: 'card_312' });
    assert.deepEqual([response(scroll), scroll.dealt], [null, 30]);
  });

  test(`${owner} an unblocked Sleep Scroll applies a status without numerical damage or ordinary Hit effects`, () => {
    for (const attacker of ['card_4', 'card_42']) {
      const encounter = matchup(role, { attacker, weapon: 'card_307' });
      const fight = run(encounter);
      const [strike] = fight.strikes;
      assert.deepEqual([strike.damageType, strike.scrollCriticalHit, strike.outgoing, strike.dealt], ['scroll', false, 0, 0]);
      assert.deepEqual([strike.scrollPayload.status, strike.scrollPayload.target, strike.scrollPayload.applied,
        strike.scrollPayload.reflected], ['sleep', target, true, false]);
      assert.equal(fight[target].combatStatus.id, 'sleep');
      assert.equal(fight[target].combatStatus.appliedBy, owner);
      assert.equal(fight[target].combatStatus.sourceCardId, 'card_307');
      assert.equal(fight.events.some(event => event.type === 'hit_effect'), false);
      assert.deepEqual(fight.cashGains, []);
    }
    const mirror = matchup(role, { weapon: 'card_307', defender: 'card_32' });
    const rebound = run(mirror);
    const reboundPayload = rebound.strikes[0].scrollPayload;
    assert.deepEqual([reboundPayload.status, reboundPayload.target, reboundPayload.applied, reboundPayload.reflected], ['sleep', role, true, true]);
    assert.equal(rebound[role].combatStatus.id, 'sleep');
    assert.equal(rebound[role].combatStatus.appliedBy, opponent);
    assert.equal(rebound[target].combatStatus, undefined);
    const immunity = first(role, { weapon: 'card_307', defender: 'card_6', shield: 'card_32' });
    assert.deepEqual([response(immunity), immunity.scrollPayload.applied, immunity.scrollPayload.reflected], ['immunity', false, false]);
  });

  test(`${owner} consecutive reflected Sleep Scroll attempts replace Mirror Ward before the physical counter`, () => {
    const encounter = matchup(role, { attacker: 'card_232', weapon: 'card_307', shield: 'card_32',
      preparedAttacker: { combatStatus: testStatus('mirror-ward', 'card_432', role) }, defenderStats: { permanentAttack: 17 } });
    const fight = run(encounter);
    assert.deepEqual(fight.strikes.map(strike => [strike.role, strike.attempt, response(strike), strike.dealt]),
      [[role, 1, 'reflection', 0], [role, 2, 'reflection', 0], [target, 1, null, 17]]);
    assert.equal(fight[role].combatStatus.id, 'sleep');
    assert.equal(encounter[role].combatStatus.id, 'mirror-ward');
  });

  test(`${owner} uses a single highest-priority qualifying response and floors half reduction`, () => {
    const paid = testStatus('paid-shield', 'card_450', target);
    const ward = testStatus('mirror-ward', 'card_432', target);
    for (const [description, options, kind, dealt] of [
      ['free immunity before reflection', { defender: 'card_242', shield: 'card_278', attacker: 'card_161' }, 'immunity', 0],
      ['free immunity before paid protection', { defender: 'card_115', shield: 'card_278', combatStatus: paid }, 'immunity', 0],
      ['reflection before absorption', { attacker: 'card_63', defender: 'card_97', shield: 'card_265' }, 'reflection', 0],
      ['full reflection before paid protection', { defender: 'card_115', combatStatus: ward }, 'reflection', 0],
      ['absorption before paid protection', { attacker: 'card_63', defender: 'card_97', combatStatus: paid }, 'absorption', 0],
      ['paid protection before half reflection', { shield: 'card_312', combatStatus: paid }, 'paid-immunity', 0],
      ['half reduction before ordinary damage', { shield: 'card_321' }, 'reduction', 8],
      ['ordinary damage for a scroll', { weapon: 'card_274', shield: 'card_321', combatStatus: paid }, null, 30],
    ]) {
      const strike = first(role, options);
      assert.deepEqual([response(strike), strike.dealt], [kind, dealt], description);
      assert.equal(Boolean(strike.paidImmunity), kind === 'paid-immunity', description);
    }
    // Synthetic overlapping equipment isolates the order independently of card equipment restrictions.
    for (const [cardId, kind, dealt] of [['card_312', 'half-reflection', 9], ['card_321', 'reduction', 8]]) {
      const encounter = matchup(role, { defender: 'card_79' });
      encounter[target].equipment = equip(cardId, fighter(target, mercenary));
      const strike = run(encounter).strikes[0];
      assert.deepEqual([response(strike), strike.dealt], [kind, dealt]);
    }
  });

  test(`${owner} Ferryman and Paid Shield charge the documented rate per qualifying physical attack`, () => {
    const paid = testStatus('paid-shield', 'card_450', target, owner);
    for (const [defender, combatStatus, amount, source] of [
      ['card_115', undefined, 34, 'card_115'], ['card_115', paid, 34, 'card_115'], [mercenary, paid, 51, 'card_450'],
    ]) {
      const fight = run(matchup(role, { defender, combatStatus }));
      assert.deepEqual([response(fight.strikes[0]), fight.strikes[0].dealt], ['paid-immunity', 0]);
      assert.deepEqual(fight.obligations.map(item => [item.amount, item.debtor, item.creditor, item.source.cardId]),
        [[amount, opponent, null, source]]);
    }
    for (const options of [{ weapon: 'card_274' }, { weapon: 'card_307' }, { attackerStats: { permanentAttack: 0 } }]) {
      assert.equal(run(matchup(role, { defender: 'card_115', combatStatus: paid, ...options })).obligations, undefined);
    }
  });

  test(`${owner} Flame Newt heals persistent injury first and takes no damage or Hit payload`, () => {
    const encounter = matchup(role, { attacker: 'card_63', weapon: 'card_320', defender: 'card_97',
      defenderStats: { permanentCurrentHealth: 25, permanentMaxHealth: 50, terrainBonusHealth: 20 },
      preparedDefender: { temporaryBonusHealth: 10 } });
    const fight = run(encounter);
    const attacks = fight.strikes.filter(strike => strike.role === role);
    assert.deepEqual(attacks.map(strike => [strike.absorbed, strike.dealt, strike.health[target].exposedBaseHealth,
      strike.health[target].temporaryBonusHealth, strike.health[target].terrainBonusHealth]), [[17, 0, 42, 10, 20], [17, 0, 50, 19, 20]]);
    assert.equal(fight[target].combatStatus, undefined);
    assert.equal(survivingHealth(fight[target]), 50);
    assert.equal(fight.attackTotals[role].dealt, 0);
    assert.equal(fight.attackTotals[target].received.physical, 0);
    const suppressed = first(role, { attacker: 'card_63', defender: 'card_97', defenderStats: { permanentMaxHealth: 50 },
      preparedDefender: { exposedBaseHealth: 39, suppressedBaseHealth: 8, temporaryBonusHealth: 5 } });
    assert.deepEqual([suppressed.health[target].exposedBaseHealth, suppressed.health[target].suppressedBaseHealth,
      suppressed.health[target].temporaryBonusHealth], [42, 8, 19]);
    const full = first(role, { attacker: 'card_63', defender: 'card_97' });
    assert.deepEqual([full.absorbed, full.health[target].exposedBaseHealth, full.health[target].temporaryBonusHealth], [17, 80, 17]);
    const scroll = first(role, { attacker: 'card_63', weapon: 'card_274', defender: 'card_97' });
    const wrongElement = first(role, { defender: 'card_97' });
    assert.deepEqual([scroll.absorbed, scroll.dealt, wrongElement.absorbed, wrongElement.dealt], [0, 30, 0, 17]);
  });

  test(`${owner} reserved Blood Vine healing rescues lethal half reflection before confirmation`, () => {
    const fight = run(matchup(role, { attacker: 'card_239', attackerStats: { permanentCurrentHealth: 8, terrainBonusHealth: 20 },
      shield: 'card_312', defenderStats: { permanentCurrentHealth: 9 } }));
    const [strike, hit, checkpoint] = fight.events;
    assert.deepEqual([strike.type, strike.reflected.defeated, strike.health[role].alive, strike.health[target].alive], ['strike', true, false, false]);
    assert.deepEqual([hit.type, hit.effect, hit.amount, hit.health[role].exposedBaseHealth], ['hit_effect', 'drain-health', 9, 9]);
    assert.deepEqual([checkpoint.type, checkpoint.role, fight[role].alive, fight.defeats.length], ['death_checkpoint', target, true, 1]);
    const recoiling = run(matchup(role, { attacker: 'card_239', attackerStats: { permanentCurrentHealth: 5 },
      preparedAttacker: { combatStatus: testStatus('confusion', 'card_226', role, opponent) },
      defenderStats: { permanentCurrentHealth: 17 } }));
    assert.equal(recoiling.strikes[0].recoil.defeated, true);
    assert.equal(recoiling[role].alive, true);
    assert.equal(survivingHealth(recoiling[role]), 17);
    assert.deepEqual(recoiling.defeats.map(death => death.role), [target]);
  });

  test(`${owner} half reflection and a reserved Instant Death confirm one simultaneous death batch`, () => {
    const encounter = matchup(role, { attacker: 'card_149', attackerStats: { permanentCurrentHealth: 8 }, shield: 'card_312',
      defenderStats: { permanentCurrentHealth: 30, permanentMaxHealth: 30 } });
    const checks = [];
    const fight = run(encounter, { checkChance: chance => { checks.push(chance); return true; } });
    assert.deepEqual(checks, [80]);
    assert.deepEqual(fight.defeats.map(death => death.role), ['invader', 'defender']);
    assert.equal(fight.defeats.find(death => death.role === role).source.kind, 'combat-reflection');
    assert.equal(fight.defeats.find(death => death.role === target).source.cardId, 'card_149');
    assert.deepEqual(fight.events.map(event => event.type), ['strike', 'hit_effect', 'death_checkpoint', 'death_checkpoint']);
  });

  test(`${owner} Spite Mask counts reflected actual damage and Fire Lily counts its own strikes`, () => {
    const spite = run(matchup(role, { weapon: 'card_251', shield: 'card_312' }));
    const spiteEffect = spite.events.find(event => event.sourceCardId === 'card_251');
    assert.equal(spiteEffect.amount, 8);
    assert.equal(spite.attackTotals[role].received.reflection, 8);
    assert(Object.isFrozen(spite.attackTotals[role].received));
    const reflected = run(matchup(role, { defender: 'card_240', shield: 'card_265' }));
    assert.deepEqual([reflected.attackTotals[target].dealt, reflected.attackTotals[target].outgoing.reflection], [0, 17]);
    assert.equal(reflected.defeats[0].source.cardId, 'card_240');
    const scroll = run(matchup(role, { attacker: 'card_240', weapon: 'card_274' }));
    assert.equal(scroll.attackTotals[role].dealt, 30);
    assert.equal(scroll.defeats.length, 0);
  });

  test(`${owner} Gold Slime excludes reflected numerical scroll damage from its crystal gain`, () => {
    const fight = run(matchup(role, { attacker: 'card_121', weapon: 'card_34', defender: 'card_32',
      defenderStats: { permanentAttack: 17 } }));
    assert.equal(fight.attackTotals[role].received.reflection, 20);
    assert.equal(fight.attackTotals[role].scrollReflectionReceived, 20);
    assert.equal(fight.attackTotals[role].received.physical, 17);
    assert.deepEqual(fight.cashGains, [{ controller: owner, amount: 85 }]);
  });

  test(`${owner} a lethal reflected strike qualifies the surviving Devourer for its B1 victory growth`, () => {
    const fight = run(matchup(role, { attackerStats: { permanentCurrentHealth: 17 }, defender: 'card_184', shield: 'card_265',
      defenderStats: { permanentAttack: 40, permanentCurrentHealth: 30, permanentMaxHealth: 40 } }));
    assert.deepEqual(fight.defeats.map(death => [death.role, death.source.kind, death.source.cardId]), [[role, 'combat-reflection', 'card_265']]);
    assert.deepEqual([fight[target].permanentAttack, survivingHealth(fight[target]), fight[target].permanentMaxHealth], [50, 40, 50]);
    assert.deepEqual(fight.events.map(event => event.type), ['strike', 'death_checkpoint', 'victory_effect']);
  });

  test(`${owner} Confusion recoils once per damaging strike without reflecting or activating defenses`, () => {
    const confusion = testStatus('confusion', 'card_226', role, opponent);
    const encounter = matchup(role, { attacker: 'card_232', weapon: 'card_274', shield: 'card_278',
      preparedAttacker: { combatStatus: confusion, temporaryBonusHealth: 5 }, attackerStats: { terrainBonusHealth: 40 },
      defenderStats: { permanentCurrentHealth: 34 } });
    const fight = run(encounter);
    assert.deepEqual(fight.strikes.map(strike => [strike.attempt, strike.dealt, strike.recoil.amount]), [[1, 30, 9], [2, 4, 1]]);
    assert.deepEqual(fight.strikes[0].recoil.damage, { terrainBonusHealth: 0, temporaryBonusHealth: 5, exposedBaseHealth: 4 });
    assert.equal(fight.strikes[1].health[role].terrainBonusHealth, 40);
    assert.equal(fight.attackTotals[role].dealt, 34);
    assert.equal(fight.attackTotals[role].received.recoil, 10);
    for (const option of [{ shield: 'card_278' }, { shield: 'card_265' }, { weapon: 'card_307' },
      { attackerStats: { permanentAttack: 3 } }]) {
      const strike = first(role, { ...option, preparedAttacker: { combatStatus: confusion } });
      assert.equal(strike.recoil, undefined);
    }
  });

  test(`${owner} lethal Confusion recoil remains self-inflicted when the opponent applied it`, () => {
    const encounter = matchup(role, { attacker: 'card_232', attackerStats: { permanentCurrentHealth: 1 },
      defenderStats: { permanentCurrentHealth: 4 }, preparedAttacker: { playerStatuses: [{ id: 'bounty' }],
        combatStatus: testStatus('confusion', 'card_226', role, opponent) }, preparedDefender: { playerStatuses: [{ id: 'bounty' }] } });
    const fight = run(encounter);
    assert.equal(fight.strikes.length, 1);
    assert.deepEqual(fight.defeats.map(death => death.role), ['invader', 'defender']);
    const { source } = fight.defeats.find(death => death.role === role);
    assert.deepEqual([source.kind, source.actor, source.appliedBy, source.instanceId],
      ['combat-recoil', owner, opponent, encounter[role].instanceId]);
    assert.deepEqual(fight.cashGains, [{ controller: owner, amount: 200, deathInstanceId: encounter[target].instanceId }]);
    assert.equal(fight.events.filter(event => event.type === 'timed_bounty').length, 1);
  });

  test(`${owner} Timed Bounty distinguishes attributed suppression, later status deaths, and self-destruction`, () => {
    const award = { playerStatuses: [{ id: 'bounty' }] };
    for (const [id, cardId, health, opposing, expected] of [
      ['fever', 'card_397', 10, true, 1], ['heavy-toll', 'card_383', 5, false, 0],
      ['poison', 'card_422', 20, true, 1], ['death-sentence', 'card_447', 50, true, 1],
    ]) {
      const encounter = matchup(role, { attackerStats: { permanentAttack: 0 }, defenderStats: { permanentCurrentHealth: health },
        combatStatus: testStatus(id, cardId, target, opposing ? owner : opponent), preparedAttacker: award, preparedDefender: award });
      const fight = run(encounter);
      assert.deepEqual(fight.defeats.map(death => [death.role, death.source.cardId]), [[target, cardId]]);
      assert.deepEqual(fight.cashGains, expected ? [{ controller: owner, amount: 200, deathInstanceId: encounter[target].instanceId }] : []);
      if (expected) {
        const index = fight.events.findIndex(event => event.type === 'death_checkpoint');
        const payout = fight.events[index + 1];
        assert.deepEqual([payout.type, payout.role, payout.target, payout.amount, payout.instanceId],
          ['timed_bounty', role, target, 200, encounter[target].instanceId]);
      }
    }
  });

  test(`${owner} Timed Bounty rewards opposing damage at simultaneous and subsequent death checkpoints`, () => {
    const award = { playerStatuses: [{ id: 'bounty' }] };
    const both = matchup(role, { attackerStats: { permanentCurrentHealth: 8 }, shield: 'card_312',
      defenderStats: { permanentCurrentHealth: 9 }, preparedAttacker: award, preparedDefender: award });
    const simultaneous = run(both);
    assert.deepEqual(simultaneous.defeats.map(death => death.role), ['invader', 'defender']);
    assert.deepEqual(simultaneous.events.map(event => [event.type, event.role]), [['strike', role],
      ['death_checkpoint', 'invader'], ['timed_bounty', 'defender'], ['death_checkpoint', 'defender'], ['timed_bounty', 'invader']]);
    assert.deepEqual(simultaneous.cashGains.map(item => [item.controller, item.deathInstanceId, item.amount]),
      [['rival', both.invader.instanceId, 200], ['player', both.defender.instanceId, 200]]);

    const wisp = matchup(role, { attackerStats: { permanentCurrentHealth: 30 }, defender: 'card_100',
      defenderStats: { permanentCurrentHealth: 17 }, preparedAttacker: award, preparedDefender: award });
    const subsequent = run(wisp);
    assert.deepEqual(subsequent.defeats.map(death => [death.role, death.source.cardId]), [[target, mercenary], [role, 'card_100']]);
    assert.deepEqual(subsequent.events.map(event => event.type),
      ['strike', 'death_checkpoint', 'timed_bounty', 'defeat_effect', 'death_checkpoint', 'timed_bounty']);
    assert.deepEqual(subsequent.cashGains.map(item => [item.controller, item.deathInstanceId, item.amount]),
      [[owner, wisp[target].instanceId, 200], [opponent, wisp[role].instanceId, 200]]);

    const balloon = matchup(role, { attacker: 'card_201', defenderStats: { permanentCurrentHealth: 17 },
      preparedAttacker: award, preparedDefender: award });
    const victory = run(balloon);
    assert.deepEqual(victory.defeats.map(death => [death.role, death.source.actor]), [[target, owner], [role, owner]]);
    assert.deepEqual(victory.cashGains, [{ controller: owner, amount: 200, deathInstanceId: balloon[target].instanceId }]);
  });
}

function board(actor) {
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, phase: PHASES.SPELL, turnOrder: [actor, opponentOf(actor)] });
  for (const participant of Object.values(state.participants)) participant.crystals = 500;
  return state;
}

function occupy(state, owner, cardId = mercenary, { level = 2, id = spaceId, ...stats } = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  return Object.assign(state.territories[id], { owner, level, creature: { instance: copy(cardId), attack, health, maxHealth, ...stats } });
}

function placeStatus(state, id, sourceCardId, target, appliedBy) {
  const status = makeStatus(id, sourceCardId, target, appliedBy, state);
  assert(applyStatus(state, status));
  return status;
}

function cast(state, actor, cardId, target) {
  const spell = copy(cardId);
  const participant = state.participants[actor];
  participant.hand.push(spell);
  const quote = previewSpell(state, actor, spell.instanceId, target, cards);
  assert(quote.ok, quote.reason);
  const before = participant.crystals;
  const result = commitSpell(state, actor, spell.instanceId, target, cards, quote, { rng: noRoll });
  assert(result.ok, result.reason);
  assert.equal(participant.crystals, before - quote.cost);
  assert.equal(participant.spent.filter(item => item === spell).length, 1);
  return quote;
}

function invade(state, actor, { attacker = mercenary, weapon, shield } = {}) {
  const opponent = opponentOf(actor);
  const landing = Object.freeze({ id: state.battleHistory.length + 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, lastLanding: landing, phase: PHASES.LANDING_DECISION, hasRolled: true, boardActionUsed: false });
  const advancing = copy(attacker);
  state.participants[actor].position = spaceId;
  state.participants[actor].hand.push(advancing);
  const result = commitInvasion(state, actor, landing, advancing.instanceId, cards);
  assert(result.ok, result.reason);
  for (const [participant, equipment] of [[actor, weapon], [opponent, shield]]) {
    const item = equipment ? copy(equipment) : null;
    if (item) state.participants[participant].hand.push(item);
    const commitment = commitEquipment(state, participant, state.equipmentDecision, item?.instanceId ?? null, cards, noRoll);
    assert(commitment.ok, commitment.reason);
  }
  return state.combatEncounter;
}

function settle(state, encounter) {
  const result = completeInvasion(state, encounter, drawOptions);
  assert(result.ok, result.reason);
  return result;
}

for (const actor of ['player', 'rival']) {
  const enemy = opponentOf(actor);

  test(`${actor} Phantom applies its Paid Shield on normal summon and after a successful hand invasion`, () => {
    const summoned = board(actor);
    summoned.phase = PHASES.LANDING;
    summoned.participants[actor].position = spaceId;
    const phantom = copy('card_213');
    summoned.participants[actor].hand.push(phantom);
    assert(summonCreature(summoned, actor, phantom.instanceId, cards).ok);
    const plot = summoned.territories[spaceId];
    assert.equal(plot.creature.instance, phantom);
    assert.deepEqual([plot.status.id, plot.status.sourceCardId, plot.status.appliedBy], ['paid-shield', 'card_213', actor]);
    const defense = invade(summoned, enemy);
    const guard = run(defense).obligations[0];
    assert.deepEqual([guard.amount, guard.debtor, guard.source.cardId], [120, actor, 'card_213']);

    const conquering = board(actor);
    const destination = occupy(conquering, enemy, mercenary, { attack: 0, health: 10 });
    const assault = invade(conquering, actor, { attacker: 'card_213' });
    assert.equal(assault.invader.combatStatus, undefined);
    settle(conquering, assault);
    assert.deepEqual([conquering.combatResult.outcome, destination.owner, destination.status.id, destination.status.sourceCardId],
      ['captured', actor, 'paid-shield', 'card_213']);
  });

  test(`${actor} Mirror Ward reflects the original physical attack with the current owner's provenance`, () => {
    const state = board(actor);
    const tile = occupy(state, enemy, mercenary, { attack: 0, health: 70, maxHealth: 70 });
    cast(state, actor, 'card_432', spaceId);
    assert.deepEqual([tile.status.id, tile.status.sourceCardId, tile.status.appliedBy], ['mirror-ward', 'card_432', actor]);
    const encounter = invade(state, actor);
    const expectedToll = landingToll(state, actor, spaceId);
    settle(state, encounter);
    const { outcome, toll, deaths, record } = state.combatResult;
    assert.deepEqual([outcome, toll, tile.owner], ['defended', expectedToll, enemy]);
    assert.deepEqual([deaths[0].instance, deaths[0].controller, deaths[0].source.actor, deaths[0].source.appliedBy, deaths[0].source.cardId],
      [encounter.invader.instance, actor, enemy, actor, 'card_432']);
    assert.equal(record.events.filter(event => event.type === 'death_checkpoint').length, 1);
  });

  test(`${actor} Paid Shield prevents both incoming strikes and queues each fixed charge before landing toll`, () => {
    const state = board(actor);
    const tile = occupy(state, enemy, mercenary, { level: 2, attack: 0, health: 70, maxHealth: 70 });
    cast(state, actor, 'card_450', spaceId);
    assert.deepEqual([tile.status.id, tile.status.sourceCardId, tile.status.appliedBy], ['paid-shield', 'card_450', actor]);
    placeStatus(state, 'free-casting', 'card_482', enemy, enemy);
    state.participants[enemy].crystals = 0;
    const encounter = invade(state, actor, { attacker: 'card_116', weapon: 'card_320', shield: 'card_312' });
    assert.equal(encounter.defender.equipment.cost, 0);
    const expectedToll = landingToll(state, actor, spaceId);
    const available = state.participants[actor].crystals;
    assert(settle(state, encounter).blocked);
    const result = state.combatResult;
    const charges = result.fight.obligations;
    assert.deepEqual(charges.map(({ amount, trigger, debtor }) => [amount, trigger.attempt, debtor]), [[90, 1, enemy], [90, 2, enemy]]);
    assert(charges.every(item => Object.isFrozen(item) && Object.isFrozen(item.trigger)));
    assert.equal(result.fight.strikes.filter(event => event.role === 'invader' && event.dealt === 0).length, 2);
    assert.deepEqual(result.record.events.filter(event => event.type === 'combat_obligation').map(event => event.status), ['pending', 'queued']);
    assert.deepEqual(state.pendingObligations.map(debt => [debt.kind, debt.amount]), [['combat-immunity', 90], ['toll', expectedToll]]);
    assert.equal(result.outcome, 'retreat');
    assert.equal(tile.creature.health, 70);
    assert.equal(previewLiquidation(state, enemy, spaceId).ok, false);
    assert(acknowledgeCombat(state, result));
    const release = previewLiquidation(state, enemy, spaceId);
    assert(release.ok && release.proceeds >= 180);
    assert(liquidateTerritory(state, enemy, release, drawOptions).ok);
    assert.deepEqual([tile.owner, tile.creature, tile.level, state.destructionCount], [null, null, 1, 0]);
    assert.deepEqual([state.participants[actor].crystals, state.participants[enemy].crystals],
      [available - expectedToll, release.proceeds - 180 + expectedToll]);
    assert.equal(state.pendingObligations.length, 0);
    assert.equal(state.tollObligation.status, 'paid');
    assert.equal(completeInvasion(state, encounter, drawOptions).ok, false);
    assert.equal(liquidateTerritory(state, enemy, release, drawOptions).ok, false);
  });

  test(`${actor} the second Paid Shield charge can bankrupt the defender after liquidation and before frozen toll`, () => {
    const state = board(actor);
    const tile = occupy(state, enemy, mercenary, { level: 1, attack: 0 });
    placeStatus(state, 'paid-shield', 'card_450', spaceId, enemy);
    state.participants[enemy].crystals = 0;
    const encounter = invade(state, actor, { attacker: 'card_116', weapon: 'card_320' });
    const frozenToll = landingToll(state, actor, spaceId);
    assert(settle(state, encounter).blocked);
    assert(acknowledgeCombat(state, state.combatResult));
    const release = previewLiquidation(state, enemy, spaceId);
    assert.deepEqual([release.ok, release.bankrupt, release.proceeds], [true, false, 100]);
    const resumed = liquidateTerritory(state, enemy, release, drawOptions);
    assert(resumed.ok && !resumed.blocked && !resumed.turnEnded);
    assert.deepEqual(resumed.bankruptcy, { paid: 10, forgiven: 80 });
    assert.deepEqual([state.participants[enemy].crystals, state.participants[enemy].position], [CONFIG.startingCrystals + frozenToll, 0]);
    assert.deepEqual([tile.owner, state.tollObligation.status, state.destructionCount], [null, 'paid', 0]);
  });

  test(`${actor} a committed Sleep Scroll stops toll without consuming Health or leaving the battle pending`, () => {
    const state = board(actor);
    const tile = occupy(state, enemy, mercenary, { attack: 0 });
    const encounter = invade(state, actor, { weapon: 'card_307' });
    settle(state, encounter);
    const result = state.combatResult;
    assert.deepEqual([tile.status.id, tile.creature.health, tile.owner, result.outcome, result.toll], ['sleep', 40, enemy, 'retreat', 0]);
    assert.equal(state.participants[actor].spent.filter(item => item.cardId === 'card_307').length, 1);
    assert(result.record.events.some(event => event.type === 'strike' && event.scrollPayload?.applied));
    assert(acknowledgeCombat(state, result));
    assert.equal(state.combatResult, null);
  });

  test(`${actor} reflection plus Oracle defeat suspends off-turn overflow and resumes the same fight`, () => {
    const state = board(actor);
    cast(state, actor, 'card_394', actor);
    const tile = occupy(state, enemy, 'card_119', { attack: 30, health: 5 });
    const defender = state.participants[enemy];
    defender.hand = Array.from({ length: HAND_LIMIT }, () => copy(mercenary));
    const drawn = copy('card_18');
    defender.drawPile = [drawn];
    const encounter = invade(state, actor, { weapon: 'card_265' });
    const before = state.participants[actor].crystals;
    assert(settle(state, encounter).awaitingDiscard);
    assert.equal(state.pendingDiscard.actor, enemy);
    assert.equal(state.pendingDiscard.drawId, drawn.instanceId);
    assert.equal(state.combatResult, null);
    assert.equal(tile.owner, enemy);
    assert.equal(state.destructionCount, 0);
    assert.equal(state.participants[actor].crystals, before);
    assert.equal(discardCard(state, actor, drawn.instanceId, drawn.instanceId).ok, false);
    assert(discardCard(state, enemy, drawn.instanceId, drawn.instanceId).ok);
    settle(state, encounter);
    assert.deepEqual([state.combatResult.outcome, state.combatResult.toll, tile.owner, state.destructionCount], ['captured', null, actor, 1]);
    assert.equal(state.combatResult.deaths[0].source.kind, 'combat-reflection');
    assert.equal(state.participants[actor].crystals, before + 200);
    assert.equal(state.combatResult.record.events.filter(event => event.sourceCardId === 'card_119' && event.effect === 'draw').length, 1);
    assert.equal(defender.spent.filter(item => item === drawn).length, 1);
    assert.equal(state.battleHistory.length, 1);
    assert.equal(state.combatResult.record.events.filter(event => event.type === 'timed_bounty').length, 1);
    assert.equal(completeInvasion(state, encounter, drawOptions).ok, false);
    assert.equal(state.participants[actor].crystals, before + 200);
  });

  test(`${actor} Bounty can target the other participant and expires at the caster's fourth later Spell phase`, () => {
    const state = board(actor);
    state.round = 6;
    const tile = occupy(state, enemy, mercenary, { attack: 0 });
    cast(state, actor, 'card_394', enemy);
    const recipient = state.participants[enemy];
    const [bounty] = recipient.statuses;
    assert.deepEqual([bounty.id, bounty.sourceCardId, bounty.appliedBy, bounty.target], ['bounty', 'card_394', actor, enemy]);
    assert.deepEqual(bounty.expiry, { kind: 'phase', round: 10, phase: PHASES.SPELL, participant: actor });
    assert.deepEqual(state.participants[actor].statuses, []);
    state.round = 9;
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.equal(recipient.statuses[0], bounty);
    const encounter = invade(state, actor, { shield: 'card_265' });
    const before = recipient.crystals;
    const toll = landingToll(state, actor, spaceId);
    settle(state, encounter);
    assert.equal(state.combatResult.outcome, 'defended');
    assert.equal(tile.owner, enemy);
    assert.equal(recipient.crystals, before + 200 + toll);
    assert.equal(state.combatResult.deaths[0].source.actor, enemy);
    assert(acknowledgeCombat(state, state.combatResult));
    state.round = 10;
    state.activeParticipant = enemy;
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.equal(recipient.statuses[0], bounty);
    state.activeParticipant = actor;
    expirePhaseStatuses(state, PHASES.MOVE);
    assert.equal(recipient.statuses[0], bounty);
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.deepEqual(recipient.statuses, []);
  });

  test(`${actor} an eligible Spell Guard cancels Timed Bounty after the spell's payment`, () => {
    const state = board(actor);
    const protectedPlayer = state.participants[enemy];
    const guard = placeStatus(state, 'spell-guard', 'card_329', enemy, enemy);
    const quote = cast(state, actor, 'card_394', enemy);
    assert.equal(quote.automaticProtection.status, guard);
    assert.equal(quote.cost, cards.card_394.costCrystals);
    assert.deepEqual(protectedPlayer.statuses, []);
    assert.equal(state.log.filter(entry => entry.kind === 'status-consumed').length, 1);
  });

  test(`${actor} Timed Bounty ignores consumed equipment and assists, hand destruction, retreat and return`, () => {
    const hand = board(actor);
    placeStatus(hand, 'bounty', 'card_394', actor, actor);
    occupy(hand, enemy, mercenary, { attack: 0, health: 90, maxHealth: 90 });
    const destroyedInHand = copy('card_161');
    hand.participants[enemy].hand.push(destroyedInHand);
    const bloodMidge = invade(hand, actor, { attacker: 'card_116', weapon: 'card_320' });
    settle(hand, bloodMidge);
    assert.equal(hand.combatResult.outcome, 'retreat');
    assert.equal(hand.combatResult.fight.cashGains.length, 0);
    assert.equal(hand.destructionHistory.length, 0);
    assert(hand.participants[enemy].spent.includes(destroyedInHand));
    assert(hand.participants[actor].spent.includes(bloodMidge.invader.equipment.instance));

    const assist = board(actor);
    placeStatus(assist, 'bounty', 'card_394', actor, actor);
    occupy(assist, enemy, mercenary, { attack: 0, health: 100, maxHealth: 100 });
    const highwayman = invade(assist, actor, { attacker: 'card_4', weapon: mercenary });
    assert(highwayman.invader.equipment.assist);
    settle(assist, highwayman);
    assert.equal(assist.combatResult.outcome, 'retreat');
    assert.equal(assist.destructionHistory.length, 0);
    assert(!assist.combatResult.record.events.some(event => event.type === 'timed_bounty'));
    assert(assist.participants[actor].spent.includes(highwayman.invader.equipment.instance));

    const returning = board(actor);
    const territory = occupy(returning, enemy);
    const returned = territory.creature.instance;
    placeStatus(returning, 'bounty', 'card_394', actor, actor);
    placeStatus(returning, 'sleep', 'card_307', spaceId, enemy);
    cast(returning, actor, 'card_364', spaceId);
    assert.equal(territory.owner, null);
    assert(returning.participants[enemy].hand.includes(returned));
    assert.equal(returning.destructionHistory.length, 0);
  });

  test(`${actor} Death Bounty pays only its separate spell destruction reward while Timed Bounty is active`, () => {
    const state = board(actor);
    occupy(state, enemy, mercenary, { health: 17, maxHealth: 70 });
    placeStatus(state, 'bounty', 'card_394', actor, actor);
    placeStatus(state, 'death-bounty', 'card_455', spaceId, actor);
    const before = state.participants[actor].crystals;
    const spell = copy('card_333');
    state.participants[actor].hand.push(spell);
    const quote = previewSpell(state, actor, spell.instanceId, spaceId, cards);
    assert(quote.ok, quote.reason);
    assert(commitSpell(state, actor, spell.instanceId, spaceId, cards, quote, { rng: noRoll }).ok);
    assert.equal(state.participants[actor].crystals, before - quote.cost + 350);
    assert.equal(state.destructionHistory.length, 1);
    assert.equal(state.destructionHistory[0].source.kind, 'spell');
    assert.equal(state.participants[actor].statuses[0].id, 'bounty');
  });

  test(`${actor} an opposing Bounty earns nothing when the defender's own Health modifier destroys it before the first strike`, () => {
    for (const [cardId, shield] of [['card_106', null], [mercenary, 'card_314']]) {
      const state = board(actor);
      cast(state, actor, 'card_394', actor);
      const tile = occupy(state, enemy, cardId, { attack: 20, health: 25 });
      const creature = tile.creature.instance;
      const encounter = invade(state, actor, { shield });
      const before = state.participants[actor].crystals;
      settle(state, encounter);
      const { fight, deaths } = state.combatResult;
      assert.equal(fight.strikes.length, 0);
      assert.equal(deaths.length, 1);
      assert.equal(deaths[0].instance, creature);
      assert.deepEqual(deaths[0].source, { kind: 'combat-preparation', actor: enemy, cardId: shield ?? cardId,
        instanceId: creature.instanceId, ...(shield && { equipmentInstanceId: encounter.defender.equipment.instance.instanceId }) });
      assert.equal(state.participants[actor].crystals, before);
      assert.equal(fight.cashGains.length, 0);
    }
  });
}
