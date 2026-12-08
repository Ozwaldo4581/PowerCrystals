import { loadFixedDecks } from './fixed-decks.js';
import { assertCompleteGeneralCreaturePool, GENERAL_TRANSFORMATION_SOURCE_IDS } from './general-creature-pool.js';

const ordinaryRarities = ['Common', 'Uncommon', 'Rare'];
export const CARD_RARITY_ORDER = Object.freeze([...ordinaryRarities, 'Special']);
const ordinaryElements = ['Fire', 'Water', 'Earth', 'Air'];
const creatureElements = ['Neutral', ...ordinaryElements];
const equipmentTypes = ['Weapon', 'Armor', 'Tool', 'Scroll'];
const spellTypes = ['Single-target instant', 'Single-target status', 'Multi-target instant', 'Multi-target status'];
const nonnegativeInteger = (number) => Number.isInteger(number) && number >= 0;
const listOf = (values, supported) => Array.isArray(values) && values.every(value => supported.includes(value));
const validRequirements = (requirements) => requirements === undefined || Boolean(requirements && !Array.isArray(requirements) &&
  listOf(requirements.ownedTerrains, ordinaryElements) && nonnegativeInteger(requirements.discardCount));

function validCreatureDefinition(card) {
  const { affinities } = card;
  const validAffinities = Object.hasOwn(card, 'affinities')
    ? !Object.hasOwn(card, 'element') && listOf(affinities, ordinaryElements) && affinities.length === 2 && affinities[0] !== affinities[1]
    : creatureElements.includes(card.element);
  return validAffinities && validRequirements(card.summonRequirements) && [card.attack, card.health, card.maxHealth].every(nonnegativeInteger) &&
    card.health <= card.maxHealth && listOf(card.forbiddenTerrains, ordinaryElements) &&
    listOf(card.forbiddenEquipment, equipmentTypes);
}

function validateCardAsset(source, availability, rarities, idPattern = /^card_\d+$/) {
  if (source?.schemaVersion !== 1 || !Array.isArray(source.cards)) throw new Error('Invalid expansion catalog.');
  for (const card of source.cards) {
    if (typeof card?.id !== 'string' || !idPattern.test(card.id) ||
      typeof card.name !== 'string' || !card.name || typeof card.printedText !== 'string' ||
      !nonnegativeInteger(card.costCrystals) || !rarities.includes(card.rarity)) {
      throw new Error(`Invalid ${availability} expansion definition: ${card?.id}.`);
    }
    const valid = card.kind === 'creature' ? validCreatureDefinition(card) :
      card.kind === 'item' ? equipmentTypes.includes(card.itemType) :
        card.kind === 'spell' && spellTypes.includes(card.spellType) && validRequirements(card.spellRequirements);
    if (!valid) throw new Error(`Invalid ${card.kind} expansion definition: ${card.id}.`);
  }
  return source.cards;
}

export const validateExpansionCards = source => validateCardAsset(source, 'ordinary', ordinaryRarities);
export const validateRivalOnlyCards = source => validateCardAsset(source, 'Rival-only', ['Special']);
export const validateGeneratedCards = source => validateCardAsset(source, 'generated', ['Special'], /^card_\d+_\d+$/);

function freezeDefinition(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeDefinition);
    Object.freeze(value);
  }
  return value;
}

/** Build runtime pools from approved foundation definitions and explicit registrations. */
export function createPlayableCatalog(fixedDecks, { ordinary = [], rivalOnly = [], generated = [] } = {}) {
  const cardsById = Object.assign(Object.create(null), fixedDecks.cardsById);
  const deckCardsById = Object.assign(Object.create(null), fixedDecks.cardsById);

  for (const [availability, definitions] of Object.entries({ ordinary, rivalOnly, generated })) {
    for (const card of definitions) {
      if (!/^card_\d+(?:_\d+)?$/.test(card.id) || Object.hasOwn(cardsById, card.id)) {
        throw new Error(`Invalid or duplicate playable card ID: ${card.id}.`);
      }
      const expectedAvailability = /_\d+_\d+$/.test(card.id) ? 'generated' : card.rarity === 'Special' ? 'rivalOnly' : 'ordinary';
      if (availability !== expectedAvailability || (availability === 'generated' && card.rarity !== 'Special')) {
        throw new Error(`${card.id}: invalid registration for ${availability} availability.`);
      }
      const definition = freezeDefinition(structuredClone(card));
      cardsById[card.id] = definition;
      if (availability === 'ordinary') deckCardsById[card.id] = definition;
    }
  }

  if (GENERAL_TRANSFORMATION_SOURCE_IDS.some(id => Object.hasOwn(cardsById, id))) {
    if (!GENERAL_TRANSFORMATION_SOURCE_IDS.every(id => Object.hasOwn(deckCardsById, id))) {
      throw new Error('Register all four general transformation sources together.');
    }
    assertCompleteGeneralCreaturePool(cardsById);
  }

  return Object.freeze({
    cardsById: Object.freeze(cardsById),
    deckCardsById: Object.freeze(deckCardsById),
    decksById: fixedDecks.decksById,
    rewardCardIds: Object.freeze(Object.keys(deckCardsById)),
    rivalOnlyCardIds: Object.freeze(rivalOnly.map(card => card.id)),
    generatedCardIds: Object.freeze(generated.map(card => card.id)),
  });
}

let pending;

async function loadExpansionCards(url, validate = validateExpansionCards) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not open the expansion catalog (HTTP ${response.status}).`);
  return validate(await response.json());
}

export function loadPlayableCatalog() {
  pending ??= Promise.all([
    loadFixedDecks(),
    loadExpansionCards(new URL('./assets/power-crystals-rival-only.json', import.meta.url), validateRivalOnlyCards),
    loadExpansionCards(new URL('./assets/power-crystals-generated.json', import.meta.url), validateGeneratedCards),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-a.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-b.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-c.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-d.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-e.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-f.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-g.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-h.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-i.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-j.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-k.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-l.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-m.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-n.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-o.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-p.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-q.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-r.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-s.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-t.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-u.json', import.meta.url)),
    loadExpansionCards(new URL('./assets/power-crystals-expansion-v.json', import.meta.url)),
  ]).then(([fixedDecks, rivalOnly, generated, ...expansions]) => createPlayableCatalog(fixedDecks, { ordinary: expansions.flat(), rivalOnly, generated })).catch((error) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
