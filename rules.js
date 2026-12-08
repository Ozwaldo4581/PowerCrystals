// Authoritative rules layer. Every action validates legality and returns { ok, reason?, ... }.
import { MAP, SPACE_TYPES, CONFIG, usesPhase40, usesPlaytestRules, victoryTarget } from './config.js';
import { buildDrawPile, createMatchCard, startingDecks } from './opening-deal.js';
import { nextMatchSequence } from './match-identities.js';
import { CHAIN_ELEMENTS, deriveEconomy, landingToll, ownedTerrainCount, ownedTerritoryCount, territoryOwner } from './economy.js';
import { deriveShareMarket, qualifyingShareDividend, quoteShareTrade, shareValue } from './shares.js';
import { applyObligationCash, enqueueObligations, hasPendingObligations, projectObligations } from './obligations.js';
import { ABILITY, INVASION, getCreatureAbility, hasAbility, creatureNeighbors, describeLandingCombat, describeMovementCombat,
  prepareCombat, resolveBeforeCombat, startCombatResolution, settleCombat, commitCombatProgress,
  landingCaptureEntryDefinition, recordCombatProgress, recordBattle, combatEffectText, sampleCombatSetup } from './combat.js';
import { creatureWithPrintedStats, transformBoardCreature } from './creature-transformations.js';
import { combatDrawCount } from './combat-events.js';
import { activatedAbility } from './activated-abilities.js';
import { entryEffects, makeEntryStatus, resolveNormalEntry } from './entry-actions.js';
import { forkPublic } from './rival-public.js';
import { checkEquipment } from './equipment.js';
import { attachmentOptions, discardAttachment, quoteAttachment } from './attachments.js';
import { generalCreaturePoolIssue, sampleCreatureOutcome } from './general-creature-pool.js';
import { quoteCardUseRequirements } from './card-use-requirements.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { matchCardDefinition } from './playtest-cards.js';
import { checkDeployment, exchangeDeployedCreature, payDeployment } from './creature-deployment.js';
import { movementDirectionOptions, movementModifiers, movementRollRule, makeMovementStatus, statusDeadline } from './movement-status.js';
import { applyDiceBagEffect, fillEmptyDiceBag, quoteDiceBagEffect, sampleDiceIndex, selectBagDice, spendBagDice } from './dice-bag.js';
import { planMovementRoute } from './participant-movement.js';
import { pendingSetupJump, transportationTargets } from './transportation-spells.js';
import { applyStatus, clearStatus, consumeStatus, expirePhaseStatuses, finishStatusTurn, getParticipantStatus, hasParticipantStatus,
  statusDefinition, statusEffectText } from './shared-status.js';
import { sameParticipantStatusRemovals } from './status-spell-effects.js';
import { DIRECT_SPELL_FAMILIES, lapSpellMultiplier, spellCanTargetAffinity, spellEffect, spellTargetLabel } from './spell-effects.js';
import { AFTER_PAYMENT, checkStatusTarget, instantPlayerTargetRestriction, quoteAutomaticProtection,
  resolveAutomaticProtection, territoryProtectionReason } from './status-protections.js';
import { DEFAULT_HAND_LIMIT, PRIVATE_PILE_LIMIT, SHATTER_HAND_EFFECT, addFreshHandCard, applyCardEffectDraw, applyHandSpell,
  discardHandCard, handSelectionCandidates, privateHandTargets, removeMatchingCardCopies, returnSpentToDrawPile, returnToHand,
  takeDrawPileCard } from './direct-hand-effects.js';
import { applyStructuralSpell, substituteOptions } from './structural-spells.js';
import { destroyBoardCreature, lastDestroyedCreature } from './destruction.js';
import { applyCreatureRelocation, creatureMovementActivationOptions, creatureMovementOptions, planCreatureMovementActivation,
  planCreatureRelocation } from './creature-movement.js';
import { hasGlobalEffect } from './deployed-effects.js';
import { recordTerritoryUpgrade, territoryUpgradeCost } from './territory-upgrades.js';
import { beginTurnAllowances, creatureReadinessReason, markCreatureEntry, spendTurnAllowance, turnAllowanceReason } from './turn-allowances.js';
import { activatedAbilityBlockReason, applyBankCredit, applyBonusShare, applyTurnStatusPayment, boardEffectDamage,
  creatureRuleGates, enteringCombatStatus, hasRemoteCommand, invasionBlockReason,
  territoryCommandBlockReason, territoryLevelChangeReason, tollShareCredit } from './status-rule-gates.js';

export { ownedTerritoryCount, creatureNeighbors };
export { enqueueObligations };
export { planMovementRoute, traverse } from './participant-movement.js';
export const HAND_LIMIT = DEFAULT_HAND_LIMIT;
let nextLandingId = 0;
let nextPrivatePileChoiceId = 0;
// Only the rules coordinator can read sealed choices. Public state carries the matchup and current role, not their commitments.
const sealedEquipment = new WeakMap();
const combatBeforeSettlement = new WeakMap();
const obligationAfterDiscard = new WeakMap();
const privatePileChoices = new WeakMap();
const spellCombats = new WeakMap();
const spellLandingCombatEnd = new WeakMap();

function vacateTerritory(state, spaceId) {
  const tile = state.territories[spaceId];
  clearStatus(state, 'territory', spaceId, 'when the territory became vacant');
  discardAttachment(state, tile.creature);
  Object.assign(tile, { owner: null, creature: null, level: CONFIG.territoryStartLevel });
  state.commandSpaces = state.commandSpaces.filter(id => id !== spaceId);
}

function releaseOwnedTerritory(state, actor, spaceId, proceeds) {
  const tile = state.territories[spaceId];
  const participant = state.participants[actor];
  participant.spent.push(tile.creature.instance);
  vacateTerritory(state, spaceId);
  if (state.quickAction?.spaceId === spaceId) cancelQuickAction(state, 'when the territory was released');
  participant.crystals += proceeds;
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
  if (state.matchResult || state.phase === PHASES.SETUP) return;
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
      const boosted = hasParticipantStatus(p, 'lap-boost');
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
  SETUP: 'Pre-Match',
  FINISHED: 'Match finished',
  START: 'Start',
  DRAW: 'Draw',
  SPELL: 'Spell',
  SECOND_SPELL: 'Second Spell',
  SPELL_CHOICE: 'Spell choice',
  SPELL_MOVE: 'Spell movement',
  MOVE: 'Move',
  LANDING: 'Landing and board action',
  POST_MOVE: 'Post-Movement Actions',
  LANDING_DECISION: 'Enemy landing',
  EQUIPMENT: 'Equipment selection',
  COMBAT: 'Combat',
  COMBAT_CHOICE: 'Combat choice',
  PENDING_DEBT: 'Liquidation',
  END: 'End',
};

// The phase boundary is the status clock, including Start/Draw/End even
// when they advance synchronously. Returning from a decision is not re-entry.
function enterPhase(state, phase) {
  expirePhaseStatuses(state, phase);
  state.phase = phase;
}

export function isSpellPhase(phase) {
  return phase === PHASES.SPELL || phase === PHASES.SECOND_SPELL;
}

function prepareMovementDice(state, { rng = Math.random, project = false } = {}) {
  const actor = state.activeParticipant;
  if (project || !usesPhase40(state) || !canRoll(state, actor) || pendingSetupJump(state, actor)) return;
  const dice = fillEmptyDiceBag(state.participants[actor], rng);
  if (dice.length) log(state, `${name(state, actor)} refilled their dice bag: ${dice.map(die => die.value).join(', ')}.`, 'dice-refill');
}

function resumeSpellPhase(state, phase, options) {
  if (phase === PHASES.MOVE) {
    enterPhase(state, phase);
    prepareMovementDice(state, options);
  } else state.phase = phase;
}

function spellDestination(phase, extraCast = false) {
  if (phase === PHASES.POST_MOVE) return phase;
  if (extraCast) return phase;
  return phase === PHASES.SPELL ? PHASES.MOVE : PHASES.END;
}

function spellContext(phase) {
  return phase === PHASES.POST_MOVE ? PHASES.SECOND_SPELL : phase;
}

function hasPendingDecision(state) {
  return Boolean(state.matchResult || state.pendingDiscard || state.equipmentDecision || state.combatEncounter ||
    state.combatChoice || state.combatResult || state.movement || state.exchangeVisit || hasPendingObligations(state));
}

function finishLandingActions(state) {
  if (state.phase !== PHASES.LANDING || state.quickAction || hasPendingDecision(state)) return;
  if (state.spellLanding) {
    const { resumePhase } = state.spellLanding;
    state.spellLanding = null;
    resumeSpellPhase(state, resumePhase);
  } else if (state.postMovementActions) {
    // This flag records the second-spell boundary in both turn flows.
    if (!state.boardActionsFinished) {
      expirePhaseStatuses(state, PHASES.SECOND_SPELL, PHASES.POST_MOVE);
      state.boardActionsFinished = true;
    }
    state.phase = PHASES.POST_MOVE;
  }
}

function suspendForCardEffectDiscards(state, decisions, resumePhase) {
  if (!decisions.length) return false;
  state.pendingDiscard = { ...decisions[0], remaining: decisions.slice(1), resumePhase };
  state.selectedInstanceId = null;
  state.phase = PHASES.DRAW;
  return true;
}

function settleDebtCash(state, debt, fresh) {
  const { debtor, creditor, spaceId, amount } = debt;
  const payer = state.participants[debtor];
  const recipient = state.participants[creditor];
  const toll = debt.kind === 'toll';
  const payment = applyObligationCash(state, debt);
  const remaining = debt.remaining - payment;
  const paid = debt.paid + payment;
  const updated = payment || !remaining ?
    Object.freeze({ ...debt, paid, remaining, status: remaining ? 'pending' : 'paid' }) : debt;
  state.tollObligation = updated;
  if (!toll && payment) {
    log(state, `${payer.name} paid ${payment} C ${recipient ? `to ${recipient.name}` : 'to the bank'} for ${debt.sourceName}${remaining ? ` (${remaining} C still owed)` : ''}.`, 'debt');
  } else if (toll && payment && (remaining || debt.paid)) {
    log(state, `${payer.name} paid ${recipient.name} ${payment} crystals toward the toll at space ${spaceId} (${remaining} still owed).`, 'debt');
  }
  if (!remaining) {
    if (toll) {
      const summary = !amount ? `${payer.name} owed no toll at space ${spaceId}.` : debt.paid ?
        `${payer.name} settled the toll to ${recipient.name} at space ${spaceId} (${amount} crystals paid in total).` :
        `${payer.name} paid ${recipient.name} ${amount} crystals in toll at space ${spaceId} (${state.territories[spaceId].element}).`;
      log(state, summary, 'toll');
      const credit = tollShareCredit(state, creditor, paid);
      if (credit) applyBankCredit(state, credit.recipient, credit.amount, 'Toll Share');
    } else state.tollObligation = null;
    return { obligation: updated, paid, remaining };
  }
  if (ownedTerritoryCount(state, debtor) || hasShares(payer)) {
    if (fresh) log(state, `${payer.name} must sell shares or release territory to cover the remaining ${remaining} crystals.`, 'debt');
    state.phase = PHASES.PENDING_DEBT;
    return { obligation: updated, paid, remaining, blocked: true };
  }

  // Wallet, shares and land are exhausted. Relocate directly; this is not arrival.
  const credit = toll ? tollShareCredit(state, creditor, paid) : null;
  state.tollObligation = null;
  payer.crystals = CONFIG.startingCrystals;
  payer.position = 0;
  payer.direction = 'clockwise';
  payer.checkpoints.A = false;
  payer.checkpoints.B = false;
  clearStatus(state, 'player', debtor, 'by bankruptcy');
  const unpaid = recipient ? `${recipient.name} keeps ${paid} crystals; the bank forgave ${remaining}.` : `The bank forgave ${remaining} C.`;
  const source = toll ? `at space ${spaceId}` : `after ${debt.sourceName}`;
  log(state, `${payer.name} went bankrupt ${source}. ${unpaid}`, 'bankruptcy');
  log(state, `${payer.name} recovered at Base with ${CONFIG.startingCrystals} crystals from the bank.`, 'bankruptcy');
  if (credit) applyBankCredit(state, credit.recipient, credit.amount, 'Toll Share');
  return { obligation: updated, paid, remaining: 0, bankruptcy: Object.freeze({ paid, forgiven: remaining }) };
}

function finishObligationContinuation(state, kind, drawOptions) {
  if (kind === 'end-turn') {
    advanceTurn(state, state.activeParticipant, drawOptions);
    return { turnEnded: true };
  }
  const matchResult = checkBaseVictory(state, state.activeParticipant);
  prepareMovementDice(state, drawOptions);
  return { turnEnded: false, ...(matchResult && { matchResult }) };
}

/** Drain the FIFO at its action boundary. Combat records payments before calling this. */
export function settleObligations(state, drawOptions, { deferRoundLimit = false } = {}) {
  const result = { blocked: false, turnEnded: false, outcomes: [] };
  if (!hasPendingObligations(state)) return result;
  if (state.combatEncounter || state.equipmentDecision || state.combatResult) return { ...result, blocked: true, deferred: true };
  while (hasPendingObligations(state)) {
    const fresh = state.tollObligation?.status !== 'pending';
    const debt = fresh ? state.pendingObligations.shift() : state.tollObligation;
    const progress = state.obligationSettlement ??= { continuation: debt.continuation, activeBankrupt: false };
    const settled = settleDebtCash(state, debt, fresh);
    result.outcomes.push(settled);
    if (settled.bankruptcy) {
      result.bankruptcy = settled.bankruptcy;
      if (debt.debtor === state.activeParticipant) progress.activeBankrupt = true;
    }
    if (settled.blocked) return { ...result, blocked: true };
  }
  const { continuation, activeBankrupt } = state.obligationSettlement;
  state.obligationSettlement = null;
  state.phase = continuation.phase;
  const kind = activeBankrupt ? 'end-turn' : continuation.kind;
  const spellCombat = spellCombats.get(state);
  if (spellCombat && kind === 'end-turn' && !spellCombat.acknowledged) {
    spellCombat.endTurn = true;
    return result;
  }
  if (spellCombat?.acknowledged) finishSpellCombat(state, spellCombat, kind !== 'end-turn');
  if (state.spellLanding && kind === 'end-turn' && deferRoundLimit) {
    spellLandingCombatEnd.set(state, { drawOptions });
    return result;
  }
  if (kind !== 'end-turn' && kind !== 'base-victory') {
    if (!deferRoundLimit) finishLandingActions(state);
    prepareMovementDice(state, drawOptions);
    return result;
  }
  if (activeBankrupt && state.quickAction) cancelQuickAction(state, 'through bankruptcy');
  if (state.pendingDiscard) {
    obligationAfterDiscard.set(state, { kind, drawOptions });
    state.phase = PHASES.DRAW;
    return result;
  }
  // Let the player acknowledge the final combat outcome before closing the match at the round cap.
  if (kind === 'end-turn' && deferRoundLimit && isFinalTurn(state)) {
    return { ...result, turnEnded: true, finishFinalTurn: true };
  }
  return { ...result, ...finishObligationContinuation(state, kind, drawOptions) };
}

const hasShares = participant => CHAIN_ELEMENTS.some(element => participant.shares[element] > 0);

function pendingDebtFor(state, actor) {
  const debt = state.tollObligation;
  return !state.combatResult && state.phase === PHASES.PENDING_DEBT && debt?.status === 'pending' && debt.debtor === actor ? debt : null;
}

function effectObligations(losses, source, trigger) {
  return losses.map(loss => ({ ...loss, kind: trigger.kind, source, trigger }));
}

function liquidationOutcome(debt, cash) {
  const payment = Math.min(debt.remaining, cash);
  return { payment, remaining: debt.remaining - payment, excess: cash - payment };
}

function sameLiquidationOutcome(current, quote) {
  return ['payment', 'remaining', 'excess', 'bankrupt'].every(key => current[key] === quote[key]);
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
  if (current.price !== quote.price || current.quantityAfter !== quote.quantityAfter || !sameLiquidationOutcome(current, quote)) {
    return reject('The market, holdings or balance changed. Review a new quote.');
  }
  applyShareTrade(state, actor, current, 'liquidation');
  return { ok: true, ...settleObligations(state, drawOptions) };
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
  const territoryFields = ['instanceId', 'level', 'element', 'proceeds', 'collateralLoss'];
  const changes = ['chainsBefore', 'chainsAfter', 'changes', 'priceChanges'];
  if (!sameLiquidationOutcome(current, quote) || territoryFields.some(key => current[key] !== quote[key]) ||
      changes.some(key => JSON.stringify(current[key]) !== JSON.stringify(quote[key]))) {
    return reject('The territory, asset values or balance changed. Review a new quote.');
  }
  const tile = state.territories[current.spaceId];
  const payer = state.participants[actor];
  releaseOwnedTerritory(state, actor, current.spaceId, current.proceeds);
  log(state, `${payer.name} released space ${current.spaceId} (${tile.element}) for ${current.proceeds} crystals; its creature went to spent cards.`, 'liquidation');
  return { ok: true, ...settleObligations(state, drawOptions) };
}

function resolveLanding(state, event, spellResumePhase) {
  if (hasPendingObligations(state) || state.phase === PHASES.PENDING_DEBT || (state.lastLanding?.id ?? 0) >= event.id) return;
  state.lastLanding = Object.freeze(event);
  state.tollObligation = null;
  if (spellResumePhase) {
    state.phase = PHASES.LANDING;
    state.spellLanding = Object.freeze({ resumePhase: spellResumePhase });
  } else enterPhase(state, PHASES.LANDING);
  const { visitor, spaceId } = event;
  if (!spellResumePhase || state.postMovementActions) {
    if (spellResumePhase) state.commandSpaces = [];
    if (['base', 'checkpointA', 'checkpointB'].includes(MAP.spaces[spaceId].type)) {
      state.commandSpaces = Object.keys(state.territories).map(Number).filter(id => territoryOwner(state, id) === visitor);
    } else if (territoryOwner(state, spaceId) === visitor && !state.commandSpaces.includes(spaceId)) {
      state.commandSpaces.push(spaceId);
    }
  }
  const legacyLabel = SPACE_TYPES[MAP.spaces[spaceId].type].label;
  const label = state.setup ? state.territories[spaceId]?.element ?? legacyLabel : legacyLabel;
  log(state, `${name(state, visitor)} landed on space ${spaceId} (${label}).`, 'land',
    event.spellPhase && { spellActor: visitor, spellPhase: event.spellPhase, spellEvent: 'landing' });
  const owner = territoryOwner(state, spaceId);
  if (owner && owner !== visitor) {
    state.phase = PHASES.LANDING_DECISION;
    return { decision: state.lastLanding };
  }
  finishLandingActions(state);
  return { blocked: false, turnEnded: false };
}

export function getLandingDecision(state, actor) {
  const landing = state.lastLanding;
  if (hasPendingDecision(state) || state.phase !== PHASES.LANDING_DECISION ||
      state.activeParticipant !== actor || landing?.visitor !== actor) {
    return reject('No enemy landing decision for this participant.');
  }
  const territory = state.territories[landing.spaceId];
  const owner = territoryOwner(state, landing.spaceId);
  if (!owner || owner === actor) return reject('This land is not enemy-owned.');
  return { ok: true, landing, territory, owner, toll: landingToll(state, actor, landing.spaceId),
    invasionReason: invasionBlockReason(state, actor, landing.spaceId) };
}

/** Quote the toll once from the board at this landing, before any transfer. */
function chargeLandingToll(state, { id, visitor, spaceId }, drawOptions, deferRoundLimit = false, queueOnly = false) {
  const creditor = territoryOwner(state, spaceId);
  if (!creditor || creditor === visitor) return { toll: null, blocked: false, turnEnded: false };
  const amount = landingToll(state, visitor, spaceId);
  if (creatureRuleGates(state.territories[spaceId].creature.instance.cardId)?.doesNotClaimTolls) {
    return { toll: amount, blocked: false, turnEnded: false };
  }
  const [obligation] = enqueueObligations(state, [{ kind: 'toll', landingId: id, debtor: visitor, creditor, spaceId, amount,
    source: { name: 'Landing toll', controller: creditor, spaceId }, trigger: { kind: 'landing', landingId: id, spaceId } }],
  { kind: queueOnly ? 'combat' : 'landing', phase: state.phase });
  return queueOnly ? { toll: amount, obligation } : { toll: amount, ...settleObligations(state, drawOptions, { deferRoundLimit }) };
}

export function payLandingToll(state, actor, landing, drawOptions) {
  const decision = getLandingDecision(state, actor);
  if (!decision.ok || decision.landing !== landing) return reject('That landing decision is no longer current.');
  state.phase = PHASES.LANDING;
  const result = chargeLandingToll(state, landing, drawOptions);
  finishLandingActions(state);
  return { ok: true, ...result };
}

function checkInvasionBattle(state, actor, instanceId, cardsById, discardInstanceIds) {
  const decision = getLandingDecision(state, actor);
  if (!decision.ok) return decision;
  const allowanceReason = boardAllowanceReason(state, 'summon');
  if (allowanceReason) return reject(allowanceReason);
  if (decision.invasionReason) return reject(decision.invasionReason);
  const quote = checkDeployment(state, actor, decision, instanceId, cardsById, discardInstanceIds, true);
  if (!quote.ok) return quote;
  // The invasion removes the creature and required payment copies before equipment.
  // A preview can account for the count even before specific discard copies are selected.
  const participant = state.participants[actor];
  const removed = new Set([quote.instance, ...quote.discards]);
  const remaining = participant.hand.filter(copy => !removed.has(copy));
  const projected = { ...state, participants: { ...state.participants, [actor]: {
    ...participant, crystals: participant.crystals - quote.cost,
    hand: quote.awaitingDiscards ? remaining.slice(quote.discardCount) : remaining,
  } } };
  const battle = describeLandingCombat(projected, decision.landing, quote.instance, quote.definition, cardsById, quote.cost);
  return { ...quote, battle };
}

export function checkInvasion(state, actor, instanceId, cardsById, discardInstanceIds) {
  const quote = checkInvasionBattle(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!quote.ok) return quote;
  const { battle, instance, cost, price, discardCount, discardOptions, discards, awaitingDiscards } = quote;
  return { ok: true, encounter: prepareCombat(battle), spaceId: battle.spaceId, instance, cost, price,
    discardCount, discardOptions, discards, awaitingDiscards, ...entryEffects(state, quote.definition.id) };
}

export function commitInvasion(state, actor, landing, instanceId, cardsById, discardInstanceIds, expected) {
  if (state.lastLanding !== landing) return reject('That landing decision is no longer current.');
  const quote = checkInvasionBattle(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!quote.ok) return quote;
  if (quote.awaitingDiscards) return reject('Choose the required cards to discard before invading.');
  const { battle } = quote;
  if (expected && (!sameDeploymentQuote(expected, { ...quote, spaceId: battle.spaceId }) ||
      !sameCardQuote(expected.encounter?.defender.instance, battle.defender.instance))) return reject('The invasion changed. Preview it again.');
  const player = state.participants[actor];
  payDeployment(state, actor, quote);
  spendBoardAllowance(state, 'summon');
  const actionDetails = usesPhase40(state) ? { turnAllowance: 'summon', actor } :
    state.postMovementActions && state.spellLanding ? { postMovementEvent: 'board', actor } : undefined;
  log(state, `${player.name} invaded space ${battle.spaceId} with ${quote.definition.name} for ${battle.cost} crystals${discardSummary(quote)}.`, 'combat', actionDetails);
  return beginEquipment(state, battle);
}

function beginEquipment(state, battle) {
  // The phase and current decision reserve the destination until settlement.
  state.phase = PHASES.EQUIPMENT;
  sealedEquipment.set(state, {});
  state.equipmentDecision = Object.freeze({ battle, role: 'invader', actor: battle.invader.controller });
  return { ok: true, battle };
}

function beginSpellCombat(state, quote, battle, resumePhase, options) {
  const { caster, instanceId } = battle.spellCombat;
  spellCombats.set(state, {
    id: `spell-combat:${state.matchId}:${state.round}:${state.turnIndex}:${instanceId}`,
    matchId: state.matchId, round: state.round, turnIndex: state.turnIndex, turnOwner: state.activeParticipant,
    caster, source: quote.instance, cost: quote.cost, resumePhase,
    disposition: quote.spell.returnsToDeck ? 'draw-pile' : 'spent', battle, options, acknowledged: false, endTurn: false,
  });
  return beginEquipment(state, battle);
}

function returnCastSpell(state, caster, instance, { rng = Math.random, project = false } = {}) {
  const participant = state.participants[caster];
  returnSpentToDrawPile(participant, instance, { rng, project });
  log(state, `${participant.name} returned Cart Ride to their draw pile.`, 'spell', {
    action: 'spell-returned', actor: caster, sourceCardId: instance.cardId, sourceInstanceId: instance.instanceId,
    zone: 'draw-pile', drawCount: project ? participant.drawCount : participant.drawPile.length,
  });
}

function finishSpellCombat(state, continuation, resumeTurn = true) {
  if (spellCombats.get(state) !== continuation || hasPendingObligations(state) || state.pendingDiscard || state.combatResult ||
      state.matchId !== continuation.matchId || state.round !== continuation.round || state.turnIndex !== continuation.turnIndex ||
      state.activeParticipant !== continuation.turnOwner) return;
  spellCombats.delete(state);
  if (continuation.disposition === 'draw-pile') returnCastSpell(state, continuation.caster, continuation.source, continuation.options);
  if (resumeTurn) resumeSpellPhase(state, continuation.resumePhase, continuation.options);
  log(state, `${name(state, continuation.caster)} completed the spell invasion${resumeTurn ? ' and resumed the turn' : ''}.`, 'spell', {
    action: 'spell-combat-resolved', continuationId: continuation.id, actor: continuation.caster,
    sourceInstanceId: continuation.source.instanceId, sourceCardId: continuation.source.cardId,
    phase: resumeTurn ? continuation.resumePhase : PHASES.END,
  });
}

export function commitAttachment(state, actor, spaceId, instanceId, cardsById, expected) {
  if (!canChoosePostMovement(state, actor) || state.quickAction) {
    return reject('Equipment is available after landing decisions on your turn.');
  }
  const quote = quoteAttachment(state, actor, spaceId, instanceId, cardsById);
  if (!quote.ok) return quote;
  if (expected && (!expected.ok || expected.spaceId !== spaceId ||
    expected.instance.instanceId !== quote.instance.instanceId || expected.bearer.instanceId !== quote.bearer.instanceId ||
    expected.cost !== quote.cost || expected.displaced?.instance.instanceId !== quote.displaced?.instance.instanceId)) {
    return reject('The bearer, item or cost changed. Review the attachment again.');
  }
  const { instance, category, cost, bearer, displaced } = quote;
  const participant = state.participants[actor];
  const creature = state.territories[spaceId].creature;
  discardAttachment(state, creature);
  participant.crystals -= cost;
  participant.hand.splice(participant.hand.indexOf(instance), 1);
  creature.attachment = Object.freeze({ instance, category, owner: actor, bearerId: bearer.instanceId, pricePaid: cost });
  if (state.selectedInstanceId === instanceId) state.selectedInstanceId = null;
  spendTurnAllowance(state, 'equipment');
  const replacement = displaced ? ` and discarded ${cardsById[displaced.instance.cardId].name}` : '';
  log(state, `${participant.name} equipped ${cardsById[instance.cardId].name} on ${cardsById[bearer.cardId].name} at space ${spaceId} for ${cost} C${replacement}.`,
    'equipment', { action: 'equipment-attached', actor, sourceCardId: instance.cardId, sourceInstanceId: instanceId,
      bearerId: bearer.instanceId, spaceId, cost, turnAllowance: 'equipment', replaced: displaced?.instance.instanceId ?? null });
  return { ...quote, attachment: creature.attachment };
}

export function commitEquipment(state, actor, decision, instanceId, cardsById, rng = Math.random, expected) {
  if (!decision || state.phase !== PHASES.EQUIPMENT || state.equipmentDecision !== decision || decision.actor !== actor) {
    return reject('This equipment decision is no longer available for this participant.');
  }
  const { battle, role } = decision;
  const sealed = sealedEquipment.get(state);
  if (!sealed || Object.hasOwn(sealed, role)) return reject('This equipment choice is already committed.');
  const choice = checkEquipment(state.participants[actor], battle[role].cardId, instanceId, cardsById, state,
    enteringCombatStatus(battle, role), battle[role].attachment);
  if (!choice.ok) return choice;
  if (expected && (!expected.ok || !sameEquipmentQuote(expected.equipment, choice.equipment))) {
    return reject('The equipment cost or card changed. Choose again.');
  }
  if (role === 'invader') {
    sealed.invader = choice.equipment;
    state.equipmentDecision = Object.freeze({ battle, role: 'defender', actor: battle.defender.controller });
    return { ok: true };
  }

  const loadout = { invader: sealed.invader, defender: choice.equipment };
  if (sealed.invader) {
    const invader = state.participants[battle.invader.controller];
    const current = checkEquipment(invader, battle.invader.cardId, sealed.invader.instance.instanceId, cardsById, state,
      enteringCombatStatus(battle, 'invader'), battle.invader.attachment);
    if (!current.ok || !sameEquipmentQuote(sealed.invader, current.equipment)) {
      delete sealed.invader;
      state.equipmentDecision = Object.freeze({ battle, role: 'invader', actor: battle.invader.controller });
      return reject('The equipment options changed. Choose again.');
    }
    loadout.invader = current.equipment;
  }
  const beforeCombat = resolveBeforeCombat(battle, loadout, ({ outcomes }) => sampleCreatureOutcome(outcomes, rng));
  const setupRolls = sampleCombatSetup(battle, loadout, rng, beforeCombat);
  const encounter = prepareCombat(battle, loadout, { setupRolls, beforeCombat });
  // Both commitments are now locked. Apply them without any intermediate render.
  for (const side of ['invader', 'defender']) {
    const item = loadout[side];
    if (!item) continue;
    const owner = state.participants[battle[side].controller];
    owner.crystals -= item.cost;
    owner.hand.splice(owner.hand.indexOf(item.instance), 1);
    if (state.selectedInstanceId === item.instance.instanceId) state.selectedInstanceId = null;
  }
  for (const { controller, instance } of encounter.equipmentConsumedBeforeCombat) {
    state.participants[controller].spent.push(instance);
  }
  if (battle.defender.attachment) delete state.territories[battle.spaceId].creature.attachment;
  if (encounter.equipmentEvents.some(event => event.type === 'permanent_transformation' && event.role === 'defender')) {
    transformBoardCreature(state, battle.spaceId, encounter.defender.identity.permanentDefinition);
  }
  state.combatEncounter = encounter;
  sealedEquipment.delete(state);
  state.equipmentDecision = null;
  state.phase = PHASES.COMBAT;
  return { ok: true, encounter: state.combatEncounter };
}

function resolveCombatHandEffect(state, { type, controller, count = 1, instance, cardId }, discardDecisions, rng) {
  const participant = state.participants[controller];
  if (type === 'fresh-return') return { to: returnToHand(participant, instance, HAND_LIMIT) };
  if (type === 'remove-matching-copies' || type === 'redraw-hand') {
    let result;
    if (type === 'remove-matching-copies') {
      result = removeMatchingCardCopies(state, controller, cardId);
      if (usesPhase40(state)) result = { handRemovedCount: result.handRemoved.length, pileRemoved: result.pileRemoved };
    } else {
      const discarded = participant.hand.slice();
      for (const card of discarded) discardHandCard(state, controller, card.instanceId);
      applyCardEffectDraw(participant, count, { handLimit: HAND_LIMIT });
      result = { discarded: Object.freeze(discarded), drawn: Object.freeze(participant.hand.slice()) };
      if (usesPhase40(state)) result = { discardedCount: discarded.length, drawnCount: participant.hand.length };
    }
    // An earlier combat draw can have queued an overflow which this hand change resolves.
    if (participant.hand.length <= HAND_LIMIT) {
      for (let i = discardDecisions.length - 1; i >= 0; i--) {
        if (discardDecisions[i].actor === controller) discardDecisions.splice(i, 1);
      }
    }
    return result;
  }
  const drawCount = combatDrawCount(type, count, participant.hand.length, HAND_LIMIT);
  if (drawCount !== null) {
    const { drawn, pendingDiscard } = applyCardEffectDraw(participant, drawCount, { handLimit: HAND_LIMIT });
    if (pendingDiscard) discardDecisions.push(pendingDiscard);
    return { count: drawn };
  }
  const destroyed = [];
  while (destroyed.length < count && participant.hand.length) {
    const { hand } = participant;
    const selected = hand[hand.length === 1 ? 0 : Math.floor(rng() * hand.length)];
    destroyed.push(discardHandCard(state, controller, selected.instanceId));
  }
  return { count: destroyed.length, ...(!usesPhase40(state) && { destroyed: Object.freeze(destroyed) }) };
}

function battlePaymentSnapshot(obligation, outcomes) {
  const outcome = outcomes.find(item => item.obligation.id === obligation.id);
  if (!outcome) return { status: 'queued', paid: 0, remaining: obligation.amount };
  if (outcome.bankruptcy) return { status: 'bankruptcy', ...outcome.bankruptcy, remaining: 0 };
  const { paid, remaining } = outcome;
  return { status: remaining ? 'pending' : 'paid', paid, remaining };
}

function combatCheckpoint(state, encounter) {
  // These are the mutable inputs used before settlement. Keep immutable card
  // instances shared across snapshots so each card still identifies one copy.
  const fighters = [encounter.invader.instanceId, encounter.defender.instanceId];
  const participants = Object.fromEntries(Object.entries(state.participants).map(([id, participant]) => [id, {
    id, name: participant.name, crystals: participant.crystals, shares: { ...participant.shares },
    hand: participant.hand.slice(), drawPile: participant.drawPile.slice(), spent: [],
  }]));
  const territories = Object.fromEntries(Object.entries(state.territories).map(([id, tile]) => [id, {
    ...tile, creature: tile.creature && { ...tile.creature },
  }]));
  return {
    matchId: state.matchId, rulesVersion: state.rulesVersion, round: state.round, activeParticipant: state.activeParticipant, phase: PHASES.COMBAT,
    selectedInstanceId: state.selectedInstanceId, marketAdjustments: state.marketAdjustments, participants, territories,
    destructionCount: state.destructionCount, creatureDeaths: state.creatureDeaths.filter(({ instance }) => fighters.includes(instance.instanceId)),
    destructionHistory: [], log: [],
  };
}

function initializeCombat(state, encounter, drawOptions, battleId, recovery) {
  const combat = { state, encounter, drawOptions, recovery, discardDecisions: [], loggedEvents: 0 };
  const sample = drawOptions?.rng ?? Math.random;
  const rng = () => {
    if (combat.replay) {
      const value = recovery.randomSamples[combat.replay.randomIndex++];
      if (value === undefined) throw new Error('Missing committed combat random sample.');
      return value;
    }
    const value = sample();
    recovery?.randomSamples.push(value);
    return value;
  };
  combat.resolution = startCombatResolution(encounter, {
    rng, getShareState: () => combat.state, battleId,
    createReplacementCard(cardId) {
      if (combat.replay) {
        const card = recovery.generatedCards[combat.replay.cardIndex++];
        if (card?.cardId !== cardId) throw new Error('Missing committed combat replacement.');
        return card;
      }
      const card = createMatchCard(cardId, combat.state);
      recovery?.generatedCards.push(card);
      return card;
    },
    commitDeathBatch: progress => { combat.committed = commitCombatProgress(combat.state, encounter, progress, combat.committed); },
    applyHandEffect: effect => resolveCombatHandEffect(combat.state, effect, combat.discardDecisions, rng),
  });
  return combat;
}

export function completeInvasion(state, encounter, drawOptions) {
  if (!encounter || state.phase !== PHASES.COMBAT || state.combatEncounter !== encounter) return reject('This encounter is no longer pending.');
  let combat = combatBeforeSettlement.get(state);
  if (!combat) {
    const sequence = nextMatchSequence(state, 'battle') ?? state.battleHistory.length + 1;
    const battleId = `${state.matchId}:combat:${sequence}`;
    const recovery = state.matchSequences && {
      battleId, checkpoint: combatCheckpoint(state, encounter), actions: [], randomSamples: [], generatedCards: [],
    };
    combat = initializeCombat(state, encounter, drawOptions, battleId, recovery);
    combatBeforeSettlement.set(state, combat);
    const cardName = id => drawOptions?.cardsById?.[id]?.name;
    const actorName = state.matchSequences ? id => name(state, id) : undefined;
    for (const event of [...(encounter.equipmentEvents ?? []), ...(encounter.formEvents ?? [])]) {
      log(state, combatEffectText(event, encounter, false, cardName, actorName), 'combat-effect');
    }
  }
  return advanceCombat(state, combat);
}

function controllerChoiceOption(decision, actor, optionId) {
  if (decision.controller !== actor) return undefined;
  const matches = decision.options.filter(option => option.id === optionId);
  return matches.length === 1 ? matches[0] : undefined;
}

export function commitCombatChoice(state, actor, decisionId, optionId) {
  const choice = state.combatChoice;
  const combat = combatBeforeSettlement.get(state);
  if (state.phase !== PHASES.COMBAT_CHOICE || !choice || choice.id !== decisionId || choice.controller !== actor ||
    choice !== combat?.pendingChoice || combat.encounter !== state.combatEncounter) {
    return reject('This combat choice is no longer available for this participant.');
  }
  if (!controllerChoiceOption(choice, actor, optionId)) return reject('Choose a current legal combat option.');
  return advanceCombat(state, combat, optionId);
}

function syncSuspendedDefenderForm(state, encounter, events) {
  const change = events.findLast(event => event.type === 'permanent_transformation' && event.role === 'defender');
  const { spaceId } = encounter;
  if (!change || state.territories[spaceId]?.creature?.instance.instanceId !== change.instanceId) return;
  transformBoardCreature(state, spaceId, encounter.cardDefinitions?.[change.toCardId]);
}

function advanceCombat(state, combat, optionId) {
  const { encounter, discardDecisions, drawOptions } = combat;
  if (combat.pendingChoice && optionId === undefined) return showCombatChoice(state, combat);
  if (!combat.fight) {
    const step = combat.resolution.advance(optionId);
    if (!step) return reject('Choose a current legal combat option.');
    if (!combat.replay) combat.recovery?.actions.push({ kind: 'advance', optionId: optionId ?? null });
    combat.pendingChoice = null;
    const resolved = step.fight ?? step.progress;
    const cardName = id => drawOptions?.cardsById?.[id]?.name;
    const actorName = state.matchSequences ? id => name(state, id) : undefined;
    const newEvents = resolved.events.slice(combat.loggedEvents);
    for (const event of newEvents) {
      // Replacement battles log their confirmed deaths before the replacement can enter the log.
      const destruction = event.type === 'death_checkpoint';
      if (destruction && !event.defeated?.cardName) continue;
      const text = combatEffectText(event, encounter, false, cardName, actorName);
      if (text) log(state, text, destruction ? 'destroy' : 'combat-effect');
    }
    combat.loggedEvents = resolved.events.length;
    if (step.choice) {
      syncSuspendedDefenderForm(state, encounter, newEvents);
      combat.committed = commitCombatProgress(state, encounter, resolved, combat.committed);
      combat.pendingChoice = Object.freeze({ ...step.choice, record: recordCombatProgress(encounter, resolved) });
      state.combatChoice = null;
      if (suspendForCardEffectDiscards(state, discardDecisions.splice(0), PHASES.COMBAT)) {
        return { ok: true, awaitingDiscard: true };
      }
      return showCombatChoice(state, combat);
    }
    combat.fight = step.fight;
    state.combatChoice = null;
    state.phase = PHASES.COMBAT;
    if (suspendForCardEffectDiscards(state, discardDecisions, PHASES.COMBAT)) {
      syncSuspendedDefenderForm(state, encounter, newEvents);
      return { ok: true, awaitingDiscard: true };
    }
  }
  if (combat.replay) throw new Error('A suspended combat transcript cannot contain settlement.');
  combatBeforeSettlement.delete(state);
  const { fight } = combat;
  const settlement = settleCombat(state, encounter, fight, HAND_LIMIT, drawOptions?.rng, combat.committed);
  if (!fight.gear) {
    const equipmentReturns = new Set(settlement.equipmentReturns.map(item => item.instanceId));
    const consumed = [...(encounter.equipmentConsumedBeforeCombat ?? [])];
    for (const entry of fight.replacementEquipment ?? []) {
      state.participants[entry.controller].spent.push(entry.instance);
      consumed.push(entry);
    }
    for (const role of ['invader', 'defender']) {
      const { equipment, controller } = fight[role];
      if (equipment && !equipmentReturns.has(equipment.instance.instanceId)) {
        state.participants[controller].spent.push(equipment.instance);
        consumed.push({ role, controller, instance: equipment.instance, reason: 'spent' });
      }
    }
    settlement.equipmentConsumptions = Object.freeze(consumed.map(({ instance, ...entry }) => Object.freeze({ ...entry, ...instance })));
  }
  state.combatEncounter = null;
  state.phase = PHASES.LANDING;
  const { spaceId, defender } = encounter;
  const { outcome, returned, deaths, owner } = settlement;
  for (const death of deaths) {
    if (!death.defeated?.cardName) log(state, `${name(state, death.controller)} lost a creature in combat at space ${spaceId}.`, 'destroy');
  }
  for (const item of settlement.equipmentReturns) {
    const destination = { deck: 'its draw pile', hand: 'its hand', spent: 'spent cards because its hand was full' }[item.to];
    log(state, `${name(state, item.controller)} returned its equipment to ${destination}.`, 'combat-effect');
  }
  const summary = outcome === 'captured' ? `${name(state, owner)} captured space ${spaceId} at level ${state.territories[spaceId].level}.` :
    outcome === 'vacant' ? `Space ${spaceId} became vacant.` : `${name(state, defender.controller)} held space ${spaceId}.`;
  log(state, summary + (returned ? ` The invader returned as a fresh card ${returned === 'spent' ? 'and was discarded.' : 'in hand.'}` : ''), 'combat');
  const entry = outcome === 'captured' && landingCaptureEntryDefinition(encounter, state.territories[spaceId]);
  if (entry) resolveNormalEntry(state, owner, spaceId, entry);
  const combatObligations = fight.obligations ? enqueueObligations(state, fight.obligations,
    { kind: 'combat', phase: PHASES.LANDING }) : [];
  const tollObligation = encounter.kind === INVASION.LANDING ?
    chargeLandingToll(state, encounter.landing, drawOptions, true, true).obligation : null;
  const { outcomes, ...resolution } = settleObligations(state, drawOptions, { deferRoundLimit: true });
  const payment = { toll: tollObligation?.amount ?? null, ...resolution };
  const tollResolution = tollObligation && battlePaymentSnapshot(tollObligation, outcomes);
  const combatObligationOutcomes = combatObligations.map(obligation => Object.freeze({ obligation,
    ...battlePaymentSnapshot(obligation, outcomes) }));
  const record = recordBattle(encounter, fight, settlement, state.territories[spaceId], { ...payment, tollResolution, combatObligationOutcomes });
  state.battleHistory.push(record);
  state.combatResult = Object.freeze({ encounter, fight, ...settlement, ...payment, summary, record });
  return { ok: true, ...payment };
}

/** Capture one suspended battle, without its live generator or rule closures. */
export function captureCombatContinuation(state) {
  const combat = combatBeforeSettlement.get(state);
  if (!combat) return undefined;
  if (!combat.recovery) throw new Error('This combat was started without recoverable state.');
  return { ...combat.recovery, committed: combat.committed, pendingChoice: combat.pendingChoice, loggedEvents: combat.loggedEvents };
}

/** Rebuild the battle iterator in an isolated board and rebind it at the saved boundary. */
export function restoreCombatContinuation(state, saved, drawOptions) {
  if (!saved) return;
  const { committed, pendingChoice, loggedEvents, ...recovery } = saved;
  const encounter = state.combatEncounter;
  if (!encounter) throw new Error('Combat continuation has no encounter.');
  const scratch = { ...combatCheckpoint(recovery.checkpoint, encounter), combatEncounter: encounter };
  const battle = initializeCombat(scratch, encounter, drawOptions, recovery.battleId, recovery);
  battle.replay = { randomIndex: 0, cardIndex: 0 };
  for (const action of recovery.actions) {
    const result = action.kind === 'advance' ? advanceCombat(scratch, battle, action.optionId ?? undefined) :
      discardCard(scratch, action.actor, action.instanceId, action.drawId);
    if (!result.ok) throw new Error('Combat transcript contains an invalid committed action.');
  }
  if (battle.replay.randomIndex !== recovery.randomSamples.length || battle.replay.cardIndex !== recovery.generatedCards.length ||
    battle.loggedEvents !== loggedEvents || JSON.stringify(battle.pendingChoice) !== JSON.stringify(pendingChoice) ||
    JSON.stringify(battle.committed) !== JSON.stringify(committed) ||
    JSON.stringify(scratch.pendingDiscard ?? null) !== JSON.stringify(state.pendingDiscard ?? null)) {
    throw new Error('Combat transcript did not reproduce its saved decision boundary.');
  }
  battle.state = state;
  battle.committed = committed;
  battle.pendingChoice = pendingChoice;
  battle.replay = null;
  combatBeforeSettlement.set(state, battle);
}

function showCombatChoice(state, combat) {
  state.combatChoice = combat.pendingChoice;
  state.phase = PHASES.COMBAT_CHOICE;
  return { ok: true, awaitingChoice: true };
}

export function acknowledgeCombat(state, result) {
  if (!result || state.combatResult !== result) return false;
  state.combatResult = null;
  const continuation = spellCombats.get(state);
  if (continuation && result.encounter.spellCombat === continuation.battle.spellCombat) {
    continuation.acknowledged = true;
    finishSpellCombat(state, continuation, !continuation.endTurn);
    if (continuation.endTurn) advanceTurn(state, continuation.turnOwner, continuation.options);
  } else if (spellLandingCombatEnd.has(state)) {
    const { drawOptions } = spellLandingCombatEnd.get(state);
    spellLandingCombatEnd.delete(state);
    advanceTurn(state, state.activeParticipant, drawOptions);
  } else if (result.finishFinalTurn) advanceTurn(state, state.activeParticipant);
  else finishLandingActions(state);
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
    ...(state.rulesVersion !== undefined && { rulesVersion: state.rulesVersion }),
    ...(state.victoryTarget !== undefined && { victoryTarget: state.victoryTarget }),
    participants: Object.freeze({ player: snapshot('player'), rival: snapshot('rival') }) });
  state.matchResult = result;
  state.phase = PHASES.FINISHED;
  state.activeParticipant = null;
  if (usesPhase40(state)) state.extraDieFor = null;
  state.commandSpaces = [];
  state.quickAction = null;
  state.spellLanding = null;
  state.movement = state.exchangeVisit = state.pendingDiscard = state.tollObligation = null;
  state.pendingObligations = [];
  state.obligationSettlement = null;
  obligationAfterDiscard.delete(state);
  state.equipmentDecision = state.combatEncounter = state.combatChoice = state.combatResult = null;
  sealedEquipment.delete(state);
  combatBeforeSettlement.delete(state);
  privatePileChoices.delete(state);
  spellCombats.delete(state);
  spellLandingCombatEnd.delete(state);
  log(state, `${winner ? `${name(state, winner)} wins` : 'Match drawn'} · ${reason}.`, 'system');
  return result;
}

export function concedeMatch(state, actor = 'player', { allowSetup = false } = {}) {
  const duringSetup = allowSetup && state.phase === PHASES.SETUP && state.setup?.status === 'placing-tokens';
  if (!Object.hasOwn(state.participants, actor) || state.matchResult || (state.activeParticipant === null && !duringSetup)) {
    return reject('No active match to concede.');
  }
  const winner = Object.keys(state.participants).find(id => id !== actor);
  return { ok: true, matchResult: commitMatchResult(state, 'concession', winner) };
}

/** Development shortcut: immediately award the Player a victory. */
export function devSkipToVictory(state) {
  if (state.matchResult || state.activeParticipant === null) return reject('No active match.');
  if (combatBeforeSettlement.get(state)?.pendingChoice) return reject('Resolve the combat choice first.');
  if (privatePileChoices.has(state)) return reject('Resolve the private pile choice first.');
  return { ok: true, matchResult: commitMatchResult(state, 'dev-victory', 'player') };
}

function checkBaseVictory(state, actor) {
  if (!actor || state.activeParticipant !== actor || hasPendingObligations(state) || state.pendingDiscard) return null;
  const economy = deriveEconomy(state);
  if (economy.participants[actor].totalPower < victoryTarget(state)) return null;
  return commitMatchResult(state, 'base-victory', actor, economy);
}

function log(state, text, kind = 'info', details) {
  state.log.push({ round: state.round, text, kind, ...details });
}

function name(state, id) {
  return state.participants[id].name;
}

/** Unbiased coin flip to pick who goes first. `rng` must return a value in [0, 1). */
export function chooseTurnOrder(state, rng = Math.random, drawOptions) {
  if (state.matchResult || state.activeParticipant !== null || state.setup) return;
  recordTurnOrder(state, rng() < 0.5 ? 'player' : 'rival');
  beginFirstTurn(state, drawOptions);
}

/** Record the committed coin result without drawing or entering the first turn. */
export function commitTurnOrder(state, first) {
  if (state.matchResult || state.activeParticipant !== null || state.turnOrder.length || !Object.hasOwn(state.participants, first)) {
    return reject('Turn order cannot be committed.');
  }
  recordTurnOrder(state, first);
  return { ok: true };
}

function recordTurnOrder(state, first) {
  state.turnOrder = first === 'player' ? ['player', 'rival'] : ['rival', 'player'];
  state.turnIndex = 0;
  state.round = 1;
  log(state, `Coin flip: ${name(state, first)} goes first.`, 'system');
}

export function beginFirstTurn(state, drawOptions) {
  if (state.matchResult || state.activeParticipant !== null || state.turnOrder.length !== 2 ||
      (state.setup && state.setup.status !== 'finalized')) return reject('The first turn cannot begin.');
  beginTurn(state, drawOptions);
  return { ok: true };
}

/** Called only when a new turn is committed. No view or discard re-enters it. */
function beginTurn(state, drawOptions) {
  const id = state.turnOrder[state.turnIndex];
  state.activeParticipant = id;
  beginTurnAllowances(state, id);
  state.hasRolled = false;
  state.boardActionUsed = false;
  state.boardActionsFinished = false;
  if (state.postMovementActions) {
    state.postMovementSpellUsed = false;
    state.postMovementExtraCast = false;
    state.postMovementPassed = false;
  }
  state.quickAction = null;
  state.spellLanding = null;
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
    const drawCount = hasGlobalEffect(state, 'bounty') ? 2 : 1;
    const overflowDrawIds = [];
    for (let index = 0; index < drawCount; index += 1) {
      if (participant.drawPile.length === 0) {
        participant.drawPile = buildDrawPile(id, decks, drawOptions?.shuffleRng, state);
        log(state, `${participant.name} shuffled a fresh draw pile.`, 'draw');
      }
      const drawn = participant.drawPile.pop();
      participant.hand.push(drawn);
      log(state, `${participant.name} drew a card (${participant.hand.length} in hand).`, 'draw');
      if (participant.hand.length > HAND_LIMIT) overflowDrawIds.push(drawn.instanceId);
    }
    if (overflowDrawIds.length) {
      const [drawId, ...subsequentDrawIds] = overflowDrawIds;
      state.pendingDiscard = { actor: id, drawId, ...(subsequentDrawIds.length && { subsequentDrawIds }) };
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
  const { phase } = state;
  const used = usesPhase40(state) ? state.turnAllowances?.spell : state.postMovementSpellUsed;
  const available = phase === PHASES.POST_MOVE ? !state.postMovementPassed && (!used || state.postMovementExtraCast) :
    phase === PHASES.SECOND_SPELL || (phase === PHASES.SPELL && !state.hasRolled);
  return available && Object.hasOwn(state.participants, actor) && state.activeParticipant === actor &&
    !state.quickAction && !state.spellLanding && !hasPendingDecision(state);
}

export function passSpell(state, actor, options) {
  if (!isSpellPhase(state.phase) || !canUseSpellPhase(state, actor)) return reject('The spell phase is not available.');
  const spellPhase = state.phase;
  resumeSpellPhase(state, spellDestination(spellPhase), options);
  const label = spellPhase === PHASES.SECOND_SPELL ? 'second spell phase' : 'spell phase';
  log(state, `${name(state, actor)} passed the ${label}.`, 'spell', state.legacySingleSpellPhase ? undefined :
    { spellPhase, spellActor: actor, spellEvent: 'pass' });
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
  const phase = spellContext(state.phase);
  if (spell.family) return DIRECT_SPELL_FAMILIES[spell.family].targets(state, actor, spell, cardsById, { ...options, spellPhase: phase });
  const { cost } = options;
  const { effect, scope } = spell;
  const caster = state.participants[actor];
  if (effect === 'transport') return transportationTargets(state, actor, spell, { postMovement: phase === PHASES.SECOND_SPELL });
  if (usesPhase40(state) && ['sprint', 'drag'].includes(spell.statusId)) {
    return Object.keys(state.participants).map(id => quoteDiceBagEffect(state, actor, id, spell.statusId, phase === PHASES.SPELL));
  }
  if (effect === 'movement-status') return Object.values(state.participants).map(p => ({
    id: p.id, label: p.name, previousStatus: getParticipantStatus(p, spell.statusId),
  }));
  if (effect === 'lap') return [{ id: actor, label: caster.name, gain: lapSpellMultiplier(state, actor) * spell.amount }];
  if (effect === 'wallet') {
    const targets = scope === 'caster' ? [caster] : Object.values(state.participants);
    return targets.filter(p => scope !== 'opposing-player' || p.id !== actor)
      .map(p => ({ id: p.id, label: p.name, wallet: spellWalletChange(state, actor, p, spell, cost) }));
  }
  if (effect === 'shatter') {
    if (usesPhase40(state)) return privateHandTargets(state, actor, SHATTER_HAND_EFFECT);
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
    const damage = effect === 'bolt' ? boardEffectDamage(state, spell.amount) : 0;
    const after = protectionReason ? health : effect === 'heal' ? maxHealth : effect === 'destroy' ? 0 : Math.max(0, health - damage);
    return [{ id: spaceId, controller, instance, definition, health, maxHealth, after,
      label, ...(effect === 'bolt' && { damage }), ...(protectionReason && { protectionReason, summary: protectionReason }) }];
  });
}

export function checkSpell(state, actor, instanceId, cardsById, discardInstanceIds) {
  if (!canUseSpellPhase(state, actor)) return reject((state.activeParticipant === actor && state.phase === PHASES.POST_MOVE &&
    turnAllowanceReason(state, 'spell')) || 'Spells can only be cast during a spell phase on your turn.');
  const caster = state.participants[actor];
  const instance = caster.hand.find(card => card.instanceId === instanceId);
  const definition = matchCardDefinition(state, cardsById?.[instance?.cardId]);
  if (definition?.kind !== 'spell') return reject('Choose a spell from your hand.');
  const spell = spellEffect(definition.id);
  if (!spell) return reject('This spell does not have a registered effect.');
  if (usesPlaytestRules(state) && spell.oncePerTurn && state.turnAllowances?.[spell.oncePerTurn]) {
    return reject(`${definition.name} has already been cast this turn.`);
  }
  const poolIssue = spell.randomCreature && generalCreaturePoolIssue(cardsById);
  if (poolIssue) return reject(poolIssue);
  const targetRestriction = instantPlayerTargetRestriction(state, spell, { channel: 'spell', definition });
  if (targetRestriction) return reject(targetRestriction);
  const price = quoteCardCost(state, actor, definition, cardsById, CARD_USE.SPELL);
  const { cost } = price;
  if (caster.crystals < cost) return { ...reject(`Requires ${cost} C; only ${caster.crystals} C available.`), cost, price };
  const requirements = quoteCardUseRequirements(definition.spellRequirements, caster.hand, instance,
    element => ownedTerrainCount(state, actor, element), discardInstanceIds);
  if (!requirements.ok) return requirements;
  const blockedTargets = [];
  const targets = spellTargets(state, actor, spell, cardsById, { instance, cost, discards: requirements.discards,
    onTargetBlocked: (id, reason, label) => blockedTargets.push({ id, reason, label }),
  });
  if (!targets.length) {
    const target = (spell.family || spell.targetLabel) && spellTargetLabel(spell);
    if (blockedTargets.length) return { ok: false, reason: blockedTargets[0].reason, blockedTargets };
    return reject(target ? `No legal target. This spell requires ${target[0].toLowerCase()}${target.slice(1)}.` : 'No legal target.');
  }
  return { ...requirements, instance, definition, spell, effect: spell.effect, statusId: spell.statusId, cost, price, targets,
    blockedTargets, extraCast: Boolean(spell.extraCast) };
}

function reservedEffectRecord(definition, effect) {
  if (definition.rarity !== 'Special' || !effect) return undefined;
  const { changes, drawn, gains, theft, marketChanges, statusChanges, negated, sourceDestroyed } = effect;
  return {
    ...(changes && { board: changes.map(({ id, owner, kind, before, after }) => ({ id, owner, kind, before, after })) }),
    ...(drawn !== undefined && { drawn }),
    ...(gains && { gains }),
    ...(theft && { theft }),
    ...(marketChanges && { marketChanges }),
    ...(statusChanges && { statuses: statusChanges.map(({ id, scope, previousStatus, status }) =>
      ({ id, scope, from: previousStatus?.id ?? null, to: status?.id ?? null })) }),
    ...(negated && { negated }),
    ...(sourceDestroyed && { sourceDestroyed }),
  };
}

const vacantSpellTerritory = 'Destroy the creature and reset its territory to vacant Level 1, preserving terrain.';

function spellSummary(state, actor, spell, status, target) {
  const health = `${target.health}/${target.maxHealth} → ${target.after}/${target.maxHealth} HP`;
  switch (spell.effect) {
    case 'shatter': return 'Destroy this non-creature hand card and send that copy to spent.';
    case 'heal': return `Restore persistent Health: ${health}.`;
    case 'bolt': return `Deal ${target.damage} persistent damage: ${health}.${target.after === 0 ? ` ${vacantSpellTerritory}` : ''}`;
    case 'destroy': return vacantSpellTerritory;
    case 'movement-status': {
      const previous = statusDefinition(target.previousStatus?.id);
      return `${statusEffectText(state, status.id)} ${statusDeadline(status, state.participants, state)}.${previous ? ` Replaces ${previous.name}.` : ''}`;
    }
    case 'lap': {
      const laps = state.participants[actor].lapsCompleted;
      const formula = usesPlaytestRules(state) ? `${spell.amount} C × (1 + ${laps} qualifying laps)` : `${laps} completed laps × ${spell.amount} C`;
      return `Gain ${target.gain} C from the bank (${formula}).`;
    }
    case 'wallet': {
      const { casterAfterCost, casterAfter, transfer, targetAfter, targetBefore } = target.wallet;
      const casterBalance = `Caster wallet after payment: ${casterAfterCost} → ${casterAfter} C.`;
      if (spell.change === 'transfer') return `Steal ${transfer} C (${target.label} wallet: ${targetBefore} → ${targetAfter} C). ${casterBalance}`;
      if (spell.change === 'set') return `Set the caster’s balance to ${casterAfter} C (${target.label} has ${targetBefore} C). ${casterBalance}`;
      return `Gain ${casterAfter - casterAfterCost} C from the bank. ${casterBalance}`;
    }
  }
}

export function previewSpell(state, actor, instanceId, targetId, cardsById, discardInstanceIds, choiceSelection) {
  const choice = checkSpell(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!choice.ok) return choice;
  if (choice.awaitingDiscards) return reject('Choose the required cards to discard before casting.');
  let target = choice.targets.find(option => option.id === targetId);
  if (!target) return reject(choice.blockedTargets.find(option => option.id === targetId)?.reason ?? 'Choose a legal target for this spell.');
  const { effect, definition, spell, statusId, extraCast, cost, price, instance, discards } = choice;
  const spellPhase = spellContext(state.phase);
  const spellTurn = JSON.stringify([state.matchId, state.round, state.turnIndex, actor, spellPhase]);
  const status = statusId && !target.diceEffect ? makeMovementStatus(statusId, definition.id, target.id, actor, state.round, spellPhase) : null;
  const automaticProtection = quoteAutomaticProtection(state, spell, target, { channel: 'spell', actor,
    cardId: definition.id, instanceId });
  let decision;
  let spellChoice;
  if (target.choiceKind && !automaticProtection) {
    const id = JSON.stringify([actor, state.round, state.turnIndex, ...(state.legacySingleSpellPhase ? [] : [spellPhase]), instanceId, target.id,
      target.controller, target.instance?.instanceId, target.instance?.cardId]);
    decision = { id, kind: target.choiceKind, controller: actor, options: target.options };
    if (choiceSelection) {
      if (choiceSelection.decisionId !== id ||
        (choiceSelection.controller !== undefined && choiceSelection.controller !== actor) ||
        (choiceSelection.kind !== undefined && choiceSelection.kind !== decision.kind)) {
        return reject('This spell choice is no longer available.');
      }
      const option = controllerChoiceOption(decision, actor, choiceSelection.optionId);
      if (!option) return reject('Choose a current legal spell option.');
      target = option.plan;
      spellChoice = Object.freeze({ kind: decision.kind, controller: actor, decisionId: id, optionId: option.id });
    }
  } else if (choiceSelection) return reject('This spell choice is no longer available.');
  const details = DIRECT_SPELL_FAMILIES[spell.family]?.preview?.(state, actor, spell, target, { instance, cost, discards });
  if (details?.ok === false) return details;
  const summary = automaticProtection?.summary ?? details?.summary ?? target.summary ?? spellSummary(state, actor, spell, status, target);
  const destination = target.destination ?? (status ? { kind: 'token', id: target.id } :
    target.controller && effect !== 'shatter' ? { kind: 'territory', id: target.id } :
    { kind: 'participant', id: target.controller ?? (Object.hasOwn(state.participants, target.id) ? target.id : actor) });
  return { ok: true, instance, definition, spell, effect, status, extraCast, cost, price, target, summary, destination, discards,
    spellPhase, spellTurn,
    ...(automaticProtection && { negated: true, automaticProtection }),
    ...(decision && { decision, ...(spellChoice ? { spellChoice } : { awaitingChoice: true }) }),
    commitKey: details?.commitKey ?? target.commitKey ?? target.signature };
}

/** Reconcile a public prediction with choices the caster can actually make on resolution. */
export function committableSpellTarget(state, actor, instanceId, targetId, cardsById, discardInstanceIds) {
  const quote = checkSpell(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!quote.ok || quote.spell.scope !== 'pile-kind' || quote.targets.some(target => target.id === targetId)) return targetId;
  return quote.targets[0].id;
}

const topPrivatePileCards = pile => pile.slice(-PRIVATE_PILE_LIMIT).reverse();

function suspendForPrivatePileChoice(state, actor, quote, resumePhase) {
  const { instance, target, definition, cost, spell } = quote;
  const effect = spell.action === 'inspect-take' ? 'take' : 'destroy';
  const pileOwnerId = target.destination.id;
  const sequence = nextMatchSequence(state, 'privatePile') ?? ++nextPrivatePileChoiceId;
  const id = `private-pile:${state.matchId}:${sequence}`;
  const topCards = topPrivatePileCards(state.participants[pileOwnerId].drawPile);
  const cards = Object.freeze(topCards.map((card, index) => Object.freeze({ cardId: card.cardId,
    ...(usesPhase40(state) ? { optionId: `${id}:${index}` } : { instanceId: card.instanceId }) })));
  const observation = Object.freeze({ id, sourceName: definition.name, sourceCardId: definition.id,
    effect, participantId: actor, pileOwnerId, cards });
  const options = cards.map((card, index) => ({ id: card.optionId ?? card.instanceId, card,
    ...(card.optionId && { instance: topCards[index] }) }));
  privatePileChoices.set(state, { id, controller: actor, options, observation, matchId: state.matchId,
    round: state.round, turnIndex: state.turnIndex, source: instance, cost, resumePhase, extraCast: quote.extraCast });
  state.phase = PHASES.SPELL_CHOICE;
}

function currentPrivatePileChoice(state, actor) {
  const decision = privatePileChoices.get(state);
  if (decision && decision.controller === actor && !state.matchResult && state.phase === PHASES.SPELL_CHOICE &&
    state.matchId === decision.matchId && state.round === decision.round && state.turnIndex === decision.turnIndex &&
    state.activeParticipant === actor) return decision;
}

function suspendForPrivateHandChoice(state, actor, quote, resumePhase, cardsById, activationSpaceId) {
  const { target, spell, definition, instance, cost, extraCast } = quote;
  const effect = spell.effect === 'shatter' ? SHATTER_HAND_EFFECT : spell;
  const candidates = spell.action === 'exchange' ? substituteOptions(state, target, cardsById) :
    handSelectionCandidates(state, actor, effect, target.controller, cardsById);
  if (!candidates.length) return false;
  const sequence = nextMatchSequence(state, 'privatePile') ?? ++nextPrivatePileChoiceId;
  const id = `private-hand:${state.matchId}:${sequence}`;
  const options = candidates.map((candidate, index) => {
    const optionId = `${id}:${index}`;
    const { cardId } = candidate.instance ?? candidate.plan.exchange.instance;
    return { id: optionId, candidate, card: Object.freeze({ optionId, cardId }) };
  });
  const cards = Object.freeze(options.map(option => option.card));
  const observation = Object.freeze({ id, sourceName: definition.name, sourceCardId: definition.id,
    effect: effect.action, participantId: actor, handOwnerId: target.controller, cards });
  privatePileChoices.set(state, { id, controller: actor, matchId: state.matchId, round: state.round,
    turnIndex: state.turnIndex, source: instance, activationSpaceId, resumePhase, cost, extraCast, observation, options });
  state.phase = PHASES.SPELL_CHOICE;
  return true;
}

/** The rules/session caller requests this observation only on behalf of its authorized controller. */
export function getPrivatePileDecision(state, actor) {
  return currentPrivatePileChoice(state, actor)?.observation ?? null;
}

export function commitPrivatePileChoice(state, actor, decisionId, instanceId, cardsById, options) {
  const decision = currentPrivatePileChoice(state, actor);
  if (!decision || decision.id !== decisionId) return reject('This private choice is no longer available for this participant.');
  const { source, activationSpaceId } = decision;
  const paid = activationSpaceId === undefined ? state.participants[actor].spent.includes(source) :
    state.territories[activationSpaceId]?.creature?.instance === source;
  if (!paid) {
    return reject('This private choice source is no longer available.');
  }
  const option = controllerChoiceOption(decision, actor, instanceId);
  if (!option) return reject('Choose a card from the inspected cards.');
  if (decision.observation.handOwnerId) return commitPrivateHandChoice(state, actor, decision, option.candidate, cardsById, options);
  const { cards, sourceName, sourceCardId, effect, pileOwnerId } = decision.observation;
  const owner = state.participants[pileOwnerId];
  const current = topPrivatePileCards(owner.drawPile);
  if (current.length !== cards.length || current.some((card, index) => card.instanceId !==
    (decision.options[index].instance?.instanceId ?? cards[index].instanceId) ||
    card.cardId !== cards[index].cardId)) return reject('The inspected cards have changed.');

  const index = owner.drawPile.length - cards.indexOf(option.card) - 1;
  const takesCard = effect === 'take';
  const caster = state.participants[actor];
  let pendingDiscard = null;
  if (takesCard) {
    ({ pendingDiscard } = takeDrawPileCard(caster, index));
  } else {
    const [removed] = owner.drawPile.splice(index, 1);
    owner.spent.push(removed);
  }
  privatePileChoices.delete(state);
  const { extraCast } = decision;
  const summary = takesCard ? `Took ${usesPhase40(state) ? 'one card' : cardsById[option.card.cardId]?.name ?? 'one card'} into hand.` :
    `Destroyed one card from ${owner.name}'s draw pile.`;
  log(state, `${sourceName}: ${summary}${extraCast ? ' Extra cast available.' : ''}`, 'spell', {
    action: 'private-pile-resolved', actor, sourceCardId, sourceInstanceId: decision.source.instanceId,
    pileOwnerId, effect, drawCount: owner.drawPile.length, handCount: caster.hand.length,
  });
  if (!suspendForCardEffectDiscards(state, pendingDiscard ? [pendingDiscard] : [], decision.resumePhase)) {
    resumeSpellPhase(state, decision.resumePhase, options);
  }
  return { ok: true, extraCast, cost: decision.cost,
    effectResult: { ok: true, summary, drawn: Number(takesCard), pileDestroyed: Number(!takesCard), pendingDiscard } };
}

function commitPrivateHandChoice(state, actor, decision, candidate, cardsById, options) {
  const { sourceName, sourceCardId, handOwnerId, effect } = decision.observation;
  const { cost, extraCast, activationSpaceId, source, resumePhase } = decision;
  const substitution = effect === 'exchange';
  const incoming = substitution ? candidate.plan.exchange.instance : candidate.instance;
  if (!state.participants[handOwnerId].hand.includes(incoming)) return reject('The inspected hand has changed.');
  const spell = activationSpaceId === undefined ? spellEffect(sourceCardId) : activatedAbility(sourceCardId);
  const definition = cardsById[sourceCardId];
  const operations = { cardsById, definition, instance: source, cost,
    addCreatedCardToHand: (owner, cardId) => addFreshHandCard(state.participants[owner], cardId, HAND_LIMIT, state) };
  const result = substitution ? applyStructuralSpell(state, actor, spell, candidate.plan, operations) :
    applyHandSpell(state, actor, spell.effect === 'shatter' ? SHATTER_HAND_EFFECT : spell, candidate, operations);
  if (!result.ok) return result;
  privatePileChoices.delete(state);
  log(state, `${sourceName}: ${result.summary}${extraCast ? ' Extra cast available.' : ''}`,
    activationSpaceId === undefined ? 'spell' : 'command', { action: 'private-hand-resolved', actor, sourceCardId,
      ...(result.creatureExchange && { creatureExchange: result.creatureExchange }) });
  if (!suspendForCardEffectDiscards(state, result.pendingDiscard ? [result.pendingDiscard] : [], resumePhase)) {
    resumeSpellPhase(state, resumePhase, options);
    finishLandingActions(state);
  }
  return { ok: true, extraCast, cost, sourceCardId, effectResult: result };
}

export function commitSpell(state, actor, instanceId, targetId, cardsById, expected, options = {}) {
  const discardInstanceIds = options.discardInstanceIds ?? expected?.discards?.map(copy => copy.instanceId);
  const quote = previewSpell(state, actor, instanceId, targetId, cardsById, discardInstanceIds,
    options.choiceSelection ?? expected?.spellChoice);
  if (!quote.ok) return quote;
  if (quote.awaitingChoice) return reject('Choose a legal spell option before casting.');
  if (options.project && options.projectResultCardId !== undefined &&
    !quote.target.transformationOutcomes?.includes(options.projectResultCardId)) return reject('Invalid projected transformation result.');
  const { instance, target, cost, effect, definition, status, extraCast, summary, spell, discards, automaticProtection, spellPhase } = quote;
  if (expected && (expected.spellTurn !== quote.spellTurn || expected.instance !== instance || expected.cost !== cost || expected.target.id !== target.id ||
    expected.target.instance !== target.instance || expected.target.previousStatus !== target.previousStatus ||
    !sameParticipantStatusRemovals(expected.target, target) ||
    expected.target.exchange?.instance !== target.exchange?.instance ||
    expected.target.label !== target.label || expected.summary !== summary || expected.commitKey !== quote.commitKey ||
    expected.automaticProtection?.status !== automaticProtection?.status ||
    expected.spellChoice?.decisionId !== quote.spellChoice?.decisionId || expected.spellChoice?.optionId !== quote.spellChoice?.optionId ||
    (expected.discards ?? []).some((copy, index) => copy !== discards[index]) ||
    (expected.discards ?? []).length !== discards.length)) return reject('The spell or target changed. Preview it again.');
  const decksById = spell.requiresDeck && !options.project ? startingDecks(state, options.decksById) : undefined;
  if (spell.requiresDeck && !options.project && !decksById) return reject('The starting recipe is unavailable.');
  const phase = state.phase;
  const resumePhase = spellDestination(phase, extraCast);
  const postMovementExtra = phase === PHASES.POST_MOVE && state.postMovementSpellUsed;
  if (phase === PHASES.POST_MOVE) {
    spendTurnAllowance(state, 'spell');
    state.postMovementSpellUsed = true;
    state.postMovementExtraCast = extraCast;
  }
  const caster = state.participants[actor];
  caster.crystals -= cost;
  discardHandCard(state, actor, instanceId);
  for (const copy of discards) discardHandCard(state, actor, copy.instanceId);
  if (usesPlaytestRules(state) && spell.oncePerTurn) spendTurnAllowance(state, spell.oncePerTurn);
  let effectResult;
  const shortages = [];
  const discardDecisions = [];
  const destroy = (spaceId, previousStats) => destroyBoardCreature(state, spaceId, {
    kind: 'spell', actor, cardId: definition.id, previousStats, project: options.project,
  });
  const defeated = [];
  let awaitsPrivateHand = false;
  const negation = resolveAutomaticProtection(state, automaticProtection, AFTER_PAYMENT, options);
  if (negation) {
    effectResult = negation;
  } else if (target.privateHand) {
    awaitsPrivateHand = !options.project && suspendForPrivateHandChoice(state, actor, quote, resumePhase, cardsById);
    effectResult = { ok: true, drawn: 0, created: 0, replaced: 0,
      summary: options.project ? summary : awaitsPrivateHand ? 'The caster inspects qualifying cards privately.' : 'There are no eligible cards.' };
  } else if (target.diceEffect) {
    effectResult = applyDiceBagEffect(state, target, options);
  } else if (effect === 'transport') {
    effectResult = { ok: true, summary, transport: { participant: target.participant,
      from: state.participants[target.participant].position, to: target.spaceId } };
  } else if (spell.family) {
    const domain = DIRECT_SPELL_FAMILIES[spell.family];
    effectResult = domain.apply(state, actor, spell, target, {
      ...options, decksById, cardsById, cost, instance, definition, discards, matchState: state,
      rng: options.rng ?? Math.random,
      addCreatedCardToHand(owner, cardId) {
        const participant = state.participants[owner];
        if (!options.project) return addFreshHandCard(participant, cardId, HAND_LIMIT, state);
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
    if (usesPlaytestRules(state)) effectResult = { ok: true, gain: target.gain, summary: `Gained ${target.gain} C from the bank.` };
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
  const transformations = effectResult?.transformations;
  const privatePileSpell = spell.action === 'inspect-take' || spell.action === 'inspect-destroy';
  const awaitsPrivatePileChoice = !options.project && effectResult?.inspected > 0;
  const structuralSpell = spell.family === 'structural';
  const reservedEffect = reservedEffectRecord(definition, effectResult);
  const spellDetails = (transformations || privatePileSpell || structuralSpell || quote.spellChoice || reservedEffect) && { action: 'cast', actor, sourceCardId: definition.id, sourceInstanceId: instanceId,
    cost, discardedInstanceIds: discards.map(copy => copy.instanceId), ...(transformations && { transformations }),
    ...(quote.spellChoice && { spellChoice: quote.spellChoice }),
    ...(effectResult?.creatureExchange && { creatureExchange: effectResult.creatureExchange }),
    ...(effectResult?.wishId && { wishId: effectResult.wishId }),
    ...(reservedEffect && { reservedEffect }),
    ...(effectResult?.battle?.spellCombat && { spellCombat: {
      ...effectResult.battle.spellCombat, controller: effectResult.battle.invader.controller,
      creature: effectResult.battle.invader.instance, spaceId: effectResult.battle.spaceId,
      originId: effectResult.battle.originId ?? null,
    } }),
    ...(effectResult?.creaturePayment && { creaturePayment: effectResult.creaturePayment }) };
  const spellMovement = effectResult?.transport ? 'participant' : effectResult?.structuralMovement ? 'creature' : undefined;
  const phaseDetails = !state.legacySingleSpellPhase && { spellPhase, spellActor: actor, spellEvent: 'cast', spellExtra: extraCast,
    sourceCardId: definition.id, sourceInstanceId: instanceId,
    ...(phase === PHASES.POST_MOVE && { postMovementExtra }),
    ...(usesPhase40(state) && phase === PHASES.POST_MOVE && !postMovementExtra && { turnAllowance: 'spell', actor }),
    ...(spellMovement && { spellMovement }),
    ...(effect === 'lap' && effectResult?.gain !== undefined && { spellGain: effectResult.gain }) };
  log(state, `${caster.name} cast ${definition.name} for ${cost} C${discardCost} → ${target.label}. ${effectResult?.summary ?? effectResult?.reason ?? summary}${extraCast && !awaitsPrivatePileChoice && !awaitsPrivateHand ? ' Extra cast available.' : ''}`, 'spell',
    phaseDetails ? { ...spellDetails, ...phaseDetails } : spellDetails);
  for (const { spaceId, controller } of defeated) {
    log(state, `${name(state, controller)} lost a creature to ${definition.name} at space ${spaceId}.`, 'destroy');
  }
  const battle = effectResult?.battle;
  if (!options.project && battle?.spellCombat) {
    return { ...quote, effectResult, ...beginSpellCombat(state, quote, battle, resumePhase, options) };
  }
  if (structuralSpell && spell.returnsToDeck && !battle && !effectResult?.negated) returnCastSpell(state, actor, instance, options);
  if (awaitsPrivatePileChoice || awaitsPrivateHand) {
    if (awaitsPrivatePileChoice) suspendForPrivatePileChoice(state, actor, quote, resumePhase);
    return { ...quote, awaitingPrivatePileChoice: true };
  }
  const transport = effectResult?.transport;
  const arrivedAtBase = transport?.participant === actor && transport.to === 0;
  const obligations = effectObligations(shortages,
    { name: definition.name, cardId: definition.id, controller: actor, instanceId }, { kind: 'spell', targetId: target.id });
  if (obligations.length && !options.project) {
    enqueueObligations(state, obligations, {
      kind: arrivedAtBase ? 'base-victory' : 'spell',
      phase: discardDecisions.length ? PHASES.DRAW : resumePhase,
    });
  }
  if (transport) {
    const lateArrival = spellPhase === PHASES.SECOND_SPELL && transport.participant === actor;
    const matchResult = settleTransportation(state, actor, transport, {
      skipRoll: spellPhase === PHASES.SPELL && spell.skipRoll, deferVictory: options.project && obligations.length > 0,
      ...(lateArrival && { spellResumePhase: resumePhase }),
    });
    if (matchResult) return { ...quote, effectResult, matchResult, movement: null };
  }
  // A spell draw may need a decision even on the other participant's turn.
  const unresolvedTransport = state.movement?.spellResumePhase;
  if (!suspendForCardEffectDiscards(state, discardDecisions, resumePhase)) {
    if (unresolvedTransport) state.phase = PHASES.SPELL_MOVE;
    else resumeSpellPhase(state, resumePhase, options);
  }
  const payment = obligations.length ? (options.project ? projectObligations(state, obligations) : settleObligations(state, options)) : undefined;
  const projectedVictory = options.project && arrivedAtBase && payment && !payment.unpaid.length && checkBaseVictory(state, actor);
  return { ...quote, ...payment, effectResult, ...(projectedVictory && { matchResult: projectedVictory }),
    ...(transport && state.movement && { movement: state.movement }) };
}

export function canDiscard(state, actor, instanceId, drawId) {
  const pending = state.pendingDiscard;
  return Boolean(!state.combatResult && pending && state.phase === PHASES.DRAW && (pending.resumePhase || state.activeParticipant === actor) &&
    pending.actor === actor && pending.drawId === drawId &&
    state.participants[actor].hand.length > HAND_LIMIT &&
    state.participants[actor].hand.some(card => card.instanceId === instanceId));
}

export function discardCard(state, actor, instanceId, drawId, options) {
  if (!canDiscard(state, actor, instanceId, drawId)) return { ok: false, reason: 'Discard not legal now' };
  const continuation = obligationAfterDiscard.get(state);
  const participant = state.participants[actor];
  discardHandCard(state, actor, instanceId);
  const combat = combatBeforeSettlement.get(state);
  if (!combat?.replay) combat?.recovery?.actions.push({ kind: 'discard', actor, instanceId, drawId });
  log(state, `${participant.name} discarded a card (${participant.hand.length} in hand).`, 'discard');
  if (participant.hand.length > HAND_LIMIT && state.pendingDiscard.subsequentDrawIds?.length) {
    const [nextId, ...subsequentDrawIds] = state.pendingDiscard.subsequentDrawIds;
    state.pendingDiscard = { actor, drawId: nextId, subsequentDrawIds };
  } else if (participant.hand.length <= HAND_LIMIT) {
    const { resumePhase, remaining } = state.pendingDiscard;
    if (remaining?.length) {
      state.pendingDiscard = { ...remaining[0], remaining: remaining.slice(1), resumePhase };
      state.selectedInstanceId = null;
    } else if (continuation?.kind === 'end-turn') {
      state.pendingDiscard = null;
    } else if (resumePhase) {
      state.pendingDiscard = null;
      if (isSpellPhase(resumePhase) || [PHASES.COMBAT, PHASES.END, PHASES.POST_MOVE].includes(resumePhase) || state.spellLanding) state.phase = resumePhase;
      else if (resumePhase === PHASES.MOVE) resumeSpellPhase(state, resumePhase, options);
      else enterPhase(state, resumePhase);
    } else finishDraw(state);
  }
  if (!state.pendingDiscard && continuation) {
    obligationAfterDiscard.delete(state);
    return { ok: true, ...finishObligationContinuation(state, continuation.kind, continuation.drawOptions) };
  }
  finishLandingActions(state);
  return { ok: true };
}

export function canRoll(state, actor) {
  return Object.hasOwn(state.participants, actor) && state.activeParticipant === actor &&
    state.phase === PHASES.MOVE && !state.hasRolled && !hasPendingDecision(state);
}

export function isPreMoveLlamaActivation(state, actor, spaceId, kind) {
  if (!usesPhase40(state) || (kind !== undefined && kind !== 'activate') || !canRoll(state, actor)) return false;
  const tile = state.territories[spaceId];
  if (tile?.owner !== actor || tile.creature?.instance.cardId !== 'card_207') return false;
  const participant = state.participants[actor];
  const position = participant.position;
  return position === spaceId || ['base', 'checkpointA', 'checkpointB'].includes(MAP.spaces[position]?.type) || hasRemoteCommand(participant);
}

function canTakeLandingAction(state, actor) {
  const available = state.phase === PHASES.POST_MOVE ? !state.postMovementPassed :
    state.phase === PHASES.LANDING && (!state.postMovementActions || Boolean(state.quickAction));
  return available && Object.hasOwn(state.participants, actor) && state.activeParticipant === actor &&
    (!state.spellLanding || Boolean(state.quickAction)) && !hasPendingDecision(state);
}

export function canFinishBoardActions(state, actor) {
  return !state.postMovementActions && !state.legacySingleSpellPhase && !state.quickAction && canTakeLandingAction(state, actor);
}

export function finishBoardActions(state, actor) {
  if (!canFinishBoardActions(state, actor)) return reject('Resolve landing and any pending board actions first.');
  state.boardActionsFinished = true;
  enterPhase(state, PHASES.SECOND_SPELL);
  return { ok: true };
}

export function canChoosePostMovement(state, actor) {
  return state.phase === PHASES.POST_MOVE && state.activeParticipant === actor && Object.hasOwn(state.participants, actor) &&
    !state.quickAction && !state.spellLanding && !hasPendingDecision(state);
}

function hasPostMovementOption(state, actor, cardsById) {
  const { hand } = state.participants[actor];
  if (canUseSpellPhase(state, actor) && hand.some(({ instanceId, cardId }) =>
    cardsById[cardId]?.kind === 'spell' && checkSpell(state, actor, instanceId, cardsById).ok)) return true;
  if (!usesPhase40(state) && state.boardActionUsed) return false;
  if (checkSummonSite(state, actor).ok && hand.some(({ instanceId, cardId }) =>
    cardsById[cardId]?.kind === 'creature' && checkSummon(state, actor, instanceId, cardsById).ok)) return true;
  if (attachmentOptions(state, actor, cardsById).length) return true;
  return commandSpacesFor(state, actor).some(spaceId => hasLegalTerritoryCommand(state, actor, spaceId, cardsById));
}

export function canPassPostMovement(state, actor, cardsById) {
  return Boolean(canChoosePostMovement(state, actor) && !state.postMovementPassed && cardsById && hasPostMovementOption(state, actor, cardsById));
}

export function passPostMovement(state, actor, cardsById) {
  if (!canPassPostMovement(state, actor, cardsById)) return reject('There are no remaining optional actions to pass.');
  const spellOpen = canUseSpellPhase(state, actor);
  state.postMovementPassed = true;
  state.postMovementExtraCast = false;
  log(state, `${name(state, actor)} passed their remaining actions.`, 'action', { actor, postMovementEvent: 'pass',
    ...(spellOpen && { spellPhase: PHASES.SECOND_SPELL, spellActor: actor, spellEvent: 'pass' }) });
  return { ok: true };
}

export function canEndTurn(state, actor, cardsById) {
  if (state.legacySingleSpellPhase) return !state.quickAction && canTakeLandingAction(state, actor);
  if (state.phase === PHASES.POST_MOVE) return Boolean(canChoosePostMovement(state, actor) &&
    (state.postMovementPassed || (cardsById && !hasPostMovementOption(state, actor, cardsById))));
  return Object.hasOwn(state.participants, actor) && state.activeParticipant === actor && state.phase === PHASES.END &&
    !state.quickAction && !state.spellLanding && !hasPendingDecision(state);
}

export function canDeclineQuickAction(state, actor, decision = state.quickAction) {
  return Boolean(decision && state.quickAction === decision && decision.actor === actor && canTakeLandingAction(state, actor));
}

export function declineQuickAction(state, actor, decision) {
  if (!decision || !canDeclineQuickAction(state, actor, decision)) return reject('This Quick action decision is no longer available.');
  state.quickAction = null;
  log(state, `${name(state, actor)} declined the Quick action at space ${decision.spaceId}.`, 'quick-action',
    { quickActionEvent: 'declined', ...decision });
  finishLandingActions(state);
  return { ok: true };
}

function cancelQuickAction(state, reason) {
  const decision = state.quickAction;
  state.quickAction = null;
  log(state, `${name(state, decision.actor)}'s Quick action at space ${decision.spaceId} was cancelled ${reason}.`, 'quick-action',
    { quickActionEvent: 'cancelled', ...decision });
}

export function checkSummonSite(state, actor) {
  if (state.quickAction || !canTakeLandingAction(state, actor)) return { ok: false, reason: 'Summoning is only available after landing on your turn.' };
  const allowanceReason = boardAllowanceReason(state, 'summon');
  if (allowanceReason) return reject(allowanceReason);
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
  const deployment = checkDeployment(state, actor, site, instanceId, cardsById, discardInstanceIds);
  return deployment.ok ? { ...deployment, ...entryEffects(state, deployment.definition.id) } : deployment;
}

function sameCardQuote(expected, current) {
  return expected?.instanceId === current?.instanceId && expected?.cardId === current?.cardId;
}

function sameEquipmentQuote(expected, current) {
  return expected?.cost === current?.cost && sameCardQuote(expected?.instance, current?.instance);
}

function sameDeploymentQuote(expected, current) {
  return expected.ok && expected.spaceId === current.spaceId && sameCardQuote(expected.instance, current.instance) &&
    expected.cost === current.cost && !expected.awaitingDiscards && expected.discards?.length === current.discards.length &&
    expected.discards.every((copy, index) => sameCardQuote(copy, current.discards[index]));
}

const discardSummary = ({ discards }) => discards.length ? ` and discarded ${discards.length} card(s)` : '';

export function summonCreature(state, actor, instanceId, cardsById, discardInstanceIds, expected) {
  const result = checkSummon(state, actor, instanceId, cardsById, discardInstanceIds);
  if (!result.ok) return result;
  if (result.awaitingDiscards) return reject('Choose the required cards to discard before summoning.');
  if (expected && !sameDeploymentQuote(expected, result)) return reject('The summon changed. Preview it again.');
  const { instance, definition, territory, spaceId } = result;
  const participant = state.participants[actor];
  payDeployment(state, actor, result);
  territory.owner = actor;
  territory.creature = markCreatureEntry(state, actor, creatureWithPrintedStats(instance, definition));
  spendBoardAllowance(state, 'summon');
  if (actor === 'player') {
    state.selectedSpaceId = spaceId;
    state.selectedInstanceId = null;
  }
  const actionDetails = state.postMovementActions ? { postMovementEvent: 'board', actor,
    ...(usesPhase40(state) && { turnAllowance: 'summon' }) } : undefined;
  log(state, `${participant.name} summoned ${definition.name} on space ${spaceId} (${territory.element}) for ${result.cost} crystals${discardSummary(result)}.`, 'summon', actionDetails);
  resolveNormalEntry(state, actor, spaceId, definition, PHASES.LANDING);
  return { ok: true };
}

const reject = reason => ({ ok: false, reason });

function boardAllowanceReason(state, action) {
  if (usesPhase40(state)) return turnAllowanceReason(state, action);
  return state.boardActionUsed ? 'Your board action has already been used.' : null;
}

function spendBoardAllowance(state, action) {
  if (usesPhase40(state)) spendTurnAllowance(state, action);
  else state.boardActionUsed = true;
}

/** The normal command reach, expanded to current holdings when Remote command is active. */
export function commandSpacesFor(state, actor) {
  if (state.quickAction) return state.quickAction.actor === actor ? [state.quickAction.spaceId] : [];
  if (usesPhase40(state) && state.phase === PHASES.MOVE) {
    return Object.keys(state.territories).map(Number).filter(id => isPreMoveLlamaActivation(state, actor, id));
  }
  if (!hasRemoteCommand(state.participants[actor])) return state.commandSpaces;
  return Object.keys(state.territories).map(Number).filter(id => territoryOwner(state, id) === actor);
}

export function checkCommandSite(state, actor, spaceId, kind) {
  if (state.phase === PHASES.PENDING_DEBT || hasPendingObligations(state)) return reject('Resolve the pending debt before issuing commands.');
  const preMoveLlama = usesPhase40(state) && state.phase === PHASES.MOVE && isPreMoveLlamaActivation(state, actor, spaceId, kind);
  if (!preMoveLlama && !canTakeLandingAction(state, actor)) return reject('Commands are available only after movement on your turn.');
  const quick = state.quickAction;
  const allowanceReason = !quick && boardAllowanceReason(state, 'territory');
  if (allowanceReason) return reject(allowanceReason);
  if (!Number.isInteger(spaceId) || territoryOwner(state, spaceId) !== actor) return reject('Only your own occupied territories can receive commands.');
  const territory = state.territories[spaceId];
  if (quick) {
    if (quick.actor !== actor || quick.spaceId !== spaceId || territory.creature.instance.instanceId !== quick.instanceId) {
      return reject('Quick action is available only for the newly placed creature’s territory.');
    }
    if (kind === 'exchange') return reject('Exchange Creature is unavailable during Quick action.');
  } else if (!preMoveLlama && !commandSpacesFor(state, actor).includes(spaceId)) {
    return reject('Not eligible: enter this land during movement or land on Base or a checkpoint.');
  }
  const blockReason = territoryCommandBlockReason(state, kind);
  if (blockReason) return reject(blockReason);
  const readiness = (kind === 'move' || kind === 'activate') && creatureReadinessReason(state, territory.creature);
  return readiness ? reject(readiness) : { ok: true, spaceId, territory };
}

export function creatureMovementTargets(state, actor, spaceId, cardsById) {
  const site = checkCommandSite(state, actor, spaceId);
  if (!site.ok) return [];
  const options = creatureMovementOptions(state, actor, spaceId, cardsById);
  const reason = checkCommandSite(state, actor, spaceId, 'move').reason;
  return reason ? options.map(option => ({ ...option, ok: false, reason })) : options;
}

export function checkActivatedAbility(state, actor, spaceId, cardsById) {
  const site = checkCommandSite(state, actor, spaceId, 'activate');
  if (!site.ok) return site;
  const { instance } = site.territory.creature;
  const definition = cardsById?.[instance.cardId];
  const ability = activatedAbility(instance.cardId);
  if (definition?.kind !== 'creature' || !ability) return reject('This creature has no available activated ability.');
  const { cost } = ability;
  const blockReason = activatedAbilityBlockReason(state, site.territory);
  if (blockReason) return { ...reject(blockReason), definition, cost };
  const targetRestriction = instantPlayerTargetRestriction(state, ability, { channel: 'activated', definition });
  if (targetRestriction) return { ...reject(targetRestriction), definition, cost };
  const wallet = state.participants[actor].crystals;
  if (wallet < cost) return { ...reject(`Requires ${cost} crystals; you have ${wallet}.`), definition, cost };
  if (ability.family === 'movement') {
    const targets = creatureMovementActivationOptions(state, actor, spaceId, cardsById);
    return { ok: true, ability, cost, definition, instance, targets, blockedTargets: [] };
  }
  if (ability.createdCardId && !cardsById[ability.createdCardId]) return reject('The created card definition is unavailable.');
  if (ability.resultCardId && (cardsById[ability.resultCardId]?.kind !== 'creature' ||
    cardsById[ability.resultCardId].id !== ability.resultCardId)) return reject('The transformation result is unavailable.');
  const missingResult = ability.resultCardIds?.find(id => cardsById[id]?.kind !== 'creature' || cardsById[id].id !== id);
  if (missingResult) return reject(`The transformation result ${missingResult} is unavailable.`);
  const poolIssue = ability.randomCreature && generalCreaturePoolIssue(cardsById);
  if (poolIssue) return reject(poolIssue);
  const domain = DIRECT_SPELL_FAMILIES[ability.family];
  const blockedTargets = [];
  const options = {
    instance, cardsById, cost, channel: 'activated', sourceSpaceId: spaceId,
    ...(ability.action === 'recreate-last-destroyed' && { destructionReference: lastDestroyedCreature(state) }),
    onTargetBlocked: (id, reason, label) => blockedTargets.push({ id, reason, label }),
  };
  const targetOptions = usesPhase40(state) && definition.id === 'card_207' ?
    Object.keys(state.participants).map(id => quoteDiceBagEffect(state, actor, id, 'sky-llama', state.phase === PHASES.MOVE)) :
    domain.targets(state, actor, ability, cardsById, options);
  const targets = targetOptions.map(target => {
    const details = domain.preview?.(state, actor, ability, target, options);
    const automaticProtection = quoteAutomaticProtection(state, ability, target, { channel: 'activated', actor,
      cardId: definition.id, instanceId: instance.instanceId, spaceId });
    const source = ability.sourceFate === 'destroy' ? ` ${definition.name} is then destroyed.` :
      ability.sourceFate === 'return' && target.id !== spaceId ?
        ` ${definition.name} then returns to hand, or goes to spent if the hand is full.` : '';
    const summary = automaticProtection?.summary ?? `${details?.summary ?? target.summary}${source}`;
    return { ...target, ok: true, summary, ...(automaticProtection && { negated: true, automaticProtection }),
      commitKey: details?.commitKey ?? target.commitKey ?? target.signature };
  });
  if (!targets.length) return { ...reject(blockedTargets[0]?.reason ?? 'This ability has no legal target.'), definition, cost, blockedTargets };
  const decision = ability.highestPermanentMaxHealth && { kind: 'creature-reference', controller: actor, options: targets };
  return { ok: true, ability, cost, definition, instance, targets, blockedTargets, ...(decision && { decision }) };
}

export function activatedAbilityOptions(state, actor, spaceId, cardsById) {
  return checkActivatedAbility(state, actor, spaceId, cardsById).targets ?? [];
}

function planActivation(state, actor, spaceId, targetId, cardsById) {
  const selection = checkActivatedAbility(state, actor, spaceId, cardsById);
  if (!selection.ok) return selection;
  const { ability, cost, definition, instance, decision } = selection;
  const selectedId = targetId === undefined && decision?.options.length === 1 ? decision.options[0].id : targetId;
  const target = decision ? controllerChoiceOption(decision, actor, selectedId) : selection.targets.find(option => option.id === selectedId);
  if (ability.family === 'movement') {
    const movement = planCreatureMovementActivation(state, actor, spaceId, targetId, cardsById);
    return movement.ok ? { ...movement, sourceCardId: definition.id, target,
      commitKey: JSON.stringify([instance.instanceId, movement.commitKey]) } : movement;
  }
  if (!target) return reject(decision ? 'Choose a deployed creature with the highest permanent Max Health.' :
    selection.blockedTargets.find(option => option.id === targetId)?.reason ?? 'Choose a legal target for this ability.');
  const description = `activated ${definition.name} at space ${spaceId}`;
  const activationChoice = decision && Object.freeze({ kind: decision.kind, controller: decision.controller, optionId: target.id,
    options: Object.freeze(decision.options.map(option => option.reference)) });
  const commitKey = JSON.stringify([instance.instanceId, selectedId, target.instance?.instanceId, target.previousStatus, target.commitKey,
    ...(activationChoice || target.transformationOutcomes ? [state.round, state.turnIndex, state.phase, state.quickAction?.instanceId,
      actor, activationChoice?.options] : [])]);
  return { ok: true, cost, activation: { ability, definition, instance, spaceId }, description,
    sourceCardId: definition.id, target, commitKey, ...(activationChoice && { activationChoice }) };
}

// Build a validated change plan. Preview and commitment both use this plan; only
// commitment writes to the live wallet, board and card zones.
function planCommand(state, actor, command, cardsById) {
  const { kind, spaceId, target } = command ?? {};
  const site = checkCommandSite(state, actor, spaceId, kind);
  if (!site.ok) return site;
  const { territory } = site;
  const { creature, level, element } = territory;
  let cost = 0;
  let changes;
  let exchange;
  let description;
  switch (kind) {
    case 'improve': {
      if (level >= 5) return reject('Level 5 is already the maximum.');
      if (!Number.isInteger(target) || target <= level || target > 5) return reject('Choose a higher level, up to level 5.');
      const reason = territoryLevelChangeReason(state, spaceId, target - level);
      if (reason) return reject(reason);
      cost = territoryUpgradeCost(state, level, target);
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
      exchange = checkDeployment(state, actor, site, target, cardsById, command.discardInstanceIds, false,
        { outgoingCreatureId: creature.instance.instanceId });
      if (!exchange.ok) return exchange;
      const { instance, definition } = exchange;
      cost = exchange.cost;
      changes = { [spaceId]: { creature: markCreatureEntry(state, actor, creatureWithPrintedStats(instance, definition)) } };
      description = `exchanged ${cardsById?.[creature.instance.cardId]?.name ?? creature.instance.cardId} for ${definition.name} on space ${spaceId}`;
      break;
    }
    case 'move':
      return planCreatureRelocation(state, actor, spaceId, target, cardsById);
    case 'activate':
      return planActivation(state, actor, spaceId, target, cardsById);
    default: return reject('Choose a territory command.');
  }
  const wallet = state.participants[actor].crystals;
  if (wallet < cost) return { ...reject(`Requires ${cost} crystals; you have ${wallet}.`), cost };
  const commitKey = JSON.stringify([kind, spaceId, target, creature.instance.instanceId, level, element,
    exchange?.instance.instanceId, exchange?.discards.map(copy => copy.instanceId)]);
  return { ok: true, cost, changes, exchange, description, commitKey, clearsStatus: kind === 'exchange' };
}

function hasLegalTerritoryCommand(state, actor, spaceId, cardsById) {
  const site = checkCommandSite(state, actor, spaceId);
  if (!site.ok) return false;
  const { level, element } = site.territory;
  const legal = (kind, target) => planCommand(state, actor, { kind, spaceId, target }, cardsById).ok;
  if (level < 5 && legal('improve', level + 1)) return true;
  if (CHAIN_ELEMENTS.some(target => target !== element && legal('terrain', target))) return true;
  if (state.participants[actor].hand.some(({ instanceId, cardId }) => cardsById[cardId]?.kind === 'creature' && legal('exchange', instanceId))) return true;
  if (creatureMovementTargets(state, actor, spaceId, cardsById).some(({ id, ok }) => ok !== false && legal('move', id))) return true;
  return activatedAbilityOptions(state, actor, spaceId, cardsById).some(({ id, ok }) => ok !== false && legal('activate', id));
}

function applyCommandActivation(state, actor, plan, cardsById, options, actionDetails) {
  const { target, activation: { ability, definition, instance, spaceId } } = plan;
  const guard = resolveAutomaticProtection(state, target.automaticProtection, AFTER_PAYMENT, options);
  if (!guard && target.privateHand) {
    const quote = { target, spell: ability, definition, instance, cost: plan.cost };
    const awaitingPrivatePileChoice = !options.project && suspendForPrivateHandChoice(state, actor, quote, state.phase, cardsById, spaceId);
    const summary = options.project ? target.summary : awaitingPrivatePileChoice ? 'The controller inspects qualifying cards privately.' :
      'There are no eligible cards.';
    log(state, `${name(state, actor)} ${plan.description} for ${plan.cost} C → ${target.label}. ${summary}`, 'command', actionDetails);
    return { ok: true, sourceCardId: definition.id, target, effectResult: { ok: true, summary }, awaitingPrivatePileChoice };
  }
  const shortages = [];
  const discards = [];
  const destroyCreature = id => destroyBoardCreature(state, id, {
    kind: 'activated-ability', actor, cardId: definition.id, project: options.project,
  });
  const domain = DIRECT_SPELL_FAMILIES[ability.family];
  const effectResult = guard ?? (target.diceEffect ? applyDiceBagEffect(state, target, options) : domain.apply(state, actor, ability, target, {
    ...options, cardsById, instance, channel: 'activated', sourceSpaceId: spaceId, matchState: state,
    mandatoryLosses: losses => shortages.push(...losses),
    requestDiscard: (owner, drawId) => discards.push({ actor: owner, drawId }),
    destroyCreature,
    releaseTerritory: (id, proceeds) => releaseOwnedTerritory(state, actor, id, proceeds),
  }));
  const destroysSource = !guard && ability.sourceFate === 'destroy';
  if (destroysSource && state.territories[spaceId]?.creature?.instance === instance) {
    destroyCreature(spaceId);
    if (definition.rarity === 'Special') effectResult.sourceDestroyed = true;
    effectResult.summary += ` ${definition.name} is then destroyed.`;
  }
  if (!guard && ability.sourceFate === 'return' && state.territories[spaceId]?.creature?.instance === instance) {
    vacateTerritory(state, spaceId);
    const owner = state.participants[actor];
    effectResult.sourceZone = options.project ?
      returnToHand(owner, { cardId: definition.id, instanceId: `projected:return:${instance.instanceId}` }, HAND_LIMIT) :
      addFreshHandCard(owner, definition.id, HAND_LIMIT, state).zone;
  }
  const transformation = effectResult.transformation;
  const reportsCommittedEffect = transformation || effectResult.createdCardId || effectResult.statusChanges || effectResult.diceEffect || destroysSource ||
    (usesPhase40(state) && effectResult.theft);
  const summary = reportsCommittedEffect ? effectResult.summary : guard?.summary ?? target.summary;
  const { activationChoice } = plan;
  const evolution = target.transformationOutcomes && { action: 'activate', actor, sourceCardId: definition.id,
    sourceInstanceId: instance.instanceId, spaceId, targetId: target.id, cost: plan.cost };
  const creation = effectResult.createdInstance && Object.freeze({ actor, sourceCardId: definition.id, sourceInstanceId: instance.instanceId,
    spaceId, cost: plan.cost, destructionReference: target.destructionReference, card: effectResult.createdInstance, zone: effectResult.creationZone });
  const reservedEffect = reservedEffectRecord(definition, effectResult);
  const details = transformation ? { ...actionDetails, ...evolution, transformation, ...(activationChoice && { activationChoice }) } :
    creation ? { ...actionDetails, activationCreation: creation } :
      reservedEffect ? { ...actionDetails, action: 'activate', actor, sourceCardId: definition.id,
        sourceInstanceId: instance.instanceId, spaceId, cost: plan.cost, reservedEffect } : actionDetails;
  log(state, `${name(state, actor)} ${plan.description} for ${plan.cost} C → ${target.label}. ${summary}`, 'command', details);
  suspendForCardEffectDiscards(state, discards, state.phase);
  const obligations = effectObligations(shortages,
    { name: definition.name, cardId: definition.id, controller: actor, instanceId: instance.instanceId, spaceId },
    { kind: 'activated-ability', spaceId, targetId: target.id });
  if (obligations.length && !options.project) {
    enqueueObligations(state, obligations, { kind: 'activated-ability', phase: state.phase });
  }
  const payment = obligations.length ? (options.project ? projectObligations(state, obligations) : settleObligations(state, options)) : undefined;
  return { ok: true, sourceCardId: definition.id, target, effectResult, ...(activationChoice && { activationChoice }), ...payment };
}

export function previewTerritoryCommand(state, actor, command, cardsById) {
  const plan = planCommand(state, actor, command, cardsById);
  if (!plan.ok) return plan;
  if (plan.activation) {
    const projected = forkPublic(state);
    for (const participant of Object.values(projected.participants)) participant.drawCount ??= participant.drawPile?.length ?? 0;
    projected.participants[actor].crystals -= plan.cost;
    const result = applyCommandActivation(projected, actor, plan, cardsById, { project: true });
    return { ok: true, cost: plan.cost, description: plan.description, target: plan.target,
      summary: plan.target.summary, negated: plan.target.negated, commitKey: plan.commitKey,
      ...(plan.activationChoice && { activationChoice: plan.activationChoice }),
      ...(plan.target.automaticProtection && { automaticProtection: plan.target.automaticProtection }),
      before: deriveEconomy(state), after: deriveEconomy(projected), effectResult: result.effectResult,
      ...(result.unpaid && { unpaid: result.unpaid, obligationOutcomes: result.outcomes }) };
  }
  const territories = { ...state.territories };
  for (const [id, change] of Object.entries(plan.changes)) {
    territories[id] = { ...territories[id], ...change };
    if (plan.clearsStatus) delete territories[id].status;
  }
  if (plan.exchange) {
    const status = makeEntryStatus(state, actor, command.spaceId, plan.exchange.definition.id, PHASES.LANDING);
    if (status) territories[command.spaceId].status = status;
  }
  const projected = { ...state, territories, participants: { ...state.participants,
    [actor]: { ...state.participants[actor], crystals: state.participants[actor].crystals - plan.cost },
  } };
  const quote = { ok: true, cost: plan.cost, description: plan.description, before: deriveEconomy(state), after: deriveEconomy(projected),
    ...(plan.commitKey !== undefined && { commitKey: plan.commitKey }) };
  if (plan.movement) quote.movement = plan.movement;
  if (plan.target) Object.assign(quote, { target: plan.target, summary: plan.target.summary });
  if (plan.exchange) {
    const { discardCount, discardOptions, discards, awaitingDiscards, price } = plan.exchange;
    Object.assign(quote, { discardCount, discardOptions, discards, awaitingDiscards, price, ...entryEffects(state, plan.exchange.definition.id) });
  }
  if (plan.invasion) {
    const { originId, spaceId, creature } = plan.invasion;
    const context = plan.movement.retainsOrigin ? { movement: { ...plan.movement, movingInstance: creature.instance } } : undefined;
    quote.battle = describeMovementCombat(projected, originId, spaceId, actor, creature, cardsById, plan.cost, context);
    const captured = { ...territories[spaceId], owner: actor, creature };
    delete captured.status;
    quote.ifCaptured = deriveEconomy({ ...projected, territories: { ...territories,
      [spaceId]: captured,
    } });
  }
  return quote;
}

export function executeTerritoryCommand(state, actor, command, cardsById, options = {}) {
  const plan = planCommand(state, actor, command, cardsById);
  if (!plan.ok) return plan;
  const { expected } = options;
  if (expected?.commitKey !== undefined && (expected.commitKey !== plan.commitKey || expected.cost !== plan.cost ||
    expected.summary !== plan.target?.summary || expected.automaticProtection?.status !== plan.target?.automaticProtection?.status ||
    !sameParticipantStatusRemovals(expected.target, plan.target))) {
    return reject('The command or target changed. Preview it again.');
  }
  if (plan.exchange?.awaitingDiscards) return reject('Choose the required cards to discard before exchanging creatures.');
  if (options.project && options.projectResultCardId !== undefined &&
    !plan.target?.transformationOutcomes?.includes(options.projectResultCardId)) return reject('Invalid projected transformation result.');
  const participant = state.participants[actor];
  let creatureExchange;
  if (plan.exchange) {
    const { outgoing } = exchangeDeployedCreature(state, command.spaceId, plan.exchange);
    if (!options.project) {
      const { cardId, instanceId } = outgoing;
      creatureExchange = { actor, spaceId: command.spaceId, cardId, instanceId };
    }
  } else participant.crystals -= plan.cost;
  const quick = state.quickAction;
  const actionDetails = quick ? { quickAction: true, ...quick } : state.postMovementActions ? { postMovementEvent: 'board', actor,
    ...(usesPhase40(state) && { turnAllowance: 'territory' }) } : undefined;
  state.quickAction = null;
  if (!quick || !state.postMovementActions) spendBoardAllowance(state, 'territory');
  if (plan.activation) {
    const result = applyCommandActivation(state, actor, plan, cardsById, options, actionDetails);
    finishLandingActions(state);
    return result;
  }
  const relocation = plan.movement && applyCreatureRelocation(state, plan, { project: options.project,
    source: { kind: command.kind === 'activate' ? 'activated-ability' : 'command', actor, spaceId: command.spaceId,
      ...(plan.sourceCardId && { cardId: plan.sourceCardId }) } });
  if (relocation && !relocation.ok) return relocation;
  if (!relocation && !plan.exchange) {
    for (const [id, change] of Object.entries(plan.changes)) {
      const tile = state.territories[id];
      const previousLevel = tile.level;
      Object.assign(tile, change);
      if (command.kind === 'improve' && !options.project) recordTerritoryUpgrade(state, actor, id, previousLevel, { cost: plan.cost });
    }
  }
  const movement = relocation?.movement.retainsOrigin ? relocation.movement : undefined;
  if (plan.invasion) {
    const { originId, spaceId } = plan.invasion;
    const battle = describeMovementCombat(state, originId, spaceId, actor, relocation.creature, cardsById, plan.cost,
      movement ? { movement } : undefined);
    const payment = plan.cost ? ` for ${plan.cost} crystals` : '';
    const origin = movement ? 'The original Pollen Swarm remains' : 'The origin is vacant';
    log(state, `${participant.name} ${plan.description}${payment}. ${origin}; no summon cost.`, 'combat', actionDetails);
    return { ...beginEquipment(state, battle), ...(plan.sourceCardId && { sourceCardId: plan.sourceCardId }) };
  }
  log(state, `${participant.name} ${plan.description} for ${plan.cost} crystals${plan.exchange ? discardSummary(plan.exchange) : ''}.`, 'command', actionDetails);
  if (plan.exchange) resolveNormalEntry(state, actor, command.spaceId, plan.exchange.definition, PHASES.LANDING);
  finishLandingActions(state);
  return { ok: true, ...(plan.sourceCardId && { sourceCardId: plan.sourceCardId }),
    ...(movement && { creatureMovement: movement }), ...(creatureExchange && { creatureExchange }) };
}

function resolveMovementArrival(state, actor, spaceId, { deferVictory = false, allowCommand = true } = {}) {
  if (allowCommand && territoryOwner(state, spaceId) === actor && !state.commandSpaces.includes(spaceId)) state.commandSpaces.push(spaceId);
  processArrival(state, actor, spaceId);
  return !deferVictory && spaceId === 0 ? checkBaseVictory(state, actor) : null;
}

function settleTransportation(state, actor, transport, { skipRoll = false, deferVictory = false, spellResumePhase } = {}) {
  const ownArrival = transport?.participant === actor;
  if (transport) {
    const { participant, to } = transport;
    state.participants[participant].position = to;
    if (ownArrival) {
      const matchResult = resolveMovementArrival(state, actor, to, { deferVictory, allowCommand: !spellResumePhase });
      if (matchResult) return matchResult;
    } else processArrival(state, participant, to, { forcedRelocation: true });
  }
  if (skipRoll || spellResumePhase) {
    state.movement = { kind: ownArrival ? 'transport' : 'skipped', participant: actor, path: [], index: 0,
      destination: state.participants[actor].position, arrived: ownArrival, ...(spellResumePhase && { spellResumePhase }) };
    if (skipRoll) log(state, `${name(state, actor)} skips the die roll.`, 'route');
  }
  return null;
}

function commitMovementRoute(state, actor, value, direction) {
  const route = planMovementRoute(state, actor, value, { direction });
  Object.freeze(route.path);
  state.movement = { ...route, kind: 'route', participant: actor, index: 0 };
  const origin = state.participants[actor].position;
  log(state, route.path.length ? `Route: ${origin} → ${route.path.join(' → ')}` : `Route: stay on space ${origin}.`, 'route');
  return { ok: true, value, source: state.lastRoll.source, ...route };
}

function diceMovementDetails(state, actor, selectedDice) {
  const participant = state.participants[actor];
  const modifiers = movementModifiers(state, actor);
  const directionStatus = modifiers.direction.at(-1);
  const roll = movementRollRule(state, actor, undefined, selectedDice);
  const directions = movementDirectionOptions(participant.direction, directionStatus?.id);
  return { modifiers, directionStatus, roll, directions };
}

/** Both seats can forecast the same public choices without sampling or spending dice. */
export function previewDiceMovement(state, actor, dieIds) {
  if (!usesPhase40(state) || !canRoll(state, actor)) return reject('Dice selection is not available now.');
  if (pendingSetupJump(state, actor)) return reject('Your setup Jump replaces dice selection.');
  const selection = selectBagDice(state, actor, dieIds);
  if (!selection.ok) return selection;
  const { roll, directions } = diceMovementDetails(state, actor, selection.selectedDice);
  const routes = roll.results.flatMap(distance => (distance === 0 ? directions.slice(0, 1) : directions)
    .map(direction => ({ distance, ...planMovementRoute(state, actor, distance, { direction }) })));
  return { ...selection, selectedDice: selection.selectedDice.map(die => ({ ...die })), possibleDistances: roll.results,
    sourceName: roll.name, directions, routes, ...(roll.firstDieFaces && { firstDieFaces: roll.firstDieFaces }) };
}

export function previewSetupJump(state, actor) {
  return canRoll(state, actor) ? pendingSetupJump(state, actor) : null;
}

/** Commit the setup teleport or select all dice before the ordinary route. */
export function commitRoll(state, actor, rng = Math.random, dieIds) {
  if (!canRoll(state, actor)) return { ok: false, reason: 'Roll not legal now' };
  const participant = state.participants[actor];
  const jump = pendingSetupJump(state, actor);
  if (jump) {
    if (dieIds !== undefined) return reject('Your setup Jump replaces dice selection.');
    const transport = { participant: actor, from: participant.position, to: jump.destination };
    delete participant.setupJumpElement;
    state.hasRolled = true;
    log(state, `${participant.name} used ${jump.element} Jump to teleport to space ${jump.destination}.`, 'route', { setupJump: jump });
    const matchResult = settleTransportation(state, actor, transport, { skipRoll: true });
    return { ok: true, transport, movement: state.movement, ...(matchResult && { matchResult }) };
  }
  const selection = usesPhase40(state) && selectBagDice(state, actor, dieIds);
  if (selection && !selection.ok) return selection;
  const { selectedDice } = selection || {};
  const { modifiers, directionStatus, roll, directions } = diceMovementDetails(state, actor, selectedDice);
  const directionRule = statusDefinition(directionStatus?.id);
  const { id: dieSource, name: dieName, results, status: dieStatus } = roll;
  const directionOnly = (dieSource === 'normal' || dieSource === 'bag') && directionRule;
  const source = directionOnly ? directionRule.id : dieSource;
  const sourceName = directionOnly ? directionRule.name : dieName;
  const diceSelection = selectedDice && { selectedDice: selectedDice.map(die => ({ ...die })), possibleDistances: [...results] };
  const presentation = {
    sourceCardId: (dieStatus ?? (directionOnly ? directionStatus : null))?.sourceCardId,
    ...(directionStatus && { dieSource, directionStatusId: directionStatus.id, directionSourceCardId: directionStatus.sourceCardId }),
    ...diceSelection,
  };
  const value = results.length === 1 ? results[0] : results[selectedDice ? sampleDiceIndex(results.length, rng) : Math.floor(rng() * results.length)];
  if (selectedDice) spendBagDice(participant, selectedDice);
  state.hasRolled = true;
  state.lastRoll = { participant: actor, value, source, ...(directionStatus && { dieSource, directionStatusId: directionStatus.id }), ...diceSelection };
  const rollDetails = {
    ...diceSelection,
    ...((modifiers.die.length || modifiers.direction.length) && { movementModifiers: {
      die: modifiers.die.map(status => status.id), direction: modifiers.direction.map(status => status.id),
    } }),
  };
  const directionText = directionRule && !directionOnly ? ` · ${directionRule.name}` : '';
  const description = selectedDice ? `committed ${selectedDice.map(die => die.value).join(' and ')} for ${value} (${sourceName}${directionText})` :
    `rolled ${value} (${sourceName}${directionText})`;
  log(state, `${participant.name} ${description}.`, 'roll', rollDetails);
  consumeStatus(state, 'player', actor, 'next-roll', 'by the committed roll');
  if (value > 0 && directions.length > 1) {
    Object.freeze(directions);
    state.movement = { kind: 'choosing-direction', participant: actor, path: [], index: 0, value, directions };
    return { ok: true, value, source, ...presentation, path: [], directionChoice: true, directions };
  }
  return { ...commitMovementRoute(state, actor, value, directions[0]), ...presentation };
}

export function chooseMovementDirection(state, actor, direction) {
  const movement = state.movement;
  if (state.matchResult || state.phase !== PHASES.MOVE || state.activeParticipant !== actor || movement?.participant !== actor ||
      movement.kind !== 'choosing-direction' || !movement.directions.includes(direction)) return reject('Choose a legal direction for the committed die roll.');
  return commitMovementRoute(state, actor, movement.value, direction);
}

export function canTradeAtExchange(state, actor, visit) {
  const m = state.movement;
  return !hasPendingObligations(state) && visit && state.exchangeVisit === visit && visit.actor === actor && state.activeParticipant === actor &&
    [PHASES.MOVE, PHASES.SPELL_MOVE].includes(state.phase) && m?.participant === actor && m.index === m.path.length &&
    (m.destination ?? m.path.at(-1)) === visit.spaceId && state.participants[actor].position === visit.spaceId;
}

export function previewExchange(state, actor, visit, trade) {
  if (!canTradeAtExchange(state, actor, visit)) return reject('No current Exchange visit for this participant.');
  return quoteShareTrade(state.participants[actor], deriveShareMarket(state), trade);
}

function applyShareTrade(state, actor, quote, logKind) {
  const participant = state.participants[actor];
  participant.crystals = quote.walletAfter;
  participant.shares[quote.element] = quote.quantityAfter;
  const venue = logKind === 'liquidation' ? (state.tollObligation?.kind === 'toll' ? ' to cover the toll' : ' to cover the debt') : ' at the Exchange';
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
  if (state.matchResult || !m || state.pendingDiscard || state.combatEncounter || state.combatResult || state.equipmentDecision ||
      hasPendingObligations(state) || state.phase === PHASES.PENDING_DEBT) {
    return reject('No movement in progress');
  }
  if (m.participant !== state.activeParticipant) {
    // Earlier movement fixtures supply inactive relocations using only a path.
    const destination = m.path.at(-1);
    if (m.kind || !state.participants[m.participant] || !MAP.spaces[destination]) return reject('No movement in progress');
    state.movement = null;
    settleTransportation(state, state.activeParticipant, { participant: m.participant, to: destination });
    return { ok: true, done: true };
  }
  if (m.kind === 'choosing-direction') return reject('Choose a direction before continuing movement.');
  const participant = state.participants[m.participant];
  const entered = m.path[m.index] ?? participant.position;
  const tookStep = m.index < m.path.length;
  const zeroArrival = m.path.length === 0 && !m.arrived && m.kind !== 'skipped';
  if (tookStep || zeroArrival) {
    participant.position = entered;
    m.index += Number(tookStep);
    m.arrived = true;
    if (tookStep && entered === m.stopSpaceId) {
      if (m.stopReason.kind === 'snare') consumeStatus(state, 'territory', entered, 'route-entry', 'to stop movement');
      log(state, `${m.stopReason.label} stopped ${participant.name} on space ${entered}.`, 'route');
    }
    const matchResult = resolveMovementArrival(state, m.participant, entered);
    if (matchResult) return { ok: true, done: true, matchResult };
  }
  if (m.index < m.path.length) return { ok: true, done: false };
  if (!m.exchangeOpened && m.kind !== 'skipped' && MAP.spaces[entered].type === 'exchange' &&
      [PHASES.MOVE, PHASES.SPELL_MOVE].includes(state.phase)) {
    m.exchangeOpened = true;
    state.exchangeVisit = Object.freeze({ actor: m.participant, spaceId: entered });
    return { ok: true, done: false, exchangeVisit: state.exchangeVisit };
  }
  state.movement = null;
  const landingId = nextMatchSequence(state, 'landing') ?? ++nextLandingId;
  const result = resolveLanding(state, { id: landingId, visitor: m.participant, spaceId: entered,
    ...(m.spellResumePhase && { spellPhase: PHASES.SECOND_SPELL }) }, m.spellResumePhase);
  return { ok: true, done: true, ...result };
}

/** End -> hand over to the next participant; the round advances after both have played. */
export function endTurn(state, actor, drawOptions) {
  if (!canEndTurn(state, actor, drawOptions?.cardsById)) return { ok: false, reason: 'End Turn not legal now' };
  advanceTurn(state, actor, drawOptions);
  return { ok: true };
}

function isFinalTurn(state) {
  return state.round === CONFIG.roundLimit && state.turnIndex === state.turnOrder.length - 1;
}

function advanceTurn(state, actor, drawOptions) {
  if (usesPhase40(state)) state.extraDieFor = null;
  if (state.quickAction) cancelQuickAction(state, 'when the turn ended');
  // Bankruptcy can skip the last optional phase. Its timed effects still reach
  // their scheduled expiry before the turn hands over to the other participant.
  if (!state.legacySingleSpellPhase && !state.boardActionsFinished) {
    expirePhaseStatuses(state, PHASES.SECOND_SPELL, state.postMovementActions ? PHASES.POST_MOVE : PHASES.SECOND_SPELL);
  }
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

/** Server-only persistence. Capture these alongside state to preserve exact references. */
export function captureRuleContinuations(state) {
  const obligation = obligationAfterDiscard.get(state);
  const spellCombat = spellCombats.get(state);
  let serialSpellCombat;
  if (spellCombat) {
    // Only the live draw/RNG context is supplied again on restoration.
    const { options: _options, ...serial } = spellCombat;
    serialSpellCombat = serial;
  }
  return {
    sealedEquipment: sealedEquipment.get(state),
    obligationAfterDiscard: obligation && { kind: obligation.kind },
    privatePileChoice: privatePileChoices.get(state),
    spellCombat: serialSpellCombat,
    spellLandingCombatEnd: spellLandingCombatEnd.has(state),
  };
}

export function restoreRuleContinuations(state, continuations, drawOptions) {
  if (continuations.sealedEquipment) sealedEquipment.set(state, continuations.sealedEquipment);
  if (continuations.obligationAfterDiscard) {
    obligationAfterDiscard.set(state, { ...continuations.obligationAfterDiscard, drawOptions });
  }
  if (continuations.privatePileChoice) privatePileChoices.set(state, continuations.privatePileChoice);
  if (continuations.spellCombat) spellCombats.set(state, { ...continuations.spellCombat, options: drawOptions });
  if (continuations.spellLandingCombatEnd) spellLandingCombatEnd.set(state, { drawOptions });
}
