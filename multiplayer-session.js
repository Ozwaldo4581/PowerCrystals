import { MAP } from './config.js';
import { quoteAttachment } from './attachments.js';
import { canDiscard, checkInvasion, checkSummon, previewDebtShareSale as debtShareQuote,
  previewExchange as exchangeQuote, previewLiquidation, previewSpell as spellQuote,
  previewTerritoryCommand } from './rules.js';

const unavailable = () => ({ ok: false, reason: 'This decision is no longer available.' });
const spells = ['first-spell', 'second-spell', 'post-movement'];
const board = ['post-movement', 'board-actions'];
const commandDecisions = [...board, 'quick-action', 'roll'];

/** The game views share their single-player quotes. Only the room commits intentions. */
export function createMultiplayerSession({ transport, cardsById, render }) {
  let state, decision, concession, spellCompletion;
  let connected = false;
  let setupBlocked = false;
  let presentationBlocked = false;
  let paused = false;
  let quotes = {};

  const actor = () => transport.seat === 2 ? 'rival' : 'player';
  const inFlight = () => presentationBlocked || transport.pending;
  const inputBlocked = () => Boolean(!connected || setupBlocked || inFlight() || paused || concession);
  const canPlay = () => Boolean(state && !state.matchResult && !inputBlocked());

  function updateFlags() {
    if (state) state.pvpInputBlocked = inputBlocked();
  }

  function completeSpellPresentation() {
    if (!spellCompletion) return;
    const { matchId, revision, onDone } = spellCompletion;
    if (state?.matchId !== matchId || (!transport.pending && transport.state.error && state.pvpRevision === revision)) {
      spellCompletion = null;
    } else if (state.pvpRevision > revision && !inFlight()) {
      spellCompletion = null;
      queueMicrotask(() => { if (state?.matchId === matchId) onDone(); });
    }
  }

  function owns(kinds) {
    const current = transport.room?.match?.decision;
    return Boolean(state && decision && current?.id === decision.id && transport.room.revision === state.pvpRevision &&
      kinds.includes(decision.kind) && (decision.actors ?? [decision.actor]).includes(actor()));
  }

  function submit(action, kinds) {
    return canPlay() && owns(kinds) && transport.submit(action);
  }

  function receive(next, { connected: online, blocked = false, catchUp = transport.state.catchUp, render: show = true }) {
    const room = transport.room;
    const current = room?.match?.decision ?? null;
    const localParticipant = actor();
    const sameMatch = state?.matchId === next.matchId && state.localParticipant === localParticipant;
    const sameDecision = sameMatch && state.pvpRevision === room?.revision && state.pvpDecisionId === current?.id;
    connected = online;
    setupBlocked = blocked;
    decision = current;
    if (!sameDecision) {
      const nameFor = id => id === localParticipant ? 'You' : 'Opponent';
      const participants = Object.fromEntries(Object.entries(next.participants).map(([id, participant]) => [id, {
        ...participant, name: nameFor(id),
      }]));
      const newQuick = next.quickAction?.actor === localParticipant && next.quickAction.instanceId !== state?.quickAction?.instanceId;
      const summon = next.presentation;
      const newSummon = summon?.type === 'summon' && summon.actor === localParticipant && summon.id !== state?.presentation?.id;
      const entrySpace = newQuick ? next.quickAction.spaceId : newSummon ? summon.destination.id : null;
      const selectedCard = sameMatch && entrySpace === null && state.selectedInstanceId;
      const retainedCard = selectedCard && Object.values(participants).some(person => person.hand.some(copy => copy.instanceId === selectedCard));
      state = { ...next, participants, localParticipant,
        selectedSpaceId: entrySpace ?? (sameMatch ? state.selectedSpaceId : null),
        selectedInstanceId: retainedCard ? selectedCard : null,
      };
      quotes = {};
    }
    if (!sameMatch || state.matchResult) {
      concession = null;
      paused = false;
    }
    Object.assign(state, { pvpConnected: connected, pvpCanReconnect: Boolean(transport.state.canReconnect), pvpCatchUp: catchUp, pvpRevision: room?.revision,
      pvpDecisionId: decision?.id, pvpDecision: decision });
    updateFlags();
    if (show) render(state);
    completeSpellPresentation();
    return state;
  }

  function remember(kind, quote, action) {
    quotes[kind] = action && { quote, action };
    return quote;
  }

  function confirm(kind, quote, decisions) {
    const pending = quotes[kind];
    if (!pending || pending.quote !== quote) return false;
    if (!submit(pending.action, decisions)) return false;
    delete quotes[kind];
    return true;
  }

  const discards = quote => quote.discards?.map(copy => copy.instanceId);

  return {
    receive,
    canPlay,
    reconnect: () => transport.reconnect(),
    get state() { return state; },
    setSetupBlocked(value) {
      if (setupBlocked === value) return;
      setupBlocked = value;
      updateFlags();
      if (state) render(state);
    },
    setPresentationBlocked(value) {
      const changed = presentationBlocked !== value;
      presentationBlocked = value;
      updateFlags();
      if (!value) completeSpellPresentation();
      return changed;
    },
    stop() {
      state = decision = concession = spellCompletion = null;
      paused = setupBlocked = presentationBlocked = connected = false;
      quotes = {};
    },
    isTokenPulsing: () => presentationBlocked,
    isActionPresentationPending: inFlight,
    guardWork(fn) {
      const id = state?.matchId;
      let fired = false;
      return () => {
        if (fired || !id || state?.matchId !== id) return;
        fired = true;
        fn();
      };
    },
    whenResumed(fn) { if (!paused && !concession) fn(); },
    pauseForMenu() {
      if (paused || concession || presentationBlocked) return false;
      paused = true;
      updateFlags();
      return true;
    },
    resumeFromMenu() {
      paused = false;
      updateFlags();
      if (state) render(state);
    },
    requestConcession() {
      if (!state || state.matchResult || transport.state.status !== 'connected' || transport.pending || concession) return null;
      concession = { matchId: state.matchId };
      updateFlags();
      return concession;
    },
    cancelConcession(token) {
      if (!token || concession !== token) return false;
      concession = null;
      updateFlags();
      return true;
    },
    confirmConcession(token) {
      if (!token || concession !== token) return false;
      concession = null;
      updateFlags();
      return transport.submit({ type: 'concede' });
    },
    passSpell: () => submit({ type: 'pass-spell' }, ['first-spell', 'second-spell']),
    passPostMovement: () => submit({ type: 'pass-post-movement' }, ['post-movement']),
    roll: dieIds => submit({ type: 'roll', ...(dieIds && { dieIds }) }, ['roll']),
    chooseDirection: direction => submit({ type: 'direction', direction }, ['direction']),
    end: () => submit({ type: 'end-turn' }, [...board, 'end-turn']),
    finishBoardActions: () => submit({ type: 'finish-board-actions' }, ['board-actions']),
    previewSpell(instanceId, targetId, discardInstanceIds, choiceSelection) {
      const quote = owns(spells) ? spellQuote(state, actor(), instanceId, targetId, cardsById, discardInstanceIds, choiceSelection) : unavailable();
      return remember('spell', quote, quote.ok && !quote.awaitingChoice && { type: 'spell', instanceId, targetId,
        discardInstanceIds: discards(quote), choiceSelection: quote.spellChoice });
    },
    cancelSpell() { delete quotes.spell; },
    confirmSpell(quote, onDone) {
      if (!confirm('spell', quote, spells)) return false;
      if (onDone) spellCompletion = { matchId: state.matchId, revision: state.pvpRevision, onDone };
      return true;
    },
    getPrivatePileDecision(participant) {
      return participant === actor() && owns(['private-pile']) ? decision.privatePile ?? null : null;
    },
    submitPrivatePileChoice(participant, decisionId, instanceId) {
      return participant === actor() && decision?.privatePile?.id === decisionId &&
        submit({ type: 'private-pile', instanceId }, ['private-pile']);
    },
    previewExchange(visit, trade) {
      return owns(['exchange']) ? exchangeQuote(state, actor(), visit, trade) : unavailable();
    },
    tradeAtExchange(visit, trade) {
      return visit === state?.exchangeVisit && submit({ type: 'exchange', trade }, ['exchange']);
    },
    summon(instanceId, spaceId, discardInstanceIds, expected) {
      if (!owns(board) || state.selectedInstanceId !== instanceId || state.participants[actor()].position !== spaceId) return false;
      const quote = checkSummon(state, actor(), instanceId, cardsById, discardInstanceIds);
      if (!quote.ok || quote.awaitingDiscards || (expected && expected.instance !== quote.instance)) return false;
      return submit({ type: 'summon', instanceId, discardInstanceIds: discards(quote) }, board);
    },
    previewCommand(command) {
      const quote = owns(commandDecisions) && state.selectedSpaceId === command?.spaceId ?
        previewTerritoryCommand(state, actor(), command, cardsById) : unavailable();
      return remember('command', quote, quote.ok && !quote.awaitingDiscards && { type: 'command', command: {
        kind: command.kind, spaceId: command.spaceId, target: command.target, discardInstanceIds: discards(quote),
      } });
    },
    cancelCommand() { delete quotes.command; },
    confirmCommand(quote) { return confirm('command', quote, commandDecisions); },
    previewAttachment(spaceId, instanceId) {
      const quote = owns(['post-movement']) ? quoteAttachment(state, actor(), spaceId, instanceId, cardsById) : unavailable();
      return remember('attachment', quote, quote.ok && { type: 'attach', spaceId, instanceId });
    },
    confirmAttachment(quote) { return confirm('attachment', quote, ['post-movement']); },
    declineQuickAction(quick = state?.quickAction) {
      return quick === state?.quickAction && submit({ type: 'decline-quick' }, ['quick-action']);
    },
    payToll(landing) {
      return landing === state?.lastLanding && submit({ type: 'pay-toll' }, ['landing']);
    },
    previewInvasion(instanceId, discardInstanceIds) {
      const quote = owns(['landing']) ? checkInvasion(state, actor(), instanceId, cardsById, discardInstanceIds) : unavailable();
      return remember('invasion', quote, quote.ok && !quote.awaitingDiscards &&
        { type: 'invade', instanceId, discardInstanceIds: discards(quote) });
    },
    cancelInvasion() { delete quotes.invasion; },
    confirmInvasion(quote) { return confirm('invasion', quote, ['landing']); },
    chooseEquipment(equipment, instanceId, expected) {
      return equipment === state?.equipmentDecision && (!expected || expected.ok) &&
        submit({ type: 'equip', instanceId }, ['equipment']);
    },
    chooseCombatOption(decisionId, optionId) {
      return decisionId === state?.combatChoice?.id && submit({ type: 'combat-choice', optionId }, ['combat-choice']);
    },
    continueCombat(result) {
      return result === state?.combatResult && submit({ type: 'continue-combat' }, ['combat-continue']);
    },
    previewRelease(spaceId) {
      const quote = owns(['liquidation']) ? previewLiquidation(state, actor(), spaceId) : unavailable();
      return remember('release', quote, quote.ok && { type: 'liquidate', spaceId });
    },
    previewDebtShareSale(element, quantity) {
      const quote = owns(['liquidation']) ? debtShareQuote(state, actor(), element, quantity) : unavailable();
      return remember('release', quote, quote.ok && { type: 'sell-shares', element, quantity });
    },
    confirmRelease(quote) { return confirm('release', quote, ['liquidation']); },
    confirmDiscard(instanceId, drawId) {
      return owns(['discard']) && state.selectedInstanceId === instanceId && canDiscard(state, actor(), instanceId, drawId) &&
        submit({ type: 'discard', instanceId }, ['discard']);
    },
    inspect(id) {
      if (!state || !Number.isInteger(id) || !MAP.spaces[id] || presentationBlocked) return;
      delete quotes.command;
      state.selectedSpaceId = id;
      state.selectedInstanceId = null;
      render(state);
    },
    inspectCard(id) {
      if (!state || presentationBlocked || !Object.values(state.participants).some(person => person.hand.some(copy => copy.instanceId === id))) return;
      delete quotes.command;
      state.selectedSpaceId = null;
      state.selectedInstanceId = id;
      render(state);
    },
  };
}
