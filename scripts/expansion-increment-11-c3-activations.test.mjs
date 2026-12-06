import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { activatedAbilityOptions, checkActivatedAbility, executeTerritoryCommand, PHASES, previewTerritoryCommand } from '../rules.js';
import { applyStatus, clearStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefghijklmn'].flatMap(wave => validateExpansionCards(read(`assets/power-crystals-expansion-${wave}.json`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary, generated });
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const sourceSpaceId = 2;
const activate = (target = 'self') => ({ kind: 'activate', spaceId: sourceSpaceId, target });
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const trained = Object.freeze({ attack: 97, health: 11, maxHealth: 87 });

function occupy(state, spaceId, owner, cardId, stats = trained) {
  const creature = { instance: copy(cardId), ...stats };
  Object.assign(state.territories[spaceId], { creature, owner, level: 4 });
  return creature;
}

function fixture(actor, cardId, crystals) {
  const other = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.LANDING,
    hasRolled: true, commandSpaces: [sourceSpaceId] });
  state.participants[other].position = 8;
  const participant = state.participants[actor];
  Object.assign(participant, { position: 13, crystals, hand: [copy('card_19')] });
  const source = occupy(state, sourceSpaceId, actor, cardId);
  return { state, other, participant, source };
}

function addStatus(state, id, spaceId, actor) {
  assert(applyStatus(state, makeStatus(id, 'fixture', spaceId, actor, state)));
}

const evolutions = [
  ['card_73', 50, 'card_171'], ['card_76', 120, 'card_76_1'], ['card_107', 30, 'card_133'], ['card_133', 30, 'card_107'],
  ['card_152', 50, 'card_170'], ['card_180', 120, 'card_153'], ['card_181', 80, 'card_180'],
  ['card_227', 80, 'card_123'], ['card_229', 100, 'card_229_1'], ['card_230', 100, 'card_203'],
];

for (const actor of ['player', 'rival']) {
  for (const [fromCardId, cost, toCardId] of evolutions) {
    const sourceDefinition = cardsById[fromCardId];
    const resultDefinition = cardsById[toCardId];
    test(`${actor} ${sourceDefinition.name} evolves into ${resultDefinition.name} in the same match copy`, () => {
      const { state, other, participant, source } = fixture(actor, fromCardId, cost - 1);
      const tile = state.territories[sourceSpaceId];
      const oldStatusId = fromCardId === 'card_229' ? 'life-ward' : 'death-bounty';
      addStatus(state, oldStatusId, sourceSpaceId, other);
      const { element, level } = tile;
      const { instanceId } = source.instance;
      const hand = [...participant.hand];
      assert.match(checkActivatedAbility(state, actor, sourceSpaceId, cardsById).reason, new RegExp(`Requires ${cost} crystals`));
      assert.equal(executeTerritoryCommand(state, actor, activate(), cardsById).ok, false);
      assert.equal(participant.crystals, cost - 1);
      assert.equal(state.boardActionUsed, false);

      participant.crystals = cost;
      addStatus(state, 'paralysis', sourceSpaceId, other);
      assert.match(checkActivatedAbility(state, actor, sourceSpaceId, cardsById).reason, /Paralysis/i);
      assert.equal(executeTerritoryCommand(state, actor, activate(), cardsById).ok, false);
      addStatus(state, oldStatusId, sourceSpaceId, other);
      assert.equal(previewTerritoryCommand(state, actor, activate(8), cardsById).ok, false);
      const before = JSON.stringify(state);
      assert.deepEqual(activatedAbilityOptions(state, actor, sourceSpaceId, cardsById).map(target => target.id), ['self']);
      const quote = previewTerritoryCommand(state, actor, activate(), cardsById);
      assert.equal(quote.ok, true, quote.reason);
      assert.equal(quote.cost, cost);
      assert(quote.summary.includes(resultDefinition.name));
      assert.equal(JSON.stringify(state), before);

      const result = executeTerritoryCommand(state, actor, activate(), cardsById, { expected: quote,
        rng: () => assert.fail('A named evolution requires no random sample') });
      assert.equal(result.ok, true, result.reason);
      const event = result.effectResult.transformation;
      assert.deepEqual(event, quote.effectResult.transformation);
      assert.deepEqual(event, { type: 'permanent_transformation', controller: actor, spaceId: sourceSpaceId, instanceId,
        fromCardId, toCardId, previousStats: trained, stats: statsOf(resultDefinition), clearedStatusId: oldStatusId,
        source: { kind: 'activated-ability', actor, cardId: fromCardId, instanceId, spaceId: sourceSpaceId } });
      assert.equal(tile.creature, source);
      assert.deepEqual({ owner: tile.owner, element: tile.element, level: tile.level, status: tile.status },
        { owner: actor, element, level, status: undefined });
      assert.deepEqual(source, { instance: { instanceId, cardId: toCardId }, ...statsOf(resultDefinition) });
      assert.deepEqual([participant.crystals, participant.position, state.participants[other].position], [0, 13, 8]);
      assert.deepEqual(participant.hand, hand);
      assert.deepEqual(participant.spent, []);
      assert.equal(state.destructionCount, 0);
      assert.deepEqual(state.destructionHistory, []);
      assert.deepEqual(state.battleHistory, []);
      assert.equal(state.boardActionUsed, true);
      assert.equal(state.quickAction, null);
      assert.deepEqual(state.log.filter(entry => entry.transformation).map(entry => entry.transformation), [event]);
      const after = JSON.stringify(state);
      assert.equal(executeTerritoryCommand(state, actor, activate(), cardsById, { expected: quote }).ok, false);
      assert.equal(JSON.stringify(state), after);
    });
  }

  test(`${actor} can activate reciprocal evolution only through a subsequent available command`, () => {
    const { state, participant, source } = fixture(actor, 'card_107', 100);
    addStatus(state, 'land-ward', sourceSpaceId, actor);
    const originalCopy = source.instance.instanceId;
    assert(executeTerritoryCommand(state, actor, activate(), cardsById).ok);
    assert.equal(source.instance.cardId, 'card_133');
    assert.equal(participant.crystals, 70);
    assert.equal(executeTerritoryCommand(state, actor, activate(), cardsById).ok, false);
    assert.equal(participant.crystals, 70);

    state.boardActionUsed = false;
    state.round += 1;
    assert(executeTerritoryCommand(state, actor, activate(), cardsById).ok);
    assert.deepEqual(source.instance, { cardId: 'card_107', instanceId: originalCopy });
    assert.equal(participant.crystals, 40);
    assert.equal(state.log.filter(entry => entry.transformation).length, 2);
  });

  test(`${actor} Bone Guardian can select only living Skeleton Guards from either side`, () => {
    const { state, other, participant, source } = fixture(actor, 'card_151', 60);
    const own = occupy(state, 4, actor, 'card_50');
    const opponent = occupy(state, 7, other, 'card_50');
    occupy(state, 8, other, 'card_19');
    occupy(state, 9, actor, 'card_50', { ...trained, health: 0 });
    addStatus(state, 'land-ward', 7, other);
    assert.deepEqual(activatedAbilityOptions(state, actor, sourceSpaceId, cardsById).map(target => target.id), [4]);
    assert.match(executeTerritoryCommand(state, actor, activate(7), cardsById).reason, /Land Ward/i);
    assert.equal(executeTerritoryCommand(state, actor, activate(8), cardsById).ok, false);
    assert.equal(executeTerritoryCommand(state, actor, activate(9), cardsById).ok, false);
    assert.equal(participant.crystals, 60);
    assert.equal(state.boardActionUsed, false);

    clearStatus(state, 'territory', 7);
    addStatus(state, 'life-ward', 7, other);
    assert.deepEqual(activatedAbilityOptions(state, actor, sourceSpaceId, cardsById).map(target => target.id), [4, 7]);
    const command = activate(7);
    const quote = previewTerritoryCommand(state, actor, command, cardsById);
    assert.equal(quote.ok, true, quote.reason);
    assert.equal(quote.effectResult.transformation.controller, other);
    assert.equal(quote.effectResult.transformation.spaceId, 7);

    const replacement = occupy(state, 7, other, 'card_50');
    const stale = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote });
    assert.match(stale.reason, /changed/);
    assert.equal(participant.crystals, 60);
    assert.equal(state.boardActionUsed, false);
    const fresh = previewTerritoryCommand(state, actor, command, cardsById);
    const result = executeTerritoryCommand(state, actor, command, cardsById, { expected: fresh });
    assert.equal(result.ok, true, result.reason);
    const event = result.effectResult.transformation;
    assert.equal(event.spaceId, 7);
    assert.equal(event.controller, other);
    assert.equal(event.fromCardId, 'card_50');
    assert.equal(event.toCardId, 'card_151');
    assert.equal(event.clearedStatusId, 'life-ward');
    assert.equal(event.instanceId, replacement.instance.instanceId);
    assert.equal(event.source.instanceId, source.instance.instanceId);
    assert.equal(state.territories[7].owner, other);
    assert.equal(state.territories[7].element, 'Water', 'Named transformation waives Bone Guardian’s Water restriction');
    assert.equal(state.territories[7].level, 4);
    assert.equal(state.territories[7].status, undefined);
    assert.deepEqual(statsOf(replacement), statsOf(cardsById.card_151));
    assert.equal(participant.crystals, 0);
    assert.equal(state.boardActionUsed, true);
    assert.equal(state.quickAction, null);
    assert.equal(source.instance.cardId, 'card_151');
    assert.equal(own.instance.cardId, 'card_50');
    assert.equal(opponent.instance.cardId, 'card_50');
    assert.equal(state.destructionCount, 0);
    assert.deepEqual(state.destructionHistory, []);
  });

  test(`${actor} Bone Guardian pays its full cost to transform its own paralyzed Skeleton Guard`, () => {
    const { state, other, participant } = fixture(actor, 'card_151', 59);
    const target = occupy(state, 4, actor, 'card_50');
    addStatus(state, 'paralysis', 4, other);
    addStatus(state, 'free-casting', actor, actor);
    assert.match(executeTerritoryCommand(state, actor, activate(4), cardsById).reason, /Requires 60 crystals/);
    assert.equal(state.boardActionUsed, false);
    assert.equal(participant.crystals, 59);

    participant.crystals = 60;
    const result = executeTerritoryCommand(state, actor, activate(4), cardsById);
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.effectResult.transformation.controller, actor);
    assert.equal(result.effectResult.transformation.clearedStatusId, 'paralysis');
    assert.equal(target.instance.cardId, 'card_151');
    assert.equal(participant.crystals, 0);
    assert.equal(participant.statuses[0].id, 'free-casting');
  });
}

test('Silence Stone prevents named evolution without consuming the command or its price', () => {
  const { state, other, participant, source } = fixture('player', 'card_76', 120);
  occupy(state, 8, other, 'card_15');
  assert.match(previewTerritoryCommand(state, 'player', activate(), cardsById).reason, /Silence Stone/);
  assert.equal(executeTerritoryCommand(state, 'player', activate(), cardsById).ok, false);
  assert.equal(source.instance.cardId, 'card_76');
  assert.equal(participant.crystals, 120);
  assert.equal(state.boardActionUsed, false);
});

test('Named evolution requires the exact available creature endpoint', () => {
  const { state, participant, source } = fixture('player', 'card_76', 120);
  for (const card_76_1 of [undefined, cardsById.card_19]) {
    const unavailable = { ...cardsById, card_76_1 };
    assert.match(previewTerritoryCommand(state, 'player', activate(), unavailable).reason, /result is unavailable/);
    assert.equal(executeTerritoryCommand(state, 'player', activate(), unavailable).ok, false);
  }
  assert.equal(source.instance.cardId, 'card_76');
  assert.equal(participant.crystals, 120);
  assert.equal(state.boardActionUsed, false);
});
