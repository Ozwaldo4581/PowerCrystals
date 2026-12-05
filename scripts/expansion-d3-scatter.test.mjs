import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { combatRelocationTerritories, describeLandingCombat, prepareCombat, resolveCombat } from '../combat.js';
import { MAP, SPACE_TYPES } from '../config.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { publicBattle } from '../rival-public.js';
import { acknowledgeCombat, commitEquipment, commitInvasion, completeInvasion, executeTerritoryCommand, PHASES } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
    .flatMap(name => validateExpansionCards(read('assets/' + name))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
});
const scatter = 'card_257';
const mercenary = 'card_16';
const spaceId = 9;
const opposite = controller => controller === 'player' ? 'rival' : 'player';
const noSample = () => assert.fail('Unexpected gameplay RNG sample');
const status = (state, id, target, actor) => assert(applyStatus(state, makeStatus(id, 'fixture:' + id, target, actor, state)));
const events = (result, type) => result.record.events.filter(event => event.type === type);
const payload = (result, role = 'invader') => result.fight.strikes.find(strike => strike.role === role)?.scrollPayload;

function rolls(...values) {
  let sampled = 0;
  return { rng: () => {
    assert(sampled < values.length, 'Unexpected gameplay RNG sample');
    return values[sampled++];
  }, finish: () => assert.equal(sampled, values.length, 'A scheduled RNG sample was skipped') };
}

function place(state, id, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: createMatchCard(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[id], { owner, creature });
  return creature;
}

function fixture(actor, { invaderId = mercenary, defenderId = mercenary, invaderItem = scatter, defenderItem,
  defenderStats = { attack: 0, health: 40, maxHealth: 50 }, vacancy = [1, 2], defenderTerrain = 'Water' } = {}) {
  const state = createInitialState();
  const invader = state.participants[actor], defender = state.participants[opposite(actor)];
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, defender.id], turnIndex: 0,
    phase: PHASES.LANDING_DECISION, lastLanding: landing, hasRolled: true });
  invader.position = spaceId;
  defender.position = 12;
  invader.crystals = defender.crystals = 2000;
  for (const { id, type } of MAP.spaces) {
    if (id !== spaceId && !vacancy.includes(id) && !SPACE_TYPES[type].special) place(state, id, defender.id, mercenary);
  }
  const tile = state.territories[spaceId];
  Object.assign(tile, { element: defenderTerrain, level: 3 });
  const originalDefender = place(state, spaceId, defender.id, defenderId, defenderStats);
  const entrant = createMatchCard(invaderId);
  const extra = createMatchCard('card_479');
  const invaderEquipment = invaderItem && createMatchCard(invaderItem);
  const defenderEquipment = defenderItem && createMatchCard(defenderItem);
  if (cards[invaderId].summonRequirements?.ownedTerrains.includes('Air')) place(state, 19, actor, mercenary);
  invader.hand = [entrant, extra, ...(invaderEquipment ? [invaderEquipment] : [])];
  defender.hand = defenderEquipment ? [defenderEquipment] : [];
  return { state, tile, invader, defender, entrant, extra, originalDefender, invaderEquipment, defenderEquipment };
}

function begin(game) {
  const { state, invader, defender, entrant, extra, invaderEquipment, defenderEquipment } = game;
  const discard = cards[entrant.cardId].summonRequirements?.discardCount ? [extra.instanceId] : undefined;
  const invasion = commitInvasion(state, invader.id, state.lastLanding, entrant.instanceId, cards, discard);
  assert(invasion.ok, invasion.reason);
  for (const [participant, equipment] of [[invader, invaderEquipment], [defender, defenderEquipment]]) {
    const reveal = commitEquipment(state, participant.id, state.equipmentDecision, equipment?.instanceId ?? null, cards, noSample);
    assert(reveal.ok, reveal.reason);
  }
  return state.combatEncounter;
}

function finish(game, ...samples) {
  const { state } = game;
  const encounter = begin(game);
  const samplesUsed = rolls(...samples);
  const outcome = completeInvasion(state, encounter, { cardsById: cards, rng: samplesUsed.rng });
  assert(outcome.ok, outcome.reason);
  assert.equal(state.battleHistory.length, 1);
  assert.equal(completeInvasion(state, encounter, { cardsById: cards, rng: noSample }).ok, false);
  samplesUsed.finish();
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  test(actor + ' Scatter deals zero damage and moves the same creature at the passing chance boundary', () => {
    const game = fixture(actor, { invaderId: 'card_231', defenderId: 'card_189', vacancy: [1, 2, 4], defenderTerrain: 'Earth',
      defenderItem: 'card_295' });
    const { state, tile, invader, defender, entrant, originalDefender, invaderEquipment } = game;
    status(state, 'bounty', invader.id, invader.id);
    status(state, 'sleep', spaceId, defender.id);
    const result = finish(game, 0.499999999, 0.999999);
    const [strike] = result.fight.strikes;
    assert.deepEqual([strike.outgoing, strike.dealt, strike.scrollCriticalHit, strike.physicalDamage], [0, 0, false, null]);
    assert.deepEqual(payload(result), { type: 'relocation', target: 'defender', reflected: false, chance: 50, sourceCardId: scatter,
      applied: true, outcome: 'relocated', succeeded: true, eligibleDestinations: [1, 2], destinationId: 2 });
    const destination = state.territories[2];
    assert.deepEqual(destination.creature, originalDefender);
    assert.equal(destination.creature.instance, originalDefender.instance);
    assert.equal(destination.owner, defender.id);
    assert.equal(destination.status, undefined);
    assert.equal(tile.status, undefined);
    assert.equal(tile.creature.instance, entrant);
    assert.equal(tile.owner, invader.id);
    assert.equal(tile.level, 3);
    assert.equal(result.toll, null);
    assert.deepEqual([invader.position, defender.position], [spaceId, 12]);
    assert.equal(invader.crystals, 2000 - cards[entrant.cardId].costCrystals - cards[scatter].costCrystals);
    assert.equal(invader.spent.filter(item => item === invaderEquipment).length, 1);
    assert.equal(state.destructionCount, 0);
    assert.equal(result.fight.strikes.length, 1);
    for (const type of ['hit_effect', 'death_replacement', 'victory_effect', 'timed_bounty']) assert.equal(events(result, type).length, 0);
    const [relocation] = events(result, 'combat_relocation');
    assert.deepEqual([relocation.sourceInstanceId, relocation.creature.instance, relocation.destinationId, relocation.clearedStatusId],
      [invaderEquipment.instanceId, originalDefender.instance, 2, 'sleep']);
    assert.equal(events(result, 'settlement')[0].health.defender.relocatedTo, 2);
    assert(acknowledgeCombat(state, result));
    assert.equal(acknowledgeCombat(state, result), false);
  });

  test(actor + ' Scatter fails at exactly 50% without destination RNG', () => {
    const game = fixture(actor);
    const result = finish(game, 0.5);
    assert.deepEqual([payload(result).outcome, payload(result).succeeded, payload(result).destinationId], ['missed', false, undefined]);
    assert.equal(result.outcome, 'retreat');
    assert(result.toll > 0);
    assert.equal(game.tile.creature.instance, game.originalDefender.instance);
    assert.equal(events(result, 'combat_relocation').length, 0);
  });

  test(actor + ' Scatter attempts on distinct original strikes stop once either combatant relocates', () => {
    const game = fixture(actor, { invaderId: 'card_232' });
    const result = finish(game, 0.5, 0.25, 0.5);
    assert.deepEqual(result.fight.strikes.map(strike => [strike.role, strike.attempt, strike.scrollPayload.outcome]),
      [['invader', 1, 'missed'], ['invader', 2, 'relocated']]);
    assert.equal(game.state.territories[2].creature.instance, game.originalDefender.instance);
    assert.equal(game.invader.spent.filter(item => item === game.invaderEquipment).length, 1);
  });

  test(actor + ' a Scatter connection cannot activate innate Instant Death', () => {
    const game = fixture(actor, { invaderId: 'card_46', defenderStats: { attack: 0, health: 20, maxHealth: 20 } });
    const result = finish(game, 0, 0);
    assert.equal(events(result, 'hit_effect').length, 0);
    assert.equal(game.state.destructionCount, 0);
  });

  test(actor + ' Scroll immunity blocks Scatter before it samples RNG', () => {
    const result = finish(fixture(actor, { defenderItem: 'card_309' }));
    assert.deepEqual([payload(result).outcome, payload(result).succeeded, payload(result).applied], ['blocked', undefined, false]);
    assert.equal(result.outcome, 'retreat');
  });

  test(actor + ' Scatter samples only its chance when there are no legal vacancies', () => {
    const result = finish(fixture(actor, { vacancy: [] }), 0.25);
    assert.deepEqual([payload(result).outcome, payload(result).succeeded, payload(result).eligibleDestinations], ['no-vacancy', true, []]);
    assert.equal(result.outcome, 'retreat');
  });

  test(actor + ' reflected Scatter is terminal when the attacker also reflects scrolls', () => {
    const game = fixture(actor, { invaderId: 'card_13', defenderId: 'card_32', vacancy: [1] });
    const result = finish(game, 0, 0);
    const { state, invader, defender, invaderEquipment, entrant, originalDefender } = game;
    assert.deepEqual([payload(result).target, payload(result).reflected, payload(result).outcome], ['invader', true, 'relocated']);
    assert.equal(result.fight.strikes.length, 1);
    const [reversion] = events(result, 'temporary_reversion');
    const [relocation] = events(result, 'combat_relocation');
    assert(result.record.events.indexOf(reversion) < result.record.events.indexOf(relocation));
    assert.deepEqual([reversion.from.cardId, reversion.to.cardId, reversion.relocatedTo], ['card_32', 'card_13', 1]);
    assert.equal(relocation.creature.instance, entrant);
    assert.equal(relocation.sourceInstanceId, invaderEquipment.instanceId);
    assert.equal(state.territories[1].owner, invader.id);
    assert.equal(state.territories[1].creature.instance, entrant);
    assert.equal(game.tile.creature.instance, originalDefender.instance);
    assert.equal(game.tile.owner, defender.id);
    assert.equal(result.outcome, 'defended');
    assert(result.toll > 0);
    assert.equal(state.destructionCount, 0);
  });

  test(actor + ' Scatter reverts Shape Belt and preserves the displaced creature’s injured permanent Health', () => {
    const game = fixture(actor, { invaderId: 'card_231', defenderItem: 'card_293',
      defenderStats: { attack: 17, health: 15, maxHealth: 52 }, vacancy: [2] });
    const result = finish(game, 0, 0);
    const [reversion] = events(result, 'temporary_reversion');
    assert.equal(reversion.from.cardId, 'card_293_1');
    assert.deepEqual([reversion.to.cardId, reversion.persistentHealth], [mercenary, 15]);
    assert.deepEqual(game.state.territories[2].creature, game.originalDefender);
    assert(game.defender.spent.includes(game.defenderEquipment));
  });

  test(actor + ' reflected Scatter preserves suppressed Health once after prior damage to a Copycat', () => {
    const game = fixture(actor, { invaderId: 'card_13', defenderId: 'card_12', defenderItem: 'card_32',
      defenderStats: { attack: 0, health: 30, maxHealth: 30 }, vacancy: [1, 8] });
    place(game.state, 17, game.defender.id, 'card_49');
    const result = finish(game, 0, 0);
    assert.deepEqual(result.fight.attackOrder, ['defender', 'invader']);
    assert.equal(result.fight.strikes[0].dealt, 10);
    const [reversion] = events(result, 'temporary_reversion');
    assert.equal(reversion.persistentHealth, 20);
    assert.equal(game.state.territories[1].creature.health, 20);
    assert.equal(game.state.territories[1].creature.instance, game.entrant);
  });

  test(actor + ' Scatter preserves completed Golem fusion when Beast Form is reverted', () => {
    const game = fixture(actor, { invaderId: 'card_231', defenderId: 'card_23', defenderItem: 'card_51', vacancy: [2] });
    status(game.state, 'beast-form', game.defender.id, game.defender.id);
    const result = finish(game, 0, 0);
    assert.equal(events(result, 'permanent_transformation')[0].to.cardId, 'card_23_1');
    const [reversion] = events(result, 'temporary_reversion');
    assert.deepEqual([reversion.from.cardId, reversion.to.cardId], ['card_56', 'card_23_1']);
    const { instance, health, maxHealth, attack } = game.state.territories[2].creature;
    assert.deepEqual([instance.instanceId, instance.cardId, health, maxHealth, attack], [game.originalDefender.instance.instanceId,
      'card_23_1', cards.card_23_1.health, cards.card_23_1.maxHealth, cards.card_23_1.attack]);
    assert.equal(game.defender.spent.filter(item => item === game.defenderEquipment).length, 1);
  });

  test(actor + ' pays the original landing toll when the defending Scatter displaces its invader', () => {
    const game = fixture(actor, { invaderItem: null, defenderItem: scatter, defenderStats: { attack: 0, health: 60, maxHealth: 60 } });
    const result = finish(game, 0, 0);
    assert.deepEqual([payload(result, 'defender').target, payload(result, 'defender').reflected], ['invader', false]);
    assert.equal(game.state.territories[1].creature.instance, game.entrant);
    assert.equal(game.state.territories[1].owner, game.invader.id);
    assert.equal(game.tile.creature.instance, game.originalDefender.instance);
    assert.equal(game.tile.creature.health, 20);
    assert.equal(game.tile.level, 3);
    assert.equal(result.outcome, 'defended');
    assert(result.toll > 0);
    assert.equal(events(result, 'landing_toll').length, 1);
  });

  test(actor + ' a reflected movement invasion can resettle the vacated origin without a landing toll', () => {
    const game = fixture(actor, { defenderId: 'card_32', vacancy: [1] });
    const { state, invader, defender, invaderEquipment, tile } = game;
    Object.assign(state, { lastLanding: null, phase: PHASES.LANDING, commandSpaces: [8] });
    invader.position = 11;
    invader.hand = [invaderEquipment];
    const mover = place(state, 8, invader.id, mercenary, { health: 12 });
    state.territories[8].level = 4;
    const movement = executeTerritoryCommand(state, actor, { kind: 'move', spaceId: 8, target: spaceId }, cards);
    assert(movement.ok, movement.reason);
    assert.equal(state.territories[8].creature, null);
    assert.equal(tile.level, 3);
    for (const [participant, equipment] of [[invader, invaderEquipment], [defender, null]]) {
      const reveal = commitEquipment(state, participant.id, state.equipmentDecision, equipment?.instanceId ?? null, cards, noSample);
      assert(reveal.ok, reveal.reason);
    }
    const samples = rolls(0, 0.75);
    assert(completeInvasion(state, state.combatEncounter, { cardsById: cards, rng: samples.rng }).ok);
    samples.finish();
    const result = state.combatResult;
    assert.deepEqual([result.toll, result.outcome, invader.position, defender.position], [null, 'defended', 11, 12]);
    assert.deepEqual(payload(result).eligibleDestinations, [1, 8]);
    assert.equal(state.territories[8].level, 1);
    assert.deepEqual(state.territories[8].creature, mover);
    assert.equal(state.territories[8].creature.instance, mover.instance);
    assert.equal(tile.owner, defender.id);
    assert.equal(tile.creature.instance, game.originalDefender.instance);
    assert.equal(events(result, 'landing_toll').length, 0);
  });

  test(actor + ' displacing Pollen Swarm moves the actual copy and clears armed status', () => {
    const game = fixture(actor, { defenderId: 'card_221', defenderStats: { attack: 4, health: 1, maxHealth: 7 }, vacancy: [3] });
    status(game.state, 'death-sentence', spaceId, game.invader.id);
    const result = finish(game, 0, 0);
    assert.equal(game.state.territories[3].creature.instance, game.originalDefender.instance);
    assert.equal(game.state.territories[3].status, undefined);
    assert.equal(Object.values(game.state.territories).filter(tile => tile.creature?.instance?.cardId === 'card_221').length, 1);
    assert.equal(events(result, 'death_sentence').length, 0);
    assert.equal(game.state.destructionCount, 0);
  });

  test(actor + ' confirmed explicit destruction removes a later Scatter opportunity', () => {
    const game = fixture(actor, { invaderId: 'card_46', invaderItem: null, defenderItem: scatter,
      defenderStats: { attack: 0, health: 30, maxHealth: 30 } });
    const result = finish(game, 0);
    assert.equal(result.fight.strikes.length, 1);
    assert.equal(events(result, 'combat_relocation').length, 0);
    assert.equal(events(result, 'hit_effect')[0].effect, 'instant-death');
    assert.equal(game.state.destructionCount, 1);
    assert.equal(result.deaths[0].instance, game.originalDefender.instance);
    assert(game.defender.spent.includes(game.defenderEquipment));
  });

  test(actor + ' a displaced surviving Returning Disc wearer still returns its actual equipment', () => {
    const game = fixture(actor, { defenderItem: 'card_258' });
    const result = finish(game, 0, 0.25);
    const [returned] = result.equipmentReturns;
    assert.deepEqual([returned.controller, returned.instanceId, returned.to], [game.defender.id, game.defenderEquipment.instanceId, 'hand']);
    assert.deepEqual(game.defender.hand, [game.defenderEquipment]);
    assert.equal(game.defender.spent.includes(game.defenderEquipment), false);
  });
}

test('Scatter destination boundaries project without changing the public or live board', () => {
  const game = fixture('player');
  const { state, invader, entrant, invaderEquipment } = game;
  const live = describeLandingCombat(state, state.lastLanding, entrant, cards[entrant.cardId], cards, cards[entrant.cardId].costCrystals);
  const battle = Object.defineProperty(publicBattle(live), 'cardDefinitions', { value: cards });
  const quote = checkEquipment(invader, entrant.cardId, invaderEquipment.instanceId, cards, state);
  assert(quote.ok, quote.reason);
  const setup = prepareCombat(battle, { invader: quote.equipment });
  for (const [sample, expected] of [[0, 1], [0.499999, 1], [0.5, 2], [0.999999, 2]]) {
    const { rng, finish: samplesUsed } = rolls(0, sample);
    const fight = resolveCombat(setup, { rng });
    samplesUsed();
    const projected = combatRelocationTerritories(state, fight);
    assert.equal(projected[expected].owner, game.defender.id);
    assert.equal(projected[expected].creature.instance.instanceId, game.originalDefender.instance.instanceId);
    assert.equal(state.territories[expected].creature, null);
  }
  const fight = resolveCombat(setup, { checkChance: chance => chance === 50, chooseRelocationSpace: ids => ids.at(-1), rng: noSample });
  assert.equal(fight.relocations[0].destinationId, 2);
});
