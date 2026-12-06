import { createDeckId, saveDeck, STARTER_DECK_ID, validateDeck, validateProfile } from './profile.js';
import { describeDeckIssues } from './match-deck.js';

export const DECK_NAME_MAX = 40;

/** Save a draft, allowing legacy issues to stay visible while the player repairs them. */
export function saveDeckDraft(profile, deck, deckCardsById) {
  const previous = profile.decks[deck.id];
  const result = validateDeck(deck, profile.collection, deckCardsById);
  const changes = result.issues.filter(issue =>
    (issue.type === 'copies' || issue.type === 'unavailable') &&
    deck.cards[issue.cardId] > (previous?.cards[issue.cardId] ?? 0));
  if (changes.length) throw new Error(describeDeckIssues({ issues: changes }, deckCardsById).join(' '));
  const saved = saveDeck(profile, { ...previous, ...deck });
  if (saved.selectedDeckId === deck.id && !result.valid) saved.selectedDeckId = null;
  return saved;
}

/** Copy only the recipe and derive a name distinct from all existing saved names. */
export function copyDeck(profile, deckId) {
  if (!Object.hasOwn(profile.decks, deckId)) throw new Error('This deck no longer exists.');
  const original = profile.decks[deckId];
  const names = new Set(Object.values(profile.decks).map(deck => deck.name.toLowerCase()));
  let index = 1;
  let name;
  do {
    const suffix = index === 1 ? ' (Copy)' : ` (Copy ${index})`;
    name = `${original.name.slice(0, DECK_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    index++;
  } while (names.has(name.toLowerCase()));

  const id = createDeckId(profile);
  return { profile: saveDeck(profile, { id, name, cards: original.cards }), id };
}

export function deleteDeck(profile, deckId) {
  if (!Object.hasOwn(profile.decks, deckId)) throw new Error('This deck no longer exists.');
  if (deckId === STARTER_DECK_ID) throw new Error('Keep the Starter Deck in your saved decks.');
  const decks = { ...profile.decks };
  delete decks[deckId];
  return validateProfile({ ...profile, decks, selectedDeckId: profile.selectedDeckId === deckId ? null : profile.selectedDeckId });
}
