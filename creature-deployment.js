import { ABILITY, hasAbility } from './combat-abilities.js';
import { discardAttachment } from './attachments.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { hasSummoningConditions, quoteCardUseRequirements } from './card-use-requirements.js';
import { creatureTerrainReason } from './creature-placement.js';
import { deployedCreatureSources, hasGlobalEffect } from './deployed-effects.js';
import { creatureWithPrintedStats } from './creature-transformations.js';
import { ownedTerrainCount } from './economy.js';
import { clearStatus } from './shared-status.js';
import { creatureCardUseReason, deploymentRequirements } from './status-rule-gates.js';
import { markCreatureEntry } from './turn-allowances.js';

const reject = reason => ({ ok: false, reason });

export function creatureDefinitionDeploymentReason(state, definition, { outgoingCreatureId } = {}) {
  if (!hasGlobalEffect(state, 'solitude')) return null;
  const duplicate = deployedCreatureSources(state).some(({ cardId, instanceId }) =>
    cardId === definition.id && instanceId !== outgoingCreatureId);
  return duplicate ? `Solitude Stone prevents deploying ${definition.name} while another copy is on the board.` : null;
}

export function checkDeployment(state, actor, site, instanceId, cardsById, discardInstanceIds, invading = false,
  { budget = state.participants[actor].crystals, noSummoningConditions = false, outgoingCreatureId } = {}) {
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
  const duplicateReason = creatureDefinitionDeploymentReason(state, definition, { outgoingCreatureId });
  if (duplicateReason) return reject(duplicateReason);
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

/** Replace an occupied creature after the caller validates the exchange and its payment. */
export function exchangeDeployedCreature(state, spaceId, deployment, returnFresh) {
  const tile = state.territories[spaceId];
  const { owner, creature } = tile;
  const outgoing = creature.instance;
  payDeployment(state, owner, deployment);
  discardAttachment(state, creature);
  const returned = returnFresh ? returnFresh(owner, outgoing.cardId) : null;
  if (!returnFresh) state.participants[owner].hand.push(outgoing);
  clearStatus(state, 'territory', spaceId, 'when the creature left');
  tile.creature = markCreatureEntry(state, owner, creatureWithPrintedStats(deployment.instance, deployment.definition));
  return { outgoing, returned };
}
