import { ABILITY, combatEffectSuppressed, combatSuppressionSource, effectiveCreatureAbility } from './combat-abilities.js';
import { asCombatAttachment, compatibleAttachment } from './attachments.js';
import { combatRoles, opposingRole } from './combat-events.js';
import { usesPhase40 } from './config.js';
import { captureCreatureIdentity, golemFusionTargetId, transformCombatCreature } from './creature-transformations.js';
import { creatureCardUseReason, enteringCombatStatus } from './status-rule-gates.js';

const empty = Object.freeze([]);
const categoryOf = item => item?.category ?? (item?.assist || item?.equipmentCreature ? 'Supporting creature' : undefined);
const isSupporting = item => categoryOf(item) === 'Supporting creature';
const isPhysical = item => !isSupporting(item) && categoryOf(item) !== 'Scroll';
const primaryItem = items => items.find(isPhysical) ?? items[0] ?? null;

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
  const phase40 = usesPhase40(battle);
  const originalEquipment = Object.freeze({ invader: loadout.invader ?? null, defender: loadout.defender ?? null });
  const fighters = { invader: battle.invader, defender: battle.defender };
  const originalItems = Object.fromEntries(combatRoles.map(role => {
    const choice = originalEquipment[role];
    const fresh = phase40 && choice ? Object.freeze({ ...choice, owner: fighters[role].controller,
      bearerId: fighters[role].instanceId, pricePaid: choice.cost }) : choice;
    return [role, Object.freeze([fresh, phase40 && asCombatAttachment(fighters[role].attachment)].filter(Boolean))];
  }));
  const items = Object.fromEntries(combatRoles.map(role => [role, [...originalItems[role]]]));
  const events = [];
  const consumed = [];
  const used = new Set();
  const itemId = item => item?.instance.instanceId;
  const visibleSlots = () => Object.freeze(Object.fromEntries(combatRoles.map(role => [role, equipmentIdentity(primaryItem(items[role]))])));
  const visibleItems = () => phase40 && { equipmentItems: Object.freeze(Object.fromEntries(combatRoles.map(role =>
    [role, Object.freeze(items[role].map(equipmentIdentity))]))) };
  if (!suppression) {
    const moved = new Set();
    const effectFighter = role => ({ ...fighters[role], combatStatus: enteringCombatStatus(battle, role) });

    // Leaving an original slot cancels its pending opportunity, even if a later effect returns the copy.
    function remove(role, item) {
      items[role].splice(items[role].indexOf(item), 1);
      moved.add(itemId(item));
      return item;
    }

    function consume(role, item, reason) {
      remove(role, item);
      consumed.push(Object.freeze({ role, controller: item.owner ?? fighters[role].controller, instance: item.instance, reason,
        ...(phase40 && { item }) }));
    }

    function transfer(from, to, item, displaced) {
      for (const copy of displaced) consume(to, copy, 'displaced');
      remove(from, item);
      const incoming = phase40 ? Object.freeze({ ...item, owner: fighters[to].controller, bearerId: fighters[to].instanceId,
        transferred: true }) : item;
      if (incoming.carried) items[to].push(incoming);
      else items[to].unshift(incoming);
    }

    function equipmentConflict(role, source, { operation, categories, requiresEmptySlot }) {
      const target = opposingRole(role);
      const giving = operation === 'gift';
      const from = giving ? role : target, to = giving ? target : role;
      const eligible = items[from].filter(item => !categories || categories.includes(categoryOf(item)));
      const own = items[role];
      const sourceItem = source.kind === 'equipment' && own.find(copy => itemId(copy) === source.instanceId);
      let item = eligible[0];
      let outcome = 'ineligible', reason, protection;
      let displaced = [];

      if (requiresEmptySlot && own.length) reason = 'occupied';
      else if (!items[from].length) reason = giving ? 'source-empty' : 'target-empty';
      else if (!item) {
        reason = 'category';
        item = items[from][0];
      } else {
        const displacement = incoming => items[to].find(current => !phase40 || isPhysical(incoming) === isPhysical(current));
        const checkProtection = candidate => {
          const recipientItem = giving ? displacement(candidate) : candidate;
          const protection = recipientItem ? protectionSource(effectFighter(target), recipientItem) : null;
          if (protection || !phase40 || giving || operation === 'destroy') return protection;
          const other = displacement(candidate);
          return other && other !== sourceItem ? protectionSource(effectFighter(role), other) : null;
        };
        protection = checkProtection(item);
        if (protection?.kind === 'equipment') used.add(protection.instanceId);
        if (phase40 && protection && !giving) {
          const next = eligible.find(candidate => !checkProtection(candidate));
          if (next) { item = next; protection = null; }
        }
        if (protection) {
          outcome = 'blocked';
          reason = 'protected';
        } else if (operation === 'destroy') {
          consume(target, item, 'destroyed');
          outcome = 'destroyed';
        } else {
          displaced = [...new Set([sourceItem, displacement(item)].filter(Boolean))];
          transfer(from, to, item, displaced);
          outcome = 'transferred';
        }
      }

      if (source.kind === 'equipment' && (outcome === 'destroyed' || outcome === 'transferred')) used.add(source.instanceId);
      events.push(Object.freeze({ type: 'equipment_conflict', role, target, operation, outcome,
        sourceKind: source.kind, sourceCardId: source.cardId, sourceInstanceId: source.instanceId,
        ...(reason && { reason }), ...(item && { equipment: equipmentIdentity(item) }),
        ...(displaced.length && { displaced: equipmentIdentity(displaced[0]) }), ...(protection && { protection }),
        ...(displaced.length > 1 && { displacedItems: Object.freeze(displaced.map(equipmentIdentity)) }),
        equipmentSlots: visibleSlots(), ...visibleItems(),
      }));
    }

    function growFromAssist(role, cap) {
      const item = items[role].find(copy => copy.assist);
      const fighter = fighters[role];
      if (!item?.assist || fighter.permanentMaxHealth >= cap) return;
      const increase = Math.min(item.health, cap - fighter.permanentMaxHealth);
      if (!increase) return;
      fighters[role] = { ...fighter, beforeCombatMaxHealthIncrease: increase,
        permanentMaxHealth: fighter.permanentMaxHealth + increase,
        permanentCurrentHealth: fighter.permanentCurrentHealth + increase };
      used.add(itemId(item));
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
    for (const role of combatRoles) for (const item of originalItems[role]) {
      if (!item?.beforeCombatEquipment || fighters[role].alive === false) continue;
      for (const effect of item.beforeCombatEquipment) {
        if (moved.has(itemId(item))) break;
        equipmentConflict(role, { kind: 'equipment', ...item.instance }, effect);
      }
    }
    // Fusion is a permanent change by the host. Evaluate its supporting copy
    // after the original sources have had their ordered equipment opportunities.
    for (const role of combatRoles) {
      const item = items[role].find(copy => copy.assist);
      if (!item?.assist || item.equipmentCreature) continue;
      const fighter = effectFighter(role);
      const result = golemFusionTargetId(fighter.cardId, item.instance?.cardId);
      const participant = battle.setupSnapshot?.participants[fighter.controller];
      if (!result || !effectiveCreatureAbility(fighter, ABILITY.CREATURE_ASSIST) ||
        creatureCardUseReason(participant)) continue;
      const identity = fighter.identity ?? captureCreatureIdentity(battle.cardDefinitions?.[fighter.cardId]);
      const change = transformCombatCreature({ ...fighter, identity }, battle.cardDefinitions?.[result], {
        role, spaceId: battle.spaceId, phase: 'before_combat', sourceCardId: fighter.cardId,
      });
      if (!change) continue;
      used.add(itemId(item));
      consume(role, item, 'fusion');
      fighters[role] = change.fighter;
      const incompatible = items[role].find(copy => copy.carried && !compatibleAttachment(copy, change.fighter.identity.permanentDefinition));
      if (incompatible) consume(role, incompatible, 'incompatible-form');
      events.push(Object.freeze({ ...change.event, equipment: equipmentIdentity(item),
        equipmentSlots: visibleSlots(), ...visibleItems(),
      }));
    }
  }
  const equipment = Object.fromEntries(combatRoles.map(role => [role, primaryItem(items[role])]));
  return Object.freeze({ suppression, fighters: Object.freeze(fighters), originalEquipment,
    equipment: Object.freeze(equipment), events: Object.freeze(events), consumed: Object.freeze(consumed),
    ...(phase40 && { originalItems: Object.freeze(originalItems),
      items: Object.freeze(Object.fromEntries(combatRoles.map(role => [role, Object.freeze(items[role])]))),
      usedEquipment: Object.freeze([...used]) }) });
}
