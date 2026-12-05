import { CONFIG } from './config.js';

/** Record a confirmed death, preserving the legacy instance ledger for match audits. */
export function recordCreatureDestruction(state, death, { source, previousStats }) {
  const { instance } = death;
  if (state.creatureDeaths.some(record => record.instance.instanceId === instance.instanceId)) return null;
  state.creatureDeaths.push(Object.freeze(death));
  state.destructionCount++;
  const record = Object.freeze({ ...death, cardId: instance.cardId,
    source: Object.freeze(source), previousStats: Object.freeze(previousStats) });
  state.destructionHistory.push(record);
  return record;
}

/** Remove a deployed creature only when the effect explicitly causes destruction. */
export function destroyBoardCreature(state, spaceId, { kind = 'spell', actor, cardId, previousStats } = {}) {
  const tile = state.territories[spaceId];
  if (!tile?.creature || !tile.owner) return null;
  const { instance, attack, health, maxHealth } = tile.creature;
  const death = { controller: tile.owner, instance, kind, ...(kind === 'spell' && { spellId: cardId }), spaceId };
  const record = recordCreatureDestruction(state, death, { source: { kind, actor, cardId },
    previousStats: previousStats ?? { attack, health, maxHealth } });
  if (!record) return null;
  tile.creature.health = 0;
  Object.assign(tile, { owner: null, creature: null, level: CONFIG.territoryStartLevel });
  delete tile.status;
  state.commandSpaces = state.commandSpaces.filter(id => id !== spaceId);
  return record;
}

/** Reset the shared formula count without removing destruction provenance. */
export function resetDestructionCount(state) {
  const previous = state.destructionCount;
  state.destructionCount = 0;
  return previous;
}
