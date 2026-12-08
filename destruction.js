import { CONFIG } from './config.js';
import { discardAttachment } from './attachments.js';
import { addFreshHandCard, returnToHand } from './direct-hand-effects.js';
import { ownedTerrainCount } from './economy.js';
import { clearStatus, consumeStatus } from './shared-status.js';
import { applyBankCredit, creatureRuleGates } from './status-rule-gates.js';

/** Read the permanent identity of the latest confirmed death, independently of the resettable count. */
export function lastDestroyedCreature(state) {
  return state.destructionHistory?.at(-1)?.instance ?? state.lastDestroyedCreature;
}

/** Record a confirmed death, preserving the legacy instance ledger for match audits. */
export function recordCreatureDestruction(state, death, { source, previousStats, defeated, coalGolemAward }) {
  const { instance } = death;
  if (state.creatureDeaths.some(record => record.instance.instanceId === instance.instanceId)) return null;
  state.creatureDeaths.push(Object.freeze(death));
  state.destructionCount++;
  const record = Object.freeze({ ...death, cardId: instance.cardId,
    source: Object.freeze(source), previousStats: Object.freeze(previousStats), ...(defeated && { defeated }),
    ...(coalGolemAward && { coalGolemAward: Object.freeze(coalGolemAward) }) });
  state.destructionHistory.push(record);
  return record;
}

/** Remove a deployed creature only when the effect explicitly causes destruction. */
export function destroyBoardCreature(state, spaceId, { kind = 'spell', actor, cardId, previousStats, project = false } = {}) {
  const tile = state.territories[spaceId];
  if (!tile?.creature || !tile.owner) return null;
  const { instance, attack, health, maxHealth } = tile.creature;
  const effectDestruction = kind === 'spell' || kind === 'activated-ability';
  const fireCount = effectDestruction && instance.cardId === 'card_70' ? ownedTerrainCount(state, tile.owner, 'Fire') : null;
  const coalGolemAward = fireCount === null ? null : { controller: tile.owner, fireCount, amount: 50 * fireCount };
  const death = { controller: tile.owner, instance, kind, ...(kind === 'spell' && { spellId: cardId }), spaceId };
  const record = recordCreatureDestruction(state, death, { source: { kind, actor, cardId },
    previousStats: previousStats ?? { attack, health, maxHealth }, coalGolemAward });
  if (!record) return null;
  if (effectDestruction) {
    if (coalGolemAward) applyBankCredit(state, coalGolemAward.controller, coalGolemAward.amount, 'Coal Golem');
    if (tile.status?.id === 'death-bounty') {
      applyBankCredit(state, tile.status.appliedBy, 5 * record.previousStats.maxHealth, 'Death Bounty');
      consumeStatus(state, 'territory', spaceId, 'spell-destruction', 'on destruction');
    }
    if (creatureRuleGates(instance.cardId)?.returnsOnEffectDestruction) {
      const participant = state.participants[tile.owner];
      const zone = project ? returnToHand(participant, { cardId: instance.cardId, instanceId: `projected:return:${instance.instanceId}` }) :
        addFreshHandCard(participant, instance.cardId, undefined, state).zone;
      const destination = zone === 'hand' ? 'to hand as a fresh copy' : 'to spent because its owner’s hand was full';
      state.log.push({ round: state.round, text: `${participant.name}'s Toll Imp returned ${destination}.`, kind: 'return' });
    }
  }
  clearStatus(state, 'territory', spaceId, 'on destruction');
  discardAttachment(state, tile.creature);
  tile.creature.health = 0;
  Object.assign(tile, { owner: null, creature: null, level: CONFIG.territoryStartLevel });
  state.commandSpaces = state.commandSpaces.filter(id => id !== spaceId);
  return record;
}

/** Reset the shared formula count without removing destruction provenance. */
export function resetDestructionCount(state) {
  const previous = state.destructionCount;
  state.destructionCount = 0;
  return previous;
}
