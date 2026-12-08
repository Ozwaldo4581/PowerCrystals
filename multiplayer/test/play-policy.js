import { usesPhase40 } from '../../config.js';
import { attachmentOptions } from '../../attachments.js';
import { movementDiceChoices } from '../../dice-bag.js';
import { checkEquipment } from '../../equipment.js';
import { getPublicSetup } from '../../prematch.js';
import { commandCandidates } from '../../rival-candidates.js';
import { canDiscard, canEndTurn, canPassPostMovement, checkInvasion, checkSpell, checkSummon,
  getPrivatePileDecision, previewDebtShareSale, previewExchange, previewLiquidation, previewSpell } from '../../rules.js';
import { deriveShareMarket, MAX_SHARE_PURCHASE, SHARE_ELEMENTS } from '../../shares.js';
import { enteringCombatStatus } from '../../status-rule-gates.js';
import { describeMatchDecision } from '../runtime.js';

function makePolicyRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function chooseDiscards(quote) {
  if (!quote.awaitingDiscards) return undefined;
  return quote.discardOptions.slice(0, quote.discardCount).map(({ instanceId }) => instanceId);
}

function deployments(state, actor, cardsById, check, type) {
  return state.participants[actor].hand.flatMap(({ instanceId }) => {
    const quote = check(state, actor, instanceId, cardsById);
    return quote.ok ? [{ type, instanceId, discardInstanceIds: chooseDiscards(quote) }] : [];
  });
}

function spells(state, actor, cardsById) {
  return state.participants[actor].hand.flatMap(({ instanceId, cardId }) => {
    if (cardsById[cardId].kind !== 'spell') return [];
    const initial = checkSpell(state, actor, instanceId, cardsById);
    if (!initial.ok) return [];
    const discardInstanceIds = chooseDiscards(initial);
    const choices = discardInstanceIds ? checkSpell(state, actor, instanceId, cardsById, discardInstanceIds) : initial;
    if (!choices.ok) return [];
    return choices.targets.flatMap(({ id: targetId }) => {
      const quote = previewSpell(state, actor, instanceId, targetId, cardsById, discardInstanceIds);
      if (!quote.ok) return [];
      const action = { type: 'spell', instanceId, targetId, discardInstanceIds };
      if (!quote.awaitingChoice) return [action];
      return quote.decision.options.map(({ id: optionId }) => ({ ...action, choiceSelection: { decisionId: quote.decision.id, optionId } }));
    });
  });
}

function commands(state, actor, cardsById, quick) {
  return Array.from(commandCandidates(state, actor, cardsById, chooseDiscards, quick), ({ type, command }) => ({ type, command }));
}

function trades(state, actor) {
  const { crystals, shares } = state.participants[actor];
  const market = deriveShareMarket(state);
  return SHARE_ELEMENTS.flatMap(element => {
    const quantity = Math.min(MAX_SHARE_PURCHASE, Math.floor((crystals - 110) / market[element].price));
    return crystals < 110 ? [{ kind: 'sell', element, quantity: shares[element] }] : [{ kind: 'buy', element, quantity }];
  }).filter(trade => trade.quantity > 0 && previewExchange(state, actor, state.exchangeVisit, trade).ok);
}

function liquidate(state, actor) {
  const { shares } = state.participants[actor];
  const market = deriveShareMarket(state);
  for (const element of SHARE_ELEMENTS) {
    const quantity = Math.min(shares[element], Math.ceil(state.tollObligation.remaining / market[element].price));
    if (previewDebtShareSale(state, actor, element, quantity).ok) return { type: 'sell-shares', element, quantity };
  }
  const spaces = Object.keys(state.territories).map(Number);
  const release = spaces.map(spaceId => previewLiquidation(state, actor, spaceId)).filter(quote => quote.ok)
    .sort((left, right) => left.collateralLoss - right.collateralLoss)[0];
  return release && { type: 'liquidate', spaceId: release.spaceId };
}

/** Test policy controls both seats through the same intentions submitted by browsers. */
export function createPlayPolicy(seed, cardsById) {
  const random = makePolicyRandom(seed);
  const pick = options => options[Math.floor(random() * options.length)];

  function choose(state, decision, actor) {
    const participant = state.participants[actor];
    const cast = () => pick(spells(state, actor, cardsById));
    const boardAction = () => {
      if (!usesPhase40(state) && state.boardActionUsed) return undefined;
      const action = pick(deployments(state, actor, cardsById, checkSummon, 'summon')) ??
        pick(commands(state, actor, cardsById, false));
      if (action || !usesPhase40(state)) return action;
      const attachment = pick(attachmentOptions(state, actor, cardsById));
      return attachment && { type: 'attach', spaceId: attachment.spaceId, instanceId: attachment.instance.instanceId };
    };

    switch (decision.kind) {
      case 'setup-token': return { type: 'setup-token', tokenId: pick(getPublicSetup(state).legalTokens).id };
      case 'first-spell':
      case 'second-spell': return (random() < .85 && cast()) || { type: 'pass-spell' };
      case 'roll': {
        if (!usesPhase40(state)) return { type: 'roll' };
        const dice = pick(movementDiceChoices(state, actor));
        return dice && { type: 'roll', dieIds: dice.map(die => die.id) };
      }
      case 'direction': return { type: 'direction', direction: pick(state.movement.directions) };
      case 'exchange': return { type: 'exchange', trade: (random() < .85 && pick(trades(state, actor))) || null };
      case 'landing': return (random() < .8 && pick(deployments(state, actor, cardsById, checkInvasion, 'invade'))) || { type: 'pay-toll' };
      case 'equipment': {
        const { battle, role } = state.equipmentDecision;
        const status = enteringCombatStatus(battle, role);
        const fighter = battle[role];
        const items = participant.hand.filter(({ instanceId }) =>
          checkEquipment(participant, fighter.cardId, instanceId, cardsById, state, status, fighter.attachment).ok);
        return { type: 'equip', instanceId: (random() < .9 && pick(items)?.instanceId) || null };
      }
      case 'combat-choice': return { type: 'combat-choice', optionId: pick(state.combatChoice.options).id };
      case 'combat-continue': return { type: 'continue-combat' };
      case 'discard': {
        const hand = participant.hand.filter(({ instanceId }) => canDiscard(state, actor, instanceId, state.pendingDiscard.drawId));
        return { type: 'discard', instanceId: pick(hand)?.instanceId };
      }
      case 'private-pile': {
        const option = pick(getPrivatePileDecision(state, actor).cards);
        return { type: 'private-pile', instanceId: option.optionId ?? option.instanceId };
      }
      case 'liquidation': return liquidate(state, actor);
      case 'quick-action': return (random() < .9 && pick(commands(state, actor, cardsById, true))) || { type: 'decline-quick' };
      case 'post-movement': {
        const chosen = (state.round + seed) % 2 ? cast() ?? boardAction() : boardAction() ?? cast();
        if (chosen) return chosen;
        if (canEndTurn(state, actor, cardsById)) return { type: 'end-turn' };
        if (canPassPostMovement(state, actor, cardsById)) return { type: 'pass-post-movement' };
        return undefined;
      }
      case 'board-actions': return boardAction() ?? { type: 'finish-board-actions' };
      case 'end-turn': return { type: 'end-turn' };
    }
  }

  return state => {
    const decision = describeMatchDecision(state);
    if (!decision) throw new Error(`No decision in ${state.phase} on round ${state.round}.`);
    const actor = decision.actor ?? pick(decision.actors);
    const action = choose(state, decision, actor);
    if (!action) throw new Error(`No legal policy action for ${actor} at ${decision.kind} on round ${state.round}.`);
    return { actor, action, decision: decision.kind };
  };
}
