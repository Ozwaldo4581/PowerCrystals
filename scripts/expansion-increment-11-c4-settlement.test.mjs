import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { PHASES, acknowledgeCombat, commitEquipment, commitInvasion, completeInvasion, endTurn } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { deriveShareMarket } from '../shares.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const { cardsById } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => name.startsWith('power-crystals-expansion-'))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
});
const spaceId = 9;
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const rng = () => assert.fail('This encounter requires no random samples');
const options = { cardsById, rng };

function place(state, id, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  return Object.assign(state.territories[id], {
    owner, creature: { instance: copy(cardId), attack, health, maxHealth, ...stats },
  });
}

function battle(actor, { invaderId, invaderItem, defenderItem, defenderStats, wallet = 600, status }) {
  const state = createInitialState();
  const defenderId = actor === 'player' ? 'rival' : 'player';
  const invader = state.participants[actor], defender = state.participants[defenderId];
  const landing = { id: 1, visitor: actor, spaceId };
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, hasRolled: true, lastLanding: landing });
  Object.assign(invader, { position: spaceId, crystals: wallet });
  defender.crystals = 600;
  const terrain = invaderId === 'card_155' ? 'Earth' : 'Water';
  Object.assign(place(state, 3, actor, 'card_16'), { element: terrain });
  const tile = Object.assign(place(state, spaceId, defenderId, 'card_94', defenderStats), { element: 'Water', level: 3 });
  const defending = tile.creature.instance;
  if (status) applyStatus(state, makeStatus(status, status === 'sleep' ? 'card_330' : 'card_54', spaceId, defenderId, state));
  applyStatus(state, makeStatus('bounty', 'card_394', actor, actor, state));
  const advancing = copy(invaderId);
  invader.hand.push(advancing);
  assert(commitInvasion(state, actor, landing, advancing.instanceId, cardsById).ok);
  for (const [participant, itemId] of [[invader, invaderItem], [defender, defenderItem]]) {
    const item = itemId && copy(itemId);
    if (item) participant.hand.push(item);
    const result = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, rng);
    assert(result.ok, result.reason);
  }
  return { state, tile, invader, defender, advancing, defending, encounter: state.combatEncounter };
}

function finish({ state, encounter }) {
  const completed = completeInvasion(state, encounter, options);
  assert(completed.ok, completed.reason);
  assert(!completed.awaitingChoice);
  assert.equal(completeInvasion(state, encounter, options).ok, false);
  assert.equal(state.battleHistory.length, 1);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  test(`${actor}'s Basilisk and Siege Horn award Timed Bounty only at the transformed creature's confirmed defeat`, () => {
    const fixture = battle(actor, { invaderId: 'card_155', invaderItem: 'card_253', status: 'terrain-bond' });
    const { state, tile, invader, advancing, defending } = fixture;
    const wallet = invader.crystals;
    const result = finish(fixture);
    const events = result.record.events.filter(event => ['permanent_transformation', 'death_checkpoint', 'timed_bounty'].includes(event.type));
    assert.deepEqual(events.map(event => event.type), ['permanent_transformation', 'death_checkpoint', 'timed_bounty']);
    assert.deepEqual([events[0].instanceId, events[0].clearedStatusId], [defending.instanceId, 'terrain-bond']);
    assert.equal(events[1].defeated.permanentCardId, 'card_189');
    assert.deepEqual([events[2].amount, events[2].instanceId], [200, defending.instanceId]);
    assert.equal(state.destructionCount, 1);
    const [death] = state.destructionHistory;
    assert.deepEqual([death.cardId, death.instance.instanceId, death.source.cardId], ['card_189', defending.instanceId, 'card_253']);
    assert.deepEqual(death.previousStats, { attack: 0, health: 60, maxHealth: 60 });
    assert.equal(invader.crystals, wallet + 200);
    assert.deepEqual([result.outcome, tile.owner, tile.level, tile.creature.instance], ['captured', actor, 3, advancing]);
  });

  test(`${actor}'s Tithe Pike uses a transformed opponent's defeated affinity and grants no Bounty for self-destruction`, () => {
    const fixture = battle(actor, { invaderId: 'card_155', invaderItem: 'card_281', defenderItem: 'card_268' });
    const { state, invader, defending } = fixture;
    const wallet = invader.crystals;
    const before = deriveShareMarket(state);
    const result = finish(fixture);
    const death = result.record.events.find(event => event.type === 'death_checkpoint');
    const pike = result.record.events.find(event => event.effect === 'share-price');
    assert.deepEqual([death.defeated.instanceId, death.defeated.permanentCardId, death.defeated.affinities],
      [defending.instanceId, 'card_189', ['Earth']]);
    assert.equal(pike.element, 'Earth');
    assert.equal(pike.priceAfter, Math.floor(before.Earth.price / 2));
    assert.equal(deriveShareMarket(state).Fire.price, before.Fire.price);
    assert.equal(state.destructionHistory[0].source.cardId, 'card_268');
    assert.equal(result.record.events.filter(event => event.type === 'timed_bounty').length, 0);
    assert.equal(invader.crystals, wallet);
  });

  test(`${actor} owes the settled toll after Statue Tome clears the surviving defender's Sleep`, () => {
    const fixture = battle(actor, { invaderId: 'card_16', defenderItem: 'card_249',
      defenderStats: { health: 70, maxHealth: 70 }, wallet: 40, status: 'sleep' });
    const { state, tile, defender, defending } = fixture;
    assert.equal(landingToll(state, actor, spaceId), 0);
    const result = finish(fixture);
    const expectedToll = landingToll(state, actor, spaceId);
    assert(expectedToll > 0);
    assert.deepEqual([tile.owner, tile.element, tile.level, tile.status], [defender.id, 'Water', 3, undefined]);
    assert.deepEqual(tile.creature, {
      instance: { ...defending, cardId: 'card_52' }, attack: 0, health: 50, maxHealth: 50,
    });
    assert.deepEqual([result.outcome, state.tollObligation.amount, state.tollObligation.creditor], ['retreat', expectedToll, defender.id]);
    assert.equal(state.destructionCount, 0);
    const events = result.record.events.filter(event => ['permanent_transformation', 'settlement', 'landing_toll'].includes(event.type));
    assert.deepEqual(events.map(event => event.type), ['permanent_transformation', 'permanent_transformation', 'settlement', 'landing_toll']);
    assert.deepEqual([events[1].phase, events[1].instanceId, events[1].clearedStatusId], ['after_combat', defending.instanceId, 'sleep']);
    assert.equal(endTurn(state, actor, options).ok, false);
    assert(acknowledgeCombat(state, result));
    assert(!acknowledgeCombat(state, result));
    assert.equal(state.tollObligation.amount, expectedToll);
  });
}
