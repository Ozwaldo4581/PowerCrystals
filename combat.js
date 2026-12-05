import { CONFIG, MAP, nextSpaceId } from './config.js';
import { CHAIN_ELEMENTS, territoryOwner } from './economy.js';
import { expandRecipe } from './opening-deal.js';
import { ABILITY, getCreatureAbility, hasAbility, matchingCombatPredicate, combatMatchText } from './combat-abilities.js';

export { ABILITY, getCreatureAbility, hasAbility };
export const LIVING_FLAME_ACTIVATION_COST = 30;
export const INITIATIVE = Object.freeze({ LAST: -1, ORDINARY: 0, FIRST: 1 });

export function creatureNeighbors(spaceId) {
  return [nextSpaceId(spaceId), (spaceId + MAP.spaces.length - 1) % MAP.spaces.length];
}

const adjacency = (state, spaceId, controller) =>
  10 * creatureNeighbors(spaceId).filter(id => territoryOwner(state, id) === controller).length;

function describeFighter(controller, creature, definition, adjacencyAttack, terrainBonusHealth) {
  const { instance, attack, health, maxHealth } = creature;
  return Object.freeze({
    controller, cardId: instance.cardId, cardName: definition?.name ?? instance.cardId, instanceId: instance.instanceId, instance,
    affinity: definition?.element ?? 'Neutral', permanentAttack: attack, permanentCurrentHealth: health,
    permanentMaxHealth: maxHealth, adjacencyAttack, terrainBonusHealth,
  });
}

export const INVASION = Object.freeze({ LANDING: 'landing_invasion', MOVEMENT: 'movement_invasion' });

export function describeLandingCombat(state, landing, instance, definition, cardsById) {
  const creature = { instance, attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth };
  return describeCombat(state, { kind: INVASION.LANDING, landing, spaceId: landing.spaceId, cost: definition.costCrystals },
    landing.visitor, creature, definition, cardsById);
}

export function describeMovementCombat(state, originId, spaceId, actor, creature, cardsById, activationCost = 0) {
  return describeCombat(state, { kind: INVASION.MOVEMENT, originId, spaceId, cost: 0, activationCost },
    actor, creature, cardsById[creature.instance.cardId], cardsById);
}

// Public, equipment-free matchup. For movement, the supplied board already has a vacant origin.
function describeCombat(state, context, actor, creature, definition, cardsById) {
  const { spaceId } = context;
  const tile = state.territories[spaceId];
  const defender = tile.creature;
  const def = cardsById?.[defender.instance.cardId];
  const terrainHealth = CHAIN_ELEMENTS.includes(tile.element) && def?.element === tile.element ? tile.level * 10 : 0;
  return Object.freeze({
    ...context, level: tile.level, terrain: tile.element,
    invader: describeFighter(actor, creature, definition, adjacency(state, spaceId, actor), 0),
    defender: describeFighter(tile.owner, defender, def, adjacency(state, spaceId, tile.owner), terrainHealth),
  });
}

// Pure preparation for revealed equipment or hypothetical AI outcomes.
export function prepareCombat(battle, { invader = null, defender = null } = {}) {
  function combatant(role, equipment) {
    const fighter = battle[role];
    const intrinsicAttack = role === 'invader' ? (getCreatureAbility(fighter.cardId, ABILITY.INVASION_ATTACK) ?? 0) : 0;
    const intrinsicFirstStrike = hasAbility(fighter.cardId, ABILITY.FIRST_STRIKE);
    const equipmentAttack = equipment?.attack ?? 0;
    const combatAttack = Math.max(0, fighter.permanentAttack + intrinsicAttack + equipmentAttack + fighter.adjacencyAttack);
    const temporaryBonusHealth = equipment?.health ?? 0;
    const exposedBaseHealth = fighter.permanentCurrentHealth;
    const initiative = intrinsicFirstStrike || equipment?.firstStrike ? INITIATIVE.FIRST : INITIATIVE.ORDINARY;
    return {
      ...fighter, equipment, intrinsicAttack, intrinsicFirstStrike, equipmentAttack, combatAttack,
      temporaryBonusHealth, exposedBaseHealth, initiative,
      alive: exposedBaseHealth + temporaryBonusHealth + fighter.terrainBonusHealth > 0,
    };
  }
  return { ...battle, invader: combatant('invader', invader), defender: combatant('defender', defender) };
}

function applyDamage(target, amount, scroll) {
  let remaining = Math.max(0, amount);
  const damage = { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 0 };
  for (const pool of Object.keys(damage)) {
    if (scroll && pool === 'terrainBonusHealth') continue;
    const absorbed = Math.min(remaining, target[pool]);
    target[pool] -= absorbed;
    remaining -= absorbed;
    damage[pool] = absorbed;
  }
  target.alive = target.exposedBaseHealth + target.temporaryBonusHealth + (scroll ? 0 : target.terrainBonusHealth) > 0;
  return damage;
}

export const applyPhysicalDamage = (target, amount) => applyDamage(target, amount, false);

const roles = ['invader', 'defender'];
const healthSnapshot = fighter => Object.freeze({
  exposedBaseHealth: fighter.exposedBaseHealth,
  temporaryBonusHealth: fighter.temporaryBonusHealth,
  terrainBonusHealth: fighter.terrainBonusHealth,
  alive: fighter.alive,
});
const healthFrame = fighters => Object.freeze(Object.fromEntries(roles.map(role => [role, healthSnapshot(fighters[role])])));

export function resolveCombat(encounter) {
  const fighters = { invader: { ...encounter.invader }, defender: { ...encounter.defender } };
  const attackOrder = Object.freeze(fighters.defender.initiative > fighters.invader.initiative ? ['defender', 'invader'] : ['invader', 'defender']);
  const strikes = [];
  for (const role of attackOrder) {
    const other = role === 'invader' ? 'defender' : 'invader';
    const attacker = fighters[role], target = fighters[other];
    if (!attacker.alive || !target.alive) break;
    const scrollAttack = attacker.equipment?.scrollAttack ?? null;
    const scroll = scrollAttack !== null;
    const scrollCriticalHit = scroll && Boolean(attacker.equipment.scrollCriticalAffinities?.includes(target.affinity));
    const critical = scroll ? null : matchingCombatPredicate([
      getCreatureAbility(attacker.cardId, ABILITY.CRITICAL_HIT), attacker.equipment?.physicalCritical,
    ], attacker, target);
    const criticalHit = Boolean(critical);
    const attack = attacker.combatAttack;
    const outgoing = Math.floor((scroll ? scrollAttack : attack) * (criticalHit || scrollCriticalHit ? 1.5 : 1));
    const immune = scroll ? null : matchingCombatPredicate([
      getCreatureAbility(target.cardId, ABILITY.PHYSICAL_IMMUNITY), ...(target.equipment?.physicalImmunity ?? []),
    ], target, attacker);
    const immunity = Boolean(immune);
    const reduction = !scroll && !immunity &&
      (hasAbility(target.cardId, ABILITY.PHYSICAL_REDUCTION) || Boolean(target.equipment?.physicalReduction));
    const receivedDamage = immunity ? 0 : reduction ? Math.floor(outgoing / 2) : outgoing;
    const damage = applyDamage(target, receivedDamage, scroll);
    const dealt = Object.values(damage).reduce((sum, value) => sum + value, 0);
    strikes.push(Object.freeze({ role, target: other, attack, criticalHit,
      criticalMatch: critical ? combatMatchText(critical, attacker, target) : null, scrollAttack, scrollCriticalHit,
      damageType: scroll ? 'scroll' : 'physical', physicalDamage: scroll ? null : outgoing,
      outgoing, immunity, immunityMatch: immune ? combatMatchText(immune, target, attacker) : null,
      reduction, receivedDamage, overkill: receivedDamage - dealt, dealt, damage: Object.freeze(damage),
      defeated: !target.alive, health: healthFrame(fighters) }));
  }
  const regeneration = [];
  for (const role of roles) {
    const fighter = fighters[role];
    const regenerates = getCreatureAbility(fighter.cardId, ABILITY.REGENERATES);
    if (!fighter.alive || !regenerates || (regenerates.exceptTerrain && regenerates.exceptTerrain === encounter.terrain)) continue;
    const from = fighter.exposedBaseHealth, to = fighter.permanentMaxHealth;
    if (from >= to) continue;
    fighter.exposedBaseHealth = to;
    regeneration.push(Object.freeze({ role, from, to, health: healthFrame(fighters) }));
  }
  return { ...fighters, attackOrder, strikes, regeneration };
}

export const survivingHealth = fighter => Math.min(fighter.permanentMaxHealth, fighter.exposedBaseHealth);

// The live log and replay describe resolved values, never recalculate outcomes.
export function combatEffectText(event, fighters, includePools = false) {
  const actor = fighters[event.role];
  if (event.type === 'regeneration') {
    return `${actor.cardName} regenerated after the strikes: ${event.from} → ${event.to} persistent Health.`;
  }
  const target = fighters[event.target];
  const { damageType, attack, criticalHit, criticalMatch, scrollCriticalHit, scrollAttack, outgoing, immunity, immunityMatch,
    reduction, receivedDamage, dealt, overkill, damage, defeated } = event;
  const scroll = damageType === 'scroll';
  const formula = scroll ? (scrollCriticalHit ? `Scroll Critical Hit vs ${target.affinity}: ${scrollAttack} × 1.5 = ${outgoing}` : `base ${scrollAttack}`) :
    (criticalHit ? `Critical Hit ${criticalMatch}: ATK ${attack} × 1.5, rounded down to ${outgoing}` : `ATK ${attack}`);
  const response = immunity ? ` Physical immunity ${immunityMatch}: ${outgoing} → 0.` :
    reduction ? ` Physical damage reduction: floor(${outgoing} ÷ 2) = ${receivedDamage}.` : '';
  const pools = includePools ? ` ${scroll ? 'Terrain bypassed' : `${damage.terrainBonusHealth} absorbed by terrain`}, ` +
    `${damage.temporaryBonusHealth} absorbed by equipment, ${damage.exposedBaseHealth} lost from persistent Health.` : '';
  return `${actor.cardName} → ${target.cardName}: ${outgoing} ${damageType} damage (${formula}).${response} ` +
    `${dealt} Health removed.${overkill ? ` ${overkill} overkill.` : ''}${pools}${defeated ? ' Target defeated.' : ''}`;
}

// Only committed battles are recorded. Each frame is an immutable snapshot, not a live board reference.
export function recordBattle(encounter, fight, settlement, tile, payment) {
  const fighters = Object.freeze(Object.fromEntries(roles.map(role => {
    const { instance, equipment, ...fighter } = encounter[role];
    const item = equipment && Object.freeze({ cardId: equipment.instance.cardId, instanceId: equipment.instance.instanceId,
      cost: equipment.cost, attack: equipment.attack, health: equipment.health, assist: Boolean(equipment.assist), firstStrike: Boolean(equipment.firstStrike),
      scrollAttack: equipment.scrollAttack, scrollCriticalAffinities: equipment.scrollCriticalAffinities,
      physicalCritical: equipment.physicalCritical, physicalImmunity: equipment.physicalImmunity,
      physicalReduction: equipment.physicalReduction });
    return [role, Object.freeze({ ...fighter, equipment: item })];
  })));
  const health = healthFrame(encounter);
  const cleanup = Object.freeze(Object.fromEntries(roles.map(role => [role, Object.freeze({ alive: fight[role].alive,
    exposedBaseHealth: fight[role].alive ? survivingHealth(fight[role]) : 0, temporaryBonusHealth: 0, terrainBonusHealth: 0 })])));
  const occupant = tile.creature && Object.freeze({ cardId: tile.creature.instance.cardId, instanceId: tile.creature.instance.instanceId,
    health: tile.creature.health, maxHealth: tile.creature.maxHealth });
  const event = (type, data) => Object.freeze({ type, ...data });
  const events = [event('equipment_reveal', { health, fighters }), event('prepare', { health, fighters, attackOrder: fight.attackOrder }),
    ...fight.strikes.map(strike => event('strike', strike)),
    ...fight.regeneration.map(healing => event('regeneration', healing)),
    event('survival', { health: healthFrame(fight), outcome: settlement.outcome }),
    event('settlement', { health: cleanup, outcome: settlement.outcome, returned: settlement.returned,
      owner: tile.owner, level: tile.level, terrain: tile.element, occupant, returnedCopy: settlement.returnedCopy })];
  if (payment.toll !== null) events.push(event('landing_toll', { health: cleanup, amount: payment.toll, ...payment.tollResolution }));
  return Object.freeze({ kind: encounter.kind, landingId: encounter.landing?.id ?? null, originId: encounter.originId ?? null,
    spaceId: encounter.spaceId, deploymentCost: encounter.cost, activationCost: encounter.activationCost ?? 0,
    fighters, events: Object.freeze(events) });
}

// The board outcome is shared by live settlement and public combat projections.
export function combatTerritory(tile, { invader, defender }) {
  if (defender.alive) return { ...tile, creature: { ...tile.creature, health: survivingHealth(defender) } };
  const { status, ...rest } = tile;
  return invader.alive ? { ...rest, owner: invader.controller, creature: { instance: invader.instance,
    attack: invader.permanentAttack, health: survivingHealth(invader), maxHealth: invader.permanentMaxHealth } } :
    { ...rest, owner: null, creature: null, level: CONFIG.territoryStartLevel };
}

// Apply the final survival states, independent of how the attack stage produced them.
// The rules coordinator owns reservations, one-time commits, logs, and toll settlement.
export function settleCombat(state, encounter, { invader, defender }, handLimit) {
  const { spaceId } = encounter;
  const tile = state.territories[spaceId];
  const deaths = [invader, defender].filter(fighter => !fighter.alive).map(fighter => ({
    controller: fighter.controller, instance: fighter.instance, kind: encounter.kind, spaceId,
    ...(encounter.kind === INVASION.LANDING ? { landingId: encounter.landing.id } : { originId: encounter.originId }),
  }));
  state.creatureDeaths.push(...deaths);
  let outcome, returned = null, returnedCopy = null;
  if (defender.alive) {
    tile.creature.health = survivingHealth(defender);
    outcome = invader.alive ? 'retreat' : 'defended';
    if (invader.alive) {
      const participant = state.participants[invader.controller];
      const [fresh] = expandRecipe({ [invader.cardId]: 1 });
      returned = participant.hand.length < handLimit ? 'hand' : 'spent';
      participant[returned].push(fresh);
      // Keep the original-to-fresh link in the committed record, not in a live card zone.
      returnedCopy = Object.freeze({ fromInstanceId: invader.instanceId, instanceId: fresh.instanceId, cardId: fresh.cardId });
    }
  } else {
    outcome = invader.alive ? 'captured' : 'vacant';
    Object.assign(tile, combatTerritory(tile, { invader, defender }));
    delete tile.status;
  }
  return { outcome, returned, returnedCopy, deaths, owner: tile.owner };
}
