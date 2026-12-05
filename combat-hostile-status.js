import { survivingHealth } from './combat-preparation.js';
import { makeStatus, statusDefinition } from './shared-status.js';
import { hasStatusTargetingImmunity } from './status-protections.js';

const roles = ['invader', 'defender'];

export const poisonDamage = maxHealth => Math.floor(maxHealth * 3 / 10);

function statusSource(status) {
  return { kind: 'status', statusId: status.id, actor: status.appliedBy, cardId: status.sourceCardId };
}

function persistentStats(fighter) {
  return { attack: fighter.permanentAttack, health: survivingHealth(fighter), maxHealth: fighter.permanentMaxHealth };
}

/** Combat has a temporary status slot for each combatant, even before final ownership is known. */
export function applyCombatStatus(context, { role, target, id, sourceCardId, allowProvisional = false }) {
  const recipient = context.fighters[target];
  if (recipient.escaped || (!recipient.alive && !allowProvisional) || context.explicitlyDestroyed?.(target) ||
    hasStatusTargetingImmunity(recipient.cardId) || statusDefinition(id)?.scope !== 'territory') return null;
  const status = makeStatus(id, sourceCardId, context.encounter.spaceId, context.fighters[role].controller, context.statusTiming ?? {});
  recipient.combatStatus = status;
  return status;
}

export function resolveHostileCombatStatuses(context) {
  const { fighters } = context;
  const deaths = [];
  for (const role of roles) {
    const fighter = fighters[role];
    const status = fighter.combatStatus;
    if (!fighter.alive || !status || context.effectSuppressed?.(role, 'hostile_status', 'status')) continue;
    const { sourceCardId } = status;
    if (status.id === 'hunger-curse') {
      const result = context.destroyHandCard?.(role, sourceCardId) ?? { count: 0 };
      context.emit({ type: 'hunger_curse', role, sourceCardId, ...result });
    } else if (status.id === 'poison') {
      const amount = poisonDamage(fighter.permanentMaxHealth);
      const previousStats = persistentStats(fighter);
      const from = fighter.exposedBaseHealth;
      const to = Math.max(0, from - amount);
      fighter.exposedBaseHealth = to;
      const lethal = amount > 0 && to === 0;
      context.emit({ type: 'poison', role, sourceCardId, amount, dealt: from - to, from, to, lethal });
      if (lethal) deaths.push({ role, source: statusSource(status), previousStats });
    }
  }
  // Confirm each death after the complete hostile-status batch has applied.
  for (const { role, source, previousStats } of deaths) context.defeat(role, source, previousStats);
}

export function resolveArmedDeathSentences(context) {
  for (const role of roles) {
    const fighter = context.fighters[role];
    const status = context.initialStatuses[role];
    // The original slot value is an application identity, even for a same-card replacement.
    if (!fighter.alive || status?.id !== 'death-sentence' || status !== fighter.combatStatus ||
      context.effectSuppressed?.(role, 'death_sentence', 'status')) continue;
    fighter.combatStatus = null;
    context.defeat(role, statusSource(status), persistentStats(fighter));
    context.emit({ type: 'death_sentence', role, sourceCardId: status.sourceCardId, lethal: true });
  }
}
