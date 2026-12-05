import { survivingHealth } from './combat-preparation.js';
import { changePermanentStat, trainPermanentStats } from './permanent-stats.js';
import { statusDefinition } from './shared-status.js';

const opponent = role => role === 'invader' ? 'defender' : 'invader';
const equipmentId = fighter => fighter.equipment?.instance?.cardId;
const equipmentUsed = fighter => fighter.equipmentAtReveal !== undefined ? fighter.equipmentAtReveal : fighter.equipment;
const isItem = equipment => Boolean(equipment && !equipment.assist && !equipment.equipmentCreature);

const permanentStats = fighter => Object.freeze({ attack: fighter.permanentAttack, health: survivingHealth(fighter),
  maxHealth: fighter.permanentMaxHealth });

function setPermanentAttack(fighter, attack) {
  const delta = attack - fighter.permanentAttack;
  fighter.permanentAttack = attack;
  // A prior assignment already replaced the starting base contribution.
  if (fighter.hitAttackAssigned || fighter.attackContributions?.some(entry => entry.operation === 'set')) return;
  const before = fighter.unclampedCombatAttack ?? fighter.attackContributions?.at(-1)?.after ?? fighter.combatAttack;
  fighter.unclampedCombatAttack = before + delta;
  fighter.combatAttack = Math.max(0, fighter.unclampedCombatAttack);
}

function applyPermanentStats(fighter, stats) {
  const change = stats.health - survivingHealth(fighter);
  const exposed = fighter.exposedBaseHealth + change;
  fighter.exposedBaseHealth = Math.max(0, exposed);
  if (exposed < 0) fighter.suppressedBaseHealth = Math.max(0, (fighter.suppressedBaseHealth ?? 0) + exposed);
  fighter.permanentMaxHealth = stats.maxHealth;
  setPermanentAttack(fighter, stats.attack);
}

function destroyHandCard(target, sourceCardId, context) {
  const result = context.destroyHandCard(target, sourceCardId);
  if (!result?.count) return null;
  const { cardId, instanceId } = result.destroyed?.[0] ?? result;
  return { effect: 'destroy-hand-card', count: result.count, target,
    ...(cardId && { cardId, instanceId }) };
}

function applyCombatStatus(fighters, role, target, id, sourceCardId, context) {
  if (!fighters[target].alive || !context.applyStatus(role, target, id, sourceCardId)) return null;
  return { effect: 'status', target, statusId: id };
}

const creatureHitEffects = Object.freeze({
  card_63: (fighters, role, target, source, context) => applyCombatStatus(fighters, role, target, 'sleep', source, context),
  card_116: (_fighters, _role, target, source, context) => destroyHandCard(target, source, context),
  card_166: (fighters, role, target, source, context) => applyCombatStatus(fighters, role, target, 'poison', source, context),
  card_228: (fighters, _role, target) => {
    const defender = fighters[target];
    const from = defender.combatAttack;
    defender.combatAttack = 0;
    defender.hitAttackAssigned = true;
    return { effect: 'combat-attack', target, from, to: 0 };
  },
});

const equipmentHitEffects = Object.freeze({
  card_303: (fighters, _role, target) => {
    const defender = fighters[target];
    const before = permanentStats(defender);
    const fromCombatAttack = defender.combatAttack;
    setPermanentAttack(defender, 0);
    return { effect: 'permanent-attack', target, before, after: permanentStats(defender),
      fromCombatAttack, toCombatAttack: defender.combatAttack };
  },
});

export function resolveSuccessfulHit(fighters, strike, context) {
  if (strike.damageType !== 'physical' || !(strike.dealt >= 1)) return;
  const { role, target, attempt } = strike;
  const fighter = fighters[role];
  const creature = fighter.cardId, equipment = equipmentId(fighter);
  for (const [sourceCardId, effect] of [[creature, creatureHitEffects[creature]], [equipment, equipmentHitEffects[equipment]]]) {
    const result = effect?.(fighters, role, target, sourceCardId, context);
    if (result) context.emit({ type: 'hit_effect', role, sourceCardId, attempt, ...result });
  }
}

function levelEffect(role, sourceCardId, context, delta) {
  const level = context.changeLevel(role, delta, sourceCardId);
  return level && (level.from !== level.to || level.reason) ? { effect: 'territory-level', ...level } : null;
}

const discardOwnHandCard = (_fighters, role, source, context) => destroyHandCard(role, source, context);
const raiseLevel = (_fighters, role, source, context) => levelEffect(role, source, context, 1);
const growMaxHealth = Object.freeze({ maxHealthDelta: 10, maxHealthCap: 100 });
const growAttackAndMaxHealth = Object.freeze({ ...growMaxHealth, attackDelta: 10, attackCap: 100 });

const creatureAfterCombat = Object.freeze({
  card_61: discardOwnHandCard,
  card_81: (_fighters, _role, _source, _context, before) => ({ effect: 'permanent-stats', stats: { ...before,
    attack: changePermanentStat(before.attack, -10), health: changePermanentStat(before.health, -10) } }),
  card_110: discardOwnHandCard,
  card_120: (_fighters, _role, _source, _context, before) => ({ effect: 'permanent-stats', stats: trainPermanentStats(before, growMaxHealth) }),
  card_121: (_fighters, role, _source, context) => {
    const amount = context.strikes.reduce((total, strike) =>
      total + (strike.target === role && strike.damageType !== 'scroll' ? strike.dealt : 0), 0) * 5;
    if (!amount) return null;
    context.credit(role, amount);
    return { effect: 'crystals', amount };
  },
  card_145: (fighters, role, source, context) => {
    if (!equipmentUsed(fighters[role])) return null;
    const draw = context.draw(role, 1, source);
    return draw?.count ? { effect: 'draw', count: draw.count } : null;
  },
  card_168: raiseLevel,
  card_210: (_fighters, role, source, context) => context.encounter.terrain === 'Air' ? null : levelEffect(role, source, context, -1),
  card_222: (fighters, role, _source, _context, before) => equipmentUsed(fighters[opponent(role)]) &&
    { effect: 'permanent-stats', stats: trainPermanentStats(before, growAttackAndMaxHealth) },
  card_235: (fighters, role, source, context) => !isItem(fighters[role].equipment) &&
    applyCombatStatus(fighters, role, 'defender', 'half-toll', source, context),
});

const equipmentAfterCombat = Object.freeze({
  card_270: (fighters, role, source, context) => applyCombatStatus(fighters, role, opponent(role), 'death-sentence', source, context),
  card_306: raiseLevel,
});

export const hasCombatFollowup = id => [creatureHitEffects, equipmentHitEffects, creatureAfterCombat, equipmentAfterCombat]
  .some(registry => Object.hasOwn(registry, id));

function resolveAfterCombat(fighters, role, context, sourceCardId, effect) {
  const fighter = fighters[role];
  if (!fighter.alive || !effect || context.afterCombatBlocked?.(role)) return;

  const before = permanentStats(fighter);
  const result = effect(fighters, role, sourceCardId, context, before);
  if (!result) return;
  const { stats, ...details } = result;
  const event = { type: 'after_combat', role, sourceCardId, ...details };
  if (!stats) {
    context.emit(event);
    return;
  }

  if (stats.attack === before.attack && stats.health === before.health && stats.maxHealth === before.maxHealth) return;
  applyPermanentStats(fighter, stats);
  const lethal = !stats.health || !stats.maxHealth;
  if (lethal) context.defeat(role, {
    kind: 'combat-follow-up', actor: fighter.controller, cardId: sourceCardId, instanceId: fighter.instanceId,
  }, before);
  context.emit({ ...event, before, after: permanentStats(fighter), ...(lethal && { lethal }) });
}

export function resolveCreatureAfterCombat(fighters, role, context) {
  const source = fighters[role].cardId;
  resolveAfterCombat(fighters, role, context, source, creatureAfterCombat[source]);
}

export function resolveEquipmentAfterCombat(fighters, role, context) {
  const source = equipmentId(fighters[role]);
  resolveAfterCombat(fighters, role, context, source, equipmentAfterCombat[source]);
}

export function combatFollowupText(event, fighters, cardNameById) {
  const { role, target, effect, sourceCardId, before, after, from, to, amount, count, cardId, reason, statusId } = event;
  const actor = fighters[role];
  const source = (actor.cardId === sourceCardId ? actor.cardName : cardNameById?.(sourceCardId)) ?? sourceCardId;
  const recipient = fighters[target]?.cardName;
  switch (effect) {
    case 'combat-attack': return `${source} set ${recipient}'s combat Attack from ${from} to ${to}.`;
    case 'permanent-attack': return `${source} set ${recipient}'s permanent Attack from ${before.attack} to ${after.attack} ` +
      `and combat Attack from ${event.fromCombatAttack} to ${event.toCombatAttack}.`;
    case 'permanent-stats': {
      const statLabels = { attack: 'Attack', health: 'Health', maxHealth: 'Max Health' };
      const changes = Object.keys(statLabels).filter(stat => before[stat] !== after[stat])
        .map(stat => `${statLabels[stat]} ${before[stat]} → ${after[stat]}`);
      return `${source} changed its permanent stats (${changes.join(', ')})${event.lethal ? ' and was destroyed' : ''}.`;
    }
    case 'status': return `${source} applied ${statusDefinition(statusId)?.name ?? statusId} to ${recipient}.`;
    case 'destroy-hand-card': return `${source} destroyed ${(cardId && cardNameById?.(cardId)) || 'a card'} in ` +
      `${role === target ? 'its controller’s' : 'the opposing'} hand.`;
    case 'crystals': return `${source} earned its controller ${amount} C from damage received.`;
    case 'draw': return `${source} let its controller draw ${count === 1 ? 'a card' : `${count} cards`}.`;
    case 'territory-level': return reason ? `${source} could not change the combat territory level. ${reason}` :
      `${source} changed the combat territory level from ${from} to ${to}.`;
    default: return '';
  }
}
