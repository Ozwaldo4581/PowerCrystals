import { hasAffinity } from './affinities.js';
import { ABILITY, combatEquipmentItems, hasAbility } from './combat-abilities.js';
import { healCombatHealth, survivingHealth } from './combat-preparation.js';
import { applyCombatBaseAttackDelta } from './creature-transformations.js';
import { changePermanentStat, trainPermanentStats } from './permanent-stats.js';
import { statusDefinition } from './shared-status.js';
import { hasStatusTargetingImmunity } from './status-protections.js';

const opponent = role => role === 'invader' ? 'defender' : 'invader';
const equipmentUsed = fighter => fighter.itemsAtReveal ? fighter.itemsAtReveal.length > 0 :
  fighter.equipmentAtReveal !== undefined ? fighter.equipmentAtReveal : fighter.equipment;
const isItem = equipment => Boolean(equipment && !equipment.assist && !equipment.equipmentCreature);
const isEquipped = fighter => combatEquipmentItems(fighter).some(isItem);
const effectsSuppressed = (context, role, type, kind) => context.effectSuppressed?.(role, type, kind);

function combatSource(fighters, role, cardId, kind) {
  const fighter = fighters[role];
  const equipment = kind === 'equipment' && combatEquipmentItems(fighter).find(item => item.instance?.cardId === cardId);
  return { kind: 'combat-follow-up', actor: fighter.controller, cardId, instanceId: fighter.instanceId,
    ...(equipment && { equipmentInstanceId: equipment.instance.instanceId }) };
}

const permanentStats = fighter => Object.freeze({ attack: fighter.permanentAttack, health: survivingHealth(fighter),
  maxHealth: fighter.permanentMaxHealth });

function setPermanentAttack(fighter, attack, clearCombatBase = false) {
  const from = fighter.currentBaseAttack ?? fighter.permanentAttack;
  if (clearCombatBase && fighter.currentBaseAttack !== undefined) fighter.currentBaseAttack = 0;
  fighter.permanentAttack = attack;
  applyCombatBaseAttackDelta(fighter, (fighter.currentBaseAttack ?? attack) - from);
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

function applyCombatStatus(fighters, role, target, id, sourceCardId, context, allowProvisional = false) {
  if (fighters[target].escaped || (!fighters[target].alive && !allowProvisional)) return null;
  if (allowProvisional && !context.explicitlyDestroyed?.(target) && hasStatusTargetingImmunity(fighters[target].cardId)) {
    return { effect: 'status-resisted', target, statusId: id, reason: 'status-targeting-immunity' };
  }
  const status = allowProvisional ? context.applyStatus(role, target, id, sourceCardId, true) :
    context.applyStatus(role, target, id, sourceCardId);
  if (!status) return null;
  return { effect: 'status', target, statusId: id };
}

const statusHit = (id, allowProvisional) => (fighters, role, target, source, context) =>
  applyCombatStatus(fighters, role, target, id, source, context, allowProvisional);
const paralysisHit = statusHit('paralysis', true);

function stealCrystals(role, target, amount, context) {
  const stolen = amount > 0 ? context.steal(role, target, amount) : 0;
  return stolen > 0 ? { effect: 'steal-crystals', target, amount: stolen } : null;
}

function drainHit(fighters, role, _target, _source, context, strike) {
  if (context.explicitlyDestroyed?.(role)) return null;
  const fighter = fighters[role];
  const from = fighter.exposedBaseHealth + fighter.temporaryBonusHealth;
  healCombatHealth(fighter, strike.dealt);
  const to = fighter.exposedBaseHealth + fighter.temporaryBonusHealth;
  if (to > 0) fighter.alive = true;
  return { effect: 'drain-health', from, to, amount: strike.dealt };
}

const hitTransformations = Object.freeze({ card_132: 'card_52', card_155: 'card_189', card_249: 'card_52', card_302: 'card_18' });
const equipmentAfterCombatTransformations = Object.freeze({ card_249: 'card_52' });
export const hitTransformationTargetId = cardId => hitTransformations[cardId];
export const survivingEquipmentTransformationTargetId = cardId => equipmentAfterCombatTransformations[cardId];

function transformationSource(fighters, role, kind, cardId) {
  const { controller, instanceId, equipment } = fighters[role];
  return { kind, role, controller, cardId, instanceId: kind === 'equipment' ? equipment.instance.instanceId : instanceId };
}

const transformHit = kind => (fighters, role, target, sourceCardId, context, { attempt, defeated }) => {
  context.transformCreature(target, hitTransformationTargetId(sourceCardId), sourceCardId, {
    phase: 'hit', source: transformationSource(fighters, role, kind, sourceCardId), attempt, allowProvisional: defeated,
  });
};

const returnHitChance = 60;
const minimumReturnMaxHealth = 50;
const returnHitEligible = fighter => (fighter.currentMaxHealth ?? fighter.permanentMaxHealth) >= minimumReturnMaxHealth;

function returnHit(fighters, role, target, sourceCardId, context, { attempt }) {
  const recipient = fighters[target];
  if (recipient.escaped || context.explicitlyDestroyed?.(target) || !returnHitEligible(recipient)) return null;
  if (context.checkChance(returnHitChance)) {
    context.forceHandReturn(target, { sourceRole: role, sourceCardId, attempt, chance: returnHitChance });
    return null;
  }
  return { effect: 'forced-return', target, chance: returnHitChance, succeeded: false };
}

const creatureHitEffects = Object.freeze({
  card_4: (_fighters, role, target, _source, context, strike) => stealCrystals(role, target, strike.dealt * 2, context),
  card_31: paralysisHit,
  card_54: paralysisHit,
  card_63: statusHit('sleep'),
  card_105: (fighters, role, target, _source, context) => !isEquipped(fighters[role]) &&
    stealCrystals(role, target, context.lap(role) * 20, context),
  card_116: (_fighters, _role, target, source, context) => destroyHandCard(target, source, context),
  card_132: transformHit('creature'),
  card_155: transformHit('creature'),
  card_166: statusHit('poison'),
  card_176: paralysisHit,
  card_187: drainHit,
  card_197: returnHit,
  card_218: paralysisHit,
  card_226: statusHit('confusion', true),
  card_228: (fighters, _role, target) => {
    const defender = fighters[target];
    const from = defender.combatAttack;
    defender.combatAttack = 0;
    defender.hitAttackAssigned = true;
    return { effect: 'combat-attack', target, from, to: 0 };
  },
  card_239: drainHit,
  card_244: (fighters, role, target, _source, context) => stealCrystals(role, target, fighters[role].exposedBaseHealth * 2, context),
});

const equipmentHitEffects = Object.freeze({
  card_249: transformHit('equipment'),
  card_256: (_fighters, _role, target, source, context) => {
    const result = context.redrawHand(target, 6, source);
    return result && { effect: 'redraw-hand', target, ...result };
  },
  card_302: transformHit('equipment'),
  card_303: (fighters, _role, target) => {
    const defender = fighters[target];
    if (defender.escaped) return null;
    const before = permanentStats(defender);
    const fromCombatAttack = defender.combatAttack;
    setPermanentAttack(defender, 0, true);
    return { effect: 'permanent-attack', target, before, after: permanentStats(defender),
      fromCombatAttack, toCombatAttack: defender.combatAttack };
  },
});

const atMost30Health = fighter => (fighter.currentMaxHealth ?? fighter.permanentMaxHealth) <= 30;
const creatureInstantDeath = Object.freeze({
  card_41: [50],
  card_46: [60, atMost30Health],
  card_58: [50],
  card_138: [80, fighter => hasAffinity(fighter, 'Neutral')],
  card_148: [60, fighter => hasAffinity(fighter, 'Fire')],
  card_149: [80, atMost30Health],
  card_186: [70],
  card_199: [60, fighter => hasAffinity(fighter, 'Earth')],
});
const equipmentInstantDeath = Object.freeze({
  card_253: [100, fighter => hasAbility(fighter.cardId, ABILITY.DEFENSIVE)],
});

const noHitEffects = () => {};
const physicalStrikeDamage = strike => strike.components?.find(component => component.type === 'physical')?.dealt ??
  (strike.damageType === 'physical' ? strike.dealt : 0);

export function reserveSuccessfulHit(fighters, strike, context, noteProvisionalDefeat) {
  const dealt = physicalStrikeDamage(strike);
  if (!(dealt >= 1)) return noHitEffects;
  const hit = strike.components ? { ...strike, dealt } : strike;
  const { role, target, attempt } = strike;
  const fighter = fighters[role];
  const targetAtReserve = fighters[target];
  const creature = fighter.cardId;
  const sources = [
    { kind: 'creature', id: creature, effect: creatureHitEffects[creature], instantDeath: creatureInstantDeath[creature] },
    ...combatEquipmentItems(fighter).map(({ instance = {}, hitStatus }) => {
      const { cardId: id, instanceId } = instance;
      return { kind: 'equipment', id, instanceId, effect: hitStatus ? statusHit(hitStatus, true) : equipmentHitEffects[id],
        instantDeath: equipmentInstantDeath[id] };
    }),
  ].filter(({ kind, effect, instantDeath }) => (effect || instantDeath) && !effectsSuppressed(context, role, 'hit', kind));
  if (noteProvisionalDefeat && sources.some(({ id }) => hitTransformationTargetId(id) || (id === 'card_197' && returnHitEligible(targetAtReserve)))) {
    noteProvisionalDefeat();
  }

  return () => {
    for (const { id: sourceCardId, instanceId, effect } of sources) {
      const result = effect?.(fighters, role, target, sourceCardId, context, hit);
      if (result) {
        if (instanceId) context.useEquipment?.(instanceId);
        context.emit({ type: 'hit_effect', role, sourceCardId, attempt, ...result });
      }
    }
    const checked = new Set();
    for (const { kind, id: sourceCardId, instanceId, instantDeath } of sources) {
      if (!instantDeath || fighters[target].escaped || checked.has(sourceCardId) || context.explicitlyDestroyed?.(target)) continue;
      const [chance, condition] = instantDeath;
      if (condition && !condition(fighters[target])) continue;
      checked.add(sourceCardId);
      if (instanceId) context.useEquipment?.(instanceId);
      const succeeded = context.checkChance(chance);
      if (succeeded) {
        const previousStats = fighters[target] === targetAtReserve ? strike.previousStats : permanentStats(fighters[target]);
        context.defeat(target, combatSource(fighters, role, sourceCardId, kind), previousStats);
      }
      context.emit({ type: 'hit_effect', role, target, sourceCardId, attempt, effect: 'instant-death', chance, succeeded });
    }
  };
}

export const resolveSuccessfulHit = (fighters, strike, context) => reserveSuccessfulHit(fighters, strike, context)();

function levelEffect(role, sourceCardId, context, delta) {
  const level = context.changeLevel(role, delta, sourceCardId);
  return level && (level.from !== level.to || level.reason) ? { effect: 'territory-level', ...level } : null;
}

const discardOwnHandCard = (_fighters, role, source, context) => destroyHandCard(role, source, context);
const raiseLevel = (_fighters, role, source, context) => levelEffect(role, source, context, 1);
const growMaxHealth = Object.freeze({ maxHealthDelta: 10, maxHealthCap: 100 });
const growAttackAndMaxHealth = Object.freeze({ ...growMaxHealth, attackDelta: 10, attackCap: 100 });

function dealBaseDamage(fighters, role, target, source, kind, amount, context) {
  if (!fighters[target].alive || !amount) return null;
  const before = fighters[target].exposedBaseHealth;
  context.damageBase(target, amount, combatSource(fighters, role, source, kind));
  return { effect: 'base-damage', target, attempted: amount, amount: before - fighters[target].exposedBaseHealth };
}

function destroyCombatant(fighters, role, target, source, kind, context) {
  if (!fighters[target].alive || context.explicitlyDestroyed?.(target)) return null;
  context.defeat(target, combatSource(fighters, role, source, kind));
  return { effect: 'destroy-creature', target };
}

function grantCrystals(role, amount, context) {
  if (!amount) return null;
  context.credit(role, amount);
  return { effect: 'crystal-gain', amount };
}

function sumAttackDamage(totals, excluding) {
  return Object.entries(totals).reduce((sum, [kind, amount]) => sum + (kind === excluding ? 0 : amount), 0);
}

const creatureDefeatEffects = Object.freeze({
  card_100: (fighters, role, source, context) => dealBaseDamage(fighters, role, opponent(role), source, 'creature', 30, context),
  card_119: (_fighters, role, source, context) => {
    const draw = context.draw(role, 1, source);
    return draw?.count ? { effect: 'draw', count: draw.count } : null;
  },
  card_171: (_fighters, role, _source, context) => grantCrystals(role, context.lap(role) * 50, context),
  card_180: (_fighters, role, source, context) => levelEffect(role, source, context, -1),
  card_182: (_fighters, role, _source, context) =>
    grantCrystals(role, context.deployed().filter(creature => hasAffinity(creature, 'Fire')).length * 10, context),
  card_201: (fighters, role, source, context) => destroyCombatant(fighters, role, opponent(role), source, 'creature', context),
});

const equipmentDefeatEffects = Object.freeze({
  card_267: (fighters, role, source, context) => dealBaseDamage(fighters, role, opponent(role), source, 'equipment',
    Math.floor(fighters[opponent(role)].exposedBaseHealth / 2), context),
  card_319: (_fighters, role, source, context) => {
    const draw = context.drawToLimit(role, source);
    return draw?.count ? { effect: 'draw', count: draw.count } : null;
  },
});

const creatureVictoryEffects = Object.freeze({
  card_184: (_fighters, _role, _source, _context, before) =>
    ({ effect: 'permanent-stats', stats: trainPermanentStats(before, growAttackAndMaxHealth) }),
  card_186: (_fighters, role, source, context, _before, defeated) => {
    const target = opponent(role);
    const cardId = defeated?.permanentCardId;
    if (!cardId) return null;
    const removed = context.removeMatchingCopies(target, cardId, source);
    return removed && { effect: 'remove-matching-copies', target, cardId, ...removed };
  },
  card_201: (fighters, role, source, context) => destroyCombatant(fighters, role, role, source, 'creature', context),
});

const creatureAfterCombat = Object.freeze({
  card_76_1: (_fighters, role, source, context) => {
    context.transformCreature(role, 'card_76', source);
  },
  card_37: (fighters, role) => {
    const target = opponent(role);
    if (!fighters[target].alive) return null;
    const { attack, health } = permanentStats(fighters[target]);
    return { effect: 'permanent-stats', target, stats: { attack: health, health: attack, maxHealth: attack } };
  },
  card_61: discardOwnHandCard,
  card_81: (_fighters, _role, _source, _context, before) => ({ effect: 'permanent-stats', stats: { ...before,
    attack: changePermanentStat(before.attack, -10), health: changePermanentStat(before.health, -10) } }),
  card_110: discardOwnHandCard,
  card_120: (_fighters, _role, _source, _context, before) => ({ effect: 'permanent-stats', stats: trainPermanentStats(before, growMaxHealth) }),
  card_121: (_fighters, role, _source, context) => {
    const totals = context.attackTotals?.[role];
    const damage = totals ? sumAttackDamage(totals.received, 'scroll') - (totals.scrollReflectionReceived ?? 0) : context.strikes.reduce((total, strike) =>
      total + (strike.target === role ? physicalStrikeDamage(strike) : 0), 0);
    const amount = damage * 5;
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
  card_235: (fighters, role, source, context) => !isEquipped(fighters[role]) &&
    applyCombatStatus(fighters, role, 'defender', 'half-toll', source, context),
  card_240: (fighters, role, source, context) => context.attackTotals[role].dealt === 0 &&
    destroyCombatant(fighters, role, opponent(role), source, 'creature', context),
});

const equipmentAfterCombat = Object.freeze({
  card_249: (fighters, role, sourceCardId, context) => {
    context.transformCreature(role, survivingEquipmentTransformationTargetId(sourceCardId), sourceCardId,
      { source: transformationSource(fighters, role, 'equipment', sourceCardId) });
  },
  card_251: (fighters, role, source, context) => dealBaseDamage(fighters, role, opponent(role), source, 'equipment',
    sumAttackDamage(context.attackTotals[role].received), context),
  card_270: (fighters, role, source, context) => applyCombatStatus(fighters, role, opponent(role), 'death-sentence', source, context),
  card_279: (fighters, role, source, context) => {
    const wearer = fighters[role];
    if (wearer.exposedBaseHealth + wearer.temporaryBonusHealth + wearer.terrainBonusHealth > 20) return null;
    const targets = [role, opponent(role)].filter(target => destroyCombatant(fighters, role, target, source, 'equipment', context));
    return { effect: 'destroy-combatants', targets };
  },
  card_306: raiseLevel,
});

const antiRegenerationEffects = Object.freeze({
  card_264: (fighters, role, source, context) => destroyCombatant(fighters, role, opponent(role), source, 'equipment', context),
});

const armedCreatureEffects = Object.freeze({
  card_58: (fighters, role, source, context) => destroyCombatant(fighters, role, role, source, 'creature', context),
});

export const hasCombatFollowup = id => [creatureHitEffects, equipmentHitEffects, creatureInstantDeath, equipmentInstantDeath,
  creatureDefeatEffects, equipmentDefeatEffects, creatureVictoryEffects, creatureAfterCombat, equipmentAfterCombat,
  antiRegenerationEffects, armedCreatureEffects].some(registry => Object.hasOwn(registry, id));

function resolveEffect(fighters, role, context, { type, kind, registry }, defeated, item) {
  const fighter = fighters[role];
  const sourceCardId = kind === 'equipment' ? item?.instance?.cardId : fighter.cardId;
  const effect = registry[sourceCardId];
  if (!effect || (type !== 'defeat_effect' && !fighter.alive) || effectsSuppressed(context, role, type, kind)) return;
  const afterCombat = type === 'after_combat' || type === 'anti_regeneration' || type === 'creature_self_destruction';
  if ((afterCombat || type === 'defeat_effect') &&
    context.afterCombatBlocked?.(role, afterCombat ? 'after_combat' : type, kind, sourceCardId)) return;

  const result = effect(fighters, role, sourceCardId, context, permanentStats(fighter), defeated);
  if (item && (result || fighters[role] !== fighter)) context.useEquipment?.(item.instance.instanceId);
  if (!result) return;
  const { stats, ...details } = result;
  const event = { type, role, sourceCardId, ...details };
  if (!stats) {
    context.emit(event);
    return;
  }

  const target = details.target ?? role;
  const recipient = fighters[target];
  const before = permanentStats(recipient);
  if (stats.attack === before.attack && stats.health === before.health && stats.maxHealth === before.maxHealth) return;
  applyPermanentStats(recipient, stats);
  const lethal = !stats.health || !stats.maxHealth;
  if (lethal) context.defeat(target, combatSource(fighters, role, sourceCardId, kind), before);
  context.emit({ ...event, before, after: permanentStats(recipient), ...(lethal && { lethal }) });
}

export function resolveCreatureAfterCombat(fighters, role, context) {
  resolveEffect(fighters, role, context, { type: 'after_combat', kind: 'creature', registry: creatureAfterCombat });
}

export function resolveEquipmentAfterCombat(fighters, role, context) {
  for (const item of combatEquipmentItems(fighters[role])) {
    resolveEffect(fighters, role, context, { type: 'after_combat', kind: 'equipment', registry: equipmentAfterCombat }, undefined, item);
  }
}

export function resolveDefeatEffects(fighters, role, context) {
  resolveEffect(fighters, role, context, { type: 'defeat_effect', kind: 'creature', registry: creatureDefeatEffects });
  for (const item of combatEquipmentItems(fighters[role])) {
    resolveEffect(fighters, role, context, { type: 'defeat_effect', kind: 'equipment', registry: equipmentDefeatEffects }, undefined, item);
  }
}

export function resolveVictoryEffects(fighters, role, context, defeated) {
  resolveEffect(fighters, role, context, { type: 'victory_effect', kind: 'creature', registry: creatureVictoryEffects }, defeated);
}

export function resolveAntiRegeneration(fighters, role, context) {
  if (!context.regenerated(opponent(role))) return;
  for (const item of combatEquipmentItems(fighters[role])) {
    resolveEffect(fighters, role, context, { type: 'anti_regeneration', kind: 'equipment', registry: antiRegenerationEffects }, undefined, item);
  }
}

export function resolveArmedCreatureDestruction(fighters, role, context) {
  resolveEffect(fighters, role, context, { type: 'creature_self_destruction', kind: 'creature', registry: armedCreatureEffects });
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
      return `${source} changed ${recipient ? `${recipient}’s` : 'its'} permanent stats (${changes.join(', ')})` +
        `${event.lethal ? (recipient ? ' and destroyed it' : ' and was destroyed') : ''}.`;
    }
    case 'status': return `${source} applied ${statusDefinition(statusId)?.name ?? statusId} to ${recipient}.`;
    case 'status-resisted': return `${recipient}’s innate protection prevented ${source} from applying ${statusDefinition(statusId)?.name ?? statusId}.`;
    case 'destroy-hand-card': return `${source} destroyed ${(cardId && cardNameById?.(cardId)) || 'a card'} in ` +
      `${role === target ? 'its controller’s' : 'the opposing'} hand.`;
    case 'remove-matching-copies': {
      const name = cardNameById?.(cardId) ?? cardId;
      const handCount = event.handRemovedCount ?? event.handRemoved.length, pileCount = event.pileRemoved;
      if (handCount + pileCount === 0) return `${source} found no matching ${name} copies in the opposing hand or draw pile.`;
      return `${source} removed ${handCount} ${name} ${handCount === 1 ? 'copy' : 'copies'} from the opposing hand ` +
        `and ${pileCount} from the remaining draw pile.`;
    }
    case 'redraw-hand': {
      const discarded = event.discardedCount ?? event.discarded.length, drawn = event.drawnCount ?? event.drawn.length;
      return `${source} made the opponent discard their entire ${discarded}-card hand and draw ${drawn} ${drawn === 1 ? 'card' : 'cards'}.`;
    }
    case 'forced-return': return `${source}’s forced-return check failed against ${recipient}.`;
    case 'crystals': return `${source} earned its controller ${amount} C from damage received.`;
    case 'crystal-gain': return `${source} earned its controller ${amount} C.`;
    case 'steal-crystals': return `${source} stole ${amount} C from ${recipient}’s controller.`;
    case 'drain-health': return `${source} gained ${amount} Health from its hit.`;
    case 'base-damage': return `${source} removed ${amount} exposed base Health from ${recipient}.`;
    case 'instant-death': return event.succeeded ? `${source} destroyed ${recipient} with Instant Death.` :
      `${source}’s Instant Death check failed against ${recipient}.`;
    case 'destroy-creature': return `${source} destroyed ${role === target ? 'itself' : recipient}.`;
    case 'destroy-combatants': return `${source} destroyed ${event.targets.map(key => fighters[key].cardName).join(' and ')}.`;
    case 'draw': return `${source} let its controller draw ${count === 1 ? 'a card' : `${count} cards`}.`;
    case 'territory-level': return reason ? `${source} could not change the combat territory level. ${reason}` :
      `${source} changed the combat territory level from ${from} to ${to}.`;
    default: return '';
  }
}
