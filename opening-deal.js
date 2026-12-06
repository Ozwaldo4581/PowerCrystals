import { nextMatchSequence, opaqueCardSequence } from './match-identities.js';

const DECK_IDS = { player: 'starter_fire_earth', rival: 'rival_fixed' };
export const OPENING_HAND_SIZE = 4;
let namespace;
let nextCopy = 0;
const matchRecipes = new WeakMap();

function copyRecipes(decksById) {
  const decks = Object.fromEntries(Object.values(DECK_IDS).filter(id => decksById[id]?.recipe).map(id =>
    [id, Object.freeze({ recipe: Object.freeze({ ...decksById[id].recipe }) })]));
  return Object.freeze(decks);
}
/** Remember the two original recipes privately for this match's entire lifetime. */
export function startingDecks(state, decksById) {
  if (decksById && !matchRecipes.has(state)) matchRecipes.set(state, copyRecipes(decksById));
  return matchRecipes.get(state);
}

/** Allocate fresh copies without consuming any of the game's random samples. */
export function expandRecipe(recipe, state) {
  return Object.entries(recipe).flatMap(([cardId, quantity]) =>
    Array.from({ length: quantity }, () => createMatchCard(cardId, state)));
}

export function createMatchCard(cardId, state) {
  const sequence = nextMatchSequence(state, 'card');
  if (sequence !== undefined) {
    const id = opaqueCardSequence(sequence, state.identityKey);
    return Object.freeze({ cardId, instanceId: `${state.matchId}:card:${id}` });
  }
  namespace ??= Array.from(crypto.getRandomValues(new Uint32Array(4)),
    word => word.toString(16).padStart(8, '0')).join('');
  return Object.freeze({ cardId, instanceId: `${namespace}-${++nextCopy}` });
}

export function buildDrawPile(participantId, decksById, rng = Math.random, state) {
  const pile = expandRecipe(decksById[DECK_IDS[participantId]].recipe, state);
  // Fisher–Yates, with a new sample selecting an index in [0, i] each step.
  for (let i = pile.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pile[i], pile[j]] = [pile[j], pile[i]];
  }
  return pile;
}

export function dealOpeningHands(state, decksById, rng = Math.random) {
  const decks = startingDecks(state) ?? copyRecipes(decksById);
  const openings = Object.keys(DECK_IDS).map(participantId => {
    const drawPile = buildDrawPile(participantId, decks, rng, state);
    return { participantId, drawPile, hand: drawPile.splice(-OPENING_HAND_SIZE).reverse() };
  });
  matchRecipes.set(state, decks);
  for (const { participantId, hand, drawPile } of openings) {
    Object.assign(state.participants[participantId], { hand, drawPile });
  }
}
