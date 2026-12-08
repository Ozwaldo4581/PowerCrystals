import { ABILITY, activeCombatEquipment, combatEffectSuppressed, combatMatchText, effectiveCreatureAbility,
  matchingCombatPredicate } from './combat-abilities.js';
import { statusDefinition } from './shared-status.js';

const scrollMatch = 'vs scroll attacks';
const physicalMatch = 'vs all physical attacks';

function creatureSource(fighter) {
  const { cardId, cardName, controller, instanceId } = fighter;
  return { kind: 'creature', cardId, name: cardName ?? cardId, instanceId, controller };
}

function equipmentSource(fighter, item) {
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
  if (effectiveCreatureAbility(target, ABILITY.SCROLL_IMMUNITY)) return response('immunity', creatureSource(target), scrollMatch);
  const items = activeCombatEquipment(target);
  const immunity = items.find(item => item.scrollImmunity);
  if (immunity) return response('immunity', equipmentSource(target, immunity), scrollMatch);
  if (effectiveCreatureAbility(target, ABILITY.SCROLL_REFLECTION)) {
    return response('reflection', creatureSource(target), scrollMatch);
  }
  const reflection = items.find(item => item.scrollReflection);
  if (reflection) return response('reflection', equipmentSource(target, reflection), scrollMatch);
  return null;
}

function physicalImmunity(attacker, target, terrainBypass) {
  const items = activeCombatEquipment(target);
  if (terrainBypass) {
    if (effectiveCreatureAbility(target, ABILITY.BYPASS_IMMUNITY)) {
      return response('immunity', creatureSource(target), 'vs terrain bypass');
    }
    const bypass = items.find(item => item.bypassImmunity);
    if (bypass) return response('immunity', equipmentSource(target, bypass), 'vs terrain bypass');
  }
  const intrinsic = matchingCombatPredicate([effectiveCreatureAbility(target, ABILITY.PHYSICAL_IMMUNITY)], target, attacker);
  if (intrinsic) return response('immunity', creatureSource(target), combatMatchText(intrinsic, target, attacker));
  for (const item of items) {
    const match = matchingCombatPredicate(item.physicalImmunity ?? [], target, attacker);
    if (match) return response('immunity', equipmentSource(target, item), combatMatchText(match, target, attacker));
  }
  const immune = items.find(item => item.physicalImmunityAll);
  if (immune) return response('immunity', equipmentSource(target, immune), physicalMatch);
  return null;
}

function physicalReflection(attacker, target) {
  const intrinsic = matchingCombatPredicate([effectiveCreatureAbility(target, ABILITY.PHYSICAL_REFLECTION)], target, attacker);
  if (intrinsic) return response('reflection', creatureSource(target), combatMatchText(intrinsic, target, attacker));
  const item = activeCombatEquipment(target).find(copy => copy.physicalReflection);
  if (item) return response('reflection', equipmentSource(target, item), physicalMatch);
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
  const item = activeCombatEquipment(target).find(copy => copy.paidImmunity?.costPerPoint > 0);
  return item ? response('paid-immunity', equipmentSource(target, item), physicalMatch, { costPerPoint: item.paidImmunity.costPerPoint }) : null;
}

function absorption(attacker, target) {
  const match = matchingCombatPredicate([effectiveCreatureAbility(target, ABILITY.ABSORPTION)], target, attacker);
  return match ? response('absorption', creatureSource(target), combatMatchText(match, target, attacker)) : null;
}

function partialPhysicalResponse(target) {
  const items = activeCombatEquipment(target);
  if (effectiveCreatureAbility(target, ABILITY.PHYSICAL_HALF_REFLECTION)) {
    return response('half-reflection', creatureSource(target), physicalMatch);
  }
  const reflection = items.find(item => item.physicalHalfReflection);
  if (reflection) return response('half-reflection', equipmentSource(target, reflection), physicalMatch);
  if (effectiveCreatureAbility(target, ABILITY.PHYSICAL_REDUCTION)) return response('reduction', creatureSource(target), physicalMatch);
  const shield = items.find(item => item.physicalReduction);
  if (shield) return response('reduction', equipmentSource(target, shield), physicalMatch);
  return null;
}

/** Evaluate live fighter bindings in priority order for one incoming attack. */
export function selectDefensiveResponse(attacker, target, { scroll, terrainBypass, outgoing }) {
  if (combatEffectSuppressed(target, 'status')) return null;
  if (scroll) return scrollResponse(target);
  return physicalImmunity(attacker, target, terrainBypass) ?? physicalReflection(attacker, target) ??
    absorption(attacker, target) ?? paidPhysicalImmunity(target, outgoing) ?? partialPhysicalResponse(target);
}
