const DECK_IDS = { player: 'starter_fire_earth', rival: 'rival_fixed' };
const OPENING_HAND_SIZE = 4;
let namespace;
let nextCopy = 0;

/** Allocate fresh copies without consuming any of the game's random samples. */
export function expandRecipe(recipe) {
  namespace ??= Array.from(crypto.getRandomValues(new Uint32Array(4)),
    word => word.toString(16).padStart(8, '0')).join('');
  return Object.entries(recipe).flatMap(([cardId, quantity]) =>
    Array.from({ length: quantity }, () => Object.freeze({ cardId, instanceId: `${namespace}-${++nextCopy}` })));
}

export function buildDrawPile(participantId, decksById, rng = Math.random) {
  const pile = expandRecipe(decksById[DECK_IDS[participantId]].recipe);
  // Fisher–Yates, with a new sample selecting an index in [0, i] each step.
  for (let i = pile.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pile[i], pile[j]] = [pile[j], pile[i]];
  }
  return pile;
}

export function dealOpeningHands(state, decksById, rng = Math.random) {
  for (const participantId of Object.keys(DECK_IDS)) {
    const participant = state.participants[participantId];
    const drawPile = buildDrawPile(participantId, decksById, rng);
    participant.hand = drawPile.splice(-OPENING_HAND_SIZE).reverse();
    participant.drawPile = drawPile;
  }
}
