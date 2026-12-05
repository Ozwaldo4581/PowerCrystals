import { CONFIG, MAP, nextSpaceId } from './config.js';
import { territoryOwner } from './economy.js';
import { affinitiesOf, hasAffinity, hasTerrainAffinity, isOrdinaryElement } from './affinities.js';
import { addFreshHandCard, returnToDrawPile, returnToHand } from './direct-hand-effects.js';
import { recordCreatureDestruction } from './destruction.js';
import { captureCombatSetup, prepareCombatants, healCombatHealth, restoreCombatHealth, survivingHealth } from './combat-preparation.js';
import { ABILITY, INITIATIVE, getCreatureAbility, hasAbility, matchingCombatPredicate, combatMatchText,
  combatAttackCount, combatScroll, blocksScrollPayload } from './combat-abilities.js';
import { clearStatus } from './shared-status.js';

export { ABILITY, INITIATIVE, getCreatureAbility, hasAbility, survivingHealth };
export { combatSetupOutcomes, sampleCombatSetup } from './combat-preparation.js';
export const LIVING_FLAME_ACTIVATION_COST = 30;

export function creatureNeighbors(spaceId) {
  return [nextSpaceId(spaceId), (spaceId + MAP.spaces.length - 1) % MAP.spaces.length];
}

const adjacency = (state, spaceId, controller) =>
  10 * creatureNeighbors(spaceId).filter(id => territoryOwner(state, id) === controller).length;

function describeFighter(controller, creature, definition, adjacencyAttack, terrainBonusHealth) {
  const { instance, attack, health, maxHealth } = creature;
  const affinities = Object.freeze(affinitiesOf(definition ?? { element: 'Neutral' }).slice());
  return Object.freeze({
    controller, cardId: instance.cardId, cardName: definition?.name ?? instance.cardId, instanceId: instance.instanceId, instance,
    affinities, affinity: affinities.join(' + '), permanentAttack: attack, permanentCurrentHealth: health,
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

/** Terrain Health is determined from the entering defender, before any temporary form. */
export function defenderTerrainHealth(definition, terrain, level, territoryStatus) {
  if (territoryStatus?.id === 'terrain-break') return 0;
  if (territoryStatus?.id === 'terrain-bond') return level * 10;
  const adapts = isOrdinaryElement(terrain) && hasAbility(definition?.id, ABILITY.TERRAIN_COMPATIBILITY);
  return hasTerrainAffinity(definition, terrain) || adapts ? level * 10 : 0;
}

// Public, equipment-free matchup. For movement, the supplied board already has a vacant origin.
function describeCombat(state, context, actor, creature, definition, cardsById) {
  const { spaceId } = context;
  const tile = state.territories[spaceId];
  const defender = tile.creature;
  const def = cardsById?.[defender.instance.cardId];
  const terrainHealth = defenderTerrainHealth(def, tile.element, tile.level, tile.status);
  const territoryStatus = tile.status && Object.freeze({ id: tile.status.id, sourceCardId: tile.status.sourceCardId });
  return Object.freeze({
    ...context, level: tile.level, terrain: tile.element, setupSnapshot: captureCombatSetup(state, cardsById),
    ...(territoryStatus && { territoryStatus }),
    invader: describeFighter(actor, creature, definition, adjacency(state, spaceId, actor), 0),
    defender: describeFighter(tile.owner, defender, def, adjacency(state, spaceId, tile.owner), terrainHealth),
  });
}

function applyBeforeCombatGrowth(fighter, equipment) {
  const cap = getCreatureAbility(fighter.cardId, ABILITY.ASSIST_MAX_HEALTH_GROWTH);
  if (!cap || !equipment?.assist || fighter.permanentMaxHealth >= cap) return fighter;
  const increase = Math.min(equipment.health, cap - fighter.permanentMaxHealth);
  return { ...fighter, beforeCombatMaxHealthIncrease: increase,
    permanentMaxHealth: fighter.permanentMaxHealth + increase,
    permanentCurrentHealth: fighter.permanentCurrentHealth + increase };
}

// Pure preparation for revealed equipment or hypothetical AI outcomes.
export function prepareCombat(battle, loadout = {}, { setupRolls } = {}) {
  const invader = applyBeforeCombatGrowth(battle.invader, loadout.invader);
  const defender = applyBeforeCombatGrowth(battle.defender, loadout.defender);
  return prepareCombatants({ ...battle, invader, defender }, loadout, setupRolls);
}

function applyDamage(target, amount, bypassesTerrain) {
  let remaining = Math.max(0, amount);
  const damage = { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 0 };
  for (const pool of Object.keys(damage)) {
    if (bypassesTerrain && pool === 'terrainBonusHealth') continue;
    const absorbed = Math.min(remaining, target[pool]);
    target[pool] -= absorbed;
    remaining -= absorbed;
    damage[pool] = absorbed;
  }
  target.alive = target.exposedBaseHealth + target.temporaryBonusHealth + (bypassesTerrain ? 0 : target.terrainBonusHealth) > 0;
  return damage;
}

export const applyPhysicalDamage = (target, amount) => applyDamage(target, amount, false);

const roles = ['invader', 'defender'];
const persistentStats = fighter => Object.freeze({ attack: fighter.permanentAttack,
  health: survivingHealth(fighter), maxHealth: fighter.permanentMaxHealth });
const healthSnapshot = fighter => Object.freeze({
  exposedBaseHealth: fighter.exposedBaseHealth,
  suppressedBaseHealth: fighter.suppressedBaseHealth ?? 0,
  temporaryBonusHealth: fighter.temporaryBonusHealth,
  terrainBonusHealth: fighter.terrainBonusHealth,
  alive: fighter.alive,
});
const healthFrame = fighters => Object.freeze(Object.fromEntries(roles.map(role => [role, healthSnapshot(fighters[role])])));

function physicalTerrainBypass(attacker, target) {
  const intrinsic = getCreatureAbility(attacker.cardId, ABILITY.TERRAIN_BYPASS);
  const equipment = attacker.equipment?.terrainBypass;
  return intrinsic === true || equipment === true || Boolean(matchingCombatPredicate([intrinsic, equipment], attacker, target));
}

function immunityMatchFor(attacker, target, scroll, terrainBypass) {
  if (scroll) return blocksScrollPayload(target) ? 'vs scroll attacks' : null;
  if (terrainBypass && (hasAbility(target.cardId, ABILITY.BYPASS_IMMUNITY) || target.equipment?.bypassImmunity)) {
    return 'vs terrain bypass';
  }
  const match = matchingCombatPredicate([
    getCreatureAbility(target.cardId, ABILITY.PHYSICAL_IMMUNITY), ...(target.equipment?.physicalImmunity ?? []),
  ], target, attacker);
  if (match) return combatMatchText(match, target, attacker);
  return target.equipment?.physicalImmunityAll ? 'vs all physical attacks' : null;
}

function resolveStrike(fighters, role, attempt, attackCount) {
  const other = role === 'invader' ? 'defender' : 'invader';
  const attacker = fighters[role], target = fighters[other];
  const scroll = combatScroll(attacker);
  const scrollAttack = scroll?.attack ?? null;
  const scrollAffinities = attacker.equipment?.scrollCriticalAffinities;
  const matchingScrollAffinity = scrollAffinities?.find(element => hasAffinity(target, element));
  const scrollCriticalHit = Boolean(scroll && (hasAbility(attacker.cardId, ABILITY.SCROLL_CRITICAL) || matchingScrollAffinity));
  const critical = scroll ? null : matchingCombatPredicate([
    getCreatureAbility(attacker.cardId, ABILITY.CRITICAL_HIT), attacker.equipment?.physicalCritical,
  ], attacker, target);
  const criticalHit = Boolean(critical);
  const attack = attacker.combatAttack;
  const terrainBypass = !scroll && physicalTerrainBypass(attacker, target);
  const gentleChant = attacker.playerStatusId === 'gentle-chant';
  const outgoing = Math.floor((scrollAttack ?? attack) * (criticalHit || scrollCriticalHit ? 1.5 : 1) * (gentleChant ? 0.5 : 1));
  const immunityMatch = immunityMatchFor(attacker, target, scroll, terrainBypass);
  const immunity = Boolean(immunityMatch);
  const absorption = getCreatureAbility(target.cardId, ABILITY.ABSORPTION);
  const absorbs = !scroll && !immunity && Boolean(matchingCombatPredicate([absorption], target, attacker));
  const absorbed = absorbs ? outgoing : 0;
  const reduction = !scroll && !immunity && !absorbs &&
    (hasAbility(target.cardId, ABILITY.PHYSICAL_REDUCTION) || Boolean(target.equipment?.physicalReduction));
  if (absorbed > 0) healCombatHealth(target, absorbed);
  const receivedDamage = immunity || absorbs ? 0 : reduction ? Math.floor(outgoing / 2) : outgoing;
  const previousStats = persistentStats(target);
  const damage = applyDamage(target, receivedDamage, Boolean(scroll) || terrainBypass);
  const dealt = Object.values(damage).reduce((sum, value) => sum + value, 0);
  return Object.freeze({ role, target: other, attempt, attackCount, attack, criticalHit,
    criticalMatch: critical ? combatMatchText(critical, attacker, target) : null,
    scrollAttack, scrollCriticalHit, scrollCriticalAffinity: matchingScrollAffinity ?? null,
    scrollSource: scroll?.source ?? null, terrainBypass, damageType: scroll ? 'scroll' : 'physical',
    physicalDamage: scroll ? null : outgoing, outgoing, ...(gentleChant && { gentleChant }), immunity, immunityMatch, absorbed,
    reduction, receivedDamage, overkill: receivedDamage - dealt, dealt, damage: Object.freeze(damage),
    defeated: !target.alive, ...(!target.alive && { previousStats }), health: healthFrame(fighters) });
}

export function resolveCombat(encounter) {
  const fighters = { invader: { ...encounter.invader }, defender: { ...encounter.defender } };
  const attackOrder = Object.freeze(fighters.defender.initiative > fighters.invader.initiative ? ['defender', 'invader'] : ['invader', 'defender']);
  const strikes = [];
  for (const role of attackOrder) {
    const attacker = fighters[role];
    const target = fighters[role === 'invader' ? 'defender' : 'invader'];
    const attackCount = attacker.attackCount ?? combatAttackCount(attacker.cardId, attacker.equipment);
    for (let attempt = 1; attempt <= attackCount && attacker.alive && target.alive; attempt++) {
      strikes.push(resolveStrike(fighters, role, attempt, attackCount));
    }
  }
  const regeneration = [];
  for (const role of roles) {
    const fighter = fighters[role];
    const regenerates = getCreatureAbility(fighter.cardId, ABILITY.REGENERATES);
    if (!fighter.alive || !regenerates || (regenerates.exceptTerrain && regenerates.exceptTerrain === encounter.terrain)) continue;
    const { from, to } = restoreCombatHealth(fighter);
    if (from >= to) continue;
    regeneration.push(Object.freeze({ role, from, to, health: healthFrame(fighters) }));
  }
  return { ...fighters, attackOrder, strikes, regeneration };
}

// The live log and replay describe resolved values, never recalculate outcomes.
export function combatEffectText(event, fighters, includePools = false) {
  const actor = fighters[event.role];
  if (event.type === 'regeneration') {
    return `${actor.cardName} regenerated after the strikes: ${event.from} → ${event.to} persistent Health.`;
  }
  const target = fighters[event.target];
  const { damageType, attack, criticalHit, criticalMatch, scrollCriticalHit, scrollCriticalAffinity, scrollAttack, outgoing,
    gentleChant, immunity, immunityMatch, terrainBypass, absorbed, reduction, receivedDamage, dealt, overkill, damage, defeated,
    attempt, attackCount } = event;
  const scroll = damageType === 'scroll';
  const scrollCriticalMatch = scrollCriticalAffinity ? ` vs ${scrollCriticalAffinity}` : '';
  const formula = gentleChant ? (scroll ? `base ${scrollAttack}` : `ATK ${attack}`) +
    `${criticalHit || scrollCriticalHit ? ' × 1.5 Critical Hit' : ''} × 0.5 Gentle Chant, rounded down to ${outgoing}` :
    scroll ? (scrollCriticalHit ? `Scroll Critical Hit${scrollCriticalMatch}: ${scrollAttack} × 1.5 = ${outgoing}` : `base ${scrollAttack}`) :
      (criticalHit ? `Critical Hit ${criticalMatch}: ATK ${attack} × 1.5, rounded down to ${outgoing}` : `ATK ${attack}`);
  const response = immunity ? ` ${scroll ? 'Scroll' : 'Physical'} immunity ${immunityMatch}: ${outgoing} → 0.` :
    absorbed > 0 ? ` ${target.cardName} converted ${absorbed} damage into Health.` :
    reduction ? ` Physical damage reduction: floor(${outgoing} ÷ 2) = ${receivedDamage}.` : '';
  const pools = includePools ? ` ${scroll || terrainBypass ? 'Terrain bypassed' : `${damage.terrainBonusHealth} absorbed by terrain`}, ` +
    `${damage.temporaryBonusHealth} absorbed by temporary Health, ${damage.exposedBaseHealth} lost from persistent Health.` : '';
  const strike = !includePools && attackCount > 1 ? ` (strike ${attempt} of ${attackCount})` : '';
  const bypass = !includePools && terrainBypass ? ' Terrain bypass.' : '';
  return `${actor.cardName}${strike} → ${target.cardName}: ${outgoing} ${damageType} damage (${formula}).${response}${bypass} ` +
    `${dealt} Health removed.${overkill ? ` ${overkill} overkill.` : ''}${pools}${defeated ? ' Target defeated.' : ''}`;
}

// Only committed battles are recorded. Each frame is an immutable snapshot, not a live board reference.
export function recordBattle(encounter, fight, settlement, tile, payment) {
  const fighters = Object.freeze(Object.fromEntries(roles.map(role => {
    const { instance, equipment, ...fighter } = encounter[role];
    let item = null;
    if (equipment) {
      const { instance: equipped, ...effects } = equipment;
      item = Object.freeze({ ...effects, cardId: equipped.cardId, instanceId: equipped.instanceId,
        assist: Boolean(effects.assist), firstStrike: Boolean(effects.firstStrike) });
    }
    return [role, Object.freeze({ ...fighter, equipment: item })];
  })));
  const health = healthFrame(encounter);
  const cleanup = Object.freeze(Object.fromEntries(roles.map(role => [role, Object.freeze({ alive: fight[role].alive,
    exposedBaseHealth: fight[role].alive ? survivingHealth(fight[role]) : 0, suppressedBaseHealth: 0, temporaryBonusHealth: 0, terrainBonusHealth: 0 })])));
  const occupant = tile.creature && Object.freeze({ cardId: tile.creature.instance.cardId, instanceId: tile.creature.instance.instanceId,
    health: tile.creature.health, maxHealth: tile.creature.maxHealth });
  const event = (type, data) => Object.freeze({ type, ...data });
  const events = [event('equipment_reveal', { health, fighters }), event('prepare', { health, fighters, attackOrder: fight.attackOrder }),
    ...fight.strikes.map(strike => event('strike', strike)),
    ...fight.regeneration.map(healing => event('regeneration', healing)),
    event('survival', { health: healthFrame(fight), outcome: settlement.outcome }),
    event('settlement', { health: cleanup, outcome: settlement.outcome, returned: settlement.returned,
      owner: tile.owner, level: tile.level, terrain: tile.element, occupant, returnedCopy: settlement.returnedCopy,
      ...(settlement.equipmentReturns?.length && { equipmentReturns: settlement.equipmentReturns }) })];
  if (payment.toll !== null) events.push(event('landing_toll', { health: cleanup, amount: payment.toll, ...payment.tollResolution }));
  return Object.freeze({ kind: encounter.kind, landingId: encounter.landing?.id ?? null, originId: encounter.originId ?? null,
    spaceId: encounter.spaceId, deploymentCost: encounter.cost, activationCost: encounter.activationCost ?? 0,
    setupRandomness: encounter.setupRandomness, setupRolls: encounter.setupRolls, setupResolved: encounter.setupResolved,
    fighters, events: Object.freeze(events) });
}

// The board outcome is shared by live settlement and public combat projections.
export function combatTerritory(tile, { invader, defender }) {
  if (defender.alive) return { ...tile, creature: { ...tile.creature, ...persistentStats(defender) } };
  const { status, ...rest } = tile;
  return invader.alive ? { ...rest, owner: invader.controller, creature: { instance: invader.instance,
    attack: invader.permanentAttack, health: survivingHealth(invader), maxHealth: invader.permanentMaxHealth } } :
    { ...rest, owner: null, creature: null, level: CONFIG.territoryStartLevel };
}

export function equipmentReturnDestination(fighter) {
  if (!fighter.alive || !fighter.equipment) return null;
  const item = fighter.equipment;
  if (item.returnToHand) return 'hand';
  return !item.assist && !item.equipmentCreature && hasAbility(fighter.cardId, ABILITY.RETURN_EQUIPPED_ITEMS_TO_DECK) ? 'deck' : null;
}

function returnCombatEquipment(state, fight, handLimit, rng) {
  return Object.freeze(roles.flatMap(role => {
    const fighter = fight[role];
    const destination = equipmentReturnDestination(fighter);
    if (!destination) return [];
    const { controller, equipment: { instance } } = fighter;
    const participant = state.participants[controller];
    const to = destination === 'hand' ? returnToHand(participant, instance, handLimit) : 'deck';
    if (destination === 'deck') returnToDrawPile(participant, instance, rng);
    return [Object.freeze({ role, controller, cardId: instance.cardId, instanceId: instance.instanceId, to })];
  }));
}

function recordCombatDeath(state, encounter, fight, role) {
  const fighter = fight[role];
  const strike = fight.strikes?.find(event => event.target === role && event.defeated);
  const attacker = strike && fight[strike.role];
  const source = strike ? { kind: 'combat-strike', actor: attacker.controller, cardId: attacker.instance.cardId,
    instanceId: attacker.instanceId, equipmentCardId: attacker.equipment?.instance.cardId ?? null,
    attackType: strike.damageType, attempt: strike.attempt } : { kind: 'combat-preparation' };
  const death = { controller: fighter.controller, instance: fighter.instance, kind: encounter.kind,
    spaceId: encounter.spaceId, ...(encounter.kind === INVASION.LANDING ?
      { landingId: encounter.landing.id } : { originId: encounter.originId }) };
  return recordCreatureDestruction(state, death, { source,
    previousStats: strike?.previousStats ?? persistentStats(encounter[role]) });
}

// Apply the final survival states, independent of how the attack stage produced them.
// The rules coordinator owns reservations, one-time commits, logs, and toll settlement.
export function settleCombat(state, encounter, fight, handLimit, rng = Math.random) {
  const { invader, defender } = fight;
  const { spaceId } = encounter;
  const tile = state.territories[spaceId];
  const deaths = roles.filter(role => !fight[role].alive)
    .map(role => recordCombatDeath(state, encounter, fight, role)).filter(Boolean);
  const equipmentReturns = returnCombatEquipment(state, fight, handLimit, rng);
  let outcome, returned = null, returnedCopy = null;
  if (defender.alive) {
    Object.assign(tile.creature, persistentStats(defender));
    outcome = invader.alive ? 'retreat' : 'defended';
    if (invader.alive) {
      const participant = state.participants[invader.controller];
      const { instance: fresh, zone } = addFreshHandCard(participant, invader.instance.cardId, handLimit);
      returned = zone;
      // Keep the original-to-fresh link in the committed record, not in a live card zone.
      returnedCopy = Object.freeze({ fromInstanceId: invader.instanceId, instanceId: fresh.instanceId, cardId: fresh.cardId });
    }
  } else {
    outcome = invader.alive ? 'captured' : 'vacant';
    clearStatus(state, 'territory', spaceId, 'when its creature was defeated');
    Object.assign(tile, combatTerritory(tile, { invader, defender }));
  }
  return { outcome, returned, returnedCopy, deaths, equipmentReturns, owner: tile.owner };
}
