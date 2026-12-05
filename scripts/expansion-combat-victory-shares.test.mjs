import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { applyCombatShareGrants } from '../combat-victory-shares.js';
import { deriveEconomy } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { commitEquipment, commitInvasion, completeInvasion, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const expansionFiles = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name));
const cardsById = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', ...expansionFiles.map(file => `../assets/${file}`)]
  .flatMap(path => read(path).cards.map(card => [card.id, card])));
const spaceId = 2;
const enemyOf = actor => actor === 'player' ? 'rival' : 'player';
const newCard = id => expandRecipe({ [id]: 1 })[0];
const rejectRandomness = () => { throw new Error('Share grants are deterministic.'); };

function startFight({ winner, defending = false, terrain = 'Fire', guard = true, coin = true, hardy = false, revenge = false }) {
  const actor = defending ? enemyOf(winner) : winner;
  const enemy = enemyOf(actor);
  const winnerCard = guard ? 'card_47' : 'card_16';
  const invaderCard = defending ? 'card_18' : winnerCard;
  const defenderCard = defending ? winnerCard : revenge ? 'card_201' : 'card_18';
  const state = createInitialState();
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, lastLanding: landing });
  state.participants[actor].position = spaceId;
  for (const participant of Object.values(state.participants)) {
    participant.crystals = 1200;
    participant.shares[terrain in participant.shares ? terrain : 'Fire'] = 3;
  }
  const invadingCard = newCard(invaderCard);
  state.participants[actor].hand.push(invadingCard);
  const { attack, health, maxHealth } = cardsById[defenderCard];
  Object.assign(state.territories[spaceId], { owner: enemy, element: terrain,
    creature: { instance: newCard(defenderCard), attack, health: hardy ? 100 : health, maxHealth: hardy ? 100 : maxHealth } });
  const item = coin && newCard('card_263');
  if (item) state.participants[winner].hand.push(item);
  const invasion = commitInvasion(state, actor, landing, invadingCard.instanceId, cardsById);
  assert(invasion.ok, invasion.reason);
  return { state, actor, enemy, item };
}

function fight(options) {
  const { winner } = options;
  const { state, actor, enemy, item } = startFight(options);
  for (const participant of [actor, enemy]) {
    const equipment = winner === participant ? item : null;
    const chosen = commitEquipment(state, participant, state.equipmentDecision, equipment?.instanceId ?? null, cardsById, rejectRandomness);
    assert(chosen.ok, chosen.reason);
  }
  const encounter = state.combatEncounter;
  const completed = completeInvasion(state, encounter, { cardsById, rng: rejectRandomness });
  assert(completed.ok, completed.reason);
  assert.equal(completeInvasion(state, encounter, { cardsById, rng: rejectRandomness }).ok, false);
  return { state, result: state.combatResult };
}

for (const actor of ['player', 'rival']) {
  const enemy = enemyOf(actor);

  test(`${actor} Crystal Guard earns the territory's shares on an invasion victory`, () => {
    const { state, result } = fight({ winner: actor, coin: false, terrain: 'Air' });
    assert.equal(result.outcome, 'captured');
    assert.equal(state.participants[actor].shares.Air, 8);
    assert.equal(state.participants[enemy].shares.Air, 3);
    const rewards = result.record.events.filter(event => event.effect === 'share-grant');
    assert.deepEqual(rewards.map(({ sourceCardId, element, amount }) => [sourceCardId, element, amount]), [['card_47', 'Air', 5]]);
    assert(state.log.some(({ text }) => text.includes('Crystal Guard earned its controller 5 Air shares')));
    assert.equal(deriveEconomy(state).participants[actor].shareValue, deriveEconomy(state).market.Air.price * 8);
  });

  test(`${actor} Victory Coin grants shares independently on a defensive victory`, () => {
    const { state, result } = fight({ winner: actor, defending: true, guard: false, terrain: 'Water' });
    assert.equal(result.outcome, 'defended');
    assert.equal(state.participants[actor].shares.Water, 13);
    assert.equal(state.participants[enemy].shares.Water, 3);
    const rewards = result.record.events.filter(event => event.effect === 'share-grant');
    assert.deepEqual(rewards.map(({ sourceCardId, role, amount }) => [sourceCardId, role, amount]), [['card_263', 'defender', 10]]);
    assert(state.participants[actor].spent.some(({ cardId }) => cardId === 'card_263'));
  });

  test(`${actor} Crystal Guard awards shares before its Victory Coin`, () => {
    const { state, result } = fight({ winner: actor });
    assert.equal(state.participants[actor].shares.Fire, 18);
    assert.deepEqual(result.record.events.filter(event => event.effect === 'share-grant').map(event => event.sourceCardId),
      ['card_47', 'card_263']);
  });

  test(`${actor} share sources skip Neutral or multi-element territory and retreat`, () => {
    for (const terrain of ['Neutral', 'Multi']) {
      const { state, result } = fight({ winner: actor, terrain });
      assert.equal(result.outcome, 'captured');
      assert.equal(state.participants[actor].shares.Fire, 3);
      assert(!result.record.events.some(event => event.effect === 'share-grant'));
    }
    const { state, result } = fight({ winner: actor, hardy: true });
    assert.equal(result.outcome, 'retreat');
    assert.equal(state.participants[actor].shares.Fire, 3);
    assert(!result.record.events.some(event => event.effect === 'share-grant'));
  });

  test(`${actor} share sources skip mutual destruction caused by the opponent's defeat effect`, () => {
    const { state, result } = fight({ winner: actor, revenge: true });
    assert.equal(result.outcome, 'vacant');
    assert.equal(state.participants[actor].shares.Fire, 3);
    assert(!result.record.events.some(event => event.effect === 'share-grant'));
  });
}

test('combat share projection preserves the live standings and applies both participants in order', () => {
  const { participants } = createInitialState();
  const before = structuredClone(participants);
  const result = applyCombatShareGrants(participants, [
    { controller: 'rival', element: 'Earth', amount: 5 },
    { controller: 'player', element: 'Water', amount: 10 },
    { controller: 'rival', element: 'Earth', amount: 10 },
  ]);
  assert.deepEqual(participants, before);
  assert.equal(result.rival.shares.Earth, 15);
  assert.equal(result.player.shares.Water, 10);
  assert.equal(result.rival.crystals, participants.rival.crystals);
});

test('Rival values Victory Coin only where the projected victory earns shares', () => {
  for (const terrain of ['Fire', 'Neutral']) {
    const { state, item } = startFight({ winner: 'rival', guard: false, terrain });
    const before = structuredClone(state);
    const publicState = rivalPublicState(state);
    const { battle, role } = publicState.equipmentDecision;
    assert.equal(equipmentPlan(publicState, battle, role, cardsById).instanceId,
      terrain === 'Fire' ? item.instanceId : null);
    assert.deepEqual(state, before);
  }
});
