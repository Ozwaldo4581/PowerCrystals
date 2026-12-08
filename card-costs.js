import { activeGlobalSources, deployedCreatureSources } from './deployed-effects.js';
import { getParticipantStatus, hasParticipantStatus } from './shared-status.js';
import { matchCardDefinition } from './playtest-cards.js';

export const CARD_USE = Object.freeze({ DEPLOYMENT: 'deployment', EQUIPMENT: 'equipment', SPELL: 'spell' });

export function handCardUse(kind) {
  if (kind === 'creature') return CARD_USE.DEPLOYMENT;
  return kind === 'item' ? CARD_USE.EQUIPMENT : CARD_USE.SPELL;
}

function freeSummonsSpaces(state, definition, cardsById) {
  return deployedCreatureSources(state).filter(({ cardId }) => cardsById[cardId]?.costCrystals > definition.costCrystals)
    .map(({ spaceId }) => spaceId);
}

/** Quote crystals only. Ownership and discard requirements use the separate card-use rules. */
export function quoteCardCost(state, actor, definition, cardsById, usage, adjustment = 0) {
  const printedCost = matchCardDefinition(state, definition).costCrystals;
  const participant = state.participants[actor];
  const rarity = definition.rarity;
  const titheFactor = rarity === 'Uncommon' ? 1.5 : rarity === 'Rare' || rarity === 'Special' ? 2 : 1;
  const multipliers = [];
  if (titheFactor > 1) {
    const sources = activeGlobalSources(state, 'tithe');
    if (sources.length) multipliers.push({ label: 'Tithe Stone', factor: titheFactor, sourceSpaceIds: sources.map(source => source.spaceId) });
  }
  if (hasParticipantStatus(participant, 'double-cost') && (definition.kind === 'creature' || definition.kind === 'item')) {
    multipliers.push({ label: 'Double Cost', factor: 2, sourceSpaceIds: [] });
  }

  const multiplied = multipliers.reduce((cost, { factor }) => cost * factor, printedCost);
  const roundedCost = Math.max(0, Math.floor(multiplied + adjustment));
  const freeSummons = hasParticipantStatus(participant, 'free-summons') && usage === CARD_USE.DEPLOYMENT && definition.kind === 'creature' ?
    freeSummonsSpaces(state, definition, cardsById) : [];
  const freeCasting = getParticipantStatus(participant, 'free-casting');
  const cost = freeCasting || freeSummons.length ? 0 : roundedCost;
  return { printedCost, cost, multipliers, freeSummons, ...(freeCasting && { freeCasting }) };
}
