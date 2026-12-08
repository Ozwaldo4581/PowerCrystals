import { PLAYTEST_RULES_VERSION, usesPlaytestRules } from './config.js';

// Keep the printed source catalog and older checkpoint rules available.
const cardChanges = Object.freeze({
  card_370: { printedText: 'Draw one card, then add a fresh Cantrip to your hand. You can cast Cantrip once per turn.' },
  card_384: { printedText: 'Add two temporary dice to the target player’s bag. Each shows a uniformly random value from 6 to 8. The dice remain until spent.' },
  card_409: { costCrystals: 30 },
  card_410: { name: 'Resonance', printedText: 'Gain 50 C × (1 + the number of qualifying laps you have completed).' },
});

const revisedDefinitions = new WeakMap();

export function matchCardDefinition(state, card) {
  if (!usesPlaytestRules(state) || !Object.hasOwn(cardChanges, card?.id) || usesPlaytestRules(card)) return card;
  if (!revisedDefinitions.has(card)) {
    revisedDefinitions.set(card, Object.freeze({ ...card, ...cardChanges[card.id], rulesVersion: PLAYTEST_RULES_VERSION }));
  }
  return revisedDefinitions.get(card);
}

export function currentCardDefinitions(cardsById) {
  const current = { rulesVersion: PLAYTEST_RULES_VERSION };
  return Object.freeze(Object.fromEntries(Object.entries(cardsById).map(([id, card]) => [id, matchCardDefinition(current, card)])));
}
