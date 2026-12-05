import { clearStatus } from './shared-status.js';

/** Printed definitions are immutable catalog entries. The match instance is tracked separately. */
export function captureCreatureIdentity(definition) {
  return Object.freeze({ enteringDefinition: definition, permanentDefinition: definition, combatDefinition: definition });
}

/** Keep catalog references available to rules without including them in combat records or projections. */
export function withCreatureIdentity(fighter, identity) {
  return identity ? Object.defineProperty(fighter, 'identity', { value: identity }) : fighter;
}

const creatureStats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });

/** A permanent change replaces the card ID while keeping the existing match copy ID. */
export function creatureWithPrintedStats(instance, definition) {
  const cardId = definition.id ?? instance.cardId;
  const currentInstance = cardId === instance.cardId ? instance : Object.freeze({ ...instance, cardId });
  return { instance: currentInstance, ...creatureStats(definition) };
}

/** Apply a validated permanent transformation to a living resident in its existing territory. */
export function transformBoardCreature(state, spaceId, definition, source) {
  const tile = state.territories[spaceId];
  const creature = tile?.creature;
  if (!tile?.owner || !creature || creature.health <= 0 || definition?.kind !== 'creature' || !definition.id) return null;

  const original = creature.instance;
  const previousStats = Object.freeze(creatureStats(creature));
  const next = creatureWithPrintedStats(original, definition);
  const clearedStatus = clearStatus(state, 'territory', spaceId, 'when its creature transformed');
  Object.assign(creature, next);

  return Object.freeze({ type: 'permanent_transformation', controller: tile.owner, spaceId,
    instanceId: original.instanceId, fromCardId: original.cardId, toCardId: next.instance.cardId,
    previousStats, stats: Object.freeze(creatureStats(next)), clearedStatusId: clearedStatus?.id ?? null,
    ...(source && { source: Object.freeze({ ...source }) }) });
}
