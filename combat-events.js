import { affinitiesOf } from './affinities.js';

export const combatRoles = Object.freeze(['invader', 'defender']);
export const opposingRole = role => role === 'invader' ? 'defender' : 'invader';

export function combatDrawCount(type, count, handSize, handLimit) {
  if (type === 'draw-to-limit') return Math.max(0, handLimit - handSize);
  return type === 'draw' ? count : null;
}

/** A checkpoint confirms the whole batch before making defeat or victory effects eligible. */
export function combatDeathCheckpoints(fighters, persistentStats, {
  onDefeat, onVictory, onDeath, onDeathBatch, describeDefeat, quoteReplacement, onReplacement,
}) {
  const pending = new Map();
  const confirmed = [];
  const destroyed = new Set();
  const replaced = new Set();
  const identity = role => fighters[role].instanceId ?? fighters[role].instance?.instanceId ?? role;

  function stage(role, source, previousStats = persistentStats(fighters[role]), explicit = false) {
    const fighter = fighters[role];
    if (fighter.escaped || destroyed.has(identity(role))) return;
    fighter.alive = false;
    if (pending.has(role) && (!explicit || pending.get(role).explicit)) return;
    const identityAtDeath = Object.freeze({ cardId: fighter.cardId ?? fighter.instance?.cardId, instanceId: identity(role),
      permanentCardId: fighter.instance?.cardId ?? fighter.cardId, affinities: Object.freeze([...affinitiesOf(fighter)]) });
    const defeated = describeDefeat?.(role, identityAtDeath) ?? identityAtDeath;
    pending.set(role, { role, source, previousStats, explicit, defeated, identityAtDeath,
      controller: fighter.controller, instance: fighter.instance });
  }

  function* confirm() {
    const replacements = [];
    while (pending.size) {
      const batch = combatRoles.flatMap(role => pending.has(role) ? [pending.get(role)] : []);
      pending.clear();
      for (const { role, source, previousStats, controller, instance, defeated, identityAtDeath } of batch) {
        destroyed.add(defeated.instanceId);
        const record = Object.freeze({ role, source: Object.freeze(source), previousStats,
          controller, instance, ...(defeated !== identityAtDeath && { defeated }) });
        confirmed.push(record);
        onDeath(record, identityAtDeath);
      }
      onDeathBatch?.();
      for (const { role, defeated } of batch) {
        onDefeat(role);
        const replacement = !replaced.has(role) && quoteReplacement?.(role, defeated);
        if (replacement) replacements.push({ role, defeated, replacement });
      }
      for (const { role, identityAtDeath } of batch) {
        const victor = opposingRole(role);
        if (fighters[victor].alive) yield* onVictory(victor, identityAtDeath);
      }
    }
    for (const { role, defeated, replacement } of replacements) {
      replaced.add(role);
      onReplacement(role, defeated, replacement);
    }
  }

  return { stage, confirm, confirmed, explicitlyDestroyed: role => destroyed.has(identity(role)) || Boolean(pending.get(role)?.explicit) };
}

const damageTotals = () => ({ physical: 0, scroll: 0, reflection: 0, recoil: 0 });

/** Attack-stage accounting closes before Poison or any other combat-end effect. */
export function createAttackAccounting() {
  const totals = Object.fromEntries(combatRoles.map(role => [role, {
    attempted: 0, prevented: 0, overkill: 0, dealt: 0, outgoing: damageTotals(), received: damageTotals(),
  }]));
  function damage({ source, target, type, attackType, actual }) {
    totals[source].outgoing[type] += actual;
    const recipient = totals[target];
    recipient.received[type] += actual;
    if (type === 'reflection' && attackType === 'scroll' && actual > 0) {
      recipient.scrollReflectionReceived = (recipient.scrollReflectionReceived ?? 0) + actual;
    }
  }
  return {
    totals, damage,
    strike(event) {
      const { role, target, damageType, outgoing, receivedDamage, overkill, dealt } = event;
      const result = totals[role];
      result.attempted += outgoing;
      result.prevented += outgoing - receivedDamage;
      result.overkill += overkill;
      result.dealt += dealt;
      for (const component of event.components ?? [{ type: damageType, dealt }]) {
        damage({ source: role, target, type: component.type, actual: component.dealt });
      }
    },
    lock() {
      for (const total of Object.values(totals)) {
        Object.freeze(total.outgoing);
        Object.freeze(total.received);
        Object.freeze(total);
      }
      Object.freeze(totals);
    },
  };
}

/** Explore only the chance checks reached by the resolved event sequence. */
export function* combatChanceOutcomes(run) {
  const remaining = [{ choices: [], probability: 1 }];
  while (remaining.length) {
    const { choices, probability } = remaining.pop();
    let nextChance;
    let index = 0;
    const result = run(percent => {
      if (index < choices.length) return choices[index++];
      nextChance ??= percent / 100;
      return false;
    });
    if (nextChance === undefined) {
      yield { result, probability };
    } else {
      remaining.push({ choices: [...choices, false], probability: probability * (1 - nextChance) },
        { choices: [...choices, true], probability: probability * nextChance });
    }
  }
}
