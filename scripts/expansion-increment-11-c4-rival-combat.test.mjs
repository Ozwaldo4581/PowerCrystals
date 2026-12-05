import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { describeMovementCombat } from '../combat.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), { ordinary });
const copy = id => expandRecipe({ [id]: 1 })[0];

function creature(id, stats) {
  const { attack, health, maxHealth } = cards[id];
  return { instance: copy(id), attack, health, maxHealth, ...stats };
}

function occupy(state, owner, id, stats) {
  return Object.assign(state.territories[2], { owner, element: 'Fire', level: 5, creature: creature(id, stats) });
}

function forecast(state, role, invaderCard, invaderStats) {
  const snapshot = rivalPublicState(state);
  const invader = role === 'invader' ? 'rival' : 'player';
  const battle = publicBattle(describeMovementCombat(state, 3, 2, invader, creature(invaderCard, invaderStats), cards));
  const before = structuredClone([snapshot, state, battle]);
  const random = Math.random;
  Math.random = () => assert.fail('A Rival forecast sampled live randomness.');
  try {
    const result = equipmentPlan(snapshot, battle, role, cards);
    assert.deepEqual([snapshot, state, battle], before);
    return result;
  } finally {
    Math.random = random;
  }
}

test('Rival equips Siege Horn when Basilisk makes its target Defensive before the reserved predicate', () => {
  const state = createInitialState();
  state.participants.rival.crystals = 500;
  const horn = copy('card_253');
  state.participants.rival.hand = [horn];
  occupy(state, 'player', 'card_16', { attack: 80, health: 100, maxHealth: 100 });

  const basilisk = forecast(state, 'invader', 'card_155');
  assert.equal(basilisk.instanceId, horn.instanceId);
  assert.equal(forecast(state, 'invader', 'card_132').instanceId, horn.instanceId);
  const mercenary = forecast(state, 'invader', 'card_16');
  assert.ok(basilisk.score > mercenary.score, 'the transformed predicate creates a better outcome than extra physical damage');
});

test('Rival prices the surviving Statue Tome wearer reset even if no Hit effect can occur', () => {
  const state = createInitialState();
  state.participants.rival.crystals = 500;
  const tome = copy('card_249');
  state.participants.rival.hand = [tome];
  const tile = occupy(state, 'rival', 'card_129', { attack: 0, health: 1, maxHealth: 40 });
  tile.status = makeStatus('poison', 'card_416', 2, 'player', state);

  assert.equal(forecast(state, 'defender', 'card_16', { attack: 0 }).instanceId, null,
    'lethal Poison resolves before a surviving wearer can transform');
  delete tile.status;
  assert.equal(forecast(state, 'defender', 'card_16', { attack: 0 }).instanceId, tome.instanceId,
    'the reset alone can make the item worthwhile');
  Object.assign(tile.creature, { attack: 65, health: 75, maxHealth: 95 });
  assert.equal(forecast(state, 'defender', 'card_16', { attack: 0 }).instanceId, null,
    'the Rival prefers to retain the trained wearer and its original combat outcome');
});
