import { RULES_PROFILE } from './config.js';

const EXPECTED = {
  starter_fire_earth: { ids: 26, total: 50, creature: 28, item: 9, spell: 13 },
  rival_fixed: { ids: 18, total: 50, creature: 36, item: 6, spell: 8 },
};
// Independently checked against the supplied recipes, grouped by copy count.
// These are validation expectations only; displayed quantities come from the JSON.
const APPROVED_COPIES = {
  starter_fire_earth: {
    1: [274, 384],
    2: [16, 18, 19, 50, 72, 79, 91, 94, 96, 158, 161, 183, 189, 193, 261, 286, 288, 289, 347, 349, 389, 392, 409, 410],
  },
  rival_fixed: {
    2: [94, 108, 183, 195, 286, 289, 308, 384, 409, 410, 453],
    4: [16, 18, 19, 96, 112, 161, 238],
  },
};
const KINDS = ['creature', 'item', 'spell'];
const nonnegativeInteger = (value) => Number.isInteger(value) && value >= 0;
const TERRAIN_ELEMENTS = ['Fire', 'Water', 'Earth', 'Air'];

function validSummonRequirements(requirements) {
  if (requirements === undefined) return true;
  return Boolean(requirements && typeof requirements === 'object' && !Array.isArray(requirements) &&
    Object.keys(requirements).every(key => key === 'ownedTerrains' || key === 'discardCount') &&
    (!Object.hasOwn(requirements, 'discardCount') || nonnegativeInteger(requirements.discardCount)) &&
    (!Object.hasOwn(requirements, 'ownedTerrains') || (Array.isArray(requirements.ownedTerrains) &&
      requirements.ownedTerrains.every(element => TERRAIN_ELEMENTS.includes(element)))));
}

function freezeTree(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeTree);
    Object.freeze(value);
  }
  return value;
}

export function validateFixedDecks(source) {
  if (source?.rulesProfile !== RULES_PROFILE || !Array.isArray(source.cards) || !Array.isArray(source.decks)) {
    throw new Error('Invalid fixed-deck source or rules profile.');
  }
  const problems = [];
  const cardsById = Object.create(null);
  const catalogCounts = { creature: 0, item: 0, spell: 0 };
  for (const card of source.cards) {
    const id = card?.id;
    if (typeof id !== 'string' || !/^card_\d+$/.test(id) || Object.hasOwn(cardsById, id)) {
      problems.push(`${id}: invalid or duplicate card ID.`);
      continue;
    }
    if (!KINDS.includes(card.kind)) {
      problems.push(`${id}: invalid card kind ${card.kind}.`);
      continue;
    }
    const isText = (value) => typeof value === 'string';
    const isTextArray = (value) => Array.isArray(value) && value.every(isText);
    if (![card.name, card.rarity, card.printedText].every(isText) || !nonnegativeInteger(card.costCrystals) ||
      (card.kind === 'creature' && (!isText(card.element) || ![card.attack, card.health, card.maxHealth].every(nonnegativeInteger) ||
        !isTextArray(card.forbiddenTerrains) || !isTextArray(card.forbiddenEquipment) || !validSummonRequirements(card.summonRequirements))) ||
      (card.kind === 'item' && !isText(card.itemType)) || (card.kind === 'spell' && !isText(card.spellType))) {
      problems.push(`${id}: invalid or missing definition fields.`);
    }
    cardsById[id] = structuredClone(card);
    catalogCounts[card.kind]++;
  }
  if (Object.keys(cardsById).length !== 32 || catalogCounts.creature !== 18 || catalogCounts.item !== 6 || catalogCounts.spell !== 8) {
    problems.push(`Catalog: expected 32 cards (18 creatures, 6 items, 8 spells); got ${Object.keys(cardsById).length} (${KINDS.map(kind => catalogCounts[kind]).join('/')}).`);
  }

  const decksById = Object.create(null);
  for (const deck of source.decks) {
    const id = deck?.id;
    if (!Object.hasOwn(EXPECTED, id) || Object.hasOwn(decksById, id)) {
      problems.push(`${id}: unexpected or duplicate recipe ID.`);
      continue;
    }
    if (typeof deck.name !== 'string' || !deck.recipe || typeof deck.recipe !== 'object' || Array.isArray(deck.recipe)) {
      problems.push(`${id}: invalid deck record.`);
      continue;
    }
    // Copy the source recipe verbatim; neither totals nor UI generate quantities.
    const recipe = { ...deck.recipe };
    const counts = { ids: Object.keys(recipe).length, total: 0, creature: 0, item: 0, spell: 0 };
    const approved = new Map(Object.entries(APPROVED_COPIES[id]).flatMap(([copies, ids]) =>
      ids.map(number => [`card_${number}`, Number(copies)])));
    for (const cardId of new Set([...approved.keys(), ...Object.keys(recipe)])) {
      const supplied = approved.get(cardId);
      const copies = Object.hasOwn(recipe, cardId) ? recipe[cardId] : undefined;
      if (copies !== supplied) problems.push(`${id} / ${cardId}: expected ${supplied ?? 'no entry'}, got ${copies ?? 'no entry'}.`);
      if (copies === undefined) continue;
      const card = cardsById[cardId];
      if (!card) problems.push(`${id} / ${cardId}: no matching definition.`);
      if (!Number.isInteger(copies) || copies < 1 || copies > 4) {
        problems.push(`${id} / ${cardId}: quantity ${copies} is not an integer from 1 to 4.`);
        continue;
      }
      counts.total += copies;
      if (card) counts[card.kind] += copies;
    }
    for (const [key, expected] of Object.entries(EXPECTED[id])) {
      if (counts[key] !== expected) problems.push(`${id} / ${key}: expected ${expected}, got ${counts[key]}.`);
    }
    decksById[id] = { id, name: deck.name, recipe, counts };
  }
  for (const id of Object.keys(EXPECTED)) if (!Object.hasOwn(decksById, id)) problems.push(`${id}: missing fixed recipe.`);
  if (problems.length) throw new Error(problems.join('\n'));
  return freezeTree({ cardsById, decksById, catalogCounts });
}

let pending;
export function loadFixedDecks() {
  pending ??= fetch(new URL('./Power_Crystals_Fixed_Decks.json', import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error(`Could not open the fixed-deck reference (HTTP ${response.status}).`);
      return response.json();
    })
    .then(validateFixedDecks)
    .catch((error) => { pending = undefined; throw error; });
  return pending;
}
