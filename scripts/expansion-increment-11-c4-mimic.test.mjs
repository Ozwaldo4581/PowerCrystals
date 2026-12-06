import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { commandCandidates } from '../rival-candidates.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { activatedAbilityOptions, checkActivatedAbility, executeTerritoryCommand, PHASES, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';
import { territoryCommandOptions } from '../territory-view.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const rivalOnly = validateRivalOnlyCards(read('assets/power-crystals-rival-only.json'));
const catalog = createPlayableCatalog(fixed, { ordinary, generated, rivalOnly });
const { cardsById: cards } = catalog;
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const noSample = () => assert.fail('Elder Mimic does not roll for a creature or a choice.');
const sourceSpace = 2;
const activate = target => ({ kind: 'activate', spaceId: sourceSpace, target });
const instanceIdOf = creature => creature.instance.instanceId;

function occupy(state, spaceId, owner, cardId, stats) {
  const [instance] = expandRecipe({ [cardId]: 1 });
  const creature = { instance, ...statsOf(cards[cardId]), ...stats };
  Object.assign(state.territories[spaceId], { creature, owner, level: 4 });
  return creature;
}

function fixture(actor, stats = { attack: 89, health: 2, maxHealth: 30 }) {
  const other = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], round: 2, phase: PHASES.LANDING,
    hasRolled: true, commandSpaces: [sourceSpace] });
  const participant = state.participants[actor];
  Object.assign(participant, { position: sourceSpace, crystals: 60 });
  const caster = occupy(state, sourceSpace, actor, 'card_136', stats);
  return { state, other, caster, participant };
}

function status(state, id, target, actor) {
  const result = makeStatus(id, 'fixture', target, actor, state);
  assert.ok(applyStatus(state, result));
  return result;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Elder Mimic copies the unique highest permanent Max Health reference at its printed stats`, () => {
    const { state, other, caster, participant } = fixture(actor);
    const reference = occupy(state, 3, other, 'card_68', { attack: 79, health: 1, maxHealth: 80 });
    occupy(state, 4, actor, 'card_2', { health: 59, maxHealth: 60 });
    occupy(state, 7, other, 'card_11', { health: 0, maxHealth: 99 });
    const referenceStatus = status(state, 'land-ward', 3, other);
    const guard = status(state, 'spell-guard', other, other);
    const beastForm = status(state, 'beast-form', actor, actor);
    status(state, 'life-ward', sourceSpace, actor);
    const previous = structuredClone(state);
    const choice = checkActivatedAbility(state, actor, sourceSpace, cards);
    assert.equal(choice.cost, 60);
    const { decision } = choice;
    assert.equal(decision.kind, 'creature-reference');
    assert.equal(decision.controller, actor);
    assert.deepEqual(decision.options.map(option => option.id), [instanceIdOf(reference)]);
    assert.deepEqual(decision.options[0].destination, { kind: 'territory', id: sourceSpace });
    const quote = previewTerritoryCommand(state, actor, activate(), cards);
    assert.ok(quote.ok, quote.reason);
    assert.match(quote.summary, /Elder Mimic becomes Ember Cat/);
    assert.deepEqual(state, previous);

    const before = statsOf(caster);
    const casterId = instanceIdOf(caster);
    const outcome = executeTerritoryCommand(state, actor, activate(), cards, { expected: quote, rng: noSample });
    assert.ok(outcome.ok, outcome.reason);
    const event = outcome.effectResult.transformation;
    assert.deepEqual(event, quote.effectResult.transformation);
    assert.deepEqual(event.previousStats, before);
    assert.deepEqual(event.source.reference, { spaceId: 3, controller: other,
      instanceId: instanceIdOf(reference), cardId: 'card_68', maxHealth: 80 });
    assert.equal(event.clearedStatusId, 'life-ward');
    assert.deepEqual(outcome.activationChoice, { kind: 'creature-reference', controller: actor,
      optionId: instanceIdOf(reference), options: [event.source.reference] });
    assert.equal(instanceIdOf(caster), casterId);
    assert.equal(caster.instance.cardId, 'card_68');
    assert.deepEqual(statsOf(caster), statsOf(cards.card_68));
    const tile = state.territories[sourceSpace];
    assert.equal(tile.creature, caster);
    assert.deepEqual([tile.owner, tile.level, tile.element, tile.status],
      [actor, 4, previous.territories[sourceSpace].element, undefined]);
    assert.equal(participant.crystals, 0);
    assert.equal(state.boardActionUsed, true);
    assert.equal(state.quickAction, null);
    assert.equal(state.destructionCount, 0);
    assert.deepEqual(reference, previous.territories[3].creature);
    assert.equal(state.territories[3].status, referenceStatus);
    assert.equal((state.participants[other].statuses[0] ?? null), guard);
    assert.equal((participant.statuses[0] ?? null), beastForm);
    const committed = state.log.filter(entry => entry.transformation);
    assert.deepEqual(committed.map(entry => [entry.transformation, entry.activationChoice]), [[event, outcome.activationChoice]]);
    const after = structuredClone(state);
    assert.equal(executeTerritoryCommand(state, actor, activate(), cards, { expected: quote }).ok, false);
    assert.deepEqual(state, after);
  });

  test(`${actor} Elder Mimic tie choices include itself and distinguish duplicate deployed definitions`, () => {
    const { state, other, caster } = fixture(actor);
    const first = occupy(state, 7, other, 'card_19');
    const second = occupy(state, 4, actor, 'card_19');
    const lower = occupy(state, 3, other, 'card_19', { health: 26, maxHealth: 29 });
    status(state, 'death-bounty', sourceSpace, other);
    const prior = structuredClone(state);
    const expectedIds = [caster, second, first].map(instanceIdOf);
    assert.deepEqual(activatedAbilityOptions(state, actor, sourceSpace, cards).map(option => option.id), expectedIds);
    if (actor === 'player') {
      const options = territoryCommandOptions(state, sourceSpace, cards).activate;
      assert.deepEqual(options.map(option => option.value), expectedIds);
      assert.match(options[1].text, /Space 4.*Briar Goblin.*Max Health 30/);
      assert.match(options[2].text, /Space 7.*Briar Goblin.*Max Health 30/);
    }
    for (const target of [undefined, 'self', 4, instanceIdOf(lower), [instanceIdOf(first), instanceIdOf(first)]]) {
      assert.equal(previewTerritoryCommand(state, actor, activate(target), cards).ok, false);
      assert.equal(executeTerritoryCommand(state, actor, activate(target), cards).ok, false);
    }
    assert.equal(executeTerritoryCommand(state, other, activate(instanceIdOf(caster)), cards).ok, false);
    assert.deepEqual(state, prior);
    const ownId = instanceIdOf(caster);
    const outcome = executeTerritoryCommand(state, actor, activate(ownId), cards, { rng: noSample });
    assert.ok(outcome.ok, outcome.reason);
    assert.deepEqual(outcome.activationChoice.options.map(option => option.instanceId), expectedIds);
    assert.equal(outcome.activationChoice.optionId, ownId);
    assert.deepEqual(caster, { instance: { instanceId: ownId, cardId: 'card_136' }, ...statsOf(cards.card_136) });
    assert.equal(state.territories[sourceSpace].status, undefined);
    assert.equal(state.boardActionUsed, true);
    assert.equal(state.participants[actor].crystals, 0);
  });

  test(`${actor} Elder Mimic validates its quoted candidate set and copies a specifically selected friendly creature`, () => {
    const { state, other, caster, participant } = fixture(actor, { health: 30, maxHealth: 60 });
    occupy(state, 3, other, 'card_215', { maxHealth: 60 });
    const wayfarer = occupy(state, 4, actor, 'card_165', { health: 5, maxHealth: 60 });
    status(state, 'land-ward', sourceSpace, actor);
    const command = activate(instanceIdOf(wayfarer));
    const stale = previewTerritoryCommand(state, actor, command, cards);
    assert.ok(stale.ok, stale.reason);
    const joining = occupy(state, 7, other, 'card_19', { maxHealth: 60 });
    assert.match(executeTerritoryCommand(state, actor, command, cards, { expected: stale }).reason, /changed/);
    joining.maxHealth = 61;
    assert.equal(executeTerritoryCommand(state, actor, command, cards).ok, false);
    joining.maxHealth = 59;
    const beforeTurnChange = previewTerritoryCommand(state, actor, command, cards);
    state.round++;
    assert.match(executeTerritoryCommand(state, actor, command, cards, { expected: beforeTurnChange }).reason, /changed/);
    const beforeReplacement = previewTerritoryCommand(state, actor, command, cards);
    const replacement = occupy(state, 4, actor, 'card_165', { health: 5, maxHealth: 60 });
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { expected: beforeReplacement }).ok, false);
    assert.deepEqual([participant.crystals, state.boardActionUsed, state.log.filter(entry => entry.transformation).length], [60, false, 0]);

    const freshCommand = activate(instanceIdOf(replacement));
    const fresh = previewTerritoryCommand(state, actor, freshCommand, cards);
    replacement.health = 1; // The reference's injury does not affect its definition or Max Health eligibility.
    const result = executeTerritoryCommand(state, actor, freshCommand, cards, { expected: fresh, rng: noSample });
    assert.ok(result.ok, result.reason);
    assert.equal(caster.instance.cardId, 'card_165');
    assert.deepEqual(statsOf(caster), statsOf(cards.card_165));
    assert.equal(result.effectResult.transformation.clearedStatusId, 'land-ward');
    assert.equal(state.quickAction, null, 'Copying Wayfarer does not grant its entry Quick action.');
    assert.equal(state.territories[sourceSpace].status, undefined);
    assert.equal(replacement.health, 1);
  });

  test(`${actor} Elder Mimic copies entry-status definitions without applying their entry effects`, () => {
    const { state, other, caster } = fixture(actor);
    occupy(state, 3, other, 'card_215');
    const result = executeTerritoryCommand(state, actor, activate(), cards, { rng: noSample });
    assert.ok(result.ok, result.reason);
    assert.equal(caster.instance.cardId, 'card_215');
    assert.equal(state.territories[sourceSpace].status, undefined);
    assert.equal(state.quickAction, null);
    assert.equal(state.destructionCount, 0);
  });

  test(`${actor} Elder Mimic can copy a legal permanent generated form and Fire Lily without granting collection eligibility`, () => {
    const { state, caster, participant } = fixture(actor);
    const dragonling = occupy(state, 3, actor, 'card_76');
    state.commandSpaces = [3];
    participant.crystals = 180;
    assert.ok(executeTerritoryCommand(state, actor, { kind: 'activate', spaceId: 3, target: 'self' }, cards).ok);
    assert.equal(dragonling.instance.cardId, 'card_76_1');
    state.boardActionUsed = false;
    state.round++;
    state.commandSpaces = [sourceSpace];
    const casterId = instanceIdOf(caster);
    assert.ok(executeTerritoryCommand(state, actor, activate(), cards, { rng: noSample }).ok);
    assert.equal(caster.instance.cardId, 'card_76_1');
    assert.equal(instanceIdOf(caster), casterId);
    assert.deepEqual(statsOf(caster), statsOf(cards.card_76_1));

    const next = fixture(actor);
    occupy(next.state, 4, 'rival', 'card_240');
    assert.ok(executeTerritoryCommand(next.state, actor, activate(), cards, { rng: noSample }).ok);
    assert.equal(next.caster.instance.cardId, 'card_240');
    assert.deepEqual(statsOf(next.caster), statsOf(cards.card_240));
    for (const cardId of ['card_76_1', 'card_240', 'card_293_1']) {
      assert.equal(catalog.deckCardsById[cardId], undefined);
      assert.equal(catalog.rewardCardIds.includes(cardId), false);
    }
  });
}

test('Elder Mimic must have 60 C and an unsuppressed available command even during Free Casting', () => {
  const { state, participant, caster } = fixture('player');
  const command = activate(instanceIdOf(caster));
  participant.crystals = 59;
  status(state, 'free-casting', 'player', 'player');
  assert.match(executeTerritoryCommand(state, 'player', command, cards).reason, /Requires 60 crystals/);
  participant.crystals = 60;
  status(state, 'paralysis', sourceSpace, 'rival');
  assert.match(executeTerritoryCommand(state, 'player', command, cards).reason, /Paralysis/);
  status(state, 'land-ward', sourceSpace, 'player');
  occupy(state, 4, 'rival', 'card_15');
  assert.match(executeTerritoryCommand(state, 'player', command, cards).reason, /Silence Stone/);
  assert.equal(state.boardActionUsed, false);
  assert.equal(participant.crystals, 60);
});

test('Rival scores each legal Elder Mimic reference and breaks equal outcomes by board order without sampling', t => {
  const { state, other, caster } = fixture('rival', { attack: 0, health: 1 });
  const weak = occupy(state, 3, 'rival', 'card_19', { maxHealth: 80 });
  const stronger = occupy(state, 4, other, 'card_6_1', { health: 1 });
  const equal = occupy(state, 7, 'rival', 'card_6_1', { attack: 70, health: 80 });
  status(state, 'snare', sourceSpace, other); // A public clone can serialize expiry properties in a different order.
  const snapshot = rivalPublicState(state);
  const before = structuredClone(state);
  t.mock.method(Math, 'random', noSample);
  const legal = [...commandCandidates(snapshot, 'rival', cards)].filter(action => action.command.kind === 'activate');
  assert.deepEqual(legal.map(action => action.command.target), [weak, stronger, equal].map(instanceIdOf));
  const decision = pickRival(snapshot, 'board', cards, action => action.command?.kind === 'activate');
  assert.equal(decision.command.target, instanceIdOf(stronger));
  assert.deepEqual(decision.quote.effectResult.transformation.stats, statsOf(cards.card_6_1));
  assert.deepEqual(state, before);
  assert.deepEqual(snapshot, rivalPublicState(state));
  assert.ok(executeTerritoryCommand(state, 'rival', decision.command, cards, { expected: decision.quote, rng: noSample }).ok);
  assert.equal(caster.instance.cardId, 'card_6_1');
});
