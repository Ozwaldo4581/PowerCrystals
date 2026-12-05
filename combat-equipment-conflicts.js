import { ABILITY, combatEffectSuppressed, combatSuppressionSource, effectiveCreatureAbility } from './combat-abilities.js';
import { combatRoles, opposingRole } from './combat-events.js';
import { captureCreatureIdentity, golemFusionTargetId, transformCombatCreature } from './creature-transformations.js';
import { creatureCardUseReason, enteringCombatStatus } from './status-rule-gates.js';

const empty = Object.freeze([]);
const categoryOf = item => item?.category ?? (item?.assist || item?.equipmentCreature ? 'Supporting creature' : undefined);

function equipmentIdentity(item) {
  return item ? Object.freeze({ ...item.instance, category: categoryOf(item) }) : null;
}

function protectionSource(fighter, item) {
  if (effectiveCreatureAbility(fighter, ABILITY.EQUIPMENT_PROTECTION)) {
    return Object.freeze({ kind: 'creature', cardId: fighter.cardId, instanceId: fighter.instanceId });
  }
  if (item.equipmentProtection && !combatEffectSuppressed(fighter, 'equipment')) {
    return Object.freeze({ kind: 'equipment', ...item.instance });
  }
  return null;
}

function creatureEffects(fighter) {
  const cap = effectiveCreatureAbility(fighter, ABILITY.ASSIST_MAX_HEALTH_GROWTH);
  const equipmentEffects = effectiveCreatureAbility(fighter, ABILITY.BEFORE_COMBAT_EQUIPMENT);
  return cap ? [{ operation: 'grow-from-assist', cap }, ...(equipmentEffects ?? empty)] : equipmentEffects ?? empty;
}

/** Resolve the original Before combat sources without changing hands, wallets, or the live board. */
export function resolveBeforeCombat(battle, loadout) {
  const suppression = combatSuppressionSource(battle);
  const originalEquipment = Object.freeze({ invader: loadout.invader ?? null, defender: loadout.defender ?? null });
  const equipment = { ...originalEquipment };
  const fighters = { invader: battle.invader, defender: battle.defender };
  const events = [];
  const consumed = [];
  if (!suppression) {
    const originalStillEquipped = { invader: true, defender: true };
    const effectFighter = role => ({ ...fighters[role], combatStatus: enteringCombatStatus(battle, role) });

    // Leaving an original slot cancels its pending opportunity, even if a later effect returns the copy.
    function remove(role) {
      const item = equipment[role];
      equipment[role] = null;
      originalStillEquipped[role] = false;
      return item;
    }

    function consume(role, reason) {
      const item = remove(role);
      if (item) consumed.push(Object.freeze({ role, controller: fighters[role].controller, instance: item.instance, reason }));
      return item;
    }

    function transfer(from, to) {
      const displaced = consume(to, 'displaced');
      equipment[to] = remove(from);
      return displaced;
    }

    function equipmentConflict(role, source, { operation, categories, requiresEmptySlot }) {
      const target = opposingRole(role);
      const own = equipment[role], opposing = equipment[target];
      const item = operation === 'gift' ? own : opposing;
      let outcome = 'ineligible', reason, protection, displaced;

      if (requiresEmptySlot && own) reason = 'occupied';
      else if (!item) reason = operation === 'gift' ? 'source-empty' : 'target-empty';
      else if (categories && !categories.includes(categoryOf(item))) reason = 'category';
      else if (opposing && (protection = protectionSource(effectFighter(target), opposing))) {
        outcome = 'blocked';
        reason = 'protected';
      } else if (operation === 'destroy') {
        consume(target, 'destroyed');
        outcome = 'destroyed';
      } else {
        displaced = operation === 'gift' ? transfer(role, target) : transfer(target, role);
        outcome = 'transferred';
      }

      events.push(Object.freeze({ type: 'equipment_conflict', role, target, operation, outcome,
        sourceKind: source.kind, sourceCardId: source.cardId, sourceInstanceId: source.instanceId,
        ...(reason && { reason }), ...(item && { equipment: equipmentIdentity(item) }),
        ...(displaced && { displaced: equipmentIdentity(displaced) }), ...(protection && { protection }),
        equipmentSlots: Object.freeze({ invader: equipmentIdentity(equipment.invader), defender: equipmentIdentity(equipment.defender) }),
      }));
    }

    function growFromAssist(role, cap) {
      const item = equipment[role];
      const fighter = fighters[role];
      if (!item?.assist || fighter.permanentMaxHealth >= cap) return;
      const increase = Math.min(item.health, cap - fighter.permanentMaxHealth);
      if (!increase) return;
      fighters[role] = { ...fighter, beforeCombatMaxHealthIncrease: increase,
        permanentMaxHealth: fighter.permanentMaxHealth + increase,
        permanentCurrentHealth: fighter.permanentCurrentHealth + increase };
      events.push(Object.freeze({ type: 'before_combat_growth', role, sourceCardId: fighter.cardId,
        sourceInstanceId: fighter.instanceId, equipment: equipmentIdentity(item), amount: increase }));
    }

    for (const role of combatRoles) {
      const fighter = effectFighter(role);
      if (fighter.alive === false) continue;
      for (const effect of creatureEffects(fighter)) {
        if (effect.operation === 'grow-from-assist') growFromAssist(role, effect.cap);
        else equipmentConflict(role, { kind: 'creature', cardId: fighter.cardId, instanceId: fighter.instanceId }, effect);
      }
    }
    for (const role of combatRoles) {
      const item = originalEquipment[role];
      if (!item?.beforeCombatEquipment || fighters[role].alive === false) continue;
      for (const effect of item.beforeCombatEquipment) {
        if (!originalStillEquipped[role] || equipment[role]?.instance.instanceId !== item.instance.instanceId) break;
        equipmentConflict(role, { kind: 'equipment', ...item.instance }, effect);
      }
    }
    // Fusion is a permanent change by the host. Evaluate its supporting copy
    // after the original sources have had their ordered equipment opportunities.
    for (const role of combatRoles) {
      const item = equipment[role];
      if (!item?.assist || item.equipmentCreature) continue;
      const fighter = effectFighter(role);
      const result = golemFusionTargetId(fighter.cardId, item.instance?.cardId);
      const statusId = battle.setupSnapshot?.participants[fighter.controller]?.statusId;
      if (!result || !effectiveCreatureAbility(fighter, ABILITY.CREATURE_ASSIST) ||
        creatureCardUseReason({ status: { id: statusId } })) continue;
      const identity = fighter.identity ?? captureCreatureIdentity(battle.cardDefinitions?.[fighter.cardId]);
      const change = transformCombatCreature({ ...fighter, identity }, battle.cardDefinitions?.[result], {
        role, spaceId: battle.spaceId, phase: 'before_combat', sourceCardId: fighter.cardId,
      });
      if (!change) continue;
      consume(role, 'fusion');
      fighters[role] = change.fighter;
      events.push(Object.freeze({ ...change.event, equipment: equipmentIdentity(item),
        equipmentSlots: Object.freeze({ invader: equipmentIdentity(equipment.invader), defender: equipmentIdentity(equipment.defender) }),
      }));
    }
  }
  return Object.freeze({ suppression, fighters: Object.freeze(fighters), originalEquipment,
    equipment: Object.freeze(equipment), events: Object.freeze(events), consumed: Object.freeze(consumed) });
}
