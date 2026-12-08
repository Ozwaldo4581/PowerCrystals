import { canChoosePostMovement, canDiscard, canEndTurn, canFinishBoardActions, canUseSpellPhase, checkSpell, previewSpell, checkSummon, checkInvasion,
  getLandingDecision, checkCommandSite, commandSpacesFor, previewTerritoryCommand, creatureMovementTargets,
  activatedAbilityOptions, previewLiquidation,
  canTradeAtExchange, previewExchange, previewDebtShareSale } from './rules.js';
import { checkEquipment } from './equipment.js';
import { SHARE_ELEMENTS, MAX_SHARE_PURCHASE } from './shares.js';
import { usesPhase40 } from './config.js';

export const R = 'rival', P = 'player';

export function loadouts(participant, fighter, cards, unique = false, state, status = fighter.combatStatus) {
  const options = [null], seen = new Set();
  for (const { instanceId, cardId } of participant.hand) {
    if (unique && seen.has(cardId)) continue;
    const check = checkEquipment(participant, fighter.cardId, instanceId, cards, state, status, fighter.attachment);
    if (check.ok) { options.push(check.equipment); seen.add(cardId); }
  }
  return options;
}

export function* commandCandidates(s, actor, cards, chooseDiscards, quick) {
  for (const spaceId of commandSpacesFor(s, actor)) {
    const site = checkCommandSite(s, actor, spaceId);
    if (!site.ok) continue;
    const commands = [];
    for (let target = site.territory.level + 1; target <= 5; target++) commands.push({ kind: 'improve', spaceId, target });
    for (const target of SHARE_ELEMENTS) commands.push({ kind: 'terrain', spaceId, target });
    if (!quick) for (const copy of s.participants[actor].hand) {
      if (cards[copy.cardId]?.kind === 'creature') commands.push({ kind: 'exchange', spaceId, target: copy.instanceId });
    }
    for (const { id: target, ok } of creatureMovementTargets(s, actor, spaceId, cards)) {
      if (ok) commands.push({ kind: 'move', spaceId, target });
    }
    for (const { id: target, ok } of activatedAbilityOptions(s, actor, spaceId, cards)) {
      if (ok !== false) commands.push({ kind: 'activate', spaceId, target });
    }
    for (const command of commands) {
      let quote = previewTerritoryCommand(s, actor, command, cards);
      if (quote.ok && quote.awaitingDiscards) {
        command.discardInstanceIds = chooseDiscards(quote);
        quote = previewTerritoryCommand(s, actor, command, cards);
      }
      if (quote.ok) yield { type: 'command', command, quote };
    }
  }
}

function* spellCandidates(s, cards, chooseDiscards) {
  if (!canUseSpellPhase(s, R)) return;
  for (const { instanceId } of s.participants[R].hand) {
    let spell = checkSpell(s, R, instanceId, cards);
    if (!spell.ok) continue;
    const discardInstanceIds = chooseDiscards(spell);
    if (discardInstanceIds) spell = checkSpell(s, R, instanceId, cards, discardInstanceIds);
    if (!spell.ok) continue;
    for (const { id: targetId } of spell.targets) {
      const quote = previewSpell(s, R, instanceId, targetId, cards, discardInstanceIds);
      if (!quote.ok) continue;
      if (!quote.awaitingChoice) {
        yield { type: 'spell', instanceId, targetId, quote, discardInstanceIds };
        continue;
      }
      for (const option of quote.decision.options) {
        const choiceSelection = { decisionId: quote.decision.id, optionId: option.id };
        const selected = previewSpell(s, R, instanceId, targetId, cards, discardInstanceIds, choiceSelection);
        if (selected.ok) yield { type: 'spell', instanceId, targetId, quote: selected, discardInstanceIds, choiceSelection };
      }
    }
  }
}

function* boardCandidates(s, cards, chooseDiscards, quick = false) {
  if (!quick && !usesPhase40(s) && s.boardActionUsed) return;
  if (!quick) for (const { instanceId } of s.participants[R].hand) {
    const check = checkSummon(s, R, instanceId, cards);
    if (!check.ok) continue;
    const discardInstanceIds = chooseDiscards(check);
    const quote = discardInstanceIds ? checkSummon(s, R, instanceId, cards, discardInstanceIds) : check;
    if (quote.ok) yield { type: 'summon', instanceId, discardInstanceIds, quote };
  }
  yield* commandCandidates(s, R, cards, chooseDiscards, quick);
}

// The same check/preview entry points used by the human UI. Optional actions
// start with Pass (or mandatory toll), which also wins ties.
export function* candidates(s, kind, cards, { economy, reserve, discardValue = () => 0 }) {
  const r = s.participants[R];
  const postMovement = s.postMovementActions && !s.postMovementPassed && canChoosePostMovement(s, R);
  const chooseDiscards = quote => quote.awaitingDiscards ? [...quote.discardOptions]
    .sort((left, right) => discardValue(left) - discardValue(right))
    .slice(0, quote.discardCount).map(copy => copy.instanceId) : undefined;
  if (kind === 'discard') {
    const drawId = s.pendingDiscard?.drawId;
    for (const copy of r.hand) if (canDiscard(s, R, copy.instanceId, drawId)) yield { type: kind, ...copy };
  } else if (kind === 'direction' && s.movement?.kind === 'choosing-direction' && s.movement.participant === R) {
    for (const direction of s.movement.directions) yield { type: kind, direction, value: s.movement.value };
  } else if (kind === 'spell' && canUseSpellPhase(s, R)) {
    yield { type: 'pass' };
    yield* spellCandidates(s, cards, chooseDiscards);
  } else if (kind === 'post-movement' && postMovement) {
    yield { type: 'pass' };
    yield* boardCandidates(s, cards, chooseDiscards);
    yield* spellCandidates(s, cards, chooseDiscards);
  } else if (kind === 'landing') {
    const decision = getLandingDecision(s, R);
    if (!decision.ok) return;
    yield { type: 'toll', toll: decision.toll };
    for (const { instanceId } of r.hand) {
      const check = checkInvasion(s, R, instanceId, cards);
      if (!check.ok) continue;
      const discardInstanceIds = chooseDiscards(check);
      const quote = discardInstanceIds ? checkInvasion(s, R, instanceId, cards, discardInstanceIds) : check;
      if (quote.ok) yield { type: 'invade', instanceId, discardInstanceIds, battle: quote.encounter, quote };
    }
  } else if ((kind === 'board' && (postMovement || canFinishBoardActions(s, R) || canEndTurn(s, R))) ||
    (kind === 'quick' && s.quickAction?.actor === R)) {
    const quick = kind === 'quick';
    yield { type: 'pass' };
    yield* boardCandidates(s, cards, chooseDiscards, quick);
  } else if (kind === 'exchange' && canTradeAtExchange(s, R, s.exchangeVisit)) {
    yield { type: 'pass' };
    for (const element of SHARE_ELEMENTS) {
      const { price } = economy.market[element], own = r.shares[element], opp = s.participants[P].shares[element];
      const max = Math.min(MAX_SHARE_PURCHASE, Math.floor(r.crystals / price));
      for (let quantity = 1; quantity <= max; quantity++) {
        const trade = { kind: 'buy', element, quantity };
        const quote = previewExchange(s, R, s.exchangeVisit, trade);
        if (quote.ok) yield { type: kind, trade, quote };
      }
      // Bounded sale breakpoints: reserve, lead preservation/loss, and endpoints.
      const need = (reserve - r.crystals) / price;
      for (const quantity of new Set([1, own, own - opp - 1, own - opp, Math.floor(need), Math.ceil(need)])) {
        const trade = { kind: 'sell', element, quantity };
        const quote = previewExchange(s, R, s.exchangeVisit, trade);
        if (quote.ok) yield { type: kind, trade, quote };
      }
    }
  } else if (kind === 'debt' && s.tollObligation?.debtor === R) {
    for (const spaceId of Object.keys(s.territories).map(Number)) {
      const quote = previewLiquidation(s, R, spaceId);
      if (quote.ok) yield { type: kind, quote };
    }
    for (const element of SHARE_ELEMENTS) {
      const quantity = Math.min(r.shares[element], Math.ceil(s.tollObligation.remaining / economy.market[element].price));
      const quote = previewDebtShareSale(s, R, element, quantity);
      if (quote.ok) yield { type: kind, quote };
    }
  }
}
