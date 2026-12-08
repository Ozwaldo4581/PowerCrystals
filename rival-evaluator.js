import { CONFIG, MAP, usesPhase40, victoryTarget } from './config.js';
import { territoryUpgradeCost } from './territory-upgrades.js';
import { deriveEconomy, landingToll, territoryOwner } from './economy.js';
import { deriveShareMarket, qualifyingShareDividend, SHARE_ELEMENTS } from './shares.js';
import { activatedAbility } from './activated-abilities.js';
import { movementDirectionOptions, movementDirectionStatus, movementModifiers, movementRollRule } from './movement-status.js';
import { movementDiceChoices } from './dice-bag.js';
import { handSize } from './hand-visibility.js';
import { lapSpellMultiplier, spellCanTargetAffinity, spellEffect } from './spell-effects.js';
import { ABILITY, INVASION, hasAbility, defenderTerrainHealth, combatTerritory, combatRelocationTerritories, combatFormOutcomes, combatSetupOutcomes,
  equipmentReturnDestination, landingCaptureEntryDefinition, prepareCombat, resolveCombat } from './combat.js';
import { combatAttackBlockReason, combatEffectSuppressed, combatSuppressionSource } from './combat-abilities.js';
import { playerCombatFormId } from './combat-forms.js';
import { transformBoardCreature } from './creature-transformations.js';
import { poisonDamage } from './combat-hostile-status.js';
import { combatChanceOutcomes, combatDrawCount } from './combat-events.js';
import { hitTransformationTargetId } from './combat-followups.js';
import { combatReplacementDefinition } from './combat-replacements.js';
import { applyCombatShareChange, applyCombatShareGrants, combatShareChangeForOption } from './combat-victory-shares.js';
import { HAND_LIMIT, PHASES, canUseSpellPhase, checkSummon, commandSpacesFor, commitSpell, summonCreature, executeTerritoryCommand, creatureNeighbors,
  activatedAbilityOptions, creatureMovementTargets, planMovementRoute, previewTerritoryCommand, processArrival } from './rules.js';
import { forkPublic } from './rival-public.js';
import { candidates, commandCandidates, loadouts, R, P } from './rival-candidates.js';
import { quoteCardUseRequirements } from './card-use-requirements.js';
import { expirePhaseStatuses, getParticipantStatus, getParticipantStatuses, hasParticipantStatus, projectedRollRound,
  statusAtProjectedRoll, statusDefinition } from './shared-status.js';
import { checkStatusTarget, territoryProtectionReason } from './status-protections.js';
import { boardEffectDamage, creatureCardUseReason, creatureRuleGates, deploymentRequirements, enteringCombatStatus,
  invasionBlockReason, territoryLevelChangeReason, tollShareCredit } from './status-rule-gates.js';
import { combatStatusModifiers, deployedCombatModifier } from './combat-stat-abilities.js';
import { activeGlobalEffects, combatModifierSources } from './deployed-effects.js';
import { handCardUse, quoteCardCost } from './card-costs.js';
import { entryStatusFor, hasQuickAction, resolveNormalEntry } from './entry-actions.js';
import { projectObligations } from './obligations.js';
import { creatureMovementOptions } from './creature-movement.js';
import { pendingSetupJump } from './transportation-spells.js';

// Crystal-equivalent tuning, not legal restrictions or additional rules.
export const RIVAL_WEIGHTS = Object.freeze({
  reserve: 200, lowCash: .5, cashUse: .075, tollReturn: .74, rivalDenial: .65, territoryRisk: .30,
  defenderHealth: .65, defenseAffinity: 9, abilityGuard: 12, futureLapLand: 17, battleWorst: .72,
  cardUse: 7, lostCreature: 26, debtShortfall: .55, coveredDebt: .08, bankruptcy: 450,
  checkpoint: 9, vacancy: 24, commandAccess: 12, progress: 3, secondRoll: .46,
  objectiveBand: 600, objective: 130, objectiveDistance: 5,
  dividend: 1.5, earlyDividend: .35, illiquidity: .075, exchangeReserve: 1.45,
  strengthAttack: .45, strengthNeighbor: 7, guardAttack: .30, guardReference: 90, guardBand: 75,
  exposedRisk: 1.55, quietRisk: .75, commandFriction: 2, shatterDenial: 1.45,
  hand: Object.freeze({ unaffordable: .57, repeat: .62, lastCreature: 24,
    creatureBase: 12, creatureAttack: .45, creatureHealth: .34, expansion: 15, creatureCost: .10, invasion: 7,
    itemBase: 12, itemDefense: 18, itemOffense: 17, freeItem: 10,
    lapBase: 16, lapPerRound: 22, maxLapBonus: 100, heal: 17, injured: 18, bolt: 35, lethal: 24,
    shatter: 20, shatterTarget: 14, movement: 28, movementProgress: 12, movementCost: .12, fallback: 10,
  }),
});
const W = RIVAL_WEIGHTS;
const other = pid => pid === R ? P : R;
const mean = xs => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const clamp01 = value => Math.max(0, Math.min(1, value));
const baseDistance = (position, direction) => direction === 'counterclockwise' ? position : (MAP.spaces.length - position) % MAP.spaces.length;
const liquidity = wallet => -W.lowCash * Math.max(0, W.reserve - wallet);
const directionFor = controller => controller === R ? 1 : -W.rivalDenial;
const UNKNOWN_DRAW_VALUE = 34;

function currentRollComplete(state) {
  return state.hasRolled || state.phase === PHASES.SECOND_SPELL || state.phase === PHASES.POST_MOVE ||
    state.phase === PHASES.SPELL_MOVE || Boolean(state.spellLanding) ||
    (state.phase === PHASES.END && !state.legacySingleSpellPhase);
}

function statusAtRoll(state, participant, status, offset) {
  return statusAtProjectedRoll(state, participant, status, offset, currentRollComplete(state));
}

function statusesAtRoll(state, participant, statuses = getParticipantStatuses(state.participants[participant]), offset = 0) {
  return statuses.length ? statuses.filter(status => statusAtRoll(state, participant, status, offset)) : statuses;
}

// Strategic signal only. Prompt 26 owns victory timing and match termination.
function objective(state, power, position, direction) {
  return W.objective * clamp01((power - victoryTarget(state) + W.objectiveBand) / W.objectiveBand) /
    (1 + baseDistance(position, direction) / W.objectiveDistance);
}
function durationWeight(s, pid, status) {
  if (!status?.expiry || !['phase', 'next-complete-turn'].includes(status.expiry.kind)) return 1;
  const turns = [0, 1, 2, 3].filter(offset => statusAtRoll(s, pid, status, offset)).length;
  return 0.25 + 0.1875 * turns;
}

function guardedStats(c, territoryStatus, statuses, form, formWeight) {
  const stats = { attack: c.attack, health: c.health };
  if (form) {
    stats.attack += formWeight * (form.attack - stats.attack);
    stats.health += formWeight * (form.health - stats.health);
  }
  for (const [status, duration] of [[territoryStatus, 1], ...statuses]) {
    for (const { changes, value } of combatStatusModifiers(status?.id) ?? []) {
      const average = typeof value === 'number' ? value : mean(value.outcomes);
      for (const [stat, operation] of Object.entries(changes)) {
        stats[stat] += duration * (operation === 'set' ? average - stats[stat] : average);
      }
    }
  }
  const gentleChant = statuses.find(([status]) => status.id === 'gentle-chant');
  if (gentleChant) stats.attack *= 1 - 0.5 * gentleChant[1];
  return { attack: Math.max(0, stats.attack), health: Math.max(0, stats.health) };
}

function guard(t, id, cards, s, globals) {
  const { creature: c, element, level, owner } = t, def = cards[c.instance.cardId];
  const fighter = { cardId: c.instance.cardId, combatStatus: t.status };
  const effectFree = Boolean(combatSuppressionSource({ invader: {}, defender: fighter }));
  const effectContext = { ...fighter, combatEffectsDisabled: effectFree };
  const terrainHealth = defenderTerrainHealth(def, element, level, t.status, { effectFree, rulesVersion: s.rulesVersion });
  const participant = s.participants[owner];
  const beastForm = getParticipantStatus(participant, 'beast-form');
  const form = cards[playerCombatFormId(beastForm?.id)];
  const modifiers = getParticipantStatuses(participant).filter(status => combatStatusModifiers(status.id) || status.id === 'gentle-chant');
  const stats = effectFree ? { attack: c.attack, health: c.health } : guardedStats(c, t.status,
    modifiers.map(status => [status, durationWeight(s, owner, status)]), form, durationWeight(s, owner, beastForm));
  if (!effectFree && globals.has('combat-modifier')) {
    const deployedFighter = { ...def, ...fighter, instanceId: c.instance.instanceId,
      currentBaseAttack: form?.attack ?? c.attack };
    for (const { cardId } of combatModifierSources(s, deployedFighter, 'defender')) {
      for (const { changes, value } of deployedCombatModifier(cardId).modifiers) {
        for (const stat of Object.keys(changes)) stats[stat] = Math.max(0, stats[stat] + value);
      }
    }
  }
  const { health } = stats;
  const attack = combatAttackBlockReason(effectContext) ? 0 : stats.attack;
  const aid = creatureNeighbors(id).filter(i => territoryOwner(s, i) === owner).length;
  const defensiveAbility = [ABILITY.FIRST_STRIKE, ABILITY.PHYSICAL_IMMUNITY, ABILITY.PHYSICAL_REDUCTION,
    ABILITY.PHYSICAL_HALF_REFLECTION, ABILITY.CREATURE_ASSIST, ABILITY.REGENERATES].some(a => hasAbility(c.instance.cardId, a)) ||
    combatReplacementDefinition(form?.id ?? c.instance.cardId)?.kind === 'board';
  const hitThreat = attack > 0 && hitTransformationTargetId(c.instance.cardId);
  const ability = !effectFree && (globals.has('defending-first-strike') ||
    (!combatEffectSuppressed(effectContext, 'creature') && (defensiveAbility || hitThreat)));
  const target = { state: s, target: id, kind: 'creature', channel: 'spell' };
  const protectedTarget = !checkStatusTarget(target).ok;
  const protectedHealth = Boolean(territoryProtectionReason(s, id, 'damage'));
  const protection = (protectedTarget ? 12 : 0) + (protectedHealth ? 8 : 0) +
    (!checkStatusTarget({ ...target, appliesStatus: true }).ok && !protectedTarget ? 5 : 0);
  const guardStrength = health + attack * W.strengthAttack + terrainHealth + (ability ? W.abilityGuard : 0) + aid * W.strengthNeighbor;
  return { effectFree, strength: guardStrength, bonus: W.defenderHealth * health + W.guardAttack * attack + protection +
    (terrainHealth ? W.defenseAffinity : 0) + (ability ? W.abilityGuard : 0) };
}

const priceStatusIds = new Set(['free-summons', 'free-casting', 'double-cost']);

function playerStatusValue(s, pid, economy, cards) {
  const p = s.participants[pid], statuses = getParticipantStatuses(p), enemy = s.participants[other(pid)];
  if (!statuses.length) return 0;
  const lands = Object.values(economy.territories);
  const ownLandCount = lands.filter(t => t.owner === pid).length;
  const enemyTolls = lands.reduce((sum, t) => sum + (t.owner === enemy.id ? t.toll : 0), 0);
  const availableCreatures = p.hand.filter(copy => cards[copy.cardId]?.kind === 'creature').length;
  let value = 0, tollExemption = 0;
  for (const status of statuses) {
    const classification = statusDefinition(status.id)?.classification;
    if (classification === 'movement' || classification === 'combat') continue;
    const weight = durationWeight(s, pid, status);
    switch (status.id) {
      case 'spell-guard': value += 28; break;
      case 'truce':
        value -= weight * 5 * availableCreatures;
        tollExemption = Math.max(tollExemption, weight);
        break;
      case 'open-roads': tollExemption = Math.max(tollExemption, weight); break;
      case 'summon-ban': value -= weight * Math.min(80, 24 * availableCreatures + 4 * ownLandCount); break;
      case 'hand-stipend': value += (p.position === 0 ? 24 : baseDistance(p.position, p.direction)) * handSize(p) * 1.9; break;
      case 'bonus-share': value += weight * (enemy.checkpoints.A && enemy.checkpoints.B ? 125 : 25) /
        (1 + baseDistance(enemy.position, enemy.direction) / 8); break;
      case 'lap-boost': value += (p.checkpoints.A && p.checkpoints.B ? 120 : 25) /
        (1 + baseDistance(p.position, p.direction) / 12); break;
      case 'toll-share': value += enemyTolls / 7; break;
      case 'far-command':
      case 'quick-command': value += weight * 17 * Math.min(3, commandSpacesFor(s, pid).length); break;
    }
  }
  if (statuses.some(status => priceStatusIds.has(status.id))) {
    const without = { ...s, participants: { ...s.participants, [pid]: {
      ...p, statuses: statuses.filter(status => !priceStatusIds.has(status.id)),
    } } };
    value += handPriceChange(s, without, pid, cards);
    const freeCasting = getParticipantStatus(p, 'free-casting');
    if (freeCasting) {
      const withoutCasting = { ...s, participants: { ...s.participants, [pid]: {
        ...p, statuses: statuses.filter(status => status !== freeCasting),
      } } };
      value -= (1 - durationWeight(s, pid, freeCasting)) * handPriceChange(s, withoutCasting, pid, cards);
    }
  }
  return value + tollExemption * Math.min(70, enemyTolls / 9);
}

function forecastDestinations(s, pid, startId = s.participants[pid].position) {
  const statuses = statusesAtRoll(s, pid);
  const directionStatus = movementDirectionStatus(s, pid, statuses);
  const directions = movementDirectionOptions(s.participants[pid].direction, directionStatus?.id);
  const isSnareActive = status => statusAtRoll(s, pid, status);
  return movementRollRule(s, pid, statuses).results.flatMap(value => directions.map(direction =>
    planMovementRoute(s, pid, value, { startId, direction, isSnareActive }).destination));
}

function hostileStatusCost(tile, land, canInvade, exposed, handSize) {
  const exposure = exposed ? .75 : canInvade ? .35 : .12;
  const { attack, health, maxHealth } = tile.creature;
  const stake = land.value * .65 + land.toll * W.tollReturn + W.lostCreature;
  switch (tile.status?.id) {
    case 'death-sentence': return stake * exposure;
    case 'poison': return stake * exposure * clamp01(poisonDamage(maxHealth) / Math.max(1, health));
    case 'confusion': return stake * exposure * clamp01(Math.floor(attack * 3 / 10) / Math.max(1, health));
    case 'hunger-curse': return UNKNOWN_DRAW_VALUE * Math.min(handSize, 3) * exposure;
    default: return 0;
  }
}

function boardValue(s, econ, cards) {
  const { rival: r, player: p } = econ.participants;
  const globals = new Map(activeGlobalEffects(s, cards).map(effect => [effect.id, effect]));
  const destinations = { [R]: new Set(forecastDestinations(s, R)), [P]: new Set(forecastDestinations(s, P)) };
  let total = r.totalPower - W.rivalDenial * p.totalPower + liquidity(r.wallet) + W.cashUse * r.wallet +
    objective(s, r.totalPower, s.participants[R].position, s.participants[R].direction) -
    objective(s, p.totalPower, s.participants[P].position, s.participants[P].direction) +
    playerStatusValue(s, R, econ, cards) - W.rivalDenial * playerStatusValue(s, P, econ, cards) +
    deployedGlobalValue(s, econ, cards, globals);
  for (const [key, land] of Object.entries(econ.territories)) {
    const id = Number(key), { strength, bonus, effectFree } = guard(s.territories[id], id, cards, s, globals);
    const enemy = s.participants[other(land.owner)];
    const canInvade = !invasionBlockReason(s, enemy.id, id);
    const canDeploy = !creatureCardUseReason(enemy);
    const exposed = canInvade && ((canDeploy && destinations[enemy.id].has(id)) ||
      (!globals.has('anchor') && creatureNeighbors(id).some(i => territoryOwner(s, i) === enemy.id)));
    // A durability proxy for long-term exposure, not a second combat system.
    const risk = W.territoryRisk * (exposed ? W.exposedRisk : W.quietRisk) * clamp01((W.guardReference - strength) / W.guardBand) * (canInvade ? 1 : .4);
    const lock = s.areaStatuses?.['land-lock'] ?? getParticipantStatus(s.participants[land.owner], 'land-freeze');
    const growth = s.territories[id].level < 5 && territoryLevelChangeReason(s, id, 1) ? 17 * durationWeight(s, land.owner, lock) : 0;
    const status = s.territories[id].status;
    const statusCost = status && !effectFree ?
      hostileStatusCost(s.territories[id], land, canInvade, exposed, handSize(s.participants[land.owner])) : 0;
    const asset = W.futureLapLand + bonus + land.toll * W.tollReturn - land.value * risk - growth - statusCost;
    total += land.owner === R ? asset : -W.rivalDenial * asset;
    if (status?.id === 'death-bounty') {
      const stake = s.territories[id].creature.maxHealth * (exposed ? 1 : .5);
      total += status.appliedBy === R ? stake : -W.rivalDenial * stake;
    }
  }
  return total;
}

function handPriceChange(s, without, pid, cards) {
  const { hand } = s.participants[pid];
  return hand.reduce((value, copy) => {
    const definition = cards[copy.cardId];
    if (!definition) return value;
    const use = handCardUse(definition.kind);
    const price = quoteCardCost(s, pid, definition, cards, use).cost;
    const baseline = quoteCardCost(without, pid, definition, cards, use).cost;
    return value + (baseline - price) / Math.max(4, hand.length);
  }, 0);
}

function deployedGlobalValue(s, econ, cards, globals) {
  if (!globals.size) return 0;
  const tithe = globals.get('tithe');
  const untaxed = tithe && { ...s, territories: { ...s.territories } };
  for (const { spaceId } of tithe?.sources ?? []) {
    untaxed.territories[spaceId] = { ...s.territories[spaceId], creature: null, owner: null };
  }
  function effectValue(pid) {
    const { hand, crystals } = s.participants[pid];
    const land = Object.values(s.territories).filter(tile => tile.owner === pid);
    let value = tithe ? handPriceChange(s, untaxed, pid, cards) : 0;
    if (globals.has('bounty')) value += (6 - hand.length) * 5;
    if (globals.has('ward')) value += 4 * land.length;
    if (globals.has('bedrock')) value += 3 * land.reduce((levels, tile) => levels + tile.level - 1, 0);
    if (globals.has('silence')) value -= land.filter(tile => activatedAbility(tile.creature.instance.cardId)?.cost <= crystals).length * 11;
    if (globals.has('anchor')) value -= land.length * 5;
    if (globals.has('summon-requirements')) {
      for (const copy of hand) {
        const card = cards[copy.cardId];
        if (card?.kind !== 'creature') continue;
        const req = quoteCardUseRequirements(card.summonRequirements, hand, copy, element => econ.participants[pid].chains[element] ?? 0);
        value += req.ok ? 4 * req.discardCount : 12;
      }
    }
    return value;
  }
  return effectValue(R) - W.rivalDenial * effectValue(P);
}

function cashAfterToll(s, amount, economy, creditor, payer = R) {
  const wallet = s.participants[payer].crystals;
  const shortfall = Math.max(0, amount - wallet);
  const assets = economy.participants[payer].ownedValue + economy.participants[payer].shareValue;
  const credit = creditor && tollShareCredit(s, creditor, shortfall > assets ? 0 : amount);
  // Value the transfer itself plus illiquidity and the potential loss of assets.
  const transfer = amount * (1 + W.rivalDenial) * (payer === R ? -1 : 1);
  const direction = directionFor(payer);
  return transfer + direction * liquidity(wallet - amount) - direction * liquidity(wallet) - direction * W.cashUse * amount -
    direction * shortfall * W.debtShortfall - direction * (shortfall > assets ? W.bankruptcy : 0) +
    (credit ? directionFor(credit.recipient) * credit.amount : 0);
}

function projectedBoardPhase(state) {
  return state.postMovementActions ? { phase: PHASES.POST_MOVE, postMovementPassed: false,
    postMovementSpellUsed: false, postMovementExtraCast: false } : { phase: PHASES.LANDING };
}

function routeScore(s, pid, steps, cards, economy, { statuses, offset = 0, direction, landingOnly = false, committedRoll = false, jump } = {}) {
  const simulated = forkPublic(s), p = simulated.participants[pid], before = p.crystals;
  const opponent = simulated.participants[other(pid)], opponentBefore = opponent.crystals;
  const projectingRoll = !landingOnly && !committedRoll;
  const tollLocked = hasParticipantStatus(opponent, 'toll-lock');
  if (projectingRoll) {
    p.statuses = statuses ?? statusesAtRoll(s, pid, p.statuses, offset);
    opponent.statuses = statusesAtRoll(s, pid, opponent.statuses, offset);
    for (const [id, status] of Object.entries(simulated.areaStatuses)) {
      if (!statusAtRoll(s, pid, status, offset)) delete simulated.areaStatuses[id];
    }
    for (const tile of Object.values(simulated.territories)) {
      if (tile.status?.id === 'snare' && !statusAtRoll(s, pid, tile.status, offset)) delete tile.status;
    }
  }
  const route = jump ? { path: [], destination: jump.destination } : landingOnly ? { path: [], destination: p.position } :
    planMovementRoute(simulated, pid, steps, { direction });
  const { path, destination: end, stopSpaceId, stopReason } = route;
  const land = simulated.territories[end];
  const arrivals = landingOnly ? [] : path.length ? path : [end];
  if (jump) delete p.setupJumpElement;
  else if (projectingRoll) p.statuses = p.statuses.filter(status => status.expiry?.kind !== 'next-roll');
  for (const id of arrivals) {
    processArrival(simulated, pid, id);
    if (id === 0 && deriveEconomy(simulated).participants[pid].totalPower >= victoryTarget(simulated)) {
      p.position = id;
      return { score: victoryTarget(simulated), won: true, simulated, economy };
    }
  }
  if (stopReason?.kind === 'snare') delete simulated.territories[stopSpaceId].status;
  const routeEconomy = tollLocked && !hasParticipantStatus(opponent, 'toll-lock') ? deriveEconomy(simulated) : economy;
  const quote = routeEconomy.territories[end];
  const toll = landingToll(simulated, pid, end, routeEconomy);
  const credit = quote?.owner && tollShareCredit(simulated, quote.owner, toll);
  const balance = p.crystals - toll + (credit?.recipient === pid ? credit.amount : 0);
  p.position = end;
  const round = projectingRoll ? projectedRollRound(s, pid, offset, currentRollComplete(s)) : s.round;
  const landing = { ...simulated, ...projectedBoardPhase(s), round, activeParticipant: pid, boardActionUsed: false, commandSpaces: path.length ? path : [end],
    movement: null, combatResult: false, tollObligation: null, quickAction: null };
  if (landing.phase === PHASES.POST_MOVE) expirePhaseStatuses(landing, PHASES.SECOND_SPELL);
  const claim = land && !land.creature && p.hand.some(copy => checkSummon(landing, pid, copy.instanceId, cards).ok);
  const global = ['base', 'checkpointA', 'checkpointB'].includes(MAP.spaces[end].type);
  const access = (global ? Object.keys(economy.territories).map(Number) : commandSpacesFor(landing, pid)).filter(id => {
    const t = simulated.territories[id];
    return t?.owner === pid && ((t.level < 5 && balance >= territoryUpgradeCost(simulated, t.level, t.level + 1) &&
      !territoryLevelChangeReason(simulated, id, 1)) ||
      creatureMovementTargets(landing, pid, id, cards).some(target => target.ok && !simulated.territories[target.id].creature));
  }).length;
  const assets = economy.participants[pid].ownedValue + economy.participants[pid].shareValue;
  const score = balance - before - (toll + opponent.crystals - opponentBefore) * W.rivalDenial - W.debtShortfall * Math.max(-balance, 0) -
    (-balance > assets ? W.bankruptcy : 0) + (Number(p.checkpoints.A) + Number(p.checkpoints.B)) * W.checkpoint + path.length * W.progress +
    Number(Boolean(claim)) * W.vacancy + W.commandAccess * Math.min(3, access) + objective(s, assets + balance, end, p.direction);
  p.crystals = Math.max(0, balance);
  return { score, simulated, economy: routeEconomy };
}

function bestRoute(s, pid, steps, cards, economy, statuses, offset = 0) {
  const directionStatus = movementDirectionStatus(s, pid, statuses);
  const directions = movementDirectionOptions(s.participants[pid].direction, directionStatus?.id);
  return directions.map(direction => routeScore(s, pid, steps, cards, economy, { statuses, offset, direction }))
    .reduce((best, route) => route.score > best.score ? route : best);
}

function routeExpectation(s, pid, statuses, cards, econ, duration) {
  const firstStatuses = statusesAtRoll(s, pid, statuses);
  const jump = pendingSetupJump(s, pid);
  const results = jump ? [0] : movementRollRule(s, pid, firstStatuses).results;
  const choices = usesPhase40(s) && !jump ? movementDiceChoices(s, pid) : [];
  const routes = new Map(results.map(steps => {
    const { score, won, simulated, economy } = jump ? routeScore(s, pid, steps, cards, econ, { statuses: firstStatuses, jump }) :
      bestRoute(s, pid, steps, cards, econ, firstStatuses);
    if (won || duration < 2) return [steps, score];
    const secondStatuses = statusesAtRoll(s, pid, getParticipantStatuses(simulated.participants[pid]), 1);
    const second = movementRollRule(simulated, pid, secondStatuses).results;
    return [steps, score + W.secondRoll * mean(second.map(n => bestRoute(simulated, pid, n, cards, economy, secondStatuses, 1).score))];
  }));
  return choices.length ? Math.max(...choices.map(dice => mean(movementRollRule(s, pid, firstStatuses, dice).results
    .map(steps => routes.get(steps))))) : mean([...routes.values()]);
}

export function chooseMovementDice(state, actor, cards) {
  if (pendingSetupJump(state, actor)) return undefined;
  const choices = movementDiceChoices(state, actor);
  if (!choices.length) return undefined;
  const economy = deriveEconomy(state);
  const statuses = statusesAtRoll(state, actor);
  const scores = new Map();
  function routeValue(steps) {
    if (!scores.has(steps)) scores.set(steps, bestRoute(state, actor, steps, cards, economy, statuses).score);
    return scores.get(steps);
  }
  let best, bestScore = -Infinity;
  for (const selection of choices) {
    const possible = movementRollRule(state, actor, statuses, selection).results;
    const score = mean(possible.map(routeValue));
    if (score > bestScore) { best = selection; bestScore = score; }
  }
  return best?.map(die => die.id);
}

export function choosePreMoveLlama(state, actor, cards) {
  if (!usesPhase40(state) || !commandSpacesFor(state, actor).length) return undefined;
  const economy = deriveEconomy(state);
  const estimate = board => routeExpectation(board, actor, getParticipantStatuses(board.participants[actor]), cards, economy, 1);
  const baseline = estimate(state);
  let best, bestScore = 0;
  for (const candidate of commandCandidates(state, actor, cards)) {
    if (!candidate.quote.target?.extra || candidate.quote.negated) continue;
    const after = forkPublic(state);
    if (!executeTerritoryCommand(after, actor, candidate.command, cards, { project: true }).ok) continue;
    const score = estimate(after) - baseline - candidate.quote.cost - W.commandFriction;
    if (score > bestScore) { best = candidate; bestScore = score; }
  }
  return best;
}

function cardValue(s, pid, copy, cards, econ) {
  const def = cards[copy.cardId];
  if (!def) return 0;
  const p = s.participants[pid], cost = quoteCardCost(s, pid, def, cards, handCardUse(def.kind)).cost;
  const affordable = cost <= p.crystals;
  const own = Object.entries(econ.territories).filter(([, land]) => land.owner === pid);
  const enemy = Object.entries(econ.territories).filter(([, land]) => land.owner === other(pid));
  let value;
  const H = W.hand;
  if (def.kind === 'creature') {
    const deployment = quoteCardUseRequirements(deploymentRequirements(s, def), p.hand, copy,
      element => econ.participants[pid].chains[element] ?? 0);
    const allowed = !creatureCardUseReason(p);
    const deployable = allowed && deployment.ok && Object.values(s.territories).some(t => !t.creature && !def.forbiddenTerrains.includes(t.element));
    value = H.creatureBase + H.creatureAttack * def.attack + H.creatureHealth * def.health +
      (deployable ? H.expansion + 8 * Number(hasQuickAction(def.id)) + 5 * Number(Boolean(entryStatusFor(def.id))) : 0) - H.creatureCost * cost;
    if (allowed && deployment.ok && enemy.some(([id]) => !invasionBlockReason(s, pid, Number(id))) && !hasAbility(def.id, ABILITY.DEFENSIVE)) value += H.invasion;
  } else if (def.kind === 'item') {
    const suitable = handDef => handDef && !handDef.forbiddenEquipment.includes(def.itemType);
    const defense = own.some(([id]) => suitable(cards[s.territories[id].creature.instance.cardId]));
    const offense = !creatureCardUseReason(p) && enemy.some(([id]) => !invasionBlockReason(s, pid, Number(id))) && p.hand.some(c => cards[c.cardId]?.kind === 'creature' &&
      !hasAbility(c.cardId, ABILITY.DEFENSIVE) && suitable(cards[c.cardId]));
    value = H.itemBase + Number(defense) * H.itemDefense + Number(Boolean(offense)) * H.itemOffense + (cost === 0 ? H.freeItem : 0);
  } else {
    const spell = spellEffect(def.id);
    switch (spell?.effect) {
      case 'lap': value = H.lapBase + Math.min(H.maxLapBonus, lapSpellMultiplier(s, pid) * H.lapPerRound); break;
      case 'heal': value = H.heal + (own.some(([id]) => s.territories[id].creature.health < s.territories[id].creature.maxHealth &&
        checkStatusTarget({ state: s, target: id, kind: 'creature' }).ok && !territoryProtectionReason(s, id, 'healing')) ? H.injured : 0); break;
      case 'destroy':
      case 'bolt': {
        const lethal = enemy.some(([id]) => {
          const { instance, health } = s.territories[id].creature;
          return spellCanTargetAffinity(spell, cards[instance.cardId]) && checkStatusTarget({ state: s, target: id, kind: 'creature' }).ok &&
            (spell.effect === 'destroy' || (health <= boardEffectDamage(s, spell.amount) && !territoryProtectionReason(s, id, 'damage')));
        });
        value = H.bolt + (lethal ? H.lethal : 0);
        break;
      }
      case 'shatter': {
        const opponent = s.participants[other(pid)];
        const targetPossible = opponent.handCount !== undefined ? handSize(opponent) > 0 :
          opponent.hand.some(c => cards[c.cardId]?.kind !== 'creature');
        value = H.shatter + (targetPossible ? H.shatterTarget : 0);
        break;
      }
      case 'movement-status':
      case 'transport': value = H.movement + (p.checkpoints.A || p.checkpoints.B ? H.movementProgress : 0) - H.movementCost * cost; break;
      case 'status': value = 17 + (statusDefinition(spell.applyStatusId)?.classification === 'movement' ? 8 : 0); break;
      default: value = H.fallback;
    }
  }
  const repeats = p.hand.filter(c => c.cardId === copy.cardId).length;
  const alternatives = p.hand.filter(c => cards[c.cardId]?.kind === def.kind).length;
  return value * (affordable ? 1 : H.unaffordable) / (1 + H.repeat * (repeats - 1)) + (alternatives === 1 && def.kind === 'creature' ? H.lastCreature : 0);
}

export function scoreKnownHandAddition(state, controller, copy, cards) {
  const participant = state.participants[controller];
  const after = { ...state, participants: { ...state.participants, [controller]: {
    ...participant, hand: [...participant.hand, copy],
  } } };
  return cardValue(after, controller, copy, cards, deriveEconomy(state));
}

function movementChangeScore(s, after, ctx) {
  const { economy, cards, routes } = ctx;
  let value = 0;
  for (const pid of [R, P]) {
    if (usesPhase40(s) && (s.participants[pid].diceBag !== after.participants[pid].diceBag ||
      (s.extraDieFor === pid) !== (after.extraDieFor === pid))) {
      const estimate = board => routeExpectation(board, pid, getParticipantStatuses(board.participants[pid]), cards, economy, 1);
      value += directionFor(pid) * (estimate(after) - estimate(s));
      continue;
    }
    const current = getParticipantStatuses(s.participants[pid]);
    const isMovement = status => statusDefinition(status.id)?.classification === 'movement';
    const oldMovement = current.filter(isMovement);
    const newMovement = getParticipantStatuses(after.participants[pid]).filter(isMovement);
    if (oldMovement.length === newMovement.length && oldMovement.every((status, index) => status === newMovement[index])) continue;
    const duration = [...oldMovement, ...newMovement].some(status => status.expiry?.kind === 'phase') ? 2 : 1;
    const otherStatuses = current.filter(status => !isMovement(status));
    function estimate(movement) {
      const statuses = [...otherStatuses, ...movement];
      const rolls = Array.from({ length: duration }, (_, offset) => {
        const active = statusesAtRoll(s, pid, statuses, offset);
        const { die, direction } = movementModifiers(s, pid, active);
        return [die.at(-1)?.id, direction.at(-1)?.id];
      });
      const key = JSON.stringify([pid, rolls]);
      if (!routes.has(key)) routes.set(key, routeExpectation(s, pid, statuses, cards, economy, duration));
      return routes.get(key);
    }
    value += (pid === R ? 1 : -W.rivalDenial) * (estimate(newMovement) - estimate(oldMovement));
  }
  return value;
}

function changedStopScore(s, after, ctx) {
  if (!Object.keys(s.territories).some(id => (s.territories[id].status?.id === 'snare') !== (after.territories[id].status?.id === 'snare'))) return 0;
  const { cards, economy } = ctx;
  const expectation = (state, pid) => routeExpectation(state, pid, getParticipantStatuses(state.participants[pid]), cards, economy, 1);
  return expectation(after, R) - expectation(s, R) - W.rivalDenial * (expectation(after, P) - expectation(s, P));
}

function transportationScore(s, after, resolution, ctx) {
  if (resolution.spell.skipRoll && after.matchResult?.winner === R) return victoryTarget(s);
  const { transport } = resolution.effectResult ?? {};
  const second = s.phase === PHASES.SECOND_SPELL || s.phase === PHASES.POST_MOVE;
  if (!transport || (!second && !resolution.movement)) return 0;
  const { cards, economy } = ctx;
  const afterEconomy = deriveEconomy(after);
  const enemy = transport.participant === P ? W.rivalDenial * (
    routeExpectation(s, P, getParticipantStatuses(s.participants[P]), cards, economy, 2) -
    routeExpectation(after, P, getParticipantStatuses(after.participants[P]), cards, afterEconomy, 2)) : 0;
  const exchange = transport.participant === R && MAP.spaces[transport.to].type === 'exchange' &&
    after.participants[R].crystals > W.reserve ? W.commandAccess : 0;
  if (second) {
    if (transport.participant === P) return enemy;
    const creditor = territoryOwner(after, transport.to);
    const toll = landingToll(after, R, transport.to, afterEconomy);
    const checkpoints = p => Number(p.checkpoints.A) + Number(p.checkpoints.B);
    return cashAfterToll(after, toll, afterEconomy, creditor) + exchange +
      W.checkpoint * (checkpoints(after.participants[R]) - checkpoints(s.participants[R]));
  }
  const arrived = routeScore(after, R, 0, cards, afterEconomy, { landingOnly: true }).score;
  const ordinary = routeExpectation(s, R, getParticipantStatuses(s.participants[R]), cards, economy, 1);
  return arrived - ordinary + enemy + exchange;
}

function vacantMovementValue(s, actor, spaceId, cards) {
  const landing = { ...s, ...projectedBoardPhase(s), activeParticipant: actor, boardActionUsed: false,
    commandSpaces: [spaceId], movement: null, quickAction: null };
  let best = 0;
  for (const { id: target, ok } of creatureMovementTargets(landing, actor, spaceId, cards)) {
    if (!ok || landing.territories[target].creature) continue;
    const quote = previewTerritoryCommand(landing, actor, { kind: 'move', spaceId, target }, cards);
    if (quote.ok) best = Math.max(best, quote.after.participants[actor].totalPower - quote.before.participants[actor].totalPower);
  }
  return best;
}

function spellScore(s, action, ctx) {
  const { economy, cards, baseline } = ctx, { quote: q } = action;
  if (q.spell.family) {
    if (q.target.transformationOutcomes) {
      const after = forkPublic(s);
      const resolution = commitSpell(after, R, action.instanceId, action.targetId, cards, undefined, {
        project: true, discardInstanceIds: action.discardInstanceIds,
        rng: () => { throw new Error('Rival projections cannot sample match randomness.'); },
      });
      if (!resolution.ok) return -Infinity;
      const cost = handChangeScore(s, after, cards, economy, economy, action.instanceId);
      return generalTransformedPosition(after, q.target.destination.id, q.target.transformationOutcomes, cards,
        (position, updated) => boardValue(position, updated, cards) + changedStopScore(s, position, ctx)) - baseline - W.cardUse + cost;
    }
    const outcomes = q.target.vacantSpaceIds ?? [undefined];
    return mean(outcomes.map(spaceId => directSpellScore(s, action, ctx, spaceId)));
  }
  const after = forkPublic(s);
  const resolution = commitSpell(after, R, action.instanceId, action.targetId, cards, undefined,
    { project: true, discardInstanceIds: action.discardInstanceIds });
  if (!resolution.ok) return -Infinity;
  let benefit = boardValue(after, deriveEconomy(after), cards) - baseline - W.cardUse;
  if (!q.negated && q.effect === 'shatter') {
    const denialValue = q.target.privateHand ? UNKNOWN_DRAW_VALUE : cardValue(s, P, q.target.instance, cards, economy);
    benefit += W.shatterDenial * denialValue;
  }
  if (!q.negated && (q.effect === 'bolt' || q.effect === 'destroy') && q.target.after === 0) {
    benefit += W.lostCreature * (q.target.controller === R ? -1 : W.rivalDenial);
  }
  return benefit + movementChangeScore(s, after, ctx) + changedStopScore(s, after, ctx) + transportationScore(s, after, resolution, ctx);
}

function handChangeScore(before, after, cards, oldEconomy, newEconomy, usedInstanceId) {
  let value = 0;
  for (const id of [R, P]) {
    const previous = before.participants[id].hand;
    const current = after.participants[id].hand;
    const direction = id === R ? 1 : -W.rivalDenial;
    const removed = previous.filter(copy => copy.instanceId !== usedInstanceId && !current.some(card => card.instanceId === copy.instanceId));
    const added = current.filter(copy => !previous.some(card => card.instanceId === copy.instanceId));
    value += direction * (added.reduce((sum, copy) => sum + cardValue(after, id, copy, cards, newEconomy), 0) -
      removed.reduce((sum, copy) => sum + cardValue(before, id, copy, cards, oldEconomy), 0));
  }
  return value;
}

function projectedDebtScore(outcomes, economy, includeCash = false) {
  if (!outcomes?.length) return 0;
  const assets = Object.fromEntries(Object.entries(economy.participants).map(([id, { ownedValue, shareValue }]) => [id, ownedValue + shareValue]));
  const projectedCash = Object.fromEntries(Object.keys(assets).map(id => [id, 0]));
  const bankrupt = new Set();
  let score = 0;
  for (const { obligation: { creditor, debtor }, paid, remaining } of outcomes) {
    const cash = Math.min(remaining, projectedCash[debtor]);
    projectedCash[debtor] -= cash;
    const assetsSold = Math.min(remaining - cash, assets[debtor]);
    assets[debtor] -= assetsSold;
    const projectedPayment = cash + assetsSold;
    const payment = projectedPayment + (includeCash ? paid : 0);
    score -= directionFor(debtor) * payment;
    if (creditor) {
      score += directionFor(creditor) * payment;
      projectedCash[creditor] += projectedPayment;
    }
    if (remaining > projectedPayment && !bankrupt.has(debtor)) {
      bankrupt.add(debtor);
      score -= directionFor(debtor) * W.bankruptcy;
    }
  }
  return score;
}

function unknownDrawValue(handSize, quantity, kind) {
  const space = Math.max(0, HAND_LIMIT - handSize);
  const overflow = Math.max(0, quantity - space);
  const drawValue = { creature: 41, item: 25, spell: 28 }[kind] ?? UNKNOWN_DRAW_VALUE;
  return drawValue * (quantity - overflow * .65);
}

const unknownDrawScore = (after, owner, quantity, kind) =>
  directionFor(owner) * unknownDrawValue(handSize(after.participants[owner]), quantity, kind);

function directSpellScore(state, action, ctx, projectSpaceId) {
  const { quote, discardInstanceIds, instanceId, targetId, choiceSelection } = action;
  const { economy, cards, baseline } = ctx;
  const after = forkPublic(state);
  const resolution = commitSpell(after, R, instanceId, targetId, cards, undefined, { project: true, projectSpaceId, discardInstanceIds,
    choiceSelection,
    rng: () => { throw new Error('Rival projections cannot sample match randomness.'); } });
  if (!resolution.ok) return -Infinity;
  const nextEconomy = deriveEconomy(after);
  const result = resolution.effectResult;
  const battle = result?.battle;
  const positionValue = battle ? equipmentPlan(after, battle, battle.invader.controller === R ? 'invader' : 'defender', cards).score :
    boardValue(after, nextEconomy, cards);
  let value = positionValue - baseline - W.cardUse + handChangeScore(state, after, cards, economy, nextEconomy, instanceId);
  if (quote.spell.family === 'structural' && quote.spell.returnsToDeck && !quote.negated) {
    // The returned card is known, but we can only estimate when it will be drawn.
    value += equipmentRecovery('deck') + cardValue(state, R, quote.instance, cards, economy) /
      (1 + (state.participants[R].drawCount ?? 0));
  }
  if (quote.spell.operation === 'checkpoint-pass' && !quote.negated) {
    const projected = forkPublic(state);
    projected.participants[R].checkpoints = after.participants[R].checkpoints;
    const statuses = getParticipantStatuses(state.participants[R]);
    value += routeExpectation(projected, R, statuses, cards, economy, 2) - routeExpectation(state, R, statuses, cards, economy, 2);
  }
  if (quote.spell.applyStatusId === 'long-march' && !quote.negated) {
    const { id: spaceId, controller } = quote.target;
    const access = forecastDestinations(after, controller).some(id => id === spaceId || [0, 6, 18].includes(id));
    const opportunity = vacantMovementValue(after, controller, spaceId, cards) - vacantMovementValue(state, controller, spaceId, cards);
    value += (controller === R ? 1 : -W.rivalDenial) * opportunity * (access ? 1 : W.secondRoll);
  }
  if (quote.spell.family === 'hand' && !quote.negated) {
    const owner = quote.target.controller ?? quote.target.destination.id;
    const direction = owner === R ? 1 : -W.rivalDenial;
    value += unknownDrawScore(after, owner, result.drawn, quote.target.kind) + direction * (result.created * W.cardUse - result.replaced * 11);
    if (result.renewed) value += direction * Math.min(3, Math.max(0, 6 - state.participants[owner].drawCount)) * 6;
    // More options improve the likely best choice. The estimate uses the public pile count.
    const selectionPremium = 4 * Math.max(0, (result.inspected ?? 0) - 1);
    if (quote.spell.action === 'inspect-take') value += result.drawn * selectionPremium;
    if (quote.spell.action === 'inspect-destroy') {
      value += result.pileDestroyed * W.rivalDenial * (UNKNOWN_DRAW_VALUE + selectionPremium);
    }
  }
  return value + projectedDebtScore(resolution.outcomes, nextEconomy) + movementChangeScore(state, after, ctx) +
    changedStopScore(state, after, ctx) + transportationScore(state, after, resolution, ctx);
}

function projectCombatHandEffects(state, committedEquipment, cards, economy) {
  const hands = new Map();
  let score = 0;
  const size = controller => hands.get(controller)?.count ?? handSize(state.participants[controller]) -
    Number(Boolean(committedEquipment[controller]));
  function knownHand(controller) {
    const used = committedEquipment[controller]?.instance.instanceId;
    const hand = hands.get(controller);
    const initial = hand?.redrawn ? [] : state.participants[controller].hand.filter(copy => copy.instanceId !== used);
    return [...initial, ...(hand?.added ?? [])].filter(copy => !hand?.removed?.has(copy.instanceId));
  }
  function freshValue(controller, instance, position = state, positionEconomy = economy(), returnedEquipment = null) {
    const participant = position.participants[controller];
    const hand = knownHand(controller);
    if (returnedEquipment) hand.push(returnedEquipment);
    const projected = { ...position, participants: { ...position.participants, [controller]: {
      ...participant, crystals: participant.crystals - (committedEquipment[controller]?.cost ?? 0), hand: [...hand, instance],
    } } };
    return cardValue(projected, controller, instance, cards, positionEconomy);
  }
  function apply({ controller, count, type, instance, cardId }) {
    if (!hands.has(controller)) {
      hands.set(controller, { count: size(controller), drawCount: state.participants[controller].drawCount ?? 0, drawn: 0, added: [] });
    }
    const hand = hands.get(controller);
    const direction = directionFor(controller);
    if (type === 'fresh-return') {
      if (hand.count >= HAND_LIMIT) return { to: 'spent' };
      const value = freshValue(controller, instance);
      score += direction * value;
      hand.count++;
      hand.added.push(instance);
      if (hand.value !== undefined) hand.value += value;
      return { to: 'hand' };
    }
    const valueOf = copy => cardValue(state, controller, copy, cards, economy());
    if (type === 'remove-matching-copies') {
      const handRemoved = knownHand(controller).filter(copy => copy.cardId === cardId).slice(0, hand.count);
      const lost = handRemoved.reduce((total, copy) => total + valueOf(copy), 0);
      hand.removed ??= new Set();
      for (const copy of handRemoved) hand.removed.add(copy.instanceId);
      hand.count -= handRemoved.length;
      score -= direction * lost;
      if (hand.value !== undefined) hand.value = Math.max(0, hand.value - lost);
      // The defeated creature's identity provides no information about unseen pile copies.
      return { handRemoved: Object.freeze(handRemoved), pileRemoved: 0 };
    }
    if (type === 'redraw-hand') {
      const discarded = knownHand(controller).slice(0, hand.count);
      const lost = hand.value ?? discarded.reduce((total, copy) => total + valueOf(copy), hand.drawn * UNKNOWN_DRAW_VALUE);
      const drawn = Math.min(count, hand.drawCount);
      score += direction * (unknownDrawValue(0, drawn) - lost);
      hand.redrawn = true;
      hand.added = [];
      hand.count = hand.drawn = drawn;
      hand.drawCount -= drawn;
      hand.value = drawn * UNKNOWN_DRAW_VALUE;
      return { discarded, drawn: [] };
    }
    const drawCount = combatDrawCount(type, count, hand.count, HAND_LIMIT);
    if (drawCount !== null) {
      const drawn = Math.min(drawCount, hand.drawCount);
      score += direction * unknownDrawValue(hand.count, drawn);
      hand.drawCount -= drawn;
      hand.count += drawn;
      hand.drawn += drawn;
      if (hand.value !== undefined) hand.value += drawn * UNKNOWN_DRAW_VALUE;
      return { count: drawn };
    }
    const destroyed = Math.min(count, hand.count);
    if (destroyed) {
      hand.value ??= knownHand(controller).reduce((total, copy) => total + valueOf(copy), hand.drawn * UNKNOWN_DRAW_VALUE);
      const lost = destroyed * hand.value / hand.count;
      score -= direction * lost;
      hand.value -= lost;
      hand.count -= destroyed;
    }
    return { count: destroyed };
  }
  return { apply, size, freshValue, get score() { return score; } };
}

/** Roll up chance and legal controller branches in event order on fresh scratch fights. */
export function forecastCombatChoiceValue(run, value) {
  const branchReached = Symbol('forecast branch');
  function visit(answers) {
    let branch;
    let index = 0;
    function answer(point) {
      if (index < answers.length) return answers[index++];
      branch = point;
      throw branchReached;
    }
    try {
      return value(run({ checkChance: percent => answer({ percent }),
        chooseCombatOption: decision => answer({ decision }),
        chooseRelocationSpace: destinations => answer({ destinations }) }));
    } catch (error) {
      if (error !== branchReached) throw error;
    }
    if (branch.decision) {
      const { controller, options } = branch.decision;
      const values = options.map(option => visit([...answers, option.id]));
      return controller === R ? Math.max(...values) : Math.min(...values);
    }
    if (branch.destinations) return mean(branch.destinations.map(spaceId => visit([...answers, spaceId])));
    const chance = branch.percent / 100;
    return (1 - chance) * visit([...answers, false]) + chance * visit([...answers, true]);
  }
  return visit([]);
}

function equipmentRecovery(destination, handSize) {
  if (destination === 'deck') return W.cardUse / 2;
  return destination === 'hand' && handSize < HAND_LIMIT ? W.cardUse : 0;
}

function transformedRetreatValue(state, battle, fight, committedEquipment, hands, cards, economy) {
  const { invader, defender } = fight;
  if (!invader.alive || !defender.alive || invader.revived || invader.instance.cardId === battle.invader.cardId) return 0;
  const { controller } = invader;
  const returnedEquipment = equipmentReturnDestination(invader) === 'hand' ? invader.equipment.instance : null;
  if (hands.size(controller) + Number(Boolean(returnedEquipment)) >= HAND_LIMIT) return 0;

  const participant = state.participants[controller];
  const spent = committedEquipment[controller];
  const hand = participant.hand.filter(copy => copy.instanceId !== spent?.instance.instanceId);
  if (returnedEquipment) hand.push(returnedEquipment);
  function value(copy) {
    const projected = { ...state, participants: { ...state.participants, [controller]: {
      ...participant, crystals: participant.crystals - (spent?.cost ?? 0), hand: [...hand, copy],
    } } };
    return cardValue(projected, controller, copy, cards, economy);
  }
  // The ordinary retreat credit is already counted. Price the identity that actually reaches hand.
  return directionFor(controller) * (value(invader.instance) - value(battle.invader.instance));
}

function freshRetreatValue({ after, economy }, { invader, defender }, hands, spellCombat) {
  if (!invader.alive || !defender.alive || !(spellCombat || invader.revived)) return 0;
  const { controller, instance } = invader;
  const returnedEquipment = equipmentReturnDestination(invader) === 'hand' ? invader.equipment.instance : null;
  return hands.size(controller) + Number(Boolean(returnedEquipment)) >= HAND_LIMIT ? 0 :
    directionFor(controller) * hands.freshValue(controller, instance, after, economy, returnedEquipment);
}

function transformedPositionValue(after, spaceId, fight, cards) {
  const tile = after.territories[spaceId];
  if (!tile.creature) return 0;
  const { instance, maxHealth } = tile.creature;
  const change = fight.events.find(event => event.type === 'permanent_transformation' && event.instanceId === instance.instanceId &&
    (event.phase === 'hit' || event.source?.kind === 'equipment'));
  if (!change) return 0;

  const { fromCardId, previousStats } = change;
  const lapRecovery = (cardId, maximum) => hasAbility(cardId, ABILITY.NO_LAP_RECOVERY) ? 0 : Math.floor(maximum / 5);
  let value = W.defenderHealth * (lapRecovery(instance.cardId, maxHealth) - lapRecovery(fromCardId, previousStats.maxHealth));
  if (hasAbility(fromCardId, ABILITY.DEFENSIVE) !== hasAbility(instance.cardId, ABILITY.DEFENSIVE)) {
    const previousCreature = { ...previousStats, instance: { ...instance, cardId: fromCardId } };
    const previousTile = { ...tile, creature: previousCreature };
    const previous = { ...after, territories: { ...after.territories, [spaceId]: previousTile } };
    const canMove = board => creatureMovementOptions(board, tile.owner, spaceId, cards).some(option => option.ok);
    value += W.commandAccess * (Number(canMove(after)) - Number(canMove(previous)));
  }
  return directionFor(tile.owner) * value;
}

// Build a matrix using only public legal replies. Redundant opposing copies are
// equivalent; our own exact instances are all checked. Cache shape by outcome
// and persistent Health, before charging the contemplated equipment.
function* preparedCombatOutcomes(battle, loadout) {
  for (const { beforeCombat, probability: formProbability } of combatFormOutcomes(battle, loadout)) {
    for (const { setupRolls, probability } of combatSetupOutcomes(battle, loadout, beforeCombat)) {
      yield { encounter: prepareCombat(battle, loadout, { setupRolls, beforeCombat }), probability: formProbability * probability };
    }
  }
}

export function equipmentPlan(s, battle, role, cards) {
  // A landing preview may already have applied known forms. General form forecasts begin at entry.
  if (battle.enteringBattle && (battle.unresolvedForms || [R, P].some(id => s.participants[id].hand.some(copy => copy.cardId === 'card_301')))) {
    battle = battle.enteringBattle;
  }
  // A projected matchup carries public creature IDs. Resolve forms with the public definition map.
  if (!battle.cardDefinitions) battle = Object.defineProperty({ ...battle }, 'cardDefinitions', { value: cards });
  const enemyRole = role === 'invader' ? 'defender' : 'invader';
  const own = loadouts(s.participants[R], battle[role], cards, false, s, enteringCombatStatus(battle, role));
  const replies = loadouts(s.participants[P], battle[enemyRole], cards, true, s, enteringCombatStatus(battle, enemyRole));
  const wallet = s.participants[R].crystals, shapes = new Map();
  const originalTile = s.territories[battle.spaceId];
  let baseEconomy;
  const economy = () => baseEconomy ??= deriveEconomy(s);
  let best;
  for (const equipment of own) {
    const cost = equipment?.cost ?? 0;
    const equipmentValue = equipment ? W.cardUse + (equipment.assist ? W.cardUse : 0) : 0;
    const values = replies.map(reply => {
      const loadout = { [role]: equipment, [enemyRole]: reply };
      const committedEquipment = { [R]: equipment, [P]: reply };
      function scoreFight({ hands, fight }) {
        const tile = combatTerritory(originalTile, fight, s);
        const granted = applyCombatShareGrants(s.participants, fight.shareGrants);
        let gains = granted;
        let marketAdjustments = s.marketAdjustments;
        if (fight.shareChanges) {
          const sharePosition = forkPublic({ ...s, participants: gains });
          for (const change of fight.shareChanges) applyCombatShareChange(sharePosition, change);
          gains = sharePosition.participants;
          marketAdjustments = sharePosition.marketAdjustments;
        }
        for (const { controller, amount } of fight.cashGains ?? []) {
          const recipient = gains[controller];
          gains = { ...gains, [controller]: { ...recipient, crystals: recipient.crystals + amount } };
        }
        const { crystals: rivalCash } = gains[R], { crystals: playerCash } = gains[P];
        const entry = !fight.defender.alive && landingCaptureEntryDefinition(battle, tile);
        const hasEntry = entry && (entryStatusFor(entry.id) || hasQuickAction(entry.id));
        const relocationShape = fight.relocations?.map(({ destinationId, controller, creature }) =>
          [destinationId, controller, creature.instance.cardId, creature.attack, creature.health, creature.maxHealth]);
        const key = `${tile.owner}/${tile.level}/${tile.creature?.instance.cardId}/${tile.creature?.health}/${tile.creature?.maxHealth}/${tile.creature?.attack}/` +
          `${tile.status?.id}/${tile.status?.appliedBy}/${rivalCash}/${playerCash}` +
          (fight.shareGrants || fight.shareChanges ? `/${JSON.stringify([gains[R].shares, gains[P].shares, marketAdjustments])}` : '') +
          (relocationShape ? `/${JSON.stringify(relocationShape)}` : '') +
          (hasEntry ? `/${equipment?.instance.instanceId}/${reply?.instance.instanceId}` : '');
        if (!shapes.has(key)) {
          const after = { ...s, marketAdjustments, territories: { ...s.territories, [battle.spaceId]: tile }, participants: gains };
          after.territories = combatRelocationTerritories(after, fight);
          if (hasEntry) {
            const controller = fight.invader.controller;
            Object.assign(after, { log: [], phase: PHASES.LANDING, activeParticipant: controller, movement: null,
              boardActionUsed: true, combatResult: false, equipmentDecision: null, quickAction: null,
              participants: Object.fromEntries([R, P].map(pid => {
                const used = committedEquipment[pid];
                const participant = gains[pid];
                return [pid, used ? { ...participant, crystals: participant.crystals - used.cost,
                  hand: participant.hand.filter(copy => copy.instanceId !== used.instance.instanceId) } : participant];
              })) });
            resolveNormalEntry(after, controller, battle.spaceId, entry);
          }
          const econ = deriveEconomy(after);
          // Equipment is charged separately from the final position and combat gains.
          const priced = hasEntry ? { ...after, participants: gains } : after;
          const pricedEconomy = hasEntry ? deriveEconomy(priced) : econ;
          let dividendChange = 0;
          if (fight.shareChanges) {
            const withoutChange = { ...priced, marketAdjustments: s.marketAdjustments, participants: granted };
            dividendChange = combatDividendValue(priced, pricedEconomy.market) - combatDividendValue(withoutChange, deriveShareMarket(withoutChange));
          }
          shapes.set(key, { value: boardValue(priced, pricedEconomy, cards) + quickFollowUpValue(after, econ, cards) + dividendChange, economy: econ, after,
            toll: battle.kind === INVASION.LANDING && fight.defender.alive ? landingToll(after, fight.invader.controller, battle.spaceId, econ) : 0 });
        }
        const shape = shapes.get(key);
        const tracksConfirmedLoss = fight.replacements?.length || fight.invader.escaped || fight.defender.escaped;
        const loss = tracksConfirmedLoss ? fight.defeats.reduce((cost, death) =>
          cost + directionFor(death.controller ?? fight[death.role].controller) * W.lostCreature, 0) :
          Number(!fight[role].alive) * W.lostCreature - Number(!fight[enemyRole].alive) * W.lostCreature * W.rivalDenial;
        const retreat = role === 'invader' && fight.invader.alive && fight.defender.alive && !fight.invader.revived;
        const destination = equipmentReturnDestination(fight[role]);
        const recoveredEquipment = equipmentRecovery(destination, hands.size(R));
        const returnedItem = recoveredEquipment > 0 && destination === 'hand';
        const recovery = !battle.spellCombat && retreat && hands.size(R) + Number(returnedItem) < HAND_LIMIT ? W.cardUse : 0;
        const transformedRecovery = battle.spellCombat ? 0 :
          transformedRetreatValue(shape.after, battle, fight, committedEquipment, hands, cards, shape.economy);
        const freshRecovery = freshRetreatValue(shape, fight, hands, battle.spellCombat);
        const transformedPosition = transformedPositionValue(shape.after, battle.spaceId, fight, cards);
        const itemRecovery = recoveredEquipment - W.rivalDenial * equipmentRecovery(equipmentReturnDestination(fight[enemyRole]), hands.size(P));
        const rivalFunded = rivalCash - cost;
        const equipmentCost = cost * (1 + W.cashUse) - liquidity(rivalFunded) + liquidity(rivalCash) + equipmentValue;
        const originalRule = creatureRuleGates(originalTile.creature?.instance.cardId);
        const finalRule = creatureRuleGates(tile.creature?.instance.cardId);
        const changedLandingToll = battle.kind === INVASION.LANDING && (fight.defender.revived ||
          fight.relocations?.some(({ role }) => role === 'defender') ||
          Boolean(originalRule?.doesNotClaimTolls) !== Boolean(finalRule?.doesNotClaimTolls));
        let settlementEffect = 0;
        if (fight.obligations?.length) {
          const afterPayments = forkPublic({ ...s, marketAdjustments, participants: gains, territories: shape.after.territories });
          afterPayments.participants[R].crystals = rivalFunded;
          afterPayments.participants[P].crystals = playerCash - (reply?.cost ?? 0);
          const toll = shape.toll ? [{ kind: 'toll', debtor: battle.invader.controller, creditor: battle.defender.controller, amount: shape.toll }] : [];
          const { outcomes } = projectObligations(afterPayments, [...fight.obligations, ...toll]);
          settlementEffect = projectedDebtScore(outcomes, shape.economy, true);
          const afterWallet = afterPayments.participants[R].crystals;
          settlementEffect += liquidity(afterWallet) - liquidity(rivalFunded) + W.cashUse * (afterWallet - rivalFunded);
          if (role === 'defender' && (toll.length || changedLandingToll)) {
            const previous = landingToll(s, P, battle.spaceId, economy());
            const funded = { ...s, participants: { ...gains, [P]: { ...gains[P], crystals: playerCash - (reply?.cost ?? 0) } } };
            settlementEffect -= cashAfterToll(funded, previous, economy(), R, P);
          }
        } else if (role === 'invader' && shape.toll) {
          const funded = cost || rivalCash !== wallet ? { ...s, participants: { ...gains, [R]: { ...gains[R], crystals: rivalFunded } } } : s;
          settlementEffect = cashAfterToll(funded, shape.toll, shape.economy, battle.defender.controller);
        } else if (role === 'defender' && (changedLandingToll || (battle.kind === INVASION.LANDING && fight.defender.alive &&
          (tile.level !== originalTile.level || tile.status?.id !== originalTile.status?.id)))) {
          // Board value already prices the territory's ordinary income. Add the change to this landing payment.
          const previous = landingToll(s, P, battle.spaceId, economy());
          const funded = { ...s, participants: { ...gains, [P]: { ...gains[P], crystals: playerCash - (reply?.cost ?? 0) } } };
          settlementEffect = cashAfterToll(funded, shape.toll, shape.economy, R, P) - cashAfterToll(funded, previous, economy(), R, P);
        }
        return shape.value - loss + recovery + transformedRecovery + freshRecovery + transformedPosition + itemRecovery + hands.score +
          settlementEffect - equipmentCost;
      }
      let expected = 0;
      const controllerChoiceReached = Symbol('forecast requires a controller choice');
      // Treat setup rolls as chance outcomes within each opponent equipment choice.
      // The existing cautious reply weighting applies to the equipment choices.
      for (const { encounter, probability: setupProbability } of preparedCombatOutcomes(battle, loadout)) {
        const run = ({ checkChance, chooseCombatOption, chooseRelocationSpace }) => {
          const hands = projectCombatHandEffects(s, committedEquipment, cards, economy);
          const fight = resolveCombat(encounter, { shareState: s, applyHandEffect: hands.apply, checkChance, chooseCombatOption,
            chooseRelocationSpace,
            rng: () => { throw new Error('Rival combat forecasts cannot sample match randomness.'); } });
          return { hands, fight };
        };
        let forecasts;
        try {
          forecasts = Array.from(combatChanceOutcomes(checkChance => run({ checkChance,
            chooseCombatOption: () => { throw controllerChoiceReached; },
            chooseRelocationSpace: () => { throw controllerChoiceReached; } })));
        } catch (error) {
          if (error !== controllerChoiceReached) throw error;
          expected += setupProbability * forecastCombatChoiceValue(run, scoreFight);
          continue;
        }
        for (const { result, probability } of forecasts) {
          expected += (setupProbability * probability) * scoreFight(result);
        }
      }
      return expected;
    });
    const score = mean(values) * (1 - W.battleWorst) + Math.min(...values) * W.battleWorst;
    if (!best || score > best.score) best = { instanceId: equipment?.instance.instanceId ?? null, equipment, score };
  }
  return best;
}

function dividendEdge(s, market) {
  return qualifyingShareDividend(s, R, market) - W.rivalDenial * qualifyingShareDividend(s, P, market);
}
function combatDividendValue(state, market) {
  const { A, B } = state.participants[R].checkpoints;
  const weight = W.dividend * (A || B ? 1 : W.earlyDividend);
  return dividendEdge(state, market) * weight;
}

/** The revealed position and legal event quote are sufficient to score a live choice. */
export function pickRivalCombatChoice(state, decision, cards) {
  if (decision?.controller !== R) return undefined;
  const obligations = [...(state.pendingObligations ?? []), ...(decision.obligations ?? [])];
  const options = new Map(decision.options.map(option => [option.element, option]));
  let best;
  // Equal strategic values retain the canonical Fire, Water, Earth, Air order.
  for (const element of SHARE_ELEMENTS) {
    const option = options.get(element);
    if (!option) continue;
    const after = forkPublic(state);
    const tile = after.territories[decision.spaceId];
    if (tile && decision.level !== undefined) tile.level = decision.level;
    applyCombatShareChange(after, combatShareChangeForOption(decision, option));
    const economy = deriveEconomy(after);
    const positionValue = boardValue(after, economy, cards) + combatDividendValue(after, economy.market);
    const { outcomes } = projectObligations(after, obligations);
    const value = positionValue + projectedDebtScore(outcomes, economy, true);
    if (!best || value > best.value + 1e-8) best = { id: option.id, value };
  }
  return best?.id;
}

function exchangeScore(s, q, ctx) {
  const r = s.participants[R];
  const after = { ...s, participants: { ...s.participants, [R]: { ...r, shares: { ...r.shares, [q.element]: q.quantityAfter } } } };
  const weight = W.dividend * (r.checkpoints.A || r.checkpoints.B ? 1 : W.earlyDividend);
  const security = wallet => -W.exchangeReserve * Math.max(0, ctx.reserve - wallet);
  // Shares are worth their quote in Power, but cash can deploy or pay tolls.
  return (dividendEdge(after, ctx.economy.market) - dividendEdge(s, ctx.economy.market)) * weight +
    security(q.walletAfter) - security(r.crystals) + (q.walletAfter - r.crystals) * W.illiquidity;
}
function debtScore(s, q, ctx) {
  const r = s.participants[R];
  const after = forkPublic(s);
  let assetLoss = 0;
  if (q.kind === 'sell') after.participants[R].shares[q.element] = q.quantityAfter;
  else {
    const tile = after.territories[q.spaceId];
    assetLoss = W.lostCreature + W.futureLapLand + ctx.economy.territories[q.spaceId].toll * W.tollReturn + q.collateralLoss;
    Object.assign(tile, { owner: null, creature: null, level: CONFIG.territoryStartLevel });
    delete tile.status;
  }
  const nextEconomy = deriveEconomy(after);
  const { ownedValue, shareValue } = nextEconomy.participants[R];
  const uncovered = Math.max(0, q.remaining - shareValue);
  const cannotCover = uncovered > ownedValue; // Even all assets at current quotes could not settle it.
  let waitingScore = 0;
  if (s.pendingObligations?.length) {
    const { creditor } = q.obligation;
    after.participants[R].crystals = q.bankrupt ? CONFIG.startingCrystals : q.excess;
    if (creditor) after.participants[creditor].crystals += q.payment;
    const unsettled = q.remaining && !q.bankrupt ? [{ ...q.obligation, amount: q.remaining, remaining: q.remaining, paid: 0 }] : [];
    const { outcomes } = projectObligations(after, [...unsettled, ...s.pendingObligations]);
    waitingScore = projectedDebtScore(outcomes, nextEconomy, true);
  }
  return -assetLoss + W.dividend * (dividendEdge(after, nextEconomy.market) - dividendEdge(s, ctx.economy.market)) -
    uncovered * W.debtShortfall - (q.remaining - uncovered) * W.coveredDebt - (cannotCover || q.bankrupt ? W.bankruptcy : 0) +
    Math.min(q.excess, W.reserve - Math.min(W.reserve, r.crystals)) * W.cashUse + waitingScore;
}

function generalTransformedPosition(after, spaceId, outcomes, cards, scorePosition) {
  const tile = after.territories[spaceId];
  const creature = tile.creature;
  // Costs and clearance were projected once. Each possible result starts from the same public resident.
  return mean(outcomes.map(id => {
    tile.creature = { ...creature };
    transformBoardCreature(after, spaceId, cards[id]);
    return scorePosition(after, deriveEconomy(after));
  }));
}

function evolutionPositionValue(state, action, actor, cards, scorePosition) {
  const outcomes = action.quote?.target?.transformationOutcomes ?? [undefined];
  const { spaceId } = action.command;
  if (action.quote?.target?.generalRandom) {
    const after = forkPublic(state);
    const applied = executeTerritoryCommand(after, actor, action.command, cards, { project: true });
    if (!applied.ok) return -Infinity;
    return generalTransformedPosition(after, spaceId, outcomes, cards, scorePosition);
  }
  return mean(outcomes.map(projectResultCardId => {
    const after = forkPublic(state);
    const applied = executeTerritoryCommand(after, actor, action.command, cards, { project: true, projectResultCardId });
    if (!applied.ok) return -Infinity;
    const next = scorePosition(after, deriveEconomy(after));
    if (!projectResultCardId) return next;
    const territory = after.territories[spaceId];
    const fighter = { cardId: projectResultCardId, combatStatus: territory.status,
      combatEffectsDisabled: Boolean(combatSuppressionSource({ invader: {}, defender: { combatStatus: territory.status } })) };
    const scroll = hasAbility(projectResultCardId, ABILITY.INTRINSIC_SCROLL) && !combatEffectSuppressed(fighter, 'creature');
    // Estimate a later legal use using the ordinary cost, affinity and target gates on the scratch board.
    const future = { ...after, boardActionUsed: false, quickAction: null, commandSpaces: [spaceId] };
    const threats = activatedAbilityOptions(future, actor, spaceId, cards).filter(target => target.controller !== actor && !target.negated);
    const damage = Math.max(0, ...threats.flatMap(target => target.changes.map(({ before, after }) => before.health - after.health)));
    return next + directionFor(actor) * (scroll ? W.abilityGuard : damage * W.defenderHealth * W.secondRoll);
  }));
}

function score(s, a, ctx) {
  const { economy, baseline, cards, discardValue } = ctx;
  switch (a.type) {
    case 'pass': return 0;
    case 'discard': return -cardValue(s, R, a, cards, economy);
    case 'direction': return routeScore(s, R, a.value, cards, economy, { direction: a.direction, committedRoll: true }).score;
    case 'spell': return spellScore(s, a, ctx);
    case 'toll': return cashAfterToll(s, a.toll, economy, s.territories[s.lastLanding?.spaceId]?.owner);
    case 'invade': {
      const after = forkPublic(s), r = after.participants[R];
      const removed = new Set([a.instanceId, ...(a.discardInstanceIds ?? [])]);
      r.crystals -= a.battle.cost;
      r.hand = r.hand.filter(copy => !removed.has(copy.instanceId));
      return equipmentPlan(after, a.battle, 'invader', cards).score - baseline - W.cardUse -
        discardCost(s.participants[R].hand, a.discardInstanceIds, discardValue);
    }
    case 'summon':
    case 'command': {
      if (a.quote?.target?.transformationOutcomes) {
        return evolutionPositionValue(s, a, R, cards, (after, updated) => {
          return boardValue(after, updated, cards) + handChangeScore(s, after, cards, economy, updated) + changedStopScore(s, after, ctx);
        }) - baseline - W.commandFriction;
      }
      const after = forkPublic(s);
      const applied = a.type === 'summon' ? summonCreature(after, R, a.instanceId, cards, a.discardInstanceIds) :
        executeTerritoryCommand(after, R, a.command, cards, { project: true });
      if (!applied.ok) return -Infinity;
      const battle = a.quote?.battle;
      const updated = a.quote?.after ?? deriveEconomy(after);
      let value = battle ? equipmentPlan(after, battle, 'invader', cards).score : boardValue(after, updated, cards);
      if (after.quickAction?.actor === R) value += quickFollowUpValue(after, updated, cards);
      if (a.command?.kind === 'activate') {
        value += handChangeScore(s, after, cards, economy, updated) + movementChangeScore(s, after, ctx) + changedStopScore(s, after, ctx);
        if (applied.effectResult?.drawn) value += unknownDrawScore(after, applied.target.controller ?? R, applied.effectResult.drawn);
        if (applied.effectResult?.created) {
          const card = { cardId: applied.effectResult.createdCardId ?? activatedAbility(applied.sourceCardId).createdCardId };
          after.participants[R].hand.push(card);
          value += cardValue(after, R, card, cards, updated);
        }
        value += projectedDebtScore(applied.outcomes, updated);
      }
      if (a.type === 'summon' || a.command?.kind === 'exchange') value += changedStopScore(s, after, ctx);
      return value - baseline - (a.type === 'summon' ? W.cardUse : W.commandFriction) -
        discardCost(s.participants[R].hand, a.discardInstanceIds ?? a.command?.discardInstanceIds, discardValue);
    }
    case 'exchange': return exchangeScore(s, a.quote, ctx);
    case 'debt': return debtScore(s, a.quote, ctx);
    default: return -Infinity;
  }
}

function discardCost(hand, instanceIds, discardValue) {
  if (!instanceIds?.length) return 0;
  return hand.reduce((sum, copy) => sum + (instanceIds.includes(copy.instanceId) ? discardValue(copy) : 0), 0);
}

function quickFollowUpValue(state, economy, cards) {
  const actor = state.quickAction?.actor;
  if (!actor) return 0;
  const baseline = boardValue(state, economy, cards);
  if (actor === P) {
    let worst = 0;
    for (const action of commandCandidates(state, P, cards, undefined, true)) {
      const { command, quote } = action;
      if (quote.target?.transformationOutcomes) {
        const next = evolutionPositionValue(state, action, P, cards, (after, updated) => boardValue(after, updated, cards));
        worst = Math.min(worst, next - baseline);
        continue;
      }
      const after = forkPublic(state);
      if (!executeTerritoryCommand(after, P, command, cards, { project: true }).ok) continue;
      const next = quote.battle ? equipmentPlan(after, quote.battle, 'defender', cards).score : boardValue(after, quote.after, cards);
      worst = Math.min(worst, next - baseline);
    }
    return worst;
  }
  const ctx = { cards, economy, baseline, routes: new Map(),
    discardValue: copy => cardValue(state, R, copy, cards, economy) };
  let best = 0;
  for (const action of candidates(state, 'quick', cards, ctx)) best = Math.max(best, score(state, action, ctx));
  return best;
}

function preferredCandidate(candidate, best) {
  if (!best || candidate.score > best.score + 1e-8) return true;
  const reference = candidate.quote?.target?.reference;
  const bestReference = best.quote?.target?.reference;
  return Boolean(reference && bestReference && candidate.command && best.command &&
    candidate.command.spaceId === best.command.spaceId && Math.abs(candidate.score - best.score) <= 1e-8 &&
    reference.spaceId < bestReference.spaceId);
}

function projectPostMovementAction(s, action, cards) {
  const { quote } = action;
  if (quote.target?.transformationOutcomes || quote.target?.vacantSpaceIds || quote.battle ||
    quote.effect === 'transport' || quote.spell?.family === 'hand') return;
  const after = forkPublic(s);
  const options = { project: true, rng: () => { throw new Error('Rival projections cannot sample match randomness.'); } };
  const applied = action.type === 'spell' ? commitSpell(after, R, action.instanceId, action.targetId, cards, undefined, {
    ...options, discardInstanceIds: action.discardInstanceIds, choiceSelection: action.choiceSelection,
  }) : action.type === 'summon' ? summonCreature(after, R, action.instanceId, cards, action.discardInstanceIds) :
    executeTerritoryCommand(after, R, action.command, cards, options);
  if (applied.ok && after.phase === PHASES.POST_MOVE && !after.quickAction && !after.matchResult && !applied.unpaid?.length &&
    !applied.battle && !applied.effectResult?.battle && !applied.effectResult?.drawn && !applied.effectResult?.created) return after;
}

// The iterator lets the session yield between candidate scores. Only the best
// immediate candidate of each category can lead to one public continuation.
export function* evaluateRival(s, kind, cards = {}, filter = () => true) {
  if (kind === 'equipment') {
    const decision = s.equipmentDecision;
    return decision?.actor === R ? equipmentPlan(s, decision.battle, decision.role, cards) : undefined;
  }
  const economy = deriveEconomy(s);
  const r = s.participants[R];
  const end = s.movement?.path.at(-1) ?? r.position;
  const toll = id => landingToll(s, R, id, economy);
  const future = forecastDestinations(s, R, end).map(toll);
  const ctx = { cards, economy, baseline: boardValue(s, economy, cards), routes: new Map(),
    discardValue: copy => cardValue(s, R, copy, cards, economy),
    reserve: W.reserve + Math.max(toll(end), mean(future)) };
  let best, bestBoard, bestSpell;
  const compareOrders = kind === 'post-movement' && !s.boardActionUsed && canUseSpellPhase(s, R);
  for (const a of candidates(s, kind, cards, ctx)) {
    if (filter(a)) {
      const candidate = { ...a, score: score(s, a, ctx) };
      if (preferredCandidate(candidate, best)) best = candidate;
      if (compareOrders && candidate.type !== 'pass' && Number.isFinite(candidate.score)) {
        if (candidate.type === 'spell' && preferredCandidate(candidate, bestSpell)) bestSpell = candidate;
        if (candidate.type !== 'spell' && preferredCandidate(candidate, bestBoard)) bestBoard = candidate;
      }
    }
    yield;
  }
  if (compareOrders) {
    let bestTotal = best?.score ?? 0;
    for (const [start, nextKind] of [[bestBoard, 'spell'], [bestSpell, 'board']]) {
      if (!start) continue;
      const after = projectPostMovementAction(s, start, cards);
      if (!after) continue;
      const followUp = yield* evaluateRival(after, nextKind, cards);
      const total = start.score + Math.max(0, followUp?.score ?? 0);
      if (total > bestTotal + 1e-8) {
        bestTotal = total;
        best = start;
      }
    }
  }
  return best;
}

export function pickRival(s, kind, cards, filter) {
  const search = evaluateRival(s, kind, cards, filter);
  let step;
  do { step = search.next(); } while (!step.done);
  return step.value;
}
