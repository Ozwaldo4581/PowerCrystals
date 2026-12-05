import { ABILITY, blocksScrollPayload, combatEffectSuppressed, combatMatchText, effectiveCreatureAbility,
  matchingCombatPredicate } from './combat-abilities.js';
import { statusDefinition } from './shared-status.js';

const scrollMatch = 'vs scroll attacks';
const physicalMatch = 'vs all physical attacks';

function creatureSource(fighter) {
  const { cardId, cardName, controller, instanceId } = fighter;
  return { kind: 'creature', cardId, name: cardName ?? cardId, instanceId, controller };
}

function equipmentSource(fighter) {
  const item = fighter.equipment;
  const { cardId, instanceId } = item.instance ?? {};
  return { kind: 'equipment', cardId, name: item.name ?? cardId ?? 'Equipment', instanceId, controller: fighter.controller };
}

function statusSource(fighter, fallbackCardId) {
  const { combatStatus: status } = fighter;
  const cardId = status.sourceCardId ?? fallbackCardId;
  return { kind: 'status', cardId, name: statusDefinition(status.id).name, statusId: status.id,
    ...(cardId === fighter.cardId && { instanceId: fighter.instanceId }), controller: fighter.controller, appliedBy: status.appliedBy };
}

const response = (kind, source, match, extra) => Object.freeze({ kind, source: Object.freeze(source), match, ...extra });

function scrollResponse(target) {
  if (blocksScrollPayload(target)) {
    const source = effectiveCreatureAbility(target, ABILITY.SCROLL_IMMUNITY) ? creatureSource(target) : equipmentSource(target);
    return response('immunity', source, scrollMatch);
  }
  if (effectiveCreatureAbility(target, ABILITY.SCROLL_REFLECTION)) {
    return response('reflection', creatureSource(target), scrollMatch);
  }
  if (target.equipment?.scrollReflection) return response('reflection', equipmentSource(target), scrollMatch);
  return null;
}

function physicalImmunity(attacker, target, terrainBypass) {
  if (terrainBypass) {
    if (effectiveCreatureAbility(target, ABILITY.BYPASS_IMMUNITY)) {
      return response('immunity', creatureSource(target), 'vs terrain bypass');
    }
    if (target.equipment?.bypassImmunity) return response('immunity', equipmentSource(target), 'vs terrain bypass');
  }
  const intrinsic = matchingCombatPredicate([effectiveCreatureAbility(target, ABILITY.PHYSICAL_IMMUNITY)], target, attacker);
  if (intrinsic) return response('immunity', creatureSource(target), combatMatchText(intrinsic, target, attacker));
  const equipment = matchingCombatPredicate(target.equipment?.physicalImmunity ?? [], target, attacker);
  if (equipment) return response('immunity', equipmentSource(target), combatMatchText(equipment, target, attacker));
  if (target.equipment?.physicalImmunityAll) return response('immunity', equipmentSource(target), physicalMatch);
  return null;
}

function physicalReflection(attacker, target) {
  const intrinsic = matchingCombatPredicate([effectiveCreatureAbility(target, ABILITY.PHYSICAL_REFLECTION)], target, attacker);
  if (intrinsic) return response('reflection', creatureSource(target), combatMatchText(intrinsic, target, attacker));
  if (target.equipment?.physicalReflection) return response('reflection', equipmentSource(target), physicalMatch);
  if (target.combatStatus?.id === 'mirror-ward') return response('reflection', statusSource(target, 'card_432'), physicalMatch);
  return null;
}

function paidPhysicalImmunity(target, outgoing) {
  if (outgoing <= 0) return null;
  // Ferryman's 2 C rate takes priority if its Paid Shield status would charge 3 C.
  const intrinsic = effectiveCreatureAbility(target, ABILITY.PAID_IMMUNITY);
  if (intrinsic) return response('paid-immunity', creatureSource(target), physicalMatch, { costPerPoint: intrinsic });
  if (target.combatStatus?.id === 'paid-shield') {
    return response('paid-immunity', statusSource(target, 'card_450'), physicalMatch, { costPerPoint: 3 });
  }
  const prepared = target.paidImmunity;
  if (!combatEffectSuppressed(target, 'creature') && prepared?.costPerPoint > 0) {
    return response('paid-immunity', { ...creatureSource(target), ...prepared.source }, physicalMatch, { costPerPoint: prepared.costPerPoint });
  }
  const costPerPoint = target.equipment?.paidImmunity?.costPerPoint;
  return costPerPoint > 0 ? response('paid-immunity', equipmentSource(target), physicalMatch, { costPerPoint }) : null;
}

function absorption(attacker, target) {
  const match = matchingCombatPredicate([effectiveCreatureAbility(target, ABILITY.ABSORPTION)], target, attacker);
  return match ? response('absorption', creatureSource(target), combatMatchText(match, target, attacker)) : null;
}

function partialPhysicalResponse(target) {
  if (effectiveCreatureAbility(target, ABILITY.PHYSICAL_HALF_REFLECTION)) {
    return response('half-reflection', creatureSource(target), physicalMatch);
  }
  if (target.equipment?.physicalHalfReflection) return response('half-reflection', equipmentSource(target), physicalMatch);
  if (effectiveCreatureAbility(target, ABILITY.PHYSICAL_REDUCTION)) return response('reduction', creatureSource(target), physicalMatch);
  if (target.equipment?.physicalReduction) return response('reduction', equipmentSource(target), physicalMatch);
  return null;
}

/** Evaluate live fighter bindings in priority order for one incoming attack. */
export function selectDefensiveResponse(attacker, target, { scroll, terrainBypass, outgoing }) {
  if (combatEffectSuppressed(target, 'status')) return null;
  if (scroll) return scrollResponse(target);
  return physicalImmunity(attacker, target, terrainBypass) ?? physicalReflection(attacker, target) ??
    absorption(attacker, target) ?? paidPhysicalImmunity(target, outgoing) ?? partialPhysicalResponse(target);
}
