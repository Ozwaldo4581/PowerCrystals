const ordinaryCreatureRarities = new Set(['Common', 'Uncommon', 'Rare']);
const reservedCreatureNumbers = new Set([29, 41, 240, 241]);

export const GENERAL_CREATURE_POOL_IDS = Object.freeze(Array.from({ length: 248 }, (_, index) => index + 1)
  .filter(number => !reservedCreatureNumbers.has(number)).map(number => `card_${number}`));
export const GENERAL_TRANSFORMATION_SOURCE_IDS = Object.freeze(['card_3', 'card_48', 'card_301', 'card_425']);

const poolIds = new Set(GENERAL_CREATURE_POOL_IDS);
const alternatives = new Map(GENERAL_CREATURE_POOL_IDS.map(id =>
  [id, Object.freeze(GENERAL_CREATURE_POOL_IDS.filter(candidate => candidate !== id))]));
const immutableReadiness = new WeakMap();

/** Check the exact production roster before any of its mutually dependent sources can resolve. */
export function generalCreaturePoolIssue(cardsById) {
  if (!cardsById) return 'The ordinary creature registry is unavailable.';
  if (immutableReadiness.has(cardsById)) return immutableReadiness.get(cardsById);
  const isOrdinaryCreature = card => card?.kind === 'creature' && ordinaryCreatureRarities.has(card.rarity);
  const missing = GENERAL_CREATURE_POOL_IDS.find(id => cardsById[id]?.id !== id || !isOrdinaryCreature(cardsById[id]));
  const extra = Object.keys(cardsById).find(id => isOrdinaryCreature(cardsById[id]) && !poolIds.has(id));
  const issue = missing ? `The general creature pool is missing ${missing}.` :
    extra ? `The general creature pool has an unexpected ordinary creature, ${extra}.` : undefined;
  if (Object.isFrozen(cardsById)) immutableReadiness.set(cardsById, issue);
  return issue;
}

export function assertCompleteGeneralCreaturePool(cardsById) {
  const issue = generalCreaturePoolIssue(cardsById);
  if (issue) throw new Error(issue);
}

export function generalCreatureOutcomes(cardsById, permanentCardId) {
  assertCompleteGeneralCreaturePool(cardsById);
  return alternatives.get(permanentCardId) ?? GENERAL_CREATURE_POOL_IDS;
}

export function sampleCreatureOutcome(outcomes, rng) {
  return outcomes[Math.floor(rng() * outcomes.length)];
}
