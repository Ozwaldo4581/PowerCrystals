import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { activatedAbility, DRAGON_EGG_EVOLUTION_POOL } from '../activated-abilities.js';
import { describeMovementCombat, INITIATIVE, prepareCombat, resolveCombat } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { activatedAbilityOptions, checkActivatedAbility, checkSummon, commitEquipment, commitInvasion, completeInvasion,
  executeTerritoryCommand, PHASES, previewTerritoryCommand, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, clearStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const rivalOnly = validateRivalOnlyCards(read('assets/power-crystals-rival-only.json'));
const { cardsById, rewardCardIds } = createPlayableCatalog(fixed, { ordinary, generated, rivalOnly });
const master = new Map(read('docs/catalog/cards.json').cards.map(card => [card.id, card]));
const egg = 'card_14';
const source = 2;
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const command = Object.freeze({ kind: 'activate', spaceId: source, target: 'self' });
const trained = Object.freeze({ attack: 7, health: 3, maxHealth: 93 });
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const noSample = () => assert.fail('Only a committed Dragon Egg evolution can sample randomness');
const opponent = actor => actor === 'player' ? 'rival' : 'player';
const dragons = [
  ['card_2', 'Iron Dragon', 'Neutral', 60, 60, 70, ['Neutral']],
  ['card_103', 'Magma Dragon', 'Fire', 60, 50],
  ['card_117', 'Abyss Dragon', 'Water', 50, 60],
  ['card_163', 'Stone Dragon', 'Earth', 50, 60, 80, ['Fire', 'Air']],
  ['card_211', 'Storm Dragon', 'Air', 60, 50, 80, ['Water', 'Earth']],
];
const affinityCards = { Neutral: 'card_16', Fire: 'card_94', Water: 'card_108', Earth: 'card_171', Air: 'card_202' };

function occupy(state, spaceId, actor, cardId, stats = statsOf(cardsById[cardId])) {
  const creature = { instance: copy(cardId), ...stats };
  Object.assign(state.territories[spaceId], { owner: actor, creature });
  return creature;
}

function fixture(actor, state = createInitialState()) {
  const other = opponent(actor);
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.LANDING, hasRolled: true,
    selectedSpaceId: source, commandSpaces: [source] });
  const participant = state.participants[actor];
  Object.assign(participant, { position: source, crystals: 100, hand: [], drawPile: [], spent: [] });
  const tile = state.territories[source];
  tile.level = 4;
  const creature = occupy(state, source, actor, egg, trained);
  return { state, participant, other, tile, creature };
}

function status(state, id, target, actor) {
  assert(applyStatus(state, makeStatus(id, 'fixture', target, actor, state)), id);
}

function combat(state, actor, opponentCardId, loadout) {
  const challenger = { instance: copy(opponentCardId), attack: 10, health: 200, maxHealth: 200 };
  const battle = describeMovementCombat(state, 3, source, opponent(actor), challenger, cardsById);
  return prepareCombat(battle, loadout);
}

test('Dragon Egg uses the exact five ordinary IDs with no general, generated or Special entries', () => {
  assert.deepEqual(DRAGON_EGG_EVOLUTION_POOL, dragons.map(([id]) => id));
  assert(Object.isFrozen(DRAGON_EGG_EVOLUTION_POOL));
  assert.equal(new Set(DRAGON_EGG_EVOLUTION_POOL).size, 5);
  for (const id of DRAGON_EGG_EVOLUTION_POOL) assert.equal(master.get(id).sourceAvailability, 'ordinary');
  assert.equal(activatedAbility(egg).resultCardIds, DRAGON_EGG_EVOLUTION_POOL);
  assert(rewardCardIds.includes(egg));
});

for (const actor of ['player', 'rival']) {
  test(`${actor} deploys Dragon Egg for its printed price with no terrain, discard or ownership requirement`, () => {
    const { state, participant, tile, other } = fixture(actor);
    Object.assign(tile, { owner: null, creature: null });
    const instance = copy(egg);
    Object.assign(participant, { crystals: 100, hand: [instance] });
    const definition = cardsById[egg];
    assert.deepEqual([definition.rarity, definition.element, definition.costCrystals, statsOf(definition), definition.forbiddenTerrains,
      definition.forbiddenEquipment], ['Rare', 'Neutral', 50, { attack: 0, health: 30, maxHealth: 30 }, [], ['Weapon', 'Scroll']]);
    assert.equal(master.get(egg).titheCostCrystals, 100);
    const deployment = checkSummon(state, actor, instance.instanceId, cardsById);
    assert(deployment.ok, deployment.reason);
    assert.equal(deployment.cost, 50);
    assert.deepEqual(deployment.discards, []);
    occupy(state, 7, other, 'card_26');
    const tithed = checkSummon(state, actor, instance.instanceId, cardsById);
    assert(tithed.ok, tithed.reason);
    assert.equal(tithed.cost, 100);
    assert(summonCreature(state, actor, instance.instanceId, cardsById, [], tithed).ok);
    assert.deepEqual([participant.crystals, tile.creature.instance, tile.status, state.quickAction], [0, instance, undefined, null]);
    for (const id of ['card_288', 'card_274', 'card_286']) {
      const item = copy(id);
      const equipment = checkEquipment({ id: actor, hand: [item], crystals: 500 }, egg, item.instanceId, cardsById);
      assert.equal(equipment.ok, id === 'card_286');
      if (!equipment.ok) assert.match(equipment.reason, /Forbidden equipment category/);
    }
  });

  test(`${actor} invalid, underfunded, paralyzed, blocked and stale evolution attempts do not pay or sample`, () => {
    const { state, participant, tile, other, creature } = fixture(actor);
    const reject = (request = command, expected, actorId = actor, available = cardsById) => {
      const before = structuredClone(state);
      const result = executeTerritoryCommand(state, actorId, request, available, { expected, rng: noSample });
      assert.equal(result.ok, false);
      assert.deepEqual(state, before);
      return result.reason;
    };
    assert.match(reject({ ...command, target: 'card_103' }), /legal target/);
    assert.match(reject(command, undefined, other), /your turn/);
    state.phase = PHASES.MOVE;
    assert.match(reject(), /after movement/);
    state.phase = PHASES.LANDING;
    state.commandSpaces = [];
    assert.match(reject(), /Not eligible/);
    state.commandSpaces = [source];
    tile.owner = other;
    assert.match(reject(), /own occupied/);
    tile.owner = actor;
    participant.crystals = 99;
    status(state, 'free-casting', actor, actor);
    assert.match(reject(), /100 crystals/);
    participant.crystals = 100;
    status(state, 'paralysis', source, other);
    assert.match(reject(), /Paralysis/);
    clearStatus(state, 'territory', source);
    const silence = occupy(state, 7, other, 'card_15');
    assert.match(reject(), /Silence Stone/);
    assert.equal(state.territories[7].creature, silence);
    Object.assign(state.territories[7], { owner: null, creature: null });
    for (const id of DRAGON_EGG_EVOLUTION_POOL) {
      const incomplete = { ...cardsById, [id]: undefined };
      assert.match(reject(command, undefined, actor, incomplete), new RegExp(`${id} is unavailable`));
      assert.deepEqual(activatedAbilityOptions(state, actor, source, incomplete), []);
    }
    const quote = previewTerritoryCommand(state, actor, command, cardsById);
    state.round++;
    assert.match(reject(command, quote), /changed/);
    const current = previewTerritoryCommand(state, actor, command, cardsById);
    occupy(state, source, actor, egg, trained);
    assert.match(reject(command, current), /changed/);
    assert.notEqual(tile.creature.instance.instanceId, creature.instance.instanceId);
    assert.equal(participant.crystals, 100);
  });

  for (const [index, [id, name, affinity, attack, health, abilityCost, targetAffinities]] of dragons.entries()) {
    test(`${actor} Dragon Egg selects ${name} at both boundaries of its equal-probability interval`, () => {
      for (const roll of [index / dragons.length, (index + 1) / dragons.length - Number.EPSILON]) {
        const { state, participant, other, tile, creature } = fixture(actor);
        // The acting participant owns only this land, with no copy of the result in any zone.
        status(state, 'half-toll', source, other);
        status(state, 'free-casting', actor, actor);
        occupy(state, 7, other, 'card_26');
        const instanceId = creature.instance.instanceId;
        const { element, level } = tile;
        const before = structuredClone(state);
        assert.equal(checkActivatedAbility(state, actor, source, cardsById).cost, 100);
        const quote = previewTerritoryCommand(state, actor, command, cardsById);
        assert(quote.ok, quote.reason);
        assert.deepEqual(quote.target.transformationOutcomes, DRAGON_EGG_EVOLUTION_POOL);
        assert.equal(quote.effectResult.transformation, undefined);
        assert(quote.after.territories[source].toll > quote.before.territories[source].toll, 'Preview includes the known status clear');
        assert.deepEqual(state, before);
        let samples = 0;
        const result = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng: () => { samples++; return roll; } });
        assert(result.ok, result.reason);
        assert.equal(samples, 1);
        const printed = { attack, health, maxHealth: health };
        const transformation = { type: 'permanent_transformation', controller: actor, spaceId: source, instanceId,
          fromCardId: egg, toCardId: id, previousStats: trained, stats: printed, clearedStatusId: 'half-toll',
          source: { kind: 'activated-ability', actor, cardId: egg, instanceId, spaceId: source } };
        assert.deepEqual(result.effectResult.transformation, transformation);
        assert.deepEqual(statsOf(cardsById[id]), printed);
        assert.deepEqual(statsOf(master.get(id)), printed);
        assert.deepEqual([cardsById[id].name, cardsById[id].element], [name, affinity]);
        assert.deepEqual([tile.owner, tile.creature, tile.element, tile.level, tile.status], [actor, creature, element, level, undefined]);
        assert.deepEqual(creature, { instance: { instanceId, cardId: id }, ...printed });
        assert.deepEqual([participant.crystals, participant.hand.length, participant.drawPile.length, participant.spent.length], [0, 0, 0, 0]);
        assert.equal(participant.statuses[0].id, 'free-casting');
        assert.equal(state.boardActionUsed, true);
        assert.equal(state.quickAction, null);
        assert.deepEqual([state.battleHistory.length, state.destructionCount, state.destructionHistory.length], [0, 0, 0]);
        const event = state.log.filter(entry => entry.transformation);
        assert.equal(event.length, 1);
        assert.equal(event[0].cost, 100);
        assert.deepEqual(event[0].transformation, transformation);
        assert(event[0].text.includes(name));
        assert.equal(executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng: noSample }).ok, false);
      }
    });

    test(`${actor} evolved ${name} applies its complete printed endpoint behavior in later play`, () => {
      const { state, participant, other, tile } = fixture(actor);
      const evolved = executeTerritoryCommand(state, actor, command, cardsById, { rng: () => index / dragons.length });
      assert(evolved.ok, evolved.reason);
      const result = cardsById[id];
      const catalog = master.get(id);
      assert.deepEqual(result.forbiddenEquipment, catalog.forbiddenEquipment);
      assert.deepEqual(result.forbiddenTerrains, catalog.forbiddenTerrains);
      assert.equal(tile.creature.instance.cardId, id);
      assert.equal(tile.element, 'Water');
      if (id === 'card_103') assert(catalog.forbiddenTerrains.includes(tile.element));
      if (id === 'card_2') assert.equal(catalog.requirements.discardCount, 1);
      const matching = combat(state, actor, affinityCards[affinity]);
      assert.equal(matching.defender.initiative, INITIATIVE.FIRST);
      const fight = resolveCombat(matching);
      assert.equal(fight.attackOrder[0], 'defender');
      const incoming = fight.strikes.find(event => event.role === 'invader');
      assert.deepEqual([incoming.response.kind, incoming.response.source.cardId, incoming.dealt], ['immunity', id, 0]);
      const different = affinity === 'Neutral' ? 'card_94' : 'card_16';
      const unblocked = resolveCombat(combat(state, actor, different)).strikes.find(event => event.role === 'invader');
      assert.equal(unblocked.response, undefined);
      if (!abilityCost) {
        assert.equal(activatedAbility(id), undefined);
        const outgoing = fight.strikes.find(event => event.role === 'defender');
        assert.deepEqual([outgoing.damageType, outgoing.scrollSource, outgoing.scrollAttack], ['scroll', 'intrinsic', attack]);
        const rock = copy('card_308');
        const gear = checkEquipment({ id: actor, hand: [rock], crystals: 500 }, id, rock.instanceId, cardsById);
        assert(gear.ok, gear.reason);
        const equipped = resolveCombat(combat(state, actor, different, { defender: gear.equipment }));
        assert.equal(equipped.strikes.find(event => event.role === 'defender').damageType, 'physical');
      } else {
        assert.deepEqual([activatedAbility(id).cost, activatedAbility(id).amount, activatedAbility(id).affinities], [abilityCost, 30, targetAffinities]);
        state.boardActionUsed = false;
        state.round++;
        participant.crystals = abilityCost;
        for (const [option, cardId] of Object.values(affinityCards).entries()) occupy(state, 7 + option, other, cardId, { health: 50, maxHealth: 50, attack: 5 });
        const expected = Object.keys(affinityCards).flatMap((affinity, option) => targetAffinities.includes(affinity) ? [7 + option] : []);
        const legal = id === 'card_2' ? [source, ...expected] : expected;
        assert.deepEqual(activatedAbilityOptions(state, actor, source, cardsById).map(target => target.id), legal);
        const activated = executeTerritoryCommand(state, actor, { ...command, target: expected[0] }, cardsById, { rng: noSample });
        assert(activated.ok, activated.reason);
        assert.equal(state.territories[expected[0]].creature.health, 20);
        assert.equal(participant.crystals, 0);
      }
    });
  }

  test(`${actor} evolved Iron Dragon keeps its identity and Health through a later Copycat invasion`, () => {
    const { state, other, tile } = fixture(actor);
    assert(executeTerritoryCommand(state, actor, command, cardsById, { rng: () => 0 }).ok);
    const dragon = tile.creature.instance;
    const visitor = state.participants[other];
    const [copycat, discard, blade] = ['card_13', 'card_16', 'card_33'].map(copy);
    Object.assign(visitor, { position: source, hand: [copycat, discard, blade], crystals: 1500 });
    const landing = { id: 1, visitor: other, spaceId: source };
    Object.assign(state, { activeParticipant: other, phase: PHASES.LANDING_DECISION, lastLanding: landing, boardActionUsed: false });
    const invasion = commitInvasion(state, other, landing, copycat.instanceId, cardsById, [discard.instanceId]);
    assert(invasion.ok, invasion.reason);
    assert(commitEquipment(state, other, state.equipmentDecision, blade.instanceId, cardsById, noSample).ok);
    const prepared = commitEquipment(state, actor, state.equipmentDecision, null, cardsById, noSample);
    assert(prepared.ok, prepared.reason);
    const { encounter } = prepared;
    assert.equal(encounter.invader.identity.permanentDefinition.id, 'card_13');
    assert.equal(encounter.invader.identity.combatDefinition.id, 'card_2');
    assert.equal(encounter.invader.equipment.instance.cardId, 'card_33');
    assert.equal(encounter.defender.identity.permanentDefinition.id, 'card_2');
    assert.equal(encounter.defender.instance, dragon);
    const complete = completeInvasion(state, encounter, { cardsById, rng: noSample });
    assert(complete.ok, complete.reason);
    const { events } = state.battleHistory[0];
    const reversion = events.find(event => event.type === 'temporary_reversion');
    assert.equal(events.filter(event => event.type === 'temporary_reversion').length, 1);
    assert.deepEqual([reversion.from.cardId, reversion.to.cardId, reversion.persistentHealth], ['card_2', 'card_13', 30]);
    const settlement = events.find(event => event.type === 'settlement');
    assert.equal(settlement.returnedCopy.cardId, 'card_13');
    assert.equal(settlement.returnedCopy.fromInstanceId, copycat.instanceId);
    assert.equal(events.filter(event => event.type === 'settlement').length, 1);
    assert.deepEqual(tile.creature, { instance: dragon, attack: 60, health: 60, maxHealth: 60 });
    assert.equal(state.destructionCount, 0);
  });
}

test('Canceling the Player session confirmation keeps the egg, crystals, action and RNG untouched', t => {
  let state;
  let samples = 0;
  const game = createSession({ cardsById, render: next => { state = next; }, schedule: () => {}, rng: () => { samples++; return 0; } });
  t.after(() => game.stop());
  game.start();
  const { tile, participant } = fixture('player', state);
  const startSamples = samples;
  const quote = game.previewCommand(command);
  assert(quote.ok, quote.reason);
  game.cancelCommand();
  assert.equal(game.confirmCommand(quote), false);
  assert.deepEqual([tile.creature.instance.cardId, participant.crystals, state.boardActionUsed, samples], [egg, 100, false, startSamples]);
  const fresh = game.previewCommand(command);
  assert(game.confirmCommand(fresh));
  assert.equal(game.confirmCommand(fresh), false);
  assert.deepEqual([tile.creature.instance.cardId, participant.crystals, state.boardActionUsed, samples], ['card_2', 0, true, startSamples + 1]);
});

test('Rival scores an exact public five-outcome distribution without sampling or receiving concealed pile contents', () => {
  const { state, tile } = fixture('rival');
  status(state, 'death-sentence', source, 'player');
  tile.level = 5;
  state.participants.rival.crystals = 500;
  const alternative = structuredClone(state);
  Object.assign(state.participants.player, { drawPile: [copy('card_2'), copy('card_103')], spent: [copy('card_229_1')] });
  Object.assign(alternative.participants.player, { drawPile: [copy('card_16'), copy('card_475')], spent: [copy('card_240')] });
  const snapshot = rivalPublicState(state);
  assert.deepEqual(snapshot, rivalPublicState(alternative));
  const before = structuredClone(state);
  const originalRandom = Math.random;
  Math.random = noSample;
  try {
    const pick = view => pickRival(view, 'board', cardsById, action => action.type === 'pass' || action.command?.kind === 'activate');
    const decision = pick(snapshot);
    assert.equal(decision.type, 'command');
    assert.equal(decision.command.kind, 'activate');
    assert.equal(decision.quote.cost, 100);
    assert.deepEqual(decision.quote.target.transformationOutcomes, DRAGON_EGG_EVOLUTION_POOL);
    assert.deepEqual(decision, pick(rivalPublicState(alternative)));
    assert.deepEqual(state, before);
    assert.deepEqual(snapshot, rivalPublicState(state));
  } finally {
    Math.random = originalRandom;
  }
});

test('Rival commits a public evolution quote for a Snared egg and rejects a changed status before payment or RNG', () => {
  const { state, participant, tile } = fixture('rival');
  assert(applyStatus(state, makeStatus('snare', 'card_429', source, 'player', state)));
  const quote = previewTerritoryCommand(rivalPublicState(state), 'rival', command, cardsById);
  assert(quote.ok, quote.reason);
  assert.equal(quote.commitKey, previewTerritoryCommand(state, 'rival', command, cardsById).commitKey);

  assert(applyStatus(state, makeStatus('snare', 'card_429', source, 'rival', state)));
  const stale = executeTerritoryCommand(state, 'rival', command, cardsById, { expected: quote, rng: noSample });
  assert.match(stale.reason, /changed/);
  assert.deepEqual([participant.crystals, state.boardActionUsed, tile.creature.instance.cardId, tile.status.id], [100, false, egg, 'snare']);

  const fresh = previewTerritoryCommand(rivalPublicState(state), 'rival', command, cardsById);
  let samples = 0;
  const result = executeTerritoryCommand(state, 'rival', command, cardsById, { expected: fresh, rng: () => { samples++; return .2; } });
  assert(result.ok, result.reason);
  assert.equal(result.effectResult.transformation.clearedStatusId, 'snare');
  assert.deepEqual([participant.crystals, state.boardActionUsed, tile.creature.instance.cardId, tile.status, samples],
    [0, true, 'card_103', undefined, 1]);
});
