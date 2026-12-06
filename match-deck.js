// Match recipes are frozen copies. Dealing and renewal never modify saved progress.
import { validateDeck, DECK_SIZE } from './profile.js';

export const PLAYER_DECK_KEY = 'starter_fire_earth'; // slot read by opening-deal.js for the Player
export const RIVAL_DECK_KEY = 'rival_fixed';

export function describeDeckLegality({ total, valid, issues }) {
  const count = `${total}/${DECK_SIZE}`;
  if (valid) return `${count} — Legal`;
  const size = issues.find(issue => issue.type === 'size');
  if (!size) return `${count} — Illegal`;
  const difference = size.total - size.required;
  const quantity = Math.abs(difference);
  const cards = quantity === 1 ? 'card' : 'cards';
  const reason = difference > 0 ? `${quantity} excess ${cards}` : `${quantity} ${cards} missing`;
  return `${count} — Illegal: ${reason}.`;
}

export function describeDeckIssues(result, cardsById) {
  return result.issues.filter(issue => issue.type !== 'size').map(issue => {
    const name = cardsById?.[issue.cardId]?.name ?? issue.cardId;
    if (issue.type === 'recipe') return 'This deck does not have a card recipe.';
    if (issue.type === 'quantity') return `${name} has an invalid quantity.`;
    if (issue.type === 'unavailable') return `${name} is unavailable for starting decks.`;
    return `${name}: ${issue.inDeck} in the deck, but you own ${issue.owned}.`;
  });
}

/** Pure check of the selected deck. Returns { ok, deck, problems }. */
export function resolveSelectedDeck(profile, deckCardsById) {
  if (profile?.selectedDeckId === null) {
    return { ok: false, deck: null, problems: ['Select a legal deck to start a match.'] };
  }
  const deck = profile?.decks?.[profile?.selectedDeckId];
  if (!deck) return { ok: false, deck: null, problems: ['Your selected deck no longer exists. Choose another deck.'] };
  const result = validateDeck(deck, profile.collection, deckCardsById);
  if (!result.valid) {
    return { ok: false, deck, problems: [describeDeckLegality(result), ...describeDeckIssues(result, deckCardsById)] };
  }
  return { ok: true, deck: Object.freeze({ id: deck.id, name: deck.name, recipe: Object.freeze({ ...deck.cards }) }), problems: [] };
}

/** A stable identity is required across both setup reads. Use the latest legal recipe. */
export function resolveSetupDeck({ profile, persisted }, launch, deckCardsById) {
  if (!profile || profile.profileId !== launch.profileId) {
    return { ok: false, reason: 'The profile changed during setup. Start a new match with the current profile.' };
  }
  if (launch.persisted && !persisted) {
    return { ok: false, reason: 'The saved profile could not be rechecked. Try again when storage is available.' };
  }
  const selection = resolveSelectedDeck(profile, deckCardsById);
  return selection.ok ? { ...selection, rewardProfileId: persisted ? profile.profileId : null } : selection;
}

/**
 * Match-specific deck table: the Player slot holds the selected recipe and the
 * Rival slot is the unchanged fixed deck. Opening deals and draw-pile renewal
 * both rebuild from this complete starting recipe.
 */
export function matchDecks(decksById, playerDeck, deckCardsById) {
  if (!playerDeck) return decksById;
  const { recipe } = playerDeck;
  const result = validateDeck({ cards: recipe }, recipe, deckCardsById);
  if (!result.valid) {
    const problems = [describeDeckLegality(result), ...describeDeckIssues(result, deckCardsById)];
    throw new Error(`Cannot start a match with this deck. ${problems.join(' ')}`);
  }
  return Object.freeze({
    ...decksById,
    [PLAYER_DECK_KEY]: Object.freeze({ id: PLAYER_DECK_KEY, savedDeckId: playerDeck.id, name: playerDeck.name,
      recipe: Object.freeze({ ...recipe }) }),
  });
}
