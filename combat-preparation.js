import { affinitiesOf, hasTerrainAffinity, isOrdinaryElement, matchesAnyAffinity, sameAffinities } from './affinities.js';
import { ABILITY, addsPhysicalToScroll, combatAttackCount, combatEffectSuppressed, combatInitiative, equipmentScroll, effectiveCreatureAbility,
  hasAbility } from './combat-abilities.js';
import { resolveBeforeCombat as resolveOriginalSources } from './combat-equipment-conflicts.js';
import { resolveTemporaryCombatForms } from './combat-forms.js';
import { combatStatusModifiers, creatureStatModifiers, deployedCombatModifier, equipmentStatModifiers } from './combat-stat-abilities.js';
import { withCreatureIdentity } from './creature-transformations.js';
import { MAP, PHASE_40_TERRITORY_LEVELS, SPACE_TYPES, usesPhase40, usesPlaytestRevisions } from './config.js';
import { activeGlobalSources, combatModifierSources, deployedCreatureSources } from './deployed-effects.js';
import { deriveEconomy } from './economy.js';
import { getParticipantStatuses, statusDefinition } from './shared-status.js';
import { enteringCombatStatus, isParalyzed } from './status-rule-gates.js';
import { handSize } from './hand-visibility.js';

const roles = ['invader', 'defender'];
const empty = Object.freeze([]);
const emptyRolls = Object.freeze({});
const neutral = Object.freeze(['Neutral']);

function finishBeforeCombat(battle, original, chooseRandomForm) {
  return Object.freeze({ ...original, ...resolveTemporaryCombatForms(battle, original, chooseRandomForm) });
}

export function resolveBeforeCombat(battle, loadout, chooseRandomForm) {
  const original = resolveOriginalSources(battle, loadout);
  return finishBeforeCombat(battle, original, chooseRandomForm);
}

/** Enumerate one full source exactly. For a product of several sources, cover each pool with bounded stratification. */
export function* combatFormOutcomes(battle, loadout) {
  const original = resolveOriginalSources(battle, loadout);
  const preview = finishBeforeCombat(battle, original);
  if (!preview.unresolvedForms) {
    yield { beforeCombat: preview, probability: 1 };
    return;
  }
  const { randomForms } = preview;
  if (randomForms.length === 1) {
    const { outcomes } = randomForms[0];
    for (const id of outcomes) yield { beforeCombat: finishBeforeCombat(battle, original, () => id), probability: 1 / outcomes.length };
    return;
  }
  // Independent selections range over the full pool. The evaluator integrates the large joint product
  // with deterministic, distinct permutations, each of which visits all results for that source.
  // Both possible pool sizes (243, 244) are coprime to each stride. A preceding result can suppress later draws.
  const strides = [1, 47, 79, 113];
  const offsets = [0, 71, 119, 191];
  const sizes = new Set(randomForms.map(({ outcomes }) => outcomes.length));
  const boundaries = [...new Set([0, ...Array.from(sizes, size =>
    Array.from({ length: size }, (_, index) => (index + 1) / size)).flat()])].sort((a, b) => a - b);
  for (let index = 1; index < boundaries.length; index += 1) {
    const start = boundaries[index - 1], end = boundaries[index];
    const sample = (start + end) / 2;
    const choose = ({ role, layer, outcomes }) => {
      const dimension = Number(layer === 'equipment') * 2 + Number(role === 'defender');
      const stratum = Math.floor(sample * outcomes.length);
      return outcomes[(stratum * strides[dimension] + offsets[dimension]) % outcomes.length];
    };
    yield { beforeCombat: finishBeforeCombat(battle, original, choose), probability: end - start };
  }
}

/** Post-deployment, pre-equipment public inputs. No hand order, draw pile or live references. */
export function captureCombatSetup(state, cardsById) {
  const economy = deriveEconomy(state);
  const participants = Object.fromEntries(Object.entries(state.participants).map(([id, participant]) => {
    const drawCount = participant.drawPile?.length ?? participant.drawCount ?? 0;
    const statuses = getParticipantStatuses(participant);
    return [id, Object.freeze({
      crystals: participant.crystals,
      handCount: handSize(participant),
      ...(participant.lapsCompleted && { lapsCompleted: participant.lapsCompleted }),
      ...(drawCount && { drawCount }),
      ...(statuses.length && { statuses: Object.freeze([...statuses]) }),
      totalPower: economy.participants[id].totalPower,
      shares: Object.freeze({ ...participant.shares }),
    })];
  }));
  const deployed = deployedCreatureSources(state).map(source => {
    const { cardId } = source;
    const definition = cardsById?.[cardId];
    return Object.freeze({
      ...source, cardName: definition?.name ?? cardId,
      affinities: Object.freeze(affinitiesOf(definition).slice()),
    });
  });
  const snapshot = {
    round: state.round,
    destructionCount: state.destructionCount ?? state.creatureDeaths?.length ?? 0,
    participants: Object.freeze(participants),
    deployed: Object.freeze(deployed),
  };
  const vacant = MAP.spaces.flatMap(({ id, type }) => {
    const tile = state.territories[id];
    return !SPACE_TYPES[type].special && tile && !tile.owner && !tile.creature ?
      [Object.freeze({ id, element: tile.element, owner: null })] : [];
  });
  // Public board data used by combat resolution, kept out of unrelated replay records.
  return Object.freeze(Object.defineProperty(snapshot, 'availableVacantTerritories', { value: Object.freeze(vacant) }));
}

export function combatDeployedSources(snapshot, defender, originalInstanceId = defender.instanceId) {
  const sources = snapshot?.deployed ?? empty;
  const definition = defender.identity?.permanentDefinition;
  return sources.flatMap(source => {
    if (source.instanceId !== originalInstanceId) return [source];
    if (defender.alive === false) return [];
    if (!definition || (source.cardId === definition.id && source.instanceId === defender.instanceId)) return [source];
    return [Object.freeze({ ...source, instanceId: defender.instanceId, cardId: definition.id, cardName: definition.name,
      affinities: Object.freeze([...affinitiesOf(definition)]) })];
  });
}

function applyLoadoutToSnapshot(battle, loadout, defender) {
  const snapshot = battle.setupSnapshot;
  const participants = Object.fromEntries(roles.map(role => {
    const { controller } = battle[role];
    const participant = snapshot?.participants[controller];
    const equipment = loadout[role];
    return [role, {
      crystals: (participant?.crystals ?? 0) - (equipment?.cost ?? 0),
      totalPower: (participant?.totalPower ?? 0) - (equipment?.cost ?? 0),
      handCount: Math.max(0, (participant?.handCount ?? 0) - Number(Boolean(equipment?.instance))),
      drawCount: participant?.drawCount ?? 0,
      lapsCompleted: participant?.lapsCompleted ?? 0,
      statuses: getParticipantStatuses(participant),
      shares: participant?.shares ?? emptyRolls,
    }];
  }));
  return { round: snapshot?.round ?? 1, destructionCount: snapshot?.destructionCount ?? 0,
    deployed: combatDeployedSources(snapshot, defender), participants };
}

function temporaryFighter(fighter, equipment) {
  if (!equipment?.affinityOverride) return fighter;
  return { ...fighter, affinity: equipment.affinityOverride,
    affinities: equipment.affinityOverride === 'Neutral' ? neutral : Object.freeze([equipment.affinityOverride]) };
}

const equipmentCardId = equipment => equipment?.instance?.cardId;
const configuredEquipmentStats = equipment => equipment?.statModifiers ?? equipmentStatModifiers(equipmentCardId(equipment)) ?? empty;
const opposite = role => role === 'invader' ? 'defender' : 'invader';

function statEntries(modifiers, layer, source, role, attribution, keyLayer = layer) {
  return modifiers.map((modifier, index) => ({ modifier, layer, source, attribution, key: `${role}/${keyLayer}/${index}` }));
}

function creatureLayer(fighter, role) {
  const { cardId, cardName, controller, instanceId } = fighter;
  return statEntries(creatureStatModifiers(cardId) ?? empty, 'creature', cardName ?? cardId, role,
    { kind: 'combat-preparation', actor: controller, cardId, instanceId });
}

function equipmentLayers(battle, fighter, items, role) {
  const scroll = usesPhase40(battle) && equipmentScroll(items);
  const scrollOnly = scroll && !addsPhysicalToScroll(battle, scroll);
  return items.flatMap((equipment, index) => {
    const cardId = equipmentCardId(equipment);
    const name = cardId ?? 'Equipment';
    const attribution = { kind: 'combat-preparation', actor: fighter.controller, cardId, instanceId: fighter.instanceId,
      equipmentInstanceId: equipment.instance?.instanceId };
    const keyLayer = items.length > 1 ? `equipment/${index}` : 'equipment';
    const configured = configuredEquipmentStats(equipment);
    const entries = [...statEntries(configured, 'equipment', name, role, attribution, keyLayer),
      ...flatStatEntries(equipment.attack, equipment.health, 'equipment', name, role, attribution)];
    if (!scrollOnly) return entries;
    return entries.flatMap(entry => {
      const { health } = entry.modifier.changes;
      return health ? [{ ...entry, modifier: { ...entry.modifier, changes: { health } } }] : [];
    });
  });
}

function statusLayers(battle, role, fighter) {
  const territoryStatus = enteringCombatStatus({ ...battle, [role]: fighter }, role);
  const statuses = getParticipantStatuses(battle.setupSnapshot?.participants[fighter.controller]);
  const statStatuses = statuses.filter(status => combatStatusModifiers(status.id));
  const creatureStatus = fighter.creatureCombatStatus;
  const playerStatus = fighter.playerCombatStatus;
  return {
    creature: statEntries(combatStatusModifiers(territoryStatus?.id) ?? creatureStatus?.modifiers ?? empty,
      'creature status', statusDefinition(territoryStatus?.id)?.name ?? creatureStatus?.name, role, territoryStatus && {
        kind: 'combat-preparation', actor: territoryStatus.appliedBy, cardId: territoryStatus.sourceCardId, statusId: territoryStatus.id,
      }),
    player: statStatuses.length ? statStatuses.flatMap(status =>
      statEntries(combatStatusModifiers(status.id), 'player status', statusDefinition(status.id).name, role)) :
      statEntries(playerStatus?.modifiers ?? empty, 'player status', playerStatus?.name, role),
  };
}

function auraLayer(snapshot, fighter, role) {
  return combatModifierSources(snapshot, fighter, role).flatMap(source =>
    statEntries(deployedCombatModifier(source.cardId).modifiers, 'combat modifier', source.cardName, role,
      { kind: 'combat-preparation', actor: source.controller, cardId: source.cardId, instanceId: source.instanceId }));
}

function randomDescriptors(battle, { equipment, combatForms, suppression, items: combatItems }) {
  if (suppression) return empty;
  return Object.freeze(roles.flatMap(role => {
    const fighter = combatForms[role], item = equipment[role];
    const combatStatus = enteringCombatStatus({ ...battle, [role]: fighter }, role);
    const creature = isParalyzed(combatStatus) ? empty : creatureLayer(fighter, role);
    const status = statusLayers(battle, role, fighter);
    const sourceIds = { creature: fighter.cardId, 'creature status': battle.territoryStatus?.sourceCardId,
      equipment: equipmentCardId(item) };
    const items = combatItems?.[role] ?? (item ? [item] : empty);
    const entries = [...creature, ...status.creature, ...status.player,
      ...equipmentLayers(battle, fighter, items, role)];
    return entries.flatMap(({ modifier, layer, source, key }) => {
      return ['when', 'value'].flatMap(field => {
        const formula = modifier[field];
        return formula?.type === 'random' ? [Object.freeze({
          key: `${key}/${field}`, cardId: sourceIds[layer] ?? source, role, layer, outcomes: formula.outcomes, label: formula.label,
        })] : [];
      });
    });
  }));
}

/** Randomness is resolved once by the live commit, after both choices are locked. */
export function sampleCombatSetup(battle, loadout, rng = Math.random, beforeCombat = resolveBeforeCombat(battle, loadout)) {
  return Object.freeze(Object.fromEntries(randomDescriptors(battle, beforeCombat).map(({ key, outcomes }) =>
    [key, outcomes[Math.floor(rng() * outcomes.length)]])));
}

/** Enumerate the small independent product of the actual setup rolls for deterministic forecasts. */
export function combatSetupOutcomes(battle, loadout = {}, beforeCombat = resolveBeforeCombat(battle, loadout)) {
  let results = [{ setupRolls: emptyRolls, probability: 1 }];
  for (const { key, outcomes } of randomDescriptors(battle, beforeCombat)) {
    results = results.flatMap(({ setupRolls, probability }) => outcomes.map(value => ({
      setupRolls: Object.freeze({ ...setupRolls, [key]: value }), probability: probability / outcomes.length,
    })));
  }
  return results;
}

const ownedLands = ({ deployed, fighter }) => deployed.filter(land => land.controller === fighter.controller);
const valueOf = {
  territoryCount: ({ terrains, factor, ownership }, { deployed, fighter, opponent }) => {
    const controller = ownership === 'opposing' ? opponent.controller : fighter.controller;
    return deployed.filter(land => land.controller === controller && (!terrains || terrains.includes(land.terrain))).length * factor;
  },
  cardCount: ({ cardId, factor }, { deployed }) => deployed.filter(card => card.cardId === cardId).length * factor,
  creatureCount: ({ affinity, factor }, { deployed }) => deployed.filter(card => matchesAnyAffinity(card, [affinity])).length * factor,
  handCount: ({ factor }, { participant }) => participant.handCount * factor,
  opponentHandCount: ({ factor }, { opposition }) => opposition.handCount * factor,
  drawPileDeficit: ({ minimum }, { participant, opposition }) => opposition.drawCount - participant.drawCount >= minimum,
  statusOnBattlefield: (_, { territoryStatus }) => Boolean(territoryStatus),
  noStatusOnBattlefield: (_, { territoryStatus }) => !territoryStatus,
  standing: ({ factor }, { participant, opposition }) => (participant.totalPower >= opposition.totalPower ? 1 : 2) * factor,
  shares: ({ element }, { participant }) => participant.shares[element] ?? 0,
  round: (_, { round }) => round,
  destructionCount: ({ factor }, { destructionCount }) => destructionCount * factor,
  level: ({ factor }, { level }) => level * factor,
  inverseLevel: ({ offset, factor }, { level }) => (offset - level) * factor,
  maxHealth: (_, { fighter }) => fighter.currentMaxHealth ?? fighter.permanentMaxHealth,
  inPlay: ({ cardIds }, { deployed }) => deployed.some(card => cardIds.includes(card.cardId)),
  fewerCrystals: (_, { participant, opposition }) => participant.crystals < opposition.crystals,
  opponentAssisted: (_, { enemyEquipment }) => Boolean(enemyEquipment?.assist) && !enemyEquipment.equipmentCreature,
  atLeastTerritories: ({ count }, ctx) => ownedLands(ctx).length >= count,
  atLeastRound: ({ round }, ctx) => ctx.round >= round,
  role: ({ role }, ctx) => ctx.role === role,
  differentAffinities: (_, { fighter, opponent }) => !sameAffinities(fighter, opponent),
};

function evaluate(formula, context, key) {
  if (formula.type === 'random') return context.rolls[key];
  return typeof formula === 'number' ? formula : valueOf[formula.type](formula, context);
}

/** Apply assignments before additions in each separate source layer. */
function applyLayer(stats, contributions, context, entries) {
  const active = entries.flatMap(({ modifier, layer, source, attribution, key }) => {
    if (modifier.when && !evaluate(modifier.when, context, `${key}/when`)) return [];
    return [{ changes: modifier.changes, layer, source, attribution, value: evaluate(modifier.value, context, `${key}/value`) }];
  });
  for (const operation of ['set', 'add']) {
    for (const { changes, layer, source, attribution, value } of active) {
      for (const stat of Object.keys(changes)) {
        if (changes[stat] !== operation) continue;
        const before = stats[stat];
        const after = operation === 'set' ? value : before + value;
        if (stat === 'health') {
          if (after > 0) context.lethalHealthSource = undefined;
          else if (before > 0) context.lethalHealthSource = attribution;
        }
        stats[stat] = after;
        if (attribution?.equipmentInstanceId) context.usedEquipment?.add(attribution.equipmentInstanceId);
        contributions[stat].push(Object.freeze({ layer, source, operation, before, value, after }));
      }
    }
  }
}

function flatStatEntries(attack, health, layer, source, role, attribution) {
  const entries = [];
  if (attack) entries.push({ changes: { attack: 'add' }, value: attack });
  if (health) entries.push({ changes: { health: 'add' }, value: health });
  return statEntries(entries, layer, source, role, attribution);
}

/** Terrain Health is determined from the entering defender, before any temporary form. */
export function defenderTerrainHealth(definition, terrain, level, territoryStatus, { effectFree = false, rulesVersion } = {}) {
  if (!effectFree && territoryStatus?.id === 'terrain-break') return 0;
  const rules = { rulesVersion };
  const health = usesPhase40(rules) && !usesPlaytestRevisions(rules) ? PHASE_40_TERRITORY_LEVELS[level].terrainHealth : level * 10;
  if (!effectFree && territoryStatus?.id === 'terrain-bond') return health;
  const adapts = !effectFree && !isParalyzed(territoryStatus) && isOrdinaryElement(terrain) &&
    hasAbility(definition?.id ?? definition?.cardId, ABILITY.TERRAIN_COMPATIBILITY);
  return hasTerrainAffinity(definition, terrain) || adapts ? health : 0;
}

export function prepareCombatants(battle, loadout, setupRolls, beforeCombat = resolveBeforeCombat(battle, loadout)) {
  const { suppression, lateFormSuppression, originalEquipment, equipment: slots, combatForms, formEvents, events, consumed,
    unresolvedForms, items, originalItems } = beforeCombat;
  const setupRandomness = randomDescriptors(battle, beforeCombat);
  for (const { key, outcomes } of setupRandomness) {
    if (setupRolls !== undefined && !outcomes.includes(setupRolls[key])) throw new Error(`Invalid combat setup roll for ${key}.`);
  }
  const setupResolved = !unresolvedForms && (setupRolls !== undefined || setupRandomness.length === 0);
  const rolls = Object.freeze(Object.fromEntries(setupRandomness.map(({ key, outcomes }) =>
    [key, setupRolls?.[key] ?? outcomes[0]])));
  const snapshot = applyLoadoutToSnapshot(battle, originalEquipment, beforeCombat.fighters.defender);
  const currentTerritoryStatus = enteringCombatStatus({ ...battle, defender: combatForms.defender }, 'defender');
  const forms = Object.fromEntries(roles.map(role => {
    const entering = battle[role];
    const combatStatus = enteringCombatStatus({ ...battle, [role]: combatForms[role] }, role);
    const equipment = suppression ? null : slots[role];
    const reportStatus = isParalyzed(combatStatus) || combatStatus?.id === 'confusion' || combatStatus?.id === 'bare-knuckles';
    const fighter = { ...combatForms[role], ...(reportStatus && { combatStatus }), ...(suppression && { combatEffectsDisabled: true }) };
    if (suppression && !lateFormSuppression && role === 'defender' && battle.terrain && battle.level != null) {
      fighter.terrainBonusHealth = defenderTerrainHealth(entering, battle.terrain, battle.level, combatStatus,
        { effectFree: true, rulesVersion: battle.rulesVersion });
    }
    return [role, temporaryFighter(fighter, equipment)];
  }));

  function prepare(role) {
    const fighter = forms[role], equipped = slots[role], enemyRole = opposite(role);
    const equipment = suppression ? null : equipped;
    const combatItems = items?.[role];
    const activeItems = suppression ? empty : combatItems ?? (equipment ? [equipment] : empty);
    const usedEquipment = combatItems && new Set(beforeCombat.usedEquipment);
    for (const event of formEvents) {
      if (event.role === role && event.layer === 'equipment') usedEquipment?.add(event.sourceInstanceId);
    }
    if (equipment?.affinityOverride) usedEquipment?.add(equipment.instance.instanceId);
    const useCreature = !combatEffectSuppressed(fighter, 'creature');
    const context = { ...snapshot, fighter, equipment, role, level: battle.level ?? 1, rolls, territoryStatus: currentTerritoryStatus,
      opponent: forms[enemyRole], participant: snapshot.participants[role], opposition: snapshot.participants[enemyRole],
      enemyEquipment: suppression ? null : items?.[enemyRole].find(item => item.assist) ?? slots[enemyRole], usedEquipment };
    const startingAttack = fighter.currentBaseAttack ?? fighter.permanentAttack;
    const stats = { attack: startingAttack, health: fighter.combatForm?.health ?? fighter.permanentCurrentHealth };
    const contributions = { attack: [], health: [] };
    if (useCreature) {
      const invasion = role === 'invader' ? effectiveCreatureAbility(fighter, ABILITY.INVASION_ATTACK) : 0;
      const creatureStats = [...creatureLayer(fighter, role), ...flatStatEntries(invasion, 0, 'creature', fighter.cardName ?? fighter.cardId, role)];
      applyLayer(stats, contributions, context, creatureStats);
    }
    const intrinsicAttack = stats.attack - startingAttack;

    if (!suppression) {
      const status = statusLayers(battle, role, fighter);
      applyLayer(stats, contributions, context, status.creature);
      applyLayer(stats, contributions, context, status.player);
    }
    const beforeEquipment = { ...stats };
    applyLayer(stats, contributions, context, equipmentLayers(battle, fighter, activeItems, role));
    const equipmentAttack = stats.attack - beforeEquipment.attack;
    const equipmentHealth = stats.health - beforeEquipment.health;
    if (!suppression) applyLayer(stats, contributions, context, auraLayer(snapshot, fighter, role));
    applyLayer(stats, contributions, context, flatStatEntries(fighter.adjacencyAttack, 0, 'adjacency', 'Adjacent territories', role));

    const maxExposed = Math.max(0, stats.health);
    const exposedBaseHealth = Math.min(fighter.permanentCurrentHealth, maxExposed);
    const suppressedBaseHealth = fighter.permanentCurrentHealth - exposedBaseHealth;
    const temporaryBonusHealth = maxExposed - exposedBaseHealth;
    const watch = !suppression && role === 'defender' ? activeGlobalSources(snapshot, 'defending-first-strike')[0] : null;
    const creatureId = useCreature ? fighter.cardId : undefined;
    const { identity, ...statsAndForm } = fighter;
    const initiativeItem = activeItems.find(item => item.initiative != null || item.firstStrike) ?? equipment;
    const initiative = combatInitiative(creatureId, initiativeItem, {
      creatureStatusRank: suppression ? undefined : fighter.creatureCombatStatus?.initiative,
      playerStatusRank: suppression ? undefined : fighter.playerCombatStatus?.initiative, defendingFirstStrike: watch?.cardId,
    });
    if (initiative.initiativeSource === 'equipment') usedEquipment?.add(initiativeItem.instance.instanceId);
    return withCreatureIdentity({
      ...statsAndForm, equipment: equipped, intrinsicAttack, equipmentAttack, equipmentHealth,
      ...(combatItems && { combatItems, usedEquipment: Object.freeze([...usedEquipment]) }),
      ...(context.lethalHealthSource && { preparationDeathSource: Object.freeze(context.lethalHealthSource) }),
      ...(context.participant.statuses.length && { playerStatuses: context.participant.statuses }),
      combatAttack: Math.max(0, stats.attack), exposedBaseHealth, suppressedBaseHealth, temporaryBonusHealth,
      alive: exposedBaseHealth + temporaryBonusHealth > 0,
      attackContributions: Object.freeze(contributions.attack), healthContributions: Object.freeze(contributions.health),
      ...initiative,
      // Paralysis may be replaced before the attack opportunity. Keep the potential count for that check.
      attackCount: combatAttackCount(suppression ? undefined : fighter.cardId, activeItems.find(item => item.attacksTwice)),
    }, identity);
  }

  // Representatives only support preview formatting. Authoritative resolution supplies actual sampled rolls.
  const enteringFighters = Object.freeze({ invader: battle.invader, defender: battle.defender });
  const encounter = { ...battle, ...(suppression && { effectFree: suppression }), invader: prepare('invader'), defender: prepare('defender'),
    enteringFighters, originalEquipment, equipmentEvents: events, equipmentConsumedBeforeCombat: consumed,
    ...(originalItems && { originalItems }),
    ...(formEvents.length && { formEvents }), ...(lateFormSuppression && { lateFormSuppression }), ...(unresolvedForms && { unresolvedForms }),
    setupRandomness, setupResolved, setupRolls: setupResolved ? rolls : null };
  return Object.defineProperties(encounter, {
    cardDefinitions: { value: battle.cardDefinitions },
    enteringBattle: { value: battle.enteringBattle ?? battle },
  });
}

export const survivingHealth = fighter => Math.min(fighter.permanentMaxHealth,
  fighter.exposedBaseHealth + (fighter.suppressedBaseHealth ?? 0));

export function healCombatHealth(fighter, amount) {
  const base = Math.max(0, Math.min(amount, fighter.permanentMaxHealth - survivingHealth(fighter)));
  const temporary = Math.max(0, amount - base);
  fighter.exposedBaseHealth += base;
  fighter.temporaryBonusHealth += temporary;
  return { base, temporary };
}

export function restoreCombatHealth(fighter) {
  const from = survivingHealth(fighter), to = fighter.permanentMaxHealth;
  fighter.exposedBaseHealth += Math.max(0, to - from);
  return { from, to };
}
