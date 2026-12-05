import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { activatedAbility, DRAGON_EGG_EVOLUTION_POOL } from '../activated-abilities.js';
import { combatFormOutcomes, describeMovementCombat, prepareCombat, resolveBeforeCombat, resolveCombat } from '../combat.js';
import { WALL_SHAPE_RESULTS } from '../direct-board-effects.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { assertCompleteGeneralCreaturePool, GENERAL_CREATURE_POOL_IDS, GENERAL_TRANSFORMATION_SOURCE_IDS, generalCreatureOutcomes,
  sampleCreatureOutcome } from '../general-creature-pool.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { equipmentPlan, pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkActivatedAbility, checkInvasion, checkSpell, commitEquipment, commitInvasion,
  commitSpell, completeInvasion, executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const master = read('docs/catalog/cards.json').cards;
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const rivalOnly = validateRivalOnlyCards(read('assets/power-crystals-rival-only.json'));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const { cardsById: cards, rewardCardIds } = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const [chaos, skin, ring, shift] = GENERAL_TRANSFORMATION_SOURCE_IDS;
const noRng = () => assert.fail('Preview and rejection must not sample match RNG.');
const other = actor => actor === 'player' ? 'rival' : 'player';
const spaceId = 9;
const stats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const outcomesFor = id => generalCreatureOutcomes(cards, id);
const rollFor = (id, current) => {
  const outcomes = outcomesFor(current);
  assert(outcomes.includes(id));
  return (outcomes.indexOf(id) + 0.5) / outcomes.length;
};

function fixture(actor, phase) {
  const state = createInitialState();
  const opponent = other(actor);
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, opponent], phase, commandSpaces: [spaceId] });
  state.participants[actor].crystals = state.participants[opponent].crystals = 400;
  return { state, actor, opponent, wallet: state.participants[actor] };
}

function give(state, actor, cardId) {
  const card = createMatchCard(cardId);
  state.participants[actor].hand.push(card);
  return card;
}

function occupy(state, id, controller, cardId, overrides) {
  const creature = { instance: createMatchCard(cardId), ...stats(cards[cardId]), ...overrides };
  Object.assign(state.territories[id], { owner: controller, creature, level: 3 });
  return creature;
}

function status(state, id, target, source = state.activeParticipant) {
  assert(applyStatus(state, makeStatus(id, 'fixture', target, source, state)), id);
}

function battleFixture(actor, invaderId, defenderId, defenderStats) {
  const { state, wallet, opponent } = fixture(actor, PHASES.LANDING_DECISION);
  wallet.position = spaceId;
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { hasRolled: true, lastLanding: landing });
  const defender = occupy(state, spaceId, opponent, defenderId, defenderStats);
  const invader = { instance: give(state, actor, invaderId), ...stats(cards[invaderId]) };
  const movement = () => describeMovementCombat(state, 14, spaceId, actor, invader, cards);
  return { state, actor, opponent, landing, defender, invader, movement };
}

function selectEquipment({ state, actor, opponent }, itemForInvader, itemForDefender, rng) {
  assert(commitEquipment(state, actor, state.equipmentDecision, itemForInvader?.instanceId ?? null, cards, noRng).ok);
  assert(commitEquipment(state, opponent, state.equipmentDecision, itemForDefender?.instanceId ?? null, cards, rng).ok);
  return state.combatEncounter;
}

test('Exact master and runtime equality gives all 244 ordinary creatures and no generated or reserved result', () => {
  const masterIds = master.filter(card => card.kind === 'creature' && card.sourceAvailability === 'ordinary')
    .map(card => card.id).sort((first, second) => Number(first.slice(5)) - Number(second.slice(5)));
  assert.equal(masterIds.length, 244);
  assert.deepEqual(GENERAL_CREATURE_POOL_IDS, masterIds);
  assert.deepEqual(outcomesFor('card_240'), masterIds);
  assert.deepEqual(outcomesFor('card_23_1'), masterIds);
  assert.equal(new Set(masterIds).size, 244);
  for (const id of masterIds) {
    assert.equal(cards[id].kind, 'creature');
    assert(rewardCardIds.includes(id));
    assert(!outcomesFor(id).includes(id));
    assert.equal(outcomesFor(id).length, 243);
  }
  const { card_83: omitted, ...incomplete } = cards;
  assert.throws(() => assertCompleteGeneralCreaturePool(incomplete), /missing card_83/);
  assert.throws(() => assertCompleteGeneralCreaturePool({ ...cards, card_999: { ...omitted, id: 'card_999' } }), /unexpected.*card_999/);
  assert.throws(() => assertCompleteGeneralCreaturePool({ ...cards, card_83: { ...omitted, rarity: 'Special' } }), /missing card_83/);
  assert.deepEqual(DRAGON_EGG_EVOLUTION_POOL, ['card_2', 'card_103', 'card_117', 'card_163', 'card_211']);
  assert.deepEqual(Object.values(WALL_SHAPE_RESULTS), ['card_57', 'card_72', 'card_147', 'card_189', 'card_233']);
});

test('Uniform selection maps all 243 and 244 intervals to exact stable IDs with one call each', () => {
  for (const current of [chaos, skin, 'card_16', 'card_240', 'card_23_1']) {
    const outcomes = outcomesFor(current);
    for (let i = 0; i < outcomes.length; i += 1) {
      let called = 0;
      const expectId = roll => assert.equal(sampleCreatureOutcome(outcomes, () => { called++; return roll; }), outcomes[i]);
      expectId((i + 0.5) / outcomes.length);
      expectId((i + 0.0001) / outcomes.length);
      expectId((i + 0.9999) / outcomes.length);
      assert.equal(called, 3);
    }
    assert.equal(sampleCreatureOutcome(outcomes, () => 0), outcomes[0]);
    assert.equal(sampleCreatureOutcome(outcomes, () => 1 - Number.EPSILON), outcomes.at(-1));
  }
});

for (const actor of ['player', 'rival']) {
  test(`${actor} Skinwalker uses a 50 C activation, retains territory, waives result prerequisites and clears status`, () => {
    const { state, wallet, opponent } = fixture(actor, PHASES.LANDING);
    state.hasRolled = true;
    wallet.crystals = 50;
    const starting = occupy(state, spaceId, actor, skin, { attack: 7, health: 5, maxHealth: 81 });
    const tile = state.territories[spaceId];
    tile.element = 'Water';
    status(state, 'poison', spaceId, opponent);
    status(state, 'free-casting', actor);
    occupy(state, 13, opponent, 'card_38');
    occupy(state, 14, opponent, 'card_70');
    assert(cards.card_70.forbiddenTerrains.includes(tile.element));
    assert.deepEqual(activatedAbility(skin), { cost: 50, family: 'board', scope: 'caster', operation: 'transform', randomCreature: true });
    const command = { kind: 'activate', spaceId, target: 'self' };
    const before = structuredClone(state);
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert.ok(quote.ok, quote.reason);
    assert.equal(quote.cost, 50);
    assert.deepEqual(quote.target.transformationOutcomes, outcomesFor(skin));
    assert.deepEqual(state, before);
    let samples = 0;
    const result = executeTerritoryCommand(state, actor, command, cards, {
      expected: quote, rng: () => { samples++; return rollFor('card_70', skin); },
    });
    assert.ok(result.ok && result.effectResult.ok, result.reason ?? result.effectResult.reason);
    assert.equal(samples, 1);
    assert.deepEqual([wallet.crystals, tile.owner, tile.level, tile.element, tile.status, state.boardActionUsed, state.quickAction,
      state.destructionCount], [0, actor, 3, 'Water', undefined, true, null, 0]);
    assert.deepEqual(stats(tile.creature), stats(cards.card_70));
    assert.equal(tile.creature.instance.cardId, 'card_70');
    assert.equal(tile.creature.instance.instanceId, starting.instance.instanceId);
    assert.equal(result.effectResult.transformation.source.kind, 'activated-ability');
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { rng: noRng }).ok, false);
  });

  test(`${actor} Skinwalker rejects missing endpoints, insufficient payment and Paralysis without sampling`, () => {
    const { state, wallet } = fixture(actor, PHASES.LANDING);
    state.hasRolled = true;
    occupy(state, spaceId, actor, skin);
    const command = { kind: 'activate', spaceId, target: 'self' };
    wallet.crystals = 49;
    assert.match(checkActivatedAbility(state, actor, spaceId, cards).reason, /50 crystals/);
    wallet.crystals = 50;
    const { card_83: omitted, ...incomplete } = cards;
    assert.match(checkActivatedAbility(state, actor, spaceId, incomplete).reason, /missing card_83/);
    status(state, 'paralysis', spaceId);
    const before = structuredClone(state);
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { rng: noRng }).ok, false);
    assert.deepEqual(state, before);
  });

  test(`${actor} Shapeshift pays 80 C and one exact discard, then transforms an enemy Special with all 244 outcomes`, () => {
    const { state, opponent, wallet } = fixture(actor, PHASES.SPELL);
    const source = give(state, actor, shift);
    const discard = give(state, actor, 'card_18');
    const spare = give(state, actor, 'card_18');
    const original = occupy(state, spaceId, opponent, 'card_240', { attack: 13, health: 9, maxHealth: 55 }).instance;
    status(state, 'snare', spaceId);
    const tile = state.territories[spaceId];
    wallet.crystals = 80;
    const before = structuredClone(state);
    const checked = checkSpell(state, actor, source.instanceId, cards);
    assert(checked.ok && checked.awaitingDiscards);
    const quote = previewSpell(state, actor, source.instanceId, spaceId, cards, [discard.instanceId]);
    assert.ok(quote.ok, quote.reason);
    assert.equal(quote.cost, 80);
    assert.deepEqual(quote.target.transformationOutcomes, GENERAL_CREATURE_POOL_IDS);
    assert.deepEqual(state, before);
    const invalidProjection = commitSpell(state, actor, source.instanceId, spaceId, cards, quote, {
      project: true, projectResultCardId: 'card_240', rng: noRng,
    });
    assert.equal(invalidProjection.ok, false);
    assert.deepEqual(state, before);
    let samples = 0;
    const result = commitSpell(state, actor, source.instanceId, spaceId, cards, quote, {
      rng: () => { samples++; return 1 - Number.EPSILON; },
    });
    assert.ok(result.ok && result.effectResult.ok, result.reason ?? result.effectResult.reason);
    const [event] = result.effectResult.transformations;
    assert.deepEqual([event.source.kind, event.source.actor, event.source.instanceId, event.controller, event.fromCardId,
      event.toCardId, event.clearedStatusId], ['spell', actor, source.instanceId, opponent, 'card_240', 'card_248', 'snare']);
    assert.deepEqual([tile.owner, tile.level, tile.status, state.boardActionUsed, state.quickAction, state.destructionCount, samples],
      [opponent, 3, undefined, false, null, 0, 1]);
    assert.deepEqual(tile.creature.instance, { cardId: 'card_248', instanceId: original.instanceId });
    assert.deepEqual(stats(tile.creature), stats(cards.card_248));
    assert.deepEqual([wallet.crystals, wallet.hand, wallet.spent], [0, [spare], [source, discard]]);
    assert.equal(commitSpell(state, actor, source.instanceId, spaceId, cards, quote, { rng: noRng }).ok, false);
  });

  test(`${actor} Shapeshift quote enforces targeting, stale identity and Tithe without waiving the additional discard`, () => {
    const { state, opponent } = fixture(actor, PHASES.SPELL);
    const source = give(state, actor, shift);
    const discard = give(state, actor, 'card_18');
    occupy(state, spaceId, actor, 'card_19');
    occupy(state, 13, opponent, 'card_26');
    occupy(state, 14, opponent, 'card_6');
    status(state, 'land-ward', 13);
    const quote = previewSpell(state, actor, source.instanceId, spaceId, cards, [discard.instanceId]);
    assert.ok(quote.ok, quote.reason);
    assert.equal(quote.cost, 160);
    assert.equal(quote.target.transformationOutcomes.length, 243);
    assert(!quote.target.transformationOutcomes.includes('card_19'));
    assert.equal(previewSpell(state, actor, source.instanceId, 13, cards, [discard.instanceId]).ok, false);
    assert.equal(previewSpell(state, actor, source.instanceId, 14, cards, [discard.instanceId]).ok, false);
    assert.equal(previewSpell(state, actor, source.instanceId, spaceId, cards, [source.instanceId]).ok, false);
    occupy(state, spaceId, actor, 'card_19');
    const before = structuredClone(state);
    assert.equal(commitSpell(state, actor, source.instanceId, spaceId, cards, quote, { rng: noRng }).ok, false);
    assert.deepEqual(state, before);
  });

  test(`${actor} preview conceals Chaos Spawn outcome, then intrinsic, Beast Form and Shifter Ring apply once in order`, () => {
    const game = battleFixture(actor, chaos, 'card_52');
    const { state, landing, invader, opponent } = game;
    status(state, 'beast-form', actor);
    const item = give(state, actor, ring);
    const quote = checkInvasion(state, actor, invader.instance.instanceId, cards);
    assert.ok(quote.ok, quote.reason);
    assert.equal(quote.encounter.setupResolved, false);
    assert.equal(quote.encounter.unresolvedForms, true);
    assert.equal(quote.encounter.formEvents.some(event => event.layer === 'intrinsic'), false);
    assert(commitInvasion(state, actor, landing, invader.instance.instanceId, cards, [], quote).ok);
    assert.equal(state.equipmentDecision.role, 'invader');
    const first = rollFor('card_18', chaos), last = rollFor('card_1', chaos);
    const values = [first, last];
    const encounter = selectEquipment(game, item, null, () => {
      assert(values.length, 'Exactly two committed selections');
      return values.shift();
    });
    assert.deepEqual(values, []);
    assert.equal(encounter.setupResolved, true);
    assert.deepEqual(encounter.formEvents.map(({ role, layer, sourceCardId, permanentCardId, from, to }) =>
      [role, layer, sourceCardId, permanentCardId, from.cardId, to.cardId]), [
      ['invader', 'intrinsic', chaos, chaos, chaos, 'card_18'],
      ['invader', 'player status', 'fixture', chaos, 'card_18', 'card_56'],
      ['invader', 'equipment', ring, chaos, 'card_56', 'card_1'],
    ]);
    assert.equal(encounter.invader.identity.combatDefinition.id, 'card_1');
    assert.equal(encounter.invader.identity.permanentDefinition.id, chaos);
    assert.equal(encounter.invader.identity.enteringDefinition.id, chaos);
    assert.equal(commitEquipment(state, opponent, state.equipmentDecision, null, cards, noRng).ok, false);
    assert(completeInvasion(state, encounter, { cardsById: cards, rng: noRng }).ok);
    const recorded = state.combatResult.record.events;
    assert.equal(recorded.filter(event => event.type === 'temporary_transformation').length, 3);
    const reversion = recorded.find(event => event.type === 'temporary_reversion');
    assert.equal(reversion.to.cardId, chaos);
    assert.equal(state.combatResult.returnedCopy.cardId, chaos);
    assert.notEqual(state.combatResult.returnedCopy.instanceId, invader.instance.instanceId);
    assert.equal(state.participants[actor].hand.some(copy => copy.cardId === 'card_1'), false);
  });
}

test('Single-source Combat forecasts cover every exact outcome and provide independent scratch branches', () => {
  const { movement } = battleFixture('player', chaos, 'card_16');
  const battle = movement();
  const options = Array.from(combatFormOutcomes(battle, {}));
  assert.deepEqual(options.map(({ beforeCombat }) => beforeCombat.formEvents[0].to.cardId), outcomesFor(chaos));
  assert(options.every(({ probability }) => probability === 1 / 243));
  const seen = new Set();
  for (const { beforeCombat } of options) {
    const [event] = beforeCombat.formEvents;
    assert.equal(event.role, 'invader');
    const result = beforeCombat.combatForms.invader.identity.combatDefinition;
    assert.equal(result, cards[event.to.cardId]);
    assert.equal(beforeCombat.combatForms.invader.identity.permanentDefinition, cards[chaos]);
    seen.add(result.id);
  }
  assert.equal(seen.size, 243);
  assert.equal(battle.invader.cardId, chaos);
  assert.throws(() => resolveCombat(prepareCombat(battle)), /Select a combat form/);
});

test('Every actual Shapeshift result resolves to a verified ordinary definition', () => {
  for (const id of GENERAL_CREATURE_POOL_IDS) {
    const { state, actor, opponent } = fixture('player', PHASES.SPELL);
    const source = give(state, actor, shift);
    const discard = give(state, actor, 'card_18');
    const original = occupy(state, spaceId, opponent, 'card_240').instance;
    let samples = 0;
    const result = commitSpell(state, actor, source.instanceId, spaceId, cards, undefined, {
      discardInstanceIds: [discard.instanceId], rng: () => { samples++; return rollFor(id, original.cardId); },
    });
    assert.ok(result.ok && result.effectResult.ok, id);
    assert.equal(result.effectResult.transformations[0].toCardId, id);
    assert.equal(samples, 1);
    const { creature } = state.territories[spaceId];
    assert.deepEqual(creature.instance, { instanceId: original.instanceId, cardId: id });
    assert.deepEqual(stats(creature), stats(cards[id]));
  }
});

test('Mixed 243 and 244 outcome combat forecasts keep exact marginals within a bounded number of branches', () => {
  const game = battleFixture('player', 'card_16', 'card_240');
  const { state, actor, opponent, movement } = game;
  const invaderItem = give(state, actor, ring);
  const defenderItem = give(state, opponent, ring);
  const invader = checkEquipment(state.participants[actor], 'card_16', invaderItem.instanceId, cards, state).equipment;
  const defender = checkEquipment(state.participants[opponent], 'card_240', defenderItem.instanceId, cards, state).equipment;
  // Sea Monk can suppress a subsequent form; the first source's full marginal remains exact.
  const forecasts = Array.from(combatFormOutcomes(movement(), { invader, defender }));
  assert(forecasts.length <= 486);
  const weights = new Map();
  let total = 0;
  for (const { probability, beforeCombat } of forecasts) {
    const [event] = beforeCombat.formEvents;
    weights.set(event.to.cardId, (weights.get(event.to.cardId) ?? 0) + probability);
    total += probability;
  }
  assert.equal(weights.size, 243);
  for (const probability of weights.values()) assert(Math.abs(probability - 1 / 243) < 1e-12);
  assert(Math.abs(total - 1) < 1e-12);
});

test('A defending Shifter Ring preserves permanent damage accounting and records the underlying identity on death', () => {
  for (const [invaderId, itemId, formId, endsAlive] of [
    ['card_16', undefined, 'card_52', true], ['card_16', 'card_262', 'card_18', false],
  ]) {
    const game = battleFixture('rival', invaderId, 'card_16', { health: 6, maxHealth: 33 });
    const { state, actor, opponent, landing, invader, defender } = game;
    const ownItem = itemId && give(state, actor, itemId);
    const ringItem = give(state, opponent, ring);
    assert(commitInvasion(state, actor, landing, invader.instance.instanceId, cards, []).ok);
    const encounter = selectEquipment(game, ownItem, ringItem, () => rollFor(formId, 'card_16'));
    assert(completeInvasion(state, encounter, { cardsById: cards, rng: noRng }).ok);
    const reversion = state.combatResult.record.events.find(event => event.type === 'temporary_reversion');
    assert.deepEqual([reversion.role, reversion.from.cardId, reversion.to.cardId, reversion.alive], ['defender', formId, 'card_16', endsAlive]);
    if (endsAlive) {
      assert.equal(state.territories[spaceId].creature.instance, defender.instance);
      assert.equal(state.territories[spaceId].creature.health, 6);
      assert.equal(state.destructionCount, 0);
    } else {
      assert.equal(state.destructionCount, 1);
      assert.equal(state.destructionHistory[0].instance, defender.instance);
      assert.equal(state.destructionHistory[0].cardId, 'card_16');
    }
  }
});

test('Forced Scatter relocation restores a Shifter Ring wearer before it arrives at the destination', () => {
  const game = battleFixture('player', 'card_16', 'card_16', { health: 6, maxHealth: 33 });
  const { state, actor, opponent, landing, invader, defender } = game;
  const scatter = give(state, actor, 'card_257');
  const ringItem = give(state, opponent, ring);
  assert(commitInvasion(state, actor, landing, invader.instance.instanceId, cards, []).ok);
  const encounter = selectEquipment(game, scatter, ringItem, () => rollFor('card_52', 'card_16'));
  assert(completeInvasion(state, encounter, { cardsById: cards, rng: () => 0 }).ok);
  const record = state.combatResult.record;
  const relocation = record.events.find(event => event.type === 'combat_relocation');
  const reversion = record.events.find(event => event.type === 'temporary_reversion');
  assert.equal(relocation.role, 'defender');
  assert.equal(reversion.to.cardId, 'card_16');
  assert(record.events.indexOf(reversion) < record.events.indexOf(relocation));
  assert.equal(state.territories[relocation.destinationId].creature.instance, defender.instance);
  assert.equal(state.territories[relocation.destinationId].creature.health, 6);
  assert.equal(state.destructionCount, 0);
});

test('A Shifter Ring wearer can invoke a temporary defeat replacement after its permanent identity is confirmed dead', () => {
  const game = battleFixture('player', 'card_16', 'card_16', { health: 8, maxHealth: 33 });
  const { state, actor, opponent, landing, invader, defender } = game;
  const sword = give(state, actor, 'card_262');
  const ringItem = give(state, opponent, ring);
  assert(commitInvasion(state, actor, landing, invader.instance.instanceId, cards, []).ok);
  const encounter = selectEquipment(game, sword, ringItem, () => rollFor('card_22', 'card_16'));
  assert(completeInvasion(state, encounter, { cardsById: cards, rng: noRng }).ok);
  const replacement = state.combatResult.record.events.find(event => event.type === 'death_replacement');
  assert.equal(replacement.source.cardId, 'card_22');
  assert.equal(state.destructionCount, 1);
  assert.equal(state.destructionHistory[0].instance, defender.instance);
  assert.equal(state.territories[spaceId].creature.instance.cardId, 'card_56');
  assert.notEqual(state.territories[spaceId].creature.instance.instanceId, defender.instance.instanceId);
});

test('Shifter Ring excludes the permanent card even when an earlier temporary layer chose the same result', () => {
  const { state, actor, movement } = battleFixture('player', chaos, 'card_16');
  const item = give(state, actor, ring);
  const invader = checkEquipment(state.participants[actor], chaos, item.instanceId, cards, state).equipment;
  const called = [];
  const beforeCombat = resolveBeforeCombat(movement(), { invader }, ({ layer, outcomes }) => {
    called.push(layer);
    assert(!outcomes.includes(chaos));
    assert(outcomes.includes('card_52'));
    return 'card_52';
  });
  assert.deepEqual(called, ['intrinsic', 'equipment']);
  assert.deepEqual(beforeCombat.formEvents.map(({ from, to }) => [from.cardId, to.cardId]), [[chaos, 'card_52'], ['card_52', 'card_52']]);
});

test('Shifter Ring uses the surviving slot, may acquire Chaos Spawn without recursion, and uses public forecasts', () => {
  const { state, actor, opponent, movement } = battleFixture('player', 'card_16', 'card_16');
  const invaderItem = give(state, actor, ring);
  const equip = (controller, item) => checkEquipment(state.participants[controller], 'card_16', item.instanceId, cards, state).equipment;
  const invader = equip(actor, invaderItem);
  const steal = equip(opponent, give(state, opponent, 'card_318'));
  const destroy = equip(opponent, give(state, opponent, 'card_282'));
  const battle = movement();
  let calls = 0;
  const transferred = resolveBeforeCombat(battle, { invader, defender: steal }, ({ outcomes, role }) => {
    calls++;
    assert.equal(role, 'defender');
    assert(outcomes.includes(chaos));
    return chaos;
  });
  assert.equal(calls, 1);
  assert.equal(transferred.equipment.defender.instance, invaderItem);
  assert.deepEqual(transferred.formEvents.map(event => [event.role, event.sourceInstanceId, event.to.cardId]),
    [['defender', invaderItem.instanceId, chaos]]);
  assert.equal(resolveBeforeCombat(battle, { invader, defender: destroy }, noRng).formEvents.length, 0);
  const before = structuredClone(state);
  const publicBefore = rivalPublicState(state);
  const first = equipmentPlan(publicBefore, battle, 'defender', cards);
  assert(Number.isFinite(first.score));
  assert.deepEqual(rivalPublicState(state), publicBefore);
  assert.deepEqual(state, before);
});

test('Sea Monk and Paralysis suppress only newly eligible form rolls and preserve completed transformation', () => {
  const { state, actor, opponent, movement } = battleFixture('player', chaos, chaos);
  status(state, 'beast-form', actor);
  const ringItem = give(state, actor, ring);
  const invader = checkEquipment(state.participants[actor], chaos, ringItem.instanceId, cards, state).equipment;
  let calls = 0;
  const reachedSeaMonk = resolveBeforeCombat(movement(), { invader }, ({ outcomes }) => {
    assert(outcomes.includes('card_139'));
    calls++;
    return 'card_139';
  });
  assert.equal(calls, 1);
  assert.equal(reachedSeaMonk.formEvents.length, 1);
  assert.equal(reachedSeaMonk.lateFormSuppression, true);
  assert.equal(reachedSeaMonk.combatForms.invader.cardId, 'card_139');
  status(state, 'paralysis', spaceId, opponent);
  const paralyzed = resolveBeforeCombat(movement(), {}, ({ role, outcomes }) => {
    assert.equal(role, 'invader');
    return outcomes[0];
  });
  assert.deepEqual(paralyzed.formEvents.map(event => [event.role, event.layer]), [['invader', 'intrinsic'], ['invader', 'player status']]);
  status(state, 'bare-knuckles', spaceId);
  assert.equal(resolveBeforeCombat(movement(), { invader }, noRng).formEvents.length, 0);
});

test('Rival enumerates permanent outcomes on public scratch state without changing live hand, RNG or board', () => {
  const { state, actor, opponent } = fixture('rival', PHASES.SPELL);
  give(state, actor, shift);
  give(state, actor, 'card_301');
  occupy(state, spaceId, opponent, 'card_16', { attack: 90, health: 90, maxHealth: 90 });
  state.territories[spaceId].level = 5;
  status(state, 'heavy-toll', spaceId, opponent);
  occupy(state, 13, actor, 'card_52');
  status(state, 'free-casting', actor);
  const live = structuredClone(state);
  const publicState = rivalPublicState(state);
  const scratch = structuredClone(publicState);
  const pick = pickRival(publicState, 'spell', cards);
  assert.equal(pick?.quote?.instance.cardId, shift);
  assert.equal(pick.targetId, spaceId);
  assert.deepEqual(publicState, scratch);
  assert.deepEqual(state, live);
});
