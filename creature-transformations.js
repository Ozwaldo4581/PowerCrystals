import { affinitiesOf } from './affinities.js';
import { compatibleAttachment, discardAttachment } from './attachments.js';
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
  if (!compatibleAttachment(creature.attachment, definition)) discardAttachment(state, creature);
  Object.assign(creature, change.next);
  return Object.freeze(change.event);
}

const definitionSummary = (cardId, definition, stats) => Object.freeze({
  cardId, cardName: definition?.name ?? cardId, affinities: Object.freeze([...affinitiesOf(definition)]), ...stats,
});

function combatFormSummary(fighter) {
  return Object.freeze({
    cardId: fighter.cardId, cardName: fighter.cardName, affinities: Object.freeze([...affinitiesOf(fighter)]),
    attack: fighter.currentBaseAttack ?? fighter.permanentAttack,
    health: fighter.exposedBaseHealth + fighter.temporaryBonusHealth,
    maxHealth: fighter.currentMaxHealth ?? fighter.permanentMaxHealth,
  });
}

export function applyCombatBaseAttackDelta(fighter, delta) {
  // Earlier assignments replaced the contribution from base Attack.
  if (fighter.hitAttackAssigned || fighter.attackContributions?.some(entry => entry.operation === 'set')) return;
  const before = fighter.unclampedCombatAttack ?? fighter.attackContributions?.at(-1)?.after ?? fighter.combatAttack;
  fighter.unclampedCombatAttack = before + delta;
  fighter.combatAttack = Math.max(0, fighter.unclampedCombatAttack);
}

/** Build an equivalent permanent change for a reserved combatant, without touching live state. */
export function transformCombatCreature(fighter, definition, { spaceId, role, phase, sourceCardId, source, attempt, allowProvisional }) {
  // The caller excludes explicit or confirmed destruction before allowing a Hit reset.
  if (fighter.alive === false && !allowProvisional) return null;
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
  const { currentBaseAttack, currentMaxHealth, ...permanentFormFighter } = fighter;
  const changed = {
    ...(combatDefinitionChanged ? permanentFormFighter : fighter),
    instance: next.instance, permanentAttack: next.attack, permanentCurrentHealth: next.health,
    permanentMaxHealth: next.maxHealth, combatStatus: null,
    ...(prepared && { exposedBaseHealth: next.health, suppressedBaseHealth: 0 }),
    ...(combatDefinitionChanged && { cardId: to.cardId, cardName: to.cardName }),
    ...(affinityChanged && { affinities: to.affinities, affinity: to.affinities.join(' + ') }),
  };
  if (source && prepared) {
    // Retain the remaining terrain and temporary buffers from the original preparation.
    changed.alive = next.health > 0;
    const delta = next.attack - (currentBaseAttack ?? attack);
    if (combatDefinitionChanged && delta !== 0) applyCombatBaseAttackDelta(changed, delta);
  }
  const newIdentity = Object.freeze({ ...identity, permanentDefinition: definition,
    combatDefinition: combatDefinitionChanged ? definition : identity.combatDefinition });
  // Preparation builds plain snapshots. After it, catalog references stay out of replay frames.
  const replacement = prepared ? withCreatureIdentity(changed, newIdentity) : Object.freeze({ ...changed, identity: newIdentity });
  return { fighter: replacement, event: Object.freeze({ ...provenance, permanentStats, from, to, phase, role, sourceCardId,
    sourceInstanceId: source?.instanceId ?? fighter.instanceId, combatDefinitionChanged,
    ...(source && { source: Object.freeze(source), currentFrom: combatFormSummary(fighter), currentTo: combatFormSummary(changed),
      retainedEquipment: fighter.equipment?.instance ?? null }), ...(attempt !== undefined && { attempt }) }) };
}
