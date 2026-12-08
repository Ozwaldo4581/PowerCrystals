import { MAP, PLAYTEST_RULES_VERSION } from '../config.js';
import { createInitialState } from '../state.js';
import { startMatchSetup, flipMatchSetupCoin, commitMatchSetupToken, finalizeMatchSetup } from '../prematch.js';
import {
  PHASES, acknowledgeCombat, checkInvasion, chooseMovementDirection, commitAttachment, commitCombatChoice, commitEquipment,
  commitExchange, commitInvasion, commitPrivatePileChoice, commitRoll, commitSpell, completeInvasion,
  concedeMatch, declineQuickAction, discardCard, endTurn, executeTerritoryCommand, finishBoardActions,
  getPrivatePileDecision, liquidateShares, liquidateTerritory, passPostMovement, passSpell, payLandingToll,
  previewDebtShareSale, previewLiquidation, previewTerritoryCommand, stepMovement, summonCreature,
} from '../rules.js';

const SEATS = Object.freeze(['player', 'rival']);
const ok = () => ({ ok: true });
const reject = reason => ({ ok: false, reason });

export function initializeMatch({ matchId, identityKey, decksById, cardsById, rng, shuffleRng, setupRng,
  rulesVersion = PLAYTEST_RULES_VERSION, victoryTarget }) {
  if (typeof matchId !== 'string' || !matchId || !decksById?.starter_fire_earth?.recipe || !decksById?.rival_fixed?.recipe ||
      !cardsById || [rng, shuffleRng, setupRng].some(stream => typeof stream !== 'function')) {
    throw new TypeError('A match requires an identity, two recipes, a catalogue and three random streams.');
  }
  const state = createInitialState({ matchId, identityKey, postMovementActions: true, rulesVersion, victoryTarget });
  state.participants.player.name = 'Player 1';
  state.participants.rival.name = 'Player 2';
  state.onlineActionSequence = 0;
  state.combatAcknowledgements = [];
  state.presentation = null;
  const setup = startMatchSetup(state, setupRng);
  if (!setup.ok) throw new Error(setup.reason);
  const coin = flipMatchSetupCoin(state, state.setup.id, setupRng);
  if (!coin.ok) throw new Error(coin.reason);
  return state;
}

function decision(state, kind, actor, key = '') {
  return { kind, actor, id: JSON.stringify([state.matchId, state.round, state.turnIndex, kind, actor, key, state.onlineActionSequence ?? 0]) };
}

/** Stable public routing information. Decision options remain behind the seat boundary. */
export function describeMatchDecision(state) {
  if (state.matchResult) return null;
  if (state.setup?.status === 'placing-tokens') {
    return decision(state, 'setup-token', state.setup.actor, state.setup.choices.length);
  }
  if (state.combatResult) {
    const actors = SEATS.filter(seat => !state.combatAcknowledgements?.includes(seat));
    return { ...decision(state, 'combat-continue', actors.length === 1 ? actors[0] : null, state.battleHistory.length), actors };
  }
  if (state.phase === PHASES.DRAW && state.pendingDiscard) return decision(state, 'discard', state.pendingDiscard.actor);
  if (state.phase === PHASES.COMBAT_CHOICE && state.combatChoice) {
    return decision(state, 'combat-choice', state.combatChoice.controller, state.combatChoice.id);
  }
  if (state.equipmentDecision) return decision(state, 'equipment', state.equipmentDecision.actor, state.equipmentDecision.role);
  if (state.phase === PHASES.PENDING_DEBT && state.tollObligation?.status === 'pending') {
    return decision(state, 'liquidation', state.tollObligation.debtor, state.tollObligation.id);
  }
  if (state.exchangeVisit) return decision(state, 'exchange', state.exchangeVisit.actor, state.exchangeVisit.spaceId);
  if (state.movement?.kind === 'choosing-direction') return decision(state, 'direction', state.movement.participant);
  if (state.combatEncounter || state.movement) return null;
  const actor = state.activeParticipant;
  if (!SEATS.includes(actor)) return null;
  if (state.phase === PHASES.SPELL_CHOICE) {
    const pile = getPrivatePileDecision(state, actor);
    return pile ? decision(state, 'private-pile', actor, pile.id) : null;
  }
  if (state.phase === PHASES.LANDING_DECISION) return decision(state, 'landing', actor, state.lastLanding?.id);
  if (state.quickAction) return decision(state, 'quick-action', state.quickAction.actor, state.quickAction.instanceId);
  switch (state.phase) {
    case PHASES.SPELL: return decision(state, 'first-spell', actor);
    case PHASES.SECOND_SPELL: return decision(state, 'second-spell', actor);
    case PHASES.MOVE: return decision(state, 'roll', actor);
    case PHASES.POST_MOVE: return decision(state, 'post-movement', actor);
    case PHASES.LANDING: return decision(state, 'board-actions', actor);
    case PHASES.END: return decision(state, 'end-turn', actor);
    default: return null;
  }
}

const actionTypes = Object.freeze({
  'setup-token': ['setup-token'],
  'first-spell': ['spell', 'pass-spell'],
  'second-spell': ['spell', 'pass-spell'],
  roll: ['roll', 'command'],
  direction: ['direction'],
  exchange: ['exchange'],
  landing: ['pay-toll', 'invade'],
  equipment: ['equip'],
  'combat-choice': ['combat-choice'],
  'combat-continue': ['continue-combat'],
  discard: ['discard'],
  'private-pile': ['private-pile'],
  liquidation: ['sell-shares', 'liquidate'],
  'quick-action': ['command', 'decline-quick'],
  'post-movement': ['summon', 'spell', 'command', 'attach', 'pass-post-movement', 'end-turn'],
  'board-actions': ['summon', 'command', 'finish-board-actions', 'end-turn'],
  'end-turn': ['end-turn'],
});

const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const string = value => typeof value === 'string' && value.length > 0 && value.length <= 2048;
const target = value => string(value) || Number.isSafeInteger(value);
const space = value => Number.isInteger(value) && value >= 0 && value < MAP.spaces.length;
const onlyFields = (value, fields) => Object.keys(value).every(key => fields.includes(key));
const optionalDiscards = value => value === undefined || (Array.isArray(value) && value.length <= 12 && value.every(string));
const spellChoice = value => value === undefined || (object(value) && onlyFields(value, ['decisionId', 'optionId', 'kind', 'controller']) &&
  string(value.decisionId) && target(value.optionId) &&
  (value.kind === undefined || string(value.kind)) && (value.controller === undefined || SEATS.includes(value.controller)));

export function isMatchAction(action) {
  if (!object(action) || !string(action.type)) return false;
  const fields = (...payload) => onlyFields(action, ['type', ...payload]);
  switch (action.type) {
    case 'setup-token': return fields('tokenId') && string(action.tokenId);
    case 'direction': return fields('direction') && string(action.direction);
    case 'exchange': return fields('trade') && (action.trade === null ||
      (object(action.trade) && onlyFields(action.trade, ['kind', 'element', 'quantity']) && string(action.trade.kind) &&
      string(action.trade.element) && Number.isSafeInteger(action.trade.quantity)));
    case 'invade':
    case 'summon': return fields('instanceId', 'discardInstanceIds') && string(action.instanceId) && optionalDiscards(action.discardInstanceIds);
    case 'spell': return fields('instanceId', 'targetId', 'discardInstanceIds', 'choiceSelection') &&
      string(action.instanceId) && target(action.targetId) && optionalDiscards(action.discardInstanceIds) && spellChoice(action.choiceSelection);
    case 'command': return fields('command') && object(action.command) && onlyFields(action.command, ['spaceId', 'kind', 'target', 'discardInstanceIds']) &&
      space(action.command.spaceId) && string(action.command.kind) &&
      (action.command.target === undefined || target(action.command.target)) && optionalDiscards(action.command.discardInstanceIds);
    case 'equip': return fields('instanceId') && (action.instanceId === null || string(action.instanceId));
    case 'attach': return fields('spaceId', 'instanceId') && space(action.spaceId) && string(action.instanceId);
    case 'combat-choice': return fields('optionId') && target(action.optionId);
    case 'discard':
    case 'private-pile': return fields('instanceId') && string(action.instanceId);
    case 'sell-shares': return fields('element', 'quantity') && string(action.element) && Number.isSafeInteger(action.quantity);
    case 'liquidate': return fields('spaceId') && space(action.spaceId);
    case 'roll': return fields('dieIds') && (action.dieIds === undefined ||
      (Array.isArray(action.dieIds) && action.dieIds.length >= 1 && action.dieIds.length <= 2 && action.dieIds.every(string)));
    case 'pass-spell':
    case 'pay-toll':
    case 'continue-combat':
    case 'decline-quick':
    case 'pass-post-movement':
    case 'finish-board-actions':
    case 'end-turn':
    case 'concede': return fields();
    default: return false;
  }
}

function acknowledgeForSeat(state, actor) {
  const acknowledged = [...(state.combatAcknowledgements ?? []), actor];
  if (acknowledged.length < SEATS.length) {
    state.combatAcknowledgements = acknowledged;
    return ok();
  }
  if (!acknowledgeCombat(state, state.combatResult)) return reject('This combat result has already been acknowledged.');
  state.combatAcknowledgements = [];
  return ok();
}

function commitAction(state, actor, action, options) {
  const { decksById, cardsById, rng, shuffleRng, setupRng } = options;
  const draw = { decksById, cardsById, rng, shuffleRng, setupRng };
  const { instanceId, discardInstanceIds } = action;
  switch (action.type) {
    case 'setup-token': {
      const result = commitMatchSetupToken(state, state.setup.id, actor, action.tokenId, setupRng);
      if (!result.ok || state.setup.status !== 'ready') return result;
      const finalized = finalizeMatchSetup(state, state.setup.id, draw);
      if (!finalized.ok) throw new Error(finalized.reason);
      return finalized;
    }
    case 'spell': return commitSpell(state, actor, instanceId, action.targetId, cardsById, undefined,
      { ...draw, discardInstanceIds, choiceSelection: action.choiceSelection });
    case 'pass-spell': return passSpell(state, actor, draw);
    case 'roll': return commitRoll(state, actor, rng, action.dieIds);
    case 'direction': return chooseMovementDirection(state, actor, action.direction);
    case 'exchange': return commitExchange(state, actor, state.exchangeVisit, action.trade);
    case 'pay-toll': return payLandingToll(state, actor, state.lastLanding, draw);
    case 'invade': {
      const quote = checkInvasion(state, actor, instanceId, cardsById, discardInstanceIds);
      return quote.ok ? commitInvasion(state, actor, state.lastLanding, instanceId, cardsById, discardInstanceIds, quote) : quote;
    }
    case 'equip': return commitEquipment(state, actor, state.equipmentDecision, instanceId, cardsById, rng);
    case 'attach': return commitAttachment(state, actor, action.spaceId, instanceId, cardsById);
    case 'combat-choice': return commitCombatChoice(state, actor, state.combatChoice.id, action.optionId);
    case 'continue-combat': return acknowledgeForSeat(state, actor);
    case 'discard': return discardCard(state, actor, instanceId, state.pendingDiscard.drawId, draw);
    case 'private-pile': return commitPrivatePileChoice(state, actor, getPrivatePileDecision(state, actor)?.id, instanceId, cardsById, draw);
    case 'sell-shares': {
      const quote = previewDebtShareSale(state, actor, action.element, action.quantity);
      return quote.ok ? liquidateShares(state, actor, quote, draw) : quote;
    }
    case 'liquidate': {
      const quote = previewLiquidation(state, actor, action.spaceId);
      return quote.ok ? liquidateTerritory(state, actor, quote, draw) : quote;
    }
    case 'summon': return summonCreature(state, actor, instanceId, cardsById, discardInstanceIds);
    case 'command': {
      const { kind, spaceId, target, discardInstanceIds } = action.command;
      const command = { kind, spaceId, target, discardInstanceIds };
      const expected = previewTerritoryCommand(state, actor, command, cardsById);
      return expected.ok ? executeTerritoryCommand(state, actor, command, cardsById, { ...draw, expected }) : expected;
    }
    case 'decline-quick': return declineQuickAction(state, actor, state.quickAction);
    case 'pass-post-movement': return passPostMovement(state, actor, cardsById);
    case 'finish-board-actions': return finishBoardActions(state, actor);
    case 'end-turn': return endTurn(state, actor, draw);
    default: return reject('Unknown gameplay action.');
  }
}

/** Advance only automatic consequences. A route can spend one step per edge and one to finish. */
function finishAutomaticWork(state, options) {
  const hops = [];
  if (state.matchResult || describeMatchDecision(state)) return hops;
  if (state.combatEncounter && state.phase === PHASES.COMBAT) {
    const result = completeInvasion(state, state.combatEncounter, options);
    if (!result.ok) throw new Error(result.reason);
  } else if (state.movement) {
    const { participant: actor, path, index } = state.movement;
    const participant = state.participants[actor];
    for (let step = index; step <= path.length; step++) {
      const from = participant.position;
      const result = stepMovement(state);
      if (!result.ok) throw new Error(result.reason);
      const to = participant.position;
      if (from !== to) hops.push({ actor, from, to });
      if (result.done || result.exchangeVisit) break;
    }
  }
  if (!state.matchResult && !describeMatchDecision(state)) throw new Error(`The match did not reach a decision after ${state.phase}.`);
  return hops;
}

function recordPresentation(state, actor, action, result, hops) {
  const { type, instanceId } = action;
  const event = { id: `${state.matchId}:action:${state.onlineActionSequence}`, type, actor, hops };
  if (type === 'roll' && result.transport) {
    const { participant, from, to } = result.transport;
    if (from !== to) event.transport = { actor: participant, from, to };
  } else if (type === 'roll') {
    const { value, source, sourceCardId, dieSource, directionStatusId, directionSourceCardId, selectedDice, possibleDistances } = result;
    event.roll = { value, source, ...(sourceCardId && { sourceCardId }),
      ...(selectedDice && { selectedDice, possibleDistances }),
      ...(directionStatusId && { dieSource, directionStatusId, directionSourceCardId }) };
  } else if (type === 'summon') {
    const id = state.participants[actor].position;
    event.card = { instanceId, cardId: state.territories[id].creature.instance.cardId };
    event.destination = { kind: 'territory', id };
  } else if (result.creatureExchange) {
    const { spaceId, cardId, instanceId: outgoingId } = result.creatureExchange;
    event.type = 'creature-exchange';
    event.card = { cardId, instanceId: outgoingId };
    event.destination = { kind: 'territory', id: spaceId };
  } else if (type === 'spell') {
    event.card = { instanceId, cardId: result.definition.id };
    if (result.destination) {
      const { kind, id } = result.destination;
      event.destination = { kind, id };
    }
    if (result.effectResult?.transport) {
      const { participant, from, to } = result.effectResult.transport;
      if (from !== to) event.transport = { actor: participant, from, to };
    }
  } else if (type !== 'direction' && type !== 'exchange') return;
  state.presentation = event;
}

/** Apply a seat's typed intention to a transaction-owned match state. */
export function applyMatchAction(state, actor, action, options) {
  if (!SEATS.includes(actor)) return reject('An authenticated gameplay seat is required.');
  if (!isMatchAction(action)) return reject('Malformed gameplay action.');
  if (action.type === 'concede') {
    const result = concedeMatch(state, actor, { allowSetup: true });
    if (result.ok) {
      state.combatAcknowledgements = [];
      state.onlineActionSequence = (state.onlineActionSequence ?? 0) + 1;
      state.presentation = null;
    }
    return result;
  }
  const current = describeMatchDecision(state);
  if (!current || !(current.actors ?? [current.actor]).includes(actor) || !actionTypes[current.kind]?.includes(action.type)) {
    return reject('This action is unavailable for the current decision.');
  }
  const result = commitAction(state, actor, action, options);
  if (!result.ok) return result;
  state.onlineActionSequence = (state.onlineActionSequence ?? 0) + 1;
  const hops = finishAutomaticWork(state, options);
  recordPresentation(state, actor, action, result, hops);
  return ok();
}
