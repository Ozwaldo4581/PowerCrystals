import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { destroyBoardCreature, resetDestructionCount } from '../destruction.js';
import { discardHandCard } from '../direct-hand-effects.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, activatedAbilityOptions, checkActivatedAbility, commitEquipment,
  commitInvasion, commitSpell, completeInvasion, executeTerritoryCommand, previewTerritoryCommand } from '../rules.js';
import { applyStatus, clearStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const catalog = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url))
    .filter(name => name.startsWith('power-crystals-expansion-'))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('assets/power-crystals-rival-only.json')),
});
const { cardsById } = catalog;
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const rng = () => assert.fail('Bone Mage and these fixtures require no gameplay RNG');
const stats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const sourceSpace = 2;
const battleSpace = 9;
const command = Object.freeze({ kind: 'activate', spaceId: sourceSpace, target: 'self' });

function give(participant, cardId) {
  const instance = copy(cardId);
  participant.hand.push(instance);
  return instance;
}

function occupy(state, spaceId, owner, cardId, overrides, element = 'Water') {
  const creature = { instance: copy(cardId), ...stats(cardsById[cardId]), ...overrides };
  Object.assign(state.territories[spaceId], { owner, element, creature });
  return creature;
}

function setup(actor, crystals = 500) {
  const state = createInitialState();
  const opposite = actor === 'player' ? 'rival' : 'player';
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, opposite], phase: PHASES.LANDING,
    hasRolled: true, commandSpaces: [sourceSpace] });
  const caster = state.participants[actor];
  const opponent = state.participants[opposite];
  Object.assign(caster, { crystals, position: 13 });
  Object.assign(opponent, { crystals, position: 8 });
  occupy(state, sourceSpace, actor, 'card_172');
  return { state, actor, opposite, caster, opponent };
}

function fight(fixture, { invaderId = 'card_16', defenderId = 'card_16', defenderStats, invaderItemId, defenderItemId }) {
  const { state, actor, opposite, caster, opponent } = fixture;
  const entrant = give(caster, invaderId);
  const defender = occupy(state, battleSpace, opposite, defenderId, defenderStats);
  const invaderItem = invaderItemId && give(caster, invaderItemId);
  const defenderItem = defenderItemId && give(opponent, defenderItemId);
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId: battleSpace });
  Object.assign(state, { phase: PHASES.LANDING_DECISION, lastLanding: landing });
  caster.position = battleSpace;
  const discards = Array.from({ length: cardsById[invaderId].summonRequirements?.discardCount ?? 0 },
    () => give(caster, 'card_19').instanceId);
  const invasion = commitInvasion(state, actor, landing, entrant.instanceId, cardsById, discards);
  assert(invasion.ok, invasion.reason);
  assert(commitEquipment(state, actor, state.equipmentDecision, invaderItem?.instanceId ?? null, cardsById, rng).ok);
  assert(commitEquipment(state, opposite, state.equipmentDecision, defenderItem?.instanceId ?? null, cardsById, rng).ok);
  const result = completeInvasion(state, state.combatEncounter, { cardsById, rng });
  assert(result.ok, result.reason);
  const combat = state.combatResult;
  assert(combat);
  assert(acknowledgeCombat(state, combat));
  Object.assign(state, { phase: PHASES.LANDING, boardActionUsed: false, commandSpaces: [sourceSpace] });
  return { combat, entrant, defender };
}

function restore({ state, actor, caster }, record, zone = 'hand') {
  const priorWallet = caster.crystals;
  const before = JSON.stringify(state);
  const history = state.destructionHistory.slice();
  const deaths = state.creatureDeaths.slice();
  const count = state.destructionCount;
  const hand = caster.hand.slice();
  const spent = caster.spent.slice();
  const quote = previewTerritoryCommand(state, actor, command, cardsById);
  assert(quote.ok, quote.reason);
  assert.equal(quote.cost, 30);
  assert(quote.summary.includes(cardsById[record.cardId].name));
  assert.equal(quote.effectResult.createdInstance, undefined);
  assert.equal(JSON.stringify(state), before);
  const result = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng });
  assert(result.ok, result.reason);
  assert.equal(result.effectResult.createdCardId, record.cardId);
  assert.equal(result.effectResult.creationZone, zone);
  const fresh = result.effectResult.createdInstance;
  assert.equal(fresh.cardId, record.cardId);
  assert.notEqual(fresh.instanceId, record.instance.instanceId);
  assert.deepEqual(caster.hand, zone === 'hand' ? [...hand, fresh] : hand);
  assert.deepEqual(caster.spent, zone === 'spent' ? [...spent, fresh] : spent);
  assert.equal(caster.crystals, priorWallet - 30);
  assert.equal(state.boardActionUsed, true);
  assert.equal(state.pendingDiscard, null);
  assert.deepEqual(state.destructionHistory, history);
  assert.deepEqual(state.creatureDeaths, deaths);
  assert.equal(state.destructionCount, count);
  const entry = state.log.at(-1);
  assert(entry.text.includes(cardsById[record.cardId].name));
  assert.equal(entry.activationCreation.card, fresh);
  assert.deepEqual(entry.activationCreation.destructionReference, record.instance);
  assert.equal(entry.activationCreation.zone, zone);
  assert.equal(executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng }).ok, false);
  assert.equal(caster.crystals, priorWallet - 30);
  return fresh;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Bone Mage spends exactly 30 C once to restore the shared noncombat death after a count reset`, () => {
    const fixture = setup(actor, 29);
    const { state, opposite, caster } = fixture;
    const deceased = occupy(state, battleSpace, opposite, 'card_50', { attack: 90, health: 1, maxHealth: 80 });
    const record = destroyBoardCreature(state, battleSpace, { kind: 'activated-ability', cardId: 'card_202', actor });
    assert.equal(record.instance, deceased.instance);
    assert.equal(resetDestructionCount(state), 1);
    assert.match(executeTerritoryCommand(state, actor, command, cardsById).reason, /Requires 30 crystals/);
    assert.equal(state.boardActionUsed, false);
    caster.crystals = 30;
    const fresh = restore(fixture, record);
    assert.deepEqual(Object.keys(fresh).sort(), ['cardId', 'instanceId']);
    assert.equal(state.destructionCount, 0);
  });

  test(`${actor} Bone Mage grants no card for hand discard and cannot activate without a qualifying death`, () => {
    const { state, caster } = setup(actor, 30);
    const prior = give(caster, 'card_18');
    assert.equal(discardHandCard(state, actor, prior.instanceId), prior);
    assert.match(checkActivatedAbility(state, actor, sourceSpace, cardsById).reason, /no creature has been destroyed/i);
    assert.deepEqual(activatedAbilityOptions(state, actor, sourceSpace, cardsById), []);
    assert.equal(executeTerritoryCommand(state, actor, command, cardsById).ok, false);
    assert.equal(caster.crystals, 30);
    assert.equal(state.boardActionUsed, false);
    assert.deepEqual(caster.spent, [prior]);
  });

  test(`${actor} Bone Mage pays its normal price and automatically disposes of a fresh generated copy when full`, () => {
    const fixture = setup(actor, 30);
    const { state, caster } = fixture;
    occupy(state, battleSpace, actor, 'card_6_1');
    const record = destroyBoardCreature(state, battleSpace, { actor: fixture.opposite, cardId: 'card_465' });
    caster.hand = expandRecipe({ card_19: HAND_LIMIT });
    restore(fixture, record, 'spent');
    assert(!Object.hasOwn(catalog.deckCardsById, record.cardId));
    assert(!catalog.rewardCardIds.includes(record.cardId));
  });

  test(`${actor} Bone Mage restores a legally present reserved creature without adding it to ordinary acquisition`, () => {
    const fixture = setup(actor);
    const { state } = fixture;
    occupy(state, battleSpace, 'rival', 'card_240');
    const record = destroyBoardCreature(state, battleSpace, { actor, cardId: 'card_465' });
    const fresh = restore(fixture, record);
    assert.equal(fresh.cardId, 'card_240');
    assert(!Object.hasOwn(catalog.deckCardsById, fresh.cardId));
    assert(!catalog.rewardCardIds.includes(fresh.cardId));
  });

  test(`${actor} Bone Mage counts a committed hand invader death`, () => {
    const fixture = setup(actor);
    const { state } = fixture;
    const { entrant, combat } = fight(fixture, { invaderId: 'card_18' });
    assert.equal(combat.outcome, 'defended');
    assert.equal(state.destructionHistory.length, 1);
    const [record] = state.destructionHistory;
    assert.equal(record.instance, entrant);
    restore(fixture, record);
  });

  test(`${actor} Bone Mage restores the permanent identity of a defeated temporary form`, () => {
    const fixture = setup(actor);
    const { state } = fixture;
    const { combat, defender } = fight(fixture, { defenderStats: { attack: 12, health: 70, maxHealth: 71 },
      invaderItemId: 'card_261', defenderItemId: 'card_293' });
    assert.equal(combat.fight.defender.cardId, 'card_293_1');
    const [record] = state.destructionHistory;
    assert.equal(record.instance, defender.instance);
    assert.equal(record.cardId, 'card_16');
    restore(fixture, record);
  });

  test(`${actor} Bone Mage uses the shared 1.5× scroll critical without stacking with Frost Scroll`, () => {
    const { combat } = fight(setup(actor), { invaderId: 'card_172', defenderId: 'card_98',
      defenderStats: { attack: 0, health: 90, maxHealth: 90 }, invaderItemId: 'card_277' });
    const strike = combat.fight.strikes.find(event => event.role === 'invader');
    assert.deepEqual([strike.damageType, strike.scrollAttack, strike.scrollCriticalHit, strike.outgoing], ['scroll', 30, true, 45]);
    assert(strike.scrollCriticalAffinity);
  });
}

test('Bone Mage rejects a stale reference after the newer death of another copy with the same definition', () => {
  const { state, actor, caster, opposite } = setup('player', 30);
  occupy(state, 4, opposite, 'card_50');
  occupy(state, 7, opposite, 'card_50');
  destroyBoardCreature(state, 4, { actor, cardId: 'card_465' });
  const expected = previewTerritoryCommand(state, actor, command, cardsById);
  assert(expected.ok);
  destroyBoardCreature(state, 7, { actor, cardId: 'card_465' });
  assert.match(executeTerritoryCommand(state, actor, command, cardsById, { expected }).reason, /changed/);
  assert.equal(caster.crystals, 30);
  assert.equal(state.boardActionUsed, false);
});

test('Bone Mage restores the final simultaneous noncombat death by ascending space order', () => {
  const fixture = setup('player');
  const { state, actor, opposite, caster } = fixture;
  occupy(state, 7, opposite, 'card_50', { health: 1 });
  occupy(state, 4, actor, 'card_16', { health: 1 });
  const spell = give(caster, 'card_465');
  const discard = give(caster, 'card_19');
  Object.assign(state, { phase: PHASES.SPELL, hasRolled: false });
  const cast = commitSpell(state, actor, spell.instanceId, 'area', cardsById, undefined, { discardInstanceIds: [discard.instanceId] });
  assert(cast.ok, cast.reason);
  Object.assign(state, { phase: PHASES.LANDING, hasRolled: true });
  assert.deepEqual(state.destructionHistory.map(record => record.spaceId), [4, 7]);
  restore(fixture, state.destructionHistory[1]);
});

test('Bone Mage restores the defender after simultaneous invader and defender deaths', () => {
  const fixture = setup('player');
  const { state } = fixture;
  const { entrant, defender } = fight(fixture, { invaderId: 'card_95', defenderId: 'card_50', invaderItemId: 'card_279',
    defenderStats: { attack: 15, health: 80, maxHealth: 80 } });
  assert.deepEqual(state.destructionHistory.map(record => record.instance), [entrant, defender.instance]);
  restore(fixture, state.destructionHistory[1]);
});

test('Bone Mage restores the permanent transformation committed just before the defender dies', () => {
  const fixture = setup('player');
  const { state, actor } = fixture;
  occupy(state, 3, actor, 'card_16', undefined, 'Earth');
  const { defender } = fight(fixture, { invaderId: 'card_155', invaderItemId: 'card_253', defenderStats: { health: 12, maxHealth: 45 } });
  const [record] = state.destructionHistory;
  assert.equal(record.instance.instanceId, defender.instance.instanceId);
  assert.equal(record.cardId, 'card_189');
  restore(fixture, record);
});

test('Bone Mage treats combat self-destruction as the newest confirmed death', () => {
  const fixture = setup('player');
  const { state } = fixture;
  const { defender, entrant } = fight(fixture, { invaderId: 'card_18', defenderId: 'card_201',
    defenderStats: { attack: 40, health: 50, maxHealth: 50 } });
  assert.deepEqual(state.destructionHistory.map(record => record.instance), [entrant, defender.instance]);
  restore(fixture, state.destructionHistory[1]);
});

test('Bone Mage copies the original death through a surviving revival and a fresh replacement after it dies', () => {
  const first = setup('player');
  const original = fight(first, { defenderId: 'card_30' });
  assert.equal(first.state.territories[battleSpace].creature.instance.cardId, 'card_18');
  assert.equal(first.state.destructionHistory.length, 1);
  assert.equal(first.state.destructionHistory[0].instance, original.defender.instance);
  restore(first, first.state.destructionHistory[0]);

  const second = setup('player');
  const { combat } = fight(second, { defenderId: 'card_30', invaderItemId: 'card_320' });
  const replacement = combat.record.events.find(event => event.type === 'death_replacement').replacement;
  assert.deepEqual(second.state.destructionHistory.map(record => record.cardId), ['card_30', 'card_18']);
  assert.equal(second.state.destructionHistory[1].instance.instanceId, replacement.instanceId);
  restore(second, second.state.destructionHistory[1]);
});

test('Bone Mage respects activated-ability suppression while Spell Guard does not negate targeted creation for its controller', () => {
  const fixture = setup('player', 30);
  const { state, actor, opposite, caster } = fixture;
  occupy(state, battleSpace, opposite, 'card_50');
  const record = destroyBoardCreature(state, battleSpace, { actor, cardId: 'card_465' });
  applyStatus(state, makeStatus('paralysis', 'card_124', sourceSpace, opposite, state));
  assert.match(executeTerritoryCommand(state, actor, command, cardsById).reason, /Paralysis/i);
  assert.equal(caster.crystals, 30);
  clearStatus(state, 'territory', sourceSpace);
  applyStatus(state, makeStatus('spell-guard', 'card_248', actor, actor, state));
  restore(fixture, record);
  assert.equal(caster.statuses[0].id, 'spell-guard');
});

test('Rival forecasts Bone Mage using only the last public death identity and exact hand capacity', () => {
  const { state, actor, opposite, caster } = setup('rival');
  occupy(state, 4, opposite, 'card_18');
  occupy(state, 7, opposite, 'card_16');
  const earlier = destroyBoardCreature(state, 4, { actor, cardId: 'card_465' });
  const latest = destroyBoardCreature(state, 7, { actor, cardId: 'card_465' });
  const publicState = rivalPublicState(state);
  assert.deepEqual(publicState.lastDestroyedCreature, latest.instance);
  assert(!JSON.stringify(publicState).includes(earlier.instance.instanceId));
  const ability = choice => choice.command?.kind === 'activate';
  const result = pickRival(publicState, 'board', cardsById, ability);
  assert(result);
  assert(Number.isFinite(result.score));
  assert.equal(result.quote.effectResult.createdCardId, latest.cardId);
  caster.hand = expandRecipe({ card_19: HAND_LIMIT });
  const full = pickRival(rivalPublicState(state), 'board', cardsById, ability);
  assert.equal(full.quote.effectResult.creationZone, 'spent');
  assert(full.score < result.score);
});
