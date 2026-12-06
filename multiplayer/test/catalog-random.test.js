import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadPlayableCatalog } from '../../playable-catalog.js';
import { catalog, createRoomDecks, validateRoomRecipe } from '../catalog.js';
import { createMatchRandomness } from '../random.js';

test('the bundled catalogue is identical to the production browser catalogue', async t => {
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(url)));
  assert.deepEqual(catalog, await loadPlayableCatalog());
  assert.equal(Object.keys(catalog.cardsById).length, 487);
  assert.equal(Object.keys(catalog.deckCardsById).length, 471);
});

test('PvP validates starting eligibility and size using the shared deck rules', () => {
  const { starter_fire_earth: starter, rival_fixed: fixedRival } = catalog.decksById;
  const recipe = { ...starter.recipe };
  const decks = createRoomDecks(recipe, fixedRival.recipe);
  recipe.card_16 = 1;
  assert.deepEqual(decks.starter_fire_earth.recipe, starter.recipe);
  assert.equal(validateRoomRecipe(recipe).valid, false);
  assert.equal(validateRoomRecipe({ card_16: 50 }).valid, true);
  for (const id of [...catalog.rivalOnlyCardIds, ...catalog.generatedCardIds, 'card_unknown']) {
    assert.equal(validateRoomRecipe({ [id]: 50 }).valid, false);
  }
  assert.equal(validateRoomRecipe({ card_16: '50' }).valid, false);
  assert.equal(validateRoomRecipe({ card_16: 49.5, card_18: 0.5 }).valid, false);
});

test('match streams resume the ChaCha20 word sequence independently', () => {
  const checkpoint = {
    game: { key: Array(8).fill(0), offset: 0 },
    shuffle: { key: Array(8).fill(1), offset: 0 },
    setup: { key: Array(8).fill(2), offset: 0 },
  };
  const live = createMatchRandomness(checkpoint);
  const word = rng => rng() * 2 ** 32;
  // First 16 bytes for counter 0, zero key and zero nonce, as little-endian words.
  assert.deepEqual(Array.from({ length: 4 }, () => word(live.rng)), [0xade0b876, 0x903df1a0, 0xe56a5d40, 0x28bd8653]);
  assert.equal(live.checkpoint().shuffle.offset, 0);
  assert.equal(live.checkpoint().setup.offset, 0);
  assert.notEqual(live.shuffleRng(), live.setupRng());
  const restored = createMatchRandomness(JSON.parse(JSON.stringify(live.checkpoint())));
  for (const stream of ['rng', 'shuffleRng', 'setupRng']) {
    assert.deepEqual(Array.from({ length: 35 }, live[stream]), Array.from({ length: 35 }, restored[stream]));
  }
  assert.deepEqual(live.checkpoint(), restored.checkpoint());
  assert.equal(checkpoint.game.offset, 0);
});
