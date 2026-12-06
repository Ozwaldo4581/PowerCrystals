import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { blocksScrollPayload } from '../combat-abilities.js';
import { combatEffectText, combatSetupOutcomes, describeLandingCombat, describeMovementCombat,
  prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { checkInvasion, commitEquipment, commitInvasion, completeInvasion, PHASES } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = ['a', 'b', 'c', 'd'].flatMap(suffix => validateExpansionCards(read(`../assets/power-crystals-expansion-${suffix}.json`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const copy = id => expandRecipe({ [id]: 1 })[0];
const sides = ['player', 'rival'];
const enemyOf = side => sides.find(id => id !== side);
const setStatus = (state, id, source, target, actor = state.activeParticipant) => {
  assert(applyStatus(state, makeStatus(id, source, target, actor, state)));
};

function occupy(state, spaceId, owner, id, stats = {}) {
  const { attack, health, maxHealth } = cardsById[id];
  const creature = { instance: copy(id), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, level: 3, creature });
  return creature;
}

function fixture(actor, invader = 'card_16', defender = 'card_16', spaceId = 2, stats) {
  const state = createInitialState();
  const other = enemyOf(actor);
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, hasRolled: true, turnOrder: [actor, other] });
  const landing = state.lastLanding = { id: 1, visitor: actor, spaceId };
  const instance = copy(invader);
  state.participants[actor].position = spaceId;
  state.participants[actor].hand = [instance];
  occupy(state, spaceId, other, defender, stats);
  return { state, landing, instance, other, battle: (position = state) =>
    describeLandingCombat(position, landing, instance, cardsById[invader], cardsById) };
}

for (const actor of sides) {
  test(`${actor} Hex Cat and Rune Beast test the reserved combat territory, in either role`, () => {
    const hex = fixture(actor, 'card_88', 'card_160');
    const { state, other } = hex;
    setStatus(state, 'land-lock', 'card_351', 'land-lock');
    setStatus(state, 'war-chant', 'card_336', other);
    let result = prepareCombat(hex.battle());
    assert.deepEqual([result.invader.combatAttack, result.invader.temporaryBonusHealth], [30, 0]);
    assert.equal(result.defender.suppressedBaseHealth, 0);

    setStatus(state, 'half-toll', 'card_373', 2);
    result = prepareCombat(hex.battle());
    assert.deepEqual([result.invader.combatAttack, result.invader.temporaryBonusHealth], [50, 20]);
    assert.deepEqual([result.defender.exposedBaseHealth, result.defender.suppressedBaseHealth, survivingHealth(result.defender)], [40, 20, 60]);

    const rune = fixture(actor, 'card_160', 'card_88');
    setStatus(rune.state, 'half-toll', 'card_373', 2);
    result = prepareCombat(rune.battle());
    assert.deepEqual([result.invader.exposedBaseHealth, result.invader.suppressedBaseHealth], [40, 20]);
    assert.deepEqual([result.defender.combatAttack, result.defender.temporaryBonusHealth], [50, 20]);

    const moving = occupy(rune.state, 1, actor, 'card_88');
    setStatus(rune.state, 'battle-fervor', 'card_395', 1);
    delete rune.state.territories[2].status;
    const projected = { ...rune.state, territories: { ...rune.state.territories, 1: { ...rune.state.territories[1], owner: null, creature: null } } };
    result = prepareCombat(describeMovementCombat(projected, 1, 2, actor, moving, cardsById));
    assert.deepEqual([result.invader.combatAttack, result.invader.temporaryBonusHealth], [30, 0]);
  });

  test(`${actor} Terrain Bond and Break alter only entering defender terrain qualification`, () => {
    const neutral = fixture(actor);
    assert.equal(neutral.battle().defender.terrainBonusHealth, 0);
    setStatus(neutral.state, 'terrain-bond', 'card_414', 2);
    const battle = neutral.battle();
    assert.deepEqual([battle.defender.affinity, battle.defender.terrainBonusHealth, battle.invader.terrainBonusHealth], ['Neutral', 30, 0]);
    const fish = fixture(actor, 'card_16', 'card_129');
    assert.equal(fish.battle().defender.terrainBonusHealth, 30);
    setStatus(fish.state, 'terrain-break', 'card_328', 2);
    assert.equal(fish.battle().defender.terrainBonusHealth, 0);
  });

  test(`${actor} Battle Fervor, Fever, Heavy Toll and Chants use the documented layers and Health pools`, () => {
    const { state, other, battle } = fixture(actor, 'card_16', 'card_16', 2, { attack: 10, health: 25 });
    setStatus(state, 'battle-fervor', 'card_395', 2);
    setStatus(state, 'war-chant', 'card_336', actor);
    setStatus(state, 'guard-chant', 'card_469', other);
    let result = prepareCombat(battle(), { defender: { health: 10 } });
    assert.equal(result.invader.combatAttack, 60);
    assert.deepEqual([result.defender.combatAttack, result.defender.exposedBaseHealth, result.defender.temporaryBonusHealth], [40, 25, 60]);
    assert.deepEqual(result.defender.healthContributions.map(x => x.layer), ['creature status', 'player status', 'equipment']);
    assert.equal(survivingHealth(result.defender), 25);

    setStatus(state, 'fever', 'card_397', 2);
    result = prepareCombat(battle());
    assert.deepEqual([result.defender.combatAttack, result.defender.exposedBaseHealth, result.defender.suppressedBaseHealth], [0, 25, 0]);

    setStatus(state, 'heavy-toll', 'card_383', 2);
    for (const participant of Object.values(state.participants)) participant.statuses = [];
    result = prepareCombat(battle());
    assert.deepEqual([result.defender.exposedBaseHealth, result.defender.suppressedBaseHealth, survivingHealth(result.defender)], [15, 10, 25]);
    const heavyBattle = battle();
    const landedHit = resolveCombat(prepareCombat({ ...heavyBattle, invader: { ...heavyBattle.invader, permanentAttack: 5 } }));
    assert.deepEqual([landedHit.defender.exposedBaseHealth, landedHit.defender.suppressedBaseHealth,
      survivingHealth(landedHit.defender)], [10, 10, 20]);

    const fish = fixture(actor, 'card_16', 'card_129', 2, { health: 20 });
    setStatus(fish.state, 'fever', 'card_397', 2);
    result = prepareCombat(fish.battle());
    assert.deepEqual([result.defender.alive, result.defender.exposedBaseHealth, result.defender.suppressedBaseHealth,
      result.defender.terrainBonusHealth, resolveCombat(result).strikes.length], [false, 0, 20, 30, 0]);
  });

  test(`${actor} Flame Sylph reads only the public draw-pile count at the three-card boundary`, () => {
    const { state, other, battle } = fixture(actor, 'card_93');
    state.participants[actor].drawPile = [copy('card_17')];
    state.participants[other].drawPile = [copy('card_16'), copy('card_18'), copy('card_19')];
    assert.equal(prepareCombat(battle()).invader.combatAttack, 30);
    state.participants[other].drawPile.push(copy('card_160'));
    const locked = battle();
    state.participants[other].drawPile.push(copy('card_17'));
    assert.equal(locked.setupSnapshot.participants[other].drawCount, 4);
    assert(!JSON.stringify(locked.setupSnapshot).includes('card_160'));
    const publicPosition = forkPublic(rivalPublicState(state));
    assert.equal(publicPosition.participants[other].drawPile, undefined);
    for (const source of [locked, battle(publicPosition)]) {
      const { invader } = prepareCombat(source);
      assert.deepEqual([invader.combatAttack, invader.temporaryBonusHealth], [50, 20]);
    }
    const defending = fixture(actor, 'card_16', 'card_93');
    defending.state.participants[actor].drawPile = Array.from({ length: 3 }, () => copy('card_16'));
    const { defender } = prepareCombat(defending.battle());
    assert.deepEqual([defender.combatAttack, defender.temporaryBonusHealth], [50, 20]);
  });

  test(`${actor} Beast Golem and Winged Horse stop numerical scroll payloads while Ember Cat checks base Attack`, () => {
    for (const id of ['card_6', 'card_220']) {
      const { battle } = fixture(actor, 'card_16', id);
      const result = prepareCombat(battle(), { invader: { scrollAttack: 29 } });
      assert(blocksScrollPayload(result.defender));
      assert.equal(result.defender.initiative, id === 'card_220' ? 1 : 0);
      const scroll = resolveCombat(result).strikes.find(x => x.role === 'invader');
      assert.deepEqual([scroll.damageType, scroll.immunity, scroll.dealt], ['scroll', true, 0]);
      const physical = resolveCombat(prepareCombat(battle())).strikes.find(x => x.role === 'invader');
      assert.equal(physical.immunity, false);
    }
    const cat = fixture(actor, 'card_16', 'card_68');
    const before = cat.battle();
    for (const permanentAttack of [39, 40]) {
      const battle = { ...before, invader: { ...before.invader, permanentAttack } };
      const strike = resolveCombat(prepareCombat(battle, { invader: { attack: 50 } })).strikes[0];
      assert.equal(strike.immunity, permanentAttack === 40);
    }
    const scroll = resolveCombat(prepareCombat(before, { invader: { scrollAttack: 30 } })).strikes[0];
    assert.deepEqual([scroll.damageType, scroll.immunity, scroll.dealt], ['scroll', false, 30]);
  });

  test(`${actor} Gentle Chant halves physical and numerical scroll damage before rounding`, () => {
    const { state, battle } = fixture(actor, 'card_80', 'card_161');
    setStatus(state, 'gentle-chant', 'card_452', actor);
    const base = battle();
    const odd = { ...base, invader: { ...base.invader, permanentAttack: 23 } };
    const physical = resolveCombat(prepareCombat(odd)).strikes[0];
    assert.deepEqual([physical.criticalHit, physical.gentleChant, physical.outgoing], [true, true, 17]);
    assert.match(combatEffectText({ type: 'strike', ...physical }, odd), /0\.5 Gentle Chant, rounded down to 17/);
    const scroll = resolveCombat(prepareCombat(odd, { invader: { scrollAttack: 30, scrollCriticalAffinities: ['Earth'] } })).strikes[0];
    assert.deepEqual([scroll.damageType, scroll.scrollCriticalHit, scroll.gentleChant, scroll.outgoing], ['scroll', true, true, 22]);
    const reply = resolveCombat(prepareCombat(odd)).strikes.find(x => x.role === 'defender');
    assert(reply);
    assert.equal(reply.gentleChant, undefined);
    assert.equal(state.participants[actor].statuses[0].id, 'gentle-chant');
  });

  test(`${actor} Wild Form forecasts seven joint outcomes and samples once after both equipment commitments`, () => {
    const { state, other, landing, instance } = fixture(actor);
    setStatus(state, 'wild-form', 'card_406', 2);
    setStatus(state, 'guard-chant', 'card_469', other);
    const quote = checkInvasion(state, actor, instance.instanceId, cardsById);
    assert(quote.ok, quote.reason);
    assert.equal(quote.encounter.setupResolved, false);
    assert.equal(quote.encounter.setupRandomness[0].cardId, 'card_406');
    let calls = 0;
    let seed = 1946;
    const rng = () => {
      calls++;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    assert(commitInvasion(state, actor, landing, instance.instanceId, cardsById).ok);
    assert(commitEquipment(state, actor, state.equipmentDecision, null, cardsById, rng).ok);
    const projected = rivalPublicState(state).equipmentDecision.battle;
    const outcomes = combatSetupOutcomes(projected);
    assert.deepEqual(outcomes.map(({ setupRolls }) => Object.values(setupRolls)), [[10], [20], [30], [40], [50], [60], [70]]);
    assert(outcomes.every(result => result.probability === 1 / 7));
    assert.equal(calls, 0);
    const result = commitEquipment(state, other, state.equipmentDecision, null, cardsById, rng);
    assert(result.ok, result.reason);
    assert.equal(calls, 1);
    assert.deepEqual([result.encounter.invader.combatAttack, result.encounter.defender.combatAttack,
      result.encounter.defender.exposedBaseHealth, result.encounter.defender.temporaryBonusHealth], [40, 70, 40, 50]);
    assert(completeInvasion(state, result.encounter).ok);
    assert.equal(state.territories[2].status.id, 'wild-form');
    assert.equal(state.territories[2].creature.health, 40);
    assert(!completeInvasion(state, result.encounter).ok);
    assert.equal(calls, 1);
  });

  test(`${actor} Life Ward permits combat damage and clears with the defeated defender`, () => {
    const { state, other, landing, instance } = fixture(actor, 'card_16', 'card_18');
    setStatus(state, 'life-ward', 'card_421', 2, other);
    assert(commitInvasion(state, actor, landing, instance.instanceId, cardsById).ok);
    assert(commitEquipment(state, actor, state.equipmentDecision, null, cardsById).ok);
    const result = commitEquipment(state, other, state.equipmentDecision, null, cardsById);
    assert(result.ok, result.reason);
    assert(completeInvasion(state, result.encounter).ok);
    assert.deepEqual([state.territories[2].owner, state.territories[2].status, state.territories[2].level], [actor, undefined, 3]);
    assert.equal(state.destructionHistory.length, 1);
    assert.equal(state.destructionHistory[0].source.actor, actor);
    assert.equal(state.log.filter(x => x.text.includes('Life Ward was cleared')).length, 1);
  });
}
