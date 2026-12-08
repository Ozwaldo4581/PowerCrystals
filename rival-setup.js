import { hasTerrainAffinity } from './affinities.js';
import { CONFIG } from './config.js';
import { creatureTerrainReason } from './creature-placement.js';
import { movementRule } from './movement-status.js';
import { OPENING_HAND_SIZE } from './opening-deal.js';
import { eligibleConversionTerritories } from './prematch.js';
import { deriveShareMarket, SHARE_ELEMENTS } from './shares.js';
import { facingElementDestination } from './transportation-spells.js';

// Setup-only preferences in crystal equivalents. Put the guaranteed bonus first on ties.
const TOKEN_ORDER = ['skip', 'fire', 'water', 'earth', 'air', 'd4', 'reroll', ...SHARE_ELEMENTS.map(element => `jump-${element.toLowerCase()}`)];
const WEIGHTS = {
  deployable: 75, affinity: 85, requirement: 120,
  openingDeployable: 120, openingAffinity: 55, openingSecond: 0.75,
  shareBudget: CONFIG.startingCrystals / 2, shareUpside: 3,
};
const OPENING_DRAW_COUNT = OPENING_HAND_SIZE + 1;
const FIRST_ROLL_ENDS = movementRule('normal').results;
const comparableScore = score => Math.round(score * 1e6);

// Probability of at least one eligible copy in a sample from the full recipe.
function openingAvailability(eligible, total) {
  let miss = 1;
  for (let i = 0; i < Math.min(OPENING_DRAW_COUNT, total); i++) {
    miss *= Math.max(0, total - eligible - i) / (total - i);
  }
  return 1 - miss;
}

function deckTerrainPreferences(recipe, cardsById) {
  const copies = Object.entries(recipe).map(([id, quantity]) => [cardsById[id], quantity]);
  const total = copies.reduce((sum, [, quantity]) => sum + quantity, 0);
  const creatures = copies.filter(([card]) => card?.kind === 'creature');
  const count = cards => cards.reduce((sum, [, quantity]) => sum + quantity, 0);
  const ownedTerrains = card => card.summonRequirements?.ownedTerrains ?? [];
  return Object.fromEntries(SHARE_ELEMENTS.map(element => {
    const legal = creatures.filter(([card]) => !creatureTerrainReason(card, element));
    const opening = legal.filter(([card]) => !ownedTerrains(card).length && card.costCrystals <= CONFIG.startingCrystals &&
      (card.summonRequirements?.discardCount ?? 0) < OPENING_DRAW_COUNT);
    const affinity = cards => cards.filter(([card]) => hasTerrainAffinity(card, element));
    const openingScore = WEIGHTS.openingDeployable * openingAvailability(count(opening), total) +
      WEIGHTS.openingAffinity * openingAvailability(count(affinity(opening)), total);
    const requirements = creatures.flatMap(([card, quantity]) => {
      const matches = ownedTerrains(card).filter(terrain => terrain === element).length;
      return matches ? [{ matches, frequency: quantity / total }] : [];
    });
    return [element, { deployable: count(legal) / (total || 1), affinity: count(affinity(legal)) / (total || 1),
      requirements, openingScore }];
  }));
}

function boardScore(territories, counts, preferences) {
  const market = deriveShareMarket({ territories });
  return SHARE_ELEMENTS.reduce((score, element) => {
    const { deployable, affinity, requirements } = preferences[element];
    const count = counts[element];
    const available = count * (WEIGHTS.deployable * deployable + WEIGHTS.affinity * affinity);
    // More land helps ownership prerequisites, with diminishing returns as supply grows.
    const prerequisites = requirements.reduce((sum, { matches, frequency }) =>
      sum + frequency * count / (count + 2 * matches), 0) * WEIGHTS.requirement;
    // Estimate upside from the shares a half-wallet budget could buy in favored elements.
    const shareAccess = Math.floor(WEIGHTS.shareBudget / market[element].price) * WEIGHTS.shareUpside * affinity;
    return score + available + prerequisites + shareAccess;
  }, 0);
}

function openingScore(territories, preferences) {
  const sum = FIRST_ROLL_ENDS.reduce((score, id) => score + (preferences[territories[id]?.element]?.openingScore ?? 0), 0);
  return sum / FIRST_ROLL_ENDS.length;
}

function expectedShuffledOpeningScore(territories, counts, preferences) {
  // A uniform reroll gives each ordinary position these same element probabilities.
  const ordinary = Object.keys(territories).length;
  const expected = SHARE_ELEMENTS.reduce((score, element) => score + counts[element] * preferences[element].openingScore, 0) / ordinary;
  const ordinaryRolls = FIRST_ROLL_ENDS.filter(id => territories[id]).length;
  return expected * ordinaryRolls / FIRST_ROLL_ENDS.length;
}

function extraD4OpeningValue(territories, preferences) {
  const values = FIRST_ROLL_ENDS.map(id => preferences[territories[id]?.element]?.openingScore ?? 0);
  const d4 = values.slice(0, 4);
  let improvement = 0;
  for (const first of values) for (const second of values) for (const third of values) {
    const existing = Math.max(first, second, third);
    improvement += d4.reduce((sum, rolled) => sum + Math.max(0, rolled - existing), 0);
  }
  return improvement / (values.length ** 3 * d4.length);
}

/** Uses only the public setup projection and the acting participant's own immutable recipe. */
export function rankSetupTokens(setup, recipe, cardsById) {
  const { actor, firstParticipant, counts, territories, protectedElement, legalTokens } = setup;
  const preferences = deckTerrainPreferences(recipe, cardsById);
  const openingWeight = firstParticipant === actor ? 1 : WEIGHTS.openingSecond;
  const currentOpening = openingScore(territories, preferences);
  const currentValue = boardScore(territories, counts, preferences) + openingWeight * currentOpening;
  return legalTokens.flatMap(token => {
    const { id, element, bonus, jumpElement } = token;
    if (id === 'skip') return [{ id, score: bonus }];
    if (id === 'd4') return [{ id, score: openingWeight * extraD4OpeningValue(territories, preferences) }];
    if (jumpElement) {
      const destination = facingElementDestination(territories, 0, 'clockwise', jumpElement);
      const jumpOpening = preferences[territories[destination]?.element]?.openingScore ?? 0;
      return [{ id, score: openingWeight * (jumpOpening - currentOpening) }];
    }
    if (id === 'reroll') return [{ id, score: openingWeight *
      (expectedShuffledOpeningScore(territories, counts, preferences) - currentOpening) }];
    const targets = eligibleConversionTerritories(territories, element, protectedElement);
    if (!targets.length) return [];
    const sum = targets.reduce((value, id) => {
      const source = territories[id];
      const after = { ...territories, [id]: { ...source, element } };
      const afterCounts = { ...counts, [source.element]: counts[source.element] - 1, [element]: counts[element] + 1 };
      return value + boardScore(after, afterCounts, preferences) + openingWeight * openingScore(after, preferences) - currentValue;
    }, 0);
    return [{ id, score: sum / targets.length }];
  }).sort((a, b) => comparableScore(b.score) - comparableScore(a.score) || TOKEN_ORDER.indexOf(a.id) - TOKEN_ORDER.indexOf(b.id));
}

export function chooseSetupToken(setup, recipe, cardsById) {
  return rankSetupTokens(setup, recipe, cardsById)[0]?.id ?? null;
}
