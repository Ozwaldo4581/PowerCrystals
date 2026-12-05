import { affinitiesOf } from './affinities.js';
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

const fusionPaths = Object.freeze({
  card_23: Object.freeze({ assist: 'card_51', result: 'card_23_1' }),
  card_51: Object.freeze({ assist: 'card_23', result: 'card_23_1' }),
  card_23_1: Object.freeze({ assist: 'card_6', result: 'card_6_1' }),
});

export function golemFusionTargetId(hostCardId, assistCardId) {
  const path = fusionPaths[hostCardId];
  return path?.assist === assistCardId ? path?.result : undefined;
}

function permanentCreatureChange(instance, definition, previous, { controller, spaceId, status, source }) {
  if (!instance || definition?.kind !== 'creature' || !definition.id) return null;
  const next = creatureWithPrintedStats(instance, definition);
  const event = {
    type: 'permanent_transformation', controller, spaceId, instanceId: instance.instanceId,
    fromCardId: instance.cardId, toCardId: next.instance.cardId, previousStats: Object.freeze(creatureStats(previous)),
    stats: Object.freeze(creatureStats(next)), clearedStatusId: status?.id ?? null,
    ...(source && { source: Object.freeze({ ...source }) }),
  };
  return { next, event };
}

/** Apply a validated permanent transformation to a living resident in its existing territory. */
export function transformBoardCreature(state, spaceId, definition, source) {
  const tile = state.territories[spaceId];
  const creature = tile?.creature;
  if (!tile?.owner || !creature || creature.health <= 0) return null;
  const change = permanentCreatureChange(creature.instance, definition, creature, {
    controller: tile.owner, spaceId, status: tile.status, source,
  });
  if (!change) return null;
  clearStatus(state, 'territory', spaceId, 'when its creature transformed');
  Object.assign(creature, change.next);
  return Object.freeze(change.event);
}

const definitionSummary = (cardId, definition, stats) => Object.freeze({
  cardId, cardName: definition?.name ?? cardId, affinities: Object.freeze([...affinitiesOf(definition)]), ...stats,
});

/** Build an equivalent permanent change for a reserved combatant, without touching live state. */
export function transformCombatCreature(fighter, definition, { spaceId, role, phase, sourceCardId }) {
  if (fighter.alive === false) return null;
  const { permanentAttack: attack, permanentMaxHealth: maxHealth, exposedBaseHealth, suppressedBaseHealth,
    permanentCurrentHealth, identity = captureCreatureIdentity(), combatForm, combatStatus } = fighter;
  const prepared = exposedBaseHealth !== undefined;
  const health = prepared ? Math.min(maxHealth, exposedBaseHealth + (suppressedBaseHealth ?? 0)) : permanentCurrentHealth;
  const change = permanentCreatureChange(fighter.instance, definition, { attack, health, maxHealth }, {
    controller: fighter.controller, spaceId, status: combatStatus,
  });
  if (!change) return null;
  const { next, event } = change;
  const { stats: permanentStats, ...provenance } = event;
  const from = definitionSummary(event.fromCardId, identity.permanentDefinition, event.previousStats);
  const to = definitionSummary(event.toCardId, definition, permanentStats);
  const combatDefinitionChanged = !combatForm;
  const affinityChanged = combatDefinitionChanged && !fighter.equipment?.affinityOverride;
  const changed = {
    ...fighter, instance: next.instance, permanentAttack: next.attack, permanentCurrentHealth: next.health,
    permanentMaxHealth: next.maxHealth, combatStatus: null,
    ...(prepared && { exposedBaseHealth: next.health, suppressedBaseHealth: 0 }),
    ...(combatDefinitionChanged && { cardId: to.cardId, cardName: to.cardName }),
    ...(affinityChanged && { affinities: to.affinities, affinity: to.affinities.join(' + ') }),
  };
  const newIdentity = Object.freeze({ ...identity, permanentDefinition: definition,
    combatDefinition: combatDefinitionChanged ? definition : identity.combatDefinition });
  // Preparation builds plain snapshots. After it, catalog references stay out of replay frames.
  const replacement = prepared ? withCreatureIdentity(changed, newIdentity) : Object.freeze({ ...changed, identity: newIdentity });
  return { fighter: replacement, event: Object.freeze({ ...provenance, permanentStats, from, to, phase, role, sourceCardId,
    sourceInstanceId: fighter.instanceId, combatDefinitionChanged }) };
}
