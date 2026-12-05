import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { PHASES, commitEquipment, commitInvasion, completeInvasion } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const cardsById = Object.fromEntries(['Power_Crystals_Fixed_Decks.json', ...Array.from('abcdefghijklmn', wave =>
  `assets/power-crystals-expansion-${wave}.json`), 'assets/power-crystals-generated.json']
  .flatMap(file => read(file).cards).map(card => [card.id, card]));
const destination = 2;
const opponentOf = actor => actor === 'player' ? 'rival' : 'player';
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const noRoll = () => assert.fail('A fixed combat fixture used RNG');
const mercenary = 'card_16';

function deploy(state, actor, spaceId, cardId, { level = 1, element = 'Air', ...stats } = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  return Object.assign(state.territories[spaceId], { owner: actor, level, element,
    creature: { instance: copy(cardId), attack, health, maxHealth, ...stats } });
}

function landingFixture(actor, defenderId, options) {
  const state = createInitialState();
  const enemy = opponentOf(actor);
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId: destination });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, lastLanding: landing, hasRolled: true });
  state.participants[actor].position = destination;
  for (const participant of Object.values(state.participants)) participant.crystals = 1000;
  const territory = deploy(state, enemy, destination, defenderId, options);
  return { state, actor, enemy, landing, territory };
}

function setup(fixture, invaderId, itemIds = {}) {
  const battle = describeLandingCombat(fixture.state, fixture.landing, copy(invaderId), cardsById[invaderId], cardsById);
  const loadout = Object.fromEntries(Object.entries(itemIds).map(([role, itemId]) => {
    const item = copy(itemId);
    const checked = checkEquipment({ crystals: 1000, hand: [item] }, battle[role].cardId, item.instanceId, cardsById);
    assert(checked.ok, checked.reason);
    return [role, checked.equipment];
  }));
  return prepareCombat(battle, loadout);
}

function fight(fixture, invaderId, itemIds) {
  return resolveCombat(setup(fixture, invaderId, itemIds), { rng: noRoll });
}

function fightOnBoard({ state, actor, enemy, landing }, invaderId, items = {}) {
  const invader = copy(invaderId);
  state.participants[actor].hand.push(invader);
  const committed = commitInvasion(state, actor, landing, invader.instanceId, cardsById);
  assert(committed.ok, committed.reason);
  for (const [controller, role] of [[actor, 'invader'], [enemy, 'defender']]) {
    const item = items[role] && copy(items[role]);
    if (item) state.participants[controller].hand.push(item);
    const chosen = commitEquipment(state, controller, state.equipmentDecision, item?.instanceId ?? null, cardsById, noRoll);
    assert(chosen.ok, chosen.reason);
  }
  const completed = completeInvasion(state, state.combatEncounter, { rng: noRoll, cardsById });
  assert(completed.ok, completed.reason);
  return state.combatResult;
}

const invaderStrike = result => result.strikes.find(event => event.role === 'invader');
const levelEvents = result => result.record.events.filter(event => event.effect === 'territory-level');

for (const actor of ['player', 'rival']) {
  test(`${actor} scroll strikes are blocked by Earth Golem, Dragonling, Twin Golem and Titan Golem`, () => {
    for (const target of ['card_23', 'card_76', 'card_23_1', 'card_6_1']) {
      for (const scroll of ['card_274', 'card_307']) {
        const match = landingFixture(actor, target);
        const strike = invaderStrike(fight(match, 'card_216', { invader: scroll }));
        assert.deepEqual([strike.damageType, strike.response.kind, strike.response.source.cardId, strike.dealt],
          ['scroll', 'immunity', target, 0]);
        assert.equal(strike.response.source.controller, match.enemy);
        if (scroll === 'card_307') assert.equal(strike.scrollPayload.applied, false);
      }
      const match = landingFixture(actor, target);
      applyStatus(match.state, makeStatus('paralysis', 'card_218', destination, actor, match.state));
      const strike = invaderStrike(fight(match, 'card_216', { invader: 'card_307' }));
      assert.equal(strike.response, undefined);
      assert.equal(strike.scrollPayload.applied, true);
    }
  });

  test(`${actor} a reflected Sleep Scroll applies to a temporary Golem form with scroll immunity`, () => {
    for (const target of ['card_23_1', 'card_6_1']) {
      const match = landingFixture(actor, target);
      applyStatus(match.state, makeStatus('beast-form', 'card_413', match.enemy, match.enemy, match.state));
      // Copycat acquires the entering Golem form after both original equipment choices are legal.
      const encounter = setup(match, 'card_13', { invader: 'card_307', defender: 'card_32' });
      assert.deepEqual([encounter.invader.cardId, encounter.defender.cardId], [target, 'card_56']);
      const result = resolveCombat(encounter, { rng: noRoll });
      const strike = invaderStrike(result);
      assert.deepEqual([strike.response.kind, strike.response.source.cardId], ['reflection', 'card_32']);
      assert.deepEqual([strike.scrollPayload.target, strike.scrollPayload.reflected, strike.scrollPayload.applied],
        ['invader', true, true]);
      assert.equal(result.invader.combatStatus.id, 'sleep');
    }
  });

  test(`${actor} Sword Queen strikes first and uses Creature assist while remaining vulnerable to combat damage`, () => {
    const match = landingFixture(actor, 'card_229_1');
    const items = { invader: 'card_261', defender: 'card_18' };
    const encounter = setup(match, mercenary, items);
    assert.deepEqual([encounter.defender.equipment.assist, encounter.defender.equipmentAttack, encounter.defender.equipmentHealth],
      [true, 20, 10]);
    const result = resolveCombat(encounter, { rng: noRoll });
    assert.deepEqual(result.attackOrder, ['defender', 'invader']);
    assert.equal(invaderStrike(result).dealt, 40);
    applyStatus(match.state, makeStatus('bare-knuckles', 'card_371', destination, actor, match.state));
    const suppressed = resolveCombat(setup(match, mercenary, items), { rng: noRoll });
    assert.equal(suppressed.effectFree?.statusId, 'bare-knuckles');
    assert.deepEqual(suppressed.attackOrder, ['invader', 'defender']);
    assert.equal(suppressed.defender.equipmentAttack, 0);
  });

  test(`${actor} Sea Horn and Mist Drake take one free physical immunity response for a matching dual affinity`, () => {
    for (const [target, matching, other, scrollAttacker] of [
      ['card_107', 'card_243', 'card_96', 'card_161'], ['card_133', 'card_248', 'card_161', 'card_248'],
    ]) {
      const match = landingFixture(actor, target);
      deploy(match.state, actor, 1, mercenary, { element: 'Air' });
      const blocked = invaderStrike(fight(match, matching));
      assert.deepEqual([blocked.response.kind, blocked.response.source.cardId, blocked.dealt], ['immunity', target, 0]);
      assert(blocked.outgoing > 0);
      const unrelated = invaderStrike(fight(match, other));
      assert.equal(unrelated.response, undefined);
      assert(unrelated.dealt > 0);
      const neutral = invaderStrike(fight(match, matching, { invader: 'card_296' }));
      assert.equal(neutral.response, undefined);
      assert(neutral.dealt > 0);
      const scroll = invaderStrike(fight(match, scrollAttacker, { invader: 'card_274' }));
      assert.deepEqual([scroll.damageType, scroll.response, scroll.dealt > 0], ['scroll', undefined, true]);
    }
  });

  test(`${actor} Wind Sprite uses the opponent's current-form maximum at the 39/40 boundary`, () => {
    const match = landingFixture(actor, mercenary, { attack: 25, health: 10, maxHealth: 39 });
    const withArmor = fight(match, 'card_230', { defender: 'card_261' }).strikes.find(strike => strike.role === 'defender');
    assert.deepEqual([withArmor.response, withArmor.dealt], [undefined, 20]);
    const transformed = fight(match, 'card_230', { defender: 'card_293' }).strikes.find(strike => strike.role === 'defender');
    assert.deepEqual([transformed.response.kind, transformed.response.source.cardId, transformed.dealt], ['immunity', 'card_230', 0]);
    match.territory.creature.maxHealth = 40;
    match.territory.creature.health = 40;
    const boundary = fight(match, 'card_230').strikes.find(strike => strike.role === 'defender');
    assert.deepEqual([boundary.response.kind, boundary.dealt], ['immunity', 0]);
    const scroll = fight(match, 'card_230', { defender: 'card_274' }).strikes.find(strike => strike.role === 'defender');
    assert.equal(scroll.response, undefined);
    assert.equal(scroll.damageType, 'scroll');
  });

  test(`${actor} Thorn Lizard returns the floor of odd physical damage through the shared response`, () => {
    const match = landingFixture(actor, 'card_181');
    // A defending Thorn Lizard's printed prohibition rules out Armor and Scroll equipment.
    const data = structuredClone(cardsById.card_16);
    data.attack = 17;
    const battle = describeLandingCombat(match.state, match.landing, copy(mercenary), data, cardsById);
    const first = invaderStrike(resolveCombat(prepareCombat(battle), { rng: noRoll }));
    assert.deepEqual([first.response.kind, first.response.source.cardId, first.outgoing, first.reflected.dealt, first.dealt],
      ['half-reflection', 'card_181', 17, 8, 9]);
    const full = invaderStrike(fight(match, mercenary, { defender: 'card_265' }));
    assert.deepEqual([full.response.kind, full.reflected.dealt, full.dealt], ['reflection', 40, 0]);
    const scroll = invaderStrike(fight(match, mercenary, { invader: 'card_274' }));
    assert.deepEqual([scroll.response, scroll.damageType, scroll.dealt], [undefined, 'scroll', 30]);
  });

  test(`${actor} Root Soldiers count live Earth residents across the board once per creature`, () => {
    const match = landingFixture(actor, 'card_152');
    deploy(match.state, actor, 9, 'card_245');
    deploy(match.state, match.enemy, 10, 'card_161');
    deploy(match.state, actor, 11, 'card_179', { health: 0 });
    deploy(match.state, match.enemy, 13, 'card_246', { element: 'Earth' });
    const prepared = setup(match, 'card_152');
    assert.deepEqual([prepared.invader.intrinsicAttack, prepared.defender.intrinsicAttack], [15, 15]);
    assert.deepEqual(prepared.setupSnapshot.deployed.map(({ cardId }) => cardId),
      ['card_152', 'card_245', 'card_161', 'card_246']);
    const assisted = setup(match, 'card_51', { invader: 'card_153' });
    assert.equal(assisted.invader.equipment.assist, true);
    assert.equal(assisted.defender.intrinsicAttack, 15);
    applyStatus(match.state, makeStatus('paralysis', 'card_418', destination, actor, match.state));
    assert.equal(setup(match, 'card_152').defender.intrinsicAttack, 0);
  });

  test(`${actor} Flame Dragon buffs other deployed creatures from either side at current base Attack 60`, () => {
    const match = landingFixture(actor, mercenary, { attack: 60 });
    const dragon = deploy(match.state, actor, 9, 'card_76_1');
    applyStatus(match.state, makeStatus('paralysis', 'card_418', 9, match.enemy, match.state));
    const contributions = prepared => prepared.defender.attackContributions.filter(entry => entry.source === 'Flame Dragon');
    const high = setup(match, 'card_76_1', { defender: 'card_265' });
    assert.equal(high.defender.combatAttack, 10);
    assert.deepEqual(contributions(high).map(({ value }) => value), [10]);
    assert.equal(high.invader.attackContributions.some(({ source }) => source === 'Flame Dragon'), false);
    const secondDragon = deploy(match.state, match.enemy, 10, 'card_76_1');
    assert.equal(contributions(setup(match, mercenary)).length, 1);
    const belt = setup(match, mercenary, { defender: 'card_293' });
    assert.equal(belt.defender.currentBaseAttack, 40);
    assert.equal(contributions(belt).length, 0);
    match.territory.creature.attack = 59;
    const low = setup(match, mercenary, { defender: 'card_288' });
    assert.equal(low.defender.combatAttack, 89);
    assert.equal(contributions(low).length, 0);
    match.territory.creature.attack = 60;
    assert.equal(contributions(setup(match, 'card_139')).length, 0);
    dragon.creature = null;
    secondDragon.creature = null;
    deploy(match.state, match.enemy, destination, 'card_76_1');
    assert.equal(contributions(setup(match, mercenary)).length, 0);
  });

  test(`${actor} Quake Beast defeat lowers the reserved level before toll or capture`, () => {
    const retreat = landingFixture(actor, mercenary, { level: 4, attack: 60, health: 80, maxHealth: 80 });
    deploy(retreat.state, actor, 9, mercenary, { element: 'Earth' });
    const result = fightOnBoard(retreat, 'card_180');
    assert.deepEqual([result.outcome, retreat.territory.owner, retreat.territory.level, result.toll],
      ['defended', retreat.enemy, 3, landingToll(retreat.state, actor, destination)]);
    assert.deepEqual(levelEvents(result).map(({ type, role, from, to }) => [type, role, from, to]),
      [['defeat_effect', 'invader', 4, 3]]);

    const capture = landingFixture(actor, 'card_180', { level: 5, health: 10, attack: 0 });
    const won = fightOnBoard(capture, mercenary, { invader: 'card_306' });
    assert.deepEqual([won.outcome, capture.territory.owner, capture.territory.level, won.toll], ['captured', actor, 5, null]);
    assert.deepEqual(levelEvents(won).map(({ sourceCardId, from, to }) => [sourceCardId, from, to]),
      [['card_180', 5, 4], ['card_306', 4, 5]]);
    const events = won.record.events;
    assert(events.findIndex(event => event.type === 'death_checkpoint') < events.indexOf(levelEvents(won)[0]));

    const floor = landingFixture(actor, 'card_180', { level: 1, health: 10 });
    const bounded = fightOnBoard(floor, mercenary);
    assert.equal(floor.territory.level, 1);
    assert.deepEqual(levelEvents(bounded), []);
  });

  test(`${actor} Quake Beast respects level protection and combat effect suppression`, () => {
    const protections = [
      ['Bedrock Stone', match => deploy(match.state, match.enemy, 10, 'card_27')],
      ['Land Lock', match => applyStatus(match.state, makeStatus('land-lock', 'card_351', 'land-lock', match.enemy, match.state))],
      ['Land Freeze', match => applyStatus(match.state, makeStatus('land-freeze', 'card_358', match.enemy, match.enemy, match.state))],
      ['Sanctum', match => applyStatus(match.state, makeStatus('sanctum', 'card_386', destination, match.enemy, match.state))],
      ['Tangleweed', match => deploy(match.state, match.enemy, destination, 'card_234', { level: 4, attack: 70, health: 80, maxHealth: 80 })],
    ];
    for (const [name, protect] of protections) {
      const match = landingFixture(actor, mercenary, { level: 4, attack: 70, health: 80, maxHealth: 80 });
      deploy(match.state, actor, 9, mercenary, { element: 'Earth' });
      protect(match);
      const result = fightOnBoard(match, 'card_180');
      assert.equal(match.territory.level, 4);
      assert(levelEvents(result)[0]?.reason.startsWith(name), name);
    }
    const effectFree = landingFixture(actor, 'card_139', { level: 4, attack: 70, health: 80, maxHealth: 80 });
    deploy(effectFree.state, actor, 9, mercenary, { element: 'Earth' });
    const result = fightOnBoard(effectFree, 'card_180');
    assert.equal(effectFree.territory.level, 4);
    assert.deepEqual(levelEvents(result), []);
  });

  test(`${actor} surviving Bone Guardian regenerates to its permanent maximum`, () => {
    const match = landingFixture(actor, 'card_151', { attack: 0, health: 45, maxHealth: 50 });
    const result = fight(match, 'card_18');
    assert.equal(survivingHealth(result.defender), 50);
    assert.deepEqual(result.regeneration.map(({ role, from, to }) => [role, from, to]), [['defender', 25, 50]]);
  });
}
