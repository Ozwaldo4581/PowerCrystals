import { affinitiesOf } from './affinities.js';
import { captureCreatureIdentity, withCreatureIdentity } from './creature-transformations.js';

const innateReplacements = Object.freeze({
  card_22: Object.freeze({ kind: 'board', cardId: 'card_56' }),
  card_30: Object.freeze({ kind: 'board', cardId: 'card_18' }),
  card_95: Object.freeze({ kind: 'hand' }),
});
const equipmentReplacements = Object.freeze({
  card_295: Object.freeze({ kind: 'board', cardId: 'card_50' }),
});

const ruleFor = (registry, cardId) => Object.hasOwn(registry, cardId) ? registry[cardId] : undefined;
export const combatReplacementDefinition = cardId => ruleFor(innateReplacements, cardId) ?? ruleFor(equipmentReplacements, cardId);

/** Freeze the current slot and ability source at this defeat's eligibility boundary. */
export function quoteDefeatReplacement(context, role, defeated) {
  const fighter = context.fighters[role];
  const equipment = fighter.equipment?.instance ?? null;
  const options = [
    { kind: 'equipment', ...equipment },
    { kind: 'creature', cardId: defeated.cardId, instanceId: defeated.instanceId },
  ];
  for (const source of options) {
    const rule = ruleFor(source.kind === 'equipment' ? equipmentReplacements : innateReplacements, source.cardId);
    if (!rule || context.effectSuppressed(role, 'defeat_effect', source.kind) ||
      context.afterCombatBlocked?.(role, 'defeat_effect', source.kind, source.cardId)) continue;
    // An acquired self-return restores the destroyed instance's underlying definition.
    const definition = context.encounter.cardDefinitions?.[rule.cardId ?? defeated.permanentCardId];
    if (definition?.kind === 'creature') return { kind: rule.kind, definition, source: Object.freeze(source), equipment };
  }
  return null;
}

export function replacementSnapshot(instance, definition) {
  const { name: cardName, attack, health, maxHealth } = definition;
  return Object.freeze({ ...instance, cardName, attack, health, maxHealth, affinities: Object.freeze([...affinitiesOf(definition)]) });
}

/** A new combat occupant has only its printed base components and the controller's ongoing player status. */
export function revivedFighter(previous, instance, definition, snapshot) {
  const { controller, combatEffectsDisabled, playerStatusId } = previous;
  const { cardId, cardName, instanceId, attack, health, maxHealth, affinities } = snapshot;
  return withCreatureIdentity({
    controller, cardId, cardName, instanceId, instance, affinities, affinity: affinities.join(' + '),
    permanentAttack: attack, permanentCurrentHealth: health, permanentMaxHealth: maxHealth,
    combatAttack: attack, exposedBaseHealth: health, suppressedBaseHealth: 0, temporaryBonusHealth: 0, terrainBonusHealth: 0,
    combatStatus: null, equipment: null, equipmentAtReveal: null, attackCount: 0, revived: true, alive: health > 0,
    ...(combatEffectsDisabled && { combatEffectsDisabled }), ...(playerStatusId && { playerStatusId }),
  }, captureCreatureIdentity(definition));
}
