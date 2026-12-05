// Turns the profile's selected saved deck into the Player's match deck.
// The returned recipe is a frozen, match-specific copy: dealing, drawing,
// discarding and renewal never touch profile.collection or profile.decks.
import { validateDeck, DECK_SIZE } from './profile.js';

export const PLAYER_DECK_KEY = 'starter_fire_earth'; // slot read by opening-deal.js for the Player
export const RIVAL_DECK_KEY = 'rival_fixed';

/** Pure check of the selected deck. Returns { ok, deck, problems }. */
export function resolveSelectedDeck(profile, cardsById) {
  const deck = profile?.decks?.[profile?.selectedDeckId];
  if (!deck) return { ok: false, deck: null, problems: ['Your selected deck no longer exists. Choose another deck.'] };
  const problems = [];
  const result = validateDeck(deck, profile.collection);
  for (const issue of result.issues) {
    if (issue.type === 'size') problems.push(`It has ${issue.total} cards; a match deck needs exactly ${DECK_SIZE}.`);
    else problems.push(`${cardsById[issue.cardId]?.name ?? issue.cardId}: ${issue.inDeck} in the deck, but you own ${issue.owned}.`);
  }
  for (const cardId of Object.keys(deck.cards)) {
    if (!cardsById[cardId]) problems.push(`${cardId} is not a card in this version of the game.`);
  }
  if (problems.length) return { ok: false, deck, problems };
  return { ok: true, deck: Object.freeze({ id: deck.id, name: deck.name, recipe: Object.freeze({ ...deck.cards }) }), problems };
}

/**
 * Match-specific deck table: the Player slot holds the selected recipe and the
 * Rival slot is the unchanged fixed deck. Opening deals and draw-pile renewal
 * both rebuild from this complete starting recipe.
 */
export function matchDecks(decksById, playerDeck) {
  if (!playerDeck) return decksById;
  return Object.freeze({
    ...decksById,
    [PLAYER_DECK_KEY]: Object.freeze({ id: PLAYER_DECK_KEY, savedDeckId: playerDeck.id, name: playerDeck.name,
      recipe: Object.freeze({ ...playerDeck.recipe }) }),
  });
}
