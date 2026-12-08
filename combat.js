import { CONFIG, MAP, nextSpaceId } from './config.js';
import { compatibleAttachment } from './attachments.js';
import { territoryOwner } from './economy.js';
import { affinitiesOf, hasAffinity } from './affinities.js';
import { DEFAULT_HAND_LIMIT, addFreshHandCard, returnToDrawPile, returnToHand } from './direct-hand-effects.js';
import { recordCreatureDestruction } from './destruction.js';
import { isLegalVacantCreatureTerritory } from './creature-placement.js';
import { captureCreatureIdentity, creatureWithPrintedStats, transformCombatCreature, withCreatureIdentity } from './creature-transformations.js';
import { activeGlobalSources, hasGlobalEffect } from './deployed-effects.js';
import { captureCombatSetup, combatDeployedSources, defenderTerrainHealth, prepareCombatants, healCombatHealth, restoreCombatHealth,
  survivingHealth } from './combat-preparation.js';
import { ABILITY, INITIATIVE, activeCombatEquipment, addsPhysicalToScroll, getCreatureAbility, hasAbility, matchingCombatPredicate, combatMatchText,
  combatAttackBlockReason, combatAttackCount, combatEffectSuppressed, combatEquipmentForEffects, combatEquipmentItems, combatScroll,
  combatSuppressionSource, effectiveCreatureAbility } from './combat-abilities.js';
import { selectDefensiveResponse } from './combat-responses.js';
import { combatFollowupText, reserveSuccessfulHit, resolveCreatureAfterCombat, resolveEquipmentAfterCombat,
  resolveDefeatEffects, resolveVictoryEffects, resolveAntiRegeneration, resolveArmedCreatureDestruction } from './combat-followups.js';
import { applyCombatStatus, resolveHostileCombatStatuses, resolveArmedDeathSentences } from './combat-hostile-status.js';
import { combatRoles as roles, opposingRole, combatDeathCheckpoints, createAttackAccounting } from './combat-events.js';
import { combatReplacementDefinition, quoteDefeatReplacement, replacementSnapshot, revivedFighter } from './combat-replacements.js';
import { applyCombatShareChange, applyCombatShareGrants, combatShareChangeForOption, combatShareRewardText,
  quoteVictoryShareOptions, resolveVictoryShareRewards, victoryShareChoiceSource } from './combat-victory-shares.js';
import { applyStatus, clearStatus, hasParticipantStatus, statusDefinition } from './shared-status.js';
import { enteringCombatStatus, hasBareKnuckles, isParalyzed, territoryLevelRestriction } from './status-rule-gates.js';
import { recordTerritoryUpgrade } from './territory-upgrades.js';
import { markCreatureEntry } from './turn-allowances.js';

export { ABILITY, INITIATIVE, getCreatureAbility, hasAbility, survivingHealth, defenderTerrainHealth,
  combatAttackBlockReason, combatSuppressionSource };
export { combatFormOutcomes, combatSetupOutcomes, resolveBeforeCombat, sampleCombatSetup } from './combat-preparation.js';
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
    identity: captureCreatureIdentity(definition),
    affinities, affinity: affinities.join(' + '), permanentAttack: attack, permanentCurrentHealth: health,
    permanentMaxHealth: maxHealth, adjacencyAttack, terrainBonusHealth,
    ...(creature.readiness && { readiness: creature.readiness }),
    ...(creature.attachment && { attachment: creature.attachment }),
  });
}

export const INVASION = Object.freeze({ LANDING: 'landing_invasion', MOVEMENT: 'movement_invasion', SPELL: 'spell_invasion' });

export function describeLandingCombat(state, landing, instance, definition, cardsById, cost) {
  const creature = markCreatureEntry(state, landing.visitor, creatureWithPrintedStats(instance, definition));
  return describeCombat(state, { kind: INVASION.LANDING, landing, spaceId: landing.spaceId, cost },
    landing.visitor, creature, definition, cardsById);
}

export function describeMovementCombat(state, originId, spaceId, actor, creature, cardsById, activationCost = 0, context = {}) {
  return describeCombat(state, { kind: INVASION.MOVEMENT, originId, spaceId, cost: 0, activationCost, ...context },
    actor, creature, cardsById[creature.instance.cardId], cardsById);
}

export function describeSpellInvasion(state, spaceId, actor, instance, definition, cardsById, cost, spellCombat) {
  const creature = markCreatureEntry(state, actor, creatureWithPrintedStats(instance, definition));
  return describeCombat(state, { kind: INVASION.SPELL, spaceId, cost, spellCombat }, actor, creature, definition, cardsById);
}

// Public, equipment-free matchup. A move has already vacated or retained its origin.
function describeCombat(state, context, actor, creature, definition, cardsById) {
  const { spaceId } = context;
  const tile = state.territories[spaceId];
  const defender = tile.creature;
  const def = cardsById?.[defender.instance.cardId];
  const { rulesVersion } = state;
  const terrainHealth = defenderTerrainHealth(def, tile.element, tile.level, tile.status, { rulesVersion });
  const territoryStatus = tile.status && Object.freeze({ ...tile.status });
  const territoryLevelRules = Object.freeze({ areaLocked: Boolean(state.areaStatuses?.['land-lock']),
    ownerFrozen: hasParticipantStatus(state.participants[tile.owner], 'land-freeze') });
  const statusTiming = Object.freeze({ round: state.round, phase: state.phase });
  const battle = {
    ...context, level: tile.level, terrain: tile.element, setupSnapshot: captureCombatSetup(state, cardsById), territoryLevelRules, statusTiming,
    ...(rulesVersion !== undefined && { rulesVersion }),
    ...(territoryStatus && { territoryStatus }),
    invader: describeFighter(actor, creature, definition, adjacency(state, spaceId, actor), 0),
    defender: describeFighter(tile.owner, defender, def, adjacency(state, spaceId, tile.owner), terrainHealth),
  };
  // Definitions are public card data, kept out of matchup and replay snapshots.
  Object.defineProperty(battle, 'cardDefinitions', { value: cardsById });
  return Object.freeze(battle);
}

// Pure preparation for revealed equipment or hypothetical AI outcomes.
export function prepareCombat(battle, loadout = {}, { setupRolls, beforeCombat } = {}) {
  return prepareCombatants(battle, loadout, setupRolls, beforeCombat);
}

function damageAgainst(target, amount, bypassesTerrain) {
  let remaining = Math.max(0, amount);
  const damage = { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 0 };
  for (const pool of Object.keys(damage)) {
    if (bypassesTerrain && pool === 'terrainBonusHealth') continue;
    const absorbed = Math.min(remaining, target[pool]);
    remaining -= absorbed;
    damage[pool] = absorbed;
  }
  return damage;
}

function commitDamage(target, damage, bypassesTerrain) {
  for (const pool of Object.keys(damage)) target[pool] -= damage[pool];
  target.alive = damageableHealth(target, bypassesTerrain) > 0;
}

const damageableHealth = (target, bypassesTerrain) =>
  target.exposedBaseHealth + target.temporaryBonusHealth + (bypassesTerrain ? 0 : target.terrainBonusHealth);

export function applyPhysicalDamage(target, amount) {
  const damage = damageAgainst(target, amount, false);
  commitDamage(target, damage, false);
  return damage;
}

const persistentStats = fighter => Object.freeze({ attack: fighter.permanentAttack,
  health: survivingHealth(fighter), maxHealth: fighter.permanentMaxHealth });
const healthSnapshot = fighter => Object.freeze({
  exposedBaseHealth: fighter.exposedBaseHealth,
  suppressedBaseHealth: fighter.suppressedBaseHealth ?? 0,
  temporaryBonusHealth: fighter.temporaryBonusHealth,
  terrainBonusHealth: fighter.terrainBonusHealth,
  alive: fighter.alive,
  ...(fighter.escaped && { escaped: true }),
  ...(fighter.relocatedTo !== undefined && { relocatedTo: fighter.relocatedTo }),
});
const healthFrame = fighters => Object.freeze(Object.fromEntries(roles.map(role => [role, healthSnapshot(fighters[role])])));
const combatIdentityFrame = fighters => Object.freeze(Object.fromEntries(roles.map(role => {
  const { cardId, cardName, affinities, affinity } = fighters[role];
  return [role, Object.freeze({ cardId, cardName, affinities, affinity })];
})));
const tracksStatus = status => isParalyzed(status) || hasBareKnuckles(status) || status?.id === 'confusion';
const statusFrame = fighters => Object.freeze(Object.fromEntries(roles.map(role => [role, enteringCombatStatus(fighters, role) ?? null])));
const statFields = ['combatAttack', 'permanentAttack', 'permanentMaxHealth'];
function changedStatFrame(prepared, fighters) {
  const comparisonFields = [...statFields, 'currentBaseAttack'];
  if (!roles.some(role => comparisonFields.some(field => prepared[role][field] !== fighters[role][field]))) return {};
  return { stats: Object.freeze(Object.fromEntries(roles.map(role => {
    const fighter = fighters[role];
    const stats = Object.fromEntries(statFields.map(field => [field, fighter[field]]));
    if (fighter.currentBaseAttack != null) stats.currentBaseAttack = fighter.currentBaseAttack;
    return [role, Object.freeze(stats)];
  }))) };
}

function physicalTerrainBypass(attacker, target) {
  const intrinsic = effectiveCreatureAbility(attacker, ABILITY.TERRAIN_BYPASS);
  const equipment = combatEquipmentForEffects(attacker)?.terrainBypass;
  return intrinsic === true || equipment === true || Boolean(matchingCombatPredicate([intrinsic, equipment], attacker, target));
}

function strikeDamage(target, amount, bypassesTerrain) {
  const damage = Object.freeze(damageAgainst(target, amount, bypassesTerrain));
  const dealt = Object.values(damage).reduce((sum, value) => sum + value, 0);
  const defeated = dealt > 0 && damageableHealth(target, bypassesTerrain) === dealt;
  return { damage, dealt, overkill: amount - dealt, defeated, ...(defeated && { previousStats: persistentStats(target) }) };
}

function terminalDamage(fighters, role, target, amount, source) {
  const recipient = fighters[target];
  const damage = strikeDamage(recipient, amount, true);
  if (damage.dealt > 0) commitDamage(recipient, damage.damage, true);
  return Object.freeze({ role, target, amount, ...damage, source: Object.freeze(source) });
}

function reflectionSource(fighter, { kind, instanceId, ...source }, attackType, attempt) {
  return { ...source, kind: 'combat-reflection', actor: fighter.controller, sourceKind: kind,
    instanceId: fighter.instanceId, ...(kind === 'equipment' && { equipmentInstanceId: instanceId }), attackType, attempt };
}

function confusionRecoil(fighters, role, dealt, attempt) {
  const attacker = fighters[role];
  const status = attacker.combatStatus;
  if (status?.id !== 'confusion' || dealt <= 0 || combatEffectSuppressed(attacker, 'status')) return null;
  const amount = Math.floor(dealt * 3 / 10);
  if (amount === 0) return null;
  return terminalDamage(fighters, role, role, amount, { kind: 'combat-recoil', actor: attacker.controller,
    cardId: status.sourceCardId, instanceId: attacker.instanceId, statusId: status.id, appliedBy: status.appliedBy, attempt });
}

function strikeComponent(attacker, target, type, outgoing, terrainBypass, statusOnly, context) {
  const scroll = type === 'scroll';
  const response = selectDefensiveResponse(attacker, target, { scroll, terrainBypass, outgoing });
  if (response?.source.kind === 'equipment' && (outgoing > 0 || statusOnly)) context.useEquipment(response.source.instanceId);
  const immunity = response?.kind === 'immunity';
  const immunityMatch = immunity ? response.match : null;
  const absorbed = response?.kind === 'absorption' ? outgoing : 0;
  const absorption = absorbed > 0 ? Object.freeze(healCombatHealth(target, absorbed)) : null;
  const paidImmunity = response?.kind === 'paid-immunity' ?
    Object.freeze({ amount: outgoing * response.costPerPoint, source: response.source }) : null;
  const reduction = response?.kind === 'reduction';
  const reflects = response?.kind === 'reflection' || response?.kind === 'half-reflection';
  const reflectedAmount = response?.kind === 'reflection' ? outgoing : reflects ? Math.floor(outgoing / 2) : 0;
  const receivedDamage = immunity || response?.kind === 'absorption' || paidImmunity ? 0 :
    reduction ? Math.floor(outgoing / 2) : outgoing - reflectedAmount;
  return { type, outgoing, terrainBypass, bypassesTerrain: scroll || terrainBypass, receivedDamage, immunity, immunityMatch, absorbed,
    ...(response && { response }), ...(absorption && { absorption }), ...(paidImmunity && { paidImmunity }),
    reduction, reflects, reflectedAmount };
}

function strikeDamageAcrossComponents(target, components) {
  // Physical reaches terrain first. The scroll can reach the Health behind any remaining terrain.
  const remaining = { ...target };
  const totalDamage = { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 0 };
  for (const component of components) {
    const { damage, dealt, overkill, defeated } = strikeDamage(remaining, component.receivedDamage, component.bypassesTerrain);
    Object.assign(component, { damage, dealt, overkill, defeated });
    if (dealt > 0) commitDamage(remaining, damage, component.bypassesTerrain);
    for (const pool of Object.keys(damage)) totalDamage[pool] += damage[pool];
  }
  const defeated = !remaining.alive;
  const dealt = components.reduce((total, component) => total + component.dealt, 0);
  const overkill = components.reduce((total, component) => total + component.overkill, 0);
  return { damage: Object.freeze(totalDamage), dealt, overkill, defeated, ...(defeated && { previousStats: persistentStats(target) }) };
}

function resolveStrike(fighters, role, attempt, attackCount, context) {
  const other = opposingRole(role);
  const attacker = fighters[role], target = fighters[other];
  const scroll = combatScroll(attacker);
  const physicalEquipment = combatEquipmentForEffects(attacker);
  const scrollEquipment = scroll?.equipment ?? physicalEquipment;
  const scrollAttack = scroll?.attack ?? null;
  const statusPayload = scroll?.status;
  const relocationChance = scroll?.relocation;
  const statusOnly = statusPayload || relocationChance != null;
  const hasPhysical = !scroll || addsPhysicalToScroll(context.encounter, scroll.equipment);
  const scrollAffinities = scrollEquipment?.scrollCriticalAffinities;
  const matchingScrollAffinity = scrollAttack === null ? null : scrollAffinities?.find(element => hasAffinity(target, element));
  const matchingScrollWearerAffinity = scrollAttack === null ? null : scrollEquipment?.scrollCriticalWearerAffinities?.find(element => hasAffinity(attacker, element));
  const scrollCriticalHit = scrollAttack !== null && Boolean(effectiveCreatureAbility(attacker, ABILITY.SCROLL_CRITICAL) ||
    matchingScrollAffinity || matchingScrollWearerAffinity);
  const critical = hasPhysical ? matchingCombatPredicate([
    effectiveCreatureAbility(attacker, ABILITY.CRITICAL_HIT), physicalEquipment?.physicalCritical,
  ], attacker, target) : null;
  const criticalHit = Boolean(critical);
  const attack = attacker.combatAttack;
  const terrainBypass = hasPhysical && physicalTerrainBypass(attacker, target);
  const gentleChant = attacker.playerStatuses?.some(status => status.id === 'gentle-chant') && !combatEffectSuppressed(attacker, 'player');
  const physicalHalving = hasPhysical && Boolean(matchingCombatPredicate([
    effectiveCreatureAbility(attacker, ABILITY.OUTGOING_PHYSICAL_HALVING),
  ], attacker, target));

  if (scroll?.equipment) context.useEquipment(scroll.equipment.instance.instanceId);
  if (hasPhysical && physicalEquipment &&
    ((criticalHit && matchingCombatPredicate([physicalEquipment.physicalCritical], attacker, target) === critical) ||
      (terrainBypass && (physicalEquipment.terrainBypass === true ||
        matchingCombatPredicate([physicalEquipment.terrainBypass], attacker, target))))) {
    context.useEquipment(physicalEquipment.instance?.instanceId);
  }
  const chantModifier = gentleChant ? 0.5 : 1;
  const physical = hasPhysical ? strikeComponent(attacker, target, 'physical',
    Math.floor(attack * (criticalHit ? 1.5 : 1) * chantModifier * (physicalHalving ? 0.5 : 1)),
    terrainBypass, false, context) : null;
  const magic = scroll ? strikeComponent(attacker, target, 'scroll',
    statusOnly ? 0 : Math.floor(scrollAttack * (scrollCriticalHit ? 1.5 : 1) * chantModifier),
    false, statusOnly, context) : null;
  const components = [physical, magic].filter(Boolean);
  const combined = components.length > 1;
  const primary = magic ?? physical;
  const damageType = combined ? 'mixed' : primary.type;
  const sum = field => components.reduce((total, component) => total + component[field], 0);
  const { response, immunityMatch } = primary;
  const immunity = components.some(component => component.immunity);
  const { absorption, paidImmunity } = physical ?? {};
  const packet = { role, target: other, attempt, attackCount, attack, criticalHit,
    criticalMatch: critical ? combatMatchText(critical, attacker, target) : null,
    scrollAttack, scrollCriticalHit, scrollCriticalAffinity: matchingScrollAffinity ?? null,
    ...(matchingScrollWearerAffinity && { scrollCriticalWearerAffinity: matchingScrollWearerAffinity }),
    scrollSource: scroll?.source ?? null,
    ...(scroll?.equipment && { equipmentSource: scroll.equipment.instance }),
    terrainBypass, damageType, physicalDamage: physical?.outgoing ?? null, outgoing: sum('outgoing'),
    ...(gentleChant && { gentleChant }), ...(physicalHalving && { physicalHalving }),
    immunity, immunityMatch, absorbed: physical?.absorbed ?? 0,
    ...(response && { response }), ...(absorption && { absorption }), ...(paidImmunity && { paidImmunity }),
    reduction: physical?.reduction ?? false, receivedDamage: sum('receivedDamage'),
    ...strikeDamageAcrossComponents(target, components) };
  if (combined) packet.components = components;
  const noteProvisionalDefeat = packet.defeated ? () => { packet.provisionalDefeat = true; } : undefined;
  const resolveHit = reserveSuccessfulHit(fighters, packet, context, noteProvisionalDefeat);
  if (packet.dealt > 0) {
    commitDamage(target, packet.damage, components.some(component => component.bypassesTerrain && component.dealt > 0));
  }

  for (const component of components) {
    if (!component.reflects || statusOnly) continue;
    const reflector = reflectionSource(target, component.response.source, component.type, attempt);
    component.reflected = terminalDamage(fighters, other, role, component.reflectedAmount, reflector);
    if (!packet.reflected || component.reflected.defeated) packet.reflected = component.reflected;
  }
  const recoil = confusionRecoil(fighters, role, packet.dealt, attempt);
  if (recoil) packet.recoil = recoil;
  if (statusOnly) {
    const reflects = primary.reflects;
    const recipient = reflects ? role : other;
    const sourceCardId = scrollEquipment?.instance?.cardId;
    const reflector = reflects ? reflectionSource(target, response.source, 'scroll', attempt) : null;
    const reflectedSource = reflector && { source: Object.freeze(reflector) };
    if (statusPayload) {
      const applied = !immunity && Boolean(context.applyStatus(reflects ? other : role, recipient, statusPayload, sourceCardId));
      packet.scrollPayload = Object.freeze({ status: statusPayload, target: recipient, applied, reflected: reflects,
        sourceCardId, ...reflectedSource });
    } else {
      const relocation = immunity ? { outcome: 'blocked' } : context.resolveRelocationDestination(recipient, relocationChance);
      packet.scrollPayload = Object.freeze({ type: 'relocation', target: recipient, reflected: reflects, chance: relocationChance,
        sourceCardId, applied: relocation.destinationId !== undefined, ...relocation, ...reflectedSource });
    }
  }
  if (combined) packet.components = Object.freeze(components.map(Object.freeze));
  const strike = Object.freeze({ ...packet, health: healthFrame(fighters) });
  return { strike, resolveHit };
}

function strikeSource(attacker, strike) {
  const cardId = attacker.cardId ?? attacker.instance?.cardId;
  return { kind: 'combat-strike', actor: attacker.controller, cardId,
    instanceId: attacker.instanceId, equipmentCardId: strike.equipmentSource?.cardId ?? combatEquipmentForEffects(attacker)?.instance?.cardId ?? null,
    attackType: strike.components?.find(component => component.defeated)?.type ?? strike.damageType, attempt: strike.attempt };
}

function paymentSource(fighter, source, item) {
  const instance = item?.instance ?? fighter.instance;
  const cardId = instance?.cardId ?? fighter.cardId;
  return Object.freeze({ name: (item ? null : fighter.cardName) ?? cardId, cardId,
    instanceId: instance?.instanceId ?? fighter.instanceId, controller: fighter.controller, ...source });
}

function combatObligation(encounter, { kind, debtor, creditor = null, amount, source, trigger }) {
  const { spaceId, landing, originId } = encounter;
  return Object.freeze({ kind, debtor, creditor, amount, source: Object.freeze({ ...source, spaceId }),
    trigger: Object.freeze({ spaceId, ...(landing && { landingId: landing.id }), ...(originId != null && { originId }), ...trigger }) });
}

const doomsayerAfterCombatPayment = Object.freeze([{ amount: 100, source: { name: 'Doomsayer', cardId: 'card_41' } }]);

function collectAfterCombatPayments(encounter, fighters, role, stage, obligations, context) {
  const fighter = fighters[role];
  if (!fighter.alive || context.effectSuppressed(role, 'after_combat', stage)) return;
  const item = stage === 'equipment' ? fighter.equipment : null;
  const payments = stage === 'equipment' ? item?.afterCombatPayments :
    fighter.afterCombatPayments ?? (fighter.cardId === 'card_41' ? doomsayerAfterCombatPayment : null);
  const sourceCardId = item?.instance?.cardId ?? fighter.cardId;
  if (payments?.length && context.afterCombatBlocked(role, 'after_combat', stage, sourceCardId)) return;
  for (const { amount, debtorRole = role, creditorRole, source } of payments ?? []) {
    obligations.push(combatObligation(encounter, { kind: 'post-combat', debtor: fighters[debtorRole].controller,
      creditor: fighters[creditorRole]?.controller, amount, source: paymentSource(fighter, source, item),
      trigger: { kind: 'after-combat', stage, role } }));
  }
}

/** A live battle owns one iterator. An invalid option cannot advance its event cursor. */
export function startCombatResolution(encounter, options) {
  const events = combatSteps(encounter, options);
  let pending;
  let finished = false;
  return {
    advance(optionId) {
      if (finished || (pending && !pending.isCurrentOption(optionId))) return null;
      const step = events.next(optionId);
      finished = step.done;
      pending = step.done ? undefined : step.value;
      return step.done ? { fight: step.value } : { choice: pending.choice, progress: pending.progress };
    },
  };
}

/** Resolve an isolated forecast or fixture using its caller's decision policy. */
export function resolveCombat(encounter, { shareState, chooseCombatOption = choice => choice.options[0].id, ...options } = {}) {
  const participants = shareState?.participants ?? encounter.setupSnapshot?.participants ?? {};
  const scratch = { territories: shareState?.territories ?? {}, marketAdjustments: shareState?.marketAdjustments,
    participants: Object.fromEntries(roles.map(role => {
      const id = encounter[role].controller;
      return [id, { shares: { ...participants[id]?.shares } }];
    })) };
  const resolution = startCombatResolution(encounter, { ...options, shareState: scratch, liveShareState: false });
  let step = resolution.advance();
  while (step.choice) {
    step = resolution.advance(chooseCombatOption(step.choice));
    if (!step) throw new RangeError('The combat decision policy must select a current option.');
  }
  return step.fight;
}

function* combatSteps(encounter, { shareState, getShareState = () => shareState, liveShareState = true, battleId = 'forecast', applyHandEffect, rng = Math.random,
  createReplacementCard = (cardId, defeated) => Object.freeze({ cardId, instanceId: `projected:replacement:${defeated.instanceId}` }),
  commitDeathBatch, chooseRelocationSpace = ids => ids[Math.floor(rng() * ids.length)],
  checkChance = percent => rng() * 100 < percent }) {
  if (encounter.unresolvedForms) throw new Error('Select a combat form before resolving this encounter.');
  const initialStatuses = Object.fromEntries(roles.map(role => [role, enteringCombatStatus(encounter, role)]));
  const fighters = Object.fromEntries(roles.map(role => {
    const fighter = encounter[role];
    const equipmentAtReveal = encounter.originalEquipment ? encounter.originalEquipment[role] : fighter.equipment ?? null;
    const itemsAtReveal = encounter.originalItems?.[role];
    return [role, withCreatureIdentity({ ...fighter, combatStatus: initialStatuses[role], equipmentAtReveal,
      ...(itemsAtReveal && { itemsAtReveal }) }, fighter.identity)];
  }));
  const attackOrder = Object.freeze(fighters.defender.initiative > fighters.invader.initiative ? ['defender', 'invader'] : ['invader', 'defender']);
  const strikes = [];
  const events = [];
  const cashGains = [];
  const shareGrants = [];
  const shareChanges = [];
  const obligations = [];
  const replacements = [];
  const replacementEquipment = [];
  const separateEquipment = Boolean(encounter.originalItems);
  const usedEquipment = new Set(roles.flatMap(role => encounter[role].usedEquipment ?? []));
  const equipmentDestinations = {};
  const retiredGear = [];
  const relocations = [];
  const regenerated = new Set();
  const transformed = new Set();
  const attack = createAttackAccounting();
  const participants = encounter.setupSnapshot?.participants;
  const usesReplacementRules = roles.some(role => {
    const fighter = fighters[role];
    return [fighter.cardId, fighter.instance?.cardId, ...combatEquipmentItems(fighter).map(item => item.instance?.cardId),
      fighter.equipmentAtReveal?.instance?.cardId]
      .some(combatReplacementDefinition);
  });
  const wallets = Object.fromEntries(roles.map(role => [role,
    (participants?.[fighters[role].controller]?.crystals ?? 0) - (fighters[role].equipmentAtReveal?.cost ?? 0)]));
  let level = encounter.level;
  let committedShareGrants = 0;
  let effectFree = encounter.effectFree;
  let reportStatuses = roles.some(role => tracksStatus(initialStatuses[role]));
  let reportCombatIdentities = false;
  const emit = event => {
    reportStatuses ||= event.clearedStatusId != null || Boolean(effectFree) || roles.some(role => tracksStatus(fighters[role].combatStatus));
    events.push(Object.freeze({ health: healthFrame(fighters), ...event, ...changedStatFrame(encounter, fighters),
      ...(reportStatuses && { statuses: statusFrame(fighters) }),
      ...(reportCombatIdentities && { combatIdentities: combatIdentityFrame(fighters) }) }));
  };
  function updateSuppression() {
    if (effectFree) return;
    effectFree = combatSuppressionSource(fighters);
    if (!effectFree) return;
    // A later form can close effects for the rest of combat without rebuilding preparation.
    for (const role of roles) fighters[role].combatEffectsDisabled = true;
    emit({ type: 'combat_suppression', ...effectFree });
  }
  function effectSuppressed(role, _event, source) {
    updateSuppression();
    return combatEffectSuppressed(fighters[role], source);
  }
  const checkpoints = combatDeathCheckpoints(fighters, persistentStats, {
    onDefeat: role => resolveDefeatEffects(fighters, role, context),
    describeDefeat: usesReplacementRules ? describeDefeat : undefined,
    onDeathBatch: usesReplacementRules && commitDeathBatch ? () => commitDeathBatch(progress()) : undefined,
    quoteReplacement: (role, defeated) => quoteDefeatReplacement(context, role, defeated),
    onReplacement: replaceDefeated,
    *onVictory(role, defeated) {
      resolveVictoryEffects(fighters, role, context, defeated);
      for (const stage of ['creature', 'equipment']) {
        resolveVictoryShareRewards(fighters, role, context, stage);
        yield* resolveVictoryShareChoice(role, stage, defeated);
      }
    },
    onDeath: (record, defeated) => {
      const { role, source, instance } = record;
      emit({ type: 'death_checkpoint', role, source,
        ...(record.defeated ? { defeated: record.defeated } :
          (transformed.has(role) || defeated.cardId !== defeated.permanentCardId) && { defeated }) });
      const beneficiary = opposingRole(role);
      const fighter = fighters[beneficiary];
      if (!fighter.playerStatuses?.some(status => status.id === 'bounty') || source.actor !== fighter.controller || !instance?.instanceId ||
        effectSuppressed(beneficiary, 'timed_bounty', 'player')) return;
      credit(beneficiary, 200, instance.instanceId);
      emit({ type: 'timed_bounty', role: beneficiary, target: role, amount: 200, instanceId: instance.instanceId });
    },
  });
  function deployed() {
    const sources = combatDeployedSources(encounter.setupSnapshot, fighters.defender, encounter.defender.instanceId);
    if (!relocations.length) return sources;
    return [...sources, ...relocations.map(({ destinationId, terrain, controller, creature, cardName, affinities }) => ({
      spaceId: destinationId, controller, terrain, ...creature.instance, cardName, affinities,
    }))];
  }
  function afterCombatBlocked(role, effect, kind, sourceCardId) {
    const source = activeGlobalSources({ deployed: deployed() }, 'hush')[0];
    if (!source) return false;
    emit({ type: 'global_effect_suppression', role, effect, kind, sourceCardId, source: Object.freeze(source) });
    return true;
  }
  function eligibleEquipmentReturn(role) {
    const fighter = fighters[role];
    const destination = equipmentReturnDestination(fighter);
    const kind = destination === 'hand' ? 'equipment' : 'creature';
    const sourceCardId = kind === 'equipment' ? fighter.equipment.instance.cardId : fighter.cardId;
    return destination && !afterCombatBlocked(role, 'after_combat', kind, sourceCardId) ? destination : null;
  }
  function retainReturnDestinations(role) {
    const fighter = fighters[role];
    for (const item of activeCombatEquipment(fighter)) {
      if (item.carried && !usedEquipment.has(item.instance.instanceId)) continue;
      const destination = gearReturnDestination(fighter, item);
      const kind = destination === 'hand' ? 'equipment' : 'creature';
      const sourceCardId = kind === 'equipment' ? item.instance.cardId : fighter.cardId;
      if (destination && !afterCombatBlocked(role, 'after_combat', kind, sourceCardId)) {
        equipmentDestinations[item.instance.instanceId] = destination;
      }
    }
  }
  const progress = () => ({ attackOrder, events, defeats: checkpoints.confirmed, cashGains });
  const fighterInstance = role => fighters[role].instanceId ?? role;
  function describeDefeat(role, defeated) {
    const { cardName, equipment } = fighters[role];
    return Object.freeze({ ...defeated, cardName, equipment: equipment?.instance ?? null });
  }
  function returnFreshCard(role, instance, sourceCardId) {
    const fighter = fighters[role];
    const { controller } = fighter;
    const result = applyHandEffect?.({ type: 'fresh-return', role, controller, count: 1, sourceCardId, instance });
    const handCount = (participants?.[controller]?.handCount ?? 0) - Number(Boolean(fighter.equipmentAtReveal));
    return result?.to ?? (handCount < DEFAULT_HAND_LIMIT ? 'hand' : 'spent');
  }
  function replaceDefeated(role, defeated, { kind, definition, source, equipment }) {
    const fighter = fighters[role];
    const { controller } = fighter;
    const instance = createReplacementCard(definition.id, defeated);
    const replacement = replacementSnapshot(instance, definition);
    const event = { role, controller, spaceId: encounter.spaceId, source, defeated, replacement };
    if (kind === 'hand') {
      const to = returnFreshCard(role, instance, source.cardId);
      const returned = Object.freeze({ type: 'defeat_hand_return', ...event, to });
      replacements.push(returned);
      emit(returned);
      return;
    }
    if (equipment && !separateEquipment) {
      replacementEquipment.push(Object.freeze({ role, controller, instance: equipment,
        reason: source.kind === 'equipment' ? 'revival' : 'defeat-replacement' }));
    }
    if (separateEquipment) {
      if (source.kind === 'equipment') usedEquipment.add(source.instanceId);
      retiredGear.push(...combatEquipmentItems(fighter).map(item => ({ role, item, reason: 'defeat-replacement' })));
    }
    fighters[role] = revivedFighter(fighter, instance, definition, replacement);
    reportCombatIdentities = true;
    reportStatuses = true;
    const revived = Object.freeze({ type: 'death_replacement', ...event, equipment, clearedStatusId: fighter.combatStatus?.id ?? null });
    replacements.push(revived);
    emit(revived);
  }
  function exitCombat(role, relocation) {
    const fighter = fighters[role];
    if (fighter.escaped || checkpoints.explicitlyDestroyed(role)) return null;
    const { identity, combatForm, currentBaseAttack, currentMaxHealth, ...remaining } = fighter;
    const definition = identity?.permanentDefinition ?? encounter.cardDefinitions?.[fighter.instance?.cardId];
    if (!definition) return null;
    const reversion = temporaryCombatReversion(encounter, fighter, role);
    const affinities = Object.freeze([...affinitiesOf(definition)]);
    if (separateEquipment && relocation) retainReturnDestinations(role);
    fighters[role] = withCreatureIdentity({ ...remaining, cardId: definition.id, cardName: definition.name, affinities,
      affinity: affinities.join(' + '), combatStatus: null, combatAttack: fighter.permanentAttack, attackCount: 0,
      ...(relocation && { relocatedTo: relocation.destinationId, equipmentExitReturn: !separateEquipment && eligibleEquipmentReturn(role) }),
      exposedBaseHealth: 0, suppressedBaseHealth: 0, temporaryBonusHealth: 0, terrainBonusHealth: 0, alive: false, escaped: true },
    identity && Object.freeze({ ...identity, combatDefinition: definition }));
    if (reversion) {
      reportCombatIdentities = true;
      emit({ ...reversion, escaped: true, persistentHealth: survivingHealth(fighter),
        ...(relocation && { relocatedTo: relocation.destinationId }) });
    }
    return definition;
  }
  function credit(role, amount, deathInstanceId) {
    if (amount === 0) return;
    wallets[role] += amount;
    cashGains.push({ controller: fighters[role].controller, amount, ...(deathInstanceId && { deathInstanceId }) });
  }
  const handEffect = (type, role, count, sourceCardId) =>
    applyHandEffect?.({ type, role, controller: fighters[role].controller, count, sourceCardId }) ?? { count: 0 };
  const context = {
    encounter, fighters, initialStatuses, strikes, emit, statusTiming: encounter.statusTiming,
    attackTotals: attack.totals, deployed, credit, effectSuppressed, afterCombatBlocked,
    useEquipment: instanceId => { if (separateEquipment && instanceId) usedEquipment.add(instanceId); },
    lap: role => participants?.[fighters[role].controller]?.lapsCompleted ?? 0,
    checkChance: percent => percent >= 100 || (percent > 0 && checkChance(percent)),
    explicitlyDestroyed: checkpoints.explicitlyDestroyed,
    defeat: (role, source, previousStats) => checkpoints.stage(role, source, previousStats, true),
    resolveRelocationDestination(role, chance) {
      const fighter = fighters[role];
      if (!fighter.alive || fighter.escaped || checkpoints.explicitlyDestroyed(role)) return { outcome: 'ineligible' };
      if (!context.checkChance(chance)) return { outcome: 'missed', succeeded: false };
      const definition = fighter.identity?.permanentDefinition ?? encounter.cardDefinitions?.[fighter.instance?.cardId];
      const candidates = encounter.setupSnapshot?.availableVacantTerritories ?? [];
      const eligibleDestinations = Object.freeze(candidates.filter(tile => tile.id !== encounter.spaceId &&
        isLegalVacantCreatureTerritory(tile, definition)).map(({ id }) => id));
      if (!eligibleDestinations.length) return { outcome: 'no-vacancy', succeeded: true, eligibleDestinations };
      const destinationId = chooseRelocationSpace(eligibleDestinations);
      if (!eligibleDestinations.includes(destinationId)) throw new RangeError('Choose a legal Scatter Scroll relocation space.');
      return { outcome: 'relocated', succeeded: true, eligibleDestinations, destinationId };
    },
    forceHandReturn(role, source) {
      const definition = exitCombat(role);
      if (!definition) return;
      const { instance: from, controller } = fighters[role];
      const instance = createReplacementCard(definition.id, from);
      const to = returnFreshCard(role, instance, source.sourceCardId);
      emit({ type: 'forced_hand_return', role, controller, from, returnedCard: replacementSnapshot(instance, definition), to, ...source });
    },
    transformCreature(role, cardId, sourceCardId, { phase = 'after_combat', source, attempt, allowProvisional } = {}) {
      if (fighters[role].escaped || checkpoints.explicitlyDestroyed(role)) return;
      const change = transformCombatCreature(fighters[role], encounter.cardDefinitions?.[cardId], {
        role, spaceId: encounter.spaceId, phase, sourceCardId, source, attempt, allowProvisional,
      });
      if (!change) return;
      if (source?.kind === 'equipment') context.useEquipment(source.instanceId);
      fighters[role] = change.fighter;
      if (separateEquipment) {
        const equipped = combatEquipmentItems(change.fighter);
        const incompatible = equipped.find(item => item.carried && !usedEquipment.has(item.instance.instanceId) &&
          !compatibleAttachment(item, change.fighter.identity.permanentDefinition));
        if (incompatible) {
          const remaining = equipped.filter(item => item !== incompatible);
          change.fighter.combatItems = remaining;
          if (change.fighter.equipment === incompatible) change.fighter.equipment = remaining[0] ?? null;
          retiredGear.push({ role, item: incompatible, reason: 'incompatible-form' });
        }
      }
      if (source) {
        transformed.add(role);
        reportCombatIdentities ||= change.event.combatDefinitionChanged;
        if (phase === 'hit' && change.event.combatDefinitionChanged) {
          const fighter = change.fighter;
          fighter.attackCount = combatAttackCount(fighter.cardId, activeCombatEquipment(fighter).find(item => item.attacksTwice));
        }
      }
      emit(change.event);
    },
    damageBase(role, amount, source) {
      const target = fighters[role];
      if (!target.alive || amount <= 0) return;
      const before = persistentStats(target);
      target.exposedBaseHealth = Math.max(0, target.exposedBaseHealth - amount);
      if (!target.exposedBaseHealth) checkpoints.stage(role, source, before);
    },
    regenerated: role => regenerated.has(fighterInstance(role)),
    grantShares: (role, element, amount) => shareGrants.push({ controller: fighters[role].controller, element, amount }),
    steal(role, target, amount) {
      const taken = Math.min(amount, Math.max(0, wallets[target]));
      credit(target, -taken);
      credit(role, taken);
      return taken;
    },
    draw: (role, count, sourceCardId) => handEffect('draw', role, count, sourceCardId),
    drawToLimit: (role, sourceCardId) => handEffect('draw-to-limit', role, 0, sourceCardId),
    destroyHandCard: (role, sourceCardId) => handEffect('destroy-hand-card', role, 1, sourceCardId),
    redrawHand: (role, count, sourceCardId) =>
      applyHandEffect?.({ type: 'redraw-hand', role, controller: fighters[role].controller, count, sourceCardId }),
    removeMatchingCopies: (role, cardId, sourceCardId) =>
      applyHandEffect?.({ type: 'remove-matching-copies', role, controller: fighters[role].controller, cardId, sourceCardId }),
    applyStatus: (role, target, id, sourceCardId, allowProvisional) => applyCombatStatus(context, { role, target, id, sourceCardId, allowProvisional }),
    changeLevel: (_role, delta) => {
      const from = level;
      const defender = fighters.defender;
      const reason = territoryLevelRestriction({ ...encounter.territoryLevelRules, bedrock: hasGlobalEffect({ deployed: deployed() }, 'bedrock'),
        occupantCardId: defender.alive ? defender.instance?.cardId ?? defender.cardId : undefined,
        statusId: defender.alive ? defender.combatStatus?.id : undefined }, delta);
      if (!reason) level = Math.max(1, Math.min(5, level + delta));
      return { from, to: level, reason };
    },
  };
  function relocateCombatant(strike) {
    const { target: role, destinationId, reflected, sourceCardId } = strike.scrollPayload;
    const fighter = fighters[role];
    const stats = persistentStats(fighter);
    const definition = exitCombat(role, { destinationId });
    if (!definition) return;
    const { element: terrain } = encounter.setupSnapshot.availableVacantTerritories.find(tile => tile.id === destinationId);
    const sourceRole = reflected ? strike.target : strike.role;
    const event = Object.freeze({ type: 'combat_relocation', role, controller: fighter.controller, sourceRole,
      attackerRole: strike.role, fromSpaceId: encounter.spaceId, destinationId, terrain, reflected, sourceCardId,
      sourceInstanceId: strike.equipmentSource?.instanceId ?? fighters[strike.role].equipment?.instance?.instanceId, attempt: strike.attempt,
      cardName: definition.name, affinities: Object.freeze([...affinitiesOf(definition)]),
      creature: Object.freeze({ instance: fighter.instance, ...stats, ...(fighter.readiness && { readiness: fighter.readiness }) }),
      clearedStatusId: fighter.combatStatus?.id ?? null });
    relocations.push(event);
    emit(event);
  }
  function* resolveVictoryShareChoice(role, stage, defeated) {
    const fighter = fighters[role];
    const source = victoryShareChoiceSource(fighter, role, context, stage);
    if (!source) return;
    const { spaceId } = encounter;
    const targetController = fighters[opposingRole(role)].controller;
    const quote = () => {
      const shareState = getShareState();
      const tile = shareState.territories[spaceId];
      const marketState = tile && tile.level !== level ? { ...shareState,
        territories: { ...shareState.territories, [spaceId]: { ...tile, level } } } : shareState;
      return quoteVictoryShareOptions(marketState, source.kind, targetController, defeated);
    };
    // Earlier grants belong to the economy observed by a subsequent decision.
    const uncommitted = shareGrants.slice(committedShareGrants);
    const { participants } = getShareState();
    const rewarded = applyCombatShareGrants(participants, uncommitted);
    for (const { controller } of uncommitted) participants[controller].shares = rewarded[controller].shares;
    committedShareGrants = shareGrants.length;
    const options = Object.freeze(quote().map(Object.freeze));
    if (!options.length) return;
    const eventIndex = events.length;
    const choice = Object.freeze({ id: `${battleId}:${eventIndex}`, battleId, eventIndex, spaceId, level, role,
      controller: fighter.controller, targetController, ...source, defeated, options, obligations: Object.freeze(obligations.slice()) });
    let option = options[0];
    if (options.length > 1) {
      const isCurrentOption = id => {
        const requested = options.find(candidate => candidate.id === id);
        const currentSource = victoryShareChoiceSource(fighter, role, context, stage);
        if (!requested || !currentSource || currentSource.sourceInstanceId !== source.sourceInstanceId) return false;
        const current = quote().find(candidate => candidate.id === id);
        return current && Object.keys(requested).every(key => requested[key] === current[key]);
      };
      const id = yield { choice, isCurrentOption, progress: progress() };
      option = options.find(candidate => candidate.id === id);
    }
    const change = combatShareChangeForOption(choice, option);
    if (stage === 'equipment') context.useEquipment(source.sourceInstanceId);
    applyCombatShareChange(getShareState(), change);
    shareChanges.push(change);
    emit(change);
  }
  if (effectFree) emit({ type: 'combat_suppression', ...effectFree });
  else updateSuppression();
  for (const role of roles) {
    if (!fighters[role].alive) checkpoints.stage(role, fighters[role].preparationDeathSource ?? { kind: 'combat-preparation' });
  }
  yield* checkpoints.confirm();
  for (const role of attackOrder) {
    const current = fighters[role];
    const other = opposingRole(role);
    const attackCount = effectFree ? 1 : current.attackCount ?? combatAttackCount(current.cardId, combatEquipmentForEffects(current));
    for (let attempt = 1; attempt <= attackCount; attempt++) {
      const attacker = fighters[role], target = fighters[other];
      // A fresh occupant has no attack opportunity. An outstanding original strike remains eligible.
      if (!attacker.alive || !target.alive || attacker.revived) break;
      updateSuppression();
      const reason = effectFree && attempt > 1 ? 'effect-free' : combatAttackBlockReason(attacker);
      if (reason) {
        emit({ type: 'attack_suppressed', role, target: opposingRole(role), attempt, attackCount, reason });
        break;
      }
      const { strike, resolveHit } = resolveStrike(fighters, role, attempt, attackCount, context);
      if (attempt > 1 && !effectiveCreatureAbility(attacker, ABILITY.ATTACKS_TWICE)) {
        const doubleStrike = activeCombatEquipment(attacker).find(item => item.attacksTwice);
        if (doubleStrike) context.useEquipment(doubleStrike.instance?.instanceId);
      }
      const lethalStrikeSource = strike.defeated ? strikeSource(attacker, strike) : null;
      strikes.push(strike);
      attack.strike(strike);
      const reflections = strike.components?.flatMap(component => component.reflected ? [component.reflected] : []) ??
        (strike.reflected ? [strike.reflected] : []);
      for (const reflected of reflections) attack.damage({ source: reflected.role, target: role, type: 'reflection',
        attackType: reflected.source.attackType, actual: reflected.dealt });
      if (strike.recoil) attack.damage({ source: role, target: role, type: 'recoil', actual: strike.recoil.dealt });
      emit({ type: 'strike', ...strike });
      if (strike.scrollPayload?.type === 'relocation' && strike.scrollPayload.applied) relocateCombatant(strike);
      if (strike.paidImmunity) obligations.push(combatObligation(encounter, { kind: 'combat-immunity', debtor: target.controller,
        ...strike.paidImmunity, trigger: { kind: 'combat-strike', role, target: strike.target, attempt } }));
      resolveHit?.();
      updateSuppression();
      if (!fighters[other].alive && lethalStrikeSource) checkpoints.stage(other, lethalStrikeSource, strike.previousStats);
      const lethalTerminal = strike.reflected?.defeated ? strike.reflected : strike.recoil;
      if (!attacker.alive && lethalTerminal?.defeated) checkpoints.stage(role, lethalTerminal.source, lethalTerminal.previousStats);
      yield* checkpoints.confirm();
    }
  }
  attack.lock();
  resolveHostileCombatStatuses(context);
  yield* checkpoints.confirm();
  const regeneration = [];
  const renewal = activeGlobalSources({ deployed: deployed() }, 'renewal')[0];
  for (const role of roles) {
    const fighter = fighters[role];
    if (!fighter.alive || effectSuppressed(role, 'regeneration', 'global')) continue;
    const intrinsic = effectiveCreatureAbility(fighter, ABILITY.REGENERATES);
    if (!renewal && (!intrinsic || (intrinsic.exceptTerrain && intrinsic.exceptTerrain === encounter.terrain))) continue;
    const { from, to } = restoreCombatHealth(fighter);
    regenerated.add(fighterInstance(role));
    if (from >= to && !renewal) continue;
    const healing = Object.freeze({ role, from, to, health: healthFrame(fighters),
      ...(renewal && { source: Object.freeze(renewal) }) });
    regeneration.push(healing);
    emit({ type: 'regeneration', ...healing });
  }
  for (const role of roles) {
    resolveAntiRegeneration(fighters, role, context);
    yield* checkpoints.confirm();
  }
  for (const role of roles) {
    resolveCreatureAfterCombat(fighters, role, context);
    yield* checkpoints.confirm();
    collectAfterCombatPayments(encounter, fighters, role, 'creature', obligations, context);
  }
  for (const role of roles) {
    resolveEquipmentAfterCombat(fighters, role, context);
    yield* checkpoints.confirm();
    collectAfterCombatPayments(encounter, fighters, role, 'equipment', obligations, context);
  }
  resolveArmedDeathSentences(context);
  yield* checkpoints.confirm();
  for (const role of roles) {
    resolveArmedCreatureDestruction(fighters, role, context);
    yield* checkpoints.confirm();
    const { alive, controller, instanceId, equipment } = fighters[role];
    if (!alive || !equipment?.selfDestructAfterCombat || effectSuppressed(role, 'equipment_self_destruction', 'equipment')) continue;
    const { cardId, instanceId: equipmentInstanceId } = equipment.instance;
    if (afterCombatBlocked(role, 'after_combat', 'equipment', cardId)) continue;
    context.useEquipment(equipmentInstanceId);
    context.defeat(role, { kind: 'combat-equipment', actor: controller, cardId, instanceId, equipmentInstanceId });
    emit({ type: 'equipment_self_destruction', role, sourceCardId: cardId });
    yield* checkpoints.confirm();
  }
  for (const role of roles) {
    const fighter = fighters[role];
    if (separateEquipment && fighter.alive) retainReturnDestinations(role);
    else if (!separateEquipment && fighter.alive && equipmentReturnDestination(fighter) && !eligibleEquipmentReturn(role)) {
      fighter.equipmentReturnSuppressed = true;
    }
  }
  const gear = separateEquipment && finishCombatGear(encounter, fighters, equipmentDestinations, retiredGear, usedEquipment);
  return { ...fighters, attackOrder, strikes, regeneration, events, defeats: checkpoints.confirmed, cashGains, level,
    ...(gear && { gear, usedEquipment: Object.freeze([...usedEquipment]) }),
    ...(relocations.length && { relocations: Object.freeze(relocations) }),
    ...(replacements.length && { replacements: Object.freeze(replacements), replacementEquipment: Object.freeze(replacementEquipment) }),
    attackTotals: attack.totals, ...(shareGrants.length && { shareGrants }),
    ...(liveShareState && committedShareGrants > 0 && { committedShareGrants }),
    ...(shareChanges.length && { shareChanges, shareChangesCommitted: liveShareState }),
    ...(obligations.length && { obligations: Object.freeze(obligations) }), ...(effectFree && { effectFree }) };
}

function equipmentConflictText(event, fighters, cardNameById) {
  const { operation, outcome, reason, equipment, displaced, displacedItems, protection, sourceCardId, role, target } = event;
  const actor = fighters[role].cardName, recipient = fighters[target].cardName;
  const name = id => cardNameById?.(id) ?? id;
  const source = event.sourceKind === 'creature' ? actor : name(sourceCardId);
  const card = equipment && name(equipment.cardId);
  const replacement = displacedItems ? ` ${displacedItems.map(item => name(item.cardId)).join(' and ')} were displaced and spent.` :
    displaced ? ` ${name(displaced.cardId)} was displaced and spent.` : '';
  if (outcome === 'destroyed') return `${source} destroyed ${recipient}'s ${card}.`;
  if (outcome === 'transferred') {
    return (operation === 'gift' ? `${source} forced ${recipient} to equip ${card}.` : `${source} stole ${card} from ${recipient}.`) + replacement;
  }
  if (outcome === 'blocked') {
    const barrier = protection.kind === 'creature' ? recipient : name(protection.cardId);
    return `${barrier} protected ${recipient}'s equipment from ${source}.`;
  }
  if (reason === 'occupied') return `${source} could not steal while its equipment slot was occupied.`;
  if (reason === 'source-empty') return `${source} had no equipment to give.`;
  if (reason === 'target-empty') return `${source} found no equipment to ${operation} on ${recipient}.`;
  return `${source} could not ${operation} ${card} because it is ineligible equipment.`;
}

// The live log and replay describe resolved values, never recalculate outcomes.
export function combatEffectText(event, fighters, includePools = false, cardNameById, actorName = id => id === 'player' ? 'Player' : 'Rival') {
  if (event.combatIdentities) {
    fighters = Object.fromEntries(roles.map(role => [role, { ...fighters[role], ...event.combatIdentities[role] }]));
  }
  const actor = fighters[event.role];
  const sourceName = source => source?.name && source.name !== source.cardId ? source.name : cardNameById?.(source?.cardId) ?? source?.name;
  if (event.type === 'equipment_conflict') return equipmentConflictText(event, fighters, cardNameById);
  if (event.type === 'temporary_transformation') {
    const source = cardNameById?.(event.sourceCardId) ?? event.sourceCardId;
    return `${source} transformed ${event.from.cardName} into ${event.to.cardName} for combat (${event.to.attack} ATK, ${event.to.health} HP, ${event.to.affinities.join(' + ')}).`;
  }
  if (event.type === 'permanent_transformation') {
    const from = event.from.cardName;
    const { cardName, attack, health, maxHealth } = event.to;
    const action = event.equipment ?
      `${from} fused with ${cardNameById?.(event.equipment.cardId) ?? event.equipment.cardId} to become` :
      `${cardNameById?.(event.sourceCardId) ?? from} permanently changed ${from} into`;
    const consumed = event.equipment ? ' The supporting creature was consumed.' : '';
    const cleared = event.clearedStatusId ? ` ${statusDefinition(event.clearedStatusId)?.name ?? event.clearedStatusId} was cleared.` : '';
    return `${action} ${cardName} (${attack} ATK, ${health}/${maxHealth} HP).${consumed}${cleared}`;
  }
  if (event.type === 'temporary_reversion') {
    if (event.relocatedTo !== undefined) {
      return `${event.from.cardName} reverted to ${event.to.cardName} before relocating, with ${event.persistentHealth}/${event.to.maxHealth} persistent Health.`;
    }
    if (event.escaped) return `${event.from.cardName} reverted to ${event.to.cardName} before its forced return.`;
    return event.alive ? `${event.from.cardName} reverted to ${event.to.cardName} with ${event.persistentHealth}/${event.to.maxHealth} persistent Health.` :
      `${event.to.cardName} was destroyed while fighting as ${event.from.cardName}.`;
  }
  if (event.type === 'before_combat_growth') {
    return `${cardNameById?.(event.sourceCardId) ?? actor.cardName} increased its permanent Max Health by ${event.amount} before combat.`;
  }
  if (event.type === 'combat_suppression') {
    const source = event.kind === 'status' ? statusDefinition(event.statusId)?.name : actor.cardName;
    return `${source} suppressed combat effects for both creatures.`;
  }
  if (event.type === 'attack_suppressed') {
    const remaining = event.attackCount - event.attempt + 1;
    const source = event.reason === 'paralysis' ? 'Paralysis' : 'Combat suppression';
    return `${source} prevented ${actor.cardName} from making ${remaining > 1 ? `its ${remaining} remaining attacks` : 'its attack'}.`;
  }
  if (event.type === 'global_effect_suppression') {
    const source = cardNameById?.(event.sourceCardId) ?? actor.cardName;
    const effect = event.effect === 'defeat_effect' ? 'On defeat' : 'After combat';
    return `${event.source.cardName} blocked ${source}’s ${effect} ability at its eligibility check.`;
  }
  if (event.type === 'regeneration') {
    if (event.source) {
      return event.from === event.to ? `${event.source.cardName} granted regeneration to ${actor.cardName}, which was already at full persistent Health.` :
        `${event.source.cardName} restored ${actor.cardName}’s persistent Health from ${event.from} to ${event.to}.`;
    }
    return `${actor.cardName} regenerated after the strikes: ${event.from} → ${event.to} persistent Health.`;
  }
  if (event.type === 'poison') {
    return `Poison removed ${event.dealt} exposed base Health from ${actor.cardName}${event.lethal ? ', destroying it' : ''}.`;
  }
  if (event.type === 'hunger_curse') {
    const cardId = event.destroyed?.[0]?.cardId;
    const destroyed = (cardId && cardNameById?.(cardId)) || 'a card';
    return event.count ? `Hunger Curse destroyed ${destroyed} in ${actor.cardName}’s controller’s hand.` :
      `Hunger Curse found no cards in ${actor.cardName}’s controller’s hand.`;
  }
  if (event.type === 'death_sentence') return `Death Sentence destroyed ${actor.cardName} after combat.`;
  if (event.type === 'equipment_self_destruction') return `${actor.cardName} was destroyed by Doom Necklace after combat.`;
  if (event.type === 'combat_relocation') return `${event.cardName} left combat and moved to Space ${event.destinationId}.`;
  if (event.type === 'forced_hand_return') {
    const card = event.returnedCard.cardName;
    const source = cardNameById?.(event.sourceCardId) ?? 'Seraph';
    return `${source} forced ${card} to leave combat. A fresh ${card} ${event.to === 'hand' ? 'returned to its owner’s hand.' :
      'went to spent because its owner’s hand was full.'}`;
  }
  if (event.type === 'death_replacement' || event.type === 'defeat_hand_return') {
    const { defeated, replacement, source } = event;
    const { cardName, attack, health, maxHealth } = replacement;
    const name = source.kind === 'creature' ? defeated.cardName : cardNameById?.(source.cardId) ?? 'Bone Brooch';
    if (event.type === 'death_replacement') return `${name} revived ${defeated.cardName} as a fresh ${cardName} (${attack} ATK, ${health}/${maxHealth} HP).`;
    return `${name} returned a fresh ${cardName} ${event.to === 'hand' ? 'to its owner’s hand.' : 'to spent because its owner’s hand was full.'}`;
  }
  if (event.type === 'death_checkpoint') {
    const source = event.source;
    const name = event.defeated?.cardName ?? actor.cardName;
    if (source?.kind === 'combat-reflection') return `${name}'s destruction from ${sourceName(source)}'s reflection was confirmed.`;
    if (source?.kind === 'combat-recoil') return `${name}'s destruction from Confusion recoil was confirmed.`;
    return `${name}'s destruction was confirmed.`;
  }
  if (event.type === 'timed_bounty') {
    const label = actorName(actor.controller);
    const beneficiary = label === 'You' ? 'you' : label === 'Opponent' ? 'the opponent' : label;
    return `Bounty awarded ${event.amount} C to ${beneficiary} for ${fighters[event.target].cardName}'s confirmed destruction.`;
  }
  if (event.type !== 'strike') return combatShareRewardText(event, fighters, cardNameById, actorName) || combatFollowupText(event, fighters, cardNameById);
  const target = fighters[event.target];
  const { damageType, attack, criticalHit, criticalMatch, scrollCriticalHit, scrollCriticalAffinity, scrollCriticalWearerAffinity, scrollAttack, outgoing,
    gentleChant, physicalHalving, immunity, immunityMatch, paidImmunity, terrainBypass, absorbed, reduction, receivedDamage, dealt, overkill, damage, defeated,
    attempt, attackCount, response, reflected, recoil, absorption, scrollPayload } = event;
  const scroll = damageType === 'scroll';
  const strike = !includePools && attackCount > 1 ? ` (strike ${attempt} of ${attackCount})` : '';
  const defenderSource = sourceName(response?.source) ?? target.cardName;
  if (scrollPayload) {
    if (scrollPayload.type === 'relocation') {
      const heading = `${actor.cardName}${strike} used Scatter Scroll against ${target.cardName}.`;
      const recipient = fighters[scrollPayload.target];
      const reflection = scrollPayload.reflected ? ` ${defenderSource} reflected it back to ${recipient.cardName}.` : '';
      const outcome = {
        blocked: ` ${defenderSource} blocked it with scroll immunity.`,
        missed: ' The 50% relocation check failed.',
        'no-vacancy': ' The check passed. There was no legal vacant territory.',
        ineligible: ` ${recipient.cardName} could no longer be moved.`,
        relocated: ' The 50% relocation check passed.',
      }[scrollPayload.outcome];
      return heading + reflection + outcome;
    }
    const status = statusDefinition(scrollPayload.status)?.name ?? scrollPayload.status;
    const recipient = fighters[scrollPayload.target];
    const heading = `${actor.cardName}${strike} used a status-only scroll against ${target.cardName}.`;
    if (immunity) return `${heading} ${defenderSource} blocked ${status} with scroll immunity.`;
    const reflection = scrollPayload.reflected ? ` ${defenderSource} reflected ${status} back to ${recipient.cardName}.` : '';
    const result = scrollPayload.applied ? `${recipient.cardName} received ${status}.` : `${recipient.cardName} resisted ${status}.`;
    return `${heading}${reflection} ${result}`;
  }
  const terminal = (packet, description) => {
    if (!packet?.amount) return '';
    const recipient = fighters[packet.target].cardName;
    const explanation = includePools ? ` Terrain bypassed, ${packet.damage.temporaryBonusHealth} absorbed by temporary Health, ` +
      `${packet.damage.exposedBaseHealth} lost from persistent Health.` : '';
    return ` ${description} removed ${packet.dealt} Health from ${recipient}.` +
      (packet.overkill ? ` ${packet.overkill} overkill.` : '') + explanation + (packet.defeated ? ` ${recipient} reached zero Health.` : '');
  };
  if (event.components) {
    const [physical, scroll] = event.components;
    const typedDamage = component => `${component.outgoing} ${component.type} damage`;
    const defense = component => {
      const { response, type, outgoing, receivedDamage, absorbed, absorption, paidImmunity, reflected } = component;
      const source = sourceName(response?.source) ?? target.cardName;
      if (component.immunity) return ` ${source} blocked ${outgoing} ${type} damage with immunity.`;
      if (reflected) return ` ${source} reflected ${reflected.amount} ${type} damage.` + terminal(reflected, 'Reflection');
      if (absorbed) {
        const healing = includePools ? ` Restored ${absorption.base} persistent Health and gained ${absorption.temporary} temporary Health.` : '';
        return ` ${source} converted ${absorbed} physical damage into Health.${healing}`;
      }
      if (paidImmunity) return ` ${source} prevented ${outgoing} physical damage and incurred a ${paidImmunity.amount} C obligation.`;
      if (component.reduction) return ` ${source} reduced physical damage from ${outgoing} to ${receivedDamage}.`;
      return '';
    };
    const physicalBase = criticalHit ? `ATK ${attack} × 1.5 Critical Hit` : `ATK ${attack}`;
    const scrollBase = scrollCriticalHit ? `base ${scrollAttack} × 1.5 Scroll Critical Hit` : `base ${scrollAttack}`;
    const chant = gentleChant ? ' × 0.5 Gentle Chant' : '';
    const halving = physicalHalving ? ` × 0.5 ${actor.cardName}` : '';
    const pools = includePools ? ` ${damage.terrainBonusHealth} absorbed by terrain, ` +
      `${damage.temporaryBonusHealth} absorbed by temporary Health, ${damage.exposedBaseHealth} lost from persistent Health.` : '';
    return `${actor.cardName}${strike} → ${target.cardName}: ${typedDamage(physical)} (${physicalBase}${chant}${halving}) + ` +
      `${typedDamage(scroll)} (${scrollBase}${chant}).${defense(physical)}${defense(scroll)} ` +
      `${dealt} Health removed.${overkill ? ` ${overkill} overkill.` : ''}${pools}` +
      terminal(recoil, 'Confusion recoil') + (defeated ? ` ${target.cardName} reached zero Health.` : '');
  }
  const scrollCriticalMatch = scrollCriticalWearerAffinity ? ` with ${scrollCriticalWearerAffinity} wearer` :
    scrollCriticalAffinity ? ` vs ${scrollCriticalAffinity}` : '';
  const formula = gentleChant || physicalHalving ? (scroll ? `base ${scrollAttack}` : `ATK ${attack}`) +
    `${criticalHit || scrollCriticalHit ? ' × 1.5 Critical Hit' : ''}${gentleChant ? ' × 0.5 Gentle Chant' : ''}` +
    `${physicalHalving ? ` × 0.5 ${actor.cardName}` : ''}, rounded down to ${outgoing}` :
    scroll ? (scrollCriticalHit ? `Scroll Critical Hit${scrollCriticalMatch}: ${scrollAttack} × 1.5 = ${outgoing}` : `base ${scrollAttack}`) :
      (criticalHit ? `Critical Hit ${criticalMatch}: ATK ${attack} × 1.5, rounded down to ${outgoing}` : `ATK ${attack}`);
  const reflection = reflected ? ` ${defenderSource} reflected ${reflected.amount} ${damageType} damage to ${actor.cardName}` +
    (response?.kind === 'half-reflection' ? `, leaving ${receivedDamage} for ${target.cardName}.` : '.') : '';
  const healing = includePools && absorption ? ` Restored ${absorption.base} persistent Health and gained ${absorption.temporary} temporary Health.` : '';
  const protection = immunity ? ` ${scroll ? 'Scroll' : 'Physical'} immunity ${immunityMatch}: ${outgoing} → 0.` :
    reflection || (absorbed > 0 ? ` ${target.cardName} converted ${absorbed} damage into Health.${healing}` :
      paidImmunity ? ` ${sourceName(paidImmunity.source) ?? paidImmunity.source.name} prevented all ${outgoing} damage and incurred a ${paidImmunity.amount} C obligation.` :
      reduction ? ` Physical damage reduction: floor(${outgoing} ÷ 2) = ${receivedDamage}.` : '');
  const pools = includePools ? ` ${scroll || terrainBypass ? 'Terrain bypassed' : `${damage.terrainBonusHealth} absorbed by terrain`}, ` +
    `${damage.temporaryBonusHealth} absorbed by temporary Health, ${damage.exposedBaseHealth} lost from persistent Health.` : '';
  const bypass = !includePools && terrainBypass ? ' Terrain bypass.' : '';
  return `${actor.cardName}${strike} → ${target.cardName}: ${outgoing} ${damageType} damage (${formula}).${protection}${bypass} ` +
    `${dealt} Health removed.${overkill ? ` ${overkill} overkill.` : ''}${pools}` +
    terminal(reflected, 'Reflection') + terminal(recoil, 'Confusion recoil') +
    (defeated ? (reflected || recoil || event.provisionalDefeat ? ` ${target.cardName} reached zero Health.` : ' Target defeated.') : '');
}

function battleFighterSnapshots(encounter, loadout, entering = false) {
  return Object.freeze(Object.fromEntries(roles.map(role => {
    const { instance, equipment, identity, combatItems, usedEquipment, ...fighter } =
      (entering && encounter.enteringFighters?.[role]) || encounter[role];
    const equippedItem = loadout ? loadout[role] : equipment;
    function snapshotItem(item) {
      if (!item) return null;
      const { instance: equipped, category, ...effects } = item;
      return Object.freeze({ ...effects, cardId: equipped.cardId, instanceId: equipped.instanceId,
        assist: Boolean(effects.assist), firstStrike: Boolean(effects.firstStrike) });
    }
    const items = entering ? encounter.originalItems?.[role] : combatItems;
    return [role, Object.freeze({ ...fighter, equipment: snapshotItem(equippedItem),
      ...(items && { combatItems: Object.freeze(items.map(snapshotItem)) }) })];
  })));
}

function beforeCombatFrames(encounter, health, initial) {
  const events = encounter.equipmentEvents ?? [];
  const forms = encounter.formEvents ?? [];
  if (!events.length && !forms.length) return { revealHealth: health, revealStatus: initial, frames: [] };
  let frame = Object.freeze(Object.fromEntries(roles.map(role => {
    const fighter = encounter.enteringFighters[role];
    const exposedBaseHealth = fighter.permanentCurrentHealth;
    return [role, Object.freeze({ exposedBaseHealth, suppressedBaseHealth: 0, temporaryBonusHealth: 0,
      terrainBonusHealth: fighter.terrainBonusHealth, alive: exposedBaseHealth > 0 })];
  })));
  const revealHealth = frame;
  const revealStatus = initial.statuses && events.some(event => event.clearedStatusId) ?
    { statuses: statusFrame({ ...encounter, ...encounter.enteringFighters }) } : initial;
  let currentStatus = revealStatus;
  const frames = events.map(event => {
    if (event.type === 'before_combat_growth') {
      const { role, amount } = event;
      frame = Object.freeze({ ...frame, [role]: Object.freeze({ ...frame[role], exposedBaseHealth: frame[role].exposedBaseHealth + amount }) });
    } else if (event.type === 'permanent_transformation') {
      const { role, permanentStats } = event;
      frame = Object.freeze({ ...frame, [role]: Object.freeze({ ...frame[role], exposedBaseHealth: permanentStats.health }) });
      if (currentStatus.statuses) currentStatus = { statuses: Object.freeze({ ...currentStatus.statuses, [role]: null }) };
    }
    return Object.freeze({ ...event, health: frame, ...currentStatus });
  });
  for (const event of forms) {
    const { role, to } = event;
    const permanent = encounter[role].permanentCurrentHealth;
    const exposed = Math.min(permanent, to.health);
    frame = Object.freeze({ ...frame, [role]: Object.freeze({ ...frame[role], exposedBaseHealth: exposed,
      suppressedBaseHealth: permanent - exposed, temporaryBonusHealth: to.health - exposed, alive: to.health > 0 }) });
    frames.push(Object.freeze({ ...event, health: frame, ...initial }));
  }
  return { revealHealth, revealStatus, frames };
}

const combatTracksTransformStatus = encounter => encounter.equipmentEvents?.some(event => event.clearedStatusId);

function combatOpeningRecord(encounter, fight, tracked) {
  const fighters = battleFighterSnapshots(encounter);
  const choices = encounter.originalEquipment;
  const changed = encounter.equipmentEvents?.length || encounter.formEvents?.length;
  const revealedFighters = changed ? battleFighterSnapshots(encounter, choices, true) : fighters;
  const equipmentCommitments = roles.flatMap(role => {
    const choice = choices ? choices[role] : encounter[role].equipment;
    return choice ? [Object.freeze({ role, controller: encounter[role].controller, ...choice.instance, cost: choice.cost })] : [];
  });
  const health = healthFrame(encounter);
  const initial = tracked ? { statuses: statusFrame(encounter) } : {};
  const { revealHealth, revealStatus, frames } = beforeCombatFrames(encounter, health, initial);
  const event = (type, data) => Object.freeze({ type, ...data });
  const lateSuppression = encounter.lateFormSuppression && fight.events[0]?.type === 'combat_suppression';
  const events = [event('equipment_reveal', { health: revealHealth, fighters: revealedFighters, ...revealStatus,
    ...(equipmentCommitments.length && { equipmentCommitments: Object.freeze(equipmentCommitments) }) }),
    ...frames,
    ...(lateSuppression ? [fight.events[0]] : []),
    event('prepare', { health, fighters, attackOrder: fight.attackOrder, ...initial }),
    ...(lateSuppression ? fight.events.slice(1) : fight.events)];
  return { kind: encounter.kind, landingId: encounter.landing?.id ?? null, originId: encounter.originId ?? null,
    spaceId: encounter.spaceId, deploymentCost: encounter.cost, activationCost: encounter.activationCost ?? 0,
    ...(encounter.spellCombat && { spellCombat: encounter.spellCombat }), ...(encounter.movement && { movement: encounter.movement }),
    setupRandomness: encounter.setupRandomness, setupRolls: encounter.setupRolls, setupResolved: encounter.setupResolved,
    fighters, events };
}

export function recordCombatProgress(encounter, progress) {
  const record = combatOpeningRecord(encounter, progress, combatTracksTransformStatus(encounter) || progress.events.some(frame => frame.statuses));
  return Object.freeze({ ...record, events: Object.freeze(record.events) });
}

function temporaryCombatReversion(encounter, fighter, role) {
  const transformed = encounter.formEvents?.findLast(entry => entry.role === role);
  if (!transformed || fighter.revived) return null;
  const definition = fighter.identity?.permanentDefinition ?? encounter.enteringFighters[role];
  const { alive, permanentMaxHealth, instance } = fighter;
  const to = Object.freeze({ cardId: instance.cardId, cardName: definition.name ?? definition.cardName,
    affinities: Object.freeze([...affinitiesOf(definition)]), maxHealth: permanentMaxHealth });
  return { type: 'temporary_reversion', role, from: transformed.to, to, alive };
}

// Each committed frame is an immutable snapshot of the resolved equipment and combat events.
export function recordBattle(encounter, fight, settlement, tile, payment) {
  const cleanup = Object.freeze(Object.fromEntries(roles.map(role => [role, Object.freeze({ alive: fight[role].alive,
    exposedBaseHealth: fight[role].alive ? survivingHealth(fight[role]) : 0, suppressedBaseHealth: 0, temporaryBonusHealth: 0,
    terrainBonusHealth: 0, ...(fight[role].escaped && { escaped: true }),
    ...(fight[role].relocatedTo !== undefined && { relocatedTo: fight[role].relocatedTo }) })])));
  const occupant = tile.creature && Object.freeze({ cardId: tile.creature.instance.cardId, instanceId: tile.creature.instance.instanceId,
    health: tile.creature.health, maxHealth: tile.creature.maxHealth });
  const event = (type, data) => Object.freeze({ type, ...data });
  const tracked = tracksStatus(tile.status) || tile.status?.sourceCardId === 'card_54' ||
    combatTracksTransformStatus(encounter) || fight.events.some(frame => frame.statuses);
  const { events, ...record } = combatOpeningRecord(encounter, fight, tracked);
  const final = tracked ? { statuses: statusFrame(fight) } : {};
  const settledStatuses = tracked ? { statuses: Object.freeze(Object.fromEntries(roles.map(role => [role,
    fight[role].instanceId === occupant?.instanceId ? tile.status ?? null : null]))) } : {};
  events.push(event('survival', { health: healthFrame(fight), ...changedStatFrame(encounter, fight), outcome: settlement.outcome, ...final }));
  for (const role of roles) {
    if (fight[role].escaped) continue;
    const reversion = temporaryCombatReversion(encounter, fight[role], role);
    if (!reversion) continue;
    events.push(event('temporary_reversion', { ...reversion,
      persistentHealth: cleanup[role].exposedBaseHealth, health: cleanup, ...settledStatuses }));
  }
  events.push(
    event('settlement', { health: cleanup, ...changedStatFrame(encounter, fight), outcome: settlement.outcome, returned: settlement.returned,
      owner: tile.owner, level: tile.level, terrain: tile.element, occupant, returnedCopy: settlement.returnedCopy,
      ...(settlement.relocations?.length && { relocations: settlement.relocations }),
      ...(settlement.equipmentReturns?.length && { equipmentReturns: settlement.equipmentReturns }),
    ...(settlement.equipmentConsumptions?.length && { equipmentConsumptions: settlement.equipmentConsumptions }),
    ...(settlement.equipmentDispositions?.length && { equipmentDispositions: settlement.equipmentDispositions }), ...settledStatuses }));
  for (const item of payment.combatObligationOutcomes ?? []) events.push(event('combat_obligation', { health: cleanup, ...item, ...settledStatuses }));
  if (payment.toll !== null) events.push(event('landing_toll', { health: cleanup, amount: payment.toll, ...payment.tollResolution, ...settledStatuses }));
  return Object.freeze({ ...record, attackTotals: fight.attackTotals, events: Object.freeze(events) });
}

function attachmentFor(gear, role) {
  const item = gear?.find(copy => copy.role === role && copy.to === 'attached');
  if (!item) return null;
  const { instance, category, owner, bearerId, pricePaid } = item;
  return Object.freeze({ instance, category, owner, bearerId, pricePaid });
}

// The board outcome is shared by live settlement and public combat projections.
export function combatTerritory(tile, { invader, defender, level, gear }, state) {
  const { status, ...rest } = tile;
  const finalLevel = level ?? tile.level;
  if (defender.alive) {
    const survivingStatus = Object.hasOwn(defender, 'combatStatus') ? defender.combatStatus : status;
    const creature = { ...(!defender.revived && tile.creature), instance: defender.instance ?? tile.creature.instance, ...persistentStats(defender) };
    if (gear) {
      delete creature.attachment;
      const attachment = attachmentFor(gear, 'defender');
      if (attachment) creature.attachment = attachment;
    }
    if (defender.revived) markCreatureEntry(state, defender.controller, creature);
    return { ...rest, level: finalLevel, ...(survivingStatus && { status: survivingStatus }),
      creature };
  }
  if (!invader.alive) return { ...rest, owner: null, creature: null, level: CONFIG.territoryStartLevel };
  const creature = { instance: invader.instance, ...persistentStats(invader), ...(invader.readiness && { readiness: invader.readiness }) };
  const attachment = attachmentFor(gear, 'invader');
  if (attachment) creature.attachment = attachment;
  if (invader.revived) markCreatureEntry(state, invader.controller, creature);
  return { ...rest, level: finalLevel, owner: invader.controller, ...(invader.combatStatus && { status: invader.combatStatus }), creature };
}

/** Apply the already resolved destinations to either a live settlement or public board projection. */
export function combatRelocationTerritories(state, fight) {
  const { relocations, gear } = fight;
  if (!relocations?.length) return state.territories;
  const territories = { ...state.territories };
  for (const { destinationId, controller, creature, role } of relocations) {
    const { status, ...land } = territories[destinationId];
    const resident = { ...creature };
    const attachment = attachmentFor(gear, role);
    if (attachment) resident.attachment = attachment;
    if (fight[role]?.revived) markCreatureEntry(state, controller, resident);
    territories[destinationId] = { ...land, owner: controller, creature: resident };
  }
  return territories;
}

export function landingCaptureEntryDefinition(encounter, tile) {
  if (encounter.kind !== INVASION.LANDING || !tile.creature) return null;
  const entering = encounter.enteringFighters?.invader ?? encounter.invader;
  const { instance } = tile.creature;
  if (tile.owner !== entering.controller || instance.instanceId !== entering.instanceId ||
    instance.cardId !== (entering.instance?.cardId ?? entering.cardId)) return null;
  return entering.identity?.enteringDefinition ?? { id: entering.cardId, name: entering.cardName };
}

export function equipmentReturnDestination(fighter) {
  if (fighter.relocatedTo !== undefined) return fighter.equipmentExitReturn;
  const item = combatEquipmentForEffects(fighter);
  if (!fighter.alive || !item || fighter.equipmentReturnSuppressed) return null;
  return gearReturnDestination(fighter, item);
}

function gearReturnDestination(fighter, item) {
  if (item.returnToHand) return 'hand';
  return !item.assist && !item.equipmentCreature && effectiveCreatureAbility(fighter, ABILITY.RETURN_EQUIPPED_ITEMS_TO_DECK) ? 'deck' : null;
}

function finishCombatGear(encounter, fighters, destinations, retired, used) {
  const original = new Map(roles.flatMap(role => encounter.originalItems[role]).map(item => [item.instance.instanceId, item]));
  const resolved = [...retired, ...roles.flatMap(role => combatEquipmentItems(fighters[role]).map(item => ({ role, item })))];
  return Object.freeze(resolved.map(({ role, item, reason }) => {
    const fighter = fighters[role];
    const { instance, category, owner, bearerId, pricePaid, carried } = item;
    const itemUsed = used.has(instance.instanceId);
    const staysOnBoard = fighter.relocatedTo !== undefined || (fighter.alive && (role === 'defender' || !fighters.defender.alive));
    const definition = fighter.identity?.permanentDefinition ?? encounter.cardDefinitions?.[fighter.instance?.cardId];
    const canKeep = !reason && carried && !itemUsed && staysOnBoard && !fighter.revived && compatibleAttachment(item, definition);
    const to = canKeep ? 'attached' : destinations[instance.instanceId] ?? 'spent';
    return Object.freeze({ role, instance, category, owner, originalOwner: original.get(instance.instanceId)?.owner,
      bearerId, pricePaid, used: itemUsed, to, ...(reason && { reason }) });
  }));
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

function settleCombatGear(state, encounter, fight, handLimit, rng) {
  const returns = [], consumptions = [];
  const items = fight.gear.map(({ role, instance, owner, to: destination, reason, ...record }) => {
    const isReturn = destination === 'hand' || destination === 'deck';
    const controller = isReturn ? fight[role].controller : owner;
    const participant = state.participants[controller];
    let to = destination;
    if (destination === 'hand') to = returnToHand(participant, instance, handLimit);
    if (destination === 'deck') returnToDrawPile(participant, instance, rng);
    if (isReturn) returns.push(Object.freeze({ role, controller, ...instance, to }));
    if (destination === 'spent') {
      participant.spent.push(instance);
      consumptions.push(Object.freeze({ role, controller: owner, ...instance, reason: reason ?? 'spent' }));
    }
    return Object.freeze({ role, ...instance, owner, ...record, to, ...(isReturn && { recipient: controller }) });
  });
  const used = new Set(fight.usedEquipment);
  for (const { role, controller, instance, reason, item } of encounter.equipmentConsumedBeforeCombat) {
    const original = roles.flatMap(side => encounter.originalItems[side]).find(copy => copy.instance.instanceId === instance.instanceId);
    consumptions.push(Object.freeze({ role, controller, ...instance, reason }));
    items.push(Object.freeze({ role, ...instance, owner: controller, originalOwner: original.owner, bearerId: item.bearerId,
      pricePaid: item.pricePaid, used: used.has(instance.instanceId), to: 'spent' }));
  }
  return { equipmentReturns: Object.freeze(returns), equipmentConsumptions: Object.freeze(consumptions),
    equipmentDispositions: Object.freeze(items) };
}

function recordCombatDeath(state, encounter, { role, source, previousStats, controller, instance, defeated }) {
  const fighter = encounter[role];
  const death = { controller: controller ?? fighter.controller, instance: instance ?? fighter.instance, kind: encounter.kind,
    spaceId: encounter.spaceId, ...(encounter.kind === INVASION.LANDING ?
      { landingId: encounter.landing.id } : { originId: encounter.originId }) };
  return recordCreatureDestruction(state, death, { source, previousStats, defeated });
}

export function commitCombatProgress(state, encounter, fight, progress = { deaths: [], deathCount: 0, cashCount: 0 }) {
  for (const defeat of fight.defeats.slice(progress.deathCount)) {
    const death = recordCombatDeath(state, encounter, defeat);
    if (death) progress.deaths.push(death);
  }
  for (const { controller, amount, deathInstanceId } of fight.cashGains.slice(progress.cashCount)) {
    if (!deathInstanceId || progress.deaths.some(({ instance }) => instance.instanceId === deathInstanceId)) {
      state.participants[controller].crystals += amount;
    }
  }
  progress.deathCount = fight.defeats.length;
  progress.cashCount = fight.cashGains.length;
  return progress;
}

function recordCombatTerritoryUpgrades(state, spaceId, previousLevel, fight) {
  const committedLevel = state.territories[spaceId].level;
  if (committedLevel <= previousLevel) return;
  // Credit the last effect to cross each level that survives settlement.
  const upgrades = [];
  for (let level = previousLevel + 1; level <= committedLevel; level++) {
    const effect = fight.events.findLast(event => event.effect === 'territory-level' && event.from < level && event.to >= level);
    if (!effect) continue;
    const last = upgrades.at(-1);
    if (last?.effect === effect) last.level = level;
    else upgrades.push({ effect, previousLevel: level - 1, level });
  }
  for (const upgrade of upgrades) {
    recordTerritoryUpgrade(state, fight[upgrade.effect.role].controller, spaceId, upgrade.previousLevel, { level: upgrade.level });
  }
}

// Apply the final survival states, independent of how the attack stage produced them.
// The rules coordinator owns reservations, one-time commits, logs, and toll settlement.
export function settleCombat(state, encounter, fight, handLimit, rng = Math.random, progress) {
  const { invader, defender, relocations } = fight;
  const { spaceId } = encounter;
  const tile = state.territories[spaceId];
  const previousLevel = tile.level;
  const { deaths } = commitCombatProgress(state, encounter, fight, progress);
  const newGrants = fight.shareGrants?.slice(fight.committedShareGrants ?? 0) ?? [];
  const rewarded = applyCombatShareGrants(state.participants, newGrants);
  for (const { controller } of newGrants) state.participants[controller].shares = rewarded[controller].shares;
  if (!fight.shareChangesCommitted) for (const change of fight.shareChanges ?? []) applyCombatShareChange(state, change);
  const equipment = fight.gear ? settleCombatGear(state, encounter, fight, handLimit, rng) :
    { equipmentReturns: returnCombatEquipment(state, fight, handLimit, rng) };
  const relocatedTerritories = combatRelocationTerritories(state, fight);
  for (const { destinationId } of relocations ?? []) {
    clearStatus(state, 'territory', destinationId, 'before relocation');
    Object.assign(state.territories[destinationId], relocatedTerritories[destinationId]);
  }
  const { status, creature, ...land } = combatTerritory(tile, fight, state);
  if (!defender.alive || defender.revived) clearStatus(state, 'territory', spaceId,
    defender.relocatedTo !== undefined ? 'when its creature relocated' :
      defender.escaped ? 'when its creature returned to hand' : 'when its creature was defeated');
  Object.assign(tile, land);
  if (defender.alive && !defender.revived) Object.assign(tile.creature, creature);
  else tile.creature = creature;
  if (status && (status !== encounter.territoryStatus || !defender.alive)) applyStatus(state, status);
  else if (!status) clearStatus(state, 'territory', spaceId, 'during combat');
  recordCombatTerritoryUpgrades(state, spaceId, previousLevel, fight);
  let outcome, returned = null, returnedCopy = null;
  if (defender.alive) {
    outcome = invader.alive ? 'retreat' : 'defended';
    if (invader.alive) {
      const participant = state.participants[invader.controller];
      const { instance: fresh, zone } = addFreshHandCard(participant, invader.instance.cardId, handLimit, state);
      returned = zone;
      // Keep the original-to-fresh link in the committed record, not in a live card zone.
      returnedCopy = Object.freeze({ fromInstanceId: invader.instanceId, instanceId: fresh.instanceId, cardId: fresh.cardId });
    }
  } else {
    outcome = invader.alive ? 'captured' : 'vacant';
  }
  return { outcome, returned, returnedCopy, deaths, ...equipment, owner: tile.owner, ...(relocations?.length && { relocations }) };
}
