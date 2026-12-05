import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { matchDecks, resolveSelectedDeck } from '../match-deck.js';
import { buildDrawPile } from '../opening-deal.js';
import {
  createProfile, grantVictoryReward, initializeProfile, isRewardEligible, loadProfile,
  PROFILE_KEY, REWARD_CARD_COUNT, rollRewardCards, saveDeck, saveProfile, selectDeck,
} from '../profile.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const additions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-a.json'));
const catalog = createPlayableCatalog(fixed, { ordinary: additions });
const { deckCardsById, rewardCardIds, decksById } = catalog;
const original = createProfile(decksById, 0);

test('The runtime keeps the original foundation definitions, recipe objects, and uniform pool order', () => {
  assert.equal(decksById, fixed.decksById);
  assert.deepEqual(catalog.generatedCardIds, []);
  assert.deepEqual(catalog.rivalOnlyCardIds, []);
  const base = Object.keys(fixed.cardsById);
  assert.deepEqual(rewardCardIds.slice(0, base.length), base);
  for (const id of base) assert.equal(catalog.cardsById[id], fixed.cardsById[id]);
  assert.equal(rewardCardIds.length, base.length + additions.length);
  assert.deepEqual(rewardCardIds, Object.keys(deckCardsById));
});

for (const card of additions) {
  test(`${card.id} ${card.name} can be earned, added to a legal 50-card deck, and dealt`, () => {
    const id = card.id;
    const position = rewardCardIds.indexOf(id);
    assert(position >= 0);
    const first = position / rewardCardIds.length;
    const last = (position + 0.999) / rewardCardIds.length;
    const expectPack = Array(REWARD_CARD_COUNT).fill(id);
    assert.deepEqual(rollRewardCards(rewardCardIds, () => first + Number.EPSILON), expectPack);
    assert.deepEqual(rollRewardCards(rewardCardIds, () => last), expectPack);

    const starter = original.decks[original.selectedDeckId];
    const recipe = { ...starter.cards, card_16: starter.cards.card_16 - 1, [id]: 1 };
    const draft = saveDeck(original, { id: 'expansion-deck', name: 'Expansion deck', cards: recipe });
    assert.throws(() => selectDeck(draft, 'expansion-deck', deckCardsById), /not a legal deck/);

    const reward = grantVictoryReward(draft, 'match-new', expectPack, 100);
    assert(reward.granted);
    assert.equal(reward.profile.collection[id], REWARD_CARD_COUNT);
    assert.deepEqual(reward.profile.decks, draft.decks);
    assert.equal(reward.profile.selectedDeckId, draft.selectedDeckId);
    const claimedAgain = grantVictoryReward(reward.profile, 'match-new', [], 101);
    assert(!claimedAgain.granted);
    assert.deepEqual(claimedAgain.cards, expectPack);
    assert.deepEqual(claimedAgain.profile, reward.profile);

    const picked = selectDeck(reward.profile, 'expansion-deck', deckCardsById);
    const selected = resolveSelectedDeck(picked, deckCardsById);
    assert(selected.ok);
    const match = matchDecks(decksById, selected.deck);
    assert.equal(match.starter_fire_earth.recipe[id], 1);
    const pile = buildDrawPile('player', match, () => 0);
    assert.equal(pile.length, 50);
    assert.equal(pile.filter(copy => copy.cardId === id).length, 1);
    assert.equal(match.rival_fixed, fixed.decksById.rival_fixed);
  });
}

test('Profile initialization preserves old storage bytes, and a new reward preserves saved decks and history', () => {
  const originalDeck = original.decks[original.selectedDeckId];
  const saved = saveDeck(original, { ...originalDeck, id: 'legacy-deck', name: 'Existing deck' });
  const selected = selectDeck(saved, 'legacy-deck', deckCardsById);
  const oldReward = grantVictoryReward(selected, 'legacy-win', Array(REWARD_CARD_COUNT).fill('card_16'), 100).profile;
  delete oldReward.audioSettings;
  const originalBytes = JSON.stringify(oldReward);
  const stored = new Map([[PROFILE_KEY, originalBytes]]);
  const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const startup = initializeProfile(decksById, storage);
  assert.equal(startup.status, 'loaded');
  assert.equal(stored.get(PROFILE_KEY), originalBytes);
  assert.equal(startup.profile.selectedDeckId, 'legacy-deck');

  const newCard = additions[0].id;
  const reward = grantVictoryReward(startup.profile, 'expansion-win', Array(REWARD_CARD_COUNT).fill(newCard), 200);
  saveProfile(reward.profile, storage);
  const current = loadProfile(storage).profile;
  assert.deepEqual(current.decks, oldReward.decks);
  assert.deepEqual(current.matchRewards['legacy-win'], oldReward.matchRewards['legacy-win']);
  assert.equal(current.selectedDeckId, oldReward.selectedDeckId);
  assert.deepEqual(current.collection, { ...oldReward.collection, [newCard]: REWARD_CARD_COUNT });
  assert.deepEqual([...stored.keys()], [PROFILE_KEY]);
});

test('Only a completed non-concession Player win earns a pack', () => {
  assert(isRewardEligible({ matchId: 'win', winner: 'player', reason: 'base' }));
  for (const result of [null, { winner: 'player' }, { matchId: 'loss', winner: 'rival' },
    { matchId: 'draw', winner: null }, { matchId: 'concede', winner: 'player', reason: 'concession' }]) {
    assert(!isRewardEligible(result));
  }
});
