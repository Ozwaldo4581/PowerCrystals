import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { matchDecks, resolveSelectedDeck } from '../match-deck.js';
import { buildDrawPile, dealOpeningHands, startingDecks } from '../opening-deal.js';
import {
  createProfile, grantVictoryReward, initializeProfile, isRewardEligible, loadProfile,
  PROFILE_KEY, REWARD_CARD_COUNT, rollRewardCards, saveDeck, saveProfile, selectDeck, setAudioSettings,
} from '../profile.js';
import { createInitialState } from '../state.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const earlierAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-a.json'));
const layeredAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-b.json'));
const directAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-c.json'));
const statusAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-d.json'));
const movementAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-e.json'));
const entryAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-f.json'));
const combatAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-g.json'));
const orderedCombatAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-h.json'));
const defensiveCombatAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-i.json'));
const crossPhaseAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-j.json'));
const equipmentConflictAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-k.json'));
const combatChoiceAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-l.json'));
const temporaryFormAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-m.json'));
const permanentFormAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-n.json'));
const orderedTransformationAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-o.json'));
const defeatReplacementAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-p.json'));
const fixedTransformationAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-q.json'));
const crossZoneAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-r.json'));
const structuralAdditions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-s.json'));
const completionAdditions = (await Promise.all(['t', 'u', 'v'].map(suffix =>
  readJson(`../assets/power-crystals-expansion-${suffix}.json`)))).flatMap(validateExpansionCards);
const rivalOnly = validateRivalOnlyCards(await readJson('../assets/power-crystals-rival-only.json'));
const generated = validateGeneratedCards(await readJson('../assets/power-crystals-generated.json'));
const priorAdditions = [...earlierAdditions, ...layeredAdditions];
const beforeEntry = [...priorAdditions, ...directAdditions, ...statusAdditions, ...movementAdditions];
const beforeCombat = [...beforeEntry, ...entryAdditions];
const beforeOrderedCombat = [...beforeCombat, ...combatAdditions];
const beforeDefensiveCombat = [...beforeOrderedCombat, ...orderedCombatAdditions];
const beforeCrossPhase = [...beforeDefensiveCombat, ...defensiveCombatAdditions];
const beforeEquipmentConflicts = [...beforeCrossPhase, ...crossPhaseAdditions];
const beforeCombatChoices = [...beforeEquipmentConflicts, ...equipmentConflictAdditions];
const beforeTemporaryForms = [...beforeCombatChoices, ...combatChoiceAdditions];
const beforePermanentForms = [...beforeTemporaryForms, ...temporaryFormAdditions];
const beforeOrderedTransformations = [...beforePermanentForms, ...permanentFormAdditions];
const beforeDefeatReplacements = [...beforeOrderedTransformations, ...orderedTransformationAdditions];
const beforeFixedTransformations = [...beforeDefeatReplacements, ...defeatReplacementAdditions];
const beforeCrossZones = [...beforeFixedTransformations, ...fixedTransformationAdditions];
const beforeStructural = [...beforeCrossZones, ...crossZoneAdditions];
const d3Additions = [...beforeStructural, ...structuralAdditions];
const additions = [...d3Additions, ...completionAdditions];
const catalog = createPlayableCatalog(fixed, { ordinary: additions, rivalOnly, generated });
const { deckCardsById, rewardCardIds, decksById } = catalog;
const original = createProfile(decksById, 0);

test('The runtime keeps foundation definitions, fixed recipes, and prior reward order', () => {
  assert.equal(decksById, fixed.decksById);
  assert.deepEqual(catalog.generatedCardIds, ['card_293_1', 'card_23_1', 'card_6_1', 'card_76_1', 'card_229_1']);
  assert.deepEqual(catalog.rivalOnlyCardIds.slice(0, 2), ['card_240', 'card_256']);
  const base = Object.keys(fixed.cardsById);
  assert.deepEqual(rewardCardIds.slice(0, base.length), base);
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeEntry.length), beforeEntry.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeCombat.length), beforeCombat.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeOrderedCombat.length), beforeOrderedCombat.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeDefensiveCombat.length), beforeDefensiveCombat.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeCrossPhase.length), beforeCrossPhase.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeEquipmentConflicts.length), beforeEquipmentConflicts.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeCombatChoices.length), beforeCombatChoices.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeTemporaryForms.length), beforeTemporaryForms.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforePermanentForms.length), beforePermanentForms.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeOrderedTransformations.length), beforeOrderedTransformations.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length, base.length + beforeDefeatReplacements.length), beforeDefeatReplacements.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length + beforeDefeatReplacements.length, base.length + beforeFixedTransformations.length),
    defeatReplacementAdditions.map(({ id }) => id));
  assert.deepEqual(rewardCardIds.slice(base.length + beforeFixedTransformations.length, base.length + beforeCrossZones.length), ['card_14', 'card_475']);
  assert.deepEqual(rewardCardIds.slice(base.length + beforeCrossZones.length, base.length + beforeStructural.length),
    ['card_374', 'card_424', 'card_172', 'card_186', 'card_197']);
  assert.deepEqual(rewardCardIds.slice(base.length + beforeStructural.length, base.length + d3Additions.length),
    ['card_221', 'card_257', 'card_341', 'card_402', 'card_462']);
  assert.deepEqual(rewardCardIds.slice(base.length + d3Additions.length), completionAdditions.map(({ id }) => id));
  for (const id of base) assert.equal(catalog.cardsById[id], fixed.cardsById[id]);
  assert.equal(rewardCardIds.length, base.length + additions.length);
  assert.deepEqual(rewardCardIds, Object.keys(deckCardsById));
});

test('Reed Stalker is a named match form outside both starting decks, collection rewards and ordinary deck construction', () => {
  const id = 'card_293_1';
  const definition = catalog.cardsById[id];
  assert.deepEqual([definition.element, definition.attack, definition.health, definition.maxHealth], ['Neutral', 40, 40, 40]);
  assert.deepEqual(definition.summonRequirements, { ownedTerrains: [], discardCount: 1 });
  assert.equal(definition.rarity, 'Special');
  assert(Object.isFrozen(definition));
  assert(!Object.hasOwn(deckCardsById, id));
  assert(!rewardCardIds.includes(id));
  assert(!Object.hasOwn(decksById.starter_fire_earth.recipe, id));
  assert(!Object.hasOwn(decksById.rival_fixed.recipe, id));
  assert.throws(() => validateExpansionCards({ schemaVersion: 1, cards: [definition] }), /Invalid ordinary expansion definition/);
  assert.throws(() => validateRivalOnlyCards({ schemaVersion: 1, cards: [definition] }), /Invalid Rival-only expansion definition/);
  assert.throws(() => validateGeneratedCards({ schemaVersion: 1, cards: [{ ...definition, rarity: 'Rare' }] }), /Invalid generated expansion definition/);
  assert.throws(() => validateGeneratedCards({ schemaVersion: 1, cards: [catalog.cardsById.card_240] }), /Invalid generated expansion definition/);
  const starter = original.decks[original.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [id]: 1 };
  assert.throws(() => saveDeck(original, { id: 'generated-form', name: 'Generated form', cards }), /invalid card ID card_293_1/);
});

test('Fire Lily is available to an explicit Rival recipe while remaining outside ordinary acquisition', () => {
  const id = 'card_240';
  const definition = catalog.cardsById[id];
  assert.deepEqual(definition.affinities, ['Fire', 'Earth']);
  assert.equal(definition.rarity, 'Special');
  assert.deepEqual(definition.summonRequirements, { ownedTerrains: ['Fire', 'Earth'], discardCount: 0 });
  assert(!Object.hasOwn(deckCardsById, id));
  assert(!rewardCardIds.includes(id));
  assert(!Object.hasOwn(decksById.starter_fire_earth.recipe, id));
  assert(!Object.hasOwn(decksById.rival_fixed.recipe, id));
  assert.throws(() => validateExpansionCards({ schemaVersion: 1, cards: [definition] }), /Invalid ordinary expansion definition/);
  assert.throws(() => validateRivalOnlyCards({ schemaVersion: 1, cards: [orderedCombatAdditions[0]] }), /Invalid Rival-only expansion definition/);

  const recipe = { ...decksById.rival_fixed.recipe, card_16: decksById.rival_fixed.recipe.card_16 - 1, [id]: 1 };
  const explicitDecks = { ...decksById, rival_fixed: { ...decksById.rival_fixed, recipe } };
  const state = createInitialState();
  dealOpeningHands(state, explicitDecks, () => 0.999);
  assert.equal(state.participants.rival.hand.length + state.participants.rival.drawPile.length, 50);
  assert(state.participants.rival.hand.some(copy => copy.cardId === id));
  assert(!state.participants.player.hand.some(copy => copy.cardId === id));
  assert.deepEqual(startingDecks(state).rival_fixed.recipe, recipe);
  assert.equal(buildDrawPile('rival', decksById, () => 0).filter(copy => copy.cardId === id).length, 0);

  const starter = original.decks[original.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [id]: 1 };
  const saved = saveDeck({ ...original, collection: { ...original.collection, [id]: 1 } },
    { id: 'reserved-deck', name: 'Reserved card deck', cards });
  assert.throws(() => selectDeck(saved, 'reserved-deck', deckCardsById), /not a legal deck/);
});

test('Chaos Blade enters matches only through an explicit Rival recipe', () => {
  const id = 'card_256';
  const definition = catalog.cardsById[id];
  assert.deepEqual([definition.itemType, definition.costCrystals, definition.rarity], ['Weapon', 80, 'Special']);
  assert(!Object.hasOwn(deckCardsById, id));
  assert(!rewardCardIds.includes(id));
  assert(!Object.hasOwn(decksById.starter_fire_earth.recipe, id));
  assert(!Object.hasOwn(decksById.rival_fixed.recipe, id));

  const recipe = { ...decksById.rival_fixed.recipe, card_16: decksById.rival_fixed.recipe.card_16 - 1, [id]: 1 };
  const explicit = { ...decksById, rival_fixed: { ...decksById.rival_fixed, recipe } };
  const state = createInitialState();
  dealOpeningHands(state, explicit, () => 0.999);
  assert(state.participants.rival.hand.some(copy => copy.cardId === id));
  assert(!state.participants.player.hand.some(copy => copy.cardId === id));
  assert.deepEqual(startingDecks(state).rival_fixed.recipe, recipe);

  const starter = original.decks[original.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [id]: 1 };
  const draft = saveDeck({ ...original, collection: { ...original.collection, [id]: 1 } },
    { id: 'special-weapon-deck', name: 'Special weapon deck', cards });
  assert.throws(() => selectDeck(draft, 'special-weapon-deck', deckCardsById), /not a legal deck/);
});

test('Dual-affinity runtime definitions keep both printed affinities and deployment requirements', () => {
  const { card_245: lavaSpirit, card_246: stormSpirit, card_247: bronzeFlock } = catalog.cardsById;
  assert.deepEqual(lavaSpirit.affinities, ['Fire', 'Earth']);
  assert.deepEqual(stormSpirit.affinities, ['Water', 'Air']);
  assert.deepEqual(bronzeFlock.affinities, ['Water', 'Air']);
  assert.deepEqual(lavaSpirit.summonRequirements, { ownedTerrains: ['Fire', 'Earth'], discardCount: 0 });
  for (const card of [lavaSpirit, stormSpirit, bronzeFlock]) {
    assert(!Object.hasOwn(card, 'element'));
    assert(Object.isFrozen(card.affinities));
  }
  for (const invalid of [{ ...lavaSpirit, element: 'Fire' }, { ...lavaSpirit, affinities: ['Fire', 'Fire'] },
    { ...lavaSpirit, affinities: ['Neutral', 'Earth'] }]) {
    assert.throws(() => validateExpansionCards({ schemaVersion: 1, cards: [invalid] }), /Invalid creature expansion definition/);
  }
});

test('Source holds and deferred cards stay outside play, and named forms stay outside rewards and saved decks', () => {
  const d3 = createPlayableCatalog(fixed, { ordinary: d3Additions, rivalOnly: rivalOnly.slice(0, 2), generated });
  const starter = original.decks[original.selectedDeckId];
  for (const id of ['card_3', 'card_38', 'card_48', 'card_70', 'card_83',
    'card_301', 'card_425', 'card_438', 'card_482', 'card_29', 'card_41']) {
    assert(!Object.hasOwn(d3.cardsById, id));
    assert(!Object.hasOwn(d3.deckCardsById, id));
    assert(!d3.rewardCardIds.includes(id));
    const profile = { ...original, collection: { ...original.collection, [id]: 1 } };
    const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [id]: 1 };
    const draft = { id: 'held-card-deck', name: 'Held card deck', cards };
    const saved = saveDeck(profile, draft);
    assert.throws(() => selectDeck(saved, draft.id, d3.deckCardsById), /not a legal deck/);
  }
  for (const id of catalog.generatedCardIds) {
    assert(Object.hasOwn(catalog.cardsById, id));
    assert(!Object.hasOwn(deckCardsById, id));
    assert(!rewardCardIds.includes(id));
    assert(!Object.hasOwn(decksById.starter_fire_earth.recipe, id));
    assert(!Object.hasOwn(decksById.rival_fixed.recipe, id));
    const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [id]: 1 };
    assert.throws(() => saveDeck(original, { id: 'generated-form', name: 'Generated form', cards }), new RegExp(`invalid card ID ${id}`));
  }
});

for (const { id, name } of rivalOnly.slice(2)) {
  test(`${name} is available in an explicit Rival recipe outside the reward and saved-deck pools`, () => {
    assert.equal(catalog.cardsById[id].rarity, 'Special');
    assert(!Object.hasOwn(deckCardsById, id));
    assert(!rewardCardIds.includes(id));
    const { starter_fire_earth: starter, rival_fixed: rival } = decksById;
    for (const { recipe } of [starter, rival]) assert(!Object.hasOwn(recipe, id));
    const recipe = { ...rival.recipe, card_16: rival.recipe.card_16 - 1, [id]: 1 };
    const explicit = { ...decksById, rival_fixed: { ...rival, recipe } };
    const state = createInitialState();
    dealOpeningHands(state, explicit, () => 0.999);
    assert.equal(state.participants.rival.hand.filter(copy => copy.cardId === id).length, 1);
    assert(!state.participants.player.hand.some(copy => copy.cardId === id));
    const profile = { ...original, collection: { ...original.collection, [id]: 1 } };
    const cards = { ...starter.recipe, card_16: starter.recipe.card_16 - 1, [id]: 1 };
    const saved = saveDeck(profile, { id: 'reserved-deck', name: 'Reserved card', cards });
    assert.throws(() => selectDeck(saved, 'reserved-deck', deckCardsById), /not a legal deck/);
  });
}

test('Deck Renewal stays unavailable before Increment 4 and retains its extra discard when enabled', () => {
  const deckRenewal = 'card_440';
  const priorCatalog = createPlayableCatalog(fixed, { ordinary: priorAdditions });
  assert(!Object.hasOwn(priorCatalog.cardsById, deckRenewal));
  assert(!Object.hasOwn(priorCatalog.deckCardsById, deckRenewal));
  assert(!priorCatalog.rewardCardIds.includes(deckRenewal));

  const starter = original.decks[original.selectedDeckId];
  const profile = { ...original, collection: { ...original.collection, [deckRenewal]: 1 } };
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [deckRenewal]: 1 };
  const draft = saveDeck(profile, { id: 'renewal-deck', name: 'Renewal deck', cards });
  assert.throws(() => selectDeck(draft, 'renewal-deck', priorCatalog.deckCardsById), /not a legal deck/);
  assert(resolveSelectedDeck(selectDeck(draft, 'renewal-deck', deckCardsById), deckCardsById).ok);
  assert(rewardCardIds.includes(deckRenewal));

  const card = catalog.cardsById[deckRenewal];
  assert.deepEqual(card.spellRequirements, { ownedTerrains: [], discardCount: 1 });
  assert(Object.isFrozen(card.spellRequirements.ownedTerrains));
  for (const spellRequirements of [{ ownedTerrains: [], discardCount: -1 }, { ownedTerrains: ['Neutral'], discardCount: 1 }]) {
    const invalid = { ...card, spellRequirements };
    assert.throws(() => validateExpansionCards({ schemaVersion: 1, cards: [invalid] }), /Invalid spell expansion definition/);
  }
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

test('A saved expansion A deck and reward remain intact after the increment 3 catalog loads', () => {
  const earned = earlierAdditions[0].id;
  const oldCatalog = createPlayableCatalog(fixed, { ordinary: earlierAdditions });
  const profile = grantVictoryReward(original, 'earlier-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 };
  const saved = saveDeck(profile, { id: 'earlier-expansion', name: 'Earlier expansion', cards });
  const selected = selectDeck(saved, 'earlier-expansion', oldCatalog.deckCardsById);
  const originalBytes = JSON.stringify(selected);
  const storage = { getItem: key => key === PROFILE_KEY ? originalBytes : null, setItem: () => assert.fail('Startup rewrote saved profile') };
  const startup = initializeProfile(decksById, storage);
  assert.equal(startup.status, 'loaded');
  assert.deepEqual(startup.profile, selected);
  assert(resolveSelectedDeck(startup.profile, deckCardsById).ok);
  const id = layeredAdditions[0].id;
  const later = grantVictoryReward(startup.profile, 'layered-win', Array(REWARD_CARD_COUNT).fill(id), 200).profile;
  assert.deepEqual(later.collection, { ...selected.collection, [id]: REWARD_CARD_COUNT });
  assert.deepEqual(later.matchRewards['earlier-win'], selected.matchRewards['earlier-win']);
  assert.deepEqual(later.decks, selected.decks);
  assert.equal(later.selectedDeckId, selected.selectedDeckId);
});

test('A saved Increment 3 deck and reward remain intact after Increment 4 loads', () => {
  const earned = layeredAdditions[0].id;
  const priorCatalog = createPlayableCatalog(fixed, { ordinary: priorAdditions });
  const profile = grantVictoryReward(original, 'layered-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 };
  const saved = saveDeck(profile, { id: 'layered-expansion', name: 'Layered expansion', cards });
  const selected = selectDeck(saved, 'layered-expansion', priorCatalog.deckCardsById);
  const originalBytes = JSON.stringify(selected);
  const storage = { getItem: () => originalBytes, setItem: () => assert.fail('Startup rewrote saved profile') };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert(resolveSelectedDeck(startup.profile, deckCardsById).ok);

  const id = directAdditions[0].id;
  const later = grantVictoryReward(startup.profile, 'direct-effects-win', Array(REWARD_CARD_COUNT).fill(id), 200).profile;
  assert.deepEqual(later.collection, { ...selected.collection, [id]: REWARD_CARD_COUNT });
  assert.deepEqual(later.matchRewards['layered-win'], selected.matchRewards['layered-win']);
  assert.equal(later.selectedDeckId, selected.selectedDeckId);
  assert.deepEqual(later.decks, selected.decks);
});

test('An Increment 4 profile and its reward history survive loading Increment 5', () => {
  const directCatalog = createPlayableCatalog(fixed, { ordinary: [...priorAdditions, ...directAdditions] });
  const statusCatalog = createPlayableCatalog(fixed, { ordinary: [...priorAdditions, ...directAdditions, ...statusAdditions] });
  const earned = directAdditions[0].id;
  const profile = grantVictoryReward(original, 'direct-effects-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 };
  const saved = saveDeck(profile, { id: 'direct-effects-deck', name: 'Direct effects deck', cards });
  const selected = selectDeck(saved, 'direct-effects-deck', directCatalog.deckCardsById);
  const storage = { getItem: () => JSON.stringify(selected), setItem: () => assert.fail('Startup rewrote stored profile') };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert(resolveSelectedDeck(startup.profile, statusCatalog.deckCardsById).ok);
  const id = statusAdditions[0].id;
  const later = grantVictoryReward(startup.profile, 'statuses-win', Array(REWARD_CARD_COUNT).fill(id), 200).profile;
  assert.deepEqual(later.decks, selected.decks);
  assert.deepEqual(later.matchRewards['direct-effects-win'], selected.matchRewards['direct-effects-win']);
  assert.equal(later.selectedDeckId, selected.selectedDeckId);
  assert.deepEqual(later.collection, { ...selected.collection, [id]: REWARD_CARD_COUNT });
});

test('An Increment 5 profile retains its selected deck and reward history when Increment 6 loads', () => {
  const statusCatalog = createPlayableCatalog(fixed, { ordinary: [...priorAdditions, ...directAdditions, ...statusAdditions] });
  const earned = statusAdditions[0].id;
  const profile = grantVictoryReward(original, 'statuses-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 };
  const saved = saveDeck(profile, { id: 'statuses-deck', name: 'Status effects deck', cards });
  const selected = selectDeck(saved, 'statuses-deck', statusCatalog.deckCardsById);
  const stored = new Map([[PROFILE_KEY, JSON.stringify(selected)]]);
  const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert(resolveSelectedDeck(startup.profile, deckCardsById).ok);

  const id = 'card_388';
  assert(!statusCatalog.deckCardsById[id]);
  const later = grantVictoryReward(startup.profile, 'movement-win', Array(REWARD_CARD_COUNT).fill(id), 200).profile;
  saveProfile(later, storage);
  const reloaded = loadProfile(storage).profile;
  assert.deepEqual(reloaded.decks, selected.decks);
  assert.equal(reloaded.selectedDeckId, selected.selectedDeckId);
  assert.deepEqual(reloaded.matchRewards['statuses-win'], selected.matchRewards['statuses-win']);
  assert.deepEqual(reloaded.collection, { ...selected.collection, [id]: REWARD_CARD_COUNT });
  assert.deepEqual([...stored.keys()], [PROFILE_KEY]);
});

test('Only a completed non-concession Player win earns a pack', () => {
  assert(isRewardEligible({ matchId: 'win', winner: 'player', reason: 'base' }));
  for (const result of [null, { winner: 'player' }, { matchId: 'loss', winner: 'rival' },
    { matchId: 'draw', winner: null }, { matchId: 'concede', winner: 'player', reason: 'concession' }]) {
    assert(!isRewardEligible(result));
  }
});

test('An Increment 6 selected deck, collection and reward record survive Increment 7', () => {
  const oldCatalog = createPlayableCatalog(fixed, { ordinary: beforeEntry });
  const earned = movementAdditions[0].id;
  const profile = grantVictoryReward(original, 'legacy-movement-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const cards = { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 };
  const deck = { id: 'movement-deck', name: 'Movement deck', cards };
  const selected = selectDeck(saveDeck(profile, deck), deck.id, oldCatalog.deckCardsById);
  const bytes = JSON.stringify(selected);
  const storage = { getItem: key => key === PROFILE_KEY ? bytes : null, setItem: () => assert.fail('Startup rewrote stored profile') };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert.deepEqual(resolveSelectedDeck(startup.profile, deckCardsById), resolveSelectedDeck(selected, oldCatalog.deckCardsById));

  const newId = entryAdditions[0].id;
  assert(!oldCatalog.rewardCardIds.includes(newId));
  const pack = Array(REWARD_CARD_COUNT).fill(newId);
  const next = grantVictoryReward(startup.profile, 'entry-win', pack, 200).profile;
  assert.deepEqual(next.collection, { ...selected.collection, [newId]: REWARD_CARD_COUNT });
  assert.deepEqual(next.decks, selected.decks);
  assert.equal(next.selectedDeckId, selected.selectedDeckId);
  assert.deepEqual(next.matchRewards['legacy-movement-win'], selected.matchRewards['legacy-movement-win']);
  assert.deepEqual(grantVictoryReward(next, 'entry-win', [], 201).cards, pack);
});

test('An Increment 7 selected deck, collection and reward record survive Increment 8', () => {
  const priorCatalog = createPlayableCatalog(fixed, { ordinary: beforeCombat });
  const earned = entryAdditions[0].id;
  const profile = grantVictoryReward(original, 'legacy-entry-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const deck = {
    id: 'entry-deck', name: 'Entry deck',
    cards: { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 },
  };
  const selected = selectDeck(saveDeck(profile, deck), deck.id, priorCatalog.deckCardsById);
  const bytes = JSON.stringify(selected);
  const storage = { getItem: key => key === PROFILE_KEY ? bytes : null, setItem: () => assert.fail('Startup rewrote stored profile') };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert.deepEqual(resolveSelectedDeck(startup.profile, deckCardsById), resolveSelectedDeck(selected, priorCatalog.deckCardsById));

  const newId = combatAdditions[0].id;
  assert(!priorCatalog.rewardCardIds.includes(newId));
  const pack = Array(REWARD_CARD_COUNT).fill(newId);
  const next = grantVictoryReward(startup.profile, 'combat-win', pack, 200).profile;
  assert.deepEqual(next.collection, { ...selected.collection, [newId]: REWARD_CARD_COUNT });
  assert.deepEqual(next.decks, selected.decks);
  assert.equal(next.selectedDeckId, selected.selectedDeckId);
  assert.deepEqual(next.matchRewards['legacy-entry-win'], selected.matchRewards['legacy-entry-win']);
  assert.deepEqual(grantVictoryReward(next, 'combat-win', [], 201).cards, pack);
});

test('An Increment 9 profile with an Increment 8 card retains its selected deck, rewards and collection', () => {
  const priorCatalog = createPlayableCatalog(fixed, { ordinary: beforeOrderedCombat });
  const earned = combatAdditions[0].id;
  const profile = grantVictoryReward(original, 'increment-9-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const deck = { id: 'increment-9-deck', name: 'Combat follow-ups',
    cards: { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 } };
  const selected = selectDeck(saveDeck(profile, deck), deck.id, priorCatalog.deckCardsById);
  const storage = {
    getItem: () => JSON.stringify(selected),
    setItem: () => assert.fail('Startup rewrote stored profile'),
  };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert.deepEqual(resolveSelectedDeck(startup.profile, deckCardsById), resolveSelectedDeck(selected, priorCatalog.deckCardsById));
  const newId = orderedCombatAdditions[0].id;
  assert(!priorCatalog.rewardCardIds.includes(newId));
  const pack = Array(REWARD_CARD_COUNT).fill(newId);
  const next = grantVictoryReward(startup.profile, 'increment-10-win', pack, 200).profile;
  assert.deepEqual(next.collection, { ...selected.collection, [newId]: REWARD_CARD_COUNT });
  assert.deepEqual(next.decks, selected.decks);
  assert.deepEqual(next.matchRewards['increment-9-win'], selected.matchRewards['increment-9-win']);
  assert.equal(next.selectedDeckId, selected.selectedDeckId);
});

test('A B4 profile retains its selected deck, audio settings, collection and rewards when B5 loads', () => {
  const priorCatalog = createPlayableCatalog(fixed, { ordinary: beforeCombatChoices, rivalOnly });
  const earned = 'card_318';
  const withReward = grantVictoryReward(original, 'b4-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = withReward.decks[withReward.selectedDeckId];
  const deck = {
    id: 'b4-deck', name: 'Equipment conflicts',
    cards: { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 },
  };
  const selected = selectDeck(saveDeck(withReward, deck), deck.id, priorCatalog.deckCardsById);
  const stored = setAudioSettings(selected, { master: 0.4, music: 0.3, sfx: 0.5, muted: true });
  const bytes = JSON.stringify(stored);
  const storage = { getItem: key => key === PROFILE_KEY ? bytes : null, setItem: () => assert.fail('Startup rewrote stored profile') };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, stored);
  assert.deepEqual(resolveSelectedDeck(startup.profile, deckCardsById), resolveSelectedDeck(stored, priorCatalog.deckCardsById));

  const pack = Array.from({ length: REWARD_CARD_COUNT }, (_, index) => combatChoiceAdditions[index % 2].id);
  const next = grantVictoryReward(startup.profile, 'b5-win', pack, 200).profile;
  assert.equal(next.collection.card_175, 5);
  assert.equal(next.collection.card_281, 4);
  assert.equal(next.collection[earned], REWARD_CARD_COUNT);
  assert.deepEqual(next.decks, stored.decks);
  assert.equal(next.selectedDeckId, stored.selectedDeckId);
  assert.deepEqual(next.matchRewards['b4-win'], stored.matchRewards['b4-win']);
  assert.deepEqual(next.audioSettings, stored.audioSettings);
});

test('A version 1 C5 profile retains its saved deck and rewards with the C6 ordinary catalog', () => {
  const priorCatalog = createPlayableCatalog(fixed, { ordinary: beforeFixedTransformations, rivalOnly, generated });
  const earned = 'card_295';
  const withReward = grantVictoryReward(original, 'c5-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = withReward.decks[withReward.selectedDeckId];
  const deck = { id: 'c5-deck', name: 'Defeat replacements', cards: { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 } };
  const selected = selectDeck(saveDeck(withReward, deck), deck.id, priorCatalog.deckCardsById);
  const bytes = JSON.stringify(selected);
  const storage = { getItem: key => key === PROFILE_KEY ? bytes : null, setItem: () => assert.fail('Startup rewrote stored profile') };
  const startup = initializeProfile(decksById, storage);
  assert.deepEqual(startup.profile, selected);
  assert.deepEqual(resolveSelectedDeck(startup.profile, deckCardsById), resolveSelectedDeck(selected, priorCatalog.deckCardsById));
  assert.deepEqual(rewardCardIds.slice(0, priorCatalog.rewardCardIds.length), priorCatalog.rewardCardIds);

  const pack = Array.from({ length: REWARD_CARD_COUNT }, (_, index) => fixedTransformationAdditions[index % 2].id);
  const next = grantVictoryReward(startup.profile, 'c6-win', pack, 200).profile;
  assert.equal(next.collection.card_14, 5);
  assert.equal(next.collection.card_475, 4);
  assert.equal(next.collection[earned], REWARD_CARD_COUNT);
  assert.deepEqual(next.decks, selected.decks);
  assert.equal(next.selectedDeckId, selected.selectedDeckId);
  assert.deepEqual(next.matchRewards['c5-win'], selected.matchRewards['c5-win']);
});

test('Increment 12 preserves a C6 profile and adds all five ordinary definitions to its reward pool', () => {
  const mergedCatalog = createPlayableCatalog(fixed, { ordinary: beforeCrossZones, rivalOnly: rivalOnly.slice(0, 1), generated });
  const earned = 'card_475';
  const profile = grantVictoryReward(original, 'c6-existing-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const deck = { id: 'c6-existing-deck', name: 'Wall Shape deck', cards: {
    ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1,
  } };
  const stored = setAudioSettings(selectDeck(saveDeck(profile, deck), deck.id, mergedCatalog.deckCardsById),
    { master: 0.4, music: 0.3, sfx: 0.5, muted: true });
  const storage = { getItem: key => key === PROFILE_KEY ? JSON.stringify(stored) : null,
    setItem: () => assert.fail('Loading Increment 12 rewrote a version 1 profile') };
  const { profile: loaded } = initializeProfile(decksById, storage);
  assert.deepEqual(loaded, stored);
  assert.deepEqual(resolveSelectedDeck(loaded, deckCardsById), resolveSelectedDeck(stored, mergedCatalog.deckCardsById));
  assert.deepEqual(rewardCardIds.slice(0, mergedCatalog.rewardCardIds.length), mergedCatalog.rewardCardIds);
  const pack = crossZoneAdditions.map(({ id }) => {
    const index = rewardCardIds.indexOf(id);
    assert(index >= 0);
    return rollRewardCards(rewardCardIds, () => (index + 0.5) / rewardCardIds.length);
  });
  for (const [index, rewards] of pack.entries()) {
    assert.deepEqual(rewards, Array(REWARD_CARD_COUNT).fill(crossZoneAdditions[index].id));
  }
});

test('D3 preserves version 1 D1–D2 decks and rewards and appends the five ordinary definitions', () => {
  const mergedCatalog = createPlayableCatalog(fixed, { ordinary: beforeStructural, rivalOnly, generated });
  const earned = 'card_374';
  const profile = grantVictoryReward(original, 'd2-win', Array(REWARD_CARD_COUNT).fill(earned), 100).profile;
  const starter = profile.decks[profile.selectedDeckId];
  const deck = { id: 'd2-deck', name: 'Foretell deck', cards: { ...starter.cards, card_16: starter.cards.card_16 - 1, [earned]: 1 } };
  const stored = setAudioSettings(selectDeck(saveDeck(profile, deck), deck.id, mergedCatalog.deckCardsById),
    { master: 0.4, music: 0.3, sfx: 0.5, muted: true });
  const bytes = JSON.stringify(stored);
  const storage = { getItem: key => key === PROFILE_KEY ? bytes : null, setItem: () => assert.fail('D3 rewrote the stored profile') };
  const { profile: loaded } = initializeProfile(decksById, storage);
  assert.deepEqual(loaded, stored);
  assert.deepEqual(resolveSelectedDeck(loaded, deckCardsById), resolveSelectedDeck(stored, mergedCatalog.deckCardsById));
  assert.deepEqual(rewardCardIds.slice(0, mergedCatalog.rewardCardIds.length), mergedCatalog.rewardCardIds);
  for (const { id } of structuralAdditions) {
    assert(!Object.hasOwn(mergedCatalog.cardsById, id));
    const fraction = (rewardCardIds.indexOf(id) + 0.5) / rewardCardIds.length;
    assert.deepEqual(rollRewardCards(rewardCardIds, () => fraction), Array(REWARD_CARD_COUNT).fill(id));
  }
});
