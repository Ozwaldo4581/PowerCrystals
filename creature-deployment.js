import { ABILITY, hasAbility } from './combat-abilities.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { hasSummoningConditions, quoteCardUseRequirements } from './card-use-requirements.js';
import { creatureTerrainReason } from './creature-placement.js';
import { ownedTerrainCount } from './economy.js';
import { creatureCardUseReason, deploymentRequirements } from './status-rule-gates.js';

const reject = reason => ({ ok: false, reason });

export function checkDeployment(state, actor, site, instanceId, cardsById, discardInstanceIds, invading = false,
  { budget = state.participants[actor].crystals, noSummoningConditions = false } = {}) {
  const participant = state.participants[actor];
  const instance = participant.hand.find(card => card.instanceId === instanceId);
  if (!instance) return reject('Select a creature from your own hand.');
  const definition = cardsById?.[instance.cardId];
  if (definition?.kind !== 'creature') return reject(invading ? 'Only creatures can invade.' : 'Only creatures can be deployed.');
  const creatureUseReason = creatureCardUseReason(participant);
  if (creatureUseReason) return reject(creatureUseReason);
  if (invading && hasAbility(instance.cardId, ABILITY.DEFENSIVE)) return reject(`${definition.name} is Defensive and cannot invade.`);
  const terrainReason = creatureTerrainReason(definition, site.territory.element);
  if (terrainReason) return reject(terrainReason);
  if (noSummoningConditions && hasSummoningConditions(definition)) {
    return reject(`${definition.name} has summoning conditions.`);
  }
  const price = quoteCardCost(state, actor, definition, cardsById, CARD_USE.DEPLOYMENT);
  const { cost } = price;
  if (budget < cost) return { ...reject(`Requires ${cost} crystals; you have ${budget}.`), cost, price };
  const quote = quoteCardUseRequirements(deploymentRequirements(state, definition), participant.hand, instance,
    element => ownedTerrainCount(state, actor, element), discardInstanceIds);
  return quote.ok ? { ...site, ...quote, instance, definition, cost, price } : quote;
}

export function payDeployment(state, actor, { instance, cost, discards }) {
  const participant = state.participants[actor];
  const removed = new Set([instance, ...discards]);
  participant.crystals -= cost;
  participant.hand = participant.hand.filter(card => !removed.has(card));
  participant.spent.push(...discards);
  if (instance.instanceId === state.selectedInstanceId || discards.some(copy => copy.instanceId === state.selectedInstanceId)) {
    state.selectedInstanceId = null;
  }
}
