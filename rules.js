// Authoritative rules layer. Every action validates legality and returns { ok, reason?, ... }.
import { MAP, SPACE_TYPES, CONFIG, nextSpaceId } from './config.js';
import { buildDrawPile, startingDecks } from './opening-deal.js';
import { CHAIN_ELEMENTS, deriveEconomy, landingToll, ownedTerrainCount, ownedTerritoryCount, territoryOwner } from './economy.js';
import { deriveShareMarket, qualifyingShareDividend, quoteShareTrade, shareValue } from './shares.js';
import { ABILITY, INVASION, getCreatureAbility, hasAbility, creatureNeighbors, describeLandingCombat, describeMovementCombat,
  prepareCombat, resolveCombat, settleCombat, recordBattle, combatEffectText, sampleCombatSetup, LIVING_FLAME_ACTIVATION_COST } from './combat.js';
import { checkEquipment } from './equipment.js';
import { quoteCardUseRequirements } from './card-use-requirements.js';
import { movementRule, makeMovementStatus, statusDeadline } from './movement-status.js';
import { applyStatus, clearStatus, consumeStatus, expirePhaseStatuses, finishStatusTurn, statusDefinition } from './shared-status.js';
import { DIRECT_SPELL_FAMILIES, spellCanTargetAffinity, spellEffect, spellTargetLabel } from './spell-effects.js';
import { checkStatusTarget, negateGuardedEffect, spellGuardReason, territoryProtectionReason } from './status-protections.js';
import { addFreshHandCard, discardHandCard, returnToHand } from './direct-hand-effects.js';
import { destroyBoardCreature } from './destruction.js';
import { applyBankCredit, applyBonusShare, applyTurnStatusPayment, creatureCardUseReason, hasRemoteCommand, invasionBlockReason,
  territoryLevelChangeReason, tollShareCredit } from './status-rule-gates.js';

export { ownedTerritoryCount, creatureNeighbors };
export const HAND_LIMIT = 6;
let nextLandingId = 0;
// Only the rules coordinator can read sealed choices. Public state carries the matchup and current role, not their commitments.
const sealedEquipment = new WeakMap();

function vacateTerritory(state, spaceId) {
  const tile = state.territories[spaceId];
  clearStatus(state, 'territory', spaceId, 'when the territory became vacant');
  Object.assign(tile, { owner: null, creature: null, level: CONFIG.territoryStartLevel });
  state.commandSpaces = state.commandSpaces.filter(id => id !== spaceId);
}

/** Base payment for completed lap number k (1-based). */
export function lapPayment(k, ownedTerritoryCount, dividend = 0) {
  return baseBonus(k) + CONFIG.perTerritoryLapBonus * ownedTerritoryCount + dividend;
}

function baseBonus(k) {
  return CONFIG.lapBaseIncome + CONFIG.lapIncrement * (k - 1);
}

/** Processes route income on entry, including pass-through; tolls are landing-only. */
export function processArrival(state, pid, spaceId, { forcedRelocation = false } = {}) {
  if (state.matchResult) return;
  const p = state.participants[pid];
  const type = MAP.spaces[spaceId].type;
  if (forcedRelocation) {
    if (type === 'base') consumeStatus(state, 'player', pid, 'until-base', 'at Base');
    return;
  }
  if (type === 'checkpointA' || type === 'checkpointB') {
    const key = type === 'checkpointA' ? 'A' : 'B';
    if (!p.checkpoints[key]) {
      p.checkpoints[key] = true;
      p.crystals += CONFIG.checkpointIncome;
      log(state, `${p.name} reached Checkpoint ${key}: +${CONFIG.checkpointIncome} crystals (wallet ${p.crystals}).`, 'income');
    }
  } else if (type === 'base') {
    if (p.checkpoints.A && p.checkpoints.B) {
      p.lapsCompleted++;
      const dividend = qualifyingShareDividend(state, pid);
      const normalPay = lapPayment(p.lapsCompleted, ownedTerritoryCount(state, pid), dividend);
      const boosted = p.status?.id === 'lap-boost';
      const pay = boosted ? Math.floor(normalPay * 1.5) : normalPay;
      p.crystals += pay;
      let restored = 0;
      let healed = 0;
      let grew = 0;
      for (const [id, tile] of Object.entries(state.territories)) {
        if (territoryOwner(state, id) !== pid) continue;
        const creature = tile.creature;
        const { cardId } = creature.instance;
        if (!hasAbility(cardId, ABILITY.NO_LAP_RECOVERY)) {
          const before = creature.health;
          creature.health = Math.min(creature.maxHealth, before + Math.floor(creature.maxHealth * 20 / 100));
          if (creature.health > before) { healed++; restored += creature.health - before; }
        }
        const growth = getCreatureAbility(cardId, ABILITY.LAP_ATTACK_GROWTH);
        if (growth && creature.attack < growth.max) {
          creature.attack = Math.min(growth.max, creature.attack + growth.amount);
          grew++;
        }
      }
      p.checkpoints.A = false;
      p.checkpoints.B = false;
      log(state, `${p.name} completed lap ${p.lapsCompleted} at Base: +${pay} crystals (wallet ${p.crystals}). Markers cleared.${dividend ? ` Includes ${dividend} C in share dividends.` : ''}${boosted ? ' Lap Boost applied.' : ''}`, 'income');
      applyBonusShare(state, pid, baseBonus(p.lapsCompleted));
      if (healed) log(state, `${p.name} restored ${restored} Health across ${healed} deployed creature(s).`, 'heal');
      if (grew) log(state, `${p.name} increased permanent Attack on ${grew} deployed creature(s) after the lap.`, 'income');
    } else {
      log(state, `${p.name} passed Base without both checkpoints: no payment.`, 'route');
    }
    consumeStatus(state, 'player', pid, 'until-base', 'at Base');
  }
}

export const PHASES = {
  FINISHED: 'Match finished',
  START: 'Start',
  DRAW: 'Draw',
  SPELL: 'Spell',
  MOVE: 'Move',
  LANDING: 'Landing and board action',
  LANDING_DECISION: 'Enemy landing',
  EQUIPMENT: 'Equipment selection',
  COMBAT: 'Combat',
  PENDING_DEBT: 'Liquidation',
  END: 'End',
};

// The phase boundary is the status clock, including Start/Draw/End even
// when they advance synchronously. Returning from a decision is not re-entry.
function enterPhase(state, phase) {
  expirePhaseStatuses(state, phase);
  state.phase = phase;
}

/** Quote the toll once from the board at this landing, before any transfer. */
function createTollObligation(state, { id, visitor, spaceId }) {
  const creditor = territoryOwner(state, spaceId);
  if (!creditor || creditor === visitor) return null;
  const amount = landingToll(state, visitor, spaceId);
  return Object.freeze({ id: `toll-${id}`, landingId: id, debtor: visitor, creditor, spaceId, amount,
    paid: 0, remaining: amount, status: 'pending', resumePhase: state.phase });
}

function settleDebtCash(state, drawOptions, deferRoundLimit = false) {
  const debt = state.tollObligation;
  const { debtor, creditor, spaceId, amount, resumePhase } = debt;
  const payer = state.participants[debtor];
  const recipient = state.participants[creditor];
  const spellDebt = debt.kind === 'spell';
  const payment = Math.min(payer.crystals, debt.remaining);
  payer.crystals -= payment;
  if (recipient) recipient.crystals += payment;
  const remaining = debt.remaining - payment;
  const paid = debt.paid + payment;
  state.tollObligation = Object.freeze({ ...debt, paid, remaining, status: remaining ? 'pending' : 'paid' });
  if (spellDebt && payment) {
    log(state, `${payer.name} paid ${payment} C ${recipient ? `to ${recipient.name}` : 'to the bank'} for ${debt.sourceName}${remaining ? ` (${remaining} C still owed)` : ''}.`, 'debt');
  } else if (payment && (remaining || debt.paid)) {
    log(state, `${payer.name} paid ${recipient.name} ${payment} crystals toward the toll at space ${spaceId} (${remaining} still owed).`, 'debt');
  }
  if (!remaining) {
    state.phase = resumePhase;
    if (spellDebt) return { blocked: false, turnEnded: false };
    const summary = !amount ? `${payer.name} owed no toll at space ${spaceId}.` : debt.paid ?
      `${payer.name} settled the toll to ${recipient.name} at space ${spaceId} (${amount} crystals paid in total).` :
      `${payer.name} paid ${recipient.name} ${amount} crystals in toll at space ${spaceId} (${state.territories[spaceId].element}).`;
    log(state, summary, 'toll');
    const credit = tollShareCredit(state, creditor, paid);
    if (credit) applyBankCredit(state, credit.recipient, credit.amount, 'Toll Share');
    return { blocked: false, turnEnded: false };
  }
  if (ownedTerritoryCount(state, debtor) || hasShares(payer)) {
    if (state.phase !== PHASES.PENDING_DEBT) log(state, `${payer.name} must sell shares or release territory to cover the remaining ${remaining} crystals.`, 'debt');
    state.phase = PHASES.PENDING_DEBT;
    return { blocked: true, turnEnded: false };
  }

  // Wallet, shares and land are exhausted. Relocate directly; this is not arrival.
  const credit = spellDebt ? null : tollShareCredit(state, creditor, paid);
  state.tollObligation = null;
  state.phase = resumePhase;
  payer.crystals = CONFIG.startingCrystals;
  payer.position = 0;
  payer.direction = 'clockwise';
  payer.checkpoints.A = false;
  payer.checkpoints.B = false;
  clearStatus(state, 'player', debtor, 'by bankruptcy');
  log(state, spellDebt ? `${payer.name} went bankrupt after ${debt.sourceName}. The bank forgave ${remaining} C.` :
    `${payer.name} went bankrupt at space ${spaceId}. ${recipient.name} keeps ${paid} crystals; the bank forgave ${remaining}.`, 'bankruptcy');
  log(state, `${payer.name} recovered at Base with ${CONFIG.startingCrystals} crystals from the bank.`, 'bankruptcy');
  if (credit) applyBankCredit(state, credit.recipient, credit.amount, 'Toll Share');
  const turnEnded = state.activeParticipant === debtor;
  // At the cap, preserve the final combat result for acknowledgment before closing the match.
  const finishFinalTurn = turnEnded && deferRoundLimit && isFinalTurn(state);
  if (turnEnded && !finishFinalTurn && !spellDebt) advanceTurn(state, debtor, drawOptions);
  return { blocked: false, turnEnded, bankruptcy: Object.freeze({ paid, forgiven: remaining }),
    ...(finishFinalTurn ? { finishFinalTurn: true } : {}) };
}

function settleSpellDebtQueue(state, options, existing = false) {
  const queue = state.spellDebtQueue;
  if (existing) {
    const result = settleDebtCash(state, options);
    if (result.blocked) return result;
    if (result.turnEnded) queue.activeBankrupt = true;
  }
  while (queue.next < queue.losses.length) {
    const { debtor, amount, creditor } = queue.losses[queue.next++];
    state.tollObligation = Object.freeze({ kind: 'spell', sourceName: queue.sourceName, debtor, creditor, amount,
      remaining: amount, paid: 0, status: 'pending', resumePhase: queue.resumePhase });
    const result = settleDebtCash(state, options);
    if (result.blocked) return result;
    if (result.turnEnded) queue.activeBankrupt = true;
  }
  state.spellDebtQueue = null;
  state.tollObligation = null;
  if (queue.activeBankrupt) advanceTurn(state, state.activeParticipant, options);
  return { blocked: false, turnEnded: queue.activeBankrupt };
}

function settleDirectSpellLosses(state, definition, losses, options) {
  if (!losses.length) return;
  if (options.project) {
    const unpaid = [];
    for (const { debtor, amount, creditor } of losses) {
      const payer = state.participants[debtor];
      const paid = Math.min(payer.crystals, amount);
      payer.crystals -= paid;
      if (creditor) state.participants[creditor].crystals += paid;
      if (paid < amount) unpaid.push({ debtor, amount: amount - paid });
    }
    return { unpaid };
  }
  state.spellDebtQueue = { losses, sourceName: definition.name, resumePhase: state.phase, next: 0, activeBankrupt: false };
  return settleSpellDebtQueue(state, options);
}

function continueDebt(state, options) {
  return state.spellDebtQueue ? settleSpellDebtQueue(state, options, true) : settleDebtCash(state, options);
}

const hasShares = participant => CHAIN_ELEMENTS.some(element => participant.shares[element] > 0);

function pendingDebtFor(state, actor) {
  const debt = state.tollObligation;
  return !state.combatResult && state.phase === PHASES.PENDING_DEBT && debt?.status === 'pending' && debt.debtor === actor ? debt : null;
}

function liquidationOutcome(debt, cash) {
  const payment = Math.min(debt.remaining, cash);
  return { payment, remaining: debt.remaining - payment, excess: cash - payment };
}

export function previewDebtShareSale(state, actor, element, quantity) {
  const obligation = pendingDebtFor(state, actor);
  if (!obligation) return reject('No mandatory liquidation for this participant.');
  const participant = state.participants[actor];
  const trade = quoteShareTrade(participant, deriveShareMarket(state), { kind: 'sell', element, quantity });
  if (!trade.ok) return trade;
  const outcome = liquidationOutcome(obligation, trade.walletAfter);
  const bankrupt = outcome.remaining > 0 && !ownedTerritoryCount(state, actor) &&
    CHAIN_ELEMENTS.every(type => type === element ? trade.quantityAfter === 0 : participant.shares[type] === 0);
  return Object.freeze({ ...trade, ...outcome, obligation, proceeds: trade.amount, collateralLoss: 0, bankrupt });
}

export function liquidateShares(state, actor, quote, drawOptions) {
  if (!quote?.ok || !quote.obligation || quote.obligation !== state.tollObligation) return reject('This sale quote is no longer current.');
  const current = previewDebtShareSale(state, actor, quote.element, quote.quantity);
  if (!current.ok) return current;
  if (current.price !== quote.price || current.quantityAfter !== quote.quantityAfter) return reject('The market or holdings changed. Review a new quote.');
  applyShareTrade(state, actor, current, 'liquidation');
  return { ok: true, ...continueDebt(state, drawOptions) };
}

export function previewLiquidation(state, actor, spaceId) {
  const debt = pendingDebtFor(state, actor);
  if (!debt) return reject('No mandatory liquidation for this participant.');
  if (!Number.isInteger(spaceId) || territoryOwner(state, spaceId) !== actor) return reject('Choose an owned ordinary territory.');
  const before = deriveEconomy(state);
  const tile = state.territories[spaceId];
  const proceeds = before.territories[spaceId].value;
  const after = deriveEconomy({ ...state, territories: { ...state.territories, [spaceId]: { ...tile, owner: null, creature: null, level: CONFIG.territoryStartLevel } } });
  const { payment, remaining, excess } = liquidationOutcome(debt, state.participants[actor].crystals + proceeds);
  const priceChanges = CHAIN_ELEMENTS.flatMap(element => before.market[element].price === after.market[element].price ? [] :
    [{ element, before: before.market[element].price, after: after.market[element].price }]);
  const changes = Object.entries(after.territories).flatMap(([id, next]) => {
    const old = before.territories[id];
    return next.owner === actor && (old.value !== next.value || old.toll !== next.toll) ?
      [{ spaceId: Number(id), before: old.value, after: next.value, tollBefore: old.toll, tollAfter: next.toll }] : [];
  });
  return Object.freeze({ ok: true, obligation: debt, spaceId, instanceId: tile.creature.instance.instanceId, cardId: tile.creature.instance.cardId,
    level: tile.level, element: tile.element, proceeds, payment, remaining, excess,
    bankrupt: remaining > 0 && ownedTerritoryCount(state, actor) === 1 && !hasShares(state.participants[actor]),
    chainsBefore: before.participants[actor].chains, chainsAfter: after.participants[actor].chains,
    collateralLoss: before.participants[actor].ownedValue - proceeds - after.participants[actor].ownedValue +
      before.participants[actor].shareValue - after.participants[actor].shareValue, changes, priceChanges });
}

export function liquidateTerritory(state, actor, quote, drawOptions) {
  if (!quote?.ok || !quote.obligation || quote.obligation !== state.tollObligation) return reject('This release quote is no longer current.');
  const current = previewLiquidation(state, actor, quote.spaceId);
  if (!current.ok) return current;
  if (current.instanceId !== quote.instanceId || current.proceeds !== quote.proceeds) return reject('The selected territory changed. Review a new quote.');
  const tile = state.territories[current.spaceId];
  const payer = state.participants[actor];
  payer.spent.push(tile.creature.instance);
  vacateTerritory(state, current.spaceId);
  payer.crystals += current.proceeds;
  log(state, `${payer.name} released space ${current.spaceId} (${tile.element}) for ${current.proceeds} crystals; its creature went to spent cards.`, 'liquidation');
  return { ok: true, ...continueDebt(state, drawOptions) };
}

function resolveLanding(state, event) {
  if (state.phase === PHASES.PENDING_DEBT || (state.lastLanding?.id ?? 0) >= event.id) return;
  state.lastLanding = Object.freeze(event);
  state.tollObligation = null;
  enterPhase(state, PHASES.LANDING);
  const { visitor, spaceId } = event;
  if (['base', 'checkpointA', 'checkpointB'].includes(MAP.spaces[spaceId].type)) {
    state.commandSpaces = Object.keys(state.territories).map(Number).filter(id => territoryOwner(state, id) === visitor);
  } else if (territoryOwner(state, spaceId) === visitor && !state.commandSpaces.includes(spaceId)) {
    state.commandSpaces.push(spaceId); // Also covers a future zero-step landing on owned land.
  }
  log(state, `${name(state, visitor)} landed on space ${spaceId} (${SPACE_TYPES[MAP.spaces[spaceId].type].label}).`, 'land');
  const owner = territoryOwner(state, spaceId);
  if (owner && owner !== visitor) {
    state.phase = PHASES.LANDING_DECISION;
    return { decision: state.lastLanding };
  }
  return { blocked: false, turnEnded: false };
}

export function getLandingDecision(state, actor) {
  const landing = state.lastLanding;
  if (state.combatResult || state.phase !== PHASES.LANDING_DECISION || state.activeParticipant !== actor || landing?.visitor !== actor) {
    return reject('No enemy landing decision for this participant.');
  }
  const territory = state.territories[landing.spaceId];
  const owner = territoryOwner(state, landing.spaceId);
  if (!owner || owner === actor) return reject('This land is not enemy-owned.');
  return { ok: true, landing, territory, owner, toll: landingToll(state, actor, landing.spaceId),
    invasionReason: invasionBlockReason(state, actor, landing.spaceId) };
}

function chargeLandingToll(state, landing, drawOptions, deferRoundLimit = false) {
  const obligation = createTollObligation(state, landing);
  if (!obligation) return { toll: null, blocked: false, turnEnded: false };
  state.tollObligation = obligation;
  return { toll: obligation.amount, ...settleDebtCash(state, drawOptions, deferRoundLimit) };
}

export function payLandingToll(state, actor, landing, drawOptions) {
  const decision = getLandingDecision(state, actor);
  if (!decision.ok || decision.landing !== landing) return reject('That landing decision is no longer current.');
  state.phase = PHASES.LANDING;
  return { ok: true, ...chargeLandingToll(state, landing, drawOptions) };
}

function checkInvasionBattle(state, actor, instanceId, cardsById, discardInstanceIds) {
  const decision = getLandingDecision(state, actor);
  if (!decision.ok) return decision;
  if (state.boardActionUsed) return reject('Your board action has already been used.');
  if (decision.invasionReason) return reject(decision.invasionReason);
  const quote = checkDeployment(state, actor, decision, instanceId, cardsById, discardInstanceIds, true);
  if (!quote.ok) return quote;
  // The invasion removes the creature and required payment copies before equipment.
  // A preview can account for the count even before specific discard copies are selected.
  const participant = state.participants[actor];
  const removed = new Set([quote.instance, ...quote.discards]);
  const remaining = participant.hand.filter(copy => !removed.has(copy));
  const projected = { ...state, participants: { ...state.participants, [actor]: {
    ...participant, crystals: participant.crystals - quote.definition.costCrystals,
    hand: quote.awaitingDiscards ? remaining.slice(quote.discardCount) : remaining,
  } } };
  const battle = describeLandingCombat(projected, decision.landing, quote.instance, quote.definition, cardsById);
  return { ...quote, battle };
}

export function checkInvasion(state, actor, instanceId, cardsById, discardInstanceIds) {
  const quote = checkInvasionBattle(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!quote.ok) return quote;
  const { battle, discardCount, discardOptions, discards, awaitingDiscards } = quote;
  return { ok: true, encounter: prepareCombat(battle), discardCount, discardOptions, discards, awaitingDiscards };
}

export function commitInvasion(state, actor, landing, instanceId, cardsById, discardInstanceIds) {
  if (state.lastLanding !== landing) return reject('That landing decision is no longer current.');
  const quote = checkInvasionBattle(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!quote.ok) return quote;
  if (quote.awaitingDiscards) return reject('Choose the required cards to discard before invading.');
  const { battle } = quote;
  const player = state.participants[actor];
  payDeployment(state, actor, quote);
  state.boardActionUsed = true;
  log(state, `${player.name} invaded space ${battle.spaceId} with ${quote.definition.name} for ${battle.cost} crystals${discardSummary(quote)}.`, 'combat');
  return beginEquipment(state, battle);
}

function beginEquipment(state, battle) {
  // The phase and current decision reserve the destination until settlement.
  state.phase = PHASES.EQUIPMENT;
  sealedEquipment.set(state, {});
  state.equipmentDecision = Object.freeze({ battle, role: 'invader', actor: battle.invader.controller });
  return { ok: true, battle };
}

export function commitEquipment(state, actor, decision, instanceId, cardsById, rng = Math.random) {
  if (!decision || state.phase !== PHASES.EQUIPMENT || state.equipmentDecision !== decision || decision.actor !== actor) {
    return reject('This equipment decision is no longer available for this participant.');
  }
  const { battle, role } = decision;
  const sealed = sealedEquipment.get(state);
  if (!sealed || Object.hasOwn(sealed, role)) return reject('This equipment choice is already committed.');
  const choice = checkEquipment(state.participants[actor], battle[role].cardId, instanceId, cardsById);
  if (!choice.ok) return choice;
  sealed[role] = choice.equipment;
  if (role === 'invader') {
    state.equipmentDecision = Object.freeze({ battle, role: 'defender', actor: battle.defender.controller });
    return { ok: true };
  }

  // Both commitments are now locked. Apply them without any intermediate render.
  for (const side of ['invader', 'defender']) {
    const item = sealed[side];
    if (!item) continue;
    const owner = state.participants[battle[side].controller];
    owner.crystals -= item.cost;
    owner.hand.splice(owner.hand.indexOf(item.instance), 1);
    if (state.selectedInstanceId === item.instance.instanceId) state.selectedInstanceId = null;
  }
  const setupRolls = sampleCombatSetup(battle, sealed, rng);
  state.combatEncounter = prepareCombat(battle, sealed, { setupRolls });
  sealedEquipment.delete(state);
  state.equipmentDecision = null;
  state.phase = PHASES.COMBAT;
  return { ok: true, encounter: state.combatEncounter };
}

export function completeInvasion(state, encounter, drawOptions) {
  if (!encounter || state.phase !== PHASES.COMBAT || state.combatEncounter !== encounter) return reject('This encounter is no longer pending.');
  const fight = resolveCombat(encounter);
  const settlement = settleCombat(state, encounter, fight, HAND_LIMIT, drawOptions?.rng);
  const equipmentReturns = new Set(settlement.equipmentReturns.map(item => item.instanceId));
  for (const fighter of [encounter.invader, encounter.defender]) {
    if (fighter.equipment && !equipmentReturns.has(fighter.equipment.instance.instanceId)) {
      state.participants[fighter.controller].spent.push(fighter.equipment.instance);
    }
    if (fighter.beforeCombatMaxHealthIncrease) {
      log(state, `${fighter.cardName} increased its permanent Max Health by ${fighter.beforeCombatMaxHealthIncrease} before combat.`, 'combat-effect');
    }
  }
  state.combatEncounter = null;
  state.phase = PHASES.LANDING;
  const { spaceId, defender } = encounter;
  const { outcome, returned, deaths, owner } = settlement;
  for (const strike of fight.strikes) log(state, combatEffectText({ type: 'strike', ...strike }, encounter), 'combat-effect');
  for (const healing of fight.regeneration) log(state, combatEffectText({ type: 'regeneration', ...healing }, encounter), 'combat-effect');
  for (const death of deaths) log(state, `${name(state, death.controller)} lost a creature in combat at space ${spaceId}.`, 'destroy');
  for (const item of settlement.equipmentReturns) {
    const destination = { deck: 'its draw pile', hand: 'its hand', spent: 'spent cards because its hand was full' }[item.to];
    log(state, `${name(state, item.controller)} returned its equipment to ${destination}.`, 'combat-effect');
  }
  const summary = outcome === 'captured' ? `${name(state, owner)} captured space ${spaceId} at level ${encounter.level}.` :
    outcome === 'vacant' ? `Space ${spaceId} became vacant.` : `${name(state, defender.controller)} held space ${spaceId}.`;
  log(state, summary + (returned ? ` The invader returned as a fresh card ${returned === 'spent' ? 'and was discarded.' : 'in hand.'}` : ''), 'combat');
  const payment = encounter.kind === INVASION.LANDING ? chargeLandingToll(state, encounter.landing, drawOptions, true) :
    { toll: null, blocked: false, turnEnded: false };
  const tollResolution = payment.toll === null ? null : payment.bankruptcy ?
    { status: 'bankruptcy', ...payment.bankruptcy, remaining: 0 } :
    { status: state.tollObligation.status, paid: state.tollObligation.paid, remaining: state.tollObligation.remaining };
  const record = recordBattle(encounter, fight, settlement, state.territories[spaceId], { ...payment, tollResolution });
  state.battleHistory.push(record);
  state.combatResult = Object.freeze({ encounter, fight, ...settlement, ...payment, summary, record });
  return { ok: true, ...payment };
}

export function acknowledgeCombat(state, result) {
  if (!result || state.combatResult !== result) return false;
  state.combatResult = null;
  if (result.finishFinalTurn) advanceTurn(state, state.activeParticipant);
  return true;
}

function commitMatchResult(state, reason, winner = null, economy = deriveEconomy(state)) {
  if (state.matchResult) return null;
  const snapshot = id => {
    const { totalPower, wallet, ownedValue, shareValue } = economy.participants[id];
    return Object.freeze({ totalPower, wallet, ownedValue, shareValue,
      territoryCount: ownedTerritoryCount(state, id), lapsCompleted: state.participants[id].lapsCompleted });
  };
  const result = Object.freeze({ matchId: state.matchId, winner, reason, finalRound: state.round,
    participants: Object.freeze({ player: snapshot('player'), rival: snapshot('rival') }) });
  state.matchResult = result;
  state.phase = PHASES.FINISHED;
  state.activeParticipant = null;
  state.commandSpaces = [];
  state.movement = state.exchangeVisit = state.pendingDiscard = state.tollObligation = null;
  state.spellDebtQueue = null;
  state.equipmentDecision = state.combatEncounter = state.combatResult = null;
  sealedEquipment.delete(state);
  log(state, `${winner ? `${name(state, winner)} wins` : 'Match drawn'} · ${reason}.`, 'system');
  return result;
}

export function concedeMatch(state) {
  if (state.matchResult || state.activeParticipant === null) return reject('No active match to concede.');
  return { ok: true, matchResult: commitMatchResult(state, 'concession', 'rival') };
}

/** Development shortcut: immediately award the Player a victory. */
export function devSkipToVictory(state) {
  if (state.matchResult || state.activeParticipant === null) return reject('No active match.');
  return { ok: true, matchResult: commitMatchResult(state, 'dev-victory', 'player') };
}

function checkBaseVictory(state, actor) {
  if (state.activeParticipant !== actor || state.tollObligation?.status === 'pending') return null;
  const economy = deriveEconomy(state);
  if (economy.participants[actor].totalPower < CONFIG.victoryTarget) return null;
  return commitMatchResult(state, 'base-victory', actor, economy);
}

function log(state, text, kind = 'info') {
  state.log.push({ round: state.round, text, kind });
}

function name(state, id) {
  return state.participants[id].name;
}

/** Unbiased coin flip to pick who goes first. `rng` must return a value in [0, 1). */
export function chooseTurnOrder(state, rng = Math.random, drawOptions) {
  if (state.matchResult || state.activeParticipant !== null) return;
  const first = rng() < 0.5 ? 'player' : 'rival';
  state.turnOrder = first === 'player' ? ['player', 'rival'] : ['rival', 'player'];
  state.turnIndex = 0;
  state.round = 1;
  log(state, `Coin flip: ${name(state, first)} goes first.`, 'system');
  beginTurn(state, drawOptions);
}

/** Called only when a new turn is committed. No view or discard re-enters it. */
function beginTurn(state, drawOptions) {
  const id = state.turnOrder[state.turnIndex];
  state.activeParticipant = id;
  state.hasRolled = false;
  state.boardActionUsed = false;
  state.commandSpaces = [];
  state.movement = null;
  state.exchangeVisit = null;
  enterPhase(state, PHASES.START);
  log(state, `Round ${state.round}: ${name(state, id)}'s turn begins.`, 'turn');
  applyTurnStatusPayment(state, id);
  enterPhase(state, PHASES.DRAW);
  // The isolated Stage 1 movement checks deliberately omit card data.
  const decks = startingDecks(state, drawOptions?.decksById);
  if (decks) {
    const participant = state.participants[id];
    if (participant.drawPile.length === 0) {
      participant.drawPile = buildDrawPile(id, decks, drawOptions?.shuffleRng);
      log(state, `${participant.name} shuffled a fresh draw pile.`, 'draw');
    }
    const drawn = participant.drawPile.pop();
    participant.hand.push(drawn);
    log(state, `${participant.name} drew a card (${participant.hand.length} in hand).`, 'draw');
    if (participant.hand.length > HAND_LIMIT) {
      // The drawn copy is unique across turns and restarts, so it keys this one decision.
      state.pendingDiscard = { actor: id, drawId: drawn.instanceId };
      state.selectedInstanceId = null;
      return;
    }
  }
  finishDraw(state);
}

function finishDraw(state) {
  state.pendingDiscard = null;
  enterPhase(state, PHASES.SPELL);
}

export function canUseSpellPhase(state, actor) {
  return Object.hasOwn(state.participants, actor) && state.activeParticipant === actor && state.phase === PHASES.SPELL &&
    !state.pendingDiscard && !state.hasRolled && !state.movement && !state.combatResult && state.tollObligation?.status !== 'pending';
}

export function passSpell(state, actor) {
  if (!canUseSpellPhase(state, actor)) return reject('The spell phase is not available.');
  enterPhase(state, PHASES.MOVE);
  log(state, `${name(state, actor)} passed the spell phase.`, 'spell');
  return { ok: true };
}

function spellWalletChange(state, actor, target, spell, cost) {
  const casterAfterCost = state.participants[actor].crystals - cost;
  let measured;
  switch (spell.measure) {
    case 'crystals': measured = target.crystals; break;
    case 'share-value': measured = shareValue(target.shares, deriveShareMarket(state)); break;
    case 'owned-land-count': measured = ownedTerritoryCount(state, target.id); break;
    case 'highest-owned-level': measured = Object.entries(state.territories).reduce((highest, [id, tile]) =>
      territoryOwner(state, id) === target.id ? Math.max(highest, tile.level) : highest, 0); break;
  }
  const amount = Math.floor(measured * spell.numerator / spell.denominator);
  const transfer = spell.change === 'transfer' ? Math.min(amount, target.crystals) : 0;
  const casterAfter = spell.change === 'set' ? amount : casterAfterCost + (spell.change === 'transfer' ? transfer : amount);
  return { casterAfterCost, casterAfter, transfer, targetAfter: target.crystals - transfer, targetBefore: target.crystals };
}

function spellTargets(state, actor, spell, cardsById, options) {
  if (spell.family) return DIRECT_SPELL_FAMILIES[spell.family].targets(state, actor, spell, cardsById, options);
  const { cost } = options;
  const { effect, scope } = spell;
  const caster = state.participants[actor];
  if (effect === 'movement-status') return Object.values(state.participants).map(p => ({ id: p.id, label: p.name, previousStatus: p.status }));
  if (effect === 'lap') return [{ id: actor, label: caster.name, gain: caster.lapsCompleted * spell.amount }];
  if (effect === 'wallet') {
    const targets = scope === 'caster' ? [caster] : Object.values(state.participants);
    return targets.filter(p => scope !== 'opposing-player' || p.id !== actor)
      .map(p => ({ id: p.id, label: p.name, wallet: spellWalletChange(state, actor, p, spell, cost) }));
  }
  if (effect === 'shatter') {
    const opponent = Object.values(state.participants).find(p => p.id !== actor);
    return opponent.hand.flatMap((instance, index) => {
      const definition = cardsById[instance.cardId];
      if (!definition || !['item', 'spell'].includes(definition.kind)) return [];
      return [{ id: instance.instanceId, controller: opponent.id, instance, definition,
        label: `${opponent.name} · hand slot ${index + 1} · ${definition.name} (${definition.kind})` }];
    });
  }
  return Object.entries(state.territories).flatMap(([key, tile]) => {
    const spaceId = Number(key);
    const controller = territoryOwner(state, spaceId);
    if (!controller || (scope === 'opposing-creature' && controller === actor)) return [];
    const { instance, health, maxHealth } = tile.creature;
    const definition = cardsById[instance.cardId];
    if (!spellCanTargetAffinity(spell, definition)) return [];
    const label = `Space ${spaceId} · ${name(state, controller)} · ${definition?.name ?? instance.cardId} (${health}/${maxHealth} HP)`;
    const selection = checkStatusTarget({ state, target: spaceId, kind: 'creature' });
    if (!selection.ok) {
      options.onTargetBlocked?.(spaceId, selection.reason, label);
      return [];
    }
    const protectionReason = effect === 'destroy' ? null : territoryProtectionReason(state, spaceId,
      effect === 'heal' ? 'healing' : 'damage');
    const after = protectionReason ? health : effect === 'heal' ? maxHealth : effect === 'destroy' ? 0 : Math.max(0, health - spell.amount);
    return [{ id: spaceId, controller, instance, definition, health, maxHealth, after,
      label, ...(protectionReason && { protectionReason, summary: protectionReason }) }];
  });
}

export function checkSpell(state, actor, instanceId, cardsById, discardInstanceIds) {
  if (!canUseSpellPhase(state, actor)) return reject('Spells can only be cast before movement on your turn.');
  const caster = state.participants[actor];
  const instance = caster.hand.find(card => card.instanceId === instanceId);
  const definition = cardsById?.[instance?.cardId];
  if (definition?.kind !== 'spell') return reject('Choose a spell from your hand.');
  const spell = spellEffect(definition.id);
  if (!spell) return reject('This spell does not have a registered effect.');
  const cost = definition.costCrystals;
  if (caster.crystals < cost) return reject(`Requires ${cost} C; only ${caster.crystals} C available.`);
  const requirements = quoteCardUseRequirements(definition.spellRequirements, caster.hand, instance,
    element => ownedTerrainCount(state, actor, element), discardInstanceIds);
  if (!requirements.ok) return requirements;
  const blockedTargets = [];
  const targets = spellTargets(state, actor, spell, cardsById, { instance, cost, discards: requirements.discards,
    onTargetBlocked: (id, reason, label) => blockedTargets.push({ id, reason, label }),
  });
  if (!targets.length) {
    const target = spell.family && spellTargetLabel(spell);
    if (blockedTargets.length) return { ok: false, reason: blockedTargets[0].reason, blockedTargets };
    return reject(target ? `No legal target. This spell requires ${target[0].toLowerCase()}${target.slice(1)}.` : 'No legal target.');
  }
  return { ...requirements, instance, definition, spell, effect: spell.effect, statusId: spell.statusId, cost, targets,
    blockedTargets, extraCast: Boolean(spell.extraCast) };
}

const vacantSpellTerritory = 'Destroy the creature and reset its territory to vacant Level 1, preserving terrain.';

function spellSummary(state, actor, spell, status, target) {
  const health = `${target.health}/${target.maxHealth} → ${target.after}/${target.maxHealth} HP`;
  switch (spell.effect) {
    case 'shatter': return 'Destroy this non-creature hand card and send that copy to spent.';
    case 'heal': return `Restore persistent Health: ${health}.`;
    case 'bolt': return `Deal ${spell.amount} persistent damage: ${health}.${target.after === 0 ? ` ${vacantSpellTerritory}` : ''}`;
    case 'destroy': return vacantSpellTerritory;
    case 'movement-status': {
      const previous = statusDefinition(target.previousStatus?.id);
      return `${movementRule(status.id).effect} ${statusDeadline(status, state.participants)}.${previous ? ` Replaces ${previous.name}.` : ''}`;
    }
    case 'lap': return `Gain ${target.gain} C from the bank (${state.participants[actor].lapsCompleted} completed laps × ${spell.amount} C).`;
    case 'wallet': {
      const { casterAfterCost, casterAfter, transfer, targetAfter, targetBefore } = target.wallet;
      const casterBalance = `Caster wallet after payment: ${casterAfterCost} → ${casterAfter} C.`;
      if (spell.change === 'transfer') return `Steal ${transfer} C (${target.label} wallet: ${targetBefore} → ${targetAfter} C). ${casterBalance}`;
      if (spell.change === 'set') return `Set the caster’s balance to ${casterAfter} C (${target.label} has ${targetBefore} C). ${casterBalance}`;
      return `Gain ${casterAfter - casterAfterCost} C from the bank. ${casterBalance}`;
    }
  }
}

export function previewSpell(state, actor, instanceId, targetId, cardsById, discardInstanceIds) {
  const choice = checkSpell(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!choice.ok) return choice;
  if (choice.awaitingDiscards) return reject('Choose the required cards to discard before casting.');
  const target = choice.targets.find(option => option.id === targetId);
  if (!target) return reject(choice.blockedTargets.find(option => option.id === targetId)?.reason ?? 'Choose a legal target for this spell.');
  const { effect, definition, spell, statusId, extraCast, cost, instance, discards } = choice;
  const status = statusId ? makeMovementStatus(statusId, definition.id, target.id, actor, state.round, state.phase) : null;
  const details = DIRECT_SPELL_FAMILIES[spell.family]?.preview?.(state, actor, spell, target, { instance, cost, discards });
  if (details?.ok === false) return details;
  const guard = spellGuardReason(state, spell, target);
  const summary = guard ?? details?.summary ?? target.summary ?? spellSummary(state, actor, spell, status, target);
  const destination = target.destination ?? (status ? { kind: 'token', id: target.id } :
    target.controller && effect !== 'shatter' ? { kind: 'territory', id: target.id } :
    { kind: 'participant', id: target.controller ?? (Object.hasOwn(state.participants, target.id) ? target.id : actor) });
  return { ok: true, instance, definition, spell, effect, status, extraCast, cost, target, summary, destination, discards,
    ...(guard && { negated: true }),
    commitKey: details?.commitKey ?? target.commitKey ?? target.signature };
}

/** Reconcile a public prediction with choices the caster can actually make on resolution. */
export function committableSpellTarget(state, actor, instanceId, targetId, cardsById, discardInstanceIds) {
  const quote = checkSpell(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!quote.ok || quote.spell.scope !== 'pile-kind' || quote.targets.some(target => target.id === targetId)) return targetId;
  return quote.targets[0].id;
}

export function commitSpell(state, actor, instanceId, targetId, cardsById, expected, options = {}) {
  const discardInstanceIds = options.discardInstanceIds ?? expected?.discards?.map(copy => copy.instanceId);
  const quote = previewSpell(state, actor, instanceId, targetId, cardsById, discardInstanceIds);
  if (!quote.ok) return quote;
  const { instance, target, cost, effect, definition, status, extraCast, summary, spell, discards } = quote;
  if (expected && (expected.instance !== instance || expected.cost !== cost || expected.target.id !== target.id ||
    expected.target.instance !== target.instance || expected.target.previousStatus !== target.previousStatus ||
    expected.target.label !== target.label || expected.summary !== summary || expected.commitKey !== quote.commitKey ||
    (expected.discards ?? []).some((copy, index) => copy !== discards[index]) ||
    (expected.discards ?? []).length !== discards.length)) return reject('The spell or target changed. Preview it again.');
  const decksById = spell.requiresDeck && !options.project ? startingDecks(state, options.decksById) : undefined;
  if (spell.requiresDeck && !options.project && !decksById) return reject('The starting recipe is unavailable.');
  const caster = state.participants[actor];
  caster.crystals -= cost;
  discardHandCard(state, actor, instanceId);
  for (const copy of discards) discardHandCard(state, actor, copy.instanceId);
  let effectResult;
  const shortages = [];
  const discardDecisions = [];
  const destroy = (spaceId, previousStats) => destroyBoardCreature(state, spaceId, {
    kind: 'spell', actor, cardId: definition.id, previousStats, project: options.project,
  });
  const defeated = [];
  const negation = negateGuardedEffect(state, spell, target);
  if (negation) {
    effectResult = { ok: true, summary: negation, negated: true };
  } else if (spell.family) {
    const domain = DIRECT_SPELL_FAMILIES[spell.family];
    effectResult = domain.apply(state, actor, spell, target, {
      ...options, decksById, cardsById, cost, instance, definition, discards,
      rng: options.rng ?? Math.random,
      addCreatedCardToHand(owner, cardId) {
        const participant = state.participants[owner];
        if (!options.project) return addFreshHandCard(participant, cardId, HAND_LIMIT);
        const instance = { cardId, instanceId: `projected:${owner}:${instanceId}:${cardId}` };
        return { instance, zone: returnToHand(participant, instance, HAND_LIMIT) };
      },
      requestDiscard: (owner, drawId) => discardDecisions.push({ actor: owner, drawId }),
      mandatoryLosses: losses => shortages.push(...losses),
      destroyCreature(spaceId, previousStats) {
        const controller = territoryOwner(state, spaceId);
        destroy(spaceId, previousStats);
        defeated.push({ spaceId, controller });
      },
      returnCreature(spaceId) {
        const { owner, creature } = state.territories[spaceId];
        vacateTerritory(state, spaceId);
        return returnToHand(state.participants[owner], creature.instance, HAND_LIMIT);
      },
    });
    if (state.selectedInstanceId && !Object.values(state.participants).some(p => p.hand.some(copy => copy.instanceId === state.selectedInstanceId))) {
      state.selectedInstanceId = null;
    }
  } else if (effect === 'shatter') {
    discardHandCard(state, target.controller, target.instance.instanceId);
  } else if (effect === 'lap') {
    caster.crystals += target.gain;
  } else if (effect === 'wallet') {
    caster.crystals = target.wallet.casterAfter;
    if (target.wallet.transfer) state.participants[target.id].crystals = target.wallet.targetAfter;
  } else if (status) {
    applyStatus(state, status);
  } else {
    const tile = state.territories[target.id];
    if ((effect === 'bolt' || effect === 'destroy') && target.after === 0) {
      destroy(target.id);
      defeated.push({ spaceId: target.id, controller: target.controller });
    } else if (!target.protectionReason) tile.creature.health = target.after;
  }
  const discardCost = discards.length ? ` and ${discards.length} discard(s)` : '';
  log(state, `${caster.name} cast ${definition.name} for ${cost} C${discardCost} → ${target.label}. ${effectResult?.summary ?? effectResult?.reason ?? summary}${extraCast ? ' Extra cast available.' : ''}`, 'spell');
  for (const { spaceId, controller } of defeated) {
    log(state, `${name(state, controller)} lost a creature to ${definition.name} at space ${spaceId}.`, 'destroy');
  }
  // A spell draw may need a decision even on the other participant's turn.
  const resumePhase = extraCast ? PHASES.SPELL : PHASES.MOVE;
  if (discardDecisions.length) {
    state.pendingDiscard = { ...discardDecisions[0], remaining: discardDecisions.slice(1), resumePhase };
    state.selectedInstanceId = null;
    state.phase = PHASES.DRAW;
  } else if (!extraCast) enterPhase(state, PHASES.MOVE);
  const payment = settleDirectSpellLosses(state, definition, shortages, options);
  return { ...quote, ...payment, effectResult };
}

export function canDiscard(state, actor, instanceId, drawId) {
  const pending = state.pendingDiscard;
  return Boolean(!state.combatResult && pending && state.phase === PHASES.DRAW && (pending.resumePhase || state.activeParticipant === actor) &&
    pending.actor === actor && pending.drawId === drawId &&
    state.participants[actor].hand.length > HAND_LIMIT &&
    state.participants[actor].hand.some(card => card.instanceId === instanceId));
}

export function discardCard(state, actor, instanceId, drawId) {
  if (!canDiscard(state, actor, instanceId, drawId)) return { ok: false, reason: 'Discard not legal now' };
  const participant = state.participants[actor];
  discardHandCard(state, actor, instanceId);
  log(state, `${participant.name} discarded a card (${participant.hand.length} in hand).`, 'discard');
  if (participant.hand.length <= HAND_LIMIT) {
    const { resumePhase, remaining } = state.pendingDiscard;
    if (remaining?.length) {
      state.pendingDiscard = { ...remaining[0], remaining: remaining.slice(1), resumePhase };
      state.selectedInstanceId = null;
    } else if (resumePhase) {
      state.pendingDiscard = null;
      if (resumePhase === PHASES.SPELL) state.phase = resumePhase;
      else enterPhase(state, resumePhase);
    } else finishDraw(state);
  }
  return { ok: true };
}

/** Clockwise path of entered space IDs (departure excluded). Accepts any positive integer total. */
export function traverse(startId, total) {
  if (!Number.isInteger(total) || total < 1) throw new Error(`Invalid movement total: ${total}`);
  if (!MAP.spaces[startId]) throw new Error(`Invalid start space: ${startId}`);
  const path = [];
  let cur = startId;
  for (let i = 0; i < total; i++) {
    cur = nextSpaceId(cur);
    path.push(cur);
  }
  return path;
}

export function canRoll(state, actor) {
  return !state.combatResult && Object.hasOwn(state.participants, actor) && state.activeParticipant === actor &&
    state.phase === PHASES.MOVE && !state.hasRolled && !state.movement;
}

export function canEndTurn(state, actor) {
  return !state.combatResult && Object.hasOwn(state.participants, actor) && state.activeParticipant === actor && state.phase === PHASES.LANDING &&
    !state.movement && state.tollObligation?.status !== 'pending';
}

export function checkSummonSite(state, actor) {
  if (!canEndTurn(state, actor)) return { ok: false, reason: 'Summoning is only available after landing on your turn.' };
  if (state.boardActionUsed) return { ok: false, reason: 'Your board action has already been used.' };
  const spaceId = state.participants[actor].position;
  const territory = state.territories[spaceId];
  if (!territory || SPACE_TYPES[MAP.spaces[spaceId].type].special) return { ok: false, reason: 'Special spaces cannot be claimed.' };
  if (territory.creature) return { ok: false, reason: 'This territory is already occupied.' };
  return { ok: true, spaceId, territory };
}

/** Validate and quote the whole action without changing the hand, wallet, or board. */
export function checkSummon(state, actor, instanceId, cardsById, discardInstanceIds) {
  const site = checkSummonSite(state, actor);
  if (!site.ok) return site;
  return checkDeployment(state, actor, site, instanceId, cardsById, discardInstanceIds);
}

function checkDeployment(state, actor, site, instanceId, cardsById, discardInstanceIds, invading = false) {
  const participant = state.participants[actor];
  const instance = participant.hand.find(card => card.instanceId === instanceId);
  if (!instance) return { ok: false, reason: 'Select a creature from your own hand.' };
  const definition = cardsById?.[instance.cardId];
  if (definition?.kind !== 'creature') return reject(invading ? 'Only creatures can invade.' : 'Only creatures can be deployed.');
  const creatureUseReason = creatureCardUseReason(participant);
  if (creatureUseReason) return reject(creatureUseReason);
  if (invading && hasAbility(instance.cardId, ABILITY.DEFENSIVE)) return reject(`${definition.name} is Defensive and cannot invade.`);
  if (definition.forbiddenTerrains.includes(site.territory.element)) {
    return { ok: false, reason: `${definition.name} cannot occupy ${site.territory.element} terrain.` };
  }
  if (participant.crystals < definition.costCrystals) {
    return { ok: false, reason: `Requires ${definition.costCrystals} crystals; you have ${participant.crystals}.` };
  }
  const quote = quoteCardUseRequirements(definition.summonRequirements, participant.hand, instance,
    element => ownedTerrainCount(state, actor, element), discardInstanceIds);
  return quote.ok ? { ...site, ...quote, instance, definition } : quote;
}

function payDeployment(state, actor, { instance, definition, discards }) {
  const participant = state.participants[actor];
  const removed = new Set([instance, ...discards]);
  participant.crystals -= definition.costCrystals;
  participant.hand = participant.hand.filter(card => !removed.has(card));
  participant.spent.push(...discards);
  if (instance.instanceId === state.selectedInstanceId || discards.some(copy => copy.instanceId === state.selectedInstanceId)) {
    state.selectedInstanceId = null;
  }
}

const discardSummary = ({ discards }) => discards.length ? ` and discarded ${discards.length} card(s)` : '';

export function summonCreature(state, actor, instanceId, cardsById, discardInstanceIds) {
  const result = checkSummon(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!result.ok) return result;
  if (result.awaitingDiscards) return reject('Choose the required cards to discard before summoning.');
  const { instance, definition, territory, spaceId } = result;
  const participant = state.participants[actor];
  payDeployment(state, actor, result);
  territory.owner = actor;
  territory.creature = deployAtPrintedStats(instance, definition);
  state.boardActionUsed = true;
  if (actor === 'player') {
    state.selectedSpaceId = spaceId;
    state.selectedInstanceId = null;
  }
  log(state, `${participant.name} summoned ${definition.name} on space ${spaceId} (${territory.element}) for ${definition.costCrystals} crystals${discardSummary(result)}.`, 'summon');
  return { ok: true };
}

function deployAtPrintedStats(instance, definition) {
  return { instance, attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth };
}

const reject = reason => ({ ok: false, reason });

/** The normal command reach, expanded to current holdings when Remote command is active. */
export function commandSpacesFor(state, actor) {
  if (!hasRemoteCommand(state.participants[actor])) return state.commandSpaces;
  return Object.keys(state.territories).map(Number).filter(id => territoryOwner(state, id) === actor);
}

export function checkCommandSite(state, actor, spaceId) {
  if (state.phase === PHASES.PENDING_DEBT || state.tollObligation?.status === 'pending') return reject('Resolve the pending debt before issuing commands.');
  if (!canEndTurn(state, actor)) return reject('Commands are available only after movement on your turn.');
  if (state.boardActionUsed) return reject('Your board action has already been used.');
  if (!Number.isInteger(spaceId) || territoryOwner(state, spaceId) !== actor) return reject('Only your own occupied territories can receive commands.');
  if (!commandSpacesFor(state, actor).includes(spaceId)) return reject('Not eligible: enter this land during movement or land on Base or a checkpoint.');
  return { ok: true, spaceId, territory: state.territories[spaceId] };
}

// Build a validated change plan. Preview and commitment both use this plan; only
// commitment writes to the live wallet, board and card zones.
function planCommand(state, actor, command, cardsById) {
  const { kind, spaceId, target } = command ?? {};
  const site = checkCommandSite(state, actor, spaceId);
  if (!site.ok) return site;
  const { territory } = site;
  const { creature, level, element } = territory;
  let cost = 0;
  let changes;
  let exchange;
  let invasion;
  let description;
  switch (kind) {
    case 'improve': {
      if (level >= 5) return reject('Level 5 is already the maximum.');
      if (!Number.isInteger(target) || target <= level || target > 5) return reject('Choose a higher level, up to level 5.');
      const reason = territoryLevelChangeReason(state, spaceId, target - level);
      if (reason) return reject(reason);
      cost = 100 * (2 ** (target - 1) - 2 ** (level - 1));
      changes = { [spaceId]: { level: target } };
      description = `improved space ${spaceId} from level ${level} to ${target}`;
      break;
    }
    case 'terrain':
      if (!CHAIN_ELEMENTS.includes(target) || target === element) return reject('Choose a different ordinary element.');
      cost = 100 * level + (CHAIN_ELEMENTS.includes(element) ? 200 : 0);
      changes = { [spaceId]: { element: target } };
      description = `changed space ${spaceId} from ${element} to ${target}`;
      break;
    case 'exchange': {
      exchange = checkDeployment(state, actor, site, target, cardsById, command.discardInstanceIds);
      if (!exchange.ok) return exchange;
      const { instance, definition } = exchange;
      cost = definition.costCrystals;
      changes = { [spaceId]: { creature: deployAtPrintedStats(instance, definition) } };
      description = `exchanged ${cardsById?.[creature.instance.cardId]?.name ?? creature.instance.cardId} for ${definition.name} on space ${spaceId}`;
      break;
    }
    case 'move':
    case 'activate': {
      const { cardId } = creature.instance;
      const definition = cardsById?.[cardId];
      if (definition?.kind !== 'creature') return reject('Creature definition not found.');
      const activated = kind === 'activate';
      if (activated) {
        if (!hasAbility(cardId, ABILITY.ACTIVATED_MOVE)) return reject('Only Living Flame has this activated ability.');
        cost = LIVING_FLAME_ACTIVATION_COST;
      } else if (hasAbility(cardId, ABILITY.DEFENSIVE)) {
        return reject(`${definition.name} is Defensive and cannot use normal movement.`);
      }
      if (!creatureNeighbors(spaceId).includes(target)) return reject('Choose an immediately adjacent space.');
      const destination = state.territories[target];
      if (!destination || SPACE_TYPES[MAP.spaces[target].type].special) return reject('Creatures cannot move onto or over special spaces.');
      if (destination.creature && destination.owner === actor) return reject('That land is occupied by your creature.');
      if (definition.forbiddenTerrains.includes(destination.element)) return reject(`${definition.name} cannot occupy ${destination.element} terrain.`);
      const moved = { ...creature };
      delete moved.status;
      changes = { [spaceId]: { owner: null, creature: null, level: CONFIG.territoryStartLevel } };
      if (destination.creature) {
        const reason = invasionBlockReason(state, actor, target);
        if (reason) return reject(reason);
        invasion = { originId: spaceId, spaceId: target, creature: moved };
        description = activated ? `activated ${definition.name} at space ${spaceId} to invade space ${target}` :
          `sent ${definition.name} from space ${spaceId} to invade space ${target}`;
      } else {
        changes[target] = { owner: actor, creature: moved };
        description = activated ? `activated ${definition.name} to move from space ${spaceId} to space ${target}` :
          `moved ${definition.name} from space ${spaceId} to space ${target}`;
      }
      break;
    }
    default: return reject('Choose a territory command.');
  }
  const wallet = state.participants[actor].crystals;
  if (wallet < cost) return { ...reject(`Requires ${cost} crystals; you have ${wallet}.`), cost };
  return { ok: true, cost, changes, exchange, invasion, description,
    clearsStatus: kind === 'move' || kind === 'activate' || kind === 'exchange' };
}

export function previewTerritoryCommand(state, actor, command, cardsById) {
  const plan = planCommand(state, actor, command, cardsById);
  if (!plan.ok) return plan;
  const territories = { ...state.territories };
  for (const [id, change] of Object.entries(plan.changes)) {
    territories[id] = { ...territories[id], ...change };
    if (plan.clearsStatus) delete territories[id].status;
  }
  const projected = { ...state, territories, participants: { ...state.participants,
    [actor]: { ...state.participants[actor], crystals: state.participants[actor].crystals - plan.cost },
  } };
  const quote = { ok: true, cost: plan.cost, description: plan.description, before: deriveEconomy(state), after: deriveEconomy(projected) };
  if (plan.exchange) {
    const { discardCount, discardOptions, discards, awaitingDiscards } = plan.exchange;
    Object.assign(quote, { discardCount, discardOptions, discards, awaitingDiscards });
  }
  if (plan.invasion) {
    const { originId, spaceId, creature } = plan.invasion;
    quote.battle = describeMovementCombat(projected, originId, spaceId, actor, creature, cardsById, plan.cost);
    const captured = { ...territories[spaceId], owner: actor, creature };
    delete captured.status;
    quote.ifCaptured = deriveEconomy({ ...projected, territories: { ...territories,
      [spaceId]: captured,
    } });
  }
  return quote;
}

export function executeTerritoryCommand(state, actor, command, cardsById) {
  const plan = planCommand(state, actor, command, cardsById);
  if (!plan.ok) return plan;
  if (plan.exchange?.awaitingDiscards) return reject('Choose the required cards to discard before exchanging creatures.');
  const participant = state.participants[actor];
  if (plan.exchange) {
    const outgoing = state.territories[command.spaceId].creature.instance;
    payDeployment(state, actor, plan.exchange);
    // The instance stores identity only. Dropping its board wrapper discards
    // injuries, permanent stat changes and any creature status.
    participant.hand.push(outgoing);
  } else participant.crystals -= plan.cost;
  for (const [id, change] of Object.entries(plan.changes)) {
    const tile = state.territories[id];
    if (plan.clearsStatus) clearStatus(state, 'territory', id, 'when the creature left');
    Object.assign(tile, change);
  }
  state.boardActionUsed = true;
  if (command.kind === 'activate' || plan.invasion) {
    state.commandSpaces = state.commandSpaces.filter(id => id !== command.spaceId);
  }
  if (plan.invasion) {
    const { originId, spaceId, creature } = plan.invasion;
    const battle = describeMovementCombat(state, originId, spaceId, actor, creature, cardsById, plan.cost);
    const payment = plan.cost ? ` for ${plan.cost} crystals` : '';
    log(state, `${participant.name} ${plan.description}${payment}. The origin is vacant; no summon cost.`, 'combat');
    return beginEquipment(state, battle);
  }
  log(state, `${participant.name} ${plan.description} for ${plan.cost} crystals${plan.exchange ? discardSummary(plan.exchange) : ''}.`, 'command');
  return { ok: true };
}

/** Commit one movement result and store the full path. Fixed spells need no sample. */
export function commitRoll(state, actor, rng = Math.random) {
  if (!canRoll(state, actor)) return { ok: false, reason: 'Roll not legal now' };
  const participant = state.participants[actor];
  const status = participant.status;
  const { id: source, name: sourceName, results } = movementRule(status?.id);
  const value = results.length === 1 ? results[0] : results[Math.floor(rng() * results.length)];
  const path = traverse(participant.position, value);
  state.hasRolled = true;
  state.lastRoll = { participant: actor, value, source };
  state.movement = { participant: actor, path, index: 0 };
  log(state, `${participant.name} rolled ${value} (${sourceName}).`, 'roll');
  consumeStatus(state, 'player', actor, 'next-roll', 'by the committed roll');
  log(state, `Route: ${participant.position} → ${path.join(' → ')}`, 'route');
  return { ok: true, value, path, source };
}

export function canTradeAtExchange(state, actor, visit) {
  const m = state.movement;
  return visit && state.exchangeVisit === visit && visit.actor === actor && state.activeParticipant === actor &&
    state.phase === PHASES.MOVE && m?.participant === actor && m.index === m.path.length &&
    m.path.at(-1) === visit.spaceId && state.participants[actor].position === visit.spaceId;
}

export function previewExchange(state, actor, visit, trade) {
  if (!canTradeAtExchange(state, actor, visit)) return reject('No current Exchange visit for this participant.');
  return quoteShareTrade(state.participants[actor], deriveShareMarket(state), trade);
}

function applyShareTrade(state, actor, quote, logKind) {
  const participant = state.participants[actor];
  participant.crystals = quote.walletAfter;
  participant.shares[quote.element] = quote.quantityAfter;
  const venue = logKind === 'liquidation' ? (state.tollObligation?.kind === 'spell' ? ' to cover the debt' : ' to cover the toll') : ' at the Exchange';
  log(state, `${participant.name} ${quote.kind === 'buy' ? 'bought' : 'sold'} ${quote.quantity} ${quote.element} shares at ${quote.price} C each (${quote.amount} C total)${venue}.`, logKind);
}

// Null is Pass. A validated zero-share purchase also consumes this visit.
export function commitExchange(state, actor, visit, trade) {
  if (!canTradeAtExchange(state, actor, visit)) return reject('This Exchange visit is no longer available.');
  if (trade === null) log(state, `${name(state, actor)} passed at the Exchange.`, 'exchange');
  else {
    const quote = previewExchange(state, actor, visit, trade);
    if (!quote.ok) return quote;
    applyShareTrade(state, actor, quote, 'exchange');
  }
  state.exchangeVisit = null;
  return { ok: true };
}

/** Advance one edge along the committed path. Returns { ok, done }. */
export function stepMovement(state) {
  const m = state.movement;
  if (state.exchangeVisit) return reject('Resolve the Exchange visit before continuing movement.');
  if (state.matchResult || !m || state.tollObligation?.status === 'pending' || state.phase === PHASES.PENDING_DEBT) {
    return reject('No movement in progress');
  }
  const participant = state.participants[m.participant];
  const entered = m.path[m.index] ?? participant.position;
  const tookStep = m.index < m.path.length;
  if (tookStep) {
    participant.position = entered;
    m.index++; // advance first so this arrival can never be processed twice
    if (territoryOwner(state, entered) === m.participant && !state.commandSpaces.includes(entered)) state.commandSpaces.push(entered);
    processArrival(state, m.participant, entered);
  }
  // An exhausted non-empty route (e.g. after a final Exchange visit) did not enter again.
  if (entered === 0 && (tookStep || (m.path.length === 0 && m.participant === state.activeParticipant))) {
    if (!tookStep) processArrival(state, m.participant, entered);
    const matchResult = checkBaseVictory(state, m.participant);
    if (matchResult) return { ok: true, done: true, matchResult };
  }
  if (tookStep && m.index === m.path.length && MAP.spaces[entered].type === 'exchange' &&
      state.phase === PHASES.MOVE && state.activeParticipant === m.participant) {
    state.exchangeVisit = Object.freeze({ actor: m.participant, spaceId: entered });
    return { ok: true, done: false, exchangeVisit: state.exchangeVisit };
  }
  if (m.index >= m.path.length) {
    state.movement = null;
    const result = resolveLanding(state, { id: ++nextLandingId, visitor: m.participant, spaceId: entered });
    return { ok: true, done: true, ...result };
  }
  return { ok: true, done: false };
}

/** End -> hand over to the next participant; the round advances after both have played. */
export function endTurn(state, actor, drawOptions) {
  if (!canEndTurn(state, actor)) return { ok: false, reason: 'End Turn not legal now' };
  advanceTurn(state, actor, drawOptions);
  return { ok: true };
}

function isFinalTurn(state) {
  return state.round === CONFIG.roundLimit && state.turnIndex === state.turnOrder.length - 1;
}

function advanceTurn(state, actor, drawOptions) {
  enterPhase(state, PHASES.END);
  log(state, `${name(state, actor)} ended the turn.`, 'end');
  finishStatusTurn(state);
  if (isFinalTurn(state)) {
    const economy = deriveEconomy(state);
    const { player, rival } = economy.participants;
    const winner = player.totalPower === rival.totalPower ? null : player.totalPower > rival.totalPower ? 'player' : 'rival';
    commitMatchResult(state, 'round-limit', winner, economy);
    return;
  }
  state.turnIndex++;
  if (state.turnIndex >= state.turnOrder.length) {
    state.turnIndex = 0;
    state.round++;
  }
  beginTurn(state, drawOptions);
}
