import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateFixedDecks } from '../fixed-decks.js';
import { resolveSelectedDeck } from '../match-deck.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { handCardUse, quoteCardCost } from '../card-costs.js';
import { ABILITY, hasAbility } from '../combat-abilities.js';
import { hasCombatPreparation } from '../combat-stat-abilities.js';
import { hasTemporaryCreatureForm } from '../combat-forms.js';
import { equipmentBonuses } from '../equipment.js';
import { spellEffect } from '../spell-effects.js';
import { movementRule } from '../movement-status.js';
import { statusDefinition } from '../shared-status.js';
import { hasStatusProtection } from '../status-protections.js';
import { creatureRuleGates, hasRuleGate } from '../status-rule-gates.js';
import { activatedAbility } from '../activated-abilities.js';
import { entryStatusFor, hasQuickAction } from '../entry-actions.js';
import { hasDeployedEffect } from '../deployed-effects.js';
import { hasCreatureMovementRange, multipliesWhenMoving } from '../creature-movement.js';
import { hasRouteStopAbility } from '../participant-movement.js';
import { hasCombatFollowup, hitTransformationTargetId, survivingEquipmentTransformationTargetId } from '../combat-followups.js';
import { hasCombatVictoryShareEffect } from '../combat-victory-shares.js';
import { combatReplacementDefinition } from '../combat-replacements.js';
import { createInitialState } from '../state.js';
import { GENERAL_CREATURE_POOL_IDS, GENERAL_TRANSFORMATION_SOURCE_IDS } from '../general-creature-pool.js';

const cardIdPattern = 'card_\\d+(?:_\\d+)?';
const ordinaryElements = ['Fire', 'Water', 'Earth', 'Air'];
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const readJson = async (file) => JSON.parse(await read(file));

function section(markdown, start, end) {
  const first = markdown.indexOf(`\n${start}`);
  const last = end ? markdown.indexOf(`\n${end}`, first + 1) : markdown.length;
  assert(first !== -1 && last > first, `Missing design section ${start}`);
  return markdown.slice(first, last);
}

function tally(records, field) {
  const counts = {};
  for (const record of records) counts[record[field]] = (counts[record[field]] ?? 0) + 1;
  return counts;
}

function parseRequirements(value, id) {
  const ownedTerrains = [];
  let discardCount = 0;
  if (value !== 'none') {
    for (const condition of value.split(', ')) {
      const owned = condition.match(/^own (\d+) (Fire|Water|Earth|Air) territor(?:y|ies)$/);
      const discard = condition.match(/^discard (\d+) cards?$/);
      assert(owned || discard, `${id} has an unrecognized printed requirement: ${condition}`);
      if (owned) ownedTerrains.push({ element: owned[2], count: Number(owned[1]) });
      else discardCount = Number(discard[1]);
    }
  }
  return { ownedTerrains, discardCount };
}

function readSpecialAvailability(markdown) {
  const special = section(markdown, '### B1. Special cards', '### B2. Affinities');
  const rows = special.matchAll(new RegExp(`^\\| [^|]+ \\(${cardIdPattern}\\) \\| [^|]+ \\| (.+) \\|$`, 'gm'));
  const entries = new Map();
  for (const [row, text] of rows) {
    const [id] = row.match(new RegExp(cardIdPattern));
    assert(!entries.has(id), `Duplicate Special availability row for ${id}`);
    entries.set(id, text);
  }
  assert.equal(entries.size, 16, 'Addendum B1 must define all Special cards');
  return entries;
}

function readPrintedCards(markdown) {
  const appendix = section(markdown, '## Addendum C', '## Addendum D');
  const groups = [...appendix.matchAll(/^### (\w+) cards — (\d+) entries$/gm)];
  const headings = [...appendix.matchAll(new RegExp(`^#### (\\d+(?:\\.\\d+)?) (.+) \\((${cardIdPattern})\\)$`, 'gm'))];
  const special = readSpecialAvailability(markdown);
  const equipmentTypes = { Weapons: 'Weapon', Armor: 'Armor', Tools: 'Tool', Scrolls: 'Scroll' };
  const splitList = (value) => value === 'none' ? [] : value.split(' ');

  const cards = headings.map(([heading, number, name, id], index) => {
    assert.equal(id, `card_${number.replace('.', '_')}`, `Printed number disagrees with ${id}`);
    const category = groups.findLast((group) => group.index < headings[index].index)?.[1];
    assert(category, `${id} is missing its catalog category`);
    const start = headings[index].index + heading.length;
    const body = appendix.slice(start, headings[index + 1]?.index);
    const [summary, ...details] = body.split('\n').filter((line) => line.trim() && !line.startsWith('### '));
    const stats = summary?.match(/^(Common|Uncommon|Rare|Special); (.+) (creature|item|spell)\. (?:Attack (\d+); Health (\d+)\/(\d+)\. )?Cost (\d+) C; Tithe (\d+) C\.$/);
    assert(stats, `${id} has an invalid printed stat line`);
    const [, rarity, classification, kind, attack, health, maxHealth, cost, tithe] = stats;
    const printedText = details.pop()?.match(/^\*\*Abilities:\*\* (.+)$/)?.[1];
    assert(printedText, `${id} is missing its printed ability text`);
    const requirementLine = details.pop();
    assert.equal(details.length, 0, `${id} has unexpected card text`);
    const restrictions = requirementLine?.match(/^Requirements: (.+?)\.(?: Forbidden terrain: (.+?)\. Forbidden equipment: (.+?)\.)?$/);
    assert(!requirementLine || restrictions, `${id} has an invalid restriction line`);
    assert(kind !== 'creature' || (attack !== undefined && restrictions?.[2] && restrictions[3]), `${id} is missing creature fields`);
    assert(kind === 'creature' || (attack === undefined && !restrictions?.[2]), `${id} has unexpected creature fields`);
    const forbiddenTerrains = splitList(restrictions?.[2] ?? 'none');
    const forbiddenEquipment = splitList(restrictions?.[3] ?? 'none').map((type) => equipmentTypes[type]);
    assert(forbiddenTerrains.every((element) => ordinaryElements.includes(element)), `${id} has invalid forbidden terrain`);
    assert(forbiddenEquipment.every(Boolean), `${id} has invalid forbidden equipment`);

    const affinities = kind === 'creature' ? classification.split(' + ') : [];
    assert(affinities.every((element) => element === 'Neutral' || ordinaryElements.includes(element)), `${id} has invalid affinity`);
    const sourceAvailabilityText = special.get(id);
    assert.equal(Boolean(sourceAvailabilityText), rarity === 'Special', `${id} disagrees with Addendum B1`);
    const sourceAvailability = number.includes('.') ? 'generated' : rarity === 'Special' ? 'special' : 'ordinary';
    assert.equal(sourceAvailability === 'generated', sourceAvailabilityText?.startsWith('Generated') ?? false, `${id} has mismatched generated-form status`);

    return {
      id, name, kind, category, rarity, affinities,
      costCrystals: Number(cost), titheCostCrystals: Number(tithe),
      ...(kind === 'creature' && { attack: Number(attack), health: Number(health), maxHealth: Number(maxHealth) }),
      ...(kind === 'item' && { itemType: classification }),
      ...(kind === 'spell' && { spellType: classification }),
      requirements: parseRequirements(restrictions?.[1] ?? 'none', id),
      forbiddenTerrains, forbiddenEquipment, printedText, sourceAvailability,
      ...(sourceAvailabilityText && { sourceAvailabilityText }),
    };
  });
  const groupCounts = Object.fromEntries(groups.map(([, category, count]) => [category, Number(count)]));
  assert.deepEqual(groupCounts, { Neutral: 61, Fire: 46, Water: 45, Earth: 45, Air: 46, Multi: 10, Items: 78, Spells: 156 });
  assert.deepEqual(tally(cards, 'category'), groupCounts, 'Addendum C category counts do not match the printed headings');
  return cards;
}

function compareDefinitions(catalog, markdown) {
  const printed = readPrintedCards(markdown);
  assert.equal(printed.length, 487, 'Addendum C must contain 487 cards');
  assert.equal(catalog.schemaVersion, 1, 'Unsupported master catalog schema');
  assert.deepEqual(catalog.source, { document: '../Power_Crystals_GDD_v1_2.docx', section: 'Addendum C — Complete master card list' });
  assert.equal(catalog.references, './card-references.json');
  assert.equal(catalog.cards.length, 487, 'Master catalog must contain 487 cards');
  const byId = new Map(catalog.cards.map((card) => [card.id, card]));
  assert.equal(byId.size, 487, 'Master card IDs must be unique');
  assert.equal(new Set(catalog.cards.map((card) => card.name.toLowerCase())).size, 487, 'Master card names must be unique');
  assert.equal(new Set(printed.map((card) => card.id)).size, 487, 'Addendum C card IDs must be unique');
  for (const expected of printed) assert.deepEqual(byId.get(expected.id), expected, `${expected.id} differs from GDD v1.2`);
  assert.deepEqual(tally(catalog.cards, 'kind'), { creature: 253, item: 78, spell: 156 });
  assert.deepEqual(tally(catalog.cards, 'rarity'), { Common: 170, Uncommon: 155, Rare: 146, Special: 16 });
  assert.deepEqual(tally(catalog.cards, 'sourceAvailability'), { ordinary: 471, special: 11, generated: 5 });
  const dualAffinities = section(markdown, '### B2. Affinities', '### B3. Transformations');
  const affinityRows = [...dualAffinities.matchAll(new RegExp(`^\\| [^|]+ \\((${cardIdPattern})\\) \\| (.+) \\|$`, 'gm'))];
  const multiCards = catalog.cards.filter((card) => card.affinities.length === 2);
  assert.equal(affinityRows.length, 10, 'Addendum B2 must contain ten dual-affinity creatures');
  assert.deepEqual(
    new Map(multiCards.map((card) => [card.id, card.affinities])),
    new Map(affinityRows.map(([, id, affinities]) => [id, affinities.split(' + ')])),
    'Addendum B2 and the master catalog list different dual affinities',
  );

  const statusSection = section(markdown, '#### All 54 status-spell entries', '#### Protection and status collisions');
  const statusRows = [...statusSection.matchAll(new RegExp(`^\\| [^|]+ \\((${cardIdPattern})\\) \\|`, 'gm'))];
  const statusIds = catalog.cards.filter((card) => card.spellType?.endsWith('status')).map((card) => card.id);
  assert.equal(statusRows.length, 54, 'Expected 54 documented status spells');
  assert.deepEqual(statusRows.map((row) => row[1]).sort(), statusIds.sort(), 'Appendix B4 and Appendix C status spell IDs differ');
  return byId;
}

function checkReferences(data, cards, markdown) {
  assert.equal(data.schemaVersion, 1, 'Unsupported card reference schema');
  assert.equal(data.source, '../Power_Crystals_GDD_v1_2.md');
  assert.deepEqual(data.unresolved, [], 'Card references must resolve to stable IDs');
  const aliases = new Map();
  for (const { name, cardId } of data.aliases) {
    assert(typeof name === 'string' && name.length && !aliases.has(name), `Invalid or duplicate alias ${name}`);
    assert(cards.has(cardId), `Alias ${name} refers to missing ${cardId}`);
    aliases.set(name, cardId);
  }

  const headings = new Set();
  const path = [];
  for (const [, marks, title] of markdown.matchAll(/^(#{2,6}) (.+)$/gm)) {
    path.length = marks.length - 2;
    path.push(title);
    headings.add(path.join(' > '));
  }

  const indexedIds = new Set();
  for (const { source, locator, targetCardIds, sourceCardId, statusNames } of data.references) {
    assert(headings.has(source) && typeof locator === 'string' && locator.length, `Invalid reference location: ${source} / ${locator}`);
    assert(Array.isArray(targetCardIds) && targetCardIds.length && new Set(targetCardIds).size === targetCardIds.length, `Invalid card targets at ${source} / ${locator}`);
    assert(statusNames === undefined || (Array.isArray(statusNames) && statusNames.every((name) => typeof name === 'string' && name.length)), `Invalid status names at ${source} / ${locator}`);
    if (sourceCardId !== undefined) assert(cards.has(sourceCardId), `Missing reference origin ${sourceCardId}`);
    for (const id of targetCardIds) {
      assert(cards.has(id), `Reference at ${source} / ${locator} points to missing ${id}`);
      indexedIds.add(id);
    }
    if (source === 'Addendum C — Complete master card list' && sourceCardId) {
      assert.equal(locator, cards.get(sourceCardId).printedText, `Printed reference locator differs from ${sourceCardId}`);
      for (const id of targetCardIds) {
        const possibleNames = [cards.get(id).name, ...[...aliases].filter(([, target]) => target === id).map(([name]) => name)];
        assert(possibleNames.some((name) => locator.includes(name)), `Printed text of ${sourceCardId} does not name ${id}`);
      }
    }
  }

  const rulings = markdown.replace(section(markdown, '## Addendum C', '## Addendum D'), '');
  for (const [id] of rulings.matchAll(new RegExp(`\\b${cardIdPattern}\\b`, 'g'))) {
    assert(indexedIds.has(id), `Documented reference to ${id} is missing from the index`);
  }

  for (const line of markdown.split('\n')) {
    for (const entry of line.matchAll(new RegExp(` \\((${cardIdPattern})\\)`, 'g'))) {
      const card = cards.get(entry[1]);
      assert(card && line.slice(0, entry.index).endsWith(card.name), `Name and ID disagree in the GDD: ${line}`);
    }
  }
}

function readRecipe(markdown, cards) {
  const recipe = {};
  for (const [, copies, name, printedKind, id] of markdown.matchAll(new RegExp(`^\\| (\\d+) \\| (.+?) \\| (.+?) \\| (${cardIdPattern}) \\|$`, 'gm'))) {
    const card = cards.get(id);
    assert(card && card.name === name, `Recipe names an invalid ${name} (${id})`);
    assert.equal(printedKind.toLowerCase(), card.kind + (card.kind === 'creature' ? ` / ${card.affinities[0].toLowerCase()}` : ''), `Invalid recipe kind for ${id}`);
    assert(!Object.hasOwn(recipe, id), `Duplicate recipe row for ${id}`);
    recipe[id] = Number(copies);
  }
  return recipe;
}

function projectDefinition(master) {
  const { id, name, kind, rarity, costCrystals, requirements } = master;
  const base = { id, name, kind, rarity, costCrystals, printedText: master.printedText === 'None.' ? '' : master.printedText };
  if (kind === 'item') return { ...base, itemType: master.itemType };
  const ownedTerrains = requirements.ownedTerrains.flatMap(({ element, count }) => Array(count).fill(element));
  const { discardCount } = requirements;
  const cardRequirements = ownedTerrains.length || discardCount ? { ownedTerrains, discardCount } : null;
  if (kind === 'spell') return { ...base, spellType: master.spellType, ...(cardRequirements && { spellRequirements: cardRequirements }) };
  const { affinities, attack, health, maxHealth, forbiddenTerrains, forbiddenEquipment } = master;
  const affinity = affinities.length === 1 ? { element: affinities[0] } : { affinities };
  return { ...base, ...affinity, attack, health, maxHealth, forbiddenTerrains, forbiddenEquipment,
    ...(cardRequirements && { summonRequirements: cardRequirements }) };
}

function checkActivationHandler(card) {
  if (card.kind === 'creature') {
    const activation = activatedAbility(card.id);
    const printedActivation = card.printedText.match(/Activated ability \((\d+) C\):/);
    assert.equal(activation?.cost, printedActivation ? Number(printedActivation[1]) : undefined,
      `${card.id} has a missing or incorrect printed activation cost`);
    const hasHandler = Boolean(activation) || hasCreatureMovementRange(card.id) || multipliesWhenMoving(card.id) || hasRouteStopAbility(card.id) ||
      hasStatusProtection(card.id) || hasRuleGate(card.id) || hasCombatPreparation(card.id) || hasTemporaryCreatureForm(card.id) ||
      hasQuickAction(card.id) || Boolean(entryStatusFor(card.id)) || hasDeployedEffect(card.id) ||
      hasCombatFollowup(card.id) || hasCombatVictoryShareEffect(card.id) || Boolean(combatReplacementDefinition(card.id)) ||
      Object.values(ABILITY).some((ability) => hasAbility(card.id, ability));
    assert.equal(hasQuickAction(card.id), card.printedText.includes('Quick action'), `${card.id} Quick action registration disagrees`);
    assert.equal(Boolean(entryStatusFor(card.id)), card.printedText.includes('Status: '), `${card.id} entry Status registration disagrees`);
    assert(!card.printedText.includes('Global effect: ') || hasDeployedEffect(card.id), `${card.id} has no deployed effect registration`);
    assert.equal(hasHandler, Boolean(card.printedText), `${card.id} creature text and handler registration disagree`);
  } else if (card.kind === 'item') {
    assert(equipmentBonuses(card.id), `${card.id} has no equipment handler`);
  } else {
    const spell = spellEffect(card.id);
    assert(spell, `${card.id} has no spell handler`);
    if (spell.statusId) assert.equal(movementRule(spell.statusId).name, card.name, `${card.id} has no matching movement status`);
    if (spell.applyStatusId) assert(statusDefinition(spell.applyStatusId), `${card.id} has no shared status definition`);
  }
}

function checkPlayableCatalog(fixedData, expansionAData, expansionBData, expansionCData, expansionDData, expansionEData, expansionFData, expansionGData,
  expansionHData, expansionIData, expansionJData, expansionKData, expansionLData, expansionMData, expansionNData, expansionOData, expansionPData,
  expansionQData, expansionRData, expansionSData, finalAssets, rivalOnlyData, generatedData, coverage, cards, markdown) {
  const fixed = validateFixedDecks(fixedData);
  const fixedIds = Object.keys(fixed.cardsById);
  assert.equal(fixedIds.length, 32, 'Expected the 32 foundation cards');
  const firstTwo = coverage.increments.filter(({ increment }) => [1, 2].includes(increment));
  const approvedExpansionAIds = firstTwo
    .flatMap(({ ordinaryCardIds }) => ordinaryCardIds);
  const expansionA = validateExpansionCards(expansionAData);
  assert.equal(new Set(approvedExpansionAIds).size, 54, 'Expected 54 distinct approved additions from increments 1 and 2');
  assert.deepEqual(expansionA.map(({ id }) => id), approvedExpansionAIds, 'Expansion A asset differs from the approved ordinary additions');
  assert.deepEqual(new Set(firstTwo.flatMap(({ activatedOrdinaryCardIds }) => activatedOrdinaryCardIds)),
    new Set(approvedExpansionAIds), 'Coverage must retain the active increments 1 and 2 IDs');

  const third = coverage.increments.find(({ increment }) => increment === 3);
  const plannedExpansionBIds = third.ordinaryCardIds.filter((id) => !third.sourceReviewCardIds.includes(id));
  const additionalExpansionBIds = ['card_7', 'card_45', 'card_49', 'card_106', 'card_224'];
  const approvedExpansionBIds = [...plannedExpansionBIds, ...additionalExpansionBIds];
  const expansionB = validateExpansionCards(expansionBData);
  assert.equal(new Set(plannedExpansionBIds).size, 65, 'Expected 65 planned increment 3 additions after source holds');
  assert.equal(new Set(approvedExpansionBIds).size, 70, 'Expected 70 distinct increment 3 additions');
  assert.deepEqual(expansionB.map(({ id }) => id), approvedExpansionBIds, 'Expansion B asset differs from the planned and additional increment 3 roster');
  assert.deepEqual(new Set(third.activatedOrdinaryCardIds), new Set(approvedExpansionBIds), 'Coverage must record the actual increment 3 activation');

  const fourth = coverage.increments.find(({ increment }) => increment === 4);
  const plannedExpansionCIds = fourth.ordinaryCardIds.filter((id) => !fourth.sourceReviewCardIds.includes(id));
  const additionalExpansionCIds = ['card_196', 'card_340', 'card_345', 'card_354', 'card_417', 'card_443'];
  const approvedExpansionCIds = [...plannedExpansionCIds, ...additionalExpansionCIds];
  const expansionC = validateExpansionCards(expansionCData);
  assert.equal(new Set(plannedExpansionCIds).size, 60, 'Expected 60 remaining planned additions after earlier activations and holds');
  assert.equal(new Set(approvedExpansionCIds).size, 66, 'Expected 66 distinct Increment 4 additions');
  assert.deepEqual(expansionC.map(({ id }) => id), approvedExpansionCIds, 'Expansion C asset differs from the planned and additional Increment 4 roster');
  assert.deepEqual(fourth.additionalOrdinaryCardIds, additionalExpansionCIds, 'Coverage must record the additional Increment 4 cards');
  assert.deepEqual(fourth.activatedOrdinaryCardIds, approvedExpansionCIds, 'Coverage must record the actual Increment 4 activation');

  const fifth = coverage.increments.find(({ increment }) => increment === 5);
  const expansionD = validateExpansionCards(expansionDData);
  const additionalExpansionDIds = ['card_329', 'card_357', 'card_382', 'card_420', 'card_439', 'card_461'];
  const approvedExpansionDIds = [...fifth.ordinaryCardIds, ...additionalExpansionDIds];
  assert.equal(fifth.ordinaryCardIds.length, 42, 'Expected 42 remaining planned Increment 5 additions');
  assert.deepEqual(fifth.earlierActivationCardIds, ['card_443'], 'Curse Tax shipped in Increment 4');
  assert.equal(new Set(approvedExpansionDIds).size, 48, 'Expected 48 distinct Increment 5 additions');
  assert.deepEqual(expansionD.map(({ id }) => id), approvedExpansionDIds, 'Expansion D asset differs from the Increment 5 roster');
  assert.deepEqual(fifth.additionalOrdinaryCardIds, additionalExpansionDIds, 'Coverage must record the additional Increment 5 cards');
  assert.deepEqual(fifth.activatedOrdinaryCardIds, approvedExpansionDIds, 'Coverage must record the actual Increment 5 activation');

  const sixth = coverage.increments.find(({ increment }) => increment === 6);
  const earlierExpansionEIds = ['card_382', 'card_420', 'card_439', 'card_461'];
  const plannedExpansionEIds = sixth.ordinaryCardIds.filter((id) => !earlierExpansionEIds.includes(id));
  const additionalExpansionEIds = ['card_194', 'card_212', 'card_248'];
  const approvedExpansionEIds = [...plannedExpansionEIds, ...additionalExpansionEIds];
  const expansionE = validateExpansionCards(expansionEData);
  assert.equal(sixth.ordinaryCardIds.length, 46, 'Expected the 46 originally projected Increment 6 IDs');
  assert.equal(plannedExpansionEIds.length, 42, 'Expected 42 remaining planned Increment 6 additions');
  assert(earlierExpansionEIds.every(id => approvedExpansionDIds.includes(id)), 'An earlier Increment 6 candidate is missing from Increment 5');
  assert.deepEqual(sixth.earlierActivationCardIds, earlierExpansionEIds, 'Coverage must record the four earlier activations');
  assert.deepEqual(sixth.additionalOrdinaryCardIds, additionalExpansionEIds, 'Coverage must record the additional Increment 6 cards');
  assert.deepEqual(sixth.activatedOrdinaryCardIds, approvedExpansionEIds, 'Coverage must record the actual Increment 6 activation');
  assert.deepEqual(expansionE.map(({ id }) => id), approvedExpansionEIds, 'Expansion E asset differs from the Increment 6 roster');
  const groupedExpansionEIds = sixth.groupIds.flatMap(id => coverage.groups[id].activatedOrdinaryCardIds);
  assert.equal(groupedExpansionEIds.length, approvedExpansionEIds.length, 'Coverage groups must account for each Increment 6 addition once');
  assert.deepEqual(new Set(groupedExpansionEIds), new Set(approvedExpansionEIds), 'Coverage group counts must match the Increment 6 roster');

  const seventh = coverage.increments.find(({ increment }) => increment === 7);
  const earlierExpansionFIds = ['card_7', 'card_45', 'card_49'];
  const additionalExpansionFIds = [];
  const approvedExpansionFIds = [...seventh.ordinaryCardIds, ...additionalExpansionFIds];
  const expansionF = validateExpansionCards(expansionFData);
  assert.equal(seventh.ordinaryCardIds.length, 24, 'Expected the 24 remaining projected Increment 7 IDs');
  assert(earlierExpansionFIds.every(id => approvedExpansionBIds.includes(id)), 'An earlier Increment 7 candidate is missing from Increment 3');
  assert.deepEqual(seventh.earlierActivationCardIds, earlierExpansionFIds, 'Coverage must record the three earlier activations');
  assert.deepEqual(seventh.additionalOrdinaryCardIds, additionalExpansionFIds, 'Coverage must record the additional Increment 7 cards');
  assert.deepEqual(seventh.activatedOrdinaryCardIds, approvedExpansionFIds, 'Coverage must record the actual Increment 7 activation');
  assert.deepEqual(expansionF.map(({ id }) => id), approvedExpansionFIds, 'Expansion F asset differs from the Increment 7 roster');
  const groupedExpansionFIds = seventh.groupIds.flatMap(id => coverage.groups[id].activatedOrdinaryCardIds);
  assert.equal(groupedExpansionFIds.length, approvedExpansionFIds.length, 'Coverage groups must account for each Increment 7 addition once');
  assert.deepEqual(new Set(groupedExpansionFIds), new Set(approvedExpansionFIds), 'Coverage group counts must match the Increment 7 roster');

  const eighth = coverage.increments.find(({ increment }) => increment === 8);
  const deferredExpansionGIds = ['card_394'];
  const additionalExpansionGIds = ['card_63', 'card_116', 'card_166', 'card_268'];
  const plannedExpansionGIds = eighth.ordinaryCardIds.filter(id => !deferredExpansionGIds.includes(id));
  const approvedExpansionGIds = [...plannedExpansionGIds, ...additionalExpansionGIds];
  const expansionG = validateExpansionCards(expansionGData);
  assert.equal(eighth.ordinaryCardIds.length, 22, 'Expected the 22 projected Increment 8 IDs after the earlier activation');
  assert(approvedExpansionCIds.includes('card_196'), 'Centaur Archer shipped in Increment 4');
  assert.deepEqual(eighth.earlierActivationCardIds, ['card_196'], 'Coverage must record the earlier Increment 8 activation');
  assert.deepEqual(eighth.deferredOrdinaryCardIds, deferredExpansionGIds, 'Coverage must retain the Timed Bounty hold');
  assert.deepEqual(eighth.additionalOrdinaryCardIds, additionalExpansionGIds, 'Coverage must record the additional Increment 8 cards');
  assert.deepEqual(eighth.activatedOrdinaryCardIds, approvedExpansionGIds, 'Coverage must record the actual Increment 8 activation');
  assert.deepEqual(expansionG.map(({ id }) => id), approvedExpansionGIds, 'Expansion G asset differs from the Increment 8 roster');
  const groupedExpansionGIds = eighth.groupIds.flatMap(id => coverage.groups[id].activatedOrdinaryCardIds);
  assert.deepEqual(groupedExpansionGIds, approvedExpansionGIds, 'Coverage groups must account for each Increment 8 addition once');
  for (const card of expansionG) {
    if (/Hit effect:|After combat:/.test(card.printedText) && card.kind !== 'spell') {
      assert(hasCombatFollowup(card.id) || equipmentBonuses(card.id)?.selfDestructAfterCombat === true,
        `${card.id} has no bounded combat follow-up handler`);
    }
  }
  assert.equal(entryStatusFor('card_215'), 'death-sentence', 'Doom Giant has no Death Sentence entry status');

  const tenth = coverage.increments.find(({ increment }) => increment === 10);
  const plannedExpansionHIds = [4, 37, 46, 47, 58, 100, 105, 119, 138, 148, 149, 171, 182, 184, 187, 199, 201, 239, 244, 251,
    253, 263, 264, 267, 279].map(number => `card_${number}`);
  const additionalExpansionHIds = ['card_319'];
  const approvedExpansionHIds = [...plannedExpansionHIds, ...additionalExpansionHIds];
  const expansionH = validateExpansionCards(expansionHData);
  assert.equal(tenth.ordinaryCardIds.length, 59, 'Expected the 59 projected Increment 10 IDs');
  assert.equal(new Set(tenth.ordinaryCardIds).size, 59, 'Increment 10 contains duplicate candidate IDs');
  assert(plannedExpansionHIds.every(id => tenth.ordinaryCardIds.includes(id)), 'An Increment 10 addition is missing its candidate record');
  assert.deepEqual(tenth.additionalOrdinaryCardIds, additionalExpansionHIds, 'Coverage must record the additional Increment 10 card');
  assert(coverage.increments.find(({ increment }) => increment === 12).earlierActivationCardIds.includes('card_319'),
    'Gravestone was activated ahead of Increment 12');
  assert.deepEqual(expansionH.map(({ id }) => id), approvedExpansionHIds, 'Expansion H asset differs from the ordered combat roster');

  const defensiveResponseIds = [32, 115, 213, 242, 265, 307, 312, 432, 450].map(number => `card_${number}`);
  const timedBountyId = 'card_394';
  const approvedExpansionIIds = [...defensiveResponseIds, timedBountyId];
  const expansionI = validateExpansionCards(expansionIData);
  assert(approvedExpansionIIds.every(id => tenth.ordinaryCardIds.includes(id)), 'A defensive combat addition is missing its candidate record');
  assert.deepEqual(expansionI.map(({ id }) => id), approvedExpansionIIds, 'Expansion I asset differs from the defensive combat roster');
  assert.deepEqual(coverage.groups['attack-responses'].activatedOrdinaryCardIds, defensiveResponseIds,
    'Coverage must record the defensive response additions');
  assert(coverage.groups['combat-events'].activatedOrdinaryCardIds.includes(timedBountyId), 'Coverage must record Bounty in the ordered combat group');
  const approvedExpansionJIds = [31, 54, 124, 139, 218, 226, 371, 418].map(number => `card_${number}`);
  const expansionJ = validateExpansionCards(expansionJData);
  assert(approvedExpansionJIds.every(id => tenth.ordinaryCardIds.includes(id)), 'A cross-phase status addition is missing its candidate record');
  assert.deepEqual(expansionJ.map(({ id }) => id), approvedExpansionJIds, 'Expansion J asset differs from the cross-phase status roster');
  assert.deepEqual(coverage.groups['status-events'].activatedOrdinaryCardIds, ['card_46', 'card_58', ...approvedExpansionJIds],
    'Coverage must record the cross-phase status additions and keep the B1 activations');
  const approvedExpansionKIds = [1, 53, 178, 204, 209, 282, 283, 285, 317, 318, 323].map(number => `card_${number}`);
  const expansionK = validateExpansionCards(expansionKData);
  assert(approvedExpansionKIds.every(id => tenth.ordinaryCardIds.includes(id)), 'An equipment conflict addition is missing its candidate record');
  assert.deepEqual(expansionK.map(({ id }) => id), approvedExpansionKIds, 'Expansion K asset differs from the equipment conflict roster');
  assert.deepEqual(coverage.groups['equipment-conflicts'].activatedOrdinaryCardIds, approvedExpansionKIds,
    'Coverage must record the equipment conflict additions');
  const approvedExpansionLIds = ['card_175', 'card_281'];
  const expansionL = validateExpansionCards(expansionLData);
  assert(approvedExpansionLIds.every(id => tenth.ordinaryCardIds.includes(id) && hasCombatVictoryShareEffect(id)),
    'A combat-choice addition is missing its candidate record or victory registration');
  assert.deepEqual(expansionL.map(({ id }) => id), approvedExpansionLIds, 'Expansion L asset differs from the combat-choice roster');
  const approvedIncrement10Ids = [...approvedExpansionHIds, ...approvedExpansionIIds, ...approvedExpansionJIds, ...approvedExpansionKIds,
    ...approvedExpansionLIds];
  assert.deepEqual(tenth.activatedOrdinaryCardIds, approvedIncrement10Ids, 'Coverage must record all Increment 10 additions');
  const completedIncrement10Ids = ['card_22', 'card_30', 'card_95'];
  assert.deepEqual(tenth.deferredOrdinaryCardIds, [], 'All original Increment 10 candidates are now active');
  assert.deepEqual(tenth.laterActivationCardIds, completedIncrement10Ids, 'Coverage must record the remaining Increment 10 candidates completed in C5');
  assert.deepEqual(tenth.ordinaryCardIds.filter(id => !approvedIncrement10Ids.includes(id)), completedIncrement10Ids,
    'Every originally projected Increment 10 card must be accounted for');
  const reconciledIncrement10Ids = [...approvedIncrement10Ids, ...completedIncrement10Ids];
  const groupedIncrement10Ids = tenth.groupIds.flatMap(id => coverage.groups[id].activatedOrdinaryCardIds);
  assert.equal(groupedIncrement10Ids.length, reconciledIncrement10Ids.length, 'Coverage groups must account for each Increment 10 addition once');
  assert.deepEqual(new Set(groupedIncrement10Ids), new Set(reconciledIncrement10Ids), 'Coverage group IDs must match the reconciled Increment 10 roster');

  const eleventh = coverage.increments.find(({ increment }) => increment === 11);
  const approvedExpansionMIds = ['card_13', 'card_176', 'card_293', 'card_413'];
  const approvedExpansionNIds = ['card_23', 'card_51', 'card_73', 'card_76', 'card_107', 'card_133', 'card_151',
    'card_152', 'card_180', 'card_181', 'card_227', 'card_229', 'card_230'];
  const approvedExpansionOIds = ['card_132', 'card_136', 'card_155', 'card_249', 'card_302', 'card_444'];
  const approvedExpansionPIds = [...completedIncrement10Ids, 'card_295'];
  const approvedExpansionQIds = ['card_14', 'card_475'];
  const approvedFormTransitionIds = [...approvedExpansionMIds, ...approvedExpansionNIds, ...approvedExpansionOIds];
  const approvedIncrement11Ids = [...approvedFormTransitionIds, ...approvedExpansionPIds, ...approvedExpansionQIds];
  const expansionM = validateExpansionCards(expansionMData);
  const expansionN = validateExpansionCards(expansionNData);
  const expansionO = validateExpansionCards(expansionOData);
  const expansionP = validateExpansionCards(expansionPData);
  const expansionQ = validateExpansionCards(expansionQData);
  const generated = validateGeneratedCards(generatedData);
  const approvedGeneratedIds = ['card_293_1', 'card_23_1', 'card_6_1', 'card_76_1', 'card_229_1'];
  assert.deepEqual(expansionM.map(({ id }) => id), approvedExpansionMIds, 'Expansion M asset differs from the temporary form roster');
  assert.deepEqual(expansionN.map(({ id }) => id), approvedExpansionNIds, 'Expansion N asset differs from the C3 roster');
  assert.deepEqual(expansionO.map(({ id }) => id), approvedExpansionOIds, 'Expansion O asset differs from the C4 roster');
  assert.deepEqual(expansionP.map(({ id }) => id), approvedExpansionPIds, 'Expansion P asset differs from the C5 roster');
  assert.deepEqual(expansionQ.map(({ id }) => id), approvedExpansionQIds, 'Expansion Q asset differs from the C6 roster');
  assert.equal(eleventh.activationStatus, 'implemented', 'Increment 11 coverage must be complete');
  assert.deepEqual(eleventh.activatedOrdinaryCardIds, approvedIncrement11Ids, 'Coverage must record the activated Increment 11 cards');
  assert.deepEqual(eleventh.additionalOrdinaryCardIds, completedIncrement10Ids, 'Coverage must record the original Increment 10 candidates activated in C5');
  assert.deepEqual(eleventh.deferredOrdinaryCardIds, eleventh.ordinaryCardIds.filter(id => !approvedIncrement11Ids.includes(id)),
    'Coverage must record the remaining Increment 11 candidates');
  assert.deepEqual(coverage.groups['form-transitions'].activatedOrdinaryCardIds, approvedFormTransitionIds.filter(id => !['card_23', 'card_51'].includes(id)),
    'Coverage group has stale form transition entries');
  assert.deepEqual(coverage.groups['generated-forms'].activatedOrdinaryCardIds, ['card_23', 'card_51', 'card_295'],
    'Coverage group has stale fusion or replacement entries');
  assert.deepEqual(coverage.groups['fixed-form-pools'].activatedOrdinaryCardIds, approvedExpansionQIds,
    'Coverage group has stale finite transformation entries');
  const groupedIncrement11Ids = eleventh.groupIds.flatMap(id => coverage.groups[id].activatedOrdinaryCardIds);
  assert.equal(groupedIncrement11Ids.length, eleventh.ordinaryCardIds.length, 'Coverage groups must account for each original Increment 11 card once');
  assert.deepEqual(new Set(groupedIncrement11Ids), new Set(eleventh.ordinaryCardIds), 'Coverage groups must match the original Increment 11 roster');
  assert.deepEqual(generated.map(({ id }) => id), approvedGeneratedIds, 'Generated asset differs from the supported named forms');
  assert.deepEqual(eleventh.activatedGeneratedCardIds, approvedGeneratedIds, 'Coverage must record the generated forms separately');
  assert.deepEqual(eleventh.deferredGeneratedCardIds, eleventh.candidateNamedGeneratedCardIds.filter(id => !approvedGeneratedIds.includes(id)),
    'Coverage must record the remaining generated forms');
  assert.deepEqual(coverage.groups['generated-forms'].activatedGeneratedCardIds, approvedGeneratedIds, 'Coverage group has stale generated form entries');

  const twelfth = coverage.increments.find(({ increment }) => increment === 12);
  const approvedExpansionRIds = ['card_374', 'card_424', 'card_172', 'card_186', 'card_197'];
  const approvedExpansionSIds = ['card_221', 'card_257', 'card_341', 'card_402', 'card_462'];
  const approvedExpansionTIds = ['card_438'];
  const approvedExpansionUIds = ['card_5', 'card_21', 'card_38', 'card_43', 'card_70', 'card_83'];
  const approvedExpansionVIds = GENERAL_TRANSFORMATION_SOURCE_IDS;
  const [expansionT, expansionU, expansionV] = finalAssets.map(validateExpansionCards);
  for (const [actual, expected] of [[expansionT, approvedExpansionTIds], [expansionU, approvedExpansionUIds], [expansionV, approvedExpansionVIds]]) {
    assert.deepEqual(actual.map(({ id }) => id), expected, 'Unexpected final ordinary registrations');
  }
  const expansionR = validateExpansionCards(expansionRData);
  const expansionS = validateExpansionCards(expansionSData);
  assert.deepEqual(expansionR.map(({ id }) => id), approvedExpansionRIds, 'Expansion R asset differs from the D1–D2 roster');
  assert.deepEqual(expansionS.map(({ id }) => id), approvedExpansionSIds, 'Expansion S asset differs from the D3 roster');
  assert.deepEqual(twelfth.activatedOrdinaryCardIds, [...approvedExpansionRIds, ...approvedExpansionSIds, ...approvedExpansionTIds],
    'Coverage must record the Increment 12 roster');
  assert.deepEqual(coverage.groups['private-deck'].activatedOrdinaryCardIds, approvedExpansionRIds.slice(0, 2));
  assert.deepEqual(coverage.groups['advanced-zones'].activatedOrdinaryCardIds, approvedExpansionRIds.slice(2));
  assert.deepEqual(coverage.groups['advanced-movement'].activatedOrdinaryCardIds, [...approvedExpansionSIds, ...approvedExpansionTIds]);
  const reservedFinalIds = ['card_29', 'card_41', 'card_241', 'card_334', 'card_396', 'card_442', 'card_446', 'card_466'];
  const approvedRivalOnlyIds = ['card_240', 'card_256', 'card_482', ...reservedFinalIds];
  assert.deepEqual(coverage.summary.phase34Gates, {
    A: { ordinaryCardIds: approvedExpansionTIds, reservedSpecialCardIds: ['card_482'] },
    B: { ordinaryCardIds: approvedExpansionUIds, reservedSpecialCardIds: [] },
    C: { ordinaryCardIds: approvedExpansionVIds, reservedSpecialCardIds: [] },
    D: { ordinaryCardIds: [], reservedSpecialCardIds: reservedFinalIds },
  }, 'Coverage must record the four final activation cohorts');
  const rivalOnly = validateRivalOnlyCards(rivalOnlyData);
  assert.deepEqual(rivalOnly.map(({ id }) => id), approvedRivalOnlyIds, 'Reserved Special roster differs from the registered definitions');
  assert.deepEqual(tenth.activatedRivalOnlyCardIds, ['card_240'], 'Coverage must retain the Fire Lily registration');
  assert.deepEqual(twelfth.activatedRivalOnlyCardIds, ['card_256', 'card_482'], 'Coverage must record both Increment 12 Specials');
  assert.deepEqual(coverage.groups['advanced-zones'].activatedRivalOnlyCardIds, ['card_256']);
  const ordinary = [...expansionA, ...expansionB, ...expansionC, ...expansionD, ...expansionE, ...expansionF, ...expansionG, ...expansionH, ...expansionI,
    ...expansionJ, ...expansionK, ...expansionL, ...expansionM, ...expansionN, ...expansionO, ...expansionP, ...expansionQ, ...expansionR, ...expansionS,
    ...expansionT, ...expansionU, ...expansionV];
  const playable = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
  const ids = [...fixedIds, ...approvedExpansionAIds, ...approvedExpansionBIds, ...approvedExpansionCIds,
    ...approvedExpansionDIds, ...approvedExpansionEIds, ...approvedExpansionFIds, ...approvedExpansionGIds, ...approvedIncrement10Ids,
    ...approvedIncrement11Ids, ...approvedExpansionRIds, ...approvedExpansionSIds, ...approvedExpansionTIds, ...approvedExpansionUIds, ...approvedExpansionVIds];
  const coverageById = new Map(coverage.cards.map(card => [card.id, card]));
  assert.equal(coverageById.size, cards.size, 'Implementation coverage must include one row per master ID');
  assert.equal(coverage.cards.length, cards.size, 'Implementation coverage contains duplicate or extra rows');
  for (const [id, master] of cards) {
    const row = coverageById.get(id);
    assert(row && row.name === master.name && row.availability.classification === master.sourceAvailability,
      `${id} implementation coverage disagrees with the master catalog`);
    assert.equal(row.availability.enabledNow, Object.hasOwn(playable.cardsById, id), `${id} has stale activation coverage`);
    assert.equal(row.tier === 'Existing', row.availability.enabledNow, `${id} has a stale implementation tier`);
    if (row.availability.enabledNow) {
      for (const target of row.targetDependencies) {
        assert(Object.hasOwn(playable.cardsById, target), `${id} refers to an unimplemented target ${target}`);
      }
    }
  }
  assert.equal(coverage.summary.currentlyPlayable, ids.length, 'Implementation coverage has a stale playable count');
  assert.deepEqual(tally(coverage.cards, 'tier'), Object.fromEntries(Object.entries(coverage.summary.byTier)
    .filter(([, count]) => count > 0)), 'Implementation coverage has stale tier totals');
  const sourceHolds = new Set(coverage.increments.flatMap(increment => increment.sourceReviewCardIds));
  const remaining = coverage.cards.filter(card => card.initialExpansionCandidate && !card.availability.enabledNow && !sourceHolds.has(card.id));
  assert.equal(coverage.summary.initialExpansion.remainingTechnicalCandidates, remaining.length, 'Coverage has stale remaining technical candidates');
  assert.equal(coverage.summary.initialExpansion.ordinaryRemaining, remaining.filter(card => card.availability.classification === 'ordinary').length,
    'Coverage has stale remaining ordinary candidates');
  assert.deepEqual(Object.keys(playable.cardsById), [...ids, ...approvedRivalOnlyIds, ...approvedGeneratedIds], 'An unsupported or missing card entered the match catalog');
  assert.deepEqual(Object.keys(playable.deckCardsById), ids, 'Only the ordinary additions should be available to the player');
  assert.deepEqual(new Set(Object.keys(playable.cardsById)), new Set(cards.keys()), 'The match catalog must include every master ID');
  assert.deepEqual(twelfth.deferredOrdinaryCardIds, twelfth.ordinaryCardIds.filter(id => !playable.deckCardsById[id]),
    'Coverage must list the still-disabled Increment 12 candidates');
  assert.deepEqual(twelfth.earlierActivationCardIds, ['card_194', 'card_340', 'card_319']);
  assert(twelfth.earlierActivationCardIds.every(id => playable.deckCardsById[id]), 'An early Increment 12 card is missing');
  const fourteenth = coverage.increments.find(({ increment }) => increment === 14);
  assert.deepEqual(fourteenth.ordinaryCardIds, GENERAL_TRANSFORMATION_SOURCE_IDS);
  assert.deepEqual(fourteenth.activatedOrdinaryCardIds ?? [], approvedExpansionVIds, 'Coverage must record the general transformation sources');
  const thirteenth = coverage.increments.find(({ increment }) => increment === 13);
  assert.deepEqual(thirteenth.activatedOrdinaryCardIds ?? [], approvedExpansionUIds, 'Coverage must record the advanced global and source-hold cohort');
  const masterPool = [...cards.values()].filter(card => card.kind === 'creature' && card.sourceAvailability === 'ordinary').map(card => card.id);
  assert.equal(masterPool.length, 244, 'The master ordinary creature pool must have 244 definitions');
  assert.equal(GENERAL_CREATURE_POOL_IDS.length, masterPool.length, 'The general pool must not contain duplicate IDs');
  assert.deepEqual(new Set(GENERAL_CREATURE_POOL_IDS), new Set(masterPool), 'The runtime transformation pool differs from the ordinary master set');
  assert.deepEqual(new Set(coverage.summary.generalCreaturePoolCardIds), new Set(masterPool), 'Transformation coverage differs from the ordinary master set');
  for (const id of GENERAL_TRANSFORMATION_SOURCE_IDS) {
    assert.deepEqual(new Set(coverageById.get(id).targetDependencies), new Set(masterPool.filter(target => target !== id)),
      `${id} has stale general form dependencies`);
  }
  assert(activatedAbility('card_48')?.randomCreature && equipmentBonuses('card_301')?.randomCreatureForm && spellEffect('card_425')?.randomCreature,
    'The general form sources must use the shared random cohort');
  assert.deepEqual(new Set(Object.values(playable.deckCardsById).filter(card => card.kind === 'creature').map(card => card.id)), new Set(masterPool),
    'The runtime must contain the complete ordinary creature pool');
  assert.deepEqual(new Set(playable.rewardCardIds), new Set([...cards.values()].filter(card => card.sourceAvailability === 'ordinary').map(card => card.id)),
    'Every and only ordinary master ID must be collectible and available to the victory sampler');
  assert.deepEqual(playable.decksById, fixed.decksById, 'Fixed deck recipes changed');
  assert.deepEqual(playable.rewardCardIds, ids, 'The reward pool differs from the supported ordinary catalog');
  assert.deepEqual(playable.rivalOnlyCardIds, approvedRivalOnlyIds, 'Unexpected reserved Special definitions are active');
  assert.deepEqual(playable.rivalOnlyCardIds, coverage.summary.registeredRivalOnlyCardIds, 'Coverage has stale Special registrations');
  assert.deepEqual(playable.generatedCardIds, approvedGeneratedIds, 'Unexpected named generated definitions are active');
  assert.deepEqual(playable.generatedCardIds, coverage.summary.registeredGeneratedCardIds, 'Coverage has stale generated registrations');
  assert.deepEqual(tally(expansionA, 'kind'), { creature: 16, item: 25, spell: 13 }, 'Unexpected expansion A kind counts');
  assert.deepEqual(tally(expansionB, 'kind'), { creature: 53, item: 17 }, 'Unexpected expansion B kind counts');
  assert.deepEqual(tally(expansionB, 'rarity'), { Common: 21, Uncommon: 28, Rare: 21 }, 'Unexpected expansion B rarity counts');
  assert.deepEqual(tally(expansionC, 'kind'), { creature: 4, item: 2, spell: 60 }, 'Unexpected expansion C kind counts');
  assert.deepEqual(tally(expansionC, 'rarity'), { Common: 14, Uncommon: 25, Rare: 27 }, 'Unexpected expansion C rarity counts');
  assert.deepEqual(tally(expansionD, 'kind'), { creature: 12, spell: 36 }, 'Unexpected expansion D kind counts');
  assert.deepEqual(tally(expansionD, 'rarity'), { Common: 20, Uncommon: 18, Rare: 10 }, 'Unexpected expansion D rarity counts');
  assert.deepEqual(tally(expansionE, 'kind'), { creature: 33, spell: 12 }, 'Unexpected expansion E kind counts');
  assert.deepEqual(tally(expansionE, 'rarity'), { Common: 12, Uncommon: 14, Rare: 19 }, 'Unexpected expansion E rarity counts');
  assert.deepEqual(tally(expansionF, 'kind'), { creature: 22, spell: 2 }, 'Unexpected expansion F kind counts');
  assert.deepEqual(tally(expansionF, 'rarity'), { Common: 8, Uncommon: 12, Rare: 4 }, 'Unexpected expansion F rarity counts');
  assert.deepEqual(tally(expansionG, 'kind'), { creature: 17, item: 4, spell: 4 }, 'Unexpected expansion G kind counts');
  assert.deepEqual(tally(expansionG, 'rarity'), { Common: 11, Uncommon: 5, Rare: 9 }, 'Unexpected expansion G rarity counts');
  assert.deepEqual(tally(expansionH, 'kind'), { creature: 19, item: 7 }, 'Unexpected expansion H kind counts');
  assert.deepEqual(tally(expansionH, 'rarity'), { Common: 6, Uncommon: 9, Rare: 11 }, 'Unexpected expansion H rarity counts');
  assert.deepEqual(tally(expansionI, 'kind'), { creature: 4, item: 3, spell: 3 }, 'Unexpected expansion I kind counts');
  assert.deepEqual(tally(expansionI, 'rarity'), { Common: 1, Uncommon: 2, Rare: 7 }, 'Unexpected expansion I rarity counts');
  assert.deepEqual(tally(expansionJ, 'kind'), { creature: 6, spell: 2 }, 'Unexpected expansion J kind counts');
  assert.deepEqual(tally(expansionJ, 'rarity'), { Uncommon: 5, Rare: 3 }, 'Unexpected expansion J rarity counts');
  assert.deepEqual(tally(expansionK, 'kind'), { creature: 5, item: 6 }, 'Unexpected expansion K kind counts');
  assert.deepEqual(tally(expansionK, 'rarity'), { Common: 3, Uncommon: 4, Rare: 4 }, 'Unexpected expansion K rarity counts');
  assert.deepEqual(tally(expansionL, 'kind'), { creature: 1, item: 1 }, 'Unexpected expansion L kind counts');
  assert.deepEqual(tally(expansionL, 'rarity'), { Uncommon: 1, Rare: 1 }, 'Unexpected expansion L rarity counts');
  const kindCounts = tally(Object.values(playable.deckCardsById), 'kind');
  const rarityCounts = tally(Object.values(playable.deckCardsById), 'rarity');
  assert.deepEqual(kindCounts, { creature: 244, item: 77, spell: 150 });
  assert.deepEqual(rarityCounts, { Common: 170, Uncommon: 155, Rare: 146 });
  assert.deepEqual(coverage.summary.playableByKind, kindCounts, 'Coverage has stale live kind totals');
  assert.deepEqual(coverage.summary.playableByRarity, rarityCounts, 'Coverage has stale live rarity totals');

  const priceState = createInitialState();
  priceState.territories[1].owner = 'rival';
  priceState.territories[1].creature = { instance: { cardId: 'card_26' }, health: playable.cardsById.card_26.health };
  for (const id of approvedExpansionOIds) {
    const definition = playable.cardsById[id];
    const price = quoteCardCost(priceState, 'player', definition, playable.cardsById, handCardUse(definition.kind));
    assert.equal(price.cost, cards.get(id).titheCostCrystals, `${id} does not match its Tithe reference cost`);
    const endpoints = [hitTransformationTargetId(id), survivingEquipmentTransformationTargetId(id), spellEffect(id)?.resultCardId].filter(Boolean);
    assert.deepEqual([...new Set(endpoints)], coverageById.get(id).targetDependencies, `${id} has stale C4 fixed transformation endpoints`);
  }
  const defeatReplacements = {
    card_22: { kind: 'board', cardId: 'card_56' },
    card_30: { kind: 'board', cardId: 'card_18' },
    card_95: { kind: 'hand' },
    card_295: { kind: 'board', cardId: 'card_50' },
  };
  for (const id of approvedExpansionPIds) {
    const definition = playable.cardsById[id];
    const price = quoteCardCost(priceState, 'player', definition, playable.cardsById, handCardUse(definition.kind));
    assert.equal(price.cost, cards.get(id).titheCostCrystals, `${id} does not match its Tithe reference cost`);
    const replacement = combatReplacementDefinition(id);
    assert.deepEqual(replacement, defeatReplacements[id], `${id} has a missing or incorrect defeat replacement`);
    assert.deepEqual(coverageById.get(id).targetDependencies, replacement.cardId ? [replacement.cardId] : [],
      `${id} has stale C5 fixed replacement endpoints`);
    if (replacement.cardId) assert.equal(playable.deckCardsById[replacement.cardId]?.kind, 'creature', `${id} needs a playable replacement creature`);
    if (definition.printedText.includes('Does not claim tolls.')) {
      assert(hasAbility(id, ABILITY.DEFENSIVE) && creatureRuleGates(id)?.doesNotClaimTolls, `${id} is missing its board restrictions`);
    }
  }

  const dragonSection = section(markdown, '#### Random pools', '#### Wall Shape');
  const dragonIds = [...dragonSection.matchAll(/^\| [^|]+ \((card_\d+)\) \|$/gm)].map(([, id]) => id);
  assert.equal(new Set(dragonIds).size, 5, 'The GDD must identify five distinct Dragon Egg outcomes');
  assert.equal(activatedAbility('card_14')?.operation, 'transform', 'Dragon Egg must use permanent evolution');
  assert.deepEqual(activatedAbility('card_14')?.resultCardIds, dragonIds, 'Dragon Egg outcomes differ from the GDD');
  const wallSection = section(markdown, '#### Wall Shape', '#### Named transformations and creation paths');
  const wallIds = Object.fromEntries([...wallSection.matchAll(/^\| (\w+) \| [^|]+ \((card_\d+)\) \|$/gm)]
    .map(([, affinity, id]) => [affinity, id]));
  assert.deepEqual(Object.keys(wallIds), ['Neutral', ...ordinaryElements], 'The GDD must give a wall for each affinity');
  assert.equal(spellEffect('card_475')?.operation, 'transform', 'Wall Shape must use permanent transformation');
  assert.deepEqual(spellEffect('card_475')?.affinityResults, wallIds, 'Wall Shape outcomes differ from the GDD');
  for (const [affinity, id] of Object.entries(wallIds)) {
    assert.equal(playable.deckCardsById[id]?.element, affinity, `${id} must match its Wall Shape affinity`);
    assert(hasAbility(id, ABILITY.DEFENSIVE), `${id} must be Defensive`);
  }
  const transformationEndpoints = { card_14: dragonIds, card_475: Object.values(wallIds) };
  for (const id of approvedExpansionQIds) {
    const definition = playable.cardsById[id];
    const price = quoteCardCost(priceState, 'player', definition, playable.cardsById, handCardUse(definition.kind));
    assert.equal(price.cost, cards.get(id).titheCostCrystals, `${id} does not match its Tithe reference cost`);
    assert.deepEqual(coverageById.get(id).targetDependencies, transformationEndpoints[id], `${id} has stale finite transformation endpoints`);
    for (const endpoint of transformationEndpoints[id]) {
      assert.equal(playable.deckCardsById[endpoint]?.kind, 'creature', `${id} needs fully supported ordinary creature ${endpoint}`);
    }
  }
  for (const id of [...approvedExpansionRIds, ...approvedExpansionSIds, ...approvedExpansionTIds, ...approvedExpansionUIds, ...approvedExpansionVIds,
    ...approvedRivalOnlyIds]) {
    const definition = playable.cardsById[id];
    const price = quoteCardCost(priceState, 'player', definition, playable.cardsById, handCardUse(definition.kind));
    assert.equal(price.cost, cards.get(id).titheCostCrystals, `${id} Tithe reference differs from GDD v1.2`);
  }

  for (const id of ids) {
    const master = cards.get(id);
    assert(master?.sourceAvailability === 'ordinary', `Invalid master entry for enabled ordinary card ${id}`);
    assert.deepEqual(playable.cardsById[id], projectDefinition(master), `${id} runtime definition differs from its master definition`);
    checkActivationHandler(playable.cardsById[id]);
    const activation = activatedAbility(id);
    if (activation?.operation === 'transform' && !activation.randomCreature && !Object.hasOwn(transformationEndpoints, id)) {
      const endpoints = [activation.resultCardId, activation.targetCardId].filter(endpoint => endpoint && endpoint !== id);
      assert.deepEqual(new Set(endpoints), new Set(coverageById.get(id).targetDependencies), `${id} transformation dependencies differ from its registration`);
      if (id === 'card_136') {
        assert(activation.highestPermanentMaxHealth, 'Elder Mimic needs the deployed highest permanent Max Health selection');
      } else {
        assert.equal(playable.cardsById[activation.resultCardId]?.kind, 'creature', `${id} needs a supported creature result`);
      }
    }
  }
  for (const id of fixedIds) assert.equal(playable.cardsById[id], fixed.cardsById[id], `${id} foundation definition was replaced`);
  for (const id of approvedRivalOnlyIds) {
    const master = cards.get(id);
    assert.equal(master?.sourceAvailability, 'special', `${id} is not a reserved Special definition`);
    assert.deepEqual(playable.cardsById[id], projectDefinition(master), `${id} Rival-only definition differs from the master`);
    assert(coverageById.get(id).availability.requiresExplicitRivalRecipe, `${id} must require explicit Rival deck inclusion`);
    checkActivationHandler(playable.cardsById[id]);
  }
  for (const id of approvedGeneratedIds) {
    const master = cards.get(id);
    assert.equal(master?.sourceAvailability, 'generated', `${id} is not a named generated definition`);
    assert.deepEqual(playable.cardsById[id], projectDefinition(master), `${id} generated definition differs from the master`);
    const sourceIds = coverageById.get(id).availability.namedCreationSourceIds;
    assert(sourceIds.length > 0 && sourceIds.every(sourceId => coverageById.get(sourceId).targetDependencies.includes(id) &&
      playable.cardsById[sourceId]), `${id} has no supported named creation path`);
    checkActivationHandler(playable.cardsById[id]);
  }
  assert.equal(equipmentBonuses('card_293').temporaryFormId, 'card_293_1', 'Shape Belt must name the registered Reed Stalker form');

  const starter = readRecipe(section(markdown, '## Addendum A', '## Addendum B'), cards);
  const rival = readRecipe(section(markdown, '## Addendum D'), cards);
  assert.deepEqual(playable.decksById.starter_fire_earth.recipe, starter, 'Starter recipe differs from Addendum A');
  assert.deepEqual(playable.decksById.rival_fixed.recipe, rival, 'Rival recipe differs from Addendum D');

  const savedDeck = { id: 'test', name: 'Test', cards: { ...starter } };
  const profile = { selectedDeckId: savedDeck.id, decks: { [savedDeck.id]: savedDeck }, collection: { ...starter } };
  savedDeck.cards.card_16 = 1;
  const legacyDeckCandidates = [expansionF, expansionG, expansionH, expansionI, expansionJ, expansionK].map(([card]) => card);
  for (const newOrdinary of [...legacyDeckCandidates, ...expansionL, ...expansionM, ...expansionN, ...expansionO, ...expansionP, ...expansionQ,
    ...expansionR, ...expansionS, ...expansionT, ...expansionU, ...expansionV]) {
    savedDeck.cards[newOrdinary.id] = 1;
    profile.collection[newOrdinary.id] = 1;
    assert(resolveSelectedDeck(profile, playable.deckCardsById).ok, `${newOrdinary.id} was rejected from a legal saved deck`);
    delete savedDeck.cards[newOrdinary.id];
  }
  for (const blockedId of [...approvedRivalOnlyIds, ...approvedGeneratedIds]) {
    savedDeck.cards[blockedId] = 1;
    profile.collection[blockedId] = 1;
    const result = resolveSelectedDeck(profile, playable.deckCardsById);
    assert(!result.ok && result.problems.some((problem) => problem.includes(blockedId)), `${blockedId} entered a starting deck`);
    delete savedDeck.cards[blockedId];
  }
}

const [catalog, references, fixed, expansionA, expansionB, expansionC, expansionD, expansionE, expansionF, expansionG, expansionH, expansionI, expansionJ,
  expansionK, expansionL, expansionM, expansionN, expansionO, expansionP, expansionQ, expansionR, expansionS, finalAssets, rivalOnly, generated, coverage, markdown] = await Promise.all([
  readJson('docs/catalog/cards.json'),
  readJson('docs/catalog/card-references.json'),
  readJson('Power_Crystals_Fixed_Decks.json'),
  readJson('assets/power-crystals-expansion-a.json'),
  readJson('assets/power-crystals-expansion-b.json'),
  readJson('assets/power-crystals-expansion-c.json'),
  readJson('assets/power-crystals-expansion-d.json'),
  readJson('assets/power-crystals-expansion-e.json'),
  readJson('assets/power-crystals-expansion-f.json'),
  readJson('assets/power-crystals-expansion-g.json'),
  readJson('assets/power-crystals-expansion-h.json'),
  readJson('assets/power-crystals-expansion-i.json'),
  readJson('assets/power-crystals-expansion-j.json'),
  readJson('assets/power-crystals-expansion-k.json'),
  readJson('assets/power-crystals-expansion-l.json'),
  readJson('assets/power-crystals-expansion-m.json'),
  readJson('assets/power-crystals-expansion-n.json'),
  readJson('assets/power-crystals-expansion-o.json'),
  readJson('assets/power-crystals-expansion-p.json'),
  readJson('assets/power-crystals-expansion-q.json'),
  readJson('assets/power-crystals-expansion-r.json'),
  readJson('assets/power-crystals-expansion-s.json'),
  Promise.all(['t', 'u', 'v'].map(suffix => readJson(`assets/power-crystals-expansion-${suffix}.json`))),
  readJson('assets/power-crystals-rival-only.json'),
  readJson('assets/power-crystals-generated.json'),
  readJson('docs/catalog/implementation-coverage.json'),
  read('docs/Power_Crystals_GDD_v1_2.md'),
]);

const cardsById = compareDefinitions(catalog, markdown);
checkReferences(references, cardsById, markdown);
checkPlayableCatalog(fixed, expansionA, expansionB, expansionC, expansionD, expansionE, expansionF, expansionG, expansionH, expansionI, expansionJ,
  expansionK, expansionL, expansionM, expansionN, expansionO, expansionP, expansionQ, expansionR, expansionS, finalAssets, rivalOnly, generated, coverage, cardsById, markdown);

console.log('487 definitions match GDD v1.2 (253 creatures, 78 items, 156 spells).');
console.log('170 Common, 155 Uncommon, 146 Rare, 16 Special (including five generated forms).');
console.log(`Ten dual-affinity creatures, 54 status spells, ${references.references.length} indexed reference entries and ${references.aliases.length} aliases checked.`);
console.log(`${coverage.summary.currentlyPlayable} ordinary playable definitions in the match, deck and reward pools (32 foundation, ${coverage.increments.filter(increment => increment.activatedOrdinaryCardIds).map(increment => `${increment.activatedOrdinaryCardIds.length} in increment ${increment.increment}`).join(', ')}).`);
console.log('All enabled cards have matching handler registrations where their printed abilities require them.');
console.log(`${rivalOnly.cards.length} reserved Rival-only definitions verified separately from the ordinary pools.`);
console.log(`${generated.cards.length} named generated definitions verified separately from the starting deck and reward pools.`);
const { creature, item, spell } = coverage.summary.playableByKind;
const { Common, Uncommon, Rare } = coverage.summary.playableByRarity;
console.log(`${creature} creatures, ${item} items, ${spell} spells. ${Common} Common, ${Uncommon} Uncommon, ${Rare} Rare. Both original 50-card recipes verified.`);
